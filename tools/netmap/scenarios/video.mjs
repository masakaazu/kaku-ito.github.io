/*
  シナリオ7：テレビ（PC）の動画アプリで、動画配信サービスの動画を見る

  書き方（build.mjs が common/netmap/video.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp・example.com）を使う。
  プレイリストの例は RFC 8216（HLS）の書き方に合わせた架空のもの。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CF = (page, title) => ({ label: `AWS「${title}」（Amazon CloudFront 開発者ガイド）`, href: `https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/${page}.html` });
const EME = { label: "W3C「Encrypted Media Extensions」", href: "https://www.w3.org/TR/encrypted-media-2/" };
const CENC = { label: "W3C「ISO Common Encryption ('cenc') Protection Scheme for ISO Base Media File Format Stream Format」", href: "https://www.w3.org/TR/eme-stream-mp4/" };
const CMAF = { label: "MPEG「MPEG-A Part 19：Common Media Application Format（CMAF）」", href: "https://www.mpeg.org/standards/MPEG-A/19/" };
const APPLE_HLS = { label: "Apple「HLS Authoring Specification for Apple Devices」", href: "https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices" };
const FPS = { label: "Apple「FairPlay Streaming」", href: "https://developer.apple.com/streaming/fps/" };
const WV = { label: "Google「Widevine」", href: "https://developers.google.com/widevine" };
const DASH = { label: "MPEG「MPEG-DASH Part 1：Media presentation description and segment formats」", href: "https://www.mpeg.org/standards/MPEG-DASH/1/" };
const BOLA = { label: "Spiteri ほか「BOLA: Near-Optimal Bitrate Adaptation for Online Videos」（arXiv:1601.06748）", href: "https://arxiv.org/abs/1601.06748" };

export default {
  id: "video",
  order: 7,
  title: "動画配信サービスで動画を見る",
  lead: "那覇の家のテレビで動画アプリを開いてから、近くの CDN（大阪）から映像の断片を受け取り、DRM の鍵で復号して再生し続けるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "edge", label: "CDN のエッジ拠点", place: "osaka", line: 0 },
    { id: "net", label: "インターネット（IX と DNS）", place: "tokyo", line: 0 },
    { id: "dc", label: "動画配信サービスのデータセンター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、CDN のエッジは大阪、IX と配信元のデータセンターは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "osaka", label: "大阪", sub: "CDN のエッジサーバー", lon: 135.5, lat: 34.69, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・DNS・配信元", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道（那覇→大阪は海底ケーブルと基幹回線の前半、大阪→東京は後半）
    routes: [
      { from: "okinawa", to: "osaka", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69]] },
      { from: "osaka", to: "tokyo", pts: [[135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(8216, "HLS"), RFC(9110, "HTTP の意味"), RFC(9111, "HTTP キャッシュ"), RFC(9113, "HTTP/2"),
    RFC(8446, "TLS 1.3"), RFC(6066, "TLS の拡張"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    RFC(9114, "HTTP/3"), RFC(9000, "QUIC"), RFC(7301, "ALPN"), RFC(7838, "Alt-Svc"), RFC(4271, "BGP-4"), RFC(1034, "DNS の考え方"), RFC(7871, "EDNS Client Subnet"), RFC(3022, "NAPT"), RFC(4861, "IPv6 の近隣探索"),
    EME, CENC, CMAF, DASH, APPLE_HLS, FPS, WV, BOLA, CF("Introduction", "Amazon CloudFront とは何ですか?"),
    CF("controlling-the-cache-key", "ポリシーを使用してキャッシュキーを制御する"), CF("origin-shield", "Amazon CloudFront Origin Shield の使用"),
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "tv", l: "テレビ/PC", full: "テレビ・PC（動画アプリ）", zone: "home", col: 0, row: 1, icon: "device-tv", t: false,
      d: "動画アプリやブラウザで動画を見る利用者の機器。アプリの中の動画プレーヤーが HTTP のクライアントになり、映像の断片を順に取ってきて再生する。",
      s: [RFC(8216, "HLS")],
      r: "このシナリオの出発点。Wi-Fi で家の LAN につなぎ、動画アプリで作品を選んで再生を押す。",
      c: [
        {
          id: "tv-wifi", l: "Wi-Fi 6", ly: "L2",
          r: "テレビはホームルーターの無線 LAN に Wi-Fi でつながる。動画は量が多いので、電波の強さが画質に効く。",
          rel: ["rt-ap"],
          c: [
            { id: "tv-ssid", l: "SSID", ly: "L2", v: "home-example", r: "つなぐ無線 LAN の名前。テレビの設定画面で選ぶ。" },
            { id: "tv-wpa3", l: "WPA3", ly: "L2", r: "テレビとアクセスポイントの間の電波を暗号化する。ここで暗号を解くのは無線の区間だけ。" },
          ],
        },
        {
          id: "tv-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(791, "IPv4"), RFC(4861, "IPv6 の近隣探索")],
          r: "IPv4 は DHCP、IPv6 は RA でもらう（くわしくはシナリオ1）。",
          c: [
            { id: "tv-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.1.20", r: "家の中だけのアドレス。外へ出るときはルーターの NAPT で置き換わる。", rel: ["rt-napt"] },
            { id: "tv-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::20", r: "IPv6 ではテレビ自身がインターネットで通じるアドレスを持つ。" },
            { id: "tv-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "家の外へのパケットはすべてホームルーターに渡す。" },
            { id: "tv-dhcp", l: "DHCP", ly: "L7", ip: 4, r: "IPv4 のアドレス・ゲートウェイ・DNS の問い合わせ先は、ホームルーターの DHCP サーバーからもらう。", rel: ["tv-private"] },
            { id: "tv-ra", l: "RA", full: "RA（ルーター広告）", t: "ルーター広告", ly: "L3", ip: 6, r: "ルーターが知らせるプレフィックス 2001:db8:1::/64 から、テレビが自分のアドレスを作る。", rel: ["tv-gua"] },
          ],
        },
        {
          id: "tv-stub", l: "スタブリゾルバー", ly: "L7",
          r: "動画を配る名前 video.example.jp の IP アドレスを、プロバイダのリゾルバーに丸ごと頼んで調べる。",
          rel: ["rt-dnsfwd", "resolver"],
          c: [
            { id: "tv-cname", l: "CNAMEレコード", ly: "L7", v: "video.example.jp. → video.example.jp.cdn.example.com.", r: "答えには CNAME が付いてくる。動画の名前は CDN 会社の名前の別名になっている。", rel: ["auth-cname"] },
            { id: "tv-a", l: "Aレコード", ly: "L7", ip: 4, v: "198.51.100.10（大阪のエッジ）", r: "最後に届く IPv4 アドレスは、CDN の DNS が選んだ近くのエッジのもの。", rel: ["gslb-a"] },
            { id: "tv-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "2001:db8:cd::10（大阪のエッジ）", r: "IPv6 でも同じく、近くのエッジのアドレスが返る。", rel: ["gslb-aaaa"] },
          ],
        },
        {
          id: "tv-player", l: "動画プレーヤー", full: "動画プレーヤー（HLS のクライアント）", t: false, ly: "L7",
          d: "プレイリストを読み、映像の断片（セグメント）を HTTP で順に取ってきて、ためながら再生する部品。HLS ではプレイリストの書き方が RFC 8216 で決まっている。",
          s: [RFC(8216, "HLS")],
          r: "プレイリスト → 鍵 → セグメントの順に取りに行き、回線の速さに合わせて画質を切り替える。",
          c: [
            {
              id: "tv-stream", l: "ストリーミング", ly: "L7", r: "ファイル全部を落としてから見るのではなく、数秒分ずつ受け取りながら再生する。",
              c: [
                {
                  id: "tv-hls", l: "HLS", full: "HLS（HTTP Live Streaming）", t: false, ly: "L7",
                  d: "Apple が作った HTTP によるストリーミングの方式。テキストのプレイリスト（.m3u8）にセグメントの URI を並べ、クライアントがそれを順に GET する。RFC 8216 で決まっている。",
                  s: [RFC(8216, "HLS")],
                  r: "このシナリオのアプリは HLS で見る。特別なサーバーは要らず、普通の Web サーバーや CDN で配れる。",
                  rel: ["tv-master", "tv-dash"],
                },
                {
                  id: "tv-dash", l: "MPEG-DASH", t: false, ly: "L7",
                  d: "MPEG が国際規格（ISO/IEC 23009-1）にした HTTP によるストリーミングの方式。版やセグメントの一覧を XML の MPD（Media Presentation Description）に書く。考え方は HLS と同じ。",
                  s: [DASH],
                  r: "Android やブラウザのアプリは DASH で見ることも多い。セグメントは CMAF にしておけば HLS と共通にできる。",
                  rel: ["org-cmaf"],
                },
              ],
            },
            {
              id: "tv-master", l: "マスタープレイリスト", t: false, ly: "L7", v: "master.m3u8",
              d: "同じ作品を画質ごとに作った版（バリアント）の一覧。版ごとに必要な帯域・解像度・コーデックと、版ごとのプレイリストの場所を書く。RFC 8216 の呼び名は Master Playlist（改訂中の版では Multivariant Playlist）。",
              s: [RFC(8216, "HLS")],
              r: "最初に取るファイル。ここから、どの画質の版を見るかを選ぶ。",
              rel: ["tv-abr"],
              c: [
                {
                  id: "tv-streaminf", l: "EXT-X-STREAM-INF", t: false, ly: "L7", v: "#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,CODECS=\"avc1.640028,mp4a.40.2\"",
                  d: "マスタープレイリストで、1つのバリアントの性質（最大の帯域 BANDWIDTH・解像度・コーデックなど）を書くタグ。次の行にその版のプレイリストの URI を書く。",
                  s: [RFC(8216, "HLS")],
                  r: "プレーヤーはこの行を見て、今の回線で見られる版を選ぶ。",
                },
                { id: "tv-bitrate", l: "ビットレート", ly: "L7", v: "例：0.8・3・6 Mbps の3段", r: "画質ごとの1秒あたりのデータ量。高いほどきれいだが、回線に余裕が要る。", rel: ["org-ladder"] },
                {
                  id: "tv-codec", l: "コーデック", ly: "L7", v: "avc1（H.264）・hvc1（H.265）",
                  r: "テレビが解ける圧縮方式の版だけを選ぶ。",
                  c: [
                    { id: "tv-h264", l: "H.264", ly: "L7", r: "ほとんどの機器が解ける、いちばん広く使われる方式。" },
                    { id: "tv-h265", l: "H.265", ly: "L7", r: "H.264 より同じ画質で小さくできる。4K の版などに使う。" },
                  ],
                },
              ],
            },
            {
              id: "tv-media", l: "メディアプレイリスト", t: false, ly: "L7", v: "1080p/index.m3u8",
              d: "1つのバリアントについて、セグメントの URI と長さを再生順に並べたファイル。暗号化されていれば鍵の取り方も書く。",
              s: [RFC(8216, "HLS")],
              r: "選んだ画質の版のセグメントを、上から順に取りに行く。",
              c: [
                { id: "tv-extinf", l: "EXTINF", t: false, ly: "L7", v: "#EXTINF:6.0,\nseg_00001.m4s", d: "メディアプレイリストで、次の行のセグメントの再生時間（秒）を書くタグ。", s: [RFC(8216, "HLS")], r: "1つのセグメントは6秒分。6秒見るたびに次を取りに行く。", rel: ["org-segment"] },
                { id: "tv-targetdur", l: "EXT-X-TARGETDURATION", t: false, ly: "L7", v: "#EXT-X-TARGETDURATION:6", d: "メディアプレイリストで、セグメントの長さの上限（秒、整数）を書くタグ。各セグメントの長さは、四捨五入してこの値以下にする。", s: [RFC(8216, "HLS"), APPLE_HLS], r: "Apple の作り方の決まりでは 6秒が目安。ライブなら、プレイリストを読み直す間隔の目安にもなる。" },
                {
                  id: "tv-extkey", l: "EXT-X-KEY", t: false, ly: "L7", v: "#EXT-X-KEY:METHOD=SAMPLE-AES,URI=\"skd://…\",KEYFORMAT=\"com.apple.streamingkeydelivery\"",
                  d: "メディアプレイリストで、続くセグメントの暗号化の方式（METHOD）と、鍵の取り方（URI・KEYFORMAT）を書くタグ。DRM を使うときは KEYFORMAT で DRM の種類を示す。",
                  s: [RFC(8216, "HLS"), FPS],
                  r: "セグメントは暗号化されているので、再生の前にここに書かれた DRM で鍵をもらう必要がある。",
                  rel: ["tv-cdm", "lic"],
                },
                {
                  id: "tv-map", l: "初期化セグメント", full: "初期化セグメント（EXT-X-MAP）", t: false, ly: "L7", v: "#EXT-X-MAP:URI=\"init.mp4\"",
                  d: "fMP4 のセグメントを解くのに要る情報（トラックの種類・コーデックの設定など）だけを入れた先頭のファイル。HLS では EXT-X-MAP タグで場所を示す。",
                  s: [RFC(8216, "HLS"), APPLE_HLS],
                  r: "最初のセグメントの前に一度だけ取る。画質の版を切り替えたら、その版の初期化セグメントを取り直す。",
                  rel: ["org-cmaf"],
                },
              ],
            },
            {
              id: "tv-abr", l: "適応ビットレート", full: "適応ビットレート（ABR）", t: false, ly: "L7",
              d: "受け取る速さや、ためてある量を見ながら、セグメントごとに画質（ビットレート）の版を切り替えて取る方式。止まらずに再生し続けることを優先する。",
              s: [RFC(8216, "HLS"), APPLE_HLS],
              r: "速ければ高い画質の版へ、遅くなれば低い版へ、次のセグメントから切り替える。",
              c: [
                { id: "tv-throughput", l: "スループット", ly: "L4", v: "例：セグメント 4.5MB を 2秒で受信 → 18 Mbps", r: "セグメント1つを取るのにかかった時間から、今の回線の実際の速さを見積もる。" },
                { id: "tv-buffer", l: "バッファリング", ly: "L7", v: "例：先に 30秒分ためる", r: "取ったセグメントをためておき、受信の速さのむらを吸収する。ためた分が尽きると再生が止まる。" },
                { id: "tv-svideo", l: "ストリーミング映像", ly: "L7", r: "数秒ためてから再生するので、多少の遅延やジッターがあっても画は乱れない。会議の映像とはここが違う。" },
                {
                  id: "tv-abr-rate", l: "スループット方式", full: "スループット方式の ABR", t: false, ly: "L7",
                  d: "最近のセグメントの受信の速さから次の帯域を見積もり、それより低いビットレートの版を選ぶ ABR の考え方。速さの変化にすぐ反応するが、見積もりが外れると止まりやすい。",
                  s: [BOLA],
                  r: "18 Mbps 出ているので、少し余裕をみても 6 Mbps の版に上げられると判断する。",
                  rel: ["tv-throughput"],
                },
                {
                  id: "tv-abr-buf", l: "バッファ方式", full: "バッファ方式の ABR（BOLA など）", t: false, ly: "L7",
                  d: "ためてある量（バッファの秒数）を主な手がかりに版を選ぶ ABR の考え方。たまっていれば高い版、減ってきたら低い版を選ぶ。BOLA は帯域を予測せずに選ぶ方式の例。",
                  s: [BOLA],
                  r: "混んでためた分が減り始めたら、空になる前に低い版へ下げる。実際のプレーヤーは両方の方式を組み合わせることが多い。",
                  rel: ["tv-buffer"],
                },
                {
                  id: "tv-rebuf", l: "リバッファリング", full: "リバッファリング（再生の中断）", t: false, ly: "L7",
                  d: "ためておいた分を使い切って再生が止まり、またためるまでくるくる回る表示で待つこと。ABR は画質を上げることと、これを避けることの釣り合いを取る。",
                  s: [BOLA],
                  r: "視聴者がいちばん嫌う止まり方。この例では早めに画質を下げて避ける。",
                },
              ],
            },
          ],
        },
        {
          id: "tv-tcp", l: "TCP", ly: "L4",
          r: "プレイリストもセグメントも HTTP なので、エッジサーバーと TCP の接続を作ってその上で受け取る。",
          rel: ["edge"],
          c: [
            {
              id: "tv-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で接続を作る。エッジが近いほど、この往復が早く済む。",
              c: [
                { id: "tv-rtt", l: "RTT", ly: "L4", v: "例：那覇〜大阪で数十ミリ秒", r: "接続を作るにも TLS を結ぶにも往復が要るので、RTT の短い近くのエッジから配るほど再生が早く始まる。" },
                { id: "tv-mss", l: "MSS", ly: "L4", v: "1460 バイト（IPv4）・1440 バイト（IPv6）", r: "SYN で伝え合う、1つの TCP セグメントに載せるデータの上限。4.5MB のセグメントは約3,000個の TCP セグメントに分かれて届く。", rel: ["tv-mtu"] },
                { id: "tv-mtu", l: "MTU", ly: "L3", v: "1500 バイト", r: "Ethernet で1回に送れる IP パケットの上限。MSS は MTU から IP と TCP のヘッダーを引いた値。" },
              ],
            },
            {
              id: "tv-window", l: "ウィンドウ制御", ly: "L4", r: "ACK を待たずにまとめて受け取れるので、大きなセグメントも速く届く。",
              c: [
                { id: "tv-bdp", l: "帯域遅延積", ly: "L4", v: "例：20 Mbps × 30ms ≒ 75KB", r: "回線を使い切るには、この量を ACK を待たずに送り続ける必要がある。ウィンドウがこれより小さいと速さが頭打ちになる。" },
                { id: "tv-sack", l: "SACK", ly: "L4", r: "途中のパケットが落ちても、届いた部分を受け手が知らせるので、落ちた所だけ送り直せる。" },
                { id: "tv-fastretx", l: "高速再送", ly: "L4", r: "同じ ACK が3回続いたら、タイムアウトを待たずに落ちたセグメントを送り直す。再生を止める待ち時間を減らす。" },
              ],
            },
            {
              id: "tv-cc", l: "輻輳制御", ly: "L4", r: "夜など回線が混むと送る量が減り、スループットが落ちる。プレーヤーはそれを見て画質を下げる。", rel: ["tv-abr"],
              c: [
                { id: "tv-slowstart", l: "スロースタート", ly: "L4", r: "接続を作った直後は少しずつしか送らず、ACK が返るたびに送る量を倍々に増やす。最初のセグメントは少し遅い。" },
                { id: "tv-loss", l: "パケット損失", ly: "L4", r: "混んだルーターでパケットが捨てられると、送り手はそれを混雑の印とみて送る量を減らす。" },
                { id: "tv-cubic", l: "CUBIC", ly: "L4", r: "Linux などで標準の、パケット損失を手がかりにする輻輳制御。損失のたびに送る量を減らし、3次関数の形で増やし直す。" },
                { id: "tv-bbr", l: "BBR", ly: "L4", r: "損失ではなく、測った帯域と RTT から送る量を決める輻輳制御。動画の配信で使う CDN もある。" },
                { id: "tv-ecn", l: "ECN", ly: "L4", r: "対応したルーターは、捨てる代わりに IP ヘッダーに混雑の印を付ける。受け手が TCP の ECE で知らせ、送り手はパケットを失う前に送る量を減らす。" },
              ],
            },
            { id: "tv-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先はエッジの 443 番。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "tv-udphdr", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけで、順番の管理や再送はしない。", s: [RFC(768, "UDP")], r: "DNS の問い合わせは UDP 53 番を使う。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        {
          id: "tv-tls", l: "HTTPS", ly: "TLS",
          r: "プレイリスト・セグメント・ライセンスの要求は、すべて TLS で暗号化して送る。",
          rel: ["edge-tls"],
          c: [
            { id: "tv-sni", l: "SNI", t: false, ly: "TLS", v: "video.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "エッジは多くの会社のサイトを同じアドレスで配っているので、SNI で video.example.jp の証明書を選ぶ。" },
            {
              id: "tv-tls13", l: "TLS 1.3", ly: "TLS",
              r: "1往復でハンドシェイクを終え、すぐにプレイリストを取りに行ける。",
              c: [
                { id: "tv-kex", l: "鍵交換", full: "鍵交換（TLS 1.3 の (EC)DHE）", t: false, ly: "TLS", v: "ECDHE（X25519 など）", d: "盗み見られても大丈夫なやり方で、クライアントとサーバーが同じ秘密（共通鍵の元）を作る手順。TLS 1.3 では ClientHello と ServerHello の key_share で (EC)DHE の値を送り合う。", s: [RFC(8446, "TLS 1.3")], r: "ClientHello と ServerHello で鍵の材料を交換し、この接続だけの共通鍵を作る。" },
                { id: "tv-pfs", l: "前方秘匿性", ly: "TLS", r: "接続ごとに使い捨ての鍵を作るので、あとでエッジの秘密鍵が漏れても、録られた通信は解けない。" },
                { id: "tv-alpn", l: "ALPN", t: false, ly: "TLS", v: "h2, http/1.1", d: "Application-Layer Protocol Negotiation。TLS のハンドシェイクの中で、その上で使うアプリケーションのプロトコル（HTTP/2 など）を決める拡張。", s: [RFC(7301, "ALPN")], r: "テレビが h2 と http/1.1 を出し、エッジが h2 を選ぶ。往復を増やさずに HTTP/2 に決まる。", rel: ["tv-h2"] },
                { id: "tv-resume", l: "セッション再開", t: false, ly: "TLS", d: "前の TLS 接続でもらった鍵の材料（PSK）を使い、証明書のやり取りを省いて次の接続のハンドシェイクを短く済ませること。TLS 1.3 では NewSessionTicket で受け取る。", s: [RFC(8446, "TLS 1.3")], r: "アプリを開き直したときや別の作品を見るとき、同じエッジとの TLS を早く結び直せる。" },
              ],
            },
            {
              id: "tv-h2", l: "HTTP/2", ly: "L7", r: "1本の接続でプレイリストとセグメントの要求を並べて送れる。6秒ごとの要求のたびに接続を作り直さない。",
              c: [
                { id: "tv-mux", l: "ストリームの多重化", t: false, ly: "L7", d: "HTTP/2 で、1本の接続の中に番号付きのストリームを何本も作り、要求と応答をフレームに分けて混ぜて送ること。前の応答を待たずに次の要求を出せる。", s: [RFC(9113, "HTTP/2")], r: "映像と音声のセグメントや、次のプレイリストを同時に取れる。" },
                { id: "tv-get", l: "GET", ly: "L7", v: "GET /w/123/1080p/seg_00001.m4s?Expires=…&Signature=…", r: "プレイリストもセグメントも GET で取る。署名は URL のクエリに付いている。" },
                { id: "tv-status", l: "ステータスコード", ly: "L7", v: "200（成功）・403（署名が違う・期限切れ）", r: "署名付き URL の期限が切れていると 403 が返り、アプリは視聴 API から URL をもらい直す。", rel: ["edge-token"] },
              ],
            },
            {
              id: "tv-h3", l: "HTTP/3", ly: "L7",
              r: "対応するアプリとエッジなら、TCP の代わりに UDP 443 番の QUIC の上で HTTP を使う。",
              c: [
                { id: "tv-quic", l: "QUIC", ly: "L4", r: "UDP の上で、接続・再送・輻輳制御と TLS 1.3 の暗号化を1つにまとめたもの。接続と暗号化を1往復で済ませる。" },
                { id: "tv-hol", l: "ヘッドオブラインブロッキング", ly: "L4", r: "HTTP/2 は TCP の上なので、パケットが1つ落ちると全部のストリームが待たされる。QUIC はストリームごとに順番を守るので、ほかのストリームは止まらない。", rel: ["tv-mux"] },
                { id: "tv-altsvc", l: "Alt-Svc", t: false, ly: "L7", v: "Alt-Svc: h3=\":443\"; ma=86400", d: "同じ内容を別のプロトコルや場所でも出せることをサーバーが知らせる HTTP のヘッダー。HTTP/3 に対応していることを知らせるのに使う。", s: [RFC(7838, "Alt-Svc"), RFC(9114, "HTTP/3")], r: "エッジが HTTP/2 の応答に付けておくと、テレビは次の接続から HTTP/3 を試せる。" },
              ],
            },
          ],
        },
        {
          id: "tv-cdm", l: "CDM", full: "CDM（コンテンツ復号モジュール）", t: false, ly: "L7",
          d: "Content Decryption Module。DRM の鍵を受け取って暗号化された映像を復号する、機器やブラウザに組み込まれた部品。アプリやページからは鍵が見えない。",
          s: [EME],
          r: "DRM の鍵の要求を作り、もらった鍵で映像を復号する。鍵は CDM の外に出ない。",
          rel: ["lic"],
          c: [
            { id: "tv-eme", l: "EME", full: "EME（Encrypted Media Extensions）", t: false, ly: "L7", d: "ブラウザで DRM 付きの映像を再生するための W3C の API。ページの JavaScript が CDM に鍵の要求を作らせ、ライセンスサーバーとの間を取り次ぐ。", s: [EME], r: "PC のブラウザで見るときは、この API を通して CDM とやり取りする。" },
            { id: "tv-licreq", l: "ライセンス要求", t: false, ly: "L7", d: "CDM が作る、鍵をもらうためのメッセージ。どの鍵がほしいか（鍵 ID）と、CDM を確かめるための情報が入る。アプリはこれをライセンスサーバーへ送るだけで、中身は扱わない。", s: [EME], r: "アプリがアクセストークンを付けて、ライセンスサーバーへ送る。", rel: ["lic-check", "org-kid"] },
            { id: "tv-tee", l: "TEE", ly: "L7", r: "鍵と復号した映像を、OS から切り離した安全な領域で扱う。画面を録画するアプリからも読めない。" },
          ],
        },
        {
          id: "tv-encap", l: "カプセル化", ly: "L2",
          r: "HTTP → TLS → TCP → IP → Wi-Fi のフレームの順に包んで送り出す。",
          c: [
            { id: "tv-frame", l: "Ethernet II フレーム", ly: "L2", r: "テレビとルーターの間は IEEE 802.11 のフレームで運ぶ。ルーターから先の有線の区間はこの形で、ルーターが区間ごとに MAC アドレスを付け替える。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "tv-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 192.168.1.20、宛先は大阪のエッジ 198.51.100.10。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "tv-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:1::20、宛先は大阪のエッジ 2001:db8:cd::10。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ホームルーター（無線LAN 内蔵）", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。無線 LAN のアクセスポイント・DHCP サーバー・NAPT・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "テレビの Wi-Fi の親機で、家の LAN の出口。",
      c: [
        { id: "rt-ap", l: "無線LANアクセスポイント", ly: "L2", r: "テレビの電波を受け、有線側のフレームにして中継する。", rel: ["tv-wifi"] },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.20:50000 ⇔ 203.0.113.5:61001", r: "外へ出るとき送信元をグローバル IP アドレスとポートに書き換え、返事で元に戻す。", rel: ["tv-private"] },
        { id: "rt-ipoe", l: "IPoE", ly: "L3", ip: 6, r: "IPv6 は PPPoE を使わず IPoE でそのまま出る。夜に混みやすい PPPoE の設備を通らないので、動画が止まりにくい。" },
        {
          id: "rt-dnsfwd", l: "DNSの中継", full: "DNS フォワーダー（DNS の中継）", t: false, ly: "L7",
          d: "端末から受けた DNS の問い合わせを、プロバイダのフルサービスリゾルバーへそのまま取り次ぐ機能。DNS プロキシともいう。",
          s: [RFC(1034, "DNS の考え方")],
          r: "テレビの問い合わせを、那覇のプロバイダのリゾルバーへ取り次ぐ。",
          rel: ["resolver"],
        },
      ],
    },

    /* ---------------- ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家から届いたパケットを、海底ケーブルと基幹回線で本土へ送る。",
      c: [
        { id: "isp-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", ip: 4, v: "203.0.113.5", r: "プロバイダが家に割り当てたアドレス。CDN の DNS はこの辺りのアドレスから利用者の場所を推し量る。", rel: ["res-ecs"] },
        {
          id: "isp-peer", l: "ピアリング", t: false, ly: "L3",
          d: "2つのネットワーク（AS）が、互いの利用者あての通信を直接やり取りするように接続すること。IX や個別の回線でつなぎ、BGP で経路を交換する。",
          s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
          r: "プロバイダは CDN と直接つないでおくと、動画の大量の通信をほかのネットワークに通さずに済む。",
          c: [{ id: "isp-bgp", l: "BGP", ly: "L3", r: "CDN のエッジのアドレスへの経路も BGP で知る。大阪のエッジへは大阪でつないだ経路を選ぶ。" }],
        },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（キャッシュ DNS サーバー）", zone: "isp", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "テレビの代わりに、example.jp の DNS → CDN の DNS と順にたどって答えを探す。",
      c: [
        { id: "res-cache", l: "DNS キャッシュ", ly: "L7", r: "答えを TTL の間覚えておく。CDN の答えは TTL が短いので、すぐ聞き直すことになる。", rel: ["gslb-ttl"] },
        {
          id: "res-ecs", l: "ECS", full: "ECS（EDNS Client Subnet）", t: false, ly: "L7", v4: "203.0.113.0/24", v6: "2001:db8:1::/56",
          d: "フルサービスリゾルバーが権威 DNS サーバーへの問い合わせに、利用者の IP アドレスの上位の部分（サブネット）を付ける EDNS の拡張。権威側は利用者の場所に合わせた答えを返せる。",
          s: [RFC(7871, "EDNS Client Subnet")],
          r: "ECS に対応していれば利用者のサブネットを付けて聞くので、CDN の DNS は「那覇の利用者」と分かる。付けなければリゾルバーのアドレスで判断する。",
          rel: ["gslb-geo"],
        },
      ],
    },

    /* ---------------- CDN のエッジ（大阪） ---------------- */
    {
      id: "edge", l: "エッジ", full: "CDN のエッジサーバー（大阪）", zone: "edge", col: 0, row: 1, icon: "cloud", t: "CDN",
      v4: "198.51.100.10", v6: "2001:db8:cd::10",
      r: "動画のプレイリストとセグメントの写しを持ち、那覇から近い大阪で配る。持っていなければ東京のオリジンへ取りに行く。",
      c: [
        { id: "edge-rproxy", l: "リバースプロキシ", ly: "L7", r: "利用者の要求をいったん受け、手元に写しがなければオリジンへ取り次ぐ。オリジンへ届く要求は大きく減る。" },
        {
          id: "edge-tls", l: "TLS の終端", t: false, ly: "TLS",
          d: "クライアントとの TLS を、配信元のサーバーより手前の機器で終わらせて復号すること。終端した機器は HTTP の中身を読んで処理できる。",
          s: [RFC(8446, "TLS 1.3"), CF("Introduction", "Amazon CloudFront とは何ですか?")],
          r: "テレビとの TLS はエッジで終わる。エッジからオリジンへは、別の TLS の接続で取りに行く。",
          c: [{ id: "edge-cert", l: "サーバ証明書", ly: "TLS", v: "SAN：video.example.jp", r: "動画配信サービスが CDN に預けた証明書。SNI を見て選ぶ。" }],
        },
        {
          id: "edge-token", l: "署名付きURL", t: false, ly: "L7", v: "…/master.m3u8?Expires=…&Signature=…",
          d: "有効期限などの条件と、それに対する署名を URL に付けたもの。CDN は署名を確かめ、正しく期限内の要求だけに配る。",
          s: [CF("private-content-signed-urls", "署名付き URL の使用")],
          r: "視聴 API が発行した URL だけを受け付け、URL を他人に渡されても期限が切れれば使えない。",
          rel: ["api-url"],
        },
        { id: "edge-cors", l: "CORS", ly: "L7", v: "Access-Control-Allow-Origin: https://www.example.jp", r: "PC のブラウザで www.example.jp のページから video.example.jp のファイルを取るときは、エッジが CORS のヘッダーで許すと応答に書く必要がある。", rel: ["tv-eme"] },
        {
          id: "edge-cache", l: "キャッシュ", ly: "L7",
          r: "オリジンから取ったセグメントの写しを置いておく。同じ作品を見る人が多いほど、オリジンまで行かずに済む。",
          c: [
            { id: "edge-hit", l: "キャッシュヒット", t: false, ly: "L7", v: "Age: 120", d: "要求されたファイルの写しがキャッシュにあり、そのまま返せること。写しがなく元へ取りに行くことはキャッシュミスという。", s: [RFC(9111, "HTTP キャッシュ")], r: "人気の作品はヒットし、大阪からすぐ返る。Age ヘッダーは写しを持ってからの秒数。" },
            { id: "edge-miss", l: "キャッシュミス", t: false, ly: "L7", d: "要求されたファイルの写しがキャッシュになく、オリジンへ取りに行くこと。取ったものはキャッシュに置き、次の要求からはヒットになる。", s: [RFC(9111, "HTTP キャッシュ")], r: "初めて見られた作品や画質の版では、東京のオリジンまで取りに行く。", rel: ["origin"] },
            { id: "edge-ratio", l: "キャッシュヒット率", t: false, ly: "L7", v: "例：95%", d: "要求のうち、キャッシュから返せた割合。高いほどオリジンの負荷と利用者の待ち時間が減る。", s: [CF("cache-hit-ratio", "キャッシュヒット率の向上")], r: "動画は同じセグメントを大勢が取るので高くなりやすい。" },
            { id: "edge-cc", l: "Cache-Control", t: false, ly: "L7", v: "Cache-Control: max-age=31536000", d: "応答をどれだけの間キャッシュしてよいかなどを指示する HTTP のヘッダー。max-age は秒数。", s: [RFC(9111, "HTTP キャッシュ")], r: "セグメントは中身が変わらないので長く、ライブのプレイリストは数秒だけキャッシュさせる。", rel: ["org-segment"] },
            { id: "edge-key", l: "キャッシュキー", t: false, ly: "L7", v: "video.example.jp + /w/123/1080p/seg_00001.m4s", d: "キャッシュの中の写しを見分ける名前。ふつうはホスト名とパスで、設定でクエリ文字列・ヘッダー・Cookie を含めるかを決める。同じキーの要求はキャッシュヒットになる。", s: [CF("controlling-the-cache-key", "ポリシーを使用してキャッシュキーを制御する")], r: "署名のクエリ（Expires・Signature）は人ごとに違うのでキーに含めない。含めると同じセグメントでも毎回ミスになる。", rel: ["edge-token", "edge-ratio"] },
            { id: "edge-ttl", l: "TTL（キャッシュ）", t: false, ly: "L7", v: "セグメント 1年・ライブのプレイリスト 数秒", d: "キャッシュに置いた写しを、オリジンに確かめずに使ってよい時間。オリジンの Cache-Control と、CDN の最小・最大・既定の TTL の設定で決まる。", s: [CF("controlling-the-cache-key", "ポリシーを使用してキャッシュキーを制御する"), RFC(9111, "HTTP キャッシュ")], r: "セグメントは中身が変わらないので長くてよい。DNS の TTL とは別のもの。", rel: ["edge-cc", "gslb-ttl"] },
            { id: "edge-cond", l: "条件付きリクエスト", t: false, ly: "L7", v: "If-None-Match: \"a1b2\" → 304 Not Modified", d: "前にもらった版の印（ETag や更新日時）を付けて、変わっていれば中身を、変わっていなければ 304 だけを返してもらう HTTP の要求。", s: [RFC(9110, "HTTP の意味")], r: "TTL が切れた写しは捨てずに、オリジンへ変わったかだけ聞く。変わっていなければ中身を送り直さずに済む。", rel: ["edge-ttl"] },
            { id: "edge-collapse", l: "リクエストの集約", t: false, ly: "L7", d: "キャッシュにない同じファイルへの要求が同時にいくつも来たとき、オリジンへは1つだけ送り、届いた応答をまとめて返すこと。", s: [CF("origin-shield", "Amazon CloudFront Origin Shield の使用")], r: "新作の公開直後に大勢が同じセグメントを取りに来ても、オリジンへ行くのは1回で済む。" },
            { id: "edge-shield", l: "オリジンシールド", t: false, ly: "L7", d: "CDN の各地のエッジとオリジンの間に置く、もう1段のキャッシュ。エッジのミスはすべてここを通るので、オリジンへの要求がさらに減る。", s: [CF("origin-shield", "Amazon CloudFront Origin Shield の使用")], r: "大阪のエッジでミスしても、オリジンに近い東京のシールドに写しがあればそこで返る。図では省き、エッジから直接オリジンへ描く。", rel: ["origin"] },
          ],
        },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "ix", l: "IX", full: "IX（インターネットエクスチェンジ）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。",
      s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "那覇のプロバイダと、東京の DNS や配信元のデータセンターをつなぐ。動画の本体はここを通らず大阪から届く。",
      c: [{ id: "ix-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダ・CDN・動画配信サービスはそれぞれ別の AS。" }],
    },
    {
      id: "auth", l: "権威DNS", full: "権威 DNS サーバー（example.jp）", zone: "net", col: 1, row: 0, icon: "address-book", t: "権威 DNS サーバー",
      r: "動画配信サービスの名前 video.example.jp を受け持つ。答えは CDN への付け替え（CNAME）。",
      c: [
        { id: "auth-cname", l: "CNAMEレコード", full: "CNAME レコード（video）", ly: "L7", v: "video.example.jp. IN CNAME video.example.jp.cdn.example.com.", r: "動画の名前を CDN の名前の別名にして、どのエッジに行くかの判断を CDN の DNS に任せる。", rel: ["gslb"] },
      ],
    },
    {
      id: "gslb", l: "CDNのDNS", full: "CDN の権威 DNS サーバー（cdn.example.com）", zone: "net", col: 2, row: 0, icon: "binary-tree-2", t: false,
      d: "CDN 会社が運用する権威 DNS サーバー。問い合わせてきた利用者の場所やエッジの混み具合を見て、そのつど違うエッジのアドレスを答える。",
      s: [CF("Introduction", "Amazon CloudFront とは何ですか?"), RFC(7871, "EDNS Client Subnet")],
      r: "那覇からの問い合わせには、近くて元気な大阪のエッジのアドレスを答える。",
      c: [
        {
          id: "gslb-geo", l: "広域負荷分散", full: "広域負荷分散（GSLB）", t: false, ly: "L7",
          d: "Global Server Load Balancing。離れた場所にある複数の拠点のうち、どこへ利用者を向けるかを DNS の答えで振り分ける仕組み。近さ・拠点の負荷・動いているかで選ぶ。",
          s: [CF("Introduction", "Amazon CloudFront とは何ですか?")],
          r: "ECS のサブネット 203.0.113.0/24（那覇）を見て、福岡・大阪・東京などのエッジから大阪を選ぶ。",
          rel: ["res-ecs"],
          c: [
            { id: "gslb-health", l: "ヘルスチェック", t: false, ly: "L7", d: "振り分け先が動いているかを定期的に確かめること。応答しない拠点には振り分けない。", s: [CF("Introduction", "Amazon CloudFront とは何ですか?")], r: "大阪のエッジが止まれば、次に近い拠点のアドレスを答える。" },
            { id: "gslb-anycast", l: "エニーキャスト", ly: "L3", r: "CDN によっては DNS で分けず、全部のエッジに同じアドレスを付けて、BGP の経路でいちばん近いエッジに届ける。" },
            { id: "gslb-failover", l: "フェールオーバ", ly: "L7", r: "ヘルスチェックで大阪のエッジが応答しなくなれば、DNS の答えを福岡や東京のエッジに切り替える。TTL が短いので切り替わりも早い。", rel: ["gslb-health", "gslb-ttl"] },
          ],
        },
        { id: "gslb-a", l: "Aレコード", full: "A レコード（大阪のエッジ）", ly: "L7", ip: 4, v: "video.example.jp.cdn.example.com. IN A 198.51.100.10", r: "大阪のエッジの IPv4 アドレスを答える。", rel: ["edge"] },
        { id: "gslb-aaaa", l: "AAAAレコード", full: "AAAA レコード（大阪のエッジ）", ly: "L7", ip: 6, v: "video.example.jp.cdn.example.com. IN AAAA 2001:db8:cd::10", r: "大阪のエッジの IPv6 アドレスを答える。", rel: ["edge"] },
        { id: "gslb-ttl", l: "TTL（DNS）", full: "TTL（短めにする）", ly: "L7", v: "20", r: "混み具合で答えを変えたいので、覚えておく時間を短くする。" },
      ],
    },

    /* ---------------- 動画配信サービスのデータセンター（東京） ---------------- */
    {
      id: "api", l: "視聴API", full: "視聴 API サーバー", zone: "dc", col: 0, row: 1, icon: "server-2", t: false,
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      d: "動画アプリからの要求（ログイン・作品の一覧・再生の開始など）に答えるサーバー。再生を始めるとき、見てよい人かを確かめて再生の情報を返す。",
      s: [RFC(9110, "HTTP の意味")],
      r: "再生ボタンが押されると、契約を確かめてマスタープレイリストの署名付き URL を返す。",
      c: [
        { id: "api-token", l: "アクセストークン", ly: "L7", v: "Authorization: Bearer eyJ…", r: "ログインのときにもらった証。再生の要求とライセンスの要求に付けて、誰の要求かを示す。", c: [{ id: "api-jwt", l: "JWT", ly: "L7", r: "トークンの形式の例。署名があるので、受け取ったサーバーが書き換えられていないか確かめられる。" }] },
        { id: "api-entitle", l: "視聴権の確認", t: false, ly: "L7", d: "利用者がその作品を見てよいか（契約の種類・購入・地域・同時に見ている台数など）を確かめること。", s: [FPS, WV], r: "見てよい作品なら再生の情報を返し、だめならエラーにする。" },
        { id: "api-url", l: "再生URLの発行", t: false, ly: "L7", v: "https://video.example.jp/w/123/master.m3u8?Expires=…&Signature=…", d: "CDN が配るファイルの URL に、有効期限と署名を付けて利用者に渡すこと。署名の鍵は配信元と CDN だけが持つ。", s: [CF("private-content-signed-urls", "署名付き URL の使用")], r: "数時間で切れる署名付き URL を返す。テレビはこれで大阪のエッジへ取りに行く。", rel: ["edge-token"] },
      ],
    },
    {
      id: "origin", l: "オリジン", full: "オリジンサーバー（配信用ファイルの置き場）", zone: "dc", col: 1, row: 1, icon: "server", t: false,
      v4: "192.0.2.100", v6: "2001:db8:80::100",
      d: "CDN が配るファイルの元を持つサーバー。エッジにキャッシュがないときだけ取りに来られる。",
      s: [CF("Introduction", "Amazon CloudFront とは何ですか?")],
      r: "作品を画質ごとにエンコードし、セグメントに切って暗号化したファイルとプレイリストを置いておく。",
      c: [
        {
          id: "org-transcode", l: "トランスコード", t: false, ly: "L7",
          d: "一度圧縮された映像を解いて、別のコーデック・解像度・ビットレートで圧縮し直すこと。配信用には元の高画質の映像から、ビットレートラダーの版をまとめて作る。",
          s: [APPLE_HLS],
          r: "作品を公開する前に、480p〜1080p（4K は H.265）の版を作っておく。",
          rel: ["org-ladder", "tv-codec"],
          c: [
            { id: "org-gop", l: "GOP", ly: "L7", v: "例：2秒ごとにキーフレーム", r: "単独で解けるキーフレームから次のキーフレームの前までのまとまり。どの版も同じ時刻で区切るので、版を切り替えても画が崩れない。" },
            { id: "org-idr", l: "IDRフレーム", t: false, ly: "L7", d: "それより前の画を参照せずに解ける特別なキーフレーム。H.264・H.265 で、ここからなら途中でも再生を始められる。", s: [APPLE_HLS], r: "Apple の作り方の決まりでは、各セグメントは IDR フレームで始める（キーフレームは2秒ごとが目安）。", rel: ["org-segment"] },
          ],
        },
        { id: "org-ladder", l: "ビットレートラダー", t: false, ly: "L7", v: "例：480p 0.8 Mbps・720p 3 Mbps・1080p 6 Mbps", d: "同じ作品を、解像度とビットレートを段々に変えていくつもの版にエンコードしたときの組み合わせの表。", s: [APPLE_HLS], r: "マスタープレイリストに並ぶバリアントの元。", rel: ["tv-bitrate"] },
        {
          id: "org-segment", l: "セグメント", t: false, ly: "L7", v: "seg_00001.m4s（6秒。1080p の版なら約4.5MB）",
          d: "動画を数秒ずつに切った1つ1つのファイル。プレーヤーは HTTP でこれを順に取って再生する。",
          s: [RFC(8216, "HLS")],
          r: "どの画質の版も同じ時刻で切ってあるので、セグメントの境目で画質を切り替えられる。",
          c: [{ id: "org-cmaf", l: "CMAF", t: false, ly: "L7", v: "fMP4（.m4s）", d: "Common Media Application Format。HLS と MPEG-DASH の両方で使える、断片化した MP4（fMP4）のセグメントの形式。", s: [CMAF], r: "同じセグメントを HLS でも DASH でも配れるので、オリジンと CDN に置くファイルが1組で済む。" }],
        },
        {
          id: "org-cenc", l: "共通暗号化", full: "共通暗号化（CENC）", t: false, ly: "L7",
          d: "Common Encryption。MP4 の映像を、DRM の種類によらず同じ形で暗号化する決まり。鍵があればどの DRM の CDM でも復号できるので、1つのファイルを複数の DRM で配れる。",
          s: [CENC],
          r: "セグメントは配る前に暗号化してある。CDN のキャッシュにあるのも暗号化されたまま。",
          c: [
            { id: "org-aes", l: "AES", ly: "L7", v: "128ビットの鍵", r: "映像の暗号化に使う共通鍵暗号。" },
            { id: "org-mode", l: "暗号利用モード", ly: "L7", v: "cbcs（AES-CBC）・cenc（AES-CTR）", r: "CENC の方式名。cbcs は FairPlay も Widevine も扱えるので、1つのファイルで済ませやすい。" },
            { id: "org-kid", l: "鍵ID", full: "鍵 ID（KID）", t: false, ly: "L7", v: "例：16バイトの値", d: "どの鍵で暗号化したかを表す番号。鍵そのものではないので、ファイルに書いておいてよい。", s: [CENC], r: "CDM はこの番号の鍵をライセンスサーバーに求める。", rel: ["tv-licreq"] },
            { id: "org-pssh", l: "PSSH", t: false, ly: "L7", d: "Protection System Specific Header。CENC で暗号化した MP4 に入れる箱（ボックス）で、DRM の種類ごとに、鍵をもらうのに要る情報（鍵 ID など）を書く。", s: [CENC], r: "CDM は初期化セグメントの PSSH を読んで、自分の DRM あてのライセンス要求を作る。", rel: ["tv-licreq", "tv-map"] },
          ],
        },
      ],
    },
    {
      id: "lic", l: "ライセンス", full: "DRM ライセンスサーバー", zone: "dc", col: 2, row: 1, icon: "key", t: false,
      v4: "192.0.2.90", v6: "2001:db8:80::90",
      d: "DRM で、再生してよい機器にだけ映像の鍵（コンテンツ鍵）を渡すサーバー。鍵は再生の条件と一緒に、その機器の CDM だけが開けられる形にして返す。",
      s: [FPS, WV, EME],
      r: "テレビの CDM から鍵の要求を受け、視聴権を確かめてから鍵を渡す。",
      c: [
        { id: "lic-drm", l: "DRM", ly: "L7", r: "暗号化した映像の鍵を、条件を満たす機器にだけ渡すことで、無断の再生や複製を防ぐ。" },
        { id: "lic-multi", l: "マルチDRM", t: false, ly: "L7", v: "FairPlay（Apple）・Widevine（Google）・PlayReady（Microsoft）", d: "機器によって使える DRM が違うため、同じ作品の鍵を複数の DRM で配れるようにすること。共通暗号化と組み合わせる。", s: [FPS, WV, CENC], r: "テレビのメーカーや OS に合わせて、その DRM の形で鍵を返す。" },
        {
          id: "lic-check", l: "ライセンスの発行", t: false, ly: "L7",
          d: "ライセンス要求を確かめ、コンテンツ鍵と再生の条件（期限・画質の上限・出力の制限など）をまとめて返すこと。",
          s: [EME, WV],
          r: "アクセストークンで視聴権を確かめ、CDM が本物かも確かめてから、鍵を CDM あてに包んで返す。",
          rel: ["tv-licreq", "api-entitle"],
          c: [
            { id: "lic-pk", l: "公開鍵暗号方式", ly: "L7", r: "CDM だけが秘密鍵を持つ公開鍵で包むので、途中で見られても CDM 以外は開けない。" },
            { id: "lic-hybrid", l: "ハイブリッド暗号", ly: "L7", r: "コンテンツ鍵は共通鍵で包み、その共通鍵を CDM の公開鍵で包んで渡す。重い公開鍵暗号は短い鍵だけに使う。", rel: ["lic-pk", "org-aes"] },
            { id: "lic-sig", l: "デジタル署名", ly: "L7", r: "ライセンスに署名し、CDM は書き換えられていないか、本物のサーバーからかを確かめる。" },
            { id: "lic-protect", l: "コンテンツ保護技術", ly: "L7", v: "例：HDCP がない出力先には 4K を出さない", r: "画質ごとに、出力先の機器の条件を付けて渡す。" },
          ],
        },
        {
          id: "lic-hsm", l: "HSM", ly: "L7", r: "コンテンツ鍵を作り、外に出さずに保管する装置。ライセンスサーバーの心臓部を守る。",
          c: [{ id: "lic-kms", l: "鍵管理システム", ly: "L7", r: "作品ごとのコンテンツ鍵と鍵 ID の組を管理し、セグメントを暗号化する側とライセンスサーバーの両方に同じ鍵を渡す。", rel: ["org-kid"] }],
        },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["tv", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["isprt", "edge"], ["isprt", "ix"],
    ["ix", "auth"], ["ix", "gslb"], ["ix", "api"], ["ix", "lic"], ["edge", "origin"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "テレビの電源を入れ、家の無線 LAN（SSID）に WPA3 でつなぐ。", path: ["tv", "rt"], on: ["tv-wifi", "tv-ssid", "tv-wpa3", "rt-ap"] },
    { ip: 4, t: "DHCP で 192.168.1.20 などの設定をもらう。デフォルトゲートウェイと DNS の問い合わせ先はホームルーター。", path: ["rt", "tv"], on: ["tv-ipconf", "tv-dhcp", "tv-private", "tv-gw"] },
    { ip: 6, t: "ルーターの RA でプレフィックスをもらい、2001:db8:1::20 を自分で作る。", path: ["rt", "tv"], on: ["tv-ipconf", "tv-ra", "tv-gua", "tv-gw"] },
    { t: "動画アプリで作品を選び、再生を押す。アプリはアクセストークンを付けて東京の視聴 API に再生の情報を求める（IX で別の AS へ渡る）。", path: ["tv", "rt", "isprt", "ix", "api"], on: ["tv-tls", "api-token", "api-jwt", "ix-as"] },
    { t: "視聴 API が契約を確かめ、マスタープレイリストの署名付き URL（https://video.example.jp/…）を返す。", path: ["api", "ix", "isprt", "rt", "tv"], on: ["api-entitle", "api-url"] },
    { t: "video.example.jp の IP アドレスを調べる。スタブリゾルバーがルーター経由でプロバイダのリゾルバーに頼む。", path: ["tv", "rt", "isprt", "resolver"], on: ["tv-stub", "tv-udphdr", "rt-dnsfwd"] },
    { t: "リゾルバーが example.jp の権威 DNS に聞くと、CDN の名前への CNAME が返る。", path: ["resolver", "isprt", "ix", "auth", "ix", "isprt", "resolver"], on: ["auth-cname", "tv-cname"] },
    { t: "続けて CDN の DNS に聞く。ECS で利用者のサブネット 203.0.113.0/24 を付けるので、那覇からの問い合わせだと分かる。", path: ["resolver", "isprt", "ix", "gslb"], on: ["res-ecs", "isp-global", "gslb-geo", "gslb-anycast"] },
    { ip: 4, t: "CDN の DNS が、ヘルスチェックで動いていると分かっている大阪のエッジ 198.51.100.10 を TTL 20秒で答える（止まっていれば別の拠点へフェールオーバ）。", path: ["gslb", "ix", "isprt", "resolver", "isprt", "rt", "tv"], on: ["gslb-a", "gslb-health", "gslb-failover", "gslb-ttl", "res-cache", "tv-a"] },
    { ip: 6, t: "CDN の DNS が、ヘルスチェックで動いていると分かっている大阪のエッジ 2001:db8:cd::10 を TTL 20秒で答える（止まっていれば別の拠点へフェールオーバ）。", path: ["gslb", "ix", "isprt", "resolver", "isprt", "rt", "tv"], on: ["gslb-aaaa", "gslb-health", "gslb-failover", "gslb-ttl", "res-cache", "tv-aaaa"] },
    { ip: 4, t: "大阪のエッジへ TCP の SYN。MSS を伝え合う。ルーターの NAPT で送信元が 203.0.113.5 になり、海底ケーブルと基幹回線で大阪へ。往復は数十ミリ秒。", path: ["tv", "rt", "isprt", "edge"], pk: [
      { seg: ["tv", "rt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", sip: "192.168.1.20", dip: "198.51.100.10", ttl: "64", sport: "50000", dport: "443", MSS: "1460", "フレーム": "IEEE 802.11（WPA3 で暗号化）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "61001", dport: "443", MSS: "1460", "フレーム": "Ethernet II", note: "無線のフレームを有線の Ethernet に入れ直し、NAPT で送信元を 203.0.113.5:61001 に書き換える。TTL は1減る。" },
      { seg: ["isprt", "edge"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:03", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "58", sport: "61001", dport: "443", MSS: "1460", "フレーム": "Ethernet II", note: "海底ケーブルと基幹回線の途中のルーターの数だけ TTL が減る。" },
    ], on: ["tv-tcp", "tv-3way", "tv-rtt", "tv-mss", "tv-mtu", "tv-encap", "tv-frame", "tv-tcphdr", "tv-ip4hdr", "rt-napt", "isp-peer", "isp-bgp"] },
    { ip: 6, t: "大阪のエッジへ TCP の SYN。MSS を伝え合う。IPv6 は IPoE でそのまま出て、海底ケーブルと基幹回線で大阪へ。往復は数十ミリ秒。", path: ["tv", "rt", "isprt", "edge"], pk: [
      { seg: ["tv", "rt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", sip: "2001:db8:1::20", dip: "2001:db8:cd::10", ttl: "64", sport: "50000", dport: "443", MSS: "1440", "フレーム": "IEEE 802.11（WPA3 で暗号化）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", sip: "2001:db8:1::20", dip: "2001:db8:cd::10", ttl: "63", sport: "50000", dport: "443", MSS: "1440", "フレーム": "Ethernet II", note: "IPv6 は NAPT がなく、アドレスとポートはそのまま。変わるのはフレームと MAC とホップリミット。MSS は IPv6 ヘッダーが20バイト長いぶん小さい。" },
      { seg: ["isprt", "edge"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:03", sip: "2001:db8:1::20", dip: "2001:db8:cd::10", ttl: "58", sport: "50000", dport: "443", MSS: "1440", "フレーム": "Ethernet II", note: "途中のルーターの数だけホップリミットが減る。" },
    ], on: ["tv-tcp", "tv-3way", "tv-rtt", "tv-mss", "tv-mtu", "tv-encap", "tv-frame", "tv-tcphdr", "tv-ip6hdr", "rt-ipoe", "isp-peer", "isp-bgp"] },
    { t: "TLS 1.3 を1往復で結ぶ。ECDHE で使い捨ての鍵を作り、SNI の video.example.jp を見てエッジが動画配信サービスの証明書を出す。ALPN で HTTP/2 に決まる。TLS はエッジで終わる。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-tls13", "tv-kex", "tv-pfs", "tv-sni", "tv-alpn", "edge-tls", "edge-cert", "tv-h2"] },
    { t: "マスタープレイリストを GET する。エッジは URL の署名と期限を確かめ、署名を除いたキャッシュキーで写しを探す。TTL の内なのでそのまま 200 で返す（切れていれば条件付きリクエストでオリジンに確かめる。PC のブラウザなら CORS のヘッダーも付ける）。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-get", "tv-status", "edge-token", "edge-rproxy", "edge-key", "edge-ttl", "edge-cond", "edge-hit", "edge-cors", "tv-master"] },
    { t: "プレーヤーが HLS のバリアントの一覧を読み、テレビが解けるコーデックで、まずは速く始められる 3 Mbps の版を選ぶ（DASH なら MPD を読む）。", path: ["tv"], on: ["tv-stream", "tv-hls", "tv-dash", "tv-streaminf", "tv-bitrate", "tv-codec", "tv-h264"] },
    { t: "選んだ版のメディアプレイリストを取る。上限6秒のセグメントの並び、初期化セグメントの場所（EXT-X-MAP）、DRM で鍵をもらう指示（EXT-X-KEY）が書いてある。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-media", "tv-targetdur", "tv-extinf", "tv-map", "tv-extkey"] },
    { t: "CDM が初期化セグメントの PSSH を読み、鍵 ID を入れたライセンス要求を作る。アプリがアクセストークンを付けて、東京のライセンスサーバーへ送る。", path: ["tv", "rt", "isprt", "ix", "lic"], on: ["tv-cdm", "tv-eme", "tv-licreq", "org-pssh", "org-kid"] },
    { t: "ライセンスサーバーが視聴権と CDM を確かめ、鍵管理システムからコンテンツ鍵を出す。鍵は CDM の公開鍵を使って包み（ハイブリッド暗号）、署名と再生の条件を付けて返す。", path: ["lic", "ix", "isprt", "rt", "tv"], on: ["lic-check", "lic-drm", "lic-multi", "lic-hsm", "lic-kms", "lic-pk", "lic-hybrid", "lic-sig", "lic-protect"] },
    { t: "CDM が TEE の中で鍵を取り出す。鍵はアプリにも OS にも見えない。", path: ["tv"], on: ["tv-cdm", "tv-tee"] },
    { t: "最初のセグメント seg_00001.m4s を GET する。この版はまだ誰も見ておらず、大阪のエッジにない（キャッシュミス）。同時に来た同じ要求は1つにまとめる。", path: ["tv", "rt", "isprt", "edge"], on: ["tv-player", "edge-cache", "edge-miss", "edge-key", "edge-collapse"] },
    { t: "エッジが東京のオリジンへ取りに行く（大阪→東京の基幹回線）。オリジンシールドを置く CDN なら、まずそこに写しがないか見る。", path: ["edge", "origin"], pk: [
      { seg: ["tv", "edge"], sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:cd::10"], ttl: "58", sport: ["61001", "50000"], dport: "443", HTTP: "GET /w/123/720p/seg_00001.m4s?Expires=…&Signature=…" },
      { seg: ["edge", "origin"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["192.0.2.100", "2001:db8:80::100"], ttl: "64", sport: "40001", dport: "443", HTTP: "GET /w/123/720p/seg_00001.m4s", note: "エッジはリバースプロキシとして、テレビとの TLS を終えたうえで、オリジンへは自分のアドレスから別の接続で取りに行く。IP・ポート・TTL がすべて新しくなる。" },
    ], on: ["edge-rproxy", "edge-shield", "origin"] },
    { t: "オリジンが CMAF のセグメントを返す。あらかじめ版ごとにトランスコードし（4K の版は H.265）、IDR フレームで始まるように切って、共通暗号化（cbcs）で暗号化してある。中身が変わらないので Cache-Control は長い。", path: ["origin", "edge"], on: ["org-transcode", "org-gop", "org-idr", "tv-h265", "org-segment", "org-cmaf", "org-cenc", "org-mode", "edge-cc"] },
    { t: "エッジは写しを置いてからテレビへ返す。接続の始めは TCP のスロースタートで少しずつ速くなる。次に那覇や西日本で同じ版を見る人には、大阪からすぐ返せる。", path: ["edge", "isprt", "rt", "tv"], pk: [
      { seg: ["edge", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:40", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61001", "50000"], "フレーム": "Ethernet II" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:02", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "58", sport: "443", dport: ["61001", "50000"], "フレーム": "Ethernet II", note: "途中のルーターの数だけ TTL が減っている。" },
      { seg: ["rt", "tv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["192.168.1.20", "2001:db8:1::20"], ttl: "57", sport: "443", dport: "50000", "フレーム": "IEEE 802.11（WPA3 で暗号化）", note: "IPv4 は NAPT の変換表で宛先を 192.168.1.20:50000 に戻す。有線から無線のフレームに入れ直して電波で送る。" },
    ], on: ["edge-cache", "edge-ratio", "edge-hit", "tv-slowstart"] },
    { t: "CDM が AES の鍵でセグメントを復号し、H.264 を解いて表示する。数セグメント分をためてから再生を始める。", path: ["tv"], on: ["tv-cdm", "org-aes", "tv-codec", "tv-buffer", "tv-svideo", "tv-stream"] },
    { t: "6秒ごとに次のセグメントを同じ HTTP/2 の接続で取る（映像と音声は別のストリームで並べて）。18 Mbps で届いたので、プレーヤーは次から 6 Mbps の 1080p の版に上げ、その版の初期化セグメントを取ってから続ける。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-abr", "tv-abr-rate", "tv-throughput", "tv-h2", "tv-mux", "tv-window", "tv-bdp", "tv-map", "edge-hit"] },
    { t: "夜になり回線が混むと、途中のルーターでパケットが捨てられる。SACK と高速再送で落ちた所だけ送り直し、エッジの輻輳制御（CUBIC など）は送る量を減らす。ECN なら捨てる前に印で知らせる。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], pk: [
      { seg: ["edge", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:40", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61001", "50000"], ECN: "ECT(0)", note: "ECN を使う接続では、送り手が「ECN に対応」の印 ECT を付けて送る。" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:02", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "58", sport: "443", dport: ["61001", "50000"], ECN: "CE", note: "混んだルーターが、捨てる代わりに CE（混雑あり）に書き換える。対応しないルーターなら、ここで捨てる。" },
      { seg: ["rt", "tv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["192.168.1.20", "2001:db8:1::20"], ttl: "57", sport: "443", dport: "50000", ECN: "CE" },
      { seg: ["tv", "rt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", sip: ["192.168.1.20", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:cd::10"], ttl: "64", sport: "50000", dport: "443", ECN: "ECT(0)", "TCP フラグ": "ACK・ECE", note: "受け手は ACK に ECE を立てて混雑を知らせる。エッジは送る量を減らし、CWR で応える。" },
    ], on: ["tv-cc", "tv-loss", "tv-sack", "tv-fastretx", "tv-cubic", "tv-bbr", "tv-ecn", "tv-throughput"] },
    { t: "受け取る速さが落ち、ためた分が減り始める。プレーヤーは空になる前に 0.8〜3 Mbps の版へ下げ、再生を止めずに見続けられる。", path: ["tv"], on: ["tv-abr", "tv-abr-buf", "tv-buffer", "tv-rebuf", "org-ladder"] },
    { t: "エッジは応答に Alt-Svc を付けている。次に再生を始めるときは、対応するアプリなら UDP 443 番の QUIC（HTTP/3）で、前の接続の鍵の材料を使って早くつなぐ。パケットが1つ落ちても、ほかのストリームは待たされない。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], pk: [
      { seg: ["tv", "rt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", sip: ["192.168.1.20", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:cd::10"], ttl: "64", sport: "50002", dport: "443", "運び方": "UDP（QUIC）", "フレーム": "IEEE 802.11（WPA3 で暗号化）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:cd::10"], ttl: "63", sport: ["61003", "50002"], dport: "443", "運び方": "UDP（QUIC）", "フレーム": "Ethernet II", note: "UDP なので NAPT は TCP とは別の対応を作る。QUIC は接続 ID で接続を見分けるので、ポートが変わっても続けられる。" },
      { seg: ["isprt", "edge"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:03", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:cd::10"], ttl: "58", sport: ["61003", "50002"], dport: "443", "運び方": "UDP（QUIC）", "フレーム": "Ethernet II" },
    ], on: ["tv-h3", "tv-altsvc", "tv-quic", "tv-hol", "tv-resume"] },
  ],
  faults: [
    {
      id: "pmtud-blackhole", l: "MTU の小さい区間で大きいパケットだけ落ちる",
      after: 12, at: "isprt",
      steps: [
        { t: "テレビが ClientHello を送る。小さいパケットなので問題なく大阪のエッジに届く。", path: ["tv", "rt", "isprt", "edge"], on: ["tv-tls13", "tv-sni"] },
        { t: "エッジが ServerHello と証明書を MSS いっぱい（1500 バイトのパケット）で返す。ISP ルーターの先にトンネルがあって MTU が 1454 バイトしかなく、分割禁止のパケットは捨てられる。知らせの ICMP は途中のファイアウォールで止まり、エッジに届かない。", path: ["edge", "isprt"], pk: [
          { seg: ["edge", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:40", sip: ["198.51.100.10", "2001:db8:cd::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61001", "50000"], "全長": "1500 バイト", "分割": ["禁止（DF=1）", "ルーターは分割しない（IPv6）"], note: "MTU 1454 の区間に入れず捨てられる。小さい ACK や ClientHello は通るので、TCP の接続まではできてしまう。" },
        ], on: ["tv-mtu", "tv-mss", "edge-cert"] },
        { t: "エッジは同じ大きさで何度も送り直すが、どれも同じ所で捨てられる（PMTUD のブラックホール）。", path: ["edge", "isprt"], on: ["tv-fastretx", "tv-loss"] },
        { t: "テレビは証明書を受け取れず、くるくる回る表示のまま止まり、やがて「接続がタイムアウトしました」と出る。動画アプリのメニューのような小さい通信は動くことがある。", path: ["tv"], on: ["tv-player", "tv-tls13"] },
      ],
      check: "ping -M do -s 1472 198.51.100.10（Windows は ping -f -l 1472）で大きさを変えながら、通る最大の大きさを探す。ルーターで TCP の MSS を小さく書き換える設定（MSS クランプ）があれば入れる。",
    },
    {
      id: "edge-403", l: "署名付き URL の鍵が合わず 403",
      after: 13, at: "edge",
      steps: [
        { t: "テレビがマスタープレイリストを GET する。視聴 API は新しい鍵で URL に署名したが、エッジにはまだ古い公開鍵しか登録されていない。", path: ["tv", "rt", "isprt", "edge"], on: ["tv-get", "edge-token", "api-url"] },
        { t: "エッジは署名を確かめられず、オリジンにもキャッシュにも進まずに 403 Forbidden を返す。", path: ["edge", "isprt", "rt", "tv"], on: ["edge-token", "tv-status"] },
        { t: "アプリは視聴 API から URL をもらい直すが、同じ鍵で署名されているのでまた 403。画面に「この動画を再生できません（エラーコード 403）」と出る。", path: ["tv", "rt", "isprt", "ix", "api"], on: ["api-url", "tv-status"] },
      ],
      check: "curl -I でプレイリストの URL を開き、403 か、Expires が過ぎていないかを見る。期限内なら、API の署名鍵の ID とエッジに登録した公開鍵が合っているかを確かめる。",
    },
    {
      id: "origin-down", l: "オリジンが止まりキャッシュにないセグメントが取れない",
      after: 20, at: "origin",
      steps: [
        { t: "エッジがキャッシュミスしたセグメントを東京のオリジンへ取りに行くが、オリジンが止まっていて接続に答えない。", path: ["edge", "origin"], on: ["edge-miss", "edge-rproxy", "edge-shield"] },
        { t: "エッジは待ちきれず、テレビに 504 Gateway Timeout を返す。同じ作品でもキャッシュに残っている人気の版や、ほかの作品はふつうに見られる。", path: ["edge", "isprt", "rt", "tv"], on: ["tv-status", "edge-hit", "edge-ratio"] },
        { t: "プレーヤーは何度か取り直し、低い版も試すが取れない。ためた分がないので再生が始まらず、「再生中にエラーが発生しました」と出る。", path: ["tv"], on: ["tv-rebuf", "tv-buffer", "tv-abr"] },
      ],
      check: "応答のステータス（502・504）と、Age や X-Cache の欄でキャッシュから返ったかを見る。キャッシュにある作品は見られてキャッシュにない作品だけ失敗するなら、オリジン側を疑う。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "この区間で次に受け取る機器の MAC アドレス。ルーターから先ではプロバイダ側の機器の 00:00:5E:00:53:02。"],
        ["送信元MACアドレス", 48, "この区間で送った機器の MAC アドレス。ルーターから先ではルーターの WAN 側の 00:00:5E:00:53:01。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.20（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "大阪のエッジ 198.51.100.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::20。"], ["宛先IPアドレス", 128, "大阪のエッジ 2001:db8:cd::10。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。ECE・CWR は混雑の通知に使う。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "DNS の問い合わせなら OS が選んだ番号。"], ["宛先ポート", 16, "DNS は 53。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
  },
};
