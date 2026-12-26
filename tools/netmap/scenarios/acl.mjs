/*
  シナリオ：那覇の会社のルーターの ACL で、経理のサーバーには経理部の PC だけが入れるようにする

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は ACL の照合の順番と置き場所：拡張 ACL・ワイルドカードマスク・上から順の照合・暗黙の deny・名前付きと番号付き・
  行番号での挿入・in と out・established・一致数・ICMP の到達不能（管理上禁止）・VTY の access-class・IPv6 ACL の暗黙の ND 許可。
  VLAN やスイッチの冗長化は campus、ファイル共有の認証は lanfile、ゼロトラストは ztna が受け持つので、ここでは深入りしない。
  例の値は私設アドレスと、RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx を使う。

  この例の値
    VLAN 10（営業部）192.168.10.0/24・2001:db8:a:10::/64   営業部の PC .11
    VLAN 20（経理部）192.168.20.0/24・2001:db8:a:20::/64   経理部の PC .21
    VLAN 99（情報システム部）192.168.99.0/24・2001:db8:a:99::/64   情シスの PC .5
    各 VLAN のゲートウェイは L3 スイッチの SVI の .1（IPv6 は fe80::1）
    L3 スイッチ〜ルーター g0/0：10.0.0.0/30（L3 スイッチ .1・ルーター .2）・2001:db8:a:ff::/64（::1・::2）
    VLAN 30（経理のサーバー）192.168.30.0/24・2001:db8:a:30::/64   ルーター g0/1 .1・サーバー .10
    MAC：営業部の PC :11・経理部の PC :21・情シスの PC :05・L3 スイッチの SVI :01・L3 スイッチのルーター向け :02
         ルーター g0/0 :03・ルーター g0/1 :04・経理サーバー :10

  ルーターの ACL（IPv6 は TO-KEIRI-SRV6 として同じ形で書く）
    ip access-list extended TO-KEIRI-SRV      … g0/0 に in で付ける（送信元に近い側）
      10 permit tcp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq 443
      20 permit tcp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq 445
      25 permit tcp 192.168.99.0 0.0.0.255 host 192.168.30.10 eq 22   … あとから行番号で挿入
      30 deny   ip any host 192.168.30.10 log
      40 permit ip any any
    ip access-list extended FROM-KEIRI-SRV    … g0/1 に in で付ける（サーバーから始まる TCP を止める）
      10 permit tcp host 192.168.30.10 any established
    ip access-list standard VTY-MGMT          … line vty 0 4 に access-class で付ける
      10 permit 192.168.99.0 0.0.0.255
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const ACLOV = { label: "Cisco「Security Configuration Guide: Access Control Lists - IP Access List Overview」（IOS XE 16）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/sec_data_acl/configuration/xe-16/sec-data-acl-xe-16-book/sec-access-list-ov.html" };
const ACLSEQ = { label: "Cisco「IP Access List Entry Sequence Numbering」（IOS XE 16）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/sec_data_acl/configuration/xe-16/sec-data-acl-xe-16-book/sec-acl-seq-num.html" };
const ACL6 = { label: "Cisco「IPv6 Access Control Lists」（IOS XE 16）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/sec_data_acl/configuration/xe-16/sec-data-acl-xe-16-book/ip6-acls-xe.html" };
const ACL6CR = { label: "Cisco「IPv6 Command Reference：ipv6 access-list」（暗黙の nd-na・nd-ns・deny ipv6 any any）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipv6/command/ipv6-cr-book/ipv6-i1.html" };
const ACLSAMP = { label: "Cisco「Configure Commonly Used IP ACLs」（established・最初の一致・暗黙の deny）", href: "https://www.cisco.com/c/en/us/support/docs/ip/access-lists/26448-ACLsamples.html" };
const HARDEN = { label: "Cisco「Cisco Guide to Harden Cisco IOS Devices」（ICMP Unreachables・vty の access-class）", href: "https://www.cisco.com/c/en/us/support/docs/ip/access-lists/13608-21.html" };

export default {
  id: "acl",
  order: 70,
  title: "那覇の会社のルーターの ACL で、経理のサーバーには経理部の PC だけが入れるようにする",
  lead: "営業部（VLAN 10）と経理部（VLAN 20）の PC が L3 スイッチとルーターを通って経理のサーバー（VLAN 30）へ向かう。ルーターの拡張 ACL を上から順に照合し、経理部の HTTPS と SMB だけを通して営業部は捨て、ICMP の到達不能を返すまで。VTY の ACL、IPv6 の ACL、一致数での確かめも。",
  /* 区間。全部が那覇の会社の中 */
  zones: [
    { id: "floor", label: "執務室（営業部・経理部・情シス）", place: "naha", line: 0 },
    { id: "netroom", label: "ネットワーク室（L3 スイッチとルーター）", place: "naha", line: 0 },
    { id: "srvroom", label: "サーバー室（VLAN 30）", place: "naha", line: 1 },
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
    ACLOV, ACLSEQ, ACL6, ACL6CR, ACLSAMP, HARDEN,
    RFC(792, "ICMP"), RFC(1812, "IPv4 ルーターの要件（Code 13 管理上禁止）"), RFC(4443, "ICMPv6"), RFC(4861, "IPv6 の近隣探索"), RFC(4890, "ICMPv6 のフィルタリングの勧め"),
    RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(1918, "私設アドレス"),
  ],
  devices: [
    /* ---------------- 執務室 ---------------- */
    {
      id: "pc1", l: "営業部のPC", full: "営業部の PC（VLAN 10）", zone: "floor", col: 0, row: 0, icon: "device-desktop", t: false,
      d: "営業部の社員が使うパソコン。VLAN 10 のアクセスポートにつながり、L3 スイッチの SVI をデフォルトゲートウェイにする。",
      s: [RFC(791, "IPv4")],
      r: "経理のサーバーに入れてはいけない側。ルーターの ACL がこの PC からの通信を捨てる。",
      c: [
        { id: "pc1-addr", l: "IPアドレス", full: "IP アドレス（営業部）", t: "IP アドレス", ly: "L3", v4: "192.168.10.11/24", v6: "2001:db8:a:10::11/64", r: "ACL が見る送信元アドレス。192.168.20.0 0.0.0.255 の範囲に入らないので、経理部の行に合わない。", c: [
          { id: "pc1-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "サーバー 192.168.30.10 は自分の範囲の外なので、ゲートウェイへ送る。" },
        ] },
        { id: "pc1-gw", l: "デフォルトゲートウェイ", full: "デフォルトゲートウェイ（営業部）", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "サーバーは別のネットワークなので、L3 スイッチの SVI へ渡す。" },
        {
          id: "pc1-err", l: "拒否されたときの見え方", t: false, ly: "L4",
          d: "ACL で捨てられた TCP の SYN に ICMP の到達不能が返ると、OS によってはすぐに接続を諦めて「到達できない」と出す。ICMP を無視する OS や、ICMP が返らないときは、SYN を送り直した末にタイムアウトになる。",
          s: [RFC(9293, "TCP"), RFC(792, "ICMP")],
          r: "ブラウザは「このサイトにアクセスできません」、エクスプローラーは「ネットワーク パスが見つかりません」と出す。",
          rel: ["rt-unreach"],
        },
        { id: "pc1-https", l: "HTTPS", full: "HTTPS（営業部の PC から）", ly: "L7", v: "TCP 443", r: "経理システムの URL を開こうとする。SYN がルーターで捨てられる。", c: [{ id: "pc1-syn", l: "SYN", ly: "L4", r: "最初の SYN が行 30 に合うので、接続はそもそもできない。" }] },
        { id: "pc1-ping", l: "ping", ly: "L3", v: "ping 192.168.30.10 → U.U.U（Cisco の表示）", r: "行 30 は ip なので ping（ICMP）も捨てる。到達不能が返ると、Cisco の ping は U と出る。", c: [
          { id: "pc1-echo", l: "echo と echo-reply", ly: "L3", v: "echo（Type 8）・echo-reply（Type 0）", r: "情シスに ping だけ許すなら、行 30 より上に permit icmp 192.168.99.0 0.0.0.255 host 192.168.30.10 echo を入れ、戻りの FROM-KEIRI-SRV にも echo-reply を足す。" },
        ] },
        { id: "pc1-sshtry", l: "SSH", full: "SSH（営業部の PC から）", ly: "L7", v: "TCP 22", r: "興味本位でルーターに SSH しても、VTY の access-class で断られる。", rel: ["rt-accessclass"] },
      ],
    },
    {
      id: "pc2", l: "経理部のPC", full: "経理部の PC（VLAN 20）", zone: "floor", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "経理部の社員が使うパソコン。VLAN 20 のアクセスポートにつながる。",
      s: [RFC(791, "IPv4")],
      r: "このシナリオで経理のサーバーに入ってよい側。HTTPS の経理システムと SMB の共有フォルダーを使う。",
      c: [
        { id: "pc2-addr", l: "IPアドレス", full: "IP アドレス（経理部）", t: "IP アドレス", ly: "L3", v4: "192.168.20.21/24", v6: "2001:db8:a:20::21/64", r: "ACL の行 10・20 の送信元 192.168.20.0 0.0.0.255（IPv6 は 2001:db8:a:20::/64）に入る。", c: [
          { id: "pc2-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "IPv6 の ACL はワイルドカードではなく、このプレフィックス長で範囲を書く。" },
          { id: "hdr-ip4", hdr: "ip4" }, { id: "hdr-ip6", hdr: "ip6" },
        ] },
        { id: "pc2-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "経理システムの Web 画面を開く。ACL の行 10 で通す。" },
        { id: "pc2-smb", l: "SMB", ly: "L7", v: "TCP 445", r: "経理の共有フォルダーを開く。ACL の行 20 で通す。" },
        { id: "pc2-3way", l: "3 ウェイハンドシェイク", ly: "L4", r: "最初の SYN だけは ACK が立っていない。戻りの ACL の established は、2つ目からの ACK 付きを通す。", rel: ["rt-established"], c: [
          { id: "pc2-syn", l: "SYN", full: "SYN（経理部の PC から）", ly: "L4", r: "行きの最初のパケット。行き側の ACL（g0/0 の in）が宛先ポート 443 で判定する。" },
          { id: "pc2-ack", l: "ACK", ly: "L4", r: "SYN/ACK から後は全部 ACK が立つ。戻り側の established はこのビットを見る。" },
          { id: "hdr-tcp", hdr: "tcp" },
        ] },
        { id: "pc2-ephem", l: "エフェメラルポート", ly: "L4", v: "50000", r: "PC 側の送信元ポート。ACL では送信元ポートを書かないので、何番でも合う。" },
      ],
    },
    {
      id: "admin", l: "情シスのPC", full: "情報システム部の PC（VLAN 99）", zone: "floor", col: 0, row: 2, icon: "device-laptop", t: false,
      d: "ネットワーク機器の設定を受け持つ情報システム部の PC。管理用の VLAN 99 につながる。",
      s: [RFC(791, "IPv4")],
      r: "SSH でルーターに入り、ACL を書いて付け、一致数で確かめる。",
      c: [
        { id: "adm-addr", l: "IPアドレス", full: "IP アドレス（情シス）", t: "IP アドレス", ly: "L3", v4: "192.168.99.5/24", v6: "2001:db8:a:99::5/64", r: "VTY の ACL が許す、ただ1つの管理用の範囲に入る。" },
        { id: "adm-ssh", l: "SSH", full: "SSH（管理用）", ly: "L7", v: "TCP 22", r: "ルーターの VTY へ暗号化してログインする。Telnet は使わない。", rel: ["rt-vty"] },
        {
          id: "adm-mgmt", l: "マネジメントプレーン", ly: "L7",
          r: "機器を設定・保守する通信。管理用の VLAN 99 からだけ届くように、VTY の ACL で入口を絞る。", rel: ["rt-accessclass"],
        },
      ],
    },
    {
      id: "accsw", l: "アクセススイッチ", full: "アクセススイッチ（執務室の L2 スイッチ）", zone: "floor", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "3つの部署の PC を、それぞれの VLAN のポートでつなぐ。IP の ACL は見ない。",
      c: [
        { id: "acc-access", l: "アクセスポート", ly: "L2", v: "営業部 = VLAN 10・経理部 = VLAN 20・情シス = VLAN 99", r: "どのポートの PC がどの VLAN（どのアドレスの範囲）になるかが決まる。ACL は送信元アドレスで部署を見分けるので、ここがずれると ACL も外れる。" },
        { id: "acc-vlan", l: "VLAN", ly: "L2", v: "10 営業部・20 経理部・99 情シス", r: "部署ごとに別のサブネットになるので、ACL は部署をアドレスの範囲で見分けられる。", c: [
          { id: "acc-bdomain", l: "ブロードキャストドメイン", ly: "L2", r: "VLAN ごとに分かれる。部署の間の通信は必ず L3 スイッチを通る。" },
          { id: "acc-portvlan", l: "ポートVLAN", ly: "L2", r: "どのポートにつないだかで VLAN が決まる方式。PC を別のポートに挿すと部署も変わって見える。" },
        ] },
        { id: "acc-pacl", l: "PACL", ly: "L2", r: "スイッチポートに付ける ACL。同じ VLAN の中の通信まで絞りたいときに使う。今回は使わない。", c: [
          { id: "acc-vacl", l: "VACL", ly: "L2", r: "VLAN 全体に付ける ACL。VLAN の中でブリッジされる通信も絞れる。" },
        ] },
        { id: "acc-trunk", l: "トランク", ly: "L2", v: "VLAN 10・20・99", r: "L3 スイッチへの1本のリンクで、3つの VLAN をタグで分けて運ぶ。", c: [{ id: "hdr-eth", hdr: "eth" }] },
      ],
    },

    /* ---------------- ネットワーク室 ---------------- */
    {
      id: "l3sw", l: "L3スイッチ", full: "L3 スイッチ（各 VLAN のゲートウェイ）", zone: "netroom", col: 0, row: 1, icon: "binary-tree-2", t: "L3スイッチ",
      r: "VLAN 10・20・99 の間をルーティングし、サーバー行きはルーターへ渡す。",
      c: [
        { id: "l3-svi", l: "SVI", ly: "L3", v4: "Vlan10 192.168.10.1・Vlan20 192.168.20.1・Vlan99 192.168.99.1", v6: "各 VLAN の fe80::1", r: "各 VLAN のデフォルトゲートウェイ。ここで IP のルーティングが始まり、MAC が付け替わる。" },
        { id: "l3-iprouting", l: "ip routing", ly: "L3", r: "L3 スイッチで VLAN 間ルーティングを動かすコマンド。これで部署の間の通信が L3 スイッチを越える。", c: [
          { id: "l3-ivr", l: "VLAN間ルーティング", ly: "L3", r: "営業部・経理部・情シスの間の通信は L3 スイッチで中継する。L3 スイッチに ACL がないので、部署どうしはここで自由に通る。" },
          { id: "l3-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "L3 スイッチを越えるたびに1減る。ACL は TTL を見ないが、封筒の中身では変わる。" },
          { id: "l3-arp", l: "ARP", ly: "L2", r: "ARP は IP のパケットではないので、IP の ACL には引っかからない。IPv6 の ND は ICMPv6 なので ACL の対象になる。", rel: ["rt-ndpermit"] },
        ] },
        { id: "l3-rtable", l: "ルーティングテーブル", full: "ルーティングテーブル（L3 スイッチ）", ly: "L3", v: "S 192.168.30.0/24 via 10.0.0.2", r: "サーバー室の VLAN 30 へは、ルーターへの静的ルートで送る。", c: [
          { id: "l3-static", l: "静的ルート", ly: "L3", v: "ip route 192.168.30.0 255.255.255.0 10.0.0.2", r: "サーバー室への経路は1本だけ。だからルーターの1か所の ACL で全部の部署の通信を見られる。" },
          { id: "l3-connected", l: "直結経路", ly: "L3", v: "C 192.168.10.0/24 など", r: "SVI を作った VLAN の範囲は直結経路として載る。" },
        ] },
        { id: "l3-routed", l: "ルーテッドポート", ly: "L3", v4: "10.0.0.1/30", v6: "2001:db8:a:ff::1/64", r: "ルーターの g0/0 へつなぐ L3 のポート。192.168.30.0/24 への経路はここから出る。" },
        { id: "l3-racl", l: "RACL", ly: "L3", r: "SVI Vlan10 に in で付ければ送信元にいちばん近い。今回は ACL をルーター1台にまとめる方針にした。", rel: ["rt-place"] },
        { id: "l3-tcam", l: "TCAM", ly: "L3", r: "スイッチは ACE をここに入れ、ハードウェアで一度に照合する。ワイルドカードの 1 が「何でもよい」にそのまま当たる。", c: [
          { id: "l3-sdm", l: "SDM テンプレート", ly: "L3", v: "show sdm prefer", r: "TCAM を ACL・ルーティングなどにどう配るかを決める。ACE をたくさん書くならここを確かめる。" },
        ] },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ルーター（サーバー室との境目）", zone: "netroom", col: 1, row: 1, icon: "router", t: "ルーター",
      r: "L3 スイッチとサーバー室の VLAN 30 の間に立ち、ACL でサーバーに入れる通信を選ぶ。このシナリオの主役。",
      c: [
        {
          id: "rt-if", l: "インタフェース", tc: ["ccna"], ly: "L3", v4: "g0/0 10.0.0.2（L3 スイッチ側）・g0/1 192.168.30.1（サーバー側）", v6: "g0/0 2001:db8:a:ff::2・g0/1 2001:db8:a:30::1",
          r: "ACL はインタフェースの in か out に付ける。g0/0 は送信元に近い側、g0/1 はサーバーに近い側。",
          c: [
            { id: "rt-rtable", l: "ルーティングテーブル", full: "ルーティングテーブル（ルーター）", ly: "L3", v: "C 192.168.30.0/24 is directly connected, g0/1", r: "permit になったパケットはここを引いて出口を決める。in の ACL はこの前、out の ACL はこの後。", c: [
              { id: "rt-routing", l: "ルーティング", tc: ["ccna"], ly: "L3", r: "出口のインタフェースを決める処理。in で捨てたパケットはここまで来ない。" },
            ] },
          ],
        },
        {
          id: "rt-acl", l: "拡張 ACL", ly: "L4", v: "TO-KEIRI-SRV",
          r: "送信元・宛先・プロトコル・宛先ポートで決める。「経理部から、このサーバーの 443 と 445 だけ」と書ける。",
          rel: ["rt-place"],
          c: [
            { id: "rt-aclbase", l: "ACL", tc: ["ccna"], ly: "L4", r: "条件と permit／deny を上から並べたリスト。作っただけでは効かず、インタフェースか VTY に付けて初めて働く。" },
            { id: "rt-least", l: "最小権限の原則", ly: "L4", r: "経理部に要る 443 と 445 だけを許し、ほかの部署やポートは行 30 で捨てる。足りなければ行を1つずつ足す。" },
            { id: "rt-named", l: "名前付き ACL", ly: "L4", v: "ip access-list extended TO-KEIRI-SRV", r: "名前で呼ぶので役目が分かりやすい。ACL のモードで行番号を付けて書き、1行ずつ消したり間に入れたりできる。" },
            { id: "rt-mode", l: "ACL のモード", ly: "L4", v: "Router(config-ext-nacl)#", r: "名前付き ACL を書くモード。行番号を付けて書く・no 20 で1行消す、ができる。", c: [
              { id: "rt-del", l: "行の削除", ly: "L4", v: "no 30", r: "名前付きなら1行だけ消せる。番号付きをグローバル設定の no で消すと ACL ごと消える。" },
            ] },
            { id: "rt-numbered", l: "番号付き ACL", ly: "L4", v: "access-list 110 …（拡張は 100〜199）", r: "グローバル設定で足した行は必ず最後に付く。no access-list 110 … と打つと ACL ごと消える。" },
            {
              id: "rt-ace", l: "ACE", ly: "L4", v: "10 permit tcp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq 443",
              r: "ACL の1行。動作・プロトコル・送信元・宛先・ポートの順に書く。",
              c: [
                { id: "rt-proto", l: "プロトコルの指定", ly: "L4", v: "tcp（ip なら全部）", r: "ポートを書くので tcp。行 30 の ip は TCP・UDP・ICMP の全部に合う。", c: [
                  { id: "rt-tcp", l: "TCP", tc: ["ccna"], ly: "L4", v: "プロトコル番号 6", r: "HTTPS・SMB・SSH はどれも TCP。tcp の行だから eq 443 や established を書ける。" },
                  { id: "rt-udp", l: "UDP", tc: ["ccna"], ly: "L4", v: "プロトコル番号 17", r: "tcp の行 10・20 には合わないので、サーバー行きの UDP は行 30 で捨てる。established は UDP には使えない。" },
                  { id: "rt-protonum", l: "プロトコル番号", ly: "L3", v: "TCP 6・UDP 17・ICMP 1", r: "tcp と書くと、IP ヘッダーのこの欄が 6 のパケットだけに合う。" },
                ] },
                { id: "rt-src", l: "送信元アドレス", ly: "L3", v: "192.168.20.0 0.0.0.255", r: "プロトコルのすぐ後に書く。部署はこの範囲で見分ける。", c: [
                  { id: "rt-private", l: "私用アドレス", tc: ["ccna"], ly: "L3", v: "192.168.0.0/16（RFC 1918）", r: "部署の範囲はどれも社内だけで使う私用アドレス。ACL には社内の住所をそのまま書ける。" },
                ] },
                { id: "rt-dst", l: "宛先アドレス", ly: "L3", v: "host 192.168.30.10", r: "送信元の後に書く。標準 ACL にはこの欄がない。" },
                { id: "rt-wild", l: "ワイルドカードマスク", ly: "L3", v: "192.168.20.0 0.0.0.255", r: "0 のビットは一致が必要、1 は何でもよい。上位24ビットが 192.168.20 なら合う。", c: [
                  { id: "rt-octet", l: "オクテット", ly: "L3", v: "0.0.0.255", r: "第4オクテットだけが 255 なので、第1〜第3オクテットの 192.168.20 がそろえば、第4オクテットは何でも合う。" },
                  { id: "rt-noncontig", l: "連続しないワイルドカード", ly: "L3", v: "192.168.10.0 0.0.10.255", r: "0 と 1 が混ざった書き方。サブネットマスクでは表せない飛び飛びの範囲も1行で書ける。" },
                  { id: "rt-binary", l: "2 進数", ly: "L3", v: "10 = 00001010", r: "連続しないワイルドカードの第3オクテット 10 を 2 進数にすると、1 は 8 と 2 の2ビット。だから第3オクテットが 0・2・8・10 の4つに合う。" },
                ] },
                { id: "rt-host", l: "host", ly: "L3", v: "host 192.168.30.10", r: "宛先を経理のサーバー1台だけにする。192.168.30.10 0.0.0.0 と同じ。" },
                { id: "rt-any", l: "any", ly: "L3", v: "deny ip any host 192.168.30.10", r: "行 30 の送信元。どこからでも、ここまで来たらサーバー行きは捨てる。" },
                { id: "rt-port", l: "ポートの比べ方", ly: "L4", v: "eq 443・eq 445", r: "宛先のあとに書くので宛先ポート。HTTPS と SMB だけに合う。", c: [
                  { id: "rt-portnum", l: "ポート番号", tc: ["ccna"], ly: "L4", v: "宛先 443・送信元 50000", r: "TCP ヘッダーの宛先ポートと比べる。送信元ポートは書いていないので、PC がどの番号を選んでも合う。" },
                ] },
                { id: "rt-frag", l: "フラグメント", ly: "L3", r: "2つ目からの断片にはポート番号がない。eq 443 の行では判定できないので、fragments の扱いに注意する。" },
                { id: "rt-permit", l: "permit", ly: "L4", r: "合ったパケットをそのままルーティングへ進める。" },
                { id: "rt-deny", l: "deny", ly: "L4", r: "合ったパケットを捨て、送り主に ICMP の到達不能を返す。" },
              ],
            },
            { id: "rt-first", l: "上から順の照合", ly: "L4", v: "10 → 20 → 25 → 30 → 40", r: "最初に合った行で決まり、下は見ない。permit を deny より上に置くのはこのため。" },
            {
              id: "rt-implicit", l: "暗黙の deny", ly: "L4", r: "どの行にも合わなければ捨てる。行 40 の permit ip any any がないと、管理の SSH まで全部止まる。",
              c: [
                { id: "rt-explicit", l: "明示の deny", ly: "L4", v: "30 deny ip any host 192.168.30.10 log", r: "暗黙の deny は一致数に出ないので、見たい拒否は自分で書く。" },
                { id: "rt-empty", l: "空の ACL", ly: "L4", r: "行が1つもない ACL は付けても全部通す。付けたまま1行目を書くと、その行と暗黙の deny がすぐ効くので、行を書いてから付ける。" },
                { id: "rt-undef", l: "定義されていない ACL", ly: "L4", r: "名前を間違えて付けると、ACL がないのと同じ扱いになり、全部が通ってしまう。" },
              ],
            },
            {
              id: "rt-seq", l: "行番号", full: "シーケンス番号（ACL の行番号）", t: false, ly: "L4", v: "10・20・30・40（間に 25）",
              d: "ACL の各行に付く番号。番号を書かずに足すと 10 から 10 ずつ付く。名前付き ACL のモードで番号を先に書くと、その位置に行を入れられる。",
              s: [ACLSEQ],
              r: "情シスの SSH の行を 25 として入れ、行 30 の deny より先に照合させる。",
              c: [{ id: "rt-reseq", l: "ip access-list resequence", ly: "L4", v: "ip access-list resequence TO-KEIRI-SRV 10 10", r: "間の番号が詰まったら付け直す。行の順番は変わらない。" }],
            },
            { id: "rt-objgrp", l: "オブジェクトグループ ACL", ly: "L4", v: "object-group service KEIRI-PORTS（443・445）", r: "ポートの組に名前を付ければ、行 10 と 20 を1行にまとめられる。" },
            { id: "rt-timeacl", l: "時間ベース ACL", ly: "L4", v: "time-range KEIRI-HOURS", r: "経理システムを平日の昼だけ開けたいときに使う。ルーターの時計で決まるので NTP で合わせる。" },
            { id: "rt-remark", l: "remark", ly: "L4", v: "remark ONLY-KEIRI-TO-SRV", r: "なぜこの行があるかを書き残す。照合には使われない。" },
            { id: "rt-log", l: "log", ly: "L4", r: "行 30 に合ったパケットを syslog に出す。誰が入ろうとしたかが残る。", c: [
              { id: "rt-syslog", l: "syslog", ly: "L7", v: "%SEC-6-IPACCESSLOGP: list TO-KEIRI-SRV denied tcp 192.168.10.11(51000) -> 192.168.30.10(443), 1 packet", r: "ログのサーバーへ送り、営業部から何度試されたかを後で数える。" },
              { id: "rt-loginput", l: "log-input", ly: "L4", r: "入ってきたインタフェースと送信元 MAC も残す。送信元を偽ったパケットの出どころを追える。" },
              { id: "rt-ntp", l: "NTP", ly: "L7", r: "ログの時刻はルーターの時計なので、NTP で合わせておく。" },
            ] },
          ],
        },
        {
          id: "rt-place", l: "ACL の置き場所", ly: "L3",
          r: "拡張 ACL は送信元の近く、標準 ACL は宛先の近く。ルーターでは送信元に近い g0/0 の in に付けた。",
          c: [
            { id: "rt-in", l: "インバウンド", ly: "L3", v: "ip access-group TO-KEIRI-SRV in（g0/0）", r: "ルーティングの前に調べるので、捨てるパケットの経路を引かずに済む。" },
            { id: "rt-out", l: "アウトバウンド", ly: "L3", v: "g0/1 の out でも同じ通信を止められる", r: "ルーティングが終わってから出口で調べる。サーバー側の out なら、ほかの出口へ行く通信には効かない。" },
            { id: "rt-group", l: "ip access-group", ly: "L3", r: "作った ACL はこれで付けるまで何もしない。" },
            { id: "rt-3p", l: "3つの P", ly: "L3", r: "IPv4 と IPv6、in と out は別々の ACL。g0/0 の in には IPv4 と IPv6 を1つずつ付ける。" },
            { id: "rt-std", l: "標準 ACL", ly: "L3", r: "送信元しか見られない。営業部を止めるなら、宛先に近い g0/1 の out に置かないとほかの宛先まで止まる。" },
            { id: "rt-5tuple", l: "5 タプル", ly: "L4", r: "拡張 ACL が比べられるのは、送信元・宛先のアドレスとポート、プロトコルの5つ。" },
            { id: "rt-bcp38", l: "BCP 38", ly: "L3", r: "営業部の PC が送信元を 192.168.20.x と偽ると、ACL の行 10 に合ってしまう。L3 スイッチの SVI で自分の範囲の送信元だけを通せば防げる。", rel: ["l3-svi"] },
          ],
        },
        {
          id: "rt-return", l: "戻りのパケット", ly: "L4", v: "FROM-KEIRI-SRV（g0/1 の in）",
          r: "サーバーからの返事を通し、サーバーから新しく始める TCP は止める。",
          c: [
            { id: "rt-established", l: "established", ly: "L4", v: "permit tcp host 192.168.30.10 any established", r: "ACK か RST の立った TCP だけに合う。SYN だけの新しい接続は暗黙の deny で落ちる。", c: [
              { id: "rt-tcpflag", l: "TCP フラグ", ly: "L4", v: "SYN・ACK・RST など", r: "established が見るのは、このうちの ACK と RST だけ。", c: [
                { id: "rt-fin", l: "FIN", tc: ["ccna"], ly: "L4", r: "接続を終えるときのサーバーの FIN は ACK と一緒に立つので、established に合って通る。" },
              ] },
              { id: "rt-rst", l: "RST", ly: "L4", r: "サーバーが接続を打ち切るときの RST も established に合うので通る。" },
            ] },
            { id: "rt-reflexive", l: "リフレクシブ ACL", ly: "L4", r: "行きのパケットを見て戻りの行を一時的に作る。established と違いアドレスとポートの組を覚え、UDP にも使える。" },
            {
              id: "rt-stateful", l: "ステートフル", ly: "L4", r: "established はビットを見るだけで、接続を覚えていない。偽の ACK も通る。ファイアウォールは接続表で本物の戻りだけを通す。",
              c: [
                { id: "rt-zbfw", l: "ゾーンベースファイアウォール", ly: "L4", r: "IOS でステートフルにしたいときの仕組み。inspect で接続表を作り、戻りを自動で通す。", c: [
                  { id: "rt-inspect", l: "inspect・pass・drop", ly: "L4", r: "inspect なら戻りも状態を見て通す。pass は ACL と同じで戻りに別のポリシーが要る。" },
                ] },
                { id: "rt-fw", l: "ファイアウォール", tc: ["ccna"], ly: "L4", r: "5 タプルに加えて接続の状態を追う。ACL だけでは足りない境目（インターネットとの間など）に置く。" },
                { id: "rt-pfilter", l: "パケットフィルター", tc: ["ccna"], ly: "L4", r: "ACL はこれ。パケットを1つずつ見て決め、前のパケットのことは覚えていない。" },
                { id: "rt-spi", l: "ステートフルインスペクション", tc: ["ccna"], ly: "L4", r: "行きの接続を状態テーブルに書き、合う戻りだけを通す。established のような戻り用の行は要らない。" },
                { id: "rt-did", l: "多層防御", ly: "L4", r: "ルーターの ACL は1枚の壁。経理のサーバー自身のファイアウォールや、共有フォルダーの認証と重ねて守る。" },
                { id: "rt-statetable", l: "状態テーブル", ly: "L4", r: "ファイアウォールが通した接続の5タプルと TCP の状態を書く表。ACL にはこれがない。" },
                { id: "rt-ngfw", l: "次世代ファイアウォール", ly: "L7", r: "アプリケーションや利用者まで見て決める。ACL はアドレスとポートまでしか見ない。" },
              ],
            },
          ],
        },
        {
          id: "rt-unreach", l: "到達不能（管理上禁止）", full: "ICMP の到達不能（管理上禁止）", t: false, ly: "L3",
          d: "ルーターがフィルターでパケットを捨てたとき、送り主に返す ICMP のエラー。IPv4 は Destination Unreachable（Type 3）の Code 13、IPv6 は ICMPv6 の Type 1 Code 1。",
          s: [RFC(792, "ICMP"), RFC(1812, "IPv4 ルーターの要件"), RFC(4443, "ICMPv6"), HARDEN],
          r: "行 30 で捨てた営業部の SYN に対して、ルーターが「管理上禁止」を返す。no ip unreachables で止められる。",
          rel: ["pc1-err"],
          c: [
            {
              id: "rt-code13", l: "Type 3 Code 13", t: false, ly: "L3", ip: 4, v: "Communication Administratively Prohibited",
              d: "IPv4 の ICMP Destination Unreachable（RFC 792 の Type 3）のうち、管理上の理由（フィルター）で届けられなかったことを表すコード。RFC 1812 が決めた。",
              s: [RFC(792, "ICMP"), RFC(1812, "IPv4 ルーターの要件")],
              r: "中に捨てたパケットの IP ヘッダーと先頭8バイト（ポート番号まで）を入れて返す。",
              c: [{ id: "hdr-icmp4", hdr: "icmp4" }],
            },
            {
              id: "rt-icmp6code", l: "Type 1 Code 1", t: false, ly: "L3", ip: 6, v: "communication with destination administratively prohibited",
              d: "ICMPv6 の Destination Unreachable（Type 1）のうち、ポリシーで届けることを禁じられたことを表すコード。",
              s: [RFC(4443, "ICMPv6")],
              r: "IPv6 の ACL で捨てたときに返る。中には元のパケットをできるだけ多く入れる。",
              c: [{ id: "hdr-icmp6", hdr: "icmp6" }],
            },
            {
              id: "rt-ratelimit", l: "送る間隔の制限", t: false, ly: "L3", v: "既定 500 ミリ秒に1つ",
              d: "ICMP の到達不能を作るのはルーターの CPU の仕事なので、Cisco IOS は既定で 500 ミリ秒に1つまでしか送らない。ip icmp rate-limit unreachable で変えられる。",
              s: [HARDEN],
              r: "続けて捨てると、返事が来るものと来ないものが混ざる。ping では U と . が並ぶ。",
              c: [
                { id: "rt-dos", l: "DoS 攻撃", tc: ["ccna"], ly: "L3", r: "わざと大量に捨てさせると、到達不能を作る CPU があふれる。間隔の制限はその守り。" },
                { id: "rt-copp", l: "CoPP", ly: "L3", r: "ルーター自身の CPU に上がるパケットを種類ごとに絞る。インタフェースの ACL とは別に、制御と管理の通信を守る。" },
              ],
            },
            {
              id: "rt-nounreach", l: "no ip unreachables", t: false, ly: "L3", v: "interface g0/0 → no ip unreachables",
              d: "インタフェースで ICMP の到達不能を作って送らないようにする Cisco IOS のコマンド。ACL で捨てたパケットにも到達不能を返さなくなる。",
              s: [HARDEN],
              r: "外から ACL の有無を探られたくない境目では止める。社内の g0/0 では、PC がすぐ諦められるように送るままにした。",
            },
            { id: "rt-icmp", l: "ICMP", ly: "L3", r: "到達不能はルーター自身が作る ICMP。g0/0 の out に ACL がなければそのまま PC へ返る。" },
            { id: "rt-portunreach", l: "ICMP ポート到達不能", ly: "L4", r: "サーバーが待ち受けていない UDP ポートで返す別のコード（3）。ACL の拒否（13）と見分ける。" },
          ],
        },
        {
          id: "rt-v6acl", l: "IPv6 ACL", ly: "L3", v: "ipv6 access-list TO-KEIRI-SRV6",
          r: "IPv6 は名前付きだけ。送信元は 2001:db8:a:20::/64 のようにプレフィックスで書き、ワイルドカードは使わない。",
          c: [
            { id: "rt-trafficfilter", l: "ipv6 traffic-filter", ly: "L3", v: "ipv6 traffic-filter TO-KEIRI-SRV6 in（g0/0）", r: "IPv6 の ACL をインタフェースに付けるコマンド。IPv4 の ip access-group に当たる。" },
            {
              id: "rt-ndpermit", l: "暗黙の ND 許可", ly: "L3", v: "permit icmp any any nd-na・nd-ns・deny ipv6 any any",
              r: "最後の暗黙の3行。自分で deny ipv6 any any を書くと ND がそこで止まる。",
              c: [
                { id: "rt-ns", l: "近隣要請", ly: "L3", r: "L3 スイッチが「2001:db8:a:ff::2 の MAC は？」と聞く。g0/0 の in の ACL を通る。" },
                { id: "rt-na", l: "近隣広告", ly: "L3", r: "L3 スイッチからの答え。これが止まると、ルーターは戻りのパケットを送れない。" },
              ],
            },
            { id: "rt-icmpv6", l: "ICMPv6", ly: "L3", r: "ND も到達不能も ICMPv6。IPv6 の ACL で ICMPv6 を丸ごと止めると通信ができなくなる。", c: [
              { id: "rt-ptb", l: "Packet Too Big", ly: "L3", v: "ICMPv6 Type 2", r: "暗黙で許されるのは nd-na と nd-ns だけ。IPv6 の ACL を deny で締めるなら、これも permit しないと Path MTU 探索が止まり、大きいパケットだけ届かなくなる。" },
              { id: "rt-nd", l: "ND", ly: "L3", r: "IPv6 で隣の MAC を調べる仕組み。IPv4 の ARP と違い、IP の ACL の対象になる。" },
              { id: "rt-ncache", l: "近隣キャッシュ", ly: "L3", v: "show ipv6 neighbors", r: "ND で調べた結果の表。ND が止まると、古い記録が切れたところで通信が止まる。", c: [
                { id: "rt-nud", l: "NUD", ly: "L3", r: "記録の相手がまだいるかを NS で確かめる。この NS・NA も ACL を通る。" },
              ] },
            ] },
            { id: "rt-lla", l: "リンクローカルアドレス", ly: "L3", v: "fe80::/10", r: "ND の送信元に使われることが多い。ACL で送信元を絞りすぎるとリンクローカルの ND まで止まる。" },
          ],
        },
        {
          id: "rt-vty", l: "VTY", ly: "L7", v: "line vty 0 4",
          r: "SSH でルーターに入る口。インタフェースの ACL とは別に、ログインできる送信元を絞る。",
          c: [
            { id: "rt-accessclass", l: "access-class", ly: "L7", v: "access-class VTY-MGMT in（IPv6 は ipv6 access-class）", r: "標準 ACL VTY-MGMT で 192.168.99.0/24 だけを許す。宛先がどのインタフェースのアドレスでも効く。" },
            { id: "rt-console", l: "コンソールポート", ly: "L2", v: "line console 0", r: "ACL や access-class を書き間違えて SSH で入れなくなったら、ここにケーブルをつないで直す。" },
            { id: "rt-ssh", l: "Telnet と SSH", ly: "L7", v: "transport input ssh", r: "VTY では SSH だけを受け付け、平文の Telnet は断る。", c: [
              { id: "rt-sshv2", l: "ip ssh version 2", ly: "L7", r: "古い SSHv1 を使わせない。" },
            ] },
            { id: "rt-vtystd", l: "標準 ACL", full: "標準 ACL（VTY-MGMT）", ly: "L7", v: "ip access-list standard VTY-MGMT → permit 192.168.99.0 0.0.0.255", r: "VTY は送信元だけで決めればよいので、標準 ACL で足りる。" },
          ],
        },
        {
          id: "rt-show", l: "show access-lists", ly: "L4", v: "10 permit tcp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq 443 (124 matches)",
          r: "行ごとの一致数で、どの行が働いているかを確かめる。",
          c: [
            { id: "rt-match", l: "一致数", ly: "L4", v: "30 deny … log (3 matches)", r: "営業部から来て捨てた数。0 のままなら、付け忘れか向き違いを疑う。" },
            { id: "rt-showip", l: "show ip access-lists", ly: "L4", v: "show ip access-lists TO-KEIRI-SRV", r: "IPv4 の ACL だけを出す。interface g0/0 in を付ければ、その付け先の数だけ見られる。" },
            { id: "rt-show6", l: "show ipv6 access-list", ly: "L4", r: "IPv6 の ACL の行と一致数を見る。暗黙の ND 許可の行は表示されない。" },
            { id: "rt-clear", l: "clear ip access-list counters", ly: "L4", r: "一致数を 0 に戻してから試すと、今の通信がどの行に当たったかがはっきりする。" },
            { id: "rt-debug", l: "debug ip packet", ly: "L4", r: "ACL の番号を付けて、合うパケットだけを表示する。CPU を使うので本番では短く。" },
            { id: "rt-run", l: "show running-config", ly: "L4", r: "ACL の行と、どこに付けたかをまとめて確かめる。" },
            { id: "rt-showint", l: "show ip interface", ly: "L4", v: "Inbound access list is TO-KEIRI-SRV", r: "どの ACL がどの向きに付いているかは、ここで見る。" },
          ],
        },
      ],
    },

    /* ---------------- サーバー室 ---------------- */
    {
      id: "srv", l: "経理サーバー", full: "経理のサーバー（192.168.30.10）", zone: "srvroom", col: 0, row: 0, icon: "folders", t: false,
      v4: "192.168.30.10", v6: "2001:db8:a:30::10",
      d: "経理システム（Web 画面）と経理の共有フォルダーを持つサーバー。VLAN 30 にあり、ルーターの g0/1 の先にいる。",
      s: [RFC(791, "IPv4")],
      r: "守る相手。経理部の PC からの HTTPS と SMB、情シスの SSH だけが届く。",
      c: [
        { id: "srv-port", l: "ウェルノウンポート", ly: "L4", v: "443（HTTPS）・445（SMB）・22（SSH）", r: "サーバーが待ち受ける番号。ACL の宛先ポートと同じ番号を書く。" },
        { id: "srv-gw", l: "デフォルトゲートウェイ", full: "デフォルトゲートウェイ（サーバー）", ly: "L3", v4: "192.168.30.1", v6: "fe80::1（g0/1）", r: "返事はルーターの g0/1 へ渡す。そこで戻りの ACL の照合を受ける。", rel: ["rt-return"] },
      ],
    },
  ],

  links: [["pc1", "accsw"], ["pc2", "accsw"], ["admin", "accsw"], ["accsw", "l3sw"], ["l3sw", "rt"], ["rt", "srv"]],

  steps: [
    { t: "経理部の PC を VLAN 20 のアクセスポートにつなぐ。住所は 192.168.20.21（IPv6 は 2001:db8:a:20::21）、ゲートウェイは L3 スイッチの SVI。", path: ["pc2", "accsw", "l3sw"], on: ["acc-access", "acc-trunk", "pc2-addr", "l3-svi"] },
    { t: "情シスの PC が SSH でルーターに入る。VTY の access-class が送信元 192.168.99.5 を標準 ACL VTY-MGMT と比べて通す。", path: ["admin", "accsw", "l3sw", "rt"], pk: [
      { seg: ["admin", "l3sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:05", sip: ["192.168.99.5", "2001:db8:a:99::5"], dip: ["10.0.0.2", "2001:db8:a:ff::2"], ttl: "64", sport: "50100", dport: "22", "VLAN": "99（トランクではタグ 99）" },
      { seg: ["l3sw", "rt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: ["192.168.99.5", "2001:db8:a:99::5"], dip: ["10.0.0.2", "2001:db8:a:ff::2"], ttl: "63", sport: "50100", dport: "22", "VLAN": "なし（ルーテッドポート）", "ACL の判定": "g0/0 in：行 40 で permit → VTY：VTY-MGMT の行 10 で permit", note: "ルーター宛てでも g0/0 の in の ACL は通る。そのうえで VTY の access-class も見る。" },
    ], on: ["adm-ssh", "adm-addr", "rt-vty", "rt-accessclass", "rt-ssh"] },
    { t: "名前付き拡張 ACL TO-KEIRI-SRV を書く。行 10 と 20 で経理部から 443・445 を許し、行 30 でほかのサーバー行きを log 付きで捨て、行 40 で残りを通す。", path: ["rt"], on: ["rt-aclbase", "rt-least", "rt-acl", "rt-named", "rt-ace", "rt-proto", "rt-tcp", "rt-wild", "rt-host", "rt-any", "rt-port", "rt-permit", "rt-deny", "rt-remark", "rt-log"] },
    { t: "置き場所を決める。拡張 ACL は送信元の近くが基本。ルーターでは L3 スイッチ側の g0/0 の in に ip access-group で付け、捨てる通信はルーティングの前に落とす。", path: ["rt"], on: ["rt-place", "rt-in", "rt-out", "rt-group", "rt-std", "rt-if", "l3-racl"] },
    { ip: 6, t: "IPv6 も同じ形で TO-KEIRI-SRV6 を書き、ipv6 traffic-filter で g0/0 の in に付ける。IPv4 と IPv6 は別の ACL。", path: ["rt"], on: ["rt-v6acl", "rt-trafficfilter", "rt-3p"] },
    { t: "サーバー側の g0/1 の in には FROM-KEIRI-SRV を付ける。established で ACK か RST の立った返事だけを通し、サーバーから始まる SYN は止める。", path: ["rt"], on: ["rt-return", "rt-established", "srv-gw"] },
    { t: "経理部の PC が経理システムへ SYN を送る。ルーターは g0/0 の in で行 10 と比べ、送信元・宛先・宛先ポート 443 がそろうので permit。g0/1 からサーバーへ出す。", path: ["pc2", "accsw", "l3sw", "rt", "srv"], pk: [
      { seg: ["pc2", "l3sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["192.168.20.21", "2001:db8:a:20::21"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "64", sport: "50000", dport: "443", "VLAN": "20（トランクではタグ 20）" },
      { seg: ["l3sw", "rt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: ["192.168.20.21", "2001:db8:a:20::21"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "63", sport: "50000", dport: "443", "VLAN": "なし（ルーテッドポート）", "ACL の判定": "g0/0 in：行 10 に一致 → permit", note: "L3 スイッチを越えたので MAC が付け替わり、TTL が1減る。ACL はアドレスとポートを見るだけで書き換えない。" },
      { seg: ["rt", "srv"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:04", sip: ["192.168.20.21", "2001:db8:a:20::21"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "62", sport: "50000", dport: "443", "VLAN": "30", note: "ルーターでもう一度 MAC が付け替わり、TTL が減る。" },
    ], on: ["pc2-https", "pc2-ephem", "rt-first", "rt-ace", "rt-wild", "rt-permit", "rt-in"] },
    { ip: 6, t: "IPv6 では、L3 スイッチがルーター 2001:db8:a:ff::2 の MAC を近隣要請で聞き、答えの近隣広告も g0/0 の in を通る。行 40 の permit ipv6 any any で通り、書かなくても最後に暗黙の ND 許可がある。", path: ["l3sw", "rt", "l3sw"], on: ["rt-ndpermit", "rt-ns", "rt-na", "rt-v6acl"] },
    { t: "サーバーが SYN/ACK を返す。g0/1 の in で FROM-KEIRI-SRV の行 10 と比べ、ACK が立っているので established に合って通る。", path: ["srv", "rt", "l3sw", "accsw", "pc2"], pk: [
      { seg: ["srv", "rt"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:10", sip: ["192.168.30.10", "2001:db8:a:30::10"], dip: ["192.168.20.21", "2001:db8:a:20::21"], ttl: "64", sport: "443", dport: "50000", "TCP フラグ": "SYN, ACK", "ACL の判定": "g0/1 in：FROM-KEIRI-SRV 行 10（established）に一致 → permit" },
      { seg: ["rt", "l3sw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:03", sip: ["192.168.30.10", "2001:db8:a:30::10"], dip: ["192.168.20.21", "2001:db8:a:20::21"], ttl: "63", sport: "443", dport: "50000", "TCP フラグ": "SYN, ACK", note: "g0/0 には out の ACL がないので、そのまま出る。" },
      { seg: ["l3sw", "pc2"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: ["192.168.30.10", "2001:db8:a:30::10"], dip: ["192.168.20.21", "2001:db8:a:20::21"], ttl: "62", sport: "443", dport: "50000", "TCP フラグ": "SYN, ACK", "VLAN": "20" },
    ], on: ["rt-return", "rt-established", "pc2-3way", "srv-port"] },
    { t: "経理部の PC が ACK を返して接続ができ、経理システムの画面が出る。共有フォルダーの SMB（445）も行 20 で通り、帳票のファイルを開ける。", path: ["pc2", "accsw", "l3sw", "rt", "srv"], on: ["pc2-3way", "pc2-smb", "rt-port", "srv-port"] },
    { t: "営業部の PC が VLAN 10 のポートにつながり、192.168.10.11（2001:db8:a:10::11）をもらう。経理システムの URL を開こうとする。", path: ["pc1", "accsw", "l3sw"], on: ["pc1-addr", "pc1-gw", "acc-access", "l3-svi"] },
    { t: "営業部の SYN が g0/0 の in に届く。送信元 192.168.10.11 はワイルドカード 0.0.0.255 で見ても 192.168.20 ではないので行 10・20 に合わず、行 30 の deny に一致して捨てられる。log で syslog にも残る。", path: ["pc1", "accsw", "l3sw", "rt"], pk: [
      { seg: ["pc1", "l3sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: ["192.168.10.11", "2001:db8:a:10::11"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "64", sport: "51000", dport: "443", "VLAN": "10（トランクではタグ 10）" },
      { seg: ["l3sw", "rt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: ["192.168.10.11", "2001:db8:a:10::11"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "63", sport: "51000", dport: "443", "VLAN": "なし（ルーテッドポート）", "ACL の判定": "g0/0 in：行 10・20 は不一致、行 30 に一致 → deny", note: "in の ACL なので、ルーティングの前にここで捨てる。g0/1 から先には出ない。" },
    ], on: ["rt-first", "rt-wild", "rt-octet", "rt-deny", "rt-explicit", "rt-log", "pc1-addr"] },
    { ip: 4, t: "ルーターは捨てた SYN の送り主へ ICMP の到達不能（Type 3 Code 13、管理上禁止）を返す。中身には捨てたパケットの IP ヘッダーとポート番号が入る。", path: ["rt", "l3sw", "accsw", "pc1"], pk: [
      { seg: ["rt", "l3sw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:03", sip: "10.0.0.2", dip: "192.168.10.11", "ICMP": "Type 3 Code 13", "中に入れた元のパケット": "192.168.10.11:51000 → 192.168.30.10:443", note: "送り主はルーター自身。送信元はルーターの g0/0 のアドレスになる。" },
      { seg: ["l3sw", "pc1"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:01", sip: "10.0.0.2", dip: "192.168.10.11", "ICMP": "Type 3 Code 13", "VLAN": "10" },
    ], on: ["rt-unreach", "rt-code13", "rt-ratelimit", "rt-nounreach"] },
    { ip: 6, t: "IPv6 では ICMPv6 の到達不能（Type 1 Code 1、宛先との通信が管理上禁止）を返す。", path: ["rt", "l3sw", "accsw", "pc1"], pk: [
      { seg: ["rt", "l3sw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:03", sip: "2001:db8:a:ff::2", dip: "2001:db8:a:10::11", "ICMPv6": "Type 1 Code 1", "中に入れた元のパケット": "[2001:db8:a:10::11]:51000 → [2001:db8:a:30::10]:443", note: "送り主はルーター自身。元のパケットをできるだけ多く入れて返す。" },
      { seg: ["l3sw", "pc1"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:01", sip: "2001:db8:a:ff::2", dip: "2001:db8:a:10::11", "ICMPv6": "Type 1 Code 1", "VLAN": "10" },
    ], on: ["rt-unreach", "rt-icmp6code", "rt-ratelimit"] },
    { t: "営業部の PC は到達不能を受けて接続を諦め、ブラウザに「このサイトにアクセスできません」と出る。ICMP を無視する OS では SYN を送り直した末にタイムアウトになる。", path: ["pc1"], on: ["pc1-err", "rt-unreach"] },
    { t: "営業部の PC からルーターへ SSH してみる。g0/0 の in は行 40 で通るが、VTY の access-class VTY-MGMT に 192.168.10.11 の行がなく、暗黙の deny でログインを断られる。", path: ["pc1", "accsw", "l3sw", "rt"], on: ["pc1-sshtry", "rt-vty", "rt-accessclass", "rt-implicit"] },
    { t: "情シスがサーバーの保守用に SSH を許したくなる。名前付き ACL のモードで「25 permit tcp 192.168.99.0 0.0.0.255 host 192.168.30.10 eq 22」と行番号を付けて書き、行 30 の deny より上に入れる。", path: ["rt"], on: ["rt-seq", "rt-named", "rt-numbered", "rt-first", "rt-reseq"] },
    { t: "情シスの PC からサーバーへ SSH。行 10・20 に合わず、行 25 で permit になる。戻りは established で通る。", path: ["admin", "accsw", "l3sw", "rt", "srv"], pk: [
      { seg: ["admin", "l3sw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:05", sip: ["192.168.99.5", "2001:db8:a:99::5"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "64", sport: "50200", dport: "22", "VLAN": "99（トランクではタグ 99）" },
      { seg: ["l3sw", "rt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: ["192.168.99.5", "2001:db8:a:99::5"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "63", sport: "50200", dport: "22", "ACL の判定": "g0/0 in：行 25 に一致 → permit" },
      { seg: ["rt", "srv"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:04", sip: ["192.168.99.5", "2001:db8:a:99::5"], dip: ["192.168.30.10", "2001:db8:a:30::10"], ttl: "62", sport: "50200", dport: "22", "VLAN": "30" },
    ], on: ["adm-ssh", "rt-seq", "rt-ace", "rt-permit", "rt-established"] },
    { t: "show access-lists で行ごとの一致数を見る。行 10・20 が増え、行 30 は営業部の試した数だけ増えている。show ip interface g0/0 で in に付いていることも確かめる。", path: ["admin", "accsw", "l3sw", "rt"], on: ["rt-show", "rt-match", "rt-showint", "rt-explicit", "rt-implicit"] },
    { t: "確かめ：established は ACK のビットを見るだけで、本当にその接続があるかは覚えていない。ACK を偽ったパケットも通る。ステートフルなファイアウォールなら接続表で本物の戻りだけを通す。", path: ["srv", "rt"], on: ["rt-stateful", "rt-pfilter", "rt-spi", "rt-zbfw", "rt-established"] },
  ],

  faults: [
    {
      id: "acl-appended", l: "行番号を付けずに足した行が deny の下に入り、効かない",
      after: 16,
      at: "rt",
      steps: [
        { t: "情シスが行番号を付けずに「permit tcp 192.168.99.0 0.0.0.255 host 192.168.30.10 eq 22」と打った。行は最後の 50 に付き、行 30 の deny と行 40 の permit ip any any より下になる。", path: ["rt"], on: ["rt-seq", "rt-named", "rt-first"] },
        { t: "情シスの SSH の SYN が g0/0 の in に届く。上から比べると行 30 の deny ip any host 192.168.30.10 に先に合い、捨てられる。行 50 までは比べない。", path: ["admin", "accsw", "l3sw", "rt"], on: ["rt-first", "rt-deny", "rt-explicit", "rt-log"] },
        { t: "ルーターが到達不能（管理上禁止）を返し、情シスの PC の ssh は「No route to host」などで失敗する（ICMP を無視する OS ではタイムアウト）。", path: ["rt", "l3sw", "accsw", "admin"], on: ["rt-unreach", "adm-ssh"] },
      ],
      check: "show access-lists TO-KEIRI-SRV で行の順番を見ると、行 30 の一致数が増え、行 50 は 0 のまま。ACL のモードで no 50 として、25 permit … と番号を付けて入れ直す。",
    },
    {
      id: "acl-wrong-direction", l: "ACL を g0/0 の out に付けてしまい、営業部が入れる",
      after: 11,
      at: "rt",
      steps: [
        { t: "ip access-group TO-KEIRI-SRV を g0/0 の in のつもりで out に付けていた。営業部の SYN は g0/0 の in で何も調べられず、ルーティングされて g0/1 からサーバーへ出る。", path: ["pc1", "accsw", "l3sw", "rt", "srv"], on: ["rt-in", "rt-out", "rt-group"] },
        { t: "g0/0 の out で調べるのは、サーバーから PC へ戻るパケット。宛先が PC なので行 30 に合わず、行 40 の permit ip any any で通ってしまう。", path: ["srv", "rt", "l3sw", "accsw", "pc1"], on: ["rt-first", "rt-out", "rt-established"] },
        { t: "営業部の PC で経理システムの画面も共有フォルダーも開けてしまう。エラーは何も出ず、監査で見つかるまで気づかない。", path: ["pc1"], on: ["pc1-addr", "srv-port"] },
      ],
      check: "show ip interface g0/0 で「Outgoing access list is TO-KEIRI-SRV」「Inbound access list is not set」になっていないか見る。show access-lists で行 30 の一致数が 0 のままなら、向きか付け先を疑う。",
    },
    {
      id: "acl-last-deny", l: "最後の deny で、許すつもりの通信まで止まる",
      after: 6,
      at: "rt",
      steps: [
        { ip: 4, t: "「暗黙の deny があるから」と行 40 の permit ip any any を消した。ルーター宛ての SSH（宛先 10.0.0.2）も g0/0 の in を通るが、どの行にも合わず暗黙の deny で捨てられる。", path: ["admin", "accsw", "l3sw", "rt"], on: ["rt-implicit", "rt-first", "rt-if"] },
        { ip: 4, t: "暗黙の deny は一致数に出ないので、show access-lists では何も増えて見えない。情シスの PC の ssh はつながらず、自分で自分をルーターから締め出してしまう（コンソールから直すしかない）。", path: ["admin"], on: ["adm-ssh", "rt-match", "rt-console"] },
        { ip: 6, t: "IPv6 の ACL の行 40 を「deny ipv6 any any log」に書き換えた。暗黙の ND 許可はその下にあるので届かず、L3 スイッチからの近隣要請・近隣広告が g0/0 の in で捨てられる。", path: ["l3sw", "rt"], on: ["rt-ndpermit", "rt-ns", "rt-na", "rt-explicit"] },
        { ip: 6, t: "近隣キャッシュの古い記録が切れると、ルーターは戻りのパケットを L3 スイッチへ渡せず、L3 スイッチもルーターの MAC を引けない。経理部の PC でも経理システムがタイムアウトになる。", path: ["pc2", "accsw", "l3sw"], on: ["pc2-https", "rt-v6acl"] },
      ],
      check: "IPv4 は show access-lists で最後の行を確かめ、明示の deny ip any any log を書いて捨てた数を見えるようにする。IPv6 は show ipv6 access-list で deny ipv6 any any の上に permit icmp any any nd-na と nd-ns があるか、show ipv6 neighbors が INCMP になっていないかを見る。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "PC から見ると L3 スイッチの SVI の 00:00:5E:00:53:01。L3 スイッチ・ルーターを越えるたびに付け替わる。"],
        ["送信元MACアドレス", 48, "経理部の PC なら 00:00:5E:00:53:21。IP の ACL はここを見ない。"],
        ["タイプ", 16, "IPv4 は 0x0800、IPv6 は 0x86DD。ACL は ip と ipv6 で別々に作る。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー（拡張 ACL が見る欄）", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ふつう 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度と混雑の通知。ACL の dscp で比べることもできる。"], ["全長", 16, "ヘッダーとデータを合わせた長さ。"],
        ["識別子", 16, "フラグメントの断片どうしを見分ける番号。"], ["フラグ", 3, "DF と MF。"],
        ["フラグメントオフセット", 13, "断片の位置。2つ目からの断片にはポート番号がないので、ACL は fragments で扱う。"], ["TTL", 8, "L3 スイッチで 63、ルーターで 62。"],
        ["プロトコル", 8, "ACL のプロトコルの指定が比べる欄。TCP は 6、UDP は 17、ICMP は 1。"], ["ヘッダーチェックサム", 16, "TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "ワイルドカードマスクで比べる。経理部は 192.168.20.21。"], ["宛先IPアドレス", 32, "host 192.168.30.10 と比べる。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー（IPv6 ACL が見る欄）", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "基本ヘッダー40バイトの後ろの長さ。"],
        ["次ヘッダー", 8, "TCP は 6、ICMPv6 は 58。ACL の tcp・icmp と比べる。"], ["ホップリミット", 8, "ルーターごとに1減る。NS・NA は 255 で送る。"],
        ["送信元IPアドレス", 128, "2001:db8:a:20::/64 のようにプレフィックス長で比べる。"], ["宛先IPアドレス", 128, "host 2001:db8:a:30::10 と比べる。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー（拡張 ACL が見る欄）", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "PC の 50000 など。ACL で送信元のあとに書けば比べられる。"], ["宛先ポート", 16, "443・445・22。ACL の eq で比べる。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。ACL は見ない。"], ["確認応答番号", 32, "ACK のときに有効。ACL は見ない。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN。established は ACK か RST が立っているかだけを見る。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "誤りを見つける値。"], ["緊急ポインタ", 16, "ふだんは 0。"],
      ],
    },
    icmp4: {
      title: "ICMP Destination Unreachable（IPv4）", src: [RFC(792, "ICMP"), RFC(1812, "IPv4 ルーターの要件")],
      fields: [
        ["タイプ", 8, "3（Destination Unreachable）。"],
        ["コード", 8, "13（Communication Administratively Prohibited）。経路がないときの 0〜1 や、ポートが閉じているときの 3 と区別できる。"],
        ["チェックサム", 16, "ICMP メッセージ全体の誤りを見つける値。"],
        ["未使用", 32, "0。"],
        ["元のパケット", 0, "捨てたパケットの IP ヘッダーと、その後ろの先頭8バイト（TCP の送信元・宛先ポートまで）。PC はこれでどの接続の失敗かを知る。"],
      ],
    },
    icmp6: {
      title: "ICMPv6 Destination Unreachable", src: [RFC(4443, "ICMPv6")],
      fields: [
        ["タイプ", 8, "1（Destination Unreachable）。"],
        ["コード", 8, "1（communication with destination administratively prohibited）。0 は経路なし、4 はポート到達不能。"],
        ["チェックサム", 16, "IPv6 の疑似ヘッダーも含めて計算する。"],
        ["未使用", 32, "0。"],
        ["元のパケット", 0, "捨てたパケットを、IPv6 の最小 MTU 1280 バイトを超えない範囲でできるだけ多く入れる。"],
      ],
    },
  },
};
