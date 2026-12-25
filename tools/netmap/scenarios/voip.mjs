/*
  シナリオ23：那覇の事務所の IP 電話から、東京の取引先へ電話する（SIP と RTP）

  書き方（build.mjs が common/netmap/voip.json に変える）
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
  IP 電話サービスは仮の例。那覇の事務所と東京の取引先が同じサービスに登録していて、
  サービスの SBC（RFC 5853 のセッションボーダーコントローラー）が音声を中継する形にしている。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE1 = { label: "IEEE 802.1 作業部会（ブリッジ・VLAN）", href: "https://www.ieee802.org/1/" };
const IEEE3 = { label: "IEEE 802.3 作業部会（Ethernet・PoE）", href: "https://www.ieee802.org/3/" };
const G114 = { label: "ITU-T 勧告 G.114「片道の伝送時間」", href: "https://www.itu.int/rec/T-REC-G.114" };

export default {
  id: "voip",
  order: 23,
  title: "IP 電話で取引先に電話する（SIP と RTP）",
  lead: "那覇の事務所の IP 電話機をつないでから、東京の取引先と話して電話を切るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "office", label: "那覇の事務所LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "ix", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dc", label: "IP電話サービスのデータセンター", place: "tokyo", line: 0 },
    { id: "partner", label: "取引先の事務所LAN", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（電話をかける側は那覇の事務所、IX と IP 電話サービスと取引先は東京） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "事務所とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX と IP 電話サービス・取引先", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。那覇のプロバイダの回線が東京の IX まで行く道の例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["isprt", "core"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(3261, "SIP"), RFC(3263, "SIP サーバーの探し方"), RFC(3264, "SDP のオファー／アンサー"), RFC(8866, "SDP"),
    RFC(3550, "RTP"), RFC(3551, "RTP の音声と映像のプロファイル"), RFC(4733, "DTMF の RTP ペイロード"), RFC(3389, "コンフォートノイズ"),
    RFC(8489, "STUN"), RFC(4787, "NAT の UDP の振る舞い"), RFC(3581, "SIP の rport"), RFC(5626, "SIP の NAT 越えの接続の維持"),
    RFC(4961, "対称 RTP"), RFC(5853, "SBC の要件"), RFC(8760, "SIP のダイジェスト認証の更新"), RFC(3711, "SRTP"),
    RFC(2782, "DNS の SRV レコード"), RFC(2474, "DS フィールド"), RFC(3246, "EF"), RFC(4594, "DiffServ のサービスクラス"),
    RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(4861, "IPv6 の近隣探索"), G114,
  ],
  devices: [
    /* ---------------- 那覇の事務所LAN ---------------- */
    {
      id: "phone", l: "IP電話機", full: "IP 電話機（那覇の事務所）", zone: "office", col: 0, row: 1, icon: "device-landline-phone", t: "IP電話", tc: ["ccna"],
      v4: "192.168.20.50", v6: "2001:db8:1:20::50",
      r: "このシナリオの出発点。SIP で IP 電話サービスに登録し、取引先を呼び出して、声を RTP で送る。",
      c: [
        {
          id: "ph-voip", l: "VoIP", ly: "L7",
          r: "受話器の声をデジタルにして、20ミリ秒ずつ IP パケットに入れて送る。",
          c: [
            {
              id: "ph-pcm", l: "PCM", ly: "L7", v: "8000回/秒 × 8ビット ＝ 64kbit/s",
              r: "電話の声は 8kHz で標本化し、1回の値を8ビットにする。G.711 はこれをそのまま送る。",
              c: [
                { id: "ph-sample", l: "標本化", ly: "L7", v: "8kHz（125マイクロ秒ごと）", r: "電話の帯域（約 3.4kHz まで）の2倍より多い回数で値を取る。" },
                { id: "ph-quant", l: "量子化", ly: "L7", v: "256段階（8ビット）", r: "取り出した値を段階に当てはめる。G.711 は小さい音を細かく刻む対数の目盛りを使う。" },
              ],
            },
            {
              id: "ph-ptime", l: "パケット化周期", t: false, ly: "L7", v: "20ミリ秒（a=ptime:20）",
              d: "何ミリ秒ぶんの声を1つの RTP パケットに入れるか。長くするとヘッダーの割合は減るが、待つ時間だけ遅延が増える。",
              s: [RFC(3551, "RTP の音声と映像のプロファイル"), RFC(8866, "SDP")],
              r: "G.711 で 20ミリ秒なら中身は 160バイト。1秒に50個のパケットを送る。",
            },
            {
              id: "ph-bw", l: "通話1本の帯域", t: false, ly: "L3", v4: "約80kbit/s（200バイト×50個）", v6: "約88kbit/s（220バイト×50個）",
              d: "音声の中身に RTP・UDP・IP のヘッダーを足した、片方向の通話1本が使う帯域。パケットが小さいので、ヘッダーの分が大きく効く。",
              s: [RFC(3550, "RTP"), RFC(768, "UDP"), RFC(8200, "IPv6")],
              r: "中身160バイトに RTP 12・UDP 8・IPv4 20 バイトを足す。IPv6 はヘッダーが 40 バイトなのでその分増える。",
            },
            {
              id: "ph-vad", l: "無音抑制", full: "無音抑制（VAD）", t: false, ly: "L7",
              d: "話していない間を検出して、音声のパケットを送らないか減らす働き。帯域を節約できる。",
              s: [RFC(3389, "コンフォートノイズ")],
              r: "黙っている間の帯域を減らす。使うかどうかは機器の設定による。",
              c: [{ id: "ph-cn", l: "コンフォートノイズ", t: false, ly: "L7", v: "PT 13（CN）", d: "無音抑制で音を送らない間、受け手側で小さな背景雑音を作って流すこと。真っ無音だと切れたと思われるのを防ぐ。", s: [RFC(3389, "コンフォートノイズ")], r: "送り手が雑音の大きさだけをときどき知らせ、受け手がそれらしい雑音を出す。" }],
            },
          ],
        },
        {
          id: "ph-codec", l: "コーデック", ly: "L7",
          r: "声をどう符号化するか。両方の電話機が使えるものを SDP で決める。",
          rel: ["ph-sdp"],
          c: [
            { id: "ph-g711", l: "G.711", ly: "L7", v: "μ-law は PT 0（PCMU）", r: "圧縮しないので音質がよく、処理の遅延も小さい。国内の電話では μ-law を使う。" },
            { id: "ph-g729", l: "G.729", ly: "L7", v: "8kbit/s（PT 18）", r: "8kbit/s に圧縮するコーデック。帯域は小さいが、圧縮の処理の分だけ遅延が増える。候補として SDP に並べる。" },
          ],
        },
        {
          id: "ph-sip", l: "SIP", ly: "L7",
          r: "電話機の登録、呼び出し、応答、切断の手順を、文字のメッセージでやり取りする。声そのものは運ばない。",
          rel: ["sip-registrar", "sip-proxy"],
          c: [
            { id: "ph-ua", l: "ユーザーエージェント", full: "ユーザーエージェント（UA）", t: false, ly: "L7", d: "SIP の端末側の働き。要求を送るときは UAC（クライアント）、要求を受けて応答するときは UAS（サーバー）になる。", s: [RFC(3261, "SIP")], r: "那覇の電話機は INVITE を送る UAC、取引先の電話機は応答する UAS。BYE では送った側が UAC になる。" },
            { id: "ph-uri", l: "SIP URI", t: false, ly: "L7", v: "sip:naha01@example.jp", d: "SIP で相手を表す名前。メールアドレスのような「利用者@ドメイン」の形をしている。", s: [RFC(3261, "SIP")], r: "自分は sip:naha01@example.jp、取引先は sip:tokyo01@example.jp。電話番号から変換されることも多い。" },
            {
              id: "ph-sipmsg", l: "SIPメッセージ", t: false, ly: "L7",
              d: "1行目（要求ならメソッドと宛先、応答ならステータスコード）、ヘッダー、空行、本文の順に並べた文字のメッセージ。HTTP に似た形をしている。",
              s: [RFC(3261, "SIP")],
              r: "INVITE や 200 OK の本文に SDP を入れて、音声の条件を伝える。",
              c: [
                { id: "ph-sipport", l: "SIPのポート", t: false, ly: "L4", v: "UDP／TCP 5060（TLS は 5061）", d: "SIP のサーバーが待ち受ける既定のポート番号。TLS で守るときは 5061 番を使う。", s: [RFC(3261, "SIP")], r: "この例では UDP 5060 番で SBC に送る。" },
                { id: "ph-via", l: "Viaとrport", t: false, ly: "L7", v: "Via: SIP/2.0/UDP 192.168.20.50:5060;rport", d: "Via は要求が通った道を記録し、応答をその道で返すためのヘッダー。rport を付けると、受け手は実際に届いた送信元のポートへ応答を返す。", s: [RFC(3261, "SIP"), RFC(3581, "SIP の rport")], r: "Via に書いた私設アドレスは外から届かない。rport で、NAPT が書き換えたあとのアドレスとポートへ返してもらう。", rel: ["rt-napt"] },
                { id: "ph-contact", l: "Contactヘッダー", t: false, ly: "L7", v: "Contact: <sip:naha01@192.168.20.50:5060>", d: "この端末に直接届く SIP の宛先を知らせるヘッダー。REGISTER では、着信を届けてほしい場所としてレジストラに登録される。", s: [RFC(3261, "SIP")], r: "SBC が外から見えるアドレスとポートに置き換えてから、SIP サーバーに登録する。", rel: ["sip-location", "sbc-nat"] },
                { id: "ph-dialog", l: "ダイアログ", t: false, ly: "L7", v: "Call-ID ＋ From と To のタグ", d: "1本の通話の間、2つの UA の間に続く SIP の関係。Call-ID と、From・To に付けたタグの組で見分ける。", s: [RFC(3261, "SIP")], r: "200 OK で始まり、BYE で終わる。途中のメッセージはこの組で同じ通話だと分かる。" },
                { id: "ph-status", l: "SIPのステータスコード", t: false, ly: "L7", v: "1xx 途中経過・2xx 成功・4xx 依頼側の誤り", d: "SIP の応答の1行目にある3けたの番号。HTTP と同じ考え方で、百の位で種類が分かる。", s: [RFC(3261, "SIP")], r: "100 Trying・180 Ringing は途中経過、200 OK は成功、401 は認証が必要。", c: [{ id: "ph-486", l: "486 Busy Here", t: false, ly: "L7", d: "相手の端末が話し中で、今は呼を受けられないことを伝える SIP の応答。", s: [RFC(3261, "SIP")], r: "取引先が別の電話に出ていればこれが返り、那覇の電話機は話し中の音を鳴らす。" }] },
              ],
            },
            {
              id: "ph-register", l: "REGISTER", t: false, ly: "L7", v: "Expires: 3600",
              d: "端末が「この URI あての着信は、この Contact に届けて」とレジストラに登録する SIP の要求。期限が切れる前に登録し直す。",
              s: [RFC(3261, "SIP")],
              r: "電話機を起動すると、まず IP 電話サービスに登録する。登録しないと着信も受けられない。",
              rel: ["sip-registrar"],
              c: [
                { id: "ph-401", l: "401 Unauthorized", t: false, ly: "L7", v: "WWW-Authenticate: Digest nonce=\"…\"", d: "要求に認証が必要なことを伝える SIP の応答。レジストラが返し、認証に使う乱数（nonce）などを WWW-Authenticate ヘッダーに入れる。", s: [RFC(3261, "SIP")], r: "最初の REGISTER にはまだ認証の値がないので、この応答が返る。失敗ではなく、認証の手順の1回目。" },
                { id: "ph-expires", l: "登録の期限", t: false, ly: "L7", v: "3600秒", d: "REGISTER で登録した内容が有効な秒数。端末は期限が来る前に REGISTER を送り直して登録を続ける。", s: [RFC(3261, "SIP")], r: "期限が切れると着信が届かなくなるので、電話機は途中で自動で登録し直す。" },
                {
                  id: "ph-digest", l: "ダイジェスト認証", t: false, ly: "L7", v: "401 → Authorization: Digest …",
                  d: "サーバーが乱数（nonce）を送り、端末がパスワードと合わせてハッシュ値を計算して返す認証。パスワードそのものはネットに流れない。",
                  s: [RFC(3261, "SIP"), RFC(8760, "SIP のダイジェスト認証の更新")],
                  r: "最初の REGISTER は 401 Unauthorized で断られ、届いた nonce を使って計算した値を付けて送り直す。",
                  rel: ["sip-auth"],
                  c: [{ id: "ph-chal", l: "チャレンジレスポンス認証", ly: "L7", r: "nonce がチャレンジ、ハッシュ値がレスポンス。毎回 nonce が変わるので、盗み見た値を使い回せない。" }],
                },
              ],
            },
            {
              id: "ph-invite", l: "INVITE", t: false, ly: "L7", v: "INVITE sip:tokyo01@example.jp SIP/2.0",
              d: "相手を通話に誘う SIP の要求。本文の SDP で、使えるコーデックや音声の受け口を伝える。",
              s: [RFC(3261, "SIP")],
              r: "受話器を上げて取引先の番号を押すと送る。SBC と SIP サーバーを通って、取引先の電話機に届く。",
              rel: ["sip-proxy"],
              c: [
                { id: "ph-100", l: "100 Trying", t: false, ly: "L7", d: "要求を受け取り、処理を始めたことを伝える暫定の応答。送り手は再送をやめてよい。", s: [RFC(3261, "SIP")], r: "SIP サーバーがすぐに返す。UDP で INVITE を何度も送り直さずに済む。" },
                { id: "ph-180", l: "180 Ringing", t: false, ly: "L7", d: "相手の端末が呼び出し中（鳴っている）ことを伝える暫定の応答。", s: [RFC(3261, "SIP")], r: "これを受けた那覇の電話機は、呼び出し音（リングバックトーン）を鳴らす。" },
                { id: "ph-200", l: "200 OK", t: false, ly: "L7", d: "要求が成功したことを伝える最終の応答。INVITE への 200 OK は、相手が応答したことを表す。", s: [RFC(3261, "SIP")], r: "取引先が受話器を取ると返ってくる。本文に SDP のアンサーが入っている。" },
                { id: "ph-ack", l: "ACK", t: false, ly: "L7", d: "INVITE への最終の応答を受け取ったことを伝える要求。これで INVITE のやり取り（3ウェイ）が終わる。", s: [RFC(3261, "SIP")], r: "200 OK を受け取ったら必ず送る。届かないと相手は 200 OK を送り直し続ける。" },
                { id: "ph-cancel", l: "CANCEL", t: false, ly: "L7", d: "まだ最終の応答が来ていない INVITE を取り消す SIP の要求。", s: [RFC(3261, "SIP")], r: "呼び出し中（180 Ringing のあと）に受話器を置くと、BYE ではなくこれを送る。" },
              ],
            },
            { id: "ph-bye", l: "BYE", t: false, ly: "L7", d: "通話（ダイアログ）を終える SIP の要求。受け取った側は 200 OK を返し、RTP の送受信をやめる。", s: [RFC(3261, "SIP")], r: "受話器を置くと送る。どちらの側から送ってもよい。" },
            { id: "ph-srtp", l: "SRTP と SIP over TLS", t: false, ly: "TLS", d: "SIP を TLS で、RTP を SRTP で暗号化して守るやり方。SRTP は RTP の中身を暗号化し、改ざん検知の値を付ける。", s: [RFC(3261, "SIP"), RFC(3711, "SRTP")], r: "この例の通話は暗号化していない。盗聴や番号の書き換えを防ぐには、SIP over TLS（5061 番）と SRTP を使う。" },
          ],
        },
        {
          id: "ph-sdp", l: "SDP", t: false, ly: "L7",
          d: "Session Description Protocol。音声の受け口（アドレスとポート）や使えるコーデックなど、通話の条件を文字で書く形式。SIP の本文に入れて運ぶ。",
          s: [RFC(8866, "SDP")],
          r: "INVITE にオファー、200 OK にアンサーを入れて、どのコーデックでどこへ RTP を送るかを決める。",
          rel: ["ph-codec", "sbc-nat"],
          c: [
            { id: "ph-offer", l: "オファー／アンサー", t: false, ly: "L7", d: "片方が使える条件を並べて出し（オファー）、もう片方がその中から選んで返す（アンサー）ことで、通話の条件を決めるやり方。", s: [RFC(3264, "SDP のオファー／アンサー")], r: "那覇の電話機が INVITE でオファーを出し、取引先の電話機が 200 OK でアンサーを返す。" },
            { id: "ph-cline", l: "接続情報（c= 行）", t: false, ly: "L7", v4: "c=IN IP4 203.0.113.5", v6: "c=IN IP6 2001:db8:1:20::50", d: "SDP で、RTP を受け取るアドレスを書く行。", s: [RFC(8866, "SDP")], r: "IPv4 では STUN で知った外側のアドレスを書く。IPv6 では電話機のアドレスをそのまま書ける。", rel: ["ph-xma"] },
            { id: "ph-mline", l: "メディア記述（m= 行）", t: false, ly: "L7", v4: "m=audio 62002 RTP/AVP 0 18 101", v6: "m=audio 49170 RTP/AVP 0 18 101", d: "SDP で、メディア1本ごとに書く行。種類・受け口のポート・運び方・ペイロードタイプの番号を、望む順に並べる。", s: [RFC(8866, "SDP"), RFC(3551, "RTP の音声と映像のプロファイル")], r: "音声を、PCMU（0）・G.729（18）・DTMF（101）の順で受けられると伝える。" },
            { id: "ph-codecneg", l: "コーデックの決定", t: false, ly: "L7", v: "a=rtpmap:0 PCMU/8000", d: "アンサーの側が、オファーに並んだコーデックから自分も使えるものを残して返すこと。両方の SDP に共通するものが通話で使われる。", s: [RFC(3264, "SDP のオファー／アンサー")], r: "取引先の電話機は PCMU と DTMF を残して返し、G.711 μ-law で話すことが決まる。", rel: ["ph-g711"] },
            { id: "ph-hold", l: "保留（re-INVITE）", t: false, ly: "L7", v: "a=sendonly", d: "通話中に INVITE を送り直して SDP を出し直すこと（re-INVITE）。向きを sendonly にすると、相手からの音を止めて保留にできる。", s: [RFC(3264, "SDP のオファー／アンサー"), RFC(3261, "SIP")], r: "保留ボタンを押すと、同じダイアログの中で条件だけを変える。" },
            { id: "ph-dtmf", l: "DTMF の送り方", t: false, ly: "L7", v: "a=rtpmap:101 telephone-event/8000", d: "電話のボタンの信号（DTMF）を、音としてではなく、押したボタンと長さを表す RTP のイベントとして送るやり方。", s: [RFC(4733, "DTMF の RTP ペイロード")], r: "取引先の音声ガイダンスで番号を押すとき、圧縮で音がくずれても確実に伝わる。" },
          ],
        },
        {
          id: "ph-rtp", l: "RTP", ly: "L7",
          r: "声のパケットに番号と時刻の印を付けて、UDP で運ぶ。再送はせず、遅れたものは使わない。",
          rel: ["sbc-relay", "pp-play"],
          c: [
            {
              id: "ph-rtphdr", l: "RTPヘッダー", t: false, ly: "L7",
              d: "RTP パケットの先頭に付く12バイト以上の欄。ペイロードタイプ・シーケンス番号・タイムスタンプ・SSRC などが入る。",
              s: [RFC(3550, "RTP")],
              r: "下の図で、どこにどの値が入るかを確かめる。",
              c: [
                { id: "ph-pt", l: "ペイロードタイプ", t: false, ly: "L7", v: "0（PCMU）", d: "RTP の中身がどのコーデックかを表す7ビットの番号。0〜95 は決まった番号、96〜127 は SDP で決める動的な番号。", s: [RFC(3551, "RTP の音声と映像のプロファイル")], r: "SDP で決めた PCMU の 0 を入れる。受け手はこれを見て復号のしかたを選ぶ。" },
                { id: "ph-rtpseq", l: "シーケンス番号（RTP）", t: false, ly: "L7", v: "例：4711, 4712, …", d: "RTP パケットごとに1ずつ増える16ビットの番号。初めの値は乱数で決める。", s: [RFC(3550, "RTP")], r: "番号が飛べばパケットが失われた、逆転すれば順番が入れ替わったと分かる。" },
                { id: "ph-rtpts", l: "タイムスタンプ（RTP）", t: false, ly: "L7", v: "8000Hz の刻み（20ミリ秒で 160 増える）", d: "中身の最初の音を取り込んだ時刻を、コーデックのクロックの刻みで表した32ビットの値。", s: [RFC(3550, "RTP")], r: "受け手は届いた時刻ではなく、この値どおりの間隔で再生する。" },
                { id: "ph-ssrc", l: "SSRC", t: false, ly: "L7", d: "Synchronization Source。RTP の流れ1本ごとに付ける32ビットの識別子。", s: [RFC(3550, "RTP")], r: "那覇から取引先、取引先から那覇の向きで別々の値になる。" },
                { id: "hdr-rtp", hdr: "rtp" },
              ],
            },
            { id: "ph-rtpport", l: "RTPのポート", t: false, ly: "L4", v: "RTP 49170・RTCP 49171", d: "RTP は偶数のポート、それと組の RTCP はその次の奇数のポートを使うのが基本。番号は SDP で知らせる。", s: [RFC(3550, "RTP")], r: "電話機が空いている偶数のポートを選び、m= 行に書く。" },
            {
              id: "ph-rtcp", l: "RTCP", t: false, ly: "L7",
              d: "RTP Control Protocol。RTP と組で使い、送受信の状況（失われた割合・ジッターなど）を報告し合うプロトコル。",
              s: [RFC(3550, "RTP")],
              r: "数秒ごとに通話の品質を知らせ合う。音声より少ない帯域（RTP の5％ほど）で送る。",
              c: [{ id: "ph-rr", l: "受信レポート", t: false, ly: "L7", v: "損失率・累計の損失数・ジッター", d: "受け手が送り手に返す RTCP の報告の部分。失われた割合、受け取った最大の番号、到着間隔のばらつき（ジッター）などを入れる。", s: [RFC(3550, "RTP")], r: "サービスの監視では、この値で通話の品質が落ちていないかを見る。", rel: ["core-jitter", "core-loss"] }],
            },
            { id: "ph-jbuf", l: "ジッターバッファ", t: false, ly: "L7", v: "例：40〜60ミリ秒", d: "届いた音声のパケットを少しためてから、一定の間隔で再生するための待ち場所。到着のばらつきを吸収するが、ためた分だけ遅延が増える。", s: [RFC(3550, "RTP")], r: "遅れて届いたパケットも、再生の時刻に間に合えば使える。間に合わなければ捨てる。", rel: ["core-jitter"] },
          ],
        },
        {
          id: "ph-stun", l: "STUN", ly: "L4", ip: 4,
          r: "NAPT の外から、自分の RTP の受け口がどのアドレスとポートに見えているかを STUN サーバーに尋ねる。",
          rel: ["stun-srv", "rt-napt"],
          c: [
            { id: "ph-binding", l: "Bindingリクエスト", t: false, ly: "L4", v: "宛先 UDP 3478", d: "STUN の基本の要求。受け取ったサーバーは、要求が届いたときの送信元のアドレスとポートを返事に入れて返す。", s: [RFC(8489, "STUN")], r: "RTP に使う 49170 番のポートから送る。こうすると RTP と同じ変換が NAPT の表に作られる。" },
            { id: "ph-xma", l: "XOR-MAPPED-ADDRESS", t: false, ly: "L4", v: "203.0.113.5:62002", d: "STUN の返事に入る属性。サーバーから見えた送信元のアドレスとポートを、マジッククッキーとの XOR をとって入れる。", s: [RFC(8489, "STUN")], r: "途中の機器が中身のアドレスを勝手に書き換えないよう XOR してある。この値を SDP に書く。", rel: ["ph-cline"], c: [{ id: "hdr-stun", hdr: "stun" }] },
          ],
        },
        {
          id: "ph-mark", l: "マーキング", ly: "L3",
          r: "電話機が自分で、IP ヘッダーに DSCP、タグに CoS の印を付けて送る。",
          rel: ["sw-trust", "rt-class"],
          c: [
            { id: "ph-ef", l: "EF", ly: "L3", v: "DSCP 46（RTP）", r: "RFC 4594 で、IP 電話の音声に勧められている印。待たせずに先に送ってほしい通信だと伝える。" },
            { id: "ph-cs3", l: "SIP の印", t: false, ly: "L3", v: "CS3（DSCP 24）など", d: "呼の制御（シグナリング）の通信に付ける DSCP。RFC 4594 は CS5（40）を勧め、製品では CS3（24）を使うことも多い。", s: [RFC(4594, "DiffServ のサービスクラス")], r: "SIP は声ほど急がないが、取りこぼすと呼がつながらない。音声とは別の印にする。" },
            { id: "ph-dscp", l: "DSCP", ly: "L3", r: "IPv4 の DS フィールド（IPv6 はトラフィッククラス）の上位6ビットに入れる。", c: [{ id: "hdr-ip4", hdr: "ip4" }, { id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        {
          id: "ph-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先。",
          s: [RFC(791, "IPv4"), RFC(4861, "IPv6 の近隣探索")],
          r: "電話機は音声 VLAN の中で設定をもらう。PC とは別のネットワークになる。",
          c: [
            { id: "ph-lldpmed", l: "LLDP-MED", ly: "L2", v: "音声 VLAN 20・CoS 5・DSCP 46", r: "スイッチから、使う VLAN の番号と付ける印を教わる。電話機はそれに従ってタグを付ける。", rel: ["sw-vvlan"] },
            { id: "ph-dhcp", l: "DHCP", ly: "L7", ip: 4, v: "192.168.20.50/24", r: "音声 VLAN の中で、IP アドレス・デフォルトゲートウェイ・DNS サーバーをもらう。", rel: ["rt-dhcpd"] },
            { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:1:20::50/64", r: "ルーターの RA のプレフィックスから、自分でアドレスを作る。", rel: ["rt-ra"] },
            { id: "ph-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.20.50", r: "事務所の中だけで使うアドレス。外へ出るときはルーターの NAPT で書き換えられるので、SIP や SDP に書いても外からは届かない。", rel: ["rt-napt"] },
            { id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1:20::50", r: "電話機自身がインターネットで通じるアドレスを持つので、SDP にそのまま書ける。" },
            { id: "ph-lla", l: "リンクローカルアドレス", ly: "L3", ip: 6, r: "VLAN の中だけで使う fe80:: で始まるアドレス。RA や近隣探索はこれでやり取りする。" },
            { id: "ph-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.20.1", v6: "fe80::1", r: "宛先の SBC は外のネットワークなので、事務所のルーターに渡す。", rel: ["rt-gw"] },
            { id: "ph-udphdr", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけで、順番の管理や再送はしない。", s: [RFC(768, "UDP")], r: "SIP・RTP・STUN はどれも UDP に入れて送る。声は再送しても間に合わないので、再送のない UDP が向く。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
      ],
    },
    {
      id: "sw", l: "PoEスイッチ", full: "PoE 対応の L2 スイッチ", zone: "office", col: 1, row: 1, icon: "network", t: false,
      d: "LAN ケーブルで電力も送れる L2 スイッチ。IP 電話機や無線 LAN のアクセスポイントを、電源のコンセントなしで動かせる。",
      s: [IEEE3],
      r: "電話機に電気を送り、音声 VLAN のフレームをルーターへ中継する。",
      c: [
        { id: "sw-poe", l: "PoE", ly: "L2", v: "IEEE 802.3af（1ポート最大15.4W）", r: "電話機は LAN ケーブル1本で、電気と通信の両方をもらう。停電に備えてスイッチを UPS につなぐことが多い。" },
        {
          id: "sw-vvlan", l: "音声VLAN", tc: ["ccna"], ly: "L2", v: "音声 VLAN 20・データ VLAN 10",
          r: "電話機の声は VLAN 20、電話機の後ろにつないだ PC は VLAN 10 で運び、混ざらないようにする。",
          c: [
            { id: "sw-dot1q", l: "IEEE 802.1Q", ly: "L2", v: "VID 20", r: "電話機の声のフレームには VLAN 20 のタグが付く。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] },
            { id: "sw-cos", l: "CoS", ly: "L2", v: "5（音声）", r: "タグの中の3ビットの優先度。スイッチの出口でも、CoS 5 のフレームを先に送る。" },
            { id: "sw-trunk", l: "トランクポート", ly: "L2", r: "ルーターへのポート。音声 VLAN 20 とデータ VLAN 10 のフレームを、タグで分けて1本で運ぶ。" },
            { id: "sw-lldp", l: "LLDP", ly: "L2", r: "つながった機器どうしが、自分の名前や能力を知らせ合う。電話機向けの拡張が LLDP-MED。", rel: ["ph-lldpmed"] },
          ],
        },
        { id: "sw-trust", l: "信頼境界", t: false, ly: "L2", d: "どこから先の機器が付けた QoS の印（CoS・DSCP）を信じるかの境目。境界の外から来た印は消すか付け直す。", s: [RFC(4594, "DiffServ のサービスクラス")], r: "会社が管理する電話機までを信頼境界にし、電話機の印はそのまま信じる。PC が勝手に付けた印は信じない。", rel: ["ph-mark"] },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "事務所のルーター", zone: "office", col: 2, row: 1, icon: "router", t: false,
      d: "事務所の LAN とプロバイダの回線をつなぐルーター。NAPT・ファイアウォール・DHCP サーバー・QoS などを1台でこなす。",
      s: [RFC(4787, "NAT の UDP の振る舞い")],
      r: "事務所の出口。外へ出る声のパケットを優先して送り出し、IPv4 では送信元を書き換える。",
      c: [
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.20.1", v6: "fe80::1", r: "音声 VLAN の出口。SBC あてのパケットはプロバイダへ送る。" },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "VLAN 20 に 192.168.20.0/24", r: "音声 VLAN の電話機にアドレスを配る。", rel: ["ph-dhcp"] },
        { id: "rt-ra", l: "RA（ルーター広告）", t: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1:20::/64", r: "音声 VLAN のプレフィックスを知らせる。電話機は SLAAC でアドレスを作る。", rel: ["ph-slaac"] },
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "電話機の 192.168.20.50:49170 を 203.0.113.5:62002 に書き換えて外へ出す。返ってきたパケットは表を見て戻す。",
          rel: ["ph-stun", "ph-via"],
          c: [
            { id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダからもらった1つのアドレス。事務所の電話機も PC もこれを共有して外へ出る。" },
            { id: "rt-map", l: "変換表", t: false, ly: "L4", v: "SIP 192.168.20.50:5060 ⇔ 203.0.113.5:62000、RTP :49170 ⇔ :62002", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。", s: [RFC(4787, "NAT の UDP の振る舞い")], r: "内側から先にパケットを送ると対応ができ、その外側のポートあての返事が中に入れるようになる。" },
            { id: "rt-timeout", l: "UDPの対応の保持時間", t: false, ly: "L4", v: "2分以上（5分以上を推奨）", d: "UDP の対応を、通信が途絶えてから消すまでの時間。短い製品も多く、消えると外からのパケットが届かなくなる。", s: [RFC(4787, "NAT の UDP の振る舞い")], r: "待ち受け中に対応が消えると着信が届かない。電話機は定期的に送って対応を保つ。", rel: ["prt-keep"] },
          ],
        },
        { id: "rt-spi", l: "ステートフルインスペクション", ly: "L4", r: "内側から出た通信を覚え、その戻りのパケットだけを通す。IPv6 でも、外から突然来た通信は止める。" },
        { id: "rt-alg", l: "SIP ALG", t: false, ly: "L7", d: "ルーターが SIP のメッセージの中身を読み、本文や Via・Contact の私設アドレスを書き換える機能（Application Level Gateway）。", s: [RFC(5853, "SBC の要件")], r: "SBC が NAT 越えを受け持つ構成では、二重の書き換えで通話が切れることがあるので止めておくことが多い。", rel: ["sbc-nat"] },
        {
          id: "rt-qos", l: "QoS", tc: ["ccna"], ly: "L3",
          r: "事務所の回線が混んでいても、声のパケットを先に送り出す。混みやすい上りの出口で効く。",
          c: [
            { id: "rt-class", l: "分類", tc: ["ccna"], ly: "L3", v: "DSCP 46 → 音声", r: "DSCP の印を見て、声・SIP・ほかのデータを分ける。" },
            { id: "rt-queue", l: "キューイング", ly: "L3", r: "回線より多く送ろうとしたとき、出口でパケットを種類ごとの待ち行列に分けてためる。" },
            { id: "rt-llq", l: "LLQ", ly: "L3", v: "音声に優先キュー（例：上限 1Mbit/s）", r: "EF のパケットは優先キューに入れて、いつも先に送る。上限を決めて、ほかの通信が止まらないようにする。", c: [{ id: "rt-pq", l: "PQ", ly: "L3", r: "LLQ の優先キューは PQ と同じ厳密な優先。ただし上限がないと、声が多すぎるときにほかのキューが送れなくなる。" }] },
            { id: "rt-cbwfq", l: "CBWFQ", ly: "L3", r: "SIP や業務のデータには、クラスごとに最低の帯域を保証する。LLQ はこれに優先キューを足したもの。" },
            { id: "rt-shaping", l: "シェーピング", ly: "L3", v: "契約の速さより少し下", r: "回線の手前で送る速さを抑え、混雑が回線の先ではなく自分のキューで起きるようにする。そうすると優先キューが効く。" },
          ],
        },
      ],
    },

    /* ---------------- ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "事務所の回線を収容し、パケットを東京の IX へ送り出す。DNS のフルサービスリゾルバーも持つ。",
      c: [
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.5", v6: "2001:db8:1::/48", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "IPv4 は1つのアドレスを事務所の全部の機器で共有する。IPv6 は事務所にプレフィックスをもらい、VLAN ごとに /64 を切り出す。" },
        { id: "isp-ftth", l: "FTTH", ly: "L2", r: "事務所までの光回線。最後の区間の帯域は共用なので、混む時間帯がある。", c: [{ id: "isp-ipoe", l: "IPoE", ly: "L3", r: "PPP を使わず IP で直接つなぐ方式。IPv6 はこの方式で通ることが多い。" }] },
        {
          id: "isp-dns", l: "DNS", ly: "L7",
          r: "電話機は、ドメイン example.jp の SIP サーバーがどこにあるかを DNS で調べる。",
          c: [
            { id: "isp-naptr", l: "NAPTRレコード", t: false, ly: "L7", v: "example.jp → SIP+D2U → _sip._udp.example.jp", d: "ドメインで使える運び方（UDP・TCP・TLS など）と、次に引く名前を示す DNS のレコード。SIP のサーバーを探す最初の手がかりになる。", s: [RFC(3263, "SIP サーバーの探し方")], r: "example.jp の SIP は UDP で使えると分かる。" },
            { id: "isp-srv", l: "SRVレコード", t: false, ly: "L7", v: "_sip._udp.example.jp → sip.example.jp:5060", d: "サービスごとに、受け持つサーバーの名前・ポート番号・優先度・重みを示す DNS のレコード。", s: [RFC(2782, "DNS の SRV レコード"), RFC(3263, "SIP サーバーの探し方")], r: "優先度の違う SBC を複数書いておけば、1台が止まっても別のところへつながる。" },
            { id: "isp-a", l: "Aレコード", ly: "L7", ip: 4, v: "sip.example.jp → 198.51.100.10", r: "最後に SBC の IPv4 アドレスを引く。" },
            { id: "isp-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "sip.example.jp → 2001:db8:100::10", r: "最後に SBC の IPv6 アドレスを引く。" },
          ],
        },
        { id: "isp-be", l: "ベストエフォート", ly: "L3", r: "インターネットは帯域や遅延を保証しない。事務所で付けた印は、プロバイダの境界で無視されたり消されたりすることがある。", rel: ["isp-diffserv"] },
        { id: "isp-diffserv", l: "DiffServ", ly: "L3", r: "印を見て扱いを変えるのは、同じ方針で運用されるネットワーク（DS ドメイン）の中だけ。他社の網で EF が守られるとは限らない。", rel: ["ph-ef"] },
      ],
    },

    /* ---------------- インターネット（IX） ---------------- */
    {
      id: "core", l: "IX", full: "IX とインターネットのルーター", zone: "ix", col: 0, row: 1, icon: "world", t: false,
      d: "プロバイダやデータセンターのネットワーク（AS）どうしが、1か所で相互につながる場所（インターネットエクスチェンジ）。東京では大手町に集まっている。",
      s: [{ label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" }],
      r: "那覇のプロバイダ、IP 電話サービス、取引先のプロバイダのネットワークがここでつながる。",
      c: [
        { id: "core-cable", l: "海底ケーブル", t: false, ly: "L2", v: "八重瀬町〜宮崎（東ルート）", d: "海の底に敷いた通信用のケーブル。中の光ファイバーで、島と本土や国どうしを結ぶ。", s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }], r: "那覇の声は、まず海底ケーブルで九州へ渡り、本土の基幹回線で東京へ向かう。", rel: ["core-prop"] },
        { id: "core-bgp", l: "BGP", ly: "L3", r: "AS どうしが経路を交換する。SBC のアドレスあての経路もここで選ばれる。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "64 から1ずつ減る", r: "ルーターを1台通るごとに1減らす（IPv6 ではホップリミット）。" },
        {
          id: "core-delay", l: "遅延", tc: ["ccna"], ly: "L3",
          r: "那覇から東京までは光ファイバーで1000km以上あり、片道に十数ミリ秒かかる。これにパケット化とジッターバッファの時間が加わる。",
          c: [{ id: "core-prop", l: "伝搬遅延", t: false, ly: "L3", v: "光ファイバーで 1km あたり約5マイクロ秒", d: "信号が回線の中を伝わるのにかかる時間。距離に比例し、機器を速くしても縮まない。", s: [G114], r: "那覇から東京まで回線で約2000km なら、片道約10ミリ秒かかる。" }, { id: "core-oneway", l: "片道遅延の目安", t: false, ly: "L3", v: "150ミリ秒まで", d: "通話で相手と話がかみ合う片道の遅延の目安。ITU-T G.114 は、多くの用途で 150ミリ秒までなら影響が小さいとしている。", s: [G114], r: "パケット化 20ミリ秒・回線・ジッターバッファを全部足して、この範囲に収める。" }],
        },
        { id: "core-jitter", l: "ジッター", ly: "L3", r: "混んでいるルーターでキューに待たされると、届く間隔がばらつく。受け手はジッターバッファで吸収する。", rel: ["ph-jbuf"] },
        { id: "core-loss", l: "パケット損失", ly: "L3", r: "RTP は再送しないので、失われた20ミリ秒の声はそのまま抜ける。数％を超えると聞き取りにくくなる。" },
      ],
    },

    /* ---------------- IP電話サービスのデータセンター ---------------- */
    {
      id: "stun", l: "STUNサーバー", zone: "dc", col: 0, row: 0, icon: "radar-2", t: false,
      v4: "198.51.100.30", v6: "2001:db8:100::30",
      d: "STUN の要求を受け、要求が届いたときの送信元のアドレスとポートを返すサーバー。NAT の内側の端末が、外から見た自分の姿を知るのに使う。",
      s: [RFC(8489, "STUN")],
      r: "電話機の RTP の受け口が、NAPT の外からどう見えるかを教える。",
      c: [
        { id: "stun-srv", l: "STUN のポート", t: false, ly: "L4", v: "UDP／TCP 3478", d: "STUN サーバーが待ち受ける既定のポート番号。TLS などで守るときは 5349 番を使う。", s: [RFC(8489, "STUN")], r: "電話機の Binding リクエストを 3478 番で受ける。", rel: ["ph-binding"] },
        { id: "stun-cookie", l: "マジッククッキー", t: false, ly: "L4", v: "0x2112A442", d: "STUN のヘッダーに必ず入る固定値。同じポートに来るほかのパケットと STUN を見分け、XOR-MAPPED-ADDRESS の計算にも使う。", s: [RFC(8489, "STUN")], r: "返事のアドレスとポートをこの値で XOR して入れる。", rel: ["ph-xma"] },
        { id: "stun-tid", l: "トランザクションID", t: false, ly: "L4", v: "96ビットの乱数", d: "STUN の要求ごとに付ける乱数。返事にも同じ値が入り、どの要求への返事かを結び付ける。", s: [RFC(8489, "STUN")], r: "電話機は自分が送った ID と同じ返事だけを受け入れる。" },
        { id: "stun-eim", l: "宛先によらない対応付け", t: false, ly: "L4", d: "NAT が、同じ内側のアドレスとポートからの通信には、宛先が変わっても同じ外側のポートを使う振る舞い（Endpoint-Independent Mapping）。", s: [RFC(4787, "NAT の UDP の振る舞い")], r: "STUN サーバーあてに作られた 62002 番が SBC あてにも使われるので、STUN で調べた値が役に立つ。そうでない NAT では SBC のメディアリレーが頼りになる。", rel: ["sbc-latch"] },
      ],
    },
    {
      id: "sbc", l: "SBC", full: "SBC（セッションボーダーコントローラー）", zone: "dc", col: 0, row: 1, icon: "shield-lock", t: false,
      v4: "198.51.100.10", v6: "2001:db8:100::10",
      d: "SIP の通信の境目に置く装置。中の構成を隠し、不正な呼を止め、NAT の内側の端末のために SIP と音声を中継する。",
      s: [RFC(5853, "SBC の要件")],
      r: "IP 電話サービスの入口。sip.example.jp はこの SBC で、SIP も RTP もいったんここを通る。",
      c: [
        { id: "sbc-b2bua", l: "B2BUA", t: false, ly: "L7", d: "Back-to-Back User Agent。受けた呼を一度終わらせ、反対側に新しい呼として出し直す SIP の中継のやり方。メッセージの中身を自由に書き換えられる。", s: [RFC(3261, "SIP"), RFC(5853, "SBC の要件")], r: "那覇側と取引先側で、別々のダイアログとして SIP をやり取りする。" },
        { id: "sbc-topo", l: "トポロジーの隠蔽", t: false, ly: "L7", d: "SIP のヘッダーや SDP に入っている、中のサーバーや端末のアドレスを消したり書き換えたりして、外に見せないこと。", s: [RFC(5853, "SBC の要件")], r: "取引先の電話機には、那覇の電話機や SIP サーバーのアドレスは見えず、SBC のアドレスだけが見える。" },
        {
          id: "sbc-nat", l: "NAT 越えの手助け", t: false, ly: "L4",
          d: "NAT の内側の端末に代わって、実際に届いた送信元のアドレスとポートを覚え、そこへ SIP と音声を送り返すこと。",
          s: [RFC(5853, "SBC の要件")],
          r: "Contact や SDP の私設アドレスを、NAPT の外側のアドレスに置き換えて扱う。",
          rel: ["ph-contact", "rt-alg"],
          c: [
            { id: "sbc-relay", l: "メディアリレー", t: false, ly: "L4", v: "SBC 198.51.100.10:20000〜", d: "SDP の受け口を自分のアドレスとポートに書き換え、両方の端末の RTP をいったん受けてから相手へ送り直すこと。", s: [RFC(5853, "SBC の要件")], r: "両方の事務所が NAPT の内側でも、それぞれが SBC へ送るだけで声が届く。", rel: ["ph-rtp"] },
            { id: "sbc-latch", l: "対称RTP", t: false, ly: "L4", d: "RTP を送るポートと受けるポートを同じにするやり方。受け手は、届いた RTP の送信元へ返せば NAT を通れる。", s: [RFC(4961, "対称 RTP")], r: "SBC は電話機から最初に届いた RTP の送信元 203.0.113.5:62002 を覚え、そこへ取引先の声を送る。" },
          ],
        },
        { id: "sbc-rr", l: "Record-Route", t: false, ly: "L7", d: "プロキシなどが要求に付けるヘッダー。これを付けた機器は、同じダイアログの後の要求（ACK・BYE など）も必ず通るようになる。", s: [RFC(3261, "SIP")], r: "ACK や BYE も SBC と SIP サーバーを通り、通話の記録と終わりを確実に把握できる。" },
        { id: "sbc-trans", l: "コーデックの変換", t: false, ly: "L7", d: "両端の端末に共通のコーデックがないとき、SBC が音声をいったん復号して別のコーデックで符号化し直すこと（トランスコーディング）。", s: [RFC(5853, "SBC の要件")], r: "この例では両方が G.711 を使えるので変換しない。変換すると処理の遅延と音質の低下が加わる。", rel: ["ph-codecneg"] },
        { id: "sbc-acl", l: "アクセス制御", t: false, ly: "L7", d: "登録した端末からの SIP だけを受け付け、知らない相手からの呼や大量の要求を止めること。", s: [RFC(5853, "SBC の要件")], r: "SIP の 5060 番はよく狙われる。不正な発信（なりすましの国際電話など）を入口で止める。" },
      ],
    },
    {
      id: "sip", l: "SIPサーバー", full: "SIP サーバー（レジストラ・プロキシ）", zone: "dc", col: 1, row: 1, icon: "server-cog", t: false,
      v4: "172.16.0.20", v6: "2001:db8:100:1::20",
      d: "SIP の登録を受け付け（レジストラ）、呼び出しを相手の居場所へ取り次ぐ（プロキシ）サーバー。",
      s: [RFC(3261, "SIP")],
      r: "那覇と取引先の電話機の登録を覚え、INVITE を取引先の電話機へ取り次ぐ。",
      c: [
        { id: "sip-registrar", l: "レジストラ", t: false, ly: "L7", d: "REGISTER を受け、URI と、その端末に届く宛先（Contact）の対応を登録するサーバー。", s: [RFC(3261, "SIP")], r: "sip:naha01@example.jp は SBC を通った先のこの宛先、と覚える。", rel: ["ph-register"], c: [{ id: "sip-location", l: "ロケーションサービス", t: false, ly: "L7", d: "レジストラが登録した URI と Contact の対応を蓄え、プロキシの問い合わせに答える仕組み。", s: [RFC(3261, "SIP")], r: "INVITE の宛先 tokyo01 が今どこにいるかを答える。" }] },
        { id: "sip-auth", l: "認証の確認", t: false, ly: "L7", d: "端末が返したダイジェストの値を、サーバーが同じ計算をして確かめること。合えば正しいパスワードを知っていると分かる。", s: [RFC(3261, "SIP"), RFC(8760, "SIP のダイジェスト認証の更新")], r: "合わなければ登録も発信も受け付けない。", rel: ["ph-digest"] },
        { id: "sip-proxy", l: "SIPプロキシ", t: false, ly: "L7", d: "SIP の要求を受け、宛先の URI の居場所を調べて次へ取り次ぐサーバー。応答は来た道（Via）を逆にたどって返る。", s: [RFC(3261, "SIP")], r: "ロケーションサービスで取引先の電話機の宛先を引き、INVITE を SBC 経由で送る。声の RTP は通らない。", rel: ["sip-location"] },
        { id: "sip-pbx", l: "PBX", ly: "L7", r: "昔は事務所に置いた電話の交換機の働きを、このサーバーがクラウドで受け持つ（クラウド PBX）。内線の転送や代表番号もここで扱う。" },
      ],
    },

    /* ---------------- 取引先の事務所LAN（東京） ---------------- */
    {
      id: "prt", l: "ルーター", full: "取引先のルーター", zone: "partner", col: 0, row: 1, icon: "router", t: false,
      d: "取引先の事務所の LAN とプロバイダの回線をつなぐルーター。NAPT・ファイアウォール・QoS を受け持つ。",
      s: [RFC(4787, "NAT の UDP の振る舞い")],
      r: "SBC から届いた INVITE と声を、取引先の電話機へ通す。",
      c: [
        { id: "prt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.0.2.7:63000 ⇔ 192.168.30.40:5060", r: "取引先の電話機の登録で作られた対応を使って、外からの INVITE を中の電話機へ戻す。" },
        { id: "prt-keep", l: "接続の維持", full: "接続の維持（キープアライブ）", t: false, ly: "L4", v: "例：30秒ごと", d: "NAT やファイアウォールの対応が消えないよう、端末が SIP の宛先へ定期的に小さなパケット（STUN や空行）を送ること。", s: [RFC(5626, "SIP の NAT 越えの接続の維持")], r: "取引先の電話機が待ち受けの間も送り続けているので、着信の INVITE がルーターを通れる。", rel: ["rt-timeout"] },
        { id: "prt-prio", l: "優先制御", ly: "L3", r: "取引先の側でも、声のパケットを先に電話機へ送る。" },
      ],
    },
    {
      id: "psw", l: "スイッチ", full: "取引先の PoE スイッチ", zone: "partner", col: 1, row: 1, icon: "network", t: false,
      d: "取引先の事務所の L2 スイッチ。電話機に電力を送り、音声 VLAN でフレームを運ぶ。",
      s: [IEEE1, IEEE3],
      r: "ルーターから届いた声を、取引先の電話機のポートへ送る。",
      c: [{ id: "psw-vvlan", l: "音声VLAN", tc: ["ccna"], ly: "L2", v: "音声 VLAN 30", r: "取引先でも、電話機の声は PC と別の VLAN で運ぶ。" }],
    },
    {
      id: "pphone", l: "取引先の電話機", full: "IP 電話機（東京の取引先）", zone: "partner", col: 2, row: 1, icon: "device-landline-phone", t: false,
      v4: "192.168.30.40", v6: "2001:db8:2:30::40",
      d: "取引先の事務所の IP 電話機。同じ IP 電話サービスに sip:tokyo01@example.jp で登録している。",
      s: [RFC(3261, "SIP")],
      r: "那覇からの INVITE を受けて鳴り、受話器を取ると 200 OK を返す。",
      c: [
        { id: "pp-ring", l: "着信と呼び出し", t: false, ly: "L7", v: "180 Ringing", d: "INVITE を受けた UAS が、利用者に知らせるためにベルを鳴らし、相手に 180 Ringing を返すこと。", s: [RFC(3261, "SIP")], r: "受話器を取るまで 180 Ringing の状態が続く。", rel: ["ph-180"] },
        { id: "pp-answer", l: "SDPアンサー", t: false, ly: "L7", v: "m=audio 30000 RTP/AVP 0 101", d: "オファーに答えて返す SDP。自分の受け口と、オファーの中から選んだコーデックを書く。", s: [RFC(3264, "SDP のオファー／アンサー")], r: "G.729 を外し、PCMU と DTMF を残して 200 OK に入れる。", rel: ["ph-codecneg"] },
        { id: "pp-play", l: "復号と再生", t: false, ly: "L7", d: "ジッターバッファから取り出した RTP の中身を、コーデックで元の音の値に戻し、タイムスタンプどおりの間隔で鳴らすこと。", s: [RFC(3550, "RTP")], r: "G.711 の値を音に戻して受話器から流す。抜けたパケットの分は、前の音でつなぐなどしてごまかす。", rel: ["ph-jbuf"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "sw"], ["sw", "rt"], ["rt", "isprt"], ["isprt", "core"],
    ["core", "stun"], ["core", "sbc"], ["sbc", "sip"],
    ["core", "prt"], ["prt", "psw"], ["psw", "pphone"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "電話機を PoE スイッチにつなぐ。LAN ケーブルから電気をもらって起動し、LLDP-MED で音声 VLAN 20 と付ける印（CoS 5・DSCP 46）を教わる。", path: ["sw", "phone"], on: ["sw-poe", "ph-lldpmed", "sw-lldp", "sw-vvlan"] },
    { ip: 4, t: "音声 VLAN の中で DHCP を使い、192.168.20.50・デフォルトゲートウェイ・DNS サーバーをもらう。フレームには VLAN 20 のタグが付く。", path: ["phone", "sw", "rt", "sw", "phone"], pk: [
      { seg: ["phone", "rt"], dmac: "ff:ff:ff:ff:ff:ff", smac: "00:00:5E:00:53:50", "VLAN": "20", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "中身": "DHCPDISCOVER", note: "まだアドレスがないので、送信元 0.0.0.0 のブロードキャスト。電話機が VLAN 20 のタグを付け、スイッチはタグのままトランクで運ぶ。" },
      { seg: ["rt", "phone"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:01", "VLAN": "20", sip: "192.168.20.1", dip: "192.168.20.50", ttl: "64", sport: "67", dport: "68", "中身": "DHCPOFFER → ACK", note: "ルーターの VLAN 20 の口が答え、192.168.20.50 とゲートウェイ 192.168.20.1 を渡す。" },
    ], on: ["ph-ipconf", "ph-dhcp", "rt-dhcpd", "sw-dot1q", "sw-trunk", "ph-private", "ph-gw"] },
    { ip: 6, t: "ルーターの RA でプレフィックス 2001:db8:1:20::/64 を知り、SLAAC で 2001:db8:1:20::50 を作る。", path: ["rt", "sw", "phone"], on: ["ph-ipconf", "rt-ra", "ph-slaac", "ph-lla", "ph-gua", "sw-dot1q", "sw-trunk", "ph-gw"] },
    { t: "SIP サーバーの場所を DNS で調べる。NAPTR で UDP を選び、SRV で sip.example.jp:5060、最後に A（IPv6 は AAAA）で SBC のアドレスを得る。", path: ["phone", "sw", "rt", "isprt", "rt", "sw", "phone"], on: ["isp-dns", "isp-naptr", "isp-srv", "isp-a", "isp-aaaa"] },
    { ip: 4, t: "RTP に使う 49170 番から STUN の Binding リクエストを送る。ルーターの NAPT が 203.0.113.5:62002 に書き換え、変換表に覚える。", path: ["phone", "sw", "rt", "isprt", "core", "stun"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", sip: "192.168.20.50", dip: "198.51.100.30", ttl: "64", sport: "49170", dport: "3478" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.30", ttl: "63", sport: "62002", dport: "3478", note: "NAPT で送信元が 203.0.113.5:62002 になる。プロバイダ側の口なので VLAN のタグは外れる。" },
      { seg: ["core", "stun"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.30", ttl: "55", sport: "62002", dport: "3478", note: "那覇から東京まで、途中のルーターの数だけ TTL が減る。STUN サーバーはこの送信元をそのまま答えに入れる。" },
    ], on: ["ph-stun", "ph-binding", "rt-napt", "rt-map", "stun-srv"] },
    { ip: 4, t: "STUN サーバーが XOR-MAPPED-ADDRESS に 203.0.113.5:62002 を入れて返す。電話機は外から見た自分の受け口を知る。", path: ["stun", "core", "isprt", "rt", "sw", "phone"], on: ["ph-xma", "stun-tid", "stun-cookie", "stun-eim", "rt-spi"] },
    { ip: 6, t: "IPv6 には NAPT がないので STUN はいらない。電話機のアドレスがそのまま外から見えるアドレスで、ルーターのファイアウォールは内から出た通信の戻りだけを通す。", path: ["phone", "sw", "rt"], on: ["ph-slaac", "rt-spi", "ph-cline"] },
    { t: "REGISTER を SBC へ送る。Via に rport を付け、DSCP は SIP 向けの印にする。SBC は SIP サーバーへ取り次ぐ。", path: ["phone", "sw", "rt", "isprt", "core", "sbc", "sip"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", sip: ["192.168.20.50", "2001:db8:1:20::50"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "64", sport: "5060", dport: "5060", "DSCP": "24（CS3）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1:20::50"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "63", sport: ["62000", "5060"], dport: "5060", "DSCP": "24（CS3）", note: "IPv4 は NAPT で 203.0.113.5:62000 に。Via の中は 192.168.20.50 のままなので、SBC は rport で実際の送信元へ返す。" },
      { seg: ["core", "sbc"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:22", sip: ["203.0.113.5", "2001:db8:1:20::50"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "55", sport: ["62000", "5060"], dport: "5060", "DSCP": "24（CS3）" },
      { seg: ["sbc", "sip"], dmac: "00:00:5E:00:53:33", smac: "00:00:5E:00:53:32", sip: ["172.16.0.1", "2001:db8:100:1::1"], dip: ["172.16.0.20", "2001:db8:100:1::20"], ttl: "64", sport: "5060", dport: "5060", note: "SBC は B2BUA として SIP を終わらせ、中の SIP サーバーへは自分の内側のアドレスから送り直す。" },
    ], on: ["ph-sip", "ph-register", "ph-sipmsg", "ph-sipport", "ph-via", "ph-cs3", "sbc-b2bua"] },
    { t: "SIP サーバーが 401 Unauthorized と nonce を返す。応答は rport で、NAPT の外側のポートへ届く。", path: ["sip", "sbc", "core", "isprt", "rt", "sw", "phone"], on: ["ph-401", "ph-digest", "ph-chal", "ph-status", "ph-via", "rt-map"] },
    { t: "電話機が nonce とパスワードから計算した値を付けて REGISTER を送り直す。サーバーが確かめ、Contact をロケーションサービスに登録して 200 OK を返す。", path: ["phone", "sw", "rt", "isprt", "core", "sbc", "sip"], on: ["ph-digest", "sip-auth", "sip-registrar", "sip-location", "ph-contact", "ph-expires", "sbc-nat"] },
    { t: "取引先の電話機も同じように登録済み。待ち受けの間も数十秒ごとにキープアライブを送り、ルーターの対応を消さないようにしている。", path: ["pphone", "psw", "prt", "core", "sbc"], on: ["prt-keep", "prt-napt", "rt-timeout"] },
    { t: "受話器を上げて取引先の番号を押す。電話機は SDP のオファー（受け口と PCMU・G.729・DTMF）を入れた INVITE を作る。", path: ["phone"], on: ["ph-invite", "ph-ua", "ph-uri", "ph-sdp", "ph-offer", "ph-cline", "ph-mline", "ph-codec", "ph-g729", "ph-dtmf"] },
    { t: "INVITE を SBC へ送り、SIP サーバーまで届く。サーバーはまず 100 Trying を返し、送り直しを止めさせる。", path: ["phone", "sw", "rt", "isprt", "core", "sbc", "sip", "sbc", "core", "isprt", "rt", "sw", "phone"], on: ["ph-invite", "ph-100", "sbc-acl", "sip-auth"] },
    { t: "SIP サーバーがロケーションサービスで tokyo01 の宛先を引き、SBC へ戻す。SBC は SDP の受け口を自分のアドレスに書き換え、取引先の電話機へ INVITE を送る。", path: ["sip", "sbc", "core", "prt", "psw", "pphone"], pk: [
      { seg: ["sip", "sbc"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:33", sip: ["172.16.0.20", "2001:db8:100:1::20"], dip: ["172.16.0.1", "2001:db8:100:1::1"], ttl: "64", sport: "5060", dport: "5060", "SDP": ["c=IN IP4 203.0.113.5・m=audio 62002", "c=IN IP6 2001:db8:1:20::50・m=audio 49170"] },
      { seg: ["sbc", "core"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:31", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.0.2.7", "2001:db8:2:30::40"], ttl: "64", sport: "5060", dport: ["63000", "5060"], "SDP": ["c=IN IP4 198.51.100.10・m=audio 20002", "c=IN IP6 2001:db8:100::10・m=audio 20002"], note: "SBC が SDP の受け口を自分のアドレスとポートに書き換える。取引先には那覇の住所が見えない。" },
      { seg: ["prt", "pphone"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:41", "VLAN": "30", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.168.30.40", "2001:db8:2:30::40"], ttl: "57", sport: "5060", dport: "5060", "SDP": ["c=IN IP4 198.51.100.10・m=audio 20002", "c=IN IP6 2001:db8:100::10・m=audio 20002"], note: "IPv4 は取引先のルーターが登録で作った対応 63000 ⇔ 192.168.30.40:5060 で宛先を戻す。" },
    ], on: ["sip-proxy", "sip-location", "sbc-topo", "sbc-relay", "sbc-trans", "prt-napt", "sip-pbx"] },
    { t: "取引先の電話機が鳴り、180 Ringing を返す。那覇の電話機は呼び出し音を鳴らす。", path: ["pphone", "psw", "prt", "core", "sbc", "sip", "sbc", "core", "isprt", "rt", "sw", "phone"], on: ["pp-ring", "ph-180", "ph-status"] },
    { t: "取引先が受話器を取る。SDP のアンサーに PCMU と DTMF を残した 200 OK が返り、G.711 μ-law で話すことが決まる。", path: ["pphone", "psw", "prt", "core", "sbc", "sip", "sbc", "core", "isprt", "rt", "sw", "phone"], on: ["pp-answer", "ph-200", "ph-codecneg", "ph-g711", "ph-dialog"] },
    { t: "那覇の電話機が ACK を返し、通話（ダイアログ）が始まる。ここまでが SIP の呼の確立。", path: ["phone", "sw", "rt", "isprt", "core", "sbc", "sip", "sbc", "core", "prt", "psw", "pphone"], on: ["ph-ack", "ph-dialog", "sbc-b2bua", "sbc-rr"] },
    { t: "声を 8kHz で標本化し、G.711 で 20ミリ秒ぶん（160バイト）ずつ RTP に入れる。PT 0、番号は1ずつ、タイムスタンプは 160 ずつ増える。", path: ["phone"], on: ["ph-voip", "ph-pcm", "ph-sample", "ph-quant", "ph-ptime", "ph-rtp", "ph-rtphdr", "ph-pt", "ph-rtpseq", "ph-rtpts", "ph-ssrc", "ph-bw"] },
    { t: "電話機は RTP に DSCP 46（EF）を付け、VLAN 20 のタグに CoS 5 を入れて送る。スイッチは電話機の印を信じて先に送る。", path: ["phone", "sw", "rt"], on: ["ph-mark", "ph-ef", "ph-dscp", "sw-cos", "sw-trust", "ph-udphdr", "ph-rtpport"] },
    { ip: 4, t: "ルーターが DSCP 46 を見て優先キュー（LLQ）に入れ、シェーピングした回線へ先に送り出す。NAPT が送信元を 203.0.113.5:62002 に書き換える。", path: ["rt", "isprt"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "192.168.20.50", dip: "198.51.100.10", ttl: "64", sport: "49170", dport: "20000" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "DSCP": "46（EF）", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "62002", dport: "20000", note: "NAPT で送信元が 203.0.113.5:62002 に。タグと一緒に CoS は消えるが、IP の DSCP は残る。" },
    ], on: ["rt-qos", "rt-queue", "rt-class", "rt-llq", "rt-pq", "rt-cbwfq", "rt-shaping", "rt-napt", "rt-global", "rt-map"] },
    { ip: 6, t: "ルーターが DSCP 46 を見て優先キュー（LLQ）に入れ、シェーピングした回線へ先に送り出す。送信元 2001:db8:1:20::50 は書き換えない。", path: ["rt", "isprt"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:50", "VLAN": "20", "CoS": "5", "DSCP": "46（EF）", sip: "2001:db8:1:20::50", dip: "2001:db8:100::10", ttl: "64", sport: "49170", dport: "20000" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "DSCP": "46（EF）", sip: "2001:db8:1:20::50", dip: "2001:db8:100::10", ttl: "63", sport: "49170", dport: "20000", note: "IPv6 はアドレスもポートもそのまま。タグと CoS は外れ、DSCP（トラフィッククラス）は残る。" },
    ], on: ["rt-qos", "rt-queue", "rt-class", "rt-llq", "rt-pq", "rt-cbwfq", "rt-shaping", "ph-gua", "rt-spi"] },
    { t: "海底ケーブルと基幹回線を通って東京の IX へ。インターネットはベストエフォートで、EF の印が守られるとは限らない。遅延・ジッター・損失がここで生まれる。", path: ["isprt", "core", "sbc"], pk: [
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", "DSCP": "46（EF）", sip: ["203.0.113.5", "2001:db8:1:20::50"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "62", sport: ["62002", "49170"], dport: "20000" },
      { seg: ["core", "sbc"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:22", "DSCP": "46 か 0", sip: ["203.0.113.5", "2001:db8:1:20::50"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "55", sport: ["62002", "49170"], dport: "20000", note: "途中のルーターの数だけ TTL が減る。網によっては DSCP を 0 に書き換え、優先されないまま届く。" },
    ], on: ["isp-ftth", "isp-be", "isp-diffserv", "core-cable", "core-bgp", "core-delay", "core-prop", "core-oneway", "core-jitter", "core-loss"] },
    { t: "SBC は最初に届いた RTP の送信元を覚え（対称 RTP）、取引先の電話機へ送り直す。取引先のルーターは登録で作られた対応で中へ通す。", path: ["sbc", "core", "prt", "psw", "pphone"], pk: [
      { seg: ["sbc", "core"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:31", "DSCP": "46（EF）", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.0.2.7", "2001:db8:2:30::40"], ttl: "64", sport: "20002", dport: ["63002", "30000"], note: "SBC が受けた RTP を取引先向けに送り直す。送信元・宛先・ポートがすべて新しくなる。" },
      { seg: ["core", "prt"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:23", "DSCP": "46（EF）", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.0.2.7", "2001:db8:2:30::40"], ttl: "58", sport: "20002", dport: ["63002", "30000"] },
      { seg: ["prt", "pphone"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:41", "VLAN": "30", "CoS": "5", "DSCP": "46（EF）", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.168.30.40", "2001:db8:2:30::40"], ttl: "57", sport: "20002", dport: "30000", note: "IPv4 は取引先のルーターの NAPT が宛先を 192.168.30.40:30000 に戻す。音声 VLAN 30 のタグを付けて電話機へ。" },
    ], on: ["sbc-relay", "sbc-latch", "sbc-nat", "prt-napt", "prt-prio", "psw-vvlan"] },
    { t: "取引先の電話機がジッターバッファでばらつきをならし、タイムスタンプどおりに G.711 を復号して鳴らす。", path: ["pphone"], on: ["pp-play", "ph-jbuf", "ph-rtpts", "core-jitter"] },
    { t: "取引先の声も同じように SBC を通って那覇へ届く。SBC は覚えた送信元へ送るので、事務所の NAPT とファイアウォールを通れる。", path: ["pphone", "psw", "prt", "core", "sbc", "core", "isprt", "rt", "sw", "phone"], on: ["sbc-latch", "rt-map", "rt-spi", "ph-jbuf"] },
    { t: "数秒ごとに RTCP の受信レポートで、失われた割合とジッターを知らせ合う。黙っている間は無音抑制で送るパケットを減らす。", path: ["phone", "sw", "rt", "isprt", "core", "sbc"], on: ["ph-rtcp", "ph-rr", "ph-vad", "ph-cn"] },
    { t: "話が終わって受話器を置くと BYE を送る。取引先の電話機が 200 OK を返し、両方とも RTP を止める。", path: ["phone", "sw", "rt", "isprt", "core", "sbc", "sip", "sbc", "core", "prt", "psw", "pphone"], on: ["ph-bye", "ph-dialog", "ph-200", "ph-srtp"] },
  ],

  /* 障害モード。after はふつうの手順をいくつ使うか、at は壊れている機器 */
  faults: [
    {
      id: "vlan-miss", l: "スイッチのトランクで音声 VLAN が通っていない",
      after: 1, at: "sw",
      steps: [
        { t: "電話機は教わったとおり VLAN 20 のタグを付けて DHCP の Discover（IPv6 では RS）を送る。ところがルーターへのトランクの許可 VLAN に 20 が入っておらず、スイッチが捨てる。", path: ["phone", "sw"], on: ["sw-dot1q", "sw-trunk", "sw-vvlan"] },
        { t: "何度送ってもルーターに届かず、アドレスもゲートウェイも決まらない。データ VLAN 10 のパソコンは普通に使えるので気づきにくい。", path: ["phone", "sw"], on: ["ph-ipconf", "ph-dhcp", "ph-slaac"] },
        { t: "電話機の画面に「ネットワークに接続できません」「登録されていません」と出て、発信も着信もできない。", path: ["phone"], on: ["ph-register"] },
      ],
      check: "スイッチでトランクの許可 VLAN（show interfaces trunk）と、電話機のポートの音声 VLAN（show interfaces switchport）を確かめる。ルーターの DHCP の払い出し記録に電話機の MAC があるかも見る。",
    },
    {
      id: "no-qos", l: "回線が混んで音声が待たされる（QoS の設定漏れ）",
      after: 19, at: "rt",
      steps: [
        { t: "ルーターの分類の設定が漏れていて、DSCP 46 の RTP が優先キューに入らない。誰かの大きなファイルのアップロードと同じ待ち行列で、上りの回線の前に並ばされる。", path: ["rt", "isprt"], on: ["rt-qos", "rt-class", "rt-queue", "rt-shaping"] },
        { t: "待ち時間が毎回ばらつき、あふれたパケットは捨てられる。SBC に届く RTP の間隔が 20ミリ秒からぶれ、ジッターと損失が増える。", path: ["isprt", "core", "sbc"], on: ["core-jitter", "core-loss", "core-delay"] },
        { t: "ジッターバッファでならしきれず、取引先には那覇の声が途切れたり、機械のような声に聞こえたりする。RTCP の受信レポートにも損失とジッターが出る。", path: ["sbc", "core", "prt", "psw", "pphone"], on: ["ph-jbuf", "ph-rr", "pp-play"] },
      ],
      check: "電話機の通話の統計や RTCP で損失率とジッターを見る。ルーターでキューの長さと捨てた数（show policy-map interface など）を見て、音声の分類と LLQ が効いているか確かめる。",
    },
    {
      id: "one-way", l: "ルーターの SIP ALG が書き換えを誤って片通話になる",
      after: 24, at: "rt",
      steps: [
        { t: "事務所のルーターの SIP ALG が SDP を勝手に書き換え、RTP 用に別の対応を作っていた。取引先の声は SBC が覚えた 203.0.113.5:62002 宛てに届くが、変換表の行と食い違い、ファイアウォールが外からの通信として捨てる。", path: ["pphone", "psw", "prt", "core", "sbc", "core", "isprt", "rt"], on: ["rt-napt", "rt-map", "rt-spi", "sbc-latch"] },
        { t: "那覇から取引先への向きは、電話機から出た RTP なので普通に通っている。呼の確立（SIP）も済んでいて、通話時間も進む。", path: ["phone", "sw", "rt", "isprt", "core", "sbc"], on: ["ph-rtp", "ph-dialog"] },
        { t: "那覇の電話機では相手の声が聞こえず（片通話）、取引先には那覇の声が聞こえる。那覇の電話機の受信レポートでは、届いた RTP が0のまま。", path: ["phone"], on: ["ph-rr", "ph-jbuf"] },
      ],
      check: "片方向だけ聞こえる → NAT・ファイアウォールで RTP の戻りが止まっている。ルーターの SIP ALG を切り、変換表とパケットキャプチャで RTP の宛先ポートと変換表の行を比べる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    dot1q: {
      title: "IEEE 802.1Q タグ付きフレーム（音声 VLAN）", src: [IEEE1],
      fields: [
        ["宛先MACアドレス", 48, "ルーターの MAC アドレス 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "電話機の MAC アドレス 00:00:5E:00:53:50。"],
        ["TPID", 16, "0x8100。ここにタイプではなく 0x8100 があることで、タグ付きだと分かる。"],
        ["PCP（CoS）", 3, "優先度（0〜7）。音声は 5。"],
        ["DEI", 1, "混雑したとき先に捨ててよい印。もとは CFI。"],
        ["VID", 12, "VLAN の番号。音声 VLAN の 20。"],
        ["タイプ", 16, "もとのフレームのタイプ。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP", 6, "優先度の印。音声の RTP は EF（46）。"], ["ECN", 2, "混雑の通知に使う。"],
        ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。G.711 の 20ミリ秒なら 200。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.20.50（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "SBC の 198.51.100.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6"), RFC(2474, "DS フィールド")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "上位6ビットが DSCP（音声は EF の 46）、下位2ビットが ECN。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。G.711 の 20ミリ秒なら 180。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1:20::50。"], ["宛先IPアドレス", 128, "SBC の 2001:db8:100::10。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "RTP なら 49170（NAPT のあとは 62002）、SIP なら 5060。"], ["宛先ポート", 16, "SBC の RTP の受け口、SIP なら 5060、STUN なら 3478。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。RTP の音声なら 8＋12＋160＝180。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    rtp: {
      title: "RTP ヘッダー", src: [RFC(3550, "RTP"), RFC(3551, "RTP の音声と映像のプロファイル")],
      fields: [
        ["バージョン（V）", 2, "2。"],
        ["パディング（P）", 1, "末尾に詰め物があるときに 1。"],
        ["拡張（X）", 1, "固定ヘッダーの後ろにヘッダー拡張が続くときに 1。"],
        ["CSRC数（CC）", 4, "後ろに並ぶ CSRC の数。ミキサーを通らなければ 0。"],
        ["マーカー（M）", 1, "区切りの印。音声では無音のあと話し始めた最初のパケットで 1 にすることがある。"],
        ["ペイロードタイプ（PT）", 7, "中身のコーデック。PCMU は 0、DTMF は SDP で決めた 101。"],
        ["シーケンス番号", 16, "パケットごとに1ずつ増える。初めの値は乱数。抜けや入れ替わりを見つける。"],
        ["タイムスタンプ", 32, "中身を取り込んだ時刻。G.711 は 8000Hz の刻みで、20ミリ秒ごとに 160 増える。"],
        ["SSRC", 32, "流れ1本ごとの識別子。向きごとに別の値。"],
        ["CSRCリスト", 0, "ミキサーが混ぜたときの元の送り手の SSRC（32ビット×CC 個）。2人の通話ではふつう空。"],
      ],
    },
    stun: {
      title: "STUN ヘッダー", src: [RFC(8489, "STUN")],
      fields: [
        ["先頭の2ビット", 2, "必ず 00。同じポートに来る RTP（先頭が 10）と見分ける手がかり。"],
        ["メッセージタイプ", 14, "種類。Binding リクエストは 0x0001、成功の返事は 0x0101。"],
        ["メッセージ長", 16, "ヘッダー20バイトを除いた属性の長さ（バイト）。"],
        ["マジッククッキー", 32, "固定値 0x2112A442。XOR-MAPPED-ADDRESS の XOR にも使う。"],
        ["トランザクションID", 96, "要求と返事を結び付ける乱数。"],
        ["属性", 0, "返事には XOR-MAPPED-ADDRESS（外から見えた 203.0.113.5:62002 を XOR したもの）が入る（型・長さ・値の並び）。"],
      ],
    },
  },
};
