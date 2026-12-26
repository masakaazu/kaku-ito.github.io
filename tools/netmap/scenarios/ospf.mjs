/*
  シナリオ66：那覇・名護・沖縄市の3つの拠点を結ぶ社内の網で、回線が1本切れても OSPF が道を選び直して通信が続く

  書き方は web.mjs と同じ（build.mjs が common/netmap/ospf.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  構成は仮の例：那覇の本社（ルーター R1）、名護の拠点（R2）、沖縄市のデータセンター（R3）を、
  通信事業者の広域イーサネットの 1 Gbps の回線3本で三角形に結ぶ。3台ともシングルエリア（エリア 0）の OSPF
  （IPv4 は OSPFv2、IPv6 は OSPFv3）。那覇の PC から沖縄市の業務サーバーへの通信は、ふだんは那覇〜沖縄市の
  直接の回線を通り、その回線が切れると BFD（なければデッド間隔）で気づいて LSA が広がり、名護回りに切り替わる。
  BGP（AS の間の経路）は rpki.mjs・dx.mjs、拠点間 VPN は s2s.mjs、SD-WAN は sdwan.mjs で扱う。
  ここはリンクステート型の IGP（OSPF）の中身が主役。
  例の値は説明用に予約されたもの（RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx）と、社内は私設の 10.0.0.0/8。
  那覇の LAN 10.1.0.0/24（2001:db8:1:1::/64）、沖縄市のサーバーの LAN 10.3.0.0/24（2001:db8:3:1::/64）。
  回線：那覇〜沖縄市 10.0.13.0/30、那覇〜名護 10.0.12.0/30、名護〜沖縄市 10.0.23.0/30。
  ルーター ID（＝ループバック）：R1 10.255.0.1、R2 10.255.0.2、R3 10.255.0.3。リンクローカルは R1 fe80::1・R2 fe80::2・R3 fe80::3。
  コストの基準の帯域は 10000 Mbps にそろえる（1 Gbps の回線はコスト 10、10 Gbps のサーバーの LAN は 1）。
  マルチキャストの MAC（01:00:5E:00:00:05・33:33:00:00:00:05）はプロトコルで決まった値。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CISCO_OSPF = { label: "Cisco「IP Routing: OSPF Configuration Guide, Cisco IOS XE」Configuring OSPF", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/iproute_ospf/configuration/xe-16/iro-xe-16-book/iro-cfg.html" };
const CISCO_NBR = { label: "Cisco「Understand OSPF Neighbor States」（Document ID 13685）", href: "https://www.cisco.com/c/en/us/support/docs/ip/open-shortest-path-first-ospf/13685-13.html" };
const CISCO_BFD = { label: "Cisco「IP Routing: BFD Configuration Guide, Cisco IOS XE」Bidirectional Forwarding Detection", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/iproute_bfd/configuration/xe-16/irb-xe-16-book/irb-bi-fwd-det.html" };

export default {
  id: "ospf",
  order: 66,
  title: "那覇・名護・沖縄市の3つの拠点を結ぶ社内の網で、回線が1本切れても OSPF が道を選び直して通信が続く",
  lead: "3台のルーターが Hello で隣と知り合い、DR・BDR を選び、DBD・LSR・LSU・LSAck で LSDB をそろえ（Init→2-Way→ExStart→Exchange→Loading→Full）、SPF でコストの合計が最小の道をルーティングテーブルに載せるまで。那覇〜沖縄市の回線が切れると BFD で気づき、LSA が広がって名護回りに切り替わる。",
  /* 区間。place は地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "nlan", label: "那覇本社の LAN", place: "naha", line: 0 },
    { id: "nrt", label: "那覇のルーター", place: "naha", line: 0 },
    { id: "ngo", label: "名護の拠点", place: "nago", line: 0, deco: "office" },
    { id: "ort", label: "沖縄市のルーター", place: "okic", line: 0 },
    { id: "odc", label: "沖縄市のデータセンター", place: "okic", line: 0 },
  ],
  /* 段1の地図。場所は市役所の位置。3つが近いので、まとまりは点から少しずらして置く（dx・dy） */
  geo: {
    places: [
      { id: "naha", label: "那覇", sub: "本社の LAN とルーター R1", lon: 127.6792, lat: 26.2122, lab: "right", dx: -16, dy: 4 },
      { id: "nago", label: "名護", sub: "拠点のルーター R2（迂回路の中継）", lon: 127.9776, lat: 26.5916, lab: "left", dx: 12, dy: -6 },
      { id: "okic", label: "沖縄市", sub: "データセンターのルーター R3 と業務サーバー", lon: 127.8057, lat: 26.3343, lab: "left", dx: 16, dy: 2 },
    ],
    // 拠点の組ごとの回線の道（広域イーサネット。道すじは仮の例）
    routes: [
      { from: "naha", to: "okic", pts: [[127.6792, 26.2122], [127.74, 26.27], [127.8057, 26.3343]] },
      { from: "naha", to: "nago", pts: [[127.6792, 26.2122], [127.74, 26.33], [127.79, 26.43], [127.88, 26.51], [127.9776, 26.5916]] },
      { from: "okic", to: "nago", pts: [[127.8057, 26.3343], [127.86, 26.45], [127.9776, 26.5916]] },
    ],
    // 3本の回線。点が近く場所の名前と重なるので、線の名前は出さない
    lines: [
      { kind: "cable", pts: [[127.6792, 26.2122], [127.74, 26.27], [127.8057, 26.3343]] },
      { kind: "cable", pts: [[127.6792, 26.2122], [127.74, 26.33], [127.79, 26.43], [127.88, 26.51], [127.9776, 26.5916]] },
      { kind: "cable", pts: [[127.8057, 26.3343], [127.86, 26.45], [127.9776, 26.5916]] },
    ],
    sources: [
      { label: "Wikipedia「那覇市」（市役所の位置 北緯26.2122度・東経127.6792度）", href: "https://ja.wikipedia.org/wiki/%E9%82%A3%E8%A6%87%E5%B8%82" },
      { label: "Wikipedia「名護市」（市役所の位置 北緯26.5916度・東経127.9776度）", href: "https://ja.wikipedia.org/wiki/%E5%90%8D%E8%AD%B7%E5%B8%82" },
      { label: "Wikipedia「沖縄市」（市役所の位置 北緯26.3343度・東経127.8057度）", href: "https://ja.wikipedia.org/wiki/%E6%B2%96%E7%B8%84%E5%B8%82" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(2328, "OSPF Version 2"), RFC(5340, "OSPF for IPv6（OSPFv3）"), RFC(5880, "BFD"), RFC(5881, "BFD for IPv4 and IPv6（シングルホップ）"),
    RFC(5709, "OSPFv2 の HMAC-SHA 認証"), RFC(1112, "IP マルチキャスト"), RFC(2464, "Ethernet 上の IPv6"), RFC(4861, "IPv6 の近隣探索"),
    RFC(826, "ARP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(9293, "TCP"), RFC(1918, "プライベートアドレス"),
    CISCO_OSPF, CISCO_NBR, CISCO_BFD,
  ],
  devices: [
    /* ---------------- 那覇本社の LAN ---------------- */
    {
      id: "pc", l: "PC", full: "那覇本社の PC", zone: "nlan", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "10.1.0.10", v6: "2001:db8:1:1::10",
      d: "社員が使うパソコン。OSPF のことは何も知らず、宛先が LAN の外ならデフォルトゲートウェイに渡すだけ。",
      s: [RFC(791, "IPv4")],
      r: "このシナリオの出発点。沖縄市のデータセンターの業務サーバーを使う。道が変わっても PC の設定は何も変わらない。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.1.0.10", v6: "2001:db8:1:1::10",
          r: "社内だけで使う私設のアドレス。拠点の間は社内の網なので NAPT はしない。",
          c: [
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "宛先 10.3.0.80 は 10.1.0.0/24 の外なので、デフォルトゲートウェイに渡す。" },
            { id: "pc-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "宛先 2001:db8:3:1::80 は自分の /64 の外なので、デフォルトゲートウェイに渡す。" },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1:1::10", r: "社内でも IPv6 はこの形のアドレスを使う。" },
          ],
        },
        {
          id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.1.0.1", v6: "fe80::1",
          r: "那覇のルーター R1。ここから先の道選びは R1 の OSPF に任せる。IPv6 ではルーターのリンクローカルアドレスが出口になる。",
          rel: ["r1-rt"],
          c: [
            { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "10.1.0.1 → 00:00:5E:00:53:01", r: "R1 の LAN 側の MAC アドレスを調べる。", rel: ["sw-table"] },
            { id: "pc-nd", l: "近隣探索", t: "ND", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では NS と NA で R1 の MAC アドレスを調べる。" },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "業務アプリは TCP でサーバーとつながる。道が切り替わるまでの間に落ちたセグメントは、TCP が送り直す。",
          rel: ["srv-tcp"],
          c: [
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "宛先は業務アプリの 443 番。PC 側は OS が選んだ番号。" },
            {
              id: "pc-retrans", l: "再送", full: "TCP の再送（タイムアウト）", t: false, ly: "L4",
              d: "送ったデータの確認応答（ACK）が決まった時間内に来ないとき、同じデータをもう一度送ること。待つ時間（RTO）は1回ごとに倍にのびる。",
              s: [RFC(9293, "TCP"), RFC(6298, "TCP の再送タイマー")],
              r: "BFD で 150 ミリ秒ほどで切り替われば、再送1回か2回で済み、接続は切れない。デッド間隔の 40 秒を待つと、アプリがタイムアウトしやすい。",
            },
          ],
        },
        {
          id: "pc-frame", l: "Ethernet II フレーム", ly: "L2",
          r: "LAN を流れる単位。宛先 MAC は R1。ルーターを越えるたびに MAC は付け替わり、IP アドレスはそのまま。",
          c: [
            { id: "hdr-eth", hdr: "eth" },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 10.1.0.10、宛先 10.3.0.80。TTL はルーターごとに1減る。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:1:1::10、宛先 2001:db8:3:1::80。ホップリミットがルーターごとに1減る。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        {
          id: "pc-tracert", l: "traceroute", ly: "L3", v: "tracert 10.3.0.80",
          r: "どのルーターを通っているかを見る。ふだんは 10.1.0.1 → 10.0.13.2 → サーバー、切り替わったあとは 10.0.12.2 と 10.0.23.2 が間に入る。",
          c: [{ id: "pc-ping", l: "ping", ly: "L3", v: "ping 10.3.0.80", r: "届くかどうかだけを確かめる。切り替わりの間は数回だけ「要求がタイムアウトしました」が出る。" }],
        },
      ],
    },
    {
      id: "sw", l: "L2スイッチ", zone: "nlan", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "本社の PC とルーター R1 の間でフレームを中継する。",
      c: [
        { id: "sw-table", l: "MACアドレステーブル", t: "MAC アドレステーブル", ly: "L2", r: "R1（00:00:5E:00:53:01）がどのポートの先にいるかを覚えて、そのポートだけに出す。" },
        { id: "sw-flood", l: "フラッディング", full: "フラッディング（L2 スイッチ）", ly: "L2", r: "ARP のブロードキャストは全ポートに出す。OSPF の「LSA のフラッディング」とは別のもの。", rel: ["r1-flood"] },
      ],
    },

    /* ---------------- 那覇のルーター R1 ---------------- */
    {
      id: "r1", l: "R1（那覇）", full: "那覇のルーター R1", zone: "nrt", col: 0, row: 1, icon: "router", t: "ルーター",
      v4: "10.255.0.1", v6: "2001:db8:ff::1",
      r: "本社の LAN の出口。Gi0/1 で沖縄市、Gi0/2 で名護につながる。OSPF で道を選び、回線が切れたら選び直す。この図の主役。",
      c: [
        {
          id: "r1-ospf", l: "OSPF", ly: "L3",
          r: "3つの拠点の道を自動で覚えるルーティングプロトコル。IP の上に直接のる（プロトコル番号 89）。IPv4 は OSPFv2、IPv6 は OSPFv3。",
          rel: ["r2-lsdb", "r3-rlsa"],
          c: [
            {
              id: "r1-ls", l: "リンクステート型", ly: "L3",
              r: "3台が同じ地図（LSDB）を持ち、それぞれが自分で最短の道を計算する。隣の話をうのみにしないのでループしにくく、切り替わりも速い。",
              c: [
                { id: "r1-dv", l: "距離ベクトル型", ly: "L3", r: "比べる相手。隣から「宛先までの距離と方向」だけを聞く。", c: [{ id: "r1-rip", l: "RIP", ly: "L3", r: "距離ベクトル型の代表。メトリックはホップ数なので、1 Gbps も 10 Mbps も同じ1つと数える。" }] },
                { id: "r1-loop", l: "ルーティングループ", ly: "L3", r: "距離ベクトル型で起きやすい。OSPF は全員が同じ地図から木を作るので、収束したあとはループしない。" },
              ],
            },
            { id: "r1-pid", l: "プロセス ID", ly: "L3", v: "router ospf 1", r: "この R1 の中だけの番号。R2・R3 と合わせる必要はない。" },
            {
              id: "r1-area", l: "エリア 0", t: "エリアとバックボーンエリア", ly: "L3", v: "area 0",
              r: "3台ともエリア 0（バックボーン）に入れる。3拠点ほどならシングルエリアで足りる。",
              c: [
                {
                  id: "r1-netcmd", l: "network area", ly: "L3", ip: 4, v: "network 10.0.0.0 0.255.255.255 area 0",
                  r: "10.x.x.x のアドレスを持つインタフェース（Gi0/0・Gi0/1・Gi0/2・Loopback0）で OSPF を動かす。",
                  c: [{ id: "r1-wild", l: "ワイルドカードマスク", ly: "L3", v: "0.255.255.255", r: "先頭の 8 ビット（10）だけを比べ、残りは見ない。" }],
                },
                { id: "r1-v6area", l: "ipv6 ospf area", ly: "L3", ip: 6, v: "ipv6 ospf 1 area 0", r: "OSPFv3 は network コマンドを使わず、インタフェースごとに有効にする。" },
                { id: "r1-passive", l: "passive-interface", ly: "L3", v: "passive-interface Gi0/0", r: "PC のいる LAN には Hello を出さない。10.1.0.0/24 は広告するが、LAN の端末と隣接を作る隙を与えない。" },
                {
                  id: "r1-multi", l: "マルチエリア OSPF", ly: "L3",
                  r: "比べる相手。拠点が数十に増えたら、エリアに分けて LSA の広がる範囲を区切る。ほかのエリアは必ずエリア 0 につなぐ。",
                  c: [{ id: "r1-abr", l: "ABR", ly: "L3", r: "エリア 0 とほかのエリアの境目のルーター。この図はシングルエリアなので出てこない。" }],
                },
              ],
            },
            { id: "r1-ptype", l: "OSPF のパケットタイプ", ly: "L3", v: "Hello・DBD・LSR・LSU・LSAck", r: "共通ヘッダーの Type 欄（1〜5）で見分ける。", c: [{ id: "hdr-ospf", hdr: "ospf" }, { id: "hdr-ospf3", hdr: "ospf3" }] },
            { id: "r1-showproto", l: "show ip protocols", ly: "L3", r: "ルーター ID・network の範囲・passive のインタフェースをまとめて確かめる。" },
            { id: "r1-showif", l: "show ip ospf interface", ly: "L3", r: "口ごとのコスト・ネットワークタイプ・DR と BDR・Hello とデッドの間隔を見る。" },
            { id: "r1-dyn", l: "ダイナミックルーティング", ly: "L3", r: "OSPF のように、ルーターどうしが話し合って経路を自動で覚え、変化にも自動で追いつくやり方。" },
          ],
        },
        {
          id: "r1-rid", l: "ルーター ID", ly: "L3", v: "10.255.0.1",
          r: "OSPF の中での R1 の名前。Hello にも LSA にもこの値が入る。",
          c: [
            { id: "r1-lo", l: "ループバックインタフェース", ly: "L3", v4: "Loopback0 10.255.0.1/32", v6: "Loopback0 2001:db8:ff::1/128", r: "回線が切れても down しないので、ルーター ID と管理用のアドレスに向く。" },
            { id: "r1-ridcmd", l: "router-id", ly: "L3", v: "router-id 10.255.0.1", r: "手で決めておけば、インタフェースの増減で変わらない。" },
            {
              id: "r1-v3rid", l: "OSPFv3 のルーター ID", t: false, ly: "L3", ip: 6, v: "10.255.0.1",
              d: "OSPFv3 でもルーター ID は IPv4 アドレスの形の 32 ビットの値。IPv4 のアドレスが1つもないルーターでは手で決める必要がある。",
              s: [RFC(5340, "OSPFv3")],
              r: "IPv6 の網でも、ルーター ID は 10.255.0.1 のような 32 ビットの値を使う。",
            },
            { id: "r1-clear", l: "clear ip ospf process", ly: "L3", r: "router-id を変えたあと、新しい ID を使わせるにはプロセスをやり直す。ネイバーは一度切れる。" },
          ],
        },
        {
          id: "r1-hello", l: "Hello パケット", ly: "L3", v4: "宛先 224.0.0.5", v6: "宛先 FF02::5",
          r: "R1 は Gi0/1 と Gi0/2 から 10 秒ごとに Hello を出し、R2・R3 と知り合う。TTL（ホップリミット）は 1 で、回線の向こうの1台にしか届かない。",
          rel: ["r3-hello"],
          c: [
            { id: "r1-mcast", l: "224.0.0.5 と 224.0.0.6", ly: "L3", ip: 4, v: "224.0.0.5（全 OSPF ルーター）", r: "Hello は全 OSPF ルーター宛ての 224.0.0.5。DR・BDR 宛ての 224.0.0.6 は DROTHER が LSU を送るときに使う。" },
            {
              id: "r1-ff025", l: "FF02::5", full: "FF02::5（AllSPFRouters）", t: false, ly: "L3", ip: 6, v: "FF02::5（DR・BDR 宛ては FF02::6）",
              d: "OSPFv3 の全 OSPF ルーター宛てのリンクローカルスコープのマルチキャストアドレス。IPv4 の 224.0.0.5 にあたる。",
              s: [RFC(5340, "OSPFv3")],
              r: "OSPFv3 の Hello の宛先。送信元は R1 のリンクローカルアドレス fe80::1。",
            },
            {
              id: "r1-mmac", l: "マルチキャストの MAC", t: false, ly: "L2", v4: "01:00:5E:00:00:05", v6: "33:33:00:00:00:05",
              d: "マルチキャストの IP アドレスから決まる宛先 MAC アドレス。IPv4 は 01:00:5E に下位 23 ビット、IPv6 は 33:33 に下位 32 ビットを付ける。",
              s: [RFC(1112, "IP マルチキャスト"), RFC(2464, "Ethernet 上の IPv6")],
              r: "ARP をしなくても、宛先 IP から宛先 MAC が決まる。",
            },
            { id: "r1-hint", l: "Hello 間隔", ly: "L3", v: "10秒", r: "イーサネットの初期値。隣と同じでないとネイバーにならない。" },
            { id: "r1-dead", l: "デッド間隔", t: "Dead 間隔", ly: "L3", v: "40秒", r: "この間 Hello が来なければ相手が落ちたとみなす。BFD がなければ、切れてから気づくまで最大 40 秒かかる。", rel: ["r1-bfd"] },
            {
              id: "r1-match", l: "Hello で一致が必要な値", t: false, ly: "L3",
              d: "OSPF のルーターが Hello を受け入れるために、相手と同じでなければならない値。エリア ID・認証・Hello 間隔とデッド間隔・ネットワークマスク（OSPFv2 の broadcast など）・スタブエリアの印。",
              s: [RFC(2328, "OSPFv2 10.5")],
              r: "1つでも違うと、Hello は黙って捨てられネイバーにならない。設定ミスの切り分けで最初に見る。",
            },
          ],
        },
        {
          id: "r1-nbr", l: "ネイバーと隣接", ly: "L3",
          r: "Hello で見つけた相手がネイバー、LSDB までそろえた相手が隣接（Full）。R1 は R2・R3 の2台と Full になる。",
          c: [
            { id: "r1-down", l: "Down 状態", ly: "L3", r: "まだ Hello が来ていない。回線が切れてデッド間隔（または BFD）が過ぎると、ここに戻る。" },
            { id: "r1-init", l: "Init 状態", ly: "L3", r: "R3 の Hello は届いたが、その中にまだ R1 の ID（10.255.0.1）が入っていない。" },
            { id: "r1-2way", l: "2-Way 状態", ly: "L3", r: "相手の Hello に自分の ID が入り、両方向に話せると分かった。ここで DR・BDR を選ぶ。" },
            { id: "r1-exstart", l: "ExStart と Exchange", ly: "L3", r: "ExStart で主と従を決め、Exchange で DBD（LSDB の目次）を見せ合う。", c: [{ id: "r1-master", l: "主と従", ly: "L3", r: "ルーター ID の大きい R3（10.255.0.3）が主になり、DBD の番号を進める。" }] },
            { id: "r1-full", l: "Loading と Full", ly: "L3", r: "Loading で足りない LSA を LSR で頼んで LSU で受け取り、そろうと Full。" },
            { id: "r1-shownbr", l: "show ip ospf neighbor", ly: "L3", v: "10.255.0.3  1  FULL/DR  00:00:36  10.0.13.2  Gi0/1", r: "ネイバーの ID・状態・残りのデッド時間を見る。" },
            { id: "r1-debug", l: "debug ip ospf adj", ly: "L3", r: "隣接ができない・切れたときに、どの状態で止まったかをログで追う。" },
            { id: "r1-mtu", l: "MTU の不一致", ly: "L3", r: "回線の両端で MTU が違うと、DBD を受け入れず ExStart／Exchange で止まる。事業者の回線を替えたときに起きやすい。", c: [{ id: "r1-mtuign", l: "ip ospf mtu-ignore", ly: "L3", r: "MTU の検査をやめる逃げ道。本来は両端の MTU をそろえて直す。" }] },
          ],
        },
        {
          id: "r1-bcast", l: "ブロードキャストネットワーク", ly: "L3", v: "ネットワークタイプ broadcast（初期値）",
          r: "広域イーサネットの回線もイーサネットなので、相手が1台でも初期値は broadcast。回線ごとに DR・BDR を選ぶ。",
          c: [
            { id: "r1-dr", l: "DR", ly: "L3", v: "那覇〜沖縄市は R3、那覇〜名護は R2", r: "同時に立ち上がったので、ルーター ID の大きいほうが DR。R1 はどちらの回線でも BDR になる。", rel: ["r3-dr", "r2-dr"] },
            { id: "r1-bdr", l: "BDR", ly: "L3", v: "R1（Gi0/1・Gi0/2）", r: "DR の予備。2台だけの回線なので、BDR も DR と Full になる。" },
            { id: "r1-drother", l: "DROTHER", ly: "L3", r: "DR でも BDR でもないルーター。この図は回線ごとに2台なので出てこない。3台以上つながる LAN で現れる。" },
            { id: "r1-prio", l: "OSPF の優先度", ly: "L3", v: "1（初期値）", r: "みな同じ 1 なので、ルーター ID で決まった。0 にすると DR にならない。" },
            { id: "r1-waiting", l: "Waiting 状態", ly: "L3", r: "インタフェースが up してからデッド間隔（40 秒）の間、すでに DR がいないか Hello を聞いて待つ。" },
            { id: "r1-drnp", l: "DR は交代しない", ly: "L3", r: "あとから優先度の大きいルーターが来ても DR は替わらない。どちらが DR かは立ち上がる順で変わる。" },
            { id: "r1-p2p", l: "ポイントツーポイントネットワーク", ly: "L3", v: "ip ospf network point-to-point", r: "相手が1台の回線ならこう設定するのがふつう。DR・BDR の選出と Waiting がなくなり、早く Full になる。" },
          ],
        },
        {
          id: "r1-lsdb", l: "LSDB", ly: "L3",
          r: "3台の router-LSA などを集めた地図。Full になった3台は、まったく同じ LSDB を持つ。",
          rel: ["r2-lsdb"],
          c: [
            { id: "r1-dbd", l: "DBD", ly: "L3", r: "自分の LSDB の目次（LSA のヘッダーだけ）。相手は目次を見て、足りない LSA を知る。" },
            { id: "r1-lsr", l: "LSR", ly: "L3", r: "目次と比べて足りない・古い LSA を「ください」と頼む。" },
            { id: "r1-lsu", l: "LSU", ly: "L3", r: "LSA の本体を運ぶ。回線が切れたときも、新しい LSA は LSU で配る。" },
            { id: "r1-lsack", l: "LSAck", ly: "L3", r: "LSU を受け取ったと知らせる。返事がなければ LSU を送り直す。" },
            {
              id: "r1-lsa", l: "LSA", ly: "L3",
              r: "「自分にはどんなリンクがあり、コストはいくつか」という知らせ。1つずつに作ったルーター ID と番号が付く。",
              c: [
                { id: "r1-rlsa", l: "router-LSA", ly: "L3", v: "R1：R3 へ 10・R2 へ 10・10.1.0.0/24 へ 10", r: "どのルーターも1つ作る、タイプ 1 の LSA。" },
                { id: "r1-nlsa", l: "network-LSA", ly: "L3", r: "DR が作る、タイプ 2 の LSA。その回線につながるルーターの一覧を書く。" },
                { id: "r1-seq", l: "LS シーケンス番号", ly: "L3", v: "0x80000001 → 0x80000002", r: "作り直すたびに1増える。番号の大きいほうを新しい LSA として受け入れる。" },
                { id: "r1-age", l: "LS age", ly: "L3", r: "LSA ができてからの秒数。30 分ごとに作り直し、1 時間（MaxAge）たった LSA は消す。" },
                {
                  id: "r1-v3lsa", l: "OSPFv3 の LSA", t: false, ly: "L3", ip: 6,
                  d: "OSPFv3 では router-LSA と network-LSA からアドレスを外し、プレフィックスは intra-area-prefix-LSA、リンクローカルアドレスは link-LSA で知らせる。",
                  s: [RFC(5340, "OSPFv3")],
                  r: "道の形（つながり）とアドレスを別の LSA に分けたので、アドレスが変わっても SPF をやり直さずに済む。",
                },
              ],
            },
            {
              id: "r1-flood", l: "LSA のフラッディング", t: false, ly: "L3",
              d: "新しい LSA を受け取ったルーターが、受け取った口以外の隣接にも LSU で送り、エリア全体に広げること。LSAck で受け取りを確かめる。",
              s: [RFC(2328, "OSPFv2 13")],
              r: "R1 が作り直した LSA は名護の R2 が受け取り、R3 へ送る。こうして数ミリ秒で3台に行き渡る。",
            },
            { id: "r1-showdb", l: "show ip ospf database", ly: "L3", r: "LSDB の目次。3台で同じ一覧が出れば、地図はそろっている。" },
          ],
        },
        {
          id: "r1-spf", l: "SPF（ダイクストラ法）", t: "SPF アルゴリズム", ly: "L3",
          r: "LSDB から、R1 を根にして各宛先までのコストの合計が最小の道を計算する。LSA が変わるたびにやり直す。",
          c: [
            { id: "r1-tree", l: "最短経路の木", ly: "L3", v: "ふだん：R1 → R3（10）、R1 → R2（10）", r: "計算の結果。回線が切れると、R3 へは R2 の下にぶら下がる形に変わる。" },
            {
              id: "r1-cost", l: "OSPF のコスト", ly: "L3", v: "10000 Mbps ÷ 1000 Mbps = 10",
              r: "基準の帯域 ÷ インタフェースの帯域。沖縄市のサーバーの LAN へは、直接なら 10＋1＝11、名護回りなら 10＋10＋1＝21。",
              c: [
                { id: "r1-refbw", l: "auto-cost reference-bandwidth", ly: "L3", v: "auto-cost reference-bandwidth 10000", r: "初期値の 100 Mbps のままだと 1 Gbps も 10 Gbps もコスト 1 になり、速さの差が出ない。3台で同じ値にそろえる。" },
                { id: "r1-bwcmd", l: "bandwidth", ly: "L3", v: "bandwidth 1000000（kbps）", r: "コストの計算に使う帯域の値。実際の速さは変わらない。" },
                { id: "r1-ipcost", l: "ip ospf cost", ly: "L3", v: "ip ospf cost 10", r: "コストを直接決める。回線の料金や品質で、使いたい道を選ばせるときに使う。" },
              ],
            },
            { id: "r1-metric", l: "メトリック", ly: "L3", v: "11（直接）／21（名護回り）", r: "OSPF の中で道を比べる値。小さいほうが勝つ。" },
            {
              id: "r1-ecmp", l: "ECMP", tc: ["ccna"], ly: "L3",
              r: "コストの合計が同じ道が複数あれば、両方をテーブルに入れて分けて送る。仮に那覇〜沖縄市が 500 Mbps（コスト 20）なら、直接も名護回りも 21 になり、2本に分かれる。",
              c: [{
                id: "r1-maxpaths", l: "maximum-paths", t: false, ly: "L3", v: "maximum-paths 4",
                d: "等コストの経路を、ルーティングテーブルに何本まで入れるかを決める OSPF のコマンド。",
                s: [CISCO_OSPF],
                r: "1 にすると等コストでも1本だけを使う。",
              }],
            },
            {
              id: "r1-conv", l: "収束", t: false, ly: "L3",
              d: "ネットワークの変化のあと、全部のルーターが新しい同じ情報を持ち、テーブルが落ち着くまでのこと。コンバージェンスともいう。",
              s: [RFC(2328, "OSPFv2")],
              r: "OSPF の切り替えの時間はほぼ「気づくまでの時間」。BFD なら 1 秒もかからず、デッド間隔だと 40 秒近い。",
            },
          ],
        },
        {
          id: "r1-rt", l: "ルーティングテーブル", ly: "L3",
          r: "SPF の結果を載せる表。パケットはこの表だけを見て送る。",
          c: [
            { id: "r1-showroute", l: "show ip route ospf", ly: "L3", ip: 4, v: "O 10.3.0.0/24 [110/11] via 10.0.13.2, Gi0/1", r: "[110/11] は AD 110、メトリック 11。切り替わると [110/21] via 10.0.12.2, Gi0/2 になる。" },
            { id: "r1-showv6", l: "show ipv6 route", ly: "L3", ip: 6, v: "O 2001:db8:3:1::/64 [110/11] via FE80::3, Gi0/1", r: "ネクストホップがリンクローカルアドレスで出る。" },
            { id: "r1-nh", l: "ネクストホップ", ly: "L3", v4: "10.0.13.2（R3）→ 切断後 10.0.12.2（R2）", v6: "fe80::3（R3）→ 切断後 fe80::2（R2）", r: "次に渡す隣のルーター。回線が切れると R2 に変わる。" },
            { id: "r1-lla", l: "リンクローカルのネクストホップ", t: "リンクローカルアドレスのネクストホップ", ly: "L3", ip: 6, v: "fe80::3 + Gi0/1", r: "OSPFv3 は Hello をリンクローカルから送るので、ネクストホップもリンクローカル。どの口かとセットで覚える。" },
            { id: "r1-lpm", l: "最長一致", ly: "L3", r: "宛先 10.3.0.80 に合う経路が複数あれば、プレフィックスの長いほうを使う。" },
            { id: "r1-conn", l: "直結経路", ly: "L3", v: "C 10.1.0.0/24 Gi0/0", r: "本社の LAN。OSPF で R2・R3 に知らせる。" },
            {
              id: "r1-ad", l: "アドミニストレーティブディスタンス", ly: "L3", v: "直結 0・スタティック 1・OSPF 110",
              r: "同じ宛先の経路を別のやり方で覚えたとき、どれを使うかを決める。スタティックが残っていると OSPF の道は使われない。",
              c: [
                {
                  id: "r1-static", l: "スタティックルート", ly: "L3",
                  r: "比べる相手。手で書くので、回線が切れても自分では道を変えない（口が down すれば消える）。",
                  c: [
                    { id: "r1-iproute", l: "ip route", ly: "L3", v: "ip route 10.3.0.0 255.255.255.0 10.0.13.2", r: "OSPF と同時に書くと AD 1 のこちらが勝ち、OSPF の道は使われない。" },
                    { id: "r1-adset", l: "AD の指定", ly: "L3", v: "… 10.0.12.2 250", r: "末尾に AD を書くと、OSPF（110）より弱い控えの経路にできる。" },
                    { id: "r1-float", l: "フローティングスタティックルート", ly: "L3", r: "OSPF ごと止まったときの最後の控え。ふだんはテーブルに載らない。" },
                    { id: "r1-bh", l: "ブラックホール", ly: "L3", r: "切れた回線を指すスタティックが残ると、パケットは捨てられ続ける。口がリンクアップのままだと経路も消えない。" },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "r1-bfd", l: "BFD", ly: "L4", v: "bfd interval 50 min_rx 50 multiplier 3",
          r: "回線の両端で 50 ミリ秒ごとに小さなパケットをやり取りし、3回続けて届かなければ（150 ミリ秒）OSPF に「切れた」と知らせる。",
          rel: ["r3-bfd", "r1-dead"],
          c: [
            { id: "r1-bfdall", l: "bfd all-interfaces", ly: "L4", r: "OSPF の全インタフェースで BFD を使う。インタフェースごとなら ip ospf bfd。" },
            {
              id: "r1-bfdudp", l: "BFD の制御パケット", t: false, ly: "L4", v: "UDP 宛先 3784、TTL 255",
              d: "BFD のセッションでやり取りする小さなパケット。シングルホップでは UDP の宛先 3784 番、送信元は 49152〜65535 番、TTL（ホップリミット）は 255 で送る。",
              s: [RFC(5880, "BFD"), RFC(5881, "BFD for IPv4 and IPv6")],
              r: "TTL 255 で送り、受け手は 255 のものだけを受け入れる。回線の外から偽のパケットを送り込めない。",
            },
          ],
        },
        { id: "r1-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "PC のパケットを転送するたびに1減らす。OSPF の Hello は TTL 1 なので、R1 を越えて先へは行かない。" },
        {
          id: "r1-v3", l: "OSPFv3", ly: "L3", ip: 6,
          r: "IPv6 の道を運ぶ OSPF。Hello・DBD・LSR・LSU・LSAck、状態の移り方、SPF、DR・BDR は OSPFv2 と同じ。",
          c: [
            { id: "r1-v6uni", l: "ipv6 unicast-routing", ly: "L3", r: "これがないと IPv6 のパケットを転送せず、OSPFv3 も動かない。" },
            {
              id: "r1-v3lla", l: "リンクローカルアドレス", full: "リンクローカルアドレス（OSPFv3 の送信元）", t: false, ly: "L3", v: "fe80::1",
              d: "IPv6 で、つながっている1本のリンクの中だけで使うアドレス（fe80::/10）。ルーターはこれを越えて転送しない。",
              s: [RFC(4291, "IPv6 のアドレス体系"), RFC(5340, "OSPFv3")],
              r: "OSPFv3 のパケットは、口ごとのリンクローカルアドレスから送る。覚えやすいよう fe80::1 と手で決めた。",
            },
            { id: "r1-v3auth", l: "OSPFv3 の認証", ly: "L3", r: "OSPFv2 のような認証欄がなく、IPsec（AH・ESP）か認証トレーラーで守る。" },
          ],
        },
        {
          id: "r1-auth", l: "OSPF の認証", ly: "L3",
          r: "社外の回線を通るので、なりすましのルーターに偽の LSA を入れられないよう、隣と鍵を合わせる。",
          c: [{ id: "r1-hmac", l: "HMAC-SHA 認証", ly: "L3", v: "ip ospf authentication key-chain OSPF-KEY", r: "鍵と中身から作った値を付ける。鍵が違えば Hello が捨てられ、ネイバーにならない。" }],
        },
      ],
    },

    /* ---------------- 名護の拠点 R2 ---------------- */
    {
      id: "r2", l: "R2（名護）", full: "名護のルーター R2", zone: "ngo", col: 0, row: 1, icon: "router", t: "ルーター",
      v4: "10.255.0.2", v6: "2001:db8:ff::2",
      r: "名護の拠点のルーター。Gi0/1 で那覇、Gi0/2 で沖縄市につながる。ふだんは那覇〜沖縄市の通信を通さないが、回線が切れると迂回路の中継になる。",
      c: [
        {
          id: "r2-rid", l: "ルーター ID", ly: "L3", v: "10.255.0.2",
          r: "R1 より大きく R3 より小さい。那覇〜名護の回線では DR、名護〜沖縄市の回線では BDR になる。",
          c: [{ id: "r2-lo", l: "ループバックインタフェース", ly: "L3", v4: "Loopback0 10.255.0.2/32", v6: "Loopback0 2001:db8:ff::2/128", r: "ルーター ID と同じ値。" }],
        },
        { id: "r2-dr", l: "DR", ly: "L3", v: "那覇〜名護の回線", r: "R1 と R2 の2台のうち、ID の大きい R2 が DR。" },
        { id: "r2-bdr", l: "BDR", ly: "L3", v: "名護〜沖縄市の回線", r: "ID の大きい R3 が DR なので、R2 は BDR。" },
        {
          id: "r2-lsdb", l: "LSDB", ly: "L3",
          r: "R1・R3 と同じ地図を持つ。だから回線が切れても、迂回路をすぐ自分で計算できる。",
          c: [
            { id: "r2-lsu", l: "LSU", ly: "L3", r: "R1 から届いた新しい LSA を、名護〜沖縄市の回線の R3 にも送る（フラッディング）。", rel: ["r1-flood"] },
            { id: "r2-lsack", l: "LSAck", ly: "L3", r: "R1 に受け取りを返す。" },
          ],
        },
        {
          id: "r2-rt", l: "ルーティングテーブル", ly: "L3",
          r: "沖縄市のサーバーの LAN へは、ふだんから自分の直接の回線（コスト 11）で行く。",
          c: [{ id: "r2-nh", l: "ネクストホップ", ly: "L3", v4: "10.0.23.2（R3）", v6: "fe80::3（R3）", r: "那覇から来たパケットを R3 へ渡す。" }],
        },
        { id: "r2-ttl", l: "TTL", ly: "L3", v: "63 → 62", r: "迂回路では1台多く通るので、サーバーに着くときの TTL が1つ小さい。" },
        { id: "r2-bfd", l: "BFD", ly: "L4", r: "R2 の2本の回線でも BFD を動かしておく。名護側の回線が切れても同じように速く切り替わる。" },
      ],
    },

    /* ---------------- 沖縄市のルーター R3 ---------------- */
    {
      id: "r3", l: "R3（沖縄市）", full: "沖縄市のルーター R3", zone: "ort", col: 0, row: 1, icon: "router", t: "ルーター",
      v4: "10.255.0.3", v6: "2001:db8:ff::3",
      r: "データセンターの出口。Gi0/1 で那覇、Gi0/2 で名護、Te0/0/0 でサーバーの LAN（10 Gbps）につながる。戻りの道も OSPF で選び直す。",
      c: [
        {
          id: "r3-rid", l: "ルーター ID", ly: "L3", v: "10.255.0.3",
          r: "3台で一番大きい。両方の回線で DR になり、ExStart では主になる。",
          c: [{ id: "r3-lo", l: "ループバックインタフェース", ly: "L3", v4: "Loopback0 10.255.0.3/32", v6: "Loopback0 2001:db8:ff::3/128", r: "ルーター ID と同じ値。" }],
        },
        { id: "r3-hello", l: "Hello パケット", ly: "L3", v: "ネイバー：10.255.0.1", r: "R1 の Hello を受け取ると、自分の Hello のネイバー欄に 10.255.0.1 を書いて返す。これで R1 は 2-Way になる。" },
        { id: "r3-dr", l: "DR", ly: "L3", v: "那覇〜沖縄市・名護〜沖縄市の回線", r: "DR として、その回線の network-LSA を作る。", c: [{ id: "r3-nlsa", l: "network-LSA", ly: "L3", r: "R3 が DR の2本の回線について、つながるルーター（R1 と R3、R2 と R3）を書いて配る。" }] },
        {
          id: "r3-rlsa", l: "router-LSA", ly: "L3", v: "R3：R2 へ 10・10.3.0.0/24 へ 1（R1 へのリンクは消える）",
          r: "回線が切れると、R1 へのリンクを外した router-LSA を作り直し、名護の R2 へ LSU で送る。",
          c: [
            { id: "r3-seq", l: "LS シーケンス番号", ly: "L3", r: "作り直したので1増える。受け取った側は番号で新しいほうと分かる。" },
            { id: "r3-lsu", l: "LSU", ly: "L3", r: "作り直した LSA を、残った名護〜沖縄市の回線に送る。" },
          ],
        },
        { id: "r3-conn", l: "直結経路", ly: "L3", v4: "C 10.3.0.0/24 Te0/0/0", v6: "C 2001:db8:3:1::/64 Te0/0/0", r: "サーバーの LAN。router-LSA に載せて R1・R2 に知らせる。" },
        { id: "r3-passive", l: "passive-interface", ly: "L3", v: "passive-interface Te0/0/0", r: "サーバーの LAN には Hello を出さない。" },
        {
          id: "r3-rt", l: "ルーティングテーブル", ly: "L3",
          r: "那覇の LAN への戻りの道。直接ならコスト 20、名護回りなら 30。",
          c: [{ id: "r3-nh", l: "ネクストホップ", ly: "L3", v4: "10.0.13.1（R1）→ 切断後 10.0.23.1（R2）", v6: "fe80::1（R1）→ 切断後 fe80::2（R2）", r: "行きと同じく、戻りも名護回りに変わる。" }],
        },
        {
          id: "r3-carrier", l: "リンクアップのまま", full: "回線が切れてもリンクアップのまま", t: false, ly: "L2",
          d: "広域イーサネットのように間に事業者の機器が入る回線では、途中で切れてもルーターの口はリンクアップのままのことがある。口が down しないので、ルーターはすぐには気づけない。",
          s: [RFC(5880, "BFD")],
          r: "R1 の Gi0/1 も R3 の Gi0/1 も up のまま。だから Hello が途絶えるか BFD が止まるまで、OSPF は切れたと分からない。",
        },
        { id: "r3-bfd", l: "BFD", ly: "L4", r: "R1 との BFD が 150 ミリ秒止まると、R3 も OSPF に知らせ、R1 とのネイバーを Down にする。" },
      ],
    },

    /* ---------------- 沖縄市のデータセンター ---------------- */
    {
      id: "srv", l: "業務サーバー", full: "業務サーバー（沖縄市のデータセンター）", zone: "odc", col: 0, row: 1, icon: "server", t: false,
      v4: "10.3.0.80", v6: "2001:db8:3:1::80",
      d: "社員が使う業務アプリを動かすサーバー。OSPF には加わらず、デフォルトゲートウェイの R3 に返事を渡すだけ。",
      s: [RFC(9293, "TCP")],
      r: "通信の行き先。途中の道が変わっても、同じ TCP の接続のまま応答を返し続ける。",
      c: [
        { id: "srv-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.3.0.80", v6: "2001:db8:3:1::80", r: "宛先のアドレス。途中で書き換わらない。" },
        { id: "srv-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.3.0.1", v6: "fe80::3", r: "R3 の LAN 側。" },
        { id: "srv-tcp", l: "TCP", ly: "L4", v: "443 番で待ち受け", r: "パケットが数個落ちても、再送で埋めて接続を保つ。" },
      ],
    },
  ],
  links: [
    ["pc", "sw"], ["sw", "r1"], ["r1", "r3"], ["r1", "r2"], ["r2", "r3"], ["r3", "srv"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "3台に OSPF を設定する。R1 は Loopback0 の 10.255.0.1 をルーター ID にし、router ospf 1・network 10.0.0.0 0.255.255.255 area 0 で全部の口を エリア 0 に入れる。基準の帯域は 10000 Mbps にそろえる。", path: ["r1"], on: ["r1-ospf", "r1-pid", "r1-area", "r1-netcmd", "r1-wild", "r1-rid", "r1-lo", "r1-ridcmd", "r1-refbw", "r1-passive"] },
    { ip: 6, t: "IPv6 は ipv6 unicast-routing を入れ、OSPFv3 をインタフェースごとに有効にする（ipv6 ospf 1 area 0）。ルーター ID は IPv4 と同じ 32 ビットの 10.255.0.1。", path: ["r1"], on: ["r1-v3", "r1-v6uni", "r1-v6area", "r1-v3rid", "r1-lo", "r1-refbw", "r1-passive"] },
    { ip: 4, t: "R1 が那覇〜沖縄市の回線（Gi0/1）に Hello を出す。宛先は全 OSPF ルーター宛ての 224.0.0.5、TTL は 1。中身はルーター ID・エリア・Hello とデッドの間隔で、ネイバー欄はまだ空。", path: ["r1", "r3"], pk: [
      { seg: ["r1", "r3"], dmac: "01:00:5E:00:00:05", smac: "00:00:5E:00:53:13", sip: "10.0.13.1", dip: "224.0.0.5", ttl: "1", "プロトコル": "89（OSPF）", "タイプ": "1（Hello）", "ルーター ID": "10.255.0.1", "エリア": "0", "Hello／デッド": "10／40 秒", "ネイバー": "（なし）", note: "宛先 MAC はマルチキャストの IP から決まる値。TTL 1 なので R3 より先へは行かない。" },
    ], on: ["r1-hello", "r1-mcast", "r1-mmac", "r1-hint", "r1-dead", "r1-match", "r1-down"] },
    { ip: 6, t: "OSPFv3 の Hello は、R1 のリンクローカルアドレス fe80::1 から FF02::5 へ送る。ホップリミットは 1。", path: ["r1", "r3"], pk: [
      { seg: ["r1", "r3"], dmac: "33:33:00:00:00:05", smac: "00:00:5E:00:53:13", sip: "fe80::1", dip: "ff02::5", ttl: "1", "次ヘッダー": "89（OSPF）", "タイプ": "1（Hello）", "ルーター ID": "10.255.0.1", "エリア": "0", "Hello／デッド": "10／40 秒", "ネイバー": "（なし）", note: "送信元は口ごとのリンクローカルアドレス。グローバルアドレスは使わない。" },
    ], on: ["r1-hello", "r1-ff025", "r1-mmac", "r1-v3lla", "r1-hint", "r1-dead", "r1-down"] },
    { t: "R3 は Hello を受け取り、R1 を Init として覚える。間隔もエリアも合うので、自分の Hello のネイバー欄に 10.255.0.1 を入れて返す。R1 はそれを見て 2-Way になる。", path: ["r3", "r1"], on: ["r3-hello", "r1-init", "r1-2way", "r1-nbr", "r1-match"] },
    { t: "この回線はイーサネットなので、ネットワークタイプは broadcast。Waiting の間に DR がいないと分かり、優先度が同じ 1 なのでルーター ID の大きい R3 が DR、R1 が BDR になる。", path: ["r1", "r3"], on: ["r1-bcast", "r1-waiting", "r1-prio", "r1-dr", "r1-bdr", "r3-dr", "r3-rid", "r1-drnp"] },
    { t: "ExStart：ルーター ID の大きい R3 が主、R1 が従になる。Exchange：DBD で LSDB の目次を見せ合う。DBD は相手のアドレス宛てのユニキャストで送り、MTU もここで比べる。", path: ["r3", "r1", "r3"], pk: [
      { seg: ["r3", "r1"], dmac: "00:00:5E:00:53:13", smac: "00:00:5E:00:53:31", sip: ["10.0.13.2", "fe80::3"], dip: ["10.0.13.1", "fe80::1"], ttl: "1", "タイプ": "2（DBD）", "ルーター ID": "10.255.0.3", "MTU": "1500", "主／従": "主（I・M・MS ビット）", note: "Hello と違い、DBD は相手1台宛て。宛先 MAC も R1 の口の MAC になる。" },
      { seg: ["r1", "r3"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:13", sip: ["10.0.13.1", "fe80::1"], dip: ["10.0.13.2", "fe80::3"], ttl: "1", "タイプ": "2（DBD）", "ルーター ID": "10.255.0.1", "MTU": "1500", "主／従": "従（主の番号に合わせる）" },
    ], on: ["r1-exstart", "r1-master", "r1-dbd", "r1-mtu", "r1-ptype"] },
    { t: "Loading：R1 は目次と比べて足りない LSA を LSR で頼み、R3 が LSU で本体を送り、R1 が LSAck で受け取りを返す。全部そろって Full。", path: ["r1", "r3", "r1"], on: ["r1-full", "r1-lsr", "r1-lsu", "r1-lsack", "r1-lsdb"] },
    { t: "同じように那覇〜名護（DR は R2）と名護〜沖縄市（DR は R3、BDR は R2）でも Full になる。show ip ospf neighbor で R1 から 2 台が FULL と見える。", path: ["r1", "r2", "r3"], on: ["r2-dr", "r2-bdr", "r2-rid", "r1-shownbr", "r1-nbr"] },
    { t: "3台が router-LSA（DR は network-LSA も）を作ってフラッディングし、同じ LSDB を持つ。show ip ospf database の一覧が3台でそろう。", path: ["r1", "r2", "r3", "r1"], on: ["r1-lsa", "r1-rlsa", "r1-nlsa", "r3-nlsa", "r1-flood", "r1-seq", "r2-lsdb", "r1-showdb"] },
    { ip: 4, t: "R1 が SPF（ダイクストラ法）を計算する。沖縄市のサーバーの LAN へは、直接 10＋1＝11、名護回り 10＋10＋1＝21。11 の道をルーティングテーブルに載せる（O 10.3.0.0/24 [110/11] via 10.0.13.2）。", path: ["r1"], on: ["r1-spf", "r1-tree", "r1-cost", "r1-metric", "r1-rt", "r1-showroute", "r1-nh"] },
    { ip: 6, t: "OSPFv3 でも同じ計算をする。ネクストホップは R3 のリンクローカルアドレス fe80::3 と口 Gi0/1 の組で載る。", path: ["r1"], on: ["r1-spf", "r1-cost", "r1-metric", "r1-v3lsa", "r1-showv6", "r1-lla", "r1-nh"] },
    { t: "仮に同じ宛先へスタティックルートも書いてあれば、AD 1 が OSPF の 110 に勝つ。ここでは書かず、OSPF に任せる。コストが等しい道が2本あれば ECMP で分けて送る。", path: ["r1"], on: ["r1-ad", "r1-static", "r1-iproute", "r1-ecmp", "r1-maxpaths"] },
    { ip: 4, t: "那覇の PC が業務サーバー 10.3.0.80 へつなぐ。宛先は LAN の外なので、ARP で R1 の MAC を調べる。", path: ["pc", "sw", "r1", "sw", "pc"], on: ["pc-addr", "pc-mask", "pc-gw", "pc-arp", "sw-table", "sw-flood"] },
    { ip: 6, t: "那覇の PC が 2001:db8:3:1::80 へつなぐ。近隣探索で fe80::1（R1）の MAC を調べる。", path: ["pc", "sw", "r1", "sw", "pc"], on: ["pc-addr", "pc-prefix", "pc-gua", "pc-gw", "pc-nd"] },
    { ip: 4, t: "TCP の SYN を送る。R1 はテーブルを見て直接の回線（Gi0/1）で R3 へ、R3 はサーバーの LAN へ渡す。MAC はルーターごとに付け替わり、TTL が1ずつ減る。", path: ["pc", "sw", "r1", "r3", "srv"], pk: [
      { seg: ["pc", "r1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "10.1.0.10", dip: "10.3.0.80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["r1", "r3"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:13", sip: "10.1.0.10", dip: "10.3.0.80", ttl: "63", sport: "50000", dport: "443", note: "OSPF で選んだネクストホップ 10.0.13.2（R3）の MAC に付け替え、TTL を1減らす。" },
      { seg: ["r3", "srv"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:30", sip: "10.1.0.10", dip: "10.3.0.80", ttl: "62", sport: "50000", dport: "443" },
    ], on: ["pc-tcp", "pc-port", "pc-frame", "pc-ip4hdr", "r1-rt", "r1-nh", "r1-ttl", "r3-conn"] },
    { ip: 6, t: "TCP の SYN を送る。R1 は fe80::3（R3）へ、R3 はサーバーの LAN へ渡す。アドレスは端から端まで変わらない。", path: ["pc", "sw", "r1", "r3", "srv"], pk: [
      { seg: ["pc", "r1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1:1::10", dip: "2001:db8:3:1::80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["r1", "r3"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:13", sip: "2001:db8:1:1::10", dip: "2001:db8:3:1::80", ttl: "63", sport: "50000", dport: "443", note: "ネクストホップ fe80::3 の MAC に付け替える。ホップリミットが1減る。" },
      { seg: ["r3", "srv"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:30", sip: "2001:db8:1:1::10", dip: "2001:db8:3:1::80", ttl: "62", sport: "50000", dport: "443" },
    ], on: ["pc-tcp", "pc-port", "pc-frame", "pc-ip6hdr", "r1-lla", "r1-nh", "r1-ttl", "r3-conn"] },
    { t: "サーバーが SYN/ACK を返す。R3 も OSPF で選んだ直接の回線で R1 へ戻し、接続ができる。traceroute では 10.1.0.1 → 10.0.13.2 → サーバーと見える。", path: ["srv", "r3", "r1", "sw", "pc"], on: ["srv-tcp", "srv-gw", "r3-rt", "r3-nh", "pc-tracert"] },
    { t: "R1 と R3 は回線の両端で BFD のセッションを張り、50 ミリ秒ごとに制御パケットを送り合う。3回続けて届かなければ切れたとみなす。", path: ["r1", "r3", "r1"], on: ["r1-bfd", "r1-bfdall", "r1-bfdudp", "r3-bfd", "r2-bfd"] },
    { t: "那覇〜沖縄市の回線が事業者の区間で切れる。広域イーサネットなので R1・R3 の口はリンクアップのまま。BFD の制御パケットが 150 ミリ秒届かず、R1 も R3 もネイバーを Down にする。", path: ["r1"], on: ["r3-carrier", "r1-bfd", "r3-bfd", "r1-down", "r1-conv"] },
    { t: "R1 は R3 へのリンクを外した router-LSA を作り直し（シーケンス番号を1増やす）、残った名護の回線に LSU で送る。R1 はこの回線の BDR なので宛先は 224.0.0.5。R2 は LSAck を返し、R3 へもフラッディングする。", path: ["r1", "r2", "r3"], pk: [
      { seg: ["r1", "r2"], dmac: ["01:00:5E:00:00:05", "33:33:00:00:00:05"], smac: "00:00:5E:00:53:12", sip: ["10.0.12.1", "fe80::1"], dip: ["224.0.0.5", "ff02::5"], ttl: "1", "タイプ": "4（LSU）", "LSA": "router-LSA（R1）", "シーケンス番号": "0x80000002", note: "DR か BDR の口から送る LSU は全 OSPF ルーター宛て。DROTHER なら 224.0.0.6 宛てになる。" },
      { seg: ["r2", "r3"], dmac: ["01:00:5E:00:00:05", "33:33:00:00:00:05"], smac: "00:00:5E:00:53:23", sip: ["10.0.23.1", "fe80::2"], dip: ["224.0.0.5", "ff02::5"], ttl: "1", "タイプ": "4（LSU）", "LSA": "router-LSA（R1）", "シーケンス番号": "0x80000002", note: "R2 が受け取った LSA を、もう一方の回線へ送り直す（フラッディング）。中身の LSA は R1 が作ったまま。" },
    ], on: ["r1-lsu", "r1-rlsa", "r1-seq", "r1-flood", "r2-lsu", "r2-lsack", "r1-mcast"] },
    { t: "R3 も R1 へのリンクを外した router-LSA を作り、名護の R2 経由で R1 に届ける。3台の LSDB がまたそろう。", path: ["r3", "r2", "r1"], on: ["r3-rlsa", "r3-seq", "r3-lsu", "r2-lsu", "r1-lsack", "r1-lsdb"] },
    { ip: 4, t: "3台が SPF をやり直す。R1 から沖縄市のサーバーの LAN へは名護回りの 21 しか残らず、テーブルが O 10.3.0.0/24 [110/21] via 10.0.12.2, Gi0/2 に変わる。", path: ["r1"], on: ["r1-spf", "r1-tree", "r1-metric", "r1-showroute", "r1-nh", "r1-conv"] },
    { ip: 6, t: "OSPFv3 でも SPF をやり直し、ネクストホップが fe80::2（R2）と Gi0/2 の組に変わる。", path: ["r1"], on: ["r1-spf", "r1-tree", "r1-showv6", "r1-lla", "r1-nh"] },
    { ip: 4, t: "PC の次のセグメントは名護回りで届く。TTL は R1・R2・R3 で3つ減る。切れた間に落ちた1〜2個は TCP が再送し、接続はそのまま続く。", path: ["pc", "sw", "r1", "r2", "r3", "srv"], pk: [
      { seg: ["pc", "r1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "10.1.0.10", dip: "10.3.0.80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["r1", "r2"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:12", sip: "10.1.0.10", dip: "10.3.0.80", ttl: "63", sport: "50000", dport: "443", note: "ネクストホップが R2（10.0.12.2）に変わったので、宛先 MAC も R2 の口の MAC になる。" },
      { seg: ["r2", "r3"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:23", sip: "10.1.0.10", dip: "10.3.0.80", ttl: "62", sport: "50000", dport: "443", note: "R2 は自分のテーブルで R3 へ渡す。ルーターが1台増えた分、TTL がもう1つ減る。" },
      { seg: ["r3", "srv"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:30", sip: "10.1.0.10", dip: "10.3.0.80", ttl: "61", sport: "50000", dport: "443" },
    ], on: ["pc-retrans", "r1-nh", "r1-ttl", "r2-rt", "r2-nh", "r2-ttl", "r3-conn"] },
    { ip: 6, t: "IPv6 のセグメントも名護回りで届く。ホップリミットが3つ減る。TCP の再送で接続は続く。", path: ["pc", "sw", "r1", "r2", "r3", "srv"], pk: [
      { seg: ["pc", "r1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1:1::10", dip: "2001:db8:3:1::80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["r1", "r2"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:12", sip: "2001:db8:1:1::10", dip: "2001:db8:3:1::80", ttl: "63", sport: "50000", dport: "443", note: "ネクストホップ fe80::2（R2）の MAC に付け替える。" },
      { seg: ["r2", "r3"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:23", sip: "2001:db8:1:1::10", dip: "2001:db8:3:1::80", ttl: "62", sport: "50000", dport: "443" },
      { seg: ["r3", "srv"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:30", sip: "2001:db8:1:1::10", dip: "2001:db8:3:1::80", ttl: "61", sport: "50000", dport: "443" },
    ], on: ["pc-retrans", "r1-lla", "r1-nh", "r2-rt", "r2-nh", "r2-ttl"] },
    { t: "戻りも R3 のテーブルが変わり、名護回り（コスト 30）で PC へ届く。traceroute では 10.1.0.1 → 10.0.12.2 → 10.0.23.2 → サーバーと、1つ増えて見える。", path: ["srv", "r3", "r2", "r1", "sw", "pc"], on: ["srv-tcp", "r3-rt", "r3-nh", "pc-tracert", "pc-ping"] },
    { t: "回線が直ると、Hello と BFD がまた届き、Init から Full まで進む。新しい LSA が広がって SPF がやり直され、コスト 11 の直接の道に戻る。", path: ["r1", "r3", "r1"], on: ["r1-hello", "r1-full", "r1-flood", "r1-spf", "r1-showroute"] },
  ],
  faults: [
    {
      id: "hello-mismatch", l: "名護の Hello とデッドの間隔が違い、迂回路ができていない",
      after: 8,
      at: "r2",
      steps: [
        { t: "名護の R2 だけ Gi0/1 の Hello 間隔を 5 秒（デッド 20 秒）に変えてあった。R1 の Hello（10／40 秒）を受け取った R2 は、間隔が合わないので黙って捨てる。R1 から見て R2 は Down のまま。", path: ["r1", "r2"], on: ["r1-hello", "r1-hint", "r1-dead", "r1-match", "r1-down"] },
        { t: "R1 の LSDB には那覇〜名護のつながりがない。ふだんは直接の回線で届くので、だれも気づかない。", path: ["r1"], on: ["r1-lsdb", "r1-tree", "r1-shownbr"] },
        { t: "那覇〜沖縄市の回線が切れると、R1 には沖縄市への道が1本も残らない。経路が消え、R1 は PC に ICMP の到達不能を返す。PC の ping は「宛先ホストに到達できません」、業務アプリは接続エラーになる。", path: ["pc", "sw", "r1", "sw", "pc"], on: ["r1-rt", "r1-conv", "pc-ping"] },
      ],
      check: "R1 で show ip ospf neighbor に R2 が出ないなら、両端で show ip ospf interface Gi0/1・Gi0/2 の Hello／Dead の値、エリア、認証を比べる。debug ip ospf hello で「Mismatched hello parameters」が出る。",
    },
    {
      id: "static-ad", l: "昔のスタティックルート（AD 1）が残り、名護回りに切り替わらない",
      after: 12,
      at: "r1",
      steps: [
        { t: "R1 に ip route 10.3.0.0 255.255.255.0 10.0.13.2 が残っていた。AD 1 のスタティックが OSPF（110）に勝ち、テーブルには S 10.3.0.0/24 が載る。ふだんは同じ道なので気づかない。", path: ["r1"], on: ["r1-static", "r1-iproute", "r1-ad", "r1-rt", "r1-dyn"] },
        { t: "那覇〜沖縄市の回線が切れる。OSPF は BFD で気づいて名護回りを計算するが、R1 の口 Gi0/1 はリンクアップのままなので、スタティックルートは消えずに勝ち続ける。", path: ["r1"], on: ["r3-carrier", "r1-spf", "r1-ad"] },
        { t: "PC のパケットは切れた回線へ送られ続け、どこにも届かない（ブラックホール）。ping は「要求がタイムアウトしました」、業務アプリは固まったあと接続が切れる。", path: ["pc", "sw", "r1"], on: ["r1-nh", "r1-bh", "pc-ping", "pc-retrans"] },
      ],
      check: "show ip route 10.3.0.80 で S（スタティック）が選ばれていないかを見る。スタティックを消すか、AD 250 のフローティングスタティックルートに書き直し、OSPF の経路を表に出す。",
    },
    {
      id: "no-bfd", l: "BFD がなく、デッド間隔の 40 秒まで通信が止まる",
      after: 18,
      at: "r1",
      steps: [
        { t: "BFD を設定していない。那覇〜沖縄市の回線が切れても、広域イーサネットなので口はリンクアップのまま。R1 は R3 の Hello が来なくなったことしか手がかりがない。", path: ["r1"], on: ["r3-carrier", "r1-hello", "r1-dead"] },
        { t: "デッド間隔 40 秒が過ぎるまで、R1 は R3 を Full のまま扱い、PC のパケットを切れた回線へ送り続ける。", path: ["pc", "sw", "r1"], on: ["r1-dead", "r1-shownbr", "r1-nh"] },
        { t: "40 秒後にやっと Down になり、LSA が広がって名護回りに切り替わる。その間に TCP の再送の待ちが長くのび、業務アプリは「サーバーの応答がありません」と出して接続をやり直す。", path: ["r1", "r2", "r3"], on: ["r1-down", "r1-flood", "r1-conv", "pc-retrans"] },
      ],
      check: "show ip ospf neighbor の Dead Time と、ログの「Neighbor Down: Dead timer expired」を見る。show bfd neighbors でセッションがなければ、bfd interval と bfd all-interfaces（または ip ospf bfd）を両端に入れる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "PC からは R1 の 00:00:5E:00:53:01。OSPF の Hello は 01:00:5E:00:00:05（IPv6 は 33:33:00:00:00:05）。"],
        ["送信元MACアドレス", 48, "送った機器の口の MAC アドレス。ルーターを越えるたびに付け替わる。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度と混雑の通知。OSPF のパケットは CS6（ネットワーク制御）で送ることが多い。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。OSPF は 1、BFD は 255、PC は 64 で送る。"],
        ["プロトコル", 8, "中身の種類。OSPF は 89、TCP は 6、UDP（BFD）は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "PC は 10.1.0.10。OSPF のパケットは送る口のアドレス（R1 の Gi0/1 なら 10.0.13.1）。"], ["宛先IPアドレス", 32, "サーバーは 10.3.0.80。Hello は 224.0.0.5。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。OSPFv3 は 89、TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。OSPFv3 は 1 で送る。"],
        ["送信元IPアドレス", 128, "PC は 2001:db8:1:1::10。OSPFv3 は口のリンクローカルアドレス（R1 は fe80::1）。"], ["宛先IPアドレス", 128, "サーバーは 2001:db8:3:1::80。Hello は ff02::5。"],
      ],
    },
    ospf: {
      title: "OSPFv2 の共通ヘッダーと Hello", src: [RFC(2328, "OSPFv2 A.3.1・A.3.2")],
      fields: [
        ["バージョン", 8, "2。"], ["タイプ", 8, "1 Hello・2 DBD・3 LSR・4 LSU・5 LSAck。"],
        ["パケット長", 16, "共通ヘッダーを含む OSPF パケットの長さ（バイト）。"], ["ルーター ID", 32, "送ったルーターの ID。R1 は 10.255.0.1。"],
        ["エリア ID", 32, "0.0.0.0（エリア 0）。隣と同じでないと受け入れない。"], ["チェックサム", 16, "パケットの誤りを見つける値（認証欄は除く）。"],
        ["認証タイプ", 16, "0 なし・1 平文・2 暗号（MD5 や HMAC-SHA）。"], ["認証", 64, "認証に使う値。暗号認証では鍵の番号と通し番号が入る。"],
        ["（Hello）ネットワークマスク", 32, "送った口のサブネットマスク。255.255.255.252。"], ["（Hello）Hello 間隔", 16, "10 秒。"],
        ["（Hello）オプション", 8, "E ビット（外部経路を受け入れる）など。"], ["（Hello）優先度", 8, "DR を選ぶときの値。初期値 1。"],
        ["（Hello）デッド間隔", 32, "40 秒。"], ["（Hello）DR", 32, "その回線の DR の口のアドレス。選ぶ前は 0.0.0.0。"],
        ["（Hello）BDR", 32, "その回線の BDR の口のアドレス。"], ["（Hello）ネイバー", 0, "Hello が届いている相手のルーター ID の一覧。ここに自分が載れば 2-Way。"],
      ],
    },
    ospf3: {
      title: "OSPFv3 の共通ヘッダー", src: [RFC(5340, "OSPFv3 A.3.1")],
      fields: [
        ["バージョン", 8, "3。"], ["タイプ", 8, "1〜5 は OSPFv2 と同じ（Hello・DBD・LSR・LSU・LSAck）。"],
        ["パケット長", 16, "共通ヘッダーを含む長さ（バイト）。"], ["ルーター ID", 32, "IPv6 でも 32 ビット。R1 は 10.255.0.1。"],
        ["エリア ID", 32, "0.0.0.0（エリア 0）。"], ["チェックサム", 16, "IPv6 の疑似ヘッダーを含めて計算する。"],
        ["インスタンス ID", 8, "1本のリンクで複数の OSPFv3 を動かすときに見分ける番号。初期値 0。"], ["予約", 8, "0。OSPFv2 の認証欄はなくなった。"],
      ],
    },
  },
};
