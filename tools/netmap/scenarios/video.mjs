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
    RFC(4271, "BGP-4"), RFC(1034, "DNS の考え方"), RFC(7871, "EDNS Client Subnet"), RFC(3022, "NAPT"), RFC(4861, "IPv6 の近隣探索"),
    EME, CENC, CMAF, APPLE_HLS, FPS, WV, CF("Introduction", "Amazon CloudFront とは何ですか?"),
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
            { id: "tv-stream", l: "ストリーミング", ly: "L7", r: "ファイル全部を落としてから見るのではなく、数秒分ずつ受け取りながら再生する。" },
            {
              id: "tv-master", l: "マスタープレイリスト", t: false, ly: "L7", v: "master.m3u8",
              d: "同じ作品を画質ごとに作った版（バリアント）の一覧。版ごとに必要な帯域・解像度・コーデックと、版ごとのプレイリストの場所を書く。HLS の用語では Multivariant Playlist。",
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
                {
                  id: "tv-extkey", l: "EXT-X-KEY", t: false, ly: "L7", v: "#EXT-X-KEY:METHOD=SAMPLE-AES,URI=\"skd://…\"",
                  d: "メディアプレイリストで、続くセグメントの暗号化の方式（METHOD）と、鍵の取り方（URI・KEYFORMAT）を書くタグ。DRM を使うときは KEYFORMAT で DRM の種類を示す。",
                  s: [RFC(8216, "HLS"), FPS],
                  r: "セグメントは暗号化されているので、再生の前にここに書かれた DRM で鍵をもらう必要がある。",
                  rel: ["tv-cdm", "lic"],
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
              ],
            },
          ],
        },
        {
          id: "tv-tcp", l: "TCP", ly: "L4",
          r: "プレイリストもセグメントも HTTP なので、エッジサーバーと TCP の接続を作ってその上で受け取る。",
          rel: ["edge"],
          c: [
            { id: "tv-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で接続を作る。エッジが近いほど、この往復が早く済む。" },
            { id: "tv-window", l: "ウィンドウ制御", ly: "L4", r: "ACK を待たずにまとめて受け取れるので、大きなセグメントも速く届く。" },
            { id: "tv-cc", l: "輻輳制御", ly: "L4", r: "夜など回線が混むと送る量が減り、スループットが落ちる。プレーヤーはそれを見て画質を下げる。", rel: ["tv-abr"] },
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
            { id: "tv-h2", l: "HTTP/2", ly: "L7", r: "1本の接続でプレイリストとセグメントの要求を並べて送れる。6秒ごとの要求のたびに接続を作り直さない。" },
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
            { id: "tv-frame", l: "Ethernet II フレーム", ly: "L2", r: "ルーターから先の有線の区間はこの形。無線の区間は IEEE 802.11 のフレームで運び、ルーターで付け替える。", c: [{ id: "hdr-eth", hdr: "eth" }] },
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
        {
          id: "edge-cache", l: "キャッシュ", ly: "L7",
          r: "オリジンから取ったセグメントの写しを置いておく。同じ作品を見る人が多いほど、オリジンまで行かずに済む。",
          c: [
            { id: "edge-hit", l: "キャッシュヒット", t: false, ly: "L7", v: "Age: 120", d: "要求されたファイルの写しがキャッシュにあり、そのまま返せること。写しがなく元へ取りに行くことはキャッシュミスという。", s: [RFC(9111, "HTTP キャッシュ")], r: "人気の作品はヒットし、大阪からすぐ返る。Age ヘッダーは写しを持ってからの秒数。" },
            { id: "edge-miss", l: "キャッシュミス", t: false, ly: "L7", d: "要求されたファイルの写しがキャッシュになく、オリジンへ取りに行くこと。取ったものはキャッシュに置き、次の要求からはヒットになる。", s: [RFC(9111, "HTTP キャッシュ")], r: "初めて見られた作品や画質の版では、東京のオリジンまで取りに行く。", rel: ["origin"] },
            { id: "edge-ratio", l: "キャッシュヒット率", t: false, ly: "L7", v: "例：95%", d: "要求のうち、キャッシュから返せた割合。高いほどオリジンの負荷と利用者の待ち時間が減る。", s: [CF("cache-hit-ratio", "キャッシュヒット率の向上")], r: "動画は同じセグメントを大勢が取るので高くなりやすい。" },
            { id: "edge-cc", l: "Cache-Control", t: false, ly: "L7", v: "Cache-Control: max-age=31536000", d: "応答をどれだけの間キャッシュしてよいかなどを指示する HTTP のヘッダー。max-age は秒数。", s: [RFC(9111, "HTTP キャッシュ")], r: "セグメントは中身が変わらないので長く、ライブのプレイリストは数秒だけキャッシュさせる。", rel: ["org-segment"] },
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
        { id: "org-ladder", l: "ビットレートラダー", t: false, ly: "L7", v: "例：480p 0.8 Mbps・720p 3 Mbps・1080p 6 Mbps", d: "同じ作品を、解像度とビットレートを段々に変えていくつもの版にエンコードしたときの組み合わせの表。", s: [APPLE_HLS], r: "マスタープレイリストに並ぶバリアントの元。", rel: ["tv-bitrate"] },
        {
          id: "org-segment", l: "セグメント", t: false, ly: "L7", v: "seg_00001.m4s（6秒・約4.5MB）",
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
            { id: "lic-pk", l: "公開鍵暗号方式", ly: "L7", r: "コンテンツ鍵を CDM の公開鍵で包むので、途中で見られても CDM 以外は開けない。" },
            { id: "lic-sig", l: "デジタル署名", ly: "L7", r: "ライセンスに署名し、CDM は書き換えられていないか、本物のサーバーからかを確かめる。" },
            { id: "lic-protect", l: "コンテンツ保護技術", ly: "L7", v: "例：HDCP がない出力先には 4K を出さない", r: "画質ごとに、出力先の機器の条件を付けて渡す。" },
          ],
        },
        { id: "lic-hsm", l: "HSM", ly: "L7", r: "コンテンツ鍵を作り、外に出さずに保管する装置。ライセンスサーバーの心臓部を守る。" },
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
    { ip: 4, t: "DHCP で 192.168.1.20 などの設定をもらう。デフォルトゲートウェイと DNS の問い合わせ先はホームルーター。", path: ["rt", "tv"], on: ["tv-ipconf", "tv-private", "tv-gw"] },
    { ip: 6, t: "ルーターの RA でプレフィックスをもらい、2001:db8:1::20 を自分で作る。", path: ["rt", "tv"], on: ["tv-ipconf", "tv-gua", "tv-gw"] },
    { t: "動画アプリで作品を選び、再生を押す。アプリはアクセストークンを付けて東京の視聴 API に再生の情報を求める。", path: ["tv", "rt", "isprt", "ix", "api"], on: ["tv-tls", "api-token", "api-jwt"] },
    { t: "視聴 API が契約を確かめ、マスタープレイリストの署名付き URL（https://video.example.jp/…）を返す。", path: ["api", "ix", "isprt", "rt", "tv"], on: ["api-entitle", "api-url"] },
    { t: "video.example.jp の IP アドレスを調べる。スタブリゾルバーがルーター経由でプロバイダのリゾルバーに頼む。", path: ["tv", "rt", "isprt", "resolver"], on: ["tv-stub", "tv-udphdr", "rt-dnsfwd"] },
    { t: "リゾルバーが example.jp の権威 DNS に聞くと、CDN の名前への CNAME が返る。", path: ["resolver", "isprt", "ix", "auth", "ix", "isprt", "resolver"], on: ["auth-cname", "tv-cname"] },
    { t: "続けて CDN の DNS に聞く。ECS で利用者のサブネット 203.0.113.0/24 を付けるので、那覇からの問い合わせだと分かる。", path: ["resolver", "isprt", "ix", "gslb"], on: ["res-ecs", "isp-global", "gslb-geo"] },
    { ip: 4, t: "CDN の DNS が、近くて動いている大阪のエッジ 198.51.100.10 を TTL 20秒で答える。", path: ["gslb", "ix", "isprt", "resolver", "isprt", "rt", "tv"], on: ["gslb-a", "gslb-health", "gslb-ttl", "res-cache", "tv-a"] },
    { ip: 6, t: "CDN の DNS が、近くて動いている大阪のエッジ 2001:db8:cd::10 を TTL 20秒で答える。", path: ["gslb", "ix", "isprt", "resolver", "isprt", "rt", "tv"], on: ["gslb-aaaa", "gslb-health", "gslb-ttl", "res-cache", "tv-aaaa"] },
    { ip: 4, t: "大阪のエッジへ TCP の SYN。ルーターの NAPT で送信元が 203.0.113.5 になり、海底ケーブルと基幹回線で大阪へ。", path: ["tv", "rt", "isprt", "edge"], on: ["tv-3way", "tv-tcphdr", "tv-ip4hdr", "rt-napt", "isp-peer", "isp-bgp"] },
    { ip: 6, t: "大阪のエッジへ TCP の SYN。IPv6 は IPoE でそのまま出て、海底ケーブルと基幹回線で大阪へ。", path: ["tv", "rt", "isprt", "edge"], on: ["tv-3way", "tv-tcphdr", "tv-ip6hdr", "rt-ipoe", "isp-peer", "isp-bgp"] },
    { t: "TLS を結ぶ。SNI の video.example.jp を見て、エッジが動画配信サービスの証明書を出す。TLS はエッジで終わる。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-sni", "edge-tls", "edge-cert", "tv-h2"] },
    { t: "マスタープレイリストを GET する。エッジは URL の署名と期限を確かめてから、キャッシュにある写しを返す。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["edge-token", "edge-rproxy", "edge-hit", "tv-master"] },
    { t: "プレーヤーがバリアントの一覧を読み、テレビが解けるコーデックで、まずは速く始められる 3 Mbps の版を選ぶ。", path: ["tv"], on: ["tv-streaminf", "tv-bitrate", "tv-codec", "tv-h264"] },
    { t: "選んだ版のメディアプレイリストを取る。6秒ずつのセグメントの並びと、DRM で鍵をもらう指示（EXT-X-KEY）が書いてある。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-media", "tv-extinf", "tv-extkey"] },
    { t: "CDM が鍵 ID を入れたライセンス要求を作る。アプリがアクセストークンを付けて、東京のライセンスサーバーへ送る。", path: ["tv", "rt", "isprt", "ix", "lic"], on: ["tv-cdm", "tv-eme", "tv-licreq", "org-kid"] },
    { t: "ライセンスサーバーが視聴権と CDM を確かめ、コンテンツ鍵を CDM の公開鍵で包み、署名と再生の条件を付けて返す。", path: ["lic", "ix", "isprt", "rt", "tv"], on: ["lic-check", "lic-drm", "lic-multi", "lic-pk", "lic-sig", "lic-protect"] },
    { t: "CDM が TEE の中で鍵を取り出す。鍵はアプリにも OS にも見えない。", path: ["tv"], on: ["tv-cdm", "tv-tee"] },
    { t: "最初のセグメント seg_00001.m4s を GET する。この版はまだ誰も見ておらず、大阪のエッジにない（キャッシュミス）。", path: ["tv", "rt", "isprt", "edge"], on: ["tv-player", "edge-cache", "edge-miss"] },
    { t: "エッジが東京のオリジンへ取りに行く（大阪→東京の基幹回線）。", path: ["edge", "origin"], on: ["edge-rproxy", "origin"] },
    { t: "オリジンが CMAF のセグメントを返す。中身は共通暗号化（cbcs）で暗号化済み。中身が変わらないので Cache-Control は長い。", path: ["origin", "edge"], on: ["org-segment", "org-cmaf", "org-cenc", "org-mode", "edge-cc"] },
    { t: "エッジは写しを置いてからテレビへ返す。次に那覇や西日本で同じ版を見る人には、大阪からすぐ返せる。", path: ["edge", "isprt", "rt", "tv"], on: ["edge-cache", "edge-ratio", "edge-hit"] },
    { t: "CDM が AES の鍵でセグメントを復号し、H.264 を解いて表示する。数セグメント分をためてから再生を始める。", path: ["tv"], on: ["tv-cdm", "org-aes", "tv-codec", "tv-buffer", "tv-svideo", "tv-stream"] },
    { t: "6秒ごとに次のセグメントを同じ HTTP/2 の接続で取る。速く届いたので、プレーヤーは次から 6 Mbps の 1080p の版に上げる。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-abr", "tv-throughput", "tv-h2", "tv-window", "edge-hit"] },
    { t: "夜になり回線が混むと、TCP の輻輳制御で受け取る速さが落ちる。ためた分が減る前に 0.8〜3 Mbps の版へ下げ、止まらずに見続けられる。", path: ["tv", "rt", "isprt", "edge", "isprt", "rt", "tv"], on: ["tv-cc", "tv-abr", "tv-throughput", "tv-buffer", "org-ladder"] },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。家の中ではルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。ここではテレビの 00:00:5E:00:53:14。"],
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
