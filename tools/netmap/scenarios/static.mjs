/*
  シナリオ81：宮古島の小さな営業所のルーターは静的ルートで那覇の本社へ送り、光回線が切れると LTE の予備回線に自動で切り替わる

  書き方は web.mjs と同じ（build.mjs が common/netmap/static.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  主役は静的ルート（CCNA 出題範囲 3.3）：ip route の書き方（宛先・マスク・ネクストホップ／出口インタフェース／完全指定）、
  デフォルトルート 0.0.0.0/0 と ::/0、ネットワークルートとホストルート、アドミニストレーティブディスタンス（直結 0・静的 1・OSPF 110）、
  フローティングスタティック（AD 250 の予備）、IP SLA と track（インタフェースが up のまま先で切れても主の経路を外す）、
  show ip route のコード（C・L・S・S*）と最長一致・再帰検索、IPv6 の静的ルート（リンクローカルのネクストホップには出口も書く）。
  予備は LTE の上の GRE over IPsec のトンネル。トンネルの中身（IKE の交渉など）は s2s.mjs、回線品質での切り替えは sdwan.mjs、
  OSPF の動きは ospf.mjs、アドレスの切り方は vlsm.mjs が受け持つので、ここでは深入りしない。

  構成は仮の例：宮古島の営業所（PC 数台）のルーターを、通信事業者の広域イーサネット（光回線）で那覇の本社のルーターと /30 で結ぶ。
  営業所はほかに出口のないスタブネットワークなので、ルーティングプロトコルは使わず静的ルートだけで組む。
  予備は営業所のルーターに内蔵した LTE（固定のグローバル IP アドレスの法人向け契約）と、本社のインターネット回線の間の GRE over IPsec。
  例の値は説明用に予約されたもの（RFC 5737 の 198.51.100.0/24・203.0.113.0/24、RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx）と私設アドレス。

  この例の値
    営業所の LAN     192.168.70.0/24・2001:db8:70:1::/64   PC 192.168.70.10・2001:db8:70:1::10・fe80::10（MAC :10）
    営業所ルーター   Gi0/0（LAN）192.168.70.1・2001:db8:70:1::1・fe80::1（MAC :01）
                     Gi0/1（光回線）10.255.70.2/30・fe80::2（MAC :02）
                     Cellular0/1/0（LTE）198.51.100.70   Tunnel0 10.255.71.2/30
    本社ルーター     Gi0/1（光回線）10.255.70.1/30・fe80::1（MAC :03）  Gi0/0（サーバー LAN）172.16.10.1・2001:db8:10:10::1・fe80::1（MAC :04）
                     Gi0/2（インターネット）203.0.113.10（MAC :05）   Tunnel0 10.255.71.1/30
    本社のサーバー   172.16.10.20/24・2001:db8:10:10::20/64（MAC :20）   本社が使う範囲 172.16.0.0/16

  営業所ルーターの設定（要点）
    ip route 172.16.0.0 255.255.0.0 GigabitEthernet0/1 10.255.70.1 track 1 name FIBER-HQ
    ip route 0.0.0.0 0.0.0.0 GigabitEthernet0/1 10.255.70.1 track 1 name FIBER-DEFAULT
    ip route 0.0.0.0 0.0.0.0 Tunnel0 250 name LTE-BACKUP
    ip route 203.0.113.10 255.255.255.255 Cellular0/1/0
    ip sla 1 → icmp-echo 10.255.70.1 source-interface GigabitEthernet0/1 → frequency 5
    ip sla schedule 1 life forever start-time now    track 1 ip sla 1 reachability → delay up 60
    ipv6 unicast-routing    interface Gi0/1 → ipv6 address fe80::2 link-local
    ipv6 route ::/0 GigabitEthernet0/1 FE80::1    ipv6 route static bfd GigabitEthernet0/1 FE80::1    ipv6 route ::/0 Tunnel0 250
    interface Tunnel0 → tunnel source Cellular0/1/0 → tunnel destination 203.0.113.10 → tunnel protection ipsec profile … → ip mtu 1400 → ip tcp adjust-mss 1360
  本社ルーター（戻り）
    ip route 192.168.70.0 255.255.255.0 GigabitEthernet0/1 10.255.70.2 track 1    ip route 192.168.70.0 255.255.255.0 Tunnel0 250
    ipv6 route 2001:db8:70:1::/64 GigabitEthernet0/1 FE80::2（BFD つき）    ipv6 route 2001:db8:70:1::/64 Tunnel0 250
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CISCO_NH = { label: "Cisco「Configure a Next Hop IP Address for Static Routes」（Document ID 118263、出口だけ・完全指定・再帰・フローティング・AD 255）", href: "https://www.cisco.com/c/en/us/support/docs/dial-access/floating-static-route/118263-technote-nexthop-00.html" };
const CISCO_AD = { label: "Cisco「Understand Administrative Distance」（Document ID 15986、AD の既定値の表）", href: "https://www.cisco.com/c/en/us/support/docs/ip/border-gateway-protocol-bgp/15986-admin-distance.html" };
const CISCO_SEL = { label: "Cisco「Configure Route Selection for Routers」（最長一致と AD）", href: "https://www.cisco.com/c/en/us/support/docs/ip/enhanced-interior-gateway-routing-protocol-eigrp/8651-21.html" };
const CISCO_V6 = { label: "Cisco「IP Routing: Protocol-Independent Configuration Guide, Cisco IOS XE」IPv6 Routing: Static Routing", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/iproute_pi/configuration/xe-16/iri-xe-16-book/ip6-route-static-xe.html" };
const CISCO_SLA = { label: "Cisco「IP SLAs Configuration Guide, Cisco IOS XE」Configuring IP SLAs ICMP Echo Operations", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipsla/configuration/xe-16/sla-xe-16-book/sla-icmp-echo.html" };
const CISCO_EOT = { label: "Cisco「IP Application Services Configuration Guide, Cisco IOS Release 15M&T」Configuring Enhanced Object Tracking", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipapp/configuration/15-mt/iap-15-mt-book/iap-eot.html" };
const CISCO_BFD6 = { label: "Cisco「IP Routing BFD Configuration Guide, Cisco IOS Release 15E」Static Route Support for BFD over IPv6", href: "https://www.cisco.com/en/US/docs/ios-xml/ios/iproute_bfd/configuration/15-e/ip6-bfd-static.html" };
const CISCO_RECUR = { label: "Cisco「The %TUN-5-RECURDOWN Error Message and Flapping EIGRP/OSPF/BGP Neighbors Over a GRE Tunnel」（Document ID 22327）", href: "https://www.cisco.com/c/en/us/support/docs/ip/enhanced-interior-gateway-routing-protocol-eigrp/22327-gre-flap.html" };
const CISCO_MTU = { label: "Cisco「Resolve IPv4 Fragmentation, MTU, MSS, and PMTUD Issues with GRE and IPsec」（Document ID 25885）", href: "https://www.cisco.com/c/en/us/support/docs/ip/generic-routing-encapsulation-gre/25885-pmtud-ipfrag.html" };
const GPP = { label: "3GPP TS 23.401（E-UTRAN のための GPRS の拡張。LTE のコア網と P-GW）", href: "https://www.3gpp.org/DynaReport/23401.htm" };
const WEST = { label: "NTT西日本 報道発表 別紙3「ビジネスイーサ ワイド」の提供（2008年3月、帯域確保型の広域イーサネットと SLA）", href: "https://www.ntt-west.co.jp/news/0803/pdf/080328a_3.pdf" };
const PON = { label: "IEEE 802.3 作業部会（Ethernet。EPON は IEEE 802.3ah で規格化）", href: "https://www.ieee802.org/3/" };

export default {
  id: "static",
  order: 81,
  title: "宮古島の小さな営業所のルーターは静的ルートで那覇の本社へ送り、光回線が切れると LTE の予備回線に自動で切り替わる",
  lead: "営業所のルーターに ip route で本社へのネットワークルートとデフォルトルート（IPv6 は ::/0、ネクストホップはリンクローカルと出口）を書き、LTE のトンネルの宛先にはホストルート、予備には AD 250 のフローティングスタティックを置く。show ip route の C・L・S・S* と最長一致で本社のサーバーへ送り、光回線が途中で切れるとインタフェースは up のままでも IP SLA と track（IPv6 は BFD）が主の経路を外し、GRE over IPsec のトンネルに切り替わる。直れば切り戻る。",
  /* 区間。place は地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "blan", label: "宮古営業所の LAN", place: "miyako", line: 0 },
    { id: "bedge", label: "営業所のルーター", place: "miyako", line: 0 },
    { id: "carrier", label: "通信事業者の回線（光と LTE）", place: "miyako", line: 1 },
    { id: "wan", label: "回線の網（広域イーサネット・モバイル網）", place: "naha", line: 0 },
    { id: "hq", label: "那覇本社のルーター", place: "naha", line: 0 },
    { id: "hsrv", label: "那覇本社のサーバー室", place: "naha", line: 1 },
  ],
  /* 段1の地図。場所は市役所の位置。回線は宮古島〜久米島〜沖縄本島の光海底ケーブルを通る（道すじは仮の例） */
  geo: {
    places: [
      { id: "miyako", label: "宮古島", sub: "営業所（PC とルーター、光回線と LTE）", lon: 125.29489, lat: 24.79006, lab: "below" },
      { id: "naha", label: "沖縄・那覇", sub: "本社のルーターと業務サーバー", lon: 127.6792, lat: 26.2122, lab: "left", dx: 10, dy: -8 },
    ],
    routes: [
      { from: "miyako", to: "naha", pts: [[125.29489, 24.79006], [125.9, 25.3], [126.5, 25.95], [126.8, 26.34], [127.3, 26.3], [127.6792, 26.2122]] },
    ],
    lines: [
      { l: "光海底ケーブル（宮古島〜久米島〜沖縄本島）", kind: "cable", pts: [[125.29489, 24.79006], [125.9, 25.3], [126.5, 25.95], [126.8, 26.34], [127.3, 26.3], [127.6792, 26.2122]] },
      { l: "LTE の電波（予備）", kind: "radio", pts: [[125.29489, 24.79006], [125.36, 24.86]] },
    ],
    sources: [
      { label: "Wikipedia「宮古島市」（市役所の位置 北緯24.79006度・東経125.29489度）", href: "https://ja.wikipedia.org/wiki/%E5%AE%AE%E5%8F%A4%E5%B3%B6%E5%B8%82" },
      { label: "Wikipedia「那覇市」（市役所の位置 北緯26.2122度・東経127.6792度）", href: "https://ja.wikipedia.org/wiki/%E9%82%A3%E8%A6%87%E5%B8%82" },
      { label: "ソフトバンク「沖縄本島、石垣島、宮古島および久米島を結ぶ光海底ケーブルの共同整備事業が完了」（2023年7月、宮古島〜久米島 約260km の YUI と既設の久米島〜沖縄本島）", href: "https://www.softbank.jp/corp/news/press/sbkk/2023/20230713_01" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    CISCO_NH, CISCO_AD, CISCO_SEL, CISCO_V6, CISCO_SLA, CISCO_EOT, CISCO_BFD6, CISCO_RECUR, CISCO_MTU,
    RFC(4861, "IPv6 の近隣探索（8章：静的ルートのネクストホップはリンクローカルで）"), RFC(4291, "IPv6 のアドレスの仕組み"), RFC(4007, "スコープ付きアドレス"),
    RFC(5880, "BFD"), RFC(2784, "GRE"), RFC(4301, "IPsec の仕組み"), RFC(4303, "ESP"), RFC(7296, "IKEv2"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(826, "ARP"), RFC(792, "ICMP"), RFC(9293, "TCP"), GPP,
  ],
  devices: [
    /* ---------------- 宮古営業所の LAN ---------------- */
    {
      id: "pc", l: "PC", full: "営業所の PC", zone: "blan", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "営業所の社員が使うパソコン。宛先が自分のネットワークの外なら、デフォルトゲートウェイ（営業所のルーター）へ渡す。",
      s: [RFC(791, "IPv4"), RFC(4861, "IPv6 の近隣探索")],
      r: "那覇の本社の業務サーバー（172.16.10.20・2001:db8:10:10::20）を HTTPS で開く。どの回線を通るかは PC は知らない。",
      c: [
        {
          id: "pc-addr", l: "IPアドレスの設定", t: false, ly: "L3", v4: "192.168.70.10", v6: "2001:db8:70:1::10",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲（マスクやプレフィックス長）、外へ出るときの出口（デフォルトゲートウェイ）の組。",
          s: [RFC(791, "IPv4"), RFC(4861, "IPv6 の近隣探索")],
          r: "営業所の LAN 192.168.70.0/24（2001:db8:70:1::/64）の1台。本社のサーバーは別のネットワークなので、ゲートウェイへ送る。",
          c: [
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "172.16.10.20 は 192.168.70.0/24 の外と分かる。" },
            { id: "pc-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "上位64ビットが 2001:db8:70:1 と違うので、相手は別のネットワーク。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.70.1", v6: "fe80::1", r: "営業所のルーターの LAN 側。回線が光でも LTE でも、PC の設定は変わらない。", rel: ["b-iproute"] },
            { id: "pc-lla", l: "リンクローカルアドレス", ly: "L3", ip: 6, v: "fe80::10", r: "同じ LAN の中だけで使うアドレス。近隣探索はこれでやり取りする。" },
            { id: "pc-ipconfig", l: "ipconfig", ly: "L3", v: "ipconfig /all", r: "アドレス・マスク・ゲートウェイを確かめる。切り替わっても PC 側の値は何も変わらない。" },
          ],
        },
        { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.70.1 → 00:00:5E:00:53:01", r: "ゲートウェイ 192.168.70.1 の MAC アドレスを尋ねる。", rel: ["sw-table"], c: [
          { id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", r: "答えを覚えておく。回線が LTE に切り替わっても、ゲートウェイは同じなので覚え直さなくてよい。" },
        ] },
        { id: "pc-nd", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "ゲートウェイ fe80::1 の MAC アドレスを近隣要請と近隣広告で調べる。" },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "業務サーバーの 443 番と接続を作る。回線が切り替わる数秒の間に失ったセグメントは、TCP が送り直してくれる。",
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK。光回線の道で行き来して接続ができる。" },
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "宛先は HTTPS の 443 番。PC 側は OS が選んだ 50000 番。" },
            { id: "pc-retx", l: "再送", ly: "L4", r: "切り替えの途中で返事が来なかったセグメントを、待ち時間を延ばしながら送り直す。予備に切り替われば、そのまま続く。" },
            { id: "hdr-tcp", hdr: "tcp" },
          ],
        },
        {
          id: "pc-pkt", l: "カプセル化", ly: "L2",
          r: "HTTP → TLS → TCP → IP → Ethernet の順に包んで送る。トンネルの中では、さらに GRE と ESP と外側の IP で包まれる。",
          rel: ["b-gre"],
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", ly: "L2", r: "宛先 MAC はゲートウェイの 00:00:5E:00:53:01。ルーターを越えるたびに付け替わる。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 192.168.70.10、宛先 172.16.10.20。社内なので NAT はなく、光でも LTE でも変わらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:70:1::10、宛先 2001:db8:10:10::20。トンネルの中でもこの内側のヘッダーはそのまま運ばれる。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        { id: "pc-ping", l: "ping", ly: "L3", v: "ping 172.16.10.20", r: "本社まで届いて帰れるかを確かめる。切り替えの間は何回か「要求がタイムアウトしました」になる。" },
        {
          id: "pc-tracert", l: "traceroute", ly: "L3", v: "tracert 172.16.10.20",
          r: "どの道を通っているかを1ホップずつ見る。2ホップ目が 10.255.70.1 なら光回線、10.255.71.1 なら LTE のトンネル。",
          c: [
            { id: "pc-ttl", l: "TTL", ly: "L3", v: "1, 2, 3 …", r: "TTL を1から増やして送り、0 になったルーターに返事をさせる（IPv6 はホップリミット）。" },
            { id: "pc-texc", l: "Time Exceeded", ly: "L3", r: "TTL が 0 になったルーターが返す ICMP。送り主のアドレスで、通ったルーターが分かる。" },
          ],
        },
      ],
    },
    {
      id: "sw", l: "L2スイッチ", zone: "blan", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "営業所の PC 数台とルーターをつなぐ。",
      c: [{ id: "sw-table", l: "MAC アドレステーブル", ly: "L2", r: "ルーターの MAC 00:00:5E:00:53:01 がどのポートの先にいるかを覚えて、そこだけに出す。" }],
    },

    /* ---------------- 営業所のルーター ---------------- */
    {
      id: "brt", l: "営業所ルーター", full: "宮古営業所のルーター", zone: "bedge", col: 0, row: 1, icon: "router", t: "ルーター",
      r: "このシナリオの主役。ルーティングプロトコルは動かさず、管理者が手で書いた静的ルートだけで本社へ送る。LTE のモジュールも内蔵している。",
      c: [
        {
          id: "b-shint", l: "show ip interface brief", ly: "L2", v: "Gi0/1 10.255.70.2 up/up",
          r: "インタフェースのアドレスと状態の一覧。光回線が途中で切れても、ONU とつながる Gi0/1 は up/up のまま。これが IP SLA を使う理由。",
          rel: ["o-link"],
        },
        {
          id: "b-rt", l: "ルーティングテーブル", ly: "L3",
          r: "宛先ごとに出口とネクストホップを書いた表。手で書いた静的ルートも、条件を満たしたものだけがここに載る。",
          c: [
            {
              id: "b-showroute", l: "show ip route", ly: "L3", ip: 4,
              r: "表の全部を見る。先頭にコードの説明と Gateway of last resort、続いて経路が1行ずつ並ぶ。",
              c: [
                {
                  id: "b-codes", l: "Codes", ly: "L3",
                  r: "行の先頭の文字が、その経路をどこから知ったかを表す。",
                  c: [
                    { id: "b-codeC", l: "コネクテッドルート", ly: "L3", v: "C 10.255.70.0/30 is directly connected, Gi0/1", r: "インタフェースにアドレスを付けると自動で載る。AD 0。" },
                    { id: "b-codeL", l: "ローカルルート", ly: "L3", v: "L 10.255.70.2/32", r: "ルーター自身のアドレスの /32。自分宛てのパケットを受け取るための行。" },
                    { id: "b-codeS", l: "スタティックルート", ly: "L3", v: "S 172.16.0.0/16 [1/0] via 10.255.70.1, Gi0/1", r: "ip route で書いた経路。[1/0] は AD 1・メトリック 0。" },
                    { id: "b-cand", l: "candidate default", ly: "L3", v: "S* 0.0.0.0/0 [1/0] via 10.255.70.1", r: "* はデフォルトの候補の印。静的なデフォルトルートは S* と出る。" },
                  ],
                },
                { id: "b-golr", l: "Gateway of last resort", ly: "L3", v: "is 10.255.70.1 to network 0.0.0.0", r: "どの行にも当たらない宛先の送り先。切り替わると Tunnel0 に変わる。" },
                { id: "b-variably", l: "is subnetted と is variably subnetted", ly: "L3", v: "10.0.0.0/8 is variably subnetted, 4 subnets, 2 masks", r: "/30 の回線と /32 のローカルルートが同じ 10.0.0.0/8 の下に並ぶので、マスクが2種類と出る。" },
                { id: "b-showaddr", l: "show ip route 宛先", ly: "L3", v: "show ip route 172.16.10.20", r: "その宛先にどの行が選ばれるかだけを見る。切り分けでいちばん使う。" },
                { id: "b-showstatic", l: "show ip route static", ly: "L3", r: "S の行だけを見る。書いたのに出ない行は、ネクストホップに届かない・出口が down・track が Down・AD が負けている、のどれか。" },
              ],
            },
            {
              id: "b-lpm", l: "最長一致", ly: "L3",
              r: "172.16.10.20 は 172.16.0.0/16 にも 0.0.0.0/0 にも当たる。プレフィックスの長い /16 を選ぶ。/16 が消えれば /0 に当たる。",
              c: [{ id: "b-prefix", l: "プレフィックス", ly: "L3", v: "/16 ＞ /0", r: "宛先の上位何ビットが一致すればよいか。長いほど細かい経路で、優先される。" }],
            },
            {
              id: "b-ad", l: "アドミニストレーティブディスタンス", ly: "L3", v: "直結 0・静的 1・OSPF 110",
              r: "同じ宛先・同じ長さの経路が別の出どころから来たとき、どれを信じるかの順位。小さいほど優先。本線の 1 と予備の 250 を比べる。",
              c: [
                {
                  id: "b-adtable", l: "AD の既定値", t: false, ly: "L3", v: "C 0・S 1・eBGP 20・EIGRP 90・OSPF 110・RIP 120・iBGP 200・不明 255",
                  d: "経路の出どころごとに Cisco のルーターが決めている信頼の度合いの初期値。直結 0、静的 1、外部 BGP 20、内部 EIGRP 90、OSPF 110、RIP 120、外部 EIGRP 170、内部 BGP 200。255 は信用しない（表に入れない）。",
                  s: [CISCO_AD],
                  r: "予備の AD は、守りたい経路の AD より大きく 255 より小さくする。ここでは 250。",
                  c: [
                    { id: "b-adospf", l: "OSPF", ly: "L3", v: "AD 110", r: "将来、本社と OSPF を動かしても、AD 250 の予備は OSPF の経路にも負けるので邪魔をしない。" },
                    { id: "b-adeigrp", l: "EIGRP", ly: "L3", v: "AD 90（外部 170）", r: "EIGRP の予備にするなら 171 以上にする。250 ならどちらにも負ける。" },
                  ],
                },
                { id: "b-adsel", l: "AD による選択", ly: "L3", r: "本線の S*（AD 1）と予備の S*（AD 250）は宛先も長さも同じ。AD の小さい本線だけが表に入る。" },
                { id: "b-metric", l: "メトリック", ly: "L3", v: "[1/0] の 0", r: "同じプロトコルの中で道を比べる値。静的ルートは 0。AD は出どころどうし、メトリックは同じ出どころの中で比べる。" },
                { id: "b-ad255", l: "AD 255 のスタティックルート", ly: "L3", r: "いちばん弱い予備のつもりで 255 にすると、表に一度も入らず予備にならない。" },
              ],
            },
            { id: "b-recur", l: "再帰検索", ly: "L3", r: "ネクストホップ 10.255.70.1 をもう一度表で引き、直結の 10.255.70.0/30（Gi0/1）に当たって出口が決まる。", c: [
              { id: "b-recstatic", l: "再帰的なスタティックルート", ly: "L3", r: "ネクストホップだけで書いた行は、こうして表をたどって出口を決める。出口も書いた完全指定なら、たどる手間も、別の道に迷い込むおそれもない。" },
            ] },
            { id: "b-fib", l: "FIB", ly: "L3", r: "表から作った転送用の表。再帰検索の結果を前もって入れておき、パケットごとに引き直さずに速く送る。" },
            { id: "b-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを1台越えるごとに1減らす（IPv6 はホップリミット）。" },
            { id: "b-icmpunr", l: "到達不能", ly: "L3", r: "宛先に当たる行が1つもないと、パケットを捨てて送り主に ICMP の到達不能を返す。" },
          ],
        },
        {
          id: "b-iproute", l: "ip route", ly: "L3", ip: 4, v: "ip route 宛先 マスク 行き先 [AD]",
          r: "IPv4 の静的ルートを書くコマンド。マスクは 255.255.0.0 の形で書く。",
          c: [
            { id: "b-netroute", l: "ネットワークルート", ly: "L3", v: "ip route 172.16.0.0 255.255.0.0 Gi0/1 10.255.70.1 track 1", r: "本社が使う 172.16.0.0/16 全体への経路。宛先にはネットワークのアドレスを書く。" },
            { id: "b-default", l: "デフォルトルート（スタティック）", ly: "L3", v: "ip route 0.0.0.0 0.0.0.0 Gi0/1 10.255.70.1 track 1", r: "インターネットも本社経由で出るので、それ以外の宛先も全部本社へ。" },
            {
              id: "b-hostroute", l: "ホストルート", ly: "L3", v: "ip route 203.0.113.10 255.255.255.255 Cellular0/1/0",
              r: "本社のインターネット側 203.0.113.10（トンネルの宛先）だけは LTE から出す。/32 なので最長一致でデフォルトルートより必ず勝つ。",
              rel: ["b-recloop"],
            },
            {
              id: "b-nexthop", l: "ネクストホップ指定", ly: "L3", v: "… 10.255.70.1",
              r: "次のルーター（本社の Gi0/1）のアドレス。IP ヘッダーには書かれず、フレームの宛先 MAC を決めるのに使う。",
              c: [{ id: "b-arpnh", l: "ARP", ly: "L2", v: "10.255.70.1 → 00:00:5E:00:53:03", r: "ネクストホップの MAC を ARP で調べ、フレームの宛先にする。" }],
            },
            { id: "b-exitif", l: "出口インタフェース指定", ly: "L3", v: "… Cellular0/1/0", r: "LTE は相手が1つのポイントツーポイントなので、出口だけで書ける。イーサネットでは宛先ごとに ARP を出すので勧められない。" },
            { id: "b-full", l: "完全指定のスタティックルート", ly: "L3", v: "… GigabitEthernet0/1 10.255.70.1", r: "出口とネクストホップの両方を書く。イーサネットの Gi0/1 ではこの形が勧められる。" },
            { id: "b-recfail", l: "再帰による切り替えの失敗", ly: "L3", r: "ネクストホップだけで書くと、別の経路で 10.255.70.1 に届いてしまえば本線が残る。出口も書けば防げる。" },
            { id: "b-name", l: "name", ly: "L3", v: "name FIBER-DEFAULT", r: "行ごとに目的の名前を付ける。動きは変わらないが、running-config で本線と予備を見分けやすい。" },
            { id: "b-permanent", l: "permanent", ly: "L3", r: "付けると出口が down でも経路が消えず、予備に切り替わらない。track と一緒には書けない。" },
            { id: "b-stub", l: "スタブネットワーク", ly: "L3", r: "営業所は出口が本社への1方向だけ。ルーティングプロトコルを動かさず、静的ルートとデフォルトルートで足りる。" },
            { id: "b-dynamic", l: "ダイナミックルーティング", ly: "L3", r: "OSPF などで経路を自動で覚える方式。拠点が増えたら考えるが、2台なら静的ルートのほうが単純で軽い。" },
            { id: "b-showrun", l: "show running-config | include ip route", ly: "L3", r: "書いた設定そのものを見る。表に出ない行も、ここには並ぶ。" },
          ],
        },
        {
          id: "b-v6route", l: "ipv6 route", ly: "L3", ip: 6, v: "ipv6 route 宛先/長さ 行き先 [AD]",
          r: "IPv6 の静的ルートを書くコマンド。宛先はプレフィックス長で書く。行き先の書き方は IPv4 と同じ3通り。",
          c: [
            { id: "b-unirt", l: "ipv6 unicast-routing", ly: "L3", r: "これを入れないと、IPv6 のパケットをルーターとして転送しない。" },
            { id: "b-v6default", l: "IPv6 のデフォルトルート", ly: "L3", v: "ipv6 route ::/0 GigabitEthernet0/1 FE80::1", r: "::/0 は 0.0.0.0/0 の IPv6 版。本社のサーバーもインターネットもこの1本で本社へ。" },
            {
              id: "b-llnh", l: "リンクローカルアドレスのネクストホップ", ly: "L3", v: "Gi0/1 FE80::1",
              r: "本社の Gi0/1 の fe80::1 を次のルーターにする。営業所の LAN 側の自分も fe80::1 なので、アドレスだけでは向きが決まらない。出口を必ず一緒に書く。",
              c: [
                { id: "b-lla", l: "リンクローカルアドレス", ly: "L3", v: "fe80::/10", r: "どのリンクにも同じ範囲がある、そのリンクの中だけのアドレス。RFC 4861 は静的ルートのネクストホップにこれを使うよう求めている。" },
                { id: "b-v6ll", l: "ipv6 address link-local", ly: "L3", v: "ipv6 address fe80::2 link-local", r: "Gi0/1 のリンクローカルを覚えやすい fe80::2 に決める。本社の戻りの経路はこれを指す。" },
                {
                  id: "b-ncache", l: "近隣キャッシュ", ly: "L3", v: "FE80::1  0000.5e00.5303  REACH  Gi0/1",
                  r: "fe80::1 の MAC が Gi0/1 の行に入って初めて、本社へフレームを送れる。",
                  c: [
                    { id: "b-ns", l: "NS", tc: ["ccna"], ly: "L3", r: "Gi0/1 から fe80::1 の MAC を尋ねる近隣要請。" },
                    { id: "b-na", l: "NA", tc: ["ccna"], ly: "L3", r: "本社のルーターが MAC を返す近隣広告。ルーターなので R フラグが立つ。" },
                  ],
                },
              ],
            },
            { id: "b-showv6", l: "show ipv6 route static", ly: "L3", v: "S ::/0 [1/0] via FE80::1, GigabitEthernet0/1", r: "IPv6 の S の行だけを見る。via の次の行に出口が出る。" },
          ],
        },
        {
          id: "b-float", l: "フローティングスタティックルート", ly: "L3", v4: "ip route 0.0.0.0 0.0.0.0 Tunnel0 250", v6: "ipv6 route ::/0 Tunnel0 250",
          r: "AD 250 の予備のデフォルトルート。本線（AD 1）がある間は表に入らず浮いていて、本線が消えたときだけ表に入る。",
          rel: ["b-tunnel"],
          c: [
            { id: "b-primary", l: "本線の経路", ly: "L3", r: "光回線を通る AD 1 の S と S*。track（IPv6 は BFD）が Down になると表から外れる。" },
            { id: "b-adset", l: "AD の指定", ly: "L3", v: "行の最後の 250", r: "ip route の最後に数字を書くと、その行の AD になる。書かなければ 1。" },
            { id: "b-failback", l: "切り戻り", ly: "L3", r: "本線が戻れば AD の小さい本線が勝ち、予備はまた隠れる。" },
            { id: "b-ecmp", l: "ECMP", ly: "L3", r: "予備に AD を付け忘れて両方 1 にすると、光と LTE に分けて流れてしまう。予備にしたいなら AD を変える。" },
          ],
        },
        {
          id: "b-sla", l: "IP SLA", ly: "L3", ip: 4, v: "ip sla 1 → icmp-echo 10.255.70.1 source-interface Gi0/1",
          r: "ルーター自身が本社の Gi0/1 へ5秒ごとに ping を打って、届くかを測る。宛先は直結の 10.255.70.1 なので、切り替えのあとも光回線の側に打ち続ける。",
          c: [
            { id: "b-icmp", l: "ICMP", ly: "L3", v: "エコー要求 → エコー応答", r: "IP SLA は ICMP のエコーを使う。返事が来れば OK、来なければ Timeout。" },
            { id: "b-freq", l: "frequency", t: false, ly: "L3", v: "frequency 5", d: "IP SLA の操作を何秒ごとにくり返すかを決めるコマンド。", s: [CISCO_SLA], r: "5秒ごとに測る。短いほど早く気づくが、回線に流れる測定の量が増える。" },
            { id: "b-timeout", l: "timeout", t: false, ly: "L3", v: "timeout 1000（ミリ秒）", d: "IP SLA の操作が返事を待つ時間（ミリ秒）を決めるコマンド。この間に返事がなければ失敗とみなす。", s: [CISCO_SLA], r: "1秒待って返事がなければ、その回は失敗。" },
            { id: "b-srcif", l: "source-interface", t: false, ly: "L3", v: "source-interface GigabitEthernet0/1", d: "IP SLA の ICMP エコーの送信元に使うインタフェース（そのアドレス）を決めるオプション。", s: [CISCO_SLA], r: "送信元を光回線側の 10.255.70.2 にする。本社からの返事も光回線の側に戻る。" },
            { id: "b-threshold", l: "threshold", t: false, ly: "L3", v: "threshold 500（ミリ秒）", d: "IP SLA の測定で、応答にかかった時間の上限（ミリ秒）を決めるコマンド。超えると結果は OverThreshold になる。", s: [CISCO_SLA, CISCO_EOT], r: "返事が500ミリ秒より遅いと OverThreshold。reachability で見る track は、それでも Up のまま。" },
            { id: "b-schedule", l: "ip sla schedule", t: false, ly: "L3", v: "ip sla schedule 1 life forever start-time now", d: "設定した IP SLA の操作をいつ始め、いつまで続けるかを決めるコマンド。これを書かないと測定は始まらない。", s: [CISCO_SLA], r: "今すぐ始めて、ずっと続ける。" },
            {
              id: "b-track", l: "track", ly: "L3", v: "track 1 ip sla 1 reachability",
              r: "IP SLA の結果を Up／Down の状態にする。ip route の最後の track 1 で、その行は track が Up の間だけ表に入る。",
              c: [
                { id: "b-reach", l: "reachability と state", ly: "L3", r: "reachability は返事が遅い（OverThreshold）ときも Up のまま。切り替えは届くかどうかだけで決める。" },
                { id: "b-delay", l: "delay", t: false, ly: "L3", v: "delay up 60", d: "track の状態が変わってから、それを経路などに知らせるまで待つ秒数を決めるコマンド。up と down に別々に付けられる。", s: [CISCO_EOT], r: "光回線が直っても60秒は様子を見てから本線に戻す。不安定な回線で行ったり来たりしないため。" },
                { id: "b-showtrack", l: "show track", t: false, ly: "L3", v: "Track 1 IP SLA 1 reachability  Reachability is Down", d: "track の状態（Up／Down）と、変わった回数・時刻、どの経路がその track を使っているかを表示するコマンド。", s: [CISCO_EOT], r: "切り替えが起きたか、いつ起きたかを確かめる。" },
              ],
            },
            { id: "b-blackhole", l: "ブラックホール", ly: "L3", r: "track がないと、先で切れていても本線が表に残り、パケットは光回線の側へ出て黙って消える。" },
          ],
        },
        {
          id: "b-bfd", l: "BFD", ly: "L3", ip: 6, v: "ipv6 route static bfd GigabitEthernet0/1 FE80::1",
          r: "IPv6 の本線は、本社のルーターと BFD を張って見張る。BFD のセッションが Down になると、そのネクストホップを使う ::/0 が表から外れる。両側に設定が要る。",
          c: [
            {
              id: "b-bfdtime", l: "検出時間", t: false, ly: "L3", v: "300 ms × 3 ＝ 0.9 秒",
              d: "BFD で相手から制御パケットが届かなくなってから、セッションを Down とみなすまでの時間。相手と決めた送信の間隔に倍数（multiplier）を掛けたもの。",
              s: [RFC(5880, "BFD")],
              r: "bfd interval 300 min_rx 300 multiplier 3 なら、0.9 秒届かなければ切れたとみなす。IP SLA の5秒より早い。",
            },
          ],
        },
        {
          id: "b-tunnel", l: "トンネルインタフェース", ly: "L3", v: "Tunnel0 10.255.71.2/30",
          r: "LTE の上に張った本社への仮想の回線。予備のフローティングスタティックの出口になる。相手は1つなので出口だけで書ける。",
          c: [
            {
              id: "b-tsrc", l: "tunnel source と destination", t: false, ly: "L3", v: "source Cellular0/1/0 → destination 203.0.113.10",
              d: "トンネルの外側の IP ヘッダーに入れる送信元と宛先を決めるトンネルインタフェースのコマンド。宛先へ届く経路がないと、トンネルは up にならない。",
              s: [RFC(2784, "GRE"), CISCO_RECUR],
              r: "外側の送信元は LTE の 198.51.100.70、宛先は本社のインターネット側 203.0.113.10。",
              c: [
                {
                  id: "b-recloop", l: "トンネルの再帰ルーティング", t: false, ly: "L3",
                  d: "トンネルの宛先へ行く経路がそのトンネル自身を指してしまう状態。外側のパケットをまたトンネルに入れることになるので、Cisco のルーターは %TUN-5-RECURDOWN を出してトンネルを止める。",
                  s: [CISCO_RECUR],
                  r: "203.0.113.10 をデフォルトルートで引くと、切り替えのあとは Tunnel0 自身に当たってしまう。/32 のホストルートで LTE に固定して防ぐ。",
                },
              ],
            },
            {
              id: "b-gre", l: "GRE over IPsec", ly: "L3",
              r: "GRE で内側の IPv4 も IPv6 も包み、その GRE を IPsec の ESP で暗号化する。インターネットを通っても中身は読まれない。",
              c: [
                { id: "b-grehdr", l: "GRE", ly: "L3", v: "プロトコル番号 47", r: "内側のパケットの種類（IPv4・IPv6）を表す4バイトのヘッダーを付ける。", c: [{ id: "hdr-gre", hdr: "gre" }] },
                { id: "b-esp", l: "ESP", ly: "L3", v: "プロトコル番号 50・SPI 0x00007001", r: "GRE ごと暗号化し、改ざんを見つける値を付ける。外から見えるのは外側の IP と SPI だけ。", c: [
                  { id: "b-tmode", l: "トンネルモード", ly: "L3", r: "GRE がもう外側の IP ヘッダーを付けているので、ここでは IPsec をトンネルモードではなくトランスポートモードにして、IP ヘッダー1つ分（20バイト）を節約する。" },
                  { id: "hdr-esp", hdr: "esp" },
                ] },
                { id: "b-natt", l: "NAT トラバーサル", ly: "L4", r: "LTE が事業者の NAT の内側の私設アドレスなら、ESP を UDP 4500 に包んで通す。ここは固定のグローバル IP アドレスなので ESP のまま。" },
                { id: "b-ike", l: "IKE", ly: "L3", v: "IKEv2（UDP 500）", r: "LTE がつながると、本社と鍵と暗号の方式を決めておく。予備の道はふだんから張っておく。", c: [{ id: "b-ikesa", l: "IKE SA", ly: "L3", r: "鍵を交換するための守られた通り道。この中で ESP の SA を作る。" }] },
              ],
            },
            {
              id: "b-mtu", l: "MTU", ly: "L3", v: "ip mtu 1400",
              r: "外側の IP・ESP・GRE の分だけ中に入る大きさが減る。トンネルの MTU を小さめの 1400 にしておく。",
              c: [{ id: "b-mss", l: "ip tcp adjust-mss", ly: "L4", v: "ip tcp adjust-mss 1360", r: "通る SYN の MSS を 1360 に書き換え、PC とサーバーに大きすぎるセグメントを作らせない。", c: [
                { id: "b-mssval", l: "MSS", ly: "L4", v: "1460 → 1360", r: "TCP の1セグメントに入れるデータの上限。トンネルの MTU 1400 から IP と TCP の40バイトを引いた 1360 にする。" },
              ] }],
            },
            {
              id: "b-lte", l: "LTE", ly: "L2", v: "Cellular0/1/0",
              r: "ルーターに内蔵した LTE のモジュール。ルーターから見ると、相手が1つのポイントツーポイントのインタフェースになる。",
              c: [
                { id: "b-sim", l: "SIMカード", ly: "L2", r: "法人向けの契約の SIM。差しておけば、ふだんは通信しなくてもいつでもつながる。" },
                { id: "b-lteip", l: "グローバル IP アドレス", ly: "L3", v: "198.51.100.70", r: "LTE の契約でもらう固定のアドレス。本社はこのアドレスをトンネルの相手として待つ。" },
              ],
            },
          ],
        },
      ],
    },

    /* ---------------- 通信事業者の回線（宮古島） ---------------- */
    {
      id: "onu", l: "ONU", full: "ONU（光回線終端装置）", zone: "carrier", col: 0, row: 0, icon: "plug-connected", t: "回線接続装置",
      r: "営業所に置かれた光回線の終端装置。ルーターの Gi0/1 はここに Ethernet でつながる。",
      c: [
        { id: "o-ftth", l: "FTTH", ly: "L2", r: "建物まで光ファイバを引き込む方式。ONU が光と電気の信号を変換する。" },
        {
          id: "o-link", l: "リンクの状態", t: false, ly: "L2", v: "Gi0/1 は up/up のまま",
          d: "Ethernet でつながった2台の間で信号が通じているかどうか。分かるのは直接つながった相手との間だけで、その先の回線が切れても変わらない。",
          s: [PON],
          r: "切れたのが海底ケーブルや局の先なら、ルーターと ONU の間はつながったまま。インタフェースの状態だけでは切れたと分からない。",
        },
      ],
    },
    {
      id: "enb", l: "LTE 基地局", zone: "carrier", col: 1, row: 0, icon: "antenna", t: "基地局",
      r: "営業所のルーターの LTE と電波でつながる。ふだんは IKE の維持の分だけ、切り替わると業務の通信が全部ここを通る。",
      c: [{ id: "e-bw", l: "帯域", ly: "L2", r: "LTE は光回線より帯域が狭く、混み具合で速さも変わる。予備の間は大きなファイルの送受信を控える。" }],
    },

    /* ---------------- 回線の網（那覇） ---------------- */
    {
      id: "wan", l: "広域イーサネット", full: "広域イーサネットの網（光回線）", zone: "wan", col: 0, row: 0, icon: "topology-ring", t: false,
      d: "通信事業者が拠点どうしを Ethernet のまま（L2 で）つなぐ閉域のサービス。利用者は拠点のルーターどうしを同じネットワークのように直接つなげる。",
      s: [WEST],
      r: "宮古の Gi0/1 と那覇の Gi0/1 を、同じ 10.255.70.0/30 の線のようにつなぐ本線。途中で MAC は変わらない。",
      c: [
        { id: "w-fiber", l: "光ファイバケーブル", ly: "L2", r: "宮古島〜久米島〜沖縄本島の海底ケーブルを通る。工事や災害で切れると、両端のルーターのポートは up のまま通信だけが止まる。" },
        { id: "w-p2p", l: "ポイントツーポイント", ly: "L3", v: "10.255.70.0/30（.1 本社・.2 営業所）", r: "相手が1台だけの回線なので、アドレスは2つあれば足りる /30。" },
        { id: "w-sla", l: "SLA", ly: "L2", r: "事業者が約束する稼働率や復旧の時間。約束があっても切れることはあるので、予備の回線を用意する（IP SLA の SLA も同じ言葉から）。" },
        { id: "w-ipvpn", l: "IP-VPN", ly: "L3", r: "事業者の網がルーティングするサービス。広域イーサネットは L2 なので、経路は利用者のルーターが自分で決める（ここでは静的ルート）。" },
      ],
    },
    {
      id: "mob", l: "モバイル網", full: "LTE のモバイル網とインターネット", zone: "wan", col: 0, row: 1, icon: "cloud-network", t: false,
      d: "携帯電話の事業者のコア網。基地局から来た通信を、出入り口の装置（P-GW）からインターネットなどの外のネットワークへ出す。",
      s: [GPP],
      r: "営業所の 198.51.100.70 から本社の 203.0.113.10 への ESP のパケットを運ぶ。外側の IP しか見ないので、中身は分からない。",
      c: [
        { id: "m-pgw", l: "P-GW", t: false, ly: "L3", d: "LTE のコア網の、外のネットワークとの出入り口になる装置。端末（ここではルーターの LTE）に IP アドレスを割り当て、通信を外へ出す。", s: [GPP], r: "営業所の LTE に 198.51.100.70 を割り当て、インターネットへ出す。" },
        { id: "m-hop", l: "途中のルーター", t: false, ly: "L3", d: "インターネットの中で、宛先の IP アドレスを見て次へ渡していくルーターの列。何台通るかは道によって変わる。", s: [RFC(791, "IPv4")], r: "外側の IP ヘッダーの TTL だけが減る。内側のパケットは暗号の中なので触れない。" },
      ],
    },

    /* ---------------- 那覇本社 ---------------- */
    {
      id: "hrt", l: "本社ルーター", full: "那覇本社のルーター", zone: "hq", col: 0, row: 1, icon: "router", t: "ルーター",
      r: "営業所への戻りの経路を持ち、光回線の終点とトンネルの受け口の両方になる。",
      c: [
        {
          id: "h-static", l: "スタティックルート", full: "本社の戻りの静的ルート", ly: "L3", v4: "ip route 192.168.70.0 255.255.255.0 Gi0/1 10.255.70.2 track 1", v6: "ipv6 route 2001:db8:70:1::/64 Gi0/1 FE80::2",
          r: "営業所の LAN への戻り。本社側も、光回線の先が切れたら外れるように track（IPv6 は BFD）を付ける。",
          c: [
            { id: "h-return", l: "戻りの経路", ly: "L3", r: "静的ルートは書いたルーターにしか効かない。営業所だけ切り替えても、返事の道が古いままだと届かない。" },
            { id: "h-asym", l: "非対称ルーティング", ly: "L3", r: "行きは LTE、帰りは光回線のように道が分かれた状態。帰り道が切れていれば通信は成り立たない。" },
          ],
        },
        { id: "h-float", l: "フローティングスタティックルート", full: "本社の予備の戻り", ly: "L3", v4: "ip route 192.168.70.0 255.255.255.0 Tunnel0 250", v6: "ipv6 route 2001:db8:70:1::/64 Tunnel0 250", r: "本線の戻りが外れたら、営業所の LAN 宛ては Tunnel0 へ。" },
        {
          id: "h-sla", l: "IP SLA", full: "本社側の IP SLA", ly: "L3", ip: 4, v: "icmp-echo 10.255.70.2 source-interface Gi0/1",
          r: "本社からも営業所の Gi0/1 へ ping を打ち、届かなくなったら戻りの本線を外す。",
          c: [{ id: "h-track", l: "track", full: "本社側の track", ly: "L3", v: "track 1 ip sla 1 reachability", r: "営業所と同じ形。両側が同じころに切り替わる。" }],
        },
        { id: "h-bfd", l: "BFD", full: "本社側の BFD", ly: "L3", ip: 6, v: "ipv6 route static bfd GigabitEthernet0/1 FE80::2", r: "営業所と BFD のセッションを張る相手。片側だけでは BFD は動かない。" },
        {
          id: "h-tunnel", l: "トンネルインタフェース", full: "本社の Tunnel0（受け口）", ly: "L3", v: "source Gi0/2 → destination 198.51.100.70",
          r: "インターネット側で営業所の LTE からの GRE over IPsec を受け、暗号を解いて中身を取り出す。",
          c: [
            { id: "h-global", l: "グローバル IP アドレス", ly: "L3", v: "203.0.113.10", r: "本社のインターネット回線のアドレス。営業所はここへのホストルートを LTE に向けている。" },
            { id: "h-decap", l: "カプセル化の解除", t: false, ly: "L3", d: "トンネルの終点で、外側の IP ヘッダーや GRE・ESP などの包みを外し、中の元のパケットを取り出すこと。", s: [RFC(2784, "GRE"), RFC(4303, "ESP")], r: "ESP を解いて GRE を外すと、宛先 172.16.10.20 の元のパケットが出てくる。" },
          ],
        },
        { id: "h-lan", l: "直結ネットワーク", full: "本社のサーバー LAN", ly: "L3", v4: "C 172.16.10.0/24（Gi0/0 172.16.10.1）", v6: "C 2001:db8:10:10::/64（Gi0/0）", r: "サーバーへは直結の行で届ける。光でも LTE でも、ここから先は同じ。" },
        { id: "h-show", l: "show ip route 宛先", full: "本社で戻りの経路を確かめる", ly: "L3", v4: "show ip route 192.168.70.10", v6: "show ipv6 route 2001:db8:70:1::10", r: "営業所の PC 宛てに本社がどの行を選ぶかを見る。切り替えのあとは Tunnel0 を指しているはず。" },
        { id: "h-redund", l: "回線の冗長化", ly: "L2", r: "種類の違う回線（光と LTE）を組み合わせ、同じ原因で両方が止まりにくくする。LTE は遅く遅延も大きいので、予備に回す。" },
      ],
    },
    {
      id: "srv", l: "業務サーバー", full: "本社の業務サーバー", zone: "hsrv", col: 0, row: 1, icon: "server", t: false,
      v4: "172.16.10.20", v6: "2001:db8:10:10::20",
      d: "社内の業務システム（受発注や在庫の画面など）を動かすサーバー。社員は Web ブラウザで開く。",
      s: [RFC(9293, "TCP")],
      r: "営業所の PC からの HTTPS を受ける。どの回線を通って来たかは、サーバーからは分からない。",
      c: [
        { id: "s-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "業務システムの画面を TLS で暗号化して返す。", c: [
          { id: "s-tls", l: "TLS", ly: "TLS", r: "PC とサーバーの間の暗号化。トンネルの IPsec とは別の層なので、LTE の間は二重に暗号化される。" },
        ] },
        {
          id: "s-addr", l: "IPアドレスの設定", full: "サーバーの IP アドレスの設定", t: false, ly: "L3", v4: "172.16.10.20/24", v6: "2001:db8:10:10::20/64",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲（マスクやプレフィックス長）、外へ出るときの出口（デフォルトゲートウェイ）の組。",
          s: [RFC(791, "IPv4"), RFC(4861, "IPv6 の近隣探索")],
          r: "返事の宛先 192.168.70.10 は自分のネットワークの外なので、ゲートウェイへ渡す。",
          c: [
            { id: "s-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "192.168.70.10 は 172.16.10.0/24 の外と分かる。" },
            { id: "s-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "2001:db8:70:1::10 は上位64ビットが違うので、別のネットワーク。" },
            { id: "s-gw", l: "デフォルトゲートウェイ", full: "サーバーのデフォルトゲートウェイ", ly: "L3", v4: "172.16.10.1", v6: "fe80::1", r: "本社ルーターの Gi0/0。戻りの経路はそこで決まる。" },
          ],
        },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "sw"], ["sw", "brt"], ["brt", "onu"], ["onu", "wan"], ["wan", "hrt"],
    ["brt", "enb"], ["enb", "mob"], ["mob", "hrt"], ["hrt", "srv"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { ip: 4, t: "営業所のルーターの Gi0/1 を光回線の ONU につなぎ、10.255.70.2/30 を付ける。show ip interface brief で up/up。表に直結の C 10.255.70.0/30 と自分の L 10.255.70.2/32 が載る。", path: ["brt", "onu", "wan", "hrt"], on: ["b-shint", "b-codeC", "b-codeL", "o-ftth", "w-p2p", "w-fiber"] },
    /* 1 */ { ip: 6, t: "ipv6 unicast-routing を入れ、Gi0/1 に ipv6 address fe80::2 link-local。本社の Gi0/1 は fe80::1。LAN 側の営業所ルーターも fe80::1 だが、リンクが違うので重なってよい。", path: ["brt", "onu", "wan", "hrt"], on: ["b-unirt", "b-v6ll", "b-lla", "w-fiber"] },
    /* 2 */ { ip: 4, t: "本線の静的ルートを書く。本社の 172.16.0.0/16 へのネットワークルートと、それ以外へのデフォルトルート。どちらも出口 Gi0/1 とネクストホップ 10.255.70.1 の完全指定に、track 1 と名前を付ける。", path: ["brt"], on: ["b-iproute", "b-netroute", "b-default", "b-full", "b-nexthop", "b-name", "b-primary", "b-stub", "b-dynamic"] },
    /* 3 */ { ip: 6, t: "ipv6 route ::/0 GigabitEthernet0/1 FE80::1。ネクストホップがリンクローカルなので、出口を書かないとどのリンクの fe80::1 か決まらない。", path: ["brt"], on: ["b-v6route", "b-v6default", "b-llnh", "b-lla", "b-primary"] },
    /* 4 */ { ip: 4, t: "ip sla 1 で本社の 10.255.70.1 へ5秒ごとに ICMP エコーを打ち、ip sla schedule で始める。track 1 ip sla 1 reachability で結果を Up／Down にし、delay up 60 で戻りを待たせる。", path: ["brt", "onu", "wan", "hrt"], on: ["b-sla", "b-icmp", "b-srcif", "b-freq", "b-timeout", "b-threshold", "b-schedule", "b-track", "b-reach", "b-delay", "w-sla"] },
    /* 5 */ { ip: 6, t: "IPv6 の本線は ipv6 route static bfd Gi0/1 FE80::1 で、本社のルーターと BFD を張る。本社にも営業所 fe80::2 向けに同じ設定。300 ミリ秒ごとに送り合い、3回途切れたら切れたとみなす。", path: ["brt", "onu", "wan", "hrt"], on: ["b-bfd", "b-bfdtime", "h-bfd"] },
    /* 6 */ { t: "LTE（Cellular0/1/0）がつながり、固定の 198.51.100.70 をもらう。Tunnel0 の送信元を Cellular0/1/0、宛先を本社の 203.0.113.10 にし、IKE で鍵を決めて GRE を IPsec で守る。予備の道はふだんから張っておく。", path: ["brt", "enb", "mob", "hrt"], on: ["b-lte", "b-sim", "b-lteip", "b-tunnel", "b-tsrc", "b-gre", "b-ike", "b-ikesa", "b-tmode", "b-natt", "m-pgw", "h-tunnel", "h-global", "e-bw"] },
    /* 7 */ { ip: 4, t: "トンネルの宛先 203.0.113.10 には /32 のホストルートを書き、出口を Cellular0/1/0 だけにする。LTE はポイントツーポイントなので出口だけでよい。これがないと、切り替えのあと宛先がトンネル自身に当たってしまう。", path: ["brt", "enb"], on: ["b-hostroute", "b-exitif", "b-recloop", "b-lpm"] },
    /* 8 */ { t: "Tunnel0 に ip mtu 1400 と ip tcp adjust-mss 1360。外側の IP・ESP・GRE の分だけ中に入る大きさが減るので、TCP のセグメントを小さめにさせる。", path: ["brt"], on: ["b-mtu", "b-mss", "b-mssval"] },
    /* 9 */ { ip: 4, t: "予備のフローティングスタティック ip route 0.0.0.0 0.0.0.0 Tunnel0 250。本線の S* と宛先も長さも同じなので AD で比べ、1 の本線だけが表に入る。250 は OSPF の 110 にも負ける。", path: ["brt"], on: ["b-float", "b-adset", "b-ad", "b-adtable", "b-adsel", "b-adospf", "b-adeigrp", "b-ecmp"] },
    /* 10 */ { ip: 6, t: "IPv6 も ipv6 route ::/0 Tunnel0 250。本線の ::/0（AD 1）が表にある間は入らない。", path: ["brt"], on: ["b-float", "b-adset", "b-ad", "b-adsel"] },
    /* 11 */ { t: "本社にも戻りの経路を書く。営業所の LAN へ Gi0/1 の本線（IPv4 は track、IPv6 は BFD つき）と、Tunnel0 への AD 250 の予備。静的ルートは書いたルーターにしか効かない。", path: ["hrt"], on: ["h-static", "h-return", "h-float", "h-sla", "h-track", "h-bfd"] },
    /* 12 */ { ip: 4, t: "show ip route を見る。C と L に加え、S 172.16.0.0/16 [1/0] と S* 0.0.0.0/0 [1/0] via 10.255.70.1。Gateway of last resort は 10.255.70.1。AD 250 の予備は出ていない。", path: ["brt"], on: ["b-rt", "b-showroute", "b-codes", "b-codeC", "b-codeL", "b-codeS", "b-cand", "b-golr", "b-variably", "b-showstatic", "b-metric", "b-showrun"] },
    /* 13 */ { ip: 6, t: "show ipv6 route static では S ::/0 [1/0] via FE80::1, GigabitEthernet0/1 の1本だけ。", path: ["brt"], on: ["b-showv6", "b-v6default"] },
    /* 14 */ { t: "PC で業務システムを開く。宛先 172.16.10.20（2001:db8:10:10::20）は自分のネットワークの外なので、ゲートウェイの営業所ルーターへ送る。", path: ["pc"], on: ["pc-addr", "pc-mask", "pc-prefix", "pc-gw", "pc-ipconfig", "pc-tcp", "pc-port", "s-https"] },
    /* 15 */ { ip: 4, t: "ゲートウェイ 192.168.70.1 の MAC を ARP のブロードキャストで尋ね、答えを覚える。", path: ["pc", "sw", "brt", "sw", "pc"], pk: [
      { seg: ["pc", "brt"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:10", "ARP の問い": "192.168.70.1 の MAC は？", "送信元IP（ARP）": "192.168.70.10", note: "ブロードキャストなので宛先 MAC は全部1。スイッチは全ポートに出す。" },
      { seg: ["brt", "pc"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:01", "ARP の答え": "192.168.70.1 は 00:00:5E:00:53:01", note: "答えは PC にだけユニキャストで返る。" },
    ], on: ["pc-arp", "pc-arpcache", "sw-table"] },
    /* 16 */ { ip: 6, t: "ゲートウェイ fe80::1 の MAC を、PC のリンクローカル fe80::10 から近隣要請で尋ね、近隣広告で答えをもらう。", path: ["pc", "sw", "brt", "sw", "pc"], on: ["pc-nd", "pc-lla", "sw-table"] },
    /* 17 */ { ip: 4, t: "SYN を送る。営業所ルーターで宛先 172.16.10.20 は /16 にも /0 にも当たり、最長一致で /16。ネクストホップを再帰検索して Gi0/1 へ、ARP で引いた本社の MAC に付け替え TTL を1減らす。", path: ["pc", "sw", "brt", "onu", "wan", "hrt", "srv"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "192.168.70.10", dip: "172.16.10.20", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["brt", "hrt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "192.168.70.10", dip: "172.16.10.20", ttl: "63", sport: "50000", dport: "443", note: "最長一致で 172.16.0.0/16 を選び、ネクストホップ 10.255.70.1 の MAC へ付け替える。ONU と広域イーサネットは MAC を変えない。" },
      { seg: ["hrt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:04", sip: "192.168.70.10", dip: "172.16.10.20", ttl: "62", sport: "50000", dport: "443", note: "本社ルーターは直結の 172.16.10.0/24 へ出す。社内なので IP アドレスは端から端まで同じ。" },
    ], on: ["pc-3way", "pc-frame", "pc-ip4hdr", "b-lpm", "b-prefix", "b-recur", "b-fib", "b-arpnh", "b-ttl", "b-showaddr", "b-recstatic", "h-lan"] },
    /* 18 */ { ip: 6, t: "SYN を送る。宛先は ::/0 に当たり、Gi0/1 の FE80::1 へ。近隣キャッシュになければ NS で尋ね、NA で MAC を覚えてから送る。", path: ["pc", "sw", "brt", "onu", "wan", "hrt", "srv"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "2001:db8:70:1::10", dip: "2001:db8:10:10::20", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["brt", "hrt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "2001:db8:70:1::10", dip: "2001:db8:10:10::20", ttl: "63", sport: "50000", dport: "443", note: "宛先 MAC は近隣キャッシュで引いた FE80::1（Gi0/1）の MAC。ホップリミットが1減る。" },
      { seg: ["hrt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:04", sip: "2001:db8:70:1::10", dip: "2001:db8:10:10::20", ttl: "62", sport: "50000", dport: "443" },
    ], on: ["pc-3way", "pc-frame", "pc-ip6hdr", "b-v6default", "b-llnh", "b-ncache", "b-ns", "b-na", "b-ttl", "h-lan"] },
    /* 19 */ { t: "サーバーが SYN/ACK を返す。本社ルーターは戻りの静的ルートで光回線へ、営業所ルーターは直結の LAN へ。PC が ACK を返して接続ができる。", path: ["srv", "hrt", "wan", "onu", "brt", "sw", "pc"], pk: [
      { seg: ["srv", "hrt"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:20", sip: ["172.16.10.20", "2001:db8:10:10::20"], dip: ["192.168.70.10", "2001:db8:70:1::10"], ttl: "64", sport: "443", dport: "50000" },
      { seg: ["hrt", "brt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:03", sip: ["172.16.10.20", "2001:db8:10:10::20"], dip: ["192.168.70.10", "2001:db8:70:1::10"], ttl: "63", sport: "443", dport: "50000", note: "本社は戻りの経路 192.168.70.0/24（2001:db8:70:1::/64）で、営業所の Gi0/1 の MAC へ。" },
      { seg: ["brt", "pc"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:01", sip: ["172.16.10.20", "2001:db8:10:10::20"], dip: ["192.168.70.10", "2001:db8:70:1::10"], ttl: "62", sport: "443", dport: "50000" },
    ], on: ["s-addr", "s-mask", "s-prefix", "s-gw", "s-https", "s-tls", "h-static", "h-return", "pc-3way"] },
    /* 20 */ { t: "昼過ぎ、宮古島と那覇の間の光回線が工事で切れる。切れたのは ONU の先なので、営業所の Gi0/1 も本社の Gi0/1 も up/up のまま。インタフェースの状態だけでは気づけない。", path: ["onu", "wan"], on: ["w-fiber", "o-link", "b-shint", "b-blackhole"] },
    /* 21 */ { ip: 4, t: "IP SLA の ICMP エコーが1秒待っても返らず Timeout。track 1 が Down になり、track 1 を付けた本線の S 172.16.0.0/16 と S* 0.0.0.0/0 が表から外れる。", path: ["brt", "onu"], on: ["b-sla", "b-icmp", "b-timeout", "b-track", "b-reach", "b-showtrack", "b-primary"] },
    /* 22 */ { ip: 6, t: "BFD の制御パケットが 0.9 秒届かず、セッションが Down。FE80::1 をネクストホップにした ::/0 が表から外れる。", path: ["brt", "onu"], on: ["b-bfd", "b-bfdtime", "b-primary"] },
    /* 23 */ { ip: 4, t: "隠れていた S* 0.0.0.0/0 [250/0] via Tunnel0 が表に入り、Gateway of last resort も Tunnel0 に変わる。172.16.10.20 は /16 が消えたので /0 に当たる。トンネルの宛先 203.0.113.10 はホストルートで LTE へ出るので、再帰でトンネル自身にはならない。", path: ["brt"], on: ["b-float", "b-golr", "b-showroute", "b-lpm", "b-hostroute", "b-recloop"] },
    /* 24 */ { ip: 6, t: "S ::/0 [250/0] via Tunnel0 が表に入る。IPv6 のパケットも IPv4 の GRE に包んで運ぶ。", path: ["brt"], on: ["b-float", "b-showv6"] },
    /* 25 */ { t: "本社でも IP SLA（IPv6 は BFD）が切れたことに気づき、戻りの本線を外して予備の Tunnel0 に切り替える。", path: ["hrt"], on: ["h-sla", "h-track", "h-bfd", "h-float", "h-show", "h-redund", "e-bw"] },
    /* 26 */ { ip: 4, t: "PC の TCP が返事のなかったセグメントを再送する。営業所ルーターは Tunnel0 へ送り、GRE で包んで ESP で暗号化し、外側に 198.51.100.70 → 203.0.113.10 の IP を付けて LTE へ出す。", path: ["pc", "sw", "brt", "enb", "mob", "hrt", "srv"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "192.168.70.10", dip: "172.16.10.20", ttl: "64", sport: "50000", dport: "443", note: "PC が送るものは切り替えの前と同じ。" },
      { seg: ["brt", "mob"], sip: "192.168.70.10", dip: "172.16.10.20", ttl: "63", sport: "50000", dport: "443", "外側の送信元IP": "198.51.100.70", "外側の宛先IP": "203.0.113.10", "外側のプロトコル": "ESP（50）", SPI: "0x00007001", note: "Tunnel0 で GRE に包み、ESP で暗号化して外側の IP を付ける。LTE の区間に Ethernet の MAC はない。内側の欄は途中からは見えない（表は暗号を解いた中身）。" },
      { seg: ["mob", "hrt"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:50", sip: "192.168.70.10", dip: "172.16.10.20", ttl: "63", sport: "50000", dport: "443", "外側の送信元IP": "198.51.100.70", "外側の宛先IP": "203.0.113.10", "外側のプロトコル": "ESP（50）", SPI: "0x00007001", note: "インターネットの途中のルーターは外側の IP だけを見て運び、外側の TTL だけが途中のルーターの数だけ減る。" },
      { seg: ["hrt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:04", sip: "192.168.70.10", dip: "172.16.10.20", ttl: "62", sport: "50000", dport: "443", note: "本社ルーターが ESP を解いて GRE を外し、元のパケットを LAN へ。外側のヘッダーは消える。" },
    ], on: ["pc-retx", "pc-pkt", "b-gre", "b-grehdr", "b-esp", "b-mtu", "b-mss", "m-hop", "h-tunnel", "h-decap"] },
    /* 27 */ { ip: 6, t: "IPv6 の再送も Tunnel0 へ。内側の IPv6 パケットを GRE（プロトコルタイプ 0x86DD）で包み、ESP と外側の IPv4 を付けて LTE へ出す。", path: ["pc", "sw", "brt", "enb", "mob", "hrt", "srv"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:10", sip: "2001:db8:70:1::10", dip: "2001:db8:10:10::20", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["brt", "mob"], sip: "2001:db8:70:1::10", dip: "2001:db8:10:10::20", ttl: "63", sport: "50000", dport: "443", "外側の送信元IP": "198.51.100.70", "外側の宛先IP": "203.0.113.10", "外側のプロトコル": "ESP（50）", SPI: "0x00007001", note: "内側は IPv6、外側は IPv4。GRE は中身の種類を問わずに運べる。" },
      { seg: ["mob", "hrt"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:50", sip: "2001:db8:70:1::10", dip: "2001:db8:10:10::20", ttl: "63", sport: "50000", dport: "443", "外側の送信元IP": "198.51.100.70", "外側の宛先IP": "203.0.113.10", "外側のプロトコル": "ESP（50）", SPI: "0x00007001" },
      { seg: ["hrt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:04", sip: "2001:db8:70:1::10", dip: "2001:db8:10:10::20", ttl: "62", sport: "50000", dport: "443", note: "包みを外すと、元の IPv6 パケットがそのまま出てくる。" },
    ], on: ["pc-retx", "pc-pkt", "b-gre", "b-grehdr", "b-esp", "b-mtu", "m-hop", "h-tunnel", "h-decap"] },
    /* 28 */ { t: "夕方、光回線が直る。IP SLA の返事が戻り、track は delay up の60秒を待って Up に（IPv6 は BFD のセッションが up に戻る）。AD 1 の本線が表に戻って勝ち、予備はまた隠れる（切り戻り）。", path: ["brt", "onu", "wan", "hrt"], on: ["b-failback", "b-delay", "b-primary", "b-float", "b-showtrack", "b-bfd"] },
    /* 29 */ { t: "traceroute で道を確かめる。2ホップ目が光回線の 10.255.70.1 に戻っていれば元どおり。切り替えの間は Tunnel0 の 10.255.71.1 が出ていた。", path: ["pc", "sw", "brt", "onu", "wan", "hrt", "srv"], on: ["pc-tracert", "pc-ttl", "pc-texc", "pc-ping"] },
  ],

  faults: [
    {
      id: "no-track", l: "本線に track（IPv6 は BFD）を付け忘れ、インタフェースが up のまま切れた光回線に送り続ける",
      after: 2,
      at: "wan",
      steps: [
        { ip: 4, t: "本線を ip route 0.0.0.0 0.0.0.0 Gi0/1 10.255.70.1 と ip route 172.16.0.0 255.255.0.0 Gi0/1 10.255.70.1 で書き、track を付けない。予備の Tunnel0 250 とトンネルは用意してある。", path: ["brt"], on: ["b-iproute", "b-default", "b-netroute", "b-primary", "b-float"] },
        { ip: 6, t: "IPv6 も ipv6 route ::/0 GigabitEthernet0/1 FE80::1 だけで、BFD を設定しない。予備の ::/0 Tunnel0 250 はある。", path: ["brt"], on: ["b-v6default", "b-bfd", "b-float"] },
        { t: "光回線が ONU の先で切れる。Gi0/1 は up/up のままなので、本線の静的ルートは表に残り、AD 250 の予備は負けたまま入らない。PC の再送はすべて光回線の側へ出て消える。", path: ["pc", "sw", "brt", "onu"], on: ["o-link", "b-shint", "b-adsel", "b-blackhole", "pc-retx"] },
        { t: "業務システムは「接続がタイムアウトしました」、ping は「要求がタイムアウトしました」。LTE は生きているのに使われない。ルーターのインタフェースは全部 up で、壊れて見えない。", path: ["pc"], on: ["pc-ping", "pc-tcp"] },
      ],
      check: "営業所で show ip route static に光回線の S* が残っているか、ping 10.255.70.1 source GigabitEthernet0/1 が通るかを見る。show track（IPv6 は show bfd neighbors）で見張りの設定があるかを確かめ、本線に track 1（ipv6 route static bfd）を付ける。",
    },
    {
      id: "ad-255", l: "予備の AD を 255 にして、フローティングスタティックが一度も表に入らない",
      after: 9,
      at: "brt",
      steps: [
        { ip: 4, t: "いちばん弱い予備のつもりで ip route 0.0.0.0 0.0.0.0 Tunnel0 255 と書く。255 は「信用しない」の印で、この行は表に一度も入らない。", path: ["brt"], on: ["b-float", "b-adset", "b-ad255", "b-adtable"] },
        { ip: 6, t: "IPv6 も ipv6 route ::/0 Tunnel0 255。こちらも表に入らない。", path: ["brt"], on: ["b-float", "b-adset", "b-ad255"] },
        { t: "ふだんは本線で通るので誰も気づかない。光回線が切れると track（IPv6 は BFD）が本線を外すが、代わりに入る行がなく、172.16.10.20（2001:db8:10:10::20）に当たる経路が表から消える。", path: ["onu", "wan", "brt"], on: ["b-track", "b-bfd", "b-primary", "b-showroute", "b-showv6"] },
        { t: "ルーターは PC へ ICMP の到達不能を返す。PC の ping には「宛先ネットワークに到達できません」と出て、業務システムも開けない。LTE とトンネルは up なのに使われない。", path: ["brt", "sw", "pc"], on: ["b-icmpunr", "pc-ping", "b-tunnel"] },
      ],
      check: "show running-config | include ip route で予備の行の最後の数字を見る。光回線が切れているときに show ip route static（show ipv6 route static）に Tunnel0 の行が出ないなら、AD を 254 以下（ここでは 250）に直す。",
    },
    {
      id: "no-return", l: "本社に予備の戻りの経路がなく、行きは LTE で届くのに返事が切れた光回線へ出て消える",
      after: 11,
      at: "hrt",
      steps: [
        { t: "本社には本線の戻り ip route 192.168.70.0 255.255.255.0 Gi0/1 10.255.70.2（IPv6 は ipv6 route 2001:db8:70:1::/64 Gi0/1 FE80::2）だけを書き、track・BFD と Tunnel0 への予備を書き忘れる。", path: ["hrt"], on: ["h-static", "h-return", "h-float"] },
        { t: "光回線が切れる。営業所は track（BFD）で本線を外して Tunnel0 に切り替え、PC の再送は LTE と GRE over IPsec で本社に届く。サーバーは SYN/ACK を返す。", path: ["pc", "sw", "brt", "enb", "mob", "hrt", "srv"], on: ["b-track", "b-bfd", "b-float", "b-gre", "h-decap", "pc-retx"] },
        { t: "本社の Gi0/1 は up のままなので戻りの本線は表に残り、返事は光回線の側へ出て消える。行きは LTE、帰りは光回線の非対称な道になり、帰り道が切れている。", path: ["srv", "hrt", "wan"], on: ["h-asym", "h-static", "h-show", "b-blackhole"] },
        { t: "PC には「接続がタイムアウトしました」。営業所のルーターの表は正しくトンネルに切り替わっているので、営業所だけ見ても原因が分からない。", path: ["pc"], on: ["pc-tcp", "pc-ping"] },
      ],
      check: "本社で show ip route 192.168.70.10（show ipv6 route 2001:db8:70:1::10）を打ち、まだ Gi0/1 を指していないか確かめる。営業所から本社のトンネルの 10.255.71.1 へは ping が通るのに、LAN どうしが通らないなら戻りの経路を疑う。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。PC から見ると営業所ルーターの 00:00:5E:00:53:01。ルーターを越えるたびに付け替わる。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。ここでは PC の 00:00:5E:00:53:10。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てて Time Exceeded を返す。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、ICMP は 1、GRE は 47、ESP は 50。トンネルの外側の IP は 50 になる。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "内側は 192.168.70.10。トンネルの外側は LTE の 198.51.100.70。"], ["宛先IPアドレス", 32, "内側は 172.16.10.20。ルーターはこれと経路のプレフィックスを最長一致で比べる。外側は 203.0.113.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:70:1::10。"], ["宛先IPアドレス", 128, "2001:db8:10:10::20。ネクストホップのリンクローカル fe80::1 はここには入らない。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（OS が選んだ番号）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。再送では同じ番号で送り直す。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    gre: {
      title: "GRE ヘッダー", src: [RFC(2784, "GRE")],
      fields: [
        ["C", 1, "チェックサムの欄があるかの印。ふだんは 0。"], ["予約0", 12, "0 にしておく。"],
        ["バージョン", 3, "0。"], ["プロトコルタイプ", 16, "中に入れたパケットの種類。IPv4 は 0x0800、IPv6 は 0x86DD（Ethernet のタイプと同じ値）。"],
        ["中のパケット", 0, "営業所の PC が送った元の IP パケット（宛先 172.16.10.20 または 2001:db8:10:10::20）。"],
      ],
    },
    esp: {
      title: "ESP（GRE を守るトランスポートモード）", src: [RFC(4303, "ESP")],
      fields: [
        ["SPI", 32, "どの SA で守ったかを表す番号（ここでは 0x00007001）。本社のルーターはこれで鍵を引く。"],
        ["シーケンス番号", 32, "SA ごとの通し番号。受け手はリプレイを見抜くのに使う。"],
        ["ペイロードデータ", 0, "暗号化された GRE ヘッダーと中の元のパケット。"],
        ["パディング", 0, "長さをそろえるための詰め物（0〜255バイト）。暗号化される。"],
        ["パディング長", 8, "パディングのバイト数。暗号化される。"],
        ["次ヘッダー", 8, "中身の種類。GRE を守るので 47。暗号化されるので途中からは見えない。"],
        ["ICV", 0, "改ざんを見つける値。長さは使う方式で決まる。合わなければ受け手は捨てる。"],
      ],
    },
  },
};
