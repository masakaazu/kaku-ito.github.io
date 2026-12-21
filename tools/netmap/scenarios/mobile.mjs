/*
  シナリオ5：沖縄・那覇のスマホが、モバイル回線（5G／LTE）で https://www.example.jp/ を開く

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  携帯会社のコアネットワークは 5G の SA 方式（5GC）で描き、LTE（EPC）で同じ役をする機器を語の中で添える。
  コアネットワークを大阪に置くのは仮の例。5GC の各機能（AMF・SMF・UPF・UDM・AUSF）の役割、
  N2・N3・N4・N6、GTP-U、5G AKA、SUCI、PDU セッションと DNN（APN）は 3GPP の仕様書で確かめた。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 に準じた example.jp）を使う。スマホの IPv4 アドレスは私設の 10/8 の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const TS23501 = { label: "3GPP TS 23.501（5G システムの構成）V16.6.0", href: "https://www.etsi.org/deliver/etsi_ts/123500_123599/123501/16.06.00_60/ts_123501v160600p.pdf" };
const TS33501 = { label: "3GPP TS 33.501（5G システムのセキュリティ）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/133500_133599/133501/16.03.00_60/ts_133501v160300p.pdf" };
const TS23401 = { label: "3GPP TS 23.401（LTE の EPC の構成）V16.8.0", href: "https://www.etsi.org/deliver/etsi_ts/123400_123499/123401/16.08.00_60/ts_123401v160800p.pdf" };
const TS29281 = { label: "3GPP TS 29.281（GTP-U）V16.1.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129281/16.01.00_60/ts_129281v160100p.pdf" };
const TS38331 = { label: "3GPP TS 38.331（5G NR の RRC）V16.1.0", href: "https://www.etsi.org/deliver/etsi_ts/138300_138399/138331/16.01.00_60/ts_138331v160100p.pdf" };
const SYS5G = { label: "3GPP「5G System Overview」", href: "https://www.3gpp.org/technologies/5g-system-overview" };
const SOUMU5G = { label: "総務省 令和2年版 情報通信白書「特定基地局の開設計画の認定」", href: "https://www.soumu.go.jp/johotsusintokei/whitepaper/ja/r02/html/nd112240.html" };

export default {
  id: "mobile",
  order: 5,
  title: "スマホのモバイル回線（5G／LTE）で Web を見る",
  lead: "那覇でスマホの電源を入れ、基地局と携帯会社のコアネットワークを通って、東京の https://www.example.jp/ が開くまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "ue", label: "スマホ", place: "okinawa", line: 0 },
    { id: "ran", label: "基地局（無線アクセス網）", place: "okinawa", line: 0 },
    { id: "cp", label: "コアネットワーク：制御（C-Plane）", place: "osaka", line: 0 },
    { id: "up", label: "コアネットワーク：データの通り道（U-Plane）", place: "osaka", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dc", label: "データセンター", place: "tokyo", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（スマホと基地局は那覇、携帯会社のコアネットワークは大阪、IX と Web サーバーは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "スマホと基地局", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "osaka", label: "大阪", sub: "携帯会社のコアネットワーク（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所をまたぐつながりの道。基地局から大阪のコアへは海底ケーブルと基幹回線、大阪から東京へは基幹回線
    routes: [
      { from: "okinawa", to: "osaka", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69]] },
      { from: "osaka", to: "tokyo", pts: [[135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // スマホと基地局の間の電波（那覇の市街から近くの基地局へ。位置は仮の例）
    lines: [{ l: "5G／LTE の電波", kind: "radio", pts: [[127.68, 26.21], [127.71, 26.24], [127.73, 26.26]] }],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    SYS5G, TS23501, TS33501, TS23401, TS29281, TS38331, SOUMU5G,
    RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(6888, "CGN の要件"), RFC(6598, "CGN 用の共有アドレス"),
    RFC(6877, "464XLAT"), RFC(6147, "DNS64"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    RFC(8446, "TLS 1.3"), RFC(9110, "HTTP の意味"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- スマホ ---------------- */
    {
      id: "phone", l: "スマホ", full: "スマートフォン（UE）", zone: "ue", col: 0, row: 1, icon: "device-mobile", t: false,
      d: "携帯会社の網につながる利用者の端末。3GPP の仕様では UE（User Equipment）と呼び、加入者の情報と鍵を持つ USIM と、通信をする本体（ME）からなる。",
      s: [TS23501, TS33501],
      r: "このシナリオの出発点。電源を入れて網に登録し、データの通り道（PDU セッション）を作ってから、ブラウザで https://www.example.jp/ を開く。",
      c: [
        {
          id: "ph-usim", l: "USIM", t: false, ly: "L2",
          d: "携帯会社が発行する加入者の情報（SUPI）と、網と共有する秘密の鍵を収めたアプリケーション。SIM カードや eSIM の中で動き、認証の計算をする。",
          s: [TS33501],
          r: "網に「自分は正しい加入者だ」と証明する計算と、網が本物かを確かめる計算をする。",
          rel: ["udm-aka"],
          c: [
            { id: "ph-esim", l: "eSIM", ly: "L2", r: "カードを差す代わりに、端末に組み込んだ SIM に契約の情報を書き込んで使う。中で動く USIM の働きは同じ。" },
            {
              id: "ph-supi", l: "SUPI", full: "SUPI（加入者の永続的な識別子）", t: false, ly: "L2", v: "imsi-（MCC＋MNC＋加入者番号）",
              d: "5G で加入者を世界で一意に表す識別子。LTE の EPC とつなぐため、携帯電話では IMSI の形にする。国の番号（MCC）と携帯会社の番号（MNC）を含む。",
              s: [TS23501],
              r: "加入者そのものを表す番号。盗み見られると居場所を追われるので、無線にはそのまま流さない。",
              c: [
                {
                  id: "ph-suci", l: "SUCI", full: "SUCI（秘匿した加入者識別子）", t: false, ly: "L2",
                  d: "SUPI を携帯会社（ホーム網）の公開鍵で暗号化した識別子。復号できるのはホーム網の UDM だけ。",
                  s: [TS23501, TS33501],
                  r: "登録のとき、SUPI の代わりにこれを送る。電波を傍受されても加入者が分からない。",
                  rel: ["udm-sidf"],
                },
              ],
            },
            { id: "ph-imei", l: "IMEI", ly: "L2", r: "端末そのものの番号。加入者を表す SUPI（IMSI）とは別物で、SIM を差し替えても変わらない。" },
          ],
        },
        {
          id: "ph-rrc", l: "RRC", full: "RRC（無線リソース制御）", t: false, ly: "L2",
          d: "端末と基地局の間で、無線の接続を作る・設定する・切り替える・休ませるための制御のプロトコル。",
          s: [TS38331],
          r: "まず基地局との無線の接続を作る。NAS のメッセージもこの接続に乗せて運ぶ。",
          rel: ["gnb-cell"],
          c: [
            {
              id: "ph-rrcstate", l: "RRCの状態", t: false, ly: "L2", v: "RRC_CONNECTED／RRC_INACTIVE／RRC_IDLE",
              d: "5G の端末の無線の状態。接続中（CONNECTED）、接続を覚えたまま休む（INACTIVE）、接続のない待ち受け（IDLE）の3つ。",
              s: [TS38331],
              r: "通信が途切れると INACTIVE や IDLE に移って電池を節約し、待ち受けの間は呼び出し（ページング）を聞く。",
              rel: ["amf-page"],
            },
          ],
        },
        {
          id: "ph-nas", l: "NAS", full: "NAS（端末とコアの間の制御）", t: false, ly: "L2",
          d: "端末とコアネットワーク（AMF）の間でやり取りする制御のメッセージ。登録や移動を扱う部分（NAS-MM）と、セッションを扱う部分（NAS-SM）がある。",
          s: [SYS5G],
          r: "基地局は中身を読まずに AMF へ運ぶ。登録の申し込みや PDU セッションの要求はこれで送る。",
          rel: ["amf-reg"],
          c: [
            {
              id: "ph-reg", l: "登録（Registration）", t: false, ly: "L2",
              d: "端末が網に「ここにいて、使えます」と知らせる手順。認証と鍵の取り決めを経て、網から一時的な識別子をもらう。",
              s: [TS23501],
              r: "電源を入れたら最初に行う。登録が済むまではデータの通信はできない。",
            },
          ],
        },
        {
          id: "ph-pdu", l: "PDUセッション", t: false, ly: "L3",
          d: "端末とデータネットワーク（インターネットなど）の間のつながり。端末から UPF までを1本の通り道として扱い、IP アドレスもこの単位で割り当てる。",
          s: [TS23501, SYS5G],
          r: "登録のあと、インターネットへ出るための通り道を SMF に作ってもらう。",
          rel: ["smf-sess"],
          c: [
            {
              id: "ph-dnn", l: "DNN（APN）", t: false, ly: "L3", v: "internet（仮の例）",
              d: "つなぐ先のデータネットワークの名前。5G の DNN は LTE の APN と同じ意味の識別子。",
              s: [TS23501],
              r: "「インターネット用」の名前を指定する。携帯会社はこれでつなぐ先や料金の扱いを決める。",
            },
            {
              id: "ph-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.160.0.5", v6: "2001:db8:5:1::a",
              r: "スマホの住所。IPv4 は SMF が割り当てた私設のアドレスで、インターネットへ出るときは CGN が置き換える。",
              rel: ["smf-ip"],
              c: [
                { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:5:1::/64 ＋ ::a", r: "RA で届いた /64 のプレフィックスに、自分で決めたインタフェース ID を足してアドレスを作る。", rel: ["upf-ra"] },
              ],
            },
            {
              id: "ph-pco", l: "PCO", full: "PCO（プロトコル設定オプション）", t: false, ly: "L3", v4: "DNS 198.51.100.53", v6: "DNS 2001:db8:53::53",
              d: "PDU セッションを作るとき、SMF が端末へ設定（DNS サーバーのアドレス、IPv4 の MTU など）を渡すための欄。",
              s: [TS23501],
              r: "DHCP の代わりに、ここで DNS サーバーのアドレスをもらう。",
              rel: ["dns"],
            },
          ],
        },
        {
          id: "ph-https", l: "HTTPS", ly: "L7",
          r: "ブラウザが https://www.example.jp/ を開く。TCP と TLS の上で HTTP を送る流れは自宅の光回線と同じ。",
          rel: ["web-tls"],
          c: [
            { id: "ph-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で Web サーバーと TCP の接続を作る。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "ph-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "宛先は HTTPS の 443 番。IPv4 では CGN が送信元のポート番号を置き換える。", rel: ["cgn-napt"] },
            { id: "ph-tls", l: "TLS 1.3", ly: "TLS", r: "無線の区間は基地局との間で暗号化されるが、それとは別に端から端まで TLS で暗号化する。携帯会社からも中身は見えない。", rel: ["gnb-as"] },
            { id: "ph-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 10.160.0.5、宛先 192.0.2.80。CGN を通ると送信元が 203.0.113.7 に変わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "ph-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:5:1::a、宛先 2001:db8:80::80。書き換えなしで届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        { id: "ph-tether", l: "テザリング", ly: "L3", r: "PC をスマホにつなぐと、スマホが NAT をして CGN と合わせて2回変換になる（IPv4 のとき）。" },
      ],
    },

    /* ---------------- 基地局 ---------------- */
    {
      id: "gnb", l: "基地局", full: "5G の基地局（gNB）", zone: "ran", col: 0, row: 1, icon: "antenna", t: "基地局",
      r: "スマホと電波でやり取りし、制御のメッセージは AMF へ、データは UPF へ送る。LTE の基地局は eNB（eNodeB）と呼ぶ。",
      c: [
        {
          id: "gnb-radio", l: "5G", full: "5G の無線（NR）", ly: "L2",
          r: "スマホとの間の電波。日本では 3.7GHz 帯・4.5GHz 帯・28GHz 帯などが 5G に割り当てられている。",
          c: [
            { id: "gnb-ofdma", l: "OFDMA", tc: ["sc"], ly: "L2", r: "周波数と時間を細かく区切り、同じ時間に複数のスマホへ割り当てる。" },
            { id: "gnb-mimo", l: "MIMO", ly: "L2", r: "基地局とスマホの複数のアンテナで、同時に複数のデータを送って速くする。" },
            { id: "gnb-beam", l: "ビームフォーミング", ly: "L2", r: "高い周波数は遠くへ届きにくいので、電波をスマホの方向へ集めて補う。" },
            { id: "gnb-ca", l: "キャリアアグリゲーション", ly: "L2", r: "周波数の違う電波を束ねて、1台のスマホの速度を上げる。" },
            {
              id: "gnb-band", l: "5Gの周波数帯", t: false, ly: "L2", v: "3.7GHz帯・4.5GHz帯（100MHz幅）、28GHz帯（400MHz幅）",
              d: "2019年に総務省が 5G 用に割り当てた周波数帯。3.7GHz 帯・4.5GHz 帯は1枠 100MHz 幅、28GHz 帯は1枠 400MHz 幅で、携帯会社4者に配った。",
              s: [SOUMU5G],
              r: "幅が広いほど速く送れる。28GHz 帯は特に速いが、届く範囲が狭い。",
            },
          ],
        },
        {
          id: "gnb-cell", l: "セル", t: false, ly: "L2",
          d: "1つの基地局（のアンテナ）の電波が届き、端末がつながれる範囲。端末は同期の信号と報知情報を受けて、つなぐセルを選ぶ。",
          s: [TS38331],
          r: "スマホは電波の強いセルを選んでつなぐ。移動して別のセルに移るときはハンドオーバーで切り替える。",
          c: [
            { id: "gnb-ho", l: "ハンドオーバー", ly: "L2", r: "歩きながらでも、通信を切らずに隣の基地局へ切り替える。UPF までの通り道は付け替えるだけ。", rel: ["upf-anchor"] },
          ],
        },
        {
          id: "gnb-as", l: "無線区間の暗号化", t: false, ly: "L2",
          d: "端末と基地局の間で、制御のメッセージとユーザーのデータを暗号化・改ざん検知する仕組み（AS セキュリティ）。鍵は登録のときの認証から作る。",
          s: [TS33501],
          r: "電波を傍受されても読めないようにする。基地局で復号するので、その先は GTP-U で運ぶ。",
          rel: ["udm-aka"],
        },
        {
          id: "gnb-n3", l: "GTP-U", full: "GTP-U（N3 のトンネル）", t: false, ly: "L3", v: "UDP 2152",
          d: "携帯の網の中で、端末の IP パケットを丸ごと包んで運ぶトンネルのプロトコル。UDP の 2152 番を使い、TEID で通り道を見分ける。",
          s: [TS29281, SYS5G],
          r: "スマホのパケットを包み、基地局 198.51.100.10 から UPF 198.51.100.20 へ送る。この区間を N3 と呼ぶ。",
          rel: ["upf-n3"],
          c: [
            { id: "gnb-tunnel", l: "トンネリング", ly: "L3", r: "外側の IP ヘッダーは基地局と UPF のアドレス。携帯の網はスマホの宛先を見ずに運べる。" },
            {
              id: "gnb-teid", l: "TEID", full: "TEID（トンネルの番号）", t: false, ly: "L3", v: "上り 0x0000A001",
              d: "GTP-U のトンネルの受け側を表す32ビットの番号。受け側が値を決めて送り側に知らせる。",
              s: [TS29281],
              r: "UPF はこの番号を見て、どのスマホのどの PDU セッションのパケットかを知る。",
              c: [{ id: "hdr-gtpu", hdr: "gtpu" }],
            },
            { id: "gnb-udp", l: "UDP", ly: "L4", r: "GTP-U は UDP に乗る。再送は中身の TCP に任せる。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        {
          id: "gnb-n2", l: "N2", full: "N2（基地局と AMF の間）", t: false, ly: "L3",
          d: "基地局と AMF の間の制御の区間。NAS のメッセージや、セッション・ハンドオーバーの制御を SCTP で確実に運ぶ。",
          s: [SYS5G, TS23501],
          r: "スマホの NAS のメッセージを包んで AMF へ届ける。",
          rel: ["amf"],
        },
        { id: "gnb-sa", l: "5G の SA 方式と NSA 方式", ly: "L2", r: "ここでは 5G のコア（5GC）につながる SA 方式。NSA 方式なら制御は LTE の基地局と EPC が受け持つ。", rel: ["amf-mme"] },
      ],
    },

    /* ---------------- コアネットワーク：制御 ---------------- */
    {
      id: "amf", l: "AMF", full: "AMF（接続と移動の管理）", zone: "cp", col: 0, row: 1, icon: "id-badge-2", t: false,
      d: "5G のコアネットワークで、端末の登録・接続・居場所・移動を管理する機能。端末との NAS を終端し、NAS の暗号化と改ざん検知を行う。",
      s: [TS23501, SYS5G],
      r: "スマホの登録を受け付け、認証を AUSF・UDM に頼み、セッションの要求は SMF へ取り次ぐ。",
      c: [
        { id: "amf-reg", l: "登録の管理", t: false, ly: "L2", d: "どの端末が網に登録しているかを管理し、認証が済んだ端末に一時的な識別子（5G-GUTI）を割り当てること。", s: [TS23501], r: "認証が済んだら、以後 SUCI の代わりに使う一時的な番号（5G-GUTI）を渡す。", rel: ["ph-reg"] },
        { id: "amf-page", l: "ページング", t: false, ly: "L2", d: "待ち受け中（IDLE）の端末宛てにデータが来たとき、その端末がいそうな範囲の基地局から呼び出すこと。", s: [TS23501, TS38331], r: "スマホが休んでいる間に返事が届いたら、呼び出して接続を戻させる。", rel: ["ph-rrcstate"] },
        { id: "amf-slice", l: "ネットワークスライシング", ly: "L3", v: "S-NSSAI：SST 1（eMBB）", r: "どのスライスを使うかを決める。Web はふつうの大容量向け（SST 1 の eMBB）。" },
        { id: "amf-mme", l: "MME（LTE）", t: false, ly: "L2", d: "LTE のコア（EPC）で、NAS の処理と暗号化、待ち受け中の端末の呼び出し、ゲートウェイの選択などをする機能。5G の AMF に近い役。", s: [TS23401], r: "LTE でつなぐと、AMF の代わりに MME が登録と移動を扱う。" },
      ],
    },
    {
      id: "udm", l: "UDM／AUSF", full: "UDM・AUSF（加入者の情報と認証）", zone: "cp", col: 1, row: 1, icon: "fingerprint", t: false,
      d: "UDM は加入者の情報（SUPI・契約）を管理し、認証に使う値を作る。AUSF は 3GPP の認証を行う。LTE では HSS がこの役を持つ。",
      s: [TS23501, SYS5G],
      r: "スマホが本当に契約している加入者かを確かめ、使ってよいサービスを教える。",
      c: [
        { id: "udm-sidf", l: "SUCIの復号", t: false, ly: "L2", d: "UDM の中の SIDF が、秘密鍵で SUCI を元の SUPI に戻すこと。ホーム網の中だけで行う。", s: [TS33501], r: "スマホが送った SUCI を SUPI に戻し、どの加入者かを知る。", rel: ["ph-suci"] },
        {
          id: "udm-aka", l: "5G AKA", t: false, ly: "L2",
          d: "USIM と網が同じ秘密の鍵を持っていることを、乱数への答えで互いに確かめる 5G の認証方式。成功すると両方で暗号の鍵を作る。",
          s: [TS33501],
          r: "スマホと網がお互いを確かめ、NAS と無線区間の暗号の鍵を作る。",
          rel: ["ph-usim", "gnb-as"],
          c: [
            { id: "udm-rand", l: "RANDとAUTN", t: false, ly: "L2", d: "網から端末に送る乱数（RAND）と、網が本物であることを示す値（AUTN）。USIM が AUTN を確かめてから答えを計算する。", s: [TS33501], r: "USIM は AUTN を確かめて、偽の基地局や古いやり取りの使い回しを見抜く。" },
            { id: "udm-res", l: "RES*", t: false, ly: "L2", d: "USIM の計算から端末が作って返す答え。網は前もって計算した期待値と比べて端末を認証する。", s: [TS33501], r: "答えが期待値と合えば、スマホは正しい加入者だと分かる。" },
            { id: "udm-cr", l: "チャレンジレスポンス認証", ly: "L2", r: "毎回違う乱数に、共有の鍵で計算した答えを返す考え方。鍵そのものは電波に流れない。" },
          ],
        },
        { id: "udm-sub", l: "契約の情報", t: false, ly: "L3", d: "加入者が使える DNN・スライス・通信速度の上限・ローミングの可否など。UDM が持ち、AMF や SMF に渡す。", s: [TS23501], r: "「この加入者は DNN internet を使ってよい」と SMF に答える。" },
        { id: "udm-roam", l: "ローミング", ly: "L2", r: "海外では現地の会社の網につなぐが、認証はホーム網の UDM・AUSF が行う。" },
      ],
    },
    {
      id: "smf", l: "SMF", full: "SMF（セッションの管理）", zone: "cp", col: 2, row: 1, icon: "settings", t: false,
      d: "5G のコアネットワークで、PDU セッションの確立・変更・解放、端末の IP アドレスの割り当て、UPF の選択と制御を行う機能。",
      s: [TS23501],
      r: "スマホの PDU セッションを作る。アドレスを決め、UPF にパケットの扱い方を指示する。",
      c: [
        { id: "smf-sess", l: "PDUセッションの確立", t: false, ly: "L3", d: "端末の要求を受けて契約を確かめ、UPF を選び、基地局と UPF の間のトンネルを作らせる手順。", s: [TS23501], r: "スマホの要求を受けて、通り道を作り、結果を AMF 経由で返す。", rel: ["ph-pdu"] },
        { id: "smf-ip", l: "IPアドレスの割り当て", t: false, ly: "L3", v4: "10.160.0.5", v6: "2001:db8:5:1::/64", d: "SMF が PDU セッションごとに、IPv4 アドレスや IPv6 の /64 プレフィックスを端末に割り当てること。", s: [TS23501], r: "IPv4 は NAS のメッセージでアドレスを渡す。IPv6 は /64 だけを決め、RA で知らせる。", rel: ["ph-addr"] },
        { id: "smf-n4", l: "N4（PFCP）", t: false, ly: "L3", d: "SMF が UPF に、パケットの見分け方・転送先・QoS などのルールを設定する区間。プロトコルは PFCP。", s: [TS23501], r: "「この TEID で来たら N6 へ」「宛先 10.160.0.5 は基地局へ包んで送る」と UPF に教える。", rel: ["upf"] },
        { id: "smf-qos", l: "QoS", full: "QoS フロー（5QI）", ly: "L3", v: "5QI 9（例：Web などの TCP の通信）", r: "通信の種類ごとに優先度や遅延の目安を決める。Web はふつうの優先度の 5QI 8・9 の例。" },
        { id: "smf-gw", l: "S-GW・P-GW（LTE）", t: false, ly: "L3", d: "LTE の EPC のゲートウェイ。S-GW は基地局からのデータを受ける拠点、P-GW は外のネットワークへの出口で、端末の IP アドレスも割り当てる。", s: [TS23401], r: "LTE では P-GW が SMF と UPF の役を、S-GW が基地局側の UPF の役を受け持つ。" },
      ],
    },

    /* ---------------- コアネットワーク：データの通り道 ---------------- */
    {
      id: "upf", l: "UPF", full: "UPF（ユーザーデータの転送）", zone: "up", col: 0, row: 1, icon: "arrows-exchange", t: false,
      d: "5G のコアネットワークで、端末のデータを転送する機能。PDU セッションの出口として外のデータネットワークとつながる。",
      s: [TS23501, SYS5G],
      r: "基地局から届いた GTP-U をほどいてインターネット側へ出し、返事は包み直して基地局へ送る。",
      c: [
        { id: "upf-n3", l: "N3 の終端", t: false, ly: "L3", v: "198.51.100.20", d: "基地局からの GTP-U のトンネルの、UPF 側の端。TEID でセッションを見分けて包みを外す。", s: [TS23501, TS29281], r: "TEID 0x0000A001 を見てスマホのセッションだと知り、外側のヘッダーを外す。", rel: ["gnb-teid"] },
        { id: "upf-anchor", l: "PDUセッションアンカー", t: false, ly: "L3", d: "PDU セッションの外側の出入口になる UPF。端末が基地局を移っても、ここは変わらない。", s: [TS23501], r: "スマホが移動して基地局が変わっても、IP アドレスとこの出口は同じまま。", rel: ["gnb-ho"] },
        { id: "upf-n6", l: "N6", full: "N6（データネットワークへの出口）", t: false, ly: "L3", d: "UPF とデータネットワーク（インターネットなど）の間の区間。ここから先はふつうの IP パケットとして流れる。", s: [TS23501], r: "包みを外したパケットを、IPv4 なら CGN へ、IPv6 ならそのままインターネットへ。" },
        { id: "upf-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:5:1::/64", r: "SMF が作った RA を UPF 経由でスマホに送る。スマホはこれでアドレスを作る。", rel: ["ph-slaac"] },
      ],
    },
    {
      id: "dns", l: "DNS", full: "携帯会社の DNS サーバー（フルサービスリゾルバー）", zone: "up", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "スマホが PCO で教わった DNS サーバー。www.example.jp の答えを、ルートから順にたどって探してくる。",
      c: [
        { id: "dns-a", l: "Aレコード", ly: "L7", ip: 4, v: "www.example.jp → 192.0.2.80", r: "IPv4 の宛先。" },
        { id: "dns-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "www.example.jp → 2001:db8:80::80", r: "IPv6 の宛先。" },
        { id: "dns-64", l: "DNS64", ly: "L7", ip: 6, r: "IPv6 だけで運用する携帯会社では、AAAA がない名前に AAAA を作って返し、NAT64 で IPv4 のサーバーへつなぐ（464XLAT）。ここではサーバーに AAAA があるので使わない。" },
      ],
    },
    {
      id: "cgn", l: "CGN", full: "キャリアグレード NAT（CGN）", zone: "up", col: 1, row: 1, icon: "arrows-shuffle", t: false,
      d: "通信事業者の網の中に置き、多くの契約者で少ないグローバル IPv4 アドレスを共有させる NAT。中身は NAPT で、契約者ごとのポート数の制限などが求められる。",
      s: [RFC(6888, "CGN の要件")],
      r: "スマホの私設のアドレスを、インターネットで通じるアドレスに置き換える。IPv6 は変換せずに通す。",
      c: [
        { id: "cgn-napt", l: "NAPT", ly: "L4", ip: 4, v: "10.160.0.5:50000 → 203.0.113.7:40001", r: "送信元のアドレスとポート番号を書き換え、対応を覚える。返事は逆に戻す。", rel: ["ph-port"] },
        { id: "cgn-limit", l: "ポート数の制限", t: false, ly: "L4", ip: 4, v: "例：1契約者あたり 1024 個", d: "CGN が1人の契約者に割り当てる外側のポート番号の数に上限を設けること。1人が使い切ってほかの契約者が通信できなくなるのを防ぐ。", s: [RFC(6888, "CGN の要件")], r: "1つの 203.0.113.7 を多くのスマホで分け合うので、1台が使えるポート番号には上限がある。" },
        { id: "cgn-shared", l: "共有アドレス", t: false, ly: "L3", ip: 4, v: "100.64.0.0/10", d: "CGN の内側で使うために予約された IPv4 アドレスの範囲。契約者の家の私設アドレスとぶつからない。", s: [RFC(6598, "CGN 用の共有アドレス")], r: "携帯会社によっては、スマホに 10/8 ではなくこの範囲を配る。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "ix", l: "BGPルーター", full: "インターネットのルーター（IX でつなぐ）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "携帯会社の AS とデータセンターの AS を IX でつなぎ、BGP で経路を交換する。",
      c: [
        { id: "ix-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "携帯会社もデータセンターもそれぞれ1つの AS。" },
        { id: "ix-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "大手町の IX で、携帯会社とデータセンターのネットワークがつながる。" },
      ],
    },

    /* ---------------- データセンター ---------------- */
    {
      id: "web", l: "Web", full: "Web サーバー（www.example.jp）", zone: "dc", col: 0, row: 1, icon: "server", t: false,
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      d: "HTTP の要求を受けて、ページを返すサーバー。",
      s: [RFC(9110, "HTTP の意味")],
      r: "スマホからの要求に答える。相手が光回線の PC でもスマホでも、届くのはふつうの IP パケット。",
      c: [
        { id: "web-tls", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：www.example.jp", r: "TLS 1.3 のハンドシェイクで送り、www.example.jp の持ち主であることを示す。", rel: ["ph-tls"] },
        { id: "web-src", l: "送信元のアドレス", t: false, ly: "L3", v4: "203.0.113.7:40001", v6: "2001:db8:5:1::a", d: "サーバーが受け取ったパケットの送信元。NAT を通っていれば、変換後のアドレスとポート番号が見える。", s: [RFC(791, "IPv4")], r: "IPv4 では CGN のアドレスしか見えず、多くのスマホが同じアドレスに見える。記録にはポート番号も残す。" },
        { id: "web-status", l: "ステータスコード", ly: "L7", v: "200 OK", r: "要求の結果を表す3けたの番号。200 は成功。" },
      ],
    },
  ],

  links: [
    ["phone", "gnb"], ["gnb", "amf"], ["amf", "udm"], ["amf", "smf"], ["smf", "udm"], ["smf", "upf"],
    ["gnb", "upf"], ["upf", "dns"], ["upf", "cgn"], ["cgn", "ix"], ["dns", "ix"], ["ix", "web"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "スマホの電源を入れる。基地局の同期の信号と報知情報を受けて、つなぐセルを選ぶ。", path: ["phone", "gnb"], on: ["gnb-cell", "gnb-radio", "gnb-band"] },
    { t: "ランダムアクセスで基地局に呼びかけ、RRC の接続を作る。スマホは RRC_CONNECTED になる。", path: ["phone", "gnb", "phone"], on: ["ph-rrc", "ph-rrcstate"] },
    { t: "NAS の登録の申し込みを送る。加入者の番号は SUCI（SUPI を暗号化したもの）にして入れる。基地局は N2 で AMF へ運ぶ。", path: ["phone", "gnb", "amf"], on: ["ph-nas", "ph-reg", "ph-suci", "gnb-n2", "amf-reg"] },
    { t: "AMF が AUSF・UDM に認証を頼む。UDM は SUCI を SUPI に戻し、RAND・AUTN と期待する答えを作る。", path: ["amf", "udm"], on: ["udm-sidf", "ph-supi", "udm-aka"] },
    { t: "AMF が RAND と AUTN をスマホへ送る。USIM は AUTN で網が本物かを確かめ、答え RES* を返す。網は期待値と比べてスマホを認証する（5G AKA）。", path: ["amf", "gnb", "phone", "gnb", "amf", "udm"], on: ["ph-usim", "udm-rand", "udm-res", "udm-cr"] },
    { t: "認証から作った鍵で、NAS と無線区間の暗号化を始める。AMF は登録を受け付け、一時的な番号（5G-GUTI）とスライスを渡す。", path: ["amf", "gnb", "phone"], on: ["amf-reg", "gnb-as", "amf-slice"] },
    { t: "PDU セッションを要求する。DNN（internet）を指定し、AMF が SMF へ取り次ぐ。", path: ["phone", "gnb", "amf", "smf"], on: ["ph-pdu", "ph-dnn", "smf-sess"] },
    { t: "SMF が UDM で契約を確かめ、UPF を選んで N4 でルール（TEID、転送先、QoS）を設定する。", path: ["smf", "udm", "smf", "upf"], on: ["udm-sub", "smf-n4", "smf-qos"] },
    { ip: 4, t: "SMF が IPv4 アドレス 10.160.0.5 を割り当て、PCO で DNS サーバーのアドレスを付けて返す。基地局には UPF 側の TEID が届き、GTP-U の通り道ができる。", path: ["smf", "amf", "gnb", "phone"], on: ["smf-ip", "ph-addr", "ph-pco", "gnb-n3", "gnb-teid"] },
    { ip: 6, t: "SMF が /64 のプレフィックス 2001:db8:5:1::/64 を決め、PCO で DNS サーバーのアドレスを付けて返す。基地局には UPF 側の TEID が届く。", path: ["smf", "amf", "gnb", "phone"], on: ["smf-ip", "ph-pco", "gnb-n3", "gnb-teid"] },
    { ip: 6, t: "UPF 経由で RA が届く。スマホはプレフィックスに自分のインタフェース ID を足してアドレスを作る（SLAAC）。", path: ["upf", "gnb", "phone"], on: ["upf-ra", "ph-slaac", "ph-addr"] },
    { t: "ブラウザに https://www.example.jp/ と入れる。DNS の問い合わせが電波で基地局へ届き、GTP-U に包まれて UPF へ、そこから DNS サーバーへ。", path: ["phone", "gnb", "upf", "dns"], on: ["ph-https", "gnb-tunnel", "gnb-udp", "upf-n3", "dns"] },
    { ip: 4, t: "DNS サーバーがルートから順にたどり、A レコード 192.0.2.80 を得てスマホへ返す。", path: ["dns", "ix", "dns", "upf", "gnb", "phone"], on: ["dns-a"] },
    { ip: 6, t: "DNS サーバーがルートから順にたどり、AAAA レコード 2001:db8:80::80 を得てスマホへ返す。", path: ["dns", "ix", "dns", "upf", "gnb", "phone"], on: ["dns-aaaa", "dns-64"] },
    { t: "TCP の SYN を送る。電波の区間は OFDMA・MIMO で割り当てられた枠で送り、基地局が復号して GTP-U に包む。", path: ["phone", "gnb"], on: ["ph-3way", "ph-port", "gnb-ofdma", "gnb-mimo", "gnb-as"] },
    { t: "GTP-U のパケットは海底ケーブルと基幹回線を通って大阪の UPF へ。UPF は TEID でセッションを見分け、包みを外して N6 へ出す。", path: ["gnb", "upf"], on: ["gnb-teid", "upf-n3", "upf-anchor", "upf-n6"] },
    { ip: 4, t: "CGN が送信元を 10.160.0.5:50000 から 203.0.113.7:40001 に書き換え、東京の IX を通って Web サーバーへ。", path: ["upf", "cgn", "ix", "web"], on: ["cgn-napt", "cgn-limit", "ph-ip4hdr", "ix-as", "ix-ix"] },
    { ip: 6, t: "IPv6 は CGN で書き換えずに、送信元 2001:db8:5:1::a のまま東京の IX を通って Web サーバーへ。", path: ["upf", "cgn", "ix", "web"], on: ["ph-ip6hdr", "ix-as", "ix-ix"] },
    { t: "Web サーバーが SYN/ACK を返す。UPF は宛先のアドレスでスマホのセッションを見つけ、基地局の TEID で包んで送る。基地局が電波でスマホへ届け、ACK で接続ができる。", path: ["web", "ix", "cgn", "upf", "gnb", "phone"], on: ["web-src", "smf-n4", "gnb-n3", "ph-3way"] },
    { t: "TLS 1.3 のハンドシェイク。サーバー証明書を確かめて鍵を決める。携帯会社の機器から見えるのは暗号化された中身だけ。", path: ["phone", "gnb", "upf", "cgn", "ix", "web", "ix", "cgn", "upf", "gnb", "phone"], on: ["ph-tls", "web-tls"] },
    { t: "暗号化した GET を送り、200 OK と HTML が同じ道を戻る。IPv4 では CGN が宛先を 10.160.0.5:50000 に戻す。", path: ["phone", "gnb", "upf", "cgn", "ix", "web", "ix", "cgn", "upf", "gnb", "phone"], on: ["web-status", "cgn-napt"] },
    { t: "しばらく使わないと RRC_INACTIVE や RRC_IDLE に移って電池を節約する。届くデータがあれば AMF がページングで呼び出す。", path: ["amf", "gnb", "phone"], on: ["ph-rrcstate", "amf-page"] },
    { t: "歩いて隣のセルに移ると、ハンドオーバーで基地局を切り替える。UPF はアンカーのままなので、IP アドレスも TCP の接続も切れない。", path: ["phone", "gnb", "upf"], on: ["gnb-ho", "upf-anchor"] },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    gtpu: {
      title: "GTP-U ヘッダー（N3）", src: [TS29281, TS23501],
      fields: [
        ["バージョン", 3, "1（GTPv1）。"], ["PT", 1, "1 なら GTP（0 は課金用の GTP'）。"], ["予約", 1, "0。"],
        ["E", 1, "拡張ヘッダーがあれば 1。5G の N3 では QFI を運ぶ拡張ヘッダーを付ける。"], ["S", 1, "シーケンス番号の欄を使うなら 1。"], ["PN", 1, "N-PDU 番号の欄を使うなら 1。"],
        ["メッセージタイプ", 8, "ユーザーのデータを運ぶ G-PDU は 255。"], ["長さ", 16, "最初の8バイトより後ろの長さ（バイト）。"],
        ["TEID", 32, "受け側のトンネルの番号。上りは UPF が決めた 0x0000A001。"],
        ["シーケンス番号・N-PDU 番号・次の拡張ヘッダーの種類", 32, "E・S・PN のどれかが 1 のときだけ付く欄。"],
        ["拡張ヘッダー（PDU Session Container）", 0, "QoS フローの番号（QFI）などを入れる。"],
        ["中身（T-PDU）", 0, "スマホの IP パケットそのもの。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17（GTP-U の外側の IP ヘッダーでは 17）。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "10.160.0.5（CGN のあとは 203.0.113.7）。"], ["宛先IPアドレス", 32, "192.0.2.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:5:1::a。"], ["宛先IPアドレス", 128, "2001:db8:80::80。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（CGN のあとは 40001）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー（GTP-U を運ぶ）", src: [RFC(768, "UDP"), TS29281],
      fields: [
        ["送信元ポート", 16, "送り側が選んだ番号。"], ["宛先ポート", 16, "GTP-U は 2152。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
  },
};
