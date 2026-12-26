/*
  シナリオ：那覇の学校で、誰かが LAN ケーブルを2本のスイッチの間に余分につないでも、STP がループを止めて通信が続く

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役はスパニングツリーの選び方とループの怖さ：BPDU、ブリッジ ID とルートブリッジの選出、パスコストによる
  ルートポート・指定ポート・代替ポートの決まり方、RSTP（802.1w）の役割と状態、提案と合意、PVST+／Rapid PVST+、
  root primary、PortFast と BPDU ガード、ループガード・ルートガード。ループができたときのブロードキャストストーム・
  MAC フラップ・フレームの重複、L2 には TTL がないこと。
  VLAN・EtherChannel・HSRP・DHCP リレーは campus、DHCP スヌーピングやポートセキュリティは snoop が受け持つ。
  例の値は私設アドレスと、RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx を使う。

  この例の値
    VLAN 10（コンピューター教室）192.168.10.0/24・2001:db8:a:10::/64  ゲートウェイは SW1 の SVI 192.168.10.1・fe80::1
    VLAN 20（サーバー）192.168.20.0/24・2001:db8:a:20::/64  SW1 の SVI .1・学習サーバー .10
    教室の PC 00:00:5E:00:53:21 → 192.168.10.21・2001:db8:a:10::21
    SW1 の SVI の MAC：Vlan10 00:00:5E:00:53:01・Vlan20 00:00:5E:00:53:02  学習サーバー 00:00:5E:00:53:50
    ブリッジ ID（VLAN 10、プライオリティ＋拡張システム ID 10＋MAC）
      SW1 サーバー室のコア L3 スイッチ 24586.00:00:5E:00:53:C1（root primary で 24576）
      SW2 職員室のスイッチ              32778.00:00:5E:00:53:A2（既定の 32768）
      SW3 コンピューター教室のスイッチ  32778.00:00:5E:00:53:B3（既定の 32768）
    配線は三角形：SW3 Gi1/0/49 ⇔ SW1 Gi1/0/1、SW3 Gi1/0/50 ⇔ SW2 Gi1/0/50、SW2 Gi1/0/49 ⇔ SW1 Gi1/0/2（どれも 1Gbps のトランク）
    パスコストは長い方式（Catalyst 9300 の既定）で 1Gbps＝20000
    余分なケーブル：SW3 Gi1/0/24（教室の壁の差し込み口）⇔ SW2 Gi1/0/24（職員室の机の差し込み口）
    教室の PC は SW3 Gi1/0/5（PortFast）
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE1D = { label: "IEEE SA「IEEE 802.1D-2004（MAC Bridges、RSTP を取り込んだ版）」", href: "https://standards.ieee.org/ieee/802.1D/3387/" };
const IEEE1W = { label: "IEEE 802.1 作業部会「802.1w - Rapid Reconfiguration of Spanning Tree」", href: "https://www.ieee802.org/1/pages/802.1w.html" };
const IEEE1Q = { label: "IEEE SA「IEEE 802.1Q-2022（Bridges and Bridged Networks）」", href: "https://standards.ieee.org/ieee/802.1Q/10323/" };
const IEEE1QWG = { label: "IEEE 802.1 作業部会「802.1Q - Bridges and Bridged Networks」", href: "https://www.ieee802.org/1/pages/802.1Q.html" };
const STPCG = { label: "Cisco「Configuring Spanning Tree Protocol」（Catalyst 9300、IOS XE 17.9。Rapid PVST+ が既定・プライオリティ 32768・拡張システム ID・root primary・長い方式のコスト）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/lyr2/b_179_lyr2_9300_cg/configuring_spanning_tree_protocol.html" };
const OPTCG = { label: "Cisco「Configuring Optional Spanning-Tree Features」（Catalyst 9300、IOS XE 17.9。PortFast・BPDU ガード・ルートガード・ループガード）", href: "https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/lyr2/b_179_lyr2_9300_cg/configuring_optional_spanning_tree_features.html" };
const RSTP = { label: "Cisco「Understand Rapid Spanning Tree Protocol (802.1w)」（役割・状態・提案と合意・3回の Hello）", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/24062-146.html" };
const STPTRB = { label: "Cisco「Troubleshoot STP Problems and Related Design Considerations」（ループの見つけ方と切り方）", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/10556-16.html" };
const LOOPG = { label: "Cisco「Understand STP Loop Guard and UDLD Features」", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/10596-84.html" };
const PVID = { label: "Cisco「Troubleshoot Spanning Tree PVID- and Type-Inconsistencies」（PVST+ の BPDU の宛先 0180.c200.0000 と 0100.0ccc.cccd）", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/24063-pvid-inconsistency-24063.html" };

export default {
  id: "stp",
  order: 74,
  title: "那覇の学校で、誰かが LAN ケーブルを2本のスイッチの間に余分につないでも、STP がループを止めて通信が続く",
  lead: "三角形に配線した3台のスイッチが BPDU を交わし、ブリッジ ID でルートブリッジを、パスコストでルートポート・指定ポート・代替ポートを決める。授業中に誰かが教室と職員室の差し込み口を余分なケーブルでつないでも、RSTP が片方を止め、PC から学習サーバーへの通信は続く。ループができたら何が起きるか（ブロードキャストストーム・MAC フラップ・フレームの重複、L2 に TTL はない）、PortFast と BPDU ガード、ルートガード・ループガードまで。",
  /* 区間。全部が那覇の学校の中 */
  zones: [
    { id: "room", label: "コンピューター教室（SW3）", place: "naha", line: 0 },
    { id: "staff", label: "職員室（SW2）", place: "naha", line: 0 },
    { id: "srvroom", label: "サーバー室（SW1 と VLAN 20）", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の学校1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "学校の校内LAN", lon: 127.68, lat: 26.21, lab: "below" },
    ],
    sources: [
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    IEEE1D, IEEE1W, IEEE1Q, IEEE1QWG, STPCG, OPTCG, RSTP, STPTRB, LOOPG, PVID,
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"), RFC(792, "ICMP"), RFC(4443, "ICMPv6"),
  ],
  devices: [
    /* ---------------- コンピューター教室 ---------------- */
    {
      id: "pc", l: "教室のPC", full: "コンピューター教室の PC（VLAN 10）", zone: "room", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "生徒が使うパソコン。教室のスイッチのポートにつながり、学校のサーバーの学習サイトを開く。",
      s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
      r: "守られる側。STP のことは何も知らず、ふつうにフレームを出すだけ。ループができると、最初に「つながらない」と気づくのはこの PC。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.10.21/24", v6: "2001:db8:a:10::21/64",
          r: "VLAN 10 の住所。学習サーバー（VLAN 20）は範囲の外なので、デフォルトゲートウェイの SW1 へ送る。",
          c: [
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "SW1 の SVI。SW1 はルートブリッジでもあるので、上りのフレームはまっすぐ SW1 へ向かう。", rel: ["s1-svi"] },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "192.168.20.10 は自分の範囲の外だと分かり、ゲートウェイの MAC 宛てに送る。" },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:a:10::21", r: "IPv6 の住所。ループで止まるのは L2 なので、IPv4 と IPv6 のどちらも同じように止まる。" },
            { id: "pc-vlan", l: "VLAN", tc: ["ccna"], ly: "L2", v: "10", r: "PC 自身は VLAN を知らない。つないだポートの設定で VLAN 10 に入る。STP の木も VLAN 10 のものを通る。" },
            { id: "pc-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:21", r: "スイッチが MAC アドレステーブルに覚える値。ループが起きると、この MAC の行が2つのポートの間を行き来する。", rel: ["s1-flap"] },
          ],
        },
        {
          id: "pc-arp", l: "ARP", tc: ["ccna"], ly: "L2", ip: 4,
          r: "ゲートウェイ 192.168.10.1 の MAC をブロードキャストで聞く。STP の木の上だけを広がるので、1回で全員に届いて終わる。",
          rel: ["s3-flood"],
          c: [
            { id: "pc-bcast", l: "ブロードキャスト", tc: ["ccna"], ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "VLAN 10 の全部の転送中のポートへ出る。ループがあると止まらずに回り、ブロードキャストストームの元になる。", rel: ["s1-storm"] },
            {
              id: "pc-arpreq", l: "ARPリクエスト", t: false, ly: "L2", v: "192.168.10.1 の MAC は？",
              d: "IP アドレスに対応する MAC アドレスを尋ねるメッセージ。宛先 MAC をブロードキャストにして同じ LAN の全員に送る。",
              s: [RFC(826, "ARP")],
              r: "ふだんは1回で終わる小さな問い合わせ。ループの中では、これが最初に回り出すことが多い。",
            },
            { id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", v: "192.168.10.1 → 00:00:5E:00:53:01", r: "一度調べた答えを覚えておく。次の通信では ARP を省く。" },
          ],
        },
        {
          id: "pc-nd", l: "近隣探索", ly: "L3", ip: 6,
          r: "IPv6 では ARP の代わりに近隣要請でゲートウェイ fe80::1 の MAC を聞く。宛先はマルチキャストだが、スイッチは知らないマルチキャストもフラッディングするので、ループでは同じように回る。",
          c: [
            { id: "pc-ns", l: "近隣要請", ly: "L3", v: "fe80::1 の MAC は？", r: "ICMPv6 タイプ 135。ゲートウェイの答え（近隣広告）はユニキャストで返る。" },
            { id: "pc-mcast", l: "マルチキャスト MAC アドレス", ly: "L2", v: "33:33:FF:00:00:01", r: "近隣要請の宛先（要請ノードマルチキャスト ff02::1:ff00:1 に対応）。MLD スヌーピングがなければ VLAN 全体へ出る。" },
          ],
        },
        {
          id: "pc-ping", l: "ping", tc: ["ccna"], ly: "L3", v4: "ping 192.168.20.10", v6: "ping 2001:db8:a:20::10",
          r: "学習サーバーまで届くかを確かめる。ループのときは返事が何倍にも重なって返ったり、まったく返らなくなったりする。",
          c: [
            { id: "pc-icmp", l: "ICMP", tc: ["ccna"], ly: "L3", ip: 4, r: "IPv4 の ping（エコー要求・エコー応答）を運ぶ。" },
            { id: "pc-icmpv6", l: "ICMPv6", tc: ["ccna"], ly: "L3", ip: 6, r: "IPv6 の ping（エコー要求・応答）と近隣探索を運ぶ。" },
          ],
        },
        {
          id: "pc-frame", l: "Ethernet II フレーム", ly: "L2",
          r: "PC が出す L2 の入れ物。宛先 MAC・送信元 MAC・タイプ・データ・FCS だけで、何回中継されたかを数える欄がない。",
          c: [
            { id: "hdr-eth", hdr: "eth" },
            {
              id: "pc-ttl", l: "TTL", ly: "L3", ip: 4, v: "64 → 63（SW1 で1減る）",
              r: "IP パケットにはルーターを通るたびに減る TTL があり、0 で捨てられる。L3 の回り道はいつか止まる。",
              c: [
                {
                  id: "pc-nottl", l: "L2 に TTL はない", t: false, ly: "L2",
                  d: "Ethernet のフレーム（802.1Q のタグを含めて）には、中継のたびに減らして回り続けるのを止める欄がない。スイッチの間に輪があると、フレームはいつまでも回り続ける。",
                  s: [IEEE1QWG, RFC(791, "IPv4")],
                  r: "だから L2 では、ループそのものを作らせない STP が要る。IP の TTL は L2 で回るフレームを止められない（ARP には TTL すらない）。",
                  rel: ["s1-loop"],
                },
              ],
            },
            { id: "pc-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "1フレームで運べる中身の上限。BPDU も ARP もこれよりずっと小さいが、ループでは小さなフレームが数で線を埋める。" },
            { id: "pc-hoplimit", l: "ホップリミット", ly: "L3", ip: 6, v: "64 → 63（SW1 で1減る）", r: "IPv6 の TTL にあたる欄。これもルーターでしか減らないので、L2 のループには効かない。" },
          ],
        },
      ],
    },
    {
      id: "sw3", l: "教室のスイッチ", full: "SW3（コンピューター教室の L2 スイッチ）", zone: "room", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "PC がつながる最初のスイッチ。SW1 と SW2 の両方へ線があり、三角形の1つの角になる。ブリッジ ID がいちばん大きいので、木の端になる。",
      c: [
        {
          id: "s3-rootport", l: "ルートポート", ly: "L2", v: "Gi1/0/49（SW1 へ）",
          r: "SW1 への道はコスト 20000、SW2 経由は 40000。いちばん安い Gi1/0/49 がルートポートになり、転送する。",
          rel: ["s1-root"],
          c: [
            {
              id: "s3-order", l: "役割を決める比べ方の順", t: false, ly: "L2",
              d: "STP がポートの役割を決めるときに BPDU を比べる順。ルート ID → ルートパスコスト → 送信ブリッジ ID → 送信ポート ID の順に見て、小さいほうを良いとする。",
              s: [IEEE1D, STPCG],
              r: "SW3 のルートポート選びは2つ目（コスト）で決まる。SW2–SW3 の線の指定ポートは3つ目（送信ブリッジ ID）で決まる。",
            },
            { id: "s3-rpc", l: "ルートパスコスト", ly: "L2", v: "20000", r: "ルートブリッジまでのコストの合計。SW1 からは 0 が届き、受けたポートのコスト 20000 を足す。" },
            {
              id: "s3-cost", l: "パスコスト", ly: "L2", v: "1Gbps＝20000",
              r: "ポートの速さから決まる値。速いほど小さい。3本とも 1Gbps なので、通るリンクの数で比べることになる。",
              c: [{ id: "s3-method", l: "短い方式と長い方式", ly: "L2", v: "長い方式（1Gbps＝20000）", r: "古い参考書の短い方式では 1Gbps＝4。比べ方は同じなので、学校の3台で方式をそろえておく。" }],
            },
          ],
        },
        { id: "s3-bid", l: "ブリッジID", ly: "L2", v: "32778.00:00:5E:00:53:B3", r: "3台のうち SW2 の次。SW1 のプライオリティ設定が消えると、MAC :B3 は SW1 の :C1 より小さいので SW1 に勝つ。" },
        {
          id: "s3-altport", l: "代替ポート", ly: "L2", v: "Gi1/0/50（SW2 へ）・Gi1/0/24（余分なケーブル）",
          r: "SW2 から届く BPDU のほうが良い（SW2 のブリッジ ID が小さい）ので、この線の指定ポートは SW2 側。SW3 側は止めておく予備の道になる。",
          rel: ["s2-desport"],
          c: [
            {
              id: "s3-discarding", l: "ディスカーディング", ly: "L2",
              r: "代替ポートの状態。BPDU は受け取り続けるが、データのフレームは捨て、MAC も覚えない。これで三角形の輪が切れる。",
              c: [
                { id: "s3-blocking", l: "ブロッキング", tc: ["ccna"], ly: "L2", r: "802.1D での呼び名。RSTP ではブロッキング・リスニング・ディセーブルをディスカーディングにまとめた。" },
                { id: "s3-disabled", l: "ディセーブル", ly: "L2", r: "shutdown や err-disabled のポート。STP にも転送にも加わらない。" },
                { id: "s3-listen", l: "リスニングとラーニング", ly: "L2", v: "15秒＋15秒", r: "802.1D では止めたポートを転送にするまでこの2段を待った。RSTP にも学習（ラーニング）は残るが、提案と合意でほぼ待たない。" },
              ],
            },
            { id: "s3-inferior", l: "劣ったBPDU", ly: "L2", r: "SW3 がこの線に出す BPDU は SW2 のものより悪い。SW2 はそれを見て、自分が指定ポートのままでよいと分かる。" },
          ],
        },
        {
          id: "s3-portfast", l: "PortFast", tc: ["ccna"], ly: "L2", v: "spanning-tree portfast（Gi1/0/1〜24）",
          r: "PC をつなぐ差し込み口は、STP の待ちを飛ばしてすぐ転送する。ここに余分なケーブルが挿されると、一瞬だけ輪ができうる。",
          c: [
            {
              id: "s3-edge", l: "エッジポート", ly: "L2", v: "Gi1/0/5・Gi1/0/24",
              r: "RSTP の言い方。リンクが上下してもトポロジー変更を出さない。BPDU を1つでも受けると、ふつうのポートに戻って役割を決め直す。",
              c: [
                { id: "s3-pfdefault", l: "spanning-tree portfast default", ly: "L2", r: "トランクでない全部のポートをまとめて PortFast にする。トランクの上りには効かない。" },
                { id: "s3-pftrunk", l: "spanning-tree portfast trunk", ly: "L2", r: "トランクのポートを PortFast にする。仮想化サーバーのように端末がトランクでつながるときだけ使い、スイッチどうしの線には付けない。" },
              ],
            },
            {
              id: "s3-bpduguard", l: "BPDUガード", ly: "L2", v: "spanning-tree bpduguard enable",
              r: "PortFast のポートに BPDU が来たら（誰かがスイッチをつないだら）、ポートごと止める。STP の判断を待たずにループの芽を摘む。",
              c: [
                {
                  id: "s3-errdis", l: "err-disabled", tc: ["ccna"], ly: "L2",
                  r: "BPDU ガードで止められた状態。リンクが落ち、先の機器からはケーブルが抜けたように見える。",
                  c: [
                    { id: "s3-showerr", l: "show interfaces status err-disabled", ly: "L2", v: "Gi1/0/24 … bpduguard", r: "止まったポートと理由（Reason）を一覧で見る。" },
                    { id: "s3-errcause", l: "errdisable の原因", ly: "L2", v: "bpduguard", r: "どの守りがポートを止めたかの名前。自動復旧は原因ごとに有効にする。" },
                    { id: "s3-errrec", l: "errdisable recovery", tc: ["ccna"], ly: "L2", v: "errdisable recovery cause bpduguard", r: "決めた時間（既定 300 秒）のあと自動で戻す。原因のケーブルを抜いてからでないと、また止まる。" },
                  ],
                },
              ],
            },
            {
              id: "s3-bpdufilter", l: "BPDUフィルタ", ly: "L2", r: "ポートで BPDU を出さない（ポートに書くと受けても無視する）。ポートに直接書くと STP がそのポートを見なくなり、余分なケーブルの輪を止められない。",
              c: [{
                id: "s3-filterdef", l: "spanning-tree portfast bpdufilter default", t: false, ly: "L2",
                d: "PortFast のポートで BPDU を出さないようにする全体の設定。BPDU を受けると、そのポートは PortFast でなくなり、フィルタも外れてふつうの STP に戻る。",
                s: [OPTCG],
                r: "全体の書き方なら、余分なケーブルの BPDU を受けた時点で STP が働く。危ないのはポートに直接書く書き方。",
              }],
            },
          ],
        },
        {
          id: "s3-mactable", l: "MACアドレステーブル", ly: "L2",
          r: "どの MAC がどのポートの先にいるかの表。木の形が決まっていれば、各 MAC は1つのポートに落ち着く。",
          c: [
            { id: "s3-learn", l: "MAC アドレスの学習", ly: "L2", v: "00:00:5E:00:53:21 → Gi1/0/5", r: "届いたフレームの送信元 MAC と受けたポートを書く。ディスカーディングのポートでは覚えない。",
              c: [
                { id: "s3-macmove", l: "MAC の移動", ly: "L2", r: "表の行のポートが別のポートに書きかわること。PC を別の差し込み口へ挿し直せば1回だけ起きるが、何度も続くならループを疑う。" },
              ] },
            { id: "s3-flood", l: "フラッディング", ly: "L2", r: "ブロードキャストや宛先の分からないフレームは、受けたポート以外の転送中のポートへ全部出す。ループがあると、出したものがまた戻ってくる。" },
            { id: "s3-showmac", l: "show mac address-table", ly: "L2", v: "show mac address-table address 0000.5e00.5321", r: "PC の MAC がどのポートの先にあるかを見る。ループのときは見るたびにポートが変わる。" },
            { id: "s3-aging", l: "MACアドレスのエージング", ly: "L2", v: "300 秒（既定）", r: "使われない行を消すまでの時間。トポロジー変更のときは短くして、すぐ学び直す。" },
          ],
        },
        {
          id: "s3-trunk", l: "トランク", tc: ["ccna"], ly: "L2", v: "Gi1/0/49・Gi1/0/50",
          r: "ほかのスイッチへの線は VLAN 10 と 20 を運ぶトランク。Rapid PVST+ は VLAN ごとに BPDU を出し、役割も VLAN ごとに決まる。",
          c: [
            { id: "s3-tag", l: "802.1Q タグ", ly: "L2", v: "VID 10", r: "トランクの上で VLAN 10 のフレームと BPDU に付く。PC のポート（アクセスポート）ではタグなし。" },
            { id: "s3-native", l: "ネイティブVLAN", ly: "L2", v: "1（既定）", r: "タグなしで運ぶ VLAN。VLAN 1 の BPDU はタグなしで IEEE の宛先へ出る。両端で食い違うと STP がそのポートを止める。" },
            { id: "s3-showtrunk", l: "show interfaces trunk", ly: "L2", r: "トランクのネイティブ VLAN と、許可された VLAN のうち STP で転送中のものを確かめる。" },
            {
              id: "s3-access", l: "アクセスポート", ly: "L2", v: "Gi1/0/1〜24",
              r: "PC や教室の差し込み口。VLAN は1つだけで、タグを付けない。余分なケーブルもここに挿された。",
              c: [{ id: "s3-accvlan", l: "switchport access vlan", ly: "L2", v: "switchport access vlan 10", r: "差し込み口を VLAN 10 に入れる。SW2 の Gi1/0/24 も VLAN 10 なので、余分なケーブルで同じ VLAN の輪ができる。" }],
            },
          ],
        },
      ],
    },
    /* ---------------- 職員室 ---------------- */
    {
      id: "sw2", l: "職員室のスイッチ", full: "SW2（職員室の L2 スイッチ）", zone: "staff", col: 0, row: 1, icon: "network", t: "L2 スイッチ",
      r: "三角形のもう1つの角。SW3 との線では、ブリッジ ID が SW3 より小さいので指定ポートを受け持つ。余分なケーブルの職員室側もここ。",
      c: [
        {
          id: "s2-desport", l: "指定ポート", ly: "L2", v: "Gi1/0/50・Gi1/0/24（SW3 へ）",
          r: "SW3 との線では、ルートまでのコストが同じ 20000 どうし。次に送信ブリッジ ID を比べ、小さい SW2 が指定ポートになる。",
          c: [
            { id: "s2-desbridge", l: "指定ブリッジ", ly: "L2", r: "その線で指定ポートを持つスイッチ。SW2 と SW3 の間の線では SW2。" },
            { id: "s2-forwarding", l: "フォワーディング", ly: "L2", r: "ルートポートと指定ポートの状態。フレームを転送し、MAC も覚える。" },
            {
              id: "s2-learning", l: "ラーニング（RSTP）", t: false, ly: "L2",
              d: "RSTP のポートの3つの状態（ディスカーディング・ラーニング・フォワーディング）の2つ目。MAC アドレスを覚え始めるが、まだフレームは転送しない。",
              s: [RSTP, IEEE1W],
              r: "提案と合意が通らないときだけ、ここでフォワードディレイ分待つ。合意が返れば、ほぼ素通りで転送になる。",
            },
            {
              id: "s2-portid", l: "ポートID", ly: "L2", v: "128.24・128.50",
              r: "SW2 と SW3 の間が2本になると、SW3 には同じ SW2 から BPDU が2つ届く。そのときの最後の決め手が送信ポート ID（128.24 は 128.50 より小さい）。ただし SW3 には SW1 への直の道のほうが安いので、2本とも代替ポートのまま。",
              c: [
                { id: "s2-portprio", l: "ポートプライオリティ", ly: "L2", v: "128（既定）", r: "ポート ID の上の4ビット。同じ相手へ2本あるとき、どちらを使わせるかを管理者が決める値。" },
                { id: "s2-ecstp", l: "EtherChannelとSTP", ly: "L2", r: "2本目を本当に使いたいなら、ばらばらにつながず EtherChannel に束ねる。STP は束を1本と見るので、どちらも止めずに使える。" },
              ],
            },
          ],
        },
        {
          id: "s2-rootport", l: "ルートポート", ly: "L2", v: "Gi1/0/49（SW1 へ）",
          r: "SW2 からルートへはこの1本で 20000。SW3 経由は 40000 になるので使わない。",
          rel: ["s1-root"],
        },
        {
          id: "s2-pa", l: "提案と合意", ly: "L2",
          r: "新しい線がつながると、SW2 の指定ポートが提案を立てた BPDU を出す。SW3 はほかのポートをそろえてから合意を返し、SW2 はタイマーを待たずに転送を始める。",
          rel: ["s3-altport"],
          c: [
            { id: "s2-sync", l: "同期", ly: "L2", r: "合意を返す前に、エッジでない指定ポートをいったん止めて、輪ができないようにそろえること。代替ポートはもう止まっているので、すぐ合意を返せる。" },
            { id: "s2-flags", l: "BPDUのフラグ", ly: "L2", v: "提案 0x02・合意 0x40", r: "BPDU の1バイトの欄。TC・提案・ポートの役割（2ビット）・ラーニング・フォワーディング・合意・TCA が入る。" },
            { id: "s2-linktype", l: "リンクタイプ", ly: "L2", v: "P2p（全二重）", r: "提案と合意が使えるのは全二重のポイントツーポイントの線だけ。ハブの先（共有）では 802.1D のように待つ。" },
          ],
        },
        {
          id: "s2-bid", l: "ブリッジID", ly: "L2", v: "32778.00:00:5E:00:53:A2",
          r: "前半がプライオリティ、後半が MAC。小さいほど強い。プライオリティが同じ SW3 とは、MAC の小さい SW2 が勝つ。",
          c: [
            { id: "s2-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:A2", r: "ブリッジ ID の後半。スイッチごとに決まった値で、プライオリティが同じなら小さいほうが勝つ。" },
            { id: "s2-prio", l: "ブリッジプライオリティ", ly: "L2", v: "32768（既定）", r: "何も設定しないと全部のスイッチが 32768 なので、MAC のいちばん小さい（たいてい古い）スイッチがルートになってしまう。" },
            { id: "s2-sysid", l: "拡張システムID", ly: "L2", v: "10（VLAN 番号）", r: "プライオリティの下12ビットに VLAN 番号が入る。show で 32778 と出るのは 32768＋10。" },
          ],
        },
        {
          id: "s2-tc", l: "トポロジー変更", ly: "L2",
          r: "エッジでないポートが転送になると、TC を立てた BPDU を広め、各スイッチがその VLAN の MAC の表を消して学び直す。",
          c: [
            { id: "s2-tcwhile", l: "TC While タイマー", ly: "L2", v: "Hello の2倍（既定 4 秒）", r: "この間 TC を立てた BPDU を送り続ける。PortFast のポートでは出さないので、PC の抜き差しで表が消えない。" },
            {
              id: "s2-tcn", l: "TCN BPDU", ly: "L2",
              r: "802.1D の変化の知らせ。まずルートへ向けて送り、ルートが全体へ広める。RSTP は TCN を使わず、気づいたスイッチが自分で TC を広める。",
              c: [{ id: "s2-tca", l: "TCA", ly: "L2", r: "802.1D で、TCN を受けた上流が「受け取った」と返すフラグ。RSTP の機器どうしでは使わない。" }],
            },
          ],
        },
        {
          id: "s2-backup", l: "バックアップポート", ly: "L2",
          r: "同じスイッチの2つのポートが同じ線（ハブの先など）につながったときの予備。余分なケーブルが SW2 の2つのポートを直につないだら、こうなって止まる。",
          c: [{ id: "s2-shared", l: "共有セグメント", ly: "L2", r: "ハブなどで3台以上が同じ線に並ぶ区間。指定ポートは1つで、同じスイッチのもう1つはバックアップになる。" }],
        },
        {
          id: "s2-loopguard", l: "ループガード", ly: "L2", v: "spanning-tree guard loop",
          r: "ルートポートや代替ポートに BPDU が来なくなっても、指定ポートになって転送を始めないようにする。片方向リンクで輪ができるのを防ぐ。",
          c: [
            { id: "s2-unidir", l: "片方向リンク", ly: "L2", r: "光ファイバーの1芯だけが切れるなどで、片方向にしか届かない線。BPDU が来ないので、止めるべきポートが転送を始めてしまう。" },
            {
              id: "s2-udld", l: "UDLD", ly: "L2", r: "Cisco の L2 の仕組み。相手から自分の ID が返ってくるかで双方向かを確かめ、片方向ならポートを止める。ループガードと一緒に使う。",
              c: [{ id: "s2-aggr", l: "aggressive モード", ly: "L2", v: "udld aggressive", r: "双方向に戻せないと、ポートを err-disabled にする。ふつうのモードは記録するだけ。" }],
            },
            { id: "s2-incons", l: "show spanning-tree inconsistentports", ly: "L2", r: "ループガード（loop-inconsistent）やルートガード（root-inconsistent）で止められているポートを一覧で出す。" },
          ],
        },
      ],
    },
    /* ---------------- サーバー室 ---------------- */
    {
      id: "sw1", l: "コアスイッチ", full: "SW1（サーバー室のコア L3 スイッチ・VLAN 10 のルートブリッジ）", zone: "srvroom", col: 0, row: 1, icon: "binary-tree-2", t: "L3スイッチ",
      r: "このシナリオの主役。VLAN 10 のルートブリッジで、教室と職員室のゲートウェイも受け持つ。ルートは全部のポートが指定ポートになり、どれも止めない。",
      c: [
        {
          id: "s1-stp", l: "STP", tc: ["ccna"], full: "STP（スパニングツリープロトコル）", ly: "L2",
          r: "三角形の配線は、どれか1本が切れても通信を続けるための冗長。そのままではフレームが回り続けるので、STP で1か所だけ止めて木の形にする。",
          c: [
            { id: "s1-bridge", l: "ブリッジ", ly: "L2", r: "STP の言葉ではスイッチをブリッジと呼ぶ。ブリッジ ID・ルートブリッジ・BPDU の B はここから。" },
            { id: "s1-spof", l: "単一障害点", ly: "L2", r: "線を1本だけにすると、そこが切れたら教室が止まる。だから三角形にして予備の道を持ち、STP で輪だけを止める。" },
            {
              id: "s1-8021d", l: "IEEE 802.1D", ly: "L2", r: "もとの STP の規格。切り替えに最大 50 秒かかった。2004 年版で RSTP を取り込んだ。",
              c: [
                { id: "s1-uplinkfast", l: "UplinkFast", ly: "L2", r: "802.1D を速くする Cisco の拡張。ルートポートが切れたら止めていた上りをすぐ使う。RSTP の代替ポートはこれを標準にしたもの。" },
                { id: "s1-backbonefast", l: "BackboneFast", ly: "L2", r: "遠くの故障を劣った BPDU で察し、最大エージを待たずに切り替える Cisco の拡張。RSTP では要らない。" },
              ],
            },
            {
              id: "s1-rstp", l: "RSTP", ly: "L2",
              r: "802.1D を速くしたもの。役割に代替とバックアップ、状態をディスカーディング・ラーニング・フォワーディングの3つにし、提案と合意で1秒未満に収束する。",
              c: [
                { id: "s1-8021w", l: "IEEE 802.1w", t: false, ly: "L2", d: "RSTP（Rapid Spanning Tree Protocol）を決めた IEEE の規格。2001 年に出て、のちに IEEE 802.1D-2004 に取り込まれた。", s: [IEEE1W, IEEE1D], r: "代替ポート・提案と合意・エッジポートなど、速く切り替える仕組みはここで決まった。",
                  c: [
                    { id: "s1-migr", l: "移行遅延タイマー", ly: "L2", v: "3 秒", r: "隣が 802.1D の古いスイッチだと分かると、そのポートだけ 802.1D の話し方に落とす。そのときに使う待ち時間。" },
                    { id: "s1-clearproto", l: "clear spanning-tree detected-protocols", ly: "L2", r: "古いスイッチを外したあと、ポートを RSTP の話し方に戻させるコマンド。" },
                  ] },
                { id: "s1-conv", l: "収束", tc: ["ccna"], ly: "L2", v: "1秒未満", r: "役割と状態が決まり直して安定するまで。余分なケーブルが挿されても、授業中の PC は気づかないうちに終わる。" },
              ],
            },
            {
              id: "s1-pvst", l: "PVST+", ly: "L2",
              r: "VLAN ごとに別の木を作る Cisco の方式。VLAN 10 と VLAN 20 でルートブリッジを変えることもできる。",
              c: [
                { id: "s1-rpvst", l: "Rapid PVST+", ly: "L2", v: "spanning-tree mode rapid-pvst", r: "VLAN ごとに RSTP を動かす。Catalyst 9300 の既定のモードで、学校の3台もこれ。" },
                { id: "s1-mstp", l: "MSTP", ly: "L2", r: "IEEE 802.1s。たくさんの VLAN を少しの木にまとめる。VLAN が数個の学校では Rapid PVST+ で足りる。",
                  c: [
                    { id: "s1-cst", l: "CST", ly: "L2", r: "全部の VLAN で木が1つだけの、もとの IEEE 802.1Q の考え方。VLAN ごとに止める線を変えられない。" },
                  ] },
                { id: "s1-8021q", l: "IEEE 802.1Q", ly: "L2", r: "タグ VLAN の規格。今の 802.1Q-2022 には RSTP と MSTP のブリッジの決まりも入っている。" },
                { id: "s1-vlanlb", l: "VLANごとの負荷分散", ly: "L2", r: "VLAN ごとにルートを変えれば、止める線も VLAN ごとに変わり、3本の線を全部使える。" },
              ],
            },
          ],
        },
        {
          id: "s1-root", l: "ルートブリッジ", ly: "L2", v: "VLAN 10：24586.00:00:5E:00:53:C1",
          r: "ブリッジ ID のいちばん小さいスイッチが木の根になる。ゲートウェイと同じ SW1 を根にすると、PC からサーバーへの道がいちばん短くなる。",
          c: [
            { id: "s1-bid", l: "ブリッジID", ly: "L2", v: "24586.00:00:5E:00:53:C1", r: "プライオリティ 24576＋VLAN 10＋MAC。プライオリティを下げたので、MAC が3台でいちばん大きくても勝つ。" },
            {
              id: "s1-rootpri", l: "root primary と root secondary", ly: "L2", v: "spanning-tree vlan 10 root primary",
              r: "SW1 のプライオリティを 24576 に下げ、確実にルートにする。SW2 に root secondary（28672）を入れれば、SW1 が止まったときの次の根も決まる。",
              c: [{ id: "s1-vlanprio", l: "spanning-tree vlan priority", ly: "L2", v: "spanning-tree vlan 10 priority 24576", r: "値を直接書くやり方。4096 の倍数しか書けない。" }],
            },
            {
              id: "s1-rootguard", l: "ルートガード", ly: "L2", v: "spanning-tree guard root（Gi1/0/1・Gi1/0/2）",
              r: "SW1 の下向きのポートに付け、下から自分より良い BPDU が来たら、そのポートを root-inconsistent にして根を渡さない。",
              c: [
                { id: "s1-superior", l: "より良いBPDU", ly: "L2", r: "今のルートより小さいルート ID を名乗る BPDU。誰かがプライオリティ 0 のスイッチをつなぐと出てくる。",
                  c: [
                    { id: "s1-takeover", l: "ルートの乗っ取り", ly: "L2", r: "より良い BPDU で根を奪い、木の形を変える攻撃や事故。全部の通信が知らないスイッチを通るようになる。" },
                  ] },
              ],
            },
          ],
        },
        {
          id: "s1-bpdu", l: "BPDU", ly: "L2", v: "2秒ごと・宛先 01:80:C2:00:00:00（IEEE）",
          r: "ルート ID・ルートまでのコスト・自分のブリッジ ID・ポート ID・タイマーを伝える制御フレーム。RSTP では各スイッチが2秒ごとに自分で出す。",
          c: [
            { id: "hdr-bpdu", hdr: "bpdu" },
            { id: "s1-bpduver", l: "BPDUのバージョン", ly: "L2", v: "2（RSTP）", r: "802.1D は 0、RSTP は 2。古いスイッチの 0 を受けたポートは 802.1D の話し方に合わせる。" },
            { id: "s1-msgage", l: "メッセージエージ", ly: "L2", v: "SW1 は 0、SW2・SW3 は 1", r: "ルートから何段離れたか。最大エージに届いた情報は捨てる。" },
            { id: "s1-holdcount", l: "送信ホールドカウント", ly: "L2", v: "6", r: "1秒に出せる BPDU の上限。変化が続いても BPDU で線を埋めない。" },
            { id: "s1-mcast", l: "予約マルチキャストアドレス", ly: "L2", v: "01:80:C2:00:00:00", r: "IEEE の BPDU の宛先。スイッチはこの宛先を受け取って処理し、中継しない。Rapid PVST+ は VLAN 1 以外の BPDU を 01:00:0C:CC:CC:CD にタグ付きで送る。" },
            {
              id: "s1-timer", l: "STPのタイマー", ly: "L2",
              r: "ルートが決める3つの時間。RSTP では Hello を3回続けて受け取れないと、相手を失ったとみなす（6 秒）。",
              c: [
                { id: "s1-hello", l: "Hello タイム", ly: "L2", v: "2 秒", r: "BPDU を出す間隔。生きている知らせも兼ねる。" },
                { id: "s1-fwd", l: "フォワードディレイ", ly: "L2", v: "15 秒", r: "802.1D のリスニングとラーニングの時間。RSTP では提案と合意がうまくいかないときだけ使う。" },
                { id: "s1-diameter", l: "直径", ly: "L2", v: "7（既定の想定）", r: "端から端までのスイッチの数。学校の3台なら余裕があり、タイマーを変える必要はない。" },
                { id: "s1-maxage", l: "最大エージ", ly: "L2", v: "20 秒", r: "802.1D で、BPDU が途絶えてから古い情報を捨てるまで。RSTP はこれを待たない。" },
              ],
            },
          ],
        },
        {
          id: "s1-loop", l: "ブリッジングループ", ly: "L2",
          r: "STP が止めないと起きること。フレームに TTL がないので、輪に入ったブロードキャストは誰かが線を抜くまで回り続ける。",
          rel: ["pc-nottl"],
          c: [
            { id: "s1-l2loop", l: "L2 ループ", ly: "L2", r: "学校でいちばん多い原因は、誰かが差し込み口どうしを余分なケーブルでつなぐこと。持ち込んだ小さなスイッチの中で折り返しても起きる。" },
            { id: "s1-storm", l: "ブロードキャストストーム", tc: ["ccna"], ly: "L2", r: "回るたびにフラッディングで増え、数秒で線の帯域とスイッチの CPU を食いつぶす。VLAN 10 の全員が通信できなくなる。",
              c: [
                { id: "s1-bdomain", l: "ブロードキャストドメイン", ly: "L2", v: "VLAN 10", r: "ループの被害が及ぶ範囲。VLAN 10 の輪なら、教室と職員室の VLAN 10 の全員が巻き込まれる。" },
                {
                  id: "s1-cpu", l: "スイッチの CPU の高負荷", t: false, ly: "L2",
                  d: "ループで回るブロードキャストを、スイッチが自分宛ての処理（ARP など）にも回してしまい、CPU の使用率が張りつくこと。BPDU を出す余裕がなくなると、STP まで崩れる。",
                  s: [STPTRB],
                  r: "SW1 は VLAN 10 の ARP を自分でも受けるので、ループでは真っ先に重くなる。show processes cpu で確かめる。",
                },
                { id: "s1-showint", l: "show interfaces", ly: "L2", r: "入力レートやブロードキャストの数が張りついていないかを見る。ループを見つける最初の手がかり。" },
              ] },
            { id: "s1-flap", l: "MACフラップ", ly: "L2", v: "%SW_MATM-4-MACFLAP_NOTIF", r: "PC の MAC が両回りで届くので、表の行が2つのポートの間で書き換わり続ける。届け先が定まらない。" },
            {
              id: "s1-dup", l: "フレームの重複", t: false, ly: "L2",
              d: "ループがあると、宛先の分からないユニキャストやブロードキャストが2つの道を回り、同じフレームが何度も相手に届くこと。",
              s: [STPCG, STPTRB],
              r: "サーバーに同じ ping が何回も届き、返事も重なる。TCP では重複した中身を捨てる手間が増える。",
            },
            { id: "s1-stormctl", l: "ストーム制御", tc: ["ccna"], ly: "L2", v: "storm-control broadcast level 1.00", r: "1秒ごとにブロードキャストの量を数え、しきい値を超えたら捨てる。ループを直すものではなく、被害を小さくする保険。" },
          ],
        },
        {
          id: "s1-show", l: "show spanning-tree", ly: "L2", v: "show spanning-tree vlan 10",
          r: "ルートの ID とコスト、自分のブリッジ ID、ポートごとの役割（Root・Desg・Altn・Back）と状態（FWD・BLK）とコストを出す。",
          c: [
            { id: "s1-showdet", l: "show spanning-tree detail", ly: "L2", r: "ポートごとに送った・受けた BPDU の数と、トポロジー変更の回数・最後に起きた時刻とポートを出す。" },
            { id: "s1-showsum", l: "show spanning-tree summary", ly: "L2", r: "モード（rapid-pvst）、パスコストの方式、PortFast・BPDU ガード・ループガードの既定の設定をまとめて出す。" },
            { id: "s1-active", l: "アクティブトポロジー", ly: "L2", r: "ルートポートと指定ポートだけでできる、実際にフレームが流れる木。SW3–SW1、SW2–SW1、SW2 から SW3 への指定の向きだけが生きる。" },
          ],
        },
        {
          id: "s1-desig", l: "指定ポート", ly: "L2", v: "Gi1/0/1（SW3 へ）・Gi1/0/2（SW2 へ）",
          r: "ルートブリッジのポートは、ルートまでのコストが 0 なので、どの線でも必ず指定ポートになり転送する。",
        },
        {
          id: "s1-svi", l: "SVI", ly: "L3", v4: "Vlan10 192.168.10.1・Vlan20 192.168.20.1", v6: "fe80::1・2001:db8:a:20::1", r: "VLAN 10 と VLAN 20 の間をルーティングする。ここで MAC が付け替わり、TTL（ホップリミット）が1減る。", rel: ["pc-gw"],
          c: [{ id: "s1-ivr", l: "VLAN間ルーティング", ly: "L3", r: "教室（VLAN 10）からサーバー（VLAN 20）へはここを通る。ルーティングを越えると L2 のループは広がらない。" }],
        },
      ],
    },
    {
      id: "srv", l: "学習サーバー", full: "学習サーバー（VLAN 20）", zone: "srvroom", col: 1, row: 1, icon: "server", t: false,
      d: "学校の中に置いた、授業用の教材や課題を配る Web サーバー。",
      s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
      r: "PC の通信の相手。SW1 の VLAN 20 のポートに直につながるので、STP の輪の外にいる。",
      c: [
        { id: "srv-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.20.10/24", v6: "2001:db8:a:20::10/64", r: "PC の ping と Web の宛先。" },
        { id: "srv-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:50", r: "SW1 がルーティングしたあとのフレームの宛先。" },
        { id: "srv-icmp", l: "ICMP", tc: ["ccna"], ly: "L3", ip: 4, r: "PC のエコー要求にエコー応答を返す。ループのときは同じ要求が何度も届く。" },
        {
          id: "srv-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "生徒が開く学習サイト。下の L2 がループで止まると、ページが途中で止まって見える。",
          c: [
            { id: "srv-tcp", l: "TCP", ly: "L4", r: "抜けたデータは再送し、重なったデータは捨てる。ループの重複や欠けは、TCP の再送の嵐として現れる。" },
            { id: "srv-port", l: "ポート番号", ly: "L4", v: "443", r: "学習サイトの待ち受け番号。" },
          ],
        },
        { id: "srv-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.20.1", v6: "fe80::1", r: "返事は SW1 の VLAN 20 の SVI へ渡す。" },
      ],
    },
  ],
  links: [["pc", "sw3"], ["sw3", "sw1"], ["sw3", "sw2"], ["sw2", "sw1"], ["sw1", "srv"]],

  steps: [
    { t: "朝、情シスの先生がサーバー室の SW1 に spanning-tree vlan 10 root primary を入れておく。SW1 のプライオリティは 24576、ブリッジ ID は 24586.00:00:5E:00:53:C1 になり、3台の中でいちばん小さい。", path: ["sw1"], on: ["s1-root", "s1-rootpri", "s1-vlanprio", "s2-bid", "s2-prio", "s2-sysid", "s1-rpvst"] },
    { t: "3台は三角形につながっている。どれか1本が切れても通信を続けるための冗長だが、このままではフレームが回り続ける輪になる。Rapid PVST+ が VLAN 10 の木を作り始める。", path: ["sw3", "sw1", "sw2", "sw3"], on: ["s1-stp", "s1-loop", "s1-rstp", "s1-pvst", "s3-trunk", "s1-8021d", "s1-8021w"] },
    { t: "電源が入った直後は、どのスイッチも「自分がルート」と名乗る BPDU を出す。SW3 は SW1 から届いた、ルート ID 24586 の BPDU のほうが良いと分かり、自分の名乗りをやめる。", path: ["sw1", "sw3"], pk: [
      { seg: ["sw3", "sw1"], dmac: "01:00:0C:CC:CC:CD", smac: "00:00:5E:00:53:B3", "VLAN": "10（タグ 10）", "ルート ID": "32778.00:00:5E:00:53:B3（自分）", "ルートパスコスト": "0", "送信ブリッジ ID": "32778.00:00:5E:00:53:B3", "ポート ID": "128.49", note: "起動直後は誰もが自分をルートと名乗る。" },
      { seg: ["sw1", "sw3"], dmac: "01:00:0C:CC:CC:CD", smac: "00:00:5E:00:53:C1", "VLAN": "10（タグ 10）", "ルート ID": "24586.00:00:5E:00:53:C1", "ルートパスコスト": "0", "送信ブリッジ ID": "24586.00:00:5E:00:53:C1", "ポート ID": "128.1", note: "より良い BPDU。SW3 はルート ID を SW1 に書き換える。VLAN 1 の BPDU は IEEE の 01:80:C2:00:00:00 へタグなしで出る。" },
    ], on: ["s1-bpdu", "s1-mcast", "s1-superior", "s1-root", "s2-bid", "s3-tag"] },
    { t: "BPDU は 2 秒ごと。ルート ID・ルートパスコスト・送信ブリッジ ID・ポート ID の順に比べ、小さいほうを良い情報とする。", path: ["sw1", "sw3"], on: ["s1-bpdu", "hdr-bpdu", "s1-timer", "s1-hello", "s1-fwd", "s1-maxage"] },
    { t: "SW3 は SW1 への直の道（コスト 20000）と SW2 経由（20000＋20000）を比べ、Gi1/0/49 をルートポートにする。SW2 も同じ理由で Gi1/0/49 をルートポートにする。", path: ["sw3", "sw1", "sw2"], on: ["s3-rootport", "s3-rpc", "s3-cost", "s3-method", "s2-rootport"] },
    { t: "残る SW2–SW3 の線では、両方ともルートまで 20000 で同じ。次に送信ブリッジ ID を比べ、MAC の小さい SW2 が指定ポート、SW3 の Gi1/0/50 が代替ポート（ディスカーディング）になる。ここで輪が切れる。", path: ["sw2", "sw3"], pk: [
      { seg: ["sw2", "sw3"], dmac: "01:00:0C:CC:CC:CD", smac: "00:00:5E:00:53:A2", "VLAN": "10（タグ 10）", "ルート ID": "24586.00:00:5E:00:53:C1", "ルートパスコスト": "20000", "送信ブリッジ ID": "32778.00:00:5E:00:53:A2", "ポート ID": "128.50", "フラグ": "役割＝指定・フォワーディング", note: "SW2 は自分のルートパスコストを入れて出す。" },
      { seg: ["sw3", "sw2"], dmac: "01:00:0C:CC:CC:CD", smac: "00:00:5E:00:53:B3", "VLAN": "10（タグ 10）", "ルート ID": "24586.00:00:5E:00:53:C1", "ルートパスコスト": "20000", "送信ブリッジ ID": "32778.00:00:5E:00:53:B3", "ポート ID": "128.50", "フラグ": "役割＝代替・ディスカーディング", note: "コストは同じで、送信ブリッジ ID（MAC :B3 > :A2）で負ける劣った BPDU。" },
    ], on: ["s2-desport", "s2-desbridge", "s2-forwarding", "s3-altport", "s3-discarding", "s3-inferior", "s3-blocking"] },
    { t: "できあがった木（アクティブトポロジー）は、SW3–SW1、SW2–SW1、SW2→SW3 の線の SW2 側だけ。ルートの SW1 は全部のポートが指定ポート。show spanning-tree vlan 10 で役割と状態を確かめる。", path: ["sw3", "sw1", "sw2"], on: ["s1-active", "s1-show", "s1-showdet", "s1-conv"] },
    { t: "教室の PC を Gi1/0/5 につなぐ。PortFast（エッジポート）なのですぐ転送になり、トポロジー変更も出さない。SW3 は PC の MAC を Gi1/0/5 の先として覚える。", path: ["pc", "sw3"], on: ["s3-portfast", "s3-edge", "s3-pfdefault", "s3-learn", "pc-mac", "s3-mactable"] },
    { ip: 4, t: "PC がゲートウェイ 192.168.10.1 の MAC を ARP で聞く。ブロードキャストは木の上だけを広がる。SW3 は代替ポート Gi1/0/50 には出さないので、SW2 から回って戻ってくることはない。", path: ["pc", "sw3", "sw1", "sw2"], pk: [
      { seg: ["pc", "sw3"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "VLAN": "10（タグなし）", "ARP": "192.168.10.1 の MAC は？", "SW3 が出すポート": "Gi1/0/49 だけ（Gi1/0/50 は破棄）" },
      { seg: ["sw3", "sw1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "VLAN": "10（タグ 10）", "ARP": "192.168.10.1 の MAC は？", note: "トランクでタグが付く。中身は変わらない。" },
      { seg: ["sw1", "sw2"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "VLAN": "10（タグ 10）", "ARP": "192.168.10.1 の MAC は？", "SW2 が出すポート": "職員室の端末へ。Gi1/0/50 から SW3 へも出すが、SW3 側が破棄", note: "SW1 も同じブロードキャストを SW2 へフラッディングする。木の端で止まる。" },
    ], on: ["pc-arp", "pc-bcast", "s3-flood", "s3-discarding", "pc-arpcache"] },
    { ip: 4, t: "PC が学習サーバー 192.168.20.10 へ ping を送る。SW3 から SW1 までは L2 のまま運ばれ、SW1 の SVI でルーティングされて MAC が付け替わり、TTL が 64 から 63 になる。", path: ["pc", "sw3", "sw1", "srv"], pk: [
      { seg: ["pc", "sw3"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "192.168.10.21", dip: "192.168.20.10", ttl: "64", "VLAN": "10（タグなし）" },
      { seg: ["sw3", "sw1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "192.168.10.21", dip: "192.168.20.10", ttl: "64", "VLAN": "10（タグ 10）", note: "ルートポート Gi1/0/49 からトランクへ。タグが付くだけで MAC も TTL も変わらない。" },
      { seg: ["sw1", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "192.168.10.21", dip: "192.168.20.10", ttl: "63", "VLAN": "20（タグなし）", note: "SVI でルーティング。MAC を付け替え、TTL を1減らす。" },
    ], on: ["pc-ping", "pc-addr", "pc-gw", "s1-svi", "pc-ttl", "srv-addr", "srv-icmp", "pc-frame"] },
    { ip: 6, t: "IPv6 では PC が近隣要請でゲートウェイ fe80::1 の MAC を聞く。宛先は要請ノードマルチキャスト。スイッチはこれもフラッディングするので、木の上だけを広がる。", path: ["pc", "sw3", "sw1"], on: ["pc-nd", "pc-mcast", "pc-icmpv6", "s3-flood", "pc-gw"] },
    { ip: 6, t: "PC が 2001:db8:a:20::10 へ ping を送る。SW1 でルーティングされ、MAC が付け替わり、ホップリミットが 64 から 63 になる。", path: ["pc", "sw3", "sw1", "srv"], pk: [
      { seg: ["pc", "sw3"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:a:10::21", dip: "2001:db8:a:20::10", ttl: "64", "VLAN": "10（タグなし）" },
      { seg: ["sw3", "sw1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:a:10::21", dip: "2001:db8:a:20::10", ttl: "64", "VLAN": "10（タグ 10）", note: "トランクでタグが付くだけ。" },
      { seg: ["sw1", "srv"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "2001:db8:a:10::21", dip: "2001:db8:a:20::10", ttl: "63", "VLAN": "20（タグなし）", note: "ホップリミットを1減らす。" },
    ], on: ["pc-ping", "pc-icmpv6", "pc-addr", "s1-svi", "pc-hoplimit", "srv-addr"] },
    { t: "生徒が学習サイト（HTTPS、TCP 443）を開いて課題を始める。ここまでは、どの線も止まっている代替ポート1つを除いてふつうに流れている。", path: ["pc", "sw3", "sw1", "srv"], on: ["srv-https", "pc-addr"] },
    { t: "授業中、誰かが教室の壁の差し込み口（SW3 Gi1/0/24）と職員室の机の差し込み口（SW2 Gi1/0/24）を長い LAN ケーブルでつないでしまう。どちらも PortFast なので、リンクが上がった瞬間は転送になり、輪ができかける。", path: ["sw3", "sw2"], on: ["s3-portfast", "s3-edge", "s1-loop", "pc-nottl"] },
    { t: "エッジポートも BPDU は出している。SW3 の Gi1/0/24 は SW2 の BPDU を受けた時点でエッジをやめ、ふつうのポートとして役割を決め直す。SW2 側は指定ポートとして提案を立てた BPDU を出す。", path: ["sw2", "sw3"], pk: [
      { seg: ["sw2", "sw3"], dmac: "01:80:C2:00:00:00", smac: "00:00:5E:00:53:A2", "VLAN": "10（アクセスポートなのでタグなし）", "ルート ID": "24586.00:00:5E:00:53:C1", "ルートパスコスト": "20000", "送信ブリッジ ID": "32778.00:00:5E:00:53:A2", "ポート ID": "128.24", "フラグ": "提案（0x02）・役割＝指定", note: "アクセスポートなので IEEE の宛先 01:80:C2:00:00:00 へタグなしで出る。SW2 はこの線の指定ポートになろうと提案する。" },
      { seg: ["sw3", "sw2"], dmac: "01:80:C2:00:00:00", smac: "00:00:5E:00:53:B3", "VLAN": "10（タグなし）", "ルート ID": "24586.00:00:5E:00:53:C1", "ルートパスコスト": "20000", "送信ブリッジ ID": "32778.00:00:5E:00:53:B3", "ポート ID": "128.24", "フラグ": "合意（0x40）・役割＝代替", note: "SW3 にとっては SW1 への直の道のほうが安いので、このポートは代替（破棄）。止まっているのですぐ合意を返せる。" },
    ], on: ["s2-pa", "s2-sync", "s2-flags", "s2-linktype", "s3-edge", "s3-altport", "s2-portid", "s2-portprio"] },
    { t: "SW3 から SW2 へは、Gi1/0/50 と Gi1/0/24 の2本とも代替ポート（ディスカーディング）。SW2 側の2本は指定ポートとして転送するが、SW3 が受け取らないので輪にならない。収束は1秒もかからない。", path: ["sw3", "sw2"], on: ["s3-altport", "s3-discarding", "s2-desport", "s1-conv", "s1-rstp"] },
    { t: "新しく転送になったのは SW2 の Gi1/0/24（エッジでない指定ポート）なので、SW2 が TC を立てた BPDU を広め、VLAN 10 の MAC の表が学び直される。PC の通信は表が戻るまでの一瞬フラッディングになるだけで、切れない。", path: ["sw2", "sw1", "sw3"], on: ["s2-tc", "s2-tcwhile", "s3-mactable", "s3-aging", "s3-flood"] },
    { t: "PC から学習サーバーへの ping も Web もそのまま続く。生徒は何も気づかない。", path: ["pc", "sw3", "sw1", "srv"], on: ["pc-ping", "srv-https", "srv-icmp"] },
    { t: "情シスの先生が show spanning-tree detail でトポロジー変更の回数と最後のポート（SW2 Gi1/0/24）を見つける。教室と職員室の差し込み口には BPDU ガードを入れ、次からは BPDU が来た時点でポートごと止めることにした。", path: ["sw1", "sw2", "sw3"], on: ["s1-showdet", "s3-bpduguard", "s3-errdis", "s3-showerr", "s3-errrec"] },
    { t: "あわせて SW1 の下向きのポートにルートガード、SW2・SW3 の上りにループガードを入れる。誰かが強い BPDU を出すスイッチをつないでも根を奪われず、光の片方向故障でも代替ポートが勝手に転送を始めない。", path: ["sw1", "sw2", "sw3"], on: ["s1-rootguard", "s1-takeover", "s2-loopguard", "s2-unidir", "s2-udld", "s2-incons"] },
    { t: "まとめ：L2 のフレームには TTL がないので、輪ができるとブロードキャストストーム・MAC フラップ・フレームの重複で LAN が止まる。STP は BPDU で根を選び、コストで道を選び、余った線を止める。根はプライオリティで決めておき、端末のポートは PortFast と BPDU ガードで守る。", path: ["sw3", "sw1", "sw2"], on: ["s1-loop", "s1-storm", "s1-flap", "s1-dup", "pc-nottl", "s1-stp", "s1-root", "s3-bpduguard"] },
  ],

  faults: [
    {
      id: "bpdufilter-loop", l: "差し込み口に BPDU フィルタを入れていて、余分なケーブルで本当のループができる",
      after: 13,
      at: "sw3",
      steps: [
        { t: "教室と職員室の差し込み口に、ポートごとの spanning-tree bpdufilter enable が入っていた。余分なケーブルの両端は BPDU を出さず、受けても無視するので、STP からはこの線が見えない。両端とも転送のまま輪ができる。", path: ["sw3", "sw2"], on: ["s3-bpdufilter", "s3-edge", "s1-loop", "pc-nottl"] },
        { t: "PC の ARP（IPv6 では近隣要請）が輪に入る。SW3→SW2→SW1→SW3 と回るたびにフラッディングで増え、TTL がないので止まらない。数秒で線は満杯、スイッチの CPU も張りつく。", path: ["sw3", "sw2", "sw1", "sw3", "sw2"], pk: [
          { seg: ["pc", "sw3"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "VLAN": "10", "中身": ["ARP：192.168.10.1 の MAC は？", "近隣要請：fe80::1 の MAC は？（宛先 33:33:FF:00:00:01）"], "数": "1つ" },
          { seg: ["sw3", "sw2"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "VLAN": "10", "数": "1周ごとに増える", note: "同じフレームがそのまま回る。L2 には減らす欄がない。" },
          { seg: ["sw1", "sw3"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", "VLAN": "10", "数": "数秒で毎秒数十万", note: "SW3 に戻ってきて、また PC と輪へ出される。" },
        ], on: ["s1-storm", "pc-bcast", "pc-mcast", "s3-flood", "s1-dup"] },
        { t: "PC の MAC が Gi1/0/5 と Gi1/0/24 の両方から届き、SW3 の表の行が行き来する。MAC フラップのログが出続け、ユニキャストも届け先が定まらない。", path: ["sw3"], on: ["s1-flap", "s3-mactable", "s3-learn", "pc-mac"] },
        { t: "教室も職員室も、VLAN 10 の全員がつながらなくなる。PC の ping は「要求がタイムアウトしました」、学習サイトは読み込みが終わらない。", path: ["pc"], on: ["pc-ping", "srv-https"] },
      ],
      check: "スイッチの線の LED が一斉に激しく点滅し、show interfaces の入力レートが張りつき、MACFLAP のログが出ていればループ。輪の候補の線（ここでは Gi1/0/24）を1本ずつ抜いて確かめ、ポートの bpdufilter を外して BPDU ガードにする。ストーム制御を入れておけば被害を小さくできる。",
    },
    {
      id: "root-lost", l: "root primary が保存されておらず、再起動のあと職員室のスイッチがルートになる",
      after: 7,
      at: "sw1",
      steps: [
        { t: "停電のあと SW1 が起動すると、プライオリティは既定の 32768 に戻っていた（root primary を書いたが保存していなかった）。3台とも 32778 で並び、MAC のいちばん小さい SW2（:A2）がルートブリッジになる。", path: ["sw1", "sw2", "sw3"], on: ["s1-root", "s1-rootpri", "s2-bid", "s2-prio", "s1-superior"] },
        { t: "SW1 も SW3 も SW2 への線がルートポートになる。SW1–SW3 の線はどちらもルートまで 20000 で同じなので、ブリッジ ID の小さい SW3（:B3）が指定、SW1 の Gi1/0/1 が代替ポート（ディスカーディング）になる。教室とサーバー室の直の線が止まる。", path: ["sw1", "sw3"], on: ["s3-altport", "s3-discarding", "s2-desport", "s3-rpc", "s1-active"] },
        { t: "PC から学習サーバーへのフレームは、SW3→SW2→SW1 と職員室を回る。全部の教室の通信が SW2 の線に集まり、授業が始まると混んで遅くなる。", path: ["pc", "sw3", "sw2", "sw1", "srv"], pk: [
          { seg: ["pc", "sw3"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["192.168.10.21", "2001:db8:a:10::21"], dip: ["192.168.20.10", "2001:db8:a:20::10"], ttl: "64", "VLAN": "10" },
          { seg: ["sw3", "sw2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["192.168.10.21", "2001:db8:a:10::21"], dip: ["192.168.20.10", "2001:db8:a:20::10"], ttl: "64", "VLAN": "10（タグ 10）", "通る線": "SW3 Gi1/0/50（新しいルートポート）", note: "SW1 への直の線は止まっているので職員室へ。" },
          { seg: ["sw2", "sw1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["192.168.10.21", "2001:db8:a:10::21"], dip: ["192.168.20.10", "2001:db8:a:20::10"], ttl: "64", "VLAN": "10（タグ 10）", note: "L2 の回り道なので TTL は減らない。遅さは ping の値には少ししか出ない。" },
        ], on: ["s3-rootport", "s2-rootport", "pc-ttl", "pc-hoplimit"] },
        { t: "通信は届くが、昼休みや授業の始めに学習サイトがとても遅くなる。ping は通るので「ネットワークは生きている」と見えてしまう。", path: ["pc"], on: ["pc-ping", "srv-https"] },
      ],
      check: "SW1 で show spanning-tree vlan 10 を見て「This bridge is the root」が出ていなければこれ。Root ID の MAC と Root port を確かめ、spanning-tree vlan 10 root primary を入れ直して write memory で保存する。",
    },
    {
      id: "bpduguard-errdis", l: "先生が PC の差し込み口に小さなスイッチをはさみ、BPDU ガードでポートごと止まる",
      after: 19,
      at: "sw3",
      steps: [
        { t: "PC を増やそうと、先生が Gi1/0/5 の差し込み口に STP を話す小さなスイッチをはさむ。その小さなスイッチが BPDU を出し、BPDU ガードが受けた瞬間に Gi1/0/5 を err-disabled にする。", path: ["pc", "sw3"], on: ["s3-bpduguard", "s3-errdis", "s3-edge", "s1-bpdu"] },
        { t: "リンクが落ち、PC からはケーブルが抜けたように見える。IPv4 の ARP も IPv6 の近隣要請もどこにも届かない。", path: ["pc"], on: ["pc-arp", "pc-nd", "pc-addr"] },
        { t: "教室の PC の画面には「ネットワーク ケーブルが接続されていません」と出る。小さなスイッチの先の PC も同じ。", path: ["pc"], on: ["pc-ping", "srv-https"] },
      ],
      check: "SW3 で show interfaces status err-disabled を見て、Gi1/0/5 の理由が bpduguard ならこれ。小さなスイッチを外して shutdown → no shutdown で戻す（errdisable recovery cause bpduguard があれば 300 秒で自動で戻る）。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（802.1Q タグ付き）", src: [IEEE1QWG],
      fields: [
        ["宛先MACアドレス", 48, "ARP は FF:FF:FF:FF:FF:FF。BPDU は 01:80:C2:00:00:00（IEEE）か 01:00:0C:CC:CC:CD（PVST+）。"],
        ["送信元MACアドレス", 48, "スイッチが表に覚える欄。ループでは同じ値が2つのポートから届く。"],
        ["TPID", 16, "0x8100。トランクの上だけで付く。"],
        ["PCP・DEI・VID", 16, "VID は 10。Rapid PVST+ は VLAN ごとに BPDU を出す。"],
        ["タイプ", 16, "IPv4 は 0x0800、ARP は 0x0806、IPv6 は 0x86DD。BPDU は 802.3 の長さ＋LLC で運ぶ。"],
        ["データ", 0, "IP パケット・ARP・BPDU。"],
        ["FCS", 32, "誤りを見つける検査値。中継の回数を数える欄はどこにもない（TTL がない）。"],
      ],
    },
    bpdu: {
      title: "RSTP の BPDU（構成 BPDU）", src: [IEEE1D, RSTP],
      fields: [
        ["プロトコル ID", 16, "0x0000。"],
        ["バージョン", 8, "RSTP は 2（802.1D は 0）。"],
        ["BPDU タイプ", 8, "RSTP は 0x02。"],
        ["フラグ", 8, "TC・提案・ポートの役割（2ビット）・ラーニング・フォワーディング・合意・TCA。"],
        ["ルート ID", 64, "ルートと信じているスイッチのブリッジ ID。24586.00:00:5E:00:53:C1。"],
        ["ルートパスコスト", 32, "送り主からルートまでのコスト。SW1 は 0、SW2 は 20000。"],
        ["送信ブリッジ ID", 64, "送り主のブリッジ ID。コストが同じときの決め手。"],
        ["ポート ID", 16, "送り主のポートプライオリティとポート番号（128.24 など）。最後の決め手。"],
        ["メッセージエージ", 16, "ルートから何段離れたか。"],
        ["最大エージ", 16, "20 秒。"],
        ["Hello タイム", 16, "2 秒。"],
        ["フォワードディレイ", 16, "15 秒。"],
        ["バージョン1の長さ", 8, "0。"],
      ],
    },
  },
};
