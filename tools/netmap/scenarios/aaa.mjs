/*
  シナリオ72：那覇の拠点のルーターに管理者が SSH でログインすると、東京の TACACS+ サーバーで認証・認可・記録する

  書き方（build.mjs が common/netmap/aaa.json に変える）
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

  例の値は説明用に予約されたもの（RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、
  RFC 2606 に準じた example.jp）と、私設の 10.0.0.0/8 を使う。拠点と本社は通信事業者の閉域網でつなぐので、
  IPv4 は私設アドレスのまま、NAT はない。
  機器の名前・場所・アドレス・ユーザー名・グループ名は仮の例。ルーターは Cisco IOS XE の機器、
  TACACS+ サーバーは Cisco ISE を例にする。主役は機器の管理者の AAA（SSH の仕組みそのものは ssh.mjs、
  利用者のネットワーク接続の RADIUS は wifi.mjs、AD の Kerberos は kerberos.mjs、設定の自動化は netconf.mjs）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const XE_TAC = { label: "Cisco「Security Configuration Guide, IOS XE 17.9.x（Catalyst 9300）」Configuring TACACS+", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_tacacs_.html" };
const XE_SSH = { label: "Cisco「Security Configuration Guide, IOS XE 17.9.x（Catalyst 9300）」Configuring Secure Shell", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_secure_shell__ssh_.html" };
const XE_LOGIN = { label: "Cisco「User Security Configuration Guide」Cisco IOS Login Enhancements-Login Block", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/sec_usr_cfg/configuration/xe-16/sec-usr-cfg-xe-16-book/sec-login-enhance.html" };
const XE_PRIV = { label: "Cisco「User Security Configuration Guide」Configuring Security with Passwords, Privileges, and Logins", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/sec_usr_cfg/configuration/xe-16/sec-usr-cfg-xe-16-book/sec-cfg-sec-4cli.html" };
const XE_BANNER = { label: "Cisco「System Management Configuration Guide, IOS XE 17.9.x（Catalyst 9300）」Administering the Device（バナー）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sys_mgmt/b_179_sys_mgmt_9300_cg/administering_the_device.html" };
const ISE_AD = { label: "Cisco「Configure ISE 2.0 IOS TACACS+ Authentication and Command Authorization based on AD group membership」", href: "https://www.cisco.com/c/en/us/support/docs/security/identity-services-engine/200208-Configure-ISE-2-0-IOS-TACACS-Authentic.html" };
const ISE_TLS = { label: "Cisco「Configure TACACS+ over TLS 1.3 on an IOS XE Device with ISE」", href: "https://www.cisco.com/c/en/us/support/docs/security-vpn/terminal-access-controller-access-control-system-tacacs-/225097-configure-tacacs-over-tls-1-3-on-an.pdf" };
const NIST_AUTH = { label: "NIST SP 800-63B（認証の要素と認証器）", href: "https://pages.nist.gov/800-63-4/sp800-63b.html" };

export default {
  id: "aaa",
  order: 72,
  title: "那覇の拠点のルーターに管理者が SSH でログインすると、東京の TACACS+ サーバーで認証・認可・記録する",
  lead: "那覇の拠点の管理者の PC から拠点のルーターへ SSH でつなぎ、ルーターが閉域網の向こうの東京の TACACS+ サーバーに問い合わせて、AD のパスワードとワンタイムパスワードで本人を確かめ（認証）、打つコマンドごとに許すかを決め（認可）、だれが何をしたかを記録する（アカウンティング）まで。RADIUS との違い、サーバーに届かないときのローカルの予備、ログインの失敗の制限にも触れる。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "naha", label: "那覇拠点のLAN", place: "okinawa", line: 0 },
    { id: "carrier", label: "閉域網（IP-VPN）", place: "tokyo", line: 0 },
    { id: "dc", label: "東京のデータセンターの管理セグメント", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（拠点は那覇、TACACS+ サーバーと AD は東京） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "拠点のルーターと管理者の PC", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京", sub: "閉域網と TACACS+ サーバー・AD", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網の回線もこの道を通る例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["rt", "wan"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(8907, "TACACS+"), RFC(9887, "TACACS+ over TLS 1.3"), RFC(2865, "RADIUS"), RFC(2866, "RADIUS アカウンティング"),
    RFC(4253, "SSH のトランスポート層"), RFC(4252, "SSH の認証"), RFC(4256, "SSH の keyboard-interactive 認証"),
    RFC(6238, "TOTP"), RFC(4511, "LDAP"), RFC(4120, "Kerberos V5"), RFC(4364, "BGP/MPLS IP VPN"),
    RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"),
    XE_TAC, XE_SSH, XE_LOGIN, XE_PRIV, XE_BANNER, ISE_AD, ISE_TLS, NIST_AUTH,
  ],
  devices: [
    /* ---------------- 那覇拠点のLAN ---------------- */
    {
      id: "pc", l: "管理者のPC", full: "管理者の PC（SSH クライアント）", zone: "naha", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "10.20.10.21", v6: "2001:db8:20:10::21",
      d: "ネットワーク機器の運用担当が使うパソコン。SSH のクライアントのソフトで機器にログインし、CLI でコマンドを打つ。",
      s: [RFC(4253, "SSH のトランスポート層")],
      r: "このシナリオの出発点。運用担当 ops01 が、同じ LAN にある拠点のルーター naha-rt01 へ SSH でつなぐ。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.20.10.21", v6: "2001:db8:20:10::21",
          r: "この PC の住所。ルーターの VTY の access-class と、TACACS+ のログの「どこから入ったか」（rem_addr）にこの値が出る。",
          c: [
            { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.0.0.0/8 の範囲", r: "閉域網の中だけで使うので、私設アドレスのまま東京まで通じる。NAT はない。" },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "ルーターの 10.20.10.1 は同じネットワークなので、ゲートウェイを通さず直接フレームを送る。" },
            { id: "pc-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "ルーターの 2001:db8:20:10::1 は同じ /64 の中なので、直接届ける。" },
            { id: "pc-lla", l: "リンクローカルアドレス", ly: "L3", ip: 6, v: "fe80::21", r: "近隣探索のやり取りに使う、同じ LAN の中だけのアドレス。" },
          ],
        },
        { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "10.20.10.1 → 00:00:5E:00:53:01", r: "SSH の宛先のルーター 10.20.10.1 の MAC アドレスを、ブロードキャストで尋ねて知る。", rel: ["rt-mgmt"] },
        { id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "2001:db8:20:10::1 → 00:00:5E:00:53:01", r: "IPv6 では ARP のかわりに、ICMPv6 の近隣要請と近隣広告でルーターの MAC アドレスを知る。", rel: ["rt-mgmt"] },
        {
          id: "pc-ssh", l: "SSH", ly: "L7", v: "ssh -l ops01 10.20.10.1",
          r: "機器へのログインの通り道を暗号化する。パスワードもワンタイムパスワードも、打ったコマンドも、途中では読めない。",
          rel: ["rt-sshd"],
          c: [
            {
              id: "pc-tcp", l: "TCP", ly: "L4",
              r: "SSH は TCP の上で動く。まず PC とルーターの間で接続を作る。",
              c: [
                { id: "pc-3way", l: "3ウェイハンドシェイク", t: "3 ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK でルーターの 22 番との接続ができる。" },
                { id: "pc-port", l: "ポート番号", ly: "L4", v: "50022 → 22", r: "宛先の 22 番は SSH の決まった番号。PC 側は OS が空いている番号を選ぶ。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
              ],
            },
            { id: "pc-kex", l: "鍵交換", ly: "TLS", r: "盗み見られても大丈夫なように、PC とルーターが同じ鍵の元を作る。ここから先は全部暗号化される。" },
            {
              id: "pc-hostkey", l: "ホスト鍵", ly: "TLS", tc: ["ccna"], v: "naha-rt01 の RSA の公開鍵",
              r: "ルーターが本物の naha-rt01 だと確かめる鍵。初めてつなぐときに指紋を控えの値と見比べる。",
              rel: ["rt-rsa"],
              c: [
                { id: "pc-fp", l: "フィンガープリント", t: false, ly: "TLS", v: "SHA256:…", d: "公開鍵をハッシュ関数にかけた短い値。長い鍵を人の目で見比べやすくしたもの。", s: [RFC(4253, "SSH のトランスポート層")], r: "PC に出た値を、運用の台帳に控えたルーターの値と見比べてから受け入れる。" },
                { id: "pc-mitm", l: "中間者攻撃", ly: "TLS", r: "ホスト鍵を確かめずにつなぐと、偽の機器にパスワードとワンタイムパスワードを渡してしまう。" },
              ],
            },
            {
              id: "pc-userauth", l: "SSHのユーザー認証層", ly: "L7",
              r: "暗号の道の中で、ユーザー名 ops01 を名乗る。パスワードが正しいかを決めるのはルーターではなく、ルーターが問い合わせる TACACS+ サーバー。",
              c: [
                {
                  id: "pc-kbi", l: "keyboard-interactive", t: false, ly: "L7", v: "Password: → OTP:",
                  d: "SSH のユーザー認証の方式の1つ。サーバーが問い（プロンプト）をいくつでも出し、利用者がそれに答える。パスワードのあとにワンタイムパスワードを聞く、といった使い方ができる。",
                  s: [RFC(4256, "SSH の keyboard-interactive 認証")],
                  r: "ルーターは TACACS+ サーバーから届いた問い（Password:、OTP:）を、そのまま PC の画面に出す。",
                  rel: ["tac-status"],
                },
              ],
            },
            {
              id: "pc-encap", l: "カプセル化", ly: "L2",
              r: "SSH → TCP → IP → Ethernet の順に包んで LAN に送り出す。",
              c: [
                { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れるデータの単位。宛先と送信元の MAC アドレスとタイプの欄の後ろに、IP パケットが入る。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "宛先 MAC はルーターの LAN 側 00:00:5E:00:53:01。", c: [{ id: "hdr-eth", hdr: "eth" }] },
                { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く 20 バイト以上の欄。送信元・宛先の IP アドレスや TTL が入る。", s: [RFC(791, "IPv4")], r: "送信元 10.20.10.21、宛先 10.20.10.1。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く 40 バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:20:10::21、宛先 2001:db8:20:10::1。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
          ],
        },
        {
          id: "pc-mfa", l: "多要素認証", ly: "L7",
          r: "AD のパスワード（知っているもの）に、スマホのアプリが作るワンタイムパスワード（持っているもの）を足す。パスワードが漏れても、それだけではログインできない。",
          rel: ["tac-getdata"],
          c: [
            { id: "pc-otp", l: "ワンタイムパスワード", ly: "L7", v: "例：6 けたの数字（30 秒ごとに変わる）", r: "2 つめの問い OTP: に、スマホの認証アプリに出ている数字を打つ。1 回使えば使えなくなる。" },
            {
              id: "pc-factor", l: "認証の3要素", t: false, ly: "L7", v: "知識・所持・生体",
              d: "本人を確かめる手がかりの3つの種類。知っているもの（パスワード）、持っているもの（トークンやスマホ）、本人の特徴（指紋や顔）。違う種類を2つ以上組み合わせると多要素認証になる。",
              s: [NIST_AUTH],
              r: "パスワードを2つ聞いても同じ「知識」なので多要素にはならない。ここでは知識と所持を組み合わせる。",
            },
          ],
        },
        { id: "pc-cli", l: "CLI", ly: "L7", v: "naha-rt01#", r: "ログインが済むと、ルーターのプロンプトが出てコマンドを打てる。打った1行ごとに、ルーターが TACACS+ サーバーへ許可を聞く。", rel: ["rt-cmdauthz"] },
      ],
    },
    {
      id: "rt", l: "拠点のルーター", full: "那覇拠点のルーター（naha-rt01、Cisco IOS XE）", zone: "naha", col: 1, row: 1, icon: "router", t: false,
      v4: "10.20.10.1", v6: "2001:db8:20:10::1",
      d: "拠点の LAN と閉域網をつなぐルーター。管理者のログインを受け付ける SSH のサーバーと、TACACS+ のクライアント（AAA のクライアント）も兼ねる。",
      s: [XE_TAC],
      r: "管理者がログインする相手。自分ではパスワードを持たず、AAA の設定に従って東京の TACACS+ サーバーに問い合わせる。",
      c: [
        {
          id: "rt-mgmt", l: "インバンド管理", ly: "L3", v4: "10.20.10.1", v6: "2001:db8:20:10::1",
          r: "利用者のデータと同じ LAN を通って、ルーターの LAN 側のアドレスに SSH で入る。",
          c: [
            { id: "rt-loop", l: "ループバックインタフェース", ly: "L3", v4: "Loopback0 10.20.255.1", v6: "2001:db8:20:ff::1", r: "TACACS+ の問い合わせの送信元に使う。物理のポートが1つ落ちても変わらないので、サーバーに登録した機器のアドレスと必ず合う。", rel: ["rt-tacsrc", "tac-nad"] },
            { id: "rt-oob", l: "アウトオブバンド管理", ly: "L3", r: "LAN や閉域網が壊れたときのために、コンソールや別回線の管理の道も用意しておく。" },
            {
              id: "rt-mplane", l: "管理プレーン", ly: "L7", r: "SSH・AAA の問い合わせ・ログの送り出しは、ルーター自身あての管理の通信。利用者のパケットの転送（データプレーン）とは別に守る。",
              c: [{ id: "rt-mpp", l: "MPP", ly: "L7", v: "management-interface GigabitEthernet0/0/1 allow ssh", r: "SSH を受け付けるインタフェースを LAN 側に決め、閉域網の側から来た SSH は捨てる。" }],
            },
          ],
        },
        {
          id: "rt-line", l: "ライン", ly: "L7",
          r: "ログインの入口。ネットワーク越しの VTY と、直接ケーブルでつなぐコンソールに、それぞれ認証のやり方を付ける。",
          c: [
            {
              id: "rt-vty", l: "VTY", ly: "L7", v: "line vty 0 4",
              r: "SSH で入ってくる管理者が使う仮想のライン。同時に5人まで入れる。",
              c: [
                {
                  id: "rt-transport", l: "transport input", ly: "L7", v: "transport input ssh",
                  r: "VTY に SSH だけを許す。Telnet で来た接続は受け付けない。",
                  c: [{ id: "rt-telnet", l: "Telnet", ly: "L7", v: "TCP 23", r: "パスワードも打ったコマンドも平文で流れるので、管理のログインには使わない。" }],
                },
                {
                  id: "rt-accessclass", l: "access-class", ly: "L3", v: "access-class MGMT in",
                  r: "ログインしてよい送信元を、運用担当の LAN 10.20.10.0/24 と東京の管理セグメントだけに絞る。",
                  c: [{ id: "rt-acl", l: "ACL", tc: ["ccna"], ly: "L3", v: "ip access-list standard MGMT / permit 10.20.10.0 0.0.0.255", r: "access-class が参照する許可のリスト。IPv6 は ipv6 access-class で別のリストを付ける。" }],
                },
                { id: "rt-loginauth", l: "login authentication", ly: "L7", v: "login authentication VTY-AUTH", r: "VTY に、名前を付けたメソッドリスト VTY-AUTH を付ける。これで VTY のログインは TACACS+ に聞くようになる。", rel: ["rt-mlist"] },
                { id: "rt-exectimeout", l: "exec-timeout", ly: "L7", v: "exec-timeout 10 0", r: "10 分何も打たなければ切る。開きっぱなしの画面を他人に使われないようにする。" },
              ],
            },
            { id: "rt-con", l: "コンソールポート", ly: "L2", v: "line con 0", r: "コンソールには別のメソッドリスト（local だけ）を付けておく。TACACS+ の設定を誤っても、直接つなげば必ず入れる。" },
            {
              id: "rt-showusers", l: "show users", ly: "L7", v: "vty 0 ops01 idle 00:00:05 10.20.10.21",
              r: "今だれがどのラインに、どこから入っているかを見る。",
              c: [{ id: "rt-clearline", l: "clear line", ly: "L7", v: "clear line vty 1", r: "放置されたセッションや、不審なセッションを切る。" }],
            },
          ],
        },
        {
          id: "rt-sshd", l: "SSHサーバー", t: false, ly: "L7", v: "TCP 22",
          d: "SSH のクライアントからの接続を待ち受け、鍵交換と暗号化をして、ログインを受け付ける側の機能。Cisco の機器では RSA の鍵を作ると動き出す。",
          s: [XE_SSH],
          r: "SSH の暗号化はルーターで終わる。ユーザー名とパスワードを受け取ったら、AAA に渡して TACACS+ サーバーに聞かせる。",
          c: [
            { id: "rt-rsa", l: "RSAのキーペア", ly: "TLS", v: "crypto key generate rsa modulus 3072", r: "ルーターのホスト鍵になる。PC はこの公開鍵の指紋で naha-rt01 だと確かめる。" },
            { id: "rt-domain", l: "ip domain name", ly: "L7", v: "ip domain name example.jp", r: "RSA の鍵の名前（naha-rt01.example.jp）に使う。" },
            { id: "rt-hostname", l: "hostname", ly: "L7", v: "hostname naha-rt01", r: "プロンプトと RSA の鍵の名前に出る。TACACS+ の記録にも、どの機器で打ったかとして残る。" },
            { id: "rt-sshv2", l: "ip ssh version 2", ly: "L7", r: "弱い SSHv1 を受け付けず、SSHv2 だけを使う。" },
            { id: "rt-showssh", l: "show ssh", ly: "L7", v: "Version 2.0・ops01", r: "今つながっている SSH のセッションの版・暗号・ユーザー名を見る。" },
            { id: "rt-sshretry", l: "ip ssh time-out と authentication-retries", ly: "L7", v: "ip ssh time-out 60 / authentication-retries 3", r: "1つの接続で間違えてよいのは3回まで。それを超えると SSH の接続を切る。" },
          ],
        },
        {
          id: "rt-aaa", l: "AAA", ly: "L7",
          r: "だれか（認証）・何をしてよいか（認可）・何をしたか（記録）を、別々のメソッドリストで決める。3つとも東京の TACACS+ サーバーに聞く。",
          rel: ["tac-proto"],
          c: [
            { id: "rt-newmodel", l: "aaa new-model", ly: "L7", r: "AAA を有効にする最初の1行。入れた瞬間から、ラインの古い login・password の設定ではなく AAA のメソッドリストが使われる。" },
            {
              id: "rt-authn", l: "認証", tc: ["ccna"], ly: "L7",
              r: "ops01 が本人かを、AD のパスワードとワンタイムパスワードで確かめる。確かめるのは TACACS+ サーバー。",
              c: [
                {
                  id: "rt-authnlogin", l: "aaa authentication login", ly: "L7", v: "aaa authentication login VTY-AUTH group TACPLUS local",
                  r: "VTY のログインは、まず TACACS+ のグループ TACPLUS に聞き、だめならローカルのユーザーで確かめる、という順を決める。",
                  c: [
                    { id: "rt-mlist", l: "メソッドリスト", ly: "L7", v: "VTY-AUTH：group TACPLUS → local", r: "次の方法へ進むのは、サーバーが答えないとき（ERROR）だけ。サーバーが「パスワードが違う」（FAIL）と答えたら、そこで拒否して local は試さない。" },
                    { id: "rt-grouptac", l: "group tacacs+ と group radius", ly: "L7", v: "group TACPLUS", r: "名前を付けたサーバーのグループに聞く書き方。group tacacs+ と書けば登録した全部の TACACS+ サーバーに聞く。" },
                    { id: "rt-local", l: "ローカル認証とサーバー認証", ly: "L7", r: "ふだんはサーバー認証で、ユーザーは AD に1か所でまとめる。ローカルはサーバーに届かないときだけの予備。" },
                  ],
                },
                {
                  id: "rt-username", l: "username", ly: "L7", v: "username breakglass privilege 15 algorithm-type scrypt secret …",
                  r: "ローカルに置く非常用のユーザーは1人だけ。パスワードは金庫に保管し、使ったら必ず変える。",
                  c: [{ id: "rt-type9", l: "タイプ9", ly: "L7", v: "secret 9 $9$…", r: "非常用のパスワードは、戻せない scrypt のハッシュで保存する。" }],
                },
              ],
            },
            {
              id: "rt-authz", l: "認可", tc: ["ccna"], ly: "L7",
              r: "認証が済んだ ops01 に、シェルを開いてよいか、どのコマンドを打ってよいかを決める。",
              c: [
                {
                  id: "rt-authzcmd", l: "aaa authorization", ly: "L7", v: "aaa authorization exec VTY-AUTHZ group TACPLUS local / aaa authorization commands 1・15 VTY-AUTHZ group TACPLUS local / aaa authorization config-commands",
                  r: "exec でログインしたときの特権レベルを、commands でレベル1と15のコマンドの1行ごとの許可を、サーバーに聞く。config-commands で設定モードの中のコマンドも聞く。",
                },
                {
                  id: "rt-priv", l: "特権レベル", ly: "L7", v: "priv-lvl=15",
                  r: "サーバーの答えで、ログインした直後からレベル 15 になる。ただしレベルは0〜15の大まかな区切りなので、細かい制限はコマンドごとの認可でかける。",
                  c: [
                    { id: "rt-userexec", l: "ユーザーEXECモード", ly: "L7", v: "naha-rt01>", r: "レベル1。サーバーがレベルを返さないときはここに入る。" },
                    { id: "rt-privexec", l: "特権EXECモード", ly: "L7", v: "naha-rt01#", r: "レベル15。enable を打たなくても、サーバーの答えでいきなりここに入る。" },
                    { id: "rt-privcmd", l: "privilege exec level", ly: "L7", v: "privilege exec level 7 show running-config", r: "サーバーを使わないときは、コマンドのレベルを付け替えて担当ごとに使えるコマンドを分ける。機器ごとに設定するので手間がかかる。" },
                    { id: "rt-showpriv", l: "show privilege", ly: "L7", v: "Current privilege level is 15", r: "サーバーから受け取ったレベルが効いているかを確かめる。" },
                  ],
                },
                {
                  id: "rt-cmdauthz", l: "コマンドごとの認可", t: false, ly: "L7", v: "cmd=configure cmd-arg=terminal",
                  d: "利用者がコマンドを1行打つたびに、機器がそのコマンドと引数を AAA のサーバーに送り、実行してよいかを聞くこと。TACACS+ では認可の REQUEST と RESPONSE が1回ずつ行き来する。",
                  s: [RFC(8907, "TACACS+"), XE_TAC],
                  r: "show は監視担当にも運用担当にも許し、configure terminal は運用担当（AD のグループ NW-Ops）だけに許す。",
                  rel: ["tac-avpair", "tac-cmdset"],
                },
              ],
            },
            {
              id: "rt-acct", l: "アカウンティング", tc: ["ccna"], ly: "L7",
              r: "ログインの始まりと終わり、打ったコマンドを1行ずつ、TACACS+ サーバーに記録として送る。",
              c: [
                { id: "rt-acctcmd", l: "aaa accounting", ly: "L7", v: "aaa accounting exec VTY-ACCT start-stop group TACPLUS / aaa accounting commands 15 VTY-ACCT stop-only group TACPLUS", r: "exec はログインの始まりと終わりを、commands は打ち終わったレベル15のコマンドを記録する。" },
                {
                  id: "rt-startstop", l: "start-stop と stop-only", t: false, ly: "L7",
                  d: "AAA のアカウンティングで、記録を送るときの決まり。start-stop は始まりと終わりの両方、stop-only は終わったときだけ送る。",
                  s: [XE_TAC],
                  r: "ログインは長さも知りたいので start-stop、コマンドは実行した事実だけ分かればよいので stop-only にする。",
                },
                { id: "rt-syslog", l: "syslog", ly: "L7", v: "%SEC_LOGIN-5-LOGIN_SUCCESS", r: "ルーター自身もログインの成功と失敗を syslog に出す。TACACS+ の記録と突き合わせられる。" },
              ],
            },
            {
              id: "rt-tacsrv", l: "tacacs server と radius server", ly: "L7", v4: "tacacs server TAC1 / address ipv4 10.10.50.5", v6: "tacacs server TAC1 / address ipv6 2001:db8:10:50::5",
              r: "東京の TACACS+ サーバー tac1 のアドレスと共有の鍵を登録する。",
              c: [
                {
                  id: "rt-key", l: "共有の鍵", ly: "L7", v: "key 6 …（AES で保存）",
                  r: "TACACS+ の本体を隠すときの材料になる。ルーターとサーバーで1文字でも違うと、サーバーは中身を読めない。ネットワークには流れない。",
                  rel: ["tac-obf"],
                  c: [{ id: "rt-type6", l: "タイプ6", ly: "L7", r: "鍵はルーターが元の文字のまま使う必要があるのでハッシュにできない。マスターキーで AES に暗号化して保存する。" }],
                },
                { id: "rt-aaagroup", l: "aaa group server", ly: "L7", v: "aaa group server tacacs+ TACPLUS / server name TAC1", r: "サーバーをグループ TACPLUS にまとめる。2台目を足せば、1台目が答えないときに順に聞く。" },
                {
                  id: "rt-tacsrc", l: "ip tacacs source-interface", t: false, ly: "L3", v: "ip tacacs source-interface Loopback0",
                  d: "TACACS+ のサーバーへ送るパケットの送信元のアドレスを、決まったインタフェースのものに固定するコマンド。",
                  s: [XE_TAC],
                  r: "送信元を Loopback0 の 10.20.255.1 に固定する。サーバーは送信元のアドレスで機器を見分けて鍵を選ぶ。",
                },
                { id: "rt-showtac", l: "show tacacs", ly: "L7", r: "サーバーごとの接続・送受信・エラーの数を見る。エラーが増えていれば鍵の違いや経路を疑う。" },
                { id: "rt-showaaa", l: "show aaa servers", ly: "L7", v: "State: current UP", r: "サーバーが UP か DEAD かを見る。DEAD ならメソッドリストの次（local）へ回っている。" },
              ],
            },
          ],
        },
        {
          id: "rt-enable", l: "enable secret", ly: "L7", v: "enable algorithm-type scrypt secret …",
          r: "AAA を使わない昔のやり方では、みんなが同じ enable のパスワードで特権に上がる。だれが打ったかが残らないので、TACACS+ の個人ごとの認可と記録に置き換える。",
          c: [
            { id: "rt-enablepw", l: "enable password", ly: "L7", r: "設定に平文やタイプ7で残る古いコマンド。使わない。" },
            {
              id: "rt-spe", l: "service password-encryption", ly: "L7",
              r: "設定の中の平文のパスワードを見えにくくするだけ。",
              c: [{ id: "rt-type7", l: "タイプ7", ly: "L7", r: "簡単に元に戻せるので、パスワードの保護にはならない。" }],
            },
          ],
        },
        { id: "rt-banner", l: "banner motd", ly: "L7", v: "許可された者以外の利用を禁ず。操作はすべて記録される。", r: "つないだ人に、ログインの前に利用の条件と記録されることを知らせる。不正な利用への警告と、記録を使う根拠になる。" },
        {
          id: "rt-loginblock", l: "login block-for", ly: "L7", v: "login block-for 120 attempts 5 within 60",
          r: "60 秒の間にログインが5回失敗したら、120 秒の間すべてのログインを止める（Quiet-Mode）。パスワードを当てようとする攻撃を遅らせる。",
          c: [
            { id: "rt-brute", l: "総当たり攻撃", ly: "L7", r: "VTY に何度もパスワードを試す攻撃。止める時間が入ると、試せる回数が大きく減る。" },
            { id: "rt-spray", l: "パスワードスプレー", ly: "L7", r: "よくあるパスワードを、たくさんのユーザー名で少しずつ試す攻撃。1人ごとの締め出しにかかりにくいので、機器全体の失敗の数で止める login block-for も効く。" },
            { id: "rt-quiet", l: "login quiet-mode access-class", ly: "L7", v: "login quiet-mode access-class MGMT-QUIET", r: "止めている間も、東京の運用セグメントからだけは入れるようにしておく。自分たちまで締め出されないため。" },
            { id: "rt-delay", l: "login delay", ly: "L7", v: "login delay 2", r: "ログインの試行と試行の間に2秒の待ちを入れる。" },
            { id: "rt-maxfail", l: "aaa local authentication attempts max-fail", ly: "L7", v: "… max-fail 5", r: "ローカルのユーザーが5回続けて失敗したら、そのユーザーを締め出す。非常用のユーザーを守る。" },
            {
              id: "rt-showlogin", l: "show login", t: false, ly: "L7", v: "Router presently in Quiet-Mode",
              d: "ログインの失敗の制限（login block-for）の設定と、今ログインを止めている最中（Quiet-Mode）かどうかを表示するコマンド。",
              s: [XE_LOGIN],
              r: "急に入れなくなったとき、止められている最中かを確かめる。",
            },
          ],
        },
        {
          id: "rt-rtable", l: "ルーティングテーブル", ly: "L3", v4: "10.10.50.0/24 → 閉域網", v6: "2001:db8:10:50::/64 → 閉域網",
          r: "東京の管理セグメントあての問い合わせを、閉域網の側へ送る。",
          c: [{ id: "rt-ttl", l: "TTL", ly: "L3", v: "64（ルーター自身が送り出すので初期値）", r: "TACACS+ のパケットはルーター自身が作るので、TTL は 64 から始まり、閉域網と東京のルーターで減っていく。" }],
        },
      ],
    },

    /* ---------------- 閉域網 ---------------- */
    {
      id: "wan", l: "閉域網", full: "通信事業者の閉域網（IP-VPN）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: "IP-VPN",
      r: "那覇の拠点と東京のデータセンターをつなぐ、インターネットを通らない網。私設アドレスのまま運ぶ。",
      c: [
        { id: "wan-mpls", l: "MPLS", ly: "L3", r: "網の中ではラベルでパケットを運ぶ。出入口のルーターを通るので、TTL はその数だけ減る。" },
      ],
    },

    /* ---------------- 東京のデータセンター ---------------- */
    {
      id: "dcrt", l: "DCのルーター", full: "東京のデータセンターの管理セグメントのルーター", zone: "dc", col: 0, row: 1, icon: "router", t: false,
      v4: "10.10.50.1", v6: "2001:db8:10:50::1",
      d: "データセンターの中の管理セグメント（TACACS+ サーバーや AD を置く区画）の出入口になるルーター。ACL で通してよい通信を絞る。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "閉域網から来た TACACS+ の問い合わせを、管理セグメントの TACACS+ サーバーへ渡す。",
      c: [
        { id: "dcrt-acl", l: "ACL", tc: ["ccna"], ly: "L4", v: "permit tcp 10.20.255.0 0.0.0.255 host 10.10.50.5 eq 49", r: "TACACS+ サーバーの TCP 49 には、拠点のルーターのループバックからだけ届くようにする。" },
        { id: "dcrt-ttl", l: "ホップリミット", t: false, ly: "L3", v: "62 → 61", d: "IPv6 ヘッダーの欄で、IPv4 の TTL にあたる。ルーターを1台通るたびに1減り、0 になると捨てる。", s: [RFC(8200, "IPv6")], r: "このルーターでも TTL（ホップリミット）が1減る。" },
      ],
    },
    {
      id: "tac", l: "TACACS+サーバー", full: "TACACS+ サーバー（tac1.example.jp、Cisco ISE）", zone: "dc", col: 1, row: 1, icon: "user-shield", t: "TACACS+",
      v4: "10.10.50.5", v6: "2001:db8:10:50::5",
      r: "全部の拠点の機器のログインを、ここ1か所で認証・認可・記録する。ユーザーとパスワードは自分では持たず、AD に問い合わせる。",
      c: [
        {
          id: "tac-proto", l: "TACACS+のパケット", ly: "L7",
          r: "12 バイトのヘッダーと本体からなる。認証・認可・アカウンティングで種類（type）を分け、それぞれ別のやり取りになる。",
          c: [
            { id: "tac-port", l: "TACACS+ のポート", t: false, ly: "L4", v: "TCP 49", d: "TACACS+ のサーバーが待ち受ける TCP のポート番号。IANA が 49 番を割り当てている。", s: [RFC(8907, "TACACS+")], r: "TCP なので、届いたかどうかは TCP が確かめる。サーバーが止まっていれば接続の時点で分かる。" },
            { id: "tac-type", l: "パケットの種類", t: false, ly: "L7", v: "0x01 認証・0x02 認可・0x03 アカウンティング", d: "TACACS+ のヘッダーの type の欄。このパケットが認証・認可・アカウンティングのどれのものかを表す。", s: [RFC(8907, "TACACS+")], r: "3つを分けて扱えるので、認証は別の仕組みでして、認可と記録だけ TACACS+ に任せることもできる。" },
            { id: "tac-seq", l: "seq_no", t: false, ly: "L7", v: "1・2・3…", d: "1つのやり取りの中のパケットの通し番号。最初は 1 で、クライアントは奇数、サーバーは偶数を使う。", s: [RFC(8907, "TACACS+")], r: "START が 1、REPLY が 2、CONTINUE が 3 と続く。" },
            { id: "tac-sid", l: "session_id", t: false, ly: "L7", v: "例：0x5A3C19E7", d: "1つのやり取り（認証・認可・記録の1回分）を表す 32 ビットの番号。暗号に使えるほど予測しにくい乱数で作る。", s: [RFC(8907, "TACACS+")], r: "本体を隠すパッドの材料にも入る。コマンドの認可は1行ごとに新しい session_id になる。" },
            {
              id: "tac-obf", l: "本体の難読化", t: false, ly: "L7",
              d: "TACACS+ の本体を、共有の鍵・session_id・版・seq_no から MD5 で作った擬似乱数の列（パッド）と XOR して隠す仕組み。ヘッダーは隠さない。RFC 8907 は、これは暗号化ではなく難読化で、秘匿・改ざん検出として十分ではないと書いている。",
              s: [RFC(8907, "TACACS+")],
              r: "RADIUS と違い、ユーザー名もコマンドも本体全部が隠れる。ただし強くはないので、閉域網の中だけで使い、ACL で相手を絞る。",
              c: [
                { id: "tac-md5", l: "MD5", ly: "L7", r: "パッドを作るハッシュ関数。今では弱いとされる。" },
                { id: "tac-xor", l: "排他的論理和", ly: "L7", r: "本体とパッドを1ビットずつ XOR する。同じパッドでもう一度 XOR すると元に戻る。" },
              ],
            },
            { id: "tac-single", l: "SINGLE_CONNECT", t: false, ly: "L4", v: "flags 0x04", d: "TACACS+ のヘッダーの flags の印の1つ。クライアントとサーバーが合意すれば、1本の TCP 接続の上で、いくつものやり取り（session_id の違うもの）を続けて流せる。", s: [RFC(8907, "TACACS+")], r: "コマンドの認可は1行ごとにやり取りが増えるので、使えば毎回 TCP をつなぎ直す手間が省ける。ここでは使わず、やり取りごとに接続する例にする。" },
            { id: "tac-tls", l: "TACACS+ over TLS", ly: "TLS", v: "TCP 300・TLS 1.3", r: "新しい規格（RFC 9887）では TLS 1.3 で包み、難読化は使わない。対応した機器なら、こちらで本当に暗号化できる。" },
            { id: "hdr-tacacs", hdr: "tacacs" },
          ],
        },
        {
          id: "tac-authen", l: "TACACS+の認証", t: false, ly: "L7",
          d: "TACACS+ で利用者を確かめるやり取り。クライアントが START で始め、サーバーが REPLY で次に要るもの（ユーザー名・パスワード・追加の入力）を求め、クライアントが CONTINUE で答える。最後に PASS か FAIL が返る。",
          s: [RFC(8907, "TACACS+")],
          r: "ルーターが ops01 のログインを START で知らせ、サーバーがパスワードとワンタイムパスワードを順に求める。",
          c: [
            { id: "tac-src", l: "START・REPLY・CONTINUE", ly: "L7", v: "START → REPLY → CONTINUE → … → REPLY（PASS）", r: "サーバーが主導で問いを出すので、聞く中身を増やすのもサーバーの設定だけでできる。" },
            {
              id: "tac-status", l: "認証の答え", t: false, ly: "L7", v: "GETPASS・GETDATA・PASS・FAIL・ERROR",
              d: "TACACS+ の認証の REPLY の status の欄。PASS（通す）、FAIL（拒否）、GETUSER・GETPASS・GETDATA（ユーザー名・パスワード・ほかの入力を求める）、ERROR（サーバーの誤り）などがある。",
              s: [RFC(8907, "TACACS+")],
              r: "GETPASS で Password: を、GETDATA で OTP: を出させ、全部合えば PASS を返す。",
              c: [{ id: "tac-getdata", l: "GETDATA", t: false, ly: "L7", v: "プロンプト「OTP:」", d: "TACACS+ の認証で、サーバーがクライアントに、ユーザー名とパスワードのほかの入力を求める答え。出す問いの文字列もサーバーが送る。", s: [RFC(8907, "TACACS+")], r: "パスワードが合ったあと、ワンタイムパスワードを聞くのに使う。" }],
            },
            { id: "tac-ascii", l: "ASCII ログイン", t: false, ly: "L7", v: "action=LOGIN・authen_type=ASCII", d: "TACACS+ の認証の種類の1つ。利用者が端末で打つ文字（ユーザー名・パスワード）を、サーバーの問いに合わせて1つずつ送るやり方。", s: [RFC(8907, "TACACS+")], r: "VTY のログインはこの種類。START にユーザー名・ポート（tty2）・接続元（rem_addr）を入れる。" },
            { id: "tac-accept", l: "ACCEPT・REJECT・ERROR", ly: "L7", r: "ルーターから見た答えの3種類。ERROR（応答なし）だけがメソッドリストの次へ進む理由になる。", rel: ["rt-mlist"] },
            { id: "tac-remaddr", l: "rem_addr と port", t: false, ly: "L7", v4: "port=tty2 rem_addr=10.20.10.21", v6: "port=tty2 rem_addr=2001:db8:20:10::21", d: "TACACS+ の START や認可の REQUEST に入れる欄。利用者が機器のどの入口（ライン）から、どのアドレスから入ってきたかを表す。", s: [RFC(8907, "TACACS+")], r: "「この PC からの VTY だけ許す」といった条件や、記録の「どこから」に使う。" },
          ],
        },
        {
          id: "tac-author", l: "TACACS+の認可", t: false, ly: "L7",
          d: "TACACS+ で、認証の済んだ利用者に何を許すかを聞くやり取り。クライアントが REQUEST に引数を並べて送り、サーバーが RESPONSE で PASS_ADD・PASS_REPL・FAIL などを返す。1回の認可は1往復。",
          s: [RFC(8907, "TACACS+")],
          r: "ログインのときはシェルの開始と特権レベルを、コマンドを打つたびにそのコマンドを許すかを聞かれる。",
          c: [
            { id: "tac-avpair", l: "認可の引数", t: false, ly: "L7", v: "service=shell cmd=configure cmd-arg=terminal cmd-arg=<cr>", d: "TACACS+ の認可でやり取りする「名前=値」の組。service は必ず入れ、シェルのコマンドなら cmd にコマンドの名前、cmd-arg に引数を順に入れる。", s: [RFC(8907, "TACACS+")], r: "ログインのときは cmd= が空で「シェルを開いてよいか」、コマンドのときは cmd に名前が入る。" },
            { id: "tac-passadd", l: "PASS_ADD と FAIL", t: false, ly: "L7", v: "PASS_ADD priv-lvl=15", d: "TACACS+ の認可の答え。PASS_ADD は許可して引数を足す、PASS_REPL は許可して引数を置き換える、FAIL は拒否、ERROR はサーバーの誤り。", s: [RFC(8907, "TACACS+")], r: "ログインのときは PASS_ADD に priv-lvl=15 を付けて返し、ルーターはその特権レベルにする。" },
            { id: "tac-privlvl", l: "priv_lvl", t: false, ly: "L7", v: "1（ログインの前）→ 15", d: "TACACS+ のパケットに入る、利用者の今の特権レベルの欄。0〜15 で、1 がユーザー、15 が最高。", s: [RFC(8907, "TACACS+")], r: "ルーターが今どのレベルで動いているかをサーバーに伝える。" },
            { id: "tac-cmdset", l: "コマンドセット", t: false, ly: "L7", v: "NW-Ops：全部許可／NW-Monitor：show だけ許可", d: "Cisco ISE で、機器の管理者に許す・拒むコマンドを並べた一覧。認可の方針で AD のグループなどの条件と結び付ける。", s: [ISE_AD], r: "AD のグループ NW-Ops には全部を、NW-Monitor には show だけを許す。" },
            { id: "tac-shellprof", l: "シェルプロファイル", t: false, ly: "L7", v: "既定の特権レベル 15", d: "Cisco ISE で、TACACS+ のシェルのログインに返す属性（既定の特権レベル・最大の特権レベル・タイムアウトなど）をまとめたもの。", s: [ISE_AD], r: "ログインのときの PASS_ADD に入れる priv-lvl=15 を決める。" },
            { id: "tac-least", l: "最小権限の原則", ly: "L7", r: "監視担当には設定を変えるコマンドを渡さない。必要な人に必要なコマンドだけを許す。" },
          ],
        },
        {
          id: "tac-acct", l: "TACACS+のアカウンティング", t: false, ly: "L7",
          d: "TACACS+ で、利用者が何をしたかの記録をクライアントからサーバーへ送るやり取り。REQUEST に START・STOP・WATCHDOG の印と、task_id・時刻・コマンドなどの引数を入れ、サーバーが REPLY で受け取ったと返す。",
          s: [RFC(8907, "TACACS+")],
          r: "ログインの始まりと終わり、打ったコマンドを1行ずつ受け取り、だれが・いつ・どこから・何をしたかの記録にする。",
          c: [
            { id: "tac-acctflag", l: "START・STOP・WATCHDOG", t: false, ly: "L7", d: "TACACS+ のアカウンティングの印。START は始まり、STOP は終わり、WATCHDOG は続いている最中の途中経過を表す。", s: [RFC(8907, "TACACS+")], r: "ログインは START と STOP、コマンドは STOP だけで届く。" },
            { id: "tac-taskid", l: "task_id", t: false, ly: "L7", v: "task_id=101", d: "TACACS+ のアカウンティングの引数で、同じできごとの START と STOP を結び付ける番号。start_time・stop_time・elapsed_time と一緒に送る。", s: [RFC(8907, "TACACS+")], r: "ログインの START と STOP に同じ番号が入り、何分ログインしていたかが分かる。" },
            { id: "tac-siem", l: "SIEM", ly: "L7", r: "記録を SIEM にも送り、深夜の設定変更や、失敗の続くログインを知らせる。" },
          ],
        },
        { id: "tac-nad", l: "ネットワーク機器の登録", t: false, ly: "L7", v4: "naha-rt01 10.20.255.1・鍵", v6: "naha-rt01 2001:db8:20:ff::1・鍵", d: "AAA のサーバーに、問い合わせてくる機器（クライアント）のアドレスと共有の鍵を登録しておくこと。登録のない機器や鍵の違う機器からの問い合わせには答えない。", s: [ISE_AD], r: "ルーターのループバックのアドレスで登録する。送信元が違うと「知らない機器」として捨てられる。" },
        { id: "tac-ise", l: "Cisco ISE", ly: "L7", r: "TACACS+ のサーバーとして動かす製品の例。同じ製品で RADIUS のサーバーも兼ねられる。" },
        {
          id: "tac-radius", l: "RADIUS", ly: "L7",
          r: "同じ AAA のプロトコルだが、利用者のネットワークへの接続（802.1X・無線・VPN）の認証に向く。機器の管理者のログインには TACACS+ を使う。",
          c: [
            { id: "tac-cmp", l: "RADIUS と TACACS+", ly: "L4", v: "UDP 1812・1813 ／ TCP 49", r: "RADIUS は UDP で、届かなければ自分で送り直す。TACACS+ は TCP で、つながらなければすぐ分かる。" },
            { id: "tac-radpw", l: "User-Password", ly: "L7", r: "RADIUS が隠すのはパスワードの属性だけ。ユーザー名やほかの属性は平文で流れる。" },
            { id: "tac-accessacc", l: "Access-Accept", ly: "L7", r: "RADIUS では認証の結果に認可の属性（特権レベルなど）もまとめて入れて返す。コマンドを1行ずつ聞くやり取りはない。" },
            { id: "tac-acctreq", l: "Accounting-Request", ly: "L7", r: "RADIUS のアカウンティングは UDP 1813 で送る（RFC 2866）。" },
            { id: "tac-dot1x", l: "802.1X", ly: "L2", r: "ポートや無線につなぐ利用者の認証。こちらは RADIUS の受け持ちで、EAP を運べる。" },
            { id: "tac-nas", l: "NAS", tc: ["ccna"], ly: "L7", r: "RADIUS から見たクライアントの呼び名。このシナリオのルーターも、RADIUS で問い合わせれば NAS と呼ばれる。" },
          ],
        },
      ],
    },
    {
      id: "ad", l: "AD", full: "ドメインコントローラー（dc1.ad.example.jp、Active Directory）", zone: "dc", col: 2, row: 1, icon: "id-badge-2", t: "Active Directory",
      v4: "10.10.50.10", v6: "2001:db8:10:50::10",
      r: "社員のアカウントとパスワード、所属するグループをまとめて持つ。TACACS+ サーバーはここに問い合わせて、本人とグループを確かめる。",
      c: [
        { id: "ad-ext", l: "外部IDストア", t: false, ly: "L7", d: "AAA のサーバーが、自分の中ではなく外にあるディレクトリ（AD や LDAP）のユーザーとグループを使って確かめるときの、その外のディレクトリ。", s: [ISE_AD], r: "ISE は AD に参加し、ユーザーを自分では持たない。退職者を AD で止めれば、全部の機器に入れなくなる。" },
        { id: "ad-group", l: "ADのグループ", t: false, ly: "L7", v: "NW-Ops・NW-Monitor", d: "AD でユーザーをまとめる入れ物。権限をユーザー1人ずつでなくグループに付け、人の出入りはグループのメンバーの出し入れで済ませる。", s: [ISE_AD], r: "ops01 は NW-Ops、mon01 は NW-Monitor に入っている。ISE はこの所属でコマンドセットを選ぶ。" },
        { id: "ad-ldap", l: "LDAP", ly: "L7", r: "ISE はユーザーの検索やグループの所属の取得に、AD のディレクトリを使う。" },
        { id: "ad-kerb", l: "Kerberos認証", ly: "L7", r: "AD がパスワードを確かめる仕組みの中心。ISE は AD の一員として問い合わせ、パスワードそのものは保存しない。" },
        { id: "ad-pwpolicy", l: "パスワードの方針", ly: "L7", r: "長さや使い回しの禁止は AD の方針で1か所で決まる。機器ごとのローカルのパスワードではばらつく。" },
        { id: "ad-dc", l: "ドメインコントローラ", ly: "L7", r: "AD の情報を持って認証に答えるサーバー。2台以上置いて、1台が止まっても答えられるようにする。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "wan"], ["wan", "dcrt"], ["dcrt", "tac"], ["dcrt", "ad"], ["tac", "ad"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "運用担当 ops01 が PC で ssh -l ops01 10.20.10.1 と打つ。ルーターは同じ /24 の中なので、ARP でルーターの MAC アドレスを尋ねる。", path: ["pc", "rt", "pc"], on: ["pc-ssh", "pc-addr", "pc-mask", "pc-arp", "pc-private", "rt-mgmt"] },
    { ip: 6, t: "運用担当 ops01 が PC で ssh -l ops01 2001:db8:20:10::1 と打つ。同じ /64 の中なので、近隣要請でルーターの MAC アドレスを尋ね、近隣広告で答えをもらう。", path: ["pc", "rt", "pc"], on: ["pc-ssh", "pc-addr", "pc-prefix", "pc-lla", "pc-ndp", "rt-mgmt"] },
    { ip: 4, t: "ルーターの TCP 22 へ SYN を送る。同じ LAN の中なのでルーターを越えず、宛先はルーター自身。VTY の access-class が送信元 10.20.10.21 を許し、接続ができる。", path: ["pc", "rt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.20.10.21", dip: "10.20.10.1", ttl: "64", sport: "50022", dport: "22", note: "宛先はルーター自身（管理プレーン）。ルーターを越えないので TTL も減らない。" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "pc-encap", "pc-frame", "pc-ip4hdr", "rt-vty", "rt-accessclass", "rt-acl", "rt-mplane", "rt-mpp"] },
    { ip: 6, t: "ルーターの TCP 22 へ IPv6 で SYN を送る。VTY の ipv6 access-class が送信元 2001:db8:20:10::21 を許し、接続ができる。", path: ["pc", "rt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:20:10::21", dip: "2001:db8:20:10::1", ttl: "64", sport: "50022", dport: "22", note: "MAC アドレスは近隣探索で調べたもの。宛先はルーター自身。" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "pc-encap", "pc-frame", "pc-ip6hdr", "rt-vty", "rt-accessclass", "rt-acl", "rt-mplane"] },
    { t: "VTY は transport input ssh なので SSH だけを受け付ける（Telnet なら断る）。SSHv2 の鍵交換のあと、PC はルーターのホスト鍵（RSA）の指紋を控えと見比べて受け入れる。ここから先は暗号化される。", path: ["pc", "rt", "pc"], on: ["rt-transport", "rt-telnet", "rt-sshd", "rt-sshv2", "rt-rsa", "rt-domain", "pc-kex", "pc-hostkey", "pc-fp", "pc-mitm", "rt-hostname", "rt-showssh"] },
    { t: "ルーターが banner motd で「許可された者以外の利用を禁ず。操作はすべて記録される」と見せる。PC はユーザー名 ops01 を名乗り、keyboard-interactive で認証を始める。", path: ["rt", "pc", "rt"], on: ["rt-banner", "pc-userauth", "pc-kbi"] },
    { ip: 4, t: "aaa new-model の入ったルーターは、VTY に付けたメソッドリスト VTY-AUTH の1つめ group TACPLUS を使う。Loopback0 の 10.20.255.1 から、東京の tac1 の TCP 49 へ新しい接続を作る。", path: ["rt", "wan", "dcrt", "tac"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.20.10.21", dip: "10.20.10.1", ttl: "64", sport: "50022", dport: "22", "SSH": "ユーザー名 ops01（暗号化）" },
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: "10.20.255.1", dip: "10.10.50.5", ttl: "64", sport: "41049", dport: "49", note: "SSH はルーターで終わる。ルーターが TACACS+ のクライアントになり、ループバックのアドレスから別の TCP 接続を作るので、IP もポートも全部変わる。" },
      { seg: ["wan", "dcrt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:E2", sip: "10.20.255.1", dip: "10.10.50.5", ttl: "62", sport: "41049", dport: "49", note: "閉域網の中はラベルで運ばれ、出入口のルーターの数だけ TTL が減る（ここでは2つ）。NAT はない。" },
      { seg: ["dcrt", "tac"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:12", sip: "10.20.255.1", dip: "10.10.50.5", ttl: "61", sport: "41049", dport: "49", note: "DC のルーターで MAC が付け替わり TTL が1減る。ACL は拠点のループバックから TCP 49 だけを通す。" },
    ], on: ["rt-aaa", "rt-newmodel", "rt-loginauth", "rt-authnlogin", "rt-mlist", "rt-grouptac", "rt-aaagroup", "rt-tacsrv", "rt-tacsrc", "rt-loop", "rt-rtable", "rt-ttl", "wan-mpls", "dcrt-acl", "tac-port"] },
    { ip: 6, t: "メソッドリスト VTY-AUTH の1つめ group TACPLUS を使う。Loopback0 の 2001:db8:20:ff::1 から、tac1 の 2001:db8:10:50::5 の TCP 49 へ新しい接続を作る。", path: ["rt", "wan", "dcrt", "tac"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:20:10::21", dip: "2001:db8:20:10::1", ttl: "64", sport: "50022", dport: "22", "SSH": "ユーザー名 ops01（暗号化）" },
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: "2001:db8:20:ff::1", dip: "2001:db8:10:50::5", ttl: "64", sport: "41049", dport: "49", note: "SSH はルーターで終わり、ルーターが別の TCP 接続を作る。IP もポートも全部変わる。" },
      { seg: ["wan", "dcrt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:E2", sip: "2001:db8:20:ff::1", dip: "2001:db8:10:50::5", ttl: "62", sport: "41049", dport: "49", note: "閉域網の出入口のルーターの数だけホップリミットが減る（ここでは2つ）。" },
      { seg: ["dcrt", "tac"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:12", sip: "2001:db8:20:ff::1", dip: "2001:db8:10:50::5", ttl: "61", sport: "41049", dport: "49", note: "DC のルーターで MAC が付け替わり、ホップリミットが1減る。" },
    ], on: ["rt-aaa", "rt-newmodel", "rt-loginauth", "rt-authnlogin", "rt-mlist", "rt-grouptac", "rt-aaagroup", "rt-tacsrv", "rt-tacsrc", "rt-loop", "rt-rtable", "rt-ttl", "wan-mpls", "dcrt-acl", "dcrt-ttl", "tac-port"] },
    { t: "TACACS+ の認証の START（type 0x01、seq_no 1）を送る。LOGIN・ASCII・user=ops01・port=tty2・rem_addr を入れた本体を、共有の鍵から作ったパッドと XOR して隠す。サーバーは登録した機器のアドレスで鍵を選んで読み、REPLY（GETPASS、seq_no 2）を返す。", path: ["rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: ["10.20.255.1", "2001:db8:20:ff::1"], dip: ["10.10.50.5", "2001:db8:10:50::5"], ttl: "64", sport: "41049", dport: "49", "type": "0x01（認証）", "seq_no": "1", "session_id": "0x5A3C19E7", "本体": "START（隠されていて途中では読めない）" },
      { seg: ["dcrt", "tac"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:12", sip: ["10.20.255.1", "2001:db8:20:ff::1"], dip: ["10.10.50.5", "2001:db8:10:50::5"], ttl: "61", sport: "41049", dport: "49", "type": "0x01（認証）", "seq_no": "1", "session_id": "0x5A3C19E7", "本体": ["LOGIN・ASCII・user=ops01・port=tty2・rem_addr=10.20.10.21", "LOGIN・ASCII・user=ops01・port=tty2・rem_addr=2001:db8:20:10::21"], note: "サーバーが共有の鍵で同じパッドを作り、XOR して本体を戻す。ヘッダー（type・seq_no・session_id）はもともと隠れていない。" },
    ], on: ["tac-proto", "tac-type", "tac-seq", "tac-sid", "tac-obf", "tac-md5", "tac-xor", "rt-key", "rt-type6", "tac-authen", "tac-src", "tac-ascii", "tac-remaddr", "tac-privlvl", "tac-nad", "tac-ise"] },
    { t: "ルーターは届いた問い Password: を SSH で PC に出す。ops01 が AD のパスワードを打ち、ルーターが CONTINUE（seq_no 3）で送る。ISE は外部 ID ストアの AD に問い合わせ、パスワードが正しいかと、所属する AD のグループを確かめる。", path: ["pc", "rt", "wan", "dcrt", "tac", "ad", "tac"], on: ["tac-status", "pc-kbi", "ad-ext", "ad-group", "ad-ldap", "ad-kerb", "ad-dc", "ad-pwpolicy", "rt-local"] },
    { t: "パスワードが合ったので、ISE は REPLY（GETDATA、プロンプト OTP:）で2つめの要素を求める。ops01 がスマホのアプリの6けたを打ち、CONTINUE（seq_no 5）で送る。合っていたので REPLY（PASS、seq_no 6）が返り、認証が済む。", path: ["tac", "dcrt", "wan", "rt", "pc", "rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt"], on: ["tac-getdata", "pc-mfa", "pc-otp", "pc-factor", "tac-status", "tac-accept", "rt-authn"] },
    { t: "次は認可。aaa authorization exec で、REQUEST（type 0x02）に service=shell cmd=（空）を入れて送る。ISE はシェルプロファイルから PASS_ADD priv-lvl=15 を返し、ops01 は enable を打たずに naha-rt01# に入る。", path: ["rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt", "pc"], on: ["rt-authz", "rt-authzcmd", "tac-author", "tac-avpair", "tac-passadd", "tac-shellprof", "rt-priv", "rt-privexec", "rt-userexec", "rt-showpriv", "pc-cli", "rt-enable"] },
    { t: "aaa accounting exec start-stop で、アカウンティングの REQUEST（type 0x03、START、task_id=101、start_time）を送る。ISE は記録して REPLY（SUCCESS）を返す。ルーターも syslog にログインの成功を出す。", path: ["rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt"], on: ["rt-acct", "rt-acctcmd", "rt-startstop", "tac-acct", "tac-acctflag", "tac-taskid", "rt-syslog", "rt-showusers", "tac-single"] },
    { t: "ops01 が show running-config と打つ。ルーターは実行の前に認可の REQUEST（cmd=show cmd-arg=running-config cmd-arg=<cr>）を送る。コマンドセットが show を許すので PASS_ADD が返り、結果を表示する。打ち終わると STOP の記録を送る。", path: ["pc", "rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt", "pc"], on: ["pc-cli", "rt-cmdauthz", "tac-avpair", "tac-cmdset", "tac-passadd", "tac-acctflag"] },
    { t: "ops01 が configure terminal と打つ。認可の REQUEST に cmd=configure cmd-arg=terminal を入れて送る。ISE は ops01 が NW-Ops なので許す。設定モードの中の1行ごとも config-commands で聞かれ、実行したコマンドは stop-only で全部記録される。", path: ["pc", "rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt", "pc"], pk: [
      { seg: ["rt", "wan"], dmac: "00:00:5E:00:53:E1", smac: "00:00:5E:00:53:02", sip: ["10.20.255.1", "2001:db8:20:ff::1"], dip: ["10.10.50.5", "2001:db8:10:50::5"], ttl: "64", sport: "41050", dport: "49", "type": "0x02（認可）", "seq_no": "1", "session_id": "0x1D77A402", "本体": "REQUEST（隠されていて途中では読めない）", note: "コマンドの認可は1行ごとに新しいやり取りなので、session_id も新しくなり、seq_no は 1 から始まる。" },
      { seg: ["dcrt", "tac"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:12", sip: ["10.20.255.1", "2001:db8:20:ff::1"], dip: ["10.10.50.5", "2001:db8:10:50::5"], ttl: "61", sport: "41050", dport: "49", "type": "0x02（認可）", "seq_no": "1", "session_id": "0x1D77A402", "本体": "service=shell cmd=configure cmd-arg=terminal cmd-arg=<cr>・user=ops01・priv_lvl=15", note: "サーバーで本体を戻すと、だれがどのコマンドを打とうとしたかが分かる。答えは RESPONSE（PASS_ADD、seq_no 2）。" },
    ], on: ["rt-cmdauthz", "rt-authzcmd", "tac-avpair", "tac-cmdset", "tac-passadd", "ad-group", "rt-acctcmd", "rt-startstop"] },
    { t: "比べると、監視担当 mon01（NW-Monitor）が同じ configure terminal を打った場合、コマンドセットは show しか許さないので ISE は FAIL を返す。ルーターは「Command authorization failed.」と出して実行しない。", path: ["rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt"], on: ["rt-cmdauthz", "tac-cmdset", "tac-least", "ad-group", "rt-priv", "rt-privcmd"] },
    { t: "ops01 が exit で抜ける。ルーターは同じ task_id=101 で STOP（stop_time・elapsed_time）を送る。ISE には、だれが・いつ・どこから・何分・どのコマンドを打ったかが残り、SIEM にも送られる。", path: ["pc", "rt", "wan", "dcrt", "tac"], on: ["tac-acct", "tac-acctflag", "tac-taskid", "tac-siem", "rt-acct", "rt-exectimeout", "rt-clearline"] },
    { t: "同じ問い合わせを RADIUS でやると、UDP 1812 の Access-Request 1つにユーザー名とパスワードを入れ、隠すのは User-Password だけ。Access-Accept に特権レベルもまとめて返り、コマンドを1行ずつ聞くことはできない。記録は UDP 1813。RADIUS は 802.1X などの利用者の接続向き。", path: ["rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt"], on: ["tac-radius", "tac-cmp", "tac-radpw", "tac-accessacc", "tac-acctreq", "tac-dot1x", "tac-nas", "tac-tls"] },
    { t: "AAA を使わない昔のやり方なら、line vty の password と全員共通の enable secret で入る。だれが打ったかが残らず、機器ごとにパスワードを変える手間もかかる。ここでは非常用の username とコンソールだけをローカルに残す。", path: ["rt"], on: ["rt-enable", "rt-enablepw", "rt-spe", "rt-type7", "rt-username", "rt-type9", "rt-con", "rt-oob", "rt-line", "rt-sshretry"] },
    { t: "ルーターには login block-for 120 attempts 5 within 60 も入れてある。60 秒で5回失敗すると 120 秒すべてのログインを止め、quiet-mode access-class で許した運用セグメントからだけ入れる。総当たり攻撃を遅らせる。", path: ["rt"], on: ["rt-loginblock", "rt-brute", "rt-spray", "rt-quiet", "rt-delay", "rt-maxfail", "rt-showlogin"] },
  ],
  faults: [
    {
      id: "tac-down", l: "TACACS+ サーバーに届かない（ローカルの予備に切り替わる）",
      after: 6,
      at: "tac",
      steps: [
        { t: "ルーターが tac1 の TCP 49 へ SYN を送るが、ISE のサービスが止まっていて答えがない。ルーターはタイムアウト（初期値 5 秒）まで待ち、サーバーを DEAD とみなす。", path: ["rt", "wan", "dcrt", "tac"], on: ["rt-grouptac", "rt-aaagroup", "tac-port", "rt-showaaa", "rt-showtac"] },
        { t: "答えがないのは ERROR なので、メソッドリスト VTY-AUTH の次の local へ進む。ops01 は AD のユーザーでローカルにはいないので、AD のパスワードを打っても通らない。", path: ["rt"], on: ["rt-mlist", "tac-accept", "rt-local", "rt-username"] },
        { t: "ops01 には数秒待たされたあと「% Authentication failed」と出る。金庫から非常用の breakglass のパスワードを出せば入れるが、ISE に記録は残らず、ルーターの syslog だけが手がかりになる。", path: ["rt", "pc"], on: ["rt-username", "rt-type9", "rt-syslog", "pc-kbi"] },
      ],
      check: "ルーターで show aaa servers と show tacacs を見て DEAD か、接続の失敗が増えていないかを確かめる。telnet 10.10.50.5 49 /source-interface Loopback0 で TCP 49 まで届くか、test aaa group TACPLUS ops01 （パスワード） new-code でサーバーが答えるかを試す。",
    },
    {
      id: "quiet-mode", l: "ログインの失敗が続き、Quiet-Mode でだれも入れない",
      after: 2,
      at: "rt",
      steps: [
        { t: "直前の1分の間に、古いパスワードのまま動いていた監視のスクリプトが naha-rt01 へ5回ログインに失敗していた。login block-for の条件に当たり、ルーターは 120 秒の Quiet-Mode に入る。", path: ["pc", "rt"], on: ["rt-loginblock", "rt-brute", "rt-syslog"] },
        { t: "ops01 の SSH の接続が来るが、Quiet-Mode の間は quiet-mode access-class で許した東京の運用セグメントからしか受け付けない。拠点の LAN の PC からの接続は断られる。", path: ["pc", "rt"], on: ["rt-quiet", "rt-vty", "rt-accessclass", "pc-tcp"] },
        { t: "PC には「Connection refused」や「Connection closed by remote host」と出て、パスワードを聞かれもしない。2分待つと入れるようになるが、スクリプトが失敗を続けると何度でも止まる。", path: ["pc"], on: ["pc-ssh", "rt-showlogin"] },
      ],
      check: "許した運用セグメントかコンソールから入り、show login で「presently in Quiet-Mode」か、syslog に QUIET_MODE_ON が出ていないかを見る。ISE の記録で失敗の送信元とユーザー名を調べ、古いパスワードのスクリプトを直す。",
    },
    {
      id: "cmd-authz-fail", l: "AD のグループの付け忘れで configure terminal が拒否される",
      after: 14,
      at: "tac",
      steps: [
        { t: "ops01 は先週の異動で、AD のグループ NW-Ops から外され、新しい部署のグループへの登録が漏れていた。認証は AD のパスワードと OTP で通り、show も NW-Monitor 相当の既定の方針で許されていた。", path: ["tac", "ad", "tac"], on: ["ad-group", "ad-ext", "tac-cmdset"] },
        { t: "configure terminal の認可の REQUEST（cmd=configure cmd-arg=terminal）が届く。ISE は NW-Ops の条件に当たらないので、show だけのコマンドセットで判定し、RESPONSE（FAIL）を返す。", path: ["rt", "wan", "dcrt", "tac", "dcrt", "wan", "rt"], on: ["rt-cmdauthz", "tac-avpair", "tac-passadd", "tac-least"] },
        { t: "ルーターは実行せず、ops01 の画面に「Command authorization failed.」と出る。サーバーは答えている（ERROR ではない）ので、local へは進まない。", path: ["rt", "pc"], on: ["pc-cli", "rt-mlist", "rt-authzcmd"] },
      ],
      check: "ISE の TACACS の記録（Live Logs）で、どの認可の方針とコマンドセットに当たったかを見る。AD で ops01 の所属するグループを確かめ、ルーターでは show privilege と debug tacacs authorization で、送ったコマンドと答えを確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。PC からルーターへはルーターの LAN 側 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。PC は 00:00:5E:00:53:21。"],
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
        ["プロトコル", 8, "中身の種類。TCP は 6。SSH も TACACS+ も TCP。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "SSH では PC の 10.20.10.21、TACACS+ ではルーターのループバック 10.20.255.1。"], ["宛先IPアドレス", 32, "SSH ではルーターの 10.20.10.1、TACACS+ では tac1 の 10.10.50.5。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "SSH では PC の 2001:db8:20:10::21、TACACS+ ではルーターのループバック 2001:db8:20:ff::1。"], ["宛先IPアドレス", 128, "SSH ではルーターの 2001:db8:20:10::1、TACACS+ では tac1 の 2001:db8:10:50::5。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "PC の SSH は 50022、ルーターの TACACS+ は 41049 など、送り手が選んだ番号。"], ["宛先ポート", 16, "SSH は 22、TACACS+ は 49。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    tacacs: {
      title: "TACACS+ のパケット（12 バイトのヘッダーと本体。TCP 49 の上）", src: [RFC(8907, "TACACS+")],
      fields: [
        ["major_version", 4, "0xc。"],
        ["minor_version", 4, "ふつうは 0x0。PAP・CHAP・MS-CHAP のログインだけ 0x1。"],
        ["type", 8, "0x01 認証・0x02 認可・0x03 アカウンティング。"],
        ["seq_no", 8, "やり取りの中の通し番号。最初は 1、クライアントは奇数・サーバーは偶数。"],
        ["flags", 8, "0x01 UNENCRYPTED（本体を隠さない。本番では使わない）と 0x04 SINGLE_CONNECT（1本の TCP で複数のやり取り）。"],
        ["session_id", 32, "やり取りごとの乱数。0x5A3C19E7 など。"],
        ["length", 32, "本体の長さ（バイト）。ヘッダーの 12 バイトは含まない。"],
        ["本体", 0, "START・REPLY・CONTINUE、認可の REQUEST・RESPONSE、記録の REQUEST・REPLY の中身。共有の鍵から MD5 で作ったパッドと XOR して隠す。"],
      ],
    },
  },
};
