/*
  シナリオ30：那覇の支店のスイッチの故障を、東京のデータセンターの監視サーバーが SNMP と syslog で見つけて知らせる

  書き方（build.mjs が common/netmap/snmp.json に変える）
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
  RFC 2606 に準じた example.jp）と、私設の 10.0.0.0/8 を使う（支店とデータセンターは通信事業者の
  閉域網〔IP-VPN〕でつながる社内のネットワークなので、IPv4 は私設アドレスのまま、NAT はない）。
  機器の名前・場所・アドレスは仮の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });

export default {
  id: "snmp",
  order: 30,
  title: "ネットワーク監視：機器の故障を SNMP と Syslog で見つけて知らせる",
  lead: "那覇の支店のスイッチとルーターを、東京・大手町のデータセンターの監視サーバー（NMS）が SNMP のポーリングと ping で見張る。ポートのリンクが切れると、スイッチが syslog と SNMP の通知を送り、NMS がしきい値で判断して担当者にメールで知らせ、復旧するまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "branch", label: "那覇支店の社内LAN", place: "okinawa", line: 0 },
    { id: "carrier", label: "通信事業者の閉域網（IP-VPN）", place: "tokyo", line: 0 },
    { id: "edge", label: "データセンターの入口", place: "tokyo", line: 0 },
    { id: "mgmt", label: "データセンターの監視セグメント", place: "tokyo", line: 1 },
    { id: "ops", label: "運用チームの事務所", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支店は那覇、データセンターは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "支店（監視される機器）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "データセンター（監視サーバー）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網の回線が東京まで行く道の例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 那覇〜大手町は海底ケーブルと基幹回線（道は仮の例）
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(3411, "SNMP の全体の構成"), RFC(3412, "SNMP のメッセージ処理"), RFC(3413, "SNMP のアプリケーション"),
    RFC(3414, "SNMPv3 の USM"), RFC(3415, "SNMP の VACM"), RFC(3416, "SNMP の操作（PDU）"),
    RFC(3417, "SNMP のトランスポート（UDP 161・162）"), RFC(3418, "SNMP の MIB（sysUpTime・snmpTrapOID）"),
    RFC(3826, "SNMPv3 の AES"), RFC(7860, "SNMPv3 の HMAC-SHA-2"), RFC(2578, "SMIv2（Counter32 など）"),
    RFC(1213, "MIB-II"), RFC(2863, "IF-MIB（ifOperStatus・linkDown）"),
    RFC(5424, "syslog プロトコル"), RFC(5426, "syslog の UDP（514）"), RFC(6587, "syslog の TCP（Historic）"),
    RFC(5425, "syslog の TLS（6514）"), RFC(3164, "BSD syslog"),
    RFC(5905, "NTPv4"), RFC(792, "ICMP"), RFC(4443, "ICMPv6"), RFC(4861, "IPv6 の近隣探索"),
    RFC(826, "ARP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(6409, "メールの投稿（587）"), RFC(5321, "SMTP"),
  ],
  devices: [
    /* ---------------- 那覇支店 ---------------- */
    {
      id: "sw", l: "支店スイッチ", full: "支店のアクセススイッチ（naha-sw01、SNMP エージェント）", zone: "branch", col: 0, row: 1, icon: "network", t: "L2 スイッチ",
      v4: "10.20.99.2（管理用）", v6: "2001:db8:20:99::2（管理用）",
      r: "このシナリオで見張られる機器。支店の PC や無線 AP をつなぐ。中で SNMP エージェントと syslog と NTP のクライアントが動き、自分の状態を東京の監視サーバーに知らせる。",
      c: [
        {
          id: "sw-mgmt", l: "管理用のSVI", ly: "L3", v4: "VLAN 99：10.20.99.2/24", v6: "VLAN 99：2001:db8:20:99::2/64",
          r: "L2 スイッチ自身が IP で話すための口。監視の通信はすべてこのアドレスから出て、このアドレスに届く。",
          rel: ["rt-subif"],
          c: [
            { id: "sw-mvlan", l: "管理VLAN", ly: "L2", v: "VLAN 99", r: "利用者の PC の VLAN と分け、監視や設定の通信だけを流す。利用者の PC から機器の管理画面に届きにくくなる。" },
            { id: "sw-inband", l: "インバンド管理", ly: "L3", r: "この支店では、ふだんの通信と同じ回線（閉域網）で監視する。回線が切れると監視もできなくなるのが弱み。", rel: ["sw-oob"] },
            { id: "sw-oob", l: "アウトオブバンド管理", ly: "L2", r: "別の回線（携帯回線のコンソールサーバーなど）で機器につなぐ方法。閉域網ごと止まったときの予備として用意しておく。" },
            { id: "sw-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.20.99.1", v6: "fe80::1", r: "監視サーバーは別のネットワーク（東京）にあるので、管理の通信は支店ルーターに渡す。", rel: ["rt-subif"] },
            { id: "sw-arp", l: "ARP", ly: "L2", ip: 4, v: "10.20.99.1 → 00:00:5E:00:53:01", r: "ゲートウェイ 10.20.99.1 の MAC アドレスを調べる。" },
            { id: "sw-nd", l: "近隣探索", ly: "L3", ip: 6, r: "IPv6 では ICMPv6 の近隣要請・近隣広告でゲートウェイの MAC アドレスを調べる。", rel: ["rt-ra"] },
            {
              id: "sw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/24（ルーターへ）",
              r: "ルーターへの上りのポート。利用者の VLAN と管理 VLAN 99 を1本で運ぶ。",
              c: [{ id: "sw-tag", l: "VLANタグ", ly: "L2", v: "VID 99", r: "管理の通信のフレームには VID 99 のタグを付けてルーターへ送る。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] }],
            },
          ],
        },
        {
          id: "sw-agent", l: "SNMPエージェント", ly: "L7",
          r: "監視サーバーの問い合わせに MIB の値で答え、ポートが切れたなどの出来事を自分から通知する。",
          rel: ["nms-mgr"],
          c: [
            {
              id: "sw-mib", l: "MIB", ly: "L7",
              r: "スイッチが答えられる値の一覧。機器名・起動からの時間・ポートごとの状態や流量が木の形に並ぶ。",
              c: [
                { id: "sw-oid", l: "OID", ly: "L7", v: "1.3.6.1.2.1.2.2.1.8.10", r: "ifIndex 10 のポートの ifOperStatus を指す番号。どのメーカーの機器でも同じ番号で同じ値を指せる。" },
                { id: "sw-internet", l: "internet", ly: "L7", v: "1.3.6.1", r: "ほとんどの OID はこの枝から始まる。標準の MIB もメーカーの MIB もこの下にある。" },
                { id: "sw-mib2", l: "mib-2", ly: "L7", v: "1.3.6.1.2.1", r: "標準の MIB の枝。system・interfaces などのグループがここにある。" },
                { id: "sw-ent", l: "enterprises", ly: "L7", v: "1.3.6.1.4.1", r: "温度や電源など、メーカーの独自の値はこの下。監視サーバーにはメーカーの MIB ファイルを読み込ませておく。" },
                { id: "sw-system", l: "system グループ", ly: "L7", v: "1.3.6.1.2.1.1", r: "機器そのものの情報の枝。監視サーバーは登録のときにまずここを読む。" },
                { id: "sw-sysdescr", l: "sysDescr と sysObjectID", ly: "L7", r: "監視サーバーは sysObjectID を見て、どのメーカーのどの機種かを判断し、使うテンプレートを選ぶ。" },
                { id: "sw-gauge", l: "Gauge32 と TimeTicks", ly: "L7", r: "sysUpTime は TimeTicks、ポートの速度（ifSpeed）は Gauge32。カウンターと違い、そのまま今の値として使う。" },
                { id: "sw-sysname", l: "sysName", ly: "L7", v: "sysName.0 = \"naha-sw01\"", r: "監視サーバーの画面に出す機器の名前。表ではないので最後に .0 を付けて読む。" },
                { id: "sw-uptime", l: "sysUpTime", ly: "L7", v: "sysUpTime.0 = 8640000（1日）", r: "SNMP の部分が起動してからの時間（1/100 秒）。値が急に小さくなったら、機器が再起動したと分かる。通知の1つめの値にも入る。" },
                { id: "sw-sysloc", l: "sysLocation と sysContact", ly: "L7", v: "Naha-Branch 2F Rack1", r: "障害のとき、監視の画面から「どこにあるか、だれに連絡するか」がすぐ分かる。" },
              ],
            },
            {
              id: "sw-iftable", l: "ifTable と ifIndex", ly: "L7", v: "ifIndex 10 = Gi1/0/10",
              r: "ポートごとの値の表。列の OID のうしろに ifIndex を付けて、どのポートの値かを指す。",
              c: [
                { id: "sw-ifdescr", l: "ifDescr", ly: "L7", v: "GigabitEthernet1/0/10", r: "ifIndex 10 がどのポートかを名前で確かめる。ここには無線 AP がつながっている。" },
                { id: "sw-ifoper", l: "ifOperStatus と ifAdminStatus", ly: "L7", v: "admin up(1)・oper down(2)", r: "設定は up（shutdown していない）なのに、実際の状態が down。ケーブルや相手の機器の問題だと分かる。", rel: ["sw-linkdown"] },
                { id: "sw-ifin", l: "ifInOctets", ly: "L7", v: "Counter32", r: "ポートが受けたバイト数の積み上げ。2回読んだ差を時間で割ると流量になる。" },
                { id: "sw-ifhc", l: "ifHCInOctets", ly: "L7", v: "1.3.6.1.2.1.31.1.1.1.6.10（Counter64）", r: "1 Gbps のポートなので 64 ビット版を読む。Counter64 は v1 では読めず、v2c・v3 で読む。" },
                { id: "sw-counter", l: "Counter32 と Counter64", ly: "L7", r: "増えるだけの型。値そのものより「前回との差」に意味がある。", c: [{ id: "sw-wrap", l: "カウンターの一周", ly: "L7", v: "1 Gbps で最短 約34秒", r: "32 ビットのカウンターは速いポートではポーリングの間に一周してしまうので、64 ビット版を使う。" }] },
              ],
            },
            { id: "sw-port", l: "SNMP のポート", ly: "L4", v: "UDP 161（問い合わせ）・UDP 162（通知）", r: "スイッチは UDP 161 で GET を待ち、通知は監視サーバーの UDP 162 へ送る。" },
            {
              id: "sw-resp", l: "Response", ly: "L7", r: "GET・GETNEXT・GETBULK に、OID と値の組を入れて答える PDU。",
              c: [
                { id: "sw-errst", l: "error-status と error-index", ly: "L7", v: "noError(0)", r: "うまく読めれば 0。書き込みの view がないのに set されると noAccess などを返す。" },
                { id: "sw-nosuch", l: "noSuchObject と endOfMibView", ly: "L7", r: "walk で表の最後まで来ると endOfMibView が返り、監視サーバーは読むのをやめる。" },
              ],
            },
            { id: "sw-showsnmp", l: "show snmp", ly: "L7", r: "受けた・断った要求の数や、送った通知の数を見る。認証のエラーが増えていないかもここで分かる。" },
          ],
        },
        {
          id: "sw-v3", l: "SNMPv3", ly: "L7",
          r: "閉域網の中でも、監視の値やパスワードが読まれたり書き換えられたりしないよう、v3 のユーザーで認証と暗号化をする。",
          rel: ["sw-v2c"],
          c: [
            {
              id: "sw-usm", l: "USM", ly: "L7",
              r: "ユーザー nms1 ごとに、改ざん・なりすまし・盗み見・古いメッセージの使い回しを防ぐ。",
              c: [
                { id: "sw-hmac", l: "HMAC-SHA と HMAC-MD5", ly: "L7", v: "HMAC-SHA-256（RFC 7860）", r: "認証のパスワードから作った鍵でメッセージの HMAC を計算し、合わなければ捨てる。" },
                { id: "sw-aes", l: "SNMPv3 の暗号", ly: "L7", v: "CFB128-AES-128", r: "scopedPDU（OID と値）を AES で暗号化する。DES は弱いので使わない。" },
                { id: "sw-window", l: "時刻の窓", ly: "L7", v: "±150 秒", r: "engineBoots と engineTime がずれすぎたメッセージは、盗んで送り直されたものとして捨てる。これはエンジンどうしの時刻で、NTP の時計とは別。" },
                { id: "sw-engine", l: "snmpEngineID", ly: "L7", v: "80:00:00:09:03:00:00:5E:00:53:02", r: "このスイッチの SNMP エンジンの名前。GET ではスイッチが権威エンジンになり、鍵も時刻の窓もこの engineID に結びつく。" },
                { id: "sw-keyloc", l: "鍵のローカライズ", ly: "L7", r: "同じパスワードでも機器ごとに別の鍵になるので、1台から鍵が漏れても他の機器は守られる。" },
              ],
            },
            {
              id: "sw-vacm", l: "VACM", ly: "L7",
              r: "認証されたユーザーが、MIB のどの範囲を読める・書ける・通知できるかを決める。",
              c: [
                { id: "sw-group", l: "SNMP グループ", ly: "L7", v: "snmp-server group MON v3 priv read MON-VIEW", r: "グループ MON は authPriv でしか使えず、読むだけ（write view なし）。" },
                { id: "sw-view", l: "SNMP ビュー", ly: "L7", v: "MON-VIEW：mib-2 included", r: "監視に要る枝だけを見せる。書き込みの view を付けないので set はできない。" },
                { id: "sw-acl", l: "SNMP の ACL", ly: "L3", v: "送信元 10.10.50.10 だけ許可", r: "監視サーバー以外からの問い合わせには答えない。" },
              ],
            },
            {
              id: "sw-authpriv", l: "authPriv", ly: "L7", r: "認証（HMAC）と暗号化（AES）の両方を使う、いちばん安全なレベル。",
              c: [
                { id: "sw-authnopriv", l: "authNoPriv", ly: "L7", r: "認証だけで暗号化しない。改ざんは防げるが、OID と値は読まれる。" },
                { id: "sw-noauth", l: "noAuthNoPriv", ly: "L7", r: "ユーザー名が合うだけ。v2c のコミュニティ名と同じくらいの守りしかない。" },
              ],
            },
            { id: "sw-user", l: "snmp-server user", ly: "L7", v: "ユーザー nms1・グループ MON・認証 SHA-256・暗号 AES-128", r: "v3 のユーザーを作る。パスワードは running-config に出ないので show snmp user で確かめる。" },
            { id: "sw-v2c", l: "SNMPv2c", ly: "L7", r: "古い機器はコミュニティ名だけの v2c で監視することがあるが、文字列が暗号化されずに流れる。", c: [{ id: "sw-community", l: "コミュニティ名", ly: "L7", v: "public のままにしない", r: "合言葉の文字列。パケットをのぞかれると読まれるので、この支店では使わず v3 にした。" }] },
          ],
        },
        {
          id: "sw-notify", l: "snmp-server host", ly: "L7", v: "snmp-server host 10.10.50.10 informs version 3 priv nms1",
          r: "通知の宛先を監視サーバーにする。informs を付けたので、返事を待つ inform で送る。",
          c: [
            { id: "sw-enable", l: "snmp-server enable traps", ly: "L7", v: "snmp-server enable traps snmp linkdown linkup", r: "リンクのダウンとアップの通知を作るように決める。" },
            { id: "sw-trap", l: "trap", ly: "L7", r: "送りっぱなしの通知。UDP なので途中で落ちてもスイッチには分からない。", rel: ["sw-inform"] },
            { id: "sw-inform", l: "inform", ly: "L7", r: "監視サーバーが受け取ると Response を返し、返らなければ送り直す。v3 の inform では受け手の監視サーバーが権威エンジンになるので、スイッチはその engineID で作った鍵を使う。" },
            {
              id: "sw-linkdown", l: "linkDown 通知", t: false, ly: "L7", v: "1.3.6.1.6.3.1.1.5.3",
              d: "IF-MIB で決まった通知の1つ。インタフェースの ifOperStatus が down になったときに送り、ifIndex・ifAdminStatus・ifOperStatus の値を添える。戻ったときは linkUp（1.3.6.1.6.3.1.1.5.4）。",
              s: [RFC(2863, "IF-MIB")],
              r: "Gi1/0/10 が down になったので、この通知を送る。",
              c: [{ id: "sw-trapoid", l: "snmpTrapOID", ly: "L7", v: "snmpTrapOID.0 = linkDown", r: "通知の中身の2つめに、どの通知かを OID で入れる。1つめは sysUpTime.0。" }],
            },
            { id: "sw-trapsrc", l: "snmp-server trap-source", ly: "L3", v: "Vlan99", r: "通知の送信元を管理用のアドレスにそろえ、監視サーバーが機器を見分けられるようにする。" },
          ],
        },
        {
          id: "sw-syslog", l: "syslog", ly: "L7",
          r: "ポートの状態が変わったなどの出来事を、文章のログにして syslog サーバーへ送る。SNMP の値より詳しい経緯が残る。",
          rel: ["sl-srv"],
          c: [
            {
              id: "sw-sev", l: "重大度レベル", ly: "L7", v: "0〜7",
              r: "ログの重さ。syslog サーバーへは 5（notifications）以上の重さを送るように決めてある。",
              c: [
                { id: "sw-err", l: "errors", ly: "L7", v: "3", r: "%LINK-3-UPDOWN の 3。物理のリンクが切れたのはエラーの状態。" },
                { id: "sw-notif", l: "notifications", ly: "L7", v: "5", r: "%LINEPROTO-5-UPDOWN の 5。正常だが大事な出来事。" },
              ],
            },
            {
              id: "sw-fac", l: "ファシリティ", ly: "L7", v: "local7（23）",
              r: "ログの分類。syslog サーバーは、ファシリティで保存先のファイルを分ける。",
              c: [
                { id: "sw-logfac", l: "logging facility", ly: "L7", v: "logging facility local7", r: "ネットワーク機器のログを local7 にまとめる（初期値）。" },
                { id: "sw-pri", l: "PRI", tc: ["ccna"], ly: "L7", v: "<187>（23 × 8 ＋ 3）", r: "メッセージの先頭に付く、ファシリティと重大度を1つにした数。" },
              ],
            },
            {
              id: "sw-msgfmt", l: "ログメッセージの形", ly: "L7",
              r: "「時刻: %ファシリティ-レベル-ニーモニック: 説明」の形で出る。",
              c: [
                { id: "sw-updown", l: "%LINK-3-UPDOWN と %LINEPROTO-5-UPDOWN", ly: "L7", v: "%LINK-3-UPDOWN: Interface GigabitEthernet1/0/10, changed state to down", r: "物理のリンクが切れたことを示すログ。続いて回線プロトコルのログも出る。" },
                { id: "sw-mnemonic", l: "ニーモニック", ly: "L7", v: "UPDOWN", r: "メッセージの種類を1つに決める短い名前。監視サーバーはこれで「リンクの変化」と判断する。" },
                { id: "sw-ts", l: "service timestamps", ly: "L7", v: "service timestamps log datetime msec localtime show-timezone", r: "ログに日時をミリ秒まで付ける。時刻が合っていなければ意味がないので、NTP とセットで使う。", rel: ["sw-ntp"] },
              ],
            },
            {
              id: "sw-5424", l: "RFC 5424", ly: "L7",
              r: "今の syslog のメッセージの形。年と時差つきの時刻（TIMESTAMP）とホスト名を入れる。この支店のスイッチはこの形で送るよう設定してある。",
              c: [
                { id: "sw-3164", l: "RFC 3164", ly: "L7", r: "古い形。時刻に年も時差もないので、ほかの機器のログと並べにくい。" },
                { id: "sw-syslogmsg", l: "syslog メッセージ（RFC 5424）", t: false, ly: "L7", d: "RFC 5424 の syslog の1行。HEADER（PRI・VERSION・TIMESTAMP・HOSTNAME・APP-NAME・PROCID・MSGID）、STRUCTURED-DATA、MSG の順に並ぶ。", s: [RFC(5424, "syslog プロトコル")], r: "下の図で、どこに何が入るかを確かめる。", c: [{ id: "hdr-syslog", hdr: "syslog" }] },
              ],
            },
            {
              id: "sw-loghost", l: "logging host と logging trap", ly: "L7", v4: "logging host 10.10.50.20", v6: "logging host ipv6 2001:db8:10:50::20",
              r: "ログの送り先を syslog サーバーにし、logging trap notifications で送るレベルを決める。",
              c: [
                { id: "sw-logbuf", l: "logging buffered", ly: "L7", r: "送るだけでなく、スイッチのメモリにもためておく。回線が切れて syslog サーバーに届かなかったログも、あとで show logging で見られる。", c: [{ id: "sw-showlog", l: "show logging", ly: "L7", r: "送り先ごとのレベルと、メモリにたまったログを見る。" }] },
                { id: "sw-logsrc", l: "logging source-interface", ly: "L3", v: "Vlan99", r: "ログの送信元を管理用のアドレスにそろえる。" },
                { id: "sw-logport", l: "syslog のポート", ly: "L4", v: "UDP 514", r: "ふつうは UDP 514 で送る。送りっぱなしなので、回線が混むと落ちることがある。" },
                { id: "sw-logtcp", l: "syslog over TCP", t: false, ly: "L4", v: "TCP 514 が使われることが多い", d: "syslog を TCP で運ぶやり方。RFC 6587 は Historic（記録のための RFC）で、決まったポート番号はなく、実際には TCP 514 がよく使われる。メッセージの区切りは長さを前に付けるか、改行で区切る。", s: [RFC(6587, "syslog の TCP")], r: "落ちると困るログは TCP で送る。ただし標準の番号ではないので、送る側と受ける側でポートを合わせる。" },
                { id: "sw-logtls", l: "syslog over TLS", ly: "TLS", v: "TCP 6514", r: "ログを暗号化して届けたいときの標準のやり方。インターネットを通すならこれを選ぶ。" },
              ],
            },
          ],
        },
        {
          id: "sw-ntp", l: "NTP クライアントモード", ly: "L7", v4: "ntp server 10.10.50.123", v6: "ntp server 2001:db8:10:50::123",
          r: "データセンターの NTP サーバーに時刻を合わせる。全部の機器の時計がそろうと、ログや通知の時刻を並べて同じ出来事だと分かる。",
          rel: ["ntp-srv"],
          c: [
            { id: "sw-star", l: "NTP と時刻の「*」", ly: "L7", v: "*Mar  1 00:07:12（合っていない）", r: "時刻の頭の * は、時計が NTP で合っていない印。ログの時刻を信じてはいけない。" },
            { id: "sw-ntpauth", l: "NTP 認証", ly: "L7", r: "にせの NTP サーバーに時計をずらされないよう、鍵で答えを確かめる。" },
            { id: "sw-ntpassoc", l: "show ntp associations", ly: "L7", r: "どの NTP サーバーと同期しているかを見る。先頭に * が付いた相手に合わせている。" },
          ],
        },
        {
          id: "sw-if", l: "インタフェースの状態", ly: "L2", v: "Gi1/0/10 is down, line protocol is down",
          r: "ケーブルが抜けて物理のリンクが落ちると、下の層から順に down になる。SNMP の ifOperStatus と同じ考え方。",
          rel: ["sw-ifoper"],
          c: [{ id: "sw-showif", l: "show interfaces", ly: "L2", r: "現地で状態・エラーの数・最後に変わった時刻を見る。監視の画面と同じことを機器の側で確かめる。" }],
        },
        {
          id: "sw-udp", l: "UDPヘッダー", t: "UDP ヘッダー", ly: "L4",
          r: "SNMP（161・162）も syslog（514）も NTP（123）も UDP で運ぶ。接続を作らないので、機器が弱っていても送れる。",
          c: [
            { id: "hdr-udp", hdr: "udp" },
            { id: "sw-snmpmsg", l: "SNMPv3 のメッセージ", t: false, ly: "L7", d: "SNMPv3 の1つのメッセージ。版・メッセージ ID・msgFlags などのヘッダー、USM の欄（engineID・ユーザー名・HMAC・暗号の種）、scopedPDU の順に BER で符号化して並べる。", s: [RFC(3412, "SNMP のメッセージ処理"), RFC(3414, "SNMPv3 の USM")], r: "GET も inform も、この形で UDP に入れる。", c: [{ id: "hdr-snmp3", hdr: "snmp3" }] },
            { id: "sw-frame", l: "Ethernet II フレーム", ly: "L2", r: "支店の LAN を流れる単位。宛先 MAC は支店ルーター。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "sw-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先のアドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.20.99.2、宛先は監視サーバーなどの 10.10.50.x。閉域網なので途中で書き換わらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "sw-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く 40 バイトの基本ヘッダー。送信元・宛先のアドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:20:99::2、宛先は 2001:db8:10:50::x。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "rt", l: "支店ルーター", full: "支店のルーター（naha-rt01）", zone: "branch", col: 1, row: 1, icon: "router", t: false,
      v4: "10.20.99.1（LAN）・10.255.20.2（閉域網側）", v6: "2001:db8:20:99::1（LAN）",
      d: "支店の LAN と通信事業者の閉域網をつなぐルーター。支店の VLAN ごとのゲートウェイになり、東京宛ての通信を閉域網へ送る。",
      s: [RFC(791, "IPv4")],
      r: "支店の出口。これ自身も SNMP で見張られる機器で、スイッチの管理の通信を東京へ中継する。",
      c: [
        { id: "rt-subif", l: "サブインタフェース", ly: "L3", v: "Gi0/0.99（encapsulation dot1q 99）", r: "スイッチから来る VLAN 99 のタグ付きフレームを受け、管理 VLAN のゲートウェイになる。", rel: ["sw-tag"] },
        { id: "rt-ra", l: "RA", ly: "L3", ip: 6, v: "2001:db8:20:99::/64", r: "管理 VLAN にプレフィックスとゲートウェイを知らせる。スイッチの管理アドレスは手で決めてあり、ゲートウェイだけ RA で知る。" },
        { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを通るたびに1減る（IPv6 ではホップリミット）。MAC アドレスもここで付け替わる。" },
        { id: "rt-ipsla", l: "IP SLA", ly: "L3", r: "ルーター自身が東京のルーターへ定期的に試しのパケットを送り、遅延や損失を測る。結果は SNMP で監視サーバーから読める。" },
      ],
    },
    /* ---------------- 閉域網 ---------------- */
    {
      id: "wan", l: "閉域網", full: "通信事業者の閉域網（IP-VPN）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: "IP-VPN",
      r: "那覇の支店と東京のデータセンターを結ぶ、インターネットとは別の社内専用の網。海底ケーブルと基幹回線の上で、会社ごとに分けて運ぶ。",
      c: [
        { id: "wan-mpls", l: "MPLS", ly: "L3", r: "事業者の網の中ではラベルで運ぶので、会社どうしで私設アドレスが重なってもまざらない。会社の側からは途中のルーターは見えにくい。" },
        { id: "wan-sla", l: "SLA", ly: "L7", r: "事業者と約束した稼働率や遅延。監視のデータは、約束どおりかを確かめる材料にもなる。" },
      ],
    },
    /* ---------------- データセンターの入口 ---------------- */
    {
      id: "dcrt", l: "DCルーター", full: "データセンターのルーター（tky-rt01）", zone: "edge", col: 0, row: 1, icon: "router", t: false,
      v4: "10.255.10.2（閉域網側）", v6: "2001:db8:10:ff::2",
      d: "データセンターの LAN と閉域網をつなぐルーター。各支店宛ての経路を持ち、データセンター内のファイアウォールへ渡す。",
      s: [RFC(791, "IPv4")],
      r: "東京側の出入口。支店から来た通知やログを、ファイアウォールを通して監視セグメントへ送る。",
      c: [{ id: "dcrt-rtable", l: "ルーティングテーブル", ly: "L3", v4: "10.20.0.0/16 → 閉域網", v6: "2001:db8:20::/48 → 閉域網", r: "那覇支店宛ての経路は閉域網へ、監視セグメント宛てはファイアウォールへ送る。" }],
    },
    {
      id: "fw", l: "ファイアウォール", zone: "edge", col: 1, row: 1, icon: "wall",
      r: "監視セグメントの前で、支店から来る通信を決まったものだけ通す。",
      c: [
        {
          id: "fw-rule", l: "許可ルール", t: false, ly: "L4",
          v: "支店 → 監視セグメント：UDP 162・514・123／監視サーバー → 支店：UDP 161・ICMP",
          d: "ファイアウォールが通してよい通信を、送信元・宛先・プロトコル・ポート番号の組で書いたもの。どれにも当たらない通信は最後に拒否する。",
          s: [{ label: "NIST SP 800-41 Rev.1「Guidelines on Firewalls and Firewall Policy」", href: "https://csrc.nist.gov/pubs/sp/800/41/r1/final" }],
          r: "監視に要る UDP の番号だけを、決まった向きに開ける。開け忘れると通知だけが届かない、のような気づきにくい障害になる。",
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "監視サーバーが出した GET（UDP 161）への Response は、行きの通信を覚えておいて戻りを通す。" },
      ],
    },
    /* ---------------- 監視セグメント ---------------- */
    {
      id: "nms", l: "監視サーバー", full: "監視サーバー（NMS、10.10.50.10）", zone: "mgmt", col: 0, row: 1, icon: "chart-line", t: false,
      v4: "10.10.50.10", v6: "2001:db8:10:50::10",
      d: "ネットワーク管理システム（NMS）。SNMP マネージャーとして機器の値を集めてグラフにし、通知を受け、しきい値を超えたら担当者に知らせるソフトが動くサーバー。",
      s: [RFC(3411, "SNMP の全体の構成")],
      r: "このシナリオの見張り役。5分ごとに支店の機器を問い合わせ、通知を受け、異常を担当者にメールで知らせる。",
      c: [
        {
          id: "nms-mgr", l: "SNMPマネージャー", t: "SNMP マネージャー", ly: "L7",
          r: "支店のスイッチに GET を出して値を集め、inform を受けて Response を返す側。",
          c: [
            {
              id: "nms-poll", l: "ポーリング", ly: "L7", v: "5分ごと",
              r: "決まった間隔で問い合わせる。間隔のあいだの変化は見えないので、すぐ知りたいことは通知で受ける。",
              c: [
                { id: "nms-get", l: "GET・GETNEXT・GETBULK", t: "get-request / get-next-request / get-bulk-request", ly: "L7", v: "GET sysUpTime.0・sysName.0", r: "GET で決まった値、GETNEXT で次の値、GETBULK で表をまとめて読む。答えは Response で返る。" },
                { id: "nms-bulk", l: "non-repeaters と max-repetitions", ly: "L7", v: "non-rep 0・max-rep 24", r: "ifTable の列を 24 行ずつ1往復で読む。GETNEXT を何十往復もしなくて済む。" },
                { id: "nms-set", l: "set要求", ly: "L7", r: "値を書き換える要求。このシナリオの監視は読むだけで、スイッチの view でも set を許していない。" },
                { id: "nms-walk", l: "walk", ly: "L7", r: "前の答えの OID で GETNEXT・GETBULK をくり返し、ポートの表を最後まで読む。" },
              ],
            },
            {
              id: "nms-pdu", l: "PDU", ly: "L7", v: "GetRequest(0)・GetNextRequest(1)・Response(2)・GetBulkRequest(5)・InformRequest(6)・Report(8)",
              r: "メッセージの中の「操作」の部分。",
              c: [
                { id: "nms-reqid", l: "request-id", ly: "L7", v: "4711", r: "UDP なので答えの順番が入れ替わることがある。同じ番号で要求と答えを結ぶ。" },
                { id: "nms-vb", l: "variable-bindings", ly: "L7", v: "sysUpTime.0 = NULL", r: "要求では値は空。答えで値が入る。" },
                { id: "nms-report", l: "Report", ly: "L7", r: "v3 の最初の問い合わせに、スイッチが engineID と engineBoots・engineTime を Report で返す。認証に失敗したときも Report で知らせる。" },
              ],
            },
            {
              id: "nms-msgflags", l: "msgFlags", ly: "L7", v: "0x07（要求）・0x03（答え）",
              r: "auth・priv・reportable のビット。authPriv の要求なら 3 ビット全部が立つ。",
              c: [
                { id: "nms-secparam", l: "msgSecurityParameters", ly: "L7", r: "ユーザー名 nms1・engineID・engineBoots・engineTime・HMAC・暗号の種が入る。ここは暗号化されない。" },
                { id: "nms-scoped", l: "scopedPDU", ly: "L7", r: "authPriv なので、OID と値の入ったこの部分は丸ごと AES で暗号化される。" },
              ],
            },
          ],
        },
        {
          id: "nms-traffic", l: "トラフィック監視", ly: "L7",
          r: "ifHCInOctets などのカウンターを5分ごとに読み、ポートごとの流量のグラフにする。",
          c: [{ id: "nms-util", l: "使用率", tc: ["ccna"], ly: "L7", v: "（差のバイト数 × 8）÷（300 秒 × 1 Gbps）", r: "上りのポートの使用率が 80% を超え続けたら、回線を太くする目安にする。" }],
        },
        {
          id: "nms-alive", l: "死活監視", ly: "L3",
          r: "SNMP とは別に、ping で機器が生きているかを1分ごとに確かめる。SNMP が答えないのが機器の故障か SNMP の設定の問題かを切り分けられる。",
          c: [
            { id: "nms-ping", l: "ping", ly: "L3", v4: "ping 10.20.99.2", v6: "ping 2001:db8:20:99::2", r: "3回続けて答えがなければ「機器ダウン」と判断する。" },
            { id: "nms-icmp", l: "ICMP", ly: "L3", ip: 4, v: "エコー要求 Type 8 → エコー応答 Type 0", r: "IPv4 の ping はこのメッセージで往復時間を測る。" },
            { id: "nms-icmpv6", l: "ICMPv6", ly: "L3", ip: 6, v: "エコー要求 Type 128 → エコー応答 Type 129", r: "IPv6 の ping は ICMPv6 のエコー要求と応答を使う。" },
          ],
        },
        {
          id: "nms-recv", l: "通知の受信", t: false, ly: "L7", v: "UDP 162 で待つ",
          d: "SNMP の通知受信アプリケーション。UDP 162 で trap と inform を受け、inform には Response を返す。受けた通知を監視の画面とイベントの記録に入れる。",
          s: [RFC(3413, "SNMP のアプリケーション"), RFC(3417, "SNMP のトランスポート")],
          r: "スイッチからの linkDown の inform を受け、すぐ画面を赤くする。ポーリングの5分を待たずに気づける。",
          rel: ["sw-inform"],
        },
        {
          id: "nms-thresh", l: "しきい値", ly: "L7",
          r: "「ポートが down」「ping が3回失敗」「使用率 80% が15分続く」など、超えたら知らせる境目を決めておく。",
          c: [
            { id: "nms-static", l: "固定のしきい値", ly: "L7", v: "使用率 80%", r: "決めた数を超えたら知らせる。夜は空いているのがふつう、のような変化は考えない。" },
            {
              id: "nms-correlate", l: "イベントの相関", t: false, ly: "L7",
              d: "複数の機器や仕組みから届いた通知やログを、時刻・機器・内容で結びつけ、同じ出来事によるものを1つにまとめること。",
              s: [{ label: "NIST SP 800-92「Guide to Computer Security Log Management」", href: "https://csrc.nist.gov/pubs/sp/800/92/final" }],
              r: "inform と syslog が同じ時刻に同じポートのことを言っているので、1件の障害としてまとめ、メールを何通も送らない。",
              rel: ["ntp-why"],
            },
            { id: "nms-isolate", l: "障害の切分け", ly: "L7", r: "ping は通る・SNMP も答える・1つのポートだけ down、なので「機器ではなくそのポートの先」と絞れる。" },
          ],
        },
      ],
    },
    {
      id: "sl", l: "syslogサーバー", full: "syslog サーバー（10.10.50.20）", zone: "mgmt", col: 1, row: 1, icon: "report-search", t: "syslog サーバー",
      v4: "10.10.50.20", v6: "2001:db8:10:50::20",
      r: "全部の機器のログを受けて、時刻の順に保存し、検索できるようにする。",
      c: [
        { id: "sl-srv", l: "UDP 514 の受信", t: false, ly: "L4", v: "UDP 514", d: "syslog を UDP で受けるときの決まったポート番号。受け手は 514 番で受け付けなければならない。", s: [RFC(5426, "syslog の UDP")], r: "支店のスイッチのログをここで受ける。1つのデータグラムに1つのメッセージが入る。" },
        { id: "sl-store", l: "ログの保存と検索", t: false, ly: "L7", d: "集めたログを機器や時刻で分けて一定の期間ためておき、あとから探せるようにすること。改ざんされないよう、書き込みだけできる場所に置くこともある。", s: [{ label: "NIST SP 800-92「Guide to Computer Security Log Management」", href: "https://csrc.nist.gov/pubs/sp/800/92/final" }], r: "障害のあとで「いつ・どのポートが・何回」切れたかをさかのぼって調べる。" },
        { id: "sl-siem", l: "SIEM", ly: "L7", r: "セキュリティの目的では、ここに集めたログを SIEM に渡して相関分析する。" },
      ],
    },
    {
      id: "ntp-srv", l: "NTPサーバー", full: "NTP サーバー（10.10.50.123）", zone: "mgmt", col: 0, row: 0, icon: "clock", t: "NTP サーバー",
      v4: "10.10.50.123", v6: "2001:db8:10:50::123",
      r: "社内の機器が時刻を合わせる先。外の正確な時刻源に合わせ、支店の機器にも配る。",
      c: [
        { id: "ntp-proto", l: "NTP", ly: "L7", v: "UDP 123", r: "問い合わせと答えに入れた時刻から、ずれと往復の遅延を計算して時計を直す。" },
        { id: "ntp-stratum", l: "ストラタム", ly: "L7", v: "このサーバーは 2、スイッチは 3", r: "外のストラタム1から時刻をもらうので、社内の機器はそこから何段目かになる。" },
        { id: "ntp-ts", l: "タイムスタンプ T1〜T4", ly: "L7", r: "送った・受けた・返した・受け取った時刻の4つで、回線の遅延を差し引いて合わせる。" },
        {
          id: "ntp-why", l: "時刻をそろえる理由", t: false, ly: "L7",
          d: "複数の機器のログや通知を時刻で並べて突き合わせるには、全部の機器の時計が同じ基準に合っている必要がある。時計がずれていると、出来事の順番や因果を取り違える。",
          s: [{ label: "NIST SP 800-92「Guide to Computer Security Log Management」", href: "https://csrc.nist.gov/pubs/sp/800/92/final" }, RFC(5905, "NTPv4")],
          r: "スイッチの syslog の時刻、監視サーバーが inform を受けた時刻、担当者のメールの時刻が同じ基準になり、「10時15分42秒に Gi1/0/10 が切れた」と1本の話にできる。",
          rel: ["nms-correlate"],
        },
      ],
    },
    {
      id: "mail", l: "メールサーバー", full: "社内のメールサーバー（mail.example.jp）", zone: "mgmt", col: 1, row: 0, icon: "mail-forward", t: false,
      v4: "10.10.50.25", v6: "2001:db8:10:50::25",
      d: "メールを受け取って宛先のメールボックスへ届けるサーバー。SMTP でメールを受け、利用者は IMAP などで取り出す。",
      s: [RFC(5321, "SMTP"), RFC(6409, "メールの投稿（587）")],
      r: "監視サーバーが出した障害のお知らせメールを受け、運用チームのメールボックスに入れる。",
      c: [
        { id: "mail-smtp", l: "SMTP", ly: "L7", v: "To: noc@example.jp", r: "監視サーバーがメールソフトの役になって、障害のお知らせを送る。" },
        { id: "mail-sub", l: "サブミッションポート", ly: "L4", v: "TCP 587", r: "監視サーバーからは 587 番に SMTP-AUTH で送る。だれでも中継できるようにはしない。" },
        { id: "mail-tls", l: "SMTP over TLS", ly: "TLS", v: "STARTTLS", r: "お知らせには機器の名前やアドレスが入るので、暗号化して送る。" },
      ],
    },
    /* ---------------- 運用チーム ---------------- */
    {
      id: "ops", l: "担当者のPC", full: "運用担当者の PC（10.10.60.5）", zone: "ops", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "10.10.60.5", v6: "2001:db8:10:60::5",
      d: "ネットワークの運用担当者が使うパソコン。メールで障害の知らせを受け、監視サーバーの画面を開いて状況を確かめる。",
      s: [RFC(5321, "SMTP")],
      r: "知らせを受けて動く人。原因を絞り、支店の人に頼んでケーブルを直してもらう。",
      c: [
        { id: "ops-incident", l: "インシデント管理", ly: "L7", r: "障害を記録して優先度を決め、解決まで追いかける。終わったら記録を閉じる。" },
        { id: "ops-esc", l: "エスカレーション", tc: ["sc"], ly: "L7", r: "15分で直らなければ、現地の業者や上の担当に引き継ぐ。" },
        { id: "ops-mttr", l: "MTTR", ly: "L7", v: "例：18分", r: "知らせから復旧までの時間。通知が早く届くほど短くなる。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["sw", "rt"], ["rt", "wan"], ["wan", "dcrt"], ["dcrt", "fw"],
    ["fw", "nms"], ["fw", "sl"], ["fw", "ntp-srv"], ["fw", "mail"],
    ["nms", "sl"], ["nms", "mail"], ["mail", "ops"], ["ops", "nms"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "那覇支店にスイッチを置き、上りのトランクポートをルーターにつなぐ。管理 VLAN 99 の SVI に 10.20.99.2 を設定し、ゲートウェイ 10.20.99.1 の MAC を ARP で調べる。", path: ["sw", "rt", "sw"], on: ["sw-mgmt", "sw-mvlan", "sw-trunk", "sw-tag", "sw-gw", "sw-arp", "rt-subif"] },
    { ip: 6, t: "管理 VLAN 99 の SVI に 2001:db8:20:99::2 を設定する。ルーターの RA でゲートウェイ fe80::1 を知り、近隣探索で MAC を調べる。", path: ["rt", "sw", "rt", "sw"], on: ["sw-mgmt", "sw-mvlan", "sw-trunk", "sw-tag", "sw-gw", "sw-nd", "rt-ra", "rt-subif"] },
    { ip: 4, t: "スイッチの時計はまだ合っていない（時刻に * が付く）。データセンターの NTP サーバー 10.10.50.123 に UDP 123 で問い合わせる。", path: ["sw", "rt", "wan", "dcrt", "fw", "ntp-srv"], pk: [
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:02", "VLAN": "99", sip: "10.20.99.2", dip: "10.10.50.123", ttl: "64", sport: "123", dport: "123" },
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:11", "VLAN": "なし", sip: "10.20.99.2", dip: "10.10.50.123", ttl: "63", sport: "123", dport: "123", note: "ルーターがタグを外し、MAC を付け替えて閉域網へ。閉域網なので NAT はなく、IP アドレスはそのまま。" },
      { seg: ["wan", "dcrt"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:22", sip: "10.20.99.2", dip: "10.10.50.123", ttl: "61", sport: "123", dport: "123", note: "閉域網の中のルーターの数だけ TTL が減る。" },
      { seg: ["fw", "ntp-srv"], dmac: "00:00:5E:00:53:52", smac: "00:00:5E:00:53:42", sip: "10.20.99.2", dip: "10.10.50.123", ttl: "59", sport: "123", dport: "123", note: "ファイアウォールも L3 の機器なので、MAC を付け替え TTL を1減らす。" },
    ], on: ["sw-ntp", "sw-star", "ntp-proto", "fw-rule", "rt-ttl", "sw-udp"] },
    { ip: 6, t: "IPv6 では NTP サーバー 2001:db8:10:50::123 に UDP 123 で問い合わせる。", path: ["sw", "rt", "wan", "dcrt", "fw", "ntp-srv"], on: ["sw-ntp", "sw-star", "ntp-proto", "fw-rule", "rt-ttl"] },
    { t: "NTP サーバーが4つのタイムスタンプで答え、スイッチは遅延を差し引いて時計を合わせる。* が消え、ここからログの時刻を信じられる。", path: ["ntp-srv", "fw", "dcrt", "wan", "rt", "sw"], on: ["ntp-ts", "ntp-stratum", "sw-ntpassoc", "ntp-why", "sw-ts"] },
    { t: "スイッチに SNMPv3 を設定する。ユーザー nms1 を authPriv のグループ MON に入れ、読むだけのビューと、監視サーバーだけ許す ACL を付ける。通知の宛先と syslog の宛先も決める。", path: ["sw"], on: ["sw-agent", "sw-v3", "sw-user", "sw-authpriv", "sw-vacm", "sw-group", "sw-view", "sw-acl", "sw-notify", "sw-enable", "sw-trapsrc", "sw-loghost", "sw-logsrc", "sw-v2c", "sw-community", "sw-authnopriv", "sw-noauth", "sw-logbuf", "sw-ntpauth", "nms-set"] },
    { t: "監視サーバーがスイッチを登録し、まず中身のない v3 の要求を送る。スイッチは Report で自分の engineID と engineBoots・engineTime を返す。監視サーバーはこの engineID でパスワードから鍵を作る。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw", "rt", "wan", "dcrt", "fw", "nms"], on: ["nms-report", "sw-engine", "sw-keyloc", "sw-window", "sw-usm", "fw-stateful"] },
    { ip: 4, t: "監視サーバーが GET で sysUpTime.0 と sysName.0 を読む（UDP 161、authPriv）。HMAC-SHA で守り、OID は AES で暗号化して送る。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw"], pk: [
      { seg: ["nms", "fw"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:50", sip: "10.10.50.10", dip: "10.20.99.2", ttl: "64", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07", "ユーザー": "nms1" },
      { seg: ["fw", "dcrt"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:41", sip: "10.10.50.10", dip: "10.20.99.2", ttl: "63", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07", "ユーザー": "nms1", note: "ファイアウォールが「監視サーバー → 支店 UDP 161」の許可ルールに合うのを確かめ、戻りのために覚える。" },
      { seg: ["dcrt", "wan"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:31", sip: "10.10.50.10", dip: "10.20.99.2", ttl: "62", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07", "ユーザー": "nms1" },
      { seg: ["wan", "rt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:21", sip: "10.10.50.10", dip: "10.20.99.2", ttl: "60", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07", "ユーザー": "nms1", note: "閉域網の中のルーターの数だけ TTL が減る。中身は暗号化されたまま、途中の機器からは OID が見えない。" },
      { seg: ["rt", "sw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", "VLAN": "99", sip: "10.10.50.10", dip: "10.20.99.2", ttl: "59", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07", "ユーザー": "nms1", note: "ルーターが管理 VLAN 99 のタグを付けてスイッチへ渡す。" },
    ], on: ["nms-mgr", "nms-get", "nms-pdu", "nms-reqid", "nms-vb", "nms-msgflags", "nms-secparam", "nms-scoped", "sw-hmac", "sw-aes", "sw-port", "sw-snmpmsg", "fw-rule"] },
    { ip: 6, t: "IPv6 でも同じ GET を 2001:db8:20:99::2 の UDP 161 へ送る。IPv6 でも書き換わるのは MAC とホップリミットだけ。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw"], pk: [
      { seg: ["nms", "fw"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:50", sip: "2001:db8:10:50::10", dip: "2001:db8:20:99::2", ttl: "64", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07" },
      { seg: ["fw", "dcrt"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:41", sip: "2001:db8:10:50::10", dip: "2001:db8:20:99::2", ttl: "63", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07" },
      { seg: ["wan", "rt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:21", sip: "2001:db8:10:50::10", dip: "2001:db8:20:99::2", ttl: "60", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07", note: "閉域網の中のルーターの数だけホップリミットが減る。" },
      { seg: ["rt", "sw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", "VLAN": "99", sip: "2001:db8:10:50::10", dip: "2001:db8:20:99::2", ttl: "59", sport: "40161", dport: "161", "SNMP": "GetRequest（v3・authPriv）", "msgFlags": "0x07" },
    ], on: ["nms-mgr", "nms-get", "nms-pdu", "nms-msgflags", "nms-scoped", "sw-hmac", "sw-aes", "sw-port", "sw-snmpmsg"] },
    { t: "スイッチは HMAC と時刻の窓を確かめて復号し、VACM でビューの中かを見てから、Response で値を返す（sysName.0 = naha-sw01）。戻りはファイアウォールのステートフルインスペクションで通る。", path: ["sw", "rt", "wan", "dcrt", "fw", "nms"], on: ["sw-resp", "sw-usm", "sw-window", "sw-vacm", "sw-sysname", "sw-uptime", "sw-mib", "sw-oid", "sw-internet", "sw-mib2", "sw-system", "sw-sysdescr", "sw-ent", "sw-gauge", "sw-errst", "fw-stateful"] },
    { t: "GETBULK でポートの表（ifTable と ifXTable）を walk する。ifDescr で Gi1/0/10 が ifIndex 10 だと分かり、ifOperStatus と ifHCInOctets を読む。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw", "rt", "wan", "dcrt", "fw", "nms"], on: ["nms-get", "nms-bulk", "nms-walk", "sw-nosuch", "sw-iftable", "sw-ifdescr", "sw-ifoper", "sw-ifhc", "sw-sysloc"] },
    { t: "ここから5分ごとにポーリングする。前回とのカウンターの差からポートの使用率を計算してグラフにする。32 ビットの ifInOctets は一周するので 64 ビット版を使う。", path: ["nms"], on: ["nms-poll", "nms-traffic", "nms-util", "sw-counter", "sw-wrap", "sw-ifin", "nms-static", "rt-ipsla", "wan-sla"] },
    { ip: 4, t: "死活監視として、1分ごとに ping（ICMP エコー要求）を送り、エコー応答が返るのを確かめる。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw", "rt", "wan", "dcrt", "fw", "nms"], on: ["nms-alive", "nms-ping", "nms-icmp"] },
    { ip: 6, t: "IPv6 でも ICMPv6 のエコー要求（Type 128）を送り、エコー応答（Type 129）を確かめる。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw", "rt", "wan", "dcrt", "fw", "nms"], on: ["nms-alive", "nms-ping", "nms-icmpv6"] },
    { t: "10時15分42秒、支店で無線 AP のケーブルが抜け、Gi1/0/10 の物理のリンクが落ちる。ifOperStatus が down(2) に変わる（ifAdminStatus は up のまま）。", path: ["sw"], on: ["sw-if", "sw-ifoper", "sw-showif", "sw-linkdown", "sw-showlog"] },
    { ip: 4, t: "スイッチが %LINK-3-UPDOWN のログを作り、RFC 5424 の形で syslog サーバー 10.10.50.20 の UDP 514 へ送る。PRI は local7・errors で <187>。", path: ["sw", "rt", "wan", "dcrt", "fw", "sl"], pk: [
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:02", "VLAN": "99", sip: "10.20.99.2", dip: "10.10.50.20", ttl: "64", sport: "50514", dport: "514", "PRI": "<187>", "TIMESTAMP": "2026-12-25T10:15:42.123+09:00", "HOSTNAME": "naha-sw01" },
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:11", "VLAN": "なし", sip: "10.20.99.2", dip: "10.10.50.20", ttl: "63", sport: "50514", dport: "514", "PRI": "<187>", "TIMESTAMP": "2026-12-25T10:15:42.123+09:00", "HOSTNAME": "naha-sw01", note: "ルーターでタグが外れ、MAC が付け替わる。ログの中身は変わらない。" },
      { seg: ["fw", "sl"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:42", sip: "10.20.99.2", dip: "10.10.50.20", ttl: "59", sport: "50514", dport: "514", "PRI": "<187>", "TIMESTAMP": "2026-12-25T10:15:42.123+09:00", "HOSTNAME": "naha-sw01", note: "閉域網とファイアウォールを越えた分だけ TTL が減る。時刻はスイッチが付けたもので、届いた時刻ではない。" },
    ], on: ["sw-syslog", "sw-updown", "sw-msgfmt", "sw-mnemonic", "sw-sev", "sw-err", "sw-notif", "sw-fac", "sw-logfac", "sw-pri", "sw-5424", "sw-3164", "sw-syslogmsg", "sw-logport", "sl-srv"] },
    { ip: 6, t: "IPv6 では syslog サーバー 2001:db8:10:50::20 の UDP 514 へ同じログを送る。", path: ["sw", "rt", "wan", "dcrt", "fw", "sl"], on: ["sw-syslog", "sw-updown", "sw-sev", "sw-err", "sw-pri", "sw-5424", "sw-logport", "sl-srv"] },
    { ip: 4, t: "スイッチが linkDown の inform を監視サーバーの UDP 162 へ送る。中身は sysUpTime.0・snmpTrapOID.0 = linkDown・ifIndex 10・ifAdminStatus・ifOperStatus。", path: ["sw", "rt", "wan", "dcrt", "fw", "nms"], pk: [
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:02", "VLAN": "99", sip: "10.20.99.2", dip: "10.10.50.10", ttl: "64", sport: "50162", dport: "162", "SNMP": "InformRequest（v3・authPriv）", "snmpTrapOID.0": "linkDown（1.3.6.1.6.3.1.1.5.3）", "ifIndex": "10" },
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:11", "VLAN": "なし", sip: "10.20.99.2", dip: "10.10.50.10", ttl: "63", sport: "50162", dport: "162", "SNMP": "InformRequest（v3・authPriv）", "snmpTrapOID.0": "linkDown（1.3.6.1.6.3.1.1.5.3）", "ifIndex": "10", note: "ルーターがタグを外し、MAC を付け替えて閉域網へ。" },
      { seg: ["dcrt", "fw"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:32", sip: "10.20.99.2", dip: "10.10.50.10", ttl: "60", sport: "50162", dport: "162", "SNMP": "InformRequest（v3・authPriv）", "snmpTrapOID.0": "linkDown（1.3.6.1.6.3.1.1.5.3）", "ifIndex": "10", note: "閉域網の中のルーターの数だけ TTL が減る。" },
      { seg: ["fw", "nms"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:42", sip: "10.20.99.2", dip: "10.10.50.10", ttl: "59", sport: "50162", dport: "162", "SNMP": "InformRequest（v3・authPriv）", "snmpTrapOID.0": "linkDown（1.3.6.1.6.3.1.1.5.3）", "ifIndex": "10", note: "ファイアウォールが「支店 → 監視サーバー UDP 162」の許可ルールで通す。" },
    ], on: ["sw-notify", "sw-inform", "sw-trap", "sw-linkdown", "sw-trapoid", "sw-uptime", "sw-port", "nms-recv", "fw-rule"] },
    { ip: 6, t: "IPv6 では監視サーバー 2001:db8:10:50::10 の UDP 162 へ inform を送る。", path: ["sw", "rt", "wan", "dcrt", "fw", "nms"], pk: [
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:02", "VLAN": "99", sip: "2001:db8:20:99::2", dip: "2001:db8:10:50::10", ttl: "64", sport: "50162", dport: "162", "SNMP": "InformRequest（v3・authPriv）", "snmpTrapOID.0": "linkDown（1.3.6.1.6.3.1.1.5.3）" },
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:11", "VLAN": "なし", sip: "2001:db8:20:99::2", dip: "2001:db8:10:50::10", ttl: "63", sport: "50162", dport: "162", "SNMP": "InformRequest（v3・authPriv）", "snmpTrapOID.0": "linkDown（1.3.6.1.6.3.1.1.5.3）", note: "タグを外し、MAC とホップリミットだけが変わる。" },
      { seg: ["fw", "nms"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:42", sip: "2001:db8:20:99::2", dip: "2001:db8:10:50::10", ttl: "59", sport: "50162", dport: "162", "SNMP": "InformRequest（v3・authPriv）", "snmpTrapOID.0": "linkDown（1.3.6.1.6.3.1.1.5.3）" },
    ], on: ["sw-notify", "sw-inform", "sw-linkdown", "sw-trapoid", "sw-port", "nms-recv"] },
    { t: "監視サーバーが inform を受けたしるしに Response を返す。スイッチは送り直しをやめる（trap なら返事はない）。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw"], on: ["nms-recv", "sw-resp", "sw-inform", "sw-trap", "fw-stateful"] },
    { t: "監視サーバーが syslog サーバーのログと inform を時刻で突き合わせ、同じ出来事として1件にまとめる。ping も SNMP も答えるので、機器ではなくポートの先の問題と判断し、「ポート down」のしきい値で重大とする。", path: ["sl", "nms"], on: ["nms-thresh", "nms-correlate", "nms-isolate", "ntp-why", "sl-store", "sl-siem", "nms-alive"] },
    { t: "監視サーバーが担当者へお知らせのメールを SMTP で送る（TCP 587、SMTP-AUTH と STARTTLS）。", path: ["nms", "mail"], pk: [
      { seg: ["nms", "mail"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:50", sip: ["10.10.50.10", "2001:db8:10:50::10"], dip: ["10.10.50.25", "2001:db8:10:50::25"], ttl: "64", sport: "51587", dport: "587", "宛先": "noc@example.jp", "件名": "[重大] naha-sw01 Gi1/0/10 linkDown 10:15:42", note: "同じ監視セグメントの中なのでルーターを通らず、TTL も MAC も変わらない。中身は STARTTLS で暗号化される。" },
    ], on: ["mail-smtp", "mail-sub", "mail-tls"] },
    { t: "メールが運用チームのメールボックスに入り、担当者の PC に届く。担当者はインシデントとして記録する。", path: ["mail", "ops"], on: ["ops-incident", "mail-smtp"] },
    { t: "担当者が監視サーバーの画面から、そのポートの ifAdminStatus と ifOperStatus を読み直す。admin up・oper down なので、支店の人に AP のケーブルを確かめてもらう。", path: ["ops", "nms", "fw", "dcrt", "wan", "rt", "sw"], on: ["ops-esc", "sw-ifoper", "nms-isolate", "nms-get", "sw-sysloc", "sw-oob", "sw-inband"] },
    { t: "ケーブルを挿し直すと Gi1/0/10 が up に戻る。スイッチは %LINK-3-UPDOWN（up）の syslog と linkUp の inform を送り、監視サーバーは障害を「復旧」にする。", path: ["sw", "rt", "wan", "dcrt", "fw", "nms"], on: ["sw-if", "sw-updown", "sw-inform", "sw-linkdown", "nms-recv", "sl-srv"] },
    { t: "監視サーバーが復旧のメールを送る。担当者はインシデントを閉じ、知らせから復旧までの時間（MTTR）を記録する。", path: ["nms", "mail", "ops"], on: ["mail-smtp", "ops-incident", "ops-mttr"] },
  ],
  faults: [
    {
      id: "v3-auth", l: "SNMPv3 の認証パスワードがちがう",
      after: 7,
      at: "sw",
      steps: [
        { t: "監視サーバーの GET がスイッチに届く。ところが監視サーバーに登録した認証のパスワードが、スイッチの nms1 のものと1文字ちがっていた。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw"], on: ["nms-get", "nms-secparam", "sw-user"] },
        { t: "スイッチの USM が HMAC を計算すると合わない。改ざんかなりすましとして要求を捨て、usmStatsWrongDigests を1増やして Report を返す。値は返さない。", path: ["sw", "rt", "wan", "dcrt", "fw", "nms"], on: ["sw-usm", "sw-hmac", "sw-keyloc", "nms-report"] },
        { t: "監視サーバーの画面では naha-sw01 が「SNMP 応答なし（認証エラー）」になり、流量のグラフが途切れる。ping は通るので「機器ダウン」にはならない。", path: ["nms"], on: ["nms-alive", "nms-ping", "nms-poll", "sw-showsnmp"] },
      ],
      check: "ping は通るのに SNMP だけ答えない → SNMP の設定の問題。スイッチで show snmp user（認証の方式・グループ）と show snmp（エラーの数）を見て、監視サーバーから snmpget -v3 -l authPriv -u nms1 -a SHA-256 -x AES … 10.20.99.2 sysUpTime.0 で試す。",
    },
    {
      id: "fw-162", l: "ファイアウォールが UDP 162 を通さない（通知が届かない）",
      after: 17,
      at: "fw",
      steps: [
        { t: "スイッチが linkDown の inform を送る。ところがファイアウォールの許可ルールに「支店 → 監視サーバー UDP 162」がなく、最後の暗黙の拒否で捨てられる。syslog（UDP 514）は許可してあるので届いている。", path: ["sw", "rt", "wan", "dcrt", "fw"], on: ["sw-inform", "fw-rule", "sw-port"] },
        { t: "Response が返らないので、スイッチは決まった回数だけ inform を送り直し、あきらめる（trap ならそもそも気づかない）。", path: ["sw", "rt", "wan", "dcrt", "fw"], on: ["sw-inform", "sw-trap", "sw-notify"] },
        { t: "監視サーバーの通知の一覧には何も出ない。最大5分後のポーリングで ifOperStatus = down を見つけてから、ようやく担当者にメールが届く。知らせが遅れた分だけ MTTR が長くなる。", path: ["nms", "fw", "dcrt", "wan", "rt", "sw", "rt", "wan", "dcrt", "fw", "nms", "mail", "ops"], on: ["nms-poll", "sw-ifoper", "nms-recv", "ops-mttr"] },
      ],
      check: "スイッチで show snmp を見て inform の送信と再送が増えているか、監視サーバーで tcpdump -n udp port 162 に何も来ないかを確かめる。ファイアウォールの拒否ログに UDP 162 が出ていれば、許可ルールを足す。",
    },
    {
      id: "ntp-unsync", l: "NTP に届かず、スイッチの時計がずれたまま",
      after: 2,
      at: "fw",
      steps: [
        { t: "スイッチが NTP サーバーに UDP 123 で問い合わせるが、ファイアウォールが「支店 → NTP サーバー UDP 123」を許可しておらず捨てる。何度聞いても答えがない。", path: ["sw", "rt", "wan", "dcrt", "fw"], on: ["sw-ntp", "ntp-proto", "fw-rule"] },
        { t: "スイッチの時計は電源を入れたときの初期値の日付のまま進み、show clock の時刻には * が付いたまま。show ntp associations に同期の相手（*）がない。", path: ["sw"], on: ["sw-star", "sw-ntpassoc", "sw-ts"] },
        { t: "後でリンクが切れると、syslog の TIMESTAMP には何年も前の日付が入る。syslog サーバーではそのログがずっと昔のところに並び、監視サーバーは inform と同じ出来事だと結びつけられない。担当者には原因の分からない「ポート down」が1件だけ見える。", path: ["sw", "rt", "wan", "dcrt", "fw", "sl", "nms", "mail", "ops"], on: ["sw-updown", "sl-store", "nms-correlate", "ntp-why"] },
      ],
      check: "スイッチで show clock（頭に * がないか）と show ntp associations・show ntp status を見る。ping 10.10.50.123 が通るのに同期しなければ、ファイアウォールの UDP 123 の許可ルールを確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。支店では支店ルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。支店スイッチは 00:00:5E:00:53:02。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。VLAN タグがあるときは、ここに 0x8100 の 802.1Q タグが入る。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    dot1q: {
      title: "IEEE 802.1Q タグ（送信元 MAC とタイプの間に入る 4 バイト）", src: [{ label: "IEEE 802.1 作業部会（IEEE 802.1Q）", href: "https://www.ieee802.org/1/" }],
      fields: [
        ["TPID", 16, "0x8100。ここからタグだと分かる。"],
        ["PCP", 3, "優先度（0〜7）。管理の通信を少し優先することもある。"],
        ["DEI", 1, "混んだときに先に捨ててよい印。"],
        ["VID", 12, "VLAN の番号。管理 VLAN は 99。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。UDP は 17、ICMP は 1、TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "支店スイッチなら 10.20.99.2。"], ["宛先IPアドレス", 32, "監視サーバー 10.10.50.10、syslog サーバー 10.10.50.20 など。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "支店スイッチなら 2001:db8:20:99::2。"], ["宛先IPアドレス", 128, "監視サーバーなら 2001:db8:10:50::10。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "送る側の番号。GET なら監視サーバーが選んだ番号。"], ["宛先ポート", 16, "SNMP の問い合わせは 161、通知は 162、syslog は 514、NTP は 123。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    snmp3: {
      title: "SNMPv3 のメッセージ（各欄は BER で符号化するので長さが変わる）", src: [RFC(3412, "SNMP のメッセージ処理"), RFC(3414, "SNMPv3 の USM"), RFC(3416, "SNMP の操作（PDU）")],
      fields: [
        ["msgVersion", 0, "3（SNMPv3）。"],
        ["msgID", 0, "要求と答えを結ぶメッセージの番号。"],
        ["msgMaxSize", 0, "送り手が受け取れる最大の大きさ（バイト）。"],
        ["msgFlags", 8, "auth・priv・reportable のビット。authPriv の要求は 0x07。"],
        ["msgSecurityModel", 0, "3（USM）。"],
        ["msgAuthoritativeEngineID", 0, "権威エンジンの engineID。GET ではスイッチ、inform では監視サーバー。"],
        ["msgAuthoritativeEngineBoots／Time", 0, "権威エンジンの再起動の回数と起動からの秒。時刻の窓（150 秒）で確かめる。"],
        ["msgUserName", 0, "nms1。"],
        ["msgAuthenticationParameters", 0, "認証の値（HMAC）。HMAC-SHA-96 なら 12 バイト、この例の HMAC-SHA-256（RFC 7860）なら 24 バイト。"],
        ["msgPrivacyParameters", 64, "暗号の種（8 バイト）。AES では engineBoots・engineTime と合わせて初期値を作る。"],
        ["scopedPDU", 0, "contextEngineID・contextName・PDU（GetRequest など）。authPriv ではここが暗号化される。"],
      ],
    },
    syslog: {
      title: "syslog メッセージ（RFC 5424、文字で書く欄なので長さが変わる）", src: [RFC(5424, "syslog プロトコル")],
      fields: [
        ["PRI", 0, "<187>。ファシリティ × 8 ＋ 重大度（local7 の 23 × 8 ＋ errors の 3）。"],
        ["VERSION", 0, "1。"],
        ["TIMESTAMP", 0, "2026-12-25T10:15:42.123+09:00。年と時差まで入る。"],
        ["HOSTNAME", 0, "naha-sw01。"],
        ["APP-NAME", 0, "送ったアプリの名前。なければ -。"],
        ["PROCID", 0, "プロセスの番号。なければ -。"],
        ["MSGID", 0, "メッセージの種類。ここでは LINK-3-UPDOWN。"],
        ["STRUCTURED-DATA", 0, "[timeQuality tzKnown=\"1\" isSynced=\"1\"] のような名前と値の組。なければ -。"],
        ["MSG", 0, "Interface GigabitEthernet1/0/10, changed state to down。"],
      ],
    },
  },
};
