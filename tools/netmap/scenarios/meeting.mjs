/*
  シナリオ6：沖縄・那覇の PC と大阪の相手が、東京の Web 会議サービスで話す（音声と映像）

  書き方（build.mjs が common/netmap/meeting.json に変える）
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

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 の example.jp に準じた名前）を使う。
  会議サービスは SFU 型（RFC 7667 の Selective Forwarding Middlebox）の仮の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });

export default {
  id: "meeting",
  order: 6,
  title: "Web 会議で話す（音声と映像）",
  lead: "那覇の PC と大阪の相手が、東京の会議サービスにつながり、声と映像が届くまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "ix", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dc", label: "会議サービスのデータセンター", place: "tokyo", line: 1 },
    { id: "office", label: "相手の会社LAN", place: "osaka", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（自分は那覇の自宅、相手は大阪の会社、会議サービスは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX と会議サービス", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪・梅田", sub: "相手の会社", lon: 135.5, lat: 34.7, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。那覇のプロバイダの回線が東京の IX まで行く道の例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 大阪の会社から東京の IX への道
    routes: [{ from: "osaka", to: "tokyo", pts: [[135.62, 34.76], [137.0, 35.2], [139.6, 35.66]] }],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(8825, "WebRTC の全体像"), RFC(9429, "JSEP"), RFC(8866, "SDP"), RFC(6455, "WebSocket"),
    RFC(8445, "ICE"), RFC(8838, "Trickle ICE"), RFC(8489, "STUN"), RFC(8656, "TURN"), RFC(4787, "NAT の UDP の振る舞い"),
    RFC(7675, "同意の確認"), RFC(3550, "RTP"), RFC(3711, "SRTP"), RFC(5764, "DTLS-SRTP"), RFC(4585, "RTCP フィードバック"),
    RFC(7667, "RTP のトポロジー"), RFC(8853, "サイマルキャスト"), RFC(6716, "Opus"), RFC(7874, "WebRTC の音声"),
    RFC(7742, "WebRTC の映像"), RFC(8837, "WebRTC の DSCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "pc", l: "PC", full: "PC（ブラウザの会議アプリ）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "192.168.1.10", v6: "2001:db8:1::10",
      d: "利用者が使うパソコン。ブラウザに組み込まれた WebRTC が、カメラとマイクの取り込み・符号化・暗号化・送受信をまとめて受け持つ。",
      s: [RFC(8825, "WebRTC の全体像")],
      r: "このシナリオの出発点。会議の URL を開き、声と映像を東京の SFU へ送り、相手の声と映像を受け取る。",
      c: [
        {
          id: "pc-meet", l: "テレビ会議", ly: "L7",
          r: "離れた2人が、音声と映像で同時にやり取りする。ここではブラウザだけで参加する Web 会議。",
          c: [
            {
              id: "pc-webrtc", l: "WebRTC", t: false, ly: "L7",
              d: "Web Real-Time Communication。ブラウザどうし（またはブラウザとサーバー）が、プラグインなしで音声・映像・データをリアルタイムにやり取りするための仕組みの一式。",
              s: [RFC(8825, "WebRTC の全体像")],
              r: "メディアの経路（ICE）、暗号化（DTLS-SRTP）、運び方（RTP）をブラウザが自動で組み立てる。",
            },
            { id: "pc-video", l: "映像会議", ly: "L7", r: "音声と映像を両方送る双方向の会議。音声ほどではないが、遅れや欠けに弱い。" },
          ],
        },
        {
          id: "pc-ws", l: "WebSocket", ly: "L7", v: "wss://meet.example.jp/ws",
          r: "会議への参加・退出や、SDP と候補の受け渡し（シグナリング）に使う。声や映像そのものはここを通らない。",
          rel: ["sig-relay"],
          c: [
            { id: "pc-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "最初は HTTPS で会議のページを開き、参加用のトークンを受け取る。" },
            {
              id: "pc-upgrade", l: "Upgrade ヘッダー", t: false, ly: "L7", v: "Upgrade: websocket → 101 Switching Protocols",
              d: "HTTP の接続を別のプロトコルに切り替えたいときに送るヘッダー。WebSocket では、サーバーが 101 Switching Protocols を返すと、同じ TCP 接続が WebSocket になる。",
              s: [RFC(6455, "WebSocket")],
              r: "TLS で守られた同じ接続のまま WebSocket に切り替え、サーバーからもいつでも知らせを送れるようにする。",
            },
          ],
        },
        {
          id: "pc-sdp", l: "SDP", full: "SDP（セッション記述プロトコル）", t: false, ly: "L7",
          d: "Session Description Protocol。メディアの種類・コーデック・アドレスとポート・暗号の情報などを、テキストで書き表す形式。",
          s: [RFC(8866, "SDP")],
          r: "自分が使えるコーデックや鍵の確かめ方を書いて、シグナリングで SFU と交換する。",
          rel: ["sig-relay", "sfu-ice-lite"],
          c: [
            {
              id: "pc-offer", l: "オファーとアンサー", t: false, ly: "L7",
              d: "片方が SDP で「この条件で話したい」と提案（オファー）し、相手が受け入れる条件を SDP で返す（アンサー）やり方。WebRTC はこれで条件を決める（JSEP）。",
              s: [RFC(9429, "JSEP")],
              r: "PC がオファーを出し、SFU がアンサーを返す。両方に書かれたコーデックが選ばれる。",
            },
            {
              id: "pc-fpr", l: "証明書の指紋", t: false, ly: "TLS", v: "a=fingerprint:sha-256 …",
              d: "DTLS で使う証明書のハッシュ値を SDP に書いた行。DTLS のときに届いた証明書がこの値と合えば、シグナリングで話した相手と同じだと確かめられる。",
              s: [RFC(5764, "DTLS-SRTP"), RFC(8866, "SDP")],
              r: "メディアの経路で DTLS をするとき、相手が本物かをこの指紋で確かめる。",
              rel: ["pc-dtls"],
            },
            { id: "pc-sdpcodec", l: "コーデックの取り決め", t: false, ly: "L7", v: "a=rtpmap:111 opus/48000/2", d: "SDP に、RTP のペイロードタイプ番号とコーデック名・クロックの対応を並べること。アンサーで両方が使える組が決まる。", s: [RFC(8866, "SDP")], r: "111 番は Opus、というように番号を決め、RTP ヘッダーの PT に入れる。", rel: ["hdr-rtp"] },
          ],
        },
        {
          id: "pc-ice", l: "ICE", full: "ICE（Interactive Connectivity Establishment）", t: false, ly: "L4",
          d: "NAT やファイアウォールを越えて通じる道を探す手順。自分の候補アドレスを集めて相手と交換し、組み合わせを実際に試して、通じた組を選ぶ。",
          s: [RFC(8445, "ICE")],
          r: "家の NAPT の外にいる SFU と、UDP で直接つながる道を探す。",
          rel: ["turn-stun", "sfu-ice-lite"],
          c: [
            {
              id: "pc-cand", l: "候補", full: "候補（candidate）", t: false, ly: "L4",
              d: "ICE で相手に知らせる、自分に届く可能性のある IP アドレスとポートの組。集め方で種類が分かれる。",
              s: [RFC(8445, "ICE")],
              r: "3種類を集め、見つけたものから順にシグナリングで送る（Trickle ICE）。",
              c: [
                { id: "pc-host", l: "ホスト候補", t: false, ly: "L4", v4: "192.168.1.10:50000", v6: "[2001:db8:1::10]:50000", d: "端末自身のインタフェースのアドレスとポート。typ host。", s: [RFC(8445, "ICE")], r: "IPv4 は家の中だけのアドレス。IPv6 はそのままインターネットで通じる。" },
                { id: "pc-srflx", l: "サーバー再帰候補", t: false, ly: "L4", ip: 4, v: "203.0.113.5:61002", d: "STUN サーバーに問い合わせて分かった、NAT の外側から見た自分のアドレスとポート。typ srflx。", s: [RFC(8445, "ICE")], r: "NAPT が書き換えたあとのアドレス。SFU からはこの宛先で返事が届く。", rel: ["turn-xor"] },
                { id: "pc-relay", l: "リレー候補", t: false, ly: "L4", v: "192.0.2.20:49170", d: "TURN サーバーに借りた中継用のアドレスとポート。typ relay。直接つながらないときの最後の手段。", s: [RFC(8445, "ICE")], r: "那覇の PC は直接つながるので使わずに済むが、念のため集めておく。", rel: ["turn-relayaddr"] },
              ],
            },
            { id: "pc-check", l: "接続性チェック", t: false, ly: "L4", d: "候補の組ごとに STUN の Binding リクエストを送り、返事が来るかで通じるかを確かめる手順。通じた組から1つを選ぶ（指名）。", s: [RFC(8445, "ICE")], r: "PC から SFU の候補へ STUN を送ると、NAPT の変換表とファイアウォールに戻り道ができる。", rel: ["rt-mapping", "rt-spi"] },
            { id: "pc-consent", l: "同意の確認", t: false, ly: "L4", v: "4〜6秒ごと（30秒返事がなければ止める）", d: "通話中も STUN で相手がまだ受け取る気があるかを確かめ続ける仕組み。30秒返事がないと送信を止める。", s: [RFC(7675, "同意の確認")], r: "定期的に STUN が流れるので、NAPT の対応表も消えずに保たれる。", rel: ["rt-timeout"] },
          ],
        },
        {
          id: "pc-codec", l: "コーデック", ly: "L7",
          r: "マイクとカメラの生のデータは大きすぎるので、符号化して小さくしてから送る。",
          c: [
            { id: "pc-opus", l: "Opus", t: false, ly: "L7", v: "20ミリ秒ごと・約32kbit/s", d: "IETF が決めた音声のコーデック。会話から音楽まで扱え、6〜510kbit/s の幅でビットレートを変えられる。WebRTC では必ず使えるコーデックの1つ。", s: [RFC(6716, "Opus"), RFC(7874, "WebRTC の音声")], r: "20ミリ秒ぶんの声を1つの RTP パケットに入れる。回線が混めばビットレートを下げる。" },
            { id: "pc-vp8", l: "VP8 と H.264", t: false, ly: "L7", d: "映像のコーデック。WebRTC のブラウザは、VP8 と H.264（Constrained Baseline）の両方を使えなければならない。", s: [RFC(7742, "WebRTC の映像")], r: "前のこまとの差だけを送り、ときどき1枚まるごとのキーフレームを送る。", rel: ["sfu-pli"] },
            { id: "pc-lossy", l: "非可逆圧縮", ly: "L7", r: "人が気づきにくい部分を捨てて小さくする。元には戻らないが、会議には十分。" },
            { id: "pc-fps", l: "フレームレート", ly: "L7", v: "30fps", r: "回線が細いときは、こま数や解像度を下げて帯域に合わせる。" },
          ],
        },
        {
          id: "pc-rtp", l: "RTP", ly: "L7",
          r: "符号化した声と映像を、順番の番号と時刻の印を付けて運ぶ。",
          rel: ["peer-jb"],
          c: [
            {
              id: "pc-rtphdr", l: "RTPヘッダー", t: false, ly: "L7",
              d: "RTP パケットの先頭に付く12バイト以上の欄。ペイロードタイプ・シーケンス番号・タイムスタンプ・SSRC などが入る。",
              s: [RFC(3550, "RTP")],
              r: "受け手はこのヘッダーで、順番・再生の時刻・誰の流れかを知る。",
              c: [
                { id: "pc-rtpseq", l: "シーケンス番号（RTP）", t: false, ly: "L7", v: "例：4711, 4712, …", d: "RTP パケットごとに1ずつ増える16ビットの番号。初めの値は乱数で決める。受け手は抜けや順番の入れ替わりを見つける。", s: [RFC(3550, "RTP")], r: "番号が飛べば、そのパケットが失われたと分かる。" },
                { id: "pc-rtpts", l: "タイムスタンプ（RTP）", t: false, ly: "L7", v: "Opus は 48000Hz の刻み（20ミリ秒で 960 増える）", d: "パケットの中身を取り込んだ時刻を、コーデックごとのクロックの刻みで表した32ビットの値。受け手はこれで再生の間隔を決める。", s: [RFC(3550, "RTP")], r: "届いた時刻ではなく、この値どおりの間隔で再生する。" },
                { id: "pc-ssrc", l: "SSRC", t: false, ly: "L7", d: "Synchronization Source。RTP の流れ1本ごとに付ける32ビットの識別子。", s: [RFC(3550, "RTP")], r: "自分の声と映像は別々の SSRC。SFU はこれで流れを見分けて転送する。" },
                { id: "hdr-rtp", hdr: "rtp" },
              ],
            },
            {
              id: "pc-rtcp", l: "RTCP", t: false, ly: "L7",
              d: "RTP Control Protocol。RTP と組で使い、受信の状況（失われた割合・ジッターなど）を報告し合うプロトコル。",
              s: [RFC(3550, "RTP")],
              r: "相手側の受信レポートを見て、送るビットレートを調整する。",
              rel: ["sfu-rtcp"],
            },
          ],
        },
        {
          id: "pc-srtp", l: "SRTP", t: false, ly: "TLS",
          d: "Secure RTP。RTP の中身（ペイロード）を暗号化し、パケット全体に改ざん検知の値を付ける方式。ヘッダーは暗号化しない。",
          s: [RFC(3711, "SRTP")],
          r: "WebRTC では暗号化なしの RTP は使えない。声と映像は必ず SRTP で送る。",
          c: [
            { id: "pc-dtls", l: "DTLS", ly: "TLS", r: "メディアと同じ UDP の道で DTLS のハンドシェイクをし、相手の証明書を SDP の指紋と照らし合わせる。", rel: ["pc-fpr"] },
            { id: "pc-dtlssrtp", l: "DTLS-SRTP", t: false, ly: "TLS", d: "DTLS のハンドシェイクで SRTP の鍵を決める方式。鍵がシグナリングサーバーを通らない。", s: [RFC(5764, "DTLS-SRTP")], r: "鍵は PC と SFU の間だけで決まる。SFU は復号できるので、端から端までの暗号ではない点に注意。", rel: ["sfu-dtls"] },
          ],
        },
        {
          id: "pc-udp", l: "UDP", ly: "L4",
          r: "遅れて届いた声は使えないので、再送で待たせる TCP ではなく UDP で送る。",
          c: [
            { id: "pc-be", l: "ベストエフォート", ly: "L4", r: "UDP もインターネットも届くことを保証しない。欠けはジッターバッファーやコーデックの工夫で目立たなくする。" },
            { id: "pc-bundle", l: "まとめ送り（BUNDLE）", t: false, ly: "L4", v: "1つの UDP ポートに音声・映像・RTCP", d: "音声・映像・RTCP を別々のポートに分けず、1組の UDP のアドレスとポートにまとめて流すこと。NAT を越える道が1本で済む。", s: [RFC(9143, "BUNDLE"), RFC(5761, "RTP と RTCP の多重化")], r: "ICE で見つけた道は1本だけなので、全部をそこに載せる。" },
            { id: "pc-udphdr", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけで、順番の管理や再送はしない。", s: [RFC(768, "UDP")], r: "SRTP も STUN も DTLS も、この UDP に入れて送る。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く欄。送信元と宛先の IP アドレスのほか、優先度の印（DS フィールド）が入る。", s: [RFC(791, "IPv4")], r: "DS フィールドに DSCP の EF（46）を入れると、優先して運んでほしいと伝えられる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。優先度の印はトラフィッククラスに入れる。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::10 のまま SFU まで届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。NAPT・ファイアウォール・優先制御などを1台でこなす。",
      s: [RFC(4787, "NAT の UDP の振る舞い")],
      r: "家の出口。外へ出る UDP の送信元を書き換え、戻ってくる UDP を通すかどうかを決める。",
      c: [
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "外へ出る UDP の送信元を 192.168.1.10:50000 から 203.0.113.5:61002 に書き換える。外からいきなり来た UDP は通さない。",
          c: [
            { id: "rt-mapping", l: "宛先によらない対応付け", t: false, ly: "L4", v: "192.168.1.10:50000 ⇔ 203.0.113.5:61002", d: "NAT が、同じ内側のアドレスとポートからの通信には、宛先が変わっても同じ外側のポートを使う振る舞い（Endpoint-Independent Mapping）。STUN で調べた値がほかの相手にも通じる。", s: [RFC(4787, "NAT の UDP の振る舞い")], r: "STUN サーバーへ出たときと同じ外側のポートが SFU 向けにも使われるので、サーバー再帰候補が役に立つ。", rel: ["pc-srflx"] },
            { id: "rt-timeout", l: "対応の保持時間", t: false, ly: "L4", v: "2分以上（5分以上を推奨）", d: "UDP の対応付けを、通信が途絶えてから消すまでの時間。短すぎると通話中に戻り道が消える。", s: [RFC(4787, "NAT の UDP の振る舞い")], r: "同意の確認の STUN が数秒ごとに流れるので、対応が消えない。", rel: ["pc-consent"] },
          ],
        },
        { id: "rt-spi", l: "ステートフルパケットインスペクション", ly: "L4", r: "内側から出た UDP を覚え、その返事だけを通す。IPv6 で NAPT がなくても、外から来た UDP はこれで止まる。" },
        {
          id: "rt-qos", l: "QoS", ly: "L3",
          r: "家の上り回線が混んでも、会議の声を先に送り出す。",
          c: [
            { id: "rt-class", l: "分類", tc: ["ccna"], ly: "L3", r: "宛先ポートや DSCP の印を見て、会議の声・映像と、ほかの通信を見分ける。" },
            {
              id: "rt-mark", l: "マーキング", ly: "L3",
              r: "見分けた結果を DSCP の値として IP ヘッダーに書き込む。",
              c: [
                { id: "rt-dscp", l: "DSCP", ly: "L3", v: "音声 46・映像 34", r: "IPv4 の DS フィールド（IPv6 はトラフィッククラス）の上位6ビット。" },
                { id: "rt-ef", l: "EF", ly: "L3", v: "DSCP 46", r: "WebRTC の音声に勧められる印。" },
                { id: "rt-af", l: "AF", ly: "L3", v: "AF41（DSCP 34）", r: "WebRTC の映像に勧められる印。音声よりは後回し。" },
              ],
            },
            { id: "rt-llq", l: "LLQ", ly: "L3", r: "EF の印の付いたパケットを優先キューに入れ、大きなダウンロードより先に送る。" },
          ],
        },
      ],
    },

    /* ---------------- ISP（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家から届いたパケットを、海底ケーブルと基幹回線を通って東京の IX へ送り出す。",
      c: [
        { id: "isp-cgn", l: "CGN", ly: "L4", ip: 4, r: "契約によってはプロバイダでももう一度 NAT がかかる。NAT が2段になると直接つながりにくく、TURN に頼る場面が増える。", rel: ["turn-turn"] },
        { id: "isp-be", l: "ベストエフォート", full: "ベストエフォート（インターネット）", ly: "L3", r: "インターネットは帯域を保証しない。家で付けた DSCP の印は、プロバイダの境界で無視されたり書き換えられたりすることがある。", rel: ["rt-mark"] },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "ix", l: "IX", full: "IX（インターネットエクスチェンジ）", zone: "ix", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。",
      s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "那覇のプロバイダ、大阪の会社のプロバイダ、会議サービスのネットワークがここでつながる。",
      c: [
        { id: "ix-bgp", l: "BGP", ly: "L3", r: "プロバイダと会議サービスの AS どうしが、BGP で経路を交換している。" },
        {
          id: "ix-delay", l: "遅延", tc: ["ccna"], ly: "L3",
          r: "声が相手に届くまでの時間。会話では、片道がおよそ150ミリ秒を超えると話しにくくなるとされる。",
          c: [
            { id: "ix-prop", l: "伝搬遅延", tc: ["ccna"], ly: "L2", v: "那覇〜東京 片道およそ10ミリ秒", r: "光ファイバーの中を光が進む時間（1km あたり約5マイクロ秒）。那覇から宮崎・大阪を回って東京まで約2000km。" },
            { id: "ix-queue", l: "キューイング遅延", ly: "L3", r: "混んだルーターの出口で順番を待つ時間。混み具合でばらつき、ジッターの主な原因になる。" },
          ],
        },
      ],
    },

    /* ---------------- 会議サービス（東京） ---------------- */
    {
      id: "sig", l: "シグナリング", full: "シグナリングサーバー（Web と WebSocket）", zone: "dc", col: 1, row: 0, icon: "messages", t: false,
      v4: "192.0.2.10", v6: "2001:db8:80::10",
      d: "通話の相手探しや条件のやり取り（シグナリング）を取り持つサーバー。WebRTC はシグナリングのやり方を決めておらず、サービスごとに作る。",
      s: [RFC(8825, "WebRTC の全体像")],
      r: "会議のページを返し、WebSocket で参加者を会議室にまとめ、SDP と候補を SFU に取り次ぐ。",
      c: [
        { id: "sig-cert", l: "サーバ証明書", ly: "TLS", v: "meet.example.jp", r: "HTTPS と wss:// の相手が本物の会議サービスかを、PC が証明書で確かめる。" },
        { id: "sig-room", l: "会議室", full: "会議室（ルーム）", t: false, ly: "L7", v: "meet.example.jp/r/abc-123", d: "同じ会議の参加者をまとめる単位。シグナリングサーバーが、誰が参加しているかを管理する。", s: [RFC(8825, "WebRTC の全体像")], r: "URL の会議室に、那覇と大阪の2人を入れる。" },
        { id: "sig-relay", l: "SDP と候補の中継", t: false, ly: "L7", d: "端末から受け取った SDP のオファーと ICE の候補を相手へ渡し、アンサーを返す働き。候補は見つかったものから順に送る（Trickle ICE）。", s: [RFC(9429, "JSEP"), RFC(8838, "Trickle ICE")], r: "PC の SDP を SFU へ渡し、SFU のアンサーを PC へ返す。", rel: ["pc-sdp"] },
      ],
    },
    {
      id: "turn", l: "STUN/TURN", full: "STUN/TURN サーバー", zone: "dc", col: 0, row: 1, icon: "arrows-exchange", t: false,
      v4: "192.0.2.20", v6: "2001:db8:80::20",
      d: "NAT の外から見た自分のアドレスを教え（STUN）、直接つながらないときは通信を中継する（TURN）サーバー。",
      s: [RFC(8489, "STUN"), RFC(8656, "TURN")],
      r: "那覇の PC にはアドレスを教えるだけ。UDP が通らない大阪の会社の PC には、中継役になる。",
      c: [
        {
          id: "turn-stun", l: "STUN", t: false, ly: "L4", v: "UDP 3478",
          d: "Session Traversal Utilities for NAT。端末が送った Binding リクエストに、サーバーが見た送信元のアドレスとポートを返すプロトコル。",
          s: [RFC(8489, "STUN")],
          r: "那覇の PC に「あなたは外から 203.0.113.5:61002 に見える」と教える。",
          c: [
            { id: "turn-xor", l: "XOR-MAPPED-ADDRESS", t: false, ly: "L4", v: "203.0.113.5:61002", d: "STUN の返事に入れる、外から見た送信元のアドレスとポート。途中の機器が書き換えないよう、決まった値と XOR して入れる。", s: [RFC(8489, "STUN")], r: "これがサーバー再帰候補になる。", rel: ["pc-srflx"] },
            { id: "turn-cookie", l: "STUNヘッダー", t: false, ly: "L4", d: "STUN メッセージの先頭20バイト。メッセージの種類・長さ・マジッククッキー（0x2112A442）・トランザクション ID が入る。", s: [RFC(8489, "STUN")], r: "同じ UDP ポートに RTP や DTLS も来るので、先頭の値で STUN かどうかを見分ける。", c: [{ id: "hdr-stun", hdr: "stun" }] },
          ],
        },
        {
          id: "turn-turn", l: "TURN", t: false, ly: "L4",
          d: "Traversal Using Relays around NAT。サーバーに中継用のアドレスを借り、通信をすべてサーバー経由で送るプロトコル。STUN を拡張したもの。",
          s: [RFC(8656, "TURN")],
          r: "大阪の PC と SFU の間で、TLS で届いた中身を UDP に載せ替えて中継する。",
          c: [
            { id: "turn-alloc", l: "Allocate", full: "Allocate（割り当て）", t: false, ly: "L4", v: "寿命 600秒（更新できる）", d: "TURN サーバーに中継用のアドレスとポートを割り当ててもらう要求。ユーザー名とパスワードで認証し、寿命が切れる前に Refresh で延ばす。", s: [RFC(8656, "TURN")], r: "大阪の PC が、会議サービスから渡された資格情報で申し込む。" },
            { id: "turn-relayaddr", l: "リレーアドレス", t: false, ly: "L4", v: "192.0.2.20:49170", d: "TURN サーバーが割り当てた中継用のアドレスとポート。相手からここへ届いたものを端末へ送り返す。", s: [RFC(8656, "TURN")], r: "SFU から見ると、大阪の PC はこのアドレスにいるように見える。", rel: ["pc-relay"] },
            { id: "turn-tls", l: "TURN over TLS", t: false, ly: "TLS", v: "TCP 443（標準は 5349）", d: "端末と TURN サーバーの間を TLS over TCP で結ぶ使い方。標準のポートは 5349 だが、UDP や珍しいポートを止める会社のために 443 番で待つ運用が多い。", s: [RFC(8656, "TURN")], r: "HTTPS と同じ 443 番なので、会社のファイアウォールを通れる。", rel: ["fw-udp"] },
          ],
        },
      ],
    },
    {
      id: "sfu", l: "SFU", full: "SFU（メディアサーバー）", zone: "dc", col: 1, row: 1, icon: "video", t: false,
      v4: "192.0.2.30", v6: "2001:db8:80::30",
      d: "Selective Forwarding Unit。参加者から届いた音声・映像の流れを、混ぜたり符号化し直したりせず、受け手ごとに選んで転送するメディアサーバー。",
      s: [RFC(7667, "RTP のトポロジー（3.7 Selective Forwarding Middlebox）")],
      r: "那覇の声と映像を大阪へ、大阪の声と映像を那覇へ転送する。各自は SFU へ1本送るだけでよい。",
      c: [
        { id: "sfu-ice-lite", l: "ICE Lite", t: false, ly: "L4", v: "192.0.2.30:10000（host 候補だけ）", d: "グローバルアドレスで待つサーバー向けの簡易な ICE。自分のホスト候補だけを示し、相手から来る接続性チェックに答える。", s: [RFC(8445, "ICE")], r: "SFU は NAT の外にいるので、PC からのチェックに答えるだけでよい。", rel: ["pc-check"] },
        { id: "sfu-dtls", l: "DTLS-SRTP の終端", t: false, ly: "TLS", d: "SFU が参加者ごとに DTLS-SRTP の相手役になり、届いた SRTP を復号して、送り先の鍵で暗号化し直すこと。", s: [RFC(5764, "DTLS-SRTP"), RFC(7667, "RTP のトポロジー")], r: "那覇との鍵と大阪との鍵は別。中身は SFU で一度平文になる。", rel: ["pc-dtlssrtp"] },
        {
          id: "sfu-fwd", l: "選んで転送", t: false, ly: "L7",
          d: "SFU が、どの参加者のどの流れを誰に送るかを選び、RTP をほぼそのまま転送すること。",
          s: [RFC(7667, "RTP のトポロジー")],
          r: "コーデックの中身はいじらないので、処理が軽く遅れも小さい。",
          c: [
            { id: "sfu-mcu", l: "MCU との違い", t: false, ly: "L7", d: "MCU（ミキサー）は全員の音声や映像を1本に混ぜて符号化し直して配る。SFU は混ぜずに転送し、混ぜるのは受け手の端末。", s: [RFC(7667, "RTP のトポロジー")], r: "サーバーの負担は軽いが、受け手は人数分の流れを受け取る。" },
            { id: "sfu-simulcast", l: "サイマルキャスト", t: false, ly: "L7", v: "720p・360p・180p の3本", d: "送り手が同じ映像を画質の違う複数の流れで同時に送ること。SFU は受け手の回線に合う1本を選んで転送する。", s: [RFC(8853, "サイマルキャスト")], r: "大阪の回線が細くなったら、SFU は 360p の流れに切り替えて送る。" },
          ],
        },
        {
          id: "sfu-rtcp", l: "RTCPフィードバック", t: false, ly: "L7",
          d: "受け手が RTCP で、失われたパケットの再送やキーフレームを送り手に頼む仕組み。",
          s: [RFC(4585, "RTCP フィードバック")],
          r: "欠けを見つけた受け手の頼みを、SFU が受けたり送り手に伝えたりする。",
          c: [
            { id: "sfu-nack", l: "NACK", t: false, ly: "L7", d: "Negative Acknowledgement。「この番号のパケットが届いていない」と知らせ、再送を頼む RTCP のメッセージ。", s: [RFC(4585, "RTCP フィードバック")], r: "映像の欠けは、間に合いそうなら再送してもらう。音声はふつう再送しない。" },
            { id: "sfu-pli", l: "PLI", t: false, ly: "L7", d: "Picture Loss Indication。映像が壊れて再生できないとき、キーフレームを送るよう頼む RTCP のメッセージ。", s: [RFC(4585, "RTCP フィードバック")], r: "差分だけでは直らない映像を、まるごとの1枚で立て直す。", rel: ["pc-vp8"] },
          ],
        },
      ],
    },

    /* ---------------- 相手の会社LAN（大阪） ---------------- */
    {
      id: "fw", l: "FW", full: "会社のファイアウォール", zone: "office", col: 1, row: 1, icon: "wall", t: "ファイアウォール",
      r: "会社の出口。Web 閲覧の TCP 80・443 番などだけを通し、そのほかの外向きの通信は止める。",
      c: [
        { id: "fw-udp", l: "UDP の遮断", t: false, ly: "L4", d: "ファイアウォールのルールで、外向きの UDP（DNS などを除く）をすべて捨てる設定。会社では珍しくない。", s: [RFC(8656, "TURN")], r: "STUN も ICE の UDP のチェックも通らないので、TURN over TLS に頼る。", rel: ["turn-tls"] },
        { id: "fw-napt", l: "NAPT", full: "NAPT（会社の出口）", ly: "L4", v: "10.0.0.20 → 198.51.100.7", r: "社内の PC の送信元を、会社のグローバルアドレスに書き換える。" },
      ],
    },
    {
      id: "peer", l: "相手のPC", full: "相手の PC（大阪の会社）", zone: "office", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "10.0.0.20",
      d: "会議の相手が使うノートパソコン。那覇の PC と同じく、ブラウザの WebRTC で参加する。",
      s: [RFC(8825, "WebRTC の全体像")],
      r: "那覇の声と映像を受け取って再生する。自分の声と映像は TURN を通して SFU へ送る。",
      c: [
        {
          id: "peer-jb", l: "ジッターバッファー", ly: "L7", v: "例：40〜80ミリ秒",
          r: "届く間隔のばらついた RTP を少しためてから、タイムスタンプどおりの一定の間隔で再生する。ためるほど途切れにくいが、遅れは増える。",
          rel: ["pc-rtpts"],
          c: [
            { id: "peer-jitter", l: "ジッター", ly: "L7", r: "20ミリ秒ごとに送ったパケットが、15ミリ秒後や35ミリ秒後に届くこと。キューイング遅延の変化で起きる。" },
            { id: "peer-loss", l: "パケット損失", ly: "L7", r: "間に合わなかったパケットや落ちたパケット。音声は前後から補って目立たなくし、映像は NACK や PLI で立て直す。" },
          ],
        },
        { id: "peer-relaycand", l: "リレー候補の選択", t: false, ly: "L4", v: "typ relay 192.0.2.20:49170", d: "ICE のほかの組がどれも通じず、TURN のリレー候補の組だけが通じたときに、それを選ぶこと。", s: [RFC(8445, "ICE")], r: "遠回りではないが、TURN を経由する分だけ処理が増える。同じ東京にあるので遅れはわずか。", rel: ["turn-relayaddr"] },
        { id: "peer-cc", l: "輻輳制御", ly: "L4", r: "RTCP の受信レポートなどから回線の空きを見積もり、送るビットレートを上げ下げする。UDP なので、アプリが自分でする。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "ix"],
    ["ix", "sig"], ["ix", "turn"], ["ix", "sfu"], ["sig", "sfu"], ["turn", "sfu"],
    ["ix", "fw"], ["fw", "peer"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "PC のブラウザで会議の URL（https://meet.example.jp/r/abc-123）を開く。HTTPS でシグナリングサーバーにつなぎ、証明書を確かめてページと参加用のトークンを受け取る。", path: ["pc", "rt", "isprt", "ix", "sig"], on: ["pc-meet", "pc-https", "sig-cert", "ix-bgp"] },
    { t: "カメラとマイクの使用を許可する。WebRTC が声を Opus、映像を VP8 で符号化する準備をする。", path: ["pc"], on: ["pc-webrtc", "pc-video", "pc-codec", "pc-opus", "pc-vp8", "pc-lossy"] },
    { t: "同じ TLS の接続で Upgrade: websocket を送り、101 Switching Protocols で WebSocket に切り替える。会議室に入ったことがサーバーに伝わる。", path: ["pc", "rt", "isprt", "ix", "sig"], on: ["pc-ws", "pc-upgrade", "sig-room"] },
    { t: "WebRTC が ICE の候補を集め始める。まず自分のインタフェースのアドレスがホスト候補になる。", path: ["pc"], on: ["pc-ice", "pc-cand", "pc-host"] },
    { ip: 4, t: "STUN サーバーへ UDP 3478 番で Binding リクエストを送る。ルーターの NAPT が送信元を 203.0.113.5:61002 に書き換える。", path: ["pc", "rt", "isprt", "ix", "turn"], on: ["turn-stun", "turn-cookie", "rt-napt", "rt-mapping", "pc-udp"] },
    { ip: 4, t: "STUN サーバーが XOR-MAPPED-ADDRESS で 203.0.113.5:61002 を返す。これがサーバー再帰候補になる。", path: ["turn", "ix", "isprt", "rt", "pc"], on: ["turn-xor", "pc-srflx"] },
    { ip: 6, t: "IPv6 では NAPT がなく、ホスト候補 [2001:db8:1::10]:50000 がそのまま外から見たアドレス。ただし外から来た UDP はルーターのファイアウォールが止める。", path: ["pc", "rt"], on: ["pc-host", "rt-spi", "pc-ip6hdr"] },
    { t: "念のため TURN サーバーにも Allocate を送り、リレー候補 192.0.2.20:49170 を借りておく。", path: ["pc", "rt", "isprt", "ix", "turn"], on: ["turn-turn", "turn-alloc", "pc-relay"] },
    { t: "SDP のオファー（コーデック・証明書の指紋・ICE の情報）と候補を WebSocket で送る。シグナリングサーバーが SFU に取り次ぐ。", path: ["pc", "rt", "isprt", "ix", "sig", "sfu"], on: ["pc-sdp", "pc-offer", "pc-fpr", "pc-sdpcodec", "sig-relay"] },
    { t: "SFU がアンサーを返す。Opus と VP8 に決まり、SFU の候補は 192.0.2.30:10000 のホスト候補だけ（ICE Lite）。", path: ["sfu", "sig", "ix", "isprt", "rt", "pc"], on: ["pc-offer", "sfu-ice-lite", "sig-relay"] },
    { t: "PC が SFU の候補へ STUN で接続性チェックを送る。ルーターに戻り道ができ、SFU の返事が届いて、この組が選ばれる。", path: ["pc", "rt", "isprt", "ix", "sfu", "ix", "isprt", "rt", "pc"], on: ["pc-check", "sfu-ice-lite", "rt-mapping", "rt-spi"] },
    { t: "同じ UDP の道で DTLS のハンドシェイク。SFU の証明書が SDP の指紋と合うのを確かめ、SRTP の鍵を取り出す。", path: ["pc", "rt", "isprt", "ix", "sfu"], on: ["pc-srtp", "pc-dtls", "pc-dtlssrtp", "pc-fpr", "sfu-dtls"] },
    { t: "20ミリ秒ぶんの声を Opus で符号化し、RTP ヘッダー（シーケンス番号・タイムスタンプ・SSRC）を付け、SRTP で暗号化する。音声・映像・RTCP は1つの UDP ポートにまとめる。", path: ["pc"], on: ["pc-rtp", "pc-rtphdr", "pc-rtpseq", "pc-rtpts", "pc-ssrc", "pc-srtp", "pc-bundle", "pc-udphdr"] },
    { ip: 4, t: "ルーターが会議の通信を分類し、DSCP の EF（46）を付けて優先キューから先に送る。NAPT が送信元を 203.0.113.5:61002 に書き換える。", path: ["pc", "rt", "isprt"], on: ["rt-qos", "rt-class", "rt-mark", "rt-dscp", "rt-ef", "rt-af", "rt-llq", "rt-napt", "pc-ip4hdr"] },
    { ip: 6, t: "ルーターが会議の通信を分類し、トラフィッククラスに EF（46）を付けて優先キューから先に送る。アドレスは書き換えない。", path: ["pc", "rt", "isprt"], on: ["rt-qos", "rt-class", "rt-mark", "rt-dscp", "rt-ef", "rt-af", "rt-llq", "pc-ip6hdr"] },
    { t: "プロバイダから先はベストエフォート。海底ケーブルと基幹回線を通って東京の IX へ（片道およそ10ミリ秒）。混んだルーターでは順番待ちが生じる。", path: ["isprt", "ix", "sfu"], on: ["isp-be", "pc-be", "ix-delay", "ix-prop", "ix-queue"] },
    { t: "大阪の相手も会議の URL を開き、WebSocket で同じ会議室に入る。", path: ["peer", "fw", "ix", "sig"], on: ["sig-room", "fw-napt"] },
    { t: "会社のファイアウォールが UDP を止めるので、STUN も UDP の接続性チェックも返事が来ない。", path: ["peer", "fw"], on: ["fw-udp", "pc-check"] },
    { t: "相手の PC は TCP 443 番の TLS で TURN サーバーにつなぎ、Allocate でリレーアドレス 192.0.2.20:49170 を借りる。", path: ["peer", "fw", "ix", "turn"], on: ["turn-tls", "turn-alloc", "turn-relayaddr"] },
    { t: "ICE はリレー候補の組だけが通じるのでそれを選ぶ。TURN サーバーが TLS の中身を取り出し、UDP で SFU へ中継する。", path: ["peer", "fw", "ix", "turn", "sfu"], on: ["peer-relaycand", "turn-turn", "turn-relayaddr"] },
    { t: "SFU が那覇からの SRTP を復号し、混ぜずに大阪向けの鍵で暗号化し直して転送する。映像はサイマルキャストの中から大阪の回線に合う1本を選ぶ。", path: ["sfu", "turn", "ix", "fw", "peer"], on: ["sfu-dtls", "sfu-fwd", "sfu-mcu", "sfu-simulcast", "pc-ssrc"] },
    { t: "相手の PC がジッターバッファーに少しためて、タイムスタンプどおりの間隔で声を再生する。映像は 30fps で表示する。", path: ["peer"], on: ["peer-jb", "peer-jitter", "pc-rtpts", "pc-fps"] },
    { t: "映像のパケットが欠けると、相手の PC が RTCP で NACK を送って再送を頼み、直らなければ PLI でキーフレームを求める。", path: ["peer", "fw", "ix", "turn", "sfu"], on: ["peer-loss", "pc-rtcp", "sfu-rtcp", "sfu-nack", "sfu-pli"] },
    { t: "RTCP の受信レポートから回線の空きを見積もり、那覇の PC は Opus と映像のビットレートを下げる。", path: ["sfu", "ix", "isprt", "rt", "pc"], on: ["pc-rtcp", "peer-cc", "pc-opus", "pc-fps"] },
    { t: "大阪の声も同じ道を逆にたどって那覇に届く。通話中は4〜6秒ごとに STUN で同意を確かめ、ルーターの対応も保たれる。", path: ["peer", "fw", "ix", "turn", "sfu", "ix", "isprt", "rt", "pc"], on: ["pc-consent", "rt-timeout", "pc-rtp"] },
    { t: "退出ボタンを押すと WebSocket で退出を知らせ、SFU は転送をやめる。同意の確認も止まり、ルーターの対応はやがて消える。", path: ["pc", "rt", "isprt", "ix", "sig", "sfu"], on: ["pc-ws", "sig-room", "rt-timeout"] },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    rtp: {
      title: "RTP ヘッダー", src: [RFC(3550, "RTP"), RFC(7587, "Opus の RTP ペイロード")],
      fields: [
        ["バージョン（V）", 2, "2。"],
        ["パディング（P）", 1, "末尾に詰め物があるときに 1。"],
        ["拡張（X）", 1, "固定ヘッダーの後ろにヘッダー拡張が続くときに 1。WebRTC ではよく使う。"],
        ["CSRC数（CC）", 4, "後ろに並ぶ CSRC の数。ミキサーを通らなければ 0。"],
        ["マーカー（M）", 1, "区切りの印。映像では1こまの最後のパケットで 1。"],
        ["ペイロードタイプ（PT）", 7, "中身のコーデック。SDP で決めた番号（例：111 ＝ Opus）。"],
        ["シーケンス番号", 16, "パケットごとに1ずつ増える。初めの値は乱数。抜けや入れ替わりを見つける。"],
        ["タイムスタンプ", 32, "中身を取り込んだ時刻。Opus は 48000Hz の刻みで、20ミリ秒ごとに 960 増える。"],
        ["SSRC", 32, "流れ1本ごとの識別子。声と映像で別の値。"],
        ["CSRCリスト", 0, "ミキサーが混ぜたときの元の送り手の SSRC（32ビット×CC 個）。SFU は混ぜないのでふつう空。"],
      ],
    },
    stun: {
      title: "STUN ヘッダー", src: [RFC(8489, "STUN")],
      fields: [
        ["先頭の2ビット", 2, "必ず 00。同じポートに来る RTP（先頭が 10）や DTLS と見分ける手がかり。"],
        ["メッセージタイプ", 14, "種類。Binding リクエストは 0x0001、成功の返事は 0x0101。"],
        ["メッセージ長", 16, "ヘッダー20バイトを除いた属性の長さ（バイト）。"],
        ["マジッククッキー", 32, "固定値 0x2112A442。XOR-MAPPED-ADDRESS の XOR にも使う。"],
        ["トランザクションID", 96, "要求と返事を結び付ける乱数。"],
        ["属性", 0, "XOR-MAPPED-ADDRESS・USERNAME・MESSAGE-INTEGRITY など（型・長さ・値の並び）。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "PC の 50000（NAPT のあとは 61002）。"], ["宛先ポート", 16, "SFU の 10000（STUN サーバーなら 3478）。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4"), RFC(8837, "WebRTC の DSCP")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP", 6, "優先度の印。WebRTC の音声は EF（46）、映像は AF41（34）など。"], ["ECN", 2, "混雑の通知に使う。"],
        ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "SFU の 192.0.2.30。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6"), RFC(8837, "WebRTC の DSCP")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "上位6ビットが DSCP。音声は EF（46）。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "SFU の 2001:db8:80::30。"],
      ],
    },
  },
};
