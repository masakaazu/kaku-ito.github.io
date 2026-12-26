/*
  シナリオ93：那覇の支店の回線が毎日昼に詰まり、ルーターの NetFlow で調べると、誰が何の通信で帯域を使っているかが分かる

  書き方（build.mjs が common/netmap/netflow.json に変える）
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

  例の値は説明用に予約されたもの（RFC 5737 の 198.51.100.0/24・203.0.113.0/24、RFC 3849 の 2001:db8::/32、
  RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.com）と、私設の 10.0.0.0/8 を使う。
  支店と本社は通信事業者の閉域網（IP-VPN）でつながり、クラウドへは本社の境界ルーターからインターネットへ出る
  （IPv4 はそこで NAPT、IPv6 は変換なし）。フローの記録の書き出しは社内の管理用の IPv4 で送る。
  機器の名前・場所・アドレス・通信量は仮の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const FNF = { label: "Cisco「Flexible NetFlow の設定（Cisco IOS XE 17、Catalyst 9000）」", href: "https://www.cisco.com/c/ja_jp/td/docs/switches/lan/c9000/fnf-avc/flexible-netflow-configuration-guide.html" };
const FNF15 = { label: "Cisco「Flexible NetFlow Configuration Guide, Cisco IOS Release 15S」", href: "https://www.cisco.com/en/US/docs/ios-xml/ios/fnetflow/configuration/15-s/fnf-15-s-book.html" };
const V5FMT = { label: "Cisco「NetFlow Export Datagram Format」（Version 5 のヘッダーと記録）", href: "https://www.cisco.com/en/US/docs/net_mgmt/netflow_collection_engine/3.6/user/guide/format.html" };
const PORTS = { label: "IANA「Service Name and Transport Protocol Port Number Registry」（4739 ipfix・6343 sflow。2055 は NetFlow の割り当てではない）", href: "https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml" };
const NBARPD = { label: "Cisco「Enabling Protocol Discovery」（QoS: NBAR Configuration Guide）", href: "https://www.cisco.com/en/US/docs/ios-xml/ios/qos_nbar/configuration/15-2mt/nbar-protocl-discvry.html" };
const NBARXE = { label: "Cisco「Classifying Network Traffic Using NBAR in Cisco IOS XE Software」", href: "https://www.cisco.com/en/US/docs/ios-xml/ios/qos_nbar/configuration/xe-3s/Classifying_Network_Traffic_Using_NBAR_in_Cisco_IOS_XE_Software.html" };
const IPFIXIE = { label: "IANA「IP Flow Information Export (IPFIX) Entities」（情報要素の番号）", href: "https://www.iana.org/assignments/ipfix/ipfix.xhtml" };

export default {
  id: "netflow",
  order: 93,
  title: "那覇の支店の回線が毎日昼に詰まり、ルーターの NetFlow で調べると、誰が何の通信で帯域を使っているかが分かる",
  lead: "SNMP の使用率のグラフでは「昼に 97%」までしか分からない。支店のルーターに Flexible NetFlow を設定し、フローの記録を東京のコレクターへ IPFIX で書き出すと、支店の PC から東京のクラウドへの大きな同期が犯人だと分かる。ベースラインと比べ、同期の時刻の変更と QoS の帯域制御を決めるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "blan", label: "那覇支店の社内LAN", place: "naha", line: 0 },
    { id: "bedge", label: "支店の出口", place: "naha", line: 0 },
    { id: "carrier", label: "通信事業者の閉域網（IP-VPN）", place: "tokyo", line: 0 },
    { id: "hqedge", label: "本社の境界", place: "tokyo", line: 0 },
    { id: "cloud", label: "クラウド（東京リージョン）", place: "tokyo", line: 0 },
    { id: "noc", label: "本社の運用センター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（支店は那覇、本社の運用センターとクラウドは東京・大手町あたり） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "支店（フローを書き出すルーター）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "運用センターのコレクターとクラウド", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。閉域網の回線も物理的には同じような道を通る
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["rt", "vpn"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(3954, "Cisco NetFlow Services Export Version 9"), RFC(7011, "IPFIX のプロトコル"), RFC(7012, "IPFIX の情報モデル"),
    RFC(5101, "IPFIX のプロトコル（旧版、RFC 7011 で置き換え）"), RFC(3176, "InMon の sFlow"), RFC(6235, "IP フローの匿名化"),
    RFC(7014, "IPFIX のフローの選別"), RFC(2863, "IF-MIB（ifHCOutOctets）"), RFC(3416, "SNMP の操作"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(6437, "IPv6 のフローラベル"), RFC(768, "UDP"), RFC(9293, "TCP"),
    RFC(3022, "NAPT"), RFC(6066, "TLS の拡張（SNI）"), RFC(2474, "DS フィールド"),
    FNF, FNF15, V5FMT, NBARPD, NBARXE, PORTS, IPFIXIE,
  ],
  devices: [
    /* ---------------- 那覇支店の社内LAN ---------------- */
    {
      id: "pc", l: "PC", full: "支店の PC（同期ソフトが動く）", zone: "blan", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "10.30.1.25", v6: "2001:db8:30:1::25",
      d: "利用者が使うパソコン。ここでは設計図や写真のフォルダーを、クラウドのストレージと同期するソフトが動いている。",
      s: [RFC(9293, "TCP")],
      r: "このシナリオで帯域を使っている本人。毎日昼に大きなファイルの差分を東京のクラウドへ上げる。本人は回線を詰まらせているとは気づいていない。",
      c: [
        {
          id: "pc-sync", l: "同期ソフト", full: "クラウドストレージの同期ソフト", t: false, ly: "L7",
          d: "PC のフォルダーとクラウドのストレージの中身を同じに保つソフト。変わったファイルを見つけて、HTTPS で上げ下げする。",
          s: [RFC(9110, "HTTP の意味")],
          r: "先月入れ替えた新しい版から、昼休みにまとめて同期する設定が初期値になっていた。",
          rel: ["cl-https"],
          c: [
            { id: "pc-https", l: "HTTPS", ly: "TLS", v: "TCP 443（sync.example.com）", r: "中身は TLS で暗号化される。途中のルーターから見えるのは、IP アドレス・ポート番号と、TLS の最初に平文で流れる SNI くらい。", rel: ["rt-sni"] },
            { id: "pc-sched", l: "同期の予定", t: false, ly: "L7", v: "毎日 12:00 から", d: "同期ソフトが、変わったファイルをいつまとめて送るかを決めた設定。", s: [RFC(9110, "HTTP の意味")], r: "支店の全員の PC で同じ時刻に始まるので、昼に通信が重なる。", rel: ["ops-resched"] },
            { id: "pc-bulk", l: "大きなファイル", t: false, ly: "L7", v: "1日 約 20 GB", d: "設計図・写真・動画のような、1つが数百 MB〜数 GB になるファイル。上げると長い時間、回線を使い続ける。", s: [RFC(9293, "TCP")], r: "1本の TCP の接続で数十分も送り続けるので、フローの記録では「長く続く大きなフロー」として出る。", rel: ["rt-active"] },
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "51000 → 443", r: "PC 側は OS が選んだ番号、クラウド側は HTTPS の 443 番。フローのキーの一部になる。", rel: ["rt-k-tuple"] },
          ],
        },
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.30.1.25", v6: "2001:db8:30:1::25",
          r: "フローの記録の送信元に入る。支店のルーターで記録するので、本社で NAPT される前の PC 自身のアドレスが残る。",
          rel: ["hqrt-napt"],
          c: [
            { id: "pc-v4", l: "プライベート IP アドレス", ly: "L3", ip: 4, v: "10.30.1.25", r: "社内だけで使うアドレス。インターネットへ出るときは本社の境界ルーターで置き換わるが、支店の記録ではこのまま見える。", c: [{ id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く 20 バイト以上の欄。送信元・宛先のアドレス・プロトコル・ToS などが入る。", s: [RFC(791, "IPv4")], r: "フローのキーになる欄（アドレス・プロトコル・ToS）は、ここから読む。", c: [{ id: "hdr-ip4", hdr: "ip4" }] }] },
            {
              id: "pc-v6", l: "IPv6", ly: "L3", ip: 6, v: "2001:db8:30:1::25",
              r: "IPv6 では NAPT がなく、端から端までこのアドレスのまま。フローの記録も 128 ビットのアドレスで残る。",
              c: [
                { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く 40 バイト固定の欄。送信元・宛先のアドレス・次ヘッダー・トラフィッククラス・フローラベルなどが入る。", s: [RFC(8200, "IPv6")], r: "IPv6 のフローのキーは、ここのアドレス・次ヘッダー・トラフィッククラスから読む。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
                { id: "pc-flowlabel", l: "Flow Label", ly: "L3", ip: 6, v: "0x5a3c1", r: "OS が接続ごとに付ける印。NetFlow のキーにも足せるが、ふつうは5つの値で十分なので collect（数えるだけ）にすることが多い。", rel: ["rt-v6match"] },
              ],
            },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "同期のデータは TCP で送る。回線が詰まると遅延が増え、ほかの TCP の通信も遅くなる。",
          c: [
            { id: "pc-window", l: "ウィンドウ制御", ly: "L4", r: "空いていれば送る量をどんどん増やすので、1本の大きな同期だけで回線をほぼ使い切れる。" },
            { id: "pc-ack", l: "ACK", ly: "L4", r: "クラウドから PC へ戻る確認応答。行きとは逆向きなので、フローの記録では別のフローになる。", rel: ["rt-dir"] },
            { id: "pc-mss", l: "MSS", ly: "L4", v: "1360 バイト（例）", r: "1つのパケットの大きさの上限。上りのフローの記録では、バイト数÷パケット数がこれに近くなる。" },
          ],
        },
        { id: "pc-dns", l: "DNS", ly: "L7", v: "sync.example.com", r: "同期の前にクラウドの名前を引く。小さく短い通信なので、フローの記録では数百バイトの UDP 53 番のフローになる。" },
      ],
    },
    {
      id: "sw", l: "支店スイッチ", full: "支店のアクセススイッチ", zone: "blan", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "支店の PC をルーターにつなぐ。このシナリオではフローを記録しない（記録はルーターでまとめて取る）。",
      c: [
        { id: "sw-table", l: "MACアドレステーブル", t: "MAC アドレステーブル", ly: "L2", r: "PC の MAC アドレスを覚えて、ルーター宛てのフレームを上りのポートにだけ出す。" },
        { id: "sw-vlan", l: "VLAN", ly: "L2", v: "VLAN 10（業務 PC）", r: "PC は業務用の VLAN にいる。ルーターではこの VLAN の入口のインターフェイスが、フローの入力インターフェイスとして記録される。", rel: ["rt-k-in"] },
        { id: "sw-uplink", l: "上りのポート", t: false, ly: "L2", v: "1 Gbps", d: "スイッチからルーターなど上位の機器へつなぐポート。アップリンク。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "LAN の中は 1 Gbps あるので詰まらない。詰まるのはその先の 100 Mbps の WAN の回線。", rel: ["rt-wan"] },
      ],
    },

    /* ---------------- 支店の出口 ---------------- */
    {
      id: "rt", l: "支店ルーター", full: "支店のルーター（naha-rt01、フローの Exporter）", zone: "bedge", col: 0, row: 1, icon: "router", t: "ルーター", tc: ["ccna"],
      v4: "10.30.1.1（LAN）・10.255.30.2（WAN）", v6: "2001:db8:30:1::1（LAN）・2001:db8:ff:30::2（WAN）",
      r: "このシナリオの主役。通ったパケットをフローごとに数えてキャッシュに持ち、記録を東京のコレクターへ書き出す。SNMP の値を答え、最後は QoS で同期を抑える場所にもなる。",
      c: [
        {
          id: "rt-fnf", l: "Flexible NetFlow", ly: "L3",
          r: "flow record（何をキーにし何を数えるか）・flow exporter（どこへどの形で送るか）・flow monitor（キャッシュとインターフェイス）の3つを組み合わせて設定する。",
          rel: ["col-recv"],
          c: [
            {
              id: "rt-flow", l: "フロー", ly: "L3",
              r: "キーの値がすべて同じパケットのまとまり。PC 10.30.1.25:51000 からクラウド 198.51.100.20:443 への TCP が1つのフローになる。",
              rel: ["rt-key"],
              c: [
                { id: "rt-dir", l: "行きと帰りは別のフロー", t: false, ly: "L3", d: "フローは一方向のパケットのまとまりなので、PC からサーバーへの向きと、サーバーから PC への向きは別のフローとして数える。", s: [RFC(7011, "IPFIX のプロトコル")], r: "上りの同期データ（大きい）と、下りの ACK（小さい）が別の行になり、どちら向きに帯域を使っているかが分かる。", rel: ["pc-ack"] },
                {
                  id: "rt-v6flow", l: "IPv6 のフロー", t: false, ly: "L3", ip: 6,
                  d: "IPv6 のパケットのフロー。IPv4 とは別の flow record（match ipv6 …）と、インターフェイスへの ipv6 flow monitor で記録する。",
                  s: [FNF],
                  r: "IPv4 の monitor だけでは IPv6 の通信は記録されない。IPv6 用の record と monitor を別に付ける。",
                  c: [{ id: "rt-v6match", l: "match ipv6", t: false, ly: "L3", ip: 6, v: "match ipv6 source address／destination address", d: "Flexible NetFlow の flow record で、IPv6 の送信元・宛先アドレスやトラフィッククラスをキーにする指定。", s: [FNF], r: "128 ビットのアドレスをキーにするので、記録1件は IPv4 より大きくなる。" }],
                },
              ],
            },
            {
              id: "rt-record", l: "flow record", ly: "L3", v: "flow record REC-NAHA",
              r: "どの欄をキー（match）にし、どの値を数える（collect）かを決める。",
              c: [
                {
                  id: "rt-key", l: "フローのキー（match）", t: false, ly: "L3",
                  d: "フローを見分けるのに使う欄。キーの値が1つでも違うパケットは別のフローとして数える。",
                  s: [FNF, RFC(7011, "IPFIX のプロトコル")],
                  r: "古典的な NetFlow と同じ7つ（送信元・宛先の IP とポート、プロトコル、ToS、入力インターフェイス）をキーにする。",
                  c: [
                    { id: "rt-k-tuple", l: "5 タプル", ly: "L4", v4: "10.30.1.25:51000 → 198.51.100.20:443／TCP", v6: "[2001:db8:30:1::25]:51000 → [2001:db8:cd::20]:443／TCP", r: "送信元・宛先の IP とポート、プロトコルの5つ。これで「誰が・どこへ・何の通信で」が分かる。" },
                    { id: "rt-k-tos", l: "ToS バイト", ly: "L3", ip: 4, v: "0x00（DSCP 0）", r: "同じ相手でも印が違えば別のフロー。QoS の印がきちんと付いているかも記録から分かる。" },
                    { id: "rt-k-tc", l: "トラフィッククラス", ly: "L3", ip: 6, v: "0x00", r: "IPv6 で ToS にあたる欄。IPv6 の record ではこれをキーにする。" },
                    { id: "rt-k-in", l: "入力インターフェイス", t: false, ly: "L3", v: "Gi0/0/1（LAN 側）", d: "パケットが機器に入ってきたインターフェイス。IPFIX では ingressInterface（情報要素 10）で、ifIndex の番号で表す。", s: [IPFIXIE], r: "上りの同期は LAN 側、戻りの ACK は WAN 側から入るので、向きもここで分かる。", rel: ["sw-vlan"] },
                  ],
                },
                {
                  id: "rt-collect", l: "数える値（collect）", t: false, ly: "L3",
                  d: "フローを見分けるのには使わず、フローごとに数えたり記録したりする値。値が変わっても新しいフローにはならない。",
                  s: [FNF],
                  r: "バイト数・パケット数・最初と最後の時刻を数える。これで「どれだけ」と「いつ」が分かる。",
                  c: [
                    { id: "rt-bytes", l: "バイト数とパケット数", t: false, ly: "L3", v: "collect counter bytes long", d: "フローに属するパケットの合計のバイト数と個数。IPFIX では octetDeltaCount（1）・packetDeltaCount（2）。", s: [IPFIXIE], r: "1分あたりのバイト数×8÷60 で bps になる。トップトーカーの順位はこの値で決まる。" },
                    { id: "rt-time", l: "最初と最後の時刻", t: false, ly: "L3", v: "collect timestamp absolute first／last", d: "フローの最初のパケットと最後のパケットを見た時刻。IPFIX では flowStartMilliseconds（152）・flowEndMilliseconds（153）。", s: [IPFIXIE], r: "いつからいつまで続いたかが分かり、昼の 12:00〜12:50 に重なっていることを示せる。" },
                  ],
                },
                { id: "rt-predef", l: "定義済みのレコード", t: false, ly: "L3", v: "record netflow ipv4 original-input", d: "Cisco があらかじめ用意した flow record。古典的な NetFlow と同じキーと数える値を、自分で書かずに使える。", s: [FNF15], r: "まずはこれで始めてもよい。アプリ名を足したいので、ここでは自分で record を書く。" },
              ],
            },
            {
              id: "rt-exporter", l: "flow exporter", ly: "L3", v: "flow exporter EXP-TKY",
              r: "フローの記録をどこへ、どの形で、どのポートで送るかを決める。宛先は1つの exporter に1つ。",
              c: [
                { id: "rt-dest", l: "送り先", t: false, ly: "L3", v: "destination 10.10.50.30", d: "flow exporter で、フローの記録を受け取るコレクターのアドレスを決める設定。", s: [FNF], r: "東京の運用センターのコレクター。IPv6 のフローの記録も、この管理用の IPv4 のアドレスへ送る。", rel: ["col"] },
                {
                  id: "rt-proto", l: "書き出しの形", t: false, ly: "L7", v: "export-protocol ipfix",
                  d: "フローの記録をどの形式で送るか。Cisco の Flexible NetFlow では netflow-v9 か ipfix を選び、書かなければ v9 になる。",
                  s: [FNF],
                  r: "標準の IPFIX を選ぶ。コレクターの製品を替えても読める。",
                  c: [
                    { id: "rt-v5", l: "NetFlow v5", t: false, ly: "L7", d: "欄の並びが決まった固定の形の NetFlow。ヘッダー 24 バイトと 48 バイトの記録を最大 30 個並べる。IPv4 だけで、IPv6 やアプリ名は送れない。", s: [V5FMT], r: "古い機器やコレクターでは今も使われる。IPv6 の同期は記録できないので、ここでは使わない。", rel: ["col-v5rec"] },
                    { id: "rt-v9", l: "NetFlow v9", t: false, ly: "L7", d: "送る欄の並びを先にテンプレートで知らせてから、記録を送る形の NetFlow。IPv6 や MPLS など欄を自由に足せる（RFC 3954）。", s: [RFC(3954, "Cisco NetFlow Services Export Version 9")], r: "IPFIX のもとになった形。テンプレートの考え方は同じ。", rel: ["col-tmpl"] },
                    { id: "rt-ipfix", l: "IPFIX", ly: "L7", v: "バージョン番号 10", r: "v9 をもとに IETF が標準にした形（RFC 7011、旧 RFC 5101）。欄の名前と番号は RFC 7012 と IANA の表で決まっている。" },
                  ],
                },
                { id: "rt-port", l: "送り先のポート", t: false, ly: "L4", v: "transport udp 4739", d: "フローの記録を送る UDP の宛先ポート。IPFIX は IANA の割り当てで 4739。NetFlow v9 では 2055 などがよく使われるが、決まった割り当てではない。", s: [PORTS, RFC(7011, "IPFIX のプロトコル")], r: "コレクターが待つ番号とそろえる。合っていないと記録は届いても捨てられる。" },
                { id: "rt-src", l: "ループバックインタフェース", ly: "L3", v: "source Loopback0（10.30.255.1）", r: "送信元を物理のインターフェイスではなくループバックにすると、回線が替わってもコレクターから同じ機器に見える。" },
                { id: "rt-tmplresend", l: "テンプレートの送り直し", t: false, ly: "L7", v: "template data timeout", d: "UDP で書き出すとき、テンプレートを決めた間隔で繰り返し送ること。途中で落ちたり、コレクターが再起動したりしても、しばらくすれば読み解けるようにする。", s: [RFC(7011, "IPFIX のプロトコル")], r: "コレクターを再起動したときに、何分で記録が読めるようになるかがこの間隔で決まる。", rel: ["col-tmpl"] },
                { id: "rt-dscp", l: "DSCP", ly: "L3", v: "0（初期値）、TTL 255", r: "記録のパケット自身の印。詰まった回線で記録まで捨てられないよう、管理用の印を付けることもある。" },
              ],
            },
            {
              id: "rt-monitor", l: "flow monitor", ly: "L3", v: "flow monitor MON4／MON6",
              r: "record と exporter とキャッシュをまとめ、インターフェイスに付ける。",
              c: [
                {
                  id: "rt-cache", l: "フローキャッシュ", t: false, ly: "L3", v: "最大 4096 件（例）",
                  d: "ルーターのメモリーにある、今続いているフローの表。最初のパケットで行を作り、同じキーのパケットが来るたびに数を足す。終わったフローは記録として書き出して行を消す。",
                  s: [FNF, RFC(7011, "IPFIX のプロトコル")],
                  r: "同期のフローの行が12時に作られ、バイト数がどんどん増えていく。",
                  c: [
                    { id: "rt-active", l: "アクティブタイムアウト", t: false, ly: "L3", v: "cache timeout active 60（初期値 1800 秒）", d: "続いているフローでも、この時間がたつと途中までの記録を書き出す時間。長いフローの量を時間ごとに分けて見るのに使う。", s: [FNF], r: "初期値の 30 分のままだと、50 分続く同期は 30 分ぶんがまとめて出る。60 秒にして1分ごとに出させる。" },
                    { id: "rt-inactive", l: "非アクティブタイムアウト", t: false, ly: "L3", v: "cache timeout inactive 15（初期値 15 秒）", d: "フローのパケットがこの時間来なければ、終わったとみなして記録を書き出す時間。", s: [FNF], r: "DNS のような短いフローは、15 秒何も来なければ書き出されて表から消える。" },
                    { id: "rt-cachefull", l: "キャッシュのあふれ", t: false, ly: "L3", d: "フローキャッシュの行が上限に達し、新しいフローの行を作れなくなること。記録が欠けるので、上限を増やすかキーを減らす。", s: [FNF], r: "支店の数百台ならあふれないが、攻撃で送信元が大量に増えるとあふれることがある。" },
                    { id: "rt-flowend", l: "FIN と RST での終わり", t: false, ly: "L4", d: "TCP のフローで FIN や RST を見たとき、タイムアウトを待たずにフローが終わったとみなして書き出すこと。", s: [RFC(7011, "IPFIX のプロトコル")], r: "同期が終わって接続を閉じると、その時点で最後の記録が出る。" },
                  ],
                },
                {
                  id: "rt-apply", l: "インターフェイスへの適用", t: false, ly: "L3", v: "ip flow monitor MON4 input",
                  d: "flow monitor をインターフェイスに付けて、そこを通るパケットを記録させる設定。input（入る向き）か output（出る向き）を選ぶ。",
                  s: [FNF],
                  r: "LAN 側と WAN 側の両方に input で付ける。上りは LAN 側で、下りは WAN 側で記録され、同じパケットを二重に数えない。",
                  c: [{ id: "rt-apply6", l: "ipv6 flow monitor", t: false, ly: "L3", ip: 6, v: "ipv6 flow monitor MON6 input", d: "IPv6 のパケットを記録する flow monitor をインターフェイスに付ける設定。", s: [FNF], r: "IPv4 の ip flow monitor とは別に書く。付け忘れると IPv6 の通信だけ記録から抜ける。" }],
                },
              ],
            },
          ],
        },
        {
          id: "rt-nbar", l: "NBAR", ly: "L7",
          r: "ポート番号だけでは「HTTPS」としか分からない。NBAR で SNI などの特徴からアプリを見分け、フローの記録にアプリ名を足す。",
          rel: ["col-topapp"],
          c: [
            { id: "rt-appname", l: "アプリ名の記録", t: false, ly: "L7", v: "collect application name", d: "Flexible NetFlow の record で、NBAR が見分けたアプリの名前（番号）をフローの記録に入れる指定。IPFIX では applicationId（情報要素 95）。", s: [FNF, IPFIXIE], r: "コレクターで「HTTPS の 443 番」ではなく「クラウドストレージの同期」として集計できる。" },
            { id: "rt-sni", l: "SNI", t: false, ly: "TLS", v: "sync.example.com", d: "TLS の ClientHello に入る、接続したいサーバー名。暗号化の前に流れるので、途中の機器からも読める。", s: [RFC(6066, "TLS の拡張（SNI）")], r: "中身は暗号化されていても、この名前でどのサービスの通信かを見分けられる。" },
            { id: "rt-pd", l: "プロトコルの発見", t: false, ly: "L7", v: "ip nbar protocol-discovery", d: "NBAR がインターフェイスを通る通信をアプリごとに数え、show ip nbar protocol-discovery で一覧できるようにする設定。", s: [NBARPD], r: "ルーターの上で今どのアプリが多いかを手早く見るのに使う。長い期間の記録はコレクターで見る。" },
          ],
        },
        {
          id: "rt-snmp", l: "SNMP エージェント", ly: "L7",
          r: "監視サーバーの問い合わせに、インターフェイスのバイト数の積み上げを答える。フローとは別の、昔からある見張り方。",
          rel: ["nms-poll"],
          c: [
            {
              id: "rt-ifin", l: "ifInOctets／ifOutOctets", t: "ifInOctets", ly: "L7", v: "WAN 側 Gi0/0/0 の ifOutOctets",
              r: "インターフェイスを出入りしたバイト数の合計。量は分かるが、誰の何の通信かは入っていない。",
              c: [
                { id: "rt-hc", l: "ifHCInOctets", ly: "L7", v: "ifHCOutOctets（64 ビット）", r: "速い回線では 32 ビットのカウンターがすぐ一周するので、64 ビット版を読む。" },
                { id: "rt-counter", l: "Counter32 と Counter64", ly: "L7", r: "増えるだけの数。値そのものではなく、2回読んだ差から量を出す。" },
              ],
            },
          ],
        },
        {
          id: "rt-wan", l: "WAN の回線", t: false, ly: "L2", v: "100 Mbps（閉域網へのアクセス回線）",
          d: "拠点と通信事業者の網をつなぐ回線。契約した速さを超えては送れず、超えた分は出口のキューにたまるか捨てられる。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類10（ネットワーク）", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "LAN の 1 Gbps から 100 Mbps に細くなる所。昼の同期でここが詰まる。",
          c: [
            { id: "rt-util", l: "使用率", tc: ["ccna"], ly: "L2", v: "昼 97%（ふだん 30%）", r: "SNMP のバイト数の差から計算する。100% 近いとキューがあふれ、遅延とパケットの損失が増える。", rel: ["nms-graph"] },
            { id: "rt-queue", l: "出口のキュー", t: false, ly: "L2", d: "インターフェイスから送り出す前にパケットを並べておく場所。回線より速く来るとたまり、いっぱいになると後から来たパケットを捨てる。", s: [RFC(7567, "AQM の勧め")], r: "同期のパケットでキューが埋まり、Web 会議や業務システムのパケットが待たされたり捨てられたりする。", c: [{ id: "rt-drop", l: "出口での廃棄", t: false, ly: "L2", v: "output drops が昼だけ増える", d: "出口のキューがいっぱいで捨てたパケットの数。show interfaces の output drops に出る。", s: [RFC(7567, "AQM の勧め")], r: "回線が足りていない証拠。ただし何の通信が原因かは、これだけでは分からない。" }] },
            { id: "rt-others", l: "ほかの通信への影響", t: false, ly: "L7", d: "1つの大きな通信が回線を使い切ると、同じ回線を通るほかの通信の遅延と損失が増えること。", s: [RFC(7567, "AQM の勧め")], r: "支店の人から「昼は Web 会議の声が途切れる」「業務システムが遅い」と苦情が来た。" },
          ],
        },
        {
          id: "rt-qos", l: "QoS", tc: ["ccna"], ly: "L3",
          r: "調べた結果をもとに、WAN の出口で同期のクラスだけを抑え、ほかの通信の帯域を守る。",
          c: [
            { id: "rt-class", l: "分類", tc: ["ccna"], ly: "L3", r: "NetFlow で分かった犯人（同期のアプリ）を、QoS のクラスとして見分ける。", c: [{ id: "rt-nbarmatch", l: "match protocol", t: false, ly: "L7", v: "class-map SYNC：match protocol（同期のアプリ）", d: "QoS の class-map で、NBAR が見分けたアプリをクラスの条件にする指定。", s: [NBARXE], r: "フローの記録で見たのと同じ NBAR のアプリ名で、同期だけを1つのクラスにまとめる。" }] },
            { id: "rt-shape", l: "シェーピング", ly: "L3", v: "同期のクラスを 20 Mbps まで", r: "同期を捨てずに 20 Mbps に均して送る。同期は時間がかかるだけで、壊れはしない。" },
            { id: "rt-police", l: "ポリシング", ly: "L3", r: "超えた分をすぐ捨てる方法。TCP の同期は再送が増えて効率が落ちるので、ここではシェーピングを選ぶ。" },
            { id: "rt-cbwfq", l: "CBWFQ", ly: "L3", v: "業務と Web 会議に最低 50 Mbps", r: "混んでいても業務の通信に最低の帯域を保証する。" },
          ],
        },
      ],
    },

    /* ---------------- 東京：閉域網・本社の境界・クラウド ---------------- */
    {
      id: "vpn", l: "閉域網", full: "通信事業者の閉域網（IP-VPN）", zone: "carrier", col: 0, row: 1, icon: "cloud-network", t: "IP-VPN",
      r: "那覇の支店と東京の本社を結ぶ、インターネットとは別の網。同期のデータもフローの記録も SNMP もここを通る。",
      c: [
        { id: "vpn-pe", l: "PE ルーター", t: false, ly: "L3", v: "那覇側・東京側の2台", d: "通信事業者の網の端にあり、利用者のルーターとつながるルーター（Provider Edge）。", s: [RFC(4364, "BGP/MPLS IP VPN")], r: "支店のルーターから受けたパケットを、事業者の網の中で東京へ運ぶ。" },
        { id: "vpn-ttl", l: "TTL", tc: ["ccna"], ly: "L3", v: "63 → 61（例）", r: "事業者の網の中のルーターの数だけ減る（IPv6 ではホップリミット）。" },
        { id: "vpn-access", l: "契約の帯域", t: false, ly: "L2", v: "支店 100 Mbps・本社 1 Gbps", d: "通信事業者と契約した、アクセス回線で送れる最大の速さ。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類10（ネットワーク）", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "回線を増速するなら、この契約を変える。費用がかかるので、まず中身を調べてから決める。", rel: ["ops-upgrade"] },
      ],
    },
    {
      id: "hqrt", l: "本社ルーター", full: "本社の境界ルーター（tky-rt01）", zone: "hqedge", col: 0, row: 1, icon: "router", t: false,
      v4: "10.255.10.1（閉域網側）・203.0.113.10（インターネット側）", v6: "2001:db8:ff:10::1",
      d: "本社のネットワークの出入口のルーター。閉域網・インターネット・運用センターの LAN をつなぎ、インターネットへ出る IPv4 の通信は NAPT する。",
      s: [RFC(3022, "NAPT")],
      r: "支店からクラウドへの通信を、インターネットへ送り出す。本社の 1 Gbps の回線でもフローを取るが、量が多いのでサンプリングする。",
      c: [
        { id: "hqrt-napt", l: "NAPT", ly: "L4", ip: 4, v: "10.30.1.25:51000 ⇔ 203.0.113.10:61025", r: "ここから先は送信元が本社のアドレスになる。誰の通信かを知るには、NAPT の前の支店で記録するほうがよい。", c: [{ id: "hqrt-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", ip: 4, v: "203.0.113.10", r: "本社の全員が共有するアドレス。クラウドから見ると、通信はみなこのアドレスから来る。" }] },
        { id: "hqrt-v6pass", l: "IPv6 は変換なし", t: false, ly: "L3", ip: 6, d: "IPv6 ではアドレスが足りているので NAPT をせず、端末のアドレスのままインターネットへ出す。", s: [RFC(8200, "IPv6")], r: "本社で取ったフローの記録にも、支店の PC のアドレスがそのまま残る。" },
        {
          id: "hqrt-sampler", l: "flow sampler", ly: "L3", v: "mode random 1 out-of 100",
          r: "1 Gbps の回線で全部のパケットを数えると負荷が重いので、100 個に1個だけを見て記録する。",
          c: [
            { id: "hqrt-1n", l: "1/N のサンプリング", t: false, ly: "L3", v: "N = 100", d: "N 個のパケットのうち1個だけを抜き出してフローを数える方法。機器の負荷と記録の量は 1/N になるが、小さく短いフローは見落とすことがある。", s: [FNF, RFC(7014, "IPFIX のフローの選別")], r: "大きな同期のような長いフローは、抜き出しでも十分に見える。" },
            { id: "hqrt-est", l: "N 倍の見積もり", t: false, ly: "L3", d: "サンプリングで数えたバイト数とパケット数に N をかけて、全体の量を見積もること。", s: [RFC(7014, "IPFIX のフローの選別")], r: "コレクターがオプションテンプレートで N を知り、自動で 100 倍して表示する。", rel: ["col-optt"] },
          ],
        },
        { id: "hqrt-lbo", l: "ローカルブレイクアウト", tc: ["ccna"], ly: "L3", r: "クラウドへの通信を支店から直接インターネットへ出す案。閉域網の 100 Mbps を使わなくなるので、将来の選択肢として記録の数字で比べる。" },
      ],
    },
    {
      id: "cloud", l: "クラウド", full: "クラウドのストレージ（sync.example.com）", zone: "cloud", col: 0, row: 1, icon: "cloud", t: false,
      v4: "198.51.100.20", v6: "2001:db8:cd::20",
      d: "インターネットの向こうにある、ファイルを預けるサービス。同期ソフトから HTTPS で受け取ったファイルを保存する。",
      s: [RFC(9110, "HTTP の意味")],
      r: "同期の行き先。大きなファイルを受け取り、ACK を返す。",
      c: [
        { id: "cl-pub", l: "パブリッククラウド", ly: "L7", v: "東京リージョン", r: "多くの会社が共同で使うサービス。宛先のアドレスは IP アドレスの範囲で分かるので、コレクターで「クラウド行き」とまとめられる。" },
        { id: "cl-range", l: "サービスのアドレスの範囲", t: false, ly: "L3", v4: "198.51.100.0/24", v6: "2001:db8:cd::/48", d: "クラウドの事業者が公開している、そのサービスが使う IP アドレスの範囲の一覧。", s: [RFC(4632, "CIDR")], r: "コレクターで宛先をこの範囲でまとめると、アプリ名がなくても「クラウド行き」の量が分かる。" },
        { id: "cl-https", l: "HTTPS の受け口", t: false, ly: "TLS", v: "sync.example.com:443", d: "TLS で守った HTTP の要求を待ち受けるサーバー側の口。TCP の 443 番。", s: [RFC(9110, "HTTP の意味")], r: "フローの記録では宛先ポート 443 として残る。" },
        { id: "cl-ack", l: "戻りの ACK", t: false, ly: "L4", d: "受け取ったデータに対して返す TCP の確認応答。データを運ばない小さなパケットが多い。", s: [RFC(9293, "TCP")], r: "下りの別のフローになる。バイト数は上りの数十分の1しかない。" },
      ],
    },

    /* ---------------- 本社の運用センター ---------------- */
    {
      id: "col", l: "コレクター", full: "フローのコレクターとアナライザー（10.10.50.30）", zone: "noc", col: 0, row: 1, icon: "report-search",
      v4: "10.10.50.30", v6: "2001:db8:10:50::30",
      r: "支店と本社のルーターから届くフローの記録を受け取り、テンプレートで読み解いてためる。アナライザーの画面で、誰が何で帯域を使ったかを集計して見せる。",
      c: [
        {
          id: "col-recv", l: "記録の受信", t: false, ly: "L4", v: "UDP 4739 で待つ",
          d: "コレクターが exporter から送られたフローの記録を受け取ること。UDP のほか、IPFIX では TCP や SCTP も使える。",
          s: [RFC(7011, "IPFIX のプロトコル")],
          r: "UDP なので受け取ったという返事はしない。途中で落ちても送り直されない。",
          c: [
            { id: "col-udp", l: "UDP", ly: "L4", r: "軽くて速いので、多くの機器から大量の記録を受けるのに向く。そのかわり欠けることがある。", c: [{ id: "col-udphdr", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけ。", s: [RFC(768, "UDP")], r: "宛先ポート 4739 で IPFIX の記録だと分かる。", c: [{ id: "hdr-udp", hdr: "udp" }] }] },
            { id: "col-seq", l: "記録のシーケンス番号", t: false, ly: "L7", d: "IPFIX のメッセージのヘッダーにある、それまでに送ったデータ記録の通し番号。番号が飛べば途中の記録が欠けたと分かる。", s: [RFC(7011, "IPFIX のプロトコル")], r: "回線が詰まった昼に記録のパケットも落ちていないか、番号の飛びで確かめる。" },
          ],
        },
        {
          id: "col-tmpl", l: "テンプレート", t: false, ly: "L7",
          d: "NetFlow v9 と IPFIX で、データ記録にどの欄がどの長さで並ぶかを先に知らせる記録。コレクターはこれを覚えて、後から来るデータ記録を読み解く。",
          s: [RFC(7011, "IPFIX のプロトコル"), RFC(3954, "Cisco NetFlow Services Export Version 9")],
          r: "IPv4 用（Template ID 256）と IPv6 用（257）が別に届く。テンプレートを知らないうちは、データ記録はただのバイト列。",
          c: [
            {
              id: "col-msg", l: "IPFIX メッセージ", t: false, ly: "L7",
              d: "IPFIX で1つの UDP データグラムなどに入れて送る単位。16 バイトのヘッダーの後ろに、テンプレートやデータのセットが並ぶ。",
              s: [RFC(7011, "IPFIX のプロトコル")],
              r: "ヘッダーの観測ドメイン ID で、どのルーターのどの観測点からの記録かを見分ける。",
              c: [{ id: "col-msghdr", l: "メッセージヘッダー", t: false, ly: "L7", d: "IPFIX メッセージの先頭 16 バイト。バージョン（10）・長さ・書き出した時刻・シーケンス番号・観測ドメイン ID が入る。", s: [RFC(7011, "IPFIX のプロトコル")], r: "下の図で、どこに何が入るかを確かめる。", c: [{ id: "hdr-ipfix", hdr: "ipfix" }] }],
            },
            {
              id: "col-tset", l: "テンプレートセット", t: false, ly: "L7", v: "Set ID 2",
              d: "テンプレートの記録を入れたセット。IPFIX では Set ID 2（オプションテンプレートは 3）、データのセットは Template ID と同じ 256 以上の番号を使う。",
              s: [RFC(7011, "IPFIX のプロトコル")],
              r: "最初に届き、「256 番の記録は、送信元 IPv4 アドレス 4 バイト、宛先 IPv4 アドレス 4 バイト…の順」と知らせる。",
              c: [
                { id: "col-tsethdr", l: "セットとテンプレートの見出し", t: false, ly: "L7", d: "セットの番号と長さ、テンプレートの番号と欄の数、欄ごとの情報要素の番号と長さを並べた部分。", s: [RFC(7011, "IPFIX のプロトコル")], r: "下の図で、テンプレートの書き方を確かめる。", c: [{ id: "hdr-ipfixset", hdr: "ipfixset" }] },
                { id: "col-ie", l: "情報要素", t: false, ly: "L7", v: "8 sourceIPv4Address・27 sourceIPv6Address・1 octetDeltaCount", d: "IPFIX で記録できる欄の1つ1つ。名前・番号・型が RFC 7012 と IANA の表で決まっている。", s: [RFC(7012, "IPFIX の情報モデル"), IPFIXIE], r: "番号が決まっているので、どの会社のルーターの記録でも同じように読める。" },
              ],
            },
            { id: "col-optt", l: "オプションテンプレート", t: false, ly: "L7", v: "Set ID 3（サンプリングの N など）", d: "フローそのものではなく、書き出す側の設定（サンプリングの間隔、インターフェイスの名前など）を知らせる記録のテンプレート。", s: [RFC(7011, "IPFIX のプロトコル")], r: "本社のルーターが 1/100 で抜き出していることをコレクターが知り、数を 100 倍して表示する。", rel: ["hqrt-est"] },
            {
              id: "col-decode", l: "記録の読み解き", t: false, ly: "L7",
              d: "コレクターが覚えたテンプレートに合わせて、データ記録のバイト列を欄ごとの値に分けること。",
              s: [RFC(7011, "IPFIX のプロトコル")],
              r: "テンプレートを失うと、届いた記録を読めないまま捨てることになる。",
              c: [{ id: "col-v5rec", l: "v5 の固定の記録", t: false, ly: "L7", d: "NetFlow v5 の 48 バイトの記録。欄の並びが決まっているので、テンプレートなしで読める。", s: [V5FMT], r: "比べるための図。IPv4 のアドレスしか入らず、アプリ名や IPv6 の欄はない。", c: [{ id: "hdr-nfv5", hdr: "nfv5" }] }],
            },
          ],
        },
        {
          id: "col-store", l: "保存と集約", t: false, ly: "L7",
          d: "読み解いたフローの記録をデータベースにため、時間や相手ごとにまとめて量を減らしながら残すこと。",
          s: [RFC(7011, "IPFIX のプロトコル")],
          r: "1分ごとの記録を、古くなったら5分・1時間ごとにまとめる。",
          c: [
            { id: "col-db", l: "時系列のデータベース", t: false, ly: "L7", d: "時刻を鍵にして値をためるデータベース。期間を指定した集計や、グラフを描くのが速い。", s: [RFC(7011, "IPFIX のプロトコル")], r: "「先月の昼」と「今日の昼」をすぐに並べられる。" },
            { id: "col-agg", l: "集約", t: false, ly: "L7", v: "1分 → 5分 → 1時間", d: "細かい記録を、時間や送信元・宛先などの単位でまとめて足し合わせること。", s: [RFC(7011, "IPFIX のプロトコル")], r: "記録の量を抑えつつ、長い期間の傾向を残す。" },
            { id: "col-retain", l: "保存期間", t: false, ly: "L7", v: "細かい記録 30 日・集約 1 年（例）", d: "記録をいつまで残すかの決まり。長いほど調べられる範囲は広がるが、ディスクとプライバシーの負担が増える。", s: [RFC(6235, "IP フローの匿名化")], r: "社内の規程で決め、過ぎたものは消す。", rel: ["col-privacy"] },
          ],
        },
        {
          id: "col-ana", l: "アナライザー", t: false, ly: "L7",
          d: "コレクターにためたフローの記録を、送信元・宛先・アプリ・時間ごとに並べ替えて見せる分析の画面。",
          s: [RFC(7011, "IPFIX のプロトコル")],
          r: "昼の時間に絞って並べると、犯人がすぐ上に出てくる。",
          c: [
            { id: "col-top", l: "トップトーカー", t: false, ly: "L7", v4: "1位 10.30.1.25：平均 68 Mbps", v6: "1位 2001:db8:30:1::25：平均 68 Mbps", d: "ある期間に一番多くのバイトを送った（または受けた）送信元を、多い順に並べたもの。", s: [RFC(7011, "IPFIX のプロトコル")], r: "支店の PC 1台が、昼の 50 分間に回線の 7 割近くを使っている。" },
            { id: "col-topapp", l: "トップアプリ", t: false, ly: "L7", v: "1位 クラウドストレージの同期（HTTPS）", d: "ある期間に一番多くのバイトを運んだアプリを、多い順に並べたもの。アプリ名は NBAR などの記録から取る。", s: [NBARXE], r: "業務システムでも Web 会議でもなく、同期だと分かる。" },
            { id: "col-conv", l: "会話", full: "トップの会話（送信元と宛先の組）", t: false, ly: "L7", v: "PC → sync.example.com", d: "送信元と宛先の組ごとに量を足したもの。誰と誰の間の通信が多いかが分かる。", s: [RFC(7011, "IPFIX のプロトコル")], r: "行き先が1つのクラウドに集中していることが分かる。" },
            { id: "col-bps", l: "bps への換算", t: false, ly: "L7", v: "525 MB÷60 秒×8 ≒ 70 Mbps", d: "記録のバイト数を時間で割り、8 をかけてビット毎秒にすること。", s: [RFC(7011, "IPFIX のプロトコル")], r: "1分ごとの記録だから、1分ごとの速さとして描ける。" },
            { id: "col-95", l: "95 パーセンタイル", t: false, ly: "L7", v: "昼の上り 96 Mbps", d: "測った値を小さい順に並べたとき、下から 95% にあたる値。まれな一瞬の山を除いた「ふだんの上のほう」を表し、回線の容量を決めるのに使う。", s: [{ label: "NIST/SEMATECH e-Handbook of Statistical Methods「Percentiles」", href: "https://www.itl.nist.gov/div898/handbook/prc/section2/prc262.htm" }], r: "一瞬の山ではなく、毎日の昼にいつも回線が足りていないことを示す。" },
            { id: "col-alert", l: "量の急な変化の通知", t: false, ly: "L7", d: "フローの記録の量がベースラインから大きく外れたとき、アナライザーが担当者に知らせる仕組み。", s: [RFC(7011, "IPFIX のプロトコル")], r: "対策のあとも、同期が昼に戻ってきたらすぐ分かるようにしておく。" },
            { id: "col-dash", l: "ダッシュボード", ly: "L7", r: "使用率・トップトーカー・トップアプリを1つの画面に並べる。担当者のブラウザで開く。" },
            { id: "col-base", l: "ベースライン", tc: ["ccna"], ly: "L7", v: "昼の平常 約 30 Mbps", r: "過去4週間の同じ曜日・時間の平均。今の値がこれから大きく外れたことで、先月から何かが変わったと分かる。" },
            { id: "col-trend", l: "傾向分析", ly: "L7", r: "同期を除いた残りの通信も月に数 % ずつ増えている。いずれ増速が要るかの判断に使う。", rel: ["ops-cap"] },
            { id: "col-drill", l: "絞り込み", t: false, ly: "L7", d: "集計の画面から、時間・インターフェイス・送信元などの条件を足して細かい記録までたどること。", s: [RFC(7011, "IPFIX のプロトコル")], r: "「支店の WAN・昼・上り」と絞ると、同期のフローの行だけが残る。" },
          ],
        },
        {
          id: "col-privacy", l: "プライバシー", full: "フローの記録とプライバシー", t: false, ly: "L7",
          d: "フローの記録は中身を含まなくても、誰がいつどこと通信したかを表すので、扱いに気を付ける情報になること。",
          s: [RFC(6235, "IP フローの匿名化"), RFC(7011, "IPFIX のプロトコル")],
          r: "記録は運用のためだけに使い、見られる人と保存期間を決めておく。",
          c: [
            { id: "col-pii", l: "個人情報", ly: "L7", r: "PC のアドレスは利用者とひもづくので、個人の行動が分かる情報になりうる。" },
            { id: "col-anon", l: "アドレスの匿名化", t: false, ly: "L7", v: "10.30.1.x のように下位を伏せる", d: "フローの記録のアドレスなどを、伏せたり置き換えたりして、個人を特定しにくくすること。", s: [RFC(6235, "IP フローの匿名化")], r: "報告書や外部に渡すときは、部署単位にまとめるか下位を伏せる。" },
            { id: "col-access", l: "見られる人の制限", t: false, ly: "L7", d: "記録を見たり取り出したりできる人を、役割で限ること。", s: [RFC(7011, "IPFIX のプロトコル")], r: "アナライザーは運用担当だけが開けるようにし、操作の記録も残す。" },
          ],
        },
        {
          id: "col-sflow", l: "sFlow", t: false, ly: "L2", v: "UDP 6343",
          d: "スイッチやルーターが、N 個に1個のパケットの先頭部分をそのまま切り出して送る監視の方式（RFC 3176）。機器の中でフローをまとめず、集計はコレクターがする。",
          s: [RFC(3176, "InMon の sFlow"), PORTS],
          r: "NetFlow はルーターの中でフローにまとめて数えるが、sFlow は抜き出したパケットをそのまま送る。L2 の欄も見え、速いスイッチに向く。",
          c: [{ id: "col-sflowctr", l: "カウンターの抜き取り", t: false, ly: "L2", d: "sFlow で、インターフェイスのバイト数などのカウンターを決めた間隔で送る仕組み。SNMP のポーリングのかわりになる。", s: [RFC(3176, "InMon の sFlow")], r: "パケットの抜き出しとカウンターを1つの方式で集められる。" }],
        },
      ],
    },
    {
      id: "nms", l: "監視サーバー", full: "SNMP の監視サーバー（NMS、10.10.50.10）", zone: "noc", col: 1, row: 1, icon: "chart-line", t: false,
      v4: "10.10.50.10", v6: "2001:db8:10:50::10",
      d: "ネットワークの機器に SNMP で問い合わせて値を集め、グラフや警告にするサーバー（NMS）。",
      s: [RFC(3416, "SNMP の操作")],
      r: "最初に「昼に回線が詰まっている」と気づかせた。ただし中身は分からないので、NetFlow で調べることになる。",
      c: [
        {
          id: "nms-mgr", l: "SNMP マネージャー", ly: "L7",
          r: "支店のルーターの WAN 側のバイト数を、決まった間隔で読み続ける。",
          c: [
            { id: "nms-poll", l: "ポーリング", ly: "L7", v: "5分ごと", r: "5分ごとに ifHCOutOctets を読み、前回との差を取る。5分の平均なので、短い山はならされる。", rel: ["rt-ifin"] },
            {
              id: "nms-graph", l: "使用率のグラフ", t: false, ly: "L7", v: "12:00〜12:50 に 97%",
              d: "インターフェイスのバイト数の差から計算した使用率を、時間を横軸にして描いたグラフ。",
              s: [RFC(2863, "IF-MIB（ifHCOutOctets）")],
              r: "毎日昼に上り（支店→東京）が張り付いていると分かる。下りはふだんどおり。",
              c: [
                { id: "nms-calc", l: "使用率の計算", t: false, ly: "L7", v: "差×8÷300 秒÷100 Mbps", d: "2回読んだバイト数の差を、ビットに直して間隔の秒数で割り、回線の速さで割って百分率にする計算。", s: [RFC(2863, "IF-MIB（ifHCOutOctets）")], r: "5分で 3.6 GB 増えていれば約 97%。" },
                { id: "nms-avg", l: "5分の平均", t: false, ly: "L7", d: "ポーリングの間隔の中の平均の速さ。間隔より短い山は、ならされて見えなくなる。", s: [RFC(2863, "IF-MIB（ifHCOutOctets）")], r: "実際は1分単位でもっと尖っているかもしれない。フローの記録は1分ごとに出すので、細かく見られる。" },
                { id: "nms-wrap", l: "カウンターの一周", ly: "L7", r: "32 ビットのカウンターは速い回線ですぐ一周するので、64 ビット版を読む。" },
              ],
            },
            { id: "nms-limit", l: "量しか分からない", t: false, ly: "L7", d: "SNMP のインターフェイスのカウンターは合計のバイト数だけで、送信元・宛先・アプリの内訳を持たないこと。", s: [RFC(2863, "IF-MIB（ifHCOutOctets）")], r: "「どれだけ」は分かるが「誰が何で」は分からない。ここが NetFlow の出番になる。", rel: ["rt-fnf"] },
          ],
        },
        { id: "nms-mib", l: "MIB", tc: ["ccna"], ly: "L7", r: "ifHCOutOctets は IF-MIB の ifXTable にある。フローの記録は MIB ではなく、別の仕組みで送る。" },
        { id: "nms-thr", l: "しきい値", tc: ["ap"], ly: "L7", v: "使用率 90% が 10 分続いたら警告", r: "毎日昼に警告が鳴り、担当者が調べ始めるきっかけになった。" },
      ],
    },
    {
      id: "ops", l: "担当者のPC", full: "運用担当者の PC（10.10.60.5）", zone: "noc", col: 0, row: 0, icon: "device-laptop", t: false,
      v4: "10.10.60.5", v6: "2001:db8:10:60::5",
      d: "ネットワークの運用担当者が使うノート PC。機器に SSH で入って設定し、コレクターや監視サーバーの画面をブラウザで見る。",
      s: [RFC(4253, "SSH のトランスポート")],
      r: "グラフを見て調べ始め、NetFlow を設定し、結果から対策を決める人の PC。",
      c: [
        { id: "ops-ssh", l: "SSH", tc: ["ccna"], ly: "L7", v: "TCP 22", r: "支店のルーターに入り、Flexible NetFlow と QoS を設定する。" },
        { id: "ops-show", l: "フローの表の確認", t: false, ly: "L7", v: "show flow monitor MON4 cache", d: "ルーターの上で、今フローキャッシュにあるフローの一覧を表示するコマンド。", s: [FNF], r: "コレクターに届く前に、ルーターの上で記録が取れているかをまず確かめる。" },
        {
          id: "ops-decide", l: "対策の判断", t: false, ly: "L7",
          d: "フローの記録で分かった原因と量から、設定の変更・帯域制御・回線の増速のどれで対処するかを決めること。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類10（ネットワーク）", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "いきなり増速せず、まず原因の同期の時刻を変え、QoS で上限を付ける。",
          c: [
            { id: "ops-resched", l: "同期の時刻の変更", t: false, ly: "L7", v: "12:00 → 20:00", d: "大きな通信を、回線が空いている時間帯に動かすこと。", s: [RFC(7567, "AQM の勧め")], r: "業務時間の外に動かすのが一番安い対策。" },
            { id: "ops-upgrade", l: "回線の増速", t: false, ly: "L2", d: "アクセス回線の契約帯域を上げること。費用がかかるので、通信の中身と伸び方を見てから決める。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類10（ネットワーク）", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "同期を除いても伸びが続けば、来年度に 200 Mbps へ上げる。", c: [{ id: "ops-cap", l: "キャパシティプランニング", ly: "L7", r: "ベースラインの伸び方から、いつ回線が足りなくなるかを見積もる。" }] },
          ],
        },
        { id: "ops-after", l: "効果の確かめ", t: false, ly: "L7", d: "対策のあとに同じ時間帯の記録を取り、狙いどおりに変わったかを数字で確かめること。", s: [RFC(7011, "IPFIX のプロトコル")], r: "翌日の昼の使用率と、トップアプリの順位を見比べる。" },
        { id: "ops-report", l: "報告", t: false, ly: "L7", d: "調べた原因・数字・対策を、関係者にまとめて伝える文書。", s: [RFC(6235, "IP フローの匿名化")], r: "支店長には「同期ソフトの設定」と伝え、個人のアドレスは伏せる。", rel: ["col-anon"] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "sw"], ["sw", "rt"], ["rt", "vpn"], ["vpn", "hqrt"], ["hqrt", "cloud"],
    ["hqrt", "col"], ["hqrt", "nms"], ["hqrt", "ops"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { t: "監視サーバーが5分ごとに SNMP で支店ルーターの WAN 側の ifHCOutOctets を読み、前回との差を取る。", path: ["nms", "hqrt", "vpn", "rt", "vpn", "hqrt", "nms"], on: ["nms-mgr", "nms-poll", "rt-snmp", "rt-ifin", "rt-hc", "rt-counter"] },
    /* 1 */ { t: "グラフでは毎日 12:00〜12:50 に上りの使用率が 97% に張り付き、しきい値の警告が鳴る。支店からは「昼は Web 会議が途切れる」。でもグラフには量しかなく、誰の何の通信かは分からない。", path: ["nms", "hqrt", "ops"], on: ["nms-graph", "nms-calc", "nms-avg", "nms-thr", "nms-limit", "rt-util", "rt-drop", "rt-others"] },
    /* 2 */ { t: "担当者が SSH で支店ルーターに入り、Flexible NetFlow の flow record を書く。キー（match）は送信元・宛先の IP とポート、プロトコル、入力インターフェイス。数える値（collect）はバイト数・パケット数・最初と最後の時刻。", path: ["ops", "hqrt", "vpn", "rt"], on: ["ops-ssh", "rt-fnf", "rt-record", "rt-key", "rt-k-tuple", "rt-k-in", "rt-collect", "rt-bytes", "rt-time", "rt-predef"] },
    /* 3 */ { ip: 4, t: "IPv4 の record には ToS もキーに足す。flow exporter で送り先 10.10.50.30・IPFIX・UDP 4739 を決め、flow monitor MON4 にまとめて、LAN 側と WAN 側に ip flow monitor MON4 input で付ける。", path: ["rt"], on: ["rt-k-tos", "rt-exporter", "rt-dest", "rt-proto", "rt-ipfix", "rt-port", "rt-src", "rt-monitor", "rt-apply"] },
    /* 4 */ { ip: 6, t: "IPv6 用に match ipv6 とトラフィッククラスをキーにした record を作り、同じ exporter を使う flow monitor MON6 を ipv6 flow monitor MON6 input で両側に付ける。", path: ["rt"], on: ["rt-v6flow", "rt-v6match", "rt-k-tc", "rt-exporter", "rt-proto", "rt-ipfix", "rt-monitor", "rt-apply", "rt-apply6"] },
    /* 5 */ { t: "record に collect application name を足し、NBAR でアプリを見分けさせる。キャッシュは active 60 秒・inactive 15 秒にする。", path: ["rt"], on: ["rt-nbar", "rt-appname", "rt-pd", "rt-cache", "rt-active", "rt-inactive"] },
    /* 6 */ { t: "12:00、支店の PC の同期ソフトが動き出す。sync.example.com を DNS で引き、HTTPS の接続を作る。DNS の小さなフローも、別の行としてキャッシュに入る。", path: ["pc", "sw", "rt", "vpn", "hqrt", "cloud"], on: ["pc-sync", "pc-sched", "pc-dns", "pc-tcp", "pc-https", "cl-https", "rt-sni"] },
    /* 7 */ { ip: 4, t: "大きなファイルの上りのパケットが支店ルーターの LAN 側に入る。キーの組がキャッシュにないので新しい行を作り、次からは同じ行のバイト数とパケット数を足していく。", path: ["pc", "sw", "rt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:25", sip: "10.30.1.25", dip: "198.51.100.20", ttl: "64", sport: "51000", dport: "443", "ToS": "0x00", "入力インターフェイス": "Gi0/0/1", note: "スイッチは MAC を書き換えない。ルーターはこのパケットの7つのキーでキャッシュを引く。" },
    ], on: ["pc-bulk", "pc-port", "pc-v4", "pc-window", "rt-flow", "rt-cache", "rt-k-tuple", "rt-k-tos", "rt-k-in", "rt-bytes"] },
    /* 8 */ { ip: 6, t: "IPv6 の上りのパケットが入る。MON6 のキャッシュで 128 ビットのアドレスとトラフィッククラスを含むキーを引き、新しい行を作る。", path: ["pc", "sw", "rt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:25", sip: "2001:db8:30:1::25", dip: "2001:db8:cd::20", ttl: "64", sport: "51000", dport: "443", "トラフィッククラス": "0x00", "フローラベル": "0x5a3c1", "入力インターフェイス": "Gi0/0/1", note: "IPv6 は ipv6 flow monitor の別のキャッシュに入る。フローラベルはキーにせず、そのまま運ぶ。" },
    ], on: ["pc-bulk", "pc-port", "pc-v6", "pc-flowlabel", "rt-v6flow", "rt-v6match", "rt-cache", "rt-k-tc", "rt-k-in"] },
    /* 9 */ { ip: 4, t: "パケットは閉域網を通って本社へ。本社の境界ルーターが NAPT で送信元を 203.0.113.10 に変えてクラウドへ送る。支店の記録には変換前の PC のアドレスが残る。", path: ["rt", "vpn", "hqrt", "cloud"], pk: [
      { seg: ["rt", "vpn"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:02", sip: "10.30.1.25", dip: "198.51.100.20", ttl: "63", sport: "51000", dport: "443", note: "ルーターを越えたので MAC が付け替わり、TTL が1減る。" },
      { seg: ["vpn", "hqrt"], dmac: "00:00:5E:00:53:B1", smac: "00:00:5E:00:53:A2", sip: "10.30.1.25", dip: "198.51.100.20", ttl: "61", sport: "51000", dport: "443", note: "閉域網の中のルーターの数だけ TTL が減る。" },
      { seg: ["hqrt", "cloud"], dmac: "00:00:5E:00:53:C1", smac: "00:00:5E:00:53:B2", sip: "203.0.113.10", dip: "198.51.100.20", ttl: "60", sport: "61025", dport: "443", note: "NAPT で送信元の IP とポートが本社のものに変わる。ここから先で記録しても PC は見分けられない。" },
    ], on: ["rt-wan", "rt-queue", "vpn-pe", "vpn-ttl", "hqrt-napt", "hqrt-global", "pc-addr"] },
    /* 10 */ { ip: 6, t: "IPv6 は本社でも変換されず、PC のアドレスのままクラウドへ届く。本社で取ったフローの記録にも PC のアドレスが残る。", path: ["rt", "vpn", "hqrt", "cloud"], pk: [
      { seg: ["rt", "vpn"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:02", sip: "2001:db8:30:1::25", dip: "2001:db8:cd::20", ttl: "63", sport: "51000", dport: "443", note: "変わるのは MAC とホップリミットだけ。" },
      { seg: ["vpn", "hqrt"], dmac: "00:00:5E:00:53:B1", smac: "00:00:5E:00:53:A2", sip: "2001:db8:30:1::25", dip: "2001:db8:cd::20", ttl: "61", sport: "51000", dport: "443" },
      { seg: ["hqrt", "cloud"], dmac: "00:00:5E:00:53:C1", smac: "00:00:5E:00:53:B2", sip: "2001:db8:30:1::25", dip: "2001:db8:cd::20", ttl: "60", sport: "51000", dport: "443", note: "IPv6 には NAPT がなく、送信元はそのまま。" },
    ], on: ["rt-wan", "rt-queue", "vpn-pe", "vpn-ttl", "hqrt-v6pass", "pc-v6"] },
    /* 11 */ { t: "クラウドの ACK が戻る。向きが逆なので、支店ルーターの WAN 側の input で別のフローとして数える。上りに比べてバイト数はずっと小さい。", path: ["cloud", "hqrt", "vpn", "rt", "sw", "pc"], on: ["cl-ack", "pc-ack", "rt-dir", "rt-k-in", "rt-apply"] },
    /* 12 */ { t: "同期は 50 分続くが、アクティブタイムアウト 60 秒ごとに途中までの記録を書き出す。DNS の短いフローは 15 秒で非アクティブタイムアウト、同期の接続は最後に FIN で閉じて書き出される。", path: ["rt"], on: ["rt-cache", "rt-active", "rt-inactive", "rt-flowend", "rt-cachefull", "rt-bytes", "rt-time"] },
    /* 13 */ { t: "最初に exporter がテンプレートセット（Set ID 2）を送り、「256 番の記録はこの欄がこの長さで並ぶ」とコレクターに知らせる。", path: ["rt", "vpn", "hqrt", "col"], pk: [
      { seg: ["rt", "vpn"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:02", sip: "10.30.255.1", dip: "10.10.50.30", ttl: "255", sport: "50555", dport: "4739", "Set ID": "2（テンプレート）", "Template ID": "256（IPv4）・257（IPv6）", note: "送信元はループバック。記録のパケットの TTL の初期値は 255。" },
      { seg: ["vpn", "hqrt"], dmac: "00:00:5E:00:53:B1", smac: "00:00:5E:00:53:A2", sip: "10.30.255.1", dip: "10.10.50.30", ttl: "253", sport: "50555", dport: "4739", "Set ID": "2（テンプレート）", "Template ID": "256（IPv4）・257（IPv6）" },
      { seg: ["hqrt", "col"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:B3", sip: "10.30.255.1", dip: "10.10.50.30", ttl: "252", sport: "50555", dport: "4739", "Set ID": "2（テンプレート）", "Template ID": "256（IPv4）・257（IPv6）", note: "本社ルーターを越えて運用センターの LAN へ。MAC が付け替わる。" },
    ], on: ["rt-exporter", "rt-ipfix", "rt-v9", "rt-src", "rt-dscp", "rt-tmplresend", "col-tmpl", "col-tset", "col-tsethdr", "col-ie", "col-msg", "col-msghdr"] },
    /* 14 */ { t: "毎分、データセット（Set ID 256・257）に同期のフローの記録を入れて UDP 4739 で送る。コレクターはシーケンス番号の飛びで欠けがないかを見る。", path: ["rt", "vpn", "hqrt", "col"], pk: [
      { seg: ["rt", "vpn"], dmac: "00:00:5E:00:53:A1", smac: "00:00:5E:00:53:02", sip: "10.30.255.1", dip: "10.10.50.30", ttl: "255", sport: "50555", dport: "4739", "Set ID": ["256（IPv4 の記録）", "257（IPv6 の記録）"], "記録の中身": ["10.30.1.25:51000 → 198.51.100.20:443 TCP、約 525 MB／分", "[2001:db8:30:1::25]:51000 → [2001:db8:cd::20]:443 TCP、約 525 MB／分"], note: "IPv6 のフローの記録も、管理用の IPv4 で運ぶ。" },
      { seg: ["hqrt", "col"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:B3", sip: "10.30.255.1", dip: "10.10.50.30", ttl: "252", sport: "50555", dport: "4739", "Set ID": ["256（IPv4 の記録）", "257（IPv6 の記録）"], "記録の中身": ["10.30.1.25:51000 → 198.51.100.20:443 TCP、約 525 MB／分", "[2001:db8:30:1::25]:51000 → [2001:db8:cd::20]:443 TCP、約 525 MB／分"] },
    ], on: ["rt-port", "rt-appname", "col-recv", "col-udp", "col-udphdr", "col-seq", "col-msg"] },
    /* 15 */ { t: "コレクターは覚えたテンプレートで記録を読み解き、時系列のデータベースにためる。古い記録は5分・1時間ごとに集約する。", path: ["col"], on: ["col-decode", "col-store", "col-db", "col-agg", "col-retain"] },
    /* 16 */ { t: "担当者がアナライザーのダッシュボードを開き、支店の WAN・昼・上りに絞る。トップトーカーは支店の PC 1台で平均 68 Mbps、トップアプリは NBAR が見分けたクラウドストレージの同期。", path: ["ops", "hqrt", "col", "hqrt", "ops"], on: ["col-ana", "col-dash", "col-drill", "col-top", "col-topapp", "col-conv", "col-bps", "cl-range", "rt-sni"] },
    /* 17 */ { t: "ベースラインと比べる。先月までの昼は約 30 Mbps で、同期ソフトを入れ替えた日から跳ね上がっている。同期を除いた残りも少しずつ伸びている。", path: ["col"], on: ["col-base", "col-95", "col-trend", "nms-graph"] },
    /* 18 */ { t: "本社の境界ルーターの記録でも確かめる。こちらは 1/100 のサンプリングで、オプションテンプレートで知った N をかけて量を見積もる。スイッチで取るなら、パケットの先頭を切り出して送る sFlow という別の方式もある。", path: ["hqrt", "col"], on: ["hqrt-sampler", "hqrt-1n", "hqrt-est", "col-optt", "col-sflow", "col-sflowctr"] },
    /* 19 */ { t: "対策を決める。同期の時刻を 20:00 に移し、支店ルーターの WAN の出口では NBAR で同期を分類して 20 Mbps にシェーピング、業務には CBWFQ で最低帯域を保証する。増速とローカルブレイクアウトは、傾向を見て来年度に判断する。", path: ["ops", "hqrt", "vpn", "rt"], on: ["ops-decide", "ops-resched", "rt-qos", "rt-class", "rt-nbarmatch", "rt-shape", "rt-police", "rt-cbwfq", "ops-upgrade", "ops-cap", "hqrt-lbo", "vpn-access"] },
    /* 20 */ { t: "翌日の昼、使用率は 55% に下がり、フローの記録でも同期は 20 Mbps に収まっている。Web 会議の苦情も止まった。", path: ["rt", "vpn", "hqrt", "col", "hqrt", "ops"], on: ["ops-after", "col-alert", "col-top", "nms-graph", "rt-util"] },
    /* 21 */ { t: "フローの記録は誰がいつどこと通信したかを表す。見られる人を運用担当に限り、保存期間を決め、報告書ではアドレスを伏せる。", path: ["col", "hqrt", "ops"], on: ["col-privacy", "col-pii", "col-anon", "col-access", "col-retain", "ops-report"] },
  ],

  faults: [
    {
      id: "export-port", l: "exporter の送り先ポートがコレクターの待ち受けと違う（記録が届いても捨てられる）",
      after: 13,
      at: "col",
      steps: [
        { t: "exporter は UDP 4739 へテンプレートと記録を送るが、コレクターは NetFlow v9 の頃の 2055 番でしか待っていない。パケットはコレクターまで届くのに、受け取るプログラムがなく捨てられる。", path: ["rt", "vpn", "hqrt", "col"], pk: [
          { seg: ["hqrt", "col"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:B3", sip: "10.30.255.1", dip: "10.10.50.30", ttl: "252", sport: "50555", dport: "4739", note: "コレクターが待っているのは 2055 番。宛先ポートが合わない。" },
        ], on: ["rt-exporter", "rt-port", "col-recv", "col-udp"] },
        { t: "UDP なので exporter には何も知らせが来ず、送り続ける。ルーターの show flow monitor MON4 cache には同期のフローが見えるのに、アナライザーには支店のルーターの記録が1件もない。", path: ["col", "hqrt", "ops"], on: ["ops-show", "col-dash", "col-ana"] },
      ],
      check: "ルーターで show flow exporter statistics の送った数が増えているかを見て、コレクターで tcpdump -ni any udp port 4739 or udp port 2055 として届くポートを確かめる。exporter の transport udp とコレクターの待ち受けをそろえる。",
    },
    {
      id: "template-lost", l: "コレクターを再起動してテンプレートを忘れ、記録を読み解けない",
      after: 15,
      at: "col",
      steps: [
        { t: "12:10 にコレクターを更新のため再起動した。覚えていたテンプレートが消え、届いたデータセットの番号が何を表すか分からない。", path: ["rt", "vpn", "hqrt", "col"], on: ["col-recv", "col-tmpl", "col-decode", "col-msghdr"] },
        { ip: 4, t: "Set ID 256 の IPv4 の記録は、テンプレートが送り直されるまで読み解けずに捨てられる。", path: ["col"], on: ["col-tset", "col-ie", "rt-k-tuple"] },
        { ip: 6, t: "Set ID 257 の IPv6 の記録も同じ。IPv6 のテンプレートは IPv4 とは別なので、両方が届くまで欠ける。", path: ["col"], on: ["col-tset", "col-ie", "rt-v6flow"] },
        { t: "exporter が決めた間隔でテンプレートを送り直すと、その後の記録は読めるようになる。アナライザーでは 12:10 からの数分間の記録が抜け、トップトーカーの量が少なく出る。", path: ["rt", "vpn", "hqrt", "col", "hqrt", "ops"], on: ["rt-exporter", "rt-tmplresend", "col-top", "col-dash"] },
      ],
      check: "UDP ではテンプレートを決めた間隔で送り直す決まり（RFC 7011）。コレクターの「テンプレートがない記録」の数と、ルーターの show flow exporter templates を見る。exporter の template data timeout を短くすると欠ける時間が縮む。",
    },
    {
      id: "active-timeout", l: "アクティブタイムアウトが初期値の 30 分のまま（長い同期がまとめて遅れて出る）",
      after: 12,
      at: "rt",
      steps: [
        { t: "cache timeout active を設定し忘れ、初期値の 1800 秒のまま。同期のパケットは途切れず来るので、行はキャッシュに残り続け、30 分間何も書き出されない。", path: ["rt"], on: ["rt-cache", "rt-active", "rt-bytes"] },
        { t: "12:30 にやっと 30 分ぶん（約 15 GB）が1件の記録として届く。コレクターはそれを書き出した時刻の付近に積むので、グラフは 12:30 に回線の速さを超える山になり、12:00〜12:29 は空っぽになる。", path: ["rt", "vpn", "hqrt", "col"], on: ["rt-exporter", "col-agg", "col-bps"] },
        { t: "アナライザーの 12:00〜12:30 のトップトーカーに PC が出てこない。SNMP のグラフは 97% なのにフローの合計は少なく、数字が合わない。", path: ["col", "hqrt", "ops"], on: ["col-top", "nms-graph", "nms-limit"] },
      ],
      check: "show flow monitor MON4 で Active timeout の値を見る。cache timeout active 60 にして長いフローも1分ごとに記録を出させる（インターフェイスから monitor を外してから変える）。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    ip4: {
      title: "IPv4 ヘッダー（フローのキーになる欄）", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。"],
        ["ToS（DSCP／ECN）", 8, "フローのキーの1つ。同じ相手でも印が違えば別のフロー。"], ["全長", 16, "パケットの長さ。フローのバイト数はこれを足していく。"],
        ["識別子", 16, "フラグメントの断片どうしを見分ける番号。"], ["フラグ", 3, "DF と MF。"],
        ["フラグメントオフセット", 13, "断片の位置。"], ["TTL", 8, "ルーターを通るたびに1減る。"],
        ["プロトコル", 8, "フローのキーの1つ。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "フローのキー。10.30.1.25（支店の PC）。"], ["宛先IPアドレス", 32, "フローのキー。198.51.100.20（クラウド）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー（フローのキーになる欄）", src: [RFC(8200, "IPv6"), RFC(6437, "IPv6 のフローラベル")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "IPv4 の ToS にあたる。IPv6 の record ではキーにする。"],
        ["フローラベル", 20, "送信元が同じ流れに付ける印。ここでは collect だけでキーにしない。"], ["ペイロード長", 16, "基本ヘッダーの後ろの長さ。"],
        ["次ヘッダー", 8, "IPv4 のプロトコルにあたるキー。TCP は 6。"], ["ホップリミット", 8, "ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "フローのキー。2001:db8:30:1::25。"], ["宛先IPアドレス", 128, "フローのキー。2001:db8:cd::20。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー（フローの記録を運ぶ）", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "exporter が選んだ番号（例 50555）。"], ["宛先ポート", 16, "IPFIX は 4739。NetFlow v9 では 2055 などを慣例で使う。"],
        ["長さ", 16, "ヘッダーと IPFIX メッセージを合わせた長さ。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    ipfix: {
      title: "IPFIX メッセージのヘッダー", src: [RFC(7011, "IPFIX のプロトコル")],
      fields: [
        ["バージョン", 16, "10（0x000a）。NetFlow v9 では 9。"], ["長さ", 16, "ヘッダーとセットを合わせたメッセージ全体のバイト数。"],
        ["書き出した時刻", 32, "Export Time。exporter がメッセージを送った時刻（1970年からの秒）。"],
        ["シーケンス番号", 32, "それまでに送ったデータ記録の通し番号。飛べば記録が欠けた。"],
        ["観測ドメイン ID", 32, "Observation Domain ID。どの機器のどの観測点からの記録かを表す。"],
        ["セット", 0, "テンプレートセット（Set ID 2）・オプションテンプレートセット（3）・データセット（256 以上）が続く。"],
      ],
    },
    ipfixset: {
      title: "IPFIX のテンプレートセット", src: [RFC(7011, "IPFIX のプロトコル"), RFC(7012, "IPFIX の情報モデル")],
      fields: [
        ["Set ID", 16, "2 ならテンプレートセット。データセットなら Template ID と同じ番号（256 以上）。"], ["セットの長さ", 16, "このセットのバイト数。"],
        ["Template ID", 16, "このテンプレートの番号（256 以上）。IPv4 用は 256、IPv6 用は 257。"], ["欄の数", 16, "後ろに並ぶ欄の指定の数。"],
        ["E ビット", 1, "1 なら企業独自の情報要素（後ろに企業番号が付く）。"], ["情報要素の番号", 15, "例 8 sourceIPv4Address、27 sourceIPv6Address、1 octetDeltaCount。"],
        ["欄の長さ", 16, "データ記録の中でのこの欄のバイト数。IPv4 アドレスなら 4、IPv6 なら 16。"],
        ["次の欄の指定", 0, "番号と長さの組が、欄の数だけ続く。"],
      ],
    },
    nfv5: {
      title: "NetFlow v5 の記録（48 バイトの固定の形）", src: [V5FMT],
      fields: [
        ["srcaddr", 32, "送信元 IPv4 アドレス。"], ["dstaddr", 32, "宛先 IPv4 アドレス。"], ["nexthop", 32, "次のルーターのアドレス。"],
        ["input", 16, "入力インターフェイスの番号。"], ["output", 16, "出力インターフェイスの番号。"],
        ["dPkts", 32, "フローのパケット数。"], ["dOctets", 32, "フローのバイト数。"],
        ["First", 32, "最初のパケットの時刻（機器の起動からのミリ秒）。"], ["Last", 32, "最後のパケットの時刻。"],
        ["srcport", 16, "送信元ポート。"], ["dstport", 16, "宛先ポート。"], ["pad1", 8, "埋め草。"],
        ["tcp_flags", 8, "見た TCP のフラグの OR。"], ["prot", 8, "プロトコル番号。"], ["tos", 8, "ToS バイト。"],
        ["src_as", 16, "送信元の AS 番号。"], ["dst_as", 16, "宛先の AS 番号。"],
        ["src_mask", 8, "送信元のプレフィックス長。"], ["dst_mask", 8, "宛先のプレフィックス長。"], ["pad2", 16, "埋め草。"],
      ],
    },
  },
};
