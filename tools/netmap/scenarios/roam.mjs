/*
  シナリオ：那覇の人が台北に旅行し、スマホの eSIM と国際ローミングで現地の電波につながり、那覇の家族とメッセージをやり取りする

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は国際ローミングと eSIM。スマホは日本の携帯会社（契約の網・HPLMN）の eSIM のまま、台湾の携帯会社（在圏の網・VPLMN）の
  基地局につながる。ローミングで広く使われる LTE（EPC）のホームルーティングで描き、5G は NSA 方式（制御は LTE）として扱い、
  5G の SA 方式どうしのローミング（SEPP・N32）は語の中で添える。
  アタッチ・S6a・S8・ホームルーティングとローカルブレイクアウトは 3GPP TS 23.401 と GSMA IR.88、
  GTPv2-C は TS 29.274、GTP-U（UDP 2152・TEID）は TS 29.281、S6a の Diameter は TS 29.272 と RFC 6733、
  EPS AKA は TS 33.401、SEPP と N32 は TS 23.501・TS 33.501・TS 29.573、IMSI と網の名前（3gppnetwork.org）は TS 23.003、
  MCC（日本 440・441、台湾 466）は ITU-T E.212 と その付属の一覧、IPX と GRX は GSMA IR.34、
  eUICC・LPA・SM-DP+・アクティベーションコードは GSMA SGP.22 で確かめた。
  拠点の場所（台北の網のコア、東京の日本の網のコア・IPX の拠点・SM-DP+・メッセージのサーバー）は仮の例。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 に準じた example.jp）を使う。スマホの IPv4 アドレスは私設の 10/8 の例。
  IMSI の MNC と加入者の番号は桁だけを示す（NN・XXXX…）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const TS23401 = { label: "3GPP TS 23.401（LTE の EPC の構成と手順）V16.8.0", href: "https://www.etsi.org/deliver/etsi_ts/123400_123499/123401/16.08.00_60/ts_123401v160800p.pdf" };
const TS23501 = { label: "3GPP TS 23.501（5G システムの構成）V16.6.0", href: "https://www.etsi.org/deliver/etsi_ts/123500_123599/123501/16.06.00_60/ts_123501v160600p.pdf" };
const TS33501 = { label: "3GPP TS 33.501（5G システムのセキュリティ）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/133500_133599/133501/16.03.00_60/ts_133501v160300p.pdf" };
const TS33401 = { label: "3GPP TS 33.401（EPS のセキュリティ）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/133400_133499/133401/16.03.00_60/ts_133401v160300p.pdf" };
const TS29274 = { label: "3GPP TS 29.274（GTPv2-C）V16.4.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129274/16.04.00_60/ts_129274v160400p.pdf" };
const TS29281 = { label: "3GPP TS 29.281（GTP-U）V16.1.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129281/16.01.00_60/ts_129281v160100p.pdf" };
const TS29272 = { label: "3GPP TS 29.272（S6a・S6d の Diameter）V16.4.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129272/16.04.00_60/ts_129272v160400p.pdf" };
const TS29573 = { label: "3GPP TS 29.573（N32：網どうしの境界のやり取り）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/129500_129599/129573/16.03.00_60/ts_129573v160300p.pdf" };
const TS23003 = { label: "3GPP TS 23.003（番号と識別子）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/123000_123099/123003/16.03.00_60/ts_123003v160300p.pdf" };
const E212 = { label: "ITU-T E.212（公衆網と加入の国際的な識別の計画）", href: "https://www.itu.int/rec/T-REC-E.212" };
const E212A = { label: "ITU 運用公報の付属「Mobile Country Codes（MCC）の一覧」（2017年、日本 440・441、台湾 466）", href: "https://www.itu.int/dms_pub/itu-t/opb/sp/T-SP-E.212A-2017-PDF-E.pdf" };
const SGP22 = { label: "GSMA SGP.22 v2.2（RSP Technical Specification：消費者向け端末の eSIM の遠隔書き込み）", href: "https://www.gsma.com/newsroom/wp-content/uploads/SGP.22_v2.2.pdf" };
const SGP22P = { label: "GSMA「SGP.22 v2.5」", href: "https://www.gsma.com/esim/resources/sgp-22-v2-5/" };
const IR88 = { label: "GSMA IR.88 v21.0（LTE and EPC Roaming Guidelines）", href: "https://www.gsma.com/newsroom/wp-content/uploads/IR.88-v21.0.pdf" };
const IR34 = { label: "GSMA IR.34 v17.0（Guidelines for IPX Provider networks）", href: "https://www.gsma.com/newsroom/wp-content/uploads/IR.34-v17.0.pdf" };

export default {
  id: "roam",
  order: 94,
  title: "台北の旅先から、eSIM の国際ローミングで那覇の家族とメッセージをやり取りする",
  lead: "那覇の人が出発前に QR コードで eSIM のプロファイルを入れ、台北で台湾の携帯会社の電波につながる。認証は IPX を通って日本の網に問い合わせ、データは GTP-U のトンネルで東京まで戻ってから、メッセージのサーバーと那覇の家族に届くまで。",
  /* 区間。台北に旅行者のスマホと台湾の網、東京に IPX の拠点と日本の網・サーバー、那覇に家族 */
  zones: [
    { id: "trip", label: "旅行者のスマホ", place: "taipei", line: 0 },
    { id: "vran", label: "台湾の携帯会社：基地局", place: "taipei", line: 0 },
    { id: "vcore", label: "台湾の携帯会社：コア（在圏の網 VPLMN）", place: "taipei", line: 1 },
    { id: "ipx", label: "IPX（携帯会社どうしをつなぐ網）", place: "tokyo", line: 0 },
    { id: "hcore", label: "日本の携帯会社：コア（契約の網 HPLMN）", place: "tokyo", line: 0 },
    { id: "rsp", label: "eSIM の配信（SM-DP+）", place: "tokyo", line: 1 },
    { id: "dc", label: "メッセージのデータセンター", place: "tokyo", line: 1 },
    { id: "nran", label: "那覇の基地局（日本の網）", place: "okinawa", line: 0 },
    { id: "fam", label: "家族（那覇の家）", place: "okinawa", line: 0 },
  ],
  /* 段1の地図。台北は日本の外（実在の座標）。名前は台北を左、那覇を下、東京を左に出して重ならないようにする */
  geo: {
    places: [
      { id: "taipei", label: "台湾・台北", sub: "旅行者のスマホと在圏の網", lon: 121.565, lat: 25.033, lab: "below" },
      { id: "okinawa", label: "沖縄・那覇", sub: "家族のスマホと基地局", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京", sub: "日本の携帯会社のコア・IPX の拠点・サーバー（仮の例）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。台北と東京は台湾と日本を結ぶ海底ケーブル（APG の例：台湾の頭城〜千葉の新丸山。道筋は略図）
    routes: [
      { from: "taipei", to: "tokyo", pts: [[121.565, 25.033], [121.83, 24.86], [123.5, 23.8], [127.5, 24.6], [131.5, 27.5], [135.5, 31.5], [139.0, 34.3], [139.85, 34.98], [139.77, 35.69]] },
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    lines: [
      { l: "海底ケーブル APG（台湾〜千葉の例、略図）", kind: "cable", pts: [[121.83, 24.86], [123.5, 23.8], [127.5, 24.6], [131.5, 27.5], [135.5, 31.5], [139.0, 34.3], [139.85, 34.98]] },
      { l: "台湾の網の電波", kind: "radio", pts: [[121.565, 25.033], [121.59, 25.06], [121.61, 25.08]] },
      { l: "5G／LTE の電波", kind: "radio", pts: [[127.68, 26.21], [127.71, 26.24], [127.73, 26.26]] },
    ],
    sources: [
      { label: "NTT Communications「Asia Pacific Gateway（APG）海底ケーブルの提供開始」（2016年10月31日）", href: "https://www.ntt.com/en/about-us/press-releases/news/article/2016/20161031_2.html" },
      { label: "Capacity Media「NEC completes construction of APG cable」（陸揚げ地：新丸山・志摩・頭城など）", href: "https://www.capacitymedia.com/article/29ot8h3lzrj4xeq908kxt/news/nec-completes-construction-of-apg-cable" },
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    SGP22, SGP22P, IR88, IR34, TS23401, TS23501, TS29274, TS29281, TS29272, TS33401, TS33501, TS29573, TS23003, E212, E212A,
    RFC(6733, "Diameter"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(8446, "TLS 1.3"), RFC(6888, "CGN の要件"), RFC(9260, "SCTP"), RFC(4861, "IPv6 の近隣探索"),
  ],
  devices: [
    /* ---------------- 台北：旅行者のスマホ ---------------- */
    {
      id: "ue", l: "スマホ", full: "旅行者のスマホ（日本の携帯会社の eSIM）", zone: "trip", col: 0, row: 1, icon: "device-mobile", t: false,
      d: "利用者の携帯電話。3GPP の仕様では UE（User Equipment）と呼び、加入者の情報を持つ SIM（USIM）と組み合わせて網につながる。",
      s: [TS23401],
      r: "このシナリオの出発点。那覇で契約した日本の携帯会社の eSIM のまま、台北で台湾の携帯会社の電波につなぐ。",
      c: [
        {
          id: "ue-esim", l: "eSIM", ly: "L2",
          r: "カードを差し替えず、携帯会社の契約の情報（プロファイル）を通信で書き込む。出発前に家の Wi-Fi で入れておいた。",
          rel: ["smdp"],
          c: [
            {
              id: "ue-euicc", l: "eUICC", t: false, ly: "L2",
              d: "プロファイルを複数入れて切り替えられる、端末に組み込まれた IC チップ。eSIM の正体で、GSMA SGP.22 が遠隔での書き込みの仕組みを決めている。",
              s: [SGP22],
              r: "日本の携帯会社のプロファイルが入っている。旅行用 eSIM を足せば、プロファイルを2つ持てる。",
              c: [
                { id: "ue-eid", l: "EID", t: false, ly: "L2", v: "32桁の番号", d: "eUICC そのものに付いた、世界で一意の識別番号。プロファイルの配信先を決めるのに使う。", s: [SGP22], r: "SM-DP+ はこの eUICC だけが開けるようにプロファイルを暗号化する。" },
                { id: "ue-isdp", l: "ISD-P", t: false, ly: "L2", d: "eUICC の中で、プロファイル1つを入れておく区画。区画ごとに分かれているので、ほかのプロファイルからは中を読めない。", s: [SGP22], r: "日本の携帯会社のプロファイルは自分の ISD-P に入る。旅行用のプロファイルは別の区画になる。" },
              ],
            },
            { id: "ue-sim", l: "SIMカード", ly: "L2", r: "差し込むカードでも、ローミングの仕組みは同じ。eSIM は台北でカードを買って差し替えなくても、別のプロファイルを足せる。" },
            { id: "ue-dualsim", l: "デュアル SIM", t: false, ly: "L2", d: "1台の端末で2つの契約（SIM やプロファイル）を同時に使えるようにすること。データ用と通話用を分けられる。", s: [SGP22], r: "日本のプロファイルで着信を待ち、データだけ旅行用 eSIM で使う、という使い分けもできる。" },
            {
              id: "ue-profile", l: "プロファイル", t: false, ly: "L2",
              d: "eUICC に入れる、1つの契約分の情報とアプリのひとまとまり。加入者の番号（IMSI）や認証の鍵などが入る。",
              s: [SGP22],
              r: "日本の携帯会社のプロファイル。台湾でも、この中の IMSI と鍵で日本の網に認証してもらう。",
              c: [
                {
                  id: "ue-imsi", l: "IMSI", t: false, ly: "L2", v: "440 NN XXXXXXXXXX（例、最大15桁）",
                  d: "国際移動加入者識別番号。MCC（国）・MNC（網）・加入者の番号を並べた、最大15桁の番号。ITU-T E.212 が決める。",
                  s: [E212, TS23003],
                  r: "台湾の網は先頭の MCC 440 と MNC を見て、日本のどの携帯会社の契約か（問い合わせ先）を知る。",
                  rel: ["vmme-route"],
                  c: [
                    { id: "ue-mcc", l: "MCC", t: false, ly: "L2", v: "日本 440・441、台湾 466", d: "Mobile Country Code。国や地域を表す3桁の番号。ITU が割り当てる。", s: [E212A], r: "440 なら日本の網の契約、466 なら台湾の網とわかる。" },
                    { id: "ue-mnc", l: "MNC", t: false, ly: "L2", v: "2桁か3桁", d: "Mobile Network Code。同じ国の中の携帯会社（網）を表す番号。MCC と合わせて網の ID（PLMN ID）になる。", s: [E212, TS23003], r: "MCC と MNC で、どの国のどの携帯会社かが決まる。" },
                    { id: "ue-msin", l: "MSIN", t: false, ly: "L2", v: "残りの9〜10桁", d: "Mobile Subscription Identification Number。IMSI の MCC と MNC の後ろに続く、携帯会社の中で加入者を見分ける番号。", s: [TS23003], r: "日本の HSS はこの番号まで見て、どの加入者かを知る。" },
                  ],
                },
                { id: "ue-key", l: "加入者の鍵 K", t: false, ly: "L2", d: "USIM と契約の網の認証センターだけが持つ秘密の鍵。網には流さず、認証の計算にだけ使う。", s: [TS33401], r: "台湾の網には渡らない。台湾の網は日本の HSS が計算した値だけを受け取る。", rel: ["hss-av"] },
              ],
            },
            {
              id: "ue-lpa", l: "LPA", t: false, ly: "L7",
              d: "Local Profile Assistant。端末の中で、プロファイルのダウンロードや切り替えを受け持つ部品。",
              s: [SGP22],
              r: "QR コードを読み、SM-DP+ からプロファイルを取ってきて eUICC に渡す。",
              rel: ["smdp-es9"],
              c: [
                {
                  id: "ue-qr", l: "QRコード", ly: "L7",
                  r: "携帯会社が渡す QR コード。中身はアクティベーションコードの文字列。",
                  c: [{ id: "ue-actcode", l: "アクティベーションコード", t: false, ly: "L7", v: "LPA:1$smdp.example.jp$<Matching ID>", d: "SGP.22 で決められた、プロファイルの受け取りに使う文字列。SM-DP+ のアドレスと、どの注文かを表す Matching ID を $ で区切って並べる。", s: [SGP22], r: "LPA はここから SM-DP+ の名前と Matching ID を取り出す。", rel: ["smdp-match"] }],
                },
              ],
            },
          ],
        },
        {
          id: "ue-roaming", l: "ローミング", tc: ["ap"], ly: "L2",
          r: "契約した日本の携帯会社は台湾に基地局を持たないので、協定を結んだ台湾の携帯会社の網を借りる。",
          rel: ["hss-agree"],
          c: [
            { id: "ue-hplmn", l: "契約の網（HPLMN）", t: false, ly: "L2", v: "440-NN（日本の携帯会社）", d: "Home PLMN。利用者が契約している携帯会社の網。加入者の情報と認証の材料を持つ。", s: [TS23401, TS23003], r: "日本の携帯会社の網。認証と、データの出口（P-GW）はこちらにある。" },
            { id: "ue-vplmn", l: "在圏の網（VPLMN）", t: false, ly: "L2", v: "466-NN（台湾の携帯会社）", d: "Visited PLMN。ローミング中の端末がいま実際につながっている、訪問先の携帯会社の網。", s: [TS23401, TS23003], r: "台湾の携帯会社の網。電波と MME・S-GW を貸す。" },
            { id: "ue-airplane", l: "機内モード", t: false, ly: "L2", d: "端末の電波の送信（携帯の網・Wi-Fi・Bluetooth）をまとめて止める設定。", s: [TS23401], r: "台北に着いて機内モードを切ると、網の選択とアタッチが始まる。" },
            {
              id: "ue-plmnsel", l: "網の選択", t: false, ly: "L2",
              d: "端末が、電波から聞こえる網（PLMN）の ID を見て、どの網に登録するかを選ぶ手順。契約の網が見つからなければ、SIM の優先リストなどを使って選ぶ。",
              s: [TS23401],
              r: "台北では 440 の網が聞こえないので、協定先として優先リストにある 466 の網を選ぶ。",
              c: [{ id: "ue-manual", l: "手動の網の選択", t: false, ly: "L2", d: "端末の設定で、つなぐ網を利用者が一覧から選ぶこと。ふだんは自動。", s: [TS23401], r: "協定のない網を手動で選ぶと、登録を断られる。" }],
            },
            {
              id: "ue-dataroam", l: "データローミングの設定", t: false, ly: "L7",
              d: "端末の設定で、海外の網にいるときにモバイルのデータ通信を使うかどうかを決めるスイッチ。オフにしても電話や SMS は使える。",
              s: [{ label: "ソフトバンク よくあるご質問「海外でデータローミングをオフにする方法（iPhone）」", href: "https://www.softbank.jp/support/faq/view/11595" }],
              r: "オンにしないと、つながっていてもアプリのデータは流れない。",
            },
            { id: "ue-meter", l: "従量課金", ly: "L7", v: "例：1日ごとの定額か、使った量で課金", r: "ローミングのデータは携帯会社どうしで精算され、日本の携帯会社から請求が来る。大きな動画は通信量に注意。" },
            {
              id: "ue-local", l: "現地の SIM・旅行用 eSIM", t: false, ly: "L2",
              d: "旅行先の携帯会社（またはその網を使う事業者）の SIM やプロファイルを別に入れて使うこと。現地の網の加入者として扱われる。",
              s: [SGP22],
              r: "現地のプロファイルなら IMSI は 466 などになり、データは台湾で直接インターネットに出る。日本の番号の着信は、元のプロファイルを残せば受けられる。",
              rel: ["pgw-lbo"],
              c: [{ id: "ue-mvno", l: "MVNO", ly: "L2", r: "旅行用 eSIM を売る事業者には、網を持たず各国の携帯会社の網を借りる MVNO もある。その場合は、借りた網の側でローミングになることもある。" }],
            },
          ],
        },
        {
          id: "ue-nas", l: "NAS", t: false, ly: "L2",
          d: "Non-Access Stratum。端末とコアネットワーク（LTE では MME）の間の、登録・認証・セッションの制御のやり取り。基地局は中継するだけ。",
          s: [TS23401],
          r: "アタッチと認証は、台湾の MME との NAS のやり取りで進む。",
          c: [
            { id: "ue-attach", l: "アタッチ", t: false, ly: "L2", d: "端末が電源を入れたときなどに、網に自分を登録し、認証を受け、最初のデータの通り道（デフォルトベアラ）を作る手順。", s: [TS23401], r: "台湾の網に「日本の契約の IMSI です」と名乗って登録を頼む。", rel: ["vmme"] },
            {
              id: "ue-aka", l: "EPS AKA", t: false, ly: "L2",
              d: "LTE の認証と鍵の合意の手順。網が送る乱数 RAND と認証トークン AUTN から、USIM が網を確かめ、応答 RES を返して自分も確かめてもらう（相互認証）。",
              s: [TS33401],
              r: "台湾の MME が日本の HSS からもらった値で、スマホを確かめる。",
              rel: ["hss-av", "vmme-auth"],
              c: [
                { id: "ue-autn", l: "RANDとAUTN", t: false, ly: "L2", d: "RAND は毎回違う乱数。AUTN は鍵 K と通し番号から作った値で、USIM はこれを確かめて本物の網からの要求かを知る。", s: [TS33401], r: "スマホも、偽の基地局ではなく日本の網が認めた要求かを確かめる。" },
                { id: "ue-chal", l: "チャレンジレスポンス認証", ly: "L2", r: "鍵 K そのものは流さず、RAND から計算した RES だけを返す。" },
              ],
            },
            { id: "ue-nasec", l: "NAS のセキュリティ", t: false, ly: "L2", d: "AKA で決めた鍵から作った鍵で、端末とコアの間の NAS のメッセージを暗号化し、改ざんを見つけられるようにすること。", s: [TS33401], r: "認証のあと、台湾の MME とスマホの間の制御のやり取りを守る。" },
            { id: "ue-guti", l: "GUTI", t: false, ly: "L2", d: "Globally Unique Temporary Identity。網が端末に割り当てる一時的な識別子。IMSI を電波に何度も流さずに済む。", s: [TS23003], r: "アタッチが済むと台湾の MME が GUTI を渡し、次からはそれで名乗る。" },
            { id: "ue-imei", l: "IMEI", ly: "L2", r: "端末そのものの番号。IMSI（契約）とは別で、eSIM のプロファイルを入れ替えても変わらない。" },
          ],
        },
        {
          id: "ue-pdn", l: "PDN 接続", t: false, ly: "L3",
          d: "端末と、外の網（インターネットなど）への出口の P-GW との間のデータの通り道。APN ごとに作り、IP アドレスもここで決まる。",
          s: [TS23401],
          r: "アタッチの中で、日本の P-GW までの PDN 接続ができる。",
          rel: ["pgw"],
          c: [
            { id: "ue-apn", l: "APN", t: false, ly: "L3", v: "internet（例）", d: "Access Point Name。どの外の網に、どの P-GW を通ってつなぐかを表す名前。5G では DNN という。", s: [TS23003, TS23501], r: "契約で決まった APN を使う。台湾の網はこの名前と日本の網の名前から P-GW を探す。", rel: ["vmme-apndns"] },
            { id: "ue-pdntype", l: "PDN タイプ", t: false, ly: "L3", v: "IPv4v6", d: "PDN 接続で使う IP の版。IPv4・IPv6・両方（IPv4v6）から選ぶ。", s: [TS23401], r: "両方を頼む。在圏の網が IPv6 の PDN を通せないと IPv4 だけになることがある。" },
            {
              id: "ue-addr", l: "IP アドレス", ly: "L3", v4: "10.20.0.5", v6: "2001:db8:440:1::a",
              r: "日本の P-GW が割り当てる。台北にいても、日本の網のアドレスになる。",
              c: [
                { id: "ue-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.20.0.5", r: "インターネットへ出るときは日本の P-GW の後ろの CGN が書き換える。", rel: ["pgw-cgn"] },
                { id: "ue-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:440:1::a", r: "P-GW が RA で知らせる /64 のプレフィックスに、自分のインタフェース ID を足して作る。", rel: ["pgw-prefix"] },
              ],
            },
            { id: "ue-mtu", l: "MTU", ly: "L3", v: "例：1420バイト", r: "途中で GTP-U のヘッダーが付くぶん、網は端末の MTU を 1500 より小さく知らせることがある。" },
            { id: "ue-bearer", l: "デフォルトベアラ", t: false, ly: "L3", d: "PDN 接続を作ると最初にできる、決まった QoS のデータの通り道。アタッチの中で作られる。", s: [TS23401], r: "スマホ → 台湾の基地局 → 台湾の S-GW → 日本の P-GW の通り道。" },
            { id: "ue-pco", l: "PCO", t: false, ly: "L3", d: "Protocol Configuration Options。PDN 接続を作るときに、DNS サーバーのアドレスや MTU などを端末と P-GW の間でやり取りする欄。", s: [TS23401], r: "日本の P-GW から、日本の網の DNS サーバーのアドレスなどを受け取る。", rel: ["pgw-dns"] },
            { id: "ue-dualstack", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方のアドレスを持ち、相手に合わせて使い分ける。" },
          ],
        },
        {
          id: "ue-app", l: "メッセージアプリ", t: false, ly: "L7",
          d: "文字や写真を相手に送るアプリ。サーバーに送ると、サーバーが相手の端末に届ける。",
          s: [RFC(8446, "TLS 1.3")],
          r: "那覇の家族へのメッセージを、東京のメッセージのサーバー（msg.example.jp）へ送る。",
          c: [
            { id: "ue-tls", l: "TLS", ly: "TLS", r: "サーバーまでの通信を暗号化する。ローミングの網や IPX からは中身が見えない。", rel: ["msg-cert"] },
            { id: "ue-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "サーバーの 443 番へ送る。" },
            { id: "ue-tcp", l: "TCP", ly: "L4", r: "サーバーとの接続を作る。RTT が長いと、接続を作るだけで台北〜東京の往復ぶん待つ。" },
            { id: "ue-dns", l: "DNS サーバー", ly: "L7", v4: "10.20.255.53", v6: "2001:db8:440::53", r: "msg.example.jp は、PCO で知らされた日本の網の DNS サーバーで引く。問い合わせも東京まで往復する。", rel: ["pgw-dns"] },
            { id: "ue-e2e", l: "エンドツーエンド暗号化", t: false, ly: "L7", d: "送り手の端末で暗号化し、受け手の端末でだけ復号する方式。途中のサーバーも中身を読めない。", s: [RFC(8446, "TLS 1.3")], r: "アプリが対応していれば、東京のサーバーも中身を読めない。TLS はサーバーまでの区間だけを守る。" },
            { id: "ue-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く、送信元と宛先のアドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.20.0.5、宛先 192.0.2.50。GTP-U のトンネルの中では書き換えない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "ue-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの基本ヘッダー。送信元と宛先のアドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:440:1::a、宛先 2001:db8:50::50。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },

    /* ---------------- 台北：台湾の携帯会社の基地局 ---------------- */
    {
      id: "tenb", l: "基地局", full: "台湾の携帯会社の基地局（LTE の eNB と 5G の gNB）", zone: "vran", col: 0, row: 1, icon: "antenna", t: "基地局",
      d: "携帯電話の端末と電波でやり取りし、有線の網へつなぐ設備。LTE では eNB、5G では gNB という。",
      s: [TS23401],
      r: "台北の街の基地局。旅行者のスマホも、台湾の利用者と同じように電波を受け持つ。",
      c: [
        { id: "tenb-bcast", l: "報知情報", t: false, ly: "L2", v: "PLMN ID 466-NN", d: "基地局が全端末に向けて流し続ける、網の ID やセルの設定などの情報。", s: [TS23401], r: "スマホはここで台湾の網（MCC 466）だと知る。" },
        {
          id: "tenb-nsa", l: "5G の SA 方式と NSA 方式", ly: "L2", r: "この網は NSA 方式。LTE の基地局と EPC で制御し、5G の電波はデータを速く運ぶのに足す。ローミングの仕組みは LTE と同じになる。", rel: ["vedge-sepp"],
          c: [
            { id: "tenb-5g", l: "5G", ly: "L2", r: "ローミングで 5G の電波が使えるかは、携帯会社どうしの協定と端末の対応周波数による。" },
            { id: "tenb-ca", l: "キャリアアグリゲーション", ly: "L2", r: "複数の周波数の電波を束ねて速くする。ローミング中でも在圏の網の設備しだいで使える。" },
          ],
        },
        { id: "tenb-rrc", l: "RRC", t: false, ly: "L2", d: "Radio Resource Control。端末と基地局の間で、電波の接続を作り、設定し、解放する制御のやり取り。", s: [TS23401], r: "スマホと台北の基地局の間で電波の接続を作ってから、NAS のアタッチを運ぶ。" },
        { id: "tenb-air", l: "無線区間の暗号化", t: false, ly: "L2", d: "端末と基地局の間の電波の区間で、データを暗号化し、制御のメッセージの改ざんを見つけられるようにすること。鍵は AKA の結果から作る。", s: [TS33401], r: "台湾の網でも、電波の上のデータは暗号化される。基地局から先は GTP-U に入る。" },
        { id: "tenb-ho", l: "ハンドオーバー", ly: "L2", r: "台北の街を移動して基地局が変わっても、切り替えは台湾の網の中で済み、日本の P-GW までの PDN 接続は続く。" },
        { id: "tenb-s1mme", l: "S1-MME", t: false, ly: "L3", d: "LTE の基地局と MME の間の、制御のやり取りの通り道。SCTP の上で S1AP を運ぶ。", s: [TS23401], r: "スマホの NAS のメッセージは、基地局からこの通り道で MME に届く。" },
        {
          id: "tenb-s1u", l: "S1-U", t: false, ly: "L3",
          d: "LTE の基地局と S-GW の間のユーザーデータの通り道。データを GTP-U のトンネルに入れて運ぶ。",
          s: [TS23401],
          r: "スマホのパケットを GTP-U に包んで、台湾の S-GW へ送る。",
          c: [
            {
              id: "tenb-gtpu", l: "GTP-U", t: false, ly: "L3", v: "UDP 2152",
              d: "携帯の網の中で、利用者の IP パケットを丸ごと包んで運ぶトンネルのプロトコル。UDP の 2152 番を使い、TEID でトンネルを見分ける。",
              s: [TS29281],
              r: "外側に IP・UDP・GTP-U のヘッダーを付ける。中のスマホのパケットには触れない。",
              c: [
                { id: "tenb-teid", l: "TEID", t: false, ly: "L3", v: "0x00660001（上り）", d: "Tunnel Endpoint Identifier。GTP のトンネルの受け側が決める番号。受け側はこれでどの端末のどの通り道かを見分ける。", s: [TS29281], r: "台湾の S-GW が決めた上りの番号。S-GW はこれでこのスマホのデータだとわかる。" },
                { id: "tenb-udp", l: "UDP", ly: "L4", r: "GTP-U は UDP で運ぶ。届いたかの確認や再送は、中の TCP が受け持つ。" },
                { id: "hdr-gtpu", hdr: "gtpu" },
              ],
            },
            { id: "tenb-encap", l: "カプセル化", tc: ["ccna"], ly: "L3", r: "スマホの IP パケットを、外側の IP・UDP・GTP-U で包む。" },
          ],
        },
      ],
    },

    /* ---------------- 台北：台湾の携帯会社のコア ---------------- */
    {
      id: "vmme", l: "MME", full: "在圏の網の MME（接続と移動の管理）", zone: "vcore", col: 0, row: 1, icon: "settings", t: false,
      d: "Mobility Management Entity。LTE のコアで、端末の登録・認証・移動・セッションの制御を受け持つ。5G では AMF が同じ役をする。",
      s: [TS23401],
      r: "旅行者のアタッチを受け付ける台湾の MME。加入者の情報は持たないので、日本の HSS に問い合わせる。",
      c: [
        {
          id: "vmme-route", l: "契約の網を見分ける", t: false, ly: "L7",
          d: "在圏の網が、IMSI の MCC と MNC から契約の網を知り、問い合わせ先の名前（realm）を作ること。",
          s: [TS23003],
          r: "IMSI の 440 と MNC から epc.mnc0NN.mcc440.3gppnetwork.org 宛てと決める。",
          rel: ["ue-imsi"],
        },
        {
          id: "vmme-s6a", l: "S6a", t: false, ly: "L7",
          d: "MME と HSS の間のインタフェース。Diameter で、認証の材料の取り寄せや位置の登録をする。",
          s: [TS29272],
          r: "台湾の MME と日本の HSS が、IPX を通って S6a でやり取りする。",
          c: [
            {
              id: "vmme-diameter", l: "Diameter", t: false, ly: "L7", v: "SCTP／TCP 3868",
              d: "認証・認可・課金（AAA）のプロトコル。RADIUS の後継として作られ、要求と応答を AVP という欄の組で運ぶ。",
              s: [RFC(6733, "Diameter"), TS29272],
              r: "S6a のメッセージは Diameter で運ぶ。宛先は Destination-Realm で日本の網を指す。",
              c: [
                { id: "vmme-sctp", l: "SCTP", t: false, ly: "L4", d: "Stream Control Transmission Protocol。TCP のように確かに届けるうえ、複数の経路（マルチホーミング）や複数のストリームを使えるトランスポート層のプロトコル。", s: [RFC(9260, "SCTP"), TS29272], r: "S6a の Diameter は SCTP で運ぶのが基本。" },
                { id: "hdr-diameter", hdr: "diameter" },
              ],
            },
            { id: "vmme-auth", l: "AIR と AIA", t: false, ly: "L7", d: "Authentication-Information-Request／Answer。MME が HSS に認証ベクトルを頼み、HSS が返す S6a のメッセージ。", s: [TS29272], r: "日本の HSS から RAND・AUTN・XRES・KASME をもらう。", rel: ["hss-av"] },
            { id: "vmme-ulr", l: "ULR と ULA", t: false, ly: "L7", d: "Update-Location-Request／Answer。MME が「この加入者はいまここにいる」と HSS に登録し、HSS が契約の情報を返す S6a のメッセージ。", s: [TS29272], r: "HSS はローミングを許すかを確かめ、APN などの契約を返す。", rel: ["hss-sub"] },
          ],
        },
        { id: "vmme-amf", l: "AMF", t: false, ly: "L7", d: "Access and Mobility Management Function。5G のコアで、端末の登録・認証・移動の管理を受け持つ機能。LTE の MME にあたる。", s: [TS23501], r: "5G の SA 方式のローミングなら、台湾の AMF が旅行者の登録を受け付ける。" },
        {
          id: "vmme-gwsel", l: "ゲートウェイの選択", t: false, ly: "L3",
          d: "MME が、PDN 接続に使う S-GW と P-GW を選ぶこと。P-GW は APN と網の名前から DNS で探す。",
          s: [TS23401, TS23003],
          r: "S-GW は台湾の網の中、P-GW は日本の網（ホームルーティング）を選ぶ。",
          c: [{ id: "vmme-apndns", l: "APN の名前解決", t: false, ly: "L3", v: "internet.apn.epc.mnc0NN.mcc440.3gppnetwork.org", d: "APN に網の名前を足した FQDN を、携帯会社どうしの網の DNS で引いて、P-GW のアドレスを知ること。", s: [TS23003, IR34], r: "IPX の DNS で日本の P-GW の S8 側のアドレス 203.0.113.88 を得る。", rel: ["ipx-dns"] }],
        },
      ],
    },
    {
      id: "vsgw", l: "S-GW", full: "在圏の網の S-GW（データの中継）", zone: "vcore", col: 1, row: 1, icon: "arrows-exchange", t: false,
      d: "Serving Gateway。LTE のコアで、基地局からのユーザーデータを受けて P-GW へ中継する。基地局を移るときの足場にもなる。",
      s: [TS23401],
      r: "台湾の網の S-GW。S1-U のトンネルを終わらせ、S8 のトンネルで日本の P-GW へ送り直す。",
      c: [
        {
          id: "vsgw-s8", l: "S8", t: false, ly: "L3",
          d: "在圏の網の S-GW と、契約の網の P-GW の間のインタフェース。ローミングのときだけ使い、制御は GTPv2-C、データは GTP-U で運ぶ。",
          s: [TS23401, IR88],
          r: "台湾の S-GW と日本の P-GW を、IPX を通る S8 でつなぐ。",
          c: [
            { id: "vsgw-gtpc", l: "GTPv2-C", t: false, ly: "L3", v: "UDP 2123", d: "GTP の制御用の版。トンネルを作る・変える・消す（Create Session など）のに使い、UDP の 2123 番を使う。", s: [TS29274], r: "Create Session Request で、日本の P-GW に PDN 接続を作ってもらう。" },
            { id: "vsgw-teid", l: "S8 の TEID", t: false, ly: "L3", v: "上り 0x44000001／下り 0x66000002", d: "S8 の GTP-U のトンネルの番号。上りは P-GW が、下りは S-GW が決める。", s: [TS29281, TS29274], r: "S-GW は S1-U の TEID を外し、P-GW が決めた番号に付け替える。" },
          ],
        },
        { id: "vsgw-tunnel", l: "トンネリング", ly: "L3", r: "スマホのパケットは、基地局 → S-GW → P-GW と2本のトンネルに入って運ばれる。IPX のルーターは外側のアドレスだけを見て運ぶ。" },
        { id: "vsgw-anchor", l: "移動の足場", t: false, ly: "L3", d: "端末が基地局を移っても、S-GW が同じまま基地局側のトンネルだけを付け替え、P-GW との間は変えない働き。", s: [TS23401], r: "台北の中で基地局が変わっても、S8 のトンネルはそのまま。" },
        { id: "vsgw-cdr", l: "利用の記録", t: false, ly: "L7", d: "S-GW などが、どの加入者がどれだけデータを使ったかを残す記録。ローミングでは携帯会社どうしの精算のもとになる。", s: [TS23401, IR88], r: "台湾の網も使った量を数え、日本の携帯会社に請求する。", rel: ["ue-meter"] },
      ],
    },
    {
      id: "vedge", l: "網の境界", full: "在圏の網の境界（DEA と SEPP）", zone: "vcore", col: 2, row: 1, icon: "shield-lock", t: false,
      d: "携帯会社の網が、ほかの携帯会社とつながる出入口。LTE の Diameter は DEA、5G の SA 方式のやり取りは SEPP が受け持つ。",
      s: [IR88, TS23501],
      r: "台湾の網の内側の機器を外に見せず、IPX との出入りをここにまとめる。",
      c: [
        {
          id: "vedge-dea", l: "DEA", t: false, ly: "L7", d: "Diameter Edge Agent。網の境界に置く Diameter の中継機。宛先の realm を見て相手の網へ渡す。", s: [IR88], r: "台湾の MME からの S6a を受け、realm を見て IPX へ送る。",
          c: [{ id: "vedge-hide", l: "網の中の隠し", t: false, ly: "L7", d: "境界の機器が、網の中の機器の名前やアドレスを外の網に見せないようにすること（トポロジーの隠ぺい）。", s: [IR88, TS33501], r: "日本の網からは DEA しか見えず、台湾の網の MME がいくつあるかはわからない。" }],
        },
        {
          id: "vedge-sepp", l: "SEPP", t: false, ly: "L7",
          d: "Security Edge Protection Proxy。5G のコアどうしが網をまたいでやり取りするとき、境界で中身を守り、相手の網を確かめる機能。",
          s: [TS23501, TS33501],
          r: "台湾と日本の網が両方とも 5G の SA 方式なら、AMF と UDM などのやり取りはこの SEPP を通る。",
          rel: ["hss-udm"],
          c: [{ id: "vedge-n32", l: "N32", t: false, ly: "L7", d: "在圏の網と契約の網の SEPP どうしをつなぐインタフェース。TLS で守り、IPX を通るときは中の欄ごとに暗号化や署名をする方式（PRINS）もある。", s: [TS29573, TS33501], r: "LTE の S6a にあたる網どうしの制御を、5G の SA 方式ではここで HTTP/2 のメッセージとして運ぶ。", c: [{ id: "vedge-prins", l: "PRINS", t: false, ly: "L7", d: "PRotocol for N32 INterconnect Security。IPX が中継しても、守るべき欄は暗号化したまま、書き換えてよい欄だけを署名付きで変えられるようにする N32 の方式。", s: [TS33501, TS29573], r: "IPX の事業者が中継するときでも、加入者の情報などは読ませない。" }] }],
        },
      ],
    },

    /* ---------------- 東京：IPX ---------------- */
    {
      id: "ipx", l: "IPX", full: "IPX（携帯会社どうしの IP の網。拠点は例）", zone: "ipx", col: 0, row: 1, icon: "cloud-network", t: false,
      d: "IP eXchange。携帯会社どうしがローミングや相互接続の信号とデータを運ぶ、インターネットから切り離された IP の網。複数の IPX の事業者がつながって世界を覆う。",
      s: [IR34],
      r: "台湾の網と日本の網の間の S6a（Diameter）と S8（GTP）は、インターネットではなく IPX を通る。",
      c: [
        { id: "ipx-grx", l: "GRX", t: false, ly: "L3", d: "GPRS Roaming eXchange。GPRS のローミングのために作られた、携帯会社どうしの IP の網。品質や安全の決まりを足して IPX に発展した。", s: [IR34], r: "IPX は GRX の後継。GTP のローミングの通信は GRX の時代からこの種の網を通る。" },
        { id: "ipx-closed", l: "閉じた網", t: false, ly: "L3", d: "IPX はインターネットから到達できないようにし、つなぐ相手を携帯会社などに限る。", s: [IR34], r: "S8 や S6a のアドレス（ここでは 198.51.100.x・203.0.113.x）は IPX の中だけで届く。" },
        { id: "ipx-bgp", l: "BGP", ly: "L3", r: "IPX の事業者と携帯会社は BGP で経路を交換し、お互いの GTP や Diameter の機器のアドレスに届くようにする。" },
        { id: "ipx-dns", l: "IPX の DNS", t: false, ly: "L7", d: "3gppnetwork.org などの携帯会社用の名前を引くための、IPX の中の DNS。APN から P-GW を探すのに使う。", s: [IR34, TS23003], r: "台湾の MME の問い合わせに、日本の P-GW のアドレスを答える。", rel: ["vmme-apndns"] },
        { id: "ipx-qos", l: "QoS", tc: ["ap"], ly: "L3", r: "IPX は事業者どうしの約束で、遅延やパケットの損失の目標を決めて運ぶ。", c: [{ id: "ipx-sla", l: "SLA", ly: "L7", r: "IPX の事業者と携帯会社は、遅延・損失・稼働率などの品質を SLA で約束する。" }] },
      ],
    },

    /* ---------------- 東京：日本の携帯会社のコア ---------------- */
    {
      id: "hss", l: "HSS／UDM", full: "契約の網の HSS（5G では UDM）", zone: "hcore", col: 0, row: 0, icon: "id-badge-2", t: false,
      d: "Home Subscriber Server。加入者の契約の情報と認証の材料を持つ、契約の網のデータベース。5G では UDM と AUSF がこの役をする。",
      s: [TS23401, TS23501],
      r: "台北のスマホを確かめるのに使う、日本の携帯会社の HSS。加入者がいまどの網の MME にいるかも覚える。",
      c: [
        {
          id: "hss-av", l: "認証ベクトル", t: false, ly: "L7", v: "RAND・AUTN・XRES・KASME", d: "AKA の1回分の材料。鍵 K から計算した乱数・認証トークン・期待する応答・鍵をまとめたもの。", s: [TS33401], r: "鍵 K は日本に置いたまま、計算した値だけを台湾の MME に渡す。", rel: ["ue-key", "vmme-auth"],
          c: [{ id: "hss-sqn", l: "SQN", t: false, ly: "L7", d: "認証の通し番号。AUTN に入れ、USIM は前より新しい番号かを確かめて、古い値の使い回し（リプレイ攻撃）を防ぐ。", s: [TS33401], r: "台湾の網で使っても、日本の HSS と USIM の間の番号の約束は同じ。" }],
        },
        { id: "hss-mme", l: "在圏の MME の記録", t: false, ly: "L7", d: "HSS が、加入者がいまどの網のどの MME に登録しているかを覚えておくこと。着信や SMS の届け先を決めるのに使う。", s: [TS29272], r: "日本の番号に電話や SMS が来ると、台湾の MME 経由で届けられる。" },
        {
          id: "hss-sub", l: "契約の情報", t: false, ly: "L7",
          d: "HSS が持つ加入者ごとの契約の内容。使える APN・速度の上限・ローミングの可否などが入る。",
          s: [TS29272],
          r: "ULR が来ると、使える APN と、ホームルーティングで使う決まりを返す。",
          c: [{ id: "hss-agree", l: "ローミング協定", t: false, ly: "L7", d: "携帯会社どうしが、相手の加入者に網を使わせる条件と精算の仕方を決めた約束。協定のない網からの登録は断る。", s: [IR88], r: "台湾の網が協定先なので、HSS は登録を受け付ける。" }],
        },
        {
          id: "hss-udm", l: "UDM", t: false, ly: "L7", d: "Unified Data Management。5G のコアで加入者の情報と認証の材料を受け持つ機能。HSS の 5G 版にあたる。", s: [TS23501], r: "5G の SA 方式どうしのローミングでは、台湾の AMF が SEPP・N32 を通って UDM・AUSF に頼む。", rel: ["vedge-sepp"],
          c: [
            { id: "hss-ausf", l: "AUSF", t: false, ly: "L7", d: "Authentication Server Function。5G で、契約の網の側で端末の認証の結果を確かめる機能。", s: [TS33501, TS23501], r: "5G AKA では、在圏の網の答えだけでなく、日本の AUSF も認証の結果を確かめる。" },
            { id: "hss-suci", l: "SUCI", t: false, ly: "L7", d: "Subscription Concealed Identifier。加入者の永続的な番号（SUPI、IMSI など）を契約の網の公開鍵で暗号化したもの。電波の上で IMSI を見せない。", s: [TS33501], r: "5G の SA 方式なら、台湾の網も旅行者の IMSI を電波の上では見られず、日本の UDM が復号する。" },
          ],
        },
      ],
    },
    {
      id: "pgw", l: "P-GW", full: "契約の網の P-GW（5G では SMF と UPF）", zone: "hcore", col: 0, row: 1, icon: "router", t: false,
      d: "PDN Gateway。LTE のコアで、端末に IP アドレスを割り当て、外の網（インターネットなど）への出口になる。5G では SMF と UPF がこの役を分けて持つ。",
      s: [TS23401, TS23501],
      r: "ホームルーティングの終点。台北のスマホのパケットは、ここで初めて GTP-U から出てインターネットへ向かう。",
      c: [
        {
          id: "pgw-hr", l: "ホームルーティング", t: false, ly: "L3",
          d: "ローミング中のデータを、在圏の網の S-GW から契約の網の P-GW まで S8 で戻してから外へ出す方式。契約の網の料金や機能がそのまま効く。",
          s: [TS23401, IR88],
          r: "台湾のサイトを見るときも、データはいったん東京まで戻ってから出る。",
          c: [
            { id: "pgw-lbo", l: "ローカルブレイクアウト", t: false, ly: "L3", d: "ローミング中のデータを、在圏の網の P-GW（5G では UPF）から現地で直接外へ出す方式。遅延は小さいが、在圏の網の協力が要る。", s: [TS23401, TS23501, IR88], r: "この例では使わない。使えば台湾のサイトへの通信は日本まで戻らずに済む。" },
            { id: "pgw-smf", l: "SMF", t: false, ly: "L3", d: "Session Management Function。5G のコアで PDU セッション（LTE の PDN 接続）を作り、IP アドレスを割り当てる機能。", s: [TS23501], r: "5G の SA 方式のローミングでも、ホームルーティングなら日本の SMF と UPF が出口になる。" },
            { id: "pgw-upf", l: "UPF", t: false, ly: "L3", d: "User Plane Function。5G のコアで利用者のデータを転送する機能。GTP-U のトンネルの終点になる。", s: [TS23501], r: "5G の SA 方式のホームルーティングでは、台湾の UPF と日本の UPF が N9 のトンネルでつながる。" },
          ],
        },
        {
          id: "pgw-alloc", l: "IP アドレスの割り当て", t: false, ly: "L3",
          d: "PDN 接続を作るとき、P-GW が端末の IP アドレス（IPv6 では /64 のプレフィックス）を決めて知らせること。",
          s: [TS23401],
          r: "PDN タイプ IPv4v6 の頼みに、両方のアドレスを用意する。",
          c: [
            { id: "pgw-ipv4", l: "IPv4 アドレス", ly: "L3", ip: 4, v: "10.20.0.5", r: "Create Session Response に入れて、S-GW・MME を通してスマホに知らせる。" },
            { id: "pgw-prefix", l: "/64 のプレフィックス", t: false, ly: "L3", ip: 6, v: "2001:db8:440:1::/64", d: "携帯の網では、IPv6 の PDN 接続ごとに /64 のプレフィックスを1つ割り当て、RA で端末に知らせる。", s: [TS23401], r: "GTP-U のトンネルの中を通る RA で、スマホに知らせる。" },
            { id: "pgw-ra", l: "RA（ルーター広告）", t: false, ly: "L3", ip: 6, d: "IPv6 のルーターが、プレフィックスや自分がデフォルトゲートウェイであることを知らせる ICMPv6 のメッセージ。", s: [RFC(4861, "IPv6 の近隣探索")], r: "台北のスマホから見ると、デフォルトゲートウェイは東京の P-GW。RA もトンネルを通って届く。" },
          ],
        },
        {
          id: "pgw-cgn", l: "CGN", ly: "L4", ip: 4, v: "10.20.0.5:50000 → 203.0.113.20:40001",
          r: "日本の網の出口で、プライベートな送信元を共有のグローバルアドレスに書き換える。",
          c: [
            { id: "pgw-napt", l: "NAPT", ly: "L4", r: "IP とポートの組を変換表に覚え、返事の宛先を元に戻す。" },
            { id: "pgw-natlog", l: "変換の記録", t: false, ly: "L4", d: "CGN が、どの加入者にどのグローバルアドレスとポートをいつ割り当てたかを残す記録。", s: [RFC(6888, "CGN の要件")], r: "サーバーから見た送信元は日本の CGN のアドレス。台北にいても日本の利用者として見える。" },
          ],
        },
        { id: "pgw-sgi", l: "SGi", t: false, ly: "L3", d: "P-GW と外の網（インターネットや会社の網）の間のインタフェース。ここから先はふつうの IP の網になる。", s: [TS23401], r: "東京の P-GW から SGi でインターネットへ出て、メッセージのサーバーに届く。" },
        { id: "pgw-dns", l: "携帯会社の DNS サーバー", t: "DNS サーバー", ly: "L7", v4: "10.20.255.53", v6: "2001:db8:440::53", r: "PCO でスマホに知らせる日本の網の DNS サーバー。ローミング中も問い合わせは東京まで来る。", rel: ["ue-dns"] },
        { id: "pgw-mss", l: "MSS", ly: "L4", v: "例：1380バイトに書き換え", r: "トンネルで大きくなるぶん、P-GW が TCP の SYN の MSS を小さく書き換えて、大きすぎるパケットを防ぐことがある。" },
        { id: "pgw-pcrf", l: "PCRF", t: false, ly: "L7", d: "Policy and Charging Rules Function。LTE で、加入者ごとの QoS と課金の決まりを P-GW に指示する機能。5G では PCF にあたる。", s: [TS23401], r: "ローミング用の料金や速度の決まりを、日本の P-GW に指示する。", c: [{ id: "pgw-qci", l: "QCI", t: false, ly: "L7", v: "9（ふつうのデータ）", d: "QoS Class Identifier。LTE のベアラの扱い（優先度・遅延・損失の目標）を表す番号。", s: [TS23401], r: "メッセージのデータはふつうのデータ用の QCI のデフォルトベアラで運ぶ。" }] },
        {
          id: "pgw-rtt", l: "RTT", ly: "L3", v: "例：台北〜東京の往復で約40ミリ秒",
          r: "ホームルーティングでは、台北のスマホの通信は必ず東京の P-GW を往復する。",
          c: [{ id: "pgw-prop", l: "伝搬遅延", tc: ["ccna"], ly: "L2", v: "光ファイバーで1,000km あたり片道約5ミリ秒", r: "台北と東京の間は直線でも約2,100km。海底ケーブルの道はもっと長い。" }],
        },
      ],
    },

    /* ---------------- 東京：eSIM の配信 ---------------- */
    {
      id: "smdp", l: "SM-DP+", full: "SM-DP+（eSIM のプロファイルの配信サーバー）", zone: "rsp", col: 0, row: 1, icon: "qrcode", t: false,
      d: "Subscription Manager Data Preparation+。携帯会社の注文を受けてプロファイルを作り、暗号化して端末の eUICC へ配るサーバー。GSMA SGP.22 で決められている。",
      s: [SGP22],
      r: "出発前に、日本の携帯会社のプロファイルをスマホへ配った。",
      c: [
        {
          id: "smdp-es9", l: "ES9+", t: false, ly: "TLS", v: "HTTPS（TCP 443）",
          d: "端末の LPA と SM-DP+ の間のインタフェース。HTTPS の上で、相互認証とプロファイルの受け渡しをする。",
          s: [SGP22],
          r: "家の Wi-Fi からインターネットを通って、LPA と SM-DP+ がやり取りした。",
          c: [{ id: "smdp-mutual", l: "相互認証", t: false, ly: "TLS", d: "通信する両方が、お互いを本物か確かめること。eSIM では eUICC と SM-DP+ が GSMA の認証局のもとの証明書で確かめ合う。", s: [SGP22], r: "偽の SM-DP+ からプロファイルを入れられたり、偽の端末に配ったりしないようにする。", c: [
            { id: "smdp-cert", l: "デジタル証明書", tc: ["ap"], ly: "TLS", r: "SM-DP+ と eUICC はそれぞれ証明書を持ち、署名をたどって相手を確かめる。" },
            { id: "smdp-ca", l: "認証局", tc: ["ap"], ly: "TLS", r: "GSMA が決めた認証局（CI）が、SM-DP+ と eUICC の証明書の信頼の出発点になる。" },
            { id: "smdp-pk", l: "公開鍵暗号方式", tc: ["ap"], ly: "TLS", r: "証明書の公開鍵で署名を確かめ、プロファイルを暗号化する鍵を安全に決める。" },
          ] }],
        },
        { id: "smdp-cc", l: "確認コード", t: false, ly: "L7", d: "Confirmation Code。QR コードとは別に渡す番号で、ダウンロードのときに入力させる。QR コードだけ盗まれても使えないようにする。", s: [SGP22], r: "携帯会社によっては、QR コードを読んだあとに入力を求める。" },
        { id: "smdp-match", l: "Matching ID", t: false, ly: "L7", d: "SM-DP+ で、どの注文（プロファイル）を配るかを見分ける番号。アクティベーションコードに入っている。", s: [SGP22], r: "携帯会社の注文と、QR コードを読んだ端末を結び付ける。", rel: ["ue-actcode"] },
        { id: "smdp-bpp", l: "暗号化したプロファイル", t: false, ly: "L7", d: "Bound Profile Package。特定の eUICC だけが開けるよう、その eUICC と決めた鍵で暗号化したプロファイル。", s: [SGP22], r: "途中で盗まれても、ほかの端末には入れられない。", rel: ["ue-eid"] },
      ],
    },

    /* ---------------- 東京：メッセージのサーバー ---------------- */
    {
      id: "msg", l: "メッセージのサーバー", full: "メッセージのサーバー（msg.example.jp）", zone: "dc", col: 0, row: 1, icon: "messages", t: false,
      d: "メッセージアプリの送り手から受け取ったメッセージを保存し、受け手の端末に届けるサーバー。",
      s: [RFC(8446, "TLS 1.3")],
      r: "旅行者のメッセージを受け取り、那覇の家族のスマホへ届ける。",
      c: [
        { id: "msg-addr", l: "サーバーの IP アドレス", t: false, ly: "L3", v4: "192.0.2.50", v6: "2001:db8:50::50", d: "サーバーが外から受け付けるアドレス。DNS の A・AAAA レコードで引かれる。", s: [RFC(791, "IPv4"), RFC(8200, "IPv6")], r: "スマホのパケットの宛先。IPv4 では送信元が日本の CGN のアドレスに見える。" },
        { id: "msg-cert", l: "サーバ証明書", ly: "TLS", r: "msg.example.jp の証明書でスマホに本物と示し、TLS の鍵を決める。" },
        { id: "msg-relay", l: "保存と転送", t: false, ly: "L7", d: "サーバーがメッセージをいったん保存し、受け手がつながったときに送ること。受け手が電波の届かない所にいても失われない。", s: [RFC(8446, "TLS 1.3")], r: "家族のスマホがつながっていれば、すぐ送る。" },
        { id: "msg-push", l: "プッシュ通知", t: false, ly: "L7", d: "サーバーが、端末が張っておいた接続などを使って、端末からの問い合わせを待たずに知らせを届ける仕組み。", s: [{ label: "W3C「Push API」", href: "https://www.w3.org/TR/push-api/" }], r: "家族のスマホのアプリが閉じていても、通知で新しいメッセージを知らせる。" },
      ],
    },

    /* ---------------- 那覇：家族 ---------------- */
    {
      id: "nenb", l: "基地局", full: "那覇の基地局（日本の携帯会社）", zone: "nran", col: 0, row: 1, icon: "building-broadcast-tower", t: "基地局",
      r: "家族のスマホを受け持つ那覇の基地局。家族は旅行者と同じ日本の携帯会社（例）で、ローミングはしていない。",
      c: [
        { id: "nenb-gtpu", l: "GTP-U（国内）", t: false, ly: "L3", d: "国内の利用者のデータも、基地局と S-GW・P-GW の間は GTP-U のトンネルで運ぶ。", s: [TS29281], r: "日本の網の中で、P-GW からのパケットを包んで那覇の基地局まで運ぶ（S-GW は略）。" },
        { id: "nenb-paging", l: "ページング", t: false, ly: "L2", d: "待ち受け中の端末に、データが来たことを知らせて呼び出す手順。", s: [TS23401], r: "家族のスマホが待ち受け中なら、呼び出してからデータを届ける。" },
      ],
    },
    {
      id: "fam", l: "家族のスマホ", full: "家族のスマホ（那覇の家）", zone: "fam", col: 0, row: 1, icon: "device-mobile", t: false,
      d: "旅行者の家族が使う携帯電話。日本の携帯会社の網に、ふつうに（ローミングせず）つながっている。",
      s: [TS23401],
      r: "台北からのメッセージを受け取り、返事を送る。",
      c: [
        { id: "fam-addr", l: "家族のスマホのアドレス", t: false, ly: "L3", v4: "10.20.0.9", v6: "2001:db8:440:9::b", d: "家族のスマホに日本の網が割り当てたアドレス。", s: [TS23401], r: "メッセージのサーバーからの通知はこのアドレスへ届く。" },
        { id: "fam-app", l: "メッセージアプリ（家族）", t: false, ly: "L7", d: "家族のスマホのメッセージアプリ。サーバーとの TLS の接続でメッセージを受け取る。", s: [RFC(8446, "TLS 1.3")], r: "届いたメッセージを表示し、返信を東京のサーバーへ送る。" },
        { id: "fam-rtt", l: "家族の側の遅延", t: false, ly: "L3", d: "家族のスマホからメッセージのサーバーまでの往復の時間。那覇から東京までの海底ケーブルと基幹回線の距離で決まる。", s: [TS23401], r: "家族の側は那覇〜東京の往復だけ。旅行者の側は台北〜東京の往復が加わる。" },
      ],
    },
  ],

  links: [
    ["ue", "tenb"], ["tenb", "vmme"], ["tenb", "vsgw"], ["vmme", "vsgw"], ["vmme", "vedge"],
    ["vedge", "ipx"], ["vsgw", "ipx"], ["ipx", "hss"], ["ipx", "pgw"], ["pgw", "msg"],
    ["pgw", "nenb"], ["nenb", "fam"], ["ue", "smdp"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "出発前、那覇の家の Wi-Fi で、携帯会社から届いた QR コードを読む。LPA がアクティベーションコードから SM-DP+ の名前と Matching ID を取り出す。", path: ["ue", "smdp"], on: ["ue-esim", "ue-lpa", "ue-qr", "ue-actcode", "smdp-match"] },
    { t: "LPA と SM-DP+ が ES9+（HTTPS）で相互認証し、この eUICC だけが開ける暗号化したプロファイルを受け取って入れる。中に IMSI と鍵 K がある。", path: ["smdp", "ue"], on: ["smdp-es9", "smdp-mutual", "smdp-cert", "smdp-bpp", "ue-euicc", "ue-eid", "ue-profile", "ue-imsi", "ue-key"] },
    { t: "台北に着いて機内モードを切る。報知情報の PLMN ID は 466（台湾）で、契約の網 440 は聞こえない。スマホは優先リストにある協定先の台湾の網を選ぶ。", path: ["tenb", "ue"], on: ["tenb-bcast", "ue-roaming", "ue-plmnsel", "ue-mcc", "ue-mnc"] },
    { t: "RRC の接続を作り、NAS でアタッチを頼む。名乗るのは eSIM の IMSI（440 NN …）。5G は NSA 方式なので、制御は LTE の基地局と MME が受け持つ。", path: ["ue", "tenb", "vmme"], on: ["ue-nas", "ue-attach", "ue-imsi", "tenb-nsa", "vmme"] },
    { t: "MME は MCC 440 と MNC から日本の網の契約と見分け、S6a の AIR を Diameter で送る。網の境界の DEA が realm を見て IPX へ渡し、日本の HSS に届く。", path: ["vmme", "vedge", "ipx", "hss"], pk: [
      { seg: ["vmme", "vedge"], sip: "198.51.100.61", dip: "198.51.100.65", "Diameter": "AIR（Command Code 318）", "Origin-Realm": "epc.mnc0NN.mcc466.3gppnetwork.org", "Destination-Realm": "epc.mnc0NN.mcc440.3gppnetwork.org", "User-Name": "440NNXXXXXXXXXX", dport: "3868", note: "台湾の網の中。MME から境界の DEA へ。" },
      { seg: ["vedge", "hss"], sip: "198.51.100.65", dip: "203.0.113.65", "Diameter": "AIR（Command Code 318）", "Origin-Realm": "epc.mnc0NN.mcc466.3gppnetwork.org", "Destination-Realm": "epc.mnc0NN.mcc440.3gppnetwork.org", "User-Name": "440NNXXXXXXXXXX", dport: "3868", note: "DEA が中継し直すので、送信元は DEA になる（中の MME は隠れる）。IPX はルーターとして運ぶだけ。日本側でも DEA を通る（略）。" },
    ], on: ["vmme-route", "vmme-s6a", "vmme-diameter", "vmme-auth", "vedge-dea", "ipx-closed"] },
    { t: "HSS が鍵 K から認証ベクトル（RAND・AUTN・XRES・KASME）を作り、AIA で台湾の MME に返す。鍵 K そのものは日本から出ない。", path: ["hss", "ipx", "vedge", "vmme"], on: ["hss-av", "ue-key", "vmme-auth"] },
    { t: "MME が RAND と AUTN をスマホに送る。USIM は AUTN で本物の網からの要求と確かめ、RES を返す。MME は XRES と比べて一致を確かめる（EPS AKA）。", path: ["vmme", "tenb", "ue", "tenb", "vmme"], on: ["ue-aka", "ue-autn", "ue-chal", "vmme-auth"] },
    { t: "MME が ULR で「この加入者は台湾の網にいる」と登録する。HSS はローミング協定と契約を確かめ、使える APN などを ULA で返す。", path: ["vmme", "vedge", "ipx", "hss", "ipx", "vedge", "vmme"], on: ["vmme-ulr", "hss-sub", "hss-agree"] },
    { t: "データローミングはオン。MME は APN の名前を IPX の DNS で引いて日本の P-GW を選び（ホームルーティング）、S-GW が S8 の GTPv2-C で Create Session Request を送る。", path: ["vmme", "vsgw", "ipx", "pgw"], pk: [
      { seg: ["vmme", "vsgw"], "GTPv2-C": "Create Session Request", sip: "198.51.100.61", dip: "198.51.100.67", dport: "2123", APN: "internet", "PDN タイプ": "IPv4v6", note: "台湾の網の中の S11。MME が S-GW に頼む。" },
      { seg: ["vsgw", "pgw"], "GTPv2-C": "Create Session Request", sip: "198.51.100.68", dip: "203.0.113.88", dport: "2123", APN: "internet", "PDN タイプ": "IPv4v6", "下りの TEID": "0x66000002", note: "S-GW が S8 側のアドレスで P-GW に頼み直す。下りで使う自分の TEID を知らせる。" },
    ], on: ["ue-dataroam", "vmme-gwsel", "vmme-apndns", "ipx-dns", "vsgw-s8", "vsgw-gtpc", "pgw-hr", "ue-apn", "ue-pdntype"] },
    { ip: 4, t: "P-GW が IPv4 アドレス 10.20.0.5 と上りの TEID を決めて応答する。S-GW・MME・基地局を通ってスマホに届き、日本の P-GW までのデフォルトベアラができる。", path: ["pgw", "ipx", "vsgw", "vmme", "tenb", "ue"], on: ["pgw-alloc", "pgw-ipv4", "vsgw-teid", "ue-pdn", "ue-addr", "ue-private"] },
    { ip: 6, t: "P-GW が /64 のプレフィックスとインタフェース ID を決めて応答する。トンネルの中で RA が届き、スマホは 2001:db8:440:1::a を作る。", path: ["pgw", "ipx", "vsgw", "vmme", "tenb", "ue"], on: ["pgw-alloc", "pgw-prefix", "vsgw-teid", "ue-pdn", "ue-addr", "ue-gua"] },
    { ip: 4, t: "メッセージアプリが TLS で東京のサーバーへ送る。基地局が S1-U の GTP-U に包み、S-GW が S8 のトンネルに付け替え、P-GW が包みを外して CGN で送信元を書き換える。", path: ["ue", "tenb", "vsgw", "ipx", "pgw", "msg"], pk: [
      { seg: ["ue", "tenb"], "無線": "LTE／5G NR（暗号化）", sip: "10.20.0.5", dip: "192.0.2.50", ttl: "64", sport: "50000", dport: "443", note: "無線の区間に Ethernet の MAC アドレスはない。" },
      { seg: ["tenb", "vsgw"], "外側の送信元IP": "198.51.100.66", "外側の宛先IP": "198.51.100.67", "外側のポート": "UDP 2152 → 2152", TEID: "0x00660001", sip: "10.20.0.5", dip: "192.0.2.50", ttl: "64", sport: "50000", dport: "443", note: "基地局が外側に IP・UDP・GTP-U を付ける。中のパケットはそのまま。" },
      { seg: ["vsgw", "pgw"], "外側の送信元IP": "198.51.100.68", "外側の宛先IP": "203.0.113.88", "外側のポート": "UDP 2152 → 2152", TEID: "0x44000001", sip: "10.20.0.5", dip: "192.0.2.50", ttl: "64", sport: "50000", dport: "443", note: "S-GW が外側を付け替え、P-GW の TEID にする。IPX を越えて台北から東京へ。中の TTL は減らない。" },
      { seg: ["pgw", "msg"], sip: "203.0.113.20", dip: "192.0.2.50", ttl: "63", sport: "40001", dport: "443", note: "P-GW が包みを外してルーターとして出す（TTL が1減る）。CGN が送信元を書き換える。" },
    ], on: ["ue-app", "ue-tls", "ue-port", "ue-ip4hdr", "tenb-s1u", "tenb-gtpu", "tenb-teid", "vsgw-tunnel", "vsgw-teid", "pgw-hr", "pgw-cgn", "pgw-napt"] },
    { ip: 6, t: "メッセージアプリが TLS で東京のサーバーへ送る。基地局と S-GW が GTP-U のトンネルで運び、P-GW が包みを外してそのまま出す（NAPT はない）。", path: ["ue", "tenb", "vsgw", "ipx", "pgw", "msg"], pk: [
      { seg: ["ue", "tenb"], "無線": "LTE／5G NR（暗号化）", sip: "2001:db8:440:1::a", dip: "2001:db8:50::50", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["tenb", "vsgw"], "外側の送信元IP": "198.51.100.66", "外側の宛先IP": "198.51.100.67", "外側のポート": "UDP 2152 → 2152", TEID: "0x00660001", sip: "2001:db8:440:1::a", dip: "2001:db8:50::50", ttl: "64", sport: "50000", dport: "443", note: "中は IPv6 でも、外側のトンネルは IPv4 の網で運べる。" },
      { seg: ["vsgw", "pgw"], "外側の送信元IP": "198.51.100.68", "外側の宛先IP": "203.0.113.88", "外側のポート": "UDP 2152 → 2152", TEID: "0x44000001", sip: "2001:db8:440:1::a", dip: "2001:db8:50::50", ttl: "64", sport: "50000", dport: "443", note: "S-GW が外側と TEID を付け替える。" },
      { seg: ["pgw", "msg"], sip: "2001:db8:440:1::a", dip: "2001:db8:50::50", ttl: "63", sport: "50000", dport: "443", note: "包みを外してそのまま出す。変わるのはホップリミットだけ。" },
    ], on: ["ue-app", "ue-tls", "ue-port", "ue-ip6hdr", "tenb-s1u", "tenb-gtpu", "tenb-teid", "vsgw-tunnel", "vsgw-teid", "pgw-hr", "ue-gua"] },
    { t: "サーバーが受け取りの返事を返す。逆の道で東京から台北のスマホまで戻る。台北〜東京の往復が毎回入るので、RTT は例で約40ミリ秒。", path: ["msg", "pgw", "ipx", "vsgw", "tenb", "ue"], on: ["msg-cert", "msg-relay", "pgw-rtt", "pgw-prop", "ue-tls"] },
    { t: "サーバーが那覇の家族のスマホへメッセージを届ける。日本の網の中を GTP-U で那覇の基地局まで運び、待ち受け中ならページングで呼び出す。", path: ["msg", "pgw", "nenb", "fam"], pk: [
      { seg: ["msg", "pgw"], sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["203.0.113.20", "2001:db8:440:9::b"], ttl: "64", sport: "443", dport: ["40002", "50100"], note: "IPv4 では家族のスマホも CGN の後ろにいる。届けるのは家族のスマホがサーバーと張っておいた接続の上。" },
      { seg: ["pgw", "nenb"], "外側の送信元IP": "203.0.113.89", "外側の宛先IP": "203.0.113.100", "外側のポート": "UDP 2152 → 2152", TEID: "0x00090002", sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["10.20.0.9", "2001:db8:440:9::b"], ttl: "63", sport: "443", dport: "50100", note: "IPv4 では CGN が宛先を家族のスマホの 10.20.0.9 に戻す。国内でも GTP-U に包んで運ぶ。" },
      { seg: ["nenb", "fam"], "無線": "LTE／5G NR（暗号化）", sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["10.20.0.9", "2001:db8:440:9::b"], ttl: "63", sport: "443", dport: "50100" },
    ], on: ["msg-relay", "nenb-gtpu", "nenb-paging", "fam-addr", "fam-app"] },
    { t: "家族が返信を書く。家族のスマホから那覇の基地局・日本の網を通って東京のサーバーへ。家族の側はローミングがないので、東京までは国内の道だけ。", path: ["fam", "nenb", "pgw", "msg"], on: ["fam-app", "nenb-gtpu", "msg-relay"] },
    { t: "サーバーが返信を旅行者のスマホへ送る。日本の P-GW が宛先からこのスマホの PDN 接続を見つけ、S8 の下りの TEID で台湾の S-GW へ、S-GW が基地局の TEID で台北の基地局へ包み直して届ける。", path: ["msg", "pgw", "ipx", "vsgw", "tenb", "ue"], pk: [
      { seg: ["msg", "pgw"], sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["203.0.113.20", "2001:db8:440:1::a"], ttl: "64", sport: "443", dport: ["40001", "50000"] },
      { seg: ["pgw", "vsgw"], "外側の送信元IP": "203.0.113.88", "外側の宛先IP": "198.51.100.68", "外側のポート": "UDP 2152 → 2152", TEID: "0x66000002", sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["10.20.0.5", "2001:db8:440:1::a"], ttl: "63", sport: "443", dport: "50000", note: "IPv4 では CGN が宛先を 10.20.0.5:50000 に戻す。P-GW が S-GW の下りの TEID で包む。" },
      { seg: ["vsgw", "tenb"], "外側の送信元IP": "198.51.100.67", "外側の宛先IP": "198.51.100.66", "外側のポート": "UDP 2152 → 2152", TEID: "0x00660002", sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["10.20.0.5", "2001:db8:440:1::a"], ttl: "63", sport: "443", dport: "50000", note: "S-GW が基地局の決めた下りの TEID に付け替える。" },
      { seg: ["tenb", "ue"], "無線": "LTE／5G NR（暗号化）", sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["10.20.0.5", "2001:db8:440:1::a"], ttl: "63", sport: "443", dport: "50000" },
    ], on: ["pgw-napt", "vsgw-s8", "vsgw-teid", "vsgw-tunnel", "tenb-gtpu", "ue-app"] },
    { t: "台湾のサイトを開くときも、ホームルーティングでは東京の P-GW まで戻ってから出るので遠回りになる。在圏の網で直接出すのがローカルブレイクアウト。", path: ["ue", "tenb", "vsgw", "ipx", "pgw"], on: ["pgw-hr", "pgw-lbo", "pgw-rtt", "ue-local"] },
    { t: "両方の網が 5G の SA 方式なら、MME の代わりに AMF、HSS の代わりに UDM・AUSF、P-GW の代わりに SMF・UPF が働き、網どうしの制御は SEPP どうしの N32 を通る。", path: ["vmme", "vedge", "ipx", "hss"], on: ["vedge-sepp", "vedge-n32", "hss-udm", "pgw-smf", "ipx-qos", "ipx-bgp", "ipx-grx"] },
    { t: "使った量は台湾の S-GW と日本の P-GW の両方で数え、携帯会社どうしで精算して日本の携帯会社が請求する。現地の SIM や旅行用 eSIM なら台湾の網の料金で、データは台湾で出る。", path: ["ue"], on: ["ue-meter", "vsgw-cdr", "ue-local"] },
  ],

  faults: [
    {
      id: "dataroam-off", l: "データローミングがオフのまま",
      after: 8,
      at: "ue",
      steps: [
        { t: "アタッチと認証は済み、台湾の網に登録できている。画面にはアンテナと網の名前が出て、日本の番号への着信や SMS は受けられる。", path: ["vmme", "tenb", "ue"], on: ["ue-attach", "ue-roaming", "hss-agree"] },
        { t: "ところが端末の設定でデータローミングがオフ。OS は海外の網ではモバイルのデータを流さないので、アプリのパケットは基地局へ出ていかない。", path: ["ue"], on: ["ue-dataroam", "ue-pdn"] },
        { t: "メッセージアプリは送信中のまま止まり、「インターネットに接続されていません」と出る。ホテルの Wi-Fi につなぐと送れる。", path: ["ue"], on: ["ue-app"] },
      ],
      check: "Wi-Fi では送れるのにモバイル回線だけ送れない → 端末の設定（モバイル通信 → データローミング）を見る。APN の設定と、契約が海外のデータ通信に対応しているかも確かめる。",
    },
    {
      id: "roam-denied", l: "協定のない網を選んでしまい、登録を断られる",
      after: 7,
      at: "hss",
      steps: [
        { t: "旅行者が手動の網の選択で、協定のない台湾の網を選んでいた。MME の ULR が日本の HSS に届く。", path: ["vmme", "vedge", "ipx", "hss"], on: ["ue-manual", "vmme-ulr", "hss-agree"] },
        { t: "HSS はこの網からのローミングを許していないので、ULA に DIAMETER_ERROR_ROAMING_NOT_ALLOWED（5004）を入れて返す。", path: ["hss", "ipx", "vedge", "vmme"], on: ["hss-sub", "hss-agree", "vmme-diameter"] },
        { t: "MME がアタッチを拒否する（理由は #11 PLMN not allowed など）。スマホはこの網に登録できず、画面に「圏外」や「緊急通報のみ」と出る。", path: ["vmme", "tenb", "ue"], on: ["ue-attach", "ue-plmnsel"] },
      ],
      check: "設定のネットワーク選択を「自動」に戻し、携帯会社が公開している国・地域ごとの提携事業者の一覧（MCC 466 のどの網か）と見比べる。網の側では HSS の ULA の Result-Code を見る。",
    },
    {
      id: "gtp-mtu", l: "GTP-U の包みで大きすぎ、写真だけ届かない（MTU）",
      after: 14,
      at: "ipx",
      steps: [
        { t: "続いて写真を送る。網が小さい MTU を知らせていなかったので、スマホは 1500 バイトいっぱいのパケットを送る。S-GW が S8 の GTP-U に包むと外側は 1536 バイトになる。", path: ["ue", "tenb", "vsgw"], pk: [
          { seg: ["ue", "tenb"], sip: ["10.20.0.5", "2001:db8:440:1::a"], dip: ["192.0.2.50", "2001:db8:50::50"], "長さ": "1500", sport: "50000", dport: "443" },
          { seg: ["vsgw", "ipx"], "外側の送信元IP": "198.51.100.68", "外側の宛先IP": "203.0.113.88", "外側の長さ": "1536（IPv4 20＋UDP 8＋GTP-U 8 を足す）", TEID: "0x44000001", sip: ["10.20.0.5", "2001:db8:440:1::a"], dip: ["192.0.2.50", "2001:db8:50::50"], "長さ": "1500", note: "中のパケットは 1500 のままでも、包むと外側が回線の MTU を超える。" },
        ], on: ["ue-mtu", "vsgw-tunnel", "tenb-gtpu"] },
        { t: "IPX までの経路の MTU は 1500。大きすぎる外側のパケットは分割が必要になり、途中の機器が断片を通さず捨てる。小さいテキストのパケットは通っていた。", path: ["vsgw", "ipx"], on: ["ipx-closed", "vsgw-s8"] },
        { t: "写真のデータが届かず再送を繰り返す。アプリは文字は送れるのに写真だけ「送信中」のまま、しばらくして「送信できませんでした」と出る。", path: ["ue"], on: ["ue-app", "ue-tls"] },
      ],
      check: "大きさを変えた ping（ping -s 1400 と -s 1472 など）で、どこから落ちるかを見る。網の側では S8 の外側のパケットの断片と MTU を確かめ、P-GW から端末へ小さい MTU を知らせるか、TCP の MSS を書き換える。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    gtpu: {
      title: "GTP-U ヘッダー（S1-U・S8）", src: [TS29281],
      fields: [
        ["バージョン", 3, "1（GTPv1）。"], ["PT", 1, "1 なら GTP（0 は課金用の GTP'）。"], ["予約", 1, "0。"],
        ["E", 1, "拡張ヘッダーがあれば 1。"], ["S", 1, "シーケンス番号の欄を使うなら 1。"], ["PN", 1, "N-PDU 番号の欄を使うなら 1。"],
        ["メッセージタイプ", 8, "利用者のデータを運ぶ G-PDU は 255。"], ["長さ", 16, "最初の8バイトより後ろの長さ（バイト）。"],
        ["TEID", 32, "受け側のトンネルの番号。S8 の上りは日本の P-GW が決めた 0x44000001。"],
        ["シーケンス番号・N-PDU 番号・次の拡張ヘッダーの種類", 32, "E・S・PN のどれかが 1 のときだけ付く欄。"],
        ["中身（T-PDU）", 0, "スマホの IP パケットそのもの。外側は UDP の 2152 番で運ぶ。"],
      ],
    },
    diameter: {
      title: "Diameter のヘッダー（S6a）", src: [RFC(6733, "Diameter"), TS29272],
      fields: [
        ["バージョン", 8, "1。"], ["メッセージ長", 24, "ヘッダーと AVP を合わせた長さ（バイト）。"],
        ["コマンドフラグ", 8, "R（要求なら 1）・P（中継してよい）・E（エラー）・T（再送かもしれない）。"],
        ["コマンドコード", 24, "AIR／AIA は 318、ULR／ULA は 316。"],
        ["アプリケーション ID", 32, "S6a は 16777251。"],
        ["Hop-by-Hop ID", 32, "隣の機器との間で要求と応答を結び付ける番号。中継のたびに付け直す。"],
        ["End-to-End ID", 32, "最初の送り手と最後の受け手の間で、重なった要求を見分ける番号。"],
        ["AVP", 0, "Origin-Realm・Destination-Realm・User-Name（IMSI）・Result-Code などの欄が並ぶ。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。トンネルの中の区間では減らない。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "10.20.0.5（日本の CGN のあとは 203.0.113.20）。"], ["宛先IPアドレス", 32, "192.0.2.50。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。"],
        ["送信元IPアドレス", 128, "2001:db8:440:1::a。"], ["宛先IPアドレス", 128, "2001:db8:50::50。"],
      ],
    },
  },
};
