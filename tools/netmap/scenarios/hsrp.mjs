/*
  シナリオ：那覇の市役所で、2台あるゲートウェイのルーターの1台が壊れても、HSRP で PC は設定を変えずに通信を続ける

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は FHRP（最初のホップの冗長化）：仮想 IP と仮想 MAC、アクティブとスタンバイ、Hello 3秒・Hold 10秒、優先度とプリエンプト、
  インターフェイストラッキング、224.0.0.2／224.0.0.102 と UDP 1985、切り替えのときの Gratuitous ARP とスイッチの MAC テーブル、
  HSRP for IPv6（v2・仮想リンクローカル・RA）、VRRP（標準）と GLBP（負荷分散）との比べ。
  VLAN・RSTP・EtherChannel・DHCP リレーと L3 スイッチの HSRP は campus、STP は stp、OSPF は ospf が受け持つ。
  ここはルーター2台の HSRP が、壊れたとき・戻ったとき・上りだけ切れたときにどう動くかが主役。
  例の値は私設アドレスと、RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx を使う。
  HSRP の仮想 MAC（0000.0C07.ACxx・0000.0C9F.Fxxx・0005.73A0.0xxx）は Cisco が決めた値なので、そのまま書く。

  この例の値（構成は仮の例）
    庁舎の VLAN 10（職員）10.1.10.0/24・2001:db8:10:10::/64
      仮想 IP 10.1.10.1（IPv6 は仮想リンクローカル fe80::5:73ff:fea0:a）・R1 .2（fe80::2）・R2 .3（fe80::3）・PC .21
      HSRP グループ 10・v2。仮想 MAC 0000.0C9F.F00A（IPv6 は 0005.73A0.000A）。R1 優先度 110・R2 100（既定）、両方プリエンプト
    上り：R1〜閉域網 172.16.1.0/30（R1 .2・PE .1）、R2〜閉域網 172.16.2.0/30（R2 .2・PE .1）
    東京のクラウド：行政システム 10.200.1.10・2001:db8:200:1::10（入口ルーターの内側 .1）
    MAC：PC :21・R1 の LAN :02・R2 の LAN :03・R1 の上り :12・R2 の上り :13・那覇の PE :31・:32・東京の PE :33
         クラウドの入口ルーターの外 :40・内 :41・行政システム :50
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const HSRPNX = { label: "Cisco「Nexus 3000 Unicast Routing Configuration Guide — Configuring HSRP」（仮想 MAC・224.0.0.2／224.0.0.102・UDP 1985・優先度 100・トラッキング）", href: "https://www.cisco.com/en/US/docs/switches/datacenter/nexus3000/sw/unicast/l3_hsrp.html" };
const FHRPCMD = { label: "Cisco「IOS First Hop Redundancy Protocols Command Reference」（standby arp gratuitous・standby timers・standby preempt・standby track の既定値）", href: "https://www.cisco.com/en/US/docs/ios-xml/ios/ipapp_fhrp/command/fhp-s2.html" };
const HSRP6 = { label: "Cisco「Configuring First Hop Redundancy Protocols in IPv6」（仮想 MAC 0005.73A0.0000〜0FFF・UDP 2029・仮想リンクローカル・RA）", href: "https://www.cisco.com/en/US/docs/ios-xml/ios/ipv6/configuration/xe-3sg/ip6-fhrp.html" };
const HSRP6EX = { label: "Cisco「IPv6 HSRP Configuration Example」", href: "https://www.cisco.com/c/en/us/support/docs/ip/hot-standby-router-protocol-hsrp/113216-ipv6-hsrp-00.html" };
const HSRPGUIDE = { label: "Cisco「Understand the Hot Standby Router Protocol Features and Functionality」", href: "https://www.cisco.com/c/en/us/support/docs/ip/hot-standby-router-protocol-hsrp/9234-hsrpguidetoc.html" };
const GLBP = { label: "Cisco「IP Application Services Configuration Guide 15.0M — Configuring GLBP」", href: "https://www.cisco.com/en/US/docs/ios-xml/ios/ipapp/configuration/15-0m/Configuring_GLBP.html" };

export default {
  id: "hsrp",
  order: 80,
  title: "那覇の市役所で、2台あるゲートウェイのルーターの1台が壊れても、HSRP で PC は設定を変えずに通信を続ける",
  lead: "市役所の職員の PC が、HSRP の仮想 IP をデフォルトゲートウェイにして東京のクラウドの行政システムと通信している途中で、アクティブのルーターが壊れる。スタンバイが仮想 IP と仮想 MAC を引き継ぎ、Gratuitous ARP でスイッチの表が書き換わって通信が続くまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "office", label: "市役所2階の執務室（VLAN 10）", place: "naha-cityhall", line: 0 },
    { id: "gw", label: "庁舎のサーバー室（ゲートウェイのルーター2台）", place: "naha-cityhall", line: 0 },
    { id: "carrier", label: "行政の閉域網（IP-VPN）", place: "tokyo-cloud", line: 0 },
    { id: "cloud", label: "東京のクラウド（行政システム）", place: "tokyo-cloud", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇の市役所、行政システムは東京のクラウド） */
  geo: {
    places: [
      { id: "naha-cityhall", label: "沖縄・那覇", sub: "市役所の庁舎LAN とゲートウェイのルーター2台", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo-cloud", label: "東京", sub: "閉域網の拠点とクラウドの行政システム", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網の回線が東京まで行く道の例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    routes: [
      { from: "naha-cityhall", to: "tokyo-cloud", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 機器のつながりのうち、那覇と東京をまたぐもの（この道を通って描く）
    via: [["r1", "wan"], ["r2", "wan"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(2281, "Cisco HSRP"), RFC(5798, "VRRP v3"), RFC(9568, "VRRP v3（改訂）"), RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"),
    RFC(4862, "SLAAC"), RFC(2131, "DHCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(768, "UDP"), RFC(9293, "TCP"), RFC(6298, "TCP の再送タイマー"),
    RFC(4364, "BGP/MPLS IP VPN"), RFC(1112, "IP マルチキャスト"),
    HSRPNX, FHRPCMD, HSRP6, HSRP6EX, HSRPGUIDE, GLBP,
  ],
  devices: [
    /* ---------------- 執務室 ---------------- */
    {
      id: "pc", l: "PC", full: "職員の PC（市民課）", zone: "office", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。OS が DHCP・SLAAC・ARP・近隣探索・TCP のクライアントになる。",
      s: [RFC(2131, "DHCP"), RFC(4862, "SLAAC")],
      r: "このシナリオの出発点。ゲートウェイが2台あることを知らず、仮想 IP の1つだけを出口として使い続ける。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.1.10.21/24", v6: "2001:db8:10:10::21/64",
          r: "PC の住所。ルーターが替わっても、この値もゲートウェイの値も変わらない。",
          c: [
            { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.0.0.0/8 の範囲", r: "庁舎の中だけの住所。閉域網の中なので、NAPT で書き換えずに東京まで届く例にしている。" },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:10:10::21", r: "IPv6 で PC が持つ住所。送るパケットの送信元に入る。" },
            { id: "pc-lla", l: "リンクローカルアドレス", tc: ["ap"], ly: "L3", ip: 6, v: "fe80::21", r: "PC 自身のリンクローカル。RS や NS はこの住所から出す。" },
            { id: "pc-dhcp", l: "DHCP", ly: "L7", ip: 4, v: "ゲートウェイ 10.1.10.1", r: "DHCP サーバーは、どちらのルーターの住所でもなく HSRP の仮想 IP をデフォルトゲートウェイとして配る。" },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "宛先 10.200.1.10 は 10.1.10.0/24 の外なので、ゲートウェイへ渡すと分かる。" },
            { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:10:10::/64", r: "アクティブのルーターが出す RA のプレフィックスから、自分で住所を作る。", c: [
              { id: "pc-dad", l: "DAD", ly: "L3", r: "作った住所を使う前に、同じ住所の機器がいないかを近隣要請で確かめる。" },
            ] },
          ],
        },
        {
          id: "pc-gw", l: "デフォルトゲートウェイ", tc: ["ccna"], ly: "L3", v4: "10.1.10.1", v6: "fe80::5:73ff:fea0:a",
          r: "PC に書ける出口は1つだけ。ここに R1 や R2 の実アドレスではなく仮想 IP を入れておくのが HSRP の前提。",
          rel: ["r1-vrouter"],
          c: [
            { id: "pc-vip", l: "仮想 IP アドレス", ly: "L3", v4: "10.1.10.1", v6: "fe80::5:73ff:fea0:a", r: "どのルーターのインタフェースにも付いていない、グループで共有する住所。そのときのアクティブが受け持つ。", rel: ["r1-active"] },
            { id: "pc-spof", l: "デフォルトゲートウェイの単一障害点", ly: "L3", r: "FHRP がなければ、ゲートウェイの1台が壊れた時点で、もう1台が生きていても PC は外へ出られない。" },
            { id: "pc-ra", l: "RA", tc: ["ccna"], ly: "L3", ip: 6, v: "送信元 fe80::5:73ff:fea0:a", r: "IPv6 では DHCP ではなく RA の送信元をゲートウェイにする。HSRP のアクティブだけが仮想リンクローカルから RA を出す。", rel: ["r1-ra6"] },
            { id: "pc-icmprd", l: "ICMP Router Discovery", ly: "L3", r: "PC がルーターを自分で探して選び直す古い方法。多くの PC は使わないので、ルーター側で冗長にする FHRP が要る。" },
            { id: "pc-proxyarp", l: "プロキシ ARP", tc: ["ccna"], ly: "L2", r: "ゲートウェイを書かずにルーターに代わりに答えさせる方法。切り替えに時間がかかり、今はふつう使わない。" },
          ],
        },
        {
          id: "pc-arp", l: "ARP", ly: "L2", ip: 4,
          r: "ゲートウェイ 10.1.10.1 の MAC を調べる。答えるのはアクティブの R1 で、答えは R1 自身の MAC ではなく仮想 MAC。",
          rel: ["r1-active"],
          c: [
            { id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", v: "10.1.10.1 → 00:00:0C:9F:F0:0A", r: "仮想 MAC はアクティブが替わっても同じ値なので、R1 が壊れてもこの行は書き換えなくてよい。" },
            { id: "pc-vmac", l: "仮想 MAC アドレス", ly: "L2", v4: "00:00:0C:9F:F0:0A", v6: "00:05:73:A0:00:0A", r: "仮想 IP に対応する MAC。PC が送るフレームの宛先はずっとこれ。", rel: ["r1-v2mac", "r1-v6mac"] },
            { id: "pc-bcast", l: "ブロードキャストアドレス", tc: ["ccna"], ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "ARP の問い合わせの宛先 MAC。VLAN 10 の全員に届き、仮想 IP の持ち主だけが答える。" },
            { id: "pc-arpto", l: "ARP タイムアウト", ly: "L2", r: "キャッシュは時間がたつと消えて聞き直すが、聞き直しても同じ仮想 MAC が返る。" },
          ],
        },
        {
          id: "pc-nd", l: "近隣探索", tc: ["ccna"], ly: "L3", ip: 6,
          r: "IPv6 では ARP の代わりに ICMPv6 の近隣探索で、ゲートウェイ fe80::5:73ff:fea0:a の MAC を調べる。",
          c: [
            { id: "pc-ns", l: "近隣要請と近隣広告", ly: "L3", v: "fe80::5:73ff:fea0:a → 00:05:73:A0:00:0A", r: "アクティブが NA で仮想 MAC を返す。" },
            { id: "pc-icmp6", l: "ICMPv6", tc: ["ccna"], ly: "L3", r: "RS・RA・NS・NA はどれも ICMPv6 のメッセージ。" },
            { id: "pc-ncache", l: "近隣キャッシュ", ly: "L3", r: "IPv6 の ARP キャッシュにあたる表。ここも切り替えのあと書き換えなくてよい。" },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", tc: ["ccna"], ly: "L4", v: "50000 → 443",
          r: "行政システムとの HTTPS の接続。切り替えの十数秒のあいだ届かなかったセグメントは、TCP の再送で埋まる。",
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で接続を作る。このとき通ったルーターが途中で替わっても接続は切れない。" },
            { id: "pc-syn", l: "SYN", tc: ["ccna"], ly: "L4", r: "接続を始めるセグメント。最初の SYN は R1 を通って東京へ届く。" },
            { id: "pc-seq", l: "シーケンス番号", tc: ["ccna"], ly: "L4", r: "届かなかった分を番号で見分け、R2 経由の再送で抜けを埋める。" },
            { id: "pc-retrans", l: "再送", tc: ["ccna"], ly: "L4", r: "ACK が返らないセグメントを送り直す。R1 が壊れてから R2 が引き継ぐまでの分は、ここで救われる。", rel: ["pc-rto"] },
            {
              id: "pc-rto", l: "再送タイムアウト（RTO）", t: false, ly: "L4", v: "1秒 → 2秒 → 4秒…",
              d: "TCP が ACK を待つ時間。待っても ACK が来なければ送り直し、そのたびに待ち時間を倍にする。",
              s: [RFC(6298, "TCP の再送タイマー")],
              r: "Hold の10秒の間に何回か送り直すうちに R2 が引き継ぎ、次の再送から届く。",
            },
          ],
        },
        { id: "pc-https", l: "HTTPS", ly: "L7", v: "https://gyosei.example.jp/", r: "職員がブラウザで住民記録の行政システムを開く。利用者に見えるのは、切り替えの数秒〜十数秒だけ画面が止まること。" },
        {
          id: "pc-pkt", l: "送るパケット", t: false, ly: "L2",
          d: "PC がゲートウェイへ送り出すフレームと、その中の IP パケット。宛先 MAC はゲートウェイ、宛先 IP は最終の相手。",
          s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
          r: "宛先 MAC は仮想 MAC、宛先 IP は東京の 10.200.1.10。どちらのルーターが受けても、この中身は同じ。",
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れる単位。宛先 MAC・送信元 MAC・タイプ・データ・FCS からなる。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "宛先 MAC に仮想 MAC が入る。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭の欄。送信元と宛先の IP アドレスや TTL が入る。", s: [RFC(791, "IPv4")], r: "送信元 10.1.10.21、宛先 10.200.1.10。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭の40バイトの欄。送信元と宛先の IPv6 アドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:10:10::21、宛先 2001:db8:200:1::10。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        { id: "pc-ping", l: "ping", ly: "L3", v: "ping 10.1.10.1", r: "ゲートウェイまで届くか、その先かを分ける最初の道具。" },
      ],
    },
    {
      id: "sw", l: "L2スイッチ", full: "フロアのアクセススイッチ", zone: "office", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "PC と2台のルーターを同じ VLAN 10 でつなぐ。仮想 MAC がどのポートの先にいるかを覚え、切り替えのときに覚え直す。",
      c: [
        { id: "sw-access", l: "アクセスポート", ly: "L2", v: "switchport access vlan 10", r: "PC・R1・R2 をつなぐポート。タグを付けずに VLAN 10 のフレームを流す。" },
        { id: "sw-vlan", l: "VLAN", tc: ["ccna"], ly: "L2", v: "VLAN 10", r: "PC・R1・R2 の LAN 側は全部 VLAN 10 のアクセスポート。HSRP の Hello もこの中だけを流れる。" },
        {
          id: "sw-mactable", l: "MAC アドレステーブル", tc: ["ccna"], ly: "L2", v: "00:00:0C:9F:F0:0A → Gi1/0/24（R1）",
          r: "仮想 MAC 宛てのフレームを、そのとき仮想 MAC を名乗っているルーターのポートだけに出す。",
          c: [
            { id: "sw-learn", l: "MAC アドレスの学習", ly: "L2", r: "アクティブの Hello や Gratuitous ARP は送信元が仮想 MAC なので、その届いたポートを覚える。" },
            { id: "sw-move", l: "MAC の移動", ly: "L2", v: "Gi1/0/24 → Gi1/0/23（R2）", r: "R2 の Gratuitous ARP で、仮想 MAC の行が R2 のポートに書き換わる。" },
            { id: "sw-aging", l: "MACアドレスのエージング", ly: "L2", v: "既定 300秒", r: "Gratuitous ARP がなければ、壊れた R1 の行が古いまま残り、そのあいだ PC のフレームは R1 へ出続ける。" },
            { id: "sw-unknown", l: "未知ユニキャスト", ly: "L2", r: "表から消えた仮想 MAC 宛てのフレーム。全ポートに出すが、受け取るルーターがいなければ届かない。" },
            { id: "sw-flap", l: "MAC flapping", ly: "L2", r: "2台ともアクティブになると、同じ仮想 MAC が2つのポートから交互に届き、表が行ったり来たりする。" },
            { id: "sw-flood", l: "フラッディング", tc: ["ccna"], ly: "L2", r: "表にない宛先やブロードキャストは、受けたポート以外の全部に出す。Gratuitous ARP もこれで全員に届く。" },
          ],
        },
        { id: "sw-bdomain", l: "ブロードキャストドメイン", tc: ["ccna"], ly: "L2", r: "Gratuitous ARP（宛先 FF:FF:FF:FF:FF:FF）が届く範囲。VLAN 10 の PC 全員と2台のルーターが入る。" },
        {
          id: "sw-mcast", l: "マルチキャスト", ly: "L2", v: "224.0.0.102",
          r: "HSRP v2 の Hello の宛先。224.0.0.x はリンクの中だけのアドレスで、スイッチは VLAN の全ポートに出す。",
          c: [{ id: "sw-mcmac", l: "マルチキャスト MAC アドレス", t: false, d: "IPv4 のマルチキャストを Ethernet で送るときの宛先 MAC。01:00:5E に、グループアドレスの下位23ビットを続ける。", s: [RFC(1112, "IP マルチキャスト")], ly: "L2", v: "01:00:5E:00:00:66", r: "224.0.0.102 の下位23ビットを 01:00:5E に続けた宛先 MAC。v1 の 224.0.0.2 なら 01:00:5E:00:00:02。" }],
        },
        {
          id: "sw-portsec", l: "ポートセキュリティ", tc: ["ccna"], ly: "L2",
          r: "ポートで覚えてよい MAC の数を限る機能。ルーターのポートに入れるときは、仮想 MAC の分も数に入れる。",
          c: [
            { id: "sw-fhrpsec", l: "ポートセキュリティと FHRP", ly: "L2", r: "R2 のポートを R2 の実 MAC 1個だけに絞ると、引き継いで仮想 MAC を出した瞬間に違反になる。" },
            { id: "sw-errdis", l: "err-disabled", tc: ["ccna"], ly: "L2", r: "違反したポートを止めた状態。手で shutdown → no shutdown するまで戻らない。" },
          ],
        },
      ],
    },

    /* ---------------- サーバー室（ゲートウェイのルーター2台） ---------------- */
    {
      id: "r1", l: "ルーター1", full: "ゲートウェイのルーター1台目（R1・ふだんのアクティブ）", zone: "gw", col: 0, row: 1, icon: "router", t: false,
      d: "庁舎の LAN と行政の閉域網をつなぐルーター。R2 と HSRP のグループを作り、2台で1つのゲートウェイを演じる。",
      s: [RFC(2281, "Cisco HSRP")],
      r: "優先度 110 で、ふだんは HSRP のアクティブ。仮想 IP 宛て（仮想 MAC 宛て）のフレームを受けて東京へ送る。",
      c: [
        {
          id: "r1-hsrp", l: "HSRP", tc: ["ccna"], ly: "L3", v: "standby 10 ip 10.1.10.1",
          r: "R1 と R2 で仮想ルーターを1台作る Cisco の FHRP（RFC 2281）。PC から見えるのは仮想 IP と仮想 MAC だけ。",
          rel: ["r2-standby"],
          c: [
            {
              id: "r1-fhrp", l: "FHRP", ly: "L3",
              r: "最初のホップ（ゲートウェイ）を冗長にする仕組みの総称。HSRP のほかに標準の VRRP と、負荷分散もする GLBP がある。",
              c: [
                {
                  id: "r1-vrrp", l: "VRRP", ly: "L3", v: "RFC 5798（今は RFC 9568）",
                  r: "同じ役目の IETF 標準。ほかのメーカーのルーターと組むならこちら。マスターとバックアップで、プリエンプトは既定で有効。",
                  c: [
                    { id: "r1-vrrpaddr", l: "VRRP のアドレス", ly: "L3", v: "224.0.0.18・IP プロトコル 112", r: "UDP ではなく IP の上に直接載る（プロトコル番号 112）。IPv4 の仮想 MAC は 00:00:5E:00:01:xx。" },
                    { id: "r1-vrrpadv", l: "VRRP の広告", ly: "L3", v: "1秒ごと", r: "HSRP の Hello にあたる。送るのはマスターだけ。" },
                    { id: "r1-master", l: "マスターとバックアップ", ly: "L3", r: "HSRP のアクティブとスタンバイにあたる呼び名。" },
                    { id: "r1-mdi", l: "Master_Down_Interval", ly: "L3", v: "約3秒", r: "広告3回分（＋Skew_Time）届かなければマスターが落ちたとみなす。HSRP の Hold 10秒より短い。" },
                    { id: "r1-vrid", l: "VRID", ly: "L3", v: "10", r: "VRRP のグループ番号。仮想 MAC の最後の1バイトになる。" },
                    { id: "r1-skew", l: "Skew_Time", ly: "L3", r: "優先度の高いバックアップほど待ち時間が短く、先にマスターになる。" },
                    { id: "r1-accept", l: "Accept_Mode", ly: "L3", r: "持ち主でないマスターが仮想 IP 宛てを受けるか。既定は受けないので、仮想 IP への ping が返らないことがある。" },
                    { id: "r1-vrrp3", l: "VRRPv3", ly: "L3", r: "IPv4 と IPv6 の両方に使える版。IPv6 の仮想 MAC は 00:00:5E:00:02:xx。" },
                    { id: "r1-ttl255", l: "TTL 255 の確かめ", ly: "L3", r: "VRRP の広告は TTL 255 で送り、255 でないものは捨てる。HSRP の Hello は TTL 1。" },
                  ],
                },
                {
                  id: "r1-glbp", l: "GLBP", ly: "L3",
                  r: "1つの仮想 IP に最大4つの仮想 MAC を使い分け、PC ごとに違うルーターへ送らせる Cisco の FHRP。HSRP ではスタンバイが遊んでいるのを解決する。",
                  c: [
                    { id: "r1-avg", l: "AVG", tc: ["ccna"], ly: "L3", r: "ARP に答えるまとめ役。PC ごとに違う仮想 MAC を答える。" },
                    { id: "r1-avf", l: "AVF", ly: "L3", r: "割り当てられた仮想 MAC 宛てのフレームを転送する。R1 と R2 の両方が AVF になれる。" },
                    { id: "r1-glbplb", l: "GLBP の負荷分散方式", ly: "L3", v: "round-robin・weighted・host-dependent", r: "ARP の答えにどの仮想 MAC を入れるかの決め方。" },
                    { id: "r1-weighting", l: "weighting", ly: "L3", r: "HSRP の優先度にあたる、転送の力の重み。上りが落ちたらここを下げる。" },
                    { id: "r1-svf", l: "standby VG と secondary VF", ly: "L3", r: "AVG と AVF のそれぞれに予備がいて、落ちたらその仮想 MAC ごと引き継ぐ。" },
                    { id: "r1-glbptimer", l: "redirect と timeout", ly: "L3", r: "落ちた AVF の仮想 MAC を、しばらくは配り続け、やがて消すためのタイマー。" },
                    { id: "r1-glbpdst", l: "GLBP の宛先", ly: "L3", v: "224.0.0.102・UDP 3222", r: "マルチキャストの宛先は HSRP v2 と同じだが、ポートが違う。" },
                  ],
                },
                { id: "r1-anycast", l: "Anycast ゲートウェイ", ly: "L3", r: "データセンターのファブリックでは、全スイッチが同じゲートウェイの IP と MAC を持ち、アクティブを選ばない形もある。" },
              ],
            },
            { id: "r1-vrouter", l: "仮想ルーター", ly: "L3", v: "10.1.10.1・00:00:0C:9F:F0:0A", r: "実在しない1台のルーター。R1 と R2 が協力して演じ、そのときのアクティブが中身を受け持つ。" },
            {
              id: "r1-ver", l: "HSRP のバージョン", ly: "L3", v: "standby version 2",
              r: "IPv6 も使うので v2。v1 と v2 では Hello の宛先と仮想 MAC が違い、相手とそろえないと組めない。",
              c: [
                { id: "r1-v1mac", l: "HSRP の仮想 MAC", ly: "L2", v: "0000.0C07.AC0A（v1・グループ 10）", r: "v1 ならこの値。最後の2桁がグループ番号の16進数。" },
                {
                  id: "r1-v2mac", l: "HSRP v2 の仮想 MAC", t: false, ly: "L2", v: "0000.0C9F.F00A（グループ 10）",
                  d: "HSRP v2 の IPv4 のグループが使う仮想 MAC。0000.0C9F.F000〜0000.0C9F.FFFF で、最後の3桁がグループ番号（0〜4095）の16進数。",
                  s: [HSRPNX],
                  r: "この例の仮想 MAC。PC の ARP キャッシュに入るのはこの値。",
                },
                { id: "r1-oui", l: "OUI", ly: "L2", v: "00:00:0C（Cisco）", r: "仮想 MAC の先頭3バイトは Cisco の OUI。だから例の値も Cisco の決めた値をそのまま使う。" },
                { id: "r1-hex", l: "16進数", ly: "L2", v: "10 → 0A", r: "グループ番号 10 は16進数で 0A。仮想 MAC の末尾を見ればグループが分かる。" },
              ],
            },
            {
              id: "r1-active", l: "アクティブルーター", ly: "L3", v: "R1（優先度 110）",
              r: "仮想 IP の ARP に仮想 MAC で答え、仮想 MAC 宛てのフレームを転送する。Hello の送信元 MAC も仮想 MAC にする。",
            },
            {
              id: "r1-state", l: "HSRP の状態", ly: "L3", v: "Init → Listen → Speak → Standby → Active",
              r: "起動すると Speak で Hello を出して選出に参加し、優先度で Active と Standby が決まる。",
              c: [
                { id: "r1-coup", l: "Coup と Resign", ly: "L3", r: "プリエンプトで役を奪うときは Coup、役を降りるときは Resign を送る。Resign を受けたスタンバイは Hold を待たずに引き継ぐ。" },
                { id: "r1-debug", l: "debug standby", ly: "L3", v: "debug standby terse", r: "状態が移るたびの理由や、Hello・Coup・Resign の出入りを見る。" },
                { id: "r1-show", l: "show standby", ly: "L3", v: "show standby brief", r: "状態・優先度・プリエンプトの有無・アクティブとスタンバイ・仮想 IP を1行で見る。" },
              ],
            },
            {
              id: "r1-real", l: "実アドレス", tc: ["ccna"], ly: "L3", v4: "10.1.10.2", v6: "fe80::2",
              r: "R1 の LAN 側のインタフェースそのものの住所。HSRP のメッセージの送信元 IP はこれ。PC のゲートウェイに書いてはいけない。",
              c: [{ id: "r1-bia", l: "BIA", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:02", r: "R1 のインタフェースに焼き込まれた MAC。アクティブでないときの Hello はこれで出す。" }],
            },
          ],
        },
        {
          id: "r1-hello", l: "HSRP の Hello と Hold", ly: "L3", v: "3秒・10秒",
          r: "R1 と R2 は3秒ごとに Hello を出し合い、10秒届かなければ相手が止まったとみなす。",
          c: [
            {
              id: "r1-dst", l: "HSRP の宛先", ly: "L3", v: "224.0.0.102・UDP 1985（v1 は 224.0.0.2）",
              r: "v2 の Hello はルーター全部宛てではなく HSRP 用の 224.0.0.102 へ、送信元も宛先も UDP 1985 で送る。",
              c: [
                { id: "r1-udp", l: "UDP", tc: ["ccna"], ly: "L4", v: "1985 → 1985", r: "Hello は小さく、なくなっても次の3秒後に来るので、接続を作らない UDP で足りる。", c: [{ id: "hdr-udp", hdr: "udp" }] },
                { id: "r1-ttl", l: "TTL", tc: ["ccna"], ly: "L3", v: "1", r: "Hello は TTL 1 なので、ルーターを越えて VLAN 10 の外へは出ない。" },
                {
                  id: "r1-msg", l: "HSRP のメッセージ", t: false, ly: "L3",
                  d: "HSRP のルーターが UDP 1985 で交わすメッセージ。種類（Hello・Coup・Resign）、状態、Hello と Hold の時間、優先度、グループ、認証、仮想 IP を運ぶ。",
                  s: [RFC(2281, "Cisco HSRP")],
                  r: "Hello の中の優先度と状態を見て、どちらがアクティブかを決める。v2 は同じ中身を TLV の形で運ぶ。",
                  c: [{ id: "hdr-hsrp", hdr: "hsrp" }],
                },
              ],
            },
            { id: "r1-auth", l: "MD5 認証", t: false, d: "Hello に鍵つきのハッシュ（MD5）を付け、受け手が同じ鍵で計算し直して合わなければ無視する認証。HSRP・VRRPv2・GLBP で使える。", s: [FHRPCMD], ly: "L3", v: "standby 10 authentication md5 key-string …", r: "なりすましの Hello で高い優先度を名乗られ、アクティブを奪われるのを防ぐ。" },
            { id: "r1-redirect", l: "ICMP リダイレクト", ly: "L3", r: "HSRP を動かすインタフェースでは、PC に実アドレスのルーターを教えてしまわないよう、仮想 IP を使って送るか止めておく。" },
            { id: "r1-msec", l: "ミリ秒タイマー", ly: "L3", v: "standby 10 timers msec 250 msec 750", r: "Hold を1秒未満にすれば、切り替えの止まる時間が10秒から1秒ほどに縮む。機種で使えないこともある。" },
          ],
        },
        {
          id: "r1-prio", l: "HSRP の優先度", ly: "L3", v: "standby 10 priority 110（既定 100）",
          r: "大きいほうがアクティブ。R1 を 110 にして、ふだんは R1 がアクティブになるようにする。",
          c: [
            {
              id: "r1-preempt", l: "プリエンプト", ly: "L3", v: "standby 10 preempt",
              r: "HSRP では既定で無効。入れておくと、直った R1 が R2 からアクティブを取り返す。",
              c: [
                { id: "r1-pdelay", l: "preempt delay", ly: "L3", v: "delay minimum 60", r: "起動直後は上りの経路がまだないので、60秒待ってから取り返す。" },
                { id: "r1-failback", l: "フェールバック", ly: "L3", r: "直った R1 にアクティブを戻すこと。プリエンプトがその仕組み。" },
              ],
            },
            {
              id: "r1-track", l: "standby track", ly: "L3", v: "standby 10 track 1 decrement 20",
              r: "インターフェイストラッキング。上りの回線が切れたら優先度を下げ、上りの生きている R2 にアクティブを譲る。",
              rel: ["r2-preempt"],
              c: [
                { id: "r1-trackobj", l: "track オブジェクト", ly: "L3", v: "track 1 interface Gi0/1 line-protocol", r: "見張る対象。ここでは東京への上りのインタフェース。" },
                { id: "r1-decr", l: "下げ幅", ly: "L3", v: "20（既定 10）", r: "110 − 20 = 90 で R2 の 100 を下回る。既定の 10 では 100 で並ぶだけで、交代しない。" },
                { id: "r1-ipsla", l: "IP SLA", tc: ["ccna"], ly: "L3", r: "インタフェースは up でも先で切れている場合に備え、東京の宛先へ ping を打ち続けて結果を見張る方法もある。" },
                { id: "r1-bfd", l: "BFD", tc: ["ccna"], ly: "L3", r: "短い間隔の小さなパケットで道の故障を見張り、HSRP に知らせて早く切り替える。" },
              ],
            },
          ],
        },
        {
          id: "r1-garp", l: "Gratuitous ARP", tc: ["ccna"], ly: "L2", v: "10.1.10.1 は 00:00:0C:9F:F0:0A",
          r: "アクティブになったとき、聞かれていないのに仮想 IP と仮想 MAC の組をブロードキャストで知らせる。既定で、なった直後と2秒後・4秒後の計3回。",
          rel: ["sw-learn"],
          c: [{ id: "hdr-arp", hdr: "arp" }],
        },
        {
          id: "r1-hsrp6", l: "HSRP for IPv6", ly: "L3", ip: 6, v: "standby 10 ipv6 autoconfig",
          r: "IPv6 の LAN でも同じ仕組みを使う。v2 が必要で、仮想 MAC から作った仮想リンクローカルをゲートウェイにする。",
          c: [
            {
              id: "r1-v6mac", l: "HSRP for IPv6 の仮想 MAC", t: false, ly: "L2", v: "0005.73A0.000A",
              d: "HSRP for IPv6 のグループが使う仮想 MAC。0005.73A0.0000〜0005.73A0.0FFF の4096個で、IPv4 の HSRP とは別の範囲。",
              s: [HSRP6],
              r: "PC の近隣キャッシュに入る値。メッセージは UDP 2029 で交わす。",
            },
            { id: "r1-vll", l: "リンクローカルアドレス", tc: ["ap"], ly: "L3", v: "fe80::5:73ff:fea0:a", r: "仮想 MAC から作った仮想リンクローカル。PC のゲートウェイになる。" },
            { id: "r1-eui", l: "EUI-64", ly: "L3", v: "0005.73A0.000A → 0205:73ff:fea0:000a", r: "仮想 MAC の真ん中に FFFE を挟み、7ビット目を反転させて仮想リンクローカルの後ろ半分を作る。" },
            { id: "r1-ra6", l: "RA", tc: ["ccna"], ly: "L3", v: "送信元 fe80::5:73ff:fea0:a", r: "アクティブの間だけ、仮想リンクローカルから定期的に RA を出す。アクティブでなくなるときは最後の RA を出して止める。" },
          ],
        },
        {
          id: "r1-route", l: "ルーティングテーブル", tc: ["ccna"], ly: "L3", v4: "B 10.200.0.0/16 via 172.16.1.1", v6: "B 2001:db8:200::/48 via 2001:db8:ff:1::1",
          r: "東京のクラウドへの経路。閉域網から BGP で学ぶ。",
          c: [
            { id: "r1-wanif", l: "インタフェースの状態", ly: "L3", v: "Gi0/1 172.16.1.2/30 up/up", r: "上りの回線。これが down になると経路が消え、R1 はパケットを東京へ出せなくなる。トラッキングが見張るのはここ。" },
            { id: "r1-rttl", l: "TTL", t: "TTL", tc: ["ccna"], ly: "L3", v: "64 → 63", r: "転送するたびに1減らす。宛先 MAC と送信元 MAC も上りの回線用に付け替える。" },
          ],
        },
      ],
    },
    {
      id: "r2", l: "ルーター2", full: "ゲートウェイのルーター2台目（R2・ふだんのスタンバイ）", zone: "gw", col: 0, row: 0, icon: "router", t: false,
      d: "R1 と同じ役目を持つ予備のルーター。別の回線で閉域網につながり、HSRP のグループで R1 を見張る。",
      s: [RFC(2281, "Cisco HSRP")],
      r: "優先度 100 の HSRP のスタンバイ。R1 の Hello が10秒届かないとアクティブになり、仮想 IP と仮想 MAC を引き継ぐ。",
      c: [
        {
          id: "r2-standby", l: "スタンバイルーター", ly: "L3", v: "R2（優先度 100）",
          r: "R1 の Hello を聞き続けて待つ。仮想 MAC 宛てのフレームが来ても受け取らず、ARP にも答えない。",
          c: [
            { id: "r2-activetimer", l: "Active タイマー", ly: "L3", v: "10秒から数え直し", r: "R1 の Hello を受けるたびに Hold の10秒で始め直す。0 になったら R1 が落ちたとみなす。" },
            {
              id: "r2-takeover", l: "アクティブへの切り替え", t: false, ly: "L3", v: "Hold 10秒",
              d: "スタンバイが、Hold の時間だけアクティブの Hello を受け取れなかったとき（または Resign を受けたとき）、自分がアクティブになって仮想 IP と仮想 MAC を引き継ぐこと。",
              s: [RFC(2281, "Cisco HSRP")],
              r: "R1 が壊れると約10秒で R2 がアクティブになる。PC の設定は何も変わらない。",
            },
            { id: "r2-garp", l: "Gratuitous ARP", tc: ["ccna"], ly: "L2", v: "送信元 MAC 00:00:0C:9F:F0:0A", r: "アクティブになった直後に送る。スイッチは仮想 MAC が R2 のポートの先に移ったと覚え直す。" },
          ],
        },
        { id: "r2-state", l: "HSRP の状態", ly: "L3", v: "Standby → Active", r: "show standby で State is Active、Active router is local に変わる。" },
        {
          id: "r2-prio", l: "HSRP の優先度", ly: "L3", v: "100（既定）",
          r: "R1 の 110 より小さいので、ふだんはスタンバイ。R1 がトラッキングで 90 に下がると R2 のほうが大きくなる。",
          c: [{ id: "r2-preempt", l: "プリエンプト", ly: "L3", v: "standby 10 preempt", r: "R2 にも入れておかないと、R1 が 90 に下がっても R1 がアクティブのまま。トラッキングは相手のプリエンプトとの組で働く。" }],
        },
        { id: "r2-real", l: "実アドレス", tc: ["ccna"], ly: "L3", v4: "10.1.10.3", v6: "fe80::3", r: "R2 の LAN 側の住所。BIA は 00:00:5E:00:53:03。" },
        { id: "r2-ra6", l: "RA", tc: ["ccna"], ly: "L3", ip: 6, v: "送信元 fe80::5:73ff:fea0:a", r: "アクティブになった R2 が、同じ仮想リンクローカルから RA を出し始める。PC のゲートウェイは変わらない。" },
        { id: "r2-failover", l: "フェールオーバ", ly: "L3", r: "アクティブの R1 が壊れて、R2 が仕事を引き継ぐこと。" },
        { id: "r2-hot", l: "ホットスタンバイ", ly: "L3", r: "予備をいつも動かしておき、すぐ切り替える形。HSRP の名前（Hot Standby Router Protocol）もここから。" },
        { id: "r2-split", l: "スプリットブレイン", ly: "L3", rel: ["sw-flap"], r: "Hello が届かなくなると、2台とも自分がアクティブだと思い込む。VLAN の設定違いや ACL の消し忘れで起きる。" },
        { id: "r2-mhsrp", l: "HSRP による負荷分散", ly: "L3", r: "グループを2つ作り、別の VLAN では R2 をアクティブにすれば、スタンバイも働かせられる。" },
      ],
    },

    /* ---------------- 閉域網と東京のクラウド ---------------- */
    {
      id: "wan", l: "閉域網", full: "行政の閉域網（通信事業者の IP-VPN）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: "IP-VPN",
      r: "R1 と R2 は別々の回線で閉域網につながる。インターネットを通らずに東京のクラウドへ届く。",
      c: [
        { id: "wan-mpls", l: "MPLS", ly: "L3", r: "通信事業者の網の中はラベルで転送し、市役所ごとの経路を混ぜずに運ぶ。" },
        { id: "wan-ce", l: "CE", t: false, d: "Customer Edge。通信事業者の VPN で、利用者側に置いて事業者の PE（Provider Edge）のルーターとつながるルーター。", s: [RFC(4364, "BGP/MPLS IP VPN")], ly: "L3", v: "R1・R2", r: "利用者側の端のルーター。R1 と R2 がそれぞれ CE として、那覇の PE につながる。" },
        { id: "wan-bgp", l: "BGP", ly: "L3", v: "CE〜PE の経路交換", r: "R1 の回線が切れると、その回線の経路が消え、戻りの通信も R2 の回線に寄る。" },
        { id: "wan-ether", l: "広域Ethernet", ly: "L2", r: "IP-VPN の代わりに L2 のままつなぐ閉域網もある。そのときも庁舎の HSRP の考え方は同じ。" },
        { id: "wan-leased", l: "専用線", ly: "L2", r: "1対1で借りる回線。2本目を別の事業者や別ルートにすると、回線の冗長化がより確かになる。" },
        { id: "wan-redund", l: "回線の冗長化", ly: "L2", r: "上りの回線も2本に分ける。ゲートウェイを2台にしても、回線が1本なら回線が単一障害点になる。" },
      ],
    },
    {
      id: "cgw", l: "入口ルーター", full: "クラウドの入口ルーター（閉域網の終端）", zone: "cloud", col: 0, row: 1, icon: "cloud", t: false,
      d: "クラウドの仮想ネットワークと閉域網をつなぐルーター。閉域網から学んだ経路で、庁舎への戻りの通信を送り返す。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "行政システムの手前の出入口。庁舎の 10.1.10.0/24 へは、そのとき生きている回線の経路で返す。",
      c: [
        { id: "cgw-gc", l: "ガバメントクラウド", ly: "L7", r: "国が用意する、自治体の基幹業務システムを動かすクラウドの例。ここでは東京のリージョンにある。" },
        { id: "cgw-route", l: "ルーティングテーブル", tc: ["ccna"], ly: "L3", v4: "10.1.10.0/24 via 閉域網", v6: "2001:db8:10:10::/64 via 閉域網", r: "庁舎へ戻す経路。行きの道と同じ回線とは限らない。" },
        { id: "cgw-asym", l: "非対称ルーティング", ly: "L3", r: "行きは R2、戻りはまだ R1 の回線、という道のずれが起きうる。途中にステートフルなファイアウォールがあると問題になる。" },
        { id: "cgw-ttl", l: "TTL", tc: ["ccna"], ly: "L3", v: "61 → 60", r: "閉域網を越えて減った TTL を、さらに1減らして行政システムへ渡す。" },
      ],
    },
    {
      id: "app", l: "行政システム", full: "行政システム（住民記録のサーバー）", zone: "cloud", col: 1, row: 1, icon: "server-2", t: false,
      d: "住民記録などを扱う業務システムのサーバー。職員の PC からブラウザで使う。",
      s: [RFC(9293, "TCP")],
      r: "通信の相手。HSRP の切り替えには気づかず、TCP の接続をそのまま持ち続ける。",
      c: [
        { id: "app-iaas", l: "IaaS", ly: "L7", r: "クラウドの仮想マシンの上で動く。" },
        { id: "app-ip", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.200.1.10", v6: "2001:db8:200:1::10", r: "PC が送るパケットの宛先。途中でルーターが替わっても変わらない。" },
        { id: "app-tls", l: "TLS", ly: "TLS", r: "HTTPS の暗号化。TCP の接続が切れなければ、TLS もやり直さずに続く。" },
        { id: "app-tcp", l: "TCP", tc: ["ccna"], ly: "L4", v: "443 ← 50000", r: "届かなかった分は PC の再送で埋まるので、サーバー側から見ると少し間があいただけ。" },
      ],
    },
  ],

  links: [
    ["pc", "sw"], ["sw", "r1"], ["sw", "r2"], ["r1", "wan"], ["r2", "wan"], ["wan", "cgw"], ["cgw", "app"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "R1 と R2 の電源を入れ、LAN 側の VLAN 10 につなぐ。どちらも HSRP のグループ 10 に入り、Speak の状態で Hello を出し合って選出に参加する。", path: ["r1", "sw", "r2"], on: ["r1-hsrp", "r1-state", "r1-hello", "r1-dst", "sw-mcast", "sw-mcmac"] },
    { t: "Hello の優先度を比べ、110 の R1 がアクティブ、100 の R2 がスタンバイになる。2台はそれぞれ自分の実アドレス（10.1.10.2・10.1.10.3）を持ったまま、仮想 IP 10.1.10.1 を R1 が受け持つ。", path: ["r1", "sw", "r2"], on: ["r1-prio", "r2-prio", "r1-active", "r2-standby", "r1-real", "r2-real", "r1-vrouter"] },
    { ip: 4, t: "アクティブになった R1 が Gratuitous ARP を出し、以後の Hello も送信元 MAC を仮想 MAC にして3秒ごとに送る。スイッチは仮想 MAC が R1 のポートの先にいると覚える。", path: ["r1", "sw", "r2"], pk: [
      { seg: ["r1", "r2"], dmac: "01:00:5E:00:00:66", smac: "00:00:0C:9F:F0:0A", sip: "10.1.10.2", dip: "224.0.0.102", ttl: "1", sport: "1985", dport: "1985", "状態": "Active", "優先度": "110", "仮想IP": "10.1.10.1", note: "アクティブの Hello は送信元 MAC が仮想 MAC、送信元 IP は R1 の実アドレス。TTL 1 なので VLAN の外へは出ない。" },
    ], on: ["r1-garp", "r1-v2mac", "r1-msg", "r1-udp", "r1-ttl", "sw-learn"] },
    { ip: 6, t: "R1 が HSRP for IPv6 で仮想 MAC 0005.73A0.000A から仮想リンクローカル fe80::5:73ff:fea0:a を作り、アクティブの間だけその住所から RA を出す。", path: ["r1", "sw", "pc"], on: ["r1-hsrp6", "r1-v6mac", "r1-eui", "r1-vll", "r1-ra6"] },
    { ip: 4, t: "職員の PC を LAN につなぐ。DHCP で 10.1.10.21/24 と、デフォルトゲートウェイ 10.1.10.1（仮想 IP）をもらう。", path: ["pc", "sw", "r1"], on: ["pc-dhcp", "pc-addr", "pc-mask", "pc-gw", "pc-vip"] },
    { ip: 6, t: "職員の PC を LAN につなぐ。RA から SLAAC で 2001:db8:10:10::21 を作り、RA の送信元 fe80::5:73ff:fea0:a をデフォルトゲートウェイにする。", path: ["pc", "sw", "r1"], on: ["pc-ra", "pc-slaac", "pc-addr", "pc-gw", "pc-vip"] },
    { ip: 4, t: "PC が 10.1.10.1 の MAC を ARP で尋ねる。アクティブの R1 だけが答え、返すのは仮想 MAC 00:00:0C:9F:F0:0A。スタンバイの R2 は黙っている。", path: ["pc", "sw", "r1", "sw", "pc"], on: ["pc-arp", "pc-arpcache", "pc-vmac", "r1-active", "r2-standby"] },
    { ip: 6, t: "PC が fe80::5:73ff:fea0:a の MAC を近隣要請で尋ね、R1 が近隣広告で仮想 MAC 00:05:73:A0:00:0A を返す。", path: ["pc", "sw", "r1", "sw", "pc"], on: ["pc-nd", "pc-ns", "pc-ncache", "pc-vmac"] },
    { ip: 4, t: "職員がブラウザで行政システムを開く。TCP の SYN を仮想 MAC 宛てのフレームで送り、R1 が受けて東京へ転送する。", path: ["pc", "sw", "r1", "wan", "cgw", "app"], pk: [
      { seg: ["pc", "r1"], dmac: "00:00:0C:9F:F0:0A", smac: "00:00:5E:00:53:21", sip: "10.1.10.21", dip: "10.200.1.10", ttl: "64", sport: "50000", dport: "443", note: "宛先 MAC は R1 の実 MAC ではなく仮想 MAC。受け取るのはそのときのアクティブ。" },
      { seg: ["r1", "wan"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:12", sip: "10.1.10.21", dip: "10.200.1.10", ttl: "63", sport: "50000", dport: "443", note: "R1 が上りの回線用に MAC を付け替え、TTL を1減らす。" },
      { seg: ["wan", "cgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:33", sip: "10.1.10.21", dip: "10.200.1.10", ttl: "61", sport: "50000", dport: "443", note: "閉域網の中のルーターの数だけ TTL が減る。" },
      { seg: ["cgw", "app"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: "10.1.10.21", dip: "10.200.1.10", ttl: "60", sport: "50000", dport: "443" },
    ], on: ["pc-https", "pc-tcp", "pc-3way", "pc-pkt", "pc-frame", "pc-ip4hdr", "r1-route", "r1-rttl", "wan-ce"] },
    { ip: 6, t: "職員がブラウザで行政システムを開く。TCP の SYN を IPv6 の仮想 MAC 宛てのフレームで送り、R1 が受けて東京へ転送する。", path: ["pc", "sw", "r1", "wan", "cgw", "app"], pk: [
      { seg: ["pc", "r1"], dmac: "00:05:73:A0:00:0A", smac: "00:00:5E:00:53:21", sip: "2001:db8:10:10::21", dip: "2001:db8:200:1::10", ttl: "64", sport: "50000", dport: "443", note: "宛先 MAC は HSRP for IPv6 の仮想 MAC。" },
      { seg: ["r1", "wan"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:12", sip: "2001:db8:10:10::21", dip: "2001:db8:200:1::10", ttl: "63", sport: "50000", dport: "443", note: "MAC を付け替え、ホップリミットを1減らす。" },
      { seg: ["wan", "cgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:33", sip: "2001:db8:10:10::21", dip: "2001:db8:200:1::10", ttl: "61", sport: "50000", dport: "443", note: "閉域網の中のルーターの数だけ減る。" },
      { seg: ["cgw", "app"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: "2001:db8:10:10::21", dip: "2001:db8:200:1::10", ttl: "60", sport: "50000", dport: "443" },
    ], on: ["pc-https", "pc-tcp", "pc-3way", "pc-pkt", "pc-frame", "pc-ip6hdr", "r1-route", "r1-rttl", "wan-ce"] },
    { t: "行政システムが SYN/ACK を返し、入口ルーターは閉域網の経路で庁舎へ戻す。TCP の接続ができ、TLS の上で画面が表示される。", path: ["app", "cgw", "wan", "r1", "sw", "pc"], on: ["app-tcp", "app-tls", "cgw-route", "wan-bgp", "pc-3way"] },
    { t: "使っている間も R1 と R2 は3秒ごとに Hello を出し合う。R2 は R1 の Hello を受けるたびに Active タイマーを10秒から数え直す。", path: ["r1", "sw", "r2"], on: ["r1-hello", "r2-standby", "r2-activetimer", "r1-show"] },
    { t: "R1 の電源装置が壊れて止まる。スイッチの表では仮想 MAC はまだ R1 のポートの先なので、PC が送ったセグメントは R1 へ出て消える。PC は ACK が来ないので再送を始める。", path: ["pc", "sw", "r1"], on: ["sw-mactable", "sw-aging", "pc-retrans", "pc-rto", "pc-spof"] },
    { t: "R1 の Hello が10秒（Hold）届かず、R2 の Active タイマーが切れる。R2 はアクティブになり、仮想 IP 10.1.10.1 と仮想 MAC を引き継ぐ。", path: ["r2"], on: ["r2-activetimer", "r2-takeover", "r2-state", "r2-failover", "r2-hot"] },
    { ip: 4, t: "R2 が仮想 MAC を送信元にして Gratuitous ARP をブロードキャストする。スイッチは仮想 MAC の行を R2 のポートに書き換える。PC の ARP キャッシュは同じ値なので変わらない。", path: ["r2", "sw", "pc"], pk: [
      { seg: ["r2", "pc"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:0C:9F:F0:0A", "ARPの送信者IP": "10.1.10.1", "ARPの送信者MAC": "00:00:0C:9F:F0:0A", "ARPのターゲットIP": "10.1.10.1", note: "送信者とターゲットの IP が同じ、聞かれていない ARP。スイッチは送信元 MAC で仮想 MAC の場所を覚え直す。" },
    ], on: ["r2-garp", "sw-move", "sw-learn", "sw-flood", "sw-bdomain", "pc-arpcache"] },
    { ip: 6, t: "R2 が同じ仮想リンクローカル fe80::5:73ff:fea0:a から RA を出し、Hello も仮想 MAC 00:05:73:A0:00:0A から出し始める。スイッチはこれで仮想 MAC の場所を覚え直す。PC の近隣キャッシュは変わらない。", path: ["r2", "sw", "pc"], on: ["r2-ra6", "sw-move", "sw-learn", "pc-ncache"] },
    { ip: 4, t: "PC の再送が、今度はスイッチで R2 のポートへ出る。PC の出すフレームは1ビットも変わらず、変わるのは R2 から先の MAC だけ。", path: ["pc", "sw", "r2", "wan", "cgw", "app"], pk: [
      { seg: ["pc", "r2"], dmac: "00:00:0C:9F:F0:0A", smac: "00:00:5E:00:53:21", sip: "10.1.10.21", dip: "10.200.1.10", ttl: "64", sport: "50000", dport: "443", note: "切り替えの前と同じ宛先 MAC。受け取るルーターだけが R2 に替わった。" },
      { seg: ["r2", "wan"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:13", sip: "10.1.10.21", dip: "10.200.1.10", ttl: "63", sport: "50000", dport: "443", note: "R2 の上りの回線（172.16.2.0/30）を通る。MAC は R2 と那覇の PE の2つ目のポート。" },
      { seg: ["wan", "cgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:33", sip: "10.1.10.21", dip: "10.200.1.10", ttl: "61", sport: "50000", dport: "443" },
    ], on: ["pc-retrans", "pc-arpcache", "r2-standby", "wan-redund"] },
    { ip: 6, t: "PC の再送が R2 のポートへ出る。宛先 MAC は同じ IPv6 の仮想 MAC のまま、R2 から先だけが変わる。", path: ["pc", "sw", "r2", "wan", "cgw", "app"], pk: [
      { seg: ["pc", "r2"], dmac: "00:05:73:A0:00:0A", smac: "00:00:5E:00:53:21", sip: "2001:db8:10:10::21", dip: "2001:db8:200:1::10", ttl: "64", sport: "50000", dport: "443", note: "切り替えの前と同じ宛先 MAC。" },
      { seg: ["r2", "wan"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:13", sip: "2001:db8:10:10::21", dip: "2001:db8:200:1::10", ttl: "63", sport: "50000", dport: "443", note: "R2 の上りの回線を通る。" },
      { seg: ["wan", "cgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:33", sip: "2001:db8:10:10::21", dip: "2001:db8:200:1::10", ttl: "61", sport: "50000", dport: "443" },
    ], on: ["pc-retrans", "pc-ncache", "r2-standby", "wan-redund"] },
    { t: "閉域網では R1 の回線の経路が消え、戻りも R2 の回線を通る。TCP の接続は切れておらず、職員には画面が十数秒止まって見えただけ。", path: ["app", "cgw", "wan", "r2", "sw", "pc"], on: ["wan-bgp", "cgw-route", "cgw-asym", "app-tcp", "app-tls", "pc-https"] },
    { t: "R1 を直して電源を入れる。プリエンプトがあるので、上りの経路ができるのを60秒待ってから Coup を出す。R2 は Resign を返してスタンバイに下がり、R1 がアクティブに戻って Gratuitous ARP を出す。", path: ["r1", "sw", "r2", "sw", "r1"], on: ["r1-preempt", "r1-pdelay", "r1-coup", "r1-failback", "r1-garp"] },
    { t: "後日、R1 の上りの回線だけが切れる。LAN 側は生きているが、トラッキングが R1 の優先度を 110 − 20 = 90 に下げる。プリエンプトのある R2（100）が Coup を出してアクティブになり、PC の通信は R2 回りに移る。", path: ["r1", "sw", "r2", "sw", "r1"], pk: [
      { seg: ["r1", "r2"], smac: ["00:00:0C:9F:F0:0A", "00:05:73:A0:00:0A"], sip: ["10.1.10.2", "fe80::2"], sport: ["1985", "2029"], dport: ["1985", "2029"], "種類": "Hello", "状態": "Active", "優先度": "90（110 − 20）", note: "上りが落ちて、R1 の Hello の優先度が 90 に下がる。" },
      { seg: ["r2", "r1"], smac: "00:00:5E:00:53:03", sip: ["10.1.10.3", "fe80::3"], sport: ["1985", "2029"], dport: ["1985", "2029"], "種類": "Coup", "状態": "Speak → Active", "優先度": "100", note: "R2 は自分のほうが大きいと分かり、Coup でアクティブを奪う。R1 は Resign で降りる。" },
    ], on: ["r1-track", "r1-trackobj", "r1-decr", "r1-wanif", "r2-preempt", "r1-coup"] },
    { t: "振り返り。標準の VRRP ならほかのメーカーとも組め、GLBP なら R1 と R2 の両方で転送を分けられる。HSRP のままでも、VLAN ごとにアクティブを分ければ R2 を遊ばせずに済む。", path: ["r1", "sw", "r2"], on: ["r1-fhrp", "r1-vrrp", "r1-glbp", "r2-mhsrp"] },
  ],

  faults: [
    {
      id: "no-track", l: "上りの回線が切れたのに、トラッキングがなく R1 がアクティブのまま",
      after: 11,
      at: "r1",
      steps: [
        { t: "R1 の上りの回線が切れる。LAN 側は生きているので R1 は Hello を出し続け、standby track がないので優先度も 110 のまま。R2 はスタンバイのまま待っている。", path: ["r1", "sw", "r2"], on: ["r1-wanif", "r1-prio", "r1-hello", "r2-standby"] },
        { t: "PC は仮想 MAC 宛てに送り続け、スイッチは R1 のポートへ出す。R1 は東京への経路が消えているので、パケットを捨てて ICMP の到達不能を返す。", path: ["pc", "sw", "r1"], on: ["pc-vmac", "r1-route", "wan-bgp"] },
        { t: "R2 と R2 の回線は生きているのに使われない。ブラウザは「このサイトにアクセスできません」と出す。", path: ["pc"], on: ["pc-https", "pc-retrans"] },
      ],
      check: "R1 で show standby brief を見て、Active・優先度 110・トラッキングなしなら原因はこれ。PC からの traceroute 10.200.1.10 が R1 の先で止まる。R1 に standby 10 track（下げ幅 20）を、R2 に standby 10 preempt を入れる。",
    },
    {
      id: "gw-real", l: "PC のゲートウェイを仮想 IP ではなく R1 の実アドレスにしていた",
      after: 2,
      at: "pc",
      steps: [
        { t: "この PC だけ、ゲートウェイを手で R1 の実アドレス 10.1.10.2（IPv6 は fe80::2）と書いていた。ふだんは R1 の実 MAC 宛てに送り、問題なく使える。", path: ["pc", "sw", "r1", "wan", "cgw", "app"], on: ["pc-gw", "r1-real", "r1-bia"] },
        { t: "R1 が壊れる。R2 はアクティブになって仮想 IP と仮想 MAC を引き継ぐが、10.1.10.2 は引き継がない。", path: ["r2"], on: ["r2-takeover", "r2-state", "pc-spof"] },
        { t: "PC は 10.1.10.2（fe80::2）の MAC を何度も尋ねるが、答える機器がない。ブラウザは接続できず、ほかの職員の PC だけがふつうに使えている。", path: ["pc", "sw", "r2"], on: ["pc-arp", "pc-nd", "pc-https"] },
      ],
      check: "ipconfig /all でデフォルトゲートウェイが 10.1.10.1（IPv6 は fe80::5:73ff:fea0:a）になっているかを見る。ping 10.1.10.1 は通るのに 10.1.10.2 が通らないなら、ゲートウェイを仮想 IP に直す（DHCP にする）。",
    },
    {
      id: "portsec-vmac", l: "スイッチのポートセキュリティが、R2 の出した仮想 MAC を違反とみなす",
      after: 14,
      at: "sw",
      steps: [
        { t: "アクティブになった R2 が、仮想 MAC を送信元にして Gratuitous ARP と Hello を出す。R2 のポートはポートセキュリティで R2 の実 MAC 1個だけに絞ってあり、2つ目の MAC で違反になる。", path: ["r2", "sw"], on: ["r2-garp", "sw-portsec", "sw-fhrpsec"] },
        { t: "スイッチは R2 のポートを err-disabled にして止める。表の仮想 MAC の行は壊れた R1 のポートのままで、エージングで消えても未知ユニキャストとして出すだけ。PC の再送は受け取る相手がいない。", path: ["pc", "sw"], on: ["sw-errdis", "sw-unknown", "sw-flood", "pc-retrans"] },
        { t: "ゲートウェイが2台あるのに両方使えない。ブラウザは「接続がタイムアウトしました」と出す。", path: ["pc"], on: ["pc-https", "pc-spof"] },
      ],
      check: "スイッチで show interfaces status err-disabled と show port-security interface Gi1/0/23 を見て、psecure-violation か確かめる。ルーターのポートには最大数を仮想 MAC の分も足すか、ポートセキュリティを入れず、shutdown → no shutdown で戻す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。PC が送るときは仮想 MAC 00:00:0C:9F:F0:0A（IPv6 は 00:05:73:A0:00:0A）。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。アクティブのルーターの Hello と Gratuitous ARP では仮想 MAC。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケットや ARP。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。HSRP の Hello は 1 で送る。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17（HSRP は UDP の上）、VRRP は 112。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "PC の 10.1.10.21。HSRP の Hello ではルーターの実アドレス。"], ["宛先IPアドレス", 32, "行政システムの 10.200.1.10。HSRP v2 の Hello は 224.0.0.102。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6（RA・NS・NA）は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "PC の 2001:db8:10:10::21。RA では仮想リンクローカル fe80::5:73ff:fea0:a。"], ["宛先IPアドレス", 128, "行政システムの 2001:db8:200:1::10。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "HSRP は 1985（HSRP for IPv6 は 2029）。"], ["宛先ポート", 16, "同じく 1985（IPv6 は 2029）。GLBP は 3222。"],
        ["長さ", 16, "UDP ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    hsrp: {
      title: "HSRP のメッセージ（v1、RFC 2281 の形）", src: [RFC(2281, "Cisco HSRP"), HSRPNX],
      fields: [
        ["バージョン", 8, "0（v1）。v2 は同じ中身を TLV（種類・長さ・値）の形で運び、グループ番号が 0〜4095 に広がる。"],
        ["Op Code", 8, "0＝Hello、1＝Coup（アクティブになりたい）、2＝Resign（アクティブをやめる）。"],
        ["状態", 8, "0 Initial・1 Learn・2 Listen・4 Speak・8 Standby・16 Active。"],
        ["Hellotime", 8, "Hello の間隔（秒）。既定 3。"],
        ["Holdtime", 8, "この間 Hello が来なければ落ちたとみなす時間（秒）。既定 10。"],
        ["優先度", 8, "0〜255、既定 100。大きいほうがアクティブ。R1 は 110（上りが落ちると 90）。"],
        ["グループ", 8, "HSRP のグループ番号。ここでは 10。"],
        ["予約", 8, "使わない。"],
        ["認証データ", 64, "平文のパスワード（既定は \"cisco\"）。MD5 認証ではこの代わりに鍵つきのハッシュを付ける。"],
        ["仮想IPアドレス", 32, "10.1.10.1。"],
      ],
    },
    arp: {
      title: "ARP のメッセージ（Gratuitous ARP の例）", src: [RFC(826, "ARP"), FHRPCMD],
      fields: [
        ["ハードウェアタイプ", 16, "1（Ethernet）。"], ["プロトコルタイプ", 16, "0x0800（IPv4）。"],
        ["ハードウェアアドレス長", 8, "6（MAC は6バイト）。"], ["プロトコルアドレス長", 8, "4（IPv4 は4バイト）。"],
        ["オペレーション", 16, "1＝要求、2＝応答。"],
        ["送信者MACアドレス", 48, "仮想 MAC 00:00:0C:9F:F0:0A。"], ["送信者IPアドレス", 32, "仮想 IP 10.1.10.1。"],
        ["ターゲットMACアドレス", 48, "Gratuitous ARP では意味を持たない。"], ["ターゲットIPアドレス", 32, "送信者と同じ 10.1.10.1。聞かれていない、知らせるための ARP の印。"],
      ],
    },
  },
};
