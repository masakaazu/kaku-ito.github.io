/*
  シナリオ29：HTTP/3（QUIC）で CDN から Web ページを速く開く

  書き方（build.mjs が common/netmap/quic.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    tc   … 用語集を引く資格を絞る（同じ名前で意味の違う語のとき）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp・example.com に準じた名前）を使う。
  CDN の事業者・拠点の場所は仮の例。エッジ（大阪）が受け、東京の中間キャッシュを通ってオリジンへ取りに行く形にする。
  QUIC は RFC 9000（本体）・9001（TLS）・9002（損失検出と輻輳制御）、HTTP/3 は RFC 9114、HTTPS レコードは RFC 9460 による。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CF = { label: "AWS「Amazon CloudFront とは何ですか?」（エッジとオリジン）", href: "https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/Introduction.html" };
const SHIELD = { label: "AWS「Amazon CloudFront Origin Shield の使用」（中間のキャッシュ層）", href: "https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html" };
const MFEED_O = { label: "インターネットマルチフィード「JPNAP 大阪」堂島の接続拠点（2018年9月）", href: "https://www.mfeed.ad.jp/ja/2018/2018-09-06/20180906.pdf" };

export default {
  id: "quic",
  order: 29,
  title: "HTTP/3（QUIC）で CDN から Web ページを速く開く",
  lead: "那覇の家の PC のブラウザが DNS の HTTPS レコードで HTTP/3 を知り、UDP 443 の QUIC で大阪の CDN のエッジにつなぎ、キャッシュにないものは東京のオリジンから取ってきて、翌日は 0-RTT で開くまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "ix", label: "大阪の IX", place: "osaka", line: 0 },
    { id: "pop", label: "CDN のエッジ拠点（大阪）", place: "osaka", line: 0 },
    { id: "dns", label: "権威 DNS（example.jp と CDN）", place: "tokyo", line: 0 },
    { id: "mid", label: "CDN の中間キャッシュ（東京）", place: "tokyo", line: 1 },
    { id: "dc", label: "オリジンのデータセンター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、CDN のエッジは大阪・堂島あたり、中間キャッシュとオリジンは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅の PC とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "osaka", label: "大阪・堂島", sub: "IX と CDN のエッジ（仮の例）", lon: 135.49, lat: 34.7, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "権威 DNS・中間キャッシュ・オリジン", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。那覇〜大阪・那覇〜東京は海底ケーブルと基幹回線、大阪〜東京は CDN の中の回線（道は仮の例）
    routes: [
      { from: "okinawa", to: "osaka", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.49, 34.7]] },
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "osaka", to: "tokyo", pts: [[135.6, 34.72], [137.0, 35.1], [139.6, 35.62]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      MFEED_O,
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(9000, "QUIC"), RFC(9001, "QUIC での TLS"), RFC(9002, "QUIC の損失検出と輻輳制御"), RFC(8999, "QUIC の版によらない性質"),
    RFC(9114, "HTTP/3"), RFC(9204, "QPACK"), RFC(9218, "HTTP の優先度"), RFC(6066, "TLS の拡張"), RFC(9460, "SVCB と HTTPS レコード"), RFC(7838, "Alt-Svc"), RFC(7301, "ALPN"),
    RFC(8446, "TLS 1.3"), RFC(8470, "HTTP の early data"), RFC(9110, "HTTP の意味"), RFC(9111, "HTTP のキャッシュ"), RFC(9211, "Cache-Status"),
    RFC(5861, "古いキャッシュを使う Cache-Control の拡張"), RFC(9113, "HTTP/2"), RFC(8305, "Happy Eyeballs v2"), RFC(9308, "QUIC の使いどころ"), RFC(9312, "QUIC の運用"),
    RFC(7871, "DNS の Client Subnet"), RFC(8484, "DoH"), RFC(1034, "DNS の考え方"), RFC(1035, "DNS の仕組み"),
    RFC(2131, "DHCP"), RFC(4862, "SLAAC"), RFC(3022, "NAPT"), RFC(4787, "UDP の NAT の振る舞い"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(9293, "TCP"), RFC(4271, "BGP-4"),
    CF, SHIELD,
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "pc", l: "PC", full: "PC（ブラウザ）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "192.168.1.10", v6: "2001:db8:1::10",
      d: "利用者が使うパソコン。Web ブラウザが HTTP のクライアントになる。HTTP/3 では、ブラウザ自身が QUIC の処理（再送や暗号化）まで受け持ち、OS には UDP で渡す。",
      s: [RFC(9114, "HTTP/3"), RFC(9000, "QUIC")],
      r: "このシナリオの出発点。https://www.example.jp/ を開き、HTTP/3 が使えると分かれば TCP ではなく QUIC でつなぐ。",
      c: [
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(2131, "DHCP"), RFC(4862, "SLAAC")],
          r: "DHCP（IPv6 では RA）でもらう。くわしい手順はシナリオ1と同じ。",
          c: [
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1::10", r: "QUIC のパケットの送信元に入る。IPv4 はルーターの NAPT で書き換わり、IPv6 は端から端までこのまま。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "大阪のエッジ宛ても、東京の DNS 宛ても、まずここへ渡す。" },
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "198.51.100.53", v6: "2001:db8:53::53", r: "プロバイダのフルサービスリゾルバー。ここでは家のルーターの DNS 中継を使わず、直接問い合わせる。", rel: ["resolver"] },
            { id: "pc-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "ルーターの DHCP サーバーから 192.168.1.10・デフォルトゲートウェイ・DNS サーバーをもらう。", rel: ["rt-dhcpd"] },
            { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "ルーターの RA のプレフィックス 2001:db8:1::/64 から自分のアドレスを作る。", rel: ["rt-ra"] },
          ],
        },
        {
          id: "pc-stub", l: "スタブリゾルバー", ly: "L7",
          r: "www.example.jp の IP アドレスに加えて、HTTPS レコードも同時に問い合わせ、HTTP/3 が使えるかを接続の前に知る。",
          rel: ["res-recursive", "auth-svcb"],
          c: [
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "www.example.jp.", r: "調べる名前。権威 DNS で CDN の名前に付け替えられる。", rel: ["auth-cname"] },
            { id: "pc-arec", l: "Aレコード", t: "A レコード", ly: "L7", ip: 4, v: "→ 192.0.2.80", r: "大阪のエッジの IPv4 アドレスを得る。", rel: ["auth-a"] },
            { id: "pc-aaaa", l: "AAAAレコード", t: "AAAA レコード", ly: "L7", ip: 6, v: "→ 2001:db8:80::80", r: "大阪のエッジの IPv6 アドレスを得る。", rel: ["auth-aaaa"] },
            { id: "pc-dnsport", l: "DNS のポート", ly: "L4", v: "UDP 53", r: "A（AAAA）と HTTPS の2つの問い合わせを、続けて UDP 53 番で送る。" },
            { id: "pc-dnscache", l: "DNS キャッシュ", ly: "L7", r: "答えを TTL の間覚える。HTTPS レコードも覚えるので、次からは問い合わせずに HTTP/3 で始められる。" },
          ],
        },
        {
          id: "pc-h3", l: "HTTP/3", ly: "L7",
          r: "このシナリオの主役。HTTP の意味（GET や応答の番号）は HTTP/1.1・HTTP/2 と同じで、運ぶ土台が TCP から QUIC に替わる。",
          rel: ["pc-quic"],
          c: [
            {
              id: "pc-altsvc", l: "Alt-Svc", full: "Alt-Svc ヘッダー", t: false, ly: "L7", v: "Alt-Svc: h3=\":443\"; ma=86400",
              d: "HTTP の応答に付けて「同じサイトを別のプロトコルや場所でも出せる」と知らせるヘッダー。h3 があれば、次からは HTTP/3 でつないでよい。",
              s: [RFC(7838, "Alt-Svc"), RFC(9114, "HTTP/3")],
              r: "HTTPS レコードがないサイトでは、まず TCP で開き、この知らせを受けてから HTTP/3 に乗り換える。今回はエッジも応答に付けて返す。",
              c: [{ id: "pc-ma", l: "ma（覚えておく秒数）", t: false, ly: "L7", v: "86400（1日）", d: "Alt-Svc の知らせを覚えておいてよい秒数。過ぎたら忘れ、元の方法でつなぎ直す。", s: [RFC(7838, "Alt-Svc")], r: "1日のうちに開き直せば、DNS の答えを待たずに HTTP/3 で始められる。" }],
            },
            {
              id: "pc-race", l: "TCP との並走", full: "TCP との並走（切り戻し）", t: false, ly: "L4",
              d: "QUIC が通らないネットワーク（UDP を止めるファイアウォールなど）に備え、ブラウザが QUIC と TCP の接続を少しずらして試し、先にできたほうを使うこと。考え方は Happy Eyeballs と同じ。",
              s: [RFC(9308, "QUIC の使いどころ"), RFC(8305, "Happy Eyeballs v2")],
              r: "UDP 443 が止められていても、TCP の HTTP/2 でページは開ける。",
              rel: ["pc-h2"],
              c: [{ id: "pc-dual", l: "IPv4 と IPv6 の選び方", t: false, ly: "L3", d: "A と AAAA の両方の答えがあるとき、IPv6 を少し先に試し、つながらなければすぐ IPv4 も試す決まり（Happy Eyeballs）。", s: [RFC(8305, "Happy Eyeballs v2")], r: "IPv6 が使える家では、ふつう 2001:db8:80::80 へ先につなぐ。" }],
            },
            { id: "pc-h2", l: "HTTP/2", ly: "L7", r: "TCP 1本の上で多重化する1つ前の版。QUIC が使えないときはこちらに戻る。1つの TCP セグメントが落ちると、全部のストリームが待たされる。", rel: ["pc-hol"] },
            {
              id: "pc-h3frame", l: "HTTP/3 のフレーム", t: false, ly: "L7", v: "HEADERS（0x01）・DATA（0x00）",
              d: "HTTP/3 が QUIC のストリームに載せるデータの単位。種類と長さの後ろに中身が続く。要求と応答は HEADERS と DATA、設定は SETTINGS で運ぶ。",
              s: [RFC(9114, "HTTP/3")],
              r: "GET の要求は HEADERS フレーム1つ。応答は HEADERS（200 など）と DATA（HTML や画像）になる。",
              c: [{ id: "hdr-h3", hdr: "h3" }],
            },
            { id: "pc-qpack", l: "QPACK", t: false, ly: "L7", d: "HTTP/3 のヘッダーの圧縮方式。よく出るヘッダーを表の番号で送る。HTTP/2 の HPACK を、ストリームの届く順番がずれても動くように作り直したもの。", s: [RFC(9204, "QPACK")], r: "2回目からの要求では :authority: www.example.jp などを数バイトで送れる。" },
            { id: "pc-control", l: "制御ストリーム", t: false, ly: "L7", d: "HTTP/3 で、接続ごとに両側が1本ずつ開く片方向のストリーム。最初に SETTINGS フレームを送り、接続全体の設定を伝える。", s: [RFC(9114, "HTTP/3")], r: "要求とは別のストリームで設定を送るので、ページの取得を待たせない。", c: [{ id: "pc-settings", l: "SETTINGS", t: false, ly: "L7", d: "HTTP/3 の制御ストリームの最初に必ず送るフレーム。ヘッダーの圧縮表の大きさなど、接続全体の設定を相手に伝える。", s: [RFC(9114, "HTTP/3")], r: "QPACK の表をどれだけ使ってよいかなどを、ブラウザとエッジが互いに知らせる。", rel: ["pc-qpack"] }] },
            { id: "pc-priority", l: "Priority ヘッダー", t: false, ly: "L7", v: "priority: u=1, i（CSS）／u=5（画像）", d: "HTTP の要求に付けて、応答を返す順番の希望（緊急度 u と、少しずつ返してよいか i）をサーバーに伝えるヘッダー。HTTP/2 と HTTP/3 で共通に使える。", s: [RFC(9218, "HTTP の優先度")], r: "画面の表示に要る CSS を先に、下のほうの画像はあとで返してもらう。" },
            { id: "pc-get", l: "GET", ly: "L7", v: ":method GET  :path /", r: "HTTP/3 でもメソッドは同じ。ヘッダーは疑似ヘッダー（:method など）で書く。" },
          ],
        },
        {
          id: "pc-quic", l: "QUIC", ly: "L4",
          r: "UDP の上に、接続・再送・順番の管理・暗号化をまとめて載せたトランスポート。TCP と TLS で別々にしていた往復を1回にまとめる。",
          c: [
            {
              id: "pc-udp", l: "UDP", ly: "L4", v: "50000 → 443",
              r: "QUIC はすべて UDP のデータグラムに入れて送る。OS やルーターからは UDP にしか見えないので、新しい機能をブラウザだけで足せる。",
              c: [
                { id: "hdr-udp", hdr: "udp" },
                { id: "pc-wellknown", l: "ウェルノウンポート", ly: "L4", v: "UDP 443", r: "HTTPS と同じ 443 番を UDP で使う。ファイアウォールでは TCP 443 とは別に許可が要る。" },
                { id: "pc-ephemeral", l: "エフェメラルポート", ly: "L4", v: "50000", r: "ブラウザが選んだ送信元ポート。IPv4 では NAPT で別の番号に替わる。" },
              ],
            },
            {
              id: "pc-cid", l: "コネクション ID", t: false, ly: "L4", v: "宛先 CID：最初は c1c2c3c4c5c6c7c8、以後エッジが選んだ e5e6…",
              d: "QUIC の接続を表す番号（最大20バイト）。TCP のように IP アドレスとポートの4つ組で接続を見分けないので、アドレスやポートが変わっても同じ接続を続けられる。",
              s: [RFC(9000, "QUIC")],
              r: "最初の宛先 CID はブラウザが乱数で決め（8バイト以上）、そのあとはエッジが選んだ CID を宛先に入れて送る。",
              rel: ["elb-cidroute"],
              c: [
                {
                  id: "pc-migration", l: "コネクションの移動", full: "コネクションの移動（マイグレーション）", t: false, ly: "L4",
                  d: "QUIC で、接続を切らずに送信元のアドレスやポートが変わった新しい道へ移ること。NAT の付け替えや Wi-Fi からモバイル回線への切り替えでも接続が続く。",
                  s: [RFC(9000, "QUIC")],
                  r: "ルーターの NAPT でポートが変わっても、CID が同じなのでエッジは同じ接続だと分かる。",
                  c: [{ id: "pc-pathchal", l: "PATH_CHALLENGE", t: false, ly: "L4", d: "新しい道で相手に本当に届くかを確かめる QUIC のフレーム。中の8バイトの乱数を PATH_RESPONSE でそのまま返してもらう。", s: [RFC(9000, "QUIC")], r: "エッジが新しいアドレスとポートへ送り、答えが返ってから大量に送り始める。" }],
                },
                { id: "pc-reset", l: "ステートレスリセット", t: false, ly: "L4", d: "接続の情報を失ったサーバーが、相手に接続の終わりを知らせるための特別なパケット。前もって渡しておいた合言葉（トークン）で本物と分かる。", s: [RFC(9000, "QUIC")], r: "エッジが再起動して CID を忘れたとき、ブラウザは待ち続けずにすぐつなぎ直せる。" },
              ],
            },
            {
              id: "pc-1rtt", l: "1-RTT ハンドシェイク", t: false, ly: "L4",
              d: "QUIC で、接続と TLS 1.3 の鍵の取り決めを1往復で済ませること。TCP（1往復）と TLS（1往復）を重ねると要求まで2往復かかっていた。",
              s: [RFC(9000, "QUIC"), RFC(9001, "QUIC での TLS")],
              r: "Initial を送って Initial と Handshake が返れば、次のパケットで GET を送れる。",
              c: [
                {
                  id: "pc-initial", l: "Initial パケット", t: false, ly: "L4", v: "ロングヘッダー、種類 0",
                  d: "QUIC の最初のパケット。ClientHello を入れる。宛先 CID から誰でも計算できる鍵で暗号化しているので、中身を隠す働きはない（改ざんの検出のため）。",
                  s: [RFC(9000, "QUIC"), RFC(9001, "QUIC での TLS")],
                  r: "ロングヘッダーに版（0x00000001）と2つの CID を入れて送る。",
                  c: [
                    { id: "hdr-qlong", hdr: "qlong" },
                    { id: "pc-pad1200", l: "1200 バイト以上", t: false, ly: "L4", d: "クライアントの Initial を入れた UDP データグラムは、PADDING フレームで詰めて 1200 バイト以上にする決まり。その大きさが通る道かを確かめ、サーバーが返してよい量も増やせる。", s: [RFC(9000, "QUIC")], r: "ClientHello は数百バイトだが、詰め物をして 1200 バイトにする。" },
                    { id: "pc-version", l: "QUIC の版", t: false, ly: "L4", v: "0x00000001（版1）", d: "ロングヘッダーに入れる 32 ビットの版の番号。相手が知らない版なら、使える版の一覧（Version Negotiation）が返る。", s: [RFC(8999, "QUIC の版によらない性質"), RFC(9000, "QUIC")], r: "版1で始める。" },
                  ],
                },
                { id: "pc-handshake", l: "Handshake パケット", t: false, ly: "L4", d: "Initial のあと、ServerHello で決めた鍵で暗号化して、証明書や Finished を運ぶ QUIC のパケット。", s: [RFC(9000, "QUIC"), RFC(9001, "QUIC での TLS")], r: "エッジの証明書はここに入るので、途中で見ても読めない。" },
                { id: "pc-crypto", l: "CRYPTO フレーム", t: false, ly: "L4", d: "TLS のハンドシェイクのメッセージを運ぶ QUIC のフレーム。TLS のレコードは使わず、QUIC が直接運ぶ。", s: [RFC(9001, "QUIC での TLS")], r: "ClientHello・ServerHello・証明書・Finished はすべてこのフレームに入る。" },
                { id: "pc-rtt", l: "RTT", ly: "L4", v: "例：那覇〜大阪 約30ms", r: "往復の時間。往復の回数が1回減るだけで、遠い那覇ではページが出るまでの時間がはっきり縮む。" },
              ],
            },
            {
              id: "pc-0rtt", l: "0-RTT", t: false, ly: "L4", v: "ロングヘッダー、種類 1",
              d: "一度つないだサーバーに、前にもらった鍵の材料（セッションチケット）を使って、最初のパケットと一緒にデータを送ること。待たずに要求を出せるが、盗み取って送り直される（リプレイ）おそれがある。",
              s: [RFC(9001, "QUIC での TLS"), RFC(8446, "TLS 1.3")],
              r: "翌日開き直すとき、Initial と同じ往復で GET を送る。",
              c: [
                { id: "pc-ticket", l: "セッションチケット", t: false, ly: "TLS", d: "TLS 1.3 で、ハンドシェイクのあとにサーバーが渡す NewSessionTicket。次の接続ではこれで前の鍵から新しい鍵を作り、ハンドシェイクを省ける。", s: [RFC(8446, "TLS 1.3")], r: "エッジから受け取り、ブラウザが期限まで覚えておく。", c: [{ id: "pc-psk", l: "事前共有鍵（PSK）", t: false, ly: "TLS", d: "TLS 1.3 で、前の接続で決めた秘密から作り、次の接続の鍵の出発点にする値。0-RTT のデータはこの値から作った鍵で暗号化する。", s: [RFC(8446, "TLS 1.3")], r: "セッションチケットと組で覚えておき、翌日の 0-RTT に使う。0-RTT の鍵はこれだけから作るので、PFS は効かない。" }] },
                {
                  id: "pc-replay", l: "リプレイ攻撃", ly: "TLS",
                  r: "0-RTT のデータは途中で写し取られて送り直されうる。だから 0-RTT で送るのは、何度届いても結果の変わらない要求だけにする。",
                  rel: ["edge-early"],
                  c: [{ id: "pc-safe", l: "安全なメソッド", t: false, ly: "L7", d: "サーバーの状態を変えない HTTP のメソッド。GET・HEAD・OPTIONS など。読むだけなので、同じ要求が2回届いても困らない。", s: [RFC(9110, "HTTP の意味")], r: "ページを読む GET は 0-RTT で送ってよいが、注文の POST は送らない。" }],
                },
              ],
            },
            {
              id: "pc-stream", l: "ストリーム", t: false, ly: "L4",
              d: "1つの QUIC の接続の中に作る、順番の付いた独立したデータの流れ。いくつでも並べて使え、順番はストリームの中だけで守る。",
              s: [RFC(9000, "QUIC")],
              r: "HTML・CSS・画像を1つずつ別のストリームで取る。1つの抜けがほかのストリームを止めない。",
              c: [
                { id: "pc-streamid", l: "ストリーム ID", t: false, ly: "L4", v: "0・4・8・12…", d: "ストリームを見分ける番号。下の2ビットで、どちらが開いたか・片方向か両方向かを表す。クライアントが開く両方向のストリームは 0・4・8… になる。", s: [RFC(9000, "QUIC")], r: "1つの要求に1本。HTML は 0、CSS は 4、画像は 8… と増えていく。" },
                { id: "pc-hol", l: "ヘッドオブラインブロッキング", t: false, ly: "L4", d: "先頭のデータが届かないと、後ろのデータが届いていても使えず待たされること。TCP は1本の流れなので、1つのセグメントが落ちると、その上の全部の HTTP/2 のストリームが止まる。", s: [RFC(9000, "QUIC"), RFC(9114, "HTTP/3")], r: "QUIC は順番をストリームごとに守るので、落ちたパケットのストリームだけが待つ。" },
                { id: "pc-flow", l: "フロー制御", ly: "L4", r: "ストリームごとと接続全体の2段で、受け手が受け取れる量（MAX_STREAM_DATA・MAX_DATA）を知らせる。" },
              ],
            },
            {
              id: "pc-loss", l: "パケット損失", ly: "L4",
              r: "那覇〜大阪の長い道では、混んだ所でパケットが落ちることがある。QUIC は失ったパケットではなく、その中のフレームを送り直す。",
              c: [
                { id: "pc-ack", l: "ACK フレーム", t: false, ly: "L4", d: "受け取ったパケットの番号の範囲を知らせる QUIC のフレーム。TCP の SACK のように、飛び飛びの範囲をまとめて伝えられる。", s: [RFC(9000, "QUIC")], r: "「1026 まで、1028〜1030 は受け取った」と伝え、1027 の抜けを知らせる。" },
                { id: "pc-pn", l: "パケット番号", t: false, ly: "L4", d: "QUIC のパケットごとに増える番号。送り直すときも同じ番号は使わず、新しい番号を付ける。後の番号が3つ届いたのに ACK がないと失われたとみなす。", s: [RFC(9000, "QUIC"), RFC(9002, "QUIC の損失検出と輻輳制御")], r: "送り直しが元のパケットか新しいパケットかで迷わないので、RTT を正しく測れる。" },
                { id: "pc-pto", l: "PTO", full: "PTO（Probe Timeout）", t: false, ly: "L4", d: "ACK が一定の時間返ってこないとき、探りのパケットを送って ACK を引き出すしくみ。時間は RTT の測った値から決める。", s: [RFC(9002, "QUIC の損失検出と輻輳制御")], r: "返事が来ない Initial も、PTO ごとに送り直される。" },
              ],
            },
            {
              id: "pc-cc", l: "輻輳制御", ly: "L4",
              r: "パケットが落ちたら道が混んでいると考え、送る量を減らす。考え方は TCP と同じで、RFC 9002 は NewReno に近い方式を例として示す。",
              c: [{ id: "pc-slowstart", l: "スロースタート", ly: "L4", r: "接続の始めは少しずつ送り、ACK が返るたびに送る量を増やす。" }],
            },
            {
              id: "pc-short", l: "ショートヘッダー", t: false, ly: "L4", v: "1-RTT パケット",
              d: "ハンドシェイクが終わったあとの QUIC のパケットに付ける短いヘッダー。版や送信元 CID を省き、宛先 CID とパケット番号だけを持つ。",
              s: [RFC(9000, "QUIC")],
              r: "GET や画像のデータはこの形で運ぶ。外から読めるのは先頭の数ビットと宛先 CID だけ。",
              c: [
                { id: "hdr-qshort", hdr: "qshort" },
                { id: "pc-spin", l: "スピンビット", t: false, ly: "L4", d: "ショートヘッダーの1ビット。往復ごとに 0 と 1 が入れ替わるので、途中の機器が中身を読まずに RTT を測れる。使うかどうかは選べる。", s: [RFC(9000, "QUIC"), RFC(9312, "QUIC の運用")], r: "プロバイダが混み具合を調べるときの手がかりになる。" },
                { id: "pc-keyphase", l: "鍵の更新", full: "鍵の更新（Key Phase）", t: false, ly: "TLS", d: "長く続く QUIC の接続で、1-RTT の鍵を新しい鍵に取り替えること。ショートヘッダーの Key Phase ビットを反転させて知らせる。", s: [RFC(9001, "QUIC での TLS")], r: "大きな動画を長く取るときも、同じ鍵を使い続けずに済む。" },
              ],
            },
            { id: "pc-ossify", l: "途中の機器からの隠し方", t: false, ly: "L4", d: "QUIC はヘッダーのほとんどを暗号化やヘッダー保護で隠し、途中の機器が中身を読んで決めつけた扱いをできないようにしている。TCP では途中の機器が手を出すため、新しい機能を足しにくくなっていた（硬直化）。", s: [RFC(9000, "QUIC"), RFC(9312, "QUIC の運用")], r: "ファイアウォールやプロバイダから見えるのは UDP のポートと CID くらい。そのぶん、途中で中身を調べる運用はしにくい。" },
            { id: "pc-ecn", l: "ECN", ly: "L3", r: "混んだルーターが捨てる代わりに付けた印を、PC が ACK フレームで数えて返す。エッジは落ちる前に送る量を減らせる。" },
            { id: "pc-idle", l: "アイドルタイムアウト", t: false, ly: "L4", v: "例：30秒", d: "何も送受信しない時間がこれを超えると、QUIC の接続を黙って閉じる時間。両側がトランスポートパラメーターで知らせ、短いほうを使う。", s: [RFC(9000, "QUIC"), RFC(9308, "QUIC の使いどころ")], r: "家のルーターの UDP の変換表は短い時間で消えることがあるので、ブラウザは必要なら PING を送って保つ。" },
          ],
        },
        {
          id: "pc-tls", l: "TLS 1.3", ly: "TLS",
          r: "QUIC の中に組み込まれ、エッジが本物か確かめ、鍵を決める。決めた鍵で QUIC のパケットそのものを暗号化する。",
          rel: ["edge-cert"],
          c: [
            {
              id: "pc-tlsinquic", l: "QUIC の中の TLS", t: false, ly: "TLS",
              d: "QUIC では TLS 1.3 のハンドシェイクだけを使い、TLS のレコード層は使わない。決めた鍵は QUIC に渡し、QUIC がパケットごとに暗号化する。",
              s: [RFC(9001, "QUIC での TLS")],
              r: "TCP の上の TLS のように「つないでから暗号化」ではなく、接続そのものが最初から暗号化の手続きを含む。",
              c: [{ id: "pc-tparams", l: "トランスポートパラメーター", t: false, ly: "L4", d: "QUIC の接続の設定（アイドルタイムアウト・受け取れる量・CID の数など）を、TLS のハンドシェイクの拡張に入れて交換したもの。改ざんされない。", s: [RFC(9000, "QUIC"), RFC(9001, "QUIC での TLS")], r: "ClientHello と EncryptedExtensions に入れて、エッジと設定を取り決める。" }],
            },
            { id: "pc-alpn", l: "ALPN", t: false, ly: "TLS", v: "h3", d: "Application-Layer Protocol Negotiation。TLS のハンドシェイクの中で、その上で使うアプリのプロトコル（h3・h2 など）を決める拡張。", s: [RFC(7301, "ALPN"), RFC(9114, "HTTP/3")], r: "ClientHello に h3 を入れ、エッジも h3 を選ぶ。HTTPS レコードの alpn と同じ名前。", rel: ["auth-svcb"] },
            { id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "www.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる拡張。1つの IP アドレスで多くのサイトを出していても、正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "CDN のエッジは何千ものサイトを同じアドレスで出しているので、この名前で www.example.jp の証明書を選ぶ。" },
            { id: "pc-ecdh", l: "ECDH", ly: "TLS", r: "ClientHello と ServerHello の key_share で公開値を交換し、両側が同じ鍵を計算する。" },
            { id: "pc-pfs", l: "PFS", ly: "TLS", r: "接続ごとに使い捨ての鍵を作るので、あとでエッジの秘密鍵がもれても、記録された通信は読めない。" },
            {
              id: "pc-certverify", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS",
              r: "届いた証明書が www.example.jp のものか（SAN に名前があるか）、信頼できる認証局の署名がたどれるか、期限内かを確かめる。",
              c: [{ id: "pc-rootcert", l: "ルート証明書", ly: "TLS", r: "OS やブラウザに最初から入っている信頼の出発点。エッジの証明書の署名をここまでたどる。" }],
            },
            { id: "pc-aead", l: "AEAD", ly: "TLS", v: "例：AES-128-GCM", r: "QUIC のパケットごとに、暗号化と改ざんの検出を一度に行う。ヘッダーは暗号化しないが改ざんは見つける。", c: [{ id: "pc-sym", l: "共通鍵暗号方式", ly: "TLS", r: "ECDH で決めた鍵から、送る向きごとに別の共通鍵を作って使う。" }] },
            { id: "pc-hp", l: "ヘッダー保護", t: false, ly: "TLS", d: "QUIC で、パケット番号とヘッダーの一部のビットを、暗号文から作った値で隠すこと。途中の機器がパケット番号を読んで手を加えるのを防ぐ。", s: [RFC(9001, "QUIC での TLS")], r: "外から見えるのは CID などだけで、何番目のパケットかも分からない。" },
          ],
        },
        {
          id: "pc-encap", l: "カプセル化", ly: "L2",
          r: "HTTP/3 → QUIC → UDP → IP → Ethernet の順に包んで送る。TLS は層として挟まらず、QUIC の中で鍵だけを決める。",
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", ly: "L2", r: "LAN を流れる単位。宛先 MAC はデフォルトゲートウェイ（ルーター）の MAC。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 192.168.1.10、宛先 192.0.2.80、プロトコル 17（UDP）。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:1::10、宛先 2001:db8:80::80、次ヘッダー 17（UDP）。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "pc-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "QUIC は IP で分割されないよう、データグラムを MTU に収まる大きさで作る（最低 1200 バイトが通る前提）。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      v4: "192.168.1.1（WAN 203.0.113.5）", v6: "fe80::1",
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・ファイアウォールなどを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。IPv4 では UDP の送信元も NAPT で書き換える。",
      c: [
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "QUIC の UDP も TCP と同じく、送信元 192.168.1.10:50000 を 203.0.113.5:61001 に書き換えて表に覚える。",
          c: [
            { id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダからもらった1つのアドレス。エッジからはこれが PC の住所に見える。" },
            { id: "rt-udpmap", l: "UDP の変換表", t: false, ly: "L4", v: "192.168.1.10:50000 ⇔ 203.0.113.5:61001", d: "NAPT が UDP の流れごとに覚える対応表。UDP には接続の始まりと終わりの印がないので、しばらく通信がないと消す（家庭用ルーターでは数十秒のこともある）。", s: [RFC(4787, "UDP の NAT の振る舞い"), RFC(9308, "QUIC の使いどころ")], r: "消えたあとに PC が送ると、新しいポートが割り当てられる。QUIC はコネクション ID で同じ接続として続ける。", rel: ["pc-migration"] },
          ],
        },
        { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "転送のたびに1減らす（IPv6 ではホップリミット）。" },
        { id: "rt-spi", l: "ステートフルインスペクション", ly: "L4", r: "PC から UDP 443 へ出た流れを覚え、エッジからの返事だけを通す。IPv6 でも外から勝手に入る通信は止める。" },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, r: "PC に 192.168.1.10・デフォルトゲートウェイ・DNS サーバー 198.51.100.53 を配る。", rel: ["pc-dhcp"] },
        { id: "rt-ra", l: "RA", full: "RA（ルーター広告）", t: "ルーター広告", ly: "L3", ip: 6, v: "2001:db8:1::/64", r: "プレフィックスと DNS サーバー（RDNSS）を知らせる。", rel: ["pc-slaac"] },
      ],
    },

    /* ---------------- プロバイダ（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家からのパケットを受け、海底ケーブルと基幹回線を通して大阪の IX へ送り出す。",
      c: [
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.5", v6: "2001:db8:1::/64", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "IPv4 は1つのアドレス、IPv6 は家の LAN 全体のプレフィックスをもらう。" },
        { id: "isp-edge", l: "エッジルーター", ly: "L3", r: "契約者の回線を収容し、プロバイダの中へつなぐ。" },
        { id: "isp-hop", l: "ホップ", t: false, ly: "L3", d: "パケットがルーターを1台通ること。経路の長さを通るルーターの台数で数える。", s: [RFC(791, "IPv4")], r: "那覇から大阪まで数台のルーターを通り、そのたびに TTL（ホップリミット）が1減る。" },
        { id: "isp-bgp", l: "BGP", ly: "L3", r: "CDN の AS から受け取った 192.0.2.0/24（2001:db8:80::/48）の経路のうち、近い大阪の IX 経由を選ぶ。", rel: ["ix-peer", "elb-vip"] },
        {
          id: "isp-cable", l: "海底ケーブル", t: false, ly: "L2", v: "八重瀬町〜宮崎 など",
          d: "海の底に敷いた光ファイバの通信ケーブル。沖縄と九州の間は複数のルートで結ばれ、沖縄のインターネットの通信はこれを通って本土へ出る。",
          s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }, { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」", href: "https://businessnetwork.jp/?p=7938" }],
          r: "那覇から大阪までは千数百キロ。光の速さでも往復に数十ミリ秒かかるので、往復の回数を減らす QUIC の効き目が大きい。",
        },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（キャッシュ DNS サーバー）", zone: "isp", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "プロバイダの DNS サーバー。CNAME をたどって CDN の権威 DNS まで聞きに行き、A（AAAA）と HTTPS レコードを持ち帰る。",
      c: [
        { id: "res-recursive", l: "再帰問い合わせ", ly: "L7", r: "PC から「www.example.jp の答えを最後まで調べて」と頼まれる。", rel: ["pc-stub"] },
        { id: "res-iterative", l: "反復問い合わせ", ly: "L7", r: "ルート → .jp → example.jp → CDN の DNS と、教えられた先へ自分で聞いていく。" },
        { id: "res-cache", l: "DNS キャッシュ", ly: "L7", r: "答えを TTL の間覚える。同じプロバイダのほかの利用者も、同じ大阪のエッジへ案内される。" },
        { id: "res-ecs", l: "ECS", full: "ECS（EDNS Client Subnet）", t: false, ly: "L7", v: "203.0.113.0/24", d: "フルサービスリゾルバーが権威 DNS へ問い合わせるとき、利用者のアドレスの上位ビット（サブネット）を添える EDNS の拡張。権威 DNS は利用者の場所に合った答えを返せる。", s: [RFC(7871, "DNS の Client Subnet")], r: "使えば CDN の DNS は「那覇の利用者だ」と分かり、近いエッジを選べる。全部のアドレスは渡さないので、個人までは分からない。" },
        { id: "res-doh", l: "DoH", ly: "L7", r: "ブラウザによっては、このリゾルバーを使わず HTTPS の中で DNS を問い合わせる。HTTPS レコードの引き方は同じ。" },
      ],
    },

    /* ---------------- 大阪の IX ---------------- */
    {
      id: "ixrt", l: "IXのスイッチ", full: "IX（大阪・堂島）", zone: "ix", col: 0, row: 1, icon: "network", t: false,
      d: "Internet Exchange。多くのプロバイダや CDN が機器を持ち寄って、ネットワークどうしを直接つなぐ場所。大阪では堂島に JPNAP などの拠点がある。",
      s: [MFEED_O, { label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "那覇のプロバイダと CDN が大阪でつながる場所。東京まで行かずに、大阪のエッジへ届く。",
      c: [
        { id: "ix-peer", l: "ピアリング", t: false, ly: "L3", d: "2つの AS が、お互いのネットワーク宛ての経路だけを交換して直接つなぐこと。料金を払って全経路を受け取るトランジットと区別する。", s: [RFC(4271, "BGP-4")], r: "プロバイダと CDN は IX でピアリングし、BGP で経路を交換する。" },
        { id: "ix-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダと CDN はそれぞれ別の AS。IX ではその境を1回またぐだけで届く。" },
      ],
    },

    /* ---------------- CDN のエッジ拠点（大阪） ---------------- */
    {
      id: "elb", l: "ロードバランサー", full: "エッジのロードバランサー（L4）", zone: "pop", col: 0, row: 1, icon: "arrows-split-2", t: "ロードバランサ",
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      r: "大阪の拠点の入口。UDP 443 の QUIC を、コネクション ID を見て、同じ接続はいつも同じエッジサーバーへ送る。",
      c: [
        { id: "elb-vip", l: "Anycast", ly: "L3", v4: "192.0.2.80", v6: "2001:db8:80::80", r: "同じアドレスを大阪と東京の拠点から BGP で広告している。那覇からは道の近い大阪に届く。", rel: ["isp-bgp"] },
        { id: "elb-ecmp", l: "ECMP", ly: "L3", r: "拠点のルーターは、同じ VIP を持つ複数台のロードバランサーへ流れを分ける。" },
        {
          id: "elb-cidroute", l: "CID による振り分け", t: false, ly: "L4",
          d: "QUIC のロードバランサーが、IP アドレスとポートの4つ組ではなく宛先コネクション ID で送り先のサーバーを決めること。サーバーが CID に自分の印を埋めておく方式が多い。",
          s: [RFC(9000, "QUIC"), RFC(9312, "QUIC の運用")],
          r: "NAPT で PC のポートが変わっても、CID が同じなので同じエッジサーバーに届き、接続が続く。4つ組で分けると別のサーバーに行ってしまう。",
          rel: ["pc-cid"],
        },
        { id: "elb-retry", l: "Retry パケット", t: false, ly: "L4", d: "サーバー（やロードバランサー）が、送信元のアドレスが偽りでないかを確かめるために、トークンを入れて返す QUIC のパケット。クライアントはトークンを付けて Initial を送り直す。1往復増える。", s: [RFC(9000, "QUIC")], r: "攻撃で混んでいるときだけ使う。ふつうは送らず、往復を増やさない。" },
        { id: "elb-hc", l: "ヘルスチェック", t: false, ly: "L7", d: "ロードバランサーが、振り分け先のサーバーが正しく答えるかを定期的に確かめること。答えないサーバーには新しい接続を送らない。", s: [CF], r: "止まったエッジサーバーには新しい QUIC の接続を振らない。" },
        { id: "elb-flood", l: "UDPフラッド攻撃", ly: "L4", r: "UDP 443 を開けているので、大量の UDP で狙われやすい。CID の形に合わないパケットは早めに捨てる。" },
      ],
    },
    {
      id: "edge", l: "エッジサーバー", full: "CDN のエッジサーバー（大阪）", zone: "pop", col: 1, row: 1, icon: "cloud", t: false,
      d: "CDN が利用者の近くに置く配信用のサーバー。オリジンサーバーのファイルの写し（キャッシュ）を持ち、利用者の要求に答える。",
      s: [CF],
      r: "QUIC と TLS を終端する、ブラウザの直接の相手。キャッシュにあればすぐ返し、なければ東京へ取りに行く。",
      c: [
        { id: "edge-cdn", l: "CDN", ly: "L7", r: "全国の拠点に写しを置き、利用者を近い拠点へ案内する。那覇の利用者には大阪の拠点が答える。" },
        { id: "edge-cert", l: "サーバ証明書", ly: "TLS", v: "SAN：www.example.jp", r: "サイトの持ち主が CDN に預けた www.example.jp の証明書。SNI の名前で選んで返す。" },
        { id: "edge-amp", l: "3倍の制限", full: "増幅の制限（3倍まで）", t: false, ly: "L4", d: "QUIC のサーバーは、相手のアドレスを確かめ終わるまで、受け取った量の3倍までしか送らない決まり。偽の送信元で大量の返事を送らせる増幅攻撃を防ぐ。", s: [RFC(9000, "QUIC")], r: "1200 バイトの Initial を受けたので、3600 バイトまで返せる。証明書が大きいと待ちが出るので、証明書の鎖は短くしておく。", rel: ["pc-pad1200"] },
        {
          id: "edge-cache", l: "キャッシュ", ly: "L7",
          r: "オリジンのファイルの写しを、決められた時間だけ置いておく。HTML も画像も、写しがあれば東京まで行かない。",
          c: [
            { id: "edge-hit", l: "キャッシュヒット", t: false, ly: "L7", d: "要求されたものの新しい写しがキャッシュにあり、元のサーバーに聞かずに返せること。", s: [RFC(9111, "HTTP のキャッシュ")], r: "/ の HTML は写しがあったので、大阪からすぐ返す。" },
            { id: "edge-miss", l: "キャッシュミス", t: false, ly: "L7", d: "要求されたものの写しがない（または古い）ため、元のサーバーまで取りに行くこと。", s: [RFC(9111, "HTTP のキャッシュ"), RFC(9211, "Cache-Status")], r: "新しい画像 hero.jpg は写しがなく、東京の中間キャッシュに聞く。" },
            { id: "edge-age", l: "Age ヘッダー", t: false, ly: "L7", v: "Age: 1200", d: "キャッシュが返す応答に付ける、元のサーバーから受け取ってからの秒数。", s: [RFC(9111, "HTTP のキャッシュ")], r: "写しが20分前のものだと分かる。max-age から引いた残りの時間だけ使える。" },
            { id: "edge-status", l: "Cache-Status", t: false, ly: "L7", v: "Cache-Status: ExampleCDN-OSA; hit", d: "キャッシュが応答をどう扱ったか（hit、または fwd=uri-miss など取りに行った理由）を知らせる HTTP のヘッダー。", s: [RFC(9211, "Cache-Status")], r: "開発者ツールで見ると、どの拠点で当たったか外れたかが分かる。" },
            { id: "edge-stale", l: "stale-if-error", t: false, ly: "L7", d: "元のサーバーがエラーを返したり止まったりしたとき、期限の切れた古い写しを決めた秒数まで返してよいとする Cache-Control の指定。", s: [RFC(5861, "古いキャッシュを使う Cache-Control の拡張")], r: "オリジンが止まっても、古い写しがあればそれで画面を出せる。" },
          ],
        },
        { id: "edge-early", l: "0-RTT の受け入れ", t: false, ly: "L7", d: "サーバーが 0-RTT のデータを受けるかどうかを決めること。受けないときは 1-RTT で送り直させる。HTTP では危ない要求に 425（Too Early）を返せる。", s: [RFC(8470, "HTTP の early data"), RFC(9001, "QUIC での TLS")], r: "GET のような安全な要求だけを 0-RTT で受ける。", rel: ["pc-replay", "pc-safe"] },
        { id: "edge-token", l: "NEW_TOKEN", t: false, ly: "L4", d: "サーバーが次の接続のために渡すトークンを運ぶ QUIC のフレーム。次の Initial に付けると、アドレスの確かめが済んだとみなされ、3倍の制限を早く外せる。", s: [RFC(9000, "QUIC")], r: "ページを出し終えたあとに渡しておき、翌日の接続を速くする。" },
        { id: "edge-goaway", l: "GOAWAY", t: false, ly: "L7", d: "HTTP/3 で、これ以上新しい要求は受けないと相手に知らせるフレーム。受け付け済みの要求は最後まで返してから接続を閉じる。", s: [RFC(9114, "HTTP/3")], r: "エッジサーバーを保守で止める前に送り、ブラウザに別の接続へ移ってもらう。" },
        { id: "edge-purge", l: "キャッシュの削除（パージ）", t: false, ly: "L7", d: "CDN の管理画面や API から、期限の前でもエッジの写しを消させること。消したあとの最初の要求はキャッシュミスになり、オリジンから新しいものを取る。", s: [CF], r: "max-age を1日にしても、画像を差し替えたときはパージですぐ新しいものに替えられる。" },
        { id: "edge-waf", l: "WAF", ly: "L7", r: "CDN のエッジで HTTP の中身を調べ、攻撃の要求はオリジンまで通さない。QUIC でも復号したあとの HTTP を同じように調べる。" },
      ],
    },

    /* ---------------- 東京 ---------------- */
    {
      id: "auth", l: "権威DNS", full: "権威 DNS サーバー（example.jp と CDN）", zone: "dns", col: 0, row: 1, icon: "address-book", t: "権威 DNS サーバー",
      v4: "203.0.113.53", v6: "2001:db8:cd::53",
      r: "example.jp の DNS は CDN の名前を教え、CDN の DNS は利用者の場所に合わせたエッジのアドレスと HTTPS レコードを返す。",
      c: [
        { id: "auth-ns", l: "NSレコード", t: "NS レコード", ly: "L7", v: "example.jp. → ns1.example.jp", r: "リゾルバーはルートと .jp の DNS からこれを教わって、example.jp の権威 DNS にたどり着く。" },
        { id: "auth-cname", l: "CNAMEレコード", t: "CNAME レコード", ly: "L7", v: "www.example.jp. CNAME www.example.jp.cdn.example.com.", r: "サイトの名前を CDN の名前に付け替え、CDN の DNS へ案内する。" },
        { id: "auth-geo", l: "近い拠点を選ぶ答え", t: false, ly: "L7", d: "権威 DNS が、問い合わせてきたリゾルバーのアドレスや ECS のサブネットから利用者の場所を推し量り、近い拠点のアドレスを返すこと。CDN や GSLB が使う。", s: [RFC(7871, "DNS の Client Subnet")], r: "那覇のプロバイダからの問い合わせなので、大阪のエッジ 192.0.2.80（2001:db8:80::80）を返す。", rel: ["res-ecs"] },
        { id: "auth-a", l: "Aレコード", full: "A レコード（CDN の名前）", t: "A レコード", ly: "L7", ip: 4, v: "192.0.2.80", r: "大阪のエッジのアドレス。" },
        { id: "auth-aaaa", l: "AAAAレコード", full: "AAAA レコード（CDN の名前）", t: "AAAA レコード", ly: "L7", ip: 6, v: "2001:db8:80::80", r: "大阪のエッジの IPv6 アドレス。" },
        {
          id: "auth-svcb", l: "HTTPS レコード", full: "HTTPS レコード（SVCB の仲間）", t: false, ly: "L7", v: "IN HTTPS 1 . alpn=\"h3,h2\" ipv4hint=192.0.2.80 ipv6hint=2001:db8:80::80",
          d: "HTTPS のサーバーにつなぐ前に必要な情報（使えるプロトコル・ポート・アドレスのヒントなど）を DNS で知らせるリソースレコード。種類の番号は 65。汎用の形を SVCB（64）という。",
          s: [RFC(9460, "SVCB と HTTPS レコード")],
          r: "alpn に h3 があるので、ブラウザは最初から QUIC でつなげる。Alt-Svc を受け取るための TCP の1往復がいらない。",
          rel: ["pc-alpn", "pc-altsvc"],
          c: [
            { id: "auth-prio", l: "SvcPriority", t: false, ly: "L7", v: "1（ServiceMode）", d: "HTTPS レコードの最初の数。0 は別名を示す AliasMode、1 以上は接続の情報を持つ ServiceMode で、小さい番号ほど先に試す。", s: [RFC(9460, "SVCB と HTTPS レコード")], r: "1 で、続く「.」はこのレコードの名前そのものにつなぐという意味。" },
            { id: "auth-hint", l: "ipv4hint と ipv6hint", t: false, ly: "L7", d: "HTTPS レコードに添えるアドレスのヒント。A や AAAA の答えを待たずに接続を始めるのに使える。", s: [RFC(9460, "SVCB と HTTPS レコード")], r: "A（AAAA）と同じ大阪のエッジのアドレスを入れておく。" },
          ],
        },
        { id: "auth-ttl", l: "TTL（DNS）", full: "TTL（CDN の答え）", ly: "L7", v: "60", r: "CDN の答えは短めにして、拠点が混んだり止まったりしたときにすぐ別の拠点へ案内できるようにする。" },
      ],
    },
    {
      id: "shield", l: "中間キャッシュ", full: "CDN の中間キャッシュ（東京）", zone: "mid", col: 0, row: 1, icon: "server-bolt", t: false,
      v4: "198.51.100.80", v6: "2001:db8:81::80",
      d: "CDN のエッジとオリジンの間に置くもう1段のキャッシュ。全国のエッジのキャッシュミスをここでまとめ、オリジンへの要求を減らす。",
      s: [SHIELD],
      r: "大阪・福岡・札幌などのエッジがここに聞きに来る。ここにもなければ、代表してオリジンに1回だけ取りに行く。",
      c: [
        { id: "mid-collapse", l: "要求のまとめ", t: false, ly: "L7", d: "同じものへの要求が同時に多く来たとき、オリジンへは1つだけ送り、届いた答えを待っていた全員に返すこと。", s: [RFC(9211, "Cache-Status"), SHIELD], r: "新しい画像を全国のエッジが一斉に取りに来ても、オリジンへの要求は1回で済む。" },
        { id: "mid-tcp", l: "TCP", ly: "L4", r: "CDN の中とオリジンへの道は、今も TCP（その上の TLS と HTTP/2 か HTTP/1.1）がふつう。HTTP/3 なのはブラウザとエッジの間だけ。" },
        { id: "mid-reuse", l: "接続の使い回し", t: false, ly: "L4", d: "一度張った TCP と TLS の接続を閉じずに残し、次の要求にも使うこと。HTTP/1.1 の持続的接続や HTTP/2 の多重化で行う。", s: [RFC(9110, "HTTP の意味"), RFC(9113, "HTTP/2")], r: "エッジ〜中間キャッシュ〜オリジンは接続を張りっぱなしにして、毎回のハンドシェイクを省く。" },
      ],
    },
    {
      id: "origin", l: "オリジン", full: "オリジンサーバー（Web サーバー）", zone: "dc", col: 0, row: 1, icon: "server", t: false,
      v4: "192.0.2.10", v6: "2001:db8:443::10",
      d: "CDN が配るファイルの元を持つサーバー。CDN のキャッシュにないときだけ要求が届く。",
      s: [CF],
      r: "www.example.jp の本当の中身を持つ。どれくらいの間写しを置いてよいかを、応答のヘッダーで CDN に指示する。",
      c: [
        { id: "org-web", l: "Webサーバ", ly: "L7", r: "HTML や画像を返す。CDN の後ろにいるので、利用者からの要求の多くはここまで来ない。" },
        { id: "org-tls", l: "TLS", ly: "TLS", r: "中間キャッシュとの間は TCP の上の TLS で暗号化する。CDN が復号したあとも、オリジンまでの道を守る。" },
        {
          id: "org-cc", l: "Cache-Control", t: false, ly: "L7", v: "Cache-Control: public, max-age=86400",
          d: "応答を誰が、どれくらいの間キャッシュしてよいかを指示する HTTP のヘッダー。max-age は新しいとみなす秒数、s-maxage は CDN などの共有キャッシュだけに効く秒数。",
          s: [RFC(9111, "HTTP のキャッシュ")],
          r: "画像は1日置いてよいと指示する。HTML は短くする。",
          c: [{ id: "org-nostore", l: "Cache-Control: no-store", ly: "L7", r: "会員ページのように人ごとに違う応答は no-store にして、CDN に保存させない。" }],
        },
        {
          id: "org-etag", l: "ETag", t: false, ly: "L7", v: "ETag: \"v42\"",
          d: "ファイルの版を表す印。キャッシュは期限が切れたとき If-None-Match にこの印を入れて聞き、変わっていなければ中身なしの 304 をもらって写しを使い続ける。",
          s: [RFC(9110, "HTTP の意味"), RFC(9111, "HTTP のキャッシュ")],
          r: "期限の切れた写しの確かめに使い、変わっていない画像を何度も送らずに済む。",
        },
        { id: "org-status", l: "ステータスコード", ly: "L7", v: "200・304・504", r: "200 は中身つきの成功、304 は変わっていない、504 は CDN がオリジンから答えをもらえなかったことを表す。" },
        { id: "org-fw", l: "ファイアウォール", ly: "L4", r: "オリジンへの TCP 443 は CDN の中間キャッシュのアドレスからだけ通し、CDN を迂回した直接の攻撃を止める。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["resolver", "auth"],
    ["isprt", "ixrt"], ["ixrt", "elb"], ["elb", "edge"], ["edge", "shield"], ["shield", "origin"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "PC を LAN につなぐ。DHCP で 192.168.1.10・デフォルトゲートウェイ・DNS サーバー 198.51.100.53 をもらう（くわしくはシナリオ1）。", path: ["pc", "rt", "pc"], on: ["pc-ipconf", "pc-dhcp", "pc-addr", "pc-gw", "pc-dnsaddr", "rt-dhcpd"] },
    { ip: 6, t: "PC を LAN につなぐ。ルーターの RA でプレフィックス 2001:db8:1::/64 を知り、2001:db8:1::10 を作る（SLAAC）。", path: ["rt", "pc"], on: ["pc-ipconf", "pc-slaac", "pc-addr", "pc-gw", "rt-ra"] },
    { t: "ブラウザに https://www.example.jp/ と入れる。初めてのサイトで、Alt-Svc の記憶もない。スタブリゾルバーが A（IPv6 は AAAA）と HTTPS レコードを続けて問い合わせる。", path: ["pc", "rt", "isprt", "resolver"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["198.51.100.53", "2001:db8:53::53"], ttl: "64", sport: "50001", dport: "53", "問い合わせ": ["www.example.jp の A と HTTPS（65）", "www.example.jp の AAAA と HTTPS（65）"] },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.53", "2001:db8:53::53"], ttl: "63", sport: ["61002", "50001"], dport: "53", note: "IPv4 は NAPT で送信元が書き換わる。IPv6 はアドレスもポートもそのまま。" },
      { seg: ["isprt", "resolver"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:11", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.53", "2001:db8:53::53"], ttl: "62", sport: ["61002", "50001"], dport: "53" },
    ], on: ["pc-stub", "pc-fqdn", "pc-arec", "pc-aaaa", "pc-dnsport", "pc-dnscache", "res-recursive"] },
    { t: "リゾルバーはキャッシュになく、ルート → .jp → example.jp と聞いていく。example.jp の権威 DNS の答えは CNAME で「CDN の名前を聞いて」。続けて CDN の DNS に、ECS で利用者のサブネット 203.0.113.0/24 を添えて聞く。", path: ["resolver", "auth"], on: ["res-iterative", "auth-ns", "auth-cname", "res-ecs", "res-doh"] },
    { ip: 4, t: "CDN の DNS は那覇の利用者には大阪のエッジが近いと判断し、A 192.0.2.80 と HTTPS レコード（1 . alpn=\"h3,h2\" ipv4hint=192.0.2.80）を TTL 60 で返す。", path: ["auth", "resolver"], on: ["auth-geo", "auth-a", "auth-svcb", "auth-prio", "auth-hint", "auth-ttl"] },
    { ip: 6, t: "CDN の DNS は大阪のエッジを選び、AAAA 2001:db8:80::80 と HTTPS レコード（alpn=\"h3,h2\" ipv6hint=2001:db8:80::80）を TTL 60 で返す。", path: ["auth", "resolver"], on: ["auth-geo", "auth-aaaa", "auth-svcb", "auth-prio", "auth-hint", "auth-ttl"] },
    { t: "答えがリゾルバーにキャッシュされ、PC に返る。HTTPS レコードの alpn に h3 があるので、ブラウザは QUIC（UDP 443）でつなぐと決める。通らないときに備え、少し遅らせて TCP も試せるようにしておく。", path: ["resolver", "isprt", "rt", "pc"], on: ["res-cache", "pc-dnscache", "pc-h3", "pc-alpn", "pc-race", "pc-dual", "pc-quic"] },
    { ip: 4, t: "PC が Initial パケットを送る。ロングヘッダーに版1と乱数の宛先 CID、CRYPTO フレームに ClientHello（SNI・ALPN h3・key_share・トランスポートパラメーター）、PADDING で 1200 バイトに詰める。ルーターは UDP も NAPT で書き換える。", path: ["pc", "rt", "isprt", "ixrt", "elb"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443", "QUIC": "Initial（ロングヘッダー、版 0x00000001）", "宛先CID": "c1c2c3c4c5c6c7c8", "UDPの中身": "1200 バイト（PADDING 込み）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "61001", dport: "443", "QUIC": "Initial（ロングヘッダー、版 0x00000001）", "宛先CID": "c1c2c3c4c5c6c7c8", note: "NAPT は UDP でも送信元の IP とポートを書き換える。QUIC の中身（CID）には手を付けない。" },
      { seg: ["isprt", "elb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:61", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "57", sport: "61001", dport: "443", "QUIC": "Initial（ロングヘッダー、版 0x00000001）", "宛先CID": "c1c2c3c4c5c6c7c8", note: "海底ケーブルと基幹回線のルーター、大阪の IX を通る間に、TTL はその台数だけ減っている。" },
    ], on: ["pc-1rtt", "pc-initial", "pc-version", "pc-pad1200", "pc-crypto", "pc-cid", "pc-tlsinquic", "pc-tparams", "pc-sni", "pc-ecdh", "pc-udp", "pc-wellknown", "pc-ephemeral", "pc-encap", "pc-ip4hdr", "rt-napt", "rt-global", "rt-udpmap", "rt-ttl", "rt-spi"] },
    { ip: 6, t: "PC が Initial パケットを送る。中身は IPv4 と同じ。IPv6 では NAPT がなく、送信元 2001:db8:1::10:50000 のまま大阪まで進む。", path: ["pc", "rt", "isprt", "ixrt", "elb"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443", "QUIC": "Initial（ロングヘッダー、版 0x00000001）", "宛先CID": "c1c2c3c4c5c6c7c8", "UDPの中身": "1200 バイト（PADDING 込み）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "443", "QUIC": "Initial（ロングヘッダー、版 0x00000001）", "宛先CID": "c1c2c3c4c5c6c7c8", note: "変わるのは MAC とホップリミットだけ。ルーターのファイアウォールは出ていく流れを覚える。" },
      { seg: ["isprt", "elb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:61", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "57", sport: "50000", dport: "443", "QUIC": "Initial（ロングヘッダー、版 0x00000001）", "宛先CID": "c1c2c3c4c5c6c7c8", note: "途中のルーターの数だけホップリミットが減る。" },
    ], on: ["pc-1rtt", "pc-initial", "pc-version", "pc-pad1200", "pc-crypto", "pc-cid", "pc-tlsinquic", "pc-tparams", "pc-sni", "pc-ecdh", "pc-udp", "pc-wellknown", "pc-ephemeral", "pc-encap", "pc-ip6hdr", "rt-ttl", "rt-spi"] },
    { t: "那覇から海底ケーブルで九州へ渡り、基幹回線で大阪へ。プロバイダは IX でピアリングしている CDN の経路を BGP で選ぶ。宛先の VIP は Anycast で、近い大阪の拠点が受け取る。", path: ["isprt", "ixrt", "elb"], on: ["isp-cable", "isp-edge", "isp-hop", "isp-bgp", "isp-assign", "ix-peer", "ix-as", "elb-vip", "pc-rtt"] },
    { t: "拠点のルーターが ECMP でロードバランサーへ分け、ロードバランサーは宛先 CID から送り先のエッジサーバーを決める。MAC だけを付け替え、IP とポートは書き換えない。", path: ["elb", "edge"], pk: [
      { seg: ["isprt", "elb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:61", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "57", sport: ["61001", "50000"], dport: "443", "宛先CID": "c1c2c3c4c5c6c7c8" },
      { seg: ["elb", "edge"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:40", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "57", sport: ["61001", "50000"], dport: "443", "宛先CID": "c1c2c3c4c5c6c7c8", note: "エッジサーバーも VIP を持っているので、宛先 IP はそのまま。変わるのは MAC だけ。" },
    ], on: ["elb-ecmp", "elb-cidroute", "elb-vip", "pc-cid", "elb-hc", "elb-flood"] },
    { t: "エッジは SNI の www.example.jp で証明書を選び、Initial（ServerHello）と Handshake（証明書・CertificateVerify・Finished）を返す。アドレスを確かめるまでは受け取った量の3倍（3600 バイト）までしか送らない。", path: ["edge", "elb", "ixrt", "isprt", "rt", "pc"], on: ["edge-cert", "edge-amp", "pc-handshake", "pc-crypto", "pc-pad1200", "pc-ecdh", "pc-pfs", "elb-retry"] },
    { t: "PC は key_share から鍵を計算し、証明書の名前・署名・期限を確かめて Finished を返す。同じ往復のうちに、ショートヘッダーの 1-RTT パケットで GET / を送る（つなぎ始めから1往復で要求まで）。", path: ["pc", "rt", "isprt", "ixrt", "elb", "edge"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "64", sport: "50000", dport: "443", "QUIC": "1-RTT（ショートヘッダー）", "宛先CID": "e5e6e7e8e9eaebec（エッジが選んだ）", "ストリーム": "ID 0：HEADERS（GET /）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "63", sport: ["61001", "50000"], dport: "443", "QUIC": "1-RTT（ショートヘッダー）", "宛先CID": "e5e6e7e8e9eaebec（エッジが選んだ）", note: "パケット番号もヘッダー保護で隠れ、外から読めるのは宛先 CID とスピンビットくらい。" },
      { seg: ["elb", "edge"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:40", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "57", sport: ["61001", "50000"], dport: "443", "宛先CID": "e5e6e7e8e9eaebec（エッジが選んだ）", note: "宛先 CID が変わっても、エッジが自分の印を埋めた CID なので、ロードバランサーは同じエッジへ送る。" },
    ], on: ["pc-certverify", "pc-rootcert", "pc-short", "pc-aead", "pc-hp", "pc-spin", "pc-h3frame", "pc-qpack", "pc-control", "pc-settings", "pc-get", "pc-streamid", "pc-rtt", "pc-sym", "pc-ossify"] },
    { t: "/ の HTML はエッジのキャッシュにあった（キャッシュヒット）。HEADERS（200・Age: 1200・Cache-Status: hit・Alt-Svc）と DATA で返す。IPv4 は家のルーターが宛先を PC に戻す。", path: ["edge", "elb", "ixrt", "isprt", "rt", "pc"], pk: [
      { seg: ["edge", "isprt"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:50", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "64", sport: "443", dport: ["61001", "50000"], "QUIC": "1-RTT（ショートヘッダー）", "宛先CID": "a1a2a3a4a5a6a7a8（PC が選んだ）", "ストリーム": "ID 0：HEADERS（200）＋ DATA（HTML）", note: "エッジサーバーは VIP を送信元にして返す。PC から見れば、相手はずっと 192.0.2.80（2001:db8:80::80）。" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "58", sport: "443", dport: ["61001", "50000"], "宛先CID": "a1a2a3a4a5a6a7a8（PC が選んだ）" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["192.168.1.10", "2001:db8:1::10"], ttl: "57", sport: "443", dport: "50000", "宛先CID": "a1a2a3a4a5a6a7a8（PC が選んだ）", note: "IPv4 はルーターが UDP の変換表を見て、宛先を 192.168.1.10:50000 に戻す。" },
    ], on: ["edge-cache", "edge-hit", "edge-age", "edge-status", "pc-altsvc", "pc-ma", "org-status", "rt-udpmap"] },
    { t: "HTML を読んだブラウザが、CSS・JavaScript・画像など20個を同じ接続の別々のストリーム（ID 4・8・12…）で一度に要求する。多重化は HTTP/2 と同じだが、TCP 1本の順番には縛られない。", path: ["pc", "rt", "isprt", "ixrt", "elb", "edge"], on: ["pc-stream", "pc-streamid", "pc-h2", "pc-flow", "pc-qpack", "pc-h3frame", "pc-priority"] },
    { t: "新しい画像 hero.jpg は大阪のキャッシュにない（キャッシュミス）。エッジは東京の中間キャッシュに聞き、そこにもないので、中間キャッシュが代表してオリジンへ取りに行く。この区間は張りっぱなしの TCP と TLS の上の HTTP/2。", path: ["edge", "shield", "origin"], on: ["edge-miss", "mid-collapse", "mid-tcp", "mid-reuse", "org-tls", "org-fw", "org-web"] },
    { t: "オリジンが 200・Cache-Control: public, max-age=86400・ETag で画像を返す。中間キャッシュとエッジがそれぞれ写しを保存し、エッジは QUIC のストリーム 8 で PC へ送る。", path: ["origin", "shield", "edge", "elb", "ixrt", "isprt", "rt", "pc"], on: ["org-cc", "org-etag", "org-status", "org-nostore", "edge-cache", "edge-status", "edge-cdn", "edge-purge"] },
    { t: "那覇〜大阪の途中で、ストリーム 8（画像）のデータを入れたパケット 1027 が1つ落ちる。待たされるのはストリーム 8 だけで、届いている CSS や JavaScript はすぐ使える（ヘッドオブラインブロッキングが起きない）。", path: ["edge", "elb", "ixrt", "isprt", "rt", "pc"], on: ["pc-loss", "pc-hol", "pc-stream", "pc-h2"] },
    { t: "PC の ACK フレームで 1027 の抜けを知ったエッジは、その中のストリーム 8 のデータを新しいパケット番号 1043 に入れて送り直す。輻輳制御で、送る量も減らす。", path: ["pc", "rt", "isprt", "ixrt", "elb", "edge", "elb", "ixrt", "isprt", "rt", "pc"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "64", sport: "50000", dport: "443", "宛先CID": "e5e6e7e8e9eaebec", "フレーム": "ACK（〜1026、1028〜1030）", note: "PC は受け取った番号の範囲を返す。1027 だけが抜けている。" },
      { seg: ["edge", "isprt"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:50", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "64", sport: "443", dport: ["61001", "50000"], "宛先CID": "a1a2a3a4a5a6a7a8", "パケット番号": "1043（落ちたのは 1027）", "フレーム": "STREAM（ID 8、オフセット 24000〜）", note: "TCP と違い同じ番号で送り直さない。中身のフレームを新しいパケットに入れる。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["192.168.1.10", "2001:db8:1::10"], ttl: "57", sport: "443", dport: "50000", "パケット番号": "1043（落ちたのは 1027）", "フレーム": "STREAM（ID 8、オフセット 24000〜）" },
    ], on: ["pc-ack", "pc-pn", "pc-pto", "pc-cc", "pc-slowstart", "pc-loss", "pc-ecn"] },
    { t: "ページが出そろう。エッジは次の接続のために NewSessionTicket（0-RTT 可）と NEW_TOKEN を渡しておく。しばらく何もしないと、アイドルタイムアウトで接続を閉じる。", path: ["edge", "elb", "ixrt", "isprt", "rt", "pc"], on: ["pc-ticket", "pc-psk", "edge-token", "pc-idle", "pc-keyphase", "edge-goaway", "edge-waf"] },
    { ip: 4, t: "動画を見ている途中、家のルーターの UDP の変換表が消え、次のパケットは送信元ポート 61050 で出ていく。宛先 CID は同じなので、ロードバランサーは同じエッジへ送り、エッジは PATH_CHALLENGE で新しい道を確かめて接続を続ける。", path: ["pc", "rt", "isprt", "ixrt", "elb", "edge"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443", "宛先CID": "e5e6e7e8e9eaebec" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "61050", dport: "443", "宛先CID": "e5e6e7e8e9eaebec", note: "変換表が消えたので、NAPT は新しいポート 61050 を割り当てた。TCP なら接続が切れるところ。" },
      { seg: ["elb", "edge"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:40", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "57", sport: "61050", dport: "443", "宛先CID": "e5e6e7e8e9eaebec", note: "4つ組は変わったが CID は同じ。ロードバランサーは CID で同じエッジサーバーへ送る。" },
    ], on: ["rt-udpmap", "rt-napt", "pc-migration", "pc-pathchal", "pc-cid", "elb-cidroute", "pc-reset"] },
    { t: "翌日、同じページを開く。HTTPS レコード（または Alt-Svc）とセッションチケットが残っているので、Initial と同じ往復に 0-RTT パケットで GET / を入れて送り、NEW_TOKEN のトークンも付ける。", path: ["pc", "rt", "isprt", "ixrt", "elb", "edge"], on: ["pc-0rtt", "pc-ticket", "pc-psk", "pc-altsvc", "pc-ma", "edge-token", "pc-dnscache"] },
    { t: "エッジは 0-RTT を受け付ける。GET のような安全な要求なので、リプレイされても困らない。キャッシュの写しを返し、ページは前の日よりさらに1往復早く出る。", path: ["edge", "elb", "ixrt", "isprt", "rt", "pc"], on: ["edge-early", "pc-replay", "pc-safe", "edge-hit"] },
  ],

  faults: [
    {
      id: "udp-blocked", l: "UDP 443 が止められて QUIC が通らない",
      after: 7,
      at: "rt",
      steps: [
        { t: "家のルーター（会社なら境界のファイアウォール）のフィルターが、外向きの UDP 443 を止める設定になっていた。Initial は捨てられ、エッジには届かない。", path: ["pc", "rt"], on: ["pc-initial", "pc-wellknown", "rt-spi"] },
        { t: "返事がないので、ブラウザは PTO ごとに Initial を送り直す。並行して始めた TCP 443 の接続は通り、TCP の上の TLS で ALPN h2 に決まる。", path: ["pc", "rt", "isprt", "ixrt", "elb", "edge"], on: ["pc-pto", "pc-race", "pc-h2", "pc-alpn", "mid-tcp"] },
        { t: "ページは HTTP/2 で開くが、TCP と TLS で往復が1回増え、パケットが落ちると全部のストリームが待たされる。利用者には「なんとなく遅い」としか見えず、エラーは出ない。", path: ["pc"], on: ["pc-hol", "pc-h2", "pc-rtt"] },
      ],
      check: "ブラウザの開発者ツールの Network で Protocol 列が h3 でなく h2 になっていないかを見る。curl --http3-only -I https://www.example.jp/ が失敗し --http2 では通るなら、途中のファイアウォールで UDP 443 の許可を確かめる。",
    },
    {
      id: "cert-name", l: "エッジの証明書に www.example.jp がない",
      after: 11,
      at: "edge",
      steps: [
        { t: "CDN へ切り替えたとき、www.example.jp の証明書をエッジに登録し忘れていた。エッジは SNI に合う証明書がないので、CDN 共通の *.cdn.example.com の証明書を Handshake パケットで返す。", path: ["edge", "elb", "ixrt", "isprt", "rt", "pc"], on: ["edge-cert", "pc-sni", "pc-handshake"] },
        { t: "PC は証明書の SAN に www.example.jp がないので検証に失敗し、TLS のアラート（bad_certificate）を CONNECTION_CLOSE に入れて接続を閉じる。TCP の HTTP/2 で試しても同じ証明書が返る。", path: ["pc", "rt", "isprt", "ixrt", "elb", "edge"], on: ["pc-certverify", "pc-rootcert", "pc-tlsinquic", "pc-race"] },
        { t: "ブラウザは「この接続ではプライバシーが保護されません」（NET::ERR_CERT_COMMON_NAME_INVALID）と出し、ページを開かない。", path: ["pc"], on: ["pc-certverify"] },
      ],
      check: "openssl s_client -connect 192.0.2.80:443 -servername www.example.jp で返る証明書の SAN を見る（QUIC なら curl --http3-only -v でも見られる）。CDN の管理画面で、そのドメインの証明書が配備済みかを確かめる。",
    },
    {
      id: "origin-down", l: "オリジンが止まり、キャッシュミスが 504 になる",
      after: 15,
      at: "origin",
      steps: [
        { t: "hero.jpg はキャッシュミスなので、エッジは中間キャッシュへ、中間キャッシュはオリジンへ取りに行く。ところがオリジンのサーバーが止まっていて、TCP の SYN に返事がない。", path: ["edge", "shield", "origin"], on: ["edge-miss", "mid-tcp", "org-web"] },
        { t: "中間キャッシュは決めた時間待ってあきらめる。古い写しがあれば stale-if-error でそれを返せるが、新しい画像なので写しがない。エッジは 504（Gateway Timeout）を返す。", path: ["shield", "edge", "elb", "ixrt", "isprt", "rt", "pc"], on: ["edge-stale", "org-status", "edge-status"] },
        { t: "HTML や CSS はキャッシュから出るのでページの枠は表示されるが、hero.jpg のところだけ画像が壊れた印になる。QUIC の接続そのものは正常に続いている。", path: ["pc"], on: ["edge-hit", "pc-stream"] },
      ],
      check: "curl -sI --http3-only https://www.example.jp/img/hero.jpg で 504 と Cache-Status の fwd=uri-miss を確かめる。キャッシュにあるファイルは開けるならオリジン側の障害なので、オリジンの死活監視とファイアウォールの許可（中間キャッシュのアドレス）を見る。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "次に受け取る機器の MAC。PC が送るときはルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送り出す機器の MAC。ルーターを越えるたびに付け替わる。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。ふつう 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度と混雑の印。QUIC は ECN の印を ACK で返して輻輳制御に使える。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。Initial なら 20＋8＋1200＝1228。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。QUIC は DF を立てて送る。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。"],
        ["プロトコル", 8, "中身の種類。UDP は 17。QUIC は UDP の中なので、IP から見ればただの UDP。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL や NAPT で書き換えるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "PC の 192.168.1.10。家のルーターを出ると 203.0.113.5 に変わる。"], ["宛先IPアドレス", 32, "大阪のエッジの 192.0.2.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度と混雑の印。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。"],
        ["送信元IPアドレス", 128, "PC の 2001:db8:1::10。NAPT がないので端から端まで変わらない。"], ["宛先IPアドレス", 128, "大阪のエッジの 2001:db8:80::80。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "ブラウザが選んだ番号（50000）。IPv4 では NAPT で 61001 などに替わる。"], ["宛先ポート", 16, "443（HTTPS を UDP で）。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。Initial なら 8＋1200＝1208。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    qlong: {
      title: "QUIC のロングヘッダー（Initial）", src: [RFC(9000, "QUIC"), RFC(8999, "QUIC の版によらない性質")],
      fields: [
        ["ヘッダー形式", 1, "1 ならロングヘッダー。接続を作る間（Initial・0-RTT・Handshake・Retry）に使う。"],
        ["固定ビット", 1, "1。ほかのプロトコルと見分けるための印。"],
        ["パケットの種類", 2, "0 Initial、1 0-RTT、2 Handshake、3 Retry。"],
        ["種類ごとのビット", 4, "Initial では予約2ビットとパケット番号の長さ2ビット（ヘッダー保護で隠す）。"],
        ["版", 32, "0x00000001（QUIC 版1）。"],
        ["宛先CIDの長さ", 8, "宛先コネクション ID のバイト数（版1では20まで）。"],
        ["宛先コネクションID", 0, "0〜160ビット。最初の Initial ではブラウザが選んだ8バイト以上の乱数。"],
        ["送信元CIDの長さ", 8, "送信元コネクション ID のバイト数。"],
        ["送信元コネクションID", 0, "0〜160ビット。相手に「こちら宛てはこの CID で」と知らせる。"],
        ["トークンの長さ", 0, "可変長の整数。Retry や NEW_TOKEN でもらったトークンがなければ 0。"],
        ["トークン", 0, "アドレスの確かめに使うトークン。"],
        ["長さ", 0, "可変長の整数。パケット番号と中身を合わせたバイト数。"],
        ["パケット番号", 0, "8〜32ビット。ヘッダー保護で隠す。"],
        ["中身", 0, "AEAD で暗号化したフレーム（CRYPTO・ACK・PADDING など）。"],
      ],
    },
    qshort: {
      title: "QUIC のショートヘッダー（1-RTT）", src: [RFC(9000, "QUIC"), RFC(9001, "QUIC での TLS")],
      fields: [
        ["ヘッダー形式", 1, "0 ならショートヘッダー。ハンドシェイクのあとのデータはすべてこの形。"],
        ["固定ビット", 1, "1。"],
        ["スピンビット", 1, "往復ごとに 0 と 1 が入れ替わる。途中の機器が RTT を測る手がかり。"],
        ["予約ビット", 2, "0。ヘッダー保護で隠す。"],
        ["鍵の段階（Key Phase）", 1, "鍵を更新するたびに反転する。ヘッダー保護で隠す。"],
        ["パケット番号の長さ", 2, "パケット番号のバイト数から1を引いた値。ヘッダー保護で隠す。"],
        ["宛先コネクションID", 0, "長さは接続のときに決めた値なので、長さの欄はない。ロードバランサーはここを見て振り分ける。"],
        ["パケット番号", 0, "8〜32ビット。送り直しでも新しい番号を付ける。ヘッダー保護で隠す。"],
        ["中身", 0, "AEAD で暗号化したフレーム（STREAM・ACK・MAX_DATA など）。"],
      ],
    },
    h3: {
      title: "HTTP/3 のフレーム", src: [RFC(9114, "HTTP/3"), RFC(9000, "QUIC")],
      fields: [
        ["種類", 0, "可変長の整数（1〜8バイト）。0x00 DATA、0x01 HEADERS、0x04 SETTINGS、0x07 GOAWAY など。"],
        ["長さ", 0, "可変長の整数。後ろの中身のバイト数。"],
        ["中身", 0, "HEADERS なら QPACK で圧縮したヘッダー（:method GET など）、DATA なら HTML や画像のデータ。"],
      ],
    },
  },
};
