/*
  シナリオ：那覇の会社の LAN に誰かが家庭用ルーターをつないでも、DHCP スヌーピングで偽の DHCP サーバーを止める

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役はアクセススイッチの L2 のセキュリティ：DHCP スヌーピング（信頼するポート・信頼しないポート・バインディングテーブル・
  MAC アドレスの照合・レート制限・オプション 82）、DAI（ARP スプーフィングを止める）、IP ソースガード、ポートセキュリティ
  （最大数・protect／restrict／shutdown・err-disabled からの復旧）、802.1X との組み合わせ、IPv6 の RA ガードと DHCPv6 ガード。
  VLAN・冗長化・DHCP リレーそのものは campus、無線の 802.1X は wifi、ルーターの ACL は acl が受け持つので、ここでは深入りしない。
  例の値は私設アドレスと、RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx を使う。

  この例の値
    VLAN 10（社員）192.168.10.0/24・2001:db8:a:10::/64   ゲートウェイは L3 スイッチの SVI 192.168.10.1・fe80::1
    VLAN 20（サーバー）192.168.20.0/24・2001:db8:a:20::/64   L3 スイッチの SVI .1・DHCP サーバー .10・RADIUS サーバー .12
    アクセススイッチのポート：社員の PC Gi1/0/5・会議室の家庭用ルーター Gi1/0/20・会議室の持ち込みノート PC Gi1/0/21・
                               L3 スイッチへのトランク Gi1/0/48（DHCP スヌーピングと DAI の信頼ポート）
    社員の PC 00:00:5E:00:53:21 → 192.168.10.21・2001:db8:a:10::21（リース 86400 秒）
    持ち込みノート PC 00:00:5E:00:53:66 → 192.168.10.66（DHCP で正しくもらった住所）
    家庭用ルーター 00:00:5E:00:53:99（LAN 側 192.168.0.1・fe80::99。192.168.0.0/24 を配る DHCP サーバーが動いたまま）
    MAC：L3 スイッチの Vlan10 SVI :01・Vlan20 SVI :02・DHCP サーバー :40・RADIUS サーバー :42

  アクセススイッチの設定（抜き出し）
    ip dhcp snooping
    ip dhcp snooping vlan 10
    ip dhcp snooping database flash:dhcp-snoop.db
    ip arp inspection vlan 10
    errdisable recovery cause psecure-violation / dhcp-rate-limit / arp-inspection
    interface Gi1/0/48 … ip dhcp snooping trust / ip arp inspection trust / ipv6 nd raguard attach-policy ROUTER（device-role router）
                          ipv6 dhcp guard attach-policy SERVER（device-role server）
    interface Gi1/0/1-47 … ip dhcp snooping limit rate 10 / ip verify source / switchport port-security（maximum 1）
                          ipv6 nd raguard attach-policy HOST / ipv6 dhcp guard attach-policy CLIENT
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const SNOOP = { label: "Cisco「Operate and Troubleshoot DHCP Snooping on Catalyst 9000 Switches」（信頼しないポートで捨てるもの・バインディング・syslog）", href: "https://www.cisco.com/c/en/us/support/docs/ip/dynamic-host-configuration-protocol-dhcp-dhcpv6/217055-operate-and-troubleshoot-dhcp-snooping.html" };
const DAI = { label: "Cisco「Configuring Dynamic ARP Inspection」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_dynamic_arp_inspection.html" };
const IPSG = { label: "Cisco「Configuring IP Source Guard」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_ip_source_guard.html" };
const PSEC = { label: "Cisco「Port Security」（Catalyst 9300、IOS XE 17.9。最大数・違反モード・errdisable recovery）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/port_security.html" };
const FHS = { label: "Cisco「Configuring IPv6 First Hop Security」（Catalyst 9300、IOS XE 17.9。RA ガード・DHCPv6 ガード・SISF）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_ipv6_first_hop_security.html" };
const DOT1X = { label: "Cisco「Configuring IEEE 802.1x Port-Based Authentication」（Catalyst 9300、IOS XE 17.9）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_ieee_802_1x_port_based_authentication.html" };
const RELAY = { label: "Cisco「Configuring the Cisco IOS DHCP Relay Agent」（giaddr が 0 でオプション 82 付きは捨てる・trust-all）", href: "https://www.cisco.com/en/US/docs/ios/12_4t/ip_addr/configuration/guide/htdhcpre.html" };
const IPA10 = { label: "IPA「情報セキュリティ10大脅威 2025」（組織編：内部不正による情報漏えい等）", href: "https://www.ipa.go.jp/security/10threats/10threats2025.html" };
const IPASYL = { label: "IPA「試験要綱・シラバス」（応用情報技術者・情報処理安全確保支援士）", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" };

export default {
  id: "snoop",
  order: 73,
  title: "那覇の会社の LAN に誰かが家庭用ルーターをつないでも、DHCP スヌーピングで偽の DHCP サーバーを止める",
  lead: "社員の PC が DHCP で住所を探すと、本物の DHCP サーバーと、会議室に勝手につながれた家庭用ルーターの両方が答えようとする。アクセススイッチの DHCP スヌーピングが信頼しないポートの OFFER を捨て、バインディングテーブルを作る。それを使う DAI・IP ソースガード、ポートセキュリティ、DHCP の枯渇攻撃とレート制限、オプション 82、802.1X、IPv6 の RA ガードと DHCPv6 ガードまで。",
  /* 区間。全部が那覇の会社の中 */
  zones: [
    { id: "floor", label: "執務室（社員の PC とアクセススイッチ）", place: "naha", line: 0 },
    { id: "meeting", label: "会議室（勝手につながれた機器）", place: "naha", line: 0 },
    { id: "srvroom", label: "サーバー室（L3 スイッチと VLAN 20）", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の会社1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "会社の社内LAN", lon: 127.68, lat: 26.21, lab: "below" },
    ],
    sources: [
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    SNOOP, DAI, IPSG, PSEC, FHS, DOT1X, RELAY, IPA10, IPASYL,
    RFC(2131, "DHCP"), RFC(3046, "DHCP リレーエージェント情報オプション（オプション 82）"), RFC(826, "ARP"), RFC(5227, "IPv4 アドレスの重複検出（GARP）"),
    RFC(6105, "IPv6 RA ガード"), RFC(7610, "DHCPv6-Shield（DHCPv6 ガード）"), RFC(4861, "IPv6 の近隣探索"), RFC(8415, "DHCPv6"),
    RFC(3927, "IPv4 リンクローカルアドレス"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(768, "UDP"),
  ],
  devices: [
    /* ---------------- 執務室 ---------------- */
    {
      id: "pc", l: "社員のPC", full: "社員の PC（VLAN 10）", zone: "floor", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "社員が使うパソコン。アクセススイッチのポートにつながり、IP アドレスなどの設定を DHCP（IPv6 では RA と DHCPv6）でもらう。",
      s: [RFC(2131, "DHCP")],
      r: "守られる側。最初に届いた OFFER を信じてしまうので、偽の DHCP サーバーの答えが先に届くと、うその設定で動いてしまう。",
      c: [
        {
          id: "pc-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4,
          r: "つないだ直後、送信元 0.0.0.0・宛先 255.255.255.255 のブロードキャストで DHCP サーバーを探す。誰が本物かは自分では見分けられない。",
          rel: ["sw-snoop"],
          c: [
            {
              id: "pc-dora", l: "DORA", tc: ["ccna"], ly: "L7",
              r: "DISCOVER → OFFER → REQUEST → ACK。スイッチの DHCP スヌーピングは、この4つを全部のぞき見る。",
              c: [
                { id: "pc-discover", l: "DHCPDISCOVER", ly: "L7", v: "UDP 68 → 67", r: "VLAN 10 の全部のポートに広がるので、会議室の家庭用ルーターにも届いてしまう。" },
                { id: "pc-offer", l: "DHCPOFFER", ly: "L7", v: "192.168.10.21", r: "サーバーからの候補。スヌーピングは信頼しないポートから来た OFFER を捨てる。" },
                { id: "pc-request", l: "DHCPREQUEST", ly: "L7", r: "選んだサーバーのサーバー ID を入れて「これを使います」と申し込む。" },
                { id: "pc-nak", l: "DHCPNAK", tc: ["ccna"], ly: "L7", r: "サーバーの「その住所は使えない」。偽物が出せば正しい住所まで取り消せるので、信頼しないポートの NAK も捨てる。" },
                { id: "pc-ack", l: "DHCPACK", ly: "L7", r: "確定の知らせ。スヌーピングはこの ACK を見てバインディングテーブルに1行足す。", rel: ["sw-binding"] },
              ],
            },
            { id: "pc-dhcpport", l: "DHCP のポート", ly: "L4", v: "UDP 68 → 67", r: "クライアントは 68 番、サーバーとリレーは 67 番。スヌーピングはこの番号で DHCP を見分けてのぞく。" },
            { id: "pc-bcast", l: "ブロードキャスト", tc: ["ccna"], ly: "L2", v: "255.255.255.255・FF:FF:FF:FF:FF:FF", r: "まだ住所がないので全員に聞く。だから同じ VLAN にいる偽物にも聞こえてしまう。" },
            { id: "pc-release", l: "DHCPRELEASE", tc: ["ccna"], ly: "L7", r: "住所を返すと表の行も消える。スヌーピングは表と違うポートから来た RELEASE を捨て、他人の住所を勝手に返させない。" },
            { id: "pc-chaddr", l: "chaddr", ly: "L2", v: "00:00:5E:00:53:21", r: "DHCP の中に書く自分の MAC。スヌーピングはフレームの送信元 MAC と同じかを確かめる。", rel: ["sw-macver"] },
            {
              id: "pc-lease", l: "リース", tc: ["ccna"], ly: "L7", v: "86400 秒（1日）",
              r: "バインディングテーブルの行もこの時間で消える。延長のたびに ACK で時間が足し直される。",
              c: [
                { id: "pc-t1", l: "T1", ly: "L7", v: "12時間後", r: "延長を始める時刻。スイッチがバインディングを失っても、ここまで DORA をやり直さない。" },
                { id: "pc-t2", l: "T2", ly: "L7", v: "21時間後", r: "元のサーバーから答えがないと、どのサーバーにでも延長を頼み始める時刻。偽物に答えさせない守りがここでも効く。" },
              ],
            },
          ],
        },
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレス・サブネットマスク・デフォルトゲートウェイ・DNS サーバー。DHCP や RA でもらう。",
          s: [RFC(2131, "DHCP")],
          r: "どの DHCP サーバーから受け取ったかで中身がまるで変わる。偽物からもらうと、ゲートウェイも DNS も相手の言いなりになる。",
          c: [
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.10.21/24", v6: "2001:db8:a:10::21/64", r: "本物の DHCP サーバー（IPv6 では DHCPv6 サーバー）から借りた住所。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "本物は L3 スイッチの SVI。偽の OFFER を信じると 192.168.0.1（家庭用ルーター）になってしまう。" },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "偽の OFFER も、もっともらしいマスクを付けてくる。値だけでは本物か見分けられない。" },
            { id: "pc-dns", l: "DNS サーバー", ly: "L7", v4: "192.168.20.53", v6: "2001:db8:a:20::53", r: "偽の DHCP サーバーは DNS サーバーも自分にする。そうなると名前を引くたびに偽の答えを返せる。" },
            { id: "pc-apipa", l: "リンクローカルアドレス（IPv4）", ly: "L3", ip: 4, v: "169.254.x.x", r: "どの OFFER も届かないと、OS が自分で付ける。これが見えたら DHCP が止まっている印。" },
          ],
        },
        {
          id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", ip: 4, v: "192.168.10.1 → 00:00:5E:00:53:01",
          r: "ゲートウェイの MAC を覚えておく表。うその ARP が届くと書き換えられ、外へ出るフレームが攻撃者へ向かう。",
          rel: ["atk-arpspoof", "sw-dai"],
          c: [
            { id: "pc-arp", l: "ARP", tc: ["ccna"], ly: "L2", r: "PC が出す ARP リクエストも、DAI が送信者 IP と MAC をバインディングと比べてから通す。" },
            { id: "pc-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:21", r: "表の行の鍵。ポートセキュリティ・スヌーピング・DAI のどれもこの値を見る。" },
          ],
        },
        {
          id: "pc-v6", l: "DHCPv6", tc: ["ccna"], ly: "L7", ip: 6,
          r: "RA の M フラグが 1 なので、アドレスは DHCPv6 でもらう。Solicit → Advertise → Request → Reply の4回。",
          rel: ["sw-dhcp6guard"],
          c: [
            { id: "pc-rs", l: "ルーター要請", ly: "L3", v: "宛先 ff02::2", r: "つないだ直後に RA を求める。答えの RA が本物か偽物かは PC には分からない。" },
            { id: "pc-stateful", l: "ステートフル DHCPv6", ly: "L7", v: "UDP 546 → 547・宛先 ff02::1:2", r: "Solicit は全 DHCP リレー・サーバー宛てのマルチキャスト。家庭用ルーターも受け取れる。" },
            { id: "pc-duid", l: "DUID", ly: "L7", r: "DHCPv6 で PC を見分ける ID。IPv4 の chaddr にあたる。" },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", v: "2001:db8:a:10::21", r: "DHCPv6 で借りた住所。SISF がどのポートの誰かを表に覚える。" },
            { id: "pc-ncache", l: "近隣キャッシュ", ly: "L3", v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 の ARP キャッシュにあたる表。偽の RA を信じると、ゲートウェイの行が家庭用ルーターになる。" },
          ],
        },
        { id: "pc-supp", l: "サプリカント", ly: "L2", r: "PC の中の 802.1X のクライアント。EAPOL で証明書を出し、通ってから DHCP が始まる。", rel: ["sw-dot1x"], c: [
          { id: "pc-eapol", l: "EAPOL", ly: "L2", v: "宛先 01:80:C2:00:00:03", r: "PC とスイッチの間で EAP を運ぶフレーム。認証が通るまでポートを通れるのはほぼこれだけ。" },
        ] },
      ],
    },
    {
      id: "accsw", l: "アクセススイッチ", full: "アクセススイッチ（執務室と会議室の L2 スイッチ）", zone: "floor", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "このシナリオの主役。PC がつながる最初のスイッチで、DHCP・ARP・RA をのぞき見て、うその答えをポートの入口で捨てる。",
      c: [
        {
          id: "sw-snoop", l: "DHCP スヌーピング", tc: ["ccna"], ly: "L2", v: "ip dhcp snooping vlan 10",
          r: "DHCP をのぞき見て、サーバーの答えは信頼するポートから来たものだけを通す。全体と VLAN ごとの両方で有効にして初めて動く。",
          rel: ["rg-dhcpd"],
          c: [
            { id: "sw-trust", l: "信頼ポート", ly: "L2", v: "Gi1/0/48（L3 スイッチへのトランク）", r: "本物の DHCP サーバー（リレーする L3 スイッチ）のほうを向くポートだけを ip dhcp snooping trust にする。" },
            {
              id: "sw-untrust", l: "信頼しないポート", ly: "L2", v: "Gi1/0/1〜47（既定）",
              r: "PC や会議室のポート。ここから来た OFFER・ACK・NAK は、サーバーのふりとみなして捨てる。",
              c: [
                { id: "sw-roguedhcp", l: "偽の DHCP サーバー", ly: "L2", v: "家庭用ルーター（Gi1/0/20）", r: "悪意がなくても、家庭用ルーターは LAN 側で DHCP サーバーが動いたまま。つながれた瞬間から OFFER を返す。", rel: ["rg-dhcpd"] },
                { id: "sw-giaddrchk", l: "giaddr とオプション 82 の確かめ", t: false, ly: "L2", d: "DHCP スヌーピングが信頼しないポートで、giaddr が 0 でない DHCP やオプション 82 付きの DHCP を捨てること。端末がリレーのふりをするのを防ぐ。", s: [SNOOP], r: "PC のポートからリレー済みに見せかけた DHCP が来ても捨てる。" },
                { id: "sw-snooplog", l: "DHCP スヌーピングの syslog", ly: "L2", v: "%DHCP_SNOOPING-5-DHCP_SNOOPING_UNTRUSTED_PORT", r: "信頼しないポートでサーバーのメッセージを捨てたときに出る。どのポートに偽物がいるかが分かる。" },
              ],
            },
            {
              id: "sw-binding", l: "バインディングテーブル", ly: "L2", v: "00:00:5E:00:53:21・192.168.10.21・86400 秒・VLAN 10・Gi1/0/5",
              r: "ACK を見て「どのポートの誰にどの住所を貸したか」を記録する。DAI と IP ソースガードはこの表を正解として使う。",
              rel: ["sw-dai", "sw-ipsg"],
              c: [
                { id: "sw-showbind", l: "show ip dhcp snooping binding", ly: "L2", r: "MAC・IP・リース時間・種類・VLAN・ポートの6つを1行ずつ出す。" },
                { id: "sw-dbagent", l: "DHCP スヌーピングデータベースエージェント", ly: "L2", v: "ip dhcp snooping database flash:dhcp-snoop.db", r: "表はメモリーにあるので、再起動で消える。フラッシュに書いておけば読み戻せる。" },
                { id: "sw-static", l: "静的バインディング", ly: "L2", v: "ip source binding … interface Gi1/0/30", r: "DHCP を使わない固定 IP のプリンターなどは、手で表に入れないと DAI と IP ソースガードに止められる。" },
              ],
            },
            { id: "sw-showsnoop", l: "show ip dhcp snooping", ly: "L2", r: "有効な VLAN・オプション 82 の設定・信頼ポートとレート制限の一覧を出す。最初に見るコマンド。", c: [
              { id: "sw-showstat", l: "show ip dhcp snooping statistics", ly: "L2", r: "転送した数と、信頼しないポートや MAC の食い違いで捨てた数を出す。" },
            ] },
            { id: "sw-macver", l: "MAC アドレスの照合", ly: "L2", r: "信頼しないポートで、フレームの送信元 MAC と DHCP の chaddr が違えば捨てる。枯渇攻撃の手口の1つを止める。" },
            {
              id: "sw-rate", l: "DHCP のレート制限", ly: "L2", v: "ip dhcp snooping limit rate 10",
              r: "1つのポートが1秒に受け取れる DHCP の数。超えるとポートを err-disabled にする。",
              c: [{ id: "sw-errcause", l: "errdisable の原因", ly: "L2", v: "dhcp-rate-limit・psecure-violation・arp-inspection", r: "どの守りがポートを止めたかの名前。自動復旧は原因ごとに有効にする。" }],
            },
            {
              id: "sw-opt82", l: "オプション 82", ly: "L2", v: "既定で書き足す（giaddr は 0.0.0.0 のまま）",
              r: "PC の DISCOVER に「このスイッチのこのポートから来た」と書き足してトランクへ出す。サーバーの答えから外して PC へ渡す。",
              rel: ["core-relaytrust"],
              c: [
                { id: "sw-cid", l: "回線 ID とリモート ID", ly: "L2", v: "回線 ID：Vlan10 Gi1/0/5・リモート ID：スイッチの MAC", r: "サブオプション 1 と 2。サーバーはこれでポートごとに配る住所を決めることもできる。" },
                { id: "sw-allow", l: "allow-untrusted", ly: "L2", r: "上流のスイッチもスヌーピングをしているとき、オプション 82 付きの DHCP を信頼しないポートで受け取るための設定。" },
              ],
            },
          ],
        },
        {
          id: "sw-dai", l: "DAI", tc: ["ccna"], full: "DAI（ダイナミック ARP インスペクション）", ly: "L2", ip: 4, v: "ip arp inspection vlan 10",
          r: "信頼しないポートから来た ARP の送信者 IP と送信者 MAC を、バインディングテーブルと比べる。合わなければ捨てる。",
          rel: ["sw-binding", "atk-arpspoof"],
          c: [
            { id: "sw-daitrust", l: "DAI の信頼ポート", ly: "L2", v: "Gi1/0/48", r: "L3 スイッチからの ARP は調べない。SVI の 192.168.10.1 は DHCP で借りた住所ではないので、表に行がない。" },
            { id: "sw-validate", l: "ARP の追加チェック", ly: "L2", v: "ip arp inspection validate src-mac dst-mac ip", r: "Ethernet の送信元 MAC と ARP の中の送信者 MAC の食い違いや、0.0.0.0 などのありえない IP も捨てる。" },
            { id: "sw-arprate", l: "ARP のレート制限", ly: "L2", v: "既定 15 pps（信頼しないポート）", r: "超えると err-disabled。ARP を大量に出してスイッチの CPU を詰まらせるのを防ぐ。", c: [
              { id: "sw-burst", l: "バースト間隔", ly: "L2", v: "1 秒（既定）", r: "この幅で ARP を数える。2 秒にすれば、続けて 30 を超えたら止める。" },
            ] },
            { id: "sw-arpacl", l: "ARP ACL", ly: "L2", r: "DHCP を使わない固定 IP の機器は表に行がない。ARP ACL で IP と MAC の組を書いて許す。" },
            { id: "sw-ingress", l: "入ってくる向き", ly: "L2", r: "DAI が調べるのはポートに入ってくる ARP だけ。出ていく ARP は見ない。" },
            { id: "sw-showdai", l: "show ip arp inspection", ly: "L2", r: "VLAN ごとの転送数と破棄数を見る。%SW_DAI-4-DHCP_SNOOPING_DENY の syslog も一緒に確かめる。", c: [
              { id: "sw-syslog", l: "syslog", tc: ["ccna"], ly: "L7", r: "DAI やスヌーピングの破棄のログをサーバーに集め、どのポートで何が起きたかを後から追う。" },
            ] },
          ],
        },
        {
          id: "sw-ipsg", l: "IP ソースガード", ly: "L3", ip: 4, v: "ip verify source",
          r: "バインディングテーブルにない送信元 IP のパケットを、信頼しないポートの入口で捨てる。他人の住所を名乗っても通らない。",
          rel: ["sw-binding", "atk-ipspoof"],
          c: [
            { id: "sw-maccheck", l: "mac-check", ly: "L3", v: "ip verify source mac-check", r: "送信元 IP に加えて送信元 MAC も表と比べる。" },
            { id: "sw-showsrc", l: "show ip verify source", ly: "L3", v: "Gi1/0/21 192.168.10.66", r: "ポートごとに通してよい送信元 IP（と MAC）を出す。表と同じになっているかを確かめる。" },
          ],
        },
        {
          id: "sw-psec", l: "ポートセキュリティ", tc: ["ccna"], ly: "L2", v: "switchport port-security maximum 1",
          r: "1つのポートで使ってよい MAC の数に上限を付ける。送信元 MAC を次々に変える攻撃や、ハブの先の私物を止める。",
          c: [
            { id: "sw-securemac", l: "セキュア MAC アドレス", ly: "L2", v: "00:00:5E:00:53:21", r: "このポートで使ってよいと決まった MAC。手で書く、自動で覚える、スティッキーの3通り。", c: [
              { id: "sw-aging", l: "エージング", tc: ["ccna"], ly: "L2", v: "既定は無効", r: "覚えた MAC を時間がたったら消す。会議室のように人が入れ替わるポートで使う。" },
            ] },
            { id: "sw-showpsec", l: "show port-security", ly: "L2", v: "Gi1/0/21 … Violation Count 1・Port Status Secure-shutdown", r: "ポートごとの最大数・今の MAC の数・違反の回数・止まっているかを出す。" },
            { id: "sw-max", l: "最大数", ly: "L2", v: "1（既定）", r: "PC のポートは1台。IP 電話の後ろに PC をつなぐポートなら2にする。" },
            { id: "sw-sticky", l: "スティッキー学習", ly: "L2", v: "00:00:5E:00:53:21", r: "最初に来た MAC を覚えて running-config に書く。保存しないと再起動で忘れる。" },
            {
              id: "sw-viol", l: "セキュリティ違反", ly: "L2", r: "上限を超えた新しい MAC が来たこと。どう振る舞うかを3つから選ぶ。",
              c: [
                { id: "sw-protect", l: "protect", ly: "L2", r: "知らない MAC のフレームを黙って捨てる。数えないし知らせないので、気づきにくい。" },
                { id: "sw-restrict", l: "restrict", tc: ["ccna"], ly: "L2", r: "捨てたうえで違反カウンターを増やし、syslog と SNMP トラップで知らせる。ポートは止めない。", c: [
                  { id: "sw-vcount", l: "違反カウンター", ly: "L2", r: "違反した回数。protect では増えないので、黙って捨てられていても気づけない。" },
                  { id: "sw-trap", l: "SNMP トラップ", tc: ["ccna"], ly: "L7", r: "スイッチから管理サーバーへ、違反をすぐ知らせる。" },
                ] },
                { id: "sw-shutdown", l: "shutdown", tc: ["ccna"], ly: "L2", r: "既定。ポートを err-disabled にして丸ごと止める。" },
              ],
            },
            {
              id: "sw-errdis", l: "err-disabled", tc: ["ccna"], ly: "L2", v: "show interfaces status err-disabled",
              r: "守りに止められたポートの状態。リンクが落ち、PC からはケーブルが抜けたように見える。",
              c: [
                { id: "sw-errrec", l: "err-disabled の自動復旧", ly: "L2", v: "errdisable recovery cause psecure-violation", r: "原因ごとに有効にすると、決めた時間のあとポートを自動で戻す。既定は無効で、手で shutdown → no shutdown する。" },
                { id: "sw-recint", l: "自動復旧の間隔", ly: "L2", v: "300 秒（既定）", r: "原因が残ったまま戻すと、また止まる。まず原因の機器を外す。" },
                { id: "sw-showerr", l: "show errdisable recovery", ly: "L2", r: "どの原因で自動復旧が有効か、あと何秒で戻るかを出す。" },
              ],
            },
          ],
        },
        {
          id: "sw-fhs", l: "First Hop Security", ly: "L2", ip: 6,
          r: "IPv6 の RA と DHCPv6 を、IPv4 の DHCP スヌーピングと同じ考えでポートの入口で調べる守りのまとまり。",
          c: [
            { id: "sw-raguard", l: "RA ガード", ly: "L2", v: "ipv6 nd raguard attach-policy HOST", r: "device-role host のポートから来た RA を捨てる。家庭用ルーターが自分をゲートウェイだと広めるのを止める。", rel: ["rg-ra"] },
            { id: "sw-dhcp6guard", l: "DHCPv6 ガード", ly: "L2", v: "ipv6 dhcp guard attach-policy CLIENT", r: "device-role client のポートから来た Advertise や Reply を捨てる。IPv6 の偽の DHCP サーバー止め。", rel: ["rg-dhcp6"] },
            { id: "sw-role", l: "device-role", ly: "L2", v: "Gi1/0/48 は router と server、ほかは host と client", r: "ポートの先にいてよい機器の役。IPv4 の信頼ポート・信頼しないポートにあたる。" },
            { id: "sw-nd", l: "近隣探索", ly: "L3", r: "RA も NS・NA も ICMPv6 の近隣探索。IPv6 では ARP の代わりにこれが偽られるので、SISF が見張る。" },
            { id: "sw-sisf", l: "SISF", ly: "L2", r: "ND と DHCPv6 をのぞいて IPv6 のバインディング表を作る。IPv4 のスヌーピングの表にあたる。", c: [
              { id: "sw-v6sg", l: "IPv6 ソースガード", ly: "L3", r: "SISF の表にない送信元 IPv6 アドレスを捨てる。IPv4 の IP ソースガードにあたる。" },
            ] },
          ],
        },
        {
          id: "sw-dot1x", l: "802.1X", ly: "L2", v: "authentication port-control auto",
          r: "ポートを使う前に「誰か」を RADIUS で確かめる。DHCP スヌーピングや DAI は、通ったあとの「何を言っているか」を確かめるので、両方を重ねる。",
          rel: ["rad-auth"],
          c: [
            { id: "sw-portstate", l: "ポートの状態", ly: "L2", v: "unauthorized → authorized", r: "認証が通るまでは EAPOL などしか通さない。DHCP の DISCOVER も、通ってから流れる。" },
            { id: "sw-mab", l: "MAB", ly: "L2", r: "802.1X を話せない機器は MAC で確かめる。登録のない家庭用ルーターは MAB でも通らない。" },
            { id: "sw-guest", l: "ゲスト VLAN", ly: "L2", r: "EAPOL に答えない機器を入れる行き止まりの VLAN。家庭用ルーターをここに入れても社内には届かない。" },
            { id: "sw-authsess", l: "show authentication sessions", ly: "L2", r: "ポートごとに、どの方法（dot1x・mab）で通ったか、止まっているかを出す。" },
            { id: "sw-hostmode", l: "ホストモード", ly: "L2", v: "single-host", r: "1つのポートで認証する端末を1台に絞る。家庭用ルーターの後ろに何台もぶら下げられない。" },
          ],
        },
        { id: "sw-mactable", l: "MAC アドレステーブル", tc: ["ccna"], ly: "L2", r: "どの MAC がどのポートにいるかの表。DHCP スヌーピングのバインディングテーブルとは別物。", c: [
          { id: "sw-storm", l: "ストーム制御", tc: ["ccna"], ly: "L2", v: "storm-control broadcast level 1.00", r: "ブロードキャストが帯域の決めた割合を超えたら捨てる。ARP や DISCOVER のあふれにも効く。" },
        ] },
        { id: "sw-pvlan", l: "プライベート VLAN", ly: "L2", r: "会議室のポートを isolated にすれば、同じ VLAN の PC どうしでも直接は届かない。うその ARP がそもそも隣に届かなくなる。", c: [
          { id: "sw-protected", l: "保護ポート", ly: "L2", v: "switchport protected", r: "同じスイッチの保護ポートどうしの転送を止める、手軽な版。" },
        ] },
        { id: "sw-access", l: "アクセスポート", ly: "L2", v: "VLAN 10", r: "PC も会議室の壁のポートも VLAN 10。だから家庭用ルーターの OFFER が同じ VLAN の PC に届きうる。" },
        { id: "sw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/48", r: "L3 スイッチへの上り。本物の DHCP の答えも RA もここから来るので、信頼ポートにする。", c: [{ id: "hdr-eth", hdr: "eth" }] },
      ],
    },

    /* ---------------- 会議室 ---------------- */
    {
      id: "rogue", l: "家庭用ルーター", full: "会議室に勝手につながれた家庭用ルーター", zone: "meeting", col: 0, row: 0, icon: "router", t: false,
      d: "家庭向けのブロードバンドルーター。LAN 側では DHCP サーバー・RA・DNS の中継が初めから動いている。",
      s: [RFC(2131, "DHCP"), IPA10],
      r: "社員が「会議室で Wi-Fi を使いたい」と持ち込み、LAN 側のポートを壁のポートにつないだ。本人に悪意はなくても、偽の DHCP サーバーになる。",
      c: [
        {
          id: "rg-dhcpd", l: "DHCP サーバー", full: "家庭用ルーターの DHCP サーバー", tc: ["ccna"], ly: "L7", ip: 4, v: "192.168.0.2〜192.168.0.100 を配る",
          r: "VLAN 10 の DISCOVER に、本物より早く OFFER を返すことがある。PC が信じると社内のサーバーに届かなくなる。",
          rel: ["sw-untrust"],
          c: [
            { id: "rg-offer", l: "偽の OFFER", t: false, ly: "L7", v: "yiaddr 192.168.0.2・ゲートウェイ 192.168.0.1", d: "許していない DHCP サーバーが返す DHCPOFFER。中のゲートウェイや DNS サーバーは、そのサーバーが勝手に決めた値になる。", s: [RFC(2131, "DHCP"), SNOOP], r: "信頼しないポート Gi1/0/20 から来るので、アクセススイッチが捨てる。" },
            { id: "rg-yiaddr", l: "yiaddr", tc: ["ccna"], ly: "L7", v: "192.168.0.2", r: "偽の OFFER が貸そうとする住所。VLAN 10 の範囲の外なので、信じた PC は社内のどこにも届かない。" },
            { id: "rg-mitm", l: "中間者攻撃", ly: "L7", r: "悪意のある者が偽の DHCP サーバーを立てると、ゲートウェイと DNS を自分にして、PC の通信を全部のぞける。" },
          ],
        },
        { id: "rg-dnsfwd", l: "DNSの中継", full: "家庭用ルーターの DNS の中継", t: false, ly: "L7", v: "192.168.0.1", d: "端末から受けた DNS の問い合わせを、上流のリゾルバーへ取り次ぐ家庭用ルーターの機能。DNS プロキシともいう。", s: [RFC(2131, "DHCP")], r: "偽の OFFER は DNS サーバーにも 192.168.0.1 を入れてくる。" },
        { id: "rg-napt", l: "NAPT", ly: "L4", r: "WAN 側をスマホのテザリングなどにつなぐと、社員の通信がこのルーターで変換されて会社の外へ抜け、社内の守りを通らなくなる。" },
        { id: "rg-ssid", l: "SSID", ly: "L2", r: "持ち込んだ人のねらいは会議室の Wi-Fi。無線でつないだ人も同じ VLAN 10 に出てくる。" },
        { id: "rg-ra", l: "偽の RA", ly: "L3", ip: 6, v: "fe80::99・プレフィックス 2001:db8:ff::/64", r: "家庭用ルーターは IPv6 の RA も出す。PC が信じると、デフォルトゲートウェイが家庭用ルーターになる。", rel: ["sw-raguard"] },
        { id: "rg-dhcp6", l: "DHCPv6 サーバー", full: "家庭用ルーターの DHCPv6 サーバー", t: false, ly: "L7", ip: 6, d: "IPv6 のアドレスや DNS サーバーを配るサーバー。家庭用ルーターには初めから入っていることが多い。", s: [RFC(8415, "DHCPv6"), RFC(7610, "DHCPv6-Shield")], r: "PC の Solicit に Advertise を返そうとする。DHCPv6 ガードが捨てる。", rel: ["sw-dhcp6guard"] },
      ],
    },
    {
      id: "atk", l: "持ち込みノートPC", full: "会議室の持ち込みノート PC（攻撃者）", zone: "meeting", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "会議室の空いた壁のポートにつながれた、社員の私物のノート PC。ここでは攻撃の道具が入っているものとする。",
      s: [IPA10],
      r: "DHCP では正しく 192.168.10.66 をもらったうえで、うその ARP や他人の住所でなりすまそうとする。DAI・IP ソースガード・ポートセキュリティの出番。",
      c: [
        {
          id: "atk-arpspoof", l: "ARP スプーフィング", ly: "L2", ip: 4,
          r: "「192.168.10.1 の MAC は 00:00:5E:00:53:66」とうその ARP を PC に送り、ゲートウェイになりすます。",
          rel: ["sw-dai", "pc-arpcache"],
          c: [
            { id: "atk-garp", l: "GARP", ly: "L2", r: "聞かれていないのに出す ARP。受け取った PC は ARP キャッシュを書き換えてしまうことが多い。" },
            { id: "atk-sha", l: "送信者 MAC", ly: "L2", v: "00:00:5E:00:53:66（送信者 IP は 192.168.10.1）", r: "DAI はこの組を表と比べる。192.168.10.1 の行は Gi1/0/21 にないので捨てる。" },
          ],
        },
        { id: "atk-insider", l: "内部不正", t: false, ly: "L7", d: "社員など組織の内側の者が、与えられた立場を悪用して情報を盗んだり壊したりすること。", s: [IPA10], r: "社内のポートにつなげる者が攻撃する。外との境目の守りは役に立たないので、入口のアクセススイッチで止める。" },
        { id: "atk-sniff", l: "盗聴", ly: "L2", r: "ARP スプーフィングが通ると、PC からゲートウェイへのフレームがノート PC を経由し、中身を読まれる。" },
        { id: "atk-macflood", l: "MAC フラッディング", ly: "L2", r: "うその送信元 MAC を大量に送って MAC アドレステーブルをあふれさせる。ポートセキュリティの最大数で止まる。", rel: ["sw-psec", "sw-mactable"] },
        { id: "atk-ipspoof", l: "IP スプーフィング", ly: "L3", v: "送信元を 192.168.10.21 と偽る", r: "社員の PC の住所を名乗ってサーバーへ送る。IP ソースガードが Gi1/0/21 の表の行（192.168.10.66）と違うので捨てる。", rel: ["sw-ipsg"] },
        {
          id: "atk-starve", l: "DHCP 枯渇攻撃", ly: "L7", ip: 4,
          r: "chaddr を次々に変えた DISCOVER を大量に出し、本物のサーバーの住所を使い切らせる。その後で偽の DHCP サーバーを立てる下準備。",
          rel: ["sw-macver", "sw-rate", "sw-psec"],
          c: [
            { id: "atk-dos", l: "DoS 攻撃", tc: ["ccna"], ly: "L7", r: "住所が尽きると、あとからつないだ社員の PC は住所をもらえず働けない。" },
            { id: "atk-macspoof", l: "MAC スプーフィング", ly: "L2", r: "送信元 MAC も一緒に変えて MAC アドレスの照合をすり抜けようとする。ポートセキュリティの最大数で止まる。" },
          ],
        },
      ],
    },

    /* ---------------- サーバー室 ---------------- */
    {
      id: "core", l: "L3スイッチ", full: "L3 スイッチ（VLAN 10 のゲートウェイと DHCP リレー）", zone: "srvroom", col: 0, row: 1, icon: "binary-tree-2", t: "L3スイッチ",
      r: "VLAN 10 のゲートウェイ。DHCP をサーバーの VLAN 20 へ中継し、IPv6 の RA も出す。",
      c: [
        { id: "core-ll", l: "リンクローカルアドレス", ly: "L3", ip: 6, v: "fe80::1", r: "RA の送信元。PC の IPv6 のデフォルトゲートウェイはこのアドレスになる。" },
        { id: "core-svi", l: "SVI", tc: ["ccna"], ly: "L3", v4: "Vlan10 192.168.10.1・Vlan20 192.168.20.1", v6: "fe80::1・2001:db8:a:10::1", r: "PC のデフォルトゲートウェイ。DAI の表に行がないので、アクセススイッチ側はこのトランクを DAI の信頼ポートにする。" },
        {
          id: "core-relay", l: "DHCP リレーエージェント", ly: "L3", ip: 4, v: "ip helper-address 192.168.20.10",
          r: "VLAN 10 のブロードキャストの DISCOVER を、VLAN 20 の DHCP サーバーへユニキャストで届ける。",
          c: [
            { id: "core-helper", l: "ip helper-address", ly: "L3", v: "interface Vlan10", r: "受けた DHCP のブロードキャストを DHCP サーバーへのユニキャストに変えて送る設定。" },
            { id: "core-giaddr", l: "giaddr", ly: "L3", v: "192.168.10.1", r: "リレーが受けた側の住所を入れる。サーバーはこれで VLAN 10 の範囲から配る。" },
            {
              id: "core-relaytrust", l: "ip dhcp relay information trusted", t: false, ly: "L3", v: "interface Vlan10",
              d: "Cisco の DHCP リレーで、オプション 82 が付いていて giaddr が 0 の DHCP パケットを受け取ってよいインタフェースにする設定。既定では捨てる。全体で許すなら ip dhcp relay information trust-all。",
              s: [RELAY, RFC(3046, "オプション 82")],
              r: "アクセススイッチがオプション 82 を書き足し giaddr を 0 のまま送るので、これがないとリレーが DISCOVER を捨ててしまう。",
            },
          ],
        },
        {
          id: "core-ra", l: "ルーター広告", ly: "L3", ip: 6, v: "M フラグ 1・プレフィックス 2001:db8:a:10::/64",
          r: "本物の RA。アクセススイッチの Gi1/0/48 は device-role router なので RA ガードを通る。",
          c: [
            { id: "core-pio", l: "プレフィックス情報オプション", ly: "L3", v: "2001:db8:a:10::/64・A フラグ 0", r: "A フラグを 0 にして、SLAAC ではなく DHCPv6 の住所だけを使わせる。" },
            { id: "core-life", l: "Router Lifetime", ly: "L3", v: "1800 秒", r: "0 でなければ送り主をデフォルトゲートウェイにする。偽の RA もこれを付けてくる。" },
            { id: "core-mflag", l: "M フラグ", ly: "L3", v: "1", r: "「アドレスは DHCPv6 でもらって」という合図。デフォルトゲートウェイは RA の送り主 fe80::1 になる。" },
            { id: "core-v6relay", l: "DHCPv6 リレー", ly: "L3", v: "ipv6 dhcp relay destination 2001:db8:a:20::10", r: "PC の Solicit を Relay-Forward に包んで DHCPv6 サーバーへ届ける。", c: [{ id: "hdr-ra", hdr: "ra" }, { id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "dhcp", l: "DHCPサーバー", full: "DHCP サーバー（VLAN 20）", zone: "srvroom", col: 1, row: 0, icon: "server", t: "DHCP サーバー",
      r: "本物の DHCP サーバー（DHCPv6 も兼ねる）。VLAN 10 の住所 192.168.10.2〜200 を貸す。",
      c: [
        {
          id: "dhcp-scope", l: "スコープ", full: "スコープ（アドレスの貸し出し範囲）", t: false, ly: "L7", v: "192.168.10.2〜192.168.10.200・ゲートウェイ 192.168.10.1",
          d: "DHCP サーバーが1つのネットワークに貸し出すアドレスの範囲と、一緒に配る設定のまとまり。",
          s: [RFC(2131, "DHCP")],
          r: "giaddr 192.168.10.1 を見て、このスコープから 192.168.10.21 を選ぶ。",
          c: [
            { id: "dhcp-binding", l: "DHCP バインディング", ly: "L7", v: "192.168.10.21 ⇔ 00:00:5E:00:53:21", r: "サーバー側の貸し出し記録。スイッチのバインディングテーブルは、これをポートと VLAN 付きで写したもの。" },
            { id: "dhcp-opt", l: "DHCP オプション", tc: ["ccna"], ly: "L7", v: "3 ルーター・6 DNS・51 リース時間・54 サーバー ID", r: "配る設定は番号付きのオプションで入れる。偽物も同じ形で入れてくるので、中身では見分けられない。", c: [
              { id: "dhcp-sid", l: "サーバー ID", ly: "L7", v: "192.168.20.10", r: "PC は REQUEST にこの値を入れて、どのサーバーの OFFER を選んだかを知らせる。" },
            ] },
            { id: "dhcp-pool", l: "プールの枯渇", t: false, ly: "L7", d: "DHCP サーバーの貸せるアドレスが残っていない状態。新しい端末は OFFER をもらえない。", s: [RFC(2131, "DHCP")], r: "枯渇攻撃のねらい。スイッチの入口で止めれば、ここまで大量の DISCOVER が来ない。", rel: ["atk-starve"] },
            { id: "dhcp-echo", l: "オプション 82 の折り返し", t: false, ly: "L7", d: "オプション 82 を受け取った DHCP サーバーが、答えにその中身をそのまま入れて返すこと。書き足した機器が外してから端末へ渡す。", s: [RFC(3046, "オプション 82")], r: "OFFER と ACK に回線 ID とリモート ID が付いて戻る。アクセススイッチが外して PC に渡す。" },
            { id: "hdr-dhcp", hdr: "dhcp" }, { id: "hdr-udp", hdr: "udp" }, { id: "hdr-ip4", hdr: "ip4" },
          ],
        },
        { id: "dhcp-v6", l: "DHCPv6 サーバー", full: "DHCPv6 サーバー（本物）", t: false, ly: "L7", ip: 6, v: "2001:db8:a:10::21 を貸す", d: "IPv6 のアドレスや DNS サーバーを、どの DUID に何を貸したか覚えながら配るサーバー。", s: [RFC(8415, "DHCPv6")], r: "Relay-Reply で Advertise と Reply を返す。アクセススイッチの device-role server のポートから届くので通る。" },
      ],
    },
    {
      id: "radius", l: "RADIUSサーバー", full: "RADIUS サーバー（VLAN 20）", zone: "srvroom", col: 1, row: 2, icon: "server", t: "RADIUS",
      r: "802.1X の認証サーバー。アクセススイッチ（オーセンティケーター）から届く EAP を確かめ、ポートを開けてよいかを答える。",
      c: [
        { id: "rad-auth", l: "サプリカント・オーセンティケーター・認証サーバー", full: "802.1X の3つの役", ly: "L2", r: "PC・アクセススイッチ・RADIUS サーバー。スイッチは EAPOL と RADIUS の間で EAP を取り次ぐだけ。" },
        { id: "rad-eaptls", l: "EAP-TLS", ly: "L7", r: "社員の PC の証明書で確かめる。証明書のない家庭用ルーターや私物は通らない。" },
        { id: "rad-secret", l: "共有の秘密", tc: ["ccna"], ly: "L7", r: "アクセススイッチと RADIUS サーバーが同じ値を持ち、やり取りが本物かを確かめる。" },
        { id: "rad-msg", l: "RADIUS のメッセージ", ly: "L7", v: "Access-Request → Access-Accept", r: "Accept でポートを開け、Reject なら閉じたまま。" },
        { id: "rad-coa", l: "CoA", ly: "L7", r: "つないだ後でも、怪しい機器のポートを RADIUS から止めたり VLAN を替えたりできる。" },
        { id: "rad-dynvlan", l: "動的 VLAN", ly: "L2", v: "社員 → VLAN 10", r: "認証の結果でポートの VLAN を決める。スヌーピングと DAI はその VLAN で動く。" },
      ],
    },
  ],

  links: [["pc", "accsw"], ["rogue", "accsw"], ["atk", "accsw"], ["accsw", "core"], ["core", "dhcp"], ["core", "radius"]],

  steps: [
    { t: "社員の PC を執務室のポート Gi1/0/5 につなぐ。802.1X で PC が EAPOL で証明書を出し、スイッチが RADIUS へ取り次ぐ。通るとポートが authorized になり、VLAN 10 に入る。", path: ["pc", "accsw", "core", "radius"], on: ["pc-supp", "sw-dot1x", "sw-portstate", "rad-auth", "rad-eaptls", "rad-dynvlan", "sw-access"] },
    { t: "ポートセキュリティが最初のフレームの送信元 00:00:5E:00:53:21 を覚える（スティッキー学習）。このポートで使える MAC は1つだけ。", path: ["pc", "accsw"], on: ["sw-psec", "sw-max", "sw-sticky"] },
    { ip: 4, t: "PC が DHCPDISCOVER をブロードキャストで出す。スヌーピングは chaddr と送信元 MAC が同じかを確かめ、オプション 82（回線 ID・リモート ID）を書き足してトランクへ。L3 スイッチがリレーして DHCP サーバーへ届ける。", path: ["pc", "accsw", "core", "dhcp"], pk: [
      { seg: ["pc", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "10（タグなし）", "chaddr": "00:00:5E:00:53:21", "giaddr": "0.0.0.0", "オプション 82": "なし" },
      { seg: ["accsw", "core"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "10（トランクではタグ 10）", "chaddr": "00:00:5E:00:53:21", "giaddr": "0.0.0.0", "オプション 82": "回線 ID：Vlan10 Gi1/0/5・リモート ID：スイッチの MAC", note: "スヌーピングがオプション 82 を書き足す。giaddr は 0 のまま。" },
      { seg: ["core", "dhcp"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:02", sip: "192.168.20.1", dip: "192.168.20.10", sport: "67", dport: "67", "VLAN": "20", "chaddr": "00:00:5E:00:53:21", "giaddr": "192.168.10.1", "オプション 82": "そのまま運ぶ", note: "リレーがユニキャストに作り直し、giaddr に受けた側の住所を入れる。Vlan10 を trusted にしてあるので捨てない。" },
    ], on: ["pc-dhcp", "pc-dora", "pc-discover", "pc-chaddr", "sw-snoop", "sw-macver", "sw-opt82", "sw-cid", "core-relay", "core-giaddr", "core-relaytrust"] },
    { ip: 4, t: "同じ DISCOVER は VLAN 10 の全ポートに広がり、会議室の家庭用ルーターにも届く。家庭用ルーターはすぐに「192.168.0.2 をどうぞ、ゲートウェイは 192.168.0.1」と OFFER を返す。", path: ["accsw", "rogue"], on: ["sw-access", "rg-dhcpd", "rg-offer", "sw-roguedhcp"] },
    { ip: 4, t: "偽の OFFER は信頼しないポート Gi1/0/20 から来たので、スヌーピングが捨てて syslog に残す。PC には届かない。", path: ["rogue", "accsw"], pk: [
      { seg: ["rogue", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:99", sip: "192.168.0.1", dip: "255.255.255.255", ttl: "64", sport: "67", dport: "68", "VLAN": "10", "yiaddr": "192.168.0.2", "ゲートウェイ（オプション 3）": "192.168.0.1", "スヌーピングの判定": "Gi1/0/20 は信頼しない → 捨てる", note: "サーバーのメッセージが信頼しないポートから来たので、中身は見ずに捨てる。" },
    ], on: ["sw-untrust", "sw-roguedhcp", "sw-snooplog", "rg-offer", "rg-mitm", "pc-gw"] },
    { ip: 4, t: "本物の DHCP サーバーが giaddr を見てスコープから 192.168.10.21 を選び、オプション 82 を折り返して OFFER を返す。信頼ポート Gi1/0/48 から来るので通し、スイッチがオプション 82 を外して PC へ渡す。", path: ["dhcp", "core", "accsw", "pc"], pk: [
      { seg: ["dhcp", "core"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:40", sip: "192.168.20.10", dip: "192.168.10.1", sport: "67", dport: "67", "yiaddr": "192.168.10.21", "オプション 82": "折り返し" },
      { seg: ["core", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:01", sip: "192.168.10.1", dip: "255.255.255.255", sport: "67", dport: "68", "VLAN": "10（タグ 10）", "yiaddr": "192.168.10.21", "オプション 82": "折り返し", note: "リレーが VLAN 10 へ出し直す。" },
      { seg: ["accsw", "pc"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:01", sip: "192.168.10.1", dip: "255.255.255.255", sport: "67", dport: "68", "VLAN": "10（タグなし）", "yiaddr": "192.168.10.21", "オプション 82": "なし", "スヌーピングの判定": "Gi1/0/48 は信頼 → 通す", note: "書き足したスイッチが外してから PC に渡す。" },
    ], on: ["pc-offer", "dhcp-scope", "dhcp-echo", "sw-trust", "sw-opt82", "sw-trunk"] },
    { ip: 4, t: "PC が REQUEST を出し、サーバーが ACK を返す。スヌーピングは ACK を見てバインディングテーブルに「00:00:5E:00:53:21・192.168.10.21・86400 秒・VLAN 10・Gi1/0/5」を足す。", path: ["pc", "accsw", "core", "dhcp", "core", "accsw", "pc"], on: ["pc-request", "pc-ack", "pc-lease", "sw-binding", "pc-addr", "pc-ipconf"] },
    { ip: 4, t: "情シスが show ip dhcp snooping binding で行を確かめる。表はデータベースエージェントでフラッシュにも書き、再起動しても読み戻せるようにしておく。", path: ["accsw"], on: ["sw-showbind", "sw-dbagent", "sw-static"] },
    { ip: 6, t: "IPv6 では PC がルーター要請を出す。L3 スイッチの RA（M フラグ 1）は device-role router の Gi1/0/48 から来るので RA ガードを通る。", path: ["pc", "accsw", "core", "accsw", "pc"], on: ["pc-rs", "core-ra", "core-mflag", "sw-fhs", "sw-raguard", "sw-role", "pc-gw"] },
    { ip: 6, t: "家庭用ルーターも RA を出す。Gi1/0/20 は device-role host なので、RA ガードが捨てる。PC のゲートウェイは fe80::1 のまま。", path: ["rogue", "accsw"], pk: [
      { seg: ["rogue", "accsw"], dmac: "33:33:00:00:00:01", smac: "00:00:5E:00:53:99", sip: "fe80::99", dip: "ff02::1", ttl: "255", "ICMPv6": "Type 134（RA）", "プレフィックス": "2001:db8:ff::/64", "RA ガードの判定": "Gi1/0/20 は host → 捨てる", note: "ホップリミット 255 の RA は同じリンクからしか来ないが、そのリンクの中の偽物はスイッチでしか止められない。" },
    ], on: ["rg-ra", "sw-raguard", "sw-role"] },
    { ip: 6, t: "PC が DHCPv6 の Solicit を ff02::1:2 に出す。家庭用ルーターの Advertise は DHCPv6 ガード（device-role client）が捨て、L3 スイッチがリレーした本物の答えだけが届く。Reply で 2001:db8:a:10::21 が決まり、SISF が表に記録する。", path: ["pc", "accsw", "core", "dhcp", "core", "accsw", "pc"], pk: [
      { seg: ["pc", "accsw"], dmac: "33:33:00:01:00:02", smac: "00:00:5E:00:53:21", sip: "fe80::21", dip: "ff02::1:2", sport: "546", dport: "547", "DHCPv6": "Solicit" },
      { seg: ["core", "dhcp"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:02", sip: "2001:db8:a:20::1", dip: "2001:db8:a:20::10", sport: "547", dport: "547", "DHCPv6": "Relay-Forward（中に Solicit）", note: "リレーが包み直してユニキャストで送る。" },
      { seg: ["accsw", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: "fe80::1", dip: "fe80::21", sport: "547", dport: "546", "DHCPv6": "Reply（2001:db8:a:10::21）", "DHCPv6 ガードの判定": "Gi1/0/48 は server → 通す", note: "SISF がこの Reply を見てバインディング表に足す。" },
    ], on: ["pc-v6", "pc-stateful", "pc-duid", "core-v6relay", "dhcp-v6", "rg-dhcp6", "sw-dhcp6guard", "sw-sisf"] },
    { ip: 4, t: "PC がゲートウェイ 192.168.10.1 の MAC を ARP で聞く。DAI は送信者 IP 192.168.10.21 と送信者 MAC 00:00:5E:00:53:21 が Gi1/0/5 の表の行と合うので通す。答えは DAI の信頼ポートから来る。", path: ["pc", "accsw", "core", "accsw", "pc"], pk: [
      { seg: ["pc", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "ARP": "リクエスト", "送信者 IP／MAC": "192.168.10.21／00:00:5E:00:53:21", "ターゲット IP": "192.168.10.1", "DAI の判定": "表と一致 → 通す" },
      { seg: ["core", "accsw"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", "ARP": "リプライ", "送信者 IP／MAC": "192.168.10.1／00:00:5E:00:53:01", "DAI の判定": "信頼ポート → 調べない" },
    ], on: ["pc-arp", "pc-arpcache", "sw-dai", "sw-daitrust", "core-svi"] },
    { ip: 4, t: "会議室の Gi1/0/21 に持ち込みノート PC がつながる。会議室のポートはまだ 802.1X を入れておらず、DHCP で正しく 192.168.10.66 をもらう。表に Gi1/0/21 の行ができる。", path: ["atk", "accsw", "core", "dhcp"], on: ["sw-binding", "sw-access", "sw-portstate"] },
    { ip: 4, t: "ノート PC が「192.168.10.1 の MAC は 00:00:5E:00:53:66」とうその ARP（GARP）を出す。DAI は Gi1/0/21 に 192.168.10.1 の行がないので捨て、%SW_DAI-4-DHCP_SNOOPING_DENY を出す。PC の ARP キャッシュは正しいまま。", path: ["atk", "accsw"], pk: [
      { seg: ["atk", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:66", "ARP": "GARP（リプライ）", "送信者 IP／MAC": "192.168.10.1／00:00:5E:00:53:66", "DAI の判定": "Gi1/0/21 の行は 192.168.10.66 だけ → 捨てる", note: "IP とポートの組が表と食い違う。うその ARP は PC まで届かない。" },
    ], on: ["atk-arpspoof", "atk-garp", "atk-sha", "sw-dai", "sw-validate", "sw-showdai", "pc-arpcache"] },
    { t: "今度は送信元を社員の PC の 192.168.10.21（2001:db8:a:10::21）と偽ってサーバーへ送る。IP ソースガード（IPv6 は IPv6 ソースガード）が Gi1/0/21 の表の行と比べ、合わないので捨てる。", path: ["atk", "accsw"], pk: [
      { seg: ["atk", "accsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:66", sip: ["192.168.10.21", "2001:db8:a:10::21"], dip: ["192.168.20.10", "2001:db8:a:20::10"], ttl: "64", "表の行（Gi1/0/21）": ["192.168.10.66", "（DHCPv6 で借りた住所だけ）"], "判定": "送信元が表にない → 捨てる" },
    ], on: ["atk-ipspoof", "sw-ipsg", "sw-maccheck", "sw-v6sg", "sw-sisf"] },
    { ip: 4, t: "ノート PC が chaddr を毎回変えた DISCOVER を大量に出す（DHCP 枯渇攻撃）。送信元 MAC と chaddr が合わないので、MAC アドレスの照合が全部捨てる。", path: ["atk", "accsw"], on: ["atk-starve", "sw-macver", "dhcp-pool"] },
    { ip: 4, t: "送信元 MAC も一緒に変え始めると、2つ目の MAC でポートセキュリティの違反になる。1秒に 10 を超える DISCOVER でもレート制限にかかる。どちらでも Gi1/0/21 は err-disabled になり、リンクが落ちる。", path: ["atk", "accsw"], on: ["atk-macspoof", "sw-psec", "sw-viol", "sw-shutdown", "sw-rate", "sw-errcause", "sw-errdis"] },
    { t: "違反時の動きを比べる。protect は黙って捨てる、restrict は捨てて違反カウンターと syslog・SNMP トラップで知らせる、shutdown（既定）はポートごと止める。会議室は shutdown にした。", path: ["accsw"], on: ["sw-viol", "sw-protect", "sw-restrict", "sw-shutdown"] },
    { t: "情シスが show interfaces status err-disabled で止まったポートと原因を見て、ノート PC と家庭用ルーターを外させる。errdisable recovery を原因ごとに設定してあれば 300 秒後に自動で戻る。", path: ["accsw"], on: ["sw-errdis", "sw-errcause", "sw-errrec", "sw-recint"] },
    { t: "会議室のポートにも 802.1X（single-host、MAB は登録した機器だけ）を入れる。次に家庭用ルーターをつながれても EAPOL を話さず、MAB でも登録がないので unauthorized のまま。DHCP の OFFER を出す前に締め出される。", path: ["rogue", "accsw", "core", "radius"], on: ["sw-dot1x", "sw-portstate", "sw-mab", "sw-hostmode", "rad-auth"] },
    { t: "まとめ：802.1X は誰がつなぐか、ポートセキュリティは何台か、DHCP スヌーピング・RA ガード・DHCPv6 ガードは誰がサーバーやルーターを名乗ってよいか、DAI と IP ソースガードは言っている住所が本当かを確かめる。どれも入口のアクセススイッチで止める。", path: ["accsw"], on: ["sw-snoop", "sw-binding", "sw-dai", "sw-ipsg", "sw-psec", "sw-fhs", "sw-dot1x"] },
  ],

  faults: [
    {
      id: "uplink-untrusted", l: "上りのポートを信頼にし忘れ、本物の OFFER まで捨てる",
      after: 3,
      at: "accsw",
      steps: [
        { ip: 4, t: "スヌーピングを有効にしたが、Gi1/0/48 に ip dhcp snooping trust を書き忘れた。本物のサーバーの OFFER も信頼しないポートから来たことになり、スイッチが捨てる。", path: ["dhcp", "core", "accsw"], on: ["sw-trust", "sw-untrust", "sw-snooplog", "pc-offer"] },
        { ip: 4, t: "PC は DISCOVER を何度か出し直すが答えがない。バインディングテーブルも空のまま。", path: ["pc", "accsw"], on: ["pc-discover", "sw-binding"] },
        { ip: 4, t: "PC は 169.254.x.x を自分で付け、画面には「インターネットなし」と出る。会議室の家庭用ルーターを外しても直らない。", path: ["pc"], on: ["pc-apipa", "pc-addr"] },
        { ip: 6, t: "IPv6 でも同じまちがい。HOST と CLIENT の方針を VLAN 10 全体に付け、Gi1/0/48 に ROUTER と SERVER の方針を付け忘れた。上りも device-role host・client 扱いになり、本物の RA と DHCPv6 の答えまで捨てる。", path: ["core", "accsw"], on: ["sw-raguard", "sw-dhcp6guard", "sw-role", "core-ra"] },
        { ip: 6, t: "PC はリンクローカルアドレスしか持てず、デフォルトゲートウェイもない。画面には「インターネットなし」と出る。", path: ["pc"], on: ["pc-gua", "pc-gw", "pc-rs"] },
      ],
      check: "IPv4 は show ip dhcp snooping で Gi1/0/48 が trusted に並んでいるかを見る。syslog に Gi1/0/48 の DHCP_SNOOPING_UNTRUSTED_PORT が出ていれば、そのポートに ip dhcp snooping trust を入れる。IPv6 は show ipv6 nd raguard policy と show ipv6 dhcp guard policy で Gi1/0/48 の device-role を確かめる。",
    },
    {
      id: "relay-drops-opt82", l: "オプション 82 付きの DISCOVER を、リレーの L3 スイッチが捨てる",
      after: 2,
      at: "core",
      steps: [
        { ip: 4, t: "アクセススイッチが既定どおりオプション 82 を書き足し、giaddr 0.0.0.0 のまま DISCOVER をトランクへ出す。", path: ["pc", "accsw", "core"], on: ["pc-discover", "sw-opt82", "sw-cid"] },
        { ip: 4, t: "L3 スイッチの Vlan10 に ip dhcp relay information trusted がない。リレーは「giaddr が 0 なのにオプション 82 が付いている」パケットを、既定どおり捨てる。DHCP サーバーには何も届かない。", path: ["core"], on: ["core-relay", "core-relaytrust", "core-giaddr"] },
        { ip: 4, t: "スヌーピングを入れた日から、VLAN 10 の PC が全部 169.254.x.x になる。リースが残っている PC も、延長の時刻を過ぎると次々に外れる。", path: ["pc"], on: ["pc-apipa", "pc-lease"] },
        { ip: 6, t: "オプション 82 は IPv4 の DHCP だけの話なので、IPv6 の RA と DHCPv6 はふつうに通り、PC は 2001:db8:a:10::21 をもらえる。", path: ["pc", "accsw", "core", "dhcp"], on: ["pc-v6", "core-v6relay", "dhcp-v6"] },
        { ip: 6, t: "ところが IPv4 は 169.254.x.x のまま。IPv4 しか話さない社内のシステムだけが開けず、「一部だけ使えない」と問い合わせが来る。", path: ["pc"], on: ["pc-apipa", "pc-gua"] },
      ],
      check: "アクセススイッチの show ip dhcp snooping statistics で転送はしているのに、DHCP サーバー側に DISCOVER が来ていない → 途中のリレーを疑う。L3 スイッチの Vlan10 に ip dhcp relay information trusted（全体なら trust-all）を入れるか、アクセススイッチで no ip dhcp snooping information option にする。",
    },
    {
      id: "binding-lost", l: "スイッチの再起動でバインディングが消え、DAI が正しい PC の ARP まで捨てる",
      after: 12,
      at: "accsw",
      steps: [
        { ip: 4, t: "停電でアクセススイッチが再起動した。データベースエージェントを設定していなかったので、バインディングテーブルは空になる。PC はリースが残っているので DORA をやり直さない。", path: ["accsw"], on: ["sw-binding", "sw-dbagent", "pc-lease", "pc-t1"] },
        { ip: 4, t: "PC がゲートウェイの ARP を出すと、DAI は表に Gi1/0/5 の行がないので捨てる。IP ソースガードも送信元 192.168.10.21 のパケットを捨てる。", path: ["pc", "accsw"], on: ["sw-dai", "sw-showdai", "sw-ipsg", "pc-arp"] },
        { ip: 4, t: "リンクは上がっていて住所もあるのに、どこにもつながらない。T1 の延長の時刻（最大 12 時間後）まで、社員の画面には「インターネットなし」が出続ける。", path: ["pc"], on: ["pc-addr", "pc-t1"] },
        { ip: 6, t: "再起動で SISF の表も消え、IPv6 ソースガードが PC の 2001:db8:a:10::21 からのパケットを捨てる。", path: ["pc", "accsw"], on: ["sw-sisf", "sw-v6sg", "pc-gua"] },
        { ip: 6, t: "SISF は DHCPv6 だけでなく近隣探索（NS・NA）からも表を作り直すので、PC が次にゲートウェイへ近隣要請を出すと戻る。それまでの間、IPv6 の通信が止まって見える。", path: ["pc", "accsw", "core"], on: ["sw-nd", "sw-sisf", "pc-ncache"] },
      ],
      check: "show ip dhcp snooping binding が空で、show ip arp inspection の破棄数が増えていればこれ。PC で ipconfig /release と /renew をすると DORA から表ができて戻る。再発を防ぐには ip dhcp snooping database flash:… で表を保存する。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（802.1Q タグ付き）", src: [{ label: "IEEE 802.1 作業部会「802.1Q - Bridges and Bridged Networks」", href: "https://www.ieee802.org/1/pages/802.1Q.html" }],
      fields: [
        ["宛先MACアドレス", 48, "DISCOVER は FF:FF:FF:FF:FF:FF なので VLAN 10 の全ポートに届く。"],
        ["送信元MACアドレス", 48, "ポートセキュリティが数え、スヌーピングが chaddr と比べる欄。"],
        ["TPID", 16, "0x8100。トランク Gi1/0/48 の上だけで付く。"],
        ["PCP・DEI・VID", 16, "VID は 10。スヌーピングと DAI は VLAN ごとに有効にする。"],
        ["タイプ", 16, "IPv4 は 0x0800、ARP は 0x0806、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケットか ARP。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    arp: {
      title: "ARP（DAI が見る欄）", src: [RFC(826, "ARP"), DAI],
      fields: [
        ["ハードウェアタイプ", 16, "Ethernet は 1。"], ["プロトコルタイプ", 16, "IPv4 は 0x0800。"],
        ["ハードウェア長", 8, "6。"], ["プロトコル長", 8, "4。"],
        ["オペレーション", 16, "1 がリクエスト、2 がリプライ。DAI はどちらも調べる。"],
        ["送信者MACアドレス", 48, "DAI が表と比べる。攻撃者は 00:00:5E:00:53:66 を入れる。validate src-mac は Ethernet の送信元 MAC とも比べる。"],
        ["送信者IPアドレス", 32, "DAI が表と比べる。攻撃者は 192.168.10.1 と偽る。"],
        ["ターゲットMACアドレス", 48, "リクエストでは 0。validate dst-mac はリプライでこの欄を見る。"],
        ["ターゲットIPアドレス", 32, "聞きたい相手の IP。"],
      ],
    },
    dhcp: {
      title: "DHCP メッセージ（スヌーピングが見る欄）", src: [RFC(2131, "DHCP"), RFC(3046, "オプション 82")],
      fields: [
        ["op", 8, "1 が要求（クライアントから）、2 が応答（サーバーから）。2 が信頼しないポートから来たら捨てる。"],
        ["htype", 8, "Ethernet は 1。"], ["hlen", 8, "6。"], ["hops", 8, "リレーを越えるたびに増える。"],
        ["xid", 32, "1回のやり取りを見分ける番号。"],
        ["secs", 16, "探し始めてからの秒数。"], ["flags", 16, "先頭ビットがブロードキャストフラグ。"],
        ["ciaddr", 32, "延長のときの自分の住所。"], ["yiaddr", 32, "サーバーが貸す住所。本物は 192.168.10.21、偽物は 192.168.0.2。"],
        ["siaddr", 32, "次に使うサーバー（ネットワーク起動用）。"], ["giaddr", 32, "リレーの住所 192.168.10.1。信頼しないポートで 0 以外なら捨てる。"],
        ["chaddr", 128, "クライアントの MAC（先頭6バイト）。送信元 MAC と比べる。"],
        ["sname", 512, "サーバー名（64バイト）。"], ["file", 1024, "起動ファイル名（128バイト）。"],
        ["options", 0, "マジッククッキーの後に、53 メッセージタイプ・51 リース時間・3 ルーター・82 リレーエージェント情報などが続く。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー（IP ソースガードが見る欄）", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ふつう 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度と混雑の通知。"], ["全長", 16, "ヘッダーとデータを合わせた長さ。"],
        ["識別子", 16, "フラグメントの断片どうしを見分ける番号。"], ["フラグ", 3, "DF と MF。"],
        ["フラグメントオフセット", 13, "断片の位置。"], ["TTL", 8, "64 で送り出す。"],
        ["プロトコル", 8, "UDP は 17。DHCP は UDP に乗る。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "DISCOVER では 0.0.0.0。IP ソースガードはこの欄を表と比べる。"], ["宛先IPアドレス", 32, "DISCOVER では 255.255.255.255。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "クライアントは 68、サーバーとリレーは 67。"], ["宛先ポート", 16, "サーバー宛ては 67、クライアント宛ては 68。"],
        ["長さ", 16, "ヘッダーとデータの長さ。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "基本ヘッダー40バイトの後ろの長さ。"],
        ["次ヘッダー", 8, "ICMPv6 は 58、UDP は 17。RA ガードは 58 の Type 134 を見る。"], ["ホップリミット", 8, "RA は 255 で送る。受け手は 255 以外の RA を捨てる。"],
        ["送信元IPアドレス", 128, "RA はリンクローカルアドレス（本物は fe80::1）。"], ["宛先IPアドレス", 128, "RA は ff02::1、Solicit は ff02::1:2。"],
      ],
    },
    ra: {
      title: "ICMPv6 ルーター広告（RA ガードが止めるメッセージ）", src: [RFC(4861, "IPv6 の近隣探索"), RFC(6105, "RA ガード")],
      fields: [
        ["タイプ", 8, "134。"], ["コード", 8, "0。"], ["チェックサム", 16, "疑似ヘッダーも含めて計算する。"],
        ["Cur Hop Limit", 8, "端末が使うホップリミットの勧め。"],
        ["M", 1, "1 ならアドレスを DHCPv6 でもらう。この会社は 1。"], ["O", 1, "1 なら DNS などをステートレス DHCPv6 でもらう。"],
        ["予約", 6, "0。"],
        ["Router Lifetime", 16, "0 以外なら送り主をデフォルトゲートウェイにする。偽の RA が危ないのはこの欄のため。"],
        ["Reachable Time", 32, "近隣を到達可能とみなす時間。"], ["Retrans Timer", 32, "近隣要請を出し直す間隔。"],
        ["オプション", 0, "プレフィックス情報・送信元リンク層アドレス・MTU など。"],
      ],
    },
  },
};
