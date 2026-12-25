/*
  シナリオ47：那覇のエイサーをスマホでライブ配信し、東京の視聴者が少し遅れて見る

  那覇の会場で配信者のスマホがエイサーの映像を H.264 でエンコードし、モバイル回線から東京の配信サーバーの
  受け口（インジェスト）へ SRT（または RTMPS）で送る。トランスコーダーが複数の画質（ABR のラダー）に作り直し、
  LL-HLS の短いパートとプレイリストにして CDN のエッジから東京の視聴者へ配る。視聴者は数秒遅れで見る。
  WebRTC（WHIP で上げ、WHEP で受ける）でさらに遅延を縮める方法と、コメントを運ぶ WebSocket も添える。
  録画の動画配信（video）・QUIC の Web（quic）・Web 会議（meeting）とは別に、
  ライブ配信の上り（インジェスト）と低遅延の配り方を主役にする。配信サービスの名前は出さない。

  確かめた資料
    ・HLS は RFC 8216 と draft-pantos-hls-rfc8216bis-22（HTTP Live Streaming 2nd Edition、2026年5月）。
      EXT-X-PART・EXT-X-PART-INF（PART-TARGET）・EXT-X-PRELOAD-HINT・EXT-X-RENDITION-REPORT、
      EXT-X-SERVER-CONTROL の CAN-BLOCK-RELOAD、HOLD-BACK はターゲット時間の3倍以上、
      PART-HOLD-BACK はパートの目標時間の2倍以上（3倍以上が望ましい）、
      _HLS_msn・_HLS_part のブロッキングリロード（ターゲット時間の3倍を超えて待たせるなら 503 など）。
    ・SRT は draft-sharabayko-srt-01（個人の Internet-Draft、期限切れ）。UDP の上のプロトコル、
      コーラー／リスナーとランデブー、ACK と NAK による選択的な再送、TSBPD の遅延量（最小 120 ms、RTT の3〜4倍が目安）、
      Too-Late Packet Drop、AES-CTR（鍵は 128／192／256 ビット、パスフレーズから PBKDF2 で鍵暗号化鍵を作る）、
      Stream ID（ハンドシェイクの拡張）、データパケットの先頭 128 ビットの欄。
    ・WHIP は RFC 9725（2025年3月）。application/sdp の POST、201 Created と Location、PATCH でトリクル ICE、DELETE で終了。
      WHEP は draft-ietf-wish-whep-05（2026年10月、IESG で審査中）。
    ・RTMP は Veovera「Enhanced RTMP (V2)」（TCP の上、例に 1935 番、HEVC などを足した拡張）と IANA のポート登録（1935 は macromedia-fcs）。
    ・CMAF は ISO/IEC 23000-19:2024。
  場所は仮の例（配信者は那覇、配信サーバー・CDN のエッジ・視聴者は東京）。

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp）と、私設の 10/8・192.168/16 を使う。
  受け口は ingest.example.jp、配信の入口（CDN）は live.example.jp、コメントは chat.example.jp とする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const HLS2 = { label: "draft-pantos-hls-rfc8216bis-22「HTTP Live Streaming 2nd Edition」（LL-HLS を含む）", href: "https://datatracker.ietf.org/doc/draft-pantos-hls-rfc8216bis/" };
const SRT = { label: "draft-sharabayko-srt-01「The SRT Protocol」（IETF の Internet-Draft）", href: "https://datatracker.ietf.org/doc/html/draft-sharabayko-srt-01" };
const WHEP = { label: "draft-ietf-wish-whep-05「WebRTC-HTTP Egress Protocol (WHEP)」", href: "https://datatracker.ietf.org/doc/draft-ietf-wish-whep/" };
const ERTMP = { label: "Veovera「Enhanced RTMP (V2)」（RTMP と FLV の拡張仕様）", href: "https://veovera.org/docs/enhanced/enhanced-rtmp-v2" };
const IANA1935 = { label: "IANA「Service Name and Transport Protocol Port Number Registry」（1935 番）", href: "https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=1935" };
const CMAF = { label: "ISO/IEC 23000-19:2024「Common media application format (CMAF) for segmented media」", href: "https://www.iso.org/standard/85623.html" };
const CABLE1 = { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" };
const CABLE2 = { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" };
const TS38300 = { label: "3GPP TS 38.300（NR と NG-RAN の全体の説明）V16.2.0", href: "https://www.etsi.org/deliver/etsi_ts/138300_138399/138300/16.02.00_60/ts_138300v160200p.pdf" };
const TS23501 = { label: "3GPP TS 23.501（5G システムの構成）V16.6.0", href: "https://www.etsi.org/deliver/etsi_ts/123500_123599/123501/16.06.00_60/ts_123501v160600p.pdf" };

export default {
  id: "live",
  order: 47,
  title: "那覇のエイサーをスマホでライブ配信し、東京の視聴者が少し遅れて見る",
  lead: "那覇の配信者のスマホが映像をエンコードして SRT で東京の受け口へ送り、複数の画質の LL-HLS にして CDN から配られ、東京の視聴者が数秒遅れで見るまで。WebRTC でさらに遅延を縮める方法とコメントの WebSocket も。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "stage", label: "那覇の会場（配信者）", place: "okinawa", line: 0 },
    { id: "mob", label: "携帯会社（基地局とコア）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "cdnz", label: "CDN のエッジ", place: "tokyo", line: 0 },
    { id: "dc", label: "配信サーバーのデータセンター", place: "tokyo", line: 1 },
    { id: "home", label: "東京の視聴者の自宅", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（配信者は那覇、配信サーバー・CDN・視聴者は東京） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "エイサーの会場と携帯会社", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・配信サーバー・CDN・視聴者", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。沖縄〜東京は海底ケーブルと基幹回線
    routes: [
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
    RFC(8216, "HTTP Live Streaming"), HLS2, SRT, RFC(9725, "WHIP"), WHEP, ERTMP, IANA1935, CMAF,
    RFC(6455, "WebSocket"), RFC(8825, "WebRTC の全体像"), RFC(8445, "ICE"), RFC(8866, "SDP"), RFC(5764, "DTLS-SRTP"),
    RFC(3711, "SRTP"), RFC(3550, "RTP"), RFC(9111, "HTTP のキャッシュ"), RFC(8305, "Happy Eyeballs v2"),
    RFC(6888, "CGN の要件"), RFC(768, "UDP"), RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(8446, "TLS 1.3"),
    TS38300, TS23501,
  ],
  devices: [
    /* ---------------- 那覇の会場（配信者） ---------------- */
    {
      id: "phone", l: "配信者のスマホ", full: "配信者のスマホ（配信アプリ）", zone: "stage", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      r: "このシナリオの出発点。カメラで撮ったエイサーをその場でエンコードし、モバイル回線で東京の受け口へ送り続ける。",
      c: [
        {
          id: "ph-net", l: "モバイル回線", t: false, ly: "L2",
          d: "携帯電話の電波で基地局につながり、携帯会社の網を通ってインターネットへ出る回線。",
          s: [TS38300, TS23501],
          r: "会場に光回線はないので、スマホの 5G（LTE）だけで映像を上げる。下りより上りの帯域が細いのが弱点。",
          c: [
            { id: "ph-5g", l: "5G", ly: "L2", r: "上りの速さは場所と混み具合で大きく変わる。人が集まる祭りの会場では特に細くなりやすい。", rel: ["ran-bs"] },
            { id: "ph-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.20.30.40", r: "携帯会社から借りる IPv4 アドレスは私設の範囲。外へ出るとき CGN で共有のグローバル IP アドレスに置き換わる。", rel: ["ran-cgn"], c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:5a::40", r: "IPv6 では CGN を通らず、このアドレスのまま受け口に届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "ph-a", l: "Aレコード", ly: "L7", ip: 4, v: "ingest.example.jp → 192.0.2.10", r: "配信アプリに入れた受け口の名前を引いて、IPv4 の宛先を知る。" },
            { id: "ph-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "ingest.example.jp → 2001:db8:10::10", r: "IPv6 の受け口のアドレス。携帯会社が IPv6 を配っていれば、こちらを先に使う。" },
          ],
        },
        {
          id: "ph-enc", l: "エンコード", t: false, ly: "L7",
          d: "カメラの生の映像を、コーデックで圧縮した決まった形のデータに変えること。スマホでは専用の回路（ハードウェアエンコーダー）が受け持つことが多い。",
          s: [{ label: "ITU-T 勧告 H.264（Advanced video coding for generic audiovisual services）", href: "https://www.itu.int/rec/T-REC-H.264" }],
          r: "1秒30枚の生の映像は何百 Mbps にもなるので、上りに載る数 Mbps まで縮める。",
          c: [
            {
              id: "ph-codec", l: "コーデック", ly: "L7", v: "H.264（対応していれば H.265）",
              r: "同じ画質なら H.265 のほうが少ないビットレートで済むが、受け口とトランスコーダーが対応している必要がある。",
              c: [
                { id: "ph-h264", l: "H.264", ly: "L7", r: "ほぼどの受け口・機器でも扱える無難な選択。" },
                { id: "ph-h265", l: "H.265", ly: "L7", r: "上りの細い回線で画質を保ちたいときに向く。Enhanced RTMP や SRT なら運べる。" },
                { id: "ph-inter", l: "フレーム間予測", ly: "L7", r: "前のフレームとの違いだけを送るので、踊りの動きが大きいほどデータが増える。" },
                { id: "ph-aac", l: "AAC", ly: "L7", v: "128 kbps", r: "太鼓と唄の音は AAC で圧縮して映像と一緒に送る。" },
                { id: "ph-lossy", l: "非可逆圧縮", ly: "L7", r: "人が気づきにくい細かさを捨てて縮める。ビットレートを下げるほど、速い動きの部分で崩れが目立つ。" },
              ],
            },
            { id: "ph-bitrate", l: "ビットレート", ly: "L7", v: "4 Mbps（上りが細ければ下げる）", r: "1秒あたりに送る量。上りの帯域より大きいと、送り切れずに遅れがたまる。", rel: ["ph-abr"] },
            { id: "ph-res", l: "解像度", ly: "L7", v: "1920×1080", r: "上りが細いときは 1280×720 などに落として、ビットレートあたりの画質を保つ。" },
            { id: "ph-fps", l: "フレームレート", ly: "L7", v: "30 fps", r: "1秒に送る絵の枚数。動きの速い踊りでも 30 fps あれば足りる。" },
            {
              id: "ph-gop", l: "GOP", ly: "L7",
              r: "キーフレームから次のキーフレームまでのまとまり。視聴者が途中から見始められるのも、画質を切り替えられるのもキーフレームの位置だけ。",
              rel: ["tr-align"],
              c: [{
                id: "ph-keyint", l: "キーフレーム間隔", t: false, ly: "L7", v: "2秒（60フレームごと）",
                d: "それだけで絵に戻せるフレーム（キーフレーム、IDR フレーム）を何秒ごと、何フレームごとに入れるかの設定。",
                s: [{ label: "ITU-T 勧告 H.264", href: "https://www.itu.int/rec/T-REC-H.264" }, HLS2],
                r: "LL-HLS のセグメントの長さ（2秒）に合わせる。長くしすぎるとセグメントが作れず、遅延も切り替えの待ちも延びる。",
              }],
            },
          ],
        },
        {
          id: "ph-srt", l: "SRT", t: false, ly: "L4", v: "srt://ingest.example.jp:9000",
          d: "Secure Reliable Transport。UDP の上で、失われたパケットだけを決まった遅延の範囲で送り直し、暗号化もする映像の伝送プロトコル。IETF には個人の Internet-Draft として出されている。",
          s: [SRT],
          r: "揺れやすいモバイル回線でも、遅延をほぼ一定に保ちながら映像を受け口へ届ける。",
          rel: ["ing-port"],
          c: [
            { id: "ph-udp", l: "UDP", ly: "L4", v: "50100 → 9000", r: "SRT は UDP に載る。受け口のポート番号は配信サービスが決める（ここでは 9000 の例）。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            {
              id: "ph-caller", l: "コーラーとリスナー", t: false, ly: "L4",
              d: "SRT の接続のしかたの1つ。リスナーが待ち受け、コーラーがハンドシェイクを始める。両方から始めるランデブーもある。",
              s: [SRT],
              r: "スマホがコーラー、受け口がリスナー。CGN の内側からでも、こちらから始めればつながる。",
              c: [{
                id: "ph-streamid", l: "Stream ID", t: false, ly: "L7", v: "例：#!::r=live/eisa,m=publish",
                d: "SRT のハンドシェイクの拡張に入れる、最大 512 バイトの文字列。どの配信に入るのかなどを受け手に伝える。",
                s: [SRT],
                r: "受け口は Stream ID を見て、どの配信の映像かを決める。",
              }],
            },
            { id: "ph-handshake", l: "SRT のハンドシェイク", t: false, ly: "L4", d: "SRT の接続の始めのやり取り。コーラーとリスナーでは誘導（induction）と結論（conclusion）の2往復で、版・遅延量・暗号の有無などを決める。", s: [SRT], r: "ここで両者の遅延量の大きいほうに決まり、Stream ID も届く。", rel: ["ph-latency", "ph-streamid"] },
            { id: "ph-rendezvous", l: "ランデブー", t: false, ly: "L4", d: "SRT の接続のしかたの1つ。両側が同時にハンドシェイクを始め、どちらも待ち受けにならない。", s: [SRT], r: "両側とも NAT の内側にいるときの方法。今回は受け口が待ち受けられるので使わない。", rel: ["ph-caller"] },
            {
              id: "ph-arq", l: "再送制御", ly: "L4",
              r: "全部を送り直すのではなく、NAK で知らされた欠けたパケットだけを送り直す。",
              c: [
                { id: "ph-seq", l: "シーケンス番号", t: false, ly: "L4", d: "SRT のパケットごとに付く31ビットの通し番号。TCP のようにバイトごとではなく、パケットを1つずつ数える。", s: [SRT], v: "例：1000, 1001, …", r: "受け口は抜けた番号で、パケットが失われたことに気づく。" },
                { id: "ph-ack", l: "ACK", ly: "L4", r: "受け口が「ここまで届いた」と定期的に返す。RTT もこれで測る。" },
                { id: "ph-nak", l: "NAK", t: false, ly: "L4", d: "SRT の受け手が、届かなかったパケットのシーケンス番号を並べて送り手に知らせる制御パケット。送り手はその番号だけを送り直す。", s: [SRT], r: "1001 が抜けたら「1001 を送って」と頼み、スマホは 1001 だけを送り直す。" },
              ],
            },
            {
              id: "ph-latency", l: "SRT の遅延量", t: false, ly: "L4", v: "例：500 ms（RTT の3〜4倍）",
              d: "受け手が届いたパケットをためておき、送り手が付けた時刻から決まった時間後に渡す仕組み（TSBPD）の待ち時間。両者の値の大きいほうになり、最小は 120 ms。",
              s: [SRT],
              r: "この時間の中なら再送が間に合う。モバイル回線の揺れを見込んで RTT より十分長くする。",
              c: [
                { id: "ph-rtt", l: "RTT", ly: "L4", v: "例：120〜150 ms", r: "那覇〜東京をモバイル回線で往復する時間。遅延量は RTT の3〜4倍が目安。" },
                { id: "ph-tlpkt", l: "遅すぎるパケットの破棄", t: false, ly: "L4", d: "SRT の Too-Late Packet Drop。遅延量の中で再送が間に合わなかったパケットは待たずにあきらめ、次のパケットを時刻どおりに渡す。", s: [SRT], r: "遅れを溜めないため、間に合わない分は捨てる。そのぶん画面に乱れが出る。" },
              ],
            },
            {
              id: "ph-aes", l: "AES", ly: "L4", v: "AES-128（CTR）",
              r: "SRT は映像の中身を AES で暗号化する。モバイル回線の途中では中身が見えない。",
              c: [{ id: "ph-pass", l: "パスフレーズ", ly: "L4", v: "例：配信ごとに決めた長い文字列", r: "配信者と受け口で同じパスフレーズを設定し、そこから PBKDF2 で鍵を包む鍵を作る。合わなければつながらない。" }],
            },
            { id: "ph-fec", l: "FEC", tc: ["ccna"], ly: "L4", r: "SRT では任意で、誤り訂正の情報を足して少しの損失を再送なしで直せる。そのぶん上りを多く使う。" },
            { id: "ph-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "SRT のパケットは IP と UDP のヘッダーを足しても MTU を超えない大きさで送り、途中で分割されないようにする。" },
            { id: "ph-key", l: "偶数と奇数の鍵", t: false, ly: "L4", d: "SRT は暗号化の鍵を途中で取り替える。偶数の鍵と奇数の鍵を用意し、パケットの KK の印でどちらで暗号化したかを示す。", s: [SRT], r: "長い配信の途中で鍵を替えても、映像を止めずに切り替えられる。", rel: ["ph-aes"] },
            { id: "ph-srtpkt", l: "SRT のデータパケット", t: false, ly: "L4", d: "UDP の中身に入る SRT のパケット。先頭 128 ビットにシーケンス番号・暗号化の印・再送の印・時刻・宛先のソケット ID が並ぶ。", s: [SRT], r: "下の図で、再送の印（R）や暗号化の印（KK）の位置を確かめる。", c: [{ id: "hdr-srt", hdr: "srt" }] },
          ],
        },
        {
          id: "ph-rtmp", l: "RTMP（RTMPS）", t: false, ly: "L7", v: "rtmps://ingest.example.jp:443/live",
          d: "Real-Time Messaging Protocol。TCP の1本の接続の上で、映像と音声を小さな塊に分けて運ぶプロトコル。RTMPS は TLS で包んだもの。",
          s: [ERTMP, IANA1935],
          r: "SRT に対応しないアプリの受け口。昔から広く使われ、多くの配信アプリが対応している。",
          c: [
            { id: "ph-tcp", l: "TCP", ly: "L4", v: "TCP 1935（RTMPS は 443）", r: "失われたら TCP が必ず送り直すので、遅れてでも全部届く。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "ph-hol", l: "ヘッドオブラインブロッキング", ly: "L4", r: "1つ失われると後ろが届いていても待たされる。損失の多いモバイル回線では遅れが積み上がりやすい。", rel: ["ph-arq"] },
            { id: "ph-tls", l: "TLS", ly: "TLS", r: "RTMPS では TLS で暗号化し、ストリームキーを盗み見られないようにする。" },
            { id: "ph-ertmp", l: "Enhanced RTMP", t: false, ly: "L7", d: "古い RTMP と FLV に、HEVC・AV1 などの新しいコーデックや複数のトラックを足した拡張仕様。", s: [ERTMP], r: "RTMP でも H.265 を送れるようにする。受け口も対応している必要がある。" },
            { id: "ph-streamkey", l: "ストリームキー", t: false, ly: "L7", v: "例：live_xxxx…", d: "配信サービスが配信者ごとに発行する秘密の文字列。受け口の URL と一緒に送り、だれのどの配信かを示す。", s: [ERTMP], r: "知られると他人に配信を乗っ取られるので、平文の RTMP ではなく RTMPS で送る。", rel: ["ing-auth"] },
          ],
        },
        {
          id: "ph-abr", l: "上りの画質の自動調整", t: false, ly: "L7",
          d: "送る側が、回線の RTT・損失・送り切れずに溜まった量を見て、エンコードのビットレートや解像度をその場で上げ下げすること。",
          s: [SRT],
          r: "会場が混んで上りが細くなったら 4 Mbps から 1.5 Mbps・720p に下げ、止まるより画質を落とすほうを選ぶ。",
          rel: ["ph-bitrate", "ph-res"],
          c: [
            { id: "ph-cc", l: "輻輳制御", ly: "L4", r: "回線が混んだら送る量を減らす。SRT も送る速さを抑える仕組みを持つ。" },
            { id: "ph-loss", l: "パケット損失", ly: "L4", v: "例：2〜5%", r: "損失が増えたら再送も増え、上りをさらに使う。早めにビットレートを下げる合図になる。" },
            { id: "ph-queue", l: "キューイング遅延", ly: "L4", r: "送り切れない分は送信の待ち行列に溜まり、そのぶん遅延が延びる。" },
          ],
        },
      ],
    },

    /* ---------------- 携帯会社（那覇） ---------------- */
    {
      id: "ran", l: "基地局とコア", full: "携帯会社の基地局とコアネットワーク", zone: "mob", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "スマホと電波でつながる基地局と、利用者の認証・アドレスの割り当て・インターネットへの出口を受け持つ携帯会社の網。",
      s: [TS38300, TS23501],
      r: "配信者のスマホの上りの通信をまとめて、インターネットへ出す。",
      c: [
        { id: "ran-bs", l: "基地局", ly: "L2", r: "会場の近くの基地局。見物の人のスマホも同じ基地局を分け合うので、上りが混みやすい。", rel: ["ph-5g"] },
        { id: "ran-upf", l: "UPF", t: false, ly: "L3", d: "5G のコアネットワークで、利用者のデータを転送し、インターネットへの出口になる機能。", s: [TS23501], r: "スマホの上りの映像はここから外へ出る。" },
        { id: "ran-dns", l: "フルサービスリゾルバー", ly: "L7", r: "携帯会社の DNS。スマホの ingest.example.jp の問い合わせに答える。", rel: ["ph-a", "ph-aaaa"] },
        { id: "ran-ca", l: "キャリアアグリゲーション", ly: "L2", r: "複数の周波数をまとめて使えば上りも太くなるが、混んだ会場ではそれでも足りないことがある。" },
        { id: "ran-cgn", l: "CGN", ly: "L4", ip: 4, v: "10.20.30.40:50100 ⇔ 203.0.113.200:40100", r: "多くのスマホで1つのグローバル IP アドレスを分け合う。受け口から見える送信元はこのアドレス。UDP の変換は通信が途絶えると消える。", rel: ["ph-private"] },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "ix", l: "IX", full: "IX（インターネットエクスチェンジ）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。",
      s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "携帯会社・配信サーバー・CDN・視聴者のプロバイダがここでつながる。",
      c: [
        { id: "ix-bgp", l: "BGP", ly: "L3", r: "AS どうしが経路を交換し、那覇からの映像と東京の視聴者への配信の道を決める。", c: [{ id: "ix-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "携帯会社・配信サービス・CDN・視聴者のプロバイダはそれぞれ別の AS。" }] },
        { id: "ix-ttl", l: "TTL", ly: "L3", v: "64 → 56 など", r: "ルーターを1台通るごとに1減る（IPv6 ではホップリミット）。下の封筒の中身の表で、区間ごとに減るのを見る。" },
        { id: "ix-cable", l: "海底ケーブル", t: false, ly: "L2", d: "海の底に敷いた光ファイバーの通信ケーブル。沖縄と九州の間は複数のルートで結ばれている。", s: [CABLE1, CABLE2], r: "那覇からの映像はまず海底ケーブルで九州へ渡り、基幹回線で東京へ向かう。" },
        { id: "ix-prop", l: "伝搬遅延", tc: ["ccna"], ly: "L2", v: "片道 約10 ms（道のり約2,000 km の例）", r: "光がファイバーを進む時間。距離で決まり、配信の設定では縮められない。" },
      ],
    },

    /* ---------------- 配信サーバーのデータセンター（東京） ---------------- */
    {
      id: "ingest", l: "インジェスト", full: "インジェストサーバー（配信の受け口）", zone: "dc", col: 0, row: 0, icon: "server-bolt", t: false,
      v4: "192.0.2.10", v6: "2001:db8:10::10",
      d: "配信者から送られてくるライブの映像を最初に受け取るサーバー。認証して、トランスコーダーへ渡す。",
      s: [SRT, ERTMP],
      r: "那覇のスマホからの SRT（または RTMPS）を受けて、復号し、トランスコーダーへ渡す。",
      c: [
        { id: "ing-port", l: "受け口のポート", t: false, ly: "L4", v: "UDP 9000（SRT）／TCP 443（RTMPS）", d: "インジェストサーバーが映像を待ち受けるポート番号。SRT は UDP、RTMP は TCP 1935、RTMPS は TCP 443 が多い。", s: [SRT, IANA1935], r: "SRT のリスナーとして UDP で待ち受ける。", rel: ["ph-srt"] },
        { id: "ing-auth", l: "配信者の確認", t: false, ly: "L7", d: "受け口が、Stream ID やストリームキー、パスフレーズを見て、登録された配信者の配信かを確かめること。", s: [SRT, ERTMP], r: "合わない配信は受け付けない。他人が勝手に同じ配信枠へ流すのを防ぐ。", rel: ["ph-streamkey", "ph-streamid"] },
        { id: "ing-lb", l: "ロードバランサ", ly: "L4", r: "受け口を何台か並べ、配信ごとに振り分ける。UDP の SRT は、1本の配信を同じサーバーへ送り続ける必要がある。" },
        { id: "ing-stats", l: "SRT の統計", t: false, ly: "L4", d: "SRT の送り手と受け手が数える、RTT・損失・再送・捨てたパケットの数・受け取りの速さなどの値。ACK にも RTT や受け取りの速さが載る。", s: [SRT], r: "配信の調子を見る手がかり。上りが細いかどうかはここで分かる。" },
        { id: "ing-recvbuf", l: "受信バッファ", t: false, ly: "L4", d: "SRT の受け手が、届いたパケットを遅延量の分だけためておく場所。順番を並べ直し、再送を待つ。", s: [SRT], r: "500 ms 分ためてから、送り手の時刻どおりにトランスコーダーへ渡す。", rel: ["ph-latency"] },
        { id: "ing-jitter", l: "ジッター", ly: "L4", r: "モバイル回線ではパケットごとの遅延がばらつく。SRT の遅延量の分だけためて、一定の間隔に戻す。", rel: ["ph-latency"] },
      ],
    },
    {
      id: "trans", l: "トランスコーダー", full: "トランスコーダーとパッケージャー（オリジン）", zone: "dc", col: 1, row: 0, icon: "server-cog", t: false,
      v4: "192.0.2.20", v6: "2001:db8:10::20",
      d: "受け取った映像を複数の画質に作り直し（トランスコード）、配信の形式（LL-HLS のパートとプレイリスト）に切り分けて、CDN からの要求に答えるサーバー。",
      s: [HLS2, CMAF],
      r: "1本の 4 Mbps の映像から、視聴者の回線に合わせて選べる画質の並びを作り、CDN のオリジンになる。",
      c: [
        {
          id: "tr-transcode", l: "トランスコード", t: false, ly: "L7",
          d: "一度圧縮された映像を復号し、別のビットレート・解像度・コーデックで圧縮し直すこと。",
          s: [HLS2],
          r: "ライブなので、映像が届くそばから遅れずに作り直し続ける。",
          c: [
            { id: "tr-ladder", l: "ABR のラダー", t: false, ly: "L7", v: "1080p 3.5 Mbps・720p 2 Mbps・480p 1 Mbps・360p 0.5 Mbps", d: "同じ映像を、解像度とビットレートの違う何段かに作り分けた並び。プレーヤーはこの中から回線に合う段を選ぶ。", s: [RFC(8216, "HTTP Live Streaming")], r: "元の 4 Mbps を超える段は作らない。細い回線の視聴者には 360p を出す。", rel: ["vw-abr"] },
            { id: "tr-gpu", l: "GPU", ly: "L7", r: "4段の画質を同時に作り直す重い計算を、並列の計算が得意な GPU に任せる。" },
            { id: "tr-out", l: "H.264", ly: "L7", r: "配信者が H.265 で送ってきても、どの視聴者の機器でも再生できるよう、出力は H.264 にそろえることが多い。" },
            { id: "tr-align", l: "キーフレームの位置合わせ", t: false, ly: "L7", d: "どの画質でも同じ時刻にキーフレームを置き、セグメントの切れ目をそろえること。画質を切り替えても映像が途切れない。", s: [RFC(8216, "HTTP Live Streaming")], r: "2秒ごとにすべての段でキーフレームをそろえる。", rel: ["ph-gop"] },
          ],
        },
        { id: "tr-origin", l: "オリジン", full: "オリジンサーバー", t: false, ly: "L7", d: "CDN のエッジが、キャッシュにないものを取りに行く元のサーバー。", s: [RFC(9111, "HTTP のキャッシュ")], r: "CDN から来るプレイリストとパートの要求に答える。視聴者は直接ここへは来ない。", rel: ["cdn-cache"] },
        {
          id: "tr-pkg", l: "パッケージング", t: false, ly: "L7",
          d: "エンコードした映像を、配信に使う入れ物（CMAF など）に入れて、セグメントやパートに切り分けること。",
          s: [CMAF, HLS2],
          r: "2秒のセグメントを作り終わるのを待たず、0.5秒ずつのパートにして先に出す。",
          c: [
            { id: "tr-cmaf", l: "CMAF", t: false, ly: "L7", d: "Common Media Application Format。ISO の基本メディアファイル形式（fMP4）をもとにした、区切って配る映像の共通の形式。", s: [CMAF], r: "HLS でも MPEG-DASH でも同じファイルを使える。" },
            { id: "tr-chunk", l: "CMAF チャンク", t: false, ly: "L7", d: "CMAF の断片（フラグメント）をさらに細かく分けた単位。断片の全体ができる前に送り始められる。", s: [CMAF], r: "LL-HLS のパートは、このチャンクを1つ以上まとめたもの。" },
            { id: "tr-seg", l: "セグメント", t: false, ly: "L7", v: "2秒", d: "HLS で映像を時間で区切ったファイル。プレイリストに順番に並べる。", s: [RFC(8216, "HTTP Live Streaming")], r: "キーフレーム間隔と同じ2秒。従来の HLS ならこれが出来上がるまで配れない。" },
            { id: "tr-part", l: "パート", full: "パート（部分セグメント）", t: false, ly: "L7", v: "0.5秒（PART-TARGET）", d: "LL-HLS で、セグメントの途中までを先に配る短い断片。プレイリストの EXT-X-PART で示す。", s: [HLS2], r: "1つのセグメントを4つのパートに分ける。", c: [{ id: "tr-indep", l: "INDEPENDENT=YES", t: false, ly: "L7", d: "EXT-X-PART の属性で、そのパートがキーフレームから始まり、前のパートなしで再生を始められることを示す。", s: [HLS2], r: "見始めや画質の切り替えはこの印の付いたパートから。2秒に1つある。" }] },
          ],
        },
        {
          id: "tr-playlist", l: "LL-HLS のプレイリスト", t: false, ly: "L7", v: "live/720p.m3u8",
          d: "低遅延の HLS（LL-HLS）のメディアプレイリスト。セグメントに加えてパート・次のパートの予告・サーバーの能力を書き、パートができるたびに更新する。",
          s: [HLS2, RFC(8216, "HTTP Live Streaming")],
          r: "0.5秒ごとに新しいパートを書き足す。プレーヤーはこれを読んで次に取るものを知る。",
          c: [
            { id: "tr-master", l: "マスタープレイリスト", t: false, ly: "L7", v: "live/master.m3u8", d: "HLS で、画質ごとのメディアプレイリストの場所とビットレート・解像度を並べた最初のプレイリスト。2nd Edition ではマルチバリアントプレイリストと呼ぶ。", s: [RFC(8216, "HTTP Live Streaming"), HLS2], r: "プレーヤーは最初にこれを取り、ラダーのどの段から始めるかを決める。", rel: ["tr-ladder"] },
            { id: "tr-target", l: "EXT-X-TARGETDURATION", t: false, ly: "L7", v: "2", d: "メディアプレイリストのセグメントの長さの上限（秒）。HOLD-BACK やブロッキングの待ちの上限はこの何倍かで決まる。", s: [RFC(8216, "HTTP Live Streaming"), HLS2], r: "2秒。低遅延でないプレーヤーの HOLD-BACK は、この3倍の6秒以上になる。" },
            { id: "tr-control", l: "EXT-X-SERVER-CONTROL", t: false, ly: "L7", v: "CAN-BLOCK-RELOAD=YES,PART-HOLD-BACK=1.5", d: "サーバーができること（ブロッキングリロードや差分の更新）と、再生位置の目安を知らせるタグ。", s: [HLS2], r: "プレーヤーはこれを見て、_HLS_msn を付けた要求を使ってよいと知る。" },
            { id: "tr-extpart", l: "EXT-X-PART", t: false, ly: "L7", v: "#EXT-X-PART:DURATION=0.5,URI=\"p120.2.mp4\"", d: "プレイリストで1つのパートを表すタグ。長さ（DURATION）と場所（URI）を書く。長さは EXT-X-PART-INF の PART-TARGET 以下。", s: [HLS2], r: "セグメント 120 の3つ目のパートができたことを知らせる。" },
            { id: "tr-preload", l: "EXT-X-PRELOAD-HINT", t: false, ly: "L7", v: "TYPE=PART,URI=\"p120.3.mp4\"", d: "次にできるパートの URI を先に知らせるタグ。プレーヤーは出来上がる前に要求を出しておける。", s: [HLS2], r: "プレーヤーは次のパートを先に頼んでおき、できた瞬間に受け取る。" },
            { id: "tr-block", l: "ブロッキングリロード", t: false, ly: "L7", v: "live/720p.m3u8?_HLS_msn=120&_HLS_part=3", d: "EXT-X-SERVER-CONTROL に CAN-BLOCK-RELOAD=YES を書いたサーバーが、要求されたセグメント番号・パート番号ができるまで返事を保留する仕組み。ターゲット時間の3倍を超えて待たせるなら 503 などを返す。", s: [HLS2], r: "プレーヤーが何度も取りに来る（ポーリング）代わりに、できた瞬間に返す。" },
            { id: "tr-holdback", l: "PART-HOLD-BACK", t: false, ly: "L7", v: "1.5秒", d: "プレイリストの最後から何秒手前で再生するかの最小値。PART-TARGET の2倍以上で、3倍以上が望ましい。", s: [HLS2], r: "0.5秒のパート3つ分。これが LL-HLS の遅延の土台になる。", rel: ["vw-latency"] },
            { id: "tr-skip", l: "EXT-X-SKIP", full: "EXT-X-SKIP（差分の更新）", t: false, ly: "L7", d: "プレイリストの古い部分を省いて送る差分の更新で、省いたセグメントの数を示すタグ。省いてよい範囲はターゲット時間の6倍より前。", s: [HLS2], r: "0.5秒ごとに取り直すプレイリストを小さくし、通信量を減らす。" },
            { id: "tr-pdt", l: "EXT-X-PROGRAM-DATE-TIME", t: false, ly: "L7", v: "2026-08-20T19:30:00.000+09:00", d: "次のセグメントの最初の絵に、実際の日付と時刻（ミリ秒まで）を結び付けるタグ。", s: [HLS2], r: "撮影した時刻が分かるので、プレーヤーは自分がどれだけ遅れているかを測れる。", rel: ["vw-latency"] },
            { id: "tr-report", l: "EXT-X-RENDITION-REPORT", t: false, ly: "L7", d: "ほかの画質のプレイリストの最新のセグメント番号とパート番号を知らせるタグ。画質を切り替えるとき、すぐ正しい番号で要求できる。", s: [HLS2], r: "720p から 480p に替えるとき、480p の最新のパートを迷わず頼める。" },
          ],
        },
      ],
    },
    {
      id: "chat", l: "コメントサーバー", full: "コメントサーバー（WebSocket）", zone: "dc", col: 0, row: 1, icon: "messages", t: false,
      v4: "192.0.2.30", v6: "2001:db8:10::30",
      d: "視聴者のコメントを受け取り、同じ配信を見ている全員にすぐ配るサーバー。映像とは別の接続で動く。",
      s: [RFC(6455, "WebSocket")],
      r: "映像の CDN とは別に、wss://chat.example.jp でコメントを行き来させる。",
      c: [
        {
          id: "chat-ws", l: "WebSocket", ly: "L7", v: "wss://chat.example.jp/live/eisa",
          r: "接続を張ったままにして、サーバーからいつでもコメントを押し出せる。プレイリストのように取りに行かなくてよい。",
          c: [
            { id: "chat-frame", l: "WebSocket のフレーム", t: false, ly: "L7", d: "WebSocket で送るデータの単位。種類（テキスト・バイナリ・Ping・Pong・切断）と長さを先頭に書く。クライアントから送るフレームはマスクする。", s: [RFC(6455, "WebSocket")], r: "1つのコメントが1つのテキストフレームで流れる。" },
            { id: "chat-ping", l: "Ping と Pong", t: false, ly: "L7", d: "WebSocket の制御フレーム。Ping を受けた側は Pong を返し、接続が生きているかを確かめる。", s: [RFC(6455, "WebSocket")], r: "コメントがしばらくなくても、ときどき送って途中の NAT の変換表から消えないようにする。" },
            { id: "chat-json", l: "JSON", ly: "L7", v: "{\"user\":\"…\",\"text\":\"…\"}", r: "コメントの中身は JSON で書いて送る。" },
            { id: "chat-tls", l: "TLS", ly: "TLS", v: "wss://（TCP 443）", r: "wss は TLS で包んだ WebSocket。途中でコメントを読まれない。" },
            { id: "chat-upgrade", l: "101 Switching Protocols", t: false, ly: "L7", d: "HTTP の Upgrade: websocket の要求に、サーバーが WebSocket へ切り替えると答えるステータスコード。以後は同じ TCP の接続で WebSocket のフレームを送り合う。", s: [RFC(6455, "WebSocket")], r: "最初の1往復だけ HTTP。そのあとはコメントのフレームが両方向に流れる。" },
          ],
        },
        { id: "chat-fanout", l: "コメントの配布", t: false, ly: "L7", d: "1人のコメントを、同じ部屋（配信）に入っている全員の接続へ送ること。サーバーを何台かに分け、サーバーどうしでも中継する。", s: [RFC(6455, "WebSocket")], r: "視聴者が増えたらサーバーを足し、どのサーバーにつないだ人にも同じコメントを配る。", rel: ["chat-scale"] },
        { id: "chat-scale", l: "スケールアウト", ly: "L7", r: "接続を張りっぱなしにする分、同時視聴者の数だけ接続が要る。サーバーの台数を増やして受ける。" },
      ],
    },
    {
      id: "rtc", l: "WebRTC サーバー", full: "低遅延配信サーバー（WebRTC、WHIP と WHEP）", zone: "dc", col: 1, row: 1, icon: "video", t: false,
      v4: "192.0.2.40", v6: "2001:db8:10::40",
      d: "WebRTC で映像を受け取り、そのまま多くの視聴者へ中継するメディアサーバー（SFU）。HTTP の WHIP で受け、WHEP で配る。",
      s: [RFC(9725, "WHIP"), WHEP, RFC(8825, "WebRTC の全体像")],
      r: "LL-HLS の数秒より短い、1秒未満の遅延がほしいときの別の道。",
      c: [
        { id: "rtc-whip", l: "WHIP", t: false, ly: "L7", v: "POST https://rtc.example.jp/whip/eisa", d: "WebRTC-HTTP Ingestion Protocol。配信者が SDP のオファーを HTTP の POST（application/sdp）で送り、201 Created と Location の URL でセッションを作る、WebRTC の取り込みの決まり。終えるときは DELETE。", s: [RFC(9725, "WHIP")], r: "スマホから WebRTC で上げる。上りは送るだけ（sendonly）。" },
        { id: "rtc-whep", l: "WHEP", t: false, ly: "L7", d: "WebRTC-HTTP Egress Protocol。視聴者が HTTP の POST で SDP のオファーを送り、WebRTC で映像を受け取る決まり。IETF で RFC になる前の審査中。", s: [WHEP], r: "視聴者のブラウザが WebRTC で受ける。CDN のキャッシュは使えず、サーバーが視聴者ごとに送る。" },
        { id: "rtc-201", l: "201 Created", t: false, ly: "L7", v: "Location: /whip/eisa/session1", d: "HTTP で、要求によって新しい資源ができたことを表すステータスコード。WHIP では SDP のアンサーと、セッションの URL（Location）を返す。", s: [RFC(9725, "WHIP"), RFC(9110, "HTTP の意味")], r: "このセッションの URL に、あとで PATCH や DELETE を送る。" },
        { id: "rtc-sfu", l: "SFU", t: false, ly: "L7", d: "Selective Forwarding Unit。受けたメディアを混ぜたり符号化し直したりせず、選んで複数の相手へ転送するサーバーの形。", s: [RFC(7667, "RTP のトポロジー")], r: "配信者の映像1本を、WHEP の視聴者一人ひとりへ転送する。" },
        { id: "rtc-sdp", l: "SDP", full: "SDP（オファーとアンサー）", t: false, ly: "L7", d: "Session Description Protocol。使うコーデック・暗号の鍵の指紋・つながる候補のアドレスなどを書いた文書。オファーを送り、アンサーで答える。", s: [RFC(8866, "SDP")], r: "HLS のプレイリストの代わりに、1対1で条件を決める。" },
        { id: "rtc-ice", l: "ICE", t: false, ly: "L4", d: "Interactive Connectivity Establishment。つながりそうなアドレスの候補を集めて実際に試し、通る組み合わせを選ぶ手順。", s: [RFC(8445, "ICE"), RFC(9725, "WHIP")], r: "CGN や家のルーターの内側からでも、UDP で通る道を見つける。", c: [
          { id: "rtc-stun", l: "STUN", ly: "L4", r: "自分が外からどのアドレスとポートに見えているかを知り、候補に入れる。" },
          { id: "rtc-trickle", l: "トリクル ICE", t: false, ly: "L4", d: "ICE の候補を全部集め終わるのを待たず、見つかった順に相手へ送る方法。WHIP では HTTP の PATCH で送る。", s: [RFC(9725, "WHIP")], r: "つながるまでの時間を縮める。" },
        ] },
        { id: "rtc-udp", l: "UDP", ly: "L4", r: "WebRTC の映像は UDP で運ぶ。TCP のように失われた分を待たないので、遅延が短い。" },
        { id: "rtc-dtls", l: "DTLS", ly: "TLS", r: "UDP の上で鍵を決める。決めた鍵で映像を SRTP に暗号化する。" },
        { id: "rtc-srtp", l: "SRTP", t: false, ly: "L4", d: "Secure RTP。RTP の中身を暗号化し、改ざんを見つけられるようにしたもの。WebRTC では鍵を DTLS で決める。", s: [RFC(3711, "SRTP"), RFC(5764, "DTLS-SRTP")], r: "失われても待たずに次を再生するので、遅延は短いが乱れは残る。", c: [{ id: "rtc-rtp", l: "RTP", ly: "L4", r: "映像の小さな塊に番号と時刻を付けて UDP で運ぶ。" }] },
      ],
    },

    /* ---------------- CDN のエッジ（東京） ---------------- */
    {
      id: "cdn", l: "CDNエッジ", full: "CDN のエッジサーバー（live.example.jp）", zone: "cdnz", col: 0, row: 1, icon: "cloud-network", t: "CDN",
      v4: "198.51.100.20", v6: "2001:db8:5100::20",
      r: "東京の視聴者の近くでパートとプレイリストを配る。同じものを大勢が同時に取りに来るので、オリジンの代わりに答える。",
      c: [
        {
          id: "cdn-cache", l: "キャッシュ", ly: "L7",
          r: "一度オリジンから取ったパートを覚えておき、ほかの視聴者にはここから返す。",
          c: [
            { id: "cdn-hit", l: "キャッシュヒット", t: false, ly: "L7", d: "要求されたものがキャッシュにあり、オリジンへ取りに行かずに返せること。", s: [RFC(9111, "HTTP のキャッシュ")], r: "1万人が同じパートを頼んでも、オリジンへ取りに行くのは最初の1回だけ。" },
            { id: "cdn-collapse", l: "リクエストの集約", t: false, ly: "L7", d: "キャッシュにないものへの同時の要求をまとめ、オリジンへは1つだけ送ること。", s: [RFC(9111, "HTTP のキャッシュ")], r: "まだできていないパートへの要求が同時に大量に来ても、オリジンへは1本だけ頼む。" },
            { id: "cdn-cc", l: "Cache-Control", t: false, ly: "L7", v: "プレイリスト max-age=1／パート max-age=60", d: "HTTP の応答で、キャッシュしてよいか、何秒覚えてよいかを指示するヘッダー。", s: [RFC(9111, "HTTP のキャッシュ")], r: "プレイリストはすぐ古くなるので短く、できたパートは変わらないので長く覚えさせる。" },
          ],
        },
        { id: "cdn-scale", l: "スケールアウト", ly: "L7", r: "同時視聴者が増えたら、エッジのサーバーを足してさばく。パートは全員同じなので、足すほど多く配れる。" },
        { id: "cdn-status", l: "ステータスコード", ly: "L7", v: "200／503", r: "ふつうは 200 OK。オリジンがターゲット時間の3倍を超えても答えられなければ 503 が返る。", rel: ["tr-block"] },
        { id: "cdn-cert", l: "サーバ証明書", ly: "TLS", v: "live.example.jp", r: "エッジが live.example.jp の証明書を出し、視聴者の PC が確かめてから TLS をつなぐ。" },
        { id: "cdn-anycast", l: "エニーキャスト", ly: "L3", r: "CDN によっては同じアドレスを各地のエッジに付け、経路の上でいちばん近いエッジへ届くようにする。" },
        { id: "cdn-https", l: "HTTPS", ly: "TLS", v: "TCP 443", r: "パートもプレイリストも HTTPS で配る。小さな要求が0.5秒ごとに続くので、1本の接続を使い回す。" },
        { id: "cdn-h3", l: "HTTP/3", ly: "L7", r: "対応するプレーヤーなら QUIC の上で受け、1つの損失でほかの要求まで待たされるのを避ける。" },
        { id: "cdn-h2", l: "HTTP/2", ly: "L7", r: "プレイリストの保留中の要求と次のパートの要求を、1本の接続に並べて送れる。" },
      ],
    },

    /* ---------------- 東京の視聴者の自宅 ---------------- */
    {
      id: "vrt", l: "ルーター", full: "視聴者の家のブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "視聴者の PC の出口。IPv4 では送信元を書き換え、IPv6 ではそのまま通す。",
      c: [
        { id: "vrt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "視聴者の PC から見た出口。CDN もコメントサーバーも、まずここへ送る。" },
        { id: "vrt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 ⇔ 203.0.113.5:61001", r: "外へ出るとき送信元を家のグローバル IP アドレスに書き換え、CDN からの返事を PC に戻す。" },
      ],
    },
    {
      id: "viewer", l: "視聴者のPC", full: "東京の視聴者の PC（ブラウザのプレーヤー）", zone: "home", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "配信を見る人のパソコン。ブラウザの中のプレーヤーがプレイリストを読み、パートを取って再生する。",
      s: [RFC(8216, "HTTP Live Streaming")],
      r: "東京の家で、那覇のエイサーを数秒遅れで見ながらコメントを書く。",
      c: [
        { id: "vw-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.1.10", r: "家の中のアドレス。CDN へはルーターの NAPT で出る。", rel: ["vrt-napt"] },
        { id: "vw-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::10", r: "IPv6 では書き換えなしで CDN とやり取りする。" },
        { id: "vw-dual", l: "デュアルスタック", ly: "L3", r: "PC は IPv4 と IPv6 の両方のアドレスを持ち、どちらでも CDN に届く。" },
        { id: "vw-a", l: "Aレコード", ly: "L7", ip: 4, v: "live.example.jp → 198.51.100.20", r: "CDN のエッジの IPv4 アドレス。" },
        { id: "vw-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "live.example.jp → 2001:db8:5100::20", r: "CDN のエッジの IPv6 アドレス。" },
        { id: "vw-tcp", l: "TCP", ly: "L4", v: "50000 → 443", r: "HTTP/2 の HTTPS は TCP の上。1本の接続でプレイリストとパートを取り続ける。" },
        { id: "vw-happy", l: "Happy Eyeballs", ly: "L4", r: "live.example.jp に A と AAAA の両方があるので、IPv6 を先に試し、少し遅れて IPv4 も試して早いほうを使う。" },
        {
          id: "vw-player", l: "ストリーミング", ly: "L7",
          r: "プレーヤーはプレイリストを読みながらパートを取り、届いたそばから再生する。",
          c: [
            { id: "vw-buffer", l: "ストリーミング映像", ly: "L7", v: "バッファ 1.5〜3秒", r: "少しためてから再生し、回線の揺れで止まらないようにする。ためる量を減らすほど遅延は短く、止まりやすくなる。" },
            { id: "vw-latency", l: "配信の遅延", t: false, ly: "L7", v: "LL-HLS 約3秒／従来の HLS 10秒以上／WebRTC 1秒未満", d: "撮影した瞬間から視聴者の画面に出るまでの時間。エンコード・上りの伝送・トランスコード・パッケージング・配信・プレーヤーのバッファを足したもの。", s: [HLS2, RFC(9725, "WHIP")], r: "那覇で太鼓が鳴ってから東京で聞こえるまで、エンコードと SRT の遅延量、PART-HOLD-BACK を足して約3秒。", rel: ["tr-holdback", "ph-latency"] },
            { id: "vw-rebuf", l: "再生の途切れ", full: "再生の途切れ（リバッファリング）", t: false, ly: "L7", d: "プレーヤーのバッファが空になり、次のデータが届くまで再生が止まること。", s: [RFC(8216, "HTTP Live Streaming")], r: "遅延を縮めてバッファを減らすほど起きやすい。LL-HLS ではパートを細かく取って防ぐ。" },
            { id: "vw-decode", l: "デコード", t: false, ly: "L7", d: "圧縮された映像や音声を伸長し、画面やスピーカーに出せる形に戻すこと。", s: [{ label: "ITU-T 勧告 H.264", href: "https://www.itu.int/rec/T-REC-H.264" }], r: "届いたパートの H.264 をデコードして画面に出す。" },
            { id: "vw-abr", l: "適応ビットレート", t: false, ly: "L7", d: "プレーヤーが、回線の速さやバッファの残りを見て、ラダーの中から取る画質を切り替えること。", s: [RFC(8216, "HTTP Live Streaming")], r: "家の Wi-Fi が混んだら 720p から 480p のパートに替える。上りの調整（配信者側）とは別の仕組み。", rel: ["tr-ladder", "tr-report"], c: [{ id: "vw-throughput", l: "スループット", ly: "L7", v: "例：8 Mbps", r: "パートを取るのにかかった時間から、いま出せる速さを見積もる。" }] },
          ],
        },
        { id: "vw-ws", l: "WebSocket", full: "WebSocket（コメント欄）", ly: "L7", r: "映像とは別の接続でコメントを受ける。映像より先にコメントが届くこともあるので、配信の遅延の差に注意。", rel: ["chat-ws"] },
      ],
    },
  ],

  links: [
    ["phone", "ran"], ["ran", "ix"], ["ix", "ingest"], ["ix", "rtc"], ["ix", "chat"], ["ingest", "trans"], ["ingest", "rtc"],
    ["trans", "cdn"], ["ix", "cdn"], ["vrt", "ix"], ["viewer", "vrt"],
  ],
  /* geo.routes で沖縄〜東京の線を引く */

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "配信者のスマホが会場の基地局に 5G でつながり、携帯会社からプライベート IP アドレス 10.20.30.40 をもらう。", path: ["phone", "ran"], on: ["ph-net", "ph-5g", "ph-private", "ran-bs"] },
    { ip: 6, t: "配信者のスマホが会場の基地局に 5G でつながり、IPv6 のアドレス 2001:db8:5a::40 をもらう。CGN は通らない。", path: ["phone", "ran"], on: ["ph-net", "ph-5g", "ph-gua", "ran-bs"] },
    { t: "配信アプリがカメラの映像を H.264 でエンコードする。1080p・30 fps・4 Mbps、キーフレームは2秒ごと。音は AAC。", path: ["phone"], on: ["ph-enc", "ph-codec", "ph-h264", "ph-h265", "ph-inter", "ph-aac", "ph-bitrate", "ph-res", "ph-fps", "ph-gop", "ph-keyint", "ph-lossy"] },
    { ip: 4, t: "受け口の名前 ingest.example.jp を携帯会社の DNS で引き、A レコード 192.0.2.10 を得る。", path: ["phone", "ran", "phone"], on: ["ph-a", "ran-dns"] },
    { ip: 6, t: "受け口の名前 ingest.example.jp を携帯会社の DNS で引き、AAAA レコード 2001:db8:10::10 を得る。", path: ["phone", "ran", "phone"], on: ["ph-aaaa", "ran-dns"] },
    { ip: 4, t: "スマホがコーラーとして SRT のハンドシェイクを UDP 9000 番へ送る。Stream ID で配信を名乗る。CGN が送信元を 203.0.113.200:40100 に書き換える。", path: ["phone", "ran", "ix", "ingest"], pk: [
      { seg: ["phone", "ran"], "無線": "5G（NR）", sip: "10.20.30.40", dip: "192.0.2.10", ttl: "64", sport: "50100", dport: "9000", note: "スマホと基地局の間は電波。Ethernet の MAC アドレスはない。" },
      { seg: ["ran", "ix"], sip: "203.0.113.200", dip: "192.0.2.10", ttl: "63", sport: "40100", dport: "9000", note: "CGN が送信元の IP とポートを共有のグローバル IP アドレスに書き換え、変換表に覚える。" },
      { seg: ["ix", "ingest"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", sip: "203.0.113.200", dip: "192.0.2.10", ttl: "56", sport: "40100", dport: "9000", note: "海底ケーブルと基幹回線のルーターの数だけ TTL が減っている。" },
    ], on: ["ph-srt", "ph-udp", "ph-caller", "ph-streamid", "ran-cgn", "ing-port", "ix-bgp", "ph-handshake", "ran-upf", "ix-as", "ix-cable", "ix-prop", "ix-ttl"] },
    { ip: 6, t: "スマホがコーラーとして SRT のハンドシェイクを UDP 9000 番へ送る。IPv6 では CGN がなく、送信元はそのまま。", path: ["phone", "ran", "ix", "ingest"], pk: [
      { seg: ["phone", "ran"], "無線": "5G（NR）", sip: "2001:db8:5a::40", dip: "2001:db8:10::10", ttl: "64", sport: "50100", dport: "9000" },
      { seg: ["ran", "ix"], sip: "2001:db8:5a::40", dip: "2001:db8:10::10", ttl: "63", sport: "50100", dport: "9000", note: "IPv6 では書き換えなし。変わるのはホップリミットだけ。" },
      { seg: ["ix", "ingest"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", sip: "2001:db8:5a::40", dip: "2001:db8:10::10", ttl: "56", sport: "50100", dport: "9000" },
    ], on: ["ph-srt", "ph-udp", "ph-caller", "ph-streamid", "ing-port", "ix-bgp", "ph-handshake", "ix-cable", "ix-prop", "ix-ttl"] },
    { t: "受け口がパスフレーズの合う相手か確かめ、遅延量（500 ms）を決める。以後、映像は AES で暗号化した SRT のデータパケットで流れる。", path: ["ingest", "ix", "ran", "phone"], on: ["ing-auth", "ph-aes", "ph-pass", "ph-latency", "ph-rtt", "ph-srtpkt", "ph-key", "ph-mtu"] },
    { t: "途中で 1001 番が失われる。受け口は NAK で 1001 だけを頼み、スマホが再送の印（R）を立てて送り直す。遅延量の中なので間に合い、ジッターも吸収される。", path: ["phone", "ran", "ix", "ingest"], pk: [
      { seg: ["phone", "ran"], "無線": "5G（NR）", sip: ["10.20.30.40", "2001:db8:5a::40"], dip: ["192.0.2.10", "2001:db8:10::10"], sport: "50100", dport: "9000", "シーケンス番号": "1001", "R（再送）": "1", "KK（暗号化）": "偶数の鍵" },
      { seg: ["ran", "ingest"], sip: ["203.0.113.200", "2001:db8:5a::40"], dip: ["192.0.2.10", "2001:db8:10::10"], sport: ["40100", "50100"], dport: "9000", "シーケンス番号": "1001", "R（再送）": "1", "KK（暗号化）": "偶数の鍵", note: "SRT の欄は暗号化されない先頭部分なので、途中で変わらない。IPv4 では CGN が IP とポートだけを書き換える。" },
    ], on: ["ph-arq", "ph-seq", "ph-ack", "ph-nak", "ing-jitter", "ph-latency", "ing-recvbuf", "ph-fec"] },
    { t: "SRT に対応しないアプリなら RTMPS で送る。TCP 443 の上の TLS でストリームキーと映像を送るが、1つ失われると後ろが待たされる。", path: ["phone", "ran", "ix", "ingest"], on: ["ph-rtmp", "ph-tcp", "ph-tls", "ph-streamkey", "ph-hol", "ph-ertmp"] },
    { t: "見物の人が増えて基地局の上りが混む。RTT と損失が増えたので、アプリは 4 Mbps・1080p から 1.5 Mbps・720p に下げ、止まらずに送り続ける。", path: ["phone", "ran"], on: ["ph-abr", "ph-cc", "ph-loss", "ph-queue", "ran-ca", "ph-bitrate", "ph-res", "ing-stats"] },
    { t: "受け口が映像を復号し、データセンターの中の新しい接続でトランスコーダーへ渡す。", path: ["ingest", "trans"], pk: [
      { seg: ["ix", "ingest"], sip: ["203.0.113.200", "2001:db8:5a::40"], dip: ["192.0.2.10", "2001:db8:10::10"], sport: ["40100", "50100"], dport: "9000" },
      { seg: ["ingest", "trans"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:11", sip: "10.0.1.10", dip: "10.0.1.20", ttl: "64", sport: "40000", dport: "9000", note: "受け口で SRT を終わらせ、中の網では私設のアドレスで別の接続を張る。IP・ポート・TTL がすべて新しくなる。" },
    ], on: ["ing-auth", "ing-port", "ing-lb"] },
    { t: "トランスコーダーが 1080p〜360p の4段のラダーに作り直す。どの段もキーフレームを同じ2秒ごとにそろえる。", path: ["trans"], on: ["tr-transcode", "tr-ladder", "tr-align", "ph-gop", "tr-gpu", "tr-out"] },
    { t: "パッケージャーが CMAF のチャンクから 0.5秒のパートを作る。4つで1つの2秒のセグメントになる。", path: ["trans"], on: ["tr-pkg", "tr-cmaf", "tr-chunk", "tr-part", "tr-seg", "tr-indep"] },
    { t: "パートができるたびにプレイリストへ EXT-X-PART を書き足し、次のパートを EXT-X-PRELOAD-HINT で予告する。PART-HOLD-BACK は 1.5秒。", path: ["trans"], on: ["tr-playlist", "tr-extpart", "tr-preload", "tr-holdback", "tr-report", "tr-target", "tr-control", "tr-pdt"] },
    { t: "東京の視聴者が配信ページを開く。live.example.jp を引くと A と AAAA の両方が返り、Happy Eyeballs で IPv6 を先に試す。", path: ["viewer"], on: ["vw-happy", "vw-dual", "vw-a", "vw-aaaa", "cdn-anycast"] },
    { ip: 4, t: "PC が CDN のエッジへ HTTPS でプレイリストを頼む。ルーターが NAPT で送信元を 203.0.113.5:61001 に書き換える。", path: ["viewer", "vrt", "ix", "cdn"], pk: [
      { seg: ["viewer", "vrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.20", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["vrt", "ix"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.20", ttl: "63", sport: "61001", dport: "443", note: "NAPT で送信元の IP とポートが書き換わる。MAC はルーターを越えるたびに付け替える。" },
      { seg: ["ix", "cdn"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:20", sip: "203.0.113.5", dip: "198.51.100.20", ttl: "60", sport: "61001", dport: "443", note: "プロバイダの中のルーターの数だけ TTL が減る。CDN は同じ東京にあるので近い。" },
    ], on: ["vw-private", "vrt-napt", "cdn-https", "cdn-h2", "tr-playlist", "vrt-gw", "vw-tcp", "cdn-cert", "tr-master"] },
    { ip: 6, t: "PC が CDN のエッジへ HTTPS でプレイリストを頼む。IPv6 では NAPT がなく、送信元 2001:db8:1::10 のまま。", path: ["viewer", "vrt", "ix", "cdn"], pk: [
      { seg: ["viewer", "vrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:5100::20", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["vrt", "ix"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:5100::20", ttl: "63", sport: "50000", dport: "443", note: "IPv6 では書き換えなし。変わるのは MAC とホップリミットだけ。" },
      { seg: ["ix", "cdn"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:20", sip: "2001:db8:1::10", dip: "2001:db8:5100::20", ttl: "60", sport: "50000", dport: "443" },
    ], on: ["vw-gua", "cdn-https", "cdn-h2", "tr-playlist", "vrt-gw", "vw-tcp", "cdn-cert", "tr-master"] },
    { t: "プレーヤーは _HLS_msn=120&_HLS_part=3 を付けてプレイリストを頼む。CDN は同じ要求をまとめてオリジンへ1本だけ送り、オリジンはそのパートができるまで返事を保留する。", path: ["viewer", "vrt", "ix", "cdn", "trans"], pk: [
      { seg: ["viewer", "cdn"], sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.20", "2001:db8:5100::20"], sport: ["61001", "50000"], dport: "443", "要求": "GET /live/720p.m3u8?_HLS_msn=120&_HLS_part=3" },
      { seg: ["cdn", "trans"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:51", sip: ["198.51.100.20", "2001:db8:5100::20"], dip: ["192.0.2.20", "2001:db8:10::20"], ttl: "64", sport: "45000", dport: "443", "要求": "同じ URL を1本だけ", note: "CDN は TLS と HTTP を終わらせ、オリジンへは自分のアドレスで別の接続を使う。何千人分の要求がここで1本にまとまる。" },
    ], on: ["tr-block", "cdn-collapse", "cdn-cache", "cdn-cc", "tr-control", "tr-skip", "tr-origin", "cdn-h3"] },
    { t: "パートができた瞬間にオリジンがプレイリストを返し、CDN は短い時間だけ覚えて全員に返す。続くパートの要求はキャッシュヒットになり、同時視聴者が増えてもオリジンの負担はほぼ変わらない。", path: ["trans", "cdn"], on: ["cdn-hit", "cdn-cc", "cdn-cache", "cdn-scale", "cdn-status"] },
    { t: "プレーヤーはプレイリストの最後から PART-HOLD-BACK 1.5秒手前でパートを取り、バッファにためて再生する。那覇で鳴った太鼓は約3秒後に東京で聞こえる。", path: ["cdn", "ix", "vrt", "viewer"], on: ["vw-player", "vw-buffer", "vw-latency", "tr-holdback", "tr-part", "vw-decode", "tr-pdt"] },
    { t: "家の Wi-Fi が混んでスループットが落ちる。プレーヤーは EXT-X-RENDITION-REPORT で 480p の最新のパートを知り、次のキーフレームから 480p に切り替える。", path: ["viewer", "vrt", "ix", "cdn"], on: ["vw-abr", "vw-throughput", "tr-report", "tr-ladder", "tr-align", "vw-rebuf", "tr-indep"] },
    { t: "コメント欄は別に wss://chat.example.jp へ WebSocket でつなぐ。HTTP の Upgrade に 101 Switching Protocols が返り、接続を張ったままにする。", path: ["viewer", "vrt", "ix", "chat"], on: ["vw-ws", "chat-ws", "chat-upgrade", "chat-tls"] },
    { t: "だれかのコメントが、同じ配信を見ている全員の接続へすぐ押し出される。映像は約3秒遅れなので、コメントのほうが先に届くことがある。視聴者が増えたらサーバーを足す。", path: ["chat", "ix", "vrt", "viewer"], on: ["chat-fanout", "chat-scale", "vw-latency", "chat-frame", "chat-json", "chat-ping"] },
    { t: "さらに遅延を縮めたいときは WebRTC を使う。スマホが WHIP で SDP のオファーを POST し、201 Created で答えをもらう。ICE で道を見つけ、DTLS で鍵を決めて SRTP で送る。", path: ["phone", "ran", "ix", "rtc"], on: ["rtc-whip", "rtc-sdp", "rtc-ice", "rtc-stun", "rtc-dtls", "rtc-srtp", "rtc-rtp", "rtc-201", "rtc-trickle", "rtc-udp"] },
    { t: "視聴者は WHEP で受け、遅延は1秒未満になる。ただし CDN のキャッシュは使えず、サーバーが視聴者ごとに送るので、大勢に配るなら LL-HLS のほうが向く。", path: ["rtc", "ix", "vrt", "viewer"], on: ["rtc-whep", "rtc-srtp", "vw-latency", "cdn-cache", "rtc-sfu"] },
  ],
  faults: [
    {
      id: "uplink-congest", l: "会場の上りが混み、再送が間に合わない",
      after: 10,
      at: "ran",
      steps: [
        { t: "演舞が始まり、見物の人が一斉に写真と動画を上げる。基地局の上りが混み、スマホの RTT は 500 ms を超え、損失は 10% に達する。", path: ["phone", "ran"], on: ["ran-bs", "ph-rtt", "ph-loss", "ph-queue"] },
        { t: "NAK で頼んだ再送も遅れ、SRT の遅延量（500 ms）を過ぎたパケットは受け口が待たずに捨てる。アプリが下げきる前に、キーフレームの一部も欠ける。", path: ["phone", "ran", "ix", "ingest"], on: ["ph-nak", "ph-latency", "ph-tlpkt", "ph-abr"] },
        { t: "東京の視聴者の画面では、映像がブロック状に崩れたり、一瞬止まったりする。音も途切れる。", path: ["cdn", "ix", "vrt", "viewer"], on: ["vw-player", "vw-buffer"] },
      ],
      check: "配信アプリや受け口の SRT の統計で RTT・損失率・再送数・捨てた数を見る。上りの速度を測り、遅延量を RTT の3〜4倍に広げるか、最初からビットレートを下げる。",
    },
    {
      id: "keyint-long", l: "キーフレーム間隔が長すぎる（10秒）",
      after: 12,
      at: "phone",
      steps: [
        { t: "配信アプリのキーフレーム間隔が既定の10秒のままだった。トランスコーダーは2秒ごとに切れ目を作れず、セグメントは10秒になる。", path: ["phone", "ran", "ix", "ingest", "trans"], on: ["ph-keyint", "ph-gop", "tr-seg", "tr-align"] },
        { t: "INDEPENDENT=YES のパートが10秒に1つしかなく、プレーヤーはそこまで再生を始められない。EXT-X-TARGETDURATION も10になり、低遅延でないプレーヤーの HOLD-BACK は30秒以上に延びる。画質の切り替えも10秒ごとにしかできない。", path: ["trans", "cdn"], on: ["tr-indep", "tr-part", "tr-target", "tr-playlist"] },
        { t: "視聴者には、開いてから映像が出るまで黒い画面が長く続き、出てからも遅延が10秒以上になる。", path: ["cdn", "ix", "vrt", "viewer"], on: ["vw-latency", "vw-player"] },
      ],
      check: "プレイリストの EXT-X-TARGETDURATION と INDEPENDENT=YES の間隔を見る。ffprobe でキーフレームの時刻を並べ、エンコーダーのキーフレーム間隔を2秒（60フレーム）に直す。",
    },
    {
      id: "playlist-cached", l: "CDN がプレイリストを長く覚えすぎる",
      after: 18,
      at: "cdn",
      steps: [
        { t: "オリジンの設定ミスで、プレイリストにも Cache-Control: max-age=60 が付いていた。CDN は一度取ったプレイリストを60秒間そのまま返す。", path: ["viewer", "vrt", "ix", "cdn"], on: ["cdn-cc", "cdn-cache", "cdn-hit"] },
        { t: "プレーヤーが _HLS_msn で先の番号を頼んでも、古いプレイリストには新しいパートが載っていない。次に取るものが分からず、バッファが空になる。", path: ["cdn", "ix", "vrt", "viewer"], on: ["tr-block", "tr-extpart", "vw-buffer"] },
        { t: "視聴者の画面では読み込み中の印が回って止まり、60秒ごとに数十秒先へ飛ぶ。コメントは届き続けるので、映像だけ止まったと気づく。", path: ["viewer"], on: ["vw-player", "vw-ws"] },
      ],
      check: "curl -I https://live.example.jp/live/720p.m3u8 で Cache-Control と Age を見る。続けて取り直しても EXT-X-MEDIA-SEQUENCE や最後の EXT-X-PART が進まなければ、プレイリストのキャッシュ時間を1秒程度に直す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。SRT は UDP（17）、RTMPS は TCP（6）。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "10.20.30.40（CGN のあとは 203.0.113.200）。"], ["宛先IPアドレス", 32, "受け口の 192.0.2.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17、TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:5a::40。"], ["宛先IPアドレス", 128, "2001:db8:10::10。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "50100（CGN のあとは 40100）。"], ["宛先ポート", 16, "9000（受け口が決めた SRT の番号の例）。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    srt: {
      title: "SRT のデータパケット", src: [SRT],
      fields: [
        ["F", 1, "0 ならデータパケット、1 なら制御パケット（ACK・NAK・ハンドシェイクなど）。"], ["パケットのシーケンス番号", 31, "パケットごとの通し番号。抜けた番号を NAK で知らせる。"],
        ["PP", 2, "メッセージの中の位置（最初・途中・最後・1つだけ）。"], ["O", 1, "順番どおりに渡す必要があるかの印。"],
        ["KK", 2, "暗号化の印。00 は平文、01 は偶数の鍵、10 は奇数の鍵。"], ["R", 1, "再送したパケットなら 1。"],
        ["メッセージ番号", 26, "同じメッセージに属するパケットに付ける番号。"], ["タイムスタンプ", 32, "送り手が付けた時刻（マイクロ秒）。受け手は遅延量を足した時刻に渡す。"],
        ["宛先ソケット ID", 32, "受け手の SRT のソケットを表す番号。ハンドシェイクで知らせ合う。"], ["データ", 0, "AES で暗号化した映像と音声のデータ。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "スマホが選んだ番号。"], ["宛先ポート", 16, "443（RTMPS）または 1935（RTMP）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
  },
};
