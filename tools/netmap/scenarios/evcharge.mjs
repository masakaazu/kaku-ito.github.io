/*
  シナリオ96：名護の道の駅で、電気自動車の急速充電器に会員カードをかざして充電する

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は充電器と充電管理クラウド（CSMS）の間の OCPP。充電器は LTE のモジュールと閉域の APN で東京のクラウドに
  wss:// の WebSocket をつなぎっぱなしにし、その上で JSON のメッセージ（BootNotification・Heartbeat・StatusNotification・
  Authorize・StartTransaction／TransactionEvent・MeterValues）をやり取りする。会員カードは NFC（FeliCa など）で読み、
  他社のカードは事業者間のローミングの仕組み（OCPI）で持ち主の事業者に問い合わせる。車と充電器の間は CCS の車として
  ISO 15118-2（PLC の HomePlug Green PHY の上の IPv6・SDP・TLS）で描き、日本で多い CHAdeMO（CAN）を語の中で添える。
  OTA（ota.mjs、車のソフトの更新）・IoT（iot.mjs、センサーと MQTT）・QR 決済（qrpay.mjs）とは別に、
  充電の流れ（認証 → 開始 → 計量 → 終了 → 料金）を主役にする。特定の会社の名前は出さない。

  OCPP は Open Charge Alliance の公開仕様（OCPP 1.6 と OCPP-J 1.6、1.6 のセキュリティの拡張、OCPP 2.0.1。2.0.1 は IEC 63584）で、
  WebSocket は RFC 6455、ISO 15118 は ISO の規格の概要（-2 がネットワークとアプリケーション、-3 が物理層とデータリンク層）、
  CHAdeMO は CHAdeMO 協議会の公開情報と IEEE 2030.1.1、OCPI は EVRoaming Foundation の公開情報、
  OCPP の要件化と kWh 課金の方針は経済産業省の充電インフラの資料で確かめた。
  道の駅は名護市許田のあたりを場所の例として使う（実際の充電器の有無や事業者とは関係ない）。
  携帯会社のコア網と CSMS を東京に置くこと、名前・アドレス・ID は説明のための仮の例。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp）と私設の 10/8・172.16/12 を使う。
  閉域の APN の中は私設の IPv4（充電器 10.64.1.20、CSMS 172.16.10.10）で、インターネットを通らないので NAPT はない。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const OCPP = { label: "Open Charge Alliance「Open Charge Point Protocol」（OCPP 1.6・2.0.1・2.1。2.0.1 は IEC 63584）", href: "https://openchargealliance.org/protocols/open-charge-point-protocol/" };
const OCPP_DL = { label: "Open Charge Alliance「Download OCPP」（OCPP 1.6／OCPP-J 1.6・1.6 のセキュリティの拡張・2.0.1 の仕様書）", href: "https://openchargealliance.org/download-ocpp/" };
const OCA_PICS = { label: "Open Charge Alliance「OCPP 2.0.1 PICS（CSMS）」（セキュリティプロファイル 1〜3）", href: "https://openchargealliance.org/wp-content/uploads/2023/12/03.PICS_CSMS_full-1-1.pdf" };
const ISO15118_2 = { label: "ISO 15118-2:2014（車と充電器の通信：ネットワークとアプリケーションのプロトコル。V2GTP・TLS・TCP・IPv6・EXI）", href: "https://www.iso.org/standard/55366.html" };
const ISO15118_3 = { label: "ISO 15118-3:2015（車と充電器の通信：物理層とデータリンク層。コントロールパイロット線の上の HomePlug Green PHY）", href: "https://www.iso.org/standard/59675.html" };
const CHADEMO = { label: "CHAdeMO 協議会「CHAdeMO プロトコル」（規格の版の歩み）", href: "https://www.chademo.com/ja/protocol-development" };
const IEEE2030 = { label: "IEEE 2030.1.1（DC 急速充電器と双方向充電器の技術仕様。CHAdeMO をもとにする）", href: "https://standards.ieee.org/ieee/2030.1.1/7171/" };
const EVSEC = { label: "arXiv「Securing the Electric Vehicle Charging Infrastructure」（2021年。CHAdeMO は CAN、CCS は PLC と ISO 15118）", href: "https://arxiv.org/abs/2105.02905" };
const OCPI = { label: "EVRoaming Foundation「OCPI」（充電事業者と会員サービス事業者をつなぐ仕組み）", href: "https://evroaming.org/ocpi/" };
const METI = { label: "経済産業省 充電インフラ整備促進に関する検討会（第7回、2024年4月22日）事務局資料（指針の策定後の進捗）", href: "https://www.meti.go.jp/shingikai/mono_info_service/charging_infrastructure/pdf/007_03_00.pdf" };
const ITM = { label: "ITmedia スマートジャパン「充電インフラ」の新たな整備指針案（2023年9月6日。OCPP を補助の要件に、kWh の従量課金）", href: "https://www.itmedia.co.jp/smartjapan/articles/2309/06/news069_5.html" };
const TS23401 = { label: "3GPP TS 23.401（LTE の EPC の構成と手順）V16.8.0", href: "https://www.etsi.org/deliver/etsi_ts/123400_123499/123401/16.08.00_60/ts_123401v160800p.pdf" };
const TS29281 = { label: "3GPP TS 29.281（GTP-U）V16.1.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129281/16.01.00_60/ts_129281v160100p.pdf" };
const FELICA = { label: "ISO/IEC 18092:2013（NFCIP-1。FeliCa の方式をもとにした 212・424kbps を含む近距離無線通信。2023 年版に置き換え）", href: "https://www.iso.org/standard/56692.html" };

export default {
  id: "evcharge",
  order: 96,
  title: "名護の道の駅で、電気自動車の急速充電器に会員カードをかざして充電する",
  lead: "道の駅の急速充電器が LTE の閉域網で東京の充電管理クラウドに OCPP でつながったまま待ち、会員カードをかざすとクラウドに問い合わせて（他社のカードはローミングで持ち主の事業者に）充電を始め、終わると電力量で料金が記録されるまで。",
  /* 区間。名護に充電スタンドと車・基地局・利用者のスマホ、東京に携帯会社のコア網・CSMS・会員と料金・ローミング */
  zones: [
    { id: "station", label: "道の駅の充電スタンド", place: "nago", line: 0 },
    { id: "user", label: "利用者のスマホ", place: "nago", line: 1 },
    { id: "ran", label: "LTE の基地局", place: "nago", line: 1 },
    { id: "carrier", label: "携帯会社のコア網（閉域の APN）", place: "tokyo", line: 0 },
    { id: "cloud", label: "充電管理クラウド（CSMS）", place: "tokyo", line: 0 },
    { id: "backend", label: "クラウド：会員と料金", place: "tokyo", line: 1 },
    { id: "roam", label: "ローミング（他の事業者）", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。道の駅は名護市許田のあたり（場所の例）、コア網とクラウドは東京（仮の例）。
     名護は那覇より北なので、名前は点の右に出す */
  geo: {
    places: [
      { id: "nago", label: "沖縄・名護", sub: "道の駅の急速充電器（名護市許田のあたり、場所の例）", lon: 127.962, lat: 26.551, lab: "right" },
      { id: "tokyo", label: "東京", sub: "携帯会社のコア網・充電管理クラウド（仮の例）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 基地局から東京のコア網への道の例（名護から西ルートの海底ケーブルで九州へ、そこから基幹回線）
    routes: [
      { from: "nago", to: "tokyo", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 充電器・スマホと基地局の間の電波（位置は仮の例）
    lines: [{ kind: "radio", pts: [[127.962, 26.551], [127.975, 26.565], [127.99, 26.58]] }],
    sources: [
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "ウォーカープラス「道の駅 許田 やんばる物産センター」（沖縄県名護市字許田17-1。場所の例として使う）", href: "https://www.walkerplus.com/spot/ar1047s42677/map.html" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    OCPP, OCPP_DL, OCA_PICS, ISO15118_2, ISO15118_3, CHADEMO, IEEE2030, EVSEC, OCPI, METI, ITM, TS23401, TS29281, FELICA,
    RFC(6455, "WebSocket"), RFC(8259, "JSON"), RFC(8446, "TLS 1.3"), RFC(5280, "X.509 の証明書と CRL"), RFC(2986, "PKCS #10（CSR）"),
    RFC(7617, "Basic 認証"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(4861, "IPv6 の近隣探索"),
    RFC(4291, "IPv6 のアドレス"), RFC(5905, "NTPv4"), RFC(6888, "CGN の要件"),
  ],
  devices: [
    /* ---------------- 道の駅の充電スタンド ---------------- */
    {
      id: "ev", l: "電気自動車", full: "電気自動車（CCS の車の例）", zone: "station", col: 0, row: 1, icon: "car", t: false,
      d: "電池にためた電気でモーターを回して走る車。急速充電では、充電器が交流を直流に変えて車の電池に直接送り、車は電池の状態に合わせて電流を指示する。",
      s: [ISO15118_2, IEEE2030],
      r: "充電される側。ケーブルをつなぐと、充電器と通信して「何ボルト・何アンペアまで」を伝え、電池の状態を見ながら電流を指示し続ける。",
      c: [
        {
          id: "ev-evcc", l: "EVCC", full: "EVCC（車の側の通信の制御）", t: false, ly: "L7",
          d: "ISO 15118 で、車の側の通信を受け持つ部分（Electric Vehicle Communication Controller）。充電器の側の SECC と話す。",
          s: [ISO15118_2],
          r: "車の電池の管理の部分から目標の電流を聞き、充電器の SECC へ伝える。",
          rel: ["ch-secc"],
          c: [
            {
              id: "ev-15118", l: "ISO 15118-2", t: false, ly: "L7",
              d: "車と充電器の間の通信の国際規格の第2部。メッセージ・データの形（XML／EXI）・V2GTP・TLS・TCP・IPv6 の使い方と、車がネットワークの上で充電器を見つける手順を決める。",
              s: [ISO15118_2],
              r: "SessionSetup → ServiceDiscovery → 支払い方法の選択 → Authorization → 充電条件の確認 → PowerDelivery → CurrentDemand の順で進める。",
              c: [
                {
                  id: "ev-sdp", l: "SDP", full: "SDP（SECC Discovery Protocol）", t: false, ly: "L7",
                  d: "ISO 15118 で、車が充電器の SECC の IPv6 アドレスとポート番号を見つけるための手順。リンクの全員宛てのマルチキャストで尋ね、SECC がユニキャストで答える。",
                  s: [ISO15118_2],
                  r: "車は充電器のアドレスを知らないので、まず ff02::1 宛てに「SECC はどこ？TLS を使いたい」と尋ねる。",
                  rel: ["ch-sdpres"],
                  c: [{ id: "ev-sdpport", l: "SDP のポート", t: false, ly: "L4", v: "UDP 15118", d: "SDP の問い合わせを受ける SECC の UDP のポート番号。ISO 15118-2 が 15118 番と決めている。", s: [ISO15118_2], r: "車は宛先 UDP 15118 番に SDP の要求を送る。答えに TCP の接続先のポート番号が入っている。" }],
                },
                { id: "ev-v2gtp", l: "V2GTP", full: "V2GTP（V2G 転送プロトコル）", t: false, ly: "L7", d: "ISO 15118 のメッセージの前に付ける8バイトのヘッダー。版・中身の種類（SDP か EXI か）・長さを表す。", s: [ISO15118_2], r: "SDP も充電のメッセージも、この小さなヘッダーを付けて UDP や TCP に載せる。", c: [{ id: "hdr-v2gtp", hdr: "v2gtp" }] },
                { id: "ev-exi", l: "EXI", t: false, ly: "L7", d: "Efficient XML Interchange。XML の文書を短い2進のデータに詰めて表す W3C の形式。", s: [ISO15118_2, { label: "W3C「Efficient XML Interchange (EXI) Format 1.0」", href: "https://www.w3.org/TR/exi/" }], r: "XML で決めた充電のメッセージを EXI で小さくし、電力線の上の通信量を減らす。" },
                { id: "ev-eim", l: "EIM", full: "EIM（外部の手段での認証）", t: false, ly: "L7", d: "ISO 15118 で、車の中の証明書ではなく、会員カードやアプリなど車の外の手段で利用者を確かめる支払い方法（ExternalPayment）。", s: [ISO15118_2], r: "この車には契約の証明書がないので EIM を選ぶ。充電器はカードの結果が出るまで Authorization に「処理中」と答え続ける。", rel: ["ch-reader"] },
                {
                  id: "ev-pnc", l: "Plug & Charge", t: false, ly: "TLS",
                  d: "ISO 15118 で、車に入れた契約の証明書で認証し、ケーブルをつなぐだけで充電と支払いが済む方式。カードやアプリの操作がいらない。",
                  s: [ISO15118_2],
                  r: "対応する車なら、カードをかざす手順が要らない。充電器はこの車の契約の ID を OCPP で CSMS に送って確かめる。",
                  c: [
                    { id: "ev-contract", l: "契約の証明書", t: false, ly: "TLS", d: "Plug & Charge で、車の中に入れておく、利用者の契約を表す X.509 の証明書と秘密鍵。車はこれで要求に署名する。", s: [ISO15118_2, RFC(5280, "X.509 の証明書と CRL")], r: "車が「この契約で払う」ことを署名で示す。証明書は会員サービスの事業者が発行する。" },
                    { id: "ev-emaid", l: "eMAID", t: false, ly: "L7", v: "JP-EXA-C12345678-X（例）", d: "e-Mobility Account Identifier。充電の契約を表す ID。国の記号・事業者の記号・番号からなる。", s: [ISO15118_2], r: "契約の証明書に入っていて、OCPP の Authorize では idToken（種類 eMAID）として CSMS に送られる。" },
                  ],
                },
              ],
            },
            {
              id: "ev-dcseq", l: "DC 充電の準備と給電", t: false, ly: "L7",
              d: "ISO 15118 の DC 充電で、電流を流す前後に行うやり取りのまとまり。絶縁の確認・電圧合わせ・給電の開始と停止。",
              s: [ISO15118_2],
              r: "充電条件が決まったあと、安全を確かめてから電流を流す。",
              c: [
                { id: "ev-cablecheck", l: "CableCheck", t: false, ly: "L7", d: "ISO 15118 の DC 充電で、電流を流す前に充電器がケーブルと車の絶縁を確かめるやり取り。", s: [ISO15118_2], r: "絶縁が悪ければここで止め、電流を流さない。" },
                { id: "ev-precharge", l: "PreCharge", t: false, ly: "L7", d: "ISO 15118 の DC 充電で、充電器の出力の電圧を車の電池の電圧にそろえるやり取り。そろえてから車の側の接点を閉じる。", s: [ISO15118_2], r: "電圧の差が大きいまま接点を閉じると大きな電流が一気に流れるので、先にそろえる。" },
                { id: "ev-powerdelivery", l: "PowerDelivery", t: false, ly: "L7", d: "ISO 15118 で、車が給電の開始と停止を充電器に伝えるやり取り。", s: [ISO15118_2], r: "開始で電流が流れ始め、停止で充電器は出力を止める。" },
              ],
            },
            { id: "ev-param", l: "充電条件の確認", full: "ChargeParameterDiscovery", t: false, ly: "L7", d: "ISO 15118 で、車が電池の最大の電圧・電流を伝え、充電器が出せる範囲を答えるやり取り。", s: [ISO15118_2], r: "車は「最大 400V・125A」、充電器は「最大 50kW」などと伝え合い、両方が守れる範囲で充電する（値は例）。" },
            {
              id: "ev-current", l: "CurrentDemand", t: false, ly: "L7", d: "DC の充電中に、車が目標の電圧と電流を繰り返し伝え、充電器が今の出力を答えるやり取り。", s: [ISO15118_2],
              r: "電池が満ちてくると車は電流を絞るよう指示する。充電器はそのとおりに出力を下げる。",
              c: [{ id: "ev-soc", l: "充電率", full: "充電率（SOC）", t: false, ly: "L7", v: "35% → 80%（例）", d: "電池の容量に対して、今どれだけたまっているかの割合（State of Charge）。", s: [ISO15118_2], r: "車が充電器に知らせ、充電器の画面とアプリに出る。急速充電は 80% あたりで電流が下がる。" }],
            },
          ],
        },
        {
          id: "ev-ipv6", l: "IPv6", ly: "L3",
          r: "ISO 15118-2 の車と充電器の間は IPv6 だけを使う。インターネットへは出ないので、リンクローカルアドレスで足りる。",
          c: [
            { id: "ev-lla", l: "リンクローカルアドレス", tc: ["ap"], ly: "L3", v: "fe80::200:5eff:fe00:53e1", r: "車が自分の MAC アドレスから作る fe80:: のアドレス。電力線の上の、車と充電器だけのリンクで使う。" },
            { id: "ev-mcast", l: "マルチキャスト", ly: "L3", v: "ff02::1（リンクの全ノード）", r: "SDP の要求は充電器のアドレスを知らないまま送るので、リンクの全員宛てのマルチキャストにする。" },
            {
              id: "ev-tcp", l: "TCP", ly: "L4", v: "例：49200 → 64109",
              r: "SDP で知った SECC のアドレスとポートに TCP でつなぎ、その上で充電のメッセージをやり取りする。",
              c: [{ id: "ev-tls", l: "TLS", tc: ["ap"], ly: "TLS", r: "SDP で TLS を求めたので、TCP の上で TLS を結ぶ。Plug & Charge では TLS が必須。" }],
            },
          ],
        },
        {
          id: "ev-plc", l: "PLC", full: "PLC（電力線通信）", ly: "L2",
          r: "CCS では、充電ケーブルの中のコントロールパイロットの線に高い周波数の信号を重ねて、車と充電器がデータをやり取りする。",
          c: [
            { id: "ev-greenphy", l: "HomePlug Green PHY", t: false, ly: "L2", d: "電力線通信の HomePlug AV を、少ない電力と低い速さで足りる機器向けに絞った規格。ISO 15118-3 がコントロールパイロットの線の上で使う。", s: [ISO15118_3], r: "車と充電器の間の Ethernet のフレームを、ケーブルの線に乗せて運ぶ。" },
            { id: "ev-slac", l: "SLAC", t: false, ly: "L2", d: "Signal Level Attenuation Characterization。車が周りの充電器から届く信号の弱まり方を測り、自分がつながっている充電器を選んで同じ論理ネットワークに入る手順。", s: [ISO15118_3], r: "隣の充電器にも信号がもれるので、いちばん強く聞こえる（弱まりの小さい）相手と組む。" },
            {
              id: "ev-cp", l: "コントロールパイロット", t: false, ly: "L2", d: "充電ケーブルの中の信号線。充電器が方形波を出し、電圧とデューティ比で、つながったか・流してよい電流・デジタル通信を使うかを車に伝える。", s: [ISO15118_3],
              r: "ケーブルが刺さると電圧が変わり、充電器は車がつながったと分かる。",
              c: [{ id: "ev-duty", l: "デューティ比 5%", t: false, ly: "L2", v: "5%", d: "コントロールパイロットの方形波のうち、高い電圧の時間の割合が 5% のとき、「デジタル通信で条件を決める」合図になる。", s: [ISO15118_3], r: "この合図を見て、車は SLAC と ISO 15118 の通信を始める。" }],
            },
          ],
        },
        {
          id: "ev-chademo", l: "CHAdeMO", t: false, ly: "L2",
          d: "日本で広く使われている DC 急速充電の方式。CHAdeMO 協議会が規格を決め、IEEE 2030.1.1 のもとにもなった。車と充電器は CAN とアナログの信号線で通信する。",
          s: [CHADEMO, IEEE2030, EVSEC],
          r: "日本の急速充電器の多くはこちら。この例の充電器は CHAdeMO と CCS の両方の口を持つ（仮の例）。CHAdeMO の車なら、ISO 15118 の代わりに CAN で同じ役目をこなす。",
          c: [
            { id: "ev-can", l: "CAN", ly: "L2", r: "CHAdeMO では、車の中の通信と同じ CAN で、電池の電圧や目標の電流を充電器へ送る。IP は使わない。" },
            { id: "ev-bms", l: "電池の管理の部分", full: "BMS（電池の管理システム）", t: false, ly: "L7", d: "電池の電圧・温度・残りの量を見張り、充電してよい電流を決める車の中の制御装置（Battery Management System）。", s: [IEEE2030, EVSEC], r: "CHAdeMO でも CCS でも、目標の電流を決めるのは車の側のこの部分。" },
          ],
        },
      ],
    },
    {
      id: "charger", l: "急速充電器", full: "急速充電器（CHAdeMO と CCS の口を持つ例）", zone: "station", col: 1, row: 1, icon: "charging-pile", t: false,
      d: "交流の電気を直流に変えて、電気自動車の電池へ大きな電流で送る充電の設備。利用者の認証・計量・遠隔の管理のため、通信の機能を持つ。",
      s: [OCPP, IEEE2030],
      r: "このシナリオの真ん中。車とは ISO 15118（または CHAdeMO の CAN）で、クラウドとは LTE の上の OCPP で話す。ID は CS-NAGO-01（例）。",
      c: [
        {
          id: "ch-secc", l: "SECC", full: "SECC（充電器の側の通信の制御）", t: false, ly: "L7",
          d: "ISO 15118 で、充電器の側の通信を受け持つ部分（Supply Equipment Communication Controller）。車の EVCC の相手をする。",
          s: [ISO15118_2],
          r: "車からの充電のメッセージを受け、出力の制御の部分へ伝える。",
          rel: ["ev-evcc"],
          c: [
            { id: "ch-sdpres", l: "SDP の応答", t: false, ly: "L7", v: "fe80::200:5eff:fe00:53c1、TCP 64109、TLS（例）", d: "SDP の要求に対して SECC が返す答え。自分の IPv6 アドレス・TCP のポート番号・TLS を使うかが入る。", s: [ISO15118_2], r: "車にだけユニキャストで返す。車は次にこのアドレスとポートへ TCP でつなぐ。" },
            { id: "ch-secccert", l: "SECC の証明書", t: false, ly: "TLS", d: "ISO 15118 の TLS で、充電器が車に示すサーバー側の証明書。", s: [ISO15118_2], r: "車はこれで本物の充電器かを確かめてから、充電のメッセージを送る。" },
          ],
        },
        {
          id: "ch-reader", l: "カードリーダー", t: false, ly: "L2",
          d: "非接触の IC カードをかざすと、電波で電力を送ってカードの ID を読み取る読み取り機。",
          s: [FELICA],
          r: "利用者が会員カードをかざす所。読んだ ID を OCPP の Authorize に入れて CSMS に送る。",
          c: [
            {
              id: "ch-nfc", l: "NFC", ly: "L2", v: "13.56MHz",
              r: "カードを数 cm まで近づけると読める。FeliCa のほか、ISO/IEC 14443 の Type A・B のカードも読める読み取り機が多い。",
              c: [
                {
                  id: "ch-felica", l: "FeliCa", t: false, ly: "L2", d: "日本で交通系の IC カードや電子マネーに広く使われる非接触 IC カードの方式。ISO/IEC 18092 の NFC の方式の1つとして取り入れられている。", s: [FELICA],
                  r: "会員カードが FeliCa なら、まずカードの固有の番号を読み、それを会員の ID として使う（例）。",
                  c: [{ id: "ch-idm", l: "IDm", t: false, ly: "L2", v: "0123456789ABCDEF（例）", d: "FeliCa のカードごとの8バイトの固有の番号（製造 ID）。読み取りのたびにカードが返す。", s: [FELICA], r: "16進16桁で idToken に入れる（例）。番号だけで認証するので、盗み見られると写しが作られうる。" }],
                },
              ],
            },
          ],
        },
        {
          id: "ch-ocpp", l: "OCPP", full: "OCPP のクライアント", t: false, ly: "L7",
          d: "Open Charge Point Protocol。充電器と充電管理システム（CSMS）の間の通信の決まり。Open Charge Alliance が公開し、2.0.1 は IEC 63584 になっている。",
          s: [OCPP, METI, ITM],
          r: "充電器の状態・認証・充電の開始と終了・電力量をクラウドとやり取りする。日本でも補助の要件にする方針が示された。",
          rel: ["cs-ws"],
          c: [
            { id: "ch-ver", l: "OCPP 1.6J と 2.0.1", t: false, ly: "L7", d: "広く使われている OCPP の版。1.6 には SOAP 版と JSON 版（1.6J）があり、2.0.1 はセキュリティ・機器の管理・ISO 15118 への対応を足した。1.6 と 2.0.1 には互換性がない。", s: [OCPP], r: "この例は 2.0.1 でつなぐ。1.6J の充電器なら同じ役目のメッセージの名前が少し違う（StartTransaction・idTag など）。" },
            {
              id: "ch-ws", l: "WebSocket", ly: "L7", v: "wss://csms.example.jp/ocpp/CS-NAGO-01",
              r: "充電器の側から1本の接続を張りっぱなしにし、クラウドからもいつでもメッセージを送れるようにする。充電器が WebSocket のクライアント。",
              c: [
                { id: "ch-wss", l: "wss://", t: false, ly: "TLS", d: "TLS の上の WebSocket を表す URI の形。ふつうは TCP 443 番を使う。ws:// は暗号化しない。", s: [RFC(6455, "WebSocket")], r: "URL の最後の CS-NAGO-01 が充電器の ID。CSMS はこれでどの充電器かを知る。" },
                { id: "ch-upgrade", l: "Upgrade ヘッダー", t: false, ly: "L7", v: "Upgrade: websocket", d: "HTTP の接続を別のプロトコルに切り替えたいときに付けるヘッダー。サーバーが 101 Switching Protocols で答えると切り替わる。", s: [RFC(6455, "WebSocket"), RFC(9110, "HTTP の意味")], r: "最初の1往復だけ HTTP で、そのあとは同じ TCP の接続が WebSocket になる。" },
                { id: "ch-subproto", l: "サブプロトコル", t: false, ly: "L7", v: "Sec-WebSocket-Protocol: ocpp2.0.1, ocpp1.6", d: "WebSocket の上で使う決まりの名前を、Sec-WebSocket-Protocol ヘッダーで申し出て、サーバーが1つ選ぶ仕組み。", s: [RFC(6455, "WebSocket"), OCPP_DL], r: "充電器は使える版を並べて送り、CSMS が ocpp2.0.1 を選んで返す。" },
                { id: "ch-wsping", l: "Ping と Pong", t: false, ly: "L7", v: "WebSocketPingInterval（例：60秒）", d: "WebSocket の制御フレーム。Ping を受けた側は Pong を返す。接続が生きているかを確かめる。", s: [RFC(6455, "WebSocket"), OCPP_DL], r: "何も送らない時間が長いと、途中の網が接続の状態を消すことがある。Ping を定期的に流して防ぐ。", rel: ["epc-idle"] },
                { id: "ch-wsframe", l: "WebSocket のフレーム", t: false, ly: "L7", d: "WebSocket で送るデータの単位。種類（テキスト・Ping など）・長さ・マスクの鍵を持つ短いヘッダーが付く。", s: [RFC(6455, "WebSocket")], r: "OCPP の JSON はテキストのフレームで送る。クライアントからサーバーへのフレームはマスクする決まり。", c: [{ id: "hdr-ws", hdr: "ws" }] },
              ],
            },
            {
              id: "ch-rpc", l: "OCPP-J のメッセージ", t: false, ly: "L7",
              d: "OCPP の JSON 版のメッセージの形。種類の番号・メッセージの ID・操作の名前・中身を JSON の配列に並べる。要求は CALL（2）、答えは CALLRESULT（3）、誤りは CALLERROR（4）。",
              s: [OCPP_DL],
              r: "[2,\"19223201\",\"Authorize\",{…}] のように送り、答えは [3,\"19223201\",{…}] と同じ ID で返る。",
              c: [
                { id: "ch-json", l: "JSON", tc: ["ap"], ly: "L7", r: "メッセージの中身はすべて JSON。人が読めて、クラウドの側でもすぐ扱える。", c: [{ id: "hdr-ocppj", hdr: "ocppj" }] },
                { id: "ch-msgid", l: "メッセージ ID", t: false, ly: "L7", v: "\"19223201\"（例）", d: "OCPP-J で、要求と答えを結び付けるための ID。答えは要求と同じ ID を返す。", s: [OCPP_DL], r: "答えが来るまで次の要求を送らないので、ID で取り違えを防ぐ。" },
                { id: "ch-callerror", l: "CALLERROR", t: false, ly: "L7", d: "OCPP-J で、要求を処理できなかったときの答え。誤りの種類（NotImplemented・FormatViolation など）と説明を返す。", s: [OCPP_DL], r: "知らない操作や形の崩れた JSON を受けたときに返す。" },
              ],
            },
            {
              id: "ch-boot", l: "BootNotification", t: false, ly: "L7",
              d: "OCPP で、充電器が起動したときに型番・製造元・ファームウェアの版などを CSMS に知らせる要求。答えで受け入れ（Accepted・Pending・Rejected）・今の時刻・Heartbeat の間隔が返る。",
              s: [OCPP_DL],
              r: "つながって最初に送る。Accepted が返るまでは、ほかの要求を送らない。",
              c: [{ id: "ch-interval", l: "Heartbeat の間隔", t: false, ly: "L7", v: "interval: 300（秒、例）", d: "BootNotification の答えで CSMS が指定する、Heartbeat を送る間隔（秒）。", s: [OCPP_DL], r: "ほかのメッセージが流れていれば Heartbeat を省いてよい。" }],
            },
            { id: "ch-hb", l: "Heartbeat", t: false, ly: "L7", d: "OCPP で、充電器が生きていることを CSMS に知らせる要求。答えに CSMS の今の時刻（currentTime）が入る。", s: [OCPP_DL], r: "CSMS は Heartbeat が途切れた充電器を「通信なし」とみなす。答えの時刻で時計も合わせられる。", rel: ["cs-time"] },
            {
              id: "ch-status", l: "StatusNotification", t: false, ly: "L7",
              d: "OCPP で、コネクター（充電の口）の状態が変わったことを CSMS に知らせる要求。",
              s: [OCPP_DL],
              r: "空き・使用中・故障などを知らせ、CSMS はそれをアプリの空き状況に出す。",
              c: [{ id: "ch-statusval", l: "コネクターの状態", t: false, ly: "L7", v: "Available → Occupied → Available", d: "OCPP 2.0.1 のコネクターの状態の値。Available（空き）・Occupied（使用中）・Reserved（予約）・Unavailable（使えない）・Faulted（故障）。1.6 では Preparing・Charging なども分けて送る。", s: [OCPP_DL], r: "ケーブルを抜くと Available に戻り、アプリの地図の表示も「空き」になる。" }],
            },
            {
              id: "ch-auth", l: "Authorize", t: false, ly: "L7",
              d: "OCPP で、カードなどの ID で充電してよいかを CSMS に尋ねる要求。答えに Accepted・Blocked・Expired・Invalid などの結果が入る。",
              s: [OCPP_DL],
              r: "カードの ID を送り、Accepted なら充電を始める。",
              rel: ["cs-auth"],
              c: [{ id: "ch-idtoken", l: "idToken", t: false, ly: "L7", v: "{\"idToken\":\"0123456789ABCDEF\",\"type\":\"Local\"}（例）", d: "OCPP 2.0.1 で、認証に使う ID とその種類（ISO14443・ISO15693・eMAID・Central・KeyCode・Local など）。1.6 では種類のない idTag（20文字まで）。", s: [OCPP_DL], r: "カードの番号を入れる。FeliCa は ISO 14443 ではないので、種類の付け方は事業者ごとの取り決め（例では Local）。Plug & Charge なら種類は eMAID。" }],
            },
            {
              id: "ch-tx", l: "TransactionEvent", full: "TransactionEvent（1.6 では StartTransaction・StopTransaction）", t: false, ly: "L7",
              d: "OCPP 2.0.1 で、1回の充電（トランザクション）の始まり（Started）・途中（Updated）・終わり（Ended）を CSMS に知らせる要求。1.6 では StartTransaction と StopTransaction に分かれる。",
              s: [OCPP_DL],
              r: "充電の始まりと終わりの電力量と時刻を送る。料金はこの記録から計算する。",
              c: [
                { id: "ch-txid", l: "トランザクション ID", t: false, ly: "L7", v: "\"f3a1c2\"（例）", d: "1回の充電を表す ID。2.0.1 では充電器が付け、1.6 では StartTransaction の答えで CSMS が渡す。", s: [OCPP_DL], r: "途中の電力量も終わりの記録も、この ID でひとまとめにする。" },
                { id: "ch-seqno", l: "seqNo", t: false, ly: "L7", v: "0, 1, 2 …", d: "OCPP 2.0.1 の TransactionEvent に付ける通し番号。CSMS は抜けがないかを確かめられる。", s: [OCPP_DL], r: "オフラインのあいだにためた記録を後で送っても、順番と抜けが分かる。" },
              ],
            },
            {
              id: "ch-meter", l: "MeterValues", t: false, ly: "L7",
              d: "OCPP で、計量した値（電力量・電力・電流・電池の充電率など）を時刻と一緒に CSMS へ送る要求。2.0.1 では TransactionEvent の中にも入れる。",
              s: [OCPP_DL],
              r: "充電中に一定の間隔で送り、アプリの「いま何 kWh」の表示と料金の計算に使う。",
              c: [{ id: "ch-energy", l: "Energy.Active.Import.Register", t: false, ly: "L7", v: "12345 Wh → 32345 Wh（例）", d: "OCPP の計量の項目の名前。車へ送った電力量の積算の値（Wh）。", s: [OCPP_DL], r: "始まりと終わりの差が、今回充電した電力量（この例では 20kWh）になる。" }],
            },
          ],
        },
        {
          id: "ch-sec", l: "セキュリティプロファイル", t: false, ly: "TLS",
          d: "OCPP で、充電器と CSMS の間の守り方を3段階に決めたもの。1 は暗号化なしで Basic 認証、2 は TLS と Basic 認証、3 は TLS とクライアント証明書（両方が証明書で確かめ合う）。",
          s: [OCPP_DL, OCA_PICS],
          r: "この例はプロファイル3。充電器の側も証明書を出すので、パスワードを盗まれて偽の充電器がつなぐことを防げる。",
          c: [
            { id: "ch-basic", l: "Basic 認証", t: false, ly: "L7", d: "HTTP で、利用者名とパスワードを Base64 で Authorization ヘッダーに入れて送る認証。暗号化ではないので TLS と組み合わせる。", s: [RFC(7617, "Basic 認証"), OCPP_DL], r: "プロファイル1・2 では、充電器の ID とパスワードを WebSocket の接続のときに送る。" },
            {
              id: "ch-clientcert", l: "クライアント証明書", ly: "TLS", v: "CN=CS-NAGO-01（例）",
              r: "TLS の途中で CSMS が求め、充電器がこれと秘密鍵での署名を示す。CSMS は自分の認証局の署名と有効期限を確かめる。",
              rel: ["cs-ca"],
              c: [
                { id: "ch-csr", l: "CSR", full: "CSR（証明書の署名要求）", t: false, ly: "TLS", d: "Certificate Signing Request。公開鍵と名前をまとめ、認証局に証明書の発行を頼むデータ（PKCS #10）。", s: [RFC(2986, "PKCS #10（CSR）"), OCPP_DL], r: "充電器が自分で鍵の組を作り、SignCertificate で CSR を CSMS に送る。秘密鍵は充電器の外に出ない。" },
                { id: "ch-x509", l: "X.509", ly: "TLS", r: "証明書の形式。名前・公開鍵・有効期限（notAfter）・発行者の署名が入る。期限が切れる前に更新する。" },
              ],
            },
            {
              id: "ch-tls", l: "TLS", tc: ["ap"], ly: "TLS", v: "TLS 1.2 以上",
              r: "WebSocket を暗号化する。プロファイル2・3 では TLS 1.2 以上を使う。",
              c: [{ id: "ch-servercert", l: "サーバ証明書", ly: "TLS", v: "csms.example.jp", r: "充電器は CSMS の証明書の名前と署名を確かめ、偽のクラウドにつながないようにする。" }],
            },
          ],
        },
        {
          id: "ch-offline", l: "オフラインのときの扱い", t: false, ly: "L7",
          d: "OCPP で、充電器が CSMS とつながらないあいだも充電を受け付け、記録をためて、つながり直したら送る仕組み。",
          s: [OCPP_DL],
          r: "山あいや電波の弱い場所でも、決めた範囲のカードなら充電できるようにする。",
          c: [
            { id: "ch-locallist", l: "ローカル許可リスト", t: false, ly: "L7", v: "版 42、1,200 件（例）", d: "CSMS が SendLocalList で充電器に配っておく、使ってよい ID の一覧。版の番号で差分を送れる。", s: [OCPP_DL], r: "オフラインのとき、カードの ID がこの一覧にあれば、その場で許可できる（設定で決める）。", rel: ["cs-locallist"] },
            { id: "ch-authcache", l: "キャッシュ", full: "許可のキャッシュ", ly: "L7", r: "前に Accepted だった ID を充電器が覚えておく。オフラインのときの判断に使える。" },
            { id: "ch-queue", l: "後で送る", full: "メッセージの後送り", t: false, ly: "L7", d: "つながらないあいだのトランザクションの記録を充電器の中にためておき、つながり直したら順に送ること。2.0.1 では offline の印を付ける。", s: [OCPP_DL], r: "料金のもとになる記録なので捨てずにためる。順番は seqNo で分かる。" },
            { id: "ch-unknown", l: "知らない ID の扱い", full: "オフラインで知らない ID を許すか", t: false, ly: "L7", v: "AllowOfflineTxForUnknownId: false（例）", d: "OCPP の設定の1つ。オフラインのとき、リストにもキャッシュにもない ID でも充電を許すかを決める。", s: [OCPP_DL], r: "許すと利用者は困らないが、あとで無効なカードだったと分かっても料金を取れないことがある。この例では許さない。" },
          ],
        },
        {
          id: "ch-clock", l: "時刻同期", ly: "L7",
          r: "電力量の記録・証明書の有効期限・ログは、どれも正しい時刻が前提。BootNotification と Heartbeat の答えの時刻か NTP で合わせる。",
          c: [
            { id: "ch-utc", l: "UTC", ly: "L7", v: "2026-12-26T03:15:00Z（例）", r: "OCPP の時刻は UTC で書く。日本時間（JST）は 9 時間進める。" },
            { id: "ch-ntp", l: "NTP", ly: "L7", v: "UDP 123", r: "閉域網の中の NTP サーバーに合わせる構成も多い（例）。" },
          ],
        },
        {
          id: "ch-fw", l: "ファームウェア", ly: "L7",
          r: "CSMS の UpdateFirmware で更新の場所（URL）と署名を受け取り、充電器が自分で取りに行く。充電していないときに入れ替える。",
          rel: ["cs-updatefw"],
          c: [
            {
              id: "ch-sign", l: "デジタル署名", ly: "TLS",
              r: "取ってきたファームウェアの署名を、製造元の署名用の証明書で確かめる。合わなければ入れない（InvalidSignature）。",
              c: [{ id: "ch-hash", l: "ハッシュ関数", ly: "TLS", v: "SHA-256", r: "ファームウェアのハッシュ値に署名してあり、1ビットでも書き換えられれば合わなくなる。" }],
            },
            { id: "ch-fwstatus", l: "FirmwareStatusNotification", t: false, ly: "L7", d: "OCPP で、ファームウェアの更新の進み具合（Downloading・Downloaded・SignatureVerified・Installing・Installed など）を CSMS に知らせる要求。", s: [OCPP_DL], r: "CSMS は充電器ごとに、どこまで進んだか・失敗したかを見られる。" },
            { id: "ch-secureboot", l: "セキュアブート", ly: "L7", r: "起動のたびに、入っているファームウェアの署名を確かめてから動かす（例）。書き換えられた充電器が偽の電力量を送ることを防ぐ。" },
          ],
        },
        {
          id: "ch-lte", l: "LTE のモジュール", t: false, ly: "L2",
          d: "SIM を入れて携帯電話の網につなぐ通信の部品。機器に組み込んで、有線の回線がない場所でも通信できるようにする。",
          s: [TS23401],
          r: "道の駅の駐車場に光回線を引かなくても、充電器だけでクラウドにつながる。",
          c: [
            { id: "ch-sim", l: "SIMカード", ly: "L2", r: "閉域の APN を使う法人向けの契約の SIM。この SIM でしか閉域網に入れない。" },
            { id: "ch-apn", l: "APN", t: false, ly: "L3", v: "ev.example.jp（例）", d: "Access Point Name。携帯の網で、端末がどの出口（ネットワーク）につなぐかを表す名前。", s: [TS23401], r: "閉域の APN を指定すると、インターネットではなく、事業者のクラウドへの閉じた網につながる。", rel: ["epc-apn"] },
            {
              id: "ch-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.64.1.20", v6: "2001:db8:64:1::20",
              r: "閉域の APN の出口（P-GW）から割り当てられる。閉域網の中だけで通じればよいので、IPv4 は私設のアドレス。",
              c: [
                { id: "ch-ip4", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く、送信元・宛先のアドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.64.1.20、宛先 172.16.10.10（CSMS）。閉域網なので NAPT で書き換わらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "ch-ip6", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの基本ヘッダー。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:64:1::20、宛先 2001:db8:c5::10（CSMS）。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
                { id: "ch-tcp", l: "TCP", ly: "L4", v: "50100 → 443", r: "OCPP の WebSocket も、ファームウェアの取得も TCP の上で動く。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
              ],
            },
          ],
        },
        { id: "ch-connector", l: "コネクター", full: "EVSE とコネクター", t: false, ly: "L2", v: "EVSE 1：CHAdeMO と CCS（例）", d: "OCPP で、同時に1台へ給電できる単位を EVSE、ケーブルの口を コネクターと呼ぶ。1つの EVSE に形の違う口が複数あることもある。", s: [OCPP_DL], r: "StatusNotification や TransactionEvent には、どの EVSE のどの口かを入れる。" },
      ],
    },

    /* ---------------- 利用者のスマホ ---------------- */
    {
      id: "phone", l: "スマホ", full: "利用者のスマホ（充電のアプリ）", zone: "user", col: 0, row: 1, icon: "device-mobile", t: false,
      d: "利用者が持つスマートフォン。充電サービスのアプリで、近くの充電器の空き状況・充電の進み具合・料金を見る。",
      s: [OCPI],
      r: "充電器とは直接話さない。携帯のふつうの APN でインターネットに出て、クラウドの API に聞く。",
      c: [
        {
          id: "ph-app", l: "充電のアプリ", t: false, ly: "L7",
          d: "充電サービスの会員向けのスマホのアプリ。地図に充電器の空き状況を出し、充電の開始や履歴の確認ができる。",
          s: [OCPI],
          r: "空き状況も充電中の電力量も、CSMS が OCPP で受けた情報を API で取ってきて出す。",
          c: [
            { id: "ph-api", l: "Web API", tc: ["ap"], ly: "L7", v: "GET https://api.example.jp/v1/stations/CS-NAGO-01", r: "充電器の空き・使用中・故障を JSON で受け取る。" },
            { id: "ph-remote", l: "アプリからの開始", t: false, ly: "L7", d: "アプリで「充電開始」を押すと、CSMS が OCPP の RequestStartTransaction（1.6 では RemoteStartTransaction）を充電器に送って充電を始めさせる仕組み。", s: [OCPP_DL], r: "カードを忘れても、アプリの会員の ID で始められる。", rel: ["cs-reqstart"] },
            { id: "ph-receipt", l: "料金の表示", t: false, ly: "L7", v: "20.0kWh、1,000円（例）", d: "充電が終わったあと、アプリに電力量・時間・料金を出すこと。", s: [ITM], r: "電力量（kWh）に応じた料金なら、どれだけ入れたかで金額が決まる。", rel: ["bl-kwh"] },
          ],
        },
        { id: "ph-https", l: "HTTPS", ly: "TLS", r: "アプリとクラウドの API の間はインターネットを通るので、TLS で暗号化する。" },
      ],
    },

    /* ---------------- LTE の基地局 ---------------- */
    {
      id: "enb", l: "LTE の基地局", full: "LTE の基地局（eNodeB）", zone: "ran", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "携帯電話の網の無線の入口。端末との電波をやり取りし、端末のパケットをコア網へトンネルで送る。LTE では eNodeB と呼ぶ。",
      s: [TS23401],
      r: "充電器の LTE のモジュールと利用者のスマホの両方を受ける。",
      c: [
        { id: "enb-lte", l: "LTE", ly: "L2", r: "充電器は数百 kbps も出れば足りる。OCPP のメッセージは小さいので、電波が弱めでも使える。" },
        {
          id: "enb-gtp", l: "GTP-U のトンネル", t: false, ly: "L3", v: "UDP 2152、TEID 0x00006401（例）",
          d: "基地局とコア網の間で、端末の IP パケットを UDP 2152 番の GTP-U のヘッダーで包んで運ぶトンネル。",
          s: [TS29281, TS23401],
          r: "充電器のパケットの外側に、携帯の網の中だけのアドレスを付けて東京のコア網まで運ぶ。",
          c: [
            { id: "enb-tunnel", l: "トンネリング", ly: "L3", r: "中の充電器のパケットは書き換えず、外側のヘッダーだけで運ぶ。コア網で外側を外す。" },
            { id: "hdr-gtpu", hdr: "gtpu" },
          ],
        },
      ],
    },

    /* ---------------- 携帯会社のコア網（東京・仮の例） ---------------- */
    {
      id: "epc", l: "コア網", full: "携帯会社のコア網（EPC、閉域の APN の出口）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: false,
      d: "基地局の先で、端末の認証・アドレスの割り当て・外への出口を受け持つ携帯会社の網。LTE では EPC と呼ぶ。",
      s: [TS23401],
      r: "充電器のパケットは閉域の APN の出口から、インターネットを通らずに CSMS へ。スマホはふつうの APN でインターネットへ。",
      c: [
        {
          id: "epc-pgw", l: "P-GW", t: false, ly: "L3",
          d: "LTE のコア網の出口のゲートウェイ。APN ごとに端末へ IP アドレスを割り当て、外のネットワークとの間でパケットを中継する。",
          s: [TS23401],
          r: "閉域の APN の充電器には 10.64.1.20（IPv6 では 2001:db8:64:1::/64）を渡す（例）。SIM ごとに同じアドレスを固定で渡す契約も多い。",
          rel: ["ch-addr"],
          c: [
            { id: "epc-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "P-GW はルーターとして働くので、トンネルから出したパケットの TTL（ホップリミット）を1減らす。" },
            { id: "epc-prefix", l: "プレフィックス長", tc: ["ap"], ly: "L3", ip: 6, v: "/64", r: "充電器には 2001:db8:64:1::/64 を渡し、下位64ビットは充電器が決める（例では ::20）。" },
          ],
        },
        {
          id: "epc-apn", l: "閉域の APN", t: false, ly: "L3",
          d: "特定の企業のためだけの APN。そこにつないだ端末は、インターネットを通らず、専用線や IP-VPN で企業のネットワークへ直接つながる。",
          s: [TS23401],
          r: "充電器はインターネットから見えないので、外からの攻撃の入口が減る。CSMS の側も閉域からの接続だけを受ければよい。",
          c: [
            { id: "epc-vpn", l: "IP-VPN", ly: "L3", r: "コア網の出口とクラウドの間は、閉じた網（IP-VPN や専用線、例）で結ぶ。" },
            { id: "epc-dns", l: "DNS", tc: ["ap"], ly: "L7", v4: "csms.example.jp → 172.16.10.10", v6: "csms.example.jp → 2001:db8:c5::10", r: "閉域網の中の DNS サーバーが、CSMS の閉域の側のアドレスを答える（例）。" },
          ],
        },
        { id: "epc-mme", l: "MME", t: false, ly: "L3", d: "LTE のコア網で、端末の認証・位置の管理・トンネルの設定を指示する装置。", s: [TS23401], r: "充電器の SIM が閉域の APN を使える契約かを確かめ、P-GW までのトンネルを作らせる。", rel: ["ch-sim"] },
        { id: "epc-cgn", l: "CGN", t: false, d: "Carrier-Grade NAT。通信事業者の網の中に置き、多くの契約者で1つの IPv4 アドレスを共有させる NAT。", s: [RFC(6888, "CGN の要件")], ly: "L3", ip: 4, v: "10.200.3.5:40000 → 203.0.113.70:30100", r: "スマホのふつうの APN では、多くの契約者で1つのグローバルアドレスを分け合う。充電器の閉域の APN は通らない。" },
        { id: "epc-idle", l: "無通信タイマー", t: false, ly: "L4", v: "例：15分", d: "ステートフルな装置（ファイアウォール・NAT など）が、何も流れない接続の状態を一定の時間で消すまでの時間。", s: [RFC(6888, "CGN の要件")], r: "WebSocket が長く黙っていると、途中の装置の表から消され、クラウドからの要求が届かなくなる。", rel: ["ch-wsping"] },
      ],
    },

    /* ---------------- 充電管理クラウド（東京） ---------------- */
    {
      id: "csms", l: "CSMS", full: "充電管理クラウド（CSMS）", zone: "cloud", col: 0, row: 1, icon: "cloud", t: false,
      d: "Charging Station Management System。たくさんの充電器と OCPP でつながり、状態の監視・認証・充電の記録・遠隔の操作・ファームウェアの更新をまとめて行うシステム。",
      s: [OCPP, METI],
      r: "このシナリオのもう1つの主役。全国の充電器からの WebSocket を受け、カードの問い合わせに答え、充電の記録を料金のサーバーへ渡す。",
      c: [
        {
          id: "cs-ws", l: "WebSocket のサーバー", t: false, ly: "L7",
          d: "充電器から張られた WebSocket の接続を受け続けるサーバー。充電器の数だけ接続を保つ。",
          s: [RFC(6455, "WebSocket"), OCPP_DL],
          r: "URL の最後の ID で充電器を見分け、その接続を通してだけ、その充電器に要求を送る。",
          c: [
            { id: "cs-lb", l: "ロードバランサ", ly: "L4", v4: "172.16.10.10", v6: "2001:db8:c5::10", r: "TCP のまま後ろのサーバーに振り分ける（例）。WebSocket は長く続くので、1つの接続は同じサーバーに付けたままにする。" },
            { id: "cs-port", l: "ウェルノウンポート", ly: "L4", v: "443（wss）", r: "wss:// は HTTPS と同じ 443 番で受ける。" },
            { id: "cs-cpid", l: "充電器の ID", t: false, ly: "L7", v: "CS-NAGO-01（例）", d: "OCPP で充電器を見分ける名前。接続の URL の最後に付け、クライアント証明書の名前とも合わせる。", s: [OCPP_DL], r: "証明書の名前と URL の ID が違えば、なりすましとして接続を断る。" },
          ],
        },
        { id: "cs-time", l: "時刻の配布", t: false, ly: "L7", v: "currentTime: 2026-12-26T03:15:00Z（例）", d: "OCPP の BootNotification と Heartbeat の答えに、CSMS の今の時刻を入れて返すこと。充電器はこれで時計を合わせられる。", s: [OCPP_DL], r: "NTP を使えない充電器でも、時計が大きくずれないようにする。", rel: ["ch-clock"] },
        {
          id: "cs-auth", l: "認証の判断", t: false, ly: "L7",
          d: "Authorize で届いた ID を会員のデータベースやローミングの相手に照らし、充電してよいかを決める CSMS の働き。",
          s: [OCPP_DL, OCPI],
          r: "自社の会員なら会員のデータベースで、他社の会員ならローミングで持ち主の事業者に聞いて決める。",
          c: [{ id: "cs-idinfo", l: "idTokenInfo", t: false, ly: "L7", v: "status: Accepted", d: "Authorize などの答えに入れる認証の結果。Accepted・Blocked・Expired・Invalid・ConcurrentTx（別の場所で充電中）など。", s: [OCPP_DL], r: "Accepted 以外なら、充電器は画面に理由を出して充電を始めない。" }],
        },
        {
          id: "cs-txrec", l: "充電の記録", t: false, ly: "L7",
          d: "TransactionEvent や MeterValues で届いた、1回の充電の始まりと終わりの時刻・電力量をまとめたもの。",
          s: [OCPP_DL],
          r: "終わりの記録がそろったら、料金のサーバーへ渡す。",
          rel: ["bl-cdr"],
          c: [{ id: "cs-txconsist", l: "トランザクション", tc: ["ap"], ly: "L7", r: "料金の記録を書くときは、充電の記録と請求をデータベースの1つのトランザクションにまとめ、片方だけ残らないようにする。" }],
        },
        {
          id: "cs-remote", l: "遠隔の操作", t: false, ly: "L7",
          d: "CSMS の側から充電器へ要求を送ること。WebSocket がつながっているので、充電器へいつでも送れる。",
          s: [OCPP_DL],
          r: "アプリからの開始・ローカル許可リストの配布・ファームウェアの更新を送る。",
          c: [
            { id: "cs-reqstart", l: "RequestStartTransaction", t: false, ly: "L7", d: "OCPP 2.0.1 で、CSMS が充電器に充電を始めるよう頼む要求（1.6 では RemoteStartTransaction）。", s: [OCPP_DL], r: "アプリで「充電開始」が押されたときに送る。", rel: ["ph-remote"] },
            { id: "cs-locallist", l: "SendLocalList", t: false, ly: "L7", d: "OCPP で、CSMS が充電器のローカル許可リストを丸ごと、または差分で送る要求。", s: [OCPP_DL], r: "夜のあいだに、新しい会員や止めたカードの差分を配る。", rel: ["ch-locallist"] },
            { id: "cs-updatefw", l: "UpdateFirmware", t: false, ly: "L7", d: "OCPP で、CSMS が充電器にファームウェアの取得先（URL）と取得の時刻を伝える要求。2.0.1 とセキュリティの拡張では、署名と署名用の証明書も入れる。", s: [OCPP_DL], r: "全国の充電器に、混まない時刻をずらして取りに行かせる。", rel: ["ch-fw"] },
          ],
        },
        {
          id: "cs-ca", l: "認証局", ly: "TLS",
          r: "充電器のクライアント証明書に署名する認証局。充電器の CSR を受けて証明書を発行し、CertificateSigned で充電器に返す（例）。",
          c: [{ id: "cs-signed", l: "CertificateSigned", t: false, ly: "TLS", d: "OCPP で、CSMS が署名済みの証明書を充電器に送る要求。充電器は次の接続からこの証明書を使う。", s: [OCPP_DL], r: "有効期限が近づくと充電器が新しい CSR を送り、入れ替える。" }],
        },
        { id: "cs-monitor", l: "通信の見張り", t: false, ly: "L7", v: "Heartbeat が 2 回分来なければ「通信なし」（例）", d: "充電器ごとに最後にメッセージが届いた時刻を記録し、途絶えたものを知らせる CSMS の働き。", s: [OCPP_DL], r: "道の駅の充電器が黙ったら、保守の担当に知らせ、アプリの表示も「使えません」に変える。", rel: ["ch-hb"] },
        { id: "cs-avail", l: "空き状況の API", t: false, ly: "L7", v4: "api.example.jp → 192.0.2.50", v6: "api.example.jp → 2001:db8:a9::50", d: "充電器ごとの状態（空き・使用中・故障）を、アプリやローミングの相手に返すインターネット向けの API。", s: [OCPI], r: "StatusNotification で受けた状態をそのまま見せる。閉域の側とは別の入口。" },
      ],
    },

    /* ---------------- 会員と料金（東京） ---------------- */
    {
      id: "billing", l: "会員と料金", full: "会員と料金のサーバー", zone: "backend", col: 0, row: 1, icon: "database", t: false,
      d: "充電サービスの会員の情報・カードの ID・料金表・充電の記録と請求を持つサーバー。",
      s: [ITM],
      r: "CSMS からの問い合わせに会員かどうかを答え、充電が終わると料金を計算して記録する。",
      c: [
        { id: "bl-member", l: "会員のデータベース", t: false, ly: "L7", d: "会員ごとのカードの ID・契約の種類・有効かどうかを記録した表。", s: [ITM], r: "カードの ID で引き、止められたカード（Blocked）や期限切れ（Expired）を見分ける。" },
        {
          id: "bl-tariff", l: "料金表", t: false, ly: "L7", d: "充電の料金の決め方。電力量・時間・出力の区分ごとの単価を持つ。", s: [ITM],
          r: "会員の種類ごと、自社か他社かで単価を変える（例）。",
          c: [{ id: "bl-kwh", l: "従量課金", ly: "L7", v: "50円/kWh（例）", r: "日本でも、時間ではなく充電した電力量（kWh）に応じた料金へ移す方針が示されている。正確な計量が前提になる。" }],
        },
        { id: "bl-cdr", l: "CDR", full: "CDR（充電の明細）", t: false, ly: "L7", d: "Charge Detail Record。1回の充電の場所・時刻・電力量・料金をまとめた明細。ローミングでは相手の事業者に送って精算に使う。", s: [OCPI], r: "他社の会員の充電なら、この明細を OCPI で持ち主の事業者に送る。", rel: ["hub-cdrs"] },
        { id: "bl-charge", l: "課金", ly: "L7", r: "CDR の料金を会員に請求する。他社の会員なら、持ち主の事業者がその会員に請求し、事業者どうしで精算する。" },
      ],
    },

    /* ---------------- ローミング（東京） ---------------- */
    {
      id: "hub", l: "ローミングの仕組み", full: "事業者間のローミング（OCPI のハブ）", zone: "roam", col: 0, row: 1, icon: "arrows-exchange", t: false,
      d: "充電器を運営する事業者と、会員を持つ事業者（会員サービス）をつなぎ、他社の会員カードでも充電できるようにする仕組み。1対1でつなぐ方法と、ハブを通す方法がある。",
      s: [OCPI],
      r: "名護の充電器の事業者と、カードを発行した別の事業者の間で、カードの照会と明細をやり取りする。",
      c: [
        {
          id: "hub-ocpi", l: "OCPI", t: false, ly: "L7",
          d: "Open Charge Point Interface。充電器を運営する事業者と会員サービスの事業者の間で、充電器の場所と状態・料金・カードの照会・遠隔の開始・明細をやり取りする決まり。EVRoaming Foundation が管理する。",
          s: [OCPI],
          r: "OCPP が充電器とクラウドの間なら、OCPI はクラウドとクラウド（事業者と事業者）の間。",
          c: [
            { id: "hub-tokens", l: "カードの照会", full: "Tokens（リアルタイムの照会）", t: false, ly: "L7", d: "OCPI で、充電器の事業者が会員サービスの事業者にカードの ID を送り、使ってよいか（ALLOWED・BLOCKED など）をその場で尋ねるやり取り。", s: [OCPI], r: "Authorize を受けた CSMS が、知らないカードの ID をカードの持ち主の事業者に問い合わせる。" },
            { id: "hub-cdrs", l: "明細の送付", full: "CDRs", t: false, ly: "L7", d: "OCPI で、充電器の事業者が充電の明細（CDR）を会員サービスの事業者へ送るやり取り。", s: [OCPI], r: "充電が終わったら明細を送り、あとで事業者どうしで精算する。" },
            { id: "hub-locations", l: "充電器の情報", full: "Locations", t: false, ly: "L7", d: "OCPI で、充電器の場所・口の種類・今の状態を相手の事業者に知らせるやり取り。", s: [OCPI], r: "他社のアプリの地図にも、名護の充電器の空き状況が出る。" },
          ],
        },
        { id: "hub-rest", l: "REST", ly: "L7", v: "POST …/tokens/{カードの ID}/authorize（例）", r: "OCPI は HTTPS の上の REST の API で、中身は JSON。" },
        { id: "hub-token", l: "トークン", ly: "L7", v: "Authorization: Token …（例）", r: "事業者どうしは、最初の登録で交換した合言葉を毎回の要求のヘッダーに付けて相手を確かめる。" },
      ],
    },
    {
      id: "emsp", l: "他社の会員サービス", full: "他社の会員サービス（カードの発行元）", zone: "roam", col: 1, row: 1, icon: "id-badge-2", t: false,
      d: "利用者と契約して会員カードを発行し、いろいろな事業者の充電器で使えるようにする事業者（eMSP）。",
      s: [OCPI],
      r: "このシナリオの利用者のカードは、この事業者が発行したもの（例）。",
      c: [
        { id: "em-cert", l: "契約の証明書の発行", t: false, ly: "TLS", d: "Plug & Charge のために、会員サービスの事業者が契約ごとに証明書を作り、車に入れられるようにすること。", s: [ISO15118_2], r: "Plug & Charge に対応した車の会員なら、カードの代わりにこの証明書で認証できる。", rel: ["ev-contract"] },
        { id: "em-check", l: "カードの確認", t: false, ly: "L7", d: "照会されたカードの ID が自社の有効な会員のものかを確かめ、結果を返すこと。", s: [OCPI], r: "有効なら ALLOWED を返す。止めたカードなら BLOCKED。" },
      ],
    },
  ],
  links: [
    ["ev", "charger"], ["charger", "enb"], ["phone", "enb"], ["enb", "epc"], ["epc", "csms"],
    ["csms", "billing"], ["csms", "hub"], ["hub", "emsp"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    // 0
    { t: "充電器の電源が入る。LTE のモジュールが基地局につながり、SIM で認証を受けて、閉域の APN（ev.example.jp）を指定する。", path: ["charger", "enb", "epc"], on: ["ch-lte", "ch-sim", "ch-apn", "enb-lte", "epc-mme", "epc-apn"] },
    // 1
    { ip: 4, t: "閉域の APN の出口（P-GW）が、充電器に私設の IPv4 アドレス 10.64.1.20 を割り当てる。インターネットには出ないので NAPT はない。", path: ["epc", "enb", "charger"], on: ["epc-pgw", "ch-addr", "epc-apn"] },
    // 2
    { ip: 6, t: "P-GW が IPv6 のプレフィックス 2001:db8:64:1::/64 を知らせ、充電器は 2001:db8:64:1::20 を使う。", path: ["epc", "enb", "charger"], on: ["epc-pgw", "epc-prefix", "ch-addr"] },
    // 3
    { t: "閉域網の中の DNS で csms.example.jp を引き、CSMS の閉域の側のアドレスを得る。", path: ["charger", "enb", "epc", "enb", "charger"], on: ["epc-dns", "epc-vpn"] },
    // 4
    { ip: 4, t: "CSMS の 443 番へ TCP の SYN を送る。基地局が GTP-U で包んで東京のコア網へ運び、P-GW が外側を外して閉域網から CSMS へ渡す。", path: ["charger", "enb", "epc", "csms"], pk: [
      { seg: ["charger", "enb"], sip: "10.64.1.20", dip: "172.16.10.10", ttl: "64", sport: "50100", dport: "443", "区間": "LTE の電波", note: "電波の区間には MAC アドレスがなく、IP パケットがそのまま LTE の無線の層で運ばれる。" },
      { seg: ["enb", "epc"], sip: "10.64.1.20", dip: "172.16.10.10", ttl: "64", sport: "50100", dport: "443", "外側の送信元IP": "198.51.100.11", "外側の宛先IP": "198.51.100.21", "外側のUDP": "2152", "TEID": "0x00006401", note: "基地局が GTP-U で包む。中の充電器のパケットはそのまま。" },
      { seg: ["epc", "csms"], dmac: "00:00:5E:00:53:C5", smac: "00:00:5E:00:53:21", sip: "10.64.1.20", dip: "172.16.10.10", ttl: "61", sport: "50100", dport: "443", note: "P-GW が外側を外して TTL を1減らし、閉域網のルーターを越えるたびにさらに減る。送信元は私設のまま（NAPT なし）。" },
    ], on: ["ch-tcp", "ch-ip4", "enb-gtp", "enb-tunnel", "epc-pgw", "epc-ttl", "epc-vpn", "cs-port"] },
    // 5
    { ip: 6, t: "CSMS の 443 番へ TCP の SYN を送る。IPv6 でも同じく GTP-U で運ばれ、送信元は 2001:db8:64:1::20 のまま届く。", path: ["charger", "enb", "epc", "csms"], pk: [
      { seg: ["charger", "enb"], sip: "2001:db8:64:1::20", dip: "2001:db8:c5::10", ttl: "64", sport: "50100", dport: "443", "区間": "LTE の電波" },
      { seg: ["enb", "epc"], sip: "2001:db8:64:1::20", dip: "2001:db8:c5::10", ttl: "64", sport: "50100", dport: "443", "外側の送信元IP": "198.51.100.11", "外側の宛先IP": "198.51.100.21", "外側のUDP": "2152", "TEID": "0x00006401", note: "外側（携帯の網の中）は IPv4 のまま、中に IPv6 のパケットを包んで運べる。" },
      { seg: ["epc", "csms"], dmac: "00:00:5E:00:53:C5", smac: "00:00:5E:00:53:21", sip: "2001:db8:64:1::20", dip: "2001:db8:c5::10", ttl: "61", sport: "50100", dport: "443", note: "外側を外したあとは、ホップリミットが減るだけ。" },
    ], on: ["ch-tcp", "ch-ip6", "enb-gtp", "enb-tunnel", "epc-pgw", "epc-ttl", "cs-port"] },
    // 6
    { t: "TLS を結ぶ。充電器は CSMS のサーバー証明書を確かめ、CSMS はクライアント証明書を求める。充電器は自分の証明書を出し、両方が確かめ合う（セキュリティプロファイル3）。", path: ["charger", "enb", "epc", "csms", "epc", "enb", "charger"], on: ["ch-sec", "ch-tls", "ch-servercert", "ch-clientcert", "ch-x509", "cs-ca", "cs-cpid"] },
    // 7
    { t: "TLS の中で WebSocket に切り替える。GET /ocpp/CS-NAGO-01 に Upgrade: websocket と Sec-WebSocket-Protocol: ocpp2.0.1, ocpp1.6 を付けて送り、CSMS が 101 と ocpp2.0.1 を返す。", path: ["charger", "enb", "epc", "csms", "epc", "enb", "charger"], pk: [
      { seg: ["charger", "csms"], sip: ["10.64.1.20", "2001:db8:64:1::20"], dip: ["172.16.10.10", "2001:db8:c5::10"], sport: "50100", dport: "443", "HTTP": "GET /ocpp/CS-NAGO-01 HTTP/1.1", "Upgrade": "websocket", "Sec-WebSocket-Protocol": "ocpp2.0.1, ocpp1.6", note: "中身は TLS で暗号化されていて、途中の網からは見えない。" },
      { seg: ["csms", "charger"], sip: ["172.16.10.10", "2001:db8:c5::10"], dip: ["10.64.1.20", "2001:db8:64:1::20"], sport: "443", dport: "50100", "HTTP": "HTTP/1.1 101 Switching Protocols", "Upgrade": "websocket", "Sec-WebSocket-Protocol": "ocpp2.0.1", note: "CSMS が版を1つ選んで返す。ここから同じ TCP の接続が WebSocket になる。" },
    ], on: ["ch-ws", "ch-wss", "ch-upgrade", "ch-subproto", "ch-ver", "cs-ws", "cs-lb", "cs-cpid"] },
    // 8
    { t: "BootNotification を CALL で送る（型番・製造元・ファームウェアの版・起動の理由）。CSMS は Accepted と今の時刻、Heartbeat の間隔 300 秒を返し、充電器は時計を合わせる。", path: ["charger", "enb", "epc", "csms", "epc", "enb", "charger"], on: ["ch-boot", "ch-rpc", "ch-json", "ch-msgid", "ch-wsframe", "ch-interval", "cs-time", "ch-clock", "ch-utc"] },
    // 9
    { t: "コネクターごとに StatusNotification で Available を送る。CSMS は空き状況の API にも「空き」と出す。", path: ["charger", "enb", "epc", "csms"], on: ["ch-status", "ch-statusval", "ch-connector", "cs-avail"] },
    // 10
    { t: "そのあとは何も起きなくても 300 秒ごとに Heartbeat を送り、答えの時刻で時計のずれを直す。WebSocket の Ping も流して、途中の網に接続を忘れられないようにする。", path: ["charger", "enb", "epc", "csms", "epc", "enb", "charger"], on: ["ch-hb", "ch-wsping", "cs-time", "cs-monitor", "epc-idle"] },
    // 11
    { t: "利用者がスマホのアプリで、名護の道の駅の充電器が空いているのを確かめる。アプリはふつうの APN でインターネットに出て、CSMS の API に聞く。", path: ["phone", "enb", "epc", "csms", "epc", "enb", "phone"], on: ["ph-app", "ph-api", "ph-https", "epc-cgn", "cs-avail"] },
    // 12
    { t: "車を止めて CCS のケーブルを差す。充電器はコントロールパイロットに 5% のデューティ比を出し、車は SLAC で自分のつながる充電器を選んで、HomePlug Green PHY の論理ネットワークに入る。", path: ["ev", "charger"], on: ["ev-plc", "ev-cp", "ev-duty", "ev-slac", "ev-greenphy"] },
    // 13
    { t: "車はリンクローカルアドレスを作り、ff02::1 宛ての SDP で SECC を探す。SECC が自分のアドレスとポートを答える。この区間は IPv4 の版でも IPv6 だけを使う。", path: ["ev", "charger", "ev"], pk: [
      { seg: ["ev", "charger"], dmac: "33:33:00:00:00:01", smac: "00:00:5E:00:53:E1", sip: "fe80::200:5eff:fe00:53e1", dip: "ff02::1", sport: "49200", dport: "15118", "V2GTP の種類": "0x9000（SDP の要求）", note: "IPv6 のマルチキャストは宛先 MAC 33:33 で始まる。電力線の上の Ethernet のフレーム。" },
      { seg: ["charger", "ev"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:C1", sip: "fe80::200:5eff:fe00:53c1", dip: "fe80::200:5eff:fe00:53e1", sport: "15118", dport: "49200", "V2GTP の種類": "0x9001（SDP の応答）", "答えの中身": "SECC fe80::…53c1、TCP 64109、TLS", note: "答えは車にだけユニキャストで返す。" },
    ], on: ["ev-ipv6", "ev-lla", "ev-mcast", "ev-sdp", "ev-sdpport", "ev-v2gtp", "ch-sdpres"] },
    // 14
    { t: "車が SECC に TCP と TLS でつなぎ、SessionSetup・ServiceDiscovery と進む。契約の証明書がない車なので、支払い方法に EIM（外部の手段）を選ぶ。Plug & Charge の車なら、ここで契約の証明書を使うのでカードは要らない。", path: ["ev", "charger", "ev"], on: ["ev-tcp", "ev-tls", "ch-secccert", "ev-15118", "ev-exi", "ev-eim", "ev-pnc", "em-cert"] },
    // 15
    { t: "利用者が会員カードを充電器にかざす。NFC で FeliCa のカードの固有の番号を読む。許可のキャッシュにはないので、クラウドに尋ねる。", path: ["charger"], on: ["ch-reader", "ch-nfc", "ch-felica", "ch-idm", "ch-authcache"] },
    // 16
    { t: "Authorize を CALL で送る。カードの番号を idToken に入れ、LTE と閉域網を通って CSMS に届く。", path: ["charger", "enb", "epc", "csms"], pk: [
      { seg: ["charger", "enb"], sip: ["10.64.1.20", "2001:db8:64:1::20"], dip: ["172.16.10.10", "2001:db8:c5::10"], sport: "50100", dport: "443", "区間": "LTE の電波", "OCPP": "[2,\"19223201\",\"Authorize\",{\"idToken\":{…}}]" },
      { seg: ["enb", "epc"], sip: ["10.64.1.20", "2001:db8:64:1::20"], dip: ["172.16.10.10", "2001:db8:c5::10"], sport: "50100", dport: "443", "外側の送信元IP": "198.51.100.11", "外側の宛先IP": "198.51.100.21", "TEID": "0x00006401", "OCPP": "（TLS の中で見えない）", note: "途中の網に見えるのは外側の GTP-U と、暗号化された TLS のレコードだけ。" },
      { seg: ["epc", "csms"], dmac: "00:00:5E:00:53:C5", smac: "00:00:5E:00:53:21", sip: ["10.64.1.20", "2001:db8:64:1::20"], dip: ["172.16.10.10", "2001:db8:c5::10"], ttl: "61", sport: "50100", dport: "443", "OCPP": "[2,\"19223201\",\"Authorize\",{\"idToken\":{…}}]", note: "CSMS が TLS を解いて初めて、OCPP の中身が読める。" },
    ], on: ["ch-auth", "ch-idtoken", "ch-rpc", "ch-msgid", "enb-gtp", "cs-ws", "cs-auth"] },
    // 17
    { t: "CSMS は会員のデータベースを引くが、自社の会員ではない。カードの発行元を判別し、OCPI のハブを通して他社の会員サービスにリアルタイムで照会する。", path: ["csms", "billing", "csms", "hub", "emsp"], pk: [
      { seg: ["csms", "hub"], sip: ["192.0.2.51", "2001:db8:a9::51"], dip: ["198.51.100.80", "2001:db8:80c::80"], sport: "41000", dport: "443", "HTTP": "POST …/tokens/0123456789ABCDEF/authorize", "Authorization": "Token …", note: "ここからはインターネットの側。CSMS の外向きのアドレスから、HTTPS の REST で問い合わせる。" },
      { seg: ["hub", "emsp"], sip: ["198.51.100.80", "2001:db8:80c::80"], dip: ["203.0.113.90", "2001:db8:e5::90"], sport: "52000", dport: "443", "HTTP": "POST …/tokens/0123456789ABCDEF/authorize", "Authorization": "Token …（ハブと相手の間の別の合言葉）", note: "ハブが受けた要求を、自分の接続で相手に送り直す。IP・ポート・合言葉がすべて変わる。" },
    ], on: ["cs-auth", "bl-member", "hub-ocpi", "hub-tokens", "hub-rest", "hub-token", "em-check"] },
    // 18
    { t: "会員サービスが ALLOWED を返し、ハブを通って CSMS に戻る。CSMS は Authorize の答えに idTokenInfo の Accepted を入れて充電器に返す。", path: ["emsp", "hub", "csms", "epc", "enb", "charger"], on: ["em-check", "hub-tokens", "cs-idinfo", "ch-auth"] },
    // 19
    { t: "充電器は車の Authorization に「完了」と答える。車と充電器は充電条件を伝え合い、ケーブルの絶縁を確かめ（CableCheck）、電圧をそろえて（PreCharge）、PowerDelivery で電流を流し始める。", path: ["charger", "ev"], on: ["ev-eim", "ev-param", "ev-bms", "ch-secc", "ev-dcseq", "ev-cablecheck", "ev-precharge", "ev-powerdelivery"] },
    // 20
    { t: "TransactionEvent（Started）を送る。トランザクション ID・開始の電力量・時刻を入れる。StatusNotification でコネクターは Occupied になる。", path: ["charger", "enb", "epc", "csms"], on: ["ch-tx", "ch-txid", "ch-seqno", "ch-energy", "ch-statusval", "cs-txrec"] },
    // 21
    { t: "充電中、車は CurrentDemand で目標の電流を伝え続け、充電器は出力を合わせる。充電器は一定の間隔で電力量を TransactionEvent（Updated）の MeterValues に入れて送り、アプリにも進み具合が出る。", path: ["ev", "charger", "enb", "epc", "csms", "epc", "enb", "phone"], on: ["ev-current", "ev-soc", "ch-meter", "ch-energy", "ch-seqno", "ph-app"] },
    // 22
    { t: "80% で車が電流を絞り、利用者が停止を押す。PowerDelivery で電流を止め、SessionStop で車との通信を終える。日本の多くの車のように CHAdeMO なら、ここまでのやり取りを CAN で行う。", path: ["charger", "ev"], on: ["ev-current", "ev-soc", "ev-powerdelivery", "ev-chademo", "ev-can"] },
    // 23
    { t: "TransactionEvent（Ended）で終わりの電力量と時刻を送る。ケーブルを抜くと StatusNotification で Available に戻る。", path: ["charger", "enb", "epc", "csms"], on: ["ch-tx", "ch-energy", "ch-status", "ch-statusval", "cs-txrec"] },
    // 24
    { t: "CSMS は充電の記録を料金のサーバーへ渡す。始まりと終わりの差 20kWh に単価を掛けて料金を出し、CDR を作る。他社の会員なので CDR を OCPI でカードの発行元へ送る。", path: ["csms", "billing", "csms", "hub", "emsp"], on: ["cs-txrec", "cs-txconsist", "bl-tariff", "bl-kwh", "bl-cdr", "bl-charge", "hub-cdrs"] },
    // 25
    { t: "利用者のアプリに、電力量・時間・料金が出る。空き状況は他社のアプリにも OCPI の Locations で伝わる。", path: ["csms", "epc", "enb", "phone"], on: ["ph-receipt", "cs-avail", "hub-locations"] },
    // 26
    { t: "夜、CSMS が UpdateFirmware で新しいファームウェアの URL と署名を送る。充電器は充電していないのを確かめて取りに行き、署名を確かめてから入れ替え、FirmwareStatusNotification で進み具合を知らせる。", path: ["csms", "epc", "enb", "charger", "enb", "epc", "csms"], on: ["cs-remote", "cs-updatefw", "ch-fw", "ch-sign", "ch-hash", "ch-fwstatus", "ch-secureboot"] },
    // 27
    { t: "あわせて SendLocalList でローカル許可リストの差分を配る。証明書の期限が近い充電器には CSR を送らせ、CertificateSigned で新しい証明書を入れる。", path: ["csms", "epc", "enb", "charger"], on: ["cs-locallist", "ch-locallist", "ch-csr", "cs-ca", "cs-signed"] },
  ],
  faults: [
    {
      id: "lte-offline", l: "LTE の電波が途切れて充電器がオフラインになる",
      after: 16,
      at: "enb",
      steps: [
        { t: "基地局の障害で LTE の電波が途切れ、WebSocket が切れる。Authorize を送れず、充電器はつながり直しを間隔をあけて繰り返す。", path: ["charger", "enb"], on: ["ch-lte", "enb-lte", "ch-ws", "ch-offline"] },
        { t: "充電器はオフラインのときの設定に従い、ローカル許可リストを引く。カードの番号が載っていたので、その場で許可して充電を始める。TransactionEvent は offline の印を付けて中にためる。", path: ["charger", "ev"], on: ["ch-offline", "ch-locallist", "ch-authcache", "ch-unknown", "ch-queue", "ch-seqno"] },
        { t: "利用者には充電が始まって見えるが、アプリには「充電器と通信できません」と出て進み具合が更新されない。リストにない他社のカードは画面に「認証できません」と出て使えない。", path: ["charger"], on: ["ph-app", "ch-offline", "ch-unknown", "cs-monitor"] },
      ],
      check: "CSMS で充電器の最後の Heartbeat の時刻と接続の状態を見る。充電器の保守画面で LTE の電波の強さ（RSSI）と APN への接続を確かめ、戻ったあと offline の印の付いた TransactionEvent が seqNo の抜けなく届いたかを見る。",
    },
    {
      id: "cert-expired", l: "充電器のクライアント証明書の期限切れ",
      after: 6,
      at: "charger",
      steps: [
        { t: "TCP の接続まではできる。TLS で CSMS がクライアント証明書を求め、充電器は手元の証明書を出すが、その有効期限（notAfter）は昨日で切れていた。更新の CSR を送る前に期限が来ていた。", path: ["charger", "enb", "epc", "csms"], on: ["ch-tls", "ch-clientcert", "ch-x509", "ch-csr", "cs-ca"] },
        { t: "CSMS は検証に失敗し、TLS のアラート（certificate_expired）を返して接続を切る。WebSocket の Upgrade まで進まないので、BootNotification も届かない。充電器は間隔をあけて同じ失敗を繰り返す。", path: ["csms", "epc", "enb", "charger"], on: ["ch-sec", "cs-ws", "ch-boot"] },
        { t: "CSMS には充電器が「通信なし」と出て、アプリの地図にも「使えません」と出る。充電器の画面は「メンテナンス中」になり、利用者はカードをかざしても充電できない。", path: ["csms", "epc", "enb", "phone"], on: ["cs-monitor", "cs-avail", "ph-app"] },
      ],
      check: "CSMS の TLS のログで certificate_expired を探し、openssl x509 -noout -dates で充電器の証明書の notAfter を見る。充電器の時計が大きくずれていないかも確かめ、期限の前に SignCertificate で更新されるよう監視する。",
    },
    {
      id: "idle-timeout", l: "黙っている WebSocket が網の途中で切られ、アプリからの開始が届かない",
      after: 12,
      at: "epc",
      steps: [
        { t: "この充電器は Heartbeat の間隔を 3600 秒にし、WebSocket の Ping も止めていた。閉域網の出口のステートフルな装置は、15 分何も流れない接続の状態を消していた。充電器はそれに気づかない。", path: ["charger", "enb", "epc"], on: ["ch-interval", "ch-wsping", "epc-idle", "ch-hb"] },
        { t: "利用者がアプリで「充電開始」を押す。CSMS は RequestStartTransaction を充電器への接続に送るが、途中の装置に状態がないので捨てられる。", path: ["phone", "enb", "epc", "csms", "epc"], on: ["ph-remote", "cs-remote", "cs-reqstart", "epc-idle"] },
        { t: "CSMS は答えを待ってタイムアウトし、アプリに「充電器と通信できません。時間をおいてお試しください」と出る。カードをかざせば、充電器の側から新しく接続し直すので充電できる。", path: ["csms", "epc", "enb", "phone"], on: ["cs-ws", "ph-app", "ch-reader"] },
      ],
      check: "CSMS のログで CALL の答えが来ずにタイムアウトしているか、その充電器から最後に何か届いた時刻を見る。WebSocketPingInterval と Heartbeat の間隔を、網の無通信タイマーより短くする。",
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
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。P-GW で 63 になる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "充電器の 10.64.1.20（閉域の APN の私設アドレス）。"], ["宛先IPアドレス", 32, "CSMS の 172.16.10.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "充電器の 2001:db8:64:1::20。車と充電器の間なら fe80:: のリンクローカルアドレス。"], ["宛先IPアドレス", 128, "CSMS の 2001:db8:c5::10。SDP の要求なら ff02::1。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "充電器の側は OS が選んだ番号（例 50100）。"], ["宛先ポート", 16, "443（wss）。車と充電器の間は SDP で知った番号（例 64109）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    gtpu: {
      title: "GTP-U ヘッダー（LTE の S1-U）", src: [TS29281, TS23401],
      fields: [
        ["バージョン", 3, "1（GTPv1）。"], ["PT", 1, "1 なら GTP（0 は課金用の GTP'）。"], ["予約", 1, "0。"],
        ["E", 1, "拡張ヘッダーがあれば 1。"], ["S", 1, "シーケンス番号の欄を使うなら 1。"], ["PN", 1, "N-PDU 番号の欄を使うなら 1。"],
        ["メッセージタイプ", 8, "ユーザーのデータを運ぶ G-PDU は 255。"], ["長さ", 16, "最初の8バイトより後ろの長さ（バイト）。"],
        ["TEID", 32, "受け側のトンネルの番号。ここでは 0x00006401（例）。"],
        ["中身（T-PDU）", 0, "充電器の IP パケットそのもの（IPv4 でも IPv6 でも）。"],
      ],
    },
    ws: {
      title: "WebSocket のフレーム", src: [RFC(6455, "WebSocket")],
      fields: [
        ["FIN", 1, "メッセージの最後のフレームなら 1。OCPP のメッセージはふつう1フレーム。"], ["RSV1〜3", 3, "拡張のための印。使わなければ 0。"],
        ["オペコード", 4, "種類。0x1 テキスト（OCPP の JSON）、0x8 切断、0x9 Ping、0xA Pong。"], ["MASK", 1, "中身をマスクしているなら 1。クライアント（充電器）から送るフレームは必ず 1。"],
        ["ペイロード長", 7, "中身の長さ。126 なら次の 16 ビット、127 なら次の 64 ビットが本当の長さ。"],
        ["拡張ペイロード長", 0, "長い中身のときだけ付く（16 ビットか 64 ビット）。"],
        ["マスクの鍵", 32, "MASK が 1 のときだけ付く。中身をこの4バイトで XOR する。"],
        ["ペイロード", 0, "OCPP-J の JSON の配列（例 [2,\"19223201\",\"Authorize\",{…}]）。"],
      ],
    },
    ocppj: {
      title: "OCPP-J のメッセージ（CALL）", src: [OCPP_DL, RFC(8259, "JSON")],
      fields: [
        ["MessageTypeId", 0, "2 は CALL（要求）、3 は CALLRESULT（答え）、4 は CALLERROR（誤り）。JSON の配列の1つ目。"],
        ["MessageId", 0, "要求と答えを結び付ける文字列（最大 36 文字）。例 \"19223201\"。"],
        ["Action", 0, "操作の名前。BootNotification・Heartbeat・Authorize・TransactionEvent など。CALL だけに付く。"],
        ["Payload", 0, "中身の JSON のオブジェクト。例 {\"idToken\":{\"idToken\":\"0123456789ABCDEF\",\"type\":\"Local\"}}。"],
      ],
    },
    v2gtp: {
      title: "V2GTP ヘッダー（ISO 15118-2）", src: [ISO15118_2],
      fields: [
        ["プロトコルの版", 8, "0x01。"], ["版の反転", 8, "0xFE（版のビットを反転した値。壊れていないかの確かめ）。"],
        ["中身の種類", 16, "0x8001 は EXI で表した充電のメッセージ、0x9000 は SDP の要求、0x9001 は SDP の応答。"],
        ["中身の長さ", 32, "ヘッダーの後ろの長さ（バイト）。"],
        ["中身", 0, "SDP の要求・応答、または EXI で表した ISO 15118 のメッセージ。"],
      ],
    },
  },
};
