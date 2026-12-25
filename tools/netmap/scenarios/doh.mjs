/*
  シナリオ34：DNS over HTTPS で名前を調べ、DNSSEC で答えが本物か確かめる

  書き方（build.mjs が common/netmap/doh.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp・example.com に準じた名前）を使う。
  ルートサーバーや .jp の DNS サーバーのアドレスも、本物ではなく文書用の範囲の仮の値にしてある。
  パブリック DNS の事業者・拠点の場所は仮の例（東京・大手町あたり）。
  DoH は RFC 8484、DoT は RFC 7858、DNSSEC は RFC 4033〜4035（と 6840）、EDNS(0) は RFC 6891、
  DO ビットは RFC 3225、送信元ポートのランダム化は RFC 5452 による。
  既存の web シナリオ（UDP 53 の名前解決）と重ならないよう、DoH の運び方と DNSSEC の検証を主役にする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const MOZ_DOH = { label: "Mozilla サポート「Firefox の DNS over HTTPS」（保護の段階とフォールバック）", href: "https://support.mozilla.org/ja/kb/firefox-dns-over-https" };
const MOZ_CANARY = { label: "Mozilla サポート「Canary domain - use-application-dns.net」", href: "https://support.mozilla.org/ja/kb/canary-domain-use-application-dnsnet" };
const CHROMIUM = { label: "Chromium「DNS over HTTPS (aka DoH)」（自動アップグレードと URI テンプレート）", href: "https://www.chromium.org/developers/dns-over-https/" };
const FLAGDAY = { label: "DNS Flag Day 2020（EDNS のバッファーの大きさは 1232 バイト）", href: "https://www.dnsflagday.net/2020/" };
const IANA_TA = { label: "IANA「DNSSEC Trust Anchors and Rollovers」（ルートの KSK）", href: "https://www.iana.org/dnssec/files" };
const MFEED = { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" };

export default {
  id: "doh",
  order: 34,
  title: "DNS over HTTPS で名前を調べ、DNSSEC で答えが本物か確かめる",
  lead: "那覇の家の PC のブラウザが、UDP 53 ではなく HTTPS（TCP 443）の中に DNS の問い合わせを入れて東京のパブリック DNS に送り、リゾルバーがルート → .jp → 権威 DNS をたどりながら署名の鎖を確かめ、AD ビット付きの答えを返すまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "pdns", label: "パブリック DNS の拠点", place: "tokyo", line: 0 },
    { id: "tree", label: "DNS の木（ルートと .jp）", place: "tokyo", line: 1 },
    { id: "site", label: "example.jp のサーバー", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、IX とパブリック DNS と各 DNS サーバーは東京・大手町あたり）。
     ルートサーバーは世界中にエニーキャストで置かれているので、東京の拠点に答えてもらう形にする */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・パブリック DNS・DNS の木", lon: 139.77, lat: 35.69, lab: "left" },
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
      MFEED,
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(8484, "DNS over HTTPS"), RFC(7858, "DNS over TLS"), RFC(4033, "DNSSEC の考え方"), RFC(4034, "DNSSEC のレコード"), RFC(4035, "DNSSEC のプロトコルの変更"),
    RFC(6840, "DNSSEC の補足と実装の注意"), RFC(6891, "EDNS(0)"), RFC(3225, "DO ビット"), RFC(5452, "偽の DNS 応答への耐性"), RFC(8914, "拡張 DNS エラー"),
    RFC(9156, "QNAME ミニマイゼーション"), RFC(7830, "EDNS(0) のパディング"), RFC(8467, "パディングの方針"), RFC(6781, "DNSSEC の運用"), RFC(5011, "トラストアンカーの自動更新"),
    RFC(5155, "NSEC3"), RFC(6605, "DNSSEC の ECDSA"), RFC(4509, "DS の SHA-256"), RFC(8198, "NSEC を使った積極的なキャッシュ"), RFC(7871, "EDNS Client Subnet"),
    RFC(1034, "DNS の考え方"), RFC(1035, "DNS の仕組み"), RFC(8446, "TLS 1.3"), RFC(7301, "ALPN"), RFC(6066, "TLS の拡張"), RFC(9849, "TLS Encrypted Client Hello"),
    RFC(9113, "HTTP/2"), RFC(9110, "HTTP の意味"), RFC(9111, "HTTP のキャッシュ"), RFC(4648, "Base64 と base64url"),
    RFC(2131, "DHCP"), RFC(8106, "RA の DNS オプション"), RFC(3022, "NAPT"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    MOZ_DOH, MOZ_CANARY, CHROMIUM, FLAGDAY, IANA_TA,
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（ブラウザ）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。Web ブラウザが HTTP のクライアントになり、OS がその下の TCP/IP の処理をする。",
      s: [RFC(9110, "HTTP の意味")],
      r: "このシナリオの出発点。ブラウザの「セキュア DNS」を有効にしてあり、名前の問い合わせを OS に任せず、自分で HTTPS に入れて送る。",
      c: [
        {
          id: "pc-osdns", l: "OSのDNS設定", full: "OS の DNS の設定", t: false, ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1::1",
          d: "OS が名前を問い合わせる先の DNS サーバー。ふつうは DHCP や RA で自動的にもらう。",
          s: [RFC(2131, "DHCP"), RFC(8106, "RA の DNS オプション")],
          r: "家のルーター（その先は ISP の DNS）。DoH を使わないアプリや、DoH が使えないときの逃げ道はこちらの UDP 53。",
          rel: ["rt-dnsfwd", "ispdns"],
          c: [
            { id: "pc-dhcp", l: "DHCP", ly: "L7", ip: 4, r: "つないだときに IP アドレス・ゲートウェイと一緒に、DNS サーバー 192.168.1.1 をもらう。" },
            { id: "pc-rdnss", l: "RDNSS", ly: "L3", ip: 6, v: "2001:db8:1::1", r: "IPv6 ではルーターの RA に入った RDNSS で DNS サーバーを知る。" },
          ],
        },
        {
          id: "pc-secdns", l: "セキュアDNS", full: "ブラウザのセキュア DNS の設定", t: false, ly: "L7",
          d: "ブラウザが OS の名前解決を使わず、自分で DoH のリゾルバーへ問い合わせる設定。Chrome では「セキュア DNS」、Firefox では「DNS over HTTPS」と呼ぶ。",
          s: [CHROMIUM, MOZ_DOH],
          r: "東京のパブリック DNS（dns.example.com）を DoH の問い合わせ先に選んである。",
          rel: ["pc-doh", "dohfe"],
          c: [
            {
              id: "pc-template", l: "URIテンプレート", full: "DoH の URI テンプレート", t: false, ly: "L7", v: "https://dns.example.com/dns-query{?dns}",
              d: "DoH のリゾルバーの場所を表す書式。{?dns} の部分に、問い合わせを base64url にした値が入る。",
              s: [RFC(8484, "DNS over HTTPS")],
              r: "{?dns} が付いているので、Chromium は GET で送る（付いていなければ POST）。",
            },
            {
              id: "pc-dohmode", l: "自動モードと厳格モード", t: false, ly: "L7",
              d: "DoH が使えないとき、ふつうの DNS へ戻る（フォールバックする）か、戻らずに失敗させるかの違い。Chrome の自動の設定は戻り、Firefox の「最大の保護」は戻る前に警告を出す。",
              s: [CHROMIUM, MOZ_DOH],
              r: "戻る設定は名前解決が止まりにくいが、戻ったときは平文の UDP 53 になり、守りが外れたことに利用者は気づきにくい。",
              rel: ["isp-udp53"],
            },
            {
              id: "pc-bootstrap", l: "ブートストラップ", full: "DoH サーバーの名前を引く（ブートストラップ）", t: false, ly: "L7", v: "dns.example.com → 192.0.2.53",
              d: "DoH のサーバー自身のアドレスを知るための最初の名前解決。DoH はまだ使えないので、OS の DNS で引くか、アドレスを直接書いておく。",
              s: [RFC(8484, "DNS over HTTPS")],
              r: "最初の1回だけは ISP の DNS に平文で dns.example.com を聞く。ここだけは ISP に見える。",
            },
            {
              id: "pc-canary", l: "カナリアドメイン", t: false, ly: "L7", v: "use-application-dns.net",
              d: "Firefox が、既定で入れた DoH を止めてほしいというネットワークの合図を確かめるための名前。OS の DNS で引いて答えがなければ、既定の DoH を使わない。利用者が自分で DoH を選んだときは見ない。",
              s: [MOZ_CANARY],
              r: "会社や家のフィルターがこの名前を「なし」にしていると、既定で入っていた DoH は止まる。",
            },
          ],
        },
        {
          id: "pc-stub", l: "スタブリゾルバー", ly: "L7",
          r: "ブラウザの中の名前解決の部品。答えは自分で探さず、DoH のリゾルバーに丸ごと頼む（再帰問い合わせ）。",
          rel: ["res-recursive"],
          c: [
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "www.example.jp.", r: "調べる名前。ブラウザに入れた https://www.example.jp/ のホストの部分。" },
            { id: "pc-arec", l: "Aレコード", t: "A レコード", ly: "L7", ip: 4, v: "www.example.jp → 192.0.2.80", r: "IPv4 アドレスを知りたいので A レコードを問い合わせる。", rel: ["auth-a"] },
            { id: "pc-aaaa", l: "AAAAレコード", t: "AAAA レコード", ly: "L7", ip: 6, v: "www.example.jp → 2001:db8:80::80", r: "IPv6 アドレスを知りたいので AAAA レコードを問い合わせる。", rel: ["auth-aaaa"] },
            {
              id: "pc-dnsmsg", l: "DNSメッセージ", full: "DNS メッセージ（ワイヤー形式）", t: false, ly: "L7",
              d: "DNS の問い合わせと答えの中身。ヘッダー・質問・答え・権威・追加の5つの部分でできたバイト列。UDP 53 でも DoH でも同じ形。",
              s: [RFC(1035, "DNS の仕組み")],
              r: "UDP 53 のときと同じバイト列を作り、それを HTTP のボディ（GET なら URL）に入れる。",
              c: [
                { id: "pc-dnshdr", l: "DNSヘッダー", t: "DNS ヘッダー", ly: "L7", r: "先頭12バイト。DoH では ID を 0 にし、RD と AD を立てる。", c: [{ id: "hdr-dns", hdr: "dns" }] },
                { id: "pc-rd", l: "RDビット", t: "RD ビット", ly: "L7", v: "1", r: "「最後まで調べて」と頼む印。リゾルバーが代わりにルートからたどる。" },
                {
                  id: "pc-adq", l: "ADビット（問い合わせ）", t: false, ly: "L7", v: "1",
                  d: "問い合わせのヘッダーで AD ビットを立てると、「検証済みかどうかを答えの AD ビットで教えて」という意味になる。",
                  s: [RFC(6840, "DNSSEC の補足と実装の注意")],
                  r: "リゾルバーが DNSSEC で確かめられたときだけ、答えに AD を立てて返してもらう。",
                  rel: ["res-ad"],
                },
                {
                  id: "pc-padding", l: "パディング", full: "EDNS(0) のパディング", t: false, ly: "L7", v: "128バイトの倍数",
                  d: "暗号化した DNS メッセージの長さから中身の名前を推測されないよう、EDNS(0) の Padding オプションで長さをそろえる仕組み。問い合わせは 128 バイト、答えは 468 バイトの倍数にするのが勧め。",
                  s: [RFC(7830, "EDNS(0) のパディング"), RFC(8467, "パディングの方針")],
                  r: "TLS で中身を隠しても長さは見える。長さをそろえて、どの名前を引いたかを当てにくくする。",
                },
              ],
            },
            {
              id: "pc-dnscache", l: "DNS キャッシュ", ly: "L7",
              r: "ブラウザは答えを TTL の間覚え、同じ名前なら DoH の問い合わせ自体を省く。",
              c: [{ id: "pc-ttl", l: "TTL（DNS）", ly: "L7", v: "300秒", r: "権威 DNS サーバーが決めた秒数。リゾルバーは残りの秒数に減らして返す。" }],
            },
            { id: "pc-udphdr", l: "UDPヘッダー", t: "UDP ヘッダー", ly: "L4", r: "DoH サーバーの名前を引く最初の1回だけは、OS が UDP 53 で送る。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            { id: "pc-dig", l: "dig", ly: "L7", v: "dig www.example.jp +dnssec", r: "答えの flags に ad が付くか、RRSIG が返るかを確かめるのに使う。+cd で検証を外して比べられる。", rel: ["res-ad", "res-cd"] },
          ],
        },
        {
          id: "pc-doh", l: "DoH", full: "DoH（DNS over HTTPS）", ly: "L7",
          r: "DNS メッセージを HTTPS のリクエストとして送る。外から見るとふつうの Web の通信（TCP 443）と区別できない。",
          rel: ["fe-endpoint", "pc-tls"],
          c: [
            {
              id: "pc-get", l: "GET", ly: "L7", v: "GET /dns-query?dns=AAABAAAB…",
              r: "問い合わせを URL の dns= に入れて送る。同じ問い合わせなら同じ URL になり、HTTP のキャッシュが効く。",
              c: [{ id: "pc-b64", l: "base64url", t: false, ly: "L7", d: "バイト列を、URL に入れても困らない文字（英数字と - と _）に変える符号化。DoH ではパディングの = を付けない。", s: [RFC(4648, "Base64 と base64url"), RFC(8484, "DNS over HTTPS")], r: "DNS メッセージのバイト列を、URL の dns= の値に変える。" }],
            },
            { id: "pc-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "DoH はふつうの HTTPS そのもの。サーバー証明書で相手を確かめ、中身を暗号化する。" },
            { id: "pc-post", l: "POST", ly: "L7", v: "POST /dns-query", r: "テンプレートに {?dns} がないときは、DNS メッセージをそのままボディに入れて POST で送る。" },
            { id: "pc-ctype", l: "Content-Type と Accept", ly: "L7", v: "Accept: application/dns-message", r: "DoH のメディアタイプは application/dns-message。中身が DNS のワイヤー形式のバイト列だと示す。" },
            { id: "pc-id0", l: "IDを0にする", full: "DNS の ID を 0 にする", t: false, ly: "L7", v: "ID 0", d: "DoH では DNS ヘッダーの ID を毎回 0 にするよう勧められている。ID が違うと同じ問い合わせでも URL が変わり、HTTP のキャッシュが効かないため。", s: [RFC(8484, "DNS over HTTPS")], r: "UDP 53 と違い、答えの取り違えは TCP と TLS が防ぐので、ID で見分ける必要がない。" },
            { id: "pc-h2", l: "HTTP/2", ly: "L7", r: "DoH が勧める最低の版。1本の接続で、いくつもの問い合わせを同時に送れる。", c: [{ id: "pc-stream", l: "ストリーム", t: false, ly: "L7", d: "HTTP/2 の1本の接続の中で、要求と応答の1組を運ぶ論理的な通り道。番号で見分け、いくつも並べて流せる。", s: [RFC(9113, "HTTP/2")], r: "ページの画像や広告の名前もまとめて引くとき、答えを待たずに次の問い合わせを流せる。" }] },
            { id: "pc-dot", l: "DoT", full: "DoT（DNS over TLS）", ly: "L4", v: "TCP 853", r: "同じく暗号化するが、専用の 853 番を使う。ポートで見分けて止めやすいのが DoH との違い。", rel: ["isp-dotdoh"] },
          ],
        },
        {
          id: "pc-tls", l: "TLS 1.3", ly: "TLS",
          r: "DoH サーバーとの間を暗号化する。中の名前は ISP や途中の機器から見えず、書き換えもできない。",
          rel: ["fe-tls"],
          c: [
            {
              id: "pc-hello", l: "ClientHello", t: false, ly: "TLS",
              d: "TLS の最初のメッセージ。使える暗号の組み合わせ、鍵を作るための値（key_share）、接続したいサーバー名（SNI）、使いたいプロトコル（ALPN）などを送る。",
              s: [RFC(8446, "TLS 1.3")],
              r: "DoH サーバーに「h2 で、dns.example.com と話したい」と送る。",
              c: [
                { id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "dns.example.com", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる拡張。暗号化の前なので平文で流れる。", s: [RFC(6066, "TLS の拡張")], r: "DoH の中身は隠れても、SNI からは「パブリック DNS につないだ」ことまでは分かる。", rel: ["isp-ech"] },
                { id: "pc-alpn", l: "ALPN", t: false, ly: "TLS", v: "h2", d: "Application-Layer Protocol Negotiation。TLS のハンドシェイクの中で、その上で使うプロトコル（h2 など）を決める拡張。", s: [RFC(7301, "ALPN")], r: "TLS の上で HTTP/2 を使うことを、ハンドシェイクの中で決める。" },
                { id: "pc-ecdh", l: "ECDH", ly: "TLS", r: "PC とサーバーが公開値を交換し、それぞれが同じ鍵を計算する。", c: [{ id: "pc-pfs", l: "前方秘匿性", ly: "TLS", r: "接続ごとに使い捨ての鍵なので、あとでサーバーの秘密鍵が漏れても、録られた過去の問い合わせは読めない。" }] },
              ],
            },
            {
              id: "pc-certverify", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS",
              r: "届いた証明書が dns.example.com のもので、信頼できる認証局が署名しているかを確かめる。偽の DoH サーバーに問い合わせを渡さないため。",
              c: [{ id: "pc-rootcert", l: "ルート証明書", ly: "TLS", r: "OS やブラウザに入っている信頼の出発点。DNSSEC のトラストアンカーとは別の、Web の PKI の出発点。", rel: ["res-ta"] }],
            },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "DoH は TCP の上の TLS の上で動く。1本の接続を使い回し、毎回つなぎ直さない。",
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で DoH サーバーとの接続を作る。UDP 53 の1往復より手間がかかる。" },
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "宛先は HTTPS の 443 番。DNS 専用の 53 番や 853 番ではない。", c: [{ id: "pc-wellknown", l: "ウェルノウンポート", ly: "L4", v: "443（HTTPS）", r: "Web と同じ番号なので、ポートだけでは DoH を見分けられない。" }] },
            { id: "pc-tcphdr", l: "TCPヘッダー", t: "TCP ヘッダー", ly: "L4", r: "下の図で、どこにどの値が入るかを確かめる。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
          ],
        },
        {
          id: "pc-ippkt", l: "IPパケット", t: false, ly: "L3",
          d: "IP ヘッダーの後ろに TCP や UDP のデータが続く、ネットワーク層で送る単位。",
          s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
          r: "宛先は DoH サーバーの 192.0.2.53（IPv6 は 2001:db8:2::53）。外のネットワークなので、まずデフォルトゲートウェイへ渡す。",
          c: [
            { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.1.1 → 00:00:5E:00:53:01", r: "ゲートウェイ 192.168.1.1 の MAC アドレスを調べる。" },
            { id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では近隣要請と近隣広告でゲートウェイの MAC アドレスを調べる。" },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く20バイト以上の欄。送信元・宛先の IP アドレスや TTL が入る。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.10、宛先 192.0.2.53。家のルーターで送信元が書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IPv6 アドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::10、宛先 2001:db8:2::53 が端から端まで変わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。DoH の通信は中身が見えないので、ほかの HTTPS と同じようにそのまま通す。",
      c: [
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 ⇔ 203.0.113.5:61001", r: "外へ出るとき送信元を 203.0.113.5:61001 に書き換え、返事が来たら元に戻す。", c: [{ id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "家の全部の端末が共有する、インターネットで通じるアドレス。" }] },
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "PC から見た外への出口。DoH の HTTPS も、ほかの通信と同じくここを通って出る。" },
        { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを1台通るごとに1減る（IPv6 ではホップリミット）。DNS の TTL とは別のもの。" },
        { id: "rt-dnsfwd", l: "フォワーダー", full: "フォワーダー（DNS の中継）", ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1::1", r: "OS の UDP 53 の問い合わせを受けて ISP の DNS に回す。DoH はここを通らない（ただの HTTPS として素通りする）。", rel: ["ispdns"] },
        {
          id: "rt-filter", l: "DNSフィルター", full: "ルーターのフィルター（ペアレンタルコントロール）", t: false, ly: "L7",
          d: "家庭用ルーターなどが、危ないサイトや子どもに見せたくないサイトの名前を DNS の段階で引けなくしたり、決まった宛先への通信を止めたりする機能。",
          s: [MOZ_CANARY],
          r: "UDP 53 の問い合わせなら名前で止められるが、DoH は中身が見えないので名前では止められない。止めるなら DoH サーバーの宛先ごと止めるしかない。",
        },
      ],
    },

    /* ---------------- ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家のルーターから届いたパケットを東京の IX へ送る。DoH の通信は、宛先 192.0.2.53 の TCP 443 としか見えない。",
      c: [
        {
          id: "isp-see", l: "ISPから見えるもの", full: "ISP から見えるもの", t: false, ly: "L3",
          d: "通信を運ぶ途中の事業者が、暗号化されていても読めるもの。IP アドレス・ポート番号・パケットの長さと時刻、TLS の SNI など。",
          s: [RFC(8484, "DNS over HTTPS"), RFC(8446, "TLS 1.3")],
          r: "UDP 53 なら www.example.jp という名前まで丸見えだが、DoH では「パブリック DNS と HTTPS で話している」ことしか分からない。",
          rel: ["pc-sni", "isp-udp53"],
          c: [
            { id: "isp-dotdoh", l: "DoT と DoH", ly: "L4", v: "TCP 853 と TCP 443", r: "DoT は 853 番なのでネットワークの管理者が見分けて止めやすい。DoH は 443 番で Web にまぎれる。", rel: ["pc-dot", "pc-doh"] },
            {
              id: "isp-ech", l: "ECH", full: "ECH（Encrypted Client Hello）", t: false, ly: "TLS",
              d: "ClientHello のうち SNI などの中身を、サーバーが公開した鍵で暗号化して隠す TLS の拡張。2026年3月に RFC 9849 になった。",
              s: [RFC(9849, "TLS Encrypted Client Hello")],
              r: "これを使えば、最後に残った SNI（dns.example.com）も途中から読めなくなる。",
            },
          ],
        },
      ],
    },
    {
      id: "ispdns", l: "ISPのDNS", full: "プロバイダの DNS サーバー（キャッシュ DNS サーバー）", zone: "isp", col: 0, row: 0, icon: "address-book", t: "キャッシュDNSサーバ",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "ふだん OS が使うプロバイダの DNS。このシナリオでは DoH サーバーの名前を引く最初の1回と、DoH が使えないときの逃げ道にだけ使う。",
      c: [
        {
          id: "isp-udp53", l: "DNS のポート", full: "DNS のポート（平文の UDP 53）", ly: "L4", v: "UDP 53",
          r: "従来の問い合わせは暗号化されない UDP 53。通り道のだれでも名前を読め、偽の答えを差し込む余地もある。",
          c: [
            { id: "isp-sniff", l: "盗聴", ly: "L4", r: "平文の UDP 53 なら、途中の Wi-Fi や回線で、どのサイトを見ようとしているかが分かる。DoH はこれを防ぐ。" },
            { id: "isp-mitm", l: "中間者攻撃", ly: "L4", r: "通り道にいる者が、平文の答えを偽のアドレスに書き換えられる。DoH は PC とリゾルバーの間だけ、DNSSEC は答えそのものを守る。", rel: ["res-dnssec"] },
          ],
        },
        { id: "isp-nx", l: "NXDOMAIN", ly: "L7", r: "「その名前はない」の答え。ISP の DNS によっては、これを広告のページのアドレスに差し替えて返すことがあった。検証するリゾルバーと DoH を使えば、こうした書き換えを受けない。" },
      ],
    },

    /* ---------------- インターネット（IX） ---------------- */
    {
      id: "core", l: "IXのルーター", full: "インターネットのルーター（東京の IX）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターが集まって相互につなぐ場所（IX）の近くで、AS どうしの間の経路を受け持つルーター。",
      s: [MFEED],
      r: "那覇のプロバイダからのパケットを、パブリック DNS や DNS の木のサーバーへ送り分ける。",
      c: [
        { id: "core-bgp", l: "BGP", ly: "L3", r: "パブリック DNS の事業者も1つの AS。BGP で経路を交換し、東京の拠点へ届ける。" },
        { id: "core-anycast", l: "エニーキャスト", ly: "L3", v: "192.0.2.53（全国の拠点で同じ）", r: "パブリック DNS やルートサーバーは、同じアドレスを各地の拠点から BGP で広告する。那覇から引けば、経路の上で近い東京の拠点が答える。", rel: ["dohfe", "root"] },
      ],
    },
    {
      id: "atk", l: "攻撃者", full: "攻撃者（偽の答えを送る者）", zone: "net", col: 1, row: 1, icon: "skull", t: false,
      d: "ふだんは動かない、障害の手順のための登場人物。リゾルバーに偽の DNS の答えを覚えさせようとする者。",
      s: [RFC(5452, "偽の DNS 応答への耐性")],
      r: "リゾルバーが権威 DNS へ問い合わせている間に、権威 DNS のふりをした偽の答えを先に届けようとする。",
      c: [
        { id: "atk-poison", l: "DNSキャッシュポイズニング", ly: "L7", r: "リゾルバーに偽のアドレスを覚えさせれば、そのリゾルバーを使う全員を偽のサイトへ連れて行ける。", rel: ["res-cache"] },
        {
          id: "atk-kaminsky", l: "カミンスキー攻撃", ly: "L7",
          r: "a1.example.jp、a2.example.jp…とない名前を次々に問い合わせさせ、毎回偽の答えを送る。失敗しても次の名前ですぐ試し直せる。",
          c: [
            { id: "atk-spoof", l: "IPスプーフィング", ly: "L3", v: "送信元を 192.0.2.35 に偽る", r: "偽の答えの送信元を、本物の権威 DNS のアドレスに偽る。UDP なので応答を待たずに送れる。" },
            { id: "atk-ns", l: "偽のNSレコード", full: "偽の NS レコード（委任の乗っ取り）", t: false, ly: "L7", v: "example.jp. NS ns.attacker.example", d: "偽の答えの権威の部分に、本物と違うネームサーバーを書いて、そのゾーンの問い合わせ先ごと乗っ取ろうとするもの。", s: [RFC(5452, "偽の DNS 応答への耐性")], r: "当たれば example.jp のどの名前も攻撃者のサーバーへ聞きに行くようになる。" },
          ],
        },
      ],
    },

    /* ---------------- パブリック DNS ---------------- */
    {
      id: "dohfe", l: "DoHサーバー", full: "DoH サーバー（dns.example.com）", zone: "pdns", col: 0, row: 1, icon: "shield-lock", t: false,
      v4: "192.0.2.53", v6: "2001:db8:2::53",
      d: "DoH の問い合わせを HTTPS で受ける Web サーバー。TLS と HTTP を外して中の DNS メッセージを取り出し、リゾルバーに渡す。",
      s: [RFC(8484, "DNS over HTTPS")],
      r: "パブリック DNS の入口。PC との TLS をここで終わらせ、後ろのリゾルバーとは拠点の中の網で話す。",
      c: [
        { id: "fe-tls", l: "TLS 1.3", full: "TLS の終端", ly: "TLS", r: "PC との TLS を終わらせて復号する。証明書は dns.example.com のもの。", c: [{ id: "fe-cert", l: "サーバ証明書", ly: "TLS", v: "CN・SAN：dns.example.com", r: "PC はこれで本物の DoH サーバーかを確かめる。" }] },
        { id: "fe-endpoint", l: "/dns-query", full: "DoH のエンドポイント", t: false, ly: "L7", v: "https://dns.example.com/dns-query", d: "DoH の問い合わせを受ける URL のパス。RFC 8484 の例は /dns-query だが、パスは事業者が決めてよい。", s: [RFC(8484, "DNS over HTTPS")], r: "GET の dns= か、POST のボディから DNS メッセージを取り出す。" },
        {
          id: "fe-status", l: "ステータスコード", ly: "L7", v: "200（中の RCODE は別）",
          r: "DNS として答えが返せれば、SERVFAIL や NXDOMAIN でも HTTP は 2xx で返す。DNS の成否は中の RCODE で見る。",
          rel: ["res-rcode"],
        },
        {
          id: "fe-httpcache", l: "HTTPのキャッシュ", full: "HTTP のキャッシュ（Cache-Control）", t: false, ly: "L7", v: "Cache-Control: max-age=300",
          d: "HTTP の応答を途中や手元で覚えて使い回す仕組み。DoH では、覚えてよい時間を答えの中のいちばん短い TTL 以下にしなければならない。",
          s: [RFC(9111, "HTTP のキャッシュ"), RFC(8484, "DNS over HTTPS")],
          r: "答えの TTL 300 秒に合わせて max-age を付ける。DNS の TTL より長く覚えられないようにする。",
        },
        { id: "fe-h2", l: "HTTP/2", ly: "L7", r: "ALPN で h2 に決まった接続で、いくつもの DoH の問い合わせを並べて受ける。" },
        { id: "fe-keepalive", l: "接続の使い回し", t: false, ly: "L4", d: "一度作った TCP と TLS の接続を閉じずに残し、次の要求にも使うこと。HTTP/2 では1本の接続を長く使い続ける。", s: [RFC(9113, "HTTP/2")], r: "名前を引くたびに TCP と TLS のハンドシェイクをすると遅いので、接続を開けたままにする。" },
      ],
    },
    {
      id: "resolver", l: "検証リゾルバー", full: "フルサービスリゾルバー（DNSSEC を検証する）", zone: "pdns", col: 1, row: 1, icon: "shield-check", t: "フルサービスリゾルバー",
      v4: "192.0.2.54（外へ問い合わせるアドレス）", v6: "2001:db8:2::54",
      r: "頼まれた名前の答えを、ルートから順にたどって探してくる。そのたびに署名を確かめ、偽の答えを捨てる。",
      c: [
        { id: "res-recursive", l: "再帰問い合わせ", ly: "L7", r: "DoH サーバー経由で、PC から「www.example.jp の答えをください」と丸ごと頼まれる。", rel: ["pc-stub"] },
        {
          id: "res-iterative", l: "反復問い合わせ", ly: "L7",
          r: "ルート → .jp → example.jp と、教えられた次のサーバーへ自分で聞きに行く。この区間は今も UDP 53 の平文で、DoH では守られない。",
          rel: ["root", "tld", "auth"],
          c: [
            { id: "res-referral", l: "紹介", ly: "L7", r: "ルートや .jp は答えを知らないので、「次はこのサーバー」と NS を返す。DNSSEC では一緒に DS も返す。" },
            { id: "res-qmin", l: "QNAMEミニマイゼーション", full: "QNAME ミニマイゼーション", t: false, ly: "L7", v: "ルートには jp. だけ聞く", d: "リゾルバーが上のサーバーに問い合わせるとき、名前を全部見せず、そのサーバーが答えるのに要る部分だけを聞くこと。", s: [RFC(9156, "QNAME ミニマイゼーション")], r: "ルートに www.example.jp を丸ごと見せず、jp. の委任だけを聞く。" },
            { id: "res-dnstcp", l: "DNS のポート", full: "DNS のポート（UDP と TCP の 53）", ly: "L4", v: "UDP 53（大きい答えは TCP 53）", r: "答えが EDNS で伝えた大きさに入らなければ、TC ビットを見て TCP 53 で聞き直す。", rel: ["res-tc"] },
          ],
        },
        {
          id: "res-cache", l: "DNS キャッシュ", ly: "L7",
          r: "検証できた答えだけを TTL の間覚える。偽物と分かった答え（bogus）は覚えず、使い回さない。",
          c: [
            { id: "res-ttl", l: "TTL（DNS）", ly: "L7", v: "300 → 残りの秒数", r: "覚えた答えは TTL を減らしながら返す。RRSIG の元の TTL より長くは覚えない。" },
            { id: "res-negcache", l: "ネガティブキャッシュ", ly: "L7", r: "「ない」という答え（NXDOMAIN）も SOA で決まる時間だけ覚え、同じ名前で上へ聞き直さない。", rel: ["auth-soa"] },
            { id: "res-aggr", l: "積極的なキャッシュ", full: "NSEC を使った積極的なキャッシュ", t: false, ly: "L7", d: "署名付きの NSEC・NSEC3 が示す「この範囲に名前はない」を覚えておき、範囲内の別の名前の問い合わせにも上へ聞かずに「ない」と答えること。", s: [RFC(8198, "NSEC を使った積極的なキャッシュ")], r: "ない名前を次々に聞くカミンスキー攻撃のような問い合わせを、上へ流さずに打ち切れる。", rel: ["tld-nsec"] },
          ],
        },
        {
          id: "res-portrand", l: "送信元ポートのランダム化", ly: "L4", v: "40123・52817・23456…",
          r: "上へ問い合わせるたびに送信元ポートを変える。偽の答えは ID とポートの両方を当てないと受け取ってもらえない。",
          c: [{ id: "res-id", l: "DNSのID", full: "DNS ヘッダーの ID（16ビット）", t: false, ly: "L7", v: "毎回ランダム", d: "問い合わせと答えを結びつける16ビットの番号。リゾルバーは答えの ID・ポート・質問が問い合わせと合うときだけ受け取る。", s: [RFC(1035, "DNS の仕組み"), RFC(5452, "偽の DNS 応答への耐性")], r: "上への問い合わせではランダムにする（PC からの DoH の ID 0 とは別）。ポートと合わせて約40億通り。" }],
        },
        {
          id: "res-edns", l: "EDNS(0)", ly: "L7",
          r: "署名の付いた答えは 512 バイトを超えやすいので、OPT レコードで「1232 バイトまで UDP で受けられる」「DNSSEC のレコードもください」と伝える。",
          c: [
            { id: "res-do", l: "DOビット", full: "DO ビット（DNSSEC OK）", t: false, ly: "L7", v: "1", d: "EDNS(0) の OPT レコードにある1ビット。立てると「DNSSEC のレコード（RRSIG など）も答えに入れて」という意味になる。", s: [RFC(3225, "DO ビット"), RFC(4035, "DNSSEC のプロトコルの変更")], r: "上への問い合わせで必ず立てる。立てないと権威側は RRSIG を返さない。", c: [{ id: "hdr-opt", hdr: "opt" }] },
            { id: "res-bufsize", l: "UDPの大きさ", full: "受けられる UDP の大きさ", t: false, ly: "L4", v: "1232バイト", d: "EDNS(0) で伝える、UDP で受け取れる DNS メッセージの最大の長さ。2020 年の DNS Flag Day で、フラグメントを避けるため 1232 バイトが勧められた。", s: [RFC(6891, "EDNS(0)"), FLAGDAY], r: "IPv6 の最小 MTU 1280 から IPv6 と UDP のヘッダー 48 バイトを引いた値。途中で分割されない大きさに抑える。", c: [{ id: "res-frag", l: "フラグメント", ly: "L3", r: "大きな UDP の答えが分割されると、途中で落ちたり、偽の断片を混ぜられたりしやすい。" }] },
            { id: "res-tc", l: "TCビット", t: "TC ビット", ly: "L7", r: "答えが 1232 バイトに入らないと、権威側は TC を立てて切った答えを返す。リゾルバーは TCP 53 で聞き直す。" },
          ],
        },
        {
          id: "res-dnssec", l: "DNSSEC", full: "DNSSEC の検証", ly: "L7",
          r: "受け取った答えの RRSIG を DNSKEY で確かめ、その DNSKEY を親の DS で、と上へたどってトラストアンカーまでつなぐ。",
          c: [
            { id: "res-ta", l: "トラストアンカー", full: "トラストアンカー（ルートの KSK）", t: false, ly: "L7", v: "ルートの KSK（IANA が公開）", d: "DNSSEC の検証で、無条件に信じる出発点の鍵。ふつうはルートゾーンの KSK を、リゾルバーにあらかじめ入れておく。", s: [RFC(4033, "DNSSEC の考え方"), IANA_TA], r: "ここから下へ鎖をつなげられた答えだけが「本物」になる。Web の PKI のルート証明書にあたる役。", rel: ["root-ksk"] },
            { id: "res-chain", l: "信頼の連鎖", t: false, ly: "L7", v: "ルート → jp → example.jp → www", d: "親ゾーンが子ゾーンの鍵の要約（DS）に署名し、子がその鍵でレコードに署名する、というつながり。トラストアンカーから順にたどって答えの正しさを確かめる。", s: [RFC(4033, "DNSSEC の考え方"), RFC(4035, "DNSSEC のプロトコルの変更")], r: "どこか1か所でも署名や DS が合わなければ、答え全体が信用できないものになる。", rel: ["root-ds", "tld-ds", "auth-rrsig"] },
            { id: "res-secure", l: "検証の結果", full: "検証の結果（secure・insecure・bogus）", t: false, ly: "L7", d: "DNSSEC の検証の結果の4つの状態。鎖がつながった secure、途中から署名がない insecure、署名が合わない bogus、決められない indeterminate。", s: [RFC(4033, "DNSSEC の考え方"), RFC(4035, "DNSSEC のプロトコルの変更")], r: "secure なら AD を立てて返す。bogus なら答えを捨てて SERVFAIL にする。" },
            { id: "res-ad", l: "ADビット", full: "AD ビット（Authentic Data）", t: false, ly: "L7", v: "1", d: "答えのヘッダーにある1ビット。リゾルバーが答えのすべてのレコードを DNSSEC で確かめられたときに立てる。", s: [RFC(4035, "DNSSEC のプロトコルの変更"), RFC(6840, "DNSSEC の補足と実装の注意")], r: "PC はこれを見て検証済みと分かる。ただし信じてよいのは、リゾルバーまでの道が DoH で守られているから。", rel: ["pc-adq"] },
            { id: "res-cd", l: "CDビット", full: "CD ビット（Checking Disabled）", t: false, ly: "L7", d: "問い合わせのヘッダーにある1ビット。立てると「検証しないで答えをそのまま返して」という意味になる。", s: [RFC(4035, "DNSSEC のプロトコルの変更")], r: "障害の切り分けで使う。CD を立てると答えが返り、立てないと SERVFAIL なら、DNSSEC の検証で落ちている。" },
            { id: "res-time", l: "リゾルバーの時計", t: false, ly: "L7", d: "RRSIG には署名の有効期間（開始と終わりの日時）が入っているので、検証する側の時計が狂うと、正しい署名でも期限外と判断してしまう。", s: [RFC(4035, "DNSSEC のプロトコルの変更")], r: "検証リゾルバーは NTP で時刻を合わせておく。" },
          ],
        },
        {
          id: "res-rcode", l: "RCODE", ly: "L7", v: "0 NOERROR",
          r: "答えの結果。検証に失敗したときは 2（SERVFAIL）を返す。",
          c: [
            { id: "res-servfail", l: "SERVFAIL", t: false, ly: "L7", v: "RCODE 2", d: "「サーバー側の問題で答えられなかった」という DNS の返事。DNSSEC の検証に失敗したときも、検証するリゾルバーはこれを返す。", s: [RFC(1035, "DNS の仕組み"), RFC(4035, "DNSSEC のプロトコルの変更")], r: "偽物かもしれない答えを渡すより、答えないほうを選ぶ。" },
            { id: "res-ede", l: "拡張DNSエラー", full: "拡張 DNS エラー（EDE）", t: false, ly: "L7", v: "7 Signature Expired", d: "SERVFAIL などの理由を細かく伝える EDNS(0) のオプション。6 DNSSEC Bogus、7 Signature Expired、9 DNSKEY Missing など。", s: [RFC(8914, "拡張 DNS エラー")], r: "なぜ答えられなかったかを、dig などで見えるように添えて返す。" },
          ],
        },
        { id: "res-open", l: "オープンリゾルバー", ly: "L7", r: "パブリック DNS はだれの問い合わせにも答える。踏み台にされないよう、送信元ごとに数を制限して守る。", c: [{ id: "res-amp", l: "DNS 増幅攻撃", ly: "L7", r: "送信元を偽れる UDP 53 が狙われる。DoH は TCP の上なので、送信元を偽った反射には使えない。" }] },
        { id: "res-ecs", l: "EDNS Client Subnet", t: false, ly: "L7", v: "203.0.113.0/24", d: "リゾルバーが権威 DNS へ問い合わせるとき、利用者のアドレスの上の部分を添えて、利用者に近いサーバーのアドレスを返してもらうための EDNS(0) のオプション。", s: [RFC(7871, "EDNS Client Subnet")], r: "那覇の利用者に近い CDN を選べるが、利用者の場所の手がかりを権威側に渡すので、付けないパブリック DNS もある。" },
      ],
    },

    /* ---------------- DNS の木 ---------------- */
    {
      id: "root", l: "ルートDNS", full: "ルートサーバー", zone: "tree", col: 0, row: 0, icon: "binary-tree-2", t: "ルートサーバー",
      v4: "192.0.2.10（仮）", v6: "2001:db8:a::1（仮）",
      r: "「.jp は .jp の DNS サーバーに聞いて」と紹介し、.jp の DS とそれへの署名を一緒に返す。",
      c: [
        { id: "root-zone", l: "ゾーン", full: "ルートゾーン", ly: "L7", r: "DNS の木のいちばん上のゾーン。TLD の NS と DS が並び、全体がルートの鍵で署名されている。" },
        { id: "root-ns", l: "NS レコード", full: "NS レコード（jp の委任）", ly: "L7", v: "jp. NS a.dns.jp. ほか", r: ".jp を受け持つサーバーの名前を返す。この NS 自体には署名がない（子の側のデータなので）。" },
        { id: "root-ds", l: "DSレコード", full: "DS レコード（jp の鍵の要約）", t: false, ly: "L7", v: "jp. DS 鍵タグ 8 2 ハッシュ値", d: "子ゾーンの DNSKEY（KSK）のハッシュ値を、親ゾーンに置くレコード。親がこれに署名するので、子の鍵を親が保証する形になる。", s: [RFC(4034, "DNSSEC のレコード"), RFC(4509, "DS の SHA-256")], r: "リゾルバーは、.jp から届く DNSKEY のハッシュがこれと合うかを確かめる。", c: [{ id: "hdr-ds", hdr: "ds" }] },
        {
          id: "root-dnskey", l: "DNSKEY", full: "DNSKEY（ルートの鍵）", t: false, ly: "L7", v: "アルゴリズム 8（RSA/SHA-256）",
          d: "ゾーンが署名に使う鍵の公開鍵を載せるレコード。検証する側はこれで RRSIG を確かめる。",
          s: [RFC(4034, "DNSSEC のレコード")],
          r: "ルートの鍵。リゾルバーはトラストアンカーと見比べてから、これでルートの署名を確かめる。",
          c: [
            { id: "root-ksk", l: "KSK", full: "KSK（鍵署名鍵）", t: false, ly: "L7", v: "KSK-2024（鍵タグ 38696）", d: "Key Signing Key。ゾーンの DNSKEY の束にだけ署名する鍵。親の DS（ルートではトラストアンカー）がこれを指す。", s: [RFC(6781, "DNSSEC の運用"), IANA_TA], r: "ルートの KSK がトラストアンカーになる。", rel: ["res-ta"] },
            { id: "root-roll", l: "KSKロールオーバー", full: "KSK ロールオーバー（鍵の交換）", t: false, ly: "L7", v: "2018年・2026年10月", d: "KSK を新しい鍵に取り替えること。ルートでは 2018 年に KSK-2017 へ、2026 年10月11日に KSK-2024 へ署名を切り替えた。リゾルバーは RFC 5011 の手順などで新しいトラストアンカーを取り込む。", s: [IANA_TA, RFC(5011, "トラストアンカーの自動更新")], r: "古いトラストアンカーのままのリゾルバーは、全部の答えを検証できなくなる。" },
          ],
        },
      ],
    },
    {
      id: "tld", l: "TLD DNS", full: "TLD の DNS サーバー（.jp）", zone: "tree", col: 1, row: 0, icon: "binary-tree-2", t: "TLD",
      v4: "192.0.2.20（仮）", v6: "2001:db8:b::1（仮）",
      r: ".jp は JPRS が運用し、DNSSEC で署名されている。「example.jp はこっち」と紹介し、example.jp の DS も返す。",
      c: [
        { id: "tld-ns", l: "NS レコード", full: "NS レコード（example.jp の委任）", ly: "L7", v: "example.jp. NS ns1.example.jp.", r: "example.jp を受け持つサーバーの名前を返す。" },
        { id: "tld-ds", l: "DSレコード", full: "DS レコード（example.jp の鍵の要約）", t: false, ly: "L7", v: "example.jp. DS 鍵タグ 13 2 ハッシュ値", d: "子ゾーンの DNSKEY（KSK）のハッシュ値を、親ゾーンに置くレコード。", s: [RFC(4034, "DNSSEC のレコード")], r: "example.jp の持ち主が登録事業者を通して .jp に登録したもの。.jp の鍵で署名されている。" },
        { id: "tld-registry", l: "レジストリと登録事業者", t: false, ly: "L7", d: "TLD のデータベースを管理する組織（レジストリ。.jp は JPRS）と、利用者からドメイン名の登録を受け付ける事業者（レジストラ・指定事業者）。DS の登録も、この経路で親ゾーンに届ける。", s: [RFC(6781, "DNSSEC の運用")], r: "example.jp の持ち主が鍵を替えたら、新しい DS を登録事業者を通して .jp に出し直す。" },
        { id: "tld-dnskey", l: "DNSKEY", full: "DNSKEY（.jp の鍵）", t: false, ly: "L7", d: "ゾーンが署名に使う鍵の公開鍵を載せるレコード。", s: [RFC(4034, "DNSSEC のレコード")], r: "リゾルバーはこのハッシュがルートの DS と合うか確かめ、合えば .jp の署名を信じる。" },
        { id: "tld-nsec", l: "NSEC と NSEC3", t: false, ly: "L7", d: "「この名前と次の名前の間には何もない」ことを署名付きで示し、名前がないこと（NXDOMAIN）を証明するレコード。NSEC3 は名前をハッシュにして、ゾーンの中身を一覧されにくくした版。", s: [RFC(4034, "DNSSEC のレコード"), RFC(5155, "NSEC3")], r: "「ない」という答えも偽造できないようにする。" },
      ],
    },

    /* ---------------- example.jp ---------------- */
    {
      id: "auth", l: "権威DNS", full: "権威 DNS サーバー（example.jp）", zone: "site", col: 0, row: 0, icon: "address-book", t: "権威 DNS サーバー",
      v4: "192.0.2.35", v6: "2001:db8:c::35",
      r: "example.jp の情報を持つ本人。答えのレコードに RRSIG を付けて返す。",
      c: [
        {
          id: "auth-zone", l: "ゾーン", full: "ゾーン（example.jp）", ly: "L7",
          r: "example.jp のレコードの集まり。全部のレコードの束に、前もって署名しておく。",
          c: [
            { id: "auth-a", l: "Aレコード", full: "A レコード（www）", t: "A レコード", ly: "L7", ip: 4, v: "www.example.jp. 300 IN A 192.0.2.80", r: "答えの IPv4 アドレス。", rel: ["web"] },
            { id: "auth-aaaa", l: "AAAAレコード", full: "AAAA レコード（www）", t: "AAAA レコード", ly: "L7", ip: 6, v: "www.example.jp. 300 IN AAAA 2001:db8:80::80", r: "答えの IPv6 アドレス。", rel: ["web"] },
            { id: "auth-rrset", l: "リソースレコード", full: "リソースレコードと RRset", ly: "L7", r: "同じ名前・同じ種類のレコードの束（RRset）ごとに1つの署名が付く。" },
            { id: "auth-soa", l: "SOA レコード", ly: "L7", r: "ゾーンの管理の値。ない名前の答え（NXDOMAIN）に添えて返し、ネガティブキャッシュの長さを決める。" },
          ],
        },
        {
          id: "auth-rrsig", l: "RRSIG", full: "RRSIG（レコードへの署名）", t: false, ly: "L7", v: "A 13 3 300 有効期間 鍵タグ example.jp. 署名",
          d: "RRset に対するデジタル署名を載せるレコード。どの鍵で、いつからいつまで有効な署名かも入っている。",
          s: [RFC(4034, "DNSSEC のレコード")],
          r: "答えの A（AAAA）レコードに付けて返す。リゾルバーは example.jp の DNSKEY でこれを確かめる。",
          c: [
            { id: "auth-expire", l: "署名の有効期間", t: false, ly: "L7", v: "例：2026-12-20〜2027-01-17", d: "RRSIG に入っている、署名を使ってよい期間の始まり（Inception）と終わり（Expiration）。期間の外の署名は、正しくても検証に失敗する。", s: [RFC(4034, "DNSSEC のレコード")], r: "期限が来る前に署名し直す（再署名）。止まると、期限の日からこのゾーン全体が引けなくなる。" },
            { id: "hdr-rrsig", hdr: "rrsig" },
          ],
        },
        {
          id: "auth-dnskey", l: "DNSKEY", full: "DNSKEY（example.jp の鍵）", t: false, ly: "L7", v: "フラグ 257（KSK）と 256（ZSK）",
          d: "ゾーンが署名に使う鍵の公開鍵を載せるレコード。",
          s: [RFC(4034, "DNSSEC のレコード")],
          r: "リゾルバーはこの KSK のハッシュが .jp の DS と合うかを確かめてから、ZSK で答えの署名を確かめる。",
          c: [
            { id: "auth-zsk", l: "ZSK", full: "ZSK（ゾーン署名鍵）", t: false, ly: "L7", d: "Zone Signing Key。ゾーンの中のふつうのレコードに署名する鍵。親に登録しなくてよいので、KSK より気軽に交換できる。", s: [RFC(6781, "DNSSEC の運用")], r: "www の A レコードの RRSIG はこの鍵で作る。" },
            { id: "hdr-dnskey", hdr: "dnskey" },
          ],
        },
        {
          id: "auth-sign", l: "デジタル署名", ly: "L7",
          r: "秘密鍵でハッシュ値に署名し、公開鍵で確かめる。DNSSEC は署名だけで、暗号化はしない。",
          c: [
            { id: "auth-ecdsa", l: "ECDSA", ly: "L7", v: "アルゴリズム 13（ECDSA P-256 SHA-256）", r: "鍵と署名が短いので、答えが小さく済み、UDP の 1232 バイトに収まりやすい。" },
            { id: "auth-pubkey", l: "公開鍵暗号方式", ly: "L7", r: "署名は example.jp の持ち主だけが持つ秘密鍵で作り、だれでも DNSKEY の公開鍵で確かめられる。" },
            { id: "auth-sha", l: "SHA-256", ly: "L7", r: "署名の前にレコードをハッシュにする。DS のハッシュも SHA-256（ダイジェストの種類 2）。" },
          ],
        },
      ],
    },
    {
      id: "web", l: "Webサーバー", full: "Web サーバー（www.example.jp）", zone: "site", col: 1, row: 0, icon: "world-www", t: false,
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      d: "ブラウザの HTTP の要求に答えて、Web ページを返すサーバー。",
      s: [RFC(9110, "HTTP の意味")],
      r: "名前解決のあとに、ブラウザが本当に用がある相手。",
      c: [
        { id: "web-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "名前で正しいアドレスに着いても、そのサーバーが本物かは別に TLS の証明書で確かめる。DNSSEC と TLS は守るものが違う。" },
        { id: "web-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "DoH の接続とは別に、192.0.2.80（2001:db8:80::80）と新しく TCP の接続を作る。" },
        { id: "web-cert", l: "サーバ証明書", ly: "TLS", v: "www.example.jp", r: "DNSSEC で正しいアドレスを得たうえで、着いた先が本物かを証明書でもう一度確かめる。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "ispdns"], ["isprt", "core"],
    ["core", "dohfe"], ["dohfe", "resolver"], ["resolver", "core"], ["atk", "core"],
    ["core", "root"], ["core", "tld"], ["core", "auth"], ["core", "web"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { ip: 4, t: "PC を LAN につなぐ。DHCP で IP アドレス 192.168.1.10・ゲートウェイ・DNS サーバー 192.168.1.1 をもらう。", path: ["pc", "rt", "pc"], on: ["pc-osdns", "pc-dhcp"] },
    /* 1 */ { ip: 4, t: "ゲートウェイ 192.168.1.1 の MAC アドレスを ARP で調べておく。外へのパケットはすべてここ宛てのフレームに入れる。", path: ["pc", "rt", "pc"], on: ["pc-ippkt", "pc-arp"] },
    /* 2 */ { ip: 6, t: "PC を LAN につなぐ。ルーターの RA でプレフィックスと RDNSS（DNS サーバー 2001:db8:1::1）を知り、近隣探索でゲートウェイの MAC を調べる。", path: ["pc", "rt", "pc"], on: ["pc-osdns", "pc-rdnss", "pc-ippkt", "pc-ndp"] },
    /* 3 */ { t: "ブラウザのセキュア DNS には https://dns.example.com/dns-query{?dns} が設定してある。まず DoH サーバー自身のアドレスを、OS の DNS（UDP 53）で引く。この1回は平文で ISP に見える。", path: ["pc", "rt", "isprt", "ispdns"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["192.168.1.1", "2001:db8:1::1"], ttl: "64", sport: "50001", dport: "53", "問い合わせる名前": "dns.example.com（平文）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:ffff::2"], dip: ["198.51.100.53", "2001:db8:53::53"], ttl: "64", sport: "40001", dport: "53", "問い合わせる名前": "dns.example.com（平文）", note: "ルーターはフォワーダーとして自分のアドレスで問い合わせ直す。名前は平文のまま ISP に見える。" },
      { seg: ["isprt", "ispdns"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:12", sip: ["203.0.113.5", "2001:db8:ffff::2"], dip: ["198.51.100.53", "2001:db8:53::53"], ttl: "63", sport: "40001", dport: "53", "問い合わせる名前": "dns.example.com（平文）" },
    ], on: ["pc-secdns", "pc-template", "pc-bootstrap", "rt-dnsfwd", "isp-udp53", "isp-sniff", "pc-udphdr"] },
    /* 4 */ { t: "ブラウザに https://www.example.jp/ と入れる。キャッシュにないので、DNS メッセージ（ID 0・RD 1・AD 1・EDNS のパディング付き）を作り、base64url にして GET の dns= に入れる。", path: ["pc"], on: ["pc-stub", "pc-fqdn", "pc-arec", "pc-aaaa", "pc-dnsmsg", "pc-dnshdr", "pc-rd", "pc-adq", "pc-padding", "pc-id0", "pc-get", "pc-b64", "pc-dnscache"] },
    /* 5 */ { ip: 4, t: "DoH サーバー 192.0.2.53 の TCP 443 番へ SYN を送る。ルーターは NAPT で送信元を 203.0.113.5:61001 に書き換える。", path: ["pc", "rt", "isprt", "core", "dohfe"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.53", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.53", ttl: "63", sport: "61001", dport: "443", note: "NAPT で送信元の IP とポートが書き換わる。MAC はルーターを越えるたびに付け替わり、TTL は1減る。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "192.0.2.53", ttl: "62", sport: "61001", dport: "443" },
      { seg: ["core", "dohfe"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "192.0.2.53", ttl: "55", sport: "61001", dport: "443", note: "那覇から東京まで途中のルーターの数だけ TTL が減る。宛先はエニーキャストで、近い東京の拠点に着く。" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "pc-wellknown", "rt-gw", "rt-napt", "rt-global", "rt-ttl", "core-bgp", "core-anycast"] },
    /* 6 */ { ip: 6, t: "DoH サーバー 2001:db8:2::53 の TCP 443 番へ SYN を送る。IPv6 では NAPT がなく、アドレスとポートはそのまま進む。", path: ["pc", "rt", "isprt", "core", "dohfe"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:2::53", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:2::53", ttl: "63", sport: "50000", dport: "443", note: "IPv6 は書き換えなし。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:1::10", dip: "2001:db8:2::53", ttl: "62", sport: "50000", dport: "443" },
      { seg: ["core", "dohfe"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "2001:db8:1::10", dip: "2001:db8:2::53", ttl: "55", sport: "50000", dport: "443", note: "途中のルーターの数だけホップリミットが減る。" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "pc-wellknown", "rt-ttl", "core-bgp", "core-anycast"] },
    /* 7 */ { t: "TLS 1.3 の ClientHello（SNI dns.example.com・ALPN h2・鍵の材料）を送る。DoH サーバーの証明書をルート証明書からたどって確かめ、共通の鍵を決める。SNI だけは平文で途中に見える。", path: ["pc", "rt", "isprt", "core", "dohfe", "core", "isprt", "rt", "pc"], on: ["pc-tls", "pc-hello", "pc-sni", "pc-alpn", "pc-ecdh", "pc-pfs", "pc-certverify", "pc-rootcert", "fe-tls", "fe-cert", "isp-see", "isp-ech"] },
    /* 8 */ { t: "HTTP/2 で GET /dns-query?dns=…（Accept: application/dns-message）を送る。途中の ISP から見えるのは、宛先 192.0.2.53 の TCP 443 と長さだけ。", path: ["pc", "rt", "isprt", "core", "dohfe"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["192.0.2.53", "2001:db8:2::53"], ttl: "64", sport: "50000", dport: "443", "中身": "TLS の暗号文（GET /dns-query?dns=…）" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.53", "2001:db8:2::53"], ttl: "63", sport: ["61001", "50000"], dport: "443", "中身": "TLS の暗号文（ISP には名前が見えない）", note: "ISP に見えるのは宛先と 443 番とパケットの長さだけ。パディングで長さもそろえてある。" },
      { seg: ["core", "dohfe"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.53", "2001:db8:2::53"], ttl: "55", sport: ["61001", "50000"], dport: "443", "中身": "TLS の暗号文" },
    ], on: ["pc-doh", "pc-https", "fe-h2", "pc-h2", "pc-stream", "pc-ctype", "pc-get", "pc-post", "isp-see", "isp-dotdoh"] },
    /* 9 */ { t: "DoH サーバーが TLS と HTTP を外し、/dns-query の dns= から DNS メッセージを取り出して、拠点の中の UDP でリゾルバーに渡す。リゾルバーのキャッシュには答えがない。", path: ["dohfe", "resolver"], pk: [
      { seg: ["core", "dohfe"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.53", "2001:db8:2::53"], ttl: "55", sport: ["61001", "50000"], dport: "443", "中身": "TLS の暗号文" },
      { seg: ["dohfe", "resolver"], dmac: "00:00:5E:00:53:33", smac: "00:00:5E:00:53:32", sip: ["10.53.0.1", "2001:db8:2:1::1"], dip: ["10.53.0.2", "2001:db8:2:1::2"], ttl: "64", sport: "40100", dport: "53", "中身": "DNS メッセージ（ID 0・RD 1・AD 1）", note: "DoH サーバーで TLS と HTTP が外れ、中の DNS メッセージだけが新しい UDP で渡る。IP もポートも全部変わる。" },
    ], on: ["fe-endpoint", "fe-keepalive", "res-recursive", "res-cache"] },
    /* 10 */ { t: "リゾルバーはトラストアンカー（ルートの KSK）を持っている。ルートサーバーに jp. の NS だけを聞く（DO 1・UDP 1232 バイト・ランダムな送信元ポート）。答えは .jp への紹介と、.jp の DS とその RRSIG。ルートの DNSKEY も取り、トラストアンカーと見比べる。", path: ["resolver", "core", "root", "core", "resolver"], pk: [
      { seg: ["resolver", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:31", sip: ["192.0.2.54", "2001:db8:2::54"], dip: ["192.0.2.10", "2001:db8:a::1"], ttl: "64", sport: "40123", dport: "53", "問い合わせ": "jp. NS（QNAME ミニマイゼーション）", "DO": "1", "UDP の大きさ": "1232" },
      { seg: ["core", "root"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:23", sip: ["192.0.2.54", "2001:db8:2::54"], dip: ["192.0.2.10", "2001:db8:a::1"], ttl: "63", sport: "40123", dport: "53", "問い合わせ": "jp. NS", "DO": "1", "UDP の大きさ": "1232", note: "この区間は DoH ではなく平文の UDP 53。守りは送信元ポートのランダム化と、答えに付く署名。" },
    ], on: ["res-iterative", "res-referral", "res-qmin", "res-portrand", "res-id", "res-edns", "res-do", "res-bufsize", "res-frag", "res-ta", "root-zone", "root-ns", "root-ds", "root-dnskey", "root-ksk"] },
    /* 11 */ { t: ".jp の DNS サーバーに example.jp の NS を聞く。答えは紹介と example.jp の DS。.jp の DNSKEY を取り、そのハッシュがルートの DS と合うこと、DS の RRSIG が正しいことを確かめる。", path: ["resolver", "core", "tld", "core", "resolver"], on: ["res-iterative", "res-referral", "res-chain", "tld-ns", "tld-ds", "tld-dnskey", "tld-registry", "auth-sha"] },
    /* 12 */ { ip: 4, t: "example.jp の権威 DNS に www.example.jp の A を聞き、192.0.2.80 と RRSIG を得る。example.jp の DNSKEY のハッシュが .jp の DS と合うこと、ZSK で RRSIG が正しいことを確かめる。", path: ["resolver", "core", "auth", "core", "resolver"], on: ["auth-zone", "auth-a", "auth-rrset", "auth-rrsig", "auth-expire", "auth-dnskey", "auth-zsk", "auth-sign", "auth-pubkey", "auth-ecdsa", "res-portrand"] },
    /* 13 */ { ip: 6, t: "example.jp の権威 DNS に www.example.jp の AAAA を聞き、2001:db8:80::80 と RRSIG を得る。DNSKEY を .jp の DS と、RRSIG を ZSK で確かめる。", path: ["resolver", "core", "auth", "core", "resolver"], on: ["auth-zone", "auth-aaaa", "auth-rrset", "auth-rrsig", "auth-expire", "auth-dnskey", "auth-zsk", "auth-sign", "auth-ecdsa", "res-portrand"] },
    /* 14 */ { t: "トラストアンカー → jp → example.jp → www と鎖がつながったので結果は secure。答えに AD を立て、RCODE 0 で TTL 300 秒の間キャッシュする。", path: ["resolver"], on: ["res-dnssec", "res-chain", "res-secure", "res-ad", "res-rcode", "res-cache", "res-ttl", "res-time"] },
    /* 15 */ { t: "答えが DoH サーバーへ戻り、HTTP/2 の 200（application/dns-message、max-age=300）として TLS で暗号化して PC へ返る。ブラウザは AD を見て、TTL の間覚えておく。", path: ["resolver", "dohfe", "core", "isprt", "rt", "pc"], pk: [
      { seg: ["resolver", "dohfe"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:33", sip: ["10.53.0.2", "2001:db8:2:1::2"], dip: ["10.53.0.1", "2001:db8:2:1::1"], ttl: "64", sport: "53", dport: "40100", "中身": ["www.example.jp A 192.0.2.80（AD 1）", "www.example.jp AAAA 2001:db8:80::80（AD 1）"] },
      { seg: ["dohfe", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: ["192.0.2.53", "2001:db8:2::53"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "64", sport: "443", dport: ["61001", "50000"], "中身": "TLS の暗号文（HTTP 200・max-age=300）", note: "DoH サーバーが DNS の答えを HTTP の応答に入れ、TLS で暗号化して送り返す。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["192.0.2.53", "2001:db8:2::53"], dip: ["192.168.1.10", "2001:db8:1::10"], ttl: "55", sport: "443", dport: "50000", "中身": "TLS の暗号文", note: "IPv4 はルーターが NAPT の変換表で宛先を 192.168.1.10:50000 に戻す。IPv6 は書き換えなし。" },
    ], on: ["fe-status", "fe-httpcache", "pc-ctype", "pc-dnscache", "pc-ttl", "res-ad", "pc-adq"] },
    /* 16 */ { t: "ブラウザは得たアドレスで www.example.jp に別の TCP と TLS の接続を作る。DoH の接続は閉じずに残し、ページの中のほかの名前もストリームで続けて引く。", path: ["pc", "rt", "isprt", "core", "web"], on: ["web-https", "web-3way", "web-cert", "fe-keepalive", "pc-stream", "auth-a", "auth-aaaa"] },
    /* 17 */ { t: "見比べ：UDP 53 なら ISP に名前が丸見えで、途中で書き換えも狙える。DoT なら TCP 853 で暗号化されるが番号で見分けられる。DoH は TCP 443 で Web にまぎれる。どの方式でも答えの正しさは DNSSEC が守る。", path: ["isprt"], on: ["isp-see", "isp-dotdoh", "pc-dot", "isp-udp53", "isp-mitm", "isp-nx", "res-dnssec"] },
  ],

  faults: [
    {
      id: "rrsig-expired", l: "DNSSEC の署名の期限切れ",
      after: 12,
      at: "auth",
      steps: [
        { t: "権威 DNS に www.example.jp を聞くと、答えと RRSIG は返る。ところが再署名の仕組みが止まっていて、RRSIG の有効期間の終わりが昨日で過ぎていた。", path: ["resolver", "core", "auth", "core", "resolver"], on: ["auth-rrsig", "auth-expire", "auth-zsk"] },
        { t: "リゾルバーは署名を期限外と判断して bogus にし、答えを捨てる。DoH サーバーへは RCODE 2（SERVFAIL）と拡張 DNS エラー 7（Signature Expired）を返す。HTTP としては 200 のまま。", path: ["resolver", "dohfe", "core", "isprt", "rt", "pc"], on: ["res-secure", "res-rcode", "res-servfail", "res-ede", "fe-status"] },
        { t: "ブラウザは「このサイトにアクセスできません」（ERR_NAME_NOT_RESOLVED）と出す。検証しないリゾルバーを使う人には開けるので、「自分だけ開けない」と見えやすい。", path: ["pc"], on: ["pc-stub", "pc-dnscache", "pc-dig"] },
      ],
      check: "dig www.example.jp @192.0.2.53 +dnssec で status: SERVFAIL と EDE 7 を見て、+cd を付けると答えが返るなら DNSSEC の問題。RRSIG の Expiration の日時と、リゾルバーの時計のずれを確かめる。",
    },
    {
      id: "doh-blocked", l: "DoH の宛先がフィルターで止められる",
      after: 5,
      at: "rt",
      steps: [
        { t: "ルーターのペアレンタルコントロールが、知られた DoH サーバーの宛先を止める設定になっていた。192.0.2.53（2001:db8:2::53）の TCP 443 への SYN は捨てられ、SYN/ACK は返らない。", path: ["pc", "rt"], on: ["rt-filter", "pc-3way", "pc-port"] },
        { t: "自動モードのブラウザは、しばらく待ってから OS の DNS（UDP 53）に戻る。ページは開くが、名前はまた平文で ISP に見える。", path: ["pc", "rt", "isprt", "ispdns"], on: ["pc-dohmode", "pc-osdns", "rt-dnsfwd", "isp-udp53", "isp-sniff"] },
        { t: "戻らない設定（Firefox の「最大の保護」など）では、名前が引けない。Firefox は、守られていない DNS を使うか尋ねる警告のページを出す。", path: ["pc"], on: ["pc-dohmode", "pc-secdns"] },
      ],
      check: "Chrome の chrome://net-internals/#dns や Firefox の about:networking#dns で、DoH（TRR）が使われたかを見る。curl -v https://dns.example.com/dns-query で 443 番までつながるかを試し、ルーターのフィルターの設定を確かめる。",
    },
    {
      id: "kaminsky", l: "偽の答えでキャッシュを汚そうとする（カミンスキー攻撃）",
      after: 12,
      at: "atk",
      steps: [
        { t: "攻撃者がパブリック DNS に a1.example.jp、a2.example.jp…とない名前を次々に問い合わせ、リゾルバーが権威 DNS へ聞きに行くたびに、送信元を 192.0.2.35 に偽った答えを大量に送る。中身は example.jp の NS を攻撃者のサーバーに書き換えたもの。", path: ["atk", "core", "resolver"], on: ["atk-poison", "atk-kaminsky", "atk-spoof", "atk-ns", "res-open"] },
        { t: "偽の答えは ID（16ビット）と送信元ポートの両方が合わないと受け取られない。ランダム化で約40億通りあり、ほとんどが捨てられる。積極的なキャッシュで、ない名前の問い合わせ自体も上へ流れにくい。", path: ["resolver"], on: ["res-portrand", "res-id", "res-aggr", "tld-nsec"] },
        { t: "仮に偽の NS が通っても、攻撃者のサーバーの答えには .jp の DS とつながる正しい RRSIG を付けられない。検証は bogus になり、偽の答えは使われない。", path: ["resolver", "core", "auth", "core", "resolver"], on: ["res-dnssec", "res-chain", "res-secure", "tld-ds", "auth-rrsig"] },
        { t: "利用者には何も起きず、本物の答えが AD 付きで DoH で届いてページが開く。検証しないリゾルバーなら、偽のサイトへ連れて行かれていたかもしれない。", path: ["resolver", "dohfe", "core", "isprt", "rt", "pc"], on: ["res-ad", "pc-adq", "fe-status"] },
      ],
      check: "リゾルバーのログで、同じゾーンの下のない名前への大量の問い合わせと、検証失敗（bogus）の増え方を見る。パケットキャプチャで上への問い合わせの送信元ポートが毎回違うか、dig +dnssec で答えに ad が付くかを確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    dns: {
      title: "DNS ヘッダー", src: [RFC(1035, "DNS の仕組み"), RFC(4035, "DNSSEC のプロトコルの変更"), RFC(6840, "DNSSEC の補足と実装の注意")],
      fields: [
        ["ID", 16, "問い合わせと答えを結びつける番号。DoH では 0、リゾルバーから上への問い合わせではランダム。"],
        ["QR", 1, "0 が問い合わせ、1 が答え。"], ["Opcode", 4, "問い合わせの種類。ふつうは 0（QUERY）。"],
        ["AA", 1, "権威 DNS サーバーからの答えなら 1。"], ["TC", 1, "答えが大きすぎて切れたら 1。TCP で聞き直す。"],
        ["RD", 1, "「最後まで調べて」と頼む印。PC からは 1。"], ["RA", 1, "サーバーが再帰を受けられるなら答えで 1。"],
        ["Z", 1, "予約。0。"], ["AD", 1, "答えで 1 なら、リゾルバーが DNSSEC で確かめ済み。問い合わせで 1 なら、それを教えてほしいという意味。"],
        ["CD", 1, "1 なら「検証しないで返して」。切り分けに使う。"], ["RCODE", 4, "結果。0 NOERROR、2 SERVFAIL、3 NXDOMAIN など。"],
        ["QDCOUNT", 16, "質問の数。ふつう 1。"], ["ANCOUNT", 16, "答えのレコードの数（RRSIG も数える）。"],
        ["NSCOUNT", 16, "権威の部分のレコードの数（紹介の NS や DS）。"], ["ARCOUNT", 16, "追加の部分のレコードの数（EDNS(0) の OPT もここ）。"],
      ],
    },
    opt: {
      title: "EDNS(0) の OPT レコード", src: [RFC(6891, "EDNS(0)"), RFC(3225, "DO ビット")],
      fields: [
        ["NAME", 8, "ルート（長さ 0 の名前）。"], ["TYPE", 16, "41（OPT）。"],
        ["CLASS（UDP の大きさ）", 16, "UDP で受けられる大きさ。ここでは 1232。"], ["拡張 RCODE", 8, "RCODE の上位8ビット。"],
        ["VERSION", 8, "EDNS の版。0。"], ["DO", 1, "1 なら DNSSEC のレコードも入れてほしい。"],
        ["Z", 15, "予約。0。"], ["RDLEN", 16, "後ろのオプションの長さ。"],
        ["オプション", 0, "Padding（12）、拡張 DNS エラー（15）、Client Subnet（8）などを並べる。"],
      ],
    },
    rrsig: {
      title: "RRSIG レコードの中身（RDATA）", src: [RFC(4034, "DNSSEC のレコード")],
      fields: [
        ["署名した種類", 16, "どの種類の RRset への署名か。ここでは A（1）。"], ["アルゴリズム", 8, "13（ECDSA P-256 SHA-256）。"],
        ["ラベル数", 8, "署名した名前のラベルの数。www.example.jp なら 3。"], ["元の TTL", 32, "署名したときの TTL。300。"],
        ["有効期間の終わり", 32, "この日時を過ぎると検証に失敗する。"], ["有効期間の始まり", 32, "この日時より前も失敗する。"],
        ["鍵タグ", 16, "どの DNSKEY で確かめるかの手がかり。"], ["署名者の名前", 0, "署名したゾーン。example.jp.。"],
        ["署名", 0, "RRset と上の欄をまとめて秘密鍵で署名した値。"],
      ],
    },
    dnskey: {
      title: "DNSKEY レコードの中身（RDATA）", src: [RFC(4034, "DNSSEC のレコード")],
      fields: [
        ["フラグ", 16, "ゾーンの鍵なら 256。親の DS が指す鍵（SEP）はさらに 1 足して 257（ふつう KSK）。"],
        ["プロトコル", 8, "必ず 3。"], ["アルゴリズム", 8, "13（ECDSA P-256 SHA-256）、ルートは 8（RSA/SHA-256）。"],
        ["公開鍵", 0, "署名を確かめるための公開鍵。"],
      ],
    },
    ds: {
      title: "DS レコードの中身（RDATA）", src: [RFC(4034, "DNSSEC のレコード"), RFC(4509, "DS の SHA-256")],
      fields: [
        ["鍵タグ", 16, "子ゾーンのどの DNSKEY を指すか。"], ["アルゴリズム", 8, "その鍵のアルゴリズム。"],
        ["ダイジェストの種類", 8, "ハッシュの方式。2 は SHA-256。"], ["ダイジェスト", 0, "子の名前と DNSKEY をハッシュにした値。SHA-256 なら 32 バイト。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。DoH は 6、上への DNS は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "DoH サーバーの 192.0.2.53。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "DoH サーバーの 2001:db8:2::53。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "OS やリゾルバーが選んだ番号。リゾルバーは問い合わせごとにランダムに変える。"], ["宛先ポート", 16, "DNS は 53。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。EDNS(0) で 1232 バイトまでに抑える。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "443（DoH は HTTPS と同じ番号。DoT なら 853）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
  },
};
