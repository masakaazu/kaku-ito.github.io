/*
  シナリオ20：那覇のスマホで撮った写真を、東京のクラウドストレージにアップロードして共有する

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/storage.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 の example.jp）と、私設の 192.168.0.0/16 を使う。
  クラウドストレージは特定の事業者ではなく、よくある形（API ゲートウェイ・OAuth 2.0・
  オブジェクトストレージ・署名付き URL・別の地域への複製）で描く。
  API は api.example.jp、共有リンクは share.example.jp、大阪の複製の読み出し口は osaka.example.jp とする。
  那覇〜東京の RTT 30 ms、写真 24 MB、パート 8 MB などの数は説明のための仮の値。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const RESUMABLE = { label: "IETF「Resumable Uploads for HTTP」（draft-ietf-httpbis-resumable-upload）", href: "https://datatracker.ietf.org/doc/draft-ietf-httpbis-resumable-upload/" };
const TUS = { label: "tus「Resumable Upload Protocol 1.0」（Concatenation 拡張）", href: "https://tus.io/protocols/resumable-upload" };
const NIST57 = { label: "NIST SP 800-57 Part 1 Rev. 5「Recommendation for Key Management: Part 1 – General」", href: "https://csrc.nist.gov/pubs/sp/800/57/pt1/r5/final" };
const G114 = { label: "ITU-T G.114「One-way transmission time」（光ファイバーの伝搬遅延 約 5 µs/km）", href: "https://www.itu.int/rec/T-REC-G.114" };
const CABLE = { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" };
const IXJ = { label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" };

export default {
  id: "storage",
  order: 20,
  title: "写真をクラウドストレージにアップロードして共有する",
  lead: "那覇の自宅でスマホの写真を東京のクラウドストレージへアップロードし（OAuth 2.0 のアクセストークン、署名付き URL、分割して並べて送るマルチパート）、暗号化して大阪へも複製され、大阪の相手が共有リンクから見られるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "front", label: "クラウドストレージの入口", place: "tokyo", line: 0 },
    { id: "store", label: "クラウドストレージの内部", place: "tokyo", line: 1 },
    { id: "dr", label: "大阪のデータセンター（複製先）", place: "osaka", line: 0 },
    { id: "peer", label: "相手の自宅", place: "osaka", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、IX とクラウドストレージは東京・大手町あたり、
     複製先のデータセンターと共有の相手は大阪）。lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とクラウドストレージ", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪", sub: "複製先のデータセンターと共有の相手（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。沖縄〜東京は海底ケーブルと基幹回線、東京〜大阪は基幹回線の東側を通る
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "tokyo", to: "osaka", pts: [[139.6, 35.62], [137.0, 35.1], [135.6, 34.72]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(6749, "OAuth 2.0"), RFC(6750, "Bearer トークンの使い方"), RFC(7519, "JWT"), RFC(7517, "JWK"), RFC(9700, "OAuth 2.0 のセキュリティの現行のやり方"),
    RFC(9113, "HTTP/2"), RFC(7541, "HPACK"), RFC(7301, "ALPN"), RFC(9110, "HTTP の意味"), RFC(9530, "Digest Fields"),
    RESUMABLE, TUS, RFC(9246, "URI Signing"), RFC(2104, "HMAC"), NIST57,
    RFC(9293, "TCP"), RFC(7323, "TCP の性能向上の拡張（ウィンドウスケール）"), RFC(5681, "TCP の輻輳制御"), RFC(2018, "SACK"), RFC(9438, "CUBIC"),
    RFC(8446, "TLS 1.3"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"), RFC(4271, "BGP-4"), G114,
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "phone", l: "スマホ", full: "スマホ（写真アプリ）", zone: "home", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      v4: "192.168.1.10", v6: "2001:db8:1::10",
      r: "このシナリオの出発点。撮った写真を、クラウドストレージのアプリで東京へ送り、共有リンクを作る。",
      c: [
        {
          id: "ph-wifi", l: "Wi-Fi 6", ly: "L2",
          r: "自宅の無線 LAN にスマホをつなぐ。大きな写真を送るので、無線の区間の速さもアップロードの時間に効く。",
          rel: ["wrt-ap"],
          c: [
            { id: "ph-ssid", l: "SSID", ly: "L2", v: "home-example", r: "つなぐ無線 LAN の名前を選ぶ。" },
            { id: "ph-wpa3", l: "WPA3", ly: "L2", r: "無線の区間を暗号化する。", c: [{ id: "ph-sae", l: "SAE", ly: "L2", r: "パスワードそのものを流さずに鍵を決めるので、盗聴した記録から総当たりでパスワードを当てにくい。" }] },
          ],
        },
        {
          id: "ph-dhcp", l: "DHCP", t: "DHCP クライアント", ly: "L7", ip: 4, v: "192.168.1.10／GW 192.168.1.1",
          r: "ホームルーターから IP アドレス・デフォルトゲートウェイ・DNS サーバーをもらう。",
          rel: ["wrt-dhcpd"],
          c: [{ id: "ph-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.1.10", r: "家の中だけのアドレス。外へ出るときはルーターが NAPT で置き換える。", rel: ["wrt-napt"] }],
        },
        {
          id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6,
          r: "ルーターの RA のプレフィックス 2001:db8:1::/64 から、自分のアドレスを作る。",
          rel: ["wrt-ra"],
          c: [{ id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::10", r: "スマホ自身がインターネットで通じるアドレスを持つので、NAPT はいらない。" }],
        },
        {
          id: "ph-dns", l: "DNS", ly: "L7",
          r: "API の api.example.jp の IP アドレスを調べる。",
          c: [
            { id: "ph-arec", l: "Aレコード", ly: "L7", ip: 4, v: "api.example.jp → 198.51.100.20", r: "東京の API ゲートウェイの IPv4 アドレス。" },
            { id: "ph-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "api.example.jp → 2001:db8:100::20", r: "東京の API ゲートウェイの IPv6 アドレス。" },
            { id: "ph-dnscache", l: "DNS キャッシュ", ly: "L7", v: "TTL 300秒", r: "一度引いた答えは TTL の間覚え、パートを送るたびに引き直さない。" },
          ],
        },
        {
          id: "ph-app", l: "写真アプリ", full: "クラウドストレージのアプリ", t: false, ly: "L7",
          d: "スマホの中で、写真を選んでクラウドストレージの API を呼ぶプログラム。ハッシュ値の計算・分割・再送などを受け持つ API のクライアント。",
          s: [RFC(9110, "HTTP の意味")],
          r: "写真 24 MB を 8 MB ずつ3つに分け、ハッシュ値を付けて並べて送る。途中で切れても続きから送り直す。",
          c: [
            {
              id: "ph-hash", l: "SHA-256", ly: "L7", v: "写真全体とパートごとに計算",
              r: "送る前に写真全体のハッシュ値を計算し、同じ写真がもうあるか（重複排除）を聞くのに使う。パートごとの値は届いた中身の確認に使う。",
              rel: ["meta-dedup", "obj-check"],
              c: [
                {
                  id: "ph-digest", l: "Content-Digest", t: false, ly: "L7", v: "Content-Digest: sha-256=:RK/0qy…=:",
                  d: "HTTP のメッセージの中身のハッシュ値を入れるヘッダー。受け手は同じ計算をして、中身が途中で壊れていないかを確かめる。",
                  s: [RFC(9530, "Digest Fields")],
                  r: "パートを送るたびに付ける。TCP のチェックサムより強く、パートの1ビットの違いも見つかる。",
                  c: [{ id: "ph-base64", l: "Base64", ly: "L7", r: "256ビットのハッシュ値を、ヘッダーに書ける文字（44文字）に直す。" }],
                },
                { id: "ph-collision", l: "衝突発見困難性", ly: "L7", r: "違う写真が同じハッシュ値になる組は事実上見つからない。だからハッシュ値が同じなら同じ中身と見なして重複排除できる。" },
              ],
            },
            {
              id: "ph-multipart", l: "マルチパートアップロード", t: false, ly: "L7", v: "24 MB ＝ 8 MB × 3パート",
              d: "大きなファイルを決まった大きさのパートに分け、別々に（並べて）送ってから、サーバーで1つにつなげて完成させる送り方。失敗したパートだけ送り直せる。",
              s: [TUS],
              r: "パートごとに別の署名付き URL へ送り、全部届いたら「完了」を知らせる。",
              rel: ["meta-upload", "gw-presign"],
              c: [
                { id: "ph-idem", l: "べき等", ly: "L7", r: "同じパートを同じ URL へ PUT し直しても結果は1回と同じ。だから答えが返らないときは安心して再送できる。", c: [{ id: "ph-put", l: "PUT", ly: "L7", v: "PUT /…/part/2", r: "パートの中身をまるごと置く。POST と違い、何度送っても1つになる。" }] },
                { id: "ph-partsize", l: "パートの大きさ", t: false, ly: "L7", v: "8 MB", d: "マルチパートアップロードで1つのパートに入れるデータの量。小さいほど失敗したときの送り直しが少ないが、要求の数と手間が増える。", s: [TUS], r: "Wi-Fi が切れても失うのは最大 8 MB ぶん。小さすぎると要求の数が増える。" },
              ],
            },
            {
              id: "ph-resume", l: "再開可能なアップロード", t: false, ly: "L7",
              d: "通信が切れたら、サーバーがどこまで受け取ったかを問い合わせ、そこから先だけを送り直すアップロードの方法。HTTP の標準として IETF で検討されている。",
              s: [RESUMABLE, TUS],
              r: "Wi-Fi が途切れても、最初から送り直さずに済む。",
              c: [
                {
                  id: "ph-offset", l: "Upload-Offset", t: false, ly: "L7", v: "HEAD → Upload-Offset: 5242880",
                  d: "再開できるアップロードで、サーバーがすでに受け取ったバイト数を表すヘッダー。HEAD で問い合わせ、続きはその位置から送る。",
                  s: [RESUMABLE, TUS],
                  r: "3つ目のパートが 5 MB で切れたなら、残りの 3 MB だけを送る。",
                  c: [{ id: "ph-patch", l: "PATCH", ly: "L7", v: "PATCH（Upload-Offset: 5242880）", r: "続きのデータを、受け取り済みの位置の後ろに足す。位置が合わなければサーバーは 409 で断る。" }],
                },
              ],
            },
          ],
        },
        {
          id: "ph-oauth", l: "OAuth 2.0", ly: "L7",
          r: "アプリは利用者のパスワードを持たず、認可サーバーからもらったトークンで API を使う。",
          rel: ["authz"],
          c: [
            {
              id: "ph-at", l: "アクセストークン", ly: "L7", v: "有効期限 1時間",
              r: "API を呼ぶたびに付ける。期限が短いので、盗まれても使える時間は限られる。",
              rel: ["gw-verify"],
              c: [
                {
                  id: "ph-bearer", l: "Bearer トークン", t: false, ly: "L7", v: "Authorization: Bearer eyJhbGciOi…",
                  d: "持っている人なら誰でも使えるトークン。HTTP の Authorization ヘッダーに入れて送る。盗まれないよう必ず TLS の中で送る。",
                  s: [RFC(6750, "Bearer トークンの使い方")],
                  r: "写真の API への要求ごとに、このヘッダーでアクセストークンを見せる。",
                },
                { id: "ph-scope", l: "スコープ", tc: ["sc"], ly: "L7", v: "files.write share.create", r: "このトークンでできることを、ファイルの書き込みと共有リンクの作成に絞る。" },
              ],
            },
            { id: "ph-rt", l: "リフレッシュトークン", ly: "L7", r: "アクセストークンが切れたら、ログインし直さずに認可サーバーで新しいものに替える。", rel: ["az-rotate"] },
          ],
        },
        {
          id: "ph-tcp", l: "TCP", ly: "L4", v: "50000 → 443",
          r: "API ゲートウェイの 443 番と接続を作り、写真のデータを確実に順番どおりに届ける。",
          rel: ["gw-tls"],
          c: [
            { id: "ph-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK。那覇と東京の往復なので、これだけで 1 RTT（約 30 ms）かかる。", rel: ["isp-delay"] },
            {
              id: "ph-window", l: "ウィンドウ制御", ly: "L4",
              r: "ACK を待たずに、受け手が知らせたウィンドウサイズまで続けて送る。遠い相手ほど、大きなウィンドウがないと回線が空く。",
              c: [
                {
                  id: "ph-bdp", l: "帯域遅延積", ly: "L4", v: "200 Mbit/s × 30 ms ＝ 約 750 KB",
                  r: "回線を使い切るには、これだけのデータを ACK 待ちのまま出しておく必要がある。ウィンドウが 64 KB なら 約 17 Mbit/s しか出ない。",
                  c: [{ id: "ph-rtt", l: "RTT", ly: "L4", v: "那覇〜東京 約 30 ms（例）", r: "海底ケーブルと基幹回線の距離で決まる往復の時間。帯域を増やしても縮まらない。", rel: ["isp-delay"] }],
                },
                { id: "ph-winsize", l: "ウィンドウサイズ", ly: "L4", v: "ここでは 1 MB", r: "受け手（API ゲートウェイ）が「まだこれだけ受け取れる」と ACK のたびに知らせる量。" },
                { id: "ph-wscale", l: "ウィンドウスケール", ly: "L4", v: "シフト数 7（×128）", r: "16 ビットのウィンドウ欄（最大 65,535 バイト）では足りないので、SYN で倍率を決めて 750 KB 以上を表せるようにする。" },
              ],
            },
            {
              id: "ph-cc", l: "輻輳制御", ly: "L4",
              r: "途中の混み具合に合わせて送る量（輻輳ウィンドウ）を変える。実際に送れる量は、受け手のウィンドウとの小さいほう。",
              c: [
                { id: "ph-slowstart", l: "スロースタート", ly: "L4", r: "接続の直後は少しずつ送り、ACK が返るたびに増やす。RTT が長いと、速さが上がるまで時間がかかる。", c: [{ id: "ph-cwnd", l: "cwnd", full: "cwnd（輻輳ウィンドウ）", ly: "L4", v: "約 14 KB から倍々に", r: "1 RTT ごとにほぼ倍になるので、750 KB に届くまで6往復ほど（約 180 ms）かかる。" }] },
                { id: "ph-cubic", l: "CUBIC", ly: "L4", r: "パケットが失われると送る量を 0.7 倍に下げ、また時間とともに増やす。", c: [{ id: "ph-bbr", l: "BBR", ly: "L4", r: "損失ではなく速さと最小 RTT を測って送る速さを決める方式。損失の多い長い道で CUBIC より速いことがある。" }] },
              ],
            },
            { id: "ph-sack", l: "SACK", ly: "L4", r: "どこが抜けたかを細かく知らせるので、失われたセグメントだけを再送できる。", c: [{ id: "ph-retrans", l: "再送制御", ly: "L4", r: "ACK が来ないセグメントを送り直す。SACK がないと、抜けた所から後ろを全部送り直すことになる。" }] },
            { id: "ph-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・ウィンドウなどの欄。", s: [RFC(9293, "TCP")], r: "ウィンドウの欄に、受け取れる量（ウィンドウスケールをかける前の値）が入る。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
          ],
        },
        {
          id: "ph-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
          r: "1往復で鍵を決め、トークンも写真もすべて暗号化して送る。",
          rel: ["gw-tls"],
          c: [
            {
              id: "ph-alpn", l: "ALPN", t: false, ly: "TLS", v: "h2",
              d: "Application-Layer Protocol Negotiation。TLS のハンドシェイクの中で、その上で使うアプリケーションのプロトコル（HTTP/2 なら h2）を決める拡張。",
              s: [RFC(7301, "ALPN")],
              r: "ClientHello で h2 を申し出て、HTTP/2 を使うことを決める。余分な往復がいらない。",
              c: [{ id: "ph-sni", l: "SNI", t: false, ly: "TLS", v: "api.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "同じ入口で api と share の名前を受けるので、名前で証明書を選ばせる。" }],
            },
            { id: "ph-cert", l: "サーバ証明書", ly: "TLS", v: "SAN：api.example.jp", r: "相手が本物の api.example.jp かを、認証局の署名をたどって確かめる。", c: [{ id: "ph-rootcert", l: "ルート証明書", ly: "TLS", r: "スマホの OS に最初から入っている信頼の起点。ここまで署名をたどれれば本物と判断する。" }] },
            { id: "ph-aead", l: "AEAD", ly: "TLS", v: "AES-128-GCM", r: "暗号化と改ざんの検出を一度に行う。通る途中の写真を守るのはここ（保存時の暗号化は別）。", rel: ["obj-sse"] },
            { id: "ph-record", l: "TLSレコード", t: false, ly: "TLS", d: "TLS が運ぶデータの単位。5バイトのヘッダー（種類・版・長さ）の後ろに、暗号化した中身が続く。", s: [RFC(8446, "TLS 1.3")], r: "HTTP/2 のフレームは、この中に暗号化して入る。", c: [{ id: "hdr-tls", hdr: "tls" }] },
          ],
        },
        {
          id: "ph-h2", l: "HTTP/2", ly: "L7",
          r: "1本の TCP 接続の中で、3つのパートの PUT を同時に並べて送る（多重化）。接続を3本作るより、ハンドシェイクとスロースタートが1回で済む。",
          c: [
            {
              id: "ph-stream", l: "ストリーム", t: false, ly: "L7", v: "ストリーム 1・3・5",
              d: "HTTP/2 の1本の接続の中の、独立した要求と応答の流れ。データはフレームに分け、ストリーム ID を付けて混ぜて送る。",
              s: [RFC(9113, "HTTP/2")],
              r: "パートごとに別のストリームで送る。クライアントが始めるストリームの ID は奇数。",
              c: [{ id: "ph-frame", l: "HTTP/2 のフレーム", t: false, ly: "L7", d: "HTTP/2 で送る最小の単位。9バイトのヘッダー（長さ・種類・フラグ・ストリーム ID）の後ろに中身が続く。HEADERS・DATA・WINDOW_UPDATE などの種類がある。", s: [RFC(9113, "HTTP/2")], r: "パートの中身は DATA フレームに分けて運ぶ。", c: [{ id: "hdr-h2", hdr: "h2" }] }],
            },
            { id: "ph-h2flow", l: "フロー制御", ly: "L7", v: "初期ウィンドウ 65,535 バイト", r: "HTTP/2 にも TCP とは別のウィンドウがあり、ストリームごとと接続全体の2段で管理する。ここが小さいままだと、TCP が速くても詰まる。", c: [{ id: "ph-winupdate", l: "WINDOW_UPDATE", t: false, ly: "L7", v: "増分 16 MB", d: "HTTP/2 で、受け手が「さらにこれだけ受け取れる」とフロー制御のウィンドウを広げるフレーム。", s: [RFC(9113, "HTTP/2")], r: "API ゲートウェイが大きく広げておけば、パートの DATA フレームが止まらずに流れる。" }] },
            { id: "ph-hol", l: "ヘッドオブラインブロッキング", ly: "L4", r: "HTTP/2 は TCP の上なので、1つのセグメントが失われると、届いているほかのパートのデータも待たされる。", c: [{ id: "ph-quic", l: "QUIC", ly: "L4", r: "HTTP/3 が使う UDP の上の方式。ストリームごとに順番を管理するので、1つの損失がほかのパートを止めない。" }] },
            { id: "ph-hpack", l: "HPACK", t: false, ly: "L7", d: "HTTP/2 のヘッダーを圧縮する方式。よく使うヘッダーや、前に送ったヘッダーを表の番号で表して短くする。", s: [RFC(7541, "HPACK")], r: "長い Authorization ヘッダーも、2回目からは番号だけで済む。", c: [{ id: "ph-pseudo", l: "擬似ヘッダー", t: false, ly: "L7", v: ":method PUT／:path /…/part/2", d: "HTTP/2 で、要求の1行目にあたるメソッド・パス・スキーム・ホストを「:」で始まるヘッダーとして送るもの。", s: [RFC(9113, "HTTP/2")], r: "HTTP/1.1 の「PUT /… HTTP/1.1」の行の代わりに、これらを HEADERS フレームに入れる。" }] },
          ],
        },
        {
          id: "ph-encap", l: "カプセル化", ly: "L3",
          r: "HTTP/2 → TLS → TCP → IP の順に包んで、Wi-Fi で送り出す。",
          c: [
            { id: "ph-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.10、宛先 198.51.100.20。ルーターで送信元が 203.0.113.5 に変わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "ph-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::10、宛先 2001:db8:100::20 のまま届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "ph-mss", l: "MSS", ly: "L4", v: "1460バイト（IPv6 は 1440）", r: "8 MB のパートは、約 5,700 個の TCP セグメントに分かれて運ばれる。", c: [{ id: "ph-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "MSS は MTU から IP と TCP のヘッダーを引いた値。途中の MTU が小さいと分割や破棄が起きる。" }] },
          ],
        },
      ],
    },
    {
      id: "wrt", l: "ホームルーター", full: "ホームルーター（無線 LAN 内蔵）", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。無線 LAN のアクセスポイント・DHCP サーバー・NAPT などを1台にまとめたもの。",
      s: [RFC(3022, "NAPT")],
      r: "スマホの Wi-Fi を受け、外へ出る通信をプロバイダへ送る出口。",
      c: [
        { id: "wrt-ap", l: "アクセスポイント", ly: "L2", r: "スマホの無線の電波を受け、有線のネットワークへつなぐ。", rel: ["ph-wifi"] },
        { id: "wrt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.1.2〜100", r: "スマホにアドレスなどの設定を配る。", rel: ["ph-dhcp"] },
        { id: "wrt-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", r: "LAN のプレフィックスと、自分がデフォルトゲートウェイであることを知らせる。", rel: ["ph-slaac"] },
        { id: "wrt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 ⇔ 203.0.113.5:61001", r: "送信元を家のグローバル IP アドレスに書き換え、対応を覚えて返事を戻す。", rel: ["ph-private"], c: [{ id: "wrt-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダから1つもらう家のアドレス。クラウドストレージから見た送信元はこれ。" }] },
      ],
    },

    /* ---------------- プロバイダ・インターネット ---------------- */
    {
      id: "isprt", l: "ISPルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "プロバイダが利用者の回線を収容し、インターネットへ中継するルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "自宅の回線を受け、海底ケーブルと基幹回線を通って東京の IX へ運ぶ。",
      c: [
        { id: "isp-rtable", l: "ルーティングテーブル", ly: "L3", r: "宛先 198.51.100.0/24（クラウドストレージ）への次の行き先を引き、本土へ送る。" },
        { id: "isp-cable", l: "海底ケーブル", t: false, ly: "L2", v: "八重瀬町〜宮崎", d: "海の底に敷いた光ファイバーの通信回線。沖縄と九州の間は複数のルートで結ばれている。", s: [CABLE], r: "那覇から本土へは、このケーブルを光の信号で通る。" },
        {
          id: "isp-delay", l: "伝搬遅延", t: false, ly: "L2", v: "光ファイバーで 約 5 µs/km",
          d: "信号が回線の中を伝わるのにかかる時間。光ファイバーの中の光は 1 km あたり約 5 マイクロ秒かかり、距離に比例して増える。",
          s: [G114],
          r: "那覇から東京までの回線は 2,000 km を超えるので、片道だけで 10 ms 以上かかる。RTT の大部分はこれ。",
          rel: ["ph-rtt"],
        },
        { id: "isp-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを通るたびに1減らし、ループするパケットを捨てる（IPv6 ではホップリミット）。" },
      ],
    },
    {
      id: "core", l: "BGPルーター", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "AS どうしをつなぎ、BGP で交換した経路に従ってパケットを中継するルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "IX でプロバイダとクラウドストレージのネットワークをつなぐ。",
      c: [
        { id: "core-bgp", l: "BGP", ly: "L3", r: "クラウドストレージの AS が広告した 198.51.100.0/24 への経路を選ぶ。", c: [{ id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダとクラウドストレージはそれぞれ別の AS。大阪のデータセンターへの複製も、事業者の中の回線か BGP の経路で運ぶ。" }] },
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [IXJ], r: "東京の IX でプロバイダとクラウドストレージがつながる。" },
      ],
    },

    /* ---------------- クラウドストレージの入口 ---------------- */
    {
      id: "gw", l: "APIゲートウェイ", full: "API ゲートウェイ", zone: "front", col: 0, row: 1, icon: "arrows-split-2", t: false,
      v4: "198.51.100.20", v6: "2001:db8:100::20",
      d: "API への要求を1か所で受ける入口。TLS の終端・トークンの確認・回数の制限・振り分けなどをまとめて行い、裏の各サービスへ渡す。",
      s: [RFC(9110, "HTTP の意味"), RFC(6750, "Bearer トークンの使い方")],
      r: "スマホからの API の要求も、パートの PUT も、共有リンクの要求もここで受ける。",
      c: [
        {
          id: "gw-tls", l: "TLS の終端", t: false, ly: "TLS",
          d: "クライアントとの TLS を、サーバーより手前の機器で終わらせて復号すること。後ろの機器は復号された中身を扱える。",
          s: [RFC(8446, "TLS 1.3")],
          r: "api.example.jp の証明書を持ち、ここで TLS を解いて HTTP/2 の要求を読む。",
          c: [
            { id: "gw-lb", l: "ロードバランサ", ly: "L7", r: "要求を何台ものサーバーに振り分ける。パートの PUT はストレージの受け口へ、API の呼び出しは各サービスへ。" },
            { id: "gw-cert", l: "サーバ証明書", full: "サーバ証明書（入口に置く）", ly: "TLS", v: "SAN：api.example.jp・share.example.jp", r: "API と共有リンクの両方の名前を入れた証明書。秘密鍵はこの入口だけに置く。" },
          ],
        },
        {
          id: "gw-rest", l: "REST", ly: "L7", v: "POST /v1/uploads",
          r: "アップロードの開始・完了・共有の作成を、URL とメソッドで表した API で受ける。",
          c: [
            { id: "gw-json", l: "JSON", ly: "L7", v: "{\"name\":\"IMG_0420.dng\",\"size\":25165824,\"sha256\":\"…\"}", r: "ファイル名・大きさ・ハッシュ値を JSON で受け取る。" },
            { id: "gw-status", l: "ステータスコード", ly: "L7", v: "201 Created／401／429", r: "作れたら 201、トークンが切れていれば 401、送りすぎなら 429 を返す。" },
          ],
        },
        {
          id: "gw-verify", l: "トークンの検証", t: false, ly: "L7",
          d: "API の入口で、アクセストークンの署名・有効期限・発行者・宛先・スコープを確かめ、許された操作だけを通すこと。",
          s: [RFC(7519, "JWT"), RFC(6750, "Bearer トークンの使い方")],
          r: "毎回、認可サーバーに聞きに行かず、公開鍵で署名を確かめるだけで判断する。",
          rel: ["ph-at", "az-jwks"],
          c: [
            { id: "gw-jwt", l: "JWT", ly: "L7", v: "iss・aud・exp・scope", r: "アクセストークンの形。中の exp で期限、scope で files.write があるかを見る。", c: [
              { id: "gw-sig", l: "デジタル署名", ly: "L7", v: "RS256", r: "認可サーバーの秘密鍵の署名を、配られた公開鍵で確かめる。書き換えたトークンは通らない。" },
              { id: "gw-kid", l: "kid", full: "kid（鍵の ID）", t: false, ly: "L7", v: "\"kid\": \"2026-12\"", d: "JWT のヘッダーに入れる、署名に使った鍵の名前。受け手は JWK Set の中から同じ kid の公開鍵を選んで確かめる。", s: [RFC(7517, "JWK"), RFC(7519, "JWT")], r: "鍵を入れ替えている間も、どの公開鍵で確かめればよいかが分かる。" },
            ] },
          ],
        },
        {
          id: "gw-rate", l: "レート制限", ly: "L7", v: "1利用者 毎秒 50 要求まで",
          r: "おかしなアプリや攻撃で要求が殺到しても、ほかの利用者に影響しないよう、上限を超えた分は 429 で断る。",
          c: [{ id: "gw-bucket", l: "トークンバケツ", ly: "L7", r: "一定の速さで券がたまり、要求ごとに1枚使う。たまった分だけ一時的な連打も許せる。", c: [{ id: "gw-429", l: "429 Too Many Requests", t: false, ly: "L7", v: "Retry-After: 2", d: "要求が多すぎるので受け付けない、という HTTP のステータスコード。Retry-After で、いつ送り直せばよいかを知らせられる。", s: [RFC(6585, "追加の HTTP ステータスコード")], r: "券が尽きたらこれを返す。アプリは Retry-After の秒数だけ待ってから送り直す。" }] }],
        },
        {
          id: "gw-presign", l: "署名付きURL", full: "署名付き URL", t: false, ly: "L7", v: "…/part/2?exp=1766646000&sig=…",
          d: "URL に有効期限と、サーバーだけが知る鍵で作った署名を付け、その URL を持つ人に、期限までの決まった操作だけを許す仕組み。",
          s: [RFC(9246, "URI Signing"), RFC(2104, "HMAC")],
          r: "パートごとに「この URL に PUT してよい、15分間だけ」という URL を作って渡す。トークンを毎回確かめずに、大きなデータをストレージへ直接入れられる。",
          rel: ["obj-sigcheck", "meta-share"],
          c: [{ id: "gw-hmac", l: "HMAC", ly: "L7", v: "HMAC-SHA-256（鍵, メソッド＋パス＋期限）", r: "メソッド・パス・期限をまとめて署名するので、別のパスや期限に書き換えると合わなくなる。" }],
        },
      ],
    },
    {
      id: "authz", l: "認可サーバー", zone: "front", col: 1, row: 0, icon: "key", t: "認可サーバ", tc: ["sc"],
      r: "利用者が最初にログインしたとき同意をもらい、アプリにアクセストークンとリフレッシュトークンを出す。",
      c: [
        {
          id: "az-token", l: "トークンエンドポイント", t: false, ly: "L7", v: "POST /token grant_type=refresh_token",
          d: "OAuth 2.0 の認可サーバーで、認可コードやリフレッシュトークンと引き換えにアクセストークンを出す URL。",
          s: [RFC(6749, "OAuth 2.0")],
          r: "期限の切れたアクセストークンの代わりを、リフレッシュトークンと引き換えに出す。",
          c: [{ id: "az-pkce", l: "PKCE", ly: "L7", r: "最初のログインで、横取りされた認可コードを他人がトークンに替えられないようにする。スマホのアプリでは必ず使う。", c: [{ id: "az-code", l: "認可コード", t: false, ly: "L7", v: "code=SplxlOBeZQQYbYS6WxSbIA", d: "OAuth 2.0 の認可コードグラントで、利用者が同意したあと認可サーバーがクライアントに渡す、一度だけ使える短命の値。クライアントはこれをトークンエンドポイントでアクセストークンに替える。", s: [RFC(6749, "OAuth 2.0")], r: "最初のログインのとき、ブラウザ経由でアプリに渡る。PKCE の元の値がないと替えられない。" }] }],
        },
        {
          id: "az-rotate", l: "リフレッシュトークンのローテーション", t: false, ly: "L7",
          d: "リフレッシュトークンを使うたびに新しいものを出し、古いものを使えなくすること。古いものがまた使われたら盗まれたと見なして止められる。",
          s: [RFC(9700, "OAuth 2.0 のセキュリティの現行のやり方")],
          r: "スマホのように秘密を守りにくいアプリのリフレッシュトークンを守る。",
          rel: ["ph-rt"],
        },
        {
          id: "az-jwks", l: "公開鍵の配布", full: "公開鍵の配布（JWK Set）", t: false, ly: "L7",
          d: "トークンの署名を確かめるための公開鍵を、JSON の形（JWK Set）で決まった URL に置いて配ること。鍵の入れ替えのときは新旧を並べて置く。",
          s: [RFC(7517, "JWK")],
          r: "API ゲートウェイはここから公開鍵を取って覚えておき、トークンの署名を手元で確かめる。",
          rel: ["gw-verify"],
          c: [{ id: "az-rsa", l: "RSA暗号", ly: "L7", v: "RS256（RSA＋SHA-256）", r: "署名は認可サーバーの秘密鍵で作り、公開鍵だけを配る。公開鍵から秘密鍵は求められない。" }],
        },
      ],
    },

    /* ---------------- クラウドストレージの内部 ---------------- */
    {
      id: "meta", l: "メタデータDB", full: "メタデータ DB", zone: "store", col: 0, row: 1, icon: "database", t: false,
      d: "ファイルそのものではなく、名前・大きさ・ハッシュ値・持ち主・保存場所・共有の設定などを記録するデータベース。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類9", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "どの利用者のどのフォルダに、どのオブジェクトがあるかを覚える。写真の中身はオブジェクトストレージに置く。",
      c: [
        { id: "meta-md", l: "メタデータ", ly: "L7", v: "名前・大きさ・SHA-256・撮影日・持ち主", r: "一覧の表示や検索は、写真の中身を読まずにこれだけで済ませる。" },
        {
          id: "meta-dedup", l: "重複排除", ly: "L7",
          r: "写真全体の SHA-256 が同じものがすでにあれば、実体は送らせず、もう1つの名前で指すだけにする。転送も保存の容量も省ける。",
          rel: ["ph-hash"],
          c: [{ id: "meta-scopeacct", l: "重複を探す範囲", t: false, ly: "L7", v: "同じ利用者の中だけ", d: "重複排除で、同じ中身を探す範囲。利用者をまたいで探すと、ほかの人が同じファイルを持っているかが送る速さで分かってしまう。", s: [{ label: "Harnik ほか「Side Channels in Cloud Services: Deduplication in Cloud Storage」（IEEE Security & Privacy, 2010）", href: "https://doi.org/10.1109/MSP.2010.187" }], r: "ほかの利用者の写真の有無を推測されないよう、自分のファイルの中だけで重複を探す。" }],
        },
        {
          id: "meta-upload", l: "アップロードの管理", t: false, ly: "L7", v: "upload_id=u-7f3a…（3パート）",
          d: "マルチパートアップロードごとに ID を作り、どのパートが届いたか、それぞれのハッシュ値は何かを記録しておくこと。全部そろって完了を受けたときだけ、ファイルとして見えるようにする。",
          s: [TUS, RESUMABLE],
          r: "途中のパートは利用者の一覧に出さない。完了のときに1つのオブジェクトとして登録する。",
          rel: ["ph-multipart"],
          c: [
            { id: "meta-tx", l: "トランザクション", ly: "L7", r: "「ファイルを登録」と「容量の使用量を増やす」を、全部成功か全部取り消しかでまとめて行う。", c: [{ id: "meta-acid", l: "ACID特性", ly: "L7", r: "途中で止まっても、登録だけ済んで使用量が増えない、のような半端な状態を残さない（原子性）。" }] },
            { id: "meta-gc", l: "未完了の片付け", t: false, ly: "L7", v: "7日たっても完了しなければ削除", d: "完了の知らせがないまま残ったマルチパートアップロードのパートを、決めた期間のあとに消すこと。消さないと見えない容量を使い続ける。", s: [TUS], r: "アプリが途中で消されても、途中のパートが残り続けないようにする。" },
          ],
        },
        {
          id: "meta-share", l: "共有リンク", t: false, ly: "L7", v: "https://share.example.jp/s/Q2x9…（7日間・見るだけ）",
          d: "ファイルを、アカウントを持たない相手にも URL を知らせるだけで見せる仕組み。推測できない長いランダムな ID と、有効期限・権限を記録しておく。",
          s: [RFC(9110, "HTTP の意味")],
          r: "リンクを知っている人だけが、期限まで写真を見られる。いつでも取り消せる。",
          rel: ["fpc-link"],
          c: [
            { id: "meta-acl", l: "アクセス制御", ly: "L7", r: "このリンクは見るだけ。書き換え・削除やフォルダのほかの写真へは届かない。", c: [{ id: "meta-least", l: "最小権限の原則", ly: "L7", r: "相手に渡す権限は、この写真を期限まで見ることだけに絞る。" }] },
            { id: "meta-prng", l: "擬似乱数生成器", ly: "L7", v: "128ビット以上の乱数", r: "リンクの ID は、暗号用の予測できない生成器で作る。連番や時刻から作ると、ほかの人のリンクを当てられてしまう。" },
          ],
        },
      ],
    },
    {
      id: "obj", l: "オブジェクトストレージ", zone: "store", col: 1, row: 1, icon: "server", t: "オブジェクトストレージ",
      r: "写真の中身を、キーで指すオブジェクトとして保存する。暗号化して、東京の中の複数の場所と大阪に写しを持つ。",
      c: [
        { id: "obj-key", l: "オブジェクトキー", t: false, ly: "L7", v: "u/1024/9c/9c1e…（SHA-256 から）", d: "オブジェクトストレージでオブジェクトを指す一意の名前。フォルダのような階層はなく、キーの文字列で直接読み書きする。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "ハッシュ値からキーを作れば、同じ中身は同じキーになり、重複排除しやすい。" },
        {
          id: "obj-sigcheck", l: "署名の確認", t: false, ly: "L7",
          d: "署名付き URL を受けたサーバーが、同じ鍵で署名を計算し直して URL の署名と比べ、期限が過ぎていないかも確かめること。",
          s: [RFC(9246, "URI Signing"), RFC(2104, "HMAC")],
          r: "合わなければ 403 で断る。期限が過ぎた URL も使えない。",
          rel: ["gw-presign"],
        },
        {
          id: "obj-check", l: "完全性", ly: "L7",
          r: "受け取ったパートの SHA-256 を計算し直し、Content-Digest と合うときだけ保存する。",
          rel: ["ph-digest"],
          c: [{ id: "obj-etag", l: "ETag", t: false, ly: "L7", v: "ETag: \"p2-4b1d…\"", d: "サーバーが、ある版の中身を見分けるために付ける文字列。中身が変われば値も変わる。", s: [RFC(9110, "HTTP の意味")], r: "パートごとに返し、完了の要求でアプリが3つの ETag を並べて送る。抜けや取り違えが分かる。" }],
        },
        {
          id: "obj-sse", l: "保存時の暗号化", t: false, ly: "L7",
          d: "ディスクに書くデータを暗号化しておくこと。ディスクが盗まれたり捨てられたりしても、鍵がなければ中身は読めない。通信の暗号化（TLS）とは別に行う。",
          s: [NIST57],
          r: "写真ごとに別のデータ鍵で暗号化してから書く。",
          rel: ["kms", "ph-aead"],
          c: [
            { id: "obj-aes", l: "AES", ly: "L7", v: "AES-256-GCM", r: "写真の中身を暗号化する速い共通鍵暗号。GCM なので改ざんも見つかる。" },
            {
              id: "obj-envelope", l: "エンベロープ暗号化", t: false, ly: "L7",
              d: "データはデータ鍵（DEK）で暗号化し、そのデータ鍵をさらにマスター鍵（KEK）で暗号化して、データの横に保存する二段の方式。マスター鍵は鍵管理の装置から出さない。",
              s: [NIST57],
              r: "暗号化したデータ鍵だけを写真と一緒に置く。マスター鍵を入れ替えても、写真そのものを暗号化し直さずに済む。",
              rel: ["kms-kek"],
              c: [{ id: "obj-dek", l: "データ鍵", full: "データ鍵（DEK）", t: false, ly: "L7", v: "写真ごとに 256ビット", d: "データそのものを暗号化する鍵（データ暗号化鍵、DEK）。使い終わったら平文の形は捨て、マスター鍵で暗号化した形だけを残す。", s: [NIST57], r: "写真ごとに別の鍵なので、1つの鍵が漏れても、ほかの写真は読まれない。" }],
            },
          ],
        },
        {
          id: "obj-az", l: "アベイラビリティゾーン", t: false, ly: "L7", v: "東京の3か所",
          d: "1つの地域（リージョン）の中で、電源・冷却・回線を別々にした、互いに独立したデータセンターの集まり。1か所の障害がほかに広がらないように分けてある。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "東京の中の独立した3つのデータセンターに写しを書き、全部書けてから 201 を返す。1か所が止まっても写真は消えない。",
          c: [
            {
              id: "obj-version", l: "版の管理", full: "版の管理（バージョニング）", t: false, ly: "L7",
              d: "同じキーのオブジェクトを上書きや削除しても、前の版を消さずに残しておく機能。誤って消したり書き換えたりしても前の版に戻せる。",
              s: [RFC(9110, "HTTP の意味")],
              r: "写真を上書きしても前の版が残る。",
              c: [
                { id: "obj-ransom", l: "ランサムウェア", ly: "L7", r: "スマホが乗っ取られ、暗号化された写真で同期して上書きされても、前の版から元に戻せる。" },
                { id: "obj-worm", l: "WORM", ly: "L7", r: "決めた期間は前の版も消せないようにしておけば、攻撃者がアカウントを乗っ取っても消されない。" },
              ],
            },
          ],
        },
        {
          id: "obj-repl", l: "レプリケーション", ly: "L7",
          r: "保存が済んだあと、大阪のデータセンターへ写しを送る。利用者を待たせないよう、後から非同期で送る。",
          rel: ["rep"],
          c: [
            { id: "obj-eventual", l: "結果整合性", ly: "L7", r: "アップロードの直後は、大阪にはまだないことがある。少し待てば同じ中身になる。" },
            { id: "obj-rpo", l: "RPO", ly: "L7", v: "例：15分", r: "東京全体が災害で止まったとき、大阪の写しで失うのは最後の数分〜15分ぶんまで、という目標。", c: [{ id: "obj-rto", l: "RTO", ly: "L7", v: "例：1時間", r: "東京が止まってから、大阪の写しでサービスを再開するまでの目標の時間。" }] },
          ],
        },
      ],
    },
    {
      id: "kms", l: "鍵管理", full: "鍵管理サービス（KMS）", zone: "store", col: 2, row: 1, icon: "shield-lock", t: false,
      d: "暗号鍵を作り、保管し、使える人と期間を管理するサービス。マスター鍵を外に出さず、データ鍵の暗号化と復号だけを引き受ける。",
      s: [NIST57],
      r: "写真ごとのデータ鍵を作って渡し、マスター鍵で暗号化した形も一緒に返す。",
      c: [
        { id: "kms-hsm", l: "HSM", ly: "L7", r: "マスター鍵はこの専用の装置の中だけにあり、取り出せない。" },
        {
          id: "kms-kek", l: "マスター鍵", full: "マスター鍵（KEK）", t: false, ly: "L7",
          d: "ほかの鍵を暗号化して守るための鍵（鍵暗号化鍵、KEK）。データそのものの暗号化には使わない。",
          s: [NIST57],
          r: "データ鍵を包むためだけに使う。",
          rel: ["obj-envelope"],
          c: [{ id: "kms-rotate", l: "鍵のローテーション", t: false, ly: "L7", v: "例：1年ごと", d: "暗号鍵を決めた期間ごとに新しいものに替えること。1つの鍵で守るデータの量と期間を限り、漏れたときの被害を小さくする。古い鍵は復号のためだけに残す。", s: [NIST57], r: "マスター鍵を替えても、包み直すのは小さなデータ鍵だけで済む。" }],
        },
      ],
    },

    /* ---------------- 大阪 ---------------- */
    {
      id: "rep", l: "複製先ストレージ", full: "大阪の複製先ストレージ", zone: "dr", col: 0, row: 1, icon: "server-2", t: false,
      v4: "192.0.2.30", v6: "2001:db8:30::30",
      d: "別の地域のデータセンターに置いた、オブジェクトストレージの写し。災害への備えと、近い利用者への読み出しに使う。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "東京から非同期で届いた写真を、同じように暗号化して持つ。大阪の相手にはここから配る。",
      c: [
        {
          id: "rep-async", l: "非同期レプリケーション", t: false, ly: "L7",
          d: "元の場所への書き込みを済ませて応答を返したあとで、写しを別の場所へ送る複製の方式。応答は速いが、送る前に元が壊れると最後の更新を失うことがある。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "東京〜大阪の往復を待たずに 201 を返せる。代わりに、直後の写真は大阪にまだない。",
          rel: ["obj-repl", "obj-rpo"],
          c: [{ id: "rep-sync", l: "同期レプリケーション", t: false, ly: "L7", d: "写しの場所にも書き終えたことを確かめてから応答を返す複製の方式。データを失わないが、遠いほど応答が遅くなる。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "東京の中の3か所へはこちらで書く。距離が近いので待ち時間が小さい。", rel: ["obj-az"] }],
        },
        { id: "rep-dr", l: "ディザスタリカバリ", ly: "L7", r: "東京で大きな災害が起きても、大阪の写しで写真を見せ続ける。約 400 km 離れているので同時に被災しにくい。" },
        {
          id: "rep-near", l: "近い写しからの読み出し", t: false, ly: "L7", v: "osaka.example.jp",
          d: "同じデータの写しが何か所かにあるとき、利用者に近い場所の写しから読ませること。距離が短いので RTT が小さく、速く届く。",
          s: [RFC(9110, "HTTP の意味")],
          r: "大阪の相手には大阪の写しを使わせる。まだ複製が届いていなければ東京から読む。",
          rel: ["obj-eventual"],
        },
      ],
    },
    {
      id: "fpc", l: "相手のPC", full: "共有の相手の PC（ブラウザ）", zone: "peer", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "203.0.113.80", v6: "2001:db8:2::80",
      d: "共有リンクを受け取った人のパソコン。アカウントがなくても、ブラウザでリンクを開けば写真を見られる。",
      s: [RFC(9110, "HTTP の意味")],
      r: "メッセージで届いたリンクを開いて写真を見る。相手の家のルーターとプロバイダは省いて描く。",
      c: [
        { id: "fpc-link", l: "URL", ly: "L7", v: "https://share.example.jp/s/Q2x9…", r: "長いランダムな部分が鍵の代わり。知られると誰でも見られるので、期限を付けて送る。", rel: ["meta-share"] },
        {
          id: "fpc-redirect", l: "リダイレクト", t: false, ly: "L7", v: "302 Found／Location: https://osaka.example.jp/…?exp=…&sig=…",
          d: "HTTP のステータスコード 3xx と Location ヘッダーで、ブラウザに別の URL を開き直させること。",
          s: [RFC(9110, "HTTP の意味")],
          r: "API ゲートウェイがリンクを確かめ、5分だけ使える読み出し用の署名付き URL へ回す。",
          rel: ["gw-presign"],
        },
        { id: "fpc-https", l: "HTTPS", ly: "TLS", r: "共有リンクも写真の読み出しも TLS の中で行い、途中で URL や写真を盗み見られないようにする。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "wrt"], ["wrt", "isprt"], ["isprt", "core"], ["core", "gw"], ["gw", "authz"],
    ["gw", "meta"], ["gw", "obj"], ["obj", "meta"], ["obj", "kms"], ["obj", "rep"],
    ["fpc", "core"], ["fpc", "rep"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "スマホを自宅の Wi-Fi（SSID home-example）に WPA3 でつなぐ。", path: ["phone", "wrt"], on: ["ph-wifi", "ph-ssid", "ph-wpa3", "wrt-ap", "ph-sae"] },
    { ip: 4, t: "DHCP で 192.168.1.10・デフォルトゲートウェイ・DNS サーバーをもらう。", path: ["phone", "wrt", "phone"], on: ["ph-dhcp", "ph-private", "wrt-dhcpd"] },
    { ip: 6, t: "ルーターの RA でプレフィックスを知り、SLAAC で 2001:db8:1::10 を作る。", path: ["wrt", "phone"], on: ["ph-slaac", "ph-gua", "wrt-ra"] },
    { t: "アプリで 24 MB の写真を選ぶ。写真全体と 8 MB ずつの3パートの SHA-256 を計算する。", path: ["phone"], on: ["ph-app", "ph-hash", "ph-multipart", "ph-partsize", "ph-collision"] },
    { ip: 4, t: "DNS で api.example.jp の A レコードを引き、198.51.100.20 を知る。", path: ["phone", "wrt", "phone"], on: ["ph-dns", "ph-arec", "ph-dnscache"] },
    { ip: 6, t: "DNS で api.example.jp の AAAA レコードを引き、2001:db8:100::20 を知る。", path: ["phone", "wrt", "phone"], on: ["ph-dns", "ph-aaaa", "ph-dnscache"] },
    { ip: 4, t: "443 番へ SYN を送る。ルーターが NAPT で送信元を 203.0.113.5 に書き換え、海底ケーブルと基幹回線を通って東京の IX へ。SYN でウィンドウスケールの倍率を伝える。", path: ["phone", "wrt", "isprt", "core", "gw"], pk: [
      { seg: ["phone", "wrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.20", ttl: "64", sport: "50000", dport: "443", "SSID": "home-example", "ウィンドウスケール": "7" },
      { seg: ["wrt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.20", ttl: "63", sport: "61001", dport: "443", "ウィンドウスケール": "7", note: "無線から有線に移り、NAPT で送信元の IP とポートが書き換わる。ホームルーターもルーターなので TTL を1減らす。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.20", ttl: "62", sport: "61001", dport: "443", "ウィンドウスケール": "7", note: "海底ケーブルの向こうへ。MAC が付け替わり、TTL が1減る。" },
      { seg: ["core", "gw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.20", ttl: "56", sport: "61001", dport: "443", "ウィンドウスケール": "7", note: "TTL は途中のルーターの数だけ減る。ウィンドウスケールのオプションは途中で書き換わらない。" },
    ], on: ["ph-tcp", "ph-3way", "ph-wscale", "ph-encap", "ph-ip4hdr", "ph-tcphdr", "wrt-napt", "isp-rtable", "isp-cable", "core-bgp", "core-ix", "wrt-global", "isp-ttl", "core-as"] },
    { ip: 6, t: "443 番へ SYN を送る。送信元 2001:db8:1::10 のまま、海底ケーブルと基幹回線を通って東京の IX へ。SYN でウィンドウスケールの倍率を伝える。", path: ["phone", "wrt", "isprt", "core", "gw"], pk: [
      { seg: ["phone", "wrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:100::20", ttl: "64", sport: "50000", dport: "443", "SSID": "home-example", "ウィンドウスケール": "7" },
      { seg: ["wrt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:100::20", ttl: "63", sport: "50000", dport: "443", "ウィンドウスケール": "7", note: "IPv6 では NAPT がない。変わるのは無線から有線への移り目の MAC と、ホップリミットだけ。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:1::10", dip: "2001:db8:100::20", ttl: "62", sport: "50000", dport: "443", "ウィンドウスケール": "7" },
      { seg: ["core", "gw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "2001:db8:1::10", dip: "2001:db8:100::20", ttl: "56", sport: "50000", dport: "443", "ウィンドウスケール": "7", note: "ホップリミットは途中のルーターの数だけ減る。" },
    ], on: ["ph-tcp", "ph-3way", "ph-wscale", "ph-encap", "ph-ip6hdr", "ph-tcphdr", "isp-rtable", "isp-cable", "core-bgp", "core-ix", "isp-ttl", "core-as"] },
    { t: "SYN/ACK が返るまで約 30 ms。その大部分は光ファイバーの伝搬遅延で、帯域を増やしても縮まらない。", path: ["gw", "core", "isprt", "wrt", "phone"], on: ["ph-rtt", "isp-delay", "ph-3way"] },
    { t: "TLS 1.3 で鍵を決める。ALPN で h2 を選び、api.example.jp の証明書を確かめる。API ゲートウェイが TLS を終端する。", path: ["phone", "wrt", "isprt", "core", "gw", "core", "isprt", "wrt", "phone"], on: ["ph-tls", "ph-alpn", "ph-cert", "ph-aead", "ph-record", "gw-tls", "ph-sni", "ph-rootcert", "gw-cert"] },
    { t: "アクセストークンは期限切れだった。リフレッシュトークンを認可サーバーに出し、新しいアクセストークン（JWT）と新しいリフレッシュトークンをもらう。", path: ["phone", "wrt", "isprt", "core", "gw", "authz", "gw", "core", "isprt", "wrt", "phone"], on: ["ph-oauth", "ph-rt", "az-token", "az-rotate", "ph-at", "ph-scope"] },
    { t: "POST /v1/uploads に、名前・大きさ・SHA-256 を JSON で送る。Authorization: Bearer でトークンを付け、HTTP/2 の HPACK でヘッダーを縮める。", path: ["phone", "wrt", "isprt", "core", "gw"], on: ["ph-bearer", "ph-h2", "ph-hpack", "ph-frame", "gw-rest", "gw-json"] },
    { t: "API ゲートウェイが、JWK Set で取っておいた公開鍵で JWT の署名を確かめ、期限と files.write のスコープを見る。要求の回数もトークンバケツで数える。", path: ["gw"], on: ["gw-verify", "gw-jwt", "gw-sig", "az-jwks", "gw-rate", "gw-bucket", "gw-kid", "az-rsa", "gw-429"] },
    { t: "メタデータ DB が、同じ利用者の中に同じ SHA-256 の写真がないか探す。なかったので upload_id を作る（あればここで終わり、送らなくてよい）。", path: ["gw", "meta"], on: ["meta-dedup", "meta-scopeacct", "meta-upload", "meta-md"] },
    { t: "API ゲートウェイがパートごとに 15 分だけ使える署名付き URL を HMAC で作り、201 Created で返す。", path: ["meta", "gw", "core", "isprt", "wrt", "phone"], on: ["gw-presign", "gw-hmac", "gw-status"] },
    { t: "3つのパートを、1本の TCP 接続の上の HTTP/2 のストリーム 1・3・5 で並べて PUT する。各パートに Content-Digest を付ける。", path: ["phone", "wrt", "isprt", "core", "gw", "obj"], pk: [
      { seg: ["phone", "wrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "64", sport: "50000", dport: "443", "ストリーム": "3", "要求": "PUT /…/part/2" },
      { seg: ["wrt", "gw"], sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "56", sport: ["61001", "50000"], dport: "443", "ストリーム": "3", "要求": "PUT /…/part/2", note: "3つのパートが同じ接続（同じアドレスとポート）を通る。区別はストリームの番号だけ。" },
      { seg: ["gw", "obj"], sip: "172.16.0.20", dip: "172.16.0.40", ttl: "64", sport: "40001", dport: "443", "要求": "PUT /…/part/2", note: "API ゲートウェイが TLS を終わらせ、パートをストレージの受け口へ別の接続で渡す例。送信元・宛先・ポートが新しくなる。" },
    ], on: ["ph-stream", "ph-frame", "ph-digest", "ph-multipart", "gw-lb", "ph-mss", "ph-put", "ph-pseudo", "ph-mtu"] },
    { t: "最初はスロースタートで少しずつ。帯域遅延積 約 750 KB まで ACK 待ちのデータを増やしてはじめて回線を使い切れる。HTTP/2 のウィンドウも WINDOW_UPDATE で広げる。", path: ["phone", "wrt", "isprt", "core", "gw"], on: ["ph-window", "ph-bdp", "ph-cc", "ph-slowstart", "ph-wscale", "ph-h2flow", "ph-winsize", "ph-cwnd", "ph-winupdate"] },
    { t: "途中でセグメントが1つ失われる。SACK で抜けた所だけを再送し、CUBIC が送る量を下げる。その間はほかのストリームのデータも待たされる。", path: ["gw", "core", "isprt", "wrt", "phone", "wrt", "isprt", "core", "gw"], on: ["ph-sack", "ph-cubic", "ph-hol", "ph-retrans", "ph-bbr", "ph-quic"] },
    { t: "オブジェクトストレージが署名と期限を確かめ、届いたパートの SHA-256 を計算し直して Content-Digest と比べる。合えば ETag を返す。", path: ["obj", "gw", "core", "isprt", "wrt", "phone"], on: ["obj-sigcheck", "obj-check", "obj-etag", "ph-digest", "ph-base64"] },
    { t: "3つ目のパートの途中で Wi-Fi が途切れる。つなぎ直したら HEAD で Upload-Offset を聞き、残りだけを送る。PUT はべき等なので送り直しても重ならない。", path: ["phone", "wrt", "isprt", "core", "gw", "obj", "gw", "core", "isprt", "wrt", "phone"], pk: [
      { seg: ["phone", "wrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "64", sport: "50002", dport: "443", "要求": "HEAD /…/part/3" },
      { seg: ["wrt", "gw"], sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "56", sport: ["61002", "50002"], dport: "443", "要求": "HEAD /…/part/3", note: "つなぎ直すと新しい TCP 接続になり、送信元ポートも NAPT の変換も新しくなる。" },
      { seg: ["obj", "gw"], sip: "172.16.0.40", dip: "172.16.0.20", ttl: "64", sport: "443", dport: "40002", "応答": "Upload-Offset: 5242880", note: "ストレージが、受け取り済みのバイト数を返す。アプリはこの位置から続きを送る。" },
    ], on: ["ph-resume", "ph-offset", "ph-idem", "ph-patch"] },
    { t: "全パートが届いたら、3つの ETag を並べて完了を送る。メタデータ DB はトランザクションで写真を登録し、使用量を増やす。", path: ["phone", "wrt", "isprt", "core", "gw", "meta", "obj"], on: ["meta-upload", "meta-tx", "obj-etag", "obj-key", "meta-acid", "meta-gc"] },
    { t: "オブジェクトストレージが鍵管理サービスからデータ鍵をもらい、AES-256-GCM で写真を暗号化する。データ鍵は HSM の中のマスター鍵で包んで横に置く。", path: ["obj", "kms", "obj"], on: ["obj-sse", "obj-aes", "obj-envelope", "kms-hsm", "kms-kek", "obj-dek", "kms-rotate"] },
    { t: "東京の3つのアベイラビリティゾーンに書き終えてから、201 Created を返す。アプリの画面に「保存しました」と出る。", path: ["obj", "gw", "core", "isprt", "wrt", "phone"], on: ["obj-az", "gw-status", "obj-ransom", "rep-sync", "obj-version", "obj-worm"] },
    { t: "そのあと非同期で大阪へ複製する。直後は大阪にまだないこともある（結果整合性）。", path: ["obj", "rep"], on: ["obj-repl", "obj-eventual", "obj-rpo", "rep-dr", "rep-async", "obj-rto"] },
    { t: "共有ボタンを押すと、メタデータ DB が推測できない ID の共有リンク（7日間・見るだけ）を作る。リンクはメッセージで大阪の相手へ送る。", path: ["phone", "wrt", "isprt", "core", "gw", "meta", "gw", "core", "isprt", "wrt", "phone"], on: ["meta-share", "meta-acl", "ph-scope", "meta-prng", "meta-least"] },
    { t: "相手がリンクを開く。API ゲートウェイがリンクの期限と権限を確かめ、大阪の写しを読む署名付き URL へ 302 で回す。", path: ["fpc", "core", "gw", "meta", "gw", "core", "fpc"], pk: [
      { seg: ["fpc", "core"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:E0", sip: ["203.0.113.80", "2001:db8:2::80"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "64", sport: "50100", dport: "443", "要求": "GET https://share.example.jp/s/Q2x9…" },
      { seg: ["core", "gw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.80", "2001:db8:2::80"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "60", sport: "50100", dport: "443", "要求": "GET https://share.example.jp/s/Q2x9…", note: "share.example.jp も同じ API ゲートウェイのアドレスに着く。どちらの名前かは SNI と Host で分ける。" },
      { seg: ["gw", "fpc"], sip: ["198.51.100.20", "2001:db8:100::20"], dip: ["203.0.113.80", "2001:db8:2::80"], ttl: "64", sport: "443", dport: "50100", "応答": "302 Found（Location: https://osaka.example.jp/…?exp=…&sig=…）", note: "返事は送信元と宛先、ポートが入れ替わる。中身は写真ではなく、行き先の案内だけ。" },
    ], on: ["fpc-link", "fpc-https", "fpc-redirect", "meta-share", "gw-presign"] },
    { t: "ブラウザが大阪の複製先から写真を読む。距離が短く速い。複製がまだなら東京から読む。写真が画面に出る。", path: ["fpc", "rep", "fpc"], pk: [
      { seg: ["fpc", "rep"], sip: ["203.0.113.80", "2001:db8:2::80"], dip: ["192.0.2.30", "2001:db8:30::30"], ttl: "64", sport: "50101", dport: "443", "要求": "GET /…?exp=…&sig=…", note: "302 で別の名前 osaka.example.jp に回されたので、宛先が大阪の複製先に変わり、新しい接続になる。" },
      { seg: ["rep", "fpc"], sip: ["192.0.2.30", "2001:db8:30::30"], dip: ["203.0.113.80", "2001:db8:2::80"], ttl: "64", sport: "443", dport: "50101", "応答": "200 OK（写真 24 MB）" },
    ], on: ["rep-near", "obj-eventual", "obj-sigcheck"] },
  ],
  /* 障害モード。手順の途中からこちらに切り替えて、どこで止まりどう調べるかを追う */
  faults: [
    {
      id: "jwks-stale", l: "認可サーバーが署名鍵を替えたのに、ゲートウェイの公開鍵が古い",
      after: 12,
      at: "gw",
      steps: [
        { t: "API ゲートウェイが JWT のヘッダーの kid を見るが、取っておいた JWK Set にその鍵がない。認可サーバーが署名鍵を新しくしたのに、ゲートウェイの写しが古いまま。", path: ["gw"], on: ["gw-verify", "gw-kid", "az-jwks", "gw-sig"] },
        { t: "署名を確かめられないので 401 を返す（WWW-Authenticate: Bearer error=\"invalid_token\"）。アプリはリフレッシュトークンで取り直すが、新しいトークンも新しい鍵で署名されていて、また 401 になる。", path: ["gw", "core", "isprt", "wrt", "phone", "wrt", "isprt", "core", "gw", "authz", "gw"], on: ["gw-status", "ph-rt", "az-token", "az-rotate"] },
        { t: "アプリは「ログインし直してください」と出し、写真は送られない。ログインし直しても同じ鍵のトークンなので直らない。", path: ["phone"], on: ["ph-oauth", "ph-at", "ph-bearer"] },
      ],
      check: "トークンを JWT のデコーダーで開いてヘッダーの kid を見て、ゲートウェイが持つ JWK Set の kid と比べる。ゲートウェイのログで 401 の理由が署名の検証失敗なら、JWK Set を取り直す（知らない kid が来たら取り直す設定にする）。",
    },
    {
      id: "presign-expired", l: "つなぎ直すのが遅れ、署名付き URL の期限が切れる",
      after: 19,
      at: "obj",
      steps: [
        { t: "3つ目のパートの途中で Wi-Fi が途切れ、つながるまで 20 分かかる。署名付き URL は 15 分で切れている。", path: ["phone", "wrt"], on: ["ph-wifi", "gw-presign"] },
        { t: "アプリが同じ署名付き URL で HEAD を送ると、オブジェクトストレージは期限 exp を過ぎているので 403 Forbidden で断る。署名は正しくても、期限を含めて HMAC を計算しているので exp を書き換えることもできない。", path: ["phone", "wrt", "isprt", "core", "gw", "obj", "gw", "core", "isprt", "wrt", "phone"], on: ["obj-sigcheck", "gw-hmac", "ph-resume", "ph-offset"] },
        { t: "アプリが 403 で URL を取り直す作りでなければ、画面に「アップロードに失敗しました」と出る。取り直す作りなら、API ゲートウェイに新しい署名付き URL をもらい、残りだけを送り直せる。", path: ["phone"], on: ["ph-app", "ph-idem"] },
      ],
      check: "ストレージのアクセスログで 403 の理由（期限切れか署名違いか）を見る。URL の exp とサーバーの時刻を比べ、アプリが 403 を受けたら API ゲートウェイから URL を取り直すかを確かめる。",
    },
    {
      id: "repl-lag", l: "大阪への複製が遅れ、共有リンクの写真が見つからない",
      after: 26,
      at: "rep",
      steps: [
        { t: "大阪への複製が遅れていて、写真がまだ届いていない（ほかの大量の書き込みで、複製の待ち行列が詰まっている）。", path: ["obj", "rep"], on: ["obj-repl", "obj-eventual", "rep-async", "obj-rpo"] },
        { t: "ブラウザが大阪の読み出し口に署名付き URL で取りに行くと、オブジェクトがないので 404 Not Found が返る。東京から読み直す作りになっていない。", path: ["fpc", "rep", "fpc"], on: ["rep-near", "fpc-redirect", "obj-sigcheck"] },
        { t: "相手の画面には写真の代わりに「ファイルが見つかりません」が出る。しばらくして開き直すと見える。", path: ["fpc"], on: ["fpc-link", "fpc-https"] },
      ],
      check: "複製の遅れの指標（最後に複製できた時刻）と、東京と大阪に同じキーがあるかを比べる。複製が済むまでは東京へ回すか、大阪で 404 なら東京から読み直す作りにする。",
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
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "198.51.100.20（API ゲートウェイ）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "2001:db8:100::20（API ゲートウェイ）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP"), RFC(7323, "TCP の性能向上の拡張（ウィンドウスケール）")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。最大 65,535。ウィンドウスケールの倍率（ここでは ×128）をかけて使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
        ["オプション", 0, "SYN のときに MSS・ウィンドウスケール（Kind 3）・SACK の許可などを入れる。SACK のブロックもここに入る。"],
      ],
    },
    tls: {
      title: "TLS レコード（TLS 1.3）", src: [RFC(8446, "TLS 1.3")],
      fields: [
        ["コンテンツタイプ", 8, "暗号化後は外側がいつも 23（application_data）。本当の種類は暗号化した中に隠れる。"],
        ["レガシー版", 16, "互換のため 0x0303（TLS 1.2 の値）を入れる。本当の版はハンドシェイクで決める。"],
        ["長さ", 16, "後ろに続く暗号化データの長さ（バイト）。最大 2^14＋256。"],
        ["暗号化したデータ", 0, "HTTP/2 のフレーム（トークンや写真のパート）を AEAD で暗号化したもの。改ざんを見つける認証タグを含む。"],
      ],
    },
    h2: {
      title: "HTTP/2 のフレーム", src: [RFC(9113, "HTTP/2")],
      fields: [
        ["長さ", 24, "フレームの中身のバイト数（9バイトのヘッダーは含まない）。初期の上限は 16,384。"],
        ["種類", 8, "0x0 DATA（パートの中身）・0x1 HEADERS（:method PUT など）・0x8 WINDOW_UPDATE など。"],
        ["フラグ", 8, "END_STREAM（このストリームの送信はこれで終わり）・END_HEADERS などの印。"],
        ["予約（R）", 1, "使わない1ビット。0 にする。"],
        ["ストリーム ID", 31, "どのストリームのフレームか。クライアントが始めたものは奇数（1・3・5）。0 は接続全体。"],
        ["中身", 0, "DATA なら写真のパートの一部、HEADERS なら HPACK で圧縮したヘッダー。"],
      ],
    },
  },
};
