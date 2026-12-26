/*
  シナリオ63：那覇のお店の防犯カメラの映像をクラウドに録画し、店長がスマホで見る

  書き方（build.mjs が common/netmap/cctv.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp に準じた名前）を使う。
  主役は防犯カメラと録画。カメラは店の中の録画装置（NVR）に RTSP/RTP で高画質の映像を渡しつつ、
  自分から外へ TLS の接続を張ってクラウド録画サービスへ軽い映像を送る（店のルーターのポートは開けない）。
  カメラの台数（4台）・ビットレート・保存期間（30日）・クラウドの作りは仮の例。メーカー名やサービス名は出さない。
  映像の配信の仕組み（ABR・CDN・LL-HLS など）は live・video のシナリオ、センサーの IoT 基盤は iot のシナリオが詳しい。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const ONVIF_CORE = { label: "ONVIF「ONVIF Core Specification」（機器の発見は WS-Discovery、設定は SOAP の Web サービス）", href: "https://www.onvif.org/specs/core/ONVIF-Core-Specification.pdf" };
const ONVIF_T = { label: "ONVIF「Profile T」（H.264・H.265、HTTPS のストリーミング、動きと妨害の検知のイベント）", href: "https://www.onvif.org/profiles/profile-t/" };
const ONVIF_G = { label: "ONVIF「Profile G」（録画の設定と取り出し）", href: "https://www.onvif.org/profiles/profile-g/" };
const WSD = { label: "OASIS「Web Services Dynamic Discovery（WS-Discovery）Version 1.1」（UDP 3702、239.255.255.250・FF02::C）", href: "http://docs.oasis-open.org/ws-dd/discovery/1.1/os/wsdd-discovery-1.1-spec-os.html" };
const AF = { label: "IEEE 802.3af DTE Power via MDI Task Force（IEEE Std 802.3af-2003）", href: "https://www.ieee802.org/3/af/index.html" };
const AT = { label: "IEEE 802.3at DTE Power Enhancements Task Force（IEEE Std 802.3at-2009）", href: "https://www.ieee802.org/3/at/index.html" };
const NOTICE = { label: "NOTICE（総務省・NICT・ICT-ISAC）「NOTICEとは」（2019年2月20日から）", href: "https://notice.go.jp/about" };
const NOTICE_SAFE = { label: "NOTICE「ルーター / ネットワークカメラの安全な管理方法」", href: "https://notice.go.jp/safety" };
const IPA_PW = { label: "IPA「ネットワークカメラや家庭用ルータ等のIoT機器は利用前に必ずパスワードの変更を」（2016年11月）", href: "https://www.ipa.go.jp/security/anshin/mgdayori20161125.html" };
const PPC = { label: "個人情報保護委員会「犯罪予防や安全確保のためのカメラ画像利用に関する有識者検討会 報告書」（2023年3月。従来型防犯カメラの掲示・保存期間・安全管理措置）", href: "https://www.ppc.go.jp/files/pdf/cameragazou_yushikisyakentoukai_houkokusyo.pdf" };
const UPNP = { label: "Open Connectivity Foundation「UPnP Specifications」（Internet Gateway Device）", href: "https://openconnectivity.org/developer/specifications/upnp-resources/upnp/" };
const Q1 = { label: "IEEE 802.1Q（ブリッジと VLAN）", href: "https://www.ieee802.org/1/pages/802.1Q.html" };

export default {
  id: "cctv",
  order: 63,
  title: "那覇のお店の防犯カメラの映像をクラウドに録画し、店長がスマホで見る",
  lead: "那覇の店の IP カメラが PoE で動き、店内の録画装置（NVR）に RTSP/RTP で記録しつつ、外向きの TLS で東京のクラウド録画サービスへ映像を送る。動き検知で店長のスマホに通知が届き、WebRTC でライブを、HLS で録画を見るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "shop", label: "店の LAN（カメラと録画装置）", place: "okinawa", line: 0 },
    { id: "shopnet", label: "店の光回線", place: "okinawa", line: 0 },
    { id: "user", label: "店長のスマホと携帯の基地局", place: "okinawa", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "rec", label: "クラウド録画：受け口と保存", place: "tokyo", line: 0 },
    { id: "app", label: "クラウド録画：視聴と通知", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（店は那覇の国際通りあたり、店長は那覇の自宅、クラウドは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "店のカメラと店長のスマホ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とクラウド録画サービス", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 沖縄と東京をまたぐつながりの道（店の光回線も、スマホの携帯回線も、海底ケーブルと基幹回線を通る）
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 無線の区間（位置は仮の例）。店長のスマホから近くの基地局へ携帯の電波
    lines: [
      { l: "LTE／5G の電波", kind: "radio", pts: [[127.68, 26.21], [127.69, 26.24], [127.70, 26.26]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(7826, "RTSP 2.0"), RFC(3550, "RTP"), RFC(6184, "H.264 の RTP ペイロード"), RFC(7798, "H.265 の RTP ペイロード"), RFC(7616, "HTTP ダイジェスト認証"), RFC(8866, "SDP"),
    ONVIF_CORE, ONVIF_T, ONVIF_G, WSD, AF, AT, Q1,
    RFC(8446, "TLS 1.3"), RFC(6455, "WebSocket"), RFC(8825, "WebRTC の概要"), RFC(9429, "JSEP"), RFC(8445, "ICE"), RFC(8656, "TURN"), RFC(3711, "SRTP"), RFC(8216, "HLS"), RFC(8030, "Web Push"),
    RFC(2131, "DHCP"), RFC(4862, "SLAAC"), RFC(3022, "NAPT"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(4271, "BGP-4"),
    NOTICE, NOTICE_SAFE, IPA_PW, PPC, UPNP,
  ],
  devices: [
    /* ---------------- 店の LAN ---------------- */
    {
      id: "cam", l: "IPカメラ", full: "防犯カメラ（IP カメラ、レジの上）", zone: "shop", col: 0, row: 1, icon: "device-cctv", t: false,
      d: "映像を H.264 などで圧縮し、LAN の IP の通信で送り出すカメラ。ネットワークカメラともいう。録画装置やクラウドが映像を受け取って記録する。",
      s: [ONVIF_T],
      r: "このシナリオの出発点。店の4台のうちレジの上の1台。LAN ケーブル1本で電気をもらい、映像を NVR とクラウドの両方へ送る。",
      c: [
        {
          id: "cam-poe", l: "PoE", full: "PoE（受電する側）", ly: "L2",
          r: "電源工事なしで天井に付けられる。カメラは電気をもらう側（PD）。",
          rel: ["sw-pse"],
          c: [
            { id: "cam-pd", l: "PD", ly: "L2", v: "クラス 2（6.49W まで）の例", r: "スイッチに自分のクラス（使う電力の段階）を示し、それに合った電力をもらう。" },
            { id: "cam-poestd", l: "PoE の規格", ly: "L2", v: "IEEE 802.3af（PSE 側 15.4W）", r: "ふつうのカメラは 802.3af で足りる。赤外線ライトやヒーター付きの屋外カメラは 802.3at（30W）が要る。" },
            { id: "cam-lldp", l: "LLDP-MED", ly: "L2", r: "クラスより細かく、要る電力をスイッチと LLDP でやり取りできる機器もある。" },
          ],
        },
        {
          id: "cam-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(2131, "DHCP")],
          r: "店のルーターから設定をもらう。NVR が見失わないよう、ルーターで同じアドレスを予約しておく。",
          c: [
            { id: "cam-dhcp", l: "DHCP", ly: "L7", ip: 4, v: "192.168.20.31（予約）", r: "MAC アドレスで予約した決まったアドレスをもらう。" },
            { id: "cam-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:20::31", r: "ルーターの RA のプレフィックス 2001:db8:20::/64 から自分でアドレスを作る。" },
            { id: "cam-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.20.1", v6: "fe80::1", r: "クラウドや NTP サーバーなど店の外へのパケットを渡す出口。NVR へは渡さず直接送る。", rel: ["rt-dgw"] },
            { id: "cam-dns", l: "DNS", ly: "L7", v4: "rec.example.jp → 198.51.100.60", v6: "rec.example.jp → 2001:db8:100::60", r: "クラウド録画の受け口の名前からアドレスを調べる。" },
            { id: "cam-ntp", l: "NTP", ly: "L7", v: "UDP 123", r: "映像に付ける時刻と、TLS の証明書の期限の確認に正しい時計が要る。録画は「何時何分」が証拠になる。" },
          ],
        },
        {
          id: "cam-codec", l: "コーデック", ly: "L7",
          r: "センサーの映像を圧縮する。圧縮しないと 1 台で数百 Mbps になり、LAN も回線も足りない。",
          c: [
            { id: "cam-h265", l: "H.265", ly: "L7", v: "1920×1080・15fps・4Mbps", r: "NVR へ送る高画質のメインストリーム。H.264 の約半分のビットレートで同じくらいの画質になり、ディスクが長く持つ。" },
            { id: "cam-h264", l: "H.264", ly: "L7", v: "1280×720・10fps・1Mbps", r: "クラウドへ送る軽いサブストリーム。スマホのブラウザでもそのまま再生しやすい。" },
            {
              id: "cam-dual", l: "メインとサブのストリーム", t: false, ly: "L7",
              d: "1台のカメラが、解像度やビットレートの違う映像を同時に複数作って送る機能。ONVIF ではプロファイルごとに別の映像の設定を持てる。",
              s: [ONVIF_CORE],
              r: "店内の NVR には高画質、細い上り回線を通るクラウドには軽い映像と使い分ける。",
            },
            { id: "cam-res", l: "解像度", ly: "L7", v: "1920×1080", r: "顔や紙幣が見分けられるかは解像度とカメラの位置で決まる。" },
            { id: "cam-fps", l: "フレームレート", ly: "L7", v: "15fps", r: "防犯なら 10〜15fps で足りることが多い。下げるほどビットレートとディスクが減る。" },
            { id: "cam-inter", l: "フレーム間予測", ly: "L7", r: "前の画面との差だけを送る。動きの少ない夜の店内は差が小さく、データがぐっと減る。", c: [{ id: "cam-gop", l: "GOP", ly: "L7", v: "2秒（キーフレームの間隔）", r: "録画の再生は GOP の先頭（キーフレーム）からしか始められない。長すぎると時刻を選んだときに飛ぶ。" }] },
            { id: "cam-bitrate", l: "ビットレート", ly: "L7", v: "メイン 4Mbps／サブ 1Mbps", r: "1秒あたりのデータ量。上りの帯域と録画の容量は、これに台数と時間を掛けて見積もる。", rel: ["rt-upload", "nvr-disk"] },
          ],
        },
        {
          id: "cam-onvif", l: "ONVIF", t: false, ly: "L7",
          d: "IP カメラと録画装置などの映像機器が、メーカーをまたいでつながるための業界の規格。機器の発見・設定・映像の取り出し・イベントの通知を Web サービスの形で決めている。",
          s: [ONVIF_CORE, ONVIF_T],
          r: "NVR がこのカメラを見つけ、映像の URI を聞き出し、動き検知のイベントを受け取るのに使う。",
          rel: ["nvr-client"],
          c: [
            {
              id: "cam-wsd", l: "WS-Discovery", t: false, ly: "L7", v: "UDP 3702（239.255.255.250・FF02::C）",
              d: "LAN の中の機器を、マルチキャストの Probe で探し、当てはまる機器がユニキャストの ProbeMatch で自分の住所を返す仕組み。ONVIF の機器の発見に使う。",
              s: [WSD, ONVIF_CORE],
              r: "NVR の Probe に、カメラが ProbeMatch で ONVIF の窓口の URL を返す。ルーターは越えない。",
            },
            { id: "cam-soap", l: "SOAP", ly: "L7", v: "GetProfiles・GetStreamUri", r: "XML のメッセージを HTTP で送り、プロファイルの一覧や RTSP の URI を聞き出す。" },
          ],
        },
        {
          id: "cam-rtsp", l: "RTSP", full: "RTSP（RTSP 2.0、RFC 7826）", ly: "L7",
          r: "NVR の頼みを受けて映像を出す。DESCRIBE → SETUP → PLAY の順に操作され、映像そのものは RTP で送る。",
          rel: ["nvr-client"],
          c: [
            { id: "cam-554", l: "554番ポート", t: false, ly: "L4", v: "TCP 554", d: "RTSP のサーバーが待ち受ける決まったポート番号。TLS で守る rtsps は TCP 322 番。", s: [RFC(7826, "RTSP 2.0")], r: "NVR がこの番号へ TCP でつなぐ。店の LAN の中だけで使い、外には開けない。" },
            {
              id: "cam-digest", l: "ダイジェスト認証", t: false, ly: "L7",
              d: "パスワードそのものを送らず、サーバーが出した乱数（nonce）とパスワードから作ったハッシュ値を返して本人を確かめる HTTP の認証方式。RTSP でも使う。",
              s: [RFC(7616, "HTTP ダイジェスト認証"), RFC(7826, "RTSP 2.0")],
              r: "最初の DESCRIBE に 401 を返し、NVR がハッシュ値を付けて送り直す。初期パスワードのままでは意味がない。",
              rel: ["cam-pass"],
              c: [
                { id: "cam-nonce", l: "ナンス", full: "ナンス（nonce）", t: false, ly: "L7", d: "認証のたびにサーバーが作って渡す、使い捨ての値。ダイジェスト認証では WWW-Authenticate の nonce に入り、クライアントはこれを含めてハッシュ値を計算する。", s: [RFC(7616, "HTTP ダイジェスト認証")], r: "カメラが毎回変える乱数。盗み聞きした値を後で使い回されても通らない。" },
                { id: "cam-hashfn", l: "ハッシュ関数", ly: "L7", v: "SHA-256", r: "ユーザー名・パスワード・nonce などから返す値を作る。元のパスワードには戻せない。" },
              ],
            },
            { id: "cam-sdp", l: "SDP", t: false, ly: "L7", v: "m=video 0 RTP/AVP 96／a=rtpmap:96 H265/90000", d: "Session Description Protocol。メディアの種類・コーデック・RTP のペイロードタイプなどを文字で書き表す形式。RTSP の DESCRIBE の答えや WebRTC の申し出に使う。", s: [RFC(8866, "SDP"), RFC(7826, "RTSP 2.0")], r: "DESCRIBE の答えに入り、映像が H.265 でペイロードタイプ 96 だと NVR に伝える。" },
            { id: "cam-interleave", l: "インターリーブ", full: "インターリーブ（RTP を RTSP の TCP に混ぜる）", t: false, ly: "L4", d: "RTP と RTCP のパケットを、RTSP の TCP の接続の中に「$・チャネル番号・長さ」を前に付けて混ぜて送る方法。UDP が通らない道で使う。", s: [RFC(7826, "RTSP 2.0")], r: "店の LAN では UDP で足りるので使わない。UDP を通さない場所の NVR なら、これに切り替える。" },
            { id: "cam-rtsps", l: "rtsps", full: "rtsps（RTSP over TLS）", t: false, ly: "TLS", v: "TCP 322", d: "RTSP を TLS で守って使う URI の形。決まったポートは TCP 322 番。", s: [RFC(7826, "RTSP 2.0")], r: "店の LAN でも盗み見が心配なら、カメラが対応していれば rtsps にする。" },
            { id: "cam-session", l: "SETUPとPLAY", t: false, ly: "L7", v: "Session: 12345678", d: "RTSP で、SETUP がメディアの運び方（RTP の宛先ポートなど）を決めてセッションを作り、PLAY でそのセッションの送信を始めさせる手順。", s: [RFC(7826, "RTSP 2.0")], r: "NVR が RTP を受けるポートを知らせ、PLAY で送信が始まる。" },
          ],
        },
        {
          id: "cam-rtp", l: "RTP", ly: "L4", v: "UDP 6970 → 5000",
          r: "H.265 の映像を小さく切って UDP で NVR へ送る。順番の番号と時刻の印で、受け手が並べ直す。",
          c: [
            { id: "cam-rtcp", l: "RTCP", t: false, ly: "L4", v: "UDP 6971 ⇔ 5001", d: "RTP と対で使う制御のプロトコル。届いたパケットの数・失われた割合・ジッターなどを送り合い、送り手は受け手の様子を知る。", s: [RFC(3550, "RTP")], r: "NVR がパケット損失の割合を返し、LAN の品質が分かる。" },
            { id: "cam-jitter", l: "ジッター", ly: "L4", r: "届く間隔のばらつき。NVR は少しためてから並べ直して記録する。" },
            { id: "cam-loss", l: "パケット損失", ly: "L4", r: "RTP は再送しないので、落ちると映像が一瞬崩れる。店の LAN の中なら、ほぼ起きない。" },
            { id: "hdr-rtp", hdr: "rtp" },
            { id: "hdr-udp", hdr: "udp" },
          ],
        },
        {
          id: "cam-motion", l: "動き検知", t: false, ly: "L7",
          d: "映像の前後のフレームの差から、決めた範囲で動きがあったことを見つけ、イベントとして知らせる機能。ONVIF では動きや妨害（向きを変えられた・覆われた）を検知のイベントとして扱う。",
          s: [ONVIF_T],
          r: "閉店後にレジの前の範囲で動きがあれば、NVR とクラウドの両方にイベントを送る。",
          rel: ["pu-push"],
          c: [{ id: "cam-tamper", l: "妨害の検知", t: false, ly: "L7", d: "カメラの向きを変えられた・レンズを覆われたなど、撮れなくする行為を映像の急な変化から見つけてイベントにする機能。", s: [ONVIF_T], r: "レンズにスプレーをかけられても、その瞬間に通知が届く。" }],
        },
        {
          id: "cam-cloud", l: "クラウドへの送信", full: "クラウドへの送信（外向きの接続）", t: false, ly: "L4", v: "TCP 50300 → 443",
          d: "LAN の中の機器のほうからクラウドのサーバーへ TCP の接続を始め、つないだままにして映像やイベントを送る作り。返事は NAPT やファイアウォールを自動で通る。",
          s: [RFC(3022, "NAPT"), RFC(6455, "WebSocket")],
          r: "カメラから rec.example.jp の 443 番へつなぎに行く。外から店に入る道は作らないので、ルーターのポート開放が要らない。",
          rel: ["rt-stateful", "ing-tls"],
          c: [
            { id: "cam-tls", l: "TLS 1.3", ly: "TLS", r: "映像は店の外を通るので必ず暗号化する。受け口の証明書も確かめる。" },
            { id: "cam-srvcert", l: "サーバ証明書", ly: "TLS", v: "CN=rec.example.jp", r: "受け口の証明書が rec.example.jp のもので期限内かを確かめる。時計が狂っていると失敗する。", rel: ["cam-ntp"] },
            { id: "cam-clicert", l: "クライアント証明書", ly: "TLS", v: "CN=cam-naha-shop01-1", r: "工場で入れた1台ごとの証明書。ID とパスワードではなく、これで「登録済みのカメラ」と示す。", rel: ["ing-auth"] },
            { id: "cam-ws", l: "WebSocket", ly: "L7", v: "wss://rec.example.jp/ingest", r: "TLS の上で双方向に送り続ける。カメラからは映像とイベント、クラウドからは「ライブを出して」などの指示が来る。" },
            { id: "cam-keepalive", l: "キープアライブ", full: "キープアライブ（WebSocket の Ping／Pong）", t: false, ly: "L7", v: "30秒ごと", d: "WebSocket で、相手が生きているかを確かめるために送る Ping の制御フレームと、それに答える Pong。", s: [RFC(6455, "WebSocket")], r: "映像が止まっても接続を生かし、ルーターの NAPT の対応も消えないようにする。" },
            { id: "hdr-tcp", hdr: "tcp" },
            { id: "hdr-ip4", hdr: "ip4" },
            { id: "hdr-ip6", hdr: "ip6" },
          ],
        },
        {
          id: "cam-pass", l: "初期パスワード", ly: "L7",
          r: "設置した日に、長く複雑な管理用パスワードに変える。型番ごとに同じ初期値は説明書やネットで知られている。",
          c: [
            { id: "cam-iot", l: "IoT", ly: "L7", r: "カメラは画面もキーボードもない IoT 機器。PC のように持ち主が日々気にかけないので、狙われやすい。" },
            {
              id: "cam-mirai", l: "Mirai", ly: "L7", r: "2016年に、初期パスワードのままのカメラやルーターを Telnet で乗っ取り、大規模な DDoS 攻撃に使ったマルウェア。",
              c: [
                { id: "cam-telnet", l: "Telnet", ly: "L7", r: "暗号化なしの遠隔ログイン。古いカメラでは開いたままのことがあり、Mirai はここを狙った。使わないなら止める。" },
                { id: "cam-dict", l: "辞書攻撃", ly: "L7", r: "型番ごとの初期パスワードやよくある語の一覧で、ログインを次々に試す。" },
                { id: "cam-botnet", l: "ボットネット", ly: "L7", r: "乗っ取られたカメラは、C&C サーバーの指令で攻撃に加わる。店の上り回線も攻撃の通り道になる。", c: [{ id: "cam-cc", l: "C&Cサーバ", ly: "L7", r: "乗っ取ったカメラに攻撃の指令を出すサーバー。" }, { id: "cam-ddos", l: "DDoS攻撃", ly: "L7", r: "たくさんのカメラが一斉に同じ相手へパケットを送り、相手のサービスを止める。" }] },
              ],
            },
            { id: "cam-notice", l: "NOTICE", ly: "L7", r: "総務省と NICT などが、推測されやすいパスワードの IoT 機器を探し、ISP を通じて持ち主に知らせる取り組み。ネットワークカメラも主な対象。", rel: ["rt-pf"], c: [{ id: "cam-darknet", l: "ダークネット", ly: "L7", r: "使われていないアドレスに届く通信を NICT が観測し、すでに感染してほかを探し回っている機器を見つける。" }] },
            { id: "cam-fw", l: "ファームウェアのセキュアアップデート", ly: "L7", r: "クラウドから届く新しいファームウェアの署名を確かめてから入れ、見つかった脆弱性をふさぐ。", c: [{ id: "cam-eol", l: "EOL", ly: "L7", r: "メーカーのサポートが終わったカメラは更新が来ない。NOTICE も買い替えを勧めている。" }] },
          ],
        },
      ],
    },
    {
      id: "sw", l: "PoEスイッチ", full: "PoE スイッチ（802.3af/at、8ポート）", zone: "shop", col: 1, row: 1, icon: "network", t: false,
      d: "LAN ケーブルでデータを中継しながら、つないだ機器に電気も送る L2 スイッチ。ポートごとに相手を確かめてから給電する。",
      s: [AF, AT],
      r: "4台のカメラ・NVR・ルーターをつなぎ、カメラに電気を送る。",
      c: [
        { id: "sw-pse", l: "PSE", ly: "L2", v: "給電の総量 例：60W", r: "つないだ相手が PD かを確かめ、クラスに合った電力を送る。全部のポートの合計が総量を超えないよう管理する。", rel: ["cam-pd"] },
        { id: "sw-vlan", l: "VLAN", ly: "L2", v: "VLAN 20（カメラ用）", r: "カメラと NVR を店の POS やお客さん用 Wi-Fi と別の VLAN に分け、乗っ取られた端末から映像に近づけないようにする。", c: [{ id: "sw-access", l: "アクセスポート", ly: "L2", r: "カメラのポートは VLAN 20 のアクセスポート。カメラはタグを知らなくてよい。" }, { id: "sw-tag", l: "タグVLAN", ly: "L2", v: "VID 20", r: "ルーターへのポートでは IEEE 802.1Q のタグを付け、どの VLAN のフレームかを示す。", c: [{ id: "sw-trunk", l: "トランクポート", ly: "L2", r: "ルーターへの1本の線で、カメラ用・POS 用・Wi-Fi 用の VLAN をタグで分けて運ぶ。" }, { id: "hdr-vlan", hdr: "vlan" }] }] },
        { id: "sw-qos", l: "QoS", ly: "L2", r: "上りが混んだとき、POS の決済をカメラの映像より先に通すよう優先度を付ける。" },
        { id: "sw-table", l: "MACアドレステーブル", ly: "L2", r: "カメラから NVR への RTP は、NVR のポートにだけ出す。ほかのカメラの線を混ませない。" },
        { id: "sw-mcast", l: "マルチキャスト", ly: "L2", r: "WS-Discovery の Probe は VLAN 20 の全ポートに配られる。ほかの VLAN やルーターの外へは出ない。" },
      ],
    },
    {
      id: "nvr", l: "NVR", full: "NVR（ネットワーク録画装置、バックヤード）", zone: "shop", col: 1, row: 0, icon: "archive", t: false,
      d: "Network Video Recorder。LAN の上の IP カメラから映像を受け取り、内蔵のディスクに記録する装置。録画の検索や再生もする。",
      s: [ONVIF_G],
      r: "4台のメインストリームを店の中で途切れなく記録する。回線が切れてもここに残る。",
      c: [
        { id: "nvr-client", l: "ONVIFとRTSPのクライアント", t: false, ly: "L7", d: "ONVIF でカメラを見つけて設定を聞き出し、RTSP で映像を頼んで RTP で受け取る、録画装置の側の働き。", s: [ONVIF_CORE, RFC(7826, "RTSP 2.0")], r: "カメラを1台ずつ見つけて登録し、映像をもらいに行く。", rel: ["cam-onvif", "cam-rtsp"] },
        {
          id: "nvr-record", l: "連続録画", t: false, ly: "L7", v: "24時間・30日分",
          d: "決めた時間帯の映像を途切れなくディスクに書き続ける録画の方法。古い映像から上書きしていく設定にすることが多い。",
          s: [ONVIF_G],
          r: "動きの有無にかかわらず記録し、動き検知のイベントには印を付けてあとで探しやすくする。",
          c: [
            { id: "nvr-disk", l: "サイジング", full: "サイジング（録画のディスク）", ly: "L7", v: "4Mbps×4台×30日 ≈ 5.2TB", r: "4Mbps は1日に約 43GB。4台で約 173GB、30日で約 5.2TB。8TB のディスクを2本使う。" },
            { id: "nvr-raid", l: "RAID1", ly: "L7", r: "同じ映像を2本のディスクに書くので、1本が壊れても録画が残る。" },
            { id: "nvr-retention", l: "保存期間", t: false, ly: "L7", v: "30日で上書き", d: "記録した映像を残す期間。個人情報として扱う映像は、利用の必要性を考えて期間を決め、要らなくなったら遅滞なく消すよう努める。", s: [PPC], r: "盗難などに気づくまでの日数を考えて30日に決め、過ぎたら古い順に上書きする。" },
          ],
        },
        { id: "nvr-search", l: "録画の検索", t: false, ly: "L7", d: "記録した映像を、時刻やイベント（動き検知など）の印で探し出し、その位置から再生すること。", s: [ONVIF_G], r: "「昨夜の動き検知」の印から、該当の場面にすぐ飛ぶ。" },
        { id: "nvr-access", l: "アクセス制御", ly: "L7", r: "NVR の画面を開ける人と、映像を USB に書き出せる人を分ける。" },
        { id: "nvr-ups", l: "UPS", ly: "L2", r: "停電のときも NVR と PoE スイッチを数十分動かし、録画を途切れさせない。ディスクも壊れにくい。" },
      ],
    },

    /* ---------------- 店の光回線 ---------------- */
    {
      id: "rt", l: "ルーター", full: "店のブロードバンドルーター", zone: "shopnet", col: 0, row: 1, icon: "router", t: false,
      d: "店の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・外からの通信を止める機能などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "カメラのデフォルトゲートウェイ。光回線でプロバイダにつながり、そこから東京へ向かう。",
      c: [
        { id: "rt-ftth", l: "FTTH", ly: "L2", r: "店まで来ている光回線。IPv6 は IPoE でそのまま、IPv4 は NAPT して外へ出る。", c: [{ id: "rt-ipoe", l: "IPoE", ly: "L2", r: "PPP を使わずに IPv6 を運ぶ方式。店に 2001:db8:20::/64 のプレフィックスが届く。" }] },
        { id: "rt-dgw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.20.1", v6: "fe80::1", r: "カメラ用の VLAN 20 の出口。VLAN どうしの通信もここで止める（POS からカメラへは通さない）。" },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "カメラの MAC → 192.168.20.31 を予約", r: "カメラにいつも同じアドレスを渡す。変わると NVR がカメラを見失う。", rel: ["cam-dhcp"] },
        { id: "rt-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:20::/64", r: "カメラはこのプレフィックスで自分のアドレスを作り、送り主をデフォルトゲートウェイにする。", rel: ["cam-slaac"] },
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.20.31:50300 ⇔ 203.0.113.40:61300",
          r: "カメラが外へつなぐとき、送信元を店のグローバル IP アドレスに書き換えて覚える。",
          c: [{ id: "rt-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.40", r: "店に1つだけある、インターネットで通じるアドレス。" }],
        },
        { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "外へ送るたびに1減らす。同じ VLAN の中の NVR への RTP は、ルーターを通らないので減らない。" },
        { id: "rt-stateful", l: "ステートフルインスペクション", ly: "L4", r: "中から始めた接続の返事だけを通し、外から始まる接続は止める。IPv6 ではカメラのアドレスが外からも届く形なので、これが入口の鍵になる。" },
        {
          id: "rt-pf", l: "ポートフォワーディング", ly: "L4",
          r: "外から TCP 554 や 80 をカメラへ通す設定。スマホで直接見るために使われてきたが、カメラが世界中から探されて狙われる。この店では設定しない。",
          rel: ["cam-pass", "cam-notice"],
          c: [{ id: "rt-upnp", l: "UPnP", full: "UPnP（IGD）", t: false, ly: "L4", d: "LAN の機器がルーターに頼んで、自動でポートフォワーディングの設定を足せる仕組み（Internet Gateway Device）。", s: [UPNP], r: "カメラが勝手に穴を開けないよう、ルーターの UPnP は切っておく。" }],
        },
        { id: "rt-upload", l: "帯域", full: "帯域（上り）", ly: "L2", v: "1Mbps×4台 ＝ 4Mbps＋ライブの分", r: "クラウド録画は店から外への「上り」を使い続ける。ふだんの見積もりはサブストリームのビットレート×台数。", rel: ["cam-bitrate"] },
      ],
    },

    /* ---------------- 店長のスマホと携帯の基地局 ---------------- */
    {
      id: "phone", l: "スマホ", full: "店長のスマートフォン（見守りのアプリ）", zone: "user", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      r: "自宅にいる店長が、通知を受けて店のライブを見たり、昨夜の録画を見返したりする。",
      c: [
        { id: "ph-mfa", l: "多要素認証", ly: "L7", r: "映像は店とお客さんの姿そのもの。パスワードに加えてスマホの確認でログインする。", rel: ["vw-token"] },
        {
          id: "ph-webrtc", l: "WebRTC", t: false, ly: "L4",
          d: "ブラウザやアプリが、プラグインなしで映像や音声を UDP でリアルタイムにやり取りする仕組み。接続の道は ICE で探し、メディアは DTLS で鍵を決めた SRTP で暗号化する。",
          s: [RFC(8825, "WebRTC の概要")],
          r: "ライブを1秒ほどの遅れで見る。録画の再生には使わない。",
          rel: ["vw-live"],
          c: [
            { id: "ph-offer", l: "オファーとアンサー", t: false, ly: "L7", d: "WebRTC で、片方が使えるコーデックや鍵の指紋を SDP で申し出（オファー）、相手が選んだ内容を返す（アンサー）やり取り。どう届けるかは決まっておらず、ふつうは HTTPS や WebSocket で送る。", s: [RFC(9429, "JSEP")], r: "スマホと視聴サーバーが HTTPS で SDP を交換し、H.264 で受けると決める。" },
            { id: "ph-ice", l: "ICE", full: "ICE（接続の道を探す手順）", t: false, ly: "L4", d: "Interactive Connectivity Establishment。両端が使えるアドレスとポートの候補を集めて交換し、実際に STUN で届くかを試して、通れる組み合わせを選ぶ手順。", s: [RFC(8445, "ICE")], r: "スマホの候補と視聴サーバーの候補を突き合わせ、CGN を越えて通る道を選ぶ。" },
            { id: "ph-stun", l: "STUN", ly: "L4", r: "CGN の外から自分がどのアドレスとポートに見えているかを知り、候補に加える。" },
            { id: "ph-srtp", l: "SRTP", t: false, ly: "L4", d: "Secure RTP。RTP の中身を暗号化し、改ざんを見つける認証の印を付けたもの。WebRTC では DTLS のハンドシェイクで決めた鍵を使う（DTLS-SRTP）。", s: [RFC(3711, "SRTP")], r: "ライブの映像は暗号化された RTP で届く。", c: [{ id: "ph-dtls", l: "DTLS", ly: "TLS", r: "UDP の上で TLS と同じように鍵を決め、SRTP の鍵を作る。" }] },
          ],
        },
        { id: "ph-hls", l: "HLS", t: false, ly: "L7", v: "GET …/2026-12-25/0205.m3u8", d: "HTTP Live Streaming。映像を数秒ずつのファイル（セグメント）に分け、一覧のファイル（プレイリスト .m3u8）と合わせてふつうの HTTPS で配る方式。", s: [RFC(8216, "HLS")], r: "録画の再生に使う。タイムラインで時刻を選ぶと、その時間帯のプレイリストとセグメントを取りに行く。", rel: ["vw-signed"] },
        { id: "ph-notify", l: "通知の受け取り", t: false, ly: "L7", d: "アプリを開いていなくても、OS の通知の仕組みを通じてサーバーからの知らせを画面に出すこと。", s: [RFC(8030, "Web Push")], r: "夜中でも、店の動き検知の知らせが画面に出る。", rel: ["pu-push"] },
        { id: "ph-https", l: "HTTPS", ly: "TLS", v: "TCP 443", r: "ログイン・カメラの一覧・WebRTC の SDP の交換・HLS の取得は、すべて HTTPS で行う。" },
        { id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:4::25", r: "IPv6 ではスマホも自分のアドレスのまま視聴サーバーとやり取りする。" },
        { id: "ph-cgn", l: "CGN", ly: "L3", ip: 4, r: "スマホの IPv4 アドレスは携帯会社の CGN で変換されて外へ出る。スマホから視聴サーバーへつなぐので問題ない。" },
      ],
    },
    {
      id: "bs", l: "基地局", full: "携帯電話の基地局", zone: "user", col: 1, row: 1, icon: "building-broadcast-tower", t: "基地局",
      r: "スマホと電波でやり取りし、携帯会社の網を通ってインターネットへつなぐ。",
      c: [{ id: "bs-lte", l: "LTE", ly: "L2", r: "スマホと基地局の間の無線。1Mbps のライブなら十分足りる。" }, { id: "bs-5g", l: "5G", ly: "L2", r: "5G のエリアならこちら。遅延が小さく、ライブの立ち上がりが速い。" }],
    },

    /* ---------------- インターネット（IX） ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（IX でつなぐ）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "沖縄から来たプロバイダや携帯会社の網と、クラウドの網をつなぐ。どの道で届けるかを BGP で決める。",
      c: [
        { id: "core-rtt", l: "RTT", ly: "L3", v: "那覇〜東京 例：30〜40ミリ秒（経路による）", r: "海底ケーブルと基幹回線を通る往復の時間。ライブの遅れの一部になる。" },
        { id: "core-redundant", l: "回線の冗長化", ly: "L3", r: "沖縄と九州の間には別々の経路の海底ケーブルがあり、1本が切れても別の道で映像が届く。" },
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "店のプロバイダも携帯会社もクラウドも、それぞれ1つの AS。" },
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークどうしを直接つなぐ場所。", s: [RFC(4271, "BGP-4")], r: "店のプロバイダ・携帯会社・クラウドの網が大手町でつながる。" },
      ],
    },

    /* ---------------- クラウド録画：受け口と保存 ---------------- */
    {
      id: "ing", l: "録画の受け口", full: "クラウド録画の受け口（rec.example.jp）", zone: "rec", col: 0, row: 1, icon: "server-bolt", t: false,
      d: "たくさんのカメラからの接続を受け付け、届いた映像を保存の係へ、イベントを通知の係へ渡すサーバーの集まり。",
      s: [RFC(6455, "WebSocket"), RFC(8446, "TLS 1.3")],
      r: "全国の店のカメラがつなぎっぱなしにしてくる。カメラを確かめ、映像を数秒ずつのファイルにして保存する。",
      c: [
        { id: "ing-tls", l: "TLS の終端", t: false, ly: "TLS", d: "TLS の暗号をほどき、中のデータを取り出すところ。ここで証明書を使って相手を確かめる。", s: [RFC(8446, "TLS 1.3")], r: "443 番で待ち、サーバ証明書を見せ、カメラにはクライアント証明書を求める。", c: [{ id: "ing-srvcert", l: "サーバ証明書", ly: "TLS", v: "CN=rec.example.jp", r: "カメラに見せる受け口の身分証。" }] },
        { id: "ing-auth", l: "デバイス認証", t: false, ly: "TLS", d: "機器ごとに発行した証明書や鍵で、つないできた機器が登録済みの本物かを確かめること。", s: [RFC(8446, "TLS 1.3")], r: "証明書から cam-naha-shop01-1 と分かり、どの店のどのカメラかを登録簿で引く。", rel: ["cam-clicert"], c: [{ id: "ing-ca", l: "認証局", ly: "TLS", r: "カメラの証明書を発行した認証局。その証明書を前もって受け口に登録しておき、署名をたどる。" }, { id: "ing-crl", l: "CRL", ly: "TLS", r: "盗まれたり捨てられたりしたカメラの証明書は失効させ、つないできても拒む。" }] },
        { id: "ing-upgrade", l: "101 Switching Protocols", t: false, ly: "L7", d: "HTTP の要求に Upgrade: websocket を付けて送ると、サーバーが返す答え。ここから同じ接続が WebSocket になる。", s: [RFC(6455, "WebSocket")], r: "TLS のあとカメラの GET /ingest にこれを返し、映像を流せる状態にする。" },
        { id: "ing-lb", l: "ロードバランサ", ly: "L4", r: "カメラの長い接続を複数の受け口のサーバーへ振り分ける。1台が止まると、カメラはつなぎ直して別のサーバーへ。", c: [{ id: "ing-scale", l: "スケールアウト", ly: "L7", r: "店とカメラが増えたら、受け口のサーバーを足して受け止める。" }] },
      ],
    },
    {
      id: "st", l: "録画ストレージ", full: "録画のストレージ（オブジェクトストレージ）", zone: "rec", col: 1, row: 1, icon: "database", t: "オブジェクトストレージ",
      r: "映像を数秒ずつのファイルにして保存する。店ごとに決めた日数が過ぎたら自動で消す。",
      c: [
        { id: "st-seg", l: "セグメント", full: "セグメント（数秒ずつの映像ファイル）", t: false, ly: "L7", v: "shop01/cam1/2026-12-25T02:05:04Z.mp4（4秒）", d: "映像を数秒ごとに区切ったファイル。HLS などでは、この単位で保存し、配り、再生する。", s: [RFC(8216, "HLS")], r: "時刻の名前で並べておけば、録画の検索も HLS での再生もそのまま使える。" },
        { id: "st-meta", l: "イベントの印", full: "イベントの印（メタデータ）", t: false, ly: "L7", v: "02:05:04 cam1 motion（レジ前）", d: "録画と一緒に残す、いつどのカメラで何が起きたかの情報。映像そのものとは別に保存し、検索に使う。", s: [ONVIF_G], r: "動き検知の時刻を残し、タイムラインに印を付ける。" },
        { id: "st-size", l: "キャパシティプランニング", full: "キャパシティプランニング（クラウドの容量）", ly: "L7", v: "1Mbps×4台×30日 ≈ 1.3TB", r: "1Mbps は1日に約 10.8GB。4台で約 43GB、30日で約 1.3TB。店とカメラが増える見込みも入れて、料金と受け口の台数を見積もる。" },
        { id: "st-life", l: "自動の削除", t: false, ly: "L7", v: "30日を過ぎたら削除", d: "オブジェクトに作った日からの日数で、決めた期間を過ぎたものを自動で消したり安い保存先へ移したりする設定（ライフサイクルの規則）。", s: [PPC], r: "店と決めた保存期間を過ぎた映像を消す。要らなくなった映像を持ち続けない。" },
        { id: "st-enc", l: "暗号化", full: "暗号化（保存するファイル）", ly: "L7", r: "保存するファイルも暗号化し、鍵は別に管理する。", c: [{ id: "st-kms", l: "鍵管理システム", ly: "L7", r: "暗号の鍵を店ごとに分けて預かり、使った記録を残す。" }] },
        { id: "st-tier", l: "ストレージ階層化", ly: "L7", r: "見返すことの多い直近数日は速い層に、古い映像は安い層に置いて料金を抑える。" },
        { id: "st-repl", l: "レプリケーション", ly: "L7", r: "別の建物にも複製し、1か所が壊れても録画を失わない。" },
      ],
    },

    /* ---------------- クラウド録画：視聴と通知 ---------------- */
    {
      id: "vw", l: "視聴サーバー", full: "視聴サーバー（view.example.jp）", zone: "app", col: 0, row: 1, icon: "server", t: false,
      d: "利用者を確かめ、ライブの映像を WebRTC で中継し、録画を HLS で再生できるようにするサーバー。",
      s: [RFC(8825, "WebRTC の概要"), RFC(8216, "HLS")],
      r: "店長がその店のカメラだけを見られるようにする。ライブは受け口から、録画はストレージから。",
      c: [
        { id: "vw-token", l: "アクセストークン", ly: "L7", r: "ログインのあと、アプリが要求ごとに付けて送る。どの店のカメラを見てよいかを確かめる。", c: [{ id: "vw-authz", l: "認証と認可", ly: "L7", r: "トークンの持ち主が shop01 の人かを確かめ、ほかの店のカメラは見せない。" }, { id: "vw-oauth", l: "OAuth 2.0", ly: "L7", r: "アプリにアクセストークンを渡す手順の決まり。" }, { id: "vw-rbac", l: "RBAC", ly: "L7", r: "店長は4台のライブと録画、アルバイトはライブだけ、と役割で見られる範囲を分ける。" }] },
        { id: "vw-live", l: "ライブの中継", t: false, ly: "L4", d: "カメラから受け口に届いている映像を、見たい人の数だけ WebRTC で送り分けるメディアサーバーの働き。カメラは1本送るだけで済む。", s: [RFC(8825, "WebRTC の概要")], r: "スマホと ICE の道を決め、DTLS-SRTP で映像を送る。", c: [{ id: "vw-turn", l: "TURN", t: false, ly: "L4", v: "TURN over TLS（例：TCP 443）", d: "UDP が通らないときなどに、中継サーバーを経由してメディアを届ける仕組み。ICE の最後の候補になる。", s: [RFC(8656, "TURN")], r: "UDP を止めている社内 Wi-Fi などからでも、443 番の中継で見られる。" }] },
        { id: "vw-playlist", l: "メディアプレイリスト", t: false, ly: "L7", v: "#EXT-X-PLAYLIST-TYPE:VOD", d: "HLS で、セグメントの URL と長さを再生の順に並べた .m3u8 のファイル。VOD の型は最後まで書かれていて、あとから増えない。", s: [RFC(8216, "HLS")], r: "選んだ時間帯のセグメントを並べたプレイリストをその場で作る。", rel: ["st-seg"] },
        { id: "vw-signed", l: "署名付きURL", t: false, ly: "L7", v: "…/0205.m3u8?exp=…&sig=…", d: "有効期限と署名を付けた URL。署名が正しく期限内のときだけファイルを渡すので、URL が漏れても長くは使えない。", s: [RFC(8216, "HLS")], r: "録画のプレイリストとセグメントは、数分で切れる URL でだけ渡す。" },
        {
          id: "vw-privacy", l: "個人情報", ly: "L7",
          r: "顔が分かる映像は個人情報。店は個人情報取扱事業者として扱い方を決める。",
          c: [
            { id: "vw-sign", l: "カメラ作動中の掲示", t: false, ly: "L7", d: "防犯カメラが作動中であることを入口などに掲示し、撮られている人が個人情報の取得に気づけるようにすること。防犯目的が明らかな従来型の防犯カメラでも求められる。", s: [PPC], r: "店の入口に「防犯カメラ作動中」と掲げる。顔の照合など別の目的に映像を使うことはしない。" },
            { id: "vw-pplaw", l: "個人情報保護法", ly: "L7", r: "店は撮った映像を利用目的の範囲で扱い、要らなくなったら消すよう努める。" },
            { id: "vw-purpose", l: "目的外利用", t: false, ly: "L7", d: "特定した利用目的の達成に必要な範囲を超えて個人情報を扱うこと。原則として本人の同意が要る。防犯カメラの映像からあとで顔の特徴を取り出して照合するのも当たる。", s: [PPC], r: "防犯のための映像を、売り場の分析や従業員の勤務の監視に流用しない。" },
            { id: "vw-safe", l: "安全管理措置", ly: "L7", r: "見られる人を絞り、多要素認証・暗号化・保存期間を決めて漏えいを防ぐ。" },
            { id: "vw-pia", l: "PIA", ly: "L7", r: "カメラを増やしたり顔の照合など新しい使い方をしたりする前に、プライバシーへの影響を見積もる。" },
            { id: "vw-log", l: "アクセスログ", ly: "L7", v: "2026-12-25 07:12 店長 cam1 録画 02:05", r: "誰がいつどの映像を見たか・書き出したかを残し、勝手な持ち出しに気づけるようにする。" },
          ],
        },
      ],
    },
    {
      id: "pu", l: "通知サーバー", full: "通知サーバー", zone: "app", col: 1, row: 1, icon: "bell-ringing", t: false,
      d: "決めた条件になったとき、利用者の端末へ知らせを送るサーバー。",
      s: [RFC(8030, "Web Push")],
      r: "カメラの動き検知のイベントを受け、店長のスマホへ知らせる。",
      c: [
        { id: "pu-push", l: "プッシュ通知", t: false, ly: "L7", v: "「レジ前で動きがありました 02:05」", d: "端末が前もって通知用のサービスとつないでおき、サーバーはそのサービスに頼んで、アプリを開いていない端末にも知らせを届ける仕組み。", s: [RFC(8030, "Web Push")], r: "閉店後の時間帯だけ、サムネイル付きで店長に知らせる。", rel: ["cam-motion"], c: [{ id: "pu-tls", l: "TLS", ly: "TLS", r: "通知サーバーと OS の通知のサービスの間も TLS で暗号化する。" }, { id: "pu-token", l: "通知の宛先", t: false, ly: "L7", d: "プッシュ通知のサービスが端末とアプリごとに発行する宛先の値。サーバーはこれを指定して知らせを頼む。", s: [RFC(8030, "Web Push")], r: "アプリが入った店長のスマホの宛先を、ログインのときに登録しておく。" }] },
      ],
    },
  ],

  links: [
    ["cam", "sw"], ["nvr", "sw"], ["sw", "rt"], ["rt", "core"], ["core", "ing"], ["ing", "st"],
    ["ing", "vw"], ["st", "vw"], ["ing", "pu"], ["vw", "core"], ["pu", "core"], ["phone", "bs"], ["bs", "core"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "レジの上のカメラを LAN ケーブルで PoE スイッチにつなぐ。スイッチ（PSE）が相手を PD と確かめ、クラスに合った電力を送る。カメラが起動する。", path: ["sw", "cam"], on: ["cam-poe", "cam-pd", "cam-poestd", "sw-pse", "sw-access"] },
    { ip: 4, t: "カメラが DHCP で IP アドレスを求める。ルーターは MAC アドレスで予約した 192.168.20.31 を渡す。スイッチはルーターへの線で VLAN 20 のタグを付け外しする。", path: ["cam", "sw", "rt", "sw", "cam"], pk: [
      { seg: ["cam", "sw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:31", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "タグなし（アクセスポート）", note: "まだアドレスがないので、送信元 0.0.0.0 のブロードキャストで探す。" },
      { seg: ["sw", "rt"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:31", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "20", note: "スイッチはルーターへのトランクで 802.1Q のタグ（VID 20）を差し込む。MAC も IP も変わらない。" },
    ], on: ["cam-ipconf", "cam-dhcp", "sw-vlan", "sw-tag"] },
    { ip: 6, t: "カメラが RA を受け、プレフィックス 2001:db8:20::/64 から SLAAC で 2001:db8:20::31 を作る。", path: ["rt", "sw", "cam"], on: ["cam-ipconf", "cam-slaac", "sw-vlan"] },
    { t: "カメラが NTP で時計を合わせる。録画の時刻と、あとで TLS の証明書の期限を確かめるのに使う。", path: ["cam", "sw", "rt", "core", "rt", "sw", "cam"], on: ["cam-ntp"] },
    { t: "NVR が ONVIF の機器を探す。WS-Discovery の Probe を UDP 3702 番のマルチキャストで送り、VLAN 20 の全ポートに届く。", path: ["nvr", "sw", "cam"], pk: [
      { seg: ["nvr", "cam"], dmac: ["01:00:5E:7F:FF:FA", "33:33:00:00:00:0C"], smac: "00:00:5E:00:53:10", sip: ["192.168.20.10", "fe80::10"], dip: ["239.255.255.250", "ff02::c"], sport: "50500", dport: "3702", "中身": "SOAP の Probe（Types：NetworkVideoTransmitter）", note: "宛先 MAC はマルチキャストの IP アドレスから作った値。ルーターを越えないので店の LAN の中だけで探す。" },
    ], on: ["nvr-client", "cam-onvif", "cam-wsd", "sw-mcast"] },
    { t: "カメラが ProbeMatch をユニキャストで返し、ONVIF の窓口の URL を知らせる。NVR が SOAP の GetProfiles と GetStreamUri で、メインストリームの RTSP の URI を聞き出す。", path: ["cam", "sw", "nvr", "sw", "cam", "sw", "nvr"], on: ["cam-wsd", "cam-soap", "cam-dual"] },
    { t: "設置した人が、カメラの初期パスワードを長く複雑な管理用パスワードに変え、ファームウェアを最新にする。初期値のままだと Mirai のようなマルウェアに乗っ取られる。", path: ["nvr", "sw", "cam"], on: ["cam-pass", "cam-mirai", "cam-botnet", "cam-fw"] },
    { t: "NVR が TCP 554 番へつなぎ、RTSP の DESCRIBE を送る。カメラは 401 で nonce を返し、NVR がダイジェスト認証の値を付けて送り直す。SDP で H.265 の映像だと分かる。", path: ["nvr", "sw", "cam", "sw", "nvr"], on: ["cam-rtsp", "cam-554", "cam-digest", "cam-nonce", "cam-hashfn", "cam-sdp", "nvr-client"] },
    { t: "NVR が SETUP で RTP を受けるポート（5000、RTCP は 5001）を知らせ、セッション ID をもらう。PLAY で送信が始まる。", path: ["nvr", "sw", "cam", "sw", "nvr"], on: ["cam-session", "cam-rtsp"] },
    { t: "カメラが H.265・4Mbps のメインストリームを RTP で NVR へ送る。NVR は連続録画で RAID1 の2本のディスクに書き、RTCP で受信の様子を返す。", path: ["cam", "sw", "nvr"], pk: [
      { seg: ["cam", "nvr"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:31", sip: ["192.168.20.31", "2001:db8:20::31"], dip: ["192.168.20.10", "2001:db8:20::10"], ttl: "64", sport: "6970", dport: "5000", "RTP の PT": "96（動的。SDP で H.265 と決めた）", "SSRC": "0x5E0053A1", "シーケンス番号": "1 ずつ増える", "タイムスタンプ": "90kHz の時計", note: "RTP は UDP で運ぶ。1枚の映像を MTU に収まる大きさに切り、同じタイムスタンプの RTP パケットに分けて送る。" },
    ], on: ["cam-rtp", "cam-h265", "cam-rtcp", "nvr-record", "nvr-raid"] },
    { t: "NVR の容量は 4Mbps×4台×30日で約 5.2TB。保存期間の30日を過ぎた映像から上書きする。", path: ["nvr"], on: ["nvr-disk", "nvr-retention", "cam-bitrate"] },
    { ip: 4, t: "カメラがクラウドの受け口 rec.example.jp の 443 番へ SYN を送る。ルーターは NAPT で送信元を 203.0.113.40:61300 に書き換え、光回線から海底ケーブルを通って東京へ。", path: ["cam", "sw", "rt", "core", "ing"], pk: [
      { seg: ["cam", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:31", sip: "192.168.20.31", dip: "198.51.100.60", ttl: "64", sport: "50300", dport: "443", "VLAN": "タグなし → スイッチで 20", note: "宛先はネットワークの外なので、宛先 MAC はデフォルトゲートウェイ（ルーター）。" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "203.0.113.40", dip: "198.51.100.60", ttl: "63", sport: "61300", dport: "443", note: "NAPT で送信元が 203.0.113.40:61300 に変わる。VLAN のタグはルーターで外れ、MAC は付け替え、TTL は1減る。" },
      { seg: ["core", "ing"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:51", sip: "203.0.113.40", dip: "198.51.100.60", ttl: "56", sport: "61300", dport: "443", note: "海底ケーブルと基幹回線のルーターの数だけ TTL が減っている。" },
    ], on: ["cam-cloud", "rt-ftth", "rt-napt", "rt-global", "core-ix"] },
    { ip: 6, t: "カメラが受け口の 443 番へ SYN を送る。IPv6 では書き換えなしで、光回線から海底ケーブルを通って東京へ。", path: ["cam", "sw", "rt", "core", "ing"], pk: [
      { seg: ["cam", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:31", sip: "2001:db8:20::31", dip: "2001:db8:100::60", ttl: "64", sport: "50300", dport: "443", "VLAN": "タグなし → スイッチで 20" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "2001:db8:20::31", dip: "2001:db8:100::60", ttl: "63", sport: "50300", dport: "443", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "ing"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:51", sip: "2001:db8:20::31", dip: "2001:db8:100::60", ttl: "56", sport: "50300", dport: "443" },
    ], on: ["cam-cloud", "rt-ftth", "core-ix"] },
    { t: "ロードバランサーが受け口のサーバーを選んで SYN/ACK を返し、TCP の接続ができる。返事はルーターのステートフルインスペクションで自動的に通る。", path: ["ing", "core", "rt", "sw", "cam"], on: ["ing-lb", "rt-stateful"] },
    { t: "TLS 1.3 のハンドシェイク。受け口がサーバ証明書を見せてクライアント証明書を求め、カメラは1台ごとの証明書で答える。受け口は登録簿でどの店のカメラかを確かめる。", path: ["cam", "sw", "rt", "core", "ing", "core", "rt", "sw", "cam"], on: ["cam-tls", "cam-clicert", "ing-tls", "ing-srvcert", "ing-auth"] },
    { t: "TLS の上で WebSocket に切り替え、H.264・1Mbps のサブストリームを送り続ける。受け口は4秒ずつのセグメントにして、ストレージに時刻の名前で保存する。", path: ["cam", "sw", "rt", "core", "ing", "st"], pk: [
      { seg: ["cam", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:31", sip: ["192.168.20.31", "2001:db8:20::31"], dip: ["198.51.100.60", "2001:db8:100::60"], ttl: "64", sport: "50300", dport: "443", "TLS の中": "WebSocket のバイナリフレーム（H.264 の映像）" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: ["203.0.113.40", "2001:db8:20::31"], dip: ["198.51.100.60", "2001:db8:100::60"], ttl: "63", sport: ["61300", "50300"], dport: "443", "TLS の中": "WebSocket のバイナリフレーム（H.264 の映像）", note: "IPv4 では接続のときと同じ NAPT の対応で送信元が書き換わる。外から見えるのは 443 番の TLS だけで、映像は読めない。" },
      { seg: ["ing", "st"], "保存するファイル": "shop01/cam1/2026-12-25T02:05:04Z.mp4", "長さ": "4秒（約 500KB）", note: "受け口が TLS をほどき、映像をファイルにしてストレージに書く。ネットの封筒はここで終わる。" },
    ], on: ["cam-ws", "cam-h264", "st-seg", "st-enc", "st-repl"] },
    { t: "上りの帯域はサブストリームの 1Mbps×4台で 4Mbps に、ライブを見る分が足される。クラウドの容量は約 1.3TB で、30日を過ぎたものは自動で消える。", path: ["cam", "sw", "rt"], on: ["rt-upload", "cam-bitrate", "st-size", "st-life"] },
    { t: "外から店へつなぐ道は要らないので、ルーターではポートフォワーディングを設定せず、UPnP も切る。外から 554 番や 80 番を探しに来た通信はステートフルインスペクションで捨てる。", path: ["core", "rt"], on: ["rt-pf", "rt-upnp", "rt-stateful", "cam-notice"] },
    { t: "夜中の 2 時 5 分、レジの前で動きを検知する。カメラは NVR に ONVIF のイベントを、クラウドには同じ WebSocket の接続でイベントを送る。", path: ["cam", "sw", "nvr", "sw", "rt", "core", "ing"], on: ["cam-motion", "nvr-record", "cam-ws"] },
    { t: "受け口が通知サーバーに渡し、通知サーバーがプッシュ通知を送る。店長のスマホに「レジ前で動きがありました」とサムネイル付きで出る。", path: ["ing", "pu", "core", "bs", "phone"], on: ["pu-push", "cam-motion"] },
    { t: "店長がアプリを開き、多要素認証でログインしてアクセストークンを受け取る。視聴サーバーは店長に見てよいカメラの一覧を返す。", path: ["phone", "bs", "core", "vw", "core", "bs", "phone"], pk: [
      { seg: ["phone", "bs"], sip: ["10.160.0.25", "2001:db8:4::25"], dip: ["198.51.100.70", "2001:db8:100::70"], ttl: "64", sport: "50400", dport: "443", note: "LTE の無線区間には Ethernet の MAC アドレスがない。" },
      { seg: ["bs", "core"], sip: ["203.0.113.200", "2001:db8:4::25"], dip: ["198.51.100.70", "2001:db8:100::70"], ttl: "62", sport: ["40400", "50400"], dport: "443", note: "IPv4 では携帯会社の CGN で、送信元が共有のグローバル IP アドレスとポートに書き換わる。IPv6 はそのまま。" },
      { seg: ["core", "vw"], dmac: "00:00:5E:00:53:70", smac: "00:00:5E:00:53:51", sip: ["203.0.113.200", "2001:db8:4::25"], dip: ["198.51.100.70", "2001:db8:100::70"], ttl: "57", sport: ["40400", "50400"], dport: "443" },
    ], on: ["ph-mfa", "vw-token", "vw-authz", "bs-lte", "ph-cgn"] },
    { t: "ライブを開く。視聴サーバーが受け口に「cam1 のライブを出して」と頼み、スマホとは HTTPS で SDP を交換し、ICE の候補を STUN で試して通る道を選ぶ。", path: ["phone", "bs", "core", "vw", "ing"], on: ["ph-webrtc", "ph-ice", "ph-stun", "vw-live"] },
    { t: "DTLS で鍵を決め、ライブの映像を SRTP で UDP のまま送る。遅れは1秒ほど。UDP が通らない場所では TURN の 443 番の中継に切り替える。", path: ["ing", "vw", "core", "bs", "phone"], pk: [
      { seg: ["vw", "core"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:70", sip: ["198.51.100.70", "2001:db8:100::70"], dip: ["203.0.113.200", "2001:db8:4::25"], ttl: "64", sport: "40000", dport: ["40401", "50401"], "中身": "SRTP（H.264 の映像、暗号化）", note: "ICE で選んだ道。宛先は STUN で分かった CGN の外側のアドレスとポート。" },
      { seg: ["bs", "phone"], sip: ["198.51.100.70", "2001:db8:100::70"], dip: ["10.160.0.25", "2001:db8:4::25"], ttl: "57", sport: "40000", dport: "50401", "中身": "SRTP（H.264 の映像、暗号化）", note: "IPv4 では CGN が宛先をスマホの 10.160.0.25:50401 に戻す。" },
    ], on: ["ph-srtp", "ph-dtls", "vw-live", "vw-turn"] },
    { t: "昨夜の 2 時 5 分の録画を見る。視聴サーバーがその時間帯のプレイリストを作り、数分で切れる署名付き URL を返す。スマホは HLS でセグメントを順に取って再生する。", path: ["phone", "bs", "core", "vw", "st", "vw", "core", "bs", "phone"], on: ["ph-hls", "vw-signed", "st-seg"] },
    { t: "店長が見たことはアクセスログに残る。映像は個人情報なので、入口に「防犯カメラ作動中」と掲示し、見られる人を絞り、防犯以外の目的には使わない。", path: ["vw"], on: ["vw-privacy", "vw-sign", "vw-safe", "vw-log"] },
  ],

  /* 障害モード。after はふつうの手順をいくつ使うか、at は壊れている機器 */
  faults: [
    {
      id: "poe-short", l: "PoE の電力が足りずカメラが再起動を繰り返す",
      after: 0, at: "sw",
      steps: [
        { t: "店の外に、赤外線ライトとヒーター付きの屋外カメラを足した。802.3at（30W）が要る機器だが、つないだのは 802.3af（15.4W）までのポートだった。昼は電力が少なく、ふつうに起動する。", path: ["sw", "cam"], on: ["cam-poe", "cam-pd", "cam-poestd", "sw-pse"] },
        { t: "夜になり赤外線ライトとヒーターが入ると、消費電力がポートの上限を超える。スイッチ（PSE）は過電流と判断して給電を止め、カメラが落ちる。すぐに給電し直すので、起動と停止を繰り返す。", path: ["sw"], on: ["sw-pse", "cam-poestd"] },
        { t: "NVR とクラウドのタイムラインで、そのカメラだけ夜の映像が数分おきに途切れる。店長のスマホには「カメラがオフラインです」の通知が何度も届く。", path: ["pu", "core", "bs", "phone"], on: ["nvr-record", "pu-push"] },
      ],
      check: "スイッチの PoE の状態でポートごとのクラス・消費電力・過電流の記録を見て、カメラが要る電力（クラス 4 なら 802.3at）とポートの規格、スイッチの給電の総量を比べる。",
    },
    {
      id: "upload-short", l: "上りの帯域が足りずクラウドの録画が途切れる",
      after: 16, at: "rt",
      steps: [
        { t: "「クラウドも高画質で」と、4台ともクラウドへメインストリーム（4Mbps）を送る設定に変えた。上りは 4Mbps×4台で 16Mbps 要るが、店の回線の上りは夕方に実測 10Mbps ほどしか出ない。", path: ["cam", "sw", "rt"], on: ["cam-bitrate", "cam-dual", "rt-upload"] },
        { t: "ルーターの送信の待ち行列があふれ、パケットが落ちる。TCP は再送して速度を落とすが、カメラが作る映像の量は減らないので、カメラの送信バッファがあふれて映像を捨てる。", path: ["cam", "sw", "rt", "core", "ing"], on: ["cam-ws", "cam-cloud", "rt-ftth"] },
        { t: "クラウドの録画は数秒〜数十秒ずつ抜け、ライブは止まったり大きく遅れたりする。店内の NVR の録画は LAN の中なので途切れていない。", path: ["vw", "core", "bs", "phone"], on: ["st-seg", "vw-live", "nvr-record"] },
      ],
      check: "店の回線の上りの速さを夕方に測り、カメラの設定（クラウドへ送るストリームのビットレート×台数）と比べる。ルーターのインタフェースの送信の破棄の数を見て、クラウドはサブストリームに戻す。",
    },
    {
      id: "open-port", l: "ポート開放と初期パスワードでカメラが乗っ取られる",
      after: 6, at: "cam",
      steps: [
        { t: "設置のとき初期パスワードを変えなかった。さらに、前の業者がスマホから直接見るためにルーターでポートフォワーディング（TCP 80・554 → 192.168.20.31）を設定していた。", path: ["rt", "sw", "cam"], on: ["rt-pf", "rt-upnp", "cam-pass"] },
        { t: "インターネットを探し回るボットが 203.0.113.40 の 80 番を見つけ、型番ごとの初期パスワードの一覧でログインする。カメラに Mirai のようなマルウェアが入り、C&C サーバーの指令を待つ。", path: ["core", "rt", "sw", "cam"], on: ["cam-mirai", "cam-botnet", "rt-pf"] },
        { t: "カメラが DDoS 攻撃のパケットを送り出し、上りが詰まって録画が途切れる。NOTICE の観測で危険な機器として見つかり、プロバイダから店へ注意喚起のメールが届く。", path: ["cam", "sw", "rt", "core"], on: ["cam-notice", "cam-botnet", "rt-upload"] },
      ],
      check: "ルーターのポートフォワーディングと UPnP の一覧を見て、カメラ宛ての穴を消す。カメラを初期化してファームウェアを更新し、長く複雑なパスワードに変えてから、外向きの接続だけで見る作りに戻す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    rtp: {
      title: "RTP ヘッダー", src: [RFC(3550, "RTP"), RFC(7798, "H.265 の RTP ペイロード")],
      fields: [
        ["バージョン（V）", 2, "2。"], ["パディング（P）", 1, "末尾に詰め物があれば 1。"], ["拡張（X）", 1, "拡張ヘッダーがあれば 1。"],
        ["CSRC の数（CC）", 4, "後ろに並ぶ CSRC の数。カメラからはふつう 0。"], ["マーカー（M）", 1, "映像では、1枚のフレームの最後のパケットで 1。"],
        ["ペイロードタイプ（PT）", 7, "中身の形式。ここでは 96（動的。SDP で H.265 と決める）。"], ["シーケンス番号", 16, "パケットごとに1増える。抜けと順番の入れ替わりが分かる。"],
        ["タイムスタンプ", 32, "映像の時刻。映像は 90kHz の時計で数え、同じフレームのパケットは同じ値。"], ["SSRC", 32, "送り手（このカメラの映像の流れ）を表す番号。"],
        ["CSRC", 0, "混ぜ合わせたときの元の送り手。カメラではふつう無い。"], ["ペイロード", 0, "H.265 の NAL ユニット（大きいときは分けて入れる）。"],
      ],
    },
    vlan: {
      title: "Ethernet フレーム（802.1Q のタグ付き）", src: [Q1],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。ここではルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。ここではカメラの 00:00:5E:00:53:31。"],
        ["TPID", 16, "0x8100。ここからタグだと示す。"], ["PCP", 3, "優先度（0〜7）。"], ["DEI", 1, "混んだとき先に捨ててよい印。"],
        ["VID", 12, "VLAN の番号。ここでは 20（カメラ用）。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。"], ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50300（NAPT のあとは 61300）。"], ["宛先ポート", 16, "443（TLS の上の WebSocket）。NVR から RTSP なら 554。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "カメラの RTP は 6970、RTCP は 6971。"], ["宛先ポート", 16, "NVR の 5000（RTCP は 5001）。WS-Discovery は 3702。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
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
        ["送信元IPアドレス", 32, "192.168.20.31（NAPT のあとは 203.0.113.40）。"], ["宛先IPアドレス", 32, "198.51.100.60（rec.example.jp）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:20::31（店の中のカメラ）。"], ["宛先IPアドレス", 128, "2001:db8:100::60（rec.example.jp）。"],
      ],
    },
  },
};
