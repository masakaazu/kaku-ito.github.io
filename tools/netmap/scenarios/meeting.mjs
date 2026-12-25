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
    RFC(7742, "WebRTC の映像"), RFC(8837, "WebRTC の DSCP"), RFC(8827, "WebRTC のセキュリティ"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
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
          id: "pc-audio", l: "音声の前処理", t: false, ly: "L7",
          d: "マイクで拾った音を、符号化の前に聞き取りやすく整える処理。エコーの除去や音量の調整などを、ブラウザが自動でする。",
          s: [RFC(7874, "WebRTC の音声"), { label: "W3C「Media Capture and Streams」（echoCancellation・autoGainControl・noiseSuppression）", href: "https://www.w3.org/TR/mediacapture-streams/" }],
          r: "マイクの音をデジタルの値にし、相手が聞きやすい音にしてから Opus に渡す。",
          c: [
            { id: "pc-sample", l: "標本化", ly: "L7", v: "48kHz（1秒に48000回）", r: "マイクの音を1秒に48000回の値にする。Opus の RTP タイムスタンプもこの刻みで進む。", rel: ["pc-rtpts"] },
            { id: "pc-quant", l: "量子化", ly: "L7", v: "16ビット", r: "取り出した値を 65536 段階の整数にする。このままでは1チャンネルで 768kbit/s もあるので、Opus で小さくする。", rel: ["pc-opus"] },
            { id: "pc-aec", l: "エコーキャンセル", full: "エコーキャンセル（AEC）", t: false, ly: "L7", d: "スピーカーから出た相手の声がマイクに回り込み、相手に送り返されるのを、スピーカーに送った音をもとに推定して取り除く処理（Acoustic Echo Cancellation）。", s: [RFC(7874, "WebRTC の音声"), { label: "W3C「Media Capture and Streams」", href: "https://www.w3.org/TR/mediacapture-streams/" }], r: "那覇の PC のスピーカーで流した大阪の声を、マイクの音から引く。これがないと大阪の人に自分の声が遅れて返って聞こえる。" },
            { id: "pc-ns", l: "ノイズ抑制", t: false, ly: "L7", d: "マイクの音から、空調やキーボードの音などの定常的な雑音を推定して小さくする処理。ブラウザでは noiseSuppression の設定で切り替えられる。", s: [{ label: "W3C「Media Capture and Streams」（noiseSuppression）", href: "https://www.w3.org/TR/mediacapture-streams/" }], r: "雑音を減らしてから符号化するので、少ないビットレートでも声が聞き取りやすい。" },
            { id: "pc-agc", l: "自動利得制御", full: "自動利得制御（AGC）", t: false, ly: "L7", d: "マイクの入力の大きさを見て、声が一定の大きさになるよう増幅の度合いを自動で変える処理（Automatic Gain Control）。RFC 7874 はソフトウェアの端末に使うことを勧めている。", s: [RFC(7874, "WebRTC の音声")], r: "マイクから離れて話しても、相手にほぼ同じ大きさで届く。" },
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
            { id: "pc-ping", l: "Ping と Pong", full: "Ping と Pong（WebSocket）", t: false, ly: "L7", d: "WebSocket の制御フレーム。Ping を受けた側は同じ中身の Pong を返す。接続が生きているかを確かめたり、途中の機器に接続を保たせたりするのに使える。", s: [RFC(6455, "WebSocket")], r: "会議の間、シグナリングの接続が切れていないかを定期的に確かめる。" },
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
              c: [
                { id: "pc-sha256", l: "SHA-256", ly: "TLS", v: "32バイト（16進で64文字）", r: "証明書のハッシュ値の計算に使う。指紋は32バイトを1バイトずつ16進で並べた値になる。" },
              ],
            },
            { id: "pc-sdpcodec", l: "コーデックの取り決め", t: false, ly: "L7", v: "a=rtpmap:111 opus/48000/2", d: "SDP に、RTP のペイロードタイプ番号とコーデック名・クロックの対応を並べること。アンサーで両方が使える組が決まる。", s: [RFC(8866, "SDP")], r: "111 番は Opus、というように番号を決め、RTP ヘッダーの PT に入れる。", rel: ["hdr-rtp"] },
            { id: "pc-mline", l: "メディア記述", full: "メディア記述（m= 行）", t: false, ly: "L7", v: "m=audio 9 UDP/TLS/RTP/SAVPF 111", d: "SDP で、メディア1本ごとに書く行。種類（audio・video）・ポート・運び方・ペイロードタイプの番号を並べ、その下の a= 行で細かい条件を足す。", s: [RFC(8866, "SDP"), RFC(5764, "DTLS-SRTP"), RFC(8840, "Trickle ICE の SDP")], r: "音声と映像で1行ずつ。UDP/TLS/RTP/SAVPF は DTLS-SRTP で守った RTP と RTCP フィードバックの意味。ポートの 9 は仮の値で、実際の宛先は ICE で決める。" },
            { id: "pc-iceufrag", l: "ICE の資格情報", t: false, ly: "L4", v: "a=ice-ufrag:F7gI / a=ice-pwd:…", d: "SDP に書く、ICE 用の短いユーザー名とパスワード。接続性チェックの STUN にこれで MESSAGE-INTEGRITY を付け、シグナリングで話した相手からのチェックだと確かめる。", s: [RFC(8839, "ICE の SDP"), RFC(8445, "ICE")], r: "知らない第三者が送った STUN では組が選ばれない。", rel: ["pc-check"] },
            { id: "pc-setup", l: "DTLS の役割", full: "DTLS の役割（a=setup）", t: false, ly: "TLS", v: "オファー actpass → アンサー passive（例）", d: "DTLS でどちらがクライアント（ハンドシェイクを始める側）になるかを SDP で決める行。オファーはどちらでもよい actpass を書き、アンサーで active か passive を選ぶ。", s: [RFC(8842, "DTLS の SDP")], r: "ここでは SFU が passive を選び、PC が DTLS のクライアントとして ClientHello を送る。", rel: ["pc-dtls"] },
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
                { id: "pc-mdns", l: "mDNS 候補", t: false, ly: "L4", v: "3f1c…e2.local:50000", d: "ホスト候補の私設 IP アドレスを、その都度作る乱数の名前（〜.local）に置き換えて相手に渡すやり方。マルチキャスト DNS で名前を引けるのは同じ LAN の中だけ。", s: [{ label: "IETF draft-ietf-mmusic-mdns-ice-candidates（Using Multicast DNS to protect privacy when exposing ICE candidates）", href: "https://datatracker.ietf.org/doc/draft-ietf-mmusic-mdns-ice-candidates/" }], r: "カメラやマイクの許可がないページでは、多くのブラウザが家の中のアドレスをこの名前で隠す。このシナリオは許可済みなので、そのままのアドレスを送る。", rel: ["pc-host"] },
                { id: "pc-prio", l: "候補の優先度", t: false, ly: "L4", v: "host 2130706431", d: "候補ごとに付ける32ビットの数。2^24×種類の好み＋2^8×局所の好み＋（256−コンポーネント番号）で計算し、大きいほど先に試す。種類の好みは host 126・srflx 100・relay 0 が勧められている。", s: [RFC(8445, "ICE")], r: "直接の host や srflx の組を先に試し、遠回りの relay は最後にする。" },
              ],
            },
            { id: "pc-role", l: "制御役", full: "制御役（controlling）", t: false, ly: "L4", d: "ICE で、どの候補の組を使うかを最後に決める（指名する）側。相手が ICE Lite なら、フル実装の側が必ず制御役になる。", s: [RFC(8445, "ICE")], r: "SFU は ICE Lite なので、PC が制御役になって組を指名する。", rel: ["sfu-ice-lite"] },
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
            { id: "pc-res", l: "解像度", ly: "L7", v: "1280×720（720p）", r: "カメラの画を何画素で送るか。サイマルキャストでは同じ映像を 720p・360p・180p の3通りで送る。", rel: ["sfu-simulcast"] },
            { id: "pc-bitrate", l: "ビットレート", ly: "L7", v: "音声 約32kbit/s・映像 約1.5Mbit/s（例）", r: "帯域推定の結果に合わせて、コーデックが1秒あたりのビット数を上げ下げする。", rel: ["sfu-bwe"] },
            { id: "pc-interframe", l: "フレーム間予測", ly: "L7", r: "VP8 も H.264 も、前のこまとの違い（動いた部分）だけを送って小さくする。そのため1つ欠けると後ろのこまも崩れる。", rel: ["sfu-pli"] },
            { id: "pc-keyframe", l: "キーフレーム", t: false, ly: "L7", d: "ほかのこまを参照せず、それだけで1枚の画を作れるこま。サイズは大きいが、ここから復号をやり直せる。", s: [RFC(7741, "VP8 の RTP ペイロード")], r: "映像を送り始めたときと、受け手から PLI が来たときに送る。", rel: ["sfu-pli"] },
            { id: "pc-dtx", l: "無音時の送信停止", full: "無音時の送信停止（DTX）", t: false, ly: "L7", d: "話していない間はビットレートを大きく下げ、ほとんどパケットを送らないようにする Opus の働き（Discontinuous Transmission）。", s: [RFC(6716, "Opus"), RFC(7587, "Opus の RTP ペイロード")], r: "黙っている間の帯域を減らす。受け手が DTX を望むかは SDP の usedtx で伝える。" },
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
                { id: "pc-hdrext", l: "RTP ヘッダー拡張", t: false, ly: "L7", v: "音声レベル・送信の通し番号など", d: "RTP の固定ヘッダーの後ろに、追加の情報を小さな要素で入れる仕組み。どの番号で何を入れるかは SDP の a=extmap で決める。", s: [RFC(8285, "RTP ヘッダー拡張")], r: "声の大きさやトランスポート全体の通し番号を入れ、SFU の話者の検出や帯域推定に使う。", rel: ["sfu-speaker", "sfu-twcc"] },
                { id: "hdr-rtp", hdr: "rtp" },
              ],
            },
            { id: "pc-rtx", l: "再送用の流れ", full: "再送用の流れ（RTX）", t: false, ly: "L7", d: "NACK で頼まれたパケットを、元の流れとは別の SSRC とペイロードタイプで送り直すやり方。元のシーケンス番号は中身の先頭2バイト（OSN）に入れる。", s: [RFC(4588, "RTP の再送ペイロード")], r: "映像の再送はこの流れで送る。元の流れの番号や損失の統計を乱さない。", rel: ["sfu-nack"] },
            {
              id: "pc-rtcp", l: "RTCP", t: false, ly: "L7",
              d: "RTP Control Protocol。RTP と組で使い、受信の状況（失われた割合・ジッターなど）を報告し合うプロトコル。",
              s: [RFC(3550, "RTP")],
              r: "相手側の受信レポートを見て、送るビットレートを調整する。",
              rel: ["sfu-rtcp"],
              c: [
                { id: "pc-sr", l: "送信者レポート", full: "送信者レポート（SR）", t: false, ly: "L7", d: "送り手が定期的に送る RTCP の報告。送ったパケット数とバイト数、その時点の NTP 形式の時刻と RTP タイムスタンプの対応を入れる。", s: [RFC(3550, "RTP")], r: "受け手はこの時刻の対応で、別々の SSRC の声と映像を同じ時刻にそろえる。", rel: ["pc-lipsync"] },
                { id: "pc-rr", l: "受信者レポート", full: "受信者レポート（RR）", t: false, ly: "L7", d: "受け手が送る RTCP の報告。失われた割合・累計の損失数・受け取った最大の番号・ジッター・最後に受けた SR の時刻（LSR）とそこからの経過（DLSR）を入れる。", s: [RFC(3550, "RTP")], r: "送り手は LSR と DLSR から往復時間を計算し、損失の割合と合わせて送り方を決める。", rel: ["ix-rtt", "peer-cc"] },
                { id: "pc-lipsync", l: "リップシンク", t: false, ly: "L7", d: "別々の RTP の流れで届いた音声と映像を、口の動きと声がずれないよう同じ時刻にそろえて再生すること。RTCP の SR の時刻の対応を使う。", s: [RFC(3550, "RTP")], r: "大阪の PC で、那覇の声（Opus）と映像（VP8）のずれを小さくする。", rel: ["pc-sr"] },
              ],
            },
          ],
        },
        {
          id: "pc-srtp", l: "SRTP", t: false, ly: "TLS",
          d: "Secure RTP。RTP の中身（ペイロード）を暗号化し、パケット全体に改ざん検知の値を付ける方式。ヘッダーは暗号化しない。",
          s: [RFC(3711, "SRTP")],
          r: "WebRTC では暗号化なしの RTP は使えない。声と映像は必ず SRTP で送る。",
          c: [
            {
              id: "pc-dtls", l: "DTLS", ly: "TLS", r: "メディアと同じ UDP の道で DTLS のハンドシェイクをし、相手の証明書を SDP の指紋と照らし合わせる。", rel: ["pc-fpr", "pc-setup"],
              c: [
                { id: "pc-selfsign", l: "自己署名証明書", t: false, ly: "TLS", d: "認証局（CA）ではなく、自分の秘密鍵で自分の公開鍵に署名した証明書。DTLS-SRTP では、その場で作った自己署名の証明書でよく、本物かどうかは SDP で受け取った指紋で確かめる。", s: [RFC(5763, "DTLS-SRTP の枠組み"), RFC(8122, "SDP の証明書の指紋")], r: "WebRTC のブラウザは認証局の証明書を使わず、その場で作った自己署名の証明書で DTLS をする。本物かどうかは SDP の指紋で確かめる。", rel: ["pc-fpr"] },
                { id: "pc-ecdh", l: "ECDH", ly: "TLS", v: "TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256", r: "毎回使い捨ての鍵で ECDHE をして共通の秘密を決める。WebRTC（RFC 8827）はこの暗号スイートを必ず使えることを求めている。" },
                { id: "pc-pfs", l: "前方秘匿性", ly: "TLS", r: "使い捨ての鍵で決めるので、あとで証明書の秘密鍵が漏れても、録られていた会議の音声は解読できない。" },
                { id: "pc-usesrtp", l: "use_srtp 拡張", t: false, ly: "TLS", v: "SRTP_AES128_CM_HMAC_SHA1_80 など", d: "DTLS のハンドシェイクで、使える SRTP の暗号方式の一覧を送り、相手が1つを選んで返す拡張。", s: [RFC(5764, "DTLS-SRTP")], r: "PC が ClientHello で候補を示し、SFU が ServerHello で1つ選ぶ。", rel: ["pc-srtpsuite"] },
                { id: "pc-exporter", l: "鍵の取り出し", full: "鍵の取り出し（エクスポーター）", t: false, ly: "TLS", v: "ラベル EXTRACTOR-dtls_srtp", d: "TLS や DTLS のハンドシェイクで決めた秘密から、ほかの用途の鍵の材料を取り出す仕組み。", s: [RFC(5705, "鍵の材料のエクスポーター"), RFC(5764, "DTLS-SRTP")], r: "取り出した材料を分けて、向きごと（PC→SFU と SFU→PC）の SRTP のマスター鍵とソルトにする。" },
              ],
            },
            { id: "pc-dtlssrtp", l: "DTLS-SRTP", t: false, ly: "TLS", d: "DTLS のハンドシェイクで SRTP の鍵を決める方式。鍵がシグナリングサーバーを通らない。", s: [RFC(5764, "DTLS-SRTP")], r: "鍵は PC と SFU の間だけで決まる。SFU は復号できるので、端から端までの暗号ではない点に注意。", rel: ["sfu-dtls"] },
            {
              id: "pc-srtpsuite", l: "SRTP の暗号方式", t: false, ly: "TLS", v: "AES_CM_128_HMAC_SHA1_80",
              d: "SRTP で使う暗号と改ざん検知の組み合わせ。AES のカウンタモードで中身を暗号化し、HMAC-SHA1 の80ビットの認証タグを付けるものが基本。AES-GCM の組もある。",
              s: [RFC(3711, "SRTP"), RFC(5764, "DTLS-SRTP"), RFC(7714, "SRTP の AES-GCM")],
              r: "DTLS の use_srtp で決めた方式で、声と映像のパケットを1つずつ守る。",
              c: [
                { id: "pc-aes", l: "AES", ly: "TLS", v: "鍵 128ビット", r: "SRTP の中身（ペイロード）を暗号化する共通鍵の暗号。" },
                { id: "pc-ctr", l: "CTR モード", ly: "TLS", r: "SSRC とパケットの番号から作るカウンタを AES で暗号化し、中身と XOR する。パケットごとに鍵ストリームが変わり、詰め物も要らない。" },
                { id: "pc-hmac", l: "HMAC", ly: "TLS", v: "HMAC-SHA1 の先頭80ビット", r: "RTP ヘッダーと暗号化した中身に HMAC をかけ、認証タグとしてパケットの末尾に付ける。書き換えられたパケットは捨てる。" },
              ],
            },
            { id: "pc-replay", l: "リプレイ防止", ly: "TLS", r: "SRTP の受け手は受け取ったパケットの番号を覚え、同じ番号の2度目は捨てる（リプレイリスト）。" },
            { id: "pc-srtcp", l: "SRTCP", t: false, ly: "TLS", d: "Secure RTCP。RTCP を守る方式。改ざん検知の値を必ず付け、中身もふつう暗号化する。", s: [RFC(3711, "SRTP")], r: "受信レポートや NACK も、SRTP と同じ鍵の元から作った鍵で守る。", rel: ["pc-rtcp"] },
          ],
        },
        {
          id: "pc-udp", l: "UDP", ly: "L4",
          r: "遅れて届いた声は使えないので、再送で待たせる TCP ではなく UDP で送る。",
          c: [
            { id: "pc-be", l: "ベストエフォート", ly: "L4", r: "UDP もインターネットも届くことを保証しない。欠けはジッターバッファーやコーデックの工夫で目立たなくする。" },
            { id: "pc-bundle", l: "まとめ送り（BUNDLE）", t: false, ly: "L4", v: "1つの UDP ポートに音声・映像・RTCP", d: "音声・映像・RTCP を別々のポートに分けず、1組の UDP のアドレスとポートにまとめて流すこと。NAT を越える道が1本で済む。", s: [RFC(9143, "BUNDLE"), RFC(5761, "RTP と RTCP の多重化")], r: "ICE で見つけた道は1本だけなので、全部をそこに載せる。" },
            { id: "pc-mtu", l: "MTU", ly: "L3", v: "1500バイト（イーサネット）", r: "映像の1こまは大きいので、IP パケットが MTU を超えないよう複数の RTP パケットに分ける（最後のパケットでマーカーが 1）。IP で分割すると、断片が1つ欠けただけで全体が失われる。", rel: ["hdr-rtp"] },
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
                { id: "rt-ef", l: "EF", ly: "L3", v: "DSCP 46", r: "RFC 8837 で、優先度を中以上にした WebRTC の音声に勧められる印（既定の優先度では DF＝0）。" },
                { id: "rt-af", l: "AF", ly: "L3", v: "AF41（DSCP 34）", r: "RFC 8837 で、優先度を高くした WebRTC の対話の映像に勧められる印。音声よりは後回し。" },
              ],
            },
            {
              id: "rt-llq", l: "LLQ", ly: "L3", r: "EF の印の付いたパケットを優先キューに入れ、大きなダウンロードより先に送る。",
              c: [
                { id: "rt-pq", l: "PQ", ly: "L3", r: "EF の声のパケットは厳密な優先のキューへ。LLQ では優先キューに帯域の上限を決め、ほかのキューが止まりきらないようにする。" },
                { id: "rt-cbwfq", l: "CBWFQ", ly: "L3", r: "優先キュー以外は、クラスごとのキューに分けて最低の帯域を保証する。AF41 の映像にも枠を取る。" },
              ],
            },
            { id: "rt-shape", l: "シェーピング", ly: "L3", v: "契約の上り速度より少し低く", r: "ルーターの送り出しを回線より少し遅い速さに抑え、待ちがプロバイダ側ではなく自分のキューで起きるようにする。そうすると家の中の優先制御が効く。" },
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
        {
          id: "isp-be", l: "ベストエフォート", full: "ベストエフォート（インターネット）", ly: "L3", r: "インターネットは帯域を保証しない。家で付けた DSCP の印は、プロバイダの境界で無視されたり書き換えられたりすることがある。", rel: ["rt-mark"],
          c: [
            { id: "isp-cong", l: "輻輳", ly: "L3", r: "夜など利用者が増えると、プロバイダや基幹回線の出口で輻輳が起き、遅延・ジッター・パケット損失が増える。", rel: ["ix-queue", "peer-loss"] },
          ],
        },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "ix", l: "IX", full: "IX（インターネットエクスチェンジ）", zone: "ix", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。",
      s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "那覇のプロバイダ、大阪の会社のプロバイダ、会議サービスのネットワークがここでつながる。",
      c: [
        {
          id: "ix-bgp", l: "BGP", ly: "L3", r: "プロバイダと会議サービスの AS どうしが、BGP で経路を交換している。",
          c: [
            { id: "ix-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", v: "AS 64500（文書用の番号）", d: "Autonomous System。1つの運用方針で管理されるネットワークの集まりで、BGP で互いにつながる単位。AS 番号で見分ける。", s: [{ label: "JPNIC「インターネット用語1分解説：AS」", href: "https://www.nic.ad.jp/ja/basics/terms/as.html" }, RFC(5398, "文書用の AS 番号")], r: "那覇のプロバイダ、大阪の会社のプロバイダ、会議サービスがそれぞれ AS で、IX で経路を交換する。" },
          ],
        },
        {
          id: "ix-delay", l: "遅延", tc: ["ccna"], ly: "L3",
          r: "声が相手に届くまでの時間。会話では、片道がおよそ150ミリ秒を超えると話しにくくなるとされる。",
          c: [
            { id: "ix-prop", l: "伝搬遅延", tc: ["ccna"], ly: "L2", v: "那覇〜東京 片道およそ10ミリ秒", r: "光ファイバーの中を光が進む時間（1km あたり約5マイクロ秒）。那覇から宮崎・大阪を回って東京まで約2000km。" },
            { id: "ix-queue", l: "キューイング遅延", ly: "L3", r: "混んだルーターの出口で順番を待つ時間。混み具合でばらつき、ジッターの主な原因になる。" },
            { id: "ix-serial", l: "シリアライゼーション遅延", ly: "L2", v: "1200バイトを上り10Mbit/sで約1ミリ秒", r: "回線が細いほど大きい。家の上りでは、大きなパケットの後ろに声のパケットが並ぶと待たされる。", rel: ["rt-llq"] },
            { id: "ix-rtt", l: "RTT", ly: "L4", v: "那覇〜東京 往復およそ20〜30ミリ秒（例）", r: "RTCP の受信レポートから送り手が計算する。NACK の再送が再生に間に合うかの判断にも使う。", rel: ["pc-rr", "sfu-nack"] },
            { id: "ix-g114", l: "遅延の目安", full: "遅延の目安（ITU-T G.114）", t: false, ly: "L7", v: "片道150ミリ秒くらいまで", d: "電話や会議の片道の遅延についての ITU-T の勧告。400ミリ秒を超えないよう勧め、150ミリ秒くらいまでならほとんどの会話で気にならないとされる。", s: [{ label: "ITU-T G.114「One-way transmission time」", href: "https://www.itu.int/rec/T-REC-G.114" }], r: "那覇〜東京〜大阪の伝搬は片道20ミリ秒ほど。符号化やジッターバッファーの時間を足しても目安に収まる。" },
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
        {
          id: "sig-room", l: "会議室", full: "会議室（ルーム）", t: false, ly: "L7", v: "meet.example.jp/r/abc-123", d: "同じ会議の参加者をまとめる単位。シグナリングサーバーが、誰が参加しているかを管理する。", s: [RFC(8825, "WebRTC の全体像")], r: "URL の会議室に、那覇と大阪の2人を入れる。",
          c: [
            { id: "sig-jwt", l: "JWT", ly: "L7", v: "参加用のトークン（有効期限つき）", r: "最初の HTTPS で受け取ったトークンを WebSocket で示し、会議室に入る権利を確かめてもらう。署名があるので書き換えられない。" },
          ],
        },
        {
          id: "sig-relay", l: "SDP と候補の中継", t: false, ly: "L7", d: "端末から受け取った SDP のオファーと ICE の候補を相手へ渡し、アンサーを返す働き。", s: [RFC(9429, "JSEP")], r: "PC の SDP を SFU へ渡し、SFU のアンサーを PC へ返す。", rel: ["pc-sdp"],
          c: [
            { id: "sig-trickle", l: "Trickle ICE", t: false, ly: "L4", d: "ICE の候補を全部集め終わるのを待たず、見つけたものから順にシグナリングで送るやり方。つながるまでの時間が短くなる。", s: [RFC(8838, "Trickle ICE")], r: "ホスト候補はすぐ、サーバー再帰候補は STUN の返事が来てから、と追いかけて送る。", rel: ["pc-cand"] },
          ],
        },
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
            {
              id: "turn-alloc", l: "Allocate", full: "Allocate（割り当て）", t: false, ly: "L4", v: "寿命 600秒（更新できる）", d: "TURN サーバーに中継用のアドレスとポートを割り当ててもらう要求。ユーザー名とパスワードで認証し、寿命が切れる前に Refresh で延ばす。", s: [RFC(8656, "TURN")], r: "大阪の PC が、会議サービスから渡された資格情報で申し込む。",
              c: [
                { id: "turn-ltc", l: "長期資格情報", full: "長期資格情報（long-term credential）", t: false, ly: "L4", d: "STUN・TURN の認証のやり方。最初の要求に 401 と REALM・NONCE が返り、ユーザー名とパスワードから作った鍵で MESSAGE-INTEGRITY を付けて送り直す。パスワードそのものは流れない。", s: [RFC(8489, "STUN")], r: "会議サービスから渡されたユーザー名とパスワードで、知らない人に中継を使わせない。" },
                { id: "turn-nonce", l: "NONCE", t: false, ly: "L4", d: "サーバーが 401 の返事に入れる値。クライアントは次の要求にこれを入れて送る。古くなった NONCE の要求は 438（Stale Nonce）で断られる。", s: [RFC(8489, "STUN")], r: "盗み見た要求をそのまま送り直されても、いつまでも使えるわけではない。", rel: ["turn-ltc"] },
              ],
            },
            { id: "turn-perm", l: "許可", full: "許可（CreatePermission）", t: false, ly: "L4", v: "寿命 300秒", d: "TURN サーバーに、どの相手の IP アドレスからのデータを中継してよいかを登録する要求。許可のない相手から届いたものは捨てる。", s: [RFC(8656, "TURN")], r: "大阪の PC は SFU の 192.0.2.30 を許可に入れる。" },
            { id: "turn-chan", l: "ChannelData", t: false, ly: "L4", v: "チャネル番号 0x4000〜0x4FFF", d: "ChannelBind で相手ごとに番号を決め、そのあとのデータを4バイトの小さなヘッダーで送るやり方。毎回 Send の要求で包むより上乗せが少ない。", s: [RFC(8656, "TURN")], r: "大阪の声と映像のパケットを、少ない上乗せで中継する。" },
            { id: "turn-relayaddr", l: "リレーアドレス", t: false, ly: "L4", v: "192.0.2.20:49170", d: "TURN サーバーが割り当てた中継用のアドレスとポート。相手からここへ届いたものを端末へ送り返す。", s: [RFC(8656, "TURN")], r: "SFU から見ると、大阪の PC はこのアドレスにいるように見える。", rel: ["pc-relay"] },
            {
              id: "turn-tls", l: "TURN over TLS", t: false, ly: "TLS", v: "TCP 443（標準は 5349）", d: "端末と TURN サーバーの間を TLS over TCP で結ぶ使い方。標準のポートは 5349 だが、UDP や珍しいポートを止める会社のために 443 番で待つ運用が多い。", s: [RFC(8656, "TURN")], r: "HTTPS と同じ 443 番なので、会社のファイアウォールを通れる。", rel: ["fw-udp"],
              c: [
                { id: "turn-hol", l: "ヘッドオブラインブロッキング", ly: "L4", r: "TLS は TCP の上なので、1つ欠けると再送が届くまで後ろの声も渡されない。UDP より途切れやすいのが TURN over TLS の弱み。" },
              ],
            },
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
            { id: "sfu-svc", l: "SVC", full: "SVC（階層的な符号化）", t: false, ly: "L7", d: "1本の映像を、基本の層と、解像度やこま数を上げる追加の層に分けて符号化するやり方。中継する側は層を間引くだけで画質を下げられる。VP9 などが対応する。", s: [RFC(9628, "VP9 の RTP ペイロード")], r: "サイマルキャストの代わりになる方法。このシナリオでは VP8 のサイマルキャストを使う。", rel: ["sfu-simulcast"] },
            { id: "sfu-speaker", l: "話者の検出", t: false, ly: "L7", d: "送り手が RTP ヘッダー拡張に声の大きさ（と声があるかの印）を入れ、中継する側がそれを見て誰が話しているかを知るやり方。", s: [RFC(6464, "音声レベルのヘッダー拡張")], r: "SFU は話している人を見つけ、その人の映像を高い画質の流れで送る。", rel: ["pc-hdrext"] },
            { id: "sfu-simulcast", l: "サイマルキャスト", t: false, ly: "L7", v: "720p・360p・180p の3本", d: "送り手が同じ映像を画質の違う複数の流れで同時に送ること。SFU は受け手の回線に合う1本を選んで転送する。", s: [RFC(8853, "サイマルキャスト")], r: "大阪の回線が細くなったら、SFU は 360p の流れに切り替えて送る。" },
          ],
        },
        {
          id: "sfu-bwe", l: "帯域推定", t: false, ly: "L4",
          d: "受け取ったパケットの届く間隔の変化や損失から、いま使える帯域を見積もること。遅延が増え始めたら混み始めたと見て、送る量を減らす。",
          s: [{ label: "IETF draft-ietf-rmcat-gcc（A Google Congestion Control Algorithm for Real-Time Communication）", href: "https://datatracker.ietf.org/doc/draft-ietf-rmcat-gcc/" }],
          r: "SFU は受け手ごとの空きを見積もり、サイマルキャストのどの流れを送るかを決める。送り手のビットレートを決める手がかりにもなる。",
          rel: ["peer-cc", "pc-bitrate"],
          c: [
            { id: "sfu-gcc", l: "遅延にもとづく推定", full: "遅延にもとづく推定（GCC）", t: false, ly: "L4", d: "Google Congestion Control の考え方。パケットの届く間隔が送った間隔より広がっていく（どこかのキューがたまっている）と輻輳と見て送る量を減らし、損失の割合も合わせて見る。", s: [{ label: "IETF draft-ietf-rmcat-gcc", href: "https://datatracker.ietf.org/doc/draft-ietf-rmcat-gcc/" }], r: "パケットが捨てられる前の、遅延が増え始めた段階で手を打てる。", rel: ["ix-queue"] },
            { id: "sfu-twcc", l: "トランスポート全体のフィードバック", full: "トランスポート全体のフィードバック（transport-cc）", t: false, ly: "L4", d: "送り手が全部の RTP パケットに通し番号をヘッダー拡張で付け、受け手が各パケットの届いた時刻を RTCP で返す仕組み。推定は送り手がする。", s: [{ label: "IETF draft-holmer-rmcat-transport-wide-cc-extensions（RTP Extensions for Transport-wide Congestion Control）", href: "https://datatracker.ietf.org/doc/draft-holmer-rmcat-transport-wide-cc-extensions/" }], r: "SFU は那覇から届いたパケットの時刻を返し、那覇の PC が自分の上りの空きを見積もる。", rel: ["pc-hdrext"] },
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
            {
              id: "peer-loss", l: "パケット損失", ly: "L7", r: "間に合わなかったパケットや落ちたパケット。音声は FEC や補う音で目立たなくし、映像は NACK や PLI で立て直す。",
              c: [
                { id: "peer-fec", l: "FEC", full: "FEC（前方誤り訂正）", t: false, ly: "L7", d: "あらかじめ冗長なデータを足して送り、一部が失われても再送を待たずに受け手が元に戻せるようにするやり方。Opus は前のこまの声を低い音質で次のパケットに入れて運べる（インバンド FEC）。", s: [RFC(6716, "Opus"), RFC(8627, "FlexFEC")], r: "再送が間に合わない声の損失に効く。損失が多いと伝わると、那覇の Opus が FEC を入れ始める。" },
                { id: "peer-plc", l: "パケットロスの隠蔽", full: "パケットロスの隠蔽（PLC）", t: false, ly: "L7", d: "失われたパケットの部分を、直前の音から推測して作った音で埋め、途切れを目立たなくする受け手の処理（Packet Loss Concealment）。", s: [RFC(6716, "Opus")], r: "FEC でも戻らなかった20ミリ秒ぶんを、それらしい音でつなぐ。長く続くと音がこもったり途切れたりする。" },
              ],
            },
          ],
        },
        { id: "peer-relaycand", l: "リレー候補の選択", t: false, ly: "L4", v: "typ relay 192.0.2.20:49170", d: "ICE のほかの組がどれも通じず、TURN のリレー候補の組だけが通じたときに、それを選ぶこと。", s: [RFC(8445, "ICE")], r: "遠回りではないが、TURN を経由する分だけ処理が増える。同じ東京にあるので遅れはわずか。", rel: ["turn-relayaddr"] },
        { id: "peer-cc", l: "輻輳制御", ly: "L4", r: "RTCP の受信レポートなどから回線の空きを見積もり、送るビットレートを上げ下げする。UDP なので、アプリが自分でする。", rel: ["sfu-bwe"] },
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
    { t: "マイクの音を 48kHz・16ビットでデジタルにし、エコーキャンセル・ノイズ抑制・自動利得制御で整える。カメラの映像は 720p・30fps で取り込む。", path: ["pc"], on: ["pc-audio", "pc-sample", "pc-quant", "pc-aec", "pc-ns", "pc-agc", "pc-res", "pc-fps"] },
    { t: "同じ TLS の接続で Upgrade: websocket を送り、101 Switching Protocols で WebSocket に切り替える。会議室に入ったことがサーバーに伝わる。", path: ["pc", "rt", "isprt", "ix", "sig"], on: ["pc-ws", "pc-upgrade", "sig-room", "sig-jwt"] },
    { t: "WebRTC が ICE の候補を集め始める。まず自分のインタフェースのアドレスがホスト候補になり、種類に応じた優先度を付ける。カメラの許可があるので mDNS の名前で隠さず、そのまま使う。", path: ["pc"], on: ["pc-ice", "pc-cand", "pc-host", "pc-prio", "pc-mdns"] },
    { ip: 4, t: "STUN サーバーへ UDP 3478 番で Binding リクエストを送る。ルーターの NAPT が送信元を 203.0.113.5:61002 に書き換える。", path: ["pc", "rt", "isprt", "ix", "turn"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.20", ttl: "64", sport: "50000", dport: "3478" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.20", ttl: "63", sport: "61002", dport: "3478", note: "NAPT で送信元が 203.0.113.5:61002 に書き換わる。MAC はルーターを越えるたびに付け替える。" },
      { seg: ["ix", "turn"], dmac: "00:00:5E:00:53:25", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "192.0.2.20", ttl: "56", sport: "61002", dport: "3478", note: "途中のルーターの数だけ TTL が減る。STUN サーバーはこの送信元を XOR-MAPPED-ADDRESS で教え返す。" },
    ], on: ["turn-stun", "turn-cookie", "rt-napt", "rt-mapping", "pc-udp"] },
    { ip: 4, t: "STUN サーバーが XOR-MAPPED-ADDRESS で 203.0.113.5:61002 を返す。これがサーバー再帰候補になり、見つかりしだいシグナリングで追いかけて送る（Trickle ICE）。", path: ["turn", "ix", "isprt", "rt", "pc"], on: ["turn-xor", "pc-srflx", "sig-trickle"] },
    { ip: 6, t: "IPv6 では NAPT がなく、ホスト候補 [2001:db8:1::10]:50000 がそのまま外から見たアドレス。ただし外から来た UDP はルーターのファイアウォールが止める。", path: ["pc", "rt"], on: ["pc-host", "rt-spi", "pc-ip6hdr"] },
    { t: "念のため TURN サーバーにも Allocate を送り、リレー候補 192.0.2.20:49170 を借りておく。", path: ["pc", "rt", "isprt", "ix", "turn"], on: ["turn-turn", "turn-alloc", "pc-relay"] },
    { t: "SDP のオファー（コーデック・証明書の指紋・ICE の情報）と候補を WebSocket で送る。シグナリングサーバーが SFU に取り次ぐ。", path: ["pc", "rt", "isprt", "ix", "sig", "sfu"], on: ["pc-sdp", "pc-offer", "pc-mline", "pc-fpr", "pc-sha256", "pc-sdpcodec", "pc-iceufrag", "pc-setup", "sig-relay", "sig-trickle"] },
    { t: "SFU がアンサーを返す。Opus と VP8 に決まり、SFU の候補は 192.0.2.30:10000 のホスト候補だけ（ICE Lite）。DTLS は a=setup:passive で、PC がクライアント役になる。", path: ["sfu", "sig", "ix", "isprt", "rt", "pc"], on: ["pc-offer", "sfu-ice-lite", "sig-relay", "pc-setup"] },
    { t: "PC が優先度の高い組から、SFU の候補へ STUN で接続性チェックを送る（ICE の資格情報で MESSAGE-INTEGRITY を付ける）。ルーターに戻り道ができ、SFU の返事が届くと、制御役の PC がこの組を指名する。", path: ["pc", "rt", "isprt", "ix", "sfu", "ix", "isprt", "rt", "pc"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["192.0.2.30", "2001:db8:80::30"], ttl: "64", sport: "50000", dport: "10000", STUN: "Binding リクエスト" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.30", "2001:db8:80::30"], ttl: "63", sport: ["61002", "50000"], dport: "10000", STUN: "Binding リクエスト", note: "IPv4 は STUN サーバーへ出たときと同じ 61002 番に変換される（宛先によらない対応付け）。IPv6 は書き換えない。" },
      { seg: ["ix", "sfu"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.30", "2001:db8:80::30"], ttl: "56", sport: ["61002", "50000"], dport: "10000", STUN: "Binding リクエスト" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: ["192.0.2.30", "2001:db8:80::30"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "57", sport: "10000", dport: ["61002", "50000"], STUN: "Binding 成功応答", note: "SFU の返事。宛先と送信元が入れ替わり、TTL は SFU から数え直して途中のルーターの数だけ減っている。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["192.0.2.30", "2001:db8:80::30"], dip: ["192.168.1.10", "2001:db8:1::10"], ttl: "56", sport: "10000", dport: "50000", STUN: "Binding 成功応答", note: "NAPT の対応表に戻り道ができているので、宛先が 192.168.1.10:50000 に戻って届く。" },
    ], on: ["pc-check", "pc-prio", "pc-iceufrag", "pc-role", "sfu-ice-lite", "rt-mapping", "rt-spi"] },
    { t: "同じ UDP の道で DTLS のハンドシェイク。ECDHE で共通の秘密を決め、use_srtp で SRTP の暗号方式を選ぶ。SFU の自己署名証明書の SHA-256 が SDP の指紋と合うのを確かめ、エクスポーターで SRTP の鍵を取り出す。", path: ["pc", "rt", "isprt", "ix", "sfu"], on: ["pc-srtp", "pc-dtls", "pc-dtlssrtp", "pc-fpr", "pc-sha256", "pc-selfsign", "pc-ecdh", "pc-pfs", "pc-usesrtp", "pc-exporter", "pc-srtpsuite", "sfu-dtls"] },
    { t: "20ミリ秒ぶんの声を Opus で符号化し、RTP ヘッダー（シーケンス番号・タイムスタンプ・SSRC、拡張に声の大きさと通し番号）を付ける。SRTP が AES のカウンタモードで暗号化し、HMAC の認証タグを付ける。音声・映像・RTCP は1つの UDP ポートにまとめる。", path: ["pc"], on: ["pc-rtp", "pc-rtphdr", "pc-rtpseq", "pc-rtpts", "pc-ssrc", "pc-hdrext", "pc-srtp", "pc-srtpsuite", "pc-aes", "pc-ctr", "pc-hmac", "pc-bundle", "pc-udphdr"] },
    { t: "映像は最初にキーフレーム、そのあとはフレーム間予測の差分を送る。1こまは MTU を超えないよう複数の RTP パケットに分け、720p・360p・180p の3本をそれぞれのビットレートで送る（サイマルキャスト）。", path: ["pc"], on: ["pc-keyframe", "pc-interframe", "pc-mtu", "pc-res", "pc-bitrate", "sfu-simulcast"] },
    { ip: 4, t: "ルーターが会議の通信を分類し、DSCP の EF（46）を付けて優先キューから先に送る。NAPT が送信元を 203.0.113.5:61002 に書き換える。", path: ["pc", "rt", "isprt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.30", ttl: "64", sport: "50000", dport: "10000", DSCP: "0" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.30", ttl: "63", sport: "61002", dport: "10000", DSCP: "46（EF）", note: "ルーターが会議の通信と分類して EF の印を付け、NAPT で送信元も書き換える。" },
      { seg: ["isprt", "ix"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "192.0.2.30", ttl: "62", sport: "61002", dport: "10000", DSCP: "0", note: "プロバイダから先はベストエフォート。境界で DSCP を書き換えたり消したりすることがある（扱いはプロバイダしだい）。" },
    ], on: ["rt-qos", "rt-class", "rt-mark", "rt-dscp", "rt-ef", "rt-af", "rt-llq", "rt-pq", "rt-cbwfq", "rt-shape", "ix-serial", "rt-napt", "pc-ip4hdr"] },
    { ip: 6, t: "ルーターが会議の通信を分類し、トラフィッククラスに EF（46）を付けて優先キューから先に送る。アドレスは書き換えない。", path: ["pc", "rt", "isprt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:80::30", ttl: "64", sport: "50000", dport: "10000", DSCP: "0" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:80::30", ttl: "63", sport: "50000", dport: "10000", DSCP: "46（EF）", note: "トラフィッククラスの上位6ビット（DSCP）に EF を付ける。アドレスとポートは書き換えない。" },
      { seg: ["isprt", "ix"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:1::10", dip: "2001:db8:80::30", ttl: "62", sport: "50000", dport: "10000", DSCP: "0", note: "プロバイダから先はベストエフォート。境界で DSCP を書き換えたり消したりすることがある。" },
    ], on: ["rt-qos", "rt-class", "rt-mark", "rt-dscp", "rt-ef", "rt-af", "rt-llq", "rt-pq", "rt-cbwfq", "rt-shape", "ix-serial", "pc-ip6hdr"] },
    { t: "プロバイダから先はベストエフォート。海底ケーブルと基幹回線を通り、BGP で選ばれた経路で東京の IX から会議サービスの AS へ（片道およそ10ミリ秒）。輻輳したルーターでは順番待ちが生じる。", path: ["isprt", "ix", "sfu"], on: ["isp-be", "isp-cong", "pc-be", "ix-bgp", "ix-as", "ix-delay", "ix-prop", "ix-queue"] },
    { t: "大阪の相手も会議の URL を開き、WebSocket で同じ会議室に入る。", path: ["peer", "fw", "ix", "sig"], on: ["sig-room", "fw-napt"] },
    { t: "会社のファイアウォールが外向きの UDP を止めるので、STUN も UDP の接続性チェックも外へ出られず、通じる組が見つからない。", path: ["peer", "fw"], on: ["fw-udp", "pc-check"] },
    { t: "相手の PC は TCP 443 番の TLS で TURN サーバーにつなぐ。最初の Allocate は 401 と NONCE で断られ、長期資格情報で MESSAGE-INTEGRITY を付けて送り直すと、リレーアドレス 192.0.2.20:49170 を借りられる。", path: ["peer", "fw", "ix", "turn"], pk: [
      { seg: ["peer", "fw"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:60", sip: "10.0.0.20", dip: "192.0.2.20", ttl: "64", sport: "50100", dport: "443", "運び方": "TCP（TLS）" },
      { seg: ["fw", "ix"], dmac: "00:00:5E:00:53:23", smac: "00:00:5E:00:53:62", sip: "198.51.100.7", dip: "192.0.2.20", ttl: "63", sport: "62000", dport: "443", "運び方": "TCP（TLS）", note: "会社の出口の NAPT で送信元が書き換わる。TCP 443 番なので、UDP を止めるルールには当たらない。" },
      { seg: ["ix", "turn"], dmac: "00:00:5E:00:53:25", smac: "00:00:5E:00:53:21", sip: "198.51.100.7", dip: "192.0.2.20", ttl: "60", sport: "62000", dport: "443", "運び方": "TCP（TLS）", note: "途中のルーターの数だけ TTL が減る。" },
    ], on: ["turn-tls", "turn-alloc", "turn-ltc", "turn-nonce", "turn-relayaddr"] },
    { t: "CreatePermission で SFU のアドレスを許可し、ChannelBind で番号を決める。ICE はリレー候補の組だけが通じるのでそれを選ぶ。TURN サーバーが TLS の中身を取り出し、UDP で SFU へ中継する。TCP の上なので、欠けると後ろが待たされる弱みがある。", path: ["peer", "fw", "ix", "turn", "sfu"], pk: [
      { seg: ["peer", "fw"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:60", sip: "10.0.0.20", dip: "192.0.2.20", ttl: "64", sport: "50100", dport: "443", "運び方": "TCP（TLS）", TURN: "ChannelData 0x4000（TLS の中）" },
      { seg: ["fw", "ix"], dmac: "00:00:5E:00:53:23", smac: "00:00:5E:00:53:62", sip: "198.51.100.7", dip: "192.0.2.20", ttl: "63", sport: "62000", dport: "443", "運び方": "TCP（TLS）", TURN: "ChannelData 0x4000（TLS の中）" },
      { seg: ["turn", "sfu"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:26", sip: "192.0.2.20", dip: "192.0.2.30", ttl: "64", sport: "49170", dport: "10000", "運び方": "UDP", TURN: "なし（中身だけ）", note: "TURN サーバーが TLS と ChannelData を外し、リレーアドレス 192.0.2.20:49170 から UDP で SFU へ送り直す。" },
    ], on: ["peer-relaycand", "turn-turn", "turn-perm", "turn-chan", "turn-relayaddr", "turn-hol"] },
    { t: "SFU が那覇からの SRTP の認証タグと番号を確かめて（改ざんと二重受信を捨てる）復号し、混ぜずに大阪向けの鍵で暗号化し直して転送する。映像はサイマルキャストの中から大阪の回線に合う1本を選ぶ。", path: ["sfu", "turn", "ix", "fw", "peer"], pk: [
      { seg: ["pc", "sfu"], sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.30", "2001:db8:80::30"], ttl: "56", sport: ["61002", "50000"], dport: "10000", "運び方": "UDP", "SRTP の鍵": "那覇→SFU の鍵" },
      { seg: ["sfu", "turn"], dmac: "00:00:5E:00:53:26", smac: "00:00:5E:00:53:30", sip: "192.0.2.30", dip: "192.0.2.20", ttl: "64", sport: "10000", dport: "49170", "運び方": "UDP", "SRTP の鍵": "SFU→大阪の鍵", note: "SFU は復号した中身を混ぜずに大阪向けの鍵で暗号化し直し、相手のリレーアドレスへ送る。" },
      { seg: ["ix", "fw"], dmac: "00:00:5E:00:53:62", smac: "00:00:5E:00:53:23", sip: "192.0.2.20", dip: "198.51.100.7", ttl: "60", sport: "443", dport: "62000", "運び方": "TCP（TLS）", "SRTP の鍵": "SFU→大阪の鍵", note: "TURN サーバーが ChannelData に包み、相手との TLS の接続に載せて送る。" },
      { seg: ["fw", "peer"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:61", sip: "192.0.2.20", dip: "10.0.0.20", ttl: "59", sport: "443", dport: "50100", "運び方": "TCP（TLS）", "SRTP の鍵": "SFU→大阪の鍵", note: "会社の NAPT が変換表を見て、宛先を社内の PC に戻す。" },
    ], on: ["sfu-dtls", "pc-hmac", "pc-replay", "sfu-fwd", "sfu-mcu", "sfu-simulcast", "sfu-svc", "sfu-speaker", "pc-ssrc"] },
    { t: "相手の PC がジッターバッファーに少しためて、タイムスタンプどおりの間隔で声を再生する。映像は SR の時刻の対応で声と口の動きをそろえて表示する。片道の遅延は目安の150ミリ秒に収まる。", path: ["peer"], on: ["peer-jb", "peer-jitter", "pc-rtpts", "pc-sr", "pc-lipsync", "ix-g114"] },
    { t: "声のパケットが欠けたら、次のパケットに入っていたインバンド FEC で戻す。それでも戻らなければ、直前の音から作った音で隙間を埋める（PLC）。", path: ["peer"], on: ["peer-loss", "peer-fec", "peer-plc"] },
    { t: "映像のパケットが欠けると、相手の PC が RTCP（SRTCP で保護）で NACK を送り、RTX の流れで再送してもらう。直らなければ PLI でキーフレームを求める。", path: ["peer", "fw", "ix", "turn", "sfu"], on: ["peer-loss", "pc-rtcp", "pc-srtcp", "sfu-rtcp", "sfu-nack", "pc-rtx", "sfu-pli", "pc-keyframe"] },
    { t: "SFU が受信レポートと transport-cc のフィードバックを返す。那覇の PC は RTT と損失、届く間隔の広がりから帯域を見積もり、Opus と映像のビットレートや解像度を下げる。", path: ["sfu", "ix", "isprt", "rt", "pc"], on: ["pc-rtcp", "pc-rr", "ix-rtt", "sfu-bwe", "sfu-gcc", "sfu-twcc", "peer-cc", "pc-opus", "pc-bitrate", "pc-res", "pc-fps"] },
    { t: "大阪の声も同じ道を逆にたどって那覇に届き、那覇の PC はスピーカーから出たその声をエコーキャンセルで引く。黙っている間は DTX で送る量を減らす。通話中は4〜6秒ごとに STUN で同意を確かめ、シグナリングは WebSocket の Ping で保つ。", path: ["peer", "fw", "ix", "turn", "sfu", "ix", "isprt", "rt", "pc"], on: ["pc-consent", "rt-timeout", "pc-rtp", "pc-aec", "pc-dtx", "pc-ping"] },
    { t: "退出ボタンを押すと WebSocket で退出を知らせ、SFU は転送をやめる。同意の確認も止まり、ルーターの対応はやがて消える。", path: ["pc", "rt", "isprt", "ix", "sig", "sfu"], on: ["pc-ws", "sig-room", "rt-timeout"] },
  ],
  faults: [
    {
      id: "cert-expired", l: "シグナリングサーバーの証明書が期限切れ",
      after: 0, at: "sig",
      steps: [
        { t: "PC が HTTPS でシグナリングサーバーにつなぎ、TLS のハンドシェイクでサーバー証明書を受け取る。証明書の有効期限（notAfter）が昨日で切れている。", path: ["pc", "rt", "isprt", "ix", "sig"], on: ["pc-https", "sig-cert"] },
        { t: "ブラウザは期限切れの証明書を信頼せず、ハンドシェイクを止めて「この接続ではプライバシーが保護されません（NET::ERR_CERT_DATE_INVALID）」を出す。会議のページも参加用のトークンも受け取れず、WebSocket にも ICE にも進まない。", path: ["pc"], on: ["pc-https", "sig-cert", "sig-jwt"] },
      ],
      check: "openssl s_client -connect meet.example.jp:443 -servername meet.example.jp で証明書の notAfter を見る。PC の時計が大きくずれていても同じ表示になるので、PC の時刻も確かめる。",
    },
    {
      id: "uplink-congestion", l: "プロバイダの区間が混んでジッターと損失が増える",
      after: 17, at: "isprt",
      steps: [
        { t: "夕方の利用で那覇のプロバイダの設備が混み、ISP ルーターのキューがあふれる。パケットは順番待ちで遅れがばらつき（ジッター）、入りきらないものは捨てられる。家のルーターで付けた EF の印は、ベストエフォートの区間では効かない。", path: ["isprt", "ix", "sfu"], on: ["isp-be", "isp-cong", "ix-queue", "rt-ef", "peer-jitter"] },
        { t: "SFU が転送した声が大阪に不規則な間隔で届く。ジッターバッファーは待ち時間を延ばして吸収しようとするが、欠けたパケットは FEC でも戻らず、PLC で埋める音が増える。", path: ["sfu", "turn", "ix", "fw", "peer"], on: ["peer-jb", "peer-jitter", "peer-loss", "peer-fec", "peer-plc"] },
        { t: "受信レポートと transport-cc で損失と遅れの広がりが返り、那覇の PC の帯域推定が下がる。映像のビットレートを落とし、SFU は大阪へ 180p の流れを選ぶ。", path: ["sfu", "ix", "isprt", "rt", "pc"], on: ["pc-rr", "sfu-bwe", "sfu-gcc", "sfu-twcc", "pc-bitrate", "sfu-simulcast"] },
        { t: "大阪の画面では那覇の映像がぼやけてカクつき、声がときどき途切れたり機械のような音になったりする。遅れも片道150ミリ秒の目安を超えがちになる。", path: ["peer"], on: ["peer-loss", "peer-plc", "ix-g114"] },
      ],
      check: "chrome://webrtc-internals で jitter・packetsLost・RTT の増え方を見る。混む時間帯だけ悪いなら回線の輻輳を疑い、家のほかの大きな通信を止めたり有線にしたりして比べる。",
    },
    {
      id: "turn-down", l: "TURN サーバーが止まる",
      after: 20, at: "turn",
      steps: [
        { t: "相手の PC が TCP 443 番で TURN サーバーにつなごうとするが、TURN サーバーが止まっていて SYN に返事がない。何度か送り直したあとあきらめる。", path: ["peer", "fw", "ix", "turn"], on: ["turn-tls", "turn-alloc"] },
        { t: "リレー候補が集まらず、UDP は会社のファイアウォールで止まるので、通じる候補の組が1つもない。ICE は失敗（failed）になる。", path: ["peer", "fw"], on: ["fw-udp", "pc-check", "peer-relaycand"] },
        { t: "大阪の画面では会議室に入れて参加者の名前も見える（シグナリングの WebSocket は通じている）が、那覇の声も映像も届かず、しばらくして接続できないという表示が出る。", path: ["peer", "fw", "ix", "sig"], on: ["sig-room", "pc-ws"] },
      ],
      check: "chrome://webrtc-internals で ICE の状態が failed になり、relay の候補が1つもないかを見る。社内から TURN サーバーの 443 番へつながるか（Test-NetConnection 192.0.2.20 -Port 443 など）を確かめる。",
    },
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
        ["DSCP", 6, "優先度の印。優先度を上げた WebRTC の音声は EF（46）、映像は AF41（34）など。"], ["ECN", 2, "混雑の通知に使う。"],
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
