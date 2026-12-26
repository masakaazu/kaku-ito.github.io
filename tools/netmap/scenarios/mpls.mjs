/*
  シナリオ87：那覇・福岡・東京の拠点を、通信事業者の MPLS の閉域網（IP-VPN）でつなぎ、ほかの会社と同じ網を通っても混ざらない

  書き方は web.mjs と同じ（build.mjs が common/netmap/mpls.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  構成は仮の例：A 社の那覇の支店の CE ルーターが、通信事業者（AS 64500）の那覇の PE ルーターにつながる。
  事業者の網は 那覇の PE → 福岡の P → 東京の P → 東京の PE で、網の中は OSPF と LDP で外側のラベル（転送用）を配る。
  PE どうしは福岡のルートリフレクターを介して MP-BGP（VPNv4・VPNv6）で、A 社の経路と内側のラベル（VPN 用）を伝える。
  那覇の PE には B 社も同じ 10.1.1.0/24 でつながっているが、VRF が別なので混ざらない。
  CE と PE の間は、那覇は eBGP、東京は静的ルート。IPv6 は 6VPE（網の中は IPv4 のまま）で運ぶ。
  閉域網は s2s.mjs・sdwan.mjs でも比べる相手として出てくるが、ここはラベルの付け替えと VRF・RD・RT が主役。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849・RFC 7042 の MAC・RFC 5398 の AS 番号 64496〜64511・example.jp）と、社内は私設の 10.0.0.0/8・172.16.0.0/12。
  A 社 那覇の支店 10.1.1.0/24（2001:db8:a1:1::/64）、東京の本社 10.9.0.0/24（2001:db8:a9::/64）。
  事業者のループバック PE（那覇）198.51.100.1・P（福岡）.2・PE（東京）.3・P（東京）.4・RR .10。
  ラベルの値は例：外側 1003 → 2003 → （PHP で外す）、内側（VPN）は IPv4 3009・IPv6 6009。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const C_VPN = { label: "Cisco「Configure a Basic MPLS VPN Network」（PE・P・CE、VRF、RD、ルートターゲット、VPNv4）", href: "https://www.cisco.com/c/en/us/support/docs/multiprotocol-label-switching-mpls/mpls/13733-mpls-vpn-basic.html" };
const C_6VPE = { label: "Cisco「IPv6 over MPLS VPN」（6VPE、VPNv6 は RD 8 バイト＋IPv6 16 バイト、ネクストホップ ::FFFF:x.x.x.x）", href: "https://www.cisco.com/c/en/us/support/docs/ip/ip-version-6/112085-ipv6-over-mpls-vpn-00.html" };
const C_DS = { label: "Cisco「DiffServ Tunneling Modes for MPLS Networks」（Uniform・Pipe・Short Pipe）", href: "https://www.cisco.com/c/en/us/support/docs/multiprotocol-label-switching-mpls/mpls/47815-diffserv-tunnel.pdf" };
const KDDI = { label: "KDDI「KDDI IP-VPN」（コア技術に MPLS を使う IP プライベートネットワーク）", href: "https://biz.kddi.com/service/ip-vpn/" };
const L2VPN = { label: "Juniper Networks「レイヤー2VPNについて」（ルーティングは顧客の CE ルーターで行う）", href: "https://www.juniper.net/documentation/jp/ja/software/junos/vpn-l2/topics/concept/vpn-layer-2-overview.html" };

export default {
  id: "mpls",
  order: 87,
  title: "那覇・福岡・東京の拠点を、通信事業者の MPLS の閉域網（IP-VPN）でつなぎ、ほかの会社と同じ網を通っても混ざらない",
  lead: "事業者の網の中で LDP がラベルを配り、PE どうしが MP-BGP で A 社の経路と VPN のラベルを伝えてから、那覇の支店の PC のパケットが ラベル2枚を付けられ、付け替え・外しを経て東京の本社のサーバーに届くまで。同じ 10.1.1.0/24 を使う B 社とは VRF で分かれる。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "branch", label: "A 社 那覇の支店", place: "naha", line: 0 },
    { id: "pena", label: "事業者の那覇の局舎", place: "naha", line: 0 },
    { id: "other", label: "B 社 那覇の事務所（同じ網の別の会社）", place: "naha", line: 1 },
    { id: "core", label: "事業者の福岡の局舎（コア）", place: "fukuoka", line: 0 },
    { id: "petk", label: "事業者の東京の局舎", place: "tokyo", line: 0 },
    { id: "cmp", label: "ほかの WAN と比べる", place: "tokyo", line: 0 },
    { id: "hq", label: "A 社 東京の本社", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支店は那覇、コアは福岡、本社は東京・大手町あたり）。
     3つの名前が重ならないよう、那覇は点の下、福岡は左、東京は右に出す */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "A 社の支店・B 社・事業者の PE", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "fukuoka", label: "福岡", sub: "事業者のコア（P・ルートリフレクター）", lon: 130.4, lat: 33.59, lab: "left" },
      { id: "tokyo", label: "東京・大手町", sub: "事業者の P・PE と A 社の本社", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ2本）。この例の事業者の回線は西ルートを通るものとして描く
    cables: [
      { l: "海底ケーブル 西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]], main: true },
      { l: "東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]] },
    ],
    // 本土の基幹回線（福岡→大阪→東京）。事業者の P どうしを結ぶ道の例
    backbone: { l: "事業者の基幹回線（例）", pts: [[130.42, 33.59], [132.0, 34.0], [133.9, 34.4], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    lines: [{ l: "九州の中の回線（例）", kind: "backbone", pts: [[130.4, 31.63], [130.55, 32.4], [130.45, 33.0], [130.42, 33.55]] }],
    // 場所の組ごとの道（那覇→福岡は西ルートの海底ケーブルと九州の中、福岡→東京は基幹回線）
    routes: [
      { from: "naha", to: "fukuoka", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63], [130.55, 32.4], [130.45, 33.0], [130.42, 33.55]] },
      { from: "fukuoka", to: "tokyo", pts: [[130.5, 33.6], [132.0, 34.0], [133.9, 34.4], [135.5, 34.69], [137.0, 35.1], [139.6, 35.62]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(3031, "MPLS のアーキテクチャ"), RFC(3032, "MPLS のラベルスタック"), RFC(5462, "MPLS の TC 欄"), RFC(5036, "LDP"),
    RFC(4364, "BGP/MPLS IP VPN"), RFC(4659, "IPv6 の BGP/MPLS VPN"), RFC(3270, "MPLS の DiffServ"), RFC(4760, "BGP のマルチプロトコル拡張"),
    RFC(4360, "BGP の拡張コミュニティ"), RFC(4456, "BGP のルートリフレクター"), RFC(8277, "BGP でラベルを経路に付ける"), RFC(3443, "MPLS の TTL の扱い"),
    RFC(4950, "MPLS 用の ICMP の拡張"), RFC(5398, "説明用の AS 番号"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    C_VPN, C_6VPE, C_DS, KDDI,
  ],
  devices: [
    /* ---------------- A 社 那覇の支店 ---------------- */
    {
      id: "pc", l: "PC", full: "那覇の支店の PC", zone: "branch", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "10.1.1.10", v6: "2001:db8:a1:1::10",
      d: "利用者が使うパソコン。ブラウザで社内の業務システムを開く。",
      s: [RFC(791, "IPv4")],
      r: "このシナリオの出発点。東京の本社の業務サーバーへ HTTPS でつなぐ。閉域網のことは何も知らず、ふつうに IP で送るだけ。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.1.1.10/24", v6: "2001:db8:a1:1::10/64",
          r: "支店の LAN のアドレス。閉域網の中でも、この送信元のまま本社に届く（NAT はしない）。",
          c: [
            { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "10.1.1.0/24", r: "B 社の那覇の事務所もたまたま同じ 10.1.1.0/24 を使っている。閉域網では VRF が別なので、そのままでよい。", rel: ["ceb-overlap", "pe1-overlapok"] },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:a1:1::10", r: "IPv6 は会社ごとに別のプレフィックスを持つので重なりにくいが、閉域網の中ではこれも VRF に入れて運ぶ。" },
          ],
        },
        { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.1.1.1", v6: "fe80::1", r: "支店の CE ルーター。宛先 10.9.0.80（2001:db8:a9::80）は LAN の外なので、ここへ渡す。", rel: ["ce1-rtable"] },
        { id: "pc-https", l: "HTTPS", ly: "L7", v: "https://biz.corp.example.jp/（TCP 443）", r: "業務システムを開く。閉域網の中でも念のため TLS で暗号化する（閉域網は分けるだけで暗号化はしない）。", rel: ["srv-tls"] },
        {
          id: "pc-encap", l: "カプセル化", ly: "L2",
          r: "HTTP → TLS → TCP → IP → イーサネットの順に包んで送る。ラベルは PE が IP の外側に足すので、PC の作るフレームにはない。",
          c: [
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く 20 バイト以上の欄。送信元・宛先のアドレス、TTL、DSCP などが入る。", s: [RFC(791, "IPv4")], r: "送信元 10.1.1.10、宛先 10.9.0.80。閉域網の中では、この外側にラベルが付く。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く 40 バイトの固定長の欄。送信元・宛先のアドレス、ホップリミット、トラフィッククラスなどが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:a1:1::10、宛先 2001:db8:a9::80。網の中が IPv4 でも、ラベルの下でそのまま運ばれる。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "pc-ds", l: "DS フィールド", ly: "L3", v: "DSCP 0", r: "PC は印を付けずに送る。どのクラスで運ぶかは CE ルーターが決めて書き込む。", rel: ["ce1-marking"] },
          ],
        },
        { id: "pc-tcp", l: "TCP", ly: "L4", v: "50000 → 443", r: "HTTPS の前に TCP の接続を作る。SYN のような小さいパケットは、網の中の MTU が足りなくても通ってしまう。", rel: ["p1-mtu"] },
        { id: "pc-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "PC は 1500 バイトいっぱいのパケットも送る。網の中ではラベル2枚の 8 バイトが足されることを、PC は知らない。", rel: ["p1-mtu"] },
        { id: "pc-ping", l: "ping", ly: "L3", v: "ping 10.9.0.80", r: "まず届くかを確かめる。小さいパケットは通るのに大きいものだけ落ちるなら、網の中の MTU を疑う。" },
      ],
    },
    {
      id: "ce1", l: "CE（那覇）", full: "A 社 那覇の支店の CE ルーター", zone: "branch", col: 1, row: 1, icon: "router", t: false,
      v4: "10.1.1.1／PE 側 172.16.1.2", v6: "fe80::1／PE 側 2001:db8:f1::2",
      d: "CE（Customer Edge）ルーター。利用者の拠点の端にあり、通信事業者の PE ルーターとだけ経路を交換する。MPLS もラベルも知らない。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "支店の出口。本社への経路を PE から eBGP で教わり、パケットに QoS の印を付けて PE へ送る。",
      c: [
        {
          id: "ce1-role", l: "CE と PE", t: false, ly: "L3", v: "CE 172.16.1.2 ⇔ PE 172.16.1.1（/30）",
          d: "BGP/MPLS IP VPN で、CE は利用者側の境界のルーター、PE は事業者側の境界のルーター。CE は PE とだけ隣になり、事業者の網の中（P ルーター）や他社の CE とは直接話さない。",
          s: [RFC(4364, "BGP/MPLS IP VPN"), C_VPN],
          r: "CE から見ると、閉域網全体が「PE という1台の隣のルーター」に見える。",
        },
        {
          id: "ce1-pece", l: "CE と PE の間のルーティング", t: false, ly: "L3",
          d: "CE が自分の拠点の経路を PE に知らせ、ほかの拠点の経路を PE から受け取る方法。RFC 4364 は静的ルート・RIP・OSPF・eBGP を挙げる。",
          s: [RFC(4364, "BGP/MPLS IP VPN")],
          r: "那覇は eBGP、東京は静的ルートにしてある。拠点ごとに違う方法でもかまわない。",
          c: [
            {
              id: "ce1-ebgp", l: "eBGP（PE との間）", t: "BGP", ly: "L3", v: "AS 65001 ⇔ AS 64500",
              r: "CE が支店の 10.1.1.0/24（2001:db8:a1:1::/64）を広告し、PE から本社の 10.9.0.0/24 を受け取る。拠点が増えても CE の設定は変わらない。",
              rel: ["pe1-ebgppeer"],
              c: [
                { id: "ce1-asn", l: "AS 番号", t: false, ly: "L3", v: "65001（プライベート AS）", d: "BGP で組織のネットワーク（AS）を見分ける番号。64512〜65534 はプライベート用で、外のインターネットには出さない。", s: [RFC(6996, "プライベート用の AS 番号")], r: "A 社の拠点は事業者から見ると別の AS。事業者は説明用の AS 64500 にしてある。" },
                { id: "ce1-bfd", l: "BFD", ly: "L3", v: "300ms × 3", r: "PE との間の線が切れたら1秒ほどで気づき、BGP を落として予備の道に移れるようにする。" },
              ],
            },
            { id: "ce1-static", l: "静的ルート", ly: "L3", v: "ip route 10.9.0.0 255.255.255.0 172.16.1.1", r: "拠点が少なく経路も変わらないなら、BGP を使わず静的ルートでもよい。東京の本社はこちらにしてある。", rel: ["pe2-static"] },
            { id: "ce1-ospf", l: "OSPF", ly: "L3", r: "社内で OSPF を使っているなら PE とも OSPF でつなげる。CE からは、PE がエリア 0 のルーターに見える（RFC 4364）。" },
          ],
        },
        { id: "ce1-dualhome", l: "デュアルホーム", ly: "L3", r: "大事な拠点は回線を2本にして、別々の PE につなぐ。片方の PE や回線が止まっても BGP で残りの道に移れる。この例の支店は1本。" },
        {
          id: "ce1-rtable", l: "ルーティングテーブル", ly: "L3", v4: "B 10.9.0.0/24 via 172.16.1.1", v6: "B 2001:db8:a9::/64 via 2001:db8:f1::1",
          r: "PE から eBGP で教わった本社の経路が入る。B 社の経路はどこにも出てこない。",
          c: [
            { id: "ce1-nexthop", l: "ネクストホップ", ly: "L3", v4: "172.16.1.1", v6: "2001:db8:f1::1", r: "次に渡すのは那覇の PE。その先の福岡・東京の P は CE からは見えない。" },
            { id: "ce1-ad", l: "アドミニストレーティブディスタンス", ly: "L3", v: "eBGP 20", r: "同じ宛先を静的ルート（1）でも書いていれば、そちらが表に入る。予備の静的ルートは AD を大きくしておく。" },
          ],
        },
        {
          id: "ce1-qos", l: "QoS", tc: ["ccna"], ly: "L3",
          r: "閉域網の契約にはふつう品質のクラスがある。CE が通信を分けて印を付け、PE はその印で事業者のクラスに入れる。",
          c: [
            { id: "ce1-marking", l: "マーキング", ly: "L3", v: "音声 EF（46）・業務 AF31（26）・その他 0", r: "業務システムへの HTTPS には DSCP 26（AF31）を書き込む。", rel: ["pe1-tc"] },
            { id: "ce1-diffserv", l: "DiffServ", ly: "L3", r: "印ごとに扱いを変える考え方。閉域網の中では、この印がラベルの TC に写される。" },
            { id: "ce1-llq", l: "LLQ", ly: "L3", r: "音声（EF）は厳密な優先キューに入れ、いつも先に送る。" },
            { id: "ce1-cbwfq", l: "CBWFQ", ly: "L3", v: "業務 AF31 に 30%", r: "業務のクラスには最低の帯域を約束し、混んでも業務システムが止まらないようにする。" },
            { id: "ce1-shaping", l: "シェーピング", ly: "L3", v: "契約帯域 100Mbit/s", r: "回線は 1Gbit/s でも契約は 100Mbit/s。超えると PE で捨てられる（ポリシング）ので、CE で先にならしておく。", rel: ["pe1-policing"] },
          ],
        },
      ],
    },

    /* ---------------- B 社 那覇の事務所 ---------------- */
    {
      id: "ceb", l: "B社のCE", full: "B 社 那覇の事務所の CE ルーター", zone: "other", col: 0, row: 1, icon: "router", t: false,
      v4: "PE 側 172.16.1.2", v6: "PE 側 2001:db8:f1::2",
      d: "同じ通信事業者の閉域網を使う、別の会社の CE ルーター。同じ那覇の PE につながっている。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "A 社とは関係のない会社。同じ PE、同じ P、同じ海底ケーブルを通るが、A 社のパケットや経路とは混ざらない。",
      c: [
        {
          id: "ceb-overlap", l: "重なったアドレス", t: false, ly: "L3", v: "LAN 10.1.1.0/24・PE との間も 172.16.1.0/30（A 社と同じ）",
          d: "別々の組織がプライベート IP アドレスを自由に選ぶと、同じ範囲を使うことがある。ふつうの1枚のルーティングテーブルでは区別できない。",
          s: [RFC(4364, "BGP/MPLS IP VPN")],
          r: "B 社も 10.1.1.0/24 を使い、PE とのリンクまで A 社と同じ番号。VRF が別なので、PE の中でぶつからない。",
          rel: ["pc-private", "pe1-overlapok"],
        },
        { id: "ceb-vrfb", l: "VRF「CORP-B」", t: false, ly: "L3", v: "RD 64500:201・RT 64500:200", d: "B 社のために PE の中に作った VRF。A 社の VRF とは表も RT も別。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "B 社の CE がつながるインタフェースは CORP-B に入る。B 社のパケットは CORP-B の表だけで引かれる。", rel: ["pe1-vrf"] },
        { id: "ceb-rtb", l: "B社の経路表", t: false, ly: "L3", v: "10.1.1.0/24（自社）・10.20.0.0/16（B 社の本社）だけ", d: "B 社の CE が PE から受け取る経路の一覧。B 社の VRF が取り込んだ経路だけが入る。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "A 社の本社 10.9.0.0/24 は出てこないので、B 社からは A 社へ送りようがない。" },
      ],
    },

    /* ---------------- 事業者の那覇の局舎 ---------------- */
    {
      id: "pe1", l: "PE（那覇）", full: "通信事業者の PE ルーター（那覇）", zone: "pena", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      v4: "ループバック 198.51.100.1", v6: "ループバック 198.51.100.1（網の中は IPv4）",
      d: "PE（Provider Edge）ルーター。通信事業者の網の端で利用者の CE ルーターを収容し、契約者ごとの VRF を持つ。網の入口でラベルを付け、出口で外す。",
      s: [RFC(4364, "BGP/MPLS IP VPN"), C_VPN],
      r: "A 社と B 社の CE を1台で収容する。A 社のパケットを A 社の VRF で引き、ラベル2枚を付けて福岡の P へ送る。",
      c: [
        { id: "pe1-mplsvpn", l: "MPLS VPN", ly: "L3", r: "IP-VPN の中身。VRF で会社ごとに表を分け、網の中は MPLS のラベルで運ぶ。L3 の VPN なので、CE とは IP の経路をやり取りする。", rel: ["pe1-vrf", "pe1-mpls"] },
        { id: "pe1-ler", l: "LER", t: false, ly: "L2", d: "Label Edge Router。MPLS の網の入口と出口にいて、ラベルを付けたり外したりするルーター。MPLS VPN では PE ルーターがこれにあたる。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "那覇の PE は網の入口。ここから先、P ルーターは IP ではなくラベルで運ぶ。" },
        {
          id: "pe1-ebgppeer", l: "CE との eBGP（VRF の中）", t: false, ly: "L3", v: "address-family ipv4 vrf CORP-A／neighbor 172.16.1.2 remote-as 65001",
          d: "PE が VRF ごとに CE と張る BGP。VRF の中のセッションなので、受けた経路はその VRF の表にだけ入る。",
          s: [C_VPN],
          r: "A 社の CE からの 10.1.1.0/24 は CORP-A に、B 社の CE からの同じ 10.1.1.0/24 は CORP-B に入る。",
          rel: ["ce1-ebgp"],
          c: [
            { id: "pe1-asov", l: "AS の上書き（as-override）", t: false, ly: "L3", d: "PE が CE へ経路を渡すとき、AS パスの中の相手の AS 番号を自分の AS 番号に置き換える設定。全拠点が同じ AS 番号でも、CE が自分の AS を見てループと誤解して捨てるのを防ぐ。", s: [{ label: "Juniper Networks「Example: Configuring AS Override」（Junos 12.3）", href: "https://www.juniper.net/documentation/en_US/junos12.3/topics/topic-map/bgp-as-override.html" }], r: "この例は拠点ごとに AS を変えたので要らない。全拠点を AS 65001 にそろえるなら必要になる。" },
          ],
        },
        {
          id: "pe1-vrf", l: "VRF", ly: "L3", v: "CORP-A（A 社）・CORP-B（B 社）",
          r: "1台の PE の中に、会社ごとに別々のルーティングテーブルを持つ。インタフェースごとにどの表を使うかが決まっている。",
          rel: ["ceb-vrfb"],
          c: [
            {
              id: "pe1-vrftable", l: "VRF ごとの経路表", t: false, ly: "L3", v: "show ip route vrf CORP-A",
              d: "VRF ごとに作られるルーティングテーブル（と転送表）。ほかの VRF の経路は入らず、ふつうの show ip route にも出ない。",
              s: [RFC(4364, "BGP/MPLS IP VPN")],
              r: "CORP-A には A 社の支店と本社の経路だけ、CORP-B には B 社の経路だけが入る。",
              c: [
                { id: "pe1-ifbind", l: "インタフェースを VRF に入れる", t: false, ly: "L3", v: "vrf forwarding CORP-A", d: "PE の CE 向きのインタフェースを、どの VRF の表で引くかに結び付ける設定。1つのインタフェースは1つの VRF にだけ入る。", s: [C_VPN], r: "A 社の CE からのパケットは、着いたインタフェースで CORP-A と決まる。パケットの中身で決めるのではない。" },
                { id: "pe1-lookup", l: "最長一致", ly: "L3", v: "10.9.0.80 → 10.9.0.0/24", r: "CORP-A の表の中で最長一致で引く。答えは「ネクストホップは PE（東京）198.51.100.3、VPN ラベル 3009」。" },
                { id: "pe1-overlapok", l: "アドレスが重なってよい理由", t: false, ly: "L3", d: "VRF ごとに表が別で、網の中では経路に RD を付け、パケットには VPN ごとのラベルを付けて運ぶので、同じアドレスでも会社ごとに別のものとして扱える。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "表は着いたインタフェースで分かれ、経路は RD で、パケットは内側のラベルで分かれる。この3つがそろって、A 社と B 社の 10.1.1.0/24 が混ざらない。", rel: ["ceb-overlap"] },
              ],
            },
            { id: "pe1-vrflite", l: "VRF-Lite", ly: "L3", r: "MPLS を使わず1台の中だけで VRF を分ける形。拠点をまたいで VRF をつなぐには、MPLS VPN のように RD・RT・ラベルが要る。" },
            {
              id: "pe1-rd", l: "RD", ly: "L3", v: "64500:101（CORP-A）・64500:201（CORP-B）",
              r: "VRF の経路に付けて、網の中の BGP で A 社と B 社の 10.1.1.0/24 を別の経路として運べるようにする。経路を取り込む先を決めるのは RD ではなく RT。",
              rel: ["pe1-rt"],
              c: [
                { id: "pe1-vpnv4", l: "VPNv4 アドレス", t: false, ly: "L3", ip: 4, v: "64500:101:10.1.1.0/24（12 バイト）", d: "RD（8 バイト）と IPv4 アドレス（4 バイト）をつないだ 12 バイトのアドレス。MP-BGP で VPN の経路を運ぶときに使う。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "B 社の経路は 64500:201:10.1.1.0/24 になるので、BGP の中でも別の経路として並ぶ。", c: [{ id: "hdr-vpnv4", hdr: "vpnv4" }] },
                { id: "pe1-vpnv6", l: "VPNv6 アドレス", t: false, ly: "L3", ip: 6, v: "64500:101:2001:db8:a1:1::/64（24 バイト）", d: "RD（8 バイト）と IPv6 アドレス（16 バイト）をつないだ 24 バイトのアドレス。IPv6 の VPN の経路を MP-BGP で運ぶときに使う。", s: [RFC(4659, "IPv6 の BGP/MPLS VPN"), C_6VPE], r: "IPv6 の経路も RD を付けて会社ごとに分けて運ぶ。" },
              ],
            },
            {
              id: "pe1-rt", l: "ルートターゲット", t: false, ly: "L3", v: "export 64500:100／import 64500:100",
              d: "BGP/MPLS IP VPN で経路に付ける印（拡張コミュニティ）。経路を出すときに export の値を付け、受け取った PE は import にその値を持つ VRF にだけ取り込む。",
              s: [RFC(4364, "BGP/MPLS IP VPN"), C_VPN],
              r: "A 社の VRF は全拠点で 64500:100 を出して取り込むので、互いの経路が届く。B 社は 64500:200 なので届かない。",
              c: [
                { id: "pe1-extcomm", l: "拡張コミュニティ", t: false, ly: "L3", v: "RT:64500:100", d: "BGP の経路に付ける 8 バイトの属性。型と値からなり、ルートターゲットはその1つの型。", s: [RFC(4360, "BGP の拡張コミュニティ")], r: "MP-BGP の UPDATE の中で、経路といっしょに運ばれる。送る側で send-community extended を忘れると落ちる。", rel: ["rr-sendcomm"] },
                { id: "pe1-import", l: "インポートとエクスポート", t: false, ly: "L3", d: "VRF の経路を BGP に出すときに付ける RT（export）と、BGP から VRF に取り込む経路を選ぶ RT（import）。この組み合わせで、どの拠点どうしがつながるかを決める。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "PE（東京）からの 10.9.0.0/24 は RT 64500:100 付きなので CORP-A に入り、CORP-B には入らない。", rel: ["pe2-topo"] },
              ],
            },
          ],
        },
        {
          id: "pe1-mpbgp", l: "MP-BGP", t: false, ly: "L3", v: "AS 64500 の中の iBGP（相手はルートリフレクター 198.51.100.10）",
          d: "マルチプロトコル拡張を使った BGP。IPv4 以外の経路（VPN の経路、IPv6 など）も運べる。MPLS VPN では PE どうしが VPN の経路・RT・VPN のラベルを交換する。",
          s: [RFC(4760, "BGP のマルチプロトコル拡張"), RFC(4364, "BGP/MPLS IP VPN")],
          r: "那覇の PE は A 社・B 社の経路を VPNv4・VPNv6 にして出し、東京の PE の経路を受け取る。P ルーターはこの BGP に入らない。",
          rel: ["rr-reflect"],
          c: [
            { id: "pe1-afi", l: "アドレスファミリー", t: false, ly: "L3", v4: "VPNv4（AFI 1／SAFI 128）", v6: "VPNv6（AFI 2／SAFI 128）", d: "MP-BGP で、どの種類の経路を運ぶかを表す番号の組（AFI と SAFI）。SAFI 128 は MPLS のラベル付きの VPN の経路。", s: [RFC(4364, "BGP/MPLS IP VPN"), RFC(4659, "IPv6 の BGP/MPLS VPN")], r: "1本の BGP のセッションで VPNv4 と VPNv6 の両方を運ぶ。" },
            {
              id: "pe1-vpnlabel", l: "VPN ラベル", t: false, ly: "L2", v4: "3009（10.9.0.0/24 宛て）", v6: "6009（2001:db8:a9::/64 宛て）",
              d: "MPLS VPN で内側に付けるラベル。出口の PE が経路ごと（または VRF ごと）に決め、MP-BGP で経路といっしょに配る。",
              s: [RFC(4364, "BGP/MPLS IP VPN"), RFC(8277, "BGP でラベルを経路に付ける")],
              r: "東京の PE が決めた値を MP-BGP で教わる。那覇の PE はこれを内側に付けて送る。",
              c: [
                { id: "pe1-labelmode", l: "ラベルの割り当て単位", t: false, ly: "L2", v: "経路ごと（per-prefix）", d: "VPN ラベルを経路ごと・CE ごと・VRF ごとのどれで決めるか。VRF ごとにすると数は減るが、出口の PE は IP の表をもう一度引く。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "この例は経路ごと。10.9.0.0/24 には 3009 という具合に決まる。" },
              ],
            },
          ],
        },
        {
          id: "pe1-mpls", l: "MPLS", ly: "L2",
          r: "網の中は IP アドレスではなく短いラベルを見て転送する。IP のヘッダーとイーサネットのヘッダーの間にラベルを挟むので「レイヤー 2.5」とも呼ばれる。",
          c: [
            { id: "pe1-push", l: "ラベルのプッシュ", t: false, ly: "L2", d: "MPLS の網の入口のルーター（LER）が、パケットの前にラベルを付けること（push）。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "内側 3009（IPv6 なら 6009）と外側 1003 の2枚を一度に付ける。" },
            {
              id: "pe1-stack", l: "ラベルスタック", t: false, ly: "L2", v: "外側 1003（転送）／内側 3009（VPN）",
              d: "ラベルを何枚も重ねたもの。転送には一番外側（上）のラベルだけを使い、内側のラベルは外側が外れてから使う。",
              s: [RFC(3032, "MPLS のラベルスタック")],
              r: "2段のラベルで役目を分ける。外側は「どの PE まで運ぶか」、内側は「その PE でどの VRF に渡すか」。",
              c: [
                {
                  id: "pe1-outer", l: "外側のラベル（転送用）", t: false, ly: "L2", v: "1003",
                  d: "MPLS VPN で外側に付けるラベル。出口の PE のループバックまでの道（LSP）を表し、網の中のルーターが付け替えながら運ぶ。",
                  s: [RFC(4364, "BGP/MPLS IP VPN")],
                  r: "LDP で配られた値。P（福岡）が 198.51.100.3 宛てに 1003 を使ってくれと言ってきた。",
                  rel: ["p1-ldp"],
                  c: [
                    { id: "pe1-nhlabel", l: "ネクストホップからラベルを選ぶ", t: false, ly: "L2", d: "PE は VPN の経路の BGP ネクストホップ（相手の PE のループバック）を見て、そこへの LSP の外側のラベルを選ぶ。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "経路 10.9.0.0/24 のネクストホップは 198.51.100.3。その宛先の LDP のラベル 1003 を外側に付ける。" },
                  ],
                },
                { id: "pe1-inner", l: "内側のラベル（VPN 用）", t: false, ly: "L2", v4: "3009", v6: "6009", d: "MPLS VPN で内側に付けるラベル。網の中では誰も見ず、出口の PE だけがこれでどの VRF のパケットかを知る。S ビットが 1（一番下）。", s: [RFC(4364, "BGP/MPLS IP VPN"), RFC(3032, "MPLS のラベルスタック")], r: "MP-BGP で東京の PE から教わった値。B 社のパケットには別の値が付くので、出口で混ざらない。", rel: ["pe2-vpnpop"] },
              ],
            },
            {
              id: "pe1-shim", l: "シムヘッダー", t: false, ly: "L2", v: "1枚 4バイト（ラベル 20・TC 3・S 1・TTL 8 ビット）",
              d: "MPLS のラベル1枚分の 32 ビットの欄。レイヤー 2 のヘッダーと IP ヘッダーの間に挟む（shim＝くさび）。",
              s: [RFC(3032, "MPLS のラベルスタック")],
              r: "2枚で 8 バイト増える。ラベルの値は 0〜15 が予約で、ふつうは 16 以上を使う。",
              c: [
                { id: "hdr-mpls", hdr: "mpls" },
                { id: "pe1-ethertype", l: "タイプ 0x8847", t: false, ly: "L2", v: "0x8847（MPLS ユニキャスト）", d: "イーサネットのタイプ欄で、中身が MPLS のラベル付きパケットであることを示す値。IPv4 の 0x0800 や IPv6 の 0x86DD の代わりに入る。", s: [RFC(3032, "MPLS のラベルスタック")], r: "中身が IPv4 でも IPv6 でも、ラベルを付けたフレームのタイプは 0x8847。P はラベルの下が何かを気にしない。" },
              ],
            },
            { id: "pe1-fec", l: "FEC", full: "FEC（同じ扱いで運ぶパケットのまとまり）", t: false, ly: "L2", v: "198.51.100.3/32 宛て", d: "Forwarding Equivalence Class。同じ道を同じ扱いで運ぶパケットのまとまり。MPLS の入口で FEC を決め、それに対応するラベルを付ける。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "東京の PE のループバック宛ての FEC。A 社も B 社も東京の PE 宛てなら同じ外側のラベルで運ぶ。" },
            { id: "pe1-cef", l: "CEF", ly: "L2", r: "Cisco の PE は CEF で、VRF の表から「付けるラベル2枚と出口」までを前もって作っておき、パケットごとには表を1回引くだけにする。", c: [{ id: "pe1-fib", l: "FIB", ly: "L2", v: "10.9.0.0/24 → push 1003/3009、出口は福岡向き", r: "VRF の経路表から作った転送表。ラベルを付ける指示もここに入る。" }] },
            { id: "pe1-ttlprop", l: "TTL のコピー", t: false, ly: "L2", v: "IP の TTL 63 → 1減らして 62 をラベルへ", d: "入口の LER が IP の TTL（ホップリミット）をラベルの TTL に写し、出口で戻すこと。止めると網の中のルーターの数が利用者の traceroute から隠れる。", s: [RFC(3443, "MPLS の TTL の扱い"), RFC(3032, "MPLS のラベルスタック")], r: "この例ではコピーする。止めるには Cisco では no mpls ip propagate-ttl。", rel: ["p1-traceroute"] },
            {
              id: "pe1-tc", l: "TC", t: false, ly: "L2", v: "3（DSCP AF31 から）",
              d: "Traffic Class。MPLS のラベルにある 3 ビットの欄で、優先度（QoS）に使う。以前は EXP と呼んだ。",
              s: [RFC(5462, "MPLS の TC 欄"), RFC(3270, "MPLS の DiffServ")],
              r: "P は IP のヘッダーを見ないので、DSCP の代わりに TC を見て扱いを決める。業務のクラスを TC 3 にする。",
              rel: ["ce1-marking"],
              c: [
                { id: "pe1-elsp", l: "E-LSP", t: false, ly: "L2", d: "ラベルの TC（EXP）の値から扱い（PHB）を決める LSP。1本の LSP で最大 8 つのクラスを運べる。", s: [RFC(3270, "MPLS の DiffServ")], r: "外側 1003 の1本の道に音声・業務・その他を混ぜ、TC で分ける。" },
                { id: "pe1-dsmode", l: "Uniform／Pipe／Short Pipe", t: false, ly: "L2", d: "MPLS の網が、利用者の DSCP の印をどう扱うかのモデル。Uniform は網の中の変更を出口で IP に戻す。Pipe と Short Pipe は網の中の印と利用者の DSCP を切り離し、利用者の印を変えない。", s: [RFC(3270, "MPLS の DiffServ"), C_DS], r: "事業者の IP-VPN は、利用者の DSCP を書き換えない Pipe か Short Pipe のことが多い。" },
                { id: "pe1-policing", l: "ポリシング", ly: "L2", v: "100Mbit/s を超えた分を捨てる", r: "契約の帯域を超えた分は PE の入口で捨てるか、TC を下げる。CE のシェーピングで超えないようにしておく。" },
              ],
            },
          ],
        },
      ],
    },

    /* ---------------- 事業者の福岡の局舎（コア） ---------------- */
    {
      id: "p1", l: "P（福岡）", full: "通信事業者の P ルーター（福岡）", zone: "core", col: 0, row: 1, icon: "router", t: false,
      v4: "ループバック 198.51.100.2",
      d: "P（Provider）ルーター。通信事業者の網の中だけにいて、ラベルだけを見て転送するルーター。利用者の経路（VRF）も BGP も持たない。",
      s: [RFC(4364, "BGP/MPLS IP VPN"), C_VPN],
      r: "那覇から来たパケットの外側のラベルを付け替えて東京の P へ送る。中の IP アドレスも、どの会社のパケットかも見ない。",
      c: [
        { id: "p1-lsr", l: "LSR", t: false, ly: "L2", d: "Label Switching Router。MPLS の網の中で、ラベルを見てパケットを転送するルーター。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "P ルーターは網の中の LSR。IP の経路表ではなく、ラベルの表で次を決める。" },
        { id: "p1-lsp", l: "LSP", t: false, ly: "L2", v: "PE（那覇）→ P（福岡）→ P（東京）→ PE（東京）", d: "Label Switched Path。ラベルをたどって決まる、MPLS の網の中の一方向の道。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "行きと帰りは別の LSP。帰りは東京の PE から那覇の PE のループバック宛てに、別のラベルで作られる。" },
        {
          id: "p1-swap", l: "ラベルのスワップ", t: false, ly: "L2", v: "1003 → 2003",
          d: "MPLS の網の中のルーター（LSR）が、受け取ったラベルを表で引き、次の区間のラベルに替えて送ること（swap）。ラベルの値は隣どうしの間だけで意味を持つ。",
          s: [RFC(3031, "MPLS のアーキテクチャ")],
          r: "外側の 1003 を 2003 に替える。内側のラベルと IP のパケットには触らない。",
          c: [
            { id: "p1-lfib", l: "LFIB", t: false, ly: "L2", v: "入 1003 → 出 2003（東京の P へ）", d: "Label Forwarding Information Base。入ってきたラベルごとに、出すラベルと出口を書いた MPLS の転送表。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "1003 を見たら 2003 に替えて東京向きへ、と1回引くだけで決まる。show mpls forwarding-table で見る。" },
            { id: "p1-lib", l: "LIB", t: false, ly: "L2", d: "Label Information Base。LDP で自分が配ったラベルと、隣から教わったラベルをすべて覚えておく表。この中から今の経路に合うものを LFIB に入れる。", s: [RFC(5036, "LDP")], r: "東京の P からの 2003 も、那覇の PE へ配った 1003 も、ここに入っている。" },
            { id: "p1-labelspace", l: "ラベルの範囲", t: false, ly: "L2", v: "16〜1,048,575（0〜15 は予約）", d: "20 ビットのラベルが取りうる値のうち、ふつうの転送に使える範囲。0〜15 は Explicit NULL（0・2）や Implicit NULL（3）などの特別な意味に予約されている。", s: [RFC(3032, "MPLS のラベルスタック")], r: "1003・2003 はルーターがそれぞれ自分の範囲から選んだ値。隣どうしで同じ値を使う決まりはない。" },
          ],
        },
        {
          id: "p1-ldp", l: "LDP", t: false, ly: "L2",
          d: "Label Distribution Protocol。MPLS のルーターどうしが、どの宛先（FEC）にどのラベルを使うかを教え合うプロトコル。",
          s: [RFC(5036, "LDP")],
          r: "外側のラベル（PE までの道）は LDP で配る。VPN の内側のラベルは LDP ではなく MP-BGP で配る。",
          c: [
            { id: "p1-hello", l: "LDP の Hello", t: false, ly: "L2", v: "UDP 646 → 224.0.0.2", d: "LDP のルーターが隣を見つけるために送るメッセージ。リンクの全ルーター宛てのマルチキャスト（224.0.0.2）に UDP 646 番で送る。", s: [RFC(5036, "LDP")], r: "那覇の PE と東京の P の両方に向けて、隣にいることを知らせる。" },
            { id: "p1-session", l: "LDP のセッション", t: false, ly: "L2", v: "TCP 646", d: "Hello で見つけた隣と張る TCP（646 番）の接続。この上でラベルの対応（ラベルマッピング）を送り合う。", s: [RFC(5036, "LDP")], r: "那覇の PE と1本、東京の P と1本。切れると外側のラベルがなくなり、VPN のパケットも運べなくなる。" },
            { id: "p1-ldpid", l: "LDP ID", t: false, ly: "L2", v: "198.51.100.2:0", d: "LDP のルーターとラベルの範囲を見分ける 6 バイトの値。先頭 4 バイトがルーターの ID、後ろ 2 バイトが 0 なら装置全体で1つのラベルの範囲。", s: [RFC(5036, "LDP")], r: "show mpls ldp neighbor で隣の LDP ID が見える。", c: [{ id: "p1-loop", l: "ループバックインタフェース", ly: "L3", v: "198.51.100.2/32", r: "LDP の ID とセッションの端に使う。物理のリンクが1本切れても down しない。" }] },
            { id: "p1-igp", l: "OSPF", full: "OSPF（事業者の網の中）", ly: "L3", v: "エリア 0", r: "網の中の IGP。各ルーターのループバックへの道を OSPF で決め、LDP はその道に沿ってラベルを配る。A 社・B 社の経路は入れない。" },
          ],
        },
        { id: "p1-cp", l: "コントロールプレーン", ly: "L3", r: "P では OSPF と LDP が動き、LIB と LFIB を作る。BGP は動かさない。" },
        { id: "p1-dp", l: "データプレーン", ly: "L2", r: "届いたパケットの外側のラベルを LFIB で引いて替え、すぐ送り出す。IP のヘッダーは見ない。" },
        { id: "p1-novpn", l: "P は VPN を知らない", t: false, ly: "L3", d: "MPLS VPN では、利用者の経路（VRF）と BGP は PE だけが持ち、P は PE のループバックへのラベルだけを持つ。網の中のルーターの表が小さく済み、会社が増えても P の設定は変わらない。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "10.1.1.0/24 という経路は P のどこにもない。A 社と B 社のパケットは、外側のラベルが同じなら同じように運ばれる。" },
        {
          id: "p1-mtu", l: "MTU", full: "MTU（網の中）", ly: "L2", v: "mpls mtu 1508 以上（1500＋ラベル 4×2）",
          r: "ラベル1枚で 4 バイト増える。網の中のリンクを大きめにしておかないと、利用者の 1500 バイトのパケットが入らない。",
          c: [
            { id: "p1-jumbo", l: "ジャンボフレーム", ly: "L2", v: "例：9000 バイト", r: "事業者の網の中は、ラベルが何枚付いても入るようにジャンボフレームにしておくことが多い。" },
            { id: "p1-pmtud", l: "PMTUD", ly: "L3", ip: 4, r: "入らない大きさの DF 付きパケットは捨てられ、ICMP（タイプ 3 コード 4）で送り元に知らせる。網の中のルーターは VRF を持たないので、この ICMP はいったん出口の PE までラベルで運んでから返す（RFC 3032）。" },
            { id: "p1-ptb", l: "Packet Too Big", ly: "L3", ip: 6, r: "IPv6 ではルーターは分割しない。入らないパケットは捨て、ICMPv6 の Packet Too Big で知らせる。" },
          ],
        },
        {
          id: "p1-ttl", l: "TTL", full: "TTL（ラベル）", ly: "L2", v: "62 → 61",
          r: "ラベルにも TTL の欄があり、付け替えるたびに1減らしてループを防ぐ。IP の TTL は網の中では変わらない。",
          c: [
            { id: "p1-traceroute", l: "traceroute", ly: "L3", r: "TTL をコピーしていれば、P も途中のルーターとして見える。RFC 4950 の拡張でラベルの値まで出ることもある。コピーを止めると網の中は1ホップに見える。" },
          ],
        },
      ],
    },
    {
      id: "rr", l: "RR", full: "ルートリフレクター（福岡）", zone: "core", col: 1, row: 1, icon: "route", t: false,
      v4: "198.51.100.10",
      d: "iBGP で受け取った経路を、ほかの iBGP の相手へ反射して配る BGP のルーター。PE どうしが全部の組み合わせで BGP を張らなくて済む。",
      s: [RFC(4456, "BGP のルートリフレクター")],
      r: "全国の PE から VPNv4・VPNv6 の経路を集め、ほかの PE へ配る。パケットの通り道にはいない（経路だけを扱う）。",
      c: [
        { id: "rr-ibgp", l: "iBGP", t: false, ly: "L3", v: "AS 64500 の中", d: "同じ AS の中のルーターどうしが張る BGP。iBGP で受けた経路は、ふつうはほかの iBGP の相手へ渡さないので、全部の組み合わせ（フルメッシュ）で張る必要がある。", s: [RFC(4456, "BGP のルートリフレクター")], r: "PE が 100 台なら組み合わせは 4950 本。RR を使えば PE ごとに RR との1〜2本で済む。" },
        {
          id: "rr-reflect", l: "経路の反射", t: false, ly: "L3",
          d: "ルートリフレクターが、クライアントの PE から受けた経路をほかのクライアントへ渡すこと。経路の中身（RD・RT・ラベル・ネクストホップ）は変えない。",
          s: [RFC(4456, "BGP のルートリフレクター")],
          r: "東京の PE からの 64500:109:10.9.0.0/24 を那覇の PE へ渡す。",
          c: [
            { id: "rr-nh", l: "ネクストホップは変えない", t: false, ly: "L3", v: "198.51.100.3 のまま", d: "RR は反射するとき BGP のネクストホップを書き換えない。だからパケットは RR を通らず、ネクストホップの PE へ直接（LSP で）運ばれる。", s: [RFC(4456, "BGP のルートリフレクター")], r: "那覇の PE は 198.51.100.3 への外側のラベルを付けて送る。RR の 198.51.100.10 ではない。" },
            { id: "rr-cluster", l: "クラスター ID", t: false, ly: "L3", v: "198.51.100.10", d: "ルートリフレクターが反射した経路に付ける印。RR を2台にしたとき、同じ経路がぐるぐる回るのを防ぐ。", s: [RFC(4456, "BGP のルートリフレクター")], r: "RR を冗長にするときに要る。" },
          ],
        },
        { id: "rr-sendcomm", l: "send-community extended", t: false, ly: "L3", d: "BGP の相手へ拡張コミュニティ（ルートターゲットなど）を送る設定。Cisco の VPNv4 の設定で使う。", s: [C_VPN], r: "これがないと RT が付かずに届き、どの VRF にも取り込まれない。" },
        { id: "rr-show", l: "VPNv4 の BGP 表", t: false, ly: "L3", v: "show bgp vpnv4 unicast all", d: "RD ごとに並んだ VPN の経路の一覧。RD・ネクストホップ・ラベルが見える。", s: [C_VPN], r: "A 社と B 社の 10.1.1.0/24 が、別の RD の下に別々に並んでいるのが見える。" },
      ],
    },

    /* ---------------- 事業者の東京の局舎 ---------------- */
    {
      id: "p2", l: "P（東京）", full: "通信事業者の P ルーター（東京）", zone: "petk", col: 0, row: 1, icon: "router", t: false,
      v4: "ループバック 198.51.100.4",
      d: "P（Provider）ルーター。ラベルだけを見て転送する網の中のルーター。ここでは東京の PE の1つ手前にいる。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "出口の PE の1つ手前なので、外側のラベルを外して（PHP）、内側のラベルだけ付けて PE へ渡す。",
      c: [
        { id: "p2-pop", l: "ラベルのポップ", t: false, ly: "L2", d: "ラベルスタックの一番外側のラベルを外すこと（pop）。外した後に次のラベルがあれば、それが一番外側になる。", s: [RFC(3031, "MPLS のアーキテクチャ")], r: "外側の 2003 を外す。内側の 3009 が残る。" },
        {
          id: "p2-php", l: "PHP", t: false, ly: "L2", v: "2003 を外して送る",
          d: "Penultimate Hop Popping。出口の1つ手前のルーターで外側のラベルを外しておき、出口のルーターがラベルを2回引く手間を省くやり方。",
          s: [RFC(3031, "MPLS のアーキテクチャ"), RFC(3032, "MPLS のラベルスタック")],
          r: "東京の PE が「自分宛てはラベル 3 で」と LDP で頼んできたので、ここで外す。",
          c: [
            { id: "p2-impnull", l: "Implicit NULL（ラベル 3）", t: false, ly: "L2", v: "3", d: "LDP で「このラベルを付けずに渡して」という意味で配る特別なラベル。実際のパケットには現れず、受け取った1つ手前のルーターが外側のラベルを外す。", s: [RFC(3032, "MPLS のラベルスタック"), RFC(5036, "LDP")], r: "東京の PE が自分のループバック 198.51.100.3 に付けて配る。" },
            { id: "p2-expnull", l: "Explicit NULL（ラベル 0・2）", t: false, ly: "L2", v: "IPv4 は 0、IPv6 は 2", d: "出口のルーターまで外側のラベルを残してほしいときに配る特別なラベル。0 は中身が IPv4、2 は IPv6 を表す。TC の値を出口まで運べる。", s: [RFC(3032, "MPLS のラベルスタック")], r: "網の中の TC を出口の PE まで残したい（Pipe モード）ときに使う。この例では使わない。" },
          ],
        },
      ],
    },
    {
      id: "pe2", l: "PE（東京）", full: "通信事業者の PE ルーター（東京）", zone: "petk", col: 1, row: 1, icon: "building-broadcast-tower", t: false,
      v4: "ループバック 198.51.100.3／CE 側 172.16.9.1", v6: "CE 側 2001:db8:f9::1",
      d: "PE（Provider Edge）ルーター。通信事業者の網の端で利用者の CE ルーターを収容し、契約者ごとの VRF を持つ。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "届いたパケットの VPN ラベルで A 社の VRF と分かり、ラベルを外して本社の CE へ IP のまま渡す。",
      c: [
        {
          id: "pe2-vpnpop", l: "VPN ラベルで VRF を選ぶ", t: false, ly: "L2", v4: "3009 → CORP-A", v6: "6009 → CORP-A",
          d: "出口の PE が内側のラベルを見て、どの VRF（どの会社）のパケットかを知り、ラベルを外して IP で送ること。",
          s: [RFC(4364, "BGP/MPLS IP VPN")],
          r: "3009 は自分が A 社の 10.9.0.0/24 に付けた値なので、外して CORP-A の表で送る。",
          c: [
            { id: "pe2-alloc", l: "VPN ラベルの割り当て", t: false, ly: "L2", v4: "10.9.0.0/24 に 3009", v6: "2001:db8:a9::/64 に 6009", d: "出口の PE が VRF の経路ごとに内側のラベルを決め、MP-BGP で経路に付けて配ること。", s: [RFC(4364, "BGP/MPLS IP VPN"), RFC(8277, "BGP でラベルを経路に付ける")], r: "この値は東京の PE の中だけで意味を持つ。B 社の経路には別の値を付ける。" },
          ],
        },
        {
          id: "pe2-vrf", l: "VRF", full: "VRF（東京の PE）", ly: "L3", v: "CORP-A（RD 64500:109・RT 64500:100）",
          r: "本社の経路をこの VRF に入れ、RT 64500:100 を付けて MP-BGP で出す。",
          c: [
            { id: "pe2-redist", l: "再配布", ly: "L3", v: "redistribute static（address-family ipv4 vrf CORP-A）", r: "CE と静的ルートでつないだので、その経路を MP-BGP に入れて全国の PE へ配る。" },
            { id: "pe2-rdunique", l: "PE ごとに別の RD", t: false, ly: "L3", v: "那覇 64500:101／東京 64500:109", d: "同じ VPN でも PE ごとに違う RD を付けるやり方。同じ経路を2つの PE から出したとき、RR が片方に絞らず両方を配れる。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "RD は別でも RT が同じなので、互いの経路を取り込める。RD は「見分ける」、RT は「取り込む」。" },
            { id: "pe2-ping", l: "ping vrf", t: false, ly: "L3", v: "ping vrf CORP-A 10.9.0.80", d: "VRF を指定して送る ping。PE の中では VRF ごとに表が別なので、VRF を付けないと全体の表で引かれて届かない。", s: [C_VPN], r: "事業者が PE から A 社の本社に届くかを確かめるときに使う。" },
            { id: "pe2-showvrf", l: "show ip route", ly: "L3", v: "show ip route vrf CORP-A", r: "VRF の表を見るには vrf の名前を付ける。付けないと全体の表が出て、A 社の経路は見えない。" },
          ],
        },
        { id: "pe2-static", l: "静的ルート", full: "静的ルート（VRF の中）", ly: "L3", v4: "ip route vrf CORP-A 10.9.0.0 255.255.255.0 172.16.9.2", v6: "ipv6 route vrf CORP-A 2001:db8:a9::/64 2001:db8:f9::2", r: "本社の LAN への道。本社の CE は PE へデフォルトルートを向けるだけでよい。", rel: ["ce2-default"] },
        {
          id: "pe2-6vpe", l: "6VPE", t: false, ly: "L3", ip: 6, v: "VPNv6（AFI 2／SAFI 128）",
          d: "MPLS の網（中は IPv4 のままでよい）で、契約者の IPv6 の経路とパケットを VRF ごとに運ぶやり方。RFC 4659 の BGP/MPLS IP VPN の IPv6 版。",
          s: [RFC(4659, "IPv6 の BGP/MPLS VPN"), C_6VPE],
          r: "IPv6 のパケットも同じようにラベル2枚で運ぶ。PE だけが IPv6 を話せればよい。",
          c: [
            { id: "pe2-mapped", l: "IPv4 射影アドレスのネクストホップ", t: false, ly: "L3", ip: 6, v: "::ffff:198.51.100.3", d: "VPNv6 の経路のネクストホップに、PE の IPv4 アドレスを ::ffff:a.b.c.d の形の IPv6 アドレスにして入れたもの。受けた PE は中の IPv4 アドレスへの LSP を使う。", s: [RFC(4659, "IPv6 の BGP/MPLS VPN"), C_6VPE], r: "那覇の PE はこれを見て、198.51.100.3 への外側のラベル 1003 を付ける。IPv4 と同じ LSP を使い回す。" },
            { id: "pe2-v4core", l: "網の中は IPv4 のまま", t: false, ly: "L3", ip: 6, d: "6VPE では P ルーターも LDP も IPv4 のままでよく、IPv6 を知る必要がない。IPv6 のパケットは必ず VPN ラベルの下に入っているので、P は中身を見ない。", s: [RFC(4659, "IPv6 の BGP/MPLS VPN")], r: "事業者は網の中を作り直さずに、利用者に IPv6 の閉域網を出せる。" },
          ],
        },
        {
          id: "pe2-topo", l: "VPN のトポロジー", ly: "L3",
          r: "閉域網では、どの拠点どうしがつながるかを線ではなく RT の組み合わせで決める。",
          c: [
            { id: "pe2-fullmesh", l: "フルメッシュ", ly: "L3", v: "全拠点が RT 64500:100 を出して取り込む", r: "この例はこれ。那覇の支店から本社も、ほかの支店も直接届く。拠点を足しても、ほかの拠点の設定は変わらない。" },
            { id: "pe2-hubspoke", l: "ハブアンドスポーク", ly: "L3", v: "本社は Hub を出して Spoke を取り込む／支店は逆", r: "RT を2つ（Hub・Spoke）使うと、支店どうしは直接通れず、必ず本社を通る形にできる（RFC 4364 の例）。" },
          ],
        },
      ],
    },

    /* ---------------- A 社 東京の本社 ---------------- */
    {
      id: "ce2", l: "CE（東京）", full: "A 社 東京の本社の CE ルーター", zone: "hq", col: 0, row: 1, icon: "router", t: false,
      v4: "PE 側 172.16.9.2／LAN 10.9.0.1", v6: "PE 側 2001:db8:f9::2／LAN fe80::1",
      d: "CE（Customer Edge）ルーター。本社の拠点の端にあり、事業者の PE とつながる。",
      s: [RFC(4364, "BGP/MPLS IP VPN")],
      r: "PE から届いた IP のパケットを本社の LAN へ送る。ラベルは PE で外れているので、ふつうのルーターとして動く。",
      c: [
        { id: "ce2-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → 172.16.9.1", v6: "::/0 → 2001:db8:f9::1", r: "本社の外はすべて PE へ。支店が増えても CE の設定は変わらない。", rel: ["pe2-static"] },
        { id: "ce2-lan", l: "本社のLAN", t: false, ly: "L3", v4: "10.9.0.0/24", v6: "2001:db8:a9::/64", d: "本社の業務サーバーがつながるネットワーク。", s: [RFC(791, "IPv4")], r: "PE（東京）の VRF にこの経路を静的ルートで入れてある。" },
        { id: "ce2-arp", l: "ARP", ly: "L2", ip: 4, r: "宛先 10.9.0.80 の MAC アドレスを ARP で調べてから送る。" },
        { id: "ce2-nd", l: "近隣探索", ly: "L3", ip: 6, r: "宛先 2001:db8:a9::80 の MAC アドレスを近隣要請で調べてから送る。" },
      ],
    },
    {
      id: "srv", l: "業務サーバー", full: "本社の業務サーバー", zone: "hq", col: 1, row: 1, icon: "server", t: false,
      v4: "10.9.0.80", v6: "2001:db8:a9::80",
      d: "社内の業務システムを動かすサーバー。支店からは閉域網を通って使う。",
      s: [RFC(791, "IPv4")],
      r: "このシナリオの行き先。支店の PC からの HTTPS を受ける。",
      c: [
        { id: "srv-addr", l: "IPアドレス", full: "IP アドレス（サーバー）", t: "IP アドレス", ly: "L3", v4: "10.9.0.80", v6: "2001:db8:a9::80", r: "送信元 10.1.1.10（2001:db8:a1:1::10）がそのまま見える。途中で NAT はない。" },
        { id: "srv-port", l: "ウェルノウンポート", ly: "L4", v: "TCP 443", r: "HTTPS を 443 番で待つ。" },
        { id: "srv-tls", l: "TLS", ly: "TLS", r: "閉域網は会社ごとに分けるだけで暗号化はしない。中身を守りたいので、社内でも TLS を使う。" },
      ],
    },

    /* ---------------- 比べる ---------------- */
    {
      id: "wan", l: "WANの種類", full: "WAN の種類（比べる用）", zone: "cmp", col: 0, row: 1, icon: "cloud-network", t: "WAN",
      r: "拠点どうしをつなぐ方法はほかにもある。閉域網（IP-VPN）と並べて、何が違うかを見る。",
      c: [
        { id: "wan-mpls", l: "MPLS", ly: "L2", r: "IP-VPN の中身の技術。事業者は1つの網を多くの会社で共用し、VRF とラベルで分ける。", rel: ["pe1-mpls"] },
        {
          id: "wan-leased", l: "専用線", ly: "L2",
          r: "拠点の間の回線を1社で借り切る。帯域も遅延も安定するが、拠点が増えるほど回線の本数と料金が増える。",
          c: [{ id: "wan-p2p", l: "ポイントツーポイント", ly: "L2", r: "専用線は2拠点の1対1。3拠点を全部つなぐには3本要るが、閉域網なら各拠点から PE への1本ずつで済む。" }],
        },
        {
          id: "wan-metro", l: "メトロイーサネット", t: false, ly: "L2",
          d: "通信事業者の網で、拠点どうしをレイヤー 2（イーサネット）のままつなぐ閉域網のサービス。国内では広域イーサネットと呼ぶ。経路の制御は利用者が自分で行う。",
          s: [L2VPN],
          r: "拠点の間が1つの L2 の網になるので、利用者が OSPF などを自由に使える。IP-VPN（L3）では事業者の PE と経路をやり取りする。",
          c: [{ id: "wan-elan", l: "E-Line と E-LAN", t: false, ly: "L2", d: "メトロイーサネットのサービスの形。E-Line は2拠点を1対1、E-LAN は多くの拠点を1つの L2 の網でつなぐ。MEF が定義した呼び方。", s: [{ label: "MEF 6.2「EVC Ethernet Services Definitions」（2014年、E-Line・E-LAN・E-Tree）", href: "https://www.mplify.net/wp-content/uploads/2014/08/MEF-6-2.pdf" }], r: "3拠点をつなぐなら E-LAN、本社と1拠点なら E-Line。" }],
        },
        {
          id: "wan-inetvpn", l: "インターネットVPN", ly: "L3",
          r: "安い光回線とインターネットで拠点をつなぎ、暗号化して守る。品質は保証されない。",
          c: [
            { id: "wan-ipsec", l: "IPsec", ly: "L3", r: "インターネット VPN は暗号化が必須。閉域網は網を分けるだけで、暗号化はしない。" },
            { id: "wan-overlay", l: "オーバーレイネットワーク", ly: "L3", r: "インターネットの上に暗号化したトンネルで社内網を重ねる。閉域網は事業者の網そのものを VRF で分けるので、トンネルの考え方が違う。" },
            { id: "wan-be", l: "ベストエフォート", ly: "L2", r: "インターネットは混むと遅くなる。帯域も遅延も約束されない。" },
          ],
        },
        {
          id: "wan-ipvpn", l: "IP-VPN", ly: "L3",
          r: "このシナリオの閉域網。インターネットを通らず、事業者の網の中で会社ごとに分けて運ぶ。",
          c: [
            { id: "wan-bw", l: "帯域保証", ly: "L2", r: "契約によっては、混んでいても決めた帯域が出る。品質のクラスも選べる。" },
            { id: "wan-sla", l: "SLA", ly: "L2", v: "例：稼働率・遅延の目標", r: "事業者が稼働率や遅延の目標を約束し、守れなければ料金を返す、などを決めた文書。" },
          ],
        },
        { id: "wan-sdwan", l: "SD-WAN", ly: "L7", r: "閉域網とインターネット VPN を組み合わせ、アプリごとに道を選ぶ（sdwan.mjs）。閉域網そのものは置き換えではなく、選べる道の1つになる。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "ce1"], ["ce1", "pe1"], ["ceb", "pe1"], ["pe1", "p1"], ["p1", "p2"], ["p2", "pe2"],
    ["pe1", "rr"], ["rr", "pe2"], ["pe2", "ce2"], ["ce2", "srv"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { t: "事業者の網をつなぐ。PE と P のリンクが上がり、網の中の OSPF で各ルーターのループバック（PE（東京）は 198.51.100.3）への道が決まる。A 社・B 社の経路はここには入らない。", path: ["pe1", "p1", "p2", "pe2"], on: ["p1-igp", "p1-loop", "p1-cp", "p1-novpn"] },
    /* 1 */ { t: "LDP を有効にしたリンクで、各ルーターが UDP 646 番で 224.0.0.2 へ Hello を送り、隣を見つける。見つけた隣とは TCP 646 番でセッションを張る。", path: ["pe1", "p1", "pe1"], on: ["p1-ldp", "p1-hello", "p1-session", "p1-ldpid"] },
    /* 2 */ { t: "LDP でラベルを配る。PE（東京）は自分宛てに Implicit NULL（3）、P（東京）は 2003、P（福岡）は 1003 を上流へ知らせる。それぞれが LIB と LFIB を作り、那覇から東京への LSP ができる。", path: ["pe2", "p2", "p1", "pe1"], pk: [
      { seg: ["pe2", "p2"], sip: "198.51.100.3", dip: "198.51.100.4", dport: "646", "FEC": "198.51.100.3/32", "ラベル": "3（Implicit NULL）", note: "東京の PE は「自分宛てはラベルを外して渡して」と頼む（PHP）。" },
      { seg: ["p2", "p1"], sip: "198.51.100.4", dip: "198.51.100.2", dport: "646", "FEC": "198.51.100.3/32", "ラベル": "2003", note: "LDP のメッセージは隣どうしのセッションで区間ごとに送る。ラベルの値は送り主が自分で決める。" },
      { seg: ["p1", "pe1"], sip: "198.51.100.2", dip: "198.51.100.1", dport: "646", "FEC": "198.51.100.3/32", "ラベル": "1003" },
    ], on: ["p1-lib", "p1-lfib", "p1-labelspace", "p1-lsp", "p2-impnull", "p2-php", "pe1-fec"] },
    /* 3 */ { t: "A 社の支店の CE と那覇の PE が、VRF CORP-A の中で eBGP を張る。CE は支店の 10.1.1.0/24（2001:db8:a1:1::/64）を広告し、PE は着いたインタフェースで決まる CORP-A の表に入れる。B 社の同じ 10.1.1.0/24 は CORP-B に入る。", path: ["ce1", "pe1"], on: ["ce1-role", "ce1-pece", "ce1-ebgp", "ce1-asn", "ce1-bfd", "pe1-ebgppeer", "pe1-ifbind", "ceb-overlap", "ceb-vrfb"] },
    /* 4 */ { t: "東京の PE は、本社の LAN 10.9.0.0/24（2001:db8:a9::/64）を VRF の静的ルートで知り、MP-BGP へ再配布する。VPN ラベル 3009（IPv6 は 6009）を割り当て、RD 64500:109 と RT 64500:100 を付ける。", path: ["ce2", "pe2"], on: ["pe2-static", "pe2-vrf", "pe2-redist", "pe2-alloc", "pe2-rdunique", "ce2-lan"] },
    /* 5 */ { ip: 4, t: "PE（東京）が VPNv4 の経路を MP-BGP でルートリフレクターへ送り、RR が那覇の PE へ反射する。ネクストホップは PE（東京）のまま。P ルーターはこの BGP に入らない。", path: ["pe2", "rr", "pe1"], pk: [
      { seg: ["pe2", "rr"], sip: "198.51.100.3", dip: "198.51.100.10", dport: "179", "経路": "64500:109:10.9.0.0/24", "RT": "64500:100", "VPN ラベル": "3009", "ネクストホップ": "198.51.100.3" },
      { seg: ["rr", "pe1"], sip: "198.51.100.10", dip: "198.51.100.1", dport: "179", "経路": "64500:109:10.9.0.0/24", "RT": "64500:100", "VPN ラベル": "3009", "ネクストホップ": "198.51.100.3", note: "RR は経路を反射するだけ。RD・RT・ラベル・ネクストホップは変えない。" },
    ], on: ["pe1-mpbgp", "pe1-afi", "pe1-vpnv4", "pe1-extcomm", "pe1-vpnlabel", "rr-ibgp", "rr-reflect", "rr-nh", "rr-sendcomm"] },
    /* 6 */ { ip: 6, t: "PE（東京）が VPNv6 の経路を同じ IPv4 の BGP のセッションで送る。ネクストホップは IPv4 射影アドレス ::ffff:198.51.100.3 で、網の中は IPv4 のまま（6VPE）。", path: ["pe2", "rr", "pe1"], pk: [
      { seg: ["pe2", "rr"], sip: "198.51.100.3", dip: "198.51.100.10", dport: "179", "経路": "64500:109:2001:db8:a9::/64", "RT": "64500:100", "VPN ラベル": "6009", "ネクストホップ": "::ffff:198.51.100.3", note: "IPv6 の経路も IPv4 の BGP のセッションで運ぶ（AFI 2／SAFI 128）。" },
      { seg: ["rr", "pe1"], sip: "198.51.100.10", dip: "198.51.100.1", dport: "179", "経路": "64500:109:2001:db8:a9::/64", "RT": "64500:100", "VPN ラベル": "6009", "ネクストホップ": "::ffff:198.51.100.3" },
    ], on: ["pe2-6vpe", "pe2-mapped", "pe2-v4core", "pe1-vpnv6", "pe1-afi", "pe1-vpnlabel", "rr-reflect"] },
    /* 7 */ { t: "那覇の PE は RT 64500:100 を import に持つ CORP-A にだけ経路を取り込み、CE へ eBGP で渡す。CORP-B には入らないので、B 社には A 社の本社が見えない。", path: ["pe1", "ce1"], on: ["pe1-rt", "pe1-import", "pe1-vrftable", "pe1-vrflite", "pe1-rd", "ce1-rtable", "ce1-nexthop", "ce1-ad", "ceb-rtb"] },
    /* 8 */ { t: "設計の話：A 社は全拠点が同じ RT を出して取り込むフルメッシュ。RT を Hub と Spoke に分ければ、支店どうしは必ず本社を通る形にもできる。", path: ["pe2", "rr", "pe1"], on: ["pe2-topo", "pe2-fullmesh", "pe2-hubspoke", "pe1-import"] },
    /* 9 */ { ip: 4, t: "支店の PC がブラウザで業務システム（10.9.0.80）を開く。宛先は LAN の外なので、デフォルトゲートウェイの CE へ TCP の SYN を送る。", path: ["pc", "ce1"], on: ["pc-https", "pc-tcp", "pc-addr", "pc-private", "pc-gw", "pc-encap", "pc-ip4hdr", "pc-ds"] },
    /* 10 */ { ip: 6, t: "支店の PC がブラウザで業務システム（2001:db8:a9::80）を開く。宛先は /64 の外なので、デフォルトゲートウェイの CE へ TCP の SYN を送る。", path: ["pc", "ce1"], on: ["pc-https", "pc-tcp", "pc-addr", "pc-gua", "pc-gw", "pc-encap", "pc-ip6hdr", "pc-ds"] },
    /* 11 */ { t: "CE が業務の通信と見分けて DSCP AF31 を書き込み、契約の 100Mbit/s にシェーピングして、eBGP で教わった経路で PE へ送る。", path: ["ce1", "pe1"], pk: [
      { seg: ["pc", "ce1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["10.1.1.10", "2001:db8:a1:1::10"], dip: ["10.9.0.80", "2001:db8:a9::80"], ttl: "64", sport: "50000", dport: "443", "DSCP": "0" },
      { seg: ["ce1", "pe1"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:11", sip: ["10.1.1.10", "2001:db8:a1:1::10"], dip: ["10.9.0.80", "2001:db8:a9::80"], ttl: "63", sport: "50000", dport: "443", "DSCP": "26（AF31）", note: "CE が DSCP を書き込む。ルーターを越えたので MAC が付け替わり、TTL が1減る。" },
    ], on: ["ce1-qos", "ce1-marking", "ce1-diffserv", "ce1-cbwfq", "ce1-llq", "ce1-shaping", "ce1-rtable"] },
    /* 12 */ { t: "那覇の PE は着いたインタフェースで CORP-A と決め、その表で宛先を引く。答えはネクストホップ 198.51.100.3・VPN ラベル 3009（IPv6 は 6009）。198.51.100.3 への外側のラベル 1003 と合わせて2枚を付け、TC と TTL を写して福岡へ送る。", path: ["pe1", "p1"], pk: [
      { seg: ["ce1", "pe1"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:11", sip: ["10.1.1.10", "2001:db8:a1:1::10"], dip: ["10.9.0.80", "2001:db8:a9::80"], ttl: "63", "DSCP": "26（AF31）" },
      { seg: ["pe1", "p1"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:21", "タイプ": "0x8847", "外側のラベル": "1003", "内側のラベル": ["3009", "6009"], "TC": "3", "ラベルの TTL": "62", sip: ["10.1.1.10", "2001:db8:a1:1::10"], dip: ["10.9.0.80", "2001:db8:a9::80"], ttl: "62", "DSCP": "26（AF31）", note: "ラベル2枚（8 バイト）が IP の前に入り、タイプが 0x8847 になる。PE は IP の TTL を1減らしてラベルに写す。" },
    ], on: ["pe1-ifbind", "pe1-lookup", "pe1-push", "pe1-stack", "pe1-outer", "pe1-nhlabel", "pe1-inner", "pe1-shim", "pe1-ethertype", "pe1-tc", "pe1-elsp", "pe1-ttlprop", "pe1-fib"] },
    /* 13 */ { t: "福岡の P は外側のラベル 1003 だけを LFIB で引き、2003 に替えて東京の P へ送る。内側のラベルと IP のパケットには触らない。", path: ["p1", "p2"], pk: [
      { seg: ["pe1", "p1"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:21", "外側のラベル": "1003", "内側のラベル": ["3009", "6009"], "TC": "3", "ラベルの TTL": "62", ttl: "62" },
      { seg: ["p1", "p2"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:31", "外側のラベル": "2003", "内側のラベル": ["3009", "6009"], "TC": "3", "ラベルの TTL": "61", ttl: "62", note: "外側のラベルの値とラベルの TTL だけが変わる。IP の TTL は網の中では減らない。" },
    ], on: ["p1-lsr", "p1-swap", "p1-lfib", "p1-dp", "p1-ttl", "p1-novpn"] },
    /* 14 */ { t: "東京の P は PE（東京）の1つ手前なので、外側の 2003 を外して（PHP）、内側の VPN ラベルだけを付けて渡す。", path: ["p2", "pe2"], pk: [
      { seg: ["p1", "p2"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:31", "外側のラベル": "2003", "内側のラベル": ["3009", "6009"], "TC": "3", "ラベルの TTL": "61", ttl: "62" },
      { seg: ["p2", "pe2"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:41", "外側のラベル": "なし（PHP で外した）", "内側のラベル": ["3009", "6009"], "TC": "3", "ラベルの TTL": "60", ttl: "62", note: "東京の PE が LDP で Implicit NULL を配ったので、ここで外側が外れる。" },
    ], on: ["p2-pop", "p2-php", "p2-impnull"] },
    /* 15 */ { t: "東京の PE は VPN ラベルで A 社の CORP-A と分かり、ラベルを外して IP に戻す。CORP-A の静的ルートで本社の CE へ送り、CE がサーバーへ届ける。", path: ["pe2", "ce2", "srv"], pk: [
      { seg: ["pe2", "ce2"], dmac: "00:00:5E:00:53:52", smac: "00:00:5E:00:53:51", sip: ["10.1.1.10", "2001:db8:a1:1::10"], dip: ["10.9.0.80", "2001:db8:a9::80"], ttl: "59", sport: "50000", dport: "443", "DSCP": "26（AF31）", note: "ラベルがなくなり、ふつうの IP のパケットに戻る。ラベルの TTL から1減らした値が IP の TTL になる。" },
      { seg: ["ce2", "srv"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:61", sip: ["10.1.1.10", "2001:db8:a1:1::10"], dip: ["10.9.0.80", "2001:db8:a9::80"], ttl: "58", sport: "50000", dport: "443", "DSCP": "26（AF31）" },
    ], on: ["pe2-vpnpop", "pe2-alloc", "pe2-vrf", "pe2-static", "ce2-lan", "srv-addr", "srv-port"] },
    /* 16 */ { ip: 4, t: "サーバーが SYN/ACK を返す。CE はデフォルトルートで PE へ、PE（東京）は CORP-A で 10.1.1.10 を引き、PE（那覇）が付けた VPN ラベル 3001 と那覇行きの外側のラベルを付けて送る。帰りは別の LSP。", path: ["srv", "ce2", "pe2", "p2", "p1", "pe1", "ce1", "pc"], on: ["ce2-arp", "ce2-default", "p1-lsp", "pe1-inner", "pe1-stack", "pc-addr"] },
    /* 17 */ { ip: 6, t: "サーバーが SYN/ACK を返す。帰りも 6VPE で、PE（東京）は VPN ラベル 6001 と那覇の PE（::ffff:198.51.100.1）行きの外側のラベルを付けて送る。", path: ["srv", "ce2", "pe2", "p2", "p1", "pe1", "ce1", "pc"], on: ["ce2-nd", "ce2-default", "p1-lsp", "pe2-6vpe", "pe2-mapped", "pc-gua"] },
    /* 18 */ { t: "TCP の接続ができ、TLS で暗号化した HTTP で業務システムの画面が出る。閉域網は会社ごとに分けるだけで暗号化はしないので、TLS で中身を守る。", path: ["pc", "ce1", "pe1", "p1", "p2", "pe2", "ce2", "srv"], on: ["pc-https", "srv-tls", "pe1-mplsvpn", "pe1-overlapok"] },
    /* 19 */ { t: "PC から traceroute を打つと、TTL をコピーしているので P（福岡）・P（東京）も途中のルーターとして見える。事業者がコピーを止めていれば、網の中は1ホップに見える。", path: ["pc", "ce1", "pe1", "p1", "p2", "pe2", "ce2", "srv"], on: ["p1-traceroute", "pe1-ttlprop", "p1-ttl"] },
    /* 20 */ { t: "比べると：専用線は2拠点を1社で借り切る。メトロイーサネットは L2 のままつなぎ、経路は自社で決める。インターネット VPN は安いが品質は保証されず、IPsec の暗号化が要る。IP-VPN は L3 で、事業者の PE と経路をやり取りし、品質のクラスと帯域を選べる。", path: ["wan"], on: ["wan-mpls", "wan-leased", "wan-p2p", "wan-metro", "wan-elan", "wan-inetvpn", "wan-ipsec", "wan-overlay", "wan-be", "wan-ipvpn", "wan-bw", "wan-sla", "wan-sdwan"] },
  ],

  faults: [
    {
      id: "ldp-down", l: "P（福岡）で LDP を有効にし忘れ、外側のラベルが付かない",
      after: 1,
      at: "p1",
      steps: [
        { t: "回線の入れ替え工事のあと、P（福岡）の那覇向きのインタフェースで MPLS（LDP）を有効にし忘れた。OSPF は上がるが、LDP の Hello に返事がなく、那覇の PE は 198.51.100.3 への外側のラベルをもらえない。", path: ["pe1", "p1"], on: ["p1-ldp", "p1-hello", "p1-session", "p1-igp"] },
        { t: "MP-BGP は IP で届くので、A 社の経路は RR を通って那覇の PE に入り、支店の CE の表にも本社の経路が出る。経路だけを見ると正常に見える。", path: ["pe2", "rr", "pe1", "ce1"], on: ["pe1-mpbgp", "rr-reflect", "ce1-rtable"] },
        { t: "PC が SYN を送ると、那覇の PE は外側のラベルなしで、内側の VPN ラベル 3009 だけを付けて福岡へ送る。P（福岡）は 3009 という値を LFIB に持っていないので捨てる。", path: ["pc", "ce1", "pe1", "p1"], on: ["pe1-stack", "pe1-outer", "pe1-inner", "p1-lfib"] },
        { t: "支店の PC のブラウザは読み込み中のまま止まり、しばらくして「接続がタイムアウトしました」と出る。CE からの ping も本社に届かない。", path: ["pc"], on: ["pc-https", "pc-ping"] },
      ],
      check: "PE と P で show mpls ldp neighbor を見て隣がいるか、show mpls forwarding-table で 198.51.100.3/32 の外側のラベルが No Label になっていないかを確かめる。traceroute vrf CORP-A 10.9.0.80 で止まる場所も見る。",
    },
    {
      id: "rt-mismatch", l: "RT の設定違いで本社の経路が VRF に入らない",
      after: 4,
      at: "pe2",
      steps: [
        { t: "本社の PE（東京）の VRF の設定で、export の RT を 64500:100 ではなく 64500:10 と打ち間違えた。経路は RT 64500:10 付きで RR へ送られ、RR は那覇の PE へ反射する。", path: ["pe2", "rr", "pe1"], on: ["pe2-vrf", "pe1-rt", "pe1-extcomm", "rr-reflect"] },
        { t: "那覇の PE には 64500:10 を import に持つ VRF がないので、経路をどの VRF にも取り込まない。支店の CE は本社の 10.9.0.0/24（2001:db8:a9::/64）を教わらない。", path: ["pe1", "ce1"], on: ["pe1-import", "pe1-vrftable", "pe2-ping", "ce1-rtable"] },
        { t: "PC が業務システムを開くと、CE には宛先の経路がないので捨てて ICMP の到達不能を返す。ブラウザは「このサイトにアクセスできません」と出す。", path: ["pc", "ce1", "pc"], on: ["pc-https", "pc-gw", "ce1-rtable"] },
      ],
      check: "RR で show bgp vpnv4 unicast all（IPv6 は vpnv6）を見て経路と付いている RT を確かめ、那覇の PE の show ip route vrf CORP-A に 10.9.0.0/24 があるかを見る。両側の VRF の route-target import／export が同じ値かを比べる。",
    },
    {
      id: "core-mtu", l: "網の中の MTU が足りず、大きいパケットだけ落ちる",
      after: 16,
      at: "p1",
      steps: [
        { t: "SYN・SYN/ACK・ClientHello のような小さいパケットは通り、TCP の接続はできる。ところが福岡〜東京の回線を替えたとき、P どうしのリンクの MTU が 1500 のままになっていた。", path: ["pc", "ce1", "pe1", "p1", "p2", "pe2", "ce2", "srv"], on: ["p1-mtu", "pc-mtu", "pc-tcp"] },
        { t: "サーバーが証明書や画面のデータを 1500 バイトいっぱいのパケットで返す。PE（東京）がラベル2枚の 8 バイトを足すと 1508 バイトになり、P（東京）から P（福岡）へのリンクに入らないので捨てられる。", path: ["srv", "ce2", "pe2", "p2", "p1"], on: ["pe1-shim", "p1-mtu", "p1-jumbo"] },
        { t: "知らせの ICMP（IPv6 では Packet Too Big）は網の中で作られ、いったん出口の PE を回って返る。途中で止められたり届かなかったりすると、サーバーは小さくすべきだと分からず、同じ大きさで送り直し続ける。", path: ["p1", "pe1", "p1", "p2", "pe2", "ce2", "srv"], on: ["p1-pmtud", "p1-ptb"] },
        { t: "支店の PC では TLS のハンドシェイクが終わらず、ブラウザは読み込み中のまま止まる。ping のような小さい通信は通るので、気づきにくい。", path: ["pc"], on: ["pc-https", "pc-ping"] },
      ],
      check: "CE から ping 10.9.0.80 size 1500 df-bit（IPv6 は ping 2001:db8:a9::80 size 1500）で大きさを変え、どこから落ちるかを見る。事業者に網の中の mpls mtu を 1508 以上にしてもらう。CE で TCP の MSS を下げるのは一時しのぎ。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    mpls: {
      title: "MPLS のラベル（1枚分、32 ビット）", src: [RFC(3032, "MPLS のラベルスタック"), RFC(5462, "MPLS の TC 欄")],
      fields: [
        ["ラベル", 20, "行き先を表す番号。外側は PE までの道（1003 → 2003）、内側はどの VRF か（3009）。0〜15 は予約。"],
        ["TC", 3, "優先度（QoS）に使う欄。もとは EXP と呼ばれていた。業務の AF31 は 3。"],
        ["S", 1, "スタックの一番下（内側）のラベルなら 1。外側 1003 は 0、内側 3009 は 1。"],
        ["TTL", 8, "IP の TTL と同じく、ルーターを通るたびに1減らし、ループを防ぐ。入口で IP の TTL を写す。"],
      ],
    },
    vpnv4: {
      title: "VPNv4 の経路（MP-BGP の NLRI の1件）", src: [RFC(4364, "BGP/MPLS IP VPN"), RFC(8277, "BGP でラベルを経路に付ける")],
      fields: [
        ["長さ", 8, "後ろのラベル・RD・プレフィックスを合わせたビット数。10.9.0.0/24 なら 24＋64＋24＝112。"],
        ["ラベル", 20, "VPN ラベル 3009。出口の PE（東京）が決めた値。"],
        ["（TC の位置）", 3, "経路の広告ではふつう 0。"],
        ["S", 1, "最後のラベルなら 1。"],
        ["RD のタイプ", 16, "0 なら「2 バイトの AS 番号＋4 バイトの番号」の形。"],
        ["RD の管理者", 16, "AS 番号 64500。"],
        ["RD の割り当て番号", 32, "109（東京の PE の CORP-A）。"],
        ["IPv4 プレフィックス", 0, "10.9.0.0/24 なら先頭の 24 ビットだけを入れる。RD と合わせて 12 バイトの VPNv4 アドレスになる。"],
      ],
    },
    eth: {
      title: "Ethernet II フレーム（ラベル付き）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }, RFC(3032, "MPLS のラベルスタック")],
      fields: [
        ["宛先MACアドレス", 48, "次のルーターの MAC アドレス。P（福岡）なら 00:00:5E:00:53:22。"],
        ["送信元MACアドレス", 48, "送ったルーターの MAC アドレス。区間ごとに付け替わる。"],
        ["タイプ", 16, "ラベル付きなら 0x8847。PE から CE へは IPv4 0x0800、IPv6 0x86DD に戻る。"],
        ["ラベル（外側）", 32, "1003 など。S＝0。"],
        ["ラベル（内側）", 32, "3009 など。S＝1。"],
        ["データ", 0, "利用者の IP パケット。網の中では書き換えない。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "CE が DSCP 26（AF31）を書き込む。網の中では TC に写される。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。網の中ではラベルの TTL が代わりに減る。"],
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "10.1.1.10（B 社にも同じアドレスがあるが、VRF で分かれる）。"], ["宛先IPアドレス", 32, "10.9.0.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。CE が AF31 を書き込む。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。網の中ではラベルの TTL が代わりに減る。"],
        ["送信元IPアドレス", 128, "2001:db8:a1:1::10。"], ["宛先IPアドレス", 128, "2001:db8:a9::80。"],
      ],
    },
  },
};
