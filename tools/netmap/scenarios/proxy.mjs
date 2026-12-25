/*
  シナリオ4：会社のプロキシサーバー経由で https://www.example.com/ を開く

  那覇支社の PC から、通信事業者の閉域網（IP-VPN）を通って東京本社のフォワードプロキシへ。
  プロキシが利用者を確かめ、行き先を調べてから、東京のデータセンターの Web サーバーへ取り次ぐ。

  書き方（build.mjs が common/netmap/proxy.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    tc   … 引く資格を絞る（同じ名前で意味の違う語のとき）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.com・example.jp に準じた名前）を使う。
  社内のアドレスは私設の 10.0.0.0/8（支社 10.47.1.0/24、本社 10.13.0.0/16）。社内のドメインは corp.example.jp。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const WPAD = { label: "IETF Internet-Draft「Web Proxy Auto-Discovery Protocol」（draft-ietf-wrec-wpad-01）", href: "https://datatracker.ietf.org/doc/html/draft-ietf-wrec-wpad-01" };
const MDN_PAC = { label: "MDN「Proxy Auto-Configuration (PAC) file」", href: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Proxy_servers_and_tunneling/Proxy_Auto-Configuration_PAC_file" };
const CISA_WPAD = { label: "CISA Alert TA16-144A「WPAD Name Collision Vulnerability」", href: "https://www.cisa.gov/news-events/alerts/2016/05/23/wpad-name-collision-vulnerability" };
const CISA_TLS = { label: "CISA Alert TA17-075A「HTTPS Interception Weakens TLS Security」", href: "https://www.cisa.gov/news-events/alerts/2017/03/16/https-interception-weakens-tls-security" };
const IPA = { label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" };

export default {
  id: "proxy",
  order: 4,
  title: "会社のプロキシサーバー経由で Web を見る",
  lead: "那覇支社の PC から、閉域網（IP-VPN）と東京本社のフォワードプロキシを通って、https://www.example.com/ のページが出るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "branch", label: "那覇支社LAN", place: "okinawa", line: 0 },
    { id: "wan", label: "閉域網（那覇側）", place: "okinawa", line: 0 },
    { id: "wan2", label: "閉域網（東京側）", place: "tokyo", line: 0 },
    { id: "hq", label: "東京本社LAN", place: "tokyo", line: 0 },
    { id: "dmz", label: "本社の DMZ", place: "tokyo", line: 1 },
    { id: "net", label: "インターネット", place: "tokyo", line: 1 },
    { id: "idc", label: "データセンター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支社は那覇、本社とデータセンターは東京・大手町あたり）。
     閉域網も沖縄と本土を結ぶ海底ケーブルと国内の基幹回線の上を通る例として描く */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "支社と閉域網の入口", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "本社・プロキシ・データセンター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網の PE どうしをつなぐ道の例
    backbone: { l: "通信事業者の基幹回線（閉域網の道の例）", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["pe1", "pe2"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(9110, "HTTP の意味"), RFC(9112, "HTTP/1.1"), RFC(9111, "HTTP のキャッシュ"), RFC(7239, "Forwarded ヘッダー"),
    RFC(4559, "HTTP の Negotiate 認証"), RFC(4120, "Kerberos V5"), RFC(4364, "BGP/MPLS IP VPN"), RFC(3031, "MPLS の構成"),
    RFC(3032, "MPLS のラベルスタック"), RFC(5462, "MPLS の TC 欄"), RFC(2131, "DHCP"), RFC(9293, "TCP"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(8446, "TLS 1.3"), RFC(6066, "TLS の拡張"), RFC(3022, "NAPT"), RFC(1919, "透過型プロキシ"), RFC(3507, "ICAP"),
    WPAD, MDN_PAC, CISA_WPAD, CISA_TLS,
  ],
  devices: [
    /* ---------------- 那覇支社LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（ブラウザ）", zone: "branch", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。Web ブラウザが HTTP のクライアントになり、OS がその下の TCP/IP の処理をする。",
      s: [RFC(9110, "HTTP の意味")],
      r: "このシナリオの出発点。社内のドメインにログオン済みの PC で、Web の通信はすべて本社のプロキシに頼む設定になっている。",
      c: [
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(2131, "DHCP")],
          r: "支社のルーターからもらう。DNS サーバーは東京本社のものを使う。",
          c: [
            { id: "pc-dhcp", l: "DHCP", ly: "L7", ip: 4, r: "アドレスなどに加え、オプション 252 で PAC ファイルの URL も受け取れる。", rel: ["pc-opt252", "br-dhcp"] },
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.47.1.10", v6: "2001:db8:47:1::10", r: "支社の PC の住所。プロキシへ送るパケットの送信元に入る。" },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:47:1::10", r: "RA のプレフィックスから SLAAC で作る。IPv6 でも外へは直接出ず、プロキシを通す。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.47.1.1", v6: "fe80::1", r: "支社のルーター。本社あてもインターネットあても、まずここへ渡す。", rel: ["br-default"] },
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "10.13.1.10", v6: "2001:db8:13:1::10", r: "東京本社のドメインコントローラー。社内の名前（corp.example.jp）を答える。", rel: ["ad-dns"] },
          ],
        },
        {
          id: "pc-proxyset", l: "プロキシの設定", t: false, ly: "L7",
          d: "ブラウザや OS が、どの通信をどのプロキシに頼むかの設定。手で書くほか、PAC ファイルを読む、WPAD で PAC ファイルの場所を自動で探す方法がある。",
          s: [MDN_PAC, WPAD],
          r: "「自動で設定を検出する」にしてあり、WPAD で PAC ファイルを探す。",
          c: [
            {
              id: "pc-wpad", l: "WPAD", t: false, ly: "L7",
              d: "Web Proxy Auto-Discovery。PAC ファイルの場所を DHCP や DNS で自動で探す仕組み。IETF の草案のまま広く使われている。",
              s: [WPAD],
              r: "PC を社内につなぐだけで、プロキシの設定が届く。",
              c: [
                { id: "pc-opt252", l: "DHCP オプション 252", t: false, ly: "L7", ip: 4, v: "http://wpad.corp.example.jp/wpad.dat", d: "DHCP で PAC ファイルの URL を渡すためのオプション番号。WPAD の草案で決められた。", s: [WPAD], r: "DHCP でもらえれば、DNS で探す手間を省ける。" },
                { id: "pc-wpadname", l: "wpad.<ドメイン>", t: false, ly: "L7", v: "wpad.corp.example.jp", d: "WPAD が DNS で探す名前。自分のドメイン名の前に wpad を付け、見つかったら http://その名前/wpad.dat を取りに行く。", s: [WPAD], r: "社内の DNS が、この名前をプロキシのアドレスに結び付けて答える。", rel: ["ad-wpadrec"] },
                { id: "pc-wpadrisk", l: "WPAD の名前の衝突", t: false, ly: "L7", d: "WPAD の問い合わせが社外の DNS に漏れ、同じ名前を外で取った攻撃者に偽の PAC ファイルを渡されるおそれ。通信を攻撃者のプロキシへ向けられる。", s: [CISA_WPAD], r: "社内の DNS で wpad の名前を必ず答え、外へ漏らさない。" },
              ],
            },
            {
              id: "pc-pac", l: "PAC ファイル", t: false, ly: "L7", v: "wpad.dat",
              d: "Proxy Auto-Config。URL ごとにどのプロキシを使うかを JavaScript の関数で書いたファイル。",
              s: [MDN_PAC],
              r: "社内のサイトは直接、社外のサイトは本社のプロキシへ、と書いてある。",
              rel: ["px-pacsrv"],
              c: [
                { id: "pc-findproxy", l: "FindProxyForURL", t: false, ly: "L7", v: "FindProxyForURL(url, host)", d: "PAC ファイルに書く関数。開こうとする URL とホスト名を受け取り、使うプロキシを文字列で返す。", s: [MDN_PAC], r: "www.example.com には \"PROXY proxy.corp.example.jp:8080\" を返す。" },
                { id: "pc-direct", l: "DIRECT", t: false, ly: "L7", v: "*.corp.example.jp → DIRECT", d: "PAC ファイルの返す値の1つ。プロキシを使わず、直接つなぐ。", s: [MDN_PAC], r: "社内のサイトはプロキシを通さない。" },
                { id: "pc-pacfail", l: "プロキシの順番", t: false, ly: "L7", v: "PROXY a:8080; PROXY b:8080", d: "PAC ファイルの返す値は「;」で区切って複数書ける。左から試し、つながらなければ次を使う。", s: [MDN_PAC], r: "プロキシが2台あれば、1台が止まっても次へ回せる。" },
              ],
            },
            { id: "pc-transparent", l: "透過型プロキシ", t: false, ly: "L4", d: "利用者の端末に設定をせず、経路の途中で通信を横取りしてプロキシへ回す方式。端末からはプロキシを使っていることが見えない。", s: [RFC(1919, "透過型プロキシ")], r: "このシナリオでは使わない。使えば設定は要らないが、CONNECT が来ないので行き先は SNI などで見分けることになり、407 の認証も使えない。" },
          ],
        },
        {
          id: "pc-stub", l: "名前解決", ly: "L7",
          r: "プロキシを使うときは、PC は行き先の www.example.com を調べない。調べるのはプロキシの名前だけで、行き先はプロキシが調べる。",
          rel: ["px-resolve"],
          c: [{ id: "pc-fqdn", l: "FQDN", ly: "L7", v: "proxy.corp.example.jp.", r: "PC が DNS に問い合わせるのはプロキシの名前。", rel: ["ad-a", "ad-aaaa"] }],
        },
        {
          id: "pc-connect", l: "CONNECT メソッド", t: false, ly: "L7",
          d: "プロキシに「この相手との間にトンネルを作って」と頼む HTTP のメソッド。トンネルができたら、プロキシは中身を読まずにバイト列をそのまま中継する。",
          s: [RFC(9110, "HTTP の意味")],
          r: "HTTPS のサイトなので、GET ではなく CONNECT でプロキシに頼む。",
          rel: ["px-tunnel"],
          c: [
            { id: "pc-method", l: "メソッド", tc: ["ccna"], ly: "L7", v: "CONNECT", r: "要求の1行目の最初の語。ふだんの GET の代わりに CONNECT を書く。" },
            { id: "pc-authority", l: "authority 形式", t: false, ly: "L7", v: "CONNECT www.example.com:443 HTTP/1.1", d: "CONNECT の要求で、宛先を「ホスト名:ポート番号」だけで書く形。パスは書かない。", s: [RFC(9112, "HTTP/1.1")], r: "プロキシに見えるのは www.example.com と 443 番だけ。" },
            { id: "pc-absform", l: "絶対形式（absolute-form）", t: false, ly: "L7", v: "GET http://www.example.com/news HTTP/1.1", d: "プロキシへ HTTP の要求を送るとき、宛先を http:// から始まる URL 全体で書く形。", s: [RFC(9112, "HTTP/1.1")], r: "暗号化しない http:// のサイトでは、プロキシが URL 全体を読める。", rel: ["px-cache"] },
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 8080", r: "プロキシの待ち受けは 8080 番（決まった番号はなく、組織が決める）。Web サーバーの 443 番へは PC から直接つながない。" },
            { id: "pc-ua", l: "User-Agent", ly: "L7", v: "User-Agent: Mozilla/5.0 …", r: "CONNECT の要求にも付き、プロキシのログに残る。" },
          ],
        },
        { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "TCP の接続の相手は Web サーバーではなく、プロキシの 8080 番。", rel: ["px-tunnel"] },
        {
          id: "pc-krb", l: "Kerberos", ly: "L7",
          r: "Windows にログオンしたときに KDC と認証を済ませてある。プロキシにはパスワードを送らず、チケットを見せる。",
          rel: ["ad-kdc", "px-kerb"],
          c: [
            { id: "pc-tgt", l: "TGT", ly: "L7", r: "ログオンのときにもらってある。これを見せて、プロキシ用のチケットを KDC に頼む。" },
            { id: "pc-st", l: "サービスチケット", t: false, ly: "L7", v: "HTTP/proxy.corp.example.jp", d: "Kerberos で、特定のサービスを使うために KDC からもらうチケット。そのサービスの鍵で暗号化されていて、サービスだけが中身を確かめられる。", s: [RFC(4120, "Kerberos V5")], r: "プロキシ用のチケット。プロキシは KDC に問い合わせずに、自分の鍵で確かめられる。" },
            { id: "pc-krbport", l: "Kerberos のポート", t: false, ly: "L4", v: "TCP/UDP 88", d: "KDC が待ち受けるポート番号。", s: [RFC(4120, "Kerberos V5")], r: "閉域網を通って、本社の KDC の 88 番へ頼む。" },
            { id: "pc-pauthz", l: "Proxy-Authorization", t: false, ly: "L7", v: "Proxy-Authorization: Negotiate YII…", d: "クライアントがプロキシに認証の情報を渡す HTTP のヘッダー。プロキシの 407 に答えて付ける。", s: [RFC(9110, "HTTP の意味")], r: "サービスチケットを入れて、CONNECT を送り直す。", rel: ["px-407"] },
          ],
        },
        {
          id: "pc-tls", l: "TLS", ly: "TLS",
          r: "トンネルの中で、PC と Web サーバーが直接 TLS の約束を決める。プロキシは間にいても中身を読めない。",
          rel: ["px-tunnel", "web-cert"],
          c: [
            { id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "www.example.com", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる拡張。暗号化される前なので途中の機器からも見える。", s: [RFC(6066, "TLS の拡張")], r: "プロキシは CONNECT の行き先と SNI が同じかを見ることもできる。" },
            { id: "pc-ecdh", l: "ECDH", ly: "TLS", r: "PC と Web サーバーが公開値を交換して同じ鍵を作る。プロキシには鍵が分からない。" },
            { id: "pc-cert", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS", r: "届いた証明書が www.example.com のものかを確かめる。プロキシの証明書ではなく、Web サーバーの証明書が届く。", c: [{ id: "pc-rootcert", l: "ルート証明書", ly: "TLS", r: "OS に入っている信頼の出発点から、証明書の署名をたどる。" }] },
            { id: "pc-symkey", l: "共通鍵暗号方式", ly: "TLS", v: "例：AES-GCM", r: "鍵が決まったあとの HTTP は共通鍵暗号で暗号化され、プロキシからは中身が見えない。" },
            { id: "pc-get", l: "GET", ly: "L7", v: "GET / HTTP/1.1", r: "TLS の中で送る。パスの「/」はプロキシには見えない。" },
          ],
        },
        {
          id: "pc-encap", l: "カプセル化", ly: "L2",
          r: "支社の LAN では、宛先 IP はプロキシ 10.13.10.8、宛先 MAC は支社のルーターになる。",
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れる単位。宛先と送信元の MAC アドレス、中身の種類、データ、検査値からなる。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "支社のルーターまでの区間を運ぶ。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.47.1.10、宛先 10.13.10.8（プロキシ）。Web サーバーのアドレスは入らない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:47:1::10、宛先 2001:db8:13:10::8（プロキシ）。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 8080（プロキシ）。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
          ],
        },
      ],
    },
    {
      id: "brsw", l: "L2スイッチ", zone: "branch", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "支社の PC とルーターの間でフレームを中継する。",
      c: [
        { id: "sw-vlan", l: "VLAN", ly: "L2", v: "VLAN 10（業務用）", r: "業務の PC を来客用の LAN と分ける。" },
        { id: "sw-table", l: "MACアドレステーブル", t: "MAC アドレステーブル", ly: "L2", r: "ルーターの MAC アドレスがどのポートの先かを覚え、そこだけに出す。" },
      ],
    },
    {
      id: "brrt", l: "支社ルーター", full: "支社のルーター（CE ルーター）", zone: "branch", col: 2, row: 1, icon: "router", t: false,
      d: "CE（Customer Edge）ルーター。利用者の拠点に置き、通信事業者の PE ルーターにつなぐルーター。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "支社 LAN の出口。インターネットへは直接出さず、すべて閉域網へ送る。",
      c: [
        { id: "br-wan", l: "WAN", ly: "L3", r: "那覇と東京の拠点を、通信事業者の網でつなぐ。" },
        { id: "br-dhcp", l: "DHCP サーバー", t: "DHCP", ly: "L7", ip: 4, v: "オプション 252 も配る", r: "支社の PC にアドレス・ゲートウェイ・DNS サーバーと PAC の URL を配る。", rel: ["pc-dhcp"] },
        { id: "br-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → 閉域網", v6: "::/0 → 閉域網", r: "どこ宛てでも閉域網へ送る。インターネットへの出口は本社の1か所にまとめる。" },
        { id: "br-bgp", l: "BGP", ly: "L3", v: "10.47.1.0/24 を広告", r: "PE ルーターと BGP で経路を交換し、支社のネットワークを閉域網に知らせる。" },
        { id: "br-lbo", l: "ローカルブレイクアウト", ly: "L3", r: "このシナリオでは使わない。使うと、支社から直接インターネットへ出られ、本社までの回線が混まない。", rel: ["px-swg"] },
      ],
    },

    /* ---------------- 閉域網 ---------------- */
    {
      id: "pe1", l: "PE（那覇）", full: "通信事業者の PE ルーター（那覇）", zone: "wan", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "PE（Provider Edge）ルーター。通信事業者の網の端で、利用者の CE ルーターを収容する。契約者ごとの経路の表（VRF）を持つ。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "支社から来たパケットを、この会社用の表で引き、ラベルを付けて東京の PE へ送る。",
      c: [
        { id: "pe-ipvpn", l: "IP-VPN", ly: "L3", r: "インターネットとは別の、通信事業者の閉じた網。社内のアドレス 10.0.0.0/8 のまま通れる。" },
        { id: "pe-mplsvpn", l: "MPLS VPN", ly: "L3", r: "IP-VPN の中身。VRF で会社ごとに表を分け、MPLS で運ぶ。", rel: ["pe-vrf", "pe-mpls"] },
        { id: "pe-vrf", l: "VRF", ly: "L3", v: "VRF「CORP-A」", r: "ほかの会社も同じ 10.0.0.0/8 を使っていても、表が別なので混ざらない。", c: [{ id: "pe-rd", l: "RD", ly: "L3", v: "64500:1", r: "同じアドレスの経路を会社ごとに見分けるために付ける値。" }] },
        {
          id: "pe-mpls", l: "MPLS", ly: "L2",
          r: "IP アドレスではなく短いラベルを見て、網の中を転送する。",
          c: [
            { id: "pe-label", l: "ラベル", t: false, ly: "L2", v: "外側：東京の PE への道／内側：VRF", d: "MPLS でパケットの前に付ける20ビットの番号。網の中のルーターはこれだけを見て転送先を決める。", s: [RFC(3031, "MPLS の構成"), RFC(3032, "MPLS のラベルスタック")], r: "MPLS VPN ではラベルを2枚重ねる。外側は東京の PE までの道、内側はどの会社の VRF かを表す。", c: [{ id: "hdr-mpls", hdr: "mpls" }] },
            { id: "pe-lsp", l: "LSP", t: false, ly: "L2", d: "Label Switched Path。ラベルをたどって決まる、MPLS の網の中の道。", s: [RFC(3031, "MPLS の構成")], r: "那覇の PE から東京の PE までの道。海底ケーブルと基幹回線の上を通る。" },
            { id: "pe-mtu", l: "MTU", ly: "L2", r: "ラベル1枚で4バイト増える。網の中は MTU を大きめにして、1500 バイトのパケットを分けずに運ぶ。" },
          ],
        },
        { id: "pe-qos", l: "帯域保証", ly: "L2", v: "例：100Mbit/s", r: "閉域網の契約によっては、混んでいても決めた速さが出る。" },
        { id: "pe-sdwan", l: "SD-WAN", ly: "L3", r: "閉域網とインターネット回線をまとめて使う別のやり方。プロキシを置かない構成と組み合わせることが多い。", rel: ["br-lbo"] },
      ],
    },
    {
      id: "pe2", l: "PE（東京）", full: "通信事業者の PE ルーター（東京）", zone: "wan2", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "PE（Provider Edge）ルーター。通信事業者の網の端で、利用者の CE ルーターを収容する。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "那覇から届いたパケットのラベルを外し、本社のルーターへ渡す。",
      c: [
        { id: "pe2-pop", l: "ラベルの取り外し", t: false, ly: "L2", d: "MPLS の網の出口でラベルを外し、元の IP パケットに戻すこと（pop）。外側のラベルは1つ手前のルーターで外すことが多い。", s: [RFC(3031, "MPLS の構成")], r: "内側のラベルで VRF を選び、ふつうの IP パケットに戻して本社へ送る。" },
        { id: "pe2-p", l: "P ルーター", t: false, ly: "L2", d: "Provider ルーター。通信事業者の網の中だけにいて、ラベルだけを見て転送するルーター。利用者の経路は持たない。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "那覇と東京の PE の間を中継する（図では省いている）。" },
      ],
    },

    /* ---------------- 東京本社LAN ---------------- */
    {
      id: "hqrt", l: "L3スイッチ", full: "本社の L3 スイッチ（CE）", zone: "hq", col: 0, row: 1, icon: "router", t: "L3 スイッチ",
      r: "本社の中心。閉域網・サーバーの LAN・ファイアウォールの間でパケットを振り分ける。",
      c: [
        { id: "hq-rtable", l: "ルーティングテーブル", ly: "L3", v: "10.47.1.0/24 → 閉域網／0.0.0.0/0 → FW", r: "支社あては閉域網へ、それ以外はファイアウォールへ送る。", rel: ["fw-rule"] },
        { id: "hq-svi", l: "SVI", ly: "L3", v: "Vlan10：10.13.1.1", r: "サーバーの VLAN の出口。ドメインコントローラーのデフォルトゲートウェイになる。" },
        { id: "hq-ospf", l: "OSPF", ly: "L3", r: "本社の中のルーターどうしは OSPF で経路を交換する。" },
      ],
    },
    {
      id: "ad", l: "DC", full: "ドメインコントローラー（AD・DNS）", zone: "hq", col: 1, row: 1, icon: "address-book", t: "ドメインコントローラ",
      v4: "10.13.1.10", v6: "2001:db8:13:1::10",
      r: "社員のアカウントを持ち、ログオンとチケットの発行を受け持つ。社内の DNS サーバーも兼ねる。",
      c: [
        { id: "ad-ad", l: "Active Directory", ly: "L7", r: "社員・PC・グループの情報をまとめて持つ。", c: [{ id: "ad-dir", l: "ディレクトリサービス", ly: "L7", r: "プロキシは、利用者がどのグループかをここに問い合わせる。" }] },
        {
          id: "ad-kdc", l: "KDC", full: "KDC（鍵配布センター）", t: false, ly: "L7",
          d: "Key Distribution Center。Kerberos でチケットを発行するサーバー。最初の認証をする AS と、サービスチケットを出す TGS からなる。",
          s: [RFC(4120, "Kerberos V5")],
          r: "PC の時計とずれが大きいとチケットを断る（AD の初期値で5分）。",
          rel: ["pc-krb"],
          c: [
            { id: "ad-as", l: "AS（認証サービス）", t: false, ly: "L7", d: "Authentication Service。利用者を確かめて TGT を発行する KDC の部分。", s: [RFC(4120, "Kerberos V5")], r: "朝のログオンで、PC に TGT を渡してある。" },
            { id: "ad-tgsreq", l: "TGS-REQ／TGS-REP", t: false, ly: "L7", d: "TGT を見せてサービスチケットを頼む要求と、その答え。", s: [RFC(4120, "Kerberos V5")], r: "PC が「HTTP/proxy.corp.example.jp のチケットを」と頼み、受け取る。" },
          ],
        },
        { id: "ad-ldap", l: "LDAP", ly: "L7", v: "TCP 389（LDAPS は 636）", r: "プロキシが「この利用者は営業部のグループか」を問い合わせる。", rel: ["px-filter"] },
        {
          id: "ad-dns", l: "DNS サーバー", full: "社内の DNS サーバー", ly: "L7",
          r: "corp.example.jp の名前を答える。社外の名前は外の DNS に回す。",
          c: [
            { id: "ad-wpadrec", l: "CNAMEレコード", ly: "L7", v: "wpad.corp.example.jp → proxy.corp.example.jp", r: "WPAD の名前をプロキシの名前に付け替える。", rel: ["pc-wpadname"] },
            { id: "ad-a", l: "Aレコード", ly: "L7", ip: 4, v: "proxy.corp.example.jp → 10.13.10.8", r: "プロキシの IPv4 アドレスを答える。" },
            { id: "ad-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "proxy.corp.example.jp → 2001:db8:13:10::8", r: "プロキシの IPv6 アドレスを答える。" },
            { id: "ad-fwd", l: "フォワーダ", ly: "L7", r: "www.example.com のような社外の名前は、プロバイダのフルサービスリゾルバーへ回して答えをもらう。" },
          ],
        },
      ],
    },

    /* ---------------- 本社の DMZ ---------------- */
    {
      id: "fw", l: "FW", full: "ファイアウォール", zone: "dmz", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "本社のインターネットの出入口。社内から外へ直接出る Web の通信は止め、プロキシからの通信だけを通す。",
      c: [
        { id: "fw-dmz", l: "DMZ", ly: "L3", v: "10.13.10.0/24", r: "プロキシを置く区画。社内 LAN ともインターネットとも FW で区切る。" },
        {
          id: "fw-filter", l: "パケットフィルタリング", ly: "L4",
          r: "送信元・宛先とポート番号でルールを当てはめる。",
          c: [
            { id: "fw-rule", l: "許可ルール", t: false, ly: "L4", v: "社内 → 10.13.10.8 TCP 8080 許可／10.13.10.8 → any TCP 80・443 許可", d: "通してよい通信を、送信元・宛先・プロトコル・ポート番号の組で書いた規則。上から順に当てはめる。", s: [IPA], r: "PC はプロキシにだけつなげ、外へ出られるのはプロキシだけ。" },
            { id: "fw-deny", l: "暗黙の拒否", t: false, ly: "L4", d: "どのルールにも当てはまらない通信をすべて捨てる、最後の決まり。", s: [IPA], r: "PC から Web サーバーの 443 番へ直接つなごうとしても落ちる。プロキシを通すしかない。" },
          ],
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "行きの接続を覚えておき、その返事だけを通す。" },
        { id: "fw-napt", l: "NAPT", ly: "L4", ip: 4, v: "10.13.10.8:40000 → 203.0.113.10:62001", r: "プロキシの私設アドレスを、本社のグローバル IP アドレスに書き換えて外へ出す。", c: [{ id: "fw-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.10", r: "Web サーバーから見える送信元は、どの社員でもこのアドレスになる。" }] },
        { id: "fw-utm", l: "UTM", ly: "L7", r: "FW・IPS・URL フィルタリングなどを1台にまとめた機器を使う会社もある。ここではプロキシを別に置いている。" },
      ],
    },
    {
      id: "proxy", l: "プロキシ", full: "フォワードプロキシ", zone: "dmz", col: 1, row: 1, icon: "server", t: "プロキシサーバ",
      v4: "10.13.10.8", v6: "2001:db8:13:10::8",
      r: "社員の代わりに Web サーバーへつなぐ。誰が・どこへ行くかを確かめ、許したものだけを中継し、記録を残す。",
      c: [
        { id: "px-pacsrv", l: "PAC の配布", t: false, ly: "L7", v: "http://wpad.corp.example.jp/wpad.dat（TCP 80）", d: "PAC ファイルを HTTP で配ること。WPAD では既定で 80 番の /wpad.dat を取りに来る。", s: [WPAD, MDN_PAC], r: "プロキシ自身が PAC ファイルを置いて配る。", rel: ["pc-pac"], c: [{ id: "px-mime", l: "MIME タイプ", t: false, ly: "L7", v: "application/x-ns-proxy-autoconfig", d: "HTTP で送るデータの種類を表す名前。PAC ファイルには専用の名前がある。", s: [MDN_PAC], r: "Content-Type にこれを付けて返す。" }] },
        {
          id: "px-auth", l: "プロキシ認証", t: false, ly: "L7",
          d: "プロキシが、中継する前に利用者を確かめること。HTTP の 407 と Proxy-Authenticate・Proxy-Authorization のヘッダーでやり取りする。",
          s: [RFC(9110, "HTTP の意味")],
          r: "誰が使ったかを決め、ログとフィルタリングの規則に使う。",
          c: [
            { id: "px-407", l: "407 Proxy Authentication Required", t: false, ly: "L7", d: "プロキシが「認証してから送り直して」と返すステータスコード。Web サーバーの 401 にあたる。", s: [RFC(9110, "HTTP の意味")], r: "認証の情報のない最初の CONNECT に返す。", rel: ["pc-pauthz"] },
            { id: "px-pauthn", l: "Proxy-Authenticate", t: false, ly: "L7", v: "Proxy-Authenticate: Negotiate", d: "407 の応答に付け、プロキシが受け付ける認証の方式を知らせるヘッダー。", s: [RFC(9110, "HTTP の意味")], r: "Negotiate（Kerberos）を使えと知らせる。" },
            {
              id: "px-negotiate", l: "Negotiate 方式", t: false, ly: "L7",
              d: "HTTP で Kerberos（使えなければ NTLM）の認証を行う方式。SPNEGO という仕組みでどちらを使うかを決める。",
              s: [RFC(4559, "HTTP の Negotiate 認証")],
              r: "社員はパスワードを入れ直さずに認証が済む。",
              c: [
                { id: "px-kerb", l: "Kerberos認証", ly: "L7", r: "プロキシは届いたチケットを自分の鍵で解いて、利用者を確かめる。", rel: ["pc-st"] },
                { id: "px-sso", l: "シングルサインオン", ly: "L7", r: "朝の Windows のログオン1回で、プロキシの認証も通る。" },
                { id: "px-chal", l: "チャレンジレスポンス認証", ly: "L7", r: "Kerberos が使えないときの NTLM はこの方式。パスワードそのものは流さない。" },
                { id: "px-ntlm", l: "NTLM", t: false, ly: "L7", d: "Windows の古いチャレンジレスポンス方式の認証。Negotiate では、Kerberos が使えないときの代わりになる。", s: [RFC(4559, "HTTP の Negotiate 認証")], r: "名前でなく IP アドレスでプロキシを指定したときなど、Kerberos のチケットが取れないと NTLM に落ちる。弱いので止める会社もある。" },
              ],
            },
            { id: "px-basic", l: "Basic 認証", ly: "L7", r: "社外の PC など向けの予備。パスワードを Base64 にしただけなので、プロキシまでの区間を暗号化しないと読まれる。", c: [{ id: "px-b64", l: "Base64", ly: "L7", r: "変換するだけで暗号ではない。誰でも元に戻せる。" }] },
          ],
        },
        {
          id: "px-filter", l: "URLフィルタリング", ly: "L7",
          r: "行き先をカテゴリの一覧と照らし合わせ、利用者のグループごとの規則で通すか止めるかを決める。",
          rel: ["ad-ldap"],
          c: [
            { id: "px-httpsview", l: "HTTPS で見えるもの", t: false, ly: "L7", v: "www.example.com:443 だけ", d: "CONNECT で中継する HTTPS では、プロキシに見えるのは CONNECT の行き先（ホスト名とポート番号）と SNI までで、URL のパスや中身は見えない。", s: [RFC(9110, "HTTP の意味"), RFC(6066, "TLS の拡張")], r: "サイト単位では止められるが、ページ単位では止められない。", c: [{ id: "px-fronting", l: "ドメインフロンティング", ly: "L7", r: "SNI に許可されたドメインを書き、暗号化した中の Host に別のドメインを書くと、ホスト名で止めるフィルタリングをすり抜けられる。" }] },
            { id: "px-allow", l: "許可リスト", ly: "L7", r: "業務で必ず使うサイトは許可リストに入れ、カテゴリの判定に関係なく通す。" },
            { id: "px-block", l: "ブロックリスト", t: false, ly: "L7", d: "方針で止めると決めたものを並べた一覧。載っているものは止める。許可リストの逆で、以前はブラックリストと呼ばれた。", s: [{ label: "NIST CSRC Glossary「blocklist」", href: "https://csrc.nist.gov/glossary/term/blocklist" }], r: "マルウェアの配布元や C&C サーバとして知られたドメインは、カテゴリに関係なく止める。", rel: ["px-c2"] },
            { id: "px-doh", l: "DoH", ly: "L7", r: "ブラウザが DoH で名前を調べると社内の DNS を通らないが、通信は CONNECT でプロキシを通るので、DoH の事業者への CONNECT を止めれば社内の DNS を使わせられる。" },
            { id: "px-403", l: "401 と 403", ly: "L7", v: "403 Forbidden", r: "止めるサイトには 403 と「業務外のサイトです」というページを返す。" },
            { id: "px-swg", l: "セキュアWebゲートウェイ", ly: "L7", r: "同じ働きをクラウドで提供するもの。支社から直接ネットへ出しても、同じ規則とログを使える。", rel: ["br-lbo"], c: [{ id: "px-zt", l: "ゼロトラスト", ly: "L7", r: "社内の閉域網にいるから安全とは考えず、通信のたびに確かめる考え方。SWG はその部品の1つ。" }, { id: "px-casb", l: "CASB", ly: "L7", r: "SWG と組み合わせ、社員が使うクラウドサービスを見える化し、許可したものだけを使わせる。" }] },
          ],
        },
        {
          id: "px-resolve", l: "名前解決", full: "名前解決（プロキシが行う）", ly: "L7",
          r: "CONNECT の行き先 www.example.com の IP アドレスは、PC ではなくプロキシが調べる。",
          rel: ["ad-fwd"],
          c: [
            { id: "px-a", l: "Aレコード", full: "A レコード（www.example.com）", ly: "L7", ip: 4, v: "www.example.com → 198.51.100.80", r: "Web サーバーの IPv4 アドレス。" },
            { id: "px-aaaa", l: "AAAAレコード", full: "AAAA レコード（www.example.com）", ly: "L7", ip: 6, v: "www.example.com → 2001:db8:5180::80", r: "Web サーバーの IPv6 アドレス。" },
          ],
        },
        {
          id: "px-tunnel", l: "トンネル", full: "トンネル（CONNECT の中継）", t: false, ly: "L4",
          d: "CONNECT が成功したあと、プロキシが2本の TCP 接続（PC との接続と Web サーバーとの接続）の間で、バイト列を読まずにそのまま受け渡す状態。",
          s: [RFC(9110, "HTTP の意味")],
          r: "TLS の中身には手を付けず、運ぶだけになる。",
          c: [{ id: "px-200", l: "200 Connection established", t: false, ly: "L7", v: "HTTP/1.1 200 Connection established", d: "CONNECT に対する 2xx の応答。これを返した時点からトンネルの中継が始まる。後ろの語句は決まっていない。", s: [RFC(9110, "HTTP の意味")], r: "Web サーバーとの TCP がつながったら返す。" }],
        },
        {
          id: "px-inspect", l: "TLS インスペクション", t: false, ly: "TLS",
          d: "プロキシが TLS をいったん終わらせて復号し、中身を調べてから、改めて暗号化して送ること。プロキシが Web サーバーになりすまして証明書を作るので、PC にはその会社のルート証明書を入れておく。",
          s: [CISA_TLS],
          r: "このシナリオでは行わない。行えば URL 全体や中身を検査できるが、プロキシが証明書を正しく確かめないと安全性が下がる。",
          c: [
            { id: "px-mitm", l: "中間者攻撃", ly: "TLS", r: "仕組みは中間者攻撃と同じ。会社が利用者に知らせ、正しく運用して初めて許される。" },
            { id: "px-rootca", l: "ルート証明書", full: "ルート証明書（社内 CA）", ly: "TLS", r: "社内の CA のルート証明書を全部の PC に配っておかないと、ブラウザが警告を出す。" },
            { id: "px-hsts", l: "HSTS", ly: "TLS", r: "HSTS のサイトでは、証明書の警告が出ると先へ進めない。社内 CA を配っていないと、インスペクションの対象のサイトが開けなくなる。" },
            { id: "px-dlp", l: "DLP", ly: "L7", r: "復号すれば、送ろうとしたファイルに機密情報が入っていないかも調べられる。", c: [{ id: "px-icap", l: "ICAP", t: false, ly: "L7", v: "TCP 1344", d: "Internet Content Adaptation Protocol。プロキシが HTTP の要求や応答を別のサーバーに渡し、ウイルス検査や内容の検査・書き換えをしてもらうためのプロトコル。", s: [RFC(3507, "ICAP")], r: "プロキシは復号した中身を ICAP で DLP やウイルス対策のサーバーへ渡し、結果で通すか止めるかを決める。" }] },
          ],
        },
        {
          id: "px-cache", l: "キャッシュ", ly: "L7",
          r: "http:// のサイトの画像などを覚えておき、ほかの社員の要求には自分で返す。HTTPS のトンネルの中身は覚えられない。",
          rel: ["pc-absform"],
          c: [
            { id: "px-cachectl", l: "Cache-Control", t: false, ly: "L7", v: "Cache-Control: max-age=3600", d: "応答を覚えておいてよいか、何秒まで使ってよいかを指示する HTTP のヘッダー。", s: [RFC(9111, "HTTP のキャッシュ")], r: "Web サーバーの指示に従って、覚えておく時間を決める。" },
            { id: "px-cond", l: "条件付きリクエスト", t: false, ly: "L7", v: "If-Modified-Since → 304 Not Modified", d: "「前に受け取ったときから変わっていれば送って」と頼む要求。変わっていなければ 304 が返り、本文を送らずに済む。", s: [RFC(9110, "HTTP の意味")], r: "古くなったキャッシュを、本文を取り直さずに確かめる。" },
            { id: "px-forwarded", l: "Forwarded ヘッダー", t: false, ly: "L7", v: "Forwarded: for=10.47.1.10", d: "プロキシが、元の利用者のアドレスなどを Web サーバーに伝えるヘッダー。以前からある X-Forwarded-For を標準にしたもの。", s: [RFC(7239, "Forwarded ヘッダー")], r: "http:// の要求に付けることがある。社外に社内のアドレスを見せたくなければ付けない。",
              c: [
                { id: "px-xff", l: "X-Forwarded-For", t: false, ly: "L7", v: "X-Forwarded-For: 10.47.1.10", d: "プロキシやロードバランサーが、元の利用者の IP アドレスを Web サーバーに伝える、以前から使われてきた非標準のヘッダー。経由するごとにアドレスを右へ足す。", s: [RFC(7239, "Forwarded ヘッダー")], r: "多くのプロキシが今もこちらを付ける。Web サーバー側は、偽って書かれることもあるので信頼できるプロキシが付けたものだけを使う。" },
                { id: "px-via", l: "Via ヘッダー", t: false, ly: "L7", v: "Via: 1.1 proxy.corp.example.jp", d: "要求や応答が通ったプロキシの HTTP の版と名前を順に書き足すヘッダー。転送の繰り返しの検出などに使う。", s: [RFC(9110, "HTTP の意味")], r: "http:// の要求や応答に付ける。社内のプロキシの名前を見せたくなければ仮の名前にする。" },
              ],
            },
            { id: "px-reverse", l: "リバースプロキシ", ly: "L7", r: "このプロキシは利用者の側に立つフォワードプロキシ。Web サーバーの前に置いて受ける側の代わりをするのはリバースプロキシで、向きが逆。" },
          ],
        },
        {
          id: "px-log", l: "プロキシログ", ly: "L7",
          v: "2026-12-21 10:15:02 taro CONNECT www.example.com:443 200 48213",
          r: "時刻・利用者・行き先・応答・バイト数を1行ずつ残す。NAPT のあとは誰の通信か分からないので、これが手がかりになる。",
          c: [
            { id: "px-time", l: "時刻同期", ly: "L7", r: "NTP で時計を合わせ、FW や PC のログと時刻で突き合わせられるようにする。" },
            { id: "px-siem", l: "SIEM", ly: "L7", r: "ログを集めて、ほかの機器のログと合わせて怪しい通信を探す。" },
            { id: "px-c2", l: "C&C サーバ", ly: "L7", r: "マルウェアに感染した PC がプロキシ経由で攻撃者のサーバーとやり取りすると、ログに残る。" },
            { id: "px-shadow", l: "シャドーIT", ly: "L7", r: "会社が許可していないクラウドサービスへのアクセスも、ログの行き先から見つけられる。", rel: ["px-casb"] },
          ],
        },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "本社のプロバイダとデータセンターのネットワーク（AS）をつなぐ。",
      c: [
        {
          id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3",
          d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。",
          s: [RFC(4271, "BGP-4")],
          r: "閉域網はここには出てこない。インターネットを通るのはプロキシから先だけ。",
          c: [{ id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "本社のプロバイダとデータセンターは大手町の IX などでつながる。" }],
        },
      ],
    },

    /* ---------------- データセンター ---------------- */
    {
      id: "web", l: "Web", full: "Web サーバー（www.example.com）", zone: "idc", col: 0, row: 1, icon: "server", t: false,
      v4: "198.51.100.80", v6: "2001:db8:5180::80",
      d: "HTTP の要求を受けて、ページを返すサーバー。",
      s: [RFC(9110, "HTTP の意味")],
      r: "社外の Web サイト。TCP の相手はプロキシ、TLS の相手は那覇の PC になる。",
      c: [
        { id: "web-cert", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：www.example.com", r: "トンネルを通って PC に届き、PC が確かめる。", c: [{ id: "web-ca", l: "認証局", ly: "TLS", r: "この証明書に署名した組織。PC はそのルート証明書を持っている。" }] },
        { id: "web-status", l: "ステータスコード", ly: "L7", v: "200 OK", r: "TLS の中で返すので、プロキシには応答の大きさしか分からない。" },
        { id: "web-log", l: "アクセスログ", ly: "L7", v4: "203.0.113.10", v6: "2001:db8:13:10::8", r: "Web サーバーに残る送信元は本社のプロキシ（IPv4 は FW）のアドレス。誰が見たかはプロキシログで分かる。", rel: ["px-log"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "brsw"], ["brsw", "brrt"], ["brrt", "pe1"], ["pe1", "pe2"], ["pe2", "hqrt"],
    ["hqrt", "ad"], ["hqrt", "fw"], ["fw", "proxy"], ["fw", "core"], ["core", "web"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "PC を支社の LAN につなぐ。支社ルーターの DHCP で、アドレス・ゲートウェイ・本社の DNS サーバーと、オプション 252 の PAC の URL をもらう。", path: ["pc", "brsw", "brrt", "brsw", "pc"], on: ["pc-dhcp", "br-dhcp", "pc-ipconf", "pc-addr", "pc-gw", "pc-dnsaddr", "pc-opt252", "sw-vlan"] },
    { ip: 6, t: "PC を支社の LAN につなぐ。RA のプレフィックスから SLAAC でアドレスを作る。PAC の場所は DNS で探す。", path: ["pc", "brsw", "brrt", "brsw", "pc"], on: ["pc-ipconf", "pc-gua", "pc-gw", "pc-dnsaddr", "sw-vlan"] },
    { t: "ブラウザは「設定を自動で検出」なので WPAD を使う。DNS で wpad.corp.example.jp を本社の DNS サーバーに問い合わせ、支社ルーターに渡す。", path: ["pc", "brsw", "brrt"], pk: [
      { seg: ["pc", "brsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", VLAN: "（タグなし）", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "64", sport: "50001", dport: "53", "問い合わせ": "wpad.corp.example.jp" },
      { seg: ["brsw", "brrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", VLAN: "10", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "64", sport: "50001", dport: "53", "問い合わせ": "wpad.corp.example.jp", note: "スイッチとルーターの間はトランクで、業務用の VLAN 10 のタグ（802.1Q）を付けて送る。MAC は変わらない。" },
    ], on: ["pc-proxyset", "pc-wpad", "pc-wpadname", "sw-table", "br-default", "br-wan"] },
    { t: "支社ルーター（CE）から閉域網へ。那覇の PE がこの会社の VRF で宛先を引き、ラベルを2枚付けて東京の PE へ送る。", path: ["brrt", "pe1", "pe2"], pk: [
      { seg: ["brsw", "brrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", VLAN: "10", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "64", sport: "50001", dport: "53", "問い合わせ": "wpad.corp.example.jp" },
      { seg: ["brrt", "pe1"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "63", sport: "50001", dport: "53", "問い合わせ": "wpad.corp.example.jp", note: "支社ルーターが VLAN のタグを外し、MAC を付け替え、TTL を1減らす。社内の私設アドレスのまま閉域網へ。" },
      { seg: ["pe1", "pe2"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:11", "MPLS ラベル（外側）": "1001", "MPLS ラベル（内側）": "2001", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "62", sport: "50001", dport: "53", "問い合わせ": "wpad.corp.example.jp", note: "那覇の PE が VRF で宛先を引き、ラベルを2枚付ける（番号は例）。途中の P ルーターは外側のラベルだけを付け替えて運ぶ。" },
    ], on: ["br-bgp", "pe-ipvpn", "pe-mplsvpn", "pe-vrf", "pe-rd", "pe-mpls", "pe-label", "pe-lsp", "pe-mtu", "pe-qos"] },
    { t: "東京の PE がラベルを外して本社の L3 スイッチへ。L3 スイッチはルーティングテーブルでサーバーの VLAN に送る。", path: ["pe2", "hqrt", "ad"], pk: [
      { seg: ["pe1", "pe2"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:11", "MPLS ラベル（外側）": "1001", "MPLS ラベル（内側）": "2001", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "62", sport: "50001", dport: "53" },
      { seg: ["pe2", "hqrt"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:13", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "61", sport: "50001", dport: "53", note: "東京の PE がラベルを外し、ふつうの IP パケットに戻して本社へ渡す。" },
      { seg: ["hqrt", "ad"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.1.10", "2001:db8:13:1::10"], ttl: "60", sport: "50001", dport: "53", note: "L3 スイッチがサーバーの VLAN の SVI から DNS サーバーへ送る。送信元は最初から最後まで PC のアドレスのまま。" },
    ], on: ["pe2-pop", "pe2-p", "hq-rtable", "hq-svi", "hq-ospf"] },
    { t: "DNS サーバーが CNAME で wpad をプロキシの名前に付け替え、そのアドレスを答える。社内で必ず答えるので、問い合わせが社外に漏れない。", path: ["ad", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["ad-dns", "ad-wpadrec", "pc-wpadrisk"] },
    { t: "PC が http://wpad.corp.example.jp/wpad.dat を取りに行く。プロキシが PAC ファイルを配る。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["pc-pac", "px-pacsrv", "px-mime", "fw-dmz"] },
    { t: "利用者が https://www.example.com/ と入れる。ブラウザが PAC の FindProxyForURL を動かすと \"PROXY proxy.corp.example.jp:8080\" が返る。社内のサイトなら DIRECT。", path: ["pc"], on: ["pc-findproxy", "pc-direct", "pc-pacfail"] },
    { ip: 4, t: "PC が調べるのは www.example.com ではなくプロキシの名前。A レコード 10.13.10.8 を得る。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "ad", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["pc-stub", "pc-fqdn", "ad-a"] },
    { ip: 6, t: "PC が調べるのは www.example.com ではなくプロキシの名前。AAAA レコード 2001:db8:13:10::8 を得る。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "ad", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["pc-stub", "pc-fqdn", "ad-aaaa"] },
    { t: "プロキシの 8080 番と TCP の接続を作る。FW は社内からプロキシへの 8080 番を許可ルールで通す。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy"], pk: [
      { seg: ["pc", "brrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.10.8", "2001:db8:13:10::8"], ttl: "64", sport: "50000", dport: "8080" },
      { seg: ["hqrt", "fw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:22", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.10.8", "2001:db8:13:10::8"], ttl: "60", sport: "50000", dport: "8080", note: "閉域網を通っても送信元は PC のまま。支社ルーター・2台の PE・L3 スイッチの分だけ TTL が減る。" },
      { seg: ["fw", "proxy"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: ["10.47.1.10", "2001:db8:47:1::10"], dip: ["10.13.10.8", "2001:db8:13:10::8"], ttl: "59", sport: "50000", dport: "8080", note: "FW は社内からプロキシへの 8080 番を許可ルールで通す。社内どうしなので NAPT はしない。" },
    ], on: ["pc-3way", "pc-port", "pc-encap", "pc-frame", "pc-ip4hdr", "pc-ip6hdr", "pc-tcphdr", "fw-filter", "fw-rule", "fw-stateful"] },
    { t: "CONNECT www.example.com:443 HTTP/1.1 を送る。まだ認証の情報は付けない。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy"], on: ["pc-connect", "pc-method", "pc-authority", "pc-ua"] },
    { t: "プロキシは誰か分からないので 407 を返し、Proxy-Authenticate: Negotiate で Kerberos を求める。", path: ["proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["px-auth", "px-407", "px-pauthn", "px-negotiate"] },
    { t: "PC はログオンのときの TGT を KDC に見せ、プロキシ用のサービスチケットをもらう（TCP/UDP 88）。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "ad", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["pc-krb", "pc-tgt", "pc-st", "pc-krbport", "ad-kdc", "ad-as", "ad-tgsreq"] },
    { t: "Proxy-Authorization にチケットを入れて CONNECT を送り直す。プロキシは自分の鍵でチケットを確かめ、利用者 taro と分かる。パスワードは流れない。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy"], on: ["pc-pauthz", "px-kerb", "px-sso", "px-chal", "px-basic"] },
    { t: "プロキシが LDAP で taro のグループを調べ、www.example.com のカテゴリと照らし合わせる。見えるのはホスト名とポート番号だけ。業務のサイトなので許可。", path: ["proxy", "fw", "hqrt", "ad", "hqrt", "fw", "proxy"], on: ["px-filter", "px-httpsview", "px-allow", "ad-ldap", "ad-ad", "ad-dir"] },
    { ip: 4, t: "プロキシが www.example.com を名前解決する。社内の DNS がフォワーダとして外に回し、A レコード 198.51.100.80 を得る。", path: ["proxy", "fw", "hqrt", "ad", "hqrt", "fw", "core", "fw", "hqrt", "ad", "hqrt", "fw", "proxy"], on: ["px-resolve", "px-a", "ad-fwd"] },
    { ip: 6, t: "プロキシが www.example.com を名前解決する。社内の DNS がフォワーダとして外に回し、AAAA レコード 2001:db8:5180::80 を得る。", path: ["proxy", "fw", "hqrt", "ad", "hqrt", "fw", "core", "fw", "hqrt", "ad", "hqrt", "fw", "proxy"], on: ["px-resolve", "px-aaaa", "ad-fwd"] },
    { ip: 4, t: "プロキシが Web サーバーの 443 番へ TCP の接続を作る。FW が NAPT で送信元を 203.0.113.10 に書き換え、IX を通ってデータセンターへ。", path: ["proxy", "fw", "core", "web"], pk: [
      { seg: ["pc", "proxy"], sip: "10.47.1.10", dip: "10.13.10.8", sport: "50000", dport: "8080", "HTTP": "CONNECT www.example.com:443", note: "PC からの TCP の接続はプロキシで終わる。" },
      { seg: ["proxy", "fw"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:50", sip: "10.13.10.8", dip: "198.51.100.80", ttl: "64", sport: "40000", dport: "443", note: "プロキシが自分のアドレスで Web サーバーへ新しい TCP の接続を作る。宛先もポートも変わる。" },
      { seg: ["fw", "core"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:42", sip: "203.0.113.10", dip: "198.51.100.80", ttl: "63", sport: "62001", dport: "443", note: "FW の NAPT で送信元が本社のグローバル IP アドレスとポートに書き換わる。" },
      { seg: ["core", "web"], dmac: "00:00:5E:00:53:70", smac: "00:00:5E:00:53:61", sip: "203.0.113.10", dip: "198.51.100.80", ttl: "55", sport: "62001", dport: "443", note: "途中のルーターの数だけ TTL が減る。Web サーバーのログに残るのは 203.0.113.10。" },
    ], on: ["fw-rule", "fw-napt", "fw-global", "core-as", "core-ix"] },
    { ip: 6, t: "プロキシが Web サーバーの 443 番へ TCP の接続を作る。IPv6 では送信元 2001:db8:13:10::8 のまま、IX を通ってデータセンターへ。", path: ["proxy", "fw", "core", "web"], pk: [
      { seg: ["pc", "proxy"], sip: "2001:db8:47:1::10", dip: "2001:db8:13:10::8", sport: "50000", dport: "8080", "HTTP": "CONNECT www.example.com:443", note: "PC からの TCP の接続はプロキシで終わる。" },
      { seg: ["proxy", "fw"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:50", sip: "2001:db8:13:10::8", dip: "2001:db8:5180::80", ttl: "64", sport: "40000", dport: "443", note: "プロキシが自分のアドレスで Web サーバーへ新しい TCP の接続を作る。" },
      { seg: ["fw", "core"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:42", sip: "2001:db8:13:10::8", dip: "2001:db8:5180::80", ttl: "63", sport: "40000", dport: "443", note: "IPv6 では NAPT がなく、プロキシのアドレスのまま外へ出る。" },
      { seg: ["core", "web"], dmac: "00:00:5E:00:53:70", smac: "00:00:5E:00:53:61", sip: "2001:db8:13:10::8", dip: "2001:db8:5180::80", ttl: "55", sport: "40000", dport: "443" },
    ], on: ["fw-rule", "core-as", "core-ix"] },
    { t: "つながったら、プロキシが PC に 200 Connection established を返す。ここからプロキシは中身を読まずに運ぶだけになる。", path: ["proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["px-tunnel", "px-200"] },
    { t: "トンネルの中で、PC と Web サーバーが TLS 1.3 の握手をする。SNI は www.example.com。届いた証明書を PC がルート証明書からたどって確かめる。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy", "fw", "core", "web"], on: ["pc-tls", "pc-sni", "pc-ecdh", "pc-cert", "pc-rootcert", "web-cert", "web-ca"] },
    { t: "暗号化した GET / を送り、Web サーバーが 200 OK とページを返す。プロキシと FW には中身が見えない。", path: ["web", "core", "fw", "proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], pk: [
      { seg: ["web", "core"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:70", sip: ["198.51.100.80", "2001:db8:5180::80"], dip: ["203.0.113.10", "2001:db8:13:10::8"], ttl: "64", sport: "443", dport: ["62001", "40000"] },
      { seg: ["fw", "proxy"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: ["198.51.100.80", "2001:db8:5180::80"], dip: ["10.13.10.8", "2001:db8:13:10::8"], ttl: "55", sport: "443", dport: "40000", note: "IPv4 では FW が NAPT の変換表を見て、宛先をプロキシの 10.13.10.8:40000 に戻す。" },
      { seg: ["proxy", "fw"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:50", sip: ["10.13.10.8", "2001:db8:13:10::8"], dip: ["10.47.1.10", "2001:db8:47:1::10"], ttl: "64", sport: "8080", dport: "50000", note: "プロキシが中身（暗号文）をそのまま PC 側の接続に載せ替える。IP もポートも PC との接続のものになる。" },
      { seg: ["brrt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["10.13.10.8", "2001:db8:13:10::8"], dip: ["10.47.1.10", "2001:db8:47:1::10"], ttl: "59", sport: "8080", dport: "50000" },
    ], on: ["pc-get", "pc-symkey", "web-status", "web-log", "fw-deny"] },
    { t: "プロキシが、時刻・利用者・行き先・応答・バイト数をログに残し、SIEM へ送る。", path: ["proxy"], on: ["px-log", "px-time", "px-siem", "px-c2"] },
    { t: "別の例：業務外のカテゴリのサイトに CONNECT すると、プロキシは外へつながず 403 を返す。この試みもログに残る。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["px-filter", "px-403", "px-log"] },
    { t: "別の例：http:// のサイトなら絶対形式の GET が届き、プロキシは URL 全体を読めて、応答をキャッシュできる。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy"], on: ["pc-absform", "px-cache", "px-cachectl", "px-cond", "px-forwarded"] },
    { t: "TLS インスペクションを入れると、HTTPS の中身も検査できるが、社内 CA のルート証明書の配布と正しい運用が要る。", path: ["proxy"], on: ["px-inspect", "px-mitm", "px-rootca", "px-dlp", "fw-utm"] },
    { t: "支社から直接ネットに出すローカルブレイクアウトや SD-WAN では、クラウドの SWG で同じ規則とログを使う。", path: ["brrt"], on: ["br-lbo", "pe-sdwan", "px-swg", "px-zt"] },
  ],
  faults: [
    {
      id: "pac-404", l: "PAC ファイルが取れず、直接つなぎに行く",
      after: 6,
      at: "proxy",
      steps: [
        { t: "PC が http://wpad.corp.example.jp/wpad.dat を取りに行くが、サーバーの入れ替えで置き場所が変わっていて 404 が返る。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["pc-pac", "px-pacsrv"] },
        { t: "PAC が使えないので、ブラウザはプロキシを使わない DIRECT で進める。www.example.com を社内の DNS（フォワーダ）で引き、198.51.100.80 へ直接 SYN を送る。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw"], on: ["pc-direct", "ad-fwd", "hq-rtable"] },
        { t: "FW の許可ルールは外への 443 番をプロキシからだけ許しているので、PC からの SYN は暗黙の拒否で捨てられる。", path: ["fw"], on: ["fw-rule", "fw-deny"] },
        { t: "ブラウザは返事を待ち続け、「接続がタイムアウトしました」（ERR_CONNECTION_TIMED_OUT）と出す。社内のサイトは DIRECT のままでも開けるので、外だけが見えない。", path: ["pc"], on: ["pc-proxyset"] },
      ],
      check: "ブラウザで http://wpad.corp.example.jp/wpad.dat を直接開いて 404 にならないかを見る。FW のログで PC のアドレスから外への 443 番の拒否が出ていれば、プロキシを通っていない。",
    },
    {
      id: "time-skew", l: "プロキシの時計がずれて Kerberos 認証に失敗",
      after: 14,
      at: "proxy",
      steps: [
        { t: "Proxy-Authorization にチケットを入れて CONNECT を送り直す。チケットと一緒に送る認証子（Authenticator）には PC の時刻が入っている。", path: ["pc", "brsw", "brrt", "pe1", "pe2", "hqrt", "fw", "proxy"], on: ["pc-pauthz", "px-kerb"] },
        { t: "プロキシの時計が NTP の止まったまま10分進んでいた。Kerberos は5分を超える時刻のずれを認めないので、チケットを受け付けず、もう一度 407 を返す。", path: ["proxy"], on: ["px-time", "px-407", "px-negotiate"] },
        { t: "ブラウザはシングルサインオンできず、ID とパスワードを聞く画面を出す（入れても通らないことがある）。", path: ["proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["px-sso", "px-basic"] },
      ],
      check: "プロキシのログに KRB_AP_ERR_SKEW（時刻のずれ）が出ていないかを見る。プロキシと DC の時刻を比べ（chronyc tracking、w32tm /stripchart）、NTP の同期を直す。",
    },
    {
      id: "fw-out", l: "FW でプロキシから外への 443 番が止まる",
      after: 18,
      at: "fw",
      steps: [
        { t: "プロキシが Web サーバーの 443 番へ SYN を送るが、FW のルール変更で「プロキシ → any TCP 443」の許可が消えていた。暗黙の拒否で捨てられる。", path: ["proxy", "fw"], on: ["fw-rule", "fw-deny"] },
        { t: "プロキシは SYN を何度か送り直したあと、接続をあきらめる。CONNECT には 200 ではなく 502 か 504 を返し、ログにも残す。", path: ["proxy", "fw", "hqrt", "pe2", "pe1", "brrt", "brsw", "pc"], on: ["px-tunnel", "px-log"] },
        { t: "ブラウザはトンネルが作れなかったとして、「ERR_TUNNEL_CONNECTION_FAILED」などのエラーを出す。http:// のサイトもプロキシのエラーページになる。", path: ["pc"], on: ["pc-connect"] },
      ],
      check: "プロキシのログで応答コード（502・504）と行き先を見る。プロキシ上で curl -v https://www.example.com/ を試し、FW のログで 10.13.10.8 からの 443 番の拒否を探す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。支社の LAN では支社ルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。ここでは PC の 00:00:5E:00:53:0A。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、MPLS は 0x8847。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    mpls: {
      title: "MPLS ラベルスタックエントリ（1枚分）", src: [RFC(3032, "MPLS のラベルスタック"), RFC(5462, "MPLS の TC 欄")],
      fields: [
        ["ラベル", 20, "転送に使う番号。MPLS VPN では外側（東京の PE への道）と内側（会社の VRF）の2枚を重ねる。"],
        ["TC", 3, "Traffic Class。優先度（QoS）に使う。以前は EXP と呼んだ。"],
        ["S", 1, "スタックの底の印。いちばん内側のラベルだけ 1。"],
        ["TTL", 8, "IP の TTL と同じく、ルーターを通るたびに1減る。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17、ICMP は 1。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "10.47.1.10（支社の PC）。"], ["宛先IPアドレス", 32, "10.13.10.8（プロキシ）。Web サーバーの 198.51.100.80 ではない。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:47:1::10（支社の PC）。"], ["宛先IPアドレス", 128, "2001:db8:13:10::8（プロキシ）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（OS が選んだ番号）。"], ["宛先ポート", 16, "8080（プロキシ）。プロキシから Web サーバーへの接続では 443。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
  },
};
