/*
  シナリオ41：那覇の支店が SD-WAN で、クラウドの業務アプリへはインターネットに直接、基幹システムへは閉域網で東京の本社へつなぐ

  書き方は web.mjs と同じ（build.mjs が common/netmap/sdwan.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  構成は仮の例：支店の SD-WAN エッジ（CPE）は、閉域網（通信事業者の IP-VPN、中身は MPLS VPN）と
  インターネット回線（光回線の IPoE）の2本につながる。設定はクラウドのオーケストレーターからゼロタッチでもらう。
  エッジは通信をアプリごとに見分け、SaaS はローカルブレイクアウトでインターネットへ直接、
  基幹系は閉域網（予備はインターネット上の IPsec のオーバーレイ）で本社へ送る。回線の品質は BFD で測り続ける。
  拠点間 VPN そのもの（IKE の細部、BGP over VTI）は s2s.mjs、ゼロトラストと SASE の中身は ztna.mjs、
  閉域網の先のプロキシは proxy.mjs で扱う。ここは「アプリで道を選ぶ」ことと閉域網の中のラベル転送が主役。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849・RFC 7042 の MAC・example.jp/example.com）と、社内は私設の 10.0.0.0/8・172.16.0.0/12。
  支店 10.30.0.0/24（2001:db8:30:1::/64）、本社 10.10.0.0/16（2001:db8:10::/48）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const MEF = { label: "MEF（現 Mplify）「MEF 70.2 SD-WAN Service Attributes and Service Framework」（2023年）", href: "https://www.mplify.net/resources/mef-70-2-sd-wan-service-attributes-and-service-framework/" };
const BFDAAR = { label: "Cisco「Understand BFD Protocol Relationship with App-Aware Routing」", href: "https://www.cisco.com/c/en/us/support/docs/routers/sd-wan/221604-understand-bfd-protocol-relationship-wit.html" };
const APPID = { label: "Cisco Live 2025「BRKENT-2336」（暗号化された通信のアプリ識別：証明書と SNI を見る）", href: "https://www.ciscolive.com/c/dam/r/ciscolive/emea/docs/2025/pdf/BRKENT-2336.pdf" };
const BREAKOUT = { label: "Juniper Networks「Understand Breakout in CSO」（ローカルブレイクアウト）", href: "https://www.juniper.net/documentation/us/en/software/cso6.3.0/deployment-guide/topics/concept/dg-understand-breakout.html" };
const KDDI = { label: "KDDI「法人向け SD-WAN サービスの機能」（英語ページ。ローカルブレイクアウト・マルチパス制御・QoS など）", href: "https://biz.kddi.com/english/service/sd-nplatform/function/" };

export default {
  id: "sdwan",
  order: 41,
  title: "那覇の支店が SD-WAN で、クラウドの業務アプリへはインターネットに直接、基幹システムへは閉域網で東京の本社へつなぐ",
  lead: "支店の SD-WAN エッジがオーケストレーターから設定をもらい、通信をアプリごとに見分けて、SaaS はローカルブレイクアウトでインターネットへ、基幹系は MPLS の閉域網（予備は IPsec のオーバーレイ）で本社へ送るまで。回線品質による切り替えと QoS も。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "blan", label: "那覇支店のLAN", place: "okinawa", line: 0, deco: "office" },
    { id: "bedge", label: "支店の SD-WAN エッジ（CPE）", place: "okinawa", line: 0 },
    { id: "wana", label: "閉域網の入口（那覇）", place: "okinawa", line: 1 },
    { id: "wanb", label: "インターネット回線（那覇）", place: "okinawa", line: 1 },
    { id: "closed", label: "通信事業者の閉域網（MPLS）", place: "tokyo", line: 0 },
    { id: "net", label: "インターネット（IX・SaaS・SSE）", place: "tokyo", line: 0 },
    { id: "ctl", label: "SD-WAN のオーケストレーター（クラウド）", place: "tokyo", line: 1 },
    { id: "hq", label: "本社のデータセンター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支店は那覇、本社・閉域網の東京側・SaaS は東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "支店（PC と SD-WAN エッジ、回線2本）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "閉域網・IX・SaaS・本社のデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網もインターネットも、物理的には同じような道を通る
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["pe1", "p"], ["isp", "ix"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    MEF, BFDAAR, APPID, BREAKOUT, KDDI,
    RFC(3031, "MPLS のアーキテクチャ"), RFC(3032, "MPLS のラベルスタック"), RFC(5462, "MPLS の TC 欄"), RFC(5036, "LDP"),
    RFC(4364, "BGP/MPLS IP VPN"), RFC(4659, "IPv6 の BGP/MPLS VPN"), RFC(4760, "BGP のマルチプロトコル拡張"),
    RFC(4301, "IPsec のアーキテクチャ"), RFC(4303, "ESP"), RFC(7296, "IKEv2"), RFC(3948, "ESP の UDP カプセル化"),
    RFC(5880, "BFD"), RFC(2474, "DS フィールド"), RFC(2597, "AF"), RFC(3246, "EF"),
    RFC(6066, "TLS の拡張（SNI）"), RFC(9849, "TLS Encrypted Client Hello"), RFC(9000, "QUIC"),
    RFC(8572, "安全なゼロタッチプロビジョニング"), RFC(5905, "NTPv4"), RFC(3022, "NAPT"), RFC(8415, "DHCPv6"),
    RFC(2131, "DHCP"), RFC(4862, "SLAAC"), RFC(1191, "Path MTU Discovery"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
  ],
  devices: [
    /* ---------------- 那覇支店のLAN ---------------- */
    {
      id: "pc", l: "PC", full: "支店の PC", zone: "blan", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "10.30.0.10", v6: "2001:db8:30:1::10",
      d: "支店の社員が使うパソコン。SD-WAN の設定は何も入っておらず、ふつうに LAN につながっているだけ。",
      s: [MEF],
      r: "このシナリオの出発点。SaaS の業務アプリと本社の基幹システムの両方を使う。どの回線を通るかはエッジが決める。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.30.0.10/24", v6: "2001:db8:30:1::10/64",
          r: "支店の LAN のアドレス。本社の 10.10.0.0/16 と重ならないよう、拠点ごとに範囲を分けておく。",
          c: [
            { id: "pc-private", l: "プライベートアドレス", ly: "L3", ip: 4, v: "10.30.0.0/24", r: "閉域網の中ではこのまま通る。インターネットへ直接出すときだけ、エッジが NAPT で書き換える。", rel: ["cpe-napt"] },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:30:1::10", r: "ISP から委任されたプレフィックスから作る。インターネットへはこのまま出られ、閉域網でも同じアドレスで本社へ届く。", rel: ["isp-pd"] },
          ],
        },
        { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.30.0.1", v6: "fe80::1", r: "SaaS あても本社あても、まず SD-WAN エッジに渡す。どの回線に出すかはエッジが決める。", rel: ["cpe-policy"] },
        { id: "pc-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4, r: "LAN につなぐと、エッジの DHCP サーバーからアドレス・ゲートウェイ・DNS サーバーをもらう。" },
        { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "エッジが RA で配る 2001:db8:30:1::/64 に、自分のインタフェース ID を足してアドレスを作る。" },
        { id: "pc-ds", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方を持ち、DNS の答えに AAAA があれば IPv6 を先に使う。" },
        { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "10.30.0.1 → 00:00:5E:00:53:01", r: "エッジ（10.30.0.1）の MAC アドレスを調べてからフレームを送る。" },
        { id: "pc-nd", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では近隣要請と近隣広告でエッジの MAC アドレスを調べる。" },
        {
          id: "pc-fqdn", l: "FQDN", ly: "L7", v: "app.example.com／erp.corp.example.jp",
          r: "SaaS は app.example.com、基幹システムは社内の名前 erp.corp.example.jp。名前を引くと宛先のアドレスが分かる。",
          rel: ["cpe-dnsrelay"],
          c: [
            { id: "pc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "app.example.com → 192.0.2.100", r: "SaaS の IPv4 アドレスを得る。" },
            { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "app.example.com → 2001:db8:100::100", r: "SaaS の IPv6 アドレスを得る。" },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "業務アプリも基幹システムも HTTPS なので、まず TCP の接続を作る。",
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK。最初の SYN の時点では、まだ中身（SNI）は見えない。", rel: ["cpe-dnslearn"] },
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "宛先は HTTPS の 443 番。エッジは宛先のアドレスとポートでもアプリの見当をつける。" },
          ],
        },
        { id: "pc-quic", l: "QUIC", ly: "L4", v: "UDP 443", r: "ブラウザは SaaS と QUIC（HTTP/3）で話すことがある。TCP ではなく UDP 443 なので、エッジのアプリ定義が TCP 443 だけだと見分けられない。", rel: ["cpe-appid"] },
        {
          id: "pc-tls", l: "TLS", ly: "TLS",
          r: "業務アプリとの通信は TLS で暗号化される。途中の機器から中身は見えないが、ClientHello の一部は見える。",
          c: [
            {
              id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "app.example.com",
              d: "Server Name Indication。TLS の ClientHello に、接続したいサーバー名を入れる拡張。暗号化される前に送るので、途中の機器からも読める。",
              s: [RFC(6066, "TLS の拡張")],
              r: "エッジはこの名前を見て、通信が SaaS の業務アプリだと確かめる。",
              rel: ["cpe-dpi"],
            },
          ],
        },
        { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 10.30.0.10。DSCP の欄は PC では 0 のまま送り、エッジが印を付け直す。", rel: ["cpe-marking"], c: [{ id: "hdr-ip4", hdr: "ip4" }] },
        { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:30:1::10。トラフィッククラスの欄に DSCP が入る。", rel: ["cpe-marking"], c: [{ id: "hdr-ip6", hdr: "ip6" }] },
      ],
    },
    {
      id: "sw", l: "L2スイッチ", zone: "blan", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "支店の PC や電話をまとめ、エッジの LAN ポートにつなぐ。",
      c: [
        { id: "sw-vlan", l: "VLAN", ly: "L2", v: "VLAN 30（業務）", r: "業務の端末を VLAN 30 にまとめる。来客用の Wi-Fi などは別の VLAN にして、エッジで別の扱いにする。" },
        { id: "sw-table", l: "MACアドレステーブル", t: "MAC アドレステーブル", ly: "L2", r: "PC とエッジの MAC アドレスを覚え、宛先のポートにだけフレームを出す。" },
      ],
    },

    /* ---------------- 支店の SD-WAN エッジ ---------------- */
    {
      id: "cpe", l: "SD-WANエッジ", full: "支店の SD-WAN エッジ（CPE）", zone: "bedge", col: 0, row: 1, icon: "router", t: false,
      v4: "10.30.0.1（LAN）／203.0.113.30（インターネット）", v6: "fe80::1（LAN）／2001:db8:30::1（インターネット）",
      d: "SD-WAN の利用者側の拠点に置く機器（物理または仮想）。LAN と複数の回線（アンダーレイ）の間に入り、通信をアプリごとに見分けて、ポリシーに合う回線へ送る。",
      s: [MEF],
      r: "このシナリオの主役。閉域網とインターネットの2本の回線を持ち、SaaS は直接インターネットへ、基幹系は閉域網へと、アプリで道を分ける。",
      c: [
        {
          id: "cpe-sdwan", l: "SD-WAN", ly: "L3",
          r: "回線の種類を問わず、1つ以上の回線の上にオーバーレイを作り、中央で決めたポリシーでアプリごとに道を選ぶ。",
          rel: ["orch"],
          c: [
            { id: "cpe-overlay", l: "オーバーレイ", tc: ["ccna"], ly: "L3", r: "インターネット回線の上に、本社のエッジまでの IPsec のトンネルを張る。利用者のパケットはこの中を通る。", rel: ["cpe-ipsec"] },
            { id: "cpe-underlay", l: "アンダーレイ", ly: "L3", v: "閉域網（IP-VPN）＋インターネット（光回線）", r: "実際の回線。SD-WAN はどの事業者の回線でも束ねて使える。", rel: ["pe1", "isp"] },
            { id: "cpe-dataplane", l: "データプレーン", ly: "L3", r: "エッジは届いたポリシーどおりにパケットを転送する役。どう送るかの判断材料はコントローラーから届く。", rel: ["orch-ctl"] },
          ],
        },
        {
          id: "cpe-ztp", l: "ゼロタッチプロビジョニング", ly: "L7",
          r: "支店では箱から出して回線につなぐだけ。エッジが自分でオーケストレーターに名乗り出て、設定を受け取る。",
          rel: ["orch-auth", "orch-template"],
          c: [
            { id: "cpe-dhcpc", l: "WAN側のDHCP", t: "DHCP クライアント", ly: "L7", ip: 4, v: "203.0.113.30", r: "設定のない状態でも、インターネット回線の側で DHCP からアドレスをもらえば外へ出られる。" },
            {
              id: "cpe-serial", l: "シリアル番号", t: false, ly: "L7", v: "例：SN-0030",
              d: "機器1台ごとに付いた製造番号。ゼロタッチでは、出荷前に管理側へ登録しておき、名乗ってきた機器が本物の自社の機器かを確かめるのに使う。",
              s: [RFC(8572, "安全なゼロタッチプロビジョニング")],
              r: "オーケストレーターは、登録済みの番号の機器だけを受け入れる。",
            },
            { id: "cpe-cert", l: "クライアント証明書", ly: "TLS", r: "工場で入れた機器の証明書。オーケストレーターとの TLS で、エッジの側も証明書を見せて本物だと示す。" },
            { id: "cpe-ntp", l: "NTP", ly: "L7", v: "UDP 123", r: "証明書の有効期間を確かめるには正しい時刻が要る。設定をもらう前に、インターネット上の NTP サーバーで時計を合わせる。" },
          ],
        },
        {
          id: "cpe-appid", l: "アプリケーション識別", t: false, ly: "L7",
          d: "届いたパケットを、宛先のアドレスやポート、中身の特徴（DPI）、TLS の SNI や証明書などから、どのアプリの通信かに分けること。暗号化された通信では SNI や証明書を手がかりにする。",
          s: [MEF, APPID],
          r: "SaaS の業務アプリ・基幹システム・Web 会議・その他を見分け、それぞれにポリシーを当てる。",
          rel: ["cpe-policy"],
          c: [
            {
              id: "cpe-flow", l: "アプリケーションフロー", t: false, ly: "L7",
              d: "SD-WAN の入口で、パケットの中身をもとに分けた通信のまとまり。アプリケーションフローごとにポリシー（道・優先度・帯域）を決める。",
              s: [MEF],
              r: "送信元・宛先・ポートなどの組で1本の流れをまとめ、最初に決めた扱いを最後まで続ける。",
            },
            {
              id: "cpe-dpi", l: "DPI", t: false, ly: "L7",
              d: "Deep Packet Inspection。IP や TCP のヘッダーだけでなく、その奥の中身（アプリの特徴、TLS の SNI や証明書など）まで調べてアプリを見分けること。",
              s: [APPID],
              r: "ClientHello の SNI（app.example.com）を読み、宛先からの見当が正しいかを確かめる。",
            },
            {
              id: "cpe-dnslearn", l: "DNSの答えで覚える", t: false, ly: "L7",
              d: "DNS の答えを横から見て「この名前はこのアドレス」と覚え、TLS が始まる前の最初のパケットからアプリを見分けるやり方。",
              s: [APPID],
              r: "SYN の時点では SNI がまだないので、app.example.com の答え（192.0.2.100）を覚えておき、最初のパケットから道を決める。",
              rel: ["cpe-dnsrelay", "saas-iplist"],
            },
            {
              id: "cpe-ech", l: "ECH", t: false, ly: "TLS",
              d: "Encrypted Client Hello。ClientHello の中身（SNI など）を暗号化する TLS の拡張。途中の機器からは本当の接続先の名前が見えなくなる。",
              s: [RFC(9849, "TLS Encrypted Client Hello")],
              r: "広まると SNI でのアプリ識別が効かなくなるので、宛先のアドレスの一覧や DNS での識別と組み合わせる。",
            },
          ],
        },
        {
          id: "cpe-policy", l: "アプリごとのポリシー", t: false, ly: "L3",
          d: "アプリケーションフローごとに、どの回線を使うか、どの品質を求めるか、優先度と帯域をどうするかを決めた決まり。オーケストレーターで作り、全拠点のエッジに配る。",
          s: [MEF, KDDI],
          r: "SaaS＝インターネットへ直接、基幹系＝閉域網が主でインターネットの IPsec が予備、Web 会議＝品質のよいほう、と決めてある。",
          c: [
            { id: "cpe-aar", l: "アプリケーション認識型ルーティング", ly: "L3", r: "宛先のアドレスだけでなくアプリで道を選ぶ。回線の測定結果がポリシーの基準を外れると、その場で別の回線へ移す。", rel: ["cpe-probe"] },
            { id: "cpe-sla", l: "SLA クラス", ly: "L3", v: "基幹系：ロス 1% 以下・遅延 100ms 以下・ジッター 30ms 以下", r: "アプリが許せる品質の上限。閉域網がこれを外れたら、基幹系をインターネットのオーバーレイへ移す。" },
            { id: "cpe-lbo", l: "ローカルブレイクアウト", ly: "L3", r: "SaaS の通信は本社へ戻さず、支店のインターネット回線から直接出す。閉域網と本社の出口が混まない。", rel: ["cpe-napt", "cpe-fw"] },
            { id: "cpe-backhaul", l: "バックホール", ly: "L3", r: "以前は全部の通信を閉域網で本社へ戻し、本社の出口から外へ出していた。SaaS が遠回りになって遅くなるのが SD-WAN を入れた理由。", rel: ["hub-inet"] },
            {
              id: "cpe-pathsel", l: "経路の切り替え", t: false, ly: "L3",
              d: "回線の品質が決めた基準を外れたとき、そのアプリの通信を別の回線へ移すこと。基準に戻れば元の回線へ戻す。",
              s: [MEF, KDDI],
              r: "閉域網でロスが増えると、基幹系を IPsec のオーバーレイに移す。切れたときだけでなく、品質が落ちたときにも動く。",
            },
          ],
        },
        {
          id: "cpe-probe", l: "回線品質の測定", t: false, ly: "L3",
          d: "回線（またはトンネル）ごとに試験のパケットを送り続け、遅延・ジッター・パケット損失を測ること。SD-WAN はこの結果で道を選ぶ。",
          s: [BFDAAR],
          r: "閉域網とインターネットの両方の道で、本社のエッジまでの品質を測り続ける。",
          c: [
            {
              id: "cpe-bfd", l: "BFD", ly: "L3",
              r: "本社のエッジとの間で、道ごとに BFD の hello をやり取りし、届かない数と往復の時間から品質を出す。",
              c: [{ id: "cpe-hello", l: "helloの間隔", t: false, ly: "L3", v: "1秒", d: "BFD の hello を送る間隔。短いほど早く異常に気づくが、試験のパケットが増える。", s: [RFC(5880, "BFD"), BFDAAR], r: "1秒ごとに送り、まとまった時間の平均で品質を判断する。1回の遅れだけでは切り替えない。" }],
            },
            { id: "cpe-delay", l: "遅延", t: false, ly: "L3", v: "閉域網 30ms／インターネット 40ms（例）", d: "パケットが送り手から受け手に届くまでの時間。那覇と東京の間は距離があるので、伝わる時間だけでも数十ミリ秒かかる。", s: [BFDAAR], r: "基幹系の画面の反応に効く。SLA クラスの上限と比べる。" },
            { id: "cpe-jitter", l: "ジッター", ly: "L3", r: "遅延のばらつき。Web 会議の音声が途切れる原因になるので、回線ごとに測る。" },
            { id: "cpe-loss", l: "パケット損失", ly: "L3", v: "閉域網 0%／インターネット 0.2%（例）", r: "途中で落ちたパケットの割合。混んだ回線ではキューがあふれて増える。" },
            { id: "cpe-fec", l: "FEC", ly: "L3", r: "品質の悪い回線では、誤り訂正の情報を足して送り、少しのロスなら受け手で直す。帯域は余分に使う。" },
          ],
        },
        {
          id: "cpe-qos", l: "QoS", ly: "L3",
          r: "回線の出口が混んだとき、Web 会議の音声と基幹系を先に送り、動画の閲覧などは後回しにする。",
          c: [
            { id: "cpe-classify", l: "分類", tc: ["ccna"], ly: "L3", r: "アプリ識別の結果で、パケットを音声・基幹系・その他のクラスに分ける。" },
            { id: "cpe-marking", l: "マーキング", ly: "L3", r: "分けたクラスに応じて、IP ヘッダーの DSCP に印を書く。閉域網の PE はこの印を見て扱いを決める。", rel: ["pe1-tc"] },
            {
              id: "cpe-dscp", l: "DSCP", ly: "L3", v: "基幹系 AF31（26）",
              r: "IPv4 は ToS、IPv6 はトラフィッククラスの欄の上位6ビット。PC の付けた値は信じず、エッジが付け直す。",
              c: [
                { id: "cpe-ef", l: "EF", ly: "L3", v: "DSCP 46", r: "Web 会議の音声に付ける。遅れとジッターを小さくしたい通信。" },
                { id: "cpe-af", l: "AF", ly: "L3", v: "AF31（DSCP 26）", r: "基幹系に付ける。決めた帯域までは守り、超えた分は先に捨てられやすくする。" },
              ],
            },
            { id: "cpe-llq", l: "LLQ", ly: "L3", r: "EF の音声を優先のキューで先に出し、基幹系には最低限の帯域を割り当てる。" },
            { id: "cpe-cbwfq", l: "CBWFQ", ly: "L3", v: "基幹系 30%・その他 残り", r: "クラスごとに最低限の帯域を決めて順番に送る。LLQ はこれに優先のキューを足したもの。" },
            { id: "cpe-shaping", l: "シェーピング", ly: "L3", v: "閉域網 100Mbit/s", r: "契約の速さで送り出すようにならし、事業者の側で捨てられる前に自分のキューで順番を決める。" },
          ],
        },
        {
          id: "cpe-rtable", l: "ルーティングテーブル", ly: "L3",
          r: "閉域網の BGP で覚えた本社の経路と、インターネット回線のデフォルトルートを持つ。ポリシーが合えば、表よりポリシーを優先して道を選ぶ。",
          c: [{ id: "cpe-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → インターネット回線", v6: "::/0 → インターネット回線", r: "SaaS などインターネットあては、この経路でインターネット回線から出る。" }],
        },
        {
          id: "cpe-dnsrelay", l: "DNSの中継", t: false, ly: "L7",
          d: "端末から受けた DNS の問い合わせを、決めた DNS サーバーへ取り次ぐ機能。名前によって問い合わせ先を分けることもできる。",
          s: [RFC(1034, "DNS の考え方")],
          r: "corp.example.jp は閉域網の先の本社の DNS へ、それ以外はインターネットの DNS へ取り次ぐ。答えはアプリ識別にも使う。",
        },
        { id: "cpe-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：10.30.0.100〜199", r: "支店の PC にアドレス・ゲートウェイ・DNS サーバー（どれもエッジ自身）を配る。範囲もテンプレートで届く。", rel: ["pc-dhcp"] },
        { id: "cpe-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:30:1::/64", r: "ISP から委任された /48 の中から /64 を LAN に割り当て、RA で知らせる。", rel: ["pc-slaac", "isp-pd"] },
        {
          id: "cpe-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "ローカルブレイクアウトのとき、送信元 10.30.0.10:50000 を 203.0.113.30:61030 に書き換える。閉域網へ送る基幹系は書き換えない。",
          c: [{ id: "cpe-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.30", r: "インターネット回線でもらったアドレス。SaaS からは支店がこのアドレスに見える。" }],
        },
        {
          id: "cpe-fw", l: "ファイアウォール", ly: "L4",
          r: "支店から直接インターネットへ出すので、本社の出口と同じ守りを支店でもする。外から始まる通信は通さない。",
          rel: ["sse"],
          c: [
            { id: "cpe-stateful", l: "ステートフルインスペクション", ly: "L4", r: "支店から始めた接続の返事だけを通す。" },
            { id: "cpe-urlf", l: "URLフィルタリング", ly: "L7", r: "業務に関係のない分類のサイトを止める。クラウドの SWG に任せることもある。" },
          ],
        },
        {
          id: "cpe-ipsec", l: "IPsec", ly: "L3",
          r: "インターネット回線の上で、本社のエッジまで暗号化したトンネルを張る。基幹系の予備の道になる。",
          rel: ["hub-term"],
          c: [
            { id: "cpe-ivpn", l: "インターネットVPN", ly: "L3", r: "閉域網より安く帯域も大きいが、品質の保証はない。SD-WAN は品質を測りながら使う。" },
            { id: "cpe-ike", l: "IKE", ly: "L3", v: "IKEv2（UDP 500）", r: "鍵と暗号の方式を決め、証明書で互いを確かめる。設定と鍵の材料はオーケストレーターが配るので、拠点ごとに手で入れなくてよい。" },
            { id: "cpe-natt", l: "NAT トラバーサル", ly: "L3", v: "UDP 4500", r: "途中に NAT があると ESP を UDP で包んで通す。この支店は回線で直接グローバルアドレスをもらうので、ESP のまま送れる。" },
            { id: "cpe-esp", l: "ESP", ly: "L3", v: "SPI 0x3001", r: "元のパケットを暗号化して運ぶ。下の図で中身を確かめる。", c: [{ id: "hdr-esp", hdr: "esp" }] },
            { id: "cpe-tunnelmode", l: "トンネルモード", ly: "L3", r: "元の IP パケット（10.30.0.10 → 10.10.1.20）を丸ごと包み、外側に 203.0.113.30 → 198.51.100.1 のヘッダーを付ける。" },
            {
              id: "cpe-mtu", l: "MTU", ly: "L2", v: "トンネルの中 1400バイト",
              r: "包むと外側のヘッダーと ESP の分だけ大きくなるので、中に入れられるのは 1500 より小さい。",
              c: [{ id: "cpe-mss", l: "MSS", ly: "L4", v: "1460 → 1360（IPv6 は 1340）", r: "トンネルに入る TCP の SYN の MSS を書き換え、はじめから小さいセグメントで送らせる。" }],
            },
          ],
        },
        {
          id: "cpe-wan", l: "WAN", ly: "L3",
          r: "那覇の支店と東京の本社を結ぶ。閉域網とインターネットの2本を同時に使う。",
          c: [
            {
              id: "cpe-ce", l: "CE ルーター", t: false, ly: "L3", v: "172.16.30.2/30（閉域網の側）",
              d: "Customer Edge ルーター。利用者の拠点に置き、通信事業者の PE ルーターにつなぐルーター。PE とだけ経路を交換し、事業者の網の中は知らない。",
              s: [RFC(4364, "BGP/MPLS IP VPN")],
              r: "閉域網から見ると、このエッジは CE ルーター。PE（172.16.30.1）につながる。",
              rel: ["pe1"],
            },
            { id: "cpe-bgp", l: "BGP", ly: "L3", v: "AS 65030 ⇔ 事業者 AS 64500", r: "PE と BGP を張り、支店の 10.30.0.0/24（2001:db8:30:1::/64）を教え、本社の経路をもらう。", rel: ["pe1-vrf"] },
            { id: "cpe-ipoe", l: "IPoE", ly: "L2", r: "インターネット回線は PPPoE を使わない IPoE。MTU は 1500 のまま使える。", rel: ["isp"] },
            { id: "cpe-dualhome", l: "デュアルホーム", ly: "L3", r: "事業者の違う2本の回線につなぐので、片方が止まっても本社とつながっていられる。" },
          ],
        },
      ],
    },

    /* ---------------- 閉域網の入口（那覇） ---------------- */
    {
      id: "pe1", l: "PE（那覇）", full: "通信事業者の PE ルーター（那覇）", zone: "wana", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      v4: "172.16.30.1", v6: "2001:db8:ff30::1",
      d: "PE（Provider Edge）ルーター。通信事業者の網の端で利用者の CE ルーターを収容し、契約者ごとの経路の表（VRF）を持つ。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "支店から来た基幹系のパケットを、この会社の VRF で引き、ラベルを付けて東京の PE へ送る。",
      c: [
        { id: "pe1-ipvpn", l: "IP-VPN", ly: "L3", r: "インターネットとは別の、事業者の閉じた網。社内のアドレスのまま通れ、外から攻撃されにくい。" },
        { id: "pe1-mplsvpn", l: "MPLS VPN", ly: "L3", r: "IP-VPN の中身。VRF で会社ごとに表を分け、網の中は MPLS のラベルで運ぶ。", rel: ["pe1-vrf", "pe1-mpls"] },
        {
          id: "pe1-vrf", l: "VRF", ly: "L3", v: "VRF「CORP-A」",
          r: "ほかの会社が同じ 10.0.0.0/8 を使っていても、表が別なので混ざらない。支店からの経路はこの会社の VRF にだけ入る。",
          c: [
            { id: "pe1-rd", l: "RD", ly: "L3", v: "64500:30", r: "VRF の経路に付けて、同じアドレスでも会社ごとに別の経路として網の中で運べるようにする。" },
            { id: "pe1-rt", l: "ルートターゲット", t: false, ly: "L3", v: "64500:100", d: "BGP/MPLS IP VPN で経路に付ける印。どの VRF がその経路を取り込むかを決める。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "支店と本社の VRF が同じ値を取り込み合うので、互いの経路が届く。" },
          ],
        },
        { id: "pe1-mpbgp", l: "MP-BGP", t: false, ly: "L3", d: "マルチプロトコル拡張を使った BGP。IPv4 以外の経路（VPN の経路、IPv6 など）も運べる。MPLS VPN では PE どうしが VRF の経路と VPN のラベルを交換する。", s: [RFC(4760, "BGP のマルチプロトコル拡張"), RFC(4364, "BGP/MPLS IP VPN")], r: "支店の経路を RD・ルートターゲット・VPN のラベル（2001）と一緒に東京の PE へ知らせる。" },
        {
          id: "pe1-mpls", l: "MPLS", ly: "L2",
          r: "網の中は IP アドレスではなく短いラベルを見て転送する。",
          c: [
            {
              id: "pe1-label", l: "ラベル", full: "MPLS のラベル", t: false, ly: "L2", v: "外側 1001（東京の PE への道）／内側 2001（VRF）",
              d: "MPLS で、レイヤー2のヘッダーと IP ヘッダーの間に入れる 20 ビットの番号。網の中のルーターはこれだけを見て転送先を決める。重ねて付けられる（ラベルスタック）。",
              s: [RFC(3031, "MPLS のアーキテクチャ"), RFC(3032, "MPLS のラベルスタック")],
              r: "MPLS VPN では2枚重ねる。外側は東京の PE までの道、内側はどの会社の VRF かを表す。",
              c: [{ id: "hdr-mpls", hdr: "mpls" }],
            },
            { id: "pe1-ler", l: "LER", t: false, ly: "L2", d: "Label Edge Router。MPLS の網の入口と出口にいて、ラベルを付けたり外したりするルーター。MPLS VPN では PE ルーターがこれにあたる。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "那覇の PE は網の入口の LER。ここから先は IP ではなくラベルで運ばれる。" },
            { id: "pe1-push", l: "ラベルの付与", t: false, ly: "L2", d: "MPLS の網の入口のルーター（LER）が、IP パケットの前にラベルを付けること（push）。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "VRF で宛先を引いた結果、内側 2001 と外側 1001 の2枚を付ける。" },
            { id: "pe1-lsp", l: "LSP", t: false, ly: "L2", d: "Label Switched Path。ラベルをたどって決まる、MPLS の網の中の一方向の道。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "那覇の PE から東京の PE までの道。海底ケーブルと基幹回線の上を通る。" },
            { id: "pe1-tc", l: "TC", t: false, ly: "L2", v: "3", d: "Traffic Class。MPLS のラベルにある3ビットの欄で、優先度（QoS）に使う。以前は EXP と呼んだ。", s: [RFC(5462, "MPLS の TC 欄")], r: "DSCP AF31 を見て TC 3 にする。網の中のルーターはこれで扱いを決める。", rel: ["cpe-marking"] },
          ],
        },
        { id: "pe1-bw", l: "帯域保証", ly: "L2", v: "例：100Mbit/s", r: "閉域網の契約によっては、混んでいても決めた速さが出る。インターネット回線にはない良さ。" },
        { id: "pe1-wide", l: "広域イーサネット", t: false, ly: "L2", d: "通信事業者の網で、拠点どうしをレイヤー2（イーサネット）のままつなぐ閉域網のサービス。経路の制御は利用者が自分で行う。", s: [{ label: "Juniper Networks「レイヤー2VPNについて」（ルーティングは顧客の CE ルーターで行う）", href: "https://www.juniper.net/documentation/jp/ja/software/junos/vpn-l2/topics/concept/vpn-layer-2-overview.html" }], r: "比べると、IP-VPN はレイヤー3 で事業者が経路を運び、広域イーサネットはレイヤー2 で利用者が経路を決める。" },
      ],
    },

    /* ---------------- インターネット回線（那覇） ---------------- */
    {
      id: "isp", l: "ISPルーター", full: "プロバイダのルーター（那覇）", zone: "wanb", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "支店のインターネット回線を収容し、インターネットへつなぐ。閉域網とは別の事業者にしてある。",
      c: [
        { id: "isp-ftth", l: "FTTH", ly: "L2", r: "支店までの光回線。帯域は大きいが品質の保証はない（ベストエフォート）。" },
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", ip: 4, v: "203.0.113.30", d: "プロバイダが契約者に、インターネットで使う IP アドレスを割り当てること。", s: [RFC(2131, "DHCP")], r: "エッジのインターネット側に、DHCP で固定のアドレスを渡す。" },
        { id: "isp-pd", l: "プレフィックス委任", ly: "L3", ip: 6, v: "2001:db8:30::/48", r: "DHCPv6 でエッジにプレフィックスを渡す。エッジはその中の 2001:db8:30:1::/64 を支店の LAN に使う。" },
      ],
    },

    /* ---------------- 閉域網（東京） ---------------- */
    {
      id: "p", l: "Pルーター", full: "通信事業者の P ルーター", zone: "closed", col: 0, row: 1, icon: "router", t: false,
      d: "Provider ルーター。通信事業者の網の中だけにいて、ラベルだけを見て転送するルーター。利用者の経路（VRF）は持たない。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "那覇の PE と東京の PE の間を中継する。中の IP アドレスは見ない。",
      c: [
        { id: "p-swap", l: "ラベルの付け替え", t: false, ly: "L2", d: "MPLS の網の中のルーター（LSR）が、受け取ったラベルを表で引き、次の区間のラベルに替えて送ること（swap）。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "ふつうは外側のラベルを付け替えて次へ送る。内側のラベルには触らない。" },
        { id: "p-lsr", l: "LSR", t: false, ly: "L2", d: "Label Switching Router。MPLS の網の中で、ラベルを見てパケットを転送するルーター。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "P ルーターは網の中の LSR。IP の経路表ではなく、ラベルの表で次を決める。" },
        { id: "p-php", l: "PHP", t: false, ly: "L2", d: "Penultimate Hop Popping。出口の1つ手前のルーターで外側のラベルを外しておき、出口のルーターの手間を減らすやり方。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "東京の PE の1つ手前なので、外側の 1001 を外し、内側 2001 だけ付けて送る。" },
        { id: "p-ldp", l: "LDP", t: false, ly: "L2", d: "Label Distribution Protocol。MPLS のルーターどうしが、どの宛先にどのラベルを使うかを教え合うプロトコル。", s: [RFC(5036, "LDP")], r: "外側のラベル（PE までの道）は LDP で配られる。VPN の内側のラベルは MP-BGP で配られる。" },
        { id: "p-ttl", l: "TTL", ly: "L2", r: "ラベルにも TTL の欄があり、通るたびに1減らしてループを防ぐ。" },
        { id: "p-mtu", l: "MTU", full: "MTU（網の中）", ly: "L2", r: "ラベル1枚で4バイト増える。網の中は MTU を大きめにして、1500 バイトのパケットを分けずに運ぶ。" },
      ],
    },
    {
      id: "pe2", l: "PE（東京）", full: "通信事業者の PE ルーター（東京）", zone: "closed", col: 1, row: 1, icon: "building-broadcast-tower", t: false,
      d: "PE（Provider Edge）ルーター。通信事業者の網の端で利用者の CE ルーターを収容し、契約者ごとの VRF を持つ。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "那覇から届いたパケットのラベルを外し、本社のエッジ（CE）へ渡す。",
      c: [
        { id: "pe2-vrf", l: "VRF", full: "VRF（東京の PE）", ly: "L3", v: "VRF「CORP-A」", r: "本社の経路もこの VRF に入り、ルートターゲットで支店の VRF と経路を取り込み合う。" },
        { id: "pe2-vpnlabel", l: "VPNラベル", t: false, ly: "L2", v: "2001", d: "MPLS VPN で内側に付けるラベル。出口の PE は、このラベルでどの VRF（どの会社）のパケットかを知る。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "2001 を見て VRF CORP-A と分かり、ラベルを外して本社のエッジへ IP のまま送る。" },
        { id: "pe2-6vpe", l: "IPv6 の MPLS VPN", t: false, ly: "L3", ip: 6, d: "MPLS の網（中は IPv4 のままでもよい）で、契約者の IPv6 の経路とパケットを VRF ごとに運ぶやり方。6VPE とも呼ぶ。", s: [RFC(4659, "IPv6 の BGP/MPLS VPN")], r: "IPv6 のパケットも同じようにラベル2枚で運ぶ。事業者の網の中を IPv6 にしなくてよい。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "ix", l: "インターネット", full: "インターネット（IX と BGP のルーター）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "多くのネットワーク（AS）が BGP で経路を交換してつながった全体。東京の IX などで、プロバイダどうしやクラウドの事業者がつながる。",
      s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "支店のインターネット回線から、SaaS・SSE・オーケストレーター・本社のインターネット回線へ。",
      c: [
        { id: "ix-bgp", l: "BGP", full: "BGP（インターネット）", ly: "L3", r: "プロバイダどうしが BGP で経路を交換する。どの道を通るかは利用者には決められない。" },
        { id: "ix-as", l: "AS", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "支店のプロバイダ、SaaS の事業者、本社のプロバイダはそれぞれ別の AS。" },
      ],
    },
    {
      id: "saas", l: "業務SaaS", full: "クラウドの業務アプリ（SaaS）", zone: "net", col: 1, row: 0, icon: "cloud", t: "SaaS",
      v4: "192.0.2.100", v6: "2001:db8:100::100",
      r: "経費や勤怠などの業務アプリ。インターネットに直接出たほうが近いので、ローカルブレイクアウトで使う。",
      c: [
        { id: "saas-cert", l: "サーバ証明書", ly: "TLS", v: "app.example.com", r: "PC はこの証明書で相手が本物の app.example.com か確かめる。エッジの DPI も証明書の名前を手がかりにできる。" },
        { id: "saas-iplist", l: "IPアドレスの一覧", t: false, ly: "L3", d: "SaaS の事業者が公開する、サービスで使う IP アドレスの範囲と名前の一覧。ローカルブレイクアウトやファイアウォールの設定に使う。", s: [BREAKOUT], r: "エッジのアプリ定義はこの一覧で更新する。一覧が古いと、新しいアドレスへの通信を SaaS と見分けられない。" },
        { id: "saas-geo", l: "近い入口を返すDNS", t: false, ly: "L7", d: "利用者の問い合わせ元（DNS サーバーの場所など）を見て、近い拠点のアドレスを答える DNS の使い方。", s: [RFC(1034, "DNS の考え方")], r: "支店の DNS からインターネットへ直接問い合わせると、支店に近い入口を返してもらえる。" },
      ],
    },
    {
      id: "sse", l: "SSEの拠点", full: "クラウドのセキュリティ（SSE）の拠点", zone: "net", col: 1, row: 1, icon: "shield-lock", t: "SSE",
      r: "ローカルブレイクアウトの検査を支店の機器でなくクラウドで行うときの経由地。このシナリオでは比べる用。",
      c: [
        { id: "sse-sase", l: "SASE", ly: "L7", r: "SD-WAN（このエッジとオーケストレーター）と SSE のセキュリティを合わせてクラウドから提供する形。支店の出口ごとに守りを置かなくてよい。", rel: ["cpe-sdwan"] },
        { id: "sse-swg", l: "SWG", ly: "L7", r: "支店から直接出る Web の通信を、近いクラウドの拠点で検査する。" },
        { id: "sse-casb", l: "CASB", ly: "L7", r: "どの SaaS がどう使われているかを見える化し、許可していない SaaS を止める。" },
        { id: "sse-fwaas", l: "FWaaS", ly: "L4", r: "支店のファイアウォールの代わりに、クラウドのファイアウォールを通す。" },
        { id: "sse-ztna", l: "ZTNA", ly: "L7", r: "拠点にいない社員（自宅など）は、SD-WAN ではなく ZTNA でアプリごとにつなぐ（ztna のシナリオ）。" },
      ],
    },

    /* ---------------- オーケストレーター ---------------- */
    {
      id: "orch", l: "オーケストレーター", full: "SD-WAN のオーケストレーター（コントローラーを含む）", zone: "ctl", col: 0, row: 1, icon: "cloud-network", t: false,
      v4: "198.51.100.10", v6: "2001:db8:200::10",
      d: "SD-WAN の全部のエッジを中央で管理する仕組み。機器の登録と認証、設定とポリシーの配布、制御の情報の交換、品質や通信量の見える化をまとめて受け持つ。",
      s: [MEF, KDDI],
      r: "支店のエッジに設定を配り、本社と支店のエッジにポリシーとトンネルの情報を届ける。利用者のデータはここを通らない。",
      c: [
        { id: "orch-sdn", l: "SDN", ly: "L7", r: "経路やポリシーを決める仕事（制御）を中央に集め、エッジは転送に専念する。SD-WAN は SDN の考え方を WAN に広げたもの。" },
        { id: "orch-ctl", l: "コントローラー", ly: "L7", r: "各エッジと制御の接続を保ち、拠点の経路、トンネルの相手、鍵の材料、ポリシーを配る。", rel: ["cpe-dataplane"] },
        { id: "orch-auth", l: "機器の認証", t: false, ly: "TLS", d: "名乗ってきた機器が登録済みの本物かを、シリアル番号と機器の証明書で確かめること。合わなければ設定を渡さない。", s: [RFC(8572, "安全なゼロタッチプロビジョニング")], r: "SN-0030 が登録済みで、証明書の署名も正しいので受け入れる。", rel: ["cpe-serial", "cpe-cert"] },
        { id: "orch-template", l: "設定テンプレート", t: false, ly: "L7", d: "拠点ごとに違う値（アドレス・回線・拠点名など）だけを差し替えれば使える、共通の設定のひな形。", s: [KDDI], r: "「支店」のテンプレートに那覇の値を入れて配る。拠点が増えても同じ設定をすばやく入れられる。" },
        { id: "orch-policy", l: "ポリシーの配布", t: false, ly: "L7", d: "中央で決めたアプリごとのポリシーを、全拠点のエッジへまとめて送ること。変えたいときも1か所で変える。", s: [MEF], r: "「SaaS は直接、基幹系は閉域網」という決まりを全支店へ一度に配る。", rel: ["cpe-policy"] },
        { id: "orch-monitor", l: "品質の見える化", t: false, ly: "L7", d: "回線ごとの遅延・ジッター・ロスと、アプリごとの通信量を集めて画面に出すこと。", s: [MEF, BFDAAR], r: "どの支店のどの回線がいつ悪くなったか、どのアプリが帯域を使っているかを見る。" },
      ],
    },

    /* ---------------- 本社のデータセンター ---------------- */
    {
      id: "hub", l: "本社エッジ", full: "本社の SD-WAN エッジ（CE ルーター）", zone: "hq", col: 0, row: 1, icon: "router", t: false,
      v4: "172.16.10.2（閉域網）／198.51.100.1（インターネット）", v6: "2001:db8:ff10::2（閉域網）／2001:db8:10::1（インターネット）",
      d: "本社のデータセンターに置く SD-WAN エッジ。閉域網の側では CE ルーター、インターネットの側では各支店の IPsec のトンネルを受ける。",
      s: [MEF, RFC(4364, "BGP/MPLS IP VPN")],
      r: "支店から閉域網とトンネルの両方で届く基幹系を受け、本社の LAN へ渡す。返事も支店と同じポリシーで道を選ぶ。",
      c: [
        { id: "hub-bgp", l: "BGP", full: "BGP（本社と東京の PE）", ly: "L3", v: "AS 65010", r: "東京の PE と BGP を張り、本社の 10.10.0.0/16 を閉域網へ知らせる。" },
        { id: "hub-term", l: "VPN ゲートウェイ", ly: "L3", r: "支店のエッジからの IPsec のトンネルを終わらせ、復号して本社の LAN へ渡す。", rel: ["cpe-ipsec"] },
        {
          id: "hub-mss", l: "MSSの書き換え", t: false, ly: "L4",
          d: "ルーターが、通り過ぎる TCP の SYN に書かれた MSS を小さい値に書き換えること。トンネルの中で大きすぎるパケットが出ないようにする。",
          s: [RFC(9293, "TCP"), RFC(4459, "トンネルと MTU")],
          r: "トンネルを通る SYN だけに効く。閉域網で始まった接続の MSS は 1460 のまま。",
          rel: ["cpe-mss"],
        },
        { id: "hub-hs", l: "ハブアンドスポーク", ly: "L3", r: "本社をハブにして、支店どうしの通信も本社を通す形。管理しやすいが本社の回線が混む。" },
        { id: "hub-mesh", l: "フルメッシュ", ly: "L3", r: "支店どうしもエッジが直接トンネルを張る形。SD-WAN ではオーケストレーターが相手を教えるので、手で全部の組を設定しなくてよい。" },
        { id: "hub-inet", l: "本社のインターネット出口", t: false, ly: "L3", d: "本社に集めた通信をインターネットへ出す1か所の出口。以前は支店の通信もすべてここから出していた。", s: [BREAKOUT, KDDI], r: "アプリが見分けられなかった通信は、既定のポリシーで閉域網からここへ戻り、遠回りで外へ出る。" },
      ],
    },
    {
      id: "erp", l: "基幹サーバー", full: "基幹システムのサーバー", zone: "hq", col: 1, row: 1, icon: "server", t: false,
      v4: "10.10.1.20", v6: "2001:db8:10:1::20",
      d: "販売・在庫・会計などの基幹業務を動かすサーバー。インターネットには出さず、社内のネットワークからだけ使わせる。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "支店からは閉域網（予備はトンネル）で届く。https://erp.corp.example.jp/ で画面を返す。",
      c: [
        { id: "erp-acl", l: "ACL", tc: ["ccna"], ly: "L4", v: "10.30.0.0/24 → TCP 443 を許可", r: "支店の範囲から HTTPS だけを許す。NAT していないので、支店の PC のアドレスがそのまま見える。" },
        { id: "erp-icmp", l: "ICMP", ly: "L3", r: "「大きすぎて送れない」などの知らせを運ぶ。止めると Path MTU Discovery が働かない。" },
        { id: "erp-pmtud", l: "Path MTU Discovery", ly: "L3", r: "道の途中でいちばん小さい MTU を、ICMP の知らせで知り、送るパケットを小さくする。", rel: ["cpe-mtu", "erp-icmp"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "sw"], ["sw", "cpe"], ["cpe", "pe1"], ["cpe", "isp"],
    ["pe1", "p"], ["p", "pe2"], ["pe2", "hub"], ["hub", "erp"],
    ["isp", "ix"], ["ix", "saas"], ["ix", "sse"], ["sse", "saas"], ["ix", "orch"], ["ix", "hub"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { ip: 4, t: "支店に届いた SD-WAN エッジを、閉域網とインターネットの2本の回線につないで電源を入れる。設定はまだ空。インターネット側で DHCP からアドレス 203.0.113.30 をもらう。", path: ["cpe", "isp"], on: ["cpe-ztp", "cpe-dhcpc", "cpe-ipoe", "isp-ftth", "isp-assign"] },
    /* 1 */ { ip: 6, t: "支店に届いた SD-WAN エッジを2本の回線につないで電源を入れる。インターネット側で RA と DHCPv6 を使い、2001:db8:30::/48 のプレフィックスを委任してもらう。", path: ["cpe", "isp"], on: ["cpe-ztp", "cpe-ipoe", "isp-ftth", "isp-pd"] },
    /* 2 */ { t: "NTP で時計を合わせてから、オーケストレーターへ HTTPS でつなぐ。シリアル番号と機器の証明書で名乗り、オーケストレーターは登録済みの本物かを確かめる。", path: ["cpe", "isp", "ix", "orch"], pk: [
      { seg: ["cpe", "isp"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:03", sip: ["203.0.113.30", "2001:db8:30::1"], dip: ["198.51.100.10", "2001:db8:200::10"], ttl: "64", sport: "50100", dport: "443", "回線": "インターネット" },
      { seg: ["isp", "ix"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:22", sip: ["203.0.113.30", "2001:db8:30::1"], dip: ["198.51.100.10", "2001:db8:200::10"], ttl: "63", sport: "50100", dport: "443", "回線": "インターネット", note: "設定のないエッジでも、インターネット側のアドレスだけでオーケストレーターまで届く。ルーターを越えるたびに MAC が替わり TTL が減る。" },
      { seg: ["ix", "orch"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.30", "2001:db8:30::1"], dip: ["198.51.100.10", "2001:db8:200::10"], ttl: "57", sport: "50100", dport: "443", "回線": "インターネット", note: "途中のルーターの数だけ TTL（ホップリミット）が減っている。" },
    ], on: ["cpe-ntp", "cpe-serial", "cpe-cert", "orch-auth"] },
    /* 3 */ { t: "オーケストレーターが支店のテンプレートに那覇の値を入れた設定と、アプリごとのポリシーを返す。コントローラーとの制御の接続ができ、本社エッジの場所と鍵の材料も届く。", path: ["orch", "ix", "isp", "cpe"], on: ["orch-template", "orch-policy", "orch-ctl", "orch-sdn", "cpe-policy", "cpe-dataplane"] },
    /* 4 */ { t: "設定どおり閉域網の側を上げる。エッジは CE として PE と BGP を張り、支店の 10.30.0.0/24（2001:db8:30:1::/64）を広告。PE は VRF CORP-A に入れ、RD とルートターゲットを付けて MP-BGP で東京の PE へ知らせる。", path: ["cpe", "pe1", "p", "pe2", "hub"], on: ["cpe-wan", "cpe-ce", "cpe-bgp", "pe1-vrf", "pe1-rd", "pe1-rt", "pe1-mpbgp", "pe2-vrf", "hub-bgp"] },
    /* 5 */ { t: "インターネットの側では、本社エッジと IKEv2 で IPsec のトンネルを張る（オーバーレイ）。2本目の道で、基幹系の予備になる。", path: ["cpe", "isp", "ix", "hub"], on: ["cpe-sdwan", "cpe-overlay", "cpe-underlay", "cpe-ipsec", "cpe-ivpn", "cpe-ike", "cpe-natt", "hub-term"] },
    /* 6 */ { t: "両方の道で本社エッジと BFD の hello を1秒ごとにやり取りし、遅延・ジッター・パケット損失を測り続ける。結果はオーケストレーターにも集まる。", path: ["cpe", "pe1", "p", "pe2", "hub", "pe2", "p", "pe1", "cpe"], on: ["cpe-probe", "cpe-bfd", "cpe-hello", "cpe-delay", "cpe-jitter", "cpe-loss", "orch-monitor"] },
    /* 7 */ { ip: 4, t: "支店の PC を LAN につなぐ。エッジの DHCP サーバーからアドレス 10.30.0.10、ゲートウェイ 10.30.0.1、DNS サーバー 10.30.0.1 をもらう。", path: ["pc", "sw", "cpe"], on: ["pc-dhcp", "cpe-dhcpd", "pc-addr", "pc-private", "pc-gw", "sw-vlan"] },
    /* 8 */ { ip: 6, t: "支店の PC を LAN につなぐ。エッジの RA で 2001:db8:30:1::/64 を知り、SLAAC で 2001:db8:30:1::10 を作る。", path: ["cpe", "sw", "pc"], on: ["pc-slaac", "cpe-ra", "pc-addr", "pc-gua", "pc-gw", "isp-pd"] },
    /* 9 */ { t: "ブラウザで業務アプリ（https://app.example.com/）を開く。エッジの DNS 中継がインターネットの DNS に問い合わせ、答え（192.0.2.100／2001:db8:100::100）を覚えておく。", path: ["pc", "sw", "cpe", "isp", "ix"], on: ["pc-fqdn", "pc-arec", "pc-aaaa", "pc-ds", "cpe-dnsrelay", "cpe-dnslearn", "saas-geo"] },
    /* 10 */ { ip: 4, t: "TCP の SYN が来る。エッジは覚えた答えから宛先 192.0.2.100 を SaaS と見分け、ポリシーでローカルブレイクアウトを選ぶ。NAPT で送信元を 203.0.113.30:61030 に書き換えてインターネット回線へ。", path: ["pc", "sw", "cpe", "isp", "ix", "saas"], pk: [
      { seg: ["pc", "cpe"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "10.30.0.10", dip: "192.0.2.100", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["cpe", "isp"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:03", sip: "203.0.113.30", dip: "192.0.2.100", ttl: "63", sport: "61030", dport: "443", "回線": "インターネット（ローカルブレイクアウト）", note: "SaaS と見分けたので閉域網ではなくインターネット回線へ。NAPT で送信元の IP とポートが替わる。" },
      { seg: ["isp", "ix"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:22", sip: "203.0.113.30", dip: "192.0.2.100", ttl: "62", sport: "61030", dport: "443", "回線": "インターネット（ローカルブレイクアウト）" },
    ], on: ["pc-3way", "pc-port", "cpe-flow", "cpe-lbo", "cpe-rtable", "cpe-default", "cpe-napt", "cpe-global", "saas-iplist"] },
    /* 11 */ { ip: 6, t: "TCP の SYN が来る。エッジは宛先 2001:db8:100::100 を SaaS と見分け、ローカルブレイクアウトを選ぶ。IPv6 では NAPT をせず、送信元のままインターネット回線へ。", path: ["pc", "sw", "cpe", "isp", "ix", "saas"], pk: [
      { seg: ["pc", "cpe"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:30:1::10", dip: "2001:db8:100::100", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["cpe", "isp"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:03", sip: "2001:db8:30:1::10", dip: "2001:db8:100::100", ttl: "63", sport: "50000", dport: "443", "回線": "インターネット（ローカルブレイクアウト）", note: "ISP から委任されたアドレスなので書き換えずに出せる。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isp", "ix"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:22", sip: "2001:db8:30:1::10", dip: "2001:db8:100::100", ttl: "62", sport: "50000", dport: "443", "回線": "インターネット（ローカルブレイクアウト）" },
    ], on: ["pc-3way", "pc-port", "pc-gua", "cpe-flow", "cpe-lbo", "cpe-default", "saas-iplist"] },
    /* 12 */ { t: "ClientHello が通るとき、エッジは DPI で SNI（app.example.com）を読んで識別を確かめる。支店のファイアウォールと URL フィルタリングも通す。SaaS は証明書を返し、TLS ができる。", path: ["pc", "sw", "cpe", "isp", "ix", "saas"], on: ["pc-tls", "pc-sni", "cpe-appid", "cpe-dpi", "cpe-ech", "cpe-fw", "cpe-stateful", "cpe-urlf", "saas-cert"] },
    /* 13 */ { t: "比べると：検査を支店でせずクラウドに任せるなら、SaaS あてを近い SSE の拠点に通し、SWG・CASB・FWaaS で調べてから出す。SD-WAN と SSE を合わせて SASE と呼ぶ。", path: ["cpe", "isp", "ix", "sse", "saas"], on: ["sse-sase", "sse-swg", "sse-casb", "sse-fwaas", "sse-ztna"] },
    /* 14 */ { ip: 4, t: "次に基幹システム（https://erp.corp.example.jp/、10.10.1.20）を開く。エッジは宛先とポートで基幹系と見分け、DSCP AF31 を付け、SLA を満たしている閉域網を選ぶ。NAPT はしない。", path: ["pc", "sw", "cpe", "pe1"], pk: [
      { seg: ["pc", "cpe"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "10.30.0.10", dip: "10.10.1.20", ttl: "64", sport: "50001", dport: "443", "DSCP": "0" },
      { seg: ["cpe", "pe1"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:02", sip: "10.30.0.10", dip: "10.10.1.20", ttl: "63", sport: "50001", dport: "443", "DSCP": "AF31（26）", "回線": "閉域網", note: "基幹系なので閉域網の側へ。アドレスは書き換えず、DSCP の印だけ付け直す。" },
    ], on: ["cpe-classify", "cpe-marking", "cpe-dscp", "cpe-af", "cpe-aar", "cpe-sla", "pc-ip4hdr"] },
    /* 15 */ { ip: 6, t: "次に基幹システム（2001:db8:10:1::20）を開く。エッジは基幹系と見分け、トラフィッククラスに DSCP AF31 を付けて閉域網を選ぶ。", path: ["pc", "sw", "cpe", "pe1"], pk: [
      { seg: ["pc", "cpe"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:30:1::10", dip: "2001:db8:10:1::20", ttl: "64", sport: "50001", dport: "443", "DSCP": "0" },
      { seg: ["cpe", "pe1"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:02", sip: "2001:db8:30:1::10", dip: "2001:db8:10:1::20", ttl: "63", sport: "50001", dport: "443", "DSCP": "AF31（26）", "回線": "閉域網", note: "IPv6 でも閉域網へ。書き換えるのは MAC・ホップリミット・DSCP だけ。" },
    ], on: ["cpe-classify", "cpe-marking", "cpe-dscp", "cpe-af", "cpe-aar", "cpe-sla", "pc-ip6hdr"] },
    /* 16 */ { t: "那覇の PE が VRF CORP-A で宛先を引き、ラベルを2枚（内側 2001＝VRF、外側 1001＝東京の PE への道）付け、DSCP から TC 3 を決める。P ルーターは出口の1つ手前なので外側を外し（PHP）、東京の PE が内側のラベルで VRF を選んでラベルを外す。", path: ["pe1", "p", "pe2", "hub"], pk: [
      { seg: ["pe1", "p"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:19", "外側ラベル": "1001", "内側ラベル": "2001", "TC": "3", "ラベルTTL": "62", sip: ["10.30.0.10", "2001:db8:30:1::10"], dip: ["10.10.1.20", "2001:db8:10:1::20"], ttl: "62", sport: "50001", dport: "443", note: "PE がラベルを2枚付ける。網の中は IP ではなく外側のラベルを見て運ぶ。" },
      { seg: ["p", "pe2"], dmac: "00:00:5E:00:53:14", smac: "00:00:5E:00:53:13", "外側ラベル": "（PHP で外した）", "内側ラベル": "2001", "TC": "3", "ラベルTTL": "61", sip: ["10.30.0.10", "2001:db8:30:1::10"], dip: ["10.10.1.20", "2001:db8:10:1::20"], ttl: "62", sport: "50001", dport: "443", note: "P ルーターが外側のラベルを外す（PHP）。中の IP ヘッダーには触らない。" },
      { seg: ["pe2", "hub"], dmac: "00:00:5E:00:53:16", smac: "00:00:5E:00:53:15", sip: ["10.30.0.10", "2001:db8:30:1::10"], dip: ["10.10.1.20", "2001:db8:10:1::20"], ttl: "60", sport: "50001", dport: "443", "DSCP": "AF31（26）", note: "内側の 2001 で VRF CORP-A を選び、ラベルを外して IP のまま本社エッジへ。ラベルの TTL を IP に写してから1減らす（写す設定のとき）。" },
    ], on: ["pe1-mplsvpn", "pe1-mpls", "pe1-ler", "pe1-push", "pe1-label", "pe1-lsp", "pe1-tc", "p-lsr", "p-swap", "p-php", "p-ldp", "p-ttl", "pe2-vpnlabel", "pe2-6vpe"] },
    /* 17 */ { t: "本社エッジから基幹サーバーへ。送信元は支店の PC のアドレスのままなので、ACL で支店の範囲を許可して HTTPS の画面を返す。", path: ["hub", "erp"], on: ["erp-acl", "pe1-ipvpn", "pe1-bw"] },
    /* 18 */ { t: "返事は本社エッジが同じポリシーで閉域網を選び、東京の PE、P、那覇の PE を通って支店へ戻る。支店のエッジが PC に渡す。", path: ["erp", "hub", "pe2", "p", "pe1", "cpe", "sw", "pc"], on: ["hub-bgp", "pe2-vrf", "pe1-vrf", "cpe-rtable", "p-mtu"] },
    /* 19 */ { t: "支店の回線の出口が混むと、エッジは閉域網の契約の速さにシェーピングし、LLQ で Web 会議の音声（EF）を先に出し、基幹系（AF31）に帯域を割り当てる。", path: ["cpe"], on: ["cpe-qos", "cpe-shaping", "cpe-llq", "cpe-cbwfq", "cpe-ef", "cpe-af", "pe1-bw"] },
    /* 20 */ { t: "閉域網で工事の影響によりロスが 3% に増え、基幹系の SLA クラス（ロス 1% 以下）を外れる。エッジは基幹系を IPsec のオーバーレイへ移す。元のパケットを ESP で包み、外側のヘッダーを付けてインターネット回線へ。", path: ["pc", "sw", "cpe", "isp", "ix", "hub", "erp"], pk: [
      { seg: ["pc", "cpe"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["10.30.0.10", "2001:db8:30:1::10"], dip: ["10.10.1.20", "2001:db8:10:1::20"], ttl: "64", sport: "50002", dport: "443" },
      { seg: ["cpe", "isp"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:03", sip: ["203.0.113.30", "2001:db8:30::1"], dip: ["198.51.100.1", "2001:db8:10::1"], ttl: "64", "プロトコル": "ESP（50）", "SPI": "0x3001", "中身": ["10.30.0.10 → 10.10.1.20（暗号化）", "2001:db8:30:1::10 → 2001:db8:10:1::20（暗号化）"], "回線": "インターネット（IPsec）", note: "トンネルモードで元のパケットを丸ごと暗号化し、外側のヘッダーを新しく付ける。外からはポート番号も見えない。" },
      { seg: ["ix", "hub"], dmac: "00:00:5E:00:53:18", smac: "00:00:5E:00:53:31", sip: ["203.0.113.30", "2001:db8:30::1"], dip: ["198.51.100.1", "2001:db8:10::1"], ttl: "56", "プロトコル": "ESP（50）", "SPI": "0x3001", "回線": "インターネット（IPsec）", note: "途中のルーターは外側のアドレスだけを見て運ぶ。通った数だけ外側の TTL が減る。" },
      { seg: ["hub", "erp"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:17", sip: ["10.30.0.10", "2001:db8:30:1::10"], dip: ["10.10.1.20", "2001:db8:10:1::20"], ttl: "62", sport: "50002", dport: "443", note: "本社エッジが SPI で SA を引いて復号し、元のパケットに戻して基幹サーバーへ。" },
    ], on: ["cpe-pathsel", "cpe-loss", "cpe-esp", "cpe-tunnelmode", "cpe-mtu", "cpe-mss", "cpe-fec", "hub-term", "hub-mss"] },
    /* 21 */ { t: "閉域網が直り、品質がしばらく SLA に収まり続けると、基幹系は閉域網に戻る。ほかの支店へは本社を通す（ハブアンドスポーク）か、エッジどうしの直接のトンネル（フルメッシュ）で送る。", path: ["cpe", "pe1", "p", "pe2", "hub"], on: ["cpe-pathsel", "cpe-dualhome", "hub-hs", "hub-mesh"] },
    /* 22 */ { t: "情報システム部はオーケストレーターの画面で、支店ごと回線ごとの品質と、アプリごとの通信量を見る。ポリシーを変えれば全支店に一度に配られる。", path: ["orch"], on: ["orch-monitor", "orch-policy", "orch-sdn", "cpe-backhaul"] },
  ],

  faults: [
    {
      id: "ztp-clock", l: "ゼロタッチで設定がもらえない（時計がずれて証明書の検証に失敗）",
      after: 2,
      at: "cpe",
      steps: [
        { t: "エッジの NTP サーバーの設定が本社の社内の NTP（10.10.1.123）になっていた。閉域網の設定はまだないので届かず、エッジの時計は工場出荷のときの日付のまま。", path: ["cpe", "isp"], on: ["cpe-ntp", "cpe-ztp"] },
        { t: "エッジがオーケストレーターへ TLS でつなぐ。届いたサーバーの証明書の有効期間の始まりが、エッジの時計より未来なので「まだ有効でない」と判断し、接続を打ち切る。", path: ["cpe", "isp", "ix", "orch"], on: ["cpe-cert", "orch-auth", "cpe-serial"] },
        { t: "設定もポリシーも届かないので、閉域網もトンネルも上がらない。支店の PC は DHCP でアドレスももらえず、どこにもつながらない。オーケストレーターの画面では、那覇の機器が「未接続」のまま。", path: ["pc", "sw", "cpe"], on: ["cpe-ztp", "orch-monitor"] },
      ],
      check: "エッジのコンソールで時刻と NTP の同期の状態、TLS の失敗のログ（証明書がまだ有効でない）を見る。NTP をインターネットで届くサーバーにし、オーケストレーターの画面でシリアル番号の登録も確かめる。",
    },
    {
      id: "quic-unknown", l: "アプリを見分けられず SaaS が本社経由になる（QUIC がアプリ定義から漏れる）",
      after: 10,
      at: "cpe",
      steps: [
        { t: "ブラウザは SaaS と QUIC（UDP 443）で話し始める。エッジのアプリ定義は「宛先の一覧＋TCP 443」だけで、UDP の通信は SaaS と見分けられない（アプリ不明）。", path: ["pc", "sw", "cpe"], on: ["pc-quic", "cpe-appid", "cpe-flow", "cpe-dpi"] },
        { t: "見分けられない通信には既定のポリシーが当たり、閉域網で本社へ送られる（バックホール）。本社のインターネット出口から SaaS へ出る。", path: ["cpe", "pe1", "p", "pe2", "hub", "ix", "saas"], on: ["cpe-backhaul", "hub-inet", "pe1-bw"] },
        { t: "那覇から東京の本社を回るので遅延が増え、閉域網の帯域も SaaS で埋まる。利用者には「業務アプリの画面が遅い」「同じ時間に基幹システムも重い」と見える。", path: ["pc"], on: ["cpe-delay", "cpe-qos"] },
      ],
      check: "オーケストレーターの画面やエッジのフローの表で、SaaS あての通信が「アプリ不明」になっていないかと、使っている回線を見る。PC で tracert（traceroute）して本社を通るか確かめ、アプリ定義に UDP 443（QUIC）を足すか、QUIC を止めて TCP に戻させる。",
    },
    {
      id: "mtu-failover", l: "オーバーレイに切り替わると大きいパケットだけ落ちる（MTU と ICMP）",
      after: 20,
      at: "hub",
      steps: [
        { t: "閉域網の品質が落ち、基幹系がオーバーレイへ移る。すでに閉域網で張ってあった TCP の接続は MSS 1460 のままで、トンネルの SYN を通っていないので MSS の書き換えは効いていない。", path: ["cpe", "isp", "ix", "hub"], on: ["cpe-pathsel", "cpe-mss", "hub-mss"] },
        { t: "基幹サーバーが 1500 バイトの返事を DF 付きで送る。本社エッジで包むとトンネルの MTU 1400 を超えるので捨て、ICMP の「分割が必要」（IPv6 は Packet Too Big）を返す。", path: ["erp", "hub"], on: ["cpe-mtu", "erp-pmtud", "erp-icmp"] },
        { t: "基幹サーバーの前の ACL が ICMP を許していないので、知らせは届かない。サーバーは同じ大きさで再送を続ける。", path: ["hub", "erp"], on: ["erp-acl", "erp-icmp"] },
        { t: "支店の PC では、基幹システムの画面が途中まで出て固まる。新しく開き直すと MSS 1360 で張られて動くので、「ときどき固まる」と見える。", path: ["pc"], on: ["pc-tcp", "cpe-mss"] },
      ],
      check: "PC から ping -f -l 1372 10.10.1.20（Linux は ping -M do -s 1372）が通り 1373 で落ちるなら、トンネルの MTU 1400 が境目。オーバーレイに切り替わった時刻と固まった時刻を比べる。ACL で ICMP の Type 3 Code 4（IPv6 は Type 2）を通す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP", 6, "優先度の印。PC は 0 で送り、エッジが基幹系に AF31（26）、音声に EF（46）を書く。"], ["ECN", 2, "混雑の通知に使う。"],
        ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17、ESP は 50。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL や DSCP が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "10.30.0.10（ローカルブレイクアウトでは NAPT のあと 203.0.113.30）。"], ["宛先IPアドレス", 32, "SaaS は 192.0.2.100、基幹サーバーは 10.10.1.20。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "上位6ビットが DSCP、下位2ビットが ECN。エッジが基幹系に AF31 を書く。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ESP は 50。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:30:1::10（NAPT はしない）。"], ["宛先IPアドレス", 128, "SaaS は 2001:db8:100::100、基幹サーバーは 2001:db8:10:1::20。"],
      ],
    },
    mpls: {
      title: "MPLS のラベル（1枚分、32 ビット）", src: [RFC(3032, "MPLS のラベルスタック"), RFC(5462, "MPLS の TC 欄")],
      fields: [
        ["ラベル", 20, "網の中の行き先を表す番号。外側（1001）は東京の PE への道、内側（2001）はどの会社の VRF か。"],
        ["TC", 3, "優先度（QoS）に使う欄。もとは EXP と呼ばれていた。DSCP AF31 から 3 を決める。"],
        ["S", 1, "いちばん内側のラベルなら 1。MPLS VPN では内側の VPN のラベルで 1 になる。"],
        ["TTL", 8, "IP の TTL と同じく、ルーターを通るたびに1減らし、ループを防ぐ。"],
      ],
    },
    esp: {
      title: "ESP（トンネルモード、AES-GCM）", src: [RFC(4303, "ESP"), RFC(4106, "ESP の AES-GCM")],
      fields: [
        ["SPI", 32, "どの SA で守ったかを表す番号。本社エッジはこれで鍵を引く。ここでは 0x3001。"],
        ["シーケンス番号", 32, "SA ごとの通し番号。受け手はリプレイを見抜くのに使う。"],
        ["IV", 64, "AES-GCM の初期化ベクトル（8バイト）。パケットごとに変え、平文で送る。"],
        ["ペイロードデータ", 0, "暗号化された元の IP パケット（内側の 10.30.0.10 → 10.10.1.20 から）。"],
        ["パディング", 0, "長さをそろえるための詰め物（0〜255バイト）。暗号化される。"],
        ["パディング長", 8, "パディングのバイト数。暗号化される。"],
        ["次ヘッダー", 8, "中身の種類。トンネルモードでは IPv4 なら 4、IPv6 なら 41。暗号化されるので途中からは見えない。"],
        ["ICV", 128, "改ざんを見つける値（16バイト）。合わなければ受け手は捨てる。"],
      ],
    },
  },
};
