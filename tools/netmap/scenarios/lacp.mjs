/*
  シナリオ：那覇の物流倉庫で、2台のスイッチの間の4本のケーブルを EtherChannel で1本に束ね、1本切れても通信が続く

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は EtherChannel（LACP）：IEEE 802.1AX（旧 802.3ad）の active／passive、PAgP の desirable／auto、mode on、
  LACPDU（宛先 01:80:C2:00:00:02、Slow Protocols 0x8809）、システム優先度とポート優先度、束ねる条件、
  Port-channel、ハッシュによる負荷分散（1つの会話は1本）、STP からは1本に見えること、1本切れたときの再ハッシュ、
  L3 EtherChannel、show etherchannel summary のフラグ、最大8本＋待機8本。
  VLAN・HSRP・DHCP リレーは campus、STP の選び方とループは stp が受け持つ。
  例の値は私設アドレスと、RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx を使う。

  この例の値
    VLAN 10（作業場の端末）192.168.10.0/24・2001:db8:a:10::/64  ゲートウェイは SW2 の SVI 192.168.10.1・fe80::1
    VLAN 20（サーバー）192.168.20.0/24・2001:db8:a:20::/64  SW2 の SVI .1・在庫管理サーバー .10
    出荷場の端末 00:00:5E:00:53:21 → 192.168.10.21・2001:db8:a:10::21（SW1 Gi1/0/5）
    SW2 の SVI の MAC：Vlan10 00:00:5E:00:53:01・Vlan20 00:00:5E:00:53:02  在庫管理サーバー 00:00:5E:00:53:50
    束：SW1 Gi1/0/49〜52 ⇔ SW2 Gi1/0/49〜52（1Gbps × 4、トランク、ネイティブ VLAN 99、許可 VLAN 10,20,99）＝ Po1
    SW1：システム MAC 00:00:5E:00:53:A1、優先度 32768（既定）、mode active、ポートの MAC Gi1/0/49〜52 ＝ :B1〜:B4
    SW2：システム MAC 00:00:5E:00:53:A2、lacp system-priority 4096、mode passive、ポートの MAC Gi1/0/49〜52 ＝ :C1〜:C4
    負荷分散は両端とも port-channel load-balance src-dst-ip。どの値がどの線に行くかは例（本物のハッシュは Cisco 独自で非公開）
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE1AX = { label: "IEEE SA「IEEE 802.1AX-2020（Link Aggregation）」", href: "https://standards.ieee.org/ieee/802.1AX/6768/" };
const AXTF = { label: "IEEE 802.3「802.3ax (P802.1AX) Link Aggregation Task Force」（802.3 から 802.1AX-2008 へ移した作業）", href: "https://grouper.ieee.org/groups/802/3/axay/index.html" };
const ECCG = { label: "Cisco「Configuring EtherChannels」（Catalyst 9300、IOS XE 17.9。モード・16本中8本＋待機・優先度の既定 32768・負荷分散の既定 src-mac・L3 EtherChannel・そろえる設定）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/lyr2/b_179_lyr2_9300_cg/configuring_etherchannels.html" };
const ECTRB = { label: "Cisco「Troubleshoot EtherChannels on Catalyst 9000 Switches」（LACPDU の宛先 0180.c200.0002・0x8809、1本切れたときの振り直し）", href: "https://www.cisco.com/c/en/us/support/docs/switches/catalyst-9300-series-switches/220367-troubleshoot-etherchannels-on-catalyst-9.html" };
const ECLB = { label: "Cisco「Understand EtherChannel Load Balance and Redundancy on Catalyst Switches」（0〜7 のハッシュ、3:3:2）", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/etherchannel/12023-4.html" };
const BOND = { label: "Linux kernel「Linux Ethernet Bonding Driver HOWTO」（mode 802.3ad）", href: "https://www.kernel.org/doc/html/latest/networking/bonding.html" };
const IEEE1Q = { label: "IEEE SA「IEEE 802.1Q-2022（Bridges and Bridged Networks）」", href: "https://standards.ieee.org/ieee/802.1Q/10323/" };

export default {
  id: "lacp",
  order: 77,
  title: "那覇の物流倉庫で、2台のスイッチの間の4本のケーブルを EtherChannel で1本に束ね、1本切れても通信が続く",
  lead: "作業場のスイッチとサーバー室の L3 スイッチを 1Gbps の4本で結び、LACP（IEEE 802.1AX、旧 802.3ad）で Port-channel1 に束ねる。LACPDU の交渉、システム優先度・ポート優先度、束ねる条件、ハッシュで1本を選ぶ負荷分散、STP から1本に見えること。フォークリフトが1本を切っても、残り3本に再ハッシュして出荷場の端末から在庫管理サーバーへの通信は続く。PAgP・mode on、show etherchannel summary のフラグ、L3 EtherChannel、最大8本＋待機8本まで。",
  /* 区間。全部が那覇の倉庫の中 */
  zones: [
    { id: "floor", label: "出荷場（端末と SW1）", place: "naha", line: 0 },
    { id: "srvroom", label: "サーバー室（SW2）", place: "naha", line: 0 },
    { id: "srvlan", label: "サーバー VLAN 20", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の倉庫1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "物流倉庫の LAN", lon: 127.68, lat: 26.21, lab: "below" },
    ],
    sources: [
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    IEEE1AX, AXTF, ECCG, ECTRB, ECLB, IEEE1Q, BOND,
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"), RFC(9293, "TCP"), RFC(7042, "IEEE 802 のパラメーターと IETF での使い方"),
  ],
  devices: [
    /* ---------------- 出荷場 ---------------- */
    {
      id: "pc", l: "出荷場の端末", full: "出荷場の端末（VLAN 10）", zone: "floor", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "倉庫の出荷場で、在庫の照会や出荷ラベルの印刷に使うパソコン。作業場のスイッチのアクセスポートにつながる。",
      s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
      r: "守られる側。束のことは何も知らず、1本のケーブルで SW1 につながっているだけ。束の中の1本が切れても、画面は止まらない。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.10.21/24", v6: "2001:db8:a:10::21/64",
          r: "VLAN 10 の住所。在庫管理サーバー（VLAN 20）は範囲の外なので、デフォルトゲートウェイの SW2 へ送る。",
          c: [
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "192.168.20.10 は自分の範囲の外だと分かる。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "SW2 の Vlan10 の SVI。そこへ行くフレームは必ず Po1 を通る。", rel: ["s2-gw"] },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:a:10::21", r: "サーバーへのパケットの送信元。src-dst-ip のハッシュに入る値の片方。" },
            { id: "pc-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "2001:db8:a:20::10 は /64 の外なので、ゲートウェイへ送る。" },
            { id: "pc-lla", l: "リンクローカルアドレス", tc: ["ap"], ly: "L3", ip: 6, v: "fe80::21", r: "近隣探索のやり取りに使う、同じ VLAN の中だけのアドレス。" },
            { id: "pc-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:21", r: "SW2 はこの MAC を Po1 の先にいると覚える。どの物理の線で届いたかは覚えない。", rel: ["s2-learn"] },
          ],
        },
        { id: "pc-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "電源を入れると DHCP でアドレスとゲートウェイをもらう。DISCOVER のブロードキャストも Po1 の1本だけを通って SW2 に届く。" },
        { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "SW2 の RA でプレフィックス 2001:db8:a:10::/64 を知り、自分でアドレスを作る。RA も Po1 の1本で届く。" },
        {
          id: "pc-arp", l: "ARP", ly: "L2", ip: 4,
          r: "ゲートウェイ 192.168.10.1 の MAC アドレスを調べる。ブロードキャストは SW1 から Po1 へ出るが、束の中の1本だけを通る。",
          rel: ["s1-flood"],
          c: [
            {
              id: "pc-arpreq", l: "ARPリクエスト", t: false, ly: "L2", v: "192.168.10.1 の MAC は？",
              d: "IP アドレスに対応する MAC アドレスを尋ねるメッセージ。宛先 MAC をブロードキャスト（FF:FF:FF:FF:FF:FF）にして LAN の全員に送る。",
              s: [RFC(826, "ARP")],
              r: "VLAN 10 の全員に聞く。SW2 の SVI が答える。",
            },
            { id: "pc-bcast", l: "ブロードキャスト", tc: ["ccna"], ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "束ねていなければ4本それぞれに出てループになるところを、Po1 という1つのポートとして1本にだけ出す。" },
            { id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", v: "192.168.10.1 → 00:00:5E:00:53:01", r: "覚えた対応。束の線が1本切れてもゲートウェイの MAC は変わらないので、調べ直さない。" },
          ],
        },
        {
          id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6,
          r: "IPv6 では ARP の代わりに ICMPv6 の近隣要請と近隣広告で、ゲートウェイ fe80::1 の MAC を調べる。",
          rel: ["s2-ndp"],
          c: [
            {
              id: "pc-ns", l: "近隣要請（NS）", t: false, ly: "L3", v: "fe80::1 の MAC は？",
              d: "IPv6 アドレスに対応する MAC アドレスを尋ねる ICMPv6 のメッセージ。全員宛てではなく、要請ノードマルチキャストアドレスに送る。",
              s: [RFC(4861, "IPv6 の近隣探索")],
              r: "SW2 の SVI に MAC を尋ねる。答えの近隣広告（NA）が Po1 を通って戻る。",
            },
            { id: "pc-snma", l: "要請ノードマルチキャストアドレス", ly: "L3", v: "ff02::1:ff00:1（MAC 33:33:FF:00:00:01）", r: "SW1 から見ればマルチキャストのフレーム。Po1 へ出すときは、やはり束の中の1本だけを通る。" },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "在庫管理サーバーと TCP の接続を作り、その上で HTTPS の画面をやり取りする。束の切り替えで失った分は TCP が埋める。",
          c: [
            {
              id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4",
              r: "SYN → SYN/ACK → ACK で接続ができる。行きの SYN と帰りの SYN/ACK が束の別の線を通ってもかまわない。",
              c: [{ id: "pc-syn", l: "SYN", ly: "L4", r: "端末が最初に送るセグメント。SW1 はこの宛先と送信元の IP からハッシュを計算して線を選ぶ。" }],
            },
            { id: "pc-tls", l: "TLS", tc: ["ap"], ly: "TLS", r: "在庫管理の画面は HTTPS。暗号化はサーバーと端末の間の話で、束のスイッチは中身を見ずに IP とポートだけでハッシュを計算する。" },
            {
              id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "HTTPS の 443 番。負荷分散を src-dst-port にすると、この番号も線の選び方に入る。",
              c: [{ id: "pc-eph", l: "エフェメラルポート", ly: "L4", v: "50000", r: "接続ごとに OS が選ぶ番号。src-dst-port の方式なら、同じ端末とサーバーの間でも接続ごとに別の線へ散らばる。" }],
            },
            { id: "pc-seq", l: "シーケンス番号", ly: "L4", r: "EtherChannel は1つの会話を1本に乗せるので、ふだんは順番が入れ替わらない。順番を並べ直す手間が出ない。" },
            { id: "pc-retx", l: "再送", ly: "L4", r: "線が切れた瞬間にその線の上にあったフレームは失われる。届かなかった分は TCP が送り直すので、アプリには見えない。" },
          ],
        },
        {
          id: "pc-encap", l: "カプセル化", ly: "L2",
          r: "端末はタグなしの Ethernet フレームで送る。VLAN のタグは SW1 が Po1 へ出すときに付ける。",
          c: [
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "src-dst-ip の負荷分散は、ここの送信元と宛先の IP アドレスを使う。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "IPv6 でも送信元と宛先のアドレスから線を選ぶ。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "sw1", l: "SW1", full: "出荷場のスイッチ SW1（L2）", zone: "floor", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "出荷場の端末を集めるスイッチ。サーバー室への4本のアップリンクを LACP の active で束ね、Po1 から出す。",
      c: [
        {
          id: "s1-acc", l: "アクセスポート", ly: "L2", v: "Gi1/0/5（VLAN 10）",
          r: "端末がつながるポート。ここから入ったフレームは VLAN 10 として扱い、Po1 へ出すときにタグを付ける。",
          c: [
            { id: "s1-pf", l: "PortFast", ly: "L2", r: "端末のポートはすぐフォワーディングにする。Po1 のようなスイッチどうしの束には付けない。" },
            {
              id: "s1-mac", l: "MAC アドレステーブル", ly: "L2", v: "00:00:5E:00:53:01 → Po1",
              r: "ゲートウェイの MAC は物理の Gi1/0/49 ではなく、論理ポートの Po1 の先にいると覚える。",
              c: [
                { id: "s1-learn", l: "MAC アドレスの学習", ly: "L2", r: "束のどの線で届いても Po1 で学ぶ。だから1本切れても表を書き直さない。" },
                { id: "s1-macshow", l: "show mac address-table", ly: "L2", r: "ゲートウェイの MAC の行のポート欄が Gi1/0/49 ではなく Po1 になっていることを確かめる。" },
                { id: "s1-flood", l: "フラッディング", tc: ["ccna"], ly: "L2", r: "ARP のブロードキャストを全ポートに出すとき、Po1 は1つのポートなので、束の中の1本にだけ出す。" },
              ],
            },
          ],
        },
        {
          id: "s1-phys", l: "メンバーポート", t: false, ly: "L2", v: "Gi1/0/49〜52（1Gbps × 4）",
          d: "EtherChannel に入れた物理ポート。どれも同じ設定にそろえ、論理ポート（Port-channel）の部品として動く。",
          s: [ECCG],
          r: "SW2 の Gi1/0/49〜52 とそれぞれ1本ずつつながる。4本で論理的に 4Gbps の1本になる。",
          c: [
            { id: "s1-cable", l: "より対線", ly: "L2", v: "UTP（Cat6）× 4", r: "棚の上を通した4本のケーブル。同じ道を通すと一度に切れるので、別々の経路に分けて引くとよい。" },
            { id: "s1-g49", l: "Gi1/0/49", t: false, ly: "L2", d: "束の1本目の物理ポート。", s: [ECCG], r: "ハッシュの値 0・1 を受け持つ（例）。ほかの端末の会話が乗る。" },
            { id: "s1-g50", l: "Gi1/0/50", t: false, ly: "L2", d: "束の2本目の物理ポート。", s: [ECCG], r: "値 2・3 を受け持つ（例）。" },
            {
              id: "s1-g51", l: "Gi1/0/51", t: false, ly: "L2", d: "束の3本目の物理ポート。", s: [ECCG],
              r: "値 4・5 を受け持つ（例）。出荷場の端末から在庫管理サーバーへの会話はここに乗る。このケーブルが切れる。",
              c: [{ id: "s1-linkdown", l: "リンクダウンの検出", t: false, ly: "L2", d: "物理のポートが相手との信号を失い、リンクが落ちたと判断すること。EtherChannel はそのポートをすぐ束から外す。", s: [ECTRB], r: "ケーブルが切れると両端のポートが同時に気づき、LACPDU の時間切れを待たずに束から外す。" }],
            },
            { id: "s1-g52", l: "Gi1/0/52", t: false, ly: "L2", d: "束の4本目の物理ポート。", s: [ECCG], r: "値 6・7 を受け持つ（例）。1本切れたあとは受け持ちが増え、端末の会話もここへ移る。" },
            { id: "s1-int", l: "show interfaces", tc: ["ccna"], ly: "L2", r: "線ごとの入出力のレートやエラーの数を見る。4本のうち1本だけ極端に混んでいれば、負荷分散の方式を疑う。" },
            { id: "s1-intstat", l: "show interfaces status", ly: "L2", r: "4本の速度・デュプレックス・接続を1行ずつ見る。1本だけ a-100 や half なら、束ねる条件に合わない。" },
          ],
        },
        {
          id: "s1-ec", l: "EtherChannel", tc: ["ccna"], ly: "L2", v: "Po1 ＝ Gi1/0/49〜52",
          r: "4本の線を1本の論理リンクに束ねる。帯域は 4Gbps になり、1本切れても残りで通信を続ける。",
          c: [
            {
              id: "s1-lag", l: "リンクアグリゲーション", ly: "L2",
              r: "束ねる考え方そのもの。束ねないまま4本つなぐと STP がループを防ぐために3本を止め、使えるのは1本だけになる。",
              c: [
                { id: "s1-1ax", l: "IEEE 802.1AX", ly: "L2", v: "旧 IEEE 802.3ad", r: "LACP を決めた規格。もとは 802.3（イーサネット）の中にあり、2008年に 802.1 へ移って 802.1AX になった。" },
                { id: "s1-max8", l: "ホットスタンバイ", tc: ["ccna"], ly: "L2", v: "16本まで設定、8本が束ね中＋8本が待機", r: "1つの束で動くのは8本まで。9本目からは待機（H）になり、動いている線が切れると代わりに入る。いまは4本なので全部が束ね中。" },
              ],
            },
            {
              id: "s1-po", l: "ポートチャネル", ly: "L2", v: "interface Port-channel1",
              r: "束を表す論理インタフェース。トランクや許可 VLAN の設定はここに書くと、4本の物理ポートにそろって入る。",
              c: [
                { id: "s1-chg", l: "チャネルグループ", ly: "L2", v: "channel-group 1 mode active", r: "4本の物理ポートに入れると、番号1の Port-channel1 が自動でできる。" },
                { id: "s1-l2ec", l: "レイヤ2 EtherChannel", ly: "L2", r: "スイッチポートのまま束ねたもの。Po1 はトランクとして VLAN 10・20・99 を運ぶ。" },
                {
                  id: "s1-trunk", l: "トランク", tc: ["ccna"], ly: "L2", v: "switchport mode trunk",
                  r: "Po1 は複数の VLAN を1本で運ぶ。物理ポートではなく Po1 に設定するのが基本。",
                  c: [
                    { id: "s1-dtp", l: "DTP", tc: ["ccna"], ly: "L2", v: "switchport nonegotiate", r: "トランクにするかの交渉。束の交渉（LACP・PAgP）とは別物で、ここでは止めておく。" },
                    { id: "s1-tag", l: "802.1Q タグ", ly: "L2", v: "VID 10", r: "端末のフレームに VLAN 10 の印を付けて Po1 に出す。どの線を通っても同じタグ。" },
                    { id: "hdr-dot1q", hdr: "dot1q" },
                  ],
                },
                { id: "s1-poshow", l: "show etherchannel port-channel", ly: "L2", r: "Po1 のくわしい状態（使っているプロトコル、最後に束ねてからの時間など）を見る。" },
              ],
            },
            {
              id: "s1-lacp", l: "LACP", ly: "L2", v: "mode active",
              r: "標準の交渉の手順。両端が LACPDU を送り合い、設定のそろった線だけを束に入れる。他社の機器やサーバーの NIC とも組める。",
              rel: ["s2-lacp"],
              c: [
                { id: "s1-actpas", l: "active と passive", ly: "L2", v: "SW1 active・SW2 passive", r: "active は自分から LACPDU を送り、passive は届いたら答えるだけ。active＋passive は束ねられ、passive＋passive は誰も始めないので束ねられない。" },
                {
                  id: "s1-pagp", l: "PAgP", ly: "L2",
                  r: "Cisco 独自の交渉の手順。LACP とは話が通じず、同じ束では混ぜられない。ここでは使わない。",
                  c: [
                    { id: "s1-desauto", l: "desirable と auto", ly: "L2", r: "PAgP のモード。desirable は自分から持ちかけ、auto は待つだけ。auto＋auto は束ねられない。" },
                    { id: "s1-pagpprio", l: "pagp port-priority", ly: "L2", r: "PAgP の優先度は大きいほうが選ばれ、LACP（小さいほうが優先）と逆。取り違えやすい。" },
                    { id: "s1-silent", l: "サイレントモード", ly: "L2", r: "PAgP で相手が何も送らなくてもポートを使うための動き。相手がスイッチなら non-silent にする。" },
                  ],
                },
                { id: "s1-on", l: "on モード", ly: "L2", v: "channel-group 1 mode on", r: "交渉なしで束ねる。相手も on のときだけ使え、相手が active や passive だと束ねられない。片側だけ束ねるとループやフレームの消失のもと。" },
                { id: "s1-rate", l: "lacp rate fast", ly: "L2", v: "既定は normal（30秒ごと）", r: "LACPDU を1秒ごとにする設定。相手の異常に90秒ではなく3秒で気づける。ここは既定のまま。" },
                { id: "s1-11", l: "LACP 1:1 冗長", ly: "L2", r: "1本だけ動かしてもう1本を待機にする使い方。帯域は増えないが切り替えが速い。ここでは4本とも使う。" },
                { id: "s1-minmax", l: "min-links と max-bundle", ly: "L2", r: "min-links 2 にすると、動く線が2本を切ったら Po1 ごと止める。帯域が足りないまま使い続けないための設定。" },
              ],
            },
            {
              id: "s1-lacpdu", l: "LACPDU", ly: "L2", v: "宛先 01:80:C2:00:00:02",
              r: "4本のそれぞれで送り合う制御フレーム。束ねたあとも30秒ごとに送り、届かなくなった線は束から外す。",
              c: [
                { id: "s1-timeout", l: "LACPDU の時間切れ", t: false, ly: "L2", v: "30秒ごと × 3 ＝ 90秒", d: "相手の LACPDU が決まった時間（受け取る間隔の3倍）届かないと、その線を束から外す LACP の仕組み。光ファイバーの片側だけ切れたときのように、リンクが上がったままでも気づける。", s: [ECCG], r: "ケーブルが切れればリンクダウンですぐ外れる。時間切れが効くのは、リンクは上がっているのに相手が答えないとき。" },
                { id: "s1-slow", l: "Slow Protocols", ly: "L2", v: "EtherType 0x8809・サブタイプ 1", r: "1秒に数回しか送らない制御のプロトコルのまとめ役。宛先はブリッジが中継しないアドレスなので、LACPDU は1本の線の向こうにしか届かない。" },
                { id: "s1-mcast", l: "マルチキャスト MAC アドレス", t: false, ly: "L2", v: "01:80:C2:00:00:02", d: "複数の機器宛てを表す MAC アドレス。先頭のオクテットの最下位ビット（I/G ビット）が 1 になっている。", s: [RFC(7042, "IEEE 802 のパラメーターと IETF での使い方")], r: "LACPDU の宛先。相手の MAC を知らなくても、線の向こうのスイッチに届く。" },
                {
                  id: "s1-actor", l: "Actor と Partner", ly: "L2",
                  r: "Actor に自分の値、Partner に相手から聞いた値を入れる。相手が Partner 欄に自分の値を書き返してきたら、両端の認識がそろった印。",
                  c: [
                    { id: "s1-sp", l: "LACPシステムプライオリティ", ly: "L2", v: "32768（既定）", r: "SW1 は既定のまま。SW2 の 4096 に負けるので、束ねる線を決めるのは SW2。" },
                    { id: "s1-sysid", l: "システムID", ly: "L2", v: "32768,00:00:5E:00:53:A1", r: "SW1 のシステム優先度（既定 32768）とシステム MAC を並べたもの。" },
                    { id: "s1-pp", l: "LACPポートプライオリティ", ly: "L2", v: "32768（既定）", r: "SW1 の値。決める側は SW2 なので、9本目を足したとき待機になるポートは SW2 の値で決まる。" },
                    { id: "s1-state", l: "LACPのState", ly: "L2", v: "0x3D（active・束ね中・送受信中）", r: "8ビットの状態。最初は相手を知らず Defaulted（0x45）、そろうと Synchronization・Collecting・Distributing が立つ。" },
                  ],
                },
                { id: "hdr-lacpdu", hdr: "lacpdu" },
              ],
            },
            {
              id: "s1-compat", l: "互換性の条件", ly: "L2",
              r: "4本で速度・デュプレックス・トランクかアクセスか・ネイティブ VLAN・許可 VLAN がそろって初めて束ねる。1本でも違えばその線は外す。",
              c: [
                {
                  id: "s1-duplex", l: "全二重", tc: ["ccna"], ly: "L2", v: "1000Mbps・全二重", r: "LACP は全二重の線でしか動かない。4本とも同じ速度にそろえる。",
                  c: [{ id: "s1-dupmis", l: "デュプレックスの不一致", ly: "L2", r: "1本だけ半二重になると、その線は束ねる条件から外れる。" }],
                },
                { id: "s1-autoneg", l: "オートネゴシエーション", ly: "L2", r: "速度とデュプレックスを相手と決める仕組み。ケーブルの不良で1本だけ 100Mbps に落ちると、その線は束から外れる。" },
                { id: "s1-nvlan", l: "ネイティブVLANと許可VLAN", ly: "L2", v: "native 99・allowed 10,20,99", r: "トランクの束では4本ともそろえる。Po1 に入れればメンバーに同じ値が入る。" },
                { id: "s1-key", l: "LACPのキー", ly: "L2", v: "Admin key 0x1・Oper key 0x1", r: "束ねてよいまとまりの番号。キーの違う線どうしは束ねない。" },
              ],
            },
            {
              id: "s1-hash", l: "負荷分散", tc: ["ccna"], ly: "L2", v: "port-channel load-balance src-dst-ip",
              r: "フレームごとにアドレスからハッシュを計算して、4本のどれに載せるかを決める。設定はスイッチ全体で1つ。",
              c: [
                { id: "s1-srcdst", l: "送信元と宛先の組み合わせ", ly: "L2", v: "src-dst-ip", r: "送信元と宛先の IP を両方使う。端末ごと・サーバーごとに組が違うので、会話がよく散らばる。" },
                {
                  id: "s1-hv", l: "ハッシュ", tc: ["ccna"], ly: "L2", v: "値は 0〜7 の8つ。4本なら2つずつ",
                  r: "計算の結果が 0〜7 のどれかになり、各線が決まった値を受け持つ。3本になると 3:3:2 に配り直す。",
                  c: [{ id: "s1-xor", l: "XOR", ly: "L2", r: "考え方の例。送信元と宛先のアドレスの下位ビットの XOR で値を出すと思えばよい（本物の計算は Cisco 独自で非公開）。" }],
                },
                { id: "s1-ext", l: "extended", ly: "L2", r: "IP・ポート・MAC などを組み合わせて計算する方式。会話の種類が少ないときに散らばりをよくする。" },
                { id: "s1-conv", l: "会話", ly: "L2", v: "192.168.10.21 ⇔ 192.168.20.10", r: "1つの会話は必ず1本に乗る。端末1台からサーバー1台への通信は、4本あっても 1Gbps を超えない。" },
                { id: "s1-rr", l: "ラウンドロビン", tc: ["ccna"], ly: "L2", r: "EtherChannel はフレームを1つずつ順番に4本へ配らない。配ると順番が入れ替わるので、ハッシュで同じ組を同じ線に流す。" },
                { id: "s1-lbshow", l: "show etherchannel load-balance", ly: "L2", r: "いま使っている方式（src-dst-ip など）を表示する。「束ねたのに1本しか使われない」ときに最初に見る。" },
              ],
            },
            {
              id: "s1-sum", l: "show etherchannel summary", ly: "L2", v: "Po1(SU) LACP Gi1/0/49(P) Gi1/0/50(P) Gi1/0/51(P) Gi1/0/52(P)",
              r: "束の状態を1行で見る。Po のフラグと、メンバーごとのフラグを読む。",
              c: [
                { id: "s1-fP", l: "P（束ね中）", t: false, ly: "L2", d: "show etherchannel summary のフラグ。bundled in port-channel の印で、そのポートが束の中で使われている。", s: [ECCG], r: "4本とも P なら正常。" },
                { id: "s1-fD", l: "D（ダウン）", t: false, ly: "L2", d: "show etherchannel summary のフラグ。そのポート（または Po）がダウンしている印。", s: [ECCG], r: "ケーブルが切れた Gi1/0/51 は D になる。Po1 は SU のまま。" },
                { id: "s1-fs", l: "s（一時停止）", t: "suspended", ly: "L2", r: "設定の食い違いや LACP の応答がないために止められた線。束ねる条件を見直す印。" },
                { id: "s1-fSU", l: "SU（L2 で使用中）", t: false, ly: "L2", d: "show etherchannel summary の Po のフラグの組み合わせ。S はレイヤ2、U は使用中（in use）。レイヤ3 の Po は R、ダウンなら D が付く（RU・SD など）。", s: [ECCG], r: "Po1 がレイヤ2 の束として使われている印。L3 EtherChannel なら RU になる。" },
                { id: "s1-fH", l: "H（待機）", t: false, ly: "L2", d: "show etherchannel summary のフラグ。LACP のホットスタンバイ（待機）のポートの印。PAgP にはない。", s: [ECCG], r: "9本目から付く印。いまの4本の束には出ない。" },
                { id: "s1-fI", l: "stand-alone", ly: "L2", r: "印は I。束ねられず、ふつうの1本のポートとして動いている状態。STP で止められることがある。" },
              ],
            },
            {
              id: "s1-ecstp", l: "EtherChannelとSTP", ly: "L2",
              r: "STP は Po1 を1つのポートとして扱うので、4本のどれも止めない。中の1本が切れても Po1 が上がっていれば STP の状態は変わらない。",
              c: [
                { id: "s1-stp", l: "STP", tc: ["ccna"], ly: "L2", v: "show spanning-tree に Po1 が1行", r: "SW1 から見て Po1 はルートポート1つ。Gi1/0/49〜52 は STP の表に出てこない。" },
                { id: "s1-pcost", l: "パスコスト", ly: "L2", r: "Po1 のコストは束の帯域から決まり、1本の 1Gbps より安い。STP は Po1 を太い1本として扱う。" },
                { id: "s1-bpdu", l: "BPDU", tc: ["ccna"], ly: "L2", r: "STP の BPDU も Po1 に出し、束の中の1本で運ぶ。" },
                { id: "s1-tcn", l: "TCN BPDU", ly: "L2", r: "1本切れても Po1 は上がったままなので、トポロジーの変化は起きず、MAC アドレステーブルを消し直すこともない。" },
              ],
            },
          ],
        },
      ],
    },
    /* ---------------- サーバー室 ---------------- */
    {
      id: "sw2", l: "SW2", full: "サーバー室の L3 スイッチ SW2", zone: "srvroom", col: 0, row: 1, icon: "network", t: "レイヤ3スイッチ",
      r: "倉庫の LAN の中心。Po1 の相手側で、VLAN 10 と VLAN 20 の間をルーティングする。システム優先度を小さくして、どの線を束ねるかを決める側になる。",
      c: [
        {
          id: "s2-ec", l: "EtherChannel", tc: ["ccna"], ly: "L2", v: "Po1（mode passive）",
          r: "SW1 と同じ4本を束ねた Po1。束は両端で別々に作り、それぞれが自分の向きの線を選ぶ。",
          c: [
            { id: "s2-lacp", l: "passive", t: "active と passive", ly: "L2", v: "channel-group 1 mode passive", r: "SW1 から LACPDU が届いてから答える。Cisco は両端 active を勧めるが、片方が active なら束ねられる。", rel: ["s1-lacp"] },
            {
              id: "s2-sysprio", l: "LACPシステムプライオリティ", ly: "L2", v: "lacp system-priority 4096",
              r: "既定の 32768 より小さいので、SW2 が「どの線を束ね、どれを待機にするか」を決める側になる。",
              c: [
                { id: "s2-sysid", l: "システムID", ly: "L2", v: "4096,00:00:5E:00:53:A2", r: "SW1（32768,…A1）より小さいので SW2 が勝つ。優先度が同じなら MAC の小さいほう。" },
                { id: "s2-portprio", l: "LACPポートプライオリティ", ly: "L2", v: "32768（既定）", r: "8本を超えたとき、数字の小さいポートから束ねる。効くのは決める側の SW2 の値。" },
              ],
            },
            { id: "s2-sum", l: "show etherchannel summary", ly: "L2", v: "Po1(SU) LACP Gi1/0/49(P)〜Gi1/0/52(P)", r: "SW2 の側からも同じように見える。障害のときは両端の表示を比べる。" },
            {
              id: "s2-nbr", l: "show lacp neighbor", ly: "L2",
              r: "相手（SW1）の Dev ID・キー・Port State をポートごとに見る。何も出なければ相手から LACPDU が来ていない。",
              c: [
                { id: "s2-cnt", l: "show lacp counters", ly: "L2", r: "送った・受けた LACPDU の数。受けた数が増えなければ、相手が送っていないか届いていない。" },
                { id: "s2-sadis", l: "port-channel standalone-disable", ly: "L2", r: "相手が答えないとき、ポートを単独のポート（I）として動かさず止める（s）。片側だけの束でループを作らないための設定。" },
                { id: "s2-debug", l: "debug lacp", ly: "L2", r: "交渉の動きをログに出す。相手が LACP を話さないと、その旨のログが出る。" },
              ],
            },
            {
              id: "s2-hash", l: "負荷分散", tc: ["ccna"], ly: "L2", v: "src-dst-ip（SW2 側）",
              r: "SW2 から SW1 へ向かうフレームの線は SW2 が選ぶ。行きと帰りが同じ線になるとは限らない。",
              rel: ["s1-hash"],
              c: [
                { id: "s2-rehash", l: "再ハッシュ", t: false, ly: "L2", v: "4本（2:2:2:2）→ 3本（3:3:2）", d: "EtherChannel の線が減ったり増えたりしたとき、ハッシュの値の受け持ちを残りの線に配り直すこと。切れた線に乗っていた会話は別の線に移る。", s: [ECLB, ECTRB], r: "Gi1/0/51 が受け持っていた値を残りの3本に配り直す。人手はいらない。" },
                { id: "s2-srcdst", l: "送信元と宛先の組み合わせ", ly: "L2", v: "src-dst-ip", r: "SW1 と同じ方式にしておく。戻りは送信元がサーバー、宛先が端末なので、端末ごとに散らばる。" },
                { id: "s2-lbshow", l: "show etherchannel load-balance", ly: "L2", r: "SW2 の方式を表示する。設定はスイッチごとなので、両端で確かめる。" },
                { id: "s2-srcmac", l: "src-mac", ly: "L2", v: "Catalyst 9300 の初期値", r: "送信元 MAC だけで選ぶ方式。SW2 がルーティングした戻りは送信元が全部 SVI の MAC になるので、1本に集まる。" },
              ],
            },
            { id: "s2-mec", l: "MEC", ly: "L2", r: "SW2 を2台にして StackWise Virtual で1台に見せれば、2台にまたがって束ねられる。今は SW2 が1台なので、SW2 が壊れると束ごと止まる。" },
            {
              id: "s2-l3ec", l: "レイヤ3 EtherChannel", ly: "L3",
              r: "SW1 も L3 スイッチにするなら、Po1 をルーテッドポートとして束ね、IP アドレスを Po1 に付ける作り方もある。",
              c: [
                { id: "s2-nosw", l: "no switchport", ly: "L3", v: "interface Port-channel1 → no switchport → ip address 10.0.0.1 255.255.255.252", r: "物理ポートと Po の両方を L3 にし、IP は Po にだけ付ける。" },
                { id: "s2-routed", l: "ルーテッドポート", tc: ["ccna"], ly: "L3", r: "VLAN を持たない L3 のポート。束ねても STP は関わらず、ルーティングから見て1本の線になる。" },
              ],
            },
          ],
        },
        {
          id: "s2-svi", l: "SVI", tc: ["ccna"], ly: "L3",
          r: "VLAN ごとの L3 のインタフェース。Vlan10 が端末のゲートウェイ、Vlan20 がサーバーのゲートウェイ。",
          c: [
            { id: "s2-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "Vlan10 192.168.10.1（00:00:5E:00:53:01）", v6: "Vlan10 fe80::1（00:00:5E:00:53:01）", r: "端末から見た出口。ここへ届くまでが Po1 の区間。", rel: ["pc-gw"] },
            { id: "s2-v20", l: "Vlan20 の SVI", t: false, ly: "L3", v4: "192.168.20.1（00:00:5E:00:53:02）", v6: "fe80::1（00:00:5E:00:53:02）", d: "VLAN 20 のための L3 スイッチの論理インタフェース。サーバーのデフォルトゲートウェイになる。", s: [ECCG], r: "サーバーへ渡すとき、送信元 MAC はこの SVI の MAC になる。" },
            {
              id: "s2-ivr", l: "VLAN間ルーティング", ly: "L3",
              r: "VLAN 10 から VLAN 20 へ。L2 の束を抜けたところでルーティングし、MAC を付け替える。",
              c: [{ id: "s2-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーティングで1減る（IPv6 はホップリミット）。束の中の線は L2 なので、何本あっても減らない。" }],
            },
            { id: "s2-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "VLAN 10 のプール 192.168.10.0/24", r: "SW2 が端末にアドレスとゲートウェイを配る。DISCOVER は Po1 の1本を通って届く。", rel: ["pc-dhcp"] },
            { id: "s2-ra", l: "ルーター広告", ly: "L3", ip: 6, v: "2001:db8:a:10::/64", r: "SW2 の Vlan10 が RA を出し、端末は SLAAC でアドレスを作る。", rel: ["pc-slaac"] },
            { id: "s2-arpt", l: "ARP キャッシュ", ly: "L2", ip: 4, v: "192.168.10.21 → 00:00:5E:00:53:21", r: "SW2 から端末へ送るときの宛先 MAC。1本切れても変わらない。" },
            { id: "s2-ndp", l: "近隣広告（NA）", t: false, ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", d: "近隣要請への答えとして、自分の MAC アドレスを知らせる ICMPv6 のメッセージ。", s: [RFC(4861, "IPv6 の近隣探索")], r: "SW2 が端末に MAC を返す。Po1 のどれか1本で戻る。" },
          ],
        },
        {
          id: "s2-mac", l: "MAC アドレステーブル", ly: "L2", v: "00:00:5E:00:53:21 → Po1",
          r: "端末の MAC を Po1 の先にいると覚える。",
          c: [{ id: "s2-learn", l: "MAC アドレスの学習", ly: "L2", r: "Gi1/0/51 が切れても、端末はまだ Po1 の先にいる。表は書き換わらず、学び直しのフラッディングも起きない。" }],
        },
        { id: "s2-srvport", l: "アクセスポート", ly: "L2", v: "Po2（VLAN 20）", r: "在庫管理サーバーの2本の NIC を束ねた Po2。こちらもアクセスポートの束で、VLAN 20 に入る。", rel: ["srv-team"] },
        {
          id: "s2-stp", l: "STP", tc: ["ccna"], ly: "L2", v: "ルートブリッジ",
          r: "SW2 がルートブリッジ。Po1 は SW2 から見て指定ポート1つ。",
          c: [{ id: "s2-bid", l: "ブリッジID", ly: "L2", v: "24586.00:00:5E:00:53:A2（VLAN 10）", r: "SW2 を root primary にして一番小さくした値。LACP のシステム ID とは別の値。" }, { id: "s2-rpvst", l: "Rapid PVST+", ly: "L2", r: "VLAN ごとに木を作るが、どの VLAN の木でも Po1 は1本のポート。束の線が減っても作り直さない。" }],
        },
      ],
    },
    /* ---------------- サーバー VLAN ---------------- */
    {
      id: "srv", l: "在庫管理サーバー", full: "在庫管理サーバー（VLAN 20）", zone: "srvlan", col: 0, row: 1, icon: "server", t: false,
      d: "倉庫の在庫・入出荷を記録するサーバー。端末のブラウザから HTTPS で照会や出荷登録を受け付ける。",
      s: [RFC(9293, "TCP")],
      r: "通信の相手。SW2 の VLAN 20 のポートにつながる。束の中で何が起きても、サーバーから見えるのは同じ端末からの同じ TCP の接続。",
      c: [
        {
          id: "srv-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.20.10/24", v6: "2001:db8:a:20::10/64",
          r: "src-dst-ip のハッシュに入る宛先の値。",
          c: [
            { id: "srv-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.20.1", v6: "fe80::1", r: "SW2 の Vlan20 の SVI。端末への返事はここへ渡す。" },
            { id: "srv-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:a:20::10", r: "IPv6 のときの宛先。ハッシュに入る値のもう片方。" },
            { id: "srv-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:50", r: "SW2 がルーティングしてサーバーへ渡すときの宛先 MAC。" },
          ],
        },
        {
          id: "srv-https", l: "HTTPS", ly: "L7", v: "TCP 443",
          r: "在庫照会の画面を返す。束の中で線が替わっても TCP の接続は同じなので、ログインし直す必要はない。",
          c: [
            { id: "srv-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN を受けて SYN/ACK を返す。戻りの線は SW2 のハッシュが決める。" },
            { id: "srv-wk", l: "ウェルノウンポート", ly: "L4", v: "443", r: "HTTPS の決まった番号。src-dst-port の方式ならこの値もハッシュに入る。" },
          ],
        },
        {
          id: "srv-team", l: "NIC チーミング", t: false, ly: "L2", v: "Linux の bonding（mode 802.3ad）",
          d: "サーバーの複数の NIC を1つの論理 NIC にまとめること。IEEE 802.3ad（LACP）の方式なら、スイッチ側の EtherChannel と束を組む。",
          s: [BOND],
          r: "このサーバーも2本の NIC を LACP で SW2 の別の束（Po2）につないでいる。LACP は標準なので、Cisco 以外の機器とも組める。",
          c: [{ id: "srv-lacp", l: "LACP", ly: "L2", v: "lacp_rate slow（30秒）", r: "Linux の bonding も LACPDU を送り、SW2 の Po2 と束を組む。速度とデュプレックスのそろった NIC だけを束ねる。" }],
        },
      ],
    },
  ],
  links: [
    ["pc", "sw1"], ["sw1", "sw2"], ["sw2", "srv"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "那覇の物流倉庫。出荷場の SW1 とサーバー室の SW2 の間に 1Gbps のケーブルを4本引いた（Gi1/0/49〜52）。束ねないままだと STP がループを防ぐために3本を止め、使えるのは1本だけ。", path: ["sw1", "sw2"], on: ["s1-phys", "s1-cable", "s1-ec", "s1-lag", "s1-ecstp", "s1-stp"] },
    { t: "4本を同じ設定にそろえる（1000Mbps 全二重・トランク・ネイティブ VLAN 99・許可 VLAN 10,20,99）。SW1 に channel-group 1 mode active、SW2 に mode passive を入れると Port-channel1 が自動でできる。", path: ["sw1", "sw2"], on: ["s1-chg", "s1-po", "s1-l2ec", "s1-trunk", "s1-compat", "s1-duplex", "s1-nvlan", "s1-autoneg", "s1-dtp", "s1-actpas", "s2-lacp", "s2-ec"] },
    { t: "束ね方は3つある。標準の LACP（active／passive）、Cisco 独自の PAgP（desirable／auto）、交渉なしの mode on。ほかの機器とも組める LACP を選ぶ。", path: ["sw1"], on: ["s1-lacp", "s1-1ax", "s1-pagp", "s1-desauto", "s1-silent", "s1-pagpprio", "s1-on"] },
    { t: "SW1 は active なので、4本のそれぞれで自分から LACPDU を送る。宛先は 01:80:C2:00:00:02、EtherType 0x8809（Slow Protocols）。Actor 欄に自分のシステム ID・キー・ポートを入れる。", path: ["sw1", "sw2"], pk: [
      { seg: ["sw1", "sw2"], dmac: "01:80:C2:00:00:02", smac: "00:00:5E:00:53:B1", "EtherType": "0x8809（サブタイプ 1＝LACP）", "通る線": "Gi1/0/49", "Actor": "32768,00:00:5E:00:53:A1・キー 0x1・Gi1/0/49", "Partner": "（まだ知らない）", "Actor の State": "0x45", note: "送信元 MAC はポートごとの MAC。相手をまだ知らないので Defaulted のビットが立つ。" },
    ], on: ["s1-lacpdu", "s1-slow", "s1-mcast", "s1-actor", "s1-sysid", "s1-state"] },
    { t: "SW2 は passive なので、届いてから答える。Partner 欄に SW1 の値を書き返し、両端の認識がそろう。システム優先度は SW2 が 4096 で小さいので、どの線を束ねるかは SW2 が決める。", path: ["sw2", "sw1"], pk: [
      { seg: ["sw2", "sw1"], dmac: "01:80:C2:00:00:02", smac: "00:00:5E:00:53:C1", "EtherType": "0x8809（サブタイプ 1＝LACP）", "通る線": "Gi1/0/49", "Actor": "4096,00:00:5E:00:53:A2・キー 0x1・Gi1/0/49", "Partner": "32768,00:00:5E:00:53:A1・キー 0x1・Gi1/0/49", "Actor の State": "0x0C", note: "Partner 欄に SW1 から聞いた値を入れて返す。passive なので LACP_Activity のビットは 0。" },
    ], on: ["s2-lacp", "s1-actor", "s2-sysprio", "s2-sysid", "s2-portprio", "s1-sp", "s1-pp"] },
    { t: "キーと設定のそろった4本を全部束ねる。State は SW1 が 0x3D、SW2 が 0x3C（束ね中・送受信中）になり、以後は30秒ごとに LACPDU を送り合って相手が生きているか確かめる。", path: ["sw1", "sw2"], on: ["s1-key", "s1-state", "s1-rate", "s1-timeout", "s2-nbr", "s2-cnt"] },
    { t: "show etherchannel summary で確かめる。Po1(SU) LACP Gi1/0/49(P) Gi1/0/50(P) Gi1/0/51(P) Gi1/0/52(P)。S はレイヤ2、U は使用中、P は束ね中。", path: ["sw1"], on: ["s1-sum", "s1-fP", "s1-fSU", "s1-poshow", "s1-g49", "s1-g50", "s1-g51", "s1-g52"] },
    { t: "STP は Po1 を1つのポートとして見る。4本のどれも止めず、Po1 がフォワーディングになる。BPDU も Po1 の中の1本で運ぶ。", path: ["sw2", "sw1"], on: ["s1-ecstp", "s1-stp", "s1-pcost", "s1-bpdu", "s2-stp", "s2-bid", "s2-rpvst"] },
    { ip: 4, t: "出荷場の端末の電源を入れる。DHCP の DISCOVER はブロードキャストなので、SW1 は Po1 の1本だけに出して SW2 の DHCP サーバーへ届ける。192.168.10.21・ゲートウェイ 192.168.10.1 をもらう。", path: ["pc", "sw1", "sw2", "sw1", "pc"], on: ["pc-dhcp", "s2-dhcpd", "pc-addr", "pc-mask", "pc-gw", "s1-flood"] },
    { ip: 6, t: "出荷場の端末の電源を入れる。SW2 の Vlan10 が出す RA（マルチキャスト）が Po1 の1本を通って届き、端末は SLAAC で 2001:db8:a:10::21 を作る。", path: ["sw2", "sw1", "pc"], on: ["pc-slaac", "s2-ra", "pc-addr", "pc-gua", "pc-prefix", "pc-gw"] },
    { ip: 4, t: "出荷場の端末から在庫管理サーバー 192.168.20.10 を開く。宛先は自分の範囲の外なので、ゲートウェイ 192.168.10.1 の MAC を ARP のブロードキャストで尋ねる。SW1 は Po1 へは束の中の1本にだけ出す。", path: ["pc", "sw1", "sw2"], pk: [
      { seg: ["pc", "sw1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "ARP": "192.168.10.1 の MAC は？", "VLAN": "なし（アクセスポート）" },
      { seg: ["sw1", "sw2"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "ARP": "192.168.10.1 の MAC は？", "VLAN": "10（タグ付き）", "通る線": "Gi1/0/49", note: "Po1 は1つのポートなので、ブロードキャストも4本のうち1本だけを通る。Po1 へ出すときに VLAN 10 のタグが付く。" },
    ], on: ["pc-arp", "pc-arpreq", "pc-bcast", "pc-mask", "pc-gw", "s1-acc", "s1-flood", "s1-tag"] },
    { ip: 4, t: "SW2 の SVI が ARP リプライで MAC を返す。SW1 はその MAC を物理の線ではなく Po1 の先にいると覚え、端末は ARP キャッシュに入れる。", path: ["sw2", "sw1", "pc"], on: ["s2-gw", "s2-svi", "s2-arpt", "pc-arpcache", "pc-mac", "s1-mac", "s1-learn", "s1-macshow", "s2-mac"] },
    { ip: 6, t: "端末は fe80::1 の MAC を近隣要請（NS）で尋ね、SW2 が近隣広告（NA）で答える。マルチキャストの NS も Po1 では1本だけを通る。SW1 は答えの MAC を Po1 で覚える。", path: ["pc", "sw1", "sw2", "sw1", "pc"], on: ["pc-ndp", "pc-ns", "pc-snma", "pc-lla", "s2-ndp", "s1-learn", "s2-mac"] },
    { ip: 4, t: "TCP の SYN（192.168.10.21:50000 → 192.168.20.10:443）を送る。SW1 は送信元と宛先の IP からハッシュを計算し、その値（例 5）を受け持つ Gi1/0/51 に載せる。SW2 で VLAN 20 へルーティングする。", path: ["pc", "sw1", "sw2", "srv"], pk: [
      { seg: ["pc", "sw1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "192.168.10.21", dip: "192.168.20.10", ttl: "64", sport: "50000", dport: "443", "VLAN": "なし（アクセスポート）" },
      { seg: ["sw1", "sw2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "192.168.10.21", dip: "192.168.20.10", ttl: "64", sport: "50000", dport: "443", "VLAN": "10（タグ付き）", "通る線": "Gi1/0/51（ハッシュの値 5）", note: "SW1 は L2 なので MAC も IP も変えない。タグを付け、src-dst-ip のハッシュで4本から1本を選ぶ。" },
      { seg: ["sw2", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "192.168.10.21", dip: "192.168.20.10", ttl: "63", sport: "50000", dport: "443", "VLAN": "なし（VLAN 20 のアクセスポート）", note: "SW2 が VLAN 10 から 20 へルーティング。MAC を付け替え、TTL を1減らす。" },
    ], on: ["pc-tcp", "pc-3way", "pc-syn", "pc-port", "pc-eph", "pc-ip4hdr", "pc-encap", "s1-pf", "srv-addr", "s1-hash", "s1-srcdst", "s1-hv", "s1-conv", "s1-g51", "s2-ivr", "s2-ttl", "s2-v20", "srv-team"] },
    { ip: 6, t: "TCP の SYN（[2001:db8:a:10::21]:50000 → [2001:db8:a:20::10]:443）を送る。IPv6 でも送信元と宛先のアドレスからハッシュを計算し、例では Gi1/0/51 に載る。SW2 で VLAN 20 へルーティングする。", path: ["pc", "sw1", "sw2", "srv"], pk: [
      { seg: ["pc", "sw1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:a:10::21", dip: "2001:db8:a:20::10", ttl: "64", sport: "50000", dport: "443", "VLAN": "なし（アクセスポート）" },
      { seg: ["sw1", "sw2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:a:10::21", dip: "2001:db8:a:20::10", ttl: "64", sport: "50000", dport: "443", "VLAN": "10（タグ付き）", "通る線": "Gi1/0/51（例）", note: "IPv6 のアドレスもハッシュに入る。L2 の束なのでホップリミットは減らない。" },
      { seg: ["sw2", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "2001:db8:a:10::21", dip: "2001:db8:a:20::10", ttl: "63", sport: "50000", dport: "443", "VLAN": "なし（VLAN 20 のアクセスポート）", note: "SW2 のルーティングで MAC を付け替え、ホップリミットを1減らす。" },
    ], on: ["pc-tcp", "pc-3way", "pc-syn", "pc-port", "pc-eph", "pc-ip6hdr", "pc-encap", "srv-addr", "srv-gua", "s1-hash", "s1-srcdst", "s1-hv", "s1-conv", "s1-g51", "s2-ivr", "s2-ttl", "s2-v20", "srv-team"] },
    { t: "サーバーが SYN/ACK を返す。SW2 から SW1 への線は SW2 が自分で計算して選ぶ（例 Gi1/0/50）。行きと帰りが別の線でも、1つの向きの会話が1本に乗っていれば順番は乱れない。", path: ["srv", "sw2", "sw1", "pc"], pk: [
      { seg: ["srv", "sw2"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:50", sip: ["192.168.20.10", "2001:db8:a:20::10"], dip: ["192.168.10.21", "2001:db8:a:10::21"], ttl: "64", sport: "443", dport: "50000" },
      { seg: ["sw2", "sw1"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: ["192.168.20.10", "2001:db8:a:20::10"], dip: ["192.168.10.21", "2001:db8:a:10::21"], ttl: "63", sport: "443", dport: "50000", "VLAN": "10（タグ付き）", "通る線": "Gi1/0/50（SW2 のハッシュ）", note: "SW2 がルーティングして MAC を付け替え、自分のハッシュで線を選ぶ。行きの Gi1/0/51 とは別でよい。" },
      { seg: ["sw1", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: ["192.168.20.10", "2001:db8:a:20::10"], dip: ["192.168.10.21", "2001:db8:a:10::21"], ttl: "63", sport: "443", dport: "50000", "VLAN": "なし（アクセスポート）", note: "SW1 がタグを外して端末へ渡す。" },
    ], on: ["srv-https", "srv-3way", "srv-wk", "srv-gw", "srv-mac", "s2-hash", "s2-gw", "pc-3way"] },
    { t: "ほかの端末やハンディ端末の通信はアドレスの組が違うので別の値になり、4本に散らばる。1つの会話は1本に乗るので、端末1台の通信は 1Gbps を超えない。フレームを順番に配るラウンドロビンではない。", path: ["sw1", "sw2"], on: ["s1-conv", "s1-rr", "s1-xor", "s1-hv", "s1-g49", "s1-g50", "s1-g52", "s1-lbshow", "pc-seq"] },
    { t: "フォークリフトが Gi1/0/51 のケーブルを引っかけて切る。両端のポートがすぐにリンクダウンに気づき、Gi1/0/51 を束から外す。summary では Gi1/0/51(D)、Po1 は (SU) のまま。", path: ["sw1", "sw2"], on: ["s1-g51", "s1-linkdown", "s1-fD", "s1-fSU", "s1-intstat"] },
    { t: "残り3本でハッシュの値8つを 3:3:2 に配り直す（再ハッシュ）。端末の会話は Gi1/0/52 へ移る。切れた瞬間に線の上にあったフレームは失われ、TCP が再送で埋める。", path: ["pc", "sw1", "sw2", "srv"], pk: [
      { seg: ["pc", "sw1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["192.168.10.21", "2001:db8:a:10::21"], dip: ["192.168.20.10", "2001:db8:a:20::10"], ttl: "64", sport: "50000", dport: "443", "VLAN": "なし（アクセスポート）" },
      { seg: ["sw1", "sw2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["192.168.10.21", "2001:db8:a:10::21"], dip: ["192.168.20.10", "2001:db8:a:20::10"], ttl: "64", sport: "50000", dport: "443", "VLAN": "10（タグ付き）", "通る線": "Gi1/0/52（3本で配り直した受け持ち）", note: "変わるのは通る線だけ。MAC・IP・ポート・タグは同じ。" },
      { seg: ["sw2", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: ["192.168.10.21", "2001:db8:a:10::21"], dip: ["192.168.20.10", "2001:db8:a:20::10"], ttl: "63", sport: "50000", dport: "443", "VLAN": "なし（VLAN 20 のアクセスポート）" },
    ], on: ["s2-rehash", "s1-hv", "s1-g52", "pc-retx", "pc-seq", "s2-hash"] },
    { t: "STP からは Po1 が上がったまま。帯域が 4Gbps から 3Gbps に減っただけで、ルートポートもフォワーディングも変わらず、トポロジーの変化も起きない。MAC アドレステーブルも Po1 のままで、ARP キャッシュも調べ直さない。", path: ["sw1", "sw2"], on: ["s1-ecstp", "s1-tcn", "s1-learn", "s2-mac", "s2-learn", "s2-rpvst", "pc-arpcache"] },
    { t: "端末の画面は止まらず、在庫の照会と出荷登録が続く。ケーブルを替えると LACPDU のやり取りで Gi1/0/51 が自動で束に戻り、P になって受け持ちも 2:2:2:2 に戻る。", path: ["pc", "sw1", "sw2", "srv"], on: ["srv-https", "pc-tls", "s1-lacpdu", "s1-fP", "s1-g51", "pc-tcp", "srv-lacp", "s2-srvport"] },
    { t: "増やすなら同じ束に8本まで動く。9本目からは待機（H）になり、どれを待機にするかは決める側の SW2 のポート優先度で決まる。min-links で「2本を切ったら止める」も決められる。SW1 も L3 スイッチにするなら、no switchport で L3 EtherChannel にして Po1 に IP を付ける。", path: ["sw1", "sw2"], on: ["s1-max8", "s2-portprio", "s1-minmax", "s2-l3ec", "s2-nosw", "s2-routed", "s1-fI", "s1-fH", "s1-11", "s2-mec", "s1-ext"] },
  ],
  faults: [
    {
      id: "on-vs-passive", l: "片側が mode on、相手が passive（交渉が始まらない）",
      after: 3,
      at: "sw1",
      steps: [
        { t: "SW1 に誤って channel-group 1 mode on を入れた。on は LACPDU を送らない。SW2 は passive なので自分からも送らず、どちらも LACPDU を出さない。", path: ["sw1", "sw2"], on: ["s1-on", "s1-actpas", "s2-lacp", "s1-lacpdu"] },
        { t: "SW1 は交渉なしで4本を Po1(SU) に束ね、summary の Protocol 欄は「-」。SW2 は port-channel standalone-disable にしてあるので、相手の応答がない4本を単独のポートとしても使わずに止め、Gi1/0/49〜52(s)・Po1(SD) になる。show lacp neighbor は何も出ない。", path: ["sw1", "sw2"], on: ["s1-sum", "s1-fs", "s1-fSU", "s2-sum", "s2-sadis", "s2-nbr", "s2-cnt"] },
        { t: "端末の ARP（IPv6 では近隣要請）は SW1 の Po1 から出るが、SW2 の止まったポートで捨てられる。ゲートウェイの MAC が分からず、ブラウザは「サーバーに接続できません」、ping は「要求がタイムアウトしました」と出す。", path: ["pc", "sw1", "sw2"], on: ["pc-arp", "pc-ndp", "pc-gw", "s1-flood"] },
      ],
      check: "両端で show etherchannel summary を比べる（SW1 は Protocol「-」＝on、SW2 は (s)）。SW2 の show lacp neighbor が空なら相手が LACPDU を送っていないので、両端を mode active にそろえる。",
    },
    {
      id: "vlan-mismatch", l: "1本だけ許可 VLAN が違い、その線が suspended",
      after: 5,
      at: "sw1",
      steps: [
        { t: "Gi1/0/52 にだけ、物理ポートで switchport trunk allowed vlan 10 が残っていた。許可 VLAN がほかの3本（10,20,99）と違うので、束ねる条件に合わない。", path: ["sw1"], on: ["s1-compat", "s1-nvlan", "s1-g52", "s1-trunk"] },
        { t: "SW1 は Gi1/0/52 を一時停止にし、ログに %EC-5-CANNOT_BUNDLE2（vlan mask is different）を出す。summary は Gi1/0/49(P) Gi1/0/50(P) Gi1/0/51(P) Gi1/0/52(s)。", path: ["sw1", "sw2"], on: ["s1-sum", "s1-fs", "s1-fP", "s1-key"] },
        { t: "束は3本で動き、ハッシュの値8つは 3:3:2 に分かれて1本が混む。ふだんの照会は動くので気づきにくいが、朝の出荷の山では在庫画面の表示が遅くなる。この状態でもう1本切れると2本しか残らない。", path: ["pc", "sw1", "sw2", "srv"], on: ["s1-hv", "s1-hash", "s1-conv", "pc-tcp"] },
      ],
      check: "show etherchannel summary で (s) の線を探し、show interfaces trunk と show running-config interface Gi1/0/52 をほかの線と比べる。VLAN の設定は物理ポートではなく interface Port-channel1 に入れてそろえる。",
    },
    {
      id: "src-mac", l: "SW2 の負荷分散が初期値の src-mac のまま（戻りが1本に集中）",
      after: 15,
      at: "sw2",
      steps: [
        { t: "SW2 だけ port-channel load-balance を入れ忘れ、Catalyst 9300 の初期値 src-mac のまま。サーバーから端末への戻りは SW2 がルーティングするので、送信元 MAC はどれも Vlan10 の SVI の 00:00:5E:00:53:01 になる。", path: ["srv", "sw2", "sw1", "pc"], pk: [
          { seg: ["sw2", "sw1"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: ["192.168.20.10", "2001:db8:a:20::10"], dip: ["192.168.10.21", "2001:db8:a:10::21"], ttl: "63", sport: "443", dport: "50000", "VLAN": "10（タグ付き）", "通る線": "Gi1/0/50（送信元 MAC だけで計算）", note: "ほかの端末への戻りも送信元 MAC は同じ :01 なので、全部同じ値になる。" },
        ], on: ["s2-hash", "s2-srcmac", "s2-srcdst", "s2-ivr", "s2-gw"] },
        { t: "送信元が1つなのでハッシュの値も1つ。全部の端末への戻りが Gi1/0/50 の1本に集まり 1Gbps で頭打ちになる。ほかの3本は戻りの向きではほとんど空いている。", path: ["sw2", "sw1"], on: ["s1-hv", "s1-conv", "s1-g50", "s1-int", "s2-lbshow"] },
        { t: "朝の出荷の時間帯、端末の在庫画面やラベルのデータ取得が遅く、ときどきタイムアウトする。4本とも P で summary には異常が出ないので、束が原因だと気づきにくい。", path: ["pc"], on: ["pc-tcp", "pc-retx"] },
      ],
      check: "両端で show etherchannel load-balance を見て方式をそろえているか確かめ、show interfaces Gi1/0/49〜52 の出力レートを比べる（1本だけ高い）。両端を port-channel load-balance src-dst-ip にする。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    dot1q: {
      title: "802.1Q タグ付きの Ethernet フレーム（Po1 の上）", src: [IEEE1Q],
      fields: [
        ["宛先MACアドレス", 48, "ゲートウェイ（SW2 の Vlan10）宛てなら 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "端末の 00:00:5E:00:53:21。SW1 は変えない。"],
        ["TPID", 16, "0x8100。ここからタグが始まる印。"],
        ["PCP", 3, "優先度（CoS）。"], ["DEI", 1, "混んだときに先に捨ててよい印。"],
        ["VID", 12, "VLAN 番号。端末のフレームは 10。束のどの線を通っても同じ。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。"],
        ["FCS", 32, "誤りを見つける検査値。タグを付けたので SW1 が計算し直す。"],
      ],
    },
    lacpdu: {
      title: "LACPDU", src: [IEEE1AX, ECTRB],
      fields: [
        ["宛先MACアドレス", 48, "01:80:C2:00:00:02（Slow Protocols）。ブリッジが中継しないので1本の線の中だけで届く。"],
        ["送信元MACアドレス", 48, "送ったポートの MAC。SW1 の Gi1/0/49 なら 00:00:5E:00:53:B1。"],
        ["タイプ", 16, "0x8809（Slow Protocols）。"],
        ["サブタイプ", 8, "1＝LACP。"], ["バージョン", 8, "1。"],
        ["TLV 種別（Actor）", 8, "1。"], ["Actor 情報の長さ", 8, "20。"],
        ["Actor のシステム優先度", 16, "SW1 は 32768、SW2 は 4096。小さいほうが決める側。"],
        ["Actor のシステム", 48, "システム MAC。SW1 は 00:00:5E:00:53:A1。"],
        ["Actor のキー", 16, "束ねてよいまとまりの番号。ここでは 0x1。"],
        ["Actor のポート優先度", 16, "既定 32768。小さいポートから束ねる。"],
        ["Actor のポート番号", 16, "どのポートから送ったか。"],
        ["Actor の State", 8, "8ビットの状態（Activity・Timeout・Aggregation・Synchronization・Collecting・Distributing・Defaulted・Expired）。0x3D なら active で送受信中。"],
        ["予約", 24, "0。"],
        ["TLV 種別（Partner）", 8, "2。"], ["Partner 情報の長さ", 8, "20。"],
        ["Partner のシステム優先度・システム・キー・ポート優先度・ポート番号", 112, "相手から聞いた値を書き返す。合っていれば両端の認識がそろった印。"],
        ["Partner の State", 8, "相手から聞いた状態。"],
        ["予約", 24, "0。"],
        ["TLV 種別（Collector）", 8, "3。"], ["Collector 情報の長さ", 8, "16。"],
        ["CollectorMaxDelay", 16, "受け取ったフレームを渡すまでの最大の遅れ（10マイクロ秒単位）。"],
        ["予約", 96, "0。"],
        ["TLV 種別（Terminator）", 8, "0。ここで終わり。"], ["Terminator の長さ", 8, "0。"],
        ["予約", 400, "0（50バイト）。"],
        ["FCS", 32, "誤りを見つける検査値。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "SW2 のルーティングで 64 → 63。束の中では減らない。"],
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わると計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.10.21。src-dst-ip のハッシュに入る。"], ["宛先IPアドレス", 32, "192.168.20.10。これもハッシュに入る。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、ICMPv6 は 58。"], ["ホップリミット", 8, "SW2 のルーティングで 64 → 63。"],
        ["送信元IPアドレス", 128, "2001:db8:a:10::21。ハッシュに入る。"], ["宛先IPアドレス", 128, "2001:db8:a:20::10。ハッシュに入る。"],
      ],
    },
  },
};
