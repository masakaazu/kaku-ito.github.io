/*
  シナリオ67：東京の運用チームが、那覇と大阪の拠点のスイッチ全部に新しい VLAN を自動で設定する

  書き方（build.mjs が common/netmap/netconf.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    tc   … 用語集を引く資格を絞る（同じ名前で意味の違う語のとき）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、
  RFC 2606 に準じた example.jp）と、私設の 10.0.0.0/8 を使う。機器の管理の通信は、業務の回線とは別の
  管理専用の閉域網（帯域外管理）を通るので、IPv4 は私設アドレスのまま、NAT はない。
  機器の名前・場所・アドレス・VLAN の番号は仮の例。スイッチは Cisco IOS XE の機器を例にする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const ANS_NET = { label: "Ansible Documentation「Network Getting Started: Basic Concepts」", href: "https://docs.ansible.com/ansible/latest/network/getting_started/basic_concepts.html" };
const ANS_INV = { label: "Ansible Documentation「How to build your inventory」", href: "https://docs.ansible.com/ansible/latest/inventory_guide/intro_inventory.html" };
const ANS_TPL = { label: "Ansible Documentation「Templating (Jinja2)」", href: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_templating.html" };
const ANS_NCC = { label: "Ansible Documentation「ansible.netcommon.netconf_config」", href: "https://docs.ansible.com/ansible/latest/collections/ansible/netcommon/netconf_config_module.html" };
const ANS_RCC = { label: "Ansible Documentation「ansible.netcommon.restconf_config」", href: "https://docs.ansible.com/ansible/latest/collections/ansible/netcommon/restconf_config_module.html" };
const JINJA = { label: "Jinja Documentation「Template Designer Documentation」", href: "https://jinja.palletsprojects.com/en/stable/templates/" };
const PROGIT = { label: "Pro Git（第2版、git-scm.com）", href: "https://git-scm.com/book/en/v2" };
const XE_NC = { label: "Cisco「Programmability Configuration Guide, IOS XE 17.9.x」NETCONF Protocol", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/prog/configuration/179/b_179_programmability_cg/m_179_prog_yang_netconf.html" };
const XE_RC = { label: "Cisco「Programmability Configuration Guide, IOS XE 17.9.x」RESTCONF Protocol", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/prog/configuration/179/b_179_programmability_cg/m_179_prog_restconf.html" };
const DEVNET = { label: "Cisco DevNet「IOS XE Programmability」", href: "https://developer.cisco.com/docs/ios-xe/" };
const YANGMOD = { label: "YangModels/yang（GitHub、Cisco IOS XE の YANG モデルの公開場所）", href: "https://github.com/YangModels/yang" };

export default {
  id: "netconf",
  order: 67,
  title: "東京の運用チームが、那覇と大阪の拠点のスイッチ全部に新しい VLAN を自動で設定する",
  lead: "運用担当が Git のリポジトリで VLAN 130 を足す変更（YAML の変数と Jinja2 のテンプレート）を出し、レビューと CI のあと、東京の自動化サーバーの Ansible が、管理専用の閉域網を通って那覇のスイッチへは NETCONF（candidate → validate → confirmed-commit）、大阪のスイッチへは RESTCONF（HTTPS の PATCH と JSON）で設定を送り、結果を確かめるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "ops", label: "運用チームの事務所", place: "tokyo", line: 0 },
    { id: "carrier", label: "管理専用の閉域網（IP-VPN）", place: "tokyo", line: 0 },
    { id: "dc", label: "データセンターの自動化セグメント", place: "tokyo", line: 1 },
    { id: "naha", label: "那覇拠点の管理用LAN", place: "okinawa", line: 0 },
    { id: "osaka", label: "大阪拠点の管理用LAN", place: "osaka", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（運用チームと自動化サーバーは東京、拠点は那覇と大阪） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "拠点のスイッチ（NETCONF）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京", sub: "運用チームと自動化サーバー", lon: 139.77, lat: 35.69, lab: "right" },
      { id: "osaka", label: "大阪", sub: "拠点のスイッチ（RESTCONF）", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。管理専用の閉域網の回線が通る道の例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。東京〜那覇は海底ケーブルと基幹回線、東京〜大阪は基幹回線（道は仮の例）
    routes: [
      { from: "tokyo", to: "okinawa", pts: [[139.77, 35.69], [137.0, 35.1], [135.5, 34.69], [133.0, 33.6], [131.42, 31.91], [129.4, 28.6], [127.72, 26.13]] },
      { from: "tokyo", to: "osaka", pts: [[139.6, 35.62], [137.0, 35.1], [135.6, 34.72]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(6241, "NETCONF"), RFC(6242, "NETCONF over SSH"), RFC(7950, "YANG 1.1"), RFC(8040, "RESTCONF"),
    RFC(8526, "NETCONF の NMDA 対応"), RFC(8342, "NMDA（データストアの構成）"), RFC(7951, "YANG のデータの JSON 表現"),
    RFC(8259, "JSON"), RFC(9110, "HTTP の意味"), RFC(5789, "PATCH"), RFC(7617, "Basic 認証"), RFC(8446, "TLS 1.3"),
    RFC(4253, "SSH のトランスポート層"), RFC(4254, "SSH のコネクション層"), RFC(9293, "TCP"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(4861, "IPv6 の近隣探索"), RFC(826, "ARP"),
    ANS_NET, ANS_INV, ANS_TPL, ANS_NCC, ANS_RCC, JINJA, PROGIT, XE_NC, XE_RC, DEVNET, YANGMOD,
  ],
  devices: [
    /* ---------------- 運用チームの事務所 ---------------- */
    {
      id: "pc", l: "運用担当のPC", full: "運用担当の PC（Git のクライアント）", zone: "ops", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "10.10.70.21", v6: "2001:db8:10:70::21",
      d: "ネットワークの運用担当が使うパソコン。機器には直接ログインせず、設定の変更を Git のリポジトリへの変更として出す。",
      s: [PROGIT],
      r: "このシナリオの出発点。拠点のスイッチ全部に VLAN 130 を足す変更を、手元のリポジトリで書いて Git サーバーへ送る。",
      c: [
        {
          id: "pc-git", l: "Git", ly: "L7",
          r: "設定の変更を、いつ・だれが・なぜ変えたかの履歴つきで残す。まずいときは前の版に戻せる。",
          rel: ["git-repo"],
          c: [
            { id: "pc-branch", l: "ブランチ", ly: "L7", v: "add-vlan130", r: "本流（main）を変えずに、VLAN 130 の変更だけを枝分かれさせて作る。" },
            {
              id: "pc-commit", l: "コミット（Git）", t: false, ly: "L7", v: "git commit -m \"那覇と大阪に VLAN 130 IOT を追加\"",
              d: "Git で、作業した変更を説明（コミットメッセージ）と一緒にリポジトリの履歴へ記録すること。記録した版にはハッシュ値の名前が付き、あとで差分を見たり戻したりできる。",
              s: [PROGIT],
              r: "変数のファイルの変更を1つの版として記録する。だれが何を変えたかが、そのまま変更の記録になる。",
            },
            { id: "pc-pr", l: "プルリクエスト", ly: "L7", v: "add-vlan130 → main", r: "「この変更を main に取り込んでほしい」と頼み、ほかの担当者にレビューしてもらう。", rel: ["git-review"] },
          ],
        },
        {
          id: "pc-iac", l: "IaC", ly: "L7",
          r: "スイッチの設定を、人の手順書ではなくリポジトリの中のファイル（変数とテンプレートとプレイブック）として持つ。ファイルが正しい姿を表す。",
          c: [
            {
              id: "pc-yaml", l: "YAML", ly: "L7", v: "vlans:\n  - id: 130\n    name: IOT",
              r: "足す VLAN の番号と名前を、字下げで入れ子を表す YAML で書く。人が読みやすく、レビューしやすい。",
              c: [
                {
                  id: "pc-gvars", l: "group_vars", t: false, ly: "L7", v: "group_vars/branch_switches.yml",
                  d: "Ansible で、インベントリのグループに属する機器みんなに効く変数を書いておくファイル（ディレクトリ）。機器1台だけの変数は host_vars に書く。",
                  s: [ANS_INV],
                  r: "那覇と大阪のスイッチが入る branch_switches グループに vlans の値を置くので、1か所直せば全部の拠点に効く。",
                },
                { id: "pc-yamlindent", l: "字下げとリスト", t: false, ly: "L7", v: "「- 」で始まる行がリストの1件", d: "YAML では空白の字下げで入れ子を、行頭の「- 」でリスト（並び）の1件を、「名前: 値」で対応づけを表す。タブは使えない。", s: [{ label: "YAML Ain't Markup Language version 1.2.2", href: "https://yaml.org/spec/1.2.2/" }], r: "字下げが1つずれるだけで別の意味になるので、CI で文法を検査する。", rel: ["git-lint"] },
              ],
            },
            {
              id: "pc-j2", l: "Jinja2 のテンプレート", t: false, ly: "L7", v: "templates/vlan.xml.j2・vlan.json.j2",
              d: "Python で書かれたテンプレートの仕組み。{{ 変数 }} の所に値を差し込み、{% for %} などで繰り返しを書ける。Ansible は変数をこれで文字列に組み立てる。",
              s: [JINJA, ANS_TPL],
              r: "同じ vlans の値から、NETCONF 用の XML と RESTCONF 用の JSON を作る。機器ごとに手で書かないので打ち間違いが入りにくい。",
              rel: ["ctl-render"],
              c: [
                { id: "pc-tmpl", l: "設定のテンプレート", ly: "L7", r: "VLAN の設定のひな形。決まった部分は書いておき、変わる部分だけを変数にする。" },
                { id: "pc-tvar", l: "テンプレートの変数", ly: "L7", v: "{{ item.id }}・{{ item.name }}", r: "テンプレートの中の差し込み口。group_vars の id と name が入る。" },
              ],
            },
            {
              id: "pc-json", l: "JSON", ly: "L7", v: "{\"Cisco-IOS-XE-vlan:vlan-list\": [{\"id\": 130, \"name\": \"IOT\"}]}",
              r: "RESTCONF で大阪のスイッチへ送るデータの書き方。テンプレートから作り、そのまま HTTP のボディに入れる。",
              rel: ["ctl-yangjson"],
              c: [
                { id: "pc-obj", l: "オブジェクト", tc: ["ccna"], ly: "L7", v: "{ \"id\": 130, \"name\": \"IOT\" }", r: "波かっこで囲んだ「名前: 値」の組の集まり。VLAN 1つ分がこれになる。" },
                { id: "pc-arr", l: "配列", tc: ["ccna"], ly: "L7", v: "[ {…}, {…} ]", r: "角かっこの中に順に並べる。YANG の list（vlan-list）は JSON では配列になる。" },
                { id: "pc-kv", l: "名前と値", ly: "L7", v: "\"name\": \"IOT\"", r: "名前は必ず二重引用符で囲む。値との間はコロン、組どうしはカンマで区切る。" },
                { id: "pc-jtype", l: "JSON の値の型", ly: "L7", v: "130（数値）・\"IOT\"（文字列）", r: "VLAN の番号は引用符なしの数値、名前は引用符つきの文字列。型を取り違えるとスイッチが受け付けない。" },
              ],
            },
            { id: "pc-xml", l: "XML", tc: ["ccna"], ly: "L7", v: "<vlan-list><id>130</id><name>IOT</name></vlan-list>", r: "NETCONF で那覇のスイッチへ送るデータの書き方。タグの入れ子が YANG の木の形と同じになる。", rel: ["ctl-edit"] },
          ],
        },
        {
          id: "pc-cli", l: "CLI", ly: "L7", v: "vlan 130 → name IOT（1台ずつ）",
          r: "手作業なら、各スイッチに SSH でログインして同じコマンドを打つ。台数が増えるほど時間がかかり、抜けや打ち間違いが起きる。",
          rel: ["ctl-auto"],
          c: [
            { id: "pc-manual", l: "手作業の管理", ly: "L7", r: "拠点が2つならまだしも、数十台になると1台ずつの作業では夜間の作業時間に収まらない。" },
            { id: "pc-human", l: "人のミス", ly: "L7", r: "VLAN の番号の打ち間違いや、別の機器に入れてしまう取り違えが、作業の数だけ起こりうる。" },
            { id: "pc-consist", l: "一貫性", tc: ["ccna"], ly: "L7", r: "同じ変数とテンプレートから作るので、那覇と大阪の VLAN 130 の名前や設定が必ずそろう。" },
          ],
        },
      ],
    },

    /* ---------------- データセンターの自動化セグメント ---------------- */
    {
      id: "git", l: "Gitサーバー", full: "Git サーバー（リポジトリと CI）", zone: "dc", col: 0, row: 0, icon: "server-cog", t: false,
      v4: "10.10.60.20", v6: "2001:db8:10:60::20",
      d: "社内に置いた Git のリポジトリのサーバー。プルリクエストのレビューの画面と、変更のたびに検査を自動で動かす CI の仕組みを持つ。",
      s: [PROGIT, { label: "Cisco DevNet「NetDevOps」（Learning Labs と公開資料）", href: "https://developer.cisco.com/netdevops/" }],
      r: "ネットワークの設定の「正しい姿」を置いておく所。ここで main に入った変更だけが、本番のスイッチに送られる。",
      c: [
        { id: "git-repo", l: "リポジトリ", ly: "L7", v: "net-config.git", r: "インベントリ・変数・テンプレート・プレイブックをまとめて履歴ごと保存する。", rel: ["pc-git"] },
        { id: "git-https", l: "HTTP と HTTPS", tc: ["ccna"], ly: "L7", v: "https://git.example.jp/（TCP 443）", r: "運用担当の PC は git push を HTTPS で送る。パスワードやトークンが暗号化されて運ばれる。" },
        { id: "git-review", l: "レビュー", ly: "L7", r: "別の担当者が差分を読み、VLAN の番号が社内の割り当て表と合っているか、範囲が正しいかを見て承認する。" },
        { id: "git-merge", l: "マージ", ly: "L7", v: "add-vlan130 → main", r: "承認されたプルリクエストを main に取り込む。これが本番に入れてよいという合図になる。" },
        {
          id: "git-cicd", l: "CI/CD", tc: ["ccna"], ly: "L7",
          r: "プルリクエストのたびに自動で検査し（CI）、main に入ったら自動化サーバーでプレイブックを動かして本番に入れる（CD）。",
          rel: ["ctl-ansible"],
          c: [
            { id: "git-pipeline", l: "パイプライン", tc: ["ccna"], ly: "L7", v: "lint → check → 承認 → deploy", r: "検査・試し・本番への反映を順に並べた流れ。前の段が失敗したら次へ進まない。" },
            {
              id: "git-lint", l: "文法の検査（lint）", t: false, ly: "L7", v: "yamllint・ansible-lint",
              d: "プログラムや設定のファイルを動かす前に、書き方の誤りや決まりに外れた書き方を機械で見つけること。YAML には yamllint、Ansible のプレイブックには ansible-lint がある。",
              s: [{ label: "yamllint documentation", href: "https://yamllint.readthedocs.io/en/stable/" }, { label: "Ansible Lint Documentation", href: "https://docs.ansible.com/projects/lint/" }],
              r: "字下げのずれやプレイブックの書き誤りを、機器に届く前に止める。ただし VLAN の番号が範囲内かまでは見ない。",
            },
            { id: "git-check", l: "check モードと diff モード", ly: "L7", v: "ansible-playbook --check --diff", r: "本番のスイッチを変えずに、入れたら何が変わるかを差分で出す。レビューの材料になる。" },
          ],
        },
        { id: "git-netdevops", l: "NetDevOps", ly: "L7", r: "ソフトウェア開発のやり方（バージョン管理・レビュー・自動テスト）を、ネットワークの設定の変更に当てはめている。" },
      ],
    },
    {
      id: "ctl", l: "自動化サーバー", full: "自動化サーバー（Ansible のコントロールノード）", zone: "dc", col: 1, row: 1, icon: "settings", t: false,
      v4: "10.10.60.10", v6: "2001:db8:10:60::10",
      d: "ネットワーク機器の設定を自動で行うソフトウェアを動かすサーバー。ここでは Ansible が入り、CI のジョブとしてプレイブックを実行する。",
      s: [ANS_NET],
      r: "このシナリオの主役。リポジトリの main の中身を読み、那覇へは NETCONF、大阪へは RESTCONF で VLAN 130 を入れ、結果を読み戻して確かめる。",
      c: [
        {
          id: "ctl-auto", l: "ネットワーク自動化", ly: "L7",
          r: "人が1台ずつ CLI を打つ代わりに、ソフトウェアが API で全部の機器に同じ変更を入れ、結果まで確かめる。",
          rel: ["pc-cli"],
          c: [
            { id: "ctl-stage", l: "段階展開", ly: "L7", v: "serial: 1（1台ずつ）", r: "全部の拠点に一度に入れず、まず那覇、うまくいったら大阪の順に進める。" },
            { id: "ctl-mplane", l: "マネジメントプレーン", ly: "L7", r: "NETCONF も RESTCONF も機器の管理の働きに話しかける。VLAN を決めたあとの転送はデータプレーンが受け持つ。", rel: ["ctl-dplane"] },
            { id: "ctl-dplane", l: "データプレーン", ly: "L2", r: "VLAN 130 のフレームを実際に運ぶ部分。設定を入れても、ここを流れる利用者の通信は止めない。" },
          ],
        },
        {
          id: "ctl-ansible", l: "Ansible", ly: "L7",
          r: "望む状態をプレイブックに書き、機器をその状態にそろえる。CI のジョブから ansible-playbook が呼ばれる。",
          c: [
            { id: "ctl-agentless", l: "エージェントレス", ly: "L7", r: "スイッチに専用のソフトを入れなくてよい。機器がもともと持つ NETCONF・RESTCONF・SSH を使って話す。" },
            { id: "ctl-node", l: "コントロールノードと管理対象ノード", ly: "L7", r: "この自動化サーバーがコントロールノード、那覇と大阪のスイッチが管理対象ノード。" },
            {
              id: "ctl-inv", l: "インベントリ", t: false, ly: "L7", v: "[branch_switches] naha-sw01・osaka-sw01",
              d: "Ansible が管理する機器の一覧。ホスト名や接続先のアドレスを書き、グループに分けて、まとめて作業の対象にできる。",
              s: [ANS_INV],
              r: "那覇のスイッチは naha グループ、大阪は osaka グループに入れ、両方を branch_switches の子にする。接続のしかたもグループごとに変える。",
              rel: ["pc-gvars"],
              c: [
                { id: "ctl-conn", l: "ansible_connection", ly: "L7", v: "naha：ansible.netcommon.netconf／osaka：ansible.netcommon.httpapi", r: "那覇のグループは NETCONF、大阪のグループは HTTP の API（RESTCONF）で話すように決める。" },
                { id: "ctl-vault", l: "ansible-vault", ly: "L7", r: "スイッチにログインするパスワードは暗号化してリポジトリに置き、実行のときだけ CI の秘密の鍵で開く。" },
              ],
            },
            {
              id: "ctl-play", l: "プレイブック", ly: "L7", v: "add_vlans.yml",
              r: "どのグループに、どの順でどのモジュールを使うかを YAML で書いたファイル。",
              c: [
                { id: "ctl-task", l: "プレイとタスク", ly: "L7", r: "那覇向けのプレイには「candidate に入れて確定する」タスク、大阪向けには「PATCH で送る」タスクを並べ、どちらも最後に「読み戻して確かめる」タスクを置く。" },
                { id: "ctl-module", l: "モジュール", tc: ["ccna"], ly: "L7", v: "netconf_config・restconf_config・netconf_get・restconf_get", r: "実際に機器と話す部品。ansible.netcommon のコレクションに入っている。" },
                { id: "ctl-coll", l: "コレクション", ly: "L7", v: "ansible.netcommon", r: "NETCONF と RESTCONF のモジュールと接続のプラグインがまとめて入っている。" },
                {
                  id: "ctl-render", l: "テンプレートの展開", t: false, ly: "L7", v: "lookup('template', 'vlan.xml.j2')",
                  d: "Ansible が Jinja2 のテンプレートに変数の値を差し込み、送る中身の文字列を作ること。展開はコントロールノードの上で行い、機器には結果だけを送る。",
                  s: [ANS_TPL],
                  r: "vlans の値から、那覇向けには XML、大阪向けには JSON を作る。",
                  rel: ["pc-j2"],
                },
              ],
            },
            {
              id: "ctl-idem", l: "べき等性（構成管理）", ly: "L7",
              r: "同じプレイブックを2回動かしても、すでに VLAN 130 があれば何も変えず changed にならない。途中で失敗しても、もう一度流せばよい。",
              rel: ["ctl-recap"],
            },
            { id: "ctl-recap", l: "ansible-playbook と PLAY RECAP", ly: "L7", v: "naha-sw01 ok=3 changed=1 failed=0", r: "最後に機器ごとの結果をまとめて出す。CI のジョブの記録に残る。" },
            { id: "ctl-push", l: "push 型と pull 型", ly: "L7", r: "Ansible は自動化サーバーから機器へ入っていく push 型。機器にエージェントを入れて取りに来させる pull 型（Puppet・Chef）とは逆の向き。", c: [{ id: "ctl-puppet", l: "Puppet", tc: ["ccna"], ly: "L7", r: "機器にエージェントを入れ、サーバーへ定期的に正しい姿を取りに行かせる pull 型の道具。ネットワーク機器ではエージェントを入れにくいので、ここでは使わない。" }] },
          ],
        },
        {
          id: "ctl-netconf", l: "NETCONF", ly: "L7", v: "那覇のスイッチへ（TCP 830）",
          r: "SSH の上で XML の RPC を送り、candidate に入れて確かめてから確定する。那覇のスイッチの設定はこれで変える。",
          rel: ["nsw-netconf"],
          c: [
            { id: "ctl-snmp", l: "SNMP", tc: ["ccna"], ly: "L7", r: "機器の状態を読む監視は得意だが、たくさんの設定をまとめて安全に変えるのには向かない。設定の変更は NETCONF・RESTCONF に任せる。" },
            {
              id: "ctl-sshsub", l: "SSH のサブシステム netconf", t: false, ly: "L7", v: "TCP 830・subsystem \"netconf\"",
              d: "NETCONF を SSH で運ぶときのやり方（RFC 6242）。SSH の接続の上にチャネルを開き、サブシステム名 netconf を指定して NETCONF のメッセージを流す。初期のポートは TCP 830。",
              s: [RFC(6242, "NETCONF over SSH")],
              r: "暗号化と相手の確認は SSH に任せ、NETCONF は中身のやり取りだけを受け持つ。",
              rel: ["nsw-ssh"],
            },
            {
              id: "ctl-hello", l: "<hello> と capability", t: false, ly: "L7", v: "base:1.1・:candidate・:validate:1.1・:confirmed-commit:1.1",
              d: "NETCONF のセッションの最初に、両側が送り合うメッセージ。自分が使える NETCONF の版や追加の機能（capability）と、使える YANG モジュールを知らせる。",
              s: [RFC(6241, "NETCONF")],
              r: "スイッチが candidate と confirmed-commit に対応していると分かったので、Ansible は candidate を使う安全なやり方を選ぶ。",
            },
            {
              id: "ctl-framing", l: "チャンクフレーミング", t: false, ly: "L7", v: "\\n#長さ\\n … \\n##\\n",
              d: "NETCONF 1.1 over SSH で、メッセージの区切りを示すやり方。中身の前に「#バイト数」を付けて分けて送り、「##」で終わりを示す。1.0 の終わりの印 ]]>]]> を置き換えた。",
              s: [RFC(6242, "NETCONF over SSH")],
              r: "両側が base:1.1 を名乗ったので、ここからのメッセージはこの形で区切る。",
              c: [{ id: "hdr-netconf", hdr: "netconf" }],
            },
            {
              id: "ctl-rpc", l: "<rpc> と <rpc-reply>", t: false, ly: "L7", v: "<rpc message-id=\"101\">",
              d: "NETCONF の要求と応答の入れ物。クライアントが <rpc> に操作を入れて送り、サーバーは同じ message-id を付けた <rpc-reply> で <ok/>・データ・<rpc-error> のどれかを返す。",
              s: [RFC(6241, "NETCONF")],
              r: "lock・edit-config・validate・commit を1つずつ <rpc> で送り、それぞれの答えを確かめてから次へ進む。",
              rel: ["nsw-ok"],
            },
            {
              id: "ctl-lock", l: "<lock> と <unlock>", t: false, ly: "L7", v: "<lock><target><candidate/></target></lock>",
              d: "NETCONF で、データストアをほかのセッションが変えられないように押さえる操作。作業が終わったら <unlock> で放す。",
              s: [RFC(6241, "NETCONF")],
              r: "変更の途中で、ほかの人や別のツールが candidate を書き換えないようにする。",
            },
            {
              id: "ctl-edit", l: "<edit-config>", t: false, ly: "L7", v: "target：candidate・default-operation：merge",
              d: "NETCONF で、指定したデータストアに設定を書き込む操作。<config> の中に YANG の木の形の XML を入れる。merge は今の設定に足し合わせ、replace は置き換える。",
              s: [RFC(6241, "NETCONF")],
              r: "VLAN 130 の XML を、動いている running ではなく下書きの candidate に入れる。この時点ではまだ何も変わらない。",
              rel: ["nsw-ds", "pc-xml"],
            },
            {
              id: "ctl-validate", l: "<validate>", t: false, ly: "L7",
              d: "NETCONF で、データストアの中身が YANG のモデルの決まり（型・範囲・必須の値など）に合っているかを、確定の前に確かめさせる操作（:validate の機能）。",
              s: [RFC(6241, "NETCONF")],
              r: "candidate の中身に誤りがないかを、本番に入れる前にスイッチ自身に確かめさせる。",
            },
            {
              id: "ctl-commit", l: "<commit>", t: false, ly: "L7",
              d: "NETCONF で、candidate の中身を running にまとめて反映する操作。途中まで入るということがなく、全部入るか何も入らないかのどちらかになる。",
              s: [RFC(6241, "NETCONF")],
              r: "下書きの VLAN 130 を、動いている設定に一度に反映する。",
              c: [
                {
                  id: "ctl-confirmed", l: "confirmed-commit", t: false, ly: "L7", v: "<commit><confirmed/><confirm-timeout>120</confirm-timeout></commit>",
                  d: "NETCONF で、確定を仮にしておく commit。決めた秒数（初期は 600 秒）の間にもう一度 <commit> が来なければ、サーバーが commit の前の設定に自動で戻す。",
                  s: [RFC(6241, "NETCONF"), XE_NC],
                  r: "反映のあとに自動化サーバーとの通信が途切れても、120 秒で元の設定に戻る。確かめが済んでから2回目の <commit> で本当に確定する。",
                  rel: ["ctl-rollback"],
                },
                { id: "ctl-rollback", l: "ロールバック", tc: ["ccna"], ly: "L7", r: "失敗したら元の設定に戻す。機器の側では confirmed-commit、リポジトリの側では git revert で前の版を流し直す。" },
              ],
            },
            {
              id: "ctl-getdata", l: "<get-data> と NMDA", t: false, ly: "L7",
              d: "NMDA（RFC 8342）に合わせて NETCONF に足された操作（RFC 8526）。<get-data> で running・candidate・operational などのデータストアを選んで読める。operational は機器が実際に使っている状態を表す。",
              s: [RFC(8526, "NETCONF の NMDA 対応"), RFC(8342, "NMDA")],
              r: "書いた設定（running）だけでなく、実際に使われている状態を読んで確かめるときに使う。NMDA に対応していない機器では <get> や <get-config> で読む。",
            },
          ],
        },
        {
          id: "ctl-restconf", l: "RESTCONF", ly: "L7", v: "大阪のスイッチへ（HTTPS、TCP 443）",
          r: "HTTPS の上で、YANG のデータを URI で指して PATCH・GET する。大阪のスイッチの設定はこれで変える。",
          rel: ["osw-restconf"],
          c: [
            {
              id: "ctl-rest", l: "REST API", tc: ["ccna"], ly: "L7",
              r: "RESTCONF は REST の形の API。機器の設定をリソースとして URI で指し、HTTP のメソッドで操作する。",
              c: [
                { id: "ctl-crud", l: "CRUD", ly: "L7", v: "作る POST・読む GET・変える PATCH/PUT・消す DELETE", r: "VLAN を足すのは「変える」なので PATCH、確かめは「読む」なので GET を使う。" },
                { id: "ctl-stateless", l: "ステートレス", ly: "L7", r: "スイッチは前の要求を覚えていないので、毎回の要求に認証のヘッダーを付ける。" },
                { id: "ctl-curl", l: "curl", ly: "L7", v: "curl -i -u ansible https://10.30.250.11/restconf/data/…", r: "うまくいかないとき、Ansible を通さずに同じ要求を手で送って答えを見る。" },
              ],
            },
            { id: "ctl-hostmeta", l: "/.well-known/host-meta", ly: "L7", v: "→ /restconf", r: "最初に入口の場所を聞く。IOS XE では /restconf が根になる。" },
            {
              id: "ctl-uri", l: "URI", ly: "L7", v: "/restconf/data/Cisco-IOS-XE-native:native/vlan",
              r: "どの設定を変えるかを、YANG の木をたどる道で表す。data の下が設定と状態のデータ。",
              c: [{ id: "ctl-patch", l: "PATCH", ly: "L7", r: "今の VLAN の設定に、送った分だけを足し合わせる（merge）。PUT のように全部を置き換えないので、ほかの VLAN を消さない。" }],
            },
            { id: "ctl-ctype", l: "Content-Type と Accept", ly: "L7", v: "application/yang-data+json", r: "送るボディも受け取る答えも、YANG のデータを JSON で表したものだと伝える。" },
            { id: "ctl-yangjson", l: "YANG のモジュール名つきの名前", ly: "L7", v: "\"Cisco-IOS-XE-vlan:vlan-list\"", r: "JSON のいちばん外の名前に YANG のモジュール名を付け、どのモデルのデータかをはっきりさせる。", rel: ["pc-json"] },
            { id: "ctl-basic", l: "Basic 認証", ly: "L7", v: "Authorization: Basic …", r: "ユーザー名とパスワードを Base64 にして毎回の要求に付ける。暗号化ではないので HTTPS の中でだけ使う。" },
            { id: "ctl-status", l: "ステータスコード", ly: "L7", r: "答えの先頭の3けたの番号で、うまくいったか（2xx）、頼み方が悪いか（4xx）、機器の側の問題か（5xx）が分かる。", c: [{ id: "ctl-2xx", l: "2xx（成功）", ly: "L7", v: "204 No Content", r: "PATCH がうまくいくと、ボディなしの 204 が返る。" }] },
            { id: "ctl-nocc", l: "RESTCONF とデータストア", t: false, ly: "L7", d: "RESTCONF は、NETCONF のデータストアの考え方を簡単にした形で見せる。サーバーは要求を受けたら running に直接反映し、candidate や lock、confirmed-commit を使う操作はない。", s: [RFC(8040, "RESTCONF"), XE_RC], r: "大阪への変更はすぐ動いている設定に入る。下書きで確かめる段がない分、送る前の check と送ったあとの読み戻しが大事になる。" },
          ],
        },
        {
          id: "ctl-yang", l: "YANG", ly: "L7",
          r: "設定や状態のデータの形を決める型紙。NETCONF の XML も RESTCONF の JSON も、同じ YANG のモデルに沿って作る。",
          c: [
            {
              id: "ctl-model", l: "container・list・leaf", t: false, ly: "L7", v: "native/vlan/vlan-list[id]/name",
              d: "YANG のデータの組み立ての部品。container は入れ物（箱）、list はキーで見分ける並び、leaf は1つの値を持つ葉。JSON ではそれぞれオブジェクト・配列・名前と値になる。",
              s: [RFC(7950, "YANG 1.1"), RFC(7951, "YANG のデータの JSON 表現")],
              r: "vlan という container の中に、id をキーにした vlan-list の list があり、name の leaf を持つ。",
            },
            {
              id: "ctl-range", l: "range（値の範囲）", t: false, ly: "L7", v: "id：1..4094",
              d: "YANG で、数値の型に許す値の範囲を決める文。範囲の外の値は、サーバーがモデルの決まりに合わないとして受け付けない。",
              s: [RFC(7950, "YANG 1.1")],
              r: "VLAN の番号は 1〜4094 と決まっているので、テンプレートの誤りで 4130 などを送ると機器が断る。",
            },
            {
              id: "ctl-native", l: "ネイティブモデルと OpenConfig", t: false, ly: "L7", v: "Cisco-IOS-XE-native／openconfig-vlan",
              d: "YANG のモデルには、メーカーが自社の機器の設定をそのまま表したネイティブモデルと、IETF や OpenConfig が決めた、メーカーをまたいで使える標準のモデルがある。",
              s: [YANGMOD, { label: "OpenConfig", href: "https://www.openconfig.net/" }],
              r: "ここでは IOS XE のネイティブモデルを使う。メーカーの違う機器が混ざるなら、標準のモデルにそろえると同じテンプレートを使い回せる。",
            },
          ],
        },
        {
          id: "ctl-drift", l: "構成のずれ", ly: "L7",
          r: "だれかが CLI で直接 VLAN を変えると、リポジトリの正しい姿と機器の設定がずれていく。毎晩 check モードで流して差分を探す。",
          c: [
            { id: "ctl-compliance", l: "コンプライアンス", tc: ["ccna"], ly: "L7", r: "全部のスイッチの設定が、リポジトリに書いた社内の決まりどおりかを定期的に確かめる。" },
            { id: "ctl-pyats", l: "pyATS と Genie", ly: "L7", r: "変更の前と後でスイッチの状態を取って比べる道具。VLAN を足したほかに、思わぬ変化が起きていないかを確かめるのに使える。" },
          ],
        },
        {
          id: "ctl-sdn", l: "コントローラー型のネットワーク", ly: "L7",
          r: "Catalyst Center のようなコントローラーを置くと、運用担当やスクリプトはコントローラーに頼み、機器への設定はコントローラーが配る。このシナリオは、コントローラーなしで Ansible が機器の API を直接呼ぶ形。",
          rel: ["ctl-ansible"],
          c: [
            { id: "ctl-sdnc", l: "SDN コントローラー", ly: "L7", r: "ネットワーク全体を把握して、機器への設定をまとめて配るソフトウェア。Ansible の役を、全体の見え方を持ったまま引き受ける。" },
            { id: "ctl-nb", l: "ノースバウンド API", ly: "L7", r: "コントローラーが上向きに出す REST API。コントローラーを使うなら、CI はここに「VLAN 130 を作って」と頼む。" },
            { id: "ctl-sb", l: "サウスバウンド API", ly: "L7", r: "コントローラーが機器に向けて使う下向きの口。NETCONF・RESTCONF・SSH などで、いまの Ansible と同じ通り道を使う。" },
            { id: "ctl-catc", l: "Catalyst Center", tc: ["ccna"], ly: "L7", r: "Cisco のコントローラーの例。機器の一覧と設定のテンプレートを持ち、ノースバウンドの REST API（Intent API）で頼みを受ける。" },
            { id: "ctl-gview", l: "グローバルビュー", ly: "L7", r: "コントローラーはネットワーク全体の見え方を持つので、どの拠点のどのスイッチに VLAN を足すべきかを自分で判断できる。Ansible ではインベントリにその役をさせている。" },
            { id: "ctl-abstract", l: "抽象化", ly: "L7", r: "コントローラーやノースバウンド API が機器ごとの違いを隠すので、頼む側は NETCONF か RESTCONF かを気にしなくてよい。" },
            { id: "ctl-trad", l: "従来型のネットワーク", ly: "L7", r: "各機器が自分で動き、設定は管理者が1台ずつ入れる形。このシナリオでも機器そのものは従来型のままで、入れ方だけを自動にしている。" },
          ],
        },
        {
          id: "ctl-ipconf", l: "IP アドレス", ly: "L3", v4: "10.10.60.10/24", v6: "2001:db8:10:60::10/64",
          r: "自動化セグメントのアドレス。拠点のスイッチの許可リストには、このアドレスだけを入れてある。",
          c: [
            { id: "ctl-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.10.60.1", v6: "fe80::1", r: "拠点の管理用 LAN は別のネットワークなので、管理網ルーターに渡す。", rel: ["mgrt-gw"] },
            { id: "ctl-arp", l: "ARP", ly: "L2", ip: 4, v: "10.10.60.1 → 00:00:5E:00:53:01", r: "ゲートウェイの MAC アドレスを調べる。" },
            { id: "ctl-nd", l: "近隣探索", ly: "L3", ip: 6, r: "IPv6 では近隣要請と近隣広告でゲートウェイの MAC アドレスを調べる。" },
            {
              id: "ctl-tcp", l: "TCP ヘッダー", ly: "L4", v: "50830 → 830（NETCONF）・50443 → 443（RESTCONF）",
              r: "NETCONF も RESTCONF も TCP の上で動く。届いたかどうかの確認と再送は TCP に任せる。",
              c: [
                { id: "hdr-tcp", hdr: "tcp" },
                { id: "ctl-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK でスイッチと接続を作ってから、SSH や TLS が始まる。" },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "mgrt", l: "管理網ルーター", full: "東京の管理網ルーター（tokyo-mgmt-rt01）", zone: "dc", col: 1, row: 0, icon: "router", t: false,
      v4: "10.10.60.1（LAN）", v6: "2001:db8:10:60::1（LAN）",
      d: "データセンターの管理用のセグメントと、管理専用の閉域網をつなぐルーター。業務の通信を運ぶルーターとは別に置く。",
      s: [RFC(791, "IPv4")],
      r: "自動化サーバーの出口。拠点の管理用 LAN 宛ての通信を閉域網へ送る。",
      c: [
        { id: "mgrt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.10.60.1", v6: "fe80::1", r: "自動化サーバーから見た出口。" },
        { id: "mgrt-rtable", l: "ルーティングテーブル", ly: "L3", v4: "10.20.250.0/24・10.30.250.0/24 → 閉域網", v6: "2001:db8:20:250::/64・2001:db8:30:250::/64 → 閉域網", r: "那覇と大阪の管理用 LAN 宛ては閉域網へ送る。" },
        { id: "mgrt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "通るたびに1減る（IPv6 ではホップリミット）。MAC アドレスもここで付け替わる。" },
        { id: "mgrt-acl", l: "ACL", tc: ["ccna"], ly: "L3", v: "permit 10.10.60.0/24 → 10.20.250.0/24・10.30.250.0/24", r: "拠点の機器の管理の口へは、自動化セグメントからしか入れないようにする。" },
        { id: "mgrt-ra", l: "RA", ly: "L3", ip: 6, v: "2001:db8:10:60::/64", r: "自動化セグメントにプレフィックスとゲートウェイを知らせる。サーバーのアドレスは手で決め、ゲートウェイだけ RA で知る。" },
      ],
    },

    /* ---------------- 管理専用の閉域網 ---------------- */
    {
      id: "wan", l: "管理用の閉域網", full: "通信事業者の閉域網（管理専用の IP-VPN）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: "IP-VPN",
      r: "東京と那覇・大阪の管理用 LAN だけを結ぶ。業務の回線とは別の契約なので、業務の回線が混んだり止まったりしても機器の管理はできる。",
      c: [
        {
          id: "wan-oob", l: "アウトオブバンド管理", ly: "L2",
          r: "利用者の通信とは別の道で機器を管理する。各スイッチの管理専用ポートを、この網につながる管理用 LAN に挿してある。",
          rel: ["nsw-mgmt", "osw-mgmt"],
          c: [{ id: "wan-inband", l: "インバンド管理", ly: "L3", r: "利用者の VLAN と同じ回線で管理するやり方。VLAN の設定の誤りで管理の道まで切れるおそれがあるので、ここでは使わない。" }],
        },
        { id: "wan-mpls", l: "MPLS", tc: ["ccna"], ly: "L3", r: "通信事業者の網の中では、ラベルを付けて運ぶ。会社のパケットの中身や私設アドレスはそのまま届く。" },
      ],
    },

    /* ---------------- 那覇拠点 ---------------- */
    {
      id: "nrt", l: "那覇の管理用ルーター", full: "那覇拠点の管理用ルーター（naha-mgmt-rt01）", zone: "naha", col: 0, row: 1, icon: "router", t: false,
      v4: "10.20.250.1（LAN）", v6: "2001:db8:20:250::1（LAN）",
      d: "拠点の管理用 LAN と、管理専用の閉域網をつなぐ小さなルーター。拠点のスイッチの管理専用ポートは、この LAN にまとめてつなぐ。",
      s: [RFC(791, "IPv4")],
      r: "那覇の管理用 LAN の出口。東京から来た通信をスイッチの管理ポートへ渡す。",
      c: [
        { id: "nrt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.20.250.1", v6: "fe80::1", r: "那覇のスイッチの管理ポートから見た出口。答えはここを通って東京へ戻る。" },
        { id: "nrt-icmpv6", l: "ICMPv6", ly: "L3", ip: 6, r: "近隣探索（NS・NA）でスイッチの管理ポートの MAC アドレスを調べる。止めると IPv6 の管理の通信が通らない。" },
      ],
    },
    {
      id: "nsw", l: "那覇のスイッチ", full: "那覇拠点のアクセススイッチ（naha-sw01、NETCONF サーバー）", zone: "naha", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      v4: "10.20.250.11（管理用）", v6: "2001:db8:20:250::11（管理用）",
      r: "設定を入れられる側。中で NETCONF のサーバーが動き、candidate に受けた VLAN 130 を確かめてから running に反映する。",
      c: [
        {
          id: "nsw-mgmt", l: "管理専用ポート", t: false, ly: "L3", v4: "GigabitEthernet0/0：10.20.250.11/24", v6: "GigabitEthernet0/0：2001:db8:20:250::11/64",
          d: "スイッチの、利用者の通信を運ばない管理だけのイーサネットのポート。Catalyst の IOS XE では管理用の VRF（Mgmt-vrf）に入っていて、利用者の VLAN のルーティングとは切り離されている。",
          s: [{ label: "Cisco「System Management Configuration Guide, IOS XE 17.9.x (Catalyst 9300)」Ethernet Management Port", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sys_mgmt/b_179_sys_mgmt_9300_cg.html" }],
          r: "NETCONF の通信はこのポートに届く。利用者の VLAN を変えても、この道は影響を受けない。",
          rel: ["wan-oob"],
          c: [
            { id: "nsw-vrf", l: "VRF", tc: ["ccna"], ly: "L3", v: "Mgmt-vrf", r: "管理ポートだけの別のルーティングテーブル。管理の通信の出口（10.20.250.1）はこの VRF の中に書く。" },
            { id: "nsw-frame", l: "Ethernet II フレーム", ly: "L2", r: "管理用 LAN を流れる単位。宛先 MAC は那覇の管理用ルーター。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "nsw-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 10.10.60.10、宛先 10.20.250.11。閉域網なので途中で書き換わらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "nsw-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:10:60::10、宛先 2001:db8:20:250::11。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        {
          id: "nsw-netconf", l: "netconf-yang", ly: "L7", v: "netconf-yang・netconf-yang feature candidate-datastore",
          r: "NETCONF のサーバーを動かす設定。candidate を有効にしたので、NETCONF からは running に直接は書けず、必ず commit を通る。",
          rel: ["ctl-netconf"],
          c: [
            { id: "nsw-ds", l: "データストア", tc: ["ccna"], ly: "L7", v: "candidate（下書き）→ running（動いている設定）", r: "edit-config は candidate に入り、commit で running に移る。", rel: ["ctl-edit", "ctl-commit"] },
            { id: "nsw-priv", l: "特権レベル", ly: "L7", v: "privilege 15", r: "NETCONF を使えるのは特権レベル 15 のユーザーだけ。自動化用のユーザー ansible は 15 で作ってある。" },
            {
              id: "nsw-ok", l: "<ok/> と <rpc-error>", t: false, ly: "L7", v: "error-tag：invalid-value など",
              d: "NETCONF の <rpc-reply> の中身。うまくいけば <ok/>、失敗すれば <rpc-error> を返し、エラーの種類（error-type・error-tag）・場所（error-path）・説明（error-message）を入れる。",
              s: [RFC(6241, "NETCONF")],
              r: "lock・edit-config・validate・commit のそれぞれに <ok/> が返ったことを Ansible が確かめる。",
            },
            {
              id: "nsw-save", l: "設定の保存", t: false, ly: "L7", v: "cisco-ia:save-config",
              d: "running の設定を startup-config に書いて、再起動しても残るようにすること。IOS XE では NETCONF・RESTCONF から Cisco の cisco-ia モデルの save-config の RPC を呼ぶ。",
              s: [DEVNET, YANGMOD],
              r: "確定した VLAN 130 を、停電や再起動のあとも残るように保存する。",
            },
          ],
        },
        {
          id: "nsw-ssh", l: "SSH", tc: ["ccna"], ly: "L7", v: "TCP 830 で待つ",
          r: "NETCONF の下の安全な通り道。ふだんのログイン用の 22 番とは別に、830 番で NETCONF の接続を受ける。",
          c: [
            { id: "nsw-kex", l: "鍵交換", ly: "L7", r: "自動化サーバーとスイッチが、盗み見られても大丈夫なやり方で共通の鍵を作る。" },
            { id: "nsw-hostkey", l: "ホスト鍵", ly: "L7", r: "自動化サーバーは、スイッチのホスト鍵が登録済みのものと同じかを確かめ、にせの機器に設定を送らないようにする。" },
            { id: "nsw-pubkey", l: "公開鍵認証", ly: "L7", r: "自動化用のユーザー ansible は、パスワードではなく鍵でログインする。" },
          ],
        },
        {
          id: "nsw-vlan", l: "VLAN", ly: "L2", v: "VLAN 130（IOT）",
          r: "今回足す VLAN。拠点のセンサーや IoT 機器を、ほかの端末とは別のブロードキャストドメインに分ける。",
          c: [
            { id: "nsw-vid", l: "VLAN ID", ly: "L2", v: "130", r: "1〜4094 のどれか。社内の割り当て表で 130 を IoT 用に決めた。", rel: ["ctl-range"] },
            { id: "nsw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/48（上りのルーターへ）", r: "VLAN 130 を上りへ運ぶには、トランクの許可リストにも 130 を足す。これもテンプレートに入れておく。" },
            { id: "nsw-tag", l: "IEEE 802.1Q", ly: "L2", v: "VID 130", r: "トランクで VLAN 130 のフレームに付けるタグ。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] },
            { id: "nsw-access", l: "アクセスポート", ly: "L2", r: "センサーをつなぐポートは、あとで VLAN 130 のアクセスポートにする。" },
            { id: "nsw-showvlan", l: "show vlan brief", ly: "L2", r: "現地や SSH で確かめるなら、VLAN 130 IOT が active で出るかを見る。自動化では同じことを NETCONF で読み戻す。" },
          ],
        },
        { id: "nsw-run", l: "show running-config", ly: "L7", r: "commit のあと、running に vlan 130 と name IOT が入ったことを確かめる。" },
      ],
    },

    /* ---------------- 大阪拠点 ---------------- */
    {
      id: "ort", l: "大阪の管理用ルーター", full: "大阪拠点の管理用ルーター（osaka-mgmt-rt01）", zone: "osaka", col: 0, row: 1, icon: "router", t: false,
      v4: "10.30.250.1（LAN）", v6: "2001:db8:30:250::1（LAN）",
      d: "大阪拠点の管理用 LAN と、管理専用の閉域網をつなぐ小さなルーター。",
      s: [RFC(791, "IPv4")],
      r: "大阪の管理用 LAN の出口。東京から来た HTTPS の通信をスイッチの管理ポートへ渡す。",
      c: [
        { id: "ort-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.30.250.1", v6: "fe80::1", r: "大阪のスイッチの管理ポートから見た出口。" },
      ],
    },
    {
      id: "osw", l: "大阪のスイッチ", full: "大阪拠点のアクセススイッチ（osaka-sw01、RESTCONF サーバー）", zone: "osaka", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      v4: "10.30.250.11（管理用）", v6: "2001:db8:30:250::11（管理用）",
      r: "設定を入れられる側。中で HTTPS のサーバーと RESTCONF が動き、PATCH で届いた JSON をそのまま running に反映する。",
      c: [
        { id: "osw-mgmt", l: "管理専用ポート", t: false, ly: "L3", v4: "GigabitEthernet0/0：10.30.250.11/24", v6: "GigabitEthernet0/0：2001:db8:30:250::11/64", d: "スイッチの管理専用ポートに付けた管理用のアドレス。利用者の VLAN とは切り離された管理用の VRF の中にある。", s: [XE_RC], r: "RESTCONF の HTTPS はこのアドレスに届く。", rel: ["wan-oob"] },
        {
          id: "osw-restconf", l: "RESTCONF", ly: "L7", v: "restconf",
          r: "HTTPS の要求を YANG のデータの読み書きに変える。届いた変更は確かめの段を挟まずに running に入る。",
          rel: ["ctl-restconf"],
          c: [
            { id: "osw-httpsrv", l: "ip http secure-server と aaa new-model", ly: "L7", r: "RESTCONF は HTTPS のサーバーと AAA の上で動くので、両方を有効にしておく。" },
            { id: "osw-cert", l: "自己署名証明書", tc: ["ccna"], ly: "TLS", r: "初期のままだとスイッチが自分で署名した証明書を出す。本番では社内の認証局が発行した証明書に替え、自動化サーバーで検証する。", c: [{ id: "osw-trust", l: "トラストポイント", ly: "TLS", r: "社内の認証局の証明書と、スイッチの証明書をまとめて入れる入れ物。HTTPS のサーバーはここの証明書を出す。" }] },
            { id: "osw-user", l: "username", ly: "L7", v: "username ansible privilege 15 secret …", r: "RESTCONF で使う自動化用のユーザーを、特権レベル 15 で作る。", rel: ["osw-401"] },
            { id: "osw-tls", l: "TLS", ly: "TLS", v: "TLS 1.2 以上", r: "PATCH の中身もパスワードも、TLS の中で暗号化されて運ばれる。" },
            { id: "osw-401", l: "401 と 403", ly: "L7", r: "ユーザー名やパスワードが合わない、または特権レベル 15 でないと 401 が返り、設定は変わらない。" },
            { id: "osw-errors", l: "errors（RESTCONF のエラー）", ly: "L7", v: "error-tag：invalid-value", r: "値がモデルに合わないときは 400 と一緒に、どこが悪いかを JSON の errors で返す。" },
          ],
        },
        { id: "osw-vlan", l: "VLAN", ly: "L2", v: "VLAN 130（IOT）", r: "那覇と同じ番号・同じ名前で作る。同じ変数から作ったので、拠点の間で食い違わない。", rel: ["nsw-vlan"] },
      ],
    },
  ],
  links: [
    ["pc", "git"], ["git", "ctl"], ["ctl", "mgrt"], ["mgrt", "wan"],
    ["wan", "nrt"], ["nrt", "nsw"], ["wan", "ort"], ["ort", "osw"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "運用担当がブランチ add-vlan130 を作り、group_vars の YAML に VLAN 130（IOT）を書き足す。機器にはログインしない。", path: ["pc"], on: ["pc-branch", "pc-iac", "pc-yaml", "pc-gvars", "pc-yamlindent"] },
    { t: "変更をコミットし、git push で Git サーバーへ送って（HTTPS）、main への取り込みをプルリクエストで頼む。", path: ["pc", "git"], on: ["pc-git", "pc-commit", "pc-pr", "git-repo", "git-https"] },
    { t: "CI のパイプラインが動く。yamllint と ansible-lint で書き方を検査し、check モードと diff モードで「入れたら何が変わるか」をレビューの材料として出す。", path: ["git"], on: ["git-cicd", "git-pipeline", "git-lint", "git-check", "git-netdevops"] },
    { t: "別の担当者がレビューで差分を確かめて承認し、main にマージ。CD の段が自動化サーバーの上で ansible-playbook を動かす。", path: ["git", "ctl"], on: ["git-review", "git-merge", "git-cicd", "ctl-ansible", "ctl-node"] },
    { t: "Ansible がインベントリを読み、naha は NETCONF、osaka は RESTCONF で話すと決める。Jinja2 のテンプレートに変数を差し込み、那覇向けの XML と大阪向けの JSON を作る。", path: ["ctl"], on: ["ctl-inv", "ctl-conn", "ctl-play", "ctl-task", "ctl-render", "pc-j2", "pc-tvar", "ctl-vault"] },
    { ip: 4, t: "那覇のスイッチ 10.20.250.11 は別のネットワーク。ゲートウェイ 10.10.60.1 の MAC アドレスを ARP で調べる。", path: ["ctl", "mgrt", "ctl"], on: ["ctl-ipconf", "ctl-gw", "ctl-arp", "mgrt-gw"] },
    { ip: 6, t: "那覇のスイッチ 2001:db8:20:250::11 は別のネットワーク。RA で知ったゲートウェイ fe80::1 の MAC アドレスを近隣探索で調べる。", path: ["ctl", "mgrt", "ctl"], on: ["ctl-ipconf", "ctl-gw", "ctl-nd", "mgrt-ra"] },
    { ip: 4, t: "NETCONF の口（TCP 830）へ SYN を送る。管理網ルーターと閉域網と那覇の管理用ルーターを通るたびに MAC が付け替わり TTL が減るが、私設アドレスはそのまま届く。", path: ["ctl", "mgrt", "wan", "nrt", "nsw"], pk: [
      { seg: ["ctl", "mgrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "10.10.60.10", dip: "10.20.250.11", ttl: "64", sport: "50830", dport: "830" },
      { seg: ["mgrt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: "10.10.60.10", dip: "10.20.250.11", ttl: "63", sport: "50830", dport: "830", note: "管理網ルーターで MAC が付け替わり、TTL が1減る。ACL で自動化セグメントからの通信だと確かめて通す。" },
      { seg: ["wan", "nrt"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:E2", sip: "10.10.60.10", dip: "10.20.250.11", ttl: "61", sport: "50830", dport: "830", note: "閉域網の中はラベルで運ばれ、出入口のルーターの数だけ TTL が減る（ここでは2つ）。NAT はないのでアドレスは変わらない。" },
      { seg: ["nrt", "nsw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:21", sip: "10.10.60.10", dip: "10.20.250.11", ttl: "60", sport: "50830", dport: "830", note: "那覇の管理用ルーターから、スイッチの管理専用ポートへ。利用者の VLAN は通らない。" },
    ], on: ["ctl-tcp", "ctl-3way", "mgrt-rtable", "mgrt-ttl", "mgrt-acl", "wan-mpls", "nrt-gw", "nsw-mgmt", "nsw-vrf", "nsw-ip4hdr"] },
    { ip: 6, t: "NETCONF の口（TCP 830）へ IPv6 で SYN を送る。変わるのは MAC とホップリミットだけ。", path: ["ctl", "mgrt", "wan", "nrt", "nsw"], pk: [
      { seg: ["ctl", "mgrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "2001:db8:10:60::10", dip: "2001:db8:20:250::11", ttl: "64", sport: "50830", dport: "830" },
      { seg: ["mgrt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: "2001:db8:10:60::10", dip: "2001:db8:20:250::11", ttl: "63", sport: "50830", dport: "830", note: "管理網ルーターで MAC が付け替わり、ホップリミットが1減る。" },
      { seg: ["wan", "nrt"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:E2", sip: "2001:db8:10:60::10", dip: "2001:db8:20:250::11", ttl: "61", sport: "50830", dport: "830", note: "閉域網の出入口のルーターの数だけホップリミットが減る（ここでは2つ）。" },
      { seg: ["nrt", "nsw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:21", sip: "2001:db8:10:60::10", dip: "2001:db8:20:250::11", ttl: "60", sport: "50830", dport: "830", note: "MAC アドレスは近隣探索で調べたもの。" },
    ], on: ["ctl-tcp", "ctl-3way", "mgrt-rtable", "mgrt-ttl", "wan-mpls", "nrt-icmpv6", "nsw-mgmt", "nsw-ip6hdr"] },
    { t: "TCP の接続の上で SSH が始まる。鍵交換のあと、自動化サーバーはスイッチのホスト鍵を確かめ、ユーザー ansible が公開鍵で認証する。チャネルを開いてサブシステム netconf を頼む。", path: ["ctl", "mgrt", "wan", "nrt", "nsw", "nrt", "wan", "mgrt", "ctl"], on: ["nsw-ssh", "nsw-kex", "nsw-hostkey", "nsw-pubkey", "ctl-sshsub", "nsw-priv"] },
    { t: "両側が <hello> を送り合う。スイッチは base:1.1・:candidate・:validate・:confirmed-commit と YANG モジュールの一覧を名乗る。ここからはチャンクフレーミングで区切る。", path: ["nsw", "nrt", "wan", "mgrt", "ctl"], on: ["ctl-netconf", "ctl-hello", "ctl-framing", "nsw-netconf", "ctl-agentless", "ctl-snmp"] },
    { t: "<rpc message-id=\"101\"> で candidate を lock する。スイッチは <ok/> を返す。", path: ["ctl", "mgrt", "wan", "nrt", "nsw", "nrt", "wan", "mgrt", "ctl"], on: ["ctl-rpc", "ctl-lock", "nsw-ds", "nsw-ok"] },
    { t: "<edit-config> で VLAN 130 の XML を candidate に merge する。中身は YANG のネイティブモデルの vlan-list の形。running はまだ変わらない。", path: ["ctl", "mgrt", "wan", "nrt", "nsw"], pk: [
      { seg: ["ctl", "mgrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: ["10.10.60.10", "2001:db8:10:60::10"], dip: ["10.20.250.11", "2001:db8:20:250::11"], ttl: "64", sport: "50830", dport: "830", "SSH": "暗号化されたチャネルのデータ", "NETCONF": "<rpc message-id=\"102\"><edit-config>", "target": "candidate" },
      { seg: ["nrt", "nsw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:21", sip: ["10.10.60.10", "2001:db8:10:60::10"], dip: ["10.20.250.11", "2001:db8:20:250::11"], ttl: "60", sport: "50830", dport: "830", "SSH": "暗号化されたチャネルのデータ", "NETCONF": "<rpc message-id=\"102\"><edit-config>", "target": "candidate", note: "途中のルーターから見えるのは IP と TCP まで。NETCONF の XML は SSH で暗号化されていて読めない。" },
    ], on: ["ctl-edit", "pc-xml", "ctl-yang", "ctl-model", "ctl-native", "nsw-vlan", "nsw-vid", "nsw-trunk"] },
    { t: "<validate> で candidate を確かめさせる。VLAN の番号は 1〜4094 の範囲内で、トランクの許可リストも正しいので <ok/>。", path: ["ctl", "mgrt", "wan", "nrt", "nsw", "nrt", "wan", "mgrt", "ctl"], on: ["ctl-validate", "ctl-range", "nsw-ok"] },
    { t: "<commit><confirmed/><confirm-timeout>120</confirm-timeout></commit> を送る。VLAN 130 が running に一度に入り、120 秒以内に確定しなければスイッチが元に戻す。", path: ["ctl", "mgrt", "wan", "nrt", "nsw"], on: ["ctl-commit", "ctl-confirmed", "ctl-rollback", "nsw-ds", "ctl-mplane", "ctl-dplane"] },
    { t: "Ansible が running を読み戻し、vlan 130 name IOT が入ったことを確かめる（NMDA の機器なら <get-data> で operational も読める）。確かめが済んだので2回目の <commit> で確定し、unlock して設定を保存する。", path: ["ctl", "mgrt", "wan", "nrt", "nsw", "nrt", "wan", "mgrt", "ctl"], on: ["ctl-getdata", "nsw-run", "nsw-showvlan", "ctl-commit", "ctl-lock", "nsw-save"] },
    { ip: 4, t: "次は大阪。osaka-sw01 の TCP 443 へ接続し、TLS で暗号化の約束を決める。サーバー証明書は社内の認証局のものに替えてあり、自動化サーバーが検証する。", path: ["ctl", "mgrt", "wan", "ort", "osw"], pk: [
      { seg: ["ctl", "mgrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "10.10.60.10", dip: "10.30.250.11", ttl: "64", sport: "50443", dport: "443" },
      { seg: ["mgrt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: "10.10.60.10", dip: "10.30.250.11", ttl: "63", sport: "50443", dport: "443" },
      { seg: ["wan", "ort"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:E3", sip: "10.10.60.10", dip: "10.30.250.11", ttl: "61", sport: "50443", dport: "443", note: "閉域網の大阪側の出口から、大阪の管理用ルーターへ。TTL は網の中で2つ減る。" },
      { seg: ["ort", "osw"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:41", sip: "10.10.60.10", dip: "10.30.250.11", ttl: "60", sport: "50443", dport: "443" },
    ], on: ["ctl-restconf", "osw-tls", "osw-cert", "osw-trust", "osw-httpsrv", "ort-gw", "osw-mgmt"] },
    { ip: 6, t: "次は大阪。osaka-sw01 の TCP 443 へ IPv6 で接続し、TLS で暗号化の約束を決める。", path: ["ctl", "mgrt", "wan", "ort", "osw"], pk: [
      { seg: ["ctl", "mgrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "2001:db8:10:60::10", dip: "2001:db8:30:250::11", ttl: "64", sport: "50443", dport: "443" },
      { seg: ["mgrt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: "2001:db8:10:60::10", dip: "2001:db8:30:250::11", ttl: "63", sport: "50443", dport: "443" },
      { seg: ["wan", "ort"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:E3", sip: "2001:db8:10:60::10", dip: "2001:db8:30:250::11", ttl: "61", sport: "50443", dport: "443", note: "閉域網の中でホップリミットが2つ減る。" },
      { seg: ["ort", "osw"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:41", sip: "2001:db8:10:60::10", dip: "2001:db8:30:250::11", ttl: "60", sport: "50443", dport: "443" },
    ], on: ["ctl-restconf", "osw-tls", "osw-cert", "osw-httpsrv", "ort-gw", "osw-mgmt"] },
    { t: "TLS の中で PATCH /restconf/data/Cisco-IOS-XE-native:native/vlan を送る。Content-Type は application/yang-data+json、ボディは VLAN 130 の JSON、Basic 認証のヘッダーを付ける。", path: ["ctl", "mgrt", "wan", "ort", "osw"], pk: [
      { seg: ["ctl", "mgrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: ["10.10.60.10", "2001:db8:10:60::10"], dip: ["10.30.250.11", "2001:db8:30:250::11"], ttl: "64", sport: "50443", dport: "443", "TLS": "暗号化された HTTP", "HTTP": "PATCH /restconf/data/Cisco-IOS-XE-native:native/vlan", "Content-Type": "application/yang-data+json" },
      { seg: ["ort", "osw"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:41", sip: ["10.10.60.10", "2001:db8:10:60::10"], dip: ["10.30.250.11", "2001:db8:30:250::11"], ttl: "60", sport: "50443", dport: "443", "TLS": "暗号化された HTTP", "HTTP": "PATCH /restconf/data/Cisco-IOS-XE-native:native/vlan", "Content-Type": "application/yang-data+json", note: "途中から見えるのは TLS の外側だけ。URI もパスワードも JSON も暗号化されている。" },
    ], on: ["ctl-uri", "ctl-patch", "ctl-ctype", "ctl-yangjson", "ctl-basic", "ctl-rest", "ctl-crud", "ctl-stateless", "pc-json", "pc-obj", "pc-arr", "pc-kv", "pc-jtype", "osw-restconf"] },
    { t: "スイッチは JSON を YANG のモデルで確かめ、running に直接入れて 204 No Content を返す。RESTCONF には candidate も confirmed-commit もない。", path: ["osw", "ort", "wan", "mgrt", "ctl"], on: ["ctl-status", "ctl-2xx", "ctl-nocc", "osw-vlan"] },
    { t: "GET …/vlan/vlan-list=130 で読み戻し、id 130・name IOT の JSON が返ることを確かめる。PLAY RECAP は両方のスイッチで changed=1・failed=0。CI のジョブが成功で終わる。", path: ["ctl", "mgrt", "wan", "ort", "osw", "ort", "wan", "mgrt", "ctl", "git"], on: ["ctl-recap", "ctl-stage", "pc-consist", "osw-vlan"] },
    { t: "同じプレイブックをもう一度流しても、VLAN 130 はすでにあるので何も送らず changed=0。手作業の CLI なら、2回目に打つと二重の作業や上書きに気づきにくい。", path: ["ctl"], on: ["ctl-idem", "ctl-recap", "pc-cli", "pc-manual", "pc-human", "ctl-auto"] },
    { t: "毎晩、check モードで全部のスイッチと比べ、手作業で変えられた設定（構成のずれ）を差分として出す。コントローラー型なら、同じ頼みをノースバウンド API に出し、コントローラーがサウスバウンドで配る。", path: ["ctl", "git"], on: ["ctl-drift", "ctl-compliance", "git-check", "ctl-pyats", "ctl-sdn", "ctl-sdnc", "ctl-catc", "ctl-gview", "ctl-abstract", "ctl-nb", "ctl-sb", "ctl-trad", "ctl-push", "ctl-puppet"] },
  ],
  faults: [
    {
      id: "acl-830", l: "スイッチの許可リストが 830 番を通さない（NETCONF につながらない）",
      after: 7,
      at: "nsw",
      steps: [
        { t: "SYN は那覇のスイッチの管理ポートまで届く。ところが NETCONF の SSH の許可リストに、移したばかりの自動化サーバーのアドレスが入っておらず、スイッチは SYN を捨てる。", path: ["ctl", "mgrt", "wan", "nrt", "nsw"], on: ["ctl-tcp", "ctl-3way", "nsw-mgmt", "nsw-netconf", "nsw-ssh"] },
        { t: "SYN/ACK が返らないので、自動化サーバーは間をあけて SYN を送り直し、決まった時間であきらめる。SSH も <hello> も始まらない。", path: ["ctl", "mgrt", "wan", "nrt", "nsw"], on: ["ctl-tcp", "ctl-sshsub", "ctl-netconf"] },
        { t: "Ansible は naha-sw01 を UNREACHABLE（接続の時間切れ）として止め、PLAY RECAP に unreachable=1 が出る。CI のジョブは失敗になり、運用担当に知らせが届く。那覇の設定は何も変わっていない。", path: ["ctl", "git"], on: ["ctl-recap", "git-cicd"] },
      ],
      check: "自動化サーバーから nc -vz 10.20.250.11 830 と、比べるために 22 番も試す。22 番は通って 830 番だけ通らないなら、スイッチで show netconf-yang status と許可リスト（show access-lists）を見る。",
    },
    {
      id: "yang-range", l: "変数の打ち間違いで VLAN の番号が範囲の外（rpc-error）",
      after: 12,
      at: "nsw",
      steps: [
        { t: "group_vars に 130 のつもりで 4130 と書いてあった。CI の lint は YAML の文法しか見ないので通り、レビューでも見落とした。テンプレートがそのまま <id>4130</id> の XML を作り、<edit-config> で送る。", path: ["ctl", "mgrt", "wan", "nrt", "nsw"], on: ["ctl-edit", "pc-gvars", "git-lint", "pc-tvar"] },
        { t: "スイッチは YANG のモデルで id の範囲（1..4094）に合わないと判断し、<rpc-reply> に <rpc-error>（error-tag：invalid-value、error-path：vlan-list/id）を返す（機器によっては <validate> のときに返る）。", path: ["nsw", "nrt", "wan", "mgrt", "ctl"], on: ["nsw-ok", "ctl-range", "ctl-model"] },
        { t: "Ansible は candidate の変更を捨てて unlock し、タスクを失敗にする。running には何も入っていない。CI のジョブの記録に failed=1 と rpc-error の文が出る。", path: ["ctl", "git"], on: ["ctl-recap", "ctl-lock", "nsw-ds"] },
      ],
      check: "CI の記録の rpc-error の error-path と error-message を読み、group_vars の値を直す。再発を防ぐには、CI で値の範囲を確かめる検査（変数のスキーマの検査や、検証用の機器への試し入れ）を足す。",
    },
    {
      id: "restconf-401", l: "RESTCONF の認証が通らない（401 Unauthorized）",
      after: 18,
      at: "osw",
      steps: [
        { t: "TLS の中で PATCH を送る。ところが大阪のスイッチでは、ユーザー ansible が特権レベル 15 で作られておらず（AAA の認可の設定も漏れていた）、RESTCONF の利用を許されていない。", path: ["ctl", "mgrt", "wan", "ort", "osw"], on: ["ctl-patch", "ctl-basic", "osw-restconf", "osw-httpsrv", "osw-user"] },
        { t: "スイッチは 401 Unauthorized を返し、VLAN の設定は変えない。Basic 認証は毎回の要求で確かめるので、送り直しても同じ答えになる。", path: ["osw", "ort", "wan", "mgrt", "ctl"], on: ["osw-401", "ctl-status", "ctl-stateless", "ctl-curl"] },
        { t: "PLAY RECAP は naha-sw01 が changed=1、osaka-sw01 が failed=1。那覇にだけ VLAN 130 があり、拠点の間で設定がそろっていない（構成のずれ）。CI のジョブは失敗で終わる。", path: ["ctl", "git"], on: ["ctl-recap", "ctl-drift", "pc-consist"] },
      ],
      check: "自動化サーバーから curl -i -u ansible https://10.30.250.11/restconf/data/Cisco-IOS-XE-native:native/vlan で 401 が返るか確かめ、スイッチで show running-config | include username|aaa を見て特権レベル 15 と AAA の認可を直す。直したら同じプレイブックを流し直す（べき等なので那覇は changed=0 になる）。",
    },
  ],
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。那覇の管理用 LAN ではスイッチの管理ポート 00:00:5E:00:53:31。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。那覇の管理用ルーターは 00:00:5E:00:53:21。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    dot1q: {
      title: "IEEE 802.1Q タグ（送信元 MAC とタイプの間に入る 4 バイト）", src: [{ label: "IEEE 802.1 作業部会（IEEE 802.1Q）", href: "https://www.ieee802.org/1/" }],
      fields: [
        ["TPID", 16, "0x8100。ここからタグだと分かる。"],
        ["PCP", 3, "優先度（0〜7）。"],
        ["DEI", 1, "混んだときに先に捨ててよい印。"],
        ["VID", 12, "VLAN の番号。今回足した VLAN は 130。12 ビットなので 0〜4095 を表せるが、0 と 4095 は予約で、使えるのは 1〜4094。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "自動化サーバーの 10.10.60.10。"], ["宛先IPアドレス", 32, "那覇のスイッチ 10.20.250.11、大阪のスイッチ 10.30.250.11。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "自動化サーバーの 2001:db8:10:60::10。"], ["宛先IPアドレス", 128, "那覇のスイッチ 2001:db8:20:250::11、大阪のスイッチ 2001:db8:30:250::11。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "自動化サーバーが選んだ番号（50830・50443）。"], ["宛先ポート", 16, "NETCONF over SSH は 830、RESTCONF（HTTPS）は 443。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    netconf: {
      title: "NETCONF 1.1 のメッセージ（SSH のチャネルの中、チャンクフレーミング。長さは中身しだい）", src: [RFC(6242, "NETCONF over SSH"), RFC(6241, "NETCONF")],
      fields: [
        ["チャンクの頭", 0, "改行・#・バイト数・改行（例 \\n#412\\n）。続く中身の長さを先に知らせる。"],
        ["XML 宣言", 0, "<?xml version=\"1.0\" encoding=\"UTF-8\"?>。"],
        ["<rpc message-id>", 0, "要求の入れ物。message-id=\"102\" と、名前空間 urn:ietf:params:xml:ns:netconf:base:1.0 を付ける。答えの <rpc-reply> も同じ番号を返す。"],
        ["操作", 0, "<edit-config>。ほかに <lock>・<validate>・<commit>・<get-config> など。"],
        ["<target>", 0, "<candidate/>。書き込む先のデータストア。"],
        ["<default-operation>", 0, "merge。今の設定に足し合わせる。"],
        ["<config>", 0, "YANG のモデルの形の設定。<native><vlan><vlan-list><id>130</id><name>IOT</name></vlan-list></vlan></native>。"],
        ["終わりの印", 0, "改行・##・改行。ここで1つのメッセージが終わる（NETCONF 1.0 では ]]>]]>）。"],
      ],
    },
    restconf: {
      title: "RESTCONF の PATCH の要求（TLS の中の HTTP/1.1。長さは中身しだい）", src: [RFC(8040, "RESTCONF"), RFC(9110, "HTTP の意味"), RFC(5789, "PATCH"), RFC(7951, "YANG のデータの JSON 表現")],
      fields: [
        ["リクエストライン", 0, "PATCH /restconf/data/Cisco-IOS-XE-native:native/vlan HTTP/1.1。"],
        ["Host", 0, "osaka-sw01.example.jp。"],
        ["Authorization", 0, "Basic のあとに「ユーザー名:パスワード」を Base64 にしたもの。"],
        ["Content-Type", 0, "application/yang-data+json。ボディが YANG のデータの JSON だと伝える。"],
        ["Accept", 0, "application/yang-data+json。エラーの答えもこの形で受け取る。"],
        ["空行", 0, "ヘッダーの終わり。"],
        ["ボディ", 0, "{\"Cisco-IOS-XE-native:vlan\": {\"Cisco-IOS-XE-vlan:vlan-list\": [{\"id\": 130, \"name\": \"IOT\"}]}}。"],
      ],
    },
  },
};
