/*
  シナリオ：浦添の事務所で、新しいノート PC が IPv6 のアドレスを SLAAC と DHCPv6 で自分で作り、重なりを確かめてから通信する

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は IPv6 のアドレスの自動設定と近隣探索（ND）：リンクローカルアドレス（fe80::/10）を最初に作り、
  送信元 :: と要請ノードマルチキャストの NS で DAD をする。RS（ff02::2）と RA（ff02::1）の M・O・A・L フラグ、
  プレフィックス情報、Router Lifetime、RDNSS。インタフェース ID の作り方（修正 EUI-64・RFC 7217・一時アドレス RFC 8981）、
  ステートフル DHCPv6（SOLICIT・ADVERTISE・REQUEST・REPLY、UDP 546/547、DUID、リレー）とステートレス DHCPv6、
  近隣キャッシュの状態（INCOMPLETE・REACHABLE・STALE）。IPv4 の版は DHCP（DORA）と ARP で同じことを比べる。
  アドレスの計算は vlsm、IPoE と MAP-E は dualstack、DHCP リレーと HSRP は campus、RA ガードと DHCP スヌーピングは snoop、
  NAT64 は nat64 が受け持つので、ここでは深入りしない。
  例の値は私設アドレス 192.168.0.0/16、RFC 3849 の 2001:db8::/32、RFC 5737 の 192.0.2.0/24・203.0.113.0/24、
  RFC 7042 の MAC 00:00:5E:00:53:xx を使う。

  この例の値
    事務所の LAN（R1 g0/0/1）  192.168.10.0/24・2001:db8:a:10::/64   R1 は 192.168.10.1・2001:db8:a:10::1・fe80::1（MAC :01）
    サーバーの LAN（R1 g0/0/2） 192.168.20.0/24・2001:db8:a:20::/64   R1 は 192.168.20.1・2001:db8:a:20::1（MAC :02）
    R1 の WAN（g0/0/0）        203.0.113.2（NAPT）・2001:db8:ffff:1:200:5eff:fe00:5303（SLAAC、MAC :03）
    ノート PC（MAC :0A）
      リンクローカル  fe80::8d4e:2a17:c3b9:61f0（要請ノード ff02::1:ffb9:61f0）
      安定したアドレス 2001:db8:a:10:3c1a:9f2e:47b0:d5c8（RFC 7217）
      一時アドレス    2001:db8:a:10:a4e1:7b02:96f3:1d57（RFC 8981、外への送信元）
      DHCPv6         2001:db8:a:10::25      IPv4（DHCP） 192.168.10.25/24
      （修正 EUI-64 なら 2001:db8:a:10:200:5eff:fe00:530a になる）
    複合機（MAC :50） 手動で 192.168.10.50・2001:db8:a:10::50
    事務所のサーバー（DHCP・DHCPv6・DNS・ファイル共有、MAC :20） 192.168.20.10・2001:db8:a:20::10
      DHCP のプール 192.168.10.20〜.99（リース8日）、DHCPv6 のプール 2001:db8:a:10::20〜::99
    プロバイダのルーター（MAC :10・:11） 203.0.113.1・fe80::10、IX のルーター（MAC :30）
    東京の Web サーバー www.example.jp  192.0.2.80・2001:db8:80::80

  R1 の設定（要点）
    ipv6 unicast-routing
    interface g0/0/0 → ip address 203.0.113.2 255.255.255.252／ip nat outside／ipv6 address autoconfig default
    interface g0/0/1 → ip address 192.168.10.1 255.255.255.0／ip helper-address 192.168.20.10／ip nat inside
                       ipv6 address 2001:db8:a:10::1/64／ipv6 address fe80::1 link-local
                       ipv6 nd managed-config-flag／ipv6 nd other-config-flag
                       ipv6 nd ra dns server 2001:db8:a:20::10 3600
                       ipv6 dhcp relay destination 2001:db8:a:20::10
    interface g0/0/2 → ip address 192.168.20.1 255.255.255.0／ipv6 address 2001:db8:a:20::1/64
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CISCO_ND = { label: "Cisco「IOS IPv6 Command Reference - ipv6 mo to ipv6 ospf da」（ipv6 nd managed-config-flag・other-config-flag・ra dns server・ra lifetime・prefix）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipv6/command/ipv6-cr-book/ipv6-i3.html" };
const CISCO_A = { label: "Cisco「IOS IPv6 Command Reference - ipv6 a to ipv6 g」（ipv6 address autoconfig・ipv6 dhcp relay destination など）", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipv6/command/ipv6-cr-book/ipv6-i1.html" };

export default {
  id: "slaac",
  order: 89,
  title: "浦添の事務所で、新しいノート PC が IPv6 のアドレスを SLAAC と DHCPv6 で自分で作り、重なりを確かめてから通信する",
  lead: "浦添の事務所の LAN に新しいノート PC をつなぐと、まずリンクローカルアドレスを作って DAD で重なりを確かめ、RS で呼んだ RA の M・O・A フラグを見て、SLAAC（RFC 7217 の安定した ID と一時アドレス）とステートフル DHCPv6 の両方でアドレスを持つ。近隣キャッシュで相手の MAC を引き、事務所のサーバーと東京の https://www.example.jp/ に届くまで。IPv4 の版は DHCP（DORA）と ARP で同じ流れを比べる。",
  /* 区間。place は地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "office", label: "事務所の LAN", place: "urasoe", line: 0 },
    { id: "edge", label: "事務所のルーター", place: "urasoe", line: 0 },
    { id: "srvroom", label: "事務所のサーバー室", place: "urasoe", line: 1 },
    { id: "isp", label: "プロバイダ", place: "urasoe", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dc", label: "Web のデータセンター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。浦添は市役所のあたり。沖縄と本土の間は web.mjs と同じ海底ケーブル2本と基幹回線を描く */
  geo: {
    places: [
      { id: "urasoe", label: "沖縄・浦添", sub: "事務所（ノート PC・R1・サーバー）とプロバイダ", lon: 127.7219, lat: 26.2456, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX と www.example.jp のデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    via: [["isprt", "ix"]],
    sources: [
      { label: "浦添市公式サイト（市役所は浦添市安波茶1-1-1。点の位置は市役所のあたり）", href: "https://www.city.urasoe.lg.jp/" },
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(4291, "IPv6 のアドレス体系"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(4429, "楽観的 DAD"),
    RFC(7217, "安定したインタフェース ID"), RFC(8981, "一時アドレス"), RFC(8415, "DHCPv6"), RFC(8106, "RDNSS"),
    RFC(3646, "DHCPv6 の DNS オプション"), RFC(3810, "MLDv2"), RFC(6724, "既定のアドレス選択"), RFC(8200, "IPv6"),
    RFC(2131, "DHCP"), RFC(826, "ARP"), RFC(5227, "IPv4 のアドレス競合検出"), RFC(3927, "IPv4 のリンクローカル"),
    CISCO_ND, CISCO_A,
  ],
  devices: [
    /* ---------------- 事務所の LAN ---------------- */
    {
      id: "laptop", l: "ノートPC", full: "新しいノート PC", zone: "office", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "持ち運べるパソコン。OS が IPv6 のアドレスの自動設定（SLAAC・DHCPv6）と IPv4 の DHCP を受け持つ。",
      s: [RFC(4862, "SLAAC")],
      r: "このシナリオの出発点。LAN につなぐと、手で何も設定せずに IPv6 と IPv4 のアドレスを自分で用意する。",
      c: [
        {
          id: "lp-lla", l: "リンクローカルアドレス", t: false, d: "IPv6 で、同じリンク（ルーターで区切られた範囲）の中だけで使うユニキャストアドレス。fe80::/10 で始まり、すべての IPv6 インタフェースが必ず1つ持つ。ルーターはこれを宛先・送信元にしたパケットを転送しない。", s: [RFC(4291, "IPv6 のアドレス体系")], ly: "L3", ip: 6, v: "fe80::8d4e:2a17:c3b9:61f0",
          r: "ルーターがいなくても最初に自分で作るアドレス。fe80::/10 の中で、上位64ビットは fe80:: に決まっている。RS・DAD・DHCPv6 はこれでやり取りする。",
          rel: ["lp-dad", "lp-rs"],
          c: [
            { id: "lp-zoneid", l: "ゾーン ID", ly: "L3", v: "fe80::1%12", r: "リンクローカルはどのインタフェースでも同じ fe80:: なので、%12 のようにインタフェースの番号を添えて区別する。" },
          ],
        },
        {
          id: "lp-dad", l: "DAD", ly: "L3", ip: 6,
          r: "作ったアドレスを使う前に、同じリンクに同じアドレスの機器がいないかを NS で確かめる。リンクローカル・SLAAC・DHCPv6 のどのアドレスにも行う。",
          rel: ["lp-lla", "prn-static"],
          c: [
            { id: "lp-unspec", l: "未指定アドレス", ly: "L3", v: "::", r: "確かめている間は自分のアドレスをまだ使えないので、NS の送信元は :: にする。" },
            {
              id: "lp-solnode", l: "要請ノードマルチキャストアドレス", ly: "L3", v: "ff02::1:ffb9:61f0",
              r: "確かめたいアドレスの下位24ビット（b9:61f0）を ff02::1:ff00:0/104 に付けた宛先。同じ下位24ビットの機器だけが受け取るので、全員を起こさない。",
              c: [
                { id: "lp-mcast", l: "マルチキャストアドレス", t: false, d: "IPv6 で、グループに入った機器だけが受け取る宛先アドレス。ff00::/8 で始まり、IPv6 ではブロードキャストの代わりに使う。", s: [RFC(4291, "IPv6 のアドレス体系")], ly: "L3", v: "ff00::/8", r: "IPv6 にはブロードキャストがなく、近隣探索も DHCPv6 もマルチキャスト（ff で始まる）で送る。" },
                { id: "lp-scope", l: "スコープ", tc: ["ccna"], ly: "L3", v: "ff02 の 2＝リンク", r: "ff02:: の 2 は「このリンクの中だけ」の意味。NS・RS・RA・SOLICIT はルーターを越えない。" },
                { id: "lp-mcmac", l: "マルチキャスト MAC アドレス", ly: "L2", v: "33:33:FF:B9:61:F0", r: "33:33 の後ろに IPv6 アドレスの下位32ビットを付けた宛先 MAC。NIC はこの MAC のフレームだけを受け取る。" },
                {
                  id: "lp-mld", l: "MLD", t: false, ly: "L3",
                  d: "Multicast Listener Discovery。IPv6 の端末が、どのマルチキャストグループを受け取りたいかを ICMPv6 でルーターやスイッチに知らせる仕組み。IPv4 の IGMP にあたる。",
                  s: [RFC(3810, "MLDv2"), RFC(4862, "SLAAC")],
                  r: "NS を送る前に、要請ノードマルチキャストのグループに入ると MLD のレポートで知らせる（RFC 4862 5.4.2）。",
                  rel: ["sw-mld"],
                },
              ],
            },
            {
              id: "lp-dadns", l: "DAD の NS", t: "近隣要請", tc: ["ccna"], ly: "L3", v: "ターゲット fe80::8d4e:2a17:c3b9:61f0",
              r: "「このアドレスを使っている人はいますか」と尋ねる NS。答え（NA）が1秒（RetransTimer）のうちに来なければ、自分のものとして使い始める。",
              c: [
                { id: "lp-tentative", l: "仮のアドレス", t: false, ly: "L3", d: "DAD が終わるまでのアドレスの状態（tentative）。自分宛ての NS と NA 以外には使わず、パケットの送信元にもしない。", s: [RFC(4862, "SLAAC")], r: "確かめ終わるまで、作ったアドレスはこの状態で待つ。" },
                { id: "lp-nsmsg", l: "NS のメッセージ", t: false, ly: "L3", d: "ICMPv6 タイプ 135 の近隣要請。ターゲットアドレスと、送り主の MAC（送信元リンク層アドレスのオプション）を入れる。", s: [RFC(4861, "IPv6 の近隣探索")], r: "DAD の NS は送信元が :: なので、送り主の MAC のオプションを付けない決まり（RFC 4861 7.2.2）。", c: [{ id: "hdr-ns", hdr: "ns" }] },
              ],
            },
            { id: "lp-dupstate", l: "重複したアドレス", t: false, ly: "L3", d: "DAD で同じアドレスの機器が見つかったアドレスの状態（duplicate）。インタフェースに残るが、通信には使わない。", s: [RFC(4862, "SLAAC")], r: "NA が返ってきたらこの状態になる。リンクローカルが重なると、そのインタフェースの IPv6 は止まる。" },
            { id: "lp-optimistic", l: "楽観的 DAD", t: false, ly: "L3", d: "DAD の終わりを待たずに、制限つきで新しいアドレスを使い始めてよいとする方法。重なっていたらすぐやめる。", s: [RFC(4429, "楽観的 DAD")], r: "対応する OS なら、SLAAC のアドレスを1秒待たずに使える。重なりの少ない乱数の ID と組み合わせる前提。" },
          ],
        },
        {
          id: "lp-slaac", l: "SLAAC", ly: "L3", ip: 6,
          r: "RA のプレフィックス 2001:db8:a:10::/64 に、自分で作ったインタフェース ID を足してアドレスを作る。サーバーに台帳がないので、プールが尽きることがない。",
          rel: ["rt-ra"],
          c: [
            {
              id: "lp-rs", l: "ルーター要請", ly: "L3", v: "宛先 ff02::2",
              r: "RA の定期便（200秒ごと）を待たずに、すぐ RA をもらうために送る。答えがなければ4秒おきに最大3回送る。",
              c: [{ id: "lp-allrouters", l: "全ルーターマルチキャスト", ly: "L3", v: "ff02::2", r: "RS の宛先。ipv6 unicast-routing でルーターとして動いている機器だけがこのグループに入る。" }],
            },
            {
              id: "lp-ifid", l: "プレフィックスとインタフェース ID", t: "サブネットプレフィックスとインタフェース ID", ly: "L3", v: "2001:db8:a:10 ＋ 3c1a:9f2e:47b0:d5c8",
              r: "上位64ビットは RA でもらい、下位64ビットのインタフェース ID は PC が作る。作り方は3通りある。",
              c: [
                {
                  id: "lp-eui64", l: "修正 EUI-64", ly: "L3", v: "00:00:5E:00:53:0A → 200:5eff:fe00:530a",
                  r: "MAC の真ん中に FFFE を入れ、U/L ビットを反転して作る昔からの方法。MAC がアドレスに出てしまい、どこへ行っても同じ ID で追われるので、今の OS はふつう使わない（R1 の WAN 側は使う）。",
                  c: [
                    { id: "lp-ulbit", l: "U/L ビット", ly: "L3", v: "00 → 02", r: "MAC の先頭バイトの下から2番目のビット。反転するので 00 が 02 になる。" },
                    { id: "lp-fffe", l: "FFFE", ly: "L3", v: "00005E | FFFE | 00530A", r: "48ビットの MAC を前後24ビットに分け、真ん中に入れて64ビットにする。" },
                  ],
                },
                { id: "lp-stableid", l: "安定した乱数のインタフェース ID", ly: "L3", v: "3c1a:9f2e:47b0:d5c8", r: "この PC はプレフィックス・NIC・秘密の鍵からハッシュで ID を作る（RFC 7217）。事務所では毎回同じアドレスになり、別のネットワークでは別の値になる。" },
              ],
            },
            {
              id: "lp-temp", l: "一時アドレス", ly: "L3", v: "2001:db8:a:10:a4e1:7b02:96f3:1d57",
              r: "乱数の ID で作り、時間がたつと作り直すアドレス（RFC 8981）。外への通信の送信元に使い、相手に同じ PC だと追われにくくする。",
              c: [{ id: "lp-lifetime", l: "有効寿命と優先寿命", ly: "L3", v: "一時アドレスは優先1日・有効2日", r: "優先寿命が切れると新しい通信には使わず（非推奨）、新しい一時アドレスを作る。有効寿命が切れると消す。" }],
            },
            { id: "lp-sas", l: "既定のアドレス選択", ly: "L3", v: "一時アドレスを優先（規則7）", r: "アドレスが4つもあるので、送るたびに RFC 6724 の規則で送信元を選ぶ。この PC は一時アドレスを選ぶ。" },
          ],
        },
        {
          id: "lp-dhcp6", l: "DHCPv6", ly: "L7", ip: 6,
          r: "RA の M フラグが 1 なので、SLAAC とは別に DHCPv6 でもアドレスをもらう。デフォルトゲートウェイは DHCPv6 では配られず、RA でしか分からない。",
          rel: ["rt-mflag", "srv-dhcp6"],
          c: [
            {
              id: "lp-stateful", l: "ステートフル DHCPv6", tc: ["ccna"], ly: "L7",
              r: "サーバーが「どの DUID に何を貸したか」を覚える方式。管理者がアドレスと PC の対応を台帳で追える。",
              c: [
                { id: "lp-sarr", l: "SOLICIT・ADVERTISE・REQUEST・REPLY", t: "SARR", ly: "L7", r: "IPv4 の DORA にあたる4回のやり取り。最初の SOLICIT はアドレスがないのでリンクローカルから送る。", c: [{ id: "hdr-dhcp6", hdr: "dhcp6" }] },
                { id: "lp-iana", l: "IA_NA", ly: "L7", v: "2001:db8:a:10::25", r: "REPLY の中の、一時ではないアドレスの入れ物。寿命（T1・T2）も入る。" },
                { id: "lp-duid", l: "DUID", tc: ["ccna"], ly: "L7", v: "DUID-LLT（…00:00:5E:00:53:0A）", r: "IPv4 の DHCP が MAC でクライアントを見分けるのに対し、DHCPv6 は DUID で見分ける。" },
              ],
            },
            { id: "lp-rapid", l: "Rapid Commit", tc: ["ccna"], ly: "L7", r: "クライアントとサーバーの両方が対応していれば、SOLICIT と REPLY の2回で済ませる。この事務所のサーバーは使わず4回で進む。" },
            { id: "lp-stateless", l: "ステートレス DHCPv6", tc: ["ccna"], ly: "L7", r: "M=0・O=1 の RA なら、アドレスは SLAAC だけで作り、DHCPv6 では DNS サーバーなどだけをもらう。この事務所は M=1 なので使わない。",
              c: [{ id: "lp-infreq", l: "INFORMATION-REQUEST", t: false, ly: "L7", d: "アドレスはいらず、DNS サーバーなどの設定だけを求める DHCPv6 のメッセージ（タイプ 11）。サーバーは REPLY で答え、だれに配ったかを覚えない。", s: [RFC(8415, "DHCPv6")], r: "ステートレス DHCPv6 のときに SOLICIT の代わりに送る。" }] },
            { id: "lp-ff0212", l: "ff02::1:2", ly: "L7", v: "ff02::1:2", r: "SOLICIT の宛先。同じリンクの DHCPv6 サーバーとリレー（ここでは R1）が受け取る。" },
            { id: "lp-dhcp6port", l: "DHCPv6 のポート", t: false, ly: "L4", v: "UDP 546 → 547", d: "DHCPv6 のクライアントは UDP 546 番、サーバーとリレーは UDP 547 番で待つ。", s: [RFC(8415, "DHCPv6")], r: "IPv4 の DHCP（68 → 67）とは番号が違う。ACL で止めないよう気をつける。" },
            { id: "lp-decline6", l: "DECLINE（DHCPv6）", t: false, ly: "L7", d: "DHCPv6 でもらったアドレスが DAD で重なっていたとき、クライアントがサーバーに知らせるメッセージ（タイプ 9）。", s: [RFC(8415, "DHCPv6")], r: "重なったアドレスを使わずにサーバーへ返す。サーバーはそのアドレスを配らなくなる。" },
          ],
        },
        {
          id: "lp-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4,
          r: "IPv4 にはアドレスを自分で作る仕組みがないので、DHCP サーバーから借りる。サーバーは別のネットワークなので R1 がリレーする。",
          rel: ["rt-helper", "srv-dhcp"],
          c: [
            {
              id: "lp-dora", l: "DORA", tc: ["ccna"], ly: "L7",
              r: "DISCOVER → OFFER → REQUEST → ACK。DHCPv6 の SARR と同じ4回だが、IPv4 はブロードキャストで探す。",
              c: [
                { id: "lp-discover", l: "DHCPDISCOVER", ly: "L7", v: "0.0.0.0 → 255.255.255.255", r: "まだアドレスがないので、送信元 0.0.0.0 のブロードキャストで探す（DAD の送信元 :: に似ている）。" },
                { id: "lp-offer", l: "DHCPOFFER", ly: "L7", r: "サーバーが「192.168.10.25 をどうぞ」と候補を返す。R1 がリレーして PC に届ける。" },
                { id: "lp-request", l: "DHCPREQUEST", ly: "L7", r: "「その 192.168.10.25 を使います」と申し込む。リースの延長でもこれを使う。" },
                { id: "lp-ack", l: "DHCPACK", ly: "L7", v: "192.168.10.25/24", r: "アドレス・マスク・デフォルトゲートウェイ・DNS サーバーがまとめて決まる（DHCPv6 と違いゲートウェイも配る）。" },
              ],
            },
            { id: "lp-dhcpport", l: "DHCP のポート", ly: "L4", v: "UDP 68 → 67", r: "IPv4 の DHCP はクライアント 68 番・サーバー 67 番。DHCPv6 の 546・547 と比べて覚える。" },
            { id: "lp-lease", l: "リース", tc: ["ccna"], ly: "L7", v: "8日（半分の4日で延長）", r: "借りたアドレスを使ってよい期間。SLAAC の有効寿命・優先寿命にあたる。" },
            { id: "lp-decline", l: "DHCPDECLINE", ly: "L7", r: "もらったアドレスがすでに使われていたとき、サーバーに知らせて断る。DHCPv6 の DECLINE と同じ役目。" },
            { id: "lp-garp", l: "Gratuitous ARP", tc: ["ccna"], ly: "L2", r: "アドレスを使い始めたことを LAN に知らせる ARP。IPv6 で DAD のあとに送る、頼まれない NA にあたる。" },
            { id: "lp-apipa", l: "APIPA", t: "APIPA と 169.254", ly: "L3", v: "169.254.x.x", r: "DHCP の答えがないとき、自分で 169.254.0.0/16 のアドレスを付ける。同じ LAN の中しか届かず、ゲートウェイもない。" },
          ],
        },
        {
          id: "lp-ipconfig", l: "ipconfig /all", ly: "L7",
          r: "設定がそろったかを確かめるコマンド。IPv6 はアドレスが4つ並び、IPv4 は1つだけ。",
          c: [
            { id: "lp-ipv6addr", l: "IPv6 アドレス", ly: "L3", ip: 6, v: "128ビット", r: "上位64ビットがプレフィックス、下位64ビットがインタフェース ID。fe80:: で始まるものはリンクローカル。" },
            { id: "lp-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "安定・一時・DHCPv6 の3つ", r: "インターネットで通じるアドレスを3つ同時に持つ。IPv6 では1つのインタフェースに複数のアドレスが当たり前。" },
            { id: "lp-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "RA のプレフィックス情報の L フラグで「2001:db8:a:10::/64 は直接届く」と分かる。DHCPv6 のアドレスは /128 で、範囲は教えてくれない。",
              c: [{ id: "lp-slash64", l: "/64", ly: "L3", v: "2001:db8:a:10::/64", r: "SLAAC はインタフェース ID が64ビットの前提なので、LAN のプレフィックスは /64 にする。" }] },
            { id: "lp-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0", r: "DHCP の ACK で届く。192.168.20.10 は自分のネットワークの外だと分かる。" },
            { id: "lp-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1%12", r: "IPv4 は DHCP で、IPv6 は RA の送り主（リンクローカルアドレス）で決まる。" },
            { id: "lp-renew", l: "ipconfig /release と /renew", ly: "L7", r: "IPv4 の DHCP をやり直す。IPv6 の DHCPv6 は ipconfig /release6・/renew6 で、SLAAC のアドレスはこれでは変わらない。" },
            { id: "lp-dnsaddr", l: "DNS サーバー", ly: "L7", v4: "192.168.20.10", v6: "2001:db8:a:20::10", r: "IPv6 は DHCPv6 の DNS オプションと RA の RDNSS の両方で同じアドレスが届く。" },
          ],
        },
        {
          id: "lp-nd", l: "近隣探索", tc: ["ccna"], ly: "L3", ip: 6,
          r: "IPv6 には ARP がなく、ICMPv6 の NS・NA で隣の機器の MAC を調べる。RS・RA・DAD も同じ近隣探索の一部。",
          c: [
            {
              id: "lp-ncache", l: "近隣キャッシュ", tc: ["ccna"], ly: "L3", v: "fe80::1 → 00:00:5E:00:53:01",
              r: "IPv6 アドレスと MAC の対応を、届くかどうかの状態と一緒に覚える表。IPv4 の ARP キャッシュにあたる。",
              c: [
                { id: "lp-incomplete", l: "INCOMPLETE", ly: "L3", r: "NS を送って答えを待っている状態。R1 がサーバー宛てに最初に送るときはここから始まる。" },
                { id: "lp-reachable", l: "REACHABLE", ly: "L3", r: "少し前に届くと確かめた状態。TCP の返事のような上の層の便りでも確かめたことになる。" },
                { id: "lp-stale", l: "STALE", ly: "L3", r: "RA の送り主の MAC から作った項目や、時間がたった項目はこの状態。送るときに DELAY・PROBE を経て確かめ直す。" },
                { id: "lp-nud", l: "NUD", ly: "L3", r: "相手が今も届くかを確かめる仕組み。DELAY で5秒待っても便りがなければ、ユニキャストの NS で尋ねる。" },
              ],
            },
            { id: "lp-icmpv6", l: "ICMPv6", tc: ["ccna"], ly: "L3", r: "RS・RA・NS・NA・MLD はどれも ICMPv6。ファイアウォールで ICMPv6 をまとめて止めると、IPv6 は設定すらできない。" },
            { id: "lp-netsh", l: "netsh interface ipv6 show neighbors", t: false, ly: "L3", d: "Windows で近隣キャッシュ（IPv6 アドレスと MAC の対応と状態）を表示するコマンド。", s: [{ label: "Microsoft Learn「Netsh commands for Interface Internet Protocol version 6 (IPv6)」", href: "https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-server-2008-R2-and-2008/cc753156(v=ws.10)" }], r: "PC 側で fe80::1 の項目が Reachable か Stale かを見る。IPv4 の arp -a にあたる。" },
            { id: "lp-nsna", l: "近隣要請と近隣広告", ly: "L3", r: "MAC を尋ねる NS は相手の要請ノードマルチキャストへ、答えの NA はユニキャストで返る。ARP のようなブロードキャストは使わない。" },
          ],
        },
        {
          id: "lp-arp", l: "ARP", ly: "L2", ip: 4,
          r: "IPv4 で相手の MAC を調べる。近隣探索と同じ役目だが、問い合わせは LAN の全員へのブロードキャスト。",
          c: [
            {
              id: "lp-arpreq", l: "ARP リクエスト", t: false, ly: "L2", v: "192.168.10.1 の MAC は？",
              d: "IP アドレスに対応する MAC アドレスを尋ねるメッセージ。宛先 MAC をブロードキャスト（FF:FF:FF:FF:FF:FF）にして送る。",
              s: [RFC(826, "ARP")],
              r: "ゲートウェイ 192.168.10.1 の MAC を LAN の全員に尋ねる。",
              c: [
                { id: "lp-bcast", l: "ブロードキャストアドレス", t: false, d: "同じ LAN の全員あての MAC アドレス。48 ビットすべて 1 の FF:FF:FF:FF:FF:FF。ルーターは越えない。", s: [RFC(826, "ARP")], ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "LAN の全員に届く宛先。近隣探索の要請ノードマルチキャストと違い、関係のない機器も受け取って調べる。" },
                {
                  id: "lp-arpprobe", l: "ARP プローブ", t: false, ly: "L2", v: "送信者 IP 0.0.0.0・ターゲット 192.168.10.25",
                  d: "もらったアドレスを使う前に、送信者 IP を 0.0.0.0 にして自分のアドレスを尋ねる ARP。答えが返れば、だれかがすでに使っている。",
                  s: [RFC(5227, "IPv4 のアドレス競合検出")],
                  r: "IPv4 の DAD にあたる確かめ。DHCP の ACK のあと、多くの OS がこれで重なりを調べる。",
                  c: [{ id: "hdr-arp", hdr: "arp" }],
                },
              ],
            },
            { id: "lp-arpcache", l: "ARP キャッシュ", ly: "L2", v: "192.168.10.1 → 00:00:5E:00:53:01", r: "調べた対応を覚える。近隣キャッシュのような細かい状態は持たない。" },
          ],
        },
        {
          id: "lp-tcp", l: "TCP", ly: "L4",
          r: "設定がそろってから、サーバーのファイル共有（445番）と東京の Web（443番）に TCP でつなぐ。",
          c: [
            { id: "lp-syn", l: "SYN", ly: "L4", r: "接続を始める最初のセグメント。IPv6 では送信元に一時アドレスが入る。" },
            { id: "lp-port", l: "ポート番号", ly: "L4", v: "50000 → 445／50002 → 443", r: "宛先はファイル共有の 445 番と HTTPS の 443 番。PC 側は OS が空いている番号を選ぶ。" },
            {
              id: "lp-encap", l: "カプセル化", ly: "L2",
              r: "TCP → IP → Ethernet の順に包んで送る。宛先 MAC は近隣キャッシュ（IPv4 は ARP キャッシュ）で引いた R1 の MAC。",
              c: [
                { id: "lp-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れるフレームの形。宛先と送信元の MAC、中身の種類（タイプ）、データ、誤りの検査値からなる。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "タイプは IPv6 なら 0x86DD、IPv4 なら 0x0800、ARP は 0x0806。", c: [{ id: "hdr-eth", hdr: "eth" }] },
                { id: "lp-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元・宛先のアドレスと、次に続くヘッダーの種類が入る。", c: [
                  { id: "hdr-ip6", hdr: "ip6" },
                  { id: "lp-hop", l: "ホップリミット", ly: "L3", v: "近隣探索は 255", r: "近隣探索のメッセージは 255 で送り、受け手は 255 でないものを捨てる。ルーターを越えてきた偽物を防ぐため。" },
                  { id: "lp-nexthdr", l: "Next Header", ly: "L3", v: "58（ICMPv6）・17（UDP）・6（TCP）", r: "NS・RA は 58、DHCPv6 は 17、ファイル共有と Web は 6。" },
                ] },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "sw", l: "L2スイッチ", zone: "office", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "事務所の PC・複合機と R1 をつなぐ。ブロードキャストとマルチキャストの扱いで、ARP と近隣探索の違いが出る。",
      c: [
        { id: "sw-table", l: "MAC アドレステーブル", ly: "L2", r: "PC がつながったポートと MAC 00:00:5E:00:53:0A の対応を、最初のフレームで覚える。" },
        { id: "sw-flood", l: "フラッディング", t: "フラッディング", ly: "L2", r: "ARP リクエストや DHCPDISCOVER のブロードキャストは、全部のポートに出す。" },
        { id: "sw-bdomain", l: "ブロードキャストドメイン", ly: "L2", r: "ブロードキャストが届く範囲。R1 で区切られるので、DHCPDISCOVER はリレーがないとサーバーの LAN に届かない。" },
        { id: "sw-mld", l: "MLD スヌーピング", ly: "L2", ip: 6, r: "MLD のレポートを見て、要請ノードマルチキャストの NS を、そのグループに入った機器のポートだけに出す。" },
      ],
    },
    {
      id: "prn", l: "複合機", full: "複合機（アドレスを手で設定）", zone: "office", col: 1, row: 0, icon: "printer", t: false,
      d: "印刷・スキャン・コピーをまとめた事務機。LAN につながり、PC からの印刷の宛先になる。",
      s: [RFC(4861, "IPv6 の近隣探索")],
      r: "同じ LAN にいる、アドレスを手で決めた機器。DAD や ARP プローブで重なりが見つかる相手になる。",
      c: [
        { id: "prn-static", l: "DHCP と手動設定", ly: "L3", v4: "192.168.10.50", v6: "2001:db8:a:10::50", r: "印刷の宛先が変わらないよう手で決めたアドレス。DHCP のプールの範囲に入っているので、除外しておかないと重なる。" },
        { id: "prn-na", l: "近隣広告（NA）", t: false, ly: "L3", d: "近隣要請への答えとして、自分の MAC アドレスを知らせる ICMPv6 のメッセージ（タイプ 136）。", s: [RFC(4861, "IPv6 の近隣探索")], r: "自分のアドレスを尋ねる DAD の NS が届くと、全ノード宛ての NA で「使っている」と答える。" },
      ],
    },

    /* ---------------- 事務所のルーター ---------------- */
    {
      id: "rt", l: "R1", full: "事務所のルーター R1（Cisco IOS XE）", zone: "edge", col: 0, row: 1, icon: "router", t: false,
      d: "LAN とプロバイダの回線をつなぐ企業向けのルーター。IPv6 の RA の送り主、DHCP と DHCPv6 のリレー、NAPT を受け持つ。",
      s: [CISCO_ND],
      r: "事務所の PC のデフォルトゲートウェイ。RA でアドレスの作り方を指図し、DHCP の問い合わせをサーバーへ取り次ぐ。",
      c: [
        { id: "rt-unicast", l: "ipv6 unicast-routing", tc: ["ccna"], ly: "L3", r: "これがないと R1 は IPv6 のホストとして動き、パケットを転送せず、ff02::2 にも入らず、RA も出さない。" },
        { id: "rt-v6addr", l: "ipv6 address", tc: ["ccna"], ly: "L3", v: "2001:db8:a:10::1/64", r: "g0/0/1 のアドレス。このプレフィックスがそのまま RA のプレフィックス情報になる。" },
        { id: "rt-lla", l: "ipv6 address link-local", ly: "L3", v: "ipv6 address fe80::1 link-local", r: "自動で作る EUI-64 のリンクローカルの代わりに fe80::1 を決める。PC のゲートウェイが覚えやすくなる。" },
        {
          id: "rt-ra", l: "ルーター広告", ly: "L3", ip: 6, v: "fe80::1 → ff02::1",
          r: "RS への答えと、200秒ごとの定期便。PC はこれで、プレフィックス・ゲートウェイ・アドレスの作り方を知る。",
          rel: ["lp-slaac", "lp-rs"],
          c: [
            { id: "rt-allnodes", l: "全ノードマルチキャスト", ly: "L3", v: "ff02::1", r: "RA の宛先。同じリンクの IPv6 の機器が全部受け取る。" },
            {
              id: "rt-flags", l: "RA のフラグ", t: false, ly: "L3", v: "M=1・O=1",
              d: "RA のヘッダーにある、アドレスとそれ以外の設定を DHCPv6 でもらえるかを示すビット（M と O）。",
              s: [RFC(4861, "IPv6 の近隣探索")],
              r: "M=1 で「アドレスも DHCPv6 でもらえる」、O=1 で「DNS なども DHCPv6 でもらえる」と知らせる。どちらも初期値は 0。",
              c: [
                { id: "rt-mflag", l: "M フラグ", ly: "L3", v: "1", r: "1 なら「アドレスも DHCPv6 でもらえる」。立っていても SLAAC は止まらない（A フラグが別に決める）。", c: [
                  { id: "hdr-ra", hdr: "ra" },
                  { id: "rt-ndm", l: "ipv6 nd managed-config-flag", t: false, ly: "L3", d: "Cisco IOS のインタフェースのコマンド。RA の M フラグを立て、ステートフル DHCPv6 でアドレスをもらうよう端末に知らせる。初期値は立てない。", s: [CISCO_ND], r: "g0/0/1 に入れて M=1 にする。" },
                ] },
                { id: "rt-oflag", l: "O フラグ", ly: "L3", v: "1", r: "1 なら「DNS なども DHCPv6 でもらえる」。M=0・O=1 ならステートレス DHCPv6 になる。", c: [
                  { id: "rt-ndo", l: "ipv6 nd other-config-flag", t: false, ly: "L3", d: "Cisco IOS のインタフェースのコマンド。RA の O フラグを立て、アドレス以外の設定を DHCPv6 でもらうよう端末に知らせる。初期値は立てない。", s: [CISCO_ND], r: "g0/0/1 に入れて O=1 にする。" },
                ] },
              ],
            },
            {
              id: "rt-pio", l: "プレフィックス情報オプション", ly: "L3", v: "2001:db8:a:10::/64",
              r: "インタフェースのアドレス 2001:db8:a:10::1/64 から自動で入る。寿命は有効30日・優先7日（Cisco の初期値）。",
              c: [
                { id: "rt-ndprefix", l: "ipv6 nd prefix", t: false, ly: "L3", v: "初期値 有効 2592000秒・優先 604800秒", d: "Cisco IOS で、RA に入れるプレフィックスと寿命・フラグを変えるインタフェースのコマンド。no-autoconfig で A フラグを 0 にできる。", s: [CISCO_ND], r: "この事務所では初期値のまま。DHCPv6 のアドレスだけにしたいときに使う。" },
                { id: "rt-aflag", l: "A フラグ", ly: "L3", v: "1", r: "1 なので PC は SLAAC をしてよい。0 にすると DHCPv6 のアドレスだけになる（ipv6 nd prefix … no-autoconfig）。" },
                { id: "rt-lflag", l: "L フラグ", ly: "L3", v: "1", r: "このプレフィックスは直接届く（オンリンク）と知らせる。PC は同じ /64 宛てならルーターを通さない。" },
              ],
            },
            { id: "rt-rlife", l: "Router Lifetime", ly: "L3", v: "1800秒", r: "R1 をデフォルトゲートウェイとして使ってよい時間。定期の RA で延びる。0 ならゲートウェイにしない。",
              c: [{ id: "rt-ralife", l: "ipv6 nd ra lifetime", t: false, ly: "L3", v: "初期値 1800秒", d: "Cisco IOS で、RA の Router Lifetime（このルーターをデフォルトルーターにしてよい秒数）を決めるコマンド。", s: [CISCO_ND], r: "初期値のまま 1800 秒。0 にすると R1 はゲートウェイとして選ばれない。" }] },
            { id: "rt-rainterval", l: "ipv6 nd ra interval", t: false, ly: "L3", v: "初期値 200秒", d: "Cisco IOS で、定期の RA を送る間隔を決めるコマンド。", s: [CISCO_ND], r: "200 秒ごとの RA で、PC の Router Lifetime とプレフィックスの寿命が延びる。" },
            { id: "rt-rdnss", l: "RDNSS", ly: "L7", v: "2001:db8:a:20::10（3600秒）", r: "RA に DNS サーバーを入れる（RFC 8106、オプションのタイプ 25）。DHCPv6 を使わない端末（Android など）にも届く。",
              c: [{ id: "rt-radns", l: "ipv6 nd ra dns server", t: false, ly: "L7", v: "ipv6 nd ra dns server 2001:db8:a:20::10 3600", d: "Cisco IOS XE で、RA に RDNSS（DNS サーバーのアドレスと広告する秒数）を入れるコマンド。初期値では入れない。", s: [CISCO_ND, RFC(8106, "RDNSS")], r: "g0/0/1 に入れて、RA だけでも DNS が分かるようにする。" }] },
          ],
        },
        {
          id: "rt-relay6", l: "ipv6 dhcp relay destination", ly: "L7", ip: 6, v: "2001:db8:a:20::10",
          r: "g0/0/1 で受けた SOLICIT などを、サーバーの LAN の DHCPv6 サーバーへ取り次ぐ。",
          c: [{ id: "rt-relayfw", l: "DHCPv6 リレー", ly: "L7", v: "link-address 2001:db8:a:10::1", r: "SOLICIT を RELAY-FORW（タイプ 12）に包み、どのリンクから来たか（link-address）を添える。サーバーはそれでプールを選ぶ。" }],
        },
        {
          id: "rt-helper", l: "ip helper-address", tc: ["ccna"], ly: "L7", ip: 4, v: "192.168.20.10",
          r: "ブロードキャストの DHCPDISCOVER を、サーバーへのユニキャストに作り直して送る。ルーターはふつうブロードキャストを越えさせない。",
          c: [{ id: "rt-giaddr", l: "giaddr", ly: "L7", v: "192.168.10.1", r: "受けたインタフェースのアドレスを入れる。サーバーはこれで 192.168.10.0/24 のプールから配る（DHCPv6 の link-address にあたる）。" }],
        },
        {
          id: "rt-autoconf", l: "ipv6 address autoconfig", ly: "L3", v: "ipv6 address autoconfig default（WAN 側）",
          r: "R1 自身も WAN 側ではプロバイダの RA で SLAAC をして、EUI-64 のアドレスを作る。",
          c: [
            { id: "rt-eui", l: "修正 EUI-64", ly: "L3", v: "2001:db8:ffff:1:200:5eff:fe00:5303", r: "R1 は SLAAC でインタフェース ID を EUI-64 で作る（MAC 00:00:5E:00:53:03 から）。" },
            { id: "rt-defroute", l: "IPv6 のデフォルトルート", ly: "L3", v: "::/0 → fe80::10", r: "default を付けたので、プロバイダの RA の送り主をネクストホップにした ::/0 が入る。" },
          ],
        },
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "PC の出口。IPv6 ではゲートウェイをリンクローカルアドレスで指す。" },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.10.25:50002 ⇔ 203.0.113.2:61002", r: "IPv4 で外へ出るときだけ送信元を書き換える。IPv6 は PC のアドレスのまま出る。" },
        { id: "rt-showneigh", l: "show ipv6 neighbors", ly: "L3", r: "R1 の近隣キャッシュを見る。PC の3つのアドレスが同じ MAC で並び、状態（REACH・STALE など）も出る。" },
        {
          id: "rt-showint", l: "show ipv6 interface", ly: "L3",
          r: "インタフェースのアドレス、入っているマルチキャストグループ（FF02::1・FF02::2・FF02::1:FF00:1 など）、RA の間隔や M・O フラグを見る。",
          c: [
            { id: "rt-dup", l: "[DUP]", ly: "L3", r: "DAD で重なりが見つかったアドレスに付く印。R1 のアドレスを打ち間違えて他の機器と重ねたときに出る。" },
            { id: "rt-stalled", l: "stalled", ly: "L3", r: "リンクローカルアドレスが重なると出る。そのインタフェースでは IPv6 が止まり、RA も出ない。" },
          ],
        },
      ],
    },

    /* ---------------- 事務所のサーバー室 ---------------- */
    {
      id: "srv", l: "サーバー", full: "事務所のサーバー（DHCP・DHCPv6・DNS・ファイル共有）", zone: "srvroom", col: 0, row: 1, icon: "server-cog", t: false,
      d: "事務所の中で、アドレスの配布・名前解決・ファイル共有などをまとめて受け持つサーバー。",
      s: [RFC(8415, "DHCPv6"), RFC(2131, "DHCP")],
      r: "IPv4 の DHCP と IPv6 の DHCPv6 のサーバー、DNS サーバー、ファイル共有を1台でこなす。PC とは別の LAN にいる。",
      c: [
        {
          id: "srv-dhcp", l: "DHCP サーバー", ly: "L7", ip: 4, v: "プール 192.168.10.20〜.99",
          r: "giaddr を見て 192.168.10.0/24 のプールから貸し、だれに何を貸したかを覚える。",
          c: [
            { id: "srv-pool", l: "アドレスプール", t: false, ly: "L7", v: "80個・リース8日", d: "DHCP サーバーが貸し出せるアドレスの範囲。", s: [RFC(2131, "DHCP")], r: "来客の端末が多いと、リース期間の間は返ってこないアドレスで埋まる。" },
            { id: "srv-exclude", l: "除外範囲", t: false, ly: "L7", v: "192.168.10.50（複合機）", d: "プールの範囲の中で、DHCP で貸さないアドレス。手で設定した機器のアドレスを入れておく。Cisco のルーターでは ip dhcp excluded-address。", s: [RFC(2131, "DHCP")], r: "複合機の 192.168.10.50 を入れておかないと、だれかに同じアドレスを貸してしまう。" },
            { id: "srv-conflict", l: "DHCP のアドレス衝突", ly: "L7", r: "PC から DHCPDECLINE が来たアドレスは、衝突として貸さないよう印を付ける。" },
            { id: "srv-exhaust", l: "プールの枯渇", t: false, ly: "L7", d: "DHCP のプールに貸せるアドレスが残っていない状態。新しい端末には OFFER を返せない。", s: [RFC(2131, "DHCP")], r: "IPv4 のプールは80個しかない。IPv6 の SLAAC には台帳がないので、この心配がない。" },
          ],
        },
        {
          id: "srv-dhcp6", l: "DHCPv6 サーバー", t: false, ly: "L7", ip: 6, v: "プール 2001:db8:a:10::20〜::99",
          d: "DHCPv6 でアドレスや DNS サーバーなどを配るサーバー。リレーから届いた RELAY-FORW の link-address でどのプールを使うかを決める。",
          s: [RFC(8415, "DHCPv6")],
          r: "PC の DUID ごとに 2001:db8:a:10::25 を貸し、DNS サーバーのオプションも付ける。デフォルトゲートウェイは配らない。",
          c: [
            { id: "srv-duid", l: "サーバーの DUID", t: "DUID", tc: ["ccna"], ly: "L7", r: "ADVERTISE にサーバー自身の DUID を入れ、PC は REQUEST でそれを指してこのサーバーを選ぶ。" },
            { id: "srv-binding6", l: "DHCPv6 のバインディング", t: false, ly: "L7", v: "DUID・IAID → 2001:db8:a:10::25", d: "DHCPv6 サーバーが、どのクライアント（DUID と IAID）にどのアドレスをいつまで貸したかを覚える表。", s: [RFC(8415, "DHCPv6")], r: "ステートフルなので、2001:db8:a:10::25 がこの PC だと後から追える。SLAAC のアドレスはここに残らない。" },
            { id: "srv-relayrepl", l: "RELAY-REPL", t: false, ly: "L7", d: "DHCPv6 のサーバーがリレーへ返すメッセージ（タイプ 13）。中にクライアントへの答えを包む。", s: [RFC(8415, "DHCPv6")], r: "ADVERTISE や REPLY を包んで R1 へ返す。R1 が取り出して PC のリンクローカルアドレスへ送る。" },
            { id: "srv-dnsopt", l: "DNS サーバーのオプション", t: false, ly: "L7", v: "オプション 23：2001:db8:a:20::10", d: "DHCPv6 で DNS サーバーのアドレスを知らせるオプション（OPTION_DNS_SERVERS、23）。", s: [RFC(3646, "DHCPv6 の DNS オプション")], r: "O=1 なので PC が求める。RA の RDNSS と同じ値を配る。" },
          ],
        },
        {
          id: "srv-dns", l: "DNS サーバー", ly: "L7", v4: "192.168.20.10", v6: "2001:db8:a:20::10",
          r: "PC の問い合わせを受け、答えを知らなければプロバイダの DNS に頼んで返す。",
          c: [
            { id: "srv-a", l: "A レコード", ly: "L7", ip: 4, v: "www.example.jp → 192.0.2.80", r: "IPv4 の版で引く。" },
            { id: "srv-aaaa", l: "AAAA レコード", ly: "L7", ip: 6, v: "www.example.jp → 2001:db8:80::80", r: "IPv6 の版で引く。" },
          ],
        },
        { id: "srv-smb", l: "SMB", ly: "L7", v: "TCP 445", r: "事務所のファイル共有。PC が最初に開く社内の相手。" },
      ],
    },

    /* ---------------- プロバイダ ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "router", t: false,
      d: "プロバイダの網で、利用者の回線を収容してインターネットへ送るルーター。",
      s: [RFC(4861, "IPv6 の近隣探索")],
      r: "R1 の WAN 側に RA を送り、R1 の SLAAC とデフォルトルートの元になる。IPv4 は 203.0.113.2 を R1 に割り当てている。",
      c: [
        { id: "isp-ra", l: "WAN 側の RA", t: false, ly: "L3", v: "2001:db8:ffff:1::/64", d: "プロバイダのルーターが利用者側の回線に送るルーター広告。", s: [RFC(4861, "IPv6 の近隣探索")], r: "R1 の ipv6 address autoconfig default がこれを受け、EUI-64 のアドレスと ::/0 を作る。", rel: ["rt-autoconf"] },
        { id: "isp-lla", l: "リンクローカルアドレス", t: false, d: "IPv6 で、同じリンク（ルーターで区切られた範囲）の中だけで使うユニキャストアドレス。fe80::/10 で始まり、すべての IPv6 インタフェースが必ず1つ持つ。ルーターはこれを宛先・送信元にしたパケットを転送しない。", s: [RFC(4291, "IPv6 のアドレス体系")], ly: "L3", ip: 6, v: "fe80::10", r: "R1 の ::/0 のネクストホップ。ルーターどうしもリンクローカルアドレスで次の相手を指す。" },
      ],
    },

    /* ---------------- 東京 ---------------- */
    {
      id: "ix", l: "BGPルーター", full: "インターネットのルーター（IX でつなぐ）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "沖縄から海底ケーブルと基幹回線を通ってきたパケットを、BGP で選んだ経路で東京のデータセンターへ送る。",
      c: [
        { id: "ix-hop", l: "ホップリミット", ly: "L3", v: "64 → 途中で減る", r: "IPv4 の TTL にあたり、ルーターを1台越えるごとに1減る。近隣探索の 255 とは違い、こちらは減ってよい。" },
      ],
    },
    {
      id: "web", l: "Web", full: "Web サーバー（www.example.jp）", zone: "dc", col: 0, row: 1, icon: "world-www", t: false,
      d: "HTTPS でページを返すサーバー。IPv4 と IPv6 の両方のアドレスを持つ。",
      s: [RFC(8200, "IPv6")],
      r: "東京の相手。IPv6 の版では、PC の一時アドレスから接続が来るので、同じ PC でも日によって違う相手に見える。",
      c: [
        { id: "web-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "PC からの接続を受けてページを返す。" },
        { id: "web-dual", l: "デュアルスタック", ly: "L3", v: "192.0.2.80・2001:db8:80::80", r: "IPv4 と IPv6 の両方で待つので、どちらの版の PC からも届く。" },
      ],
    },
  ],
  links: [
    ["laptop", "sw"], ["prn", "sw"], ["sw", "rt"], ["rt", "srv"], ["rt", "isprt"], ["isprt", "ix"], ["ix", "web"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "新しいノート PC を事務所の LAN につなぐ。リンクが上がると、スイッチが PC の MAC とポートの対応を覚える。ここから IPv4 と IPv6 の準備が別々に進む。", path: ["laptop", "sw"], on: ["sw-table", "lp-ipconfig"] },
    { ip: 4, t: "IPv4 にはアドレスを自分で作る仕組みがない。DHCPDISCOVER をブロードキャストで送り、R1 が ip helper-address でサーバーへのユニキャストに作り直して取り次ぐ。", path: ["laptop", "sw", "rt", "srv"], pk: [
      { seg: ["laptop", "rt"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:0A", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", giaddr: "0.0.0.0" },
      { seg: ["rt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:02", sip: "192.168.10.1", dip: "192.168.20.10", ttl: "64", sport: "67", dport: "67", giaddr: "192.168.10.1", note: "R1 がリレーとして新しいユニキャストを作る。giaddr に受けたインタフェースのアドレスを入れ、サーバーはそれでプールを選ぶ。" },
    ], on: ["lp-dhcp", "lp-discover", "lp-dhcpport", "sw-flood", "sw-bdomain", "rt-helper", "rt-giaddr", "srv-dhcp"] },
    { ip: 4, t: "サーバーが OFFER、PC が REQUEST、サーバーが ACK（どれも R1 を経由）。192.168.10.25/24・ゲートウェイ・DNS が決まる。PC は使う前に ARP プローブで重なりを確かめ、答えがないので使い始める。", path: ["srv", "rt", "sw", "laptop", "sw"], on: ["lp-dora", "lp-offer", "lp-request", "lp-ack", "lp-lease", "lp-arpprobe", "lp-garp", "srv-pool"] },
    { ip: 6, t: "IPv6 では、ルーターを待たずにまずリンクローカルアドレスを自分で作る。fe80::/10 に RFC 7217 の方法で作った ID を付けた fe80::8d4e:2a17:c3b9:61f0。DAD が終わるまでは仮のアドレス。", path: ["laptop"], on: ["lp-lla", "lp-tentative", "lp-stableid", "lp-zoneid"] },
    { ip: 6, t: "要請ノードマルチキャストのグループに入ると MLD で知らせてから、DAD の NS を送る。送信元は ::、宛先は ff02::1:ffb9:61f0。", path: ["laptop", "sw"], pk: [
      { seg: ["laptop", "sw"], dmac: "33:33:FF:B9:61:F0", smac: "00:00:5E:00:53:0A", sip: "::", dip: "ff02::1:ffb9:61f0", ttl: "255", "ICMPv6": "135（NS）", "ターゲット": "fe80::8d4e:2a17:c3b9:61f0", note: "まだ自分のアドレスを使えないので送信元は :: 。送り主の MAC のオプションも付けない。ホップリミットは近隣探索の決まりで 255。" },
    ], on: ["lp-dad", "lp-unspec", "lp-solnode", "lp-mcmac", "lp-mld", "lp-dadns", "lp-nsmsg", "sw-mld"] },
    { ip: 6, t: "1秒待っても NA が来ないので、リンクローカルアドレスを使い始める。それを送信元にして、RS を全ルーターマルチキャスト ff02::2 へ送る。", path: ["laptop", "sw", "rt"], on: ["lp-rs", "lp-allrouters", "rt-unicast"] },
    { ip: 6, t: "R1 が RA を ff02::1 へ返す。M=1・O=1、プレフィックス 2001:db8:a:10::/64（A=1・L=1）、Router Lifetime 1800秒、RDNSS。PC は送り主 fe80::1 をデフォルトゲートウェイにし、その MAC を近隣キャッシュに STALE で入れる。", path: ["rt", "sw", "laptop"], pk: [
      { seg: ["rt", "laptop"], dmac: "33:33:00:00:00:01", smac: "00:00:5E:00:53:01", sip: "fe80::1", dip: "ff02::1", ttl: "255", "ICMPv6": "134（RA）", "M・O": "M=1・O=1", "プレフィックス": "2001:db8:a:10::/64（L=1・A=1）", "Router Lifetime": "1800秒", "RDNSS": "2001:db8:a:20::10", note: "RA の送信元はいつもリンクローカルアドレス。受け手はホップリミットが 255 でない RA を捨てる。" },
    ], on: ["rt-ra", "rt-allnodes", "rt-flags", "rt-mflag", "rt-oflag", "rt-pio", "rt-aflag", "rt-lflag", "rt-rlife", "rt-rdnss", "rt-ndm", "rt-ndo", "rt-radns", "lp-gw", "lp-stale", "lp-scope"] },
    { ip: 6, t: "A=1 なので SLAAC をする。RFC 7217 の安定したアドレスと RFC 8981 の一時アドレスを作り、それぞれ DAD をする（MAC が見える EUI-64 は使わない）。楽観的 DAD に対応する OS なら待たずに使える。", path: ["laptop", "sw"], on: ["lp-slaac", "lp-ifid", "lp-slash64", "lp-stableid", "lp-eui64", "lp-ulbit", "lp-fffe", "lp-temp", "lp-lifetime", "lp-dad", "lp-optimistic"] },
    { ip: 6, t: "M=1 なので DHCPv6 も始める。SOLICIT をリンクローカルアドレスから ff02::1:2 へ送る（UDP 546 → 547）。R1 が RELAY-FORW に包んでサーバーへ取り次ぐ。", path: ["laptop", "sw", "rt", "srv"], pk: [
      { seg: ["laptop", "rt"], dmac: "33:33:00:01:00:02", smac: "00:00:5E:00:53:0A", sip: "fe80::8d4e:2a17:c3b9:61f0", dip: "ff02::1:2", ttl: "1", sport: "546", dport: "547", "メッセージ": "SOLICIT（1）", "DUID": "DUID-LLT（…00:00:5E:00:53:0A）" },
      { seg: ["rt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:02", sip: "2001:db8:a:20::1", dip: "2001:db8:a:20::10", ttl: "64", sport: "547", dport: "547", "メッセージ": "RELAY-FORW（12）の中に SOLICIT", "link-address": "2001:db8:a:10::1", note: "R1 が新しいパケットに包み直す。link-address でサーバーは 2001:db8:a:10::/64 のプールを選ぶ。" },
    ], on: ["lp-dhcp6", "lp-stateful", "lp-sarr", "lp-ff0212", "lp-dhcp6port", "lp-duid", "rt-relay6", "rt-relayfw", "srv-dhcp6"] },
    { ip: 6, t: "ADVERTISE → REQUEST → REPLY。IA_NA に 2001:db8:a:10::25、DNS のオプションに 2001:db8:a:20::10 が入る。このアドレスにも DAD をする。DHCPv6 はゲートウェイを配らないので、それは RA で知ったものを使う。", path: ["srv", "rt", "sw", "laptop"], on: ["lp-sarr", "lp-iana", "srv-duid", "srv-binding6", "srv-relayrepl", "srv-dnsopt", "lp-dad", "lp-gw"] },
    { t: "ipconfig /all で確かめる。IPv4 は DHCP の1つ、IPv6 はリンクローカル・安定・一時・DHCPv6 の4つと、ゲートウェイ fe80::1%12、DNS サーバー。", path: ["laptop"], on: ["lp-ipconfig", "lp-gua", "lp-prefix", "lp-mask", "lp-gw", "lp-dnsaddr", "lp-sas"] },
    { ip: 4, t: "事務所のサーバー 192.168.20.10 はマスクで見ると別のネットワーク。ゲートウェイ 192.168.10.1 の MAC を ARP のブロードキャストで尋ね、R1 がユニキャストで答える。", path: ["laptop", "sw", "rt", "sw", "laptop"], on: ["lp-arp", "lp-arpreq", "lp-arpcache", "sw-flood", "lp-mask"] },
    { ip: 4, t: "ファイル共有（TCP 445）に SYN を送る。R1 は社内なので NAPT をせず、MAC を付け替え TTL を1減らしてサーバーへ。", path: ["laptop", "sw", "rt", "srv"], pk: [
      { seg: ["laptop", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.10.25", dip: "192.168.20.10", ttl: "64", sport: "50000", dport: "445" },
      { seg: ["rt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:02", sip: "192.168.10.25", dip: "192.168.20.10", ttl: "63", sport: "50000", dport: "445", note: "ルーターを越えると MAC が付け替わり TTL が1減る。IP アドレスとポートはそのまま。" },
    ], on: ["lp-tcp", "lp-syn", "lp-encap", "lp-frame", "srv-smb"] },
    { ip: 6, t: "2001:db8:a:20::10 は /64 の外なので fe80::1 へ送る。近隣キャッシュは STALE のまま使い DELAY に入る。送信元は一時アドレス。R1 はサーバーの MAC を知らず INCOMPLETE にして NS を送り、NA で REACHABLE にしてから渡す。", path: ["laptop", "sw", "rt", "srv"], pk: [
      { seg: ["laptop", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:a:10:a4e1:7b02:96f3:1d57", dip: "2001:db8:a:20::10", ttl: "64", sport: "50001", dport: "445", note: "宛先 MAC は RA で覚えた R1 の MAC（STALE の項目）。" },
      { seg: ["rt", "srv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:02", sip: "2001:db8:a:10:a4e1:7b02:96f3:1d57", dip: "2001:db8:a:20::10", ttl: "63", sport: "50001", dport: "445", note: "R1 が NS（宛先 ff02::1:ff00:10）で調べた MAC に付け替え、ホップリミットを1減らす。" },
    ], on: ["lp-nd", "lp-ncache", "lp-stale", "lp-incomplete", "lp-nsna", "lp-sas", "lp-temp", "lp-ip6hdr", "srv-smb"] },
    { ip: 6, t: "サーバーの SYN/ACK が返る。TCP の返事が届いたことが「R1 に届いている」便りになり、PC の項目は NS を送らずに REACHABLE になる（NUD）。", path: ["srv", "rt", "sw", "laptop"], on: ["lp-reachable", "lp-nud", "rt-showneigh", "lp-netsh"] },
    { t: "www.example.jp を事務所の DNS サーバーに問い合わせる（IPv4 は A、IPv6 は AAAA）。サーバーはプロバイダの DNS に頼んで答えを返す。", path: ["laptop", "sw", "rt", "srv"], on: ["lp-dnsaddr", "srv-dns", "srv-a", "srv-aaaa"] },
    { ip: 4, t: "192.0.2.80:443 に SYN を送る。R1 は NAPT で送信元を 203.0.113.2:61002 に書き換えてプロバイダへ。", path: ["laptop", "sw", "rt", "isprt", "ix"], pk: [
      { seg: ["laptop", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.10.25", dip: "192.0.2.80", ttl: "64", sport: "50002", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:03", sip: "203.0.113.2", dip: "192.0.2.80", ttl: "63", sport: "61002", dport: "443", note: "NAPT で送信元の IP とポートが書き換わる。" },
      { seg: ["isprt", "ix"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:11", sip: "203.0.113.2", dip: "192.0.2.80", ttl: "62", sport: "61002", dport: "443" },
    ], on: ["lp-syn", "rt-napt", "ix-hop", "web-https"] },
    { ip: 6, t: "2001:db8:80::80:443 に SYN を送る。送信元は一時アドレスのまま。R1 は WAN 側で SLAAC して作った ::/0 で、プロバイダへ送る。", path: ["laptop", "sw", "rt", "isprt", "ix"], pk: [
      { seg: ["laptop", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:a:10:a4e1:7b02:96f3:1d57", dip: "2001:db8:80::80", ttl: "64", sport: "50003", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:03", sip: "2001:db8:a:10:a4e1:7b02:96f3:1d57", dip: "2001:db8:80::80", ttl: "63", sport: "50003", dport: "443", note: "IPv6 は書き換えなし。ネクストホップはプロバイダの RA の送り主 fe80::10。" },
      { seg: ["isprt", "ix"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:11", sip: "2001:db8:a:10:a4e1:7b02:96f3:1d57", dip: "2001:db8:80::80", ttl: "62", sport: "50003", dport: "443" },
    ], on: ["lp-syn", "lp-temp", "rt-autoconf", "rt-defroute", "isp-ra", "ix-hop", "web-https"] },
    { t: "Web サーバーが SYN/ACK を返し、TLS のあとページが届く。帰りは同じ道を逆にたどる。", path: ["web", "ix", "isprt", "rt", "sw", "laptop"], on: ["web-https", "lp-tcp"] },
    { ip: 4, t: "リース8日の半分（4日）がたつと、PC はサーバーへ直接ユニキャストの DHCPREQUEST を送って延長する。", path: ["laptop", "sw", "rt", "srv"], on: ["lp-lease", "srv-dhcp"] },
    { ip: 6, t: "R1 は200秒ごとに RA を送り、Router Lifetime と寿命を延ばす。一時アドレスは1日で優先寿命が切れ、新しい一時アドレスに替わる。使わない近隣キャッシュの項目は30秒ほどで STALE に戻る。", path: ["rt", "sw", "laptop"], on: ["rt-ra", "rt-rainterval", "rt-rlife", "lp-temp", "lp-lifetime", "lp-stale", "lp-netsh"] },
  ],
  faults: [
    {
      id: "dup-addr", l: "複合機と同じアドレスを配ってしまう（プールの除外の設定忘れ）",
      after: 2,
      at: "prn",
      steps: [
        { ip: 4, t: "サーバーが 192.168.10.50 を OFFER し、ACK まで進む。複合機に手で付けたアドレスだが、プールの除外範囲に入れ忘れていた。", path: ["srv", "rt", "sw", "laptop"], on: ["lp-dora", "srv-pool", "srv-exclude", "prn-static"] },
        { ip: 4, t: "PC が ARP プローブで 192.168.10.50 を尋ねると、複合機が答える。PC は DHCPDECLINE で断り、しばらく待ってから DORA をやり直して別のアドレスをもらう。", path: ["laptop", "sw", "prn", "sw", "laptop", "sw", "rt", "srv"], on: ["lp-arpprobe", "lp-decline", "srv-conflict", "prn-static"] },
        { ip: 6, t: "リンクローカル・RA・SLAAC はふつうに進む。DHCPv6 の REPLY で 2001:db8:a:10::50 をもらうが、これも複合機に手で付けたアドレスだった。", path: ["srv", "rt", "sw", "laptop"], on: ["lp-slaac", "lp-iana", "srv-dhcp6", "prn-static"] },
        { ip: 6, t: "このアドレスの DAD の NS（宛先 ff02::1:ff00:50）に複合機が NA で答え、重なりが分かる。PC はこのアドレスを使わず DECLINE をサーバーに送る。SLAAC の2つのアドレスは無事なので、IPv6 の通信は続く。", path: ["laptop", "sw", "prn", "sw", "laptop", "sw", "rt", "srv"], on: ["lp-dad", "lp-dadns", "lp-solnode", "prn-na", "lp-dupstate", "lp-decline6", "prn-static"] },
        { t: "確かめてから使ったので、利用者にはつながるまで少し長くかかったように見えるだけ。確かめずに使っていたら、PC と複合機の両方の通信が途切れ途切れになっていた。サーバーのログには DECLINE が残る。", path: ["laptop"], on: ["lp-ipconfig"] },
      ],
      check: "サーバーのログで DECLINE を探し、arp -a や show ipv6 neighbors で 192.168.10.50・2001:db8:a:10::50 の MAC が複合機（00:00:5E:00:53:50）か確かめる。手で決めた機器のアドレスはプールの除外範囲に入れる。",
    },
    {
      id: "no-unicast-routing", l: "R1 に ipv6 unicast-routing を入れ忘れ、RA が出ない",
      after: 5,
      at: "rt",
      steps: [
        { ip: 6, t: "PC が RS を ff02::2 へ送る。R1 はインタフェースに IPv6 アドレスはあるが ipv6 unicast-routing がなく、ホストとして動くので ff02::2 に入らず RA も返さない。PC は4秒おきに3回まで送り直す。", path: ["laptop", "sw", "rt"], on: ["lp-rs", "lp-allrouters", "rt-unicast", "rt-showint"] },
        { ip: 6, t: "RA が来ないので、プレフィックスもデフォルトゲートウェイも M・O フラグも分からない。PC が持つのはリンクローカルアドレスだけで、SLAAC も DHCPv6 も始まらない。", path: ["laptop"], on: ["lp-lla", "lp-gw", "lp-slaac", "lp-dhcp6"] },
        { ip: 4, t: "IPv4 の DHCP（DORA）と ARP は ipv6 unicast-routing と関係がないので、IPv4 では事務所のサーバーにも東京の Web にもふつうに届く。", path: ["laptop", "sw", "rt", "isprt", "ix", "web"], on: ["lp-dhcp", "lp-arp", "rt-napt"] },
        { t: "IPv4 で通信が続くので、利用者はほとんど気づかない。ipconfig の IPv6 にはリンクローカルアドレスしかなく、ネットワークの詳細では IPv6 がインターネットにつながっていないと出る。", path: ["laptop"], on: ["lp-ipconfig", "lp-lla"] },
      ],
      check: "R1 で show ipv6 interface g0/0/1 を見て、マルチキャストグループに FF02::2 があるかを確かめる（なければルーターとして動いていない）。show running-config | include unicast-routing で設定を確かめる。",
    },
    {
      id: "pool-exhausted", l: "IPv4 の DHCP のプールが尽きる（SLAAC は影響なし）",
      after: 1,
      at: "srv",
      steps: [
        { ip: 4, t: "DHCPDISCOVER は R1 のリレーでサーバーまで届く。ところが80個のプールは、リース8日のまま来客の端末に貸したアドレスで埋まっていて、OFFER を返せない。PC は間隔をあけて DISCOVER を送り直す。", path: ["laptop", "sw", "rt", "srv"], on: ["lp-discover", "rt-helper", "srv-pool", "srv-exhaust"] },
        { ip: 4, t: "答えがないまま時間が切れ、PC は APIPA で 169.254.x.x を自分に付ける。ゲートウェイがないので、事務所のサーバーにも東京にも IPv4 では届かない。", path: ["laptop"], on: ["lp-apipa", "lp-dhcp"] },
        { ip: 6, t: "IPv6 は RA を受けて SLAAC で自分でアドレスを作るので、台帳もプールもいらない。DHCPv6 も /64 の中から配るので尽きにくく、DNS も RDNSS で届く。", path: ["rt", "sw", "laptop"], on: ["lp-slaac", "rt-ra", "rt-rdnss", "lp-stateful"] },
        { t: "IPv4 のアドレスは 169.254 で、IPv4 しかないサイトは開けない。AAAA のある www.example.jp や事務所のサーバーには IPv6 で届くので、「一部のサイトだけ開けない」と見える。", path: ["laptop"], on: ["lp-ipconfig", "lp-apipa", "lp-gua"] },
      ],
      check: "ipconfig で IPv4 が 169.254 なら DHCP の失敗。サーバーのプールの使用率とリースの一覧を見る（Cisco の DHCP サーバーなら show ip dhcp pool）。リース期間を短くするか、来客用の VLAN とプールを分ける。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "R1 宛てなら 00:00:5E:00:53:01。マルチキャストなら 33:33:…、ブロードキャストなら FF:FF:FF:FF:FF:FF。"],
        ["送信元MACアドレス", 48, "ノート PC の 00:00:5E:00:53:0A。"],
        ["タイプ", 16, "IPv6 は 0x86DD、IPv4 は 0x0800、ARP は 0x0806。"],
        ["データ", 0, "IP パケットや ARP。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "ICMPv6 は 58、UDP は 17、TCP は 6。"], ["ホップリミット", 8, "近隣探索は 255 で送り、受け手は 255 以外を捨てる。ふつうの通信は 64 から1ずつ減る。"],
        ["送信元IPアドレス", 128, "DAD では ::、RS・SOLICIT ではリンクローカル、外への通信では一時アドレス。"], ["宛先IPアドレス", 128, "要請ノードマルチキャスト・ff02::2・ff02::1:2・相手のアドレスなど。"],
      ],
    },
    ns: {
      title: "近隣要請（NS）の ICMPv6 メッセージ", src: [RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC")],
      fields: [
        ["タイプ", 8, "135（NS）。NA は 136、RS は 133、RA は 134。"], ["コード", 8, "0。"],
        ["チェックサム", 16, "ICMPv6 の誤りを見つける値（IPv6 のアドレスも含めて計算）。"], ["予約", 32, "0。"],
        ["ターゲットアドレス", 128, "確かめたい（尋ねたい）アドレス。DAD では自分が使おうとしている fe80::8d4e:2a17:c3b9:61f0。"],
        ["オプション", 0, "送信元リンク層アドレス（送り主の MAC）。DAD のように送信元が :: のときは付けない。"],
      ],
    },
    ra: {
      title: "ルーター広告（RA）の ICMPv6 メッセージ", src: [RFC(4861, "IPv6 の近隣探索"), RFC(8106, "RDNSS")],
      fields: [
        ["タイプ", 8, "134（RA）。"], ["コード", 8, "0。"], ["チェックサム", 16, "ICMPv6 の誤りを見つける値。"],
        ["Cur Hop Limit", 8, "PC が送るパケットに使ってほしいホップリミット（0 なら指定なし）。"],
        ["M", 1, "Managed address configuration。ここでは 1（アドレスも DHCPv6 で）。"], ["O", 1, "Other configuration。ここでは 1（DNS なども DHCPv6 で）。"],
        ["予約など", 6, "ほかのフラグや予約。"], ["Router Lifetime", 16, "R1 をデフォルトゲートウェイにしてよい秒数。ここでは 1800。"],
        ["Reachable Time", 32, "近隣を REACHABLE と見なしてよい時間（ミリ秒、0 なら指定なし）。"], ["Retrans Timer", 32, "NS を送り直す間隔（ミリ秒、0 なら指定なし）。"],
        ["オプション", 0, "送り主の MAC、MTU、プレフィックス情報（L・A フラグと有効寿命・優先寿命）、RDNSS（タイプ 25）。"],
      ],
    },
    dhcp6: {
      title: "DHCPv6 のメッセージ", src: [RFC(8415, "DHCPv6"), RFC(3646, "DHCPv6 の DNS オプション")],
      fields: [
        ["メッセージタイプ", 8, "1 SOLICIT・2 ADVERTISE・3 REQUEST・7 REPLY・9 DECLINE・11 INFORMATION-REQUEST・12 RELAY-FORW・13 RELAY-REPL。"],
        ["トランザクション ID", 24, "どの問い合わせへの答えかを結びつける番号。"],
        ["オプション", 0, "クライアントの DUID（1）、サーバーの DUID（2）、IA_NA（3）、要求するオプションの一覧（6）、経過時間（8）、DNS サーバー（23）など。"],
      ],
    },
    arp: {
      title: "ARP（ARP プローブのとき）", src: [RFC(826, "ARP"), RFC(5227, "IPv4 のアドレス競合検出")],
      fields: [
        ["ハードウェアタイプ", 16, "Ethernet は 1。"], ["プロトコルタイプ", 16, "IPv4 は 0x0800。"],
        ["ハードウェア長", 8, "6。"], ["プロトコル長", 8, "4。"],
        ["オペレーション", 16, "1 がリクエスト、2 がリプライ。プローブはリクエスト。"],
        ["送信者MACアドレス", 48, "PC の 00:00:5E:00:53:0A。"],
        ["送信者IPアドレス", 32, "プローブでは 0.0.0.0（まだ使ってよいか分からないので。DAD の :: と同じ考え）。"],
        ["ターゲットMACアドレス", 48, "0（分からないので尋ねる）。"],
        ["ターゲットIPアドレス", 32, "確かめたい自分のアドレス 192.168.10.25。"],
      ],
    },
  },
};
