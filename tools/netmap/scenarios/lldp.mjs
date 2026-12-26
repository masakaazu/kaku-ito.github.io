/*
  シナリオ：名護の病院で、新しい IP 電話をつなぐと、LLDP と CDP で隣のスイッチを見つけ、音声用の VLAN と PoE の電力を受け取って通話する

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は L2 の「隣の機器の発見」と給電：PoE（検出・クラス・電力予算・LLDP での電力の交渉）、LLDP と LLDP-MED（TLV・ネットワークポリシー・位置情報）、
  CDP（Cisco どうしの隣・show cdp neighbors detail・外向きのポートで止める）、音声 VLAN（switchport voice vlan・電話の中のスイッチ・CoS 5）。
  SIP の登録と RTP は voip.mjs がくわしいので、ここでは要点だけ。
  例の値は説明用に予約されたもの（RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx・RFC 2606 に準じた example.jp）と私設アドレスを使う。
  宛先 MAC の 01:80:C2:00:00:0E（LLDP）・01:00:0C:CC:CC:CC（CDP）、TIA の OUI 00-12-BB は規格で決まった値なので、そのまま書く。

  この例の値
    データ VLAN 10   10.20.10.0/24・2001:db8:20:10::/64     PC 10.20.10.31
    音声 VLAN 110    10.20.110.0/24・2001:db8:20:110::/64   ゲートウェイ（コアスイッチの SVI）.1・fe80::1、電話 10.20.110.21・2001:db8:20:110::21
    管理 VLAN 99     10.20.99.0/24                          コアスイッチ .1、アクセススイッチ .11（2001:db8:20:99::11）
    コア〜WAN ルーター 10.20.0.0/30（.1 コア・.2 WAN ルーター）、閉域網（IP-VPN）の先の那覇のデータセンター 10.30.0.0/16・2001:db8:30::/48
    SIP サーバー 10.30.50.10・2001:db8:30:50::10（sip.hospital.example.jp）
    MAC：電話 00:00:5E:00:53:21・PC :31・アクセススイッチの Gi1/0/5 :15・Gi1/0/48 :1A・コアの Gi1/0/1 :1B・コアの VLAN 110 の SVI :01・コアの WAN 向け :02
         WAN ルーターの LAN 側 :03・WAN 側 :04・データセンターのルーターの WAN 側 :40・LAN 側 :41・SIP サーバー :50
    つなぎ方：電話はアクセススイッチ nago-3f-asw1 の Gi1/0/5、PC は電話の PC ポート、アクセススイッチの Gi1/0/48 がコアスイッチ nago-core1 の Gi1/0/1（トランク）
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const AB = { label: "IEEE SA「IEEE 802.1AB-2016（Station and Media Access Control Connectivity Discovery）」", href: "https://standards.ieee.org/ieee/802.1AB/6047/" };
const AF = { label: "IEEE 802.3af DTE Power via MDI Task Force（IEEE Std 802.3af-2003）", href: "https://www.ieee802.org/3/af/index.html" };
const AT = { label: "IEEE 802.3at DTE Power Enhancements Task Force（IEEE Std 802.3at-2009）", href: "https://www.ieee802.org/3/at/index.html" };
const BT = { label: "IEEE P802.3bt DTE Power via MDI over 4-Pair Task Force（IEEE Std 802.3bt-2018）", href: "https://www.ieee802.org/3/bt/" };
const MED = { label: "TIA「TIA-1057 Link Layer Discovery Protocol for Media Endpoint Devices」（2006年4月）", href: "https://standards.globalspec.com/std/1394311/tia-1057" };
const IEEE1Q = { label: "IEEE 802.1 作業部会「802.1Q - Bridges and Bridged Networks」", href: "https://www.ieee802.org/1/pages/802.1Q.html" };
const C_LLDP = { label: "Cisco「Configuring LLDP, LLDP-MED, and Wired Location Service」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/int_hw/b_179_int_and_hw_9300_cg/configuring_lldp__lldp_med__and_wired_location_service.html" };
const C_CDP = { label: "Cisco「Configuring Cisco Discovery Protocol」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/nmgmt/b_179_nmgmt_9300_cg/configuring_the_cisco_discovery_protocol.html" };
const C_POE = { label: "Cisco「Configuring PoE」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/int_hw/b_179_int_and_hw_9300_cg/configuring_poe.html" };
const C_VV = { label: "Cisco「Configuring Voice VLANs」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/vlan/b_179_vlan_9300_cg/configuring_voice_vlans.html" };
const C_HARD = { label: "Cisco「Cisco Guide to Harden Cisco IOS Devices」（CDP・LLDP を信頼できないポートで止める）", href: "https://www.cisco.com/c/en/us/support/docs/ip/access-lists/13608-21.html" };
const WS_CDP = { label: "Wireshark Wiki「CDP」（LLC/SNAP・OUI 0x00000C・PID 0x2000）", href: "https://wiki.wireshark.org/CDP" };

export default {
  id: "lldp",
  order: 78,
  title: "名護の病院で、新しい IP 電話をつなぐと、LLDP と CDP で隣のスイッチを見つけ、音声用の VLAN と PoE の電力を受け取って通話する",
  lead: "病棟3階のナースステーションで、新しい IP 電話を壁の LAN の口につなぐ。スイッチが PoE で電気を送り、電話とスイッチが LLDP-MED で名前・能力・電力・音声 VLAN を知らせ合う。スイッチどうしは CDP で隣を知る。電話は音声 VLAN 110 で住所をもらい、那覇のデータセンターの SIP サーバーに登録して通話する。電話の中の小さなスイッチで PC もつなぎ、外向きのポートでは CDP を止める。",
  /* 区間。病院は名護、SIP サーバーは那覇のデータセンター */
  zones: [
    { id: "ward", label: "病棟3階のナースステーション（アクセス層）", place: "nago", line: 0 },
    { id: "core", label: "病院の配線室とサーバー室", place: "nago", line: 1 },
    { id: "dc", label: "那覇のデータセンター（SIP サーバー）", place: "naha", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（病院は名護市大中のあたり、SIP サーバーは那覇）。
     病院とデータセンターは通信事業者の閉域網（IP-VPN）で結ぶ。道は本島の西側を南へ下る線で描く */
  geo: {
    places: [
      { id: "nago", label: "沖縄・名護", sub: "病院（名護市大中のあたり）", lon: 127.986, lat: 26.593, lab: "left", dx: 12, dy: -6 },
      { id: "naha", label: "沖縄・那覇", sub: "データセンター", lon: 127.68, lat: 26.21, lab: "right", dx: -16, dy: 4 },
    ],
    routes: [
      { from: "nago", to: "naha", pts: [[127.97, 26.58], [127.90, 26.49], [127.80, 26.38], [127.74, 26.29], [127.69, 26.22]] },
    ],
    sources: [
      { label: "厚生労働省「出産なび」施設情報（沖縄県立北部病院、名護市大中2-12-3。場所の例として名護市大中のあたりを使う）", href: "https://birth-navi.mhlw.go.jp/facilities/10292" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    AB, MED, AF, AT, BT, IEEE1Q, C_LLDP, C_CDP, C_POE, C_VV, C_HARD, WS_CDP,
    RFC(2131, "DHCP"), RFC(3361, "DHCP の SIP サーバーオプション"), RFC(3319, "DHCPv6 の SIP サーバーオプション"), RFC(8415, "DHCPv6"),
    RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(826, "ARP"), RFC(3261, "SIP"), RFC(3550, "RTP"), RFC(2474, "DS フィールド"), RFC(3246, "EF PHB"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(768, "UDP"),
  ],
  devices: [
    /* ---------------- 病棟（アクセス層） ---------------- */
    {
      id: "pc", l: "PC", full: "電子カルテの PC（ナースステーション）", zone: "ward", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "看護師が電子カルテを使うパソコン。OS が DHCP・SLAAC などのクライアントになる。",
      s: [RFC(2131, "DHCP"), RFC(4862, "SLAAC")],
      r: "壁の口が足りないので、電話の後ろの PC ポートにつなぐ。電話の中のスイッチを通って、データ VLAN 10 に入る。",
      c: [
        { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れるデータの単位。宛先 MAC・送信元 MAC・タイプのあとに IP パケットが入る。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "PC はタグを付けない。タグなしのフレームは、スイッチのポートのアクセス VLAN（データ VLAN 10）に入る。", rel: ["asw-data", "ph-untag"], c: [{ id: "hdr-eth", hdr: "eth" }] },
        { id: "pc-mac", l: "MAC アドレス", ly: "L2", v: "00:00:5E:00:53:31", r: "スイッチは同じポートの先に電話と PC の2つの MAC アドレスを学ぶ。電話は VLAN 110、PC は VLAN 10 の表に入る。", rel: ["asw-vlantbl"] },
        { id: "pc-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, v: "10.20.10.31/24", r: "データ VLAN 10 の中で DHCP を使い、電子カルテ用の住所をもらう。音声 VLAN とは別のネットワークになる。" },
        { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:20:10::/64 から作る", r: "データ VLAN 10 の RA のプレフィックスで、自分のアドレスを作る。" },
        { id: "pc-nopd", l: "給電なし", t: false, ly: "L2", d: "PoE の検出の抵抗を持たない機器（ふつうの PC など）には、スイッチは電気を送らない。", s: [AF], r: "PC は電話のつなぎ口から電気をもらわない。電話の中のスイッチがデータだけを通す。", rel: ["asw-detect"] },
      ],
    },
    {
      id: "phone", l: "IP電話", full: "IP 電話（SIP の電話機・拡張モジュール付き）", zone: "ward", col: 1, row: 1, icon: "device-landline-phone", t: "IP 電話", tc: ["ccna"],
      r: "このシナリオの主役。LAN ケーブル1本で電気と通信をもらい、LLDP-MED で音声 VLAN を教わって、SIP サーバーに内線として登録する。",
      c: [
        {
          id: "ph-pd", l: "PD", ly: "L2", tc: ["ccna"],
          r: "電話は電気を受ける側（PD）。コンセントにつながなくても、スイッチから LAN ケーブルで電気が来る。",
          rel: ["asw-pse"],
          c: [
            {
              id: "ph-class", l: "電力クラス", ly: "L2", v: "クラス 4（30 W まで）",
              r: "拡張モジュールとカラー画面を使うので、クラス 4 を名乗る。スイッチはこれを見て最初の割り当てを決める。",
              rel: ["asw-class"],
              c: [
                { id: "ph-sig", l: "検出の抵抗", t: false, ly: "L2", v: "約 25 kΩ", d: "PoE の PD が受け口に持つ、決まった大きさの抵抗（シグネチャ）。PSE は低い電圧をかけてこの抵抗を見つけてから給電する。", s: [AF], r: "スイッチはこの抵抗を見つけて、つながったのが電気を受けられる機器だと知る。" },
              ],
            },
            { id: "ph-std", l: "PoE の規格", ly: "L2", v: "IEEE 802.3at（PoE+）", r: "802.3af は1ポート 15.4 W、802.3at は 30 W、802.3bt は 60・90 W。この電話は 802.3at の範囲で動く。" },
          ],
        },
        {
          id: "ph-lldp", l: "LLDP", ly: "L2",
          r: "電話は起動するとすぐ LLDP で「自分は誰で、何ができるか」を隣のスイッチに知らせる。返事は求めない一方通行の知らせ。",
          rel: ["asw-lldp"],
          c: [
            {
              id: "ph-lldpdu", l: "LLDPDU", ly: "L2",
              r: "TLV を並べた LLDP の中身。先頭は必ず Chassis ID・Port ID・Time To Live の3つ。",
              c: [
                { id: "ph-chassis", l: "Chassis ID", ly: "L2", v: "MAC 00:00:5E:00:53:21", r: "電話そのものを表す ID。電話は自分の MAC アドレスを入れる。" },
                { id: "ph-portid", l: "Port ID", t: false, ly: "L2", v: "MAC 00:00:5E:00:53:21", d: "LLDPDU の2番目の必須の TLV（型2）。送った機器のどのポートから出したかを表す ID（ポート名や MAC アドレス）。", s: [AB], r: "スイッチの show lldp neighbors の Port ID の列に出る。" },
                { id: "ph-ttltlv", l: "Time To Live TLV", ly: "L2", v: "120秒", r: "この情報を持ってよい秒数。電話を抜くと、スイッチの一覧からは最大 120 秒で消える。" },
                { id: "ph-sysname", l: "System Name", ly: "L2", v: "phone-3w-21", r: "電話の名前。スイッチの Device ID の列に出るので、どの席の電話か分かる。" },
                { id: "ph-mgmt", l: "管理アドレス", t: false, ly: "L2", v4: "10.20.110.21", v6: "2001:db8:20:110::21", d: "LLDP の Management Address TLV（型8）。その機器を管理するときに使う IP アドレスなどを知らせる。", s: [AB], r: "住所が決まったあとの LLDPDU に入る。管理者はスイッチから電話の IP アドレスを調べられる。" },
                { id: "ph-cap", l: "システムの機能", t: false, ly: "L2", v: "B（ブリッジ）・T（電話）", d: "LLDP の System Capabilities TLV（型7）。ルーター・ブリッジ・電話・無線 AP など、その機器が持つ機能を印で知らせる。", s: [AB], r: "電話の中にスイッチがあるのでブリッジの印も付く。show lldp neighbors の Capability の列に B,T と出る。" },
                { id: "hdr-lldp", hdr: "lldp" },
              ],
            },
            { id: "ph-nb", l: "nearest bridge のアドレス", ly: "L2", v: "01:80:C2:00:00:0E", r: "LLDP の宛先 MAC。スイッチはこの宛先を先へ中継しないので、知らせは1本のケーブルの両端だけで届く。" },
            {
              id: "ph-tlv", l: "TLV", ly: "L2",
              r: "「種類・長さ・値」の組。新しい情報は TLV を足すだけで運べるので、LLDP-MED もこの形で載る。",
              c: [{ id: "ph-tlvtl", l: "TLVの型と長さ", ly: "L2", v: "上位7ビット＝型・下位9ビット＝長さ", r: "TLV の頭の2バイト。型 127 なら組織固有、型 0 なら LLDPDU の終わり。" }],
            },
          ],
        },
        {
          id: "ph-med", l: "LLDP-MED", ly: "L2",
          r: "電話向けの LLDP の拡張（ANSI/TIA-1057）。電話から MED の TLV を送ると、スイッチも MED で音声 VLAN や位置を返してくれる。",
          rel: ["asw-med"],
          c: [
            { id: "ph-medcap", l: "MED の機能とクラス", t: false, ly: "L2", v: "Class III（通話する端末）", d: "LLDP-MED の Capabilities TLV。どの MED の TLV を扱えるかと、端末の種類（Class I 一般・Class II メディア・Class III 電話などの通話端末）を知らせる。", s: [MED], r: "電話は「自分は Class III の通話端末」と名乗る。これが届いたので、スイッチは MED の TLV を返し始める。" },
            { id: "ph-medpwr", l: "拡張電力の TLV", t: false, ly: "L2", v: "求める電力 20.0 W・優先度 高", d: "LLDP-MED の Extended Power-via-MDI TLV。PD が要る電力（0.1 W 単位）と優先度を知らせ、スイッチは割り当てた値を返す。", s: [MED, C_LLDP], r: "クラス 4 で最初にもらえるのは 15.4 W。拡張モジュールの分を足して 20.0 W を求める。", rel: ["asw-pwrneg"] },
            { id: "ph-inv", l: "在庫の TLV", t: false, ly: "L2", v: "メーカー・型番・ソフトの版・シリアル番号", d: "LLDP-MED の Inventory Management TLV の組。端末の製造元・型番・ハードとソフトの版・シリアル番号を知らせる。", s: [MED], r: "情報システム課は、スイッチから院内の電話の型番と版を集めて台帳にできる。" },
            { id: "ph-orgtlv", l: "組織固有TLV", ly: "L2", v: "型 127・OUI 00-12-BB（TIA）", r: "LLDP-MED の TLV はみな型 127 の組織固有 TLV に入り、TIA の OUI とサブタイプで見分ける。" },
          ],
        },
        {
          id: "ph-sw", l: "電話の中のスイッチ", t: false, ly: "L2",
          d: "IP 電話の中にある小さな L2 スイッチ。壁への口・PC への口・電話そのものの3つをつなぎ、1本のケーブルで電話と PC の両方を使えるようにする。",
          s: [C_VV],
          r: "音声はタグ付きで音声 VLAN 110 へ、PC のデータはタグなしのまま通して、スイッチのポートでデータ VLAN 10 に入れる。",
          c: [
            { id: "ph-pcport", l: "PC ポート", t: false, ly: "L2", d: "IP 電話の背面にある、PC をつなぐための LAN の口。電話の中のスイッチを通って壁の口へつながる。", s: [C_VV], r: "PC のフレームは電話の中のスイッチで中継される。PC には電気を送らない。" },
            {
              id: "ph-tag", l: "802.1Q タグ", ly: "L2", v: "VID 110・PCP 5",
              r: "電話は自分の音声のフレームに、教わった VLAN 110 と優先度 5 のタグを付ける。",
              rel: ["asw-netpol"],
              c: [
                { id: "ph-cos", l: "CoS", tc: ["ccna"], ly: "L2", v: "5", r: "L2 の優先度。スイッチは CoS 5 のフレームを音声用の優先キューに入れる。" },
                { id: "ph-pcp", l: "PCP", ly: "L2", v: "3ビット", r: "タグの中で CoS の値を入れる3ビットの欄。" },
                { id: "hdr-dot1q", hdr: "dot1q" },
              ],
            },
            { id: "ph-untag", l: "タグなしフレーム", t: false, ly: "L2", d: "802.1Q のタグを持たない、ふつうの Ethernet のフレーム。スイッチのアクセスポートでは、そのポートのアクセス VLAN に入る。", s: [IEEE1Q], r: "PC のフレームはタグなしのまま通す。PC が自分で付けた優先度は信頼せず、CoS 0 に直す（Cisco の既定）。" },
          ],
        },
        {
          id: "ph-ip", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前や SIP サーバーの場所。",
          s: [RFC(2131, "DHCP"), RFC(4862, "SLAAC")],
          r: "音声 VLAN 110 に入ってから住所をもらう。音声とデータでネットワークが分かれる。",
          c: [
            { id: "ph-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "VLAN 110 のタグを付けた DHCPDISCOVER で住所を探す。答えには SIP サーバーの場所（オプション 120）も入る。", rel: ["dsw-dhcpd"] },
            {
              id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "VLAN 110 の RA のプレフィックス 2001:db8:20:110::/64 で自分のアドレスを作る。", rel: ["dsw-ra"],
              c: [{ id: "ph-dad", l: "重複アドレス検出（DAD）", t: false, ly: "L3", d: "作った IPv6 アドレスを使い始める前に、同じアドレスの端末がいないかを近隣要請で確かめる手順。", s: [RFC(4862, "SLAAC")], r: "作ったアドレスが音声 VLAN の中で重なっていないか確かめる。" }],
            },
            { id: "ph-arp", l: "ARP", ly: "L2", ip: 4, v: "10.20.110.1 → 00:00:5E:00:53:01", r: "ゲートウェイ（コアスイッチの SVI）の MAC アドレスを調べる。ARP もタグ付きで VLAN 110 の中だけに広がる。" },
            { id: "ph-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では近隣要請と近隣広告で、ゲートウェイの MAC アドレスを調べる。" },
            {
              id: "ph-addr", l: "IP アドレス", ly: "L3", v4: "10.20.110.21/24", v6: "2001:db8:20:110::21/64",
              r: "電話の住所。SIP の登録の送信元になり、LLDP の管理アドレスにも入る。",
              c: [
                { id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:20:110::21", r: "閉域網の先の SIP サーバーまで届くアドレス。SLAAC で作る。" },
                { id: "ph-lla", l: "リンクローカルアドレス", ly: "L3", ip: 6, v: "fe80::5efe:21（例）", r: "VLAN 110 の中だけで使うアドレス。RS・近隣探索・DHCPv6 の問い合わせはこれで送る。" },
              ],
            },
          ],
        },
        {
          id: "ph-sip", l: "SIP", ly: "L7",
          r: "住所が決まったら、那覇の SIP サーバーに「内線 3021 はここにいる」と登録する。通話の呼び出しもここから。",
          rel: ["sip-reg"],
          c: [
            { id: "ph-register", l: "REGISTER", t: false, ly: "L7", v: "To: <sip:3021@hospital.example.jp>", d: "SIP の要求の1つ。端末が今どのアドレスにいるかをレジストラに登録し、着信を届けてもらえるようにする。", s: [RFC(3261, "SIP")], r: "電話が起動するたびに送り、期限が来る前にも送り直す。" },
            { id: "ph-sipport", l: "SIPのポート", t: false, ly: "L4", v: "UDP 5060", d: "SIP のサーバーが待ち受ける既定のポート番号。TLS で守るときは 5061 番を使う。", s: [RFC(3261, "SIP")], r: "院内の閉域網なので、この例では UDP 5060 番で送る。" },
            { id: "ph-dscp", l: "DSCP", ly: "L3", tc: ["ccna"], v: "音声 EF（46）・呼の制御 CS3（24）", r: "L3 の優先度の印。VLAN のタグはルーターで外れるので、ネットワークの先まで残るのはこちら。", c: [{ id: "ph-ipprec", l: "IP precedence", ly: "L3", v: "音声 5・呼の制御 3", r: "DSCP の上3ビットにあたる古い優先度。EF（46）の上3ビットは 5、CS3 は 3 で、CoS の値とそろう。" }] },
            { id: "ph-rtp", l: "RTP", ly: "L4", v: "UDP 16384〜（例）", r: "通話の声そのものを運ぶ。20ミリ秒ごとに小さなパケットを送るので、遅れと揺らぎを嫌う。" },
            { id: "ph-udphdr", l: "UDP ヘッダー", ly: "L4", r: "SIP も RTP も UDP で運ぶ。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            { id: "ph-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く欄。送信元と宛先の IP アドレス・TTL・優先度（DSCP）などが入る。", s: [RFC(791, "IPv4")], r: "送信元 10.20.110.21、宛先 10.30.50.10。閉域網なので NAPT はなく、途中で変わるのは TTL だけ。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "ph-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの欄。送信元と宛先の IP アドレス・ホップリミット・トラフィッククラスなどが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:20:110::21、宛先 2001:db8:30:50::10。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "asw", l: "アクセススイッチ", full: "PoE のアクセススイッチ（nago-3f-asw1・Catalyst）", zone: "ward", col: 2, row: 1, icon: "network", t: "L2 スイッチ",
      r: "病棟の壁の口につながるスイッチ。電話に電気を送り、LLDP-MED で音声 VLAN を教え、上のコアスイッチとは CDP で知らせ合う。",
      c: [
        {
          id: "asw-poe", l: "PoE", ly: "L2", tc: ["ccna"],
          r: "LAN ケーブルの銅線で電話に直流の電気を送る。ポートの既定は power inline auto（自動で見つけて給電）。",
          c: [
            {
              id: "asw-pse", l: "PSE", ly: "L2",
              r: "このスイッチが電気を送る側。つながった相手を確かめてから給電し、電力予算を管理する。",
              c: [
                { id: "asw-detect", l: "検出と分類", t: false, ly: "L2", d: "PSE が低い電圧で PD の抵抗を見つけ（検出）、続けて PD が要る電力のクラスを読み取る（分類）手順。両方が済んでから給電する。", s: [AF, AT], r: "電話の 25 kΩ の抵抗を見つけ、クラス 4 と読み取る。PC には抵抗がないので電気を送らない。" },
                { id: "asw-class", l: "電力クラス", ly: "L2", v: "クラス 0・3・4 → まず 15.4 W", r: "Catalyst はクラス 0・3・4 の PD にまず 15.4 W を割り当て、CDP か LLDP で求められれば 30 W まで増やす。" },
              ],
            },
            {
              id: "asw-budget", l: "電力予算", ly: "L2", v: "例：PoE に使える 370 W・残り 120 W",
              r: "スイッチは予算に空きがあるときだけ給電する。病棟のカメラや無線 AP もこのスイッチから電気をもらう。",
              c: [{ id: "asw-shpwr", l: "show power inline", t: false, ly: "L2", v: "Gi1/0/5 on・Class 4・20.0 W", d: "Catalyst で、ポートごとの PoE の状態（on・off・power-deny など）・クラス・割り当てた電力と、スイッチ全体の残りを表示するコマンド。", s: [C_POE], r: "電話のポートが on で、割り当てが 20.0 W に増えたことを確かめる。" }],
            },
            { id: "asw-upoe", l: "UPOE", ly: "L2", r: "4対の線を全部使う Cisco の拡張（60 W）。電話には要らないが、同じスイッチで大型の無線 AP に給電できる。" },
            { id: "asw-ups", l: "UPS", ly: "L2", r: "停電でもスイッチが動けば電話も使える。病院ではナースコールや内線を止めないため、配線室のスイッチを UPS につなぐ。" },
          ],
        },
        {
          id: "asw-lldp", l: "LLDP", ly: "L2",
          r: "電話は Cisco 以外のメーカーなので、標準の LLDP で隣を知る。Catalyst では初期状態で止まっているので、自分で有効にする。",
          c: [
            { id: "asw-lldprun", l: "lldp run", ly: "L2", r: "スイッチ全体で LLDP を動かす設定。これを入れ忘れると、電話の LLDP は捨てられ、音声 VLAN も伝わらない。" },
            { id: "asw-ltimer", l: "LLDP の送る間隔", t: false, ly: "L2", v: "30秒（lldp timer）", d: "LLDPDU を送る間隔。Catalyst の初期値は 30 秒。ほかに初期化の遅延 2 秒（lldp reinit）がある。", s: [C_LLDP], r: "スイッチは 30 秒ごとに自分の名前とポートを電話に知らせる。" },
            { id: "asw-hold", l: "ホールドタイム", ly: "L2", v: "LLDP 120秒・CDP 180秒", r: "知らせが途絶えても、この時間は隣の一覧に残す。電話を抜いても少しの間は表に出る。" },
            { id: "asw-shlldp", l: "show lldp neighbors", ly: "L2", v: "phone-3w-21  Gi1/0/5  120  B,T", r: "電話がどのポートにつながったかを確かめる。Capability の T は電話の印。" },
            { id: "asw-txrx", l: "lldp transmit と lldp receive", ly: "L2", r: "ポートごとに送ると受けるを別々に止められる。片方だけ止めると、相手からは見えるのに自分は相手を知らない、が起きる。" },
            { id: "asw-reinit", l: "lldp reinit", ly: "L2", v: "2秒", r: "ポートで LLDP を初め直すまでの待ち時間。送る間隔・ホールドタイムと合わせて LLDP の3つのタイマー。" },
            { id: "asw-lldpif", l: "show lldp interface", ly: "L2", v: "Gi1/0/5 Tx: enabled・Rx: enabled", r: "電話のポートで LLDP の送受信が有効かを確かめる。" },
          ],
        },
        {
          id: "asw-med", l: "LLDP-MED", ly: "L2",
          r: "電話から MED の TLV が届くと、スイッチも MED の TLV を足して返す（それまでは基本の LLDP だけ）。",
          c: [
            {
              id: "asw-netpol", l: "ネットワークポリシーTLV", ly: "L2", v: "音声 VLAN 110・CoS 5・DSCP 46",
              r: "network-policy profile で決めた値を電話に伝える。電話はこれを見て、音声にタグ 110 と優先度を付ける。",
              rel: ["ph-tag", "asw-voice"],
              c: [
                { id: "asw-npapp", l: "アプリケーションの種類", t: false, ly: "L2", v: "1（音声）", d: "LLDP-MED のネットワークポリシー TLV の最初の欄。音声・音声の呼の制御・ビデオ会議など、どの用途の設定かを番号で示す。", s: [MED], r: "音声（1）の設定として VLAN 110 を伝える。呼の制御（2）を別の値にすることもできる。" },
                { id: "hdr-netpol", hdr: "netpol" },
              ],
            },
            {
              id: "asw-loc", l: "位置情報の TLV", t: false, ly: "L2", v: "住所：名護市…病棟3階 ナースステーション（例）",
              d: "LLDP-MED の Location Identification TLV。住所（civic）・緯度経度・ELIN（緊急通報用の番号）のどれかで、端末のいる場所を知らせる。", s: [MED, C_LLDP],
              r: "スイッチのポートごとに場所を決めておき、電話に教える。どの電話がどの病棟にあるかを台帳で追える。",
              c: [{ id: "asw-elin", l: "ELIN", t: false, ly: "L7", d: "Emergency Location Identifier Number。緊急通報のとき、場所を表す電話番号として受付の機関に知らせる番号。", s: [C_LLDP], r: "北米の 911 向けの仕組み。日本の病院では住所の形で場所の台帳に使う程度。" }],
            },
            { id: "asw-pwrneg", l: "電力の交渉", t: false, ly: "L2", v: "15.4 W → 20.0 W", d: "給電を始めたあと、PD が LLDP（または CDP）で要る電力を求め、PSE が予算を見て割り当てを直すこと。断るときはポートの給電を止める。", s: [C_LLDP, C_POE], r: "電話の 20.0 W の求めを予算と比べて認め、割り当てを増やす。CDP で電力を交渉するポートでは LLDP の電力の TLV を止める。", rel: ["ph-medpwr", "asw-budget"] },
          ],
        },
        {
          id: "asw-vlan", l: "音声VLAN", ly: "L2", tc: ["ccna"], v: "音声 VLAN 110・データ VLAN 10",
          r: "1つのアクセスポートで、電話の声（タグ付き VLAN 110）と PC のデータ（タグなし VLAN 10）を分けて運ぶ。トランクにしなくてよい。",
          c: [
            { id: "asw-voice", l: "switchport voice vlan", ly: "L2", v: "switchport voice vlan 110", r: "ポートの音声 VLAN を決める。先にこれを書いてから network-policy を付ける（逆の順では書けない）。" },
            { id: "asw-data", l: "データVLAN", ly: "L2", v: "switchport access vlan 10", r: "タグなしで届く PC のフレームが入る VLAN。" },
            { id: "asw-access", l: "アクセスポート", ly: "L2", v: "switchport mode access", r: "電話のポートはトランクではなくアクセスポート。音声 VLAN だけが例外的にタグ付きで流れる。" },
            { id: "asw-pf", l: "PortFast", ly: "L2", r: "音声 VLAN を設定すると自動で有効になり、つないですぐ転送を始める。電話の起動が速くなる。", c: [{ id: "asw-bpdu", l: "BPDUガード", ly: "L2", r: "PC ポートの先に誰かがスイッチをつなぎ BPDU が届いたら、ポートを止めてループを防ぐ。", c: [{ id: "asw-errdis", l: "err-disabled", ly: "L2", r: "BPDU ガードで止められたポートの状態。電話への給電も止まるので、電話ごと使えなくなる。" }] }] },
            { id: "asw-dot1p", l: "802.1p", ly: "L2", v: "switchport voice vlan dot1p", r: "音声 VLAN を分けずに、VID 0 のタグで優先度だけ付けさせる書き方もある。この病院は VLAN を分ける。" },
            { id: "asw-vlandb", l: "VLANデータベース", ly: "L2", v: "VLAN 10・99・110", r: "スイッチにある VLAN の一覧。ここから VLAN を消すと、そのポートは使えなくなる。" },
            { id: "asw-shvlan", l: "show vlan brief", ly: "L2", r: "VLAN 110 があり、active かを確かめる。" },
            { id: "asw-shsw", l: "show interfaces switchport", ly: "L2", v: "Access Mode VLAN: 10・Voice VLAN: 110", r: "ポートのデータ VLAN と音声 VLAN を確かめる。" },
          ],
        },
        {
          id: "asw-cdp", l: "CDP", ly: "L2", tc: ["ccna"],
          r: "上のコアスイッチ（Cisco）とは CDP で知らせ合う。Cisco 独自で、Catalyst では最初から有効。",
          rel: ["dsw-cdp"],
          c: [
            { id: "asw-cdpv2", l: "CDPv2", ly: "L2", r: "ネイティブ VLAN・デュプレックス・VTP ドメイン名・音声 VLAN の TLV が加わった版。Catalyst は初期状態で v2 を送る。", c: [{ id: "asw-dup", l: "デュプレックスの不一致", ly: "L2", r: "CDPv2 で隣のデュプレックスが分かるので、食い違えばログで知らせてくれる。", c: [{ id: "asw-fd", l: "全二重と半二重", ly: "L2", v: "a-full", r: "トランクは両端とも全二重でそろえる。" }] }] },
            {
              id: "asw-cdpmac", l: "CDPのマルチキャストアドレス", ly: "L2", v: "01:00:0C:CC:CC:CC",
              r: "CDP の宛先 MAC。Cisco の機器は受け取って処理し、先へは中継しない。",
              c: [
                { id: "asw-snap", l: "SNAP", ly: "L2", v: "OUI 00-00-0C・タイプ 0x2000", r: "CDP は Ethernet II ではなく、802.3＋LLC＋SNAP の形で送る（LLDP は EtherType 0x88CC の Ethernet II）。" },
                { id: "hdr-cdp", hdr: "cdp" },
              ],
            },
            { id: "asw-cdptimer", l: "CDPタイマー", ly: "L2", v: "60秒", r: "CDP を送る間隔。LLDP の 30 秒と取り違えない。受けた情報は 180 秒持つ。" },
            {
              id: "asw-shcdp", l: "show cdp neighbors detail", ly: "L2",
              r: "上のコアスイッチの名前・機種・IP アドレス・ソフトの版・ネイティブ VLAN まで見る。管理者はここで知ったアドレスへ SSH で入る。",
              c: [
                { id: "asw-devid", l: "Device ID", ly: "L2", v: "nago-core1", r: "隣のホスト名。" },
                { id: "asw-port", l: "Local Intrfce と Port ID", ly: "L2", v: "Gig 1/0/48 … Gig 1/0/1", r: "自分の Gi1/0/48 と、隣の Gi1/0/1 がつながっている。左が自分、右が隣。" },
                { id: "asw-capab", l: "Capability", ly: "L2", v: "R S I", r: "ルーティングもスイッチングもする L3 スイッチだと分かる。" },
                { id: "asw-platform", l: "Platform", ly: "L2", v: "cisco C9500（例）", r: "隣の機種。" },
                { id: "asw-entry", l: "Entry address", ly: "L2", v: "10.20.99.1", r: "隣の管理用の IP アドレス。一覧（detail なし）には出ない。" },
              ],
            },
            { id: "asw-shcdpnb", l: "show cdp neighbors", ly: "L2", v: "nago-core1  Gig 1/0/48  165  R S I  C9500  Gig 1/0/1", r: "隣を1台1行で見る。IP アドレスは出ないので、要るときは detail を付ける。" },
            { id: "asw-cdpentry", l: "show cdp entry", ly: "L2", v: "show cdp entry nago-core1", r: "名前を指定して1台の隣だけくわしく見る。" },
            { id: "asw-cdptraffic", l: "show cdp traffic", ly: "L2", r: "CDP を送った数・受けた数を見る。受けた数が増えなければ、隣が CDP を送っていない。" },
            { id: "asw-cdptbl", l: "CDPテーブル", ly: "L2", r: "受け取った隣の情報をためておく表。ホールドタイムが切れると消える。" },
            { id: "asw-shcdpif", l: "show cdp interface", ly: "L2", r: "どのポートで CDP が動いているか、送る間隔とホールドタイムを見る。隣が見えないポートの切り分けに使う。" },
          ],
        },
        {
          id: "asw-mac", l: "MAC アドレステーブル", ly: "L2",
          r: "電話と PC の MAC アドレスを、同じポート Gi1/0/5 の先として覚える。ただし VLAN ごとに別の表に入る。",
          c: [{ id: "asw-vlantbl", l: "VLAN ごとのテーブル", ly: "L2", v: "VLAN 110：…53:21 → Gi1/0/5、VLAN 10：…53:31 → Gi1/0/5", r: "同じポートでも、電話は VLAN 110、PC は VLAN 10 の表で引く。" }],
        },
        { id: "asw-portsec", l: "ポートセキュリティ", ly: "L2", tc: ["ccna"], v: "最大 MAC 数 2（電話＋PC）", r: "1つのポートで使える MAC アドレスの数を絞る。電話の MAC も数に入るので、PC の分に足して決める。" },
        { id: "asw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/48（VLAN 10・99・110）", r: "コアスイッチへの線。音声 VLAN 110 とデータ VLAN 10 のフレームを、タグで分けて1本で運ぶ。", rel: ["dsw-trunk"] },
      ],
    },

    /* ---------------- 病院の配線室・サーバー室 ---------------- */
    {
      id: "dsw", l: "コアスイッチ", full: "病院のコアスイッチ（nago-core1・L3 スイッチ）", zone: "core", col: 0, row: 1, icon: "binary-tree-2", t: "L3スイッチ",
      r: "各階のアクセススイッチを束ね、VLAN 10・110 の間や外への出口をルーティングする。音声 VLAN に住所を配る DHCP サーバーも兼ねる。",
      c: [
        {
          id: "dsw-svi", l: "SVI", ly: "L3", tc: ["ccna"], v4: "interface vlan 110：10.20.110.1", v6: "2001:db8:20:110::1",
          r: "音声 VLAN 110 の出口になる仮想のインタフェース。電話から見たデフォルトゲートウェイ。",
          c: [
            { id: "dsw-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.20.110.1", v6: "fe80::1", r: "電話が那覇の SIP サーバーあてのパケットを渡す先。", rel: ["ph-arp", "ph-ndp"] },
            { id: "dsw-ra", l: "RA", ly: "L3", ip: 6, tc: ["ccna"], v: "2001:db8:20:110::/64・O フラグ 1", r: "VLAN 110 のプレフィックスを知らせる。O フラグで「ほかの情報は DHCPv6 で聞いて」と伝える。" },
          ],
        },
        { id: "dsw-rtable", l: "ルーティングテーブル", ly: "L3", v4: "10.30.0.0/16 → 10.20.0.2", v6: "2001:db8:30::/48 → WAN ルーター", r: "那覇のデータセンターあては WAN ルーターへ送る。" },
        { id: "dsw-intervlan", l: "VLAN間ルーティング", ly: "L3", r: "音声 VLAN 110 とデータ VLAN 10 は別のネットワーク。行き来はこの L3 スイッチを通り、ACL で絞れる。" },
        {
          id: "dsw-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "VLAN 110 に 10.20.110.0/24",
          r: "電話に IP アドレス・ゲートウェイ・DNS サーバーと、SIP サーバーの場所を配る。",
          c: [{ id: "dsw-opt120", l: "オプション 120", t: false, ly: "L7", ip: 4, v: "SIP サーバー 10.30.50.10", d: "DHCP で SIP サーバーの名前か IPv4 アドレスを端末に知らせるオプション（SIP Servers DHCP Option）。", s: [RFC(3361, "DHCP の SIP サーバーオプション")], r: "電話はこの値を見て、REGISTER を送る先を知る。" }],
        },
        {
          id: "dsw-dhcpv6", l: "ステートレス DHCPv6", ly: "L7", ip: 6,
          r: "アドレスは SLAAC で作らせ、SIP サーバーや DNS サーバーなどの情報だけを DHCPv6 で配る。",
          c: [{ id: "dsw-sip6", l: "SIP サーバーのオプション（DHCPv6）", t: false, ly: "L7", ip: 6, v: "2001:db8:30:50::10", d: "DHCPv6 で SIP サーバーのドメイン名（オプション 21）か IPv6 アドレス（オプション 22）を知らせるオプション。", s: [RFC(3319, "DHCPv6 の SIP サーバーオプション")], r: "電話は Information-request でこれを受け取り、REGISTER の送り先にする。" }],
        },
        {
          id: "dsw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/1",
          r: "アクセススイッチからのタグ付きフレームを受け、VLAN ごとに SVI へ渡す。",
          c: [
            { id: "dsw-native", l: "ネイティブVLAN", ly: "L2", v: "VLAN 999（使わない番号）", r: "トランクでタグなしで流す VLAN。両端でそろえておく。" },
            { id: "dsw-nvmis", l: "ネイティブVLANの不一致", ly: "L2", r: "CDPv2 がネイティブ VLAN を知らせ合うので、両端で食い違うとログに出る。CDP が切り分けを助ける例。" },
          ],
        },
        { id: "dsw-cdp", l: "CDP", ly: "L2", tc: ["ccna"], r: "コアスイッチからもアクセススイッチが見える。各階のスイッチがどのポートにつながるかを、図面がなくても CDP でたどれる。" },
        {
          id: "dsw-qos", l: "QoS", ly: "L3", tc: ["ccna"],
          r: "電話の CoS 5・DSCP 46 を信頼して、音声を先に送る。PC の大きなファイルが流れても声が途切れない。",
          c: [{ id: "dsw-pq", l: "優先制御", ly: "L3", r: "音声のパケットを優先キューに入れ、ほかより先に送り出す。" }],
        },
      ],
    },
    {
      id: "wanrt", l: "WANルーター", full: "病院の WAN ルーター（閉域網への出口）", zone: "core", col: 1, row: 1, icon: "router", t: false,
      d: "病院の LAN と、通信事業者の閉域網（IP-VPN）をつなぐルーター。",
      s: [C_HARD],
      r: "院内からデータセンターへの出口。通信事業者の機器とつながる外向きのポートでは CDP と LLDP を止めている。",
      c: [
        {
          id: "wan-sec", l: "CDPとLLDPのセキュリティ", ly: "L2",
          r: "CDP と LLDP は機種・ソフトの版・IP アドレスを暗号化せずに送る。外向きのポートでは止め、院内のスイッチどうしでは切り分けのために残す。",
          c: [
            { id: "wan-cdpen", l: "cdp run と cdp enable", ly: "L2", v: "WAN 側で no cdp enable・no lldp transmit・no lldp receive", r: "全体を止める no cdp run ではなく、外向きのポートだけ止める。院内向けのポートでは動かしたまま。" },
            { id: "wan-recon", l: "偵察", ly: "L2", r: "外へ CDP が漏れると、機種や版が分かり、攻撃の下調べに使われうる。" },
            { id: "wan-harden", l: "堅牢化", ly: "L2", r: "Cisco の堅牢化ガイドは、信頼できないネットワークにつながるポートで CDP と LLDP を止めるとしている。" },
            { id: "wan-cve", l: "CDPの脆弱性", ly: "L2", r: "細工した CDP で機器を乗っ取れる脆弱性が公表されたことがある（CVE-2020-3118 など）。使わないポートで止めておけば受け口が減る。" },
          ],
        },
        { id: "wan-vpn", l: "IP-VPN", ly: "L3", r: "通信事業者の閉域網。インターネットを通らないので、病院の私設アドレスのまま那覇のデータセンターと通信できる（NAPT なし）。" },
        { id: "wan-ttl", l: "TTL", ly: "L3", v: "63 → 62", r: "ルーターを越えるたびに1減る（IPv6 ではホップリミット）。閉域網の中の機器の数だけさらに減る。" },
        { id: "wan-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → 閉域網", v6: "::/0 → 閉域網", r: "院外あてはすべて閉域網へ送る。" },
      ],
    },

    /* ---------------- 那覇のデータセンター ---------------- */
    {
      id: "dcrt", l: "DCルーター", full: "データセンターのルーター（閉域網の受け口）", zone: "dc", col: 0, row: 1, icon: "cloud-network", t: false,
      d: "データセンターで閉域網を受け、SIP サーバーのセグメントへ中継するルーター。",
      s: [RFC(791, "IPv4")],
      r: "各病院からの閉域網を受け、SIP サーバーへ渡す。決まった送り元だけを通す。",
      c: [
        { id: "dcrt-acl", l: "ACL", ly: "L3", tc: ["ccna"], v4: "許可：10.20.110.0/24 → 10.30.50.10 UDP 5060", v6: "許可：2001:db8:20:110::/64 → 2001:db8:30:50::10 UDP 5060", r: "SIP サーバーには音声 VLAN の電話からの SIP だけを通す。データ VLAN の PC からは届かない。" },
        { id: "dcrt-ttl", l: "ホップリミット", ly: "L3", ip: 6, tc: ["ccna"], v: "64 → 58（例）", r: "閉域網を越えてここに届くまでに、通ったルーターの数だけ減っている。" },
      ],
    },
    {
      id: "sip", l: "SIPサーバー", full: "SIP サーバー（sip.hospital.example.jp・レジストラ）", zone: "dc", col: 1, row: 1, icon: "server-cog", t: false,
      d: "SIP の電話の登録を受け付け（レジストラ）、呼び出しを相手の電話まで中継する（プロキシ）サーバー。",
      s: [RFC(3261, "SIP")],
      r: "病院の内線をまとめるサーバー。電話の REGISTER を受け、内線 3021 の居場所を覚える。",
      c: [
        {
          id: "sip-reg", l: "レジストラ", t: false, ly: "L7",
          d: "SIP の REGISTER を受け付け、利用者の SIP の名前と、今いる端末のアドレスの対応を覚えるサーバーの働き。",
          s: [RFC(3261, "SIP")],
          r: "「内線 3021 は 10.20.110.21（2001:db8:20:110::21）にいる」と覚え、着信をそこへ届ける。",
          c: [
            { id: "sip-401", l: "401 Unauthorized", t: false, ly: "L7", d: "要求に認証が必要なことを伝える SIP の応答。認証に使う乱数（nonce）などを WWW-Authenticate ヘッダーに入れる。", s: [RFC(3261, "SIP")], r: "最初の REGISTER にはまだ認証の値がないので、この応答が返る。電話はパスワードから計算した値を付けて送り直す。" },
            { id: "sip-200", l: "200 OK", t: false, ly: "L7", d: "要求を受け付けたことを伝える SIP の応答。REGISTER への 200 OK には、登録された連絡先と有効期限が入る。", s: [RFC(3261, "SIP")], r: "登録が済み、電話の画面に内線番号が出る。" },
            { id: "sip-exp", l: "登録の期限", t: false, ly: "L7", v: "Expires: 3600", d: "REGISTER で登録した内容が有効な秒数。端末は期限が来る前に REGISTER を送り直して登録を続ける。", s: [RFC(3261, "SIP")], r: "期限が切れると着信が届かなくなるので、電話は途中で自動で登録し直す。" },
          ],
        },
        { id: "sip-proxy", l: "プロキシサーバー（SIP）", t: false, ly: "L7", d: "SIP の要求を受け取り、宛先の利用者がいる場所へ転送するサーバーの働き。レジストラが覚えた居場所を引いて呼び出しを届ける。", s: [RFC(3261, "SIP")], r: "ほかの病棟から内線 3021 にかかると、登録された電話のアドレスへ INVITE を転送する。" },
        { id: "sip-addr", l: "IP アドレス", ly: "L3", v4: "10.30.50.10", v6: "2001:db8:30:50::10", r: "電話が DHCP のオプション 120（IPv6 では DHCPv6 のオプション 22）で知る送り先。" },
        { id: "sip-voip", l: "VoIP", ly: "L7", r: "声を IP パケットで運ぶ技術。病院の内線を、データと同じ LAN と閉域網で運ぶ。" },
        { id: "sip-centrex", l: "IPセントレックス", ly: "L7", r: "交換機（PBX）を病院に置かず、通信事業者のデータセンターのサーバーで内線の働きをまとめる形。" },
      ],
    },
  ],
  links: [
    ["pc", "phone"], ["phone", "asw"], ["asw", "dsw"], ["dsw", "wanrt"], ["wanrt", "dcrt"], ["dcrt", "sip"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "新しい IP 電話を壁の LAN の口（アクセススイッチの Gi1/0/5）につなぐ。電話にはまだ電気がない。スイッチは低い電圧をかけて 25 kΩ の抵抗を見つけ、続けて電話がクラス 4 だと読み取る。", path: ["asw", "phone"], on: ["asw-poe", "asw-pse", "asw-detect", "ph-pd", "ph-class", "ph-sig"] },
    { t: "スイッチは電力予算に空きがあるのを確かめ、クラス 4 の最初の割り当て 15.4 W で給電を始める。電話は LAN ケーブル1本の電気で起動する。", path: ["asw", "phone"], on: ["asw-class", "asw-budget", "ph-std", "asw-ups"] },
    { t: "起動した電話が LLDPDU を送る。Chassis ID・Port ID・TTL 120 秒・System Name・機能（B,T）に、LLDP-MED の機能（Class III）・拡張電力（20.0 W を求める）・在庫の TLV を足す。宛先 01:80:C2:00:00:0E は中継されず、隣のスイッチだけに届く。", path: ["phone", "asw"], pk: [
      { seg: ["phone", "asw"], dmac: "01:80:C2:00:00:0E", smac: "00:00:5E:00:53:21", "EtherType": "0x88CC（LLDP）", "Chassis ID": "00:00:5E:00:53:21", "System Name": "phone-3w-21", "TTL TLV": "120秒", "MED": "Class III・20.0 W を求める", note: "タグも IP もない L2 だけのフレーム。住所が決まる前から隣と話せる。" },
    ], on: ["ph-lldp", "ph-lldpdu", "ph-chassis", "ph-portid", "ph-ttltlv", "ph-sysname", "ph-cap", "ph-nb", "ph-tlv", "ph-tlvtl", "ph-med", "ph-medcap", "ph-medpwr", "ph-inv", "ph-orgtlv"] },
    { t: "lldp run で LLDP を動かしているスイッチは、MED の TLV が届いたので、自分の LLDPDU に MED の TLV を足して返す。ネットワークポリシー TLV で「音声は VLAN 110・CoS 5・DSCP 46」、位置情報 TLV で病棟3階の場所を伝える。", path: ["asw", "phone"], pk: [
      { seg: ["asw", "phone"], dmac: "01:80:C2:00:00:0E", smac: "00:00:5E:00:53:15", "EtherType": "0x88CC（LLDP）", "Chassis ID": "nago-3f-asw1 の MAC", "Port ID": "Gi1/0/5", "ネットワークポリシー": "音声・タグ付き・VLAN 110・CoS 5・DSCP 46", "位置": "名護市…病棟3階（例）", note: "送信元 MAC はスイッチのポートのもの。返事ではなく、スイッチ自身の一方通行の知らせ。" },
    ], on: ["asw-lldp", "asw-lldprun", "asw-ltimer", "asw-med", "asw-netpol", "asw-npapp", "asw-loc", "asw-elin", "asw-voice", "asw-vlan"] },
    { t: "電力の交渉。電話の拡張電力 TLV の求め（20.0 W）を、スイッチが電力予算の残りと比べて認め、割り当てを 15.4 W から 20.0 W に増やして返す。拡張モジュールが点く。", path: ["phone", "asw", "phone"], on: ["asw-pwrneg", "ph-medpwr", "asw-budget", "asw-shpwr", "asw-upoe"] },
    { t: "アクセススイッチとコアスイッチは、60 秒ごとに CDP を送り合う。宛先は 01:00:0C:CC:CC:CC、802.3＋LLC＋SNAP（タイプ 0x2000）の形。CDPv2 でネイティブ VLAN とデュプレックスも知らせる。", path: ["asw", "dsw"], pk: [
      { seg: ["asw", "dsw"], dmac: "01:00:0C:CC:CC:CC", smac: "00:00:5E:00:53:1A", "長さ／タイプ": "802.3 の長さ＋LLC AA-AA-03", "SNAP": "OUI 00-00-0C・0x2000", "CDP の版": "2", "CDP の TTL": "180秒", "Device ID": "nago-3f-asw1", note: "トランクの上でもタグは付けずに送る。コアスイッチは受け取って処理し、先へは中継しない。" },
    ], on: ["asw-cdp", "asw-cdpv2", "asw-cdpmac", "asw-snap", "asw-cdptimer", "dsw-cdp", "dsw-native", "asw-trunk", "dsw-trunk"] },
    { t: "情報システム課の担当者がアクセススイッチで確かめる。show lldp neighbors に電話（phone-3w-21・Gi1/0/5・B,T）、show cdp neighbors detail に上のコアスイッチ（nago-core1・Gig 1/0/48 … Gig 1/0/1・R S I・10.20.99.1）が出る。", path: ["asw"], on: ["asw-shlldp", "asw-hold", "asw-shcdp", "asw-devid", "asw-port", "asw-capab", "asw-platform", "asw-entry", "asw-cdptbl", "asw-shcdpnb", "asw-cdpentry", "asw-lldpif"] },
    { ip: 4, t: "電話は教わったとおり VLAN 110・CoS 5 のタグを付けて DHCPDISCOVER をブロードキャストで送る。アクセススイッチはタグのまま音声 VLAN の中に広げ、トランクでコアスイッチの DHCP サーバーへ届く。", path: ["phone", "asw", "dsw"], pk: [
      { seg: ["phone", "dsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "VLAN": "110", "CoS": "5", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", note: "電話がタグを付け、アクセススイッチはトランクでもそのまま VLAN 110 のタグで運ぶ。" },
    ], on: ["ph-ip", "ph-dhcp", "ph-tag", "ph-cos", "ph-pcp", "asw-access", "asw-pf", "dsw-dhcpd"] },
    { ip: 4, t: "コアスイッチの DHCP サーバーが OFFER と ACK を返す。電話の住所は 10.20.110.21/24、ゲートウェイは 10.20.110.1、オプション 120 で SIP サーバー 10.30.50.10 を知る。", path: ["dsw", "asw", "phone"], on: ["dsw-dhcpd", "dsw-opt120", "ph-addr", "dsw-svi", "dsw-gw"] },
    { ip: 6, t: "電話は VLAN 110 のタグを付けて RS を送り、コアスイッチの RA でプレフィックス 2001:db8:20:110::/64 を知る。SLAAC で 2001:db8:20:110::21 を作り、DAD で重なりがないか確かめる。", path: ["phone", "asw", "dsw", "asw", "phone"], on: ["ph-ip", "ph-slaac", "ph-dad", "ph-lla", "ph-tag", "dsw-ra", "dsw-svi", "ph-addr", "ph-gua"] },
    { ip: 6, t: "RA の O フラグを見て、ステートレス DHCPv6 の Information-request を送る。答えの SIP サーバーのオプションで 2001:db8:30:50::10 を知る。", path: ["phone", "asw", "dsw", "asw", "phone"], on: ["dsw-dhcpv6", "dsw-sip6", "dsw-gw"] },
    { t: "電子カルテの PC を電話の PC ポートにつなぐ。PC のフレームはタグなしのまま電話の中のスイッチを通り、アクセススイッチでデータ VLAN 10 に入る。電話の声はタグ付きで VLAN 110 へ。同じケーブルの上で2つの VLAN が分かれる。", path: ["pc", "phone", "asw", "dsw"], pk: [
      { seg: ["pc", "phone"], dmac: ["FF:FF:FF:FF:FF:FF", "33:33:00:00:00:02"], smac: "00:00:5E:00:53:31", "VLAN": "なし（タグなし）", sip: ["0.0.0.0", "fe80::31（例）"], dip: ["255.255.255.255", "ff02::2"], sport: ["68", "なし（ICMPv6）"], dport: ["67", "なし（ICMPv6）"], note: "PC は住所を探す（IPv4 は DHCPDISCOVER、IPv6 は RS）。タグは付けない。" },
      { seg: ["phone", "asw"], dmac: ["FF:FF:FF:FF:FF:FF", "33:33:00:00:00:02"], smac: "00:00:5E:00:53:31", "VLAN": "なし（タグなし）", "CoS": "なし", sip: ["0.0.0.0", "fe80::31（例）"], dip: ["255.255.255.255", "ff02::2"], note: "電話の中のスイッチは PC のフレームに手を加えず通す（PC の優先度は信頼しない）。" },
      { seg: ["asw", "dsw"], dmac: ["FF:FF:FF:FF:FF:FF", "33:33:00:00:00:02"], smac: "00:00:5E:00:53:31", "VLAN": "10", sip: ["0.0.0.0", "fe80::31（例）"], dip: ["255.255.255.255", "ff02::2"], note: "アクセススイッチがタグなしをデータ VLAN 10 とみなし、トランクでは VLAN 10 のタグを付けて送る。" },
    ], on: ["pc-frame", "pc-mac", "pc-dhcp", "pc-slaac", "pc-nopd", "ph-sw", "ph-pcport", "ph-untag", "asw-data", "asw-mac", "asw-vlantbl", "asw-portsec", "asw-shsw"] },
    { ip: 4, t: "SIP サーバーは別のネットワークなので、ゲートウェイ 10.20.110.1 の MAC アドレスを ARP で調べる。ARP も VLAN 110 のタグ付きで、音声 VLAN の中だけに広がる。", path: ["phone", "asw", "dsw", "asw", "phone"], on: ["ph-arp", "dsw-gw"] },
    { ip: 6, t: "ゲートウェイ fe80::1 の MAC アドレスを、近隣要請（NS）と近隣広告（NA）で調べる。", path: ["phone", "asw", "dsw", "asw", "phone"], on: ["ph-ndp", "dsw-gw", "ph-lla"] },
    { ip: 4, t: "電話が REGISTER を UDP 5060 で SIP サーバーへ送る。コアスイッチで VLAN のタグが外れて L3 で中継され、WAN ルーターから閉域網を通って那覇へ。DSCP の CS3 は最後まで残る。", path: ["phone", "asw", "dsw", "wanrt", "dcrt", "sip"], pk: [
      { seg: ["phone", "dsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", "VLAN": "110", "CoS": "3", "DSCP": "CS3（24）", sip: "10.20.110.21", dip: "10.30.50.10", ttl: "64", sport: "5060", dport: "5060" },
      { seg: ["dsw", "wanrt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", "VLAN": "なし", "DSCP": "CS3（24）", sip: "10.20.110.21", dip: "10.30.50.10", ttl: "63", sport: "5060", dport: "5060", note: "コアスイッチ（L3）でルーティングされ、VLAN のタグと CoS が消える。MAC は付け替わり、TTL が1減る。DSCP は IP の中なので残る。" },
      { seg: ["wanrt", "dcrt"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:04", "DSCP": "CS3（24）", sip: "10.20.110.21", dip: "10.30.50.10", ttl: "62", sport: "5060", dport: "5060", note: "閉域網なので NAPT はなく、私設アドレスのまま進む。" },
      { seg: ["dcrt", "sip"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", "DSCP": "CS3（24）", sip: "10.20.110.21", dip: "10.30.50.10", ttl: "58", sport: "5060", dport: "5060", note: "閉域網の中のルーターの数だけ TTL が減っている。ACL の許可に合うので通る。" },
    ], on: ["ph-sip", "ph-register", "ph-sipport", "ph-dscp", "ph-udphdr", "ph-ip4hdr", "dsw-intervlan", "dsw-rtable", "wan-vpn", "wan-ttl", "wan-default", "dcrt-acl", "sip-addr"] },
    { ip: 6, t: "電話が REGISTER を 2001:db8:30:50::10 の UDP 5060 へ送る。コアスイッチでタグが外れ、ホップリミットを減らしながら閉域網を通って那覇へ。", path: ["phone", "asw", "dsw", "wanrt", "dcrt", "sip"], pk: [
      { seg: ["phone", "dsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", "VLAN": "110", "CoS": "3", "DSCP": "CS3（24）", sip: "2001:db8:20:110::21", dip: "2001:db8:30:50::10", ttl: "64", sport: "5060", dport: "5060" },
      { seg: ["dsw", "wanrt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", "VLAN": "なし", "DSCP": "CS3（24）", sip: "2001:db8:20:110::21", dip: "2001:db8:30:50::10", ttl: "63", sport: "5060", dport: "5060", note: "L3 で中継され、タグが外れて MAC が付け替わる。ホップリミットが1減る。" },
      { seg: ["dcrt", "sip"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", "DSCP": "CS3（24）", sip: "2001:db8:20:110::21", dip: "2001:db8:30:50::10", ttl: "58", sport: "5060", dport: "5060", note: "閉域網の中のルーターの数だけホップリミットが減っている。" },
    ], on: ["ph-sip", "ph-register", "ph-sipport", "ph-dscp", "ph-udphdr", "ph-ip6hdr", "dsw-intervlan", "wan-vpn", "wan-ttl", "wan-default", "dcrt-acl", "dcrt-ttl"] },
    { t: "SIP サーバーは最初の REGISTER に 401 Unauthorized を返す。電話がパスワードから計算した値を付けて送り直すと 200 OK（Expires: 3600）。電話の画面に内線 3021 が出る。", path: ["sip", "dcrt", "wanrt", "dsw", "asw", "phone", "asw", "dsw", "wanrt", "dcrt", "sip", "dcrt", "wanrt", "dsw", "asw", "phone"], on: ["sip-reg", "sip-401", "sip-200", "sip-exp", "sip-centrex"] },
    { t: "看護師が別の病棟の内線にかける。呼び出し（INVITE）は那覇の SIP サーバーが相手の電話へ中継し、声の RTP は院内で電話どうしを直接流れる。RTP は L2 で CoS 5、L3 で DSCP EF（46）。電話の中のスイッチもコアスイッチも音声を先に送るので、PC が大きな画像を取り込んでいても声が途切れない。", path: ["phone", "asw", "dsw", "wanrt", "dcrt", "sip", "dcrt", "wanrt", "dsw", "asw", "phone"], on: ["ph-rtp", "ph-cos", "ph-dscp", "dsw-qos", "dsw-pq", "sip-voip", "sip-proxy", "ph-ipprec"] },
    { t: "WAN ルーターの通信事業者向けのポートでは no cdp enable と no lldp transmit・no lldp receive を入れてあるので、機種やソフトの版は院外に出ない。院内のスイッチどうしの CDP は切り分けのために残す。", path: ["wanrt"], on: ["wan-sec", "wan-cdpen", "wan-recon", "wan-harden", "wan-cve", "asw-txrx", "asw-shcdpif"] },
    { t: "席替えで電話を抜くと、スイッチはすぐ給電を止め、割り当てた 20.0 W を予算に戻す。LLDP の一覧からは TTL の 120 秒が過ぎると消える。別の口につなぎ直せば、同じ手順で音声 VLAN と電力をもらい直す。", path: ["asw"], on: ["asw-budget", "asw-hold", "ph-ttltlv", "asw-cdptbl", "asw-bpdu", "asw-errdis", "asw-dup", "asw-fd", "dsw-nvmis", "asw-reinit", "asw-cdptraffic", "asw-dot1p"] },
  ],
  faults: [
    {
      id: "poe-budget", l: "PoE の電力予算が足りず、電話が起動しない",
      after: 1,
      at: "asw",
      steps: [
        { t: "スイッチは電話をクラス 4 と読み取ったが、同じスイッチに病棟のカメラや無線 AP を足したばかりで、電力予算の残りが 9 W しかない。最初の割り当て 15.4 W に届かないので給電を断り、ポートを power-deny にして syslog を出す。", path: ["asw"], on: ["asw-budget", "asw-class", "asw-pse"] },
        { t: "電気が来ないので電話は起動せず、LLDP も送れない。スイッチは予算をときどき見直して給電を試し続ける。", path: ["asw", "phone"], on: ["ph-pd", "ph-class", "asw-poe"] },
        { t: "看護師には、つないだはずの電話の画面が真っ暗なまま、ランプも点かないように見える。同じ口に PC をつなぐと通信はできるので、ケーブルの故障に見えやすい。", path: ["phone"], on: ["ph-pd"] },
      ],
      check: "show power inline で Gi1/0/5 が power-deny になっていないか、スイッチ全体の残り（Remaining）を見る。使っていないポートを power inline never にするか、電源を足して予算を増やす。",
    },
    {
      id: "lldp-off", l: "スイッチの LLDP が止まっていて、電話が音声 VLAN を知らない",
      after: 2,
      at: "asw",
      steps: [
        { t: "電話は LLDP-MED を送るが、交換したばかりのスイッチに lldp run を入れ忘れていた（Catalyst では LLDP は初期状態で止まっている）。スイッチは LLDPDU を捨て、ネットワークポリシー TLV も電力の交渉も返さない。", path: ["phone", "asw"], on: ["ph-lldp", "ph-med", "asw-lldprun", "asw-netpol", "asw-lldpif"] },
        { ip: 4, t: "電話はしばらく待ってから、タグなしで DHCPDISCOVER を送る。タグなしのフレームはデータ VLAN 10 に入り、電話は PC と同じ 10.20.10.0/24 の住所をもらってしまう。", path: ["phone", "asw", "dsw", "asw", "phone"], on: ["ph-dhcp", "ph-untag", "asw-data", "dsw-dhcpd"] },
        { ip: 6, t: "電話はタグなしで RS を送り、データ VLAN 10 の RA（2001:db8:20:10::/64）でアドレスを作ってしまう。", path: ["phone", "asw", "dsw", "asw", "phone"], on: ["ph-slaac", "ph-untag", "asw-data", "dsw-ra"] },
        { t: "REGISTER を送っても、データセンターのルーターの ACL は音声 VLAN の範囲からの SIP しか通さないので捨てられる。電話の画面には「登録されていません」と出て内線が使えない。電力も 15.4 W のままなので拡張モジュールは暗い。", path: ["phone", "asw", "dsw", "wanrt", "dcrt"], on: ["dcrt-acl", "ph-register", "ph-medpwr"] },
      ],
      check: "show lldp neighbors に電話が出ず、show lldp で LLDP が有効でないと出たら lldp run を入れる。電話の画面の IP アドレスがデータ VLAN の範囲（10.20.10.x・2001:db8:20:10::）になっていないかも見る。",
    },
    {
      id: "vlan-deleted", l: "音声 VLAN 110 がスイッチから消されていた",
      after: 7,
      at: "asw",
      steps: [
        { t: "前の晩の設定の整理で、アクセススイッチから vlan 110 が消されていた。ポートの switchport voice vlan 110 と LLDP-MED の知らせは残っているので、電話は VLAN 110 のタグを付けて送り始める。", path: ["asw", "phone"], on: ["asw-voice", "asw-netpol", "ph-tag", "asw-vlandb"] },
        { ip: 4, t: "電話がタグ 110 の DHCPDISCOVER を送るが、VLAN 110 がないスイッチはそのフレームを運べずに捨てる。コアスイッチの DHCP サーバーには届かない。", path: ["phone", "asw"], on: ["ph-dhcp", "ph-tag", "asw-vlan"] },
        { ip: 6, t: "電話がタグ 110 の RS を送るが、スイッチが捨てるので RA が返らず、グローバルのアドレスが作れない。", path: ["phone", "asw"], on: ["ph-slaac", "ph-tag", "asw-vlan"] },
        { t: "電話は電気をもらって起動し、LLDP の隣も見えているのに、画面は「IP アドレスを取得しています」のまま進まない。PC ポートの PC はデータ VLAN 10 なので普通に使える。", path: ["phone"], on: ["ph-ip", "ph-addr", "asw-shvlan"] },
      ],
      check: "show vlan brief に VLAN 110 があるか、show interfaces switchport で Voice VLAN の欄を見る。なければ vlan 110 を作り直し、トランクの許可 VLAN に入っているかも show interfaces trunk で確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    lldp: {
      title: "LLDP のフレーム（LLDPDU の先頭の必須 TLV）", src: [AB, C_LLDP],
      fields: [
        ["宛先MACアドレス", 48, "01:80:C2:00:00:0E（nearest bridge）。スイッチは先へ中継しない。"],
        ["送信元MACアドレス", 48, "送ったポートの MAC。電話なら 00:00:5E:00:53:21。"],
        ["EtherType", 16, "0x88CC（LLDP）。LLC/SNAP は使わない Ethernet II の形。"],
        ["TLV の型（Chassis ID）", 7, "1。"], ["TLV の長さ", 9, "中身のバイト数。MAC なら 7（サブタイプ1＋6）。"],
        ["Chassis ID のサブタイプ", 8, "4＝MAC アドレス、7＝ローカルな名前など。"], ["Chassis ID", 0, "機器を表す ID。"],
        ["TLV の型（Port ID）", 7, "2。"], ["TLV の長さ", 9, "中身のバイト数。"],
        ["Port ID のサブタイプ", 8, "3＝MAC アドレス、5＝インタフェース名（Gi1/0/5 など）。"], ["Port ID", 0, "送ったポートを表す ID。"],
        ["TLV の型（TTL）", 7, "3。"], ["TLV の長さ", 9, "2。"], ["TTL", 16, "情報を持ってよい秒数。120。0 なら「すぐ消して」の知らせ。"],
        ["ほかの TLV", 0, "System Name（5）・System Capabilities（7）・Management Address（8）・組織固有（127、LLDP-MED など）。"],
        ["End of LLDPDU", 16, "型 0・長さ 0 の終わりの印（0x0000）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    netpol: {
      title: "LLDP-MED のネットワークポリシー TLV", src: [MED, C_LLDP],
      fields: [
        ["TLV の型", 7, "127（組織固有）。"], ["TLV の長さ", 9, "8。"],
        ["OUI", 24, "00-12-BB（TIA）。LLDP-MED の TLV だと分かる。"], ["サブタイプ", 8, "2（ネットワークポリシー）。1 は MED の機能、3 は位置、4 は拡張電力。"],
        ["アプリケーションの種類", 8, "1＝音声、2＝音声の呼の制御、5＝ビデオ会議など。"],
        ["U（不明）", 1, "1 なら、この用途の設定がまだ決まっていない。"],
        ["T（タグ付き）", 1, "1 なら 802.1Q のタグを付けて送る。ここでは 1。"],
        ["X（予約）", 1, "0。"],
        ["VLAN ID", 12, "110。0 なら優先度だけのタグ（VID 0）。"],
        ["L2 の優先度", 3, "CoS の値。5。"],
        ["DSCP", 6, "IP ヘッダーに付ける優先度。46（EF）。"],
      ],
    },
    cdp: {
      title: "CDP のフレーム（802.3＋LLC／SNAP）", src: [WS_CDP, C_CDP],
      fields: [
        ["宛先MACアドレス", 48, "01:00:0C:CC:CC:CC。Cisco の機器が受け取り、先へは中継しない。"],
        ["送信元MACアドレス", 48, "送ったポートの MAC。アクセススイッチの Gi1/0/48 なら 00:00:5E:00:53:1A。"],
        ["長さ", 16, "802.3 の長さの欄（1500 以下）。Ethernet II のタイプではない。"],
        ["DSAP", 8, "0xAA（SNAP）。"], ["SSAP", 8, "0xAA。"], ["制御", 8, "0x03（UI）。"],
        ["OUI", 24, "0x00000C（Cisco）。"], ["プロトコル ID", 16, "0x2000（CDP）。PAgP は 0x0104。"],
        ["バージョン", 8, "2（CDPv2）。"], ["TTL", 8, "ホールドタイム。180 秒。"], ["チェックサム", 16, "CDP の中身の誤りを見つける値。"],
        ["TLV の型", 16, "0x0001 Device ID・0x0002 アドレス・0x0003 Port ID・0x0004 機能・0x0006 Platform・0x000A ネイティブ VLAN・0x000B デュプレックスなど。"],
        ["TLV の長さ", 16, "型と長さの4バイトを含めた長さ。"],
        ["TLV の値", 0, "nago-3f-asw1 などの中身。TLV がこのあとに続く。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    dot1q: {
      title: "IEEE 802.1Q タグ付きフレーム（音声 VLAN）", src: [IEEE1Q],
      fields: [
        ["宛先MACアドレス", 48, "ゲートウェイ（コアスイッチの SVI）の 00:00:5E:00:53:01。DHCP の探索ならブロードキャスト。"],
        ["送信元MACアドレス", 48, "電話の 00:00:5E:00:53:21。"],
        ["TPID", 16, "0x8100。ここにタイプではなく 0x8100 があることで、タグ付きだと分かる。"],
        ["PCP（CoS）", 3, "優先度（0〜7）。音声は 5、呼の制御は 3。"],
        ["DEI", 1, "混雑したとき先に捨ててよい印。もとは CFI。"],
        ["VID", 12, "VLAN の番号。音声 VLAN の 110。"],
        ["タイプ", 16, "もとのフレームのタイプ。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    eth: {
      title: "Ethernet II フレーム（PC のタグなしフレーム）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。DHCP の探索ならブロードキャスト FF:FF:FF:FF:FF:FF。"],
        ["送信元MACアドレス", 48, "PC の 00:00:5E:00:53:31。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。タグがないので VLAN の欄もない。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP", 6, "優先度の印。SIP は CS3（24）、音声の RTP は EF（46）。"], ["ECN", 2, "混雑の通知に使う。"],
        ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "電話の 10.20.110.21。閉域網なので書き換わらない。"], ["宛先IPアドレス", 32, "SIP サーバーの 10.30.50.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "上位6ビットが DSCP（SIP は CS3、音声は EF）、下位2ビットが ECN。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "電話の 2001:db8:20:110::21。"], ["宛先IPアドレス", 128, "SIP サーバーの 2001:db8:30:50::10。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "SIP なら 5060、RTP なら電話が選んだ番号。DHCP は 68、DHCPv6 は 546。"], ["宛先ポート", 16, "SIP なら 5060。DHCP は 67、DHCPv6 は 547。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
  },
};
