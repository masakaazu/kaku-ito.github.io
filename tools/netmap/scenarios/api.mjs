/*
  シナリオ37：那覇の会社の受発注システムが、東京の取引先の API に OAuth 2.0 と mTLS でつないで注文を送る

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/api.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp・example.com）と、
  私設の 192.168.0.0/16・172.16.0.0/12 を使う。
  人の操作はなく、サーバーどうし（システム間）の API 連携が主役。ブラウザでのログイン（sso）や買い物（shop）とは別の流れ。
  那覇の会社は example.jp（受発注サーバー、Webhook の受け口 hooks.example.jp）、
  取引先は example.com（認可サーバー auth.example.com、API ゲートウェイ api.example.com）とする。
  取引先の API は特定の製品ではなく、OAuth 2.0 のクライアントクレデンシャルズグラントと mTLS（RFC 8705）のよくある形で描く。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IDEMKEY = { label: "IETF Internet-Draft「The Idempotency-Key HTTP Header Field」（draft-ietf-httpapi-idempotency-key-header、2026年11月の -09 時点で標準化の途中）", href: "https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/" };
const STDWH = { label: "Standard Webhooks「Standard Webhooks Specification」（webhook-id・webhook-timestamp・webhook-signature）", href: "https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md" };
const OWASPAPI = { label: "OWASP「API Security Top 10 2023」（API4 リソース消費の制限なし）", href: "https://owasp.org/API-Security/editions/2023/en/0x11-t10/" };

export default {
  id: "api",
  order: 37,
  title: "那覇の会社の受発注システムが、取引先の API に OAuth 2.0 と mTLS でつないで注文を送る",
  lead: "那覇の会社の受発注サーバーが、夜のバッチで東京の取引先の認可サーバーからクライアント証明書（mTLS）でアクセストークン（JWT）をもらい、API ゲートウェイに注文を POST して 201 を受け取るまで。あとで取引先から Webhook で出荷の知らせが届く。人の操作はない。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "lan", label: "那覇の会社のサーバー室", place: "okinawa", line: 0 },
    { id: "ndmz", label: "那覇の会社の DMZ", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "pdmz", label: "取引先のデータセンター（DMZ）", place: "tokyo", line: 1 },
    { id: "pin", label: "取引先の内部LAN", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の会社、IX と取引先のデータセンターは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "会社のサーバー室とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX と取引先のデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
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
    RFC(6749, "OAuth 2.0"), RFC(6750, "Bearer トークンの使い方"), RFC(8705, "OAuth 2.0 の mTLS クライアント認証と証明書に結び付いたトークン"),
    RFC(7519, "JWT"), RFC(7515, "JWS"), RFC(7517, "JWK"), RFC(9068, "アクセストークンの JWT プロファイル"), RFC(8414, "認可サーバーのメタデータ"),
    RFC(8725, "JWT の安全な使い方"), RFC(6585, "追加の HTTP ステータスコード（429）"), RFC(9110, "HTTP の意味"), RFC(8259, "JSON"),
    RFC(2104, "HMAC"), IDEMKEY, STDWH, OWASPAPI, RFC(8446, "TLS 1.3"), RFC(5280, "X.509 証明書と CRL"), RFC(6960, "OCSP"),
    RFC(5905, "NTPv4"), RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 那覇の会社のサーバー室 ---------------- */
    {
      id: "erp", l: "受発注サーバー", full: "受発注サーバー（バッチ）", zone: "lan", col: 0, row: 1, icon: "server-cog", t: false,
      v4: "192.168.20.10", v6: "2001:db8:20::10",
      d: "会社の受注と発注を管理するシステムのサーバー。決まった時刻にバッチが動き、取引先へ注文データを送る。",
      s: [RFC(6749, "OAuth 2.0")],
      r: "このシナリオの出発点。人はいない。夜のバッチが OAuth 2.0 のクライアントになり、取引先の API に注文を送る。",
      c: [
        {
          id: "erp-batch", l: "バッチ処理", ly: "L7", v: "毎晩 2:00 に起動",
          r: "その日にたまった発注をまとめて送る。人が画面で操作しないので、エラーはログと監視で気づくしかない。",
          rel: ["erp-oauth"],
          c: [
            { id: "erp-ntp", l: "NTP", ly: "L7", v: "UDP 123", r: "時計を会社のファイアウォールに合わせる。トークンの有効期限（exp）を正しく判断するには、時計が合っていることが前提になる。", rel: ["fw-ntp", "gw-exp"] },
            {
              id: "erp-retry", l: "再試行", t: false, ly: "L7", v: "1秒 → 2秒 → 4秒 …（ゆらぎを足す）",
              d: "失敗した要求を送り直すこと。間隔を毎回2倍にのばし（指数バックオフ）、乱数のゆらぎ（ジッター）を足して、多くのクライアントが同時に送り直すのを避ける。",
              s: [STDWH, RFC(9110, "HTTP の意味")],
              r: "429 や通信の失敗のとき、Retry-After の秒数を待ってから、同じ Idempotency-Key で送り直す。",
              rel: ["gw-retryafter", "erp-idem"],
              c: [{ id: "erp-cb", l: "サーキットブレーカー", ly: "L7", r: "取引先の API が失敗し続けるときは、しばらく呼び出しを止める。送り直しの山で相手の復旧を遅らせないため。" }],
            },
            { id: "erp-syslog", l: "syslog", ly: "L7", r: "バッチの結果やエラー（401・429 など）を syslog で監視サーバーへ送る。人が見ていない夜の処理なので、失敗に気づく手段になる。" },
            { id: "erp-timeout", l: "タイムアウト", ly: "L7", v: "例：30秒", r: "応答が来ないまま待ち続けないよう、待つ時間に上限を決める。切れても注文が取引先で作られた可能性はあるので、再試行は Idempotency-Key 付きで行う。" },
          ],
        },
        {
          id: "erp-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレス、同じネットワークの範囲、外へ出るときの出口、名前を調べる先。サーバーはふつう手で決めた固定の値を使う。",
          s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
          r: "サーバーなので DHCP ではなく固定の設定。IPv4 と IPv6 の両方を持つデュアルスタック。",
          c: [
            { id: "erp-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.20.10/24", v6: "2001:db8:20::10/64", r: "送るパケットの送信元に入る。IPv4 は私設アドレスなので、外へ出るときにファイアウォールが NAPT で置き換える。", rel: ["fw-napt"] },
            { id: "erp-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.20.1", v6: "fe80::1", r: "取引先はネットワークの外なので、パケットはすべて会社のファイアウォールに渡す。" },
            { id: "erp-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.20.1 → 00:00:5E:00:53:01", r: "デフォルトゲートウェイの MAC アドレスを調べる。" },
            { id: "erp-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では ICMPv6 の近隣要請と近隣広告で、ゲートウェイの MAC アドレスを調べる。" },
            {
              id: "erp-dns", l: "DNS", ly: "L7",
              r: "auth.example.com（認可サーバー）と api.example.com（API ゲートウェイ）の IP アドレスを調べる。",
              rel: ["dns-res"],
              c: [
                { id: "erp-arec", l: "Aレコード", ly: "L7", ip: 4, v: "auth.example.com → 198.51.100.90／api.example.com → 198.51.100.80", r: "IPv4 のアドレス。" },
                { id: "erp-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "auth.example.com → 2001:db8:90::90／api.example.com → 2001:db8:80::80", r: "IPv6 のアドレス。両方あれば OS はふつう IPv6 を先に使う。" },
              ],
            },
          ],
        },
        {
          id: "erp-oauth", l: "OAuth 2.0 クライアント", t: "OAuth 2.0", ly: "L7",
          r: "受発注サーバーは OAuth 2.0 の「クライアント」。利用者の代わりではなく、自分自身の権限でアクセストークンをもらう。",
          rel: ["as-token"],
          c: [
            {
              id: "erp-cc", l: "クライアントクレデンシャルズグラント", t: "クライアントクレデンシャル", ly: "L7", v: "grant_type=client_credentials",
              r: "人がブラウザで許可する場面がないサーバー間の連携で使うグラント。クライアントが自分を証明するだけでトークンが出る。",
              c: [
                {
                  id: "erp-tokenreq", l: "トークン要求", t: false, ly: "L7", v: "POST /token（application/x-www-form-urlencoded）",
                  d: "クライアントが認可サーバーのトークンエンドポイントへ、グラントの種類と欲しいスコープを送ってアクセストークンを求める要求。",
                  s: [RFC(6749, "OAuth 2.0")],
                  r: "grant_type=client_credentials&scope=orders:write&client_id=naha-erp を送る。",
                },
                { id: "erp-clientid", l: "クライアントID", t: false, ly: "L7", v: "naha-erp", d: "認可サーバーに登録したクライアントを見分ける名前。秘密ではない。", s: [RFC(6749, "OAuth 2.0")], r: "取引先に前もって登録してもらった、この受発注サーバーの名前。" },
                {
                  id: "erp-secret", l: "クライアントシークレット", t: false, ly: "L7", v: "Authorization: Basic …（使わない）",
                  d: "クライアントと認可サーバーだけが知る、パスワードにあたる文字列。トークン要求のときに Basic 認証などで送る。",
                  s: [RFC(6749, "OAuth 2.0")],
                  r: "もう1つのやり方。漏れると誰でもなりすませるので、ここでは秘密の文字列の代わりにクライアント証明書（mTLS）で自分を証明する。",
                },
              ],
            },
            { id: "erp-scope", l: "スコープ", tc: ["sc"], ly: "L7", v: "orders:write", r: "注文を作る権限だけを求める。在庫の変更などは頼まない（最小特権）。", rel: ["gw-scopecheck"] },
            {
              id: "erp-tokencache", l: "トークンのキャッシュ", t: false, ly: "L7", v: "expires_in 300 → 270秒で取り直す",
              d: "もらったアクセストークンを有効期限まで覚えて使い回すこと。期限の少し前に新しいものを取り直す。",
              s: [RFC(6749, "OAuth 2.0")],
              r: "注文のたびにトークンを取ると認可サーバーが混むので、期限の少し前まで同じトークンを使う。",
              rel: ["as-res"],
            },
          ],
        },
        {
          id: "erp-mtls", l: "mTLS（TLS のクライアント認証）", t: false, ly: "TLS",
          d: "サーバーだけでなくクライアントも証明書を出して、TLS のハンドシェイクで互いを確かめるやり方。相互 TLS ともいう。",
          s: [RFC(8446, "TLS 1.3"), RFC(8705, "OAuth 2.0 の mTLS")],
          r: "認可サーバーにも API ゲートウェイにも、同じクライアント証明書でつなぐ。秘密の文字列を送らずに自分を証明できる。",
          rel: ["as-clientauth", "gw-mtls"],
          c: [
            { id: "erp-cert", l: "クライアント証明書", ly: "TLS", v: "CN=naha-erp.example.jp（有効期限 1年）", r: "受発注サーバーの公開鍵に、取引先が信頼する認証局が署名したもの。", rel: ["gw-ca"], c: [{ id: "erp-x509", l: "X.509", ly: "TLS", v: "notBefore 2026-04-01／notAfter 2027-04-01", r: "証明書の形式。持ち主の名前（subject）・公開鍵・有効期間・発行者の署名が入る。" }] },
            { id: "erp-key", l: "秘密鍵", t: "秘密鍵と公開鍵", ly: "TLS", r: "証明書と対になる秘密鍵。サーバーの外へは出さない。これで署名できることが、証明書の本当の持ち主である証拠になる。", c: [{ id: "erp-kms", l: "鍵管理システム", ly: "TLS", r: "秘密鍵とクライアント証明書は、プログラムのソースや設定ファイルに書かず、鍵管理の仕組みにしまって使う。" }] },
            { id: "erp-certreq", l: "CertificateRequest", t: false, ly: "TLS", d: "TLS で、サーバーがクライアントに証明書を求めるハンドシェイクのメッセージ。", s: [RFC(8446, "TLS 1.3")], r: "認可サーバーと API ゲートウェイが ServerHello のあとに送ってくる。" },
            { id: "erp-certverify", l: "CertificateVerify", t: false, ly: "TLS", d: "それまでのハンドシェイクの内容に、証明書と対の秘密鍵で署名したメッセージ。証明書を盗んだだけの者は作れない。", s: [RFC(8446, "TLS 1.3")], r: "Certificate（クライアント証明書）のすぐあとに送り、秘密鍵を持っていることを示す。" },
          ],
        },
        {
          id: "erp-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
          r: "TCP の接続の上で暗号化の約束を決める。アクセストークンも注文の中身も、この中を暗号化されて流れる。",
          c: [
            { id: "erp-https", l: "HTTPS", ly: "TLS", r: "HTTP を TLS で包んだもの。トークン要求も注文も Webhook も、すべて HTTPS で運ぶ。" },
            { id: "erp-servercert", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS", r: "相手が本物の auth.example.com・api.example.com かを確かめる。偽のサーバーにトークンや注文を渡さないための前提。" },
            { id: "erp-sni", l: "SNI", t: false, ly: "TLS", v: "api.example.com", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。", s: [RFC(6066, "TLS の拡張")], r: "API ゲートウェイが名前を見て、正しいサーバー証明書を選ぶ。" },
            { id: "erp-ecdh", l: "ECDH", ly: "TLS", r: "公開値を交換して、それぞれが同じ鍵を計算する。鍵そのものは流れない。" },
            { id: "erp-record", l: "TLSレコード", t: false, ly: "TLS", d: "TLS が運ぶデータの単位。5バイトのヘッダー（種類・版・長さ）の後ろに、暗号化した中身が続く。", s: [RFC(8446, "TLS 1.3")], r: "HTTP のリクエストも Bearer トークンも、この中に暗号化して入る。", c: [{ id: "hdr-tls", hdr: "tls" }] },
          ],
        },
        {
          id: "erp-http", l: "REST API の呼び出し", t: "REST API", ly: "L7",
          r: "注文というリソースを作るので、/v1/orders に POST する。中身は JSON。",
          rel: ["api-rest"],
          c: [
            { id: "erp-post", l: "POST", ly: "L7", v: "POST /v1/orders HTTP/1.1", r: "新しい注文を作るメソッド。POST はべき等ではないので、二重に送ると注文が2つできるおそれがある。" },
            { id: "erp-bearer", l: "Authorizationヘッダー（Bearer）", t: "トークン認証", ly: "L7", v: "Authorization: Bearer eyJhbGciOiJSUzI1NiIs…", r: "もらったアクセストークンを付けて送る。持っている者が使えるトークンなので、TLS の外やログに出さない。", rel: ["gw-jwtverify"] },
            { id: "erp-json", l: "JSON", ly: "L7", v: "{\"orderNo\":\"N-20261225-001\",\"items\":[{\"sku\":\"A-100\",\"qty\":20}]}", r: "注文番号と品目・数量を JSON で書く。" },
            { id: "erp-ctype", l: "Content-Type", t: "Content-Type と Accept", ly: "L7", v: "Content-Type: application/json", r: "ボディが JSON だと伝える。違う形式だと API は 415 を返す。" },
            {
              id: "erp-idem", l: "Idempotency-Key", t: false, ly: "L7", v: "Idempotency-Key: \"8e03978e-40d5-43e8-bc93-6894a57f9324\"",
              d: "POST のようなべき等でない要求に、クライアントが一意の値を付けるヘッダー。同じ値の要求が2回届いても、サーバーは1回分だけ処理し、前と同じ結果を返す。IETF で標準化の途中。",
              s: [IDEMKEY],
              r: "タイムアウトで送り直しても注文が二重にならないよう、注文ごとに UUID を作って付ける。",
              rel: ["api-idem"],
              c: [{ id: "erp-uuid", l: "UUID", t: false, ly: "L7", v: "8e03978e-40d5-43e8-bc93-6894a57f9324", d: "128 ビットの、ほぼ重ならない識別子。乱数で作る版（バージョン4）は、調整なしでどこでも作れる。", s: [RFC(9562, "UUID")], r: "注文ごとに乱数の UUID を作り、送り直しのときも同じ値を使う。" }],
            },
            { id: "erp-201", l: "201 Created", t: "2xx（成功）", ly: "L7", v: "HTTP/1.1 201 Created", r: "注文が新しく作られたという答え。200 ではなく 201 が返る。" },
            { id: "erp-location", l: "Locationヘッダー", t: "Location と WWW-Authenticate", ly: "L7", v: "Location: /v1/orders/ord_7f3a", r: "作られた注文の URI。あとで状態を GET で確かめるのに使う。401 のときは WWW-Authenticate で理由が返る。" },
          ],
        },
        {
          id: "erp-tcp", l: "TCP", ly: "L4",
          r: "HTTPS は TCP の上で動く。認可サーバーと API ゲートウェイに別々に接続を作る。",
          c: [
            { id: "erp-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で接続を作る。" },
            { id: "erp-port", l: "ウェルノウンポート", ly: "L4", v: "50000 → 443", r: "宛先は HTTPS の 443 番。送信元は OS が選んだ一時的な番号。" },
            { id: "erp-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 443。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
          ],
        },
        {
          id: "erp-encap", l: "カプセル化", ly: "L3",
          r: "HTTP → TLS → TCP → IP → Ethernet の順に包んで送り出す。",
          c: [
            { id: "erp-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.20.10。会社のファイアウォールで 203.0.113.5 に書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "erp-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:20::10 のまま取引先に届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "erp-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "注文の JSON が大きいと、いくつもの TCP セグメントに分けて運ぶ。" },
            { id: "erp-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れるデータの単位。宛先 MAC・送信元 MAC・タイプのあとに IP パケットが入る。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "宛先 MAC はファイアウォールの 00:00:5E:00:53:01。", c: [{ id: "hdr-eth", hdr: "eth" }] },
          ],
        },
      ],
    },
    {
      id: "fw", l: "FW", full: "会社のファイアウォール（ルーター）", zone: "lan", col: 1, row: 1, icon: "wall", t: "ファイアウォール", tc: ["ccna"],
      r: "会社の出入口。中から外へは許した宛先だけを通し、外から中へは Webhook の受け口への 443 番だけを通す。",
      c: [
        {
          id: "fw-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.20.10:50000 ⇔ 203.0.113.5:61001",
          r: "外へ出るとき送信元を会社のグローバル IP アドレスとポートに書き換え、返事が来たら逆に戻す。",
          c: [
            { id: "fw-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダから割り当てられた、会社のインターネット側のアドレス。取引先はこのアドレスを許可リストに入れておくことが多い。" },
            { id: "fw-portfwd", l: "ポートフォワーディング", ly: "L4", v: "203.0.113.5:443 → 192.168.30.20:443", r: "取引先から届く Webhook を、DMZ の受け口サーバーへ転送する。IPv6 では変換せず、受け口の 443 番だけを許可する。", rel: ["whr-endpoint"] },
          ],
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "中から始めた接続を覚えておき、その返事だけを自動で通す。201 の応答もこれで戻ってくる。" },
        { id: "fw-dmz", l: "DMZ", ly: "L3", v4: "192.168.30.0/24", v6: "2001:db8:30::/64", r: "外から届く Webhook の受け口は DMZ に置き、受発注サーバーのいる LAN とは分ける。受け口が乗っ取られても LAN へは広がりにくい。" },
        { id: "fw-infilter", l: "パケットフィルタリング", ly: "L4", v: "許可：送信元 198.51.100.5・2001:db8:80::/48 → 受け口の 443", r: "外から中へは、取引先のアドレスから受け口の 443 番への通信だけを通し、ほかは捨てる。" },
        { id: "fw-allow", l: "許可リスト", ly: "L4", v: "宛先 api.example.com・auth.example.com の TCP 443 だけ", r: "受発注サーバーが外へ出てよい宛先を絞る。乗っ取られても、ほかのサーバーへ情報を送り出しにくくなる。" },
        { id: "fw-rtable", l: "ルーティングテーブル", ly: "L3", v4: "0.0.0.0/0 → ISP", v6: "::/0 → ISP", r: "会社の外宛てはすべてプロバイダへ送る。" },
        { id: "fw-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターとして転送するたびに1減らす（IPv6 ではホップリミット）。" },
        { id: "fw-ntp", l: "NTP サーバー", ly: "L7", r: "外の NTP サーバーに合わせた時刻を、社内のサーバーに配る。", rel: ["erp-ntp"] },
      ],
    },
    /* ---------------- 那覇の会社の DMZ ---------------- */
    {
      id: "whr", l: "Webhook受け口", full: "Webhook の受け口サーバー（hooks.example.jp）", zone: "ndmz", col: 0, row: 1, icon: "inbox", t: false,
      v4: "192.168.30.20", v6: "2001:db8:30::20",
      d: "取引先から届く Webhook（HTTP の POST による知らせ）を受け取るための Web サーバー。外から届くので DMZ に置く。",
      s: [STDWH],
      r: "出荷が決まったなどの知らせを、取引先から押し付けで受け取る。受発注サーバーが何度も問い合わせ（ポーリング）しなくて済む。",
      c: [
        {
          id: "whr-endpoint", l: "Webhook", t: false, ly: "L7", v: "POST https://hooks.example.jp/partner/orders",
          d: "何かが起きたときに、サービスの側から相手が登録しておいた URL へ HTTP の POST で知らせる仕組み。",
          s: [STDWH],
          r: "取引先の注文 API サーバーが、出荷の知らせ（JSON）をここへ POST する。",
          c: [
            { id: "whr-cert", l: "サーバ証明書", ly: "TLS", v: "CN=hooks.example.jp", r: "受け口も HTTPS で待ち受ける。取引先は証明書を確かめてから知らせを送る。" },
            { id: "whr-queue", l: "キュー", ly: "L7", r: "受け取った知らせはキューに入れ、すぐ 2xx を返す。重い処理はあとで受発注サーバーが行い、送り手を待たせない。" },
            { id: "whr-200", l: "200 OK", t: "2xx（成功）", ly: "L7", r: "2xx を返せば、取引先は届いたとみなす。それ以外や時間切れは失敗として送り直される。" },
            { id: "whr-idem", l: "べき等", ly: "L7", v: "webhook-id: msg_2Kc…", r: "送り手は失敗すると同じ知らせを送り直すので、webhook-id で重複を見分け、2回目は捨てる。" },
          ],
        },
        {
          id: "whr-hmac", l: "HMAC", ly: "L7", v: "HMAC-SHA256",
          r: "届いた知らせが本当に取引先から来て、途中で書き換えられていないかを、共有の秘密鍵で計算した値を比べて確かめる。",
          rel: ["api-sign"],
          c: [
            { id: "whr-sig", l: "署名ヘッダー", t: false, ly: "L7", v: "webhook-signature: v1,K5oZfzN95Z9…", d: "Webhook の送り手が、id・時刻・本文をつないだものに HMAC を計算し、Base64 にして付けるヘッダー。", s: [STDWH], r: "受け口は同じ計算をして値が一致するかを見る。一致しなければ 401 などで断る。" },
            { id: "whr-secret", l: "署名用の秘密", t: false, ly: "L7", v: "whsec_…（取引先と共有）", d: "HMAC の計算に使う、送り手と受け手だけが知る鍵。公開鍵ではないので、漏れれば誰でも正しい署名を作れる。", s: [RFC(2104, "HMAC")], r: "Webhook を登録したときに取引先から受け取り、受け口サーバーの設定にしまう。" },
            { id: "whr-ts", l: "webhook-timestamp", t: false, ly: "L7", v: "1798180200（UNIX 時刻）", d: "Webhook を送った時刻。署名の計算に含めるので書き換えられない。", s: [STDWH], r: "今の時刻と大きく離れていたら古い知らせとして捨てる。" },
            { id: "whr-mac", l: "メッセージ認証符号", ly: "L7", r: "HMAC で計算した値そのもの。秘密を知る者しか作れないので、送り手の確認と改ざんの検出が一度にできる。" },
            { id: "whr-const", l: "一定時間の比較", t: false, ly: "L7", d: "2つの値を、どこで食い違っても同じ時間をかけて比べること。比べる時間の差から正しい値を少しずつ当てられる攻撃（タイミング攻撃）を防ぐ。", s: [STDWH], r: "署名の値を比べるときに使う。" },
            { id: "whr-replay", l: "リプレイ攻撃", ly: "L7", r: "盗み見た正しい知らせをあとで送り直す攻撃。時刻の確認と webhook-id の重複の確認で防ぐ。" },
          ],
        },
      ],
    },
    /* ---------------- プロバイダ ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "契約者の回線を束ね、インターネットへの出口になるプロバイダのルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "会社の回線を受け、IPv4 と IPv6 の両方を東京の IX の先へ運ぶ。",
      c: [
        { id: "isprt-dual", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 を同じ回線で同時に運ぶ。会社にはグローバル IPv4 アドレス1つと IPv6 の /48 を割り当てている。" },
        { id: "isprt-route", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → 上流", v6: "::/0 → 上流", r: "契約者のアドレス以外の宛先は、上流（IX の先）へ送る。" },
      ],
    },
    {
      id: "dns", l: "リゾルバー", full: "フルサービスリゾルバー（キャッシュ DNS サーバー）", zone: "isp", col: 1, row: 1, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "受発注サーバーの問い合わせを受け、example.com の権威 DNS サーバーまで代わりに調べる。",
      c: [
        { id: "dns-res", l: "再帰問い合わせ", ly: "L7", r: "受発注サーバーは「答えを最後まで調べて」と頼む。リゾルバーはルートから順にたどる。" },
        { id: "dns-cache", l: "キャッシュDNSサーバ", ly: "L7", v: "TTL 300秒", r: "答えを TTL の間覚えておく。毎晩同じ名前を引くので、2回目からは速い。" },
      ],
    },
    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "IX", full: "IX とインターネットの基幹ルーター", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "Internet Exchange。プロバイダやデータセンターの事業者が集まり、互いのネットワークを直接つなぐ場所。",
      s: [{ label: "インターネットマルチフィード「JPNAP」", href: "https://www.mfeed.ad.jp/" }],
      r: "那覇のプロバイダと取引先のデータセンターのネットワークが、東京・大手町でつながる。",
      c: [
        { id: "core-bgp", l: "BGP", ly: "L3", r: "組織（AS）どうしが、どのアドレスにどの道で行けるかを交換する。取引先の 198.51.100.0/24 への道もこれで決まる。" },
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", v: "AS64500 → AS64501（文書用の番号）", d: "1つの方針で運用されるネットワークのまとまり。プロバイダやデータセンターの事業者ごとに AS 番号を持ち、BGP で経路を交換する。", s: [RFC(4271, "BGP-4"), RFC(5398, "文書用の AS 番号")], r: "那覇のプロバイダの AS から、取引先のデータセンターの AS へ渡る。" },
      ],
    },
    /* ---------------- 取引先のデータセンター ---------------- */
    {
      id: "tfw", l: "取引先FW", full: "取引先のファイアウォール", zone: "pdmz", col: 0, row: 1, icon: "shield-lock", t: false,
      d: "取引先のデータセンターの入口に置いたファイアウォール。DMZ と内部 LAN を分け、出入りする通信をルールで絞る。",
      s: [RFC(3022, "NAPT")],
      r: "外からは API ゲートウェイと認可サーバーの 443 番だけを通す。内部の注文 API サーバーには外から直接届かない。",
      c: [
        { id: "tfw-filter", l: "パケットフィルタリング", ly: "L4", v: "許可：送信元 203.0.113.5・2001:db8:20::/48 → 443", r: "取引先によっては、契約した会社のアドレスからしか API につながせない。" },
        { id: "tfw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "外から始まった API の接続も、内から始めた Webhook の接続も、状態を覚えて返事だけを通す。" },
        { id: "tfw-napt", l: "NAPT（送信側）", t: "NAPT", ly: "L4", ip: 4, v: "172.16.1.21 → 198.51.100.5", r: "注文 API サーバーが Webhook を送るとき、送信元を取引先のグローバル IP アドレスに書き換える。" },
      ],
    },
    {
      id: "apigw", l: "APIゲートウェイ", full: "API ゲートウェイ（api.example.com）", zone: "pdmz", col: 1, row: 1, icon: "arrows-split-2", t: false,
      v4: "198.51.100.80", v6: "2001:db8:80::80",
      d: "API の手前に置く入口のサーバー。TLS の終端・認証と認可・レート制限・WAF・振り分けなど、どの API にも共通の処理を引き受ける。",
      s: [RFC(6750, "Bearer トークンの使い方"), OWASPAPI],
      r: "注文の POST を受け、mTLS・トークン・回数を確かめてから、内部の注文 API サーバーへ渡す。",
      c: [
        {
          id: "gw-mtls", l: "mTLS の終端", t: false, ly: "TLS",
          d: "クライアント証明書を求める TLS を、ここで終わらせること。確かめた証明書の情報は、後ろの処理（トークンの照合など）に渡す。",
          s: [RFC(8705, "OAuth 2.0 の mTLS")],
          r: "受発注サーバーのクライアント証明書を確かめ、その証明書の SHA-256 のハッシュ値を覚えておく。",
          c: [
            { id: "gw-ca", l: "認証局", ly: "TLS", r: "取引先が信頼する認証局の証明書を入れておき、クライアント証明書の署名をたどる。" },
            { id: "gw-ocsp", l: "OCSP", ly: "TLS", r: "クライアント証明書が失効していないかを確かめる。秘密鍵が漏れた証明書はここで断る。" },
            { id: "gw-hash", l: "SHA-256", ly: "TLS", v: "x5t#S256 = bwcK0esc3ACC3DB2Y5_lESsXE8o9ltc05O89jdN-dg2", r: "証明書の DER 符号のハッシュ値。トークンに書かれた値と比べる。" },
          ],
        },
        {
          id: "gw-waf", l: "WAF", ly: "L7",
          r: "TLS を復号した HTTP の中身を調べ、攻撃や形のおかしい要求を API に渡す前に止める。",
          c: [
            { id: "gw-schema", l: "スキーマの検証", t: false, ly: "L7", v: "OpenAPI の定義どおりか", d: "要求の JSON が、API の定義（OpenAPI など）に書いた項目・型・桁に合っているかを確かめること。", s: [OWASPAPI], r: "数量が数字でない、知らない項目がある、などの注文はここで 400 にする。" },
            { id: "gw-ddos", l: "DDoS攻撃", ly: "L7", r: "大量の要求で API を止める攻撃。レート制限はクライアントごとの上限で、回線をあふれさせる規模の攻撃は手前の対策サービスで防ぐ。" },
            { id: "gw-sqli", l: "SQLインジェクション", ly: "L7", r: "注文番号などに SQL の命令を混ぜる攻撃。シグネチャで見つけて止める。" },
          ],
        },
        {
          id: "gw-rate", l: "レート制限", ly: "L7", v: "1クライアントあたり 1秒に10件",
          r: "1つのクライアントが送ってよい回数を決め、超えた分は 429 で断る。ほかの会社の注文を巻き込んで API が止まるのを防ぐ。",
          c: [
            { id: "gw-429", l: "429 Too Many Requests", t: "429 と 503", ly: "L7", r: "決まった時間に送りすぎたという答え。認証の失敗ではないので、待てば通る。" },
            { id: "gw-bucket", l: "トークンバケツ", ly: "L7", v: "1秒に10個たまる、最大20個", r: "要求のたびにバケツから1つ使う。空なら 429。バケツの大きさが一度に送れる上限になる。" },
            {
              id: "gw-retryafter", l: "Retry-After", t: false, ly: "L7", v: "HTTP/1.1 429 Too Many Requests／Retry-After: 30",
              d: "応答のヘッダーで、何秒たってから（または何時に）送り直してよいかを知らせる。429 や 503 と一緒に返す。",
              s: [RFC(6585, "追加の HTTP ステータスコード"), RFC(9110, "HTTP の意味")],
              r: "受発注サーバーはこの秒数を待ってから送り直す。",
              rel: ["erp-retry"],
            },
          ],
        },
        {
          id: "gw-jwtverify", l: "アクセストークンの検証", t: "アクセストークン", ly: "L7",
          r: "Bearer で届いた JWT を、認可サーバーに問い合わせずに自分で確かめる。合わなければ 401、権限が足りなければ 403。",
          rel: ["as-jwt"],
          c: [
            {
              id: "gw-jwks", l: "JWKS", t: false, ly: "L7", v: "GET https://auth.example.com/.well-known/jwks.json",
              d: "JSON Web Key Set。認可サーバーが署名の確かめに使う公開鍵を、JSON の一覧にして公開したもの。鍵ごとに kid が付く。",
              s: [RFC(7517, "JWK"), RFC(8414, "認可サーバーのメタデータ")],
              r: "JWT のヘッダーの kid に合う公開鍵を取り、しばらく覚えておく。鍵を替えるときも kid で見分ける。",
              rel: ["as-jwksuri"],
            },
            { id: "gw-sig", l: "デジタル署名", ly: "L7", v: "RS256", r: "認可サーバーの公開鍵で署名を確かめる。alg を none や別の方式に書き換えたトークンは受け付けない。" },
            { id: "gw-exp", l: "exp（有効期限）", t: false, ly: "L7", v: "exp: 1798162500", d: "JWT のクレームの1つ。この時刻を過ぎたトークンは受け付けない。UNIX 時刻（秒）で書く。", s: [RFC(7519, "JWT")], r: "期限切れなら 401 と WWW-Authenticate: Bearer error=\"invalid_token\" を返す。時計のずれは数十秒まで許す。" },
            { id: "gw-aud", l: "iss と aud", t: false, ly: "L7", v: "iss: https://auth.example.com／aud: https://api.example.com", d: "JWT のクレーム。iss はトークンを出した者、aud はトークンを受け取ってよい相手。", s: [RFC(7519, "JWT"), RFC(9068, "アクセストークンの JWT プロファイル")], r: "ほかの API 向けに出たトークンを使い回されないよう、aud が自分であることを確かめる。" },
            { id: "gw-scopecheck", l: "スコープの確認", t: false, ly: "L7", v: "scope: orders:write", d: "トークンに書かれたスコープが、呼ばれた API の操作に足りているかを確かめること。足りなければ 403 と error=\"insufficient_scope\" を返す。", s: [RFC(6750, "Bearer トークンの使い方")], r: "POST /v1/orders には orders:write が要る。" },
            { id: "gw-cnf", l: "証明書との結び付け（cnf）", t: false, ly: "L7", v: "cnf: {\"x5t#S256\": \"bwcK0esc…\"}", d: "トークンの cnf クレームに、もらったときのクライアント証明書のハッシュ値を入れておき、使うときの mTLS の証明書と一致するかを確かめる仕組み。", s: [RFC(8705, "OAuth 2.0 の mTLS")], r: "トークンだけが盗まれても、同じ証明書と秘密鍵がなければ使えない。一致しなければ 401。" },
            { id: "gw-401", l: "401 と 403", ly: "L7", r: "401 はトークンがない・期限切れ・署名が合わない。403 はトークンは正しいが権限（スコープ）が足りない。" },
          ],
        },
        { id: "gw-apikey", l: "API キー", ly: "L7", r: "固定の文字列だけで認める方式もあるが、期限がなく漏れると使われ放題。ここでは期限の短いトークンと mTLS を使う。" },
        { id: "gw-lb", l: "ロードバランサ", ly: "L4", r: "注文 API サーバーが複数台なら、ゲートウェイが順に振り分ける。API がステートレスなので、どのサーバーに渡してもよい。" },
        { id: "gw-rproxy", l: "リバースプロキシ", ly: "L7", v: "→ 172.16.1.21:8080", r: "確かめ終わった要求を、新しい接続で内部の注文 API サーバーへ渡す。送り元の会社が分かるよう、クライアント ID をヘッダーに付けて渡す。" },
      ],
    },
    {
      id: "as", l: "認可サーバー", full: "認可サーバー（auth.example.com）", zone: "pdmz", col: 2, row: 1, icon: "key", t: "認可サーバ",
      v4: "198.51.100.90", v6: "2001:db8:90::90",
      r: "クライアントクレデンシャルズグラントでは利用者の同意の場面はなく、登録したクライアント自身を確かめて、短い期限のアクセストークンを JWT で出す。API そのものは持たない。",
      c: [
        {
          id: "as-token", l: "トークンエンドポイント", t: false, ly: "L7", v: "https://auth.example.com/token",
          d: "OAuth 2.0 で、クライアントがグラントを見せてアクセストークンを受け取る、認可サーバーの URL。",
          s: [RFC(6749, "OAuth 2.0")],
          r: "受発注サーバーの POST /token を受ける。",
          c: [
            { id: "as-clientauth", l: "クライアント認証（tls_client_auth）", t: false, ly: "L7", v: "subject: CN=naha-erp.example.jp", d: "mTLS でのクライアント認証のやり方の1つ。証明書が信頼する認証局につながり、登録したクライアントの名前（subject）と合うかを確かめる。", s: [RFC(8705, "OAuth 2.0 の mTLS")], r: "client_id が naha-erp で、出された証明書がその登録と合うときだけトークンを出す。" },
            { id: "as-least", l: "最小特権", ly: "L7", r: "naha-erp に許すスコープは orders:write だけと登録しておき、それ以上を求められても出さない。" },
            { id: "as-refresh", l: "リフレッシュトークン", tc: ["sc"], ly: "L7", v: "出さない", r: "クライアントクレデンシャルズグラントでは出さないのがふつう。期限が切れたら、同じ手順でまた取ればよい。" },
          ],
        },
        {
          id: "as-jwt", l: "JWT", ly: "L7",
          r: "アクセストークンを JWT にする。API ゲートウェイは認可サーバーに問い合わせずに中身を確かめられる。",
          c: [
            { id: "hdr-jwt", hdr: "jwt" },
            { id: "as-header", l: "JOSE ヘッダー", t: false, ly: "L7", v: "{\"typ\":\"at+jwt\",\"alg\":\"RS256\",\"kid\":\"2026-12\"}", d: "JWT の先頭の部分。トークンの種類（typ）、署名の方式（alg）、どの鍵で署名したか（kid）を書く。", s: [RFC(7515, "JWS"), RFC(9068, "アクセストークンの JWT プロファイル")], r: "at+jwt はアクセストークンの印。ID トークンと取り違えないようにする。" },
            { id: "as-claims", l: "クレーム", t: false, ly: "L7", v: "iss・sub・aud・client_id・scope・iat・exp・jti・cnf", d: "JWT のペイロードに入れる、名前と値の組。だれが出したか、だれのものか、いつまで有効かなどを書く。", s: [RFC(7519, "JWT"), RFC(9068, "アクセストークンの JWT プロファイル")], r: "有効期限は5分。cnf にクライアント証明書のハッシュ値を入れて、トークンを証明書に結び付ける。" },
            { id: "as-jti", l: "jti", t: false, ly: "L7", v: "jti: 7d1f0c2e-…", d: "JWT ごとに付ける一意の ID。同じトークンの使い回しを見つけたり、ログで追ったりするのに使う。", s: [RFC(7519, "JWT")], r: "問い合わせがあったとき、どの注文がどのトークンで送られたかをログでたどれる。" },
            { id: "as-hsm", l: "HSM", ly: "L7", r: "トークンに署名する秘密鍵を HSM の中にしまい、外に出さずに署名させる。鍵が盗まれると、誰でも本物そっくりのトークンを作れてしまう。" },
            { id: "as-jws", l: "JWS と JWE", ly: "L7", r: "ここは署名だけの JWS。中身は Base64url で誰でも読めるので、秘密の情報は入れない。" },
          ],
        },
        {
          id: "as-res", l: "トークン応答", t: false, ly: "L7", v: "{\"access_token\":\"eyJ…\",\"token_type\":\"Bearer\",\"expires_in\":300,\"scope\":\"orders:write\"}",
          d: "トークン要求への答え。アクセストークン、種類（Bearer）、有効な秒数、許したスコープを JSON で返す。",
          s: [RFC(6749, "OAuth 2.0")],
          r: "受発注サーバーはこれをキャッシュして、注文の POST に使う。",
        },
        { id: "as-meta", l: "認可サーバーのメタデータ", t: false, ly: "L7", v: "https://auth.example.com/.well-known/oauth-authorization-server", d: "認可サーバーが、トークンエンドポイントや jwks_uri などの場所と使える方式を JSON で公開したもの。", s: [RFC(8414, "認可サーバーのメタデータ")], r: "API ゲートウェイや受発注サーバーは、ここを読めば各 URL を手で設定しなくて済む。" },
        { id: "as-jwksuri", l: "jwks_uri", t: false, ly: "L7", v: "https://auth.example.com/.well-known/jwks.json", d: "認可サーバーのメタデータに書く、公開鍵の一覧（JWKS）の置き場所。", s: [RFC(8414, "認可サーバーのメタデータ")], r: "署名用の秘密鍵は外に出さず、対の公開鍵だけをここで公開する。" },
      ],
    },
    /* ---------------- 取引先の内部LAN ---------------- */
    {
      id: "api", l: "注文API", full: "注文 API サーバー", zone: "pin", col: 0, row: 1, icon: "server-2", t: false,
      v4: "172.16.1.21", v6: "2001:db8:80:1::21",
      d: "取引先の受注システムの入口となるアプリケーションサーバー。REST API で注文を受け付け、DB に書き込む。",
      s: [RFC(9110, "HTTP の意味")],
      r: "API ゲートウェイから渡された注文を DB に登録し、出荷が決まったら Webhook で那覇の会社に知らせる。",
      c: [
        {
          id: "api-rest", l: "REST", ly: "L7",
          r: "注文を URI で表すリソースとして扱い、HTTP のメソッドで操作する。",
          c: [
            { id: "api-uri", l: "URI", ly: "L7", v: "https://api.example.com/v1/orders", r: "注文の集まりを表すエンドポイント。POST で新しい注文が1つ増える。" },
            { id: "api-crud", l: "CRUD", ly: "L7", r: "注文の作成は POST、参照は GET、変更は PATCH、取り消しは DELETE に対応させる。" },
            { id: "api-oas", l: "OpenAPI", ly: "L7", r: "API の項目や型を OpenAPI で書いて那覇の会社に渡す。ゲートウェイのスキーマの検証もこの定義を使う。", rel: ["gw-schema"] },
            { id: "api-stateless", l: "ステートレス", ly: "L7", r: "サーバーは前の要求を覚えない。要求ごとにトークンを付けてもらうので、サーバーを何台に増やしてもよい。" },
          ],
        },
        {
          id: "api-idem", l: "べき等", ly: "L7",
          r: "同じ Idempotency-Key の POST が2回来ても、注文は1つだけ作り、2回目には1回目と同じ 201 の応答を返す。",
          c: [
            { id: "api-keystore", l: "キーの記録", t: false, ly: "L7", v: "naha-erp ＋ キー → 応答（24時間保存）", d: "受け取った Idempotency-Key と、そのときの要求の中身と応答を、一定の期間ためておく表。", s: [IDEMKEY], r: "キーはクライアントごとに分けて覚える。同じキーで中身が違えば 422 を返す。" },
            { id: "api-422", l: "422 Unprocessable Content", t: false, ly: "L7", d: "要求の形式は正しいが、中身を処理できないことを示す HTTP のステータスコード。", s: [RFC(9110, "HTTP の意味"), IDEMKEY], r: "同じ Idempotency-Key で中身の違う注文が来たら、間違いとして 422 を返す。" },
            { id: "api-409", l: "409 Conflict", ly: "L7", r: "同じキーの1回目がまだ処理中のうちに2回目が来たら 409 を返す。" },
          ],
        },
        { id: "api-tx", l: "トランザクション", ly: "L7", r: "注文の登録とキーの記録を1つのトランザクションにまとめ、片方だけ残ることがないようにする。", c: [{ id: "api-acid", l: "ACID特性", ly: "L7", r: "原子性・一貫性・独立性・耐久性。注文だけできてキーの記録がない、という状態を残さない。" }] },
        {
          id: "api-wh", l: "Webhookの送信", t: false, ly: "L7", v: "POST https://hooks.example.jp/partner/orders",
          d: "出来事が起きたときに、相手が登録した URL へ知らせを POST すること。2xx が返らなければ、間隔をのばしながら送り直す。",
          s: [STDWH],
          r: "注文の出荷が決まったら、那覇の会社の受け口に知らせる。",
          c: [
            { id: "api-sign", l: "HMAC", ly: "L7", v: "HMAC-SHA256(秘密, id.timestamp.本文)", r: "webhook-id と時刻と本文をつないで HMAC を計算し、webhook-signature ヘッダーに付ける。", rel: ["whr-hmac"] },
            { id: "api-backoff", l: "送り直し", t: false, ly: "L7", v: "すぐ → 5秒 → 5分 → 30分 → 2時間 …", d: "Webhook の受け手が 2xx を返さないとき、間隔をのばしながら何度も送り直すこと。何日たってもだめならあきらめて記録する。", s: [STDWH], r: "那覇の受け口が保守で止まっていても、あとで知らせが届く。" },
          ],
        },
      ],
    },
    {
      id: "db", l: "DB", full: "受注 DB", zone: "pin", col: 1, row: 1, icon: "database", t: false,
      v4: "172.16.1.31", v6: "2001:db8:80:1::31",
      d: "取引先の注文や在庫をためておくデータベースのサーバー。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類9", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "注文と Idempotency-Key の記録をためる。インターネットからは届かない。",
      c: [{ id: "db-pk", l: "主キー", ly: "L7", v: "(client_id, idempotency_key)", r: "クライアントとキーの組を主キーにしておけば、同時に同じキーが来ても DB が2つ目の登録を断る。" }],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["erp", "fw"], ["fw", "whr"], ["fw", "isprt"], ["isprt", "dns"], ["isprt", "core"],
    ["core", "tfw"], ["tfw", "apigw"], ["tfw", "as"], ["apigw", "api"], ["api", "db"], ["api", "tfw"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "夜 2:00、受発注サーバーのバッチが起動し、その日の発注を JSON にまとめる。時計は会社のファイアウォールの NTP に合わせてある。", path: ["erp", "fw", "erp"], on: ["erp-batch", "erp-ntp", "fw-ntp", "erp-ipconf", "erp-addr", "erp-syslog"] },
    { ip: 4, t: "取引先はネットワークの外なので、デフォルトゲートウェイ 192.168.20.1 の MAC アドレスを ARP で調べる。", path: ["erp", "fw", "erp"], on: ["erp-gw", "erp-arp"] },
    { ip: 6, t: "デフォルトゲートウェイ fe80::1 の MAC アドレスを、近隣要請と近隣広告で調べる。", path: ["erp", "fw", "erp"], on: ["erp-gw", "erp-ndp"] },
    { ip: 4, t: "auth.example.com の A レコードを、プロバイダのリゾルバーに問い合わせる（UDP 53）。ファイアウォールが NAPT で送信元を書き換える。", path: ["erp", "fw", "isprt", "dns"], on: ["erp-dns", "erp-arec", "fw-napt", "dns-res"] },
    { ip: 6, t: "auth.example.com の AAAA レコードを、プロバイダのリゾルバーに問い合わせる（UDP 53）。IPv6 では送信元はそのまま。", path: ["erp", "fw", "isprt", "dns"], on: ["erp-dns", "erp-aaaa", "dns-res"] },
    { t: "リゾルバーが権威 DNS サーバーまでたどって答えを返し、TTL の間キャッシュする。api.example.com も同じように調べておく。", path: ["dns", "isprt", "fw", "erp"], on: ["dns-cache", "erp-arec", "erp-aaaa"] },
    { ip: 4, t: "認可サーバーの 443 番へ TCP の SYN を送る。ファイアウォールは許可リストの宛先かを確かめ、NAPT で書き換えて外へ出す。取引先の FW も送信元 203.0.113.5 を許可している。", path: ["erp", "fw", "isprt", "core", "tfw", "as"], pk: [
      { seg: ["erp", "fw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.20.10", dip: "198.51.100.90", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["fw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.90", ttl: "63", sport: "61001", dport: "443", note: "許可リストに合ったので通し、NAPT で送信元の IP とポートを書き換える。" },
      { seg: ["core", "tfw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.90", ttl: "55", sport: "61001", dport: "443", note: "インターネットのルーターを何台も通るので、TTL はその数だけ減っている。" },
      { seg: ["tfw", "as"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:31", sip: "203.0.113.5", dip: "198.51.100.90", ttl: "54", sport: "61001", dport: "443", note: "取引先の FW はルーターとして転送するので、MAC が付け替わり TTL が1減る。アドレスは変えない。" },
    ], on: ["erp-tcp", "erp-3way", "erp-port", "fw-allow", "fw-napt", "fw-ttl", "core-bgp", "tfw-filter", "isprt-route", "core-as"] },
    { ip: 6, t: "認可サーバーの 443 番へ TCP の SYN を送る。IPv6 では NAPT がなく、送信元 2001:db8:20::10 のまま届く。", path: ["erp", "fw", "isprt", "core", "tfw", "as"], pk: [
      { seg: ["erp", "fw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:20::10", dip: "2001:db8:90::90", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["fw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:20::10", dip: "2001:db8:90::90", ttl: "63", sport: "50000", dport: "443", note: "IPv6 では書き換えなし。許可リストの確かめだけをする。" },
      { seg: ["tfw", "as"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:31", sip: "2001:db8:20::10", dip: "2001:db8:90::90", ttl: "54", sport: "50000", dport: "443", note: "途中のルーターの数だけホップリミットが減る。" },
    ], on: ["erp-tcp", "erp-3way", "erp-port", "fw-allow", "core-bgp", "tfw-filter", "isprt-dual", "isprt-route", "core-as"] },
    { t: "TLS 1.3 の ClientHello（SNI は auth.example.com）を送る。認可サーバーは ServerHello とサーバー証明書に加えて、CertificateRequest でクライアント証明書を求める。", path: ["erp", "fw", "isprt", "core", "tfw", "as", "tfw", "core", "isprt", "fw", "erp"], on: ["erp-tls", "erp-sni", "erp-ecdh", "erp-servercert", "erp-certreq", "fw-stateful"] },
    { t: "受発注サーバーはクライアント証明書と、秘密鍵で署名した CertificateVerify を送る。認可サーバーは認証局までの署名と、登録した名前（subject）を確かめる。", path: ["erp", "fw", "isprt", "core", "tfw", "as"], on: ["erp-mtls", "erp-cert", "erp-key", "erp-certverify", "as-clientauth", "erp-x509", "erp-kms"] },
    { t: "暗号化した TLS の中で、トークンエンドポイントに POST /token を送る。grant_type=client_credentials、client_id=naha-erp、scope=orders:write。", path: ["erp", "fw", "isprt", "core", "tfw", "as"], on: ["erp-oauth", "erp-cc", "erp-tokenreq", "erp-clientid", "erp-scope", "erp-secret", "as-token", "erp-record"] },
    { t: "認可サーバーが JWT のアクセストークンを作り、秘密鍵で署名（RS256）して返す。有効期限は5分、cnf に証明書のハッシュ値。リフレッシュトークンは出さない。受発注サーバーはキャッシュする。", path: ["as", "tfw", "core", "isprt", "fw", "erp"], on: ["as-jwt", "as-header", "as-claims", "as-jws", "as-res", "as-refresh", "erp-tokencache", "as-hsm", "as-jti", "as-least"] },
    { ip: 4, t: "API ゲートウェイ api.example.com とも TCP と TLS をつなぐ。ここでも同じクライアント証明書で mTLS。ゲートウェイは証明書を確かめ、OCSP で失効していないかも見る。", path: ["erp", "fw", "isprt", "core", "tfw", "apigw"], pk: [
      { seg: ["erp", "fw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.20.10", dip: "198.51.100.80", ttl: "64", sport: "50002", dport: "443" },
      { seg: ["fw", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.80", ttl: "63", sport: "61003", dport: "443", note: "別の接続なので、NAPT は別のポート番号を割り当てる。" },
      { seg: ["tfw", "apigw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.5", dip: "198.51.100.80", ttl: "54", sport: "61003", dport: "443" },
    ], on: ["erp-mtls", "erp-sni", "gw-mtls", "gw-ca", "gw-ocsp", "gw-hash"] },
    { ip: 6, t: "API ゲートウェイ api.example.com とも TCP と TLS をつなぐ。ここでも同じクライアント証明書で mTLS。ゲートウェイは証明書を確かめ、OCSP で失効していないかも見る。", path: ["erp", "fw", "isprt", "core", "tfw", "apigw"], pk: [
      { seg: ["erp", "fw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:20::10", dip: "2001:db8:80::80", ttl: "64", sport: "50002", dport: "443" },
      { seg: ["tfw", "apigw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:20::10", dip: "2001:db8:80::80", ttl: "54", sport: "50002", dport: "443", note: "IPv6 は端から端まで同じアドレスとポート。途中のルーターの数だけホップリミットが減る。" },
    ], on: ["erp-mtls", "erp-sni", "gw-mtls", "gw-ca", "gw-ocsp", "gw-hash"] },
    { t: "注文を POST /v1/orders で送る。Authorization: Bearer にアクセストークン、Content-Type: application/json、送り直しに備えて Idempotency-Key を付ける。", path: ["erp", "fw", "isprt", "core", "tfw", "apigw"], on: ["erp-http", "erp-post", "erp-bearer", "erp-json", "erp-ctype", "erp-idem", "erp-timeout", "erp-uuid", "erp-https", "erp-mtu"] },
    { t: "API ゲートウェイが TLS を復号し、WAF で JSON が API の定義どおりか、攻撃の文字列がないかを調べる。レート制限のトークンバケツから1つ使う。", path: ["apigw"], on: ["gw-waf", "gw-schema", "gw-sqli", "gw-rate", "gw-bucket", "gw-ddos"] },
    { t: "JWT のヘッダーの kid に合う公開鍵を、認可サーバーの jwks_uri から取る（覚えていれば省く）。", path: ["apigw", "tfw", "as", "tfw", "apigw"], on: ["gw-jwks", "as-jwksuri", "as-meta"] },
    { t: "署名、exp、iss と aud、スコープ orders:write を確かめる。さらに cnf のハッシュ値が、いま mTLS で出された証明書のハッシュ値と一致するかを見る。全部合格。", path: ["apigw"], on: ["gw-jwtverify", "gw-sig", "gw-exp", "gw-aud", "gw-scopecheck", "gw-cnf", "gw-hash", "gw-apikey"] },
    { t: "ゲートウェイはリバースプロキシとして、新しい接続で内部の注文 API サーバーへ要求を渡す。", path: ["apigw", "api"], pk: [
      { seg: ["tfw", "apigw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.5", "2001:db8:20::10"], dip: ["198.51.100.80", "2001:db8:80::80"], ttl: "54", sport: ["61003", "50002"], dport: "443" },
      { seg: ["apigw", "api"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:41", sip: ["172.16.1.1", "2001:db8:80:1::1"], dip: ["172.16.1.21", "2001:db8:80:1::21"], ttl: "64", sport: "40001", dport: "8080", "クライアント": "X-Client-Id: naha-erp", note: "TLS と TCP はゲートウェイで終わり、内部へは別の接続になる。IP・ポート・TTL がすべて新しくなり、確かめたクライアント ID をヘッダーで渡す。" },
    ], on: ["gw-rproxy", "api-rest", "api-uri", "api-stateless", "gw-lb", "api-oas", "api-crud"] },
    { t: "注文 API サーバーは Idempotency-Key がまだ記録にないことを確かめ、注文とキーの記録を1つのトランザクションで DB に書く。主キーが二重の登録を防ぐ。", path: ["api", "db"], on: ["api-idem", "api-keystore", "api-409", "api-tx", "db-pk", "api-acid", "api-422"] },
    { t: "201 Created と Location: /v1/orders/ord_7f3a が、ゲートウェイを通って返る。ファイアウォールはステートフルインスペクションで通し、NAPT を元に戻す。", path: ["api", "apigw", "tfw", "core", "isprt", "fw", "erp"], on: ["erp-201", "erp-location", "fw-stateful", "fw-napt"] },
    { ip: 4, t: "数時間後、出荷が決まる。注文 API サーバーが HMAC で署名した Webhook を hooks.example.jp へ POST する。取引先の FW が NAPT、会社の FW がポートフォワーディングで宛先を書き換える。", path: ["api", "tfw", "core", "isprt", "fw", "whr"], pk: [
      { seg: ["api", "tfw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:61", sip: "172.16.1.21", dip: "203.0.113.5", ttl: "64", sport: "45000", dport: "443" },
      { seg: ["tfw", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "198.51.100.5", dip: "203.0.113.5", ttl: "63", sport: "52000", dport: "443", note: "取引先の FW が NAPT で、送信元を取引先のグローバル IP アドレスに書き換える。" },
      { seg: ["isprt", "fw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: "198.51.100.5", dip: "203.0.113.5", ttl: "55", sport: "52000", dport: "443", note: "途中のルーターの数だけ TTL が減る。" },
      { seg: ["fw", "whr"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:03", sip: "198.51.100.5", dip: "192.168.30.20", ttl: "54", sport: "52000", dport: "443", note: "会社の FW がポートフォワーディングで、宛先を DMZ の受け口サーバーに書き換える。" },
    ], on: ["api-wh", "api-sign", "tfw-napt", "fw-portfwd", "fw-global", "whr-endpoint", "whr-cert", "fw-dmz", "fw-infilter"] },
    { ip: 6, t: "数時間後、出荷が決まる。注文 API サーバーが HMAC で署名した Webhook を hooks.example.jp（2001:db8:30::20）へ POST する。IPv6 では書き換えはなく、会社の FW は受け口の 443 番だけを通す。", path: ["api", "tfw", "core", "isprt", "fw", "whr"], pk: [
      { seg: ["api", "tfw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:61", sip: "2001:db8:80:1::21", dip: "2001:db8:30::20", ttl: "64", sport: "45000", dport: "443" },
      { seg: ["fw", "whr"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:03", sip: "2001:db8:80:1::21", dip: "2001:db8:30::20", ttl: "54", sport: "45000", dport: "443", note: "IPv6 は端から端まで同じアドレスとポート。FW はルールで通すかどうかだけを決める。" },
    ], on: ["api-wh", "api-sign", "fw-portfwd", "whr-endpoint", "whr-cert", "fw-dmz", "fw-infilter"] },
    { t: "受け口サーバーは webhook-timestamp が今の時刻に近いか、同じ HMAC を計算して webhook-signature と一致するか、webhook-id が初めてかを確かめる。", path: ["whr"], on: ["whr-hmac", "whr-sig", "whr-secret", "whr-ts", "whr-replay", "whr-idem", "whr-mac", "whr-const"] },
    { t: "知らせをキューに入れて、すぐ 200 を返す。2xx が返らなければ、取引先は間隔をのばして送り直す。受発注サーバーはキューから取り出して出荷予定を更新する。", path: ["whr", "fw", "isprt", "core", "tfw", "api"], on: ["whr-queue", "api-backoff", "fw-stateful", "whr-200", "tfw-stateful"] },
  ],
  faults: [
    {
      id: "token-expired", l: "時計のずれでアクセストークンの期限切れ（401）",
      after: 14,
      at: "erp",
      steps: [
        { t: "受発注サーバーの NTP が止まり、時計が10分遅れていた。キャッシュしたトークンをまだ期限内と思い込み、そのまま Bearer に付けて POST する。", path: ["erp", "fw", "isprt", "core", "tfw", "apigw"], on: ["erp-ntp", "erp-tokencache", "erp-bearer", "erp-post"] },
        { t: "API ゲートウェイは正しい時計で exp を見て、期限切れと判断する。署名は正しいが受け付けず、401 と WWW-Authenticate: Bearer error=\"invalid_token\" を返す。", path: ["apigw", "tfw", "core", "isprt", "fw", "erp"], on: ["gw-exp", "gw-401", "erp-location"] },
        { t: "バッチは 401 をエラーとして記録し、注文は1件も取引先に届かない。ログには「401 Unauthorized invalid_token」が並ぶ。", path: ["erp"], on: ["erp-batch"] },
      ],
      check: "JWT のペイロードを Base64url で読んで exp と今の時刻を比べ、timedatectl や chronyc tracking で受発注サーバーの時計のずれを見る。401 を受けたらトークンを取り直す作りにもしておく。",
    },
    {
      id: "rate-limit", l: "送りすぎてレート制限（429）",
      after: 14,
      at: "apigw",
      steps: [
        { t: "月末でたまった1,000件の注文を、バッチが50本の並列で一度に POST する。", path: ["erp", "fw", "isprt", "core", "tfw", "apigw"], on: ["erp-batch", "erp-post", "erp-idem"] },
        { t: "トークンバケツが空になり、ゲートウェイは 429 Too Many Requests と Retry-After: 30 を返す。", path: ["apigw", "tfw", "core", "isprt", "fw", "erp"], on: ["gw-rate", "gw-bucket", "gw-retryafter", "gw-429"] },
        { t: "バッチが Retry-After を無視してすぐ送り直すので、バケツはたまる間もなく、ほとんどが 429 のまま。朝になっても半分以上の注文が届いていない。", path: ["erp", "fw", "isprt", "core", "tfw", "apigw"], on: ["erp-retry", "gw-rate", "erp-cb", "erp-syslog"] },
      ],
      check: "ログで 429 の数と Retry-After の値を数え、取引先の API の利用上限（例 1秒に10件）と並列数を比べる。Retry-After を待ち、指数バックオフとゆらぎを入れ、同じ Idempotency-Key で送り直す。",
    },
    {
      id: "client-cert-expired", l: "クライアント証明書の期限切れ（mTLS の失敗）",
      after: 9,
      at: "erp",
      steps: [
        { t: "CertificateRequest に応えて、受発注サーバーがクライアント証明書を送る。ところが証明書の有効期限（notAfter）が昨日で切れていた。更新を忘れていた。", path: ["erp", "fw", "isprt", "core", "tfw", "as"], on: ["erp-cert", "erp-certverify", "erp-mtls"] },
        { t: "認可サーバーは証明書の確認に失敗し、TLS のアラート（certificate_expired）を送って接続を切る。トークン要求の HTTP までは進まない。", path: ["as", "tfw", "core", "isprt", "fw", "erp"], on: ["as-clientauth", "gw-ca"] },
        { t: "アクセストークンがもらえないので、注文の POST に進めない。バッチのログには「SSL alert certificate expired」が出て、全件が止まる。", path: ["erp"], on: ["erp-batch", "erp-oauth"] },
      ],
      check: "openssl x509 -noout -enddate -in client.crt で期限を見て、openssl s_client -connect auth.example.com:443 -cert client.crt -key client.key でハンドシェイクを試す。証明書の期限は監視に入れ、切れる前に更新する。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。ここではファイアウォールの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。ここでは受発注サーバーの 00:00:5E:00:53:0A。"],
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
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.20.10（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "認可サーバーなら 198.51.100.90、API ゲートウェイなら 198.51.100.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:20::10。"], ["宛先IPアドレス", 128, "認可サーバーなら 2001:db8:90::90、API ゲートウェイなら 2001:db8:80::80。"],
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
        ["暗号化したデータ", 0, "POST /v1/orders のリクエストや Bearer トークンを AEAD（例 AES-GCM）で暗号化したもの。改ざんを見つける認証タグを含む。"],
      ],
    },
    jwt: {
      title: "JWT（アクセストークン）の形", src: [RFC(7519, "JWT"), RFC(7515, "JWS"), RFC(9068, "アクセストークンの JWT プロファイル")],
      fields: [
        ["JOSE ヘッダー", 0, "{\"typ\":\"at+jwt\",\"alg\":\"RS256\",\"kid\":\"2026-12\"} を Base64url にしたもの。"],
        [".", 0, "区切りの点。"],
        ["ペイロード（クレーム）", 0, "iss・sub・aud・client_id・scope・iat・exp・jti・cnf（x5t#S256）を JSON にして Base64url にしたもの。暗号化はしていないので誰でも読める。"],
        [".", 0, "区切りの点。"],
        ["署名", 0, "ヘッダーとペイロードをつないだものに、認可サーバーの秘密鍵で RS256 の署名をしたもの。RSA 2048 ビットの鍵なら 256 バイト。"],
      ],
    },
  },
};
