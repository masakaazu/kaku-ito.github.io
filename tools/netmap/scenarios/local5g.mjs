/*
  シナリオ45：沖縄・うるま市の工場のローカル 5G で、検査カメラと自動搬送ロボット（AGV）をつなぐ

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  工場が自分の敷地に基地局（gNB）と 5G のコア（AMF・SMF・UPF など）を置く、オンプレミス型のスタンドアローン（SA）のローカル 5G。
  利用者のデータ（カメラの画像・判定結果・AGV への指示）は工場の外へ出ず、構内の UPF から MEC サーバーと工場の LAN の PLC へ行く。
  東京のクラウドへは、運用の記録・SIM の管理・AI のモデルの配信だけを IPsec の VPN で送る。
  工場の場所（中城湾港新港地区あたり）、機器の構成とアドレスは仮の例。
  5G のコアの各機能・スライスの SST・5QI・エッジコンピューティングは 3GPP TS 23.501、5G AKA と SUCI は TS 33.501、
  GTP-U は TS 29.281、gNB の CU と DU の分け方は TS 38.401、URLLC の無線の仕組みは TS 38.300、
  ローカル 5G の周波数・自己土地利用・NSA のアンカー・IMSI（999-002）は総務省「ローカル５Ｇ導入に関するガイドライン」で確かめた。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx）を使う。構内のアドレスは私設の 10/8・172.16/12・192.168/16 の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const TS23501 = { label: "3GPP TS 23.501（5G システムの構成）V16.6.0", href: "https://www.etsi.org/deliver/etsi_ts/123500_123599/123501/16.06.00_60/ts_123501v160600p.pdf" };
const TS23502 = { label: "3GPP TS 23.502（5G システムの手順）V16.5.0", href: "https://www.etsi.org/deliver/etsi_ts/123500_123599/123502/16.05.00_60/ts_123502v160500p.pdf" };
const TS33501 = { label: "3GPP TS 33.501（5G システムのセキュリティ）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/133500_133599/133501/16.03.00_60/ts_133501v160300p.pdf" };
const TS29281 = { label: "3GPP TS 29.281（GTP-U）V16.1.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129281/16.01.00_60/ts_129281v160100p.pdf" };
const TS29244 = { label: "3GPP TS 29.244（PFCP：N4 のプロトコル）V16.4.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129244/16.04.00_60/ts_129244v160400p.pdf" };
const TS38300 = { label: "3GPP TS 38.300（NR と NG-RAN の全体の説明）V16.2.0", href: "https://www.etsi.org/deliver/etsi_ts/138300_138399/138300/16.02.00_60/ts_138300v160200p.pdf" };
const TS38401 = { label: "3GPP TS 38.401（NG-RAN の構成：gNB-CU と gNB-DU）V16.3.0", href: "https://www.etsi.org/deliver/etsi_ts/138400_138499/138401/16.03.00_60/ts_138401v160300p.pdf" };
const ORAN = { label: "O-RAN Alliance「O-RAN Specifications」（フロントホールの 7.2x 分割など）", href: "https://www.o-ran.org/specifications" };
const L5GGL = { label: "総務省「ローカル５Ｇ導入に関するガイドライン」（令和元年12月、令和7年8月最終改定）", href: "https://www.soumu.go.jp/main_content/001023991.pdf" };
const L5GOV = { label: "総務省「ローカル５Ｇの概要」（別紙１）", href: "https://www.soumu.go.jp/main_content/000738533.pdf" };
const L5GWP = { label: "総務省 令和2年版 情報通信白書「ローカル5Gの導入」", href: "https://www.soumu.go.jp/johotsusintokei/whitepaper/ja/r02/html/nd124420.html" };
const SOUMU5G = { label: "総務省「省令等改正案の概要」（5G の主要性能：1ミリ秒程度の遅延）", href: "https://www.soumu.go.jp/main_content/000646535.pdf" };
const ETSIMEC = { label: "ETSI「Multi-access Edge Computing（MEC）」", href: "https://www.etsi.org/technologies/multi-access-edge-computing" };
const MODBUS = { label: "Modbus Organization「MODBUS Messaging on TCP/IP Implementation Guide V1.0b」", href: "https://www.modbus.org/docs/Modbus_Messaging_Implementation_Guide_V1_0b.pdf" };
const L5GPUSH = { label: "総務省「ローカル5Gの普及展開に向けて」（令和3年12月、AI 画像解析による目視検査の自動化や AGV の遠隔制御の実証）", href: "https://www.soumu.go.jp/main_content/000802944.pdf" };
const IPAICS = { label: "IPA「産業用制御システム向け侵入検知製品等の導入手引書」", href: "https://www.ipa.go.jp/security/controlsystem/icsidshandbook.html" };
const IANA = (port, name) => ({ label: `IANA「Service Name and Transport Protocol Port Number Registry」（${port} ${name}）`, href: `https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=${port}` });

export default {
  id: "local5g",
  order: 45,
  title: "沖縄の工場のローカル 5G で、自動搬送ロボットと検査カメラをつなぐ",
  lead: "うるま市の工場で、検査カメラ付きの端末が構内の基地局と 5G のコアに登録し、画像を MEC サーバーの AI で判定して、結果を PLC と自動搬送ロボットに届けるまで。管理だけは東京のクラウドへ。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "floor", label: "工場の製造ライン（5G の端末）", place: "uruma", line: 0 },
    { id: "ran", label: "構内の基地局（gNB）", place: "uruma", line: 0 },
    { id: "core", label: "構内の 5G コア（オンプレミス）", place: "uruma", line: 1 },
    { id: "edge", label: "工場のサーバー室（MEC）", place: "uruma", line: 1 },
    { id: "ot", label: "工場の LAN（制御）", place: "uruma", line: 1 },
    { id: "cloud", label: "東京のクラウド（運用管理）", place: "tokyo", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（工場はうるま市の中城湾港新港地区あたり、管理用のクラウドは東京・大手町あたり） */
  geo: {
    places: [
      { id: "uruma", label: "沖縄・うるま市", sub: "工場のローカル 5G と MEC（中城湾港新港地区あたり）", lon: 127.85, lat: 26.34, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "運用管理のクラウド", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // うるま市から東京への道。運用管理の VPN だけが通る（工場の画像や制御のデータは構内から出ない）
    routes: [
      { from: "uruma", to: "tokyo", pts: [[127.85, 26.34], [127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 工場の構内の電波（4.7GHz 帯のローカル 5G。位置は仮の例）
    lines: [{ l: "ローカル 5G の電波（4.7GHz 帯）", kind: "radio", pts: [[127.84, 26.335], [127.85, 26.34], [127.86, 26.345]] }],
    sources: [
      { label: "沖縄県「中城湾港（新港地区）」（うるま市と沖縄市にまたがる工業・流通の港湾地区）", href: "https://www.pref.okinawa.jp/machizukuri/kowankuko/1013146/1022455/1013149/1013150.html" },
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    L5GGL, L5GOV, L5GWP, L5GPUSH, SOUMU5G, IPAICS, TS23501, TS23502, TS33501, TS29281, TS29244, TS38300, TS38401, ORAN, ETSIMEC, MODBUS,
    IANA(2152, "gtp-user"), IANA(8805, "pfcp"), IANA(38412, "ng-control"), IANA(502, "mbap"),
    RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(9293, "TCP"), RFC(768, "UDP"),
    RFC(8446, "TLS 1.3"), RFC(9110, "HTTP の意味"), RFC(4301, "IPsec の構成"), RFC(4303, "ESP"), RFC(7296, "IKEv2"),
    RFC(5424, "syslog"), RFC(1191, "Path MTU Discovery"),
  ],
  devices: [
    /* ---------------- 工場の製造ライン ---------------- */
    {
      id: "cam", l: "検査カメラ", full: "検査カメラ付きの 5G 端末（UE）", zone: "floor", col: 0, row: 0, icon: "device-cctv", t: false,
      v4: "10.45.0.11", v6: "2001:db8:45:a::11",
      d: "製造ラインの上で部品を撮り、画像を送る端末。5G の通信部と SIM（eSIM）を持ち、3GPP の言い方では UE（利用者の端末）になる。",
      s: [TS23501],
      r: "このシナリオの出発点。電源を入れて構内の 5G に登録し、撮った部品の画像を MEC サーバーへ送る。",
      c: [
        {
          id: "cam-shot", l: "部品の撮影", t: false, ly: "L7", v: "例：1枚 約 500KB（JPEG）",
          d: "ラインを流れる部品を決まった位置で撮り、傷や欠けを見つけるための画像を作ること。人の目視の検査を、カメラと AI の画像解析に置き換える。",
          s: [L5GPUSH],
          r: "部品が来たら撮る。画像は端末の中では判定せず、AI の計算が得意な MEC サーバーに任せる。",
          rel: ["mec-ai"],
        },
        {
          id: "cam-esim", l: "eSIM", ly: "L2", v: "工場が書き込んだプロファイル",
          r: "端末に組み込んだ SIM。工場の 5G コア用の加入者の情報と鍵 K を書き込んで使う。カードの SIM（SIMカード）でもよい。",
          rel: ["mgmt-sim"],
          c: [
            { id: "cam-simcard", l: "SIMカード", ly: "L2", r: "差し替える型の SIM。AGV のように差し替えて保守する機器ではカードを使うこともある。" },
            {
              id: "cam-supi", l: "SUPI", full: "SUPI（加入者の永続的な識別子）", t: false, ly: "L2", v: "imsi-999002000000011",
              d: "5G で加入者を表す、ずっと変わらない識別子。ふつうは IMSI の形で書く。",
              s: [TS23501],
              r: "工場の UDM に登録された、この端末の加入者の名前。電波にそのまま流すと追跡されるので、隠してから送る。",
              c: [
                { id: "cam-k", l: "加入者の鍵 K", t: false, ly: "L2", v: "128 ビットまたは 256 ビット", d: "SIM と網の認証の機能（UDM の ARPF）だけが持つ、加入者ごとの秘密の鍵。認証と鍵の計算のもとになり、外へは出さない。", s: [TS33501], r: "工場が eSIM に書き込み、同じ値を工場の UDM にも登録する。" },
                {
                  id: "cam-imsi", l: "IMSI（999-002）", t: false, ly: "L2", v: "999-002-000000011",
                  d: "ITU-T E.212 に従う加入者の番号。日本のローカル 5G で、コアネットワークを自ら作って自分のためだけに使う場合は「999-002」から始まる IMSI を使い、ローミングはできない。",
                  s: [L5GGL],
                  r: "携帯会社の 440・441 ではなく、私設の網の中だけで通じる 999-002 の番号。",
                },
                {
                  id: "cam-suci", l: "SUCI", full: "SUCI（秘匿した加入者識別子）", t: false, ly: "L2", v: "999-002 ＋ ECIES で暗号化した加入者番号",
                  d: "SUPI の加入者の部分を、ホーム網の公開鍵（楕円曲線の ECIES）で暗号化した識別子。毎回値が変わるので、電波を傍受しても加入者を追えない。",
                  s: [TS33501],
                  r: "登録の最初の要求に入れる。鍵を持つ工場の UDM だけが元の SUPI に戻せる。",
                  rel: ["cp-sidf"],
                },
              ],
            },
            {
              id: "cam-res", l: "RES* の計算", t: false, ly: "L2",
              d: "USIM が鍵 K と網から届いた RAND で AUTN を確かめ、答え（RES）を計算し、端末がそこから RES* を作ること。5G AKA の端末側の手順。",
              s: [TS33501],
              r: "コアが本物か（AUTN）を確かめてから答えを返す。鍵 K そのものは電波に流れない。",
              rel: ["cp-aka"],
            },
          ],
        },
        {
          id: "cam-rrc", l: "RRC", full: "RRC（無線リソース制御）", t: false, ly: "L2",
          d: "端末と基地局の間で、無線のつながりを作り、設定し、切る制御の手順。",
          s: [TS38300],
          r: "電源を入れたら基地局の CU と RRC のつながりを作り、その上でコアとの NAS のやり取りを運ぶ。",
          rel: ["gnb-cu"],
          c: [
            { id: "cam-ssb", l: "SSB", full: "SSB（同期信号と報知情報）", t: false, ly: "L2", v: "PCI＋MIB", d: "基地局が周期的に送る同期信号と報知チャネルのまとまり。端末はこれでセルを見つけ、時刻と周波数を合わせる。", s: [TS38300], r: "工場の 4.7GHz 帯のセルを見つける手がかり。" },
            { id: "cam-rach", l: "ランダムアクセス", t: false, ly: "L2", d: "端末が最初に基地局へ送信するときの手順。プリアンブルを送り、応答で送信のタイミングと最初の送信許可をもらう。", s: [TS38300], r: "SSB でセルを見つけたあと、最初の一声として送る。" },
          ],
        },
        {
          id: "cam-reg", l: "登録（Registration）", t: false, ly: "L2",
          d: "端末が 5G のコアの AMF に自分を知らせ、認証を受けて網を使えるようにする NAS の手順。",
          s: [TS23502],
          r: "Registration Request に SUCI と使いたいスライス（Requested NSSAI）を入れて送る。",
          rel: ["cp-amf"],
          c: [
            { id: "cam-nassec", l: "NASのセキュリティ", t: false, ly: "L2", d: "認証で作った鍵で、端末と AMF の間の NAS のメッセージを暗号化し、改ざんを検知すること。Security Mode Command で始まる。", s: [TS33501], r: "認証のあとは、登録の続きやセッションの要求が暗号化される。" },
            { id: "cam-guti", l: "5G-GUTI", full: "5G-GUTI（一時的な識別子）", t: false, ly: "L2", d: "AMF が端末に配る一時的な識別子。次からは SUCI の代わりにこれで名乗る。", s: [TS23501], r: "登録の受付（Registration Accept）でもらい、次の登録や呼び出しで使う。" },
          ],
        },
        {
          id: "cam-pdu", l: "PDUセッション", t: false, ly: "L3",
          d: "端末とデータネットワークの間に張る、データの通り道。端末の IP アドレス、通る UPF、QoS がここで決まる。",
          s: [TS23501],
          r: "MEC のある工場のネットワークにつなぐため、SMF に PDU セッションを頼む。",
          rel: ["cp-smf", "upf-n6"],
          c: [
            { id: "cam-dnn", l: "DNN", full: "DNN（データネットワークの名前）", t: false, ly: "L3", v: "factory（仮の例）", d: "PDU セッションをつなぐ先のデータネットワークの名前。LTE の APN にあたる。", s: [TS23501], r: "インターネットではなく、工場の MEC のネットワークを指す名前。" },
            { id: "cam-pdutype", l: "PDUセッションタイプ", t: false, ly: "L3", v: "IPv4v6", d: "PDU セッションで運ぶものの種類。IPv4・IPv6・IPv4v6・Ethernet・Unstructured がある。", s: [TS23501], r: "IPv4 と IPv6 の両方を頼む。", c: [{ id: "cam-dual", l: "デュアルスタック", ly: "L3", r: "端末は IPv4 と IPv6 の両方のアドレスを持ち、MEC とはどちらでも話せる。" }] },
            {
              id: "cam-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.45.0.11", v6: "2001:db8:45:a::11",
              r: "SMF が配る。PDU セッションは端末と UPF の間の1本の線なので、ARP や近隣探索で相手の MAC を調べることはない。",
              rel: ["cp-ipalloc"],
              c: [{ id: "cam-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:45:a::/64 ＋ ::11", r: "UPF 経由で届いた RA の /64 に、自分のインタフェース ID を足してアドレスを作る。", rel: ["upf-ra"] }],
            },
            { id: "cam-qfi", l: "QoSフロー", full: "QoS フロー（QFI）", t: false, ly: "L3", v: "QFI 1（5QI 9、eMBB のスライス）", d: "PDU セッションの中で同じ扱いを受ける通信のまとまり。QFI という番号で見分ける。", s: [TS23501], r: "カメラの画像は大きいが、少しの遅れは許せるので Non-GBR のフロー。" },
          ],
        },
        {
          id: "cam-https", l: "HTTPS", ly: "L7", v: "POST /inspect（画像）",
          r: "画像を HTTPS の POST で MEC に送る。構内だけの通信でも TLS で暗号化する。",
          rel: ["mec-https"],
          c: [
            { id: "cam-tcp", l: "TCP", ly: "L4", v: "50000 → 443", r: "MEC と TCP の接続を作ってから画像を送る。", c: [{ id: "cam-mss", l: "MSS", ly: "L4", v: "1460 バイト（MTU 1500 のとき）", r: "大きい画像は MSS ごとのセグメントに分けて送る。トンネルの分を見込んで小さくすることもある。" }] },
            { id: "cam-tls", l: "TLS", ly: "TLS", r: "MEC のサーバー証明書を確かめて暗号化する。電波の区間は 5G でも暗号化されるが、それとは別に端から端まで守る。" },
            { id: "cam-mtu", l: "MTU", ly: "L3", v: "1500 バイト（網の中では GTP-U の分が足される）", r: "基地局と UPF の間では GTP-U・UDP・外側の IP で約 44 バイト増える。網の MTU が足りないと大きいパケットだけ落ちる。" },
            {
              id: "cam-encap", l: "カプセル化", ly: "L3",
              r: "HTTP → TLS → TCP → IP の順に包む。電波の区間では PDCP などの無線の層、基地局の先では GTP-U でもう一度包まれる。",
              c: [
                { id: "cam-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, t: false, d: "IPv4 のパケットの先頭に付く欄。送信元・宛先のアドレスや TTL が入る。", s: [RFC(791, "IPv4")], r: "送信元 10.45.0.11、宛先 10.45.100.50。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "cam-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, t: false, d: "IPv6 のパケットの先頭に付く 40 バイトの欄。送信元・宛先のアドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:45:a::11、宛先 2001:db8:45:100::50。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
                { id: "cam-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 443。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "agv", l: "AGV", full: "自動搬送ロボット（AGV）", zone: "floor", col: 0, row: 1, icon: "robot", t: "AGV",
      v4: "10.45.0.21", v6: "2001:db8:45:b::21",
      r: "工場の中を走って部品を運ぶ。不良品が出たら MEC の指示で取りに行く。ケーブルを引けないので無線でつなぐ。",
      c: [
        {
          id: "agv-urllc", l: "URLLC", full: "URLLC（超高信頼・低遅延の通信）", t: false, ly: "L2", v: "S-NSSAI：SST 2",
          d: "5G の使い道の1つ。遅れが小さく、ほとんど失われない通信。機械の制御などに使う。ほかに eMBB（高速・大容量）と mMTC（多数同時接続）がある。",
          s: [TS23501, TS38300],
          r: "AGV への指示は遅れたり途切れたりすると危ないので、URLLC のスライスにのせる。",
          rel: ["cp-slice"],
          c: [
            { id: "agv-snssai", l: "S-NSSAI", t: false, ly: "L3", v: "SST 2（URLLC）", d: "スライスを表す識別子。スライスの種類（SST：1 は eMBB、2 は URLLC、3 は MIoT）と、同じ種類の中を分ける SD からなる。", s: [TS23501], r: "AGV は SST 2、カメラは SST 1 を頼む。同じ基地局とコアでも、扱いの違う別の網のように使える。" },
            {
              id: "agv-5qi", l: "5QI", full: "5QI（QoS の特性を表す番号）", t: false, ly: "L3", v: "5QI 82：遅延の目標 10ms・誤り率 10⁻⁴",
              d: "QoS フローの扱いを表す番号。種類（GBR など）・優先度・パケットの遅延の目標・誤り率の目標が決まっている。82 は Delay Critical GBR。",
              s: [TS23501],
              r: "AGV への指示に、遅れの目標が 10ms の帯域保証のフローを使う。",
              c: [{ id: "agv-gbr", l: "GBRとNon-GBR", t: false, ly: "L3", d: "GBR は決まった帯域を保証する QoS フロー、Non-GBR は保証しないフロー。", s: [TS23501], r: "AGV は GBR、カメラの画像は Non-GBR。混んでも AGV の分は確保される。" }],
            },
          ],
        },
        { id: "agv-ho", l: "ハンドオーバー", ly: "L2", r: "工場の端から端へ走ると、別の RU・DU のセルへ切り替わる。UPF と IP アドレスは変わらないので通信は続く。", rel: ["gnb-cell"] },
        {
          id: "agv-stop", l: "安全停止", full: "安全停止（フェールセーフ）", t: "フェールセーフ", ly: "L7",
          r: "無線は必ずどこかで途切れる前提で作る。指示が来なくなったら AGV はその場で止まる。",
          c: [{ id: "agv-timer", l: "タイマー監視", ly: "L7", v: "例：200ms 指示がなければ止まる", r: "MEC からの指示や生存の知らせが決めた時間内に来なければ、異常とみなして止まる。" }],
        },
      ],
    },

    /* ---------------- 構内の基地局 ---------------- */
    {
      id: "gnb", l: "基地局", full: "構内の 5G 基地局（gNB：RU・DU・CU）", zone: "ran", col: 0, row: 0, icon: "antenna", t: "基地局",
      v4: "172.16.45.10",
      r: "工場の天井の RU が電波を出し、サーバー室の DU・CU が無線の処理をして、5G コアへつなぐ。",
      c: [
        {
          id: "gnb-l5g", l: "ローカル5G", ly: "L2",
          r: "工場が自分の敷地で免許を受けて作る 5G。携帯会社の網とは別なので、外の混雑や障害の影響を受けにくい。",
          c: [
            { id: "gnb-law", l: "電波法", ly: "L2", r: "基地局も端末も無線局なので、電波法の免許が要る。基地局を扱うには無線従事者も選ぶ。端末は包括免許で数をまとめて申請できる。" },
            {
              id: "gnb-self", l: "自己土地利用", t: false, ly: "L2",
              d: "建物や土地の所有者等（借りて使う者を含む）が、自分の建物の中や敷地の中でローカル 5G を作ること。頼まれた者が代わりに免許を取ってもよい。他人の土地での利用（他者土地利用）より優先される。",
              s: [L5GGL],
              r: "工場の敷地の中だけをセルにする。敷地の外へ電波が漏れすぎないよう、アンテナの向きと出力を調整する。",
            },
            {
              id: "gnb-band", l: "ローカル5Gの周波数", t: false, ly: "L2", v: "4.6〜4.9GHz（4.7GHz 帯）・28.2〜29.1GHz（28GHz 帯）",
              d: "日本のローカル 5G に割り当てた周波数。28.2〜28.3GHz を令和元年12月に、4.6〜4.9GHz と 28.3〜29.1GHz を令和2年12月に制度化した。4.6〜4.8GHz は屋内だけに置ける。",
              s: [L5GGL, L5GWP],
              r: "この工場は 4.7GHz 帯。28GHz 帯は速いが届く距離が短く、機械の陰に回り込みにくい。",
            },
            {
              id: "gnb-wifi", l: "Wi-Fiとの違い", t: false, ly: "L2",
              d: "Wi-Fi は免許の要らない周波数を誰でも使えるので、近くの無線と混み合うことがある。ローカル 5G は無線局の免許を受けた周波数を使い、基地局が送るタイミングを割り当てるので、安定して使える。",
              s: [L5GOV],
              r: "Wi-Fi は安く手軽だが、AGV のように止まれない機械には、免許の帯域と SIM の認証を持つローカル 5G を選んだ。",
              c: [{ id: "gnb-csma", l: "CSMA/CA", ly: "L2", r: "Wi-Fi は空いているかを聞いてから、ランダムに待って送る。混むと待ち時間がばらつく。5G は基地局が順番を決める。" }],
            },
          ],
        },
        {
          id: "gnb-5g", l: "5G", ly: "L2",
          r: "高速・大容量（eMBB）、低遅延（URLLC）、多数同時接続（mMTC）。ここではカメラに大容量、AGV に低遅延を使う。",
          c: [
            { id: "gnb-sa", l: "SA方式", ly: "L2", r: "基地局もコアも 5G だけで動かす。スライスや URLLC の QoS を使うには 5G のコア（5GC）が要るので、SA にした。", rel: ["cp-slice"] },
            {
              id: "gnb-nsa", l: "NSA方式", ly: "L2",
              r: "制御を 4G に任せる方式。ローカル 5G を NSA で作るなら、4G のアンカーも用意する。",
              c: [{
                id: "gnb-anchor", l: "アンカー", t: false, ly: "L2", v: "自営等 BWA（2575〜2595MHz）など",
                d: "NSA で制御の信号を扱う 4G の網。ローカル 5G では、自営等 BWA や 1.9GHz 帯 TD-LTE 方式のデジタルコードレス電話を自分で作るか、携帯会社や地域 BWA 事業者の 4G 網を使う。",
                s: [L5GGL],
                r: "SA のこの工場では要らない。NSA ならもう1つ無線の設備と免許が増える。",
              }],
            },
          ],
        },
        {
          id: "gnb-ru", l: "RU", full: "RU（無線部）", t: false, ly: "L2",
          d: "アンテナと無線の送受信の回路、物理層の一部（低い PHY）を持つ、基地局の電波を出す部分。O-RAN のフロントホール仕様（7.2x の分割）で DU とつなぐ。",
          s: [ORAN],
          r: "工場の天井に何台か置き、電波を部品の流れるラインと AGV の通路に向ける。",
          c: [
            { id: "gnb-beam", l: "ビームフォーミング", ly: "L2", r: "金属の機械が多い工場で、電波を端末の方向に集めて届きやすくする。" },
            { id: "gnb-ofdma", l: "OFDMA", tc: ["sc"], ly: "L2", r: "周波数を細かく分け、同じ時間にカメラと AGV へ別々に割り当てる。" },
            { id: "gnb-mimo", l: "MIMO", ly: "L2", r: "複数のアンテナで同時に複数の流れを送り、カメラの画像の上りを速くする。" },
            { id: "gnb-fh", l: "フロントホール", t: false, ly: "L2", d: "基地局の中で、RU と DU（または集めて置いた処理部）を結ぶ区間。遅れの許される時間がとても短い。", s: [ORAN], r: "天井の RU からサーバー室の DU まで光ファイバーで引く。" },
            { id: "gnb-ptp", l: "PTP", ly: "L2", r: "TDD では送る時間と受ける時間を全部の RU でそろえるので、PTP で時刻を細かく合わせる。" },
          ],
        },
        {
          id: "gnb-du", l: "DU", full: "DU（分散ユニット：gNB-DU）", t: false, ly: "L2",
          d: "gNB のうち RLC・MAC・PHY を受け持つ論理的な部分。1つ以上のセルを持ち、CU と F1 でつなぐ。",
          s: [TS38401],
          r: "どの端末にいつ電波を使わせるかを決める。AGV の指示を先に送るのもここ。",
          c: [
            {
              id: "gnb-tdd", l: "TDD", full: "TDD（時分割複信）", t: false, ly: "L2", v: "同期方式／準同期方式（上りを多くするパターン）",
              d: "同じ周波数を時間で区切り、下り（基地局→端末）と上り（端末→基地局）を交互に使う方式。",
              s: [TS38300, L5GGL],
              r: "カメラは上りが多い。全部の RU で送る時間と受ける時間をそろえ、近くの局と干渉しないようにする。",
              c: [{ id: "gnb-quasi", l: "準同期方式", t: false, ly: "L2", d: "ローカル 5G の非同期運用の1つ。上りのスロットの比率を高くしつつ、携帯会社などの同期局との干渉を減らすフレーム構成。同期方式と準同期方式は、事前の干渉調整を省ける。", s: [L5GGL], r: "画像の上りが多い工場に向く。決まったフレーム構成を使うので、免許の申請も進めやすい。" }],
            },
            {
              id: "gnb-sched", l: "スケジューリング", t: false, ly: "L2",
              d: "基地局の MAC が、時間と周波数の資源をどの端末に割り当てるかを決めること。",
              s: [TS38300],
              r: "QoS フローの優先度を見て、AGV の指示を先に、画像はすき間で送る。",
              c: [
                { id: "gnb-cg", l: "Configured Grant", full: "Configured Grant（前もって決めた送信許可）", t: false, ly: "L2", d: "上りの送信の許可を前もって周期的に与えておく仕組み。端末は毎回許可を求めなくても送れる。", s: [TS38300], r: "AGV の周期的な位置の報告を、許可を待たずにすぐ送れる。" },
                { id: "gnb-dup", l: "PDCPの複製", t: false, ly: "L2", d: "同じ PDCP のデータを複数の RLC（別の周波数やセル）で同時に送る仕組み。片方が失われても届く。", s: [TS38300], r: "URLLC のための仕組み。AGV の指示を二重に送って、途切れにくくする。" },
              ],
            },
            { id: "gnb-cell", l: "セル", t: false, ly: "L2", d: "1つの基地局（DU）が受け持つ電波の範囲。端末はセルを選んでつなぐ。", s: [TS38300], r: "製造ラインのセルと倉庫のセルに分け、AGV は走りながらセルを渡る。" },
          ],
        },
        {
          id: "gnb-cu", l: "CU", full: "CU（集約ユニット：gNB-CU）", t: false, ly: "L2",
          d: "gNB のうち RRC・SDAP・PDCP を受け持つ論理的な部分。1台で複数の DU を制御し、5G のコアとつながる。制御（CU-CP）とデータ（CU-UP）に分けることもある。",
          s: [TS38401],
          r: "端末との RRC と、無線区間の暗号化（PDCP）をここで終え、コアへは N2・N3 でつなぐ。",
          c: [
            { id: "gnb-f1", l: "F1", full: "F1（CU と DU の間）", t: false, ly: "L3", v: "F1-C：SCTP 38472／F1-U：GTP-U", d: "gNB-CU と gNB-DU を結ぶ区間。制御は F1AP（SCTP の上）、データは GTP-U で運ぶ。", s: [TS38401], r: "サーバー室の中で DU と CU をつなぐ。" },
            { id: "gnb-pdcp", l: "PDCP", t: false, ly: "L2", d: "無線ベアラごとに、暗号化と改ざんの検知、ヘッダーの圧縮、順序の整えと重複の除去をする層。", s: [TS38300], r: "CU が受け持つ。下の DU の RLC・MAC に渡す前に、ここで暗号化する。" },
            { id: "gnb-as", l: "無線区間の暗号化", t: false, ly: "L2", d: "端末と基地局の間の電波を、PDCP で暗号化し完全性を守ること。鍵は認証で作った鍵の階層から作る。", s: [TS33501], r: "電波は工場の外へ多少漏れるが、中身は読めない。" },
          ],
        },
        {
          id: "gnb-n2", l: "N2", full: "N2（基地局と AMF の間）", t: false, ly: "L3", v: "NGAP／SCTP 38412",
          d: "基地局と AMF を結ぶ制御の区間。NGAP のメッセージを SCTP で運ぶ。",
          s: [TS23501, IANA(38412, "ng-control")],
          r: "端末の NAS のメッセージを包んで AMF へ渡し、PDU セッションの設定を受け取る。",
          rel: ["cp-amf"],
        },
        {
          id: "gnb-n3", l: "GTP-U", full: "GTP-U（N3 のトンネル）", t: false, ly: "L3", v: "UDP 2152",
          d: "端末の IP パケットを、基地局と UPF の間で UDP の中に包んで運ぶトンネルのプロトコル。トンネルは TEID で見分ける。",
          s: [TS29281, IANA(2152, "gtp-user")],
          r: "端末のパケットに外側の IP（基地局 172.16.45.10 → UPF 172.16.45.20）・UDP・GTP-U のヘッダーを付けて送る。中の IPv6 も外側は IPv4 のまま運べる。",
          rel: ["upf-n3"],
          c: [
            { id: "gnb-tunnel", l: "トンネリング", ly: "L3", r: "基地局と UPF の間の網は、端末のアドレス 10.45.0.11 を知らなくてよい。外側のアドレスだけで運ぶ。" },
            { id: "gnb-teid", l: "TEID", full: "TEID（トンネルの番号）", t: false, ly: "L3", v: "上り 0x00004501／下り 0x0000B011", d: "GTP-U のトンネルの受け側を表す 32 ビットの番号。受け手が決めて相手に知らせる。", s: [TS29281], r: "上りの TEID は UPF が、下りの TEID は基地局が決める。どの端末のどのセッションかがこれで分かる。", c: [{ id: "hdr-gtpu", hdr: "gtpu" }] },
            { id: "gnb-udp", l: "UDP", ly: "L4", r: "GTP-U は UDP 2152 番にのる。再送は中の TCP に任せる。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
      ],
    },

    /* ---------------- 構内の 5G コア ---------------- */
    {
      id: "cp", l: "5Gコア（制御）", full: "構内の 5G コア：制御（AMF・SMF・AUSF・UDM）", zone: "core", col: 0, row: 0, icon: "settings", t: false,
      v4: "172.16.45.30",
      d: "5G のコアネットワーク（5GC）のうち、登録・認証・セッションの管理など制御を受け持つ機能のまとまり。",
      s: [TS23501],
      r: "工場のサーバー室に置いた、工場だけの 5G コア。端末の登録と認証、PDU セッションの設定をする。",
      c: [
        { id: "cp-onprem", l: "オンプレミス", ly: "L7", r: "コアを工場の中に置くので、画像も制御のデータも工場の外へ出ない。東京のクラウドが止まっても工場の通信は続く。" },
        { id: "cp-sba", l: "SBA", full: "SBA（サービスベースのアーキテクチャ）", t: false, ly: "L7", d: "5G のコアの機能どうしが、HTTP/2 の API で互いのサービスを呼び出す作り。", s: [TS23501], r: "AMF・AUSF・UDM・SMF は API で呼び合う。ソフトウェアなので工場のサーバーに収まる。" },
        { id: "cp-nfv", l: "NFV", ly: "L7", r: "AMF・SMF・UPF は専用の機械ではなく、汎用のサーバーの上のソフトウェア（仮想マシンやコンテナ）で動かす。" },
        {
          id: "cp-npn", l: "NPN", full: "NPN（公衆網ではない 5G の網）", t: false, ly: "L7",
          d: "3GPP の言い方で、一般の利用者には開かない私設の 5G 網。携帯会社の網に頼らない型を SNPN（Stand-alone Non-Public Network）という。",
          s: [TS23501],
          r: "自前のコアを持つこの工場のローカル 5G は、SNPN の考え方にあたる。",
        },
        {
          id: "cp-amf", l: "AMF", full: "AMF（接続と移動の管理）", t: false, ly: "L2",
          d: "5G のコアで、端末の登録・接続・移動を管理し、NAS のメッセージを終える機能。認証の窓口（SEAF）も持つ。",
          s: [TS23501],
          r: "カメラと AGV の登録を受け付け、どのスライスを使ってよいか（Allowed NSSAI）を返す。",
          c: [
            {
              id: "cp-slice", l: "ネットワークスライシング", ly: "L3", v: "SST 1（カメラ）／SST 2（AGV）",
              r: "1つの基地局とコアを、大容量用と低遅延用の2つの網のように分けて使う。契約にないスライスは使えない。",
              c: [{ id: "cp-nssf", l: "NSSF", full: "NSSF（スライスの選択）", t: false, ly: "L3", d: "端末の頼んだスライスと契約を見て、使ってよいスライスと受け持つ AMF を選ぶ機能。", s: [TS23501], r: "SST 1 と SST 2 を許してよいか、AMF と一緒に決める。" }],
            },
          ],
        },
        {
          id: "cp-ausf", l: "AUSF／UDM", full: "AUSF・UDM（認証と加入者の情報）", t: false, ly: "L2",
          d: "AUSF は認証の結果を確かめる機能、UDM は加入者の情報と認証の材料を持つ機能。",
          s: [TS23501],
          r: "工場の SIM（999-002）の加入者の情報を持ち、5G AKA で端末を認証する。",
          rel: ["mgmt-sim"],
          c: [
            {
              id: "cp-sidf", l: "SUCIの復号", t: false, ly: "L2",
              d: "UDM の中の SIDF が、ホーム網の秘密鍵で SUCI を元の SUPI に戻すこと。",
              s: [TS33501],
              r: "電波で届いた SUCI を SUPI（imsi-999002000000011）に戻し、加入者の情報を引く。",
              c: [{ id: "cp-ecc", l: "楕円曲線暗号", ly: "L2", v: "ECIES（Profile A：Curve25519／Profile B：secp256r1）", r: "SUCI の暗号化は楕円曲線の公開鍵を使う。秘密鍵は工場の UDM だけが持つ。" }],
            },
            {
              id: "cp-aka", l: "5G AKA", t: false, ly: "L2",
              d: "5G の認証と鍵の合意の手順。網は乱数 RAND と網の正しさを示す AUTN を送り、端末は SIM の鍵で計算した RES* を返す。双方が同じ鍵 K を持つことを、K を流さずに確かめる。",
              s: [TS33501],
              r: "端末が本物の工場の SIM を持っているか、端末から見て網が本物かを、お互いに確かめる。",
              c: [
                { id: "cp-randautn", l: "RANDとAUTN", t: false, ly: "L2", d: "網から端末に送る乱数（RAND）と、網が本物であることを示す認証トークン（AUTN）。AUTN には通し番号（SQN）と MAC が入る。", s: [TS33501], r: "偽の基地局は鍵 K を知らないので、正しい AUTN を作れない。" },
                { id: "cp-cr", l: "チャレンジレスポンス認証", ly: "L2", r: "毎回違う RAND に、共有の鍵で計算した答えを返す考え方。答えを盗まれても次は使えない。" },
                { id: "cp-replay", l: "リプレイ攻撃", ly: "L2", r: "前の認証のやり取りを使い回す攻撃。AUTN の SQN が古ければ端末が気づく。" },
              ],
            },
            {
              id: "cp-keys", l: "鍵の階層", t: false, ly: "L2", v: "K → KAUSF → KSEAF → KAMF → NAS の鍵・KgNB",
              d: "認証で共有した鍵から、目的ごとの鍵を順に作る仕組み。1つの鍵が漏れても、ほかの区間の鍵は守られる。",
              s: [TS33501],
              r: "NAS の暗号化の鍵と、無線区間の暗号化の鍵をここから作る。",
            },
          ],
        },
        {
          id: "cp-smf", l: "SMF", full: "SMF（セッションの管理）", t: false, ly: "L3",
          d: "5G のコアで、PDU セッションを作り、IP アドレスを配り、UPF を選んで転送のルールを設定する機能。",
          s: [TS23501],
          r: "カメラと AGV の PDU セッションを作り、工場の中の UPF を選ぶ。",
          c: [
            { id: "cp-ipalloc", l: "IPアドレスの割り当て", t: false, ly: "L3", v4: "10.45.0.0/16 の中から", v6: "2001:db8:45:a::/64 を端末ごとに", d: "SMF が PDU セッションごとに端末の IP アドレスを決めること。IPv4 はアドレスそのもの、IPv6 は /64 のプレフィックスを配る。", s: [TS23501], r: "カメラには 10.45.0.11 と 2001:db8:45:a::/64 を配る。" },
            { id: "cp-n4", l: "PFCP", full: "PFCP（N4：SMF から UPF への指示）", t: false, ly: "L3", v: "UDP 8805", d: "SMF が UPF に、パケットの見分け方・転送先・QoS のルールを設定するプロトコル。", s: [TS29244, IANA(8805, "pfcp")], r: "「TEID 0x00004501 で来たら外して MEC 側へ」などのルールを UPF に入れる。", rel: ["upf-pdr"] },
            { id: "cp-pcf", l: "PCF", full: "PCF（方針の管理）", t: false, ly: "L3", d: "QoS や課金などの方針を決め、SMF に渡す機能。", s: [TS23501], r: "AGV の通信には 5QI 82、画像には 5QI 9 という方針を出す。" },
          ],
        },
      ],
    },
    {
      id: "upf", l: "UPF", full: "UPF（ユーザーデータの転送）", zone: "core", col: 1, row: 0, icon: "arrows-exchange", t: false,
      v4: "172.16.45.20",
      d: "5G のコアで、利用者のデータを転送する機能。GTP-U のトンネルを終え、SMF の決めたルールでパケットを見分けて、データネットワークへ送る。",
      s: [TS23501],
      r: "基地局からのトンネルを外し、画像を工場の MEC のネットワークへ送る。工場の中に置くので、遠回りがない。",
      c: [
        { id: "upf-n3", l: "N3の終端", t: false, ly: "L3", v: "172.16.45.20", d: "基地局からの GTP-U のトンネルの、UPF 側の端。TEID で端末と PDU セッションを見分ける。", s: [TS23501], r: "外側の IP・UDP・GTP-U を外し、中のカメラのパケットを取り出す。" },
        {
          id: "upf-pdr", l: "PDR", full: "PDR（パケットを見分けるルール）", t: false, ly: "L3", v: "上り：TEID 0x00004501／下り：宛先 10.45.0.11",
          d: "UPF に来たパケットを、TEID や宛先アドレスなどで見分けるルール。合ったら、結び付いた FAR などに従う。",
          s: [TS29244],
          r: "上りは TEID で、下りは端末の IP アドレスで見分ける。",
          c: [
            { id: "upf-far", l: "FAR", full: "FAR（転送のルール）", t: false, ly: "L3", v: "下り：GTP-U で包み、基地局 172.16.45.10・TEID 0x0000B011 へ", d: "見分けたパケットを、どこへどう送るか（包む・外す・捨てる・ためる）のルール。", s: [TS29244], r: "下りの MEC からの返事を、どの基地局のどの TEID へ包んで送るかを決める。" },
            { id: "upf-qer", l: "QER", full: "QER（QoS を効かせるルール）", t: false, ly: "L3", d: "通してよいか（ゲート）と速度の上限・保証を決めるルール。", s: [TS29244], r: "AGV のフローは GBR として帯域を確保し、画像は上限つきで流す。" },
          ],
        },
        {
          id: "upf-n6", l: "N6", full: "N6（データネットワークへの出口）", t: false, ly: "L3", v4: "10.45.100.1", v6: "2001:db8:45:100::1",
          d: "UPF とデータネットワークの間の区間。ここから先はふつうの IP のネットワーク。",
          s: [TS23501],
          r: "インターネットではなく、すぐ隣の MEC のネットワーク（DNN factory）へ出す。",
          c: [
            { id: "upf-route", l: "ルーティング", ly: "L3", r: "UPF は端末のアドレスの範囲 10.45.0.0/16 の出入口のルーターとしてふるまい、宛先 10.45.100.50 を N6 へ送る。" },
            { id: "upf-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "トンネルを外した中のパケットを転送するとき、ルーターとして TTL（IPv6 はホップリミット）を1減らす。" },
          ],
        },
        { id: "upf-psa", l: "PDUセッションアンカー", t: false, ly: "L3", d: "PDU セッションの外側の出入口になる UPF。端末が動いても、ここは変わらないので IP アドレスが保たれる。", s: [TS23501], r: "工場の UPF がアンカー。AGV がセルを渡っても、MEC から見た宛先は同じ。" },
        { id: "upf-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:45:a::/64", r: "SMF が作った RA を、トンネル経由でカメラに送る。端末はこれで SLAAC をする。", rel: ["cam-slaac"] },
      ],
    },

    /* ---------------- 工場のサーバー室 ---------------- */
    {
      id: "mec", l: "MEC", full: "MEC サーバー（画像の AI 判定）", zone: "edge", col: 0, row: 0, icon: "server-bolt", t: false,
      v4: "10.45.100.50", v6: "2001:db8:45:100::50",
      d: "Multi-access Edge Computing。端末がつながる網の近く（ここでは工場の中の UPF のすぐ先）にアプリを置き、遅れと網の負荷を減らす仕組み。",
      s: [ETSIMEC, TS23501],
      r: "カメラの画像を受け取って AI で良品か不良品かを判定し、結果を PLC と AGV に送る。",
      c: [
        { id: "mec-edge", l: "エッジコンピューティング", ly: "L7", r: "東京のクラウドまで往復すると数十ミリ秒かかる。工場の中で判定すれば往復は数ミリ秒で、ラインを止めずに不良品を外せる。" },
        { id: "mec-smart", l: "スマートファクトリー", ly: "L7", r: "検査・搬送・制御を 5G と AI でつなぎ、人が見て判断していた工程を自動にする。" },
        {
          id: "mec-https", l: "HTTPSの受け口", t: false, ly: "L7", v: "TCP 443",
          d: "TLS で暗号化した HTTP の要求を受け付けるサーバーの窓口。サーバー証明書で自分を証明する。",
          s: [RFC(8446, "TLS 1.3"), RFC(9110, "HTTP の意味")],
          r: "カメラからの POST /inspect で画像を受け取り、判定の結果を 200 OK で返す。",
          c: [
            { id: "mec-pri", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.45.100.50", r: "工場の中だけのアドレス。インターネットからは届かない。" },
            { id: "mec-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:45:100::50", r: "IPv6 では一意のアドレスを使うが、工場の外からの通信はルーターで許さない。" },
            { id: "mec-route", l: "スタティックルート", ly: "L3", v: "10.45.0.0/16 → 10.45.100.1（UPF）", r: "端末宛ての返事は UPF へ送るよう、手で経路を書いておく。" },
          ],
        },
        {
          id: "mec-ai", l: "画像のAI判定", t: false, ly: "L7", v: "例：1枚 約 15ms で OK／NG",
          d: "学習済みのモデルに画像を入れ、良品か不良品かを推定すること。AI の画像解析で目視の検査を自動にする。",
          s: [L5GPUSH],
          r: "傷・欠け・異物を見つけたら NG。結果は PLC と AGV に届ける。",
          c: [
            { id: "mec-imgrec", l: "画像認識", ly: "L7", r: "画像の中の傷の位置と種類を見分ける。" },
            { id: "mec-dl", l: "ディープラーニング", ly: "L7", r: "良品と不良品の画像を大量に学ばせたモデルを使う。学習は東京のクラウドで行う。", rel: ["mgmt-ml"] },
            { id: "mec-infer", l: "推論", full: "学習と推論", t: "学習と推論", ly: "L7", r: "工場ではモデルを使って答えを出すだけ。重い学習はクラウドに任せる。" },
            { id: "mec-gpu", l: "GPU", ly: "L7", r: "画像の計算を並列にして、1枚を十数ミリ秒で判定する。" },
            { id: "mec-container", l: "コンテナ", ly: "L7", r: "判定のアプリをコンテナで動かし、新しいモデルに入れ替えやすくする。" },
          ],
        },
        {
          id: "mec-delay", l: "遅延", ly: "L4", v: "撮影から排出の指示まで 例：50ms 以内",
          r: "電波・コア・判定・PLC までの時間を全部足して、部品が排出の位置に来るまでに間に合わせる。",
          c: [{ id: "mec-jitter", l: "ジッター", ly: "L4", r: "平均が速くても、たまに大きく遅れると間に合わない。5G の QoS とスケジューリングでばらつきを抑える。" }],
        },
        {
          id: "mec-modbus", l: "Modbus/TCP", t: false, ly: "L7", v: "TCP 502",
          d: "工場の機器の制御に広く使う Modbus を TCP/IP の上で使う形。クライアントがサーバー（PLC など）のレジスタを読み書きする。",
          s: [MODBUS, IANA(502, "mbap")],
          r: "MEC がクライアントになり、PLC の保持レジスタに「NG」を書き込む。",
          rel: ["plc-reg"],
          c: [{ id: "mec-wkp", l: "ウェルノウンポート", ly: "L4", v: "502（mbap）", r: "Modbus/TCP の決まったポート。ファイアウォールでこの番号だけを許す。" }],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "工場のルーター（管理用の VPN）", zone: "edge", col: 1, row: 0, icon: "router", t: false,
      v4: "10.45.100.253",
      d: "工場のネットワークと外の回線をつなぐルーター。ここでは東京のクラウドとの IPsec の VPN の端になる。",
      s: [RFC(4301, "IPsec の構成")],
      r: "運用の記録や SIM の管理の通信だけを、暗号化して東京へ送る。画像や制御のデータはここを通さない。",
      c: [
        {
          id: "rt-ipsec", l: "IPsec", ly: "L3", v: "203.0.113.45 ⇔ 198.51.100.80",
          r: "工場と東京のクラウドの間に、インターネットを通る暗号のトンネルを作る。",
          c: [
            { id: "rt-ike", l: "IKE", ly: "L4", v: "UDP 500／4500", r: "トンネルを作る前に、お互いを認証して鍵を決める。" },
            { id: "rt-tunnel", l: "トンネルモード", ly: "L3", r: "元のパケットを丸ごと暗号化し、ルーターどうしのアドレスの外側の IP を付ける。" },
            { id: "rt-esp", l: "ESP", ly: "L3", r: "暗号化した中身を運ぶ形式。途中からは中のアドレスもポートも見えない。", c: [{ id: "hdr-esp", hdr: "esp" }] },
          ],
        },
      ],
    },

    /* ---------------- 工場の LAN（制御） ---------------- */
    {
      id: "fw", l: "ファイアウォール", full: "制御用 LAN の境界のファイアウォール", zone: "ot", col: 0, row: 0, icon: "wall", t: "ファイアウォール",
      v4: "10.45.100.254", v6: "2001:db8:45:100::fe",
      r: "MEC のネットワークと、PLC のいる制御用の LAN の間に置く。決めた通信だけを通す。",
      c: [
        { id: "fw-allow", l: "許可リスト", ly: "L4", v: "10.45.100.50 → 192.168.10.20：TCP 502 だけ許可", r: "MEC から PLC への Modbus/TCP だけを通し、ほかは全部止める。5G の端末から PLC へは直接届かない。" },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "MEC が始めた接続の返事（PLC からの応答）は、状態を覚えているので自動で通す。" },
        { id: "fw-deny", l: "暗黙の deny", ly: "L4", r: "許可リストの最後に「ほかは全部止める」がある。5G の端末から PLC への直接の通信もここで止まる。" },
        { id: "fw-vlan", l: "VLAN", ly: "L2", v: "VLAN 10（制御用）", r: "制御用の LAN は事務用の LAN と VLAN で分け、行き来はこのファイアウォールだけにする。" },
        {
          id: "fw-itot", l: "ITとOTの分離", t: false, ly: "L3",
          d: "事務や情報処理のネットワーク（IT）と、機械を動かす制御のネットワーク（OT）を分け、境界で通信を絞る考え方。制御のネットワークは止まると生産が止まるので、強く守る。",
          s: [IPAICS],
          r: "5G の端末やクラウドからの通信が、PLC にじかに届かないようにする。",
        },
      ],
    },
    {
      id: "plc", l: "PLC", full: "PLC（ラインの制御装置）", zone: "ot", col: 1, row: 0, icon: "cpu", t: false,
      v4: "192.168.10.20", v6: "2001:db8:45:10::20",
      d: "Programmable Logic Controller。工場の機械を、プログラムに従って決まった順に動かす制御装置。シーケンサとも呼ぶ。",
      s: [MODBUS],
      r: "MEC から NG の知らせを受けたら、排出の装置を動かして不良品をラインから外す。",
      c: [
        { id: "plc-reg", l: "保持レジスタ", t: false, ly: "L7", v: "アドレス 0（40001）＝ 1（NG）", d: "Modbus で読み書きできる 16 ビットの値の入れ物。機能コード 0x06 で1つ書き込む。", s: [MODBUS], r: "MEC が NG なら 1 を書く。PLC のプログラムがこの値を見て動く。", c: [{ id: "plc-mbap", l: "MBAPヘッダー", t: false, ly: "L7", d: "Modbus/TCP のメッセージの先頭に付く 7 バイトの欄。要求と応答を対応づける番号や長さが入る。", s: [MODBUS], r: "下の図で欄を確かめる。", c: [{ id: "hdr-mbap", hdr: "mbap" }] }] },
        { id: "plc-ladder", l: "ラダー図", ly: "L7", r: "「レジスタが 1 なら、部品が来た時に排出の装置をオン」をはしごの形のプログラムで書く。" },
        { id: "plc-seq", l: "シーケンス制御", ly: "L7", r: "排出 → 確認 → レジスタを 0 に戻す、の順に進める。" },
      ],
    },

    /* ---------------- 東京のクラウド ---------------- */
    {
      id: "mgmt", l: "クラウド", full: "東京のクラウド（運用管理）", zone: "cloud", col: 0, row: 0, icon: "cloud", t: false,
      v4: "172.31.0.10",
      d: "工場のローカル 5G と MEC を遠くから見守り、設定やモデルを配るための、クラウドの上の管理の仕組み。",
      s: [ETSIMEC],
      r: "利用者のデータは来ない。運用の記録、SIM の加入者の管理、AI のモデルの配信だけを受け持つ。",
      c: [
        { id: "mgmt-hybrid", l: "ハイブリッドクラウド", ly: "L7", r: "止まってはいけない通信と判定は工場の中（オンプレミス）、管理と学習はクラウド、と使い分ける。" },
        {
          id: "mgmt-sim", l: "SIMの管理", t: false, ly: "L7",
          d: "新しい端末の SIM（eSIM のプロファイル）を発行し、その加入者の情報を 5G のコアの UDM に登録・削除すること。",
          s: [TS23501],
          r: "カメラを1台増やすときは、ここで IMSI と鍵を登録して工場の UDM に配る。登録が漏れると端末はつながらない。",
          rel: ["cp-ausf"],
        },
        { id: "mgmt-syslog", l: "syslog", ly: "L7", v: "UDP 514（VPN の中）", r: "5G コアや MEC の記録を集め、つながらない端末がないかを東京から見る。" },
        { id: "mgmt-alive", l: "死活監視", ly: "L7", r: "基地局・コア・MEC が動いているかを定期的に確かめ、止まったら工場の担当者に知らせる。" },
        { id: "mgmt-snmp", l: "SNMP", ly: "L7", r: "基地局やサーバーの稼働や負荷を定期的に集める。" },
        { id: "mgmt-ntp", l: "NTP", ly: "L7", r: "記録の時刻をそろえる。時刻がずれると、どの障害が先かが分からない。" },
        { id: "mgmt-twin", l: "デジタルツイン", ly: "L7", r: "判定の結果と AGV の位置を集め、クラウドの上の工場の写しで、ラインの配置や搬送の順を試す。" },
        { id: "mgmt-ml", l: "機械学習", ly: "L7", r: "工場から集めた不良品の画像でモデルを学習し直し、新しいモデルを MEC に配る。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["cam", "gnb"], ["agv", "gnb"], ["gnb", "cp"], ["gnb", "upf"], ["cp", "upf"],
    ["upf", "mec"], ["mec", "fw"], ["fw", "plc"], ["mec", "rt"], ["cp", "rt"], ["rt", "mgmt"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "検査カメラの電源を入れる。工場の 4.7GHz 帯の SSB を見つけてセルを選び、ランダムアクセスのあと、基地局の CU と RRC のつながりを作る。", path: ["cam", "gnb"], on: ["cam-rrc", "cam-ssb", "cam-rach", "gnb-ru", "gnb-du", "gnb-cu", "gnb-band", "gnb-tdd", "gnb-quasi", "gnb-self"] },
    { t: "Registration Request を送る。SUPI は電波に流さず、楕円曲線の公開鍵で暗号化した SUCI（999-002…）で名乗る。基地局は NGAP で包んで N2 から AMF へ渡す。", path: ["cam", "gnb", "cp"], on: ["cam-reg", "cam-suci", "cam-imsi", "gnb-n2", "cp-amf"] },
    { t: "UDM が秘密鍵で SUCI を SUPI に戻し、加入者の情報を引いて認証の材料を作る。AMF は RAND と AUTN をカメラへ送る。", path: ["cp", "gnb", "cam"], on: ["cp-ausf", "cp-sidf", "cp-ecc", "cp-aka", "cp-randautn"] },
    { t: "カメラの USIM が AUTN で網が本物か確かめ、RES* を返す。AUSF が期待した値と比べて認証が済み、鍵の階層から NAS と無線区間の鍵を作って暗号化を始める。", path: ["cam", "gnb", "cp"], on: ["cam-res", "cam-k", "cp-cr", "cp-replay", "cp-keys", "cam-nassec", "gnb-as", "gnb-pdcp", "cp-sba"] },
    { t: "AMF が Registration Accept を返す。5G-GUTI と、使ってよいスライス（Allowed NSSAI：SST 1）が届く。", path: ["cp", "gnb", "cam"], on: ["cam-guti", "cp-slice", "cp-nssf"] },
    { t: "PDU セッションを頼む。DNN は factory、スライスは SST 1、タイプは IPv4v6。", path: ["cam", "gnb", "cp"], on: ["cam-pdu", "cam-dnn", "cam-pdutype", "cam-dual", "cp-smf"] },
    { t: "SMF が工場の中の UPF を選び、PFCP でパケットの見分け方（PDR）と転送先（FAR）・QoS（QER）を設定する。PCF の方針で画像は 5QI 9 にする。", path: ["cp", "upf"], pk: [
      { seg: ["cp", "upf"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:30", sip: "172.16.45.30", dip: "172.16.45.20", ttl: "64", sport: "8805", dport: "8805", "PFCP": "Session Establishment Request", "PDR（上り）": "TEID 0x00004501", note: "SMF と UPF の間は構内の制御用の網。PFCP は UDP 8805 で、ルールを入れるだけで利用者のデータは運ばない。" },
    ], on: ["cp-n4", "cp-pcf", "upf-pdr", "upf-far", "upf-qer", "cam-qfi"] },
    { ip: 4, t: "SMF が IPv4 アドレス 10.45.0.11 を決め、PDU Session Establishment Accept で返す。基地局はデータ用の無線ベアラを作り、UPF と TEID を教え合って N3 のトンネルができる。", path: ["cp", "gnb", "cam"], on: ["cp-ipalloc", "cam-addr", "gnb-n3", "gnb-teid", "upf-n3"] },
    { ip: 6, t: "SMF が /64 のプレフィックスを決め、UPF がトンネル経由で RA を送る。カメラは SLAAC で 2001:db8:45:a::11 を作る。", path: ["upf", "gnb", "cam"], on: ["cp-ipalloc", "upf-ra", "cam-slaac", "cam-addr", "gnb-n3"] },
    { t: "AGV も同じように登録し、URLLC のスライス（SST 2）で PDU セッションを作る。5QI 82 の GBR のフローで、遅れの目標は 10ms。", path: ["agv", "gnb", "cp", "upf"], on: ["agv-urllc", "agv-snssai", "agv-5qi", "agv-gbr", "cp-slice", "gnb-sa"] },
    { t: "部品が来たのでカメラが撮る。宛先の MEC は PDU セッションの向こう側なので、ARP も近隣探索もせずにそのまま送り出す。", path: ["cam"], on: ["cam-shot", "cam-addr", "cam-encap"] },
    { ip: 4, t: "MEC へ TCP の SYN を送る。基地局が GTP-U で包んで UPF へ。UPF はトンネルを外し、TTL を1減らして N6 から MEC へ送る。", path: ["cam", "gnb", "upf", "mec"], pk: [
      { seg: ["cam", "gnb"], sip: "10.45.0.11", dip: "10.45.100.50", ttl: "64", sport: "50000", dport: "443", "無線": "4.7GHz 帯・DRB 1・QFI 1", note: "電波の区間に MAC アドレスはない。PDCP で暗号化して送る。" },
      { seg: ["gnb", "upf"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", sip: "10.45.0.11", dip: "10.45.100.50", ttl: "64", sport: "50000", dport: "443", "外側の送信元IP": "172.16.45.10", "外側の宛先IP": "172.16.45.20", "外側のUDP": "2152", "TEID": "0x00004501", "QFI": "1", note: "基地局が外側の IP・UDP・GTP-U を付ける。中のパケットは何も変わらない。" },
      { seg: ["upf", "mec"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:21", sip: "10.45.0.11", dip: "10.45.100.50", ttl: "63", sport: "50000", dport: "443", note: "UPF がトンネルを外し、ルーターとして TTL を1減らして N6 の MAC で送る。" },
    ], on: ["cam-tcp", "gnb-n3", "gnb-tunnel", "gnb-udp", "upf-n3", "upf-pdr", "upf-n6", "upf-route", "upf-ttl", "cam-ip4hdr"] },
    { ip: 6, t: "MEC へ TCP の SYN を送る。中は IPv6 でも、基地局と UPF の間の外側は IPv4 のまま運ぶ。UPF が外してホップリミットを1減らす。", path: ["cam", "gnb", "upf", "mec"], pk: [
      { seg: ["cam", "gnb"], sip: "2001:db8:45:a::11", dip: "2001:db8:45:100::50", ttl: "64", sport: "50000", dport: "443", "無線": "4.7GHz 帯・DRB 1・QFI 1" },
      { seg: ["gnb", "upf"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:10", sip: "2001:db8:45:a::11", dip: "2001:db8:45:100::50", ttl: "64", sport: "50000", dport: "443", "外側の送信元IP": "172.16.45.10", "外側の宛先IP": "172.16.45.20", "外側のUDP": "2152", "TEID": "0x00004501", "QFI": "1", note: "外側は IPv4、中は IPv6。トンネルなので途中の網は中の版を気にしない。" },
      { seg: ["upf", "mec"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:21", sip: "2001:db8:45:a::11", dip: "2001:db8:45:100::50", ttl: "63", sport: "50000", dport: "443", note: "UPF がトンネルを外し、ホップリミットを1減らす。" },
    ], on: ["cam-tcp", "gnb-n3", "gnb-tunnel", "upf-n3", "upf-n6", "upf-ttl", "cam-ip6hdr", "mec-gua"] },
    { t: "TLS で暗号化して、画像を POST /inspect で送る。画像は MSS ごとに分かれ、GTP-U の分を足しても N3 の網の MTU に収まる大きさで流れる。", path: ["cam", "gnb", "upf", "mec"], on: ["cam-https", "cam-tls", "cam-mtu", "cam-mss", "mec-https", "gnb-sched", "gnb-ofdma", "gnb-mimo"] },
    { t: "MEC が GPU で推論し、約 15ms で「NG（傷あり）」と判定する。撮影から排出までの時間の目標に収まっている。", path: ["mec"], on: ["mec-ai", "mec-imgrec", "mec-dl", "mec-infer", "mec-gpu", "mec-container", "mec-edge", "mec-delay"] },
    { t: "MEC が Modbus/TCP で PLC の保持レジスタに 1 を書く。ファイアウォールが許可リストの TCP 502 を確かめ、ルーターとして TTL を1減らして制御用の LAN へ通す。", path: ["mec", "fw", "plc"], pk: [
      { seg: ["mec", "fw"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:50", sip: ["10.45.100.50", "2001:db8:45:100::50"], dip: ["192.168.10.20", "2001:db8:45:10::20"], ttl: "64", sport: "51000", dport: "502", "機能コード": "0x06（1つ書く）" },
      { seg: ["fw", "plc"], dmac: "00:00:5E:00:53:70", smac: "00:00:5E:00:53:61", sip: ["10.45.100.50", "2001:db8:45:100::50"], dip: ["192.168.10.20", "2001:db8:45:10::20"], ttl: "63", sport: "51000", dport: "502", "VLAN": "10", "機能コード": "0x06（1つ書く）", note: "ファイアウォールはアドレスを書き換えない（NAT なし）。MAC が付け替わり、TTL が1減る。" },
    ], on: ["mec-modbus", "mec-wkp", "fw-allow", "fw-deny", "fw-vlan", "fw-itot", "plc-reg", "plc-mbap"] },
    { t: "PLC のラダー図のプログラムがレジスタの 1 を見て、部品が来たときに排出の装置を動かす。済んだらレジスタを 0 に戻す。応答はステートフルインスペクションで MEC へ戻る。", path: ["plc", "fw", "mec"], on: ["plc-ladder", "plc-seq", "fw-stateful"] },
    { t: "MEC が AGV に「不良品の箱を取りに来て」と送る。UPF が下りの TEID で包み、URLLC のフローとして基地局が先に送る。", path: ["mec", "upf", "gnb", "agv"], pk: [
      { seg: ["mec", "upf"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:50", sip: ["10.45.100.50", "2001:db8:45:100::50"], dip: ["10.45.0.21", "2001:db8:45:b::21"], ttl: "64", sport: "443", dport: "52000", note: "MEC はスタティックルートで、端末宛てを UPF（10.45.100.1）へ送る。" },
      { seg: ["upf", "gnb"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:20", sip: ["10.45.100.50", "2001:db8:45:100::50"], dip: ["10.45.0.21", "2001:db8:45:b::21"], ttl: "63", sport: "443", dport: "52000", "外側の送信元IP": "172.16.45.20", "外側の宛先IP": "172.16.45.10", "外側のUDP": "2152", "TEID": "0x0000B021", "QFI": "2（5QI 82）", note: "下りは宛先アドレスの PDR で見分け、FAR に従って基地局の決めた TEID で包む。" },
      { seg: ["gnb", "agv"], sip: ["10.45.100.50", "2001:db8:45:100::50"], dip: ["10.45.0.21", "2001:db8:45:b::21"], ttl: "63", sport: "443", dport: "52000", "無線": "4.7GHz 帯・DRB 2・QFI 2", note: "基地局がトンネルを外し、優先度の高い無線ベアラで先に送る。PDCP の複製で二重に送ることもある。" },
    ], on: ["mec-route", "upf-pdr", "upf-far", "upf-qer", "agv-5qi", "gnb-sched", "gnb-dup", "gnb-cg"] },
    { t: "AGV が倉庫のほうへ走り、隣の DU のセルへハンドオーバーする。UPF とアドレスは変わらず、指示が途切れたら安全停止する仕組みも動いている。", path: ["agv", "gnb", "cp"], on: ["agv-ho", "gnb-cell", "gnb-beam", "upf-psa", "agv-stop", "agv-timer"] },
    { t: "MEC がカメラに 200 OK と判定の結果を返す。UPF と基地局を通り、同じトンネルを逆に戻る。", path: ["mec", "upf", "gnb", "cam"], on: ["mec-https", "upf-far", "cam-https"] },
    { t: "5G コアと MEC の記録を、工場のルーターから IPsec の VPN で東京のクラウドへ送る。外へ出るのは管理の通信だけ。", path: ["cp", "rt", "mgmt"], pk: [
      { seg: ["cp", "rt"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:30", sip: "172.16.45.30", dip: "172.31.0.10", ttl: "64", sport: "40514", dport: "514" },
      { seg: ["rt", "mgmt"], sip: "172.16.45.30", dip: "172.31.0.10", ttl: "63", sport: "40514", dport: "514", "外側の送信元IP": "203.0.113.45", "外側の宛先IP": "198.51.100.80", "SPI": "0x00004545", note: "トンネルモードの ESP で丸ごと暗号化し、外側の IP を付ける。中のアドレスとポートは途中から見えない。" },
    ], on: ["rt-ipsec", "rt-ike", "rt-tunnel", "rt-esp", "mgmt-syslog", "mgmt-snmp", "mgmt-alive", "mgmt-ntp", "cp-onprem"] },
    { t: "クラウドで学習し直したモデルを MEC に配り、新しいカメラの SIM の加入者を UDM に登録する。工場の通信はクラウドが止まっても続く。", path: ["mgmt", "rt", "mec"], on: ["mgmt-ml", "mgmt-twin", "mgmt-hybrid", "mgmt-sim", "mec-container", "cp-nfv"] },
  ],
  faults: [
    {
      id: "no-subscriber", l: "SIM の加入者が UDM に登録されていない",
      after: 2,
      at: "cp",
      steps: [
        { t: "UDM が SUCI を SUPI（imsi-999002000000011）に戻すが、その加入者の情報がない。新しいカメラの eSIM はクラウドで発行したが、工場の UDM への登録が漏れていた。認証の材料を作れない。", path: ["cp"], on: ["cp-ausf", "cp-sidf", "mgmt-sim"] },
        { t: "AMF が Registration Reject を返す。5G AKA まで進まないので、鍵も IP アドレスもない。", path: ["cp", "gnb", "cam"], on: ["cp-amf", "cam-reg"] },
        { t: "カメラの画面には電波の強さは出るのに「サービスなし（圏外）」と出て、少し待っては登録をやり直す。画像は送られず、検査が止まる。", path: ["cam"], on: ["cam-reg", "cam-esim"] },
      ],
      check: "5G コアの加入者の一覧に、eSIM の IMSI（999-002-…）と鍵が正しく入っているかを見る。AMF の記録で Registration Reject とその理由（原因の番号）を確かめる。",
    },
    {
      id: "n3-mtu", l: "GTP-U の分だけ MTU を超え、大きいパケットだけ落ちる",
      after: 13,
      at: "upf",
      steps: [
        { t: "SYN と SYN/ACK は小さいので通った。MEC が TLS のサーバー証明書を 1500 バイトいっぱいのパケットで返す。", path: ["mec", "upf"], on: ["mec-https", "cam-mtu"] },
        { t: "UPF が GTP-U で包むと外側の IP・UDP・GTP-U で約 44 バイト増え、1544 バイトになる。N3 の網のスイッチは MTU 1500 で、大きすぎるフレームを黙って捨てる。スイッチなので ICMP も返らず、PMTUD も働かない。", path: ["upf", "gnb"], on: ["gnb-n3", "gnb-tunnel", "upf-far"] },
        { t: "カメラには証明書が届かず、TLS のハンドシェイクが終わらない。何度か再送したあと「MEC に接続できません（タイムアウト）」と出る。ping のような小さい通信は通るので気づきにくい。", path: ["cam"], on: ["cam-tls", "cam-https", "cam-mss"] },
      ],
      check: "MEC から ping -M do -s 1472 10.45.0.11 と -s 1400 を比べ、大きさで落ちるかを見る。N3 の網の MTU を大きくする（ジャンボフレーム）か、端末の MTU を小さく知らせる・TCP の MSS を書き換える。",
    },
    {
      id: "slice-denied", l: "AGV のスライス（SST 2）が契約にない",
      after: 9,
      at: "cp",
      steps: [
        { t: "AGV が Requested NSSAI に SST 2 を入れて登録する。ところが UDM の AGV の契約には SST 1 しか入っておらず、AMF は Allowed NSSAI に SST 2 を入れず、拒否したスライスとして返す。", path: ["agv", "gnb", "cp"], on: ["agv-snssai", "cp-slice", "cp-nssf", "cp-amf"] },
        { t: "AGV は URLLC のスライスで PDU セッションを作れず、MEC からの指示が届かない。", path: ["agv"], on: ["agv-urllc", "agv-5qi"] },
        { t: "決めた時間内に指示が来ないので、AGV は安全停止する。操作盤に「通信異常で停止」と出て、不良品が運ばれずにたまる。", path: ["agv"], on: ["agv-stop", "agv-timer"] },
      ],
      check: "AMF の記録で AGV の Requested NSSAI と Allowed NSSAI・拒否されたスライスを比べる。UDM の契約に SST 2 を足し、SMF と UPF が SST 2 を受け持つ設定かも確かめる。",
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
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。基地局は中のパケットの TTL を変えず、UPF で1減る。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17（GTP-U の外側の IP ヘッダーでは 17）、ESP は 50。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "カメラの 10.45.0.11（外側のヘッダーなら基地局の 172.16.45.10）。"], ["宛先IPアドレス", 32, "MEC の 10.45.100.50（外側のヘッダーなら UPF の 172.16.45.20）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。UPF やファイアウォールで1減る。"],
        ["送信元IPアドレス", 128, "カメラの 2001:db8:45:a::11。"], ["宛先IPアドレス", 128, "MEC の 2001:db8:45:100::50。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "カメラが選んだ 50000。"], ["宛先ポート", 16, "443（HTTPS）。PLC への Modbus/TCP なら 502。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー（GTP-U の外側）", src: [RFC(768, "UDP"), TS29281],
      fields: [
        ["送信元ポート", 16, "送る側が選ぶ番号（2152 のこともある）。"], ["宛先ポート", 16, "GTP-U は 2152、PFCP は 8805。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    gtpu: {
      title: "GTP-U ヘッダー（N3）", src: [TS29281, TS23501],
      fields: [
        ["バージョン", 3, "1（GTPv1）。"], ["PT", 1, "1 なら GTP（0 は課金用の GTP'）。"], ["予約", 1, "0。"],
        ["E", 1, "拡張ヘッダーがあれば 1。5G の N3 では QFI を運ぶ拡張ヘッダーを付ける。"], ["S", 1, "シーケンス番号の欄を使うなら 1。"], ["PN", 1, "N-PDU 番号の欄を使うなら 1。"],
        ["メッセージタイプ", 8, "利用者のデータを運ぶ G-PDU は 255。"], ["長さ", 16, "最初の8バイトより後ろの長さ（バイト）。"],
        ["TEID", 32, "受け側のトンネルの番号。カメラの上りは UPF が決めた 0x00004501。"],
        ["シーケンス番号・N-PDU 番号・次の拡張ヘッダーの種類", 32, "E・S・PN のどれかが 1 のときだけ付く欄。"],
        ["拡張ヘッダー（PDU Session Container）", 0, "QoS フローの番号（QFI）などを入れる。カメラは QFI 1、AGV は QFI 2。"],
        ["中身（T-PDU）", 0, "端末の IP パケットそのもの（IPv4 でも IPv6 でもよい）。"],
      ],
    },
    mbap: {
      title: "Modbus/TCP（MBAP ヘッダーと PDU）", src: [MODBUS],
      fields: [
        ["トランザクション ID", 16, "要求と応答を対応づける番号。クライアント（MEC）が付け、PLC は応答に同じ値を写す。"],
        ["プロトコル ID", 16, "Modbus は 0。"],
        ["長さ", 16, "この欄より後ろ（ユニット ID から）のバイト数。"],
        ["ユニット ID", 8, "つないだ先の機器を見分ける番号。TCP で PLC に直接つなぐときはふつう使わない（0xFF など）。"],
        ["機能コード", 8, "何をするか。0x06 は保持レジスタを1つ書く、0x03 は読む。"],
        ["データ", 0, "書くレジスタのアドレス（16 ビット）と値（16 ビット）。ここではアドレス 0 に 1（NG）。"],
      ],
    },
    esp: {
      title: "ESP（トンネルモード、AES-GCM）", src: [RFC(4303, "ESP"), RFC(4106, "ESP の AES-GCM")],
      fields: [
        ["SPI", 32, "どの SA で守ったかを表す番号。受け手はこれで鍵を引く。"],
        ["シーケンス番号", 32, "SA ごとの通し番号。受け手はリプレイを見抜くのに使う。"],
        ["IV", 64, "AES-GCM の初期化ベクトル（8バイト）。パケットごとに変え、平文で送る。"],
        ["ペイロードデータ", 0, "暗号化された元の IP パケット（内側の IP ヘッダー 172.16.45.30 → 172.31.0.10 から）。"],
        ["パディング", 0, "長さをそろえるための詰め物（0〜255バイト）。暗号化される。"],
        ["パディング長", 8, "パディングのバイト数。暗号化される。"],
        ["次ヘッダー", 8, "中身の種類。トンネルモードでは IPv4 なら 4、IPv6 なら 41。"],
        ["ICV", 128, "改ざんを見つける値（16バイト）。合わなければ受け手は捨てる。"],
      ],
    },
  },
};
