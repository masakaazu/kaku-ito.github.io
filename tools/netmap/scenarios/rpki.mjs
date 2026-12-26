/*
  シナリオ59：よその AS が間違って経路を広告しても、RPKI の経路検証で那覇の利用者が正しいサーバーにつながる

  書き方は web.mjs と同じ（build.mjs が common/netmap/rpki.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  構成は仮の例：東京のサイトの持ち主（AS 64500）が、JPNIC の RPKI システムで ROA（「192.0.2.0/24 は AS 64500 が広告してよい、最大長 /24」）を作る。
  那覇の ISP（AS 64496）の RPKI キャッシュサーバー（リライングパーティ）が ROA を集めて署名を確かめ、検証済みの一覧（VRP）を RTR でルーターへ渡す。
  ルーターは BGP の UPDATE を受けるたびに Valid・Invalid・NotFound を判定し（RFC 6811）、海外の AS（AS 64511、仮の例）が間違って広告した
  より長いプレフィックス（192.0.2.0/25）や同じプレフィックスを Invalid として捨てる。
  BGP そのもの（ピアの張り方・属性・専用線の冗長化）は dx.mjs（シナリオ32）、DDoS の受け止め（RTBH・Flowspec）は ddos.mjs（シナリオ18）で扱う。ここは経路の正しさが主役。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849・RFC 7042）と、説明用の AS 番号（RFC 5398 の 64496〜64511）。
    203.0.113.0/24（2001:db8:a::/48）… 那覇の ISP（AS 64496）。利用者の PC は 203.0.113.10、キャッシュサーバーは 203.0.113.30
    192.0.2.0/24（2001:db8:80::/48）  … 東京のサイトの持ち主（AS 64500）。Web サーバーは 192.0.2.80（2001:db8:80::80）
    198.51.100.0/24（2001:db8:ffff::/48）… AS どうしをつなぐ線のアドレス。JPNIC のリポジトリは仮に 198.51.100.200（2001:db8:200::200）
  上流 ISP は AS 64505、海外の AS は AS 64511。海外の AS の場所は地図の上に点を置くための仮の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const JPNIC = { label: "JPNIC「リソースPKI（RPKI）」", href: "https://www.nic.ad.jp/ja/rpki/" };
const JPROA = { label: "JPNIC「ROAの作成と管理の方法」", href: "https://www.nic.ad.jp/ja/rpki/howto-create-roa.html" };
const JPMIS = { label: "JPNIC「BGPルータにおける誤った経路情報（Mis-Origination）とは」", href: "https://www.nic.ad.jp/ja/rpki/mis-origin.html" };
const JPIRR = { label: "JPNIC「JPIRR」", href: "https://www.nic.ad.jp/ja/irr/" };
const MANRS = { label: "MANRS「MANRS for Network Operators」", href: "https://manrs.org/netops/" };
const ASPA = { label: "IETF Internet-Draft「BGP AS_PATH Validation Based on ASPA Objects」（draft-ietf-sidrops-aspa-verification、策定中）", href: "https://datatracker.ietf.org/doc/draft-ietf-sidrops-aspa-verification/" };
const YT = { label: "RIPE NCC「YouTube Hijacking: A RIPE NCC RIS case study」（2008年2月24日）", href: "https://www.ripe.net/publications/news/industry-developments/youtube-hijacking-a-ripe-ncc-ris-case-study" };
const MEW = { label: "Cloudflare「BGP leaks and cryptocurrencies」（2018年4月24日）", href: "https://blog.cloudflare.com/bgp-leaks-and-crypto-currencies/" };
const ROUTINATOR = { label: "NLnet Labs「Routinator」文書", href: "https://routinator.docs.nlnetlabs.nl/" };

export default {
  id: "rpki",
  order: 59,
  title: "よその AS が間違って経路を広告しても、RPKI の経路検証で那覇の利用者が正しいサーバーにつながる",
  lead: "東京のサイトの持ち主が JPNIC の RPKI で ROA を作り、那覇の ISP のルーターがキャッシュサーバーから検証済みの一覧を受け取る。海外の AS がより長いプレフィックスを広告しても、Invalid として捨て、利用者の通信は正しいサーバーへ。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "利用者の自宅", place: "okinawa", line: 0 },
    { id: "isp", label: "那覇の ISP（AS 64496）", place: "okinawa", line: 0 },
    { id: "ix", label: "東京の IX と上流 ISP（AS 64505）", place: "tokyo", line: 0 },
    { id: "site", label: "サイトの持ち主のデータセンター（AS 64500）", place: "tokyo", line: 0 },
    { id: "jp", label: "JPNIC の RPKI システム", place: "tokyo", line: 1 },
    { id: "abroad", label: "海外の AS（AS 64511、仮の例）", place: "abroad", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者と ISP は那覇、IX・サイト・JPNIC は東京、海外の AS は西の海の先に仮に置く） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "利用者と ISP（ルーター・キャッシュサーバー）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・サイトの持ち主・JPNIC", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "abroad", label: "海外（仮の例）", sub: "間違って広告した AS", lon: 123.6, lat: 33.4, lab: "above" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。海外の AS とは、東京の IX にいる上流 ISP がつながっている（線の道は仮の例）
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "abroad", to: "tokyo", pts: [[124.0, 33.2], [128.5, 31.3], [133.5, 32.6], [137.5, 34.0], [139.6, 35.4]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(6480, "RPKI の全体像"), RFC(6482, "ROA の形（RFC 9582 で置き換え）"), RFC(9582, "ROA の形"), RFC(6811, "BGP の起点の検証"),
    RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版"), RFC(9319, "RPKI の maxLength の使い方"), RFC(8481, "起点の検証の補足"),
    RFC(3779, "IP アドレスと AS 番号の証明書の拡張"), RFC(8630, "トラストアンカーの所在（TAL）"), RFC(8182, "RRDP"), RFC(9286, "RPKI のマニフェスト"),
    RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張"), RFC(7908, "ルートリークの定義"), RFC(8097, "起点の検証の結果を運ぶコミュニティ"), RFC(5398, "説明用の AS 番号"),
    JPNIC, JPROA, JPMIS, JPIRR, MANRS, ASPA, YT, MEW, ROUTINATOR,
  ],
  devices: [
    /* ---------------- 利用者の自宅（那覇） ---------------- */
    {
      id: "pc", l: "PC", full: "利用者の PC（ブラウザ）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。Web ブラウザが HTTPS のクライアントになり、OS がその下の TCP/IP の処理をする。",
      s: [RFC(4271, "BGP-4")],
      r: "このシナリオの出発点で終点。経路の正しさは見えないが、ISP のルーターがどの経路を選ぶかで、行き着くサーバーが変わる。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "203.0.113.10", v6: "2001:db8:a::10",
          r: "ISP のプレフィックス 203.0.113.0/24（2001:db8:a::/48）から借りたアドレス。宛先は www.example.jp の 192.0.2.80（2001:db8:80::80）。",
          c: [
            { id: "pc-ipv6", l: "IPv6", ly: "L3", ip: 6, v: "2001:db8:a::10", r: "IPv6 のアドレス。ROA も経路も IPv4 とは別に作られ、別々に検証される。" },
            { id: "pc-ds", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方で同じサイトへ行ける。経路の検証も IPv4 と IPv6 の両方で要る。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "203.0.113.1", v6: "fe80::1", r: "ここでは ISP のルーター（途中のアクセス網の機器は省いた）。宛先をどこへ送るかはルーターの経路表で決まる。" },
          ],
        },
        { id: "pc-ttl", l: "TTL", ly: "L3", v: "64 → ルーターごとに1減る", r: "ルーターを1台越えるたびに1減る（IPv6 ではホップリミット）。どの道を通ったかで、着いたときの値が変わる。" },
        { id: "pc-traceroute", l: "traceroute", ly: "L3", r: "通る道のルーターを順に出す。正しければ東京の上流 ISP → AS 64500 へ、乗っ取られると海外の AS へ向かうのが見える。" },
        {
          id: "pc-cert", l: "サーバ証明書", ly: "TLS", rel: ["web-cert", "bad-fake"],
          r: "正しいサーバーは www.example.jp の証明書を持つ。偽のサーバーは持てないので、ブラウザが警告を出す。経路の乗っ取りに気づく最後の砦。",
          c: [
            { id: "pc-https", l: "HTTPS", ly: "TLS", v: "TCP 443", r: "https://www.example.jp/ を開く。経路が乗っ取られても、証明書で相手を確かめられる。" },
            { id: "pc-warn", l: "証明書の警告", t: false, ly: "TLS", v: "例：NET::ERR_CERT_AUTHORITY_INVALID", d: "サーバー証明書が信頼できる認証局につながらない、名前が違うなどのとき、ブラウザが接続の前に出す警告の画面。", s: [MEW], r: "ここで進まずに止まれば、偽のサーバーに情報を渡さずに済む。2018年の例では、警告を無視して進んだ利用者が被害にあった。" },
          ],
        },
      ],
    },
    /* ---------------- 那覇の ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "那覇の ISP の境界ルーター（AS 64496）", zone: "isp", col: 0, row: 1, icon: "router", t: false,
      d: "ISP のネットワークの縁にあり、ほかの AS と BGP で経路を交換するルーター。受け取った経路から最良のものを選び、経路表に入れる。",
      s: [RFC(4271, "BGP-4")],
      r: "このシナリオの主役。BGP の UPDATE を受けるたびに、キャッシュサーバーからもらった一覧で起点を確かめ、Invalid を捨てる。",
      c: [
        {
          id: "rt-bgp", l: "BGP", ly: "L7",
          r: "東京の上流 ISP（AS 64505）から、インターネットの経路を BGP で受け取る。BGP そのものには「その経路が正しいか」を確かめる仕組みがない。",
          c: [
            {
              id: "rt-ebgp", l: "eBGP", t: false, ly: "L7", v: "AS 64496 ⇔ AS 64505（TCP 179）",
              d: "違う AS のルーターどうしで張る BGP の接続。TCP の 179 番を使い、ふつうは直接つながった相手と TTL 1 で話す。",
              s: [RFC(4271, "BGP-4")],
              r: "上流 ISP の東京のルーターと張る。上流が受け取った経路は、間違ったものも含めてここへ流れてくる。",
              c: [{ id: "rt-tcp", l: "TCP", ly: "L4", v: "TCP 179", r: "BGP は TCP の上で動く。経路の中身の正しさは TCP も BGP も確かめない。" }],
            },
            {
              id: "rt-update", l: "UPDATE", t: false, ly: "L7",
              d: "BGP で経路を知らせる・取り消すメッセージ。宛先のプレフィックス（NLRI）と、AS_PATH などの属性を運ぶ。",
              s: [RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張")],
              r: "届くたびに起点の検証にかける。IPv6 の経路は MP_REACH_NLRI という属性に入る。",
              c: [
                { id: "rt-nlri", l: "NLRI", t: false, ly: "L7", v4: "192.0.2.0/24", v6: "2001:db8:80::/48", d: "Network Layer Reachability Information。UPDATE で「この宛先へ行ける」と知らせるプレフィックスの並び。", s: [RFC(4271, "BGP-4")], r: "サイトの持ち主のプレフィックス。乗っ取りでは、ここに同じか、より長いプレフィックスが入って届く。" },
                { id: "rt-withdraw", l: "経路の取り消し", t: false, ly: "L7", d: "UPDATE の Withdrawn Routes 欄で、前に知らせたプレフィックスをもう使えないと伝えること。", s: [RFC(4271, "BGP-4")], r: "海外の AS が間違いに気づいて取り消すまで、ROV をしない AS では誤った経路が残り続ける。", c: [{ id: "hdr-bgpupd", hdr: "bgpupd" }] },
              ],
            },
            {
              id: "rt-aspath", l: "AS_PATH", t: false, ly: "L7", v: "64505 64500",
              d: "経路が通ってきた AS 番号の並び。AS を出るたびに自分の番号を左に足す。右端が経路を最初に広告した AS（起点）。",
              s: [RFC(4271, "BGP-4")],
              r: "正しい経路は「64505 64500」、乗っ取りの経路は「64505 64511」で届く。",
              c: [
                {
                  id: "rt-origin", l: "起点AS", t: false, ly: "L7", v: "AS 64500",
                  d: "AS_PATH の右端の AS。経路を最初に広告した AS で、起点の検証はこの番号を ROA と比べる。右端が AS_SET のときは起点なし（NONE）として扱う。",
                  s: [RFC(6811, "BGP の起点の検証")],
                  r: "ROV が確かめるのはこの1つの番号だけ。途中の AS が本当につながっているかは見ない。",
                },
              ],
            },
            { id: "rt-adjrib", l: "Adj-RIB-In", t: false, ly: "L7", d: "隣の AS から受け取った経路を、方針を当てる前の姿のまま覚えておく表。", s: [RFC(4271, "BGP-4"), RFC(6811, "BGP の起点の検証")], r: "Invalid で捨てた経路もここに残しておけば、ROA が直ったときにすぐ判定し直せる。" },
            { id: "rt-best", l: "BGP の最良経路選択", ly: "L7", r: "Invalid を捨てる設定なら、捨てた経路は比べる候補に入らない。残った経路から属性の順に1本を選ぶ。" },
            {
              id: "rt-asn", l: "AS番号", t: false, ly: "L7", v: "64496",
              d: "AS（自律システム、1つの方針で運用するネットワークのまとまり）に割り当てる番号。RIR・NIR が分配し、BGP で相手を見分けるのに使う。",
              s: [RFC(4271, "BGP-4"), JPNIC],
              r: "那覇の ISP の番号。ROA には「どの AS が広告してよいか」をこの番号で書く。",
              c: [
                { id: "rt-docasn", l: "説明用のAS番号", t: false, ly: "L7", v: "64496〜64511（16ビット）", d: "文書や例に使うために予約された AS 番号。実際のインターネットでは使わない。32ビットでは 65536〜65551。", s: [RFC(5398, "説明用の AS 番号")], r: "このシナリオの AS 番号（64496・64500・64505・64511）はすべてこの範囲から選んだ。" },
              ],
            },
          ],
        },
        {
          id: "rt-rov", l: "経路の起点の検証（ROV）", t: false, ly: "L7",
          d: "Route Origin Validation。BGP で受け取った経路のプレフィックスと起点 AS を、RPKI で検証済みの一覧（VRP）と比べ、Valid・Invalid・NotFound の3つに分けること。",
          s: [RFC(6811, "BGP の起点の検証")],
          r: "UPDATE が届くたびに、そして VRP が変わるたびに判定し直す。判定の結果をどう使うか（捨てる・優先度を下げる）は ISP が決める。",
          rel: ["rp-vrp", "rt-origin"],
          c: [
            { id: "rov-covered", l: "包含（Covered）", t: false, ly: "L7", d: "経路のプレフィックスが VRP のプレフィックスと同じか、それより長く（細かく）、VRP のプレフィックス長までのビットが一致していること。", s: [RFC(6811, "BGP の起点の検証")], r: "192.0.2.0/25 も 192.0.2.0/24 の VRP に包含される。包含する VRP があれば、その経路は ROA で守られている。" },
            { id: "rov-matched", l: "一致（Matched）", t: false, ly: "L7", d: "包含され、しかも経路のプレフィックス長が VRP の最大長以下で、起点 AS が VRP の AS と同じこと。", s: [RFC(6811, "BGP の起点の検証")], r: "/24 で AS 64500 なら一致。/25 は最大長 24 を超えるので、起点が正しくても一致しない。" },
            { id: "rov-valid", l: "Valid", t: false, ly: "L7", v: "192.0.2.0/24 AS 64500", d: "経路に一致する VRP が少なくとも1つあるという判定。", s: [RFC(6811, "BGP の起点の検証")], r: "サイトの持ち主の正しい経路。そのまま最良経路の候補に入る。" },
            { id: "rov-invalid", l: "Invalid", t: false, ly: "L7", v: "192.0.2.0/25 AS 64511", d: "経路を包含する VRP はあるが、どれにも一致しないという判定。起点 AS が違うか、最大長より長いプレフィックス。", s: [RFC(6811, "BGP の起点の検証")], r: "海外の AS の広告。起点も長さも ROA と合わないので、ここで捨てる。" },
            { id: "rov-notfound", l: "NotFound", t: false, ly: "L7", d: "経路を包含する VRP が1つもないという判定。ROA を作っていないプレフィックスはこうなる。", s: [RFC(6811, "BGP の起点の検証")], r: "ROA のない経路はまだ多いので、NotFound はふつうに受け入れる。ROA を作らないと守られない。" },
            {
              id: "rov-policy", l: "Invalid を捨てる設定", t: false, ly: "L7",
              d: "ROV の結果に応じて経路を捨てたり、優先度を下げたりするルーターの方針。RFC 6811 は扱いを各 AS の方針に任せ、明示の設定がなければ状態だけで経路を消さないとしている。",
              s: [RFC(6811, "BGP の起点の検証"), RFC(8481, "起点の検証の補足")],
              r: "この ISP は「Invalid は受け取らない」と設定する。下げるだけでは、より長いプレフィックスがロンゲストマッチで勝ってしまう。",
              rel: ["rt-lpm"],
            },
            { id: "rov-lpref", l: "LOCAL_PREF を下げる", t: false, ly: "L7", d: "Invalid の経路を捨てずに、AS の中での優先度（LOCAL_PREF）を下げて選ばれにくくする方針。", s: [RFC(6811, "BGP の起点の検証")], r: "同じ長さの経路どうしなら効くが、より長い /25 はロンゲストマッチで勝つので守れない。だから捨てる。" },
            { id: "rov-reval", l: "判定のし直し", t: false, ly: "L7", d: "VRP の一覧が変わったとき、手元の経路を全部もう一度判定すること。", s: [RFC(6811, "BGP の起点の検証"), RFC(8481, "起点の検証の補足")], r: "ROA が新しく作られると、すでに受け取っている経路の状態も変わる。" },
            { id: "rov-comm", l: "検証結果のコミュニティ", t: false, ly: "L7", v: "Valid / NotFound / Invalid", d: "ROV の結果を、AS の中の iBGP のルーターに伝えるための拡張コミュニティ。", s: [RFC(8097, "起点の検証の結果を運ぶコミュニティ")], r: "境界ルーターだけが判定し、結果を AS の中のほかのルーターに知らせられる。", c: [{ id: "rov-ibgp", l: "iBGP", t: false, ly: "L7", d: "同じ AS の中のルーターどうしで張る BGP の接続。外から受けた経路を AS の中に配る。", s: [RFC(4271, "BGP-4")], r: "境界ルーターの判定結果を、コミュニティに付けて AS の中に配る。" }] },
          ],
        },
        {
          id: "rt-rtr", l: "RTRクライアント", t: false, ly: "L7",
          d: "RPKI to Router プロトコルでキャッシュサーバーにつなぎ、検証済みの一覧（VRP）を受け取るルーターの部品。ルーターは署名の検証をしない。",
          s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")],
          r: "重い暗号の計算はキャッシュサーバーに任せ、ルーターは結果の一覧だけを受け取る。",
          rel: ["rp-rtrsrv"],
          c: [
            { id: "rtr-port", l: "RTR のポート", t: false, ly: "L4", v: "TCP 323（TLS は 324）", d: "RTR は TCP の上で動く。守りのない TCP は 323 番、TLS は 324 番。SSH・TCP-AO などの守られた運び方も決められている。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "ISP の中の閉じたネットワークで、ルーターからキャッシュサーバーの 323 番へつなぐ。", c: [
              { id: "rtr-secure", l: "守られた運び方", t: false, ly: "L4", d: "RTR の通信を SSH・TLS・TCP-AO・IPsec などで守り、途中で VRP を書き換えられないようにすること。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "一覧を書き換えられると、Invalid の経路を通されてしまう。ISP の外を通るなら必ず守る。", c: [{ id: "rtr-ssh", l: "SSH", ly: "L4", r: "RTR は SSH の「rpki-rtr」サブシステムとしても運べる。" }] },
            ] },
            { id: "rtr-serialq", l: "Serial Query", t: false, ly: "L7", d: "ルーターが、手元のシリアル番号より新しい差分だけを頼む RTR のメッセージ（種類 1）。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "Refresh の間隔（既定 3600 秒）か、Serial Notify を受けたときに送る。" },
            { id: "rtr-reset", l: "Reset Query", t: false, ly: "L7", d: "ルーターがキャッシュサーバーに一覧を全部送るよう頼む RTR のメッセージ（種類 2）。つないだ直後や、記録がずれたときに使う。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "つないだ直後に送る。次からは差分だけを頼む（Serial Query）。" },
            {
              id: "rtr-pfx", l: "Prefix PDU", t: false, ly: "L7", v4: "192.0.2.0/24 最大長 24 AS 64500", v6: "2001:db8:80::/48 最大長 48 AS 64500",
              d: "RTR で VRP を1つずつ運ぶメッセージ。IPv4 Prefix（種類 4）と IPv6 Prefix（種類 6）があり、フラグの1ビットで追加か削除かを表す。",
              s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")],
              r: "ROA の中身（プレフィックス・最大長・AS）がここに入って届く。署名はもう付いていない。",
              c: [{ id: "hdr-rtr4", hdr: "rtr4" }, { id: "hdr-rtr6", hdr: "rtr6" }],
            },
            {
              id: "rtr-eod", l: "End of Data", t: false, ly: "L7", v: "Refresh 3600 秒・Retry 600 秒・Expire 7200 秒",
              d: "一覧を送り終えたことを知らせる RTR のメッセージ（種類 7）。シリアル番号と、次に問い合わせる間隔などを入れる。",
              s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")],
              r: "ここで一覧がそろい、ルーターは手元の経路を判定し直す。",
              c: [
                { id: "rtr-expire", l: "Expire Interval", t: false, ly: "L7", v: "既定 7200 秒", d: "キャッシュサーバーと話せなくなったとき、手元の一覧を使い続けてよい長さ。過ぎたら捨てる。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "キャッシュサーバーが止まっても2時間は守りが続く。過ぎると全部の経路が NotFound になる。" },
              ],
            },
          ],
        },
        {
          id: "rt-rib", l: "ルーティングテーブル", ly: "L3",
          r: "ROV を通った経路の中から選んだ最良経路が入る。利用者のパケットはこの表で行き先が決まる。",
          c: [
            { id: "rt-lpm", l: "ロンゲストマッチ", ly: "L3", r: "192.0.2.0/24 と 192.0.2.0/25 があれば、192.0.2.80 宛ては長い /25 を使う。乗っ取りに AS_PATH の長さは関係なく、細かい経路を出したほうが勝つ。ここが最長一致の怖さ。" },
            { id: "rt-prefix", l: "プレフィックス", ly: "L3", v4: "192.0.2.0/24", v6: "2001:db8:80::/48", r: "経路の宛先のまとまり。ROA もこの単位で作る。", c: [{ id: "rt-docpfx", l: "文書用のプレフィックス", ly: "L3", ip: 6, v: "2001:db8::/32", r: "このシナリオの IPv6 の例はすべてこの範囲。本物のインターネットでは経路として流さない。" }] },
            { id: "rt-plen", l: "プレフィックス長", ly: "L3", v4: "/24 と /25", v6: "/48 と /56", r: "長いほど細かい。ROA の最大長は「どこまで長くしてよいか」を決める。" },
            { id: "rt-nexthop", l: "ネクストホップ", ly: "L3", v4: "198.51.100.2", v6: "2001:db8:ffff:1::2", r: "BGP の NEXT_HOP 属性から決まる、次に渡す上流 ISP のルーター。" },
            { id: "rt-bgproute", l: "BGP の経路", ly: "L3", r: "表の中で B の印が付く経路。ROV の結果も一緒に表示できるルーターが多い。" },
            { id: "rt-longer", l: "longer-prefixes", ly: "L3", v: "show ip route 192.0.2.0 255.255.255.0 longer-prefixes", r: "192.0.2.0/24 の中に、より長い /25 などが入り込んでいないかを確かめるのに使う。" },
            { id: "rt-showroute", l: "show ip route", ly: "L3", r: "経路表を出して、192.0.2.80 宛てがどの経路（/24 か /25 か）に当たっているかを見る。" },
            { id: "rt-cpdp", l: "コントロールプレーンと転送プレーン", ly: "L3", r: "ROV はコントロールプレーンで経路を選ぶときの検査。パケットを転送するたびに調べるわけではない。" },
          ],
        },
        {
          id: "rt-filter", l: "ルートフィルタ", t: false, ly: "L7",
          d: "BGP で受け取る・送る経路を、プレフィックスや AS_PATH の条件で選び、合わないものを捨てる設定。プレフィックスリストなどで書く。",
          s: [RFC(4271, "BGP-4"), MANRS],
          r: "顧客の経路は IRR の登録から作ったリストで絞る。ROV は「起点が正しいか」をどの経路にも自動で確かめる、もう一枚の網。",
          rel: ["jp-irr", "tr-custfilter"],
          c: [
            { id: "rt-pfxlist", l: "プレフィックスリスト", t: false, ly: "L7", v: "例：192.0.2.0/24 le 24 だけ許す", d: "プレフィックスと長さの範囲を並べた一覧。BGP の経路を、許す・捨てるで選ぶのに使う。", s: [MANRS], r: "顧客ごとに、その顧客が持つプレフィックスだけを許すリストを作る。" },
            { id: "rt-bogon", l: "広告されないはずの経路", t: false, ly: "L7", v: "192.0.2.0/24 など文書用・私設", d: "私設アドレスや文書用など、インターネットで広告されるはずのないプレフィックス。受け取ったら捨てる。", s: [MANRS], r: "本物のネットワークでは、例に使っている 192.0.2.0/24 自体がこのリストに入る。" },
          ],
        },
        {
          id: "rt-aspa", l: "ASPA", t: false, ly: "L7",
          d: "Autonomous System Provider Authorization。AS が「自分の上流（プロバイダ）はこの AS」と RPKI に登録し、受け取った経路の AS_PATH の道筋がありうるものかを確かめる仕組み。IETF で策定中。",
          s: [ASPA],
          r: "ROV は起点しか見ないので、「64511 64500」と起点を偽った経路は Valid に見える。ASPA はその道筋の偽りやルートリークを見つける次の手。",
          rel: ["bad-forged", "bad-leak"],
          c: [
            { id: "aspa-obj", l: "ASPA オブジェクト", t: false, ly: "L7", v: "AS 64500 の上流は AS 64505", d: "ある AS が、自分の上流（プロバイダ）の AS 番号の一覧に署名して RPKI に置くもの。", s: [ASPA], r: "持ち主が「上流は 64505 だけ」と登録すれば、64511 の隣に 64500 がいる道はありえないと分かる。" },
            { id: "aspa-state", l: "ASPA の判定", t: false, ly: "L7", v: "Valid / Invalid / Unknown", d: "AS_PATH が、登録された上流の関係で説明できるかを調べた結果。情報が足りなければ Unknown。", s: [ASPA], r: "ROV と同じく、Invalid は最良経路の候補から外すのが勧め。" },
          ],
        },
        {
          id: "rt-manrs", l: "MANRS", t: false, ly: "L7",
          d: "Mutually Agreed Norms for Routing Security。経路の安全のために、ネットワーク事業者がフィルタ・送信元の偽装対策・連絡先の公開・経路情報の公開（IRR・RPKI）の4つの行動に取り組む国際的な取り組み。",
          s: [MANRS],
          r: "この ISP は ROA を作り、顧客の経路を絞り、ROV で Invalid を捨てる。どれも MANRS の行動にあたる。",
          c: [{ id: "rt-urpf", l: "uRPF", ly: "L3", r: "送信元アドレスの偽装を入口で捨てる。MANRS の「送信元の偽装対策」にあたり、ROV（経路の正しさ）とは別の守り。", c: [{ id: "rt-spoof", l: "IPスプーフィング", ly: "L3", r: "送信元を偽ったパケット。経路の乗っ取り（宛先を奪う）とは逆に、送信元を偽る手口。" }] }],
        },
      ],
    },
    {
      id: "rpcache", l: "RPKIキャッシュ", full: "RPKI キャッシュサーバー（リライングパーティ）", zone: "isp", col: 1, row: 1, icon: "server-cog", t: false,
      d: "RPKI のリポジトリから証明書と ROA を集めて署名を確かめ、検証済みの一覧（VRP）を作ってルーターに RTR で渡すサーバー。Routinator などのソフトで動かす。",
      s: [RFC(6480, "RPKI の全体像"), RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版"), ROUTINATOR],
      r: "ISP の中に置き、ルーターに代わって世界中の ROA を集めて確かめる。止まると守りが消えるので、ふつうは2台以上置く。",
      c: [
        {
          id: "rp-rpki", l: "RPKI", t: false, ly: "L7",
          d: "Resource Public Key Infrastructure。IP アドレスと AS 番号を誰が持っているかを、分配の順（IANA → RIR → NIR → 事業者）に沿った証明書で示す PKI。",
          s: [RFC(6480, "RPKI の全体像"), JPNIC],
          r: "この ROA は本当にそのアドレスの持ち主が作ったものか、を署名でたどって確かめられるようにする土台。",
          rel: ["jp-pki"],
          c: [
            { id: "rp-rp", l: "リライングパーティ", t: false, ly: "L7", d: "RPKI の署名付きの情報を取ってきて検証し、その結果を使う側。ISP などが動かす。", s: [RFC(6480, "RPKI の全体像")], r: "このキャッシュサーバーがリライングパーティ。何を信じるか（トラストアンカー）を自分で決める。" },
          ],
        },
        {
          id: "rp-ta", l: "トラストアンカー", ly: "L7",
          r: "5つの RIR（AFRINIC・APNIC・ARIN・LACNIC・RIPE NCC）の証明書を信頼の出発点にする。JPNIC の証明書は APNIC からたどれる。",
          c: [{ id: "rp-rir", l: "RIR と NIR", t: false, ly: "L7", d: "IP アドレスと AS 番号を地域ごとに分配する組織（RIR、アジア太平洋は APNIC）と、国ごとに分配する組織（NIR、日本は JPNIC）。", s: [JPNIC, RFC(6480, "RPKI の全体像")], r: "RPKI の証明書の木は、この分配の順に下っていく。" }, { id: "rp-tal", l: "TAL", t: false, ly: "L7", d: "Trust Anchor Locator。トラストアンカーの証明書を取ってくる場所（URI）と、その公開鍵を書いた小さなファイル。", s: [RFC(8630, "トラストアンカーの所在（TAL）")], r: "キャッシュサーバーのソフトに最初から入っている。ここから証明書の木を下っていく。" }],
        },
        {
          id: "rp-fetch", l: "リポジトリからの収集", t: false, ly: "L7",
          d: "証明書・ROA・マニフェスト・CRL を、各リポジトリの公開点から定期的に取ってくること。RRDP（HTTPS）を使い、だめなら rsync で取る。",
          s: [RFC(8182, "RRDP"), RFC(6480, "RPKI の全体像")],
          r: "数分ごとに世界中のリポジトリを回る。JPNIC のリポジトリから、サイトの持ち主の ROA も届く。",
          c: [
            { id: "rp-rrdp", l: "RRDP", t: false, ly: "L7", v: "HTTPS（TCP 443）", d: "RPKI Repository Delta Protocol。リポジトリの中身とその差分を HTTPS で配るプロトコル。", s: [RFC(8182, "RRDP")], r: "前回からの差分だけを取るので速い。" },
            { id: "rp-rsync", l: "rsync", t: false, ly: "L7", v: "TCP 873", d: "ファイルを差分で写すプロトコル。RPKI のリポジトリはすべて rsync で取れるよう求められている。", s: [RFC(6480, "RPKI の全体像")], r: "RRDP が使えないときの予備の取り方。" },
          ],
        },
        {
          id: "rp-validate", l: "署名の検証", t: false, ly: "L7",
          d: "トラストアンカーから証明書の署名を順にたどり、有効期間・失効・持っている資源の範囲を確かめ、ROA の署名が正しいかを調べること。",
          s: [RFC(6480, "RPKI の全体像"), RFC(3779, "IP アドレスと AS 番号の証明書の拡張")],
          r: "ROA に書かれたプレフィックスが、署名した証明書の持つアドレスの範囲に入っているかも見る。他人のアドレスの ROA は作れない。",
          c: [
            { id: "rp-sig", l: "デジタル署名", ly: "L7", r: "ROA の署名を、ROA に付いた EE 証明書の公開鍵で確かめる。書き換えられた ROA は通らない。" },
            { id: "rp-dcert", l: "デジタル証明書", ly: "L7", r: "RPKI の証明書は「名前」ではなく「アドレスの範囲」と公開鍵を結び付ける。" },
            { id: "rp-x509", l: "X.509", ly: "L7", r: "リソース証明書は X.509 の形に、IP アドレスと AS 番号の拡張を足したもの。" },
            { id: "rp-crl", l: "CRL", ly: "L7", r: "失効した証明書の一覧。ROA を取り消すと、その EE 証明書がここに載る。" },
            { id: "rp-manifest", l: "マニフェスト", t: false, ly: "L7", d: "認証局がリポジトリの公開点に置いた全ファイルの名前とハッシュ値の一覧。署名付きで、消えたり古いままのファイルを見つけられる。", s: [RFC(9286, "RPKI のマニフェスト")], r: "途中で ROA を抜き取られても、マニフェストと合わないので気づける。" },
            { id: "rp-ntp", l: "NTP", ly: "L7", r: "証明書の有効期間を見るので、時計がずれると正しい ROA まで期限切れに見える。" },
          ],
        },
        {
          id: "rp-vrp", l: "VRP", t: false, ly: "L7", v4: "192.0.2.0/24-24 AS 64500", v6: "2001:db8:80::/48-48 AS 64500",
          d: "Validated ROA Payload。検証に通った ROA から取り出した（プレフィックス、最大長、AS 番号）の組。ルーターはこの一覧だけで判定する。",
          s: [RFC(6811, "BGP の起点の検証")],
          r: "世界中で数十万の組になる。ルーターへはこの一覧だけを渡す。",
        },
        {
          id: "rp-rtrsrv", l: "RTRサーバー", t: false, ly: "L7",
          d: "RTR でルーターからの問い合わせに答え、VRP の一覧や差分を送るキャッシュサーバー側の働き。",
          s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")],
          r: "ROA が増えたり消えたりしたら、ルーターに知らせて差分を送る。",
          c: [
            { id: "rp-sw", l: "Routinator", t: false, ly: "L7", d: "NLnet Labs が作る、RPKI のリライングパーティのソフト。ROA を集めて検証し、RTR でルーターに渡す。", s: [ROUTINATOR, JPNIC], r: "JPNIC の案内でも、ROA の取得と経路の確認の手順に使われている。" },
            { id: "rp-redund", l: "キャッシュの冗長化", t: false, ly: "L7", d: "ルーターから2台以上のキャッシュサーバーにつなぎ、1台が止まっても VRP を受け取り続けられるようにすること。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "止まると Expire の後に守りが消えるので、別の場所にもう1台置く。" },
            { id: "rp-serial", l: "シリアル番号", t: false, ly: "L7", v: "例：2026122501", d: "キャッシュサーバーの一覧の版の番号。変わるたびに増え、ルーターはこの番号以降の差分を頼む。セッション ID と組で意味を持つ。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "ルーターは「この番号まで持っている」と伝え、足りない分だけを受け取る。" },
            { id: "rp-session", l: "セッション ID", t: false, ly: "L7", d: "キャッシュサーバーが起動のたびに決める16ビットの番号。シリアル番号はこれと組でだけ比べられる。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "キャッシュサーバーが作り直されたら番号が変わり、ルーターは一覧を全部取り直す。" },
            { id: "rp-notify", l: "Serial Notify", t: false, ly: "L7", d: "一覧が新しくなったことをキャッシュサーバーからルーターへ知らせる RTR のメッセージ（種類 0）。頼まれずに送る唯一のメッセージ。", s: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")], r: "ROA が変わると、Refresh の1時間を待たずにルーターが取りに来る。" },
          ],
        },
      ],
    },
    /* ---------------- 東京の IX と上流 ISP ---------------- */
    {
      id: "transit", l: "上流ISPルーター", full: "上流 ISP のルーター（AS 64505、東京の IX）", zone: "ix", col: 0, row: 1, icon: "router", t: false,
      d: "ほかの ISP にインターネット全体への経路を売る（トランジット）ISP のルーター。IX などで多くの AS とつながる。",
      s: [RFC(4271, "BGP-4")],
      r: "那覇の ISP にとっての上流。サイトの持ち主の経路も、海外の AS の誤った経路も、ここを通って那覇へ届く。",
      c: [
        {
          id: "tr-ix", l: "IX", t: false, ly: "L2", v: "例：大手町の IX",
          d: "Internet Exchange。多くの ISP やコンテンツ事業者が1か所に集まり、互いのルーターをつないで経路と通信を交換する施設。",
          s: [{ label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" }],
          r: "上流 ISP はここで国内外の AS とつながる。つながる相手が多いほど、間違った経路が入る口も多い。",
          c: [
            { id: "tr-transit", l: "トランジット", t: false, ly: "L7", d: "上流の ISP が、顧客の AS にインターネット全体への経路を渡し、顧客の経路を世界へ広める契約。", s: [RFC(7908, "ルートリークの定義")], r: "那覇の ISP は AS 64505 からトランジットを買い、全部の経路をもらう。" },
            { id: "tr-peer", l: "ピアリング", t: false, ly: "L7", d: "AS どうしが、お互いと自分の顧客の経路だけを交換する、ふつうは無償の接続。", s: [RFC(7908, "ルートリークの定義")], r: "海外の AS とはピアリングでつながる。ピアから届いた経路は、本当はその AS と顧客のものだけのはず。" },
          ],
        },
        { id: "tr-rs", l: "ルートサーバー（IX）", t: false, ly: "L7", d: "IX で、多くの参加者と BGP を張り、受け取った経路をまとめて配るサーバー。参加者は1本の接続で多くの AS と経路を交換できる。", s: [RFC(7908, "ルートリークの定義"), MANRS], r: "MANRS には IX 向けの行動もあり、ルートサーバーで Invalid を落とす IX もある。" },
        { id: "tr-prepend", l: "AS_PATH への追加", t: false, ly: "L7", v: "64500 → 64505 64500", d: "eBGP で隣の AS へ経路を送るとき、AS_PATH の左に自分の AS 番号を足すこと。", s: [RFC(4271, "BGP-4")], r: "那覇には「64505 64500」と「64505 64511」が届く。右端の起点は変わらない。" },
        { id: "tr-nexthop", l: "NEXT_HOP の書き換え", t: false, ly: "L7", d: "eBGP で隣の AS へ経路を送るとき、NEXT_HOP 属性を自分のアドレスに変えること。", s: [RFC(4271, "BGP-4")], r: "那覇の ISP から見ると、どの経路もネクストホップは上流のルーター 198.51.100.2 になる。" },
        { id: "tr-norov", l: "ROV をしない AS", t: false, ly: "L7", d: "受け取った経路の起点を RPKI で確かめずに、そのまま選んで広める AS。", s: [RFC(6811, "BGP の起点の検証"), MANRS], r: "この例の上流は ROV をしていないので、Invalid の経路も那覇へ流す。守りは受け取る側の ROV にかかる。" },
        { id: "tr-custfilter", l: "受け取る経路のフィルタ", t: false, ly: "L7", d: "顧客やピアから受け取る経路を、IRR の登録などから作ったリストで絞ること。MANRS の「フィルタ」の行動。", s: [MANRS], r: "ピアの AS 64511 が 192.0.2.0/25 を出しても、リストになければ上流で止められたはず。" },
      ],
    },
    /* ---------------- サイトの持ち主（東京） ---------------- */
    {
      id: "origin", l: "サイトのルーター", full: "サイトの持ち主の境界ルーター（AS 64500）", zone: "site", col: 0, row: 1, icon: "router", t: false,
      d: "自分のプレフィックスを BGP で上流へ広告する、サイトの持ち主の AS の境界ルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "192.0.2.0/24 と 2001:db8:80::/48 の本当の起点。ROA を作るのも、この AS の持ち主の仕事。",
      c: [
        { id: "or-asn", l: "持ち主のAS番号", t: false, ly: "L7", v: "64500", d: "サイトの持ち主が JPNIC から分配を受けた AS 番号。ROA の asID 欄に書く値。", s: [JPNIC, RFC(5398, "説明用の AS 番号")], r: "この番号が AS_PATH の右端にあれば正しい起点。" },
        {
          id: "or-adv", l: "経路の広告", t: false, ly: "L7", v4: "192.0.2.0/24", v6: "2001:db8:80::/48",
          d: "自分のプレフィックスを BGP の UPDATE で隣の AS に知らせること。届いた AS が経路表に入れると、そこから通信が来るようになる。",
          s: [RFC(4271, "BGP-4")],
          r: "/24 と /48 のまとまりだけを広告する。細かく分けて出さないので、ROA の最大長も同じ長さでよい。",
          c: [{ id: "or-agg", l: "経路集約", ly: "L7", r: "中の細かいサブネットはまとめて /24 として出す。出していない長さを ROA で許さないのが RFC 9319 の勧め。" }],
        },
        { id: "or-holder", l: "アドレスの分配", t: false, ly: "L7", v: "192.0.2.0/24・2001:db8:80::/48・AS 64500", d: "IP アドレスと AS 番号を、RIR や NIR から組織が受け取ること。RPKI の証明書はこの分配の記録に基づいて出る。", s: [JPNIC], r: "持ち主は JPNIC から分配を受けているので、JPNIC の RPKI システムで ROA を作れる。" },
        { id: "or-cert", l: "資源申請者の電子証明書", t: false, ly: "L7", d: "JPNIC の Web の申請システムや RPKI システムを使う担当者が、ブラウザに入れるクライアント証明書。", s: [JPNIC, JPROA], r: "これがないと ROA Web に入れない。BGP の運用担当者が持つと運用しやすい。" },
        { id: "or-moas", l: "複数の AS からの広告", t: false, ly: "L7", d: "同じプレフィックスを、自分の AS 以外（クラウド事業者や DDoS 対策の事業者など）からも広告すること。AS ごとに ROA が要る。", s: [JPROA], r: "ROA を足し忘れると、その事業者からの広告が Invalid になって届かなくなる。" },
        { id: "or-irr", l: "routeオブジェクト", t: false, ly: "L7", v: "route: 192.0.2.0/24 origin: AS64500", d: "IRR に登録する「このプレフィックスはこの AS が広告する」という情報。上流 ISP がフィルタを作るのに使う。", s: [JPIRR], r: "ROA と同じ中身を JPIRR にも登録しておく。IRR はフィルタ作り、ROA は署名付きの起点の確かめに使われる。", rel: ["jp-irr"] },
        { id: "or-monitor", l: "経路の監視", t: false, ly: "L7", d: "自分のプレフィックスが、知らない AS から広告されていないかを外の観測点の情報で見張ること。JPIRR の「経路奉行」などの通知もある。", s: [JPIRR], r: "海外の AS が /25 を出したことに、持ち主自身が早く気づくための見張り。" },
      ],
    },
    {
      id: "web", l: "Webサーバー", full: "Web サーバー（www.example.jp）", zone: "site", col: 1, row: 1, icon: "world-www", t: false,
      d: "利用者が開く Web サイトを動かすサーバー。HTTPS で応答する。",
      s: [RFC(4271, "BGP-4")],
      r: "利用者が本当に行きたい先。経路が乗っ取られると、ここへのパケットが別の AS へ吸い込まれる。",
      c: [
        { id: "web-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.0.2.80", v6: "2001:db8:80::80", r: "192.0.2.0/24 の中のアドレス。192.0.2.0/25 の範囲にも入るので、/25 を出されると狙われる。" },
        { id: "web-cert", l: "サーバ証明書", ly: "TLS", r: "www.example.jp の正しい証明書を持つ。経路を乗っ取っても、偽のサーバーはこの証明書の秘密鍵を持てない。" },
        { id: "web-dc", l: "データセンター", ly: "L2", r: "サイトの持ち主のサーバーとルーターを置く東京の施設。ここが 192.0.2.0/24 の本当の行き先。" },
        { id: "web-tls", l: "TLS", ly: "TLS", r: "暗号化と相手の確認をする。経路の乗っ取りで中身を読まれるのを防ぐが、通信が届かなくなるのは防げない。" },
      ],
    },
    /* ---------------- JPNIC の RPKI システム（東京） ---------------- */
    {
      id: "jpnic", l: "JPNICのRPKI", full: "JPNIC の RPKI システム（リポジトリ）", zone: "jp", col: 0, row: 1, icon: "shield-check", t: false,
      d: "JPNIC が運用する、日本で分配した IP アドレスと AS 番号のリソース証明書を発行し、ROA を作って公開するシステム。APNIC の RPKI システムと連携する。",
      s: [JPNIC],
      r: "サイトの持ち主はここで ROA を作る。作った ROA は署名されてリポジトリに置かれ、世界中のキャッシュサーバーが取りに来る。",
      c: [
        {
          id: "jp-pki", l: "PKI", ly: "L7",
          r: "RPKI は、アドレスの分配の順（IANA → APNIC → JPNIC → 持ち主）に沿って証明書を出す PKI。",
          c: [
            { id: "jp-ca", l: "認証局", ly: "L7", r: "JPNIC が認証局として、持ち主のリソース証明書に署名する。" },
            { id: "jp-anchor", l: "APNIC との連携", t: false, ly: "L7", d: "JPNIC のリソース証明書は、APNIC の RPKI システムと連携して、IP アドレスと AS 番号の分配に基づいて発行される。", s: [JPNIC], r: "キャッシュサーバーは APNIC のトラストアンカーから JPNIC を通って ROA までたどる。" },
          ],
        },
        {
          id: "jp-rescert", l: "リソース証明書", t: false, ly: "L7",
          d: "X.509 の証明書に、持っている IP アドレスと AS 番号の範囲を書き足したもの。公開鍵とアドレスの持ち主の結び付きを示す。",
          s: [RFC(6480, "RPKI の全体像"), RFC(3779, "IP アドレスと AS 番号の証明書の拡張")],
          r: "持ち主には 192.0.2.0/24 と 2001:db8:80::/48 の証明書が出る。この範囲の外の ROA は作れない。",
          c: [{ id: "jp-ext", l: "アドレスと AS 番号の拡張", t: false, ly: "L7", d: "X.509 の証明書に、持っている IP アドレスの範囲と AS 番号の範囲を書き込むための拡張。", s: [RFC(3779, "IP アドレスと AS 番号の証明書の拡張")], r: "ROA のプレフィックスが、ここに書かれた範囲に入っているかを検証のときに比べる。" }],
        },
        {
          id: "jp-roa", l: "ROA", t: false, ly: "L7",
          d: "Route Origin Authorization。「このプレフィックスを、この AS が、この最大長まで広告してよい」とアドレスの持ち主が署名した情報。",
          s: [RFC(6482, "ROA の形（RFC 9582 で置き換え）"), RFC(9582, "ROA の形"), JPROA],
          r: "持ち主が作り、那覇のルーターが判定に使う。経路が正しいかを決める元の情報。",
          c: [
            { id: "roa-asid", l: "AS番号の欄", t: false, ly: "L7", v: "64500", d: "ROA の asID。そのプレフィックスを広告してよい AS 番号。1つの ROA に1つだけ書く。", s: [RFC(9582, "ROA の形"), JPROA], r: "複数の AS から広告するなら、AS ごとに ROA を作る。" },
            { id: "roa-prefix", l: "プレフィックスの欄", t: false, ly: "L7", v4: "192.0.2.0/24", v6: "2001:db8:80::/48", d: "ROA の ipAddrBlocks。広告を許すプレフィックス。IPv4 と IPv6 を書ける。", s: [RFC(9582, "ROA の形")], r: "リソース証明書の範囲の中だけ書ける。" },
            { id: "roa-maxlen", l: "最大長", t: false, ly: "L7", v4: "24", v6: "48", d: "ROA の maxLength。どこまで長い（細かい）プレフィックスの広告を許すか。書かなければプレフィックス長と同じ。", s: [RFC(9582, "ROA の形"), RFC(9319, "RPKI の maxLength の使い方")], r: "実際に広告する長さだけにする。広く取ると、起点を偽ったサブプレフィックスの乗っ取りが Valid になる。", c: [{ id: "roa-minimal", l: "最小の ROA", t: false, ly: "L7", d: "BGP で実際に広告しているプレフィックスだけを許す ROA。maxLength はふつう使わない。", s: [RFC(9319, "RPKI の maxLength の使い方")], r: "/24 だけ出すなら最大長 24。出していない /25 を誰にも許さない。" }] },
            { id: "roa-as0", l: "AS0 の ROA", t: false, ly: "L7", v: "AS 0", d: "AS 番号を 0 にした ROA。どの AS も起点になれないので、そのプレフィックスの広告はすべて Invalid になる。", s: [JPROA], r: "使っていないアドレスを、勝手に広告されないよう守るときに作る。" },
            { id: "roa-ee", l: "EE 証明書", t: false, ly: "L7", d: "ROA 1つの署名だけに使う、使い捨ての証明書。ROA と一緒に置かれ、失効させると ROA も無効になる。", s: [RFC(6480, "RPKI の全体像")], r: "ROA を取り消すときは、この証明書を CRL に載せる。" },
          ],
        },
        { id: "jp-roaweb", l: "ROA Web", t: false, ly: "L7", d: "JPNIC の RPKI システムの Web 画面。ブラウザに資源申請者の電子証明書を入れてログインし、ASN と最大長を入れて ROA を作る。", s: [JPNIC, JPROA], r: "持ち主の担当者がここで ROA を作り、状態が「発行済」になるのを確かめる。" },
        { id: "jp-validator", l: "RPKI Validator", t: false, ly: "L7", d: "プレフィックスと AS 番号の組が、公開されている ROA から見て VALID・INVALID・NOT FOUND のどれかを調べる Web の画面。", s: [JPROA], r: "ROA を作ったあと、自分の経路が VALID になるかをここで確かめる。" },
        { id: "jp-sandbox", l: "RPKI 模擬環境", t: false, ly: "L7", d: "JPNIC が用意する、APNIC のテストベッドと連携した技術検証用の RPKI の環境。本番に影響を与えずに ROA を作って試せる。", s: [JPNIC], r: "最大長や AS 番号を間違えたときの影響を、本番の前に試せる。" },
        { id: "jp-revoke", l: "ROA の取り消し", t: false, ly: "L7", d: "ROA を消すこと。その ROA の EE 証明書を失効させ、リポジトリから取り除く。", s: [RFC(6480, "RPKI の全体像")], r: "上流や事業者を変えたら、古い AS の ROA を取り消す。残すと他人にも使われうる。" },
        { id: "jp-repo", l: "リポジトリ", t: false, ly: "L7", v: "仮に 198.51.100.200", d: "RPKI の証明書・ROA・マニフェスト・CRL を置き、キャッシュサーバーに取らせる公開の置き場。", s: [RFC(6480, "RPKI の全体像")], r: "作った ROA はここに置かれ、RRDP と rsync で世界中から取りに来られる。" },
        {
          id: "jp-irr", l: "IRR", t: false, ly: "L7",
          d: "Internet Routing Registry。経路の情報や、ネットワークの運用者・相互接続の方針を登録して公開するデータベース。JPNIC は JPIRR を運用する。",
          s: [JPIRR],
          r: "上流 ISP はここからフィルタを作る。登録に署名の裏付けはないので、ROA の検証とは強さが違う。",
          rel: ["or-irr", "rt-filter"],
        },
      ],
    },
    /* ---------------- 海外の AS（仮の例） ---------------- */
    {
      id: "bad", l: "海外のASのルーター", full: "海外の AS のルーター（AS 64511、仮の例）", zone: "abroad", col: 0, row: 1, icon: "router", t: false,
      d: "このシナリオで、自分のものでないプレフィックスを間違って広告してしまう AS の境界ルーター。設定ミスでも故意でも、BGP では同じように広まる。",
      s: [JPMIS],
      r: "192.0.2.0/25（2001:db8:80::/56）を広告し、上流 ISP を通って那覇に届く。",
      c: [
        {
          id: "bad-hijack", l: "経路ハイジャック", t: false, ly: "L7",
          d: "他人のプレフィックスを自分の AS から広告し、その宛ての通信を自分へ引き込むこと。打ち間違いなどの設定ミスでも起きる。",
          s: [JPMIS, RFC(6811, "BGP の起点の検証")],
          r: "ROA があれば、起点の違う広告は Invalid になり、ROV をする AS では広まらない。",
          c: [
            { id: "bad-same", l: "同じプレフィックスの広告", t: false, ly: "L7", v: "192.0.2.0/24 起点 AS 64511", d: "持ち主と同じ長さのプレフィックスを別の AS が広告すること。BGP の最良経路選択の結果しだいで、一部の AS が誤った経路を選ぶ。", s: [JPMIS], r: "AS_PATH の短い近くの AS ほど、こちらを選んでしまう。" },
            { id: "bad-more", l: "より長いプレフィックスの広告", t: false, ly: "L7", v4: "192.0.2.0/25", v6: "2001:db8:80::/56", d: "持ち主のプレフィックスの中の、より細かいプレフィックスを広告すること。ロンゲストマッチで、受け取ったすべての AS で勝つ。", s: [YT, MEW], r: "いちばん怖い形。2008年の例も2018年の例も、この形だった。" },
            { id: "bad-forged", l: "起点の偽装", t: false, ly: "L7", v: "AS_PATH 64511 64500", d: "AS_PATH の右端に本当の持ち主の AS 番号を書き、起点を偽って広告すること。起点だけを見る ROV では Valid に見える。", s: [RFC(9319, "RPKI の maxLength の使い方")], r: "最大長を必要な長さに絞った ROA なら、偽装しても /25 は Invalid になる。道筋の偽りは ASPA で見つける。" },
          ],
        },
        { id: "bad-typo", l: "設定ミス", t: false, ly: "L7", v: "例：192.0.2.0 を自分のものと打ち間違える", d: "プレフィックスや AS 番号の打ち間違い、フィルタの書き忘れなどで、意図しない経路を広告してしまうこと。誤った経路の多くはこれが原因。", s: [JPMIS], r: "このシナリオの海外の AS は悪意ではなく、打ち間違いで /25 を出した。それでも引き込まれる通信は同じ。" },
        { id: "bad-leak", l: "ルートリーク", t: false, ly: "L7", d: "受け取った経路を、広めてはいけない相手へ広めてしまうこと。例：ある上流から受けた経路を別の上流やピアへ流す。", s: [RFC(7908, "ルートリークの定義")], r: "起点は正しいまま道筋だけがおかしいので、ROV では見つけられない。ASPA が狙う問題。" },
        {
          id: "bad-fake", l: "偽のサーバー", t: false, ly: "L7", v: "192.0.2.80 を名乗る",
          d: "乗っ取った経路の先で、本物のアドレスを名乗って応答するサーバー。2018年の例では、偽の DNS サーバーが特定の名前だけに偽の答えを返した。",
          s: [MEW],
          r: "引き込んだ通信に応答して利用者をだます。正しい証明書は持てないので、ブラウザの警告で見破れる。",
          c: [
            { id: "bad-mitm", l: "中間者攻撃", ly: "L7", r: "引き込んだ通信を読んでから本物へ流せば、利用者は気づきにくい。" },
            { id: "bad-dnspois", l: "DNSキャッシュポイズニング", ly: "L7", r: "2018年の例では、権威 DNS サーバーのアドレスを乗っ取り、リゾルバーに偽の答えを覚えさせた。結果は同じく偽サイトへの誘導。" },
            { id: "bad-authdns", l: "権威DNSサーバ", ly: "L7", r: "2018年の例では、Amazon の権威 DNS サービスのアドレスが乗っ取られた。経路を奪えば名前の答えまで偽れる。" },
            { id: "bad-selfsigned", l: "自己署名証明書", ly: "TLS", r: "2018年の偽サイトは、正しい名前の自己署名証明書を出した。信頼できる認証局がないので、ブラウザは警告を出す。" },
            { id: "bad-phish", l: "フィッシング", ly: "L7", r: "偽サイトでログイン情報を入力させて盗む。経路の乗っ取りはその入口にも使われる。" },
          ],
        },
        { id: "bad-ris", l: "外の観測点", t: false, ly: "L7", d: "世界各地の AS から BGP の経路を集めて公開する仕組み（RIPE NCC の RIS など）。いつどの AS がどの経路を出したかを後から調べられる。", s: [YT], r: "2008年の例も、RIS の記録で何分にどこから広まったかが分かった。" },
        { id: "bad-blackhole", l: "ブラックホール", ly: "L3", r: "引き込んだ通信を黙って捨てると、利用者からはサイトが止まったように見える。2008年の例はこれ。" },
        {
          id: "bad-2008", l: "2008年の動画サイトの例", t: false, ly: "L7", v: "208.65.153.0/24（本物は 208.65.152.0/22）",
          d: "2008年2月24日、パキスタン・テレコム（AS17557）が YouTube の /22 の中の /24 を広告し、上流の PCCW（AS3491）が広めた。世界中から YouTube へ行けなくなり、約2時間続いた。",
          s: [YT],
          r: "より長いプレフィックスがロンゲストマッチで勝つと、世界中で一斉に引き込まれる例。",
        },
        {
          id: "bad-2018", l: "2018年の暗号資産の例", t: false, ly: "L7", v: "Amazon Route 53 の /23 の中の /24",
          d: "2018年4月24日、eNet（AS10297）から Amazon（AS16509）の DNS サービスの /24 が約2時間広告された。偽の DNS サーバーが暗号資産のウォレットのサイト名だけに偽のアドレスを返し、警告を無視して進んだ利用者の資産が盗まれた。",
          s: [MEW],
          r: "経路の乗っ取りが DNS の偽装と偽サイトにつながる例。証明書の警告が最後の守りだった。",
        },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "isprt"], ["isprt", "rpcache"], ["isprt", "transit"], ["transit", "origin"], ["origin", "web"],
    ["transit", "bad"], ["transit", "jpnic"], ["origin", "jpnic"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "東京のサイトの持ち主（AS 64500）の担当者が、資源申請者の電子証明書を入れたブラウザで JPNIC の RPKI システム（ROA Web）にログインする。持ち主にはリソース証明書が出ている。", path: ["origin", "jpnic"], on: ["or-asn", "or-holder", "or-cert", "jp-roaweb", "jp-rescert", "jp-ext", "jp-pki", "jp-ca", "jp-anchor"] },
    { ip: 4, t: "ROA を作る。AS 番号 64500、プレフィックス 192.0.2.0/24、最大長 24。広告しているのは /24 だけなので、最大長も同じにする（RFC 9319）。", path: ["jpnic"], on: ["jp-roa", "roa-asid", "roa-prefix", "roa-maxlen", "roa-minimal", "or-adv", "or-agg"] },
    { ip: 6, t: "IPv6 の ROA も作る。AS 番号 64500、プレフィックス 2001:db8:80::/48、最大長 48。IPv4 と IPv6 は別々に守る。", path: ["jpnic"], on: ["jp-roa", "roa-asid", "roa-prefix", "roa-maxlen", "or-adv"] },
    { t: "ROA は使い捨ての EE 証明書で署名され、JPNIC のリポジトリに置かれる。マニフェストと CRL も新しくなる。同じ中身を JPIRR の route オブジェクトにも登録しておく。", path: ["jpnic"], on: ["roa-ee", "jp-repo", "rp-manifest", "rp-crl", "jp-irr", "or-irr"] },
    { t: "那覇の ISP のキャッシュサーバーが、TAL を出発点に世界中のリポジトリを回る。JPNIC のリポジトリからは RRDP（HTTPS）で差分を取る。", path: ["rpcache", "isprt", "transit", "jpnic"], pk: [
      { seg: ["rpcache", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:35", sip: ["203.0.113.30", "2001:db8:a::30"], dip: ["198.51.100.200", "2001:db8:200::200"], ttl: "64", sport: "50100", dport: "443", "取り方": "RRDP（HTTPS）" },
      { seg: ["isprt", "transit"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: ["203.0.113.30", "2001:db8:a::30"], dip: ["198.51.100.200", "2001:db8:200::200"], ttl: "63", sport: "50100", dport: "443", "取り方": "RRDP（HTTPS）", note: "ISP のルーターを越えて MAC が付け替わり、TTL が1減る。" },
      { seg: ["transit", "jpnic"], dmac: "00:00:5E:00:53:90", smac: "00:00:5E:00:53:23", sip: ["203.0.113.30", "2001:db8:a::30"], dip: ["198.51.100.200", "2001:db8:200::200"], ttl: "62", sport: "50100", dport: "443", "取り方": "RRDP（HTTPS）", note: "上流 ISP のルーターでもう一度 MAC が付け替わる。中身は暗号化されたまま。" },
    ], on: ["rp-rpki", "rp-rp", "rp-ta", "rp-tal", "rp-fetch", "rp-rrdp", "rp-rsync"] },
    { t: "トラストアンカー（APNIC）から JPNIC、持ち主のリソース証明書、ROA の順に署名をたどる。有効期間・失効・アドレスの範囲が合えば、VRP「192.0.2.0/24-24 AS 64500」ができる。", path: ["rpcache"], on: ["rp-validate", "rp-rir", "rp-dcert", "rp-sig", "rp-x509", "rp-crl", "rp-ntp", "rp-vrp"] },
    { t: "ISP のルーターがキャッシュサーバーの TCP 323 番に RTR でつなぎ、Reset Query で一覧を全部頼む。", path: ["isprt", "rpcache"], on: ["rt-rtr", "rtr-port", "rtr-secure", "rtr-reset", "rp-rtrsrv", "rp-session", "rp-sw"] },
    { ip: 4, t: "キャッシュサーバーが VRP を IPv4 Prefix PDU で1つずつ送り、End of Data で締める。ルーターは数十万の組を手元に持つ。", path: ["rpcache", "isprt"], pk: [
      { seg: ["rpcache", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:35", sip: "203.0.113.30", dip: "203.0.113.1", ttl: "64", sport: "323", dport: "50200", "PDU": "Cache Response（種類 3）", note: "これから一覧を送るという合図。" },
      { seg: ["rpcache", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:35", sip: "203.0.113.30", dip: "203.0.113.1", ttl: "64", sport: "323", dport: "50200", "PDU": "IPv4 Prefix（種類 4）", "フラグ": "1（追加）", "プレフィックス": "192.0.2.0/24", "最大長": "24", "AS": "64500", note: "ROA の中身だけが運ばれる。署名はキャッシュサーバーで確かめ済み。" },
      { seg: ["rpcache", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:35", sip: "203.0.113.30", dip: "203.0.113.1", ttl: "64", sport: "323", dport: "50200", "PDU": "End of Data（種類 7）", "シリアル番号": "2026122501", "Expire": "7200 秒", note: "送り終わり。ルーターは版の番号と、話せなくなったときに一覧を使い続けてよい長さを覚える。" },
    ], on: ["rtr-pfx", "rtr-eod", "rtr-expire", "rp-serial", "rp-vrp"] },
    { ip: 6, t: "IPv6 の VRP は IPv6 Prefix PDU で届く。中身の形は IPv4 と同じで、プレフィックスの欄が 128 ビットになる。", path: ["rpcache", "isprt"], pk: [
      { seg: ["rpcache", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:35", sip: "2001:db8:a::30", dip: "2001:db8:a::1", ttl: "64", sport: "323", dport: "50200", "PDU": "IPv6 Prefix（種類 6）", "フラグ": "1（追加）", "プレフィックス": "2001:db8:80::/48", "最大長": "48", "AS": "64500", note: "RTR は IPv6 で運んでも IPv4 で運んでもよい。中身の VRP の種類とは関係ない。" },
      { seg: ["rpcache", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:35", sip: "2001:db8:a::30", dip: "2001:db8:a::1", ttl: "64", sport: "323", dport: "50200", "PDU": "End of Data（種類 7）", "シリアル番号": "2026122501", "Expire": "7200 秒" },
    ], on: ["rtr-pfx", "rtr-eod", "rtr-expire", "rp-serial", "rp-vrp"] },
    { ip: 4, t: "サイトの持ち主のルーターが 192.0.2.0/24 を eBGP の UPDATE で上流へ広告する。上流は AS_PATH に 64505 を足し、NEXT_HOP を自分にして那覇へ送る。", path: ["origin", "transit", "isprt"], pk: [
      { seg: ["origin", "transit"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "198.51.100.6", dip: "198.51.100.5", ttl: "1", sport: "179", dport: "51000", "NLRI": "192.0.2.0/24", "AS_PATH": "64500", "NEXT_HOP": "198.51.100.6", note: "eBGP は直接つながった相手とだけ話すので、TTL は 1 で送る。" },
      { seg: ["transit", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:20", sip: "198.51.100.2", dip: "198.51.100.1", ttl: "1", sport: "179", dport: "52000", "NLRI": "192.0.2.0/24", "AS_PATH": "64505 64500", "NEXT_HOP": "198.51.100.2", note: "上流は UPDATE を作り直す。AS_PATH の左に自分の 64505 を足し、NEXT_HOP を自分のアドレスに変える。起点（右端）は 64500 のまま。" },
    ], on: ["or-adv", "rt-ebgp", "rt-update", "rt-nlri", "rt-aspath", "tr-prepend", "tr-nexthop"] },
    { ip: 6, t: "IPv6 の 2001:db8:80::/48 も同じように広告する。IPv6 の経路と NEXT_HOP は MP_REACH_NLRI 属性に入る。", path: ["origin", "transit", "isprt"], pk: [
      { seg: ["origin", "transit"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "2001:db8:ffff:2::2", dip: "2001:db8:ffff:2::1", ttl: "1", sport: "179", dport: "51000", "NLRI（MP_REACH_NLRI）": "2001:db8:80::/48", "AS_PATH": "64500", "NEXT_HOP": "2001:db8:ffff:2::2" },
      { seg: ["transit", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:20", sip: "2001:db8:ffff:1::2", dip: "2001:db8:ffff:1::1", ttl: "1", sport: "179", dport: "52000", "NLRI（MP_REACH_NLRI）": "2001:db8:80::/48", "AS_PATH": "64505 64500", "NEXT_HOP": "2001:db8:ffff:1::2", note: "IPv4 と同じく、AS_PATH に 64505 が足され、NEXT_HOP が上流のアドレスになる。" },
    ], on: ["or-adv", "rt-ebgp", "rt-update", "rt-nlri", "rt-aspath", "tr-prepend", "tr-nexthop"] },
    { t: "那覇の ISP のルーターが起点を検証する。起点 AS 64500・長さ /24（/48）は VRP に一致するので Valid。最良経路に選んで経路表に入れる。", path: ["isprt"], on: ["rt-rov", "rt-origin", "rt-adjrib", "rov-covered", "rov-matched", "rov-valid", "rt-best", "rt-rib", "rt-bgproute", "rov-comm", "rov-ibgp"] },
    { ip: 4, t: "利用者が https://www.example.jp/ を開く。192.0.2.80 宛てのパケットは経路表の 192.0.2.0/24 に従い、上流 ISP を通って AS 64500 の Web サーバーに届く。", path: ["pc", "isprt", "transit", "origin", "web"], pk: [
      { seg: ["pc", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:0A", sip: "203.0.113.10", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["isprt", "transit"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.10", dip: "192.0.2.80", ttl: "63", sport: "50000", dport: "443", "使った経路": "192.0.2.0/24（Valid）", note: "ISP のルーターが経路表で次の行き先を決める。MAC が付け替わり、TTL が1減る。" },
      { seg: ["transit", "origin"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.10", dip: "192.0.2.80", ttl: "62", sport: "50000", dport: "443" },
      { seg: ["origin", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:31", sip: "203.0.113.10", dip: "192.0.2.80", ttl: "61", sport: "50000", dport: "443", note: "ルーターを越えるたびに MAC と TTL だけが変わる。IP アドレスとポートは端から端まで同じ。" },
    ], on: ["pc-addr", "pc-gw", "pc-ttl", "rt-lpm", "rt-nexthop", "web-addr"] },
    { ip: 6, t: "IPv6 でも同じ。2001:db8:80::80 宛ては 2001:db8:80::/48 の経路で AS 64500 の Web サーバーへ。", path: ["pc", "isprt", "transit", "origin", "web"], on: ["pc-addr", "pc-ds", "pc-ttl", "rt-lpm", "rt-nexthop", "web-addr"] },
    { t: "Web サーバーが www.example.jp の正しい証明書で TLS を結び、ページを返す。ここまでがふだんの姿。", path: ["web", "origin", "transit", "isprt", "pc"], on: ["web-cert", "web-tls", "web-dc", "pc-cert", "pc-https"] },
    { ip: 4, t: "海外の AS（AS 64511）が設定を打ち間違え、192.0.2.0/25 を広告してしまう。ピアリングでつながる上流 ISP は ROV をしておらず、そのまま那覇へ流す。", path: ["bad", "transit", "isprt"], pk: [
      { seg: ["bad", "transit"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:66", sip: "198.51.100.10", dip: "198.51.100.9", ttl: "1", sport: "179", dport: "53000", "NLRI": "192.0.2.0/25", "AS_PATH": "64511", "NEXT_HOP": "198.51.100.10", note: "持ち主の /24 より長い /25。起点は持ち主ではない 64511。" },
      { seg: ["transit", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:20", sip: "198.51.100.2", dip: "198.51.100.1", ttl: "1", sport: "179", dport: "52000", "NLRI": "192.0.2.0/25", "AS_PATH": "64505 64511", "NEXT_HOP": "198.51.100.2", note: "上流は検証せず、正しい経路と同じように 64505 を足して流す。那覇から見ると、正しい経路と同じ相手から届く。" },
    ], on: ["bad-hijack", "bad-more", "bad-typo", "tr-ix", "tr-peer", "tr-transit", "tr-norov", "tr-custfilter"] },
    { ip: 6, t: "IPv6 でも 2001:db8:80::/56 が広告される。持ち主の /48 より長いプレフィックス。", path: ["bad", "transit", "isprt"], pk: [
      { seg: ["bad", "transit"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:66", sip: "2001:db8:ffff:3::2", dip: "2001:db8:ffff:3::1", ttl: "1", sport: "179", dport: "53000", "NLRI（MP_REACH_NLRI）": "2001:db8:80::/56", "AS_PATH": "64511", "NEXT_HOP": "2001:db8:ffff:3::2" },
      { seg: ["transit", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:20", sip: "2001:db8:ffff:1::2", dip: "2001:db8:ffff:1::1", ttl: "1", sport: "179", dport: "52000", "NLRI（MP_REACH_NLRI）": "2001:db8:80::/56", "AS_PATH": "64505 64511", "NEXT_HOP": "2001:db8:ffff:1::2", note: "上流は検証せずに流す。" },
    ], on: ["bad-hijack", "bad-more", "tr-norov"] },
    { t: "もし ROV がなければ、/25 は /24 より長いのでロンゲストマッチで勝ち、192.0.2.80 宛ては海外の AS へ吸い込まれる。AS_PATH が長くても関係ない。2008年の動画サイトの例も、2018年の暗号資産の例もこの形。", path: ["isprt"], on: ["rt-lpm", "rt-plen", "rt-prefix", "rt-longer", "bad-2008", "bad-2018", "bad-blackhole", "bad-authdns"] },
    { t: "実際には ROV が判定する。/25 は 192.0.2.0/24 の VRP に包含されるが、長さ 25 が最大長 24 を超え、起点 64511 も 64500 と違うので一致しない。Invalid として捨て、経路表に入れない。", path: ["isprt"], on: ["rt-rov", "rov-covered", "rov-matched", "rov-invalid", "rov-policy", "rov-lpref", "rt-best"] },
    { t: "海外の AS が同じ 192.0.2.0/24 を起点 64511 で出しても、起点が VRP と違うので Invalid。最良経路の比較にも入らない。", path: ["bad", "transit", "isprt"], on: ["bad-same", "rov-invalid", "rt-best", "rt-origin"] },
    { t: "利用者のパケットは、残った正しい 192.0.2.0/24（2001:db8:80::/48）の経路で AS 64500 の Web サーバーへ。traceroute でも東京の上流 → AS 64500 の道が見える。", path: ["pc", "isprt", "transit", "origin", "web"], on: ["rt-rib", "rt-lpm", "rt-showroute", "pc-traceroute", "web-addr", "pc-cert"] },
    { t: "ROV の限界。起点を偽って AS_PATH「64511 64500」で /24 を出されると、起点の検証は Valid になる。ただし道が1つ長いので選ばれにくい。道筋の偽りやルートリークを見つけるのは ASPA（策定中）の役目。", path: ["bad", "transit", "isprt"], on: ["bad-forged", "rt-aspa", "aspa-obj", "aspa-state", "bad-leak", "rt-aspath"] },
    { t: "ROA のないプレフィックスは NotFound として受け入れる。IRR から作ったルートフィルタと ROV を重ね、MANRS の行動として ROA の作成も続ける。", path: ["isprt"], on: ["rov-notfound", "rt-filter", "rt-pfxlist", "rt-bogon", "jp-irr", "rt-manrs", "rt-urpf", "tr-rs"] },
    { t: "持ち主が ROA を変えると、キャッシュサーバーが Serial Notify でルーターに知らせ、ルーターは差分を受け取って全部の経路を判定し直す。持ち主は自分の経路の監視も続ける。", path: ["rpcache", "isprt"], on: ["rp-notify", "rtr-serialq", "rp-serial", "rov-reval", "or-monitor", "bad-ris", "roa-as0", "jp-revoke", "or-moas"] },
  ],
  faults: [
    {
      id: "rtr-down", l: "キャッシュサーバーが止まり、守りが消える",
      after: 15,
      at: "rpcache",
      steps: [
        { t: "キャッシュサーバーが止まり、RTR のつながりが切れる。ルーターは受け取った VRP を Expire Interval（既定 7200 秒）までは使い続ける。キャッシュサーバーは1台しかなかった。", path: ["isprt", "rpcache"], on: ["rt-rtr", "rtr-expire", "rp-rtrsrv", "rp-redund"] },
        { t: "2時間たってもつながらず、ルーターは VRP を全部捨てる。どの経路も包含する VRP がなくなり、NotFound になる。", path: ["isprt"], on: ["rov-notfound", "rt-rov"] },
        { t: "そこへ海外の AS の 192.0.2.0/25（2001:db8:80::/56）が届く。NotFound なので受け入れ、ロンゲストマッチで正しい /24 に勝つ。", path: ["bad", "transit", "isprt"], on: ["bad-more", "rt-lpm", "tr-norov"] },
        { t: "利用者のパケットは海外の AS へ向かう。偽のサーバーは www.example.jp の正しい証明書を持たないので、ブラウザは「この接続ではプライバシーが保護されません」と警告を出す（応答がなければタイムアウト）。", path: ["pc", "isprt", "transit", "bad"], on: ["pc-cert", "pc-warn", "bad-fake", "pc-traceroute"] },
      ],
      check: "ルーターで RPKI キャッシュとのつながりと VRP の数を見る（Cisco IOS XE なら show ip bgp rpki servers）。traceroute で海外の AS へ向かっていないかを確かめ、キャッシュサーバーは2台以上置く。",
    },
    {
      id: "roa-asn-typo", l: "ROA の AS 番号を打ち間違え、自分の経路が Invalid になる",
      after: 1,
      at: "jpnic",
      steps: [
        { t: "ROA を作るとき、AS 番号を 64500 ではなく 64050 と打ち間違えた。署名は正しいので、そのまま発行され、キャッシュサーバーは VRP「192.0.2.0/24-24 AS 64050」を作る。", path: ["jpnic", "transit", "isprt", "rpcache"], on: ["jp-roa", "roa-asid", "rp-vrp"] },
        { t: "持ち主の正しい広告（起点 64500）が届く。VRP に包含されるが AS 番号が違うので一致せず、Invalid として捨てられる。", path: ["origin", "transit", "isprt"], on: ["rov-covered", "rov-invalid", "rov-policy", "rt-origin"] },
        { t: "那覇の ISP の経路表には 192.0.2.0/24 への経路がない。利用者のブラウザは接続できず「このサイトにアクセスできません」（ERR_CONNECTION_TIMED_OUT など）を出す。ROV をしない ISP の利用者は見られるので、気づくのが遅れる。", path: ["pc", "isprt"], on: ["pc-traceroute", "rt-rib", "rt-showroute", "jp-validator"] },
      ],
      check: "JPNIC の RPKI Validator などで 192.0.2.0/24 と AS 64500 の組を調べ、INVALID なら ROA Web で AS 番号を直した ROA を作り直す。looking glass で、ROV をする ISP からこの経路が見えているかも比べる。",
    },
    {
      id: "loose-maxlen", l: "最大長を広く取りすぎた ROA で、起点を偽った /25 が Valid になる",
      after: 1,
      at: "jpnic",
      steps: [
        { t: "「将来細かく分けるかもしれない」と、ROA の最大長を 32（IPv6 は 64）にした。広告しているのは /24 だけなのに、/25 から /32 までを AS 64500 に許したことになる。", path: ["jpnic"], on: ["roa-maxlen", "or-adv"] },
        { t: "海外の AS が 192.0.2.0/25 を、AS_PATH「64511 64500」と起点を偽って広告する。起点は 64500、長さ 25 は最大長 32 以下なので、ROV は Valid と判定する。", path: ["bad", "transit", "isprt"], on: ["bad-forged", "rov-matched", "rov-valid", "rt-aspath"] },
        { t: "持ち主は /25 を出していないので、比べる相手がない。ロンゲストマッチで /25 が勝ち、192.0.2.80 宛ては海外の AS へ向かう。", path: ["isprt"], on: ["rt-lpm", "rt-plen"] },
        { t: "利用者のブラウザに証明書の警告（NET::ERR_CERT_AUTHORITY_INVALID など）が出る。経路の検証は通っているので、ISP の監視では気づきにくい。", path: ["pc", "isprt", "transit", "bad"], on: ["pc-cert", "pc-warn", "bad-fake", "bad-selfsigned"] },
      ],
      check: "ROA の最大長を実際に広告する長さ（/24、/48）に直す（RFC 9319 の minimal ROA）。外の観測点や looking glass で、自分が出していない 192.0.2.0/25 が見えていないかを調べる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    bgpupd: {
      title: "BGP の UPDATE メッセージ", src: [RFC(4271, "BGP-4"), RFC(4760, "BGP のマルチプロトコル拡張")],
      fields: [
        ["マーカー", 128, "すべて 1。BGP のメッセージの始まりの印。"], ["長さ", 16, "ヘッダーを含むメッセージ全体のバイト数。"],
        ["種類", 8, "2 が UPDATE（1 OPEN、3 NOTIFICATION、4 KEEPALIVE）。"], ["取り消す経路の長さ", 16, "次の欄のバイト数。"],
        ["取り消す経路", 0, "もう使えなくなったプレフィックスの並び。"], ["パス属性の長さ", 16, "次の欄のバイト数。"],
        ["パス属性", 0, "ORIGIN・AS_PATH（ここで 64505 64500）・NEXT_HOP など。IPv6 の経路は MP_REACH_NLRI 属性に入る。"],
        ["NLRI", 0, "広告する IPv4 のプレフィックス。ここで 192.0.2.0/24（乗っ取りでは 192.0.2.0/25）。"],
      ],
    },
    rtr4: {
      title: "RTR の IPv4 Prefix PDU", src: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")],
      fields: [
        ["プロトコルの版", 8, "1（RFC 8210）。"], ["PDU の種類", 8, "4（IPv4 Prefix）。"], ["0", 16, "使わない。0 を入れる。"],
        ["長さ", 32, "PDU 全体のバイト数。20。"], ["フラグ", 8, "いちばん下のビットが 1 なら追加、0 なら削除。"],
        ["プレフィックス長", 8, "24。"], ["最大長", 8, "24（ROA の maxLength）。"], ["0", 8, "使わない。"],
        ["IPv4 プレフィックス", 32, "192.0.2.0。"], ["AS 番号", 32, "64500。"],
      ],
    },
    rtr6: {
      title: "RTR の IPv6 Prefix PDU", src: [RFC(8210, "RPKI とルーターの間のプロトコル（RTR）第1版")],
      fields: [
        ["プロトコルの版", 8, "1（RFC 8210）。"], ["PDU の種類", 8, "6（IPv6 Prefix）。"], ["0", 16, "使わない。0 を入れる。"],
        ["長さ", 32, "PDU 全体のバイト数。32。"], ["フラグ", 8, "いちばん下のビットが 1 なら追加、0 なら削除。"],
        ["プレフィックス長", 8, "48。"], ["最大長", 8, "48（ROA の maxLength）。"], ["0", 8, "使わない。"],
        ["IPv6 プレフィックス", 128, "2001:db8:80::。"], ["AS 番号", 32, "64500。"],
      ],
    },
  },
};
