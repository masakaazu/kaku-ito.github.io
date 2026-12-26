/*
  シナリオ79：那覇の支店のルーターでインターフェイスが落ちると、そのログが正しい時刻つきで東京のログサーバーに届き、担当者に知らせる

  書き方（build.mjs が common/netmap/syslog.json に変える）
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

  主役は syslog の重大度とログの流れ（どの送り先にどのレベルまで出すか）と、NTP で全機器の時刻を
  そろえる運用。SNMP の中身（MIB・ポーリング）は snmp.mjs、NTP の計算と階層の上のほうは ntp.mjs、
  ログの相関分析とセキュリティの検知は siem.mjs が受け持つので、ここでは軽く触れるだけにする。

  例の値は説明用に予約されたもの（RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、
  RFC 2606 に準じた example.jp）と、私設の 10.0.0.0/8 を使う（支店とデータセンターは通信事業者の
  閉域網〔IP-VPN〕でつながる社内のネットワークなので、IPv4 は私設アドレスのまま、NAT はない）。
  機器の名前・場所・アドレスは仮の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CISCO_LOG = { label: "Cisco「System Management Configuration Guide, Cisco IOS XE Dublin 17.12.x（Catalyst 9300）— Configuring System Message Logs」", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-12/configuration_guide/sys_mgmt/b_1712_sys_mgmt_9300_cg/configuring_system_message_logs.html" };
const CISCO_SML = { label: "Cisco「System Message Logging」", href: "https://www.cisco.com/c/en/us/td/docs/routers/access/wireless/software/guide/SysMsgLogging.html" };
const CISCO_NTP = { label: "Cisco「Basic System Management Configuration Guide（IOS XE）— Network Time Protocol」", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/bsm/configuration/xe-16/bsm-xe-16-book/bsm-time-calendar-set.html" };
const NIST_LOG = { label: "NIST SP 800-92「Guide to Computer Security Log Management」", href: "https://csrc.nist.gov/pubs/sp/800/92/final" };

export default {
  id: "syslog",
  order: 79,
  title: "那覇の支店のルーターでインターフェイスが落ちると、そのログが正しい時刻つきで東京のログサーバーに届き、担当者に知らせる",
  lead: "那覇の支店ルーターは、東京の NTP サーバーに時刻を合わせ（JST で表示）、ログに日時とミリ秒を付ける。2階のスイッチへのインターフェイスが落ちると、%LINK-3-UPDOWN などのログを重大度で振り分け、コンソール・バッファー・東京のログサーバー（UDP 514）へ出す。SNMPv3 の trap も監視サーバーへ送り、ログサーバーは重大度のルールで担当者にメールで知らせる。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "branch", label: "那覇支店の社内LAN", place: "okinawa", line: 0 },
    { id: "carrier", label: "通信事業者の閉域網（IP-VPN）", place: "tokyo", line: 0 },
    { id: "edge", label: "データセンターの入口", place: "tokyo", line: 0 },
    { id: "mgmt", label: "データセンターの運用管理セグメント", place: "tokyo", line: 1 },
    { id: "ops", label: "運用チームの事務所", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支店は那覇、データセンターは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "支店（ログを出す機器）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "ログサーバー・NTP サーバー・監視サーバー", lon: 139.77, lat: 35.69, lab: "left" },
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
    RFC(5424, "syslog プロトコル"), RFC(3164, "BSD syslog"), RFC(5425, "syslog の TLS（6514）"), RFC(5426, "syslog の UDP（514）"),
    RFC(5905, "NTPv4"), RFC(3411, "SNMP の全体の構成"), RFC(3412, "SNMP のメッセージ処理"), RFC(3413, "SNMP のアプリケーション"),
    RFC(3414, "SNMPv3 の USM"), RFC(3415, "SNMP の VACM"), RFC(3416, "SNMP の操作（PDU）"), RFC(3417, "SNMP のトランスポート（UDP 161・162）"),
    RFC(3418, "SNMP の MIB（snmpTrapOID）"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(6409, "メールの投稿（587）"),
    CISCO_LOG, CISCO_SML, CISCO_NTP, NIST_LOG,
  ],
  devices: [
    /* ---------------- 那覇支店 ---------------- */
    {
      id: "sw2f", l: "2階のスイッチ", full: "支店2階のフロアスイッチ（naha-sw2f）", zone: "branch", col: 0, row: 1, icon: "network", t: "L2 スイッチ",
      v4: "10.30.1.2（管理用）", v6: "2001:db8:30:1::2（管理用）",
      r: "支店2階の PC をつなぎ、上りの1本で支店ルーターの Gi0/1 につながる。このリンクが切れると、こちらも同じ出来事のログを出す。",
      c: [
        { id: "sw2f-port", l: "スイッチポート", ly: "L2", v: "Gi1/0/48（ルーターへ）", r: "ルーターの Gi0/1 の相手のポート。ケーブルが抜けると、両端で同時にリンクが落ちる。" },
        { id: "sw2f-ntp", l: "NTP クライアントモード", ly: "L7", v: "ntp server 10.30.1.1", r: "東京ではなく、支店ルーターを時刻の上流にする。ルーターと同じ基準の時刻になるので、両端のログが並べられる。", rel: ["rt-ntpserve"] },
        { id: "sw2f-log", l: "syslog", ly: "L7", v: "%LINK-3-UPDOWN: Interface GigabitEthernet1/0/48, changed state to down", r: "スイッチも同じログサーバーへ送る。上りが切れている間のログは UDP で消えるので、スイッチのバッファーにも残しておく。", rel: ["sl-corr", "rt-buffered"] },
        { id: "sw2f-svi", l: "SVI", tc: ["ccna"], ly: "L3", v4: "VLAN 1：10.30.1.2/24", v6: "VLAN 1：2001:db8:30:1::2/64", r: "L2 スイッチがログや NTP を IP で送るための口。上りが切れると、この口からはどこへも届かない。" },
        { id: "sw2f-gw", l: "デフォルトゲートウェイ", tc: ["ccna"], ly: "L3", v4: "10.30.1.1", v6: "fe80::1", r: "東京宛てのログも NTP も、支店ルーターの Gi0/1 に渡す。そこが切れたのが今回の障害。" },
        { id: "sw2f-buf", l: "logging buffered", ly: "L7", v: "logging buffered 32768 informational", r: "サーバーへ送れなかった down のログも、スイッチのメモリには残る。復旧後に show logging で読む。" },
        { id: "sw2f-tz", l: "clock timezone", ly: "L7", v: "clock timezone JST 9 0", r: "ルーターと同じ設定にする。片方だけ UTC 表示だと、同じ出来事が9時間ずれて見える。" },
      ],
    },
    {
      id: "rt", l: "支店ルーター", full: "支店のルーター（naha-rt01）", zone: "branch", col: 1, row: 1, icon: "router", t: "ルーター", tc: ["ccna"],
      v4: "Loopback0：10.30.255.1", v6: "Loopback0：2001:db8:30:ff::1",
      r: "このシナリオの主役。インターフェイスが落ちたことをログにし、重大度で送り先を分ける。時計は東京の NTP サーバーに合わせる。",
      c: [
        {
          id: "rt-if", l: "インタフェースの状態", ly: "L2", v: "GigabitEthernet0/1 is down, line protocol is down",
          r: "2階のスイッチへの Gi0/1。ケーブルが抜けて物理のリンクが切れ、続いて回線プロトコルも down になる。",
          c: [
            { id: "rt-showif", l: "show interfaces", ly: "L2", r: "down になった時刻やエラーの数、最後に入出力があった時刻を見る。" },
            { id: "rt-ipbr", l: "show ip interface brief", ly: "L3", ip: 4, r: "全部のインターフェイスの Status と Protocol を1行ずつ見る。Gi0/1 だけ down/down。" },
            { id: "rt-ip6br", l: "show ipv6 interface brief", ly: "L3", ip: 6, r: "IPv6 のアドレスとインターフェイスの状態を一覧で見る。Gi0/1 は [down/down]。" },
            { id: "rt-shut", l: "shutdown と no shutdown", tc: ["ccna"], ly: "L2", v: "%LINK-5-CHANGED: … changed state to administratively down", r: "人が shutdown で止めたときは重大度 5 の別のログになる。今回は 3 の UPDOWN なので、人の操作ではなく線の側の問題と分かる。" },
            { id: "rt-ifindex", l: "ifTable と ifIndex", ly: "L7", v: "ifIndex 2 = GigabitEthernet0/1", r: "trap にはインターフェイスの名前ではなく ifIndex が入る。監視サーバーはこの番号から Gi0/1 だと引く。" },
          ],
        },
        {
          id: "rt-syslog", l: "syslog", ly: "L7",
          r: "ルーターの中のログのしくみ。出来事をメッセージにして、重大度ごとに決めた送り先へ出す。",
          rel: ["sl"],
          c: [
            {
              id: "rt-sev", l: "重大度レベル", ly: "L7",
              r: "0 がいちばん重大で 7 がいちばん軽い。送り先ごとに「このレベルまで」と決め、それより数字の大きいものは出さない。",
              c: [
                { id: "rt-sev0", l: "emergencies", ly: "L7", v: "0", r: "機器が使えない状態。めったに出ないが、出たらすぐ動く。" },
                { id: "rt-sev1", l: "alerts", ly: "L7", v: "1", r: "すぐ対処が要る状態。温度の異常などがこのあたり。" },
                { id: "rt-sev2", l: "critical", ly: "L7", v: "2", r: "重大な状態。logging trap critical にすると、今回の 3 と 5 はサーバーへ送られない。" },
                { id: "rt-sev3", l: "errors", t: false, ly: "L7", v: "3", d: "syslog の重大度 3（Error：error conditions）。Cisco の %LINK-3-UPDOWN（物理リンクの up／down）はこのレベル。", s: [RFC(5424, "syslog プロトコル"), CISCO_SML], r: "%LINK-3-UPDOWN はこのレベル。ログサーバーは 3 以下を担当者に知らせるルールにしている。" },
                { id: "rt-sev4", l: "warnings", ly: "L7", v: "4", r: "警告。logging trap warnings だと、5 の %LINEPROTO-5-UPDOWN はサーバーへ届かない。" },
                {
                  id: "rt-sev5", l: "notifications", ly: "L7", v: "5", r: "正常だが大事なこと。%LINEPROTO-5-UPDOWN はこのレベル。",
                  c: [{ id: "rt-config", l: "%SYS-5-CONFIG_I", ly: "L7", r: "だれが設定を変えたかのログも 5。復旧のときにだれが何をしたかを、ログサーバーに残せる。" }],
                },
                { id: "rt-sev6", l: "informational", ly: "L7", v: "6", r: "logging trap の初期値。0〜6 がサーバーへ送られる。" },
                {
                  id: "rt-sev7", l: "debugging", ly: "L7", v: "7", r: "コンソールの初期値（全部出る）。サーバーへは送らない。",
                  c: [{ id: "rt-debug", l: "debug", ly: "L7", r: "細かい動きを 7 のログで出す。CPU を使うので、切り分けのときだけ短く使い、undebug all で止める。" }],
                },
              ],
            },
            {
              id: "rt-fac", l: "ファシリティ", ly: "L7", v: "LINK・LINEPROTO（中の分類）／local7（送るときの分類）",
              r: "ログが何についてのものかの分類。メッセージの中の LINK と、サーバーへ送るときの local7 は別のもの。",
              c: [{ id: "rt-logfac", l: "logging facility", ly: "L7", v: "local7（23、初期値）", r: "ログサーバーは local7 を「ネットワーク機器のログ」として別のファイルに振り分ける。" }],
            },
            {
              id: "rt-msg", l: "ログメッセージの形", ly: "L7",
              v: "000123: Dec 26 10:15:03.158 JST: %LINK-3-UPDOWN: Interface GigabitEthernet0/1, changed state to down",
              r: "連番・日時・%ファシリティ-重大度-ニーモニック・説明の順。どの機器の・いつの・どれだけ重大な・何のログかが1行で分かる。",
              c: [
                { id: "rt-updown", l: "%LINK-3-UPDOWN と %LINEPROTO-5-UPDOWN", ly: "L7", r: "同じ出来事で2行出る。物理のリンクは 3、約1秒後の回線プロトコルは 5。送り先のレベルによっては片方しか届かない。" },
                { id: "rt-mnem", l: "ニーモニック", ly: "L7", v: "UPDOWN", r: "メッセージを1つに決める名前。ログサーバーのルールは「LINK-3-UPDOWN」で探す。" },
                { id: "rt-seq", l: "service sequence-numbers", ly: "L7", v: "000123", r: "UDP で途中で消えても、番号が飛ぶのでログサーバー側で気づける。" },
                { id: "rt-logcfg", l: "log config", ly: "L7", v: "archive → log config → logging enable", r: "設定のどの行をだれが変えたかもログにする。復旧のときの操作も時刻つきで残る。" },
              ],
            },
            {
              id: "rt-ts", l: "service timestamps", ly: "L7", v: "service timestamps log datetime msec localtime show-timezone",
              r: "ログに日付・時刻・ミリ秒・時間帯を付ける。初めの設定のままだと日時が付かないこともあるので、全部の機器で同じ形にそろえる。",
              rel: ["rt-ntp"],
              c: [
                { id: "rt-tz", l: "clock timezone", ly: "L7", v: "clock timezone JST 9 0", r: "表示を日本時間にする。中の時計は UTC のまま。全部の機器で同じ設定にしないと、9時間ずれて見える。" },
                { id: "rt-star", l: "NTP と時刻の「*」", ly: "L7", v: "*Dec 26 10:11:20.402 JST", r: "NTP で合っていないと時刻の前に * が付く。ログサーバーで * を見たら、その機器の時刻は信じない。" },
                { id: "rt-summer", l: "clock summer-time", ly: "L7", r: "日本には夏時間がないので入れない。夏時間のある国の拠点と比べるときは、ログサーバー側で UTC にそろえて見る。" },
              ],
            },
          ],
        },
        {
          id: "rt-dest", l: "ログの送り先", t: false, ly: "L7",
          d: "Cisco の機器のログの出し先。コンソール・vty（Telnet や SSH の画面）・内部のバッファー・syslog サーバーなどがあり、送り先ごとに出す重大度を決められる。",
          s: [CISCO_LOG, CISCO_SML],
          r: "1つのログを4つの送り先へ出し分ける。どこにどのレベルまで出すかは別々に決める。",
          c: [
            { id: "rt-console", l: "logging console", ly: "L7", v: "logging console warnings", r: "コンソールには 0〜4 だけ。現地で作業する人の画面がログで埋まらないようにする。" },
            { id: "rt-sync", l: "logging synchronous", ly: "L7", v: "line console 0 → logging synchronous", r: "作業中にログが出ても、打ちかけのコマンドが崩れないようにする。" },
            { id: "rt-noconsole", l: "no logging console と logging on", ly: "L7", r: "ログや debug でコンソールが重いときは、コンソールだけ止めて、バッファーとサーバーで見る。" },
            { id: "rt-monitor", l: "logging monitor と terminal monitor", ly: "L7", r: "東京から SSH で入った担当者は terminal monitor を打つと、その画面にもログが流れる。" },
            {
              id: "rt-buffered", l: "logging buffered", ly: "L7", v: "logging buffered 65536 informational",
              r: "ルーターのメモリにためる。回線が切れてサーバーに届かなかったログも、ここには残る。再起動で消える。",
              c: [
                { id: "rt-showlog", l: "show logging", ly: "L7", r: "送り先ごとのレベルと出した数、Logging to（サーバーの宛先）、バッファーの中身を見る。障害の切り分けの最初の一手。" },
                { id: "rt-file", l: "logging file flash", ly: "L7", r: "バッファーは再起動で消えるので、大事なログはフラッシュのファイルにも書いておく。" },
                { id: "rt-hist", l: "logging history", ly: "L7", r: "warnings 以上のログを履歴表に入れ、SNMP からも読めるようにする。SNMP では重大度が1ずれる。" },
              ],
            },
            {
              id: "rt-loghost", l: "logging host と logging trap", ly: "L7", v4: "logging host 10.1.99.30 ／ logging trap informational", v6: "logging host ipv6 2001:db8:1:99::30 ／ logging trap informational",
              r: "東京のログサーバーへ 0〜6 を送る。trap という名前でも SNMP の trap とは別物。",
              c: [
                { id: "rt-logsrc", l: "logging source-interface", ly: "L3", v: "logging source-interface Loopback0", r: "送り元をループバックにそろえる。どの回線から出ても、ログサーバーやファイアウォールから同じ機器に見える。" },
                { id: "rt-lo", l: "ループバックインタフェース", ly: "L3", v4: "10.30.255.1/32", v6: "2001:db8:30:ff::1/128", r: "物理のインターフェイスが落ちても down にならない。管理の通信の送り元に使う。" },
                { id: "rt-rate", l: "logging rate-limit", ly: "L7", v: "logging rate-limit 100 except errors", r: "リンクが何度も上下してログがあふれても、3 以下は抑えずに送る。" },
              ],
            },
          ],
        },
        {
          id: "rt-wire", l: "syslog の運び方", t: false, ly: "L4",
          d: "syslog のメッセージは、先頭の PRI に続けて本文を入れ、UDP（514）や TLS（TCP 6514）で syslog サーバーへ送る。メッセージの形（RFC 5424・3164）と運び方（RFC 5426・5425）は別の RFC で決まっている。",
          s: [RFC(5424, "syslog プロトコル"), RFC(5426, "syslog の UDP"), RFC(5425, "syslog の TLS")],
          r: "1行のログを1つの UDP データグラムに入れて送る。返事はない。",
          c: [
            { id: "rt-port", l: "syslog のポート", ly: "L4", v: "UDP 514", r: "宛先はログサーバーの UDP 514。届いたかは分からず、中身は平文。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            { id: "rt-udp", l: "UDP", tc: ["ccna"], ly: "L4", r: "接続を作らず、再送もしない。軽いので機器の負担は小さいが、混雑や回線断で消えたログは戻らない。" },
            {
              id: "rt-tcp", l: "syslog over TCP", t: false, ly: "L4", v: "TCP 601 など",
              d: "syslog のメッセージを TCP の接続の上で送る方法。届かなかったら再送されるが、TLS がなければ平文のまま。RFC 6587 は広く使われてきたやり方を記録したもので、標準ではない（Historic）。",
              s: [RFC(6587, "syslog の TCP（Historic）"), CISCO_LOG],
              r: "取りこぼしたくないログは TCP で送る手もある。ただしログサーバーが止まると、機器側で送れないログがたまる。",
            },
            { id: "rt-pri", l: "PRI", tc: ["ccna"], ly: "L7", v: "<187>（local7 23 × 8 ＋ 3）／<189>（＋ 5）", r: "ファシリティと重大度を1つの数にしたもの。ログサーバーはこれを見て振り分ける。" },
            { id: "rt-3164", l: "RFC 3164", ly: "L7", r: "Cisco の初めの送り方はこの流れの形で、年や時差を入れる決まりがない。だから service timestamps と clock timezone で、時刻と時間帯を本文に入れておく。" },
            { id: "rt-5424", l: "RFC 5424", ly: "L7", v: "<187>1 2026-12-26T10:15:03.158+09:00 naha-rt01 …", r: "今の syslog の形。TIMESTAMP に年と時差が入るので、時間帯の違う機器のログも取り違えない。", c: [{ id: "hdr-syslog", hdr: "syslog" }] },
            { id: "rt-tls", l: "syslog over TLS", ly: "TLS", v: "TCP 6514", r: "閉域網の外を通すなら TLS で暗号化し、ログサーバーを証明書で確かめる。証明書の確かめにも正しい時刻が要る。", rel: ["ntp-cert"] },
            { id: "hdr-ip4", hdr: "ip4" },
            { id: "hdr-ip6", hdr: "ip6" },
          ],
        },
        {
          id: "rt-ntp", l: "NTP クライアントモード", ly: "L7", v4: "ntp server 10.1.99.10 key 1", v6: "ntp server 2001:db8:1:99::10 key 1",
          r: "東京の NTP サーバーに UDP 123 で時刻を問い合わせ、自分の時計を合わせる。コマンド名は ntp server でも、ルーターはクライアント。",
          c: [
            {
              id: "rt-ntpauth", l: "NTP 認証", ly: "L7", r: "鍵を知っている東京のサーバーの時刻だけを使う。にせの時刻でログの時刻をごまかされないようにする。",
              c: [
                { id: "rt-ntpkey", l: "ntp authentication-key", ly: "L7", v: "ntp authentication-key 1 hmac-sha2-256 ＜鍵＞", r: "鍵の番号と値。東京のサーバーと同じ番号・同じ値にする。" },
                { id: "rt-ntpauthen", l: "ntp authenticate", ly: "L7", r: "認証を有効にする。これを入れると、確かめられない相手には同期しない。" },
                { id: "rt-ntptrust", l: "ntp trusted-key", ly: "L7", v: "ntp trusted-key 1", r: "信じる鍵の番号。書き忘れると同期しない。" },
              ],
            },
            { id: "rt-ntpsrc", l: "ntp source", ly: "L3", v: "ntp source Loopback0", r: "NTP の送り元もループバックにそろえ、東京のファイアウォールとサーバーで許す相手を1つに決める。" },
            { id: "rt-ntpstatus", l: "show ntp status", ly: "L7", v: "Clock is synchronized, stratum 3", r: "同期しているか、自分のストラタムはいくつかを見る。" },
            { id: "rt-stratum", l: "ストラタム", ly: "L7", v: "3", r: "ストラタム 2 の東京のサーバーに同期したので、自分は 3。2階のスイッチには 3 として時刻を配る。" },
            { id: "rt-ntpassoc", l: "show ntp associations", ly: "L7", v4: "*~10.1.99.10  st 2  reach 377", v6: "*~2001:db8:1:99::10  st 2  reach 377", r: "行頭の * が今の同期先。st は相手のストラタム 2。reach 377 は最近8回とも答えが来た印。" },
            { id: "rt-ntpserve", l: "NTP サーバー", ly: "L7", r: "同期した支店ルーターは、2階のスイッチに時刻を配る側にもなる（階層の設計）。" },
            { id: "rt-utc", l: "UTC", ly: "L7", r: "NTP が運ぶのも、ルーターの中の時計も UTC。日本時間で見せるのは clock timezone の表示だけ。" },
            { id: "rt-clock", l: "show clock", ly: "L7", v: "10:15:03.158 JST Sat Dec 26 2026", r: "先頭に記号がなければ、時刻は正しいと確かめられている。* なら未同期、. なら同期が切れた後。" },
            { id: "rt-calendar", l: "ソフトウェアの時計とハードウェアの時計", ly: "L7", r: "NTP が直すのはソフトウェアの時計。電池で動くハードウェアの時計は別にある。" },
            { id: "rt-updcal", l: "ntp update-calendar", ly: "L7", r: "合わせた時刻をハードウェアの時計にも書く。再起動した直後から、ほぼ正しい時刻でログを付けられる。" },
            { id: "rt-clockset", l: "clock set", ly: "L7", r: "NTP が使えないときに手で合わせる。手で合わせた時計は少しずつずれるので、ログの突き合わせには向かない。" },
            { id: "rt-ntpacl", l: "ntp access-group", ly: "L7", v: "ntp access-group peer 10 ／ serve-only 20", r: "時刻をもらう相手は東京のサーバーだけ、時刻を配る相手は支店の機器だけに絞る。" },
            { id: "rt-debugntp", l: "debug ntp", ly: "L7", r: "同期しないとき、認証の失敗などを 7 のログで見る。見終わったら止める。" },
          ],
        },
        {
          id: "rt-snmp", l: "SNMPv3", ly: "L7",
          r: "ログとは別の道で、リンクが落ちたことを監視サーバーへ trap で知らせる。v3 で認証と暗号化をする。",
          c: [
            { id: "rt-authpriv", l: "authPriv", ly: "L7", v: "snmp-server group NMSG v3 priv", r: "HMAC で認証し、AES で暗号化する、いちばん安全なレベル。" },
            { id: "rt-snmpuser", l: "snmp-server user", ly: "L7", v: "snmp-server user nms1 NMSG v3 auth sha ＜鍵＞ priv aes 128 ＜鍵＞", r: "trap を作るときに使う v3 のユーザーと鍵。" },
            { id: "rt-snmphost", l: "snmp-server host", ly: "L7", v4: "snmp-server host 10.1.99.20 version 3 priv nms1", v6: "snmp-server host 2001:db8:1:99::20 version 3 priv nms1", r: "trap の宛先。logging host とは別に書く。" },
            { id: "rt-traps", l: "snmp-server enable traps", ly: "L7", v: "snmp-server enable traps snmp linkdown linkup", r: "linkDown と linkUp の trap を作る。logging trap（syslog）とは名前が似ているだけで別物。" },
            { id: "rt-snmpport", l: "SNMP のポート", ly: "L4", v: "UDP 162（trap）", r: "trap は監視サーバーの UDP 162 へ。trap も返事がない。" },
            { id: "rt-trapsrc", l: "snmp-server trap-source", ly: "L3", v: "snmp-server trap-source Loopback0", r: "trap の送り元もループバックにして、ログと同じアドレスにそろえる。監視サーバーとログサーバーで同じ機器だと結びつけやすい。" },
            { id: "rt-engine", l: "snmpEngineID", ly: "L7", r: "trap を送る側（ルーター）のエンジン ID。監視サーバーにはこの ID とユーザーを組で登録しておく。" },
            { id: "rt-snmpcrypt", l: "SNMPv3 の暗号", ly: "L7", v: "AES-128", r: "trap の中身を暗号化する方式。途中で機器の名前やインターフェイスを読まれない。" },
            { id: "rt-trapoid", l: "snmpTrapOID", ly: "L7", v: "1.3.6.1.6.3.1.1.5.3（linkDown）", r: "どの種類の通知かを表す値。trap の2つめの値に入る。" },
            { id: "rt-showsnmp", l: "show snmp", ly: "L7", r: "送った trap の数を見る。増えているのに監視サーバーに届かなければ、途中の道を疑う。" },
          ],
        },
      ],
    },
    /* ---------------- 閉域網 ---------------- */
    {
      id: "wan", l: "閉域網", full: "通信事業者の閉域網（IP-VPN）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: "IP-VPN",
      r: "那覇の支店と東京のデータセンターを結ぶ、会社ごとに分けた網。ログ・NTP・trap はみなここを通る。",
      c: [
        { id: "wan-mpls", l: "MPLS", tc: ["ccna"], ly: "L3", r: "事業者の網の中ではラベルで運ぶので、私設アドレスのまま東京へ届く。" },
        { id: "wan-ttl", l: "TTL", tc: ["ccna"], ly: "L3", ip: 4, r: "網の中のルーターを通るたびに1減る。会社の側からは何台通ったかが TTL の減り方で分かる。" },
        { id: "wan-hop", l: "ホップリミット", ly: "L3", ip: 6, r: "IPv6 で TTL にあたる値。ルーターを通るたびに1減る。" },
        { id: "wan-sla", l: "SLA", tc: ["ap"], ly: "L7", r: "事業者が約束する稼働率。閉域網そのものが切れると UDP のログは届かないので、機器のバッファーにも残す。" },
      ],
    },
    /* ---------------- データセンターの入口 ---------------- */
    {
      id: "fw", l: "ファイアウォール", zone: "edge", col: 0, row: 1, icon: "wall", t: "ファイアウォール", tc: ["ccna"],
      r: "運用管理セグメントの前で、支店から来る通信を決まったものだけ通す。",
      c: [
        {
          id: "fw-rule", l: "許可ルール", t: false, ly: "L4",
          v4: "10.30.255.0/24 → 10.1.99.30 UDP 514 ／ → 10.1.99.10 UDP 123 ／ → 10.1.99.20 UDP 162",
          v6: "2001:db8:30:ff::/64 → 2001:db8:1:99::30 UDP 514 ／ ::10 UDP 123 ／ ::20 UDP 162",
          d: "ファイアウォールが通してよい通信を、送信元・宛先・プロトコル・ポート番号の組で書いたもの。どれにも当たらない通信は最後に拒否する。",
          s: [{ label: "NIST SP 800-41 Rev.1「Guidelines on Firewalls and Firewall Policy」", href: "https://csrc.nist.gov/pubs/sp/800/41/r1/final" }],
          r: "支店のループバックからの syslog・NTP・trap だけを通す。送り元をループバックにそろえたので、ルールが短く済む。",
          rel: ["rt-logsrc", "rt-ntpsrc"],
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "NTP は問い合わせを覚えておいて答えを戻す。syslog と trap は片道だけで、戻りはない。" },
        { id: "fw-deny", l: "暗黙の deny", ly: "L4", r: "どの許可ルールにも当たらない通信は最後に捨てる。ログのアドレスを変えたら、ここで落ちないかを確かめる。" },
        { id: "fw-acl", l: "ACL", tc: ["ccna"], ly: "L4", r: "許可ルールは送信元・宛先・ポートを並べた ACL の形で書く。上から順に調べ、最初に当たった行で決まる。" },
        {
          id: "fw-log", l: "拒否のログ", t: false, ly: "L7",
          d: "ファイアウォールが通信を拒否したときに記録する、送信元・宛先・ポート・当たったルールなどのログ。通らない原因を探す手がかりになる。",
          s: [{ label: "NIST SP 800-41 Rev.1「Guidelines on Firewalls and Firewall Policy」", href: "https://csrc.nist.gov/pubs/sp/800/41/r1/final" }],
          r: "ファイアウォール自身もログサーバーへ syslog を送る。UDP 514 を捨てた記録が、別の送り元から届く。",
        },
      ],
    },
    /* ---------------- 運用管理セグメント ---------------- */
    {
      id: "sl", l: "ログサーバー", full: "ログサーバー（syslog サーバー、10.1.99.30）", zone: "mgmt", col: 1, row: 1, icon: "report-search", t: "syslog サーバー",
      v4: "10.1.99.30", v6: "2001:db8:1:99::30",
      r: "全部の機器のログを UDP 514 で受け、時刻の順に保存し、重大度のルールで担当者に知らせる。",
      c: [
        { id: "sl-recv", l: "UDP 514 の受信", t: false, ly: "L4", v: "UDP 514", d: "syslog を UDP で受けるときの決まったポート番号。受け手は 514 番で受け付けなければならない。", s: [RFC(5426, "syslog の UDP")], r: "支店の機器から来たログを受ける。UDP なので、届かなかったものはこちらでは分からない（連番の飛びで気づく）。" },
        {
          id: "sl-seqgap", l: "連番の飛び", t: false, ly: "L7", v: "000124 の次が 000127",
          d: "機器がログに付けた連番が受けた側で続いていないこと。途中のログが届かなかった（UDP で消えた、送り先のレベルで出なかった、抑えられた）印になる。",
          s: [CISCO_LOG],
          r: "番号が飛んでいたら、その間のログをルーターのバッファーで確かめる。",
          rel: ["rt-seq", "rt-buffered"],
        },
        {
          id: "sl-filter", l: "重大度での振り分け", t: false, ly: "L7", v: "local7.* → /var/log/network.log",
          d: "受けたログを、PRI から取り出したファシリティと重大度の組で、保存先や通知のルールに振り分けること。syslog の実装では「ファシリティ.重大度」の書き方が広く使われる。",
          s: [RFC(5424, "syslog プロトコル"), { label: "rsyslog 文書「Filter Conditions」", href: "https://www.rsyslog.com/doc/configuration/filters.html" }],
          r: "local7 はネットワーク機器のファイルへ。重大度 3 以下は通知のルールにも回す。",
        },
        {
          id: "sl-store", l: "ログの保存と検索", t: false, ly: "L7", v: "受けた時刻と機器の時刻の両方を残す",
          d: "集めたログを機器や時刻で分けて一定の期間ためておき、あとから探せるようにすること。改ざんされないよう、書き込みだけを許す場所に置き、保存の期間を決めておく。",
          s: [NIST_LOG],
          r: "機器が付けた時刻と、サーバーが受けた時刻を両方残す。差が大きければ、その機器の時計を疑う。",
        },
        { id: "sl-sync", l: "時刻同期", ly: "L7", r: "ログサーバー自身も同じ NTP サーバーに合わせる。受けた時刻がずれていては、機器の時刻を疑う物差しにならない。" },
        {
          id: "sl-utc", l: "時刻の正規化", t: false, ly: "L7", v: "10:15:03.158 JST → 01:15:03.158Z",
          d: "形や時間帯がばらばらなログの時刻を、保存や検索の前に UTC など1つの基準にそろえること。年や時差のない RFC 3164 の形の時刻は、受けた側で補う。",
          s: [NIST_LOG, RFC(5424, "syslog プロトコル")],
          r: "JST で付いた時刻も UTC に直して保存する。海外の拠点やクラウドのログと並べても順番を取り違えない。",
        },
        {
          id: "sl-rotate", l: "ログのローテーション", t: false, ly: "L7", v: "1日ごとに切り替え、1年保存",
          d: "ログのファイルを日付や大きさで区切って新しいファイルに切り替え、古いものは圧縮・削除すること。保存の期間は社内の規程や法令で決める。",
          s: [NIST_LOG],
          r: "ディスクがあふれてログを受けられなくなるのを防ぐ。",
        },
        { id: "sl-tls", l: "TLS", tc: ["ccna"], ly: "TLS", v: "TCP 6514", r: "インターネット越しの拠点からは TLS（6514）で受ける。サーバー証明書の確かめに、機器の正しい時刻が要る。", rel: ["rt-tls", "ntp-cert"] },
        { id: "sl-siem", l: "SIEM", ly: "L7", r: "セキュリティの目的では、ここに集めたログを SIEM に渡して不正の兆しを探す（siem のシナリオ）。" },
        { id: "sl-corr", l: "ログの相関分析", ly: "L7", r: "ルーターとスイッチのログと監視サーバーの trap を時刻で並べ、同じ出来事（2階のケーブル）だと1本にまとめる。時刻がそろっていなければできない。", rel: ["ntp-why"] },
        {
          id: "sl-alert", l: "通知のルール", t: false, ly: "L7", v: "重大度 3 以下 かつ UPDOWN → メール",
          d: "受けたログのうち、決めた条件（重大度・機器・メッセージ）に合うものが来たら、メールやチャットで担当者に知らせる設定。同じ出来事の通知を何通も出さないよう、まとめる時間も決める。",
          s: [NIST_LOG],
          r: "%LINK-3-UPDOWN の down を見つけたら、5分の間に同じ機器から来たログはまとめて1通のメールにする。",
          rel: ["ops-mail"],
        },
      ],
    },
    {
      id: "ntp", l: "NTPサーバー", full: "社内の NTP サーバー（10.1.99.10）", zone: "mgmt", col: 0, row: 0, icon: "clock", t: "NTP サーバー",
      v4: "10.1.99.10", v6: "2001:db8:1:99::10",
      r: "社内の全部の機器が時刻を合わせる先。外のストラタム1（日本標準時に合わせた公開サーバーなど）に合わせている。",
      c: [
        {
          id: "ntp-proto", l: "NTP", ly: "L7", v: "UDP 123", r: "問い合わせと答えに時刻を入れ、往復の遅延を差し引いて相手の時計を合わせる。",
          c: [
            { id: "ntp-v4", l: "NTPv4", ly: "L7", r: "今の版（RFC 5905）。ルーターの ntp server の初期の版も 4。", c: [{ id: "hdr-ntp", hdr: "ntp" }] },
            { id: "ntp-mode", l: "NTP のモード", ly: "L7", v: "Mode 3（client）→ Mode 4（server）", r: "ルーターは client で問い合わせ、このサーバーは server で答える。" },
            { id: "ntp-ts", l: "タイムスタンプ T1〜T4", ly: "L7", r: "送った・受けた・返した・受け取った時刻の4つで、那覇と東京の間の遅延を差し引く。" },
            { id: "ntp-offset", l: "オフセット", ly: "L7", v: "+0.35 ms", r: "ルーターの時計とサーバーの時計の差。これを少しずつ縮めて合わせる。" },
          ],
        },
        { id: "ntp-stratum", l: "ストラタム", ly: "L7", v: "このサーバーは 2、支店ルーターは 3、2階のスイッチは 4", r: "時刻源から何段目か。同期していない機器（16）からは、ほかの機器は時刻を受け取らない。" },
        { id: "ntp-hier", l: "NTP の階層設計", ly: "L7", r: "東京のサーバー → 支店ルーター → 2階のスイッチと段々に配る。全部の機器が同じ基準をたどる。" },
        { id: "ntp-sntp", l: "SNTP", ly: "L7", r: "時刻源を選ぶ計算を省いた簡易版。ログの突き合わせに使う機器は、なるべく NTP のクライアントにする。" },
        { id: "ntp-auth", l: "NTP 認証", ly: "L7", v: "鍵番号 1", r: "支店ルーターと同じ鍵で答えにダイジェストを付ける。鍵が違うとルーターは答えを使わない。" },
        {
          id: "ntp-why", l: "時刻をそろえる理由", t: false, ly: "L7",
          d: "複数の機器のログや通知を時刻で並べて突き合わせるには、全部の機器の時計が同じ基準に合っている必要がある。時計がずれていると、出来事の順番や因果を取り違える。証明書の有効期間の確かめなど、時刻に頼るしくみも正しく動かない。",
          s: [NIST_LOG, RFC(5905, "NTPv4")],
          r: "那覇のルーターとスイッチ、東京の監視サーバーとログサーバーが同じ基準の時刻を持つので、「10時15分03秒に2階のリンクが切れた」と1本の話にできる。",
          c: [
            { id: "ntp-cert", l: "証明書", tc: ["ccna"], ly: "TLS", r: "syslog over TLS や管理画面の HTTPS で、有効期間を確かめるのに機器の時刻を使う。時計が狂うと正しい証明書でも失敗する。" },
            { id: "ntp-window", l: "時刻の窓", ly: "L7", r: "SNMPv3 も時刻（エンジンの時間）を使ってリプレイを防ぐ。時刻に頼るしくみはログだけではない。" },
            { id: "ntp-clocksync", l: "クロックの同期", ly: "L7", r: "全部の機器の時計を同じ基準に合わせること。ここでは NTP の階層でそろえる。" },
          ],
        },
      ],
    },
    {
      id: "nms", l: "監視サーバー", full: "監視サーバー（NMS、10.1.99.20）", zone: "mgmt", col: 0, row: 1, icon: "chart-line", t: "SNMP マネージャー",
      v4: "10.1.99.20", v6: "2001:db8:1:99::20",
      r: "SNMPv3 の trap を受け、監視画面で那覇のルーターの Gi0/1 を赤にする。",
      c: [
        { id: "nms-trap", l: "SNMP トラップ", ly: "L7", v: "linkDown（1.3.6.1.6.3.1.1.5.3）、ifIndex 2", r: "ルーターから届いた linkDown の知らせ。どのインターフェイスかは ifIndex で分かる。" },
        { id: "nms-usm", l: "USM", ly: "L7", r: "ユーザー nms1 の鍵で trap の認証の値を確かめ、AES で暗号化された中身を戻す。" },
        { id: "nms-mib", l: "MIB", tc: ["ccna"], ly: "L7", r: "linkDown の trap に入った ifIndex 2 を、ルーターの MIB（ifDescr）で Gi0/1 という名前に直して画面に出す。" },
        { id: "nms-corr", l: "イベントの関連づけ", ly: "L7", r: "同じ時刻のルーターの trap とログサーバーのログを結びつけ、1件の障害として見せる。" },
        { id: "nms-ping", l: "ping", tc: ["ccna"], ly: "L3", r: "ルーターの Loopback0 に定期的に ping を打つ。答えがあるので、ルーター全体ではなくポート1つの障害と分かる。" },
        { id: "nms-thresh", l: "しきい値", tc: ["ap"], ly: "L7", v: "5分に3回以上の linkDown → 重大", r: "リンクが何度も上下する（フラップ）ときだけ重大度を上げ、1回きりの down とは分けて扱う。" },
        { id: "nms-port", l: "SNMP のポート", ly: "L4", v: "UDP 162", r: "trap を UDP 162 で待ち受ける。ログサーバーの 514 とは別の口。" },
        { id: "nms-alive", l: "死活監視", ly: "L3", r: "trap が来なくても、ping でルーター自身が生きているかは確かめ続ける。今回はルーターは生きていて、ポート1つだけが落ちた。" },
      ],
    },
    /* ---------------- 運用チーム ---------------- */
    {
      id: "ops", l: "担当者のPC", full: "運用担当者の PC（10.1.50.10）", zone: "ops", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "10.1.50.10", v6: "2001:db8:1:50::10",
      d: "ネットワークの運用担当者が使うパソコン。メールで障害の知らせを受け、ログサーバーや監視の画面、機器への SSH で状況を確かめる。",
      s: [NIST_LOG],
      r: "知らせを受けて動く人。ログで原因を絞り、支店の人に頼んでケーブルを直してもらう。",
      c: [
        { id: "ops-mail", l: "電子メール", ly: "L7", v: "件名：[ERR] naha-rt01 Gi0/1 down 10:15:03", r: "ログサーバーからの知らせ。件名に重大度・機器・時刻を入れ、一目で分かるようにする。" },
        { id: "ops-smtp", l: "サブミッションポート", ly: "L4", v: "TCP 587", r: "ログサーバーは社内のメールサーバーの 587 番へ、SMTP の認証を付けて知らせを送る。" },
        { id: "ops-ssh", l: "SSH", tc: ["ccna"], ly: "L7", r: "担当者は SSH で支店ルーターに入り、show logging や show interfaces を打つ。" },
        { id: "ops-mttr", l: "MTTR", ly: "L7", v: "例：26分", r: "知らせから復旧までの時間。正しい時刻のログがあるので、記録から正確に測れる。" },
        { id: "ops-report", l: "インシデント報告書", ly: "L7", r: "down から up までのログを時刻の順に貼り、原因（配線工事のケーブル抜け）と再発防止を書く。" },
        {
          id: "ops-chat", l: "チャットへの通知", t: false, ly: "L7", v: "HTTPS の Webhook",
          d: "監視やログのシステムが、決めた URL へ HTTPS でメッセージを送り、チャットの部屋に知らせを書き込むしくみ（Webhook）。メールより早く、複数人が同時に見られる。",
          s: [{ label: "Slack API「Sending messages using incoming webhooks」", href: "https://api.slack.com/messaging/webhooks" }],
          r: "メールと並べて運用チームの部屋にも流す。夜間は当番の電話の呼び出しにつなぐこともある。",
        },
        { id: "ops-triage", l: "アラートトリアージ", ly: "L7", r: "届いた知らせが本物の障害か、どれだけ急ぐかを決める。支店の2階だけの障害なので、優先度は中。" },
        { id: "ops-incident", l: "インシデント管理", ly: "L7", r: "障害を記録して、解決まで追いかける。ログの時刻が正しいので、記録の時刻もそのまま使える。" },
        { id: "ops-esc", l: "エスカレーション", tc: ["sc"], ly: "L7", r: "現地で直らなければ、支店の担当や保守の業者に引き継ぐ。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["sw2f", "rt"], ["rt", "wan"], ["wan", "fw"],
    ["fw", "sl"], ["fw", "ntp"], ["fw", "nms"], ["fw", "ops"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "支店ルーターの設定を確かめる。日本時間で表示し（clock timezone JST 9 0）、ログに日時・ミリ秒・時間帯を付け、連番も付ける。送り先ごとのレベルも決める。", path: ["rt"], on: ["rt-tz", "rt-ts", "rt-seq", "rt-dest", "rt-console", "rt-buffered", "rt-loghost"] },
    { ip: 4, t: "NTP の問い合わせ（Mode 3、鍵番号 1 のダイジェスト付き）を、Loopback0 から東京の NTP サーバー 10.1.99.10 の UDP 123 へ送る。", path: ["rt", "wan", "fw", "ntp"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:32", sip: "10.30.255.1", dip: "10.1.99.10", ttl: "255", sport: "123", dport: "123", "Mode": "3（client）" },
      { seg: ["wan", "fw"], dmac: "00:00:5E:00:53:F1", smac: "00:00:5E:00:53:A2", sip: "10.30.255.1", dip: "10.1.99.10", ttl: "252", sport: "123", dport: "123", "Mode": "3（client）", note: "閉域網の中のルーターを通った数だけ TTL が減る。IP アドレスは私設のまま変わらない。" },
      { seg: ["fw", "ntp"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:F2", sip: "10.30.255.1", dip: "10.1.99.10", ttl: "251", sport: "123", dport: "123", "Mode": "3（client）", note: "ファイアウォールも1段のルーターとして MAC を付け替え、TTL を1減らす。" },
    ], on: ["rt-ntp", "rt-ntpsrc", "rt-ntpauth", "rt-ntpkey", "ntp-proto", "ntp-mode", "fw-rule"] },
    { ip: 6, t: "NTP の問い合わせ（Mode 3、鍵番号 1 のダイジェスト付き）を、Loopback0 から東京の NTP サーバー 2001:db8:1:99::10 の UDP 123 へ送る。", path: ["rt", "wan", "fw", "ntp"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:32", sip: "2001:db8:30:ff::1", dip: "2001:db8:1:99::10", ttl: "255", sport: "123", dport: "123", "Mode": "3（client）" },
      { seg: ["wan", "fw"], dmac: "00:00:5E:00:53:F1", smac: "00:00:5E:00:53:A2", sip: "2001:db8:30:ff::1", dip: "2001:db8:1:99::10", ttl: "252", sport: "123", dport: "123", "Mode": "3（client）", note: "閉域網の中のルーターを通った数だけホップリミットが減る。" },
      { seg: ["fw", "ntp"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:F2", sip: "2001:db8:30:ff::1", dip: "2001:db8:1:99::10", ttl: "251", sport: "123", dport: "123", "Mode": "3（client）" },
    ], on: ["rt-ntp", "rt-ntpsrc", "rt-ntpauth", "rt-ntpkey", "ntp-proto", "ntp-mode", "fw-rule", "wan-hop"] },
    { t: "NTP サーバーが同じ鍵でダイジェストを付けて、ストラタム 2 と時刻（Mode 4）を返す。ファイアウォールは問い合わせを覚えていて答えを通す。ルーターは鍵で答えを確かめ、何回かのやり取りで時計を合わせる。", path: ["ntp", "fw", "wan", "rt"], on: ["ntp-auth", "ntp-stratum", "fw-stateful", "rt-ntpauthen", "rt-ntptrust", "rt-utc"] },
    { t: "show ntp status で「Clock is synchronized, stratum 3」、show ntp associations で東京のサーバーに * が付いたのを確かめる。show clock の先頭の * も消えた。", path: ["rt"], on: ["rt-ntpstatus", "rt-ntpassoc", "rt-clock", "rt-star"] },
    { t: "2階のスイッチは支店ルーターを上流にして時刻を合わせる（ストラタム 4）。東京から段々に同じ基準の時刻が配られる。", path: ["sw2f", "rt", "sw2f"], on: ["sw2f-ntp", "rt-ntpserve", "ntp-hier", "ntp-stratum"] },
    { t: "trap の準備。SNMPv3 の authPriv のユーザーで、linkDown・linkUp の trap を監視サーバーへ送るよう設定してある。", path: ["rt"], on: ["rt-snmp", "rt-authpriv", "rt-snmpuser", "rt-snmphost", "rt-traps"] },
    { t: "10時15分03秒、2階の配線工事でケーブルが抜け、Gi0/1 の物理のリンクが切れる。スイッチの Gi1/0/48 も同時に落ちる。", path: ["sw2f", "rt"], on: ["rt-if", "sw2f-port"] },
    { t: "ルーターがログを作る。「000123: Dec 26 10:15:03.158 JST: %LINK-3-UPDOWN: Interface GigabitEthernet0/1, changed state to down」。ファシリティ LINK・重大度 3・ニーモニック UPDOWN。", path: ["rt"], on: ["rt-syslog", "rt-msg", "rt-updown", "rt-fac", "rt-mnem", "rt-sev3", "rt-seq", "rt-ts"] },
    { t: "重大度 3 なので、コンソール（4 まで）・バッファー（6 まで）・ログサーバー（6 まで）のどれにも出る。debugging（7）はサーバーへは送らない。", path: ["rt"], on: ["rt-sev", "rt-console", "rt-buffered", "rt-loghost", "rt-sev4", "rt-sev6", "rt-sev7"] },
    { t: "サーバー向けには PRI <187>（local7 の 23 × 8 ＋ 3）を先頭に付け、Loopback0 を送り元にした UDP 514 のデータグラムに入れる。", path: ["rt"], on: ["rt-wire", "rt-pri", "rt-logfac", "rt-port", "rt-3164", "rt-logsrc", "rt-lo"] },
    { ip: 4, t: "ログが閉域網を通って東京のログサーバー 10.1.99.30 へ向かう。返事はなく、届いたかはルーターには分からない。", path: ["rt", "wan", "fw", "sl"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:32", sip: "10.30.255.1", dip: "10.1.99.30", ttl: "255", sport: "53001", dport: "514", "PRI": "<187>" },
      { seg: ["wan", "fw"], dmac: "00:00:5E:00:53:F1", smac: "00:00:5E:00:53:A2", sip: "10.30.255.1", dip: "10.1.99.30", ttl: "252", sport: "53001", dport: "514", "PRI": "<187>", note: "閉域網の中で TTL が減るだけ。中身の時刻や PRI はだれも書き換えない。" },
      { seg: ["fw", "sl"], dmac: "00:00:5E:00:53:63", smac: "00:00:5E:00:53:F2", sip: "10.30.255.1", dip: "10.1.99.30", ttl: "251", sport: "53001", dport: "514", "PRI": "<187>", note: "送り元がループバックなので、ファイアウォールの許可ルールに1行で当たる。" },
    ], on: ["rt-port", "wan-mpls", "wan-ttl", "fw-rule", "sl-recv"] },
    { ip: 6, t: "ログが閉域網を通って東京のログサーバー 2001:db8:1:99::30 へ向かう。返事はなく、届いたかはルーターには分からない。", path: ["rt", "wan", "fw", "sl"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:32", sip: "2001:db8:30:ff::1", dip: "2001:db8:1:99::30", ttl: "255", sport: "53001", dport: "514", "PRI": "<187>" },
      { seg: ["wan", "fw"], dmac: "00:00:5E:00:53:F1", smac: "00:00:5E:00:53:A2", sip: "2001:db8:30:ff::1", dip: "2001:db8:1:99::30", ttl: "252", sport: "53001", dport: "514", "PRI": "<187>", note: "閉域網の中でホップリミットが減るだけ。中身はだれも書き換えない。" },
      { seg: ["fw", "sl"], dmac: "00:00:5E:00:53:63", smac: "00:00:5E:00:53:F2", sip: "2001:db8:30:ff::1", dip: "2001:db8:1:99::30", ttl: "251", sport: "53001", dport: "514", "PRI": "<187>" },
    ], on: ["rt-port", "wan-mpls", "wan-hop", "fw-rule", "sl-recv"] },
    { t: "約1秒後、回線プロトコルも落ちて「%LINEPROTO-5-UPDOWN … changed state to down」（重大度 5、PRI <189>）。コンソールは 4 までなので出さず、バッファーとログサーバーには出す。", path: ["rt", "wan", "fw", "sl"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:32", sip: ["10.30.255.1", "2001:db8:30:ff::1"], dip: ["10.1.99.30", "2001:db8:1:99::30"], ttl: "255", sport: "53001", dport: "514", "PRI": "<189>", note: "同じ出来事でも重大度が 5 なので PRI は 189。連番は 000124。" },
      { seg: ["fw", "sl"], dmac: "00:00:5E:00:53:63", smac: "00:00:5E:00:53:F2", sip: ["10.30.255.1", "2001:db8:30:ff::1"], dip: ["10.1.99.30", "2001:db8:1:99::30"], ttl: "251", sport: "53001", dport: "514", "PRI": "<189>" },
    ], on: ["rt-updown", "rt-sev5", "rt-pri", "rt-console"] },
    { t: "2階のスイッチも「%LINK-3-UPDOWN: Interface GigabitEthernet1/0/48, changed state to down」を作る。ところが上りはこの1本だけなので、ログサーバーへの UDP は出ていけず消える。スイッチのバッファーには 10:15:03.161 で残る。", path: ["sw2f"], on: ["sw2f-log", "sw2f-port", "rt-buffered"] },
    { t: "別の道で、ルーターは SNMPv3 の linkDown の trap（authPriv）を監視サーバーの UDP 162 へ送る。監視サーバーは USM で確かめ、画面の Gi0/1 を赤にする。", path: ["rt", "wan", "fw", "nms"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:32", sip: ["10.30.255.1", "2001:db8:30:ff::1"], dip: ["10.1.99.20", "2001:db8:1:99::20"], ttl: "255", sport: "57001", dport: "162", "セキュリティレベル": "authPriv" },
      { seg: ["fw", "nms"], dmac: "00:00:5E:00:53:62", smac: "00:00:5E:00:53:F2", sip: ["10.30.255.1", "2001:db8:30:ff::1"], dip: ["10.1.99.20", "2001:db8:1:99::20"], ttl: "251", sport: "57001", dport: "162", "セキュリティレベル": "authPriv", note: "中身は AES で暗号化されているので、途中では linkDown とは読めない。" },
    ], on: ["rt-snmpport", "rt-authpriv", "nms-trap", "nms-usm", "nms-alive"] },
    { t: "ログサーバーは PRI からファシリティ local7 と重大度を取り出し、ネットワーク機器のファイルに振り分ける。保存は RFC 5424 の形（年と時差つきの時刻）にそろえ、機器が付けた時刻と受けた時刻の両方を残す。", path: ["sl"], on: ["sl-filter", "sl-store", "sl-utc", "rt-pri", "rt-5424"] },
    { t: "ルーターのログ 10:15:03.158 と、監視サーバーが trap を受けた時刻が同じ秒に並ぶ。どの機器も NTP で同じ基準なので、1つの出来事だと分かる。", path: ["sl"], on: ["sl-corr", "ntp-why", "rt-ts", "nms-trap"] },
    { t: "重大度 3 以下の UPDOWN なので、通知のルールに当たる。同じ機器のログを5分まとめて、担当者に1通のメールを送る。", path: ["sl", "fw", "ops"], on: ["sl-alert", "ops-mail", "rt-sev3"] },
    { t: "担当者はアラートを見て優先度を決める。SSH でルーターに入り、terminal monitor でログを流しつつ、show logging でバッファーの中身を確かめる。", path: ["ops", "fw", "wan", "rt"], on: ["ops-triage", "ops-incident", "rt-monitor", "rt-showlog", "rt-showif"] },
    { t: "支店の人がケーブルを差し直す。ルーターとスイッチの「changed state to up」が、ミリ秒の差でログサーバーに並ぶ。スイッチのバッファーの down の時刻 10:15:03.161 もルーターの 10:15:03.158 とそろう。", path: ["sw2f", "rt", "wan", "fw", "sl"], on: ["rt-updown", "sw2f-log", "sl-corr", "rt-showlog"] },
    { t: "ログサーバーが復旧のメールを送る。担当者は down から up までの時刻を記録に書き、インシデントを閉じる。", path: ["sl", "fw", "ops"], on: ["sl-alert", "ops-mail", "ops-incident", "ops-esc"] },
  ],

  faults: [
    {
      id: "trap-level", l: "logging trap のレベルが低すぎて、ログがサーバーへ送られない",
      after: 9,
      at: "rt",
      steps: [
        { t: "前に「ログが多すぎる」と言われ、だれかが logging trap critical にしていた。サーバーへは 0〜2 しか送らない。", path: ["rt"], on: ["rt-loghost", "rt-sev2", "rt-sev"] },
        { t: "%LINK-3-UPDOWN（3）も %LINEPROTO-5-UPDOWN（5）も 2 より軽いので、UDP 514 には出ない。バッファー（6 まで）には残っている。", path: ["rt"], on: ["rt-sev3", "rt-sev5", "rt-buffered", "rt-updown"] },
        { t: "trap は別の設定なので監視サーバーには届き、画面は赤になる。ところがログサーバーには何も来ず、担当者にメールが届かない。", path: ["rt", "wan", "fw", "nms"], on: ["nms-trap", "rt-traps", "sl-alert"] },
      ],
      check: "show logging の Trap logging の行でレベル（level critical）と送った数を見る。バッファーにはあるのにサーバーにないなら、logging trap informational（少なくとも errors）に戻す。",
    },
    {
      id: "ntp-auth", l: "NTP 認証の鍵が合わず、時計がずれたままログが届く",
      after: 3,
      at: "ntp",
      steps: [
        { t: "数週間前に NTP サーバーの鍵を入れ替えたとき、支店ルーターの鍵の値を変え忘れた。サーバーの答えのダイジェストがルーターの鍵で確かめられず、ルーターは答えを使わない。", path: ["ntp", "fw", "wan", "rt"], on: ["ntp-auth", "rt-ntpauth", "rt-ntpkey", "rt-ntpauthen"] },
        { t: "show ntp status は「Clock is unsynchronized」。ルーターの時計は前に合わせたところから少しずつずれ、ログの時刻の前に * が付く。", path: ["rt"], on: ["rt-ntpstatus", "rt-ntpassoc", "rt-star", "rt-clock"] },
        { t: "Gi0/1 が落ちたログは「*Dec 26 10:11:20.402 JST」でログサーバーに届く。スイッチ（10:15:03）や trap と4分近く食い違い、担当者は同じ出来事だと気づけず、別々の障害として調べてしまう。", path: ["rt", "wan", "fw", "sl"], on: ["sl-corr", "sl-store", "ntp-why", "rt-ts"] },
      ],
      check: "show ntp associations で * の付いた相手がなく reach が 0 なら届いていないか認証で落ちている。debug ntp validity などで認証の失敗を見て、ntp authentication-key の値と ntp trusted-key をサーバーと見比べる。",
    },
    {
      id: "fw-514", l: "ファイアウォールが UDP 514 を通さず、ログが消える",
      after: 11,
      at: "fw",
      steps: [
        { t: "logging source-interface を Loopback0 に変えたとき、ファイアウォールの許可ルールを古い WAN 側のアドレスのままにしていた。ログは閉域網を通ってファイアウォールまで来る。", path: ["rt", "wan", "fw"], on: ["rt-logsrc", "rt-lo", "rt-port", "fw-rule"] },
        { t: "どのルールにも当たらないので、最後の拒否で捨てる。UDP なのでルーターは何も知らず、show logging の送った数は増え続ける。", path: ["fw"], on: ["fw-rule", "fw-stateful", "rt-showlog"] },
        { t: "ログサーバーには何も届かず、メールも来ない。監視サーバーの trap は別のルールで通るので画面だけ赤になり、担当者は「ログが来ないのはなぜ」と迷う。", path: ["rt", "wan", "fw", "nms"], on: ["nms-trap", "sl-recv", "sl-alert"] },
      ],
      check: "ルーターの show logging で Logging to 10.1.99.30 の送った数が増えているかを見て、ログサーバーで tcpdump -n udp port 514 を取る。届いていなければファイアウォールの拒否のログで送り元（Loopback0 のアドレス）を探し、許可ルールに足す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    syslog: {
      title: "syslog メッセージ（RFC 5424）", src: [RFC(5424, "syslog プロトコル")],
      fields: [
        ["PRI", 0, "<187>。ファシリティ × 8 ＋ 重大度。local7（23）の errors（3）。"],
        ["VERSION", 0, "1。RFC 5424 の形であることを示す。"],
        ["TIMESTAMP", 0, "2026-12-26T10:15:03.158+09:00。年・ミリ秒・UTC からの時差まで入る。"],
        ["HOSTNAME", 0, "naha-rt01。送った機器の名前。"],
        ["APP-NAME", 0, "メッセージを作ったプログラムの名前。ないときは -。"],
        ["PROCID", 0, "プロセスの番号など。ないときは -。"],
        ["MSGID", 0, "メッセージの種類。例 LINK-3-UPDOWN。"],
        ["STRUCTURED-DATA", 0, "[名前@番号 キー=\"値\"] の形の構造化した情報。ないときは -。"],
        ["MSG", 0, "本文。Interface GigabitEthernet0/1, changed state to down。"],
      ],
    },
    ntp: {
      title: "NTP パケット（NTPv4）", src: [RFC(5905, "NTPv4")],
      fields: [
        ["LI", 2, "うるう秒の予告。0＝なし、1＝最後の1分が61秒、2＝59秒、3＝未同期。"],
        ["VN", 3, "版。4。"],
        ["Mode", 3, "3＝client（ルーターの問い合わせ）、4＝server（応答）。"],
        ["Stratum", 8, "段。1＝一次サーバー、2〜15＝二次、16＝未同期。東京のサーバーの答えは 2。"],
        ["Poll", 8, "問い合わせの間隔（2 の何乗秒か）。6 なら 64 秒。"],
        ["Precision", 8, "時計の細かさ（2 の何乗秒か）。"],
        ["Root Delay", 32, "ストラタム1の時刻源までの往復の遅延の合計。"],
        ["Root Dispersion", 32, "ストラタム1の時刻源までの誤差の見積りの合計。"],
        ["Reference ID", 32, "同期先。ストラタム1なら時刻源の4文字、それより下なら同期先の IPv4 アドレス（IPv6 はハッシュの先頭）。"],
        ["Reference Timestamp", 64, "最後に時計を合わせた時刻。"],
        ["Origin Timestamp", 64, "応答では、問い合わせの T1 をそのまま返す。"],
        ["Receive Timestamp", 64, "サーバーが問い合わせを受けた時刻 T2。"],
        ["Transmit Timestamp", 64, "送った時刻。問い合わせでは T1、応答では T3。"],
        ["Key Identifier", 32, "対称鍵の NTP 認証で使う鍵の番号。ここでは 1。"],
        ["Digest", 0, "鍵で計算した認証の値。鍵の種類で長さが変わる。鍵が違えば確かめられない。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。syslog・NTP・SNMP はどれも UDP なので 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "10.30.255.1（支店ルーターの Loopback0）。"], ["宛先IPアドレス", 32, "10.1.99.30（ログサーバー）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:30:ff::1（支店ルーターの Loopback0）。"], ["宛先IPアドレス", 128, "2001:db8:1:99::30（ログサーバー）。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "送る側が選んだ番号（例 53001）。NTP はふつう 123 どうし。"], ["宛先ポート", 16, "syslog は 514、NTP は 123、SNMP の trap は 162。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。届いたかどうかは確かめない。"],
      ],
    },
  },
};
