/*
  シナリオ52：那覇の駐車場の車が、ソフトウェアを無線で更新する（OTA）

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  車の通信ユニット（TCU）が携帯の回線（5G／LTE）で東京の自動車メーカーの OTA センターに MQTT over TLS で
  つなぎっぱなしにし、更新の知らせを受けて、CDN から差分を取り、署名を確かめて、A/B の2面の空いている面に書き、
  止まっているときに切り替え、だめなら元の面に戻すまで。主役は「署名の検証」と「ロールバック」。
  特定の自動車メーカーの名前は出さない。仕組みの例は、車の更新の安全の考え方を公開した Uptane の仕様書
  （Director と Image の2つのリポジトリ、Primary と Secondary の ECU、full／partial verification）に沿う。
  国連の規則は UN R155（サイバーセキュリティ）と UN R156（ソフトウェア更新）。UNECE の原文の PDF は
  ボットに閉じているので、EU 官報に載った同じ規則（OJ L 82、2021年3月9日）で中身を確かめた
  （R156 の 7.2.2.1.1 失敗したら元の版に戻すか安全な状態にする、7.2.2.1.2 電力が足りるときだけ、
  7.2.2.2 事前に利用者に知らせる、7.2.2.3 走行中に危ないなら運転できなくする、など）。
  日本の制度は国土交通省の「特定改造等の許可制度」の報道発表（2020年8月5日、11月23日施行）と、
  車両安全対策検討会の資料（UN-R155・R156 の保安基準への取り込みと適用時期）で確かめた。
  MQTT は OASIS の MQTT 5.0（8883 番は TLS 用として IANA に登録、Keep Alive、Session Expiry Interval）、
  Range と If-Range と 206 は RFC 9110、ファームウェア更新の全体の形は RFC 9019（SUIT のアーキテクチャ）。
  携帯会社のコアネットワーク（UPF と CGN）を大阪に置くのは mobile.mjs・push.mjs と同じ仮の例。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp）を使う。
  携帯の回線で TCU がもらう IPv4 アドレスと、車の中のネットワークのアドレスは私設（10/8・172.16/12）の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const R155 = { label: "UN Regulation No 155（UNECE の規則。サイバーセキュリティと CSMS）EU 官報 OJ L 82, 2021-03-09", href: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:42021X0387" };
const R156 = { label: "UN Regulation No 156（UNECE の規則。ソフトウェア更新と SUMS）EU 官報 OJ L 82, 2021-03-09", href: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:42021X0388" };
const MLIT_TOKUTEI = { label: "国土交通省「自動車の特定改造等の許可制度を本年11月より開始します」（2020年8月5日）", href: "https://www.mlit.go.jp/report/press/jidosha08_hh_003789.html" };
const MLIT_R155 = { label: "国土交通省 車両安全対策検討会 資料3-7「サイバーセキュリティ及びプログラム等改変システムに係る基準（UN-R155 及び UN-R156）」（2020年11月20日）", href: "https://www.mlit.go.jp/jidosha/content/001844079.pdf" };
const UPTANE = { label: "Uptane Standard for Design and Implementation 2.1.0", href: "https://uptane.org/papers/uptane-standard.2.1.0.pdf" };
const MQTT5 = { label: "OASIS「MQTT Version 5.0」", href: "https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html" };
const ISO11898 = { label: "ISO 11898-1:2015（CAN のデータリンク層と物理信号）", href: "https://www.iso.org/standard/63648.html" };
const ISO14229 = { label: "ISO 14229-1:2020（UDS：統一診断サービスのアプリケーション層）", href: "https://www.iso.org/standard/72439.html" };
const ISO15765 = { label: "ISO 15765-2:2024（CAN の上の診断通信：トランスポート層）", href: "https://www.iso.org/standard/84211.html" };
const ISO13400 = { label: "ISO 13400-2:2019（DoIP：IP の上の診断通信）", href: "https://www.iso.org/standard/74785.html" };
const IEEE8023BW = { label: "IEEE 802.3bw（100BASE-T1）作業部会", href: "https://www.ieee802.org/3/bw/" };
const TS23501 = { label: "3GPP TS 23.501（5G システムの構成）V16.6.0", href: "https://www.etsi.org/deliver/etsi_ts/123500_123599/123501/16.06.00_60/ts_123501v160600p.pdf" };
const TS33501 = { label: "3GPP TS 33.501（5G システムのセキュリティ）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/133500_133599/133501/16.03.00_60/ts_133501v160300p.pdf" };
const TS29281 = { label: "3GPP TS 29.281（GTP-U）V16.1.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129281/16.01.00_60/ts_129281v160100p.pdf" };

export default {
  id: "ota",
  order: 52,
  title: "那覇の駐車場の車が、ソフトウェアを無線で更新する（OTA）",
  lead: "駐車場に止めた車の通信ユニットが東京の自動車メーカーの OTA センターとつながったまま待ち、更新の知らせを受けて CDN から差分を取り、署名を確かめて空いている面に書き込み、止まっているあいだに切り替えるまで。失敗したら元の面に戻す。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "car", label: "駐車場の車（車の中のネットワーク）", place: "okinawa", line: 0 },
    { id: "ran", label: "基地局", place: "okinawa", line: 0 },
    { id: "carrier", label: "携帯会社のコアネットワーク（出口）", place: "osaka", line: 0 },
    { id: "net", label: "インターネット（IX）と CDN", place: "tokyo", line: 0 },
    { id: "oem", label: "自動車メーカーの OTA センター（データセンター）", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（車は那覇の駐車場、携帯会社の出口は大阪、IX・CDN・OTA センターは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "駐車場の車と基地局", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "osaka", label: "大阪", sub: "携帯会社の出口（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・CDN・自動車メーカーの OTA センター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所をまたぐつながりの道。基地局から大阪の出口へは海底ケーブルと基幹回線、大阪から東京へは基幹回線
    routes: [
      { from: "okinawa", to: "osaka", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69]] },
      { from: "osaka", to: "tokyo", pts: [[135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 駐車場の車と基地局の間の電波（位置は仮の例）
    lines: [{ l: "5G／LTE の電波", kind: "radio", pts: [[127.68, 26.21], [127.7, 26.23], [127.72, 26.25]] }],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    R155, R156, MLIT_TOKUTEI, MLIT_R155, UPTANE, RFC(9019, "SUIT：IoT 機器のファームウェア更新のアーキテクチャ"), RFC(9124, "SUIT のマニフェストの情報モデル"),
    MQTT5, RFC(9110, "HTTP の意味（Range・If-Range・206）"), RFC(9111, "HTTP のキャッシュ"), RFC(8446, "TLS 1.3"), RFC(5280, "X.509 証明書と CRL"), RFC(6960, "OCSP"),
    RFC(6234, "SHA-2"), RFC(6979, "決定的な ECDSA"), RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(4861, "IPv6 の近隣探索"),
    RFC(6888, "CGN の要件"), RFC(5382, "NAT の振る舞いの要件（TCP）"), RFC(4271, "BGP-4"),
    ISO11898, ISO15765, ISO14229, ISO13400, IEEE8023BW, TS23501, TS33501, TS29281,
  ],
  devices: [
    /* ---------------- 車の中 ---------------- */
    {
      id: "adas", l: "運転支援ECU", full: "運転支援の ECU（車載 Ethernet の先）", zone: "car", col: 0, row: 0, icon: "cpu", t: false,
      d: "ECU（電子制御ユニット）は、車の中の機能ごとに置く小さなコンピューター。運転支援の ECU はカメラやレーダーの情報から車線の維持や自動ブレーキを助ける。",
      s: [UPTANE],
      r: "今回の更新の主な相手（v1.2.0 → v1.3.0）。中身が大きいので車載 Ethernet でつながり、A/B の2面を持つ。",
      c: [
        {
          id: "adas-fw", l: "ファームウェア", ly: "L7", v: "v1.2.0 → v1.3.0", r: "ECU のフラッシュメモリに入っているソフトウェア。これを丸ごと新しい版に入れ替える。",
          c: [
            { id: "adas-secupdate", l: "ファームウェアのセキュアアップデート", ly: "TLS", r: "署名を確かめた正規の版だけを書き、古い版へは戻させない。このシナリオ全体がその実例。", rel: ["tcu-rbattack"] },
            { id: "adas-dtc", l: "故障コード（DTC）", t: false, ly: "L7", d: "ECU が見つけた異常を、決まった番号で記録したもの。診断機から UDS の ReadDTCInformation（0x19）で読み出す。", s: [ISO14229], r: "更新の失敗や起動のやり直しも、故障コードとして残る。" },
          ],
        },
        {
          id: "adas-ab", l: "A/Bの2面", full: "A/B の2面（2つの領域）", t: false, ly: "L7",
          d: "同じ大きさの書き込み先を2つ持ち、片方で動かしながらもう片方に新しい版を書く方式。切り替えに失敗しても古い面が残っているので戻せる。",
          s: [RFC(9019, "SUIT のアーキテクチャ（4章 失敗したときの戻し方）")],
          r: "運転中でも空いている面になら書き込める。切り替えは止まっているときだけにする。",
          c: [
            { id: "adas-slota", l: "A面（使っている面）", t: false, ly: "L7", v: "v1.2.0", d: "いま起動している版が入っている領域。更新のあいだもここで動き続ける。", s: [RFC(9019, "SUIT のアーキテクチャ")], r: "書き込みのあいだも運転支援はこの面で動く。失敗したときの戻り先。" },
            { id: "adas-slotb", l: "B面（使っていない面）", t: false, ly: "L7", v: "v1.3.0 を書き込む", d: "いま使っていない予備の領域。新しい版はここに書き、確かめてから起動する面を切り替える。", s: [RFC(9019, "SUIT のアーキテクチャ")], r: "差分を A 面の中身に当てて、v1.3.0 の完全な姿を B 面に作る。", c: [{ id: "adas-flash", l: "フラッシュメモリ", ly: "L7", r: "電源を切っても消えない書き込み先。ブロック単位で消してから書くので、書き込みには時間がかかる。" }] },
          ],
        },
        {
          id: "adas-delta", l: "差分の更新", t: false, ly: "L7", v: "差分 180MiB（全体なら約 1.2GiB）",
          d: "新しい版を丸ごと送らず、古い版との違いだけを送り、受け手が古い版に当てて新しい版を組み立てる方式。通信の量と時間を減らせる。",
          s: [UPTANE],
          r: "携帯の回線の量を減らす。組み立てた結果のハッシュが、署名された値と合うかを最後に確かめる。",
        },
        {
          id: "adas-partial", l: "部分検証", full: "partial verification（Secondary の検証）", t: false, ly: "TLS",
          d: "Uptane で、小さな ECU（Secondary）が最低限行う検証。Director の Targets メタデータの署名を確かめ、自分宛ての版のハッシュと長さを照らし合わせる。",
          s: [UPTANE],
          r: "TCU（Primary）を信じきらず、ECU 自身も署名と自分の ECU の識別子を確かめてから書き込む。",
          rel: ["tcu-full", "dir-targets"],
        },
        {
          id: "adas-boot", l: "ブートローダ", ly: "L7",
          r: "電源を入れたとき最初に動き、A と B のどちらの面から起動するかを決める。切り替えとロールバックの要。",
          c: [
            {
              id: "adas-secboot", l: "セキュアブート", t: false, ly: "TLS",
              d: "起動するプログラムの署名を、機器に組み込んだ公開鍵で起動の前に確かめ、正しいものだけを動かす仕組み。",
              s: [RFC(9019, "SUIT のアーキテクチャ（4章）")],
              r: "B 面の中身が書き込みのあとに変わっていないかを、起動の直前にもう一度確かめる。",
            },
            { id: "adas-wdt", l: "ウォッチドッグタイマ", ly: "L7", r: "新しい版が止まったまま応答しないと、時間切れでリセットがかかる。起動の失敗を見つける見張り役。", c: [{ id: "adas-selftest", l: "起動後の自己診断", t: false, ly: "L7", d: "新しい版で起動したあと、正しく動くかを ECU 自身が確かめてから更新の成功とする手順。だめなら元の版に戻すか安全な状態にする。", s: [RFC(9019, "SUIT のアーキテクチャ（4章 回復の考え方）"), R156], r: "確定するまでは、次の起動で元の面に戻れる状態を残しておく。" }] },
            {
              id: "adas-rollback", l: "ロールバック", tc: ["ccna"], ly: "L7",
              r: "新しい面で決めた回数起動できなければ、ブートローダが元の A 面に戻す。UN R156 は、失敗したら元の版に戻すか安全な状態にすることを求める。",
              rel: ["adas-slota", "dir-r156"],
            },
          ],
        },
      ],
    },
    {
      id: "body", l: "ボディECU", full: "ボディの ECU（ドア・ライト。CAN の先）", zone: "car", col: 0, row: 1, icon: "cpu", t: false,
      d: "ドアの鍵・ライト・ワイパーなど車体の機能を受け持つ ECU。小さなマイコンで、CAN でつながることが多い。",
      s: [ISO11898],
      r: "今回は小さな修正（v3.4 → v3.5）だけ。A/B を持たないので、書き込みのあいだは機能が止まる。",
      c: [
        {
          id: "body-uds", l: "UDS", full: "UDS（統一診断サービス）", t: false, ly: "L7",
          d: "車の診断と書き換えのためのコマンドの決まり（ISO 14229）。診断する側が要求を送り、ECU が応答を返す。",
          s: [ISO14229],
          r: "ゲートウェイ ECU が UDS で書き込みを指示する。工場や整備工場の診断機と同じやり方を、車の中から使う。",
          c: [
            { id: "body-34", l: "RequestDownload（0x34）", t: false, ly: "L7", d: "これから書き込むデータの置き場所と大きさを ECU に伝え、受け入れの準備をさせる UDS の要求。", s: [ISO14229], r: "肯定の応答は 0x74。ここから書き込みが始まる。" },
            { id: "body-37", l: "RequestTransferExit（0x37）", t: false, ly: "L7", d: "データの転送の終わりを ECU に伝える UDS の要求。ECU は受け取った内容を確かめて応答する。", s: [ISO14229], r: "これのあと、ECU が書いた中身のチェックサムや署名を確かめる。" },
            { id: "body-36", l: "TransferData（0x36）", t: false, ly: "L7", d: "データを順番の番号を付けて少しずつ送る UDS の要求。最後に RequestTransferExit（0x37）で締める。", s: [ISO14229], r: "CAN の8バイトずつに分けて、何千回もくり返す。" },
          ],
        },
        { id: "body-canid", l: "CAN ID", t: false, ly: "L2", v: "要求 0x7E3／応答 0x7EB（例）", d: "CAN のフレームの先頭にある識別子。宛先ではなく中身の種類を表し、値が小さいほど優先される。", s: [ISO11898], r: "このボディ ECU への診断の要求と応答に決めた番号。" },
        { id: "body-failsafe", l: "フェールセーフ", ly: "L7", r: "書き込みの途中で電源が切れても、ブートローダの領域は消さずに残し、次の起動で書き込みを待つ状態に戻る。" },
      ],
    },
    {
      id: "cgw", l: "ゲートウェイECU", full: "セントラルゲートウェイ ECU", zone: "car", col: 1, row: 1, icon: "binary-tree-2", t: "ゲートウェイ",
      r: "車の中のネットワークの交差点。CAN と車載 Ethernet をつなぎ、外につながる TCU と、走る・止まるに関わる ECU の間を仕切る。",
      c: [
        {
          id: "cgw-eth", l: "車載Ethernet", full: "車載 Ethernet（100BASE-T1）", t: false, ly: "L2", v: "100Mbit/s（より対線1対）",
          d: "車の中で使う Ethernet。100BASE-T1 は1対のより対線で 100Mbit/s の全二重を送れ、配線を軽くできる。",
          s: [IEEE8023BW],
          r: "TCU・ゲートウェイ・運転支援 ECU の間をつなぐ。大きな更新データはこちらで運ぶ。",
          c: [
            { id: "cgw-frame", l: "イーサネット", ly: "L2", r: "フレームの形はふつうの Ethernet と同じ。宛先 MAC は次の機器の MAC になる。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "cgw-vlan", l: "VLAN", ly: "L2", v: "VLAN 10（TCU）／VLAN 20（運転支援）", r: "外につながる TCU と運転支援の ECU を別の VLAN に分け、ゲートウェイを通らないと行き来できないようにする。" },
          ],
        },
        {
          id: "cgw-can", l: "CAN", ly: "L2", v: "500kbit/s（例）",
          r: "ボディ ECU などとつなぐバス。1回に8バイトしか送れないので、更新は細かく分けて送る。",
          c: [
            { id: "cgw-canframe", l: "CANのデータフレーム", t: false, ly: "L2", d: "CAN で送る1つの単位。識別子・データの長さ（DLC）・最大8バイトのデータ・CRC などからなる。", s: [ISO11898], r: "宛先のアドレスはなく、ID で中身を表して全員に流す。", c: [{ id: "hdr-can", hdr: "can" }] },
            { id: "cgw-isotp", l: "ISO-TP", t: false, ly: "L4", d: "CAN の8バイトの枠に入らない長いメッセージを、最初のフレーム・続きのフレームに分けて送り、受け手で組み立てる決まり（ISO 15765-2）。", s: [ISO15765], r: "UDS の TransferData を CAN のフレームの列に分けて運ぶ。" },
          ],
        },
        {
          id: "cgw-doip", l: "DoIP", t: false, ly: "L4", v: "TCP 13400",
          d: "UDS の診断のメッセージを、CAN ではなく IP（TCP・UDP）で運ぶ決まり（ISO 13400-2）。",
          s: [ISO13400],
          r: "TCU から運転支援 ECU へ、UDS の書き込みを車載 Ethernet で送る。",
        },
        { id: "cgw-dgw", l: "デフォルトゲートウェイ", ly: "L3", v: "172.16.10.1", r: "TCU から見た、運転支援 ECU のいる別の VLAN への出口。" },
        { id: "cgw-allow", l: "許可リスト", ly: "L4", v: "TCU → 運転支援 ECU の TCP 13400 だけ許可", r: "外につながる TCU が乗っ取られても、ほかの ECU へ勝手に送れないよう、決めた通信だけを通す。" },
        { id: "cgw-ids", l: "IDS", full: "車載 IDS（侵入の検知）", ly: "L2", r: "CAN や車載 Ethernet に、ふだんと違う ID や頻度のフレームが流れたら記録し、メーカーに知らせる。UN R155 の攻撃の見張りの一部。", rel: ["dir-csms"] },
        { id: "cgw-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "VLAN 10 から VLAN 20 へルーティングするので、TTL を1減らし MAC を付け替える。" },
      ],
    },
    {
      id: "tcu", l: "TCU", full: "TCU（車の通信ユニット、OTA の Primary）", zone: "car", col: 2, row: 1, icon: "car", t: false,
      d: "Telematics Control Unit。車載の SIM と携帯の無線を持ち、車を外のネットワークにつなぐ ECU。",
      s: [UPTANE, TS23501],
      r: "このシナリオの出発点。駐車中も弱い電力で待ち受け、OTA センターとの接続を保ち、更新データを取ってきて確かめ、ほかの ECU に配る。",
      c: [
        {
          id: "tcu-wan", l: "コネクテッドカー", ly: "L2",
          r: "車が携帯の回線で常にネットにつながっているので、販売店に行かなくても更新を受け取れる。",
          c: [
            {
              id: "tcu-esim", l: "eSIM", ly: "L2", r: "車の基板に組み込まれた SIM。部品を取り替えずに、契約の情報を通信で書き込む。",
              c: [
                {
                  id: "tcu-aka", l: "SIMの認証", full: "SIM の鍵による網との相互認証", t: false, ly: "L2",
                  d: "SIM の中の秘密の鍵を使って、端末と携帯会社の網が互いに相手を確かめる手順。5G では 5G AKA または EAP-AKA'、LTE では EPS AKA。",
                  s: [TS33501],
                  r: "電波につなぐと最初に行う。これが通らないと IP アドレスはもらえない。",
                },
              ],
            },
            { id: "tcu-5g", l: "5G", ly: "L2", r: "広く速い回線。大きな更新データのダウンロードで速さが効く。" },
            { id: "tcu-lte", l: "LTE", ly: "L2", r: "5G の電波が弱い地下や屋内の駐車場では LTE で通信を続ける。", c: [{ id: "tcu-fallback", l: "フォールバック", ly: "L2", r: "5G がつかめないと LTE に切り替えて通信を続ける。遅くなるだけで、更新の手順は変わらない。" }] },
          ],
        },
        {
          id: "tcu-ip", l: "IP アドレス", ly: "L3", v4: "10.64.12.34", v6: "2001:db8:5a00:12::1",
          r: "PDU セッションを作ると携帯会社から割り当てられる。IPv4 は私設、IPv6 はそのままインターネットで通じる。",
          rel: ["upf-pdu"],
          c: [
            { id: "tcu-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.64.12.34", r: "携帯会社の中だけのアドレス。外へ出るときは CGN がグローバルアドレスに書き換える。", rel: ["upf-cgn"], c: [{ id: "tcu-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 10.64.12.34 は CGN で 203.0.113.70 に変わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] }] },
            { id: "tcu-dual", l: "デュアルスタック", ly: "L3", r: "TCU は IPv4 と IPv6 の両方を持ち、相手が IPv6 に対応していれば CGN を通らない IPv6 を使う。" },
            { id: "tcu-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:5a00:12::/64 ＋ ::1", r: "携帯会社が RA で配った /64 のプレフィックスに、自分のインタフェース ID を付けてアドレスを作る。", c: [{ id: "tcu-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:5a00:12::1 のまま、端から端まで変わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] }] },
          ],
        },
        {
          id: "tcu-mqtt", l: "MQTT", ly: "L7", v: "mqtt.ota.example.jp:8883",
          r: "OTA センターのブローカーと MQTT 5.0 でつながったまま待つ。車から問い合わせなくても、更新の知らせが押し込まれて届く。",
          rel: ["broker"],
          c: [
            { id: "tcu-pubsub", l: "パブリッシュ/サブスクライブ型", ly: "L7", r: "車は自分宛てのトピックを購読（サブスクライブ）しておく。メーカー側はそのトピックに知らせを出す（パブリッシュ）だけでよい。", c: [{ id: "tcu-topic", l: "トピック", t: false, ly: "L7", v: "vehicles/car-0001/ota", d: "MQTT でメッセージに付ける宛名のような文字列。/ で階層に区切り、購読した人だけに届く。", s: [MQTT5], r: "車ごとに別のトピックにして、ほかの車の知らせは受け取れないようにする。" }] },
            { id: "tcu-qos1", l: "MQTTのQoS 1", t: false, ly: "L7", d: "MQTT の届け方の段階の1つ。受け手が PUBACK を返すまで送り手が送り直すので、少なくとも1回は届く。", s: [MQTT5], r: "更新の知らせは落としたくないので QoS 1 にする。2回届いても困らないよう、知らせには版の番号を入れる。", c: [{ id: "tcu-puback", l: "PUBACK", t: false, ly: "L7", d: "MQTT の QoS 1 の PUBLISH を受け取ったことを、パケット識別子を付けて返すパケット。", s: [MQTT5], r: "これが返るまで、ブローカーは知らせを送り直す。" }] },
            { id: "tcu-keepalive", l: "キープアライブ", ly: "L7", v: "Keep Alive 240秒（例）", r: "何も送るものがなくても PINGREQ を送り、ブローカーと CGN の両方に「まだ生きている」と示す。", c: [{ id: "tcu-pingreq", l: "PINGREQ", t: false, ly: "L7", d: "MQTT で、クライアントが接続の生存を示すために送る小さなパケット。ブローカーは PINGRESP を返す。", s: [MQTT5], r: "Keep Alive の時間の 1.5 倍のあいだ何も届かないと、ブローカーは接続を切る。" }] },
            { id: "tcu-port", l: "ウェルノウンポート", ly: "L4", v: "TCP 8883（MQTT over TLS）", r: "8883 番は MQTT over TLS 用として IANA に登録されている。暗号化しない MQTT は 1883 番。", c: [{ id: "tcu-tcp", l: "3ウェイハンドシェイク", ly: "L4", r: "TLS の前に、TCP の SYN → SYN/ACK → ACK で接続を作る。", c: [{ id: "hdr-tcp", hdr: "tcp" }] }] },
          ],
        },
        {
          id: "tcu-cert", l: "クライアント証明書", ly: "TLS", v: "CN=car-0001（例）、メーカーの車両用 CA が発行",
          r: "TLS で車の側も証明書を出し、ブローカーに「本物のこの車だ」と示す（相互認証）。パスワードを車に置かずに済む。",
          rel: ["broker-mtls"],
          c: [
            { id: "tcu-keys", l: "秘密鍵と公開鍵", ly: "TLS", r: "車の秘密鍵で CertificateVerify に署名し、ブローカーは証明書の中の公開鍵で確かめる。", c: [{ id: "tcu-hsm", l: "HSM", ly: "TLS", r: "車の秘密鍵は TCU の中の耐タンパな暗号チップに閉じ込め、外へ取り出せないようにする。" }] },
            { id: "tcu-pki", l: "PKI", ly: "TLS", r: "メーカーの車両用 CA を頂点に、工場で1台ずつ証明書を発行する。部品を替えたら発行し直す。" },
            { id: "tcu-tls13", l: "TLS 1.3", ly: "TLS", r: "ブローカーが CertificateRequest を送ると、車は Certificate と CertificateVerify を返す。" },
          ],
        },
        {
          id: "tcu-https", l: "HTTPS", ly: "L7", v: "https://dl.ota.example.jp/adas/1.2.0-1.3.0.delta",
          r: "更新データの本体は MQTT ではなく、CDN から HTTPS で取ってくる。大きなファイルは CDN の得意分野。",
          rel: ["cdn"],
          c: [
            {
              id: "tcu-range", l: "Rangeリクエスト", full: "Range リクエスト（範囲を指定した GET）", t: false, ly: "L7", v: "Range: bytes=125829120-",
              d: "ファイルの一部の範囲だけを求める HTTP の要求。途中で切れたダウンロードを、続きのバイトから再開できる。",
              s: [RFC(9110, "HTTP の意味（14章 Range）")],
              r: "180MiB のうち 120MiB まで受け取ったところで切れたので、続きの 125829120 バイト目からだけ頼む。",
              c: [
                { id: "tcu-ifrange", l: "If-Range", t: false, ly: "L7", v: "If-Range: \"d41a-1.3.0\"", d: "Range と一緒に送る条件。ファイルが前と同じ（ETag が同じ）ときだけ続きを返し、変わっていたら全体を返させる。", s: [RFC(9110, "HTTP の意味（13.1.5 If-Range）")], r: "途中でファイルが差し替わっていたら、古い前半と新しい後半がつながってしまう。それを防ぐ。", rel: ["cdn-etag"] },
                { id: "tcu-206", l: "206 Partial Content", t: false, ly: "L7", v: "Content-Range: bytes 125829120-188743679/188743680", d: "求められた範囲だけを返したことを表す HTTP のステータスコード。Content-Range でどこからどこまでかを示す。", s: [RFC(9110, "HTTP の意味（15.3.7 206）")], r: "残りの 60MiB だけが届き、前半とつないで1つのファイルにする。" },
              ],
            },
          ],
        },
        {
          id: "tcu-sig", l: "デジタル署名", ly: "TLS",
          r: "更新データそのものではなく、そのハッシュと長さを並べたメタデータにメーカーが署名する。車は組み込みの公開鍵で確かめる。",
          rel: ["img-codesign"],
          c: [
            { id: "tcu-sha", l: "SHA-256", ly: "TLS", v: "3b7f…c2e9（例）", r: "取ってきた差分のハッシュを自分で計算し、署名されたメタデータの値と1ビットでも違えば捨てる。", c: [{ id: "tcu-hash", l: "ハッシュ関数", ly: "TLS", r: "180MiB の差分から 256 ビットの値を作る。中身が少しでも違えば、まったく違う値になる。" }] },
            { id: "tcu-integrity", l: "完全性", ly: "TLS", r: "CDN や回線の途中で壊れたり書き換えられたりしていないことを、ハッシュの一致で確かめる。" },
            { id: "tcu-ecdsa", l: "ECDSA", ly: "TLS", r: "メタデータの署名の方式の例。鍵が短く計算も軽いので、車の小さなチップでも確かめやすい。" },
            { id: "tcu-anchor", l: "トラストアンカー", ly: "TLS", v: "Root メタデータ（工場で書き込み）", r: "工場で書き込んだ Root の公開鍵から、Timestamp → Snapshot → Targets と署名をたどる。" },
          ],
        },
        {
          id: "tcu-full", l: "完全な検証", full: "full verification（Primary の検証）", t: false, ly: "TLS",
          d: "Uptane で、Primary の ECU が行う検証。Director と Image の両方のリポジトリのメタデータの署名を確かめ、両者の Targets（ハッシュと長さ）が一致することを確かめる。",
          s: [UPTANE],
          r: "どちらか片方の鍵が盗まれても、もう片方と合わない更新は受け付けない。Uptane の考え方の中心。",
          rel: ["dir-targets", "img-roles"],
          c: [
            { id: "tcu-rbattack", l: "ロールバック攻撃", t: false, ly: "TLS", d: "かつて正しく署名された古い版を送り付け、ECU を脆弱な版に戻させる攻撃。版の番号や release counter が下がる更新を拒んで防ぐ。", s: [UPTANE], r: "署名が正しくても、いまの v1.2.0 より古い版なら書き込まない。" },
            { id: "tcu-freeze", l: "フリーズ攻撃", t: false, ly: "TLS", d: "正しく署名された古いメタデータを送り続け、新しい更新があることを車に気づかせない攻撃。メタデータの有効期限で防ぐ。", s: [UPTANE], r: "どのメタデータにも有効期限があり、期限の切れたものは受け付けないので、古いものを送られ続ければ気づける。", c: [{ id: "tcu-time", l: "安全な時刻", t: false, ly: "TLS", d: "メタデータの有効期限を判断するために ECU が信頼できる時刻。Uptane は、ECU が時刻を安全に知る方法を持つことを求める。", s: [UPTANE], r: "時計が狂うと、期限切れを見逃したり、正しいメタデータを期限切れと誤ったりする。" }] },
          ],
        },
        {
          id: "tcu-precond", l: "更新の前提条件", t: false, ly: "L7", v: "駐車中・イグニッション OFF・電池の残りが十分",
          d: "更新を実行してよいかを車が確かめる条件。UN R156 は、条件を満たしてから実行することと、戻すのに要る分まで含めて電力が足りるときだけ実行することを求める。",
          s: [R156],
          r: "条件がそろうまで書き込みや切り替えを待つ。走り出しそうなら始めない。",
          rel: ["dir-r156"],
          c: [
            { id: "tcu-notice", l: "利用者への事前の知らせ", t: false, ly: "L7", d: "更新の前に、目的・変わる機能・かかる時間・使えなくなる機能・注意を利用者に示すこと。UN R156 が求める。", s: [R156], r: "車の画面とアプリに出し、利用者が同意してから進める。", c: [{ id: "tcu-hmi", l: "車載情報機器", ly: "L7", r: "カーナビの画面に、更新の知らせと結果を出す。" }] },
            { id: "tcu-nodrive", l: "更新中の走行の禁止", t: false, ly: "L7", d: "走りながらの更新が安全でないとき、更新のあいだ車を運転できなくし、更新を妨げる機能も使えなくすること。UN R156 が求める。", s: [R156], r: "切り替えのあいだはエンジン（モーター）が掛からないようにする。" },
          ],
        },
      ],
    },

    /* ---------------- 基地局 ---------------- */
    {
      id: "bs", l: "基地局", full: "5G／LTE の基地局（gNB／eNB）", zone: "ran", col: 0, row: 1, icon: "antenna", t: "基地局",
      r: "車の TCU と電波でやり取りし、受け取った IP パケットを GTP-U で包んで携帯会社のコアネットワークへ送る。",
      c: [
        { id: "bs-radio", l: "無線区間の暗号化", t: false, ly: "L2", d: "端末と基地局の間の電波の上で、SIM の認証で作った鍵からデータを暗号化し、改ざんを見つける仕組み。", s: [TS33501], r: "電波の上も守られるが、基地局から先は TLS と署名で守る。" },
        {
          id: "bs-gtpu", l: "GTP-U", t: false, ly: "L4", v: "UDP 2152",
          d: "携帯会社の網の中で、端末の IP パケットを丸ごと UDP に包んで基地局と UPF の間を運ぶプロトコル。",
          s: [TS29281],
          r: "車の IP パケットの外側に、基地局と UPF の間の IP・UDP・GTP-U のヘッダーを付ける。",
          c: [
            { id: "bs-tunnel", l: "トンネリング", ly: "L3", r: "外側の宛先は UPF の 10.200.2.1。中の車のパケットは、包みを外すまで書き換わらない。" },
            {
              id: "bs-teid", l: "TEID", t: false, ly: "L4", v: "上り 0x0000B001／下り 0x0000C001",
              d: "GTP-U のトンネルの番号。受け手が決め、どの端末のどのセッションのパケットかを見分ける。",
              s: [TS29281],
              r: "UPF は TEID を見て、これが car-0001 の TCU のセッションだと分かる。",
              c: [{ id: "hdr-gtpu", hdr: "gtpu" }],
            },
          ],
        },
      ],
    },

    /* ---------------- 携帯会社のコアネットワーク ---------------- */
    {
      id: "upf", l: "UPF／CGN", full: "携帯会社の出口（UPF と CGN）", zone: "carrier", col: 0, row: 1, icon: "arrows-exchange", t: false,
      d: "UPF は 5G のコアネットワークで端末のデータを転送する機能。ここでは、IPv4 のアドレスを書き換える CGN も同じ出口に置いた例で描く。",
      s: [TS23501, RFC(6888, "CGN の要件")],
      r: "基地局からの GTP-U の包みを外してインターネットへ出す。IPv4 は CGN で送信元を書き換え、IPv6 はそのまま通す。",
      c: [
        { id: "upf-n3", l: "GTP-Uの終端", t: false, ly: "L3", v: "10.200.2.1", d: "基地局からの GTP-U のトンネルの、UPF 側の端。TEID でセッションを見分けて包みを外す。", s: [TS23501, TS29281], r: "外側のヘッダーを外すと、車の IP パケットが現れる。" },
        {
          id: "upf-pdu", l: "PDUセッション", t: false, ly: "L3", v: "DNN：車両向けの専用の名前（例）",
          d: "5G で、端末と外のデータネットワークの間に作るデータの通り道。作るときに端末の IP アドレスが決まる。LTE の PDN 接続にあたる。",
          s: [TS23501],
          r: "車両向けの DNN（APN）を使い、TCU の通信を一般のスマホと分けて扱う例が多い。",
        },
        {
          id: "upf-cgn", l: "CGN", ly: "L4", ip: 4, v: "10.64.12.34:50123 ⇔ 203.0.113.70:40123",
          r: "たくさんの車やスマホで少ないグローバル IPv4 アドレスを分け合う。対応を変換表に覚え、返りのパケットを元に戻す。",
          c: [
            { id: "upf-napt", l: "NAPT", ly: "L4", r: "CGN はアドレスとポートの両方を書き換える NAPT。1つのグローバル IPv4 アドレスを、ポートで何台もの車に分ける。", c: [{ id: "upf-ports", l: "ポートの割り当て", t: false, ly: "L4", v: "203.0.113.70 の 40000〜40999（例）", d: "CGN が端末ごとに使ってよい外側のポート番号の範囲を決めること。使い切ると新しい接続が作れない。", s: [RFC(6888, "CGN の要件")], r: "MQTT・Director・CDN と接続ごとに別のポートを使うので、車1台で何個か消費する。" }] },
            { id: "upf-timeout", l: "変換表の保持時間", t: false, ly: "L4", d: "NAT が、何も流れない接続の対応を覚えておく時間。過ぎると対応を消し、外からの返りのパケットは届かなくなる。", s: [RFC(5382, "NAT の振る舞いの要件（TCP）"), RFC(6888, "CGN の要件")], r: "MQTT のキープアライブの間隔は、これより短くしないと知らせが届かなくなる。", rel: ["tcu-keepalive"] },
          ],
        },
        { id: "upf-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:5a00:12::1", r: "IPv6 では TCU 自身がインターネットで通じるアドレスを持つので、CGN を通らず書き換えもない。" },
        { id: "upf-hop", l: "ホップリミット", ly: "L3", v: "64 → 63", r: "UPF は包みを外したあと、ルーターとして中のパケットの TTL（IPv6 はホップリミット）を1減らす。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "ix", l: "BGPルーター", full: "インターネットのルーター（IX でつなぐ）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "携帯会社の網と、CDN やメーカーのデータセンターの網を IX でつなぎ、BGP で選んだ経路で運ぶ。",
      c: [
        {
          id: "ix-ix", l: "IX", t: false, ly: "L3",
          d: "Internet Exchange。たくさんの事業者のネットワークが1か所でつながり、互いのトラフィックを直接受け渡す場所。",
          s: [{ label: "インターネットマルチフィード「JPNAP」", href: "https://www.mfeed.ad.jp/" }],
          r: "大手町の IX で、携帯会社から CDN と OTA センターの網へ渡す。",
        },
        { id: "ix-ttl", l: "TTL", ly: "L3", v: "63 → 58（例）", r: "途中のルーターを通るたびに1ずつ減る。" },
        { id: "ix-rt", l: "ルーティングテーブル", ly: "L3", v4: "192.0.2.0/24 → OTA センターの網", v6: "2001:db8:88::/48 → OTA センターの網", r: "BGP で学んだ経路から、OTA センターと CDN の網への次のルーターを選ぶ。" },
      ],
    },
    {
      id: "cdn", l: "CDN", full: "CDN のエッジサーバー（dl.ota.example.jp）", zone: "net", col: 1, row: 1, icon: "cloud", t: "CDN",
      r: "何十万台の車が同じ差分を取りに来ても、元のサーバーに集中しないよう、写しを持って代わりに配る。",
      c: [
        {
          id: "cdn-tls", l: "TLSの終端", full: "CDN での TLS の終端", t: false, ly: "TLS", v: "198.51.100.120:443",
          d: "CDN のエッジサーバーが利用者との TLS を終わらせ、元のサーバーへは自分から別の接続を張ること。",
          s: [RFC(9110, "HTTP の意味（中継と代理）")],
          r: "CDN は中身を見られる立場になる。だから更新データの安全は TLS ではなく、メーカーの署名で守る。",
          rel: ["tcu-sig"],
        },
        {
          id: "cdn-cache", l: "キャッシュ", ly: "L7",
          r: "最初の1台の要求で元のサーバーから取ってきて覚え、次の車からは手元の写しを返す。",
          c: [
            { id: "cdn-origin", l: "オリジンサーバー", t: false, ly: "L7", v: "img.ota.example.jp", d: "CDN がコンテンツの元を取りに行く、もともとのサーバー。", s: [RFC(9110, "HTTP の意味")], r: "メーカーの Image リポジトリが、差分のファイルの元になる。" },
            { id: "cdn-purge", l: "パージ", t: false, ly: "L7", d: "CDN のエッジサーバーが持っている写しを、期限の前に消すこと。次の要求でオリジンから取り直させる。", s: [RFC(9111, "HTTP のキャッシュ")], r: "差し替えたファイルの古い写しが残ったときに使う。" },
            { id: "cdn-etag", l: "ETag", t: false, ly: "L7", v: "ETag: \"d41a-1.3.0\"", d: "ファイルの版ごとにサーバーが付ける印。中身が変わると値も変わる。", s: [RFC(9110, "HTTP の意味（8.8.3 ETag）")], r: "If-Range と比べて、続きを返してよいか決める。" },
          ],
        },
      ],
    },

    /* ---------------- 自動車メーカーの OTA センター ---------------- */
    {
      id: "broker", l: "MQTTブローカー", full: "OTA センターの MQTT ブローカー（mqtt.ota.example.jp）", zone: "oem", col: 0, row: 1, icon: "server-bolt", t: "ブローカ",
      r: "何十万台の車とつながったまま、Director から頼まれた知らせを、その車のトピックへ届ける。",
      c: [
        {
          id: "broker-mtls", l: "相互認証", full: "TLS の相互認証（クライアント証明書の確認）", t: false, ly: "TLS", v4: "192.0.2.88:8883", v6: "[2001:db8:88::88]:8883",
          d: "TLS でサーバーだけでなくクライアントも証明書を出し、両方が相手を確かめること。TLS 1.3 ではサーバーが CertificateRequest を送って求める。",
          s: [RFC(8446, "TLS 1.3（4.3.2 CertificateRequest）")],
          r: "ブローカーは車の証明書が車両用 CA の発行で、期限内で、失効していないかを確かめる。",
          rel: ["tcu-cert"],
          c: [
            { id: "broker-ca", l: "認証局", ly: "TLS", r: "メーカーの車両用 CA。工場で車ごとに証明書を発行する。ブローカーはこの CA の証明書だけを信頼する。" },
            { id: "broker-x509", l: "X.509", ly: "TLS", v: "notAfter：2036-12-31（例）", r: "証明書の形。有効期限（notAfter）が切れていれば TLS の段階で断る。", c: [{ id: "broker-crl", l: "CRL", ly: "TLS", r: "失効させた車の証明書の一覧。ブローカーは定期的に取り込んでおく。" }, { id: "broker-ocsp", l: "OCSP", ly: "TLS", r: "盗難や部品の交換で無効にした車の証明書を、つながってきたときに失効の確かめで断る。" } ] },
            { id: "broker-tls", l: "TLS", ly: "TLS", r: "車とブローカーの間の MQTT を暗号化し、途中の携帯会社や IX からは中身が見えない。", c: [{ id: "broker-zt", l: "ゼロトラスト", ly: "TLS", r: "携帯会社の閉じた網から来た通信でも信頼せず、つながるたびに車の証明書で確かめる。" }] },
          ],
        },
        {
          id: "broker-session", l: "MQTTのセッション", t: false, ly: "L7", v: "Session Expiry Interval 604800秒（7日、例）",
          d: "MQTT 5.0 で、ネットワークの接続が切れたあともブローカーが購読や未配達のメッセージを覚えておく仕組み。何秒覚えておくかを CONNECT で決める。",
          s: [MQTT5],
          r: "地下の駐車場で電波が切れても、つなぎ直せば、そのあいだに出た QoS 1 の知らせを受け取れる。",
          c: [
            { id: "broker-connect", l: "CONNECT", t: false, ly: "L7", d: "MQTT でクライアントが最初に送るパケット。クライアント識別子・Keep Alive・セッションの有効期間などを伝え、ブローカーは CONNACK で答える。", s: [MQTT5], r: "TLS の相互認証が通ってから、その中で送る。" },
            { id: "broker-clientid", l: "クライアント識別子", t: false, ly: "L7", v: "car-0001", d: "MQTT の CONNECT で名乗る、ブローカーの中で一意な名前。同じ名前で新しくつなぐと古い接続は切られる。", s: [MQTT5], r: "証明書の CN と同じにして、ほかの車の名前を名乗れないようにする。", c: [{ id: "broker-acl", l: "トピックの認可", t: false, ly: "L7", d: "どのクライアントがどのトピックを購読・発行してよいかをブローカーが決める仕組み。", s: [MQTT5], r: "car-0001 は vehicles/car-0001/# だけを購読できる。" }] },
          ],
        },
        { id: "broker-payload", l: "ペイロード", ly: "L7", v: "{\"campaign\":\"c-2026-12\",\"ecu\":\"adas\",\"to\":\"1.3.0\"}", r: "知らせの中身は「更新があるので Director に聞きに来て」だけ。データそのものは送らない。", c: [{ id: "hdr-mqtt", hdr: "mqtt" }] },
      ],
    },
    {
      id: "director", l: "Director", full: "Director リポジトリ（どの車に何を入れるかを決める）", zone: "oem", col: 1, row: 1, icon: "server-cog", t: false,
      d: "Uptane で、車の構成の記録（インベントリ）をもとに、その車のどの ECU にどの版を入れるかを決め、車ごとのメタデータにその場で署名するサーバー。",
      s: [UPTANE],
      r: "車から届いた版の報告を見て、運転支援 ECU に v1.3.0 を、ボディ ECU に v3.5 を入れるよう指示する。",
      c: [
        {
          id: "dir-inventory", l: "構成管理", ly: "L7", v: "car-0001：ADAS v1.2.0（ハードウェア ID hw-adas-02）ほか",
          r: "車ごとに、どの ECU がどの版で動いているかを記録しておく。違うハードウェアに合わない版を送らないため。",
          c: [
            { id: "dir-manifest", l: "車両の版の報告", full: "Vehicle Version Manifest（車両の版の報告）", t: false, ly: "L7", d: "Uptane で、Primary が各 ECU の版の報告をまとめ、車の識別番号を付けて署名し Director に送るもの。各 ECU の報告には、報告の使い回し（リプレイ）を防ぐナンスなどが入る。", s: [UPTANE], r: "車からの報告にも署名があるので、偽の報告で別の版を引き出すことはできない。", c: [{ id: "dir-replay", l: "リプレイ攻撃", ly: "L7", r: "古い報告を送り直されても、ナンスや数え上げの値が前と同じなら Director は受け付けない。" }] },
          ],
        },
        {
          id: "dir-targets", l: "Targetsメタデータ", full: "Director の Targets メタデータ", t: false, ly: "TLS",
          d: "Uptane で、入れるべきイメージのファイル名・ハッシュ・長さ・宛先の ECU の識別子などを並べ、署名したメタデータ。",
          s: [UPTANE],
          r: "この車の、この ECU のための指示書。車ごとに作り、オンラインの鍵で署名する。",
          rel: ["tcu-full", "adas-partial"],
        },
        {
          id: "dir-ota", l: "OTA", t: false, ly: "L7",
          d: "Over The Air。販売店や整備工場につながずに、無線の通信でソフトウェアを更新すること。",
          s: [R156],
          r: "メーカーの更新を、駐車場にいるあいだに届ける。UN R156 は OTA に特別な要件（7.1.4、7.2.2）を置く。",
          c: [
            { id: "dir-campaign", l: "更新キャンペーン", t: false, ly: "L7", v: "c-2026-12（例）", d: "どの車種・どの版の車に、どの更新を、いつから配るかをまとめた配信の計画。", s: [UPTANE], r: "Director がこの計画とインベントリを照らして、車ごとの指示を作る。" },
            { id: "dir-recall", l: "リコールとの関係", t: false, ly: "L7", d: "安全や基準に関わる不具合の修理を、OTA の更新で行う場合があること。UN R156 は、更新の目的にリコールや安全・セキュリティのためかを知らせることを求める。", s: [R156], r: "今回は機能の改善で、リコールではないと利用者に示す。" },
          ],
        },
        { id: "dir-online", l: "オンラインの鍵", t: false, ly: "TLS", d: "Uptane の Director が、車ごとのメタデータにその場で署名するために、サーバーで常に使える状態に置く鍵。", s: [UPTANE], r: "盗まれやすい位置にあるので、Image の署名と両方そろわないと車は受け付けない作りにする。", rel: ["tcu-full"] },
        { id: "dir-staged", l: "カナリアリリース", full: "カナリアリリース（段階的な配信）", ly: "L7", v: "1% → 10% → 100%（例）", r: "同じ更新を全部の車に一度に配らず、まず一部の車で様子を見る。失敗の報告が増えたら、残りの車への配信を止められる。" },
        {
          id: "dir-r156", l: "UN-R156", full: "UN R156（ソフトウェア更新の国連規則）", t: false, ly: "L7",
          d: "国連の WP.29 で 2020年に成立した、車のソフトウェア更新についての規則。メーカーに更新を管理する仕組み（SUMS）を求め、車には安全に更新する機能を求める。",
          s: [R156, MLIT_R155],
          r: "日本では保安基準に取り込み、無線の更新に対応する新型車は 2022年7月1日から適用する予定と国土交通省が示した（2020年の資料）。",
          c: [
            { id: "dir-sums", l: "SUMS", t: false, ly: "L7", d: "Software Update Management System。どの車にどの版が入っているかを記録し、更新が安全か・型式の認可に影響するかを評価するメーカーの仕組み。", s: [R156], r: "今回の v1.3.0 も、配る前に検証と影響の評価の記録を残す。", c: [{ id: "dir-rxswin", l: "RXSWIN", t: false, ly: "L7", d: "型式の認可に関わるソフトウェアを表す、メーカーが決める識別番号。車から読み出せ、更新でどう変わるかを記録する。", s: [R156], r: "運転支援の版が変わるので、更新の前と後の RXSWIN を記録する。" }] },
          ],
        },
        {
          id: "dir-r155", l: "UN-R155", full: "UN R155（サイバーセキュリティの国連規則）", t: false, ly: "L7",
          d: "国連の WP.29 で R156 と一緒に成立した、車のサイバーセキュリティについての規則。メーカーに CSMS を求める。",
          s: [R155, MLIT_R155],
          r: "OTA の仕組みそのものが攻撃の入口になるので、R155 のリスクの評価の対象になる。",
          c: [
            { id: "dir-csms", l: "CSMS（車両）", t: false, ly: "L7", d: "Cyber Security Management System。車のライフサイクルを通じて、脅威のリスクを評価し対策し、攻撃を見張るメーカーの組織的な仕組み（UN R155）。", s: [R155], r: "盗まれた鍵や偽の更新への備えも、ここで評価し続ける。", c: [{ id: "dir-risk", l: "リスクアセスメント", ly: "L7", r: "OTA の経路（携帯の回線・CDN・車の中のネットワーク）ごとに脅威を洗い出し、対策を決める。" }] },
          ],
        },
        {
          id: "dir-tokutei", l: "特定改造等の許可", t: false, ly: "L7",
          d: "道路運送車両法の改正（2019年）で作られ、2020年11月23日に始まった制度。使われている車の性能をソフトウェアの更新で変えることなどに、国土交通大臣の許可が要る。",
          s: [MLIT_TOKUTEI],
          r: "メーカーは許可を受け、更新の目的・中身を利用者に知らせ、更新の記録を残す。",
        },
      ],
    },
    {
      id: "imgrepo", l: "Image", full: "Image リポジトリ（更新のイメージと署名）", zone: "oem", col: 2, row: 1, icon: "package", t: false,
      d: "Uptane で、ECU に入れるイメージ（ファイル）と、それについての署名つきメタデータを置くサーバー。どの車に入れるかは決めない。",
      s: [UPTANE],
      r: "検証を通った版だけに署名して置く。CDN のオリジンサーバーでもある。",
      c: [
        {
          id: "img-roles", l: "4つの役割", full: "Uptane の4つの役割（Root・Targets・Snapshot・Timestamp）", t: false, ly: "TLS",
          d: "Uptane のメタデータに署名する役割。Root は他の役割の公開鍵を配る信頼の起点、Targets はイメージのハッシュと長さ、Snapshot はその時点の Targets の一覧、Timestamp は新しいものがあるかを示す。",
          s: [UPTANE],
          r: "役割ごとに鍵を分け、1つの鍵が盗まれても全体は破られないようにする。",
          c: [
            { id: "img-root", l: "Root の役割", t: false, ly: "TLS", d: "Uptane で、ほかの役割の公開鍵を配り、鍵の入れ替えや失効を示す信頼の起点の役割。", s: [UPTANE], r: "車には工場でこの Root のメタデータを入れておく。" },
            { id: "img-targets", l: "Targets の役割", t: false, ly: "TLS", d: "Uptane で、イメージのファイル名・ハッシュ・長さなどに署名する役割。", s: [UPTANE], r: "差分のファイルの SHA-256 と長さはここに書かれる。", c: [{ id: "img-release", l: "release counter", t: false, ly: "TLS", d: "Uptane のイメージのメタデータに入れられる数。新しい版を出すたびに増やし、ECU は今より小さい数の版を拒める。", s: [UPTANE], r: "正しく署名された古い版を持ち込まれても、数が小さければ書き込まない。", rel: ["tcu-rbattack"] }, { id: "img-meta", l: "メタデータ", ly: "TLS", v: "adas-1.2.0-1.3.0.delta：188743680 バイト・SHA-256 3b7f…c2e9", r: "ファイルそのものではなく、ファイルの長さとハッシュを書いた署名つきの説明書。" } ] },
            { id: "img-snapshot", l: "Snapshot の役割", t: false, ly: "TLS", d: "Uptane で、その時点で公開している Targets のメタデータの版を一覧にして署名する役割。組み合わせのすり替え（mix-and-match）を防ぐ。", s: [UPTANE], r: "互いに合わない版の組み合わせを入れさせない。" },
            { id: "img-timestamp", l: "Timestamp の役割", t: false, ly: "TLS", d: "Uptane で、新しいメタデータやイメージがあるかを示すため、Snapshot のメタデータについて署名する役割。", s: [UPTANE], r: "車はこれを最初に見て、新しいものがなければ先を取りに行かない。有効期限の切れたものは受け付けない。", rel: ["tcu-freeze"] },
            {
              id: "img-hsm", l: "HSM", ly: "TLS", r: "Targets と Root の秘密鍵は HSM の中から出さずに署名する。",
              c: [
                { id: "img-tamper", l: "耐タンパ性", ly: "TLS", r: "HSM をこじ開けても鍵を読み出せない。署名の鍵が漏れれば、どの車にも偽の更新を入れられてしまう。" },
                { id: "img-kms", l: "鍵管理システム", ly: "TLS", r: "誰がいつ署名したかを記録し、鍵の入れ替え（ローテーション）を Root のメタデータで車に伝える。" },
              ],
            },
          ],
        },
        { id: "img-codesign", l: "コードサイニング", ly: "TLS", r: "メーカーがイメージのメタデータに署名し、車はどの経路で届いても発行元と改ざんの有無を確かめられる。" },
        {
          id: "img-suit", l: "SUITのマニフェスト", t: false, ly: "TLS",
          d: "IETF の SUIT で決めた、ファームウェアのイメージについての署名つきの説明書。イメージのハッシュ・版の番号・対象の機器などを書く。",
          s: [RFC(9019, "SUIT のアーキテクチャ"), RFC(9124, "SUIT のマニフェストの情報モデル")],
          r: "IoT 機器向けの同じ考え方。Uptane の Targets メタデータとよく似た役をする。",
        },
        { id: "img-supply", l: "ソフトウェアサプライチェーン攻撃", ly: "L7", r: "配信の経路（CDN など）が乗っ取られても、署名の鍵がなければ車に入れさせられない。鍵の守りが最後の砦。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["adas", "cgw"], ["body", "cgw"], ["cgw", "tcu"], ["tcu", "bs"], ["bs", "upf"], ["upf", "ix"],
    ["ix", "cdn"], ["ix", "broker"], ["ix", "director"], ["broker", "director"], ["director", "imgrepo"], ["cdn", "imgrepo"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "車は駐車場でイグニッション OFF。TCU だけが弱い電力で待ち受ける。電波をつかみ、eSIM の鍵で網と互いに認証し、PDU セッションを作って IPv4 アドレス 10.64.12.34 をもらう。", path: ["tcu", "bs", "upf"], on: ["tcu-wan", "tcu-esim", "tcu-aka", "tcu-5g", "upf-pdu", "tcu-ip", "tcu-private"] },
    { ip: 6, t: "車は駐車場でイグニッション OFF。TCU だけが弱い電力で待ち受ける。電波をつかみ、eSIM の鍵で網と互いに認証し、PDU セッションを作る。RA の /64 にインタフェース ID を付けて 2001:db8:5a00:12::1 を作る。", path: ["tcu", "bs", "upf"], on: ["tcu-wan", "tcu-esim", "tcu-aka", "tcu-5g", "upf-pdu", "tcu-ip", "tcu-slaac"] },
    { t: "TCU が mqtt.ota.example.jp の 8883 番へ TCP の接続を作り、TLS 1.3 の ClientHello を送る。基地局は GTP-U で包み、UPF が包みを外してインターネットへ出す。IPv4 は CGN で送信元が書き換わる。", path: ["tcu", "bs", "upf", "ix", "broker"], pk: [
      { seg: ["tcu", "bs"], sip: ["10.64.12.34", "2001:db8:5a00:12::1"], dip: ["192.0.2.88", "2001:db8:88::88"], ttl: "64", sport: "50123", dport: "8883", note: "無線の区間には MAC の欄がない。車の IP パケットがそのまま電波に乗る。" },
      { seg: ["bs", "upf"], "外側の送信元IP": "10.200.1.1", "外側の宛先IP": "10.200.2.1", "外側の宛先ポート": "UDP 2152", TEID: "0x0000B001", sip: ["10.64.12.34", "2001:db8:5a00:12::1"], dip: ["192.0.2.88", "2001:db8:88::88"], ttl: "64", sport: "50123", dport: "8883", note: "基地局が GTP-U で包む。外側に基地局→UPF の IP と TEID が付き、中の車のパケットは変わらない。" },
      { seg: ["upf", "ix"], sip: ["203.0.113.70", "2001:db8:5a00:12::1"], dip: ["192.0.2.88", "2001:db8:88::88"], ttl: "63", sport: ["40123", "50123"], dport: "8883", note: "UPF が包みを外し TTL を1減らす。IPv4 は CGN で送信元が 203.0.113.70:40123 に変わる。IPv6 は書き換えなし。" },
      { seg: ["ix", "broker"], dmac: "00:00:5E:00:53:88", smac: "00:00:5E:00:53:20", sip: ["203.0.113.70", "2001:db8:5a00:12::1"], dip: ["192.0.2.88", "2001:db8:88::88"], ttl: "58", sport: ["40123", "50123"], dport: "8883", note: "途中のルーターの数だけ TTL（ホップリミット）が減っている。" },
    ], on: ["tcu-mqtt", "tcu-port", "tcu-tls13", "bs-gtpu", "bs-tunnel", "bs-teid", "upf-cgn", "upf-gua", "upf-hop", "ix-ix"] },
    { t: "ブローカーがサーバー証明書と CertificateRequest を返す。TCU はクライアント証明書を出し、HSM の中の秘密鍵で CertificateVerify に署名する。ブローカーは車両用 CA の発行か・期限内か・失効していないかを確かめる。", path: ["broker", "ix", "upf", "bs", "tcu", "bs", "upf", "ix", "broker"], on: ["broker-mtls", "tcu-cert", "tcu-keys", "tcu-hsm", "broker-ca", "broker-x509", "broker-ocsp"] },
    { t: "暗号化された中で MQTT の CONNECT を送る（クライアント識別子 car-0001、Keep Alive 240秒、Session Expiry Interval 7日）。CONNACK のあと、自分のトピック vehicles/car-0001/ota を QoS 1 で購読する。", path: ["tcu", "bs", "upf", "ix", "broker"], on: ["broker-session", "broker-clientid", "broker-acl", "tcu-pubsub", "tcu-topic", "tcu-qos1"] },
    { t: "知らせがなくても、TCU は 240秒ごとに PINGREQ を送り、ブローカーは PINGRESP を返す。CGN の変換表の対応も、これで消えずに残る。", path: ["tcu", "bs", "upf", "ix", "broker"], on: ["tcu-keepalive", "upf-timeout", "upf-cgn"] },
    { t: "メーカーで運転支援の v1.3.0 の検証が終わる。Image リポジトリは差分のファイルの長さと SHA-256 を Targets に書き、HSM の鍵で署名する。Director はインベントリから対象の車を選び、まず 1% の車に配ると決める。", path: ["imgrepo", "director"], on: ["img-roles", "img-meta", "img-hsm", "img-codesign", "dir-inventory", "dir-staged", "dir-sums", "dir-rxswin", "dir-risk"] },
    { t: "Director の頼みで、ブローカーが vehicles/car-0001/ota に PUBLISH（QoS 1）。つながったままの接続を逆にたどって車に届き、TCU が PUBACK を返す。", path: ["director", "broker", "ix", "upf", "bs", "tcu"], pk: [
      { seg: ["broker", "ix"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:88", sip: ["192.0.2.88", "2001:db8:88::88"], dip: ["203.0.113.70", "2001:db8:5a00:12::1"], ttl: "64", sport: "8883", dport: ["40123", "50123"] },
      { seg: ["ix", "upf"], sip: ["192.0.2.88", "2001:db8:88::88"], dip: ["203.0.113.70", "2001:db8:5a00:12::1"], ttl: "59", sport: "8883", dport: ["40123", "50123"] },
      { seg: ["upf", "bs"], "外側の送信元IP": "10.200.2.1", "外側の宛先IP": "10.200.1.1", "外側の宛先ポート": "UDP 2152", TEID: "0x0000C001", sip: ["192.0.2.88", "2001:db8:88::88"], dip: ["10.64.12.34", "2001:db8:5a00:12::1"], ttl: "58", sport: "8883", dport: "50123", note: "CGN が変換表を見て、宛先を 10.64.12.34:50123 に戻す。下りの TEID で包み直して基地局へ。" },
      { seg: ["bs", "tcu"], sip: ["192.0.2.88", "2001:db8:88::88"], dip: ["10.64.12.34", "2001:db8:5a00:12::1"], ttl: "58", sport: "8883", dport: "50123", note: "基地局が包みを外し、車のパケットだけを電波で送る。" },
    ], on: ["broker-payload", "tcu-pubsub", "tcu-qos1", "upf-cgn"] },
    { t: "TCU（Uptane の Primary）が Director に HTTPS でつなぎ、署名した車両の版の報告（各 ECU の版・ナンス）を送る。Director はこの車宛ての Root・Timestamp・Snapshot・Targets のメタデータを返す。", path: ["tcu", "bs", "upf", "ix", "director", "ix", "upf", "bs", "tcu"], on: ["dir-manifest", "dir-replay", "dir-targets", "tcu-https"] },
    { t: "Image リポジトリのメタデータも取り、full verification をする。工場で入れた Root から署名をたどり、両方の Targets のハッシュと長さが一致すること、版が今より新しいこと、期限が切れていないことを確かめる。", path: ["tcu"], on: ["tcu-full", "tcu-anchor", "tcu-sig", "tcu-ecdsa", "tcu-rbattack", "tcu-freeze", "img-roles"] },
    { t: "差分のファイルを CDN に HTTPS で求める。CDN のエッジは TLS を終わらせ、キャッシュにないので、自分の接続で Image リポジトリ（オリジン）から取ってくる。", path: ["tcu", "bs", "upf", "ix", "cdn", "imgrepo"], pk: [
      { seg: ["tcu", "bs"], sip: ["10.64.12.34", "2001:db8:5a00:12::1"], dip: ["198.51.100.120", "2001:db8:120::120"], ttl: "64", sport: "50125", dport: "443" },
      { seg: ["upf", "ix"], sip: ["203.0.113.70", "2001:db8:5a00:12::1"], dip: ["198.51.100.120", "2001:db8:120::120"], ttl: "63", sport: ["40125", "50125"], dport: "443", note: "IPv4 は CGN で、接続ごとに別のポート（40125）が割り当てられる。" },
      { seg: ["ix", "cdn"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:20", sip: ["203.0.113.70", "2001:db8:5a00:12::1"], dip: ["198.51.100.120", "2001:db8:120::120"], ttl: "58", sport: ["40125", "50125"], dport: "443" },
      { seg: ["cdn", "imgrepo"], dmac: "00:00:5E:00:53:90", smac: "00:00:5E:00:53:13", sip: ["198.51.100.121", "2001:db8:120::121"], dip: ["192.0.2.90", "2001:db8:88::90"], ttl: "64", sport: "41001", dport: "443", note: "CDN が TLS を終わらせ、オリジンへは自分のアドレスで新しい接続を張る。IP・ポート・TTL がすべて新しくなる。" },
    ], on: ["tcu-https", "cdn-tls", "cdn-cache", "cdn-origin", "img-supply"] },
    { t: "200 OK（Content-Length 188743680、ETag \"d41a-1.3.0\"）で差分が流れ始め、CDN は写しを覚える。120MiB まで受け取ったところで、駐車場の奥で電波が弱まり TCP の接続が切れる。", path: ["imgrepo", "cdn", "ix", "upf", "bs", "tcu"], on: ["cdn-cache", "cdn-etag", "tcu-lte", "adas-delta"] },
    { t: "つなぎ直して、Range: bytes=125829120- と If-Range: \"d41a-1.3.0\" を付けて続きだけを頼む。ETag が同じなので、CDN は 206 Partial Content で残りの 60MiB だけを返す。", path: ["tcu", "bs", "upf", "ix", "cdn", "ix", "upf", "bs", "tcu"], pk: [
      { seg: ["tcu", "bs"], sip: ["10.64.12.34", "2001:db8:5a00:12::1"], dip: ["198.51.100.120", "2001:db8:120::120"], ttl: "64", sport: "50126", dport: "443", "Range／Content-Range": "Range: bytes=125829120-" },
      { seg: ["upf", "ix"], sip: ["203.0.113.70", "2001:db8:5a00:12::1"], dip: ["198.51.100.120", "2001:db8:120::120"], ttl: "63", sport: ["40126", "50126"], dport: "443", "Range／Content-Range": "Range: bytes=125829120-", note: "新しい TCP の接続なので、CGN は新しいポートを割り当てる。" },
      { seg: ["cdn", "tcu"], sip: ["198.51.100.120", "2001:db8:120::120"], dip: ["203.0.113.70", "2001:db8:5a00:12::1"], ttl: "64", sport: "443", dport: ["40126", "50126"], "Range／Content-Range": "206 Content-Range: bytes 125829120-188743679/188743680", note: "CDN の手元の写しから、求められた範囲だけを返す。オリジンには行かない。" },
    ], on: ["tcu-range", "tcu-ifrange", "tcu-206", "cdn-etag", "cdn-cache"] },
    { t: "TCU がつないだファイル全体の SHA-256 を計算し、署名された Targets の値と長さに一致することを確かめる。合わなければ書き込まずに捨てる。", path: ["tcu"], on: ["tcu-sha", "tcu-sig", "img-meta", "adas-delta"] },
    { t: "車の画面とアプリに、更新の目的・変わる機能・かかる時間・そのあいだ使えない機能を出し、利用者の同意を取る。次に止めたとき、駐車中・電池が十分などの前提条件がそろえば始める。", path: ["tcu", "cgw"], on: ["tcu-precond", "dir-r156", "dir-tokutei"] },
    { t: "TCU が DoIP（TCP 13400）で運転支援 ECU へ差分と Director の Targets を送る。ゲートウェイ ECU は許可リストに合うのを確かめ、VLAN 10 から VLAN 20 へルーティングする。", path: ["tcu", "cgw", "adas"], pk: [
      { seg: ["tcu", "cgw"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:A2", VLAN: "10", sip: "172.16.10.2", dip: "172.16.20.10", ttl: "64", sport: "50200", dport: "13400", note: "車の中のネットワークは外の IP の版と関係なく、私設の IPv4 の例。" },
      { seg: ["cgw", "adas"], dmac: "00:00:5E:00:53:B0", smac: "00:00:5E:00:53:A3", VLAN: "20", sip: "172.16.10.2", dip: "172.16.20.10", ttl: "63", sport: "50200", dport: "13400", note: "ゲートウェイがルーターとして MAC を付け替え、TTL を1減らし、VLAN タグも 20 に変わる。" },
    ], on: ["cgw-doip", "cgw-allow", "cgw-vlan", "cgw-ttl", "cgw-eth", "cgw-frame"] },
    { t: "運転支援 ECU は partial verification で Director の署名と自分宛ての指示を確かめ、A 面で動いたまま、差分を A 面の中身に当てて v1.3.0 を B 面に組み立てる。最後にハッシュをもう一度確かめる。", path: ["adas"], on: ["adas-partial", "adas-ab", "adas-slota", "adas-slotb", "adas-flash", "adas-delta"] },
    { t: "ボディ ECU には、ゲートウェイ ECU が UDS の RequestDownload（0x34）と TransferData（0x36）を ISO-TP で CAN のフレームに分けて送る。A/B がないので、書き込みは止まっているときだけ。", path: ["tcu", "cgw", "body"], pk: [
      { seg: ["tcu", "cgw"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:A2", VLAN: "10", sip: "172.16.10.2", dip: "172.16.10.1", ttl: "64", sport: "50201", dport: "13400" },
      { seg: ["cgw", "body"], "CAN ID": "0x7E3", DLC: "8", "データ": "UDS 0x36 の一部（7バイトずつ）", note: "ゲートウェイが IP の包みを全部外し、UDS の中身だけを CAN のフレームに分けて流す。MAC も IP もない世界になる。" },
    ], on: ["body-uds", "body-34", "body-36", "cgw-can", "cgw-canframe", "cgw-isotp", "body-canid", "body-failsafe"] },
    { t: "イグニッション OFF のまま、ブートローダが起動する面を B に切り替えて再起動する。セキュアブートで署名を確かめて v1.3.0 が起動し、自己診断が通ったら B 面を正式な面として確定する。", path: ["adas"], on: ["adas-boot", "adas-secboot", "adas-wdt", "adas-slotb", "adas-fw"] },
    { t: "各 ECU の版の報告を TCU がまとめて署名し、Director に送る。Director は記録と RXSWIN を更新し、車の画面とアプリに「更新が完了しました」と出す。", path: ["adas", "cgw", "tcu", "bs", "upf", "ix", "director"], on: ["dir-manifest", "dir-inventory", "dir-rxswin", "dir-r155", "dir-csms"] },
  ],
  faults: [
    {
      id: "client-cert-expired", l: "車のクライアント証明書の期限切れで MQTT につながらない",
      after: 3,
      at: "broker",
      steps: [
        { t: "ブローカーが CertificateRequest を送り、TCU はクライアント証明書を出す。ところが証明書の notAfter が先月で切れていた。長く止めていた車で、期限の前の証明書の更新が行われなかった。", path: ["broker", "ix", "upf", "bs", "tcu", "bs", "upf", "ix", "broker"], on: ["broker-mtls", "tcu-cert", "broker-x509"] },
        { t: "ブローカーは検証に失敗し、TLS のアラート certificate_expired を送って接続を切る。MQTT の CONNECT まで進まないので、購読もできない。", path: ["broker", "ix", "upf", "bs", "tcu"], on: ["broker-ca", "tcu-tls13"] },
        { t: "TCU は間を空けてつなぎ直しを繰り返すが、毎回同じところで断られる。更新の知らせは届かず、アプリには「車と通信できません。販売店にご相談ください」と出る。", path: ["tcu"], on: ["tcu-mqtt", "tcu-keepalive"] },
      ],
      check: "ブローカーの TLS のログで car-0001 のアラート（certificate_expired）を見る。openssl x509 -noout -enddate で車の証明書の notAfter を確かめ、車の時計のずれでないかも比べる。",
    },
    {
      id: "hash-mismatch", l: "つないだ差分のハッシュが合わない（同じ名前でファイルを差し替えた）",
      after: 12,
      at: "cdn",
      steps: [
        { t: "途中で切れたあと、TCU が Range: bytes=125829120- だけを付けて続きを頼む。この実装は If-Range を付けていなかった。そのあいだにメーカーが同じ URL のファイルを作り直しており、CDN は新しいファイルの後半を 206 で返す。", path: ["tcu", "bs", "upf", "ix", "cdn", "ix", "upf", "bs", "tcu"], on: ["tcu-range", "tcu-206", "cdn-cache", "cdn-etag"] },
        { t: "古い前半と新しい後半がつながった1つのファイルになり、SHA-256 が Targets の値と合わない。TCU は書き込まずに捨て、運転支援 ECU には何も送らない。", path: ["tcu"], on: ["tcu-sha", "tcu-sig", "img-meta"] },
        { t: "失敗を版の報告に入れて Director に送り、最初からダウンロードし直す。いまの v1.2.0 のまま問題なく走れる。アプリには「更新データを確認できませんでした。自動でやり直します」と出る。", path: ["tcu", "bs", "upf", "ix", "director"], on: ["dir-manifest", "tcu-https"] },
      ],
      check: "CDN のログで同じ URL の ETag が途中で変わっていないか、オリジンと CDN の写しの SHA-256 を比べる。URL に版を入れて上書きしない、TCU に If-Range を付けさせる、CDN のキャッシュを消す（パージ）。",
    },
    {
      id: "boot-rollback", l: "新しい面で起動できず、元の面に戻る（ロールバック）",
      after: 18,
      at: "adas",
      steps: [
        { t: "ブートローダが B 面に切り替えて再起動する。署名は正しいが、v1.3.0 がこの車のカメラの較正値の形を読めず、起動の途中で止まる。ウォッチドッグタイマが時間切れになりリセットがかかる。", path: ["adas"], on: ["adas-boot", "adas-slotb", "adas-wdt", "adas-secboot"] },
        { t: "決めた回数（例：3回）続けて起動できなかったので、ブートローダが起動する面を A 面に戻す（ロールバック）。v1.2.0 で運転支援がふだんどおり動く。", path: ["adas"], on: ["adas-rollback", "adas-slota", "adas-ab"] },
        { t: "運転支援 ECU が「v1.2.0、更新に失敗」と報告し、TCU が Director に送る。Director は同じハードウェア ID の車への配信を止める。画面には「更新できませんでした。前のバージョンで動いています」と出る。", path: ["adas", "cgw", "tcu", "bs", "upf", "ix", "director"], on: ["dir-manifest", "dir-staged", "dir-inventory", "dir-r156"] },
      ],
      check: "Director に届いた版の報告で、失敗した車のハードウェア ID と版がそろっていないかを見る。診断機で ECU の故障コード（UDS の ReadDTCInformation 0x19）と起動の回数の記録を読む。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（車載 Ethernet、VLAN タグ付き）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }, { label: "IEEE 802.1Q（VLAN）", href: "https://www.ieee802.org/1/" }],
      fields: [
        ["宛先MACアドレス", 48, "次の機器の MAC。TCU から見るとゲートウェイ ECU の 00:00:5E:00:53:A1。"],
        ["送信元MACアドレス", 48, "送った機器の MAC。TCU の 00:00:5E:00:53:A2。"],
        ["VLAN タグ", 32, "TPID 0x8100 と VLAN ID。TCU 側は 10、運転支援 ECU 側は 20。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット（ここでは DoIP を運ぶ TCP）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    can: {
      title: "CAN のデータフレーム（Classical CAN、標準の11ビット ID）", src: [ISO11898],
      fields: [
        ["SOF", 1, "フレームの始まり。0（優位）で始まる。"],
        ["識別子（ID）", 11, "中身の種類と優先度。小さい値ほど優先。ここでは 0x7E3。"],
        ["RTR", 1, "データフレームなら 0。"],
        ["IDE", 1, "標準の11ビット ID なら 0、29ビットの拡張 ID なら 1。"],
        ["r0", 1, "予約。"],
        ["DLC", 4, "データのバイト数（0〜8）。"],
        ["データ", 0, "0〜8バイト（0〜64ビット）。ISO-TP で分けた UDS の一部が入る。"],
        ["CRC", 15, "誤りを見つける値。"],
        ["CRC デリミタ", 1, "区切り。1。"],
        ["ACK スロット", 1, "正しく受け取ったノードが 0 にして知らせる。"],
        ["ACK デリミタ", 1, "区切り。1。"],
        ["EOF", 7, "フレームの終わり。1 が7つ。"],
      ],
    },
    gtpu: {
      title: "GTP-U ヘッダー（基地局と UPF の間）", src: [TS29281, TS23501],
      fields: [
        ["バージョン", 3, "1（GTPv1）。"], ["PT", 1, "1 なら GTP（0 は課金用の GTP'）。"], ["予約", 1, "0。"],
        ["E", 1, "拡張ヘッダーがあれば 1。5G では QoS フローの番号（QFI）を運ぶ拡張ヘッダーを付ける。"], ["S", 1, "シーケンス番号の欄を使うなら 1。"], ["PN", 1, "N-PDU 番号の欄を使うなら 1。"],
        ["メッセージタイプ", 8, "ユーザーのデータを運ぶ G-PDU は 255。"], ["長さ", 16, "最初の8バイトより後ろの長さ（バイト）。"],
        ["TEID", 32, "受け側のトンネルの番号。上りは 0x0000B001。"],
        ["シーケンス番号・N-PDU 番号・次の拡張ヘッダーの種類", 32, "E・S・PN のどれかが 1 のときだけ付く欄。"],
        ["中身（T-PDU）", 0, "車の TCU の IP パケットそのもの。"],
      ],
    },
    mqtt: {
      title: "MQTT 5.0 の PUBLISH パケット", src: [MQTT5],
      fields: [
        ["パケットの種類", 4, "PUBLISH は 3。CONNECT は 1、PUBACK は 4、SUBSCRIBE は 8、PINGREQ は 12。"], ["DUP", 1, "送り直しなら 1。"],
        ["QoS", 2, "届け方。ここでは 1（少なくとも1回）。"], ["RETAIN", 1, "1 ならブローカーが最後の値として覚えておく。知らせなので 0。"],
        ["残りの長さ", 0, "このあとのバイト数。1〜4 バイトの可変長で表す。"], ["トピック名", 0, "先頭2バイトが長さ、続いて UTF-8 の文字列。vehicles/car-0001/ota。"],
        ["パケット識別子", 16, "QoS 1・2 のときだけ付く番号。PUBACK はこの番号で返る。"], ["プロパティ", 0, "5.0 で増えた欄。メッセージの有効期限（Message Expiry Interval）や内容の形式など。"],
        ["ペイロード", 0, "知らせの中身（JSON）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP（GTP-U の外側）は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL や NAT で変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "10.64.12.34（CGN のあとは 203.0.113.70）。"], ["宛先IPアドレス", 32, "ブローカーなら 192.0.2.88。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。UPF やルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:5a00:12::1（書き換えなし）。"], ["宛先IPアドレス", 128, "ブローカーなら 2001:db8:88::88。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50123（IPv4 は CGN のあと 40123）。"], ["宛先ポート", 16, "8883（MQTT over TLS）、443（HTTPS）、13400（DoIP）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
  },
};
