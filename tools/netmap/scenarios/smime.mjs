/*
  シナリオ35：那覇の taro@example.jp が、S/MIME で署名・暗号化した見積書のメールを大阪の取引先 hanako@example.com へ送る

  書き方（build.mjs が common/netmap/smime.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    tc   … 用語集を引く資格を絞る（同じ名前で意味の違う語のとき）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp・example.com）を使う。
  送る側 example.jp はプロバイダのドメイン、受ける側 example.com は取引先の会社のドメイン、
  認証局（CA）のサーバー名 ocsp.ca.example.jp・crl.ca.example.jp も仮の例。
  主役は PKI と S/MIME。SMTP の配送そのものはシナリオ2、SPF・DKIM・DMARC はそのシナリオに任せる。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });

export default {
  id: "smime",
  order: 35,
  title: "S/MIME で署名・暗号化したメールを取引先に送る",
  lead: "那覇の taro が見積書のメールに自分の秘密鍵で署名し、取引先の公開鍵で暗号化して送る。大阪の hanako のメールソフトが復号し、証明書を CA までたどって失効を確かめ、改ざんとなりすましがないことを確かめるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "ispnet", label: "プロバイダの回線", place: "okinawa", line: 0 },
    { id: "ispmail", label: "プロバイダのメールと DNS", place: "tokyo", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "pki", label: "認証局（CA）", place: "tokyo", line: 1 },
    { id: "dc", label: "取引先のデータセンター", place: "osaka", line: 0 },
    { id: "office", label: "取引先の会社", place: "osaka", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（送る人は那覇、プロバイダのメールサーバー・IX・認証局は東京・大手町あたり、
     取引先のメールサーバーと会社は大阪）。lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "送る人の自宅とプロバイダの回線", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "送信サーバー・IX・認証局", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪", sub: "取引先のデータセンターと会社", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。沖縄〜東京は海底ケーブルと基幹回線、東京〜大阪は基幹回線の東側を通る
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
    RFC(8551, "S/MIME 4.0 のメッセージ仕様"), RFC(8550, "S/MIME 4.0 の証明書の扱い"), RFC(5652, "CMS"), RFC(5083, "CMS の AuthEnvelopedData"),
    RFC(3565, "CMS での AES"), RFC(8017, "PKCS #1 v2.2"), RFC(2986, "PKCS #10"), RFC(7292, "PKCS #12"), RFC(2045, "MIME"), RFC(5280, "X.509 の証明書と CRL"), RFC(6960, "OCSP"), RFC(9580, "OpenPGP"),
    RFC(6409, "メールのサブミッション"), RFC(3207, "SMTP の STARTTLS"), RFC(4954, "SMTP AUTH"), RFC(8314, "メールの暗黙の TLS"),
    RFC(5321, "SMTP"), RFC(9051, "IMAP4rev2"), RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"),
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "pc", l: "PC", full: "PC（メールソフト）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。メールソフトがメールを書いて送る役になり、S/MIME の署名と暗号化もここで行う。",
      s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
      r: "このシナリオの出発点。taro が見積書のメールを書き、署名と暗号化をしてから送る。",
      c: [
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(791, "IPv4")],
          r: "DHCP（IPv6 では RA）でもらう。流れはシナリオ1と同じ。",
          c: [
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1::10", r: "この PC の住所。IPv4 はルーターの NAPT で 203.0.113.5 に書き換わる。",
              c: [
                { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.0.0/16 の範囲", r: "家の中だけで使えるアドレス。外へ出るときルーターがグローバル IP アドレスに置き換える。", rel: ["rt-napt"] },
                { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::10", r: "IPv6 では PC 自身がインターネットで通じるアドレスを持つので、NAPT はいらない。" },
              ],
            },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "外へ出るパケットを渡す出口。ここではブロードバンドルーター。" },
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1::1", r: "送信サーバーや OCSP レスポンダーの名前を問い合わせる先。ルーターがプロバイダのリゾルバーへ取り次ぐ。", rel: ["resolver"] },
          ],
        },
        {
          id: "pc-smime", l: "S/MIME", ly: "L7",
          r: "メールの本文を、書いた人の PC から読む人の PC まで守る（エンドツーエンド）。署名で「誰が書いたか・書き換えられていないか」、暗号化で「本人しか読めない」を作る。",
          rel: ["rpc-verify", "rpc-decrypt"],
          c: [
            { id: "pc-conf", l: "機密性", ly: "L7", r: "暗号化で守る。hanako の秘密鍵を持つ人しか本文を読めない。" },
            { id: "pc-integ", l: "完全性", ly: "L7", r: "署名で守る。途中で1文字でも変われば検証に失敗する。" },
            { id: "pc-auth", l: "真正性", ly: "L7", r: "署名と証明書で守る。本当に taro@example.jp が書いたと確かめられる。" },
            {
              id: "pc-keystore", l: "証明書と鍵の保管", t: false, ly: "L7",
              d: "メールソフトや OS が、自分の証明書と秘密鍵、相手の証明書をしまっておく場所。秘密鍵は持ち出せない設定やパスワードで守る。",
              s: [RFC(8550, "S/MIME 4.0 の証明書の扱い")],
              r: "署名に使う自分の秘密鍵と、暗号化に使う hanako の証明書がここにある。",
              c: [
                { id: "pc-mycert", l: "自分の証明書", full: "自分の証明書（taro@example.jp）", t: "デジタル証明書", ly: "L7", v: "SAN：taro@example.jp／シリアル 0x1A2B", r: "taro の公開鍵に、CA が「これは taro@example.jp の鍵」と署名したもの。署名したメールに添えて送る。", rel: ["ca-issue", "pc-certs"] },
                { id: "pc-peercert", l: "相手の証明書", full: "相手の証明書（hanako@example.com）", t: "デジタル証明書", ly: "L7", v: "SAN：hanako@example.com／シリアル 0x2B1C", r: "hanako の公開鍵が入っている。前に hanako から届いた署名つきメールに付いていたものを、アドレス帳に覚えておいた。", rel: ["pc-rsa", "rpc-reply"] },
                { id: "pc-privkey", l: "秘密鍵と公開鍵", ly: "L7", v: "RSA 2048 ビット", r: "taro の秘密鍵は署名を作るのに使い、PC の外に出さない。公開鍵は証明書に入れて配る。", rel: ["pc-sign"] },
                { id: "pc-x509", l: "X.509", ly: "L7", r: "証明書の形。持ち主の名前・公開鍵・有効期間・発行した CA・用途などを並べ、CA が署名する。下の図で中身を見る。", c: [{ id: "hdr-x509", hdr: "x509" }] },
                { id: "pc-ldap", l: "LDAP", ly: "L7", r: "相手の証明書をまだ持っていないときは、会社のディレクトリから LDAP で探す方法もある。ここでは届いた署名メールから取り込んだ。" },
                { id: "pc-p12", l: "PKCS #12", t: false, ly: "L7", v: "taro.p12（パスワードで保護）", d: "秘密鍵と証明書（とその CA の証明書）を1つのファイルにまとめ、パスワードで守って持ち運ぶための形式。拡張子は .p12 や .pfx。", s: [RFC(7292, "PKCS #12")], r: "発行された証明書を、秘密鍵と中間 CA の証明書と一緒にメールソフトへ取り込むときに使った。" },
              ],
            },
            {
              id: "pc-sign", l: "デジタル署名", ly: "L7",
              r: "本文のハッシュ値を taro の秘密鍵で署名する。taro の公開鍵で検証できれば、taro が書き、途中で変わっていないと分かる。",
              rel: ["rpc-verify"],
              c: [
                { id: "pc-hash", l: "ハッシュ関数", ly: "L7", r: "本文がどれだけ長くても決まった長さの値にする。1文字でも変われば値がまったく変わる。", c: [{ id: "pc-sha256", l: "SHA-256", ly: "L7", r: "S/MIME 4.0 で必ず使えるハッシュ関数。本文から 256 ビットの値を作る。" }] },
                { id: "pc-digest", l: "メッセージダイジェスト", ly: "L7", v: "messageDigest＝SHA-256(本文)", r: "本文のハッシュ値。署名つき属性の messageDigest に入れる。", rel: ["rpc-digcmp"] },
                {
                  id: "pc-sattrs", l: "署名つき属性", t: false, ly: "L7", v: "contentType・messageDigest・signingTime・SMIMECapabilities",
                  d: "CMS の SignerInfo の中の signedAttrs。本文のハッシュ値や署名した時刻などを並べたもので、本文そのものではなくこの並びに対して署名する。",
                  s: [RFC(5652, "CMS"), RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
                  r: "本文のハッシュ値・署名した時刻・自分が使える暗号の一覧（SMIMECapabilities）をまとめ、これを秘密鍵で署名する。",
                },
                {
                  id: "pc-signeddata", l: "SignedData", t: false, ly: "L7", v: "smime-type=signed-data",
                  d: "CMS で署名したデータの入れ物。中身、使ったハッシュ関数、証明書の一覧、署名者ごとの SignerInfo（署名つき属性と署名の値）を持つ。",
                  s: [RFC(5652, "CMS")],
                  r: "本文と taro の署名を1つにまとめる。下の図は署名者ごとの SignerInfo。",
                  rel: ["pc-multipart"],
                  c: [{ id: "hdr-signer", hdr: "signer" }],
                },
                {
                  id: "pc-certs", l: "証明書の添付", t: false, ly: "L7", v: "taro の証明書＋中間 CA の証明書",
                  d: "SignedData の certificates の欄に、署名者の証明書と、それを発行した CA の証明書を入れて送ること。受け手が手元にない証明書を補ってチェーンを組める。",
                  s: [RFC(8550, "S/MIME 4.0 の証明書の扱い")],
                  r: "hanako が taro の証明書をまだ持っていなくても検証できるよう、中間 CA の証明書まで入れる（ルートは入れなくてよい）。",
                  rel: ["rpc-chain"],
                },
                {
                  id: "pc-signtime", l: "signingTime", t: false, ly: "L7", v: "2026-12-25T10:00:00Z",
                  d: "署名つき属性の1つで、署名した人が「この時刻に署名した」と申告する時刻。署名した人の PC の時計なので、第三者の証明にはならない。",
                  s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
                  r: "いつ署名したかの目安。後から時刻を証明したいなら、時刻認証局のタイムスタンプを付ける。",
                  c: [{ id: "pc-tsa", l: "タイムスタンプ", ly: "L7", r: "時刻認証局が「この時刻にこの署名があった」と署名する。証明書が期限切れや失効になった後でも、その前に署名したと示せる。" }],
                },
                { id: "pc-smimecap", l: "SMIMECapabilities", t: false, ly: "L7", v: "AES-128 GCM・AES-256 GCM・AES-128 CBC…", d: "署名つき属性の1つで、送り手のメールソフトが使える暗号の方式を好みの順に並べたもの。受け手は返信を暗号化するとき、ここから方式を選ぶ。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "hanako が返信を暗号化するとき、taro が復号できる方式を選べる。", rel: ["rpc-reply"] },
                { id: "pc-multipart", l: "multipart/signed", t: false, ly: "L7", v: "protocol=\"application/pkcs7-signature\"", d: "本文はそのまま読める形で置き、署名だけを別の部分（smime.p7s）として添える S/MIME の書き方。クリア署名ともいう。S/MIME に対応しないソフトでも本文が読める。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "署名だけのメールならこの形がよく使われる。今回は署名の後に暗号化するので、中身ごと包む。" },
                { id: "pc-nonrep", l: "否認防止", ly: "L7", r: "秘密鍵を持つのは taro だけなので、後から「送っていない」と言いにくい。見積の金額を巡る争いでも根拠になる。" },
              ],
            },
            {
              id: "pc-hybrid", l: "ハイブリッド暗号", ly: "L7",
              r: "長い本文は速い共通鍵暗号で暗号化し、その共通鍵だけを相手の公開鍵で暗号化して添える。",
              rel: ["rpc-decrypt"],
              c: [
                {
                  id: "pc-cek", l: "内容暗号化鍵", full: "内容暗号化鍵（CEK）", t: false, ly: "L7", v: "乱数の 128 ビット",
                  d: "Content-Encryption Key。CMS で本文を暗号化するために、メール1通ごとに乱数で作る共通鍵。",
                  s: [RFC(5652, "CMS")],
                  r: "このメールのためだけに作る使い捨ての鍵。次のメールでは別の鍵になる。",
                },
                { id: "pc-symkey", l: "共通鍵暗号方式", ly: "L7", r: "暗号化と復号に同じ CEK を使う。速いので、添付ファイル付きの長い本文に向く。" },
                { id: "pc-pubkey", l: "公開鍵暗号方式", ly: "L7", r: "hanako の公開鍵で包んだ CEK は、hanako の秘密鍵でしか開けない。鍵を前もって安全に渡しておく必要がない。" },
                {
                  id: "pc-aes", l: "AES", ly: "L7", v: "AES-128 CBC", r: "CEK で署名ずみのデータを暗号化する。EnvelopedData で使う方式。",
                  c: [{ id: "pc-iv", l: "IV", full: "IV（初期化ベクトル）", t: false, ly: "L7", v: "乱数の 128 ビット", d: "ブロック暗号の CBC などで、最初のブロックに混ぜる値。同じ鍵と同じ中身でも毎回違う暗号文にするために使い、秘密にはしない。CMS の AES-CBC では暗号の方式の欄のパラメーターとして送る。", s: [RFC(3565, "CMS での AES")], r: "CBC で最初のブロックに混ぜる乱数。同じ本文でも毎回違う暗号文になる。暗号化の方式の欄に一緒に入れて送る。" }],
                },
                { id: "pc-gcm", l: "認証付き暗号", ly: "L7", v: "AES-128 GCM（AuthEnvelopedData）", r: "S/MIME 4.0 が必ず使えるよう求める方式。CBC と違い、暗号文の書き換えも見つけられる。入れ物は AuthEnvelopedData になる。" },
                { id: "pc-rsa", l: "RSA暗号", ly: "L7", v: "RSA 2048 ビット", r: "CEK を hanako の公開鍵で暗号化する（鍵の輸送）。hanako の秘密鍵でしか取り出せない。署名にも使う。", rel: ["pc-peercert", "rpc-unwrap"],
                  c: [{ id: "pc-oaep", l: "RSAES-OAEP", t: false, ly: "L7", d: "RSA で暗号化する前に、乱数を混ぜた詰め物（パディング）をする方式。古い PKCS #1 v1.5 の詰め物より攻撃に強い。", s: [RFC(8017, "PKCS #1 v2.2"), RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "S/MIME 4.0 は CEK を RSA で包むとき、v1.5 より OAEP を勧めている。" }],
                },
                { id: "pc-ecc", l: "楕円曲線暗号", ly: "L7", r: "S/MIME 4.0 では鍵の共有の ECDH も必須。RSA より短い鍵で同じ強さになる。ここでは証明書が RSA なので RSA を使う。", c: [{ id: "pc-ecdsa", l: "ECDSA", ly: "L7", v: "P-256 と SHA-256", r: "S/MIME 4.0 で必ず使える署名方式の1つ。証明書の鍵が楕円曲線ならこちらで署名する。" }] },
                {
                  id: "pc-ri", l: "RecipientInfo", t: false, ly: "L7", v: "hanako 宛て＋taro 自身宛て",
                  d: "EnvelopedData の中の、受け手ごとの欄。受け手の証明書を示す発行者名とシリアル番号、その公開鍵で暗号化した CEK を入れる。",
                  s: [RFC(5652, "CMS")],
                  r: "hanako 宛てのほかに、taro 自身の公開鍵で包んだ CEK も入れる。そうしないと送信済みフォルダのメールを taro が読めなくなる。",
                  rel: ["rpc-findri"],
                },
                {
                  id: "pc-envdata", l: "EnvelopedData", t: false, ly: "L7", v: "smime-type=enveloped-data",
                  d: "CMS で暗号化したデータの入れ物。受け手ごとの RecipientInfo と、CEK で暗号化した中身（方式と初期化ベクトル付き）を持つ。",
                  s: [RFC(5652, "CMS")],
                  r: "SignedData を丸ごと包む。署名してから暗号化するので、署名した人が誰かも外からは見えない。",
                  c: [{ id: "hdr-env", hdr: "env" }],
                },
              ],
            },
            {
              id: "pc-mime", l: "MIME", ly: "L7",
              r: "暗号文はバイナリなので、MIME の形にして Base64 で文字にし、メールに載せる。",
              c: [{ id: "pc-b64", l: "Base64", t: false, ly: "L7", v: "Content-Transfer-Encoding: base64", d: "バイナリのデータを、英大文字・小文字・数字と + / の64種の文字で表す変換。3バイトを4文字にするので、大きさは約4/3倍になる。", s: [RFC(2045, "MIME")], r: "CMS の暗号文はバイナリなので、メールで運べる文字にする。" }, { id: "pc-p7m", l: "application/pkcs7-mime", t: false, ly: "L7", v: "smime-type=enveloped-data; name=smime.p7m", d: "S/MIME の CMS のデータを入れる MIME タイプ。smime-type の値で、署名したものか暗号化したものかを示す。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "受け手のメールソフトはこれを見て S/MIME の復号を始める。S/MIME に対応しないソフトでは smime.p7m という添付に見える。" }],
            },
            {
              id: "pc-e2e", l: "エンドツーエンド暗号化", t: false, ly: "L7",
              d: "送る人の端末で暗号化し、受ける人の端末で初めて復号するやり方。途中のサーバーは中身を読めない。",
              s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
              r: "TLS（STARTTLS）は区間ごとの暗号で、サーバーの中では平文に戻る。S/MIME の本文はサーバーにためられている間も暗号文のまま。",
              rel: ["smtp-hop"],
              c: [
                {
                  id: "pc-hdrprot", l: "暗号化されないヘッダー", t: false, ly: "L7", v: "From・To・Subject・Date",
                  d: "S/MIME が守るのは MIME の中身で、外側のヘッダーは平文のまま送られる。message/rfc822 で丸ごと包めばヘッダーも守れるが、受け手の扱いは決まっていない。",
                  s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
                  r: "件名「見積書の送付」はサーバーからも見える。秘密にしたいことは件名に書かない。",
                },
                { id: "pc-order", l: "署名してから暗号化", t: false, ly: "L7", d: "S/MIME では署名と暗号化の順番を選べる。先に署名すると署名した人も暗号の中に隠れ、受け手は復号してから検証する。先に暗号化すると、復号しなくても署名を検証できるが、署名した人と中身の関係は示せない。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "見積書の中身に taro が署名したことを示したいので、先に署名してから暗号化する。" },
                { id: "pc-pgp", l: "PGP", ly: "L7", r: "同じくメールのエンドツーエンドの署名と暗号化。PGP は利用者どうしが鍵に署名し合って信頼を広げるのが基本で、S/MIME は CA の階層（PKI）で信頼を決める。互いの形式に互換はない。" },
              ],
            },
            {
              id: "pc-smtp", l: "SMTP", ly: "L7",
              r: "できあがったメールを、プロバイダの送信サーバーへ SMTP で渡す。送り方はふつうのメールと同じ。",
              c: [
                { id: "pc-starttls", l: "STARTTLS", ly: "TLS", r: "587 番に平文でつないだあと、TLS に切り替える。守られるのは PC〜送信サーバーの区間だけ。", rel: ["smtp-hop"] },
                { id: "pc-smtpauth", l: "SMTP-AUTH", ly: "L7", r: "TLS の中で ID とパスワードを送り、契約者だと認めてもらう。S/MIME の証明書とは別の認証。" },
                { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", v: "50000 → 587", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 587（サブミッション）。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
                { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.10。ルーターの NAPT で 203.0.113.5 に書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::10 のまま、書き換えなしで届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。メールの送信も OCSP の問い合わせもここを通る。",
      c: [
        { id: "rt-dnsfwd", l: "DNSの中継", full: "DNS フォワーダー（DNS の中継）", t: false, ly: "L7", d: "端末から受けた DNS の問い合わせを、プロバイダのフルサービスリゾルバーへそのまま取り次ぐ機能。DNS プロキシともいう。", s: [RFC(1034, "DNS の考え方")], r: "PC からの名前の問い合わせを、東京のリゾルバーへ取り次ぐ。", rel: ["resolver"] },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 → 203.0.113.5:61001", r: "外へ出るとき送信元の IP とポートを書き換え、返事が来たら元に戻す。IPv6 では書き換えない。", c: [{ id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダから借りた1つのアドレス。送信サーバーや OCSP レスポンダーからはこの送信元に見える。" }] },
      ],
    },

    /* ---------------- プロバイダの回線（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター（沖縄）", zone: "ispnet", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家からのパケットを、海底ケーブルと基幹回線を通るプロバイダの網で東京へ運ぶ。",
      c: [
        { id: "isp-op25b", l: "OP25B", ly: "L4", r: "契約者の回線から外への 25 番を止める。だからメールソフトはプロバイダの送信サーバーの 587 番へ送る。", rel: ["smtp-587"],
          c: [{ id: "isp-dyn", l: "動的IPアドレス", t: false, ly: "L3", v: "203.0.113.5", d: "接続のたびに変わることがある、プロバイダが一時的に貸す IP アドレス。家庭向けの回線で使う。", s: [{ label: "JPNIC「インターネット用語1分解説：OP25Bとは」", href: "https://www.nic.ad.jp/ja/basics/terms/op25b.html" }], r: "このアドレスから外への 25 番は通らない。" }],
        },
      ],
    },

    /* ---------------- プロバイダのメールと DNS（東京） ---------------- */
    {
      id: "smtp", l: "送信サーバー", full: "プロバイダの送信メールサーバー（smtp.example.jp）", zone: "ispmail", col: 0, row: 1, icon: "mail-forward", t: "MTA",
      v4: "198.51.100.25", v6: "2001:db8:25::25",
      r: "taro のメールを 587 番で受け付け、取引先の受信サーバーへ 25 番で届ける。S/MIME の中身には手を出さない（出せない）。",
      c: [
        { id: "smtp-587", l: "サブミッションポート", ly: "L4", v: "TCP 587", r: "契約者のメールソフトからの送信を受ける口。STARTTLS と SMTP-AUTH を組み合わせる。今は最初から TLS の 465 番も勧められている。", rel: ["pc-smtpauth", "isp-op25b"],
          c: [{ id: "smtp-465", l: "暗黙の TLS", t: false, ly: "TLS", v: "TCP 465", d: "決まったポートにつないだら、すぐ TLS のハンドシェイクを始めるやり方。平文で始めて切り替える STARTTLS より、メールの送信では今はこちらが勧められている。", s: [RFC(8314, "メールの暗黙の TLS")], r: "STARTTLS の切り替えを邪魔される心配がない。どちらでも、守るのはこの区間だけ。" }],
        },
        {
          id: "smtp-hop", l: "経路の暗号化", full: "経路の暗号化（区間ごとの TLS）", t: false, ly: "TLS",
          d: "STARTTLS のような TLS は、つないだ2台の間（1区間）だけを暗号化する。メールサーバーの中では復号され、次の区間は別の TLS で張り直す。",
          s: [RFC(3207, "SMTP の STARTTLS")],
          r: "PC〜送信サーバー、送信サーバー〜受信サーバーで、それぞれ別の TLS になる。サーバーの中では TLS が解けるが、本文は S/MIME の暗号文のまま。",
          rel: ["pc-e2e", "pc-starttls"],
          c: [{ id: "smtp-cert", l: "サーバ証明書", ly: "TLS", v: "SAN：smtp.example.jp", r: "TLS で使うのはサーバーの証明書。S/MIME で使う人の証明書（メールアドレス入り）とは別物。" }],
        },
        {
          id: "smtp-sees", l: "サーバーに見える範囲", t: false, ly: "L7", v: "MAIL FROM・RCPT TO・ヘッダーは見える／本文は見えない",
          d: "S/MIME で暗号化したメールでも、配送に使う封筒（MAIL FROM・RCPT TO）とヘッダーは平文。中身は smime.p7m の暗号文として運ばれる。",
          s: [RFC(5321, "SMTP"), RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
          r: "送信サーバーは宛先を見て配送できるが、見積書の中身は読めない。",
          rel: ["pc-hdrprot"],
        },
        { id: "smtp-mx", l: "MXレコード", ly: "L7", v: "example.com. MX 10 mx.example.com.", r: "宛先ドメインの受信サーバーを DNS で調べる。流れはシナリオ2と同じ。" },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（プロバイダ）", zone: "ispmail", col: 1, row: 1, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "MX や、証明書に書かれた OCSP のサーバー名（ocsp.ca.example.jp）の IP アドレスを調べる。",
      c: [
        { id: "res-a", l: "Aレコード", ly: "L7", ip: 4, v: "ocsp.ca.example.jp → 203.0.113.80", r: "OCSP レスポンダーの IPv4 アドレス。AIA の URL の名前から引く。" },
        { id: "res-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "ocsp.ca.example.jp → 2001:db8:ca::80", r: "OCSP レスポンダーの IPv6 アドレス。" },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダ・認証局・取引先のデータセンターの AS をつなぐ。経路は BGP で決まる。",
      c: [
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダ・認証局・取引先のデータセンターはそれぞれ別の AS。" },
        { id: "core-hop", l: "ホップ", t: false, ly: "L3", d: "パケットがルーターを1台通ること。経路の長さを通るルーターの台数で数える。", s: [RFC(791, "IPv4")], r: "1ホップごとに TTL（ホップリミット）が1減る。那覇から東京までは何ホップもある。" },
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "東京の IX で AS を越え、大阪へは基幹回線で運ぶ。" },
      ],
    },

    /* ---------------- 認証局（東京） ---------------- */
    {
      id: "ca", l: "認証局", full: "認証局（CA）", zone: "pki", col: 0, row: 1, icon: "shield-lock", t: "認証局",
      r: "taro と hanako の証明書を発行した CA。ルート CA の下に、メール用の証明書を発行する中間 CA がいる。",
      c: [
        { id: "ca-pki", l: "PKI", ly: "L7", r: "CA が証明書で「この公開鍵はこの人のもの」と保証し、知らない相手の公開鍵も信じて使えるようにする仕組み全体。" },
        { id: "ca-root", l: "ルート証明書", ly: "L7", v: "Example Root CA（自分で自分に署名）", r: "OS やメールソフトに最初から入っている信頼の出発点。中間 CA の証明書に署名している。", rel: ["rpc-trust"],
          c: [{ id: "ca-self", l: "自己署名証明書", t: false, ly: "L7", d: "発行者と持ち主が同じで、その証明書に入っている公開鍵に対応する秘密鍵で自分に署名した証明書。ルート CA の証明書はこの形になる。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "ルート証明書も形の上では自己署名。誰でも作れるので、前もって信頼の一覧に入っているものだけを信じる。" }],
        },
        {
          id: "ca-inter", l: "中間CA", full: "中間 CA（下位の認証局）", t: false, ly: "L7", v: "Example Mail CA",
          d: "ルート CA から証明書を発行してもらい、利用者の証明書を発行する下位の CA。ルート CA の秘密鍵をふだんは使わずに済むよう、間に置く。",
          s: [RFC(5280, "X.509 の証明書と CRL")],
          r: "taro と hanako の証明書に署名した CA。この証明書には基本制約の cA=TRUE が入っている。",
          rel: ["rpc-basic", "pc-certs"],
        },
        {
          id: "ca-issue", l: "証明書の発行", t: false, ly: "L7",
          d: "利用者が作った鍵の組の公開鍵と申請内容を CA が確かめ、有効期間・用途などを入れて CA の秘密鍵で署名し、証明書として渡すこと。",
          s: [RFC(5280, "X.509 の証明書と CRL")],
          r: "taro がメールアドレスの確認を受けて申請し、中間 CA が署名して証明書を作った。秘密鍵は taro の PC から出ていない。",
          c: [
            { id: "ca-csr", l: "CSR", full: "CSR（証明書署名要求）", t: false, ly: "L7", d: "Certificate Signing Request。申請者が作った公開鍵と名前を、対になる秘密鍵で署名して CA に送る申請のデータ。秘密鍵そのものは含まない。", s: [RFC(2986, "PKCS #10")], r: "taro の公開鍵とメールアドレスを入れて送る。秘密鍵を持っていることも示せる。" },
            { id: "ca-ra", l: "登録局", ly: "L7", r: "申請者が本当に taro@example.jp を持っているか（本人か）を確かめる係。署名そのものは CA がする。" },
            { id: "ca-hsm", l: "HSM", ly: "L7", r: "CA の秘密鍵はこの装置の中にあり、外へ出さずに証明書や CRL・OCSP の応答に署名する。" },
            { id: "ca-cps", l: "CP と CPS", ly: "L7", r: "どんな確認をしてどんな証明書を出すかの決まり。受け手はこれを見て、その CA をどこまで信じるかを決める。" },
          ],
        },
      ],
    },
    {
      id: "ocsp", l: "OCSPレスポンダー", full: "OCSP レスポンダー（ocsp.ca.example.jp）", zone: "pki", col: 1, row: 1, icon: "certificate", t: "OCSP",
      v4: "203.0.113.80", v6: "2001:db8:ca::80",
      r: "「この証明書は今も有効か」という問い合わせに、1枚ずつ答える CA のサーバー。",
      c: [
        {
          id: "ocsp-req", l: "OCSPリクエスト", t: false, ly: "L7", v: "HTTP POST（application/ocsp-request）",
          d: "調べたい証明書を CertID（発行者の名前と公開鍵のハッシュ値、シリアル番号）で示して送る問い合わせ。ふつう HTTP で送る。",
          s: [RFC(6960, "OCSP")],
          r: "証明書の AIA に書かれた http://ocsp.ca.example.jp/ へ、TCP 80 番で送る。",
          c: [
            { id: "ocsp-nonce", l: "ナンス", full: "ナンス（nonce）", t: false, ly: "L7", d: "問い合わせごとに付ける使い捨ての乱数。応答に同じ値が入っていれば、昔の応答の使い回し（リプレイ）ではないと分かる。", s: [RFC(6960, "OCSP")], r: "古い「good」の応答を攻撃者に差し込まれないようにする。" },
            { id: "ocsp-certid", l: "CertID", t: false, ly: "L7", v: "発行者名と公開鍵のハッシュ値＋シリアル 0x1A2B", d: "OCSP で調べる証明書を指す値。発行した CA の名前のハッシュ値、CA の公開鍵のハッシュ値、証明書のシリアル番号の組。", s: [RFC(6960, "OCSP")], r: "証明書を丸ごと送らず、この組だけで「どの証明書か」を伝える。" },
            { id: "hdr-ocsp", hdr: "ocsp" },
          ],
        },
        {
          id: "ocsp-status", l: "証明書の状態", t: false, ly: "L7", v: "good／revoked／unknown",
          d: "OCSP の応答の中身。good は失効していない、revoked は失効している（失効の時刻と理由つき）、unknown はその証明書を知らない。",
          s: [RFC(6960, "OCSP")],
          r: "taro の証明書も hanako の証明書も good が返る。",
          c: [{ id: "ocsp-update", l: "thisUpdate と nextUpdate", t: false, ly: "L7", v: "例：7日ごとに更新", d: "OCSP の応答や CRL が「いつ時点で正しいか」と「次の新しい情報がいつまでに出るか」を表す時刻。この間は応答をキャッシュして使える。", s: [RFC(6960, "OCSP"), RFC(5280, "X.509 の証明書と CRL")], r: "古すぎる応答は使わない。メールソフトはこの間だけ応答を覚えておく。" }],
        },
        { id: "ocsp-sig", l: "応答の署名", t: false, ly: "L7", d: "OCSP の応答は、CA の秘密鍵か、CA が OCSP 署名用（id-kp-OCSPSigning）に発行した証明書の秘密鍵で署名される。", s: [RFC(6960, "OCSP")], r: "途中で「revoked」を「good」に書き換えられても、署名の検証で見破れる。だから HTTP（平文）で運んでよい。",
          c: [{ id: "ocsp-deleg", l: "OCSP 署名用の証明書", t: false, ly: "L7", v: "extKeyUsage：id-kp-OCSPSigning", d: "CA が OCSP レスポンダーに応答の署名を任せるために発行する証明書。拡張鍵用途に id-kp-OCSPSigning が入る。", s: [RFC(6960, "OCSP")], r: "CA の秘密鍵を常時つながるサーバーに置かずに済む。" }],
        },
      ],
    },
    {
      id: "crl", l: "CRL配布点", full: "CRL の配布サーバー（crl.ca.example.jp）", zone: "pki", col: 2, row: 1, icon: "archive", t: "CRL",
      v4: "203.0.113.81", v6: "2001:db8:ca::81",
      r: "CA が失効させた証明書の一覧（CRL）を、決まった間隔で署名して置いておく。",
      c: [
        { id: "crl-dp", l: "CRL配布点の拡張", full: "CRL 配布点（CRL Distribution Points）", t: false, ly: "L7", v: "http://crl.ca.example.jp/mail.crl", d: "証明書の拡張の1つ。その証明書の失効情報を載せた CRL をどこから取れるかを URL で書く。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "メールソフトはこの URL から CRL を取ってくる。" },
        { id: "crl-entry", l: "失効した証明書", t: false, ly: "L7", v: "シリアル番号・失効日時・理由（keyCompromise など）", d: "CRL の1行。失効させた証明書のシリアル番号、失効した日時、理由（鍵の漏えい・所属の変更など）を載せる。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "調べる証明書のシリアル番号がこの一覧になければ、失効していない。",
          c: [{ id: "crl-reason", l: "失効の理由", t: false, ly: "L7", v: "keyCompromise（鍵の漏えい）など", d: "CRL の項目に付ける理由コード。鍵の漏えい（keyCompromise）、CA の鍵の漏えい、所属の変更、置き換え、業務の停止などがある。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "鍵の漏えいなら、その日時より後の署名は信じてはいけない。" }],
        },
        { id: "crl-sign", l: "CRL の署名", t: false, ly: "L7", d: "CRL は発行した CA の秘密鍵で署名される。受け手は CA の公開鍵で確かめるので、配布のサーバーや経路が信頼できなくてもよい。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "HTTP で取ってきても、CA の署名が合えば中身は本物。" },
        { id: "crl-delta", l: "デルタCRL", t: false, ly: "L7", d: "前回の完全な CRL（ベース CRL）からの差分だけを載せた CRL。全部を取り直さずに新しい失効を知れる。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "CRL が大きくなったときの工夫。OCSP を使うと、そもそも一覧を取らずに済む。" },
        { id: "crl-vs", l: "CRL と OCSP", ly: "L7", r: "CRL は一覧をまとめて取り、手元で探す。大きくなりやすく、更新の間隔だけ古い。OCSP は1枚ずつ今の状態を聞ける。" },
      ],
    },

    /* ---------------- 取引先のデータセンター（大阪） ---------------- */
    {
      id: "fw", l: "FW", full: "ファイアウォール", zone: "dc", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "データセンターと会社の出入口。メールの受信（25 番）と、社内から外への決まった通信だけを通す。",
      c: [
        {
          id: "fw-rule", l: "許可ルール", t: false, ly: "L4", v: "any → 192.0.2.25 TCP 25 許可／社内 → any TCP 80・443 許可",
          d: "通してよい通信を、送信元・宛先・プロトコル・ポート番号の組で書いた規則。上から順に当てはめ、どれにも合わなければ捨てる。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "社内の PC から OCSP・CRL（HTTP 80）へ出られないと、失効を確かめられない。",
          c: [
            { id: "fw-deny", l: "暗黙の deny", ly: "L4", r: "どのルールにも合わない通信は捨てる。OCSP の宛先を書き忘れると、ここで落ちる。" },
            { id: "fw-proxy", l: "プロキシサーバ", ly: "L7", r: "社内からの Web をプロキシ経由に限る会社では、メールソフトの OCSP・CRL もプロキシを通す設定が要る。" },
          ],
        },
        { id: "fw-dmz", l: "DMZ", ly: "L3", r: "受信サーバーと受信箱サーバーは、社内 LAN と分けたこの区画に置く。" },
        { id: "fw-napt", l: "NAPT", full: "NAPT（会社の出口）", ly: "L4", ip: 4, v: "192.168.2.20 → 192.0.2.10", r: "社内の PC が外へ出るとき、送信元を会社のグローバル IP アドレスに書き換える。" },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "行きの接続を覚えておき、その返事だけを通す。OCSP の応答も自動で戻る。" },
      ],
    },
    {
      id: "mx", l: "受信サーバー", full: "取引先の受信メールサーバー（mx.example.com）", zone: "dc", col: 1, row: 1, icon: "server-2", t: "MTA",
      v4: "192.0.2.25", v6: "2001:db8:c0::25",
      r: "example.com 宛てのメールを 25 番で受け取り、受信箱へ渡す。",
      c: [
        { id: "mx-smtp", l: "SMTP", ly: "L7", v: "TCP 25", r: "送信サーバーからのメールを 25 番で受ける。S/MIME のメールも、配送の手順はふつうのメールと同じ。", c: [{ id: "mx-tls", l: "STARTTLS", full: "STARTTLS（サーバーどうし）", ly: "TLS", r: "サーバーどうしの区間も TLS で守る。ここでも TLS は受信サーバーの中で解ける。", rel: ["smtp-hop"] }] },
        {
          id: "mx-scan", l: "中身の検査ができない", t: false, ly: "L7",
          d: "エンドツーエンドで暗号化されたメールは、受け手の秘密鍵を持たない途中のメールサーバーでは中身を読めないので、ウイルス検査や情報漏えい対策（DLP）の内容の検査ができない。",
          s: [RFC(5652, "CMS"), RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
          r: "添付のウイルスはサーバーで見つけられないので、受け手の PC で復号したあとに検査する。",
          c: [{ id: "mx-gw", l: "S/MIME ゲートウェイ", t: false, ly: "L7", d: "組織の出入口のメールサーバーで、組織の鍵を使って署名・暗号化や復号をまとめて行う方式。中身を検査できる代わりに、組織の中は平文になる。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "検査を優先する会社はこちらを選ぶ。ここでは使わず、PC どうしで暗号化する。" }, { id: "mx-dlp", l: "DLP", ly: "L7", r: "送り出すメールの中の機密情報を見つけて止める仕組み。暗号化されたメールの中身は見えないので、効かなくなる。" }],
        },
      ],
    },
    {
      id: "mbox", l: "受信箱サーバー", full: "メールボックスサーバー（imap.example.com）", zone: "dc", col: 2, row: 1, icon: "inbox", t: false,
      v4: "192.0.2.143", v6: "2001:db8:c0::143",
      d: "利用者ごとの受信箱を持ち、IMAP や POP3 で利用者にメールを読ませるサーバー。",
      s: [RFC(9051, "IMAP4rev2")],
      r: "hanako の受信箱。メールは暗号文のまま保存される。",
      c: [
        { id: "mbox-imaps", l: "IMAPS", ly: "TLS", v: "TCP 993", r: "hanako のメールソフトがメールを取り出す口。この TLS も区間の暗号で、本文は中でも S/MIME の暗号文。" },
        { id: "mbox-imap", l: "IMAP4", ly: "L7", r: "メールをサーバーに置いたまま一覧や本文を取り出す。暗号化したメールは、サーバー側の本文の検索に引っかからない。" },
        { id: "mbox-at-rest", l: "保存中も暗号文", t: false, ly: "L7", d: "S/MIME のメールはサーバーに保存されている間も暗号化されたまま。サーバーが侵入されても本文は読まれないが、サーバーで本文を検索することもできない。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "受信箱サーバーの管理者にも見積書は読めない。" },
      ],
    },

    /* ---------------- 取引先の会社（大阪） ---------------- */
    {
      id: "rpc", l: "取引先のPC", full: "取引先の PC（メールソフト）", zone: "office", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "192.168.2.20", v6: "2001:db8:2::20",
      d: "メールを受け取る利用者のパソコン。メールソフトが IMAP のクライアントになり、S/MIME の復号と署名の検証もここで行う。",
      s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
      r: "このシナリオの終点。hanako のメールソフトが復号し、証明書と署名を確かめて表示する。",
      c: [
        {
          id: "rpc-decrypt", l: "復号", t: false, ly: "L7",
          d: "暗号文を鍵で元のデータに戻すこと。ハイブリッド暗号では、まず秘密鍵で共通鍵を取り出し、その共通鍵で本文を戻す。",
          s: [RFC(5652, "CMS")],
          r: "EnvelopedData を開き、中から SignedData を取り出す。",
          rel: ["pc-hybrid"],
          c: [
            { id: "rpc-findri", l: "自分宛ての欄を探す", t: false, ly: "L7", v: "発行者 Example Mail CA・シリアル 0x2B1C", d: "RecipientInfo の発行者名とシリアル番号（または鍵の ID）を、自分の証明書と比べて、自分宛ての欄を見つけること。", s: [RFC(5652, "CMS")], r: "hanako の証明書と同じ番号の欄を選ぶ。", rel: ["pc-ri"] },
            { id: "rpc-unwrap", l: "秘密鍵で CEK を取り出す", t: false, ly: "L7", d: "受け手が自分の秘密鍵で、公開鍵暗号で包まれた内容暗号化鍵（CEK）を復号すること。", s: [RFC(5652, "CMS")], r: "hanako の秘密鍵でしかできない。", rel: ["pc-rsa"] },
            { id: "rpc-keybak", l: "暗号用の鍵のバックアップ", t: false, ly: "L7", d: "暗号化に使う鍵の組は、なくすと過去の暗号メールが読めなくなるので、バックアップや組織での鍵の預かり（キーエスクロー）をする。署名用の秘密鍵は否認防止のため、本人以外が持たないようにする。", s: [RFC(8550, "S/MIME 4.0 の証明書の扱い"), RFC(5280, "X.509 の証明書と CRL")], r: "PC が壊れても、保管してある鍵を戻せば受信箱の暗号メールを読める。" },
            { id: "rpc-av", l: "復号した後の検査", t: false, ly: "L7", d: "エンドツーエンドで暗号化された添付ファイルは、受け手の PC で復号した後にしかウイルス対策ソフトで検査できない。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様")], r: "署名が正しくても、送り手の PC が感染していれば添付は危ない。開く前に PC 側で検査する。", rel: ["mx-scan"] },
          ],
        },
        {
          id: "rpc-path", l: "証明書パス検証", ly: "L7",
          r: "taro の証明書 → 中間 CA → ルート CA と署名をたどり、どれも有効で正しい用途かを確かめる。署名の検証に使ってよい公開鍵かを決める手順。",
          c: [
            { id: "rpc-chain", l: "証明書チェーン", t: false, ly: "L7", v: "taro → Example Mail CA → Example Root CA", d: "利用者の証明書から、発行した CA の証明書を順にたどってルート CA まで並べたもの。各証明書の署名を、1つ上の CA の公開鍵で確かめる。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "SignedData に添えられた taro と中間 CA の証明書でチェーンを組む。", rel: ["pc-certs"] },
            { id: "rpc-san", l: "サブジェクト代替名", full: "サブジェクト代替名（subjectAltName）", t: false, ly: "L7", v: "rfc822Name：taro@example.jp", d: "証明書の拡張の1つで、持ち主の別の名前（メールアドレス・ホスト名など）を入れる。S/MIME ではメールアドレスをここに入れる。", s: [RFC(8550, "S/MIME 4.0 の証明書の扱い"), RFC(5280, "X.509 の証明書と CRL")], r: "From との照合はこの欄のアドレスで行う。", rel: ["rpc-from"] },
            { id: "rpc-trust", l: "トラストアンカー", ly: "L7", v: "Example Root CA", r: "hanako の PC に入っているルート証明書。チェーンがここに届けば信頼できる。自己署名の証明書をそのまま信じてはいけない。", rel: ["ca-root"] },
            { id: "rpc-validity", l: "有効期間", t: false, ly: "L7", v: "notBefore〜notAfter", d: "証明書が使える期間。証明書の validity の欄に始まり（notBefore）と終わり（notAfter）の日時が入る。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "チェーンのどの証明書も期間内かを見る。PC の時計がずれていると誤って失敗する。" },
            { id: "rpc-basic", l: "基本制約", full: "基本制約（basicConstraints）", t: false, ly: "L7", v: "中間 CA：cA=TRUE", d: "証明書の拡張の1つ。その証明書の持ち主が CA として他の証明書に署名してよいか（cA）を示す。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "利用者の証明書で別の証明書を偽造されても、cA=FALSE なのでチェーンに使えない。", rel: ["ca-inter"] },
            { id: "rpc-eku", l: "鍵の用途", full: "鍵の用途（keyUsage・extKeyUsage）", t: false, ly: "L7", v: "digitalSignature・keyEncipherment／emailProtection", d: "証明書の拡張で、その公開鍵を何に使ってよいかを示す。S/MIME の受け手は、署名の検証に digitalSignature か nonRepudiation のない証明書を使ってはいけない。", s: [RFC(8550, "S/MIME 4.0 の証明書の扱い"), RFC(5280, "X.509 の証明書と CRL")], r: "Web サーバー用の証明書など、メール用でない証明書での署名を受け付けない。" },
          ],
        },
        {
          id: "rpc-revoke", l: "失効の確認", t: "CRL と OCSP", ly: "L7",
          r: "有効期間の中でも、鍵の漏えいなどで CA が取り消した証明書は使えない。OCSP で1枚ずつ聞き、使えなければ CRL を見る。",
          rel: ["ocsp-status", "crl-entry"],
          c: [
            { id: "rpc-aia", l: "AIA", full: "AIA（機関情報アクセス）", t: false, ly: "L7", v: "OCSP：http://ocsp.ca.example.jp/", d: "Authority Information Access。証明書の拡張の1つで、OCSP レスポンダーの URL や、発行した CA の証明書の取り場所を書く。", s: [RFC(5280, "X.509 の証明書と CRL")], r: "メールソフトは taro の証明書のこの欄を見て、どこへ問い合わせるかを知る。" },
            { id: "rpc-softfail", l: "確かめられないとき", t: false, ly: "L7", d: "OCSP にも CRL にも届かず失効を確かめられないとき、失敗として止めるか、警告だけ出して進めるかはソフトの設定（方針）で決まる。", s: [RFC(5280, "X.509 の証明書と CRL"), RFC(8550, "S/MIME 4.0 の証明書の扱い")], r: "多くのメールソフトは「失効を確認できない」と警告を出す。" },
            { id: "rpc-cache", l: "失効情報のキャッシュ", t: false, ly: "L7", d: "取ってきた OCSP の応答や CRL を、次の更新の時刻（nextUpdate）まで手元に覚えておくこと。同じ CA の証明書を何度も問い合わせずに済む。", s: [RFC(8550, "S/MIME 4.0 の証明書の扱い"), RFC(6960, "OCSP")], r: "taro から次のメールが来ても、期限内なら問い合わせを省ける。", rel: ["ocsp-update"] },
          ],
        },
        {
          id: "rpc-verify", l: "署名の検証", t: false, ly: "L7",
          d: "受け手が本文のハッシュ値を計算し、署名者の公開鍵で署名を確かめること。合えば、署名者が作ったものであり、そのあと書き換えられていないと分かる。",
          s: [RFC(5652, "CMS"), RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
          r: "パス検証と失効の確認で信頼できると分かった taro の公開鍵で、SignerInfo の署名を確かめる。",
          rel: ["pc-sign"],
          c: [
            { id: "rpc-digcmp", l: "ハッシュ値の比較", t: false, ly: "L7", v: "SHA-256(届いた本文) ＝ messageDigest ？", d: "届いた本文から計算したハッシュ値と、署名つき属性の messageDigest を比べること。違えば本文が書き換えられている。", s: [RFC(5652, "CMS")], r: "本文が1文字でも変わっていれば一致しない（改ざんの検知）。", rel: ["pc-digest"] },
            { id: "rpc-sigver", l: "公開鍵で署名を確かめる", t: false, ly: "L7", d: "署名つき属性の並びに対する署名の値を、署名者の証明書の公開鍵で検証すること。秘密鍵を持つ人でなければ正しい署名は作れない。", s: [RFC(5652, "CMS")], r: "taro の秘密鍵で作った署名なので、taro の公開鍵で検証が通る。" },
            { id: "rpc-from", l: "From と証明書の照合", t: false, ly: "L7", v: "From：taro@example.jp ＝ SAN の rfc822Name", d: "メールの From（または Sender）のアドレスが、署名者の証明書のサブジェクト代替名に入ったメールアドレスと一致するかを確かめること。受け手はこれを確かめなければならない。", s: [RFC(8550, "S/MIME 4.0 の証明書の扱い")], r: "別人が自分の正しい証明書で署名し、From だけ taro に偽っても、ここで見破れる（なりすましの検知）。" },
            { id: "rpc-mitm", l: "中間者攻撃", ly: "L7", r: "公開鍵だけを渡すと、途中で攻撃者の鍵にすり替えられるおそれがある。CA の署名した証明書で鍵の持ち主を確かめるので防げる。" },
            { id: "rpc-bec", l: "ビジネスメール詐欺", ly: "L7", r: "取引先を装って振込先の変更などを頼む詐欺。署名を確かめる習慣があれば、署名のない偽のメールに気づきやすい。" },
          ],
        },
        { id: "rpc-show", l: "署名と暗号の表示", t: false, ly: "L7", d: "メールソフトが、署名の検証の結果（署名者の名前・証明書の詳細）と暗号化されていたかを印で示すこと。受け手は成功・失敗のどちらでも署名者の情報を確かめられるようにする。", s: [RFC(8550, "S/MIME 4.0 の証明書の扱い")], r: "「署名済み・暗号化」の印と、署名者 taro@example.jp を表示する。" },
        { id: "rpc-reply", l: "暗号化して返信する準備", t: false, ly: "L7", d: "署名つきメールを受け取ると、メールソフトは署名者の証明書と SMIMECapabilities（使える暗号の一覧）を覚え、その人へ暗号化したメールを送れるようになる。", s: [RFC(8551, "S/MIME 4.0 のメッセージ仕様"), RFC(8550, "S/MIME 4.0 の証明書の扱い")], r: "hanako は taro の証明書を保存し、返信を taro の公開鍵で暗号化できる。", rel: ["pc-sattrs", "pc-peercert"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "smtp"], ["isprt", "core"], ["smtp", "resolver"], ["smtp", "core"],
    ["core", "ocsp"], ["core", "crl"], ["ca", "ocsp"], ["ca", "crl"], ["core", "fw"], ["fw", "mx"], ["mx", "mbox"], ["fw", "mbox"], ["rpc", "fw"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "PC を LAN につなぎ、DHCP で IP アドレス・デフォルトゲートウェイ・DNS サーバーをもらう（流れはシナリオ1と同じ）。", path: ["pc", "rt", "pc"], on: ["pc-ipconf", "pc-addr", "pc-gw"] },
    { ip: 6, t: "PC を LAN につなぎ、ルーターの RA でプレフィックスをもらって自分の IPv6 アドレスを作る（流れはシナリオ1と同じ）。", path: ["pc", "rt", "pc"], on: ["pc-ipconf", "pc-addr", "pc-gw"] },
    { t: "taro が hanako@example.com 宛てに見積書のメールを書き、「署名」と「暗号化」を選ぶ。暗号化には hanako の公開鍵が要る。前に hanako から届いた署名つきメールの証明書を、アドレス帳に覚えてある。", path: ["pc"], on: ["pc-smime", "pc-keystore", "pc-peercert", "pc-mycert", "pc-x509", "pc-ldap", "ca-pki"] },
    { ip: 4, t: "暗号化の前に、hanako の証明書が失効していないかを確かめる。証明書の AIA にある OCSP レスポンダーへ、HTTP（TCP 80）で問い合わせる。ルーターが NAPT で送信元を書き換える。", path: ["pc", "rt", "isprt", "core", "ocsp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "203.0.113.80", ttl: "64", sport: "50010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "203.0.113.80", ttl: "63", sport: "61010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）", note: "NAPT で送信元の IP とポートが書き換わる。MAC は付け替わり、TTL は1減る。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "203.0.113.80", ttl: "62", sport: "61010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）" },
      { seg: ["core", "ocsp"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "203.0.113.80", ttl: "57", sport: "61010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）", note: "海底ケーブルと基幹回線の途中のルーターの数だけ TTL が減っている。" },
    ], on: ["ocsp-req", "ocsp-nonce", "ocsp-certid", "rpc-aia", "rt-napt", "rt-global", "rt-dnsfwd", "res-a", "core-hop"] },
    { ip: 6, t: "暗号化の前に、hanako の証明書が失効していないかを OCSP レスポンダーに HTTP（TCP 80）で問い合わせる。IPv6 では NAPT がなく、送信元のまま届く。", path: ["pc", "rt", "isprt", "core", "ocsp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:ca::80", ttl: "64", sport: "50010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:ca::80", ttl: "63", sport: "50010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:1::10", dip: "2001:db8:ca::80", ttl: "62", sport: "50010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）" },
      { seg: ["core", "ocsp"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "2001:db8:1::10", dip: "2001:db8:ca::80", ttl: "57", sport: "50010", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "hanako（シリアル 0x2B1C）", note: "途中のルーターの数だけホップリミットが減っている。" },
    ], on: ["ocsp-req", "ocsp-nonce", "ocsp-certid", "rpc-aia", "pc-gua", "res-aaaa", "core-hop"] },
    { t: "OCSP レスポンダーが good（失効していない）を、CA の鍵で署名して返す。メールソフトは応答の署名と、同じナンスが入っているかを確かめ、nextUpdate まで覚えておく。", path: ["ocsp", "core", "isprt", "rt", "pc"], on: ["ocsp-status", "ocsp-sig", "ocsp-update", "ca-hsm", "crl-vs"] },
    { t: "署名を作る。本文（見積書の添付を含む MIME）を SHA-256 にかけてメッセージダイジェストを作り、署名つき属性に入れる。その並びを taro の秘密鍵で署名し、自分の証明書と中間 CA の証明書を添えて SignedData にする。", path: ["pc"], on: ["pc-sign", "pc-hash", "pc-sha256", "pc-digest", "pc-sattrs", "pc-privkey", "pc-signeddata", "pc-certs", "pc-nonrep", "pc-signtime", "pc-smimecap", "pc-integ", "pc-auth"] },
    { t: "暗号化する。乱数で CEK を作り、SignedData を AES で暗号化する。CEK は hanako の公開鍵（RSA）で包み、taro 自身の公開鍵で包んだものも添えて EnvelopedData にする。MIME で smime.p7m の形にする。", path: ["pc"], on: ["pc-hybrid", "pc-cek", "pc-aes", "pc-gcm", "pc-rsa", "pc-ecc", "pc-ri", "pc-envdata", "pc-mime", "pc-p7m", "pc-symkey", "pc-pubkey", "pc-iv", "pc-oaep", "pc-b64", "pc-conf"] },
    { t: "暗号になるのは本文と添付だけ。From・To・件名は外側のヘッダーとして平文のまま残る。PGP も同じくエンドツーエンドだが、信頼のつくり方が CA の階層ではない。", path: ["pc"], on: ["pc-e2e", "pc-hdrprot", "pc-order", "pc-pgp"] },
    { ip: 4, t: "送信サーバー 198.51.100.25 の 587 番へ TCP の SYN を送る。ルーターが NAPT で送信元を書き換える。プロバイダの OP25B は 25 番を止めるが 587 番は通す。", path: ["pc", "rt", "isprt", "smtp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.25", ttl: "64", sport: "50000", dport: "587" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.25", ttl: "63", sport: "61001", dport: "587", note: "NAPT で送信元の IP とポートが書き換わる。" },
      { seg: ["isprt", "smtp"], dmac: "00:00:5E:00:53:25", smac: "00:00:5E:00:53:12", sip: "203.0.113.5", dip: "198.51.100.25", ttl: "62", sport: "61001", dport: "587", note: "宛先が 587 番なので OP25B に止められない。" },
    ], on: ["pc-smtp", "pc-tcphdr", "pc-ip4hdr", "rt-napt", "isp-op25b", "smtp-587"] },
    { ip: 6, t: "送信サーバー 2001:db8:25::25 の 587 番へ TCP の SYN を送る。NAPT はなく、送信元のまま届く。", path: ["pc", "rt", "isprt", "smtp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:25::25", ttl: "64", sport: "50000", dport: "587" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:25::25", ttl: "63", sport: "50000", dport: "587", note: "IPv6 ではアドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "smtp"], dmac: "00:00:5E:00:53:25", smac: "00:00:5E:00:53:12", sip: "2001:db8:1::10", dip: "2001:db8:25::25", ttl: "62", sport: "50000", dport: "587" },
    ], on: ["pc-smtp", "pc-tcphdr", "pc-ip6hdr", "isp-op25b", "smtp-587"] },
    { t: "EHLO のあと STARTTLS で TLS に切り替え、サーバー証明書が smtp.example.jp のものかを確かめる。TLS の中で SMTP-AUTH の認証が通る。この TLS が守るのは PC〜送信サーバーの区間だけ。", path: ["pc", "rt", "isprt", "smtp", "isprt", "rt", "pc"], on: ["pc-starttls", "pc-smtpauth", "smtp-hop", "smtp-cert", "smtp-465"] },
    { t: "MAIL FROM・RCPT TO・DATA でメールを渡す。送信サーバーの中で TLS は解けるが、本文は smime.p7m の暗号文。サーバーに見えるのは封筒とヘッダーだけ。", path: ["pc", "rt", "isprt", "smtp"], on: ["smtp-sees", "pc-hdrprot", "pc-e2e"] },
    { t: "送信サーバーが example.com の MX を引き、mx.example.com のアドレスを得る（流れはシナリオ2と同じ）。", path: ["smtp", "resolver", "smtp"], on: ["smtp-mx"] },
    { t: "受信サーバーの 25 番へ新しく TCP でつなぎ、STARTTLS で別の TLS を張る。IP もポートも TLS の鍵も変わるが、S/MIME の暗号文は1バイトも変わらない。", path: ["smtp", "core", "fw", "mx"], pk: [
      { seg: ["pc", "smtp"], sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.25", "2001:db8:25::25"], sport: ["61001", "50000"], dport: "587", "TLS の区間": "PC〜送信サーバー", "本文": "smime.p7m（S/MIME の暗号文）", "件名": "見積書の送付（平文）", note: "PC から受け取ったときの接続。TLS はここで終わる。" },
      { seg: ["smtp", "core"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:25", sip: ["198.51.100.25", "2001:db8:25::25"], dip: ["192.0.2.25", "2001:db8:c0::25"], ttl: "64", sport: "41000", dport: "25", "TLS の区間": "送信サーバー〜受信サーバー（別の鍵）", "本文": "smime.p7m（S/MIME の暗号文）", "件名": "見積書の送付（平文）", note: "送信サーバーがつなぎ直すので IP・ポート・TLS がすべて新しくなる。S/MIME の中身はそのまま。" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["198.51.100.25", "2001:db8:25::25"], dip: ["192.0.2.25", "2001:db8:c0::25"], ttl: "58", sport: "41000", dport: "25", "TLS の区間": "送信サーバー〜受信サーバー（別の鍵）", "本文": "smime.p7m（S/MIME の暗号文）", "件名": "見積書の送付（平文）", note: "東京から大阪までのルーターの数だけ TTL が減る。" },
      { seg: ["fw", "mx"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:31", sip: ["198.51.100.25", "2001:db8:25::25"], dip: ["192.0.2.25", "2001:db8:c0::25"], ttl: "57", sport: "41000", dport: "25", "TLS の区間": "送信サーバー〜受信サーバー（別の鍵）", "本文": "smime.p7m（S/MIME の暗号文）", "件名": "見積書の送付（平文）" },
    ], on: ["smtp-hop", "core-ix", "core-as", "fw-rule", "fw-dmz", "mx-smtp", "mx-tls"] },
    { t: "受信サーバーは中身が暗号化されているので、添付のウイルス検査ができない。そのまま hanako の受信箱に暗号文として保存する。", path: ["mx", "mbox"], on: ["mx-scan", "mx-gw", "mx-dlp", "mbox-at-rest"] },
    { t: "hanako のメールソフトが imap.example.com の 993 番に TLS でつなぎ、メールを取り出す。届いた本文はまだ smime.p7m の暗号文。", path: ["rpc", "fw", "mbox", "fw", "rpc"], pk: [
      { seg: ["rpc", "fw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:70", sip: ["192.168.2.20", "2001:db8:2::20"], dip: ["192.0.2.143", "2001:db8:c0::143"], ttl: "64", sport: "50200", dport: "993", "本文": "smime.p7m（S/MIME の暗号文）" },
      { seg: ["fw", "mbox"], dmac: "00:00:5E:00:53:62", smac: "00:00:5E:00:53:31", sip: ["192.168.2.20", "2001:db8:2::20"], dip: ["192.0.2.143", "2001:db8:c0::143"], ttl: "63", sport: "50200", dport: "993", "本文": "smime.p7m（S/MIME の暗号文）", note: "社内とデータセンターの間はファイアウォールがルーターとして中継する。MAC が付け替わり、TTL が1減る。" },
    ], on: ["mbox-imaps", "mbox-imap", "fw-stateful", "mbox-at-rest"] },
    { t: "復号する。RecipientInfo から自分の証明書と同じ発行者・シリアル番号の欄を探し、hanako の秘密鍵で CEK を取り出す。CEK で本文を戻すと、taro の SignedData が現れる。", path: ["rpc"], on: ["rpc-decrypt", "rpc-findri", "rpc-unwrap", "pc-ri", "pc-cek"] },
    { t: "証明書パス検証。添えられた taro の証明書と中間 CA の証明書で、ルート証明書（トラストアンカー）までチェーンを組む。各署名・有効期間・基本制約・鍵の用途を確かめる。", path: ["rpc"], on: ["rpc-path", "rpc-chain", "rpc-trust", "rpc-validity", "rpc-basic", "rpc-eku", "rpc-san", "ca-root", "ca-self", "ca-inter", "pc-certs"] },
    { ip: 4, t: "taro の証明書の失効を確かめる。AIA の OCSP レスポンダーへ HTTP で問い合わせる。会社のファイアウォールが NAPT で送信元を書き換える。", path: ["rpc", "fw", "core", "ocsp"], pk: [
      { seg: ["rpc", "fw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:70", sip: "192.168.2.20", dip: "203.0.113.80", ttl: "64", sport: "50300", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "taro（シリアル 0x1A2B）" },
      { seg: ["fw", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "192.0.2.10", dip: "203.0.113.80", ttl: "63", sport: "62300", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "taro（シリアル 0x1A2B）", note: "会社の出口で NAPT が送信元を 192.0.2.10 に書き換える。" },
      { seg: ["core", "ocsp"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "192.0.2.10", dip: "203.0.113.80", ttl: "58", sport: "62300", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "taro（シリアル 0x1A2B）", note: "大阪から東京までのルーターの数だけ TTL が減る。" },
    ], on: ["rpc-revoke", "rpc-aia", "ocsp-req", "fw-napt", "fw-rule"] },
    { ip: 6, t: "taro の証明書の失効を確かめる。AIA の OCSP レスポンダーへ HTTP で問い合わせる。IPv6 では送信元は書き換わらない。", path: ["rpc", "fw", "core", "ocsp"], pk: [
      { seg: ["rpc", "fw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:70", sip: "2001:db8:2::20", dip: "2001:db8:ca::80", ttl: "64", sport: "50300", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "taro（シリアル 0x1A2B）" },
      { seg: ["fw", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "2001:db8:2::20", dip: "2001:db8:ca::80", ttl: "63", sport: "50300", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "taro（シリアル 0x1A2B）", note: "IPv6 ではアドレスとポートはそのまま。ファイアウォールは許可ルールで通すだけ。" },
      { seg: ["core", "ocsp"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "2001:db8:2::20", dip: "2001:db8:ca::80", ttl: "58", sport: "50300", dport: "80", "HTTP": "POST /（application/ocsp-request）", "調べる証明書": "taro（シリアル 0x1A2B）" },
    ], on: ["rpc-revoke", "rpc-aia", "ocsp-req", "fw-rule"] },
    { t: "OCSP が good を返す。中間 CA の証明書は、CRL 配布点の拡張の URL から CRL を取り、シリアル番号が載っていないことを確かめる。", path: ["ocsp", "core", "fw", "rpc", "fw", "core", "crl", "core", "fw", "rpc"], on: ["ocsp-status", "ocsp-sig", "crl", "crl-dp", "crl-entry", "crl-sign", "crl-delta", "rpc-cache", "rpc-revoke"] },
    { t: "署名の検証。本文の SHA-256 を計算して messageDigest と比べ（改ざんの検知）、署名を taro の公開鍵で確かめ、From と証明書のメールアドレスが同じかを見る（なりすましの検知）。", path: ["rpc"], on: ["rpc-verify", "rpc-digcmp", "rpc-sigver", "rpc-from", "rpc-san", "pc-digest", "rpc-mitm", "rpc-bec"] },
    { t: "メールソフトが「署名済み・暗号化」の印を付けて見積書を表示する。taro の証明書と使える暗号の一覧を覚え、返信は taro の公開鍵で暗号化できる。", path: ["rpc"], on: ["rpc-show", "rpc-reply", "pc-smimecap", "rpc-av", "rpc-keybak", "pc-nonrep"] },
  ],
  faults: [
    {
      id: "chain-missing", l: "中間 CA の証明書が添えられていない",
      after: 18,
      at: "pc",
      steps: [
        { t: "taro のメールソフトは、証明書を取り込んだとき中間 CA の証明書を入れ忘れていた。SignedData の certificates には taro の証明書しか入っていない。", path: ["pc"], on: ["pc-certs", "pc-signeddata", "pc-mycert"] },
        { t: "hanako の PC は taro の証明書の発行者 Example Mail CA の証明書を持っておらず、ルート証明書までチェーンを組めない。AIA の CA 証明書の取り場所をたどらない作りのメールソフトだった。", path: ["rpc"], on: ["rpc-path", "rpc-chain", "rpc-trust", "rpc-aia"] },
        { t: "復号はできて本文は読めるが、メールソフトは「署名者を確認できません（発行者の証明書が見つかりません）」と警告を出す。改ざんがなくても、誰が書いたかは保証されない。", path: ["rpc"], on: ["rpc-verify", "rpc-decrypt"] },
      ],
      check: "受け取ったメールの署名の詳細（証明書の階層）で、どこでチェーンが切れているかを見る。openssl pkcs7 -print_certs で添えられた証明書を並べ、送る側は中間 CA まで含めて証明書を取り込み直す。",
    },
    {
      id: "revoked", l: "送信者の証明書が失効している",
      after: 19,
      at: "pc",
      steps: [
        { t: "taro の前の PC が盗まれ、CA は鍵の漏えいとして taro の証明書を失効させていた。ところが新しい PC に古い証明書と秘密鍵を移して使い続け、それで署名していた。", path: ["pc"], on: ["pc-mycert", "pc-privkey", "ca-ra"] },
        { t: "hanako の PC が OCSP レスポンダーに問い合わせると、revoked（失効の日時と理由 keyCompromise つき）が CA の署名付きで返る。", path: ["rpc", "fw", "core", "ocsp", "core", "fw", "rpc"], on: ["rpc-revoke", "ocsp-req", "ocsp-status", "ocsp-sig", "crl-entry", "crl-reason"] },
        { t: "メールソフトは「署名者の証明書は失効しています」と警告し、署名を無効として扱う。盗んだ鍵による偽のメールと見分けがつかないので、内容を信じてはいけない。", path: ["rpc"], on: ["rpc-verify", "rpc-softfail"] },
      ],
      check: "openssl ocsp -issuer mailca.pem -cert taro.pem -url http://ocsp.ca.example.jp/ -text で状態と失効の理由を見る。電話など別の手段で taro に確かめ、taro は新しい鍵で証明書を取り直す。",
    },
    {
      id: "ocsp-blocked", l: "ファイアウォールが OCSP・CRL の HTTP を止めている",
      after: 19,
      at: "fw",
      steps: [
        { t: "社内の PC から外への通信は Web プロキシ経由の 443 番だけ許可、と許可ルールを変えたばかりだった。OCSP の問い合わせ（TCP 80）は暗黙の拒否で捨てられ、メールソフトは返事を待ち続ける。", path: ["rpc", "fw"], on: ["rpc-revoke", "rpc-aia", "ocsp-req", "fw-rule", "fw-deny", "fw-proxy"] },
        { t: "代わりに CRL 配布点から CRL を取ろうとするが、これも HTTP（TCP 80）なので同じルールで止まる。", path: ["rpc", "fw"], on: ["crl-dp", "crl-vs", "fw-rule"] },
        { t: "復号と署名の計算は合っているが、失効を確かめられない。メールソフトは方針に従い「証明書の失効状況を確認できませんでした」と警告を出す。", path: ["rpc"], on: ["rpc-softfail", "rpc-verify"] },
      ],
      check: "社内の PC から curl -v http://ocsp.ca.example.jp/ が通るかと、ファイアウォールの拒否ログを見る。OCSP と CRL の宛先への TCP 80 を許可するか、メールソフトにプロキシを設定する。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄（ASN.1 の DER で書く欄はどれも長さが変わる） */
  headers: {
    x509: {
      title: "X.509 v3 証明書（TBSCertificate と署名）", src: [RFC(5280, "X.509 の証明書と CRL"), RFC(8550, "S/MIME 4.0 の証明書の扱い")],
      fields: [
        ["version", 0, "v3（値は 2）。拡張を使うので v3。"],
        ["serialNumber", 0, "CA が付ける通し番号。taro は 0x1A2B。OCSP と CRL はこの番号で失効を表す。"],
        ["signature", 0, "CA が署名に使った方式。例：sha256WithRSAEncryption。"],
        ["issuer", 0, "発行した CA の名前。CN=Example Mail CA。"],
        ["validity", 0, "有効期間。notBefore と notAfter。"],
        ["subject", 0, "持ち主の名前。CN=taro。メールアドレスは SAN に入れる。"],
        ["subjectPublicKeyInfo", 0, "持ち主の公開鍵と方式（RSA 2048 ビットなど）。"],
        ["extensions", 0, "keyUsage・extKeyUsage（emailProtection）・subjectAltName（rfc822Name=taro@example.jp）・basicConstraints・CRL 配布点・AIA など。"],
        ["signatureAlgorithm", 0, "上の signature と同じ方式。"],
        ["signatureValue", 0, "ここまでの TBSCertificate に対する CA の署名。1つ上の CA の公開鍵で確かめる。"],
      ],
    },
    signer: {
      title: "SignerInfo（CMS の SignedData の中）", src: [RFC(5652, "CMS"), RFC(8551, "S/MIME 4.0 のメッセージ仕様")],
      fields: [
        ["version", 0, "sid が issuerAndSerialNumber なら 1、subjectKeyIdentifier なら 3。"],
        ["sid", 0, "署名者の証明書を指す。発行者 Example Mail CA とシリアル 0x1A2B。"],
        ["digestAlgorithm", 0, "ハッシュ関数。SHA-256。"],
        ["signedAttrs", 0, "署名つき属性。contentType・messageDigest（本文の SHA-256）・signingTime・SMIMECapabilities。"],
        ["signatureAlgorithm", 0, "署名の方式。RSA（PKCS #1 v1.5）や ECDSA。"],
        ["signature", 0, "signedAttrs を DER にしたものに対する、taro の秘密鍵での署名の値。"],
        ["unsignedAttrs", 0, "署名に含めない属性（あとから付けるタイムスタンプなど）。ふつうは空。"],
      ],
    },
    env: {
      title: "EnvelopedData と KeyTransRecipientInfo", src: [RFC(5652, "CMS"), RFC(3565, "CMS での AES")],
      fields: [
        ["version", 0, "中身の作りで決まる番号（ここでは 0）。"],
        ["originatorInfo", 0, "送り手の証明書や CRL を入れられる欄。省くことが多い。"],
        ["recipientInfos：rid", 0, "受け手の証明書を指す（発行者名とシリアル番号）。hanako の 0x2B1C と taro の 0x1A2B の2つ。"],
        ["recipientInfos：keyEncryptionAlgorithm", 0, "CEK を包んだ方式。rsaEncryption（または RSAES-OAEP）。"],
        ["recipientInfos：encryptedKey", 0, "受け手の公開鍵で暗号化した CEK。"],
        ["encryptedContentInfo：contentType", 0, "暗号化した中身の種類。ここでは SignedData。"],
        ["encryptedContentInfo：contentEncryptionAlgorithm", 0, "本文の暗号の方式と初期化ベクトル（IV）。aes128-CBC。"],
        ["encryptedContentInfo：encryptedContent", 0, "CEK で暗号化した SignedData。"],
        ["unprotectedAttrs", 0, "暗号化しない属性。ふつうは空。"],
      ],
    },
    ocsp: {
      title: "OCSP リクエスト（TBSRequest）", src: [RFC(6960, "OCSP")],
      fields: [
        ["version", 0, "v1（値は 0）。"],
        ["requestorName", 0, "問い合わせた人の名前。ふつうは省く。"],
        ["requestList：hashAlgorithm", 0, "CertID を作ったハッシュ関数。SHA-1 や SHA-256。"],
        ["requestList：issuerNameHash", 0, "発行した CA の名前のハッシュ値。"],
        ["requestList：issuerKeyHash", 0, "発行した CA の公開鍵のハッシュ値。"],
        ["requestList：serialNumber", 0, "調べる証明書のシリアル番号（taro は 0x1A2B）。"],
        ["requestExtensions", 0, "ナンス（nonce）などの拡張。"],
        ["optionalSignature", 0, "問い合わせへの署名。ふつうは付けない。"],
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
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "送信サーバー 198.51.100.25、OCSP レスポンダー 203.0.113.80 など。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "送信サーバー 2001:db8:25::25、OCSP レスポンダー 2001:db8:ca::80 など。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "587（サブミッション）、OCSP は 80。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
  },
};
