/*
  シナリオ82：那覇のデータセンターの会社が、2つの ISP と BGP でつなぎ（マルチホーム）、片方の ISP が止まっても利用者が自社のサービスに届く

  書き方は web.mjs と同じ（build.mjs が common/netmap/bgp.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  構成は仮の例：那覇のデータセンターの会社（AS 64500）が、自社のプレフィックス 203.0.113.0/24（2001:db8:100::/48）を持ち、
  境界ルーター R1 を ISP-A（AS 64501）に、R2 を ISP-B（AS 64502）につなぐ。R1 と R2 は iBGP で経路を分け合う。
  R1・R2 は network 文で自社のプレフィックスを広告し、プレフィックスリストで自社の経路だけを出す（トランジットにならない）。
  R2 は AS パスプリペンドで ISP-B 側の経路を長く見せ、入りの通信をふだんは ISP-A に寄せる。出ていく通信は LOCAL_PREF で ISP-A に寄せる。
  東京の利用者の ISP（AS 64496）は東京の IX で ISP-A・ISP-B の両方から経路を受け取り、AS_PATH の短い ISP-A 経由を選ぶ。
  途中で ISP-A の那覇の収容設備が止まると、BFD で1秒以内に気づいて BGP のピアを落とし、UPDATE の取り消し（withdrawn）が広がって ISP-B 経由に収束する。
  経路の正しさの検証（ROA・ROV）は rpki.mjs（シナリオ59）、DNS で拠点を振り分ける GSLB は gslb.mjs、社内の OSPF は ospf.mjs、
  専用線でクラウドと私設 AS の BGP を張るのは dx.mjs（シナリオ32）で扱う。ここはインターネットでの BGP のピア・属性・マルチホームが主役。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849・RFC 7042）と、説明用の AS 番号（RFC 5398 の 64496〜64511）。
    203.0.113.0/24（2001:db8:100::/48）… 那覇の会社（AS 64500）。Web サーバー 203.0.113.80（2001:db8:100::80）、R1 のループバック 203.0.113.251、R2 は .252
    198.51.100.0/24（2001:db8:a::/48）  … 東京の利用者の ISP（AS 64496）。利用者の PC は 198.51.100.10（2001:db8:a::10）
    192.0.2.0/30（2001:db8:fa::/64）    … R1（.2）と ISP-A（.1）の間。192.0.2.4/30（2001:db8:fb::/64）は R2（.6）と ISP-B（.5）の間
    192.0.2.128/26（2001:db8:fe::/64）  … 東京の IX のピアリング LAN。利用者の ISP .130、ISP-A .131、ISP-B .132
  MAC は 00:00:5E:00:53:xx（PC 0A・利用者の ISP 01/30・ISP-A 31/41・ISP-B 32/51・R1 42/61・R2 52/62・Web 80）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CBGP = { label: "Cisco「IP Routing: BGP Configuration Guide（Cisco IOS XE）— Configuring a Basic BGP Network」", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/iproute_bgp/configuration/xe-16/irg-xe-16-book/configuring-a-basic-bgp-network.html" };
const CBEST = { label: "Cisco「Select BGP Best-path Algorithm」", href: "https://www.cisco.com/c/en/us/support/docs/ip/border-gateway-protocol-bgp/13753-25.html" };
const CCASE = { label: "Cisco「Examine Border Gateway Protocol Case Studies」", href: "https://www.cisco.com/c/en/us/support/docs/ip/border-gateway-protocol-bgp/26634-bgp-toc.html" };
const CBFD = { label: "Cisco「IP Routing: BFD Configuration Guide（Cisco IOS XE）— Bidirectional Forwarding Detection」", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/iproute_bfd/configuration/xe-16/irb-xe-16-book/irb-bi-fwd-det.html" };
const JPAS = { label: "JPNIC「インターネット用語1分解説：AS とは」", href: "https://www.nic.ad.jp/ja/basics/terms/as.html" };
const JPASPOL = { label: "JPNIC「JPNIC における AS 番号割り当てに関するポリシー」新旧対照表（7.10 AS 番号割り当ての条件）", href: "https://www.nic.ad.jp/ja/ip/doc/01245.pdf" };
const JP2010 = { label: "JPNIC「JPNIC からの IP 事業に関するお知らせ」（2010年3月25日、2バイト・4バイトの AS 番号を区別せず割り当て）", href: "https://www.nic.ad.jp/ja/materials/ip/20100325/information.pdf" };
const JPIX = { label: "JPNIC「インターネット用語1分解説：IX とは」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" };
const JPIRR = { label: "JPNIC「JPIRR」", href: "https://www.nic.ad.jp/ja/irr/" };

export default {
  id: "bgp",
  order: 82,
  title: "那覇のデータセンターの会社が、2つの ISP と BGP でつなぎ（マルチホーム）、片方の ISP が止まっても利用者が自社のサービスに届く",
  lead: "那覇の会社（AS 64500）が ISP-A・ISP-B と eBGP のピアを張り（TCP 179、Idle〜Established）、自社のプレフィックスを network 文で広告する。プレフィックスリストで自社の経路だけを出し、AS パスプリペンドと LOCAL_PREF で通信をふだんは ISP-A に寄せる。東京の利用者の通信の途中で ISP-A が止まると、BFD で気づき、UPDATE の取り消しが広がって ISP-B 経由に収束する。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "dc", label: "那覇のデータセンター（サービス）", place: "naha", line: 0 },
    { id: "edge", label: "データセンターの境界（AS 64500）", place: "naha", line: 0 },
    { id: "ix", label: "東京の IX（ISP-A・ISP-B）", place: "tokyo", line: 0 },
    { id: "user", label: "利用者の会社と ISP（AS 64496）", place: "tokyo", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（データセンターは那覇、IX と利用者は東京・大手町あたり） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "データセンター（境界ルーター R1・R2 とサービス）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX（ISP-A・ISP-B）と利用者", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。ISP-A・ISP-B の回線が那覇から東京の IX まで行く道の例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道（那覇のデータセンターから東京の IX まで）
    routes: [
      { from: "naha", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張"), RFC(6793, "4オクテットの AS 番号"), RFC(6996, "プライベート用の AS 番号"),
    RFC(5398, "説明用の AS 番号"), RFC(7454, "BGP の運用とセキュリティ"), RFC(5880, "BFD"), RFC(5882, "BFD の使い方"), RFC(5492, "BGP の機能の通知"),
    RFC(1997, "BGP のコミュニティ属性"), RFC(1998, "コミュニティを使ったマルチホームの経路制御"), RFC(7908, "ルートリークの定義"), RFC(5082, "GTSM"),
    RFC(4632, "CIDR"), RFC(9293, "TCP"), RFC(5798, "VRRP 第3版"), RFC(4273, "BGP の MIB"), RFC(5881, "1ホップの BFD"), RFC(2918, "BGP のルートリフレッシュ"),
    RFC(7947, "IX のルートサーバー"), RFC(2439, "ルートフラップダンピング"), RFC(7196, "ルートフラップダンピングの値の見直し"),
    CBGP, CBEST, CCASE, CBFD, JPAS, JPASPOL, JP2010, JPIX, JPIRR,
  ],
  devices: [
    /* ---------------- 那覇のデータセンター（サービス） ---------------- */
    {
      id: "web", l: "Webサーバー", full: "自社のサービスの Web サーバー（www.example.jp）", zone: "dc", col: 0, row: 1, icon: "world-www", t: false,
      d: "Web のページやデータを返すサーバー。ここでは那覇のデータセンターにある、会社のサービスの入口。",
      s: [RFC(9293, "TCP")],
      r: "利用者が届きたい相手。どちらの ISP から入ってきても、同じアドレスのまま応える。",
      c: [
        {
          id: "web-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "203.0.113.80", v6: "2001:db8:100::80",
          r: "自社のプレフィックスの中のアドレス。ISP が止まっても変わらないので、DNS の答えも変えなくてよい。",
          c: [
            {
              id: "web-pi", l: "プロバイダ非依存アドレス", t: false, ly: "L3", v4: "203.0.113.0/24", v6: "2001:db8:100::/48",
              d: "特定の ISP から借りるのではなく、組織が JPNIC などから直接割り当てを受けるアドレス（PI アドレス）。どの ISP につないでも同じアドレスを使える。",
              s: [JPASPOL, RFC(4632, "CIDR")],
              r: "2つの ISP の両方から同じプレフィックスを広告できるのは、どちらの ISP のものでもない自社のアドレスだから。",
            },
            { id: "web-arec", l: "Aレコード", ly: "L7", v4: "www.example.jp → 203.0.113.80", v6: "AAAA：2001:db8:100::80", r: "ISP が切り替わっても答えは同じ。DNS で行き先を変える GSLB と違い、BGP では経路のほうが切り替わる。" },
          ],
        },
        { id: "web-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "203.0.113.1", v6: "2001:db8:100::1", r: "R1 と R2 が VRRP で分け合う仮想のアドレス。ふだんは R1 が受け持つ。", rel: ["r1-vrrp"] },
        { id: "web-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "利用者のブラウザと TLS でつながる。経路が切り替わっても TCP の接続は両端のアドレスとポートで決まるので、そのまま続く。" },
        { id: "web-tcp", l: "TCP", ly: "L4", v: "203.0.113.80:443 ⇔ 198.51.100.10:50000", r: "接続は両端のアドレスとポートの組で決まる。途中の道が変わっても組は同じなので、接続は切れない。" },
      ],
    },
    {
      id: "noc", l: "監視サーバー", full: "データセンターの監視サーバー（運用担当）", zone: "dc", col: 0, row: 0, icon: "activity", t: false,
      d: "ネットワーク機器の状態やログを集め、異常を運用担当に知らせるサーバー。",
      s: [RFC(4273, "BGP の MIB")],
      r: "BGP のピアが落ちた・戻ったを、ログやトラップで受け取り、運用担当に知らせる。",
      c: [
        { id: "noc-syslog", l: "syslog", ly: "L7", v: "%BGP-5-ADJCHANGE: neighbor 192.0.2.1 Down", r: "ピアの状態が変わると、ルーターがこの形のログを送る。落ちた時刻と理由（BFD・ホールドタイマーなど）が分かる。" },
        { id: "noc-trap", l: "SNMP トラップ", ly: "L7", r: "ピアが Established になったとき・そこから落ちたときに、ルーターから監視サーバーへ送られる。", c: [
          { id: "noc-mib", l: "BGP の MIB", t: false, ly: "L7", v: "bgpEstablishedNotification・bgpBackwardTransNotification", d: "BGP のピアの状態や経路の数を SNMP で読むための管理情報の定義。ピアの状態が変わったときの通知も決めている。", s: [RFC(4273, "BGP の MIB")], r: "ピアごとの状態（bgpPeerState）を定期的に読めば、トラップを取りこぼしても気づける。" },
        ] },
        {
          id: "noc-lg", l: "ルッキンググラス", t: false, ly: "L7",
          d: "ISP などが公開している、自分のルーターから見た BGP の経路を外部の人が調べられる Web の窓口。Looking Glass。",
          s: [RFC(7454, "BGP の運用とセキュリティ")],
          r: "ISP-A・ISP-B の外から、自社の 203.0.113.0/24 がどう見えているか（AS_PATH・届いているか）を確かめる。",
        },
        { id: "noc-ping", l: "ping", ly: "L3", r: "自社の外のアドレスから 203.0.113.80 へ届くかを確かめる。片方の ISP 経由だけを試すには送信元を選んで送る。" },
      ],
    },

    /* ---------------- データセンターの境界（AS 64500） ---------------- */
    {
      id: "r1", l: "R1（ISP-A側）", full: "境界ルーター R1（ISP-A につなぐ、AS 64500）", zone: "edge", col: 0, row: 1, icon: "router", t: false,
      d: "自社の AS の縁にあって、ほかの AS と BGP で経路を交換するルーター。",
      s: [RFC(4271, "BGP-4"), CBGP],
      r: "このシナリオの主役。ISP-A と eBGP、R2 と iBGP を張り、自社のプレフィックスを広告し、ISP-A が止まったら真っ先に気づく。",
      c: [
        {
          id: "r1-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", v: "AS 64500",
          d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。",
          s: [JPAS, RFC(4271, "BGP-4")],
          r: "那覇の会社は2つの ISP と独自の方針でつながるので、自分の AS を持つ。",
          c: [
            {
              id: "r1-asn", l: "AS番号", t: false, ly: "L3", v: "64500",
              d: "AS に割り当てる番号。日本では JPNIC が割り当てと管理をする。最初は16ビット、2007年1月1日からは32ビットの番号も使われている。",
              s: [JPAS],
              r: "router bgp 64500 で BGP を動かす。OPEN と AS_PATH にこの番号が入る。",
              c: [
                { id: "r1-2byte", l: "2バイトAS番号", t: false, ly: "L3", v: "0〜65535", d: "16ビットで表す AS 番号。もともとの BGP-4 はこの長さしか運べなかった。", s: [RFC(4271, "BGP-4"), JPAS], r: "64500 は2バイトに収まる。数が足りなくなり4バイトに広げた。" },
                { id: "r1-4byte", l: "4バイトAS番号", t: false, ly: "L3", v: "例：4200000000（ASPLAIN 形式）", d: "32ビットで表す AS 番号。対応しないルーターには 23456（AS_TRANS）を見せ、本当の番号は別の属性で運ぶ。JPNIC は2010年1月から2バイトと4バイトを区別せず割り当てる。", s: [RFC(6793, "4オクテットの AS 番号"), JP2010], r: "これから新しく割り当てを受けると4バイトのことが多い。OPEN の機能の通知で対応を確かめ合う。", rel: ["r1-4bcap"], c: [
                  { id: "r1-astrans", l: "AS_TRANS", t: false, ly: "L3", v: "23456", d: "4バイトの AS 番号に対応しないルーターに、2バイトの欄で代わりに見せる予約された番号。", s: [RFC(6793, "4オクテットの AS 番号")], r: "古いルーターの AS_PATH には 23456 と見えるが、本当の番号は AS4_PATH で運ばれる。" },
                  { id: "r1-as4path", l: "AS4_PATH", t: false, ly: "L3", d: "4バイトの AS 番号の並びを運ぶ、オプションの推移的な属性。4バイトに対応しないルーターはそのまま次へ渡す。", s: [RFC(6793, "4オクテットの AS 番号")], r: "対応するルーターは AS_PATH と AS4_PATH を組み合わせて本当の道を組み立て直す。" },
                  { id: "r1-asplain", l: "ASPLAIN 表記", t: false, ly: "L3", v: "4200000000（ASDOT なら 64086.59904）", d: "4バイトの AS 番号を、そのまま1つの10進数で書く表記。JPNIC は2010年4月から ASDOT からこの表記に変えた。", s: [JP2010], r: "設定やログでは番号を1つの数で書く。" },
                ] },
                { id: "r1-private", l: "プライベートAS", t: false, ly: "L3", v: "64512〜65534・4200000000〜4294967294", d: "組織の中だけで使うために予約された AS 番号。インターネットに出す経路の AS_PATH に残してはいけない。", s: [RFC(6996, "プライベート用の AS 番号")], r: "1つの ISP だけにつなぐなら、ISP が私設の AS で張り、上流へ出すときに消すこともある。2つの ISP と独自の方針でつなぐので、ここでは公の番号を使う。" },
                { id: "r1-docasn", l: "説明用のAS番号", t: false, ly: "L3", v: "64496〜64511", d: "文書や例に使うために予約された AS 番号。実際のインターネットでは使わない。32ビットでは 65536〜65551。", s: [RFC(5398, "説明用の AS 番号")], r: "このシナリオの 64496・64500・64501・64502 はすべてこの範囲。" },
              ],
            },
            {
              id: "r1-asrule", l: "AS番号の割り当て条件", t: false, ly: "L3",
              d: "JPNIC が AS 番号を割り当てる条件。BGP で他の AS と経路を交換すること、典型的には複数の AS と BGP でつなぎ、他の AS に任せられない独自の経路の方針を持つこと。",
              s: [JPASPOL],
              r: "2つの ISP とつなぐマルチホームは、まさにこの条件に当たる。",
            },
            {
              id: "r1-multihome", l: "マルチホーム", t: false, ly: "L3",
              d: "1つの組織のネットワークを、2つ以上の ISP（AS）につなぐこと。片方の ISP が止まっても、もう片方から通信を続けられる。",
              s: [RFC(1998, "コミュニティを使ったマルチホームの経路制御"), RFC(7454, "BGP の運用とセキュリティ")],
              r: "回線だけでなく ISP そのものを2つに分けるので、ISP-A の網全体が止まっても ISP-B から届く。",
            },
          ],
        },
        {
          id: "r1-peer", l: "BGP", full: "BGP のピア（ネイバー）", ly: "L7",
          r: "ISP-A と eBGP、R2 と iBGP の2つのピアを張る。BGP は TCP の上で動き、経路は相手と1対1で直接やり取りする。",
          c: [
            {
              id: "r1-ebgp", l: "eBGP", t: false, ly: "L7", v4: "192.0.2.2 ⇔ 192.0.2.1（AS 64501）", v6: "2001:db8:fa::2 ⇔ 2001:db8:fa::1",
              d: "違う AS のルーターどうしで張る BGP の接続。ふつうは直接つながった相手と張る。Cisco では TTL 1 で送るのが既定。",
              s: [RFC(4271, "BGP-4"), CBGP],
              r: "ISP-A のルーターと IPv4・IPv6 で別々に張る（ISP の多くはこうする）。",
              c: [
                { id: "r1-neighbor", l: "neighbor 文", t: false, ly: "L7", v: "neighbor 192.0.2.1 remote-as 64501", d: "BGP の相手のアドレスと AS 番号を設定するコマンド。相手の AS が自分と違えば eBGP、同じなら iBGP になる。", s: [CBGP], r: "IPv6 は neighbor 2001:db8:fa::1 remote-as 64501 を書き、address-family ipv6 で有効にする。" },
                { id: "r1-tcp179", l: "TCP 179", t: false, ly: "L4", v: "宛先ポート 179", d: "BGP が使う TCP のポート番号。どちらか片方が相手の 179 番へ接続を張る。", s: [RFC(4271, "BGP-4")], r: "3ウェイハンドシェイクが済んでから OPEN を送る。途中のファイアウォールで 179 番を止めると、ピアは Active のまま上がらない。" },
                { id: "r1-auth", l: "BGP の認証", t: false, ly: "L4", v: "例：neighbor 192.0.2.1 password …", d: "BGP の TCP の接続に鍵付きの検査値（TCP-MD5、より強い TCP-AO）を付け、なりすましや RST の打ち込みを防ぐこと。", s: [RFC(7454, "BGP の運用とセキュリティ")], r: "ISP-A と同じ鍵を決めて設定する。鍵が合わないと TCP の接続そのものができない。" },
                { id: "r1-multihop", l: "ebgp-multihop", t: false, ly: "L7", v: "neighbor … ebgp-multihop 2", d: "直接つながっていない相手（ループバックどうしなど）と eBGP を張るため、送る TTL を大きくする Cisco の設定。", s: [CBGP], r: "ここは ISP-A と直結なので使わない。TTL 1 のままだから、離れた場所からなりすましにくい。" },
              ],
            },
            {
              id: "r1-ibgp", l: "iBGP", t: false, ly: "L7", v: "203.0.113.251 ⇔ 203.0.113.252（ループバックどうし）",
              d: "同じ AS の中のルーターどうしで張る BGP の接続。外から受けた経路を AS の中に配る。iBGP で受けた経路は、ほかの iBGP の相手には渡さない。",
              s: [RFC(4271, "BGP-4")],
              r: "R1 と R2 が、それぞれの ISP から受けた経路を分け合う。片方の ISP が止まっても、もう片方の出口を知っている。",
              c: [
                { id: "r1-nhs", l: "next-hop-self", t: false, ly: "L7", v: "neighbor 203.0.113.252 next-hop-self", d: "iBGP の相手に経路を渡すとき、NEXT_HOP を自分のアドレスに書き換える設定。iBGP は既定では eBGP で受けた NEXT_HOP をそのまま渡す。", s: [CBGP], r: "R2 が ISP-A のアドレス 192.0.2.1 を知らなくても、R1 へ送れば届くようにする。" },
                { id: "r1-ibgprule", l: "iBGPのスプリットホライズン", t: false, ly: "L7", d: "iBGP で受け取った経路を、ほかの iBGP の相手には渡さない決まり。AS_PATH が増えない iBGP の中でのループを防ぐ。そのため iBGP はふつう全部の組でつなぐ（フルメッシュ）。", s: [RFC(4271, "BGP-4")], r: "境界ルーターが2台だけなので、R1 と R2 の1本で済む。" },
                { id: "r1-loopback", l: "ループバックインタフェース", t: false, ly: "L3", v: "203.0.113.251/32", d: "ルーターの中に作る仮想のインタフェース。物理のリンクが1本落ちても、別の道で届く限り使え続ける。", s: [CBGP], r: "iBGP はループバックどうしで張り、update-source loopback0 で送信元にする。" },
              ],
            },
            { id: "r1-routerid", l: "BGP識別子", t: false, ly: "L7", v: "203.0.113.251", d: "BGP のルーターを見分ける32ビットの番号（ルーター ID）。OPEN で知らせる。ふつうはループバックのアドレスを使う。", s: [RFC(4271, "BGP-4")], r: "最良経路の比べ方の最後のほうで、同点のときの決め手にも使う。" },
            {
              id: "r1-timers", l: "ホールドタイム", t: false, ly: "L7", v: "180 秒（キープアライブ 60 秒、Cisco の既定）",
              d: "相手から KEEPALIVE か UPDATE が届かないまま、ピアを生きているとみなしてよい長さ。OPEN で知らせ合い、小さいほうに決まる。RFC 4271 の推奨は 90 秒、キープアライブはその3分の1。",
              s: [RFC(4271, "BGP-4"), CBGP],
              r: "回線の向こうで ISP が止まっても、こちらのリンクが上がったままなら、最長 180 秒気づかない。だから BFD を足す。",
              rel: ["r1-bfd"],
              c: [
                { id: "r1-holdexp", l: "ホールドタイマーの満了", t: false, ly: "L7", v: "NOTIFICATION（コード 4 Hold Timer Expired）", d: "ホールドタイムの間に相手から何も届かなかったこと。NOTIFICATION を送ってピアを閉じ、相手から受けた経路を全部消す。", s: [RFC(4271, "BGP-4")], r: "BFD がないと、ここで初めて ISP-A の経路を消す。" },
              ],
            },
          ],
        },
        {
          id: "r1-fsm", l: "ネイバーの状態", t: false, ly: "L7",
          d: "BGP のピアが接続を張って経路を交換できるようになるまでの状態の移り変わり（有限状態機械）。Idle・Connect・Active・OpenSent・OpenConfirm・Established。",
          s: [RFC(4271, "BGP-4"), CBGP],
          r: "show ip bgp summary の State/PfxRcd 欄に出る。数字（受け取った経路の数）が出れば Established。",
          c: [
            { id: "r1-idle", l: "Idle", t: false, ly: "L7", d: "BGP がまだ何もしていない状態。始める合図で TCP の接続を試み始める。エラーのあともここへ戻る。", s: [RFC(4271, "BGP-4")], r: "設定した直後や、ピアが落ちた直後の状態。" },
            { id: "r1-connect", l: "Connect と Active", t: false, ly: "L7", d: "Connect は TCP の接続が張れるのを待っている状態。失敗すると Active に移り、接続を試み直す。", s: [RFC(4271, "BGP-4")], r: "Active のままなら、TCP 179 が通っていない・相手のアドレスや AS の設定違いを疑う。" },
            { id: "r1-connretry", l: "ConnectRetryTimer", t: false, ly: "L7", v: "推奨 120 秒", d: "TCP の接続に失敗したあと、次に接続を試みるまで待つ時間を数えるタイマー。", s: [RFC(4271, "BGP-4")], r: "ISP-A が戻っても、このタイマーの分だけピアの張り直しが遅れることがある。" },
            { id: "r1-opensent", l: "OpenSent", t: false, ly: "L7", d: "TCP の接続ができて OPEN を送り、相手の OPEN を待っている状態。", s: [RFC(4271, "BGP-4")], r: "届いた OPEN の AS 番号が neighbor 文と違えば、NOTIFICATION を返して落とす。" },
            { id: "r1-openconfirm", l: "OpenConfirm", t: false, ly: "L7", d: "相手の OPEN を受け入れて KEEPALIVE を送り、相手の KEEPALIVE を待っている状態。", s: [RFC(4271, "BGP-4")], r: "KEEPALIVE が届けば Established へ進む。" },
            { id: "r1-established", l: "Established", t: false, ly: "L7", d: "ピアができあがり、UPDATE で経路を交換できる状態。", s: [RFC(4271, "BGP-4")], r: "ここで初めて自社のプレフィックスを広告する。" },
          ],
        },
        {
          id: "r1-msg", l: "BGPのメッセージ", t: false, ly: "L7",
          d: "BGP がやり取りする4種類のメッセージ。OPEN（1）・UPDATE（2）・NOTIFICATION（3）・KEEPALIVE（4）。どれも 16 バイトのマーカー・長さ・種類の共通ヘッダーで始まる。",
          s: [RFC(4271, "BGP-4")],
          r: "TCP 179 の接続の上を、この4つが流れる。",
          c: [
            {
              id: "r1-open", l: "OPEN", t: false, ly: "L7", v: "My AS 64500・ホールドタイム 180・BGP 識別子 203.0.113.251",
              d: "TCP の接続ができた直後に送る最初のメッセージ。版・自分の AS 番号・ホールドタイム・BGP 識別子・オプション（機能の通知）を入れる。",
              s: [RFC(4271, "BGP-4")],
              r: "相手の AS 番号が設定と合うか、ホールドタイムをいくつにするかが、ここで決まる。",
              c: [
                { id: "r1-version", l: "BGPの版", t: false, ly: "L7", v: "4", d: "OPEN の最初の欄に入れる BGP の版の番号。今のインターネットは BGP-4。", s: [RFC(4271, "BGP-4")], r: "版が合わなければ NOTIFICATION（OPEN のエラー）を返す。" },
                {
                  id: "r1-cap", l: "機能の通知", t: false, ly: "L7", v: "Capabilities",
                  d: "OPEN のオプションで、自分が使える拡張の一覧を相手に知らせる仕組み（Capabilities）。両方が対応する機能だけを使う。",
                  s: [RFC(5492, "BGP の機能の通知")],
                  r: "4バイトの AS 番号、IPv4・IPv6 のどちらの経路を運ぶか、などを知らせ合う。",
                  c: [
                    { id: "r1-4bcap", l: "4バイトASの機能", t: false, ly: "L7", v: "機能コード 65", d: "4バイトの AS 番号を扱えることを知らせる機能。両方が対応すれば AS_PATH を4バイトで運ぶ。", s: [RFC(6793, "4オクテットの AS 番号")], r: "自分の番号が4バイトなら、OPEN の My AS 欄には 23456（AS_TRANS）を入れ、本当の番号はここで知らせる。" },
                    { id: "r1-mpcap", l: "マルチプロトコルの機能", t: false, ly: "L7", v: "機能コード 1（AFI 1＝IPv4、AFI 2＝IPv6）", d: "どのアドレスの種類（IPv4・IPv6 など）の経路を運べるかを知らせる機能。", s: [RFC(4760, "BGP のマルチプロトコル拡張")], r: "IPv6 のピアでは IPv6 ユニキャストを有効にする。" },
                    { id: "r1-rrcap", l: "ルートリフレッシュの機能", t: false, ly: "L7", v: "機能コード 2", d: "ピアを落とさずに、相手に経路を全部送り直してもらう ROUTE-REFRESH を使えることを知らせる機能。", s: [RFC(2918, "BGP のルートリフレッシュ")], r: "受け取る側のフィルタを変えたあと、ソフトリセットで経路をもらい直すのに使う。" },
                  ],
                },
                { id: "hdr-bgpopen", hdr: "bgpopen" },
              ],
            },
            {
              id: "r1-update", l: "UPDATE", t: false, ly: "L7",
              d: "経路を知らせる・取り消すメッセージ。取り消す経路（Withdrawn Routes）・パス属性・広告するプレフィックス（NLRI）を運ぶ。",
              s: [RFC(4271, "BGP-4")],
              r: "Established になったら、自社のプレフィックスをこれで ISP-A に知らせる。",
              c: [
                { id: "r1-nlri", l: "NLRI", t: false, ly: "L7", v4: "203.0.113.0/24", v6: "2001:db8:100::/48（MP_REACH_NLRI の中）", d: "Network Layer Reachability Information。UPDATE で「この宛先へ行ける」と知らせるプレフィックスの並び。", s: [RFC(4271, "BGP-4")], r: "自社のプレフィックスを1つだけ入れる。" },
                { id: "hdr-bgpupd", hdr: "bgpupd" },
              ],
            },
            { id: "r1-keepalive", l: "KEEPALIVE", t: false, ly: "L7", v: "60 秒ごと（19 バイト）", d: "共通ヘッダーだけの短いメッセージ。ピアが生きていることを知らせ、ホールドタイマーを始めからにする。", s: [RFC(4271, "BGP-4")], r: "経路に変化がなくても送り続ける。これが途絶えるとホールドタイマーが切れる。" },
            {
              id: "r1-notification", l: "NOTIFICATION", t: false, ly: "L7",
              d: "誤りを見つけたときに送り、直後に TCP の接続を閉じるメッセージ。エラーコードとサブコードで理由を知らせる。",
              s: [RFC(4271, "BGP-4")],
              r: "AS 番号の違い（OPEN のエラー）・ホールドタイマーの満了・管理者の停止（Cease）などで送る。",
              c: [{ id: "r1-errcode", l: "エラーコード", t: false, ly: "L7", v: "2 OPEN のエラー・4 Hold Timer Expired・6 Cease", d: "NOTIFICATION の理由の番号。1 ヘッダー・2 OPEN・3 UPDATE・4 ホールドタイマー満了・5 状態機械・6 Cease。", s: [RFC(4271, "BGP-4")], r: "show ip bgp neighbors の「Last reset」に出るので、落ちた理由が分かる。", c: [
                { id: "r1-cease", l: "Cease", t: false, ly: "L7", v: "コード 6", d: "致命的な誤りではなく、管理者の停止・経路数の上限超えなどの理由でピアを閉じるときの NOTIFICATION。", s: [RFC(4271, "BGP-4")], r: "ISP-A の maximum-prefix を超えたときも、このコードでピアが落ちる。" },
              ] }],
            },
          ],
        },
        {
          id: "r1-adv", l: "経路の広告", t: false, ly: "L7",
          d: "自分の AS のプレフィックスを、BGP の UPDATE で隣の AS に知らせること。",
          s: [RFC(4271, "BGP-4"), CBGP],
          r: "インターネットに「203.0.113.0/24 へは AS 64500 へ」と知らせる。これがないと、誰もサービスに届けない。",
          c: [
            {
              id: "r1-network", l: "network 文", t: false, ly: "L7", v4: "network 203.0.113.0 mask 255.255.255.0", v6: "network 2001:db8:100::/48",
              d: "BGP で広告するプレフィックスを指定するコマンド。経路表にプレフィックスとマスクがぴったり同じ経路があるときだけ広告する。",
              s: [CBGP],
              r: "OSPF の network 文と違い、インタフェースを選ぶのではなく、出す経路を選ぶ。",
              c: [{ id: "r1-null0", l: "Null0 へのスタティックルート", ly: "L3", v4: "ip route 203.0.113.0 255.255.255.0 Null0", v6: "ipv6 route 2001:db8:100::/48 Null0", r: "社内は細かく分けてあっても、/24 ちょうどの経路を経路表に置いて、network 文を必ず成り立たせる。" }],
            },
            { id: "r1-prefix", l: "プレフィックス", ly: "L3", v4: "203.0.113.0/24", v6: "2001:db8:100::/48", r: "広告する宛先のまとまり。2つの ISP の両方に同じプレフィックスを出す。" },
            {
              id: "r1-minlen", l: "最小の広告長", t: false, ly: "L3", v: "IPv4 は /24、IPv6 は /48 まで",
              d: "インターネットで受け取ってもらえる、いちばん長い（細かい）プレフィックス。IPv4 で /24、IPv6 で /48 より長い経路は、ふつう広告も受け取りもされない。",
              s: [RFC(7454, "BGP の運用とセキュリティ")],
              r: "/25 に分けて出すと多くの AS で捨てられる。自社は /24・/48 のまま出す。",
              c: [{ id: "r1-deagg", l: "経路の細分化", t: false, ly: "L3", d: "1つのプレフィックスを、より長い細かいプレフィックスに分けて広告すること。ロンゲストマッチで細かいほうが勝つので入りの寄せ方に使われるが、インターネットの経路表を増やす。", s: [RFC(7454, "BGP の運用とセキュリティ"), RFC(4632, "CIDR")], r: "/24 を /25 2本に分けて片方の ISP だけに出す手は、/24 が最小なので使えない。" }],
            },
            { id: "r1-agg", l: "経路集約", ly: "L3", v: "203.0.113.0/25 ＋ 203.0.113.128/25 → /24", r: "社内の細かい経路は外に出さず、/24 の1本にまとめて出す。中の1本が落ちても外の経路は変わらず、インターネットの経路表も増やさない。", c: [
              { id: "r1-summaryonly", l: "summary-only", t: false, ly: "L7", v: "aggregate-address 203.0.113.0 255.255.255.0 summary-only", d: "BGP で集約した経路だけを出し、中の細かい経路は出さないようにする aggregate-address のオプション。", s: [CBGP], r: "network 文の代わりに、BGP の表にある細かい経路から /24 を作って出すときに使う。" },
            ] },
            {
              id: "r1-mp", l: "MP-BGP", t: false, ly: "L7", ip: 6,
              d: "BGP のマルチプロトコル拡張。IPv6 などの経路を、MP_REACH_NLRI・MP_UNREACH_NLRI という属性に入れて運ぶ。",
              s: [RFC(4760, "BGP のマルチプロトコル拡張")],
              r: "IPv6 の経路は NLRI 欄ではなく、属性の中に入る。",
              c: [
                { id: "r1-mpreach", l: "MP_REACH_NLRI", t: false, ly: "L7", ip: 6, v: "AFI 2・ネクストホップ 2001:db8:fa::2・2001:db8:100::/48", d: "IPv6 などの経路を広告する属性（種類 14）。アドレスの種類・ネクストホップ・プレフィックスを入れる。", s: [RFC(4760, "BGP のマルチプロトコル拡張")], r: "IPv4 の NEXT_HOP 属性の代わりに、ネクストホップもこの中に入る。" },
                { id: "r1-mpunreach", l: "MP_UNREACH_NLRI", t: false, ly: "L7", ip: 6, v: "2001:db8:100::/48", d: "IPv6 などの経路を取り消す属性（種類 15）。IPv4 の Withdrawn Routes 欄にあたる。", s: [RFC(4760, "BGP のマルチプロトコル拡張")], r: "ISP-A が止まると、この属性で 2001:db8:100::/48 が取り消されていく。" },
              ],
            },
          ],
        },
        {
          id: "r1-attr", l: "パス属性", t: false, ly: "L7",
          d: "BGP の経路に付く性質の値。経路を選ぶ材料になる。必ず付ける ORIGIN・AS_PATH・NEXT_HOP のほか、LOCAL_PREF・MED・コミュニティなどがある。",
          s: [RFC(4271, "BGP-4")],
          r: "UPDATE のパス属性の欄に並ぶ。どの経路を選ぶか・選ばせるかは、属性の付け方で決まる。",
          c: [
            { id: "r1-wellknown", l: "必須の属性", t: false, ly: "L7", v: "ORIGIN・AS_PATH・NEXT_HOP", d: "どの BGP ルーターも理解し、経路を広告する UPDATE に必ず付けなければならない属性（well-known mandatory）。", s: [RFC(4271, "BGP-4")], r: "どれかが欠けた UPDATE は誤り（NOTIFICATION の UPDATE のエラー）になる。" },
            {
              id: "r1-aspath", l: "AS_PATH", t: false, ly: "L7", v: "64500（ISP-A を出ると 64501 64500）",
              d: "経路が通ってきた AS 番号の並び。eBGP の相手に出すたびに自分の番号を左に足す。短いほど選ばれやすい。",
              s: [RFC(4271, "BGP-4")],
              r: "右端の 64500 が経路の起点。",
              c: [
                { id: "r1-pathvector", l: "パスベクトル型", t: false, ly: "L7", d: "宛先までに通る AS の並び（パス）を経路と一緒に伝え、その並びと方針で経路を選ぶ方式。BGP がこの型。", s: [RFC(4271, "BGP-4")], r: "距離（ホップ数）やコストではなく、通る AS の並びと会社ごとの方針で道を選ぶ。" },{ id: "r1-loop", l: "ループの防止", t: false, ly: "L7", d: "受け取った経路の AS_PATH に自分の AS 番号があれば、その経路を捨てること。AS をまたぐ経路のループを防ぐ。", s: [RFC(4271, "BGP-4")], r: "自社の 203.0.113.0/24 が ISP 経由で戻ってきても、64500 が入っているので受け取らない。" }],
            },
            { id: "r1-nexthop", l: "NEXT_HOP", t: false, ly: "L7", v: "192.0.2.2", d: "その経路の宛先へ送るとき、次に渡すルーターのアドレス。eBGP では送り出すルーターが自分のアドレスにする。", s: [RFC(4271, "BGP-4")], r: "ISP-A は 203.0.113.0/24 宛てを 192.0.2.2（R1）へ送る。" },
            { id: "r1-origin", l: "ORIGIN", t: false, ly: "L7", v: "IGP（i）", d: "経路がどうやって BGP に入ったかを表す属性。IGP（network 文）・EGP・INCOMPLETE（再配布）。小さいほど選ばれやすい。", s: [RFC(4271, "BGP-4")], r: "network 文で入れたので IGP。show ip bgp の行の最後に i と出る。" },
            {
              id: "r1-lpref", l: "LOCAL_PREF", t: false, ly: "L7", v: "ISP-A から受けた経路に 200（既定は 100）",
              d: "同じ AS の中で、どの出口を使うかを決める属性。大きいほど優先。iBGP の相手にだけ渡し、AS の外へは出さない。",
              s: [RFC(4271, "BGP-4"), CCASE],
              r: "R1 で ISP-A から受けた経路を 200 にし、iBGP で R2 にも伝える。自社から出ていく通信は、ふだん ISP-A を使う。",
            },
            {
              id: "r1-med", l: "MED", t: false, ly: "L7", v: "例：0",
              d: "MULTI_EXIT_DISC。隣の AS に、自分の AS へのどの入口を使ってほしいかを伝える属性。小さいほど優先。ふつうは同じ隣の AS から来た経路どうしでしか比べない。",
              s: [RFC(4271, "BGP-4"), CBEST],
              r: "ISP-A と ISP-B は別の AS なので、MED で入りを寄せることはできない。だからプリペンドを使う（1つの ISP と2本でつなぐなら MED が効く）。",
            },
            { id: "r1-community", l: "コミュニティ", t: false, ly: "L7", v: "例：64502:80", d: "経路に付ける32ビットの札。受け取った AS は、札に応じて LOCAL_PREF を変えるなどの処理をする。意味は AS ごとに決める。", s: [RFC(1997, "BGP のコミュニティ属性"), RFC(1998, "コミュニティを使ったマルチホームの経路制御")], r: "ISP によっては、札を付けると ISP の中での LOCAL_PREF を下げてくれる。プリペンドより確実に入りを寄せられる。", c: [
              { id: "r1-noexport", l: "NO_EXPORT", t: false, ly: "L7", v: "65535:65281", d: "あらかじめ意味が決まったコミュニティの1つ。この札の付いた経路は、受け取った AS の外へ出さない。", s: [RFC(1997, "BGP のコミュニティ属性")], r: "ISP にだけ知らせたい細かい経路に付けておけば、インターネット全体には広がらない。" },
            ] },
            { id: "r1-weight", l: "Weight", t: false, ly: "L7", v: "既定 0（自分で作った経路は 32768）", d: "Cisco のルーターだけが持つ、そのルーターの中だけで効く優先度。大きいほど優先され、最良経路の比べ方の最初に見る。他のルーターには伝わらない。", s: [CBEST], r: "1台の中だけの話なので、R1 と R2 でそろえたい出口の選び方には LOCAL_PREF を使う。" },
          ],
        },
        {
          id: "r1-out", l: "出す経路のフィルタ", t: false, ly: "L7",
          d: "BGP の相手に出す経路を、プレフィックスや AS_PATH の条件で選び、合わないものを出さない設定。",
          s: [RFC(7454, "BGP の運用とセキュリティ"), CBGP],
          r: "自社の 203.0.113.0/24（2001:db8:100::/48）だけを出し、ISP-B から聞いた経路は ISP-A に出さない。",
          c: [
            { id: "r1-pfxlist", l: "プレフィックスリスト", t: false, ly: "L7", v4: "ip prefix-list OWN permit 203.0.113.0/24", v6: "ipv6 prefix-list OWN6 permit 2001:db8:100::/48", d: "プレフィックスと長さの範囲を並べた一覧。BGP の経路を、許す・捨てるで選ぶのに使う。最後に書かれていないものは捨てる。", s: [CBGP], r: "neighbor 192.0.2.1 prefix-list OWN out で ISP-A に出す経路を絞る。" },
            { id: "r1-aspathacl", l: "AS_PATHのフィルタ", t: false, ly: "L7", v: "ip as-path access-list 1 permit ^$", d: "AS_PATH を正規表現で調べて経路を選ぶ設定。^$ は空の AS_PATH、つまり自分の AS で生まれた経路だけに合う。", s: [CCASE, RFC(7454, "BGP の運用とセキュリティ")], r: "プレフィックスリストと二重にして、よその AS の経路を出す事故を防ぐ。" },
            { id: "r1-notransit", l: "トランジットにならない", t: false, ly: "L7", d: "ある ISP から受けた経路を別の ISP に出さず、自分の AS がよその通信の通り道（トランジット）にならないこと。出してしまうとルートリークになる。", s: [RFC(7454, "BGP の運用とセキュリティ"), RFC(7908, "ルートリークの定義")], r: "会社は ISP からトランジットを買う側。ISP-A と ISP-B の間の通信を那覇に通してはいけない。" },
          ],
        },
        {
          id: "r1-bfd", l: "BFD", ly: "L3", v: "300 ミリ秒ごと・3回失えば落ちたとみなす",
          r: "ISP-A のルーターと短い間隔で hello を送り合い、届かなくなったら BGP にすぐ知らせる。neighbor 192.0.2.1 fall-over bfd で BGP と結ぶ。",
          rel: ["r1-timers"],
          c: [
            { id: "r1-detect", l: "検出時間", t: false, ly: "L3", v: "300 ミリ秒 × 3 ＝ 900 ミリ秒", d: "BFD で相手が落ちたと判断するまでの時間。相手の送る間隔（交渉で決まる）に、検出の乗数を掛けたもの。", s: [RFC(5880, "BFD"), CBFD], r: "ホールドタイムの 180 秒に比べ、1秒足らずで ISP-A の経路を消せる。" },
            { id: "r1-bfdbgp", l: "BFDとBGPの連携", t: false, ly: "L3", d: "BFD がセッションの切断を見つけたら、すぐに上のプロトコル（BGP など）に知らせてピアを落とさせること。", s: [RFC(5882, "BFD の使い方"), CBFD], r: "BFD は経路を知らない。落ちたことを知らせるだけで、経路を消すのは BGP の仕事。" },
            { id: "r1-bfdport", l: "BFD のポート", t: false, ly: "L4", v: "UDP 3784", d: "直接つながった相手との BFD の制御パケットは UDP の宛先 3784 番で送る。", s: [RFC(5881, "1ホップの BFD")], r: "途中にフィルタがあれば UDP 3784 を通しておかないと BFD が上がらない。" },
          ],
        },
        {
          id: "r1-withdraw", l: "経路の取り下げ", t: false, ly: "L7",
          d: "UPDATE の Withdrawn Routes 欄（IPv6 は MP_UNREACH_NLRI）で、前に知らせたプレフィックスをもう使えないと伝えること。ピアが落ちたら、その相手から受けた経路も全部消す。",
          s: [RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張")],
          r: "ISP-A とのピアが落ちると、ISP-A は 203.0.113.0/24 を取り下げる UPDATE を東京の IX の相手に送る。",
        },
        {
          id: "r1-vrrp", l: "VRRP", ly: "L3", v4: "仮想アドレス 203.0.113.1", v6: "2001:db8:100::1",
          r: "Web サーバーのデフォルトゲートウェイを R1 と R2 で分け合う。R1 が止まったときだけ R2 が受け継ぐ。ISP-A が止まっても R1 は生きているので、出口は iBGP の経路で R2 へ回す。",
        },
        {
          id: "r1-show", l: "show ip bgp", t: false, ly: "L7", v: "*> 0.0.0.0 … 200 … 64501 i",
          d: "BGP の表（受け取った経路と属性）を出すコマンド。> の付いた行が最良経路。IPv6 は show bgp ipv6 unicast。",
          s: [CBGP],
          r: "どちらの ISP の経路が選ばれているか、LOCAL_PREF や AS_PATH の値と一緒に確かめる。",
          c: [
            { id: "r1-summary", l: "show ip bgp summary", t: false, ly: "L7", d: "BGP のピアの一覧と状態、受け取った経路の数を出すコマンド。", s: [CBGP], r: "ISP-A の行が Idle・Active になっていないか、受け取った数が出ているかを見る。" },
            { id: "r1-advroutes", l: "advertised-routes", t: false, ly: "L7", v: "show ip bgp neighbors 192.0.2.1 advertised-routes", d: "その相手に実際に出している経路の一覧を出すコマンド。", s: [CBGP], r: "203.0.113.0/24 だけが出ているか（よその経路を出していないか）を確かめる。" },
            { id: "r1-soft", l: "ソフトリセット", t: false, ly: "L7", v: "clear ip bgp 192.0.2.1 soft out", d: "ピアを落とさずに、フィルタや属性の設定を変えたあとの経路を出し直す・受け直すこと。", s: [CBGP], r: "プレフィックスリストを直したあと、ピアを切らずに反映させる。" },
            { id: "r1-showbgproute", l: "show ip route bgp", t: false, ly: "L3", d: "経路表のうち、BGP で入れた経路（B の印）だけを出すコマンド。", s: [CBGP], r: "デフォルトルートの次の宛先が 192.0.2.1（ISP-A）か R2 かで、出口がどちらかが分かる。" },
          ],
        },
      ],
    },
    {
      id: "r2", l: "R2（ISP-B側）", full: "境界ルーター R2（ISP-B につなぐ、AS 64500）", zone: "edge", col: 0, row: 0, icon: "router", t: false,
      d: "自社の AS の縁にあって、ほかの AS と BGP で経路を交換するルーター。",
      s: [RFC(4271, "BGP-4"), CBGP],
      r: "ISP-B につなぐ2台目。ふだんは予備の出入口で、ISP-A が止まると全部の通信を引き受ける。",
      c: [
        { id: "r2-ebgp", l: "eBGP", full: "eBGP（ISP-B と）", t: false, ly: "L7", v4: "192.0.2.6 ⇔ 192.0.2.5（AS 64502）", v6: "2001:db8:fb::2 ⇔ 2001:db8:fb::1", d: "違う AS のルーターどうしで張る BGP の接続。", s: [RFC(4271, "BGP-4")], r: "R1 と同じ手順でピアを張る。BFD も ISP-B との間で動かす。" },
        {
          id: "r2-prepend", l: "ASパスプリペンド", t: false, ly: "L7", v: "set as-path prepend 64500 64500",
          d: "広告する経路の AS_PATH に、自分の AS 番号を余分に繰り返して足し、道を長く見せること。相手から見てその経路を選ばれにくくする。",
          s: [CCASE],
          r: "ISP-B へ出す経路を「64500 64500 64500」にする。インターネットから見て ISP-B 経由が2つ長くなり、入りの通信はふだん ISP-A に寄る。",
          c: [
            { id: "r2-inbound", l: "入りの通信の制御", t: false, ly: "L7", d: "よその AS が自分の AS へ送ってくる通信の入口を、広告の仕方（プリペンド・コミュニティ・MED など）で寄せること。決めるのは相手なので、確実には寄せられない。", s: [CCASE, RFC(1998, "コミュニティを使ったマルチホームの経路制御")], r: "相手が LOCAL_PREF で ISP-B を優先していれば、プリペンドしても ISP-B から入ってくる。" },
            { id: "r2-routemap", l: "ルートマップ", t: false, ly: "L7", v: "route-map TO-ISPB permit 10", d: "条件（match）に合う経路に、属性の書き換え（set）を当てる設定のまとまり。BGP の相手ごとに入りと出に付ける。", s: [CBGP, CCASE], r: "match でプレフィックスリスト OWN に合う経路を選び、set as-path prepend を当てる。" },
          ],
        },
        { id: "r2-lpref", l: "LOCAL_PREF（既定）", t: false, ly: "L7", v: "100", d: "同じ AS の中で、どの出口を使うかを決める属性。大きいほど優先。", s: [RFC(4271, "BGP-4")], r: "ISP-B から受けた経路は既定の 100 のまま。R1 経由（200）が負けている間は使われない。" },
        { id: "r2-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0（ISP-A・ISP-B から）", v6: "::/0", r: "両方の ISP からデフォルトルートを BGP で受け取る。どちらを使うかは LOCAL_PREF で決まる。" },
        { id: "r2-backup", l: "予備の経路", t: false, ly: "L3", d: "BGP の表に残っているが、最良経路に選ばれていない経路。最良経路が消えると、計算し直して次の候補が選ばれる。", s: [RFC(4271, "BGP-4"), CBEST], r: "ISP-B 経由の経路は、ふだんも BGP の表に残っている。ISP-A の経路が消えると、計算し直すだけですぐ最良経路になる。" },
        { id: "r2-asym", l: "非対称ルーティング", ly: "L3", r: "入りと出が別の ISP を通ること。出は LOCAL_PREF、入りはプリペンドで両方とも ISP-A に寄せ、ファイアウォールなどで行きと帰りがずれないようにする。" },
      ],
    },

    /* ---------------- 東京の IX（ISP-A・ISP-B） ---------------- */
    {
      id: "ispa", l: "ISP-A", full: "ISP-A のルーター（AS 64501、東京の IX）", zone: "ix", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "インターネットへの接続（トランジット）を売る ISP のルーター。顧客から受けた経路をほかの AS に伝える。",
      s: [RFC(7454, "BGP の運用とセキュリティ")],
      r: "那覇の会社のふだんの出入口。途中で那覇の収容設備が止まり、会社の経路を取り下げる。",
      c: [
        { id: "a-transit", l: "トランジット", t: false, ly: "L7", d: "ISP が顧客の経路をインターネット全体に伝え、インターネット全体の経路を顧客に渡す、お金を払って買う接続のサービス。", s: [RFC(7454, "BGP の運用とセキュリティ")], r: "会社は ISP-A と ISP-B の両方からトランジットを買い、フルルートかデフォルトルートを受け取る。" },
        { id: "a-custfilter", l: "顧客経路のフィルタ", t: false, ly: "L7", v: "AS 64500 からは 203.0.113.0/24・2001:db8:100::/48 だけ受け取る", d: "顧客から受け取る経路を、その顧客が持つプレフィックスだけに絞る設定。IRR の登録などをもとに作る。", s: [RFC(7454, "BGP の運用とセキュリティ"), JPIRR], r: "会社が設定を間違えてよその経路を出しても、ISP-A のところで止まる（二重の守り）。" },
        { id: "a-irr", l: "IRR", t: false, ly: "L7", v: "例：JPIRR に route オブジェクトを登録", d: "Internet Routing Registry。どの AS がどのプレフィックスを広告するかを登録しておくデータベース。日本では JPNIC が JPIRR を運用する。", s: [JPIRR], r: "会社は 203.0.113.0/24 を AS 64500 が出すと登録し、ISP はそれを見てフィルタを作る。" },
        { id: "a-maxpfx", l: "最大経路数の制限", t: false, ly: "L7", v: "neighbor 192.0.2.2 maximum-prefix 10", d: "相手から受け取る経路の数に上限を決め、超えたらピアを落とすか警告する設定。", s: [RFC(7454, "BGP の運用とセキュリティ"), CBGP], r: "顧客がまちがってフルルートを流しても、数で気づいて止められる。" },
        { id: "a-ix", l: "IX", t: false, ly: "L2", v: "ピアリング LAN 192.0.2.128/26", d: "多くの ISP やデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [JPIX], r: "ISP-A・ISP-B・利用者の ISP が、東京の IX の同じ LAN につながり、BGP で経路を交換する。" },
        { id: "a-peering", l: "ピアリング", t: false, ly: "L7", d: "ISP どうしが、お互いの顧客の経路だけを交換して直接つなぐこと。トランジットと違い、ふつうはお金をやり取りしない。", s: [RFC(7454, "BGP の運用とセキュリティ")], r: "ISP-A と利用者の ISP は IX でピアリングしている。会社の経路は ISP-A の顧客の経路として渡る。" },
        { id: "a-fullroute", l: "フルルート", t: false, ly: "L7", d: "インターネットで広告されている経路を全部まとめたもの。トランジットの顧客は、フルルートかデフォルトルートだけかを選んで受け取る。", s: [RFC(7454, "BGP の運用とセキュリティ")], r: "会社はデフォルトルートだけを受け取る。フルルートを受け取ると宛先ごとに近い ISP を選べるが、ルーターのメモリが多く要る。" },
        { id: "a-custpref", l: "顧客の経路を優先", t: false, ly: "L7", d: "ISP が、顧客から受けた経路を、ピアリングや上流から受けた経路より LOCAL_PREF を高くして優先する運用。顧客の経路はお金をもらって運ぶ経路だから。", s: [RFC(7908, "ルートリークの定義"), RFC(1998, "コミュニティを使ったマルチホームの経路制御")], r: "だから会社が間違って出した経路は、ISP-A の中で強く選ばれてしまう（ルートリークの怖さ）。" },
        { id: "a-pop", l: "収容設備", t: false, ly: "L2", v: "那覇の局舎（仮の例）", d: "ISP が顧客の回線を引き込み、自分の網につなぐ拠点と機器（POP）。", s: [JPIX], r: "このシナリオでは、ここが止まって R1 と ISP-A の間の通信が途絶える。" },
      ],
    },
    {
      id: "ispb", l: "ISP-B", full: "ISP-B のルーター（AS 64502、東京の IX）", zone: "ix", col: 0, row: 0, icon: "building-broadcast-tower", t: false,
      d: "インターネットへの接続（トランジット）を売る ISP のルーター。顧客から受けた経路をほかの AS に伝える。",
      s: [RFC(7454, "BGP の運用とセキュリティ")],
      r: "那覇の会社の予備の出入口。ISP-A が止まると、利用者の通信はここを通る。",
      c: [
        { id: "b-recv", l: "受け取ったAS_PATH", t: false, ly: "L7", v: "64500 64500 64500 → 出すときは 64502 64500 64500 64500", d: "BGP で受け取った経路の AS_PATH。eBGP の相手へ出すときに、自分の AS 番号を左に足す。", s: [RFC(4271, "BGP-4")], r: "プリペンドされたまま伝わるので、インターネットのどこから見ても ISP-B 経由は長い。" },
        { id: "b-bfd", l: "BFD", ly: "L3", v: "300 ミリ秒ごと・3回", r: "ISP-B と R2 の間でも動かす。予備の道が壊れていても、すぐに気づける。" },
        { id: "b-gtsm", l: "GTSM", t: false, ly: "L4", v: "TTL 255 で送り、254 以下は捨てる", d: "Generalized TTL Security Mechanism。BGP のパケットを TTL 255 で送り、受け手は 255 のものだけ受け取る。直接つながっていない遠くからのなりすましを防ぐ。", s: [RFC(5082, "GTSM"), RFC(7454, "BGP の運用とセキュリティ")], r: "ISP-B は顧客とのピアに TTL セキュリティを使う。両端で設定をそろえないとピアが上がらない。" },
        { id: "b-removeprivate", l: "プライベートASの削除", t: false, ly: "L7", d: "私設の AS 番号で張った顧客の経路を上流へ出すとき、AS_PATH からその番号を消すこと。", s: [RFC(6996, "プライベート用の AS 番号")], r: "AS を持たない小さな顧客なら ISP-B はこうする。会社は公の AS 64500 なので、そのまま伝える。" },
        { id: "b-defaultorig", l: "デフォルトルートの送信", t: false, ly: "L7", v: "neighbor 192.0.2.6 default-originate", d: "BGP の相手に 0.0.0.0/0（::/0）を送る設定。顧客はこれを出口に使う。", s: [CBGP], r: "ISP-B は会社にデフォルトルートだけを送る。ISP-A も同じ。" },
      ],
    },

    /* ---------------- 利用者の会社と ISP（東京） ---------------- */
    {
      id: "uisp", l: "利用者のISP", full: "利用者の ISP の境界ルーター（AS 64496、東京の IX）", zone: "user", col: 0, row: 1, icon: "router", t: false,
      d: "利用者がつながる ISP の、ほかの AS と BGP で経路を交換するルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "東京の IX で ISP-A と ISP-B の両方から 203.0.113.0/24 を受け取り、どちらを使うかを決める。利用者の通信の行き先はここで決まる。",
      c: [
        {
          id: "u-rib", l: "BGPテーブル", t: false, ly: "L7",
          d: "BGP で受け取った経路を、属性と一緒に宛先ごとに並べた表。同じ宛先に複数の道があれば、全部持っておいて最良の1本を選ぶ。",
          s: [RFC(4271, "BGP-4")],
          r: "203.0.113.0/24 への道が2本並ぶ。片方が消えても、もう片方がすぐ使える。",
          c: [
            { id: "u-patha", l: "ISP-A経由の経路", t: false, ly: "L7", v: "AS_PATH 64501 64500・NEXT_HOP 192.0.2.131", d: "ISP-A から受け取った 203.0.113.0/24 の経路。", s: [RFC(4271, "BGP-4")], r: "AS が2つだけの短い道。" },
            { id: "u-pathb", l: "ISP-B経由の経路", t: false, ly: "L7", v: "AS_PATH 64502 64500 64500 64500・NEXT_HOP 192.0.2.132", d: "ISP-B から受け取った 203.0.113.0/24 の経路。", s: [RFC(4271, "BGP-4")], r: "プリペンドで AS が4つに見える長い道。" },
            { id: "u-adjrib", l: "Adj-RIB-In", t: false, ly: "L7", d: "隣の相手から受け取った経路を、方針を当てる前の姿のまま覚えておく表。", s: [RFC(4271, "BGP-4")], r: "ISP-A のピアが落ちると、ISP-A から受けた分がまるごと消える。" },
          ],
        },
        {
          id: "u-best", l: "BGP の最良経路選択", ly: "L7",
          r: "Weight・LOCAL_PREF が同じなので、AS_PATH の短い ISP-A 経由を選ぶ。MED は隣の AS が違うので比べない。",
          rel: ["r1-aspath", "r1-med"],
          c: [{ id: "u-aspathlen", l: "AS_PATH の長さの比較", t: false, ly: "L7", v: "2 ＜ 4", d: "Weight・LOCAL_PREF・自分で作った経路かどうかで決まらないとき、AS_PATH に並ぶ AS の数が少ない経路を選ぶ段階。", s: [CBEST], r: "プリペンドが効くのはこの段階。相手が LOCAL_PREF で決めていれば、ここまで来ない。" }, { id: "u-tiebreak", l: "同点のときの決め手", t: false, ly: "L7", d: "属性が全部同じ経路どうしでは、古くから使っている eBGP の経路、BGP 識別子の小さい相手、などの順で1本に決める。", s: [CBEST], r: "ここでは AS_PATH の長さで決まるので、そこまで進まない。" }],
        },
        { id: "u-bgproute", l: "BGP の経路", ly: "L3", v: "B 203.0.113.0/24 [20/0] via 192.0.2.131", r: "選んだ1本が経路表に B として入る。[20/0] の 20 は eBGP の AD。" },
        { id: "u-ad", l: "アドミニストレーティブディスタンス", ly: "L3", v: "eBGP 20・iBGP 200", r: "同じ宛先を別のルーティングプロトコルでも知っていたら、AD の小さいほうを経路表に入れる。" },
        { id: "u-ecmp", l: "ECMP", ly: "L3", r: "BGP は既定では最良の1本だけを使う。AS_PATH の長さも違うので、2つの ISP に分散はしない。" },
        { id: "u-rs", l: "IXのルートサーバー", t: false, ly: "L7", d: "IX で、多くの参加者の経路を集めて配り直す BGP のサーバー。参加者は1つのピアで多くの相手と経路を交換できる。", s: [RFC(7947, "IX のルートサーバー")], r: "ここでは利用者の ISP が ISP-A・ISP-B と直接ピアを張っている。ルートサーバー経由でも経路の選び方は同じ。" },
        { id: "u-lpm", l: "ロンゲストマッチ", ly: "L3", r: "203.0.113.80 宛ては 203.0.113.0/24 の経路に当たる。/24 より細かい経路はどこからも来ないので、この1本で決まる。" },
        { id: "u-nexthop", l: "ネクストホップ", ly: "L3", v: "192.0.2.131（ISP-A）→ 止まると 192.0.2.132（ISP-B）", r: "経路の NEXT_HOP 属性から決まる、IX で次に渡す相手。" },
        {
          id: "u-conv", l: "収束", t: false, ly: "L3",
          d: "経路の変化のあと、関係するルーターが経路を選び直し、全体の経路表が新しい状態で落ち着くこと。",
          s: [RFC(4271, "BGP-4")],
          r: "ISP-A の取り下げを受けて ISP-B 経由に切り替わる。BGP は AS をまたいで次々に伝わるので、IGP より時間がかかる。",
          c: [{ id: "u-mrai", l: "広告の最小間隔", t: false, ly: "L7", v: "eBGP は 30 秒（RFC 4271 の推奨値）", d: "同じ宛先についての UPDATE を、同じ相手に続けて送るときに空ける最小の時間（MinRouteAdvertisementIntervalTimer）。経路が揺れるたびに UPDATE があふれるのを防ぐ。", s: [RFC(4271, "BGP-4")], r: "取り下げのあとに出し直す経路が、この間隔の分だけ遅れて届くことがある。" },
            { id: "u-rfd", l: "ルートフラップダンピング", t: false, ly: "L7", d: "出たり消えたりを繰り返す経路に罰点をため、しばらく使わないようにする仕組み。強すぎると戻った経路の復帰まで遅れるので、値をゆるめることが勧められている。", s: [RFC(2439, "ルートフラップダンピング"), RFC(7196, "ルートフラップダンピングの値の見直し")], r: "ISP-A が何度も落ちたり戻ったりすると、戻った経路がしばらく使われないことがある。" }],
        },
      ],
    },
    {
      id: "pc", l: "PC", full: "利用者の PC（東京の会社）", zone: "user", col: 1, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。Web ブラウザが HTTPS のクライアントになり、OS がその下の TCP/IP の処理をする。",
      s: [RFC(9293, "TCP")],
      r: "このシナリオの出発点。那覇のサービスを使っている最中に ISP-A が止まるが、少し待つだけで続けられる。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "198.51.100.10", v6: "2001:db8:a::10",
          r: "利用者の ISP のプレフィックスから借りたアドレス。宛先は 203.0.113.80（2001:db8:100::80）。",
          c: [{ id: "pc-ds", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方で同じサービスへ行ける。BGP の経路も IPv4 と IPv6 で別々に流れ、別々に取り下げられる。" }],
        },
        { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "198.51.100.1", v6: "fe80::1", r: "宛先 203.0.113.80 は自分のネットワークの外なので、利用者の ISP のルーターへ渡す（途中の社内の機器は省いた）。" },
        { id: "pc-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "サービスの画面を開いている最中に、経路の切り替わりが起きる。" },
        { id: "pc-ttl", l: "TTL", ly: "L3", v: "64 → ルーターごとに1減る", r: "通る ISP が変わると、途中のルーターの数が変わり、着いたときの値も変わる（IPv6 ではホップリミット）。" },
        { id: "pc-retrans", l: "再送", tc: ["ccna"], ly: "L4", r: "経路が切り替わる1秒ほどの間に落ちたパケットは、TCP が ACK の来ないのに気づいて送り直す。利用者には少し止まって見えるだけ。" },
        { id: "pc-traceroute", l: "traceroute", ly: "L3", r: "通る道のルーターを順に出す。ふだんは ISP-A のルーターが、切り替わったあとは ISP-B のルーターが並ぶ。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "uisp"], ["uisp", "ispa"], ["uisp", "ispb"], ["ispa", "r1"], ["ispb", "r2"], ["r1", "r2"],
    ["r1", "web"], ["r2", "web"], ["noc", "web"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "R1 が ISP-A のルーターの TCP 179 番へ接続を張る（IPv4 と IPv6 で別々のピア）。BGP の状態は Idle から Connect へ。3ウェイハンドシェイクが済むまで BGP のメッセージは流れない。", path: ["r1", "ispa", "r1"], on: ["r1-peer", "r1-ebgp", "r1-neighbor", "r1-tcp179", "r1-auth", "r1-fsm", "r1-idle", "r1-connect"] },
    { t: "両方が OPEN を送る（OpenSent）。自分の AS 番号・ホールドタイム・BGP 識別子と、4バイト AS や IPv4／IPv6 を運べるかの機能を知らせ、AS 番号が neighbor 文と合うかを確かめる。", path: ["r1", "ispa", "r1"], pk: [
      { seg: ["r1", "ispa"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:42", sip: ["192.0.2.2", "2001:db8:fa::2"], dip: ["192.0.2.1", "2001:db8:fa::1"], ttl: "1", sport: "50179", dport: "179", "メッセージ": "OPEN", "My AS": "64500", "ホールドタイム": "180", "BGP 識別子": "203.0.113.251", note: "eBGP は直接つながった相手と話すので、Cisco の既定では TTL 1 で送る。" },
      { seg: ["ispa", "r1"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:41", sip: ["192.0.2.1", "2001:db8:fa::1"], dip: ["192.0.2.2", "2001:db8:fa::2"], ttl: "1", sport: "179", dport: "50179", "メッセージ": "OPEN", "My AS": "64501", "ホールドタイム": "180", "BGP 識別子": "192.0.2.201", note: "向きが逆になるのでアドレスとポートが入れ替わる。ホールドタイムは両方の小さいほう（ここでは 180 秒）に決まる。" },
    ], on: ["r1-msg", "r1-open", "r1-cap", "r1-4bcap", "r1-mpcap", "r1-opensent", "r1-asn", "r1-routerid", "r1-timers"] },
    { t: "OPEN を受け入れたら KEEPALIVE を返す（OpenConfirm）。相手の KEEPALIVE が届いて Established。show ip bgp summary に受け取った経路の数が出る。", path: ["r1", "ispa", "r1"], on: ["r1-keepalive", "r1-openconfirm", "r1-established", "r1-summary"] },
    { t: "R2 も ISP-B と同じ手順でピアを張る。ISP-B は GTSM（TTL 255）を使うので R2 もそろえる。R1 と R2 はループバックどうしで iBGP を張り、next-hop-self で受けた経路を分け合う。", path: ["r2", "ispb", "r2", "r1"], on: ["r2-ebgp", "b-gtsm", "r1-ibgp", "r1-nhs", "r1-multihome"] },
    { ip: 4, t: "R1 が network 文で 203.0.113.0/24 を UPDATE に入れて ISP-A へ広告する。経路表に Null0 への /24 があるので network 文が成り立つ。属性は ORIGIN IGP・AS_PATH 64500・NEXT_HOP 192.0.2.2。", path: ["r1", "ispa"], pk: [
      { seg: ["r1", "ispa"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:42", sip: "192.0.2.2", dip: "192.0.2.1", ttl: "1", sport: "50179", dport: "179", "メッセージ": "UPDATE", "NLRI": "203.0.113.0/24", "ORIGIN": "IGP", "AS_PATH": "64500", "NEXT_HOP": "192.0.2.2", note: "自分で作った経路なので AS_PATH は自分の番号だけ。社内の細かい経路はまとめて /24 の1本で出す。" },
    ], on: ["r1-adv", "r1-network", "r1-null0", "r1-prefix", "r1-update", "r1-nlri", "r1-attr", "r1-origin", "r1-aspath", "r1-nexthop", "r1-agg", "r1-minlen"] },
    { ip: 6, t: "IPv6 のピアでは MP-BGP の MP_REACH_NLRI 属性に 2001:db8:100::/48 とネクストホップ 2001:db8:fa::2 を入れて広告する。/48 より細かくは出さない。", path: ["r1", "ispa"], on: ["r1-adv", "r1-network", "r1-null0", "r1-mp", "r1-mpreach", "r1-update", "r1-aspath", "r1-minlen"] },
    { t: "出す経路はプレフィックスリストと AS_PATH のフィルタ（^$）で自社の経路だけに絞る。ISP-B から聞いた経路を ISP-A に出さず、トランジットにならない。ISP-A も IRR の登録から作った顧客経路のフィルタで受け取る経路を絞る。", path: ["r1", "ispa"], on: ["r1-out", "r1-pfxlist", "r1-aspathacl", "r1-notransit", "a-custfilter", "a-irr", "a-maxpfx", "a-transit"] },
    { t: "R2 はルートマップで ISP-B へ出す経路に AS パスプリペンドを当て、AS_PATH を 64500 64500 64500 にして広告する。MED は別の ISP どうしでは比べられないので使わない。", path: ["r2", "ispb"], pk: [
      { seg: ["r2", "ispb"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:52", sip: ["192.0.2.6", "2001:db8:fb::2"], dip: ["192.0.2.5", "2001:db8:fb::1"], ttl: "255", sport: "50179", dport: "179", "メッセージ": "UPDATE", "NLRI": ["203.0.113.0/24", "2001:db8:100::/48（MP_REACH_NLRI）"], "AS_PATH": "64500 64500 64500", "NEXT_HOP": ["192.0.2.6", "2001:db8:fb::2"], note: "プリペンドで自分の番号を2つ余分に足す。GTSM なので TTL は 255。" },
    ], on: ["r2-prepend", "r2-routemap", "r2-inbound", "r1-med", "r1-community"] },
    { t: "ISP-B は受け取った経路に自分の AS 番号を足し、東京の IX で利用者の ISP（AS 64496）へ伝える。AS_PATH は 64502 64500 64500 64500。", path: ["ispb", "uisp"], on: ["b-recv", "a-ix", "u-rib", "u-pathb"] },
    { t: "ISP-A も同じように IX で伝える。eBGP で外へ出すので、AS_PATH の左に 64501 を足し、NEXT_HOP を IX の自分のアドレスに書き換える。", path: ["ispa", "uisp"], pk: [
      { seg: ["r1", "ispa"], sip: ["192.0.2.2", "2001:db8:fa::2"], dip: ["192.0.2.1", "2001:db8:fa::1"], dport: "179", "NLRI": ["203.0.113.0/24", "2001:db8:100::/48"], "AS_PATH": "64500", "NEXT_HOP": ["192.0.2.2", "2001:db8:fa::2"] },
      { seg: ["ispa", "uisp"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:31", sip: ["192.0.2.131", "2001:db8:fe::131"], dip: ["192.0.2.130", "2001:db8:fe::130"], ttl: "1", sport: "179", dport: "51001", "NLRI": ["203.0.113.0/24", "2001:db8:100::/48"], "AS_PATH": "64501 64500", "NEXT_HOP": ["192.0.2.131", "2001:db8:fe::131"], note: "BGP は1対1のピアごとに新しい TCP の接続で運ぶ。中身の AS_PATH に 64501 が増え、NEXT_HOP は ISP-A の IX のアドレスになる。" },
    ], on: ["a-ix", "a-peering", "r1-aspath", "r1-loop", "u-rib", "u-patha"] },
    { t: "利用者の ISP が2本を比べる。Weight と LOCAL_PREF は同じ、AS_PATH は ISP-A 経由が2つ、ISP-B 経由が4つ。短い ISP-A 経由を最良経路にし、経路表に B として入れる。", path: ["uisp"], on: ["u-best", "u-tiebreak", "u-patha", "u-pathb", "u-bgproute", "u-nexthop", "r1-weight"] },
    { t: "出ていく通信の向きも決める。R1・R2 は両方の ISP からデフォルトルートを受け取り、R1 は ISP-A の経路に LOCAL_PREF 200 を付けて iBGP で R2 に伝える。R2 も ISP-A 経由（R1 経由）を選ぶ。", path: ["ispa", "r1", "r2"], on: ["r1-lpref", "r2-lpref", "r2-default", "r2-backup", "r2-asym", "r1-ibgp", "r1-show"] },
    { t: "東京の利用者がサービスを開く。PC から利用者の ISP、IX、ISP-A を通って R1 へ。ルーターを越えるたびに MAC が付け替わり、TTL が減る。", path: ["pc", "uisp", "ispa", "r1", "web"], pk: [
      { seg: ["pc", "uisp"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "64", sport: "50000", dport: "443" },
      { seg: ["uisp", "ispa"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:30", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "63", sport: "50000", dport: "443", note: "BGP で選んだネクストホップ 192.0.2.131（ISP-A）の MAC に付け替える。" },
      { seg: ["ispa", "r1"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:41", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "59", sport: "50000", dport: "443", note: "ISP-A の網の中のルーターの数だけ TTL が減っている（東京から那覇まで）。" },
      { seg: ["r1", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:61", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "58", sport: "50000", dport: "443" },
    ], on: ["pc-addr", "pc-ds", "pc-ttl", "u-lpm", "u-nexthop", "web-addr", "web-pi", "web-arec", "web-https"] },
    { t: "Web サーバーの返事は、デフォルトゲートウェイ（VRRP の R1）から LOCAL_PREF で選んだ ISP-A を通って戻る。入りと出が同じ ISP なので、行きと帰りがずれない。", path: ["web", "r1", "ispa", "uisp", "pc"], on: ["web-gw", "r1-vrrp", "r1-lpref", "r2-asym", "pc-traceroute"] },
    { t: "経路に変化がなくても、R1 と ISP-A は 60 秒ごとに KEEPALIVE を送り合う。並行して BFD が 300 ミリ秒ごとに hello を送り合い、相手が生きているかを細かく確かめる。", path: ["r1", "ispa", "r1"], on: ["r1-keepalive", "r1-timers", "r1-bfd", "r1-detect"] },
    { t: "ISP-A の那覇の収容設備が止まる。R1 側のリンクは上がったままだが、BFD の hello が3回続けて届かず、900 ミリ秒で BFD が落ちたと判断して BGP に知らせる。R1 は ISP-A とのピアを Idle に戻し、ISP-A から受けた経路を消す。", path: ["r1"], on: ["r1-bfd", "r1-detect", "r1-bfdbgp", "r1-idle", "r1-holdexp", "noc-syslog"] },
    { t: "R1 は iBGP で R2 に ISP-A のデフォルトルートの取り下げを送る。R2 では ISP-B の経路が最良になり、出ていく通信は R1 → R2 → ISP-B へ回る。監視サーバーにはピアが落ちたログとトラップが届く。", path: ["r1", "r2", "noc"], on: ["r1-withdraw", "r1-ibgp", "r2-backup", "r2-default", "noc-syslog", "noc-trap"] },
    { ip: 4, t: "ISP-A の東京のルーターも R1 とのピアを失い、IX の相手に UPDATE の Withdrawn Routes で 203.0.113.0/24 を取り下げる。", path: ["ispa", "uisp"], pk: [
      { seg: ["ispa", "uisp"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:31", sip: "192.0.2.131", dip: "192.0.2.130", ttl: "1", sport: "179", dport: "51001", "メッセージ": "UPDATE", "取り消す経路": "203.0.113.0/24", "NLRI": "（なし）", note: "取り下げにはパス属性は要らず、プレフィックスだけを Withdrawn Routes 欄に入れる。" },
    ], on: ["r1-withdraw", "r1-update", "u-rib", "u-patha"] },
    { ip: 6, t: "IPv6 のピアでは MP_UNREACH_NLRI 属性で 2001:db8:100::/48 を取り下げる。", path: ["ispa", "uisp"], on: ["r1-withdraw", "r1-mpunreach", "u-rib", "u-patha"] },
    { t: "利用者の ISP は残った ISP-B 経由を最良経路にして経路表を書き換え、さらに自分の相手にも新しい経路を伝える。広告の最小間隔などでインターネット全体の収束には少し時間がかかる。", path: ["uisp"], on: ["u-conv", "u-mrai", "u-best", "u-pathb", "u-bgproute", "u-nexthop"] },
    { t: "利用者の通信は IX で ISP-B へ渡り、R2 から Web サーバーへ届く。宛先のアドレスは変わらないので、TCP の接続はそのまま続く。", path: ["pc", "uisp", "ispb", "r2", "web"], pk: [
      { seg: ["pc", "uisp"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "64", sport: "50000", dport: "443" },
      { seg: ["uisp", "ispb"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:30", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "63", sport: "50000", dport: "443", note: "ネクストホップが 192.0.2.132（ISP-B）に変わり、宛先 MAC も ISP-B のものになる。IP とポートは同じまま。" },
      { seg: ["ispb", "r2"], dmac: "00:00:5E:00:53:52", smac: "00:00:5E:00:53:51", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "58", sport: "50000", dport: "443", note: "ISP-B の網は ISP-A と道筋が違い、途中のルーターの数も違うので TTL の減り方が変わる。" },
      { seg: ["r2", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:62", sip: ["198.51.100.10", "2001:db8:a::10"], dip: ["203.0.113.80", "2001:db8:100::80"], ttl: "57", sport: "50000", dport: "443" },
    ], on: ["u-nexthop", "web-addr", "web-pi", "web-https", "r2-ebgp", "pc-ttl"] },
    { t: "返事は R1 から iBGP で選んだ R2 へ回り、ISP-B から戻る。切り替わりの間に落ちたパケットは TCP が再送し、利用者には1〜2秒止まって見えるだけ。traceroute には ISP-B のルーターが並ぶ。", path: ["web", "r1", "r2", "ispb", "uisp", "pc"], on: ["web-gw", "r1-vrrp", "r2-backup", "pc-retrans", "pc-traceroute"] },
    { t: "ISP-A が戻ると、ピアが Idle から Established まで上がり直し、R1 は 203.0.113.0/24 をもう一度広告する。AS_PATH の短い ISP-A 経由が再び最良経路になり、通信はふだんの道に戻る。ルッキンググラスで ISP-A 側の見え方を確かめる。", path: ["r1", "ispa", "uisp"], on: ["r1-fsm", "r1-established", "r1-update", "u-best", "u-patha", "noc-lg", "r1-soft"] },
  ],
  faults: [
    {
      id: "no-bfd", l: "BFD がなく、ホールドタイムの 180 秒まで通信が止まる",
      after: 15,
      at: "ispa",
      steps: [
        { t: "ISP-A の那覇の収容設備が止まる。R1 は BFD を設定しておらず、こちら側のリンクは上がったままなので、BGP は KEEPALIVE が途絶えたことにしか気づけない。", path: ["r1"], on: ["r1-timers", "r1-keepalive", "r1-established"] },
        { t: "その間も ISP-A は 203.0.113.0/24 を取り下げないので、利用者の ISP は ISP-A 経由に送り続け、パケットは ISP-A の網の中で捨てられる。TCP は再送を繰り返す。", path: ["pc", "uisp", "ispa"], on: ["u-best", "u-patha", "pc-retrans"] },
        { t: "最後の KEEPALIVE から 180 秒でホールドタイマーが切れ、ようやく R1 と ISP-A がピアを落として経路を取り下げ、ISP-B 経由に切り替わる。それまで利用者のブラウザは読み込み中のまま止まり、「接続がタイムアウトしました」と出る。", path: ["pc"], on: ["r1-holdexp", "r1-withdraw", "pc-retrans"] },
      ],
      check: "R1 の show ip bgp neighbors 192.0.2.1 で Last reset が hold time expired になっていないかを見る。show bfd neighbors が空なら、neighbor 192.0.2.1 fall-over bfd で BFD と BGP を結ぶ。",
    },
    {
      id: "route-leak", l: "出す経路のフィルタがなく、ISP-B の経路を ISP-A に流してトランジットになる",
      after: 6,
      at: "r1",
      steps: [
        { t: "R2 が ISP-B から受けたフルルートが iBGP で R1 に届く。R1 には出す経路のプレフィックスリストも AS_PATH のフィルタもなく、それらを AS_PATH 64500 64502 … のまま ISP-A へ広告してしまう。", path: ["ispb", "r2", "r1", "ispa"], on: ["r1-out", "r1-notransit", "r1-aspath", "r1-ibgp"] },
        { t: "ISP-A に顧客経路のフィルタも最大経路数の制限もないと、ISP-A は顧客の経路として優先し、ISP-B の先へ向かうよその通信まで那覇の会社を通り道にする。", path: ["uisp", "ispa", "r1", "r2", "ispb"], on: ["a-custfilter", "a-maxpfx", "a-transit"] },
        { t: "那覇の回線がよその通信であふれ、自社のサービスへの通信まで詰まる。利用者にはページの表示がとても遅く、ときどき「接続がタイムアウトしました」と見える。", path: ["pc"], on: ["pc-retrans", "web-https"] },
      ],
      check: "R1 で show ip bgp neighbors 192.0.2.1 advertised-routes を見て、203.0.113.0/24（IPv6 は 2001:db8:100::/48）以外が出ていないか確かめる。出す側にプレフィックスリストと ip as-path access-list（^$）を入れ、ISP-A にも顧客経路のフィルタと maximum-prefix を頼む。",
    },
    {
      id: "r2-filter-typo", l: "R2 のプレフィックスリストの打ち間違いで、ISP-B に経路が出ていなかった",
      after: 17,
      at: "r2",
      steps: [
        { t: "ISP-A が 203.0.113.0/24（2001:db8:100::/48）を取り下げる。ところが R2 のプレフィックスリストが「permit 203.0.113.0/25」と打ち間違えてあり、ISP-B には最初から何も出ていなかった。ふだんは ISP-A だけで届くので誰も気づかなかった。", path: ["ispa", "uisp"], on: ["r1-withdraw", "r1-pfxlist", "r2-routemap", "u-rib"] },
        { t: "利用者の ISP には 203.0.113.0/24 への道が1本も残らず、経路表から消える。宛先に合う経路がないので、パケットは捨てられる。", path: ["uisp"], on: ["u-rib", "u-pathb", "u-lpm", "u-conv"] },
        { t: "利用者のブラウザは「このサイトにアクセスできません」（ERR_CONNECTION_TIMED_OUT）と出す。ISP-A が戻るまでサービスに届かず、マルチホームが役に立たない。", path: ["pc"], on: ["pc-retrans", "pc-traceroute"] },
      ],
      check: "R2 で show ip bgp neighbors 192.0.2.5 advertised-routes（IPv6 は show bgp ipv6 unicast neighbors 2001:db8:fb::1 advertised-routes）が空ならフィルタを疑い、show ip prefix-list で中身を見る。ふだんから ISP-B のルッキンググラスで自社の経路が見えるか確かめておく。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    bgpopen: {
      title: "BGP の OPEN メッセージ", src: [RFC(4271, "BGP-4"), RFC(5492, "BGP の機能の通知"), RFC(6793, "4オクテットの AS 番号")],
      fields: [
        ["マーカー", 128, "すべて 1。BGP のメッセージの始まりの印。"], ["長さ", 16, "ヘッダーを含むメッセージ全体のバイト数。"],
        ["種類", 8, "1 が OPEN（2 UPDATE、3 NOTIFICATION、4 KEEPALIVE）。"], ["版", 8, "4（BGP-4）。"],
        ["自分の AS", 16, "64500。4バイトの AS 番号なら 23456（AS_TRANS）を入れ、本当の番号は機能の通知で知らせる。"],
        ["ホールドタイム", 16, "180（秒）。0 か 3 以上。両方の小さいほうを使う。"], ["BGP 識別子", 32, "203.0.113.251（ルーター ID）。"],
        ["オプションの長さ", 8, "次の欄のバイト数。"], ["オプション", 0, "機能の通知（Capabilities）。4バイト AS（コード 65）、IPv4／IPv6 の経路（コード 1）など。"],
      ],
    },
    bgpupd: {
      title: "BGP の UPDATE メッセージ", src: [RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張")],
      fields: [
        ["マーカー", 128, "すべて 1。BGP のメッセージの始まりの印。"], ["長さ", 16, "ヘッダーを含むメッセージ全体のバイト数。"],
        ["種類", 8, "2 が UPDATE。"], ["取り消す経路の長さ", 16, "次の欄のバイト数。広告だけなら 0。"],
        ["取り消す経路", 0, "もう使えなくなったプレフィックスの並び。ISP-A が止まると 203.0.113.0/24 がここに入る。"], ["パス属性の長さ", 16, "次の欄のバイト数。"],
        ["パス属性", 0, "ORIGIN・AS_PATH（ここで 64500、ISP-B 向けは 64500 64500 64500）・NEXT_HOP・MED・LOCAL_PREF・コミュニティなど。IPv6 の経路は MP_REACH_NLRI・MP_UNREACH_NLRI 属性に入る。"],
        ["NLRI", 0, "広告する IPv4 のプレフィックス。ここで 203.0.113.0/24。"],
      ],
    },
  },
};
