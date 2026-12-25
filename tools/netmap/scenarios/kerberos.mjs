/*
  シナリオ33：那覇の支店の PC で Active Directory にログオンし、Kerberos のチケットで東京本社の社内 Web システムを使う

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/kerberos.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値：社内の IPv4 は私設の 10.0.0.0/8（那覇支店 10.20.10.0/24、本社のサーバー室 10.10.100.0/24）、
  IPv6 は RFC 3849 の 2001:db8::/32、MAC は RFC 7042 の 00:00:5E:00:53:xx、ドメインは ad.example.jp（レルム AD.EXAMPLE.JP）。
  lanfile（社内のファイルサーバー）と sso（SAML の SSO）と重ならないよう、ここでは Kerberos のチケットのやり取り
  （DC の探索 → AS 交換 → TGS 交換 → HTTP の Negotiate で AP 交換）を主役にする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const DCLOC = { label: "Microsoft Learn「Locating Active Directory Domain Controllers」", href: "https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/dc-locator" };
const ADTSSRV = { label: "Microsoft「[MS-ADTS] SRV Records」（DC が登録する SRV レコード）", href: "https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-adts/c1987d42-1847-4cc9-acf7-aab2136d6952" };
const KTCP = { label: "Microsoft Learn「How to force Kerberos to use TCP instead of UDP in Windows」", href: "https://learn.microsoft.com/en-us/troubleshoot/windows-server/windows-security/force-kerberos-use-tcp-instead-udp" };
const KTRB = { label: "Microsoft Learn「Kerberos authentication troubleshooting guidance」", href: "https://learn.microsoft.com/en-us/troubleshoot/windows-server/windows-security/kerberos-authentication-troubleshooting-guidance" };
const KSSO = { label: "Microsoft Learn「Troubleshooting Kerberos single sign-on issues」", href: "https://learn.microsoft.com/en-us/troubleshoot/windows-server/windows-security/troubleshoot-kerberos-sso-issues" };
const TKTLIFE = { label: "Microsoft Learn「Maximum lifetime for user ticket」", href: "https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/security-policy-settings/maximum-lifetime-for-user-ticket" };
const SKEW = { label: "Microsoft Learn「Maximum tolerance for computer clock synchronization」", href: "https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/security-policy-settings/maximum-tolerance-for-computer-clock-synchronization" };
const W32TIME = { label: "Microsoft Learn「How the Windows Time Service Works」", href: "https://learn.microsoft.com/en-us/windows-server/networking/windows-time-service/how-the-windows-time-service-works" };
const SPN = { label: "Microsoft Learn「Service principal names」", href: "https://learn.microsoft.com/en-us/windows/win32/ad/service-principal-names" };
const PAC = { label: "Microsoft「[MS-PAC] Privilege Attribute Certificate Data Structure」", href: "https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-pac/166d8064-c863-41e1-9c23-edaaa5f36962" };
const SIDS = { label: "Microsoft Learn「Security Identifiers」", href: "https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/understand-security-identifiers" };
const GPOD = { label: "Microsoft「[MS-GPOD] Example 2: Applying Policy on the Group Policy Client」（LDAP で GPO を探し、gpt.ini をファイル共有で読む）", href: "https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-gpod/42fa8b62-90cd-44f5-912d-128b328acf6a" };
const IISWA = { label: "Microsoft Learn「Windows Authentication <windowsAuthentication>」（IIS）", href: "https://learn.microsoft.com/en-us/iis/configuration/system.webserver/security/authentication/windowsauthentication/" };
const EDGEPOL = { label: "Microsoft Learn「Microsoft Edge ポリシー AuthServerAllowlist」", href: "https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies#authserverallowlist" };
const TOKEN = { label: "Microsoft Learn「Access Tokens」", href: "https://learn.microsoft.com/en-us/windows/win32/secauthz/access-tokens" };

export default {
  id: "kerberos",
  order: 33,
  title: "社内 PC で Active Directory にログオンし、Kerberos で社内の Web システムを使う",
  lead: "那覇の支店の PC が DNS の SRV レコードで東京本社のドメインコントローラーを探し、Kerberos の TGT をもらってログオンし、サービスチケットを HTTP の Negotiate に入れて、社内 Web システムにパスワードを入れずに入るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "branch", label: "那覇支店のLAN", place: "okinawa", line: 0 },
    { id: "closed", label: "通信事業者の閉域網（IP-VPN）", place: "tokyo", line: 0 },
    { id: "hqedge", label: "本社の入口", place: "tokyo", line: 0 },
    { id: "srv", label: "本社のサーバー室", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支店は那覇、本社は東京・大手町あたり）。支店と本社は閉域網でつなぐ */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "支店（PC と支店ルーター）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "閉域網と本社（DC・社内 Web）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網の回線もこの道を通る例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["brt", "wan"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(4120, "Kerberos V5"), RFC(3962, "Kerberos の AES 暗号"), RFC(4559, "HTTP の Negotiate 認証"), RFC(4178, "SPNEGO"),
    RFC(2782, "DNS SRV レコード"), RFC(4511, "LDAP"), RFC(4513, "LDAP の認証"), RFC(5905, "NTP v4"), RFC(9110, "HTTP の意味"),
    RFC(4648, "Base64"), RFC(4364, "BGP/MPLS IP VPN"), RFC(2131, "DHCP"), RFC(4861, "IPv6 の近隣探索"), RFC(8106, "RA の DNS 設定"),
    RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    DCLOC, ADTSSRV, KTCP, KTRB, KSSO, TKTLIFE, SKEW, W32TIME, SPN, PAC, GPOD, IISWA, EDGEPOL,
  ],
  devices: [
    /* ---------------- 那覇支店のLAN ---------------- */
    {
      id: "pc", l: "PC", full: "支店の PC（pc021.ad.example.jp）", zone: "branch", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "10.20.10.21", v6: "2001:db8:20:10::21",
      d: "利用者が使うパソコン。ドメインに参加していて、OS がログオン（Kerberos）・DC の探索・グループポリシーのクライアントになる。",
      s: [DCLOC],
      r: "このシナリオの出発点。営業部の sato さんがログオンし、ブラウザで https://intra.ad.example.jp/ の社内 Web システムを開く。",
      c: [
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(2131, "DHCP")],
          r: "DHCP（IPv6 では RA）でもらう。DNS サーバーは東京の DC。社内の名前と SRV レコードはそこでしか引けない。",
          c: [
            {
              id: "pc-dhcp", l: "DHCP", ly: "L7", ip: 4,
              r: "LAN につなぐと支店ルーターの DHCP サーバーから設定をもらう。",
              rel: ["brt-dhcpd"],
              c: [
                {
                  id: "pc-dhcpopt", l: "DHCP のオプション", t: false, ly: "L7", v: "006 DNS サーバー 10.10.100.10／015 ドメイン名 ad.example.jp",
                  d: "DHCP で IP アドレスと一緒に配る追加の設定。番号で種類を表し、6 番は DNS サーバー、15 番はドメイン名。",
                  s: [{ label: "RFC 2132（DHCP のオプション）", href: "https://www.rfc-editor.org/rfc/rfc2132" }],
                  r: "DNS サーバーに DC を配るのが肝心。ここがインターネット向けの DNS だと DC が見つからない。",
                },
              ],
            },
            { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "支店ルーターの RA のプレフィックス 2001:db8:20:10::/64 から自分のアドレスを作る。", rel: ["brt-ra"], c: [
              { id: "pc-rdnss", l: "RDNSS", ly: "L3", v: "2001:db8:10:100::10", r: "RA に入った DNS サーバー（東京の DC）の IPv6 アドレス。DHCPv6 なしで DNS サーバーを知る。" },
            ] },
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.20.10.21/24", v6: "2001:db8:20:10::21/64", r: "支店の範囲のアドレス。閉域網の中では NAT をしないので、DC にはこのアドレスがそのまま見える。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.20.10.1", v6: "fe80::1", r: "本社あてのパケットはまず支店ルーターに渡す。", rel: ["brt-gw"] },
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "10.10.100.10", v6: "2001:db8:10:100::10", r: "AD の DNS は DC が兼ねる。支店に DC はないので、問い合わせは閉域網を通って東京へ行く。", rel: ["dc-dns"] },
            { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "10.20.10.1 → 00:00:5E:00:53:01", r: "ゲートウェイ 10.20.10.1 の MAC アドレスを調べる。", rel: ["brt-gw"] },
            { id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では近隣要請（NS）と近隣広告（NA）でゲートウェイの MAC アドレスを調べる。", rel: ["brt-gw"] },
          ],
        },
        {
          id: "pc-domain", l: "ドメイン参加", t: false, ly: "L7", v: "コンピューターアカウント PC021$",
          d: "PC を AD のドメインに登録すること。PC 自身もアカウント（コンピューターアカウント）とパスワード（鍵）を持ち、DC と信頼関係を結ぶ。",
          s: [DCLOC],
          r: "PC も1人の利用者のようにチケットをもらえる。起動するとまず PC として、ログオンすると sato さんとして Kerberos で認証される。",
          rel: ["dc-computer"],
          c: [
            {
              id: "pc-locator", l: "DCの探索", full: "DC ロケーター（Netlogon）", t: false, ly: "L7",
              d: "ドメインに参加した Windows の Netlogon サービスが、使うドメインコントローラーを探す仕組み。DNS の SRV レコードで候補を知り、LDAP の UDP 検索で動いているかを確かめ、答えを覚えておく。",
              s: [DCLOC],
              r: "起動時に DNS へ SRV レコードを問い合わせ、ログオンに使う DC を決める。見つけた DC は覚えておき、毎回は探さない。",
              rel: ["dc-srv"],
              c: [
                {
                  id: "pc-srvq", l: "SRVレコードの問い合わせ", t: false, ly: "L7", v: "_ldap._tcp.dc._msdcs.ad.example.jp",
                  d: "「_サービス._プロトコル.ドメイン名」の名前で SRV レコードを引き、そのサービスを提供するサーバーの名前・ポート番号・優先度・重みを知ること。",
                  s: [RFC(2782, "DNS SRV レコード"), ADTSSRV],
                  r: "「ad.example.jp の DC の LDAP サーバーは誰か」を尋ねる。答えは dc1.ad.example.jp の 389 番。",
                  rel: ["dc-srv"],
                },
                {
                  id: "pc-msdcs", l: "_msdcs", full: "_msdcs サブドメイン", t: false, ly: "L7", v: "dc._msdcs.ad.example.jp",
                  d: "AD の DNS で、ドメインコントローラーを探すための名前をまとめて置く予約のサブドメイン。dc（DC）・gc（グローバルカタログ）・pdc（PDC エミュレーター）などの名前がこの下に並ぶ。",
                  s: [ADTSSRV],
                  r: "_ldap._tcp.ad.example.jp だと DC 以外の LDAP サーバーも混ざりうるので、DC だけが登録する dc._msdcs の下を引く。",
                },
                {
                  id: "pc-ldapping", l: "LDAP ping", t: false, ly: "L7", v: "UDP 389",
                  d: "DC ロケーターが候補の DC に送る、UDP の LDAP 検索。答えた DC が動いていると分かり、PC がどのサイトにいるかも返ってくる。",
                  s: [DCLOC],
                  r: "dc1 に送り、動いていることと、PC のサイトが「Naha」であることを知る。",
                  rel: ["dc-ldap", "pc-site"],
                },
                {
                  id: "pc-site", l: "ADサイト", full: "AD のサイト", t: false, ly: "L7", v: "Naha（10.20.0.0/16）",
                  d: "AD で、速い回線でつながった場所のまとまり。サブネットとサイトを結び付けておき、PC には同じサイトの DC を優先して使わせる。",
                  s: [DCLOC, ADTSSRV],
                  r: "那覇のサイトに DC はないので、東京サイトの dc1 が那覇もまかなう。DC は _ldap._tcp.Naha._sites.dc._msdcs.ad.example.jp も登録しておく。",
                },
              ],
            },
            {
              id: "pc-w32time", l: "W32Time", full: "Windows Time サービス", t: false, ly: "L7", v: "同期先：dc1.ad.example.jp",
              d: "Windows の時刻同期のサービス。ドメインのメンバーは、同じドメインの DC を時刻のサーバーにして NTP で合わせる。",
              s: [W32TIME],
              r: "Kerberos は時刻を使うので、PC の時計を DC に合わせ続ける。DC から来た時刻は Kerberos の鍵で署名されていて、なりすました時刻は捨てる。",
              rel: ["dc-ntp"],
              c: [
                { id: "pc-ntp", l: "NTP", ly: "L7", v: "UDP 123", r: "PC と DC の間でタイムスタンプを交換し、行き帰りの遅れを差し引いて時刻を合わせる。" },
                {
                  id: "pc-skew", l: "時刻のずれの許容", t: false, ly: "L7", v: "5分（既定）",
                  d: "Kerberos で、相手の時刻と自分の時刻の差をどこまで許すかの設定。Windows のドメインの既定は5分で、超えるとチケットやオーセンティケーターを受け付けない（KRB_AP_ERR_SKEW）。",
                  s: [SKEW, RFC(4120, "Kerberos V5")],
                  r: "PC・DC・Web サーバーの3者の時計がそろっていないと、どこかで認証が止まる。",
                  rel: ["web-ntp"],
                },
                { id: "pc-replay", l: "リプレイ攻撃", ly: "L7", r: "盗聴した AS-REQ やオーセンティケーターを後で送り直しても、時刻が許容の外なので受け付けられない。時計をそろえるのはこのため。" },
              ],
            },
          ],
        },
        {
          id: "pc-kerb", l: "Kerberos", ly: "L7",
          r: "ログオンも社内 Web への入場も、DC（KDC）が発行するチケットで行う。パスワードはネットワークに流さない。",
          rel: ["dc-kdc"],
          c: [
            {
              id: "pc-principal", l: "プリンシパル", t: false, ly: "L7", v: "sato@AD.EXAMPLE.JP",
              d: "Kerberos で、認証される利用者やサービスの名前。「名前@レルム」の形で書く。",
              s: [RFC(4120, "Kerberos V5")],
              r: "サインイン画面の sato（UPN は sato@ad.example.jp）が、Kerberos では sato@AD.EXAMPLE.JP になる。",
              rel: ["dc-realm"],
              c: [
                { id: "pc-upn", l: "UPN", full: "UPN（ユーザープリンシパル名）", t: false, ly: "L7", v: "sato@ad.example.jp", d: "AD の利用者の、メールアドレスの形をしたログオン名。「利用者名@ドメイン名」で書く。", s: [SPN], r: "サインイン画面に入れる名前。PC はこれから利用者名 sato とレルム AD.EXAMPLE.JP を取り出して AS-REQ に入れる。" },
              ],
            },
            {
              id: "pc-asreq", l: "AS-REQ", t: false, ly: "L7", v: "msg-type 10",
              d: "Kerberos で、利用者が KDC の認証サービス（AS）に TGT を求めるメッセージ。利用者名・レルム・使える暗号の種類・ナンスなどを入れる。",
              s: [RFC(4120, "Kerberos V5")],
              r: "サインインのとき DC の 88 番へ送る。1回目は事前認証なしで送り、どの暗号とソルトを使うかを教えてもらう。",
              rel: ["dc-as"],
              c: [
                { id: "hdr-krb", hdr: "krb" },
                {
                  id: "pc-preautherr", l: "KDC_ERR_PREAUTH_REQUIRED", t: false, ly: "L7", v: "エラー番号 25",
                  d: "Kerberos の KDC が「事前認証が要る」と返すエラー。中に、使う暗号の種類とソルトの情報を入れて返す。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "失敗ではなく、ふつうの手順。Windows のログオンでは毎回この往復がある。",
                },
                {
                  id: "pc-etypeinfo", l: "PA-ETYPE-INFO2", t: false, ly: "L7", v: "etype 18・ソルト AD.EXAMPLE.JPsato",
                  d: "Kerberos の KDC が、利用者の鍵を作るのに使う暗号の種類とソルトを知らせる欄。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "PC はこれを見て、パスワードから AES-256 の鍵を作る。",
                  rel: ["pc-salt"],
                },
                {
                  id: "pc-preauth", l: "事前認証", t: false, ly: "L7", v: "PA-ENC-TIMESTAMP（padata-type 2）",
                  d: "AS-REQ に、パスワードから作った鍵で暗号化した現在時刻を付けること。KDC は同じ鍵で復号できれば本人と判断する。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "時刻を暗号化して送るので、パスワードもそのハッシュ値も流れない。事前認証がないと、誰でも AS-REP をもらってオフラインで総当たりできてしまう。",
                  rel: ["pc-skew"],
                  c: [
                    { id: "pc-dict", l: "辞書攻撃", ly: "L7", r: "事前認証を外したアカウントは、誰でも AS-REP をもらい、その暗号文にパスワードの候補を当てて手元で試せる。事前認証は必ず有効にしておく。" },
                  ],
                },
                { id: "pc-nonce", l: "ナンス", t: false, d: "一度だけ使うために作る乱数。要求に入れておき、応答に同じ値が入っているかで、その要求への新しい応答だと確かめる。", s: [RFC(4120, "Kerberos V5")], ly: "L7", v: "例：0x5D2A91C3", r: "AS-REQ に入れた乱数が AS-REP の暗号化された部分に戻ってくるので、古い応答を使い回されていないと分かる。" },
              ],
            },
            {
              id: "pc-longkey", l: "長期鍵", full: "長期鍵（パスワードから作る鍵）", t: false, ly: "L7",
              d: "Kerberos で、利用者のパスワードから決まった手順（string-to-key）で作る共通鍵。KDC も同じ鍵を持っていて、AS 交換の暗号化に使う。",
              s: [RFC(3962, "Kerberos の AES 暗号"), RFC(4120, "Kerberos V5")],
              r: "PC は入力されたパスワードからその場で作る。DC も同じ鍵を持つので、パスワードそのものをやり取りしなくても互いに確かめられる。",
              c: [
                {
                  id: "pc-s2k", l: "string-to-key", t: false, ly: "L7", v: "PBKDF2-HMAC-SHA1（4096回）",
                  d: "Kerberos で、パスワードとソルトから暗号の鍵を作る関数。AES の暗号では PBKDF2 を使い、既定で 4096 回くり返す。",
                  s: [RFC(3962, "Kerberos の AES 暗号")],
                  r: "パスワード＋ソルトから AES-256 の鍵を計算する。",
                },
                { id: "pc-salt", l: "ソルト", ly: "L7", v: "AD.EXAMPLE.JPsato", r: "既定ではレルム名と利用者名をつないだもの。同じパスワードでも利用者ごとに鍵が変わる。" },
                { id: "pc-stretch", l: "ストレッチング", ly: "L7", v: "4096回", r: "鍵を作る計算を何千回もくり返すので、盗んだ AS-REP からパスワードを総当たりで探す手間が増える。" },
                { id: "pc-pth", l: "Pass the Hash", ly: "L7", r: "NTLM ではハッシュ値そのものが認証に使えるので盗まれると危ない。Kerberos でも長期鍵が盗まれれば同じように悪用されうるので、管理者のアカウントで一般の PC にログオンしない。", rel: ["pc-ntlm"] },
              ],
            },
            {
              id: "pc-etype", l: "暗号化タイプ", t: false, ly: "L7", v: "aes256-cts-hmac-sha1-96（etype 18）",
              d: "Kerberos でチケットやメッセージの暗号化に使う方式の番号。AES-256 は 18、AES-128 は 17、古い RC4 は 23。",
              s: [RFC(3962, "Kerberos の AES 暗号"), KTRB],
              r: "PC・DC・Web サーバーのアカウントがそろって使える AES-256 を選ぶ。どこかで無効にされていると KDC_ERR_ETYPE_NOTSUPP になる。",
              c: [{ id: "pc-aes", l: "AES", ly: "L7", v: "AES-256", r: "チケットもオーセンティケーターも共通鍵暗号の AES で暗号化する。" }],
            },
            {
              id: "pc-tgt", l: "TGT", full: "TGT（チケット発行チケット）", t: false, ly: "L7",
              d: "Ticket Granting Ticket。AS 交換でもらう最初のチケット。KDC の鍵（krbtgt）で暗号化されていて、これを見せるとサービスごとのチケットをもらえる。",
              s: [RFC(4120, "Kerberos V5")],
              r: "AS-REP で受け取り、メモリに置く。PC には中身を読めず、TGS-REQ でそのまま DC に見せる。",
              rel: ["dc-krbtgt", "dc-pac"],
              c: [
                {
                  id: "pc-tgtsk", l: "TGT のセッション鍵", t: false, ly: "L7",
                  d: "KDC が TGT ごとに作る使い捨ての共通鍵。TGT の中と、利用者の長期鍵で暗号化した AS-REP の部分の両方に入れて渡す。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "以後の TGS-REQ のオーセンティケーターはこの鍵で作る。パスワードからの長期鍵は、ここでもう使わなくなる。",
                },
                {
                  id: "pc-tktlife", l: "チケットの有効期間", t: false, ly: "L7", v: "TGT：10時間（更新は7日まで）",
                  d: "チケットを使ってよい期間。Windows のドメインの既定は、TGT が10時間、更新できる期間が7日。",
                  s: [TKTLIFE],
                  r: "朝ログオンすれば夕方まで TGT が使える。期限が近づくと PC が自動で更新する。",
                },
              ],
            },
            {
              id: "pc-tgsreq", l: "TGS-REQ", t: false, ly: "L7", v: "msg-type 12",
              d: "Kerberos で、TGT とオーセンティケーターを見せて、KDC のチケット発行サービス（TGS）に特定のサービス用のチケットを求めるメッセージ。",
              s: [RFC(4120, "Kerberos V5")],
              r: "社内 Web のサービスチケットを求める。パスワードは聞かれない。",
              rel: ["dc-tgs"],
              c: [
                {
                  id: "pc-spn", l: "SPN", full: "SPN（サービスプリンシパル名）", t: false, ly: "L7", v: "HTTP/intra.ad.example.jp",
                  d: "Service Principal Name。サービスを一意に表す名前で、「サービスの種類/ホスト名」の形。KDC は SPN が登録されたアカウントの鍵でチケットを暗号化する。",
                  s: [SPN],
                  r: "ブラウザは URL のホスト名から組み立てる。HTTPS でもサービスの種類は HTTP。",
                  rel: ["dc-spnmap"],
                },
                {
                  id: "pc-authr", l: "オーセンティケーター", t: false, ly: "L7", v: "名前＋時刻（セッション鍵で暗号化）",
                  d: "Kerberos で、利用者の名前と現在時刻をセッション鍵で暗号化したもの。チケットを盗んだだけの者には作れないので、本人がいま送っていることを示す。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "TGS-REQ では TGT のセッション鍵、AP-REQ ではサービスチケットのセッション鍵で作る。受け手は時刻が5分以内かを確かめる。",
                  rel: ["pc-skew", "web-replay"],
                },
              ],
            },
            {
              id: "pc-st", l: "サービスチケット", t: false, ly: "L7",
              d: "特定のサービスを使うためのチケット。そのサービスのアカウントの鍵で暗号化されていて、中に利用者の名前・有効期間・セッション鍵・PAC が入る。",
              s: [RFC(4120, "Kerberos V5"), PAC],
              r: "Web サーバー web1 の鍵で暗号化されているので、PC は読めない。そのまま web1 に渡す。",
              rel: ["web-machkey", "dc-pac"],
            },
            {
              id: "pc-apreq", l: "AP-REQ", t: false, ly: "L7", v: "msg-type 14",
              d: "Kerberos で、利用者がサービスチケットとオーセンティケーターをサーバーに渡して認証を求めるメッセージ。",
              s: [RFC(4120, "Kerberos V5")],
              r: "SPNEGO で包み、HTTP の Authorization ヘッダーに入れて web1 へ直接送る。KDC は通らない。",
              rel: ["pc-spnego"],
            },
            {
              id: "pc-aprep", l: "AP-REP", full: "AP-REP（相互認証）", t: false, ly: "L7", v: "msg-type 15",
              d: "Kerberos で、サーバーが AP-REQ の時刻をセッション鍵で暗号化して返すメッセージ。サーバーも正しい鍵を持つ本物だと、利用者側が確かめられる（相互認証）。",
              s: [RFC(4120, "Kerberos V5"), RFC(4559, "HTTP の Negotiate 認証")],
              r: "200 応答の WWW-Authenticate: Negotiate に入って返る。偽の Web サーバーはチケットを復号できないので、これを作れない。",
            },
            {
              id: "pc-kport", l: "Kerberos のポート", t: false, ly: "L4", v: "TCP／UDP 88",
              d: "Kerberos の KDC が待ち受けるポート番号。TCP と UDP の 88 番。",
              s: [RFC(4120, "Kerberos V5"), ADTSSRV],
              r: "Windows（Vista 以降）は TCP を先に使う。PAC 入りのチケットは大きく、UDP だと分割されて落ちやすいため。",
              c: [
                {
                  id: "pc-toobig", l: "KRB_ERR_RESPONSE_TOO_BIG", t: false, ly: "L4", v: "エラー番号 52",
                  d: "UDP で問い合わせた KDC が「答えが UDP には大きすぎる」と返すエラー。受け取ったクライアントは TCP で問い合わせ直す。",
                  s: [RFC(4120, "Kerberos V5"), KTCP],
                  r: "UDP を使う古い設定や Windows 以外のクライアントでは、この往復のあと TCP に切り替わる。",
                },
              ],
            },
            {
              id: "pc-klist", l: "チケットキャッシュ", full: "チケットキャッシュ（klist）", t: false, ly: "L7", v: "krbtgt/AD.EXAMPLE.JP・HTTP/intra.ad.example.jp など",
              d: "もらった TGT とサービスチケットをメモリに覚えておく場所。Windows では klist コマンドで中身を見られ、klist purge で捨てられる。",
              s: [KTRB],
              r: "期限内なら同じサービスにはチケットを取り直さない。2回目からは DC に問い合わせずに社内 Web に入れる。",
            },
            { id: "pc-cached", l: "キャッシュされた資格情報", t: false, ly: "L7", d: "DC に届かないときのために、前回ログオンできた利用者の検証用の情報を PC に残しておく仕組み。PC には入れるが、チケットはもらえない。", s: [KTRB], r: "DC が見つからないときでも PC にはサインインできることがある。ただし TGT がないので、社内のサーバーには入れない。" },
          ],
        },
        {
          id: "pc-gp", l: "グループポリシーの適用", t: false, ly: "L7",
          d: "ドメインの PC と利用者に、管理者が決めた設定（GPO）を配って当てはめる仕組み。PC は LDAP で自分に当たる GPO を探し、中身の設定ファイルを DC のファイル共有から読む。",
          s: [GPOD],
          r: "ログオンの直後に、LDAP と SMB のサービスチケットを使って DC から設定を読み込む。社内 Web を自動ログオンさせる設定もここで配る。",
          rel: ["dc-gpo"],
          c: [
            { id: "pc-ldap", l: "LDAP", ly: "L7", v: "TCP 389（SPN ldap/dc1.ad.example.jp）", r: "PC の所属する OU に付いた GPO と、そのファイルの置き場所を検索する。", rel: ["dc-ldap"] },
            {
              id: "pc-sasl", l: "SASL バインド", full: "SASL バインド（GSS-SPNEGO）", t: false, ly: "L7",
              d: "LDAP で、パスワードを送る単純なバインドの代わりに、SASL の仕組みで Kerberos などの認証を使ってログインすること。署名や暗号化も付けられる。",
              s: [RFC(4513, "LDAP の認証")],
              r: "LDAP 用のサービスチケットで DC にバインドし、署名を付ける。389 番でもパスワードは流れない。",
            },
            {
              id: "pc-gpo", l: "GPO", full: "GPO（グループポリシーオブジェクト）", t: false, ly: "L7", v: "「支店PC 共通設定」",
              d: "グループポリシーの設定のまとまり。サイト・ドメイン・OU に結び付け、属する PC と利用者に当てはめる。",
              s: [GPOD],
              r: "社内 Web を自動でログオンしてよいサイトに入れる設定や、時刻同期の設定が入っている。",
              c: [
                {
                  id: "pc-gptini", l: "gpt.ini", t: false, ly: "L7", v: "\\\\ad.example.jp\\SYSVOL\\ad.example.jp\\Policies\\{GUID}\\gpt.ini",
                  d: "SYSVOL の GPO のフォルダーにある、版の番号を書いた小さなファイル。PC は前回と版が同じなら設定の読み直しを省く。",
                  s: [GPOD],
                  r: "SMB（TCP 445）で読む。共有にはファイルサーバーと同じく cifs/dc1.ad.example.jp のサービスチケットで入る。",
                  rel: ["dc-sysvol"],
                },
              ],
            },
            {
              id: "pc-allowlist", l: "AuthServerAllowlist", t: false, ly: "L7", v: "intra.ad.example.jp",
              d: "Microsoft Edge のポリシーで、統合 Windows 認証（Kerberos・NTLM）を自動で使ってよいサーバーの一覧。Windows のゾーンの設定より優先する。",
              s: [EDGEPOL, KSSO],
              r: "GPO で配っておくので、Edge は intra.ad.example.jp にだけ自動でチケットを出す。知らないサイトに勝手に認証情報を渡さない。",
            },
          ],
        },
        {
          id: "pc-browser", l: "ブラウザ", full: "ブラウザ（Microsoft Edge）", t: false, ly: "L7",
          d: "Web ページを見るためのアプリ。社内では OS の Kerberos の仕組みを呼び出して、HTTP の認証を自動でこなす。",
          s: [RFC(4559, "HTTP の Negotiate 認証"), KSSO],
          r: "https://intra.ad.example.jp/ を開き、401 を受けたらチケットを取って送り直す。利用者はパスワードを入れない。",
          c: [
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "intra.ad.example.jp", r: "URL のホスト名。DNS で引く名前であり、SPN HTTP/intra.ad.example.jp の元にもなる。", rel: ["pc-spn"] },
            { id: "pc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "intra.ad.example.jp → 10.10.100.30", r: "社内 Web の IPv4 アドレスを DC の DNS で引く。", rel: ["dc-arec"] },
            { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "intra.ad.example.jp → 2001:db8:10:100::30", r: "社内 Web の IPv6 アドレスを DC の DNS で引く。", rel: ["dc-aaaa"] },
            { id: "pc-https", l: "HTTPS", ly: "TLS", v: "TCP 443", r: "社内でも TLS で暗号化する。Kerberos のチケットは盗まれても使い回しにくいが、Web の中身や Cookie は守る必要がある。", rel: ["web-https"], c: [
              { id: "pc-tls", l: "TLS", ly: "TLS", v: "TLS 1.3", r: "TCP の接続の上で暗号化の鍵を決める。この中で HTTP と Negotiate のヘッダーが流れる。" },
              { id: "pc-cert", l: "サーバ証明書", ly: "TLS", v: "発行者：社内 CA（AD CS）", r: "intra.ad.example.jp の証明書を、GPO で配られた社内 CA のルート証明書で確かめる。" },
            ] },
            {
              id: "pc-negotiate", l: "Negotiate 認証", t: false, ly: "L7", v: "WWW-Authenticate: Negotiate",
              d: "HTTP の認証方式の1つ。SPNEGO のトークン（中身はふつう Kerberos の AP-REQ）を Base64 にしてヘッダーで送る。Windows の世界では統合 Windows 認証と呼ぶ。",
              s: [RFC(4559, "HTTP の Negotiate 認証")],
              r: "401 → チケットを入れて送り直す → 200 の3段で終わる。",
              c: [
                { id: "pc-401", l: "401 Unauthorized", t: "401 と 403", ly: "L7", r: "最初の GET には認証情報がないので、IIS が 401 と「Negotiate で来て」を返す。エラーではなく、認証の始まりの合図。" },
                {
                  id: "pc-wwwauth", l: "WWW-Authenticate ヘッダー", t: false, ly: "L7", v: "Negotiate（最後は Negotiate <AP-REP>）",
                  d: "サーバーが、使える認証方式（と、続きのデータ）をクライアントに伝える HTTP の応答ヘッダー。",
                  s: [RFC(9110, "HTTP の意味"), RFC(4559, "HTTP の Negotiate 認証")],
                  r: "401 では方式の名前だけ。成功の 200 では AP-REP のトークンを付けて返す。",
                },
                {
                  id: "pc-authz", l: "Authorizationヘッダー", t: false, ly: "L7", v: "Authorization: Negotiate YIIH…",
                  d: "クライアントが認証情報をサーバーに送る HTTP の要求ヘッダー。方式の名前の後ろにデータを続ける。",
                  s: [RFC(9110, "HTTP の意味"), RFC(4559, "HTTP の Negotiate 認証")],
                  r: "Base64 にした SPNEGO のトークン（AP-REQ 入り）を入れて GET を送り直す。チケットが大きいので数 KB になることもある。",
                },
                {
                  id: "pc-spnego", l: "SPNEGO", t: false, ly: "L7", v: "Kerberos（次の候補 NTLM）",
                  d: "Simple and Protected GSS-API Negotiation。クライアントとサーバーが使える認証の仕組み（Kerberos・NTLM など）を交渉して選び、そのトークンを包んで運ぶ約束。",
                  s: [RFC(4178, "SPNEGO")],
                  r: "Kerberos を第1候補にして AP-REQ を包む。Kerberos が使えないときは NTLM になる。",
                  rel: ["pc-ntlm"],
                },
                { id: "pc-b64", l: "Base64", t: false, ly: "L7", d: "バイナリーのデータを英数字と + / = の64種類の文字で表す符号化。暗号化ではなく、誰でも元に戻せる。", s: [RFC(4648, "Base64")], r: "HTTP のヘッダーは文字しか入らないので、バイナリーのトークンを Base64 にする。中身はもともと暗号化されている。" },
              ],
            },
            { id: "pc-sso", l: "シングルサインオン", ly: "L7", r: "朝の1回のログオンで TGT をもらえば、社内 Web やファイルサーバーにはチケットで自動的に入れる。" },
            {
              id: "pc-ntlm", l: "NTLM", t: false, ly: "L7",
              d: "Windows の古い認証方式。サーバーのチャレンジにパスワードのハッシュ値から計算した応答を返す。KDC を使わないが、相互認証がなく、ハッシュ値の悪用（Pass the Hash）に弱い。",
              s: [IISWA, KSSO],
              r: "URL を IP アドレスで書いたときなど、SPN が作れず Kerberos が使えないと SPNEGO が NTLM に落ちる。動いて見えても弱い方式なので減らしていく。",
              c: [{ id: "pc-chal", l: "チャレンジレスポンス認証", ly: "L7", r: "NTLM はこの方式。パスワードは流れないが、ハッシュ値が盗まれると応答を作れてしまう。" }],
            },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "Kerberos（88）・LDAP（389）・SMB（445）・HTTPS（443）は TCP で運ぶ。DNS・LDAP ping・NTP は UDP。",
          c: [
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "53・88・123・389・445・443", r: "支店から本社へ通す必要のあるポート。本社のファイアウォールで許可しておく。", rel: ["fw-rule"] },
            { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "Kerberos を TCP で送るときは、中身の先頭に4バイトの長さが付く。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "pc-udphdr", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけで、再送はしない。", s: [RFC(768, "UDP")], r: "DNS の SRV の問い合わせ、LDAP ping、NTP は UDP。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        {
          id: "pc-encap", l: "カプセル化", ly: "L2",
          r: "Kerberos のメッセージ → TCP → IP → Ethernet の順に包んで送る。閉域網の中では事業者がさらに MPLS のラベルを付ける。",
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れる単位。宛先と送信元の MAC アドレス、中身の種類、データ、検査値からなる。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "支店の LAN では宛先 MAC が支店ルーター。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、宛先・送信元の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.20.10.21、宛先 10.10.100.10（DC）か 10.10.100.30（Web）。NAT はないので途中で変わらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く 40 バイトの固定の欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:20:10::21、宛先 2001:db8:10:100::10 か ::30。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "brt", l: "支店ルーター", full: "那覇支店のルーター（CE）", zone: "branch", col: 1, row: 1, icon: "router", t: "ルーター",
      v4: "10.20.10.1", v6: "fe80::1",
      r: "支店の LAN の出口。本社あて（10.10.0.0/16）を閉域網へ送り、LAN には DHCP と RA で設定を配る。",
      c: [
        { id: "brt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.20.10.1", v6: "fe80::1", r: "PC から見た出口。受け取ったパケットの MAC を付け替え、TTL を1減らして閉域網へ送る。" },
        { id: "brt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲 10.20.10.20〜199", r: "IP アドレスと一緒に、DNS サーバーとして東京の DC（10.10.100.10）を配る。", rel: ["pc-dhcpopt"] },
        { id: "brt-ra", l: "RA", full: "RA（ルーター広告）", t: "ルーター広告", ly: "L3", ip: 6, v: "2001:db8:20:10::/64・RDNSS 2001:db8:10:100::10", r: "支店のプレフィックスと DNS サーバー（DC）を知らせる。", rel: ["pc-slaac", "pc-rdnss"] },
        { id: "brt-rtable", l: "ルーティングテーブル", ly: "L3", v4: "10.10.0.0/16 → 閉域網", v6: "2001:db8:10::/48 → 閉域網", r: "本社あての経路は閉域網の PE から BGP で受け取る。", rel: ["wan-bgp"] },
        { id: "brt-ttl", l: "TTL", ly: "L3", v: "128 → 127", r: "ルーターを通るたびに1減る（IPv6 ではホップリミット）。Windows の初期値は 128。" },
      ],
    },

    /* ---------------- 閉域網 ---------------- */
    {
      id: "wan", l: "閉域網", full: "通信事業者の閉域網（IP-VPN）", zone: "closed", col: 0, row: 1, icon: "cloud-network", t: "IP-VPN",
      r: "那覇支店と東京本社を、インターネットを通らずに IP でつなぐ。中では NAT をしないので、社内のアドレスのまま届く。",
      c: [
        { id: "wan-pe", l: "PE ルーター", t: false, ly: "L3", d: "通信事業者の網の境界にあるルーター。契約者のルーター（CE）とつながり、契約者ごとに経路を分けて網の中へ運ぶ。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "那覇の局と東京の局に1台ずつ。支店ルーターと本社のファイアウォールはそれぞれの PE につなぐ。" },
        { id: "wan-vrf", l: "VRF", tc: ["ccna"], ly: "L3", v: "VRF「EXAMPLE-JP」", r: "PE の中で、この会社の経路だけを別の表に入れる。ほかの会社と 10.x が重なっても混ざらない。" },
        { id: "wan-mpls", l: "MPLS", ly: "L3", v: "ラベル2枚（転送用＋VPN 用）", r: "網の入口の PE がラベルを付け、中のルーターはラベルだけを見て運び、出口の PE で外す。" },
        { id: "wan-mplsvpn", l: "MPLS VPN", ly: "L3", r: "VRF と MPLS を組み合わせ、事業者の網の中に会社ごとの閉じた網を作る。IP-VPN の中身はふつうこれ。" },
        { id: "wan-bgp", l: "BGP", ly: "L3", r: "CE と PE が BGP で経路を交換する。支店ルーターは本社の 10.10.0.0/16 をこれで知る。" },
      ],
    },

    /* ---------------- 本社の入口 ---------------- */
    {
      id: "hqfw", l: "ファイアウォール", full: "本社のファイアウォール", zone: "hqedge", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "閉域網から入る通信を、サーバー室に必要なポートだけ通す。ルーターとしても働き、MAC を付け替えて TTL を1減らす。",
      c: [
        {
          id: "fw-rule", l: "許可するポート", t: false, ly: "L4", v: "DC：53・88・123・389・445・464・636／Web：443",
          d: "ファイアウォールで、送信元・宛先・ポート番号の組ごとに通すか捨てるかを書いた決まり。AD のドメインには、DNS・Kerberos・LDAP・SMB・NTP などのポートが要る。",
          s: [KTRB],
          r: "支店（10.20.0.0/16）から DC と Web サーバーへ、AD と Web に要るポートだけを許す。88 番の TCP を忘れると、大きなチケットが届かない。",
        },
        { id: "fw-spi", l: "ステートフルパケットインスペクション", ly: "L4", r: "行きの通信を覚えておき、その戻りだけを通す。DC からの AS-REP や Web の応答は、行きに合うので通る。" },
        { id: "fw-frag", l: "フラグメント", ly: "L3", r: "PAC 入りのチケットは数 KB になる。UDP で送ると IP のフラグメントに分かれ、途中で1つでも落ちると全部やり直しになるので、Windows は TCP を使う。", rel: ["pc-kport"] },
        { id: "fw-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "1回で送れる大きさの上限。Kerberos のメッセージや Negotiate のヘッダーはこれより大きいことが多い。" },
      ],
    },

    /* ---------------- 本社のサーバー室 ---------------- */
    {
      id: "dc", l: "DC", full: "ドメインコントローラー（dc1.ad.example.jp）", zone: "srv", col: 0, row: 1, icon: "id-badge-2", t: "ドメインコントローラ",
      v4: "10.10.100.10", v6: "2001:db8:10:100::10",
      r: "ドメイン ad.example.jp の利用者・PC・グループを管理し、KDC としてチケットを発行する。DNS・NTP・SYSVOL も兼ねる。",
      c: [
        {
          id: "dc-ad", l: "Active Directory", full: "Active Directory（AD DS）", ly: "L7",
          r: "社員・PC・サーバー・グループの情報をまとめて持つ。どの拠点の PC からでも同じアカウントでログオンできる。",
          c: [
            { id: "dc-dir", l: "ディレクトリサービス", ly: "L7", r: "利用者や機器の情報を木の形（ドメイン・OU）で整理して持ち、検索と認証に使えるようにする。" },
            { id: "dc-ldap", l: "LDAP", ly: "L7", v: "TCP／UDP 389・LDAPS 636", r: "ディレクトリを読むプロトコル。DC の探索（LDAP ping）、GPO の検索、Web アプリからの利用者情報の検索に使う。" },
            {
              id: "dc-gc", l: "グローバルカタログ", t: false, ly: "L7", v: "TCP 3268",
              d: "AD のフォレストの全部のドメインのオブジェクトについて、よく使う属性だけを持つ索引。別ドメインの利用者の検索や、ログオン時のユニバーサルグループの確認に使う。",
              s: [ADTSSRV],
              r: "dc1 はグローバルカタログも兼ね、_gc._tcp の SRV レコードも登録する。",
            },
            {
              id: "dc-group", l: "セキュリティグループ", t: false, ly: "L7", v: "営業部",
              d: "AD で、アクセス権をまとめて与えるための利用者の集まり。権限は人ではなくグループに付けるのが基本。",
              s: [SIDS],
              r: "sato さんは「営業部」グループに入っている。社内 Web の営業メニューはこのグループに許す。",
              rel: ["web-authz"],
            },
            {
              id: "dc-sid", l: "SID", full: "SID（セキュリティ識別子）", t: false, ly: "L7", v: "S-1-5-21-…-1105",
              d: "Windows で利用者やグループを一意に表す番号。ドメインの SID と、アカウントごとの RID をつないで作る。",
              s: [SIDS],
              r: "PAC の中では、名前ではなくこの番号で sato さんと営業部を表す。",
              rel: ["dc-pac"],
            },
            {
              id: "dc-computer", l: "コンピューターアカウント", t: false, ly: "L7", v: "PC021$・WEB1$",
              d: "ドメインに参加した PC やサーバーを表す AD のアカウント。名前の最後に $ が付き、自動で変わるパスワード（鍵）を持つ。",
              s: [SPN],
              r: "Web サーバーの WEB1$ に SPN HTTP/intra.ad.example.jp を登録しておく。サービスチケットは WEB1$ の鍵で暗号化される。",
              rel: ["dc-spnmap", "web-machkey"],
            },
            {
              id: "dc-svcacct", l: "サービスアカウント", t: false, ly: "L7", v: "svc-old（以前の社内 Web 用）",
              d: "サービス（Web アプリやデータベースなど）を動かすために作る、人ではないアカウント。SPN を登録すると、そのサービスのチケットはこのアカウントの鍵で暗号化される。",
              s: [SPN, KTRB],
              r: "SPN が人の目に付かず古いアカウントに残っていると、KDC はそちらの鍵でチケットを作ってしまう。",
            },
            {
              id: "dc-ou", l: "OU", full: "OU（組織単位）", t: false, ly: "L7", v: "OU=那覇支店,DC=ad,DC=example,DC=jp",
              d: "AD の中で利用者や PC を入れる入れ物（フォルダー）。GPO を結び付けたり、管理を任せたりする単位になる。",
              s: [GPOD],
              r: "那覇支店の PC はこの OU に入れ、「支店PC 共通設定」の GPO を結び付けておく。",
              rel: ["pc-gpo"],
            },
            { id: "dc-lockout", l: "アカウントロック", ly: "L7", v: "例：10回失敗で30分", r: "事前認証の失敗が続くとアカウントを止める。オンラインでのパスワードの総当たりを防ぐ。" },
          ],
        },
        {
          id: "dc-dns", l: "DNS サーバー", ly: "L7", v4: "10.10.100.10", v6: "2001:db8:10:100::10",
          r: "社内のドメイン ad.example.jp の名前を答える。DC は自分の SRV レコードを自動で登録する。",
          c: [
            {
              id: "dc-srv", l: "SRV レコード", t: false, ly: "L7", v: "_ldap._tcp.dc._msdcs.ad.example.jp → 0 100 389 dc1.ad.example.jp",
              d: "サービスを提供するサーバーの名前・ポート番号・優先度・重みを引く DNS のレコード。優先度の小さいものから使い、同じ優先度は重みの比で振り分ける。",
              s: [RFC(2782, "DNS SRV レコード"), ADTSSRV],
              r: "DC の Netlogon が、LDAP（389）・Kerberos（88）・パスワード変更（464）・グローバルカタログ（3268）の SRV レコードを登録する。",
              c: [
                {
                  id: "dc-krbsrv", l: "_kerberos._tcp", full: "Kerberos の SRV レコード", t: false, ly: "L7", v: "_kerberos._tcp.ad.example.jp → 0 100 88 dc1.ad.example.jp",
                  d: "Kerberos の KDC の場所を表す SRV レコード。「_kerberos._tcp.レルム」と「_kerberos._udp.レルム」の形で、KDC の名前と 88 番を引ける。",
                  s: [RFC(4120, "Kerberos V5"), ADTSSRV],
                  r: "Windows 以外（Linux の MIT Kerberos など）も、これを引けば AD の KDC を見つけられる。AD は _kerberos._tcp.dc._msdcs の名前も登録する。",
                },
              ],
            },
            {
              id: "dc-ddns", l: "DNS の動的更新", t: false, ly: "L7",
              d: "DNS のレコードを、管理者の手ではなく機器やサービス自身が DNS サーバーに登録・更新する仕組み。AD のゾーンでは、セキュリティで保護された更新だけを許すのがふつう。",
              s: [ADTSSRV, { label: "RFC 2136（DNS の動的更新）", href: "https://www.rfc-editor.org/rfc/rfc2136" }],
              r: "DC の SRV レコードはこれで登録される。ゾーンを作り直したときなどに消えると、DC が見つからなくなる。",
            },
            { id: "dc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "intra.ad.example.jp → 10.10.100.30", r: "社内 Web の名前から IPv4 アドレスを答える。" },
            { id: "dc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "intra.ad.example.jp → 2001:db8:10:100::30", r: "社内 Web の名前から IPv6 アドレスを答える。" },
          ],
        },
        {
          id: "dc-kdc", l: "KDC", full: "KDC（鍵配布センター）", t: false, ly: "L7", v: "TCP／UDP 88",
          d: "Kerberos でチケットを発行するサーバー。認証サービス（AS）とチケット発行サービス（TGS）からなり、すべての利用者とサービスの鍵を持つ。",
          s: [RFC(4120, "Kerberos V5")],
          r: "AD では DC が KDC を兼ねる。チケットを渡すだけで、PC と Web サーバーのやり取りには入らない。",
          c: [
            { id: "dc-realm", l: "レルム", t: false, ly: "L7", v: "AD.EXAMPLE.JP", d: "Kerberos で、1つの KDC が管理する範囲の名前。慣例で大文字のドメイン名にする。", s: [RFC(4120, "Kerberos V5")], r: "AD のドメイン ad.example.jp が、そのまま Kerberos のレルム AD.EXAMPLE.JP になる。" },
            { id: "dc-as", l: "認証サービス（AS）", t: false, ly: "L7", d: "KDC のうち、利用者を確かめて TGT を発行する部分。", s: [RFC(4120, "Kerberos V5")], r: "事前認証の時刻を sato さんの長期鍵で復号できたら、TGT を渡す。" },
            { id: "dc-tgs", l: "チケット発行サービス（TGS）", t: false, ly: "L7", d: "KDC のうち、TGT を確かめてサービスごとのチケットを発行する部分。", s: [RFC(4120, "Kerberos V5")], r: "TGT を krbtgt の鍵で復号して確かめ、SPN の持ち主（WEB1$）の鍵でサービスチケットを作る。" },
            {
              id: "dc-krbtgt", l: "krbtgt アカウント", t: false, ly: "L7", v: "RID 502",
              d: "AD のドメインに必ずある、KDC が使うアカウント。TGT はこのアカウントの鍵で暗号化されるので、KDC だけが TGT を読める。",
              s: [SIDS, RFC(4120, "Kerberos V5")],
              r: "sato さんの TGT を暗号化する鍵。この鍵が盗まれると TGT を偽造されるので、厳重に守る。",
              rel: ["pc-tgt"],
            },
            {
              id: "dc-pac", l: "PAC", t: false, ly: "L7",
              d: "Privilege Attribute Certificate。Windows の KDC がチケットに入れる、利用者の SID と所属グループの一覧。KDC の鍵で署名される。",
              s: [PAC],
              r: "TGT に入れ、サービスチケットにも写す。Web サーバーは DC に聞かずに「営業部の sato さん」と分かる。",
              rel: ["web-token", "dc-group"],
            },
            {
              id: "dc-spnmap", l: "SPN の登録", full: "SPN の登録（setspn）", t: false, ly: "L7", v: "setspn -S HTTP/intra.ad.example.jp WEB1",
              d: "サービスの SPN を、そのサービスを動かすアカウントの servicePrincipalName 属性に書くこと。同じ SPN が2つのアカウントにあってはいけない。",
              s: [SPN, KTRB],
              r: "intra は別名なので自動では登録されない。管理者が WEB1$ に手で登録する。-S は重複がないか確かめてから登録する。",
            },
            {
              id: "dc-kpasswd", l: "kpasswd", full: "Kerberos のパスワード変更（kpasswd）", t: false, ly: "L7", v: "TCP／UDP 464",
              d: "Kerberos で利用者がパスワードを変えるときに使うサービス。KDC と同じサーバーが 464 番で受け付け、_kpasswd の SRV レコードで場所を知らせる。",
              s: [ADTSSRV, { label: "RFC 3244（Windows の Kerberos パスワード変更）", href: "https://www.rfc-editor.org/rfc/rfc3244" }],
              r: "パスワードの期限が切れた日のログオンでは、AS 交換のあとこの 464 番で新しいパスワードを設定する。だからファイアウォールで 464 も通す。",
              rel: ["fw-rule"],
            },
            {
              id: "dc-kpolicy", l: "Kerberos ポリシー", t: false, ly: "L7", v: "TGT 10時間・更新7日・ずれ5分",
              d: "ドメインの GPO で決める Kerberos の設定。チケットの最大の有効期間、更新できる期間、時計のずれの許容などがある。",
              s: [TKTLIFE, SKEW],
              r: "既定の値のまま使う。DC はこの値でチケットの期限を決める。",
            },
          ],
        },
        {
          id: "dc-ntp", l: "NTP サーバー", full: "NTP サーバー（W32Time）", t: false, ly: "L7", v: "UDP 123",
          d: "時刻を配るサーバー。AD では DC が時刻のサーバーになり、ドメインの PC とサーバーは DC に合わせる。",
          s: [W32TIME, RFC(5905, "NTP v4")],
          r: "PC と Web サーバーに時刻を配る。自分は PDC エミュレーターに合わせる。",
          c: [
            {
              id: "dc-pdc", l: "PDCエミュレーター", t: false, ly: "L7", v: "dc1（フォレストのルートドメイン）",
              d: "AD の役割の1つ。フォレストのルートドメインの PDC エミュレーターが時刻の頂点になり、外部の正確な NTP サーバーに合わせる。",
              s: [W32TIME],
              r: "dc1 がこの役割を持ち、外の NTP サーバーに合わせる。ドメインの全部の機器がそこから時刻を受け継ぐ。",
            },
            { id: "dc-stratum", l: "ストラタム", ly: "L7", v: "外の NTP サーバー 1 → dc1 2 → PC 3", r: "正確な時刻源から何段離れているか。社内の機器はみな同じ頂点からたどるので、互いのずれが小さい。" },
          ],
        },
        {
          id: "dc-gpo", l: "グループポリシー", t: false, ly: "L7",
          d: "AD で、PC と利用者の設定を一か所で決めて配る仕組み。設定の情報は AD（どこに付けるか）と SYSVOL（中身のファイル）に分けて置く。",
          s: [GPOD],
          r: "支店の PC に、Edge の自動ログオン先や社内 CA の証明書を配る。",
          c: [
            {
              id: "dc-sysvol", l: "SYSVOL", t: false, ly: "L7", v: "\\\\ad.example.jp\\SYSVOL",
              d: "DC が共有する特別なフォルダー。GPO の設定ファイルやログオンスクリプトを置き、ほかの DC へ複製する。",
              s: [GPOD],
              r: "PC は SMB でここから gpt.ini と設定ファイルを読む。",
            },
            { id: "dc-smb", l: "SMB", ly: "L7", v: "TCP 445", r: "SYSVOL を読むファイル共有のプロトコル。入るときは cifs/dc1.ad.example.jp のサービスチケットを使う。" },
          ],
        },
      ],
    },
    {
      id: "web", l: "社内Web", full: "社内 Web サーバー（web1、intra.ad.example.jp）", zone: "srv", col: 1, row: 1, icon: "world-www", t: "Webサーバ",
      v4: "10.10.100.30", v6: "2001:db8:10:100::30",
      r: "営業の案件管理などの社内 Web システム。IIS の Windows 認証で、Kerberos のチケットを受け取って利用者を確かめる。",
      c: [
        {
          id: "web-iis", l: "IIS", full: "IIS（Internet Information Services）", t: false, ly: "L7",
          d: "Windows Server に入っている Web サーバーのソフト。Windows 認証を使うと、ドメインの利用者をパスワードの入力なしで確かめられる。",
          s: [IISWA],
          r: "intra.ad.example.jp のサイトを動かす。",
          c: [
            {
              id: "web-winauth", l: "Windows 認証", t: false, ly: "L7", v: "プロバイダー：Negotiate → NTLM",
              d: "IIS の認証方式の1つ。Negotiate（Kerberos を優先）と NTLM を使い、ドメインのアカウントで利用者を確かめる。",
              s: [IISWA, KSSO],
              r: "匿名認証は止め、Windows 認証だけを有効にする。Negotiate を先に並べるので、まず Kerberos を求める。",
              c: [
                {
                  id: "web-anon", l: "匿名認証", t: false, ly: "L7", v: "無効",
                  d: "IIS で、認証なしで誰にでもページを返す設定。Windows 認証を使うサイトでは止める。",
                  s: [KSSO],
                  r: "有効のままだと 401 を返さないので、ブラウザはチケットを出さない。",
                },
              ],
            },
            {
              id: "web-kernel", l: "カーネルモード認証", t: false, ly: "L7", v: "useKernelMode=true（既定）",
              d: "IIS の Windows 認証を OS のカーネルの中（HTTP.sys）で行う設定。Kerberos のチケットはサーバーのコンピューターアカウントの鍵で復号する。",
              s: [IISWA],
              r: "アプリケーションプールを別のアカウントで動かしても、SPN は WEB1$ に付けたままでよい。",
            },
          ],
        },
        {
          id: "web-machkey", l: "コンピューターの鍵", full: "WEB1$ の長期鍵", t: false, ly: "L7",
          d: "ドメインに参加したサーバーが DC と共有している、コンピューターアカウントのパスワードから作った鍵。KDC はこの鍵でサービスチケットを暗号化する。",
          s: [RFC(4120, "Kerberos V5"), SPN],
          r: "web1 はこの鍵でサービスチケットを復号し、中のセッション鍵でオーセンティケーターを確かめる。DC に問い合わせる必要はない。",
          rel: ["pc-st", "dc-computer"],
        },
        {
          id: "web-replay", l: "リプレイキャッシュ", t: false, ly: "L7",
          d: "サーバーが、受け取ったオーセンティケーターを許容時間の間だけ覚えておく仕組み。同じものがもう一度来たら、使い回しとして拒む。",
          s: [RFC(4120, "Kerberos V5")],
          r: "時刻のチェック（5分）と合わせて、盗聴した AP-REQ の再送を防ぐ。",
          rel: ["pc-replay"],
        },
        {
          id: "web-token", l: "アクセストークン", full: "アクセストークン（Windows）", t: false, ly: "L7", v: "sato・営業部・Domain Users",
          d: "Windows で、認証された利用者を表す情報。利用者の SID と所属グループの SID が入り、アクセス権の判断に使う。OAuth のアクセストークンとは別物。",
          s: [TOKEN],
          r: "サービスチケットの PAC から作る。Web アプリはこれで「誰か」と「どのグループか」を知る。",
          rel: ["dc-pac"],
        },
        { id: "web-authz", l: "認可", ly: "L7", r: "認証（誰か）のあとで、営業部グループなら案件管理の画面を見せる、と決める。", c: [
          { id: "web-rbac", l: "RBAC", ly: "L7", v: "営業部 → 閲覧・登録", r: "人ではなく役割（AD のグループ）に権限を付ける。異動したらグループを変えるだけでよい。" },
          { id: "web-least", l: "最小権限の原則", ly: "L7", r: "営業部には削除や管理の画面を見せない。必要な分だけを許す。" },
        ] },
        {
          id: "web-ldaps", l: "LDAPS", t: false, ly: "L7", v: "TCP 636",
          d: "LDAP の通信を TLS で暗号化して行う方式。ポート番号は 636。",
          s: [RFC(4513, "LDAP の認証")],
          r: "Web アプリが利用者の表示名や部署名を DC に問い合わせる。グループは PAC で分かるので、認可のために毎回聞くことはない。",
          rel: ["dc-ldap"],
        },
        { id: "web-https", l: "HTTPS", ly: "TLS", v: "TCP 443・証明書 intra.ad.example.jp", r: "社内 CA の証明書で TLS を終端する。Negotiate のヘッダーも TLS の中を流れる。", c: [
          { id: "web-adcs", l: "社内CA", full: "社内 CA（AD CS）", t: false, ly: "TLS", d: "Active Directory 証明書サービス（AD CS）で社内に立てる認証局。社内のサーバーに証明書を発行し、ルート証明書はグループポリシーでドメインの PC に配る。", s: [{ label: "Microsoft Learn「Active Directory Certificate Services overview」", href: "https://learn.microsoft.com/en-us/windows-server/identity/ad-cs/active-directory-certificate-services-overview" }], r: "intra.ad.example.jp の証明書を発行する。PC はルート証明書を GPO で受け取っているので、警告なしで信頼する。", rel: ["pc-cert"] },
        ] },
        {
          id: "web-ntp", l: "時刻同期", full: "時刻同期（Web サーバー）", t: false, ly: "L7", v: "同期先：dc1",
          d: "サーバーの時計を NTP で正しい時刻に合わせ続けること。ドメインのサーバーは DC に合わせる。",
          s: [W32TIME, SKEW],
          r: "web1 の時計が5分を超えてずれると、オーセンティケーターの時刻が古すぎる（新しすぎる）と判断して AP-REQ を拒む。",
          rel: ["pc-skew"],
        },
      ],
    },
  ],

  links: [
    ["pc", "brt"], ["brt", "wan"], ["wan", "hqfw"], ["hqfw", "dc"], ["hqfw", "web"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "PC を支店の LAN につなぐ。DHCP で 10.20.10.21・ゲートウェイ 10.20.10.1 と、DNS サーバーとして東京の DC 10.10.100.10・ドメイン名 ad.example.jp をもらう。", path: ["pc", "brt", "pc"], on: ["pc-dhcp", "pc-dhcpopt", "brt-dhcpd", "pc-ipconf", "pc-addr", "pc-gw", "pc-dnsaddr"] },
    { ip: 6, t: "支店ルーターの RA で、プレフィックス 2001:db8:20:10::/64 と RDNSS（DNS サーバー＝東京の DC）を知り、SLAAC で自分のアドレスを作る。", path: ["brt", "pc"], on: ["brt-ra", "pc-slaac", "pc-rdnss", "pc-addr", "pc-gw", "pc-dnsaddr"] },
    { ip: 4, t: "宛先はみな本社なので、ゲートウェイ 10.20.10.1 の MAC を ARP で調べる。", path: ["pc", "brt", "pc"], on: ["pc-arp", "brt-gw"] },
    { ip: 6, t: "ゲートウェイ fe80::1 の MAC を近隣探索で調べる。", path: ["pc", "brt", "pc"], on: ["pc-ndp", "brt-gw"] },
    { t: "Netlogon の DC ロケーターが、SRV レコード _ldap._tcp.dc._msdcs.ad.example.jp を東京の DC の DNS へ問い合わせる。支店ルーターと閉域網を通り、ファイアウォールが DNS（53）を通す。", path: ["pc", "brt", "wan", "hqfw", "dc"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "128", sport: "50001", dport: "53", "DNS": "SRV? _ldap._tcp.dc._msdcs.ad.example.jp" },
      { seg: ["brt", "wan"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:02", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "127", sport: "50001", dport: "53", "MPLS ラベル": "なし（CE と PE の間はふつうの IP）", note: "支店ルーターが MAC を那覇の PE あてに付け替え、TTL（ホップリミット）を1減らす。NAT はしない。" },
      { seg: ["wan", "hqfw"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:0C", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "125", sport: "50001", dport: "53", "MPLS ラベル": "外し済み（網の中は転送用＋VPN 用の2枚）", note: "那覇の PE がラベル2枚を付けて運び、東京の PE で外した。入口と出口の PE で TTL が1ずつ減る。送信元は社内アドレスのまま。" },
      { seg: ["hqfw", "dc"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:03", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "124", sport: "50001", dport: "53", note: "ファイアウォールが許可ルール（支店→DC の 53 番）に合うので通し、サーバー室へルーティングする。" },
    ], on: ["pc-locator", "pc-srvq", "pc-msdcs", "pc-udphdr", "brt-rtable", "brt-ttl", "wan", "wan-pe", "wan-vrf", "wan-mpls", "wan-mplsvpn", "fw-rule", "dc-dns", "dc-srv"] },
    { t: "DC が SRV レコードで「優先度 0・重み 100・389 番・dc1.ad.example.jp」と答え、A（AAAA）レコードも添える。DC は Kerberos の _kerberos._tcp.ad.example.jp（88 番）なども自分で登録してある。", path: ["dc", "hqfw", "wan", "brt", "pc"], on: ["dc-srv", "dc-krbsrv", "dc-ddns", "dc-gc", "fw-spi", "pc-srvq"] },
    { t: "PC が dc1 に LDAP ping（UDP 389）を送る。dc1 は動いていることと、PC のサイトが Naha であることを返す。那覇に DC はないので、東京の dc1 を覚えて使う。", path: ["pc", "brt", "wan", "hqfw", "dc", "hqfw", "wan", "brt", "pc"], on: ["pc-ldapping", "pc-site", "dc-ldap", "dc-ad", "dc-dir"] },
    { t: "W32Time が dc1 と NTP（UDP 123）で時刻を合わせる。dc1 は PDC エミュレーターとして外の NTP サーバーに合わせている。Kerberos は時計のずれが5分を超えると通らない。", path: ["pc", "brt", "wan", "hqfw", "dc", "hqfw", "wan", "brt", "pc"], on: ["pc-w32time", "pc-ntp", "pc-skew", "dc-ntp", "dc-pdc", "dc-stratum"] },
    { t: "sato さんがパスワードを入れる。PC はまず事前認証なしの AS-REQ（利用者名・レルム・使える暗号・ナンス）を、DC の TCP 88 番へ送る。Windows は UDP より TCP を先に使う。", path: ["pc", "brt", "wan", "hqfw", "dc"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "128", sport: "50002", dport: "88", "Kerberos": "AS-REQ（sato@AD.EXAMPLE.JP、padata なし）" },
      { seg: ["brt", "wan"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:02", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "127", sport: "50002", dport: "88", "Kerberos": "AS-REQ（変わらない）", note: "ルーターを越えて MAC と TTL だけが変わる。Kerberos の中身は端から端まで同じ。" },
      { seg: ["wan", "hqfw"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:0C", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "125", sport: "50002", dport: "88", "Kerberos": "AS-REQ（変わらない）" },
      { seg: ["hqfw", "dc"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:03", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "124", sport: "50002", dport: "88", "Kerberos": "AS-REQ（変わらない）", note: "88 番は TCP と UDP の両方を許可してある。TCP を止めると大きなチケットが届かない。" },
    ], on: ["pc-kerb", "pc-principal", "pc-upn", "pc-asreq", "pc-nonce", "pc-etype", "pc-kport", "pc-tcphdr", "fw-frag", "dc-kdc", "dc-realm"] },
    { t: "KDC は KDC_ERR_PREAUTH_REQUIRED を返す。中の PA-ETYPE-INFO2 に、使う暗号（AES-256、etype 18）とソルト AD.EXAMPLE.JPsato が入っている。", path: ["dc", "hqfw", "wan", "brt", "pc"], on: ["pc-preautherr", "pc-etypeinfo", "pc-etype", "pc-salt", "dc-as"] },
    { t: "PC はパスワードとソルトから PBKDF2（4096回）で長期鍵を作り、その鍵で現在時刻を暗号化して AS-REQ に付け直す（事前認証）。パスワードもハッシュ値も送らない。", path: ["pc", "brt", "wan", "hqfw", "dc"], on: ["pc-preauth", "pc-dict", "pc-longkey", "pc-s2k", "pc-salt", "pc-stretch", "pc-aes", "pc-pth"] },
    { t: "AS は sato さんの鍵で時刻を復号して5分以内と確かめ、本人と判断する。krbtgt の鍵で暗号化した TGT（中に営業部などの PAC）と、sato さんの鍵で暗号化したセッション鍵を AS-REP で返す。", path: ["dc", "hqfw", "wan", "brt", "pc"], on: ["dc-as", "dc-krbtgt", "dc-pac", "dc-sid", "dc-group", "pc-tgt", "pc-tgtsk", "pc-tktlife", "dc-kpolicy", "dc-lockout"] },
    { t: "グループポリシーのため、TGT で ldap/dc1 のチケットをもらい、LDAP（389）に SASL で署名付きのバインドをする。PC の OU に付いた GPO と、そのファイルの場所を検索する。", path: ["pc", "brt", "wan", "hqfw", "dc", "hqfw", "wan", "brt", "pc"], on: ["pc-gp", "pc-ldap", "pc-sasl", "pc-gpo", "dc-ou", "dc-ldap", "dc-gpo"] },
    { t: "cifs/dc1 のチケットで SYSVOL に SMB（445）で入り、gpt.ini の版を見て設定を読む。Edge の AuthServerAllowlist に intra.ad.example.jp が入り、社内 CA の証明書も配られる。", path: ["pc", "brt", "wan", "hqfw", "dc", "hqfw", "wan", "brt", "pc"], on: ["pc-gptini", "pc-allowlist", "dc-sysvol", "dc-smb", "pc-klist"] },
    { t: "ブラウザで https://intra.ad.example.jp/ を開く。DC の DNS で A レコード 10.10.100.30（IPv6 では AAAA レコード）を得る。", path: ["pc", "brt", "wan", "hqfw", "dc", "hqfw", "wan", "brt", "pc"], on: ["pc-browser", "pc-fqdn", "pc-arec", "pc-aaaa", "dc-arec", "dc-aaaa"] },
    { t: "Web サーバーの 443 番へ TCP の接続を作り、TLS で社内 CA の証明書を確かめる。ファイアウォールは支店→Web の 443 番だけを通す。", path: ["pc", "brt", "wan", "hqfw", "web"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "128", sport: "50004", dport: "443", "TCP フラグ": "SYN" },
      { seg: ["brt", "wan"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:02", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "127", sport: "50004", dport: "443", "TCP フラグ": "SYN" },
      { seg: ["wan", "hqfw"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:0C", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "125", sport: "50004", dport: "443", "TCP フラグ": "SYN", note: "閉域網を抜けるまでに PE 2台ぶん TTL が減る。" },
      { seg: ["hqfw", "web"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:03", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "124", sport: "50004", dport: "443", "TCP フラグ": "SYN", note: "ファイアウォールが接続を状態表に記録する。SYN/ACK はこれに合うので戻りも通る。" },
    ], on: ["pc-https", "pc-tls", "pc-cert", "web-adcs", "pc-tcp", "pc-port", "fw-rule", "fw-spi", "web-https"] },
    { t: "GET / を送ると、匿名認証を止めた IIS が 401 と WWW-Authenticate: Negotiate（と NTLM）を返す。", path: ["pc", "brt", "wan", "hqfw", "web", "hqfw", "wan", "brt", "pc"], on: ["pc-negotiate", "pc-401", "pc-wwwauth", "web-iis", "web-winauth", "web-anon"] },
    { t: "Edge は intra.ad.example.jp が許可の一覧にあるので、SPN HTTP/intra.ad.example.jp を組み立て、TGT とオーセンティケーターを付けた TGS-REQ を DC の 88 番へ送る。", path: ["pc", "brt", "wan", "hqfw", "dc"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "128", sport: "50005", dport: "88", "Kerberos": "TGS-REQ（sname HTTP/intra.ad.example.jp、TGT＋オーセンティケーター）" },
      { seg: ["brt", "wan"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:02", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "127", sport: "50005", dport: "88", "Kerberos": "TGS-REQ（変わらない）" },
      { seg: ["wan", "hqfw"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:0C", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "125", sport: "50005", dport: "88", "Kerberos": "TGS-REQ（変わらない）" },
      { seg: ["hqfw", "dc"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:03", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.10", "2001:db8:10:100::10"], ttl: "124", sport: "50005", dport: "88", "Kerberos": "TGS-REQ（変わらない）", note: "宛先は Web サーバーではなく DC。チケットを取りに行く寄り道。" },
    ], on: ["pc-allowlist", "pc-tgsreq", "pc-spn", "pc-authr", "pc-tgtsk", "dc-tgs"] },
    { t: "TGS は TGT を krbtgt の鍵で復号して確かめ、SPN が登録された WEB1$ の鍵でサービスチケット（PAC を写したもの）を作り、新しいセッション鍵と一緒に返す。", path: ["dc", "hqfw", "wan", "brt", "pc"], on: ["dc-tgs", "dc-krbtgt", "dc-spnmap", "dc-computer", "dc-pac", "pc-st", "pc-klist"] },
    { t: "サービスチケットとオーセンティケーターを AP-REQ にし、SPNEGO で包んで Base64 にし、Authorization: Negotiate ヘッダーで GET を送り直す。", path: ["pc", "brt", "wan", "hqfw", "web"], pk: [
      { seg: ["pc", "brt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "128", sport: "50004", dport: "443", "HTTP（TLS の中）": "GET / ＋ Authorization: Negotiate YIIH…（AP-REQ）" },
      { seg: ["brt", "wan"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:02", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "127", sport: "50004", dport: "443", "HTTP（TLS の中）": "暗号化されて途中からは見えない" },
      { seg: ["wan", "hqfw"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:0C", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "125", sport: "50004", dport: "443", "HTTP（TLS の中）": "暗号化されて途中からは見えない" },
      { seg: ["hqfw", "web"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:03", sip: ["10.20.10.21", "2001:db8:20:10::21"], dip: ["10.10.100.30", "2001:db8:10:100::30"], ttl: "124", sport: "50004", dport: "443", "HTTP（TLS の中）": "web1 が TLS を復号して AP-REQ を取り出す", note: "AP-REQ は KDC を通らず、PC から Web サーバーへ直接届く。" },
    ], on: ["pc-apreq", "pc-authr", "pc-spnego", "pc-b64", "pc-authz", "pc-st", "pc-sso"] },
    { t: "IIS はカーネルモードで WEB1$ の鍵でチケットを復号し、オーセンティケーターの時刻（5分以内）とリプレイキャッシュを確かめる。PAC からアクセストークンを作り、営業部なので案件管理の画面を許す。", path: ["web"], on: ["web-kernel", "web-machkey", "web-replay", "web-token", "web-authz", "web-rbac", "web-least", "web-ntp", "dc-pac"] },
    { t: "200 とページを返す。WWW-Authenticate: Negotiate に AP-REP を付けるので、PC もサーバーが本物の web1 だと確かめられる（相互認証）。", path: ["web", "hqfw", "wan", "brt", "pc"], pk: [
      { seg: ["web", "hqfw"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:30", sip: ["10.10.100.30", "2001:db8:10:100::30"], dip: ["10.20.10.21", "2001:db8:20:10::21"], ttl: "128", sport: "443", dport: "50004", "HTTP（TLS の中）": "200 OK ＋ WWW-Authenticate: Negotiate oYG…（AP-REP）" },
      { seg: ["hqfw", "wan"], dmac: "00:00:5E:00:53:0C", smac: "00:00:5E:00:53:04", sip: ["10.10.100.30", "2001:db8:10:100::30"], dip: ["10.20.10.21", "2001:db8:20:10::21"], ttl: "127", sport: "443", dport: "50004", note: "ファイアウォールは状態表にある接続の戻りなので通す。" },
      { seg: ["wan", "brt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:0B", sip: ["10.10.100.30", "2001:db8:10:100::30"], dip: ["10.20.10.21", "2001:db8:20:10::21"], ttl: "125", sport: "443", dport: "50004", note: "帰りも東京の PE でラベルが付き、那覇の PE で外れる。" },
      { seg: ["brt", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: ["10.10.100.30", "2001:db8:10:100::30"], dip: ["10.20.10.21", "2001:db8:20:10::21"], ttl: "124", sport: "443", dport: "50004", "HTTP（TLS の中）": "200 OK（ブラウザが AP-REP を確かめる）" },
    ], on: ["pc-aprep", "pc-wwwauth", "pc-negotiate", "fw-spi", "pc-sso"] },
    { t: "Web アプリは、画面に出す表示名と部署名を LDAPS（636）で DC に問い合わせる。所属グループはもう PAC で分かっているので聞かない。", path: ["web", "hqfw", "dc", "hqfw", "web"], on: ["web-ldaps", "dc-ldap", "dc-dir"] },
    { t: "2回目からは、チケットキャッシュの HTTP/intra のチケットを使い、DC に寄らずに入れる。TGT は10時間で切れる前に自動で更新され、パスワードはもう聞かれない。", path: ["pc", "brt", "wan", "hqfw", "web"], on: ["pc-klist", "pc-tktlife", "pc-sso", "dc-kpolicy"] },
    { t: "URL を https://10.10.100.30/ のように IP アドレスで開くと SPN が作れず、SPNEGO は NTLM のチャレンジレスポンスに落ちる。入れはするが相互認証がなく弱いので、名前で開くようにする。", path: ["pc", "brt", "wan", "hqfw", "web", "hqfw", "wan", "brt", "pc"], on: ["pc-ntlm", "pc-chal", "pc-spnego", "pc-pth", "web-winauth"] },
  ],
  faults: [
    {
      id: "srv-missing", l: "DC の SRV レコードが DNS になく、DC が見つからない",
      after: 4, at: "dc",
      steps: [
        { t: "DNS のゾーンを作り直したとき、DC の SRV レコードが登録し直されていなかった。_ldap._tcp.dc._msdcs.ad.example.jp の問い合わせに、DC の DNS は「その名前はない」（NXDOMAIN）と答える。", path: ["pc", "brt", "wan", "hqfw", "dc", "hqfw", "wan", "brt", "pc"], on: ["pc-srvq", "pc-msdcs", "dc-srv", "dc-ddns", "dc-dns"] },
        { t: "DC ロケーターはサイトの名前や _kerberos の名前でも探すが、どれも見つからない。AS-REQ を送る先がないので、TGT はもらえない。", path: ["pc"], on: ["pc-locator", "pc-site", "pc-asreq", "dc-krbsrv"] },
        { t: "サインイン画面に「現在、ログオン要求を処理できるログオン サーバーはありません」と出る。前にログオンしたことがあればキャッシュされた資格情報で PC には入れるが、KDC が見つからないので社内 Web のサービスチケットも取れない。", path: ["pc"], on: ["pc-cached", "pc-sso", "pc-tgt"] },
      ],
      check: "PC で nltest /dsgetdc:ad.example.jp と nslookup -type=SRV _ldap._tcp.dc._msdcs.ad.example.jp 10.10.100.10 を試す。DC で dcdiag /test:dns を流し、Netlogon を再起動（または nltest /dsregdns）して SRV レコードを登録し直す。",
    },
    {
      id: "spn-wrong-account", l: "SPN が古いサービスアカウントに付いていて、Web サーバーがチケットを復号できない",
      after: 17, at: "web",
      steps: [
        { t: "HTTP/intra.ad.example.jp の SPN が、WEB1$ ではなく以前の社内 Web 用の svc-old に付いたままだった。TGS は SPN の持ち主の svc-old の鍵でサービスチケットを作って返す。", path: ["pc", "brt", "wan", "hqfw", "dc", "hqfw", "wan", "brt", "pc"], on: ["pc-tgsreq", "pc-spn", "dc-spnmap", "dc-svcacct", "dc-tgs", "pc-st"] },
        { t: "PC は気づかずに AP-REQ を送る。web1 は WEB1$ の鍵で復号しようとして失敗し、KRB_AP_ERR_MODIFIED を記録して、もう一度 401 を返す。", path: ["pc", "brt", "wan", "hqfw", "web"], on: ["pc-apreq", "web-machkey", "web-kernel", "web-winauth"] },
        { t: "ブラウザにユーザー名とパスワードを求めるダイアログが何度も出て、最後は「401 - 権限がありません」のページになる。ほかの社員も同じ。", path: ["web", "hqfw", "wan", "brt", "pc"], on: ["pc-401", "pc-negotiate", "pc-sso"] },
      ],
      check: "setspn -Q HTTP/intra.ad.example.jp で SPN がどのアカウントに付いているかを見て、svc-old から外し WEB1$ に付け直す（setspn -D／-S）。web1 のシステムログの Kerberos イベント ID 4（KRB_AP_ERR_MODIFIED）と、PC の klist でチケットを確かめる。",
    },
    {
      id: "web-skew", l: "Web サーバーの時計が5分以上ずれ、AP-REQ を拒まれる",
      after: 19, at: "web",
      steps: [
        { t: "web1 の時刻同期が止まっていて、時計が DC より8分遅れている。PC は正しい時刻で作ったオーセンティケーター入りの AP-REQ を送る。", path: ["pc", "brt", "wan", "hqfw", "web"], on: ["pc-apreq", "pc-authr", "web-ntp"] },
        { t: "web1 はチケットを復号できるが、オーセンティケーターの時刻が自分の時計と5分を超えて違うので、使い回しのおそれがあるとして KRB_AP_ERR_SKEW で拒み、401 を返す。", path: ["web", "hqfw", "wan", "brt", "pc"], on: ["pc-skew", "web-replay", "pc-replay", "pc-401"] },
        { t: "PC へのログオンもファイル共有も平気なのに、社内 Web だけユーザー名とパスワードを求めるダイアログが出て入れない。", path: ["pc"], on: ["pc-sso", "pc-negotiate"] },
      ],
      check: "web1 で w32tm /query /status を見て同期先とずれを確かめ、w32tm /resync /rediscover で合わせ直す。web1 のシステムログに Kerberos のイベント ID 4（KRB_AP_ERR_SKEW）が出ていないかも見る。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（支店の LAN）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "本社あてなので、支店ルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "PC の 00:00:5E:00:53:21。"],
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
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。UDP の大きな Kerberos はここで分かれる。"], ["TTL", 8, "Windows は 128 で送り、ルーター・PE・ファイアウォールを通るたびに1減る。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "PC の 10.20.10.21。閉域網の中でも NAT しない。"], ["宛先IPアドレス", 32, "DC の 10.10.100.10 か Web の 10.10.100.30。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "PC の 2001:db8:20:10::21。"], ["宛先IPアドレス", 128, "DC の 2001:db8:10:100::10 か Web の 2001:db8:10:100::30。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "PC が選んだ番号（例 50002）。"], ["宛先ポート", 16, "Kerberos は 88、LDAP は 389、SMB は 445、HTTPS は 443。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "PC が選んだ番号。"], ["宛先ポート", 16, "DNS は 53、LDAP ping は 389、NTP は 123。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    krb: {
      title: "Kerberos の AS-REQ（TCP 88 で送るとき）", src: [RFC(4120, "Kerberos V5")],
      fields: [
        ["長さ（レコードマーク）", 32, "TCP のときだけ先頭に付く、続くメッセージのバイト数。最上位ビットは 0。"],
        ["pvno", 0, "版の番号。Kerberos V5 なので 5。以下は ASN.1（DER）で符号化され、長さは中身で変わる。"],
        ["msg-type", 0, "メッセージの種類。AS-REQ は 10、TGS-REQ は 12（AP-REQ は 14）。"],
        ["padata", 0, "事前認証のデータ。2回目の AS-REQ では PA-ENC-TIMESTAMP（type 2）、TGS-REQ では TGT とオーセンティケーター（PA-TGS-REQ、type 1）が入る。"],
        ["kdc-options", 32, "チケットへの注文の印。Windows の例は 0x40810010（forwardable・renewable・canonicalize・renewable-ok）。"],
        ["cname", 0, "利用者の名前 sato。"],
        ["realm", 0, "レルム AD.EXAMPLE.JP。"],
        ["sname", 0, "欲しいチケットのサービス名。AS-REQ では krbtgt/AD.EXAMPLE.JP、TGS-REQ では HTTP/intra.ad.example.jp。"],
        ["till", 0, "チケットの期限の希望。KDC は Kerberos ポリシーの上限で切る。"],
        ["nonce", 32, "乱数。応答の暗号化された部分に戻ってきて、古い応答の使い回しを見分ける。"],
        ["etype", 0, "使える暗号の種類を好みの順に並べたもの（18・17 など）。"],
      ],
    },
  },
};
