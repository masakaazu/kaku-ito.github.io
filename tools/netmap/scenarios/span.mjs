/*
  シナリオ84：那覇の事務所で「社内システムが遅い」と言われ、スイッチの SPAN でパケットを写してキャプチャし、原因を見つける

  書き方は web.mjs の冒頭を見る（id・l・full・t・tc・ly・r・d・s・v・ip・rel・c・hdr）。
  通信は事務所の中だけで完結する（場所は1つ、海底ケーブルなどはなし）。
  主役は切り分けの進め方とパケットキャプチャ。原因は業務サーバーのポートのデュプレックスの不一致。

  例の値：社内の IPv4 は私設の 10.2.0.0/16（執務室 VLAN 10 が 10.2.10.0/24、サーバー VLAN 100 が 10.2.100.0/24）、
  IPv6 は RFC 3849 の 2001:db8::/32、MAC は RFC 7042 の 00:00:5E:00:53:xx、名前は example.jp。
  ポートの名前（Gi1/0/10 など）は Catalyst の書き方に合わせた例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const C_SPAN = { label: "Cisco「Network Management Configuration Guide, Cisco IOS XE Dublin 17.12.x（Catalyst 9300）— Configuring SPAN and RSPAN」", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-12/configuration_guide/nmgmt/b_1712_nmgmt_9300_cg/configuring_span_and_rspan.html" };
const C_ERSPAN = { label: "Cisco「Network Management Configuration Guide, Cisco IOS XE Dublin 17.12.x（Catalyst 9300）— Configuring ERSPAN」", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-12/configuration_guide/nmgmt/b_1712_nmgmt_9300_cg/configuring_erspan.html" };
const WS_TCP = { label: "Wireshark User's Guide「7.5. TCP Analysis」", href: "https://www.wireshark.org/docs/wsug_html_chunked/ChAdvTCPAnalysis.html" };
const WS_CF = { label: "Wireshark User's Guide「4.10. Filtering while capturing」（キャプチャフィルタ）", href: "https://www.wireshark.org/docs/wsug_html_chunked/ChCapCaptureFilterSection.html" };
const WS_DF = { label: "Wireshark User's Guide「6.4. Building Display Filter Expressions」（表示フィルタ）", href: "https://www.wireshark.org/docs/wsug_html_chunked/ChWorkBuildDisplayFilterSection.html" };
const WS_SAVE = { label: "Wireshark User's Guide「5.3. Saving Captured Packets」（pcapng と pcap）", href: "https://www.wireshark.org/docs/wsug_html_chunked/ChIOSaveSection.html" };
const WS_IO = { label: "Wireshark User's Guide「8.8. The I/O Graphs Window」", href: "https://www.wireshark.org/docs/wsug_html_chunked/ChStatIOGraphs.html" };
const DF_TCP = { label: "Wireshark「Display Filter Reference: Transmission Control Protocol」（tcp.analysis.*）", href: "https://www.wireshark.org/docs/dfref/t/tcp.html" };
const DF_DNS = { label: "Wireshark「Display Filter Reference: Domain Name System」（dns.time）", href: "https://www.wireshark.org/docs/dfref/d/dns.html" };
const TCPDUMP = { label: "tcpdump「tcpdump(1) man page」", href: "https://www.tcpdump.org/manpages/tcpdump.1.html" };
const TSHOOT = { label: "InformIT（Cisco Press）「Troubleshooting Methods for Cisco IP Networks — Structured Troubleshooting Approaches」", href: "https://www.informit.com/articles/article.aspx?p=2273070&seqNum=2" };
const C_PORT = { label: "Cisco「Troubleshoot Switch Port and Interface Problems」（デュプレックスの不一致・出力の破棄・clear counters）", href: "https://www.cisco.com/c/en/us/support/docs/switches/catalyst-6500-series-switches/12027-53.html" };
const C_ANEG = { label: "Cisco「Configure and Verify Ethernet 10/100/1000Mb Half/Full Duplex Auto-Negotiation」", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/ethernet/10561-3.html" };
const IEEE3 = { label: "IEEE 802.3 作業部会（Ethernet・オートネゴシエーション）", href: "https://www.ieee802.org/3/" };

export default {
  id: "span",
  order: 84,
  title: "那覇の事務所で「社内システムが遅い」と言われ、スイッチの SPAN でパケットをコピーしてキャプチャし、原因を見つける",
  lead: "ping と traceroute で範囲をしぼり、コアスイッチの SPAN で業務サーバーの通信を写して Wireshark で見る。再送の多さからポートのカウンターへ下り、デュプレックスの不一致を見つけるまで。",
  /* 区間。全部が那覇の事務所の中 */
  zones: [
    { id: "floor", label: "執務室（VLAN 10）", place: "naha", line: 0 },
    { id: "netroom", label: "ネットワーク室（コアとキャプチャ）", place: "naha", line: 0 },
    { id: "srv", label: "サーバー室（VLAN 100）", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の事務所1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "事務所の社内LAN", lon: 127.68, lat: 26.21, lab: "below" },
    ],
    sources: [
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    C_SPAN, C_ERSPAN, WS_TCP, WS_CF, WS_DF, WS_SAVE, WS_IO, DF_TCP, DF_DNS, TCPDUMP, TSHOOT, C_PORT, C_ANEG, IEEE3,
    RFC(9293, "TCP"), RFC(7323, "TCP の高速化の拡張（ウィンドウスケール）"), RFC(5681, "TCP の輻輳制御"), RFC(6298, "TCP の再送タイマー"),
    RFC(2018, "TCP の SACK"), RFC(2525, "TCP の実装でよくある問題"), RFC(792, "ICMP"), RFC(4443, "ICMPv6"),
    RFC(1393, "IP オプションを使う traceroute"), RFC(1035, "DNS の仕組み"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
  ],
  devices: [
    /* ---------------- 執務室 ---------------- */
    {
      id: "pc", l: "PC", full: "利用者の PC（総務部）", zone: "floor", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。業務システムはブラウザで開き、OS が名前解決と TCP/IP の処理をする。",
      s: [RFC(9293, "TCP")],
      r: "「社内システムが遅い」と申告した利用者の PC。ここから業務サーバー gyomu.example.jp への通信を調べる。",
      c: [
        {
          id: "pc-resp", l: "レスポンスタイム", ly: "L7", v: "画面が出るまで約8秒（ふだんは1秒）",
          r: "利用者の言う「遅い」を数字にする。いつから・誰が・どの操作で遅いかを聞き、切り分けの出発点にする。",
          rel: ["cap-tshoot"],
          c: [{ id: "pc-bottleneck", l: "ボトルネック", ly: "L7", r: "遅さを生んでいる1か所を探すのが目的。網・サーバー・PC のどこかを順に消していく。" }],
        },
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.2.10.21/24", v6: "2001:db8:2:10::21/64",
          r: "PC のアドレス。キャプチャでは送信元・宛先の IP でこの PC の通信を見分ける。",
        },
        { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.2.10.1", v6: "fe80::1", r: "業務サーバーは別の VLAN なので、コアスイッチの SVI へ渡す。", rel: ["csw-svi"] },
        { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "10.2.10.1 → 00:00:5E:00:53:01", r: "ゲートウェイの MAC アドレスを調べる。キャプチャの宛先 MAC がこの値になる。" },
        { id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では近隣要請と近隣広告でゲートウェイの MAC アドレスを調べる。" },
        {
          id: "pc-ping", l: "ping", ly: "L3",
          r: "分割統治の最初の一手。真ん中の L3 で業務サーバーまで届くかと往復時間を見る。",
          rel: ["cap-divide"],
          c: [
            {
              id: "pc-icmp", l: "ICMP", ly: "L3", ip: 4,
              r: "IPv4 の ping は ICMP のエコー要求と応答を使う。",
              c: [{
                id: "pc-echo", l: "Echo Request と Echo Reply", t: false, ly: "L3", v: "Type 8 → Type 0",
                d: "ICMP の問い合わせメッセージ。Echo Request（Type 8）を受けた相手は、同じ識別子・番号・データを入れた Echo Reply（Type 0）を返す。",
                s: [RFC(792, "ICMP")],
                r: "ping 10.2.100.20 が送る中身。返るまでの時間が往復時間になる。",
                c: [{ id: "hdr-icmp", hdr: "icmp" }],
              }],
            },
            {
              id: "pc-icmpv6", l: "ICMPv6", ly: "L3", ip: 6,
              r: "IPv6 の ping は ICMPv6 のエコー要求と応答を使う。",
              c: [{
                id: "pc-echo6", l: "Echo Request と Echo Reply（ICMPv6）", t: false, ly: "L3", v: "Type 128 → Type 129",
                d: "ICMPv6 の問い合わせメッセージ。Echo Request は Type 128、Echo Reply は Type 129。形は ICMP のものと同じ。",
                s: [RFC(4443, "ICMPv6")],
                r: "ping 2001:db8:2:100::20 が送る中身。",
              }],
            },
            { id: "pc-rtt", l: "RTT", ly: "L3", v: "1ミリ秒前後", r: "社内の往復は1ミリ秒前後。ここが速いなら、遅さの原因は往復の長さではない。" },
            { id: "pc-loss", l: "パケット損失", ly: "L3", v: "100回中 3回 落ちる", r: "ping -n 100 で時々返事がない。ふだんはゼロなので、どこかで落ちている手がかりになる。" },
          ],
        },
        {
          id: "pc-trace", l: "traceroute", full: "tracert と traceroute", t: "tracert と traceroute", ly: "L3",
          r: "途中のルーターを順に調べ、どこまで届いているかを見る。社内なのでコアスイッチを1台挟んで業務サーバーに着く。",
          c: [
            {
              id: "pc-ttl", l: "TTL", ly: "L3", ip: 4,
              r: "tracert は TTL を 1 から1つずつ増やして送る。TTL 1 はコアスイッチで 0 になる。",
              c: [{
                id: "pc-timeex", l: "Time Exceeded（ICMP Type 11）", t: false, ly: "L3", v: "10.2.10.1 から返る",
                d: "TTL が 0 になってパケットを捨てたルーターが、送り主へ返す ICMP のエラー。送り主はこの送信元を見て途中のルーターを知る。",
                s: [RFC(792, "ICMP")],
                r: "1ホップ目のコアスイッチがこれを返し、2つ目で業務サーバーが応答する。",
              }],
            },
            {
              id: "pc-hlim", l: "ホップリミット", ly: "L3", ip: 6,
              r: "IPv6 の traceroute（tracert -6・traceroute6）はホップリミットを 1 から増やす。",
              c: [{
                id: "pc-timeex6", l: "Time Exceeded（ICMPv6 Type 3）", t: false, ly: "L3", v: "2001:db8:2:10::1 から返る",
                d: "ホップリミットが 0 になってパケットを捨てたルーターが返す ICMPv6 のエラー。Type 3、Code 0。",
                s: [RFC(4443, "ICMPv6")],
                r: "IPv6 でも同じ道で、1ホップ目のコアスイッチが返す。",
              }],
            },
            {
              id: "pc-rfc1393", l: "IP オプションの traceroute", t: false, ly: "L3",
              d: "IP オプションに印を付けて1回だけ送り、途中のルーターが送り主へ報告する方式の提案。実験的な仕様で、広くは使われていない。",
              s: [RFC(1393, "IP オプションを使う traceroute")],
              r: "ふつうの tracert は TTL を増やす方式。RFC 1393 は別のやり方の提案として知っておく程度。",
            },
          ],
        },
        {
          id: "pc-dns", l: "DNS", ly: "L7",
          r: "業務システムを開く前に gyomu.example.jp の IP アドレスを社内の DNS サーバーに聞く。答えが遅いと画面も遅れる。",
          rel: ["dns-time"],
          c: [
            { id: "pc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "gyomu.example.jp → 10.2.100.20", r: "IPv4 のアドレスを問い合わせる。" },
            { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "gyomu.example.jp → 2001:db8:2:100::20", r: "IPv6 のアドレスを問い合わせる。" },
            { id: "pc-dnsport", l: "DNS とポート 53", ly: "L4", v: "UDP 53", r: "ふつうの問い合わせは UDP 53 番。キャプチャフィルタ port 53 で絞れる。" },
            { id: "pc-dnscache", l: "DNS キャッシュ", ly: "L7", r: "一度引いた答えは覚えておく。2回目から速いなら、最初の名前解決が遅い疑いがある。" },
            {
              id: "pc-dnsto", l: "DNS の再問い合わせ", t: false, ly: "L7",
              d: "DNS の答えが一定時間返らないとき、クライアントが同じ問い合わせを送り直したり、別の DNS サーバーに聞いたりすること。",
              s: [RFC(1035, "DNS の仕組み")],
              r: "答えが遅いと PC は待ってから送り直す。キャプチャでは同じ問い合わせが2回並ぶ。",
            },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "業務システムは TCP の上の HTTPS。遅さの手がかりの多くは TCP の動きに出る。",
          c: [
            {
              id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4",
              r: "SYN → SYN/ACK → ACK の時間を見ると、アプリの処理を含まない網の往復時間が分かる。",
              rel: ["cap-irtt"],
              c: [
                { id: "pc-syn", l: "SYN", ly: "L4", r: "PC が最初に送るセグメント。MSS・ウィンドウスケール・SACK の可否もここで知らせる。" },
                { id: "pc-ack", l: "ACK", ly: "L4", r: "SYN/ACK に ACK を返して接続ができる。SYN から SYN/ACK までが1往復。" },
              ],
            },
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "PC 側は空いた番号、業務サーバー側は HTTPS の 443 番。" },
            { id: "pc-seq", l: "シーケンス番号", ly: "L4", r: "同じ番号のセグメントがもう一度流れれば再送。Wireshark はこれで再送を見つける。" },
            { id: "pc-acknum", l: "確認応答番号", ly: "L4", r: "次に欲しいバイトの番号。同じ番号の ACK が続けば、途中が抜けている。" },
            { id: "pc-delack", l: "遅延 ACK", ly: "L4", r: "受け手は ACK を少し待ってまとめて返すことがある。ACK の遅れを網の遅れと見誤らない。" },
            {
              id: "pc-rwin", l: "ウィンドウサイズ", ly: "L4", v: "Window 512 × 256 ＝ 131072 バイト",
              r: "受け手がまだ受け取れる量。小さすぎると網が速くても待ちが増える。",
              c: [
                { id: "pc-wscale", l: "ウィンドウスケール", ly: "L4", v: "シフト 8（×256）", r: "SYN だけで知らせ合う。SYN を取り逃がすと Wireshark は本当のウィンドウを計算できない。" },
                { id: "pc-zerowin", l: "ゼロウィンドウ", ly: "L4", r: "受け手のアプリが読み取りに追いつかないと Window 0 を返す。網ではなく受け手の問題の印。", rel: ["app-rwin"] },
              ],
            },
            { id: "pc-mss", l: "MSS", ly: "L4", v: "1460バイト", r: "1つのセグメントに入れるデータの上限。I/O グラフの量を読むときの目安にもなる。" },
            { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグ・ウィンドウなどの欄。", s: [RFC(9293, "TCP")], r: "Wireshark はこの欄の値から再送・重複 ACK・ゼロウィンドウを判定する。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
          ],
        },
        {
          id: "pc-https", l: "HTTPS", ly: "TLS",
          r: "業務システムは HTTPS。キャプチャしても中身は暗号化されて読めないが、IP・ポート・時間・TCP の動きは見える。",
          c: [{ id: "pc-tls", l: "TLS", ly: "TLS", r: "中身が見えなくても、TCP の再送や待ち時間は TLS の外側に出るので切り分けには足りる。" }],
        },
        {
          id: "pc-encap", l: "カプセル化", ly: "L2",
          r: "HTTPS → TCP → IP → Ethernet の順に包む。Wireshark はこれを外側から順にほどいて表示する。",
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れる単位。宛先・送信元 MAC、タイプ、データ、FCS からなる。", s: [IEEE3], r: "SPAN の写しもこの形のまま届く。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、アドレス・TTL・プロトコルなどの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.2.10.21、宛先 10.2.100.20。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。アドレス・ホップリミット・次ヘッダーなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:2:10::21、宛先 2001:db8:2:100::20。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "asw", l: "フロアスイッチ", full: "執務室のアクセススイッチ（L2 スイッチ）", zone: "floor", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "執務室の PC をつなぎ、トランクでコアスイッチへ上げる。PC 側の通信を写したいときは RSPAN の出発点になる。",
      c: [
        { id: "asw-vlan", l: "VLAN", ly: "L2", v: "VLAN 10（執務室）", r: "PC は VLAN 10。業務サーバーの VLAN 100 とは L3 スイッチで分かれている。" },
        { id: "asw-access", l: "アクセスポート", ly: "L2", v: "Gi1/0/5", r: "PC がつながるポート。タグなしで VLAN 10 のフレームを出し入れする。" },
        { id: "asw-trunk", l: "トランクポート", ly: "L2", v: "Gi1/0/48 → コアスイッチ", r: "VLAN 10 と RSPAN 用の VLAN 900 をタグ付きでコアスイッチへ運ぶ。" },
        { id: "asw-table", l: "MACアドレステーブル", t: "MAC アドレステーブル", ly: "L2", r: "PC の MAC 00:00:5E:00:53:21 が Gi1/0/5 の先にいると覚える。どのポートを写すか決める手がかりにもなる。" },
        {
          id: "asw-rspan", l: "RSPAN の送信元", t: false, ly: "L2", v: "monitor session 2 source interface Gi1/0/5 both",
          d: "RSPAN で、写したいポートのあるスイッチ側の設定。写しを RSPAN 用の VLAN に入れて、別のスイッチへ運ぶ。",
          s: [C_SPAN],
          r: "PC のポートを写したいとき、このスイッチで写しを VLAN 900 に入れ、トランクでキャプチャ PC のいるコアスイッチへ送る。",
          rel: ["csw-rspan"],
          c: [{
            id: "asw-rspanvlan", l: "RSPAN VLAN", t: false, ly: "L2", v: "vlan 900 ／ remote-span",
            d: "RSPAN の写しだけを運ぶために remote-span を付けて作る VLAN。トランクの上を流れ、MAC アドレスの学習はしない。",
            s: [C_SPAN],
            r: "写しを運ぶ専用の VLAN。ふつうの通信は入れない。",
          }],
        },
      ],
    },

    /* ---------------- ネットワーク室 ---------------- */
    {
      id: "csw", l: "コアスイッチ", full: "コアスイッチ（L3 スイッチ、SPAN を設定する）", zone: "netroom", col: 0, row: 1, icon: "router", t: "L3スイッチ",
      r: "VLAN 10 と VLAN 100 の間をルーティングする。業務サーバーのポートを SPAN で写し、キャプチャ PC へ出す。",
      c: [
        { id: "csw-svi", l: "SVI", ly: "L3", v4: "10.2.10.1／10.2.100.1", v6: "2001:db8:2:10::1／2001:db8:2:100::1", r: "VLAN ごとのゲートウェイ。PC と業務サーバーの両方から見た出口。" },
        {
          id: "csw-rt", l: "VLAN間ルーティング", ly: "L3",
          r: "VLAN 10 から VLAN 100 へ転送する。ここを越えると MAC が付け替わり、TTL が1減る。",
          c: [{
            id: "csw-macrw", l: "MAC の付け替え", t: false, ly: "L2",
            d: "ルーターがパケットを転送するとき、宛先 MAC を次の機器の MAC に、送信元 MAC を自分の出口の MAC に付け替えること。IP アドレスは変わらない。",
            s: [RFC(791, "IPv4")],
            r: "どこで写したかによって、キャプチャに見える MAC が変わる。業務サーバー側で写せば送信元はコアスイッチの MAC。",
          }],
        },
        {
          id: "csw-span", l: "SPAN", ly: "L2",
          r: "業務サーバーのポートを通るフレームの写しを、キャプチャ PC のポートへ出す。ふつうの転送には手を出さない。",
          rel: ["cap-ws"],
          c: [
            {
              id: "csw-src", l: "送信元ポート（SPAN）", t: false, ly: "L2", v: "Gi1/0/10（業務サーバー）・Gi1/0/11（DNS サーバー）",
              d: "SPAN で写す元のポート。物理ポート・EtherChannel・VLAN を選べるが、1つのセッションでポートと VLAN は混ぜられない。",
              s: [C_SPAN],
              r: "業務サーバーと DNS サーバーのポートを写す。PC の申告に関わる通信がここを必ず通る。",
              c: [
                {
                  id: "csw-dir", l: "方向（rx・tx・both）", t: false, ly: "L2", v: "both（既定）",
                  d: "SPAN で写す向き。rx はそのポートが受けたフレーム、tx は送ったフレーム、both は両方。",
                  s: [C_SPAN],
                  r: "往きと帰りの両方を見たいので both。片方だけだと ACK や再送の対応が追えない。",
                },
                {
                  id: "csw-srcvlan", l: "送信元を VLAN にする（VSPAN）", t: false, ly: "L2", v: "source vlan 100",
                  d: "SPAN の送信元に VLAN を指定し、その VLAN の全部のポートの通信を写すこと。",
                  s: [C_SPAN],
                  r: "広く写せるが量が増え、宛先ポートがあふれやすい。",
                },
              ],
            },
            {
              id: "csw-dst", l: "宛先ポート（ミラーポート）", t: "ミラーポート", ly: "L2", v: "Gi1/0/48（キャプチャ PC）",
              r: "写しを出すポート。キャプチャ PC をここにつなぐ。物理ポートだけで、送信元ポートとは兼ねられない。",
              c: [
                {
                  id: "csw-dststp", l: "宛先ポートの決まり", t: false, ly: "L2",
                  d: "SPAN の宛先ポートは、セッション中は STP などの L2 プロトコルに加わらず、入ってくる通信も受け付けない。",
                  s: [C_SPAN],
                  r: "キャプチャ PC はこのポートでは通信できない。ファイルの持ち出しは別のポートでする。",
                },
                {
                  id: "csw-oversub", l: "ミラー先のあふれ", t: false, ly: "L2",
                  d: "写す量が宛先ポートの速度を超えると、入りきらない写しは捨てられる。たとえば 100Mbps のポートを 10Mbps の宛先で写すと落ちる。ふつうの転送には影響しない。",
                  s: [C_SPAN],
                  r: "both で写すと往きと帰りの合計になる。1Gbps の宛先に 1Gbps の送信元を both で写すとあふれることがある。",
                  rel: ["cap-prevnc"],
                },
              ],
            },
            {
              id: "csw-session", l: "monitor session", t: false, ly: "L2", v: "monitor session 1 source interface Gi1/0/10 - 11 both ／ destination interface Gi1/0/48",
              d: "Catalyst で SPAN のセッションを作るコマンド。番号ごとに送信元と宛先を決める。",
              s: [C_SPAN],
              r: "このシナリオのセッション1。終わったら no monitor session 1 で消す。",
              c: [{
                id: "csw-showmon", l: "show monitor session", t: false, ly: "L2", v: "show monitor session 1",
                d: "SPAN のセッションの送信元・宛先・方向を表示して確かめるコマンド。",
                s: [C_SPAN],
                r: "写す向きとポートが合っているかをキャプチャの前に確かめる。",
              }],
            },
            {
              id: "csw-rspan", l: "RSPAN", t: false, ly: "L2", v: "monitor session 2 source remote vlan 900",
              d: "Remote SPAN。別のスイッチのポートの写しを、remote-span の VLAN でトランク越しに運んで、このスイッチの宛先ポートに出す。",
              s: [C_SPAN],
              r: "フロアスイッチの PC のポートを写すときに使う。L2 でつながったスイッチどうしに限る。",
              rel: ["asw-rspan"],
              c: [{
                id: "csw-rspandst", l: "RSPAN の宛先セッション", t: false, ly: "L2", v: "destination interface Gi1/0/48",
                d: "RSPAN VLAN で届いた写しを、宛先ポートへ出すためのセッション。写しを受けるスイッチで設定する。",
                s: [C_SPAN],
                r: "VLAN 900 の写しをキャプチャ PC の Gi1/0/48 に出す。",
              }],
            },
            {
              id: "csw-erspan", l: "ERSPAN", t: false, ly: "L3",
              d: "Encapsulated Remote SPAN。写しを GRE で包んだ IP パケットにして、ルーター越しの離れた機器へ送る。",
              s: [C_ERSPAN],
              r: "東京の運用チームが那覇の通信を見たいときなど、L3 を越えるときに使う。今回は同じ部屋なので使わない。",
              c: [
                { id: "csw-gre", l: "GRE", ly: "L3", r: "写したフレームを丸ごと包む外側のヘッダー。外側の送信元は origin ip address で決める。" },
                {
                  id: "csw-erspanid", l: "ERSPAN ID", t: false, ly: "L3", v: "erspan-id 10",
                  d: "ERSPAN の流れを見分ける番号。送り側と受け側のセッションで同じ値にそろえる。",
                  s: [C_ERSPAN],
                  r: "受け側が、どの写しの流れかを見分ける。",
                },
              ],
            },
          ],
        },
        {
          id: "csw-intf", l: "show interfaces", ly: "L2", v: "show interfaces Gi1/0/10",
          r: "ボトムアップで物理層とデータリンク層を見るコマンド。業務サーバーのポートのカウンターを確かめる。",
          c: [
            {
              id: "csw-inerr", l: "入力エラー", ly: "L2", v: "input errors 1873",
              r: "受信で壊れていたフレームの合計。全二重の側で増え続けていれば、デュプレックスの不一致やケーブルを疑う。",
              c: [
                { id: "csw-crc", l: "CRC", tc: ["ccna"], ly: "L2", v: "CRC 1650", r: "FCS が合わなかったフレームの数。ケーブルの傷や雑音、デュプレックスの不一致で増える。" },
                { id: "csw-runt", l: "ラント", tc: ["ccna"], ly: "L2", v: "runts 210", r: "64 バイトに満たないフレーム。半二重の業務サーバーが衝突で送るのをやめた切れ端がこれになる。" },
                { id: "csw-fcs", l: "FCS", ly: "L2", r: "フレームの最後の4バイト。スイッチはこれで壊れたフレームを見つけて捨てる。捨てたフレームは SPAN にもふつう写らない。" },
              ],
            },
            {
              id: "csw-late", l: "レイトコリジョン", ly: "L2", v: "スイッチ側は 0（業務サーバー側で増える）",
              r: "半二重で動く側（業務サーバー）だけが数える。全二重のスイッチ側では 0 のままなので、両側のカウンターを見比べる。",
              c: [{ id: "csw-coll", l: "コリジョン", ly: "L2", r: "半二重で同時に送ると起きる。全二重のリンクでは本来起きない。" }],
            },
            { id: "csw-status", l: "show interfaces status", ly: "L2", v: "Gi1/0/10 connected 100 full 100", r: "速度と二重モードを1行で見る。a- が付けばオートネゴシエーションで決まった値、付かなければ固定。" },
            {
              id: "csw-outdrop", l: "出力の破棄", t: false, ly: "L2", v: "Total output drops",
              d: "出口のキューに入りきらず捨てたフレームの数。show interfaces の出力に出る。",
              s: [C_PORT, C_SPAN],
              r: "SPAN の宛先 Gi1/0/48 でこれが増えていれば、写しがあふれて落ちている。",
            },
            {
              id: "csw-clear", l: "clear counters", t: false, ly: "L2", v: "clear counters Gi1/0/10",
              d: "インタフェースのカウンターを 0 に戻すコマンド。戻したあと増えるかどうかで、今起きている問題かを見分ける。",
              s: [C_PORT],
              r: "直したあとに 0 に戻し、エラーが増えないことを確かめる。",
            },
          ],
        },
        {
          id: "csw-duplex", l: "二重モードの不一致", ly: "L2",
          r: "今回の原因。スイッチの Gi1/0/10 は前のサーバーのときに 100Mbps 全二重に固定したまま、入れ替えた業務サーバーは自動で、半二重に落ちていた。",
          rel: ["app-nic"],
          c: [
            { id: "csw-full", l: "全二重", ly: "L2", r: "スイッチ側。送りと受けを同時にするので、衝突を気にせず送る。" },
            { id: "csw-half", l: "半二重", ly: "L2", r: "業務サーバー側。受けている最中に送ると衝突とみなして送るのをやめ、あとで送り直す。" },
            {
              id: "csw-autoneg", l: "オートネゴシエーション", ly: "L2",
              r: "相手が固定でネゴシエーションに答えないと、速度は信号から分かっても二重モードは分からない。",
              c: [{
                id: "csw-pardet", l: "パラレル検出", t: false, ly: "L2",
                d: "相手がオートネゴシエーションをしないとき、信号の形から速度だけを決める仕組み。10M・100M では二重モードが分からないので半二重になる。",
                s: [IEEE3, C_ANEG],
                r: "業務サーバーはこれで 100Mbps 半二重に決まり、全二重に固定したスイッチと食い違った。",
              }],
            },
          ],
        },
      ],
    },
    {
      id: "cap", l: "キャプチャPC", full: "担当者のキャプチャ用ノート PC（Wireshark）", zone: "netroom", col: 1, row: 1, icon: "device-laptop", t: false,
      d: "SPAN の宛先ポートにつなぎ、写されたフレームを取り込んで解析するパソコン。",
      s: [C_SPAN, WS_SAVE],
      r: "担当者が持ち込んだノート PC。コアスイッチの Gi1/0/48 につなぎ、写しを Wireshark で見る。",
      c: [
        {
          id: "cap-ws", l: "Wireshark", ly: "L7",
          r: "写されたフレームを取り込み、層ごとにほどいて表示する。TCP の再送なども自動で印を付ける。",
          c: [
            {
              id: "cap-promisc", l: "プロミスキャスモード", t: false, ly: "L2",
              d: "NIC が自分宛てでないフレームも捨てずに受け取るモード。キャプチャのときに使う。",
              s: [TCPDUMP],
              r: "写しの宛先 MAC は PC や業務サーバーのもの。このモードでないと捨ててしまう。",
            },
            {
              id: "cap-cfilter", l: "キャプチャフィルタ", t: false, ly: "L7", v4: "host 10.2.100.20 or port 53", v6: "host 2001:db8:2:100::20 or port 53",
              d: "取り込む前にふるい分ける条件。libpcap の書き方（host・port・tcp など）で書き、合わないパケットは保存しない。",
              s: [WS_CF],
              r: "業務サーバーと DNS の通信だけを取り込み、ファイルを小さく、関係ない人の通信を残さない。",
            },
            {
              id: "cap-dfilter", l: "表示フィルタ", t: false, ly: "L7", v: "tcp.analysis.flags",
              d: "取り込んだあとで表示するパケットを絞る条件。ip.addr == 10.2.100.20 のように欄の名前と比べる演算子で書く。キャプチャフィルタとは書き方が違う。",
              s: [WS_DF],
              r: "tcp.analysis.flags で再送や重複 ACK など、気になるパケットだけを並べる。",
              c: [{
                id: "cap-dnstime", l: "dns.time", t: false, ly: "L7", v: "dns.time > 0.5",
                d: "Wireshark が DNS の応答に付ける欄。対応する問い合わせから応答までの時間。",
                s: [DF_DNS],
                r: "名前解決に時間がかかっていないかを一目で見る。",
              }],
            },
            {
              id: "cap-pcapng", l: "pcapng", t: false, ly: "L7", v: "naha-gyomu-20261226.pcapng",
              d: "Wireshark の標準の保存形式。複数のインタフェースやコメントも入れられる。Wireshark 1.8 からはこれが既定。",
              s: [WS_SAVE],
              r: "取ったパケットを保存し、あとで見返したりほかの人に渡したりする。",
              c: [{
                id: "cap-pcap", l: "pcap", t: false, ly: "L7",
                d: "libpcap が使う、古くからのキャプチャファイルの形式。tcpdump など多くの道具が読み書きできる。",
                s: [WS_SAVE],
                r: "tcpdump で取ったファイルもこの形で Wireshark に読み込める。",
              }],
            },
            {
              id: "cap-tcpdump", l: "tcpdump", t: false, ly: "L7", v: "tcpdump -i eth0 -n -w span.pcap host 10.2.100.20",
              d: "コマンドで動くパケットキャプチャの道具。-i でインタフェース、-n で名前に直さない、-w でファイルに書く。条件は pcap-filter の書き方。",
              s: [TCPDUMP],
              r: "画面のない Linux のサーバーで取るときに使う。業務サーバーの上で取って、SPAN の結果と比べてもよい。",
            },
            {
              id: "cap-ts", l: "タイムスタンプ（キャプチャ）", t: false, ly: "L7", v: "tcp.time_delta",
              d: "キャプチャした時刻。Wireshark は同じ TCP の流れの中で前のパケットからの時間（tcp.time_delta）も出せる。",
              s: [DF_TCP],
              r: "どこで時間が空いたかを見る。PC の時計は NTP で合わせておき、サーバーのログと突き合わせる。",
            },
          ],
        },
        {
          id: "cap-tcpa", l: "TCP の解析", t: false, ly: "L4",
          d: "Wireshark が TCP のシーケンス番号・確認応答番号・ウィンドウを追いかけ、再送や重複 ACK などに印を付ける機能。",
          s: [WS_TCP],
          r: "原因探しの中心。印の種類と、どちら向きに多いかを見る。",
          c: [
            {
              id: "cap-irtt", l: "iRTT", t: false, ly: "L4", v: "tcp.analysis.initial_rtt ＝ 0.0012 秒",
              d: "Wireshark が 3ウェイハンドシェイクから計る、初めの往復時間。",
              s: [WS_TCP, DF_TCP],
              r: "1.2 ミリ秒と短い。網の往復は速く、遅さは別の原因と分かる。",
            },
            {
              id: "cap-retrans", l: "再送", ly: "L4", v: "tcp.analysis.retransmission",
              r: "業務サーバーから PC への向きで再送がたくさん出る。届かなかったセグメントを送り直している。",
              c: [
                { id: "cap-dupack", l: "重複 ACK", ly: "L4", v: "tcp.analysis.duplicate_ack", r: "PC が同じ確認応答番号の ACK を続けて返す。途中のセグメントが抜けた印。" },
                { id: "cap-fastre", l: "高速再送", ly: "L4", v: "tcp.analysis.fast_retransmission", r: "重複 ACK を受けた業務サーバーがタイマーを待たずに送り直す。" },
                { id: "cap-sack", l: "SACK", ly: "L4", r: "PC が受け取れた範囲を知らせるので、業務サーバーは抜けた分だけを送り直せる。" },
                {
                  id: "cap-prevnc", l: "Previous segment not captured", t: false, ly: "L4",
                  d: "Wireshark の印。前のセグメントがキャプチャに入っていない。本当に落ちたのか、取りこぼしたのかはこれだけでは分からない。",
                  s: [WS_TCP],
                  r: "SPAN の宛先があふれたときにも出る。網の損失と見誤らない。",
                },
                {
                  id: "cap-unseen", l: "ACKed unseen segment", t: false, ly: "L4",
                  d: "Wireshark の印。キャプチャに入っていないセグメントへの ACK が来た。相手には届いているので、取りこぼしはキャプチャ側。",
                  s: [WS_TCP],
                  r: "これが多ければ、写しが落ちていると分かる。",
                },
              ],
            },
            {
              id: "cap-wfull", l: "Window Full", t: false, ly: "L4", v: "tcp.analysis.window_full",
              d: "Wireshark の印。送ったデータが相手の知らせたウィンドウをちょうど使い切った。",
              s: [WS_TCP, DF_TCP],
              r: "これやゼロウィンドウが多ければ受け手側が遅い。今回は出ていない。",
            },
          ],
        },
        {
          id: "cap-io", l: "I/O グラフ", t: false, ly: "L7",
          d: "Wireshark で、時間ごとのパケット数やバイト数をグラフにする画面。線ごとに表示フィルタを付けられる。",
          s: [WS_IO],
          r: "流れる量と、再送の線（tcp.analysis.retransmission）を重ねると、再送のたびに量が落ちるのが見える。",
          c: [{ id: "cap-throughput", l: "スループット", ly: "L7", v: "ふだん 90Mbps → 今は 5〜20Mbps", r: "再送のたびに TCP が送る量を絞るので、ぎざぎざに落ちる。" }],
        },
        {
          id: "cap-tshoot", l: "障害の切分け", ly: "L7",
          r: "どの層・どの区間が悪いかを順に狭める。今回は分割統治 → キャプチャ → ボトムアップの順に進む。",
          c: [
            {
              id: "cap-osi", l: "OSI基本参照モデル", ly: "L7",
              r: "切り分けの物差し。どの層から調べるかで進め方が決まる。",
              c: [
                { id: "cap-l1", l: "物理層", ly: "L2", r: "ケーブル・速度・二重モード。今回の原因はここ。" },
                { id: "cap-l2", l: "データリンク層", ly: "L2", r: "フレーム・MAC・FCS。CRC エラーやラントのカウンターで見る。" },
                { id: "cap-l3", l: "ネットワーク層", ly: "L3", r: "IP と経路。ping と traceroute で確かめる。" },
                { id: "cap-l4", l: "トランスポート層", ly: "L4", r: "TCP の再送・ウィンドウ。キャプチャで見る。" },
                { id: "cap-l7", l: "アプリケーション層", ly: "L7", r: "業務システムと DNS。応答時間やサーバーのログで見る。" },
              ],
            },
            {
              id: "cap-divide", l: "分割統治（切り分け）", t: false, ly: "L7",
              d: "OSI の真ん中、ふつうはネットワーク層から始める切り分け。ping が通れば下の層は動いているとみて上を、通らなければ下を調べる。",
              s: [TSHOOT],
              r: "最初に ping。通るので L1〜L3 は一応動いていると見て、TCP をキャプチャで見る。",
            },
            {
              id: "cap-bottomup", l: "ボトムアップ（切り分け）", t: false, ly: "L2",
              d: "物理層から順に上の層へ調べていく切り分け。機器やケーブルの故障が疑わしいときに向くが、広い網では時間がかかる。",
              s: [TSHOOT],
              r: "再送が業務サーバー側に偏っていたので、そのポートの物理層とカウンターから見直す。",
            },
            {
              id: "cap-topdown", l: "トップダウン（切り分け）", t: false, ly: "L7",
              d: "アプリケーション層から下の層へ調べていく切り分け。上の層の問題が疑わしいときに向く。",
              s: [TSHOOT],
              r: "アプリのログやエラー画面から入る方法。今回はアプリの処理時間に異常がなかったので使わない。",
            },
            { id: "cap-baseline", l: "ベースライン", tc: ["ccna"], ly: "L7", r: "ふだんのスループットや再送の割合を知っていれば、今が異常かどうかすぐ比べられる。" },
          ],
        },
        {
          id: "cap-privacy", l: "個人情報", ly: "L7",
          r: "キャプチャには社員の名前・アドレス・見たページなどが入りうる。業務の目的に限って取り、扱いを決めておく。",
          c: [
            { id: "cap-sniff", l: "スニッフィング", ly: "L7", r: "キャプチャは盗聴と同じ技術。許可を得て、決まった担当者だけが行う。" },
            {
              id: "cap-snaplen", l: "スナップ長", t: false, ly: "L7", v: "tcpdump -s 128",
              d: "1つのパケットから取り込むバイト数の上限。小さくすると上の層の中身が残らない。",
              s: [TCPDUMP],
              r: "ヘッダーだけで足りるなら先頭だけを取り、中身を残さない。",
            },
            {
              id: "cap-keep", l: "キャプチャファイルの保管", t: false, ly: "L7",
              d: "取ったファイルを見られる人・置き場所・保存期間を決めて管理すること。",
              s: [WS_SAVE],
              r: "メールやチャットに貼らず、決まった場所に置く。",
              c: [
                { id: "cap-encrypt", l: "暗号化", ly: "L7", r: "pcapng はそのまま読めるので、暗号化した置き場所に入れる。" },
                {
                  id: "cap-delete", l: "保存期間と消去", t: false, ly: "L7", v: "解決後30日で消去（例）",
                  d: "利用する必要がなくなった個人データを遅滞なく消すこと。個人情報保護法では努力義務。持ち続けるほど漏れたときの害が大きくなる。",
                  s: [{ label: "個人情報保護委員会「個人情報保護法ガイドライン（通則編）」", href: "https://www.ppc.go.jp/personalinfo/legal/guidelines_tsusoku/" }],
                  r: "原因が分かり報告を書いたら、決めた期間で消す。",
                },
              ],
            },
          ],
        },
        {
          id: "cap-tap", l: "ネットワークタップ", t: false, ly: "L2",
          d: "ケーブルの途中に入れて、流れる信号をそのまま取り出す専用の機器。スイッチの設定を変えずに取れる。",
          s: [C_SPAN],
          r: "SPAN の代わりの手段。スイッチが捨てる壊れたフレームや、あふれで落ちる写しの心配が少ない。",
          c: [
            {
              id: "cap-tapvs", l: "SPAN との違い", t: false, ly: "L2",
              d: "SPAN はスイッチが処理したあとの写しで、設定だけで使えるが、あふれると落ちたり壊れたフレームが写らなかったりする。タップは線を一度切って入れる必要があるが、そのままの信号を取れる。",
              s: [C_SPAN],
              r: "今回は工事なしで始めたいので SPAN。L1 の問題を深く見るならタップを使う。",
            },
          ],
        },
      ],
    },

    /* ---------------- サーバー室 ---------------- */
    {
      id: "dns", l: "DNSサーバー", full: "社内の DNS サーバー（ns1.example.jp）", zone: "srv", col: 0, row: 1, icon: "address-book", t: "DNS サーバー",
      r: "社内の名前を答える。SPAN でこのポートも写し、答えの速さを確かめる。",
      c: [
        { id: "dns-rec", l: "社内ゾーンのレコード", t: false, ly: "L7", v4: "gyomu IN A 10.2.100.20", v6: "gyomu IN AAAA 2001:db8:2:100::20", d: "DNS サーバーが持つ、名前とアドレスの対応。", s: [RFC(1035, "DNS の仕組み")], r: "業務サーバーの名前とアドレス。" },
        { id: "dns-addr", l: "DNS サーバーのアドレス", t: false, ly: "L3", v4: "10.2.100.53", v6: "2001:db8:2:100::53", d: "端末が名前を問い合わせる先の IP アドレス。", s: [RFC(1035, "DNS の仕組み")], r: "PC の DNS サーバーの設定に入っている。" },
        {
          id: "dns-time", l: "DNS の応答時間", t: false, ly: "L7", v: "0.8 ミリ秒",
          d: "問い合わせを受けてから答えを返すまでの時間。キャプチャでは問い合わせと応答の時刻の差で見る。",
          s: [DF_DNS],
          r: "1ミリ秒に届かず速い。名前解決は遅さの原因ではないと消せる。",
          rel: ["cap-dnstime"],
        },
        { id: "dns-rcode", l: "応答コード", t: false, ly: "L7", v: "NOERROR（0）", d: "DNS の応答のヘッダーにある、結果を表す4ビットの値。0 は成功、3 は名前がない（NXDOMAIN）。", s: [RFC(1035, "DNS の仕組み")], r: "エラーなく答えている。" },
        { id: "dns-udp", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサム。", s: [RFC(768, "UDP")], r: "DNS の問い合わせは UDP 53 番で運ぶ。", c: [{ id: "hdr-udp", hdr: "udp" }] },
      ],
    },
    {
      id: "app", l: "業務サーバー", full: "業務サーバー（gyomu.example.jp）", zone: "srv", col: 1, row: 1, icon: "server", t: false,
      d: "社内の業務システム（Web アプリケーション）とファイル共有を動かすサーバー。",
      s: [RFC(9293, "TCP")],
      r: "利用者が「遅い」と言った業務システムの置き場所。コアスイッチの Gi1/0/10 につながる。",
      c: [
        { id: "app-ip", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.2.100.20", v6: "2001:db8:2:100::20", r: "キャプチャフィルタや表示フィルタで、このアドレスを条件にする。" },
        {
          id: "app-nic", l: "NIC", ly: "L2", v: "自動（オートネゴシエーション）",
          r: "サーバーを入れ替えたとき NIC は自動のまま。スイッチ側の固定の設定が前のサーバーのときから残っていた。",
          c: [
            {
              id: "app-ethtool", l: "ethtool", t: false, ly: "L2", v: "Speed: 100Mb/s ／ Duplex: Half ／ Auto-negotiation: on",
              d: "Linux で NIC の速度・二重モード・オートネゴシエーションを表示したり変えたりするコマンド。ethtool -S でエラーのカウンターも見られる。",
              s: [{ label: "Linux man-pages「ethtool(8)」", href: "https://man7.org/linux/man-pages/man8/ethtool.8.html" }],
              r: "サーバー側で決まった値を確かめる。半二重の側なので、ethtool -S では衝突の数が増えている。",
            },
          ],
        },
        {
          id: "app-web", l: "Web サーバー（業務システム）", t: false, ly: "L7", v: "TCP 443",
          d: "ブラウザからの HTTPS の要求を受けて画面を返すサーバーのソフトウェア。",
          s: [RFC(9293, "TCP")],
          r: "業務システムの画面を返す。",
          c: [
            { id: "app-port", l: "ウェルノウンポート", ly: "L4", v: "443（HTTPS）", r: "業務サーバーが待ち受ける番号。表示フィルタ tcp.port == 443 で絞れる。" },
            {
              id: "app-log", l: "アクセスログの処理時間", t: false, ly: "L7", v: "1要求 30ミリ秒",
              d: "Web サーバーが要求ごとに記録する、受けてから返し終わるまでの時間。",
              s: [RFC(9293, "TCP")],
              r: "サーバーの中の処理は速い。遅さは網の中にあると分かる。",
            },
          ],
        },
        { id: "app-rwin", l: "受信バッファ", t: false, ly: "L4", d: "TCP が受け取ったデータをアプリが読むまでためておく場所。空きの量がウィンドウとして相手に知らされる。", s: [RFC(9293, "TCP")], r: "アプリの読み出しが遅れて埋まると、ゼロウィンドウを返す。", rel: ["pc-zerowin"] },
        {
          id: "app-rto", l: "再送タイマー（RTO）", t: false, ly: "L4", v: "最小1秒",
          d: "ACK が返らないときに再送するまでの待ち時間。往復時間から計算し、下限は1秒が推奨。時間切れのたびに倍に延ばす。",
          s: [RFC(6298, "TCP の再送タイマー")],
          r: "重複 ACK が足りずにタイマー切れで再送すると、1秒以上止まる。画面の遅れはこれが重なったもの。",
        },
        {
          id: "app-cwnd", l: "輻輳制御", ly: "L4",
          r: "再送が起きると混んでいると判断して、送る量（輻輳ウィンドウ）を減らす。",
          c: [{ id: "app-ss", l: "スロースタート", ly: "L4", r: "タイマー切れのあとは少しの量から増やし直すので、立ち上がりが遅い。" }],
        },
      ],
    },
  ],
  links: [
    ["pc", "asw"], ["asw", "csw"], ["csw", "cap"], ["csw", "dns"], ["csw", "app"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "総務部の利用者から「社内システムが遅い。画面が出るまで8秒かかる」と連絡が来る。担当者は、いつから・誰が・どの操作かを聞き、切り分けの進め方を決める。", path: ["pc"], on: ["pc-resp", "pc-bottleneck", "cap-tshoot", "cap-osi", "cap-baseline"] },
    { ip: 4, t: "分割統治で、真ん中のネットワーク層から始める。PC から ping 10.2.100.20。往復は1ミリ秒前後だが、100回中3回返事がない。", path: ["pc", "asw", "csw", "app", "csw", "asw", "pc"], pk: [
      { seg: ["pc", "csw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.2.10.21", dip: "10.2.100.20", ttl: "128", "ICMP": "Echo Request（Type 8）", note: "Windows の PC は TTL 128 で送る。" },
      { seg: ["csw", "app"], dmac: "00:00:5E:00:53:64", smac: "00:00:5E:00:53:02", sip: "10.2.10.21", dip: "10.2.100.20", ttl: "127", "ICMP": "Echo Request（Type 8）", note: "コアスイッチで VLAN 100 へルーティング。MAC が付け替わり、TTL が1減る。" },
      { seg: ["app", "csw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:64", sip: "10.2.100.20", dip: "10.2.10.21", ttl: "64", "ICMP": "Echo Reply（Type 0）", note: "業務サーバー（Linux）は TTL 64 で返す。" },
    ], on: ["cap-divide", "pc-ping", "pc-icmp", "pc-echo", "pc-rtt", "pc-loss", "pc-arp", "pc-gw"] },
    { ip: 6, t: "分割統治で、真ん中のネットワーク層から始める。PC から ping 2001:db8:2:100::20。往復は1ミリ秒前後だが、100回中3回返事がない。", path: ["pc", "asw", "csw", "app", "csw", "asw", "pc"], pk: [
      { seg: ["pc", "csw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:2:10::21", dip: "2001:db8:2:100::20", ttl: "128", "ICMPv6": "Echo Request（Type 128）" },
      { seg: ["csw", "app"], dmac: "00:00:5E:00:53:64", smac: "00:00:5E:00:53:02", sip: "2001:db8:2:10::21", dip: "2001:db8:2:100::20", ttl: "127", "ICMPv6": "Echo Request（Type 128）", note: "IPv6 でも MAC が付け替わり、ホップリミットが1減る。アドレスは変わらない。" },
      { seg: ["app", "csw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:64", sip: "2001:db8:2:100::20", dip: "2001:db8:2:10::21", ttl: "64", "ICMPv6": "Echo Reply（Type 129）" },
    ], on: ["cap-divide", "pc-ping", "pc-icmpv6", "pc-echo6", "pc-rtt", "pc-loss", "pc-ndp", "pc-gw"] },
    { ip: 4, t: "tracert 10.2.100.20。TTL 1 のパケットはコアスイッチで 0 になり、Time Exceeded が 10.2.10.1 から返る。2つ目で業務サーバーに着く。道に寄り道はない。", path: ["pc", "asw", "csw", "asw", "pc"], on: ["pc-trace", "pc-ttl", "pc-timeex", "pc-rfc1393", "csw-svi"] },
    { ip: 6, t: "tracert -6 2001:db8:2:100::20。ホップリミット 1 はコアスイッチで 0 になり、ICMPv6 の Time Exceeded（Type 3）が返る。2つ目で業務サーバーに着く。", path: ["pc", "asw", "csw", "asw", "pc"], on: ["pc-trace", "pc-hlim", "pc-timeex6", "csw-svi"] },
    { t: "L3 は届いているので、上の TCP の動きを見る。担当者はキャプチャ用のノート PC を、コアスイッチの空きポート Gi1/0/48 につなぐ。", path: ["cap", "csw"], on: ["cap-ws", "csw-dst", "cap-tap", "cap-tapvs"] },
    { t: "コアスイッチに SPAN を設定する。送信元は業務サーバーの Gi1/0/10 と DNS サーバーの Gi1/0/11、方向は both、宛先は Gi1/0/48。show monitor session 1 で確かめる。宛先ポートは STP に加わらず、受信もしなくなる。", path: ["csw"], on: ["csw-span", "csw-session", "csw-src", "csw-dir", "csw-dst", "csw-dststp", "csw-showmon"] },
    { t: "PC 側のポートも写したいときは RSPAN にする。フロアスイッチで写しを RSPAN VLAN 900 に入れ、トランクでコアスイッチへ運び、Gi1/0/48 に出す。ルーター越しなら GRE で包む ERSPAN を使う。", path: ["asw", "csw", "cap"], on: ["asw-rspan", "asw-rspanvlan", "asw-trunk", "csw-rspan", "csw-rspandst", "csw-erspan", "csw-gre", "csw-erspanid"] },
    { t: "キャプチャ PC で Wireshark を開き、キャプチャフィルタで業務サーバーと DNS だけに絞って取り始める。NIC はプロミスキャスモードで、自分宛てでない写しも受け取る。保存は pcapng。", path: ["csw", "cap"], on: ["cap-ws", "cap-promisc", "cap-cfilter", "cap-pcapng", "cap-pcap", "cap-tcpdump", "cap-privacy", "cap-snaplen"] },
    { t: "利用者に業務システムを開いてもらう。PC はまず DNS サーバーに gyomu.example.jp を問い合わせる。この問い合わせは Gi1/0/11 を通るので写しが取れる。", path: ["pc", "asw", "csw", "dns"], pk: [
      { seg: ["pc", "csw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["10.2.10.21", "2001:db8:2:10::21"], dip: ["10.2.100.53", "2001:db8:2:100::53"], ttl: "128", sport: "53001", dport: "53", "問い合わせ": ["gyomu.example.jp A", "gyomu.example.jp AAAA"] },
      { seg: ["csw", "dns"], dmac: "00:00:5E:00:53:35", smac: "00:00:5E:00:53:02", sip: ["10.2.10.21", "2001:db8:2:10::21"], dip: ["10.2.100.53", "2001:db8:2:100::53"], ttl: "127", sport: "53001", dport: "53", "問い合わせ": ["gyomu.example.jp A", "gyomu.example.jp AAAA"], note: "VLAN をまたぐので MAC が付け替わり、TTL が1減る。ポートと中身はそのまま。" },
    ], on: ["pc-dns", "pc-arec", "pc-aaaa", "pc-dnsport", "dns-addr", "dns-udp"] },
    { t: "DNS サーバーが答えを返す。Wireshark の dns.time は 0.8 ミリ秒、応答コードは NOERROR。名前解決は遅さの原因ではないと消せる。", path: ["dns", "csw", "asw", "pc"], on: ["dns-rec", "dns-time", "dns-rcode", "cap-dfilter", "cap-dnstime", "pc-dnscache"] },
    { ip: 4, t: "PC が業務サーバーへ TCP の SYN を送る。MSS 1460・ウィンドウスケール・SACK の可否を知らせる。", path: ["pc", "asw", "csw", "app"], pk: [
      { seg: ["pc", "csw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.2.10.21", dip: "10.2.100.20", ttl: "128", sport: "50000", dport: "443", "フラグ": "SYN", "オプション": "MSS 1460・WS 8・SACK 可" },
      { seg: ["csw", "app"], dmac: "00:00:5E:00:53:64", smac: "00:00:5E:00:53:02", sip: "10.2.10.21", dip: "10.2.100.20", ttl: "127", sport: "50000", dport: "443", "フラグ": "SYN", "オプション": "MSS 1460・WS 8・SACK 可", note: "ルーティングで MAC と TTL だけが変わる。社内なので NAPT はない。" },
    ], on: ["pc-tcp", "pc-3way", "pc-syn", "pc-port", "pc-mss", "pc-wscale", "csw-rt", "csw-macrw", "pc-ip4hdr"] },
    { ip: 6, t: "PC が業務サーバーへ TCP の SYN を送る。MSS 1440・ウィンドウスケール・SACK の可否を知らせる。", path: ["pc", "asw", "csw", "app"], pk: [
      { seg: ["pc", "csw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:2:10::21", dip: "2001:db8:2:100::20", ttl: "128", sport: "50000", dport: "443", "フラグ": "SYN", "オプション": "MSS 1440・WS 8・SACK 可", note: "IPv6 ヘッダーは40バイトなので、MSS は IPv4 より20バイト小さい。" },
      { seg: ["csw", "app"], dmac: "00:00:5E:00:53:64", smac: "00:00:5E:00:53:02", sip: "2001:db8:2:10::21", dip: "2001:db8:2:100::20", ttl: "127", sport: "50000", dport: "443", "フラグ": "SYN", "オプション": "MSS 1440・WS 8・SACK 可", note: "MAC とホップリミットだけが変わる。" },
    ], on: ["pc-tcp", "pc-3way", "pc-syn", "pc-port", "pc-mss", "pc-wscale", "csw-rt", "csw-macrw", "pc-ip6hdr"] },
    { t: "業務サーバーが SYN/ACK を返し、PC が ACK を返して接続ができる。Wireshark の iRTT は 1.2 ミリ秒。網の往復は短い。", path: ["app", "csw", "asw", "pc"], on: ["pc-ack", "cap-irtt", "pc-rtt", "pc-https", "pc-tls"] },
    { t: "Gi1/0/10 の写しが Gi1/0/48 から出て、キャプチャ PC に届く。写しは元のフレームのままで、MAC も IP も書き換わらない。", path: ["csw", "cap"], pk: [
      { seg: ["app", "csw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:64", sip: ["10.2.100.20", "2001:db8:2:100::20"], dip: ["10.2.10.21", "2001:db8:2:10::21"], ttl: "64", sport: "443", dport: "50000", "フラグ": "SYN, ACK", note: "業務サーバーが Gi1/0/10 に送った元のフレーム。" },
      { seg: ["csw", "cap"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:64", sip: ["10.2.100.20", "2001:db8:2:100::20"], dip: ["10.2.10.21", "2001:db8:2:10::21"], ttl: "64", sport: "443", dport: "50000", "フラグ": "SYN, ACK", "出口": "Gi1/0/48（SPAN の宛先）", note: "SPAN の写しは中身を1ビットも変えない。宛先 MAC はキャプチャ PC のものではないので、プロミスキャスモードで受け取る。" },
    ], on: ["csw-span", "csw-dst", "cap-promisc", "pc-frame", "pc-encap", "pc-tcphdr"] },
    { t: "業務サーバーが画面のデータを送り始める。Wireshark の tcp.analysis.flags に、業務サーバーから PC への向きで再送・重複 ACK・高速再送がたくさん並ぶ。タイマー切れの再送では1秒以上止まる。", path: ["app", "csw", "asw", "pc"], on: ["cap-tcpa", "cap-retrans", "cap-dupack", "cap-fastre", "cap-sack", "pc-seq", "pc-acknum", "app-rto"] },
    { t: "受け手の問題かも確かめる。PC のウィンドウは 512×256 で十分あり、ゼロウィンドウも Window Full も出ていない。アクセスログの処理時間も短い。PC とアプリは原因ではない。", path: ["cap"], on: ["pc-rwin", "pc-wscale", "pc-zerowin", "cap-wfull", "pc-delack", "app-log", "cap-topdown"] },
    { t: "I/O グラフに流れる量と再送の線を重ねる。再送のたびに TCP が送る量を絞り、スループットがぎざぎざに落ちている。", path: ["cap"], on: ["cap-io", "cap-throughput", "app-cwnd", "app-ss", "cap-ts"] },
    { t: "再送は業務サーバーのリンクに偏っているので、ボトムアップでそのポートを見る。show interfaces Gi1/0/10 で、入力エラー（CRC・ラント）が増え続けている。レイトコリジョンは 0。", path: ["csw"], on: ["cap-bottomup", "cap-l1", "cap-l2", "csw-intf", "csw-inerr", "csw-crc", "csw-runt", "csw-fcs", "csw-late", "csw-coll"] },
    { t: "show interfaces status では Gi1/0/10 が full 100 で a- がなく固定。業務サーバーの ethtool は 100Mb/s Half で自動はオン。片方だけ固定したため、業務サーバーは二重モードが分からず半二重になり、そちらでレイトコリジョンが増えていた。", path: ["csw", "app"], on: ["csw-status", "csw-duplex", "csw-full", "csw-half", "csw-autoneg", "csw-pardet", "app-nic", "app-ethtool"] },
    { t: "スイッチの Gi1/0/10 を speed auto・duplex auto に戻し、両側とも 1000Mbps 全二重で決まる。clear counters のあと、エラーは増えず、キャプチャでも再送が消え、画面は1秒で出る。", path: ["pc", "asw", "csw", "app"], on: ["csw-clear", "csw-autoneg", "app-nic", "cap-retrans", "pc-resp", "cap-l4"] },
    { t: "no monitor session 1 で SPAN を消す。キャプチャファイルには社員の通信が入っているので、暗号化した置き場所に移し、決めた期間で消す。", path: ["cap", "csw"], on: ["csw-session", "cap-privacy", "cap-sniff", "cap-keep", "cap-encrypt", "cap-delete"] },
  ],
  faults: [
    {
      id: "span-oversub", l: "ミラー先のポートがあふれて、写しが落ちる",
      after: 14,
      at: "csw",
      steps: [
        { t: "送信元を VLAN 100 全体にしていた。ファイルのバックアップなどほかのサーバーの通信も both で写すので、往きと帰りの合計が 1Gbps の Gi1/0/48 に入りきらない。スイッチは入りきらない写しを捨てる（ふつうの転送には影響しない）。", path: ["csw", "cap"], on: ["csw-srcvlan", "csw-dir", "csw-oversub", "csw-outdrop"] },
        { t: "Wireshark に Previous segment not captured と ACKed unseen segment が並ぶ。PC は ACK を返しているので、落ちたのは網ではなく写しのほう。", path: ["cap"], on: ["cap-prevnc", "cap-unseen", "cap-tcpa"] },
        { t: "担当者は「網でパケットが落ちている」と見誤りそうになる。利用者の画面は前と同じく遅いまま、キャプチャからは本当の原因が読み取れない。", path: ["cap"], on: ["cap-retrans", "pc-resp"] },
      ],
      check: "show interfaces Gi1/0/48 の Total output drops が増えていないかを見る。送信元を Gi1/0/10 だけに絞るか rx だけにし、足りなければ速い宛先ポートかネットワークタップを使う。",
    },
    {
      id: "dns-slow", l: "DNS サーバーの答えが遅く、最初の画面だけ待たされる",
      after: 9,
      at: "dns",
      steps: [
        { ip: 4, t: "PC が gyomu.example.jp の A レコードを問い合わせる。DNS サーバーは処理が詰まっていて、すぐには答えない。", path: ["pc", "asw", "csw", "dns"], on: ["pc-dns", "pc-arec", "pc-dnsport", "dns-addr"] },
        { ip: 6, t: "PC が gyomu.example.jp の AAAA レコードを問い合わせる。DNS サーバーは処理が詰まっていて、すぐには答えない。", path: ["pc", "asw", "csw", "dns"], on: ["pc-dns", "pc-aaaa", "pc-dnsport", "dns-addr"] },
        { t: "PC は待ちきれずに同じ問い合わせを送り直す。キャプチャには同じ問い合わせが2回並び、答えの dns.time は 2 秒を超える。", path: ["pc", "asw", "csw", "dns", "csw", "asw", "pc"], on: ["pc-dnsto", "dns-time", "cap-dnstime", "cap-dfilter"] },
        { t: "名前が引けてからの TCP と画面は速い。利用者には「最初の1回だけ数秒待たされ、2回目からは速い」と見える（2回目は DNS キャッシュの答えを使う）。", path: ["pc"], on: ["pc-dnscache", "pc-resp"] },
      ],
      check: "Wireshark の表示フィルタ dns.time > 0.5 で遅い応答を探し、同じ問い合わせの送り直しがないかを見る。DNS サーバーの CPU やログ、転送先の設定を確かめる。",
    },
    {
      id: "zero-window", l: "業務サーバーの受信バッファが埋まり、ゼロウィンドウで止まる",
      after: 14,
      at: "app",
      steps: [
        { t: "利用者が大きな帳票ファイルを業務サーバーへ送る。業務サーバーのアプリはディスクへの書き込みが遅れて読み出しが追いつかず、受信バッファが埋まる。", path: ["pc", "asw", "csw", "app"], on: ["app-rwin", "pc-rwin"] },
        { t: "業務サーバーが Window 0 を返す。PC は送るのを止め、時々小さなプローブを送ってウィンドウが開いたかを確かめる。", path: ["app", "csw", "asw", "pc"], on: ["pc-zerowin", "pc-rwin", "pc-wscale"] },
        { t: "Wireshark に ZeroWindow と Window Full が並ぶ。再送はほとんどなく、iRTT も短い。網ではなく受け手のサーバーが遅い。", path: ["cap"], on: ["cap-wfull", "cap-tcpa", "cap-irtt"] },
        { t: "利用者の画面では、送信の進み具合が止まったり進んだりして、いつまでも終わらないように見える。", path: ["pc"], on: ["pc-resp"] },
      ],
      check: "表示フィルタ tcp.analysis.zero_window で、どちらの向きがゼロウィンドウを出しているかを見る。業務サーバーのディスク I/O・CPU・アプリのログを確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [IEEE3],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。SPAN の写しでも元のまま（キャプチャ PC の MAC にはならない）。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。VLAN 100 側で写すと、PC 宛てのフレームはコアスイッチの 00:00:5E:00:53:02 になる。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための CRC の値。合わないフレームは CRC エラーとして数えて捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度と混雑の通知。"], ["全長", 16, "パケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントの見分け。"], ["フラグ", 3, "DF と MF。"],
        ["フラグメントオフセット", 13, "断片の位置。"], ["TTL", 8, "PC は 128 で送り、コアスイッチで 127 になる。traceroute は 1 から増やす。"],
        ["プロトコル", 8, "TCP は 6、UDP は 17、ICMP は 1。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "10.2.10.21（PC）。"], ["宛先IPアドレス", 32, "10.2.100.20（業務サーバー）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "基本ヘッダーの後ろの長さ。"],
        ["次ヘッダー", 8, "TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "ルーターごとに1減る。traceroute は 1 から増やす。"],
        ["送信元IPアドレス", 128, "2001:db8:2:10::21（PC）。"], ["宛先IPアドレス", 128, "2001:db8:2:100::20（業務サーバー）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー（Wireshark が解析に使う欄）", src: [RFC(9293, "TCP"), RFC(7323, "ウィンドウスケール"), RFC(2018, "SACK")],
      fields: [
        ["送信元ポート", 16, "50000（PC）。"], ["宛先ポート", 16, "443（業務システム）。"],
        ["シーケンス番号", 32, "同じ番号がもう一度流れれば再送。"], ["確認応答番号", 32, "同じ番号の ACK が続けば重複 ACK。"],
        ["データオフセット", 4, "ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "空き。"],
        ["フラグ", 8, "SYN・ACK・FIN・RST など。"], ["ウィンドウ", 16, "受け手の空き。ウィンドウスケールの倍数をかけて読む。0 ならゼロウィンドウ。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "ふだんは 0。"],
        ["オプション", 0, "SYN で MSS・ウィンドウスケール（シフト数）・SACK の可否を知らせる。データ中は SACK のブロック。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "PC が選んだ番号（例 53001）。"], ["宛先ポート", 16, "DNS は 53。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    icmp: {
      title: "ICMP の Echo Request／Echo Reply（ping）", src: [RFC(792, "ICMP"), RFC(4443, "ICMPv6")],
      fields: [
        ["タイプ", 8, "IPv4 は Echo Request 8・Echo Reply 0・Time Exceeded 11。ICMPv6 は 128・129・3。"],
        ["コード", 8, "Echo では 0。"],
        ["チェックサム", 16, "ICMP のメッセージの誤りを見つける値。ICMPv6 では IPv6 の疑似ヘッダーも含めて計算する。"],
        ["識別子", 16, "どの ping の要求かを見分ける。応答にも同じ値が入る。"],
        ["シーケンス番号", 16, "要求ごとに1ずつ増える。抜けた番号で、どの回が返らなかったかが分かる。"],
        ["データ", 0, "任意のデータ。応答はこれをそのまま返す。"],
      ],
    },
  },
};
