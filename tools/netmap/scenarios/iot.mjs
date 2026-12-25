/*
  シナリオ15：沖縄の畑の温度センサーのデータを、東京のクラウドの IoT 基盤に送ってスマホで見る

  書き方（build.mjs が common/netmap/iot.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 7042 の文書用 EUI-64 00-00-5E-EF-10-xx-xx-xx、RFC 2606 の example.jp に準じた名前）を使う。
  ゲートウェイは LoRaWAN のネットワークサーバーの働きを内蔵した型（仮の例）。ふつうはネットワークサーバーを別に置く。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const MQTT311 = { label: "OASIS「MQTT Version 3.1.1」", href: "https://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html" };
const MQTT5 = { label: "OASIS「MQTT Version 5.0」", href: "https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html" };
const LORAWAN = { label: "LoRa Alliance「TS001-1.0.4 LoRaWAN L2 1.0.4 Specification」", href: "https://resources.lora-alliance.org/technical-specifications/ts001-1-0-4-lorawan-l2-1-0-4-specification" };
const LORARP = { label: "LoRa Alliance「RP002-1.0.4 Regional Parameters」（AS923）", href: "https://resources.lora-alliance.org/technical-specifications/rp002-1-0-4-regional-parameters" };
const TSDB = { label: "Wikipedia「Time series database」", href: "https://en.wikipedia.org/wiki/Time_series_database" };
const IPAIOT = { label: "IPA「IoT 開発におけるセキュリティ設計の手引き」", href: "https://www.ipa.go.jp/security/iot/iotguide.html" };
const RULES = { label: "Wikipedia「Business rules engine」", href: "https://en.wikipedia.org/wiki/Business_rules_engine" };
const IANA8883 = { label: "IANA「Service Name and Transport Protocol Port Number Registry」（8883 secure-mqtt）", href: "https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=8883" };

export default {
  id: "iot",
  order: 15,
  title: "IoT センサーのデータをクラウドに送って見る",
  lead: "沖縄の畑のビニールハウスの温度センサーが LoRaWAN でゲートウェイにつなぎ、MQTT over TLS で東京のクラウドの IoT 基盤に送り、利用者がスマホのダッシュボードで見るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "farm", label: "畑とビニールハウス", place: "okinawa", line: 0 },
    { id: "office", label: "畑の事務所の光回線", place: "okinawa", line: 0 },
    { id: "user", label: "利用者のスマホと携帯の基地局", place: "okinawa", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "iot", label: "クラウドの IoT 基盤（受け口）", place: "tokyo", line: 0 },
    { id: "data", label: "クラウド：判定と保存", place: "tokyo", line: 1 },
    { id: "app", label: "クラウド：アプリと通知", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（畑とビニールハウスは那覇の近くの南城市あたり、利用者は那覇、クラウドは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "畑のセンサーと利用者のスマホ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とクラウドの IoT 基盤", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 沖縄と東京をまたぐつながりの道（事務所の光回線も、スマホの携帯回線も、海底ケーブルと基幹回線を通る）
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 無線の区間（位置は仮の例）。畑のセンサーから事務所のゲートウェイへ LoRaWAN、利用者のスマホから近くの基地局へ携帯の電波
    lines: [
      { l: "LoRaWAN の電波（920MHz 帯）", kind: "radio", pts: [[127.79, 26.15], [127.74, 26.18], [127.69, 26.21]] },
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
    MQTT311, MQTT5, LORAWAN, LORARP, IANA8883,
    RFC(8446, "TLS 1.3"), RFC(5280, "X.509 証明書と CRL"), RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    RFC(2131, "DHCP"), RFC(4862, "SLAAC"), RFC(3022, "NAPT"), RFC(7042, "文書用の MAC・EUI-64"),
    RFC(9110, "HTTP の意味"), RFC(6455, "WebSocket"), RFC(6749, "OAuth 2.0"), RFC(7519, "JWT"), RFC(8030, "Web Push"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 畑とビニールハウス ---------------- */
    {
      id: "sensor", l: "温度センサー", full: "温度センサーの端末（ビニールハウス）", zone: "farm", col: 0, row: 1, icon: "temperature", t: "センサー端末",
      r: "このシナリオの出発点。ハウスの中の温度と湿度を10分おきに測り、LoRaWAN の電波でゲートウェイへ送る。電池で動く。",
      c: [
        { id: "s-iot", l: "IoT", ly: "L7", r: "畑のハウスという「物」がネットにつながり、離れた場所から様子が分かるようになる。" },
        {
          id: "s-temp", l: "温度センサー", ly: "L7", v: "24.8℃",
          r: "ハウスの中の温度を電気信号に変える部品。",
          c: [
            { id: "s-thermistor", l: "サーミスタ", ly: "L7", r: "温度で抵抗値が変わる素子。この電圧の変化から温度を求める。" },
            { id: "s-adc", l: "A/D変換", ly: "L7", v: "12ビット", r: "サーミスタの電圧を数値にする。送るのはこの数値。", c: [{ id: "s-quant", l: "量子化", ly: "L7", v: "4096段階", r: "電圧を決まった段階のどれかに丸める。段階が細かいほど温度を細かく表せる。" }] },
          ],
        },
        {
          id: "s-sleep", l: "スリープモード", ly: "L7", v: "10分おきに起きる",
          r: "ほとんどの時間は眠り、タイマで起きて測って送り、また眠る。これで電池が何年も持つ。",
          c: [
            { id: "s-power", l: "省電力", ly: "L7", r: "送る回数とデータを小さくし、電波を出す時間を短くする。" },
            { id: "s-wdt", l: "ウォッチドッグタイマ", ly: "L7", r: "プログラムが止まったら自動でやり直させ、畑に行かずに済むようにする。" },
          ],
        },
        {
          id: "s-lpwa", l: "LPWA", ly: "L2",
          r: "少ない電力で数 km 先まで届く無線。速さは遅いが、温度を送るだけなら足りる。",
          c: [
            {
              id: "s-lora", l: "LoRaWAN", ly: "L2", v: "AS923（920MHz 帯）",
              r: "ここで使う LPWA。免許の要らない周波数で、畑の持ち主が自分でゲートウェイを置ける。",
              rel: ["gw-lorarx"],
              c: [
                {
                  id: "s-sf", l: "拡散率（SF）", t: false, ly: "L2", v: "SF7〜SF12",
                  d: "LoRa の変調で、1つの記号を送るのにかける長さの段階。大きいほど遠くまで届くが、遅くなり電波を出す時間が長くなる。",
                  s: [LORARP],
                  r: "ハウスが事務所から遠ければ大きな SF を使う。近ければ小さくして電池を節約する。",
                  c: [{ id: "s-adr", l: "ADR", full: "ADR（速度の自動調整）", t: false, ly: "L2", d: "Adaptive Data Rate。LoRaWAN の網が、届いた電波の強さを見て、端末の拡散率（速さ）と送信電力を調整する仕組み。", s: [LORAWAN], r: "電波に余裕があれば SF を下げさせ、電池の減りを抑える。" }],
                },
                { id: "s-cs", l: "キャリアセンス", ly: "L2", r: "日本の 920MHz 帯では、送る前に電波が空いているかを確かめる決まり（LBT）がある。" },
              ],
            },
            { id: "s-ltem", l: "LTE-M", ly: "L2", r: "ほかの選び方。携帯会社の網を使うので、ゲートウェイを置かずに基地局へ直接つなげる。", c: [{ id: "s-esim", l: "eSIM", ly: "L2", r: "LTE-M の端末は、組み込みの SIM に契約の情報を書き込んで使える。" }] },
            { id: "s-nbiot", l: "NB-IoT", ly: "L2", r: "同じく携帯の網を使う LPWA。LTE-M より遅いが、さらに省電力。" },
            {
              id: "s-wifi", l: "Wi-Fi", full: "Wi-Fi（無線 LAN）", t: false, ly: "L2",
              d: "IEEE 802.11 の無線 LAN。電波の届く範囲は数十 m 程度だが速い。Wi-Fi Alliance の認定を受けた機器の呼び名。",
              s: [{ label: "IEEE 802.11 作業部会（無線 LAN）", href: "https://www.ieee802.org/11/" }],
              r: "事務所のすぐ横のハウスなら Wi-Fi も使える。その場合センサーが自分で TCP/IP と TLS を話すので、電力は多く要る。",
              rel: ["gw-wpa3"],
              c: [{ id: "s-csma", l: "CSMA/CA", ly: "L2", r: "Wi-Fi では送る前にチャネルが空いているかを聞き、ぶつからないよう待ってから送る。" }],
            },
          ],
        },
        {
          id: "s-otaa", l: "OTAA（参加の手順）", t: false, ly: "L2",
          d: "Over-The-Air Activation。LoRaWAN の端末が最初に Join-request を送って網に参加し、そのたびに新しいセッション鍵を作る手順。",
          s: [LORAWAN],
          r: "センサーを置いて電源を入れると、まずこれで網に参加する。鍵を端末に書き込んだままにしないので安全。",
          rel: ["gw-ns"],
          c: [
            {
              id: "s-deveui", l: "DevEUI", t: false, ly: "L2", v: "00-00-5E-EF-10-00-00-01",
              d: "LoRaWAN の端末ごとに決まった 64 ビットの識別子（EUI-64）。",
              s: [LORAWAN],
              r: "どのセンサーかを表す番号。ゲートウェイに前もって登録しておく。",
            },
            {
              id: "s-join", l: "Join-request／Join-accept", t: false, ly: "L2",
              d: "OTAA で、端末が DevEUI・JoinEUI・DevNonce を送り（Join-request）、網が参加を認めて端末のアドレスなどを返す（Join-accept）やり取り。",
              s: [LORAWAN],
              r: "参加を申し込み、DevAddr と鍵の材料を受け取る。",
            },
            {
              id: "s-skey", l: "セッション鍵", full: "セッション鍵（NwkSKey・AppSKey）", t: false, ly: "L2",
              d: "LoRaWAN で、参加のたびに端末と網が共通鍵 AppKey から作る鍵。NwkSKey は改ざんの検出（MIC）に、AppSKey は中身の暗号化に使う。",
              s: [LORAWAN],
              r: "2つの鍵を分けるので、途中の網には中身（温度）が見えないようにできる。",
            },
          ],
        },
        {
          id: "s-frame", l: "LoRaWAN フレーム", t: false, ly: "L2",
          d: "LoRaWAN の端末が送るデータの単位。MAC ヘッダー・フレームヘッダー（DevAddr・FCnt など）・ポート番号・暗号化した中身・MIC が並ぶ。",
          s: [LORAWAN],
          r: "温度・湿度・電池の電圧を十数バイトにまとめて送る。",
          c: [
            { id: "s-devaddr", l: "DevAddr", t: false, ly: "L2", v: "0x260B1234", d: "LoRaWAN の網の中で端末を表す 32 ビットのアドレス。OTAA では Join-accept で受け取る。", s: [LORAWAN], r: "フレームの送り主。ゲートウェイはこれでセッション鍵を選ぶ。" },
            { id: "s-fcnt", l: "フレームカウンタ（FCnt）", t: false, ly: "L2", v: "例：1523", d: "LoRaWAN のフレームに付ける通し番号。送るたびに1増え、受け手は前より小さい番号を捨てる。", s: [LORAWAN], r: "盗聴したフレームを後で送り直すリプレイ攻撃を防ぐ。", rel: ["gw-replay"] },
            { id: "s-mic", l: "MIC", full: "MIC（メッセージ認証符号）", t: "メッセージ認証符号", ly: "L2", v: "32ビット", r: "NwkSKey で計算した値。途中で書き換えられていないか、正しい端末からかを確かめる。" },
            { id: "s-fport", l: "FPort", t: false, ly: "L2", v: "2", d: "LoRaWAN のフレームの中身の種類を表す 8 ビットの番号。0 は網の制御、1〜223 はアプリのデータ。", s: [LORAWAN], r: "受け手はこの番号で、中身が温度のデータだと分かる。" },
            { id: "s-aes", l: "AES", ly: "L2", v: "AES-128", r: "MIC の計算（CMAC）と中身の暗号化の両方に使う共通鍵暗号。" },
            { id: "hdr-lora", hdr: "lora" },
          ],
        },
        {
          id: "s-classa", l: "クラス A", t: false, ly: "L2",
          d: "LoRaWAN の端末の動き方の1つ。端末が送った直後に2回だけ短い受信窓を開き、それ以外は受信しない。最も省電力。",
          s: [LORAWAN],
          r: "網からの知らせ（設定の変更など）は、センサーが次に送った直後にしか届かない。",
        },
      ],
    },
    {
      id: "gw", l: "IoTゲートウェイ", full: "IoT ゲートウェイ（LoRaWAN の受信と MQTT の送信）", zone: "farm", col: 1, row: 1, icon: "antenna", t: "センサー基地局",
      r: "事務所の屋根の上に置く。センサーの電波を受けて中身を取り出し、JSON にして MQTT over TLS で東京の IoT 基盤へ送る。",
      c: [
        { id: "gw-proto", l: "ゲートウェイ", ly: "L7", r: "LoRaWAN と TCP/IP（MQTT）という違うプロトコルの間を変換してつなぐ。" },
        { id: "gw-ztp", l: "ゼロタッチプロビジョニング", ly: "L7", r: "工場で証明書と設定を入れておき、現地では電源と LAN をつなぐだけで IoT 基盤に参加できるようにする。" },
        {
          id: "gw-lorarx", l: "LoRaWAN の受信", t: false, ly: "L2",
          d: "LoRaWAN のゲートウェイが、複数のチャネルと拡散率の電波を同時に受け、届いたフレームをネットワークサーバーへ渡す働き。",
          s: [LORAWAN],
          r: "畑じゅうのセンサーの電波を1台で受ける。",
          c: [{ id: "gw-star", l: "スター型", ly: "L2", r: "センサーどうしは中継せず、全部がゲートウェイと直接やり取りする。" }],
        },
        {
          id: "gw-ns", l: "ネットワークサーバーの働き", t: false, ly: "L2",
          d: "LoRaWAN で、端末の参加を受け付け、フレームの MIC と FCnt を確かめ、重なって届いたフレームを1つにまとめる役。",
          s: [LORAWAN],
          r: "この例ではゲートウェイに内蔵。正しいフレームだけを残す。",
          c: [
            { id: "gw-dedup", l: "重複の除去", t: false, ly: "L2", d: "1つのフレームを複数のゲートウェイが受けたとき、ネットワークサーバーが同じフレームを1つだけ残すこと。", s: [LORAWAN], r: "ゲートウェイを2台に増やしても、同じ温度が2回送られない。" },
            { id: "gw-replay", l: "リプレイ攻撃", ly: "L2", r: "前と同じか小さい FCnt のフレームは捨てるので、録った電波を流し直されても効かない。", rel: ["s-fcnt"] },
            { id: "gw-decrypt", l: "中身の復号", t: false, ly: "L7", d: "LoRaWAN のフレームの中身（FRMPayload）を、AppSKey で元のデータに戻すこと。", s: [LORAWAN], r: "AppSKey で温度・湿度・電池の値を取り出す。" },
          ],
        },
        {
          id: "gw-edge", l: "エッジコンピューティング", ly: "L7",
          r: "外れ値を除いたり、値を JSON に直したりしてから送る。クラウドに送る量と手間が減る。",
          c: [{ id: "gw-json", l: "JSON", ly: "L7", v: "{\"temp\":24.8,\"hum\":71,\"bat\":3.1}", r: "クラウドに送るデータの形。人が読めて、多くのプログラムで扱える。" }],
        },
        { id: "gw-wpa3", l: "WPA3", ly: "L2", r: "Wi-Fi のセンサーを使うなら、ゲートウェイがアクセスポイントになり、WPA3 で暗号化する。", rel: ["s-wifi"] },
        {
          id: "gw-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(2131, "DHCP")],
          r: "事務所のルーターにつなぐと設定をもらい、インターネットへ出られるようになる。",
          c: [
            { id: "gw-dhcp", l: "DHCP", ly: "L7", ip: 4, v: "192.168.10.20", r: "ルーターの DHCP サーバーから、IP アドレス・デフォルトゲートウェイ・DNS サーバーをもらう。", c: [{ id: "gw-private", l: "プライベートIPアドレス", ly: "L3", v: "192.168.10.20", r: "事務所の中だけで使うアドレス。外へ出るときはルーターが NAPT で置き換える。", rel: ["rt-napt"] }] },
            { id: "gw-dgw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "東京の IoT 基盤宛てのパケットを渡す出口。事務所のルーター。" },
            { id: "gw-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:10::20", r: "ルーターの RA のプレフィックスから自分でアドレスを作る。" },
            { id: "gw-dns", l: "DNS", ly: "L7", v4: "iot.example.jp → 198.51.100.10", v6: "iot.example.jp → 2001:db8:100::10", r: "IoT 基盤の名前からアドレスを調べる。" },
          ],
        },
        {
          id: "gw-tcp", l: "TCP", ly: "L4", v: "50100 → 8883",
          r: "MQTT は TCP の上で動く。ゲートウェイから IoT 基盤へ接続を作り、つないだままにする。",
          c: [
            { id: "gw-8883", l: "8883番ポート", t: false, ly: "L4", v: "TCP 8883", d: "MQTT を TLS で守って使うときの登録済みのポート番号（secure-mqtt）。暗号なしの MQTT は 1883 番。", s: [IANA8883], r: "IoT 基盤はこの番号で待つ。" },
            { id: "hdr-tcp", hdr: "tcp" },
            { id: "hdr-ip4", hdr: "ip4" },
            { id: "hdr-ip6", hdr: "ip6" },
          ],
        },
        {
          id: "gw-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
          r: "MQTT のやり取りを暗号化する。ゲートウェイが IoT 基盤の証明書を、IoT 基盤がゲートウェイの証明書を、互いに確かめる。",
          rel: ["br-tls"],
          c: [
            { id: "gw-dh", l: "Diffie-Hellman鍵共有", ly: "TLS", r: "ClientHello と ServerHello で公開値を交換し、両方が同じ鍵を計算する（楕円曲線の ECDHE）。" },
            { id: "gw-sym", l: "共通鍵暗号方式", ly: "TLS", v: "例：AES-GCM", r: "鍵が決まったあとの MQTT のやり取りは、速い共通鍵暗号で暗号化する。" },
            { id: "gw-srvcert", l: "サーバ証明書", ly: "TLS", r: "届いた証明書が iot.example.jp のもので、信頼できる認証局の署名があるかを確かめる。" },
            {
              id: "gw-mutual", l: "相互認証", full: "相互認証（TLS のクライアント認証）", t: false, ly: "TLS",
              d: "TLS で、サーバーが CertificateRequest を送り、クライアントも証明書と自分の秘密鍵による署名（CertificateVerify）を返して、双方が相手を確かめること。",
              s: [RFC(8446, "TLS 1.3")],
              r: "ID とパスワードではなく、証明書で「登録済みのゲートウェイだ」と示す。",
              rel: ["br-auth"],
              c: [
                { id: "gw-clicert", l: "クライアント証明書", ly: "TLS", v: "CN=gw-naha01", r: "ゲートウェイ1台ごとに発行したデバイス証明書。IoT 基盤に見せる身分証。" },
                { id: "gw-x509", l: "X.509", ly: "TLS", r: "証明書の形。持ち主（gw-naha01）・期限・公開鍵・認証局の署名が入っている。" },
                { id: "gw-keypair", l: "秘密鍵と公開鍵", ly: "TLS", r: "秘密鍵で CertificateVerify に署名し、IoT 基盤は証明書の公開鍵で確かめる。秘密鍵は外に出さない。" },
                { id: "gw-tpm", l: "TPM", ly: "TLS", r: "秘密鍵をチップの中で作って閉じ込める。", c: [{ id: "gw-tamper", l: "耐タンパ性", ly: "TLS", r: "畑のゲートウェイは盗まれたり分解されたりしうる。チップを開けても鍵を読み出しにくくする。" }] },
                { id: "gw-sig", l: "デジタル署名", ly: "TLS", r: "CertificateVerify は、それまでのやり取りのハッシュ値に秘密鍵で付けた署名。", c: [{ id: "gw-hash", l: "ハッシュ値", full: "ハッシュ値（メッセージダイジェスト）", t: "メッセージダイジェスト", ly: "TLS", v: "SHA-256", r: "やり取り全体を決まった長さの値にまとめ、それに署名する。" }] },
              ],
            },
          ],
        },
        {
          id: "gw-mqtt", l: "MQTT", ly: "L7",
          r: "IoT 基盤（ブローカー）へ温度をパブリッシュする。ヘッダーが小さく、細い回線でも動く。",
          rel: ["broker"],
          c: [
            { id: "gw-pubsub", l: "パブリッシュ/サブスクライブ型", ly: "L7", r: "ゲートウェイは送り先を知らない。トピックを付けてブローカーに渡すだけで、購読している相手に届く。" },
            {
              id: "gw-connect", l: "CONNECT", t: false, ly: "L7", v: "クライアント ID：gw-naha01",
              d: "MQTT で、クライアントがブローカーに最初に送る接続の申し込み。クライアント ID・キープアライブの秒数・Will メッセージなどを入れる。ブローカーは CONNACK で答える。",
              s: [MQTT311],
              r: "TLS の上で最初に送る。ブローカーが CONNACK を返せば送り始められる。",
              c: [
                { id: "gw-keepalive", l: "キープアライブ", full: "キープアライブ（PINGREQ）", t: false, ly: "L7", v: "60秒", d: "MQTT で、決めた秒数のあいだ何も送らなければ PINGREQ を送り、PINGRESP で答えてもらって接続が生きているか確かめる仕組み。", s: [MQTT311], r: "10分おきの送信のあいだも、つながっていることを確かめる。NAPT の変換表が消えるのも防ぐ。", rel: ["rt-napt"] },
                { id: "gw-will", l: "Will メッセージ", t: false, ly: "L7", v: "farm/naha01/status：offline", d: "MQTT で、クライアントが DISCONNECT を送らずに切れたとき、代わりにブローカーが配るよう CONNECT で預けておくメッセージ。", s: [MQTT311], r: "ゲートウェイの電源が落ちたら、ブローカーが「offline」を配ってくれる。" },
              ],
            },
            { id: "gw-topic", l: "トピック", t: false, ly: "L7", v: "farm/naha01/house1/temp", d: "MQTT のメッセージに付ける宛先の名前。/ で区切った階層になっていて、受ける側はこれを購読する。", s: [MQTT311], r: "どの畑のどのハウスの何の値かを表す。" },
            {
              id: "gw-qos", l: "QoS（MQTT）", t: false, ly: "L7", v: "QoS 1",
              d: "MQTT のメッセージの届け方の約束。0 は最大1回（確認なし）、1 は最低1回（PUBACK で確認）、2 はちょうど1回（4回のやり取り）。",
              s: [MQTT311],
              r: "QoS 1 にして、PUBACK が来なければ送り直す。重なって届いてもよい温度の値に合う。",
              c: [{ id: "gw-retrans", l: "再送制御", ly: "L7", r: "PUBACK が来なければ DUP の印を付けて送り直す。" }, { id: "gw-puback", l: "PUBACK", t: false, ly: "L7", d: "MQTT で、QoS 1 の PUBLISH を受け取ったことをパケット識別子を付けて知らせる返事。", s: [MQTT311], r: "ブローカーから返ってくれば、その値は確かに届いた。" }],
            },
            { id: "gw-payload", l: "ペイロード", ly: "L7", v: "JSON 約40バイト", r: "PUBLISH の中身。MQTT 自身は中身の形を決めないので、JSON を入れる。", c: [{ id: "hdr-mqtt", hdr: "mqtt" }] },
          ],
        },
        { id: "gw-fwupdate", l: "ファームウェアのセキュアアップデート", ly: "L7", r: "IoT 基盤から届く新しいファームウェアの署名を確かめ、正しいものだけを入れる。畑に行かずに直せる。" },
      ],
    },

    /* ---------------- 畑の事務所の光回線 ---------------- */
    {
      id: "rt", l: "ルーター", full: "事務所のブロードバンドルーター", zone: "office", col: 0, row: 1, icon: "router", t: false,
      d: "事務所の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・外からの通信を止める機能などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "ゲートウェイのデフォルトゲートウェイ。光回線でプロバイダにつながり、そこから東京へ向かう。",
      c: [
        { id: "rt-ftth", l: "FTTH", ly: "L2", r: "事務所まで来ている光回線。ここからプロバイダの網に入る。", c: [{ id: "rt-ipoe", l: "IPoE", ly: "L2", r: "PPP を使わずに IP でつなぐ方式。IPv6 はこの方式で配られることが多い。" }] },
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.10.20:50100 ⇔ 203.0.113.30:61010",
          r: "外へ出るとき送信元を事務所のグローバル IP アドレスに書き換え、対応を表に覚える。",
          c: [{ id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.30", r: "事務所に1つだけある、インターネットで通じるアドレス。" }],
        },
        { id: "rt-stateful", l: "ステートフルインスペクション", ly: "L4", r: "内から始めた通信の返事だけを通し、外から始まる通信は止める。" },
        {
          id: "rt-outbound", l: "内からつなぐ", full: "内からつなぐ（アウトバウンド接続）", t: false, ly: "L4",
          d: "LAN の中の機器のほうから外のサーバーへ TCP の接続を始めること。NAPT やファイアウォールの内側の機器でも、返事は自動で通る。",
          s: [RFC(3022, "NAPT")],
          r: "ゲートウェイから IoT 基盤へつなぎに行くので、ルーターの穴あけ（ポート開放）がいらない。MQTT がつないだままにするのはこのため。",
          rel: ["gw-keepalive"],
        },
      ],
    },

    /* ---------------- 利用者のスマホと携帯の基地局 ---------------- */
    {
      id: "phone", l: "スマホ", full: "利用者のスマートフォン（ダッシュボードのアプリ）", zone: "user", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      r: "那覇にいる利用者が、ハウスの温度をアプリで見る。暑くなりすぎたら通知を受け取る。",
      c: [
        { id: "ph-mfa", l: "多要素認証", ly: "L7", r: "アプリにログインするとき、パスワードに加えてスマホに届く確認で本人を確かめる。", rel: ["api-token"] },
        { id: "ph-https", l: "HTTPS", ly: "TLS", v: "TCP 443", r: "API サーバーとのやり取りは HTTPS。", rel: ["api-rest"], c: [{ id: "ph-srvcert", l: "サーバ証明書", ly: "TLS", v: "CN=app.example.jp", r: "app.example.jp の正しさを確かめてからログインの情報を送る。" }] },
        { id: "ph-handover", l: "ハンドオーバー", ly: "L2", r: "利用者が移動しても、基地局を切り替えて通信を続ける。" },
        { id: "ph-cgn", l: "CGN", ly: "L3", ip: 4, r: "スマホの IPv4 アドレスは携帯会社の CGN で変換されてから外へ出る。スマホから API へつなぐので問題ない。" },
        { id: "ph-notify", l: "通知の受け取り", t: false, ly: "L7", d: "アプリを開いていなくても、OS の通知の仕組みを通じてサーバーからの知らせを画面に出すこと。", s: [RFC(8030, "Web Push")], r: "「ハウス1が 36℃ を超えた」と画面に出る。", rel: ["pu-push"] },
      ],
    },
    {
      id: "bs", l: "基地局", full: "携帯電話の基地局", zone: "user", col: 1, row: 1, icon: "building-broadcast-tower", t: "基地局",
      r: "スマホと電波でやり取りし、携帯会社の網を通ってインターネットへつなぐ。",
      c: [
        { id: "bs-lte", l: "LTE", ly: "L2", r: "スマホと基地局の間の無線。グラフのデータくらいなら十分速い。" },
        { id: "bs-5g", l: "5G", ly: "L2", r: "5G のエリアならこちら。多数同時接続は、将来センサーを直接つなぐときにも効く。" },
      ],
    },

    /* ---------------- インターネット（IX） ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（IX でつなぐ）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "沖縄から来たプロバイダや携帯会社の網と、クラウドの網をつなぐ。どの道で届けるかを BGP で決める。",
      c: [
        {
          id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3",
          d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。",
          s: [RFC(4271, "BGP-4")],
          r: "プロバイダも携帯会社もクラウドも、それぞれ1つの AS。",
          c: [{ id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "プロバイダとクラウドの網が大手町の IX でつながる（直接つなぐ場合もある）。" }],
        },
        { id: "core-redundant", l: "回線の冗長化", ly: "L3", r: "沖縄と九州の間には別々の経路の海底ケーブルがあり、1本が切れても別の道で届く。" },
        { id: "core-latency", l: "RTT", full: "RTT（往復の時間）", ly: "L3", v: "那覇〜東京 例：30〜40ミリ秒（経路による）", r: "海底ケーブルと基幹回線を通って往復する時間。10分おきの温度には問題にならない。" },
      ],
    },

    /* ---------------- クラウドの IoT 基盤 ---------------- */
    {
      id: "broker", l: "MQTTブローカー", full: "IoT 基盤の MQTT ブローカー（iot.example.jp）", zone: "iot", col: 0, row: 1, icon: "server-bolt", t: "ブローカ",
      r: "ゲートウェイからの PUBLISH を受け、そのトピックを購読しているルールエンジンや保存の係に配る。",
      c: [
        {
          id: "br-tls", l: "TLS の終端", t: false, ly: "TLS",
          d: "TLS の暗号をほどき、中のデータを取り出すところ。ここで証明書を使って相手を確かめる。",
          s: [RFC(8446, "TLS 1.3")],
          r: "8883 番で待ち、サーバ証明書を見せ、ゲートウェイには CertificateRequest でクライアント証明書を求める。",
          rel: ["gw-tls"],
          c: [{ id: "br-srvcert", l: "サーバ証明書", ly: "TLS", v: "CN=iot.example.jp", r: "ゲートウェイに見せる IoT 基盤の身分証。" }],
        },
        {
          id: "br-auth", l: "デバイス認証", t: false, ly: "TLS",
          d: "機器ごとに発行した証明書や鍵で、つないできた機器が登録済みの本物かを確かめること。",
          s: [IPAIOT, RFC(5280, "X.509 証明書と CRL")],
          r: "証明書の署名を自分たちの認証局までたどり、登録簿に gw-naha01 があるかを見る。",
          rel: ["gw-mutual"],
          c: [
            { id: "br-ca", l: "認証局", ly: "TLS", r: "デバイス証明書を発行した認証局。その証明書を前もって IoT 基盤に登録しておく。", c: [{ id: "br-pki", l: "PKI", ly: "TLS", r: "認証局・証明書・失効の仕組みをまとめて、機器の公開鍵の持ち主を保証する。" }] },
            { id: "br-registry", l: "デバイスの登録簿", t: false, ly: "L7", v: "gw-naha01：有効", d: "IoT 基盤が、つないでよい機器の名前・証明書・状態を記録しておく表。", s: [IPAIOT], r: "ここで無効にした機器は、証明書が期限内でもつなげない。" },
            { id: "br-crl", l: "CRL", ly: "TLS", r: "盗まれたゲートウェイの証明書は失効させ、CRL に載せて拒む。" },
            { id: "br-ocsp", l: "OCSP", ly: "TLS", r: "CRL を全部読む代わりに、その証明書が失効しているかをオンラインで問い合わせる方法。" },
          ],
        },
        {
          id: "br-authz", l: "認可", t: "認証と認可", ly: "L7",
          r: "認証のあと、この機器がどのトピックに PUBLISH・SUBSCRIBE してよいかをポリシーで決める。",
          c: [{ id: "br-least", l: "最小権限の原則", ly: "L7", v: "farm/naha01/# の PUBLISH だけ許可", r: "乗っ取られても、ほかの畑のトピックには書けない。" }],
        },
        {
          id: "br-sub", l: "購読（SUBSCRIBE）", t: false, ly: "L7",
          d: "MQTT で、受ける側がブローカーに「このトピックのメッセージを送って」と申し込むこと。ブローカーは SUBACK で答える。",
          s: [MQTT311],
          r: "ルールエンジンと保存の係が前もって購読しておき、届いた温度が両方に配られる。",
          c: [{ id: "br-wild", l: "ワイルドカード（MQTT）", t: false, ly: "L7", v: "farm/+/+/temp", d: "MQTT のトピックの購読で、+ は1階層、# はそれより下の全階層に当てはまる記号。", s: [MQTT311], r: "全部の畑・ハウスの温度を1つの購読でまとめて受ける。" }],
        },
        {
          id: "br-retain", l: "保持メッセージ", full: "保持メッセージ（retain）", t: false, ly: "L7",
          d: "MQTT で RETAIN の印を付けた PUBLISH を、ブローカーがトピックごとに最後の1つだけ覚えておき、あとから購読した相手にすぐ渡す仕組み。",
          s: [MQTT311],
          r: "ゲートウェイの状態（online／offline）は保持し、あとから見た人にも最新の状態が分かるようにする。",
        },
        {
          id: "br-session", l: "セッションの保持", t: false, ly: "L7",
          d: "MQTT で Clean Session を 0（5.0 では Clean Start を 0）にしてつなぐと、切れても購読と未配達の QoS 1・2 のメッセージをブローカーが覚えておく仕組み。",
          s: [MQTT311, MQTT5],
          r: "回線が一時切れても、つなぎ直したときに続きから受け渡せる。",
        },
        {
          id: "br-avail", l: "可用性", ly: "L7",
          r: "ブローカーが止まると全部の畑のデータが止まる。止まらないことが一番大事。",
          c: [{ id: "br-scale", l: "スケールアウト", ly: "L7", r: "ブローカーを複数台にして、センサーが増えても、1台が壊れても受け続ける。" }],
        },
        { id: "br-tenant", l: "マルチテナント", ly: "L7", r: "IoT 基盤は多くの利用者で共有する。トピックと証明書で、利用者ごとにデータを分ける。" },
      ],
    },

    /* ---------------- クラウド：判定と保存 ---------------- */
    {
      id: "rule", l: "ルールエンジン", full: "ルールエンジン（しきい値の判定）", zone: "data", col: 0, row: 1, icon: "server-cog", t: false,
      d: "IoT 基盤に届いたメッセージを条件で選び、保存や通知など決めた処理へ振り分ける仕組み。",
      s: [RULES],
      r: "温度を購読し、しきい値を超えたら通知の係に知らせる。",
      c: [
        { id: "ru-stream", l: "ストリーミングデータ", ly: "L7", r: "畑のセンサーから10分おきに次々と届く温度。届くたびにその場で判定する。" },
        {
          id: "ru-threshold", l: "しきい値", ly: "L7", v: "35℃",
          r: "これを超えたら「暑すぎる」と判断して通知する境目。作物に合わせて利用者が決める。一度だけの外れ値で鳴りすぎないよう、2回続けて超えたときだけ知らせる。",
        },
        { id: "ru-faas", l: "FaaS", ly: "L7", r: "条件に合ったときだけ、通知を送る小さな関数を動かす。", c: [{ id: "ru-serverless", l: "サーバレスアーキテクチャ", ly: "L7", r: "関数を動かすサーバーは IoT 基盤の側が用意するので、利用者はサーバーの管理をしなくてよい。" }] },
        { id: "ru-actuator", l: "アクチュエーター", ly: "L7", r: "次の段階では、通知に加えて換気扇を動かす命令をトピックで送ることもできる。" },
      ],
    },
    {
      id: "db", l: "時系列DB", full: "時系列データベース", zone: "data", col: 1, row: 1, icon: "database", t: false,
      d: "時刻と値の組を、時刻の順にたくさん書き込み、期間を指定して読み出すことに向いたデータベース。",
      s: [TSDB],
      r: "届いた温度を時刻と一緒に保存する。グラフはここから読む。",
      c: [
        { id: "db-ts", l: "時系列データ", ly: "L7", v: "2026-07-01T13:10 house1 temp=24.8", r: "1つのハウスの温度を時間の順に並べたもの。" },
        { id: "db-nosql", l: "NoSQL", ly: "L7", r: "書き込みの多いセンサーのデータは、表の結合が要らないので NoSQL の型が向く。", c: [{ id: "db-kvs", l: "キーバリュー型データベース", ly: "L7", v: "house1#2026-07-01T13:10 → 24.8", r: "ハウスと時刻をキーにして値を引く形もよく使う。" }] },
        { id: "db-repl", l: "レプリケーション", ly: "L7", r: "別の場所のサーバーにも同じデータを複製し、1か所が壊れても失わない。" },
        {
          id: "db-retention", l: "保存期間", t: false, ly: "L7", v: "10分おきの値は90日",
          d: "データを残しておく期間を決め、過ぎたものを消したり、1時間ごとの平均などにまとめたりする決まり。",
          s: [TSDB],
          r: "古い細かい値は1時間ごとの平均にまとめ、容量を抑える。",
          c: [
            { id: "db-batch", l: "バッチ処理", ly: "L7", r: "1時間ごとの平均は、夜中にまとめて計算する。" },
            { id: "db-object", l: "オブジェクトストレージ", ly: "L7", r: "期間を過ぎた元の値は、安いオブジェクトストレージに移して残す。" },
            { id: "db-lake", l: "データレイク", ly: "L7", r: "加工しないまま貯めておき、あとで収穫量との関係を分析するのに使う。" },
          ],
        },
      ],
    },

    /* ---------------- クラウド：アプリと通知 ---------------- */
    {
      id: "api", l: "APIサーバー", full: "ダッシュボードの API サーバー（app.example.jp）", zone: "app", col: 0, row: 1, icon: "server", t: false,
      d: "スマホのアプリから HTTPS で頼まれて、データベースの値を JSON で返すサーバー。",
      s: [RFC(9110, "HTTP の意味")],
      r: "利用者を確かめ、その人の畑の温度だけを返す。",
      c: [
        { id: "api-rest", l: "REST API", ly: "L7", v: "GET /farms/naha01/houses/1/temp?from=-24h", r: "ハウス1の24時間分の温度を JSON で返す。", rel: ["ph-https"], c: [{ id: "api-get", l: "GET", ly: "L7", r: "値を読むだけなので GET を使う。" }, { id: "api-json", l: "JSON", ly: "L7", v: "[{\"t\":\"13:10\",\"temp\":24.8},…]", r: "返す値の形。アプリはこれでグラフを描く。" }] },
        { id: "api-authz", l: "認可", t: "認証と認可", ly: "L7", r: "トークンの持ち主が naha01 の畑の利用者かを確かめ、ほかの人の畑の値は返さない。" },
        {
          id: "api-token", l: "アクセストークン", ly: "L7",
          r: "ログインのあと、アプリが要求ごとに付けて送る。API サーバーは期限と権限を確かめる。",
          c: [{ id: "api-oauth", l: "OAuth 2.0", ly: "L7", r: "トークンを発行して使う手順の決まり。ここではアプリにアクセストークンを渡すのに使う。" }, { id: "api-jwt", l: "JWT", ly: "L7", v: "Authorization: Bearer eyJ…", r: "トークンの形。署名があるので、API サーバーは改ざんされていないか確かめられる。" }],
        },
        { id: "api-dash", l: "ダッシュボード", ly: "L7", r: "畑ごとの温度・湿度・電池・ゲートウェイの状態を1画面にまとめる。" },
        { id: "api-ws", l: "WebSocket", ly: "L7", r: "画面を開いているあいだは接続をつないだままにし、新しい値が届くたびにサーバーから送る。" },
      ],
    },
    {
      id: "push", l: "通知サーバー", full: "通知サーバー", zone: "app", col: 1, row: 1, icon: "bell-ringing", t: false,
      d: "決めた条件になったとき、利用者の端末へ知らせを送るサーバー。",
      s: [RFC(8030, "Web Push")],
      r: "ルールエンジンから頼まれて、利用者のスマホへ「暑すぎる」と知らせる。",
      c: [
        {
          id: "pu-push", l: "プッシュ通知", t: false, ly: "L7",
          d: "端末が前もって通知用のサービスとつないでおき、サーバーはそのサービスに頼んで、アプリを開いていない端末にも知らせを届ける仕組み。",
          s: [RFC(8030, "Web Push")],
          r: "OS の提供元が運営する通知のサービスを通して、スマホに届ける。",
          rel: ["ph-notify"],
          c: [{ id: "pu-tls", l: "TLS", ly: "TLS", r: "通知サーバーと通知のサービスの間も TLS で暗号化する。" }, { id: "pu-token", l: "通知の宛先", t: false, ly: "L7", d: "プッシュ通知で、どの端末のどのアプリに届けるかを表す値。端末がアプリの登録のときに受け取り、サーバーに知らせておく。", s: [RFC(8030, "Web Push")], r: "利用者のスマホの宛先を、ログインのときに登録しておく。" }],
        },
      ],
    },
  ],

  links: [
    ["sensor", "gw"], ["gw", "rt"], ["rt", "core"], ["core", "broker"], ["broker", "rule"], ["broker", "db"],
    ["rule", "push"], ["api", "db"], ["core", "api"], ["push", "core"], ["phone", "bs"], ["bs", "core"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "ゲートウェイを事務所のルーターにつなぐ。DHCP で IP アドレス 192.168.10.20・デフォルトゲートウェイ・DNS サーバーをもらう。", path: ["gw", "rt", "gw"], on: ["gw-ipconf", "gw-dhcp"] },
    { ip: 6, t: "ゲートウェイを事務所のルーターにつなぐ。ルーターの RA のプレフィックスから、SLAAC で 2001:db8:10::20 を作る。", path: ["gw", "rt", "gw"], on: ["gw-ipconf", "gw-slaac"] },
    { t: "IoT 基盤の名前 iot.example.jp を DNS で引き、アドレスを得る。", path: ["gw", "rt", "gw"], on: ["gw-dns"] },
    { ip: 4, t: "宛先 TCP 8883 番へ SYN を送る。ルーターが NAPT で送信元を 203.0.113.30:61010 に書き換え、光回線から海底ケーブルを通って東京へ。", path: ["gw", "rt", "core", "broker"], pk: [
      { seg: ["gw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: "192.168.10.20", dip: "198.51.100.10", ttl: "64", sport: "50100", dport: "8883" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.30", dip: "198.51.100.10", ttl: "63", sport: "61010", dport: "8883", note: "NAPT で送信元が 203.0.113.30:61010 に変わる。MAC はルーターを越えるたびに付け替え、TTL は1減る。" },
      { seg: ["core", "broker"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.30", dip: "198.51.100.10", ttl: "56", sport: "61010", dport: "8883", note: "海底ケーブルと基幹回線のルーターの数だけ TTL が減っている。" },
    ], on: ["gw-tcp", "gw-8883", "rt-ftth", "rt-napt", "rt-global", "rt-outbound", "core-ix"] },
    { ip: 6, t: "宛先 TCP 8883 番へ SYN を送る。IPv6 では書き換えなしで、光回線から海底ケーブルを通って東京へ。", path: ["gw", "rt", "core", "broker"], pk: [
      { seg: ["gw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: "2001:db8:10::20", dip: "2001:db8:100::10", ttl: "64", sport: "50100", dport: "8883" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:10::20", dip: "2001:db8:100::10", ttl: "63", sport: "50100", dport: "8883", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "broker"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:10::20", dip: "2001:db8:100::10", ttl: "56", sport: "50100", dport: "8883" },
    ], on: ["gw-tcp", "gw-8883", "rt-ftth", "rt-outbound", "core-ix"] },
    { t: "ブローカーが SYN/ACK を返し、TCP の接続ができる。返事はルーターのステートフルインスペクションで自動的に通る。", path: ["broker", "core", "rt", "gw"], on: ["rt-stateful", "core-latency"] },
    { t: "TLS 1.3 の ClientHello を送る。ブローカーはサーバ証明書に加えて CertificateRequest を返し、クライアント証明書を求める。", path: ["gw", "rt", "core", "broker", "core", "rt", "gw"], on: ["gw-tls", "br-tls", "gw-srvcert", "gw-mutual"] },
    { t: "ゲートウェイがデバイス証明書（X.509）を送り、TPM の中の秘密鍵で CertificateVerify に署名する。", path: ["gw", "rt", "core", "broker"], on: ["gw-clicert", "gw-x509", "gw-keypair", "gw-tpm"] },
    { t: "ブローカーが証明書の署名を自分たちの認証局までたどり、CRL に載っていないこと、登録簿で有効なことを確かめる。相互認証ができた。", path: ["broker"], on: ["br-auth", "br-ca", "br-crl", "br-registry"] },
    { t: "暗号化した TLS の中で MQTT の CONNECT を送る。クライアント ID・キープアライブ 60 秒・Will メッセージを入れる。ブローカーが CONNACK を返す。", path: ["gw", "rt", "core", "broker", "core", "rt", "gw"], on: ["gw-mqtt", "gw-connect", "gw-keepalive", "gw-will", "br-session"] },
    { t: "ブローカーはポリシーで、このゲートウェイに farm/naha01/# への PUBLISH だけを許す。", path: ["broker"], on: ["br-authz", "br-least"] },
    { t: "畑のセンサーの電源を入れる。OTAA で DevEUI を入れた Join-request を送る。", path: ["sensor", "gw"], on: ["s-otaa", "s-deveui", "s-join", "s-lora", "s-lpwa"] },
    { t: "ゲートウェイ（内蔵のネットワークサーバー）が Join-accept を返す。センサーは DevAddr を受け取り、NwkSKey と AppSKey を作る。", path: ["gw", "sensor"], on: ["gw-ns", "s-join", "s-skey", "s-devaddr"] },
    { t: "センサーがスリープから起き、サーミスタの電圧を A/D 変換して温度 24.8℃ を得る。", path: ["sensor"], on: ["s-sleep", "s-temp", "s-thermistor", "s-adc", "s-wdt"] },
    { t: "キャリアセンスで電波が空いているのを確かめ、LoRaWAN のフレームを送る。中身は AppSKey で暗号化し、FCnt を1増やし、NwkSKey で MIC を付ける。", path: ["sensor", "gw"], pk: [
      { seg: ["sensor", "gw"], "DevAddr": "0x260B1234", "FCnt": "1523", "FPort": "2", "周波数": "923.2 MHz（AS923）", "中身": "AppSKey で暗号化（温度・湿度・電池）", "MIC": "NwkSKey で計算した 32 ビット", note: "LoRaWAN の電波には IP アドレスも MAC アドレスもない。端末は DevAddr で見分け、FCnt は送るたびに1増える。" },
    ], on: ["s-cs", "s-sf", "s-frame", "s-fcnt", "s-mic", "s-aes", "gw-lorarx", "gw-star"] },
    { t: "送ったあと短い受信窓を2回だけ開き、知らせがなければまた眠る。", path: ["sensor"], on: ["s-classa", "s-power"] },
    { t: "ゲートウェイが MIC と FCnt を確かめ（リプレイ攻撃を拒む）、AppSKey で中身を復号して JSON にする。", path: ["gw"], on: ["gw-ns", "gw-replay", "gw-decrypt", "gw-edge", "gw-json"] },
    { t: "トピック farm/naha01/house1/temp、QoS 1 で PUBLISH する。中身は JSON。", path: ["gw", "rt", "core", "broker"], pk: [
      { seg: ["sensor", "gw"], "DevAddr": "0x260B1234", "FCnt": "1523", "中身": "AppSKey で暗号化した温度" },
      { seg: ["gw", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: ["192.168.10.20", "2001:db8:10::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "64", sport: "50100", dport: "8883", "トピック（TLS の中）": "farm/naha01/house1/temp", "QoS": "1", note: "ゲートウェイが復号した値を JSON にし、MQTT の PUBLISH として TLS の中に入れる。DevAddr と FCnt はここで消える。" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.30", "2001:db8:10::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "63", sport: ["61010", "50100"], dport: "8883", "トピック（TLS の中）": "farm/naha01/house1/temp", "QoS": "1", note: "IPv4 では接続のときと同じ NAPT の対応で送信元が書き換わる。トピックは暗号化されていて途中からは見えない。" },
      { seg: ["core", "broker"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.30", "2001:db8:10::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "56", sport: ["61010", "50100"], dport: "8883", "トピック（TLS の中）": "farm/naha01/house1/temp", "QoS": "1" },
    ], on: ["gw-pubsub", "gw-topic", "gw-qos", "gw-payload"] },
    { t: "ブローカーは許可されたトピックかを確かめ、PUBACK を返す。ゲートウェイはこれで届いたと分かる。", path: ["broker", "core", "rt", "gw"], pk: [
      { seg: ["broker", "core"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["203.0.113.30", "2001:db8:10::20"], ttl: "64", sport: "8883", dport: ["61010", "50100"], "MQTT": "PUBACK（PUBLISH と同じパケット識別子）" },
      { seg: ["core", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["203.0.113.30", "2001:db8:10::20"], ttl: "57", sport: "8883", dport: ["61010", "50100"], "MQTT": "PUBACK（PUBLISH と同じパケット識別子）" },
      { seg: ["rt", "gw"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:01", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.168.10.20", "2001:db8:10::20"], ttl: "56", sport: "8883", dport: "50100", "MQTT": "PUBACK（PUBLISH と同じパケット識別子）", note: "IPv4 ではルーターが NAPT の変換表を見て、宛先をゲートウェイの 192.168.10.20:50100 に戻す。" },
    ], on: ["br-authz", "gw-puback"] },
    { t: "ブローカーは farm/+/+/temp を購読しているルールエンジンと時系列 DB の両方に配る。", path: ["broker", "rule"], on: ["br-sub", "br-wild", "ru-stream"] },
    { t: "時系列 DB が時刻と一緒に温度を書き込む。古い値は保存期間を過ぎたらまとめ、元の値はオブジェクトストレージへ移す。", path: ["broker", "db"], on: ["db-ts", "db-nosql", "db-retention", "db-object", "db-lake"] },
    { t: "次の送信まで何もないあいだは、PINGREQ と PINGRESP で接続が生きているか確かめる。NAPT の変換表も消えずに残る。", path: ["gw", "rt", "core", "broker", "core", "rt", "gw"], on: ["gw-keepalive", "rt-napt", "rt-outbound"] },
    { t: "那覇の利用者がアプリを開く。スマホは LTE で基地局につながり、HTTPS で API サーバーにログインする。多要素認証のあとアクセストークン（JWT）を受け取る。", path: ["phone", "bs", "core", "api", "core", "bs", "phone"], pk: [
      { seg: ["phone", "bs"], sip: ["10.160.0.25", "2001:db8:4::25"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "64", sport: "50200", dport: "443", note: "LTE の無線区間には Ethernet の MAC アドレスがない。" },
      { seg: ["bs", "core"], sip: ["203.0.113.200", "2001:db8:4::25"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "62", sport: ["40200", "50200"], dport: "443", note: "IPv4 では携帯会社の網の出口にある CGN で、送信元が共有のグローバル IP アドレスとポートに書き換わる。IPv6 はそのまま。" },
      { seg: ["core", "api"], dmac: "00:00:5E:00:53:44", smac: "00:00:5E:00:53:31", sip: ["203.0.113.200", "2001:db8:4::25"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "57", sport: ["40200", "50200"], dport: "443", note: "途中のルーターの数だけ TTL が減っている。API サーバーから見た送信元は CGN のアドレス。" },
    ], on: ["bs-lte", "bs-5g", "ph-https", "ph-mfa", "api-token", "api-jwt"] },
    { t: "アプリが REST API で24時間分の温度を頼む。API サーバーが時系列 DB から読んで JSON で返し、スマホがグラフを描く。", path: ["phone", "bs", "core", "api", "db", "api", "core", "bs", "phone"], on: ["api-rest", "db-ts", "api-dash"] },
    { t: "画面を開いているあいだは WebSocket で、新しい温度が届くたびに API サーバーから送られる。", path: ["api", "core", "bs", "phone"], on: ["api-ws", "api-dash"] },
    { t: "昼にハウスが 36℃ になり、20分続けてしきい値 35℃ を超えた。ルールエンジンが FaaS の関数を動かし、通知サーバーに頼む。", path: ["sensor", "gw", "rt", "core", "broker", "rule", "push"], on: ["ru-threshold", "ru-faas", "ru-actuator"] },
    { t: "通知サーバーが、登録しておいた宛先へプッシュ通知を送る。アプリを開いていなくてもスマホに「ハウス1が 36℃」と出る。", path: ["push", "core", "bs", "phone"], on: ["pu-push", "pu-token", "ph-notify"] },
    { t: "停電でゲートウェイが切れると、キープアライブが途切れたブローカーが Will メッセージ「offline」を保持付きで配り、利用者にも知らせが届く。", path: ["broker", "rule", "push", "core", "bs", "phone"], on: ["gw-will", "br-retain", "ph-notify"] },
    { t: "後日、IoT 基盤から新しいファームウェアを送る。ゲートウェイは署名を確かめてから入れ替える。", path: ["broker", "core", "rt", "gw"], on: ["gw-fwupdate"] },
  ],

  /* 障害モード。after はふつうの手順をいくつ使うか、at は壊れている機器 */
  faults: [
    {
      id: "clock-reset", l: "時計が狂って証明書を確かめられない",
      after: 6, at: "gw",
      steps: [
        { t: "停電のあと、RTC の電池が切れていたゲートウェイの時計は 2000 年 1 月 1 日から動き出していた。時刻を合わせる前に TLS の ClientHello を送る。", path: ["gw", "rt", "core", "broker"], on: ["gw-tls"] },
        { t: "ブローカーがサーバ証明書を返す。ゲートウェイは今を 2000 年だと思っているので、証明書は有効期間が始まる前に見え、検証に失敗する。", path: ["broker", "core", "rt", "gw"], on: ["gw-srvcert", "gw-x509", "br-srvcert"] },
        { t: "ゲートウェイは TLS のアラート certificate_expired（期限切れと有効期間の外の両方を表す）を送って切り、つなぎ直しを繰り返す。スマホのダッシュボードのグラフは停電の時刻で止まったまま。", path: ["gw", "rt", "core", "broker"], on: ["gw-tls", "api-dash"] },
      ],
      check: "ゲートウェイのログに certificate is not yet valid のような行がないか、date で年月日を確かめる。TLS の前に NTP（UDP 123）で時刻を合わせる順になっているか、RTC の電池を見る。",
    },
    {
      id: "topic-denied", l: "トピックの打ち間違いで認可に弾かれる",
      after: 17, at: "gw",
      steps: [
        { t: "ゲートウェイの設定を書き換えたとき、トピックを farm/naha-01/house1/temp と打ち間違えた。そのまま QoS 1 で PUBLISH する。", path: ["gw", "rt", "core", "broker"], on: ["gw-topic", "gw-qos", "gw-pubsub"] },
        { t: "ブローカーの認可は farm/naha01/# への PUBLISH しか許さないので、受け取りを拒む。MQTT 5 なら PUBACK の理由コード 0x87（Not authorized）で知らせ、3.1.1 では PUBACK を返して捨てるか、接続を切る。", path: ["broker"], on: ["br-authz", "br-least", "gw-puback"] },
        { t: "ルールエンジンにも時系列 DB にも値が配られない。スマホのダッシュボードではハウス1のグラフが設定を変えた時刻から途切れ、36℃ になっても通知が来ない。", path: ["api", "core", "bs", "phone"], on: ["br-sub", "api-dash", "ru-threshold"] },
      ],
      check: "ブローカーの認可の拒否のログでクライアント ID gw-naha01 を探し、ゲートウェイの設定のトピックとポリシー farm/naha01/# を見比べる。MQTT のクライアントで farm/naha01/# を購読し、値が届くかを見る。",
    },
    {
      id: "napt-timeout", l: "キープアライブが長すぎて NAPT の対応が消える",
      after: 21, at: "rt",
      steps: [
        { t: "通信を減らすつもりで、キープアライブを 1200 秒にしていた。ルーターは無通信の TCP の対応を 600 秒（例）で消すので、次の通信より先に NAPT の変換表から消える。", path: ["rt"], on: ["gw-keepalive", "rt-napt", "rt-outbound"] },
        { t: "次の温度を PUBLISH する。変換表に対応がないので、ルーターが捨てるか、別のポートで送り出す。後者でもブローカーには知らない接続のパケットに見えるので RST で返される。", path: ["gw", "rt", "core", "broker"], on: ["gw-pubsub", "rt-napt", "rt-stateful"] },
        { t: "ゲートウェイは PUBACK が来ないので送り直し、やがて切れたと気づいて TLS と CONNECT からつなぎ直す。古い接続はブローカーがキープアライブの 1.5 倍で切って Will の「offline」を配るので、スマホに「ゲートウェイが止まった」という誤った知らせが届き、グラフにも抜けが出る。", path: ["broker", "rule", "push", "core", "bs", "phone"], on: ["gw-retrans", "gw-will", "ph-notify"] },
      ],
      check: "ゲートウェイのログで再接続の間隔を見て、ルーターの NAPT（TCP）の対応の保持時間と比べる。キープアライブを保持時間より十分短く（例 60 秒）する。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    lora: {
      title: "LoRaWAN のフレーム（PHYPayload、上り）", src: [LORAWAN],
      fields: [
        ["MType", 3, "フレームの種類。Join-request は 000、確認を求めない上りのデータは 010。"], ["RFU", 3, "将来のために空けてある。"],
        ["Major", 2, "LoRaWAN の版。00 は R1。"], ["DevAddr", 32, "網の中の端末のアドレス。ここでは 0x260B1234。"],
        ["FCtrl", 8, "ADR などの印と、FOpts の長さ。"], ["FCnt", 16, "フレームの通し番号（下位16ビット）。リプレイ攻撃を防ぐ。"],
        ["FOpts", 0, "網の制御のコマンド（0〜15バイト）。"], ["FPort", 8, "中身の種類を表すポート番号。1〜223 はアプリのデータ。"],
        ["FRMPayload", 0, "AppSKey で暗号化した中身（温度・湿度・電池）。"], ["MIC", 32, "NwkSKey で計算した改ざん検出の値（AES-CMAC）。"],
      ],
    },
    mqtt: {
      title: "MQTT の PUBLISH パケット（3.1.1）", src: [MQTT311, MQTT5],
      fields: [
        ["パケットの種類", 4, "PUBLISH は 3。CONNECT は 1、PUBACK は 4、PINGREQ は 12。"], ["DUP", 1, "送り直しなら 1。"],
        ["QoS", 2, "届け方。ここでは 1（最低1回）。"], ["RETAIN", 1, "1 ならブローカーが最後の値として覚えておく。"],
        ["残りの長さ", 0, "このあとのバイト数。1〜4 バイトの可変長で表す。"], ["トピック名", 0, "先頭2バイトが長さ、続いて UTF-8 の文字列。farm/naha01/house1/temp。"],
        ["パケット識別子", 16, "QoS 1・2 のときだけ付く番号。PUBACK はこの番号で返る。"], ["ペイロード", 0, "中身。ここでは JSON。5.0 ではパケット識別子の後ろにプロパティが入る。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50100（NAPT のあとは 61010）。"], ["宛先ポート", 16, "8883（MQTT over TLS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.10.20（NAPT のあとは 203.0.113.30）。"], ["宛先IPアドレス", 32, "198.51.100.10（iot.example.jp）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:10::20。"], ["宛先IPアドレス", 128, "2001:db8:100::10（iot.example.jp）。"],
      ],
    },
  },
};
