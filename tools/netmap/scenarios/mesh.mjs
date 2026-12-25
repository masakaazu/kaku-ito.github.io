/*
  シナリオ44：那覇の家の Wi-Fi メッシュ（Wi-Fi 7）で、ビデオ通話をしながら2階から1階へ移る

  書き方（build.mjs が common/netmap/mesh.json に変える）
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

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・203.0.113.0/24、RFC 3849 の 2001:db8::/32、
  RFC 7042 の MAC 00:00:5E:00:53:xx）と、家の中の私設アドレス（192.168.1.0/24）を使う。SSID は仮の例。
  構成は仮の例：1階のメインルーターが EasyMesh のコントローラーと家の出口（NAPT・DHCP・RA）を兼ね、
  2階のサテライトは 6GHz 帯の無線バックホールでつながる L2 のブリッジ（エージェント）。両方が同じ SSID を出す。
  スマホは Wi-Fi 7 の MLO で2階のサテライトにつながり、東京のビデオ通話サーバーと RTP（UDP）で映像と音声をやり取りする。
  通話の途中で1階へ降り、802.11k・802.11v・802.11r で1階のメインルーターの AP に移る。
  MAC の例：スマホ（MLD）:2A、サテライトの AP :B2・バックホールの子機 :C2、メインルーターの AP :B1・バックホールの AP :C1・LAN 側 :01・WAN 側 :02。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE11 = { label: "IEEE 802.11 作業部会（無線 LAN）", href: "https://www.ieee802.org/11/" };
const IEEE11STD = { label: "IEEE 802.11-2024（無線 LAN の MAC と PHY。802.11k・r・v は本体に取り込み済み）", href: "https://standards.ieee.org/ieee/802.11/10548/" };
const IEEE11BE = { label: "IEEE 802.11be-2024「Enhancements for Extremely High Throughput (EHT)」", href: "https://standards.ieee.org/ieee/802.11be/7516/" };
const TGBE = { label: "IEEE P802.11 Task Group BE (EHT) の経過（2024年9月に承認）", href: "https://www.ieee802.org/11/Reports/tgbe_update.htm" };
const WFA7 = { label: "Wi-Fi Alliance「Wi-Fi CERTIFIED 7」（320MHz・MLO・4K QAM）", href: "https://www.wi-fi.org/discover-wi-fi/wi-fi-certified-7" };
const WFAMESH = { label: "Wi-Fi Alliance「Wi-Fi EasyMesh」", href: "https://www.wi-fi.org/discover-wi-fi/wi-fi-easymesh" };
const WFASEC = { label: "Wi-Fi Alliance「Security」（WPA3・PMF）", href: "https://www.wi-fi.org/discover-wi-fi/security" };
const IEEE1905 = { label: "IEEE 1905.1-2013（家庭内ネットワークの抽象化層）", href: "https://standards.ieee.org/ieee/1905.1/4995/" };
const SOUMU6G = { label: "総務省 報道資料「5.2GHz帯無線LAN及び6GHz帯無線LANの導入に向けた関係規定の整備」意見募集の結果と答申（令和4年7月15日）", href: "https://www.soumu.go.jp/menu_news/s-news/01kiban12_02000144.html" };
const SOUMUBE = { label: "総務省 報道資料「IEEE 802.11be の検討動向等を踏まえた無線LANの技術基準の改正」等の意見募集（令和5年9月）", href: "https://www.soumu.go.jp/menu_news/s-news/01kiban12_02000154.html" };
const ITM320 = { label: "ITmedia「IEEE 802.11be（Wi-Fi 7）320MHz幅での通信が解禁に」（2023年12月22日の告示改正）", href: "https://www.itmedia.co.jp/pcuser/amp/2312/22/news133.html" };
const ITM6E = { label: "ITmedia「Wi-Fi 6E ついに解禁」（2022年9月2日の省令公布、屋内 200mW・屋内外 25mW）", href: "https://www.itmedia.co.jp/pcuser/articles/2209/02/news169.html" };

export default {
  id: "mesh",
  order: 44,
  title: "家の Wi-Fi メッシュ（Wi-Fi 7）で、ビデオ通話をしながら部屋を移っても切れない",
  lead: "那覇の家のスマホが、2階のサテライトから無線バックホールで1階のメインルーターへ中継されてビデオ通話を始め、1階へ降りる途中で切れずに AP を移るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "up", label: "家の2階（サテライト）", place: "okinawa", line: 0 },
    { id: "down", label: "家の1階（メインルーター）", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dc", label: "ビデオ通話のデータセンター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（家は那覇、IX と通話サーバーは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "家のメッシュとプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とビデオ通話サーバー", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["isprt", "ix"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    IEEE11, IEEE11STD, IEEE11BE, TGBE, WFA7, WFAMESH, WFASEC, IEEE1905, SOUMU6G, SOUMUBE, ITM320, ITM6E,
    RFC(3550, "RTP"), RFC(3711, "SRTP"), RFC(7667, "RTP のトポロジー"), RFC(8325, "DiffServ と IEEE 802.11 の対応"), RFC(768, "UDP"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(2131, "DHCP"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"),
    RFC(826, "ARP"), RFC(3022, "NAPT"),
  ],
  devices: [
    /* ---------------- 家の2階 ---------------- */
    {
      id: "phone", l: "スマホ", full: "スマホ（Wi-Fi 7、ビデオ通話アプリ）", zone: "up", col: 0, row: 1, icon: "device-mobile", t: false,
      d: "持ち歩く携帯端末。Wi-Fi の無線を内蔵し、OS が 802.11 の接続・ローミングと TCP/IP を受け持つ。",
      s: [IEEE11STD],
      v: "MAC 00:00:5E:00:53:2A",
      r: "このシナリオの出発点。2階の部屋でサテライトにつなぎ、東京のサーバーとビデオ通話をしながら1階の居間へ歩く。",
      c: [
        {
          id: "ph-wifi7", l: "Wi-Fi 7", ly: "L2", v: "IEEE 802.11be",
          r: "スマホ・サテライト・メインルーターがそろって対応している規格。速さよりも、複数の帯を同時に使って遅れと途切れを減らすことが通話に効く。",
          c: [
            {
              id: "ph-mlo", l: "MLO", full: "MLO（マルチリンク動作）", t: false, ly: "L2", v: "2.4GHz・5GHz・6GHz の3リンク",
              d: "Multi-Link Operation。1台の端末と1台の AP が、複数の周波数帯のリンクを1つの接続としてまとめて使う Wi-Fi 7 の仕組み。空いているリンクで送ったり、同時に送ったりして、速さと信頼性を上げる。",
              s: [IEEE11BE, WFA7],
              r: "1つのアソシエーションで3つの帯のリンクを張り、そのとき空いているリンクでフレームを送る。どれか1つの帯が混んでも通話のフレームは別の帯で進む。",
              rel: ["sat-ap", "mr-ap"],
              c: [
                {
                  id: "ph-mld", l: "MLD", full: "MLD（マルチリンクデバイス）", t: false, ly: "L2", v: "MLD の MAC 00:00:5E:00:53:2A",
                  d: "Multi-Link Device。MLO で複数のリンクを束ねる機器。リンクごとの MAC アドレスとは別に、上の層から見える MAC アドレスを1つ持つ。",
                  s: [IEEE11BE],
                  r: "ブリッジや IP から見えるスマホの MAC は MLD の1つ（:2A）だけ。どのリンクで送っても、サテライトの MAC アドレステーブルの記録は1行で済む。",
                },
                {
                  id: "ph-emlsr", l: "EMLSR", t: false, ly: "L2",
                  d: "Enhanced Multi-Link Single Radio。無線を1組しか持たない端末が、複数のリンクで待ち受け、相手から呼ばれたリンクに素早く切り替えて1本ずつ送受信する MLO の動き方。",
                  s: [IEEE11BE],
                  r: "電池を気にするスマホでは、3つの帯を聞きながら、実際に送るのは空いた1本ずつという動き方が多い。",
                },
              ],
            },
            { id: "ph-qam", l: "QAM", ly: "L2", v: "4096-QAM（1回に12ビット）", r: "Wi-Fi 7 は 4096-QAM（4K QAM）で、Wi-Fi 6 の 1024-QAM（10ビット）より1回に2ビット多く送る。ただし電波がきれいなときだけ使える。", rel: ["ph-snr"] },
            { id: "ph-snr", l: "SNR", ly: "L2", v: "例：40dB 以上", r: "電波と雑音の比。4096-QAM は点の間隔が細かいので、すぐそばで SNR が高いときしか使えない。離れると細かくない変調に自動で落ちる。" },
            { id: "ph-ofdma", l: "OFDMA", ly: "L2", r: "チャネルを細かい区画（RU）に分け、複数の端末へ同時に送る。Wi-Fi 7 では1台に複数の区画をまとめて割り当てられる。" },
            { id: "ph-bf", l: "ビームフォーミング", ly: "L2", r: "AP がスマホのいる方向へ電波を集める。階段の途中のように電波が弱い場所でも、少しでも長く安定させる。" },
            { id: "ph-mumimo", l: "MU-MIMO", ly: "L2", r: "アンテナを使い分けて、家族の複数の端末へ同時に別々のデータを送る。" },
            { id: "ph-6e", l: "Wi-Fi 6E", ly: "L2", r: "6GHz 帯を使い始めた世代。Wi-Fi 7 は 6GHz 帯に 320MHz 幅と MLO を加えた。" },
            { id: "ph-std", l: "IEEE 802.11 の規格", ly: "L2", tc: ["ccna"], r: "Wi-Fi 4（n）・5（ac）・6（ax）・7（be）と世代が進む。古い端末も同じ SSID につなげるよう、AP は下の世代にも対応する。" },
            { id: "ph-wfa", l: "Wi-Fi Alliance", ly: "L2", r: "Wi-Fi 7・EasyMesh・WPA3 の認定をする業界団体。認定を受けた機器どうしなら、作った会社が違ってもつながる。" },
          ],
        },
        {
          id: "ph-assoc", l: "アソシエーション", ly: "L2",
          r: "SAE の認証のあと、サテライトに「HOME-MESH につなぎたい」と申し込む。Wi-Fi 7 ではここで3つの帯のリンクをまとめて張る（マルチリンクのセットアップ）。",
          rel: ["ph-mlo", "ph-mdid"],
          c: [
            { id: "ph-probe", l: "プローブ", ly: "L2", r: "スマホが「HOME-MESH はいますか」とプローブ要求を出し、サテライトがプローブ応答を返す。" },
            { id: "ph-rnr", l: "RNR", ly: "L2", r: "2.4GHz・5GHz のビーコンに同じ AP の 6GHz の情報が入っているので、スマホは 6GHz 帯を全部探さずにリンクを張れる。" },
          ],
        },
        {
          id: "ph-wpa3", l: "WPA3", ly: "L2", v: "WPA3-Personal（SAE）",
          r: "家の Wi-Fi の暗号と認証。6GHz 帯と Wi-Fi 7 では WPA3 が必須なので、WPA2 だけの古い設定では 6GHz のリンクが張れない。",
          c: [
            {
              id: "ph-sae", l: "SAE", ly: "L2",
              r: "パスワードそのものは流さず、Commit と Confirm の2往復で、お互いが同じパスワードを知っていることを確かめて PMK を作る。",
              c: [
                { id: "ph-offline", l: "オフライン辞書攻撃", ly: "L2", r: "WPA2-PSK では4ウェイを録音されると手元でパスワードを試され放題だったが、SAE ではそれができない。" },
                { id: "ph-pfs", l: "前方秘匿性", ly: "L2", r: "接続ごとに鍵交換をするので、あとでパスワードが漏れても、録られた過去の通話の暗号は解けない。" },
              ],
            },
            {
              id: "ph-trans", l: "WPA3 の移行モード", t: false, ly: "L2",
              d: "古い端末のために、同じ SSID で WPA2-PSK と WPA3-SAE の両方を受け付ける設定。6GHz 帯では WPA2 が使えないので、移行モードはない。",
              s: [WFASEC],
              r: "2.4GHz・5GHz では古い家電のために移行モードにしても、6GHz のリンクは WPA3 だけ。スマホは WPA3 でつなぐので3つの帯をまとめられる。",
            },
            { id: "ph-pmf", l: "PMF", ly: "L2", tc: ["ccna"], r: "切断などの管理フレームにも暗号の保護をかける。WPA3 では必須で、にせの切断フレームで通話中に追い出されることを防ぐ。" },
            {
              id: "ph-4way", l: "4ウェイハンドシェイク", ly: "L2",
              r: "サテライトとの PMK から、この接続だけの鍵（PTK）を作る。802.11r を使うときは、最初の接続でだけ行い、移るときは省く。",
              c: [
                { id: "ph-pmk", l: "PMK", ly: "L2", r: "SAE で作った鍵の元。802.11r では、ここから PMK-R0・PMK-R1 を順に作る。", rel: ["ph-pmkr"] },
                {
                  id: "ph-ptk", l: "PTK", t: false, ly: "L2",
                  d: "Pairwise Transient Key。端末と AP の1対1の通信を暗号化する鍵。PMK（802.11r では PMK-R1）と双方の乱数・MAC アドレスから両方が同じ計算で作る。",
                  s: [IEEE11STD],
                  r: "AP を移るたびに作り直す鍵。802.11r では FT 認証の中で作るので、4ウェイを待たない。",
                },
                { id: "ph-gtk", l: "GTK", ly: "L2", r: "ブロードキャストやマルチキャスト（ARP・RA など）を暗号化する鍵。4ウェイの3回目でサテライトから受け取る。" },
              ],
            },
          ],
        },
        {
          id: "ph-roam", l: "ローミング", ly: "L2", tc: ["ccna"],
          r: "2階のサテライトから1階のメインルーターの AP へ、通話を続けたまま移る。移るかどうかを決めるのはスマホで、AP は情報と勧めを出すだけ。",
          rel: ["sat-ssid", "mr-ess"],
          c: [
            { id: "ph-handover", l: "ハンドオーバー", ly: "L2", tc: ["ap"], r: "通信を切らずにつながる先を替えること。家の中の AP の乗り換えも、利用者から見ればこれにあたる。" },
            { id: "ph-rssi", l: "RSSI", ly: "L2", v: "-55dBm → -75dBm", r: "階段を降りるとサテライトの電波が弱くなる。スマホは RSSI がしきい値を下回ると、移る先を探し始める。" },
            { id: "ph-sticky", l: "スティッキークライアント", ly: "L2", r: "強い AP がそばにあるのに、弱いサテライトにしがみつく端末。11k と 11v はこれを防ぐ助け。" },
            {
              id: "ph-11k", l: "802.11k", ly: "L2",
              r: "サテライトに近くの AP の一覧を頼み、全部のチャネルを探さずに移る先の候補を知る。",
              c: [
                {
                  id: "ph-nr", l: "ネイバーレポート", t: false, ly: "L2", v: "1階 AP：BSSID 00:00:5E:00:53:B1、5GHz ch36・6GHz",
                  d: "802.11k の無線測定のフレームで、AP が端末に近くの AP の BSSID・チャネル・対応する機能などの一覧を返すもの。",
                  s: [IEEE11STD],
                  r: "1階の AP の BSSID とチャネルが分かるので、スマホは短い時間でそのチャネルだけを確かめられる。",
                },
              ],
            },
            {
              id: "ph-11v", l: "802.11v", ly: "L2",
              r: "サテライトが BSS Transition で「1階の AP に移ってはどうか」と勧める。勧めはコントローラーの判断で出る。",
              rel: ["mr-steer"],
              c: [
                {
                  id: "ph-btm", l: "BSS Transition Management", full: "BSS Transition Management（BTM）", t: false, ly: "L2", v: "候補：00:00:5E:00:53:B1",
                  d: "802.11v の WNM のフレーム。AP が BTM 要求で移る先の候補の一覧を送り、端末が BTM 応答で受け入れるか断るかを返す。",
                  s: [IEEE11STD],
                  r: "スマホが受け入れの BTM 応答を返し、1階の AP へ移る手続きに入る。",
                  c: [{ id: "hdr-btm", hdr: "btm" }],
                },
              ],
            },
            {
              id: "ph-11r", l: "802.11r", ly: "L2",
              r: "移るたびに SAE と4ウェイをやり直すと、その間フレームが止まる。FT で鍵の手続きを2往復に縮め、通話の途切れを数十ミリ秒以下にする。",
              rel: ["ph-pmkr"],
              c: [
                {
                  id: "ph-mdid", l: "モビリティドメイン", t: false, ly: "L2", v: "MDID 0xA1B2",
                  d: "802.11r で、鍵を共有して高速に移れる AP のまとまり。AP はビーコンなどの MDE（Mobility Domain 要素）でその ID を知らせる。",
                  s: [IEEE11STD],
                  r: "サテライトも1階の AP も同じ MDID を出しているので、スマホはその間なら FT で移れると分かる。",
                },
                {
                  id: "ph-pmkr", l: "PMK-R0 と PMK-R1", t: false, ly: "L2",
                  d: "802.11r の鍵の階層。最初の接続で PMK から PMK-R0 を作って持ち主（R0KH）が持ち、そこから AP ごとの PMK-R1 を作って各 AP（R1KH）に渡す。端末は同じ計算で自分でも作れる。",
                  s: [IEEE11STD],
                  r: "最初につないだサテライトが PMK-R0 を持ち、1階の AP 用の PMK-R1 を前もってバックホール越しに渡しておく。",
                  rel: ["sat-r0kh", "mr-r1kh"],
                },
                {
                  id: "ph-ftauth", l: "FT 認証", t: false, ly: "L2", v: "認証アルゴリズム 2（FT）",
                  d: "802.11r で、移る先の AP と交わす認証フレームの往復。乱数（SNonce・ANonce）と鍵の名前を交換し、PMK-R1 から新しい PTK を作る。",
                  s: [IEEE11STD],
                  r: "スマホが1階の AP と直接（Over-the-Air）FT 認証を1往復する。SAE の重い計算はしない。",
                },
                {
                  id: "ph-ftds", l: "Over-the-DS", t: false, ly: "L2",
                  d: "802.11r の FT の手続きを、今つながっている AP を経由して移る先の AP と行うやり方。直接電波で行うのは Over-the-Air。",
                  s: [IEEE11STD],
                  r: "このスマホは Over-the-Air を使う。Over-the-DS ならサテライトとバックホールを通って手続きする。",
                },
                {
                  id: "ph-reassoc", l: "再アソシエーション", t: false, ly: "L2",
                  d: "端末が同じ ESS の中で別の AP につなぎ直す申し込み（Reassociation Request／Response）。802.11r ではこの中で鍵の確認を済ませ、4ウェイを省く。",
                  s: [IEEE11STD],
                  r: "1階の AP に再アソシエーションし、マルチリンクも張り直す。応答が返ればすぐに暗号化したデータを送れる。",
                },
              ],
            },
          ],
        },
        {
          id: "ph-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口の組。IPv4 は DHCP、IPv6 は RA でもらう。",
          s: [RFC(2131, "DHCP"), RFC(4862, "SLAAC")],
          r: "サテライトはブリッジなので、2階でも1階でも同じネットワーク（192.168.1.0/24）。部屋を移ってもアドレスは変わらない。",
          c: [
            { id: "ph-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "つないだ直後にブロードキャストで DHCP サーバーを探す。サーバーは1階のメインルーターにしかない。", rel: ["mr-dhcpd"], c: [{ id: "ph-discover", l: "DHCPDISCOVER", ly: "L7", r: "送信元 0.0.0.0、宛先 255.255.255.255 のブロードキャスト。サテライトがバックホールへそのまま中継する。" }] },
            {
              id: "ph-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.20", v6: "2001:db8:1::20",
              r: "スマホの住所。ローミングの前後で変わらないので、通話の相手から見ても同じ端末のまま。",
              c: [
                { id: "ph-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.1.20", r: "家の中だけのアドレス。外へ出るときはメインルーターが NAPT で置き換える。", rel: ["mr-napt"] },
                { id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::20", r: "IPv6 ではスマホ自身がインターネットで通じるアドレスを持ち、そのまま通話サーバーと話す。" },
                { id: "ph-lla", l: "リンクローカルアドレス", ly: "L3", ip: 6, v: "fe80::20", r: "家の LAN の中だけで使う。RA や近隣探索のやり取りに使う。" },
              ],
            },
            { id: "ph-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "2階と1階は同じ /24。サテライトはルーターではないので、ここで区切られない。" },
            { id: "ph-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "2001:db8:1::/64", r: "家全体で1つの /64。どの AP につながっても同じプレフィックス。" },
            { id: "ph-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "1階のメインルーター。2階にいるときもサテライトを素通りしてここに届く。", rel: ["mr-gw"] },
            { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "メインルーターの RA のプレフィックスから自分でアドレスを作る。RA はサテライトをブリッジで通ってくる。", rel: ["mr-ra"], c: [{ id: "ph-dad", l: "DAD", ly: "L3", r: "作ったアドレスが家の中で重なっていないか、近隣要請で確かめてから使う。" }] },
            { id: "ph-arp", l: "ARP", ly: "L2", ip: 4, r: "ゲートウェイ 192.168.1.1 の MAC を尋ねる。ARP リクエストはブロードキャストなので、サテライトがバックホールへ流す。", c: [{ id: "ph-arpcache", l: "ARP キャッシュ", ly: "L2", v: "192.168.1.1 → 00:00:5E:00:53:01", r: "ローミングしてもゲートウェイの MAC は変わらないので、覚えた対応をそのまま使える。" }] },
            {
              id: "ph-ndp", l: "近隣探索", ly: "L3", ip: 6,
              r: "ゲートウェイ fe80::1 の MAC を近隣要請（NS）で尋ね、近隣広告（NA）で受け取る。",
            },
          ],
        },
        {
          id: "ph-call", l: "ビデオ通話アプリ", t: false, ly: "L7",
          d: "カメラとマイクの映像・音声を符号化し、RTP で相手やサーバーへ送り、届いたものを再生するアプリ。呼び出しや参加の手続き（シグナリング）は別の通信で行う。",
          s: [RFC(3550, "RTP")],
          r: "東京の通話サーバーと、映像と音声をそれぞれ RTP の流れで送り合う。シグナリングはここでは省く。",
          c: [
            {
              id: "ph-rtp", l: "RTP", ly: "L7",
              r: "映像・音声のパケットに通し番号と時刻の印を付けて UDP で送る。遅れて届いたものは再送しても役に立たないので、捨てて先へ進む。",
              c: [
                { id: "hdr-rtp", hdr: "rtp" },
                { id: "ph-rtpseq", l: "RTP のシーケンス番号", t: false, ly: "L7", v: "例：4120, 4121, 4122…", d: "RTP のパケットごとに1ずつ増える16ビットの番号。受け手はこれで抜けや入れ替わりを見つける。", s: [RFC(3550, "RTP")], r: "ローミングの前後で番号が途切れなく続けば、通話は1つも落ちずに移れたことになる。" },
              ],
            },
            { id: "ph-srtp", l: "SRTP", t: false, ly: "L7", d: "Secure RTP。RTP の中身を暗号化し、改ざんを検出する値を付けるプロファイル。", s: [RFC(3711, "SRTP")], r: "通話の中身は端から端まで暗号化される。Wi-Fi の WPA3 は無線の区間だけの暗号なので、それとは別にかかる。" },
            {
              id: "ph-udp", l: "UDP", ly: "L4",
              r: "RTP を運ぶ。接続を作らず再送もしないので、遅れが小さい。",
              c: [
                { id: "hdr-udp", hdr: "udp" },
                { id: "ph-port", l: "ポート番号", ly: "L4", v: "52000 → 10000", r: "スマホ側は OS が選んだ 52000 番、サーバー側は通話サービスが決めた 10000 番（例）。" },
                { id: "ph-conless", l: "コネクションレス", ly: "L4", r: "接続の状態を持たないので、ローミングで経路の途中が替わっても、作り直す接続がない。" },
              ],
            },
            { id: "ph-codec", l: "コーデック", ly: "L7", r: "映像と音声を圧縮する。電波が悪くなると、アプリは画質を下げて送る量を減らす。" },
            { id: "ph-jitter", l: "ジッター", ly: "L7", r: "無線の再送や乗り換えで、パケットの届く間隔がばらつく。" },
            { id: "ph-jbuf", l: "ジッターバッファー", ly: "L7", v: "例：40〜80ミリ秒", r: "届いたパケットを少しためてから再生する。802.11r で途切れが数十ミリ秒に収まれば、ここで吸収できる。", rel: ["ph-11r"] },
            {
              id: "ph-wmm", l: "WMM", ly: "L2",
              r: "音声のフレームに電波を取る優先を付け、家族の動画やダウンロードより先に送る。",
              c: [
                { id: "ph-ac", l: "アクセスカテゴリ", ly: "L2", v: "音声 AC_VO・映像 AC_VI", r: "音声はいちばん待ち時間の短い AC_VO、映像は AC_VI のキューに入る。" },
                { id: "ph-dscp", l: "DSCP", ly: "L3", v: "音声 EF（46）・映像 AF41（34）", r: "アプリが IP ヘッダーに付けた印。AP は RFC 8325 の考え方で WMM の優先に写し替える。" },
              ],
            },
            {
              id: "ph-encap", l: "カプセル化", ly: "L2",
              r: "RTP → UDP → IP → 802.11 の順に包む。無線の区間では Ethernet ではなく 802.11 のフレームになる。",
              c: [
                { id: "ph-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先のアドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.20、宛先 192.0.2.50。サテライトでは変わらず、メインルーターの NAPT で送信元が変わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "ph-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:1::20、宛先 2001:db8:50::50。端から端まで変わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "sat", l: "サテライト", full: "サテライト（メッシュの子機、2階）", zone: "up", col: 1, row: 1, icon: "access-point", t: false,
      d: "メッシュ Wi-Fi で、メインルーターから離れた場所に置く子機。端末向けの AP と、メインルーターへつなぐ無線バックホールを持ち、フレームを L2 で中継する。",
      s: [WFAMESH],
      v: "AP 00:00:5E:00:53:B2／バックホール 00:00:5E:00:53:C2",
      r: "2階の部屋の電波を受け持つ。ルーターの働きはなく、スマホのフレームをバックホールへブリッジするだけ。",
      c: [
        {
          id: "sat-mesh", l: "メッシュWi-Fi", ly: "L2",
          r: "メインルーターとサテライトが1つのネットワークとして動き、家全体を同じ SSID で覆う。",
          c: [
            { id: "sat-topo", l: "メッシュ型", ly: "L2", r: "子機が増えると、子機どうしもつながって網の目になる。ここではサテライト1台なので、1本のバックホール。" },
            { id: "sat-repeater", l: "Wi-Fi中継器", ly: "L2", r: "単純な中継器は別の SSID を出したり、受けた電波と同じチャネルで送り直して速度が半分になったりする。メッシュは専用のバックホールと同じ SSID でこれを避ける。" },
          ],
        },
        {
          id: "sat-agent", l: "EasyMesh のエージェント", t: false, ly: "L2",
          d: "Wi-Fi EasyMesh で、コントローラーの指示に従って動く AP。自分の電波の状態やつながっている端末の様子を報告し、設定やステアリングの指示を受ける。",
          s: [WFAMESH, IEEE1905],
          r: "スマホの RSSI が下がったことを1階のコントローラーに報告し、指示を受けて BTM 要求を出す。",
          rel: ["mr-ctrl"],
        },
        {
          id: "sat-bh", l: "無線バックホール", t: false, ly: "L2", v: "6GHz 帯・320MHz 幅",
          d: "メッシュ Wi-Fi で、サテライトとメインルーターの間をつなぐ中継の通り道。端末向けの電波（フロントホール）とは別の無線やチャネルを使うと、速度を落とさずに中継できる。",
          s: [WFAMESH],
          r: "2階と1階の間を 6GHz 帯の専用の無線でつなぐ。スマホの通話のフレームは全部ここを通る。",
          c: [
            {
              id: "sat-bsta", l: "バックホールの子機", t: false, ly: "L2", v: "00:00:5E:00:53:C2",
              d: "サテライトの中で、メインルーターのバックホール用の AP に端末のようにつなぐ無線。EasyMesh では backhaul STA と呼ぶ。",
              s: [WFAMESH],
              r: "起動するとメインルーターのバックホールの BSS を探し、WPA3 でつなぐ。",
              rel: ["mr-bhbss"],
            },
            { id: "sat-6g", l: "6GHz帯", ly: "L2", v: "5925〜6425MHz（日本）", r: "使う機器が少なく干渉が少ないのでバックホールに向く。ただし周波数が高いぶん、壁や床で弱くなりやすい。", rel: ["mr-jp6g"] },
            { id: "sat-width", l: "チャネル幅", ly: "L2", v: "320MHz（5945〜6265MHz）", r: "Wi-Fi 7 の最大の幅。日本の 6GHz 帯は 500MHz なので、重ならない 320MHz は1本しか取れない。残りの 160MHz を端末向けに回す。", rel: ["mr-chplan"] },
            {
              id: "sat-4addr", l: "4アドレスのフレーム", t: false, ly: "L2",
              d: "802.11 のデータフレームで、To DS と From DS の両方を 1 にし、アドレスを4つ使う形。無線の両端（RA・TA）と本当の宛先・送信元（DA・SA）を別々に書けるので、無線で LAN どうしをブリッジできる。",
              s: [IEEE11STD],
              r: "バックホールでは RA・TA がバックホールの両端、DA・SA がスマホとゲートウェイの MAC。スマホの MAC を残したまま中継できる。",
              c: [{ id: "hdr-wlan4", hdr: "wlan4" }],
            },
            { id: "sat-retry", l: "再送", ly: "L2", r: "無線では ACK が返らなかったフレームを AP が送り直す。電波が弱いと再送が増え、遅れとジッターになる。" },
          ],
        },
        {
          id: "sat-bridge", l: "ブリッジ", ly: "L2", tc: ["ap"], v: "管理用 192.168.1.2",
          r: "スマホ向けの AP とバックホールの間で、MAC アドレスを見てフレームを中継する。IP は見ないので TTL も減らさない。",
          c: [
            { id: "sat-mactable", l: "MAC アドレステーブル", ly: "L2", v: "00:00:5E:00:53:2A → 2階の AP 側", r: "スマホは自分の AP の先、ゲートウェイはバックホールの先、と覚えている。" },
            { id: "sat-learn", l: "MAC アドレスの学習", ly: "L2", r: "スマホから届いたフレームの送信元 :2A を見て、AP 側にいると覚える。" },
            { id: "sat-flood", l: "フラッディング", ly: "L2", r: "DHCPDISCOVER や ARP リクエストのブロードキャストは、バックホールにもほかの端末にも流す。" },
            { id: "sat-aging", l: "MACアドレスのエージング", ly: "L2", r: "スマホが1階へ移ると :2A のフレームが来なくなり、しばらくして記録が消える。" },
            { id: "sat-bdomain", l: "ブロードキャストドメイン", ly: "L2", r: "サテライトはルーターではないので、家全体が1つのブロードキャストドメイン。だから DHCP や RA が2階まで届く。" },
          ],
        },
        {
          id: "sat-ap", l: "アクセスポイント", full: "アクセスポイント（2階、フロントホール）", ly: "L2", tc: ["ccna"],
          r: "2階の部屋の端末をつなぐ AP。2.4GHz・5GHz・6GHz の3つの帯で、同じ SSID を出す。",
          c: [
            { id: "sat-ssid", l: "SSID", ly: "L2", v: "HOME-MESH", r: "1階と同じ名前とパスワード。コントローラーが配るので、利用者はサテライトごとに設定しない。" },
            { id: "sat-bssid", l: "BSSID", ly: "L2", v: "00:00:5E:00:53:B2", r: "SSID が同じでも、サテライトの AP と1階の AP は BSSID が違う。ローミングで変わるのはこちら。" },
            { id: "sat-beacon", l: "ビーコン", ly: "L2", r: "約 100 ミリ秒ごとに SSID・WPA3・モビリティドメイン・Wi-Fi 7 のマルチリンクの情報を知らせる。" },
            { id: "sat-5g", l: "5GHz帯", ly: "L2", v: "ch100（80MHz 幅）", r: "1階の ch36 と重ならないチャネルを使う。", c: [{ id: "sat-dfs", l: "DFS", ly: "L2", r: "ch100 は気象レーダーなどと共用なので、レーダーを見つけたら別のチャネルへ移らなければならない。その間 5GHz のリンクは止まるが、MLO なら他の帯で続く。" }] },
            { id: "sat-24g", l: "2.4GHz帯", ly: "L2", v: "ch6（20MHz 幅）", r: "遠くまで届くが混みやすい。1階は ch1 にして重ならないようにする。" },
            { id: "sat-csma", l: "CSMA/CA", ly: "L2", tc: ["ccna"], r: "電波が空いているかを確かめてから送る。同じチャネルの機器が多いほど待ち時間が増える。" },
            { id: "sat-hidden", l: "隠れ端末問題", ly: "L2", r: "1階の端末と2階のスマホは互いの電波が聞こえず、同時に送ってぶつかることがある。" },
            {
              id: "sat-r0kh", l: "R0KH", full: "R0KH（PMK-R0 の持ち主）", t: false, ly: "L2",
              d: "802.11r で、端末の最初の接続で PMK-R0 を作って持ち、移る先の AP（R1KH）のために PMK-R1 を作って渡す役。",
              s: [IEEE11STD],
              r: "スマホが最初につないだサテライトがこの役。1階の AP 用の PMK-R1 をバックホール越しに渡す。",
              rel: ["mr-r1kh"],
            },
          ],
        },
      ],
    },

    /* ---------------- 家の1階 ---------------- */
    {
      id: "mainrt", l: "メインルーター", full: "メインルーター（メッシュの親機、1階）", zone: "down", col: 0, row: 1, icon: "router", t: false,
      d: "メッシュ Wi-Fi の親機。家の回線につながるルーター（NAPT・DHCP・RA）と、AP・バックホールの AP・メッシュ全体を管理するコントローラーを1台で兼ねる。",
      s: [WFAMESH, RFC(3022, "NAPT")],
      v: "LAN 00:00:5E:00:53:01／WAN 00:00:5E:00:53:02",
      r: "1階の居間に置く。家の出口であり、サテライトを束ねる司令塔でもある。",
      c: [
        {
          id: "mr-ctrl", l: "EasyMesh のコントローラー", t: false, ly: "L2",
          d: "Wi-Fi EasyMesh で、メッシュ全体の設定・チャネル・端末の振り分けを決める役。エージェント（各 AP）から報告を集め、指示を出す。",
          s: [WFAMESH],
          r: "サテライトに SSID・パスワード・チャネルを配り、スマホの RSSI の報告を見て移動を勧めさせる。",
          rel: ["sat-agent"],
          c: [
            { id: "mr-easymesh", l: "EasyMesh", full: "Wi-Fi EasyMesh", t: false, ly: "L2", d: "Wi-Fi Alliance が認定する、メッシュ Wi-Fi の機器どうしのやり取りの決まり。作った会社が違う AP でも1つのメッシュにまとめられる。", s: [WFAMESH], r: "この決まりに沿っているので、プロバイダが貸すルーターに別の会社のサテライトを足すこともできる。" },
            { id: "mr-1905", l: "IEEE 1905.1", t: false, ly: "L2", d: "Wi-Fi・Ethernet・電力線などの家庭内ネットワークを、L2 と L3 の間の抽象化層でまとめて扱う規格。EasyMesh の制御メッセージはこの形で運ぶ。", s: [IEEE1905, WFAMESH], r: "コントローラーとエージェントは、バックホールの上で 1905.1 のメッセージをやり取りする。" },
            { id: "mr-onboard", l: "オンボーディング", t: false, ly: "L2", d: "新しい機器をネットワークに参加させ、認証情報や設定を渡す手続き。EasyMesh では WPS のボタンや、QR コードを使う DPP（Wi-Fi Easy Connect）で行う。", s: [WFAMESH], r: "最初にサテライトを足すとき、ボタンや QR コードでバックホールのパスワードを渡しておく。" },
            {
              id: "mr-steer", l: "クライアントステアリング", t: false, ly: "L2",
              d: "AP 側が端末の電波の状態を見て、もっと条件のよい AP や帯へ移るよう促すこと。802.11v の BTM などを使う。命令ではなく勧め。",
              s: [WFAMESH, IEEE11STD],
              r: "サテライトの報告でスマホが -75dBm まで下がったと知り、1階の AP を勧めるよう指示する。",
              rel: ["ph-11v"],
            },
            { id: "mr-chplan", l: "チャネル計画", ly: "L2", r: "2.4GHz は 1階 ch1・2階 ch6、5GHz は ch36 と ch100、6GHz は 320MHz をバックホール、160MHz を端末向けに配る。" },
            { id: "mr-cci", l: "同一チャネル干渉", ly: "L2", r: "6GHz の端末向けは 160MHz が1本しか残らないので、1階と2階が同じチャネルを分け合い、送る順番を待ち合う。" },
            { id: "mr-aci", l: "隣接チャネル干渉", ly: "L2", r: "2.4GHz で ch1 と ch3 のように近いチャネルを選ぶと、少しずれた電波が雑音になる。1・6・11 から選ぶ。" },
          ],
        },
        {
          id: "mr-ap", l: "アクセスポイント", full: "アクセスポイント（1階）", ly: "L2", tc: ["ccna"],
          r: "1階の居間の端末をつなぐ AP。スマホが移ってくる先。",
          c: [
            { id: "mr-ess", l: "ESS", ly: "L2", r: "1階とサテライトの AP が同じ SSID を出し、バックホールでつながって1つの ESS になる。だからスマホは乗り換えられる。" },
            { id: "mr-bssid", l: "BSSID", ly: "L2", v: "00:00:5E:00:53:B1", r: "ネイバーレポートと BTM 要求で、移る先としてスマホに知らされる。" },
            { id: "mr-5g", l: "5GHz帯", ly: "L2", v: "ch36（80MHz 幅）", r: "DFS の要らないチャネル。レーダーで止まることがない。" },
            { id: "mr-6g", l: "6GHz帯", ly: "L2", v: "160MHz 幅（6265〜6425MHz）", r: "端末向けの 6GHz。バックホールの 320MHz と重ならない残りの部分を使う。" },
            { id: "mr-24g", l: "2.4GHz帯", ly: "L2", v: "ch1（20MHz 幅）", r: "古い家電や離れた部屋の端末向け。" },
            { id: "mr-psc", l: "PSC", ly: "L2", r: "6GHz の端末向けのチャネルを PSC から選んでおくと、RNR がない端末にも見つけてもらいやすい。" },
            { id: "mr-tpc", l: "TPC", ly: "L2", tc: ["ccna"], r: "送信の強さを下げて電波の届く範囲を絞ると、1階と2階のセルの重なりがちょうどよくなり、移るきっかけがはっきりする。" },
            {
              id: "mr-bhbss", l: "バックホールのBSS", t: false, ly: "L2", v: "00:00:5E:00:53:C1",
              d: "メインルーターがサテライト専用に出す無線のネットワーク。端末向けの SSID とは分け、サテライトのバックホールの子機だけをつなぐ。",
              s: [WFAMESH],
              r: "6GHz の 320MHz でサテライトを受け入れる。4アドレスのフレームを受け、スマホの MAC のままブリッジに渡す。",
            },
            {
              id: "mr-r1kh", l: "R1KH", full: "R1KH（PMK-R1 を受け取る AP）", t: false, ly: "L2",
              d: "802.11r で、R0KH から自分用の PMK-R1 を受け取り、移ってきた端末と FT の手続きをする AP の役。",
              s: [IEEE11STD],
              r: "サテライトから前もって PMK-R1 を受け取っているので、スマホが来たらすぐ鍵を作れる。",
            },
          ],
        },
        {
          id: "mr-rule", l: "電波法", full: "6GHz 帯の規則（電波法）", ly: "L2",
          r: "日本で 6GHz 帯の無線 LAN を使えるのは、総務省が電波法の省令・告示を改めて認めてから。技適の付いた機器だけが使える。",
          c: [
            {
              id: "mr-jp6g", l: "日本の6GHz帯", t: false, ly: "L2", v: "5925〜6425MHz（500MHz 幅）",
              d: "日本では 2022年9月の省令改正で 6GHz 帯のうち 5925〜6425MHz が無線 LAN に開放された。2023年12月の告示改正で IEEE 802.11be（Wi-Fi 7）と 320MHz 幅も認められた。",
              s: [SOUMU6G, ITM6E, SOUMUBE, ITM320],
              r: "米国の 1200MHz より狭いので、320MHz のバックホールと 160MHz の端末向けで使い切る。",
            },
            {
              id: "mr-lpi", l: "LPI", full: "LPI（屋内の低電力）", t: false, ly: "L2", v: "屋内限定・EIRP 200mW 以下",
              d: "Low Power Indoor。6GHz 帯の無線 LAN のうち、屋内だけで使う代わりに 200mW 相当までの電力を認める区分。屋内外で使える区分（VLP）は 25mW 相当まで。",
              s: [ITM6E, ITM320],
              r: "家の中のメインルーターとサテライトはこの区分。屋外の庭へバックホールを伸ばすことはできない。",
            },
            { id: "mr-eirp", l: "EIRP", ly: "L2", r: "規則の上限はアンテナから出る強さで決まる。アンテナの利得が高いと、送信出力を下げる必要がある。" },
          ],
        },
        {
          id: "mr-bridge", l: "ブリッジ", full: "ブリッジ（LAN 側）", ly: "L2", tc: ["ap"],
          r: "1階の AP・バックホールの AP・有線の LAN ポートを1つの L2 にまとめ、ルーターの部分につなぐ。",
          c: [
            { id: "mr-mactable", l: "MAC アドレステーブル", ly: "L2", v: "00:00:5E:00:53:2A → バックホール（移る前）", r: "移る前はスマホをバックホールの先と覚えているので、下りのフレームをサテライトへ送る。" },
            {
              id: "mr-move", l: "MAC アドレスの移動", t: false, ly: "L2", v: ":2A バックホール → 1階の AP",
              d: "端末が別のポートの先へ移ったとき、ブリッジが新しいポートから届いたフレームの送信元を見て、表の記録を書き換えること。",
              s: [{ label: "IEEE 802.1 作業部会（ブリッジ）", href: "https://www.ieee802.org/1/" }],
              r: "スマホの最初の上りのフレームが1階の AP から届いた時点で、:2A は1階の AP の先と書き換わり、下りも直接送るようになる。",
            },
          ],
        },
        {
          id: "mr-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1",
          r: "家の出口。スマホが2階にいても1階にいても、ここが次の行き先。",
          c: [
            { id: "mr-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ここで初めて1減る。サテライトはブリッジなので減らさない（IPv6 のホップリミットも同じ）。" },
            { id: "mr-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → ISP", v6: "::/0 → ISP", r: "通話サーバー宛てもプロバイダへ送る。" },
          ],
        },
        { id: "mr-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "192.168.1.2〜100", r: "スマホにもサテライトにもアドレスを配る。家の中で DHCP サーバーはこれ1台だけ。", rel: ["ph-dhcp"] },
        { id: "mr-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", r: "家全体に1つのプレフィックスを知らせる。サテライトはブリッジなので RA を流すだけで、自分では出さない。", rel: ["ph-slaac"] },
        {
          id: "mr-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "外へ出るとき送信元を 192.168.1.20:52000 から 203.0.113.5:61002 に書き換え、対応を変換表に覚える。",
          rel: ["ph-private"],
          c: [
            { id: "mr-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダからもらう、家で1つのアドレス。" },
            { id: "mr-nattable", l: "変換表", t: false, ly: "L4", v: "192.168.1.20:52000 ⇔ 203.0.113.5:61002", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。", s: [RFC(3022, "NAPT")], r: "ローミングしてもスマホのアドレスとポートは同じなので、この行はそのまま使われ、サーバーから見た相手も変わらない。" },
          ],
        },
      ],
    },

    /* ---------------- プロバイダとインターネット ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "router", t: false,
      d: "プロバイダの網の入口のルーター。家の回線を収容し、インターネットへの経路を持つ。",
      s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
      r: "那覇の家の光回線を収容し、通話のパケットを東京の IX へ送る。",
      c: [
        { id: "isp-ftth", l: "FTTH", ly: "L2", r: "家まで光ファイバーを引いた回線。家の中の無線が速くても、外の回線が詰まればそこが細い所になる。" },
        { id: "isp-ipoe", l: "IPoE", ly: "L3", r: "PPPoE の網終端装置を通らずに IPv6 で直接つなぐ。夜の混む時間でも遅れが増えにくい。" },
        { id: "isp-rtable", l: "ルーティングテーブル", ly: "L3", r: "宛先 192.0.2.50 や 2001:db8:50::50 を、東京への回線へ送ると決める。" },
      ],
    },
    {
      id: "ix", l: "IX", full: "IX（インターネットエクスチェンジ）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "Internet eXchange。多くのプロバイダや事業者のネットワークが1か所で相互につながる接続点。",
      s: [{ label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" }],
      r: "プロバイダの網と通話サービスの網が、大手町で交わる。",
      c: [
        { id: "ix-bgp", l: "BGP", ly: "L3", r: "プロバイダと通話サービスの AS が経路を交換し、通話サーバーへの道を決める。" },
      ],
    },
    {
      id: "sfu", l: "通話サーバー", full: "ビデオ通話サーバー", zone: "dc", col: 0, row: 1, icon: "server", t: false,
      d: "ビデオ通話の参加者から映像と音声の流れを受け取り、ほかの参加者へ転送するサーバー。",
      s: [RFC(3550, "RTP")],
      v4: "192.0.2.50", v6: "2001:db8:50::50",
      r: "スマホの映像と音声を受け、相手へ転送し、相手の流れをスマホへ送る。",
      c: [
        { id: "sfu-sfu", l: "SFU", t: false, ly: "L7", d: "Selective Forwarding Unit。参加者から受けた RTP の流れを、混ぜたり符号化し直したりせずに、選んでほかの参加者へ転送するサーバーの形。", s: [RFC(7667, "RTP のトポロジー")], r: "このサーバーの形。スマホの流れは相手へそのまま転送される。" },
        { id: "sfu-port", l: "待ち受けのポート", t: false, ly: "L4", v: "UDP 10000（例）", d: "サーバーが映像や音声の流れを受け付ける UDP のポート番号。番号はサービスごとに決まる。", s: [RFC(768, "UDP")], r: "ローミングの前後で、届く送信元（203.0.113.5:61002）が変わらないので、同じ流れとして扱い続ける。" },
        { id: "sfu-rtcp", l: "RTCP", t: false, ly: "L7", d: "RTP の流れの受信状況（失ったパケットの数・ジッターなど）を、送り手と受け手が定期的に知らせ合うプロトコル。", s: [RFC(3550, "RTP")], r: "ローミングで一瞬失ったパケットの数やジッターを報告し、アプリが画質を調整する手がかりにする。" },
        { id: "sfu-rtt", l: "RTT", ly: "L4", v: "例：那覇〜東京 約30ミリ秒", r: "パケットが行って返るまでの時間。会話が自然に感じられる範囲に収める。" },
        { id: "sfu-delay", l: "遅延", ly: "L7", r: "回線の遅れにジッターバッファーのため込みが加わる。家の中の無線が安定すれば、ため込みを短くできる。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "sat"], ["sat", "mainrt"], ["phone", "mainrt"], ["mainrt", "isprt"], ["isprt", "ix"], ["ix", "sfu"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "サテライトの電源を入れる。バックホールの子機がメインルーターの 6GHz 帯（320MHz 幅）のバックホール専用の BSS を見つけ、WPA3 でつなぐ。初めてのときはボタンか QR コードでパスワードを受け取っておく。", path: ["sat", "mainrt", "sat"], on: ["sat-bh", "sat-bsta", "mr-bhbss", "sat-6g", "sat-width", "mr-onboard", "sat-agent"] },
    { t: "メインルーターのコントローラーが IEEE 1905.1 のメッセージで、同じ SSID とパスワード、使うチャネルをサテライトに配る。日本の 6GHz 帯は屋内 500MHz なので、320MHz をバックホール、160MHz を端末向けに分ける。", path: ["mainrt", "sat"], on: ["mr-ctrl", "mr-easymesh", "mr-1905", "mr-chplan", "mr-cci", "mr-aci", "mr-rule", "mr-jp6g", "mr-lpi", "mr-eirp", "sat-mesh", "sat-topo", "sat-repeater"] },
    { t: "2階の部屋でスマホの Wi-Fi を入れる。サテライトのビーコンで HOME-MESH を見つけ、プローブで確かめる。2.4GHz・5GHz のビーコンの RNR で、同じ AP の 6GHz のリンクも分かる。", path: ["sat", "phone"], on: ["sat-ap", "sat-beacon", "sat-ssid", "sat-bssid", "ph-probe", "ph-rnr", "sat-24g", "sat-5g", "ph-6e", "ph-std", "ph-wfa"] },
    { t: "スマホとサテライトが SAE の Commit・Confirm を交わす。パスワードは流さずに確かめ合い、PMK を作る。", path: ["phone", "sat", "phone"], on: ["ph-wpa3", "ph-sae", "ph-offline", "ph-pfs", "ph-pmk", "ph-trans"] },
    { t: "アソシエーション。Wi-Fi 7 のマルチリンクのセットアップで 2.4GHz・5GHz・6GHz の3リンクを1つの接続にまとめる。ビーコンのモビリティドメイン（MDID）を見て、802.11r を使う最初の接続にする。", path: ["phone", "sat", "phone"], on: ["ph-assoc", "ph-wifi7", "ph-mlo", "ph-mld", "ph-emlsr", "ph-mdid", "ph-11r"] },
    { t: "4ウェイハンドシェイクで PTK と GTK が決まり、PMF も有効になる。同時にサテライトが PMK-R0 を持つ R0KH になる。", path: ["sat", "phone", "sat"], on: ["ph-4way", "ph-ptk", "ph-gtk", "ph-pmf", "ph-pmkr", "sat-r0kh"] },
    { t: "サテライトが1階の AP 用の PMK-R1 を作り、バックホール越しにメインルーター（R1KH）へ渡しておく。スマホが移ってきたとき、すぐ鍵を作れるようにする。", path: ["sat", "mainrt"], on: ["ph-pmkr", "sat-r0kh", "mr-r1kh", "sat-bh"] },
    { ip: 4, t: "スマホが DHCPDISCOVER をブロードキャストで送る。サテライトはブリッジとしてスマホの MAC を学習し、4アドレスのフレームでバックホールへ流す。", path: ["phone", "sat", "mainrt"], pk: [
      { seg: ["phone", "sat"], "RA（受け取る無線機）": "00:00:5E:00:53:B2", "TA（送った無線機）": "00:00:5E:00:53:2A", dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:2A", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "アドレスの数": "3", note: "端末から AP へのフレームは3アドレス。RA・TA はリンクごとのアドレスを使うが、ここでは MLD のアドレスで書く。" },
      { seg: ["sat", "mainrt"], "RA（受け取る無線機）": "00:00:5E:00:53:C1", "TA（送った無線機）": "00:00:5E:00:53:C2", dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:2A", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "アドレスの数": "4", note: "サテライトは RA・TA だけをバックホールの両端に替え、送信元 MAC（SA）はスマホのまま残す。IP は何も変わらない。" },
    ], on: ["ph-dhcp", "ph-discover", "sat-bridge", "sat-learn", "sat-flood", "sat-bdomain", "sat-4addr", "mr-dhcpd"] },
    { ip: 4, t: "メインルーターの DHCP サーバーが OFFER と ACK を返す。スマホのアドレス 192.168.1.20・/24・ゲートウェイ 192.168.1.1 が決まる。2階でも1階と同じネットワーク。", path: ["mainrt", "sat", "phone"], on: ["mr-dhcpd", "ph-ipconf", "ph-addr", "ph-private", "ph-mask", "ph-gw", "mr-mactable", "sat-mactable"] },
    { ip: 6, t: "メインルーターの RA（2001:db8:1::/64）が、サテライトのブリッジを通って2階まで届く。スマホは SLAAC で 2001:db8:1::20 を作り、DAD で重なりがないか確かめる。", path: ["mainrt", "sat", "phone"], on: ["mr-ra", "ph-ipconf", "ph-slaac", "ph-gua", "ph-lla", "ph-prefix", "ph-dad", "ph-gw", "sat-flood", "sat-bdomain"] },
    { ip: 4, t: "スマホが ARP でゲートウェイ 192.168.1.1 の MAC を尋ねる。リクエストはサテライトがバックホールへ流し、メインルーターが 00:00:5E:00:53:01 を返す。", path: ["phone", "sat", "mainrt", "sat", "phone"], on: ["ph-arp", "ph-arpcache", "sat-flood", "sat-learn", "mr-mactable"] },
    { ip: 6, t: "スマホが近隣要請（NS）で fe80::1 の MAC を尋ね、メインルーターが近隣広告（NA）で答える。", path: ["phone", "sat", "mainrt", "sat", "phone"], on: ["ph-ndp", "sat-learn", "mr-mactable"] },
    { t: "ビデオ通話を始める。アプリが映像と音声を符号化して RTP に入れ、SRTP で暗号化して UDP で送る。音声には DSCP EF を付け、WMM の AC_VO で電波を先に取る。", path: ["phone"], on: ["ph-call", "ph-codec", "ph-rtp", "ph-rtpseq", "ph-srtp", "ph-udp", "ph-port", "ph-conless", "ph-encap", "ph-wmm", "ph-ac", "ph-dscp"] },
    { ip: 4, t: "音声の RTP が東京へ向かう。サテライトは4アドレスで包み直すだけで IP も TTL も変えない。メインルーターで TTL が1減り、NAPT で送信元が 203.0.113.5:61002 に変わる。", path: ["phone", "sat", "mainrt", "isprt", "ix", "sfu"], pk: [
      { seg: ["phone", "sat"], "RA（受け取る無線機）": "00:00:5E:00:53:B2", "TA（送った無線機）": "00:00:5E:00:53:2A", dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:2A", sip: "192.168.1.20", dip: "192.0.2.50", ttl: "64", sport: "52000", dport: "10000", "リンク": "5GHz か 6GHz（MLO）" },
      { seg: ["sat", "mainrt"], "RA（受け取る無線機）": "00:00:5E:00:53:C1", "TA（送った無線機）": "00:00:5E:00:53:C2", dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:2A", sip: "192.168.1.20", dip: "192.0.2.50", ttl: "64", sport: "52000", dport: "10000", "リンク": "6GHz 320MHz（バックホール）", note: "4アドレスで包み直す。変わるのは RA・TA だけで、DA・SA・IP・TTL はそのまま（ブリッジなので）。" },
      { seg: ["mainrt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.50", ttl: "63", sport: "61002", dport: "10000", note: "ここで初めてルーターを越える。MAC は Ethernet の WAN 側に付け替わり、TTL が1減り、NAPT で送信元の IP とポートが変わる。" },
      { seg: ["isprt", "sfu"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "192.0.2.50", ttl: "56", sport: "61002", dport: "10000", note: "海底ケーブルと基幹回線のルーターを通った数だけ TTL が減っている。" },
    ], on: ["ph-ip4hdr", "sat-4addr", "sat-bridge", "mr-gw", "mr-ttl", "mr-default", "mr-napt", "mr-nattable", "mr-global", "isp-ftth", "isp-ipoe", "isp-rtable", "ix-bgp"] },
    { ip: 6, t: "音声の RTP が東京へ向かう。IPv6 は NAPT がなく、送信元 2001:db8:1::20 のまま。サテライトでは何も変わらず、メインルーターでホップリミットが1減る。", path: ["phone", "sat", "mainrt", "isprt", "ix", "sfu"], pk: [
      { seg: ["phone", "sat"], "RA（受け取る無線機）": "00:00:5E:00:53:B2", "TA（送った無線機）": "00:00:5E:00:53:2A", dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:2A", sip: "2001:db8:1::20", dip: "2001:db8:50::50", ttl: "64", sport: "52000", dport: "10000", "リンク": "5GHz か 6GHz（MLO）" },
      { seg: ["sat", "mainrt"], "RA（受け取る無線機）": "00:00:5E:00:53:C1", "TA（送った無線機）": "00:00:5E:00:53:C2", dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:2A", sip: "2001:db8:1::20", dip: "2001:db8:50::50", ttl: "64", sport: "52000", dport: "10000", "リンク": "6GHz 320MHz（バックホール）", note: "ブリッジは RA・TA を替えるだけ。ホップリミットも減らさない。" },
      { seg: ["mainrt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::20", dip: "2001:db8:50::50", ttl: "63", sport: "52000", dport: "10000", note: "IPv6 は書き換えなし。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "sfu"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:11", sip: "2001:db8:1::20", dip: "2001:db8:50::50", ttl: "56", sport: "52000", dport: "10000", note: "途中のルーターの数だけホップリミットが減る。" },
    ], on: ["ph-ip6hdr", "ph-gua", "sat-4addr", "mr-gw", "mr-ttl", "mr-default", "isp-ftth", "isp-ipoe", "isp-rtable", "ix-bgp"] },
    { t: "無線の区間では、スマホは MLO で空いているリンクを選んで送り、CSMA/CA で電波の空きを待つ。バックホールは 4096-QAM が使えるほど電波がきれいで、家族の動画と通話が同時に流れても詰まらない。", path: ["phone", "sat", "mainrt"], on: ["ph-mlo", "ph-emlsr", "ph-qam", "ph-snr", "ph-ofdma", "ph-mumimo", "ph-bf", "sat-width", "sat-csma", "sat-hidden", "sat-retry"] },
    { ip: 4, t: "サーバーが相手の映像と音声をスマホへ送る。メインルーターは変換表で宛先を 192.168.1.20:52000 に戻し、ブリッジの表でスマホはバックホールの先と分かるので、サテライトへ4アドレスで送る。", path: ["sfu", "ix", "isprt", "mainrt", "sat", "phone"], pk: [
      { seg: ["sfu", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:50", sip: "192.0.2.50", dip: "203.0.113.5", ttl: "64", sport: "10000", dport: "61002" },
      { seg: ["mainrt", "sat"], "RA（受け取る無線機）": "00:00:5E:00:53:C2", "TA（送った無線機）": "00:00:5E:00:53:C1", dmac: "00:00:5E:00:53:2A", smac: "00:00:5E:00:53:01", sip: "192.0.2.50", dip: "192.168.1.20", ttl: "55", sport: "10000", dport: "52000", "リンク": "6GHz 320MHz（バックホール）", note: "NAPT の変換表で宛先を戻し、MAC アドレステーブルで「:2A はバックホールの先」と分かるので4アドレスで送る。" },
      { seg: ["sat", "phone"], "RA（受け取る無線機）": "00:00:5E:00:53:2A", "TA（送った無線機）": "00:00:5E:00:53:B2", dmac: "00:00:5E:00:53:2A", smac: "00:00:5E:00:53:01", sip: "192.0.2.50", dip: "192.168.1.20", ttl: "55", sport: "10000", dport: "52000", "リンク": "5GHz か 6GHz（MLO）", note: "サテライトは3アドレスに戻してスマホへ。IP と TTL は変えない。" },
    ], on: ["sfu-sfu", "sfu-port", "sfu-rtt", "mr-nattable", "mr-mactable", "sat-4addr", "sat-mactable", "ph-jitter", "ph-jbuf", "sfu-delay"] },
    { t: "通話しながら階段を降りる。サテライトの RSSI が -75dBm まで下がる。スマホは 802.11k のネイバーレポートを頼み、1階の AP の BSSID とチャネルを受け取る。", path: ["phone", "sat", "phone"], on: ["ph-roam", "ph-handover", "ph-rssi", "ph-11k", "ph-nr", "mr-bssid"] },
    { t: "サテライトのエージェントがスマホの弱い電波をコントローラーに報告する。コントローラーの指示で、サテライトが 802.11v の BTM 要求で1階の AP を勧め、スマホは受け入れの BTM 応答を返す。", path: ["sat", "mainrt", "sat", "phone", "sat"], on: ["sat-agent", "mr-ctrl", "mr-steer", "ph-11v", "ph-btm", "ph-sticky"] },
    { t: "スマホが1階の AP と直接（Over-the-Air）FT 認証を1往復する。1階の AP は前もって受け取った PMK-R1 を使い、SAE をやり直さずに新しい鍵の材料を交換する。", path: ["phone", "mainrt", "phone"], pk: [
      { seg: ["phone", "mainrt"], "RA（受け取る無線機）": "00:00:5E:00:53:B1", "TA（送った無線機）": "00:00:5E:00:53:2A", "BSSID": "00:00:5E:00:53:B1", "フレーム": "認証の要求（アルゴリズム 2＝FT）", "MDID": "0xA1B2", "中身": "SNonce・PMK-R0 の名前", note: "移る先の AP に直接送る管理フレーム。IP の層はまだ関係しない。" },
      { seg: ["mainrt", "phone"], "RA（受け取る無線機）": "00:00:5E:00:53:2A", "TA（送った無線機）": "00:00:5E:00:53:B1", "BSSID": "00:00:5E:00:53:B1", "フレーム": "認証の応答（アルゴリズム 2＝FT）", "MDID": "0xA1B2", "中身": "ANonce・R1KH の ID", note: "両方が PMK-R1 と2つの乱数から同じ PTK を計算できる。" },
    ], on: ["ph-11r", "ph-ftauth", "ph-ptk", "ph-ftds", "ph-mdid", "ph-pmkr", "mr-r1kh"] },
    { t: "再アソシエーションの要求と応答で鍵の確認を済ませ、1階の AP とマルチリンクを張り直す（5GHz ch36・6GHz 160MHz・2.4GHz ch1）。4ウェイは省き、データが止まるのは数十ミリ秒以下。", path: ["phone", "mainrt", "phone"], on: ["ph-reassoc", "ph-mlo", "mr-ap", "mr-ess", "mr-bssid", "mr-5g", "mr-6g", "mr-24g", "mr-psc", "mr-tpc", "ph-pmf"] },
    { t: "移ってから最初の音声のフレームを、1階の AP へ直接送る。メインルーターのブリッジはスマホの MAC を1階の AP 側に覚え直す。アドレスもポートも同じなので、NAPT の変換表もそのまま使われる。", path: ["phone", "mainrt", "isprt", "ix", "sfu"], pk: [
      { seg: ["phone", "mainrt"], "RA（受け取る無線機）": "00:00:5E:00:53:B1", "TA（送った無線機）": "00:00:5E:00:53:2A", dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:2A", sip: ["192.168.1.20", "2001:db8:1::20"], dip: ["192.0.2.50", "2001:db8:50::50"], ttl: "64", sport: "52000", dport: "10000", "リンク": "5GHz ch36 か 6GHz（MLO）", note: "受け取る無線機が1階の AP（:B1）に替わった。IP アドレスとポートは移る前と同じ。" },
      { seg: ["mainrt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["192.0.2.50", "2001:db8:50::50"], ttl: "63", sport: ["61002", "52000"], dport: "10000", note: "NAPT は前と同じ行を使うので、外から見た送信元は 203.0.113.5:61002 のまま。サーバーは同じ相手と見なす。" },
    ], on: ["mr-bridge", "mr-move", "mr-mactable", "mr-nattable", "ph-addr", "ph-rtpseq", "sfu-port"] },
    { ip: 4, t: "下りの映像と音声も1階の AP から直接届く。サテライトの表のスマホの記録はエージングで消える。ジッターバッファーが一瞬の遅れを吸収し、RTP の番号は途切れずに続いて通話はそのまま。", path: ["sfu", "ix", "isprt", "mainrt", "phone"], pk: [
      { seg: ["sfu", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:50", sip: "192.0.2.50", dip: "203.0.113.5", ttl: "64", sport: "10000", dport: "61002" },
      { seg: ["mainrt", "phone"], "RA（受け取る無線機）": "00:00:5E:00:53:2A", "TA（送った無線機）": "00:00:5E:00:53:B1", dmac: "00:00:5E:00:53:2A", smac: "00:00:5E:00:53:01", sip: "192.0.2.50", dip: "192.168.1.20", ttl: "55", sport: "10000", dport: "52000", "リンク": "5GHz ch36 か 6GHz（MLO）", note: "ブリッジの表が書き換わったので、バックホールを通らずに1階の AP から3アドレスで直接送る。" },
    ], on: ["mr-move", "sat-aging", "ph-jbuf", "ph-rtpseq", "sfu-rtcp", "ph-handover"] },
    { ip: 6, t: "IPv6 でも、家全体が同じ /64 なのでアドレス 2001:db8:1::20 は変わらない。RA や DAD をやり直さず、下りは1階の AP から直接届いて通話はそのまま続く。", path: ["sfu", "ix", "isprt", "mainrt", "phone"], on: ["ph-gua", "ph-prefix", "mr-move", "sat-aging", "ph-jbuf", "ph-rtpseq", "sfu-rtcp"] },
  ],
  faults: [
    {
      id: "weak-backhaul", l: "バックホールの電波が弱い（サテライトが遠すぎる）",
      after: 15,
      at: "sat",
      steps: [
        { t: "サテライトを2階の奥の部屋に置いたため、メインルーターとの間に壁とコンクリートの床がある。6GHz は壁で弱りやすく、バックホールの RSSI は -80dBm ほど。SNR が足りず、4096-QAM どころか粗い変調しか使えない。", path: ["sat", "mainrt"], on: ["sat-bh", "sat-6g", "ph-snr", "ph-qam"] },
        { t: "壊れたフレームは ACK が返らず、再送を繰り返す。届くまでの時間がばらつき、ジッターが大きくなる。上りも下りも同じバックホールを通るので、2階の端末がまとめて遅くなる。", path: ["phone", "sat", "mainrt"], on: ["sat-retry", "sat-csma", "ph-jitter"] },
        { t: "ジッターバッファーに間に合わないパケットは捨てられ、RTP の番号が抜ける。画面の映像はカクカクしてブロック状に崩れ、声が途切れる。スマホの Wi-Fi の表示はサテライトの近くなので強いままで、気づきにくい。", path: ["phone"], on: ["ph-jbuf", "ph-rtpseq", "ph-codec", "sfu-rtcp"] },
      ],
      check: "メッシュの管理画面でサテライトとメインルーターの間の電波の強さ・リンク速度を見る。スマホから ping -c 100 192.168.1.1 を打ち、家の中だけで揺れ（mdev）や損失が大きければバックホールが原因。サテライトを中間の場所へ移すか、有線のバックホールにする。",
    },
    {
      id: "sticky-client", l: "スマホが移動の勧めを断り、弱いサテライトにしがみつく",
      after: 18,
      at: "phone",
      steps: [
        { t: "サテライトが 802.11v の BTM 要求で1階の AP を勧めるが、スマホは「拒否」の状態コードで BTM 応答を返す。BTM は勧めにすぎず、AP は移らせることができない。", path: ["sat", "phone", "sat"], on: ["ph-11v", "ph-btm", "ph-sticky", "mr-steer"] },
        { t: "スマホは RSSI -82dBm のままサテライトにつながり続ける。変調は粗くなり、再送が増え、同じチャネルのほかの端末の電波の時間まで食う。", path: ["phone", "sat"], on: ["ph-rssi", "ph-sticky", "ph-qam", "sat-retry"] },
        { t: "1階の居間に着いても、目の前のメインルーターではなく2階のサテライトにつながったまま。映像はぼやけ、声が途切れる。Wi-Fi を一度切って入れ直すと、すぐ直る。", path: ["phone"], on: ["ph-jitter", "ph-jbuf", "ph-roam"] },
      ],
      check: "管理画面やスマホの Wi-Fi の詳細で、つながっている BSSID（:B2 か :B1 か）と RSSI を見る。BTM の Disassociation Imminent（もうすぐ切る）を使う設定や、弱い端末を切る最低 RSSI の設定を入れ、スマホの OS も新しくする。",
    },
    {
      id: "no-ft", l: "1階の AP だけ 802.11r が切れていて、移るたびに認証をやり直す",
      after: 19,
      at: "mainrt",
      steps: [
        { t: "メインルーターのファームウェア更新で高速ローミング（802.11r）の設定が切れ、1階の AP のビーコンにモビリティドメインの情報がない。PMK-R1 も受け取っていない。スマホは FT が使えないと判断し、1階の AP と SAE を最初からやり直す。", path: ["phone", "mainrt", "phone"], on: ["ph-11r", "ph-mdid", "mr-r1kh", "ph-sae"] },
        { t: "SAE のあと4ウェイハンドシェイクもやり直す。SAE の楕円曲線の計算と往復が重なり、数百ミリ秒ほど上りも下りもデータが流れないことがある。", path: ["mainrt", "phone", "mainrt"], on: ["ph-4way", "ph-pmk", "ph-pmf", "ph-reassoc"] },
        { t: "ジッターバッファーでは隠しきれず、声が一瞬途切れ、映像が止まる。部屋を移るたびに同じことが起き、通話アプリが「接続が不安定です」と出すことがある。", path: ["phone"], on: ["ph-jbuf", "ph-call", "ph-rtpseq"] },
      ],
      check: "管理画面で、全部の機器の高速ローミング（802.11r）の設定とファームウェアがそろっているかを確かめる。パケットキャプチャで、移るときの認証フレームのアルゴリズムが 2（FT）か 3（SAE）かを見る。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    wlan4: {
      title: "802.11 データフレーム（4アドレス、バックホール）", src: [IEEE11STD],
      fields: [
        ["フレーム制御", 16, "種類（データ）・To DS＝1・From DS＝1・Protected などの印。To DS と From DS が両方 1 のとき4アドレスになる。"],
        ["Duration／ID", 16, "このやり取りが終わるまで電波を使う時間（µs）。ほかの機器はこの間送るのを控える。"],
        ["アドレス1（RA）", 48, "受け取る無線機。サテライト → メインルーターならバックホールの AP 00:00:5E:00:53:C1。"],
        ["アドレス2（TA）", 48, "送った無線機。サテライトのバックホールの子機 00:00:5E:00:53:C2。"],
        ["アドレス3（DA）", 48, "本当の宛先。ゲートウェイ 00:00:5E:00:53:01。"],
        ["シーケンス制御", 16, "フラグメント番号（4ビット）とシーケンス番号（12ビット）。再送の重複を見分ける。"],
        ["アドレス4（SA）", 48, "本当の送信元。スマホ 00:00:5E:00:53:2A。3アドレスのフレーム（端末と AP の間）にはこの欄がない。"],
        ["QoS制御", 16, "優先度（TID）など。音声は WMM の AC_VO にあたる値。"],
        ["CCMP／GCMPヘッダー", 64, "パケット番号（PN）と鍵の番号。PN でリプレイを見つける。"],
        ["フレーム本体", 0, "暗号化された中身（LLC/SNAP と IP パケット）。"],
        ["MIC", 0, "改ざんを見つける値。CCMP-128 は 8 バイト、GCMP は 16 バイト。"],
        ["FCS", 32, "電波で壊れていないかを調べる CRC。壊れていれば ACK を返さず、送り手が再送する。"],
      ],
    },
    btm: {
      title: "BSS Transition Management 要求（802.11v の WNM アクションフレームの本体）", src: [IEEE11STD],
      fields: [
        ["カテゴリ", 8, "10＝WNM。"],
        ["WNM アクション", 8, "7＝BSS Transition Management 要求（8＝応答）。"],
        ["ダイアログトークン", 8, "要求と応答を結び付ける番号。"],
        ["要求モード", 8, "候補の一覧あり・Disassociation Imminent（もうすぐ切る）・BSS 終了の予告などの印。"],
        ["Disassociation Timer", 16, "Disassociation Imminent のとき、切るまでのビーコンの回数。"],
        ["有効期間", 8, "この候補の一覧が有効なビーコンの回数。"],
        ["BSS終了の期間", 0, "BSS 終了の予告のときだけ付く（12 バイト）。"],
        ["セッション情報 URL", 0, "必要なときだけ付く。"],
        ["移る先の候補の一覧", 0, "ネイバーレポートの要素の並び。1階の AP の BSSID 00:00:5E:00:53:B1・チャネル・優先度など。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度と混雑の通知。音声は EF（46）。無線の区間では WMM の優先に写し替える。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。サテライト（ブリッジ）では減らない。"],
        ["プロトコル", 8, "中身の種類。UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL や NAPT で書き換えるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.20（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "192.0.2.50。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度。IPv4 の DSCP／ECN にあたる。音声は EF。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減り、ブリッジでは減らない。"],
        ["送信元IPアドレス", 128, "2001:db8:1::20（ローミングしても変わらない）。"], ["宛先IPアドレス", 128, "2001:db8:50::50。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "52000（IPv4 では NAPT のあと 61002）。"], ["宛先ポート", 16, "10000（通話サーバーの例）。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    rtp: {
      title: "RTP ヘッダー", src: [RFC(3550, "RTP")],
      fields: [
        ["バージョン（V）", 2, "2。"],
        ["パディング（P）", 1, "末尾に詰め物があるときに 1。"],
        ["拡張（X）", 1, "固定ヘッダーの後ろにヘッダー拡張が続くときに 1。"],
        ["CSRC数（CC）", 4, "後ろに並ぶ CSRC の数。ふつう 0。"],
        ["マーカー（M）", 1, "区切りの印。映像では1こまの最後のパケットで 1。"],
        ["ペイロードタイプ（PT）", 7, "中身のコーデック。動的な番号（96〜127）を通話の初めに決める。"],
        ["シーケンス番号", 16, "パケットごとに1ずつ増える。ローミングの前後で途切れなければ、失ったパケットはない。"],
        ["タイムスタンプ", 32, "中身を取り込んだ時刻。受け手はこれで再生の間隔をそろえる（ジッターバッファー）。"],
        ["SSRC", 32, "流れ1本ごとの識別子。映像と音声で別の値。ローミングしても変わらない。"],
        ["CSRCリスト", 0, "ミキサーが混ぜたときの元の送り手（32ビット×CC 個）。ふつう空。"],
      ],
    },
  },
};
