/*
  シナリオ49：スマートホーム（Matter と Thread）で、外出先のスマホから那覇の家の照明をつける

  書き方（build.mjs が common/netmap/matter.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx と EUI-64 00-00-5E-EF-10-xx-xx-xx、
  RFC 6598 の 100.64.0.0/10（CGN の内側）、RFC 4193 の fd00::/8（ULA）、RFC 2606 の example.jp に準じた名前）を使う。
  Thread の区間は IPv6 だけ。Matter も IPv6 だけで動くので、家の中の手順は IPv4 の版でも IPv6 で書く。
  IPv4 と IPv6 で違うのは、ハブとスマホがクラウド（東京）とやり取りする区間だけ。
  ハブ（スマートスピーカー）がクラウドとつなぐ方法は Matter の規格の外で、各社が独自に作る（ここでは仮の例）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CSA = { label: "Connectivity Standards Alliance「Matter」", href: "https://csa-iot.org/all-solutions/matter/" };
const CSASEC = { label: "Connectivity Standards Alliance「Matter Security and Privacy Fundamentals」（2022年3月）", href: "https://csa-iot.org/wp-content/uploads/2022/03/Matter_Security_and_Privacy_WP_March-2022.pdf" };
const TGBR = { label: "Thread Group「Thread Border Router White Paper」（2022年7月）", href: "https://www.threadgroup.org/Portals/0/documents/support/ThreadBorderRouterWhitePaper_07192022_4001_1.pdf" };
const TGOV = { label: "Thread Group「What is Thread」", href: "https://www.threadgroup.org/What-is-Thread/Overview" };
const IEEE154 = { label: "IEEE「IEEE 802.15.4-2020」", href: "https://standards.ieee.org/ieee/802.15.4/7029/" };
const CHIP = { label: "CSA の Matter のオープンソース実装（project-chip/connectedhomeip）", href: "https://github.com/project-chip/connectedhomeip" };
const CHIPQR = { label: "project-chip/connectedhomeip「SetupPayload.h」（セットアップコードの欄）", href: "https://github.com/project-chip/connectedhomeip/blob/master/src/setup_payload/SetupPayload.h" };
const CHIPHDR = { label: "project-chip/connectedhomeip「MessageHeader.h」（Matter のメッセージの形）", href: "https://github.com/project-chip/connectedhomeip/blob/master/src/transport/raw/MessageHeader.h" };
const CHIPDNS = { label: "project-chip/connectedhomeip「ServiceNaming.h」（_matter._tcp・_matterc._udp）", href: "https://github.com/project-chip/connectedhomeip/blob/master/src/lib/dnssd/ServiceNaming.h" };
const IANAPORT = { label: "IANA「Service Name and Transport Protocol Port Number Registry」（matter 5540・mle 19788）", href: "https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=matter" };
const MLE = { label: "IETF「draft-ietf-6lo-mesh-link-establishment」（MLE）", href: "https://datatracker.ietf.org/doc/draft-ietf-6lo-mesh-link-establishment/" };
const WIFI = { label: "IEEE 802.11 作業部会（無線 LAN）", href: "https://www.ieee802.org/11/" };

export default {
  id: "matter",
  order: 49,
  title: "スマートホーム（Matter と Thread）で、外出先のスマホから那覇の家の照明をつける",
  lead: "那覇の家の照明を Matter で登録し（QR コード・BLE・PASE）、Thread のメッシュとボーダールーターを通して家の中のスマホから直接つけ、外出先からは東京のクラウドとハブを経由してつけるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "thread", label: "家の Thread メッシュ", place: "okinawa", line: 0 },
    { id: "home", label: "家の Wi-Fi LAN", place: "okinawa", line: 0 },
    { id: "out", label: "外出先（携帯の基地局）", place: "okinawa", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "cloud", label: "スマートホームのクラウド", place: "tokyo", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（家と外出先は那覇、IX とクラウドは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "家の照明と外出先のスマホ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とスマートホームのクラウド", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 沖縄と東京をまたぐつながりの道（家の光回線も、スマホの携帯回線も、海底ケーブルと基幹回線を通る）
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 無線の区間（位置は仮の例）。家の中の Thread の電波と、外出先のスマホから基地局への携帯の電波
    lines: [
      { l: "Thread の電波（IEEE 802.15.4、2.4GHz 帯）", kind: "radio", pts: [[127.66, 26.20], [127.67, 26.21], [127.68, 26.21]] },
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
    CSA, CSASEC, TGOV, TGBR, IEEE154, CHIP, IANAPORT,
    RFC(4944, "IEEE 802.15.4 の上の IPv6（6LoWPAN）"), RFC(6282, "6LoWPAN のヘッダー圧縮"), RFC(6762, "マルチキャスト DNS"), RFC(6763, "DNS-SD"),
    RFC(9665, "SRP（DNS-SD の登録）"), RFC(4191, "RA の経路情報"), RFC(4193, "ユニークローカルアドレス"), RFC(8200, "IPv6"),
    RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(768, "UDP"), RFC(9293, "TCP"), RFC(791, "IPv4"),
    RFC(8446, "TLS 1.3"), RFC(3022, "NAPT"), RFC(6598, "CGN の共有アドレス"), RFC(5280, "X.509 証明書"),
  ],
  devices: [
    /* ---------------- 家の Thread メッシュ ---------------- */
    {
      id: "light", l: "照明", full: "照明（Matter の Thread 端末）", zone: "thread", col: 0, row: 1, icon: "bulb", t: false,
      d: "Matter に対応し、Thread の電波でつながる照明。Matter のノードとしてオン・オフの命令を受け、IPv6 のアドレスを持つ。",
      s: [CSA, TGBR],
      r: "このシナリオの行き先。スマホやハブから届く Matter の On の命令で明かりがつく。Wi-Fi は持たず、Thread だけでつながる。",
      c: [
        {
          id: "light-thread", l: "Thread", t: false, ly: "L3",
          d: "IEEE 802.15.4 の電波の上で IPv6 を使う、低消費電力のメッシュ型ネットワークの規格。Thread Group が定める。",
          s: [TGOV, TGBR],
          r: "照明は Thread のメッシュに入り、近くのルーターを何台か経由してボーダールーターとつながる。IP なので、ボーダールーターは中身を訳さずに転送するだけ。",
          rel: ["plug-router", "br-btr"],
          c: [
            {
              id: "light-ed", l: "エンドデバイス", t: false, ly: "L3",
              d: "Thread で、自分では中継せず、1台の親（ルーター）を通してだけ通信する端末。眠らない MED と、眠って電池を長持ちさせる SED がある。",
              s: [TGBR],
              r: "照明はスマートプラグを親にした子としてつながる。メッセージはいつも親が受け渡す。",
              rel: ["plug-child"],
              c: [
                {
                  id: "light-reed", l: "REED", full: "REED（ルーターになれるエンドデバイス）", t: false, ly: "L3",
                  d: "Router-eligible End Device。ふだんはエンドデバイスだが、メッシュにルーターが足りないとルーターに昇格できる端末。",
                  s: [TGBR],
                  r: "照明は電源につながっているので REED。近くにルーターが少なければ、リーダーの判断でルーターになって中継も受け持つ。",
                  rel: ["br-leader"],
                },
                {
                  id: "light-sed", l: "SED", full: "SED（スリーピーエンドデバイス）", t: false, ly: "L3",
                  d: "Sleepy End Device。電池を長持ちさせるため無線を止めて眠り、ときどき起きて親にたまったメッセージを取りに行く端末。",
                  s: [TGBR],
                  r: "電池で動くドアのセンサーなどはこちら。照明と違い、命令が届くまで起きる間隔の分だけ遅れる。",
                  c: [{ id: "light-poll", l: "データポーリング", t: false, ly: "L3", d: "眠るエンドデバイスが起きたときに、親に「自分宛てのメッセージはありますか」と尋ねて受け取ること。親は子が眠っている間、メッセージを預かる。", s: [TGBR], r: "ドアのセンサーは数秒〜数分ごとに起きて親に尋ねる。間隔を延ばすほど電池は持つが、命令の届きが遅くなる。" }],
                },
                {
                  id: "light-med", l: "MED", full: "MED（眠らないエンドデバイス）", t: false, ly: "L3",
                  d: "Minimal End Device。中継はしないが、いつも無線を受けられる状態で待つエンドデバイス。",
                  s: [TGBR],
                  r: "ルーターに昇格しないよう作られた機器はこの形。命令はすぐ届くが、電池では長く持たない。",
                },
              ],
            },
            {
              id: "light-154", l: "IEEE 802.15.4", t: false, ly: "L2", v: "2.4GHz 帯・250kbit/s",
              d: "低速・低消費電力の無線 PAN の物理層と MAC 層の規格。1フレームは最大127バイト。ZigBee と Thread が使う。",
              s: [IEEE154, RFC(4944, "6LoWPAN")],
              r: "照明と近くのルーターの間の電波。Wi-Fi よりずっと遅いが、オン・オフの命令ぐらいなら十分で、電力が小さい。",
              rel: ["br-zigbee"],
              c: [
                { id: "light-pan", l: "PAN", ly: "L2", r: "Thread のネットワークは IEEE 802.15.4 の PAN の1つ。家の中の数m〜数十mの範囲を電波でつなぐ。" },
                { id: "light-ch", l: "チャネルと PAN ID", t: false, ly: "L2", v: "チャネル 15・PAN ID 0x1234", d: "IEEE 802.15.4 の 2.4GHz 帯はチャネル 11〜26 の16個。PAN ID は同じ場所の別のネットワークと区別する16ビットの番号。", s: [IEEE154], r: "照明はリーダーが決めたチャネルと PAN ID に合わせる。値はコミッショニングで受け取る動作データセットに入っている。", rel: ["br-dataset"] },
                { id: "light-short", l: "短いアドレス（RLOC16）", t: false, ly: "L2", v: "0x0801", d: "Thread で各ノードに付く16ビットのアドレス。上位が親ルーターの番号、下位が子の番号で、メッシュの中の居場所を表す。", s: [TGBR, IEEE154], r: "フレームの宛先と送信元には、長い EUI-64 ではなくこの16ビットを入れてフレームを短くする。親が 0x0800 なので照明は 0x0801。", c: [{ id: "light-frame", l: "802.15.4 フレーム", t: false, ly: "L2", d: "IEEE 802.15.4 の MAC 層のフレーム。フレーム制御・シーケンス番号・PAN ID・宛先と送信元のアドレス・データ・FCS からなる。", s: [IEEE154], r: "下の図で、短いアドレスがどこに入るかを確かめる。", c: [{ id: "hdr-w154", hdr: "w154" }] }] },
                { id: "light-eui", l: "拡張アドレス（EUI-64）", t: false, ly: "L2", v: "00:00:5E:EF:10:00:00:21", d: "IEEE 802.15.4 の機器が持つ64ビットの番号。IEEE が割り当てる EUI-64 の形で、機器ごとに異なる。", s: [IEEE154], r: "照明が工場で持つ64ビットの番号（拡張アドレス）。メッシュに入る前の最初のやり取りに使う。" },
                { id: "light-csma", l: "CSMA/CA", ly: "L2", r: "送る前に電波が空いているかを聞き、空いていなければ少し待ってから送る。Wi-Fi と同じ考え方。" },
                { id: "light-macsec", l: "AES-CCM（MAC 層）", t: false, ly: "L2", d: "AES を CCM モードで使い、暗号化と改ざんの検出を一度に行う方式。Thread は全員共通のネットワーク鍵から作った鍵で、MAC 層のフレームを守る。", s: [IEEE154, TGOV], r: "ネットワーク鍵を知らない機器は、メッシュのフレームを読めず、偽のフレームも入れられない。", rel: ["br-netkey"] },
              ],
            },
            {
              id: "light-lowpan", l: "6LoWPAN", t: false, ly: "L3",
              d: "IPv6 のパケットを IEEE 802.15.4 の小さいフレームで運ぶための適応層。ヘッダーの圧縮・分割・メッシュの中継の印を定める。",
              s: [RFC(4944, "6LoWPAN"), RFC(6282, "6LoWPAN のヘッダー圧縮")],
              r: "127バイトのフレームに40バイトの IPv6 ヘッダーをそのまま入れると中身がほとんど残らないので、縮めたり分けたりして運ぶ。",
              c: [
                { id: "light-iphc", l: "IPHC（ヘッダー圧縮）", t: false, ly: "L3", d: "前後の層から分かる IPv6 ヘッダーの欄を省く 6LoWPAN の圧縮方式。たとえばアドレスの下位を MAC アドレスから作れれば送らない。", s: [RFC(6282, "6LoWPAN のヘッダー圧縮")], r: "バージョン・長さ・よく使うホップリミットなどを省き、40バイトの IPv6 ヘッダーを数バイトにする。", c: [{ id: "hdr-iphc", hdr: "iphc" }] },
                { id: "light-frag", l: "6LoWPAN の分割", t: false, ly: "L3", d: "IPv6 が求める最小 MTU 1280バイトを満たすため、1つの IPv6 パケットを複数の 802.15.4 フレームに分けて送る仕組み。最初の断片に FRAG1、続きに FRAGN のヘッダーを付ける。", s: [RFC(4944, "6LoWPAN")], r: "CASE の証明書を運ぶような大きいメッセージは何フレームにも分かれる。On の命令は小さいので1フレームで済む。" },
                { id: "light-mtu", l: "MTU", ly: "L3", v: "1280バイト（IPv6 の最小）", r: "Thread の中でも IPv6 としては 1280 バイトまで送れる。電波の1フレームは127バイトなので、下で分割している。" },
                { id: "light-meshhdr", l: "メッシュヘッダー", t: false, ly: "L3", d: "6LoWPAN で、何台か中継して届けるときに付ける印。最初に送ったノードと最後に受け取るノードの短いアドレス、残りホップ数を入れる。", s: [RFC(4944, "6LoWPAN")], r: "ボーダールーターから照明まで、途中のルーターはこの印を見て次へ渡す。IPv6 のホップリミットはメッシュの中では減らない。" },
              ],
            },
            {
              id: "light-ipv6", l: "IPv6", ly: "L3",
              r: "Thread は IPv6 だけを使う。IPv4 のアドレスは持たないので、IPv4 しかない機器とは直接話せない。",
              c: [
                { id: "light-ula", l: "ユニークローカルアドレス", ly: "L3", v: "fd12:3456:789a::/48", r: "メッシュの中のアドレスは fd で始まる ULA。インターネットには出ないが、家の中の通信には十分。" },
                { id: "light-icmpv6", l: "ICMPv6", ly: "L3", r: "IPv6 の近隣探索やエラーの知らせ。Thread の中でもアドレスの重なりの確認などに使う。" },
            { id: "light-mleid", l: "メッシュローカルアドレス", t: false, ly: "L3", v: "fd12:3456:789a:ff::21", d: "Thread のメッシュの中だけで使う IPv6 アドレス。リーダーが配るメッシュローカルプレフィックスから作り、親が変わっても変わらない。", s: [TGBR], r: "メッシュの中の機器どうしのやり取りに使う。" },
                { id: "light-omr", l: "OMR アドレス", t: false, ly: "L3", v: "fd12:3456:789a:1::21", d: "Off-Mesh Routable。ボーダールーターが配るプレフィックスから作る、メッシュの外（Wi-Fi の LAN など）からも届く IPv6 アドレス。", s: [TGBR], r: "家の Wi-Fi にいるスマホやハブは、このアドレス宛てに Matter の命令を送る。", rel: ["br-omr"] },
              ],
            },
            {
              id: "light-mle", l: "MLE", full: "MLE（Mesh Link Establishment）", t: false, ly: "L3", v: "UDP 19788",
              d: "Thread で、親を探してつなぐ・近くのルーターとリンクの品質を知らせ合う・メッシュの設定を配るための制御のメッセージ。UDP 19788番を使う。",
              s: [MLE, IANAPORT],
              r: "照明は MLE で近くのルーターに「親になって」と頼み、電波のいちばん良いスマートプラグを親に選ぶ。",
              rel: ["plug-child", "plug-lq"],
            },
            {
              id: "light-srp", l: "SRP クライアント", t: false, ly: "L7",
              d: "Service Registration Protocol。DNS-SD のサービスの情報を、マルチキャストではなくユニキャストの DNS Update でサーバーに登録する仕組み。",
              s: [RFC(9665, "SRP"), TGBR],
              r: "照明は「Matter のノードはここ」という情報をボーダールーターの SRP サーバーに登録する。電波の弱いメッシュにマルチキャストを流さずに済む。",
              rel: ["br-srp"],
            },
          ],
        },
        {
          id: "light-matter", l: "Matter", t: false, ly: "L7",
          d: "CSA（Connectivity Standards Alliance）が定めるスマートホームの機器のアプリケーション層の規格。IPv6 の上で動き、Thread・Wi-Fi・Ethernet のどれでつながっていても同じ命令で操作できる。",
          s: [CSA, TGBR],
          r: "照明が「どう命令を受けるか」を決める層。Thread は「どう運ぶか」だけを決め、Matter はその上に乗る。",
          rel: ["phone-app", "br-hub"],
          c: [
            {
              id: "light-node", l: "ノードとエンドポイント", t: false, ly: "L7", v: "エンドポイント 1",
              d: "Matter で、1台の機器（ノード）の中を機能ごとに分けた単位がエンドポイント。エンドポイントはクラスター（機能のまとまり）を持つ。",
              s: [CHIP],
              r: "照明のエンドポイント 1 に、オン・オフを受け持つクラスターがある。",
              c: [
                {
                  id: "light-onoff", l: "On/Off クラスター", t: false, ly: "L7", v: "クラスター ID 0x0006",
                  d: "Matter の、機器のオン・オフを表す機能のまとまり。属性 OnOff と、命令 On・Off・Toggle を持つ。",
                  s: [CHIP],
                  r: "どのメーカーの照明でも同じ番号と命令なので、別のメーカーのアプリからも操作できる。",
                  c: [
                    { id: "light-attr", l: "OnOff 属性", t: false, ly: "L7", v: "FALSE → TRUE", d: "On/Off クラスターの、今ついているかを表す属性（属性 ID 0x0000）。", s: [CHIP], r: "命令を受けて TRUE になると、購読しているコントローラーに知らせる。", rel: ["phone-sub"] },
                    { id: "light-cmd", l: "On コマンド", t: false, ly: "L7", v: "コマンド ID 0x01", d: "On/Off クラスターの、機器をつける命令。Off は 0x00、Toggle は 0x02。", s: [CHIP], r: "スマホやハブが Invoke でこの命令を送る。", rel: ["phone-invoke"] },
                  ],
                },
              ],
            },
            { id: "light-port", l: "Matter のポート", t: false, ly: "L4", v: "UDP 5540", d: "IANA が Matter に割り当てたポート番号。動作中の通信は UDP（または TCP）の 5540 番を使う。", s: [IANAPORT, CHIP], r: "照明は UDP 5540 番で命令を待つ。", c: [{ id: "light-mrp", l: "MRP", full: "MRP（メッセージの確実な配送）", t: false, ly: "L4", d: "Message Reliability Protocol。UDP の上で、受け取った印（ACK）を返し、届かなければ送り直す Matter の仕組み。", s: [CHIPHDR], r: "UDP は届いたかを確かめないので、Matter 自身が ACK と再送で確かめる。電波の弱い Thread でも命令が抜けにくい。" }] },
            {
              id: "light-dac", l: "DAC", full: "DAC（機器認証の証明書）", t: false, ly: "L7",
              d: "Device Attestation Certificate。メーカーが工場で機器ごとに入れる X.509 の証明書。PAI・PAA とたどれて、Matter の認証を受けた本物の機器であることを示す。",
              s: [CSASEC],
              r: "コミッショニングのとき、照明は DAC と、それに対応する秘密鍵での署名を見せて本物だと示す。",
              rel: ["phone-attest"],
            },
            {
              id: "light-noc", l: "NOC", full: "NOC（ノードの動作用の証明書）", t: false, ly: "L7", v: "ファブリック A・ノード ID 0x21",
              d: "Node Operational Certificate。ファブリックのルート CA が、ノード ID とファブリック ID を入れて署名する証明書。動作中の CASE のやり取りで身元を示す。",
              s: [CHIP, CSASEC],
              r: "コミッショニングの最後にスマホから受け取る。ファブリックごとに1枚ずつ持つので、マルチアドミンでは複数持つ。",
              rel: ["phone-fabric", "phone-case"],
            },
            { id: "light-acl", l: "ACL", tc: ["ap"], ly: "L7", v: "ファブリック A の管理者：全部", r: "照明が「どのノードに、何を許すか」を持つ表。ファブリックごとに分かれ、ハブのファブリック B からは操作の権限だけを許す。" },
            { id: "light-tlv", l: "TLV", ly: "L7", v: "エンドポイント 1・クラスター 0x0006・命令 0x01", r: "Matter のメッセージの中身は、種類・長さ・値の組（TLV）で書く。命令の番号や属性の値をこの形で並べる。" },
            { id: "light-fw", l: "ファームウェア", ly: "L7", r: "照明の中のソフトウェア。Matter はネットワーク越しの安全な更新（OTA）を用意している。" },
          ],
        },
        { id: "light-ble", l: "BLE", ly: "L2", r: "初めて登録するときだけ使う。照明はまだネットワークを知らないので、BLE で自分の存在を知らせ（アドバタイズ）、スマホと直接つながる。", rel: ["phone-btp"] },
      ],
    },
    {
      id: "plug", l: "スマートプラグ", full: "スマートプラグ（Thread のルーター）", zone: "thread", col: 1, row: 1, icon: "plug-connected", t: false,
      d: "コンセントに挿して、つないだ機器の電源を入り切りする機器。電源がいつもあるので、Thread ではルーター（中継役）を受け持てる。",
      s: [TGBR],
      r: "照明の親。ボーダールーターと照明の間でフレームを中継する。Thread の機器が増えるほど中継役が増え、メッシュが広がる。",
      c: [
        {
          id: "plug-router", l: "Thread のルーター", t: false, ly: "L3", v: "RLOC16 0x0800",
          d: "Thread のメッシュでパケットを中継する役。ほかのルーターと経路を交換し、子のエンドデバイスの代わりにメッセージを受け取る。",
          s: [TGBR],
          r: "ボーダールーターから届いたメッシュヘッダー付きのフレームを、子の照明（0x0801）へ渡す。",
          c: [
            { id: "plug-mesh", l: "メッシュ型", ly: "L3", r: "ルーターどうしが網の目につながる形。どこか1台が止まっても、ほかのルーターを回る道ができる。", rel: ["plug-heal"] },
            { id: "plug-rtable", l: "ルーティングテーブル", ly: "L3", r: "ほかのルーターまでの次の中継先とコストを持つ。0x0400（ボーダールーター）へは直接届く。" },
            { id: "plug-child", l: "子の表", t: false, ly: "L3", v: "0x0801（照明）", d: "Thread のルーターが、自分を親にしたエンドデバイスを覚えておく表。子が眠っている間はメッセージを預かる。", s: [TGBR], r: "照明はここに子として登録されている。" },
            { id: "plug-lq", l: "リンクの品質", t: false, ly: "L3", d: "Thread のルーターが、近くのルーターから届く電波の強さなどで測る、リンクの良さ。MLE で知らせ合い、経路のコストに使う。", s: [MLE], r: "壁越しで電波が弱い道は避け、品質の良いルーターを回る経路を選ぶ。" },
            { id: "plug-adv", l: "MLE の広告", t: false, ly: "L3", d: "Thread のルーターが決まった間隔でマルチキャストで送る MLE のメッセージ。自分の番号と、ほかのルーターまでの経路のコストやリンクの品質を知らせる。", s: [MLE], r: "スマートプラグとボーダールーターはこれを送り合って、互いの経路表を作る。" },
            { id: "plug-heal", l: "自己修復", t: false, ly: "L3", d: "メッシュの中のルーターが止まると、ほかのルーターが経路を計算し直し、自動で別の道に切り替わる性質。", s: [TGBR], r: "Thread は単一障害点のない、広げられるメッシュをめざす。" },
            { id: "plug-limit", l: "ルーターの数", t: false, ly: "L3", v: "最大32台", d: "1つの Thread のメッシュで中継するルーターは最大32台。残りの機器はエンドデバイスとして、どれかのルーターの子になる。", s: [{ label: "Microchip「Thread Device Roles」", href: "https://onlinedocs.microchip.com/oxy/GUID-805FABA4-363D-4B30-8CFD-6599D3A8146C-en-US-1/GUID-DC755405-B1A2-4E97-BC67-94D943102F75.html" }], r: "リーダーがルーターの数を見て、足りなければ REED を昇格させ、多すぎれば降格させる。" },
          ],
        },
      ],
    },
    /* ---------------- 家の Wi-Fi LAN ---------------- */
    {
      id: "br", l: "ボーダールーター", full: "スマートスピーカー（Thread のボーダールーター兼 Matter のハブ）", zone: "home", col: 0, row: 1, icon: "device-speaker", t: "スマートスピーカー",
      r: "Wi-Fi と Thread の両方の電波を持ち、2つのネットワークの間で IPv6 を転送する。さらに Matter のハブとして、クラウドからの命令を照明へ伝える。",
      c: [
        {
          id: "br-btr", l: "ボーダールーター", full: "Thread のボーダールーター", t: false, ly: "L3",
          d: "Thread のメッシュと、Wi-Fi・Ethernet などほかの IP のネットワークとの間でパケットを転送する機器。Thread 1.3 で、IPv6 の双方向の接続とサービスの発見が標準になった。",
          s: [TGBR],
          r: "スマホは Thread の電波を持たないので、Wi-Fi で届いた命令をボーダールーターが Thread へ転送する。IP なので訳さずにルーティングするだけ。",
          c: [
            { id: "br-omr", l: "OMR プレフィックス", t: false, ly: "L3", v: "fd12:3456:789a:1::/64", d: "ボーダールーターが Thread のメッシュに配る、メッシュの外からも届くアドレスのプレフィックス。プロバイダから配られていなければ、自分で ULA を作って配る。", s: [TGBR], r: "照明はこのプレフィックスで OMR アドレスを作る。" },
            { id: "br-ra", l: "RA", ly: "L3", v: "経路：fd12:3456:789a:1::/64 → 2001:db8:1::20", r: "ボーダールーターは Wi-Fi 側に RA を出し、経路情報（RIO）で「OMR プレフィックス宛てはこちら」と知らせる。スマホはこれで照明への道を知る。", rel: ["phone-gua"] },
            { id: "br-nd", l: "近隣探索", ly: "L3", r: "スマホは RA で知った次の転送先（ボーダールーター）の MAC アドレスを、近隣要請と近隣広告で調べてから送る。" },
            { id: "br-srp", l: "SRP サーバー", t: false, ly: "L7", d: "SRP の登録を受け付けるサーバー。Thread のボーダールーターが持ち、メッシュの機器のサービスの情報を覚える。", s: [RFC(9665, "SRP"), TGBR], r: "照明の「_matter._tcp」のサービスと OMR アドレスを預かる。" },
            { id: "br-proxy", l: "広告プロキシ", t: false, ly: "L7", d: "ボーダールーターが、SRP で預かったメッシュの機器のサービスを、Wi-Fi 側の mDNS の問い合わせに代わりに答える働き。", s: [TGBR, RFC(6762, "マルチキャスト DNS")], r: "スマホの mDNS の問い合わせはメッシュに流さず、ボーダールーターが照明の代わりに答える。眠る機器の電池も守れる。", rel: ["phone-mdns"] },
            { id: "br-multibr", l: "複数のボーダールーター", t: false, ly: "L3", d: "1つの Thread のメッシュに、ボーダールーターを何台も置けること。どれも同じ転送をするので、1台が止まってもほかが引き継ぐ。", s: [TGBR], r: "ハブ方式と違い、ボーダールーターは単一障害点にしなくて済む。この家では1台だけなので、止まるとメッシュの外とはつながらない。", rel: ["plug-heal"] },
            { id: "br-zigbee", l: "ZigBee", ly: "L2", r: "同じ IEEE 802.15.4 の電波でも、ZigBee は IP ではないので、ハブがアプリの意味ごと訳す必要があり、メーカーごとにハブが要った。Thread はボーダールーターが IP を転送するだけで、何台あってもよい。" },
          ],
        },
        {
          id: "br-leader", l: "リーダー", t: false, ly: "L3",
          d: "Thread のメッシュで、ルーターの番号を割り当て、ネットワーク全体の設定を配る1台のルーター。自動で選ばれ、止まればほかのルーターが代わる。",
          s: [TGBR, { label: "Microchip「Thread Device Roles」", href: "https://onlinedocs.microchip.com/oxy/GUID-805FABA4-363D-4B30-8CFD-6599D3A8146C-en-US-1/GUID-DC755405-B1A2-4E97-BC67-94D943102F75.html" }],
          r: "ボーダールーターが最初にメッシュを作ったので、そのままリーダーになった。リーダーは特別な機器ではなく、ルーターの役の1つ。",
          c: [
            { id: "br-routerid", l: "ルーター番号の割り当て", t: false, ly: "L3", v: "0x0400（自分）・0x0800（プラグ）", d: "Thread のリーダーが、ルーターになる機器に 0〜62 の番号を配ること。番号が短いアドレス（RLOC16）の上位になる。", s: [TGBR], r: "スマートプラグがルーターになるとき、リーダーから番号をもらった。" },
            {
              id: "br-dataset", l: "動作データセット", t: false, ly: "L3",
              d: "Thread のネットワークに入るための設定の一式。ネットワーク名・チャネル・PAN ID・拡張 PAN ID・メッシュローカルプレフィックス・ネットワーク鍵などを含む。",
              s: [TGBR],
              r: "コミッショニングのとき、スマホがこれを PASE の暗号の中で照明に渡す。Wi-Fi の SSID とパスワードにあたる。",
              c: [
                { id: "br-netkey", l: "ネットワーク鍵", t: false, ly: "L2", v: "128ビット", d: "Thread のメッシュの全員が共通に持つ鍵。MAC 層の暗号化と MLE の保護の鍵はここから作る。人が読める形ではない。", s: [TGBR], r: "この鍵を持つ機器だけがメッシュに入れる。" },
                { id: "br-netname", l: "ネットワーク名と拡張 PAN ID", t: false, ly: "L2", v: "home-thread・64ビットの番号", d: "Thread のネットワークを人と機器が見分けるための名前と、64ビットの識別番号。動作データセットに入る。", s: [TGBR], r: "近所の家の Thread と混ざらないよう、照明は拡張 PAN ID が同じネットワークにだけ入る。" },
                { id: "br-mlprefix", l: "メッシュローカルプレフィックス", t: false, ly: "L3", v: "fd12:3456:789a:ff::/64", d: "Thread のメッシュの中だけで使う IPv6 アドレスのプレフィックス。動作データセットに入り、全員がここからメッシュローカルアドレスを作る。", s: [TGBR, RFC(4193, "ユニークローカルアドレス")], r: "照明のメッシュローカルアドレス fd12:3456:789a:ff::21 はここから作る。", rel: ["light-mleid"] },
              ],
            },
          ],
        },
        {
          id: "br-addr", l: "IPアドレス（Wi-Fi 側）", t: "IP アドレス", ly: "L3", v4: "192.168.1.20", v6: "2001:db8:1::20",
          r: "Wi-Fi の LAN でのボーダールーターの住所。クラウドへの常時接続はここから出る。",
          c: [
            { id: "br-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "Wi-Fi につないだとき、ルーターの DHCP サーバーから 192.168.1.20 をもらう。" },
            { id: "br-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "ルーターの RA のプレフィックス 2001:db8:1::/64 から自分でアドレスを作る。" },
            { id: "br-dns", l: "DNS サーバー", ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1::1", r: "ハブはクラウドの名前（例 hub.example.jp）をここで IP アドレスに変えてから接続を張る。" },
            { id: "br-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "クラウドへ向かうパケットを渡す出口。家の Wi-Fi ルーター。" },
          ],
        },
        {
          id: "br-hub", l: "Matter のハブ", t: false, ly: "L7",
          d: "家の中に置いて、Matter の機器にコントローラーとして命令を出す機器。自動化の実行や、クラウドからの命令の受け渡しを受け持つ。",
          s: [TGBR, CSA],
          r: "スマートスピーカーのメーカーの仕組みとして、照明にファブリック B で登録されている。外出先からの命令はこのハブが照明に伝える。",
          rel: ["phone-multi"],
          c: [
            { id: "br-auto", l: "自動化（オートメーション）", t: false, ly: "L7", d: "時刻やセンサーの変化をきっかけに、決めておいた機器の操作をハブが自動で行う仕組み。", s: [CSA], r: "「日の入りに照明をつける」などはハブが家の中で実行するので、インターネットが切れていても動く。" },
            {
              id: "br-tunnel", l: "クラウドへの常時接続", t: false, ly: "L7",
              d: "家の機器から外のクラウドへ自分で張っておき、切らずに保つ接続。外から家の中へは NAPT やファイアウォールで入れないので、この接続の上で命令を受け取る。",
              s: [RFC(3022, "NAPT")],
              r: "ハブは起動すると東京のクラウドへ TLS の接続を張っておく。クラウドからの命令は、この接続の戻りの向きで届く。",
              rel: ["cloud-conn"],
              c: [
                { id: "br-ws", l: "WebSocket", ly: "L7", r: "1本の接続の上で、サーバーからもいつでも送れるようにする仕組みの例。各社が MQTT や独自の方式も使う（Matter の規格の外）。" },
                { id: "br-tls", l: "TLS", ly: "TLS", r: "クラウドとの通信を暗号化する。Matter の CASE とは別の、インターネット向けの暗号。", c: [{ id: "hdr-tcp", hdr: "tcp" }, { id: "hdr-ip4", hdr: "ip4" }] },
                { id: "br-cert", l: "クライアント証明書", ly: "TLS", r: "ハブがクラウドに「この家のハブ」だと示すための証明書。パスワードを置かずに済む。" },
                { id: "br-keep", l: "キープアライブ", t: false, ly: "L7", d: "何も流れない間も、接続が生きていることを確かめ、途中の NAPT の変換表から消されないように決まった間隔で送る小さなメッセージ。", s: [RFC(9293, "TCP")], r: "変換表の記録は使わないと時間で消えるので、ハブは定期的に送って接続を保つ。" },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "rt", l: "Wi-Fiルーター", full: "家の Wi-Fi ルーター（ブロードバンドルーター）", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家の LAN とプロバイダの回線をつなぐルーター。無線 LAN のアクセスポイント・DHCP サーバー・NAPT・外からの通信を止める機能などを1台でこなす。",
      s: [RFC(3022, "NAPT"), WIFI],
      r: "スマホとボーダールーターを同じ Wi-Fi でつなぎ、インターネットへの出口にもなる。Thread の電波は持たない。",
      c: [
        {
          id: "rt-ap", l: "アクセスポイント", ly: "L2",
          r: "スマホとボーダールーターは同じ SSID につながる。ここは L2 の中継なので、家の中の Matter のパケットは書き換えずに通す。",
          c: [
            { id: "rt-ssid", l: "SSID", ly: "L2", v: "home-example", r: "家の無線 LAN の名前。Matter の機器は同じ LAN にいないと mDNS で見つけ合えない。" },
            { id: "rt-wpa3", l: "WPA3", ly: "L2", r: "スマホとルーターの間の無線を暗号化する。Matter は Wi-Fi の暗号に頼らず、自分でも暗号化する。" },
            { id: "rt-mcast", l: "マルチキャストの転送", t: false, ly: "L2", d: "無線 LAN のアクセスポイントが、マルチキャストのフレームをつながっている端末へ届けること。省電力などの設定で止めたり絞ったりできる。", s: [WIFI, RFC(6762, "マルチキャスト DNS")], r: "mDNS は ff02::fb 宛てのマルチキャスト。ここで止めると、スマホは照明を見つけられない。", rel: ["phone-mcast"] },
          ],
        },
        { id: "rt-wifi", l: "Wi-Fi", t: false, ly: "L2", v: "2.4GHz／5GHz 帯", d: "IEEE 802.11 の無線 LAN の通称。数十〜数百 Mbit/s 以上と速いが、電力を多く使う。", s: [WIFI], r: "Matter は Wi-Fi の機器でも動くが、電池の機器には向かない。照明のように小さな命令だけなら、遅くても電力の小さい Thread で十分。", rel: ["light-154"] },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.1.2〜100", r: "ボーダールーターやスマホに IPv4 アドレス・デフォルトゲートウェイ・DNS サーバーを配る。" },
        { id: "rt-ra", l: "RA（家の LAN）", t: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", r: "家の Wi-Fi の LAN のプレフィックスを配り、自分がデフォルトゲートウェイだと知らせる。OMR プレフィックスの経路はボーダールーターの RA が足す。" },
        { id: "rt-global", l: "グローバルIPアドレス", ly: "L3", ip: 4, v: "203.0.113.5", r: "プロバイダからもらう家の唯一の IPv4 アドレス。ハブの常時接続はこのアドレスから出ていく。" },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.20:50200 ⇔ 203.0.113.5:61200", r: "ハブの常時接続の送信元を、家のグローバル IP アドレス 203.0.113.5 に書き換える。外から始まる通信は変換表がないので入れない。" },
        { id: "rt-spi", l: "ステートフルインスペクション", ly: "L4", ip: 6, r: "IPv6 では NAPT はないが、家の中から始めた通信の戻りだけを通し、外から始まる通信は止めるのがふつう。だからハブは自分から接続を張る。" },
      ],
    },
    {
      id: "phone", l: "スマホ", full: "スマートフォン（Matter のコントローラーのアプリ）", zone: "home", col: 2, row: 1, icon: "device-mobile", t: "スマートフォン",
      r: "照明を最初に登録するコミッショナー。家の中では Wi-Fi で照明に直接命令し、外出先では LTE でクラウドに頼む。",
      c: [
        {
          id: "phone-app", l: "Matter のコントローラー", t: false, ly: "L7",
          d: "Matter の機器に命令を出し、状態を読む側のノード。機器をファブリックに登録するコミッショナーの役も持てる。",
          s: [CSA, TGBR],
          r: "スマホのアプリがファブリック A の管理者。照明の登録も、家の中での操作もこのアプリから行う。",
          c: [
            { id: "phone-invoke", l: "Invoke（命令の呼び出し）", t: false, ly: "L7", v: "エンドポイント 1・0x0006・On", d: "Matter のやり取りの1つで、相手のクラスターの命令を呼び出すこと（InvokeRequest）。結果は InvokeResponse で返る。", s: [CHIP], r: "「照明をつける」ボタンで、照明の On/Off クラスターの On を呼び出す。", rel: ["light-cmd"] },
            { id: "phone-sub", l: "購読（Subscribe）", t: false, ly: "L7", d: "Matter のやり取りの1つで、相手の属性が変わったら知らせてもらう約束。変化は ReportData で届く。", s: [CHIP], r: "アプリは照明の OnOff 属性を購読しておき、壁のスイッチやハブでついたときも画面を更新する。", rel: ["light-attr"] },
            { id: "phone-local", l: "ローカル制御", t: false, ly: "L7", d: "インターネットやクラウドを通らず、家の LAN の中で機器どうしが直接やり取りして操作すること。", s: [TGBR, CSA], r: "家の中では Matter で照明に直接届くので、インターネットやクラウドが落ちていても使え、反応も速い。" },
          ],
        },
        {
          id: "phone-comm", l: "コミッショニング", t: false, ly: "L7",
          d: "Matter の機器を、ネットワークにつないでファブリックに登録する初期設定の手順。セットアップコードで PASE を結び、機器を確かめ、NOC とネットワークの設定を渡す。",
          s: [CSASEC, TGBR],
          r: "買ってきた照明を使えるようにする最初の1回。スマホのアプリが案内する。",
          c: [
            {
              id: "phone-qr", l: "QRコード", ly: "L7", v: "MT:…（オンボーディングペイロード）",
              r: "照明の箱や本体の QR コードを読む。Matter の印「MT:」で始まり、メーカー ID・製品 ID・見つけ方・識別番号・セットアップコードが入っている。",
              c: [
                { id: "phone-passcode", l: "セットアップコード", t: false, ly: "L7", v: "27ビットの数字", d: "Matter の機器ごとに決まった、コミッショニングの合言葉の数字。QR コードか、11桁などの手入力用のコードで渡す。", s: [CHIPQR], r: "PASE の鍵を作る材料。電波には流れない。", rel: ["phone-pase"] },
                { id: "phone-manual", l: "手入力用のコード", t: false, ly: "L7", v: "11桁の数字", d: "QR コードが読めないときに打ち込む、セットアップコードと識別番号の一部を数字にしたもの。", s: [CHIPQR], r: "QR コードが汚れていても、この数字で同じように登録できる。" },
                { id: "phone-disc", l: "識別番号（ディスクリミネーター）", t: false, ly: "L7", v: "12ビット（例 3840）", d: "コミッショニングを待つ Matter の機器が、BLE や mDNS の広告に入れる番号。近くにいくつも機器があっても、目当ての1台を選べる。", s: [CHIPQR, CHIPDNS], r: "QR コードの識別番号と同じ広告を出している BLE の機器を探す。" },
              ],
            },
            { id: "phone-pair", l: "ペアリング", ly: "L2", r: "イヤホンのような Bluetooth のペアリングとは違い、Matter は BLE の上で PASE を結んで自分で暗号化する。BLE は運び役だけ。" },
            { id: "phone-btp", l: "BTP", full: "BTP（BLE の上の Matter）", t: false, ly: "L2", d: "Bluetooth Transport Protocol。Matter のメッセージを BLE で運ぶための決まり。コミッショニングでだけ使う。", s: [CHIP, TGBR], r: "照明はまだ Thread のメッシュに入っていないので、最初の暗号の通信は BLE で直接行う。", rel: ["light-ble"] },
            {
              id: "phone-pase", l: "PASE", full: "PASE（パスコードで結ぶセッション）", t: false, ly: "L7",
              d: "Passcode-Authenticated Session Establishment。セットアップコードを知っている同士だけが同じ鍵を作れる、コミッショニング用の暗号のセッション。SPAKE2+ を使う。",
              s: [CSASEC, CHIP],
              r: "スマホと照明が、セットアップコードそのものは送らずに確かめ合い、暗号の通り道を作る。この中で証明書と Thread の設定を渡す。",
              c: [{ id: "phone-spake", l: "SPAKE2+", t: false, ly: "L7", d: "パスワード（ここではセットアップコード）から共通の鍵を作る PAKE の一方式。盗み聞きした値からはパスワードを総当たりで調べられないように作られている。", s: [CSASEC, CHIP], r: "盗聴されても、聞いた値からセットアップコードを当てられない。" }],
            },
            {
              id: "phone-attest", l: "機器の認証（アテステーション）", t: false, ly: "L7",
              d: "コミッショナーが機器の DAC をたどって、Matter の認証を受けた本物の機器かを確かめる手順。本物と示せない機器はファブリックに入れない。",
              s: [CSASEC],
              r: "偽物や改造された照明を家のネットワークに入れないための確認。",
              rel: ["light-dac"],
              c: [
                { id: "phone-paa", l: "PAA", full: "PAA（製品認証の根の認証局）", t: false, ly: "L7", d: "Product Attestation Authority。DAC の証明書の鎖の根になる認証局。DAC → PAI → PAA とたどる。", s: [CSASEC, CHIP], r: "スマホは信頼できる PAA の一覧を持ち、照明の DAC がそこまでたどれるかを見る。" },
                { id: "phone-pai", l: "PAI", full: "PAI（製品認証の中間の認証局）", t: false, ly: "L7", d: "Product Attestation Intermediate。PAA の下で、メーカーや製品ごとに DAC を発行する中間の認証局。", s: [CSASEC, CHIP], r: "照明は DAC と一緒に PAI の証明書も渡し、スマホが鎖をたどれるようにする。" },
                { id: "phone-dcl", l: "DCL", full: "DCL（分散型の適合性台帳）", t: false, ly: "L7", d: "Distributed Compliance Ledger。CSA が運営する、Matter の認証を受けた製品や PAA の情報を記録した台帳。", s: [CSASEC], r: "コミッショナーは、照明の製品が Matter の認証を受けているかをこの台帳で確かめられる。" },
                { id: "phone-x509", l: "X.509", ly: "L7", r: "DAC も NOC も X.509 の形の証明書。楕円曲線（secp256r1）の鍵と署名を使う。" },
              ],
            },
          ],
        },
        {
          id: "phone-fabric", l: "ファブリック", t: false, ly: "L7", v: "ファブリック A（スマホのアプリ）",
          d: "Matter で、同じルート CA から NOC をもらい、互いを信頼して話せるノードの集まり。ファブリック ID で区別する。",
          s: [TGBR, CHIP],
          r: "スマホのアプリがファブリック A のルート CA を持ち、照明に NOC を発行して仲間に入れる。",
          c: [
            { id: "phone-root", l: "ルート証明書", ly: "L7", v: "ファブリック A のルート CA", r: "ファブリックの信頼の出発点。NOC の署名はここまでたどれる。Web の認証局とは別に、ファブリックごとに作る。" },
            { id: "phone-fabid", l: "ファブリック ID", t: false, ly: "L7", v: "64ビット", d: "Matter のファブリックを区別する64ビットの番号。NOC にノード ID と一緒に書かれる。", s: [CHIP], r: "照明はファブリック A と B の2つの ID を持ち、どちらの管理者からの命令かを区別する。" },
            { id: "phone-nodeid", l: "ノード ID", t: false, ly: "L7", v: "照明 0x21・スマホ 0x01", d: "ファブリックの中で各ノードを区別する64ビットの番号。NOC に書かれる。", s: [CHIP], r: "IP アドレスが変わっても、ファブリックとノード ID で照明を指せる。" },
            {
              id: "phone-multi", l: "マルチアドミン", t: false, ly: "L7",
              d: "1台の Matter の機器を、別々の管理者（ファブリック）に同時に登録し、どちらからも操作できるようにする仕組み。",
              s: [CSA, TGBR],
              r: "照明をスマホのアプリ（ファブリック A）とスマートスピーカーのメーカーの仕組み（ファブリック B）の両方に入れる。メーカーの違うアプリでも同じ照明を使える。",
              c: [{ id: "phone-window", l: "コミッショニングの窓", t: false, ly: "L7", d: "すでに登録済みの Matter の機器を、決まった時間だけ別の管理者から登録を受け付けられる状態にすること。新しいセットアップコードを出す。", s: [CHIP], r: "スマホのアプリで窓を開き、出たコードをハブ側に入れて、ファブリック B に登録する。" }],
            },
          ],
        },
        {
          id: "phone-mdns", l: "mDNS", full: "mDNS（マルチキャスト DNS）", t: false, ly: "L7", v: "UDP 5353",
          d: "DNS サーバーなしで、同じ LAN の機器にマルチキャストで名前やサービスを尋ね、持ち主が自分で答える仕組み。",
          s: [RFC(6762, "マルチキャスト DNS")],
          r: "スマホは家の LAN に「Matter のノードはどこ？」とマルチキャストで聞く。ボーダールーターが照明の代わりに答える。",
          rel: ["br-proxy"],
          c: [
            { id: "phone-dnssd", l: "DNS-SD", t: false, ly: "L7", v: "_matter._tcp（動作中）・_matterc._udp（登録待ち）", d: "DNS のレコード（PTR・SRV・TXT）で、ネットワークの中のサービスを種類ごとに探す仕組み。", s: [RFC(6763, "DNS-SD"), CHIPDNS], r: "動作中の Matter のノードは _matter._tcp で探す。インスタンス名はファブリックとノード ID からできているので、目当ての照明が分かる。" },
            { id: "phone-mcast", l: "マルチキャスト", ly: "L3", v: "ff02::fb", r: "mDNS の問い合わせは IPv6 の全 mDNS 宛てのアドレスに送る。ルーターを越えないので、同じ LAN にいないと届かない。" },
          ],
        },
        {
          id: "phone-case", l: "CASE", full: "CASE（証明書で結ぶセッション）", t: false, ly: "L7",
          d: "Certificate-Authenticated Session Establishment。お互いの NOC で相手を確かめ、鍵を交換して、動作中の暗号のセッションを作る Matter の手順。",
          s: [CSASEC, CHIP],
          r: "コミッショニングのあと、スマホと照明は NOC を見せ合って CASE のセッションを作る。命令はすべてこの中で送る。",
          rel: ["light-noc"],
          c: [
            { id: "phone-sigma", l: "SIGMA", t: false, ly: "L7", d: "署名（SIGn）と MAc を組み合わせて、鍵の交換と相手の確認を同時に行う鍵交換の方式。CASE はこれを元にしている。", s: [CHIP, CSASEC], r: "お互いが NOC の鍵で署名し、相手が同じファブリックの本物のノードかを確かめながら鍵を決める。" },
            { id: "phone-ecc", l: "楕円曲線暗号", ly: "L7", v: "secp256r1", r: "NOC と DAC の鍵と署名は楕円曲線暗号。短い鍵で済むので、小さな照明の CPU でも計算できる。" },
            { id: "phone-resume", l: "セッションの再開", t: false, ly: "L7", d: "前に CASE で作ったセッションの情報を使い、短い手順で新しい鍵を作り直すこと。うまくいかなければ全部の手順に戻る。", s: [CSASEC], r: "毎回の命令のたびに証明書をやり取りせずに済み、電波の遅い Thread でも早く命令を送れる。" },
            { id: "phone-ecdh", l: "ECDH", ly: "L7", r: "CASE は楕円曲線の Diffie-Hellman で鍵を作る。鍵そのものは電波にも Wi-Fi にも流れない。" },
            { id: "phone-aes", l: "AES", ly: "L7", v: "AES-CCM・128ビット", r: "セッションの鍵で、Matter のメッセージを AES-CCM で暗号化し、改ざんを検出する印（MIC）を付ける。", c: [{ id: "phone-msg", l: "Matter のメッセージ", t: false, ly: "L7", d: "Matter の通信の単位。セッション ID やメッセージカウンターなどの見出しの後ろに、暗号化したプロトコルの見出しと中身、改ざん検出の印が続く。", s: [CHIPHDR], r: "下の図で、どこまでが暗号化されるかを確かめる。", c: [{ id: "hdr-matter", hdr: "matter" }] }] },
            { id: "phone-replay", l: "リプレイ攻撃", ly: "L7", r: "盗んだ「つける」を後で送り直されても、メッセージカウンターが古いので照明は捨てる。" },
          ],
        },
        {
          id: "phone-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "LTE：100.64.1.30（CGN の内側）", v6: "Wi-Fi：2001:db8:1::30／LTE：2001:db8:4::30",
          r: "家の中では Wi-Fi の IPv6 アドレスで照明に話す。外出先では携帯会社からもらったアドレスでクラウドに話す。",
          c: [
            { id: "phone-gua", l: "グローバルユニキャストアドレス", ly: "L3", v: "2001:db8:1::30", r: "家の Wi-Fi で、ルーターの RA から作る IPv6 アドレス。IPv4 の版でも、Matter は家の中ではこの IPv6 で話す。" },
            { id: "phone-udp", l: "UDP", ly: "L4", v: "50100 → 5540", r: "家の中の Matter の命令は UDP で送り、届いたかは MRP で確かめる。", c: [{ id: "hdr-ip6", hdr: "ip6" }, { id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        { id: "phone-lte", l: "LTE", ly: "L2", r: "外出先では Wi-Fi が切れ、携帯の電波で基地局につながる。Thread も家の Wi-Fi も届かない。" },
        { id: "phone-https", l: "HTTPS", ly: "L7", v: "POST https://api.example.jp/…", r: "外出先のアプリは、クラウドの Web API に「照明をつけて」と HTTPS で頼む。ここは Matter ではない。", rel: ["cloud-api"], c: [{ id: "phone-token", l: "アクセストークン", ly: "L7", r: "アプリはログインのときにもらったトークンを付けて頼む。パスワードは毎回送らない。", rel: ["cloud-oauth"] }] },
      ],
    },
    /* ---------------- 外出先 ---------------- */
    {
      id: "bs", l: "基地局", full: "携帯電話の基地局", zone: "out", col: 0, row: 1, icon: "building-broadcast-tower", t: "基地局",
      r: "外出先のスマホと電波でやり取りし、携帯会社の網を通ってインターネットへつなぐ。",
      c: [
        { id: "bs-lte", l: "LTE の無線区間", t: false, ly: "L2", d: "スマホと基地局の間の携帯電話の電波の区間。Ethernet の MAC アドレスはなく、携帯会社の網の中をトンネルで運ばれてインターネットへ出る。", s: [{ label: "3GPP「LTE」", href: "https://www.3gpp.org/technologies/lte" }], r: "外出先のスマホのパケットは、ここから携帯会社の網を通ってインターネットへ出る。", rel: ["phone-lte"] },
        { id: "bs-cgn", l: "CGN", ly: "L4", ip: 4, v: "100.64.1.30 → 203.0.113.200", r: "IPv4 では、携帯会社の網の中の大きな NAT がスマホの送信元を共有のグローバル IP アドレスに書き換える。", c: [{ id: "bs-shared", l: "シェアードアドレス", ly: "L3", ip: 4, v: "100.64.0.0/10", r: "スマホがもらう 100.64.1.30 はこの範囲。家の LAN の 192.168 とぶつからない。" }] },
      ],
    },
    /* ---------------- 東京 ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（IX でつなぐ）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "沖縄から来たプロバイダや携帯会社の網と、クラウドの網をつなぐ。どの道で届けるかを BGP で決める。",
      c: [
        { id: "core-ix", l: "IX", t: false, ly: "L3", v: "大手町", d: "Internet eXchange。たくさんのプロバイダやクラウドの網が集まり、互いに直接つなぎ合う場所。", s: [{ label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" }], r: "那覇の家の光回線のプロバイダも携帯会社も、ここでクラウドの網とつながる。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "64 → 52 など", r: "ルーターを通るたびに1減る（IPv6 ではホップリミット）。那覇から東京まで何台も通る。" },
      ],
    },
    {
      id: "cloud", l: "クラウド", full: "スマートホームのクラウド（東京のリージョン）", zone: "cloud", col: 0, row: 1, icon: "cloud", t: false,
      v4: "198.51.100.10", v6: "2001:db8:c::10",
      d: "スマートホームの機器のメーカーが運営する、インターネットのサーバー群。利用者のアカウント・家と機器の登録・外からの命令の中継を受け持つ。",
      s: [TGBR],
      r: "外出先のスマホと家のハブの間を取り持つ。Matter の規格の外にある、メーカーごとの仕組み。",
      c: [
        { id: "cloud-api", l: "Web API", ly: "L7", v: "api.example.jp", r: "スマホのアプリから「この家の照明をつけて」という頼みを HTTPS で受ける窓口。", rel: ["phone-https"] },
        { id: "cloud-oauth", l: "OAuth 2.0", ly: "L7", r: "アプリはログインのときにもらったアクセストークンを付けて頼む。クラウドはトークンで、この家の持ち主からの頼みかを確かめる。" },
        { id: "cloud-conn", l: "常時接続の受け口", t: false, ly: "L7", d: "家のハブが張ってきた接続を家ごとに覚えておき、命令をその接続へ流すクラウドの部品。", s: [RFC(3022, "NAPT")], r: "家の中へは外から入れないので、ハブの接続の戻りの向きで命令を送る。", rel: ["br-tunnel"] },
        { id: "cloud-region", l: "リージョン", ly: "L7", v: "東京", r: "クラウドのサーバーは東京のリージョンに置かれている。那覇から往復するので、家の中の操作よりも少し遅れる。" },
        { id: "cloud-tls", l: "TLS 1.3", ly: "TLS", r: "スマホの HTTPS も、ハブの常時接続も TLS 1.3 で守る。家の中の Matter の暗号（CASE）とは別もの。" },
        { id: "cloud-home", l: "家と機器の登録", t: false, ly: "L7", d: "クラウドが、利用者のアカウントごとに、どの家のどのハブにどの機器がつながっているかを覚えておく表。", s: [CSA], r: "「この人の家の照明」を、どのハブの常時接続へ流せばよいかをここで調べる。" },
        { id: "cloud-spof", l: "単一障害点", ly: "L7", r: "外からの操作はクラウドを必ず通るので、クラウドが止まると外からは使えない。家の中のローカル制御は影響を受けない。", rel: ["phone-local"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["light", "plug"], ["plug", "br"], ["br", "rt"], ["rt", "phone"], ["phone", "light"],
    ["rt", "core"], ["core", "cloud"], ["phone", "bs"], ["bs", "core"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "スマートスピーカーを家の Wi-Fi につなぐ。DHCP で 192.168.1.20・デフォルトゲートウェイ 192.168.1.1 をもらう。", path: ["br", "rt", "br"], on: ["br-addr", "br-dhcp", "br-gw", "rt-ap", "rt-ssid"] },
    { ip: 6, t: "スマートスピーカーを家の Wi-Fi につなぐ。ルーターの RA のプレフィックスから SLAAC で 2001:db8:1::20 を作る。", path: ["br", "rt", "br"], on: ["br-addr", "br-slaac", "br-gw", "rt-ap", "rt-ssid"] },
    { t: "スマートスピーカーが Thread のメッシュを作り、最初のルーターとしてリーダーになる。チャネル・PAN ID・ネットワーク鍵などの動作データセットを決める。", path: ["br"], on: ["br-leader", "br-dataset", "br-netkey", "light-ch"] },
    { t: "先に登録したスマートプラグが、リーダーからルーター番号 0x0800 をもらって Thread のルーターになる。ボーダールーターは OMR プレフィックスをメッシュに配り、Wi-Fi 側には RA の経路情報で知らせる。", path: ["plug", "br", "rt", "phone"], on: ["plug-router", "br-routerid", "br-btr", "br-omr", "br-ra"] },
    { t: "新しい照明を登録する。スマホのアプリで照明の QR コード（MT:…）を読み、セットアップコードと識別番号を知る。", path: ["phone"], on: ["phone-comm", "phone-qr", "phone-passcode", "phone-disc"] },
    { t: "照明は BLE で識別番号入りの広告を出している。スマホは同じ識別番号の照明を見つけ、BLE で直接つなぐ（BTP）。", path: ["light", "phone"], on: ["light-ble", "phone-btp", "phone-disc"] },
    { t: "PASE：セットアップコードから SPAKE2+ で共通の鍵を作り、BLE の上に暗号のセッションを結ぶ。コードそのものは電波に流れない。", path: ["phone", "light", "phone"], on: ["phone-pase", "phone-spake", "phone-passcode"] },
    { t: "機器の認証：照明が DAC と署名を返す。スマホは DAC → PAI → PAA と署名をたどり、DCL で認証済みの製品かを確かめる。", path: ["light", "phone"], on: ["phone-attest", "light-dac", "phone-paa", "phone-dcl", "phone-x509"] },
    { t: "スマホがファブリック A のルート CA で照明の NOC（ノード ID 0x21）を作って入れ、ACL で自分を管理者にする。続けて Thread の動作データセットを PASE の中で渡す。", path: ["phone", "light"], on: ["phone-fabric", "phone-root", "phone-nodeid", "light-noc", "light-acl", "br-dataset"] },
    { t: "照明が Thread に入る。MLE で近くのルーターに親を頼み、電波の良いスマートプラグの子（0x0801）になる。フレームはネットワーク鍵で暗号化される。", path: ["light", "plug", "light"], on: ["light-thread", "light-ed", "light-reed", "light-mle", "plug-child", "plug-lq", "light-short", "light-macsec"] },
    { t: "照明が IPv6 のアドレスを作る（メッシュローカルと OMR の fd12:3456:789a:1::21）。SRP でボーダールーターに _matter._tcp のサービスを登録する。", path: ["light", "plug", "br"], on: ["light-ipv6", "light-ula", "light-mleid", "light-omr", "light-srp", "br-srp", "light-lowpan"] },
    { t: "スマホが Wi-Fi の LAN に mDNS で _matter._tcp を問い合わせる（ff02::fb）。ボーダールーターが照明の代わりに OMR アドレスを答える。", path: ["phone", "rt", "br", "rt", "phone"], on: ["phone-mdns", "phone-dnssd", "phone-mcast", "br-proxy", "rt-mcast"] },
    { t: "CASE：スマホと照明が NOC を見せ合い、ECDH でセッションの鍵を作る。証明書を運ぶ大きいメッセージは 6LoWPAN で何フレームにも分けて送る。コミッショニングの完了。", path: ["phone", "rt", "br", "plug", "light"], on: ["phone-case", "light-noc", "phone-ecdh", "light-frag", "light-mtu"] },
    { t: "家の中でアプリの「つける」を押す。Invoke で On を送る（UDP 5540、AES-CCM で暗号化）。スマホは RA の経路に従ってボーダールーターへ送り、Thread の中は短いアドレスで中継される。", path: ["phone", "rt", "br", "plug", "light"], pk: [
      { seg: ["phone", "br"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:30", sip: "2001:db8:1::30", dip: "fd12:3456:789a:1::21", ttl: "64", sport: "50100", dport: "5540", "セッション ID": "0x1A2B", note: "Wi-Fi のアクセスポイントは L2 の中継なので書き換えない。宛先 MAC は RA で経路を知らせたボーダールーター。IPv4 の版でも家の中は IPv6 だけ。" },
      { seg: ["br", "plug"], dmac: "0x0800", smac: "0x0400", sip: "2001:db8:1::30", dip: "fd12:3456:789a:1::21", ttl: "63", sport: "50100", dport: "5540", "セッション ID": "0x1A2B", "メッシュヘッダー": "0x0400 → 0x0801", note: "ボーダールーターで Wi-Fi から Thread へ。ホップリミットが1減り、MAC は 802.15.4 の短いアドレスに変わる。IPv6 ヘッダーは IPHC で数バイトに縮む。" },
      { seg: ["plug", "light"], dmac: "0x0801", smac: "0x0800", sip: "2001:db8:1::30", dip: "fd12:3456:789a:1::21", ttl: "63", sport: "50100", dport: "5540", "セッション ID": "0x1A2B", "メッシュヘッダー": "0x0400 → 0x0801", note: "スマートプラグはメッシュヘッダーを見て子へ渡すだけ。MAC は付け替わるが、IPv6 のホップリミットは減らない。" },
    ], on: ["phone-local", "phone-invoke", "light-cmd", "light-port", "phone-udp", "phone-gua", "phone-aes", "br-btr", "light-iphc", "light-meshhdr", "plug-rtable"] },
    { t: "照明がつき、InvokeResponse と ACK（MRP）を返す。OnOff 属性が TRUE に変わり、購読しているスマホのアプリが表示を「オン」にする。", path: ["light", "plug", "br", "rt", "phone"], on: ["light-attr", "light-mrp", "phone-sub", "light-onoff"] },
    { t: "マルチアドミン：スマホのアプリでコミッショニングの窓を開く。スマートスピーカーのメーカーの仕組みがそのコードで照明を登録し、ファブリック B の NOC を入れる。照明は NOC を2枚持つ。", path: ["phone", "rt", "br", "plug", "light"], on: ["phone-multi", "phone-window", "br-hub", "light-noc", "light-acl"] },
    { ip: 4, t: "ハブが東京のクラウドへ TLS の常時接続を張る。ルーターの NAPT で送信元が 203.0.113.5:61200 になる。キープアライブで変換表を保つ。", path: ["br", "rt", "core", "cloud"], pk: [
      { seg: ["br", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: "192.168.1.20", dip: "198.51.100.10", ttl: "64", sport: "50200", dport: "443" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "61200", dport: "443", note: "NAPT で送信元の IP とポートが書き換わる。MAC も付け替わり、TTL が1減る。" },
      { seg: ["core", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "52", sport: "61200", dport: "443", note: "那覇から東京まで途中のルーターの数だけ TTL が減っている。" },
    ], on: ["br-tunnel", "br-tls", "br-cert", "br-keep", "rt-napt", "cloud-conn"] },
    { ip: 6, t: "ハブが東京のクラウドへ TLS の常時接続を張る。IPv6 では NAPT はないが、ルーターは外から始まる通信を止めるので、ハブから張っておく。", path: ["br", "rt", "core", "cloud"], pk: [
      { seg: ["br", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: "2001:db8:1::20", dip: "2001:db8:c::10", ttl: "64", sport: "50200", dport: "443" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::20", dip: "2001:db8:c::10", ttl: "63", sport: "50200", dport: "443", note: "IPv6 ではアドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "2001:db8:1::20", dip: "2001:db8:c::10", ttl: "52", sport: "50200", dport: "443", note: "途中のルーターの数だけホップリミットが減っている。" },
    ], on: ["br-tunnel", "br-tls", "br-cert", "br-keep", "rt-spi", "cloud-conn"] },
    { ip: 4, t: "外出先に出る。スマホは Wi-Fi が切れて LTE になり、アプリの「つける」はクラウドの Web API への HTTPS になる。携帯会社の CGN で送信元が書き換わる。", path: ["phone", "bs", "core", "cloud"], pk: [
      { seg: ["phone", "bs"], sip: "100.64.1.30", dip: "198.51.100.10", ttl: "64", sport: "50300", dport: "443", note: "携帯の電波の区間なので Ethernet の MAC はない。スマホのアドレスは CGN の内側の共有アドレス。" },
      { seg: ["bs", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:70", sip: "203.0.113.200", dip: "198.51.100.10", ttl: "62", sport: "40300", dport: "443", note: "携帯会社の CGN が送信元をグローバル IP アドレスとポートに書き換える。" },
      { seg: ["core", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "203.0.113.200", dip: "198.51.100.10", ttl: "52", sport: "40300", dport: "443" },
    ], on: ["phone-lte", "phone-https", "phone-addr", "bs-cgn", "cloud-api", "core-ttl"] },
    { ip: 6, t: "外出先に出る。スマホは Wi-Fi が切れて LTE になり、アプリの「つける」はクラウドの Web API への HTTPS になる。IPv6 では書き換えなしで届く。", path: ["phone", "bs", "core", "cloud"], pk: [
      { seg: ["phone", "bs"], sip: "2001:db8:4::30", dip: "2001:db8:c::10", ttl: "64", sport: "50300", dport: "443", note: "携帯の電波の区間なので Ethernet の MAC はない。" },
      { seg: ["bs", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:70", sip: "2001:db8:4::30", dip: "2001:db8:c::10", ttl: "62", sport: "50300", dport: "443", note: "IPv6 は書き換えなし。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "2001:db8:4::30", dip: "2001:db8:c::10", ttl: "52", sport: "50300", dport: "443" },
    ], on: ["phone-lte", "phone-https", "phone-addr", "cloud-api", "core-ttl"] },
    { t: "クラウドがアクセストークンで家の持ち主だと確かめ、その家のハブの常時接続を探して、命令を戻りの向きで流す。", path: ["cloud", "core", "rt", "br"], pk: [
      { seg: ["cloud", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:60", sip: ["198.51.100.10", "2001:db8:c::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61200", "50200"] },
      { seg: ["rt", "br"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:01", sip: ["198.51.100.10", "2001:db8:c::10"], dip: ["192.168.1.20", "2001:db8:1::20"], ttl: "52", sport: "443", dport: "50200", note: "IPv4 ではルーターが NAPT の変換表を見て宛先をハブに戻す。IPv6 ではステートフルインスペクションが戻りとして通す。" },
    ], on: ["cloud-oauth", "cloud-conn", "br-tunnel", "rt-napt", "rt-spi"] },
    { t: "ハブがファブリック B の CASE のセッションで、照明に Invoke の On を送る。Thread の区間はいつも IPv6 で、IPv4 の版でも同じ。", path: ["br", "plug", "light"], pk: [
      { seg: ["br", "plug"], dmac: "0x0800", smac: "0x0400", sip: "fd12:3456:789a:1::20", dip: "fd12:3456:789a:1::21", ttl: "64", sport: "5540", dport: "5540", "ファブリック": "B", "メッシュヘッダー": "0x0400 → 0x0801", note: "ここで初めて Matter のメッセージになる。クラウドの TLS はハブで終わり、ハブが自分の OMR アドレスから新しく送る。" },
      { seg: ["plug", "light"], dmac: "0x0801", smac: "0x0800", sip: "fd12:3456:789a:1::20", dip: "fd12:3456:789a:1::21", ttl: "64", sport: "5540", dport: "5540", "ファブリック": "B", "メッシュヘッダー": "0x0400 → 0x0801", note: "メッシュの中継では MAC の短いアドレスだけが付け替わる。" },
    ], on: ["br-hub", "phone-invoke", "light-cmd", "light-acl", "phone-case", "light-meshhdr", "light-short"] },
    { t: "照明がつく。InvokeResponse がハブへ返り、ハブが常時接続でクラウドへ知らせ、スマホのアプリの表示が「オン」に変わる。", path: ["light", "plug", "br", "rt", "core", "cloud", "core", "bs", "phone"], on: ["light-attr", "light-mrp", "br-tunnel", "cloud-conn", "cloud-api"] },
  ],
  faults: [
    {
      id: "cloud-down", l: "クラウドが止まる（外からは使えず、家の中では使える）",
      after: 18,
      at: "cloud",
      steps: [
        { t: "外出先のスマホが Web API に HTTPS で頼むが、東京のクラウドが障害で応答しない。アプリは数回送り直す。", path: ["phone", "bs", "core", "cloud"], on: ["phone-https", "cloud-api", "cloud-spof"] },
        { t: "ハブの常時接続も切れ、クラウドからの命令は家に届かない。アプリは「デバイスに接続できません」と出す。", path: ["br", "rt", "core", "cloud"], on: ["br-tunnel", "br-keep", "cloud-conn"] },
        { t: "帰宅して Wi-Fi に戻ると、スマホは Matter で照明に直接 On を送れる。クラウドを通らないローカル制御なので、すぐにつく。", path: ["phone", "rt", "br", "plug", "light"], on: ["phone-local", "phone-invoke", "phone-case", "light-cmd"] },
      ],
      check: "家の Wi-Fi から操作できて外からだけ失敗するならクラウド側か常時接続の問題。メーカーの障害情報のページを見て、ハブの接続状態をアプリで確かめる。",
    },
    {
      id: "br-down", l: "ボーダールーターの電源が抜ける",
      after: 13,
      at: "br",
      steps: [
        { t: "スマホが Invoke の On を送るが、OMR プレフィックス宛ての次の転送先（ボーダールーター）が近隣探索に答えない。Wi-Fi から Thread へ渡す機器がいない。", path: ["phone", "rt", "br"], on: ["phone-invoke", "br-btr", "br-ra", "br-omr"] },
        { t: "Thread のメッシュの中は自己修復で動き続け、スマートプラグが新しいリーダーになる。ただしメッシュの外とはつながらない。", path: ["plug", "light"], on: ["plug-heal", "br-leader", "plug-mesh"] },
        { t: "MRP の再送も届かず、アプリは照明を「応答なし」と出す。壁のスイッチで直接つけることはできる。", path: ["phone"], on: ["light-mrp", "phone-local"] },
      ],
      check: "ボーダールーターの電源と Wi-Fi の接続を確かめる。もう1台ボーダールーター（Thread 対応のスピーカーやルーター）を同じメッシュに置けば、1台止まっても続く。",
    },
    {
      id: "mdns-blocked", l: "Wi-Fi ルーターがマルチキャスト（mDNS）を通さない",
      after: 11,
      at: "rt",
      steps: [
        { t: "スマホが ff02::fb 宛てに mDNS で _matter._tcp を問い合わせる。ところが Wi-Fi ルーターの省電力の設定で、マルチキャストを無線の端末へ流さない。", path: ["phone", "rt"], on: ["phone-mdns", "phone-mcast", "rt-mcast"] },
        { t: "ボーダールーターは問い合わせを受け取れず、広告プロキシも答えない。スマホは照明の OMR アドレスを知らないまま待つ。", path: ["rt", "br"], on: ["br-proxy", "phone-dnssd"] },
        { t: "CASE のセッションを始められず、アプリは「デバイスが見つかりません」「登録を完了できませんでした」と出す。BLE と PASE までは進んでいた。", path: ["phone"], on: ["phone-comm", "phone-case"] },
      ],
      check: "スマホとボーダールーターが同じ SSID・同じ LAN（ゲスト用や AP の端末間の分離ではない）か、ルーターで IPv6 とマルチキャストが有効かを見る。PC で dns-sd -B _matter._tcp を実行して答えがあるかを確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    w154: {
      title: "IEEE 802.15.4 の MAC フレーム", src: [IEEE154, RFC(4944, "6LoWPAN")],
      fields: [
        ["フレーム制御", 16, "フレームの種類（データ・ACK など）、暗号化の有無、アドレスの長さ（16ビットか64ビットか）などの印。"],
        ["シーケンス番号", 8, "フレームの通し番号。ACK と組み合わせて、届いたかを確かめる。"],
        ["宛先 PAN ID", 16, "宛先のネットワークの番号。ここでは 0x1234。"],
        ["宛先アドレス", 0, "16ビットの短いアドレス（例 0x0801）か、64ビットの拡張アドレス。"],
        ["送信元アドレス", 0, "16ビットの短いアドレス（例 0x0800）か、64ビットの拡張アドレス。送信元 PAN ID は同じなら省く。"],
        ["補助セキュリティヘッダー", 0, "暗号化するときの鍵の番号やフレームカウンター。Thread ではネットワーク鍵から作った鍵を使う。"],
        ["データ", 0, "6LoWPAN の見出しと、圧縮した IPv6 パケット。フレーム全体で最大127バイト。"],
        ["FCS", 16, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    iphc: {
      title: "6LoWPAN の IPHC（IPv6 ヘッダーの圧縮）", src: [RFC(6282, "6LoWPAN のヘッダー圧縮")],
      fields: [
        ["識別子", 3, "011。この後ろが IPHC で圧縮した IPv6 ヘッダーだという印。"],
        ["TF", 2, "トラフィッククラスとフローラベルをどこまで省いたか。11 なら両方とも省いた。"],
        ["NH", 1, "次ヘッダーも圧縮したか（UDP なら NHC で圧縮できる）。"],
        ["HLIM", 2, "ホップリミット。01＝1、10＝64、11＝255 は送らずに済み、00 のときだけ値を後ろに書く。"],
        ["CID", 1, "コンテキスト（よく使うプレフィックスの表）の番号を後ろに書くか。"],
        ["SAC", 1, "送信元アドレスをコンテキストで圧縮したか。"],
        ["SAM", 2, "送信元アドレスを何ビット送るか。MAC アドレスから作れれば 0 ビット。"],
        ["M", 1, "宛先がマルチキャストか。"],
        ["DAC", 1, "宛先アドレスをコンテキストで圧縮したか。"],
        ["DAM", 2, "宛先アドレスを何ビット送るか。"],
        ["省けなかった欄", 0, "上の印で「そのまま書く」となった欄だけが続く。うまく圧縮できれば40バイトが数バイトになる。"],
      ],
    },
    matter: {
      title: "Matter のメッセージ", src: [CHIPHDR],
      fields: [
        ["メッセージフラグ", 8, "版と、送信元・宛先のノード ID が入っているかの印。"],
        ["セッション ID", 16, "どのセッション（PASE・CASE）の鍵で暗号化したか。ここでは 0x1A2B。0 は暗号化していないセッション。"],
        ["セキュリティフラグ", 8, "セッションの種類（ユニキャスト・グループ）やプライバシーの印。"],
        ["メッセージカウンター", 32, "送るたびに増える番号。古い番号のメッセージは捨て、リプレイ攻撃を防ぐ。"],
        ["送信元ノード ID", 0, "必要なときだけ入る64ビットの番号。"],
        ["宛先ノード ID", 0, "必要なときだけ入る（ノード ID 64ビットかグループ ID 16ビット）。"],
        ["交換フラグ", 8, "ここから暗号化。始めた側か、ACK か、ACK が要るか（MRP）の印。"],
        ["プロトコルの命令", 8, "メッセージの種類。たとえば InvokeRequest は 0x08。"],
        ["交換 ID", 16, "1組の要求と応答を結び付ける番号。"],
        ["プロトコル ID", 16, "どのプロトコルか。やり取りのモデル（命令・読み書き・購読）は 0x0001。"],
        ["確認したカウンター", 0, "ACK を返すときだけ入る32ビット。受け取ったメッセージカウンター。"],
        ["中身", 0, "エンドポイント 1・クラスター 0x0006・命令 0x01（On）などを TLV の形で書く。"],
        ["MIC", 128, "AES-CCM の改ざん検出の印。見出しも含めて書き換えられていないかを確かめる。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17、TCP は 6、ICMPv6 は 58。"], ["ホップリミット", 8, "ルーターごとに1減る。ボーダールーターで 64 → 63。"],
        ["送信元IPアドレス", 128, "2001:db8:1::30（家の中のスマホ）。"], ["宛先IPアドレス", 128, "fd12:3456:789a:1::21（照明の OMR アドレス）。Thread の中では IPHC で縮めて運ぶ。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "スマホが選んだ番号（例 50100）。ハブからは 5540。"], ["宛先ポート", 16, "Matter は 5540、mDNS は 5353、MLE は 19788。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。IPv6 では省けない。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50200（NAPT のあとは 61200）。"], ["宛先ポート", 16, "443（クラウドの TLS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "SYN・ACK・FIN などの印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "ふだんは 0。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。"],
        ["DSCP／ECN", 8, "優先度と混雑の通知。"], ["全長", 16, "パケット全体の長さ。"],
        ["識別子", 16, "フラグメントの断片を見分ける番号。"], ["フラグ", 3, "DF と MF の印。"],
        ["フラグメントオフセット", 13, "断片の位置。"], ["TTL", 8, "ルーターを通るたびに1減る。"],
        ["プロトコル", 8, "TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "192.168.1.20（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "198.51.100.10（クラウド）。"],
      ],
    },
  },
};
