/*
  シナリオ：那覇の大学の研究棟で、有線 LAN の差し込み口につなぐと 802.1X で認証され、研究室の VLAN に入る。
            プリンターは MAB で、知らない機器はゲスト VLAN へ

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は有線の NAC：サプリカント・オーセンティケーター（アクセススイッチ）・認証サーバー（RADIUS）の3つの役、
  EAPOL（イーサタイプ 0x888E・宛先 01:80:C2:00:00:03）、EAP-TLS と PEAP、RADIUS の Access-Request／Challenge／Accept／Reject、
  属性で渡すダイナミック VLAN（Tunnel-Private-Group-ID）と dACL、未認証のポート、MAB、ゲスト VLAN と認証失敗 VLAN、
  再認証のタイマー、CoA（RFC 5176）、マルチドメイン認証（電話と PC）、ポートセキュリティとの違い、MAC のなりすましの弱さ。
  無線の 802.1X と 4ウェイハンドシェイクは wifi、TACACS+ での機器の管理は aaa、DHCP スヌーピングは snoop、
  LLDP・CDP と音声 VLAN の配り方は lldp、冗長化と DHCP リレーは campus が受け持つので、ここでは深入りしない。
  例の値は私設アドレスと、RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx・RFC 2606 に準じた example.jp を使う。
  宛先 MAC の 01:80:C2:00:00:03（802.1X の PAE のグループアドレス）とイーサタイプ 0x888E は規格で決まった値なので、そのまま書く。

  この例の値
    研究室 VLAN 110   10.86.110.0/24・2001:db8:86:110::/64   ゲートウェイ（コアの L3 スイッチの SVI）.1・fe80::1、研究室の PC 10.86.110.21・2001:db8:86:110::21
    音声 VLAN 120（IP 電話）・プリンター VLAN 130・ゲスト VLAN 900・認証失敗 VLAN 910・隔離 VLAN 950・ポートに書いた VLAN 999（どこにも出ない）
    サーバー VLAN 10  10.86.10.0/24・2001:db8:86:10::/64     RADIUS サーバー .12、研究棟のサーバー .50（2001:db8:86:10::50）
    管理 VLAN 99      10.86.99.0/24                           アクセススイッチ .11（RADIUS クライアントの送信元）
    MAC：PC 00:00:5E:00:53:21・IP 電話 :31・プリンター :41・持ち込みノート PC :66・アクセススイッチ（管理）:0B
         コアの SVI Vlan110 :01・Vlan10 :02・Vlan99 :09・RADIUS サーバー :12・研究棟のサーバー :50
    つなぎ方：IP 電話はアクセススイッチ Gi1/0/7、PC は電話の PC ポート、プリンターは Gi1/0/15、持ち込み PC は Gi1/0/21、
              アクセススイッチの Gi1/0/48 がコアの L3 スイッチへのトランク

  アクセススイッチの設定（抜き出し）
    aaa new-model / aaa authentication dot1x default group radius / aaa authorization network default group radius
    aaa accounting dot1x default start-stop group radius / dot1x system-auth-control
    radius server RAD1 … address ipv4 10.86.10.12 auth-port 1812 acct-port 1813 / key（共有の秘密）
    aaa server radius dynamic-author … client 10.86.10.12 server-key …（CoA を UDP 3799 で受ける）
    interface Gi1/0/1-47 … switchport mode access / switchport access vlan 999 / switchport voice vlan 120
      authentication host-mode multi-domain / authentication order dot1x mab / authentication port-control auto
      authentication periodic / authentication timer reauthenticate server / mab / dot1x pae authenticator
      authentication event no-response action authorize vlan 900 / authentication event fail action authorize vlan 910
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE1X = { label: "IEEE SA「IEEE 802.1X-2020（Port-Based Network Access Control）」", href: "https://standards.ieee.org/ieee/802.1X/7345/" };
const IEEE1Q = { label: "IEEE 802.1 作業部会「802.1Q - Bridges and Bridged Networks」", href: "https://www.ieee802.org/1/pages/802.1Q.html" };
const DOT1X = { label: "Cisco「Configuring IEEE 802.1x Port-Based Authentication」（Catalyst 9300、IOS XE 17.9。未認証で通る通信・MAB・ゲスト VLAN・制限 VLAN・タイマー・VLAN の割り当て・MDA・dACL・Session-Timeout）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_ieee_802_1x_port_based_authentication.html" };
const CRAD = { label: "Cisco「Configuring RADIUS」（Catalyst 9300、IOS XE 17.9。CoA の命令・timeout と retransmit の既定値）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_radius.html" };
const MAB = { label: "Cisco「MAC Authentication Bypass Deployment Guide」（MAC を名前とパスワードに・Service-Type＝Call-Check・既定で 90 秒・なりすましの弱さ）", href: "https://www.cisco.com/c/en/us/td/docs/solutions/Enterprise/Security/TrustSec_1-99/MAB/MAB_Dep_Guide.html" };
const MSPEAP = { label: "Microsoft「[MS-PEAP]: Protected Extensible Authentication Protocol (PEAP)」", href: "https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-peap/5308642b-90c9-4cc4-beec-fb367325c0f9" };

export default {
  id: "nac",
  order: 86,
  title: "那覇の大学の研究棟で、有線 LAN の差し込み口につなぐと 802.1X で認証され、研究室の VLAN に入る。プリンターは MAB で、知らない機器はゲスト VLAN へ",
  lead: "研究棟3階の研究室で、IP 電話の後ろの PC を壁の差し込み口につなぐ。アクセススイッチ（オーセンティケーター）は、認証が済むまで EAPOL しか通さない。PC（サプリカント）は EAP-TLS で証明書を出し、スイッチが RADIUS へ取り次ぐ。Access-Accept の属性で研究室の VLAN 110 と dACL が決まり、PC は研究棟のサーバーへ届く。802.1X を話せないプリンターは MAB で、知らない機器はゲスト VLAN へ。認証失敗 VLAN・再認証・CoA・マルチドメイン認証・ポートセキュリティとの違い・MAC のなりすましにも触れる。",
  /* 区間。全部が那覇の大学の中 */
  zones: [
    { id: "lab", label: "研究棟3階の研究室（差し込み口の先の機器）", place: "naha", line: 0 },
    { id: "idf", label: "研究棟の配線室（アクセススイッチ）", place: "naha", line: 0 },
    { id: "center", label: "情報センターのサーバー室（コアと RADIUS）", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇市国場のあたりの大学1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "大学の研究棟と情報センター", lon: 127.698, lat: 26.199, lab: "below" },
    ],
    sources: [
      { label: "旺文社 パスナビ「沖縄大学 所在地・アクセス」（那覇市国場555。場所の例として那覇市国場のあたりを使う）", href: "https://passnavi.obunsha.co.jp/univ/5200/location/" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    IEEE1X, IEEE1Q, DOT1X, CRAD, MAB, MSPEAP,
    RFC(3748, "EAP"), RFC(3579, "RADIUS で EAP を運ぶ"), RFC(2865, "RADIUS"), RFC(2866, "RADIUS アカウンティング"),
    RFC(5216, "EAP-TLS"), RFC(5176, "RADIUS の動的な認可の変更（CoA）"), RFC(3580, "802.1X と RADIUS"), RFC(2868, "トンネルの RADIUS 属性"), RFC(2759, "MS-CHAPv2"),
    RFC(5280, "X.509 の証明書と CRL"), RFC(2131, "DHCP"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(768, "UDP"), RFC(9293, "TCP"), RFC(8011, "IPP"),
  ],
  devices: [
    /* ---------------- 研究室 ---------------- */
    {
      id: "pc", l: "研究室のPC", full: "研究室の PC（サプリカント）", zone: "lab", col: 0, row: 0, icon: "device-desktop", t: false,
      d: "研究室の学生や教員が使うパソコン。OS の 802.1X のクライアントが、大学の CA が発行した証明書で認証を受ける。",
      s: [IEEE1X],
      v: "MAC 00:00:5E:00:53:21",
      r: "このシナリオの出発点。IP 電話の PC ポートにつなぎ、EAP-TLS で認証されてから研究室の VLAN 110 で研究棟のサーバーへ届く。",
      c: [
        {
          id: "pc-supp", l: "サプリカント", tc: ["sc"], ly: "L2",
          r: "PC の中の 802.1X のクライアント。リンクが上がると EAPOL-Start を送り、スイッチの問いかけに証明書で答える。",
          rel: ["sw-auth", "rad-eap"],
          c: [
            { id: "pc-8021x", l: "IEEE 802.1X", ly: "L2", v: "IEEE 802.1X-2020", r: "差し込み口（ポート）ごとに、認証が済むまで通信を止める規格。無線と同じ仕組みを有線のスイッチで使う。" },
            {
              id: "pc-eapol", l: "EAPOL", ly: "L2",
              r: "PC とスイッチの間で EAP を運ぶ L2 の形。IP アドレスがまだなくても話せる。",
              c: [
                {
                  id: "pc-pae", l: "宛先 01:80:C2:00:00:03", t: false, ly: "L2", v: "01:80:C2:00:00:03",
                  d: "802.1X の PAE（ポートアクセスエンティティ）宛てのグループ MAC アドレス。ブリッジはこの宛先のフレームを先へ転送しない。",
                  s: [IEEE1X, IEEE1Q],
                  r: "相手のスイッチの MAC を知らなくても、この宛先で送ればスイッチのポートが受け取る。",
                  c: [{ id: "hdr-eapol", hdr: "eapol" }],
                },
                { id: "pc-ethertype", l: "イーサタイプ 0x888E", t: false, ly: "L2", v: "0x888E", d: "Ethernet II フレームのタイプの欄に入れる、EAPOL を表す値（PAE のイーサタイプ）。", s: [IEEE1X], r: "スイッチは未認証のポートでも、この値のフレームだけは受け取って処理する。" },
                { id: "pc-start", l: "EAPOL-Start", t: "EAPOL-Start と EAPOL-Logoff", ly: "L2", v: "パケットタイプ 1", r: "スイッチの問いかけを待たず、PC から「認証を始めたい」と送る。抜くときやログオフでは EAPOL-Logoff。" },
                { id: "pc-eapolver", l: "EAPOL のバージョン", t: false, ly: "L2", v: "3（802.1X-2010 以降）", d: "EAPOL フレームの先頭に入る版の番号。802.1X-2001 は 1、2004 は 2、2010 と 2020 は 3。", s: [IEEE1X], r: "古い版の相手とも話せるよう、受け手は知らない版でも分かる欄だけ読む。" },
              ],
            },
            {
              id: "pc-identity", l: "EAP-Response/Identity", t: false, ly: "L2", v: "host/pc21.lab.example.jp",
              d: "EAP の Request/Identity（Type 1）に答えて、自分の名前を知らせるメッセージ。認証サーバーはこの名前で方式と方針を選ぶ。",
              s: [RFC(3748, "EAP")],
              r: "PC の名前を返す。スイッチは中身を確かめず、RADIUS の User-Name に入れて渡す。",
            },
            { id: "pc-eapcode", l: "EAP のコード", ly: "L2", v: "1 Request・2 Response・3 Success・4 Failure", r: "スイッチや RADIUS が聞き（Request）、PC が答え（Response）、最後に Success か Failure が来る。", c: [{ id: "hdr-eap", hdr: "eap" }] },
          ],
        },
        {
          id: "pc-eaptls", l: "EAP-TLS", ly: "TLS",
          r: "EAP の中で TLS のハンドシェイクをして、PC と RADIUS サーバーが互いの証明書を確かめる。パスワードは使わない。",
          rel: ["rad-pki"],
          c: [
            { id: "pc-hello", l: "ClientHello", t: false, ly: "TLS", d: "TLS の最初のメッセージ。使える暗号の組み合わせと鍵を作るための値を送る。", s: [RFC(5216, "EAP-TLS")], r: "RADIUS の「EAP-TLS を始める」に答えて送る。TCP はなく、EAPOL と RADIUS が運ぶ。" },
            { id: "pc-tlsfrag", l: "EAP-TLS の断片化", t: false, ly: "TLS", d: "EAP-TLS で大きな TLS のメッセージ（証明書など）を分けて送る仕組み。L ビットで全長を、M ビットで続きがあることを知らせる。", s: [RFC(5216, "EAP-TLS")], r: "証明書は 1 フレームに入らないので、Access-Challenge を何往復もして少しずつ運ぶ。" },
            {
              id: "pc-servercert", l: "サーバー証明書の検証", t: "証明書パス検証", ly: "TLS",
              r: "RADIUS のサーバー証明書を、大学のルート CA までたどって確かめる。偽の認証サーバーに証明書を渡さないため。",
              c: [
                { id: "pc-rootca", l: "ルート証明書", ly: "TLS", v: "大学のルート CA", r: "PC に配っておいた大学の CA の証明書。ここまで署名をたどれれば信じる。" },
                { id: "pc-name", l: "サーバー名の確認", t: false, ly: "TLS", v: "radius.lab.example.jp", d: "サプリカントに、つないでよい認証サーバーの名前を設定し、証明書の名前と合うかを確かめること。", s: [RFC(5216, "EAP-TLS")], r: "同じ CA の別の証明書を持つ機器が、認証サーバーのふりをするのを防ぐ。" },
              ],
            },
            {
              id: "pc-clientcert", l: "クライアント証明書", ly: "TLS",
              r: "PC が自分の証明書と、秘密鍵で作った署名を送る。RADIUS はこれで PC が本物かを確かめる。",
              c: [{ id: "pc-x509", l: "X.509", ly: "TLS", v: "主体 host/pc21.lab.example.jp", r: "証明書の形。名前・公開鍵・有効期間・発行者の署名が入る。" }],
            },
            { id: "pc-mutual", l: "相互認証", t: false, ly: "TLS", d: "通信する両方が互いに相手を確かめること。EAP-TLS ではサーバーとクライアントの両方が証明書を出す。", s: [RFC(5216, "EAP-TLS")], r: "PC は RADIUS を、RADIUS は PC を確かめる。片方だけの認証より、偽物に強い。" },
          ],
        },
        {
          id: "pc-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4,
          r: "認証が済んでポートが開いてから、VLAN 110 で DHCP を始める。先に送っても未認証のポートで捨てられる。",
          rel: ["co-dhcpd"],
          c: [{ id: "pc-dora", l: "DORA", tc: ["ccna"], ly: "L7", r: "DISCOVER → OFFER → REQUEST → ACK。どの VLAN の住所が来るかは、認証の結果で決まる。" }],
        },
        { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "VLAN 110 のゲートウェイの RA にあるプレフィックスから、自分で IPv6 アドレスを作る。", rel: ["co-ra"] },
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.86.110.21", v6: "2001:db8:86:110::21",
          r: "研究室の VLAN 110 の住所。認証の結果で VLAN が変われば、住所の範囲も変わる。",
          c: [
            { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.0.0.0/8 の範囲", r: "学内だけで使う住所。研究棟のサーバーへは学内でルーティングするだけなので NAPT はいらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:86:110::21", r: "IPv6 では大学のプレフィックスの中の住所をそのまま使う。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.86.110.1", v6: "fe80::1", r: "研究棟のサーバーは VLAN 10 にいるので、コアの L3 スイッチの SVI に渡す。", rel: ["co-svi"] },
        { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, r: "ゲートウェイ 10.86.110.1 の MAC アドレスを調べる。認証前のポートでは ARP も通らない。" },
        { id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6, r: "ゲートウェイ fe80::1 の MAC アドレスを近隣要請と近隣広告で調べる。" },
        { id: "pc-tcp", l: "TCP", ly: "L4", v: "50000 → 443", r: "研究棟のサーバーの HTTPS（443 番）へ接続する。dACL はこの宛先とポートを見て通すかを決める。" },
        { id: "pc-frame", l: "Ethernet II", ly: "L2", tc: ["ccna"], r: "PC が出すフレームはタグなし。電話の中のスイッチもスイッチのポートも、タグを付けずに受け取る（データ VLAN）。" },
      ],
    },
    {
      id: "phone", l: "IP電話", full: "IP 電話（中に小さなスイッチ）", zone: "lab", col: 1, row: 0, icon: "device-landline-phone", t: "IP電話", tc: ["ccna"],
      r: "壁の差し込み口と PC の間に入る。電話も1台の機器として認証され、音声ドメインに入る。",
      c: [
        {
          id: "ph-mda", l: "マルチドメイン認証", t: false, ly: "L2", v: "authentication host-mode multi-domain",
          d: "1つのポートで、データの機器（PC）1台と音声の機器（IP 電話）1台を別々に認証し、それぞれ別の VLAN（ドメイン）に入れるスイッチの動き方。MDA。",
          s: [DOT1X],
          r: "電話と PC を同じ差し込み口で別々に確かめる。電話が通っても PC は通らない、ということが起きる。",
          c: [
            { id: "ph-voicevlan", l: "音声VLAN", ly: "L2", tc: ["ccna"], v: "VLAN 120", r: "電話の音声のフレームは VLAN 120 のタグを付けて送る。" },
            { id: "ph-datavlan", l: "データVLAN", ly: "L2", v: "VLAN 110（認証で決まる）", r: "電話の後ろの PC はデータのドメイン。どの VLAN かは RADIUS が返す属性で決まる。" },
            { id: "ph-dtc", l: "device-traffic-class=voice", t: false, ly: "L2", d: "Cisco の RADIUS の属性（Cisco-AVPair）の1つ。認証した機器を音声のドメインに入れるよう、サーバーがスイッチに指示する。", s: [DOT1X], r: "RADIUS がこれを返さないと、電話はデータの機器として扱われ、PC の居場所を取ってしまう。" },
          ],
        },
        { id: "ph-pcport", l: "PCポート", t: false, ly: "L2", d: "IP 電話の背面にある、PC をつなぐための口。電話の中の小さなスイッチが、PC のフレームと電話のフレームをまとめて壁の口へ送る。", s: [DOT1X], r: "PC の EAPOL も電話の中を通ってスイッチへ届く。スイッチから見ると、1つのポートの先に MAC が2つある。" },
        { id: "ph-cdp", l: "CDP", tc: ["ccna"], ly: "L2", r: "未認証のポートでも CDP は通るので、電話はスイッチから音声 VLAN の番号を知れる。" },
      ],
    },
    {
      id: "printer", l: "プリンター", full: "研究室のプリンター（MAB）", zone: "lab", col: 1, row: 1, icon: "printer", t: false,
      d: "研究室の複合機。802.1X のサプリカントを持たない（または使わない）ので、EAPOL に答えない。",
      s: [MAB],
      r: "802.1X を話せない機器の代表。スイッチが MAC アドレスで代わりに RADIUS に問い合わせる。",
      c: [
        { id: "pr-mac", l: "MACアドレス", t: "MAC アドレス", ly: "L2", v: "00:00:5E:00:53:41", r: "プリンターを見分ける唯一の手がかり。ただし設定で書き換えられる値でもある。" },
        {
          id: "pr-mab", l: "MAB", ly: "L2",
          r: "スイッチが EAPOL の返事を待ちきれなくなったら、プリンターの MAC を名前とパスワードにして RADIUS に聞く。",
          rel: ["rad-endpoint"],
          c: [
            { id: "pr-delay", l: "MAB までの待ち時間", t: false, ly: "L2", v: "既定で 90 秒", d: "802.1X を先に試すとき、EAP-Request/Identity を tx-period（30 秒）ごとに送り、max-reauth-req（2 回）の再送にも答えがなければ MAB に移る。その合計の時間。", s: [MAB, DOT1X], r: "電源を入れてから約 90 秒は通信できない。DHCP をあきらめる機器もあるので注意。" },
            { id: "pr-firstframe", l: "最初のフレームで MAC を知る", t: false, ly: "L2", d: "MAB では、スイッチがポートに届いた最初のフレームの送信元 MAC アドレスを覚え、それを使って問い合わせる。フレームの中身は通さない。", s: [DOT1X], r: "プリンターが送る DHCPDISCOVER などから MAC を拾う。" },
            { id: "pr-user", l: "User-Name＝MAC", t: false, ly: "L7", v: "00005e005341", d: "MAB の Access-Request で、MAC アドレスを12けたの小文字の16進（区切りなし）にして名前とパスワードに入れる書き方（Cisco の既定）。", s: [MAB], r: "RADIUS はこの名前を、登録した機器の表から探す。" },
            { id: "pr-calltype", l: "Service-Type＝Call-Check", t: false, ly: "L7", v: "属性 6＝10", d: "Cisco のスイッチが MAB の Access-Request に付ける印。RADIUS はこれで、人の認証ではなく MAB の問い合わせだと見分ける。", s: [MAB, RFC(2865, "RADIUS")], r: "MAC の名前でふつうのログインをさせないよう、RADIUS は Call-Check のときだけ機器の表を引く。" },
            { id: "pr-calling", l: "Calling-Station-Id", t: false, ly: "L7", v: "00-00-5E-00-53-41", d: "RADIUS の属性 31。802.1X と MAB では、端末の MAC アドレスを入れる。", s: [RFC(3580, "802.1X と RADIUS")], r: "どの機器からの問い合わせかを、RADIUS のログに残す。" },
            { id: "pr-macauth", l: "MACアドレス認証", ly: "L2", r: "応用情報で出てくる呼び名。登録済みの MAC かを認証サーバーで確かめる、MAB と同じ考え方。" },
          ],
        },
        { id: "pr-ipp", l: "印刷の通信（IPP）", t: false, ly: "L7", v: "TCP 631", d: "Internet Printing Protocol。HTTP の上で印刷の仕事を送るプロトコル。", s: [RFC(8011, "IPP")], r: "プリンター VLAN 130 の dACL では、印刷のポートだけを通す。" },
      ],
    },
    {
      id: "guest", l: "持ち込みノートPC", full: "学生の持ち込みノート PC（知らない機器）", zone: "lab", col: 1, row: 2, icon: "device-laptop", t: false,
      d: "学生が私物で持ち込んだパソコン。大学の証明書も、802.1X の設定も入っていない。",
      s: [DOT1X],
      v: "MAC 00:00:5E:00:53:66",
      r: "空いている差し込み口 Gi1/0/21 につながれる、大学が知らない機器。ゲスト VLAN に入れて学内には入れない。",
      c: [
        { id: "gu-nosupp", l: "EAPOL に答えない", t: false, ly: "L2", d: "802.1X のサプリカントが動いていない機器は、スイッチの EAP-Request/Identity を無視する。スイッチからは「返事のない機器」に見える。", s: [DOT1X], r: "返事がないので MAB に移り、そこでも知らない MAC なのでゲスト VLAN へ。" },
        {
          id: "gu-spoof", l: "MAC スプーフィング", ly: "L2",
          r: "MAC アドレスはソフトで書き換えられる。プリンターの MAC をまねれば、MAB ではプリンターとして通ってしまう。",
          c: [{ id: "gu-weak", l: "MAB の弱さ", t: false, ly: "L2", d: "MAB は MAC アドレスしか確かめないので、正しい機器の MAC をまねる（なりすます）だけで破られる。", s: [MAB], r: "だから MAB の機器には、印刷だけ通す dACL など、通れる範囲を狭く絞っておく。" }],
        },
      ],
    },
    /* ---------------- 配線室 ---------------- */
    {
      id: "accsw", l: "アクセススイッチ", full: "アクセススイッチ（オーセンティケーター）", zone: "idf", col: 0, row: 1, icon: "network", t: false,
      d: "研究棟の各階の差し込み口をまとめる L2 スイッチ。ポートごとに 802.1X と MAB を動かし、RADIUS の答えで VLAN と ACL を当てる。",
      s: [DOT1X],
      v: "管理 10.86.99.11",
      r: "このシナリオの主役。認証が済むまでポートを閉じ、EAP を RADIUS へ取り次ぎ、結果でポートを開ける。",
      c: [
        {
          id: "sw-auth", l: "オーセンティケータ", tc: ["sc"], ly: "L2",
          r: "PC と RADIUS の間に立つ。EAP の中身は分からなくてよく、運ぶのと、結果でポートを開け閉めするのが仕事。",
          c: [
            { id: "sw-roles", l: "サプリカント・オーセンティケーター・認証サーバー", full: "802.1X の3つの役", ly: "L2", r: "PC（サプリカント）・アクセススイッチ（オーセンティケーター）・RADIUS サーバー（認証サーバー）。" },
            {
              id: "sw-relay", l: "EAP と EAPOL", ly: "L2",
              r: "PC 側は EAPOL、サーバー側は RADIUS の EAP-Message に入れて、同じ EAP を運び替える。",
              c: [{ id: "sw-reqid", l: "EAP-Request/Identity", t: false, ly: "L2", v: "tx-period ごとに送る", d: "オーセンティケーターが「だれですか」と聞く EAP のメッセージ（Code 1・Type 1）。", s: [RFC(3748, "EAP"), DOT1X], r: "リンクが上がったときや EAPOL-Start を受けたときに送る。答えがなければ 30 秒ごとに送り直す。" }],
            },
            {
              id: "sw-nas", l: "RADIUSクライアント（NAS）", t: false, ly: "L7", v: "10.86.99.11",
              d: "利用者の代わりに RADIUS サーバーへ問い合わせる側の機器。NAS（Network Access Server）とも呼ぶ。",
              s: [RFC(2865, "RADIUS")],
              r: "アクセススイッチが RADIUS のクライアントになり、管理 VLAN 99 の住所から問い合わせる。",
              c: [
                { id: "sw-secret", l: "共有の秘密", tc: ["ccna"], ly: "L7", r: "スイッチと RADIUS が同じ値を持つ。応答の Authenticator と Message-Authenticator の計算に使う。" },
                { id: "sw-nasip", l: "NAS-IP-Address", t: false, ly: "L7", v: "10.86.99.11", d: "RADIUS の属性 4。問い合わせてきた NAS の IP アドレス。", s: [RFC(2865, "RADIUS")], r: "RADIUS はこの値と送信元で、登録したスイッチからの問い合わせかを確かめる。" },
              ],
            },
          ],
        },
        {
          id: "sw-port", l: "ポートの状態", t: false, ly: "L2",
          d: "802.1X のポートが、認証の前は通信を止め（unauthorized）、認証が済むと通す（authorized）こと。制御されたポートともいう。",
          s: [IEEE1X, DOT1X],
          r: "差し込み口に何をつないでも、まず閉じた状態から始まる。",
          c: [
            { id: "sw-unauth", l: "未認証のポート", t: false, ly: "L2", d: "認証が済むまでのポート。Cisco のスイッチは EAPOL・CDP・STP のフレームだけを通し、ほかは捨てる。", s: [DOT1X], r: "DHCP も ARP も通らない。だから認証の前は住所ももらえない。" },
            { id: "sw-authorized", l: "認証済みのポート", t: false, ly: "L2", d: "認証と認可が済み、端末のフレームを通すようになったポート（機器）の状態。", s: [DOT1X], r: "認可で決まった VLAN と dACL を当ててから通す。" },
            {
              id: "sw-hostmode", l: "ホストモード", t: false, ly: "L2",
              d: "1つのポートの先で、何台の機器をどう認証するかの設定。single-host・multi-host・multi-domain・multi-auth がある。",
              s: [DOT1X],
              r: "電話と PC が並ぶ差し込み口なので multi-domain にする。",
              c: [
                { id: "sw-single", l: "single-host", t: false, ly: "L2", d: "データ VLAN では1台の機器だけを認証して通すホストモード（音声 VLAN の IP 電話は別に通せる）。", s: [DOT1X], r: "PC の横にハブで2台目をつなぐと、2台目は通らない。電話と PC を別々に認証して VLAN も分けたいので multi-domain を使う。" },
                { id: "sw-multiauth", l: "multi-auth", t: false, ly: "L2", d: "1つのポートの先の機器を1台ずつ全部認証するホストモード。音声に1台、データに何台でも。", s: [DOT1X], r: "ハブで机に何台も並べる部屋向け。1台ずつ別の VLAN にはできない。" },
              ],
            },
          ],
        },
        {
          id: "sw-order", l: "認証の順番", t: false, ly: "L2", v: "authentication order dot1x mab",
          d: "1つのポートで、まず 802.1X を試し、答えがなければ MAB に移る、という方式の順番。",
          s: [DOT1X, MAB],
          r: "PC は 802.1X で、プリンターは MAB で、どちらも同じ差し込み口の設定で受け付ける。",
          c: [
            {
              id: "sw-timer", l: "802.1X のタイマー", ly: "L2",
              r: "問いかけの間隔と回数で、MAB に移るまでの時間や、失敗したあと待つ時間が決まる。",
              c: [
                { id: "sw-txperiod", l: "tx-period", t: false, ly: "L2", v: "30 秒", d: "EAP-Request/Identity に答えがないとき、送り直すまでの間隔。", s: [DOT1X], r: "短くすれば MAB に早く移るが、起動の遅い PC を取りこぼす。" },
                { id: "sw-maxreq", l: "max-reauth-req", t: false, ly: "L2", v: "2 回", d: "EAP-Request/Identity を送り直す回数の上限。", s: [DOT1X], r: "30 秒 ×（1＋2 回）で、MAB まで約 90 秒。" },
                { id: "sw-quiet", l: "quiet-period", t: false, ly: "L2", v: "60 秒", d: "認証に失敗したあと、次の認証を始めるまで待つ時間。", s: [DOT1X], r: "パスワードを何度も試す攻撃を遅くする。" },
              ],
            },
            { id: "sw-mactable", l: "MACアドレステーブル", t: "MAC アドレステーブル", ly: "L2", r: "認証が済んだ機器の MAC だけを、そのポートと VLAN で覚える。未認証の機器の MAC は通さない。" },
          ],
        },
        {
          id: "sw-dynvlan", l: "ダイナミックVLAN", ly: "L2", tc: ["ccna"], v: "VLAN 110",
          r: "ポートに書いた VLAN ではなく、RADIUS が返した VLAN に入れる。どの差し込み口でも、研究室の人は研究室の VLAN に入る。",
          rel: ["rad-tunnel", "rad-dynvlan"],
          c: [
            { id: "sw-accessvlan", l: "アクセスポート", ly: "L2", v: "設定は VLAN 999", r: "RADIUS が VLAN を返さないときに使う VLAN。どこにもつながらない 999 にしておく。" },
            { id: "sw-authvlan", l: "認証VLAN", ly: "L2", r: "応用情報での呼び名。利用者を認証して、その人に合う VLAN に動的に入れる。" },
            { id: "sw-guest", l: "ゲスト VLAN", ly: "L2", v: "VLAN 900（インターネットだけ）", r: "EAPOL に答えない機器や、MAB でも通らなかった機器を入れる。学内のサーバーには届かない。" },
            { id: "sw-restricted", l: "認証失敗VLAN", full: "認証失敗 VLAN（制限 VLAN）", t: "制限 VLAN", ly: "L2", v: "VLAN 910（既定で 3 回失敗）", r: "802.1X には答えたが、パスワードや証明書が違った機器を入れる。案内のページだけ見せる。" },
            { id: "sw-critical", l: "クリティカル VLAN", ly: "L2", v: "この研究棟では未設定", r: "RADIUS に届かないときに機器を入れる VLAN。設定していないと、サーバーが落ちたとき誰も入れない。" },
            { id: "sw-vlandb", l: "VLANデータベース", ly: "L2", r: "RADIUS が返した VLAN が、このスイッチの VLAN の一覧にないと、認可に失敗する。" },
          ],
        },
        {
          id: "sw-dacl", l: "dACL", full: "dACL（ダウンローダブル ACL）", t: false, ly: "L3", v: "ACL-LAB：VLAN 10 のサーバーへの 443・445 だけ許可",
          d: "802.1X や MAB で認証した機器ごとに、RADIUS サーバーから中身を受け取ってポートに当てる ACL。",
          s: [DOT1X],
          r: "VLAN だけでなく、その機器が行ける宛先とポートまで RADIUS が決める。研究室の PC は研究棟のサーバーへ、プリンターは印刷だけ。",
          c: [
            { id: "sw-acl", l: "ACL", tc: ["ccna"], ly: "L3", r: "dACL の中身は、許可（permit）と拒否（deny）を上から順に並べたふつうの ACL。最後は暗黙の拒否。" },
            { id: "sw-filterid", l: "Filter-Id", t: false, ly: "L7", v: "属性 11", d: "RADIUS の属性 11。スイッチにあらかじめ書いた ACL の名前（番号）を指して当てさせる。", s: [RFC(2865, "RADIUS"), DOT1X], r: "dACL と違い、ACL の中身は各スイッチに書いておく必要がある。" },
          ],
        },
        {
          id: "sw-reauth", l: "再認証", t: false, ly: "L2",
          d: "認証が済んだ機器を、決まった時間ごとにもう一度認証し直すこと。証明書の失効や所属の変わりを、つなぎっぱなしの機器にも反映できる。",
          s: [DOT1X, RFC(3580, "802.1X と RADIUS")],
          r: "研究室を抜けた学生の PC も、次の再認証で通らなくなる。",
          c: [
            { id: "sw-sesstimeout", l: "Session-Timeout", t: false, ly: "L7", v: "属性 27＝28800 秒（8 時間）", d: "RADIUS の属性 27。この秒数がたったら再認証（またはセッションの終わり）にする。", s: [RFC(2865, "RADIUS"), DOT1X], r: "authentication timer reauthenticate server で、RADIUS が返した値を使う。" },
            { id: "sw-termaction", l: "Termination-Action", t: false, ly: "L7", v: "属性 29＝RADIUS-Request（1）", d: "RADIUS の属性 29。Session-Timeout が来たとき、つながりを切らずに再認証するなら RADIUS-Request を入れる。", s: [RFC(2865, "RADIUS"), RFC(3580, "802.1X と RADIUS")], r: "再認証のあいだも PC の通信は止まらない。" },
          ],
        },
        {
          id: "sw-coa", l: "CoA の受け口", t: false, ly: "L7", v: "UDP 3799（aaa server radius dynamic-author）",
          d: "RADIUS サーバーから届く CoA や Disconnect の要求を受けるスイッチの設定。受け付けるサーバーと共有の秘密を決めておく。",
          s: [RFC(5176, "CoA"), CRAD],
          r: "ふつうはスイッチが聞く側だが、CoA ではサーバーから話しかけてくる。",
          c: [{ id: "sw-coacmd", l: "CoA の命令", t: false, ly: "L7", v: "reauthenticate・bounce-host-port・disable-host-port", d: "Cisco のスイッチが CoA で受ける命令。セッションの再認証・ポートを一度落として上げ直す・ポートを止める、など。", s: [CRAD], r: "再認証させると、RADIUS は新しい方針で VLAN と dACL を返し直せる。" }],
        },
        {
          id: "sw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/48",
          r: "コアの L3 スイッチへの1本の線で、VLAN 99・110・120・130・900 などをタグで分けて運ぶ。",
          c: [{ id: "sw-dot1q", l: "IEEE 802.1Q", tc: ["ccna"], ly: "L2", r: "認可で決まった VLAN の番号を、トランクに出すときのタグに入れる。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] }],
        },
        {
          id: "sw-psec", l: "ポートセキュリティ", tc: ["ccna"], ly: "L2",
          r: "ポートで受け付ける MAC の数や値をスイッチだけで決める。だれかは確かめず、VLAN も変えない点が 802.1X との違い。",
          c: [
            { id: "sw-securemac", l: "セキュア MAC アドレス", tc: ["ccna"], ly: "L2", r: "ポートに書いた（覚えた）MAC だけを通す。MAC をまねる相手には、MAB と同じく弱い。" },
            { id: "sw-macfilter", l: "MACアドレスフィルタリング", ly: "L2", r: "登録した MAC の機器だけをつなぐ考え方。台帳を各スイッチに持つのがポートセキュリティ、RADIUS に持つのが MAB。" },
          ],
        },
        {
          id: "sw-sessions", l: "show authentication sessions", t: false, ly: "L2",
          d: "Cisco のスイッチで、ポートごとの認証のセッション（MAC・方式・状態・VLAN・ACL）を一覧にする命令。",
          s: [DOT1X],
          r: "つながらないと言われたら、まずこれで方式（dot1x・mab）と状態を見る。",
          c: [
            { id: "sw-method", l: "方式と状態", t: false, ly: "L2", v: "dot1x Authc Success／mab Authc Failed", d: "セッションごとに、どの方式で試し、認証（Authc）と認可（Authz）が成功したか失敗したかを示す欄。", s: [DOT1X], r: "認証は通ったのに認可で落ちた、などを見分けられる。" },
            { id: "sw-authzfail", l: "Authz Failed", t: false, ly: "L2", d: "認証は成功したが、返された VLAN や ACL をスイッチが当てられず、認可に失敗した状態。", s: [DOT1X], r: "RADIUS が返す VLAN がスイッチにないときなどに出る。" },
          ],
        },
        { id: "sw-macsec", l: "MACsec", ly: "L2", r: "802.1X-2020 の MKA で鍵を決めれば、PC とスイッチの間のフレームを暗号化できる。この研究棟ではまだ使っていない。" },
      ],
    },
    /* ---------------- 情報センター ---------------- */
    {
      id: "core", l: "L3スイッチ", full: "コアの L3 スイッチ（VLAN のゲートウェイ）", zone: "center", col: 0, row: 1, icon: "binary-tree-2", t: "レイヤ3スイッチ",
      r: "研究棟の VLAN のゲートウェイ。VLAN 110 の PC と VLAN 10 のサーバーの間をルーティングし、RADIUS への道も運ぶ。",
      c: [
        { id: "co-svi", l: "SVI", tc: ["ccna"], ly: "L3", v4: "Vlan110 10.86.110.1", v6: "Vlan110 2001:db8:86:110::1（fe80::1）", r: "VLAN ごとのゲートウェイ。研究室の PC はここへパケットを渡す。" },
        {
          id: "co-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4,
          r: "VLAN 110 で受けた DISCOVER に、VLAN 110 の範囲の住所を返す。",
          c: [{ id: "co-pool", l: "アドレスの範囲", t: false, ly: "L7", ip: 4, v: "10.86.110.20〜10.86.110.199", d: "DHCP サーバーが1つの VLAN（サブネット）に貸し出すアドレスの範囲。", s: [RFC(2131, "DHCP")], r: "どの範囲から貸すかは、PC が入った VLAN で決まる。" }],
        },
        {
          id: "co-ra", l: "RA", t: "ルーター広告", ly: "L3", ip: 6,
          r: "VLAN 110 にプレフィックス 2001:db8:86:110::/64 と、自分がゲートウェイであることを知らせる。",
          c: [{ id: "co-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "VLAN ごとに /64 を1つずつ。VLAN が変わればプレフィックスも変わる。" }],
        },
        {
          id: "co-route", l: "VLAN間ルーティング", ly: "L3",
          r: "VLAN 110 の PC から VLAN 10 のサーバーへ。フレームの MAC は付け替わり、TTL が1減る。",
          c: [
            { id: "co-rtable", l: "ルーティングテーブル", ly: "L3", v4: "10.86.10.0/24 → Vlan10", v6: "2001:db8:86:10::/64 → Vlan10", r: "サーバーの VLAN は直接つながっているので、そのまま Vlan10 へ出す。" },
            { id: "co-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーティングするたびに1減らす（IPv6 ではホップリミット）。" },
          ],
        },
        { id: "co-mgmt", l: "管理VLAN", ly: "L3", v: "VLAN 99（Vlan99 10.86.99.1）", r: "スイッチの管理の住所を置く VLAN。RADIUS の問い合わせは利用者の VLAN ではなく、ここを通る。" },
      ],
    },
    {
      id: "radius", l: "RADIUSサーバー", full: "認証サーバー（RADIUS、VLAN 10）", zone: "center", col: 1, row: 0, icon: "shield-lock", t: "RADIUS", tc: ["sc"],
      v: "10.86.10.12",
      r: "802.1X の認証サーバー。証明書や MAC を確かめ、だれをどの VLAN に入れ、どの dACL を当てるかを決める。",
      c: [
        {
          id: "rad-msg", l: "RADIUS のメッセージ", ly: "L7",
          r: "スイッチの問い合わせに、もっと聞く・許す・断るで答える。1つの認証で何往復もする。",
          c: [
            {
              id: "rad-req", l: "Access-Request", ly: "L7", v: "Code 1",
              r: "スイッチから届く問い合わせ。中に PC の EAP や、MAB なら MAC が入っている。",
              c: [
                { id: "rad-username", l: "User-Name", t: false, ly: "L7", v: "属性 1", d: "RADIUS の属性 1。認証する利用者の名前。802.1X では EAP-Response/Identity の値、MAB では MAC アドレスを入れる。", s: [RFC(2865, "RADIUS"), RFC(3580, "802.1X と RADIUS")], r: "PC なら host/pc21.lab.example.jp、プリンターなら 00005e005341。" },
                { id: "rad-nasport", l: "NAS-Port-Type", t: false, ly: "L7", v: "属性 61＝Ethernet（15）", d: "RADIUS の属性 61。利用者がつながったポートの種類。有線の 802.1X では Ethernet（15）、無線では Wireless - IEEE 802.11（19）。", s: [RFC(3580, "802.1X と RADIUS"), RFC(2865, "RADIUS")], r: "RADIUS はこれで有線と無線の方針を分ける。" },
              ],
            },
            {
              id: "rad-chal", l: "Access-Challenge", t: false, ly: "L7", v: "Code 11",
              d: "RADIUS サーバーが「まだ足りない、続きを答えて」と返すメッセージ。EAP では次の EAP-Request を入れて返す。",
              s: [RFC(2865, "RADIUS"), RFC(3579, "RADIUS で EAP を運ぶ")],
              r: "EAP-TLS のあいだ、証明書のやり取りを何往復も運ぶ。",
              c: [{ id: "rad-state", l: "State", t: false, ly: "L7", v: "属性 24", d: "RADIUS の属性 24。Access-Challenge でサーバーが渡し、クライアントは次の Access-Request にそのまま入れて返す値。", s: [RFC(2865, "RADIUS")], r: "何往復もするやり取りが、同じ認証の続きだとサーバーに分かる。" }],
            },
            {
              id: "rad-accept", l: "Access-Accept", t: false, ly: "L7", v: "Code 2",
              d: "RADIUS サーバーが認証を許したときに返すメッセージ。認可の情報（VLAN・ACL・時間など）を属性で入れる。",
              s: [RFC(2865, "RADIUS")],
              r: "VLAN 110・dACL・再認証の時間を入れて返す。",
              c: [{ id: "rad-success", l: "EAP-Success", t: false, ly: "L2", v: "EAP のコード 3", d: "EAP の認証が成功したことを知らせるメッセージ。RADIUS では Access-Accept の EAP-Message に入れて運ぶ。", s: [RFC(3748, "EAP"), RFC(3579, "RADIUS で EAP を運ぶ")], r: "スイッチが取り出して EAPOL で PC に届ける。" }],
            },
            {
              id: "rad-reject", l: "Access-Reject", t: false, ly: "L7", v: "Code 3",
              d: "RADIUS サーバーが認証を断るときに返すメッセージ。EAP では EAP-Failure を入れる。",
              s: [RFC(2865, "RADIUS"), RFC(3579, "RADIUS で EAP を運ぶ")],
              r: "知らない MAC や間違ったパスワードには Reject を返す。スイッチはゲスト VLAN か認証失敗 VLAN に回す。",
              c: [{ id: "rad-reason", l: "拒否の理由（ログ）", t: false, ly: "L7", d: "RADIUS サーバーが、だれの何の問い合わせを、どの理由で断ったかを残す記録。端末やスイッチには理由は返らない。", s: [RFC(2865, "RADIUS")], r: "つながらない原因は、サーバーのログを見ないと分からないことが多い。" }],
            },
            { id: "rad-port", l: "RADIUS のポート", t: false, ly: "L4", v: "UDP 1812（認証）・1813（アカウンティング）", d: "RADIUS が使う UDP のポート番号。認証と認可は 1812、アカウンティングは 1813。", s: [RFC(2865, "RADIUS"), RFC(2866, "RADIUS アカウンティング")], r: "古い機器の既定は 1645・1646 なので、両側でそろえる。", c: [{ id: "hdr-radius", hdr: "radius" }, { id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        {
          id: "rad-attr", l: "RADIUS の属性", ly: "L7", tc: ["ccna"],
          r: "Type・Length・Value の並びで、EAP も VLAN も dACL も運ぶ。",
          c: [
            { id: "rad-eapmsg", l: "EAP-Message", t: false, ly: "L7", v: "属性 79", d: "RADIUS の属性 79。EAP のパケットをそのまま入れて運ぶ。253 バイトを超えるときは複数に分ける。", s: [RFC(3579, "RADIUS で EAP を運ぶ")], r: "PC とサーバーの EAP は、スイッチを素通りしてこの中を行き来する。" },
            { id: "rad-ma", l: "Message-Authenticator", t: false, ly: "L7", v: "属性 80", d: "RADIUS の属性 80。パケット全体を共有の秘密で HMAC-MD5 した値。EAP を運ぶときは必ず付ける。", s: [RFC(3579, "RADIUS で EAP を運ぶ")], r: "共有の秘密を知らない者が、偽の Access-Request や Accept を作れないようにする。" },
            {
              id: "rad-tunnel", l: "Tunnel-Private-Group-ID", t: false, ly: "L7", v: "属性 81＝110",
              d: "RADIUS の属性 81。802.1X では、端末を入れる VLAN の番号（または名前）を入れる。",
              s: [RFC(3580, "802.1X と RADIUS"), DOT1X],
              r: "研究室のグループの PC には 110、プリンターには 130 を返す。",
              c: [
                { id: "rad-tunneltype", l: "Tunnel-Type", t: false, ly: "L7", v: "属性 64＝VLAN（13）", d: "RADIUS の属性 64。802.1X の VLAN の割り当てでは VLAN（13）を入れる。", s: [RFC(3580, "802.1X と RADIUS")], r: "3つそろって初めて、スイッチは VLAN の指示だと受け取る。" },
                { id: "rad-medium", l: "Tunnel-Medium-Type", t: false, ly: "L7", v: "属性 65＝802（6）", d: "RADIUS の属性 65。802.1X の VLAN の割り当てでは 802（6）を入れる。", s: [RFC(3580, "802.1X と RADIUS")], r: "IEEE 802 の LAN（VLAN）だと示す。" },
                { id: "hdr-avp", hdr: "avp" },
              ],
            },
            { id: "rad-dynvlan", l: "動的 VLAN", ly: "L2", r: "サーバーが、属性 64・65・81 で端末の VLAN を決める。同じ差し込み口でも、人や機器で VLAN が変わる。" },
            { id: "rad-avpair", l: "Cisco-AVPair", t: false, ly: "L7", v: "属性 26（ベンダー固有）", d: "RADIUS の属性 26（Vendor-Specific）に入れる Cisco 独自の値。dACL の名前や device-traffic-class などを運ぶ。", s: [DOT1X, RFC(2865, "RADIUS")], r: "dACL の名前と、電話を音声ドメインに入れる指示を運ぶ。" },
          ],
        },
        {
          id: "rad-eap", l: "EAP", tc: ["ccna", "sc"], ly: "L2",
          r: "方式を選べる認証の入れ物。研究室の PC は EAP-TLS、学生の私物は PEAP を使う。",
          c: [
            { id: "rad-eaptype", l: "EAP の Type", t: false, ly: "L2", v: "1 Identity・13 EAP-TLS・25 PEAP", d: "EAP の Request と Response に入る、中身の種類の番号。", s: [RFC(3748, "EAP"), RFC(5216, "EAP-TLS"), MSPEAP], r: "サーバーは Type で方式を申し出て、PC が受けなければ別の方式を返してくる。" },
            {
              id: "rad-peap", l: "PEAP", ly: "TLS",
              r: "サーバーの証明書だけで TLS の通り道を作り、その中で ID とパスワードを確かめる。証明書を配れない私物向け。",
              c: [{ id: "rad-mschap", l: "EAP-MSCHAPv2", t: false, ly: "L7", d: "PEAP の中でよく使う、ID とパスワードによるチャレンジレスポンス認証。パスワードそのものは送らない。", s: [MSPEAP, RFC(2759, "MS-CHAPv2")], r: "TLS の通り道の中で使うので、外からはやり取りが見えない。" }],
            },
          ],
        },
        {
          id: "rad-pki", l: "認証局", tc: ["ccna"], ly: "TLS", v: "大学の CA",
          r: "PC と RADIUS の証明書に署名した、大学の中の CA。RADIUS は PC の証明書をここまでたどる。",
          c: [{ id: "rad-crl", l: "CRL", ly: "TLS", r: "なくした PC や卒業した人の証明書を失効させる。RADIUS は認証のたびに CRL を見る。" }],
        },
        {
          id: "rad-policy", l: "認可", tc: ["ccna"], ly: "L7",
          r: "だれか分かったあと、どの VLAN に入れ、どの dACL を当てるかを方針の表で決める。",
          c: [
            { id: "rad-ad", l: "Active Directory", ly: "L7", r: "PC がどの研究室のグループにいるかを問い合わせ、方針を選ぶ。" },
            { id: "rad-endpoint", l: "機器の登録表", full: "機器の登録表（MAB 用）", t: false, ly: "L7", v: "00:00:5E:00:53:41 → プリンター", d: "MAB で通してよい機器の MAC アドレスと、その種類（プリンター・電話など）の一覧。", s: [MAB], r: "プリンターの MAC はここにあるので通る。私物の MAC はないので断る。" },
          ],
        },
        { id: "rad-aaa", l: "AAA", ly: "L7", tc: ["ccna"], r: "認証（だれか）・認可（どこまで）・アカウンティング（いつからいつまで）を、1台の RADIUS でまとめる。" },
        {
          id: "rad-acct", l: "アカウンティング", tc: ["ccna"], ly: "L7",
          r: "どの機器が、いつ、どのポートと VLAN で使い始め、やめたかを残す。",
          c: [{ id: "rad-acctstart", l: "Accounting-Request", t: false, ly: "L7", v: "Start・Stop（UDP 1813）", d: "NAS がアカウンティングの記録を RADIUS サーバーへ送るメッセージ。始まりに Start、終わりに Stop。", s: [RFC(2866, "RADIUS アカウンティング")], r: "PC の住所の割り当てと合わせれば、いつだれがどこにいたかが分かる。" }],
        },
        {
          id: "rad-coa", l: "CoA", ly: "L7", v: "UDP 3799",
          r: "認証が済んだあとで、サーバーからスイッチへ認可を変えさせる。研究室の PC を隔離の VLAN へ移すのに使う。",
          c: [{ id: "rad-coacodes", l: "CoA のメッセージ", t: false, ly: "L7", v: "CoA-Request 43・ACK 44・NAK 45／Disconnect-Request 40", d: "RFC 5176 の、認可を変える CoA-Request と、セッションを切る Disconnect-Request と、その ACK・NAK。", s: [RFC(5176, "CoA")], r: "スイッチが受け付ければ CoA-ACK、できなければ CoA-NAK を返す。" }],
        },
        {
          id: "rad-nac", l: "NAC", tc: ["ccna"], ly: "L7",
          r: "802.1X・MAB・VLAN・dACL・CoA をまとめて、つなぐ機器と人に方針を当てる仕組み全体。",
          c: [{ id: "rad-quarantine", l: "検疫ネットワーク", ly: "L2", v: "隔離 VLAN 950", r: "怪しい PC を CoA で隔離の VLAN に移し、更新のサーバーにだけ届くようにする。" }],
        },
      ],
    },
    {
      id: "srv", l: "研究棟のサーバー", full: "研究棟のサーバー（VLAN 10）", zone: "center", col: 1, row: 2, icon: "server", t: false,
      d: "研究室の実験データを置く学内の Web サーバー兼ファイルサーバー。研究室の VLAN からだけ使わせる。",
      s: [RFC(9293, "TCP")],
      r: "認証が済んだ研究室の PC の行き先。dACL が許すのは、この宛先の HTTPS とファイル共有だけ。",
      c: [
        { id: "srv-ip", l: "サーバーのアドレス", t: "IP アドレス", ly: "L3", v4: "10.86.10.50", v6: "2001:db8:86:10::50", r: "PC から見て別の VLAN の住所なので、ゲートウェイを通って届く。" },
        { id: "srv-vlan", l: "サーバーの VLAN", t: false, ly: "L2", v: "VLAN 10", d: "サーバーを置く VLAN。利用者の VLAN と分け、間を L3 スイッチでルーティングする。", s: [IEEE1Q], r: "利用者の VLAN と分けておくので、dACL や ACL で行き来を絞れる。" },
        { id: "srv-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "研究室の PC がデータを見る Web の画面。dACL の許可の1行に合う。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "phone"], ["phone", "accsw"], ["printer", "accsw"], ["guest", "accsw"],
    ["accsw", "core"], ["core", "radius"], ["core", "srv"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "研究室で、IP 電話を壁の差し込み口（スイッチの Gi1/0/7）に、PC を電話の PC ポートにつなぐ。リンクは上がるが、ポートは未認証で EAPOL・CDP・STP しか通さない。", path: ["pc", "phone", "accsw"], on: ["sw-port", "sw-unauth", "ph-pcport", "ph-cdp", "sw-hostmode", "sw-single", "sw-multiauth"] },
    { t: "IP 電話は EAPOL に答えないので、スイッチは MAB で電話の MAC を問い合わせる。RADIUS が device-traffic-class=voice を返し、電話は音声ドメイン（VLAN 120）に入る。", path: ["phone", "accsw", "core", "radius", "core", "accsw"], on: ["ph-mda", "ph-voicevlan", "ph-dtc", "rad-avpair"] },
    { t: "PC のサプリカントが EAPOL-Start を送る。宛先は 802.1X 用のグループアドレス 01:80:C2:00:00:03、タイプは 0x888E。電話の中のスイッチを通ってポートに届く。", path: ["pc", "phone", "accsw"], pk: [
      { seg: ["pc", "accsw"], dmac: "01:80:C2:00:00:03", smac: "00:00:5E:00:53:21", "タイプ": "0x888E（EAPOL）", EAPOL: "版 3・パケットタイプ 1（Start）", VLAN: "なし（データドメインは未認証）", note: "IP ヘッダーはない。宛先は PAE のグループアドレスなので、スイッチは転送せず自分で受け取る。" },
    ], on: ["pc-supp", "pc-8021x", "pc-eapol", "pc-pae", "pc-ethertype", "pc-start", "pc-eapolver"] },
    { t: "スイッチ（オーセンティケーター）が EAP-Request/Identity で「だれか」と聞き、PC が EAP-Response/Identity で host/pc21.lab.example.jp と答える。", path: ["accsw", "phone", "pc", "phone", "accsw"], on: ["sw-auth", "sw-roles", "sw-reqid", "pc-identity", "pc-eapcode"] },
    { t: "スイッチが EAP を取り出し、RADIUS の Access-Request の EAP-Message に入れる。管理 VLAN 99 の住所から、UDP 1812 で RADIUS サーバーへ送る。", path: ["accsw", "core", "radius"], pk: [
      { seg: ["pc", "accsw"], dmac: "01:80:C2:00:00:03", smac: "00:00:5E:00:53:21", "タイプ": "0x888E（EAPOL）", EAP: "Response/Identity（host/pc21.lab.example.jp）" },
      { seg: ["accsw", "core"], dmac: "00:00:5E:00:53:09", smac: "00:00:5E:00:53:0B", VLAN: "99（タグ付き）", sip: "10.86.99.11", dip: "10.86.10.12", ttl: "64", sport: "50100", dport: "1812", RADIUS: "Access-Request（User-Name・EAP-Message・Message-Authenticator・NAS-Port-Type＝Ethernet・Calling-Station-Id）", note: "スイッチが EAPOL を終わらせ、同じ EAP を RADIUS に入れ直す。送信元はスイッチの管理の住所になる。" },
      { seg: ["core", "radius"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:02", VLAN: "なし（VLAN 10）", sip: "10.86.99.11", dip: "10.86.10.12", ttl: "63", sport: "50100", dport: "1812", RADIUS: "Access-Request（中身は同じ）", note: "コアが VLAN 99 から VLAN 10 へルーティングする。MAC が付け替わり、TTL が1減る。" },
    ], on: ["sw-relay", "sw-nas", "sw-nasip", "sw-secret", "rad-req", "rad-username", "rad-nasport", "rad-port", "rad-eapmsg", "rad-ma", "co-mgmt", "sw-trunk", "sw-dot1q"] },
    { t: "RADIUS が Access-Challenge で「EAP-TLS を始める」（Type 13）を返す。スイッチが EAPOL に入れ直して PC へ渡し、PC が ClientHello を返す。", path: ["radius", "core", "accsw", "phone", "pc"], on: ["rad-chal", "rad-state", "rad-eap", "rad-eaptype", "pc-eaptls", "pc-hello"] },
    { t: "RADIUS がサーバー証明書を、何回かの Access-Challenge に分けて送る。PC は大学のルート CA まで署名をたどり、名前が radius.lab.example.jp かを確かめる。", path: ["radius", "core", "accsw", "phone", "pc"], on: ["pc-tlsfrag", "pc-servercert", "pc-rootca", "pc-name", "rad-pki"] },
    { t: "PC がクライアント証明書と署名を送る。RADIUS は CA の署名と CRL を確かめ、Active Directory で PC が研究室のグループにいると知り、方針を選ぶ。", path: ["pc", "phone", "accsw", "core", "radius"], on: ["pc-clientcert", "pc-x509", "pc-mutual", "rad-crl", "rad-ad", "rad-policy", "rad-aaa"] },
    { t: "RADIUS が Access-Accept を返す。EAP-Success、VLAN 110（属性 64・65・81）、dACL の名前、Session-Timeout 8 時間と Termination-Action を入れる。", path: ["radius", "core", "accsw"], pk: [
      { seg: ["radius", "core"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:12", VLAN: "なし（VLAN 10）", sip: "10.86.10.12", dip: "10.86.99.11", ttl: "64", sport: "1812", dport: "50100", RADIUS: "Access-Accept", "属性": "EAP-Message（Success）・Tunnel-Type＝VLAN・Tunnel-Medium-Type＝802・Tunnel-Private-Group-ID＝110・Cisco-AVPair（dACL の名前）・Session-Timeout＝28800・Termination-Action＝RADIUS-Request" },
      { seg: ["core", "accsw"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:09", VLAN: "99（タグ付き）", sip: "10.86.10.12", dip: "10.86.99.11", ttl: "63", sport: "1812", dport: "50100", RADIUS: "Access-Accept", "属性": "（同じ）", note: "コアが VLAN 10 から管理 VLAN 99 へルーティングし、トランクでタグ 99 を付けて送る。" },
    ], on: ["rad-accept", "rad-success", "rad-attr", "rad-tunnel", "rad-tunneltype", "rad-medium", "rad-dynvlan", "rad-avpair", "sw-sesstimeout", "sw-termaction"] },
    { t: "スイッチが dACL の中身を RADIUS から受け取り、PC の MAC を VLAN 110 に入れて dACL を当てる（ポートに書いた VLAN 999 より優先）。ポートを開け、EAP-Success を PC に送る。", path: ["accsw", "core", "radius", "core", "accsw", "phone", "pc"], on: ["sw-dynvlan", "sw-accessvlan", "sw-authvlan", "ph-datavlan", "sw-dacl", "sw-acl", "sw-authorized", "sw-mactable", "pc-eapcode"] },
    { t: "スイッチが Accounting-Request（Start）を UDP 1813 で送り、PC が Gi1/0/7 で VLAN 110 を使い始めたと記録する。", path: ["accsw", "core", "radius"], on: ["rad-acct", "rad-acctstart", "rad-port"] },
    { ip: 4, t: "ポートが開いたので、PC が DHCPDISCOVER をブロードキャストで送る。スイッチは VLAN 110 のタグを付けてトランクへ出し、コアの DHCP サーバーが 10.86.110.21 を貸す。", path: ["pc", "phone", "accsw", "core"], pk: [
      { seg: ["pc", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", VLAN: "なし（電話の PC ポートからタグなし）" },
      { seg: ["accsw", "core"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", VLAN: "110（タグ付き）", note: "認可で決まった VLAN 110 のタグを、スイッチがトランクへ出すときに付ける。ポートに書いた 999 ではない。" },
    ], on: ["pc-dhcp", "pc-dora", "co-dhcpd", "co-pool", "co-svi", "sw-dot1q", "pc-addr", "pc-private"] },
    { ip: 6, t: "コアの SVI が VLAN 110 に RA を送り、プレフィックス 2001:db8:86:110::/64 を知らせる。PC は SLAAC で 2001:db8:86:110::21 を作る。", path: ["core", "accsw", "phone", "pc"], on: ["co-ra", "co-prefix", "pc-slaac", "pc-addr", "pc-gua", "co-svi"] },
    { ip: 4, t: "PC が ARP でゲートウェイの MAC を調べ、研究棟のサーバー 10.86.10.50 の HTTPS へ SYN を送る。スイッチの入り口で dACL の許可に合い、コアが VLAN 10 へルーティングする。", path: ["pc", "phone", "accsw", "core", "srv"], pk: [
      { seg: ["pc", "accsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.86.110.21", dip: "10.86.10.50", ttl: "64", sport: "50000", dport: "443", VLAN: "なし", dACL: "permit tcp any host 10.86.10.50 eq 443 に合う" },
      { seg: ["accsw", "core"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.86.110.21", dip: "10.86.10.50", ttl: "64", sport: "50000", dport: "443", VLAN: "110（タグ付き）", note: "dACL はポートの入り口で調べるだけで、何も書き換えない。トランクに出るときにタグが付く。" },
      { seg: ["core", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "10.86.110.21", dip: "10.86.10.50", ttl: "63", sport: "50000", dport: "443", VLAN: "なし（VLAN 10）", note: "コアが VLAN 110 から VLAN 10 へルーティングする。MAC が付け替わり、TTL が1減る。" },
    ], on: ["pc-arp", "pc-gw", "pc-tcp", "pc-frame", "sw-dacl", "co-route", "co-rtable", "co-ttl", "srv-ip", "srv-vlan", "srv-https"] },
    { ip: 6, t: "PC が近隣探索でゲートウェイの MAC を調べ、研究棟のサーバー 2001:db8:86:10::50 の HTTPS へ SYN を送る。dACL の IPv6 の許可に合い、コアが VLAN 10 へルーティングする。", path: ["pc", "phone", "accsw", "core", "srv"], pk: [
      { seg: ["pc", "accsw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:86:110::21", dip: "2001:db8:86:10::50", ttl: "64", sport: "50000", dport: "443", VLAN: "なし", dACL: "permit tcp any host 2001:db8:86:10::50 eq 443 に合う" },
      { seg: ["accsw", "core"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:86:110::21", dip: "2001:db8:86:10::50", ttl: "64", sport: "50000", dport: "443", VLAN: "110（タグ付き）" },
      { seg: ["core", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "2001:db8:86:110::21", dip: "2001:db8:86:10::50", ttl: "63", sport: "50000", dport: "443", VLAN: "なし（VLAN 10）", note: "IPv6 も同じく、MAC が付け替わりホップリミットが1減る。アドレスはそのまま。" },
    ], on: ["pc-ndp", "pc-gw", "pc-tcp", "sw-dacl", "co-route", "co-rtable", "co-ttl", "srv-ip", "srv-https"] },
    { t: "研究室のプリンターを Gi1/0/15 につなぐ。スイッチは EAP-Request/Identity を 30 秒ごとに送るが答えがない。2 回送り直して約 90 秒後、最初に届いたフレームの MAC で MAB に移る。", path: ["printer", "accsw"], on: ["pr-mac", "sw-order", "sw-timer", "sw-txperiod", "sw-maxreq", "pr-delay", "pr-firstframe"] },
    { t: "スイッチが MAB の Access-Request を送る。User-Name とパスワードに MAC の 00005e005341、Service-Type に Call-Check を入れる。", path: ["printer", "accsw", "core", "radius"], pk: [
      { seg: ["printer", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:41", "最初のフレーム": "DHCPDISCOVER（中身は通さず、送信元 MAC だけ使う）" },
      { seg: ["accsw", "core"], dmac: "00:00:5E:00:53:09", smac: "00:00:5E:00:53:0B", VLAN: "99（タグ付き）", sip: "10.86.99.11", dip: "10.86.10.12", ttl: "64", sport: "50101", dport: "1812", RADIUS: "Access-Request（MAB）", "User-Name": "00005e005341", "Service-Type": "Call-Check（10）", note: "EAP はない。スイッチが機器の代わりに、MAC を名前とパスワードにして問い合わせる。" },
      { seg: ["core", "radius"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:02", VLAN: "なし（VLAN 10）", sip: "10.86.99.11", dip: "10.86.10.12", ttl: "63", sport: "50101", dport: "1812", RADIUS: "Access-Request（MAB）", "User-Name": "00005e005341", "Service-Type": "Call-Check（10）" },
    ], on: ["pr-mab", "pr-user", "pr-calltype", "pr-calling", "pr-macauth", "rad-req", "rad-username"] },
    { t: "RADIUS は機器の登録表にこの MAC を見つけ、Access-Accept で VLAN 130 と印刷だけ通す dACL を返す。プリンターは VLAN 130 で住所をもらい、研究室の PC から IPP で印刷できる。", path: ["radius", "core", "accsw", "printer"], on: ["rad-endpoint", "rad-accept", "rad-dynvlan", "sw-dacl", "pr-ipp"] },
    { t: "学生が私物のノート PC を Gi1/0/21 につなぐ。EAPOL に答えないので MAB に移るが、知らない MAC なので RADIUS は Access-Reject。スイッチはゲスト VLAN 900 に入れ、インターネットだけ使わせる。", path: ["guest", "accsw", "core", "radius", "core", "accsw", "guest"], on: ["gu-nosupp", "sw-order", "rad-reject", "sw-guest", "rad-endpoint"] },
    { t: "学生が PEAP を設定して学内の ID でつなぎ直すが、パスワードを 3 回間違える。毎回 Access-Reject（EAP-Failure）で、スイッチは認証失敗 VLAN 910 に入れ、60 秒は次を受け付けない。", path: ["guest", "accsw", "core", "radius", "core", "accsw", "guest"], on: ["rad-peap", "rad-mschap", "rad-eaptype", "rad-reject", "rad-reason", "sw-restricted", "sw-quiet"] },
    { t: "8 時間たつと Session-Timeout が来る。Termination-Action が RADIUS-Request なので、スイッチはリンクを切らずに EAP-Request/Identity を送り、PC を再認証する。通信は止まらない。", path: ["accsw", "phone", "pc", "phone", "accsw", "core", "radius"], on: ["sw-reauth", "sw-sesstimeout", "sw-termaction", "pc-supp", "rad-crl"] },
    { t: "研究室の PC がマルウェアに感染した疑いが出た。RADIUS が CoA-Request（UDP 3799）で再認証を命じ、スイッチは CoA-ACK を返して、すぐ PC を再認証する。", path: ["radius", "core", "accsw"], pk: [
      { seg: ["radius", "core"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:12", VLAN: "なし（VLAN 10）", sip: "10.86.10.12", dip: "10.86.99.11", ttl: "64", sport: "50200", dport: "3799", RADIUS: "CoA-Request（Code 43）", "命令": "subscriber:command=reauthenticate（Calling-Station-Id で PC を指す）" },
      { seg: ["core", "accsw"], dmac: "00:00:5E:00:53:0B", smac: "00:00:5E:00:53:09", VLAN: "99（タグ付き）", sip: "10.86.10.12", dip: "10.86.99.11", ttl: "63", sport: "50200", dport: "3799", RADIUS: "CoA-Request（Code 43）", note: "ふだんと向きが逆。サーバーからスイッチへ、UDP 3799 で話しかける。" },
    ], on: ["rad-coa", "rad-coacodes", "sw-coa", "sw-coacmd", "rad-nac"] },
    { t: "再認証の Access-Accept で、RADIUS は隔離 VLAN 950 と更新のサーバーだけ通す dACL を返す。show authentication sessions で、PC が VLAN 950 に移ったと分かる。", path: ["radius", "core", "accsw", "phone", "pc"], on: ["rad-quarantine", "sw-dynvlan", "sw-dacl", "sw-sessions", "sw-method"] },
    { t: "だれかがプリンターの線を抜き、私物の PC の MAC を 00:00:5E:00:53:41 に書き換えてつなぐ。MAB は MAC しか見ないので、VLAN 130 に入れてしまう。dACL で印刷のポートしか通さないので、被害は小さく抑えられる。", path: ["guest", "accsw", "core", "radius"], on: ["gu-spoof", "gu-weak", "pr-mab", "sw-dacl", "sw-psec", "sw-securemac", "sw-macfilter", "sw-macsec"] },
  ],
  faults: [
    {
      id: "radius-dead", l: "RADIUS サーバーに届かない（クリティカル VLAN なし）",
      after: 4, at: "radius",
      steps: [
        { t: "スイッチが Access-Request を送るが、RADIUS サーバーが止まっていて答えがない。5 秒待って送り直し、3 回送り直してもだめなのでサーバーを dead とみなす。", path: ["accsw", "core", "radius"], on: ["rad-req", "rad-port", "sw-nas"] },
        { t: "クリティカル VLAN を設定していないので、ポートは未認証のまま。EAPOL のほかは通らず、DHCP も RA も PC に届かない。", path: ["accsw"], on: ["sw-critical", "sw-unauth", "sw-port"] },
        { ip: 4, t: "PC は DHCP の答えがなく、169.254.x.x を自分で付ける。Windows のネットワークの表示は「認証に失敗しました」や「インターネットなし」で、研究棟のサーバーも開けない。研究棟の全部の差し込み口で同じことが起きる。", path: ["pc"], on: ["pc-dhcp", "pc-addr", "pc-supp"] },
        { ip: 6, t: "PC は RA を受け取れず、リンクローカルの fe80:: のアドレスしか持てない。研究棟のサーバーへの IPv6 も通らず、ほかの差し込み口の PC も全部同じ。", path: ["pc"], on: ["pc-slaac", "pc-addr", "pc-supp"] },
      ],
      check: "スイッチで show aaa servers を見て RADIUS が DEAD か、管理 VLAN から ping 10.86.10.12 が通るかを確かめる。止まっても使わせるなら、authentication event server dead action authorize vlan でクリティカル VLAN を決めておく。",
    },
    {
      id: "printer-unknown-mac", l: "交換したプリンターの MAC が未登録",
      after: 16, at: "radius",
      steps: [
        { t: "故障したプリンターを新しい機械に替えた。MAB の Access-Request の User-Name は新しい MAC になったが、機器の登録表は古い MAC のまま。RADIUS は Access-Reject を返す。", path: ["printer", "accsw", "core", "radius", "core", "accsw"], on: ["pr-mab", "pr-user", "rad-endpoint", "rad-reject", "rad-reason"] },
        { t: "MAB に失敗したので、スイッチはポートをゲスト VLAN 900 に入れる。プリンターはゲスト用の住所をもらうので、本人は正常に動いているように見える。", path: ["accsw", "printer"], on: ["sw-guest", "sw-order", "sw-sessions", "sw-method"] },
        { t: "研究室の PC から送った印刷は、プリンター VLAN 130 の住所に届かない。印刷の画面には「プリンターはオフライン」と出て、仕事がたまっていく。", path: ["pc"], on: ["pr-ipp", "pc-supp"] },
      ],
      check: "show authentication sessions interface Gi1/0/15 details で、方式 mab・Authc Failed・VLAN 900 を見る。RADIUS のログで拒否の理由（登録のない MAC）を確かめ、新しい MAC を機器の登録表に入れてから、ポートを再認証させる。",
    },
    {
      id: "vlan-missing", l: "RADIUS が返す VLAN がスイッチにない",
      after: 8, at: "accsw",
      steps: [
        { t: "研究室を分けたので、RADIUS の方針を VLAN 111 を返すように変えた。Access-Accept の Tunnel-Private-Group-ID は 111 になっている。", path: ["radius", "core", "accsw"], on: ["rad-accept", "rad-tunnel", "rad-dynvlan", "rad-policy"] },
        { t: "ところがアクセススイッチに VLAN 111 を作り忘れていた。VLAN の一覧にないので、スイッチは認可に失敗し（Authz Failed）、PC のポートは開かない。", path: ["accsw"], on: ["sw-vlandb", "sw-authzfail", "sw-dynvlan", "sw-accessvlan"] },
        { t: "PC は証明書の認証が通ったはずなのに通信できず、認証をやり直しては止まる。ネットワークの表示は「識別されていないネットワーク」のままで、住所ももらえない。", path: ["pc"], on: ["pc-supp", "pc-addr"] },
      ],
      check: "show authentication sessions interface Gi1/0/7 details で Authz Failed を、syslog で VLAN の割り当ての失敗を見る。show vlan brief に 111 があるか確かめ、VLAN を作る（トランクでも許可する）か、RADIUS の方針を直す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eapol: {
      title: "EAPOL フレーム（Ethernet II に入れた 802.1X）", src: [IEEE1X],
      fields: [
        ["宛先MACアドレス", 48, "01:80:C2:00:00:03（PAE のグループアドレス）。ブリッジは先へ転送しない。"],
        ["送信元MACアドレス", 48, "PC の 00:00:5E:00:53:21。"],
        ["タイプ", 16, "0x888E（EAPOL）。"],
        ["プロトコルバージョン", 8, "802.1X の版。2010 年版以降は 3。"],
        ["パケットタイプ", 8, "0＝EAP パケット、1＝EAPOL-Start、2＝EAPOL-Logoff、3＝EAPOL-Key、5＝MKA（MACsec の鍵）など。"],
        ["本体の長さ", 16, "後ろに続く本体のバイト数。Start と Logoff は 0（版 3 の Start は TLV を付けることがある）。"],
        ["本体", 0, "パケットタイプが 0 なら EAP のパケット（下の図）。"],
        ["FCS", 32, "誤りを見つける CRC。"],
      ],
    },
    eap: {
      title: "EAP パケット", src: [RFC(3748, "EAP")],
      fields: [
        ["Code", 8, "1＝Request、2＝Response、3＝Success、4＝Failure。"],
        ["Identifier", 8, "Request と Response を対応させる番号。"],
        ["Length", 16, "Code から最後までのバイト数。"],
        ["Type", 8, "Request と Response だけにある。1＝Identity、13＝EAP-TLS、25＝PEAP。"],
        ["Type-Data", 0, "Identity なら名前、EAP-TLS なら TLS のメッセージ（フラグの L・M・S ビットと断片）。"],
      ],
    },
    radius: {
      title: "RADIUS パケット", src: [RFC(2865, "RADIUS"), RFC(5176, "CoA")],
      fields: [
        ["Code", 8, "1＝Access-Request、2＝Access-Accept、3＝Access-Reject、11＝Access-Challenge、4・5＝アカウンティング、43＝CoA-Request、44＝CoA-ACK、45＝CoA-NAK、40＝Disconnect-Request。"],
        ["Identifier", 8, "要求と応答を対応させる番号。"],
        ["Length", 16, "パケット全体のバイト数。"],
        ["Authenticator", 128, "要求では乱数、応答では共有の秘密を使って計算した値。応答が本物かを確かめる。"],
        ["属性", 0, "Type・Length・Value の並び。User-Name（1）・EAP-Message（79）・Message-Authenticator（80）・Tunnel-Private-Group-ID（81）など。"],
      ],
    },
    avp: {
      title: "RADIUS の属性：Tunnel-Private-Group-ID（VLAN の指示）", src: [RFC(2868, "トンネルの RADIUS 属性"), RFC(3580, "802.1X と RADIUS")],
      fields: [
        ["Type", 8, "81（Tunnel-Private-Group-ID）。"],
        ["Length", 8, "この属性全体のバイト数。"],
        ["Tag", 8, "同じトンネルの属性どうしを組にする番号（0x01〜0x1F）。Tunnel-Type・Tunnel-Medium-Type と同じ値にする。"],
        ["String", 0, "VLAN の番号か名前を文字で入れる。ここでは \"110\"。"],
      ],
    },
    dot1q: {
      title: "Ethernet II フレーム（802.1Q タグ付き）", src: [IEEE1Q],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC。PC → サーバーならコアの SVI の 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "PC の 00:00:5E:00:53:21。"],
        ["TPID", 16, "0x8100。ここからタグだと示す。"],
        ["PCP", 3, "優先度（CoS）。電話の音声は 5。"],
        ["DEI", 1, "混んだときに先に捨ててよい印。"],
        ["VLAN ID", 12, "認可で決まった VLAN。研究室の PC は 110、プリンターは 130。"],
        ["タイプ", 16, "IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。"],
        ["FCS", 32, "誤りを見つける CRC。タグを付けたら計算し直す。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP（RADIUS・DHCP）は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "PC の 10.86.110.21、RADIUS の問い合わせならスイッチの 10.86.99.11。"], ["宛先IPアドレス", 32, "研究棟のサーバーの 10.86.10.50、または RADIUS の 10.86.10.12。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "PC の 2001:db8:86:110::21。"], ["宛先IPアドレス", 128, "研究棟のサーバーの 2001:db8:86:10::50。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "スイッチが選んだ番号（例 50100）。"],
        ["宛先ポート", 16, "RADIUS の認証は 1812、アカウンティングは 1813、CoA は 3799。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"],
        ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
  },
};
