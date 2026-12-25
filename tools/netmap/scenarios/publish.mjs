/*
  シナリオ14：那覇の自宅 PC から、自分の Web サイト https://www.example.jp/ を公開し、別の人が見られるようにする

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/publish.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 の example.jp・example.com・example.net・example.org に準じた名前）と、
  私設の 192.168.0.0/16 を使う。レジストラ・レンタルサーバー・認証局・CT ログは特定の事業者ではなく、よくある形で描く。
  .jp のレジストリだけは公的な役割なので JPRS と書く。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const JPRS = { label: "JPRS 会社案内（JP ドメイン名のレジストリと指定事業者の役割）", href: "https://jprs.co.jp/company/jprs-profile_jp.pdf" };
const JPDOM = { label: "JPRS「JP ドメイン名の種類」（汎用 JP ドメイン名）", href: "https://jprs.jp/about/jp-dom/" };
const IANAJP = { label: "IANA Root Zone Database「.jp」（管理者・ネームサーバー・Whois サーバー）", href: "https://www.iana.org/domains/root/db/jp.html" };
const BR = { label: "CA/Browser Forum「Baseline Requirements」（ドメインの確認方法・CAA・複数地点からの確認・有効期間）", href: "https://cabforum.org/working-groups/server/baseline-requirements/requirements/" };
const CTPOL = { label: "Chrome「Certificate Transparency Policy」（必要な SCT の数）", href: "https://googlechrome.github.io/CertificateTransparency/ct_policy.html" };
const MAN_SFTP = { label: "OpenSSH マニュアル sftp(1)", href: "https://man.openbsd.org/sftp" };
const MAN_SSHD = { label: "OpenSSH マニュアル sshd(8)（authorized_keys）", href: "https://man.openbsd.org/sshd" };
const MAN_CHMOD = { label: "Linux マニュアル chmod(1)", href: "https://man7.org/linux/man-pages/man1/chmod.1.html" };
const VHOST = { label: "Apache HTTP Server「名前ベースのバーチャルホスト」", href: "https://httpd.apache.org/docs/2.4/vhosts/name-based.html" };

export default {
  id: "publish",
  order: 14,
  title: "自分の Web サイトを公開する",
  lead: "那覇の自宅 PC から、ドメイン名 example.jp を登録し、DNS を設定し、東京のレンタルサーバーにファイルを上げ、ACME でサーバー証明書を取って、大阪の別の人がスマートフォンのブラウザで https://www.example.jp/ を見られるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX とルート DNS）", place: "tokyo", line: 0 },
    { id: "reg", label: "ドメイン名の登録", place: "tokyo", line: 0 },
    { id: "dns", label: "DNS サービス", place: "tokyo", line: 1 },
    { id: "dc", label: "レンタルサーバーのデータセンター", place: "tokyo", line: 1 },
    { id: "pki", label: "認証局と CT ログ", place: "osaka", line: 0 },
    { id: "vis", label: "見る人", place: "osaka", line: 1 },
    { id: "visp", label: "見る人のプロバイダ", place: "osaka", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（作る人は那覇、IX・JPRS・レンタルサーバーは東京、認証局と CT ログ・見る人は大阪）。
     lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "作る人の自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・JPRS・レンタルサーバー", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪", sub: "認証局と CT ログ（仮の例。実際は海外も多い）・見る人", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。沖縄〜東京は海底ケーブルと基幹回線、東京〜大阪は基幹回線の東側を通る
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "tokyo", to: "osaka", pts: [[139.6, 35.62], [137.0, 35.1], [135.6, 34.72]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "JPRS「会社情報」（本社は東京都千代田区西神田）", href: "https://jprs.co.jp/company/" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(1034, "DNS の考え方"), RFC(1035, "DNS の仕組み"), RFC(2308, "ネガティブキャッシュ"), RFC(8659, "CAA"),
    RFC(4033, "DNSSEC"), RFC(5730, "EPP"), RFC(5734, "EPP の TCP での運び方"), RFC(3912, "WHOIS"),
    RFC(8555, "ACME"), RFC(5280, "X.509 証明書と CRL"), RFC(2986, "PKCS #10 の CSR"), RFC(6962, "Certificate Transparency"), RFC(9162, "Certificate Transparency 2.0"),
    RFC(8446, "TLS 1.3"), RFC(6066, "TLS の拡張（SNI）"), RFC(9110, "HTTP の意味"), RFC(6797, "HSTS"),
    RFC(4251, "SSH の全体構成"), RFC(4252, "SSH のユーザー認証"), RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"),
    JPRS, JPDOM, IANAJP, BR, CTPOL, MAN_SFTP,
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "pc", l: "PC", full: "PC（サイトを作る人）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。ブラウザでドメイン名を申し込み、SSH と SFTP でサーバーを操作し、dig で DNS を確かめる。",
      s: [RFC(4251, "SSH の全体構成")],
      r: "このシナリオの出発点。サイトの HTML を作り、ドメイン名の登録から公開までをここから行う。",
      c: [
        {
          id: "pc-apply", l: "ドメイン名", ly: "L7", v: "example.jp",
          r: "まず名前を決めて、レジストラの Web サイトで空いているか調べ、HTTPS で申し込む。",
          rel: ["rar-apply"],
          c: [
            {
              id: "pc-genjp", l: "汎用JPドメイン名", t: false, ly: "L7", v: "example.jp",
              d: "「名前.jp」の形の JP ドメイン名。日本に住所があれば、個人でも組織でも数の制限なく登録できる。",
              s: [JPDOM],
              r: "個人のサイトなので、co.jp（組織に1つ）ではなく、誰でも取れる汎用 JP ドメイン名にする。",
            },
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "www.example.jp.", r: "サイトの完全な名前。ホスト名 www と、登録したドメイン名 example.jp を合わせる。", c: [{ id: "pc-host", l: "ホスト名", ly: "L7", v: "www", r: "ドメイン名を取ると、その下の名前（www など）は自分の権威 DNS サーバーで自由に決められる。", rel: ["auth-a"] }] },
          ],
        },
        {
          id: "pc-ssh", l: "SSH", ly: "L7", v: "ssh -i ~/.ssh/id_ed25519 taro@203.0.113.80",
          r: "レンタルサーバーに暗号化した道でログインする。待ち受けは TCP 22 番。",
          rel: ["srv-sshd"],
          c: [
            {
              id: "pc-keypair", l: "秘密鍵と公開鍵", ly: "L7", v: "id_ed25519 と id_ed25519.pub", r: "PC で鍵の組を作り、公開鍵だけをサーバーに登録する。秘密鍵は PC から出さない。", rel: ["srv-authkeys"],
              c: [{ id: "pc-ed25519", l: "Ed25519", t: false, ly: "L7", v: "ssh-keygen -t ed25519", d: "楕円曲線（Curve25519 と同じ曲線）を使うデジタル署名の方式。鍵も署名も短く、計算が速い。", s: [RFC(8709, "SSH の Ed25519 鍵")], r: "SSH のユーザーの鍵によく使う方式。" }],
            },
            {
              id: "pc-known", l: "known_hosts", t: false, ly: "L7", v: "~/.ssh/known_hosts",
              d: "SSH のクライアントが、前につないだサーバーのホスト鍵を覚えておくファイル。次から届いた鍵と見比べ、違えば警告する。",
              s: [{ label: "OpenSSH マニュアル ssh(1)", href: "https://man.openbsd.org/ssh" }],
              r: "初めてつなぐときはフィンガープリントを事業者の案内と見比べ、合っていれば登録する。偽のサーバーへの接続を防ぐ。",
              rel: ["srv-hostkey"],
              c: [{ id: "pc-fp", l: "フィンガープリント", t: false, ly: "L7", v: "SHA256:（43文字の Base64）", d: "公開鍵をハッシュ関数にかけた短い値。長い鍵そのものの代わりに、人の目で見比べるのに使う。", s: [{ label: "OpenSSH マニュアル ssh-keygen(1)（-l）", href: "https://man.openbsd.org/ssh-keygen" }], r: "初回の接続で表示される値を、事業者が案内する値と見比べる。" }],
            },
          ],
        },
        {
          id: "pc-sftp", l: "SFTP", ly: "L7", v: "sftp> put -r site/ /home/taro/www/",
          r: "作った HTML や画像を、SSH の暗号化した道の上でサーバーへ上げる。",
          rel: ["srv-sftp", "srv-docroot"],
          c: [
            { id: "pc-ftp", l: "FTP", ly: "L7", v: "TCP 21（使わない）", r: "ユーザー名・パスワードも中身も暗号化せずに流れる。今は SFTP を使う。", c: [{ id: "pc-sniff", l: "盗聴", ly: "L7", r: "FTP だと、途中の回線でサーバーのパスワードを読み取られ、サイトを書き換えられるおそれがある。" }] },
            { id: "pc-scp", l: "SCP", ly: "L7", r: "同じく SSH の上でファイルをコピーする方法。一覧や削除もしたいときは SFTP が便利。" },
          ],
        },
        {
          id: "pc-dig", l: "dig", ly: "L7", v: "dig +norecurse @ns1.example.net www.example.jp A",
          r: "権威 DNS サーバーに直接聞いて、登録したレコードと TTL を確かめる。キャッシュの影響を受けない。",
          rel: ["auth-a", "auth-ttl"],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。NAPT・DHCP サーバー・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。IPv4 では送信元を家のグローバル IP アドレスに書き換える。",
      c: [
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 ⇔ 198.51.100.7:61001",
          r: "送信元を家のグローバル IP アドレスとポートに書き換え、返事が来たら元に戻す。",
          c: [
            { id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "198.51.100.7", r: "サーバーからは、この家のアドレスから来たように見える。ファイアウォールで SSH を許す送信元もこれ。", rel: ["fw-rule"] },
          ],
        },
        { id: "rt-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → ISP", v6: "::/0 → ISP", r: "レジストラもサーバーも認証局も LAN の外なので、まずプロバイダへ送る。" },
      ],
    },

    /* ---------------- ISP（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家のルーターから届いたパケットを、海底ケーブルと国内の基幹回線を通して東京の IX へ送り出す。",
      c: [
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "198.51.100.7", v6: "2001:db8:1::/64", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "家のアドレスが変わると、ファイアウォールで SSH を許す送信元も直す必要がある。", rel: ["fw-rule"] },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダ・レジストリ・レンタルサーバー・認証局などのネットワーク（AS）どうしをつなぎ、BGP で経路を交換する。",
      c: [
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "那覇からの通信も大阪からの通信も、東京の IX などで相手のネットワークへ渡る。" },
        { id: "core-ttl", l: "TTL", full: "TTL（IP）", ly: "L3", v: "64 → 減っていく", r: "ルーターを1台通るごとに1減る（IPv6 ではホップリミット）。DNS の TTL とは別のもの。" },
      ],
    },
    {
      id: "root", l: "ルートDNS", full: "ルートサーバー", zone: "net", col: 1, row: 0, icon: "binary-tree-2", t: "ルートサーバー",
      r: "見る人のリゾルバーに「.jp は a.dns.jp などに聞いて」と紹介する。",
      c: [
        { id: "root-anycast", l: "エニーキャスト", ly: "L3", r: "ルートや .jp の DNS サーバーは同じアドレスを各地に置き、ネットワーク的にいちばん近いものが答える。" },
      ],
    },

    /* ---------------- ドメイン名の登録（東京） ---------------- */
    {
      id: "registrar", l: "レジストラ", full: "レジストラ（.jp では指定事業者）", zone: "reg", col: 0, row: 1, icon: "world-www", t: false,
      d: "登録者からドメイン名の登録・更新・DNS の設定の申し込みと料金を受け、レジストリに取り次ぐ事業者。.jp では JPRS が指定した「指定事業者」がこの役をする。",
      s: [JPRS],
      r: "作る人が申し込む窓口。Web の管理画面で、登録者の情報やネームサーバーを設定する。",
      c: [
        {
          id: "rar-apply", l: "登録の申し込み", t: false, ly: "L7", v: "example.jp・1年",
          d: "レジストラに、使いたいドメイン名・登録者の情報・登録期間を伝え、料金を払って登録を頼むこと。先に申し込んだ人が取れる。",
          s: [JPRS],
          r: "空いていれば申し込む。期限までに更新しないと失効し、他人に取られることがある。",
          c: [
            { id: "rar-squat", l: "ドメイン名の不正取得", ly: "L7", r: "失効したドメイン名や似た名前を他人に取られると、偽サイトに使われる。更新は自動にしておく。" },
          ],
        },
        {
          id: "rar-ns", l: "ネームサーバーの設定", t: false, ly: "L7", v: "ns1.example.net・ns2.example.net",
          d: "ドメイン名の権威 DNS サーバーがどれかを、レジストラを通してレジストリに登録すること。TLD のゾーンに NS レコードとして入る。",
          s: [RFC(1034, "DNS の考え方")],
          r: "DNS サービスの権威 DNS サーバーの名前を入れる。これで .jp から example.jp への委任ができる。",
          rel: ["reg-ns", "auth-zone"],
        },
        {
          id: "rar-epp", l: "EPP", t: false, ly: "L7", v: "<domain:create> example.jp",
          d: "Extensible Provisioning Protocol。レジストラとレジストリの間で、ドメイン名の登録・更新・移管などを XML で伝えるプロトコル。TCP 700 番の上で TLS を使う。",
          s: [RFC(5730, "EPP"), RFC(5734, "EPP の TCP での運び方")],
          r: "多くの TLD で、レジストラがレジストリに登録を取り次ぐときに使う決まり（.jp は JPRS が定める方法で取り次ぐ）。",
          rel: ["reg-db"],
        },
        {
          id: "rar-hijack", l: "ドメイン名ハイジャック", ly: "L7",
          r: "レジストラの管理画面に入られるとネームサーバーを書き換えられ、サイトごと乗っ取られる。多要素認証で守る。",
          rel: ["rar-ns"],
          c: [{ id: "rar-mfa", l: "多要素認証", ly: "L7", r: "レジストラのアカウントは、パスワードとスマートフォンのワンタイムパスワードなどを組み合わせて守る。" }],
        },
      ],
    },
    {
      id: "registry", l: "レジストリ", full: "レジストリ（.jp は JPRS）", zone: "reg", col: 1, row: 1, icon: "building-bank", t: false,
      d: "TLD ごとに、そのドメイン名の登録を一元的に管理する組織。全登録の台帳を持ち、TLD の権威 DNS サーバーを動かす。.jp は東京の JPRS（日本レジストリサービス）。",
      s: [JPRS, IANAJP],
      r: "example.jp を台帳に登録し、.jp のゾーンに example.jp の NS を入れて、DNS で引けるようにする。",
      c: [
        {
          id: "reg-db", l: "登録データベース", t: false, ly: "L7",
          d: "レジストリが持つ、その TLD で登録されたすべてのドメイン名と、登録者・レジストラ・ネームサーバーなどの台帳。",
          s: [JPRS],
          r: "同じ名前は1つしか登録できない。登録が済むと、Whois で誰でも登録の情報を引ける。",
          c: [
            {
              id: "reg-whois", l: "Whois", t: false, ly: "L7", v: "whois -h whois.jprs.jp example.jp",
              d: "ドメイン名や IP アドレスの登録の情報（登録者・管理者・ネームサーバー・期限など）を、誰でも問い合わせられるサービス。TCP 43 番を使う。",
              s: [RFC(3912, "WHOIS"), IANAJP],
              r: "登録が済んだか、ネームサーバーが正しく入ったかを確かめられる。.jp の Whois サーバーは whois.jprs.jp。",
              c: [{ id: "reg-rdap", l: "RDAP", t: false, ly: "L7", d: "Registration Data Access Protocol。Whois の後継として、登録の情報を HTTPS で JSON の形で返すプロトコル。", s: [RFC(9082, "RDAP の問い合わせ"), RFC(9083, "RDAP の応答")], r: "gTLD では Whois から RDAP への切り替えが進んでいる。中身の情報は同じ種類。" }],
            },
          ],
        },
        {
          id: "reg-tld", l: "TLD", full: "TLD の権威 DNS サーバー（.jp）", ly: "L7", v: "a.dns.jp 〜 h.dns.jp",
          r: "JPRS が動かす .jp の権威 DNS サーバー。example.jp の答えは持たず、「ns1.example.net に聞いて」と紹介する。",
          c: [
            { id: "reg-zone", l: "ゾーン", full: "ゾーン（.jp）", ly: "L7", r: ".jp のゾーンから example.jp を切り出し、管理を作る人の権威 DNS サーバーに任せる（委任）。" },
            {
              id: "reg-ns", l: "NS レコード", full: "NS レコード（委任）", ly: "L7", v: "example.jp. 86400 IN NS ns1.example.net.",
              r: "レジストラの画面で設定したネームサーバーが、.jp のゾーンにこの形で入る。",
              c: [
                {
                  id: "reg-glue", l: "グルーレコード", t: false, ly: "L7", v: "（今回はいらない）",
                  d: "委任先のネームサーバーの名前が、委任するドメインの中にあるとき（例 ns1.example.jp）、親のゾーンに一緒に置くその A／AAAA レコード。ないと名前を引くのに名前が要る堂々巡りになる。",
                  s: [RFC(1034, "DNS の考え方")],
                  r: "ネームサーバーを ns1.example.net と外のドメインにしたので、今回はグルーはいらない。",
                },
              ],
            },
            {
              id: "reg-dnssec", l: "DNSSEC", ly: "L7", v: "DS レコード（任意）",
              r: "使うなら、権威 DNS サーバーの鍵のハッシュを DS レコードとして .jp に登録し、信頼の鎖をつなぐ。.jp のゾーン自体は署名されている。",
              rel: ["auth-zone"],
              c: [{ id: "reg-ds", l: "DS レコード", t: false, ly: "L7", v: "example.jp. IN DS 12345 13 2 （鍵のハッシュ）", d: "子のゾーンの鍵（DNSKEY）のハッシュを、親のゾーンに置くレコード。親の署名と合わせて、子の鍵が本物だと確かめられる。", s: [RFC(4034, "DNSSEC のレコード")], r: "レジストラの画面から登録し、.jp のゾーンに入る。鍵を変えるときは DS も変えないと引けなくなる。" }],
            },
          ],
        },
      ],
    },

    /* ---------------- DNS サービス（東京） ---------------- */
    {
      id: "auth", l: "権威DNS", full: "権威 DNS サーバー（ns1.example.net）", zone: "dns", col: 0, row: 1, icon: "address-book", t: "権威 DNS サーバー",
      v4: "192.0.2.53", v6: "2001:db8:53::53",
      r: "example.jp のゾーンを持ち、www.example.jp のアドレスを答える。レンタルサーバーの事業者が用意したものを使う例。",
      c: [
        {
          id: "auth-zone", l: "ゾーン", full: "ゾーン（example.jp）", ly: "L7",
          r: "管理画面で example.jp のゾーンを作り、レコードを書く。ここに書いた内容が、世界中から引かれる答えになる。",
          c: [
            { id: "auth-soa", l: "SOA レコード", ly: "L7", v: "MINIMUM 3600", r: "ゾーンの管理の値。最後の MINIMUM は「ない」という答えを覚えておく時間にも使う。", rel: ["auth-neg"] },
            { id: "auth-nsrr", l: "NS レコード", full: "NS レコード（ゾーンの中）", ly: "L7", v: "example.jp. IN NS ns1.example.net.", r: "親（.jp）の NS と同じものを、自分のゾーンにも書く。食い違うと引けないことがある。", rel: ["reg-ns"] },
            { id: "auth-cname", l: "CNAME レコード", ly: "L7", v: "（example.jp そのものには置けない）", r: "www は別名にもできるが、ゾーンの頂点 example.jp には SOA と NS があるので CNAME を置けない。example.jp にも A／AAAA を直接書く。" },
          ],
        },
        {
          id: "auth-a", l: "A レコード", ly: "L7", ip: 4, v: "www.example.jp. 3600 IN A 203.0.113.80",
          r: "www.example.jp をレンタルサーバーの IPv4 アドレスに結びつける。",
          rel: ["srv-ip"],
        },
        {
          id: "auth-aaaa", l: "AAAA レコード", ly: "L7", ip: 6, v: "www.example.jp. 3600 IN AAAA 2001:db8:80::80",
          r: "www.example.jp をレンタルサーバーの IPv6 アドレスに結びつける。",
          rel: ["srv-ip"],
        },
        {
          id: "auth-ttl", l: "TTL（DNS）", ly: "L7", v: "3600 秒（変える前は 300 に下げておく）",
          r: "リゾルバーがこの答えを覚えておいてよい秒数。長いと負荷が減るが、変更が行き渡るのに時間がかかる。",
          c: [
            {
              id: "auth-prop", l: "DNS の伝播", t: false, ly: "L7", v: "最長で古い TTL の秒数",
              d: "DNS のレコードを変えてから、世界中のどこから引いても新しい答えになるまでの待ち時間の俗称。実際に何かが広がるのではなく、各リゾルバーのキャッシュが TTL で切れるのを待つ。",
              s: [RFC(1034, "DNS の考え方")],
              r: "サーバーを引っ越すときは、前もって TTL を短くしておくと待ち時間が短くなる。",
            },
            { id: "auth-neg", l: "ネガティブキャッシュ", ly: "L7", v: "NXDOMAIN を最長 3600 秒", r: "登録前に引いた人のリゾルバーには「ない」が残る。SOA の MINIMUM（と SOA の TTL の小さい方）の間は見えない。" },
            { id: "auth-rr", l: "リソースレコードの形", t: false, ly: "L7", d: "DNS の答えの1件の並び。名前・種類・クラス・TTL・データの長さ・データが続く。", s: [RFC(1035, "DNS の仕組み")], r: "下の図で、TTL がどこに入るかを確かめる。", c: [{ id: "hdr-rr", hdr: "rr" }] },
          ],
        },
        {
          id: "auth-caa", l: "CAA", ly: "L7", v: "example.jp. IN CAA 0 issue \"ca.example\"",
          r: "このドメインの証明書を出してよい認証局を1つに絞る。ほかの認証局は発行を断らなければならない。",
          rel: ["ca-caa"],
          c: [{ id: "auth-issuewild", l: "issuewild", t: false, ly: "L7", v: "example.jp. IN CAA 0 issuewild \";\"", d: "CAA レコードのタグの1つ。ワイルドカード証明書を出してよい認証局を、issue とは別に指定する。\";\" は「どこにも許さない」。", s: [RFC(8659, "CAA")], r: "ワイルドカード証明書を使わないなら、出させないと書いておける。" }],
        },
        {
          id: "auth-txt", l: "TXT レコード", ly: "L7", v: "_acme-challenge.www.example.jp. 60 IN TXT \"（キー認可の SHA-256）\"",
          r: "DNS-01 で使う。ACME クライアントが DNS サービスの API で一時的に書き、確かめが済んだら消す。",
          rel: ["ca-dns01"],
        },
      ],
    },

    /* ---------------- レンタルサーバーのデータセンター（東京） ---------------- */
    {
      id: "fw", l: "FW", full: "ファイアウォール", zone: "dc", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "サーバーの手前で、開けたポートへの通信だけを通す。レンタルサーバーの管理画面やクラウドのセキュリティグループで設定する。",
      c: [
        {
          id: "fw-filter", l: "パケットフィルタリング", ly: "L4",
          r: "IP ヘッダーの送信元・宛先と、TCP ヘッダーの宛先ポートを見て、ルールに合うものだけを通す。",
          c: [
            {
              id: "fw-rule", l: "許可ルール", t: false, ly: "L4", v4: "TCP 22 ← 198.51.100.7/32、TCP 80・443 ← すべて", v6: "TCP 22 ← 2001:db8:1::/64、TCP 80・443 ← すべて",
              d: "ファイアウォールで、通してよい通信をプロトコル・宛先ポート・送信元で書いた行。上から順に見て、最初に合った行で決まる。",
              s: [{ label: "NIST SP 800-41 Rev.1「Guidelines on Firewalls and Firewall Policy」", href: "https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-41r1.pdf" }],
              r: "SSH は自宅からだけ、Web（80・443）は誰からでも。80 は ACME の HTTP-01 と HTTPS への案内に使う。",
              rel: ["rt-global", "ca-http01"],
              c: [
                { id: "fw-wellknown", l: "ウェルノウンポート", ly: "L4", v: "22（SSH）・80（HTTP）・443（HTTPS）", r: "開けるのはこの3つだけ。" },
                { id: "fw-deny", l: "暗黙の拒否", t: false, ly: "L4", d: "どのルールにも当てはまらない通信をすべて捨てる、最後の決まり。", s: [{ label: "NIST SP 800-41 Rev.1「Guidelines on Firewalls and Firewall Policy」", href: "https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-41r1.pdf" }], r: "データベースの 3306 番など、開けていないポートへの通信は落ちる。" },
              ],
            },
            { id: "fw-ip4", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元と宛先の IP アドレスを見る。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "fw-ip6", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元と宛先の IP アドレスを見る。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "fw-tcp", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートが 22・80・443 のどれかを見る。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
          ],
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "入ってきた接続を覚えておき、その返事は出ていく向きのルールを書かなくても通す。" },
        { id: "fw-least", l: "最小権限の原則", ly: "L7", r: "公開に要るポートと相手だけに絞る。" },
        { id: "fw-scan", l: "ポートスキャン", ly: "L4", r: "公開した直後から、世界中から開いているポートを調べに来る。22 番を広く開けると総当たり攻撃の的になる。", rel: ["srv-brute"] },
      ],
    },
    {
      id: "srv", l: "レンタルサーバー", full: "レンタルサーバー（Web サーバー）", zone: "dc", col: 1, row: 1, icon: "server", t: "ホスティングサービス",
      r: "東京のデータセンターにある、借りた Linux のサーバー（クラウドの仮想マシンでも同じ）。SSH で入り、Web サーバーのソフトを動かす。",
      c: [
        { id: "srv-ip", l: "グローバルIPアドレス", full: "グローバル IP アドレス（サーバー）", ly: "L3", v4: "203.0.113.80", v6: "2001:db8:80::80", r: "サーバーに割り当てられたアドレス。権威 DNS サーバーの A／AAAA レコードに書く。", rel: ["auth-a", "auth-aaaa"] },
        {
          id: "srv-sshd", l: "SSHサーバー", full: "SSH サーバー（sshd）", t: false, ly: "L7", v: "TCP 22 で待ち受け",
          d: "SSH の接続を待ち受け、鍵交換・ユーザー認証・チャネルの処理をするサーバーのプログラム。OpenSSH では sshd。",
          s: [RFC(4251, "SSH の全体構成"), MAN_SSHD],
          r: "作る人のログインと、SFTP でのファイルの受け取りを受け持つ。",
          c: [
            { id: "srv-hostkey", l: "ホスト鍵", t: false, ly: "L7", d: "SSH のサーバーが「本物の自分」だと示すための鍵の組。鍵交換のときに秘密鍵で署名し、公開鍵をクライアントに渡す。", s: [RFC(4253, "SSH のトランスポート層"), MAN_SSHD], v: "/etc/ssh/ssh_host_ed25519_key", r: "このサーバーが本物だと示す鍵。PC は初回にフィンガープリントを見て known_hosts に覚える。", rel: ["pc-known", "pc-fp"] },
            { id: "srv-nopass", l: "パスワード認証の無効化", t: false, ly: "L7", v: "PasswordAuthentication no", d: "SSH のサーバーで、パスワードによるログインを受け付けないようにする設定。公開鍵認証だけにする。", s: [{ label: "OpenSSH マニュアル sshd_config(5)（PasswordAuthentication）", href: "https://man.openbsd.org/sshd_config" }], r: "公開鍵を登録したら、パスワードでは入れないようにする。", rel: ["srv-brute"] },
            {
              id: "srv-pubauth", l: "公開鍵認証", ly: "L7",
              r: "PC が秘密鍵で署名し、サーバーが登録された公開鍵で確かめてログインを認める。",
              c: [
                { id: "srv-authkeys", l: "authorized_keys", t: false, ly: "L7", v: "~taro/.ssh/authorized_keys", d: "SSH のサーバーで、そのユーザーとしてログインしてよい公開鍵を1行に1つ並べたファイル。", s: [MAN_SSHD], r: "契約したときに管理画面から PC の公開鍵を登録しておく。", rel: ["pc-keypair"] },
                { id: "srv-brute", l: "総当たり攻撃", ly: "L7", r: "パスワード認証を止めて公開鍵認証だけにし、送信元も絞れば効かない。" },
              ],
            },
            {
              id: "srv-sftp", l: "SFTPサーバー", full: "SFTP サーバー（sftp-server）", t: false, ly: "L7",
              d: "SSH の接続の中で「sftp」のサブシステムとして動き、ファイルの一覧・送受信・削除などの要求に答えるプログラム。",
              s: [MAN_SFTP, RFC(4254, "SSH のコネクション層")],
              r: "PC から届いたファイルを、サーバーのディスクに書く。",
              c: [
                {
                  id: "srv-perm", l: "パーミッション", t: false, ly: "L7", v: "ファイル 644・ディレクトリ 755",
                  d: "UNIX 系の OS で、ファイルごとに持ち主・グループ・その他の人が読む・書く・実行できるかを決める設定。chmod で変える。",
                  s: [MAN_CHMOD],
                  r: "Web サーバーのプログラムが読めて、ほかの人は書き換えられないようにする。",
                },
              ],
            },
          ],
        },
        {
          id: "srv-httpd", l: "Webサーバ", full: "Web サーバーのソフト", ly: "L7", v: "TCP 80・443 で待ち受け",
          r: "ブラウザの要求に、ドキュメントルートのファイルを返す。",
          c: [
            {
              id: "srv-vhost", l: "バーチャルホスト", t: false, ly: "L7", v: "server_name www.example.jp",
              d: "1台の Web サーバーで複数のサイトを動かす仕組み。名前ベースでは、要求の Host ヘッダー（HTTPS では SNI も）でどのサイトかを決める。",
              s: [VHOST, RFC(9110, "HTTP の意味")],
              r: "www.example.jp 宛ての要求を、このサイトの設定とファイルに結びつける。",
              c: [
                { id: "srv-docroot", l: "ドキュメントルート", t: false, ly: "L7", v: "/home/taro/www/", d: "Web サーバーが公開するファイルを置くディレクトリ。URL の / がここにあたる。", s: [VHOST], r: "SFTP で上げた index.html を置く場所。https://www.example.jp/ でこれが返る。" },
              ],
            },
            { id: "srv-status", l: "ステータスコード", ly: "L7", v: "200 OK", r: "ページを返せたら 200、ないファイルなら 404。" },
            {
              id: "srv-redirect", l: "HTTPのリダイレクト", t: false, ly: "L7", v: "301 Moved Permanently → https://www.example.jp/",
              d: "サーバーが 3xx のステータスコードと Location ヘッダーで「別の URL を見て」とブラウザに伝えること。301 は恒久的な移動。",
              s: [RFC(9110, "HTTP の意味")],
              r: "http:// で来た人を https:// へ案内する。ただし ACME の /.well-known/acme-challenge/ はそのまま答えてもよい。",
            },
            { id: "srv-hsts", l: "HSTS", ly: "L7", v: "Strict-Transport-Security: max-age=31536000", r: "一度見たブラウザは、次から最初から HTTPS でつなぐ。" },
            { id: "srv-log", l: "アクセスログ", ly: "L7", v: "198.51.100.99 - - \"GET / HTTP/2\" 200", r: "公開すると、見る人の要求だけでなく、脆弱性を探す機械的なアクセスも記録される。" },
          ],
        },
        {
          id: "srv-acme", l: "ACMEクライアント", t: false, ly: "L7",
          d: "ACME のプロトコルで認証局とやり取りし、ドメインの確かめ・証明書の取得・更新を自動で行うプログラム。",
          s: [RFC(8555, "ACME")],
          r: "サーバーの上で動かし、www.example.jp の証明書を取って Web サーバーに設定する。期限前に自動で取り直す。",
          rel: ["ca-acme"],
          c: [
            {
              id: "srv-acctkey", l: "アカウント鍵", t: false, ly: "L7",
              d: "ACME の利用者が認証局に登録する鍵の組。ACME の要求はすべてこの秘密鍵で署名して送る（JWS）。証明書の鍵とは別。",
              s: [RFC(8555, "ACME")],
              r: "初めに認証局にアカウントを作るときに登録する。要求が本人からかをこれで確かめる。",
              c: [
                { id: "srv-nonce", l: "Replay-Nonce", t: false, ly: "L7", d: "ACME の認証局が返す、一度しか使えない値。次の要求の署名に入れさせ、同じ要求の使い回し（リプレイ攻撃）を防ぐ。", s: [RFC(8555, "ACME")], r: "要求ごとに新しいものを使う。" },
                { id: "srv-json", l: "JSON", ly: "L7", v: "Content-Type: application/jose+json", r: "要求と応答の中身は JSON。署名付きの形（JWS）で POST する。" },
              ],
            },
            {
              id: "srv-keyauth", l: "キー認可", t: false, ly: "L7", v: "トークン + \".\" + アカウント鍵の拇印",
              d: "ACME のチャレンジで返す値。認証局がくれたトークンと、アカウントの公開鍵のハッシュ（拇印）をつないだ文字列。",
              s: [RFC(8555, "ACME")],
              r: "これを決まった場所に置けるのは、そのドメインを自由にできる人だけ、という考え方。",
              rel: ["ca-http01", "auth-txt"],
            },
            {
              id: "srv-csr", l: "CSR", full: "CSR（証明書署名要求）", t: false, ly: "TLS", v: "CN／SAN = www.example.jp",
              d: "Certificate Signing Request。証明書に入れたい名前と公開鍵を、対になる秘密鍵で署名して認証局に出す申請のデータ（PKCS #10）。",
              s: [RFC(2986, "PKCS #10 の CSR"), RFC(8555, "ACME")],
              r: "ドメインの確かめが済んだら、注文の finalize に送る。",
              c: [
                { id: "srv-key", l: "秘密鍵と公開鍵", full: "サーバーの秘密鍵と公開鍵", ly: "TLS", v: "privkey.pem（パーミッション 600）", r: "秘密鍵はサーバーの中で作り、外に出さない。持ち主しか読めない権限にする。", c: [{ id: "srv-ecdsa", l: "ECDSA", ly: "TLS", v: "P-256", r: "鍵の方式の例。RSA より短い鍵で同じ強さになり、TLS の署名が速い。" }] },
              ],
            },
            { id: "srv-renew", l: "自動更新", t: false, ly: "L7", v: "残り約3分の1で取り直す", d: "証明書の期限が近づくと、ACME クライアントが同じ手順で新しい証明書を取り、Web サーバーに入れ替えさせること。", s: [RFC(8555, "ACME")], r: "有効期間は短くなっていくので、手で更新せず自動にする。", rel: ["ca-validity"] },
          ],
        },
        {
          id: "srv-iaas", l: "IaaS", ly: "L7",
          r: "クラウドの仮想マシンを借りる形なら IaaS。OS やソフトの面倒は自分で見る（共用のレンタルサーバーなら事業者が見る）。",
          c: [
            { id: "srv-shared", l: "クラウドサービスの責任共有モデル", ly: "L7", r: "建物や物理の機器は事業者、OS の更新・SSH の設定・ファイアウォールのルール・サイトの中身は利用者が守る。" },
            { id: "srv-patch", l: "セキュリティパッチ", ly: "L7", r: "公開したサーバーは常に狙われるので、OS や Web サーバーのソフトの更新をこまめに当てる。" },
          ],
        },
        {
          id: "srv-tls", l: "TLS 1.3", ly: "TLS",
          r: "取った証明書と秘密鍵で、443 番の HTTPS を受け付ける。",
          c: [
            {
              id: "srv-chain", l: "証明書チェーン", t: false, ly: "TLS", v: "fullchain.pem（サーバー証明書＋中間 CA の証明書）",
              d: "サーバー証明書から、それに署名した中間 CA の証明書、さらにルート証明書へと、署名をたどれる証明書の並び。サーバーはルート以外を送る。",
              s: [RFC(5280, "X.509 証明書と CRL"), RFC(8446, "TLS 1.3")],
              r: "中間 CA の証明書を一緒に送らないと、ブラウザによっては信頼をたどれずにエラーになる。",
              rel: ["ph-path"],
            },
            {
              id: "srv-sni", l: "SNI", t: false, ly: "TLS", v: "www.example.jp",
              d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。",
              s: [RFC(6066, "TLS の拡張（SNI）")],
              r: "レンタルサーバーは1つのアドレスに多くのサイトを載せるので、SNI で www.example.jp の証明書を選ぶ。",
            },
            { id: "srv-pfs", l: "前方秘匿性", ly: "TLS", r: "TLS 1.3 は毎回使い捨ての鍵交換（ECDHE）なので、あとでサーバーの秘密鍵が漏れても、録られていた昔の通信は解読できない。" },
            { id: "srv-h2", l: "HTTP/2", ly: "L7", r: "TLS の中で ALPN により決める。1本の接続で HTML と画像を並べて送れる。" },
          ],
        },
      ],
    },

    /* ---------------- 認証局と CT ログ（大阪、仮の例） ---------------- */
    {
      id: "ca", l: "認証局", full: "認証局（ACME サーバー）", zone: "pki", col: 0, row: 1, icon: "certificate", t: "認証局",
      v: "https://acme.example.com/directory",
      r: "ドメインを本当に自由にできるかを確かめてから、www.example.jp のサーバー証明書に署名して出す。",
      c: [
        {
          id: "ca-acme", l: "ACME", ly: "L7",
          r: "アカウントの登録 → 注文 → チャレンジ → finalize → 証明書の受け取り、を HTTPS の上で自動で行う。",
          c: [
            {
              id: "ca-order", l: "注文", full: "注文（order）", t: false, ly: "L7", v: "pending → ready → processing → valid",
              d: "ACME で、どの名前の証明書が欲しいかを認証局に出す手続き。名前ごとの確かめ（authorization）が済むと ready になり、CSR を受けて証明書を出す。",
              s: [RFC(8555, "ACME")],
              r: "www.example.jp の注文を出すと、確かめに使うチャレンジが返ってくる。",
            },
            {
              id: "ca-chal", l: "チャレンジ", t: false, ly: "L7",
              d: "ACME で、申し込んだ人がその名前を自由にできることを示すための課題。認証局が出したトークンに応じた値を、決まった場所に置かせて確かめる。",
              s: [RFC(8555, "ACME")],
              r: "HTTP-01 か DNS-01 のどちらかを選んで答える。",
              c: [
                { id: "ca-http01", l: "HTTP-01", t: false, ly: "L7", v: "http://www.example.jp/.well-known/acme-challenge/（トークン）", d: "ACME のチャレンジの1つ。キー認可を Web サーバーの決まった URL に置き、認証局が 80 番の HTTP で取りに来て確かめる。", s: [RFC(8555, "ACME")], r: "Web サーバーが動いていて 80 番が開いていれば使える。いちばん手軽。", rel: ["fw-rule"] },
                { id: "ca-dns01", l: "DNS-01", t: false, ly: "L7", v: "_acme-challenge.www.example.jp の TXT", d: "ACME のチャレンジの1つ。キー認可の SHA-256 を TXT レコードに書き、認証局が DNS で引いて確かめる。", s: [RFC(8555, "ACME")], r: "80 番を開けられないときや、ワイルドカード証明書が欲しいときに使う。", rel: ["auth-txt"] },
                { id: "ca-wild", l: "ワイルドカード証明書", t: false, ly: "TLS", v: "*.example.jp", d: "*.example.jp のように、1つ下のどの名前にも使える証明書。業界の基準で、Web サーバーに置く方法（HTTP-01 など）では出せない。", s: [BR], r: "www 以外のサブドメインもまとめて守りたいときは、DNS-01 で取る。" },
              ],
            },
          ],
        },
        {
          id: "ca-dv", l: "ドメイン認証", full: "ドメイン認証（DV）", t: false, ly: "TLS",
          d: "申し込んだ人がそのドメイン名を管理していることだけを確かめて出す証明書の確認の方式。組織の実在までは確かめない。",
          s: [BR],
          r: "ACME で出す証明書はこれ。誰のサイトかではなく、その名前の本物のサーバーにつながっていることを保証する。",
          c: [
            { id: "ca-caa", l: "CAA", full: "CAA の確認", ly: "L7", r: "発行の前に example.jp の CAA レコードを引き、自分が許された認証局かを確かめる。", rel: ["auth-caa"] },
            { id: "ca-mpic", l: "複数地点からの確認", t: false, ly: "L7", d: "認証局が、ドメインの確かめと CAA の確認を、ネットワーク上の離れた複数の地点からも行い、結果がそろうことを確かめること。2025年3月15日から求められている。", s: [BR], r: "途中の経路を乗っ取って1か所だけをだます攻撃（BGP ハイジャックなど）で、偽の証明書を出させないため。" },
          ],
        },
        {
          id: "ca-sign", l: "デジタル署名", ly: "TLS",
          r: "サーバー証明書の中身（名前・公開鍵・期限など）に、中間 CA の秘密鍵で署名する。",
          c: [
            { id: "ca-inter", l: "中間CA", full: "中間 CA（中間認証局）", t: false, ly: "TLS", d: "ルート CA から証明書をもらい、利用者の証明書に署名する認証局。ルート CA の秘密鍵はふだん使わずに安全にしまっておける。", s: [RFC(5280, "X.509 証明書と CRL")], r: "サーバー証明書に署名するのは中間 CA。その証明書もサーバーから一緒に送る。", rel: ["srv-chain"], c: [{ id: "ca-root", l: "ルート証明書", ly: "TLS", r: "中間 CA の証明書に署名したルート CA の証明書。ブラウザや OS に入っているので、サーバーは送らない。", rel: ["ph-anchor"] }] },
            { id: "ca-x509", l: "X.509", ly: "TLS", v: "subjectAltName: DNS:www.example.jp", r: "証明書の形。サイトの名前は SAN（サブジェクト代替名）の欄に入り、ブラウザはここを URL と見比べる。" },
            { id: "ca-validity", l: "証明書の有効期間", t: false, ly: "TLS", v: "最長 200 日（2027年3月15日から 100 日、2029年3月15日から 47 日）", d: "サーバー証明書が使える期間。認証局とブラウザの業界の基準で上限が決まり、2026年3月15日から段階的に短くなる。", s: [BR], r: "期限が短いほど、漏れた鍵や間違った証明書が使われ続ける時間が短い。だから更新は自動にする。", rel: ["srv-renew"] },
          ],
        },
        { id: "ca-crl", l: "CRL", ly: "TLS", r: "秘密鍵が漏れたら、期限前でも失効を頼む。認証局は失効した証明書のシリアル番号を CRL に載せる。", c: [{ id: "ca-ocsp", l: "OCSP", ly: "TLS", r: "失効しているかを、証明書1枚ごとにその都度問い合わせる方法。CRL と並ぶもう1つのやり方。" }] },
        { id: "ca-cabf", l: "CA/Browser Forum", ly: "TLS", r: "確かめ方・CAA・有効期間などの決まり（Baseline Requirements）を作る。守らない認証局はブラウザに信頼されなくなる。" },
      ],
    },
    {
      id: "ct", l: "CTログ", full: "CT ログ（Certificate Transparency）", zone: "pki", col: 1, row: 1, icon: "notebook", t: false,
      d: "認証局が出したサーバー証明書を、誰でも見られる追記だけのログに記録する仕組み（Certificate Transparency）。間違って出された証明書や、なりすましの証明書を後から見つけられる。",
      s: [RFC(6962, "Certificate Transparency"), RFC(9162, "Certificate Transparency 2.0")],
      r: "認証局は証明書を出す前に、複数の CT ログに登録して受領の証（SCT）をもらう。",
      c: [
        { id: "ct-precert", l: "プレ証明書", t: false, ly: "TLS", d: "CT ログに先に出すための、本物の証明書と同じ中身に「使ってはいけない」という印（poison 拡張）を付けたもの。", s: [RFC(6962, "Certificate Transparency")], r: "本物を出す前にログへ登録し、もらった SCT を本物の証明書に埋め込む。" },
        {
          id: "ct-sct", l: "SCT", full: "SCT（署名付きの登録の証）", t: false, ly: "TLS", v: "有効期間 180 日以下なら 2 つ以上",
          d: "Signed Certificate Timestamp。CT ログが「この証明書を決まった時間内にログに載せる」と約束して署名した証。",
          s: [RFC(6962, "Certificate Transparency"), CTPOL],
          r: "ブラウザは、証明書に別々のログの SCT が決まった数だけないと信頼しない。",
          rel: ["ph-sct"],
          c: [{ id: "ct-scthdr", l: "SCT の形", t: false, ly: "TLS", d: "RFC 6962 で決まっている SCT の欄の並び。", s: [RFC(6962, "Certificate Transparency")], r: "下の図で欄の並びを確かめる。", c: [{ id: "hdr-sct", hdr: "sct" }] }],
        },
        {
          id: "ct-merkle", l: "マークル木", t: false, ly: "TLS",
          d: "データの一つ一つのハッシュ値を2つずつまとめてハッシュし、木の形に積み上げた構造。いちばん上の値（根）が1つでも書き換えを見つけられる。",
          s: [RFC(6962, "Certificate Transparency")],
          r: "ログは追記だけで、過去の記録を消したり書き換えたりすると根の値が合わなくなる。",
          c: [{ id: "ct-sha", l: "SHA-256", ly: "TLS", r: "木の各点のハッシュ値を作る関数。" }],
        },
        {
          id: "ct-monitor", l: "CTの監視", full: "CT ログの監視（モニター）", t: false, ly: "TLS",
          d: "CT ログに載った証明書を見張り、自分のドメインの証明書が知らないうちに出されていないかを調べること。",
          s: [RFC(6962, "Certificate Transparency")],
          r: "サイトの持ち主は、ログを検索するサービスで example.jp の証明書の一覧を確かめられる。",
        },
      ],
    },

    /* ---------------- 見る人（大阪） ---------------- */
    {
      id: "phone", l: "スマホ", full: "スマートフォン（ブラウザ）", zone: "vis", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      v4: "198.51.100.99", v6: "2001:db8:2::99",
      r: "公開したサイトを見る別の人。ブラウザに https://www.example.jp/ と入れる。",
      c: [
        { id: "ph-stub", l: "スタブリゾルバー", ly: "L7", r: "www.example.jp のアドレスを、プロバイダのフルサービスリゾルバーに丸ごと頼む（再帰問い合わせ）。", rel: ["vres-rec"] },
        { id: "ph-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "初めて見るので HTTPS でつなぐ。http:// で入れても 301 で案内される。", rel: ["srv-redirect"] },
        {
          id: "ph-tls", l: "TLS 1.3", ly: "TLS",
          r: "ClientHello に SNI と鍵の材料を入れ、1往復で鍵を決める。そのあとの HTTP はすべて暗号化される。",
          rel: ["srv-sni"],
          c: [
            { id: "ph-ecdh", l: "ECDH", ly: "TLS", r: "スマートフォンとサーバーが使い捨ての公開値を交換し、それぞれが同じ鍵を計算する。" },
            { id: "ph-sym", l: "共通鍵暗号方式", ly: "TLS", v: "例：AES-GCM", r: "鍵が決まったあとの HTML などは、速い共通鍵暗号で暗号化する。" },
          ],
        },
        {
          id: "ph-verify", l: "サーバ証明書", full: "サーバー証明書の検証", ly: "TLS",
          r: "届いた証明書が www.example.jp のもので、期限内で、信頼できる認証局につながっているかを確かめる。",
          c: [
            {
              id: "ph-path", l: "証明書パスの検証", t: false, ly: "TLS",
              d: "サーバー証明書から中間 CA の証明書、ルート証明書へと、署名を1つずつ確かめながらたどること。名前・期限・用途もあわせて確かめる。",
              s: [RFC(5280, "X.509 証明書と CRL")],
              r: "サーバー証明書の署名を中間 CA の公開鍵で、中間 CA の署名をルートの公開鍵で確かめる。",
              c: [
                { id: "ph-anchor", l: "トラストアンカー", ly: "TLS", r: "OS やブラウザに最初から入っているルート証明書。ここまでたどれれば信頼する。" },
                { id: "ph-san", l: "名前の照合", t: false, ly: "TLS", v: "URL www.example.jp ＝ SAN DNS:www.example.jp", d: "TLS で、つないだ先の名前が証明書の SAN に入っているかを確かめること。合わなければ警告を出す。", s: [{ label: "RFC 9525（TLS でのサービスの名前の確認）", href: "https://www.rfc-editor.org/rfc/rfc9525" }], r: "名前が合わないと、ブラウザは警告を出して先へ進ませない。", c: [{ id: "ph-mitm", l: "中間者攻撃", ly: "TLS", r: "途中で偽のサーバーが割り込んでも、www.example.jp の正しい証明書と秘密鍵は持てないので見破れる。" }] },
              ],
            },
            { id: "ph-sct", l: "SCTの確認", t: false, ly: "TLS", d: "ブラウザが、証明書に埋め込まれた SCT の署名と数を確かめ、CT ログに載ることが約束された証明書かを見ること。", s: [CTPOL], r: "SCT が足りない証明書は、正しく署名されていても信頼しない。", rel: ["ct-sct"] },
          ],
        },
      ],
    },

    /* ---------------- 見る人のプロバイダ（大阪） ---------------- */
    {
      id: "visp", l: "ISPルーター", full: "見る人のプロバイダのルーター", zone: "visp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "スマートフォンの通信を、東京の IX へ送る。",
    },
    {
      id: "vres", l: "リゾルバー", full: "フルサービスリゾルバー（見る人のプロバイダ）", zone: "visp", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      r: "スマートフォンに頼まれ、ルート → .jp → example.jp の権威 DNS サーバーと順にたどって答えを見つける。",
      c: [
        { id: "vres-rec", l: "再帰問い合わせ", ly: "L7", r: "スマートフォンからの「最後まで調べて」という問い合わせを受ける。" },
        { id: "vres-iter", l: "反復問い合わせ", ly: "L7", r: "ルート、.jp、example.jp の権威 DNS サーバーと、紹介をたどって順に聞く。" },
        { id: "vres-cache", l: "DNS キャッシュ", ly: "L7", v: "www.example.jp を 3600 秒", r: "答えを TTL の間覚え、次に誰かが聞いたら自分で答える。レコードを変えても、ここが切れるまでは古い答えのまま。", rel: ["auth-prop"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "core"],
    ["core", "root"], ["core", "registrar"], ["registrar", "registry"], ["core", "registry"], ["core", "auth"],
    ["core", "fw"], ["fw", "srv"], ["core", "ca"], ["core", "ct"],
    ["phone", "visp"], ["visp", "vres"], ["visp", "core"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "PC のブラウザでレジストラのサイトを開き、example.jp が空いているか調べる。誰でも取れる汎用 JP ドメイン名なので、登録者の情報を入れて HTTPS で申し込む。", path: ["pc", "rt", "isprt", "core", "registrar"], on: ["pc-apply", "pc-genjp", "pc-fqdn", "pc-host", "rar-apply", "rt-default", "isp-assign"] },
    { t: "レジストラが東京の JPRS（レジストリ）に登録を取り次ぐ。多くの TLD では EPP というプロトコルで伝える。", path: ["registrar", "registry"], on: ["rar-epp", "reg-db"] },
    { t: "JPRS が台帳に example.jp を登録する。Whois（whois.jprs.jp）で登録の情報が引けるようになる。更新を忘れると失効して他人に取られうる。", path: ["registry"], on: ["reg-db", "reg-whois", "reg-rdap", "rar-squat"] },
    { t: "レジストラの管理画面で、ネームサーバーを ns1.example.net・ns2.example.net にする。JPRS が .jp のゾーンに NS レコードを入れ、example.jp の委任ができる。", path: ["pc", "rt", "isprt", "core", "registrar", "registry"], on: ["rar-ns", "reg-tld", "reg-zone", "reg-ns", "reg-glue", "rar-hijack", "rar-mfa"] },
    { t: "DNS サービスの管理画面で example.jp のゾーンを作る。SOA と NS は最初から入る。", path: ["pc", "rt", "isprt", "core", "auth"], on: ["auth-zone", "auth-soa", "auth-nsrr", "auth-cname", "reg-dnssec", "reg-ds"] },
    { ip: 4, t: "A レコード www.example.jp → 203.0.113.80 を TTL 3600 秒で書く。", path: ["pc", "rt", "isprt", "core", "auth"], on: ["auth-a", "auth-ttl", "auth-rr", "srv-ip"] },
    { ip: 6, t: "AAAA レコード www.example.jp → 2001:db8:80::80 を TTL 3600 秒で書く。", path: ["pc", "rt", "isprt", "core", "auth"], on: ["auth-aaaa", "auth-ttl", "auth-rr", "srv-ip"] },
    { t: "dig で権威 DNS サーバーに直接聞き、答えが出るのを確かめる。登録前に引いたリゾルバーには「ない」がネガティブキャッシュとして残るので、見えるまで少し待つ（いわゆる伝播待ち）。", path: ["pc", "rt", "isprt", "core", "auth", "core", "isprt", "rt", "pc"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["192.0.2.53", "2001:db8:53::53"], ttl: "64", sport: "50002", dport: "53", "問い合わせ": "www.example.jp A（RD＝0）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["198.51.100.7", "2001:db8:1::10"], dip: ["192.0.2.53", "2001:db8:53::53"], ttl: "63", sport: ["61002", "50002"], dport: "53", note: "IPv4 では NAPT で送信元が家のグローバル IP アドレスとポートに変わる。IPv6 はそのまま。" },
      { seg: ["core", "auth"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:21", sip: ["198.51.100.7", "2001:db8:1::10"], dip: ["192.0.2.53", "2001:db8:53::53"], ttl: "56", sport: ["61002", "50002"], dport: "53", note: "途中のルーターの数だけ TTL が減っている。権威 DNS サーバーへは +norecurse で直接聞く。" },
      { seg: ["auth", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:53", sip: ["192.0.2.53", "2001:db8:53::53"], dip: ["198.51.100.7", "2001:db8:1::10"], ttl: "64", sport: "53", dport: ["61002", "50002"], "問い合わせ": "答え：203.0.113.80（AA＝1）", note: "答えは送信元と宛先を入れ替えて返る。権威の答えなので AA ビットが立つ。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["192.0.2.53", "2001:db8:53::53"], dip: ["192.168.1.10", "2001:db8:1::10"], ttl: "56", sport: "53", dport: "50002", note: "IPv4 ではルーターが NAPT の変換表を見て、宛先を PC の 192.168.1.10:50002 に戻す。" },
    ], on: ["pc-dig", "auth-prop", "auth-neg", "auth-soa"] },
    { ip: 4, t: "レンタルサーバーの 22 番へ SSH でつなぐ。家のルーターが送信元を 198.51.100.7 に書き換え、ファイアウォールは自宅のアドレスからの 22 番だけを通す。", path: ["pc", "rt", "isprt", "core", "fw", "srv"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "203.0.113.80", ttl: "64", sport: "50000", dport: "22" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "198.51.100.7", dip: "203.0.113.80", ttl: "63", sport: "61001", dport: "22", note: "NAPT で送信元が 198.51.100.7:61001 に変わる。ファイアウォールが見るのはこのアドレス。" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "198.51.100.7", dip: "203.0.113.80", ttl: "56", sport: "61001", dport: "22", note: "海底ケーブルと基幹回線のルーターの数だけ TTL が減っている。" },
      { seg: ["fw", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:31", sip: "198.51.100.7", dip: "203.0.113.80", ttl: "55", sport: "61001", dport: "22", note: "サーバーはグローバル IP アドレスを持つので、ファイアウォールはアドレスを書き換えず、許可ルール（TCP 22 ← 198.51.100.7/32）に合うのを見て通すだけ。" },
    ], on: ["pc-ssh", "rt-napt", "rt-global", "fw-filter", "fw-rule", "fw-ip4", "fw-tcp"] },
    { ip: 6, t: "レンタルサーバーの 22 番へ SSH でつなぐ。ファイアウォールは自宅のプレフィックスからの 22 番だけを通す。", path: ["pc", "rt", "isprt", "core", "fw", "srv"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "22" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "22", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "56", sport: "50000", dport: "22" },
      { seg: ["fw", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:31", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "55", sport: "50000", dport: "22", note: "送信元が自宅のプレフィックス 2001:db8:1::/64 に入るので、許可ルールに合って通る。" },
    ], on: ["pc-ssh", "fw-filter", "fw-rule", "fw-ip6", "fw-tcp"] },
    { t: "ホスト鍵を known_hosts と見比べ、公開鍵認証でログインする。パスワード認証は止めてあるので、総当たり攻撃は効かない。", path: ["srv", "fw", "core", "isprt", "rt", "pc"], on: ["pc-known", "pc-fp", "srv-hostkey", "pc-keypair", "pc-ed25519", "srv-sshd", "srv-pubauth", "srv-authkeys", "srv-nopass", "srv-brute"] },
    { t: "SFTP で HTML や画像をドキュメントルートへ上げ、パーミッションを 644・755 にする。平文の FTP は使わない。", path: ["pc", "rt", "isprt", "core", "fw", "srv"], on: ["pc-sftp", "pc-ftp", "pc-sniff", "pc-scp", "srv-sftp", "srv-docroot", "srv-perm"] },
    { t: "Web サーバーに www.example.jp のバーチャルホストを作り、ファイアウォールで 80・443 番を誰からでも開ける。ほかのポートは暗黙の拒否のまま。", path: ["srv", "fw"], on: ["srv-httpd", "srv-vhost", "fw-wellknown", "fw-deny", "fw-least", "fw-scan"] },
    { t: "ACME クライアントが大阪の認証局にアカウント鍵を登録し、www.example.jp の注文を出す。要求は JWS で署名し、毎回新しい Replay-Nonce を入れる。", path: ["srv", "fw", "core", "ca"], on: ["srv-acme", "srv-acctkey", "srv-nonce", "srv-json", "ca-acme", "ca-order"] },
    { t: "認証局がチャレンジを返す。HTTP-01 を選び、ACME クライアントがキー認可を /.well-known/acme-challenge/ に置く。", path: ["ca", "core", "fw", "srv"], on: ["ca-chal", "ca-http01", "srv-keyauth"] },
    { t: "認証局が example.jp の CAA レコードを引き、自分が許された認証局かを確かめる。", path: ["ca", "core", "auth", "core", "ca"], on: ["ca-dv", "ca-caa", "auth-caa", "auth-issuewild"] },
    { t: "認証局が離れた複数の地点から、80 番の HTTP でキー認可を取りに来る。ファイアウォールを通って値が合えば、確かめは済み。", path: ["ca", "core", "fw", "srv", "fw", "core", "ca"], pk: [
      { seg: ["ca", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:CA", sip: ["192.0.2.200", "2001:db8:ca::200"], dip: ["203.0.113.80", "2001:db8:80::80"], ttl: "64", sport: "40100", dport: "80", "HTTP": "GET /.well-known/acme-challenge/（トークン）", note: "同じ要求が別の地点からも来るので、送信元のアドレスは地点ごとに違う。" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["192.0.2.200", "2001:db8:ca::200"], dip: ["203.0.113.80", "2001:db8:80::80"], ttl: "58", sport: "40100", dport: "80", "HTTP": "GET /.well-known/acme-challenge/（トークン）" },
      { seg: ["fw", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:31", sip: ["192.0.2.200", "2001:db8:ca::200"], dip: ["203.0.113.80", "2001:db8:80::80"], ttl: "57", sport: "40100", dport: "80", "HTTP": "GET /.well-known/acme-challenge/（トークン）", note: "宛先 TCP 80 は誰からでも許すルールに合うので通る。" },
      { seg: ["srv", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:50", sip: ["203.0.113.80", "2001:db8:80::80"], dip: ["192.0.2.200", "2001:db8:ca::200"], ttl: "64", sport: "80", dport: "40100", "HTTP": "200 OK（本文はキー認可）", note: "返事は送信元と宛先を入れ替えて戻る。ファイアウォールはステートフルインスペクションで通す。" },
    ], on: ["ca-http01", "ca-mpic", "fw-rule", "fw-wellknown"] },
    { t: "別の方法：ワイルドカード証明書や、80 番を開けられないときは DNS-01。キー認可の SHA-256 を _acme-challenge の TXT レコードに書き、認証局が DNS で確かめる。", path: ["srv", "fw", "core", "auth", "core", "ca"], on: ["ca-dns01", "ca-wild", "auth-txt"] },
    { t: "ACME クライアントがサーバーの中で鍵の組を作り、CSR を finalize に送る。", path: ["srv", "fw", "core", "ca"], on: ["srv-csr", "srv-key", "srv-ecdsa", "ca-order"] },
    { t: "認証局がプレ証明書を複数の CT ログに出し、それぞれから SCT を受け取る。ログはマークル木に追記する。", path: ["ca", "core", "ct", "core", "ca"], on: ["ct-precert", "ct-sct", "ct-scthdr", "ct-merkle", "ct-sha"] },
    { t: "中間 CA の秘密鍵で、SCT を埋め込んだ証明書に署名する。有効期間は基準の上限以内。ACME クライアントが証明書チェーンを受け取る。", path: ["ca", "core", "fw", "srv"], on: ["ca-sign", "ca-inter", "ca-x509", "ca-validity", "ca-cabf", "ca-root", "srv-chain"] },
    { t: "Web サーバーに証明書チェーンと秘密鍵を設定し、443 番の HTTPS を始める。http:// は 301 で https:// へ案内し、HSTS も付ける。更新は自動にしておく。", path: ["srv"], on: ["srv-tls", "srv-redirect", "srv-hsts", "srv-renew"] },
    { t: "大阪の別の人が、スマートフォンで https://www.example.jp/ を開く。スタブリゾルバーがプロバイダのフルサービスリゾルバーに再帰問い合わせする。", path: ["phone", "visp", "vres"], pk: [
      { seg: ["phone", "visp"], sip: ["198.51.100.99", "2001:db8:2::99"], dip: ["203.0.113.53", "2001:db8:2:53::53"], ttl: "64", sport: "50003", dport: "53", "問い合わせ": ["www.example.jp A（RD＝1）", "www.example.jp AAAA（RD＝1）"], note: "スマートフォンからプロバイダまでの区間（無線など）は省いて描くので、MAC アドレスの欄は空けておく。" },
      { seg: ["visp", "vres"], dmac: "00:00:5E:00:53:62", smac: "00:00:5E:00:53:61", sip: ["198.51.100.99", "2001:db8:2::99"], dip: ["203.0.113.53", "2001:db8:2:53::53"], ttl: "63", sport: "50003", dport: "53", "問い合わせ": ["www.example.jp A（RD＝1）", "www.example.jp AAAA（RD＝1）"], note: "RD（再帰を望む）ビットが立った問い合わせ。リゾルバーが最後まで調べて答える。" },
    ], on: ["ph-stub", "vres-rec"] },
    { t: "リゾルバーがルートに聞くと .jp を紹介され、JPRS の .jp の DNS サーバーに聞くと ns1.example.net を紹介される。", path: ["vres", "visp", "core", "root", "core", "registry", "core", "visp", "vres"], on: ["vres-iter", "root-anycast", "reg-tld", "reg-ns", "core-ix"] },
    { ip: 4, t: "example.jp の権威 DNS サーバーから A レコード 203.0.113.80 を得て、TTL の間キャッシュし、スマートフォンに返す。", path: ["vres", "visp", "core", "auth", "core", "visp", "vres", "visp", "phone"], on: ["auth-a", "auth-ttl", "vres-cache"] },
    { ip: 6, t: "example.jp の権威 DNS サーバーから AAAA レコード 2001:db8:80::80 を得て、TTL の間キャッシュし、スマートフォンに返す。", path: ["vres", "visp", "core", "auth", "core", "visp", "vres", "visp", "phone"], on: ["auth-aaaa", "auth-ttl", "vres-cache"] },
    { t: "443 番へ TCP でつなぎ、TLS 1.3 の ClientHello に SNI（www.example.jp）を入れる。ファイアウォールは 443 番なので通し、戻りはステートフルインスペクションで通る。", path: ["phone", "visp", "core", "fw", "srv"], pk: [
      { seg: ["phone", "visp"], sip: ["198.51.100.99", "2001:db8:2::99"], dip: ["203.0.113.80", "2001:db8:80::80"], ttl: "64", sport: "50004", dport: "443", "SNI": "www.example.jp" },
      { seg: ["visp", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:60", sip: ["198.51.100.99", "2001:db8:2::99"], dip: ["203.0.113.80", "2001:db8:80::80"], ttl: "63", sport: "50004", dport: "443", "SNI": "www.example.jp" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["198.51.100.99", "2001:db8:2::99"], dip: ["203.0.113.80", "2001:db8:80::80"], ttl: "57", sport: "50004", dport: "443", "SNI": "www.example.jp", note: "大阪から東京の IX までのルーターの数だけ TTL が減っている。" },
      { seg: ["fw", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:31", sip: ["198.51.100.99", "2001:db8:2::99"], dip: ["203.0.113.80", "2001:db8:80::80"], ttl: "56", sport: "50004", dport: "443", "SNI": "www.example.jp", note: "SNI は暗号化されずに見える欄。サーバーはこれでバーチャルホストと証明書を選ぶ。" },
    ], on: ["ph-https", "ph-tls", "ph-ecdh", "srv-sni", "srv-pfs", "fw-rule", "fw-stateful", "core-ttl"] },
    { t: "サーバーが証明書チェーンを返す。スマートフォンは中間 CA からトラストアンカーまで署名をたどり、名前・期限・SCT の数を確かめる。", path: ["srv", "fw", "core", "visp", "phone"], on: ["srv-chain", "ph-verify", "ph-path", "ph-anchor", "ph-san", "ph-mitm", "ph-sct"] },
    { t: "暗号化した GET / を送り、Web サーバーがドキュメントルートの index.html を 200 OK で返す。公開できた。", path: ["phone", "visp", "core", "fw", "srv", "fw", "core", "visp", "phone"], on: ["ph-sym", "srv-h2", "srv-vhost", "srv-docroot", "srv-status", "srv-hsts", "srv-log"] },
    { t: "公開のあとも、作る人は CT ログで example.jp の知らない証明書が出ていないかを見張り、鍵が漏れたら失効を頼む。サーバーの OS やソフトの更新も利用者の仕事。", path: ["pc", "rt", "isprt", "core", "ct"], on: ["ct-monitor", "ca-crl", "ca-ocsp", "srv-iaas", "srv-shared", "srv-patch"] },
  ],

  /* 障害モード。after はふつうの手順をいくつ使うか、at は壊れている機器 */
  faults: [
    {
      id: "ssh-newaddr", l: "自宅のアドレスが変わって SSH が通らない",
      after: 8, at: "fw",
      steps: [
        { ip: 4, t: "プロバイダから割り当てられるアドレスが 198.51.100.17 に変わっていた。NAPT のあとの送信元もこれになり、レンタルサーバーの 22 番へ SYN が出る。", path: ["pc", "rt", "isprt", "core", "fw"], pk: [
          { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "203.0.113.80", ttl: "64", sport: "50000", dport: "22" },
          { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "198.51.100.17", dip: "203.0.113.80", ttl: "63", sport: "61001", dport: "22", note: "送信元が新しいアドレス 198.51.100.17 になる。許可ルールは古い 198.51.100.7/32 のまま。" },
        ], on: ["pc-ssh", "rt-napt", "rt-global", "isp-assign"] },
        { ip: 6, t: "プロバイダから配られるプレフィックスが 2001:db8:7::/64 に変わっていた。PC のアドレスも変わり、そこからレンタルサーバーの 22 番へ SYN が出る。", path: ["pc", "rt", "isprt", "core", "fw"], on: ["pc-ssh", "isp-assign"] },
        { t: "ファイアウォールの許可ルールは古いアドレスのまま。どのルールにも合わないので、暗黙の拒否で黙って捨てる（RST も返さない）。", path: ["fw"], on: ["fw-filter", "fw-rule", "fw-deny"] },
        { t: "PC の ssh は SYN を何度か送り直し、やがて「ssh: connect to host 203.0.113.80 port 22: Connection timed out」と出る。Web の 443 番は誰からでも開けてあるので、サイトは見られる。", path: ["pc"], on: ["pc-ssh"] },
      ],
      check: "ブラウザで https://www.example.jp/ が開けて SSH だけ時間切れなら送信元の制限を疑う。今のグローバル IP アドレスを調べて許可ルールの送信元と比べ、事業者の管理画面でファイアウォールの拒否のログを見る。",
    },
    {
      id: "http01-blocked", l: "80 番を開け忘れて HTTP-01 の確かめに失敗する",
      after: 16, at: "fw",
      steps: [
        { t: "認証局が複数の地点から 80 番の HTTP でキー認可を取りに来る。ファイアウォールは 443 番だけ開けて 80 番を開け忘れていたので、暗黙の拒否で捨てる。", path: ["ca", "core", "fw"], on: ["ca-http01", "ca-mpic", "fw-rule", "fw-wellknown", "fw-deny"] },
        { t: "認証局はつなげないまま時間切れになり、チャレンジを invalid にする。注文も invalid になり、証明書は出ない。", path: ["ca"], on: ["ca-chal", "ca-order", "ca-dv"] },
        { t: "ACME クライアントのログに「Timeout during connect (likely firewall problem)」のようなエラーが出て、証明書を取れない。HTTPS を始められず、ブラウザでは 443 番につながらない。", path: ["srv"], on: ["srv-acme", "srv-keyauth"] },
      ],
      check: "外の回線から curl -I http://www.example.jp/.well-known/acme-challenge/test を試し、ファイアウォールの許可ルールに TCP 80 があるかを見る。80 番を開けられないなら DNS-01 に切り替える。",
    },
    {
      id: "cert-expired", l: "自動更新が止まってサーバー証明書の期限が切れる",
      after: 27, at: "srv",
      steps: [
        { t: "サーバーが証明書チェーンを返す。ACME クライアントの自動更新が止まっていて（タイマーの設定漏れなど）、サーバー証明書の notAfter は昨日で過ぎている。", path: ["srv", "fw", "core", "visp", "phone"], on: ["srv-chain", "srv-renew", "ca-validity"] },
        { t: "スマートフォンは署名をトラストアンカーまでたどれるが、今の時刻が有効期間の外なので検証に失敗し、TLS を打ち切る。", path: ["phone"], on: ["ph-verify", "ph-path", "ph-anchor"] },
        { t: "ブラウザに「この接続ではプライバシーが保護されません」（NET::ERR_CERT_DATE_INVALID）と出る。HSTS を付けたサイトなので、警告を無視して先へ進むこともできない。", path: ["phone"], on: ["srv-hsts", "ph-mitm"] },
      ],
      check: "openssl s_client -connect www.example.jp:443 -servername www.example.jp の出力を openssl x509 -noout -dates に渡して notAfter を見る。サーバーで ACME クライアントの更新のログと、更新を動かすタイマー（cron・systemd timer）を確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる（DNS の TTL とは別のもの）。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "SSH なら家の 198.51.100.7（NAPT のあと）。ファイアウォールはここを見て 22 番を許すか決める。"], ["宛先IPアドレス", 32, "サーバーの 203.0.113.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "SSH なら家の 2001:db8:1::10。"], ["宛先IPアドレス", 128, "サーバーの 2001:db8:80::80。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "クライアントが選んだ番号（例 50000）。"], ["宛先ポート", 16, "22（SSH・SFTP）、80（HTTP・HTTP-01）、443（HTTPS）。ファイアウォールはここを見る。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。ステートフルインスペクションは SYN で接続の始まりを覚える。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    rr: {
      title: "DNS のリソースレコード（答えの1件）", src: [RFC(1035, "DNS の仕組み")],
      fields: [
        ["NAME", 0, "名前。www.example.jp をラベルごとの長さ＋文字で表す（圧縮されることもある）。"],
        ["TYPE", 16, "種類。A は 1、NS は 2、SOA は 6、TXT は 16、AAAA は 28、CAA は 257。"],
        ["CLASS", 16, "クラス。インターネットの IN は 1。"],
        ["TTL", 32, "キャッシュしてよい秒数。ここでは 3600。リゾルバーはこの値を減らしながら覚えておく。"],
        ["RDLENGTH", 16, "後ろの RDATA のバイト数。A なら 4、AAAA なら 16。"],
        ["RDATA", 0, "データ。A なら 203.0.113.80 の4バイト。"],
      ],
    },
    sct: {
      title: "SCT（Signed Certificate Timestamp）", src: [RFC(6962, "Certificate Transparency")],
      fields: [
        ["sct_version", 8, "版。v1 は 0。"],
        ["log_id", 256, "どの CT ログか。ログの公開鍵の SHA-256。"],
        ["timestamp", 64, "ログが受け付けた時刻（ミリ秒）。"],
        ["extensions の長さ", 16, "拡張の長さ。ふつうは 0。"],
        ["extensions", 0, "拡張（ふつうは空）。"],
        ["hash_algorithm", 8, "署名に使うハッシュ。SHA-256 は 4。"],
        ["signature_algorithm", 8, "署名の方式。ECDSA は 3。"],
        ["signature の長さ", 16, "署名のバイト数。"],
        ["signature", 0, "ログの秘密鍵による署名。証明書の中身と時刻に対して付ける。"],
      ],
    },
  },
};
