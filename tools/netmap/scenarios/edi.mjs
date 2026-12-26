/*
  シナリオ56：那覇のスーパーの閉店後、売上から自動で発注データを作り、取引先の卸へ EDI で送る

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/edi.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  REST と OAuth の API は api.mjs、ファイルを置くだけの SFTP は sftp.mjs、メールの S/MIME は smime.mjs が主役なので、
  ここでは流通業界の EDI（流通 BMS のメッセージ、AS2 の署名・暗号化と MDN の受領通知、ebXML MS・JX 手順との違い、
  出荷の明細 ASN と SCM ラベルの検品、JCA 手順・ISDN からインターネット EDI への移行、VAN と Web-EDI）を主役にする。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.com・example.jp）と、
  私設の 192.168.0.0/16・172.16.0.0/12 を使う。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const BMS = { label: "流通システム開発センター（GS1 Japan）「流通BMS」（6業務・8種の標準メッセージ、版の履歴）", href: "https://www.gs1jp.org/standard/edi/ryutsu-bms.html" };
const BMS_COMM = { label: "流通BMS協議会「通信基盤関連の標準」（通信プロトコル利用ガイドライン、ebXML のひな型 CPA、流通業界共通認証局の証明書ポリシー）", href: "https://www.gs1jp.org/ryutsu-bms/standard/standard04.html" };
const BMS_GUIDE = { label: "流通システム開発センター「インターネットを利用した通信プロトコル利用ガイドライン 第2.0版」（平成20年度 経済産業省委託事業 流通システム標準化事業。AS2・ebXML MS・JX 手順）", href: "https://www.gs1jp.org/ryutsu-bms/standard/data/s05/01.zip" };
const BMS_LABEL = { label: "流通BMS協議会「物流ラベル運用ガイドライン 第1.3版」（2014年10月。SCM ラベルは GS1-128、AI 98、出荷メッセージの梱包No）", href: "https://www.gs1jp.org/ryutsu-bms/standard/standard03.html" };
const BMS_WEB = { label: "流通BMS協議会「流通BMSにおけるWeb-EDIガイドライン 第1.0版」（2012年3月）", href: "https://www.gs1jp.org/ryutsu-bms/standard/data/bms_guidline.pdf" };
const FRESH = { label: "生鮮取引電子化推進協議会「生鮮食品取引における流通BMS導入の手引き 資料編」（平成25年度 農林水産省補助事業、協力 流通システム開発センター。Web-EDI のファイル転送型とブラウザ型）", href: "https://www.ofsi.or.jp/file/kyougikai/hojojigyou/valuechain/tebiki_siryouhen.pdf" };
const LECT = { label: "食品産業センター 講演録「流通BMS Ver.1.3 の導入と利用の解説」（講師 流通システム開発センター。伝票レス、GTIN・GLN）", href: "https://www.ofsi.or.jp/file/kyougikai/ksemi/H21/rep1.pdf" };
const JCA = { label: "流通9団体 ニュースリリース「NTT東日本／西日本の INS ネット提供終了（予定）に伴う今後の JCA 手順の取扱いと流通 BMS の普及推進について」（2016年11月。JCA 手順は1980年制定、1982年に通商産業省が J 手順に指定）", href: "https://www.super.or.jp/wp/wp-content/uploads/2016/11/281115_JCABMS.pdf" };
const METI = { label: "経済産業省「物価高における流通業のあり方検討会 最終報告書（案）」（卸と小売の間の流通 BMS）", href: "https://www.meti.go.jp/shingikai/mono_info_service/distribution_industry/pdf/007_07_00.pdf" };
const NTT22 = { label: "NTT東日本・NTT西日本「固定電話の IP 網移行後のサービスについて」（2022年12月8日。INS ネット ディジタル通信モードの終了日と、2027年頃までの補完策）", href: "https://www.ntt-east.co.jp/release/detail/pdf/20221208_01.pdf" };
const NTT16 = { label: "NTT東日本「『INSネット ディジタル通信モード』提供終了予定について」（2016年9月12日）", href: "https://www.ntt-east.co.jp/info/detail/160912_01.html" };
const ZENGIN = { label: "全国銀行協会「全銀協標準通信プロトコル（TCP／IP手順・広域IP網）の制定について」（2017年）", href: "https://www.zenginkyo.or.jp/news/2017/n8115/" };
const EBMS = { label: "OASIS「Message Service Specification Version 2.0」（ebXML MS、2002年）", href: "https://www.oasis-open.org/committees/ebxml-msg/documents/ebMS_v2_0.pdf" };
const VAN = { label: "Wikipedia「Value-added network」", href: "https://en.wikipedia.org/wiki/Value-added_network" };
const CABLE = [
  { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
  { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
];

export default {
  id: "edi",
  order: 56,
  title: "那覇のスーパーの閉店後、売上から自動で発注データを作り、取引先の卸へ EDI で送る",
  lead: "閉店後、店の POS の売上が那覇の本部の基幹システムに集まり、在庫と発注点から発注データができる。本部の EDI サーバーが流通 BMS の発注メッセージを AS2（S/MIME の署名と暗号化）で東京の卸へ送り、MDN の受領通知を受け取る。翌日、卸から出荷の明細（ASN）が届き、店の検品で SCM ラベルを読んで照らし合わせるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "store", label: "那覇の店舗", place: "okinawa", line: 0 },
    { id: "hq", label: "本部（那覇）の LAN", place: "okinawa", line: 0 },
    { id: "hqdmz", label: "本部の DMZ", place: "okinawa", line: 1 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 1 },
    { id: "net", label: "インターネット（IX）と認証局", place: "tokyo", line: 0 },
    { id: "oedge", label: "卸の入口", place: "tokyo", line: 0 },
    { id: "odmz", label: "卸の DMZ", place: "tokyo", line: 1 },
    { id: "oinner", label: "卸の内部LAN", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（スーパーの店と本部は那覇、卸のサーバー室は東京） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "スーパーの店と本部", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京", sub: "IX と卸のサーバー室", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    via: [["isprt", "core"]],
    sources: [
      ...CABLE,
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    BMS, BMS_COMM, BMS_GUIDE, BMS_LABEL, BMS_WEB, FRESH, LECT, METI, JCA, NTT16, NTT22, ZENGIN, EBMS, VAN,
    RFC(4130, "AS2"), RFC(8098, "MDN"), RFC(8551, "S/MIME 4.0"), RFC(5652, "CMS"), RFC(5280, "X.509 証明書と CRL"),
    RFC(8446, "TLS 1.3"), RFC(9110, "HTTP の意味"), RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"), RFC(1035, "DNS の仕組み"), RFC(3022, "NAPT"),
  ],
  devices: [
    /* ---------------- 那覇の店舗 ---------------- */
    {
      id: "pos", l: "POSレジ", full: "店の POS レジ", zone: "store", col: 0, row: 1, icon: "cash-register", t: false,
      d: "商品のバーコードを読んで会計し、売れた商品と数をその場で記録するレジ。店のサーバーや本部へ売上を送る。",
      s: [LECT],
      r: "このシナリオの出発点。1日の売上を、閉店後にまとめて本部へ送る。",
      c: [
        { id: "pos-pos", l: "POSシステム", t: "POSシステム", ly: "L7", r: "どの商品がいつ何個売れたかを単品ごとに集める。発注の量はこの売上から決まる。", rel: ["kikan-rop"] },
        { id: "pos-jan", l: "JANコード", t: "JANコード", ly: "L7", v: "4912345678904（13桁の例）", r: "レジで読む商品のバーコード。売上も発注も、この商品コード（GTIN）で数える。", rel: ["edi-gtin"] },
        {
          id: "pos-sales", l: "売上データ", t: false, ly: "L7", v: "店 012・商品 4912345678904・18個",
          d: "店・日付・商品ごとに、売れた数と金額をまとめたデータ。在庫の計算と発注のもとになる。",
          s: [LECT],
          r: "22時の閉店後、その日の分をまとめて本部の基幹システムへ送る。",
        },
        { id: "pos-batch", l: "バッチ処理", t: "バッチ処理", ly: "L7", v: "22:15 に集信", r: "1件ずつ送らず、閉店後にまとめて送る。本部の発注の計算も夜のバッチで動く。" },
        { id: "pos-addr", l: "IPアドレス", ly: "L3", v: "192.168.20.11", r: "店の LAN のアドレス。本部とは IP-VPN の中なので、私設アドレスのまま届く。", rel: ["strt-vpn"] },
      ],
    },
    {
      id: "hht", l: "ハンディ", full: "検品用のハンディターミナル", zone: "store", col: 0, row: 0, icon: "barcode", t: false,
      d: "手に持って使うバーコードの読み取り端末。無線 LAN で店のネットワークにつながり、読んだ値をその場で照合する。",
      s: [BMS_LABEL],
      r: "届いた箱の SCM ラベルを読み、卸から先に届いた出荷の明細（ASN）と照らす。",
      c: [
        { id: "hht-ap", l: "無線LANアクセスポイント", t: "無線LANアクセスポイント", ly: "L2", r: "ハンディは店の無線 LAN で店のルーターにつながり、本部の基幹システムに照会する。" },
        { id: "hht-reader", l: "バーコードリーダ", t: "バーコードリーダ", ly: "L7", r: "箱に貼られた GS1-128 のバーコードを読む。", rel: ["wms-gs1"] },
        {
          id: "hht-scan", l: "スキャン検品", t: false, ly: "L7",
          d: "箱ごとのラベルを読み取り、先に受け取った出荷の明細と照合して、中身を1つずつ数えずに受け入れること。",
          s: [BMS_LABEL],
          r: "ラベルの梱包No が ASN にあれば、その箱の中身は ASN のとおりとして受け入れる。",
          rel: ["wms-asn", "kikan-match"],
        },
        {
          id: "hht-less", l: "検品レス", t: false, ly: "L7",
          d: "出荷の明細とラベルの照合、または取引の信頼で、受け入れの検品を省くこと。流通 BMS は伝票レス・検品レスの取引を想定している。",
          s: [JCA, METI],
          r: "照合で合えば箱を開けない。人手と時間を大きく減らせる。",
        },
        { id: "hht-diff", l: "差異の記録", t: false, ly: "L7", d: "出荷の明細と実際に届いた数が違うときに、その違いを記録しておくこと。受領の数に反映される。", s: [LECT], r: "足りない・多いが分かったら記録し、本部の受領のデータに入れる。", rel: ["kikan-recv"] },
      ],
    },
    {
      id: "strt", l: "店舗ルーター", full: "店のルーター", zone: "store", col: 1, row: 1, icon: "router", t: false,
      d: "店の LAN と、本部へつながる回線をつなぐルーター。",
      s: [RFC(791, "IPv4")],
      r: "店の POS とハンディの通信を、IP-VPN で本部へ送る。",
      c: [
        { id: "strt-vpn", l: "IP-VPN", t: "IP-VPN", ly: "L3", v: "店 192.168.20.0/24 ⇔ 本部 192.168.10.0/24", r: "店と本部は通信事業者の閉じた網でつなぐ。売上はインターネットを通らない。" },
        { id: "strt-gw", l: "デフォルトゲートウェイ", ly: "L3", v: "192.168.20.1", r: "POS とハンディから見た出口。" },
      ],
    },

    /* ---------------- 本部（那覇） ---------------- */
    {
      id: "kikan", l: "基幹システム", full: "本部の基幹システム（販売・在庫・発注）", zone: "hq", col: 0, row: 1, icon: "server", t: false,
      v: "192.168.10.20",
      d: "会社の中心の業務（販売・在庫・発注・支払など）を受け持つシステム。社内の形のデータで動く。",
      s: [LECT],
      r: "全店の売上を集めて在庫を計算し、発注のデータを作る。卸からの出荷の明細も受け取る。",
      c: [
        {
          id: "kikan-rop", l: "発注点", t: "発注点", ly: "L7", v: "例：12個（1日の平均 3個 × 調達 3日 ＋ 安全在庫 3個）",
          r: "在庫がこの数を下回った商品を、今夜の発注の対象にする。",
          c: [{ id: "kikan-safety", l: "安全在庫", t: "安全在庫", ly: "L7", v: "3個", r: "売れ方のぶれや、船便の遅れに備えた余分。島の店は調達の日数が長く、多めに持つ。" }],
        },
        { id: "kikan-fixed", l: "定量発注方式", t: "定量発注方式", ly: "L7", v: "発注量 24個（1ケース）", r: "発注点を割ったら、決めた量（ケース単位）を発注する。" },
        { id: "kikan-eos", l: "EOS", t: "EOS", ly: "L7", r: "仕入先へオンラインで発注する仕組み。ここでは人が端末で打たず、売上から自動で発注を作る。" },
        { id: "kikan-batch", l: "発注のバッチ", t: "バッチ処理", ly: "L7", v: "23:00 開始", r: "全店の売上がそろったあとに、在庫の計算と発注の作成をまとめて動かす。" },
        {
          id: "kikan-map", l: "データ変換", full: "データ変換（マッピング）", t: false, ly: "L7",
          d: "社内のシステムの形のデータと、取引先と決めた標準のメッセージの形とを、項目ごとに対応づけて変換すること。",
          s: [BMS_GUIDE],
          r: "社内の発注データを流通 BMS の発注メッセージ（XML）に変える。受け取るときは逆向き。",
          rel: ["edi-xml"],
        },
        { id: "kikan-scm", l: "SCM", t: "SCM", ly: "L7", r: "卸と売上・発注・出荷のデータを早く正確に回すことで、店の欠品と在庫を両方減らす。" },
        {
          id: "kikan-match", l: "ASN との照合", t: false, ly: "L7",
          d: "先に受け取った出荷の明細（ASN）を入荷の予定として持っておき、届いた箱のラベルと突き合わせること。",
          s: [BMS_LABEL],
          r: "ハンディが読んだ梱包No を ASN と照らし、合えばその箱の明細を入荷として計上する。",
          rel: ["hht-scan", "wms-asn"],
        },
        { id: "kikan-recv", l: "受領データ", t: false, ly: "L7", d: "小売が受け入れを確定した商品と数のデータ。流通 BMS では受領メッセージで取引先に送り、請求の元になる。", s: [BMS], r: "検品の結果から作り、受領メッセージとして卸へ返す。", rel: ["edi-recvmsg"] },
        { id: "kikan-reconcile", l: "請求と支払の照合", t: false, ly: "L7", d: "取引先からの請求の明細と、自社の受領の記録を突き合わせ、支払う額を決めること。", s: [LECT], r: "受領のデータが日ごとにそろっているので、月末の請求と自動で突き合わせられる。" },
      ],
    },
    {
      id: "hqfw", l: "本部FW", full: "本部のファイアウォール（ルーターを兼ねる）", zone: "hq", col: 1, row: 1, icon: "wall", t: "ファイアウォール",
      r: "本部の LAN・DMZ・インターネット・店からの IP-VPN を区切る。EDI サーバーは DMZ に置く。",
      c: [
        { id: "hqfw-dmz", l: "DMZ", t: "DMZ", ly: "L3", v4: "172.16.10.0/24", v6: "2001:db8:10::/64", r: "卸とやり取りする EDI サーバーだけを置く。基幹システムはインターネットから届かない LAN 側に置く。" },
        { id: "hqfw-snat", l: "スタティック NAT", t: false, ly: "L3", ip: 4, v: "203.0.113.25 ⇔ 172.16.10.25", d: "内側の1つのアドレスと外側の1つのアドレスを、1対1で固定して書き換える NAT。外から内側のサーバーへ届けられる。", s: [RFC(3022, "NAPT")], r: "EDI サーバーは外から（卸の AS2 の送信）も届く必要があるので、1対1 の固定の対応にする。" },
        { id: "hqfw-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:10::25", r: "IPv6 では NAT がなく、EDI サーバーのアドレスがそのまま外に出る。" },
        { id: "hqfw-allow", l: "許可リスト", t: "許可リスト", ly: "L4", v4: "198.51.100.40 → 203.0.113.25 TCP 443 許可", v6: "2001:db8:40::40 → 2001:db8:10::25 TCP 443 許可", r: "外からの通信は、卸の EDI サーバーからの AS2（HTTPS）だけを入れる。" },
        { id: "hqfw-state", l: "ステートフルインスペクション", t: "ステートフルインスペクション", ly: "L4", r: "EDI サーバーから出た接続の戻りは、状態表を見て自動で通す。" },
        { id: "hqfw-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターとして1台通るごとに1減らす（IPv6 ではホップリミット）。" },
        { id: "hqfw-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → ISP", v6: "::/0 → ISP", r: "東京の卸宛ても、まずプロバイダへ送る。" },
      ],
    },
    {
      id: "edi", l: "EDIサーバー", full: "本部の EDI サーバー（AS2）", zone: "hqdmz", col: 0, row: 1, icon: "server-cog", t: false,
      v4: "172.16.10.25", v6: "2001:db8:10::25",
      d: "取引先とのデータ交換を受け持つサーバー。標準のメッセージを決まった通信手順で送受信し、署名・暗号化・受領通知・再送・記録をする。",
      s: [BMS_GUIDE],
      r: "このシナリオの主役。発注メッセージを AS2 で卸へ送り、卸からの出荷の明細を受ける。",
      c: [
        { id: "edi-edi", l: "EDI", t: "EDI", ly: "L7", r: "発注・出荷・受領・請求を、紙や FAX ではなく決まった形の電子データで取引先とやり取りする。" },
        {
          id: "edi-bms", l: "流通BMS", full: "流通BMS（流通ビジネスメッセージ標準）", t: false, ly: "L7",
          d: "小売と卸・メーカーの間の取引の業務の流れ、メッセージ、通信手順とセキュリティを決めた、消費財の流通業界の EDI の標準。経済産業省の事業で検討され、2007年4月に公開。流通システム開発センター（GS1 Japan）の流通 BMS 協議会が維持している。",
          s: [BMS, JCA],
          r: "本部と卸の約束ごと。どの小売とも同じ形なので、卸は取引先ごとに作り分けずに済む。",
          c: [
            {
              id: "edi-msgs", l: "メッセージの種類", t: false, ly: "L7",
              d: "流通 BMS の基本形は、発注・出荷・受領・返品・請求・支払の6業務、8種の標準メッセージを持つ。前のメッセージの取引番号などを後ろへ引き継ぐ。",
              s: [BMS, LECT],
              r: "発注 → 出荷 → 受領 → 請求・支払が、同じ取引番号でつながる。",
              c: [
                { id: "edi-ordermsg", l: "発注メッセージ", t: false, ly: "L7", d: "小売が取引先へ、商品・数・納品日・納品先を伝えるメッセージ。", s: [BMS], r: "今夜送る本体。全店の分を1つのメッセージにまとめる。" },
                { id: "edi-shipmsg", l: "出荷メッセージ", t: false, ly: "L7", d: "取引先が、実際に出荷する商品と数を小売へ伝えるメッセージ。箱（梱包）ごとの明細を持つ形が ASN にあたる。", s: [BMS, BMS_LABEL], r: "卸が翌日に返す。箱ごとの梱包No が入る。", rel: ["wms-asn"] },
                { id: "edi-recvmsg", l: "受領メッセージ", t: false, ly: "L7", d: "小売が実際に受け入れた商品と数を取引先へ伝えるメッセージ。請求の元になる。", s: [BMS], r: "検品のあとに本部から卸へ送る。", rel: ["kikan-recv"] },
                { id: "edi-invmsg", l: "請求・支払メッセージ", t: false, ly: "L7", d: "取引先が請求の明細を送る請求メッセージと、小売が支払う明細を返す支払メッセージ。", s: [BMS, LECT], r: "月末の締めで使う。紙の請求書と支払の案内がいらない（伝票レス）。", rel: ["kikan-reconcile"] },
              ],
            },
            { id: "edi-xml", l: "XML", t: "XML", ly: "L7", r: "メッセージは XML で書く。項目の追加や漢字が扱え、固定長の JCA 手順の弱点を越える。", rel: ["edi-jca"] },
            { id: "edi-xsd", l: "XML Schema", t: "XML Schema", ly: "L7", r: "流通 BMS はメッセージごとの XML スキーマを配っている。送る前と受けたあとに、形と型が合っているかを検証する。" },
            { id: "edi-xmledi", l: "XML-EDI", t: "XML-EDI", ly: "L7", r: "流通 BMS はこの形の EDI。国際標準（UN/CEFACT・GS1）にならったメッセージを使う。" },
            { id: "edi-gtin", l: "GTIN", t: false, ly: "L7", v: "4912345678904", d: "GS1 が決めた、商品を世界で1つに見分ける番号。JAN コードはその13桁の形。", s: [LECT], r: "発注の明細の商品は GTIN で書く。", rel: ["pos-jan"] },
            { id: "edi-gln", l: "GLN", t: false, ly: "L7", v: "4912345000019（例）", d: "GS1 が決めた、企業や事業所を見分ける13桁の番号（Global Location Number）。", s: [LECT], r: "発注者（本部）・納品先（店）・取引先（卸）を GLN などのコードで示す。" },
            {
              id: "edi-rules", l: "EDIの4つの規約", t: "EDIの4つの規約", ly: "L7",
              r: "流通 BMS は、このうち通信の手順とメッセージの形を業界の標準として決めている。",
              c: [
                { id: "edi-comm", l: "情報伝達規約", t: "情報伝達規約", ly: "L7", r: "AS2・ebXML MS・JX 手順のどれを使うか、URL・証明書・再送の回数をどうするか。" },
                { id: "edi-repr", l: "情報表現規約", t: "情報表現規約", ly: "L7", r: "流通 BMS のメッセージと XML スキーマ、GTIN・GLN などのコード。" },
              ],
            },
          ],
        },
        {
          id: "edi-as2", l: "AS2", t: false, ly: "L7",
          d: "Applicability Statement 2。HTTP（HTTPS）で企業どうしのサーバーが EDI のデータを送る手順で、S/MIME の署名と暗号化と、MDN の受領通知を組み合わせる。RFC 4130。",
          s: [RFC(4130, "AS2"), BMS_GUIDE],
          r: "本部と卸のサーバーどうしが直接つながる（S-S 型）。データができたらすぐ送れる。",
          rel: ["oedi-dec"],
          c: [
            {
              id: "edi-https", l: "HTTPS", t: "HTTPS", ly: "TLS", v: "https://as2.example.com/as2",
              r: "AS2 は HTTP の POST で送る。TLS を重ねれば、ヘッダーも含めて盗み見されない。",
              c: [
                { id: "edi-post", l: "POST", t: "POST", tc: ["ccna"], ly: "L7", v: "POST /as2 HTTP/1.1", r: "1回の POST で1つのメッセージを送る。" },
                {
                  id: "edi-as2hdr", l: "AS2 のヘッダー", t: false, ly: "L7", v: "AS2-From: as2-naha ／ AS2-To: as2-tokyo",
                  d: "AS2 のメッセージに付ける HTTP のヘッダー。送り手と受け手の AS2 の名前（AS2-From・AS2-To）、メッセージの番号（Message-ID）、MDN の求め方などを書く。",
                  s: [RFC(4130, "AS2")],
                  r: "受け手は AS2-From を見て、どの取引先の証明書で検証・復号するかを決める。",
                  c: [{ id: "hdr-as2", hdr: "as2" }],
                },
                { id: "edi-msgid", l: "Message-ID", t: false, ly: "L7", v: "<20261224-2330-0001@as2-naha.example.jp>", d: "AS2 のメッセージごとに付ける、世界で1つの番号。MDN はこの番号で元のメッセージを指し、受け手は同じ番号の再送を見分ける。", s: [RFC(4130, "AS2")], r: "応答が読めずに送り直すときも同じ番号を使う。卸は二重に取り込まない。", rel: ["oedi-dup"] },
              ],
            },
            {
              id: "edi-smime", l: "S/MIME", t: "S/MIME", ly: "L7",
              r: "メールのための仕組みを HTTP の本文に使う。中身の XML に署名し、卸の公開鍵で暗号化する。TLS が途中の区間だけを守るのに対し、こちらはサーバーの中に置かれたあとも守る。",
              c: [
                { id: "edi-sign", l: "デジタル署名", t: "デジタル署名", ly: "L7", r: "本部の秘密鍵で署名する。卸は本部の証明書で、送り主が本部で、中身が変わっていないことを確かめる。" },
                { id: "edi-sha", l: "SHA-256", t: "SHA-256", ly: "L7", v: "signed-receipt-micalg=sha-256", r: "署名と MIC に使うハッシュ関数。古い取り決め（2008年のガイドライン）は SHA-1・MD5 だったので、取引先と合わせる。" },
                { id: "edi-hybrid", l: "ハイブリッド暗号", t: "ハイブリッド暗号", ly: "L7", r: "XML は使い捨ての共通鍵（AES）で暗号化し、その共通鍵を卸の公開鍵で暗号化して添える。" },
                { id: "edi-aes", l: "AES", t: "AES", ly: "L7", v: "AES-256", r: "本文の暗号化に使う共通鍵暗号。" },
                { id: "edi-mime", l: "MIME", t: "MIME", ly: "L7", v: "application/pkcs7-mime; smime-type=enveloped-data", r: "署名つきの XML を MIME の形に包み、さらに暗号化した部分として HTTP の本文に入れる。" },
              ],
            },
            {
              id: "edi-mdn", l: "MDN", full: "MDN（受領通知）", t: false, ly: "L7", v: "Disposition: automatic-action/MDN-sent-automatically; processed",
              d: "Message Disposition Notification。受け手が「受け取って処理した（またはエラー）」を返す通知。AS2 では受け手が署名し、受け取った中身のハッシュ値（MIC）を入れて返す。RFC 8098・RFC 4130。",
              s: [RFC(4130, "AS2"), RFC(8098, "MDN")],
              r: "署名つきの MDN が返れば、送った本部は「卸が確かにこの中身を受け取った」と後から示せる。",
              c: [
                { id: "edi-sync", l: "同期 MDN と非同期 MDN", t: false, ly: "L7", v: "同期（POST の応答で返る）", d: "同期 MDN は送った POST の HTTP の応答として返る。非同期 MDN は、受け手があとで別の接続を開いて、送り手が指定した URL へ POST で返す（Receipt-Delivery-Option）。", s: [RFC(4130, "AS2")], r: "今夜はデータが小さいので同期。処理に時間がかかる大きなデータは非同期にする。", rel: ["pfw-idle"] },
                { id: "edi-mic", l: "MIC", t: false, ly: "L7", v: "Received-Content-MIC: 4Jx…=, sha-256", d: "Message Integrity Check。送った中身（署名つきなら MIME のヘッダーと内容）のハッシュ値。送り手は自分で計算した値を覚えておき、MDN で返ってきた値と比べる。", s: [RFC(4130, "AS2")], r: "2つの値が同じなら、卸は本部が送ったとおりの中身を受け取った。" },
                { id: "edi-nonrep", l: "否認防止", t: "否認防止", ly: "L7", r: "本部の署名で「送っていない」を、卸の署名つき MDN で「受け取っていない」を、どちらも言えなくする。MDN は保管しておく。" },
              ],
            },
            { id: "edi-retry", l: "再送", t: "再送", ly: "L7", v: "例：3分おきに2回まで", r: "MDN が返らなければ、同じ Message-ID で送り直す。回数と間隔は取引先と決めておく。", rel: ["oedi-dup"] },
            { id: "edi-as13", l: "AS1 と AS3", t: false, ly: "L7", d: "同じ EDIINT の仲間の手順。AS1 はメール（SMTP）、AS3 は FTP でデータを運ぶ。AS2 は HTTP を使う。", s: [BMS_GUIDE], r: "流通 BMS が採るのは HTTP の AS2。" },
          ],
        },
        {
          id: "edi-cert", l: "デジタル証明書", t: "デジタル証明書", ly: "L7",
          r: "署名の検証と暗号化のために、本部と卸は運用の前に互いの証明書を交換して登録しておく。",
          c: [
            { id: "edi-keys", l: "秘密鍵と公開鍵", t: "秘密鍵と公開鍵", ly: "L7", r: "署名には本部の秘密鍵、暗号化には卸の公開鍵を使う。卸は自分の秘密鍵で復号し、本部の公開鍵で署名を確かめる。" },
            { id: "edi-ca", l: "認証局", t: "認証局", ly: "L7", r: "流通 BMS では、業界で決めた証明書ポリシーに沿う認証局（流通業界共通認証局）の証明書を使う。", rel: ["ca-cp"] },
            { id: "edi-x509", l: "X.509", t: "X.509", ly: "L7", v: "有効期限 2027-03-31", r: "証明書の形。有効期限が来る前に新しい証明書を作り、取引先へ渡して入れ替えの日を決める。", rel: ["ca-renew"] },
            { id: "edi-tlscert", l: "クライアント証明書", t: "クライアント証明書", ly: "TLS", r: "取引先によっては、TLS でも本部の証明書を出させて、接続してきた相手を確かめる。" },
          ],
        },
        {
          id: "edi-ebms", l: "ebXML MS", t: "ebXML", ly: "L7",
          r: "流通 BMS が認めるもう1つのサーバーどうしの手順。OASIS の ebXML Message Service 2.0 を使う。",
          c: [
            { id: "edi-soap", l: "SOAP", t: "SOAP", ly: "L7", r: "ebXML MS は SOAP 1.1 の封筒に、送り手・受け手・会話の番号などのヘッダーを足し、データは添付として運ぶ。" },
            { id: "edi-cpa", l: "CPA", t: false, ly: "L7", d: "Collaboration Protocol Agreement。2社の間の URL・証明書・再送の回数と間隔・重複の扱いなど、通信の取り決めを XML で書いたもの。", s: [EBMS, BMS_COMM], r: "流通 BMS 協議会がひな型を配っている。再送 2回・3分おき、重複の除去あり、などを書く。" },
            { id: "edi-rm", l: "配送保証", t: false, ly: "L7", d: "ebXML MS の機能。受け手は受け取りの確認（Acknowledgment）を返し、返らなければ送り手が再送する。受け手は同じメッセージの重複を取り除く。", s: [EBMS, BMS_GUIDE], r: "AS2 の MDN と再送にあたる働きを、手順の中に持っている。" },
          ],
        },
        {
          id: "edi-jx", l: "JX手順", t: false, ly: "L7",
          d: "日本で作られたインターネット EDI の手順。SOAP-RPC を HTTP で運び、クライアントがサーバーへつないで、送る（PutDocument）・自分宛てを1件取る（GetDocument）・取ったと知らせる（ConfirmDocument）の3つで動く。",
          s: [BMS_GUIDE],
          r: "小さな卸はサーバーを常に動かさず、PC のクライアントから本部のサーバーへ取りに来る（C-S 型）。",
          c: [
            { id: "edi-cs", l: "S-S 型と C-S 型", t: false, ly: "L7", d: "S-S 型は両方の会社がサーバーを動かし、データができたら送り手から送る（AS2・ebXML MS）。C-S 型は片方がクライアントで、自分からつないで送ったり取りに行ったりする（JX 手順）。", s: [BMS_GUIDE, FRESH], r: "取引が多い卸は S-S 型、少ない卸は安く始められる C-S 型を選ぶ。" },
            { id: "edi-poll", l: "取りに行く手順", t: false, ly: "L7", v: "GetDocument → ConfirmDocument", d: "JX 手順で、クライアントが自分宛てのデータを古い順に1件ずつ取り、取り終えたことをサーバーに知らせる流れ。知らせるまで同じデータは消えない。", s: [BMS_GUIDE], r: "クライアントが決まった時刻に取りに来るので、サーバー側から卸の中へつなぐ必要がない。" },
          ],
        },
        { id: "edi-a", l: "Aレコード", ly: "L7", ip: 4, v: "as2.example.com → 198.51.100.40", r: "卸の AS2 の受け口の IPv4 アドレスを引く。" },
        { id: "edi-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "as2.example.com → 2001:db8:40::40", r: "卸の AS2 の受け口の IPv6 アドレスを引く。" },
        { id: "edi-arp", l: "ARP", ly: "L2", ip: 4, v: "172.16.10.1 → 00:00:5E:00:53:01", r: "DMZ の出口（本部 FW）の MAC アドレスを調べる。" },
        { id: "edi-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では近隣要請と近隣広告で、本部 FW の MAC アドレスを調べる。" },
        { id: "edi-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "宛先 198.51.100.40 は DMZ の外なので、本部 FW へ渡す。" },
        { id: "edi-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "宛先 2001:db8:40::40 は /64 の外なので、本部 FW へ渡す。" },
        { id: "edi-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "172.16.10.1", v6: "fe80::1", r: "DMZ の出口は本部 FW。" },
        { id: "edi-3way", l: "3ウェイハンドシェイク", t: "3ウェイハンドシェイク", ly: "L4", r: "AS2 の POST の前に、卸の 443 番と TCP の接続を作る。" },
        { id: "edi-port", l: "ポート番号", ly: "L4", v: "50443 → 443", r: "宛先は HTTPS の 443 番。AS2 の受け口の番号は取引先と決めるので、443 番以外のこともある。" },
        { id: "edi-tls", l: "TLS", t: "TLS", ly: "TLS", v: "TLS 1.3", r: "途中の区間を暗号化し、サーバー証明書で卸の受け口が本物かを確かめる。2008年のガイドラインの SSL 3.0 は、今は使わない。", rel: ["oedi-servercert"] },
        { id: "edi-log", l: "送受信の記録", t: false, ly: "L7", d: "EDI サーバーが、送受信したメッセージの番号・時刻・相手・結果（MDN）を残したもの。届いた・届かないの確かめや、取引の証拠に使う。", s: [RFC(4130, "AS2"), BMS_GUIDE], r: "Message-ID と MDN の結果を1件ずつ残し、運用画面に「送信完了」「MDN 未受信」などを出す。", rel: ["edi-msgid"] },
        { id: "edi-ntp", l: "NTP", t: "NTP", ly: "L7", r: "時計が狂うと、証明書の有効期限の判定や、送受信の記録の照合がずれる。" },
        {
          id: "edi-encap", l: "ヘッダーの重なり", t: false, ly: "L2",
          d: "上の層のデータに、層ごとのヘッダーを外側へ順に付けていくこと。受け手は外側から順に外す。",
          s: [RFC(791, "IPv4")],
          r: "XML → S/MIME → HTTP → TLS → TCP → IP → Ethernet の順に包んで送る。",
          c: [
            { id: "edi-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れるデータの単位。宛先と送信元の MAC アドレス、中身の種類が先頭に付く。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "最初の区間の宛先 MAC は本部 FW。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "edi-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く欄。送信元・宛先の IP アドレスや TTL が入る。", s: [RFC(791, "IPv4")], r: "送信元 172.16.10.25、本部 FW のスタティック NAT のあとは 203.0.113.25。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "edi-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの欄。送信元・宛先の IP アドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:10::25、宛先 2001:db8:40::40 が端から端まで変わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "edi-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 443。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
          ],
        },
        {
          id: "edi-old", l: "以前の EDI", t: false, ly: "L2",
          d: "インターネット EDI の前に使われていた、電話回線や ISDN と業界ごとの通信手順による EDI。",
          s: [JCA, NTT22],
          r: "この本部も以前は、ISDN の回線で JCA 手順を使って卸と発注をやり取りしていた。",
          c: [
            { id: "edi-jca", l: "JCA手順", t: "JCA手順", ly: "L7", r: "1980年に日本チェーンストア協会が制定し、1982年に通商産業省が J 手順として流通業界の統一手順にした。伝送が遅く、漢字や画像を送れず、項目が固定長で足しにくい。", rel: ["edi-xml"] },
            { id: "edi-zengin", l: "全国銀行協会手順", t: "全国銀行協会手順", ly: "L7", r: "銀行と企業の間の全銀手順も同じく電話回線・ISDN の上で使われ、全銀協は広域 IP 網の上の TCP/IP 手順を新たに決めた。" },
            {
              id: "edi-isdn", l: "ISDN", t: "ISDN", ly: "L2", v: "INS ネット 64（B チャネル 64 kbps）",
              r: "JCA 手順は INS ネット（ISDN）のディジタル通信モードの上で動いていた。",
              c: [
                {
                  id: "edi-ins", l: "INS ネットの終了", full: "INS ネット ディジタル通信モードの終了（2024年問題）", t: false, ly: "L2", v: "沖縄（NTT 西日本の「その他府県」）は 2024年1月31日",
                  d: "NTT 東日本・西日本が、固定電話網の IP 網への移行に合わせて、INS ネットのディジタル通信モードを2024年1月に地域ごとに終えたこと。2027年頃までは補完策（IP 網の上のデータ通信）が残るが、処理に時間がかかることがある。EDI の「2024年問題」と呼ばれた。",
                  s: [NTT22, NTT16, JCA],
                  r: "JCA 手順の回線がなくなるので、本部と卸はインターネット EDI（流通 BMS）へ移った。",
                  c: [
                    { id: "edi-hokan", l: "補完策", t: false, ly: "L2", v: "2027年頃まで", d: "INS ネットのディジタル通信モードの終了後、移行が間に合わない利用者のために NTT 東日本・西日本が一定期間提供する、IP 網の上のデータ通信。元のサービスとは品質が違い、機器によっては処理に時間がかかる。", s: [NTT22], r: "期限つきのつなぎなので、これに頼り続けずにインターネット EDI へ移る。" },
                  ],
                },
                { id: "edi-ta", l: "TA", t: "TA", ly: "L2", r: "以前は JCA 手順の通信装置を、TA を通して INS ネットにつないでいた。" },
                { id: "edi-dsu", l: "DSU", t: "DSU", ly: "L2", r: "INS ネットの回線の終端。TA と組み合わせて使っていた。" },
              ],
            },
            { id: "edi-circuit", l: "回線交換", t: "回線交換", ly: "L2", r: "ISDN は相手に電話をかけて回線をつなぎ、送り終えたら切る。インターネット EDI は常時つながった IP 網の上で、いつでも送れる。" },
            {
              id: "edi-van", l: "VAN", full: "VAN（付加価値通信網）", t: false, ly: "L7",
              d: "Value Added Network。通信事業者や EDI の事業者が取引先との間に入り、データを預かって相手が取りに来るまで蓄える（蓄積交換）、通信の手順やデータの形を変換する、といった付加価値を付けた通信網。",
              s: [VAN, BMS_GUIDE],
              r: "取引先ごとに手順や時刻が違っても、間に入る VAN が吸収してくれた。今も VAN の事業者が流通 BMS の中継や JCA 手順との変換を受け持つことがある。",
            },
            { id: "edi-webedi", l: "Web-EDI", t: "Web-EDI", ly: "L7", r: "小売の Web 画面にブラウザで入って受注を見たり、ファイルを落としたりする形。始めやすいが小売ごとに画面と項目が違い、卸の手作業が残る。流通 BMS では標準の手順の補完の扱い。", rel: ["edi-jx"] },
          ],
        },
      ],
    },

    /* ---------------- ISP・インターネット ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "本部の回線を受け、インターネットへ中継する。那覇から本土へは海底ケーブルを通る。",
      c: [
        { id: "isp-fixed", l: "固定IPアドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.0/28", v6: "2001:db8:10::/48", d: "プロバイダが契約者に、いつも同じ IP アドレス（IPv6 ではプレフィックス）を割り当てること。接続し直しても変わらない。", s: [RFC(8200, "IPv6")], r: "卸の FW は本部のアドレスで通信を絞り、AS2 の URL も固定のアドレスに向けるので、変わらないアドレスが要る。", rel: ["pfw-allow"] },
        { id: "isp-cable", l: "海底ケーブル", t: false, ly: "L2", v: "沖縄〜九州（八重瀬町〜宮崎 など）", d: "海の底に敷いた光ファイバーの通信ケーブル。島と本土、国と国を結ぶ。", s: CABLE, r: "那覇から本土へは海底ケーブルを通り、九州から国内の基幹回線で東京へ向かう。" },
      ],
    },
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "本部のプロバイダと卸がつないでいる事業者は別々の AS。東京の IX などで経路を交換してつながる。",
      c: [
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "本部のプロバイダと、卸がつないでいる事業者は、東京の IX などで行き来する。" },
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", v: "AS 64500（本部のプロバイダ）→ AS 64501（卸の事業者）", d: "1つの方針で運用される IP ネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [{ label: "JPNIC「インターネット用語1分解説：AS（Autonomous System）とは」", href: "https://www.nic.ad.jp/ja/basics/terms/as.html" }, RFC(5398, "文書用の AS 番号")], r: "那覇と東京の間で、別々の事業者のネットワークをまたぐ。" },
        { id: "core-route", l: "BGP の経路", t: false, ly: "L3", v4: "198.51.100.0/24 → AS 64501", v6: "2001:db8:40::/48 → AS 64501", d: "BGP で受け取った「このアドレスの範囲はこの AS の向こう」という経路の情報。", s: [RFC(4271, "BGP-4")], r: "卸のアドレスへの経路を覚えていて、そちらへ送る。" },
        { id: "core-hop", l: "TTL", full: "TTL（途中のルーター）", ly: "L3", v: "62 → 55 など", r: "インターネットのルーターを通るたびに1ずつ減る。" },
      ],
    },
    {
      id: "ca", l: "認証局", full: "流通業界共通認証局（の考え方に沿う認証局）", zone: "net", col: 1, row: 0, icon: "certificate", t: "認証局",
      r: "本部と卸の AS2 の証明書を発行し、失効の情報を出す。",
      c: [
        { id: "ca-cp", l: "証明書ポリシー", t: false, ly: "L7", d: "認証局が証明書を発行するときに守る決まり（本人の確かめ方、鍵の長さ、有効期間など）を書いた文書。CP。", s: [BMS_COMM, RFC(5280, "X.509 証明書と CRL")], r: "流通 BMS 協議会が流通業界共通認証局の証明書ポリシーを決めている。", rel: ["edi-ca"] },
        { id: "ca-crl", l: "CRL", t: "CRL", ly: "L7", r: "卸は署名を確かめるとき、本部の証明書が失効していないかを確かめる。" },
        { id: "ca-ocsp", l: "OCSP", t: "OCSP", ly: "L7", r: "失効したかを、証明書1枚ごとにオンラインで問い合わせる方法。" },
        { id: "ca-renew", l: "証明書の更新", t: false, ly: "L7", d: "有効期限が来る前に新しい鍵の組と証明書を作り、使い始める日を決めて切り替えること。", s: [RFC(5280, "X.509 証明書と CRL"), BMS_GUIDE], r: "AS2 では相手の手元の証明書も入れ替える必要がある。片方だけ替えると、復号や署名の検証に失敗する。", rel: ["edi-x509"] },
      ],
    },

    /* ---------------- 卸（東京） ---------------- */
    {
      id: "pfw", l: "卸のFW", full: "卸のファイアウォール", zone: "oedge", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "卸の入口。インターネットからは、取引先の小売の 443 番だけを DMZ の EDI サーバーへ通す。",
      c: [
        { id: "pfw-allow", l: "許可リスト", t: "許可リスト", ly: "L4", v4: "203.0.113.25 → 198.51.100.40 TCP 443 許可", v6: "2001:db8:10::25 → 2001:db8:40::40 TCP 443 許可", r: "AS2 で取引する小売のアドレスだけを通す。", rel: ["isp-fixed"] },
        { id: "pfw-pub", l: "グローバルIPアドレス", t: "グローバルIPアドレス", ly: "L3", ip: 4, v: "198.51.100.40（as2.example.com）", r: "卸が外に見せている AS2 の受け口。DNS の A レコードの値。" },
        { id: "pfw-snat", l: "スタティック NAT", t: false, ly: "L3", ip: 4, v: "198.51.100.40 ⇔ 172.16.40.40", d: "内側の1つのアドレスと外側の1つのアドレスを、1対1で固定して書き換える NAT。", s: [RFC(3022, "NAPT")], r: "公開用のアドレス宛てを、DMZ の EDI サーバーの私設アドレスへ書き換える。" },
        { id: "pfw-dmz", l: "DMZ", t: "DMZ", ly: "L3", v4: "172.16.40.0/24", v6: "2001:db8:40::/64", r: "外から届くのは DMZ の EDI サーバーまで。受注・倉庫システムは内部LAN に置く。" },
        { id: "pfw-state", l: "ステートフルインスペクション", t: "ステートフルインスペクション", ly: "L4", r: "通した接続を状態表に覚え、その戻りを通す。" },
        {
          id: "pfw-idle", l: "アイドルタイムアウト", t: false, ly: "L4", v: "例：TCP 60秒",
          d: "ファイアウォールなどが、決めた時間パケットが流れない接続を状態表から消すこと。消されたあとに届いたパケットは、知らない接続として捨てられる。",
          s: [{ label: "NIST SP 800-41 Rev. 1「Guidelines on Firewalls and Firewall Policy」", href: "https://csrc.nist.gov/pubs/sp/800/41/r1/final" }],
          r: "同期 MDN を返すまで長く黙っていると、途中で接続が消される。",
          rel: ["edi-sync"],
        },
        { id: "pfw-log", l: "通信のログ", t: false, ly: "L4", d: "ファイアウォールが通した・捨てた通信を、時刻・送信元・宛先・理由とともに記録したもの。", s: [{ label: "NIST SP 800-41 Rev. 1「Guidelines on Firewalls and Firewall Policy」", href: "https://csrc.nist.gov/pubs/sp/800/41/r1/final" }], r: "「届かない」「途中で切れた」と言われたら、ここで時刻と理由を確かめる。" },
      ],
    },
    {
      id: "oedi", l: "卸のEDI", full: "卸の EDI サーバー（AS2）", zone: "odmz", col: 0, row: 1, icon: "server-cog", t: false,
      v4: "172.16.40.40", v6: "2001:db8:40::40",
      d: "卸が小売とのデータ交換に使う EDI サーバー。多くの小売から AS2・ebXML MS・JX 手順でメッセージを受け、社内のシステムへ渡す。",
      s: [BMS_GUIDE],
      r: "本部からの発注を受け、MDN を返す。翌日は出荷メッセージを本部へ送る側になる。",
      c: [
        { id: "oedi-servercert", l: "サーバ証明書", t: "サーバ証明書", ly: "TLS", v: "CN／SAN：as2.example.com", r: "TLS の相手役として出す証明書。S/MIME の暗号化用の証明書とは別に管理する。" },
        { id: "oedi-dec", l: "復号", t: false, ly: "L7", d: "暗号文を、鍵を使って元の平文に戻すこと。S/MIME では、自分の秘密鍵で共通鍵を取り出し、その共通鍵で本文を戻す。", s: [RFC(8551, "S/MIME 4.0"), RFC(5652, "CMS")], r: "卸の秘密鍵で共通鍵を取り出し、XML を戻す。鍵が合わなければここで失敗する。", rel: ["edi-hybrid"] },
        {
          id: "oedi-verify", l: "署名の検証", t: false, ly: "L7",
          d: "受け取ったデータのハッシュ値と、送り手の公開鍵で戻した署名の値を比べ、送り手と改ざんのなさを確かめること。",
          s: [RFC(8551, "S/MIME 4.0")],
          r: "AS2-From の as2-naha に登録した本部の証明書で検証し、有効期限と失効も見る。",
          c: [{ id: "oedi-root", l: "ルート証明書", t: "ルート証明書", ly: "L7", r: "本部の証明書を発行した認証局をたどり、信頼して登録したルートにつながるかを見る。" }],
        },
        {
          id: "oedi-dup", l: "重複の検出", t: false, ly: "L7",
          d: "同じ Message-ID のメッセージが再び届いたとき、二度目は取り込まずに受領の通知だけを返すこと。",
          s: [RFC(4130, "AS2"), BMS_GUIDE],
          r: "本部が応答を受け取れずに送り直しても、発注が二重にならない。",
          c: [{ id: "oedi-idem", l: "べき等", t: "べき等", ly: "L7", r: "同じ発注を何回受けても、1回受けたのと同じ結果にする。" }],
        },
        { id: "oedi-xsd", l: "スキーマの検証", t: "XML Schema", ly: "L7", r: "取り込む前に、発注メッセージが流通 BMS の XML スキーマに合うかを確かめる。" },
        { id: "oedi-signmdn", l: "署名つき MDN", t: false, ly: "L7", d: "受け手が自分の秘密鍵で署名した MDN。送り手は受け手の証明書で検証できる。", s: [RFC(4130, "AS2")], r: "卸の秘密鍵で署名し、受け取った中身の MIC を入れて返す。", rel: ["edi-mdn"] },
        { id: "oedi-err", l: "MDN のエラー", t: false, ly: "L7", v: "processed/error: decryption-failed", d: "受け手が処理に失敗したときに MDN の Disposition に付ける理由。decryption-failed（復号できない）・authentication-failed（署名を確かめられない）・integrity-check-failed などがある。", s: [RFC(4130, "AS2")], r: "失敗も MDN で返すので、本部は理由を見て直せる。" },
      ],
    },
    {
      id: "wms", l: "受注・倉庫", full: "卸の受注・倉庫管理システム", zone: "oinner", col: 0, row: 1, icon: "package", t: false,
      v4: "172.16.50.50", v6: "2001:db8:40:50::50",
      d: "注文を受けて在庫を取り置き、倉庫で商品を集めて箱に詰め、出荷するまでを管理するシステム。",
      s: [BMS_LABEL],
      r: "本部の発注を受注として取り込み、出荷の明細と SCM ラベルを作る。",
      c: [
        { id: "wms-alloc", l: "在庫引当", t: "在庫引当", ly: "L7", r: "受注した数を、沖縄の物流拠点の在庫から取り置く。足りなければ欠品として出荷メッセージに書く。" },
        {
          id: "wms-asn", l: "ASN", full: "ASN（事前出荷明細）", t: false, ly: "L7",
          d: "Advanced Shipping Notice。荷物が着く前に、どの箱に何が何個入っているかを納品先へ送る出荷の明細。流通 BMS では出荷メッセージ（出荷梱包の明細つき）で送る。",
          s: [BMS_LABEL, BMS],
          r: "箱ごとの梱包No と中身を本部へ先に送る。本部はこれを入荷の予定として持つ。",
          rel: ["kikan-match", "edi-shipmsg"],
        },
        {
          id: "wms-scm", l: "SCMラベル", t: false, ly: "L7",
          d: "Shipping Carton Marking ラベル。出荷する箱ごとに貼る物流ラベルで、梱包を見分けるバーコードと納品先などを印字する。ASN と照合して検品を効率化する。",
          s: [BMS_LABEL],
          r: "箱詰めが終わったら箱ごとに印刷して貼り、その時点の内容で ASN を作る。",
          c: [
            { id: "wms-gs1", l: "GS1-128", t: false, ly: "L7", v: "(98)12341234123456123451234567（28桁の例）", d: "GS1 が決めた物流用のバーコード（旧 EAN-128）。アプリケーション識別子（AI）でデータの種類を示す。", s: [BMS_LABEL], r: "流通 BMS の SCM ラベルは GS1-128 で、AI 98 のあとに発注者・店舗・取引先・荷物番号などが続く。この値を出荷メッセージの梱包No に入れる。" },
            { id: "wms-itf", l: "ITFコード", t: "ITFコード", ly: "L7", r: "段ボールの外箱に最初から印刷されている、ケースの商品を表すコード。SCM ラベルはそれと別に、出荷1回ごとの箱を見分ける。" },
          ],
        },
        { id: "wms-short", l: "欠品", t: false, ly: "L7", d: "注文された数を在庫から出せず、届けられないこと。出荷メッセージには、出荷できなかった数と理由を書いて知らせる。", s: [BMS], r: "足りない分は出荷メッセージで先に知らせるので、本部は代わりの手配を早く始められる。" },
        { id: "wms-pick", l: "箱詰め", t: false, ly: "L7", d: "受注に合わせて棚から商品を集め（ピッキング）、納品先ごとに箱に詰めること。", s: [BMS_LABEL], r: "店ごと・売場ごとに箱を分けて詰める。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pos", "strt"], ["hht", "strt"], ["strt", "hqfw"], ["hqfw", "kikan"], ["hqfw", "edi"], ["hqfw", "isprt"],
    ["isprt", "core"], ["core", "ca"], ["core", "pfw"], ["pfw", "oedi"], ["pfw", "wms"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { t: "22時に閉店。22時15分、各店の POS が単品ごと（JAN コード）のその日の売上をまとめ、IP-VPN で本部の基幹システムへ送る。", path: ["pos", "strt", "hqfw", "kikan"], on: ["pos-pos", "pos-jan", "pos-sales", "pos-batch", "pos-addr", "strt-vpn", "strt-gw"] },
    /* 1 */ { t: "23時、基幹システムの発注のバッチが動く。在庫から売上を引き、発注点（安全在庫を含む）を下回った商品に、決めた量（1ケース）の発注を作る。", path: ["kikan"], on: ["kikan-batch", "kikan-rop", "kikan-safety", "kikan-fixed", "kikan-eos", "kikan-scm"] },
    /* 2 */ { t: "社内の形の発注データを、流通 BMS の発注メッセージ（XML）に変換する。商品は GTIN、本部・店・卸は GLN などのコードで書き、XML スキーマで検証してから DMZ の EDI サーバーへ渡す。", path: ["kikan", "hqfw", "edi"], on: ["kikan-map", "edi-edi", "edi-bms", "edi-msgs", "edi-ordermsg", "edi-xml", "edi-xsd", "edi-xmledi", "edi-gtin", "edi-gln", "edi-rules", "edi-repr", "hqfw-dmz"] },
    /* 3 */ { t: "EDI サーバーが XML に本部の秘密鍵で署名し（SHA-256）、使い捨ての AES の鍵で暗号化して、その鍵を卸の証明書の公開鍵で包む。送る中身の MIC を計算して覚えておく。", path: ["edi"], on: ["edi-as2", "edi-smime", "edi-sign", "edi-sha", "edi-hybrid", "edi-aes", "edi-mime", "edi-mic", "edi-cert", "edi-keys", "edi-x509", "edi-ca", "edi-comm"] },
    /* 4 */ { ip: 4, t: "as2.example.com の A レコードを引き、198.51.100.40（卸の FW の公開用アドレス）を得る。宛先は DMZ の外なので、本部 FW の MAC アドレスを ARP で調べる。", path: ["edi", "hqfw"], on: ["edi-a", "edi-arp", "edi-mask", "edi-gw", "pfw-pub"] },
    /* 5 */ { ip: 6, t: "as2.example.com の AAAA レコードを引き、2001:db8:40::40 を得る。本部 FW fe80::1 の MAC アドレスは近隣探索で調べる。", path: ["edi", "hqfw"], on: ["edi-aaaa", "edi-ndp", "edi-prefix", "edi-gw"] },
    /* 6 */ { ip: 4, t: "TCP 443 番へ SYN を送る。本部 FW はスタティック NAT で送信元を 203.0.113.25 に書き換え、プロバイダから海底ケーブルを通って東京へ。", path: ["edi", "hqfw", "isprt", "core", "pfw"], pk: [
      { seg: ["edi", "hqfw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "172.16.10.25", dip: "198.51.100.40", ttl: "64", sport: "50443", dport: "443" },
      { seg: ["hqfw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.25", dip: "198.51.100.40", ttl: "63", sport: "50443", dport: "443", note: "スタティック NAT で送信元の IP だけが1対1で書き換わる（NAPT と違いポートはそのまま）。MAC は付け替え、TTL は1減る。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.25", dip: "198.51.100.40", ttl: "62", sport: "50443", dport: "443" },
    ], on: ["edi-3way", "edi-port", "hqfw-snat", "hqfw-ttl", "hqfw-default", "hqfw-state", "isp-cable", "isp-fixed"] },
    /* 7 */ { ip: 6, t: "TCP 443 番へ SYN を送る。IPv6 では NAT がなく、送信元 2001:db8:10::25 のまま東京へ向かう。", path: ["edi", "hqfw", "isprt", "core", "pfw"], pk: [
      { seg: ["edi", "hqfw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:10::25", dip: "2001:db8:40::40", ttl: "64", sport: "50443", dport: "443" },
      { seg: ["hqfw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:10::25", dip: "2001:db8:40::40", ttl: "63", sport: "50443", dport: "443", note: "IPv6 では NAT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:10::25", dip: "2001:db8:40::40", ttl: "62", sport: "50443", dport: "443" },
    ], on: ["edi-3way", "edi-port", "hqfw-gua", "hqfw-ttl", "hqfw-default", "isp-cable", "isp-fixed"] },
    /* 8 */ { ip: 4, t: "BGP の経路で卸の事業者の AS へ。卸の FW は送信元 203.0.113.25 が許可リストにあるのを確かめて通し、スタティック NAT で宛先を DMZ の 172.16.40.40 に書き換える。", path: ["core", "pfw", "oedi"], pk: [
      { seg: ["core", "pfw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.25", dip: "198.51.100.40", ttl: "55", sport: "50443", dport: "443", note: "インターネットのルーターを何台も通るので、TTL はその数だけ減っている。" },
      { seg: ["pfw", "oedi"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.25", dip: "172.16.40.40", ttl: "54", sport: "50443", dport: "443", note: "卸のスタティック NAT で宛先だけが DMZ の私設アドレスに変わる。送信元は本部のアドレスのまま。" },
    ], on: ["core-ix", "core-as", "core-route", "core-hop", "pfw-allow", "pfw-snat", "pfw-dmz"] },
    /* 9 */ { ip: 6, t: "BGP の経路で卸の事業者の AS へ。卸の FW は送信元 2001:db8:10::25 が許可リストにあるのを確かめて通す。アドレスは書き換えない。", path: ["core", "pfw", "oedi"], pk: [
      { seg: ["core", "pfw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "2001:db8:10::25", dip: "2001:db8:40::40", ttl: "55", sport: "50443", dport: "443", note: "インターネットのルーターを何台も通るので、ホップリミットはその数だけ減っている。" },
      { seg: ["pfw", "oedi"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:10::25", dip: "2001:db8:40::40", ttl: "54", sport: "50443", dport: "443", note: "FW はルーターとして MAC を付け替え、ホップリミットを1減らすだけ。" },
    ], on: ["core-ix", "core-as", "core-route", "core-hop", "pfw-allow", "pfw-dmz"] },
    /* 10 */ { t: "卸の EDI サーバーが SYN/ACK を返し、本部が ACK を返して TCP の接続ができる。戻りは両方の FW のステートフルインスペクションで通る。", path: ["oedi", "pfw", "core", "isprt", "hqfw", "edi"], on: ["edi-3way", "pfw-state", "hqfw-state"] },
    /* 11 */ { t: "TLS 1.3 のハンドシェイク。卸のサーバー証明書（as2.example.com）を確かめ、ここから先の HTTP は暗号化される。取引先によっては本部もクライアント証明書を出す。", path: ["edi", "hqfw", "isprt", "core", "pfw", "oedi", "pfw", "core", "isprt", "hqfw", "edi"], on: ["edi-https", "edi-tls", "oedi-servercert", "edi-tlscert"] },
    /* 12 */ { t: "AS2 のメッセージを POST で送る。AS2-From・AS2-To・Message-ID と、署名つきの同期 MDN を求めるヘッダーを付け、本文は S/MIME で暗号化した発注メッセージ。", path: ["edi", "hqfw", "isprt", "core", "pfw", "oedi"], pk: [
      { seg: ["edi", "hqfw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["172.16.10.25", "2001:db8:10::25"], dip: ["198.51.100.40", "2001:db8:40::40"], ttl: "64", sport: "50443", dport: "443", "AS2-From": "as2-naha", "AS2-To": "as2-tokyo", "中身": "TLS の中に HTTP の POST、その本文は S/MIME の暗号文（XML は見えない）" },
      { seg: ["hqfw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.25", "2001:db8:10::25"], dip: ["198.51.100.40", "2001:db8:40::40"], ttl: "63", sport: "50443", dport: "443", "AS2-From": "as2-naha", "AS2-To": "as2-tokyo", "中身": "変わらない（暗号化のまま）", note: "NAT は IP のヘッダーだけを書き換える。AS2 のヘッダーと本文は TLS の中なので、途中の機器からは読めない。" },
      { seg: ["pfw", "oedi"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.25", "2001:db8:10::25"], dip: ["172.16.40.40", "2001:db8:40::40"], ttl: "54", sport: "50443", dport: "443", "AS2-From": "as2-naha", "AS2-To": "as2-tokyo", "中身": "変わらない（暗号化のまま）", note: "卸の EDI サーバーが TLS を解き、AS2 のヘッダーを読む。" },
    ], on: ["edi-post", "edi-as2hdr", "edi-msgid", "edi-mdn", "edi-sync", "edi-mime", "edi-encap", "edi-frame", "edi-ip4hdr", "edi-ip6hdr", "edi-tcphdr"] },
    /* 13 */ { t: "卸の EDI サーバーが自分の秘密鍵で共通鍵を取り出して復号し、AS2-From に登録した本部の証明書で署名を確かめる。証明書の有効期限と、認証局の失効の情報も見る。", path: ["oedi", "pfw", "core", "ca"], on: ["oedi-dec", "oedi-verify", "oedi-root", "ca-crl", "ca-ocsp", "ca-cp", "edi-keys"] },
    /* 14 */ { t: "同じ Message-ID をまだ受けていないことと、XML スキーマに合うことを確かめ、受け付ける。", path: ["oedi"], on: ["oedi-dup", "oedi-idem", "oedi-xsd"] },
    /* 15 */ { t: "卸が受け取った中身の MIC を入れ、自分の秘密鍵で署名した MDN（processed）を、POST の HTTP の応答として返す（同期 MDN）。", path: ["oedi", "pfw", "core", "isprt", "hqfw", "edi"], on: ["oedi-signmdn", "edi-mdn", "edi-sync", "edi-mic"] },
    /* 16 */ { t: "本部の EDI サーバーが MDN の署名を卸の証明書で確かめ、MIC が自分の計算と同じなのを見て「送信完了」と記録する。MDN は否認防止のために保管する。", path: ["edi"], on: ["edi-mic", "edi-nonrep", "edi-ntp", "edi-log"] },
    /* 17 */ { t: "卸の EDI サーバーが発注メッセージを社内の形に変え、内部LAN の受注・倉庫システムへ渡す。沖縄の物流拠点の在庫を引き当てる。", path: ["oedi", "pfw", "wms"], on: ["wms-alloc", "wms-short", "pfw-dmz"] },
    /* 18 */ { t: "翌朝、店ごとに箱詰めし、箱ごとに SCM ラベル（GS1-128、AI 98 と荷物番号）を貼る。貼り終えた内容で、梱包No つきの出荷メッセージ（ASN）を作る。", path: ["wms"], on: ["wms-pick", "wms-scm", "wms-gs1", "wms-itf", "wms-asn", "edi-shipmsg"] },
    /* 19 */ { ip: 4, t: "今度は卸の EDI サーバーが AS2 の送り手になり、本部の 203.0.113.25 へ出荷メッセージを送る。本部 FW は許可リストで卸のアドレスだけを入れ、スタティック NAT で EDI サーバーへ届ける。", path: ["oedi", "pfw", "core", "isprt", "hqfw", "edi"], pk: [
      { seg: ["oedi", "pfw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "172.16.40.40", dip: "203.0.113.25", ttl: "64", sport: "51443", dport: "443", "AS2-From": "as2-tokyo", "AS2-To": "as2-naha" },
      { seg: ["pfw", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "198.51.100.40", dip: "203.0.113.25", ttl: "63", sport: "51443", dport: "443", "AS2-From": "as2-tokyo", "AS2-To": "as2-naha", note: "卸のスタティック NAT で、送信元が公開用の 198.51.100.40 に変わる。" },
      { seg: ["isprt", "hqfw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:11", sip: "198.51.100.40", dip: "203.0.113.25", ttl: "56", sport: "51443", dport: "443", "AS2-From": "as2-tokyo", "AS2-To": "as2-naha", note: "途中のルーターの数だけ TTL が減っている。" },
      { seg: ["hqfw", "edi"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "198.51.100.40", dip: "172.16.10.25", ttl: "55", sport: "51443", dport: "443", "AS2-From": "as2-tokyo", "AS2-To": "as2-naha", note: "本部のスタティック NAT で宛先が DMZ の私設アドレスに変わる。許可リストにない送信元はここで落ちる。" },
    ], on: ["hqfw-allow", "hqfw-snat", "wms-asn", "edi-as2", "edi-as2hdr"] },
    /* 20 */ { ip: 6, t: "今度は卸の EDI サーバーが AS2 の送り手になり、本部の 2001:db8:10::25 へ出荷メッセージを送る。本部 FW は許可リストで卸のアドレスだけを入れる。", path: ["oedi", "pfw", "core", "isprt", "hqfw", "edi"], pk: [
      { seg: ["oedi", "pfw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "2001:db8:40::40", dip: "2001:db8:10::25", ttl: "64", sport: "51443", dport: "443", "AS2-From": "as2-tokyo", "AS2-To": "as2-naha" },
      { seg: ["pfw", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "2001:db8:40::40", dip: "2001:db8:10::25", ttl: "63", sport: "51443", dport: "443", "AS2-From": "as2-tokyo", "AS2-To": "as2-naha" },
      { seg: ["hqfw", "edi"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "2001:db8:40::40", dip: "2001:db8:10::25", ttl: "55", sport: "51443", dport: "443", "AS2-From": "as2-tokyo", "AS2-To": "as2-naha", note: "アドレスは端から端まで変わらない。FW は許可リストで照らすだけ。" },
    ], on: ["hqfw-allow", "hqfw-gua", "wms-asn", "edi-as2", "edi-as2hdr"] },
    /* 21 */ { t: "本部の EDI サーバーが復号と署名の検証をして署名つきの MDN を返し、出荷メッセージを基幹システムへ渡す。基幹システムは箱ごとの明細を入荷の予定として持つ。", path: ["edi", "hqfw", "kikan"], on: ["edi-mdn", "edi-shipmsg", "kikan-map", "kikan-match"] },
    /* 22 */ { t: "荷物が那覇の店に着く。ハンディで箱の SCM ラベルを読むと、梱包No が ASN にあるので、箱を開けずにその明細のとおり受け入れる（スキャン検品）。", path: ["hht", "strt", "hqfw", "kikan"], on: ["hht-ap", "hht-reader", "hht-scan", "hht-less", "kikan-match", "wms-gs1"] },
    /* 23 */ { t: "検品の結果から受領データを作り、受領メッセージとして AS2 で卸へ送る。数の違いがあればここに入る。卸はこの受領を請求の元にする。", path: ["kikan", "hqfw", "edi", "hqfw", "isprt", "core", "pfw", "oedi"], on: ["kikan-recv", "edi-recvmsg", "hht-diff", "edi-as2"] },
    /* 24 */ { t: "月末、卸から請求メッセージが届き、本部は日々の受領データと突き合わせて支払メッセージを返す。紙の伝票は使わない。", path: ["oedi", "pfw", "core", "isprt", "hqfw", "edi", "hqfw", "kikan"], on: ["edi-invmsg", "kikan-reconcile", "edi-msgs"] },
    /* 25 */ { t: "（比べると）ebXML MS も同じサーバーどうしの手順で、SOAP の封筒と CPA の取り決めで再送と重複の除去をする。小さな卸は JX 手順のクライアントで、本部のサーバーへ GetDocument で取りに来る。", path: ["edi"], on: ["edi-ebms", "edi-soap", "edi-cpa", "edi-rm", "edi-jx", "edi-cs", "edi-poll", "edi-as13"] },
    /* 26 */ { t: "（以前は）JCA 手順を ISDN の回線交換で使っていたが、INS ネットのディジタル通信モードが2024年1月に終わり、インターネット EDI へ移った。間に入る VAN や、ブラウザで使う Web-EDI という形もある。", path: ["edi"], on: ["edi-old", "edi-jca", "edi-zengin", "edi-isdn", "edi-ins", "edi-hokan", "edi-ta", "edi-dsu", "edi-circuit", "edi-van", "edi-webedi"] },
  ],

  faults: [
    {
      id: "cert-renewed", l: "卸が暗号化用の証明書を更新したのに、本部が古い証明書で暗号化する",
      after: 12,
      at: "oedi",
      steps: [
        { t: "卸は今月、期限の近づいた暗号化用の証明書を新しい鍵の組に替えたが、本部の EDI サーバーには古い証明書が登録されたまま。本部は古い公開鍵で共通鍵を包んで POST する。", path: ["edi", "hqfw", "isprt", "core", "pfw", "oedi"], on: ["edi-hybrid", "edi-x509", "ca-renew", "edi-post"] },
        { t: "卸の EDI サーバーは新しい秘密鍵しか持たないので、共通鍵を取り出せず復号に失敗する。発注は取り込まず、「processed/error: decryption-failed」の MDN を返す。", path: ["oedi", "pfw", "core", "isprt", "hqfw", "edi"], on: ["oedi-dec", "oedi-err", "edi-mdn"] },
        { t: "本部の運用画面に「送信エラー（decryption-failed）」が出る。同じ証明書で再送しても結果は同じで、このままでは明日の納品が欠品になる。", path: ["edi"], on: ["edi-retry", "edi-msgid", "edi-log"] },
      ],
      check: "MDN の Disposition の理由（decryption-failed）を見る。本部が暗号化に使った証明書のシリアル番号と有効期限（openssl x509 -noout -serial -enddate）を卸と電話などで照らし、新しい証明書を登録してから送り直す。",
    },
    {
      id: "mdn-timeout", l: "同期 MDN を待つ間に卸の FW が接続を消し、MDN が届かない",
      after: 13,
      at: "pfw",
      steps: [
        { t: "年末の特売で発注が数万行に増え、卸の EDI サーバーは復号・検証・取り込みに数分かかる。その間 TCP は黙ったままで、卸の FW はアイドルタイムアウトを過ぎた接続を状態表から消す。", path: ["oedi", "pfw"], on: ["pfw-idle", "pfw-state", "oedi-dec", "oedi-xsd", "edi-sync"] },
        { t: "卸がやっと MDN を返すが、FW は知らない接続として捨て、通信のログに残す。本部は応答のないまま HTTP の待ち時間が切れる。", path: ["oedi", "pfw"], on: ["oedi-signmdn", "pfw-log", "edi-mdn"] },
        { t: "本部は「MDN 未受信」として、同じ Message-ID で再送する。卸は重複の検出で二度目を取り込まず、MDN だけをすぐ返す。運用画面には「MDN 未受信 → 再送1回で完了」と残る。", path: ["edi", "hqfw", "isprt", "core", "pfw", "oedi", "pfw", "core", "isprt", "hqfw", "edi"], on: ["edi-retry", "edi-msgid", "oedi-dup", "oedi-idem"] },
      ],
      check: "卸の受信ログに同じ Message-ID が2回あり、1回目の処理が FW のアイドルタイムアウトより長いかを比べる。大きなデータは非同期 MDN にするか、FW のタイムアウトを延ばす。",
    },
    {
      id: "asn-mismatch", l: "箱を詰め直したのに出荷メッセージを送り直さず、SCM ラベルが ASN と合わない",
      after: 22,
      at: "wms",
      steps: [
        { t: "卸の倉庫で出荷の直前に2箱を1箱にまとめ、新しい SCM ラベルを貼ったが、出荷メッセージ（ASN）は前の内容のまま送られていた。", path: ["wms"], on: ["wms-scm", "wms-gs1", "wms-asn", "wms-pick"] },
        { t: "店でハンディがラベルを読み、基幹システムに問い合わせるが、その梱包No は ASN にない。", path: ["hht", "strt", "hqfw", "kikan"], on: ["hht-reader", "hht-scan", "kikan-match"] },
        { t: "ハンディに「該当する出荷データがありません」と出る。箱を開けて1つずつ数えることになり、検品レスにならない。数の違いは差異として記録する。", path: ["hht"], on: ["hht-less", "hht-diff"] },
      ],
      check: "ラベルのバーコード（AI 98 のあとの荷物番号）と、受け取った出荷メッセージの梱包No を基幹システムで照らす。卸にラベルと ASN を同じ時点で作る運用を確かめ、出荷メッセージを送り直してもらう。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。最初の区間では本部 FW の 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。最初の区間では本部の EDI サーバーの 00:00:5E:00:53:0A。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL やアドレスが変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "172.16.10.25（本部のスタティック NAT のあとは 203.0.113.25）。"], ["宛先IPアドレス", 32, "198.51.100.40（卸のスタティック NAT のあとは 172.16.40.40）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:10::25（本部の EDI サーバー）。"], ["宛先IPアドレス", 128, "2001:db8:40::40（卸の EDI サーバー）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50443（本部の EDI サーバーが選んだ番号）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    as2: {
      title: "AS2 のメッセージ（HTTP の POST とヘッダー）", src: [RFC(4130, "AS2"), BMS_GUIDE],
      fields: [
        ["要求の行", 0, "POST /as2 HTTP/1.1。宛先の URL は取引先と決めておく。"],
        ["AS2-Version", 0, "1.2 など。AS2 のどの版の機能が使えるか。"],
        ["AS2-From", 0, "送り手の AS2 の名前。as2-naha。受け手はこれで、どの取引先の証明書を使うかを決める。"],
        ["AS2-To", 0, "受け手の AS2 の名前。as2-tokyo。"],
        ["Message-ID", 0, "メッセージごとに1つの番号。MDN はこの番号で元を指し、再送の重複もこれで見分ける。"],
        ["Disposition-Notification-To", 0, "MDN を求める印。値はメールアドレスの形だが、MDN の返し先には使わない。"],
        ["Disposition-Notification-Options", 0, "署名つきの MDN と、MIC のハッシュの方式（signed-receipt-micalg=sha-256 など）を求める。"],
        ["Receipt-Delivery-Option", 0, "非同期 MDN の返し先の URL。無ければ同期 MDN（POST の応答で返す）。"],
        ["Content-Type", 0, "application/pkcs7-mime; smime-type=enveloped-data（暗号化した S/MIME）。"],
        ["本文", 0, "S/MIME の暗号文。中に署名つきの流通 BMS の XML が入っている。"],
      ],
    },
  },
};
