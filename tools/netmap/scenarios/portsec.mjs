/*
  シナリオ：那覇のコンビニの店舗で、レジと決済端末のポートにポートセキュリティをかけ、誰かが持ち込んだノート PC をつないでも止まる

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は店舗のアクセススイッチの L2 の守り：MAC アドレステーブル（学習・エージング 300 秒・フラッディング・あふれ）、
  ポートセキュリティ（最大数・静的／動的／スティッキー・protect／restrict／shutdown・errdisable と自動復旧・エージング）、
  使わないポートの止め方（shutdown・使わない VLAN・説明）、ネイティブ VLAN と DTP（VLAN ホッピングのスイッチスプーフィングと
  ダブルタギング）、プライベート VLAN・保護ポート・ストーム制御、ログ。
  DHCP スヌーピング・DAI は snoop、802.1X は nac、VLAN の設計と冗長化は campus、STP は stp が受け持つので深入りしない。
  例の値は私設アドレスと、RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx を使う。

  この例の値
    VLAN 10（レジ）10.10.10.0/24・2001:db8:10:10::/64   ゲートウェイは店舗ルーターのサブインタフェース 10.10.10.1・fe80::1
    VLAN 20（決済端末）10.10.20.0/24・2001:db8:10:20::/64   ゲートウェイ 10.10.20.1・fe80::1
    VLAN 99（スイッチの管理）10.10.99.2・2001:db8:10:99::2   VLAN 999（どこにも使わない。ネイティブ VLAN と使わないポートの置き場）
    アクセススイッチのポート：レジ Gi1/0/1（description POS-REGI-1）・決済端末 Gi1/0/2 と Gi1/0/4（保護ポート）・
                               予備 Gi1/0/3〜Gi1/0/47（shutdown・VLAN 999）・店舗ルーターへのトランク Gi1/0/48
    レジ 00:00:5E:00:53:11 → 10.10.10.21・2001:db8:10:10::21    決済端末 00:00:5E:00:53:12 → 10.10.20.31・2001:db8:10:20::31
    持ち込みノート PC 00:00:5E:00:53:66    スイッチ :03・店舗ルーター LAN :01・WAN :02・本部ルーター WAN :A1・LAN :A2
    東京の本部：POS サーバー 172.16.1.10・2001:db8:100:1::10（:B0）・ログサーバー .20・::20（:B2）・決済中継サーバー .30・::30（:B3）

  アクセススイッチの設定（抜き出し）
    vlan dot1q tag native / mac address-table notification threshold limit 80
    errdisable recovery cause psecure-violation / errdisable recovery interval 600
    interface Gi1/0/1 … description POS-REGI-1 / switchport mode access / switchport access vlan 10 / switchport nonegotiate
                         switchport port-security / switchport port-security mac-address sticky / storm-control broadcast level 1.00
    interface Gi1/0/2 … description PAY-TERM-1 / switchport access vlan 20 / switchport protected / （ほかは Gi1/0/1 と同じ）
    interface range Gi1/0/3 - 47 … description UNUSED / switchport mode access / switchport access vlan 999 / switchport nonegotiate / shutdown
    interface Gi1/0/48 … switchport mode trunk / switchport nonegotiate / switchport trunk native vlan 999 / switchport trunk allowed vlan 10,20,99
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const PSEC = { label: "Cisco「Port Security」（Catalyst 9300、IOS XE 17.9。最大数・違反モード・スティッキー・エージング・dynamic のポートでは使えない）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/port_security.html" };
const TRAFFIC = { label: "Cisco「Configuring Port-Based Traffic Control」（Catalyst 9300、IOS XE 17.9。ストーム制御・保護ポート・ポートのブロック）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_port_based_traffic_control.html" };
const TRUNK = { label: "Cisco「Configuring VLAN Trunks」（Catalyst 9300、IOS XE 17.9。既定の dynamic auto・DTP のモード・nonegotiate・ネイティブ VLAN）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/vlan/b_179_vlan_9300_cg/configuring_vlan_trunks.html" };
const VLANS = { label: "Cisco「Configuring VLANs」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/vlan/b_179_vlan_9300_cg/configuring_vlans.html" };
const PVLAN = { label: "Cisco「Configuring Private VLANs」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/vlan/b_179_vlan_9300_cg/configuring_private_vlans.html" };
const MACTBL = { label: "Cisco「Administering the Device」（Catalyst 9300、IOS XE 17.9。MAC アドレステーブルのエージング既定 300 秒・通知）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sys_mgmt/b_179_sys_mgmt_9300_cg/administering_the_device.html" };
const PCI = { label: "PCI Security Standards Council「PCI DSS」（v4.0／v4.0.1。要件 1 のネットワークの管理、要件 11.4.5 の分離の侵入テスト）", href: "https://www.pcisecuritystandards.org/standards/pci-dss/" };
const PCISEG = { label: "PCI SSC「Guidance for PCI DSS Scoping and Network Segmentation」（2017年、分離は必須ではないが強く勧める・分離で対象範囲を狭める）", href: "https://listings.pcisecuritystandards.org/documents/Guidance-PCI-DSS-Scoping-and-Segmentation_v1_1.pdf" };
const IEEE1Q = { label: "IEEE SA「IEEE 802.1Q-2022（Bridges and Bridged Networks）」", href: "https://standards.ieee.org/ieee/802.1Q/10323/" };

export default {
  id: "portsec",
  order: 90,
  title: "那覇のコンビニの店舗で、レジと決済端末のポートにポートセキュリティをかけ、誰かが持ち込んだノート PC をつないでも止まる",
  lead: "レジは店舗のアクセススイッチを通って、東京の本部の POS サーバーへ売上を送る。スイッチは MAC アドレステーブルで宛先のポートを選び、ポートセキュリティでポートごとに使ってよい MAC を決めておく。閉店後に誰かがレジのケーブルを抜いてノート PC をつなぐと、最初のフレームで違反になりポートが err-disabled で止まる。使わないポートの止め方、ネイティブ VLAN と DTP（VLAN ホッピングの対策）、MAC フラッディング、保護ポート・プライベート VLAN・ストーム制御まで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "counter", label: "那覇の店舗（レジカウンター）", place: "okinawa", line: 0 },
    { id: "backyard", label: "店舗のバックヤード（スイッチとルーター）", place: "okinawa", line: 0 },
    { id: "hqdc", label: "東京の本部のデータセンター", place: "tokyo", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（店舗は那覇、本部は東京・大手町あたり。店舗と本部は通信事業者の IP-VPN でつなぐ） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "コンビニの店舗（レジ・決済端末・スイッチ）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "本部のデータセンター（POS サーバー・ログ）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。店舗の IP-VPN は海底ケーブルと基幹回線を通って東京へ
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
    PSEC, TRAFFIC, TRUNK, VLANS, PVLAN, MACTBL, PCI, PCISEG, IEEE1Q,
    RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(2131, "DHCP"), RFC(5424, "syslog"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(4291, "IPv6 のアドレス"), RFC(9293, "TCP"), RFC(8446, "TLS 1.3"), RFC(7042, "IANA の MAC アドレスの例"),
  ],
  devices: [
    /* ---------------- レジカウンター ---------------- */
    {
      id: "pos", l: "レジ", full: "POS レジ（VLAN 10・Gi1/0/1）", zone: "counter", col: 0, row: 0, icon: "cash-register", t: "POSシステム",
      r: "守られる側。売上を東京の本部の POS サーバーへ送る。スイッチの Gi1/0/1 で使ってよい MAC は、このレジの1つだけ。",
      c: [
        {
          id: "pos-mac", l: "MACアドレス", t: "MAC アドレス", ly: "L2", v: "00:00:5E:00:53:11",
          r: "フレームの送信元に入る値。スイッチはこれで表を作り、ポートセキュリティはこれで「許された機器か」を見分ける。",
          rel: ["sw-sticky", "sw-learn"],
          c: [
            { id: "pos-oui", l: "OUI", ly: "L2", v: "00:00:5E", r: "上位24ビットは作った会社の番号。ここでは文書用の例の値。値は書き換えられるので、MAC だけで本人とは言い切れない。" },
            { id: "pos-srcmac", l: "送信元MACアドレス", t: "送信元 MAC アドレス", ly: "L2", r: "スイッチは受けたフレームのこの欄を見て「この MAC は Gi1/0/1 の先」と覚える。" },
          ],
        },
        {
          id: "pos-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.10.10.21/24", v6: "2001:db8:10:10::21/64",
          r: "レジ用の VLAN 10 の住所。決済端末とは別のサブネットなので、行き来はルーターを通るしかない。",
          c: [
            { id: "pos-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "宛先の 172.16.1.10 は外なので、ゲートウェイへ送る。" },
            { id: "pos-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.10.10.1", v6: "fe80::1", r: "店舗ルーターのサブインタフェース。この MAC を ARP（IPv6 は近隣探索）で調べる。", rel: ["rt-subif"] },
            { id: "pos-slaac", l: "SLAAC", tc: ["ccna"], ly: "L3", ip: 6, r: "ルーターの RA のプレフィックス 2001:db8:10:10::/64 から住所を作る。", rel: ["rt-ra"] },
            { id: "pos-lla", l: "リンクローカルアドレス", t: false, d: "IPv6 で、同じリンクの中だけで使うアドレス。fe80::/10 の範囲で、インタフェースごとに必ず1つ持つ。", s: [RFC(4291, "IPv6 のアドレス")], ly: "L3", ip: 6, v: "fe80::11", r: "RS・NS・NA はこの住所で出す。" },
            { id: "pos-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:10:10::21", r: "本部の POS サーバーへはこの住所で送る。IPv6 では NAT がない。" },
          ],
        },
        {
          id: "pos-arp", l: "ARP", tc: ["ccna"], ly: "L2", ip: 4,
          r: "ゲートウェイ 10.10.10.1 の MAC を尋ねる。リクエストはブロードキャストなので、スイッチは VLAN 10 の全ポートへ出す。",
          rel: ["sw-flood"],
          c: [
            { id: "pos-bcast", l: "ブロードキャストアドレス", full: "ブロードキャストアドレス（MAC）", t: false, d: "全ビットが 1 の宛先 MAC アドレス FF:FF:FF:FF:FF:FF。同じ LAN（VLAN）の全部の機器が受け取る。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }, RFC(826, "ARP")], ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "同じ VLAN の全員に届く宛先。VLAN 20 の決済端末には届かない。" },
            { id: "pos-arpcache", l: "ARP キャッシュ", ly: "L2", v: "10.10.10.1 → 00:00:5E:00:53:01", r: "覚えた対応。次からは ARP を省いてルーター宛てに送る。" },
          ],
        },
        {
          id: "pos-nd", l: "近隣探索", tc: ["ccna"], ly: "L3", ip: 6,
          r: "IPv6 には ARP がなく、ICMPv6 でゲートウェイ fe80::1 の MAC を調べる。",
          c: [
            { id: "pos-nsna", l: "近隣要請と近隣広告", ly: "L3", r: "NS は要請ノードマルチキャスト宛て。スイッチは表にないマルチキャストとして VLAN 10 にフラッディングする。" },
            { id: "pos-ncache", l: "近隣キャッシュ", tc: ["ccna"], ly: "L3", v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 の ARP キャッシュにあたる表。" },
          ],
        },
        {
          id: "pos-tcp", l: "TCP", tc: ["ccna"], ly: "L4", v: "50000 → 443",
          r: "売上は HTTPS で本部の POS サーバーへ送る。まず TCP の接続を作る。",
          rel: ["srv-https"],
          c: [
            { id: "pos-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK。スイッチはこの間に行き帰りの MAC を覚え、以後はフラッディングしない。" },
            { id: "pos-tls", l: "TLS", tc: ["ccna"], ly: "TLS", r: "売上の中身は暗号化する。とはいえ L2 で盗み見られる道を残さないのが、このシナリオのスイッチの守り。" },
          ],
        },
        {
          id: "pos-frame", l: "イーサネットフレーム", ly: "L2",
          r: "レジが出すのはタグなしのフレーム。どの VLAN かはスイッチのポートの設定で決まる。",
          c: [
            { id: "pos-mtu", l: "MTU", tc: ["ccna"], ly: "L2", v: "1500 バイト", r: "トランクでタグ 4 バイトが足されても、中身の上限は変わらない。" },
            { id: "hdr-eth", hdr: "eth" },
          ],
        },
      ],
    },
    {
      id: "payterm", l: "決済端末", full: "カードの決済端末（VLAN 20・Gi1/0/2）", zone: "counter", col: 0, row: 2, icon: "credit-card", t: false,
      d: "クレジットカードや電子マネーを読み取り、決済の要求を決済のネットワークへ送る端末。カード会員データを扱う。",
      s: [PCI],
      r: "いちばん守りたい機器。レジとは別の VLAN 20 に入れ、ポートセキュリティと保護ポートで隣とも切り離す。",
      c: [
        { id: "pay-mac", l: "MACアドレス", t: "MAC アドレス", ly: "L2", v: "00:00:5E:00:53:12", r: "Gi1/0/2 のスティッキーのセキュア MAC。端末を交換すると値が変わるので、ポートの設定も直す。", rel: ["sw-sticky"] },
        { id: "pay-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.10.20.31/24", v6: "2001:db8:10:20::31/64", r: "VLAN 20 の住所。店舗ルーターの ACL で、本部の決済中継サーバーにしか出られない。", rel: ["rt-acl"] },
        { id: "pay-vlan", l: "VLAN", ly: "L2", v: "20（決済端末だけ）", r: "レジや持ち込みの機器と同じブロードキャストドメインに置かない。" },
        {
          id: "pay-cde", l: "カード会員データ環境（CDE）", t: false, ly: "L7",
          d: "PCI DSS の言葉で、カード会員データや機密の認証データを保存・処理・送信する人・処理・技術のまとまり。そこにつながる機器も対象になる。",
          s: [PCI, PCISEG],
          r: "決済端末と VLAN 20 がこれにあたる。分けておくほど、守りと審査の対象が小さくなる。",
          c: [
            { id: "pay-pcidss", l: "PCI DSS", ly: "L7", v: "v4.0.1", r: "カード情報を扱う事業者が守るセキュリティの基準。要件 1 がネットワークの管理と CDE への通信の制限。" },
            {
              id: "pay-seg", l: "ネットワークの分離", t: false, ly: "L3",
              d: "PCI DSS で、CDE をそれ以外のネットワークから切り離すこと。基準としては必須ではないが強く勧められ、分離すれば審査の対象範囲を狭められる。",
              s: [PCISEG, PCI],
              r: "VLAN 20 と店舗ルーターの ACL で分ける。分離に頼るなら、それが効いているかを確かめ続ける。",
            },
            { id: "pay-pentest", l: "ペネトレーションテスト", ly: "L7", v: "要件 11.4.5：年1回以上と変更のあと", r: "分離に頼るなら、その仕組みを侵入テストで確かめる。VLAN ホッピングが通らないかもここで見る。" },
          ],
        },
        { id: "pay-tls", l: "TLS", full: "TLS（決済の通信）", tc: ["ccna"], ly: "TLS", r: "決済の要求は暗号化して本部の決済中継サーバーへ送る。" },
      ],
    },
    {
      id: "laptop", l: "持ち込みのPC", full: "閉店後に持ち込まれたノート PC", zone: "counter", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "店の機器ではない私物や外部の人のノート PC。レジのケーブルを抜いたり、空いている壁のポートを探したりしてつなぐ。",
      s: [PSEC],
      r: "止められる側。レジの Gi1/0/1 に差し替えるが、最初のフレームで違反になる。VLAN ホッピングや MAC フラッディングも試せない。",
      c: [
        { id: "lap-mac", l: "MACアドレス", t: "MAC アドレス", ly: "L2", v: "00:00:5E:00:53:66", r: "スティッキーで覚えたレジの :11 と違うので、最大数 1 のポートでは違反になる。" },
        { id: "lap-spoof", l: "MAC スプーフィング", ly: "L2", r: "レジの MAC を名乗れば違反にならない。ポートセキュリティだけでは防げず、802.1X（nac）と組み合わせる理由になる。" },
        {
          id: "lap-macof", l: "MAC フラッディング", ly: "L2", v: "送信元 MAC を毎回変えて大量に送る",
          r: "スイッチの MAC アドレステーブルを埋め、同じ VLAN の通信を全部ばらまかせて盗み見る攻撃。",
          rel: ["sw-overflow"],
          c: [
            { id: "lap-sniff", l: "盗聴", ly: "L2", r: "表があふれてフラッディングされたレジの通信を、PC が受け取って読む。" },
            { id: "lap-mitm", l: "中間者攻撃", tc: ["ccna"], ly: "L2", r: "盗み見るだけでなく、間に入って書き換える攻撃へ進む入口になる。" },
          ],
        },
        {
          id: "lap-hop", l: "VLANホッピング", ly: "L2",
          r: "自分の VLAN から決済端末の VLAN 20 へ飛び移ろうとする。手口は2つ。",
          rel: ["sw-hopdef"],
          c: [
            {
              id: "lap-swspoof", l: "スイッチスプーフィング", ly: "L2",
              r: "PC が DTP を話してスイッチのふりをし、トランクを結ばせて全部の VLAN に入る。",
              c: [
                { id: "lap-dtp", l: "DTP", tc: ["ccna"], ly: "L2", v: "宛先 01:00:0C:CC:CC:CC", r: "Cisco 独自のトランクの交渉。PC から送れば、相手のポートが交渉に応じるかを試せる。" },
                { id: "lap-desirable", l: "dynamic desirable", ly: "L2", r: "PC が名乗る「トランクにしたい」の申し出。相手が dynamic auto ならトランクがそろう。" },
              ],
            },
            {
              id: "lap-dbltag", l: "ダブルタギング", ly: "L2",
              r: "外側にネイティブ VLAN、内側に目標の VLAN 20 のタグを付けて送る。1台目が外側を外し、次の機器が内側を読むことをねらう片道の攻撃。",
              c: [{ id: "lap-tags", l: "802.1Q タグ", ly: "L2", v: "外側 VID 1・内側 VID 20", r: "既定のネイティブ VLAN 1 を当て推量で外側に入れる。" }],
            },
          ],
        },
        { id: "lap-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4, v: "UDP 68 → 67", r: "つないだ PC がまず出すフレーム。送信元 MAC :66 のこれが、違反の引き金になる。" },
        { id: "lap-rs", l: "ルーター要請", ly: "L3", ip: 6, v: "fe80::66 → ff02::2", r: "IPv6 では RS が最初のフレームになることが多い。中身に関係なく、送信元 MAC で違反になる。" },
      ],
    },

    /* ---------------- バックヤード ---------------- */
    {
      id: "accsw", l: "アクセススイッチ", full: "店舗のアクセススイッチ（L2 スイッチ）", zone: "backyard", col: 0, row: 1, icon: "network", t: "L2 スイッチ",
      r: "このシナリオの主役。どの MAC がどのポートにいるかを覚えて中継し、ポートごとに使ってよい MAC と VLAN を決めて、知らない機器をポートの入口で止める。",
      c: [
        {
          id: "sw-mactable", l: "MACアドレステーブル", t: "MAC アドレステーブル", tc: ["ccna"], ly: "L2", v: "show mac address-table",
          r: "送信元 MAC・VLAN・ポートの組を覚える表。宛先 MAC を引いて、出すポートを1つに決める。",
          c: [
            {
              id: "sw-learn", l: "MACアドレスの学習", t: "MAC アドレスの学習", ly: "L2", v: "00:00:5E:00:53:11・VLAN 10・Gi1/0/1",
              r: "フレームを受けるたびに送信元 MAC を見て、行を足すか時間を新しくする。",
              c: [
                { id: "sw-dynaddr", l: "動的アドレス", ly: "L2", r: "フレームから覚えた行。使われなければエージングで消える。" },
                { id: "sw-staticaddr", l: "静的アドレス", ly: "L2", r: "手で入れた行。エージングしない。ポートセキュリティのセキュア MAC も表では STATIC の行として出る。" },
                { id: "sw-vlantable", l: "VLAN ごとのテーブル", ly: "L2", r: "同じ MAC でも VLAN が違えば別の行。レジの VLAN 10 と決済の VLAN 20 の行は混ざらない。" },
                { id: "sw-macmove", l: "MAC の移動", ly: "L2", r: "同じ MAC が別のポートから来ると行のポートが書きかわる。ポートセキュリティを入れたポートでは、セキュア MAC が別のセキュアポートに来ると違反になる。", c: [
                  { id: "sw-movenotif", l: "mac address-table notification mac-move", ly: "L2", r: "移動のたびに SNMP で知らせる。レジの MAC を名乗った機器が別のポートに現れたら気づける。" },
                ] },
              ],
            },
            {
              id: "sw-aging", l: "エージングタイム", tc: ["ccna"], ly: "L2", v: "300 秒（既定）",
              r: "この間フレームが来ない動的な行は消す。消えた MAC 宛てのフレームは、覚え直すまでフラッディングされる。",
              c: [
                { id: "sw-agingcmd", l: "mac address-table aging-time", ly: "L2", v: "mac address-table aging-time 300", r: "表のエージングの秒数を変えるコマンド。ポートセキュリティのエージング（分で決める）とは別物。" },
                { id: "sw-clearmac", l: "clear mac address-table dynamic", ly: "L2", r: "動的な行を今すぐ消す。セキュア MAC は消えないので、ポートセキュリティの値を消すには clear port-security を使う。" },
              ],
            },
            {
              id: "sw-flood", l: "フラッディング", tc: ["ccna"], ly: "L2",
              r: "宛先が表にないフレームやブロードキャストを、受けたポート以外の同じ VLAN の全ポートへ出す。",
              c: [
                { id: "sw-unknown", l: "未知ユニキャスト", ly: "L2", r: "宛先 MAC が表にないユニキャスト。エージングの直後や、表があふれたときに増える。" },
                { id: "sw-known", l: "既知ユニキャスト", ly: "L2", r: "表にある宛先。そのポートにだけ出すので、ほかの端末には届かない。" },
                { id: "sw-bdomain", l: "ブロードキャストドメイン", tc: ["ccna"], ly: "L2", r: "フラッディングが届く範囲。VLAN ごとに分かれるので、レジの ARP は決済端末に届かない。" },
              ],
            },
            {
              id: "sw-cam", l: "CAM テーブル", ly: "L2",
              r: "MAC アドレステーブルを入れておく高速なメモリー。行の数に上限がある。",
              c: [
                { id: "sw-overflow", l: "MAC アドレステーブルのあふれ", ly: "L2", r: "満杯になると新しい MAC を覚えられず、その宛てのフレームはフラッディングされ続ける。スイッチがハブのようになる。" },
                { id: "sw-showmac", l: "show mac address-table", ly: "L2", v: "0000.5e00.5311  STATIC  Gi1/0/1", r: "VLAN・MAC・種類・ポートの表を出す。どのポートに何がいるかの基本の確かめ。" },
                { id: "sw-count", l: "show mac address-table count", ly: "L2", r: "表の行の数と空きを出す。1つのポートに何千もの行があれば攻撃を疑う。" },
                { id: "sw-threshold", l: "mac address-table notification threshold", ly: "L2", v: "limit 80（%）", r: "表の使用率が決めた割合を超えたら SNMP で知らせる。" },
              ],
            },
          ],
        },
        {
          id: "sw-psec", l: "ポートセキュリティ", tc: ["ccna"], ly: "L2", v: "switchport port-security",
          r: "ポートごとに使ってよい MAC の数と値を決め、ほかの MAC のフレームを入口で止める。既定では無効。",
          c: [
            { id: "sw-access", l: "switchport mode access", ly: "L2", r: "既定の dynamic auto のポートにはポートセキュリティを入れられない。まずアクセスポートに固定する。" },
            { id: "sw-max", l: "最大数", ly: "L2", v: "1（既定）", r: "レジのポートも決済端末のポートも1台だけ。2台目の MAC が来たら違反。" },
            {
              id: "sw-securemac", l: "セキュア MAC アドレス", ly: "L2",
              r: "このポートで使ってよいと決まった MAC。決め方が3通りある。",
              c: [
                { id: "sw-staticmac", l: "静的セキュア MAC アドレス", ly: "L2", v: "switchport port-security mac-address 0000.5e00.5311", r: "手で書く。台帳と1台ずつ合わせる手間がかかる。" },
                { id: "sw-dynmac", l: "動的セキュア MAC アドレス", ly: "L2", r: "来たフレームから自動で覚える。リンクが切れると消えるので、ケーブルを差し替えると別の機器でも通ってしまう。" },
                { id: "sw-sticky", l: "スティッキー学習", ly: "L2", v: "switchport port-security mac-address sticky", r: "最初に来た MAC を覚えて running-config に書く。リンクが切れても残るので、差し替えた PC は通らない。" },
                { id: "sw-runcfg", l: "running-config と startup-config", ly: "L2", r: "スティッキーで書いた行は保存（write memory）しないと再起動で消え、次に来た機器を覚えてしまう。" },
              ],
            },
            {
              id: "sw-viol", l: "セキュリティ違反", ly: "L2",
              r: "最大数まで覚えたあとに知らない MAC が来たこと。違反モードで動きが変わる。",
              c: [
                { id: "sw-protect", l: "protect", tc: ["ccna"], ly: "L2", r: "知らない MAC のフレームを黙って捨てる。数えず知らせないので、持ち込みに気づけない。" },
                { id: "sw-restrict", l: "restrict", tc: ["ccna"], ly: "L2", r: "捨てて違反カウンターを増やし、syslog と SNMP トラップで知らせる。ポートは止めない。" },
                { id: "sw-shut", l: "shutdown", tc: ["ccna"], ly: "L2", r: "既定。ポートを err-disabled にして丸ごと止める。レジのポートはこれ。" },
                { id: "sw-shutvlan", l: "shutdown vlan", ly: "L2", r: "違反した VLAN だけを止める。電話と PC が同じポートにいるときに使う。" },
                { id: "sw-vcount", l: "違反カウンター", ly: "L2", v: "Security Violation Count 1", r: "restrict と shutdown では増える。protect では増えない。" },
              ],
            },
            {
              id: "sw-psaging", l: "エージング時間", ly: "L2", v: "0（既定。エージングしない）",
              r: "セキュア MAC を決めた分数で消す。機器の入れ替えが多いポート向けで、スティッキーの MAC には使えない。",
              c: [{ id: "sw-abs", l: "absolute と inactivity", ly: "L2", r: "absolute は時間がたてば必ず消す（既定）。inactivity は通信が途切れたときだけ消す。" }],
            },
            {
              id: "sw-showps", l: "show port-security", ly: "L2", v: "show port-security interface Gi1/0/1",
              r: "ポートごとの最大数・今の数・違反の回数・違反モードを出す。",
              c: [{ id: "sw-status", l: "Port Status", ly: "L2", v: "Secure-shutdown・Last Source Address 0000.5e00.5366:10", r: "違反で止まったことと、最後に来た送信元 MAC（持ち込みの PC）が分かる。" }],
            },
          ],
        },
        {
          id: "sw-errdis", l: "err-disabled", tc: ["ccna"], ly: "L2",
          r: "守りに止められたポートの状態。リンクが落ちてランプが消え、レジからはケーブルが抜けたように見える。",
          c: [
            {
              id: "sw-errrec", l: "errdisable recovery", tc: ["ccna"], ly: "L2", v: "errdisable recovery cause psecure-violation",
              r: "原因ごとに有効にすると、時間がたったらポートを自動で戻す。既定は無効。",
              c: [
                { id: "sw-interval", l: "自動復旧の間隔", ly: "L2", v: "600 秒（既定は 300 秒）", r: "持ち込みの PC がつながったままなら、戻ってもすぐまた止まる。" },
                { id: "sw-cause", l: "errdisable の原因", ly: "L2", v: "psecure-violation", r: "どの守りが止めたかの名前。ストーム制御の shutdown や DTP のフラップも別の原因名になる。" },
              ],
            },
            { id: "sw-showerr", l: "show interfaces status err-disabled", ly: "L2", r: "止まっているポートと原因を一覧で出す。" },
            { id: "sw-showrec", l: "show errdisable recovery", ly: "L2", r: "どの原因で自動復旧が有効か、あと何秒で戻るかを出す。" },
            { id: "sw-noshut", l: "no shutdown", tc: ["ccna"], ly: "L2", r: "手で戻すときは shutdown → no shutdown。原因の機器を外してから。" },
          ],
        },
        {
          id: "sw-unused", l: "使わないポートの止め方", t: false, ly: "L2",
          d: "空いているスイッチのポートを、つないでも何も通らない状態にしておくこと。管理上の停止・使わない VLAN への割り当て・DTP の停止・説明の記入を組み合わせる。",
          s: [VLANS, TRUNK],
          r: "バックヤードの予備ポート Gi1/0/3〜47 は全部これ。PC をつないでもリンクが上がらない。",
          c: [
            { id: "sw-adminshut", l: "shutdown（使わないポート）", t: "shutdown と no shutdown", ly: "L2", v: "shutdown", r: "管理者がポートを止めておく。err-disabled と違って自動では戻らない。" },
            { id: "sw-parkvlan", l: "使わない VLAN", t: false, ly: "L2", v: "VLAN 999", d: "どの端末も使わず、ルーターにもつながない VLAN。使わないポートやネイティブ VLAN の置き場にする。", s: [VLANS, TRUNK], r: "うっかり no shutdown しても、行き止まりの VLAN にしか入れない。" },
            { id: "sw-desc", l: "ポートの説明", t: false, ly: "L2", v: "description POS-REGI-1・description UNUSED", d: "インタフェースに付ける自由な説明文（description コマンド）。show interfaces などに出る。", s: [VLANS], r: "どのポートに何がつながるはずかを書く。ログのポート名と台帳を突き合わせやすくなる。" },
          ],
        },
        {
          id: "sw-vlans", l: "VLAN", ly: "L2", v: "10 レジ・20 決済・99 管理・999 使わない",
          r: "1台のスイッチをいくつもの LAN に分ける。レジ・決済端末・管理・使わないポートを別々にする。",
          c: [
            { id: "sw-accport", l: "アクセスポート", ly: "L2", v: "Gi1/0/1 は VLAN 10、Gi1/0/2 は VLAN 20", r: "1つの VLAN だけに属し、タグなしで端末とやり取りする。" },
            { id: "sw-mgmtvlan", l: "管理VLAN", ly: "L2", v: "VLAN 99（10.10.99.2）", r: "スイッチ自身の住所を置く VLAN。端末の VLAN と分け、ログもここから送る。" },
            { id: "sw-showvlan", l: "show vlan brief", ly: "L2", r: "どのポートがどの VLAN にいるかを出す。予備ポートが VLAN 999 にあるかを確かめる。" },
            {
              id: "sw-hopdef", l: "VLANホッピング", full: "VLAN ホッピングの対策", ly: "L2",
              r: "端末のポートは access 固定と nonegotiate、トランクのネイティブ VLAN はどこにも使わない番号にして、飛び移る道をふさぐ。",
              rel: ["lap-hop"],
            },
          ],
        },
        {
          id: "sw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/48（店舗ルーターへ）",
          r: "VLAN 10・20・99 をまとめて店舗ルーターへ運ぶ。フレームに 802.1Q のタグを付けて VLAN を見分ける。",
          c: [
            { id: "sw-dot1q", l: "IEEE 802.1Q", ly: "L2", v: "TPID 0x8100・VID 10", r: "レジのフレームはトランクに出るとき VID 10 のタグが付き、ルーターのサブインタフェース .10 に入る。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] },
            {
              id: "sw-native", l: "ネイティブVLAN", ly: "L2", v: "switchport trunk native vlan 999",
              r: "タグを付けずに運ぶ VLAN。既定の 1 のままだと、ダブルタギングの外側のタグに使われる。",
              c: [
                { id: "sw-nativecmd", l: "switchport trunk native vlan", ly: "L2", v: "999", r: "トランクのネイティブ VLAN を決める。既定の 1 から、どこにも使わない番号に変える。" },
                { id: "sw-tagnative", l: "vlan dot1q tag native", ly: "L2", r: "ネイティブ VLAN のフレームにもタグを付ける。外側のタグを外して内側が表に出る、ということが起きない。" },
                { id: "sw-mismatch", l: "ネイティブVLANの不一致", ly: "L2", r: "両端で番号が違うと、タグなしのフレームが別の VLAN に入る。スイッチを増やしてトランクでつなぐときは、両端を 999 にそろえる。", rel: ["rt-native"], c: [
                  { id: "sw-cdp", l: "CDP", tc: ["ccna"], ly: "L2", v: "%CDP-4-NATIVE_VLAN_MISMATCH", r: "Cisco のスイッチどうしなら、CDP が両端のネイティブ VLAN を比べ、違えばログで知らせる。" },
                ] },
              ],
            },
            { id: "sw-allowed", l: "許可VLANリスト", ly: "L2", v: "switchport trunk allowed vlan 10,20,99", r: "既定は全部（1〜4094）。使う VLAN だけに絞り、1 と 999 は運ばない。" },
            { id: "sw-showtrunk", l: "show interfaces trunk", ly: "L2", r: "トランクになっているポート・ネイティブ VLAN・許可 VLAN を出す。知らないトランクがないかもここで見る。" },
          ],
        },
        {
          id: "sw-dtp", l: "DTP", tc: ["ccna"], ly: "L2",
          r: "隣とトランクにするかを自動で交渉する仕組み。端末のポートでは止めておく。",
          c: [
            { id: "sw-showifsw", l: "show interfaces switchport", ly: "L2", v: "Administrative Mode: static access・Negotiation of Trunking: Off", r: "ポートが access に固定され、DTP が止まっているかを1つずつ確かめる。" },
            { id: "sw-dynauto", l: "dynamic auto", ly: "L2", r: "Catalyst のポートの既定。相手が desirable ならトランクになるので、PC の DTP でトランクを結ばされる。" },
            { id: "sw-modetrunk", l: "switchport mode trunk", ly: "L2", r: "ルーターへの Gi1/0/48 は交渉に頼らず trunk に固定し、nonegotiate で DTP も止める。" },
            { id: "sw-nonego", l: "switchport nonegotiate", ly: "L2", r: "DTP のフレームを送らない。access か trunk に固定したポートでだけ使える。" },
          ],
        },
        {
          id: "sw-storm", l: "ストーム制御", tc: ["ccna"], ly: "L2", v: "storm-control broadcast level 1.00",
          r: "ポートに入るブロードキャストなどが帯域の決めた割合を超えたら、下がるまでその種類を捨てる。既定は無効。",
          c: [
            { id: "sw-bstorm", l: "ブロードキャストストーム", tc: ["ccna"], ly: "L2", r: "持ち込みの機器のループや攻撃で、ブロードキャストが VLAN にあふれること。レジの通信まで詰まる。" },
            { id: "sw-trap", l: "SNMP トラップ", tc: ["ccna"], ly: "L7", r: "action trap でしきい値超えを知らせる。action shutdown ならポートを err-disabled にする。" },
            { id: "sw-portblock", l: "ポートのブロック", ly: "L2", r: "そのポートへ未知ユニキャストや未知マルチキャストをフラッディングしない。決済端末のポートで、関係ないフレームを出さない。" },
          ],
        },
        {
          id: "sw-pvlan", l: "プライベート VLAN", tc: ["ccna"], ly: "L2",
          r: "1つの VLAN の中で、端末どうしの L2 の行き来を止める仕組み。決済端末が何台もある店舗の別案。",
          c: [
            { id: "sw-isolated", l: "isolated ポート", ly: "L2", r: "promiscuous ポートとだけ話せる。決済端末どうしは届かない。" },
            { id: "sw-promisc", l: "promiscuous ポート", ly: "L2", r: "全部の端末と話せるポート。ルーター（ゲートウェイ）につなぐ。" },
            { id: "sw-community", l: "community ポート", ly: "L2", r: "同じコミュニティの端末どうしと promiscuous ポートだけに届く。" },
            { id: "sw-protected", l: "保護ポート", tc: ["ccna"], ly: "L2", v: "switchport protected", r: "このスイッチの中で、保護ポートどうしの転送を止める手軽な版。Gi1/0/2 と Gi1/0/4 の決済端末は直接届かない。" },
          ],
        },
        {
          id: "sw-log", l: "syslog", tc: ["ccna"], ly: "L7", v: "logging host 172.16.1.20",
          r: "違反や err-disabled を東京の本部のログサーバーへ送る。店舗に管理者がいなくても気づける。",
          rel: ["log-server"],
          c: [
            { id: "sw-pslog", l: "PSECURE_VIOLATION", t: false, ly: "L7", v: "%PORT_SECURITY-2-PSECURE_VIOLATION", d: "Cisco のスイッチでポートセキュリティの違反が起きたときの syslog。違反した MAC アドレスとポートが入る。", s: [PSEC], r: "続けて %PM-4-ERR_DISABLE（psecure-violation）が出て、ポートが止まったことが分かる。" },
            { id: "sw-showlog", l: "show logging", tc: ["ccna"], ly: "L7", r: "スイッチの中に残るログを見る。本部に届かなかったときの確かめに使う。" },
          ],
        },
      ],
    },
    {
      id: "strt", l: "店舗ルーター", full: "店舗ルーター（VLAN 間のゲートウェイと IP-VPN の出口）", zone: "backyard", col: 1, row: 1, icon: "router", t: false,
      d: "店舗の LAN と本部を結ぶルーター。トランクでスイッチとつなぎ、VLAN ごとのサブインタフェースでゲートウェイになる。",
      s: [VLANS],
      r: "レジと決済端末の出口。VLAN どうしの行き来と、本部へ出る通信を ACL で絞る。",
      c: [
        {
          id: "rt-subif", l: "サブインタフェース", ly: "L3", v4: "Gi0/0/1.10 10.10.10.1・.20 10.10.20.1", v6: "fe80::1（各 VLAN）",
          r: "トランクの上で VLAN ごとに1つずつ作るゲートウェイ。",
          c: [
            { id: "rt-intervlan", l: "VLAN間ルーティング", ly: "L3", r: "レジと決済端末の行き来は必ずここを通るので、ACL で止められる。" },
            { id: "rt-native", l: "native キーワード", ly: "L2", r: "サブインタフェースに付けるとタグなしのフレームを受け持つ。この店舗では使わない。.10・.20・.99 は全部タグ付きで受け、タグなしで来たフレームには行き先がない。" },
            { id: "rt-ra", l: "RA", tc: ["ccna"], ly: "L3", ip: 6, v: "2001:db8:10:10::/64", r: "VLAN 10 にプレフィックスを知らせる。" },
          ],
        },
        { id: "rt-acl", l: "ACL", tc: ["ccna"], ly: "L3", v: "VLAN 20 → 172.16.1.30 の TCP 443 だけ許可", r: "決済端末の VLAN 20 からは決済中継サーバー宛てしか通さない。PCI DSS の要件 1 の、CDE への通信の制限にあたる。", c: [
          { id: "rt-deny", l: "暗黙の deny", ly: "L3", r: "許可の行に当たらない通信は、最後の見えない deny で全部捨てる。" },
        ] },
        { id: "rt-ipvpn", l: "IP-VPN", ly: "L3", r: "通信事業者の閉じた網で東京の本部とつなぐ。インターネットを通らない。" },
        { id: "rt-ttl", l: "TTL", tc: ["ccna"], ly: "L3", v: "64 → 63", r: "ルーターを通るたびに1減る（IPv6 はホップリミット）。スイッチは L2 なので減らさない。" },
      ],
    },

    /* ---------------- 東京の本部 ---------------- */
    {
      id: "hqrt", l: "本部ルーター", full: "本部の IP-VPN ルーター", zone: "hqdc", col: 0, row: 1, icon: "router", t: false,
      d: "本部のデータセンターで、全国の店舗からの IP-VPN を受けるルーター。",
      s: [VLANS],
      r: "店舗からのパケットをサーバーのセグメントへ渡す。MAC はここで付け替わる。",
      c: [
        { id: "hq-rtable", l: "ルーティングテーブル", tc: ["ccna"], ly: "L3", v4: "10.10.0.0/16 → IP-VPN", v6: "2001:db8:10::/48 → IP-VPN", r: "那覇の店舗の宛先は IP-VPN の側へ戻す。" },
        { id: "hq-hop", l: "ホップリミット", ly: "L3", ip: 6, v: "61", r: "IPv6 の TTL。IP-VPN の網の中のルーターの数だけ減っている。" },
      ],
    },
    {
      id: "possrv", l: "POSサーバー", full: "本部の POS サーバー", zone: "hqdc", col: 1, row: 0, icon: "server", t: false,
      d: "全店のレジから売上や在庫のデータを受け取り、集計するサーバー。",
      s: [RFC(8446, "TLS 1.3")],
      r: "レジの通信の行き先。店舗のスイッチで何が起きても、ここからは「レジが来なくなった」としか見えない。",
      c: [
        { id: "srv-https", l: "HTTPS", ly: "L7", v4: "172.16.1.10:443", v6: "[2001:db8:100:1::10]:443", r: "レジからの売上を TLS で受け取る。" },
        { id: "srv-addr", l: "IPアドレス", full: "POS サーバーの IP アドレス", t: "IP アドレス", ly: "L3", v4: "172.16.1.10", v6: "2001:db8:100:1::10", r: "レジの宛先。" },
      ],
    },
    {
      id: "logsrv", l: "ログサーバー", full: "本部の syslog サーバー（監視）", zone: "hqdc", col: 1, row: 2, icon: "report-search", t: "syslog サーバー",
      r: "全店のスイッチのログを集める。違反のログが来たら、監視の担当が店舗に電話する。",
      c: [
        { id: "log-server", l: "syslog のポート", ly: "L4", v: "UDP 514", r: "スイッチは UDP 514 番でログを送る。届いたかの確認はない。" },
        { id: "log-mgr", l: "SNMP マネージャー", ly: "L7", r: "同じ監視のサーバーで、ポートセキュリティやストーム制御の SNMP トラップも受ける。" },
        { id: "log-sev", l: "重大度レベル", ly: "L7", v: "2（critical）", r: "PSECURE_VIOLATION は重大度 2。しきい値を決めて、すぐ知らせるログを選ぶ。" },
      ],
    },
    {
      id: "paygw", l: "決済中継サーバー", full: "本部の決済中継サーバー", zone: "hqdc", col: 1, row: 1, icon: "arrows-exchange", t: false,
      d: "店舗の決済端末から要求を受け、カード会社などの決済のネットワークへ取り次ぐサーバー。",
      s: [PCI],
      r: "VLAN 20 の決済端末が通ってよい、ただ1つの行き先。",
      c: [
        { id: "gw-addr", l: "IPアドレス", full: "決済中継サーバーの IP アドレス", t: "IP アドレス", ly: "L3", v4: "172.16.1.30", v6: "2001:db8:100:1::30", r: "店舗ルーターの ACL はこの宛ての TCP 443 だけを通す。" },
      ],
    },
  ],
  links: [["pos", "accsw"], ["payterm", "accsw"], ["laptop", "accsw"], ["accsw", "strt"], ["strt", "hqrt"], ["hqrt", "possrv"], ["hqrt", "logsrv"], ["hqrt", "paygw"]],

  steps: [
    { t: "開店前、レジを Gi1/0/1 につなぐ。ポートは access に固定で VLAN 10、DTP は止めてある。最初のフレームでポートセキュリティが送信元 00:00:5E:00:53:11 をスティッキーで覚え、running-config に書く。MAC アドレステーブルにも VLAN 10・Gi1/0/1 の行ができる。", path: ["pos", "accsw"], on: ["pos-mac", "pos-srcmac", "sw-access", "sw-psec", "sw-max", "sw-sticky", "sw-runcfg", "sw-learn", "sw-staticaddr", "sw-desc"] },
    { t: "決済端末を Gi1/0/2 につなぐ。こちらは VLAN 20 で、同じくスティッキーで :12 を覚える。保護ポートなので、もう1台の決済端末（Gi1/0/4）とは直接届かない。", path: ["payterm", "accsw"], on: ["pay-mac", "pay-vlan", "sw-accport", "sw-sticky", "sw-protected", "sw-vlantable"] },
    { ip: 4, t: "レジがゲートウェイ 10.10.10.1 の MAC を ARP のブロードキャストで尋ねる。スイッチは VLAN 10 のポートとトランクだけにフラッディングし、トランクでは VID 10 のタグを付ける。VLAN 20 の決済端末には届かない。", path: ["pos", "accsw", "strt"], pk: [
      { seg: ["pos", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:11", "VLAN": "なし（アクセスポートで VLAN 10 に入る）", "ARP": "10.10.10.1 の MAC は？" },
      { seg: ["accsw", "strt"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:11", "VLAN": "10（802.1Q タグ）", "ARP": "10.10.10.1 の MAC は？", note: "MAC は変わらない。トランクに出るときだけ VID 10 のタグが差し込まれる。" },
    ], on: ["pos-arp", "pos-bcast", "sw-flood", "sw-bdomain", "sw-trunk", "sw-dot1q", "rt-subif"] },
    { ip: 4, t: "ルーターが ARP リプライを返す。スイッチは「:01 は VLAN 10・Gi1/0/48 の先」と覚え、宛先 :11 は表にあるので Gi1/0/1 にだけ出す（既知ユニキャスト）。", path: ["strt", "accsw", "pos"], on: ["pos-arpcache", "sw-learn", "sw-dynaddr", "sw-known"] },
    { ip: 6, t: "ルーターが RA でプレフィックスを知らせ、レジは SLAAC で 2001:db8:10:10::21 を作る。fe80::1 の MAC を近隣要請で尋ね、近隣広告で答えをもらう。", path: ["strt", "accsw", "pos", "accsw", "strt"], on: ["rt-ra", "pos-slaac", "pos-lla", "pos-nd", "pos-nsna", "pos-ncache", "sw-flood"] },
    { ip: 4, t: "レジが本部の POS サーバー 172.16.1.10 の 443 番へ TCP の SYN を送る。スイッチではタグが付くだけで、ルーターを越えると MAC が付け替わり TTL が減る。", path: ["pos", "accsw", "strt", "hqrt", "possrv"], pk: [
      { seg: ["pos", "accsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "10.10.10.21", dip: "172.16.1.10", ttl: "64", sport: "50000", dport: "443", "VLAN": "なし" },
      { seg: ["accsw", "strt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "10.10.10.21", dip: "172.16.1.10", ttl: "64", sport: "50000", dport: "443", "VLAN": "10", note: "L2 スイッチは MAC も TTL も変えない。トランクで VID 10 のタグが付くだけ。" },
      { seg: ["strt", "hqrt"], sip: "10.10.10.21", dip: "172.16.1.10", ttl: "63", sport: "50000", dport: "443", "VLAN": "なし（IP-VPN の網）", note: "店舗ルーターがタグを外してルーティングし、TTL を1減らす。網の中の MAC は事業者の機器のものなので省く。" },
      { seg: ["hqrt", "possrv"], dmac: "00:00:5E:00:53:B0", smac: "00:00:5E:00:53:A2", sip: "10.10.10.21", dip: "172.16.1.10", ttl: "61", sport: "50000", dport: "443", note: "IP-VPN の網と本部ルーターの分だけ TTL が減る。MAC は本部の LAN のものに付け替わる。" },
    ], on: ["pos-tcp", "pos-3way", "pos-gw", "pos-mask", "sw-known", "sw-dot1q", "rt-subif", "rt-ttl", "rt-ipvpn", "srv-https"] },
    { ip: 6, t: "IPv6 でも同じ。送信元 2001:db8:10:10::21 から 2001:db8:100:1::10 の 443 番へ SYN を送る。NAT はなく、変わるのは MAC・タグ・ホップリミットだけ。", path: ["pos", "accsw", "strt", "hqrt", "possrv"], pk: [
      { seg: ["pos", "accsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "2001:db8:10:10::21", dip: "2001:db8:100:1::10", ttl: "64", sport: "50000", dport: "443", "VLAN": "なし" },
      { seg: ["accsw", "strt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "2001:db8:10:10::21", dip: "2001:db8:100:1::10", ttl: "64", sport: "50000", dport: "443", "VLAN": "10", note: "トランクで VID 10 のタグが付くだけ。" },
      { seg: ["strt", "hqrt"], sip: "2001:db8:10:10::21", dip: "2001:db8:100:1::10", ttl: "63", sport: "50000", dport: "443", "VLAN": "なし（IP-VPN の網）" },
      { seg: ["hqrt", "possrv"], dmac: "00:00:5E:00:53:B0", smac: "00:00:5E:00:53:A2", sip: "2001:db8:10:10::21", dip: "2001:db8:100:1::10", ttl: "61", sport: "50000", dport: "443", note: "網の中のルーターの数だけホップリミットが減る。" },
    ], on: ["pos-tcp", "pos-3way", "pos-gw", "pos-gua", "sw-known", "sw-dot1q", "rt-ttl", "rt-ipvpn", "hq-hop", "srv-https"] },
    { t: "SYN/ACK が戻り、TCP と TLS がつながって売上が送られる。スイッチは宛先 :11 を表で引いて Gi1/0/1 にだけ出す。フレームが来るたびに行の時間が新しくなり、300 秒来なければ消える。", path: ["possrv", "hqrt", "strt", "accsw", "pos"], on: ["pos-3way", "pos-tls", "sw-known", "sw-aging", "hq-rtable", "srv-addr"] },
    { t: "決済端末がカードの決済を本部の決済中継サーバーへ送る。トランクでは VID 20 のタグが付き、店舗ルーターの ACL が 172.16.1.30 の TCP 443 だけを通す。", path: ["payterm", "accsw", "strt", "hqrt", "paygw"], pk: [
      { seg: ["payterm", "accsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:12", sip: ["10.10.20.31", "2001:db8:10:20::31"], dip: ["172.16.1.30", "2001:db8:100:1::30"], ttl: "64", sport: "50100", dport: "443", "VLAN": "なし" },
      { seg: ["accsw", "strt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:12", sip: ["10.10.20.31", "2001:db8:10:20::31"], dip: ["172.16.1.30", "2001:db8:100:1::30"], ttl: "64", sport: "50100", dport: "443", "VLAN": "20", note: "レジと同じトランクを通るが、タグの VID が違うので別の LAN のまま。" },
      { seg: ["strt", "hqrt"], sip: ["10.10.20.31", "2001:db8:10:20::31"], dip: ["172.16.1.30", "2001:db8:100:1::30"], ttl: "63", sport: "50100", dport: "443", "ACL": "VLAN 20 → 172.16.1.30:443 は許可", note: "宛先が決済中継サーバー以外なら、ここで捨てる。" },
    ], on: ["pay-addr", "pay-tls", "pay-cde", "pay-pcidss", "pay-seg", "sw-dot1q", "rt-intervlan", "rt-acl", "rt-deny", "gw-addr"] },
    { t: "決済端末どうしは保護ポートで直接届かない。決済端末が何台もある大きな店舗なら、プライベート VLAN の isolated ポートにしてルーター側だけを promiscuous にする方法もある。ブロードキャストが帯域の 1% を超えたら、ストーム制御がそのポートで捨てる。", path: ["payterm", "accsw", "strt"], on: ["sw-protected", "sw-pvlan", "sw-isolated", "sw-promisc", "sw-community", "sw-storm", "sw-bstorm", "sw-portblock"] },
    { t: "閉店後、誰かがレジのケーブルを Gi1/0/1 から抜き、持ち込んだノート PC を差す。リンクが落ちても、スティッキーで覚えたレジの :11 は消えない（動的セキュア MAC なら消えて、PC を覚えてしまう）。", path: ["laptop", "accsw"], on: ["lap-mac", "sw-sticky", "sw-dynmac", "sw-max"] },
    { ip: 4, t: "PC が DHCPDISCOVER を出す。送信元 :66 はセキュア MAC ではなく、最大数 1 はもう埋まっているので違反。違反モード shutdown でポートが err-disabled になり、フレームは捨てられる。", path: ["laptop", "accsw"], pk: [
      { seg: ["laptop", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:66", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "なし（Gi1/0/1 は VLAN 10）", "ポートセキュリティの判定": "セキュア MAC は :11 だけ・最大数 1 → 違反 → shutdown", note: "フラッディングの前に入口で捨てるので、VLAN 10 のどこにも届かない。表にも :66 の行はできない。" },
    ], on: ["lap-dhcp", "sw-viol", "sw-shut", "sw-errdis", "sw-vcount", "sw-securemac"] },
    { ip: 6, t: "PC が fe80::66 から RS を出す。中身が IPv6 でも、見るのは送信元 MAC :66 なので同じく違反。ポートは err-disabled になる。", path: ["laptop", "accsw"], pk: [
      { seg: ["laptop", "accsw"], dmac: "33:33:00:00:00:02", smac: "00:00:5E:00:53:66", sip: "fe80::66", dip: "ff02::2", ttl: "255", "VLAN": "なし（Gi1/0/1 は VLAN 10）", "ポートセキュリティの判定": "セキュア MAC は :11 だけ・最大数 1 → 違反 → shutdown", note: "ルーター要請はホップリミット 255 で送る決まり。ポートセキュリティは L3 を見ずに MAC で止める。" },
    ], on: ["lap-rs", "sw-viol", "sw-shut", "sw-errdis", "sw-vcount", "sw-securemac"] },
    { t: "スイッチが %PORT_SECURITY-2-PSECURE_VIOLATION と %PM-4-ERR_DISABLE を出し、管理用の VLAN 99 から本部のログサーバーへ syslog（UDP 514）で送る。監視の担当が気づいて店舗に連絡する。", path: ["accsw", "strt", "hqrt", "logsrv"], pk: [
      { seg: ["accsw", "strt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:03", sip: ["10.10.99.2", "2001:db8:10:99::2"], dip: ["172.16.1.20", "2001:db8:100:1::20"], ttl: "64", sport: "514", dport: "514", "VLAN": "99（管理）", "重大度": "2（critical）" },
      { seg: ["strt", "hqrt"], sip: ["10.10.99.2", "2001:db8:10:99::2"], dip: ["172.16.1.20", "2001:db8:100:1::20"], ttl: "63", sport: "514", dport: "514", "VLAN": "なし（IP-VPN の網）" },
      { seg: ["hqrt", "logsrv"], dmac: "00:00:5E:00:53:B2", smac: "00:00:5E:00:53:A2", sip: ["10.10.99.2", "2001:db8:10:99::2"], dip: ["172.16.1.20", "2001:db8:100:1::20"], ttl: "61", sport: "514", dport: "514", note: "UDP なので届いたかの確認はない。届かないときに備え、スイッチの中にもログを残す。" },
    ], on: ["sw-log", "sw-pslog", "sw-mgmtvlan", "sw-trap", "log-server", "log-mgr", "log-sev"] },
    { t: "PC をバックヤードの空きポートに差し直しても、予備ポートは shutdown で VLAN 999 に入れてあり、リンクのランプさえ点かない。説明は UNUSED。", path: ["laptop", "accsw"], on: ["sw-unused", "sw-adminshut", "sw-parkvlan", "sw-desc", "sw-showvlan"] },
    { t: "仮にポートが生きていても、PC が DTP で desirable を名乗るスイッチスプーフィングは通らない。端末のポートは access に固定して nonegotiate にしてあり、トランクにならない。", path: ["laptop", "accsw"], on: ["lap-hop", "lap-swspoof", "lap-dtp", "lap-desirable", "sw-dtp", "sw-nonego", "sw-dynauto", "sw-modetrunk", "sw-showifsw", "sw-hopdef"] },
    { t: "ダブルタギングも通らない。外側に既定のネイティブ VLAN 1 を入れても、トランクのネイティブ VLAN は使わない 999 で、しかもタグ付き。VLAN 1 はトランクで運ばないので、内側の VID 20 が表に出る道がない。", path: ["laptop", "accsw"], pk: [
      { seg: ["laptop", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:66", "外側のタグ": "VID 1（既定のネイティブ VLAN をねらう）", "内側のタグ": "VID 20（決済端末の VLAN）", "スイッチの判定": "ネイティブ VLAN は 999・タグ付き・許可 VLAN に 1 なし → 届かない", note: "ダブルタギングは攻撃者のいる VLAN とトランクのネイティブ VLAN が同じときだけ成り立つ。" },
    ], on: ["lap-dbltag", "lap-tags", "sw-native", "sw-nativecmd", "sw-tagnative", "sw-allowed", "sw-mismatch", "sw-cdp", "rt-native"] },
    { t: "送信元 MAC を変えながら大量に送る MAC フラッディングも、最大数 1 なので最初の偽の MAC で違反になって止まる。MAC アドレステーブルは埋まらず、レジの通信がばらまかれることもない。", path: ["laptop", "accsw"], on: ["lap-macof", "lap-spoof", "sw-cam", "sw-overflow", "sw-max", "sw-threshold", "sw-movenotif"] },
    { t: "翌朝、本部の担当がスイッチに入って確かめる。show port-security interface Gi1/0/1 は Secure-shutdown・違反 1 回・最後の送信元は :66。show interfaces status err-disabled の原因は psecure-violation。", path: ["accsw"], on: ["sw-showps", "sw-status", "sw-vcount", "sw-showerr", "sw-cause", "sw-showlog", "sw-showmac"] },
    { t: "店員がレジのケーブルを差し戻す。errdisable recovery の 600 秒がたつとポートが自動で戻り（手で戻すなら shutdown → no shutdown）、スティッキーの :11 と合うので通る。", path: ["pos", "accsw"], on: ["sw-errrec", "sw-interval", "sw-showrec", "sw-noshut", "sw-sticky"] },
    { t: "レジがまた本部の POS サーバーへ売上を送れる。スイッチの表には :11 が Gi1/0/1 に戻り、既知ユニキャストとして中継される。", path: ["pos", "accsw", "strt", "hqrt", "possrv"], on: ["pos-tcp", "pos-tls", "sw-learn", "sw-known", "srv-https"] },
  ],

  faults: [
    {
      id: "sticky-stale", l: "決済端末を交換したらポートが止まる（スティッキーの MAC が古いまま）",
      after: 2,
      at: "accsw",
      steps: [
        { t: "数か月後、壊れた決済端末を新しいものに取り替え、同じ Gi1/0/2 につなぐ。新しい端末の MAC は :13。ポートの設定には、スティッキーで覚えた前の端末の :12 が保存されたまま。", path: ["payterm", "accsw"], on: ["pay-mac", "sw-sticky", "sw-runcfg", "sw-max", "sw-psaging"] },
        { t: "最初のフレームで最大数 1 を超えて違反になり、違反モード shutdown でポートが err-disabled になる。本部に PSECURE_VIOLATION のログが届く。", path: ["accsw", "strt", "hqrt", "logsrv"], on: ["sw-viol", "sw-shut", "sw-errdis", "sw-pslog", "log-server"] },
        { t: "決済端末の画面に「センターと通信できません」と出て、カード払いができない。リンクのランプも消えている。", path: ["payterm"], on: ["pay-tls", "pay-vlan"] },
      ],
      check: "show port-security interface Gi1/0/2 で Port Status が Secure-shutdown、Last Source Address が新しい端末の MAC かを見る。正しい交換なら clear port-security sticky interface Gi1/0/2 で古い MAC を消し、shutdown → no shutdown で戻して write memory で保存する。",
    },
    {
      id: "spoof-trunk", l: "予備ポートが dynamic auto のまま（スイッチスプーフィング）",
      after: 14,
      at: "accsw",
      steps: [
        { t: "予備ポートのうち Gi1/0/12 だけ設定を入れ忘れ、既定の dynamic auto・VLAN 1 で生きていた。持ち込みの PC がそこにつなぎ、DTP で desirable を名乗る。", path: ["laptop", "accsw"], on: ["lap-dtp", "lap-desirable", "sw-dynauto", "sw-dtp"] },
        { t: "dynamic auto は相手が desirable ならトランクになる。許可 VLAN リストは既定の全部なので、PC が VID 20 のタグを付けたフレームを送ると、決済端末の VLAN 20 に入れてしまう。", path: ["laptop", "accsw", "payterm"], on: ["lap-swspoof", "lap-tags", "sw-allowed", "pay-vlan", "pay-seg"] },
        { t: "レジも決済端末もふだんどおり動くので、店員は何も気づかない。ポートセキュリティのないポートなので違反のログも出ず、残るのは「Gi1/0/12 がトランクになった」というログくらい。", path: ["accsw", "strt", "hqrt", "logsrv"], on: ["sw-log", "sw-showtrunk", "sw-showifsw", "log-server"] },
      ],
      check: "show interfaces trunk に知らないポートがないか、show interfaces Gi1/0/12 switchport の Administrative Mode と Operational Mode を見る。switchport mode access・switchport nonegotiate・VLAN 999・shutdown に入れ直す。",
    },
    {
      id: "cam-overflow", l: "ポートセキュリティの入れ忘れで MAC アドレステーブルがあふれる",
      after: 10,
      at: "accsw",
      steps: [
        { t: "2台目のレジ用に生かしておいた Gi1/0/3（VLAN 10）にだけ、ポートセキュリティが入っていなかった。持ち込みの PC がそこから、送信元 MAC を毎回変えたフレームを1秒に何千も送る。", path: ["laptop", "accsw"], on: ["lap-macof", "sw-learn", "sw-dynaddr"] },
        { t: "MAC アドレステーブルが満杯になり、新しい MAC を覚えられない。エージングの 300 秒で消えたルーターやレジの行も覚え直せず、その宛てのフレームは VLAN 10 の全ポートへフラッディングされ、PC にもレジの通信が届く。VLAN 20 のフラッディングは VLAN 20 の中だけなので、PC には届かない。", path: ["pos", "accsw", "laptop"], on: ["sw-overflow", "sw-cam", "sw-aging", "sw-unknown", "sw-flood", "lap-sniff"] },
        { t: "店員には、レジの応答がときどき遅いくらいにしか見えない。売上は TLS で暗号化されているが、PC は VLAN 10 の通信を見放題になり、次の攻撃の足がかりにされる。", path: ["pos"], on: ["pos-tcp", "pos-tls", "lap-mitm"] },
      ],
      check: "show mac address-table count で行の数が上限近くないか、show mac address-table interface Gi1/0/3 で1つのポートに何千もの MAC がないかを見る。switchport port-security（maximum 1）を入れ、mac address-table notification threshold で埋まり具合を知らせる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（レジとスイッチの間）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "店舗ルーターの 00:00:5E:00:53:01。ARP リクエストや DHCPDISCOVER は FF:FF:FF:FF:FF:FF。スイッチはこの値で表を引く。"],
        ["送信元MACアドレス", 48, "レジの 00:00:5E:00:53:11。スイッチの学習とポートセキュリティはこの値を見る。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケットや ARP。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    dot1q: {
      title: "IEEE 802.1Q タグ付きフレーム（トランク Gi1/0/48 の上）", src: [IEEE1Q],
      fields: [
        ["宛先MACアドレス", 48, "タグがない場合と同じ。"],
        ["送信元MACアドレス", 48, "タグがない場合と同じ。スイッチは書き換えない。"],
        ["TPID", 16, "0x8100。タイプの位置にこの値があると、タグ付きだと分かる。"],
        ["PCP", 3, "優先度（0〜7）。"],
        ["DEI", 1, "混雑したとき先に捨ててよい印。"],
        ["VID", 12, "VLAN の番号。レジは 10、決済端末は 20。vlan dot1q tag native でネイティブ VLAN 999 にもタグを付ける。ダブルタギングはこの欄を2つ重ねる。"],
        ["タイプ", 16, "もとのフレームのタイプ（IPv4 は 0x0800）。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "タグを足すと中身が変わるので、スイッチが計算し直す。"],
      ],
    },
  },
};
