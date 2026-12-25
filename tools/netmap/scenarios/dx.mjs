/*
  シナリオ32：那覇の工場から、東京のクラウド（AWS の VPC）へ専用線（Direct Connect）でつなぐ

  書き方は web.mjs と同じ（build.mjs が common/netmap/dx.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  構成は仮の例：那覇の工場のルーターから、キャリアの広域イーサネット（L2 の閉域網）で東京の接続拠点まで運び、
  接続拠点の構内配線（クロスコネクト）で AWS の Direct Connect のルーターにつなぐ（1 Gbps の専用接続）。
  その上に VLAN 101 のプライベート仮想インタフェース（VIF）を作り、仮想プライベートゲートウェイ（VGW）と eBGP で経路を交換する。
  インターネット VPN（Site-to-Site VPN、IPsec）を予備の道にし、専用線が切れたら BFD と BGP で切り替える。
  拠点どうしのインターネット VPN は s2s.mjs（シナリオ19）、PC 1台のリモートアクセス VPN は vpn.mjs（シナリオ3）で扱う。ここは専用線と BGP が主役。
  接続拠点の場所は仮の例（大手町に置いた）。実際の東京の接続拠点は AT TOKYO の中央データセンター（CC1）や Equinix TY2 など（AWS の一覧による）。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849・RFC 7042）と、私設の 10.0.0.0/8・172.16.0.0/12。AS 番号は私設（RFC 6996）。
  工場 10.30.0.0/16（2001:db8:30::/48）、VPC 10.100.0.0/16（2001:db8:100::/56）、専用線の BGP の両端 172.16.10.0/30（IPv6 は /125）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const DX = (page, title) => ({ label: `AWS Direct Connect ユーザーガイド「${title}」`, href: `https://docs.aws.amazon.com/directconnect/latest/UserGuide/${page}.html` });
const VPC = (page, title) => ({ label: `Amazon VPC ユーザーガイド「${title}」`, href: `https://docs.aws.amazon.com/vpc/latest/userguide/${page}.html` });
const S2S = (page, title) => ({ label: `AWS Site-to-Site VPN ユーザーガイド「${title}」`, href: `https://docs.aws.amazon.com/vpn/latest/s2svpn/${page}.html` });
const DXWHAT = DX("Welcome", "What is Direct Connect?");
const DXVIF = DX("WorkingWithVirtualInterfaces", "Virtual interfaces and hosted virtual interfaces");
const DXBGP = DX("routing-and-bgp", "Routing policies and BGP communities");
const DXLIM = DX("limits", "Direct Connect quotas");
const DXDED = DX("dedicated_connection", "Dedicated Direct Connect connections");
const DXSET = DX("bgp-specific-settings", "BGP specific settings");
const IEEE1 = { label: "IEEE 802.1 作業部会（802.1Q・802.1ad）", href: "https://www.ieee802.org/1/" };

export default {
  id: "dx",
  order: 32,
  title: "那覇の工場からクラウドの VPC に専用線（Direct Connect）でつなぐ",
  lead: "那覇の工場の社内 LAN から、キャリアの閉域網と東京の接続拠点を通って、クラウド（AWS の東京リージョン）の VPC にある業務システムへ。専用線の物理接続・VLAN・BGP・ジャンボフレーム、インターネット VPN への切り替えまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "flan", label: "工場の社内LAN", place: "okinawa", line: 0 },
    { id: "fedge", label: "工場の出口（回線2本）", place: "okinawa", line: 0 },
    { id: "carrier", label: "キャリアの閉域網（広域イーサネット）", place: "tokyo", line: 0 },
    { id: "dxloc", label: "接続拠点のデータセンター（仮の例）", place: "tokyo", line: 0 },
    { id: "inet", label: "インターネット（予備の道）", place: "tokyo", line: 1 },
    { id: "aws", label: "クラウド（AWS 東京リージョンの VPC）", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（工場は那覇、接続拠点とクラウドは東京） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "工場（社内 LAN とルーター、回線2本）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "接続拠点（仮の例）とクラウドの東京リージョン", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。キャリアの閉域網もインターネットも、この道を通る例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["cer", "wan"], ["cer", "isp"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "AWS「AWS Direct Connect Locations」（東京は AT TOKYO CC1 Chuo Data Center・Equinix TY2 など。大手町は仮の例）", href: "https://aws.amazon.com/directconnect/locations/" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    DXWHAT, DXDED, DXVIF, DXBGP, DXLIM, DXSET, DX("ts-layer-2", "Troubleshoot layer 2 (data link) issues"), DX("ts-routing", "Troubleshoot routing issues"),
    VPC("route-tables-priority", "How route priority works"), VPC("vpc-security-groups", "Security groups"),
    S2S("vpn-route-priority", "Route tables and AWS Site-to-Site VPN route priority"), S2S("CGRequirements", "Requirements for a customer gateway device"), S2S("ipv4-ipv6", "IPv4 and IPv6 traffic"),
    RFC(4271, "BGP-4"), RFC(5880, "BFD"), RFC(5881, "BFD（1ホップ）"), RFC(2385, "BGP の TCP MD5 署名"), RFC(6996, "プライベート AS 番号"), RFC(4760, "BGP のマルチプロトコル拡張"),
    RFC(1191, "Path MTU Discovery"), RFC(8201, "IPv6 の Path MTU Discovery"), RFC(4301, "IPsec のアーキテクチャ"), RFC(4303, "ESP"), RFC(7296, "IKEv2"), RFC(3706, "DPD"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"), IEEE1,
  ],
  devices: [
    /* ---------------- 工場の社内LAN ---------------- */
    {
      id: "fsv", l: "工場サーバー", full: "工場の生産管理サーバー", zone: "flan", col: 0, row: 1, icon: "server", t: false,
      v4: "10.30.1.10", v6: "2001:db8:30:1::10",
      d: "工場の生産ラインの実績や検査の画像をためるサーバー。決まった時刻に、クラウドの業務システムへまとめて送る。",
      s: [DXWHAT],
      r: "このシナリオの出発点。大きなデータを送るので、専用線の太さと安定した遅れ、ジャンボフレームを生かしたい。",
      c: [
        {
          id: "fsv-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.30.1.10/24", v6: "2001:db8:30:1::10/64",
          r: "工場の LAN のアドレス。VPC の 10.100.0.0/16 と重ならないように、工場とクラウドで範囲を分けて決めておく。",
          c: [
            { id: "fsv-private", l: "プライベートIPアドレス", t: "プライベート IP アドレス", ly: "L3", ip: 4, v: "10.30.0.0/16", r: "専用線の中では NAT をしないので、VPC の業務システムには送信元 10.30.1.10 がそのまま見える。", rel: ["app-sgrule"] },
            { id: "fsv-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:30:1::10", r: "IPv6 では工場のアドレスもインターネットで通じる形。専用線の BGP では、この /48 を AWS に教える。" },
          ],
        },
        { id: "fsv-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.30.1.1", v6: "fe80::1", r: "自分のサブネットの外あては、まず L3 スイッチに渡す。クラウドへどの道で行くかは、その先の工場のルーターが決める。", rel: ["sw-svi"] },
        {
          id: "fsv-mtu", l: "MTU", ly: "L2", v: "9001バイト",
          r: "VPC の EC2 と同じ 9001 にそろえる。途中の機器が全部 9001 以上を通せないと、大きいパケットだけが落ちる。",
          rel: ["cer-mtu", "dxr-jumbo", "wan-mtu"],
          c: [
            { id: "fsv-jumbo", l: "ジャンボフレーム", ly: "L2", v: "IP 9001 バイト＝フレーム 9023 バイト（タグ込み）", r: "1つのフレームに多く入れると、同じ量を送るパケットの数が約6分の1になり、ヘッダーと処理の手間が減る。" },
            { id: "fsv-mss", l: "MSS", ly: "L4", v4: "8961（9001−40）", v6: "8941（9001−60）", r: "SYN で相手に知らせる、1つのセグメントに入れるデータの上限。MTU からヘッダーの分を引いた値。" },
          ],
        },
        {
          id: "fsv-pmtud", l: "Path MTU Discovery", ly: "L3",
          r: "途中に MTU の小さい区間があっても、ルーターが ICMP で知らせてくれれば送り手が小さくし直せる。L2 の機器は ICMP を返せないので、L2 の区間で落ちると気づけない。",
          c: [
            { id: "fsv-df", l: "DF ビット", ly: "L3", ip: 4, r: "「分割するな」の印。付いていると、途中のルーターは分割せずに捨てて ICMP を返す。" },
            { id: "fsv-ptb", l: "Packet Too Big", ly: "L3", ip: 6, r: "IPv6 では途中で分割しないので、大きすぎるとルーターがこの ICMPv6 を返す。" },
            { id: "fsv-icmp", l: "ICMP", ly: "L3", r: "「分割が必要」の知らせは ICMP で返る。途中のファイアウォールで ICMP を止めると、Path MTU Discovery が働かない。" },
            { id: "fsv-ping", l: "ping", ly: "L3", v: "ping -M do -s 8973 10.100.1.20", r: "DF を付けて大きさを変えながら送ると、どの大きさから落ちるかで通り道の MTU が分かる。8973 は 9001 から IP と ICMP のヘッダー 28 バイトを引いた値。" },
          ],
        },
        {
          id: "fsv-https", l: "HTTPS", ly: "L7", v: "TCP 443",
          r: "業務システムの API へ、生産の実績を HTTPS で送る。専用線は暗号化されないので、中身は TLS で守る。",
          rel: ["app-api"],
          c: [
            { id: "fsv-tls", l: "TLS", ly: "TLS", r: "専用線もキャリアの網も暗号化はしない。閉域網でも、中身は TLS で守るのが基本。", rel: ["app-cert"] },
            { id: "fsv-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK。SYN に MSS を入れて、互いに受け取れる大きさを知らせ合う。" },
            { id: "fsv-tcp", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "下の図で、どこにどの値が入るかを確かめる。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "fsv-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先のアドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.30.1.10、宛先 10.100.1.20。専用線の中では NAT がないので最後まで変わらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "fsv-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:30:1::10、宛先 2001:db8:100:1::20。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "l3sw", l: "L3スイッチ", full: "工場の L3 スイッチ", zone: "flan", col: 1, row: 1, icon: "network", t: "L3 スイッチ",
      r: "工場の中の VLAN をまとめ、VLAN の間をルーティングする。外あてはデフォルトルートで工場のルーターへ渡す。",
      c: [
        { id: "sw-vlan", l: "VLAN", ly: "L2", v: "VLAN 30（サーバー）・VLAN 40（製造ライン）", r: "サーバーと製造ラインの機械を別のブロードキャストドメインに分ける。この VLAN は工場の中だけのもので、専用線の VLAN 101 とは別。" },
        { id: "sw-svi", l: "SVI", ly: "L3", v4: "interface Vlan30：10.30.1.1", v6: "fe80::1", r: "VLAN 30 のゲートウェイ。サーバーのデフォルトゲートウェイはこのアドレス。" },
        { id: "sw-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → 10.30.255.2（工場のルーター）", v6: "::/0 → 工場のルーター", r: "工場の外あては、クラウドもインターネットもまとめて工場のルーターへ。" },
        { id: "sw-mtu", l: "スイッチの MTU", t: false, ly: "L2", v: "9216 バイト", d: "スイッチのポートが通せるフレームの大きさの上限。ジャンボフレームを使うには、通り道のスイッチのポートすべてで大きくしておく。", s: [DXWHAT], r: "サーバーからルーターまでの区間もジャンボフレームを通せるように、余裕をもって大きくしてある。", rel: ["fsv-jumbo"] },
      ],
    },

    /* ---------------- 工場の出口 ---------------- */
    {
      id: "cer", l: "工場ルーター", full: "工場のルーター（専用線と VPN の両方の出口）", zone: "fedge", col: 0, row: 1, icon: "router", t: false,
      d: "工場の LAN と外をつなぐルーター。専用線の側では AWS と BGP で経路を交換し、インターネットの側では予備の IPsec VPN を張る。AWS の文書ではカスタマールーター・カスタマーゲートウェイと呼ぶ。",
      s: [DXWHAT, S2S("CGRequirements", "Requirements for a customer gateway device")],
      r: "このシナリオの主役の1台。専用線と VPN のどちらで VPC へ送るかを、BGP で覚えた経路で決める。",
      c: [
        {
          id: "cer-subif", l: "サブインタフェース", ly: "L2", v: "Gi0/0.101",
          r: "専用線につながる物理ポートの中に、VLAN 101 用の論理的なインタフェースを作る。BGP のアドレスはここに付ける（物理ポートに付けると通じない）。",
          rel: ["dxr-pvif"],
          c: [
            {
              id: "cer-dot1q", l: "IEEE 802.1Q", ly: "L2", v: "VLAN 101",
              r: "Direct Connect では、通り道全体で 802.1Q のタグが必要。VIF ごとに決めた VLAN 番号で、どの仮想インタフェースのフレームかを見分ける。",
              c: [{ id: "cer-tag", l: "802.1Q タグ", ly: "L2", v: "TPID 0x8100・VID 101", r: "送信元 MAC の後ろに入る4バイト。下の図で中身を確かめる。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] }],
            },
            { id: "cer-mtu", l: "MTU", full: "MTU（専用線の側）", ly: "L2", v: "9001", r: "プライベート VIF の MTU は 1500 か 9001。両端と途中のキャリアの網で、同じ大きさを通せるようにそろえる。", rel: ["dxr-jumbo", "wan-mtu"] },
            { id: "cer-arp", l: "ARP", ly: "L2", ip: 4, v: "172.16.10.1 → 00:00:5E:00:53:20", r: "BGP の相手（AWS 側 172.16.10.1）の MAC アドレスを、VLAN 101 のタグを付けて尋ねる。タグが届かないと AWS 側は答えない。" },
            { id: "cer-nd", l: "近隣探索", ly: "L3", ip: 6, v: "2001:db8:ff00::1 → 00:00:5E:00:53:20", r: "IPv6 では近隣要請（NS）と近隣広告（NA）で、AWS 側の MAC アドレスを調べる。" },
            { id: "cer-ds", l: "デュアルスタック", ly: "L3", r: "1つの VIF の上に、IPv4 の BGP と IPv6 の BGP を1本ずつ張れる。同じ版の BGP を2本は張れない。" },
          ],
        },
        {
          id: "cer-bgp", l: "BGP", full: "BGP（専用線の側）", ly: "L3",
          r: "AWS と経路を教え合う。工場は 10.30.0.0/16 などを、AWS は VPC の 10.100.0.0/16 を広告する。Direct Connect では BGP が必須。",
          rel: ["vgw-asn"],
          c: [
            {
              id: "cer-ebgp", l: "eBGP", t: false, ly: "L3", v: "AS 65001 ⇔ AS 64512",
              d: "違う AS の間で張る BGP（外部 BGP）。同じ AS の中の BGP（iBGP）と区別して呼ぶ。ふつうは直結した相手と張り、受け取った経路の AS_PATH に相手の AS 番号が付く。",
              s: [RFC(4271, "BGP-4")],
              r: "工場（AS 65001）と VGW（AS 64512）は違う AS なので eBGP。両側で同じ AS 番号は使えない。",
              c: [
                { id: "cer-asn", l: "AS番号", t: false, ly: "L3", v: "工場：65001", d: "BGP で AS（1つの方針で運用されるネットワークのまとまり）を見分ける番号。16 ビットと 32 ビットがある。", s: [RFC(4271, "BGP-4")], r: "OPEN で自分の AS 番号を名乗る。相手側に設定した番号と違うと、BGP はつながらない。" },
                { id: "cer-privasn", l: "プライベートAS番号", t: false, ly: "L3", v: "64512〜65534（16 ビット）", d: "組織の中だけで自由に使ってよい AS 番号の範囲。インターネットには出さない。", s: [RFC(6996, "プライベート AS 番号"), DXVIF], r: "インターネットに経路を出さないプライベート VIF なので、工場は私設の 65001 を使う。" },
                { id: "cer-peer", l: "BGPの相手のアドレス", t: false, ly: "L3", v4: "工場 172.16.10.2/30 ⇔ AWS 172.16.10.1/30", v6: "工場 2001:db8:ff00::2 ⇔ AWS 2001:db8:ff00::1（/125）", d: "BGP の接続を張る両端の IP アドレス。Direct Connect では VIF を作るときに決める。IPv4 は自分で決めることもできるが、IPv6 は Amazon が /125 を割り当て、自分では選べない。", s: [DXVIF], r: "サブインタフェースに付けたこのアドレスどうしで TCP 179 番の接続を張る。IPv6 の値は例で、実際は Amazon のアドレスになる。" },
                { id: "cer-md5", l: "MD5 認証", full: "BGP の MD5 認証（TCP MD5 署名）", t: false, ly: "L4", v: "TCP オプション 19", d: "BGP の TCP セグメントに、共有した鍵から計算した MD5 の値を付け、鍵を知らない相手のセグメントを受け付けない仕組み。今は後継の TCP-AO（RFC 5925）もある。", s: [RFC(2385, "BGP の TCP MD5 署名"), DXVIF], r: "AWS では MD5 認証が必ず有効で、外せない。鍵は自分で決めるか、Amazon に作らせる。" },
                { id: "cer-port", l: "BGP のポート", t: false, ly: "L4", v: "TCP 179", d: "BGP は TCP の上で動き、179 番で接続を待ち受ける。", s: [RFC(4271, "BGP-4")], r: "BGP の経路そのものも TCP で運ぶので、届かなかった UPDATE は TCP が送り直す。" },
              ],
            },
            {
              id: "cer-fsm", l: "BGPの状態", t: false, ly: "L3", v: "Idle → Connect → Active → OpenSent → OpenConfirm → Established",
              d: "BGP の接続が進む段階。TCP がつながり、OPEN を交わし、KEEPALIVE を受け取ると Established になり、そこで初めて経路を交換する。",
              s: [RFC(4271, "BGP-4")],
              r: "Established まで進まないと経路は1本も入らない。止まっている段階で、どこが悪いかの見当がつく。",
              c: [
                { id: "cer-open", l: "OPEN", t: false, ly: "L3", v: "AS 65001・ホールドタイム 90・BGP ID", d: "BGP の接続の最初に送るメッセージ。自分の AS 番号・ホールドタイム・BGP 識別子・使える機能（IPv6 の経路を運ぶなど）を知らせる。", s: [RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張")], r: "相手が思っている AS 番号と違えば、NOTIFICATION を返されて切られる。" },
                { id: "cer-keep", l: "キープアライブ", tc: ["ccna"], ly: "L3", v: "30 秒ごと", r: "UPDATE がなくても、BGP の KEEPALIVE を決まった間隔で送り、接続が生きていると知らせる。" },
                { id: "cer-hold", l: "ホールドタイム", full: "ホールドタイム（BGP）", t: false, ly: "L3", v: "90 秒", d: "BGP で、相手から KEEPALIVE や UPDATE が届かないまま待つ最長の時間。過ぎると接続を切り、その相手から覚えた経路を消す。OPEN で知らせ合い、小さいほうを使う。", s: [RFC(4271, "BGP-4"), DXSET], r: "AWS の初期値は 90 秒。これだけに頼ると、専用線が切れてから切り替わるまで最長 90 秒かかる。", rel: ["cer-bfd"] },
                { id: "cer-notif", l: "NOTIFICATION", t: false, ly: "L3", d: "BGP で誤りを見つけたときに、理由のコードを付けて送り、接続を切るメッセージ。", s: [RFC(4271, "BGP-4")], r: "AS 番号の食い違いや MD5 の鍵違いなどで接続が切れたとき、ログに出る理由の手がかりになる（MD5 が合わないと TCP の段階で黙って捨てられ、これも届かない）。" },
                { id: "cer-update", l: "UPDATE", t: false, ly: "L3", d: "BGP で経路を知らせる・取り消すメッセージ。プレフィックス（NLRI）と、AS_PATH・NEXT_HOP などのパス属性を運ぶ。", s: [RFC(4271, "BGP-4")], r: "工場の経路と VPC の経路を、このメッセージで教え合う。", c: [{ id: "hdr-bgp", hdr: "bgp" }] },
              ],
            },
            {
              id: "cer-adv", l: "経路の広告", t: false, ly: "L3", v4: "専用線：10.30.0.0/17・10.30.128.0/17、VPN：10.30.0.0/16", v6: "専用線：2001:db8:30::/48",
              d: "自分が持っているネットワークのプレフィックスを、BGP の相手に知らせること。広告しないプレフィックスあてのパケットは、相手から送られてこない。",
              s: [RFC(4271, "BGP-4"), DXBGP],
              r: "専用線には /16 を半分に分けた細かい2本、VPN にはまとめた /16 を出す。AWS は細かいほうを先に選ぶので、ふだんは専用線を通る。",
              c: [
                { id: "cer-agg", l: "経路集約", ly: "L3", v: "10.30.1.0/24・10.30.2.0/24 … → 10.30.0.0/16", r: "工場の中の細かいサブネットを、まとめたプレフィックスで広告する。上限の本数を超えないためにも要る。" },
                { id: "cer-redist", l: "再配布", ly: "L3", r: "工場の中の経路（OSPF やスタティック）を BGP に持ち込む設定。全部を流すと本数が増えすぎるので、集約した経路だけを出す。" },
                { id: "cer-limit", l: "広告できる経路の数", t: false, ly: "L3", v: "IPv4・IPv6 それぞれ 100 本", d: "Direct Connect のプライベート VIF で、オンプレミスから AWS へ1つの BGP の接続で広告できる経路の上限。超えると BGP の接続が idle になり、状態が DOWN と出る。", s: [DXLIM], r: "工場の中の経路を全部流し込むと、すぐ上限に当たる。集約して数本にする。" },
              ],
            },
            {
              id: "cer-best", l: "BGP の最良経路選択", ly: "L3",
              r: "VPC の 10.100.0.0/16 は、専用線と VPN の両方から届く。同じプレフィックスの道が複数あるときに、属性を順に比べて1本に決める。",
              c: [
                { id: "cer-lpref", l: "LOCAL_PREF", t: false, ly: "L3", v: "専用線 200・VPN 100", d: "BGP のパス属性の1つ。自分の AS から外へ出る道を選ぶための値で、大きいほうを選ぶ。AS_PATH の長さより先に比べる。", s: [RFC(4271, "BGP-4")], r: "工場から VPC へ行くときに専用線を選ばせる。専用線の経路が消えれば、残った VPN の経路が使われる。" },
                { id: "cer-aspath", l: "AS_PATH", t: false, ly: "L3", v: "10.100.0.0/16：64512", d: "経路がたどってきた AS 番号の並び。短いほうを選び、自分の AS 番号が入っていればループとして捨てる。", s: [RFC(4271, "BGP-4")], r: "VGW から直接受けた経路なので、AS_PATH は 64512 の1つだけ。" },
                { id: "cer-med", l: "MED", t: false, ly: "L3", d: "BGP のパス属性の1つ。隣の AS に「こちらの入口から入ってほしい」と伝える値で、小さいほうが選ばれる。LOCAL_PREF や AS_PATH より後に比べる。", s: [RFC(4271, "BGP-4"), DXBGP], r: "比べる順が遅いので、AWS は道の選び分けに MED を使うことを勧めていない。" },
                { id: "cer-comm", l: "ローカルプリファレンスのコミュニティ", t: false, ly: "L3", v: "7224:7300（高）・7224:7200（中）・7224:7100（低）", d: "工場が広告する経路に付けて、AWS から工場への帰り道でどの VIF を優先するかを伝える BGP のコミュニティの値。AS_PATH より先に評価される。", s: [DXBGP], r: "専用線を2本にしたら、主の VIF の経路に 7224:7300、予備に 7224:7100 を付けて、帰り道を主に寄せる。" },
                { id: "cer-ecmp", l: "ECMP", ly: "L3", r: "同じ AS_PATH の長さと属性で複数の VIF から経路が来れば、AWS は全部を同時に使って分ける。専用線を2本にすると使える。" },
                { id: "cer-loop", l: "AS_PATH のループ防止", t: false, ly: "L3", d: "受け取った経路の AS_PATH に自分の AS 番号があれば、ループしているとみなして捨てる eBGP の決まり。Direct Connect は AS_PATH に 7224 が2回以上ある経路を入れない。", s: [RFC(4271, "BGP-4"), DXBGP], r: "AWS から受けた経路を、別の VIF や VPN でそのまま AWS に広告し直さないようにフィルタする。" },
                { id: "cer-prepend", l: "AS_PATH プリペンド", t: false, ly: "L3", v: "65001 65001 65001", d: "広告する経路の AS_PATH に自分の AS 番号を何度か足して、わざと遠く見せること。相手に、その道を選ばせにくくする。", s: [RFC(4271, "BGP-4"), DXBGP], r: "VPN と専用線で同じプレフィックスを出す設計なら、VPN 側に足して帰り道を専用線に寄せる。ここではプレフィックスの長さで分けている。" },
              ],
            },
            {
              id: "cer-bfd", l: "BFD", ly: "L3", v: "300 ミリ秒×3回",
              r: "専用線の上で小さいパケットを送り合い、約 0.9 秒で切れたことを見つけて BGP に知らせる。AWS 側は自動で有効なので、工場のルーターで設定すれば動く。",
              rel: ["dxr-bfd", "cer-hold"],
              c: [
                { id: "cer-bfdport", l: "BFD のポート", t: false, ly: "L4", v: "UDP 3784・TTL 255", d: "1ホップの BFD は UDP の宛先 3784 番で制御パケットを送る。TTL（ホップリミット）を 255 にして送り、受け手は 255 でなければ捨てる（遠くからの偽物を防ぐ）。", s: [RFC(5881, "BFD（1ホップ）")], r: "直結した相手とだけ動くので、ルーターを越えてきたパケットは受け付けない。", c: [{ id: "hdr-bfd", hdr: "bfd" }] },
              ],
            },
          ],
        },
        { id: "cer-gr", l: "グレースフルリスタート", t: false, ly: "L3", d: "BGP の相手が再起動しても、しばらくは前の経路でパケットを送り続ける仕組み。故障をすぐ見つけたい BFD とは考え方が逆になる。", s: [DX("bgp-specific-settings", "BGP specific settings")], r: "AWS は BFD と同時に設定しないことを勧めている。専用線が切れたらすぐ VPN に移りたいので、BFD を選ぶ。", rel: ["cer-bfd"] },
        {
          id: "cer-rtable", l: "ルーティングテーブル", ly: "L3",
          r: "BGP で覚えた VPC の経路と、VPN で覚えた経路が並ぶ。パケットごとにここを引いて出口を決める。",
          c: [
            { id: "cer-lpm", l: "ロンゲストマッチ", ly: "L3", v: "10.100.1.20 → 10.100.0.0/16（デフォルトルートより長い）", r: "インターネットあてのデフォルトルートより、BGP で来た /16 のほうが長いので、VPC あてはこちらに合う。" },
            { id: "cer-bgproute", l: "BGP の経路", ly: "L3", v: "B 10.100.0.0/16 via 172.16.10.1", r: "表では B の印で出る。ネクストホップは専用線の向こうの AWS 側のアドレス。" },
            { id: "cer-nexthop", l: "ネクストホップ", ly: "L3", v: "172.16.10.1（専用線）・トンネルの相手（VPN）", r: "BGP の NEXT_HOP 属性で教わる、次に渡す相手のアドレス。専用線なら VLAN 101 の向こうの AWS のルーター。" },
            { id: "cer-ad", l: "アドミニストレーティブディスタンス", ly: "L3", v: "eBGP 20", r: "専用線も VPN も eBGP なので AD は同じ 20。どちらを使うかは AD ではなく BGP の属性（LOCAL_PREF）で決まる。" },
          ],
        },
        {
          id: "cer-vpn", l: "インターネットVPN", full: "インターネット VPN（予備の道）", ly: "L3",
          r: "専用線が切れたときの予備。インターネットの光回線から、AWS の Site-to-Site VPN へ IPsec のトンネルを張る。",
          rel: ["vgw-vpnep"],
          c: [
            { id: "cer-ipsec", l: "IPsec", ly: "L3", r: "トンネルモードで、元のパケットを丸ごと暗号化して運ぶ。専用線より遅れが揺れやすいが、すぐ用意できて安い。" },
            { id: "cer-ike", l: "IKE", ly: "L7", v: "UDP 500", r: "トンネルごとに、事前共有鍵で互いを確かめて SA を作る。" },
            { id: "cer-esp", l: "ESP", ly: "L3", v: "プロトコル 50", r: "暗号化したパケットを運ぶ形式。外側の IP ヘッダーには工場と AWS の VPN の端のアドレスが入る。" },
            { id: "cer-vti", l: "VTI", ly: "L3", v: "Tunnel1・Tunnel2", r: "AWS の VPN はルートベースなので、トンネルをインタフェースにして、その上で BGP を張る。" },
            { id: "cer-tunmtu", l: "トンネルの MTU", t: false, ly: "L3", v: "1399バイト", d: "トンネルのインタフェースの MTU。ESP と外側の IP ヘッダーの分だけ、元の回線の MTU より小さくなる。", s: [S2S("CGRequirements", "Requirements for a customer gateway device")], r: "AWS は 1399 を求める。ジャンボフレームは通らないので、切り替えると大きいパケットは小さくして送る。" },
            { id: "cer-mssclamp", l: "MSS の書き換え", t: false, ly: "L4", v: "1359（1399−40）", d: "ルーターが通り抜ける TCP の SYN の MSS を小さく書き換え、包んだあとでも MTU を超えないようにすること。MSS クランプともいう。", s: [RFC(4459, "トンネルと MTU")], r: "AWS の VPN は Path MTU Discovery に対応していないので、トンネルの入口で MSS を書き換えておく。" },
            { id: "cer-psk", l: "事前共有鍵", t: false, ly: "L7", d: "IPsec の両端に前もって同じ秘密の文字列を設定し、IKE で互いを確かめるのに使う方式。AWS ではトンネルごとに自分で決めるか、AWS に作らせる。", s: [S2S("CGRequirements", "Requirements for a customer gateway device")], r: "2本のトンネルそれぞれに別の鍵を設定する。" },
            { id: "cer-cgw", l: "カスタマーゲートウェイ", t: false, ly: "L3", v: "203.0.113.30・AS 65001", d: "AWS の側に登録する、利用者側の VPN 装置の情報（インターネット側の IP アドレスや AS 番号）。登録しても装置の設定はされないので、装置は自分で設定する。", s: [S2S("your-cgw", "Customer gateway devices")], r: "工場のルーターのインターネット側のアドレスを登録し、それをもとに VPN の接続を作る。" },
            { id: "cer-dpd", l: "DPD", ly: "L3", r: "VPN の相手が生きているかを確かめ、返事がなければ SA を消してもう1本のトンネルへ移る。" },
          ],
        },
      ],
    },

    /* ---------------- キャリアの閉域網 ---------------- */
    {
      id: "wan", l: "閉域網", full: "キャリアの閉域網（広域イーサネット）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: false,
      d: "通信事業者（キャリア）が、契約した利用者だけに使わせるネットワーク。インターネットとはつながっていない。ここでは L2 のまま運ぶ広域イーサネットを使う。",
      s: [DXDED],
      r: "那覇の工場から東京の接続拠点まで、VLAN 101 のタグ付きフレームをそのまま運ぶ。工場から見ると、長い1本のイーサネットのケーブル。",
      c: [
        { id: "wan-leased", l: "専用線", ly: "L2", r: "工場と接続拠点の間を借り切る回線。ほかの会社の通信と帯域を取り合わず、遅れも安定している。AWS の Direct Connect も、この形で使う専用線の一種。" },
        { id: "wan-weth", l: "広域イーサネット", t: false, ly: "L2", d: "離れた拠点どうしを、通信事業者の網で L2（イーサネット）のままつなぐサービス。ルーティングは利用者が自分で決める。", s: [DXDED], r: "L2 のまま運ぶので、工場のルーターと AWS のルーターは同じリンクにいるように見え、直接 BGP を張れる。" },
        {
          id: "wan-qinq", l: "Q-in-Q", ly: "L2", v: "S タグ 3001（網の中だけ）",
          r: "キャリアは工場の VLAN 101 のタグはそのままにして、外側に自分のタグをもう1枚付けて運び、出口で外す。利用者ごとの VLAN 番号が重なっても混ざらない。",
          c: [{ id: "wan-8021ad", l: "IEEE 802.1ad", ly: "L2", v: "外側のタグの TPID 0x88A8", r: "Q-in-Q の標準。外側のタグ（S タグ）と内側の利用者のタグ（C タグ）を重ねる。", c: [{ id: "hdr-qinq", hdr: "qinq" }] }],
        },
        { id: "wan-trunk", l: "トランク", tc: ["ccna"], ly: "L2", r: "キャリアの網の入口と出口のポートは、工場の VLAN 101 のタグ付きフレームを受け付ける設定にする。通す VLAN の一覧に 101 が抜けると、タグ付きのフレームは捨てられる。" },
        { id: "wan-cable", l: "海底ケーブル", t: false, ly: "L2", v: "八重瀬町〜宮崎 など", d: "海の底に敷いた光ファイバーのケーブル。沖縄と本土の間の通信は、何本かの海底ケーブルを通る。", s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }], r: "那覇から東京へのキャリアの回線も、海底ケーブルと本土の基幹回線を通る。予備のインターネットは別のルートを通る回線にしたい。" },
        { id: "wan-mtu", l: "網の MTU", full: "キャリアの網で通せる大きさ", t: false, ly: "L2", v: "9100 バイト以上が要る", d: "広域イーサネットで1回に運べるフレームの大きさの上限。タグを足すとフレームは大きくなるので、利用者の MTU より余裕が要る。", s: [DXWHAT], r: "9001 バイトの IP パケットに、イーサネットのヘッダー・タグ2枚・FCS が付く。キャリアの網がこれを通せないと、ジャンボフレームは途中で黙って捨てられる。", rel: ["fsv-jumbo"] },
        { id: "wan-sla", l: "SLA", tc: ["ap"], ly: "L2", v: "稼働率 99.99%・遅延の上限など", r: "帯域・遅延・稼働率をキャリアと約束する。インターネットにはない約束で、専用線の値段の理由。" },
        { id: "wan-bw", l: "帯域保証", ly: "L2", v: "1 Gbps", r: "混んでいる時間でも、契約した 1 Gbps を使える。インターネットのベストエフォートとの違い。" },
      ],
    },

    /* ---------------- 接続拠点のデータセンター ---------------- */
    {
      id: "xc", l: "クロスコネクト", full: "クロスコネクト（構内の配線）", zone: "dxloc", col: 0, row: 1, icon: "plug-connected", t: false,
      d: "同じデータセンターの中で、ある会社の機器と別の会社の機器を光ファイバーでつなぐ配線。データセンターの運営会社が、両方の承認を受けて引く。",
      s: [DXDED],
      r: "キャリアの装置と AWS の Direct Connect のルーターを、データセンターの中でつなぐ1本の光ファイバー。ここで初めて AWS の網に入る。",
      c: [
        {
          id: "xc-loa", l: "LOA-CFA", t: false, ly: "L2",
          d: "Letter of Authorization and Connecting Facility Assignment。AWS が発行する、接続を許可する書面で、どのパッチパネルのどのポートにつなぐかが書いてある。電子署名と透かしで偽物を防ぐ。",
          s: [DXDED],
          r: "専用接続を申し込むと AWS からもらえる。これをキャリアに渡し、キャリアがデータセンターにクロスコネクトを頼む。発行から 90 日たつと、つないでいなくても料金がかかり始める。",
        },
        { id: "xc-mmr", l: "ミートミールーム", t: false, ly: "L2", d: "データセンターの中で、通信事業者やクラウドの回線が集まり、互いにつなぎ合う部屋（MMR）。各社のパッチパネルが並ぶ。", s: [DXDED], r: "LOA-CFA に書かれた AWS のパッチパネルと、キャリアのパッチパネルの間を、この部屋で配線する。" },
        { id: "xc-dc", l: "データセンター", ly: "L2", r: "接続拠点は、電源・空調・防犯をそろえた建物。AWS もキャリアも、ここに自分の機器を置いている。" },
        { id: "xc-housing", l: "ハウジングサービス", ly: "L2", r: "キャリア（や工場自身）がこの建物のラックを借りて機器を置く形。機器がここにないと、自分でクロスコネクトを頼めない。" },
        { id: "xc-patch", l: "パッチパネル", t: false, ly: "L2", v: "例：パネル 12・ポート 3/4", d: "ケーブルの端をまとめて受ける差し込み口の板。光ファイバーは送りと受けの2心で1組。", s: [DXDED], r: "LOA-CFA には、AWS 側のどのパッチパネルのどの心につなぐかが書いてある。" },
        { id: "xc-smf", l: "シングルモードファイバー", ly: "L2", r: "Direct Connect はシングルモードの光ファイバーだけ。マルチモードのケーブルではつながらない。" },
        { id: "xc-lx", l: "1000BASE-LX", t: "1000BASE-LX/LH", ly: "L2", v: "1 Gbps・波長 1310 nm", r: "1 Gbps の専用接続で使うトランシーバー。10 Gbps なら 10GBASE-LR、100 Gbps なら 100GBASE-LR4 を使う。", rel: ["xc-10g"] },
        { id: "xc-10g", l: "10GBASE-LR", t: "10GBASE-SR と 10GBASE-LR", ly: "L2", v: "10 Gbps・1310 nm", r: "10 Gbps にするときの規格。SR（マルチモード）ではなく LR（シングルモード）を使う。" },
        { id: "xc-autoneg", l: "オートネゴシエーション", ly: "L2", r: "AWS 側の装置によって、工場側（キャリア側）で有効にするか無効にするかが決まっている。合わないと光は届いても VIF が上がらない。" },
        { id: "xc-light", l: "光の受信レベル", t: false, ly: "L2", v: "例：−5 dBm", d: "光ファイバーで届いた光の強さ。dBm で表し、弱すぎるとリンクが上がらない。汚れたコネクタや曲がったケーブルで弱くなる。", s: [DX("ts-layer-1", "Troubleshoot layer 1 (physical) issues")], r: "クロスコネクトを引いたあと、ポートが上がらなければまず送受信の光のレベルを見る。" },
        { id: "xc-macsec", l: "MACsec", ly: "L2", r: "専用線は暗号化されていない。10 Gbps 以上の専用接続なら、ルーターと AWS の間のフレームを MACsec で暗号化できる。" },
        { id: "xc-lag", l: "リンクアグリゲーション", ly: "L2", v: "LAG（同じ速さの回線を最大4本）", r: "帯域が足りなくなったら、同じ拠点の専用接続を束ねて1本の論理的な回線として使える。" },
      ],
    },
    {
      id: "dxr", l: "DXルーター", full: "AWS の Direct Connect のルーター", zone: "dxloc", col: 1, row: 1, icon: "router", t: false,
      d: "接続拠点に AWS が置いているルーター。利用者の専用線の片端がつながり、その先は AWS の網でリージョンへ運ばれる。",
      s: [DXWHAT],
      r: "専用線の AWS 側の端。VLAN のタグを見て、どの仮想インタフェースのフレームかを分ける。",
      c: [
        {
          id: "dxr-dx", l: "Direct Connect", t: false, ly: "L2",
          d: "利用者のネットワークと AWS を、インターネットを通らない専用の回線でつなぐ AWS のサービス。接続拠点で、利用者側のケーブルの片端を AWS のルーターにつなぐ。",
          s: [DXWHAT],
          r: "インターネットを通らないので、帯域と遅れが安定し、AWS から外へのデータ転送の料金も安くなる。",
          c: [
            { id: "dxr-ded", l: "専用接続", full: "専用接続（Dedicated Connection）", t: false, ly: "L2", v: "1・10・100・400 Gbps", d: "AWS の Direct Connect のルーターのポートを1つ借り切る形。速さは申し込むときに決め、あとから変えられない。", s: [DXDED], r: "この工場は 1 Gbps の専用接続を申し込み、ポートを1つ持つ。仮想インタフェースは最大 50 個まで作れる。" },
            { id: "dxr-hosted", l: "ホスト型接続", full: "ホスト型接続（Hosted Connection）", t: false, ly: "L2", v: "例：50 Mbps〜", d: "Direct Connect パートナー（キャリアなど）が持つ専用接続を分けてもらう形。速さはパートナーが決め、仮想インタフェースは1つだけ。", s: [DXDED, DXLIM], r: "もっと細い回線でよければ、キャリアにホスト型接続を頼む方法もある。LOA-CFA やクロスコネクトはキャリアが用意済み。" },
            { id: "dxr-loc", l: "接続拠点", full: "接続拠点（Direct Connect ロケーション）", t: false, ly: "L2", d: "AWS が Direct Connect のルーターを置いているデータセンター。拠点ごとに、つながるリージョン（関連付けられたリージョン）が決まっている。", s: [DX("remote_regions", "Access to AWS Regions")], r: "東京リージョンにつながる拠点は都内に複数ある。ここでは大手町に置いた仮の例。" },
          ],
        },
        {
          id: "dxr-vif", l: "仮想インタフェース", full: "仮想インタフェース（VIF）", t: false, ly: "L3",
          d: "Direct Connect の接続の上に作る論理的なインタフェース。1つの VIF に、1つの VLAN 番号と BGP の接続（IPv4・IPv6 それぞれ1本まで）が付く。種類はプライベート・パブリック・トランジットの3つ。",
          s: [DXWHAT, DXVIF],
          r: "物理の専用線1本の上に、VLAN 番号を変えて VIF を何本も作れる。行き先ごとに VIF を分ける。",
          c: [
            { id: "dxr-pvif", l: "プライベートVIF", t: false, ly: "L3", v: "VLAN 101・MTU 9001", d: "VPC にプライベート IP アドレスで届くための VIF。VGW か Direct Connect ゲートウェイにつなぐ。MTU は 1500 か 9001。", s: [DXVIF], r: "このシナリオで使う VIF。VLAN 101 で、VPC の VGW につなぐ。" },
            { id: "dxr-tvif", l: "トランジットVIF", t: false, ly: "L3", v: "MTU 8500", d: "Direct Connect ゲートウェイを通って Transit Gateway につなぐ VIF。MTU は 1500 か 8500。", s: [DXVIF], r: "VPC が増えたら、こちらで Transit Gateway にまとめてつなぐ。ジャンボフレームの上限は 8500 になる。", rel: ["vgw-tgw"] },
            { id: "dxr-pubvif", l: "パブリックVIF", t: false, ly: "L3", d: "S3 など、AWS の公開サービスのグローバル IP アドレスに届くための VIF。自分のグローバル IP アドレスを広告する。", s: [DXVIF], r: "ここでは使わない。VPC の中の業務システムにはプライベート VIF で行く。" },
            { id: "dxr-vlan", l: "VLAN", full: "VLAN 番号（VIF ごと）", tc: ["ap"], ly: "L2", v: "101（1〜4094）", r: "VIF を作るときに決め、あとから変えられない。工場のルーターのサブインタフェースとキャリアの網で、同じ番号を通す。" },
          ],
        },
        { id: "dxr-jumbo", l: "ジャンボフレーム対応", full: "Jumbo Frame Capable", t: false, ly: "L2", v: "フレーム 9023 バイトまで", d: "Direct Connect の接続が、9001（トランジット VIF は 8500）の MTU を通せる状態かどうかの表示。VIF の MTU を上げると、接続が最大 30 秒止まることがある。", s: [DXVIF], r: "コンソールでこの表示が Yes であることを確かめてから、VIF の MTU を 9001 にする。" },
        { id: "dxr-bfd", l: "BFD", full: "BFD（AWS 側）", ly: "L3", v: "非同期モード・自動で有効", r: "AWS 側はどの VIF でも非同期の BFD を待っている。工場のルーターで設定したときだけ動き出す。", rel: ["cer-bfd"] },
        { id: "dxr-maint", l: "保守の知らせ", t: false, ly: "L3", v: "AS_PATH に 7224 を3回足す・7224:2200・65535:0", d: "Direct Connect の装置を計画的に保守する前に、AWS が経路の AS_PATH を長くし、保守を示すコミュニティを付けて知らせること。利用者のルーターは、別の接続へ前もって移れる。", s: [DXBGP], r: "専用線が2本あれば、保守の前に自動でもう1本へ移る。LOCAL_PREF で決めていると AS_PATH の知らせは効かないので、コミュニティを見る設定を足す。" },
        { id: "dxr-resil", l: "接続の冗長化", t: false, ly: "L2", v: "2拠点 × 2回線（最大の回復力）", d: "Direct Connect の接続を、別の接続拠点や別のルーターに複数持ち、1か所が止まっても続けられるようにすること。AWS は回復力の水準ごとの組み方を示している。", s: [DX("resiliency_toolkit", "AWS Direct Connect Resiliency Toolkit")], r: "このシナリオは専用線1本と VPN の予備。業務が止められないなら、別の接続拠点にもう1本引く。" },
      ],
    },

    /* ---------------- インターネット（予備の道） ---------------- */
    {
      id: "isp", l: "インターネット", full: "インターネット（光回線のプロバイダから）", zone: "inet", col: 0, row: 1, icon: "world", t: false,
      d: "工場が別に契約している光回線とプロバイダの網、その先のインターネット。予備の VPN はこの上を通る。",
      s: [S2S("VPC_VPN", "How AWS Site-to-Site VPN works")],
      r: "ふだんは使わない予備の道。専用線とは別の回線・別の経路にして、同時に切れないようにする。",
      c: [
        { id: "isp-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.30", r: "工場のルーターのインターネット側のアドレス。AWS にはカスタマーゲートウェイとして登録しておく。" },
        { id: "isp-fiber", l: "光回線", t: false, ly: "L2", d: "光ファイバーで建物まで引く、インターネット接続用の回線。家庭や事業所向けで、帯域の保証はふつうない。", s: [S2S("VPC_VPN", "How AWS Site-to-Site VPN works")], r: "専用線とは別の事業者・別の経路の光回線にして、同じ工事や故障で両方が切れないようにする。" },
        { id: "isp-best", l: "ベストエフォート", ly: "L3", r: "混み具合で速さや遅れが変わる。予備としては十分でも、ジャンボフレームや帯域の約束はない。" },
      ],
    },

    /* ---------------- クラウド（VPC） ---------------- */
    {
      id: "vgw", l: "VGW", full: "仮想プライベートゲートウェイ（VGW）", zone: "aws", col: 0, row: 1, icon: "cloud", t: false,
      d: "VPC に付ける、オンプレミスとの出入口。Direct Connect のプライベート VIF や Site-to-Site VPN の AWS 側の端になり、BGP で経路をやり取りする。",
      s: [DXVIF, S2S("vpn-route-priority", "Route tables and AWS Site-to-Site VPN route priority")],
      r: "工場の BGP の相手。工場から受けた経路を VPC のルートテーブルに流し込み、VPC の CIDR を工場に広告する。",
      c: [
        { id: "vgw-asn", l: "Amazon側のAS番号", t: false, ly: "L3", v: "例：64512", d: "VGW を作るときに決める AWS 側の AS 番号。16 ビットなら 64512〜65534 から自分で決めるか、Amazon の初期値を使う。プライベート VIF を VGW に直接つなぐと、BGP の AWS 側はこの番号を名乗る。", s: [DXVIF, S2S("SetUpVPNConnections", "Get started with AWS Site-to-Site VPN")], r: "工場のルーターの BGP の設定で、相手の AS 番号にこの値を書く。工場の 65001 とは別の番号にする。", rel: ["cer-asn"] },
        { id: "vgw-propagate", l: "ルートの伝播", t: false, ly: "L3", d: "VGW が BGP で受け取った経路を、VPC のルートテーブルに自動で書き込む設定。サブネットのルートテーブルごとに有効にする。", s: [DX("ts-routing", "Troubleshoot routing issues")], r: "これを有効にしておくと、工場の 10.30.0.0/17 などが VGW あての経路としてルートテーブルに現れる。" },
        { id: "vgw-pref", l: "VGW の経路の選び方", t: false, ly: "L3", v: "長いプレフィックス → Direct Connect の BGP → VPN の静的 → VPN の BGP", d: "VGW が同じ宛先の経路を複数受け取ったとき、まずプレフィックスの長さで選び、同じ長さなら Direct Connect の BGP の経路、VPN の静的な経路、VPN の BGP の経路の順で選ぶ。", s: [S2S("vpn-route-priority", "Route tables and AWS Site-to-Site VPN route priority")], r: "工場への帰り道も、ふだんは専用線になる。専用線の /17 が消えると、VPN の /16 だけが残って切り替わる。" },
        {
          id: "vgw-vpnep", l: "VPN の終端", full: "Site-to-Site VPN の AWS 側の端", t: false, ly: "L3", v: "198.51.100.10・198.51.100.11（トンネル2本）",
          d: "AWS の Site-to-Site VPN の1つの接続は、別々の装置で終わる2本のトンネルからなる。保守で片方が止まることがあるので、両方を設定しておく。",
          s: [S2S("CGRequirements", "Requirements for a customer gateway device")],
          r: "工場のルーターは、この2つのアドレスへトンネルを1本ずつ張り、それぞれの上で BGP を動かす。",
          c: [{ id: "vgw-noipv6", l: "VGW の VPN と IPv6", t: false, ly: "L3", ip: 6, d: "VGW で終わる Site-to-Site VPN は、トンネルの中も外も IPv4 だけ。IPv6 のパケットを運ぶ VPN は Transit Gateway（か Cloud WAN）で終わらせる必要があり、1つの VPN 接続で運べるのは IPv4 か IPv6 のどちらか一方。", s: [S2S("ipv4-ipv6", "IPv4 and IPv6 traffic")], r: "この構成では IPv6 の予備の道がない。IPv6 も切り替えたいなら Transit Gateway にするか、専用線をもう1本引く。", rel: ["vgw-tgw"] }],
        },
        { id: "vgw-dxgw", l: "Direct Connect ゲートウェイ", t: false, ly: "L3", d: "複数の VGW や Transit Gateway を、1本の VIF からまとめて使うための AWS の部品。別のリージョンの VPC にも届く。", s: [DX("direct-connect-gateways-intro", "Direct Connect gateways")], r: "VPC が1つなら VGW に直接つなげばよい。大阪リージョンの VPC にも行きたくなったら、間にこれを置く。" },
        {
          id: "vgw-tgw", l: "Transit Gateway", t: false, ly: "L3",
          d: "多くの VPC・VPN・Direct Connect をハブのように1か所でつなぐ AWS のルーター。自分のルートテーブルを持ち、つないだもの同士の通り道を決める。",
          s: [{ label: "Amazon VPC Transit Gateways「What is a transit gateway?」", href: "https://docs.aws.amazon.com/vpc/latest/tgw/what-is-transit-gateway.html" }, DXVIF],
          r: "VPC が増えたら、トランジット VIF → Direct Connect ゲートウェイ → Transit Gateway の形にする。IPv6 の VPN も使えるが、ジャンボフレームは 8500 まで。",
        },
      ],
    },
    {
      id: "vpcrt", l: "VPC", full: "VPC（とその中のルーター）", zone: "aws", col: 1, row: 1, icon: "cloud-network", t: false,
      v4: "10.100.0.0/16", v6: "2001:db8:100::/56",
      d: "クラウドの中に作る、自分専用の仮想のネットワーク。アドレスの範囲（CIDR）を決め、サブネットに分け、ルートテーブルで通り道を決める。中には見えないルーターがあり、サブネットどうしや VGW へ転送する。",
      s: [VPC("what-is-amazon-vpc", "What is Amazon VPC?")],
      r: "業務システムが置いてあるネットワーク。工場から見れば、専用線の先にあるもう1つの拠点の LAN。",
      c: [
        { id: "vpc-cidr", l: "CIDR", full: "VPC の CIDR", ly: "L3", v4: "10.100.0.0/16", v6: "2001:db8:100::/56", r: "VPC のアドレスの範囲。VGW はこれを工場へ BGP で広告する。IPv6 の範囲は実際には Amazon が割り当てる（ここの値は例）。", rel: ["cer-bgproute"] },
        { id: "vpc-region", l: "リージョン", ly: "L3", v: "東京リージョン", r: "VPC を作った地域。接続拠点はこのリージョンに関連付けられた場所を選ぶ。" },
        { id: "vpc-az", l: "アベイラビリティゾーン", ly: "L3", r: "1つのリージョンの中の、互いに離れたデータセンター群。業務システムは2つ以上の AZ に置いて冗長にする。" },
        {
          id: "vpc-subnet", l: "サブネット", full: "サブネット（VPC）", t: false, ly: "L3", v4: "10.100.1.0/24", v6: "2001:db8:100:1::/64",
          d: "VPC の範囲を分けた小さなネットワーク。1つのアベイラビリティゾーンの中に作る。IPv4 では先頭の4つと最後の1つのアドレスを AWS が使う（.1 は VPC のルーター）。",
          s: [VPC("configure-subnets", "Subnets for your VPC")],
          r: "業務システムを置くプライベートサブネット。インターネットゲートウェイへの道はなく、外とは VGW だけでつながる。",
        },
        {
          id: "vpc-rtb", l: "ルートテーブル", full: "ルートテーブル（VPC）", t: false, ly: "L3",
          d: "サブネットから出るパケットを、宛先ごとにどこへ送るかを書いた VPC の表。サブネットごとに1つ結び付ける。",
          s: [VPC("WorkWithRouteTables", "Configure route tables")],
          r: "工場あての 10.30.0.0/16 系の経路を VGW に向ける。伝播を有効にすれば、BGP で来た経路が自動で入る。",
          c: [
            { id: "vpc-local", l: "local ルート", t: false, ly: "L3", v: "10.100.0.0/16 → local", d: "VPC の CIDR あてを VPC の中で届ける、最初から入っている経路。消せず、ほかの経路と重なっても最優先になる。", s: [S2S("vpn-route-priority", "Route tables and AWS Site-to-Site VPN route priority")], r: "工場から VPC の中と同じ範囲の経路を広告しても、VPC の中あては local が勝つ。アドレスを重ねてはいけない理由。" },
            { id: "vpc-prop", l: "伝播したルート", t: false, ly: "L3", v: "10.30.0.0/17・10.30.128.0/17・10.30.0.0/16 → vgw-…", d: "VGW が BGP や VPN の設定から受け取り、ルートテーブルに自動で書き込んだ経路。表では「伝播」の印が付く。1つのルートテーブルに 100 本まで。", s: [DX("ts-routing", "Troubleshoot routing issues")], r: "どの経路も行き先は同じ VGW。専用線と VPN のどちらを通すかは、その先の VGW が決める。" },
            { id: "vpc-prio", l: "ルートの優先順位", full: "ルートの優先順位（VPC）", t: false, ly: "L3", v: "長いプレフィックス → 静的 → プレフィックスリスト → 伝播", d: "VPC のルートテーブルで経路が重なったときの決まり。まずロンゲストマッチ、同じ長さなら手で書いた静的な経路が伝播したルートより優先される。", s: [VPC("route-tables-priority", "How route priority works")], r: "工場あてに手で静的な経路を書くと、BGP の切り替えが効かなくなる。伝播に任せる。" },
          ],
        },
        { id: "vpc-nacl", l: "ネットワークACL", t: false, ly: "L4", v: "初期値：すべて許可", d: "サブネットの出入口で、パケットを許可・拒否するルールの一覧。状態を覚えないので、行きと帰りの両方のルールが要る。", s: [VPC("vpc-network-acls", "Control subnet traffic with network access control lists")], r: "変えていなければ全部通す。絞るなら、戻りの通信（工場の動的ポートあて）も許可する。" },
        {
          id: "vpc-hybrid", l: "ハイブリッドクラウド", ly: "L7", r: "工場のオンプレミスの設備と、クラウドの VPC を専用線でつないで1つの社内ネットワークのように使う形。",
          c: [
            { id: "vpc-onprem", l: "オンプレミス", ly: "L7", r: "工場の中の生産管理サーバーや機械は、自社で持って自社の建物に置く。生産ラインのすぐそばで動かしたいものはこちら。" },
            { id: "vpc-iaas", l: "IaaS", ly: "L7", r: "VPC と EC2 は、ネットワークと仮想マシンを借りる IaaS。OS から上は自分で管理する。" },
          ],
        },
      ],
    },
    {
      id: "app", l: "業務システム", full: "業務システム（EC2 のサーバー）", zone: "aws", col: 2, row: 1, icon: "server-2", t: false,
      v4: "10.100.1.20", v6: "2001:db8:100:1::20",
      d: "生産計画・品質管理などの業務アプリケーション。クラウドの仮想マシン（EC2）の上で動く。",
      s: [{ label: "Amazon EC2 ユーザーガイド「Network maximum transmission unit (MTU) for your EC2 instance」", href: "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/network_mtu.html" }],
      r: "このシナリオの行き先。工場から送られた生産の実績を受け取ってためる。",
      c: [
        { id: "app-api", l: "API の受け口", t: false, ly: "L7", v: "https://biz.example.jp/api/results", d: "プログラムから呼び出されてデータを受け取る、業務システムの入口（Web API）。", s: [RFC(9110, "HTTP の意味")], r: "工場サーバーが HTTPS でここへ実績を送る。", rel: ["fsv-https"] },
        { id: "app-cert", l: "サーバ証明書", ly: "TLS", v: "biz.example.jp", r: "社内向けの名前でも証明書を置き、工場サーバーが相手を確かめられるようにする。" },
        { id: "app-eni", l: "ネットワークインタフェース", full: "ネットワークインタフェース（ENI）", t: false, ly: "L2", v4: "10.100.1.20", v6: "2001:db8:100:1::20", d: "EC2 に付く仮想のネットワークカード。プライベート IP アドレスや MAC アドレスを持ち、セキュリティグループはここに付く。", s: [VPC("vpc-security-groups", "Control traffic to your AWS resources using security groups")], r: "業務システムのアドレスはこのインタフェースのもの。IPv4 と IPv6 の両方を持たせる。" },
        { id: "app-mtu", l: "EC2 の MTU", t: false, ly: "L2", v: "9001", d: "EC2 のネットワークインタフェースの MTU。ほとんどのインスタンスの種類が 9001 のジャンボフレームに対応している。", s: [{ label: "Amazon EC2 ユーザーガイド「Network MTU for your EC2 instance」", href: "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/network_mtu.html" }], r: "VPC の中と専用線で 9001 を通せるので、大きいパケットのまま受け取れる。", rel: ["fsv-mtu"] },
        {
          id: "app-sg", l: "セキュリティグループ", t: false, ly: "L4",
          d: "EC2 などのネットワークインタフェースごとに付ける、仮想のファイアウォール。許可のルールだけを書き、状態を覚えるので戻りの通信は自動で通る。",
          s: [VPC("vpc-security-groups", "Control traffic to your AWS resources using security groups")],
          r: "工場のアドレスから HTTPS だけを入れる。専用線の中は NAT がないので、送信元のアドレスで絞れる。",
          c: [
            { id: "app-sgrule", l: "インバウンドルール", t: false, ly: "L4", v4: "10.30.0.0/16 から TCP 443 を許可", v6: "2001:db8:30::/48 から TCP 443 を許可", d: "セキュリティグループで、入ってくる通信のうち許すものを、送信元・プロトコル・ポートで書いたもの。書いていない通信は通らない。", s: [VPC("vpc-security-groups", "Control traffic to your AWS resources using security groups")], r: "IPv4 と IPv6 のルールは別々に書く。IPv6 を書き忘れると、IPv6 の通信だけが止まる。" },
            { id: "app-stateful", l: "ステートフル", ly: "L4", r: "行きの通信を覚えているので、業務システムからの返事（SYN/ACK など）の戻りのルールは要らない。" },
          ],
        },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["fsv", "l3sw"], ["l3sw", "cer"], ["cer", "wan"], ["wan", "xc"], ["xc", "dxr"], ["dxr", "vgw"],
    ["vgw", "vpcrt"], ["vpcrt", "app"], ["cer", "isp"], ["isp", "vgw"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "AWS に 1 Gbps の専用接続を申し込み、東京の接続拠点を選ぶ。届いた LOA-CFA をキャリアに渡し、キャリアがミートミールームでクロスコネクトを頼む。那覇から東京まではキャリアの広域イーサネットで運ぶ。", path: ["cer", "wan", "xc", "dxr"], on: ["dxr-dx", "dxr-ded", "dxr-hosted", "dxr-loc", "xc-loa", "xc-mmr", "xc-dc", "xc-housing", "xc-patch", "wan-leased", "wan-weth", "wan-cable", "wan-sla", "wan-bw"] },
    { t: "キャリアの装置と AWS のルーターのポートを、シングルモードの光ファイバーでつなぐ。1000BASE-LX（1310 nm）の光が届き、受信レベルが範囲に入るとポートが上がる。", path: ["xc", "dxr"], on: ["xc-smf", "xc-lx", "xc-10g", "xc-light", "xc-autoneg"] },
    { t: "コンソールでプライベート VIF を作る。VLAN 101、工場の AS 65001、VGW の AS 64512、BGP の相手のアドレス、MD5 の鍵、MTU 9001 を決め、VPC の VGW につなぐ。", path: ["dxr", "vgw"], on: ["dxr-vif", "dxr-pvif", "dxr-pubvif", "dxr-vlan", "vgw-asn", "cer-asn", "cer-privasn", "cer-peer", "dxr-jumbo"] },
    { ip: 4, t: "工場のルーターにサブインタフェース Gi0/0.101 を作り、172.16.10.2/30 と MTU 9001 を付ける。AWS 側 172.16.10.1 の MAC アドレスを、VLAN 101 のタグを付けた ARP で尋ねる。", path: ["cer", "wan", "xc", "dxr"], pk: [
      { seg: ["cer", "wan"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:10", "VLAN": "101", "タイプ": "0x0806（ARP）", "尋ねる IP": "172.16.10.1", note: "ARP のブロードキャストにも 802.1Q のタグが付く。タグなしのフレームは AWS 側に届いても相手にされない。" },
      { seg: ["wan", "xc"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:10", "VLAN": "101", "キャリアの S タグ": "3001（網の中だけ）", "タイプ": "0x0806（ARP）", "尋ねる IP": "172.16.10.1", note: "キャリアの網の中では外側に S タグを足して運び（Q-in-Q）、東京の出口で外す。工場の VLAN 101 のタグはそのまま。" },
      { seg: ["xc", "dxr"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:10", "VLAN": "101", "タイプ": "0x0806（ARP）", "尋ねる IP": "172.16.10.1", note: "クロスコネクトは光ファイバーの配線なので、中身は何も変わらない。AWS のルーターは VLAN 101 を見て、この VIF の ARP だと分かる。" },
    ], on: ["cer-subif", "cer-dot1q", "cer-tag", "cer-mtu", "cer-arp", "wan-qinq", "wan-8021ad", "wan-trunk"] },
    { ip: 6, t: "サブインタフェースに Amazon から割り当てられた /125 の 2001:db8:ff00::2 を付ける。AWS 側 2001:db8:ff00::1 の MAC アドレスを、VLAN 101 のタグを付けた近隣要請（NS）で尋ねる。", path: ["cer", "wan", "xc", "dxr"], pk: [
      { seg: ["cer", "wan"], dmac: "33:33:FF:00:00:01", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "2001:db8:ff00::2", dip: "ff02::1:ff00:1", ttl: "255", "タイプ": "0x86DD（IPv6）", note: "近隣要請は、要請ノードマルチキャストあて。近隣探索のメッセージはホップリミット 255 で送る。" },
      { seg: ["wan", "xc"], dmac: "33:33:FF:00:00:01", smac: "00:00:5E:00:53:10", "VLAN": "101", "キャリアの S タグ": "3001（網の中だけ）", sip: "2001:db8:ff00::2", dip: "ff02::1:ff00:1", ttl: "255", "タイプ": "0x86DD（IPv6）", note: "L2 の網なので、IPv6 でも運び方は同じ。ホップリミットも減らない。" },
      { seg: ["xc", "dxr"], dmac: "33:33:FF:00:00:01", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "2001:db8:ff00::2", dip: "ff02::1:ff00:1", ttl: "255", "タイプ": "0x86DD（IPv6）" },
    ], on: ["cer-subif", "cer-dot1q", "cer-tag", "cer-nd", "cer-ds", "cer-peer"] },
    { ip: 4, t: "AWS 側へ TCP 179 番の SYN を送り、BGP の接続を張る。TCP には MD5 の署名が付く。続けて OPEN で AS 65001・ホールドタイム 90 秒を名乗る。", path: ["cer", "wan", "xc", "dxr", "vgw"], pk: [
      { seg: ["cer", "wan"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "172.16.10.2", dip: "172.16.10.1", ttl: "1", sport: "50179", dport: "179", "TCP オプション": "MD5 署名（種類 19）", note: "直結の eBGP は TTL 1 で送るのが一般的。ルーターを1台でも越えると届かない。" },
      { seg: ["xc", "dxr"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "172.16.10.2", dip: "172.16.10.1", ttl: "1", sport: "50179", dport: "179", "TCP オプション": "MD5 署名（種類 19）", note: "キャリアの網は L2 なので、MAC も TTL も変わらずに AWS のルーターに着く。" },
    ], on: ["cer-bgp", "cer-ebgp", "cer-port", "cer-md5", "cer-fsm", "cer-open", "cer-hold"] },
    { ip: 6, t: "IPv6 の BGP も別に張る。2001:db8:ff00::2 から ::1 の TCP 179 番へ接続し、OPEN で IPv6 の経路を運べること（マルチプロトコル拡張）を知らせる。", path: ["cer", "wan", "xc", "dxr", "vgw"], pk: [
      { seg: ["cer", "wan"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "2001:db8:ff00::2", dip: "2001:db8:ff00::1", ttl: "1", sport: "50180", dport: "179", "TCP オプション": "MD5 署名（種類 19）", note: "IPv4 の BGP とは別の TCP 接続。1つの VIF に IPv4 と IPv6 の BGP を1本ずつ。" },
      { seg: ["xc", "dxr"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "2001:db8:ff00::2", dip: "2001:db8:ff00::1", ttl: "1", sport: "50180", dport: "179", "TCP オプション": "MD5 署名（種類 19）" },
    ], on: ["cer-bgp", "cer-ebgp", "cer-port", "cer-md5", "cer-open", "cer-ds"] },
    { t: "KEEPALIVE を受け取って Established になる。工場のルーターで BFD を有効にすると、AWS 側と 300 ミリ秒ごとに制御パケットを送り合い始める。", path: ["cer", "wan", "xc", "dxr", "wan", "cer"], pk: [
      { seg: ["cer", "wan"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: ["172.16.10.2", "2001:db8:ff00::2"], dip: ["172.16.10.1", "2001:db8:ff00::1"], ttl: "255", sport: "49152", dport: "3784", "BFD の状態": "Init → Up", "送る間隔": "300 ms", "倍数": "3", note: "1ホップの BFD は UDP 3784 番。TTL 255 で送り、受け手は 255 以外を捨てる。" },
      { seg: ["dxr", "wan"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", "VLAN": "101", sip: ["172.16.10.1", "2001:db8:ff00::1"], dip: ["172.16.10.2", "2001:db8:ff00::2"], ttl: "255", sport: "49153", dport: "3784", "BFD の状態": "Up", "送る間隔": "300 ms", "倍数": "3", note: "AWS 側も同じ間隔で送り返す。3回続けて届かなければ切れたとみなす。" },
    ], on: ["cer-fsm", "cer-keep", "cer-bfd", "cer-bfdport", "dxr-bfd", "cer-gr"] },
    { ip: 4, t: "UPDATE で経路を教え合う。工場は細かくした 10.30.0.0/17 と 10.30.128.0/17 を、VGW は VPC の 10.100.0.0/16 を広告する。広告は 100 本までなので、工場の中の経路はまとめて出す。", path: ["cer", "wan", "xc", "dxr", "vgw", "dxr", "wan", "cer"], on: ["cer-update", "cer-adv", "cer-agg", "cer-limit", "vpc-cidr", "cer-aspath"] },
    { ip: 6, t: "IPv6 の BGP でも、工場は 2001:db8:30::/48 を、VGW は VPC の 2001:db8:100::/56 を広告する。", path: ["cer", "wan", "xc", "dxr", "vgw", "dxr", "wan", "cer"], on: ["cer-update", "cer-adv", "cer-limit", "vpc-cidr", "cer-aspath"] },
    { t: "VGW が受け取った工場の経路を、VPC のルートテーブルに伝播する。行き先は VGW。VPC の中あては local ルートが最優先のまま。", path: ["vgw", "vpcrt"], on: ["vgw-propagate", "vpc-rtb", "vpc-prop", "vpc-local", "vpc-prio", "vpc-subnet"] },
    { t: "業務システムのセキュリティグループに、工場の範囲から TCP 443 を許可するルールを IPv4・IPv6 の両方で書く。ネットワーク ACL は初期値のまま全部許可。", path: ["vpcrt", "app"], on: ["app-sg", "app-sgrule", "app-stateful", "app-eni", "app-cert", "vpc-nacl", "app-api"] },
    { ip: 4, t: "予備のインターネット VPN を用意する。工場のルーターから AWS の VPN の2つの端へ IKE で IPsec のトンネルを2本張り、それぞれの上で BGP を動かす。VPN には 10.30.0.0/16 をまとめて広告する。", path: ["cer", "isp", "vgw"], on: ["cer-vpn", "cer-ipsec", "cer-ike", "cer-vti", "cer-dpd", "vgw-vpnep", "isp-global", "isp-fiber", "isp-best", "cer-tunmtu", "cer-psk", "cer-cgw", "cer-loop"] },
    { ip: 6, t: "VGW で終わる VPN は IPv4 しか運べないので、IPv6 には予備の道を作れない。IPv6 も切り替えたいなら Transit Gateway の VPN にするか、専用線をもう1本引く。", path: ["cer", "isp", "vgw"], on: ["vgw-noipv6", "vgw-tgw", "dxr-resil"] },
    { t: "工場のルーターの表には、VPC の 10.100.0.0/16 が専用線と VPN の両方から入る。どちらも eBGP で AD は同じなので、LOCAL_PREF を高くした専用線が選ばれる。", path: ["cer"], on: ["cer-rtable", "cer-bgproute", "cer-nexthop", "cer-best", "cer-lpref", "cer-med", "cer-ad", "cer-aspath"] },
    { t: "工場サーバーが業務システムに HTTPS で接続する。宛先 10.100.1.20 は自分のサブネットの外なので、L3 スイッチ（デフォルトゲートウェイ）に渡し、L3 スイッチはデフォルトルートで工場のルーターへ。", path: ["fsv", "l3sw", "cer"], on: ["fsv-https", "fsv-addr", "fsv-private", "fsv-gua", "fsv-gw", "sw-svi", "sw-vlan", "sw-default", "app-api"] },
    { ip: 4, t: "SYN で MSS 8961 を知らせる。工場のルーターはロンゲストマッチで 10.100.0.0/16 を選び、VLAN 101 のタグを付けて専用線へ。AWS の中を通って業務システムに届く。", path: ["fsv", "l3sw", "cer", "wan", "xc", "dxr", "vgw", "vpcrt", "app"], pk: [
      { seg: ["fsv", "l3sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", "VLAN": "30（サーバーにはタグなし）", sip: "10.30.1.10", dip: "10.100.1.20", ttl: "64", sport: "50000", dport: "443", "MSS": "8961" },
      { seg: ["l3sw", "cer"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "10.30.1.10", dip: "10.100.1.20", ttl: "63", sport: "50000", dport: "443", "MSS": "8961", note: "L3 スイッチがルーティングするので、MAC が付け替わり TTL が1減る。" },
      { seg: ["cer", "wan"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "10.30.1.10", dip: "10.100.1.20", ttl: "62", sport: "50000", dport: "443", "MSS": "8961", note: "工場のルーターも1ホップ。宛先 MAC は ARP で調べた AWS のルーター、タグは専用線の VLAN 101。NAT はしない。" },
      { seg: ["dxr", "vgw"], sip: "10.30.1.10", dip: "10.100.1.20", sport: "50000", dport: "443", "MSS": "8961", note: "AWS のルーターがタグを見て VIF を選び、AWS の網で VPC の VGW へ運ぶ。ここから先の MAC やタグは AWS の中で扱われ、外からは見えない。" },
      { seg: ["vpcrt", "app"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:40", sip: "10.30.1.10", dip: "10.100.1.20", sport: "50000", dport: "443", "MSS": "8961", note: "VPC のルーターが業務システムのサブネットへ渡す。送信元は工場サーバーのまま。" },
    ], on: ["fsv-3way", "fsv-mss", "fsv-ip4hdr", "fsv-tcp", "cer-lpm", "cer-dot1q", "dxr-pvif", "vpc-subnet"] },
    { ip: 6, t: "SYN で MSS 8941 を知らせる（IPv6 のヘッダーは 40 バイトなので IPv4 より 20 小さい）。工場のルーターは 2001:db8:100::/56 を選び、VLAN 101 のタグを付けて専用線へ。", path: ["fsv", "l3sw", "cer", "wan", "xc", "dxr", "vgw", "vpcrt", "app"], pk: [
      { seg: ["fsv", "l3sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", "VLAN": "30（サーバーにはタグなし）", sip: "2001:db8:30:1::10", dip: "2001:db8:100:1::20", ttl: "64", sport: "50000", dport: "443", "MSS": "8941" },
      { seg: ["l3sw", "cer"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "2001:db8:30:1::10", dip: "2001:db8:100:1::20", ttl: "63", sport: "50000", dport: "443", "MSS": "8941", note: "MAC が付け替わり、ホップリミットが1減る。" },
      { seg: ["cer", "wan"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", "VLAN": "101", sip: "2001:db8:30:1::10", dip: "2001:db8:100:1::20", ttl: "62", sport: "50000", dport: "443", "MSS": "8941", note: "IPv4 と同じ VIF・同じ VLAN を通る。BGP の接続だけが版ごとに分かれている。" },
      { seg: ["dxr", "vgw"], sip: "2001:db8:30:1::10", dip: "2001:db8:100:1::20", sport: "50000", dport: "443", "MSS": "8941", note: "ここから先は AWS の網の中。" },
      { seg: ["vpcrt", "app"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:40", sip: "2001:db8:30:1::10", dip: "2001:db8:100:1::20", sport: "50000", dport: "443", "MSS": "8941" },
    ], on: ["fsv-3way", "fsv-mss", "fsv-ip6hdr", "fsv-tcp", "cer-lpm", "cer-dot1q", "dxr-pvif", "vpc-subnet"] },
    { t: "セキュリティグループのルールに合うので SYN が通り、業務システムが SYN/ACK を返す。帰りは VPC のルートテーブルで工場あての伝播したルートに合い、VGW から専用線で戻る。", path: ["app", "vpcrt", "vgw", "dxr", "xc", "wan", "cer", "l3sw", "fsv"], on: ["app-sgrule", "app-stateful", "vpc-rtb", "vpc-prop", "vgw-pref"] },
    { t: "TLS で暗号化したうえで、検査の画像を 9001 バイトのパケットで送る。途中の L3 スイッチ・工場のルーター・キャリアの網・AWS の全部が大きいフレームを通せるので、分割されずに届く。", path: ["fsv", "l3sw", "cer", "wan", "xc", "dxr", "vgw", "vpcrt", "app"], on: ["fsv-mtu", "fsv-jumbo", "sw-mtu", "cer-mtu", "wan-mtu", "dxr-jumbo", "app-mtu", "fsv-pmtud", "fsv-df", "fsv-ptb", "fsv-tls"] },
    { t: "専用線は暗号化されない。中身は TLS で守るほか、10 Gbps 以上の専用接続なら MACsec でリンクを暗号化できる。帯域が足りなくなったら回線を束ねる（LAG）。", path: ["cer", "wan", "xc", "dxr"], on: ["xc-macsec", "xc-lag", "fsv-https", "wan-leased"] },
    { t: "キャリアの網で光ファイバーが切れる。BFD の制御パケットが3回続けて届かず、約 0.9 秒で切れたと分かる。BGP はホールドタイムの 90 秒を待たずに接続を落とす。", path: ["cer"], on: ["cer-bfd", "dxr-bfd", "cer-hold", "cer-fsm"] },
    { ip: 4, t: "専用線から来た経路が両側で消える。工場のルーターは VPN の経路に、VGW は残った VPN の /16 に切り替える。トンネルの MTU は 1399 なので、SYN の MSS は 1359 に書き換えられる。", path: ["fsv", "l3sw", "cer", "isp", "vgw", "vpcrt", "app"], pk: [
      { seg: ["fsv", "l3sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "10.30.1.10", dip: "10.100.1.20", ttl: "64", sport: "50001", dport: "443", "MSS": "8961" },
      { seg: ["cer", "isp"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:11", sip: "10.30.1.10（暗号化）", dip: "10.100.1.20（暗号化）", "MSS": "1359（暗号化）", "外側の送信元IP": "203.0.113.30", "外側の宛先IP": "198.51.100.10", "外側の TTL": "64", "外側のプロトコル": "50（ESP）", note: "VLAN のタグはなくなり、元のパケットを丸ごと ESP で包む。MSS は包む前に 1359 へ書き換えてある。" },
      { seg: ["isp", "vgw"], sip: "10.30.1.10（暗号化）", dip: "10.100.1.20（暗号化）", "外側の送信元IP": "203.0.113.30", "外側の宛先IP": "198.51.100.10", "外側の TTL": "56", "外側のプロトコル": "50（ESP）", note: "インターネットのルーターは外側のヘッダーだけを見て運ぶ。外側の TTL は途中のルーターの数だけ減る。" },
      { seg: ["vpcrt", "app"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:40", sip: "10.30.1.10", dip: "10.100.1.20", sport: "50001", dport: "443", "MSS": "1359", note: "VGW で復号すると元のパケットに戻る。業務システムから見た送信元は同じ工場サーバー。" },
    ], on: ["cer-vpn", "cer-esp", "cer-vti", "cer-tunmtu", "cer-mssclamp", "vgw-pref", "vpc-prop", "cer-lpref"] },
    { ip: 6, t: "IPv6 の経路は消えたまま、予備がない。業務システムの名前に AAAA と A の両方があれば、工場サーバーは Happy Eyeballs で IPv4（VPN）につなぎ直す。", path: ["fsv", "l3sw", "cer"], on: ["vgw-noipv6", "cer-rtable", "cer-ds"] },
    { t: "光ファイバーが直ると BFD と BGP が上がり、専用線の /17 が戻る。細かいほうが勝つので、VGW も工場のルーターも自動で専用線に戻る。専用線を2本にすれば、ECMP やコミュニティで使い分けられ、AWS の保守の前にも移れる。", path: ["cer", "wan", "xc", "dxr", "vgw"], on: ["cer-fsm", "cer-bfd", "cer-adv", "vgw-pref", "dxr-resil", "cer-comm", "cer-ecmp", "dxr-maint"] },
    { t: "VPC が増えてきたら、トランジット VIF から Direct Connect ゲートウェイを通して Transit Gateway にまとめる。そのときジャンボフレームは 8500 まで、と MTU を下げる。", path: ["cer", "wan", "xc", "dxr", "vgw"], on: ["dxr-tvif", "vgw-dxgw", "vgw-tgw", "vpc-hybrid", "vpc-onprem", "vpc-iaas", "vpc-region", "vpc-az"] },
  ],
  /* 障害モード。手順の途中からこちらに切り替えて、どこで止まりどう調べるかを追う */
  faults: [
    {
      id: "vlan-missing", l: "キャリアの網で VLAN 101 が通っておらず、BGP が上がらない",
      after: 3,
      at: "wan",
      steps: [
        { t: "工場のルーターが VLAN 101 のタグを付けて、AWS 側 172.16.10.1 の ARP を送る。光のリンクは上がっていて、ポートにも問題はない。", path: ["cer", "wan"], on: ["cer-subif", "cer-dot1q", "cer-arp"] },
        { t: "キャリアの網で、この契約に VLAN 101 を通す設定が抜けていた。タグ付きのフレームは捨てられ、AWS のルーターには届かない。AWS 側はタグ付きのフレームを受け取るまで ARP に答えない。", path: ["wan"], on: ["wan-qinq", "dxr-vlan"] },
        { t: "ARP が解決しないので TCP 179 番の SYN も出せず、BGP は Active のまま。コンソールでは接続は available なのに VIF は down。経路が1本も入らないので、工場サーバーから業務システムを開くと「接続がタイムアウトしました」になる。", path: ["cer", "fsv"], on: ["cer-fsm", "cer-notif", "cer-bgproute", "fsv-https"] },
      ],
      check: "工場のルーターで show arp と ping 172.16.10.1 source Gi0/0.101 を見る。ARP が空なら、アドレスがサブインタフェースに付いているかと VLAN 番号を確かめ、キャリアに VLAN 101 のタグが網の端から端まで通っているか調べてもらう。",
    },
    {
      id: "prefix-limit", l: "工場の経路を広告しすぎて、BGP が idle になる",
      after: 8,
      at: "cer",
      steps: [
        { t: "工場のルーターで、集約せずに工場の中の経路を全部 BGP に流す設定を入れてしまう。UPDATE で 10.30.1.0/24・10.30.2.0/24 … と 120 本の IPv4 の経路が AWS へ送られる。", path: ["cer", "wan", "xc", "dxr", "vgw"], on: ["cer-update", "cer-adv", "cer-agg", "cer-redist"] },
        { t: "プライベート VIF で受け付けるのは IPv4・IPv6 それぞれ 100 本まで。上限を超えたので、AWS 側は BGP の接続を idle にし、コンソールの BGP の状態は DOWN になる。", path: ["dxr", "vgw"], on: ["cer-limit", "cer-fsm", "dxr-pvif"] },
        { t: "専用線から来ていた経路が両側で全部消える。予備の VPN はまだ用意していないので、VPC のルートテーブルからも工場の経路が消え、工場サーバーから業務システムを開くと「接続がタイムアウトしました」になる。", path: ["vgw", "vpcrt", "app"], on: ["vpc-prop", "vgw-propagate", "fsv-https"] },
      ],
      check: "工場のルーターで show bgp ipv4 unicast neighbors 172.16.10.1 advertised-routes の本数を数え、コンソールの VIF の BGP の状態を見る。経路を 10.30.0.0/16 などに集約して 100 本未満にする（足りなければプレフィックスの上限を増やす申請をする）。",
    },
    {
      id: "jumbo-blackhole", l: "キャリアの網が 1500 のままで、大きいパケットだけ落ちる",
      after: 19,
      at: "wan",
      steps: [
        { t: "SYN では両端が MSS 8961 を名乗った。BGP・SYN・小さい API の呼び出しは通り、接続はできている。検査の画像を 9001 バイトの DF 付きのパケットで送り始める。", path: ["fsv", "l3sw", "cer", "wan"], on: ["fsv-mss", "fsv-jumbo", "fsv-df", "cer-mtu"] },
        { t: "キャリアの網の MTU が 1500 のままだった。L2 のスイッチは大きすぎるフレームを黙って捨てるだけで、ICMP の「分割が必要」を返せない。工場サーバーは Path MTU Discovery で小さくし直すきっかけがない。", path: ["wan"], on: ["wan-mtu", "fsv-pmtud", "fsv-icmp", "fsv-ptb"] },
        { t: "工場サーバーは同じ大きさで再送を繰り返し、転送は途中で止まったまま時間切れになる。ping のような小さい通信は通り、BGP も上がっているので、回線の故障には見えない（PMTUD のブラックホール）。", path: ["fsv"], on: ["fsv-https", "fsv-mtu", "fsv-ping"] },
      ],
      check: "工場サーバーから ping -M do -s 8973 10.100.1.20 と -s 1472 で比べ、大きいほうだけ落ちるかを見る。キャリアに網の MTU を確かめ、すぐ直せなければ VIF とサブインタフェースの MTU を 1500 に戻す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    dot1q: {
      title: "IEEE 802.1Q タグ付きフレーム（専用線の上）", src: [IEEE1, DXWHAT],
      fields: [
        ["宛先MACアドレス", 48, "AWS のルーター 00:00:5E:00:53:20（ARP のときはブロードキャスト）。"],
        ["送信元MACアドレス", 48, "工場のルーターのサブインタフェース 00:00:5E:00:53:10。"],
        ["TPID", 16, "0x8100。タイプの位置にこの値があることで、タグ付きだと分かる。"],
        ["PCP", 3, "優先度（0〜7）。"],
        ["DEI", 1, "混雑したとき先に捨ててよい印。"],
        ["VID", 12, "VLAN の番号。ここでは 101。Direct Connect では VIF ごとに決める（1〜4094）。"],
        ["タイプ", 16, "中身の種類。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。MTU 9001 の VIF なら 9001 バイトまで。"],
        ["FCS", 32, "誤りを見つける検査値。タグを含めて計算する。"],
      ],
    },
    qinq: {
      title: "IEEE 802.1ad（Q-in-Q）のフレーム（キャリアの網の中）", src: [IEEE1],
      fields: [
        ["宛先MACアドレス", 48, "工場のルーターが付けたまま変わらない。"],
        ["送信元MACアドレス", 48, "同じく変わらない。"],
        ["S タグの TPID", 16, "0x88A8。キャリアが付けた外側のタグの印。"],
        ["S タグの PCP・DEI", 4, "キャリアの網の中での優先度など。"],
        ["S タグの VID", 12, "キャリアがこの契約に割り当てた番号。ここでは 3001。"],
        ["C タグの TPID", 16, "0x8100。工場のルーターが付けた内側のタグ。"],
        ["C タグの PCP・DEI", 4, "工場が付けた優先度など。"],
        ["C タグの VID", 12, "101。キャリアは中を見ずにそのまま運ぶ。"],
        ["タイプ", 16, "中身の種類（IPv4 は 0x0800）。"],
        ["データ", 0, "IP パケット。タグが2枚になるので、網はその分大きいフレームを通せないといけない。"],
        ["FCS", 32, "タグを足したり外したりするたびに計算し直す。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせた長さ。ジャンボフレームなら最大 9001。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。大きいデータは DF 付きで送る。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。直結の eBGP は 1、BFD は 255 で送る。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17、ESP は 50。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "工場サーバー 10.30.1.10。専用線では NAT をしないので変わらない。"], ["宛先IPアドレス", 32, "業務システム 10.100.1.20。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "基本ヘッダー40バイトの後ろの長さ。MTU 9001 なら最大 8961。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "工場サーバー 2001:db8:30:1::10。"], ["宛先IPアドレス", 128, "業務システム 2001:db8:100:1::20。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP"), RFC(2385, "BGP の TCP MD5 署名")],
      fields: [
        ["送信元ポート", 16, "工場サーバーが選んだ 50000 など。BGP では工場のルーターの動的ポート。"], ["宛先ポート", 16, "HTTPS は 443、BGP は 179。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。オプションがあると長くなる。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
        ["オプション", 0, "SYN の MSS（8961 など）。BGP の接続では MD5 署名（種類 19、16 バイトのダイジェスト）がすべてのセグメントに付く。"],
      ],
    },
    bgp: {
      title: "BGP の UPDATE メッセージ", src: [RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張")],
      fields: [
        ["マーカー", 128, "すべて 1。メッセージの区切りを示す。"],
        ["長さ", 16, "ヘッダーを含むメッセージ全体の長さ（19〜4096バイト）。"],
        ["タイプ", 8, "1 OPEN・2 UPDATE・3 NOTIFICATION・4 KEEPALIVE。ここでは 2。"],
        ["取り消す経路の長さ", 16, "次の欄のバイト数。0 なら取り消しはない。"],
        ["取り消す経路", 0, "もう使えないプレフィックスの並び。専用線が直ったあとは空。"],
        ["パス属性の長さ", 16, "次の欄のバイト数。"],
        ["パス属性", 0, "ORIGIN・AS_PATH（工場からなら 65001）・NEXT_HOP（172.16.10.2）など。IPv6 の経路は MP_REACH_NLRI 属性で運ぶ。"],
        ["NLRI", 0, "知らせるプレフィックス。工場からは 10.30.0.0/17 と 10.30.128.0/17。"],
      ],
    },
    bfd: {
      title: "BFD の制御パケット（UDP 3784 の中身）", src: [RFC(5880, "BFD"), RFC(5881, "BFD（1ホップ）")],
      fields: [
        ["バージョン", 3, "1。"],
        ["診断コード", 5, "前に切れた理由。1 は検出時間切れ（相手から届かなかった）。"],
        ["状態", 2, "0 AdminDown・1 Down・2 Init・3 Up。"],
        ["フラグ（P・F・C・A・D・M）", 6, "P（確かめて）・F（確かめた）・C（制御と転送が別）・A（認証あり）・D（デマンド）・M（予約、0）。"],
        ["検出の倍数", 8, "何回続けて届かなければ切れたとみなすか。ここでは 3。"],
        ["長さ", 8, "パケットの長さ（バイト）。認証なしなら 24。"],
        ["自分の識別子", 32, "送り手がこのセッションに付けた番号。"],
        ["相手の識別子", 32, "相手が付けた番号。まだ知らなければ 0。"],
        ["送りたい最小の間隔", 32, "自分が送りたい間隔（マイクロ秒）。300 ミリ秒なら 300000。"],
        ["受けられる最小の間隔", 32, "これより短い間隔では受けられない、という値（マイクロ秒）。"],
        ["エコーを受けられる最小の間隔", 32, "エコーの機能を使わないなら 0。"],
      ],
    },
  },
};
