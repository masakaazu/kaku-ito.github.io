/*
  シナリオ69：那覇の支店と東京の本社を結ぶ細い回線が混んでも、電話の声が途切れないように優先する（QoS）

  書き方（build.mjs が common/netmap/qos.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    tc   … 引く資格を絞る（同じ名前で意味の違う語のとき）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24 など、RFC 3849 の 2001:db8::/32、
  RFC 7042 の MAC 00:00:5E:00:53:xx）と私設アドレスを使う。
  支店と本社は通信事業者の閉域網（IP-VPN）でつながり、契約帯域は 10 Mbps（つなぐ口は 100 Mbps）という仮の例。
  閉域網なので NAPT はなく、途中で変わるのは MAC・TTL と QoS の印だけ。電話のしくみ（SIP・RTP）は
  シナリオ23（voip）にまかせ、ここでは支店のルーターの出口で何が起きるか（分類・キュー・捨て方・速さの調整）を主役にする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE1 = { label: "IEEE 802.1 作業部会（802.1Q：VLAN と優先度）", href: "https://www.ieee802.org/1/pages/802.1Q.html" };
const G114 = { label: "ITU-T 勧告 G.114「One-way transmission time」", href: "https://www.itu.int/rec/T-REC-G.114" };
const CMGT = { label: "Cisco「QoS: Congestion Management Configuration Guide（IOS XE）」Congestion Management Overview（LLQ・CBWFQ）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/qos_conmgt/configuration/xe-16/qos-conmgt-xe-16-book/qos-conmgt-oview.html" };
const CAVD = { label: "Cisco「QoS: Congestion Avoidance Configuration Guide（IOS XE）」Congestion Avoidance Overview（WRED・グローバル同期）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/qos_conavd/configuration/xe-16/qos-conavd-xe-16-book/qos-conavd-oview.html" };
const PLCSHP = { label: "Cisco「QoS: Policing and Shaping Configuration Guide（IOS XE）」Policing and Shaping Overview（トークンバケツ）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/qos_plcshp/configuration/xe-16/qos-plcshp-xe-16-book/qos-plcshp-oview.html" };
const POLSHP = { label: "Cisco「Compare Traffic Policing and Traffic Shaping to Limit Bandwidth」（Doc 19645）", href: "https://www.cisco.com/c/en/us/support/docs/quality-of-service-qos/qos-policing/19645-policevsshape.html" };
const C9KQOS = { label: "Cisco「Quality of Service Configuration Guide, IOS XE 17.9.x（Catalyst 9300）」Configuring QoS（信頼境界・CoS と DSCP の対応表）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/qos/b_179_qos_9300_cg/configuring_qos.html" };
const C9KVV = { label: "Cisco「VLAN Configuration Guide, IOS XE 17.9.x（Catalyst 9300）」Configuring Voice VLANs", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/vlan/b_179_vlan_9300_cg/configuring_voice_vlans.html" };
const SRND = { label: "Cisco「Enterprise QoS Solution Reference Network Design Guide」Version 3.3（音声は損失 1% 以下・片道 150 ms 以下・ジッター 30 ms 未満）", href: "https://community.cisco.com/legacyfs/online/legacy/3/2/6/64623-qossrnd.pdf" };
const CHOPPY = { label: "Cisco「Troubleshooting QoS Choppy Voice Issues」（Doc 20371）", href: "https://www.cisco.com/c/en/us/support/docs/voice/voice-quality/20371-troubleshoot-qos-voice.html" };

export default {
  id: "qos",
  order: 69,
  title: "那覇の支店と東京の本社を結ぶ細い回線が混んでも、電話の声が途切れないように優先する",
  lead: "支店の IP 電話が音声 VLAN で声に EF の印を付け、スイッチが信頼境界で印を信じ、支店のルーターが WAN の出口で分類・LLQ・CBWFQ・WRED・シェーピングを効かせて、PC の大きなファイル転送と同じ 10 Mbps の回線を分け合うまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "blan", label: "那覇支店のLAN", place: "okinawa", line: 0, deco: "office" },
    { id: "bedge", label: "支店のルーター（WAN の出口）", place: "okinawa", line: 0 },
    { id: "wann", label: "閉域網の入口（那覇）", place: "okinawa", line: 1 },
    { id: "want", label: "閉域網の出口（東京）", place: "tokyo", line: 0 },
    { id: "hqnet", label: "本社の入口", place: "tokyo", line: 0, deco: "office" },
    { id: "hqoff", label: "本社の執務室", place: "tokyo", line: 1 },
    { id: "hqdc", label: "本社のサーバー室", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支店は那覇、本社は東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "支店（電話・PC・WAN ルーター）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "本社（電話・呼制御・サーバー）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網も物理的には同じような道を通る
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["pe1", "pe2"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(2474, "DS フィールド"), RFC(2475, "DiffServ のアーキテクチャ"), RFC(3246, "EF PHB"), RFC(2597, "AF PHB"),
    RFC(4594, "DiffServ のサービスクラスの設計"), RFC(2309, "RED を勧める"), RFC(7567, "AQM の勧め"), RFC(3168, "ECN"),
    RFC(2697, "1レート3色のマーカー"), RFC(2698, "2レート3色のマーカー"), RFC(5681, "TCP の輻輳制御"), RFC(3550, "RTP"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"),
    G114, SRND, CMGT, CAVD, PLCSHP, POLSHP, C9KQOS, C9KVV, CHOPPY, IEEE1,
  ],
  devices: [
    /* ---------------- 那覇支店のLAN ---------------- */
    {
      id: "phone", l: "IP電話機", full: "支店の IP 電話機", zone: "blan", col: 0, row: 0, icon: "device-landline-phone", t: "IP 電話", tc: ["ccna"],
      v4: "192.168.20.50", v6: "2001:db8:20:20::50",
      r: "このシナリオの出発点。本社の内線に電話をかけ、自分の声のパケットに「先に送って」の印を付けて送り出す。",
      c: [
        { id: "ph-cdp", l: "CDP", ly: "L2", tc: ["ccna"], r: "つないだ直後、スイッチと CDP で知らせ合う。スイッチは相手が Cisco の電話機だと知り、使う音声 VLAN を電話機に教える。", rel: ["sw-trustdev"] },
        { id: "ph-lldpmed", l: "LLDP-MED", ly: "L2", v: "音声 VLAN 20・CoS 5・DSCP 46", r: "Cisco 以外の電話機は、LLDP-MED のネットワークポリシーで音声 VLAN と付ける印を教わる。", rel: ["sw-vvlan"] },
        { id: "ph-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.20.50/24", v6: "2001:db8:20:20::50/64", r: "音声 VLAN 20 のアドレス。PC のデータ VLAN 10 とはネットワークを分けておく。" },
        { id: "ph-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4, r: "音声 VLAN の中で DHCP を使い、ルーターのサブインタフェースからアドレスをもらう。", rel: ["rt-dhcpd"] },
        { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "ルーターが音声 VLAN に配る RA の 2001:db8:20:20::/64 から、自分でアドレスを作る。", rel: ["rt-ra"] },
        {
          id: "ph-voice", l: "音声", tc: ["ccna"], ly: "L7", v: "G.711・20 ms ごと",
          r: "通話の中身。声を 20 ms ずつ区切って RTP に入れ、1秒に 50 個のパケットを途切れなく送る。遅れやばらつきにいちばん弱い通信。",
          c: [
            { id: "ph-g711", l: "G.711", ly: "L7", tc: ["ccna"], v: "64 kbps", r: "圧縮しないコーデック。20 ms ぶんの声が 160 バイトになる。" },
            { id: "ph-rtp", l: "RTP", ly: "L7", tc: ["ccna"], v: "UDP 20000 → 30000", r: "声を運ぶ入れ物。番号と時刻を付けて UDP で送る。再送はしないので、遅れたり落ちたりした声はそのまま欠ける。" },
            {
              id: "ph-bw", l: "通話1本の帯域", t: false, ly: "L2", v: "L3 で 80 kbps（Ethernet 込みで約 87 kbps）",
              d: "G.711 を 20 ms ごと（毎秒 50 個）に送るとき、1つのパケットは 160 バイトの声に RTP・UDP・IP のヘッダー 40 バイトを足した 200 バイトになり、IP の層で 80 kbps を使う。L2 のヘッダーの分だけさらに増える。",
              s: [SRND],
              r: "優先キューの大きさ（priority の値）は、この値 × 同時に話す本数で見積もる。",
              rel: ["rt-priority"],
            },
          ],
        },
        {
          id: "ph-mark", l: "マーキング", tc: ["ccna"], ly: "L3",
          r: "電話機は自分で印を付ける。声の RTP は DSCP 46（EF）と CoS 5、呼制御の合図は CS3 と CoS 3。",
          rel: ["sw-trust"],
          c: [
            { id: "ph-ef", l: "EF", ly: "L3", tc: ["ccna"], v: "DSCP 46（101110）", r: "低遅延・低損失・低ジッターを求める印。ルーターはこの印を見て優先キューに入れる。", rel: ["rt-llq"] },
            { id: "ph-ipprec", l: "IP Precedence", ly: "L3", tc: ["ccna"], v: "5（EF の上位3ビット 101）", r: "古い機器は上位3ビットしか見ないが、EF の上位3ビットは 5 なので、そこでも高い優先になる。" },
            { id: "ph-cs", l: "CS", ly: "L3", tc: ["ccna"], v: "CS3（DSCP 24）", r: "呼制御（SIP）の印。Cisco の推奨は CS3。RFC 4594 は呼制御に CS5 を勧めていて、会社ごとに決める。", rel: ["pbx-sig"] },
            { id: "ph-cos", l: "CoS", ly: "L2", tc: ["ccna"], v: "5（音声）・3（呼制御）", r: "802.1Q タグの3ビットの印。L2 のスイッチはこれを見る。DSCP と同じ意味の値をそろえて付ける。", rel: ["sw-dot1q"] },
            { id: "ph-baseline", l: "QoS Baseline", ly: "L3", tc: ["ccna"], r: "どの通信にどの印を付けるかを会社全体でそろえる表。支店も本社も同じ表に従うので、どこでも同じ扱いになる。" },
          ],
        },
      ],
    },
    {
      id: "pc", l: "PC", full: "支店の PC", zone: "blan", col: 0, row: 2, icon: "device-desktop", t: false,
      v4: "192.168.10.10", v6: "2001:db8:20:10::10",
      d: "支店の社員が使うパソコン。QoS の設定は何もなく、OS が送るパケットの DSCP はふつう 0 のまま。",
      s: [C9KQOS],
      r: "本社の業務アプリを使いながら、大きなファイルを本社のファイルサーバーへ送り始め、細い回線を一気に埋める。",
      c: [
        { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.10.10/24", v6: "2001:db8:20:10::10/64", r: "データ VLAN 10 のアドレス。電話機と別の VLAN なので、ルーターでも見分けやすい。" },
        { id: "pc-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4, r: "データ VLAN 10 の中で、ルーターのサブインタフェースからアドレスをもらう。" },
        { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "データ VLAN 10 の RA の 2001:db8:20:10::/64 から、自分でアドレスを作る。" },
        { id: "pc-untrust", l: "信頼しない端末", tc: ["ccna"], ly: "L3", r: "使う人が印を自由に変えられるので、スイッチは PC の印を信じない。PC が勝手に EF を付けても 0 に戻す。", rel: ["sw-trust"] },
        {
          id: "pc-be", l: "Best Effort", tc: ["ccna"], ly: "L3", v: "DSCP 0",
          r: "ファイル転送は何の保証もない扱い。ルーターでは class-default に入り、空いた帯域を使う。",
          rel: ["rt-cdef"],
          c: [{ id: "pc-df", l: "Default", tc: ["ccna"], ly: "L3", v: "DSCP 0（000000）", r: "どの印にも当たらない通信のふつうの扱い。ファイル転送のパケットはこの印のまま。" }],
        },
        {
          id: "pc-smb", l: "ファイル転送", t: false, ly: "L7", v: "SMB（TCP 445）",
          d: "PC からファイルサーバーへ大きなファイルを送る通信。TCP は送れるだけ速さを上げるので、回線の帯域をすぐに使い切る。",
          s: [RFC(5681, "TCP の輻輳制御")],
          r: "数百 MB のファイルを本社へ送る。止める仕組みがなければ、声のパケットも同じ列に並ばされる。",
        },
        {
          id: "pc-app", l: "業務アプリ", t: false, ly: "L7", v: "HTTPS（TCP 443）",
          d: "本社のサーバーで動く受発注などのアプリ。画面の操作ごとに小さなやり取りをし、待たされると操作が重く感じる。",
          s: [RFC(4594, "DiffServ のサービスクラスの設計")],
          r: "PC は印を付けないので、ルーターが宛先で見分けて AF21 を付け、一定の帯域を保証する。",
          rel: ["rt-setdscp", "rt-cbwfq"],
        },
        {
          id: "pc-cc", l: "輻輳制御", ly: "L4", r: "TCP はパケットが落ちたと気づくと送る量を減らし、また少しずつ増やす。WRED はこの性質を使って速さを落とさせる。",
          rel: ["rt-wred"],
          c: [
            { id: "pc-dupack", l: "重複 ACK", ly: "L4", r: "途中が欠けると、ファイルサーバーは同じ確認応答番号の ACK を繰り返し返す。PC はそれで落ちたと気づく。" },
            { id: "pc-ecn", l: "ECN", ly: "L3", tc: ["ccna"], r: "両端とルーターが対応していれば、捨てる代わりに「混んでいる」と印を付けて知らせることもできる（random-detect ecn）。", c: [{ id: "pc-ect", l: "ECT", ly: "L3", tc: ["ccna"], v: "ECN の2ビット＝10", r: "送り手が「ECN を使える」と示す印。これが付いたパケットだけ、ルーターは捨てずに CE を書ける。" }, { id: "pc-ce", l: "CE", ly: "L3", tc: ["ccna"], v: "ECN の2ビット＝11", r: "ルーターが書く「混んでいる」の印。受け手は TCP の ECE で送り手に返す。" }, { id: "pc-ece", l: "ECE", ly: "L4", tc: ["ccna"], r: "CE を受けたファイルサーバーが、TCP のフラグで PC に「混んでいた」と返す。PC は送る量を下げ、再送はいらない。" }] },
          ],
        },
      ],
    },
    {
      id: "sw", l: "アクセススイッチ", full: "支店のアクセススイッチ", zone: "blan", col: 1, row: 1, icon: "network", t: false,
      d: "端末をつなぐ L2 スイッチ。電話機のポートでは音声 VLAN と信頼境界を、PC のポートでは印の消し込みを受け持つ。",
      s: [C9KVV, C9KQOS],
      r: "電話機と PC を別の VLAN に分け、どの印を信じるかを決める。ルーターとはトランクでつながる。",
      c: [
        {
          id: "sw-vvlan", l: "音声VLAN", t: "音声 VLAN", tc: ["ccna"], ly: "L2", v: "音声 VLAN 20・データ VLAN 10",
          r: "電話機の声だけを VLAN 20 に分ける。PC のデータ VLAN 10 とは別のブロードキャストドメインになる。",
          c: [
            { id: "sw-access", l: "アクセスポート", ly: "L2", tc: ["ccna"], v: "switchport voice vlan 20", r: "電話機のポートはアクセスポートのまま voice vlan を足す。電話機の声は VLAN 20 のタグ付き、PC はタグなし。" },
            { id: "sw-dot1q", l: "802.1Q タグ", ly: "L2", tc: ["ccna"], v: "VID 20・PCP 5", r: "音声 VLAN のフレームに入る4バイトの欄。VLAN の番号と一緒に CoS の3ビットを運ぶ。", c: [
              { id: "hdr-dot1q", hdr: "dot1q" },
              { id: "sw-tpid", l: "TPID", ly: "L2", tc: ["ccna"], v: "0x8100", r: "タグの先頭の16ビット。これがあると、続く PCP の3ビットを CoS として読む。" },
              { id: "sw-dei", l: "DEI", ly: "L2", tc: ["ccna"], v: "0", r: "混んだとき捨ててよいフレームの印。声には付けない。" },
            ] },
            { id: "sw-trunk", l: "トランクポート", ly: "L2", tc: ["ccna"], v: "VLAN 10・20", r: "ルーターへのポートは両方の VLAN をタグ付きで運ぶ。CoS もタグに入ったまま届く。", rel: ["rt-subif"] },
          ],
        },
        {
          id: "sw-trust", l: "信頼境界", tc: ["ccna"], ly: "L2",
          r: "会社が管理する電話機までを信頼境界にする。境界の内側から来た印はそのまま使い、外側（PC）の印は 0 に付け直す。",
          c: [
            { id: "sw-cond", l: "条件つきの信頼", tc: ["ccna"], ly: "L2", r: "決めた機器（Cisco の電話機）がつながっていると分かったときだけ、そのポートを信頼する。" },
            { id: "sw-trustdev", l: "trust device", tc: ["ccna"], ly: "L2", v: "trust device cisco-phone", r: "CDP で Cisco の電話機を見つけたときだけ信頼する。見つからなければ、そのポートの CoS と DSCP を 0 にする。", rel: ["ph-cdp"] },
            {
              id: "sw-cosmap", l: "CoS と DSCP の対応表", t: false, ly: "L2", v: "CoS 5 → DSCP 40（初期値）",
              d: "CoS（3ビット）から DSCP（6ビット）を作るときの表。Catalyst 9300 の初期値は CoS の値を8倍した DSCP で、CoS 5 は DSCP 40 になる。",
              s: [C9KQOS],
              r: "CoS だけから DSCP を作ると声が 46 ではなく 40 になる。だから電話機の付けた DSCP そのものを信じるのがよい。",
            },
            { id: "sw-autoqos", l: "AutoQoS", tc: ["ccna"], ly: "L2", v: "auto qos voip cisco-phone", r: "1行で信頼の設定と出口のキューを自動で作れる。中身は show auto qos で確かめる。" },
          ],
        },
      ],
    },

    /* ---------------- 支店のルーター ---------------- */
    {
      id: "rt", l: "支店ルーター", full: "支店の WAN ルーター", zone: "bedge", col: 0, row: 1, icon: "router", t: false,
      d: "支店の LAN と通信事業者の閉域網をつなぐルーター。WAN 側の出口に QoS のポリシーを付け、混んだときの送り出す順番と捨て方を決める。",
      s: [CMGT],
      r: "このシナリオの主役。100 Mbps の口から 10 Mbps の契約の回線へ出るところで、声・業務アプリ・ファイル転送の扱いを分ける。",
      c: [
        { id: "rt-subif", l: "サブインタフェース", ly: "L3", tc: ["ccna"], v: "Gi0/0/1.10・Gi0/0/1.20", r: "トランクの VLAN ごとに1つずつ作り、各 VLAN のデフォルトゲートウェイになる（192.168.10.1・192.168.20.1）。" },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "VLAN 20：192.168.20.0/24", r: "音声 VLAN とデータ VLAN にそれぞれアドレスを配る。" },
        { id: "rt-ra", l: "RA", ly: "L3", ip: 6, v: "2001:db8:20:20::/64（VLAN 20）", r: "VLAN ごとに別のプレフィックスを知らせる。" },
        {
          id: "rt-qos", l: "QoS", tc: ["ccna"], ly: "L3",
          r: "回線が混んだときだけ効く。空いているときは全部すぐ送れるので、順番を決める必要がない。",
          c: [
            { id: "rt-bwd", l: "帯域", t: false, ly: "L2", d: "回線が一定の時間に運べるデータの量。bps（ビット毎秒）で表す。QoS は帯域を増やさず、限られた帯域を通信の種類ごとに配り分ける。", s: [SRND], v: "契約 10 Mbps（口は 100 Mbps）", r: "本当に送れるのは契約の 10 Mbps。ここを声・業務・ファイルで分け合う。", rel: ["rt-cir"] },
            { id: "rt-ser", l: "シリアライゼーション遅延", tc: ["ccna"], ly: "L2", v: "1500 バイト ÷ 10 Mbps ＝ 1.2 ms", r: "大きなパケット1つを送り出しきるまでの時間。10 Mbps なら小さいので、LFI でパケットを切る必要はない。", c: [{ id: "rt-lfi", l: "LFI", tc: ["ccna"], ly: "L2", r: "768 kbps 以下の遅い回線で、大きなパケットを切って間に声を挟むしくみ。10 Mbps の今回は使わない。" }] },
            { id: "rt-congest", l: "輻輳", tc: ["ccna"], ly: "L3", v: "100 Mbps の LAN → 10 Mbps の WAN", r: "速い LAN から細い WAN へ出る所で、送れる速さより多くのパケットが集まり、キューに待ちが出る。QoS の道具はこのときだけ効く。" },
            { id: "rt-qdelay", l: "キューイング遅延", tc: ["ccna"], ly: "L3", r: "混んでいると列で待つ時間が増え、しかも毎回ばらつく。これがジッターのもとになる。", rel: ["hq-jitter"] },
          ],
        },
        {
          id: "rt-mqc", l: "MQC", tc: ["ccna"], ly: "L3",
          r: "何を（class-map）・どうする（policy-map）・どこに付ける（service-policy）の3段で書く。",
          c: [
            { id: "rt-cmap", l: "class-map", tc: ["ccna"], ly: "L3", v: "VOICE：match dscp ef", r: "声（EF）、呼制御（CS3）、業務アプリの3つのクラスを決める。", c: [{ id: "rt-matchany", l: "match-any", tc: ["ccna"], ly: "L3", v: "match protocol … / match access-group …", r: "業務アプリは NBAR の判定か宛先のアドレスのどちらかに当たれば入れる。" }] },
            { id: "rt-pmap", l: "policy-map", tc: ["ccna"], ly: "L3", r: "クラスごとに priority・bandwidth・random-detect を書く子のポリシーと、shape を書く親のポリシーを作る。" },
            { id: "rt-spol", l: "service-policy", tc: ["ccna"], ly: "L3", v: "service-policy output WAN-SHAPE", r: "WAN 側のインタフェースの出口（output）に付ける。QoS は向きごとなので、本社から来る下りには本社のルーターが効かせる。" },
            { id: "rt-cdef", l: "class-default", tc: ["ccna"], ly: "L3", r: "どのクラスにも当たらないファイル転送などが入る。残りの帯域を使い、WRED で捨て方を決める。" },
          ],
        },
        {
          id: "rt-class", l: "分類", tc: ["ccna"], ly: "L3",
          r: "パケットの印や中身を見て、どのクラスかを決める。信頼できる電話機の印はそのまま使う。",
          c: [
            { id: "rt-nbar", l: "NBAR", tc: ["ccna"], ly: "L7", r: "PC の業務アプリは印がないので、中身の特徴や宛先で見分ける。" },
            {
              id: "rt-dscp", l: "DSCP", tc: ["ccna"], ly: "L3", v: "EF 46・AF21 18・CS3 24・0",
              r: "分類にいちばん使う欄。閉域網の先まで同じ印が届く。",
              c: [
                { id: "hdr-ds", hdr: "ds" },
                { id: "rt-dsf", l: "DS フィールド", tc: ["ccna"], ly: "L3", v: "EF なら 0xB8", r: "上位6ビットが DSCP、下位2ビットが ECN。IPv4 でも IPv6 でも同じ並び。" },
                { id: "rt-tos", l: "ToS バイト", tc: ["ccna"], ly: "L3", ip: 4, r: "IPv4 では2バイト目のこの欄を DS フィールドとして読む。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "rt-tclass", l: "Traffic Class", tc: ["ccna"], ly: "L3", ip: 6, r: "IPv6 ではバージョンの直後の8ビット。中の並びは IPv4 の DS フィールドと同じ。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
                { id: "rt-af", l: "AF", tc: ["ccna"], ly: "L3", v: "AF21（010010）", r: "業務アプリの印。クラス2の中で落としやすさが一番低い（y＝1）。RFC 4594 では待たせたくないデータ向け。", c: [{ id: "rt-dropprec", l: "落としやすさ", tc: ["ccna"], ly: "L3", v: "AF21 の y＝1", r: "WRED は y が大きい印ほど先に捨てる。AF22・AF23 に下げられた分から捨てられる。" }] },
              ],
            },
          ],
        },
        {
          id: "rt-setdscp", l: "set dscp", tc: ["ccna"], ly: "L3", v: "set dscp af21",
          r: "PC から来た業務アプリのパケットに、ルーターが AF21 を書き込む。本社でも同じ印で扱われる。",
        },
        {
          id: "rt-setcos", l: "set cos", t: false, ly: "L2", v: "set cos 5（VLAN 20 の出口）",
          d: "ルーターの出口のポリシーで、送り出す 802.1Q フレームの CoS（PCP）の値を書き込む MQC の設定。ルーターは DSCP から CoS を自動では作らない。",
          s: [CMGT, IEEE1],
          r: "本社から届いた声を電話機へ返すとき、VLAN 20 のサブインタフェースで CoS 5 を付け、スイッチでも先に送らせる。",
        },
        {
          id: "rt-cmgmt", l: "輻輳管理", tc: ["ccna"], ly: "L3",
          r: "混んだときに、どのキューからどの順で送るかを決める。声は待たせず、業務アプリには最低の帯域を約束する。",
          c: [
            {
              id: "rt-llq", l: "LLQ", tc: ["ccna"], ly: "L3",
              r: "声のクラスを優先キューに入れ、ほかのキューより必ず先に送る。ファイル転送がどれだけ来ても、声の待ち時間はほとんど増えない。",
              c: [
                { id: "rt-video", l: "映像会議", tc: ["ccna"], ly: "L7", v: "AF41（推奨）", r: "ビデオ会議の端末も EF を付けると、声と同じ優先キューを奪い合う。Cisco の推奨は AF41 で、別のクラスに分ける。" },
                { id: "rt-priority", l: "priority", tc: ["ccna"], ly: "L3", v: "priority 1000（kbps）", r: "優先キューの大きさ。約 87 kbps の通話を 11 本まで入れられる。" },
                { id: "rt-pqpol", l: "優先キューの上限", t: false, ly: "L3", v: "混雑時は 1000 kbps まで",
                  d: "LLQ の優先キューは、混雑しているあいだ priority で決めた帯域までに抑えられ、超えた分は捨てられる。ほかのキューが送れなくなるのを防ぐため。",
                  s: [CMGT],
                  r: "声が多すぎると、はみ出した声が捨てられる。だから同時の通話の本数を見積もって大きさを決める。",
                },
                { id: "rt-33", l: "33% の目安", tc: ["ccna"], ly: "L3", v: "1 Mbps ÷ 10 Mbps ＝ 10%", r: "優先キューの合計は回線の 3分の1 まで。今回は 10% なので余裕がある。" },
                { id: "rt-pq", l: "PQ", tc: ["ccna"], ly: "L3", r: "上限のない厳密な優先だと、声が多いときほかのキューが止まる。LLQ は上限を付けた PQ と考える。" },
              ],
            },
            {
              id: "rt-cbwfq", l: "CBWFQ", tc: ["ccna"], ly: "L3",
              r: "業務アプリと呼制御のクラスに、混んでも最低これだけは送れる帯域を約束する。",
              c: [
                { id: "rt-bw", l: "bandwidth", t: false, ly: "L3", d: "policy-map のクラスに書き、混雑しているあいだそのクラスに最低限保証する帯域（kbps か percent）を決める CBWFQ のコマンド。インタフェースの bandwidth（ルーティングのメトリック用）とは別物。", s: [CMGT], v: "業務 3000・呼制御 300（kbps）", r: "混雑時に保証される帯域。空いていれば、これを超えて使ってもよい。" },
                { id: "rt-bwrem", l: "bandwidth remaining", tc: ["ccna"], ly: "L3", r: "優先キューを除いた残りを割合で配る書き方もある。" },
              ],
            },
            { id: "rt-queuing", l: "キューイング", tc: ["ccna"], ly: "L3", r: "出口が混んでいるあいだ、パケットをクラスごとの列に分けてためる。入口ではなく出ていく向きのしくみ。" },
            { id: "rt-sched", l: "スケジューラー", tc: ["ccna"], ly: "L3", r: "次にどのキューから1つ取り出すかを決める。優先キューが空のときだけ、ほかのキューを帯域の割合で回る。" },
            { id: "rt-fifo", l: "FIFO", tc: ["ccna"], ly: "L3", r: "QoS がなければ、全部が1本の列に来た順に並ぶ。ファイル転送の後ろに声が並ぶことになる。" },
            { id: "rt-txring", l: "Tx リング", tc: ["ccna"], ly: "L2", r: "線に出す直前の小さな FIFO。ここにたまる量が少ないほど、優先キューの声がすぐ線に出る。" },
          ],
        },
        {
          id: "rt-cavoid", l: "輻輳回避", t: false, ly: "L3",
          d: "キューが満杯になる前に、選んだパケットを少しずつ捨てて TCP に送る速さを落とさせ、テールドロップと TCP のグローバル同期を避ける QoS の道具の総称。WRED が代表。TCP の cwnd の「輻輳回避」の段階とは別の意味。",
          s: [CAVD, RFC(7567, "AQM の勧め")],
          r: "キューが満杯になる前に、ファイル転送のパケットを少しずつ選んで捨て、TCP に速さを落とさせる。",
          c: [
            { id: "rt-tail", l: "テールドロップ", tc: ["ccna"], ly: "L3", r: "何もしないと、キューが満杯になった瞬間に後から来たパケットを全部捨てる。", c: [{ id: "rt-lockout", l: "ロックアウト", tc: ["ccna"], ly: "L3", r: "テールドロップでは一部の流れがキューを占め、ほかが入れなくなることもある。" }] },
            { id: "rt-gsync", l: "TCP グローバル同期", tc: ["ccna"], ly: "L4", r: "一斉に捨てると、全部の TCP が一斉に速さを落とし、一斉に戻す。回線が空いたり溢れたりを繰り返し、使い方がむだになる。" },
            {
              id: "rt-wred", l: "WRED", tc: ["ccna"], ly: "L3", v: "random-detect dscp-based",
              r: "平均のキューの長さに応じて、少しずつランダムに捨てる。どの TCP が落とされるかがばらけるので、一斉に速さが落ちない。",
              c: [
                { id: "rt-red", l: "RED", tc: ["ccna"], ly: "L3", r: "印を見ずに、平均のキューの長さだけでランダムに捨てるもとの方式。WRED は印ごとに捨て方の曲線を変える。" },
                { id: "rt-rdetect", l: "random-detect", tc: ["ccna"], ly: "L3", v: "random-detect dscp-based", r: "class-default に書いて WRED を有効にする。dscp-based で印ごとのしきい値を使う。優先キューには付けない。" },
                { id: "rt-avgq", l: "平均のキューの長さ", tc: ["ccna"], ly: "L3", r: "一瞬のバーストでは捨て始めないよう、ならした長さで判断する。" },
                { id: "rt-minth", l: "最小しきい値", tc: ["ccna"], ly: "L3", v: "例：20 パケット", r: "平均がこれを超えると、少しずつ捨て始める。" },
                { id: "rt-maxth", l: "最大しきい値", tc: ["ccna"], ly: "L3", v: "例：40 パケット", r: "平均がこれを超えると、新しく来たものを全部捨てる。" },
                { id: "rt-mpd", l: "MPD", tc: ["ccna"], ly: "L3", v: "10（最大しきい値で 1/10）", r: "最大しきい値のときに捨てる割合を分母で決める。" },
              ],
            },
            { id: "rt-aqm", l: "AQM", tc: ["ccna"], ly: "L3", r: "満杯になる前に知らせる考え方の総称。RFC 7567 は、ルーターの既定でこうした管理を使うよう勧めている。" },
          ],
        },
        {
          id: "rt-shape", l: "シェーピング", tc: ["ccna"], ly: "L3",
          r: "100 Mbps の口から出す量を、契約の 10 Mbps にならす。超えた分は捨てずにキューで待たせるので、ルーターの中で混雑が起き、LLQ や WRED が効くようになる。",
          rel: ["pe1-police"],
          c: [
            { id: "rt-cir", l: "CIR", tc: ["ccna"], ly: "L3", v: "10 Mbps", r: "事業者と約束した平均の速さ。シェーパーもポリサーもこの値に合わせる。" },
            {
              id: "rt-tb", l: "トークンバケツ", tc: ["ccna"], ly: "L3",
              r: "CIR の速さで券（トークン）がたまり、パケットの大きさ分の券があれば送れる。券がなければ待つ（シェーピング）か捨てる（ポリシング）。",
              c: [
                { id: "rt-bc", l: "Bc", tc: ["ccna"], ly: "L3", v: "例：100,000 ビット", r: "1回の区切りで送ってよい量。CIR × Tc で決まる。" },
                { id: "rt-tc", l: "Tc", tc: ["ccna"], ly: "L3", v: "例：10 ms", r: "Bc ずつ送る区切りの時間。短いほど声が待たされる時間も短い。" },
                { id: "rt-be", l: "Be", tc: ["ccna"], ly: "L3", v: "0", r: "使い残した券を後で上乗せする量。超えると事業者に捨てられるので 0 にしておく。" },
              ],
            },
            { id: "rt-hqos", l: "階層型 QoS", tc: ["ccna"], ly: "L3", v: "親：shape average 10000000／子：LLQ・CBWFQ・WRED", r: "親のポリシーで 10 Mbps に絞り、その中で子のポリシーが順番と捨て方を決める。", c: [{ id: "rt-shapeavg", l: "shape average", tc: ["ccna"], ly: "L3", r: "親のポリシーの class-default に書き、子のポリシーを service-policy で入れ子にする。" }] },
          ],
        },
        {
          id: "rt-spm", l: "show policy-map interface", tc: ["ccna"], ly: "L3",
          r: "クラスごとに、入ってきた速さ・捨てた数を見て、設定どおり効いているか確かめる。",
          c: [
            { id: "rt-offered", l: "offered rate", tc: ["ccna"], ly: "L3", v: "VOICE 260 kbps（3通話）", r: "そのクラスに入ってくる速さ。priority の値より小さければ声は捨てられない。" },
            { id: "rt-droprate", l: "drop rate", tc: ["ccna"], ly: "L3", v: "VOICE 0 bps", r: "そのクラスで捨てている速さ。VOICE で 0 でなければ priority が足りない。" },
            { id: "rt-drops", l: "total drops", tc: ["ccna"], ly: "L3", v: "VOICE 0・class-default 1520", r: "声は 0、ファイル転送は WRED で少しずつ捨てられている、が正しい姿。" },
          ],
        },
      ],
    },

    /* ---------------- 通信事業者の閉域網 ---------------- */
    {
      id: "pe1", l: "PE（那覇）", full: "通信事業者の PE ルーター（那覇）", zone: "wann", col: 0, row: 1, icon: "router", t: false,
      d: "通信事業者の閉域網の入口のルーター。お客さんの回線ごとに、契約した速さを超えていないかを測る。",
      s: [POLSHP],
      r: "支店から入ってくる通信を CIR 10 Mbps でポリシングする。支店のルーターがならして送っていれば、何も捨てられない。",
      c: [
        { id: "pe1-ipvpn", l: "IP-VPN", ly: "L3", r: "事業者の網の中を、ほかのお客さんと分けて運ぶ閉域網。インターネットを通らないので、NAPT もいらない。" },
        {
          id: "pe1-police", l: "ポリシング", tc: ["ccna"], ly: "L3", v: "CIR 10 Mbps",
          r: "契約を超えた分は、印に関係なくすぐ捨てる（または印を下げる）。待たせないので遅延は増えないが、超えれば声も捨てられる。",
          c: [
            { id: "pe1-policecmd", l: "police", tc: ["ccna"], ly: "L3", v: "police cir 10000000", r: "事業者の PE が、お客さんの入口に付けるポリサーの設定の例。" },
            { id: "pe1-2c", l: "1レート2色", tc: ["ccna"], ly: "L3", r: "CIR と Bc だけで、守った（conform）か超えた（exceed）かの2つに分ける。" },
            { id: "pe1-conform", l: "conform-action", tc: ["ccna"], ly: "L3", v: "conform transmit／exceed drop", r: "守ったものは送り、超えたものは捨てる設定の例。" },
            { id: "pe1-1r3c", l: "1レート3色", tc: ["ccna"], ly: "L3", r: "CIR は1つで、CBS（Bc）を超えても EBS（Be）の範囲なら黄として通す方式（RFC 2697）。Be を使わない契約では2色と同じ。" },
            { id: "pe1-3c", l: "2レート3色", tc: ["ccna"], ly: "L3", r: "CIR と PIR の2つの速さで3つに分け、真ん中は印を下げて通す事業者もある。", c: [{ id: "pe1-pir", l: "PIR", tc: ["ccna"], ly: "L3", r: "CIR とは別に決める上限の速さ。これを超えると捨てる。" }] },
            { id: "pe1-markdown", l: "マークダウン", tc: ["ccna"], ly: "L3", r: "超えた分を捨てずに、捨てやすい印に書き換えて通すやり方。" },
          ],
        },
        {
          id: "pe1-dsd", l: "DS ドメイン", tc: ["ccna"], ly: "L3",
          r: "会社と事業者は別のドメイン。事業者は決めた印（EF・AF など）だけを契約に沿って受け取り、それ以外は付け直す。",
          c: [
            { id: "pe1-bnode", l: "境界ノード", tc: ["ccna"], ly: "L3", r: "ドメインの端。印を確かめ、測り、必要なら付け直す。" },
            { id: "pe1-tcond", l: "トラフィックコンディショナー", tc: ["ccna"], ly: "L3", r: "測る・印を付ける・遅らせる・捨てるをまとめた部品。PE のポリサーはその1つ。" },
          ],
        },
      ],
    },
    {
      id: "pe2", l: "PE（東京）", full: "通信事業者の PE ルーター（東京）", zone: "want", col: 0, row: 1, icon: "router", t: false,
      d: "通信事業者の閉域網の出口のルーター。網の中を運ばれてきた支店のパケットを、本社の回線へ渡す。",
      s: [RFC(2475, "DiffServ のアーキテクチャ")],
      r: "海底ケーブルと国内の基幹回線を越えてきたパケットを、本社のルーターへ渡す。網の中でも EF は先に送られる。",
      c: [
        { id: "pe2-phb", l: "PHB", tc: ["ccna"], ly: "L3", r: "網の中の1台1台が、DSCP を見て同じ扱いをする。EF は事業者の網でも低遅延のキューに入る。" },
        { id: "pe2-inode", l: "内部ノード", tc: ["ccna"], ly: "L3", r: "ドメインの中の機器は分類をやり直さず、印だけを見て送る。" },
        { id: "pe2-prop", l: "伝搬遅延", tc: ["ccna"], ly: "L2", v: "約 2,000 km × 5 µs/km ≒ 10 ms", r: "那覇から東京までの道のりで決まる遅れ。QoS では減らせないが、片道 150 ms の予算の中では小さい。" },
      ],
    },

    /* ---------------- 東京本社 ---------------- */
    {
      id: "hqrt", l: "本社ルーター", full: "本社の WAN ルーター", zone: "hqnet", col: 0, row: 1, icon: "router", t: false,
      d: "本社の LAN と閉域網をつなぐルーター。支店のルーターと同じ考え方の QoS のポリシーを WAN 側の出口に付ける。",
      s: [CMGT],
      r: "上りは支店のルーターが、本社から支店への下りはこのルーターが優先する。両方の向きに設定して初めて会話が途切れない。",
      c: [
        { id: "hqrt-diffserv", l: "DiffServ", tc: ["ccna"], ly: "L3", r: "通話ごとに予約せず、印を見て1台ずつ扱いを変える。支店・事業者・本社が同じ印の意味を使う。", c: [{ id: "hqrt-ba", l: "BA", tc: ["ccna"], ly: "L3", v: "EF の集まり", r: "どの通話かは区別せず、EF のパケットをまとめて1つの扱いにする。" }] },
        { id: "hqrt-intserv", l: "IntServ", tc: ["ccna"], ly: "L3", r: "通話ごとに経路の全部の機器で帯域を予約するやり方。機器の負担が大きく、会社の WAN ではふつう DiffServ を使う。", c: [{ id: "hqrt-rsvp", l: "RSVP", tc: ["ccna"], ly: "L3", r: "IntServ で予約をやり取りするプロトコル。" }] },
        { id: "hqrt-llq", l: "LLQ", tc: ["ccna"], ly: "L3", v: "下り：priority 1000", r: "本社側の出口でも声を優先キューに入れる。本社から支店へのファイルの配布が混んでも、支店へ届く声は待たされない。" },
      ],
    },
    {
      id: "hqsw", l: "本社スイッチ", zone: "hqnet", col: 1, row: 1, icon: "network", t: false,
      d: "本社のフロアとサーバー室をつなぐ L2 スイッチ。電話機のポートには支店と同じく音声 VLAN と信頼の設定を入れる。",
      s: [C9KVV],
      r: "本社の電話機・呼制御サーバー・業務サーバー・ファイルサーバーをつなぐ。",
      c: [
        { id: "hqsw-vvlan", l: "音声VLAN", t: "音声 VLAN", tc: ["ccna"], ly: "L2", v: "VLAN 20", r: "本社でも声は VLAN 20 に分け、CoS 5 のフレームを先に送る。" },
        { id: "hqsw-trust", l: "信頼境界", tc: ["ccna"], ly: "L2", r: "本社の電話機のポートでも電話機の印を信じる。下りの声も EF で出ていく。" },
      ],
    },
    {
      id: "hqphone", l: "本社の電話機", zone: "hqoff", col: 0, row: 1, icon: "device-landline-phone", t: false,
      v4: "172.16.20.60", v6: "2001:db8:10:20::60",
      d: "本社の内線の IP 電話機。届いた RTP をためて、一定の間隔で声に戻して鳴らす。",
      s: [RFC(3550, "RTP")],
      r: "支店からの声を受ける相手。声が遅れる・ばらつく・欠けると、聞こえ方にすぐ出る。",
      c: [
        { id: "hq-jbuf", l: "ジッターバッファー", tc: ["ccna"], ly: "L7", v: "例：40 ms", r: "届いた声を少しためてから一定の間隔で鳴らす。ばらつきがこれより大きいと、間に合わない声は捨てられる。" },
        { id: "hq-delay", l: "遅延", t: false, ly: "L3", d: "パケットが送り手から受け手に届くまでの時間。伝搬・処理・シリアライゼーション・キューイングの遅延の合計で、QoS で減らせるのは主にキューで待つ時間。音声は片道 150 ms 以下が目安（ITU-T G.114）。", s: [SRND, G114], r: "話してから相手に聞こえるまでの時間。伝搬・シリアライゼーション・キューイング・ジッターバッファーの合計。", c: [{ id: "hq-proc", l: "処理遅延", tc: ["ccna"], ly: "L3", r: "ルーターが宛先を調べて出口を決める時間。ごく小さく、QoS では変えられない。" }, { id: "hq-g114", l: "G.114", tc: ["ccna"], ly: "L7", v: "片道 150 ms 未満", r: "これを超えると会話がかみ合いにくくなる。那覇〜東京なら伝搬は 10 ms ほどで、残りはキューで待たないことが大事。" }] },
        { id: "hq-jitter", l: "ジッター", tc: ["ccna"], ly: "L3", r: "20 ms ごとに送った声が、届くときにはばらつく。主にルーターのキューで待つ時間の差から生まれる。" },
        { id: "hq-loss", l: "パケット損失", tc: ["ccna"], ly: "L3", r: "キューがあふれて捨てられた声は戻らない。少しなら補えるが、続くと途切れて聞こえる。" },
        {
          id: "hq-target", l: "音声の目安", t: false, ly: "L7", v: "片道 150 ms 以下・ジッター 30 ms 未満・損失 1% 以下",
          d: "Cisco の QoS 設計ガイドが示す、音声の品質を保つための目安。片道の遅延は ITU-T G.114 に合わせて 150 ms 以下、平均のジッターは 30 ms 未満、損失は 1% 以下。",
          s: [SRND, G114],
          r: "支店のルーターの設定は、混んでもこの3つを守れるかで確かめる。",
        },
      ],
    },
    {
      id: "pbx", l: "呼制御サーバー", zone: "hqdc", col: 0, row: 0, icon: "server-cog", t: false,
      v4: "172.16.1.10", v6: "2001:db8:10:1::10",
      d: "社内の内線電話をつなぐサーバー（IP-PBX）。電話機の登録と、かける・切るの合図を受け持ち、声そのものは電話機どうしで流れる。",
      s: [RFC(3261, "SIP")],
      r: "支店の電話機の呼び出しを受けて、本社の内線を鳴らす。声の RTP は通らない。",
      c: [
        { id: "pbx-sig", l: "呼制御", tc: ["ccna"], ly: "L7", v: "CS3・bandwidth 300", r: "合図が落ちると電話がつながらないので、声とは別のクラスで少しだけ帯域を保証する。" },
        { id: "pbx-sip", l: "SIP", ly: "L7", v: "UDP 5060", r: "呼び出し（INVITE）や切断（BYE）の合図。くわしくはシナリオ「IP 電話」で。" },
        {
          id: "pbx-cac", l: "呼の受付制御", t: false, ly: "L7", v: "支店へは同時 11 通話まで",
          d: "回線や優先キューの大きさを超える通話を始めさせないよう、呼制御が同時の通話の本数を数えて、超える呼び出しを断る（別の道に回す）しくみ。CAC。",
          s: [SRND],
          r: "LLQ の大きさ（1000 kbps）を超える通話が始まると全部の声が欠けるので、その前に断る。",
          rel: ["rt-priority"],
        },
      ],
    },
    {
      id: "app", l: "業務サーバー", zone: "hqdc", col: 1, row: 0, icon: "server", t: false,
      v4: "172.16.1.20", v6: "2001:db8:10:1::20",
      d: "受発注などの業務アプリが動く本社のサーバー。HTTPS で使う。",
      s: [RFC(4594, "DiffServ のサービスクラスの設計")],
      r: "支店の PC の業務アプリの相手。AF21 の印で、混んでも決まった帯域が保証される。",
      c: [{ id: "app-class", l: "サービスクラス", tc: ["ccna"], ly: "L3", v: "低遅延データ（AF21）", r: "RFC 4594 の分け方で、人が操作を待つデータのクラス。声ほど急がないが、ファイル転送より先にしたい。" }],
    },
    {
      id: "file", l: "ファイルサーバー", zone: "hqdc", col: 1, row: 1, icon: "folders", t: false,
      v4: "172.16.1.30", v6: "2001:db8:10:1::30",
      d: "社員のファイルを置く本社のサーバー。SMB（TCP 445）で使う。",
      s: [RFC(5681, "TCP の輻輳制御")],
      r: "支店の PC から大きなファイルを受け取る。途中で捨てられたパケットがあれば、重複 ACK で PC に知らせる。",
      c: [{ id: "file-fastre", l: "高速再送", ly: "L4", r: "重複 ACK を3つ受けた PC は、タイムアウトを待たずに欠けた分を送り直し、送る量を半分ほどに減らす。" }],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "sw"], ["pc", "sw"], ["sw", "rt"], ["rt", "pe1"], ["pe1", "pe2"], ["pe2", "hqrt"],
    ["hqrt", "hqsw"], ["hqsw", "hqphone"], ["hqsw", "pbx"], ["hqsw", "app"], ["hqsw", "file"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { t: "電話機をアクセススイッチにつなぐ。CDP（Cisco 以外は LLDP-MED）で知らせ合い、スイッチから「声は音声 VLAN 20 で、CoS 5 を付けて」と教わる。", path: ["phone", "sw", "phone"], on: ["ph-cdp", "ph-lldpmed", "sw-vvlan", "sw-access"] },
    /* 1 */ { t: "スイッチは CDP で相手が Cisco の電話機だと分かったので、そのポートを信頼する（trust device cisco-phone）。信頼境界が電話機まで広がる。", path: ["sw"], on: ["sw-trust", "sw-cond", "sw-trustdev", "sw-autoqos"] },
    /* 2 */ { ip: 4, t: "電話機は VLAN 20 のタグを付けて DHCP を送り、ルーターのサブインタフェースから 192.168.20.50 をもらう。", path: ["phone", "sw", "rt", "sw", "phone"], on: ["ph-dhcp", "ph-addr", "rt-subif", "rt-dhcpd", "sw-trunk"] },
    /* 3 */ { ip: 6, t: "電話機は VLAN 20 に届く RA の 2001:db8:20:20::/64 から、自分のアドレスを作る。", path: ["rt", "sw", "phone"], on: ["ph-slaac", "ph-addr", "rt-subif", "rt-ra", "sw-trunk"] },
    /* 4 */ { t: "PC はデータ VLAN 10 のポートにタグなしでつなぐ。PC は信頼しない端末なので、スイッチは PC の付けた印を 0 に戻す。", path: ["pc", "sw", "rt", "sw", "pc"], on: ["pc-addr", "pc-dhcp", "pc-slaac", "pc-untrust", "sw-trust"] },
    /* 5 */ { t: "電話機が本社の内線にかける。SIP の INVITE には CS3（CoS 3）が付き、呼制御サーバーが本社の電話機を鳴らす。", path: ["phone", "sw", "rt", "pe1", "pe2", "hqrt", "hqsw", "pbx", "hqsw", "hqphone"], on: ["ph-cs", "pbx-sig", "pbx-sip", "pbx-cac"] },
    /* 6 */ { ip: 4, t: "相手が出ると声が流れ始める。電話機は 20 ms ごとの RTP に DSCP 46（EF）を、VLAN 20 のタグに CoS 5 を付ける。スイッチは印を信じてそのまま渡す。", path: ["phone", "sw", "rt"], pk: [
      { seg: ["phone", "sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "192.168.20.50", dip: "172.16.20.60", ttl: "64", sport: "20000", dport: "30000" },
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "192.168.20.50", dip: "172.16.20.60", ttl: "64", sport: "20000", dport: "30000", note: "信頼境界の内側なので、スイッチは CoS も DSCP も書き換えない。トランクでもタグは付いたまま。" },
    ], on: ["ph-voice", "ph-g711", "ph-rtp", "ph-bw", "ph-mark", "ph-ef", "ph-cos", "ph-ipprec", "sw-dot1q"] },
    /* 7 */ { ip: 6, t: "IPv6 でも同じ。RTP の印はトラフィッククラスの上位6ビットに入り、値は EF の 46（トラフィッククラス全体で 0xB8）。", path: ["phone", "sw", "rt"], pk: [
      { seg: ["phone", "sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "2001:db8:20:20::50", dip: "2001:db8:10:20::60", ttl: "64", sport: "20000", dport: "30000" },
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "2001:db8:20:20::50", dip: "2001:db8:10:20::60", ttl: "64", sport: "20000", dport: "30000", note: "IPv6 の印もスイッチはそのまま通す。" },
    ], on: ["ph-voice", "ph-rtp", "ph-mark", "ph-ef", "ph-cos", "rt-tclass", "rt-dsf"] },
    /* 8 */ { t: "ルーターは WAN の出口の service-policy で、来たパケットを分類する。EF は VOICE、CS3 は呼制御、業務アプリは NBAR か宛先で見分け、ほかは class-default。", path: ["rt"], on: ["rt-mqc", "rt-cmap", "rt-matchany", "rt-pmap", "rt-spol", "rt-cdef", "rt-class", "rt-nbar", "rt-dscp"] },
    /* 9 */ { t: "PC が業務アプリを開く。PC のパケットは DSCP 0 のまま来るので、ルーターが AF21 を書き込んでから閉域網へ送る。", path: ["pc", "sw", "rt", "pe1", "pe2", "hqrt", "hqsw", "app"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", "DSCP": "0", sip: ["192.168.10.10", "2001:db8:20:10::10"], dip: ["172.16.1.20", "2001:db8:10:1::20"], ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "pe1"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "DSCP": "18（AF21）", "キュー": "業務（CBWFQ）", sip: ["192.168.10.10", "2001:db8:20:10::10"], dip: ["172.16.1.20", "2001:db8:10:1::20"], ttl: "63", sport: "50000", dport: "443", note: "ルーターが set dscp af21 で印を書き込む。閉域網なので NAPT はなく、アドレスとポートはそのまま。" },
      { seg: ["hqrt", "app"], dmac: "00:00:5E:00:53:70", smac: "00:00:5E:00:53:31", "DSCP": "18（AF21）", sip: ["192.168.10.10", "2001:db8:20:10::10"], dip: ["172.16.1.20", "2001:db8:10:1::20"], ttl: "60", sport: "50000", dport: "443", note: "事業者の網の中のルーターの数だけ TTL が減る。印は本社まで同じ。" },
    ], on: ["pc-app", "rt-setdscp", "rt-af", "app-class"] },
    /* 10 */ { t: "PC が数百 MB のファイルを本社のファイルサーバーへ送り始める。DSCP 0 のパケットが次々に来て、ルーターの出口に 10 Mbps を超える量が集まる。", path: ["pc", "sw", "rt"], on: ["pc-smb", "pc-be", "pc-df", "rt-bwd", "rt-congest", "rt-qdelay", "rt-fifo"] },
    /* 11 */ { t: "親のポリシーが WAN の出口を契約の 10 Mbps にならす（シェーピング）。券がたまる速さは CIR、10 ms ごとに Bc ずつ送る。100 Mbps の口でも、混雑がルーターの中のキューとして現れる。", path: ["rt"], on: ["rt-shape", "rt-cir", "rt-tb", "rt-bc", "rt-tc", "rt-be", "rt-hqos", "rt-shapeavg", "rt-qos"] },
    /* 12 */ { ip: 4, t: "声のパケットは優先キュー（LLQ）に入り、ファイル転送の列を飛ばして先に送られる。閉域網でも EF は同じ扱い（PHB）で東京まで運ばれる。", path: ["rt", "pe1", "pe2", "hqrt", "hqsw", "hqphone"], pk: [
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "192.168.20.50", dip: "172.16.20.60", ttl: "64", sport: "20000", dport: "30000" },
      { seg: ["rt", "pe1"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "DSCP": "46（EF）", "キュー": "優先キュー（LLQ）", sip: "192.168.20.50", dip: "172.16.20.60", ttl: "63", sport: "20000", dport: "30000", note: "ルーターで 802.1Q タグが外れて CoS は消えるが、DSCP は IP ヘッダーに残る。MAC は付け替わり、TTL は1減る。" },
      { seg: ["pe1", "pe2"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", "DSCP": "46（EF）", "キュー": "事業者の優先クラス", sip: "192.168.20.50", dip: "172.16.20.60", ttl: "62", sport: "20000", dport: "30000", note: "事業者は契約した EF をそのまま受け取り、網の中でも先に送る。" },
      { seg: ["hqsw", "hqphone"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:31", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "192.168.20.50", dip: "172.16.20.60", ttl: "60", sport: "20000", dport: "30000", note: "本社の音声 VLAN でまたタグが付く。網の中のルーターの数だけ TTL は減っている。" },
    ], on: ["rt-cmgmt", "rt-llq", "rt-priority", "rt-33", "rt-pq", "rt-txring", "rt-ser", "rt-lfi", "rt-queuing", "pe2-phb", "pe2-inode"] },
    /* 13 */ { ip: 6, t: "IPv6 の声も同じく優先キューへ。トラフィッククラスの EF を見て分類するので、IPv4 と同じクラスに入る。", path: ["rt", "pe1", "pe2", "hqrt", "hqsw", "hqphone"], pk: [
      { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "2001:db8:20:20::50", dip: "2001:db8:10:20::60", ttl: "64", sport: "20000", dport: "30000" },
      { seg: ["rt", "pe1"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "DSCP": "46（EF）", "キュー": "優先キュー（LLQ）", sip: "2001:db8:20:20::50", dip: "2001:db8:10:20::60", ttl: "63", sport: "20000", dport: "30000", note: "タグが外れて CoS は消え、トラフィッククラスの EF が残る。ホップリミットは1減る。" },
      { seg: ["hqsw", "hqphone"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:31", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "2001:db8:20:20::50", dip: "2001:db8:10:20::60", ttl: "60", sport: "20000", dport: "30000" },
    ], on: ["rt-llq", "rt-priority", "rt-tclass", "pe2-phb"] },
    /* 14 */ { t: "優先キューが空いた合間に、スケジューラーが業務アプリ（3000 kbps 保証）と呼制御（300 kbps 保証）を回り、残りをファイル転送が使う。業務アプリの画面も重くならない。", path: ["rt"], on: ["rt-cbwfq", "rt-bw", "rt-bwrem", "rt-queuing", "rt-sched", "rt-cdef"] },
    /* 15 */ { t: "class-default のキューが伸びてくる。平均の長さが最小しきい値を超えたので、WRED がファイル転送のパケットをときどきランダムに捨てる。満杯まで待って全部捨てる（テールドロップ）よりも、TCP が一斉に速さを落とす（グローバル同期）のを防げる。", path: ["rt"], on: ["rt-cavoid", "rt-wred", "rt-avgq", "rt-minth", "rt-maxth", "rt-mpd", "rt-red", "rt-rdetect", "rt-dropprec", "rt-tail", "rt-lockout", "rt-gsync", "rt-aqm"] },
    /* 16 */ { t: "ファイルサーバーは欠けた分の手前の番号で重複 ACK を返す。PC はそれを3つ受けて送り直し、送る量を減らす。ファイル転送は少し遅くなるが止まらず、声のための隙間が空く。", path: ["file", "hqsw", "hqrt", "pe2", "pe1", "rt", "sw", "pc"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", "DSCP": "0", sip: ["192.168.10.10", "2001:db8:20:10::10"], dip: ["172.16.1.30", "2001:db8:10:1::30"], ttl: "64", sport: "50001", dport: "445", note: "この1つが、ルーターの WRED でランダムに選ばれて捨てられた（届かない）。" },
      { seg: ["file", "hqrt"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:80", "DSCP": "0", sip: ["172.16.1.30", "2001:db8:10:1::30"], dip: ["192.168.10.10", "2001:db8:20:10::10"], ttl: "64", sport: "445", dport: "50001", "ACK": "同じ確認応答番号 ×3", note: "欠けた番号を待つ ACK が続けて返る（重複 ACK）。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", "DSCP": "0", sip: ["172.16.1.30", "2001:db8:10:1::30"], dip: ["192.168.10.10", "2001:db8:20:10::10"], ttl: "60", sport: "445", dport: "50001", "ACK": "同じ確認応答番号 ×3", note: "閉域網と2台のルーターを越えたぶん TTL が減っている。" },
    ], on: ["pc-cc", "pc-dupack", "file-fastre", "pc-ecn", "pc-ect", "pc-ce", "pc-ece"] },
    /* 17 */ { t: "ルーターがならして送るので、PE のポリサー（CIR 10 Mbps）から見て全部が契約の内側（conform）。何も捨てられずに閉域網へ入る。", path: ["rt", "pe1"], on: ["pe1-police", "pe1-policecmd", "pe1-2c", "pe1-1r3c", "pe1-conform", "pe1-dsd", "pe1-bnode", "pe1-tcond", "pe1-ipvpn"] },
    /* 18 */ { t: "閉域網は海底ケーブルと国内の基幹回線を通って東京へ。伝搬遅延は約 10 ms で、混んでいてもキューで待たない声は片道 150 ms の予算に十分収まる。", path: ["pe1", "pe2", "hqrt"], on: ["pe2-prop", "hq-delay", "hq-proc", "hq-g114", "hq-target"] },
    /* 19 */ { t: "本社の電話機はジッターバッファーで声をならして鳴らす。ジッターは数 ms、損失はほぼ 0 で、声は途切れない。", path: ["hqphone"], on: ["hq-jbuf", "hq-jitter", "hq-loss", "hq-target"] },
    /* 20 */ { t: "本社から支店への声は、本社のルーターの出口の LLQ で優先される。支店のルーターは VLAN 20 の出口で CoS 5 を付けて電話機へ渡す。", path: ["hqphone", "hqsw", "hqrt", "pe2", "pe1", "rt", "sw", "phone"], pk: [
      { seg: ["hqphone", "hqrt"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:60", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: ["172.16.20.60", "2001:db8:10:20::60"], dip: ["192.168.20.50", "2001:db8:20:20::50"], ttl: "64", sport: "30000", dport: "20000" },
      { seg: ["hqrt", "pe2"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", "DSCP": "46（EF）", "キュー": "優先キュー（本社の LLQ）", sip: ["172.16.20.60", "2001:db8:10:20::60"], dip: ["192.168.20.50", "2001:db8:20:20::50"], ttl: "63", sport: "30000", dport: "20000", note: "下りの優先は本社のルーターの仕事。支店の設定だけでは、こちら向きの声は守れない。" },
      { seg: ["rt", "phone"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:01", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: ["172.16.20.60", "2001:db8:10:20::60"], dip: ["192.168.20.50", "2001:db8:20:20::50"], ttl: "60", sport: "30000", dport: "20000", note: "ルーターは DSCP から CoS を自動では作らないので、出口のポリシーの set cos 5 で付ける。" },
    ], on: ["hqrt-llq", "hqrt-diffserv", "hqrt-ba", "hqrt-intserv", "hqrt-rsvp", "hqsw-vvlan", "hqsw-trust", "rt-setcos", "sw-cosmap"] },
    /* 21 */ { t: "管理者が show policy-map interface で確かめる。VOICE は offered rate が priority より小さく捨てた数 0、class-default だけが WRED で少しずつ捨てている。", path: ["rt"], on: ["rt-spm", "rt-offered", "rt-droprate", "rt-drops"] },
  ],
  faults: [
    {
      id: "trust-lost", l: "電話機を替えたら声が途切れる（信頼境界の外になり印が 0 に書き換わる）",
      after: 1,
      at: "sw",
      steps: [
        { t: "支店の電話機を Cisco 以外の機種に替えた。LLDP-MED で音声 VLAN 20 は教われたが、CDP を話さないので、trust device cisco-phone の条件に当たらない。スイッチはこのポートを信頼しない。", path: ["sw"], on: ["sw-trustdev", "sw-cond", "ph-lldpmed", "ph-cdp"] },
        { t: "電話機は RTP に EF と CoS 5 を付けて送るが、スイッチが CoS も DSCP も 0 に書き換える。ルーターから見ると、声がファイル転送と同じ印になる。", path: ["phone", "sw", "rt"], pk: [
          { seg: ["phone", "sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: ["192.168.20.50", "2001:db8:20:20::50"], dip: ["172.16.20.60", "2001:db8:10:20::60"], ttl: "64", sport: "20000", dport: "30000" },
          { seg: ["sw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "0", "DSCP": "0", sip: ["192.168.20.50", "2001:db8:20:20::50"], dip: ["172.16.20.60", "2001:db8:10:20::60"], ttl: "64", sport: "20000", dport: "30000", note: "信頼境界の外の印として 0 に付け直された。" },
        ], on: ["sw-trust", "ph-mark", "ph-ef", "ph-cos", "pc-df"] },
        { t: "ルーターは声を class-default に入れる。ファイル転送が混むと、声もキューで待たされ、WRED で捨てられる。", path: ["rt", "pe1", "pe2", "hqrt"], on: ["rt-cdef", "rt-wred", "rt-qdelay"] },
        { t: "本社では声が遅れたり欠けたりし、ジッターバッファーでも補えない。ファイル転送が走るときだけ「声がプツプツ切れる」と苦情が来る。", path: ["hqphone"], on: ["hq-jitter", "hq-loss", "hq-jbuf"] },
      ],
      check: "show policy-map interface で VOICE のパケット数が増えていないか見る。スイッチで show cdp neighbors と信頼の状態を確かめ、CDP を話さない電話機なら音声 VLAN の EF を信じる入口のポリシーなどに替える。",
    },
    {
      id: "no-shape", l: "シェーピングがなく、事業者のポリサーで声まで捨てられる",
      after: 10,
      at: "rt",
      steps: [
        { t: "ルーターのポリシーに親の shape がなく、LLQ と CBWFQ を直接 100 Mbps の口に付けていた。PC のファイル転送が始まっても、ルーターから見れば口は空いていて、キューは伸びない。", path: ["pc", "sw", "rt"], on: ["rt-hqos", "rt-shapeavg", "rt-bwd", "pc-smb"] },
        { t: "優先も保証も効かないまま、100 Mbps の速さでまとめて送り出す。混雑はルーターの中ではなく、事業者の PE で起きる。", path: ["rt", "pe1"], on: ["rt-llq", "rt-cbwfq", "rt-shape"] },
        { t: "PE のポリサーは CIR 10 Mbps を超えた分を、印に関係なく捨てる（exceed drop）。EF の声も、ファイル転送と一緒に落とされる。", path: ["pe1"], on: ["pe1-police", "pe1-2c", "pe1-conform", "rt-cir"] },
        { t: "本社では声がひどく途切れ、ファイル転送も再送を繰り返して遅い。支店のルーターの total drops は 0 なので、ルーターは悪くないように見える。", path: ["pe1", "pe2", "hqrt", "hqsw", "hqphone"], on: ["hq-loss", "hq-jitter", "rt-drops"] },
      ],
      check: "支店のルーターでは捨てていないのに声が欠ける → 事業者側で捨てられている。親のポリシーで shape average 10000000 を入れて子のポリシーを入れ子にし、show policy-map interface でキューが伸びるのがルーター側になったか確かめる。",
    },
    {
      id: "llq-over", l: "通話が増えて優先キューの上限を超え、全部の声が欠ける",
      after: 12,
      at: "rt",
      steps: [
        { t: "全社の打ち合わせで支店から一斉に電話がかかり、EF を付けるビデオ会議の端末も加わった。VOICE の offered rate が 1600 kbps になり、priority 1000 を超える。", path: ["phone", "sw", "rt"], on: ["rt-offered", "rt-priority", "rt-video", "ph-bw", "pbx-cac"] },
        { t: "ファイル転送で混んでいるあいだ、優先キューは 1000 kbps に抑えられ、超えた分の EF が捨てられる。新しい通話だけでなく、前から話していた通話の声も同じように欠ける。", path: ["rt", "pe1", "pe2", "hqrt"], on: ["rt-llq", "rt-pqpol", "rt-33", "rt-droprate"] },
        { t: "本社の電話機ではどの通話も声が途切れる。ファイル転送が終わって混雑が消えると、急に元に戻る。", path: ["hqsw", "hqphone"], on: ["hq-loss", "hq-jbuf"] },
      ],
      check: "show policy-map interface の VOICE クラスで offered rate と drops を見る。呼制御サーバーの受付制御（CAC）で同時の通話の本数を抑えるか、33% の目安の中で priority を増やし、映像は別のクラスに分ける。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    dot1q: {
      title: "IEEE 802.1Q タグ付きフレーム（音声 VLAN）", src: [IEEE1],
      fields: [
        ["宛先MACアドレス", 48, "ルーターの MAC アドレス 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "電話機の MAC アドレス 00:00:5E:00:53:50。"],
        ["TPID", 16, "0x8100。タグ付きのフレームだと示す。"],
        ["PCP（CoS）", 3, "優先度（0〜7）。声は 5、呼制御は 3、ふつうは 0。"],
        ["DEI", 1, "混雑したとき先に捨ててよい印。声は 0。"],
        ["VID", 12, "VLAN の番号。音声 VLAN の 20。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。G.711 の 20 ms なら 200 バイト（IPv6 は 220 バイト）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ds: {
      title: "DS フィールド（IPv4 の ToS バイト・IPv6 のトラフィッククラス）", src: [RFC(2474, "DS フィールド"), RFC(3246, "EF PHB"), RFC(2597, "AF PHB"), RFC(3168, "ECN")],
      fields: [
        ["クラス（DSCP の上位3ビット）", 3, "EF は 101、AF21 は 010、CS3 は 011。IP Precedence と同じ位置なので、古い機器もこの3ビットで優先を判断する。"],
        ["落としやすさ（DSCP の次の2ビット）", 2, "AF の y（01・10・11 が低・中・高）。AF21 は 01。EF は 11。"],
        ["DSCP の最下位ビット", 1, "AF と CS では 0。EF（101110）でも 0。"],
        ["ECN", 2, "混雑の通知。00 は ECN を使わない、10・01 は使える（ECT）、11 は混んでいた（CE）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP", 6, "QoS の印。声は 46（EF）、業務アプリは 18（AF21）、ファイル転送は 0。"], ["ECN", 2, "混雑の通知に使う。"],
        ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。G.711 の 20 ms なら 200。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。RTP を運ぶ UDP は 17、ファイル転送の TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL や DSCP が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "支店の電話機 192.168.20.50。"], ["宛先IPアドレス", 32, "本社の電話機 172.16.20.60。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "上位6ビットが DSCP（声は EF の 46）、下位2ビットが ECN。8ビット全体で 0xB8。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。G.711 の 20 ms なら 180。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17、TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "支店の電話機 2001:db8:20:20::50。"], ["宛先IPアドレス", 128, "本社の電話機 2001:db8:10:20::60。"],
      ],
    },
  },
};
