/*
  シナリオ50：那覇の家のスマホでマイナンバーカードを読み取り、東京の行政のサーバーへオンラインで申請する（公的個人認証 JPKI）

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/jpki.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp）と、
  私設の 192.168.0.0/16・172.16.0.0/12・10.0.0.0/8 を使う。
  行政のサーバーは特定の省庁や自治体ではなく、https://shinsei.example.jp/ の電子申請の窓口という仮の例。
  J-LIS（地方公共団体情報システム機構）の失効情報の提供（OCSP レスポンダと CRL）は東京に置いた仮の例で、
  行政のサーバーとの間は専用の回線（仮の例）とする。
  暗証番号の桁とロックの回数は公的個人認証サービス ポータル、証明書に入る基本4情報・有効期間・失効の事由・
  鍵長（RSA 2048 ビット）・秘密鍵がカードの耐タンパ性で守られること・OCSP と CRL の提供は
  J-LIS の「署名用認証局 運用規程」で確かめた。マイナンバーをオンラインの利用に使わないことはデジタル庁のページ。
  カードの中のコマンド（APDU）は ISO/IEC 7816-4 の一般の形で描き、カード固有の値は書かない。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const JPKI_PW = { label: "公的個人認証サービス ポータル「パスワードの失念・ロック」", href: "https://www.jpki.go.jp/procedure/password.html" };
const JPKI_FAQ = { label: "公的個人認証サービス ポータル「電子証明書に関するご質問」（有効期間・記載事項・失効）", href: "https://www.jpki.go.jp/faq/digital_id.html" };
const JPKI_CPS = { label: "地方公共団体情報システム機構「公的個人認証サービス 署名用認証局 運用規程」", href: "https://www.jpki.go.jp/ca/pdf/sign_cps.pdf" };
const JPKI_CA = { label: "公的個人認証サービス ポータル「署名用認証局の運営に関する情報」（自己署名証明書）", href: "https://www.jpki.go.jp/ca/ca_rules3.html" };
const JPKI_NFC = { label: "公的個人認証サービス ポータル「マイナンバーカード対応NFCスマートフォン」一覧", href: "https://www.jpki.go.jp/prepare/pdf/nfclist.pdf" };
const JPKI_ONLINE = { label: "公的個人認証サービス ポータル「オンライン窓口」（有効性確認・失効申請）", href: "https://www.jpki.go.jp/online/index.html" };
const SOUMU = { label: "総務省「公的個人認証サービスによる電子証明書」", href: "https://www.soumu.go.jp/kojinbango_card/kojinninshou-01.html" };
const DIGI_USE = { label: "デジタル庁「マイナンバーカードの利用シーン」（オンラインの利用にマイナンバーは使わない）", href: "https://www.digital.go.jp/policies/mynumber/utilization" };
const DIGI_SAFE = { label: "デジタル庁「マイナンバーカードとは」（IC チップの安全対策）", href: "https://www.digital.go.jp/policies/mynumber/pros-and-safety" };
const DIGI_SMA = { label: "デジタル庁「スマートフォンのマイナンバーカード」", href: "https://www.digital.go.jp/policies/mynumber/smartphone-certification" };
const DIGI_OCSP = { label: "デジタル庁「公的個人認証サービスの電子証明書失効情報の提供に係る手数料が当面3年間無料等となります」（OCSP 方式と CRL 方式）", href: "https://www.digital.go.jp/news/ea776a15-ba19-44af-8d1e-02bd8a94cda2/" };
const ISO14443 = { label: "ISO/IEC 14443-3:2018（非接触の近接型カード：初期化と衝突防止、Type A と Type B）", href: "https://www.iso.org/standard/73598.html" };
const ISO7816 = { label: "ISO/IEC 7816-4:2020（IC カードのコマンドと応答）", href: "https://www.iso.org/standard/77180.html" };
const XMLDSIG = { label: "W3C「XML Signature Syntax and Processing Version 1.1」", href: "https://www.w3.org/TR/xmldsig-core1/" };

export default {
  id: "jpki",
  order: 50,
  title: "マイナンバーカードをスマホで読み取り、オンラインで行政の手続きを申請する",
  lead: "那覇の家のスマホのアプリでマイナンバーカードを読み、カードの中の秘密鍵でログインと申請に署名して、東京の行政のサーバーが J-LIS に証明書の失効を問い合わせて受け付けるまで（公的個人認証 JPKI）。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅（スマホとカード）", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "jlisz", label: "J-LIS の認証局（失効情報の提供）", place: "tokyo", line: 0 },
    { id: "dmz", label: "行政のデータセンターの DMZ", place: "tokyo", line: 1 },
    { id: "inner", label: "行政のデータセンターの内部LAN", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（スマホとカードは那覇の家、IX と行政のデータセンターと J-LIS の失効情報の提供は東京） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "家のスマホとプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・行政のデータセンター・J-LIS（仮の例）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["isprt", "core"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    JPKI_PW, JPKI_FAQ, JPKI_CPS, JPKI_CA, JPKI_NFC, JPKI_ONLINE, SOUMU, DIGI_USE, DIGI_SAFE, DIGI_SMA, DIGI_OCSP,
    ISO14443, ISO7816, XMLDSIG,
    RFC(6960, "OCSP"), RFC(5280, "X.509 の証明書と CRL"), RFC(8017, "PKCS #1（RSA）"), RFC(4511, "LDAP"), RFC(4648, "Base16・Base32・Base64"), RFC(7239, "Forwarded ヘッダー"),
    RFC(8446, "TLS 1.3"), RFC(6066, "TLS の拡張"), RFC(9110, "HTTP の意味"), RFC(9293, "TCP"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(4861, "IPv6 の近隣探索"), RFC(2131, "DHCP"), RFC(3022, "NAPT"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 自宅 ---------------- */
    {
      id: "card", l: "マイナンバーカード", zone: "home", col: 0, row: 1, icon: "id-badge-2", t: false,
      d: "市区町村が交付する、顔写真付きの IC カード。IC チップに公的個人認証サービスの2つの電子証明書と秘密鍵が入り、オンラインでの本人確認や電子申請に使う。",
      s: [SOUMU, DIGI_SAFE],
      r: "このシナリオの主役。スマホの背中にかざすと、チップの中で署名を作って返す。秘密鍵はカードの外へ読み出せない。",
      c: [
        {
          id: "card-chip", l: "ICチップ", t: false, ly: "L2",
          d: "カードに埋め込まれた小さなコンピューター。CPU とメモリを持ち、暗証番号の照合や暗号の計算をチップの中で行う。",
          s: [DIGI_SAFE, ISO7816],
          r: "スマホから届いたコマンドに答える。中には用途ごとに分かれた AP（アプリケーション）があり、公的個人認証の AP が証明書と鍵を持つ。",
          c: [
            {
              id: "card-nfc", l: "NFC", ly: "L2", v: "13.56MHz",
              r: "カードには電池がなく、スマホの電波から電力をもらって動く。数センチまで近づけたときだけ通信する。",
              rel: ["ph-reader"],
              c: [
                { id: "card-typeb", l: "Type B", t: false, ly: "L2", v: "ISO/IEC 14443 Type B", d: "非接触の近接型 IC カードの規格 ISO/IEC 14443 にある2つの方式（Type A と Type B）の一方。変調や符号化、カードを見つけて選ぶ手順が Type A と違う。", s: [ISO14443, JPKI_NFC], r: "マイナンバーカードの非接触の通信は Type B。スマホが Type B を読めないと、アプリはカードを見つけられない。" },
                {
                  id: "card-apdu", l: "APDU", t: false, ly: "L7", v: "SELECT FILE・VERIFY・READ BINARY など",
                  d: "Application Protocol Data Unit。IC カードと読み取り機がやり取りするコマンドと応答の形。コマンドは CLA・INS・P1・P2 などの欄、応答はデータと2バイトの状態語（SW1・SW2）で、9000 が正常。",
                  s: [ISO7816],
                  r: "アプリは「公的個人認証の AP を選ぶ」「暗証番号を照合する」「署名を作る」「証明書を読む」を、1つずつ APDU で頼む。",
                  c: [{ id: "hdr-apdu", hdr: "apdu" }],
                },
              ],
            },
            {
              id: "card-ap", l: "AP（アプリケーション）", t: false, ly: "L7",
              d: "IC カードの中で、用途ごとに分けたプログラムとデータのまとまり。読み取り機は使う AP を名前（AID）で選んでからコマンドを送る。",
              s: [ISO7816, DIGI_SAFE],
              r: "電子証明書と秘密鍵は公的個人認証の AP に入る。ほかの AP とは暗証番号も中身も分かれている。",
              c: [
                { id: "card-kenmen", l: "券面事項入力補助 AP", t: false, ly: "L7", d: "マイナンバーカードの AP の一つ。券面に書かれたマイナンバー・氏名・住所・生年月日・性別を読み出して、入力の手間を省くためのもの。数字4桁の暗証番号で守る。", s: [DIGI_SAFE, DIGI_SMA], r: "マイナンバーが入っているのはこちら。このシナリオの署名とログインでは使わない。", rel: ["card-mynum"] },
              ],
            },
            { id: "card-smart", l: "スマートカード", ly: "L2", r: "マイナンバーカードは、金色の端子で読む接触型と、電波で読む非接触型の両方を持つ。" },
            { id: "card-contact", l: "接触型の端子", t: false, ly: "L2", d: "IC カードの表の金色の端子。読み取り機の接点と触れて電力をもらい、データをやり取りする（ISO/IEC 7816）。", s: [ISO7816], r: "PC で使う接触型のカードリーダーはこちらで読む。スマホは端子ではなく NFC で読む。" },
            { id: "card-tamper", l: "耐タンパ性", ly: "L2", r: "秘密鍵は物理的に読み出せないチップの耐タンパ性で守る。不正に読み出そうとすると記録を消す仕組みもある。", rel: ["card-sca"] },
            { id: "card-sca", l: "サイドチャネル攻撃", ly: "L2", r: "計算の時間や消費電力から鍵を推し量る攻撃。チップはこれにも対策して作られる。" },
            { id: "card-cc", l: "ISO/IEC 15408", ly: "L2", r: "マイナンバーカードはこの規格（コモンクライテリア）の認証を受けることが技術的基準で決まっている。" },
          ],
        },
        {
          id: "card-jpki", l: "公的個人認証サービス", ly: "L7",
          r: "J-LIS が発行した電子証明書で、ネットの向こうの相手に「本人が作った」「本人がログインした」ことを示す。なりすまし・改ざん・送信の否認を防ぐ。",
          rel: ["jlis-ca", "gov-verifier"],
          c: [
            {
              id: "card-signcert", l: "署名用電子証明書", t: false, ly: "L7",
              d: "公的個人認証サービスの電子証明書の一つ。インターネットで送る電子文書が、本人が作って送ったものだと示すときに使う。氏名・住所・生年月日・性別（基本4情報）が記載される。",
              s: [SOUMU, JPKI_FAQ],
              r: "申請書への署名に使う。行政は証明書の基本4情報で、誰の申請かを知る。",
              rel: ["gov-sigverify"],
              c: [
                { id: "card-4info", l: "基本4情報", t: false, ly: "L7", v: "氏名・住所・生年月日・性別", d: "住民票に記載された氏名・住所・生年月日・性別の4つ。署名用電子証明書では X.509 の拡張領域（subjectAltName）に記録する。", s: [JPKI_CPS], r: "署名用電子証明書にだけ入る。引っ越しや結婚で住民票と食い違うと、署名用電子証明書は失効する。", rel: ["jlis-reason"] },
                { id: "card-rsa", l: "RSA暗号", ly: "L7", v: "2048ビット", r: "利用者の鍵ペアは RSA の 2048 ビット。秘密鍵はカードの中で作った署名にだけ使う。" },
              ],
            },
            {
              id: "card-authcert", l: "利用者証明用電子証明書", t: false, ly: "L7",
              d: "公的個人認証サービスの電子証明書の一つ。Web サイトやコンビニの端末にログインした人が本人だと示すときに使う。基本4情報は記載されない。",
              s: [SOUMU, JPKI_FAQ],
              r: "行政のサイトへのログインに使う。氏名も住所も入っていないので、引っ越しや結婚では失効しない。",
              rel: ["gov-chal"],
            },
            {
              id: "card-x509", l: "X.509", ly: "L7",
              r: "2つの電子証明書はどちらも X.509 の形。発行者（J-LIS の認証局）・シリアル番号・有効期間・公開鍵・発行者の署名が入る。",
              c: [
                { id: "card-serial", l: "シリアル番号", t: false, ly: "L7", d: "認証局が発行した証明書ごとに付ける、重ならない番号。失効の問い合わせや CRL では、発行者とこの番号で証明書を指す。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "行政は J-LIS にこの番号で「この証明書はまだ有効か」を問い合わせる。", rel: ["jlis-ocsp"] },
                { id: "card-validity", l: "有効期間", t: false, ly: "L7", v: "発行日から5回目の誕生日まで", d: "電子証明書を使ってよい期間。公的個人認証の電子証明書は、発行日から5回目の誕生日まで（カードの有効期間がそれより早ければその日まで）。", s: [JPKI_FAQ, SOUMU], r: "期限を過ぎた証明書の署名は受け付けられない。カード本体の期限より早く切れることが多いので、市区町村で更新する。", c: [
                  { id: "card-renew", l: "電子証明書の更新", t: false, ly: "L7", v: "期限の3か月前から", d: "有効期間が終わる前に、市区町村の窓口などで新しい電子証明書を発行してもらうこと。期限まで3か月未満で更新すると、次の期限は6回目の誕生日になる。", s: [JPKI_FAQ], r: "更新すると鍵ペアもシリアル番号も新しくなる。スマホ用電子証明書も設定し直す。" },
                ] },
              ],
            },
            { id: "card-keypair", l: "秘密鍵と公開鍵", ly: "L7", r: "2つの証明書それぞれに別の鍵ペアがある。秘密鍵はチップの中、公開鍵は証明書に入れて相手に渡す。" },
            { id: "card-auth", l: "真正性", ly: "L7", r: "J-LIS の署名が付いた証明書と、それに合う秘密鍵の署名で、申請が本人のものだと示す。" },
            { id: "card-ekyc", l: "eKYC", ly: "L7", r: "民間のサービスでも、口座を開くときの本人確認に署名用電子証明書を使うことがある（認定を受けた事業者）。" },
            { id: "card-mynum", l: "マイナンバー", ly: "L7", r: "12桁の個人番号は電子証明書には入っていない。オンラインの手続きは電子証明書で本人を確かめ、マイナンバーは使わない（番号は別の AP に入る）。" },
          ],
        },
        {
          id: "card-pin", l: "PIN", ly: "L7",
          r: "秘密鍵を使う前に、チップが暗証番号を照合する。カード（持っているもの）と暗証番号（知っていること）の2つがそろわないと署名できない。",
          rel: ["card-mfa"],
          c: [
            { id: "card-signpw", l: "署名用パスワード", t: false, ly: "L7", v: "英大文字と数字を混ぜた6〜16文字", d: "署名用電子証明書の秘密鍵を使うための暗証番号。英字（大文字）と数字をそれぞれ1文字以上含む6〜16文字。", s: [JPKI_PW, SOUMU], r: "申請書に署名するときに入れる。5回続けて間違えるとロックされる。" },
            { id: "card-authpin", l: "利用者証明用暗証番号", t: false, ly: "L7", v: "数字4桁", d: "利用者証明用電子証明書の秘密鍵を使うための4桁の数字の暗証番号。", s: [JPKI_PW, SOUMU], r: "ログインのときに入れる。3回続けて間違えるとロックされる。" },
            {
              id: "card-lock", l: "パスワードロック", t: false, ly: "L7", v: "署名用は5回・利用者証明用は3回",
              d: "暗証番号を決まった回数続けて間違えると、チップがその秘密鍵を使えなくすること。もう一方の暗証番号が分かればスマホのアプリやコンビニの端末で、分からなければ市区町村の窓口で初期化する。",
              s: [JPKI_PW],
              r: "カードを拾った人が暗証番号を総当たりで試せないようにする。数えるのはチップの中なので、スマホやアプリを替えても回数は戻らない。",
              c: [
                { id: "card-brute", l: "ブルートフォース攻撃", ly: "L7", r: "4桁なら1万通りしかないが、3回で止まるので総当たりは成り立たない。" },
                { id: "card-kiosk", l: "キオスク端末", t: false, ly: "L7", d: "コンビニなどに置かれた、マイナンバーカードを読み取れるマルチコピー機などの端末。", s: [JPKI_PW], r: "もう一方の暗証番号が分かれば、ここでロックした方を初期化できる。" },
              ],
            },
            { id: "card-mfa", l: "多要素認証", ly: "L7", r: "所持（カードの秘密鍵）と知識（暗証番号）の2要素を、1回の操作で満たす。" },
          ],
        },
      ],
    },
    {
      id: "phone", l: "スマホ", full: "利用者のスマホ（申請のアプリ）", zone: "home", col: 1, row: 1, icon: "device-mobile", t: false,
      v4: "192.168.1.20", v6: "2001:db8:1::20",
      d: "利用者が持つスマートフォン。家の Wi-Fi でインターネットにつながり、NFC でマイナンバーカードを読む。",
      s: [JPKI_NFC],
      r: "申請のアプリが動く。カードとは NFC で、行政のサーバーとは HTTPS で話す、両方の間の取り次ぎ役。秘密鍵は持たない。",
      c: [
        {
          id: "ph-wifi", l: "Wi-Fi", t: false, ly: "L2",
          d: "IEEE 802.11 の無線 LAN。アクセスポイントにつないで、家の LAN の一員になる。",
          s: [{ label: "IEEE 802.11 作業部会（無線 LAN）", href: "https://www.ieee802.org/11/" }],
          r: "家のルーターの無線 LAN につなぐ。",
          rel: ["rt-ap"],
          c: [
            { id: "ph-ssid", l: "SSID", ly: "L2", v: "home-example", r: "つなぐ無線 LAN の名前。" },
            { id: "ph-wpa3", l: "WPA3", ly: "L2", r: "電波を暗号化する。家の中の区間を守るだけで、行政までの中身は TLS で別に守る。", c: [
              { id: "ph-4way", l: "4ウェイハンドシェイク", ly: "L2", r: "スマホとアクセスポイントが、この接続だけの暗号の鍵を決める。" },
              { id: "ph-aes", l: "AES", ly: "L2", r: "決めた鍵で、無線のフレームの中身を AES で暗号化する。" },
            ] },
          ],
        },
        {
          id: "ph-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.20", v6: "2001:db8:1::20",
          r: "家の LAN につないだときにもらう。送るパケットの送信元に入る。",
          c: [
            { id: "ph-dhcp", l: "DHCP", ly: "L7", ip: 4, r: "ルーターの DHCP サーバーから 192.168.1.20 と、出口（192.168.1.1）と DNS サーバーのアドレスをもらう。", rel: ["rt-gw"] },
            { id: "ph-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.1.20", r: "家の中だけのアドレス。外へ出るときにルーターが NAPT で置き換える。", rel: ["rt-napt"] },
            { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "ルーターの RA で知ったプレフィックス 2001:db8:1::/64 から、自分でアドレスを作る。", rel: ["rt-gw"] },
            { id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::20", r: "IPv6 ではスマホ自身がインターネットで通じるアドレスを持ち、行政のサーバーまで書き換えなしで届く。" },
            { id: "ph-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.1.1 → 00:00:5E:00:53:01", r: "出口のルーター 192.168.1.1 の MAC アドレスを調べる。" },
            { id: "ph-nd", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では ICMPv6 の近隣探索で、ルーターの MAC アドレスを調べる。" },
          ],
        },
        {
          id: "ph-dns", l: "DNS", ly: "L7",
          r: "申請の窓口 shinsei.example.jp の IP アドレスを、プロバイダの DNS サーバーに調べてもらう。",
          rel: ["isp-resolver"],
          c: [
            { id: "ph-arec", l: "Aレコード", ly: "L7", ip: 4, v: "shinsei.example.jp → 192.0.2.80", r: "行政の入口（WAF とロードバランサー）の IPv4 アドレス。" },
            { id: "ph-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "shinsei.example.jp → 2001:db8:80::80", r: "行政の入口の IPv6 アドレス。" },
            { id: "ph-udp", l: "UDP", ly: "L4", v: "UDP 53", r: "DNS の問い合わせは UDP の 53 番で送る。" },
            { id: "ph-dnscache", l: "DNS キャッシュ", ly: "L7", r: "一度引いた答えを TTL の間覚え、次の申請では問い合わせを省く。" },
          ],
        },
        {
          id: "ph-https", l: "HTTPS", ly: "TLS",
          r: "申請データも署名も証明書も、TLS で暗号化して行政の入口まで運ぶ。",
          rel: ["waf-tlsterm"],
          c: [
            {
              id: "ph-tcp", l: "TCP", ly: "L4", v: "50000 → 443",
              r: "まず行政の入口の 443 番と接続を作る。",
              c: [
                { id: "ph-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK の3回で接続ができる。" },
                { id: "ph-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "スマホ側の 50000 番は OS が選んだ一時的な番号。", c: [{ id: "ph-wellknown", l: "ウェルノウンポート", ly: "L4", v: "443（HTTPS）", r: "宛先の 443 番は HTTPS の決まった番号。" }] },
                { id: "ph-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 443。IPv4 ではルーターが送信元ポートを書き換える。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
              ],
            },
            {
              id: "ph-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
              r: "1往復で鍵を決め、以後の HTTP をすべて暗号化する。",
              c: [
                { id: "ph-certverify", l: "サーバ証明書", ly: "TLS", v: "shinsei.example.jp", r: "相手が本物の shinsei.example.jp かを、ルート証明書までたどって確かめる。利用者の電子証明書とは別の、Web サーバーの証明書。", c: [{ id: "ph-rootcert", l: "ルート証明書", ly: "TLS", r: "OS に最初から入っている信頼の出発点。" }] },
                { id: "ph-sni", l: "SNI", t: false, ly: "TLS", v: "shinsei.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "入口はこの名前で shinsei.example.jp の証明書を選ぶ。" },
                { id: "ph-ecdh", l: "ECDH", ly: "TLS", r: "スマホと入口が公開値を交換し、それぞれが同じ鍵を計算する。", c: [{ id: "ph-pfs", l: "前方秘匿性", ly: "TLS", r: "接続ごとに使い捨ての鍵を作るので、後で入口の秘密鍵が漏れても、録っておいた通信は解けない。" }] },
                { id: "ph-aead", l: "AEAD", ly: "TLS", v: "AES-128-GCM", r: "暗号化と改ざんの検出を一度に行う。" },
                { id: "ph-hsts", l: "HSTS", ly: "TLS", r: "一度来たら以後は必ず HTTPS でつながせ、証明書のエラーを無視して進めなくする。" },
                { id: "ph-record", l: "TLSレコード", t: false, ly: "TLS", d: "TLS が運ぶデータの単位。5バイトのヘッダー（種類・版・長さ）の後ろに、暗号化した中身が続く。", s: [RFC(8446, "TLS 1.3")], r: "申請データと署名と証明書は、この中に暗号化して入る。", c: [{ id: "hdr-tls", hdr: "tls" }] },
              ],
            },
            {
              id: "ph-encap", l: "カプセル化", ly: "L3",
              r: "HTTP → TLS → TCP → IP → 無線 LAN のフレームの順に包んで送り出す。",
              c: [
                { id: "ph-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.20。家のルーターで 203.0.113.5 に書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "ph-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "証明書の付いた申請データは MTU より大きいので、いくつもの TCP セグメントに分けて運ぶ。" },
                { id: "ph-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::20 のまま、行政の入口まで届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
          ],
        },
        {
          id: "ph-app", l: "申請のアプリ", t: false, ly: "L7",
          d: "スマホで行政の手続きを申請するアプリ。マイナンバーカードを読む部品を持ち、カードに署名を頼み、申請データと一緒に送る。",
          s: [DIGI_SMA, JPKI_NFC],
          r: "画面で申請書を作り、カードをかざすよう案内し、暗証番号を受け取ってカードへ渡す。暗証番号も秘密鍵も保存しない。",
          c: [
            { id: "ph-reader", l: "ICカードリーダ", ly: "L2", r: "スマホの NFC がカードの読み取り機になる。カードを背中のアンテナの位置に当て続ける。", rel: ["card-nfc"], c: [{ id: "ph-bt", l: "Bluetooth", ly: "L2", r: "Windows の PC と Android のスマホを Bluetooth でつなぎ、スマホを PC のカードリーダーとして使うこともできる。" }] },
            {
              id: "ph-data", l: "申請データ", t: false, ly: "L7", v: "例：XML の申請書",
              d: "申請書の項目（手続きの種類・申請者が書き込んだ内容・添付ファイルなど）を、決まった形式で並べたデータ。",
              s: [XMLDSIG],
              r: "この中身に署名すると、送る途中で1文字でも変われば行政で分かる。",
              c: [
                { id: "ph-xml", l: "XML", ly: "L7", r: "申請書の形式の例。タグで項目を区切る。" },
                { id: "ph-base64", l: "Base64", t: false, ly: "L7", d: "バイナリのデータを、英数字と + / の64種類の文字で表す符号化の方式。", s: [RFC(4648, "Base16・Base32・Base64")], r: "署名の値（256 バイト）や証明書は、Base64 の文字にして XML に入れる。" },
                { id: "ph-xmldsig", l: "XML署名", t: false, ly: "L7", d: "XML 文書（またはその一部）のハッシュ値と署名の値、使った鍵の情報（証明書）を、Signature という要素にまとめて XML の中に入れる形式。", s: [XMLDSIG], r: "カードが返した署名と署名用電子証明書を、申請書の XML に一緒に入れる。" },
              ],
            },
            { id: "ph-cookie", l: "cookie", ly: "L7", v: "Cookie: sid=…", r: "ログインのあと、行政が渡したセッション ID を以後の要求に付けて送る。", rel: ["gov-session"] },
            { id: "ph-hash", l: "ハッシュ関数", ly: "L7", r: "長い申請データを短い値にまとめ、それをカードに渡して署名してもらう。NFC で運ぶのは短い値だけで済む。", c: [{ id: "ph-sha", l: "SHA-256", ly: "L7", v: "32バイト", r: "申請データのハッシュ値を作る。" }] },
            { id: "ph-sig", l: "デジタル署名", ly: "L7", r: "ハッシュ値をカードの秘密鍵で署名したもの。行政は証明書の公開鍵で確かめる。", rel: ["gov-sigverify"], c: [{ id: "ph-nonrep", l: "否認防止", ly: "L7", r: "秘密鍵は本人のカードの中にしかないので、後から「自分は申請していない」と言えない。" }] },
          ],
        },
        {
          id: "ph-smacert", l: "スマホ用電子証明書", t: false, ly: "L7",
          d: "マイナンバーカードの電子証明書と同じ働きをする電子証明書を、スマートフォンの中の安全な領域に入れて使うもの。発行にはカードが要り、カードの証明書とは別の鍵ペア。",
          s: [DIGI_SMA, JPKI_CPS],
          r: "入れておけば、次からはカードをかざさずにスマホだけで申請できる。秘密鍵はスマホの安全な領域の耐タンパ性で守る。",
          c: [
            { id: "ph-se", l: "セキュアエレメント", ly: "L7", r: "秘密鍵をしまう、OS からも取り出せない領域。署名の計算もこの中で行う。" },
            { id: "ph-bio", l: "生体認証", ly: "L7", r: "iPhone のマイナンバーカードでは、暗証番号の代わりに顔や指紋で本人を確かめて秘密鍵を使う。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "家の Wi-Fi ルーター", zone: "home", col: 2, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。無線 LAN のアクセスポイント・DHCP サーバー・NAPT を1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "スマホの出口。IPv4 では送信元を書き換えてプロバイダへ出す。",
      c: [
        { id: "rt-ap", l: "無線LANアクセスポイント", ly: "L2", r: "スマホの電波を受け、有線の LAN とつなぐ。", rel: ["ph-wifi"] },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "192.168.1.2〜192.168.1.254 を貸す", r: "スマホに 192.168.1.20 と、出口と DNS サーバーのアドレスを貸し出す。", rel: ["ph-dhcp"] },
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "スマホから見た出口。IPv6 では RA でプレフィックスと自分の場所を知らせる。", rel: ["ph-dhcp", "ph-slaac"] },
        { id: "rt-ra", l: "RA", tc: ["ccna"], ly: "L3", ip: 6, v: "2001:db8:1::/64", r: "ルーターが LAN にプレフィックスを知らせる。スマホはこれを見て SLAAC でアドレスを作る。", rel: ["ph-slaac"] },
        { id: "rt-spi", l: "ステートフルインスペクション", ly: "L4", r: "中から始めた通信の戻りだけを通し、外から始まる接続は止める。IPv6 では NAPT がない分、これで家の中を守る。" },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.20:50000 ⇔ 203.0.113.5:61001", r: "送信元のアドレスとポート番号を書き換え、対応を表に覚えて、戻りのパケットの宛先を元に戻す。" },
        { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを1台通るごとに1減る。0 になったら捨てる。", c: [{ id: "rt-hop", l: "ホップリミット", ly: "L3", ip: 6, v: "64 → 63", r: "IPv6 で TTL にあたる欄。同じように1台ごとに1減る。" }] },
      ],
    },

    /* ---------------- プロバイダ ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家から届いたパケットを、インターネットの別のネットワークへ送り出す。",
      c: [
        { id: "isp-ipoe", l: "IPoE", ly: "L2", r: "家の回線は IPoE でつなぐ例。IPv4 も IPv6 も同じ回線で流れる。" },
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.5", v6: "2001:db8:1::/64", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "IPv4 は1つのアドレス、IPv6 は家の LAN 全体のプレフィックスをもらう。" },
        { id: "isp-dual", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方を通す。スマホは相手に AAAA レコードがあれば IPv6 を先に使う。" },
        { id: "isp-resolver", l: "フルサービスリゾルバー", ly: "L7", v4: "198.51.100.53", v6: "2001:db8:53::53", r: "スマホに代わって shinsei.example.jp を調べ、答えを返す。", c: [{ id: "isp-dnssec", l: "DNSSEC", ly: "L7", r: "答えの署名を確かめ、偽の答えを見抜く。偽のサイトに誘われても、TLS の証明書の確認でも止まる。" }] },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "東京の IX で、行政のデータセンターの AS へパケットを送る。",
      c: [
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダと行政のデータセンターはそれぞれ別の AS。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "63 → 55 あたり", r: "ルーターを通るたびに1減る（IPv6 ではホップリミット）。" },
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "プロバイダと行政のデータセンターの AS は東京の IX でつながる。" },
        { id: "core-cable", l: "海底ケーブル", t: false, ly: "L2", v: "八重瀬町〜宮崎", d: "海の底に敷いた光ファイバーの通信回線。沖縄と九州の間は複数のルートで結ばれている。", s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }], r: "那覇から本土へは、このケーブルを光の信号で通る。" },
      ],
    },

    /* ---------------- 行政のデータセンター ---------------- */
    {
      id: "waf", l: "WAF／LB", full: "WAF とロードバランサー（行政の入口）", zone: "dmz", col: 0, row: 1, icon: "shield-check", t: false,
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      d: "行政の Web の入口。TLS を終端して中身を検査し、攻撃を止めてから、内部のサーバーへ振り分ける。",
      s: [RFC(8446, "TLS 1.3")],
      r: "shinsei.example.jp の IP アドレスはここ。スマホとの TLS はここで終わり、内部の申請のサーバーとは別の接続を作る。",
      c: [
        { id: "waf-tlsterm", l: "TLS の終端", t: false, ly: "TLS", d: "クライアントとの TLS の接続を、サーバーの手前の機器（ロードバランサーやリバースプロキシ）で終わらせて復号すること。", s: [RFC(8446, "TLS 1.3")], r: "スマホとの TLS を解き、中身を検査してから内部へ送る。申請データの署名は TLS とは別なので、ここを越えても残る。", rel: ["ph-tls"], c: [{ id: "waf-cert", l: "サーバ証明書", ly: "TLS", v: "SAN = shinsei.example.jp", r: "入口の Web サーバーの証明書。J-LIS ではなく、ふつうの Web の認証局が出す。" }] },
        { id: "waf-waf", l: "WAF", ly: "L7", r: "申請データの形を見て、攻撃に使われる書き方を止める。" },
        { id: "waf-lb", l: "ロードバランサ", ly: "L4", r: "内部の複数の申請のサーバーに振り分ける。" },
        { id: "waf-rproxy", l: "リバースプロキシ", ly: "L7", r: "利用者からはこれが行政のサーバーに見える。内部のサーバーのアドレスは外に出さない。" },
        { id: "waf-xff", l: "X-Forwarded-For", t: false, ly: "L7", v: "X-Forwarded-For: 203.0.113.5", d: "プロキシやロードバランサーが、元の送信元の IP アドレスを内部のサーバーに伝えるための HTTP ヘッダー。標準の形は Forwarded ヘッダー。", s: [RFC(7239, "Forwarded ヘッダー")], r: "内部のサーバーから見た送信元は入口になるので、元のアドレスはこのヘッダーで伝える。" },
        { id: "waf-ddos", l: "DDoS攻撃", ly: "L4", r: "申請の締め切り前に大量の通信で入口をあふれさせる攻撃。上流の対策サービスと組み合わせて守る。" },
        { id: "waf-rate", l: "レート制限", ly: "L7", r: "同じ送信元からのログインの試行を一定の回数までに抑える。" },
      ],
    },
    {
      id: "gov", l: "申請のサーバー", full: "行政の電子申請のサーバー（署名検証者）", zone: "inner", col: 0, row: 1, icon: "building-bank", t: false,
      v: "172.16.10.10（内部は IPv4 だけ）",
      d: "行政の手続きをオンラインで受け付けるサーバー。届いた署名と電子証明書を確かめ、J-LIS に証明書の失効を問い合わせてから申請を受け付ける。",
      s: [JPKI_CPS, DIGI_OCSP],
      r: "ログインでは利用者証明用、申請では署名用の電子証明書を確かめる。マイナンバーは使わない。",
      c: [
        {
          id: "gov-verifier", l: "署名検証者", t: false, ly: "L7",
          d: "公的個人認証サービスで、利用者が送った電子署名を確かめ、J-LIS から電子証明書の失効情報の提供を受ける者。行政機関などのほか、主務大臣の認定を受けた民間の事業者もなれる。",
          s: [JPKI_CPS, DIGI_OCSP],
          r: "この行政のサーバーが署名検証者。失効情報は誰でも見られるものではなく、署名検証者などに限って提供される。",
          rel: ["jlis-ocsp"],
          c: [
            { id: "gov-pki", l: "PKI", ly: "L7", r: "J-LIS の認証局を信頼の出発点に、証明書の発行・確認・失効をまとめて扱う仕組み。" },
            { id: "gov-anchor", l: "トラストアンカー", ly: "L7", v: "署名用 CA の自己署名証明書", r: "J-LIS が公開する認証局の自己署名証明書を、あらかじめ信頼して置いておく。利用者の証明書の発行者の署名をここまでたどる。", rel: ["jlis-ca"] },
            { id: "gov-egov", l: "e-Gov", ly: "L7", r: "国の行政手続きの電子申請の窓口。マイナンバーカードの署名で申請できる手続きがある。" },
            { id: "gov-line", l: "専用線", ly: "L2", r: "J-LIS への問い合わせは、インターネットとは別の専用の回線で運ぶ例（仮の例）。" },
          ],
        },
        {
          id: "gov-chal", l: "チャレンジレスポンス認証", ly: "L7", v: "32バイトの乱数",
          r: "ログインのたびに新しい乱数を出し、利用者証明用の秘密鍵で署名させる。盗み見た答えを後から送り直しても通らない。",
          rel: ["card-authcert"],
          c: [
            { id: "gov-nonce", l: "ナンス", t: false, ly: "L7", d: "一度だけ使う値（number used once）。毎回新しい乱数を混ぜることで、古いメッセージの使い回し（リプレイ）を見破る。OCSP の問い合わせにも nonce の拡張がある。", s: [RFC(6960, "OCSP")], r: "1回きりの乱数。セッションに覚え、答えに同じ値が署名されているかを見る。" },
            { id: "gov-replay", l: "リプレイ攻撃", ly: "L7", r: "チャレンジは1回使ったら消すので、録っておいた署名を送り直しても通らない。" },
            { id: "gov-entity", l: "エンティティ認証", ly: "L7", r: "相手が主張どおりの本人かを確かめること。行政は利用者証明用の署名で、スマホは TLS の証明書で相手を確かめる。" },
            { id: "gov-portal", l: "マイナポータル", ly: "L7", r: "国のオンラインサービス。ログインに利用者証明用電子証明書を使う代表的な例。" },
            { id: "gov-session", l: "セッションID", ly: "L7", v: "Set-Cookie: sid=…; Secure; HttpOnly", r: "ログインが通ると発行し、以後の画面はこれで同じ利用者と分かる。", rel: ["ph-cookie"], c: [{ id: "gov-secure", l: "cookieのSecure属性", ly: "L7", r: "HTTPS のときだけセッション ID を送らせ、平文で漏れないようにする。" }] },
          ],
        },
        {
          id: "gov-sigverify", l: "署名の検証", t: false, ly: "L7",
          d: "受け手が、署名者の電子証明書の公開鍵で署名の値を確かめ、届いたデータのハッシュ値と一致するかを見ること。あわせて証明書の発行者の署名・有効期間・失効していないかを確かめる。",
          s: [RFC(5280, "X.509 の証明書と CRL"), RFC(8017, "PKCS #1（RSA）")],
          r: "どれか1つでも合わなければ申請を受け付けない。",
          rel: ["ph-sig", "card-signcert"],
          c: [
            { id: "gov-pubkey", l: "公開鍵暗号方式", ly: "L7", r: "署名はカードの秘密鍵で作り、証明書の公開鍵で確かめる。公開鍵は誰に見せてもよい。" },
            { id: "gov-pkcs1", l: "PKCS #1", t: false, ly: "L7", v: "RSA 2048 ビット・SHA-256", d: "RSA 暗号の使い方を決めた規格。署名の前にハッシュ値をどう並べ、どう詰め物（パディング）をするかを定める。", s: [RFC(8017, "PKCS #1（RSA）")], r: "公開鍵で署名の値を戻し、中のハッシュ値が申請データから計算した値と同じかを比べる。" },
            { id: "gov-integrity", l: "完全性", ly: "L7", r: "ハッシュ値が合えば、申請データは署名のあと1文字も変わっていない。" },
            { id: "gov-c14n", l: "XML の正規化", t: false, ly: "L7", d: "空白や属性の並び順など、意味の変わらない書き方の違いをそろえてから XML のハッシュ値を計算する手順（Canonicalization）。", s: [XMLDSIG], r: "受け手も同じ正規化をしてからハッシュ値を比べるので、改行の違いだけで署名が合わなくなることを防ぐ。" },
            { id: "gov-gpki", l: "GPKI", t: "GPKI・BCA", ly: "L7", r: "J-LIS の認証局は政府認証基盤のブリッジ認証局と相互認証していて、行政の側の証明書とも信頼をつなげる。" },
          ],
        },
        { id: "gov-revcheck", l: "失効の確認", t: false, ly: "L7", d: "電子証明書が有効期間の中でも、失効させられていないかを認証局の情報で確かめること。OCSP で1件ずつ問い合わせるか、CRL の一覧と照らし合わせる。", s: [RFC(6960, "OCSP"), RFC(5280, "X.509 の証明書と CRL")], r: "引っ越しで失効した署名用電子証明書や、紛失の届け出があったカードの署名をここで止める。", rel: ["jlis-ocsp", "jlis-crl"] },
      ],
    },

    /* ---------------- J-LIS ---------------- */
    {
      id: "jlis", l: "J-LIS", full: "J-LIS の認証局（失効情報の提供）", zone: "jlisz", col: 0, row: 1, icon: "certificate", t: false,
      v: "10.20.0.10（専用の回線の中の例）",
      d: "地方公共団体情報システム機構。公的個人認証サービスの認証局を運営し、電子証明書を発行し、署名検証者に失効情報を提供する。",
      s: [JPKI_CPS, DIGI_OCSP],
      r: "行政のサーバーから「このシリアル番号の証明書は有効か」と問い合わせを受け、署名した答えを返す。",
      c: [
        {
          id: "jlis-ca", l: "認証局", ly: "L7",
          r: "署名用と利用者証明用で別の認証局がある。秘密鍵は HSM の中で守り、利用者の証明書に署名する。",
          c: [
            { id: "jlis-signca", l: "署名用認証局", t: false, ly: "L7", d: "J-LIS が運営する、署名用電子証明書を発行し、その失効情報を記録・提供する認証局。", s: [JPKI_CPS, JPKI_CA], r: "申請書の署名に使う証明書の発行者。行政は OCSP でここに問い合わせる。" },
            { id: "jlis-authca", l: "利用者証明用認証局", t: false, ly: "L7", d: "J-LIS が運営する、利用者証明用電子証明書を発行し、その失効情報を記録・提供する認証局。", s: [{ label: "公的個人認証サービス ポータル「認証局の運営」", href: "https://www.jpki.go.jp/ca/index.html" }], r: "ログインに使う証明書の発行者。署名用とは別の鍵と別の失効情報を持つ。" },
            { id: "jlis-selfsign", l: "自己署名証明書", t: false, ly: "L7", d: "発行者と持ち主が同じで、自分の秘密鍵で自分の公開鍵に署名した証明書。ルート認証局の証明書はこの形で、信頼の出発点になる。", s: [RFC(5280, "X.509 の証明書と CRL"), JPKI_CA], r: "認証局が自分の鍵で署名した証明書。J-LIS はポータルで公開し、指紋（フィンガープリント）も載せる。" },
            { id: "jlis-ra", l: "登録局", ly: "L7", r: "市区町村長が登録局の役をし、窓口で本人を確かめ、鍵ペアと証明書をカードに安全に入れて渡す。失効の申請もここで受ける。" },
            { id: "jlis-hsm", l: "HSM", ly: "L7", r: "認証局の秘密鍵をしまう耐タンパな装置。鍵が漏れれば全部の証明書が信用できなくなる。" },
            { id: "jlis-reason", l: "失効の事由", t: false, ly: "L7", v: "住民票の基本4情報の修正・利用の取りやめ・紛失の届け出など", d: "電子証明書を有効期間の途中で使えなくする理由。署名用電子証明書は、住民票の基本4情報が修正されたとき、利用をやめる申請、鍵の漏えいやカードが使えなくなった届け出のときなどに失効する。", s: [JPKI_CPS, JPKI_FAQ], r: "市区町村で転入届を出すと署名用電子証明書が失効し、J-LIS の失効情報に載る。利用者証明用は引っ越しでは失効しない。" },
          ],
        },
        {
          id: "jlis-ocsp", l: "OCSP", ly: "L7",
          r: "署名検証者から1件ずつの問い合わせを受け、有効・失効・不明の別と、失効なら事由を答える。24時間365日（保守を除く）。",
          rel: ["gov-revcheck"],
          c: [
            { id: "jlis-responder", l: "OCSPレスポンダ", t: false, ly: "L7", v: "good／revoked／unknown", d: "OCSP の問い合わせに答えるサーバー。答えは自分の鍵で署名し、受け手はその署名で答えが本物かを確かめる。", s: [RFC(6960, "OCSP")], r: "答えに署名があるので、途中で「有効」に書き換えられても行政で分かる。", c: [{ id: "hdr-ocsp", hdr: "ocsp" }] },
          ],
        },
        {
          id: "jlis-crl", l: "CRL", ly: "L7", v: "24時間ごとに発行（有効期間72時間）",
          r: "失効した証明書のシリアル番号の一覧。署名検証者は1日1回まとめて受け取り、手元で照らし合わせることもできる。",
          rel: ["gov-revcheck"],
          c: [{ id: "jlis-ldap", l: "LDAP", ly: "L7", r: "J-LIS は CRL を LDAP（v3）で提供する。一覧の取り出しは署名検証者などに限られる。" }],
        },
      ],
    },
  ],
  links: [
    ["card", "phone"], ["phone", "rt"], ["rt", "isprt"], ["isprt", "core"], ["core", "waf"], ["waf", "gov"], ["gov", "jlis"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { ip: 4, t: "那覇の家でスマホを Wi-Fi につなぐ。WPA3 の4ウェイハンドシェイクで鍵を決め、ルーターの DHCP サーバーから 192.168.1.20 をもらう。", path: ["phone", "rt", "phone"], on: ["ph-wifi", "ph-ssid", "ph-wpa3", "ph-4way", "rt-ap", "ph-addr", "ph-dhcp", "ph-private", "rt-gw", "rt-dhcpd", "ph-arp", "ph-aes"] },
    /* 1 */ { ip: 6, t: "那覇の家でスマホを Wi-Fi につなぐ。WPA3 で鍵を決め、ルーターの RA でプレフィックス 2001:db8:1::/64 を知り、SLAAC で 2001:db8:1::20 を作る。", path: ["phone", "rt", "phone"], on: ["ph-wifi", "ph-ssid", "ph-wpa3", "ph-4way", "rt-ap", "ph-addr", "ph-slaac", "ph-gua", "rt-gw", "rt-ra", "ph-nd", "ph-aes"] },
    /* 2 */ { ip: 4, t: "申請のアプリを開く。プロバイダのフルサービスリゾルバーに A レコードを問い合わせ、shinsei.example.jp が 192.0.2.80 だと知る。", path: ["phone", "rt", "isprt", "rt", "phone"], on: ["ph-app", "ph-dns", "ph-arec", "ph-udp", "ph-dnscache", "isp-resolver", "isp-dnssec", "isp-ipoe", "isp-assign", "isp-dual"] },
    /* 3 */ { ip: 6, t: "申請のアプリを開く。プロバイダのフルサービスリゾルバーに AAAA レコードを問い合わせ、shinsei.example.jp が 2001:db8:80::80 だと知る。", path: ["phone", "rt", "isprt", "rt", "phone"], on: ["ph-app", "ph-dns", "ph-aaaa", "ph-udp", "ph-dnscache", "isp-resolver", "isp-dnssec", "isp-ipoe", "isp-assign", "isp-dual"] },
    /* 4 */ { ip: 4, t: "行政の入口の 443 番へ TCP の SYN を送る。家のルーターが NAPT で送信元を 203.0.113.5:61001 に書き換え、海底ケーブルを通って東京の IX へ。", path: ["phone", "rt", "isprt", "core", "waf"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:14", sip: "192.168.1.20", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443", "無線": "Wi-Fi（WPA3 で暗号化）", note: "宛先 MAC は出口のルーター。電波の区間は WPA3 で暗号化される。" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "61001", dport: "443", note: "NAPT で送信元のアドレスとポートが書き換わり、MAC が付け替わって TTL が1減る。" },
      { seg: ["core", "waf"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "55", sport: "61001", dport: "443", note: "那覇から東京まで、途中のルーターの数だけ TTL が減っている。" },
    ], on: ["ph-https", "ph-tcp", "ph-3way", "ph-port", "ph-wellknown", "ph-tcphdr", "ph-encap", "ph-ip4hdr", "rt-napt", "rt-ttl", "core-as", "core-ttl", "core-ix", "core-cable"] },
    /* 5 */ { ip: 6, t: "行政の入口の 443 番へ TCP の SYN を送る。IPv6 は送信元 2001:db8:1::20 のまま、海底ケーブルを通って東京の IX へ。", path: ["phone", "rt", "isprt", "core", "waf"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:14", sip: "2001:db8:1::20", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443", "無線": "Wi-Fi（WPA3 で暗号化）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::20", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "443", note: "IPv6 は NAPT をしない。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "waf"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "2001:db8:1::20", dip: "2001:db8:80::80", ttl: "55", sport: "50000", dport: "443", note: "ホップリミットは途中のルーターの数だけ減っている。" },
    ], on: ["ph-https", "ph-tcp", "ph-3way", "ph-port", "ph-wellknown", "ph-tcphdr", "ph-encap", "ph-ip6hdr", "rt-hop", "rt-spi", "core-as", "core-ttl", "core-ix", "core-cable"] },
    /* 6 */ { t: "TLS 1.3 で暗号化の約束をする。入口が出した shinsei.example.jp のサーバー証明書をルート証明書までたどって確かめ、ECDH で鍵を決める。", path: ["phone", "rt", "isprt", "core", "waf", "core", "isprt", "rt", "phone"], on: ["ph-tls", "ph-sni", "ph-certverify", "ph-rootcert", "ph-ecdh", "ph-pfs", "ph-aead", "ph-hsts", "ph-record", "waf-tlsterm", "waf-cert", "waf-rproxy"] },
    /* 7 */ { t: "「マイナンバーカードでログイン」を押す。入口が要求を検査して申請のサーバーへ渡し、サーバーは1回きりの乱数（チャレンジ）を作ってセッションに覚え、スマホへ返す。", path: ["phone", "rt", "isprt", "core", "waf", "gov", "waf", "core", "isprt", "rt", "phone"], on: ["gov-chal", "gov-nonce", "gov-portal", "waf-waf", "waf-lb", "waf-rate", "waf-ddos"] },
    /* 8 */ { t: "アプリの案内でカードをスマホの背中に当てる。スマホの電波でカードのチップが動き出し、NFC（Type B）でつながる。アプリは APDU で公的個人認証の AP を選ぶ。", path: ["phone", "card", "phone"], pk: [
      { seg: ["phone", "card"], "無線": "NFC 13.56MHz（ISO/IEC 14443 Type B）", "APDU": "SELECT FILE（公的個人認証の AP）", note: "IP も MAC もない区間。スマホが読み取り機になり、カードは電波から電力をもらう。" },
      { seg: ["card", "phone"], "無線": "NFC 13.56MHz（ISO/IEC 14443 Type B）", "APDU": "応答 SW=9000（正常）" },
    ], on: ["card", "card-chip", "card-smart", "card-nfc", "card-typeb", "card-apdu", "card-ap", "ph-reader", "card-jpki", "card-contact", "ph-bt"] },
    /* 9 */ { t: "利用者証明用暗証番号（数字4桁）を入れる。アプリは VERIFY のコマンドでカードへ渡し、チップの中で照合する。間違えるたびにチップが回数を数える。", path: ["phone", "card", "phone"], pk: [
      { seg: ["phone", "card"], "無線": "NFC 13.56MHz（ISO/IEC 14443 Type B）", "APDU": "VERIFY（利用者証明用暗証番号）", note: "暗証番号はスマホからカードへ渡るだけで、行政へは送らない。" },
      { seg: ["card", "phone"], "無線": "NFC 13.56MHz（ISO/IEC 14443 Type B）", "APDU": "応答 SW=9000（照合できた）" },
    ], on: ["card-pin", "card-authpin", "card-lock", "card-mfa", "card-brute", "card-kiosk"] },
    /* 10 */ { t: "アプリがチャレンジを渡すと、カードは利用者証明用の秘密鍵でチップの中で署名して返す。アプリは続けて利用者証明用電子証明書を読み出す。秘密鍵は出てこない。", path: ["phone", "card", "phone"], on: ["card-authcert", "card-keypair", "card-rsa", "card-tamper", "card-sca", "card-cc", "card-x509"] },
    /* 11 */ { t: "署名と利用者証明用電子証明書をログインの要求に入れて送る。入口が TLS を解いて検査し、申請のサーバーへ新しい接続で渡す。", path: ["phone", "rt", "isprt", "core", "waf", "gov"], on: ["gov-chal", "card-authcert", "waf-tlsterm", "waf-waf", "waf-xff", "ph-base64"] },
    /* 12 */ { t: "申請のサーバーは証明書の公開鍵で署名を確かめ、中のチャレンジが覚えた乱数と同じかを見る。J-LIS の利用者証明用の認証局に OCSP で失効を問い合わせ、good なのでログインを通しセッション ID を返す。", path: ["gov", "jlis", "gov", "waf", "core", "isprt", "rt", "phone"], on: ["gov-sigverify", "gov-pubkey", "gov-revcheck", "jlis-ocsp", "jlis-responder", "jlis-authca", "gov-replay", "gov-entity", "gov-session", "gov-secure", "ph-cookie", "card-serial"] },
    /* 13 */ { t: "利用者が画面で申請書を書く。アプリは申請データ（XML）を作り、SHA-256 でハッシュ値にまとめる。", path: ["phone"], on: ["ph-data", "ph-xml", "ph-hash", "ph-sha"] },
    /* 14 */ { t: "もう一度カードを当て、署名用パスワード（英大文字と数字の6〜16文字）を入れる。5回続けて間違えるとロックされる。", path: ["phone", "card", "phone"], on: ["card-signpw", "card-lock", "card-pin", "card-nfc"] },
    /* 15 */ { t: "照合が通ると、アプリはハッシュ値をカードに渡す。カードは署名用の秘密鍵（RSA 2048 ビット）でチップの中で署名し、署名の値だけを返す。続けて署名用電子証明書を読む。", path: ["phone", "card", "phone"], pk: [
      { seg: ["phone", "card"], "無線": "NFC 13.56MHz（ISO/IEC 14443 Type B）", "APDU": "署名の計算（ハッシュ値 32 バイトを渡す）", note: "渡すのは申請データのハッシュ値だけ。申請書そのものはカードへ送らない。" },
      { seg: ["card", "phone"], "無線": "NFC 13.56MHz（ISO/IEC 14443 Type B）", "APDU": "応答 署名の値 256 バイト・SW=9000", note: "RSA 2048 ビットの署名は 256 バイト。秘密鍵はチップから出ない。" },
    ], on: ["card-signcert", "card-rsa", "card-tamper", "ph-sig", "card-x509", "card-validity"] },
    /* 16 */ { t: "読み出した署名用電子証明書には基本4情報が入るが、マイナンバーは入っていない。アプリは署名と証明書を XML 署名の形で申請書に入れる。", path: ["phone"], on: ["card-4info", "card-mynum", "card-kenmen", "ph-xmldsig", "ph-base64", "ph-data"] },
    /* 17 */ { t: "申請データ・署名・署名用電子証明書を HTTPS で東京の行政へ送る。入口が TLS を解いて検査し、内部の申請のサーバーへ新しい接続で渡す。", path: ["phone", "rt", "isprt", "core", "waf", "gov"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:14", sip: ["192.168.1.20", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "64", sport: "50002", dport: "443", "中身": "POST /apply（申請書の XML・署名・証明書、TLS で暗号化）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "63", sport: ["61002", "50002"], dport: "443", "中身": "POST /apply（TLS で暗号化）", note: "IPv4 では NAPT が送信元を書き換える。IPv6 はそのまま。" },
      { seg: ["waf", "gov"], dmac: "00:00:5E:00:53:82", smac: "00:00:5E:00:53:81", sip: "172.16.10.5", dip: "172.16.10.10", ttl: "64", sport: "51002", dport: "8443", "X-Forwarded-For": ["203.0.113.5", "2001:db8:1::20"], "中身": "POST /apply（申請書の XML・署名・証明書）", note: "入口が TLS を終えて新しい接続を作る。アドレス・ポート・TTL が全部変わっても、申請書の中の署名はそのまま残る。" },
    ], on: ["ph-https", "ph-tls", "ph-record", "ph-mtu", "waf-tlsterm", "waf-waf", "waf-lb", "waf-xff", "rt-napt", "gov-egov"] },
    /* 18 */ { t: "申請のサーバーが署名を確かめる。証明書の発行者の署名をトラストアンカーまでたどり、有効期間の中かを見て、公開鍵で戻したハッシュ値と申請データから計算した値を比べる。", path: ["gov"], on: ["gov-sigverify", "gov-verifier", "gov-pki", "gov-anchor", "gov-pubkey", "gov-pkcs1", "gov-c14n", "gov-integrity", "gov-gpki", "jlis-selfsign", "card-validity", "card-auth"] },
    /* 19 */ { t: "署名検証者として、J-LIS の OCSP レスポンダに署名用電子証明書の発行者とシリアル番号で失効を問い合わせる。答えは good で、J-LIS の署名付き。", path: ["gov", "jlis", "gov"], pk: [
      { seg: ["gov", "jlis"], dmac: "00:00:5E:00:53:90", smac: "00:00:5E:00:53:83", sip: "10.20.1.10", dip: "10.20.0.10", ttl: "64", sport: "52010", dport: "80", "中身": "OCSPRequest（発行者の名前と鍵のハッシュ値・シリアル番号・ナンス）", note: "専用の回線の中の例。OCSP の答えは J-LIS が署名するので、運ぶ道が HTTP でも書き換えは分かる。" },
      { seg: ["jlis", "gov"], dmac: "00:00:5E:00:53:83", smac: "00:00:5E:00:53:90", sip: "10.20.0.10", dip: "10.20.1.10", ttl: "64", sport: "80", dport: "52010", "中身": "OCSPResponse（certStatus=good・thisUpdate・J-LIS の署名）" },
    ], on: ["gov-revcheck", "gov-line", "jlis-ocsp", "jlis-responder", "jlis-ca", "jlis-signca", "jlis-hsm", "card-serial"] },
    /* 20 */ { t: "すべて通ったので申請を受け付け、受付の番号をスマホへ返す。行政は基本4情報で申請者を知り、マイナンバーは使っていない。", path: ["gov", "waf", "core", "isprt", "rt", "phone"], pk: [
      { seg: ["gov", "waf"], dmac: "00:00:5E:00:53:81", smac: "00:00:5E:00:53:82", sip: "172.16.10.10", dip: "172.16.10.5", ttl: "64", sport: "8443", dport: "51002", "中身": "201 Created（受付の番号）" },
      { seg: ["waf", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:80", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61002", "50002"], "中身": "201 Created（TLS で暗号化）", note: "入口がスマホとの接続に載せ替えて返す。送信元は行政の入口のアドレスに戻る。" },
      { seg: ["rt", "phone"], dmac: "00:00:5E:00:53:14", smac: "00:00:5E:00:53:01", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["192.168.1.20", "2001:db8:1::20"], ttl: "55", sport: "443", dport: "50002", note: "IPv4 ではルーターが変換表を見て、宛先を 192.168.1.20:50002 に戻す。" },
    ], on: ["gov-session", "card-mynum", "card-4info", "ph-nonrep"] },
    /* 21 */ { t: "（別のやり方）問い合わせが多い署名検証者は、J-LIS が24時間ごとに出す CRL を LDAP で受け取り、手元の一覧でシリアル番号を照らし合わせてもよい。", path: ["gov", "jlis", "gov"], on: ["jlis-crl", "jlis-ldap", "gov-revcheck", "card-serial"] },
    /* 22 */ { t: "（次から）スマホ用電子証明書を入れておくと、カードをかざさずに、スマホのセキュアエレメントの秘密鍵で同じように署名できる。iPhone では暗証番号の代わりに顔や指紋を使う。", path: ["phone"], on: ["ph-smacert", "ph-se", "ph-bio", "card-ekyc"] },
    /* 23 */ { t: "（その後）電子証明書は発行から5回目の誕生日で切れるので、市区町村で更新する。引っ越すと署名用は失効するが、利用者証明用はそのまま使える。", path: ["card"], on: ["card-validity", "card-renew", "jlis-reason", "jlis-ra", "card-4info", "card-authcert"] },
  ],

  /* 障害モード。after は steps の先頭から何個をそのまま使うか */
  faults: [
    {
      id: "nfc-fail", l: "カードを NFC で読み取れない",
      after: 8,
      at: "card",
      steps: [
        { t: "カードを当てたが、スマホの読み取りのアンテナの位置からずれている。電力が足りずチップが動かないか、途中で離れて APDU の応答が返らない。", path: ["phone", "card"], on: ["card-nfc", "card-typeb", "ph-reader", "card-apdu"] },
        { t: "アプリは何度か読み直すが、カードを見つけられない。暗証番号の照合にも署名にも進まず、行政へは何も届かない。", path: ["phone"], on: ["ph-app", "ph-reader"] },
        { t: "画面に「マイナンバーカードを読み取れませんでした。カードの位置を確かめてください」と出る。", path: ["phone"], on: ["ph-app"] },
      ],
      check: "スマホの NFC が有効か、機種が J-LIS の「マイナンバーカード対応NFCスマートフォン」一覧にあるかを確かめる。金属のケースを外し、アンテナの位置（Android は背面の印、iPhone は上の方）にカードを当てたまま動かさない。",
    },
    {
      id: "pw-lock", l: "署名用パスワードを5回続けて間違えてロック",
      after: 14,
      at: "card",
      steps: [
        { t: "署名用パスワードを思い違いのまま入れる。チップが照合に失敗し、残りの回数を応答で返す（例：SW=63C4）。", path: ["phone", "card", "phone"], on: ["card-signpw", "card-pin", "card-apdu"] },
        { t: "5回続けて間違えると、チップが署名用の秘密鍵を使えなくする（例：SW=6983）。正しいパスワードを入れても、もう署名は作られない。", path: ["phone", "card", "phone"], on: ["card-lock", "card-brute", "card-tamper"] },
        { t: "画面に「署名用パスワードがロックされています」と出て、申請は送れない。ログインに使った利用者証明用の方はロックされていない。", path: ["phone"], on: ["ph-app", "card-authpin"] },
      ],
      check: "利用者証明用暗証番号が分かれば、スマホのアプリかコンビニのキオスク端末で署名用パスワードを初期化できる。両方分からなければ、カードを持って住民票のある市区町村の窓口で再設定する。",
    },
    {
      id: "cert-revoked", l: "引っ越しで署名用電子証明書が失効していた",
      after: 19,
      at: "jlis",
      steps: [
        { t: "利用者は先月、転入届を出していたが、署名用電子証明書を発行し直していなかった。住民票の住所が変わったので、古い署名用電子証明書は J-LIS の失効情報に載っている。", path: ["gov", "jlis"], on: ["jlis-reason", "card-4info", "jlis-ca"] },
        { t: "OCSP の答えは revoked（失効）。署名そのものは数学的には正しくても、申請のサーバーは受け付けない。", path: ["jlis", "gov"], on: ["jlis-responder", "jlis-ocsp", "gov-revcheck"] },
        { t: "スマホに「署名用電子証明書が失効しています。お住まいの市区町村で発行の手続きをしてください」と返る。ログインできたのは、利用者証明用が引っ越しでは失効しないから。", path: ["gov", "waf", "core", "isprt", "rt", "phone"], on: ["ph-app", "card-authcert", "card-signcert"] },
      ],
      check: "公的個人認証サービスの利用者クライアントソフトのオンライン窓口で、自分の電子証明書の有効性を確かめる。失効していれば市区町村の窓口で新しい署名用電子証明書を発行してもらう。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    apdu: {
      title: "APDU（IC カードのコマンドと応答、短い形）", src: [ISO7816],
      fields: [
        ["CLA", 8, "命令の種類（標準か独自か、安全なやり取りを使うか）。"],
        ["INS", 8, "命令。SELECT は A4、VERIFY は 20、READ BINARY は B0。"],
        ["P1", 8, "命令ごとの引数1。"],
        ["P2", 8, "命令ごとの引数2。"],
        ["Lc", 8, "後ろに続くデータの長さ。データがなければ付けない。"],
        ["データ", 0, "AP の名前（AID）・暗証番号・署名するハッシュ値など。"],
        ["Le", 8, "返してほしい応答のデータの長さ。"],
        ["応答データ", 0, "（ここから応答）署名の値・証明書の中身など。"],
        ["SW1", 8, "状態語の1バイト目。90 なら正常。63 は照合の失敗。"],
        ["SW2", 8, "状態語の2バイト目。9000 が正常、63Cx は残り x 回。"],
      ],
    },
    ocsp: {
      title: "OCSP の問い合わせと答え（DER で符号化、欄の長さは変わる）", src: [RFC(6960, "OCSP"), JPKI_CPS],
      fields: [
        ["version", 0, "（ここから問い合わせ）v1。"],
        ["hashAlgorithm", 0, "下の2つのハッシュ値を作った方式。"],
        ["issuerNameHash", 0, "証明書の発行者（J-LIS の認証局）の名前のハッシュ値。"],
        ["issuerKeyHash", 0, "発行者の公開鍵のハッシュ値。"],
        ["serialNumber", 0, "問い合わせる利用者の証明書のシリアル番号。"],
        ["nonce（拡張）", 0, "使い回しを防ぐ乱数。答えにも同じ値が入る。"],
        ["responseStatus", 0, "（ここから答え）問い合わせを処理できたか。successful など。"],
        ["certStatus", 0, "good（有効）・revoked（失効、時刻と事由つき）・unknown（不明）。"],
        ["thisUpdate／nextUpdate", 0, "この答えの情報がいつの時点のものか、次にいつ更新されるか。"],
        ["signature", 0, "レスポンダの鍵による署名。行政はこれで答えが本物かを確かめる。"],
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
        ["送信元IPアドレス", 32, "192.168.1.20（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "行政の入口 192.0.2.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::20。"], ["宛先IPアドレス", 128, "行政の入口 2001:db8:80::80。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    tls: {
      title: "TLS レコード（TLS 1.3）", src: [RFC(8446, "TLS 1.3")],
      fields: [
        ["コンテンツタイプ", 8, "暗号化後は外側がいつも 23（application_data）。本当の種類は暗号化した中に隠れる。"],
        ["レガシー版", 16, "互換のため 0x0303（TLS 1.2 の値）を入れる。本当の版はハンドシェイクで決める。"],
        ["長さ", 16, "後ろに続く暗号化データの長さ（バイト）。最大 2^14＋256。"],
        ["暗号化したデータ", 0, "申請書の XML・署名・電子証明書を AEAD（例 AES-GCM）で暗号化したもの。改ざんを見つける認証タグを含む。"],
      ],
    },
  },
};
