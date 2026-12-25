/*
  シナリオ13：那覇の支社の PC から、会社のアカウントで東京のクラウドサービスにシングルサインオンする

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/sso.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 の example.jp・example.com）と、私設の 192.168.0.0/16 を使う。
  クラウドサービス（SP）と IdP（IDaaS）は特定の事業者ではなく、SAML 2.0 と OpenID Connect のよくある形で描く。
  会社のドメインは example.jp、IdP は idp.example.jp、クラウドサービスは app.example.com とする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const SAMLCORE = { label: "OASIS「SAML 2.0 Core」（アサーション・AuthnRequest・Response）", href: "https://docs.oasis-open.org/security/saml/v2.0/saml-core-2.0-os.pdf" };
const SAMLBIND = { label: "OASIS「SAML 2.0 Bindings」（HTTP Redirect・HTTP POST・RelayState）", href: "https://docs.oasis-open.org/security/saml/v2.0/saml-bindings-2.0-os.pdf" };
const SAMLMETA = { label: "OASIS「SAML 2.0 Metadata」（entityID・ACS・署名用の証明書）", href: "https://docs.oasis-open.org/security/saml/v2.0/saml-metadata-2.0-os.pdf" };
const OIDC = { label: "OpenID Foundation「OpenID Connect Core 1.0」", href: "https://openid.net/specs/openid-connect-core-1_0.html" };
const OIDCDISC = { label: "OpenID Foundation「OpenID Connect Discovery 1.0」（jwks_uri）", href: "https://openid.net/specs/openid-connect-discovery-1_0.html" };
const WEBAUTHN = { label: "W3C「Web Authentication Level 3」", href: "https://www.w3.org/TR/webauthn-3/" };
const CTAP22 = { label: "FIDO Alliance「Client to Authenticator Protocol 2.2」（ハイブリッド）", href: "https://fidoalliance.org/specs/fido-v2.2-ps-20250714/fido-client-to-authenticator-protocol-v2.2-ps-20250714.html" };
const NIST63B = { label: "NIST SP 800-63B-4「Authentication and Authenticator Management」", href: "https://pages.nist.gov/800-63-4/sp800-63b.html" };
const NIST207 = { label: "NIST SP 800-207「Zero Trust Architecture」（ポリシーエンジンと信頼度の判定）", href: "https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-207.pdf" };
const XMLDSIG = { label: "W3C「XML Signature Syntax and Processing 1.1」", href: "https://www.w3.org/TR/xmldsig-core1/" };

export default {
  id: "sso",
  order: 13,
  title: "会社のアカウントでクラウドサービスにシングルサインオンする",
  lead: "那覇の支社の PC のブラウザで東京のクラウドサービス（SP）を開き、大阪の IdP（認証サーバー）へ回されて多要素認証を通り、SAML アサーション（または OpenID Connect の ID トークン）を持って SP に戻り、ログインできるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "branch", label: "那覇支社LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "spz", label: "クラウドサービス（SP）", place: "tokyo", line: 1 },
    { id: "idpz", label: "IdP（IDaaS）のデータセンター", place: "osaka", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇の支社、IX とクラウドサービスは東京・大手町あたり、
     IdP は大阪のデータセンター）。lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "支社とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とクラウドサービス（SP）", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪", sub: "IdP（IDaaS）のデータセンター（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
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
    SAMLCORE, SAMLBIND, SAMLMETA, XMLDSIG, OIDC, OIDCDISC, WEBAUTHN, CTAP22, NIST63B, NIST207,
    RFC(6749, "OAuth 2.0"), RFC(7636, "PKCE"), RFC(7519, "JWT"), RFC(7515, "JWS"), RFC(7517, "JWK"),
    RFC(6238, "TOTP"), RFC(4226, "HOTP"), RFC(7644, "SCIM のプロトコル"), RFC(4511, "LDAP"),
    RFC(9110, "HTTP の意味"), RFC(6265, "Cookie"), RFC(8446, "TLS 1.3"), RFC(6066, "TLS の拡張"), RFC(9293, "TCP"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"), RFC(2131, "DHCP"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 那覇支社LAN ---------------- */
    {
      id: "pc", l: "PC", full: "支社の PC（ブラウザ）", zone: "branch", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "192.168.10.20", v6: "2001:db8:10::20",
      d: "社員が使う会社のパソコン。Web ブラウザが SP と IdP の間を行き来し、認証の結果を運ぶ役も担う。",
      s: [SAMLBIND],
      r: "このシナリオの出発点。ブラウザで https://app.example.com/ を開き、SP と IdP の間をリダイレクトで行き来する。",
      c: [
        {
          id: "pc-dhcp", l: "DHCP", ly: "L7", ip: 4, v: "192.168.10.20／GW 192.168.10.1",
          r: "社内 LAN につなぐと、支社ルーターの DHCP サーバーから IP アドレス・デフォルトゲートウェイ・DNS サーバーをもらう。",
          rel: ["gw-dhcpd"],
          c: [
            { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.10.20", r: "支社の中だけで使うアドレス。外へ出るときは支社ルーターが NAPT で置き換える。", rel: ["gw-napt"] },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "SP も IdP も支社の外なので、パケットはすべて支社ルーターに渡す。" },
          ],
        },
        {
          id: "pc-dns", l: "DNS", ly: "L7",
          r: "app.example.com と idp.example.jp の IP アドレスを調べる。偽の答えに誘導されても、TLS の証明書の確認で見破る。",
          c: [
            { id: "pc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "app.example.com → 198.51.100.10", r: "SP の IPv4 アドレス。IdP は 192.0.2.50。" },
            { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "app.example.com → 2001:db8:100::10", r: "SP の IPv6 アドレス。IdP は 2001:db8:50::50。" },
          ],
        },
        {
          id: "pc-https", l: "HTTPS", ly: "TLS",
          r: "SP にも IdP にも TLS で暗号化してつなぐ。アサーションやトークンを途中で盗み見られないための前提になる。",
          rel: ["sp-front", "idp-front"],
          c: [
            {
              id: "pc-tcp", l: "TCP", ly: "L4", v: "50000 → 443",
              r: "まず相手の 443 番と3ウェイハンドシェイクで接続を作る。",
              c: [
                { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK の3回で接続ができる。SP にも IdP にも、別々に接続を作る。" },
                { id: "pc-wellknown", l: "ウェルノウンポート", ly: "L4", v: "443（HTTPS）", r: "SP も IdP も、決まった 443 番で待ち受ける。" },
                { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 443（HTTPS）。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
              ],
            },
            {
              id: "pc-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
              r: "1往復で鍵を決め、以後の HTTP をすべて暗号化する。",
              c: [
                { id: "pc-certverify", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS", r: "相手が本物の app.example.com・idp.example.jp かを、認証局の署名をたどって確かめる。偽の IdP に入力しないための最初の守り。", c: [{ id: "pc-rootcert", l: "ルート証明書", ly: "TLS", r: "OS やブラウザに最初から入っている信頼の出発点。ここから証明書の署名をたどる。" }] },
                { id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "idp.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "IDaaS は多くの会社の IdP を同じ設備で動かすので、名前で正しい証明書を出させる。" },
                { id: "pc-ecdh", l: "ECDH", ly: "TLS", r: "PC とサーバーが公開値を交換し、それぞれが同じ鍵を計算する。鍵そのものは流れない。" },
                { id: "pc-aead", l: "AEAD", ly: "TLS", v: "AES-128-GCM", r: "暗号化と改ざんの検出を一度に行う。アサーションもこれで守られて運ばれる。" },
                { id: "pc-record", l: "TLSレコード", t: false, ly: "TLS", d: "TLS が運ぶデータの単位。5バイトのヘッダー（種類・版・長さ）の後ろに、暗号化した中身が続く。", s: [RFC(8446, "TLS 1.3")], r: "HTTP のリクエストもアサーションも、この中に暗号化して入る。", c: [{ id: "hdr-tls", hdr: "tls" }] },
              ],
            },
            {
              id: "pc-encap", l: "カプセル化", ly: "L3",
              r: "HTTP → TLS → TCP → IP の順に包んで送り出す。",
              c: [
                { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.10.20。支社ルーターで 203.0.113.5 に書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:10::20 のまま、書き換えなしで SP や IdP に届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
                { id: "pc-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "署名付きのアサーションは数 KB になるので、いくつもの TCP セグメントに分けて運ぶ。" },
              ],
            },
          ],
        },
        {
          id: "pc-browser", l: "Webブラウザ", ly: "L7",
          r: "SP と IdP は直接は話さず（SAML の場合）、ブラウザが 302 のリダイレクトと自動送信のフォームで両者の間を運ぶ。",
          c: [
            {
              id: "pc-redirect", l: "リダイレクト", t: false, ly: "L7", v: "302 Found／Location: https://idp.example.jp/saml/sso?SAMLRequest=…",
              d: "HTTP のステータスコード 3xx と Location ヘッダーで、ブラウザに別の URL を開き直させること。",
              s: [RFC(9110, "HTTP の意味")],
              r: "SP は 302 で、AuthnRequest を URL に入れたまま IdP へブラウザを向かわせる（HTTP Redirect バインディング）。",
              rel: ["sp-authnreq"],
              c: [
                { id: "pc-status", l: "ステータスコード", ly: "L7", v: "302 Found", r: "「別の場所を見て」という応答。ブラウザは Location の URL へ自動で GET し直す。" },
                { id: "pc-url", l: "URL", ly: "L7", v: "SAMLRequest=（圧縮して Base64）&RelayState=…", r: "AuthnRequest は圧縮して Base64 にし、URL のクエリに入れて運ぶ。" },
              ],
            },
            {
              id: "pc-post", l: "自動送信フォーム", t: false, ly: "L7", v: "POST https://app.example.com/saml/acs",
              d: "IdP が返す HTML のフォームを、スクリプトで自動的に送信させる方法。SAML の HTTP POST バインディングで、大きく署名付きのアサーションを運ぶのに使う。",
              s: [SAMLBIND],
              r: "IdP から受け取った SAMLResponse を、そのまま SP の ACS へ POST する。",
              rel: ["sp-acs"],
            },
            {
              id: "pc-cookie", l: "Cookie", t: false, ly: "L7", v: "Cookie: sid=…",
              d: "サーバーが Set-Cookie で渡した値を、ブラウザが同じサイトへの次の要求から付けて送る仕組み。ログイン状態を保つのに使う。",
              s: [RFC(6265, "Cookie")],
              r: "SP のセッションと IdP のセッションは別々の Cookie。サイトが違うので、互いの Cookie は送られない。",
              rel: ["sp-session", "idp-session"],
            },
          ],
        },
        {
          id: "pc-webauthn", l: "WebAuthn", ly: "L7",
          r: "IdP の JavaScript から呼ばれ、ブラウザが認証器（スマホ）に署名を頼む。",
          rel: ["ph-fido", "idp-fido"],
          c: [
            { id: "pc-origin", l: "オリジンの確認", t: false, ly: "L7", v: "https://idp.example.jp", d: "WebAuthn でブラウザが、今のページのオリジン（スキーム・ホスト・ポート）を署名の対象に入れ、登録したサイト（RP ID）と合うときだけ認証器を使わせること。", s: [WEBAUTHN], r: "偽サイト idp-example.jp.attacker.example では鍵が使われない。これがフィッシングに強い理由。", c: [{ id: "pc-phish", l: "フィッシング", ly: "L7", r: "本物そっくりのログイン画面に ID とパスワードを入れさせる攻撃。IdP の入口が1つなので狙われやすい。" }] },
            { id: "pc-ctap", l: "CTAP", ly: "L7", v: "ハイブリッド（QR コード＋Bluetooth）", r: "PC とスマホの間で認証器を呼び出す手順。画面の QR コードをスマホで読み、Bluetooth で近くにいることを確かめる。", rel: ["ph-ble"] },
          ],
        },
      ],
    },
    {
      id: "phone", l: "スマホ", full: "社員のスマホ（認証器）", zone: "branch", col: 0, row: 0, icon: "device-mobile", t: false,
      d: "多要素認証の「持っているもの」になる端末。ワンタイムパスワードのアプリや、パスキー（FIDO の秘密鍵）を入れておく。",
      s: [NIST63B],
      r: "パスワードに加える2つめの要素。ワンタイムパスワードを表示するか、FIDO の認証器として署名する。",
      c: [
        {
          id: "ph-otp", l: "ワンタイムパスワード", ly: "L7", v: "6けた、30秒ごとに変わる",
          r: "IdP と共有した秘密の値と今の時刻から6けたの数を作る（TOTP）。社員がそれを画面に打ち込む。",
          rel: ["idp-mfa"],
          c: [
            {
              id: "ph-totp", l: "TOTP", t: false, ly: "L7", v: "HMAC-SHA-1（秘密の値, 時刻÷30秒）",
              d: "Time-based One-Time Password。共有した秘密の鍵と、決まった間隔（ふつう30秒）で区切った時刻から HMAC で計算するワンタイムパスワード。",
              s: [RFC(6238, "TOTP"), RFC(4226, "HOTP")],
              r: "通信なしで計算できるので、スマホが圏外でも使える。",
              rel: ["ph-seed"],
              c: [
                { id: "ph-hmac", l: "HMAC", ly: "L7", r: "秘密の鍵と時刻を混ぜたハッシュ値から6けたを切り出す。鍵を知らなければ次の値は予想できない。" },
                { id: "ph-seed", l: "秘密の値の登録", t: false, ly: "L7", v: "otpauth://totp/…?secret=…", d: "TOTP を使い始めるとき、IdP が作った秘密の鍵を QR コードで表示し、認証アプリに読み込ませて共有する手順。", s: [RFC(6238, "TOTP")], r: "最初に一度だけ共有する。この値が漏れると、誰でも同じ6けたを作れてしまう。" },
                { id: "ph-ntp", l: "NTP", ly: "L7", r: "スマホと IdP の時計がずれると値が合わない。どちらも NTP で時刻を合わせ、IdP は前後1区間ほどのずれを許す。" },
              ],
            },
          ],
        },
        {
          id: "ph-fido", l: "パスキー", ly: "L7",
          r: "IdP 用の秘密鍵をスマホの中に持ち、IdP から来たチャレンジに署名する。秘密鍵はスマホから出ない。",
          rel: ["pc-webauthn", "idp-fido"],
          c: [
            { id: "ph-bio", l: "生体認証", ly: "L7", v: "指紋・顔", r: "署名の前に本人かを確かめる（ユーザー検証）。指紋の情報は IdP へは送らない。", c: [
              { id: "ph-far", l: "他人受入率", ly: "L7", r: "他人を本人と誤って通してしまう割合。低いほど安全。" },
              { id: "ph-frr", l: "本人拒否率", ly: "L7", r: "本人なのに通らない割合。他人受入率を下げるとこちらが上がりやすい。" },
            ] },
            { id: "ph-authr", l: "認証器", tc: ["ccna"], ly: "L7", r: "本人であることを示すために持つもの。ここではスマホが FIDO の認証器になる。" },
            { id: "ph-sync", l: "パスキーの同期", t: false, ly: "L7", d: "パスキーの秘密鍵を、端末の事業者のクラウドを通して、同じ利用者の別の端末へ暗号化して写すこと。機種変更しても使い続けられる。", s: [WEBAUTHN, NIST63B], r: "会社の方針で、同期するパスキーを許すか、端末から出ない鍵だけにするかを決める。" },
            { id: "ph-keypair", l: "公開鍵暗号方式", ly: "L7", r: "登録のときに鍵の組を作り、公開鍵だけを IdP に預ける。IdP が漏えいしても秘密鍵は盗めない。" },
            { id: "ph-ble", l: "Bluetooth", ly: "L2", r: "ハイブリッドで、スマホが PC の近くにいることを確かめる。署名のデータ自体は暗号化した中継経由で運ぶ。", rel: ["pc-ctap"] },
          ],
        },
      ],
    },
    {
      id: "gw", l: "支社ルーター", full: "支社のルーター（UTM）", zone: "branch", col: 1, row: 1, icon: "router", t: false,
      d: "支社の LAN とプロバイダの回線をつなぐルーター。ファイアウォールなどの機能を1台にまとめた UTM であることが多い。",
      s: [RFC(3022, "NAPT")],
      r: "支社の出口。社内の PC の通信を、支社のグローバル IP アドレスにまとめてインターネットへ出す。",
      c: [
        {
          id: "gw-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.10.20:50000 ⇔ 203.0.113.5:61001",
          r: "送信元を支社のグローバル IP アドレス 203.0.113.5 に書き換える。IdP の条件付きアクセスはこのアドレスで「社内から」と見分ける。",
          rel: ["idp-ca"],
        },
        { id: "gw-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダから割り当てられた支社のアドレス。IdP にはこれを「支社の場所」として登録しておく。" },
        { id: "gw-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.10.100〜199", r: "PC に IP アドレス・デフォルトゲートウェイ・DNS サーバーを配る。", rel: ["pc-dhcp"] },
        { id: "gw-utm", l: "UTM", ly: "L7", r: "ファイアウォール・IPS・URL フィルタリングなどを1台にまとめた機器。支社のように専任の管理者がいない拠点に向く。" },
        { id: "gw-fw", l: "ステートフルインスペクション", ly: "L4", r: "内側から始めた HTTPS の通信を覚え、その戻りだけを通す。" },
      ],
    },

    /* ---------------- プロバイダ・インターネット ---------------- */
    {
      id: "isprt", l: "ISPルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "プロバイダが利用者の回線を収容し、インターネットへ中継するルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "支社の回線を受け、海底ケーブルと基幹回線を通って東京の IX へ運ぶ。",
      c: [
        { id: "isp-rtable", l: "ルーティングテーブル", ly: "L3", r: "宛先 198.51.100.0/24（SP）や 192.0.2.0/24（IdP）への次の行き先を引き、本土へ送る。" },
        { id: "isp-cable", l: "海底ケーブル", t: false, ly: "L2", v: "八重瀬町〜宮崎", d: "海の底に敷いた光ファイバーの通信回線。沖縄と九州の間は複数のルートで結ばれている。", s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }], r: "那覇から本土へは、このケーブルを通って光の信号で運ばれる。" },
        { id: "isp-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを通るたびに1減らし、ループするパケットを捨てる（IPv6 ではホップリミット）。" },
      ],
    },
    {
      id: "core", l: "BGPルーター", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "AS どうしをつなぎ、BGP で交換した経路に従ってパケットを中継するルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "IX で SP のネットワークと IdP のネットワークに経路を振り分ける。SP と IdP の裏の通信もここを通る。",
      c: [
        { id: "core-bgp", l: "BGP", ly: "L3", r: "東京の SP 宛ても大阪の IdP 宛ても、AS ごとに交換した経路から次の行き先を選ぶ。" },
        {
          id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3",
          d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。",
          s: [RFC(4271, "BGP-4")],
          r: "プロバイダ・SP・IdP はそれぞれ別の AS。パケットは AS をまたいで届く。",
          c: [{ id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "東京の IX でプロバイダと SP の AS がつながり、IdP へは基幹回線で大阪へ向かう。" }],
        },
      ],
    },

    /* ---------------- クラウドサービス（SP） ---------------- */
    {
      id: "sp", l: "SP", full: "クラウドサービス（SP）", zone: "spz", col: 0, row: 1, icon: "cloud", t: "SP", tc: ["sc"],
      v4: "198.51.100.10", v6: "2001:db8:100::10",
      r: "社員が使いたい業務のクラウドサービス（SaaS）。自分ではパスワードを持たず、本人確認は IdP に任せる。",
      c: [
        {
          id: "sp-front", l: "SaaS", ly: "L7", v: "https://app.example.com/",
          r: "多くの会社が同じサービスを共有する。どの会社の IdP へ回すかは、入力したメールアドレスのドメイン（example.jp）で決める。",
          c: [
            { id: "sp-tenant", l: "マルチテナント", ly: "L7", v: "テナント example.jp → IdP idp.example.jp", r: "会社（テナント）ごとに、信頼する IdP と証明書を設定しておく。" },
            { id: "sp-shared", l: "クラウドサービスの責任共有モデル", ly: "L7", r: "サービスの安全は SP の事業者が、誰にどの権限を与えるか・IdP の設定は利用する会社が責任を持つ。" },
          ],
        },
        {
          id: "sp-saml", l: "SAML", ly: "L7",
          r: "SP と IdP が認証の結果を XML でやり取りする決まり。ここでは SP から始める SP-initiated の形。",
          rel: ["idp-saml"],
          c: [
            { id: "sp-xml", l: "XML", ly: "L7", r: "SAML のメッセージとアサーションは XML で書く。OpenID Connect は JSON。" },
            { id: "sp-init", l: "SP-initiated", t: "SP-initiated と IdP-initiated", ly: "L7", r: "利用者が先に SP を開き、SP が IdP へ回す。逆に IdP のポータルから始める形もある。" },
            {
              id: "sp-authnreq", l: "AuthnRequest", t: false, ly: "L7", v: "ID=\"_a1b2…\" Issuer=https://app.example.com/",
              d: "SP が IdP に「この利用者を認証して、結果を ACS に返して」と頼む SAML のメッセージ。要求ごとに ID を付ける。",
              s: [SAMLCORE],
              r: "302 の URL に入れて IdP へ送る。ID は戻ってきた応答と照らし合わせるために覚えておく。",
              c: [{ id: "sp-relay", l: "RelayState", t: false, ly: "L7", v: "RelayState=/reports", d: "SAML のメッセージと一緒に往復させる値。SP はこれでログイン後に戻す元のページなどを思い出す。80バイトまで。", s: [SAMLBIND], r: "社員が最初に開こうとしたページを覚えておき、ログイン後にそこへ戻す。" }],
            },
            {
              id: "sp-meta", l: "メタデータ", t: false, ly: "L7", v: "entityID・SSO の URL・ACS の URL・署名用の証明書",
              d: "SAML の相手について、名前（entityID）・メッセージの宛先 URL・署名を確かめる証明書などを書いた XML。事前に交換して信頼関係を作る。",
              s: [SAMLMETA],
              r: "導入のときに IdP と交換した。届いたアサーションの署名は、ここにある IdP の証明書で確かめる。",
              rel: ["idp-fed"],
              c: [{ id: "sp-entityid", l: "entityID", t: false, ly: "L7", v: "https://app.example.com/", d: "SAML の SP や IdP を世界で1つに見分ける名前。ふつう URL の形で書く。", s: [SAMLMETA], r: "AuthnRequest の Issuer と、アサーションの Audience に入る。" }],
            },
          ],
        },
        {
          id: "sp-acs", l: "ACS", full: "ACS（Assertion Consumer Service）", t: false, ly: "L7", v: "https://app.example.com/saml/acs",
          d: "SP の中で、IdP からの SAML の応答（アサーション）を受け取って確かめる窓口の URL。",
          s: [SAMLCORE, SAMLMETA],
          r: "ブラウザが POST してきた SAMLResponse を受け取り、全部の確認が通ったときだけログインさせる。",
          rel: ["pc-post", "idp-assert"],
          c: [
            {
              id: "sp-verify", l: "XML 署名の検証", t: "XML 署名", ly: "L7",
              r: "IdP の公開鍵で署名を確かめる。ブラウザの中で1文字でも書き換えると通らない。",
              rel: ["idp-xmlsig"],
              c: [
                { id: "sp-digsig", l: "デジタル署名", ly: "L7", r: "アサーションのハッシュ値を IdP の秘密鍵で署名したもの。改ざんがないことと、IdP が作ったことが分かる。" },
                { id: "sp-hash", l: "ハッシュ関数", ly: "L7", v: "SHA-256", r: "アサーションの中身から決まった長さの値を作る。中身が変われば値も変わる。" },
                { id: "sp-cert", l: "デジタル証明書", ly: "L7", r: "IdP の署名用の公開鍵を入れた証明書。メタデータで受け取り、テナントの設定に登録しておく。" },
                { id: "sp-certroll", l: "署名用証明書の更新", t: false, ly: "L7", d: "IdP の署名用の鍵と証明書を期限前に取り替えること。新旧の証明書をしばらく両方登録しておき、切り替えても署名の確認が止まらないようにする。", s: [SAMLMETA], r: "期限切れを見落とすと、全社員が SP にログインできなくなる。" },
              ],
            },
            {
              id: "sp-checks", l: "条件の確認", t: false, ly: "L7", v: "Issuer・Audience・Recipient・InResponseTo・NotOnOrAfter",
              d: "SAML のアサーションを受け入れる前に、発行者・宛先・有効期間・どの要求への応答かなどが自分の期待どおりかを確かめること。",
              s: [SAMLCORE],
              r: "署名が正しくても、別の SP 宛てや期限切れ、頼んでいない応答は受け付けない。",
              c: [
                { id: "sp-replay", l: "リプレイ攻撃", ly: "L7", r: "盗んだアサーションの使い回し。有効期間を数分にし、使ったアサーションの ID を覚えて2回目を断る。" },
                { id: "sp-clock", l: "時刻のずれ", t: false, ly: "L7", v: "許すずれ：例 数分", d: "アサーションの NotBefore・NotOnOrAfter を比べるとき、SP と IdP の時計の違いを見込んで少しだけ許す幅。", s: [SAMLCORE], r: "SP と IdP がどちらも NTP で時刻を合わせていないと、正しいアサーションも断ってしまう。" },
              ],
            },
          ],
        },
        {
          id: "sp-session", l: "セッションID", ly: "L7", v: "Set-Cookie: sid=…; Secure; HttpOnly; SameSite=Lax",
          r: "確認が通ったら SP が自分のセッションを作り、Cookie で渡す。以後は IdP に聞かずにこれでログインを保つ。",
          rel: ["pc-cookie"],
          c: [
            { id: "sp-regen", l: "セッションIDの再発行", ly: "L7", r: "ログインの前後でセッション ID を作り直し、セッション固定化攻撃を防ぐ。" },
            { id: "sp-secure", l: "cookieのSecure属性", ly: "L7", r: "HTTPS のときだけ Cookie を送らせ、平文の通信で漏れないようにする。" },
            { id: "sp-hijack", l: "セッションハイジャック", ly: "L7", r: "セッション ID を盗まれると、多要素認証を通らずになりすまされる。SSO でもセッションの守りは別に必要。" },
            { id: "sp-httponly", l: "HttpOnly 属性", ly: "L7", r: "スクリプトから Cookie を読ませず、XSS でセッション ID を盗まれにくくする。" },
            { id: "sp-samesite", l: "SameSite 属性", ly: "L7", r: "別サイトからの要求に Cookie を付けない。IdP からの POST はサイトをまたぐので、ACS の確認は Cookie に頼らず InResponseTo などで行う。" },
          ],
        },
        {
          id: "sp-authz", l: "ロールベースアクセス制御", ly: "L7", v: "group=経理 → 閲覧と編集",
          r: "アサーションの属性に入った部署やグループで、SP の中で何ができるかを決める（認可）。",
          rel: ["idp-attr"],
          c: [
            { id: "sp-authnz", l: "認証と認可", ly: "L7", r: "誰かを確かめる（認証）のは IdP、何をさせるかを決める（認可）のは SP。" },
            { id: "sp-least", l: "最小特権", ly: "L7", r: "仕事に要る権限だけを与える。異動したらグループの属性が変わり、権限も変わる。" },
            { id: "sp-scim", l: "SCIM", ly: "L7", v: "POST /scim/v2/Users", r: "IdP が入社・異動・退職に合わせて SP のアカウントを作り・直し・消す。退職者のアカウントが残らない。", rel: ["dir-dirlink"] },
          ],
        },
        {
          id: "sp-oidc", l: "OpenID Connect", ly: "L7",
          r: "SAML の代わりに使えるもう1つの方式。結果は JSON の ID トークンで受け取る。",
          rel: ["idp-oidc"],
          c: [
            { id: "sp-oauth", l: "OAuth 2.0", ly: "L7", r: "OpenID Connect の土台。OAuth 2.0 だけでは「何をしてよいか」（認可）しか分からず、「誰か」は ID トークンで足す。" },
            { id: "sp-atrt", l: "アクセストークンとリフレッシュトークン", ly: "L7", r: "SP が IdP 側の API（予定表など）を使うときの資格。ログインの確認には使わず、ID トークンで行う。" },
            {
              id: "sp-code", l: "認可コードグラント", ly: "L7", v: "response_type=code&scope=openid&state=…&nonce=…",
              r: "ブラウザには使い捨ての認可コードだけを返させ、ID トークンは SP が IdP から直接（裏の通信で）受け取る。",
              c: [
                { id: "sp-scope", l: "スコープ", tc: ["sc"], ly: "L7", v: "openid email profile", r: "openid を入れると OpenID Connect になり、ID トークンが発行される。" },
                { id: "sp-pkce", l: "PKCE", ly: "L7", v: "code_challenge=…（S256）", r: "認可コードを途中で盗まれても、元の値を知らない者はトークンに換えられない。" },
                { id: "sp-state", l: "state と nonce", t: false, ly: "L7", d: "state は要求と戻りを結び付けて CSRF を防ぐ値、nonce は ID トークンに入れ直させて使い回しを防ぐ値。どちらも SP が毎回ランダムに作る。", s: [OIDC, RFC(6749, "OAuth 2.0")], r: "戻ってきた値が送った値と同じかを確かめる。", rel: ["sp-csrf"] },
              ],
            },
            {
              id: "sp-idtoken", l: "ID トークン", ly: "L7", v: "iss・sub・aud・exp・nonce",
              r: "IdP の署名付きの JWT。SP は署名・発行者・宛先・期限・nonce を確かめてから使う。",
              c: [
                { id: "sp-jwt", l: "JWT", ly: "L7", r: "ヘッダー・ペイロード・署名を Base64url にして . でつないだ文字列。", c: [{ id: "hdr-jwt", hdr: "jwt" }, { id: "sp-jws", l: "JWS と JWE", ly: "L7", r: "ID トークンはふつう署名だけの JWS。中身は読めるが、書き換えると署名が合わない。" }] },
                { id: "sp-jwks", l: "JWK Set", t: false, ly: "L7", v: "https://idp.example.jp/.well-known/jwks.json", d: "公開鍵を JSON で表した JWK を並べたもの。OpenID Connect では IdP が jwks_uri で公開し、ID トークンの署名を確かめるのに使う。", s: [RFC(7517, "JWK"), OIDCDISC], r: "ヘッダーの kid に合う IdP の公開鍵を取り出して署名を確かめる。" },
                { id: "sp-csrf", l: "CSRF", ly: "L7", r: "攻撃者の認可コードで被害者をログインさせるなどの偽の要求。state の照合で防ぐ。" },
              ],
            },
          ],
        },
        {
          id: "sp-slo", l: "シングルログアウト", t: false, ly: "L7", v: "LogoutRequest／LogoutResponse",
          d: "1つのサービスでログアウトしたとき、IdP を通して、同じ IdP のセッションでログインしているほかの SP のセッションもまとめて終わらせる仕組み。",
          s: [SAMLCORE],
          r: "SP のログアウトだけでは IdP のセッションが残り、次はパスワードなしで入れてしまう。共用の PC では IdP からもログアウトする。",
          rel: ["idp-session"],
        },
      ],
    },

    /* ---------------- IdP（IDaaS） ---------------- */
    {
      id: "idp", l: "IdP", full: "IdP（IDaaS の認証サーバー）", zone: "idpz", col: 0, row: 1, icon: "shield-lock",
      v4: "192.0.2.50", v6: "2001:db8:50::50",
      r: "会社のアカウントで本人を確かめ、その結果を署名付きで SP に渡す。社員はここで1回ログインすれば、つないだ全部の SP を使える。",
      c: [
        {
          id: "idp-front", l: "IDaaS", ly: "L7", v: "https://idp.example.jp/",
          r: "IdP の機能をクラウドで使う。ログインの入口が1つになるので、多要素認証や条件付きアクセスをここでまとめてかけられる。",
          c: [
            { id: "idp-sso", l: "シングルサインオン", ly: "L7", r: "1回の認証で複数の SP を使える。SP ごとのパスワードがなくなり、使い回しも減る。" },
            { id: "idp-fed", l: "アイデンティティ連携", ly: "L7", r: "会社（IdP）と SP という別の組織が、メタデータを交換して互いを信頼する。", rel: ["sp-meta"] },
            { id: "idp-spof", l: "単一障害点", ly: "L7", r: "IdP が止まると、つないだ全部の SP にログインできなくなる。IDaaS は複数のデータセンターで冗長化する。" },
          ],
        },
        {
          id: "idp-pw", l: "パスワード認証", t: false, ly: "L7", v: "taro@example.jp／パスワード",
          d: "利用者 ID と、本人だけが知っている文字列（知識）を照らし合わせて本人かを確かめる方法。",
          s: [NIST63B],
          r: "1つめの要素。入力は IdP の画面にだけ行い、SP にはパスワードを渡さない。",
          rel: ["dir-ldap"],
          c: [
            { id: "idp-salt", l: "ソルト", ly: "L7", r: "パスワードは利用者ごとのソルトを加えてハッシュにして保存する。同じパスワードでも違う値になる。" },
            { id: "idp-stretch", l: "ストレッチング", ly: "L7", r: "ハッシュの計算を何千回も繰り返し、漏れたハッシュから総当たりで戻すのを遅くする。" },
            { id: "idp-listatk", l: "パスワードリスト攻撃", ly: "L7", r: "他所で漏れた ID とパスワードの組を試す攻撃。多要素認証があれば、パスワードだけでは入れない。" },
            { id: "idp-lock", l: "アカウントロック", ly: "L7", v: "例：10回失敗で一時ロック", r: "何度も間違えたら一時的に止め、総当たりを防ぐ。" },
          ],
        },
        {
          id: "idp-ca", l: "条件付きアクセス", t: false, ly: "L7", v: "社外 IP・未管理の端末 → 多要素認証を必須、危険な国 → 拒否",
          d: "認証のたびに、利用者・端末の状態・接続元の IP アドレスや場所・アクセス先などの条件を方針と照らし合わせ、許可・追加の認証・拒否を決める仕組み。ゼロトラストのポリシーエンジンにあたる。",
          s: [NIST207],
          r: "接続元 203.0.113.5 は支社の登録済みの範囲だが、この方針では社内からでも多要素認証を求める。",
          rel: ["gw-napt"],
          c: [
            { id: "idp-zt", l: "ゼロトラスト", ly: "L7", r: "社内の LAN からでも信頼せず、毎回の要求ごとに確かめる考え方。" },
            { id: "idp-risk", l: "リスクベース認証", ly: "L7", r: "いつもと違う場所や端末からのログインだけ、追加の認証を求める。" },
            { id: "idp-abac", l: "属性ベースアクセス制御", ly: "L7", r: "利用者の部署・端末・場所・時刻などの属性を組み合わせて、許すかを決める。条件付きアクセスはこの考え方。" },
            { id: "idp-mdm", l: "MDM", ly: "L7", r: "会社が管理している端末かどうかを、MDM の登録情報で見分けて条件に使う。" },
          ],
        },
        {
          id: "idp-mfa", l: "多要素認証", ly: "L7",
          r: "知識（パスワード）に、所持（スマホ）や生体を足す。パスワードが漏れても入られにくい。",
          rel: ["ph-otp", "ph-fido"],
          c: [
            { id: "idp-multistep", l: "多段階認証", ly: "L7", r: "パスワードを2回聞くような段階を増やすだけのもの。要素の種類が違わなければ多要素認証ではない。" },
            { id: "idp-aitm", l: "中継型フィッシング", t: false, ly: "L7", d: "偽サイトが利用者と本物の IdP の間に入り、入力されたパスワードとワンタイムパスワードをその場で本物に転送してログインし、セッションを奪う攻撃。AiTM（adversary-in-the-middle）ともいう。", s: [NIST63B], r: "TOTP は中継されると破られる。オリジンを確かめる FIDO なら防げる。", rel: ["idp-phres"] },
            { id: "idp-otpcheck", l: "TOTPの照合", t: false, ly: "L7", v: "共有した秘密の値で同じ計算", d: "IdP が登録時に共有した秘密の鍵と自分の時刻で TOTP を計算し、利用者が入力した値と比べること。時計のずれを見込んで前後の区間も許すことがある。", s: [RFC(6238, "TOTP")], r: "合えばスマホを持っている本人と分かる。ただし偽サイトに入力させて中継されると破られる。", rel: ["ph-totp"] },
            {
              id: "idp-fido", l: "FIDO2", ly: "L7",
              r: "IdP がランダムなチャレンジを送り、スマホの秘密鍵で署名させ、預かった公開鍵で確かめる。",
              rel: ["ph-fido", "pc-webauthn"],
              c: [
                { id: "idp-chal", l: "チャレンジレスポンス認証", ly: "L7", v: "challenge=32バイトの乱数", r: "毎回違うチャレンジに署名させるので、盗み聞きした応答は使い回せない。" },
                { id: "idp-phres", l: "フィッシング耐性のある認証", ly: "L7", r: "署名にオリジンが入るので、偽サイトでは使えない。TOTP より強い。" },
              ],
            },
          ],
        },
        {
          id: "idp-session", l: "IdPのセッション", t: false, ly: "L7", v: "Set-Cookie: idp_sid=…（idp.example.jp だけ）",
          d: "IdP が、認証を終えた利用者に渡す自分用のセッション。有効な間は、別の SP から回されてきてもパスワードを聞き直さない。",
          s: [SAMLCORE, OIDC],
          r: "これがシングルサインオンの正体。2つめの SP へ行くと、IdP はこの Cookie を見てすぐアサーションを返す。",
          rel: ["pc-cookie"],
          c: [{ id: "idp-timeout", l: "再認証までの時間", t: false, ly: "L7", d: "認証のあと、もう一度本人確認を求めるまでの上限の時間。最初の認証からの通しの時間と、操作のない時間の2つで決めることが多い。", s: [NIST63B], v: "例：8時間・操作がなければ1時間", r: "期限が切れたら、次はもう一度多要素認証を求める。" }],
        },
        {
          id: "idp-saml", l: "SAML の応答", full: "SAMLResponse", t: false, ly: "L7",
          d: "IdP が AuthnRequest への答えとして返す SAML のメッセージ。中に、利用者についての表明（アサーション）を入れる。",
          s: [SAMLCORE],
          r: "アサーションを作って署名し、自動送信フォームに入れてブラウザに返す。",
          rel: ["sp-saml", "pc-post"],
          c: [
            {
              id: "idp-assert", l: "アサーション", tc: ["sc"], ly: "L7",
              r: "「この人は taro@example.jp で、この時刻に多要素認証で確かめた」という IdP の表明。",
              rel: ["sp-acs"],
              c: [
                { id: "idp-nameid", l: "NameID", t: false, ly: "L7", v: "taro@example.jp", d: "SAML のアサーションの Subject に入る、利用者を表す名前。SP はこれで自分のアカウントと結び付ける。", s: [SAMLCORE], r: "SP の中のどのアカウントの人かを示す。" },
                { id: "idp-authnctx", l: "AuthnStatement", t: false, ly: "L7", v: "AuthnInstant・AuthnContextClassRef", d: "アサーションの中で、利用者をいつ・どんな方法で認証したかを表す部分。", s: [SAMLCORE], r: "多要素認証を通ったことを SP に伝える。SP はそれを条件に重要な画面を許すこともできる。" },
                { id: "idp-attr", l: "属性", full: "AttributeStatement（属性）", t: false, ly: "L7", v: "mail・department=経理・group", d: "アサーションに入れる、利用者についての情報（メールアドレス・部署・グループなど）。", s: [SAMLCORE], r: "SP の権限の割り当てに使う。", rel: ["sp-authz"] },
                { id: "idp-cond", l: "Conditions", t: false, ly: "L7", v: "NotOnOrAfter=5分後・Audience=https://app.example.com/", d: "アサーションの有効期間と、どの SP 宛てか（AudienceRestriction）を決める部分。", s: [SAMLCORE], r: "別の SP に持ち込んだり、時間がたってから使ったりできないようにする。", rel: ["sp-checks"] },
              ],
            },
            {
              id: "idp-xmlsig", l: "XML 署名", ly: "L7", v: "RSA-SHA256", r: "アサーションに IdP の秘密鍵で署名する。秘密鍵は IdP の外に出さない。", rel: ["sp-verify"],
              c: [
                { id: "idp-rsa", l: "RSA暗号", ly: "L7", v: "2048ビット以上", r: "署名の方式。ハッシュ値を秘密鍵で処理し、公開鍵を持つ誰でも確かめられる。" },
                { id: "idp-hsm", l: "HSM", ly: "L7", r: "署名用の秘密鍵を、取り出せない専用の機器の中にしまい、署名の計算もその中で行う。" },
              ],
            },
          ],
        },
        {
          id: "idp-oidc", l: "トークンエンドポイント", t: false, ly: "L7", v: "POST https://idp.example.jp/oauth2/token",
          d: "OAuth 2.0 と OpenID Connect で、クライアント（SP）が認可コードを渡してトークンを受け取る IdP の窓口。ブラウザを通さず直接つなぐ。",
          s: [RFC(6749, "OAuth 2.0"), OIDC],
          r: "OpenID Connect のとき、SP から認可コードと PKCE の元の値を受け取り、署名した ID トークンを返す。",
          rel: ["sp-code", "sp-idtoken"],
          c: [{ id: "idp-clientauth", l: "クライアント認証", t: false, ly: "L7", v: "client_secret か private_key_jwt", d: "トークンエンドポイントで、認可コードを持ってきたのが登録済みのクライアント（SP）本人かを、共有の秘密や署名付きの JWT で確かめること。", s: [RFC(6749, "OAuth 2.0"), OIDC], r: "認可コードを盗んだ第三者が、SP のふりをして ID トークンを受け取るのを防ぐ。" }],
        },
        { id: "idp-siem", l: "SIEM", ly: "L7", r: "誰がいつどこからどの SP にログインしたかの記録を集めて分析する。入口が1つなので、不審なログインを見つけやすい。" },
      ],
    },
    {
      id: "dir", l: "ディレクトリ", full: "ユーザーディレクトリ", zone: "idpz", col: 1, row: 1, icon: "address-book", t: "ディレクトリサービス",
      r: "社員のアカウント・パスワードのハッシュ・所属・グループと、登録した認証器の公開鍵を持つ台帳。",
      c: [
        { id: "dir-ldap", l: "LDAP", ly: "L7", v: "uid=taro,ou=people,dc=example,dc=jp", r: "IdP はディレクトリに問い合わせて、利用者とパスワード・所属を確かめる。", rel: ["idp-pw"] },
        { id: "dir-proof", l: "身元確認", ly: "L7", r: "入社のときに本人の身元を書類などで確かめてからアカウントを作る。ここが甘いと、どんなに強い認証も意味がない。" },
        { id: "dir-pubkey", l: "登録した公開鍵", t: false, ly: "L7", v: "credential ID・公開鍵・RP ID", d: "FIDO の登録のときに認証器が作った鍵の組のうち、IdP に預ける公開鍵と、その鍵を見分ける ID。", s: [WEBAUTHN], r: "IdP はこれで署名を確かめる。漏れても秘密鍵は作れない。", rel: ["ph-keypair"] },
        { id: "dir-dirlink", l: "人事の情報との同期", t: false, ly: "L7", d: "人事システムの入社・異動・退職の情報を、ディレクトリのアカウントに反映すること。", s: [RFC(7644, "SCIM のプロトコル")], r: "ここが変わると、IdP が SCIM で各 SP のアカウントも直す。", rel: ["sp-scim"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "pc"], ["pc", "gw"], ["gw", "isprt"], ["isprt", "core"], ["core", "sp"], ["core", "idp"], ["idp", "dir"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "支社の PC を LAN につなぐ。支社ルーターの DHCP サーバーから IP アドレス・デフォルトゲートウェイ・DNS サーバーをもらう。", path: ["pc", "gw", "pc"], on: ["pc-dhcp", "gw-dhcpd", "pc-private", "pc-gw"] },
    { ip: 6, t: "支社の PC を LAN につなぐ。ルーターの RA でプレフィックスを知り、2001:db8:10::20 を自分で作る。", path: ["pc", "gw", "pc"], on: ["pc-encap", "pc-ip6hdr", "pc-gw"] },
    { ip: 4, t: "ブラウザで https://app.example.com/ を開く。まず DNS で A レコードを引き、SP の 198.51.100.10 を知る。", path: ["pc", "gw", "pc"], on: ["pc-dns", "pc-arec"] },
    { ip: 6, t: "ブラウザで https://app.example.com/ を開く。まず DNS で AAAA レコードを引き、SP の 2001:db8:100::10 を知る。", path: ["pc", "gw", "pc"], on: ["pc-dns", "pc-aaaa"] },
    { ip: 4, t: "SP の 443 番へ TCP の SYN を送る。支社ルーターが NAPT で送信元を 203.0.113.5 に書き換え、海底ケーブルを通って東京の IX へ。", path: ["pc", "gw", "isprt", "core", "sp"], pk: [
      { seg: ["pc", "gw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.10.20", dip: "198.51.100.10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["gw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "61001", dport: "443", note: "支社ルーターが NAPT で送信元を 203.0.113.5:61001 に書き換える。MAC は付け替え、TTL は1減る。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "62", sport: "61001", dport: "443" },
      { seg: ["core", "sp"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "55", sport: "61001", dport: "443", note: "那覇から東京まで途中のルーターの数だけ TTL が減っている。" },
    ], on: ["pc-tcp", "pc-3way", "pc-wellknown", "pc-tcphdr", "pc-ip4hdr", "gw-napt", "gw-global", "isp-rtable", "isp-cable", "isp-ttl", "core-bgp", "core-as", "core-ix"] },
    { ip: 6, t: "SP の 443 番へ TCP の SYN を送る。送信元 2001:db8:10::20 のまま、海底ケーブルを通って東京の IX から SP へ届く。", path: ["pc", "gw", "isprt", "core", "sp"], pk: [
      { seg: ["pc", "gw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:10::20", dip: "2001:db8:100::10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["gw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:10::20", dip: "2001:db8:100::10", ttl: "63", sport: "50000", dport: "443", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:10::20", dip: "2001:db8:100::10", ttl: "62", sport: "50000", dport: "443" },
      { seg: ["core", "sp"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "2001:db8:10::20", dip: "2001:db8:100::10", ttl: "55", sport: "50000", dport: "443", note: "ホップリミットは途中のルーターの数だけ減っている。" },
    ], on: ["pc-tcp", "pc-3way", "pc-wellknown", "pc-tcphdr", "pc-ip6hdr", "isp-rtable", "isp-cable", "isp-ttl", "core-bgp", "core-as", "core-ix"] },
    { t: "TLS 1.3 で暗号化の約束をする。ECDH で鍵を決め、PC は SP のサーバー証明書をルート証明書までたどって確かめる。戻りは支社ルーターのステートフルインスペクションで通る。", path: ["sp", "core", "isprt", "gw", "pc"], pk: [
      { seg: ["sp", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:60", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["203.0.113.5", "2001:db8:10::20"], ttl: "64", sport: "443", dport: ["61001", "50000"], "中身": "ServerHello・サーバー証明書" },
      { seg: ["isprt", "gw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["203.0.113.5", "2001:db8:10::20"], ttl: "55", sport: "443", dport: ["61001", "50000"], "中身": "ServerHello・サーバー証明書" },
      { seg: ["gw", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.168.10.20", "2001:db8:10::20"], ttl: "54", sport: "443", dport: "50000", "中身": "ServerHello・サーバー証明書", note: "支社ルーターは行きの通信を覚えているので、外から来た返事を通す。IPv4 では NAPT の変換表で宛先を PC に戻す。" },
    ], on: ["pc-https", "pc-tls", "pc-ecdh", "pc-certverify", "pc-rootcert", "pc-aead", "pc-record", "gw-fw", "gw-utm"] },
    { t: "SP にはまだセッションの Cookie がない。社員がメールアドレス taro@example.jp を入れると、SP はテナント example.jp の IdP を選ぶ。", path: ["pc", "gw", "isprt", "core", "sp"], on: ["sp-front", "sp-tenant", "sp-shared", "pc-cookie"] },
    { t: "SP が AuthnRequest を作り、302 で IdP へ回す。元のページは RelayState に入れる（SP-initiated）。", path: ["sp", "core", "isprt", "gw", "pc"], on: ["sp-saml", "sp-xml", "sp-entityid", "sp-init", "sp-authnreq", "sp-relay", "pc-redirect", "pc-status", "pc-url"] },
    { t: "ブラウザが Location の URL を開き、大阪の IdP に TLS でつないで AuthnRequest を届ける。", path: ["pc", "gw", "isprt", "core", "idp"], pk: [
      { seg: ["pc", "gw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.10.20", "2001:db8:10::20"], dip: ["192.0.2.50", "2001:db8:50::50"], ttl: "64", sport: "50001", dport: "443", "SNI": "idp.example.jp", note: "SP とは別の新しい TCP の接続。宛先は IdP、送信元ポートも新しい。" },
      { seg: ["gw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:10::20"], dip: ["192.0.2.50", "2001:db8:50::50"], ttl: "63", sport: ["61002", "50001"], dport: "443", "SNI": "idp.example.jp", note: "IPv4 では NAPT が別のポート 61002 を割り当てる。" },
      { seg: ["core", "idp"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:21", sip: ["203.0.113.5", "2001:db8:10::20"], dip: ["192.0.2.50", "2001:db8:50::50"], ttl: "55", sport: ["61002", "50001"], dport: "443", "SNI": "idp.example.jp", note: "IdP から見た送信元は支社の 203.0.113.5。条件付きアクセスはこれで場所を見分ける。" },
    ], on: ["pc-browser", "pc-redirect", "idp-front", "pc-sni", "pc-certverify", "idp-spof"] },
    { t: "IdP にもまだセッションがないので、ログイン画面を返す。社員は ID とパスワードを IdP の画面にだけ入れる。", path: ["idp", "core", "isprt", "gw", "pc", "gw", "isprt", "core", "idp"], on: ["idp-pw", "idp-sso", "pc-phish"] },
    { t: "IdP がディレクトリに問い合わせ、ソルト付きのハッシュでパスワードを照らし合わせる。失敗が続けばロックする。", path: ["idp", "dir", "idp"], on: ["dir-ldap", "idp-salt", "idp-stretch", "idp-lock", "idp-listatk"] },
    { t: "条件付きアクセスで判定する。接続元は支社の 203.0.113.5、端末は MDM に登録済み。この方針ではそれでも多要素認証を求める。", path: ["idp"], on: ["idp-ca", "idp-zt", "idp-abac", "idp-risk", "idp-mdm", "gw-global"] },
    { t: "（TOTP の場合）社員がスマホのアプリに出た6けたを入れる。IdP は共有した秘密の値と時刻で同じ計算をして比べる。", path: ["phone", "pc", "gw", "isprt", "core", "idp"], on: ["idp-mfa", "idp-multistep", "ph-otp", "ph-totp", "ph-seed", "ph-hmac", "ph-ntp", "idp-otpcheck", "idp-aitm"] },
    { t: "（FIDO の場合）IdP がランダムなチャレンジを送る。ブラウザは WebAuthn でオリジン idp.example.jp を添え、CTAP のハイブリッドでスマホを呼ぶ。", path: ["idp", "core", "isprt", "gw", "pc", "phone"], on: ["idp-fido", "idp-chal", "pc-webauthn", "pc-origin", "pc-ctap", "ph-ble", "ph-authr"] },
    { t: "スマホが指紋で本人を確かめ、秘密鍵でチャレンジに署名して返す。IdP は預かった公開鍵で確かめる。偽サイトでは使えない。", path: ["phone", "pc", "gw", "isprt", "core", "idp"], on: ["ph-fido", "ph-bio", "ph-far", "ph-frr", "ph-keypair", "dir-pubkey", "idp-phres", "idp-mfa", "ph-sync"] },
    { t: "認証が済んだので、IdP が自分のセッションを作って Cookie で渡す。", path: ["idp"], on: ["idp-session", "idp-timeout"] },
    { t: "IdP がアサーションを作る。NameID・多要素で認証した記録・部署などの属性・有効期間と宛先を入れ、IdP の秘密鍵で XML 署名する。", path: ["idp", "dir", "idp"], on: ["idp-saml", "idp-assert", "idp-nameid", "idp-authnctx", "idp-attr", "idp-cond", "idp-xmlsig", "idp-rsa", "idp-hsm"] },
    { t: "IdP は SAMLResponse を自動送信フォームに入れて返し、ブラウザがそれを SP の ACS へ POST する。", path: ["idp", "core", "isprt", "gw", "pc", "gw", "isprt", "core", "sp"], pk: [
      { seg: ["idp", "core"], sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["203.0.113.5", "2001:db8:10::20"], ttl: "64", sport: "443", dport: ["61002", "50001"], "中身": "自動送信フォーム（SAMLResponse 入り、TLS で暗号化）" },
      { seg: ["gw", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["192.168.10.20", "2001:db8:10::20"], ttl: "54", sport: "443", dport: "50001", "中身": "自動送信フォーム（SAMLResponse 入り、TLS で暗号化）" },
      { seg: ["pc", "gw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.10.20", "2001:db8:10::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "64", sport: "50000", dport: "443", "中身": "POST /saml/acs（SAMLResponse、数 KB を数個のセグメントに分割）", note: "同じアサーションが、今度は SP との接続に載って運ばれる。宛先が IdP から SP に変わる。" },
      { seg: ["gw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:10::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "63", sport: ["61001", "50000"], dport: "443", "中身": "POST /saml/acs（SAMLResponse）" },
    ], on: ["pc-post", "idp-saml", "sp-acs", "pc-record", "pc-mtu"] },
    { t: "SP は、メタデータで受け取った IdP の証明書を使って XML 署名を確かめる。", path: ["sp"], on: ["sp-verify", "sp-digsig", "sp-hash", "sp-cert", "sp-certroll", "sp-meta", "idp-fed"] },
    { t: "発行者・宛先・有効期間、InResponseTo が自分の AuthnRequest の ID と合うかを確かめ、使ったアサーションの ID を覚えて使い回しを断る。", path: ["sp"], on: ["sp-checks", "sp-replay", "sp-clock", "idp-cond"] },
    { t: "NameID で SP のアカウント（SCIM で作っておいたもの）を見つけ、グループの属性で権限を決める。", path: ["sp"], on: ["sp-authz", "dir-proof", "sp-authnz", "sp-least", "sp-scim", "idp-attr", "dir-dirlink"] },
    { t: "SP が新しいセッション ID を作り、Secure・HttpOnly・SameSite 付きの Cookie で渡して、RelayState の元のページへ戻す。ログインできた。", path: ["sp", "core", "isprt", "gw", "pc"], on: ["sp-session", "sp-regen", "sp-secure", "sp-httponly", "sp-samesite", "sp-hijack", "sp-relay", "idp-siem"] },
    { t: "（OpenID Connect の場合）SP は state・nonce・PKCE を付けた認可の要求で IdP へ回し、認証のあと認可コードだけをブラウザ経由で受け取る。", path: ["sp", "core", "isprt", "gw", "pc", "gw", "isprt", "core", "idp", "core", "isprt", "gw", "pc", "gw", "isprt", "core", "sp"], on: ["sp-oidc", "sp-oauth", "sp-code", "sp-scope", "sp-pkce", "sp-state", "sp-csrf"] },
    { t: "SP が裏の通信で IdP のトークンエンドポイントに認可コードを渡し、ID トークン（JWT）を受け取る。JWK Set の公開鍵で署名を確かめ、iss・aud・exp・nonce を確かめる。", path: ["sp", "core", "idp", "core", "sp"], pk: [
      { seg: ["sp", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:60", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.0.2.50", "2001:db8:50::50"], ttl: "64", sport: "45000", dport: "443", "中身": "POST /token（認可コード・PKCE の code_verifier・クライアント認証）", note: "ブラウザも支社も通らない、SP と IdP の間の直接の接続。" },
      { seg: ["core", "idp"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:21", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.0.2.50", "2001:db8:50::50"], ttl: "58", sport: "45000", dport: "443", "中身": "POST /token（認可コードなど）", note: "東京から大阪までの途中のルーターの数だけ TTL が減る。" },
      { seg: ["idp", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:50", sip: ["192.0.2.50", "2001:db8:50::50"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "64", sport: "443", dport: "45000", "中身": "ID トークン（JWT）とアクセストークン", note: "宛先と送信元が入れ替わった返事。トークンはこの裏の接続でだけ運ばれる。" },
    ], on: ["idp-oidc", "idp-clientauth", "sp-idtoken", "sp-jwt", "sp-jws", "sp-jwks", "sp-atrt"] },
    { t: "別のクラウドサービスを開くと、また IdP へ回される。IdP のセッションが有効なので、パスワードを聞かずにすぐアサーションが返る。これがシングルサインオン。", path: ["pc", "gw", "isprt", "core", "idp", "core", "isprt", "gw", "pc"], on: ["idp-session", "idp-sso", "pc-cookie"] },
    { t: "仕事を終えて SP でログアウトする。シングルログアウトで IdP のセッションも終わらせ、ほかの SP にもログアウトを伝える。", path: ["pc", "gw", "isprt", "core", "sp", "core", "isprt", "gw", "pc", "gw", "isprt", "core", "idp"], on: ["sp-slo", "idp-session", "idp-timeout"] },
  ],
  faults: [
    {
      id: "pmtud", l: "ICMP を捨てる設定で、大きい POST だけ届かない",
      after: 18,
      at: "gw",
      steps: [
        { t: "ブラウザが SAMLResponse を SP へ POST する。数 KB あるので、1500 バイトいっぱいのパケットがいくつも送られる（IPv4 は DF ビット付き、IPv6 はもともと途中で分割しない）。", path: ["pc", "gw", "isprt"], on: ["pc-post", "pc-mtu", "pc-ip4hdr"] },
        { t: "プロバイダの先にはトンネルなどで MTU の小さい区間がある。ルーターは大きいパケットを捨てて ICMP の「パケットが大きすぎる」を返すが、支社ルーターの UTM が ICMP を全部捨てる設定で、PC に届かない。", path: ["isprt", "gw"], on: ["gw-utm", "gw-fw", "isp-rtable"] },
        { t: "PC は同じ大きさで再送を続ける。小さいページは開けるのに、ログインの最後の POST だけ固まり、しばらくして「接続がタイムアウトしました」と出る。", path: ["pc"], on: ["pc-tcp", "pc-browser"] },
      ],
      check: "ping -f -l 1472 198.51.100.10（Windows）や ping -M do -s 1472 198.51.100.10（Linux）でサイズを下げながら通る大きさを探す。UTM で ICMP の「パケットが大きすぎる」を通すか、支社ルーターで TCP の MSS を小さく調整する。",
    },
    {
      id: "cert-roll", l: "IdP の署名用の証明書が変わり、SP が署名を確かめられない",
      after: 19,
      at: "sp",
      steps: [
        { t: "IdP は署名用の証明書を新しいものに切り替えていたが、SP には古い証明書のメタデータが入ったままだった。", path: ["idp"], on: ["sp-certroll", "idp-xmlsig", "sp-meta"] },
        { t: "SP が古い公開鍵で XML 署名を確かめると、合わない。改ざんされたアサーションと区別できないので、受け取りを断る。", path: ["sp"], on: ["sp-verify", "sp-digsig", "sp-cert"] },
        { t: "多要素認証まで通ったのに、ブラウザには SP の「SAML の応答を確認できませんでした」のようなエラーが出て、ログインできない。", path: ["sp", "core", "isprt", "gw", "pc"], on: ["pc-browser"] },
      ],
      check: "SP のログで署名の検証の失敗を見る。IdP の管理画面と SP に登録した署名用の証明書のフィンガープリントを比べ、違えば IdP の新しいメタデータを SP に入れ直す。",
    },
    {
      id: "clock-skew", l: "SP の時計がずれ、アサーションが期限切れに見える",
      after: 20,
      at: "sp",
      steps: [
        { t: "SP のサーバーは NTP が止まり、時計が十数分進んでいた。SP から見ると、届いたばかりのアサーションがもう NotOnOrAfter を過ぎている。", path: ["sp"], on: ["sp-clock", "sp-checks", "idp-cond"] },
        { t: "有効期間の外のアサーションは、正しい署名が付いていても受け付けない。SP は使い回しと同じ扱いで断る。", path: ["sp"], on: ["sp-replay", "sp-verify"] },
        { t: "ブラウザには SP のログインのエラーが出る。もう一度試しても、IdP のセッションで新しいアサーションがすぐ返るだけで、何度でも同じエラーになる。", path: ["sp", "core", "isprt", "gw", "pc"], on: ["idp-session", "pc-browser"] },
      ],
      check: "SP のログで有効期間の条件の失敗を見る。SP と IdP の時刻を比べ（timedatectl・chronyc tracking など）、NTP の同期を直す。",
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
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.10.20（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "SP なら 198.51.100.10、IdP なら 192.0.2.50。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:10::20。"], ["宛先IPアドレス", 128, "SP なら 2001:db8:100::10、IdP なら 2001:db8:50::50。"],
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
        ["暗号化したデータ", 0, "HTTP のリクエストや SAMLResponse などを AEAD（例 AES-GCM）で暗号化したもの。改ざんを見つける認証タグを含む。"],
      ],
    },
    jwt: {
      title: "JWT（ID トークン）の形", src: [RFC(7519, "JWT"), RFC(7515, "JWS"), OIDC],
      fields: [
        ["ヘッダー", 0, "Base64url にした JSON。署名の方式 alg（例 RS256）と、使った鍵の kid。"],
        ["区切り「.」", 8, "ピリオド1文字。"],
        ["ペイロード", 0, "Base64url にした JSON のクレーム。iss（発行者 https://idp.example.jp）・sub（利用者）・aud（SP のクライアント ID）・exp（期限）・iat・nonce。"],
        ["区切り「.」", 8, "ピリオド1文字。"],
        ["署名", 0, "ヘッダーとペイロードに対する IdP の署名を Base64url にしたもの。暗号化ではないので中身は誰でも読める。"],
      ],
    },
  },
};
