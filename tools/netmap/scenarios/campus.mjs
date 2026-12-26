/*
  シナリオ：那覇の本社ビルで、新しい PC を LAN につなぎ、住所（IP アドレス）をもらって社内のサーバーに届くまで

  書き方は web.mjs と同じ（id・l・full・t・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役はスイッチと VLAN と冗長化：アクセスポート・RSTP・トランク・EtherChannel・SVI・DHCP リレー・HSRP・3層モデル。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx）と私設アドレスを使う。
  HSRP の仮想 MAC（0000.0C9F.Fxxx・0005.73A0.0xxx）は Cisco が決めた値なので、そのまま書く。

  この例の値
    VLAN 10（社員）192.168.10.0/24・2001:db8:a:10::/64   仮想 IP .1（fe80::5:73ff:fea0:a）・dist1 .2・dist2 .3・PC .21
    VLAN 20（サーバー）192.168.20.0/24・2001:db8:a:20::/64 コア .1・DHCP サーバー .10・ファイルサーバー .20
    dist1〜コア 10.0.1.0/30、dist2〜コア 10.0.2.0/30（ルーテッドポート）
    MAC：PC 00:00:5E:00:53:21（前の PC 00:00:5E:00:53:20）・dist1 SVI :02・dist2 SVI :03・dist1 のコア向け :12・dist2 のコア向け :13
         コアの dist1 向け :31・dist2 向け :32・VLAN 20 の SVI :30・DHCP サーバー :40・ファイルサーバー :50
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE1Q = { label: "IEEE 802.1 作業部会「802.1Q - Bridges and Bridged Networks」", href: "https://www.ieee802.org/1/pages/802.1Q.html" };
const IEEE1D = { label: "IEEE SA「IEEE 802.1D-2004（MAC Bridges、RSTP を含む）」", href: "https://standards.ieee.org/ieee/802.1D/3387/" };
const IEEE1W = { label: "IEEE 802.1 作業部会「802.1w - Rapid Reconfiguration of Spanning Tree」", href: "https://www.ieee802.org/1/pages/802.1w.html" };
const IEEE1AX = { label: "IEEE SA「IEEE 802.1AX-2020（Link Aggregation）」", href: "https://standards.ieee.org/ieee/802.1AX/6768/" };
const RSTP = { label: "Cisco「Understand Rapid Spanning Tree Protocol (802.1w)」", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/24062-146.html" };
const STPTRB = { label: "Cisco「Troubleshoot STP Problems and Related Design Considerations」", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/10556-16.html" };
const ECLB = { label: "Cisco「Understand EtherChannel Load Balance and Redundancy on Catalyst Switches」", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/etherchannel/12023-4.html" };
const HSRP = { label: "Cisco「Configuring HSRP」（仮想 MAC・グループ番号・既定値）", href: "https://www.cisco.com/en/US/docs/switches/datacenter/nexus3000/sw/unicast/l3_hsrp.html" };
const HSRP6 = { label: "Cisco「Configure HSRP for IPv6」（v2 が必要・仮想リンクローカル・RA）", href: "https://www.cisco.com/c/en/us/support/docs/ip/hot-standby-router-protocol-hsrp/113216-ipv6-hsrp-00.html" };
const RELAY = { label: "Cisco「Configuring the Cisco IOS DHCP Relay Agent」（ip helper-address・giaddr・オプション 82）", href: "https://www.cisco.com/en/US/docs/ios/12_4t/ip_addr/configuration/guide/htdhcpre.html" };
const MEDP = { label: "Cisco「Medium Enterprise Design Profile — LAN Design」（コア・ディストリビューション・アクセス）", href: "https://www.cisco.com/en/US/docs/solutions/Enterprise/Medium_Enterprise_Design_Profile(MEDP)/chap2.html" };

export default {
  id: "campus",
  order: 65,
  title: "那覇の本社ビルで、新しい PC を LAN につなぐと住所（IP アドレス）をもらって社内のサーバーに届くまで",
  lead: "本社ビル3階の新しい PC がアクセススイッチにつながり、二重の配線と RSTP・トランク・DHCP リレーで別の VLAN の DHCP サーバーから住所をもらい、HSRP の仮想ゲートウェイを通って VLAN 20 のファイルサーバーに届くまで。",
  /* 区間。全部が那覇の本社ビルの中 */
  zones: [
    { id: "floor", label: "本社3階の執務室（VLAN 10・アクセス層）", place: "naha", line: 0 },
    { id: "dist", label: "フロアの配線室（ディストリビューション層）", place: "naha", line: 0 },
    { id: "srv", label: "本社のサーバー室（コア層と VLAN 20）", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の本社ビル1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "本社ビルの社内LAN", lon: 127.68, lat: 26.21, lab: "below" },
    ],
    sources: [
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(2131, "DHCP"), RFC(3046, "DHCP リレーエージェント情報オプション"), RFC(8415, "DHCPv6"), RFC(5798, "VRRP v3"), RFC(9568, "VRRP v3（改訂）"),
    RFC(4862, "SLAAC"), RFC(4861, "IPv6 の近隣探索"), RFC(4291, "IPv6 のアドレス体系"), RFC(826, "ARP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    IEEE1Q, IEEE1D, IEEE1W, IEEE1AX, RSTP, STPTRB, ECLB, HSRP, HSRP6, RELAY, MEDP,
  ],
  devices: [
    /* ---------------- 執務室（アクセス層） ---------------- */
    {
      id: "pc", l: "PC", full: "新しい PC（総務部）", zone: "floor", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。OS が DHCP・SLAAC・ARP・近隣探索・ファイル共有のクライアントになる。",
      s: [RFC(2131, "DHCP"), RFC(4862, "SLAAC")],
      r: "このシナリオの出発点。届いたばかりの PC を机の LAN の差し込み口につなぎ、住所をもらってファイルサーバーの共有フォルダーを開く。",
      c: [
        {
          id: "pc-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4,
          r: "つないだら、まず DHCP で IPv4 の設定をもらう。DHCP サーバーは別の VLAN（サーバー室）にいるので、L3 スイッチの中継に頼る。",
          rel: ["d1-relay", "dhcp"],
          c: [
            {
              id: "pc-dora", l: "DORA", ly: "L7",
              r: "DISCOVER → OFFER → REQUEST → ACK の4回で設定が決まる。PC から見ると、相手がリレーの先にいても同じやり取り。",
              c: [
                { id: "pc-discover", l: "DHCPDISCOVER", ly: "L7", v: "0.0.0.0 → 255.255.255.255", r: "住所がまだないので、送信元 0.0.0.0・宛先 255.255.255.255 のブロードキャストで「DHCP サーバーはいますか」と聞く。VLAN 10 の中にしか広がらない。" },
                { id: "pc-offer", l: "DHCPOFFER", ly: "L7", v: "192.168.10.21", r: "DHCP サーバーの候補が、リレーの dist1 を通って届く。" },
                { id: "pc-request", l: "DHCPREQUEST", ly: "L7", r: "「その 192.168.10.21 を使います」とブロードキャストで申し込む。これも dist1 がサーバーへ中継する。" },
                { id: "pc-ack", l: "DHCPACK", ly: "L7", r: "サーバーの確定。ここから IP アドレス・サブネットマスク・デフォルトゲートウェイ（HSRP の仮想 IP）を使える。" },
              ],
            },
            { id: "pc-prl", l: "Parameter Request List", ly: "L7", v: "オプション 55：1・3・6・15 など", r: "DISCOVER に「サブネットマスク・ルーター・DNS サーバー・ドメイン名がほしい」と番号を並べて書く。" },
            { id: "pc-dhcpport", l: "DHCP のポート", ly: "L4", v: "UDP 68 → 67", r: "クライアントは UDP 68 番、サーバーとリレーは UDP 67 番。" },
            { id: "pc-lease", l: "リース", tc: ["ccna"], ly: "L7", v: "8日", r: "借りた住所を使える期間。半分を過ぎると PC はサーバーへ直接（ユニキャストで）延長を申し込む。" },
            { id: "pc-apipa", l: "APIPA と 169.254", ly: "L3", v: "169.254.x.x", r: "DHCP の答えが来ないとき、Windows が自分で付ける仮のアドレス。これが見えたら「DHCP が届いていない」の合図。", rel: ["d1-helper"] },
          ],
        },
        {
          id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6,
          r: "IPv6 では、HSRP のアクティブが出す RA のプレフィックスと自分のインタフェース ID から、自分で住所を作る。",
          rel: ["d1-ra"],
          c: [
            { id: "pc-rs", l: "ルーター要請", ly: "L3", v: "宛先 ff02::2", r: "つないだ直後、定期の RA を待たずに「ルーターはいますか」と聞く。" },
            { id: "pc-eui64", l: "EUI-64", ly: "L3", v: "00:00:5E:00:53:21 → 200:5eff:fe00:5321", r: "MAC の真ん中に ff:fe を入れ、7ビット目を反転して下位64ビットを作る。OS によっては乱数のインタフェース ID を使う。" },
            { id: "pc-dad", l: "DAD", ly: "L3", r: "作った住所を使う前に、近隣要請で同じ住所の機器がいないか確かめる。" },
            { id: "pc-oflag", l: "O フラグ", ly: "L3", v: "M=0・O=1", r: "RA の O フラグが 1 なので、住所は SLAAC で作り、DNS サーバーなどのほかの情報だけ DHCPv6 でもらう。" },
          ],
        },
        {
          id: "pc-dhcpv6", l: "ステートレス DHCPv6", ly: "L7", ip: 6, v: "Information-Request → Reply",
          r: "住所は配らない DHCPv6。PC は DNS サーバーのアドレスなどを Information-Request で聞き、dist1 のリレーがサーバーへ届ける。",
          rel: ["d1-relay6", "dhcp-v6"],
          c: [
            { id: "pc-ff0212", l: "全 DHCP リレー・サーバーのマルチキャスト", ly: "L3", v: "ff02::1:2・UDP 546 → 547", r: "PC はサーバーの住所を知らないので、このリンクのリレーとサーバー全員宛てに送る。IPv6 にブロードキャストはない。" },
          ],
        },
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の組。",
          s: [RFC(2131, "DHCP"), RFC(4862, "SLAAC")],
          r: "IPv4 は DHCP、IPv6 は RA と DHCPv6 でそろう。",
          c: [
            {
              id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.10.21/24", v6: "2001:db8:a:10:200:5eff:fe00:5321/64",
              r: "この PC の住所。送るパケットの送信元に入る。",
              c: [
                { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:a:10:200:5eff:fe00:5321", r: "SLAAC で作った住所。ファイルサーバーとの通信の送信元に使う。" },
                { id: "pc-lla", l: "リンクローカルアドレス", t: false, d: "IPv6 で、同じリンク（VLAN）の中だけで通じる fe80::/10 のアドレス。インタフェースごとに必ず1つ持ち、ルーターはこれを宛先や送信元とするパケットを転送しない。", s: [RFC(4291, "IPv6 のアドレス体系")], ly: "L3", ip: 6, v: "fe80::200:5eff:fe00:5321", r: "VLAN 10 の中だけで使う住所。RS・近隣探索・DHCPv6 の送信元はこれ。" },
              ],
            },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "ファイルサーバー 192.168.20.20 は自分の範囲の外だと分かり、デフォルトゲートウェイへ送ることになる。" },
            {
              id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::5:73ff:fea0:a",
              r: "どちらの L3 スイッチの住所でもなく、HSRP の仮想 IP。片方が止まっても、PC の設定は変えなくてよい。", rel: ["d1-vip"],
            },
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "192.168.20.53", v6: "2001:db8:a:20::53", r: "IPv4 は DHCP のオプション 6、IPv6 はステートレス DHCPv6 でもらう。fs1 の名前はここで引く。" },
            { id: "pc-ipconfig", l: "ipconfig /all", ly: "L7", r: "もらった住所・ゲートウェイ・DHCP サーバー・リースの期限をまとめて見るコマンド。障害の切り分けの最初の一手。" },
          ],
        },
        {
          id: "pc-arp", l: "ARP", ly: "L2", ip: 4,
          r: "ゲートウェイ 192.168.10.1 の MAC を調べる。答えるのは HSRP のアクティブ（dist1）で、答えは仮想 MAC。",
          rel: ["d1-vmac"],
          c: [
            { id: "pc-bcast", l: "ブロードキャストアドレス", tc: ["ccna"], ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "ARP リクエストの宛先 MAC。VLAN 10 の全員に届くが、ほかの VLAN には出ない。" },
            { id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", v: "192.168.10.1 → 00:00:0C:9F:F0:0A", r: "仮想 MAC を覚える。アクティブが dist2 に替わっても値は同じなので、覚え直さなくてよい。" },
          ],
        },
        {
          id: "pc-ndp", l: "近隣探索", tc: ["ccna"], ly: "L3", ip: 6,
          r: "IPv6 には ARP がなく、ICMPv6 の近隣探索でゲートウェイ fe80::5:73ff:fea0:a の MAC を調べる。",
          c: [
            { id: "pc-ns", l: "近隣要請（NS）", t: "NS", tc: ["ccna"], ly: "L3", v: "宛先 ff02::1:ffa0:a", r: "仮想リンクローカルの要請ノードマルチキャスト宛てに尋ねる。" },
            { id: "pc-na", l: "近隣広告（NA）", t: "NA", tc: ["ccna"], ly: "L3", v: "00:05:73:A0:00:0A", r: "dist1 が HSRP for IPv6 の仮想 MAC を返す。" },
            { id: "pc-icmpv6", l: "ICMPv6", ly: "L3", r: "RS・RA・NS・NA はみな ICMPv6。スイッチやファイアウォールで止めると IPv6 の LAN が動かない。" },
          ],
        },
        {
          id: "pc-smb", l: "SMB", ly: "L7", v: "\\\\fs1\\soumu・TCP 445",
          r: "共有フォルダーを開くファイル共有の手順。ここでは中身より、パケットがどの VLAN と機器を通るかを追う。",
          rel: ["fs"],
          c: [
            { id: "pc-3way", l: "3 ウェイハンドシェイク", tc: ["ccna"], ly: "L4", r: "SMB の前に TCP 445 番へ SYN → SYN/ACK → ACK で接続を作る。最初の SYN で、行き帰りの道が分かる。" },
          ],
        },
        {
          id: "pc-frame", l: "Ethernet II フレーム", ly: "L2", r: "PC が出すフレームにはタグがない。VLAN の番号はスイッチが付ける。", c: [
            { id: "pc-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:21", r: "PC の NIC の番号。DHCP の chaddr、ポートセキュリティ、EUI-64 のもとになる。" },
            { id: "hdr-eth", hdr: "eth" },
          ],
        },
        { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 192.168.10.21、宛先 192.168.20.20。L3 スイッチを越えるたびに TTL が1減る。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
        { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:a:10:200:5eff:fe00:5321、宛先 2001:db8:a:20::20。越えるたびにホップリミットが1減る。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
      ],
    },
    {
      id: "acc", l: "アクセススイッチ", full: "アクセススイッチ（3階の L2 スイッチ）", zone: "floor", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "机の差し込み口の先にある L2 スイッチ。配線室の L3 スイッチ2台へ1本ずつ、二重につないである。",
      c: [
        { id: "acc-layer", l: "アクセス層", ly: "L2", r: "利用者の機器を最初に受け止める層。ポートごとの VLAN・ポートセキュリティ・PortFast はここで設定する。" },
        {
          id: "acc-access", l: "アクセスポート", ly: "L2", v: "Gi1/0/5 = VLAN 10",
          r: "PC をつなぐポート。VLAN 10 だけに属し、タグのないフレームを VLAN 10 のものとして扱う。",
          c: [
            { id: "acc-vlan", l: "VLAN", tc: ["ccna"], ly: "L2", v: "10（社員）・20（サーバー）", r: "社員の PC とサーバーを別の論理的な LAN に分ける。VLAN の間は L3 スイッチでルーティングしないと届かない。" },
            { id: "acc-pvid", l: "PVID", ly: "L2", v: "10", r: "タグのないフレームを入れる VLAN の番号。switchport access vlan 10 で決まる。" },
            { id: "acc-nonego", l: "switchport nonegotiate", ly: "L2", r: "PC 側のポートは switchport mode access で固定し、DTP の交渉で勝手にトランクにならないようにする。" },
            {
              id: "acc-portfast", l: "PortFast", tc: ["ccna"], ly: "L2",
              r: "PC しかつながないポートなので、STP の待ち時間を飛ばしてすぐ転送を始める。DHCP が待たされずに済む。",
              c: [{ id: "acc-edge", l: "エッジポート", ly: "L2", r: "RSTP の言い方。抜き差しでリンクが上下しても、トポロジー変更として扱わない。" }],
            },
            { id: "acc-bpduguard", l: "BPDU ガード", tc: ["ccna"], ly: "L2", r: "PortFast のポートに BPDU が届いたら（誰かがスイッチをつないだら）、ポートを止めてループを防ぐ。" },
            {
              id: "acc-portsec", l: "ポートセキュリティ", tc: ["ccna"], ly: "L2", v: "最大 MAC 数 1・sticky・違反時 shutdown",
              r: "このポートにつないでよい MAC を1つに絞る。私物の機器やハブを持ち込まれても通さない。",
              c: [
                { id: "acc-sticky", l: "スティッキー学習", ly: "L2", v: "00:00:5E:00:53:21", r: "最初に届いたフレームの送信元 MAC を覚えて設定に書き込む。PC を入れ替えたら、古い MAC を消しておく必要がある。" },
                { id: "acc-violation", l: "セキュリティ違反", ly: "L2", r: "覚えた MAC と違う送信元のフレームが来たこと。違反時の動きは shutdown・restrict・protect から選ぶ。" },
                { id: "acc-errdis", l: "err-disabled", tc: ["ccna"], ly: "L2", r: "違反や BPDU ガードでポートが止められた状態。リンクが落ち、PC からはケーブルが抜けたように見える。" },
                { id: "acc-errrec", l: "err-disabled の自動復旧", ly: "L2", r: "errdisable recovery を設定すると、決めた時間のあとにポートを自動で戻す。設定がなければ管理者が shutdown → no shutdown で戻す。" },
              ],
            },
          ],
        },
        {
          id: "acc-trunk", l: "トランクポート", tc: ["ccna"], ly: "L2", v: "Gi1/0/49 → dist1・Gi1/0/50 → dist2",
          r: "配線室の L3 スイッチへの上りの2本。1本の線で VLAN 10 と管理用の VLAN を、タグで見分けて運ぶ。",
          c: [
            { id: "acc-dot1q", l: "802.1Q タグ", ly: "L2", v: "TPID 0x8100・VID 10", r: "PC のフレームをトランクへ出すときに4バイトのタグを差し込み、PC へ出すときに外す。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] },
            { id: "acc-native", l: "ネイティブVLAN", ly: "L2", v: "VLAN 999（使わない番号）", r: "トランクでタグなしで流す VLAN。両端でそろえないと、フレームが別の VLAN へ漏れる。" },
          ],
        },
        {
          id: "acc-stp", l: "RSTP", full: "RSTP（ラピッドスパニングツリー）", ly: "L2",
          r: "アクセススイッチ・dist1・dist2 が三角形につながり、ループがある。RSTP で1か所だけ止めて木の形にし、壊れたらすぐ切り替える。",
          rel: ["d1-root"],
          c: [
            { id: "acc-stp1", l: "STP", tc: ["ccna"], ly: "L2", r: "もとの IEEE 802.1D。ループを防ぐ考え方は同じだが、切り替えに30〜50秒かかる。RSTP（802.1w）はこれを速くしたもの。" },
            { id: "acc-rpvst", l: "Rapid PVST+", ly: "L2", r: "Cisco の RSTP。VLAN ごとに木を作るので、VLAN ごとにルートブリッジを決められる。" },
            { id: "acc-bpdu", l: "BPDU", tc: ["ccna"], ly: "L2", v: "2秒ごと", r: "スイッチどうしがブリッジ ID とルートパスコストを伝え合う制御フレーム。RSTP では3回続けて届かないと相手を失ったとみなす。" },
            { id: "acc-cost", l: "パスコスト", ly: "L2", v: "1Gbps：4（短い方式）", r: "dist1 へ直接は 4。dist2 を回ると、その分のコストが足されて大きくなる。" },
            { id: "acc-rootcost", l: "ルートパスコスト", ly: "L2", v: "dist1 直結：4", r: "ルートブリッジまでのパスコストの合計。小さいほうのポートがルートポートになる。" },
            { id: "acc-rootport", l: "ルートポート", tc: ["ccna"], ly: "L2", v: "Gi1/0/49（dist1 へ）", r: "ルートブリッジ dist1 に一番近いポート。ふだんの上りはここだけを通る。" },
            { id: "acc-altport", l: "代替ポート", tc: ["ccna"], ly: "L2", v: "Gi1/0/50（dist2 へ）", r: "予備のポート。ふだんはフレームを通さず、ルートポートが落ちたら待たずにルートポートに替わる。", rel: ["d2-secroot"] },
            { id: "acc-discarding", l: "ディスカーディング", ly: "L2", r: "代替ポートの状態。BPDU は受け取るが、データのフレームは捨て、MAC も覚えない。これがループを防ぐブロッキング。" },
            { id: "acc-learning", l: "リスニングとラーニング", ly: "L2", r: "昔の STP では転送までに 15秒＋15秒待った。RSTP では提案と合意やエッジポートで、この待ちをほぼなくす。" },
            { id: "acc-forwarding", l: "フォワーディング", ly: "L2", r: "フレームを通す状態。PC のポートと、ルートポート・指定ポートがこれになる。" },
            { id: "acc-linktype", l: "リンクタイプ", ly: "L2", v: "上り：P2p・PC：Edge", r: "全二重の上りはポイントツーポイントなので、提案と合意で速く切り替えられる。" },
            { id: "acc-pa", l: "提案と合意", ly: "L2", r: "ポイントツーポイントのリンクで、上が「転送したい」と提案し、下がほかのポートをそろえて合意を返すと、すぐ転送を始める。" },
            { id: "acc-tc", l: "トポロジー変更", tc: ["ccna"], ly: "L2", r: "ルートポートが替わると TC を知らせ、各スイッチが古い MAC アドレステーブルを消して覚え直す。" },
            { id: "acc-storm", l: "ブロードキャストストーム", tc: ["ccna"], ly: "L2", r: "STP がなければ、DHCPDISCOVER のようなブロードキャストが三角形を回り続けて LAN が止まる。" },
          ],
        },
        {
          id: "acc-mactable", l: "MAC アドレステーブル", tc: ["ccna"], ly: "L2",
          r: "VLAN ごとに、どの MAC がどのポートの先にいるかを覚え、宛先のポートにだけ出す。",
          c: [
            { id: "acc-learn", l: "MAC アドレスの学習", ly: "L2", v: "00:00:5E:00:53:21 → Gi1/0/5（VLAN 10）", r: "届いたフレームの送信元 MAC から覚える。仮想 MAC 00:00:0C:9F:F0:0A はルートポートの先だと覚える。" },
            { id: "acc-flood", l: "フラッディング", tc: ["ccna"], ly: "L2", r: "ブロードキャストは VLAN 10 のほかのポートとトランクに出す。代替ポートには出さない。" },
          ],
        },
        { id: "acc-bdomain", l: "ブロードキャストドメイン", tc: ["ccna"], ly: "L2", r: "VLAN 10 が1つのブロードキャストドメイン。DISCOVER も ARP も L3 スイッチの SVI で止まり、VLAN 20 へは行かない。" },
      ],
    },

    /* ---------------- 配線室（ディストリビューション層） ---------------- */
    {
      id: "dist1", l: "L3スイッチ1", full: "ディストリビューションスイッチ1台目（dist1）", zone: "dist", col: 0, row: 1, icon: "router", t: "L3スイッチ",
      r: "フロアのアクセススイッチを束ねる L3 スイッチ。ふだんの HSRP のアクティブで、VLAN 10 の STP のルートブリッジ。DHCP の中継もここ。",
      c: [
        { id: "d1-layer", l: "ディストリビューション層", ly: "L3", r: "アクセス層の VLAN が終わり、ルーティングが始まる層。ゲートウェイの冗長化と DHCP の中継はここで行う。" },
        {
          id: "d1-svi", l: "SVI", ly: "L3", v4: "VLAN 10：192.168.10.2/24", v6: "VLAN 10：2001:db8:a:10::2/64",
          r: "VLAN 10 の中の自分の住所。HSRP の仮想 IP とは別に、2台それぞれが自分の住所を持つ。",
          c: [
            { id: "d1-ivr", l: "VLAN間ルーティング", ly: "L3", r: "VLAN 10 の PC から VLAN 20 のサーバーへのパケットを、SVI で受けてルーティングする。外のルーターまで行かない。" },
            { id: "d1-autostate", l: "autostate", ly: "L3", r: "VLAN 10 に生きたポート（トランクや Po1）が1つもなければ SVI は down になり、HSRP も動かない。" },
            { id: "d1-ttl", l: "TTL", tc: ["ccna"], ly: "L3", v: "64 → 63", r: "ルーティングするたびに1減らす（IPv6 はホップリミット）。宛先 MAC と送信元 MAC も付け替える。" },
          ],
        },
        {
          id: "d1-relay", l: "DHCP リレーエージェント", ly: "L7", ip: 4,
          r: "VLAN 10 に届いた DHCPDISCOVER を受け、サーバー室の DHCP サーバーへ中継する。ブロードキャストは L3 スイッチを越えないので、これがないと住所がもらえない。",
          rel: ["dhcp"],
          c: [
            { id: "d1-helper", l: "ip helper-address", ly: "L7", v: "interface vlan 10 に 192.168.20.10", r: "中継先を書くコマンド。dist2 の VLAN 10 にも同じ設定を入れ、どちらが止まっても中継できるようにする。" },
            { id: "d1-giaddr", l: "giaddr", ly: "L7", v: "192.168.10.2", r: "受けた SVI の住所を DHCP のメッセージに書き込む。サーバーはこれで「192.168.10.0/24 から配る」と分かり、返事もここへ送る。", c: [{ id: "hdr-dhcp", hdr: "dhcp" }] },
            { id: "d1-opt82", l: "オプション 82", ly: "L7", v: "回線 ID・リモート ID", r: "ip dhcp relay information option で、どの機器のどの VLAN から来たかを書き足す。返事を PC へ渡すときには外す。" },
            { id: "d1-unicast", l: "ユニキャスト", tc: ["ccna"], ly: "L3", v: "192.168.10.2 → 192.168.20.10（UDP 67 → 67）", r: "ブロードキャストを、サーバー宛てのふつうのパケットに作り直して送る。だからルーターを越えられる。" },
          ],
        },
        { id: "d1-relay6", l: "DHCPv6 リレー", ly: "L7", ip: 6, v: "ipv6 dhcp relay destination 2001:db8:a:20::10", r: "ff02::1:2 宛ての Information-Request を Relay-Forward に包み、DHCPv6 サーバーへユニキャストで送る。" },
        {
          id: "d1-ra", l: "RA", tc: ["ccna"], ly: "L3", ip: 6, v: "2001:db8:a:10::/64",
          r: "HSRP のアクティブが、仮想リンクローカル fe80::5:73ff:fea0:a を送信元にして RA を出す。PC はこの住所をゲートウェイにする。",
          c: [{ id: "d1-aflag", l: "A フラグ", ly: "L3", v: "A=1", r: "このプレフィックスで SLAAC してよい、という印。" }],
        },
        {
          id: "d1-hsrp", l: "HSRP", ly: "L3", v: "グループ 10",
          r: "dist1 と dist2 で1つのゲートウェイを演じる Cisco の仕組み。優先度の高い dist1 がアクティブとして仮想 IP 宛ての通信を受け持つ。",
          rel: ["d2-standby"],
          c: [
            { id: "d1-fhrp", l: "FHRP", ly: "L3", r: "最初のホップ（ゲートウェイ）を冗長化する仕組みの総称。HSRP・VRRP・GLBP がある。" },
            { id: "d1-hsrpver", l: "HSRP のバージョン", ly: "L3", v: "standby version 2", r: "IPv6 も使うので v2。v1 のグループは 0〜255、v2 は 0〜4095。" },
            { id: "d1-vip", l: "仮想 IP アドレス", ly: "L3", v4: "192.168.10.1", v6: "fe80::5:73ff:fea0:a", r: "PC のデフォルトゲートウェイ。そのときのアクティブが持つ。" },
            { id: "d1-vmac", l: "HSRP の仮想 MAC", ly: "L2", v4: "0000.0C9F.F00A（v2・グループ 10）", v6: "0005.73A0.000A", r: "ARP や NA の答えに使う MAC。v1 なら 0000.0C07.AC0A。アクティブが替わっても同じ値。", rel: ["pc-arpcache"] },
            { id: "d1-prio", l: "HSRP の優先度", ly: "L3", v: "dist1：110・dist2：100（既定）", r: "大きいほうがアクティブになる。同じならインタフェースの IP アドレスが大きいほう。" },
            { id: "d1-hello", l: "HSRP の Hello と Hold", ly: "L3", v: "3秒・10秒", r: "アクティブとスタンバイが3秒ごとに Hello を送り合い、10秒届かなければ相手が止まったとみなす。" },
            { id: "d1-hsrpdst", l: "HSRP の宛先", ly: "L3", v4: "224.0.0.102・UDP 1985", v6: "ff02::66・UDP 2029", r: "Hello の宛先。VLAN 10 の中で、Po1 を通って dist2 に届く。" },
            { id: "d1-hsrpstate", l: "HSRP の状態", ly: "L3", v: "dist1：Active・dist2：Standby", r: "Speak で選出に参加し、Active と Standby が決まる。", c: [
              { id: "d1-showstandby", l: "show standby", ly: "L3", r: "状態・仮想 IP・仮想 MAC・優先度・アクティブとスタンバイの住所を見る。brief を付けると1行ずつ。" },
            ] },
            { id: "d1-preempt", l: "プリエンプト", ly: "L3", r: "既定では無効。dist1 に設定し、止まって戻ってきたらアクティブを取り返すようにする。" },
            { id: "d1-track", l: "track オブジェクト", ly: "L3", v: "コア向けのポートが落ちたら優先度 −20", r: "dist1 のコアへの上りが切れたら優先度を 90 に下げ、上りの生きている dist2 にアクティブを譲る。譲られるように dist2 にもプリエンプトを入れておく。" },
            { id: "d1-hsrp6", l: "HSRP for IPv6", ly: "L3", ip: 6, v: "standby 10 ipv6 autoconfig", r: "仮想 MAC 0005.73A0.000A から仮想リンクローカルを作り、アクティブだけがその住所で RA を出す。" },
            { id: "d1-vrrp3", l: "VRRPv3", ly: "L3", r: "同じ役目の標準の仕組み（RFC 5798、今は RFC 9568）。IPv4 と IPv6 の両方に使え、ほかのメーカーの機器が混ざるならこちら。仮想 MAC は 00:00:5E:00:01:xx・02:xx。" },
          ],
        },
        {
          id: "d1-root", l: "ルートブリッジ", tc: ["ccna"], ly: "L2",
          r: "VLAN 10 の STP の木の根。ゲートウェイ（HSRP のアクティブ）と同じ機器にすると、上りの道がまっすぐになる。",
          c: [
            { id: "d1-bid", l: "ブリッジID", ly: "L2", v: "24586.(dist1 の MAC)", r: "プライオリティ 24576 に VLAN 番号 10 を足した値と MAC を並べたもの。一番小さいスイッチがルートブリッジになる。" },
            { id: "d1-bprio", l: "root primary と root secondary", ly: "L2", v: "dist1：root primary（24576）", r: "spanning-tree vlan 10 root primary で、確実に dist1 が根になるようにする。dist2 は secondary。" },
            { id: "d1-desig", l: "指定ポート", tc: ["ccna"], ly: "L2", r: "ルートブリッジのポートはすべて指定ポートで、フォワーディング。" },
            { id: "d1-rootguard", l: "ルートガード", tc: ["ccna"], ly: "L2", r: "アクセススイッチへのポートに設定し、下から自分より強い BPDU が来ても根を奪わせない。" },
          ],
        },
        {
          id: "d1-ec", l: "EtherChannel", tc: ["ccna"], ly: "L2", v: "Po1（10Gbps × 2・トランク）",
          r: "dist1 と dist2 の間の2本の線を1本の論理リンクに束ねる。HSRP の Hello や、dist2 から VLAN 10 へ戻るフレームはここを通る。",
          c: [
            { id: "d1-lacp", l: "LACP", tc: ["ccna"], ly: "L2", v: "channel-group 1 mode active", r: "IEEE 802.1AX の交渉の手順。両端が LACPDU を送り合い、設定のそろった線だけを束に入れる。" },
            { id: "d1-lacpdu", l: "LACPDU", ly: "L2", r: "定期的に送り合う制御フレーム。届かなくなった線は束から外す。" },
            { id: "d1-po", l: "ポートチャネル", ly: "L2", v: "interface Port-channel1", r: "束ねた論理インタフェース。トランクや許可 VLAN の設定はここに書く。" },
            { id: "d1-ecstp", l: "EtherChannelとSTP", ly: "L2", r: "STP は束を1本のポートとして見るので、2本あってもどちらかを止めずに両方使える。" },
            { id: "d1-pagp", l: "PAgP", ly: "L2", r: "Cisco 独自の束ね方。ここではほかのメーカーとも組める標準の LACP を使う。" },
            { id: "d1-hash", l: "負荷分散", tc: ["ccna"], ly: "L2", r: "どの線に載せるかはアドレスのハッシュで決める。同じ通信は同じ線を通るので順番が入れ替わらない。" },
          ],
        },
        {
          id: "d1-routed", l: "ルーテッドポート", ly: "L3", v: "10.0.1.1/30（コアへ）",
          r: "コアへの線は VLAN を持たない L3 のポート。STP は関わらず、ルーティングで2本の道を使い分ける。",
          c: [{ id: "d1-ospf", l: "OSPF", tc: ["ccna"], ly: "L3", r: "コアと経路を交換する。VLAN 10 の 192.168.10.0/24 をコアに知らせ、VLAN 20 への経路をもらう。" }],
        },
      ],
    },
    {
      id: "dist2", l: "L3スイッチ2", full: "ディストリビューションスイッチ2台目（dist2）", zone: "dist", col: 0, row: 0, icon: "router", t: "L3スイッチ",
      r: "dist1 と同じ役目を持つ予備の L3 スイッチ。ふだんは HSRP のスタンバイで、dist1 が止まるとゲートウェイとルートブリッジを引き継ぐ。",
      c: [
        { id: "d2-svi", l: "SVI", ly: "L3", v4: "VLAN 10：192.168.10.3/24", v6: "VLAN 10：2001:db8:a:10::3/64", r: "dist2 の自分の住所。DHCP の中継もするので、サーバーには giaddr 192.168.10.3 の DISCOVER も届く。ルーティングしたフレームは自分の MAC で出す。" },
        {
          id: "d2-standby", l: "スタンバイルーター", t: false, ly: "L3", v: "優先度 100",
          d: "HSRP のグループで、アクティブの次に優先度が高く、アクティブが止まったらすぐ引き継ぐ役のルーター。ふだんは仮想 IP 宛ての通信を受け持たない。",
          s: [HSRP],
          r: "dist1 の Hello を聞き続ける。仮想 MAC 宛てのフレームが来ても受け取らない。",
          c: [
            {
              id: "d2-takeover", l: "アクティブへの切り替え", t: false, ly: "L3", v: "Hold 10秒",
              d: "スタンバイが、Hold の時間だけアクティブの Hello を受け取れなかったとき、自分がアクティブになって仮想 IP と仮想 MAC を引き継ぐこと。",
              s: [HSRP],
              r: "dist1 が止まると約10秒でアクティブになる。PC 側の設定は何も変わらない。",
            },
            { id: "d2-garp", l: "Gratuitous ARP", tc: ["ccna"], ly: "L2", v: "192.168.10.1 は 00:00:0C:9F:F0:0A", r: "アクティブになった直後に送る。スイッチが仮想 MAC の場所（dist2 側のポート）を覚え直す。" },
          ],
        },
        { id: "d2-secroot", l: "セカンダリのルートブリッジ", t: "root primary と root secondary", ly: "L2", v: "28672", r: "dist1 が止まったら次の根になる。アクセススイッチの代替ポートは dist2 へのポートなので、すぐ切り替わる。" },
        { id: "d2-mhsrp", l: "HSRP による負荷分散", ly: "L3", r: "VLAN ごとにアクティブを分けて、2台とも働かせる方法。ここでは VLAN 10 は dist1、別のフロアの VLAN 11 は dist2 をアクティブにする。" },
      ],
    },

    /* ---------------- サーバー室（コア層） ---------------- */
    {
      id: "core", l: "コアスイッチ", full: "コアスイッチ（サーバー室の L3 スイッチ）", zone: "srv", col: 0, row: 1, icon: "binary-tree-2", t: "L3スイッチ",
      r: "各フロアのディストリビューションスイッチをつなぐ本社の背骨。サーバーの VLAN 20 のゲートウェイも受け持つ。",
      c: [
        { id: "core-layer", l: "コア層", ly: "L3", r: "建物じゅうの通信が集まる層。速く転送することに徹し、細かい制御はディストリビューション層に任せる。" },
        {
          id: "core-3tier", l: "3層構成", ly: "L3", r: "アクセス・ディストリビューション・コアに分ける設計。フロアが増えてもディストリビューションの組を足すだけで済み、障害の範囲も小さくなる。",
          c: [
            { id: "core-2tier", l: "2層構成", ly: "L3", r: "小さい拠点ではコアとディストリビューションを1組にまとめる（コラプストコア）。" },
            { id: "core-routedacc", l: "ルーテッドアクセス", ly: "L3", r: "アクセススイッチまで L3 にして STP と HSRP をなくす別の設計。ここでは VLAN をフロアにまたがせたいので L2 アクセスにしている。" },
          ],
        },
        { id: "core-svi", l: "SVI", ly: "L3", v4: "VLAN 20：192.168.20.1/24", v6: "VLAN 20：2001:db8:a:20::1/64", r: "サーバーの VLAN 20 のゲートウェイ。dist1 から来たパケットを VLAN 20 へルーティングする。" },
        {
          id: "core-rtable", l: "ルーティングテーブル", tc: ["ccna"], ly: "L3",
          r: "192.168.10.0/24 へは dist1 と dist2 の2本、192.168.20.0/24 は自分の SVI の先。",
          c: [
            { id: "core-connected", l: "直結ルート", ly: "L3", v: "192.168.20.0/24・10.0.1.0/30・10.0.2.0/30", r: "SVI やルーテッドポートに住所を付けると自動で入る。" },
            { id: "core-ospf", l: "OSPF", tc: ["ccna"], ly: "L3", v: "192.168.10.0/24 via 10.0.1.1・10.0.2.1", r: "dist1 と dist2 の両方から VLAN 10 の経路を学ぶ。片方の隣接が切れると、その経路を消す。" },
            { id: "core-ecmp", l: "ECMP", ly: "L3", r: "コストの同じ2本の経路をどちらも使う。帰りのパケットはハッシュで dist2 側を通ることもある。" },
          ],
        },
        { id: "core-routed", l: "ルーテッドポート", ly: "L3", v: "10.0.1.2（dist1 へ）・10.0.2.2（dist2 へ）", r: "ディストリビューションとの線は L3 でつなぐので、コアとの間にループも STP もない。" },
      ],
    },
    {
      id: "dhcp", l: "DHCPサーバー", full: "DHCP サーバー（192.168.20.10）", zone: "srv", col: 1, row: 0, icon: "server-cog", t: "DHCP サーバー",
      r: "本社の全フロアの住所を配るサーバー。どのフロアから来たかは giaddr で見分ける。",
      c: [
        { id: "dhcp-opt", l: "DHCP オプション", ly: "L7", v: "3（ルーター）= 192.168.10.1・6（DNS）・51（リース時間）", r: "住所と一緒に渡す設定。ルーターのオプションには、どちらかの L3 スイッチではなく HSRP の仮想 IP を入れる。" },
        { id: "dhcp-msgtype", l: "DHCP メッセージタイプ", ly: "L7", v: "オプション 53：1=DISCOVER・2=OFFER・3=REQUEST・5=ACK", r: "どのメッセージかはこのオプションで見分ける。" },
        { id: "dhcp-binding", l: "DHCP バインディング", ly: "L7", v: "00:00:5E:00:53:21 → 192.168.10.21", r: "どの MAC にどの住所を貸したかの記録。ACK を返すと書き込む。" },
        { id: "dhcp-v6", l: "DHCPv6", ly: "L7", ip: 6, v: "Relay-Forward → Relay-Reply", r: "リレーから届いた Information-Request に DNS サーバーのアドレスなどを答え、Relay-Reply に包んで dist1 へ返す。" },
        { id: "dhcp-duid", l: "DUID", ly: "L7", ip: 6, r: "DHCPv6 で相手を見分ける ID。IPv4 のように MAC で見分けるのではない。" },
      ],
    },
    {
      id: "fs", l: "ファイルサーバー", full: "ファイルサーバー（fs1・192.168.20.20）", zone: "srv", col: 1, row: 1, icon: "folders", t: false,
      d: "社内のファイルを置き、共有フォルダーとして LAN の PC に見せるサーバー。",
      s: [MEDP],
      r: "このシナリオのゴール。VLAN 20 にいて、VLAN 10 の PC から見るとルーティングの先にいる。",
      c: [
        { id: "fs-gw", l: "デフォルトゲートウェイ", tc: ["ccna"], ly: "L3", v4: "192.168.20.1", v6: "2001:db8:a:20::1", r: "PC への返事を渡すコアの SVI。" },
        { id: "fs-smb", l: "SMB", ly: "L7", v: "TCP 445", r: "PC の SYN に SYN/ACK を返し、共有フォルダー soumu の一覧を渡す。" },
      ],
    },
  ],
  links: [
    ["pc", "acc"], ["acc", "dist1"], ["acc", "dist2"], ["dist1", "dist2"],
    ["dist1", "core"], ["dist2", "core"], ["core", "dhcp"], ["core", "fs"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "新しい PC のケーブルを、机の差し込み口（アクセススイッチの Gi1/0/5）に挿す。PortFast（エッジポート）なので、リンクが上がるとすぐフォワーディングになる。", path: ["pc", "acc"], on: ["acc-access", "acc-vlan", "acc-pvid", "acc-portfast", "acc-edge", "acc-forwarding", "acc-layer"] },
    { t: "アクセススイッチは dist1 と dist2 に1本ずつつながり、三角形のループがある。RSTP でルートブリッジの dist1 への線がルートポート、dist2 への線が代替ポート（ディスカーディング）になっている。", path: ["acc", "dist1", "dist2", "acc"], on: ["acc-stp", "acc-stp1", "acc-rpvst", "acc-bpdu", "acc-cost", "acc-rootcost", "acc-linktype", "acc-pa", "acc-rootport", "acc-altport", "acc-discarding", "d1-root", "d1-bid", "d1-bprio", "acc-storm"] },
    { t: "dist1 と dist2 の間は 10Gbps の線2本を LACP で束ねた Po1（トランク）。STP は1本のポートとして扱うので、両方の線を使える。", path: ["dist1", "dist2"], on: ["d1-ec", "d1-lacp", "d1-lacpdu", "d1-po", "d1-ecstp", "d1-pagp"] },
    { ip: 4, t: "PC が DHCPDISCOVER をブロードキャストで送る。ポートセキュリティが送信元 MAC を覚え、スイッチは VLAN 10 の中に流す。トランクに出すときに VLAN 10 のタグを付ける。Po1 を通って dist2 にも届く。", path: ["pc", "acc", "dist1", "dist2"], pk: [
      { seg: ["pc", "acc"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "なし（タグなし）" },
      { seg: ["acc", "dist1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "10（802.1Q タグ）", note: "アクセススイッチがトランクへ出すときに VLAN 10 のタグを差し込む。MAC と IP は変わらない。" },
    ], on: ["pc-dhcp", "pc-discover", "pc-prl", "pc-dhcpport", "pc-mac", "acc-sticky", "acc-flood", "acc-bdomain", "acc-trunk", "acc-dot1q", "acc-native"] },
    { ip: 4, t: "dist1 の VLAN 10 の SVI に ip helper-address がある。DHCP リレーとして giaddr に 192.168.10.2 を書き、オプション 82 を足して、サーバー宛てのユニキャストで送る。dist2 も同じように中継する。", path: ["dist1", "core", "dhcp"], pk: [
      { seg: ["acc", "dist1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "10", giaddr: "0.0.0.0" },
      { seg: ["dist1", "core"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:12", sip: "192.168.10.2", dip: "192.168.20.10", ttl: "64", sport: "67", dport: "67", giaddr: "192.168.10.2", "オプション82": "回線 ID・リモート ID", note: "リレーがブロードキャストをサーバー宛てのユニキャストに作り直す。送信元は受けた SVI の住所、ポートは 67 → 67。" },
      { seg: ["core", "dhcp"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: "192.168.10.2", dip: "192.168.20.10", ttl: "63", sport: "67", dport: "67", giaddr: "192.168.10.2", "オプション82": "回線 ID・リモート ID", note: "コアが VLAN 20 へルーティングし、MAC を付け替えて TTL を1減らす。" },
    ], on: ["d1-svi", "d1-relay", "d1-helper", "d1-giaddr", "d1-opt82", "d1-unicast", "d1-routed", "d2-svi", "core-svi"] },
    { ip: 4, t: "DHCP サーバーは giaddr を見て 192.168.10.0/24 の範囲から 192.168.10.21 を選び、DHCPOFFER を giaddr へ返す。dist1 はオプション 82 を外し、PC の MAC 宛てに渡す。", path: ["dhcp", "core", "dist1", "acc", "pc"], pk: [
      { seg: ["dhcp", "core"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:40", sip: "192.168.20.10", dip: "192.168.10.2", ttl: "64", sport: "67", dport: "67", yiaddr: "192.168.10.21" },
      { seg: ["core", "dist1"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:31", sip: "192.168.20.10", dip: "192.168.10.2", ttl: "63", sport: "67", dport: "67", yiaddr: "192.168.10.21" },
      { seg: ["dist1", "acc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:02", sip: "192.168.10.2", dip: "192.168.10.21", ttl: "64", sport: "67", dport: "68", yiaddr: "192.168.10.21", "VLAN": "10（802.1Q タグ）", note: "リレーが PC 宛てに出し直す。ブロードキャストフラグが 0 なので、PC の MAC と yiaddr 宛てのユニキャストになる。" },
      { seg: ["acc", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:02", sip: "192.168.10.2", dip: "192.168.10.21", ttl: "64", sport: "67", dport: "68", yiaddr: "192.168.10.21", "VLAN": "なし（タグを外す）", note: "アクセスポートから出すときにタグを外す。" },
    ], on: ["pc-offer", "dhcp-opt", "dhcp-msgtype", "d1-giaddr", "d1-opt82", "acc-dot1q"] },
    { ip: 4, t: "PC が DHCPREQUEST を送り、同じ道でサーバーが DHCPACK を返す。IP アドレス 192.168.10.21/24、デフォルトゲートウェイ 192.168.10.1（HSRP の仮想 IP）が決まる。", path: ["pc", "acc", "dist1", "core", "dhcp", "core", "dist1", "acc", "pc"], on: ["pc-dora", "pc-request", "pc-ack", "pc-ipconf", "pc-addr", "pc-mask", "pc-gw", "pc-dnsaddr", "pc-lease", "dhcp-binding"] },
    { ip: 6, t: "PC がルーター要請を送る。HSRP のアクティブの dist1 が、仮想リンクローカル fe80::5:73ff:fea0:a から RA を返す。プレフィックス 2001:db8:a:10::/64、M=0・O=1・A=1。", path: ["pc", "acc", "dist1", "acc", "pc"], on: ["pc-slaac", "pc-rs", "d1-ra", "d1-aflag", "pc-oflag", "d1-hsrp6", "d1-vip", "pc-icmpv6"] },
    { ip: 6, t: "PC は EUI-64 でインタフェース ID を作って 2001:db8:a:10:200:5eff:fe00:5321 とし、DAD で重複がないか確かめる。ゲートウェイは RA の送信元の仮想リンクローカル。", path: ["pc"], on: ["pc-eui64", "pc-dad", "pc-addr", "pc-gua", "pc-lla", "pc-gw"] },
    { ip: 6, t: "O フラグが 1 なので、ステートレス DHCPv6 の Information-Request を ff02::1:2 へ送る。dist1 のリレーが Relay-Forward に包んでサーバーへ届け、DNS サーバーのアドレスが返る。", path: ["pc", "acc", "dist1", "core", "dhcp"], pk: [
      { seg: ["pc", "dist1"], dmac: "33:33:00:01:00:02", smac: "00:00:5E:00:53:21", sip: "fe80::200:5eff:fe00:5321", dip: "ff02::1:2", sport: "546", dport: "547", "メッセージ": "Information-Request" },
      { seg: ["dist1", "core"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:12", sip: "2001:db8:a:10::2", dip: "2001:db8:a:20::10", ttl: "64", sport: "547", dport: "547", "メッセージ": "Relay-Forward（中に Information-Request）", "link-address": "2001:db8:a:10::2", note: "リレーがマルチキャストをサーバー宛てのユニキャストに包み直す。link-address で VLAN 10 から来たと分かる。" },
      { seg: ["core", "dhcp"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: "2001:db8:a:10::2", dip: "2001:db8:a:20::10", ttl: "63", sport: "547", dport: "547", "メッセージ": "Relay-Forward（中に Information-Request）", "link-address": "2001:db8:a:10::2" },
    ], on: ["pc-dhcpv6", "pc-ff0212", "d1-relay6", "dhcp-v6", "dhcp-duid"] },
    { t: "その間も dist1 と dist2 は Po1 を通して3秒ごとに HSRP の Hello を送り合っている。優先度 110 の dist1 がアクティブ、100 の dist2 がスタンバイ。dist1 はプリエンプトとトラッキングつき。", path: ["dist1", "dist2", "dist1"], on: ["d1-hsrp", "d1-fhrp", "d1-hsrpver", "d1-prio", "d1-hello", "d1-hsrpdst", "d1-hsrpstate", "d1-showstandby", "d1-preempt", "d1-track", "d2-standby", "d2-mhsrp", "d1-vrrp3"] },
    { ip: 4, t: "共有フォルダー \\\\fs1\\soumu を開く。192.168.20.20 は自分の /24 の外なので、ゲートウェイ 192.168.10.1 の MAC を ARP で聞く。答えるのはアクティブの dist1 だけで、答えは仮想 MAC。", path: ["pc", "acc", "dist1", "acc", "pc"], pk: [
      { seg: ["pc", "dist1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "ARP": "192.168.10.1 の MAC は？（リクエスト）" },
      { seg: ["dist1", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:0C:9F:F0:0A", "ARP": "192.168.10.1 は 00:00:0C:9F:F0:0A（リプライ）", note: "答えの MAC は dist1 の本当の MAC（:02）ではなく HSRP の仮想 MAC。スタンバイの dist2 は答えない。" },
    ], on: ["pc-smb", "pc-mask", "pc-arp", "pc-bcast", "d1-vip", "d1-vmac", "pc-arpcache", "acc-learn"] },
    { ip: 6, t: "共有フォルダーを開く。ゲートウェイ fe80::5:73ff:fea0:a の MAC を近隣要請で聞き、dist1 が近隣広告で仮想 MAC 0005.73A0.000A を返す。", path: ["pc", "acc", "dist1", "acc", "pc"], on: ["pc-smb", "pc-ndp", "pc-ns", "pc-na", "d1-vmac", "acc-learn"] },
    { ip: 4, t: "TCP 445 番へ SYN を送る。dist1 が SVI で受けて VLAN 間ルーティングし、ルーテッドポートでコアへ。コアが VLAN 20 の SVI からファイルサーバーへ渡す。", path: ["pc", "acc", "dist1", "core", "fs"], pk: [
      { seg: ["pc", "dist1"], dmac: "00:00:0C:9F:F0:0A", smac: "00:00:5E:00:53:21", sip: "192.168.10.21", dip: "192.168.20.20", ttl: "64", sport: "50000", dport: "445", "VLAN": "10（トランクの上ではタグ付き）" },
      { seg: ["dist1", "core"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:12", sip: "192.168.10.21", dip: "192.168.20.20", ttl: "63", sport: "50000", dport: "445", "VLAN": "なし（ルーテッドポート）", note: "ルーティングで MAC を付け替え、TTL を1減らす。コアへの線は VLAN を持たない L3 のポート。" },
      { seg: ["core", "fs"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:30", sip: "192.168.10.21", dip: "192.168.20.20", ttl: "62", sport: "50000", dport: "445", "VLAN": "20", note: "コアの VLAN 20 の SVI から出る。IP アドレスとポートは端から端まで変わらない。" },
    ], on: ["pc-3way", "pc-ip4hdr", "d1-svi", "d1-ivr", "d1-ttl", "d1-routed", "d1-ospf", "core-svi", "core-rtable", "core-connected"] },
    { ip: 6, t: "TCP 445 番へ SYN を送る。IPv6 でも同じ道で、dist1 と コアがホップリミットを1ずつ減らしてファイルサーバーへ届ける。", path: ["pc", "acc", "dist1", "core", "fs"], pk: [
      { seg: ["pc", "dist1"], dmac: "00:05:73:A0:00:0A", smac: "00:00:5E:00:53:21", sip: "2001:db8:a:10:200:5eff:fe00:5321", dip: "2001:db8:a:20::20", ttl: "64", sport: "50000", dport: "445", "VLAN": "10（トランクの上ではタグ付き）" },
      { seg: ["dist1", "core"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:12", sip: "2001:db8:a:10:200:5eff:fe00:5321", dip: "2001:db8:a:20::20", ttl: "63", sport: "50000", dport: "445", "VLAN": "なし（ルーテッドポート）", note: "MAC を付け替え、ホップリミットを1減らす。" },
      { seg: ["core", "fs"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:30", sip: "2001:db8:a:10:200:5eff:fe00:5321", dip: "2001:db8:a:20::20", ttl: "62", sport: "50000", dport: "445", "VLAN": "20" },
    ], on: ["pc-3way", "pc-ip6hdr", "d1-svi", "d1-ivr", "d1-ttl", "d1-routed", "d1-ospf", "core-svi", "core-rtable"] },
    { t: "通った道を3層で見ると、アクセス層（PC のスイッチ）→ ディストリビューション層（VLAN の終わりとゲートウェイ）→ コア層（建物の背骨）→ サーバー。", path: ["acc", "dist1", "core", "fs"], on: ["acc-layer", "d1-layer", "core-layer", "core-3tier", "core-2tier", "core-routedacc", "core-routed"] },
    { t: "ファイルサーバーが SYN/ACK を返す。コアは ECMP で dist2 側を選ぶこともある。dist2 は自分の SVI の MAC で VLAN 10 へ出し、代替ポートは止まっているので Po1 → dist1 → アクセススイッチと回って PC に届く。", path: ["fs", "core", "dist2", "dist1", "acc", "pc"], pk: [
      { seg: ["fs", "core"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:50", sip: ["192.168.20.20", "2001:db8:a:20::20"], dip: ["192.168.10.21", "2001:db8:a:10:200:5eff:fe00:5321"], ttl: "64", sport: "445", dport: "50000", "VLAN": "20" },
      { seg: ["core", "dist2"], dmac: "00:00:5E:00:53:13", smac: "00:00:5E:00:53:32", sip: ["192.168.20.20", "2001:db8:a:20::20"], dip: ["192.168.10.21", "2001:db8:a:10:200:5eff:fe00:5321"], ttl: "63", sport: "445", dport: "50000", "VLAN": "なし（ルーテッドポート）", note: "コアは同じコストの2本から、ハッシュで dist2 側を選んだ。行きと帰りで道が違ってよい。" },
      { seg: ["dist2", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:03", sip: ["192.168.20.20", "2001:db8:a:20::20"], dip: ["192.168.10.21", "2001:db8:a:10:200:5eff:fe00:5321"], ttl: "62", sport: "445", dport: "50000", "VLAN": "10（Po1 とトランクの上ではタグ付き）", note: "dist2 は仮想 MAC ではなく自分の SVI の MAC で出す。その先は L2 の Po1 と dist1 を通るので、MAC は変わらない。" },
    ], on: ["core-ecmp", "core-ospf", "d2-svi", "d1-ec", "d1-hash", "acc-altport", "fs-gw", "fs-smb"] },
    { t: "PC が ACK を返して TCP の接続ができ、SMB で共有フォルダー soumu の一覧がエクスプローラーに出る。", path: ["pc", "acc", "dist1", "core", "fs"], on: ["pc-smb", "pc-3way", "fs-smb"] },
  ],
  faults: [
    {
      id: "portsec-violation", l: "前の PC の MAC が残っていて、ポートセキュリティでポートが止まる",
      after: 0,
      at: "acc",
      steps: [
        { t: "Gi1/0/5 には、入れ替える前の PC の MAC 00:00:5E:00:53:20 がスティッキー学習で設定に残っていた（最大 MAC 数 1）。新しい PC がリンクを上げ、最初のフレームを送る。", path: ["pc", "acc"], on: ["acc-access", "acc-portsec", "acc-sticky"] },
        { t: "送信元 00:00:5E:00:53:21 は覚えている MAC と違うので、セキュリティ違反になる。違反時の動きが shutdown なので、ポートは err-disabled になってリンクが落ちる。", path: ["acc"], on: ["acc-violation", "acc-errdis", "acc-errrec"] },
        { t: "PC からはケーブルが抜けたように見え、「ネットワーク ケーブルが接続されていません」と出る。DHCP も RA も始まらず、住所は何も付かない。", path: ["pc"], on: ["pc-ipconf", "pc-ipconfig"] },
      ],
      check: "スイッチで show interfaces status err-disabled と show port-security interface Gi1/0/5 を見て、違反の回数と最後の送信元 MAC を確かめる。古い MAC を clear port-security sticky interface Gi1/0/5 で消し、shutdown → no shutdown で戻す。",
    },
    {
      id: "helper-missing", l: "SVI に ip helper-address がなく、DHCP の DISCOVER がサーバーに届かない",
      after: 3,
      at: "dist1",
      steps: [
        { t: "PC が DHCPDISCOVER をブロードキャストで送り、dist1 と dist2 の VLAN 10 の SVI まで届く。ところが VLAN を作り直したときに、2台とも ip helper-address を入れ忘れていた。", path: ["pc", "acc", "dist1", "dist2"], on: ["pc-discover", "acc-flood", "d1-svi", "d2-svi", "d1-helper"] },
        { t: "ブロードキャストは L3 スイッチを越えないので、DISCOVER はそこで終わる。DHCP サーバーには何も届かず、PC は間を空けて何度か送り直す。", path: ["pc", "acc", "dist1"], on: ["d1-relay", "pc-dhcp", "pc-dhcpport", "acc-bdomain"] },
        { t: "PC は 169.254.x.x を自分で付け、「インターネットなし」と出る。IPv6 は RA で住所を作れるので、IPv6 だけで届く相手には通じ、IPv4 の \\\\192.168.20.20 は「ネットワーク パスが見つかりません」になる。", path: ["pc"], on: ["pc-apipa", "pc-ipconfig", "pc-slaac"] },
      ],
      check: "ipconfig /all で 169.254 なら DHCP の答えが来ていない。dist1・dist2 で show ip interface vlan 10 を見て「Helper address is not set」なら、interface vlan 10 に ip helper-address 192.168.20.10 を入れる。",
    },
    {
      id: "dist1-down", l: "dist1 の電源が落ちる（RSTP と HSRP の切り替え）",
      after: 16,
      at: "dist1",
      steps: [
        { t: "ファイルのコピー中に dist1 の電源が落ちる。アクセススイッチのルートポートのリンクが切れ、RSTP は代替ポート（dist2 へ）をすぐルートポートにしてフォワーディングにする。dist2 がルートブリッジになり、トポロジー変更で MAC アドレステーブルを消す。", path: ["acc", "dist2"], on: ["acc-rootport", "acc-altport", "acc-forwarding", "acc-tc", "d2-secroot"] },
        { t: "L2 の道はすぐ戻ったが、dist2 はまだスタンバイなので、仮想 MAC 宛ての PC のフレームを受け取らない。Hold の10秒、dist1 の Hello が届かないのを待つ。", path: ["pc", "acc", "dist2"], on: ["d2-standby", "d1-hello", "d1-vmac"] },
        { t: "10秒たって dist2 がアクティブになり、仮想 IP と仮想 MAC を引き継いで Gratuitous ARP を送る。スイッチは仮想 MAC が dist2 側にいると覚え直す。コアも OSPF で dist1 の経路を消し、帰りは dist2 だけを通る。", path: ["dist2", "acc", "pc"], on: ["d2-takeover", "d2-garp", "acc-learn", "core-ospf", "core-ecmp"] },
        { t: "PC の ARP キャッシュもゲートウェイの設定もそのままで、通信が戻る。利用者にはコピーの進み具合が10秒ほど止まってから続きが進むように見え、エラーにはならない。", path: ["pc", "acc", "dist2", "core", "fs"], on: ["pc-arpcache", "pc-gw", "pc-smb"] },
      ],
      check: "dist2 で show standby brief が Active、show spanning-tree vlan 10 でルートブリッジが dist2 になっているか見る。止まる時間を縮めたいなら、HSRP の Hello と Hold を短くする（例 1秒・3秒）。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "ゲートウェイ宛てなら HSRP の仮想 MAC 00:00:0C:9F:F0:0A。DISCOVER や ARP リクエストは FF:FF:FF:FF:FF:FF。"],
        ["送信元MACアドレス", 48, "PC の 00:00:5E:00:53:21。ポートセキュリティはこの値を見る。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケットや ARP。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    dot1q: {
      title: "IEEE 802.1Q タグ付きフレーム（トランクの上）", src: [IEEE1Q],
      fields: [
        ["宛先MACアドレス", 48, "タグがない場合と同じ。"],
        ["送信元MACアドレス", 48, "タグがない場合と同じ。"],
        ["TPID", 16, "0x8100。タイプの位置にこの値があると、タグ付きだと分かる。"],
        ["PCP", 3, "優先度（0〜7）。QoS に使う。"],
        ["DEI", 1, "混雑したとき先に捨ててよい印。"],
        ["VID", 12, "VLAN の番号。ここでは 10。0 と 4095 は予約で、使えるのは 1〜4094。ネイティブ VLAN のフレームにはタグ自体を付けない。"],
        ["タイプ", 16, "もとのフレームのタイプ（IPv4 は 0x0800）。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "タグを足すと中身が変わるので、スイッチが計算し直す。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。ふつう 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知。"], ["全長", 16, "ヘッダーとデータを合わせた長さ（バイト）。"],
        ["識別子", 16, "フラグメントの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）。"],
        ["フラグメントオフセット", 13, "断片が元のどこにあたるか。"], ["TTL", 8, "L3 スイッチを通るたびに1減る。dist1 で 63、コアで 62。"],
        ["プロトコル", 8, "TCP は 6、UDP（DHCP）は 17。"], ["ヘッダーチェックサム", 16, "TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "PC の 192.168.10.21（DISCOVER では 0.0.0.0、リレーの後は 192.168.10.2）。"], ["宛先IPアドレス", 32, "ファイルサーバーの 192.168.20.20。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "基本ヘッダー40バイトの後ろの長さ。"],
        ["次ヘッダー", 8, "TCP は 6、UDP（DHCPv6）は 17、ICMPv6（RS・RA・NS・NA）は 58。"], ["ホップリミット", 8, "L3 スイッチごとに1減る。RA や NS は 255 で送り、受け手は 255 のものだけ信じる。"],
        ["送信元IPアドレス", 128, "2001:db8:a:10:200:5eff:fe00:5321（RS・DHCPv6 ではリンクローカル）。"], ["宛先IPアドレス", 128, "2001:db8:a:20::20。"],
      ],
    },
    dhcp: {
      title: "DHCP メッセージ（BOOTP の形）", src: [RFC(2131, "DHCP"), RFC(3046, "DHCP リレーエージェント情報オプション")],
      fields: [
        ["op", 8, "1 = クライアントから（DISCOVER・REQUEST）、2 = サーバーから（OFFER・ACK）。"],
        ["htype", 8, "ハードウェアの種類。Ethernet は 1。"],
        ["hlen", 8, "ハードウェアアドレスの長さ。MAC は 6。"],
        ["hops", 8, "リレーを1つ越えるたびに1増える。"],
        ["xid", 32, "やり取りを見分ける番号。PC が決め、OFFER や ACK も同じ値で返る。"],
        ["secs", 16, "PC が住所を探し始めてからの秒数。"],
        ["flags", 16, "先頭1ビットがブロードキャストフラグ。0 ならリレーは PC へユニキャストで渡す。"],
        ["ciaddr", 32, "PC が今使っている住所。最初は 0.0.0.0。"],
        ["yiaddr", 32, "サーバーが PC に渡す住所。ここでは 192.168.10.21。"],
        ["siaddr", 32, "次に使うサーバー（ネットワークブートなど）の住所。"],
        ["giaddr", 32, "リレーが書き込む、受けた SVI の住所 192.168.10.2。サーバーはこれで配る範囲を選び、返事をここへ送る。"],
        ["chaddr", 128, "PC の MAC 00:00:5E:00:53:21（16バイトの欄の先頭6バイト）。"],
        ["sname", 512, "サーバーのホスト名（任意）。"],
        ["file", 1024, "ブートファイル名（任意）。"],
        ["オプション", 0, "先頭にマジッククッキー 99.130.83.99。53（メッセージタイプ）・3（ルーター）・6（DNS）・51（リース時間）・82（リレーエージェント情報）など。"],
      ],
    },
  },
};
