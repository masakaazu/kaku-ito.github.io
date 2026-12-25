/*
  シナリオ12：ネットショップで買い物してカードで支払う

  那覇の自宅のスマホから、東京のデータセンターにあるネットショップ（Web・AP・DB）で商品を選び、
  決済代行会社（PSP）を通してカードで支払う。カード情報はショップを通らず（非保持化）、
  カード会社が EMV 3-D セキュアで本人を確かめ、オーソリ（与信）で承認してから注文が確定する。
  事業者の名前は出さない。カード会社と国際ブランドの拠点は大阪に置いた仮の例。

  書き方（build.mjs が common/netmap/shop.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp・example.com に準じた名前）を使う。
  ショップは www.example.jp、決済代行会社は psp.example.com、カード会社の認証画面は acs.example.com とする。
  カード番号は例でも書かず、下4けただけを出す。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const GL = { label: "クレジット取引セキュリティ対策協議会「クレジットカード・セキュリティガイドライン【6.1版】」（2026年3月）", href: "https://www.j-credit.or.jp/security/pdf/Creditcardsecurityguidelines_6.1_published.pdf" };
const GL_FAQ = { label: "日本クレジット協会「クレジットカード・セキュリティガイドライン FAQ」", href: "https://www.j-credit.or.jp/security/pdf/creditcardsecurityguidelines_6.0_FAQ.pdf" };
const GL_3DS = { label: "日本クレジット協会「EMV 3-Dセキュア導入ガイド【附属文書14】」", href: "https://www.j-credit.or.jp/security/pdf/secure_installation_guide.pdf" };
const GL_EC = { label: "日本クレジット協会「EC加盟店におけるセキュリティ対策 導入ガイド【附属文書20】」", href: "https://www.j-credit.or.jp/security/pdf/security_measures_for_EC_member_stores_installation_guide.pdf" };
const EMVCO = { label: "EMVCo「EMV 3-D Secure」", href: "https://www.emvco.com/emv-technologies/3-d-secure/" };
const PCI = { label: "PCI Security Standards Council「PCI DSS」", href: "https://www.pcisecuritystandards.org/standards/pci-dss/" };
const AWS_PAY = { label: "AWS ブログ「AWSでのクレジットカード決済処理プラットフォームの構築」（オーソリゼーション・決済・清算と関係者の役割）", href: "https://aws.amazon.com/jp/blogs/news/credit-card-payment-processing-on-aws-jp" };
const IPA_WEB = { label: "IPA「安全なウェブサイトの作り方」", href: "https://www.ipa.go.jp/security/vuln/websecurity/about.html" };
const IPA_SYL = { label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" };
const MDN_IFRAME = { label: "MDN「<iframe>: インラインフレーム要素」", href: "https://developer.mozilla.org/ja/docs/Web/HTML/Element/iframe" };
const IDEM = { label: "IETF Internet-Draft「The Idempotency-Key HTTP Header Field」", href: "https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/" };

export default {
  id: "shop",
  order: 12,
  title: "ネットショップで買い物してカードで支払う",
  lead: "那覇の自宅のスマホから東京のネットショップで商品を選び、決済代行会社とカード会社（本人認証とオーソリ）を経て注文が確定するまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dmz", label: "ショップの DMZ", place: "tokyo", line: 0 },
    { id: "inner", label: "ショップの内部LAN", place: "tokyo", line: 1 },
    { id: "psp", label: "決済代行会社（PSP）", place: "tokyo", line: 1 },
    { id: "acq", label: "カード会社（加盟店側）", place: "osaka", line: 0 },
    { id: "brand", label: "国際ブランド", place: "osaka", line: 0 },
    { id: "iss", label: "カード会社（カード発行側）", place: "osaka", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、IX・ショップ・決済代行会社は東京・大手町あたり、
     カード会社と国際ブランドの拠点は大阪）。lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅のスマホとプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・ショップ・決済代行会社", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪", sub: "カード会社と国際ブランド（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。沖縄〜東京は海底ケーブルと基幹回線、東京〜大阪は専用線やインターネットの道の例
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "tokyo", to: "osaka", pts: [[139.6, 35.62], [137.0, 35.1], [135.6, 34.72]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    GL, GL_FAQ, GL_3DS, GL_EC, EMVCO, PCI, AWS_PAY, IPA_WEB,
    RFC(8446, "TLS 1.3"), RFC(9110, "HTTP の意味"), RFC(9111, "HTTP のキャッシュ"), RFC(6265, "Cookie"), RFC(6797, "HSTS"), RFC(9293, "TCP"),
    RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(2131, "DHCP"), RFC(4861, "IPv6 の近隣探索"),
    RFC(4862, "SLAAC"), RFC(1035, "DNS の仕組み"), RFC(3022, "NAPT"), RFC(4271, "BGP-4"), IDEM,
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "phone", l: "スマホ", full: "スマホ（ブラウザ）", zone: "home", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      r: "このシナリオの出発点。自宅の Wi-Fi につなぎ、ブラウザで https://www.example.jp/ のショップを開いて買い物する。",
      c: [
        {
          id: "ph-wifi", l: "無線LANへの接続", t: false, ly: "L2",
          d: "端末がアクセスポイントを見つけ、認証と暗号化の鍵の取り決めをしてから、IP アドレスの設定をもらうまでの手順。",
          s: [RFC(2131, "DHCP")],
          r: "まず自宅の無線 LAN ルーターにつなぎ、インターネットへ出られる状態にする。",
          c: [
            { id: "ph-wpa3", l: "WPA3", ly: "L2", r: "Wi-Fi の電波を暗号化する。カード情報は TLS でも守るが、家の中の区間もふさいでおく。" },
            { id: "ph-dhcp", l: "DHCP", ly: "L7", ip: 4, v: "192.168.1.20 をもらう", r: "ルーターから IP アドレス・デフォルトゲートウェイ・DNS サーバーを借りる。", rel: ["rt-dhcpd"] },
            { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:1::20", r: "ルーターの RA のプレフィックスから、自分で IPv6 アドレスを作る。", rel: ["rt-ra"] },
          ],
        },
        {
          id: "ph-https", l: "HTTPS", ly: "TLS",
          r: "ショップ・決済代行会社・カード会社の認証画面との通信は、すべて TLS で暗号化した HTTPS で行う。",
          c: [
            {
              id: "ph-tls13", l: "TLS 1.3", ly: "TLS",
              r: "1往復の握手で鍵を決め、そのあとの HTTP（Cookie やカード番号）をすべて暗号化する。",
              rel: ["lb-tls"],
              c: [
                { id: "ph-ecdh", l: "ECDH", ly: "TLS", r: "スマホとサーバーが公開値を交換し、同じ鍵をそれぞれ計算する。鍵そのものはネットを流れない。" },
                { id: "ph-aes", l: "AES", ly: "TLS", v: "例：AES-128-GCM", r: "鍵が決まったあとの HTTP は、共通鍵暗号の AES で暗号化する。GCM は改ざんの検知も兼ねる。" },
                { id: "ph-tlsrec", l: "TLSレコード", t: false, ly: "TLS", d: "TLS が送るデータの単位。5バイトのヘッダーの後ろに暗号化された中身が続き、TLS 1.3 では外から見える種類はいつも application_data になる。", s: [RFC(8446, "TLS 1.3")], r: "暗号化された HTTP はこの形で TCP に載る。", c: [{ id: "hdr-tls", hdr: "tls" }] },
                { id: "ph-tcp", l: "3ウェイハンドシェイク", ly: "L4", r: "TLS の前に、TCP の SYN → SYN/ACK → ACK で接続を作る。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
              ],
            },
            {
              id: "ph-cert", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：www.example.jp",
              r: "相手が本物の www.example.jp かを確かめる。偽のショップ（フィッシングサイト）にカード番号を渡さないための要。",
              c: [
                { id: "ph-root", l: "ルート証明書", ly: "TLS", r: "スマホの OS に最初から入っている信頼の起点。ここから証明書の署名をたどる。" },
                { id: "ph-ca", l: "認証局", ly: "TLS", r: "ショップの証明書に署名した組織。署名が正しければ、証明書の中身は書き換えられていない。" },
                { id: "ph-sig", l: "デジタル署名", ly: "TLS", r: "認証局の公開鍵で証明書の署名を検証する。サーバーも握手の中で自分の秘密鍵で署名し、本物の持ち主だと示す。" },
                { id: "ph-phish", l: "フィッシング", ly: "L7", r: "SMS などで偽のショップへ誘う詐欺。証明書のドメイン名が www.example.jp と違えば偽物だと分かる。" },
              ],
            },
            { id: "ph-hsts", l: "HSTS", ly: "L7", v: "Strict-Transport-Security: max-age=31536000", r: "一度来たら、次からは http:// と入れても最初から HTTPS でつなぐ。暗号化しない最初の1回を狙う攻撃を防ぐ。", rel: ["web-res"] },
            { id: "ph-h2", l: "HTTP/2", ly: "L7", r: "1本の TCP 接続の中で、ショップの HTML・画像・CSS を並べて同時に取ってくる。決済代行会社の部品は相手が違うので別の接続になる。" },
            {
              id: "ph-pkt", l: "IPパケット", t: false, ly: "L3",
              d: "IP のヘッダーに送信元と宛先のアドレスを入れ、データを運ぶ単位。",
              s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
              r: "暗号化された TLS レコードは TCP に入り、さらに IP パケットに包まれて運ばれる。",
              c: [
                { id: "ph-ip4", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く20バイト（オプションなし）の欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.20（ルーターで 203.0.113.5 に変わる）、宛先 192.0.2.80。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "ph-ip6", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::20、宛先 2001:db8:80::80。途中で書き換わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
                { id: "ph-udp", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけを持つ。", s: [RFC(768, "UDP")], r: "名前解決（DNS）の問い合わせは UDP 53 番で送る。", c: [{ id: "hdr-udp", hdr: "udp" }] },
              ],
            },
          ],
        },
        {
          id: "ph-cookie", l: "Cookie", t: false, ly: "L7", v: "Cookie: sid=…",
          d: "サーバーが Set-Cookie で渡した値を、ブラウザが同じサイトへの次の要求から付けて送る仕組み。HTTP は1回ごとに独立しているので、続きの操作を結びつけるのに使う。",
          s: [RFC(6265, "Cookie")],
          r: "カートの中身やログインの状態は、Cookie に入れたセッション ID で AP サーバーが覚えている。",
          rel: ["web-setcookie", "ap-sid"],
          c: [
            { id: "ph-samesite", l: "SameSite 属性", ly: "L7", v: "SameSite=Lax", r: "ほかのサイトから始まった POST には Cookie を付けない。CSRF で勝手に注文させる攻撃を防ぐ助けになる。", rel: ["ap-csrf"] },
            { id: "ph-stateless", l: "ステートレス", ly: "L7", r: "HTTP そのものは前の要求を覚えない。だから Cookie とセッションで「同じ人の続き」だと分かるようにする。" },
          ],
        },
        {
          id: "ph-js", l: "JavaScript", ly: "L7",
          r: "決済画面では、決済代行会社が配る JavaScript がカード番号の入力欄を受け持つ（JavaScript 型）。",
          rel: ["tk-js"],
          c: [
            { id: "ph-sop", l: "同一オリジンポリシー", ly: "L7", r: "ショップのページのスクリプトから、決済代行会社の入力欄（別オリジンの iframe）の中身は読めない。" },
            { id: "ph-iframe", l: "iframe", full: "iframe（インラインフレーム）", t: false, ly: "L7", d: "ページの中に別のページを埋め込む HTML の要素。埋め込んだページが別のオリジンなら、外側のスクリプトからは中身に触れない。", s: [MDN_IFRAME], r: "カード番号の入力欄を決済代行会社のページとして埋め込み、ショップの画面に溶け込ませる。3DS Method でも見えない iframe を使う。", rel: ["gw-method"] },
            { id: "ph-sri", l: "SRI", ly: "L7", v: "integrity=\"sha384-…\"", r: "読み込む JavaScript のハッシュ値を書いておき、書き換えられていたら動かさない。決済画面のスクリプト改ざん（スキミング）への備え。", rel: ["web-csp"] },
          ],
        },
        {
          id: "ph-card", l: "カード情報の入力", t: false, ly: "L7",
          d: "クレジットカード番号・有効期限・セキュリティコードなどを、決済画面に打ち込むこと。",
          s: [GL],
          r: "入力欄は決済代行会社のもの。打ち込んだ値はショップのサーバーを通らず、決済代行会社へ直接送られる。",
          rel: ["tk-tokenize"],
          c: [
            { id: "ph-pan", l: "カード番号", full: "クレジットカード番号（PAN）", t: false, ly: "L7", v: "下4けた 1234 だけ表示", d: "カードを1枚ずつ見分ける番号。カード会員名・有効期限などと合わせてカード会員データと呼び、漏れると不正利用につながる。", s: [GL], r: "いちばん守るべき値。スマホから決済代行会社までは TLS の中だけを通る。" },
            { id: "ph-expiry", l: "有効期限", t: false, ly: "L7", v: "MM/YY", d: "カードを使える期限。カード会員名・サービスコードとともに、カード番号と合わせてカード会員データを作る。", s: [GL], r: "カード番号と一緒に決済代行会社へ送る。" },
            { id: "ph-cvc", l: "セキュリティコード", t: false, ly: "L7", v: "3〜4けた", d: "カードの券面に印字された確認用の数字。PIN と並ぶ機密認証データで、PCI DSS では保存してはいけない。", s: [GL], r: "カードが手元にあることの確認に使う。番号と一緒に盗まれると防げないので、本人認証（3-D セキュア）を重ねる。", rel: ["acs-3ds"] },
          ],
        },
        {
          id: "ph-verify", l: "本人認証の画面", t: false, ly: "L7",
          d: "EMV 3-D セキュアのチャレンジフローで、カード会社がブラウザに出す追加の確認画面。",
          s: [GL_3DS],
          r: "カード会社が「念のため確かめたい」と判断したときだけ出る。ショップでも決済代行会社でもなく、カード会社の ACS とやり取りする。",
          rel: ["acs-challenge"],
          c: [
            { id: "ph-otp", l: "ワンタイムパスワード", ly: "L7", v: "SMS などで届く6けたの例", r: "カード会社から届いた1回限りの番号を入れる。" },
            { id: "ph-bio", l: "生体認証", ly: "L7", r: "カード会社のアプリで指紋や顔を使って承認する方式もある。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "無線LANルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の無線 LAN とプロバイダの回線をつなぐルーター。アクセスポイント・DHCP サーバー・NAPT などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。スマホに設定を配り、外へ出るパケットの送信元を書き換える。",
      c: [
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.1.2〜100", r: "スマホに IP アドレス・デフォルトゲートウェイ・DNS サーバーを貸し出す。", rel: ["ph-dhcp"] },
        { id: "rt-ra", l: "RA（ルーター広告）", t: false, ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", d: "IPv6 のルーターが、LAN のプレフィックスや自分がデフォルトゲートウェイであることを知らせる ICMPv6 のメッセージ。", s: [RFC(4861, "IPv6 の近隣探索")], r: "スマホはこのプレフィックスで自分のアドレスを作る。", rel: ["ph-slaac"] },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.20:50000 ⇔ 203.0.113.5:61001", r: "外へ出るとき送信元を 203.0.113.5 に書き換える。ショップやカード会社から見える送信元はこのアドレスになる。", rel: ["acs-rba"] },
      ],
    },

    /* ---------------- ISP（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家から届いたパケットを、海底ケーブルと基幹回線を通して東京の IX へ送り出す。",
      c: [
        { id: "isp-bgp", l: "BGP", ly: "L3", r: "ショップ・決済代行会社・カード会社の宛先へ、どの AS を通って届けるかを BGP の経路で決める。" },
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.5", v6: "2001:db8:1::/64", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "IPv4 は1つのアドレス、IPv6 は家の LAN 全体のプレフィックスをもらう。" },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（キャッシュ DNS サーバー）", zone: "isp", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "www.example.jp・psp.example.com・acs.example.com の IP アドレスを調べて返す。",
      c: [
        { id: "res-a", l: "Aレコード", ly: "L7", ip: 4, v: "www.example.jp → 192.0.2.80", r: "ショップの IPv4 アドレス（ロードバランサーの仮想 IP アドレス）。", rel: ["lb-vip"] },
        { id: "res-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "www.example.jp → 2001:db8:80::80", r: "ショップの IPv6 アドレス。", rel: ["lb-vip"] },
        { id: "res-dnssec", l: "DNSSEC", ly: "L7", r: "答えの署名を確かめ、偽の IP アドレスで偽ショップへ連れて行かれるのを防ぐ。", c: [{ id: "res-poison", l: "DNSキャッシュポイズニング", ly: "L7", r: "リゾルバーに偽の答えを覚えさせ、偽のショップへ誘う攻撃。DNSSEC と、証明書の確認で防ぐ。", rel: ["ph-cert"] }] },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "ix", l: "IX", full: "IX（インターネットエクスチェンジ）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。",
      s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "那覇のプロバイダから来たパケットを、ショップ・決済代行会社・カード会社のネットワークへ渡す。",
      c: [
        { id: "ix-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダ・ショップのデータセンター・決済代行会社はそれぞれ別の AS。IX でつながる。" },
      ],
    },

    /* ---------------- ショップの DMZ（東京） ---------------- */
    {
      id: "fw", l: "FW", full: "ファイアウォール", zone: "dmz", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "ショップの入口。宛先 192.0.2.80 の TCP 443 番だけを入れ、AP サーバーから決済代行会社への通信だけを外へ出す。",
      c: [
        { id: "fw-filter", l: "パケットフィルタリング", ly: "L4", v: "any → 192.0.2.80 TCP 443 許可", r: "送信元・宛先・ポート番号を見て、決めた通信だけを通す。DB へ外から直接つなぐ通信は落とす。" },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "行きの通信を覚えておき、その返事だけを自動で通す。" },
        { id: "fw-dmz", l: "DMZ", ly: "L3", r: "インターネットに見せる機器（ロードバランサー・WAF・Web）だけを置く区画。AP と DB は内部 LAN に分ける。" },
        { id: "fw-did", l: "多層防御", ly: "L3", r: "FW・WAF・アプリの対策・DB の暗号化を重ね、どれか1つが破られても次で止める。" },
        { id: "fw-siem", l: "SIEM", ly: "L7", r: "FW・WAF・AP のログを集めて突き合わせ、不正ログインや大量の決済失敗に早く気づく。" },
      ],
    },
    {
      id: "lb", l: "LB", full: "ロードバランサー", zone: "dmz", col: 1, row: 1, icon: "arrows-split-2", t: "ロードバランサ",
      r: "TCP と TLS の相手役。暗号を解いて WAF に渡し、複数の Web サーバーに振り分ける。",
      c: [
        { id: "lb-vip", l: "仮想IPアドレス", full: "仮想 IP アドレス（VIP）", t: false, ly: "L3", v4: "192.0.2.80", v6: "2001:db8:80::80", d: "複数のサーバーの代表として外に見せる1つの IP アドレス。DNS はこのアドレスを答える。", s: [IPA_SYL], r: "スマホから見たショップの相手はこのアドレス。" },
        {
          id: "lb-tls", l: "TLS の終端", t: false, ly: "TLS",
          d: "クライアントとの TLS を、サーバーより手前の機器（ロードバランサーなど）で終わらせて復号すること。後ろの機器は復号された中身を検査できる。",
          s: [RFC(8446, "TLS 1.3")],
          r: "サーバー証明書と秘密鍵をここに置く。ここで復号するので、WAF が HTTP の中身を読める。",
          rel: ["ph-tls13", "waf-inspect"],
        },
        { id: "lb-health", l: "ヘルスチェック", t: false, ly: "L7", d: "振り分け先のサーバーが動いているかを定期的に確かめること。応答しないサーバーには振り分けない。", s: [IPA_SYL], r: "セールの最中に Web サーバーが1台止まっても、残りの台で受け続ける。" },
        { id: "lb-sticky", l: "スティッキーセッション", ly: "L7", r: "同じ利用者の要求は同じ Web サーバーへ渡す。セッションを全台で共有していれば、なくてもよい。", rel: ["ap-sid"] },
      ],
    },
    {
      id: "waf", l: "WAF", zone: "dmz", col: 2, row: 1, icon: "shield-check", t: "WAF",
      r: "復号された HTTP の中身を読み、ショップのアプリへの攻撃を止める。",
      c: [
        {
          id: "waf-inspect", l: "HTTPの中身の検査", t: false, ly: "L7",
          d: "URL・ヘッダー・送られた値など、HTTP の中身を調べて攻撃の形を見つけること。ファイアウォールより上の層を見る。",
          s: [IPA_WEB],
          r: "検索欄・ログイン・注文のフォームに送られた値を調べる。",
          c: [
            { id: "waf-sqli", l: "SQLインジェクション", ly: "L7", r: "検索欄に SQL の断片を入れて会員情報を抜く攻撃。WAF で止め、AP サーバーでもプレースホルダで防ぐ。", rel: ["ap-prepared"] },
            { id: "waf-xss", l: "クロスサイトスクリプティング", ly: "L7", r: "レビュー欄などからスクリプトを仕込み、ほかの客のブラウザで動かす攻撃。決済画面に仕込まれるとカード番号を盗まれる。" },
            { id: "waf-stuffing", l: "パスワードリスト攻撃", ly: "L7", r: "よそで漏れた ID とパスワードを次々に試すログイン。同じ送信元からの大量の失敗を見つけて止める。", rel: ["ap-login"] },
            { id: "waf-cardtest", l: "有効性確認の悪用", full: "カード番号の有効性確認の悪用", t: false, ly: "L7", d: "盗んだカード番号が使えるかを確かめるため、EC サイトのカード登録や決済の機能に番号を大量に試す手口。", s: [GL_EC], r: "短い時間に決済の失敗が続く送信元を止める。" },
          ],
        },
      ],
    },
    {
      id: "web", l: "Web", full: "Web サーバー", zone: "dmz", col: 3, row: 1, icon: "shopping-cart", t: false,
      v4: "172.16.1.11", v6: "2001:db8:80:1::11",
      d: "HTTP の要求を受けて、ページを返すサーバー。決まったファイルは自分で返し、利用者ごとに変わる部分はアプリケーションサーバーに作らせる。",
      s: [RFC(9110, "HTTP の意味")],
      r: "商品ページ・カート・決済画面の HTML を返す。在庫や注文の処理は AP サーバーに頼む。",
      c: [
        {
          id: "web-res", l: "HTTPレスポンス", t: false, ly: "L7",
          d: "サーバーが要求に答えるメッセージ。1行目にステータスコード、続いてヘッダー、空行のあとに本文が来る。",
          s: [RFC(9110, "HTTP の意味")],
          r: "ページと一緒に、Cookie や安全のためのヘッダーを返す。",
          c: [
            { id: "web-status", l: "ステータスコード", ly: "L7", v: "200 OK／303 See Other", r: "注文の POST のあとは 303 で完了ページへ移らせ、再読み込みで二重に注文しないようにする。" },
            { id: "web-setcookie", l: "Set-Cookie", t: false, ly: "L7", v: "Set-Cookie: sid=…; Secure; HttpOnly; SameSite=Lax", d: "サーバーがブラウザに Cookie を保存させるヘッダー。Secure は HTTPS のときだけ送る、HttpOnly はスクリプトから読ませない印。", s: [RFC(6265, "Cookie")], r: "AP サーバーが作ったセッション ID をブラウザに預ける。HttpOnly なので、仕込まれたスクリプトからも読めない。", rel: ["ph-cookie", "ap-sid"] },
            { id: "web-csp", l: "CSP", ly: "L7", v: "script-src 'self' https://psp.example.com", r: "決済画面で動いてよいスクリプトの出どころを、ショップと決済代行会社だけに絞る。", rel: ["ph-sri"] },
            { id: "web-nostore", l: "キャッシュさせない指定", t: false, ly: "L7", v: "Cache-Control: no-store", d: "応答をブラウザや途中のキャッシュに保存させないよう求めるヘッダーの指定。", s: [RFC(9111, "HTTP のキャッシュ")], r: "注文の確認画面など個人の情報を含むページを、共用の端末や途中のキャッシュに残さない。" },
            { id: "web-redirect", l: "リダイレクト", full: "HTTP のリダイレクト（リンク型）", t: false, ly: "L7", v: "303 → https://psp.example.com/pay", d: "3xx のステータスコードと Location ヘッダーで、ブラウザを別の URL へ移らせること。", s: [RFC(9110, "HTTP の意味")], r: "リンク型なら、ここで決済代行会社の決済画面へ移らせる。カード番号はショップの画面に一度も出ない。", rel: ["tk-link"] },
          ],
        },
        { id: "web-post", l: "POST", ly: "L7", v: "POST /order", r: "カートへの追加や注文はページを取るだけの GET ではなく、POST で送る。" },
        { id: "web-escape", l: "エスケープ処理", ly: "L7", v: "< → &lt;", r: "レビュー欄の入力をページに出すとき、< や \" を無害な文字に置き換え、XSS を防ぐ。", rel: ["waf-xss"] },
        {
          id: "web-vuln", l: "脆弱性対策", t: false, ly: "L7",
          d: "EC サイトのシステムと Web サイトについて、ウイルス対策・管理者の権限の管理・デバイスの管理などを定期的に点検し、その結果に基づいて対策を足すこと。2025年4月以降、EC 加盟店の指針対策になった。",
          s: [GL, GL_FAQ],
          r: "カード番号を持たないショップでも、画面を改ざんされれば入力の途中で盗まれる。だから非保持化とは別に求められる。",
          c: [
            { id: "web-diag", l: "脆弱性診断", ly: "L7", r: "ショップの画面と API に、SQL インジェクションや XSS の穴がないかを定期的に調べる。" },
            { id: "web-patch", l: "パッチ", ly: "L7", r: "EC サイトの構築パッケージや CMS の修正をすぐ当てる。漏えいの多くはここの放置から起きている。" },
            { id: "web-admin", l: "管理画面の制限", full: "管理画面のアクセス制限", t: false, ly: "L7", d: "EC サイトのシステム管理画面に、接続元の制限や推測されにくい URL、初期値から変えた ID・パスワード、多要素認証などで入れる人を絞ること。", s: [GL_EC], r: "管理画面を乗っ取られると決済画面を書き換えられるので、社内の決まった接続元からだけ入れるようにする。" },
          ],
        },
      ],
    },

    /* ---------------- ショップの内部LAN（東京） ---------------- */
    {
      id: "ap", l: "AP", full: "AP サーバー（アプリケーションサーバー）", zone: "inner", col: 0, row: 1, icon: "server-2", t: false,
      v4: "172.16.2.21", v6: "2001:db8:80:2::21",
      d: "業務の処理（ログインの確認、カート、注文など）をするプログラムが動くサーバー。Web サーバーから頼まれて動き、データは DB サーバーに問い合わせる。",
      s: [IPA_SYL],
      r: "ログイン・カート・注文を受け持ち、決済代行会社の API を呼んで支払いを頼む。カード番号は受け取らず、トークンだけを扱う。",
      c: [
        {
          id: "ap-sid", l: "セッションID", ly: "L7", v: "sid=…（推測できない長い値）",
          r: "Cookie で届く番号から、どの客のカートか、ログイン済みかを引き当てる。",
          rel: ["ph-cookie", "web-setcookie"],
          c: [
            { id: "ap-fixation", l: "セッション固定化攻撃", ly: "L7", r: "ログインに成功したらセッション ID を新しく作り直し、攻撃者が前もって仕込んだ ID を使えなくする。" },
            { id: "ap-timeout", l: "セッションタイムアウト", t: false, ly: "L7", d: "一定の時間操作がなかったセッションを、サーバー側で無効にすること。放置された画面や盗まれたセッション ID が使える時間を短くする。", s: [{ label: "OWASP「Session Management Cheat Sheet」", href: "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html" }], v: "例：30分", r: "しばらく操作がなければセッションを無効にし、置きっぱなしのスマホから注文されにくくする。" },
            { id: "ap-csrf", l: "CSRFトークン", ly: "L7", v: "<input type=\"hidden\" name=\"csrf\" value=\"…\">", r: "注文フォームに埋めた値がセッションのものと一致しなければ受け付けない。ほかのサイトから勝手に注文させる攻撃を防ぐ。", rel: ["ph-samesite"] },
          ],
        },
        {
          id: "ap-login", l: "不正ログイン対策", t: false, ly: "L7",
          d: "盗まれた ID・パスワードによるなりすましログインや、不正なアカウントの作成を防ぐ取り組み。ガイドライン【6.0版】（2025年3月）から、会員登録型の EC 加盟店は会員登録・ログイン・属性情報の変更の場面で1つ以上の対策を入れることが求められている。",
          s: [GL, GL_EC],
          r: "会員ログインで、ID とパスワードだけに頼らない。",
          c: [
            { id: "ap-mfa", l: "多要素認証", ly: "L7", r: "パスワードに加えて、スマホに届く番号やパスキーで確かめる。" },
            { id: "ap-captcha", l: "CAPTCHA", ly: "L7", r: "ログインの失敗が続いたら出し、機械による総当たりを遅らせる。" },
          ],
        },
        {
          id: "ap-api", l: "Web API", ly: "L7", v: "POST https://psp.example.com/v1/payments",
          r: "決済代行会社の API に、トークン・金額・注文番号を JSON で送り、支払いを頼む。サーバーどうしの通信も TLS で暗号化する。",
          rel: ["gw-api"],
          c: [
            { id: "ap-apikey", l: "APIキー", t: false, ly: "L7", v: "Authorization: Bearer …", d: "API を呼ぶ側を見分けるための秘密の文字列。呼び出しのたびにヘッダーに入れて送り、受け手が契約者を確かめる。", s: [RFC(9110, "HTTP の意味")], r: "決済代行会社が、どの加盟店からの依頼かを確かめる。漏れると勝手に決済や返金をされるので、ソースコードに書かない。" },
            { id: "ap-json", l: "JSON", ly: "L7", v: "{\"token\": \"…\", \"amount\": 3980}", r: "決済の依頼と結果は JSON で書いてやり取りする。" },
            { id: "ap-clientcert", l: "クライアント証明書", ly: "TLS", r: "API キーに加えて、TLS でショップのサーバーの証明書を見せて身元を示すやり方もある。" },
            { id: "ap-idem", l: "べき等", ly: "L7", v: "Idempotency-Key: 注文番号", r: "応答が来ないまま送り直しても、決済が二重にならないよう、同じキーの依頼は1回として扱ってもらう。" },
          ],
        },
        { id: "ap-prepared", l: "プレースホルダ", ly: "L7", v: "WHERE item_id = $1", r: "入力を SQL の文につなげず値として渡す。SQL インジェクションの根本対策。", rel: ["waf-sqli"] },
      ],
    },
    {
      id: "db", l: "DB", full: "DB サーバー", zone: "inner", col: 1, row: 1, icon: "database", t: false,
      v4: "172.16.3.31", v6: "2001:db8:80:3::31",
      d: "データを整理してためておき、SQL の問い合わせに答えるサーバー。DBMS が動く。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類9", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "会員・商品・在庫・注文をためる。カード番号は置かず、決済代行会社の取引の番号とカードの下4けただけを持つ。",
      c: [
        {
          id: "db-tx", l: "トランザクション", ly: "L7",
          r: "注文の登録と在庫の引き当てを1つにまとめ、どちらか片方だけが残らないようにする。",
          c: [{ id: "db-acid", l: "ACID特性", ly: "L7", r: "原子性・一貫性・独立性・耐久性。売れた数と在庫の数が食い違わないための性質。" }],
        },
        {
          id: "db-pw", l: "パスワードの保存", t: false, ly: "L7",
          d: "利用者のパスワードをそのままではなく、元に戻せないハッシュ値にして保存すること。漏れても元のパスワードが分かりにくい。",
          s: [IPA_WEB],
          r: "会員のパスワードはハッシュ値だけを持つ。",
          c: [
            { id: "db-salt", l: "ソルト", ly: "L7", r: "利用者ごとに違うランダムな値を足してからハッシュにし、同じパスワードでも違う値にする。" },
            { id: "db-stretch", l: "ストレッチング", ly: "L7", r: "ハッシュの計算を何度も重ね、総当たりで割り出すのに時間がかかるようにする。" },
          ],
        },
        {
          id: "db-protect", l: "会員情報の保護", t: false, ly: "L7",
          d: "氏名・住所・購入履歴など、DB にためた個人情報を、盗み出しや内部の不正から守るための対策のまとまり。",
          s: [GL_EC],
          r: "カード番号はなくても、会員の個人情報は狙われる。暗号化・権限・記録を重ねて守る。",
          c: [
            { id: "db-enc", l: "データベース暗号化", ly: "L7", r: "会員の住所や電話番号を暗号化して保存し、ディスクや予備の写しが盗まれても読めないようにする。" },
            { id: "db-least", l: "最小権限の原則", ly: "L7", r: "AP サーバーが使う DB のアカウントには、必要な表を読み書きする権限だけを与える。" },
            { id: "db-audit", l: "データベースの監査ログ", ly: "L7", r: "誰がいつ会員の表を大量に読んだかを残し、抜き取りに気づけるようにする。" },
          ],
        },
        { id: "db-trunc", l: "トランケーション", t: false, ly: "L7", v: "**** **** **** 1234", d: "カード番号の一部のけたを、自社システムの外で安全に切り落としたもの。番号を特定できないので、カード番号とはみなされない。", s: [GL], r: "注文履歴に「下4けた 1234 のカード」と出すために持つ。これはカード情報の保持にあたらない。", rel: ["tk-tokenize"] },
      ],
    },

    /* ---------------- 決済代行会社（東京） ---------------- */
    {
      id: "token", l: "決済画面", full: "決済代行会社の決済画面とトークン発行", zone: "psp", col: 0, row: 1, icon: "key", t: false,
      v4: "198.51.100.10", v6: "2001:db8:100::10",
      d: "決済代行会社（PSP）が、加盟店に代わってカード番号の入力を受け付け、トークンに置き換えるサーバー。PSP はインターネットの取引で EC 加盟店にカード決済の仕組みを提供する事業者。",
      s: [GL],
      r: "スマホから直接カード番号を受け取り、代わりのトークンを返す。カード番号はここから先、決済代行会社とカード会社の中だけを流れる。",
      c: [
        {
          id: "tk-nonret", l: "非保持化", t: false, ly: "L7",
          d: "加盟店が自社で持つ機器・ネットワークで、カード情報を「保存」「処理」「通過」のどれも行わないこと。カード情報を持つ場合は PCI DSS への準拠が求められる。",
          s: [GL],
          r: "ショップはカード番号を一度も受け取らないので、ショップのサーバーが破られても番号は漏れない。",
          c: [
            { id: "tk-js", l: "JavaScript 型", full: "JavaScript 型（トークン型）", t: false, ly: "L7", d: "加盟店の決済画面に PSP が提供する JavaScript を組み込み、カード番号をブラウザから PSP へ直接送ってトークンに置き換える方式。", s: [GL, GL_FAQ], r: "このシナリオの方式。画面はショップのものだが、番号の送り先は psp.example.com。ショップが PCI DSS への準拠を選ぶなら、自己問診は SAQ A-EP になる。", rel: ["ph-js"], c: [{ id: "tk-cors", l: "CORS", ly: "L7", v: "Access-Control-Allow-Origin: https://www.example.jp", r: "www.example.jp のページから psp.example.com への送信を、決済代行会社が許可していると示す。" }] },
            { id: "tk-link", l: "リンク型", full: "リダイレクト（リンク）型", t: false, ly: "L7", d: "カードの入力のときに、ブラウザを PSP の決済画面へ移らせて決済する方式。", s: [GL, GL_FAQ], r: "もう1つの非通過型。ショップのページに入力欄がないぶん守る範囲が狭く、準拠を選ぶ場合の自己問診は SAQ A になる。", rel: ["web-redirect"] },
            { id: "tk-tokenize", l: "トークナイゼーション", t: false, ly: "L7", v: "例：有効期限つきのランダムな文字列", d: "自社システムの外でカード番号を元に戻せない別の値に置き換え、自社システムの中ではカード番号を特定できないようにすること。", s: [GL], r: "ショップに渡るのはトークンだけ。トークンが盗まれても、カード番号は分からない。", rel: ["ph-card", "db-trunc"] },
          ],
        },
        {
          id: "tk-pcidss", l: "PCI DSS", ly: "L7", v: "v4.0.1（12の要件）",
          r: "カード番号を扱う決済代行会社は準拠しなければならない。カード番号は暗号化して保存し、セキュリティコードは保存しない。",
          c: [
            { id: "tk-sad", l: "機密認証データ", t: false, ly: "L7", d: "カードの全トラックデータ・セキュリティコード・PIN（PIN ブロック）のこと。PCI DSS では、それだけを保持することも認められていない。", s: [GL], r: "セキュリティコードはオーソリに使ったら残さない。", rel: ["ph-cvc"] },
            { id: "tk-qsa", l: "QSA", t: false, ly: "L7", d: "Qualified Security Assessor。PCI SSC に認定されたセキュリティ評価機関で、加盟店や PSP を訪問して PCI DSS への準拠を評価する。", s: [GL, PCI], r: "決済代行会社が準拠しているかを、外部の認定機関が確かめる。" },
            { id: "tk-saq", l: "SAQ", t: false, ly: "L7", d: "Self-Assessment Questionnaire。PCI DSS への準拠を自分で評価するための問診票。カード情報の扱い方によって種類が分かれる。", s: [GL, GL_FAQ], r: "ショップが準拠を選ぶなら、リンク型は SAQ A、JavaScript 型は SAQ A-EP を使う。", rel: ["tk-js", "tk-link"] },
            { id: "tk-hsm", l: "HSM", ly: "L7", r: "カード番号を暗号化する鍵を、取り出せない専用装置の中に置いて使う例。" },
          ],
        },
      ],
    },
    {
      id: "pspgw", l: "決済GW", full: "決済代行会社の決済ゲートウェイ（3DS サーバー）", zone: "psp", col: 1, row: 1, icon: "credit-card", t: false,
      v4: "198.51.100.20", v6: "2001:db8:100::20",
      d: "加盟店から決済の依頼を受け、カード会社へのオーソリの電文や本人認証の電文をやり取りする決済代行会社のサーバー。",
      s: [GL, AWS_PAY],
      r: "ショップの API の依頼を受け、トークンをカード番号に戻して、3-D セキュアの本人認証とオーソリをカード会社へ頼む。",
      c: [
        { id: "gw-api", l: "決済のAPI", t: false, ly: "L7", v: "201 Created／status: authorized", d: "加盟店のサーバーから、トークン・金額・注文番号などを受け取って決済を始める窓口。結果は JSON で返す。", s: [IDEM], r: "AP サーバーからの依頼を受け、本人認証とオーソリが済んだら結果を返す。", rel: ["ap-api"] },
        {
          id: "gw-3ds", l: "3DSサーバー", full: "3DS サーバー", t: false, ly: "L7",
          d: "EMV 3-D セキュアで、EC サイトと DS（ディレクトリサーバー）の間を中継する仕組み。加盟店や PSP の側に置く。",
          s: [GL_3DS],
          r: "ここでは決済代行会社が加盟店に代わって動かす。",
          rel: ["br-ds", "acs-rba"],
          c: [
            { id: "gw-method", l: "3DS Method", t: false, ly: "L7", d: "ACS がリスクベース認証をよりうまく行えるよう、決済画面を通して利用者のブラウザから直接ブラウザの情報を集める仕組み。", s: [GL_3DS], r: "決済画面の見えない iframe から、スマホのブラウザがカード会社の ACS に端末の情報を送る。", rel: ["ph-iframe"] },
            { id: "gw-areq", l: "AReq／ARes", t: false, ly: "L7", d: "3DS サーバーが DS を通して ACS へ送る認証要求（AReq）と、その答え（ARes）の電文。端末情報や取引の情報を入れる。", s: [GL_3DS], r: "金額・配送先・端末の情報などを AReq に入れて、カード会社に判断を仰ぐ。" },
          ],
        },
        { id: "gw-auth", l: "オーソリ", full: "オーソリゼーション（信用照会）", t: false, ly: "L7", d: "カードの発行会社に照会し、カードが有効で、その金額を使えるかの承認または拒否をリアルタイムに得ること。", s: [GL, AWS_PAY], r: "本人認証の結果（ECI と認証値）を付けて、カード会社（加盟店側）へオーソリの電文を送る。", rel: ["acq-route", "iss-limit"], c: [{ id: "gw-capture", l: "売上確定", t: false, ly: "L7", d: "オーソリで承認された取引を、出荷などのときに売上として確定し、カード会社へ送ること。のちに清算され、加盟店へ入金される。", s: [AWS_PAY], r: "商品を出荷したら、ショップの依頼で売上を確定させる。オーソリだけでは代金は動かない。" }, { id: "gw-leased", l: "専用線", ly: "L2", r: "決済代行会社とカード会社の間は、インターネットではなく専用の回線でつなぐ例にした。" }] },
      ],
    },

    /* ---------------- カード会社（加盟店側、大阪） ---------------- */
    {
      id: "acq", l: "アクワイアラー", full: "カード会社（アクワイアラー＝加盟店側）", zone: "acq", col: 0, row: 1, icon: "building-bank", t: false,
      v: "10.20.0.10",
      d: "加盟店と契約し、加盟店の取引をカードのネットワークへ取り次ぐカード会社。割賦販売法の上ではクレジットカード番号等取扱契約締結事業者などにあたる。",
      s: [GL, AWS_PAY],
      r: "ショップが契約しているカード会社。決済代行会社から来たオーソリを、国際ブランドのネットワークを通してカード発行会社へ取り次ぐ。",
      c: [
        { id: "acq-route", l: "オーソリの中継", t: false, ly: "L7", d: "加盟店側のカード会社が、オーソリの要求をカードのネットワークへ送り、承認・拒否の答えを加盟店側へ戻すこと。", s: [AWS_PAY], r: "カード番号の上のけたで発行会社を見分け、国際ブランドのネットワークへ送る。", rel: ["gw-auth", "br-net"] },
        { id: "acq-contract", l: "加盟店契約", t: false, ly: "L7", d: "カードでの支払いを受け付けるために、店がカード会社（アクワイアラー）または決済代行会社を通して結ぶ契約。", s: [AWS_PAY], r: "ショップは決済代行会社を通して加盟店になっている。売上はこの契約に沿って入金される。" },
        { id: "acq-law", l: "割賦販売法", ly: "L7", r: "加盟店がカード番号を適切に扱っているか（非保持化や PCI DSS 準拠）を確かめるのは、加盟店側のカード会社の役目。" },
      ],
    },

    /* ---------------- 国際ブランド（大阪） ---------------- */
    {
      id: "brand", l: "国際ブランド", full: "国際ブランドのネットワーク", zone: "brand", col: 0, row: 1, icon: "arrows-exchange", t: false,
      v: "10.30.0.10",
      d: "世界中のカード会社をつなぐ決済のネットワークを運営し、カードの規格や取引の決まりを定める組織。カード会社どうしの取引を仲介する。",
      s: [GL, AWS_PAY],
      r: "加盟店側のカード会社と発行側のカード会社の間で、オーソリの電文を中継する。3-D セキュアの DS もここが持つ。",
      c: [
        { id: "br-ds", l: "DS", full: "DS（ディレクトリサーバー）", t: false, ly: "L7", d: "EMV 3-D セキュアで、3DS サーバーと ACS の間を中継する国際ブランドの仕組み。カード番号の範囲から、どの発行会社の ACS へ送るかを決める。", s: [GL_3DS], r: "AReq を受け、このカードを発行したカード会社の ACS へ渡す。答えは同じ道を戻る。", rel: ["gw-3ds", "acs-rba"] },
        { id: "br-net", l: "ブランドのネットワーク", t: false, ly: "L7", d: "国際ブランドが運営する、カード会社どうしを結ぶ決済の通信網。オーソリの要求と答えを中継する。", s: [AWS_PAY], r: "加盟店側と発行側が別の会社でも、このネットワークで電文が届く。", rel: ["acq-route", "iss-limit"] },
        { id: "br-emv3ds", l: "EMV 3-Dセキュア", ly: "L7", r: "国際ブランドが推奨する本人認証の仕様。日本では2025年3月末までにすべての EC 加盟店での導入が求められた。" },
      ],
    },

    /* ---------------- カード会社（カード発行側、大阪） ---------------- */
    {
      id: "acs", l: "ACS", full: "ACS（カード発行会社の本人認証サーバー）", zone: "iss", col: 0, row: 1, icon: "fingerprint", t: false,
      v4: "198.51.100.80", v6: "2001:db8:300::80",
      d: "EMV 3-D セキュアで、カードの発行会社（イシュアー）が持つ本人認証の仕組み。リスクベース認証と、必要なときの追加の認証を行う。",
      s: [GL_3DS, EMVCO],
      r: "この取引が本人によるものかを判断する。チャレンジのときは、スマホのブラウザと直接やり取りする（acs.example.com）。",
      c: [
        { id: "acs-3ds", l: "3Dセキュア", ly: "L7", r: "カード番号・有効期限・セキュリティコードを知っているだけでは通らないよう、カード会社が本人を確かめる。" },
        {
          id: "acs-rba", l: "リスクベース認証", ly: "L7",
          r: "端末の情報・送信元 IP アドレス・金額・配送先・いつもの買い方などからリスクを点数にし、3つの道に分ける。",
          rel: ["gw-method", "gw-areq"],
          c: [
            { id: "acs-frictionless", l: "フリクションレスフロー", t: false, ly: "L7", v: "トランザクションステータス Y", d: "ACS のリスク判定で追加の認証が要らないとされ、リスクベース認証だけで完了する流れ。利用者は何も入力しない。", s: [GL_3DS], r: "リスクが低ければ、スマホには何も出ずに認証が済む。" },
            { id: "acs-challenge", l: "チャレンジフロー", t: false, ly: "L7", v: "トランザクションステータス C", d: "ACS のリスク判定で、利用者に追加の認証（ワンタイムパスワードの入力など）を求める流れ。", s: [GL_3DS], r: "リスクが中くらいなら、スマホに本人認証の画面を出す。高ければ認証を拒否する（R）。", rel: ["ph-verify"] },
            { id: "acs-creq", l: "CReq／CRes", t: false, ly: "L7", d: "チャレンジフローで、利用者のブラウザから ACS へ直接送る要求（CReq）と、ACS が返す結果（CRes）の電文。", s: [GL_3DS], r: "ショップも決済代行会社も通らず、スマホと ACS の間だけでやり取りする。" },
            { id: "acs-rreq", l: "RReq／RRes", t: false, ly: "L7", d: "チャレンジの結果を ACS が DS を通して 3DS サーバーへ知らせる電文（RReq）と、受け取ったことの返事（RRes）。", s: [GL_3DS], r: "チャレンジの結果を、ブラウザとは別の道で決済代行会社へ伝える。", c: [{ id: "acs-av", l: "認証値", full: "認証値（CAVV・AAV）", t: false, ly: "L7", d: "ACS が本人認証の結果として作る値。加盟店はこれをオーソリに付けて送り、発行会社は自分が認証した取引かを確かめる。", s: [GL_3DS], r: "オーソリの電文に乗って、発行会社の与信システムへ戻ってくる。", rel: ["gw-auth"] }, { id: "acs-eci", l: "ECI", t: false, ly: "L7", v: "例：05（認証成功）", d: "Electronic Commerce Indicator。3-D セキュアの認証の結果を表す値で、国際ブランドごとに決まっている。加盟店はオーソリに設定する。", s: [GL_3DS], r: "認証に成功した取引だと示す。値はブランドによって違う。" }] },
          ],
        },
      ],
    },
    {
      id: "iss", l: "イシュアー", full: "カード会社（イシュアー＝カード発行側）の与信システム", zone: "iss", col: 1, row: 1, icon: "building-bank", t: false,
      v: "10.40.0.10",
      d: "カードを発行し、会員の利用を管理するカード会社。オーソリの要求に対して、承認するか拒否するかを決める。",
      s: [GL, AWS_PAY],
      r: "利用者のカードを発行した会社。オーソリを受けて、承認か拒否かを決めて返す。",
      c: [
        { id: "iss-limit", l: "利用枠の確認", t: false, ly: "L7", d: "カードが有効か、残りの利用枠（与信枠）にこの金額が収まるかを確かめ、承認した額の枠を押さえること。", s: [AWS_PAY], r: "使える枠から今回の金額を押さえる。売上確定までは仮の押さえ。" },
        { id: "iss-monitor", l: "オーソリモニタリング", t: false, ly: "L7", d: "カード会社が、オーソリの情報などから不正利用を見つける仕組み。不正検知システムとも呼ばれる。", s: [GL], r: "いつもと違う場所・金額・頻度の取引を怪しみ、拒否や確認の連絡につなげる。" },
        { id: "iss-approval", l: "承認の応答", t: false, ly: "L7", v: "承認／拒否", d: "オーソリの要求に対して発行会社が返す、承認または拒否の答え。カードのネットワークと加盟店側のカード会社を通って加盟店へ戻る。", s: [AWS_PAY], r: "承認の答えが、来た道を逆にたどって決済代行会社とショップへ戻る。" },
        { id: "iss-notify", l: "利用通知", t: false, ly: "L7", d: "カード会社がメールやアプリで、カードの利用内容を会員に知らせること。身に覚えのない利用にすぐ気づける。", s: [GL], r: "承認したら、利用者のスマホのアプリへ「1件の利用がありました」と知らせる。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["isprt", "ix"],
    ["ix", "fw"], ["fw", "lb"], ["lb", "waf"], ["waf", "web"], ["web", "ap"], ["ap", "db"], ["ap", "fw"],
    ["ix", "token"], ["token", "pspgw"], ["ix", "pspgw"], ["ix", "acs"],
    ["pspgw", "acq"], ["pspgw", "brand"], ["acq", "brand"], ["brand", "acs"], ["brand", "iss"], ["acs", "iss"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "スマホを自宅の Wi-Fi（WPA3）につなぎ、DHCP でルーターから IP アドレス 192.168.1.20 などをもらう。", path: ["phone", "rt", "phone"], on: ["ph-wifi", "ph-wpa3", "ph-dhcp", "rt-dhcpd"] },
    { ip: 6, t: "スマホを自宅の Wi-Fi（WPA3）につなぎ、ルーターの RA のプレフィックスから SLAAC で IPv6 アドレスを作る。", path: ["phone", "rt", "phone"], on: ["ph-wifi", "ph-wpa3", "ph-slaac", "rt-ra"] },
    { ip: 4, t: "ブラウザに https://www.example.jp/ と入れる。プロバイダのフルサービスリゾルバーが A レコード 192.0.2.80 を答える（UDP 53）。", path: ["phone", "rt", "isprt", "resolver", "isprt", "rt", "phone"], on: ["res-a", "res-dnssec", "res-poison", "ph-udp", "ph-ip4"] },
    { ip: 6, t: "ブラウザに https://www.example.jp/ と入れる。プロバイダのフルサービスリゾルバーが AAAA レコード 2001:db8:80::80 を答える（UDP 53）。", path: ["phone", "rt", "isprt", "resolver", "isprt", "rt", "phone"], on: ["res-aaaa", "res-dnssec", "res-poison", "ph-udp", "ph-ip6"] },
    { t: "海底ケーブルと基幹回線を通って東京の IX へ。ファイアウォールが TCP 443 番を通し、ロードバランサーと TCP の接続を作る。", path: ["phone", "rt", "isprt", "ix", "fw", "lb"], pk: [
      { seg: ["phone", "rt"], "無線の宛先MAC": "00:00:5E:00:53:01", "無線の送信元MAC": "00:00:5E:00:53:0B", sip: ["192.168.1.20", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "64", sport: "50000", dport: "443", "SSID": "（自宅の Wi-Fi）", note: "スマホとルーターの間は 802.11 の無線のフレーム。WPA3 で暗号化されている。" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "63", sport: ["61001", "50000"], dport: "443", note: "ルーターが有線の Ethernet のフレームに詰め替えて送る。IPv4 では NAPT で送信元が 203.0.113.5:61001 に変わる。" },
      { seg: ["ix", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "55", sport: ["61001", "50000"], dport: "443", note: "途中のルーターの数だけ TTL（ホップリミット）が減っている。" },
      { seg: ["fw", "lb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "54", sport: ["61001", "50000"], dport: "443", note: "FW は「any → 192.0.2.80 TCP 443 許可」に当たるので通す。アドレスは書き換えない。" },
    ], on: ["ph-tcp", "rt-napt", "isp-assign", "isp-bgp", "ix-as", "fw-filter", "fw-dmz", "fw-did", "lb-vip", "lb-health"] },
    { t: "TLS 1.3 の握手。ロードバランサーがサーバー証明書を返し、スマホはルート証明書から署名をたどって本物の www.example.jp だと確かめる。", path: ["lb", "fw", "ix", "isprt", "rt", "phone"], on: ["ph-tls13", "ph-ecdh", "ph-aes", "ph-cert", "ph-root", "ph-ca", "ph-sig", "ph-phish", "lb-tls"] },
    { t: "暗号化した GET を送る。ロードバランサーが復号し、WAF が中身を調べてから Web サーバーへ。AP サーバーがセッションを作り、Set-Cookie（Secure・HttpOnly・SameSite）と HSTS を付けて商品ページを返す。", path: ["phone", "rt", "isprt", "ix", "fw", "lb", "waf", "web", "ap", "web", "waf", "lb", "fw", "ix", "isprt", "rt", "phone"], pk: [
      { seg: ["phone", "lb"], sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], sport: ["61001", "50000"], dport: "443", "中身": "TLS で暗号化した GET" },
      { seg: ["lb", "web"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:41", sip: ["172.16.1.1", "2001:db8:80:1::1"], dip: ["172.16.1.11", "2001:db8:80:1::11"], ttl: "64", sport: "40001", dport: "80", "中身": "平文の GET（Cookie も読める）", note: "LB が TLS を終わらせ、Web サーバーへは別の TCP の接続で送る。IP・ポート・TTL がすべて新しくなる。WAF は線の途中で中身を調べるだけ。" },
      { seg: ["web", "ap"], sip: ["172.16.1.11", "2001:db8:80:1::11"], dip: ["172.16.2.21", "2001:db8:80:2::21"], ttl: "64", sport: "40002", dport: "8080", "中身": "商品ページの部品を作る依頼", note: "Web サーバーが AP サーバーへ、また別の接続で頼む。内部 LAN の別のサブネット。" },
    ], on: ["lb-tls", "waf-inspect", "web-res", "web-setcookie", "ph-hsts", "ph-h2", "ph-tlsrec", "ap-sid", "ph-stateless"] },
    { t: "商品をカートに入れる（POST）。Cookie のセッション ID で AP サーバーが客を見分け、プレースホルダ付きの SQL で在庫を確かめる。", path: ["phone", "rt", "isprt", "ix", "fw", "lb", "waf", "web", "ap", "db"], on: ["web-post", "ph-cookie", "ap-sid", "ap-prepared", "waf-sqli", "waf-xss", "web-escape", "lb-sticky"] },
    { t: "会員ログイン。WAF はパスワードリスト攻撃を見張り、AP サーバーは多要素認証で確かめる。DB にはソルト付きでストレッチングしたハッシュ値だけがある。", path: ["phone", "rt", "isprt", "ix", "fw", "lb", "waf", "web", "ap", "db"], on: ["ap-login", "waf-stuffing", "ap-mfa", "ap-captcha", "db-pw", "db-salt", "db-stretch", "db-least", "fw-siem"] },
    { t: "ログインに成功したら、AP サーバーはセッション ID を作り直して返す（セッション固定化攻撃の対策）。しばらく操作がなければ無効にする。", path: ["db", "ap", "web", "waf", "lb", "fw", "ix", "isprt", "rt", "phone"], on: ["ap-fixation", "ap-timeout", "web-setcookie"] },
    { t: "決済画面を開く。HTML には CSRF トークンが埋めてあり、CSP で動いてよいスクリプトを自分と psp.example.com に絞る。", path: ["phone", "rt", "isprt", "ix", "fw", "lb", "waf", "web", "waf", "lb", "fw", "ix", "isprt", "rt", "phone"], on: ["ap-csrf", "web-csp", "web-nostore", "ph-samesite", "web-vuln", "web-diag", "web-patch", "web-admin"] },
    { t: "決済代行会社の JavaScript を読み込む。SRI のハッシュ値で改ざんがないことを確かめ、カード番号の入力欄は決済代行会社の iframe として出す。", path: ["phone", "rt", "isprt", "ix", "token", "ix", "isprt", "rt", "phone"], on: ["ph-js", "ph-sri", "ph-iframe", "ph-sop", "tk-js"] },
    { t: "カード番号・有効期限・セキュリティコードを入れる。値は TLS でスマホから決済代行会社へ直接送られ、ショップのサーバーは通らない（非保持化）。", path: ["phone", "rt", "isprt", "ix", "token"], pk: [
      { seg: ["phone", "rt"], sip: ["192.168.1.20", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "64", sport: "50010", dport: "443", "中身": "カード番号など（TLS で暗号化）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "63", sport: ["61010", "50010"], dport: "443", "中身": "カード番号など（TLS で暗号化）", note: "宛先はショップの 192.0.2.80 ではなく決済代行会社。ショップの FW・LB・サーバーはこの通信を一度も見ない。" },
      { seg: ["ix", "token"], sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "55", sport: ["61010", "50010"], dport: "443", "中身": "カード番号など（TLS で暗号化）" },
    ], on: ["ph-card", "ph-pan", "ph-expiry", "ph-cvc", "tk-nonret", "tk-cors", "tk-pcidss", "tk-hsm", "tk-sad"] },
    { t: "決済代行会社がカード番号をトークンに置き換えて返す。リンク型なら、この入力自体を決済代行会社の画面へ移って行う。", path: ["token", "ix", "isprt", "rt", "phone"], on: ["tk-tokenize", "tk-link", "web-redirect", "tk-saq", "tk-qsa"] },
    { t: "スマホが注文を POST する。中身はトークン・CSRF トークン・配送先だけで、カード番号は入っていない。", path: ["phone", "rt", "isprt", "ix", "fw", "lb", "waf", "web", "ap"], on: ["web-post", "ap-csrf", "tk-tokenize", "waf-cardtest"] },
    { t: "AP サーバーが決済代行会社の API を呼ぶ。トークン・金額・注文番号を JSON で送り、API キーで加盟店を名乗る。べき等キーで二重決済を防ぐ。", path: ["ap", "fw", "ix", "pspgw"], pk: [
      { seg: ["ap", "fw"], sip: ["172.16.2.21", "2001:db8:80:2::21"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "64", sport: "45000", dport: "443", "中身": "トークン・金額・注文番号（TLS で暗号化）" },
      { seg: ["fw", "ix"], sip: ["192.0.2.81", "2001:db8:80:2::21"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "63", sport: ["62000", "45000"], dport: "443", "中身": "トークン・金額・注文番号（TLS で暗号化）", note: "IPv4 では AP サーバーの私設アドレスのままでは外に出られないので、FW が送信元をショップのグローバル IP アドレスに書き換える（NAPT）。IPv6 はそのまま。" },
      { seg: ["ix", "pspgw"], sip: ["192.0.2.81", "2001:db8:80:2::21"], dip: ["198.51.100.20", "2001:db8:100::20"], ttl: "58", sport: ["62000", "45000"], dport: "443", note: "途中のルーターの数だけ TTL が減っている。" },
    ], on: ["ap-api", "ap-json", "ap-apikey", "ap-clientcert", "ap-idem", "gw-api", "fw-stateful"] },
    { t: "3DS Method。決済画面の見えない iframe から、スマホのブラウザがカード会社の ACS へ端末の情報を送る。", path: ["phone", "rt", "isprt", "ix", "acs"], on: ["gw-method", "ph-iframe", "acs-rba"] },
    { t: "3DS サーバーが AReq を国際ブランドの DS へ送り、DS がこのカードを発行したカード会社の ACS へ渡す。", path: ["pspgw", "brand", "acs"], on: ["gw-3ds", "gw-areq", "br-ds", "br-emv3ds", "acs-3ds"] },
    { t: "ACS がリスクベース認証をする。リスクが低ければフリクションレスで認証値を返す（Y）。今回は「確かめたい」と判断し、チャレンジ（C）を ARes で返す。", path: ["acs", "brand", "pspgw"], on: ["acs-rba", "acs-frictionless", "acs-challenge", "gw-areq"] },
    { t: "チャレンジ。スマホのブラウザから ACS へ CReq を直接送り、本人認証の画面でワンタイムパスワード（またはアプリの生体認証）を入れる。", path: ["phone", "rt", "isprt", "ix", "acs", "ix", "isprt", "rt", "phone"], on: ["acs-creq", "ph-verify", "ph-otp", "ph-bio", "rt-napt"] },
    { t: "ACS が結果を RReq で DS を通して 3DS サーバーへ知らせ、RRes で受け取りを返す。認証値と ECI がそろう。", path: ["acs", "brand", "pspgw"], on: ["acs-rreq", "acs-av", "acs-eci"] },
    { t: "決済代行会社が、認証値と ECI を付けたオーソリを専用線でカード会社（アクワイアラー）へ送る。アクワイアラーは国際ブランドのネットワークで発行会社へ取り次ぐ。", path: ["pspgw", "acq", "brand", "iss"], pk: [
      { seg: ["pspgw", "acq"], sip: "10.20.0.20", dip: "10.20.0.10", "回線": "専用線", "中身": "オーソリの要求（カード番号・金額・ECI・認証値）", note: "決済代行会社がトークンをカード番号に戻して送る。インターネットではなく専用線を通る。" },
      { seg: ["acq", "brand"], sip: "10.20.0.10", dip: "10.30.0.10", "回線": "ブランドのネットワーク", "中身": "オーソリの要求（カード番号・金額・ECI・認証値）", note: "アクワイアラーは電文を受け取り、自分のアドレスから国際ブランドへ送り直す。" },
      { seg: ["brand", "iss"], sip: "10.30.0.10", dip: "10.40.0.10", "回線": "ブランドのネットワーク", "中身": "オーソリの要求（カード番号・金額・ECI・認証値）", note: "カード番号の上のけたで発行会社を見分けて、もう一度送り直す。" },
    ], on: ["gw-auth", "gw-leased", "acq-route", "br-net"] },
    { t: "発行会社が利用枠を確かめ、オーソリモニタリングで不正の気配がないかを見て、承認を返す。", path: ["iss", "brand", "acq", "pspgw"], on: ["iss-limit", "iss-monitor", "iss-approval", "acs-av"] },
    { t: "決済代行会社が API の応答で承認を返す。AP サーバーは注文の登録と在庫の引き当てを1つのトランザクションで確定し、カードは下4けただけを記録する。", path: ["pspgw", "ix", "fw", "ap", "db"], on: ["gw-api", "db-tx", "db-acid", "db-trunc", "db-enc", "db-audit"] },
    { t: "Web サーバーが 303 で完了ページへ移らせ、「ご注文ありがとうございます」が出る。カード会社のアプリにも利用通知が届く。", path: ["db", "ap", "web", "waf", "lb", "fw", "ix", "isprt", "rt", "phone"], pk: [
      { seg: ["web", "lb"], sip: ["172.16.1.11", "2001:db8:80:1::11"], dip: ["172.16.1.1", "2001:db8:80:1::1"], ttl: "64", sport: "80", dport: "40001", "中身": "303 See Other（平文）" },
      { seg: ["lb", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61001", "50000"], "中身": "303 See Other（TLS で暗号化）", note: "LB がスマホとの TLS の接続に詰め直して送る。送信元は仮想 IP アドレス。" },
      { seg: ["rt", "phone"], "無線の宛先MAC": "00:00:5E:00:53:0B", "無線の送信元MAC": "00:00:5E:00:53:01", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["192.168.1.20", "2001:db8:1::20"], ttl: "54", sport: "443", dport: "50000", note: "IPv4 ではルーターが NAPT の変換表を見て、宛先をスマホの 192.168.1.20:50000 に戻し、無線のフレームで送る。" },
    ], on: ["web-status", "iss-notify"] },
    { t: "後日、商品を出荷したらショップが売上確定を頼み、決済代行会社がカード会社へ送る。オーソリで押さえた枠が売上になる。", path: ["ap", "fw", "ix", "pspgw", "acq"], on: ["gw-capture", "acq-contract", "acq-law", "iss-limit"] },
  ],
  faults: [
    {
      id: "cert-expired", l: "ショップのサーバー証明書の期限が切れている",
      after: 5,
      at: "lb",
      steps: [
        { t: "ロードバランサーが、更新し忘れて期限の切れたサーバー証明書を返す。", path: ["lb", "fw", "ix", "isprt", "rt", "phone"], on: ["lb-tls", "ph-cert"] },
        { t: "スマホは有効期限が過ぎていることに気づき、TLS の警告（アラート）を送って握手をやめる。HTTP の要求は1つも送らない。", path: ["phone"], on: ["ph-tls13", "ph-ca", "ph-sig"] },
        { t: "ブラウザは「この接続ではプライバシーが保護されません」（NET::ERR_CERT_DATE_INVALID など）と出す。HSTS が付いたサイトなので、警告を無視して進むこともできない。", path: ["phone"], on: ["ph-hsts", "ph-phish"] },
      ],
      check: "ブラウザの鍵のマークから証明書の有効期限を見る。openssl s_client -connect www.example.jp:443 -servername www.example.jp で notAfter を確かめる。",
    },
    {
      id: "web-down", l: "Web サーバーが全部止まり、LB が 503 を返す",
      after: 6,
      at: "web",
      steps: [
        { t: "更新の作業に失敗し、Web サーバーが全台とも応答しない。ロードバランサーのヘルスチェックが全台を切り離す。", path: ["lb", "waf", "web"], on: ["lb-health", "web-patch"] },
        { t: "GET はロードバランサーまで届いて復号されるが、渡せる Web サーバーが残っていない。", path: ["phone", "rt", "isprt", "ix", "fw", "lb"], on: ["lb-tls", "lb-vip"] },
        { t: "ロードバランサーが自分で 503 Service Unavailable を返し、スマホには「ただいまアクセスできません」の画面が出る。TCP と TLS は正常なので、証明書の警告は出ない。", path: ["lb", "fw", "ix", "isprt", "rt", "phone"], on: ["web-status"] },
      ],
      check: "LB の管理画面で振り分け先のヘルスチェックの状態を見る。内側から curl http://172.16.1.11/ で Web サーバーが答えるか、サービスやログを確かめる。",
    },
    {
      id: "psp-blocked", l: "FW の外向きのルールで決済の API が止まる",
      after: 15,
      at: "fw",
      steps: [
        { t: "決済代行会社が API の IP アドレスを変えたのに、FW の外向きの許可ルールを直していなかった。AP サーバーの SYN は FW の最後の拒否のルールに当たって捨てられる。", path: ["ap", "fw"], on: ["fw-filter", "ap-api"] },
        { t: "AP サーバーは返事を待って SYN を送り直し、決めた時間で API の呼び出しをあきらめる。決済の結果が分からないので注文は確定しない。", path: ["ap"], on: ["ap-idem", "db-tx"] },
        { t: "スマホには「決済処理でエラーが発生しました。時間をおいて再度お試しください」と出る。べき等キーがあるので、やり直しても二重には決済されない。", path: ["ap", "web", "waf", "lb", "fw", "ix", "isprt", "rt", "phone"], on: ["web-status", "fw-siem"] },
      ],
      check: "FW のログで、AP サーバーから決済代行会社への通信が拒否されていないかを見る。AP サーバーから curl で API の URL に届くか、名前が今どのアドレスを引くかと FW のルールを比べる。",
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
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.20（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "ショップは 192.0.2.80、決済代行会社は 198.51.100.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::20。"], ["宛先IPアドレス", 128, "ショップは 2001:db8:80::80、決済代行会社は 2001:db8:100::10。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "DNS の問い合わせなら OS が選んだ番号。"], ["宛先ポート", 16, "DNS は 53、DHCP サーバーは 67。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    tls: {
      title: "TLS 1.3 のレコード（暗号化されたもの）", src: [RFC(8446, "TLS 1.3")],
      fields: [
        ["種類（opaque_type）", 8, "外から見える中身の種類。暗号化後はいつも 23（application_data）。本当の種類は暗号の中に隠す。"],
        ["バージョン（legacy_record_version）", 16, "いつも 0x0303（TLS 1.2 の番号）。古い中継機器を通すための値で、実際の版は握手の中で決める。"],
        ["長さ", 16, "後ろに続く暗号化された部分のバイト数。最大 2^14＋256。"],
        ["暗号化された中身（encrypted_record）", 0, "HTTP のデータ（カード番号や Cookie も）と本当の種類を AEAD で暗号化したもの。末尾に改ざん検知の認証タグが付く。"],
      ],
    },
  },
};
