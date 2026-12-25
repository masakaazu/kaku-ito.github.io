/*
  シナリオ26：那覇のスマホから、パスキー（FIDO2／WebAuthn）で東京のネットバンキングにパスワードなしでログインする

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/passkey.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp・example.com）と、
  私設の 10.0.0.0/8・172.16.0.0/12 を使う。
  銀行は特定の事業者ではなく、WebAuthn Level 3 のよくある形で描く。銀行のサイトは https://bank.example.jp/、
  RP ID は bank.example.jp、パスキーの同期サービスは sync.example.com とする。
  モバイル回線の部分は mobile.mjs を簡単にしたもの（基地局と、UPF・CGN・DNS をまとめた携帯会社のゲートウェイ）。
  authenticatorData の並び（rpIdHash 32バイト・flags 1バイト・signCount 4バイト、UP・UV・BE・BS・AT・ED のビット）、
  RP ID とオリジンの関係、関連オリジン（/.well-known/webauthn）は WebAuthn Level 3 で確かめた。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const WEBAUTHN = { label: "W3C「Web Authentication Level 3」", href: "https://www.w3.org/TR/webauthn-3/" };
const CTAP22 = { label: "FIDO Alliance「Client to Authenticator Protocol 2.2」（ハイブリッド）", href: "https://fidoalliance.org/specs/fido-v2.2-ps-20250714/fido-client-to-authenticator-protocol-v2.2-ps-20250714.html" };
const FIDOPK = { label: "FIDO Alliance「Passkeys」（同期パスキーとデバイス固定パスキー）", href: "https://fidoalliance.org/passkeys/" };
const NIST63B = { label: "NIST SP 800-63B-4「Authentication and Authenticator Management」", href: "https://pages.nist.gov/800-63-4/sp800-63b.html" };
const TS23501 = { label: "3GPP TS 23.501（5G システムの構成）V16.6.0", href: "https://www.etsi.org/deliver/etsi_ts/123500_123599/123501/16.06.00_60/ts_123501v160600p.pdf" };
const TS29281 = { label: "3GPP TS 29.281（GTP-U）V16.1.0", href: "https://www.etsi.org/deliver/etsi_ts/129200_129299/129281/16.01.00_60/ts_129281v160100p.pdf" };

export default {
  id: "passkey",
  order: 26,
  title: "パスキーでネットバンキングにパスワードなしでログインする",
  lead: "那覇のスマホのブラウザで東京のネットバンキングを開き、パスキー（FIDO2／WebAuthn）を登録してから、次の日に指紋だけでログインするまで。秘密鍵と指紋はスマホから出ない。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "ue", label: "スマホ", place: "okinawa", line: 0 },
    { id: "mno", label: "携帯会社の網", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dmz", label: "銀行のデータセンターの DMZ", place: "tokyo", line: 1 },
    { id: "inner", label: "銀行のデータセンターの内部LAN", place: "tokyo", line: 1 },
    { id: "syncz", label: "パスキーの同期サービス（クラウド）", place: "osaka", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（スマホと携帯会社の設備は那覇、IX と銀行のデータセンターは東京・大手町あたり、
     パスキーの同期サービスは大阪のデータセンター） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "スマホと携帯会社の網", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX と銀行のデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪", sub: "パスキーの同期サービス（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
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
    // スマホと基地局の間の電波（那覇の市街から近くの基地局へ。位置は仮の例）
    lines: [{ l: "5G の電波", kind: "radio", pts: [[127.68, 26.21], [127.71, 26.24], [127.73, 26.26]] }],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    WEBAUTHN, CTAP22, FIDOPK, NIST63B, TS23501, TS29281,
    RFC(8152, "COSE"), RFC(8949, "CBOR"), RFC(8446, "TLS 1.3"), RFC(6066, "TLS の拡張"), RFC(6797, "HSTS"),
    RFC(9110, "HTTP の意味"), RFC(6265, "Cookie"), RFC(7239, "Forwarded ヘッダー"), RFC(9293, "TCP"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(6888, "CGN の要件"), RFC(1035, "DNS の仕様"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- スマホ ---------------- */
    {
      id: "phone", l: "スマホ", full: "利用者のスマホ（ブラウザと認証器）", zone: "ue", col: 0, row: 1, icon: "device-mobile", t: false,
      v4: "10.160.0.5", v6: "2001:db8:5:1::a",
      d: "利用者が持つスマートフォン。ブラウザが WebAuthn のクライアントになり、OS に組み込まれた認証器がパスキーの秘密鍵を守る。",
      s: [WEBAUTHN],
      r: "このシナリオの出発点。ブラウザで https://bank.example.jp/ を開き、パスキーを作り、次の日にはそれでログインする。",
      c: [
        {
          id: "ph-5g", l: "5G", ly: "L2",
          r: "スマホは 5G の電波で近くの基地局につながり、携帯会社の網を通ってインターネットへ出る。",
          rel: ["gnb"],
          c: [
            { id: "ph-sim", l: "SIMカード", ly: "L2", r: "携帯会社と契約した加入者を示す。回線の認証に使うだけで、銀行のログインには関わらない。" },
            { id: "ph-air", l: "無線区間の暗号化", t: false, ly: "L2", d: "スマホと基地局の間の電波を、回線の認証で作った鍵で暗号化し、改ざんも検知すること。", s: [TS23501], r: "電波は暗号化されるが、基地局の先では外れる。銀行との通信の中身は TLS で別に守る。" },
          ],
        },
        {
          id: "ph-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.160.0.5", v6: "2001:db8:5:1::a",
          r: "回線につないだときに携帯会社から割り当てられる。送るパケットの送信元に入る。",
          c: [
            { id: "ph-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.160.0.5", r: "携帯会社の網の中だけのアドレス。外へ出るときに CGN が共有のグローバル IP アドレスに置き換える。", rel: ["cgn-cgn"] },
            { id: "ph-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:5:1::a", r: "IPv6 ではスマホ自身がインターネットで通じるアドレスを持つので、変換なしで銀行まで届く。" },
            { id: "ph-dual", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方のアドレスを持ち、相手に AAAA レコードがあれば IPv6 を先に使う。" },
          ],
        },
        {
          id: "ph-dns", l: "DNS", ly: "L7",
          r: "bank.example.jp の IP アドレスを、携帯会社の DNS サーバーに調べてもらう。",
          rel: ["cgn-dns"],
          c: [
            { id: "ph-fqdn", l: "FQDN", ly: "L7", v: "bank.example.jp.", r: "調べる名前。この名前がそのまま、パスキーを結び付ける RP ID にもなる。", rel: ["rp-rpid"] },
            { id: "ph-arec", l: "Aレコード", ly: "L7", ip: 4, v: "bank.example.jp → 192.0.2.80", r: "銀行の入口（WAF とロードバランサー）の IPv4 アドレス。" },
            { id: "ph-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "bank.example.jp → 2001:db8:80::80", r: "銀行の入口の IPv6 アドレス。" },
          ],
        },
        {
          id: "ph-https", l: "HTTPS", ly: "TLS",
          r: "WebAuthn は安全なオリジン（HTTPS）でしか使えない。チャレンジも署名も TLS の中で運ぶ。",
          rel: ["waf-tlsterm"],
          c: [
            {
              id: "ph-tcp", l: "TCP", ly: "L4", v: "50000 → 443",
              r: "まず銀行の入口の 443 番と接続を作る。",
              c: [
                { id: "ph-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK の3回で接続ができる。" },
                { id: "ph-wellknown", l: "ウェルノウンポート", ly: "L4", v: "443（HTTPS）", r: "銀行の入口は 443 番で待ち受ける。" },
                { id: "ph-ephemeral", l: "動的ポート", t: false, ly: "L4", v: "50000", d: "クライアントが通信のたびに一時的に使うポート番号（49152〜65535）。エフェメラルポートともいう。", s: [RFC(6335, "ポート番号の割り当て")], r: "スマホ側の 50000 番。IPv4 では CGN が別の番号に書き換える。" },
                { id: "ph-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートは 443（HTTPS）。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
              ],
            },
            {
              id: "ph-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
              r: "1往復で鍵を決め、以後の HTTP をすべて暗号化する。",
              c: [
                { id: "ph-certverify", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS", r: "相手が本物の bank.example.jp かを、認証局の署名をたどって確かめる。期限切れや名前違いならここで止まる。", c: [{ id: "ph-rootcert", l: "ルート証明書", ly: "TLS", r: "OS やブラウザに最初から入っている信頼の出発点。" }] },
                { id: "ph-sni", l: "SNI", t: false, ly: "TLS", v: "bank.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "WAF はこの名前で bank.example.jp の証明書を選ぶ。" },
                { id: "ph-ecdh", l: "ECDH", ly: "TLS", r: "スマホと WAF が公開値を交換し、それぞれが同じ鍵を計算する。鍵そのものは流れない。" },
                { id: "ph-pfs", l: "前方秘匿性", ly: "TLS", r: "接続ごとに使い捨ての鍵を作るので、後で WAF の秘密鍵が漏れても、録っておいた通信は解けない。" },
                { id: "ph-aead", l: "AEAD", ly: "TLS", v: "AES-128-GCM", r: "暗号化と改ざんの検出を一度に行う。" },
                { id: "ph-hsts", l: "HSTS", ly: "TLS", v: "Strict-Transport-Security: max-age=31536000", r: "一度来たら以後は必ず HTTPS でつながせ、証明書のエラーを利用者が無視して進むこともできなくする。" },
                { id: "ph-record", l: "TLSレコード", t: false, ly: "TLS", d: "TLS が運ぶデータの単位。5バイトのヘッダー（種類・版・長さ）の後ろに、暗号化した中身が続く。", s: [RFC(8446, "TLS 1.3")], r: "チャレンジも署名も、この中に暗号化して入る。", c: [{ id: "hdr-tls", hdr: "tls" }] },
              ],
            },
            {
              id: "ph-encap", l: "カプセル化", ly: "L3",
              r: "HTTP → TLS → TCP → IP の順に包んで送り出す。無線区間には Ethernet の MAC アドレスはない。",
              c: [
                { id: "ph-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.160.0.5。CGN で 203.0.113.7 に書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "ph-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:5:1::a のまま、書き換えなしで銀行に届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
                { id: "ph-mtu", l: "MTU", ly: "L2", v: "1500バイト（GTP-U の分は網の側で吸収）", r: "登録の応答は数 KB になることがあり、いくつもの TCP セグメントに分けて運ぶ。" },
              ],
            },
          ],
        },
        {
          id: "ph-browser", l: "Webブラウザ", ly: "L7",
          r: "銀行のページの JavaScript から WebAuthn を呼ばれ、オリジンを確かめてから認証器に仕事を渡す。",
          c: [
            {
              id: "ph-webauthn", l: "WebAuthn", ly: "L7",
              r: "ブラウザが銀行（RP）と認証器の間に立つ API。銀行のページは秘密鍵にも指紋にも触れない。",
              rel: ["rp-fido", "ph-authr"],
              c: [
                { id: "ph-create", l: "credentials.create()", t: false, ly: "L7", v: "navigator.credentials.create({ publicKey })", d: "WebAuthn で新しいパスキー（鍵ペア）を作らせる JavaScript の呼び出し。RP から受け取った登録のオプションを渡す。", s: [WEBAUTHN], r: "登録のときに呼ぶ。答えとして公開鍵とアテステーションが返る。", rel: ["rp-regopt"] },
                { id: "ph-get", l: "credentials.get()", t: false, ly: "L7", v: "navigator.credentials.get({ publicKey, mediation: \"conditional\" })", d: "WebAuthn で登録済みのパスキーを使い、チャレンジに署名させる JavaScript の呼び出し。", s: [WEBAUTHN], r: "ログインのときに呼ぶ。答えとして署名（アサーション）が返る。", rel: ["rp-authopt"] },
                {
                  id: "ph-origin", l: "オリジンの確認", t: false, ly: "L7", v: "https://bank.example.jp",
                  d: "ブラウザが、今のページのオリジン（スキーム・ホスト・ポート）を clientDataJSON に入れ、RP ID がそのオリジンのドメインと同じか、その上位の登録できるドメインのときだけ認証器を使わせること。",
                  s: [WEBAUTHN],
                  r: "ページの JavaScript ではなくブラウザが書き込むので、偽サイトは本物のオリジンを名乗れない。フィッシングに強い理由の中心。",
                  rel: ["rp-phres", "ph-sop"],
                  c: [
                    { id: "ph-rpidcheck", l: "RP ID の確認", t: false, ly: "L7", v: "bank.example.jp（example.jp も可、example.com は不可）", d: "WebAuthn で、RP が指定した RP ID が、ページのオリジンの有効ドメインと同じか、その登録可能な上位ドメインかをブラウザが確かめること。合わなければ SecurityError で止める。", s: [WEBAUTHN], r: "別のドメインのページが bank.example.jp のパスキーを使おうとすると、認証器を呼ぶ前に止まる。", rel: ["rp-rpid"] },
                    { id: "ph-clientdata", l: "clientDataJSON", t: false, ly: "L7", v: "{\"type\":\"webauthn.get\",\"challenge\":\"…\",\"origin\":\"https://bank.example.jp\"}", d: "WebAuthn でブラウザが作る JSON。操作の種類（webauthn.create／webauthn.get）・RP のチャレンジ・オリジンを入れ、そのハッシュ値が署名の対象に入る。", s: [WEBAUTHN], r: "銀行はこの中のチャレンジとオリジンを、自分が出したものと照らし合わせる。" },
                  ],
                },
                { id: "ph-sop", l: "同一オリジンポリシー", t: "Same Origin Policy", ly: "L7", r: "オリジン（スキーム・ホスト・ポートの組）が違うページどうしを分けるブラウザの基本の決まり。WebAuthn も同じオリジンの考え方でサイトを見分ける。" },
                { id: "ph-json", l: "JSON", tc: ["ap"], ly: "L7", r: "オプションも答えも JSON で運ぶ。バイナリの値（チャレンジや署名）は Base64url の文字列にして入れる。" },
                { id: "ph-autofill", l: "自動入力（条件付き UI）", t: false, ly: "L7", v: "<input autocomplete=\"username webauthn\">", d: "WebAuthn の conditional mediation。ログイン欄を押したとき、そのサイトのパスキーをパスワードの自動入力と同じ一覧に出す方式。", s: [WEBAUTHN], r: "利用者は ID も打たずに、出てきたパスキーを選んで指を当てるだけでよい。" },
              ],
            },
            { id: "ph-cookie", l: "Cookie", t: "cookie", ly: "L7", v: "Cookie: sid=…", r: "ログインが済むと銀行がセッション ID を Cookie で渡し、以後の要求に付けて送る。", rel: ["rp-session"] },
          ],
        },
        {
          id: "ph-authr", l: "認証器", full: "プラットフォーム認証器", t: false, ly: "L7",
          d: "WebAuthn で鍵ペアを作り、秘密鍵を守り、本人を確かめてから署名する部品。スマホや PC の OS に組み込まれたものをプラットフォーム認証器、USB や NFC でつなぐものをローミング認証器という。",
          s: [WEBAUTHN],
          r: "スマホに組み込まれた認証器。銀行用の秘密鍵を作ってしまい、署名だけを外へ出す。",
          rel: ["ph-webauthn"],
          c: [
            {
              id: "ph-passkey", l: "パスキー", ly: "L7", v: "RP ID bank.example.jp の鍵ペア",
              r: "銀行ごとに別の鍵ペア。パスワードと違い、覚えることも、銀行に送ることもない。",
              c: [
                { id: "ph-pubkey", l: "公開鍵暗号方式", ly: "L7", r: "秘密鍵はスマホに、公開鍵だけを銀行に預ける。銀行から公開鍵が漏れても、なりすましには使えない。" },
                { id: "ph-ecdsa", l: "ECDSA", ly: "L7", v: "ES256（P-256＋SHA-256、COSE の alg -7）", r: "多くの認証器が使う署名の方式。", c: [{ id: "ph-ecc", l: "楕円曲線暗号", ly: "L7", r: "RSA より短い鍵で同じ強さが出るので、スマホの中の計算も速い。" }] },
                { id: "ph-credid", l: "クレデンシャル ID", t: false, ly: "L7", v: "Base64url で 20〜64 バイトほど", d: "認証器がパスキーを作るときに付ける、そのパスキーを見分ける ID。RP はこれで、どの公開鍵で署名を確かめるかを引く。", s: [WEBAUTHN], r: "銀行のデータベースの鍵になる値。", rel: ["db-cred"] },
                { id: "ph-userhandle", l: "ユーザーハンドル", t: false, ly: "L7", v: "user.id（ランダムな 32 バイト）", d: "RP がアカウントごとに決める ID。パスキーと一緒に認証器にしまわれ、ログインのときに返ってくる。メールアドレスなどの個人の情報を入れないことが勧められている。", s: [WEBAUTHN], r: "ID を打たずにログインしたとき、銀行はこれでどの口座の人かを知る。" },
                { id: "ph-discover", l: "ディスカバラブルクレデンシャル", t: false, ly: "L7", d: "ユーザーハンドルなどを認証器の中にしまい、RP が ID を指定しなくても認証器が自分で見つけられるパスキー。residentKey: required で作らせる。", s: [WEBAUTHN], r: "これがあるので、ID の入力も省いたパスワードレスのログインになる。" },
              ],
            },
            { id: "ph-se", l: "セキュアエレメント", ly: "L7", r: "秘密鍵を、OS からも取り出せない専用の領域にしまい、署名の計算もその中で行う（機種により TEE などの名前）。", c: [
              { id: "ph-tamper", l: "耐タンパ性", ly: "L7", r: "分解や電気的な解析をしても中の鍵を読み出しにくい性質。" },
              { id: "ph-tpm", l: "TPM", ly: "L7", r: "PC で同じ役をするチップ。PC のプラットフォーム認証器は TPM の中で鍵を守る。" },
            ] },
            { id: "ph-sig", l: "デジタル署名", ly: "L7", v: "署名の対象＝authenticatorData ‖ SHA-256(clientDataJSON)", r: "チャレンジとオリジンを含むデータに秘密鍵で署名する。銀行は公開鍵で確かめる。", rel: ["rp-sigverify"], c: [{ id: "ph-hash", l: "ハッシュ関数", ly: "L7", r: "clientDataJSON を SHA-256 で 32 バイトにまとめてから署名の対象に入れる。1文字でも変わると値が変わる。" }] },
            {
              id: "ph-authdata", l: "authenticatorData", t: false, ly: "L7",
              d: "認証器が作る、署名の対象になるバイト列。RP ID のハッシュ値・フラグ・署名カウンターが並び、登録のときは公開鍵などが続く。",
              s: [WEBAUTHN],
              r: "rpIdHash があるので、別のサイト用に作られた署名は銀行で通らない。",
              c: [
                { id: "hdr-authdata", hdr: "authdata" },
                { id: "ph-flags", l: "UV・BE・BS フラグ", t: false, ly: "L7", v: "UP=1・UV=1・BE=1・BS=1", d: "authenticatorData のフラグのうち、UP はその場にいる確認、UV は生体認証や PIN による本人の確認、BE は同期できるパスキーか、BS は今バックアップ（同期）されているかを表すビット。", s: [WEBAUTHN], r: "銀行は UV=1 を必ず確かめ、BE・BS で同期パスキーかどうかを知る。" },
                { id: "ph-signcount", l: "署名カウンター", t: false, ly: "L7", v: "0（同期パスキー）", d: "認証器が署名のたびに増やす数。RP は前より大きいかを見て、複製された認証器を見つける手がかりにする。同期パスキーではふつう 0 のまま。", s: [WEBAUTHN], r: "同期パスキーは複数の端末にあるので数えられず、0 を返す。銀行は 0 なら照合を省く。" },
              ],
            },
          ],
        },
        {
          id: "ph-bio", l: "生体認証", ly: "L7", v: "指紋",
          r: "署名の前に、スマホを持っている人が本人かを確かめる（ユーザー検証）。指紋の情報はスマホの中だけで照合し、銀行へもブラウザへも送らない。",
          rel: ["ph-flags"],
          c: [
            { id: "ph-uv", l: "ユーザー検証", t: false, ly: "L7", v: "userVerification: required", d: "WebAuthn で、認証器が生体認証や PIN でその場の利用者が本人かを確かめること。結果は authenticatorData の UV フラグだけが RP に伝わる。", s: [WEBAUTHN], r: "所持（スマホの秘密鍵）と生体（指紋）の2つの要素を、1回の操作でそろえる。", rel: ["rp-mfa"] },
            { id: "ph-far", l: "他人受入率", ly: "L7", r: "他人の指を本人と誤って通す割合。低いほど安全。" },
            { id: "ph-frr", l: "本人拒否率", ly: "L7", r: "本人なのに通らない割合。指がぬれていると上がる。何度も失敗すると端末の PIN を求められる。" },
            { id: "ph-pin", l: "端末の PIN", t: false, ly: "L7", d: "スマホの画面ロックを解く暗証番号やパスコード。生体認証が使えないときのユーザー検証の代わりになる。", s: [WEBAUTHN], r: "PIN もスマホの中だけで確かめ、銀行には送らない。" },
            { id: "ph-liveness", l: "ライブネス検知", ly: "L7", r: "写真やシリコンの偽の指ではなく、生きた本人の指かを確かめる。" },
          ],
        },
        {
          id: "ph-sync", l: "同期パスキー", t: false, ly: "L7",
          d: "OS やパスワード管理ソフトのアカウントを通して、同じ利用者の複数の端末に写して使えるパスキー。秘密鍵は端末どうしの間で暗号化したまま運ぶ。",
          s: [FIDOPK, NIST63B],
          r: "作ったパスキーは同期サービスに暗号化して預けられ、機種変更しても作り直さずに使える。",
          rel: ["sync"],
          c: [
            { id: "ph-e2e", l: "エンドツーエンド暗号化", t: false, ly: "L7", d: "送り手の端末で暗号化し、受け手の端末でだけ復号すること。途中の中継やクラウドの事業者には中身が読めない。", s: [FIDOPK], r: "同期サービスの事業者にも、銀行用の秘密鍵は読めない。鍵は利用者の端末の画面ロックなどで守られる。", rel: ["sync-store"] },
            { id: "ph-devbound", l: "デバイス固定パスキー", t: false, ly: "L7", d: "1台の端末やセキュリティキーの中から出ず、同期されないパスキー。", s: [FIDOPK, NIST63B], r: "より強い守りがほしいときに使う。端末をなくすと使えなくなるので、予備の手段が要る。", c: [{ id: "ph-key", l: "セキュリティキー", t: false, ly: "L7", d: "USB・NFC・Bluetooth でつなぐ持ち運びのできる FIDO の認証器（ローミング認証器）。中の鍵は外に出ない。", s: [CTAP22], r: "予備として2本目のパスキーを登録しておくと、スマホをなくしても入れる。" }] },
            { id: "ph-recovery", l: "アカウントの復旧", t: false, ly: "L7", d: "認証の手段をすべてなくしたとき、本人を確かめ直して新しい手段を登録させる手続き。ここが弱いと、強い認証も回り道で破られる。", s: [NIST63B], r: "同期パスキーなら新しいスマホでも使えるので、銀行の窓口での復旧が減る。" },
          ],
        },
      ],
    },

    /* ---------------- 携帯会社の網 ---------------- */
    {
      id: "gnb", l: "基地局", full: "5G の基地局（gNB）", zone: "mno", col: 0, row: 1, icon: "antenna", t: "基地局",
      r: "スマホの電波を受け、無線区間の暗号を解いて、携帯会社のゲートウェイへトンネルで運ぶ。",
      c: [
        { id: "gnb-gtp", l: "GTP-U", t: false, ly: "L3", v: "UDP 2152", d: "携帯会社の網の中で、利用者の IP パケットを UDP に包んで運ぶトンネルのプロトコル。", s: [TS29281], r: "スマホのパケットは書き換えずに、外側に IP・UDP・GTP-U のヘッダーを付けて運ぶ。", c: [{ id: "hdr-gtpu", hdr: "gtpu" }] },
        { id: "gnb-teid", l: "TEID", t: false, ly: "L3", v: "上り 0x0000A001", d: "Tunnel Endpoint Identifier。GTP-U のトンネルの受け側を見分ける番号。", s: [TS29281], r: "ゲートウェイはこの番号で、どのスマホのパケットかを見分ける。" },
        { id: "gnb-ho", l: "ハンドオーバー", ly: "L2", r: "歩いて基地局が変わっても、アドレスは変わらず通信が続く。ログインの途中でも切れない。" },
      ],
    },
    {
      id: "cgn", l: "ゲートウェイ", full: "携帯会社のゲートウェイ（UPF・CGN・DNS）", zone: "mno", col: 1, row: 1, icon: "arrows-shuffle", t: false,
      d: "携帯会社の網の出口。GTP-U のトンネルを終えてインターネットへ出す UPF、IPv4 のアドレスを共有させる CGN、利用者向けの DNS サーバーをまとめて描いたもの。",
      s: [TS23501, RFC(6888, "CGN の要件")],
      r: "スマホのパケットの包みを外し、IPv4 なら送信元を書き換えてインターネットへ出す。",
      c: [
        { id: "cgn-upf", l: "UPF", t: false, ly: "L3", v: "198.51.100.20", d: "User Plane Function。5G のコアネットワークで、利用者のデータを転送する機能。GTP-U のトンネルの終わりで、インターネットとの境目になる。", s: [TS23501], r: "TEID でスマホのセッションを見分け、包みを外して元のパケットを出す。" },
        {
          id: "cgn-cgn", l: "CGN", ly: "L4", ip: 4, v: "10.160.0.5:50000 ⇔ 203.0.113.7:40001",
          r: "たくさんのスマホで 1 つのグローバル IP アドレスを分け合う。銀行から見ると、多くの利用者が同じ送信元に見える。",
          rel: ["waf-rate"],
          c: [
            { id: "cgn-napt", l: "NAPT", ly: "L4", ip: 4, r: "送信元のアドレスとポート番号をまとめて書き換え、対応を表に覚える。" },
            { id: "cgn-global", l: "グローバルIPアドレス", ly: "L3", ip: 4, v: "203.0.113.7", r: "携帯会社が持つ共有のアドレス。銀行は IP アドレスだけで利用者を見分けられない。" },
          ],
        },
        { id: "cgn-dns", l: "DNS サーバー", ly: "L7", v4: "198.51.100.53", v6: "2001:db8:53::53", r: "スマホに代わって bank.example.jp を調べ、答えを返す。偽の答えに誘導されても、証明書とオリジンの確認で見破る。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "AS どうしをつなぎ、BGP で交換した経路に従ってパケットを中継するルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "東京の IX で、銀行のデータセンターや大阪の同期サービスへ経路を振り分ける。",
      c: [
        { id: "core-bgp", l: "BGP", ly: "L3", r: "銀行の AS が広告した 192.0.2.0/24 などの経路に従って次の行き先を選ぶ。" },
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "携帯会社・銀行・同期サービスの事業者はそれぞれ別の AS。" },
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "東京の IX で携帯会社と銀行の AS がつながる。" },
        { id: "core-cable", l: "海底ケーブル", t: false, ly: "L2", v: "八重瀬町〜宮崎", d: "海の底に敷いた光ファイバーの通信回線。沖縄と九州の間は複数のルートで結ばれている。", s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }], r: "那覇から本土へは、このケーブルを光の信号で通る。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "62 → 55 あたり", r: "ルーターを通るたびに1減る（IPv6 ではホップリミット）。" },
      ],
    },

    /* ---------------- 銀行のデータセンター ---------------- */
    {
      id: "waf", l: "WAF／LB", full: "WAF とロードバランサー（銀行の入口）", zone: "dmz", col: 0, row: 1, icon: "shield-check", t: false,
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      d: "銀行の Web の入口。TLS を終端して中身を検査し、攻撃を止めてから、内部のサーバーへ振り分ける。",
      s: [RFC(7239, "Forwarded ヘッダー")],
      r: "bank.example.jp の IP アドレスはここ。スマホとの TLS はここで終わり、内部のサーバーとは別の接続を作る。",
      c: [
        { id: "waf-tlsterm", l: "TLS の終端", t: false, d: "クライアントとの TLS の接続を、サーバーの手前の機器（ロードバランサーやリバースプロキシ）で終わらせて復号すること。証明書と秘密鍵はその機器に置く。", s: [RFC(8446, "TLS 1.3")], ly: "TLS", r: "スマホとの TLS を解き、中身を検査してから内部へ送る。内部へも TLS をかけ直すことが多い。", rel: ["ph-tls"], c: [{ id: "waf-cert", l: "サーバ証明書", ly: "TLS", v: "CN／SAN = bank.example.jp", r: "期限が切れると、スマホは TLS の段階で接続を止める。" }] },
        { id: "waf-waf", l: "WAF", ly: "L7", r: "SQL インジェクションなどの攻撃の形を見て止める。WebAuthn の JSON もここを通る。" },
        { id: "waf-rproxy", l: "リバースプロキシ", ly: "L7", r: "利用者からはこれが銀行のサーバーに見える。内部の RP のアドレスは外に出さない。" },
        { id: "waf-rate", l: "レート制限", ly: "L7", r: "同じアカウントや送信元からのログインの試行を一定の回数までに抑える。CGN の裏の多くの利用者を巻き込まないよう、アカウントごとにも数える。", rel: ["cgn-cgn"] },
        { id: "waf-ddos", l: "DDoS攻撃", ly: "L4", r: "大量の通信で入口をあふれさせる攻撃。銀行は上流の対策サービスと組み合わせて守る。" },
        { id: "waf-lb", l: "ロードバランサ", ly: "L4", r: "内部の複数の RP のサーバーに振り分ける。チャレンジはサーバー間で共有するセッションに置くので、どれに振り分けても確かめられる。" },
        { id: "waf-xff", l: "X-Forwarded-For", t: false, ly: "L7", v: "X-Forwarded-For: 203.0.113.7", d: "プロキシやロードバランサーが、元の送信元の IP アドレスを内部のサーバーに伝えるための HTTP ヘッダー。標準の形は Forwarded ヘッダー。", s: [RFC(7239, "Forwarded ヘッダー")], r: "内部のサーバーから見た送信元は WAF になるので、元のアドレスはこのヘッダーで伝える。" },
      ],
    },
    {
      id: "rp", l: "RP", full: "ネットバンキングのサーバー（RP）", zone: "inner", col: 0, row: 1, icon: "server-cog", t: false,
      v: "172.16.10.10（内部は IPv4 だけ）",
      d: "WebAuthn で利用者を認証する側の Web サービス（Relying Party）。チャレンジを作り、届いた公開鍵や署名を確かめる。",
      s: [WEBAUTHN],
      r: "銀行のアプリケーションサーバー。パスワードを持たず、利用者ごとの公開鍵だけで本人を確かめる。",
      c: [
        {
          id: "rp-fido", l: "FIDO2", ly: "L7",
          r: "WebAuthn（ブラウザと RP の間）と CTAP（ブラウザと認証器の間）を合わせた仕組み。",
          rel: ["ph-webauthn"],
          c: [
            { id: "rp-fido1", l: "FIDO", ly: "L7", r: "パスワードに頼らない認証の業界の標準。生体情報も秘密鍵も端末から出さない。" },
            { id: "rp-ctap", l: "CTAP", ly: "L7", v: "ハイブリッド（QR コード＋Bluetooth）", r: "PC でログインするとき、画面の QR コードをスマホで読み、近くにいることを Bluetooth で確かめて、スマホのパスキーを使う。", c: [
              { id: "rp-qr", l: "QRコード", ly: "L7", r: "PC の画面に出し、スマホのカメラで読ませる。中には中継の接続に使う鍵の材料などが入る。" },
              { id: "rp-ble", l: "Bluetooth", ly: "L2", r: "スマホが PC のすぐ近くにいることを確かめる。署名のデータ自体は暗号化した中継サーバー経由で運ぶ。" },
            ] },
          ],
        },
        {
          id: "rp-regopt", l: "登録のオプション", t: false, ly: "L7", v: "PublicKeyCredentialCreationOptions",
          d: "WebAuthn の登録で RP がブラウザに渡す値の組。チャレンジ・RP ID・ユーザーの情報・使える署名の方式・作らせる鍵の条件などを入れる。",
          s: [WEBAUTHN],
          r: "パスキーを作る前に銀行が出す注文書。",
          rel: ["ph-create"],
          c: [
            { id: "rp-chal", l: "チャレンジ", t: "チャレンジレスポンス認証", ly: "L7", v: "challenge=32バイトの乱数", r: "毎回違う乱数を出し、セッションに覚えておく。届いた答えに同じ値が入っていなければ断る。", rel: ["ph-clientdata"] },
            { id: "rp-rpid", l: "RP ID", t: false, ly: "L7", v: "bank.example.jp", d: "WebAuthn で、パスキーを結び付ける RP のドメイン名。オリジンの有効ドメインと同じか、その登録可能な上位ドメインでなければならない。", s: [WEBAUTHN], r: "パスキーはこの名前のサイトでしか使えない。後からドメインを変えると、作ったパスキーが使えなくなる。" },
            { id: "rp-alg", l: "pubKeyCredParams", t: false, ly: "L7", v: "[{ alg: -7 }, { alg: -257 }]（ES256・RS256）", d: "WebAuthn の登録で、RP が受け付ける公開鍵の方式を好みの順に並べたもの。COSE のアルゴリズム番号で書く。", s: [WEBAUTHN, RFC(8152, "COSE")], r: "認証器はこの中から自分が使える方式で鍵を作る。", c: [{ id: "rp-cose", l: "COSE 鍵", t: false, ly: "L7", d: "CBOR で表した暗号の鍵の形式。WebAuthn の公開鍵はこの形で RP に届く。", s: [RFC(8152, "COSE"), RFC(8949, "CBOR")], r: "銀行は COSE 鍵のまま、または変換してデータベースにしまう。" }] },
            { id: "rp-exclude", l: "excludeCredentials", t: false, ly: "L7", d: "WebAuthn の登録で、その利用者がすでに持っているパスキーのクレデンシャル ID の一覧。同じ認証器に重ねて作らせないために渡す。", s: [WEBAUTHN], r: "同じスマホで2回登録しようとすると、認証器が断る。" },
          ],
        },
        {
          id: "rp-attest", l: "アテステーション", t: false, ly: "L7", v: "attestationObject（fmt: none）",
          d: "WebAuthn の登録で、認証器が作った公開鍵と一緒に返す、認証器の種類や出どころを示す証明。認証器の製造者の鍵で署名した形式（packed など）と、何も付けない none がある。",
          s: [WEBAUTHN],
          r: "一般の利用者向けの銀行は機種を限らないので none を受け付ける。社員用のように機種を限るときは署名付きを求める。",
          c: [
            { id: "rp-aaguid", l: "AAGUID", t: false, ly: "L7", v: "16バイト", d: "認証器の機種（またはパスキーの管理ソフト）を表す 128 ビットの ID。登録のときの authenticatorData に入る。", s: [WEBAUTHN], r: "どの管理ソフトのパスキーかを、利用者の設定画面に出すのに使える。" },
            { id: "rp-cbor", l: "CBOR", t: false, ly: "L7", d: "Concise Binary Object Representation。JSON に似たデータを、短いバイナリで表す形式。", s: [RFC(8949, "CBOR")], r: "attestationObject と公開鍵（COSE 鍵）は CBOR で書かれ、Base64url にして JSON に入れて運ぶ。" },
            { id: "rp-mds", l: "FIDO メタデータサービス", t: false, ly: "L7", d: "FIDO Alliance が公開する、認証器の機種ごとの情報（AAGUID・認定のレベル・アテステーションの証明書）の一覧。", s: [{ label: "FIDO Alliance「Metadata Service」", href: "https://fidoalliance.org/metadata/" }], r: "署名付きのアテステーションを確かめるとき、ここから機種の証明書を引く。" },
          ],
        },
        {
          id: "rp-regverify", l: "登録の検証", t: false, ly: "L7",
          d: "RP が、届いた clientDataJSON の type・チャレンジ・オリジンと、authenticatorData の rpIdHash・フラグ・公開鍵の方式を確かめてから、パスキーを登録すること。",
          s: [WEBAUTHN],
          r: "どれか1つでも合わなければ登録しない。",
          c: [
            { id: "rp-sha", l: "SHA-256", ly: "L7", v: "rpIdHash = SHA-256(\"bank.example.jp\")", r: "自分の RP ID のハッシュ値と、authenticatorData の先頭 32 バイトを比べる。" },
            { id: "rp-proof", l: "身元確認", ly: "L7", r: "パスキーを作れるのは、口座を開いたときに本人確認を済ませ、今ログインしている人だけにする。", c: [{ id: "rp-ekyc", l: "eKYC", ly: "L7", r: "口座の開設のとき、本人確認書類と顔の撮影をオンラインで照合する。パスキーはその後のログインを守る。" }] },
          ],
        },
        {
          id: "rp-authopt", l: "認証のオプション", t: false, ly: "L7", v: "PublicKeyCredentialRequestOptions",
          d: "WebAuthn のログインで RP がブラウザに渡す値の組。チャレンジ・RP ID・使ってよいパスキーの一覧・ユーザー検証の要否・待ち時間を入れる。",
          s: [WEBAUTHN],
          r: "ログインのたびに新しいチャレンジで作る。",
          rel: ["ph-get"],
          c: [
            { id: "rp-allow", l: "allowCredentials", t: false, ly: "L7", v: "[]（空）", d: "WebAuthn のログインで、使ってよいパスキーのクレデンシャル ID の一覧。空にすると、認証器がその RP ID のディスカバラブルなパスキーを自分で探す。", s: [WEBAUTHN], r: "空なので、ID を先に入れてもらう必要がない。" },
            { id: "rp-timeout", l: "timeout", t: false, ly: "L7", v: "300000（ミリ秒）", d: "WebAuthn で、ブラウザが利用者の操作を待つ時間の目安。RP も、出したチャレンジの有効期限を決めておく。", s: [WEBAUTHN], r: "時間がたったチャレンジは使えない。" },
          ],
        },
        {
          id: "rp-sigverify", l: "署名の検証", t: false, ly: "L7",
          d: "RP が、クレデンシャル ID で登録済みの公開鍵を引き、authenticatorData と clientDataJSON のハッシュ値への署名が正しいかを確かめること。チャレンジ・オリジン・rpIdHash・UV フラグも照らし合わせる。",
          s: [WEBAUTHN],
          r: "これが通れば、銀行用の秘密鍵を持ち、指紋で本人と確かめられた人だと分かる。",
          rel: ["ph-sig", "db-cred"],
          c: [
            { id: "rp-assert", l: "アサーション", t: false, ly: "L7", v: "id・authenticatorData・clientDataJSON・signature・userHandle", d: "WebAuthn のログインで、認証器とブラウザが RP に返す答えの組。署名と、署名の対象になったデータが入る。", s: [WEBAUTHN], r: "ログインのときにスマホから届く。" },
            { id: "rp-replay", l: "リプレイ攻撃", ly: "L7", r: "チャレンジは1回使ったら消すので、盗み見た答えを送り直しても通らない。" },
            { id: "rp-entity", l: "エンティティ認証", ly: "L7", r: "相手が主張どおりの本物かを確かめること。サーバーは証明書で、利用者はパスキーの署名で確かめる。" },
          ],
        },
        {
          id: "rp-phres", l: "フィッシング耐性のある認証", ly: "L7",
          r: "署名の対象にオリジンと RP ID のハッシュが入るので、偽サイトでパスキーを使わせても銀行では通らない。",
          rel: ["ph-origin"],
          c: [
            { id: "rp-phish", l: "フィッシング", ly: "L7", r: "銀行そっくりの偽サイトへ誘い、ID とパスワードを入れさせる攻撃。パスキーには入力するものがない。" },
            { id: "rp-aitm", l: "AiTM フィッシング", ly: "L7", r: "偽サイトが本物との間に入り、ワンタイムパスワードまで中継する。パスキーでは clientDataJSON のオリジンが偽サイトになり、銀行が断る。" },
            { id: "rp-mitm", l: "中間者攻撃", ly: "L7", r: "通信の途中に割り込む攻撃。TLS の証明書の検証と、署名に入るオリジンの二重で防ぐ。" },
          ],
        },
        {
          id: "rp-mfa", l: "多要素認証", ly: "L7",
          r: "パスキーは、所持（スマホの秘密鍵）と生体（指紋）または知識（PIN）を1回で満たす。",
          rel: ["ph-uv"],
          c: [
            { id: "rp-pw", l: "パスワード認証", t: false, ly: "L7", d: "利用者 ID と、本人だけが知っている文字列を照らし合わせて本人かを確かめる方法。", s: [NIST63B], r: "パスキーを作る前の、今までのログインの方法。パスキーに慣れたら止めてもよい。" },
            { id: "rp-otp", l: "ワンタイムパスワード", ly: "L7", r: "SMS やアプリの6けた。中継されると破られるので、パスキーより弱い。" },
            { id: "rp-list", l: "パスワードリスト攻撃", ly: "L7", r: "他所で漏れた ID とパスワードを試す攻撃。パスキーはサイトごとに別の鍵なので、使い回しが起こらない。" },
          ],
        },
        { id: "rp-risk", l: "リスクベース認証", ly: "L7", r: "いつもと違う振込先や高い金額のとき、もう一度パスキーで確かめさせる（ステップアップ認証）。" },
        {
          id: "rp-session", l: "セッションID", ly: "L7", v: "Set-Cookie: sid=…; Secure; HttpOnly; SameSite=Lax",
          r: "署名が通ったら、ログインしたことをセッション ID で覚え、Cookie で渡す。",
          rel: ["ph-cookie"],
          c: [
            { id: "rp-regen", l: "セッションIDの再発行", ly: "L7", r: "ログインの前後で ID を作り直す。", c: [{ id: "rp-fixation", l: "セッション固定化攻撃", ly: "L7", r: "攻撃者が用意したセッション ID のままログインさせ、その ID で乗っ取る攻撃。作り直しで防ぐ。" }] },
            { id: "rp-hijack", l: "セッションハイジャック", ly: "L7", r: "ログイン後のセッション ID を盗まれると、パスキーを通らずになりすまされる。パスキーが守るのはログインの瞬間まで。" },
            { id: "rp-secure", l: "cookieのSecure属性", ly: "L7", r: "HTTPS のときだけ Cookie を送らせる。" },
            { id: "rp-httponly", l: "HttpOnly 属性", ly: "L7", r: "スクリプトから Cookie を読ませず、XSS で ID を盗まれにくくする。" },
            { id: "rp-samesite", l: "SameSite 属性", ly: "L7", r: "別サイトからの要求に Cookie を付けない。", c: [{ id: "rp-csrf", l: "CSRF", tc: ["ap"], ly: "L7", r: "利用者がログインしたまま罠のページを開くと、勝手に振込の要求を送らせる攻撃。SameSite と CSRF トークンで防ぐ。" }] },
          ],
        },
      ],
    },
    {
      id: "db", l: "DB", full: "認証情報のデータベース", zone: "inner", col: 1, row: 1, icon: "database", t: false,
      v: "172.16.10.20（内部は IPv4 だけ）",
      d: "口座の利用者と、登録したパスキーの情報（クレデンシャル ID・公開鍵・署名カウンターなど）をしまうデータベース。",
      s: [WEBAUTHN],
      r: "RP がパスキーを登録し、ログインのたびに公開鍵を引く台帳。秘密の値は入っていない。",
      c: [
        { id: "db-cred", l: "クレデンシャルの記録", t: false, ly: "L7", v: "クレデンシャル ID・公開鍵（COSE）・ユーザーハンドル・署名カウンター・BE／BS・作った日", d: "RP が登録のときに保存する、パスキー1つ分の情報。", s: [WEBAUTHN], r: "1人が複数のパスキー（スマホと PC など）を持てるよう、利用者ごとに何件でもしまう。", rel: ["ph-credid"] },
        { id: "db-enc", l: "データベース暗号化", ly: "L7", r: "口座の情報を守るため、保存するデータを暗号化しておく。公開鍵は漏れても困らないが、個人の情報は守る。" },
        { id: "db-least", l: "最小特権", ly: "L7", r: "RP のサーバーには、認証に要る表の読み書きだけを許す。" },
      ],
    },

    /* ---------------- パスキーの同期サービス ---------------- */
    {
      id: "sync", l: "同期", full: "パスキーの同期サービス（クラウド）", zone: "syncz", col: 0, row: 1, icon: "cloud-network", t: false,
      v4: "198.51.100.30", v6: "2001:db8:300::30",
      d: "OS の事業者やパスワード管理ソフトの事業者が動かす、パスキーなどを利用者の端末どうしで同期するクラウドのサービス。",
      s: [FIDOPK],
      r: "スマホで作った銀行用のパスキーを、暗号化したまま預かり、同じ利用者の別の端末へ届ける。銀行とは直接やり取りしない。",
      rel: ["ph-sync"],
      c: [
        { id: "sync-store", l: "暗号化した鍵の保管", t: false, ly: "L7", v: "sync.example.com", d: "同期サービスが、端末で暗号化されたパスキーを、中身を読めないまま保管し配ること。", s: [FIDOPK], r: "事業者が読めないので、同期サービスが破られても秘密鍵は漏れにくい。", rel: ["ph-e2e"] },
        { id: "sync-hsm", l: "HSM", ly: "L7", r: "端末をすべてなくしたときの復旧用の鍵を、取り出せない専用の機器で守る形がある。" },
        { id: "sync-cloud", l: "クラウドコンピューティング", ly: "L7", r: "同期は大規模なクラウドのサービスとして動く。止まっても、すでに端末にあるパスキーでのログインには影響しない。" },
        { id: "sync-acct", l: "アカウントの守り", t: false, ly: "L7", d: "同期サービスのアカウント自体を、多要素認証と端末の画面ロックで守ること。ここを乗っ取られると、新しい端末にパスキーが写されてしまう。", s: [NIST63B], r: "同期パスキーの強さは、同期のアカウントの守りの強さに左右される。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "gnb"], ["gnb", "cgn"], ["cgn", "core"], ["core", "waf"], ["waf", "rp"], ["rp", "db"], ["core", "sync"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { ip: 4, t: "那覇でスマホが 5G の基地局につながる。携帯会社から IPv4 アドレス 10.160.0.5 と DNS サーバーのアドレスをもらう。", path: ["phone", "gnb", "cgn", "gnb", "phone"], on: ["ph-5g", "ph-sim", "ph-air", "ph-addr", "ph-private", "ph-dual", "gnb-ho"] },
    /* 1 */ { ip: 6, t: "那覇でスマホが 5G の基地局につながる。携帯会社から /64 のプレフィックスをもらい、2001:db8:5:1::a を使う。", path: ["phone", "gnb", "cgn", "gnb", "phone"], on: ["ph-5g", "ph-sim", "ph-air", "ph-addr", "ph-gua", "ph-dual", "gnb-ho"] },
    /* 2 */ { ip: 4, t: "ブラウザで https://bank.example.jp/ を開く。携帯会社の DNS サーバーで A レコードを引き、銀行の入口 192.0.2.80 を知る。", path: ["phone", "gnb", "cgn", "gnb", "phone"], on: ["ph-dns", "ph-fqdn", "ph-arec", "cgn-dns"] },
    /* 3 */ { ip: 6, t: "ブラウザで https://bank.example.jp/ を開く。携帯会社の DNS サーバーで AAAA レコードを引き、銀行の入口 2001:db8:80::80 を知る。", path: ["phone", "gnb", "cgn", "gnb", "phone"], on: ["ph-dns", "ph-fqdn", "ph-aaaa", "cgn-dns"] },
    /* 4 */ { ip: 4, t: "銀行の入口の 443 番へ TCP の SYN を送る。基地局が GTP-U に包んでゲートウェイへ運び、CGN が送信元を 203.0.113.7 に書き換え、海底ケーブルを通って東京の IX へ。", path: ["phone", "gnb", "cgn", "core", "waf"], pk: [
      { seg: ["phone", "gnb"], "無線ベアラ": "DRB（暗号化）", sip: "10.160.0.5", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443", note: "無線区間には Ethernet の MAC アドレスはない。IP パケットを暗号化して電波で送る。" },
      { seg: ["gnb", "cgn"], "外側の送信元IP": "198.51.100.10", "外側の宛先IP": "198.51.100.20", "外側のポート": "UDP 2152 → 2152", TEID: "0x0000A001", sip: "10.160.0.5", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443", note: "基地局は中のパケットに触れず、外側に IP・UDP・GTP-U のヘッダーを付ける。" },
      { seg: ["cgn", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:70", sip: "203.0.113.7", dip: "192.0.2.80", ttl: "63", sport: "40001", dport: "443", note: "包みを外し、CGN が送信元を 203.0.113.7:40001 に書き換える。ここから Ethernet の MAC が付き、TTL が1減る。" },
      { seg: ["core", "waf"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "203.0.113.7", dip: "192.0.2.80", ttl: "55", sport: "40001", dport: "443", note: "那覇から東京まで、途中のルーターの数だけ TTL が減っている。" },
    ], on: ["ph-tcp", "ph-3way", "ph-wellknown", "ph-ephemeral", "ph-tcphdr", "ph-encap", "ph-ip4hdr", "gnb-gtp", "gnb-teid", "cgn-upf", "cgn-cgn", "cgn-napt", "cgn-global", "core-bgp", "core-ix", "core-cable", "core-ttl"] },
    /* 5 */ { ip: 6, t: "銀行の入口の 443 番へ TCP の SYN を送る。基地局が GTP-U に包んでゲートウェイへ運び、IPv6 は送信元 2001:db8:5:1::a のまま東京の IX へ。", path: ["phone", "gnb", "cgn", "core", "waf"], pk: [
      { seg: ["phone", "gnb"], "無線ベアラ": "DRB（暗号化）", sip: "2001:db8:5:1::a", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["gnb", "cgn"], "外側の送信元IP": "198.51.100.10", "外側の宛先IP": "198.51.100.20", "外側のポート": "UDP 2152 → 2152", TEID: "0x0000A001", sip: "2001:db8:5:1::a", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443", note: "中が IPv6 でも、携帯会社の網の中の外側のヘッダーは同じ。" },
      { seg: ["cgn", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:70", sip: "2001:db8:5:1::a", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "443", note: "IPv6 は CGN で書き換えない。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "waf"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: "2001:db8:5:1::a", dip: "2001:db8:80::80", ttl: "55", sport: "50000", dport: "443", note: "ホップリミットは途中のルーターの数だけ減っている。" },
    ], on: ["ph-tcp", "ph-3way", "ph-wellknown", "ph-tcphdr", "ph-encap", "ph-ip6hdr", "gnb-gtp", "gnb-teid", "cgn-upf", "core-bgp", "core-ix", "core-cable", "core-ttl"] },
    /* 6 */ { t: "TLS 1.3 で暗号化の約束をする。SNI で bank.example.jp を伝え、WAF が出した証明書をルート証明書までたどって確かめ、ECDH で使い捨ての鍵を決める。HSTS で以後は必ず HTTPS になる。", path: ["phone", "gnb", "cgn", "core", "waf", "core", "cgn", "gnb", "phone"], on: ["ph-https", "ph-tls", "ph-sni", "ph-certverify", "ph-rootcert", "ph-ecdh", "ph-pfs", "ph-aead", "ph-hsts", "ph-record", "waf-tlsterm", "waf-cert"] },
    /* 7 */ { t: "利用者は今までの方法（パスワードとワンタイムパスワード）でログイン済み。設定画面で「パスキーを作成」を押すと、登録のオプションを求める要求が WAF で検査され、内部の RP へ新しい接続で渡される。", path: ["phone", "gnb", "cgn", "core", "waf", "rp"], pk: [
      { seg: ["core", "waf"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:21", sip: ["203.0.113.7", "2001:db8:5:1::a"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "55", sport: ["40001", "50000"], dport: "443", "中身": "POST /webauthn/register/options（TLS で暗号化）" },
      { seg: ["waf", "rp"], dmac: "00:00:5E:00:53:82", smac: "00:00:5E:00:53:81", sip: "172.16.10.5", dip: "172.16.10.10", ttl: "64", sport: "51000", dport: "8443", "X-Forwarded-For": ["203.0.113.7", "2001:db8:5:1::a"], "中身": "POST /webauthn/register/options（内部用の TLS で暗号化し直す）", note: "WAF が TLS を終えて中身を検査し、自分のアドレスから RP へ新しい接続を作る。アドレス・ポート・TTL が全部変わり、元の送信元はヘッダーで伝える。" },
    ], on: ["rp-pw", "rp-otp", "rp-proof", "waf-waf", "waf-lb", "waf-xff", "waf-tlsterm"] },
    /* 8 */ { t: "RP が登録のオプションを作る。新しいチャレンジ・RP ID bank.example.jp・ユーザーハンドル・受け付ける方式（ES256 など）・既存のパスキーの一覧・ユーザー検証は必須、と入れて返す。チャレンジはセッションに覚えておく。", path: ["rp", "waf", "core", "cgn", "gnb", "phone"], on: ["rp-regopt", "rp-chal", "rp-rpid", "rp-alg", "rp-cose", "rp-exclude", "ph-userhandle", "ph-discover", "rp-fido", "rp-fido1"] },
    /* 9 */ { t: "ページの JavaScript が credentials.create() を呼ぶ。ブラウザは RP ID がページのオリジン https://bank.example.jp に合うかを確かめ、type・チャレンジ・オリジンを入れた clientDataJSON を作って認証器に渡す。", path: ["phone"], on: ["ph-browser", "ph-webauthn", "ph-create", "ph-origin", "ph-rpidcheck", "ph-clientdata", "ph-authr"] },
    /* 10 */ { t: "スマホが「bank.example.jp のパスキーを作成」と出し、利用者が指を当てる。指紋の照合はスマホの中だけで行い、銀行へは何も送らない。", path: ["phone"], on: ["ph-bio", "ph-uv", "ph-far", "ph-frr", "ph-liveness", "ph-pin"] },
    /* 11 */ { t: "認証器が bank.example.jp 専用の鍵ペア（ES256）とクレデンシャル ID を作る。秘密鍵はセキュアエレメントの中にしまい、ユーザーハンドルも一緒に覚える。", path: ["phone"], on: ["ph-passkey", "ph-pubkey", "ph-ecdsa", "ph-ecc", "ph-credid", "ph-se", "ph-tamper", "ph-discover"] },
    /* 12 */ { t: "公開鍵を入れた authenticatorData（AT・UV・BE・BS のフラグ、署名カウンター 0）を、アテステーション（fmt: none）と clientDataJSON に添えて銀行へ送る。", path: ["phone", "gnb", "cgn", "core", "waf", "rp"], on: ["ph-authdata", "ph-flags", "ph-signcount", "rp-attest", "rp-aaguid", "rp-mds"] },
    /* 13 */ { t: "RP が登録を確かめる。type が webauthn.create、チャレンジが覚えた値、オリジンが https://bank.example.jp、rpIdHash が自分の RP ID の SHA-256、UV が 1。通ればクレデンシャル ID と公開鍵をデータベースにしまう。", path: ["rp", "db", "rp"], pk: [
      { seg: ["rp", "db"], dmac: "00:00:5E:00:53:83", smac: "00:00:5E:00:53:82", sip: "172.16.10.10", dip: "172.16.10.20", ttl: "64", sport: "52000", dport: "5432", "中身": "INSERT クレデンシャル ID・公開鍵・ユーザーハンドル・署名カウンター（TLS で暗号化）", note: "同じ内部 LAN の中なのでルーターを通らず、MAC も TTL もそのまま届く。" },
    ], on: ["rp-regverify", "rp-sha", "rp-chal", "db-cred", "db-enc", "db-least", "ph-credid"] },
    /* 14 */ { t: "スマホのパスキー管理が、作ったパスキーを端末の中で暗号化し、大阪の同期サービスへ預ける。事業者には中身が読めない。", path: ["phone", "gnb", "cgn", "core", "sync"], pk: [
      { seg: ["cgn", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:70", sip: ["203.0.113.7", "2001:db8:5:1::a"], dip: ["198.51.100.30", "2001:db8:300::30"], ttl: "63", sport: ["40002", "50002"], dport: "443", "SNI": "sync.example.com", "中身": "暗号化したパスキー（TLS の中でさらにエンドツーエンド暗号化）", note: "銀行とは別の新しい接続。IPv4 では CGN が別のポートを割り当てる。" },
      { seg: ["core", "sync"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.7", "2001:db8:5:1::a"], dip: ["198.51.100.30", "2001:db8:300::30"], ttl: "56", sport: ["40002", "50002"], dport: "443", "SNI": "sync.example.com", "中身": "暗号化したパスキー（TLS の中でさらにエンドツーエンド暗号化）", note: "東京の IX から基幹回線で大阪へ。TTL は途中のルーターの数だけ減る。" },
    ], on: ["ph-sync", "ph-e2e", "sync", "sync-store", "sync-cloud", "sync-acct"] },
    /* 15 */ { t: "次の日、ログアウトした状態で銀行を開く。ページが認証のオプションを求めると、RP は新しいチャレンジ・RP ID・空の allowCredentials・ユーザー検証は必須・待ち時間を返す。", path: ["phone", "gnb", "cgn", "core", "waf", "rp", "waf", "core", "cgn", "gnb", "phone"], on: ["rp-authopt", "rp-chal", "rp-allow", "rp-timeout", "rp-rpid"] },
    /* 16 */ { t: "ページが credentials.get() を条件付き UI で呼ぶ。ログイン欄を押すと、ブラウザは今のオリジンに合う RP ID bank.example.jp のパスキーだけを一覧に出す。", path: ["phone"], on: ["ph-get", "ph-autofill", "ph-origin", "ph-rpidcheck", "ph-passkey"] },
    /* 17 */ { t: "パスキーを選んで指を当てる。認証器は本人を確かめ、authenticatorData と clientDataJSON のハッシュ値をつないだものに秘密鍵で署名する。", path: ["phone"], on: ["ph-bio", "ph-uv", "ph-sig", "ph-authdata", "ph-flags", "ph-signcount", "ph-clientdata", "ph-se"] },
    /* 18 */ { t: "アサーション（クレデンシャル ID・authenticatorData・clientDataJSON・署名・ユーザーハンドル）を銀行へ POST する。WAF はレート制限を確かめてから RP へ渡す。", path: ["phone", "gnb", "cgn", "core", "waf", "rp"], pk: [
      { seg: ["phone", "gnb"], "無線ベアラ": "DRB（暗号化）", sip: ["10.160.0.5", "2001:db8:5:1::a"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "64", sport: "50010", dport: "443", "中身": "POST /webauthn/login（アサーション、TLS で暗号化）" },
      { seg: ["cgn", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:70", sip: ["203.0.113.7", "2001:db8:5:1::a"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "63", sport: ["40010", "50010"], dport: "443", "中身": "POST /webauthn/login（アサーション、TLS で暗号化）", note: "前の日とは別の接続。IPv4 では CGN が新しいポートを割り当てる。" },
      { seg: ["waf", "rp"], dmac: "00:00:5E:00:53:82", smac: "00:00:5E:00:53:81", sip: "172.16.10.5", dip: "172.16.10.10", ttl: "64", sport: "51010", dport: "8443", "X-Forwarded-For": ["203.0.113.7", "2001:db8:5:1::a"], "中身": "POST /webauthn/login（アサーション）", note: "WAF が TLS を終えて検査し、新しい接続で RP へ。IPv6 で来ても内部は IPv4 になる。" },
    ], on: ["rp-assert", "waf-rate", "waf-waf", "waf-ddos", "waf-xff", "cgn-cgn"] },
    /* 19 */ { t: "RP がクレデンシャル ID で公開鍵を引き、署名を確かめる。チャレンジは覚えた値と同じで一度きり、オリジンと rpIdHash は銀行のもの、UV は 1。署名カウンターが 0 なので複製の照合は省く。", path: ["rp", "db", "rp"], on: ["rp-sigverify", "db-cred", "rp-replay", "rp-entity", "rp-sha", "rp-mfa", "ph-signcount"] },
    /* 20 */ { t: "署名が通ったので、RP がセッション ID を作り直して Cookie で返す。利用者はパスワードを一度も打たずに口座の画面を見る。", path: ["rp", "waf", "core", "cgn", "gnb", "phone"], pk: [
      { seg: ["rp", "waf"], dmac: "00:00:5E:00:53:81", smac: "00:00:5E:00:53:82", sip: "172.16.10.10", dip: "172.16.10.5", ttl: "64", sport: "8443", dport: "51010", "中身": "200 OK・Set-Cookie: sid=…" },
      { seg: ["waf", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:80", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.7", "2001:db8:5:1::a"], ttl: "64", sport: "443", dport: ["40010", "50010"], "中身": "200 OK・Set-Cookie: sid=…; Secure; HttpOnly（TLS で暗号化）", note: "WAF がスマホとの接続に載せ替えて返す。送信元は銀行の入口のアドレスに戻る。" },
      { seg: ["cgn", "gnb"], "外側の送信元IP": "198.51.100.20", "外側の宛先IP": "198.51.100.10", "外側のポート": "UDP 2152 → 2152", TEID: "0x0000B001", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["10.160.0.5", "2001:db8:5:1::a"], ttl: "56", sport: "443", dport: "50010", note: "IPv4 では CGN が変換表を見て宛先を 10.160.0.5:50010 に戻し、下りの TEID で包む。" },
      { seg: ["gnb", "phone"], "無線ベアラ": "DRB（暗号化）", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["10.160.0.5", "2001:db8:5:1::a"], ttl: "56", sport: "443", dport: "50010", note: "基地局が包みを外し、電波でスマホへ届ける。" },
    ], on: ["rp-session", "rp-regen", "rp-secure", "rp-httponly", "rp-samesite", "ph-cookie"] },
    /* 21 */ { t: "（もし偽サイトに誘われたら）bank-example.jp.attacker.example では、RP ID が合わないのでパスキーは一覧に出ない。偽サイトが本物のチャレンジを中継しても、clientDataJSON のオリジンが偽サイトになり、銀行は断る。", path: ["phone"], on: ["rp-phres", "rp-phish", "rp-aitm", "rp-mitm", "ph-origin", "ph-clientdata", "rp-list"] },
    /* 22 */ { t: "いつもと違う振込先へ大きな金額を送ろうとすると、RP がもう一度パスキーでの確認を求める。新しいチャレンジに指で署名して返す。", path: ["rp", "waf", "core", "cgn", "gnb", "phone", "gnb", "cgn", "core", "waf", "rp"], on: ["rp-risk", "rp-chal", "ph-uv", "ph-sig", "rp-sigverify"] },
    /* 23 */ { t: "家の PC のブラウザでログインするときは、画面の QR コードをスマホで読む。Bluetooth で近くにいることを確かめ、スマホのパスキーで署名する（CTAP のハイブリッド）。", path: ["phone"], on: ["rp-ctap", "rp-qr", "ph-authr"] },
    /* 24 */ { t: "機種変更すると、同期サービスから新しいスマホへ暗号化したパスキーが届く。銀行で作り直さずに使える。同期しないデバイス固定パスキーなら、予備の手段が要る。", path: ["sync", "core", "cgn", "gnb", "phone"], on: ["sync", "sync-store", "sync-hsm", "sync-acct", "ph-sync", "ph-devbound", "ph-recovery"] },
    /* 25 */ { t: "使い終わったらログアウトし、RP はセッションを消す。銀行のデータベースに残るのは公開鍵だけで、漏れてもログインには使えない。", path: ["phone", "gnb", "cgn", "core", "waf", "rp", "db"], on: ["rp-session", "db-cred", "ph-pubkey", "rp-list"] },
  ],

  /* 障害モード。after は steps の先頭から何個をそのまま使うか */
  faults: [
    {
      id: "cert-expired", l: "銀行のサーバー証明書の期限が切れている",
      after: 6,
      at: "waf",
      steps: [
        { t: "TLS 1.3 のハンドシェイクで、WAF が bank.example.jp の証明書を出す。更新を忘れ、有効期限は昨日で切れていた。", path: ["waf", "core", "cgn", "gnb", "phone"], on: ["waf-cert", "waf-tlsterm", "ph-tls"] },
        { t: "スマホのブラウザが証明書を確かめると、期限切れで検証に失敗する。TLS の接続はそこで止まり、HTTP の要求も WebAuthn も始まらない。", path: ["phone"], on: ["ph-certverify", "ph-rootcert"] },
        { t: "画面に「この接続ではプライバシーが保護されません」（NET::ERR_CERT_DATE_INVALID）と出る。HSTS が設定済みなので「詳細」から先へ進むこともできない。", path: ["phone"], on: ["ph-hsts", "ph-browser"] },
      ],
      check: "openssl s_client -connect bank.example.jp:443 -servername bank.example.jp で返る証明書を取り、openssl x509 -noout -dates で notAfter を見る。スマホの時計が大きくずれていないかも確かめる。",
    },
    {
      id: "rpid-mismatch", l: "ログインのページを別のドメインに移し、RP ID が合わない",
      after: 15,
      at: "rp",
      steps: [
        { t: "銀行がログインのページを https://login.example.com/ に移した。RP はそのまま RP ID bank.example.jp を入れた認証のオプションを返す。", path: ["rp", "waf", "core", "cgn", "gnb", "phone"], on: ["rp-authopt", "rp-rpid"] },
        { t: "ブラウザが確かめると、bank.example.jp は今のオリジン login.example.com のドメインでもその上位でもない。SecurityError で止め、認証器は呼ばない。", path: ["phone"], on: ["ph-get", "ph-rpidcheck", "ph-origin"] },
        { t: "RP ID を example.com に変えても、登録済みのパスキーは bank.example.jp に結び付いているので見つからない。画面には「パスキーでログインできませんでした」と出て、利用者は古いパスワードに戻される。", path: ["phone"], on: ["ph-passkey", "ph-autofill", "rp-pw"] },
      ],
      check: "スマホをつないだ PC のブラウザの開発者ツールで、コンソールの SecurityError と、オプションの rpId とページのオリジンを見比べる。ログインを元のドメインに戻すか、bank.example.jp の /.well-known/webauthn に関連オリジンとして login.example.com を載せる。",
    },
    {
      id: "bio-fail", l: "指紋が何度も通らず、操作を取り消す",
      after: 17,
      at: "phone",
      steps: [
        { t: "雨にぬれた指で触ったので、指紋の照合が続けて失敗する（本人拒否）。照合はスマホの中なので、銀行へは何も届かない。", path: ["phone"], on: ["ph-bio", "ph-frr", "ph-uv"] },
        { t: "何度か失敗すると、スマホは端末の PIN を求める。PIN も思い出せず取り消すと、ブラウザは NotAllowedError をページに返し、署名は作られない。", path: ["phone"], on: ["ph-pin", "ph-get", "ph-authr"] },
        { t: "画面に「認証がキャンセルされたか、タイムアウトしました」と出る。RP が出したチャレンジは使われないまま待ち時間を過ぎて捨てられ、もう一度やり直すと新しいチャレンジになる。", path: ["phone", "gnb", "cgn", "core", "waf", "rp"], on: ["rp-timeout", "rp-chal"] },
      ],
      check: "銀行のログに認証の要求が届いていなければ、問題はスマホの中。端末の設定で指紋を登録し直すか、PIN で解除できるかを確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    authdata: {
      title: "authenticatorData（認証器のデータ）", src: [WEBAUTHN],
      fields: [
        ["rpIdHash", 256, "RP ID（bank.example.jp）の SHA-256。銀行は自分の RP ID のハッシュ値と比べる。"],
        ["ED", 1, "ビット7。拡張のデータが後ろに付くとき 1。"],
        ["AT", 1, "ビット6。公開鍵などの attestedCredentialData が付くとき 1（登録のとき）。"],
        ["予約", 1, "ビット5。0。"],
        ["BS", 1, "ビット4。今バックアップ（同期）されているとき 1。"],
        ["BE", 1, "ビット3。同期できるパスキーなら 1。作った後は変わらない。"],
        ["UV", 1, "ビット2。生体認証や PIN で本人を確かめたとき 1。"],
        ["予約", 1, "ビット1。0。"],
        ["UP", 1, "ビット0。利用者がその場にいる（触れた）とき 1。"],
        ["signCount", 32, "署名カウンター。同期パスキーではふつう 0。"],
        ["AAGUID", 128, "登録のときだけ。認証器の機種を表す ID。"],
        ["credentialIdLength", 16, "登録のときだけ。クレデンシャル ID の長さ（バイト）。"],
        ["credentialId", 0, "登録のときだけ。パスキーを見分ける ID。"],
        ["credentialPublicKey", 0, "登録のときだけ。COSE 鍵の形の公開鍵（ES256 なら P-256 の x・y）。"],
        ["extensions", 0, "ED が 1 のときだけ。CBOR で書いた拡張。"],
      ],
    },
    gtpu: {
      title: "GTP-U ヘッダー", src: [TS29281, TS23501],
      fields: [
        ["バージョン", 3, "1（GTPv1）。"], ["PT", 1, "1 なら GTP（0 は課金用の GTP'）。"], ["予約", 1, "0。"],
        ["E", 1, "拡張ヘッダーがあれば 1。5G では QoS フローの番号を運ぶ拡張ヘッダーを付ける。"], ["S", 1, "シーケンス番号の欄を使うなら 1。"], ["PN", 1, "N-PDU 番号の欄を使うなら 1。"],
        ["メッセージタイプ", 8, "ユーザーのデータを運ぶ G-PDU は 255。"], ["長さ", 16, "最初の8バイトより後ろの長さ（バイト）。"],
        ["TEID", 32, "受け側のトンネルの番号。上りは 0x0000A001。"],
        ["シーケンス番号・N-PDU 番号・次の拡張ヘッダーの種類", 32, "E・S・PN のどれかが 1 のときだけ付く欄。"],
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
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "10.160.0.5（CGN のあとは 203.0.113.7）。"], ["宛先IPアドレス", 32, "銀行の入口 192.0.2.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:5:1::a。"], ["宛先IPアドレス", 128, "銀行の入口 2001:db8:80::80。"],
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
    tls: {
      title: "TLS レコード（TLS 1.3）", src: [RFC(8446, "TLS 1.3")],
      fields: [
        ["コンテンツタイプ", 8, "暗号化後は外側がいつも 23（application_data）。本当の種類は暗号化した中に隠れる。"],
        ["レガシー版", 16, "互換のため 0x0303（TLS 1.2 の値）を入れる。本当の版はハンドシェイクで決める。"],
        ["長さ", 16, "後ろに続く暗号化データの長さ（バイト）。最大 2^14＋256。"],
        ["暗号化したデータ", 0, "WebAuthn のオプションやアサーションの JSON を AEAD（例 AES-GCM）で暗号化したもの。改ざんを見つける認証タグを含む。"],
      ],
    },
  },
};
