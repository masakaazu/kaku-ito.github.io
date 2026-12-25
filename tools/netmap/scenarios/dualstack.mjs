/*
  シナリオ39：家の回線を IPv6（IPoE）に切り替えて、デュアルスタックで東京のサイトを見る

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は家庭の光回線（NGN）の IPv6 IPoE と IPv4 over IPv6（MAP-E）。
    IPv6 側（ip: 6・v6）… IPoE でそのまま運ぶ IPv6 の道（NAPT なし、ルーターのステートフルな FW で守る）
    IPv4 側（ip: 4・v4）… ルーターが NAPT してから IPv6 に包み（MAP-E）、VNE の BR で外す IPv4 の道
  Happy Eyeballs v2 はふつう IPv6 が勝つ。IPv4 の手順は「IPv6 が 250ms 以内に返らなかったとき（または A しかないサイト）」の道として見る。
  スマホの IPv6 シングルスタック（DNS64・NAT64・464XLAT）はシナリオ27「nat64」に任せ、ここでは扱わない。

  確かめた出典：Happy Eyeballs v2 は RFC 8305（Resolution Delay 50ms・Connection Attempt Delay 250ms、AAAA を先に問い合わせる）、
  SLAAC は RFC 4862、一時アドレスは RFC 8981（有効 2日・推奨 1日）、近隣探索と RA の M／O フラグは RFC 4861、
  DHCPv6 と IA_PD は RFC 8415（2026年1月の RFC 9915 が後継）、MAP-E は RFC 7597、DS-Lite は RFC 6333、
  家庭用ルーターの IPv6 の FW は RFC 6092、ICMPv6 を通す範囲は RFC 4890。
  PPPoE の網終端装置の混雑・IPoE・VNE は NTT 東日本の解説、v6プラスの提供は JPNE と NTT 東西の報道発表、
  v6プラスが MAP-E であることは INTERNET Watch の記事、ひかり電話の有無で RA（/64）と DHCPv6-PD（/56）が変わることはヤマハの設定例で確かめた。
  VNE の設備を大阪に置くのは仮の例。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp）を使う。
  MAP-E の例は、MAP ルールを「IPv6 2001:db8:1000::/40・IPv4 203.0.113.0/24・EA ビット 16・PSID 8 ビット・a=4」と仮に置き、
  委任された 2001:db8:1005:2200::/56 の EA ビット 0x0522 から IPv4 203.0.113.5 と PSID 0x22 を求めた（RFC 7597 の計算）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const EAST = { label: "NTT東日本「IPoEとは？PPPoEやIPv6、IPv4との違いを比較」", href: "https://business.ntt-east.co.jp/column/service/flets-hikari/ipv6_ipoe.html" };
const V6PLUS = { label: "JPNE・NTT東日本・NTT西日本「『フレッツ・ジョイント』を活用した『v6 プラス』の提供について」（2013年4月18日）", href: "https://www.ntt-east.co.jp/release/detail/__icsFiles/afieldfile/2013/04/18/20130418_01.pdf" };
const WATCH = { label: "INTERNET Watch「Archer A10／A2600 が v6プラスに対応」（2019年7月4日、v6プラスは MAP-E 方式）", href: "https://internet.watch.impress.co.jp/docs/news/1194183.html" };
const YAMAHA = { label: "ヤマハ「IPv6 IPoE v6 コネクト IPv4 over IPv6 接続（IPIP）の設定手順」（ひかり電話の有無と RA・DHCPv6-PD）", href: "https://www.rtpro.yamaha.co.jp/UTM/docs/utx/v6_connect/ipip.html" };

export default {
  id: "dualstack",
  order: 39,
  title: "家の回線を IPv6（IPoE）に切り替えて、デュアルスタックで東京のサイトを見る",
  lead: "那覇の家の光回線を PPPoE から IPv6 IPoE に切り替え、PC が IPv6 と IPv4 の両方で https://www.example.jp/ を開くまで。IPv6 はそのまま、IPv4 はルーターが IPv6 に包んで（MAP-E）運ぶ。名前を引くと A と AAAA の両方が返り、Happy Eyeballs で速い方を使う。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "ngn", label: "NGN（NTT 西日本のフレッツ網）", place: "okinawa", line: 1 },
    { id: "vne", label: "VNE（IPoE の接続事業者）", place: "osaka", line: 0 },
    { id: "net", label: "インターネット（IX と DNS）", place: "tokyo", line: 0 },
    { id: "dc", label: "データセンター（IPv4・IPv6 両対応）", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（家と NGN の収容ビルは那覇、VNE の設備は大阪、IX とサイトは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅と NGN の収容ビル", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "osaka", label: "大阪", sub: "VNE のゲートウェイと BR（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とデュアルスタックのサイト", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所をまたぐつながりの道。NGN から大阪の VNE へは海底ケーブルと基幹回線、大阪から東京へは基幹回線。
    // PPPoE の網終端装置から ISP の網（東京）へも同じ海底ケーブルを通る
    routes: [
      { from: "okinawa", to: "osaka", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69]] },
      { from: "osaka", to: "tokyo", pts: [[135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(8305, "Happy Eyeballs v2"), RFC(4862, "SLAAC"), RFC(8981, "一時アドレス"), RFC(7217, "安定した乱数のインタフェース ID"),
    RFC(4861, "IPv6 の近隣探索"), RFC(8415, "DHCPv6"), RFC(9915, "DHCPv6（RFC 8415 の後継）"), RFC(7597, "MAP-E"),
    RFC(6333, "DS-Lite"), RFC(2473, "IPv6 のトンネル"), RFC(6092, "家庭用ルーターの IPv6 のセキュリティ"), RFC(4890, "ICMPv6 のフィルタリング"),
    RFC(6724, "既定のアドレス選択"), RFC(8106, "RA の DNS オプション"), RFC(6302, "サーバーのログの推奨"), RFC(4443, "ICMPv6"),
    RFC(8200, "IPv6"), RFC(791, "IPv4"), RFC(9293, "TCP"), RFC(2131, "DHCP"), RFC(826, "ARP"), RFC(3022, "NAPT"),
    RFC(1034, "DNS の考え方"), RFC(3596, "AAAA レコード"), RFC(4271, "BGP-4"), RFC(2516, "PPPoE"), RFC(8446, "TLS 1.3"), RFC(9110, "HTTP の意味"), RFC(768, "UDP"), RFC(1191, "Path MTU Discovery"),
    EAST, V6PLUS, WATCH, YAMAHA,
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（デュアルスタック）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "192.168.1.10", v6: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05（一時）",
      d: "利用者が使うパソコン。今の OS は IPv4 と IPv6 の両方を最初から動かし、アドレスも両方持つ。",
      s: [RFC(8200, "IPv6"), RFC(8305, "Happy Eyeballs v2")],
      r: "このシナリオの出発点。IPv4 のアドレスと IPv6 のアドレスを両方持ち、名前を引いてから速くつながる方を使う。",
      c: [
        {
          id: "pc-ds", l: "デュアルスタック", ly: "L3",
          r: "PC もルーターもサイトも IPv4 と IPv6 の両方で動く。どちらで送るかは、DNS の答えと Happy Eyeballs で決まる。",
          rel: ["pc-he", "web-ds"],
          c: [
            { id: "pc-ip6", l: "IPv6", ly: "L3", r: "128 ビットのアドレス。家の LAN には /64 が1つ割り当てられ、NAPT なしでインターネットと直接やり取りする。" },
            { id: "pc-exhaust", l: "アドレスの枯渇", ly: "L3", r: "IPv4 は 32 ビットで足りなくなった。家に配られるのは IPv4 の1アドレスの、さらにポートの一部だけ（MAP-E）。", rel: ["rt-psid"] },
          ],
        },
        {
          id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:1005:2201::/64 ＋ インタフェース ID",
          r: "ルーターの RA のプレフィックス（A フラグ付き）に、自分で作ったインタフェース ID を足してアドレスを作る。",
          rel: ["rt-ra"],
          c: [
            { id: "pc-rs", l: "RS（ルーター要請）", t: "ルーター要請", ly: "L3", v: "宛先 ff02::2", r: "LAN につないだ直後に送り、次の定期の RA を待たずに設定を始める。" },
            { id: "pc-ifid", l: "インタフェース ID", t: "サブネットプレフィックスとインタフェース ID", ly: "L3", v: "下位 64 ビット", r: "上位 64 ビットは RA のプレフィックス 2001:db8:1005:2201::/64、下位 64 ビットを PC が決める。" },
            { id: "pc-stable", l: "安定したアドレス", t: "安定した乱数のインタフェース ID", ly: "L3", v: "2001:db8:1005:2201:a1b2:c3d4:e5f6:1", r: "このネットワークにいる間は変わらないアドレス。MAC を埋め込まないので、別の場所では別の値になる。" },
            { id: "pc-temp", l: "一時アドレス", ly: "L3", v: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05", r: "外へつなぐときの送信元に使う乱数のアドレス。既定では1日で新しいものに替え（推奨の寿命）、2日で使えなくなる。サイトに同じ PC だと追跡されにくい。", rel: ["web-log"] },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", v: "2001:db8:1005:2201::/64 の中", r: "安定したアドレスも一時アドレスも、インターネットで通じるアドレス。PC が直接持つので NAPT は要らない。" },
            { id: "pc-eui", l: "修正 EUI-64", ly: "L3", r: "MAC からインタフェース ID を作る昔からの方法。どこへ行っても同じ値になり追跡されやすいので、今の OS は乱数の方法を使う。" },
            {
              id: "pc-life", l: "推奨の寿命と有効な寿命", t: false, ly: "L3", v: "一時アドレス：推奨 1日・有効 2日",
              d: "SLAAC で作ったアドレスの2つの期限。推奨の寿命（preferred lifetime）を過ぎると新しい通信には使わず、有効な寿命（valid lifetime）を過ぎるとアドレスを外す。",
              s: [RFC(4862, "SLAAC"), RFC(8981, "一時アドレス")],
              r: "一時アドレスは推奨の寿命が過ぎる前に次のものを作り、古いものは今の接続が終わるまで残す。",
            },
            { id: "pc-lla", l: "リンクローカルアドレス", ly: "L3", v: "fe80::10", r: "LAN の中だけで使うアドレス。RS・RA・近隣探索はこのアドレスでやり取りする。" },
            { id: "pc-dad", l: "DAD", full: "DAD（重複アドレス検出）", ly: "L3", r: "作ったアドレスを使う前に、同じアドレスの機器がいないか近隣要請で確かめる。" },
          ],
        },
        {
          id: "pc-dhcpv6", l: "ステートレス DHCPv6", ly: "L7", ip: 6, v: "Information-request → Reply",
          r: "RA の O フラグが 1 なので、アドレスは SLAAC のまま、DNS サーバーのアドレスだけを DHCPv6 でルーターから受け取る。",
          rel: ["rt-oflag"],
          c: [
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1005:2201::1", r: "どちらの版でもルーターに聞く。ルーターは VNE の DNS サーバーへ IPv6 で取り次ぐ。", rel: ["rt-dnsfwd"] },
            { id: "pc-rdnss", l: "RDNSS", ly: "L3", v: "2001:db8:1005:2201::1", r: "RA に DNS サーバーを入れて配る方法もある。DHCPv6 を持たない OS でも DNS が分かる。" },
          ],
        },
        {
          id: "pc-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4,
          r: "IPv4 は今までどおり DHCP でルーターから私設のアドレスをもらう。IPv4 の道が MAP-E に変わっても、LAN の中は同じ。",
          rel: ["rt-dhcpd"],
          c: [
            { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", v: "192.168.1.10", r: "家の中だけのアドレス。外へ出るときルーターが 203.0.113.5 と決められた範囲のポートに書き換える。", rel: ["rt-napt"] },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "IPv4 は DHCP で、IPv6 は RA の送り主として分かる。どちらも同じルーター。" },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", v: "255.255.255.0（/24）", r: "192.0.2.80 は自分のネットワークの外なので、デフォルトゲートウェイへ送る。" },
            { id: "pc-prefix", l: "プレフィックス長", full: "プレフィックス長（LAN）", ly: "L3", ip: 6, v: "/64", r: "IPv6 の LAN は /64。2001:db8:80::80 はその外なので、ルーターへ送る。" },
          ],
        },
        {
          id: "pc-nd", l: "近隣探索", ly: "L3", ip: 6,
          r: "IPv6 では ARP の代わりに ICMPv6 の近隣探索で、ルーター fe80::1 の MAC アドレスを調べる。",
          rel: ["rt-icmpv6"],
          c: [
            { id: "pc-nsna", l: "近隣要請と近隣広告", ly: "L3", v: "fe80::1 の MAC は？ → 00:00:5E:00:53:01", r: "NS を要請ノードマルチキャストに送り、ルーターが NA で答える。" },
            { id: "pc-snm", l: "要請ノードマルチキャストアドレス", ly: "L3", v: "ff02::1:ff00:1", r: "NS の宛先。下位 24 ビットが同じ機器だけが受け取るので、LAN の全員を起こさない。" },
            { id: "pc-icmpv6", l: "ICMPv6", ly: "L3", v: "RS 133・RA 134・NS 135・NA 136", r: "近隣探索のメッセージはすべて ICMPv6。これを止めると IPv6 は LAN の中でも通じない。" },
            { id: "pc-ncache", l: "近隣キャッシュ", ly: "L3", v: "fe80::1 → 00:00:5E:00:53:01（REACHABLE）", r: "IPv4 の ARP 表にあたる。調べた結果を覚えておく。" },
            { id: "pc-nud", l: "NUD", full: "NUD（近隣到達不能検知）", ly: "L3", r: "覚えた相手が今も届くかを、TCP の応答や NS で確かめ続ける。" },
          ],
        },
        {
          id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.1.1 → 00:00:5E:00:53:01", r: "IPv4 ではルーター 192.168.1.1 の MAC を ARP で調べる。IPv6 の近隣探索と同じ役目。",
          c: [
            { id: "pc-bcast", l: "ブロードキャストアドレス", ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "ARP の問い合わせは LAN の全員に送る。IPv6 の近隣探索はマルチキャストなので、ここが違う。" },
            { id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", v: "192.168.1.1 → 00:00:5E:00:53:01", r: "調べた対応を覚えておく。IPv6 の近隣キャッシュにあたる。" },
          ],
        },
        {
          id: "pc-stub", l: "スタブリゾルバー", ly: "L7",
          r: "www.example.jp の AAAA と A を続けて問い合わせる。両方の答えがそろうと、IPv6 と IPv4 のどちらでもつなげる。",
          rel: ["rt-dnsfwd"],
          c: [
            { id: "pc-aaaa", l: "AAAA レコード", ly: "L7", v: "www.example.jp → 2001:db8:80::80", r: "IPv6 のアドレス。Happy Eyeballs では AAAA を先に問い合わせる。", rel: ["auth-aaaa"] },
            { id: "pc-arec", l: "A レコード", ly: "L7", v: "www.example.jp → 192.0.2.80", r: "IPv4 のアドレス。AAAA のすぐ後に問い合わせる。", rel: ["auth-a"] },
            { id: "pc-dnscache", l: "DNS キャッシュ", ly: "L7", r: "両方の答えを TTL の間覚えておく。" },
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "www.example.jp.", r: "調べる名前。同じ名前に A と AAAA の両方が登録されている。" },
            { id: "pc-udp", l: "UDP", ly: "L4", v: "UDP 53", r: "DNS の問い合わせは小さく1往復で済むので UDP で送る。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        {
          id: "pc-he", l: "Happy Eyeballs", ly: "L4",
          r: "IPv6 を先に試し、250ms たっても返事がなければ IPv4 も試して、先につながった方を使う。IPv6 の道が壊れていても利用者を待たせない。",
          rel: ["pc-ds", "rt-mape"],
          c: [
            {
              id: "pc-resdelay", l: "名前解決の待ち時間", full: "Resolution Delay（AAAA を待つ時間）", t: false, ly: "L7", v: "50ms",
              d: "Happy Eyeballs v2 で、A の答えが AAAA より先に届いたとき、AAAA を待つ時間。推奨は 50 ミリ秒。待っても来なければ IPv4 で始める。",
              s: [RFC(8305, "Happy Eyeballs v2")],
              r: "A が先に返っても、すぐ IPv4 では始めず 50ms だけ AAAA を待つ。",
            },
            { id: "pc-select", l: "既定のアドレス選択", ly: "L3", v: "IPv6（優先度 40）＞ IPv4（35）", r: "既定の表では IPv6 の方が優先度が高いので、2001:db8:80::80 を先に試す。送信元には一時アドレスを選ぶ。" },
            {
              id: "pc-cad", l: "接続を試す間隔", full: "Connection Attempt Delay（次の接続を試すまでの間）", t: false, ly: "L4", v: "250ms（最小 100ms・最大 2秒）",
              d: "Happy Eyeballs v2 で、1つ目の接続の返事を待ってから次のアドレスで接続を始めるまでの時間。推奨は 250 ミリ秒。",
              s: [RFC(8305, "Happy Eyeballs v2")],
              r: "IPv6 の SYN を送って 250ms 返事がなければ、IPv4 の SYN も送る。先に SYN/ACK が来た方を使い、もう片方はやめる。",
            },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "どちらの版でも、サイトの 443 番と TCP の接続を作る。",
          c: [
            {
              id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK。Happy Eyeballs は、どちらの版で SYN/ACK が先に来たかで決める。",
              c: [
                { id: "pc-syn", l: "SYN", ly: "L4", r: "Happy Eyeballs では、IPv6 の SYN と少し遅れた IPv4 の SYN が競争する。" },
                { id: "pc-ack", l: "ACK", ly: "L4", r: "先に SYN/ACK が来た方に ACK を返して使う。遅れた方の接続はやめる。" },
              ],
            },
            { id: "pc-port", l: "ポート番号", ly: "L4", v4: "50000 → 443", v6: "50001 → 443", r: "PC 側は空いている番号。IPv4 はルーターで 4640 番などに書き換わり、IPv6 はそのまま。", rel: ["rt-psid"] },
            { id: "pc-mss", l: "MSS", ly: "L4", v4: "1420（MAP-E の MTU 1460 から）", v6: "1440", r: "IPv4 は包む分だけ MTU が 1460 に減るので、ルーターが SYN の MSS を書き換えて小さくする（MSS クランプ）。", rel: ["rt-mtu"] },
          ],
        },
        {
          id: "pc-tls", l: "TLS", ly: "TLS", r: "TCP の上で暗号化する。IPv4 でも IPv6 でも証明書は名前 www.example.jp で確かめる。", rel: ["web-cert"],
          c: [
            { id: "pc-https", l: "HTTPS", ly: "L7", v: "https://www.example.jp/", r: "開きたいページ。どちらの版で運ばれても中身は同じ。" },
            { id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "www.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。", s: [{ label: "RFC 6066（TLS の拡張）", href: "https://www.rfc-editor.org/rfc/rfc6066" }], r: "名前を送るので、IPv4 と IPv6 のどちらのアドレスに着いても、サーバーは同じ証明書を選べる。" },
          ],
        },
        {
          id: "pc-pkt", l: "ヘッダーの形", t: false, ly: "L3",
          d: "パケットの先頭に付くヘッダーの並び。IPv4 と IPv6 で形が違い、トンネルでは外側にもう1つ IP ヘッダーが付く。",
          s: [RFC(8200, "IPv6"), RFC(2473, "IPv6 のトンネル")],
          r: "LAN では IPv4 か IPv6 のどちらか。MAP-E の区間では IPv6 ヘッダーの中に IPv4 ヘッダーが入る。",
          c: [
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", r: "IPv4 の道の中身。MAP-E の区間では、これが IPv6 ヘッダーの後ろに丸ごと入る。", c: [{ id: "hdr-ip4", hdr: "ip4" }, { id: "pc-ttl", l: "TTL", ly: "L3", ip: 4, v: "64 → 63", r: "中の IPv4 の TTL は、家のルーターと BR で減る。トンネルの中のルーターは外側のホップリミットだけを減らす。" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", r: "IPv6 の道のヘッダー。MAP-E の外側も同じ形で、次ヘッダーが 4（IPv4）になる。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "IPv4 の道では、ルーターの NAPT で送信元ポートが書き換わる。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "pc-mtu", l: "MTU", full: "MTU（LAN）", ly: "L2", v: "1500バイト", r: "LAN と IPoE の IPv6 は 1500 のまま。PPPoE や MAP-E のように包むと、その分だけ中身の上限が減る。" },
            { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れるフレームの形。宛先・送信元の MAC アドレスとタイプ（IPv4 は 0x0800、IPv6 は 0x86DD）が付く。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "タイプの欄で、中身が IPv4 か IPv6 かが分かる。", c: [{ id: "hdr-eth", hdr: "eth" }] },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター（IPoE・MAP-E 対応）", zone: "home", col: 1, row: 1, icon: "router", t: false,
      v4: "192.168.1.1（外は 203.0.113.5 の一部のポート）", v6: "2001:db8:1005:2201::1",
      d: "家の LAN と光回線をつなぐルーター。IPv6 ではプレフィックスを受け取って LAN に配り、IPv4 では NAPT とトンネル（IPv4 over IPv6）をこなす。ひかり電話のホームゲートウェイがこの役をすることもある。",
      s: [RFC(7597, "MAP-E"), RFC(6092, "家庭用ルーターの IPv6 のセキュリティ"), YAMAHA],
      r: "家の出口。IPv6 はそのまま転送して FW で守り、IPv4 は NAPT してから IPv6 に包んで送る。",
      c: [
        {
          id: "rt-ipoe", l: "IPoE", ly: "L2",
          r: "ID とパスワードの認証なしに、回線からそのまま IPv6 で接続する。網終端装置を通らず、VNE のゲートウェイから外へ出る。",
          rel: ["nte", "vne-gw"],
          c: [
            { id: "rt-pppoe", l: "PPPoE", ly: "L2", v: "MTU 1492 以下", r: "切り替える前の方式。ISP の ID とパスワードで認証し、網終端装置まで PPP のセッションを張る。夜は混みやすかった。", rel: ["nte-congest"] },
            { id: "rt-onu", l: "ONU", full: "ONU（光回線終端装置）", t: false, ly: "L2", d: "家に置く光回線の終端装置。光の信号と Ethernet の信号を変換する。", s: [EAST], r: "ルーターの WAN 側はここにつなぐ。PPPoE でも IPoE でも同じ機器を使う。" },
            { id: "rt-hgw", l: "ホームゲートウェイ", t: false, ly: "L3", d: "ひかり電話を使うときに NTT 東西から借りるルーター。電話の機能に加え、IPv6 のプレフィックスを受け取って LAN に配る。", s: [V6PLUS, YAMAHA], r: "この家ではホームゲートウェイが /56 を受け取る役をし、ここで言う「ルーター」の役をする。" },
            { id: "rt-chap", l: "CHAP", ly: "L2", r: "PPPoE のときに ISP の認証で使ってきた方式の1つ。IPoE では回線そのもので契約者が分かるので要らない。" },
          ],
        },
        {
          id: "rt-pd", l: "プレフィックス委任", full: "プレフィックス委任（DHCPv6-PD）", ly: "L3", v: "2001:db8:1005:2200::/56",
          r: "WAN 側で NGN から /56 を受け取り、そこから LAN 用の /64 を切り出して配る。ひかり電話がない回線では、NGN が RA で /64 を直接配る。",
          rel: ["ngn-dhcp"],
          c: [
            { id: "rt-dhcpv6", l: "DHCPv6", ly: "L7", v: "UDP 546 → 547、宛先 ff02::1:2", r: "Solicit → Advertise → Request → Reply の4つで、IA_PD（プレフィックス）と DNS サーバーを受け取る。" },
            {
              id: "rt-sarr", l: "Solicit・Advertise・Request・Reply", t: false, ly: "L7",
              d: "DHCPv6 でアドレスやプレフィックスをもらう4つのメッセージ。サーバーを探し（Solicit）、候補を受け（Advertise）、申し込み（Request）、確定する（Reply）。DHCPv4 の DORA にあたる。",
              s: [RFC(8415, "DHCPv6"), RFC(9915, "DHCPv6（RFC 8415 の後継）")],
              r: "IA_PD を入れて申し込み、Reply で /56 と寿命が決まる。寿命の前に Renew で延ばす。",
            },
            { id: "rt-rs", l: "ルーター要請", full: "ルーター要請（WAN 側）", ly: "L3", r: "WAN をつないだ直後に NGN へ送り、RA をすぐ返してもらう。" },
            { id: "rt-wanlla", l: "リンクローカルアドレス", full: "リンクローカルアドレス（WAN 側）", ly: "L3", v: "fe80::2", r: "WAN 側にはグローバルなアドレスがなくてもよい。DHCPv6 や RA はこのアドレスでやり取りする。" },
            { id: "rt-plen", l: "プレフィックス長", ly: "L3", v: "/56 → /64 が 256 個", r: "/56 なら LAN を 256 個まで分けられる。先頭の …2200::/64 は MAP-E 用に、次の …2201::/64 を家の LAN に使う。" },
          ],
        },
        {
          id: "rt-ra", l: "ルーター広告", full: "ルーター広告（RA）", ly: "L3", ip: 6, v: "2001:db8:1005:2201::/64、M=0・O=1・A=1",
          r: "LAN に /64 のプレフィックスと、自分が出口であることを知らせる。フラグで、アドレスと DNS をどう手に入れるかも伝える。",
          rel: ["pc-slaac"],
          c: [
            { id: "rt-mflag", l: "M フラグ", t: false, ly: "L3", v: "0", d: "RA の Managed address configuration フラグ。1 ならアドレスを DHCPv6 で手に入れられることを知らせる。", s: [RFC(4861, "IPv6 の近隣探索")], r: "0 なので、PC はアドレスを DHCPv6 でもらわず SLAAC で作る。" },
            { id: "rt-oflag", l: "O フラグ", t: false, ly: "L3", v: "1", d: "RA の Other configuration フラグ。1 なら、アドレス以外の設定（DNS サーバーなど）を DHCPv6 で手に入れられることを知らせる。M が 1 なら O の意味はない。", s: [RFC(4861, "IPv6 の近隣探索")], r: "1 なので、PC はステートレス DHCPv6 で DNS サーバーを聞く。" },
            { id: "rt-aflag", l: "A フラグ", t: false, ly: "L3", v: "1", d: "RA のプレフィックス情報オプションに付く autonomous フラグ。1 なら、そのプレフィックスで SLAAC のアドレスを作ってよい。", s: [RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC")], r: "1 なので、PC は 2001:db8:1005:2201::/64 からアドレスを作る。" },
            { id: "hdr-ra", hdr: "ra" },
          ],
        },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "192.168.1.2〜100", r: "LAN の IPv4 は今までどおり。PC に 192.168.1.10 とデフォルトゲートウェイ、DNS サーバーを配る。", rel: ["pc-dhcp"] },
        {
          id: "rt-mape", l: "MAP-E", full: "MAP-E（ルーターは CE）", t: false, ly: "L3", ip: 4,
          d: "IPv4 のパケットを IPv6 に包んで運ぶ IPv4 over IPv6 の方式。家のルーター（CE）が、規則から自分の IPv4 アドレスとポートの範囲を計算して NAPT し、網の BR は状態を持たずに包みを外す。",
          s: [RFC(7597, "MAP-E"), WATCH],
          r: "v6プラスなどで使われる方式。IPv4 の通信も IPv6 の IPoE の上を通るので、網終端装置の混雑を避けられる。",
          rel: ["br", "rt-dslite"],
          c: [
            {
              id: "rt-maprule", l: "MAP ルール", t: false, ly: "L3", v: "IPv6 2001:db8:1000::/40 ⇔ IPv4 203.0.113.0/24、EA ビット 16",
              d: "MAP-E で、IPv6 のプレフィックスと IPv4 アドレス・ポートの範囲を対応させる規則。委任されたプレフィックスのうち EA ビットの部分から、IPv4 アドレスの下位と PSID が決まる。",
              s: [RFC(7597, "MAP-E")],
              r: "…1005:22… の EA ビット 0x0522 から、IPv4 の下位 8 ビット 0x05（203.0.113.5）と PSID 0x22 を求める。",
            },
            {
              id: "rt-psid", l: "ポートセット（PSID）", t: false, ly: "L4", v: "PSID 0x22 → 4640〜4655 など 15 組×16 個＝240 個",
              d: "1つの IPv4 アドレスを何軒かで分け合うとき、各家に割り当てるポート番号の組。PSID でどの組かを表す。",
              s: [RFC(7597, "MAP-E")],
              r: "203.0.113.5 はほかの家と共有で、この家が使えるのは PSID 0x22 のポートだけ。使い切ると IPv4 の新しい接続が作れない。",
            },
            {
              id: "rt-napt", l: "NAPT", ly: "L4", v: "192.168.1.10:50000 ⇔ 203.0.113.5:4640", r: "送信元を、共有の IPv4 アドレスと自分のポートセットの中の番号に書き換えて表に覚える。", rel: ["pc-private"],
              c: [
                { id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5（ほかの家と共有）", r: "PPPoE のときは1軒で1つ持てたが、MAP-E では何軒かで分け合い、ポートで区別する。" },
                { id: "rt-nattable", l: "変換表", t: false, ly: "L4", v: "192.168.1.10:50000 ⇔ 203.0.113.5:4640", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。", s: [RFC(3022, "NAPT")], r: "戻りの 203.0.113.5:4640 を見て PC に戻す。使える番号は PSID の 240 個だけ。" },
                { id: "rt-portfwd", l: "ポートフォワーディング", ly: "L4", r: "外から家のサーバーへ通すとき、MAP-E では自分のポートセットの番号しか使えない。80 番や 443 番は開けられない。" },
              ],
            },
            { id: "rt-encap", l: "カプセル化", ly: "L3", v: "外側 2001:db8:1005:2200:0:cb00:7105:22 → BR 2001:db8:ffff::1", r: "NAPT した IPv4 のパケットを丸ごと IPv6 ヘッダーで包む。外側の送信元は IPv4 アドレスと PSID を埋めた CE のアドレス。" },
            {
              id: "rt-mtu", l: "MTU", ly: "L3", v: "IPv4 の口 1460 バイト", r: "外側の IPv6 ヘッダー 40 バイトの分だけ小さい。TCP の MSS を 1420 に書き換えて、大きすぎるパケットを作らせない。", rel: ["pc-mss"],
              c: [{ id: "rt-mssclamp", l: "MSS クランプ", t: false, ly: "L4", v: "MSS 1460 → 1420", d: "ルーターが、通り抜ける TCP の SYN に書かれた MSS の値を、出口の MTU に収まる大きさまで書き換えること。PMTUD に頼らずに大きすぎるパケットを防ぐ。", s: [RFC(9293, "TCP"), RFC(7597, "MAP-E")], r: "PC は MTU 1500 から MSS 1460 を名乗るが、ルーターがトンネルの MTU 1460 に合わせて 1420 にする。" }],
            },
            { id: "rt-ipip", l: "IPIP", full: "IPIP（固定 IPv4 のトンネル）", t: false, ly: "L3", d: "IPv4 のパケットを IPv6 ヘッダーでそのまま包む単純なトンネル。日本の IPoE では、固定の IPv4 アドレスを1つ丸ごと使うプランで使われる。", s: [RFC(2473, "IPv6 のトンネル"), YAMAHA], r: "比べる相手。IPv4 アドレスを分け合わないので、ポートの制限がない。" },
          ],
        },
        {
          id: "rt-dslite", l: "DS-Lite", full: "DS-Lite（ルーターは B4）", t: false, ly: "L3", ip: 4,
          d: "もう1つの IPv4 over IPv6 の方式。家のルーター（B4）は NAPT せずに IPv4 を IPv6 で包んで網の AFTR まで運び、AFTR が大きな NAT でアドレスを共有させる。",
          s: [RFC(6333, "DS-Lite")],
          r: "比べる相手。MAP-E は家のルーターで NAPT し網は状態を持たない。DS-Lite は網の AFTR が変換表を持つ。",
          rel: ["br-aftr"],
        },
        {
          id: "rt-fw", l: "ステートフルインスペクション", full: "IPv6 のファイアウォール（ステートフルインスペクション）", ly: "L4", ip: 6,
          r: "IPv6 には NAPT がないので、外から PC のアドレスに直接届いてしまう。内から始めた通信の戻りだけを通し、外から始まる接続は捨てる。",
          c: [
            { id: "rt-nonat", l: "NATのないIPv6", t: false, ly: "L3", d: "IPv6 ではアドレスが十分あるので、ふつう NAPT をしない。送信元・宛先のアドレスとポートが端から端まで変わらない代わりに、外からの接続を止める役はファイアウォールが受け持つ。", s: [RFC(6092, "家庭用ルーターの IPv6 のセキュリティ")], r: "PC の一時アドレスがそのままサイトに見える。守りは NAPT の副作用ではなく、FW の規則で行う。" },
            { id: "rt-icmpv6", l: "ICMPv6", ly: "L3", r: "近隣探索や Packet Too Big などは止めてはいけない。家庭用ルーターの FW はこれらを通すように作る。" },
            { id: "rt-ptb", l: "Packet Too Big", ly: "L3", r: "IPv6 のルーターは大きすぎるパケットを分割せずに捨て、これを送り主に返す。FW で止めると大きいパケットだけが届かなくなる。" },
          ],
        },
        { id: "rt-defroute", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → MAP-E のトンネル", v6: "::/0 → NGN（RA の送り主）", r: "IPv6 は NGN の収容ルーターへ、IPv4 はトンネルの口へ送る。版ごとに出口が違う。" },
        { id: "rt-dnsfwd", l: "フォワーダー", full: "フォワーダー（DNS の中継）", ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1005:2201::1", r: "PC の問い合わせを受けて、VNE の DNS サーバーへ IPv6 で取り次ぐ。", rel: ["vdns"] },
        { id: "rt-hop", l: "ホップリミット", ly: "L3", v: "64 → 63", r: "IPv6 のパケットを転送するたびに1減らす。IPv4 の TTL にあたる。近隣探索のメッセージは 255 で送り、受け手は 255 のものだけ信じる。" },
      ],
    },

    /* ---------------- NGN ---------------- */
    {
      id: "ngnrt", l: "NGN", full: "NGN の収容ルーター（フレッツ網）", zone: "ngn", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "NTT 東日本・西日本の光回線（フレッツ 光）の網。利用者の回線を収容し、IPoE では VNE のゲートウェイルーターへ、PPPoE では ISP ごとの網終端装置へ通信を運ぶ。",
      s: [EAST, V6PLUS],
      r: "家の回線を収容する。IPoE の IPv6 は L3 のルーティングで VNE へ運び、PPPoE のセッションは網終端装置へ運ぶ。",
      c: [
        {
          id: "ngn-dhcp", l: "プレフィックスの配布", t: false, ly: "L3", v: "ひかり電話あり：DHCPv6-PD で /56、なし：RA で /64",
          d: "NGN が契約者の回線に IPv6 のプレフィックスを渡すやり方。ひかり電話の契約があればホームゲートウェイに DHCPv6-PD で /56 を、なければ RA で /64 を直接渡す。",
          s: [YAMAHA, V6PLUS],
          r: "この家はひかり電話ありなので /56 をもらう。プレフィックスは VNE のアドレスの中から、NGN が回線ごとに割り当てる。",
          rel: ["rt-pd"],
          c: [
            { id: "ngn-ra", l: "ルーター広告", full: "ルーター広告（NGN から）", ly: "L3", v: "M／O フラグで DHCPv6 を知らせる", r: "WAN 側にも RA が届き、ルーターは送り主を IPv6 のデフォルトゲートウェイにする。" },
            { id: "ngn-solnode", l: "マルチキャストアドレス", full: "マルチキャストアドレス（ff02::1:2）", t: false, d: "グループに入った機器だけが受け取るアドレス。IPv6 では ff00::/8 で、ff02:: で始まるものは同じリンクの中だけに届く。ff02::1:2 は DHCPv6 のサーバーとリレーの全部。", s: [RFC(8415, "DHCPv6"), RFC(4861, "IPv6 の近隣探索")], ly: "L3", v: "ff02::1:2（DHCP のサーバーとリレー全部）", r: "ルーターの Solicit は、リンクの DHCPv6 サーバー宛てのマルチキャストに送る。" },
          ],
        },
        { id: "ngn-closed", l: "閉域網", t: false, ly: "L3", d: "契約者と、つながっている事業者だけが使える閉じた網。NGN そのものはインターネットではなく、ISP や VNE の設備を通ってインターネットへ出る。", s: [EAST, V6PLUS], r: "家の IPv6 アドレスは VNE のもので、NGN はそれを回線に割り当てて VNE の設備まで運ぶ。" },
        { id: "ngn-hikari", l: "ひかり電話", t: false, ly: "L7", d: "NTT 東西の光回線で使う IP 電話。契約するとホームゲートウェイを置き、IPv6 のプレフィックスの受け取り方も変わる。", s: [YAMAHA], r: "契約があるので、ホームゲートウェイが DHCPv6-PD で /56 を受け取る。" },
        { id: "ngn-native", l: "IPoE の通り道", t: false, ly: "L3", d: "NGN の中を PPPoE のトンネルを使わず、L3 のルーティングだけでパケットを運び、VNE が置いたゲートウェイルーターへ渡す道。", s: [EAST, { label: "ソフトバンク「IPv6 IPoE」（ネイティブ方式の説明）", href: "https://www.softbank.jp/internet/hikari/ipv6-ipoe/" }], r: "IPv6 も、MAP-E で包んだ IPv4 も、この道で VNE へ行く。網終端装置は通らない。" },
      ],
    },
    {
      id: "nte", l: "網終端装置", full: "網終端装置（PPPoE、ISP ごと）", zone: "ngn", col: 1, row: 1, icon: "server-cog", t: false,
      d: "NGN で PPPoE のセッションを終わらせ、ISP の網へ渡す装置。BRAS とも呼ぶ。ISP ごとに置かれ、利用者が集中する時間帯に混雑しやすい。",
      s: [EAST],
      r: "切り替える前の PPPoE の道。IPoE にしたあとは、この装置を通らない。",
      c: [
        { id: "nte-session", l: "PPPoE", full: "PPPoE のセッション", ly: "L2", r: "家のルーターからここまで PPP を Ethernet に包んで運ぶ。ここで包みを外して ISP へ渡す。", rel: ["rt-pppoe"] },
        { id: "nte-congest", l: "輻輳", tc: ["ccna"], ly: "L2", r: "夜など利用者が増える時間に、網終端装置の処理が追いつかず待ちができる。IPoE ではここを通らないので混みにくい。" },
        { id: "nte-mtu", l: "MTU", full: "MTU（PPPoE）", ly: "L2", v: "1492 バイト以下", r: "PPPoE のヘッダー（8 バイト）の分だけ小さい。IPoE の IPv6 は 1500 のまま。", rel: ["rt-pppoe"] },
        { id: "nte-isp", l: "ISP", ly: "L3", r: "PPPoE では ISP ごとに網終端装置があり、ISP が増強しないと混雑が続いた。IPoE では ISP は VNE の網を使う。" },
        { id: "nte-be", l: "ベストエフォート", ly: "L2", r: "どちらの方式も速さの保証はない。違うのは、混みやすい装置を通るかどうか。" },
      ],
    },

    /* ---------------- VNE ---------------- */
    {
      id: "vnert", l: "VNEゲートウェイ", full: "VNE のゲートウェイルーター", zone: "vne", col: 0, row: 1, icon: "router", t: false,
      d: "IPoE で NGN と接続する事業者（VNE）が置くルーター。NGN から来た IPv6 の通信を受け取り、インターネットへ送る。",
      s: [EAST, V6PLUS],
      r: "IPoE の IPv6 の出口。宛先がサイトなら IX へ、MAP-E の BR 宛てなら BR へ送る。",
      c: [
        { id: "vne-gw", l: "VNE", full: "VNE（Virtual Network Enabler）", t: false, ly: "L3", d: "NTT 東西の NGN と IPoE で接続し、ISP に代わって IPv6 の接続（と IPv4 over IPv6）を提供する事業者。仮想通信事業者ともいう。", s: [EAST, V6PLUS], r: "家が契約するのは ISP だが、IPv6 の道はこの VNE が受け持つ（例：JPNE の v6プラス）。" },
        { id: "vne-v6plus", l: "v6プラス", t: false, ly: "L3", d: "JPNE が ISP 向けに提供する、IPv6 IPoE の環境で IPv4 も使えるようにするサービス。IPv4 は MAP-E で運ぶ。2013年4月に提供を始めた。", s: [V6PLUS, WATCH], r: "このシナリオの IPv4 over IPv6 の例。ISP が JPNE を VNE として使うと、家のルーターに MAP-E の設定が入る。" },
        { id: "vne-addr", l: "VNE のアドレス", t: false, ly: "L3", v: "2001:db8:1000::/40（例）", d: "VNE が持つ IPv6 アドレスの範囲。NGN はこの中から回線ごとにプレフィックスを割り当てる。", s: [V6PLUS], r: "家の /56 もこの範囲から。だから IPv6 の戻りは VNE の網を通って家に帰る。" },
        { id: "vne-bgp", l: "BGP", ly: "L3", r: "VNE は自分の AS として IPv6 のプレフィックス 2001:db8:1000::/40 などを広告し、IX でほかの網と経路を交換する。" },
      ],
    },
    {
      id: "br", l: "BR", full: "BR（MAP-E の境界ルーター）", zone: "vne", col: 1, row: 1, icon: "arrows-exchange", t: false,
      v4: "203.0.113.0/24 を受け持つ", v6: "2001:db8:ffff::1",
      d: "MAP-E で網の側に置くルーター。CE から来た IPv6 の包みを外して IPv4 のインターネットへ送り、戻りは宛先の IPv4 アドレスとポートから CE の IPv6 アドレスを計算して包む。",
      s: [RFC(7597, "MAP-E")],
      r: "IPv4 の道の網側の端。家ごとの表を持たないので、たくさんの家を少ない装置で受け持てる。",
      c: [
        { id: "br-decap", l: "トンネル", full: "トンネル（IPv4 over IPv6）", t: false, d: "パケットを別のパケットの中に包んで運ぶ仮想の通り道。MAP-E では IPv4 のパケットを IPv6 ヘッダーで包み、トンネルの両端（CE と BR）の間は外側の IPv6 アドレスだけで運ぶ。", s: [RFC(2473, "IPv6 のトンネル"), RFC(7597, "MAP-E")], ly: "L3", r: "外側の IPv6 ヘッダーを外し、中の IPv4 パケットをそのまま IPv4 のインターネットへ送る。" },
        { id: "br-frag", l: "フラグメント", ly: "L3", r: "IPv4 のサーバーが 1500 バイトで送ると、包むと 1540 で IPv6 の MTU を超える。分割か ICMP で知らせる手間を避けるため、家のルーターの MSS クランプで最初から小さくさせる。" },
        {
          id: "br-stateless", l: "状態を持たない変換", t: false, ly: "L3",
          d: "通信ごとの表を持たず、決まった規則だけで行き先を決めること。MAP-E の BR は、宛先の IPv4 アドレスとポート番号から、MAP ルールで CE の IPv6 アドレスを求める。",
          s: [RFC(7597, "MAP-E")],
          r: "戻りの宛先 203.0.113.5:4640 から PSID 0x22 を求め、2001:db8:1005:2200:0:cb00:7105:22 へ包んで送る。",
        },
        { id: "br-aftr", l: "AFTR", full: "AFTR（DS-Lite の網側）", t: false, ly: "L3", d: "DS-Lite で網の側に置く装置。B4 から IPv6 で包まれて届いた IPv4 を取り出し、大きな NAT（NAT44）で共有のグローバル IPv4 アドレスに変換する。", s: [RFC(6333, "DS-Lite")], r: "比べる相手。DS-Lite ならここが変換表を持ち、家のルーターは NAPT しない。",
          c: [{ id: "br-cgn", l: "CGN", full: "CGN（網の中の大きな NAT）", t: false, ly: "L4", d: "通信事業者が網の中に置く大きな NAT。多くの契約者で少ないグローバル IPv4 アドレスを分け合わせる。", s: [RFC(6333, "DS-Lite")], r: "DS-Lite の AFTR はこの働きをする。MAP-E では NAPT を家のルーターに分けて持たせるので、網に CGN は要らない。" }],
        },
      ],
    },
    {
      id: "vdns", l: "DNS", full: "VNE の DNS サーバー（フルサービスリゾルバー）", zone: "vne", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v6: "2001:db8:53::53",
      r: "DHCPv6 で教わる DNS サーバー。家のルーターから IPv6 で問い合わせを受け、ルートから順にたどって答えを探す。",
      c: [
        { id: "vdns-rec", l: "再帰問い合わせ", ly: "L7", r: "家のルーターから「www.example.jp の AAAA と A をください」と丸ごと頼まれる。" },
        { id: "vdns-cache", l: "DNS キャッシュ", ly: "L7", r: "答えを TTL の間覚えておき、同じ名前はすぐ返す。" },
        { id: "vdns-dnssec", l: "DNSSEC", ly: "L7", r: "答えの署名を確かめる。A と AAAA の答えはそれぞれ別に署名されている。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "VNE とデータセンターの AS を IX でつなぐ。IPv4 の経路と IPv6 の経路は別々に広告する。",
      c: [
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "大手町の IX で、VNE とデータセンターの網がつながる。" },
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "VNE もデータセンターもそれぞれ1つの AS。" },
        { id: "core-hop", l: "ホップ", t: false, ly: "L3", d: "パケットがルーターを1台通ること。経路の長さを通るルーターの台数で数える。", s: [RFC(791, "IPv4")], r: "1ホップごとに TTL（IPv6 はホップリミット）が1減る。トンネルの中では外側の値だけが減る。" },
        { id: "core-pmtud", l: "PMTUD", ly: "L3", r: "経路の途中で通せる大きさを、ICMP の Fragmentation Needed や Packet Too Big で知る。途中の FW がこれを捨てると大きいパケットだけ落ちる。" },
        { id: "core-route", l: "IPv6の経路", t: false, ly: "L3", v: "2001:db8:80::/48", d: "IPv6 のプレフィックスへの経路。BGP では IPv4 の経路とは別に広告するので、片方だけ消えることもある。", s: [RFC(4271, "BGP-4")], r: "データセンターは IPv4 の 192.0.2.0/24 と IPv6 の 2001:db8:80::/48 の両方を広告する。" },
        { id: "core-tracert", l: "traceroute", ly: "L3", r: "道の途中のルーターを順に調べる。traceroute -6 と -4 で比べれば、どちらの版のどこで止まるかが分かる。" },
      ],
    },
    {
      id: "auth", l: "権威DNS", full: "権威 DNS サーバー（example.jp）", zone: "net", col: 0, row: 0, icon: "address-book", t: "権威 DNS サーバー",
      r: "www.example.jp の A と AAAA の両方を持ち、正式な答えを返す。",
      c: [
        { id: "auth-a", l: "A レコード", full: "A レコード（www）", ly: "L7", v: "www.example.jp. IN A 192.0.2.80", r: "IPv4 のアドレス。" },
        { id: "auth-aaaa", l: "AAAA レコード", full: "AAAA レコード（www）", ly: "L7", v: "www.example.jp. IN AAAA 2001:db8:80::80", r: "IPv6 のアドレス。これがあるので PC は IPv6 を先に試す。" },
        { id: "auth-zone", l: "ゾーンファイル", t: false, ly: "L7", d: "権威 DNS サーバーが受け持つドメインのレコードを書き並べたもの。", s: [{ label: "RFC 1035（DNS の仕組み）", href: "https://www.rfc-editor.org/rfc/rfc1035" }], r: "www の A と AAAA を並べて書く。片方だけ直し忘れると、版によって行き先が違ってしまう。" },
        { id: "auth-ttl", l: "TTL（DNS）", t: false, ly: "L7", v: "300秒", d: "リソースレコードをキャッシュしてよい時間（秒）。権威サーバーが答えに付ける。", s: [RFC(1034, "DNS の考え方")], r: "A と AAAA にそれぞれ付く。IPv6 をやめるときは、先に TTL を短くしてから AAAA を消す。" },
      ],
    },

    /* ---------------- データセンター ---------------- */
    {
      id: "fw", l: "FW", full: "データセンターのファイアウォール", zone: "dc", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "サイトの入口。IPv4 と IPv6 の両方に同じ方針の規則を書き、TCP 443 番だけを通す。",
      c: [
        { id: "fw-stateful", l: "ステートフルインスペクション", full: "ステートフルインスペクション（データセンター）", ly: "L4", r: "IPv4 と IPv6 の接続を別々に覚え、戻りを通す。" },
        { id: "fw-icmpv6", l: "ICMPv6の許可", t: false, ly: "L3", v: "Packet Too Big（タイプ 2）など", d: "ファイアウォールで、IPv6 が動くのに必要な ICMPv6（Packet Too Big・近隣探索など）を捨てずに通すこと。IPv4 の ICMP の感覚で全部止めると、IPv6 だけ不調になる。", s: [RFC(4890, "ICMPv6 のフィルタリング")], r: "IPv6 の規則を足すとき、ICMPv6 の必要なものも一緒に許可する。" },
        { id: "fw-deny", l: "暗黙の拒否", t: false, ly: "L4", d: "どのルールにも当てはまらない通信をすべて捨てる、最後の決まり。", s: [{ label: "Cisco「Configure Commonly Used IP ACLs」", href: "https://www.cisco.com/c/en/us/support/docs/ip/access-lists/26448-ACLsamples.html" }], r: "IPv6 の許可ルールを書き忘れると、IPv6 の通信はここで全部落ちる。" },
        { id: "fw-filter", l: "パケットフィルタリング", ly: "L4", v4: "許可：宛先 192.0.2.80 の TCP 443", v6: "許可：宛先 2001:db8:80::80 の TCP 443", r: "IPv6 の規則を書き忘れると、IPv6 だけ止まる。Happy Eyeballs があると IPv4 に逃げるので気づきにくい。" },
      ],
    },
    {
      id: "web", l: "Web", full: "Web サーバー（www.example.jp、デュアルスタック）", zone: "dc", col: 1, row: 1, icon: "server", t: false,
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      d: "HTTP の要求を受けて、ページを返すサーバー。この例では IPv4 と IPv6 の両方のアドレスを持ち、DNS にも A と AAAA を登録している。",
      s: [RFC(9110, "HTTP の意味")],
      r: "どちらの版で来てもページを返す。相手の見え方が版によって違う。",
      c: [
        { id: "web-ds", l: "デュアルスタック", full: "デュアルスタック（サーバー側）", ly: "L3", r: "同じサービスを IPv4 と IPv6 の両方で待ち受ける。片方だけ壊れることもあるので、両方を監視する。" },
        { id: "web-cert", l: "サーバ証明書", ly: "TLS", v: "SAN：www.example.jp", r: "名前で確かめるので、どちらの版で来ても同じ証明書でよい。" },
        { id: "web-listen", l: "待ち受け", full: "待ち受け（IPv4 と IPv6 の両方）", t: false, ly: "L4", v: "0.0.0.0:443 と [::]:443", d: "サーバーのプログラムが、決めたアドレスとポートで接続を受け付けられる状態にしておくこと。IPv4 と IPv6 はそれぞれ待ち受けを用意する。", s: [RFC(9293, "TCP")], r: "IPv6 の待ち受けを忘れると、AAAA があっても IPv6 では接続を断られる（RST）。" },
        { id: "web-status", l: "ステータスコード", ly: "L7", v: "200 OK", r: "どちらの版で来ても同じ中身を返す。" },
        {
          id: "web-log", l: "送信元の記録", t: false, ly: "L3", v4: "203.0.113.5:4640", v6: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05",
          d: "サーバーが受け取ったパケットの送信元アドレスを記録すること。アドレスを分け合う相手からの通信では、ポート番号と正確な時刻も残すよう勧められている。",
          s: [RFC(6302, "サーバーのログの推奨")],
          r: "IPv4 では何軒かで共有の 203.0.113.5 なのでポートと時刻も要る。IPv6 では PC の一時アドレスがそのまま見えるが、日ごとに変わる。",
        },
      ],
    },
  ],

  links: [
    ["pc", "rt"], ["rt", "ngnrt"], ["ngnrt", "nte"], ["nte", "core"], ["ngnrt", "vnert"],
    ["vnert", "vdns"], ["vnert", "br"], ["vnert", "core"], ["br", "core"], ["core", "auth"], ["core", "fw"], ["fw", "web"],
  ],

  /* 手順の再生。ip: 6 は IPv6 の道（IPoE のまま）、ip: 4 は IPv4 の道（MAP-E）。ip のないものは両方に共通 */
  steps: [
    /* 0 */ { t: "ルーターの WAN 側を光回線（ONU）につなぐ。IPoE では ID とパスワードの認証はない。ルーターが RS を送り、NGN から RA が届く。M／O フラグを見て DHCPv6 を使うと分かる。", path: ["rt", "ngnrt", "rt"], on: ["rt-ipoe", "ngnrt", "ngn-ra", "rt-chap", "rt-onu", "rt-hgw", "rt-rs", "rt-wanlla", "ngn-closed", "ngn-hikari"] },
    /* 1 */ { t: "ひかり電話のある回線なので、DHCPv6-PD でプレフィックスを求める。Solicit → Advertise → Request → Reply で /56 の 2001:db8:1005:2200::/56 と DNS サーバー 2001:db8:53::53 を受け取る。", path: ["rt", "ngnrt", "rt"], pk: [
      { seg: ["rt", "ngnrt"], dmac: "33:33:00:01:00:02", smac: "00:00:5E:00:53:02", sip: "fe80::2", dip: "ff02::1:2", sport: "546", dport: "547", "メッセージ": "Solicit（IA_PD を求める）", note: "まだグローバルなアドレスがないので、リンクローカルアドレスから DHCPv6 のサーバー宛てのマルチキャストへ送る。宛先 MAC は 33:33 ＋ IPv6 の下位 32 ビット。" },
      { seg: ["ngnrt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: "fe80::ff", dip: "fe80::2", sport: "547", dport: "546", "メッセージ": "Reply（IA_PD 2001:db8:1005:2200::/56、DNS 2001:db8:53::53）", note: "Advertise と Request を経て、最後の Reply で /56 が決まる。" },
    ], on: ["rt-pd", "rt-dhcpv6", "rt-plen", "ngn-dhcp", "ngn-solnode", "rt-sarr"] },
    /* 2 */ { t: "ルーターが MAP ルールを受け取り、/56 の EA ビット 0x0522 から IPv4 アドレス 203.0.113.5 と PSID 0x22 を計算する。CE の IPv6 アドレスを作り、BR へのトンネルを使えるようにする。", path: ["rt"], on: ["rt-mape", "rt-maprule", "rt-psid", "rt-encap", "pc-exhaust", "rt-global", "vne-v6plus", "vne-addr"] },
    /* 3 */ { t: "比べる例。切り替える前は PPPoE で、ISP の網終端装置まで PPP のセッションを張っていた。夜は利用者が集中して網終端装置が混み、遅くなりやすかった。IPoE はここを通らない。", path: ["rt", "ngnrt", "nte", "core"], on: ["rt-pppoe", "nte", "nte-session", "nte-congest", "nte-be", "ngn-native", "nte-mtu", "nte-isp", "pc-mtu"] },
    /* 4 */ { ip: 6, t: "PC を LAN につなぐ。RS を送ると、ルーターが RA で 2001:db8:1005:2201::/64 と M=0・O=1・A=1 を知らせる。", path: ["pc", "rt", "pc"], pk: [
      { seg: ["pc", "rt"], dmac: "33:33:00:00:00:02", smac: "00:00:5E:00:53:0A", sip: "fe80::10", dip: "ff02::2", ttl: "255", "ICMPv6 タイプ": "133（RS）", note: "全ルーター宛てのマルチキャスト。近隣探索のメッセージはホップリミット 255 で送る。" },
      { seg: ["rt", "pc"], dmac: "33:33:00:00:00:01", smac: "00:00:5E:00:53:01", sip: "fe80::1", dip: "ff02::1", ttl: "255", "ICMPv6 タイプ": "134（RA）", "フラグ": "M=0・O=1", "プレフィックス": "2001:db8:1005:2201::/64（A=1）", note: "受け手は 255 のままのものだけ信じる。ルーターを越えてきた偽の RA を捨てるため。" },
    ], on: ["pc-slaac", "pc-rs", "pc-lla", "rt-ra", "rt-mflag", "rt-oflag", "rt-aflag", "rt-hop", "pc-icmpv6"] },
    /* 5 */ { ip: 6, t: "PC がアドレスを作る。ネットワークごとに変わらない安定したアドレスと、外へつなぐのに使う一時アドレスの2つ。使う前に DAD で重なりがないか確かめる。", path: ["pc"], on: ["pc-ifid", "pc-stable", "pc-temp", "pc-dad", "pc-ip6", "pc-gua", "pc-eui", "pc-life"] },
    /* 6 */ { ip: 6, t: "O=1 なので、ステートレス DHCPv6 で DNS サーバーを聞く。ルーターが自分 2001:db8:1005:2201::1 を DNS サーバーとして教える。デフォルトゲートウェイは RA の送り主 fe80::1。", path: ["pc", "rt", "pc"], on: ["pc-dhcpv6", "pc-rdnss", "pc-gw", "rt-dnsfwd", "pc-dnsaddr"] },
    /* 7 */ { ip: 4, t: "IPv4 は今までどおり DHCP で 192.168.1.10・デフォルトゲートウェイ 192.168.1.1・DNS サーバー 192.168.1.1 をもらう。PC は両方のアドレスを持つデュアルスタックになる。", path: ["pc", "rt", "pc"], on: ["pc-dhcp", "pc-private", "pc-gw", "rt-dhcpd", "pc-ds", "pc-mask"] },
    /* 8 */ { t: "ブラウザに https://www.example.jp/ と入れる。スタブリゾルバーが AAAA を先に、すぐ続けて A を問い合わせる。ルーターは VNE の DNS サーバーへ IPv6 で取り次ぐ。", path: ["pc", "rt", "ngnrt", "vnert", "vdns"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05"], dip: ["192.168.1.1", "2001:db8:1005:2201::1"], ttl: "64", sport: "50002", dport: "53", "問い合わせ": "www.example.jp AAAA、続けて A" },
      { seg: ["rt", "ngnrt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1005:2201::1", dip: "2001:db8:53::53", ttl: "64", sport: "40002", dport: "53", "問い合わせ": "www.example.jp AAAA、続けて A", note: "ルーターがフォワーダーとして問い合わせ直す。IPv4 で聞かれても、外へは IPv6 で聞く。" },
      { seg: ["vnert", "vdns"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:24", sip: "2001:db8:1005:2201::1", dip: "2001:db8:53::53", ttl: "62", sport: "40002", dport: "53", note: "NGN と VNE のルーターで、ホップリミットが2減る。" },
    ], on: ["pc-stub", "pc-he", "rt-dnsfwd", "vdns", "vdns-rec", "pc-fqdn", "pc-udp"] },
    /* 9 */ { t: "DNS サーバーはルートから順にたどり、example.jp の権威 DNS サーバーから AAAA 2001:db8:80::80 と A 192.0.2.80 を得て、キャッシュする。", path: ["vdns", "vnert", "core", "auth", "core", "vnert", "vdns"], on: ["vdns-rec", "vdns-cache", "auth-a", "auth-aaaa", "auth-zone", "auth-ttl", "vdns-dnssec"] },
    /* 10 */ { t: "答えがルーターを通って PC に返る。A が先に届いても 50ms は AAAA を待つ。両方そろうと、既定のアドレス選択で IPv6 を前に並べる。", path: ["vdns", "vnert", "ngnrt", "rt", "pc"], on: ["pc-aaaa", "pc-arec", "pc-dnscache", "pc-resdelay", "pc-select"] },
    /* 11 */ { ip: 6, t: "ルーター fe80::1 の MAC を、要請ノードマルチキャストへの近隣要請（NS）で尋ね、近隣広告（NA）で受け取って近隣キャッシュに覚える。", path: ["pc", "rt", "pc"], on: ["pc-nd", "pc-nsna", "pc-snm", "pc-ncache", "rt-icmpv6", "pc-frame"] },
    /* 12 */ { ip: 4, t: "ルーター 192.168.1.1 の MAC を ARP で尋ねて覚える。", path: ["pc", "rt", "pc"], on: ["pc-arp", "pc-gw", "pc-bcast", "pc-arpcache"] },
    /* 13 */ { ip: 6, t: "Happy Eyeballs がまず IPv6 で SYN を送る。送信元は一時アドレス。ルーターは NAPT をせず、ホップリミットを1減らして状態表に記録し、NGN の IPoE の道で VNE へ送る。", path: ["pc", "rt", "ngnrt", "vnert", "core"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05", dip: "2001:db8:80::80", ttl: "64", sport: "50001", dport: "443" },
      { seg: ["rt", "ngnrt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05", dip: "2001:db8:80::80", ttl: "63", sport: "50001", dport: "443", note: "NAPT がないので、アドレスもポートもそのまま。変わるのは MAC とホップリミットだけ。FW は行きの通信を状態表に書く。" },
      { seg: ["ngnrt", "vnert"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05", dip: "2001:db8:80::80", ttl: "62", sport: "50001", dport: "443", note: "網終端装置を通らず、L3 のルーティングだけで VNE のゲートウェイへ。" },
      { seg: ["vnert", "core"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:22", sip: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05", dip: "2001:db8:80::80", ttl: "61", sport: "50001", dport: "443" },
    ], on: ["pc-he", "pc-cad", "pc-3way", "pc-port", "rt-fw", "rt-nonat", "ngn-native", "vne-gw", "pc-prefix", "pc-syn", "rt-defroute", "pc-ip6hdr"] },
    /* 14 */ { ip: 4, t: "IPv4 の道（IPv6 が 250ms 以内に返らなかったときや、A しかないサイトのとき）。ルーターが NAPT で送信元を 203.0.113.5:4640 にし、IPv6 で包んで BR へ。BR が包みを外して IPv4 のインターネットへ送る。", path: ["pc", "rt", "ngnrt", "vnert", "br", "core"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "ngnrt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "外側の送信元IP": "2001:db8:1005:2200:0:cb00:7105:22", "外側の宛先IP": "2001:db8:ffff::1", "外側の次ヘッダー": "4（IPv4）", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "4640", dport: "443", note: "NAPT で送信元が共有アドレスと自分のポートセットの番号に変わり、外側に IPv6 ヘッダーが付く。中の TTL も1減る。" },
      { seg: ["vnert", "br"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:23", "外側の送信元IP": "2001:db8:1005:2200:0:cb00:7105:22", "外側の宛先IP": "2001:db8:ffff::1", "外側の次ヘッダー": "4（IPv4）", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "4640", dport: "443", note: "NGN と VNE のルーターは外側の IPv6 だけを見て運ぶ。中の IPv4 には触れない。" },
      { seg: ["br", "core"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:25", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "62", sport: "4640", dport: "443", note: "BR が外側の IPv6 ヘッダーを外した。ここからはふつうの IPv4 パケット。" },
    ], on: ["pc-cad", "rt-mape", "rt-napt", "rt-psid", "rt-encap", "rt-mtu", "pc-mss", "br", "br-decap", "rt-nattable", "rt-mssclamp", "rt-defroute", "pc-ttl", "br-frag", "pc-pkt", "pc-ip4hdr", "pc-tcphdr", "rt-ptb", "core-pmtud"] },
    /* 15 */ { t: "IX を通り、BGP で選んだ経路で東京のデータセンターへ。ファイアウォールが、その版の宛先の TCP 443 番の許可に合うのを確かめて Web サーバーへ通す。", path: ["core", "fw", "web"], on: ["core-ix", "core-route", "vne-bgp", "fw-filter", "web-ds", "core-as", "core-hop", "fw-stateful", "fw-deny", "fw-icmpv6", "web-listen"] },
    /* 16 */ { ip: 6, t: "SYN/ACK が IPv6 で返る。ルーターの FW は状態表に合うので通す。250ms より前に返ったので IPv4 の SYN は送らずに済み、IPv6 の接続を使う。", path: ["web", "fw", "core", "vnert", "ngnrt", "rt", "pc"], pk: [
      { seg: ["core", "vnert"], sip: "2001:db8:80::80", dip: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05", ttl: "57", sport: "443", dport: "50001", note: "途中のルーターの数だけホップリミットが減っている。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "2001:db8:80::80", dip: "2001:db8:1005:2201:8c2f:1a7e:93d4:6b05", ttl: "54", sport: "443", dport: "50001", note: "行きの記録に合う戻りなので FW が通す。宛先は書き換えなしで PC の一時アドレス。" },
    ], on: ["pc-3way", "pc-he", "pc-cad", "rt-fw", "pc-ncache", "pc-ack", "pc-nud"] },
    /* 17 */ { ip: 4, t: "IPv4 の SYN/ACK は 203.0.113.5:4640 宛て。BR は表を持たず、アドレスとポートから PSID 0x22 を求めて CE の IPv6 アドレスへ包む。ルーターが包みを外し、NAPT の表で 192.168.1.10:50000 に戻す。", path: ["web", "fw", "core", "br", "vnert", "ngnrt", "rt", "pc"], pk: [
      { seg: ["core", "br"], sip: "192.0.2.80", dip: "203.0.113.5", ttl: "56", sport: "443", dport: "4640", note: "途中のルーターの数だけ TTL が減っている。" },
      { seg: ["br", "vnert"], "外側の送信元IP": "2001:db8:ffff::1", "外側の宛先IP": "2001:db8:1005:2200:0:cb00:7105:22", "外側の次ヘッダー": "4（IPv4）", sip: "192.0.2.80", dip: "203.0.113.5", ttl: "55", sport: "443", dport: "4640", note: "BR が MAP ルールで宛先の CE を計算して包んだ。家ごとの表は持たない。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "192.0.2.80", dip: "192.168.1.10", ttl: "54", sport: "443", dport: "50000", note: "ルーターが包みを外し、NAPT の表を見て宛先を PC のアドレスとポートに戻した。" },
    ], on: ["br-stateless", "rt-napt", "rt-encap", "pc-3way"] },
    /* 18 */ { t: "TLS 1.3 のハンドシェイクと、暗号化した GET・200 OK。証明書は名前 www.example.jp で確かめるので、どちらの版でも同じ。", path: ["pc", "rt", "ngnrt", "vnert", "core", "fw", "web"], on: ["pc-tls", "web-cert", "pc-tcp", "pc-https", "pc-sni", "web-status"] },
    /* 19 */ { ip: 6, t: "インターネットの誰かが PC の IPv6 アドレスへ直接つなごうとする。NAPT はないので家まで届くが、ルーターの FW は内から始めた通信ではないので捨てる。", path: ["core", "vnert", "ngnrt", "rt"], on: ["rt-fw", "rt-nonat", "rt-icmpv6"] },
    /* 20 */ { ip: 6, t: "サイトの記録に残るのは PC の一時アドレス。1日たつと新しい一時アドレスを作って以後の接続に使い、古いものは2日で使えなくなる。", path: ["web"], on: ["web-log", "pc-temp", "pc-life"] },
    /* 21 */ { ip: 4, t: "サイトの記録に残るのは共有の 203.0.113.5 とポート 4640。同じアドレスを何軒かで使うので、だれの通信かはポートと正確な時刻で見分ける。", path: ["web"], on: ["web-log", "rt-psid", "pc-exhaust", "rt-portfwd", "rt-global"] },
    /* 22 */ { t: "比べる例。DS-Lite の回線なら、ルーター（B4）は NAPT せずに IPv4 を包んで AFTR へ送り、AFTR の CGN がアドレスとポートを変換する。変換表を持つのが家か網かが違う。", path: ["rt", "ngnrt", "vnert", "br", "core"], on: ["rt-dslite", "br-aftr", "br-cgn", "rt-mape", "rt-ipip"] },
  ],
  faults: [
    {
      id: "no-prefix", l: "IPv6 のプレフィックスがもらえない（IPoE が開通していない）",
      after: 1,
      at: "ngnrt",
      steps: [
        { t: "ルーターが DHCPv6 の Solicit を送るが、Advertise が返らない。ISP で IPoE（VNE）の申し込みが済んでいない、またはひかり電話がなく NGN は RA の /64 しか配らないのに、ルーターを DHCPv6-PD の設定にしている。", path: ["rt", "ngnrt"], on: ["rt-pd", "rt-dhcpv6", "ngn-dhcp"] },
        { t: "/56 がないので LAN に配るプレフィックスがなく、MAP ルールから IPv4 アドレスとポートも計算できない。IPv6 も IPv4 もインターネットへ出られない。", path: ["rt"], on: ["rt-mape", "rt-maprule", "rt-ra"] },
        { t: "PC はリンクローカルアドレスと 192.168.1.10 しか持たない。LAN の中は通じるのに、ブラウザは「インターネットに接続されていません」と出し、OS の表示も「インターネットなし」になる。", path: ["pc"], on: ["pc-lla", "pc-private"] },
      ],
      check: "ルーターの状態画面で、IPv6 プレフィックスと MAP-E（IPv4 over IPv6）の状態を見る。未取得なら ISP に IPoE の開通を確かめ、ひかり電話の有無に合わせて RA と DHCPv6-PD の設定を選び直す。",
    },
    {
      id: "v6-broken", l: "IPv6 の道だけ壊れている（Happy Eyeballs で IPv4 に逃げる）",
      after: 13,
      at: "core",
      steps: [
        { t: "データセンターの IPv6 の経路 2001:db8:80::/48 が BGP から消えていた。IPv6 の SYN は途中で捨てられ、SYN/ACK が返らない。", path: ["pc", "rt", "ngnrt", "vnert", "core"], on: ["pc-he", "core-route", "pc-3way", "core-tracert"] },
        { t: "250ms 待っても返事がないので、Happy Eyeballs が IPv4 の SYN を送る。MAP-E で BR を通り、IPv4 の経路は生きているので SYN/ACK が返る。", path: ["pc", "rt", "ngnrt", "vnert", "br", "core", "fw", "web"], on: ["pc-cad", "rt-mape", "br-decap", "fw-filter"] },
        { t: "ブラウザはふつうにページを出す。違いは最初の接続が 250ms ほど遅いことだけで、利用者は気づかない。Happy Eyeballs を持たない古いアプリは IPv6 で数十秒待ってからやっと失敗する。", path: ["pc"], on: ["pc-he", "web-ds"] },
      ],
      check: "curl -6 -v https://www.example.jp/ と curl -4 -v で比べ、片方だけ失敗するか見る。traceroute -6 2001:db8:80::80 でどこで止まるかを調べ、サイト側は IPv4 と IPv6 を別々に監視する。",
    },
    {
      id: "port-exhaust", l: "MAP-E のポートを使い切り、IPv4 の新しい接続だけできない",
      after: 14,
      at: "rt",
      steps: [
        { t: "家の中のゲーム機や多数のタブ・アプリが IPv4 の接続を作り続け、PSID 0x22 の 240 個のポートがすべて NAPT の表に使われている。ルーターは新しい IPv4 の接続に番号を付けられず、SYN を捨てる。", path: ["pc", "rt"], on: ["rt-psid", "rt-napt", "pc-exhaust"] },
        { t: "IPv6 は NAPT もポートの制限もないので影響を受けない。AAAA を持つ www.example.jp は Happy Eyeballs で IPv6 につながり、ふつうに開ける。", path: ["pc", "rt", "ngnrt", "vnert", "core", "fw", "web"], on: ["pc-he", "rt-nonat", "pc-ip6"] },
        { t: "A しかないサイトや IPv4 だけのゲームは「接続がタイムアウトしました」などで開けない。古い接続が表から消えると、また開けるようになる。", path: ["pc"], on: ["pc-tcp", "pc-arec"] },
      ],
      check: "IPv6 のサイトは開けて IPv4 のサイトだけ失敗するなら、ルーターの MAP-E のセッション数（ポートの使用数）を見る。接続を大量に作る機器を探すか、固定 IPv4 のプランや別の方式を検討する。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。IPv6 のマルチキャストでは 33:33 ＋ 宛先 IPv6 アドレスの下位 32 ビット。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。ここでは PC の 00:00:5E:00:53:0A。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。MAP-E の区間は外側が IPv6 なので 0x86DD。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ。MAP-E の口では 1460 以下。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17、ICMP は 1。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは共有の 203.0.113.5）。"], ["宛先IPアドレス", 32, "192.0.2.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6"), RFC(2473, "IPv6 のトンネル")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。MAP-E の外側では 4（中身が IPv4）。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。近隣探索は 255。"],
        ["送信元IPアドレス", 128, "PC の一時アドレス 2001:db8:1005:2201:8c2f:1a7e:93d4:6b05。MAP-E の外側では CE の 2001:db8:1005:2200:0:cb00:7105:22。"],
        ["宛先IPアドレス", 128, "2001:db8:80::80。MAP-E の外側では BR の 2001:db8:ffff::1。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "IPv6 は 50001 のまま。IPv4 は 50000 が NAPT で 4640（PSID 0x22 の範囲）に。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。NAPT でアドレスやポートが変わると計算し直す。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "DNS は OS が選んだ番号。DHCPv6 のクライアントは 546。"], ["宛先ポート", 16, "DNS は 53、DHCPv6 のサーバーは 547。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。IPv6 では省略できない。"],
      ],
    },
    ra: {
      title: "ルーター広告（RA）の ICMPv6 メッセージ", src: [RFC(4861, "IPv6 の近隣探索")],
      fields: [
        ["タイプ", 8, "134（RA）。RS は 133、NS は 135、NA は 136。"], ["コード", 8, "0。"],
        ["チェックサム", 16, "ICMPv6 の誤りを見つける値。"], ["Cur Hop Limit", 8, "ホストが送るパケットに使ってほしいホップリミット（0 なら指定なし）。"],
        ["M", 1, "Managed address configuration。1 ならアドレスを DHCPv6 で。ここでは 0。"], ["O", 1, "Other configuration。1 なら DNS などを DHCPv6 で。ここでは 1。"],
        ["予約", 6, "将来のために空けてある。"], ["Router Lifetime", 16, "このルーターをデフォルトゲートウェイにしてよい秒数。0 ならデフォルトゲートウェイにしない。"],
        ["Reachable Time", 32, "近隣が届くと見なしてよい時間（ミリ秒）。"], ["Retrans Timer", 32, "NS を送り直す間隔（ミリ秒）。"],
        ["オプション", 0, "送り主の MAC、MTU、プレフィックス情報（A フラグ・寿命）など。RDNSS を入れることもある。"],
      ],
    },
  },
};
