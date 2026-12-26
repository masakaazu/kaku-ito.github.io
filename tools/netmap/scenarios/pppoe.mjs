/*
  シナリオ83：那覇の家のルーターが光回線に PPPoE でつなぎ、プロバイダーの認証を受けて、東京のサイトを見る（MTU と MSS に気をつけて）

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は PPPoE そのもの。発見段階（PADI・PADO・PADR・PADS・PADT）→ PPP の LCP（MRU・マジックナンバー・エコー）→
  認証（PAP・CHAP、網終端装置が RADIUS で問い合わせる）→ NCP（IPv4 は IPCP、IPv6 は IPv6CP と DHCPv6-PD）の順に追い、
  PPPoE の8バイトで MTU が小さくなるので、ルーターが TCP の MSS を書き換える（ip tcp adjust-mss）ところまで見る。
    IPv4 側（ip: 4・v4）… IPCP でグローバルアドレスを1つもらい、家の中は NAPT
    IPv6 側（ip: 6・v6）… IPv6 用のアカウントで2本目の PPPoE セッションを張り、IPv6CP（リンクローカルだけ）と DHCPv6-PD でプレフィックスをもらう
  IPv6 IPoE・MAP-E・Happy Eyeballs はシナリオ39「dualstack」に任せ、ここでは「網終端装置を通る道」としての比較だけにする。

  確かめた出典：PPPoE は RFC 2516（イーサタイプ 0x8863／0x8864、コード PADI 0x09・PADO 0x07・PADR 0x19・PADS 0x65・PADT 0xA7、
  セッション ID 16ビット、MRU は 1492 を超えてはならない）、1492 を超える拡張は RFC 4638（PPP-Max-Payload）、
  PPP と LCP（エコー・マジックナンバー）は RFC 1661、PAP は RFC 1334、CHAP（MD5 で Identifier・秘密・チャレンジのハッシュ）は RFC 1994、
  IPCP は RFC 1332、IPCP の DNS のオプション（129・131）は RFC 1877、IPv6CP は RFC 5072、DHCPv6 と IA_PD は RFC 8415、DHCPv6 の DNS のオプションは RFC 3646、
  RADIUS は RFC 2865・2866、ユーザー名の @ の後ろ（レルム）は RFC 7542、MSS は RFC 879・6691、PMTUD は RFC 1191・8201、
  PMTUD のブラックホールは RFC 2923、ICMP に頼らない PLPMTUD は RFC 4821。
  フレッツの仕様は NTT東日本「技術参考資料 IP通信網サービスのインタフェース 第三分冊（第46版）」で確かめた：
  網は LCP の MRU を 1454 オクテットで求める、IPv4 も IPv6（PPPoE 方式）も MTU は 1454 バイト、
  IPCP は IP-Address（3）と DNS（129・131）、IPv6CP は Interface-ID（1）、IPv6 のプレフィックスは DHCPv6-PD、
  同時に張れる PPPoE セッションは2本（品目による）、1回線から5分間に PADI が20回を超えると PADO を返さないことがある、PADT のあとの再接続は5秒以上あける。
  NTT西日本の IPv6 PPPoE（トンネル方式）の資料で PADI〜PADS → LCP → CHAP/PAP → IPv6CP → DHCPv6-PD の順を確かめた。
  Cisco の設定は、日本語の設定例（フレッツでは 1454 を推奨、ip mtu 1454・ip tcp adjust-mss 1414・ppp chap hostname）と
  ASR920 の PPPoE 設定ガイド（interface Dialer1・dialer pool・pppoe-client dial-pool-number・ip address negotiated・ip tcp adjust-mss 1452・show pppoe session）で確かめた。
  網終端装置の混雑と IPoE との違いは NTT 東日本の解説、BNG という呼び名は Broadband Forum TR-101 による。
  網終端装置を那覇、プロバイダの RADIUS・DNS を東京に置くのは仮の例。プレフィックス /48 も例（長さはプロバイダが決める）。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 に準じた example.jp）を使う。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const FLETS = { label: "NTT東日本「技術参考資料 IP通信網サービスのインタフェース 第三分冊（第46版）」（PPPoE／PPP、MTU 1454、MRU 1454、IPCP・IPv6CP）", href: "https://flets.com/pdf/ip-int-3.pdf" };
const WEST6 = { label: "NTT西日本「IPv6 PPPoE（トンネル方式）の接続シーケンス」（PADI〜PADS・LCP・CHAP/PAP・IPv6CP・DHCPv6-PD）", href: "https://www.ntt-west.co.jp/open/ngn/pdf/ipv6_tunnel_uni.pdf" };
const EAST = { label: "NTT東日本「IPoEとは？PPPoEやIPv6、IPv4との違いを比較」", href: "https://business.ntt-east.co.jp/column/service/flets-hikari/ipv6_ipoe.html" };
const CISCOJP = { label: "Cisco「端末型払い出し方式で IP アドレスを提供するサービスプロバイダへの PPPoE 接続設定例」（フレッツでは 1454 を推奨、ip tcp adjust-mss 1414）", href: "https://www.cisco.com/c/ja_jp/support/docs/long-reach-ethernet-lre-digital-subscriber-line-xdsl/pppoe-pppoa-ppp-over-ethernet-ppp-over-atm/pppoe-client.html" };
const CISCO = { label: "Cisco「DSL: PPPoE Configuration Guide on ASR920」（Dialer1・pppoe-client dial-pool-number・ip tcp adjust-mss 1452・show pppoe session）", href: "https://www.cisco.com/c/en/us/support/docs/lan-switching/point-to-point-protocol-over-ethernet-pppoe/200590-DSL-Point-to-Point-Protocol-over-Ethern.html" };
const BBF = { label: "Broadband Forum「TR-101 Migration to Ethernet-Based Broadband Aggregation」（BNG）", href: "https://www.broadband-forum.org/pdfs/tr-101-2-0-0.pdf" };
const EPON = { label: "IEEE 802.3ah（Ethernet in the First Mile、EPON）作業部会", href: "https://www.ieee802.org/3/efm/" };

export default {
  id: "pppoe",
  order: 83,
  title: "那覇の家のルーターが光回線に PPPoE でつなぎ、プロバイダーの認証を受けて、東京のサイトを見る（MTU と MSS に気をつけて）",
  lead: "那覇の家のホームゲートウェイが ONU の先の網終端装置と PPPoE のセッションを張り、CHAP でプロバイダーの認証を受け、IPCP（IPv6 は IPv6CP と DHCPv6-PD）でアドレスをもらってから、東京の https://www.example.jp/ を開くまで。PPPoE の8バイトで MTU が 1492（フレッツの案内では 1454）に下がるので、ルーターが TCP の MSS を書き換える。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "naha", line: 0 },
    { id: "ngn", label: "NGN（フレッツ網）と網終端装置", place: "naha", line: 1 },
    { id: "isp", label: "プロバイダの網（認証と DNS）", place: "otemachi", line: 0 },
    { id: "dc", label: "データセンター（サイト）", place: "otemachi", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（家と網終端装置は那覇、プロバイダの設備とサイトは東京・大手町あたり） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "自宅と NGN の網終端装置", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "otemachi", label: "東京・大手町", sub: "プロバイダの RADIUS・DNS とサイト", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 網終端装置（那覇）からプロバイダの網（東京）へは、海底ケーブルと基幹回線を通る
    routes: [
      { from: "naha", to: "otemachi", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(2516, "PPPoE"), RFC(4638, "PPPoE で 1492 を超える MTU・MRU"), RFC(1661, "PPP"), RFC(1334, "PPP の認証（PAP）"),
    RFC(1994, "CHAP"), RFC(1332, "IPCP"), RFC(1877, "IPCP の DNS のオプション"), RFC(5072, "IPv6 over PPP（IPv6CP）"),
    RFC(8415, "DHCPv6"), RFC(3646, "DHCPv6 の DNS のオプション"), RFC(4821, "PLPMTUD"), RFC(2865, "RADIUS"), RFC(2866, "RADIUS のアカウンティング"), RFC(7542, "NAI（ユーザー名@レルム）"),
    RFC(879, "TCP の最大セグメントサイズ"), RFC(6691, "TCP のオプションと MSS"), RFC(1191, "Path MTU Discovery"), RFC(8201, "IPv6 の Path MTU Discovery"),
    RFC(2923, "TCP と PMTUD の問題"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(3022, "NAPT"),
    RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(9293, "TCP"), RFC(8446, "TLS 1.3"), RFC(1034, "DNS の考え方"),
    FLETS, WEST6, EAST, CISCOJP, CISCO, BBF, EPON,
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（ブラウザ）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。Web ブラウザが HTTP のクライアントになり、OS がその下の TCP/IP の処理をする。",
      s: [RFC(9293, "TCP")],
      r: "PPPoE のことは何も知らない。ふつうの Ethernet（MTU 1500）でホームゲートウェイに送るだけで、PPPoE の包みはルーターが付け外しする。",
      c: [
        {
          id: "pc-addr", l: "IP アドレス", full: "PC の IP アドレス", ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1200:1::10",
          r: "家の中のアドレス。IPv4 はホームゲートウェイの DHCP サーバーから、IPv6 はルーターが委任されたプレフィックスから切り出した /64 で作る。",
          c: [
            { id: "pc-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, v: "192.168.1.10/24・GW 192.168.1.1", r: "家の LAN の設定をホームゲートウェイからもらう。WAN 側の PPPoE とは別の話。", rel: ["hgw-dhcpd"] },
            { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.1.10", r: "外へ出るときはホームゲートウェイが IPCP でもらったグローバルアドレスに書き換える（NAPT）。", rel: ["hgw-napt"] },
            { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:1200:1::/64 ＋ ::10", r: "ホームゲートウェイの RA のプレフィックスで、自分のアドレスを作る。", rel: ["hgw-ra"] },
          ],
        },
        { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "外へのパケットはすべてホームゲートウェイに渡す。その先の PPPoE は PC からは見えない。" },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "Web の通信の土台。接続を作るときに、自分が受け取れるセグメントの大きさ（MSS）を相手に知らせる。",
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK。この SYN に MSS が入っていて、途中のルーターが書き換えることがある。", c: [{ id: "pc-syn", l: "SYN", ly: "L4", r: "PC は自分の MTU 1500 から計算した MSS 1460（IPv6 は 1440）を入れて送る。" }] },
            {
              id: "pc-mss", l: "MSS", ly: "L4", v4: "1460 → 1414 に書き換え", v6: "1440 → 1394 に書き換え",
              r: "PC は PPPoE を知らないので大きめの値を名乗る。ホームゲートウェイがこれを小さくして、サーバーが PPPoE を通れる大きさで送るようにする。",
              rel: ["hgw-mss"],
              c: [{ id: "hdr-tcp", hdr: "tcp" }],
            },
          ],
        },
        { id: "pc-trace", l: "traceroute", ly: "L3", r: "通る L3 の機器を順に出す。NGN の中は PPPoE に包まれているので現れず、ホームゲートウェイの次はいきなり網終端装置になる。" },
        {
          id: "pc-iphdr", l: "IP ヘッダー", t: false, ly: "L3",
          d: "IP パケットの先頭に付く、宛先・送信元のアドレスや TTL（ホップリミット）などの欄。",
          s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
          r: "PPPoE の区間でも中の IP ヘッダーはそのまま。PPPoE と PPP の8バイトはその外側に付く。",
          c: [
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "全長が 1454 を超え、DF が立っていると、網終端装置で通れない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "基本ヘッダーが40バイトなので、同じ MTU でも TCP に使える量は IPv4 より20バイト少ない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        { id: "pc-tls", l: "TLS", ly: "TLS", r: "HTTPS の暗号化。最初にサーバーから届く証明書は大きく、MTU いっぱいのパケットが何個も続く。ここで MTU の問題が出やすい。" },
        {
          id: "pc-mtu", l: "MTU", full: "MTU（LAN）", ly: "L2", v: "1500バイト",
          r: "PC と LAN はふつうの Ethernet なので 1500。WAN 側の PPPoE はこれより小さい。",
          c: [{ id: "hdr-eth", hdr: "eth" }],
        },
        {
          id: "pc-ping", l: "ping", ly: "L3",
          r: "大きさを変え、分割禁止で送ると、どこまでの大きさが通るかが分かる。MTU の問題を切り分ける道具。",
          c: [
            { id: "pc-df", l: "DF ビット", ly: "L3", ip: 4, v: "ping -f -l 1426（Windows）", r: "分割禁止で送る。1426＋IP 20＋ICMP 8＝1454 なら通り、1427 から落ちれば経路の MTU は 1454。" },
            { id: "pc-ping6", l: "ICMPv6", ly: "L3", ip: 6, v: "ping -6 -l 1406（Windows）", r: "IPv6 の ping。IPv6 はもともと途中で分割しないので、1406＋IPv6 40＋ICMPv6 8＝1454 を超えると通らない。" },
          ],
        },
      ],
    },
    {
      id: "hgw", l: "ホームゲートウェイ", full: "ホームゲートウェイ（PPPoE クライアントのルーター）", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "光回線の家に置くルーター。ONU の先で PPPoE のクライアントとして網とつなぎ、家の LAN へ DHCP・NAPT・RA を提供する。NTT がひかり電話のために貸すものもホームゲートウェイと呼ぶ。",
      s: [FLETS, RFC(2516, "PPPoE")],
      r: "このシナリオの主役。プロバイダのユーザー名とパスワードで PPPoE のセッションを張り、家のパケットを PPP に包んで網終端装置まで運ぶ。",
      c: [
        {
          id: "hgw-pppoe", l: "PPPoE", ly: "L2",
          r: "PPP のフレームを Ethernet に包む。まず発見段階で相手（網終端装置）とセッション ID を決め、そのあとセッション段階で PPP を流す。",
          rel: ["bng-ac"],
          c: [
            {
              id: "hgw-disc", l: "発見段階", full: "PPPoE の発見段階（Discovery Stage）", t: false, ly: "L2",
              d: "PPPoE で、PPP を始める前に相手の MAC アドレスとセッション ID を決める段階。PADI・PADO・PADR・PADS の4つでセッションができ、PADT で終わる。",
              s: [RFC(2516, "PPPoE"), FLETS],
              r: "ホームゲートウェイは網終端装置の MAC アドレスを知らないので、まずブロードキャストで探す。",
              c: [
                { id: "hgw-padi", l: "PADI", t: false, ly: "L2", v: "宛先 FF:FF:FF:FF:FF:FF・コード 0x09", d: "PPPoE Active Discovery Initiation。PPPoE のサービスを提供する相手（AC）を、ブロードキャストで探すパケット。Service-Name タグを入れる。", s: [RFC(2516, "PPPoE")], r: "「PPPoE をやれる相手はいますか」と回線に向けて送る。セッション ID はまだ 0x0000。", c: [{ id: "hgw-bcast", l: "ブロードキャスト", ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "網終端装置の MAC アドレスを知らないので、宛先を全員にして送る。ONU と NGN はこれを網終端装置へ運ぶ。" }] },
                { id: "hgw-pado", l: "PADO", t: false, ly: "L2", v: "コード 0x07・AC-Name", d: "PPPoE Active Discovery Offer。PADI を受けた AC が、自分の名前（AC-Name）と提供できるサービスを返すパケット。", s: [RFC(2516, "PPPoE")], r: "網終端装置が「ここでできます」とユニキャストで答える。送り主の MAC で相手が分かる。" },
                { id: "hgw-padr", l: "PADR", t: false, ly: "L2", v: "コード 0x19", d: "PPPoE Active Discovery Request。PADO を返した AC の中から1つを選び、セッションを申し込むパケット。", s: [RFC(2516, "PPPoE")], r: "選んだ網終端装置に「お願いします」と申し込む。" },
                { id: "hgw-pads", l: "PADS", t: false, ly: "L2", v: "コード 0x65・セッション ID 0x1A2B", d: "PPPoE Active Discovery Session-confirmation。AC がセッション ID を決めて知らせ、PPPoE のセッションができたことを伝えるパケット。", s: [RFC(2516, "PPPoE")], r: "ここでセッション ID が決まり、セッション段階（PPP）へ進む。" },
                { id: "hgw-padt", l: "PADT", t: false, ly: "L2", v: "コード 0xA7", d: "PPPoE Active Discovery Terminate。どちらからでも送れる、セッションを終わらせる知らせ。受けたあとはそのセッション ID で PPP を流してはいけない。", s: [RFC(2516, "PPPoE"), FLETS], r: "ルーターの再起動や網の保守で送られる。フレッツでは、そのあと PADI を送り直すまで5秒以上あける決まり。" },
              ],
            },
            {
              id: "hgw-tags", l: "PPPoE のタグ", t: false, ly: "L2",
              d: "発見段階のパケットに入れる、タイプ・長さ・値の組。Service-Name・AC-Name・Host-Uniq・AC-Cookie などがある。",
              s: [RFC(2516, "PPPoE"), FLETS],
              r: "どのサービスが欲しいか、どの答えが自分宛てかをタグで伝え合う。",
              c: [
                { id: "hgw-svcname", l: "Service-Name", t: false, ly: "L2", v: "タイプ 0x0101・長さ 0（どのサービスでもよい）", d: "PPPoE で求めるサービスの名前を入れるタグ。PADI に必ず入れる。長さ 0 はどのサービスでも受け入れるという意味。", s: [RFC(2516, "PPPoE"), FLETS], r: "フレッツでは長さ 0 の Service-Name を入れて PADI を送る。" },
                { id: "hgw-acname", l: "AC-Name", t: false, ly: "L2", v: "タイプ 0x0102・naha-bng01", d: "PPPoE の AC が自分の名前を入れるタグ。PADO には必ず1つ入れる。クライアントは複数の PADO から AC-Name やサービスで相手を選べる。", s: [RFC(2516, "PPPoE")], r: "PADO に入っている名前で、どの網終端装置が答えたかが分かる。show pppoe session やルーターのログにも出る。", rel: ["bng-ac"] },
                { id: "hgw-hostuniq", l: "Host-Uniq", t: false, ly: "L2", v: "タイプ 0x0103", d: "クライアントが自分で決めた値を入れ、AC にそのまま返してもらうタグ。どの PADI への答えかを見分ける。", s: [RFC(2516, "PPPoE")], r: "IPv4 用と IPv6 用の2本を同時に始めても、答えを取り違えない。" },
              ],
            },
            { id: "hgw-sid", l: "セッション ID", full: "PPPoE のセッション ID", t: false, ly: "L2", v4: "0x1A2B", v6: "0x1A2C（IPv6 用の2本目）", d: "PPPoE のヘッダーにある16ビットの番号。相手の MAC アドレスと組み合わせて、どのセッションのフレームかを見分ける。", s: [RFC(2516, "PPPoE")], r: "同じ回線に IPv4 用と IPv6 用の2本を張っても、この番号で区別する。" },
            {
              id: "hgw-etype", l: "イーサタイプ", full: "イーサタイプ（PPPoE）", t: false, ly: "L2", v: "0x8863（発見）・0x8864（セッション）",
              d: "Ethernet II フレームのタイプ欄の値。中身のプロトコルを表す。PPPoE は発見段階に 0x8863、セッション段階に 0x8864 を使う。",
              s: [RFC(2516, "PPPoE")],
              r: "WAN 側のフレームは 0x0800（IPv4）ではなく 0x8864。中を見るには PPPoE と PPP の包みを外す必要がある。",
              c: [{ id: "hdr-pppoe", hdr: "pppoe" }],
            },
            { id: "hgw-tunnel", l: "トンネリング", ly: "L2", r: "家の IP パケットを PPP と PPPoE で包み、NGN の中を網終端装置まで運ぶ。NGN は中の IP アドレスを見ない。" },
          ],
        },
        {
          id: "hgw-ppp", l: "PPP", ly: "L2",
          r: "PPPoE のセッションの上で、LCP → 認証 → NCP（IPCP・IPv6CP）の順に話を進め、最後に IP を流す。",
          c: [
            { id: "hgw-ncp", l: "NCP", full: "NCP（Network Control Protocol）", t: false, ly: "L2", v: "IPv4 は IPCP（0x8021）・IPv6 は IPv6CP（0x8057）", d: "PPP で、リンクと認証ができたあと、その上で使うネットワーク層のプロトコルごとに設定を決める制御プロトコルの総称。IPv4 なら IPCP、IPv6 なら IPv6CP。", s: [RFC(1661, "PPP")], r: "認証が通るとこの段階に進む。NCP が Open になって初めて IP のパケットを流せる。", rel: ["hgw-ipcp", "hgw-ipv6cp"] },
            {
              id: "hgw-lcp", l: "LCP", full: "LCP（Link Control Protocol）", t: false, ly: "L2", v: "PPP のプロトコル番号 0xC021",
              d: "PPP のリンクを作る・設定する・試す・閉じるためのプロトコル。Configure-Request と Configure-Ack で、MRU や認証方式などを決める。",
              s: [RFC(1661, "PPP"), FLETS],
              r: "まず両端で「受け取れる大きさ」「認証のやり方」「マジックナンバー」を決める。",
              rel: ["bng-ac"],
              c: [
                { id: "hgw-confreq", l: "Configure-Request", t: false, ly: "L2", v: "LCP コード 1（Ack は 2）", d: "PPP の LCP や NCP で、自分の使いたいオプションの値を並べて相手に示すメッセージ。相手は全部受け入れれば Configure-Ack、値を変えてほしければ Configure-Nak、知らないオプションがあれば Configure-Reject を返す。", s: [RFC(1661, "PPP")], r: "両端がそれぞれ Configure-Request を送り、どちらの向きも Ack をもらえたら LCP が Open になる。" },
                { id: "hgw-mru", l: "MRU", full: "MRU（Maximum Receive Unit）", t: false, ly: "L2", v: "1454（フレッツの網が求める値）・PPPoE の上限 1492", d: "PPP で、受け取れる情報の最大の長さを相手に知らせる LCP のオプション（タイプ 1）。既定は 1500 だが、PPPoE では 1492 を超えてはならない。", s: [RFC(1661, "PPP"), RFC(2516, "PPPoE"), FLETS], r: "フレッツの網は MRU 1454 で交渉を求める。これがそのまま PPP の上を流せる IP パケットの上限になる。" },
                { id: "hgw-magic", l: "マジックナンバー", t: false, ly: "L2", v: "0x5A3C9E01", d: "LCP のオプション（タイプ 5）。両端がそれぞれ乱数を選んで送り合い、回線が折り返し（ループ）していないかを見つける。エコーにも入れる。", s: [RFC(1661, "PPP")], r: "自分が送った値がそのまま返ってきたら、回線が折り返していると分かる。" },
                { id: "hgw-echo", l: "LCP エコー", full: "LCP の Echo-Request／Echo-Reply", t: false, ly: "L2", v: "コード 9（要求）・10（応答）", d: "LCP のリンクが生きているかを確かめるメッセージ。Echo-Request を受けた側は Echo-Reply を返す。", s: [RFC(1661, "PPP")], r: "決まった間隔で送り、何回も返事がなければセッションが切れたとみなして張り直す。", c: [{ id: "hgw-keepalive", l: "キープアライブ", tc: ["ccna"], ly: "L2", v: "例：10秒ごと・3回返事がなければ切断", r: "PPP では LCP エコーがキープアライブの役をする。網終端装置が黙って落ちても、ルーターが気づいて PADI からやり直せる。" }] },
                { id: "hgw-authopt", l: "認証プロトコルのオプション", t: false, ly: "L2", v: "タイプ 3・0xC223（CHAP）・アルゴリズム 5（MD5）", d: "LCP で、相手にどの認証方式で名乗ってほしいかを求めるオプション。PAP なら 0xC023、CHAP なら 0xC223 を入れる。", s: [RFC(1661, "PPP"), RFC(1994, "CHAP")], r: "網終端装置が CHAP を求め、ホームゲートウェイが受け入れれば CHAP で認証する。" },
                { id: "hgw-terminate", l: "Terminate-Request", t: false, ly: "L2", v: "LCP コード 5", d: "PPP のリンクを閉じたいときに送る LCP のメッセージ。受けた側は Terminate-Ack を返す。", s: [RFC(1661, "PPP")], r: "認証に失敗したときや切断のとき、PADT の前に PPP をきちんと閉じる。" },
                { id: "hdr-lcp", hdr: "lcp" },
              ],
            },
            {
              id: "hgw-auth", l: "認証", full: "PPP の認証", t: false, ly: "L2",
              d: "LCP で決めた方式で、接続してきた利用者が契約者かを確かめる PPP の段階。PAP か CHAP を使う。",
              s: [RFC(1661, "PPP"), RFC(1994, "CHAP")],
              r: "プロバイダから渡されたユーザー名とパスワードで、契約者であることを示す。",
              rel: ["bng-nas", "rad-req"],
              c: [
                { id: "hgw-user", l: "ユーザー名（@ドメイン）", full: "認証 ID（ユーザー名@プロバイダのドメイン）", t: false, ly: "L7", v: "user01@example.jp", d: "PPP の認証で送る名前。@ の後ろ（レルム）でどのプロバイダの利用者かを表す。", s: [RFC(7542, "NAI"), FLETS], r: "網終端装置（とその先の RADIUS の中継）は @ の後ろを見て、どのプロバイダの RADIUS サーバーに聞くかを決める。" },
                { id: "hgw-pap", l: "PAP", ly: "L2", v: "プロトコル番号 0xC023", r: "ユーザー名とパスワードをそのまま（平文で）送る。NGN の中だけとはいえ盗み見に弱い。" },
                {
                  id: "hgw-chap", l: "CHAP", ly: "L2", v: "プロトコル番号 0xC223",
                  r: "網終端装置が毎回ちがうチャレンジを送り、ホームゲートウェイはパスワードとのハッシュ値を返す。パスワードそのものは流れない。",
                  c: [{ id: "hgw-challenge", l: "チャレンジ", full: "チャレンジとレスポンス", t: "チャレンジレスポンス認証", ly: "L2", r: "網終端装置は接続中にもチャレンジを送り直せる。毎回ちがう値なので、盗み見た応答を使い回されない。" }, { id: "hgw-chapres", l: "Success／Failure", full: "CHAP の Success／Failure", t: false, ly: "L2", v: "CHAP コード 3（Success）・4（Failure）", d: "CHAP で、認証する側が応答を確かめた結果を返すメッセージ。合っていれば Success、違えば Failure を返し、Failure のあとはリンクを閉じるべきとされる。", s: [RFC(1994, "CHAP")], r: "網終端装置は RADIUS の Access-Accept を見て Success を、Access-Reject を見て Failure を返す。", rel: ["rad-acc", "rad-rej"] }, { id: "hgw-md5", l: "MD5", ly: "L2", v: "MD5(Identifier＋パスワード＋チャレンジ)", r: "CHAP の応答はこの3つをつないだ MD5 のハッシュ値。古いハッシュ関数だが、毎回のチャレンジで使い回しを防ぐ。" }],
                },
              ],
            },
            {
              id: "hgw-ipcp", l: "IPCP", full: "IPCP（IP Control Protocol）", t: false, ly: "L3", ip: 4, v: "PPP のプロトコル番号 0x8021",
              d: "PPP の上で IPv4 を使うための設定を決める NCP。IP-Address のオプション（タイプ 3）でアドレスを決め、拡張のオプション（129・131）で DNS サーバーを知らせる。",
              s: [RFC(1332, "IPCP"), RFC(1877, "IPCP の DNS のオプション"), FLETS],
              r: "ホームゲートウェイが 0.0.0.0 を申し込み、網終端装置が Configure-Nak で 203.0.113.5 を示し、申し込み直して決まる。",
              rel: ["bng-pool"],
              c: [
                { id: "hgw-nak", l: "Configure-Nak", t: false, ly: "L3", ip: 4, v: "IP-Address 203.0.113.5", d: "PPP の Configure-Request の値は受け入れられないが、代わりにこの値なら受け入れる、と返すメッセージ。", s: [RFC(1661, "PPP"), RFC(1332, "IPCP")], r: "0.0.0.0 の申し込みに、使うべきアドレスを入れて返す。これで網からアドレスを配れる。" },
                { id: "hgw-wanip", l: "グローバルアドレス", full: "WAN 側のグローバルアドレス", ly: "L3", ip: 4, v: "203.0.113.5/32", r: "セッションごとにもらうアドレス。PPP は1対1なので /32 で、相手（網終端装置）の先は全部デフォルトルートで送る。" },
                { id: "hgw-dnsopt", l: "DNS サーバー", full: "DNS サーバーのアドレス（IPCP で受け取る）", ly: "L7", ip: 4, v: "198.51.100.53", r: "IPCP のオプション 129 で受け取り、家の PC には DHCP で自分を DNS サーバーとして配って中継する。", rel: ["dns-a"] },
              ],
            },
            {
              id: "hgw-ipv6cp", l: "IPv6CP", full: "IPv6CP（IPv6 Control Protocol）", t: false, ly: "L3", ip: 6, v: "PPP のプロトコル番号 0x8057",
              d: "PPP の上で IPv6 を使うための NCP。決めるのは64ビットのインタフェース ID だけで、リンクローカルアドレスを作るのに使う。グローバルなアドレスは配らない。",
              s: [RFC(5072, "IPv6 over PPP（IPv6CP）"), FLETS],
              r: "IPv6 用の2本目のセッションで、両端のインタフェース ID を決める。ここでできるのは fe80:: のアドレスだけ。",
              c: [{ id: "hgw-ifid", l: "Interface-Identifier", t: false, ly: "L3", ip: 6, v: "オプション 1・0200:5EFF:FE00:5302", d: "IPv6CP のオプション（タイプ 1）。リンクローカルアドレスの下位64ビットにするインタフェース ID を示し、両端で重ならないように決める。", s: [RFC(5072, "IPv6 over PPP（IPv6CP）")], r: "ホームゲートウェイは WAN の MAC から作った値を示す。相手と同じなら Configure-Nak で別の値を示される。" }, { id: "hgw-lla", l: "リンクローカルアドレス", ly: "L3", ip: 6, v: "fe80::200:5eff:fe00:5302", r: "PPP のリンクの中だけで使うアドレス。このアドレスで DHCPv6 を話す。" }],
            },
            {
              id: "hgw-pd", l: "プレフィックス委任", full: "プレフィックス委任（DHCPv6-PD）", ly: "L3", ip: 6, v: "2001:db8:1200::/48（長さはプロバイダが決める）",
              r: "IPv6CP のあと、DHCPv6 の IA_PD でプロバイダのプレフィックスをもらう。PPPoE 方式の IPv6 では、これがアドレスをもらう唯一の方法。",
              rel: ["bng-pool"],
              c: [
                { id: "hgw-dhcpv6", l: "DHCPv6", ly: "L7", ip: 6, v: "Solicit → Advertise → Request → Reply（UDP 546 ⇔ 547）", r: "PPP のリンクの上で、リンクローカルアドレスから DHCPv6 サーバーに頼む。DNS サーバーのアドレスも DHCPv6 のオプションでもらえる。", rel: ["dns-v6opt"], c: [{ id: "hgw-ff0212", l: "全 DHCP リレー・サーバーのマルチキャスト", ly: "L3", ip: 6, v: "ff02::1:2", r: "Solicit の宛先。PPP のリンクの向こうにいる網終端装置（DHCPv6 サーバーかリレー）が受け取る。" }] },
                { id: "hgw-iapd", l: "IA_PD", t: false, ly: "L7", ip: 6, v: "IA_PD（IAID 1）＋ IA Prefix", d: "DHCPv6 で、プレフィックスの委任を頼む・受け取るためのオプション。中に委任されたプレフィックス（IA Prefix）と有効期間が入る。", s: [RFC(8415, "DHCPv6")], r: "Solicit に IA_PD を入れて「プレフィックスをください」と頼む。" },
                { id: "hgw-duid", l: "DUID", ly: "L7", ip: 6, v: "DUID-LL（WAN の MAC から作る）", r: "DHCPv6 でホームゲートウェイを見分ける ID。フレッツの資料では MAC アドレスから作る方式を求めている。" },
                { id: "hgw-48", l: "/48", ly: "L3", ip: 6, v: "2001:db8:1200::/48", r: "委任されたプレフィックスの例。/64 の LAN を 65,536 個作れる。長さはプロバイダが決める。" },
                { id: "hgw-ra", l: "RA", ly: "L3", ip: 6, v: "2001:db8:1200:1::/64", r: "委任された /48 から /64 を1つ切り出し、家の LAN へ RA で知らせる。PC はこれで SLAAC する。", rel: ["pc-slaac"] },
              ],
            },
          ],
        },
        {
          id: "hgw-mtu", l: "MTU", full: "MTU（PPPoE の WAN 側）", ly: "L2", v: "1492（PPPoE の上限）・1454（フレッツの案内）",
          r: "PPPoE のヘッダー6バイトと PPP のプロトコル番号2バイト、合わせて8バイトを Ethernet の 1500 から引くので 1492 が上限。フレッツでは 1454 が勧められている。",
          rel: ["hgw-mru"],
          c: [
            { id: "hgw-8byte", l: "PPPoE の8バイト", t: false, ly: "L2", v: "1500 − 8 ＝ 1492", d: "PPPoE のセッション段階で増えるヘッダーの長さ。PPPoE のヘッダー6バイト（VER・TYPE・CODE・SESSION_ID・LENGTH）と PPP のプロトコル番号2バイト。", s: [RFC(2516, "PPPoE")], r: "その分だけ中に入る IP パケットが小さくなる。" },
            { id: "hgw-1454", l: "MTU 1454", full: "フレッツの MTU 1454", t: false, ly: "L2", v: "1454バイト", d: "NTT 東西のフレッツの IP 通信網で、PPPoE で運ぶ IPv4・IPv6 の MTU として技術参考資料が示す値。網は LCP の MRU もこの値で求める。", s: [FLETS, CISCOJP], r: "プロバイダの案内やルーターの設定例はこの値を勧める。1492 のままだと網の中で落ちることがある。" },
            { id: "hgw-ipmtu", l: "ip mtu", t: false, ly: "L3", v: "ip mtu 1454（interface Dialer1）", d: "Cisco IOS で、そのインターフェイスから送る IP パケットの最大の大きさを決めるコマンド。", s: [CISCOJP], r: "Dialer に 1454 を入れておくと、ルーター自身が大きいパケットを PPPoE に流さない。" },
            { id: "hgw-babyjumbo", l: "1492 を超える拡張", full: "PPP-Max-Payload（RFC 4638）", t: false, ly: "L2", v: "例：MTU 1500（Ethernet 側は 1508）", d: "途中の Ethernet が 1500 より大きいフレームを通せるとき、PPPoE のタグで 1492 より大きい MRU・MTU を使えるようにする拡張。", s: [RFC(4638, "PPPoE で 1492 を超える MTU・MRU")], r: "対応する網なら 1500 のまま通せるが、家庭向けではふつう使わない。" },
          ],
        },
        {
          id: "hgw-mss", l: "MSS の書き換え", full: "TCP MSS の調整（ip tcp adjust-mss）", t: "ip tcp adjust-mss", ly: "L4", v4: "1414（MTU 1454 − 40）・1452（MTU 1492 − 40）", v6: "1394（MTU 1454 − 60）",
          r: "通り抜ける TCP の SYN の MSS を小さく書き換える。サーバーは最初から PPPoE を通れる大きさで送るので、PMTUD の ICMP が届かなくても困らない。",
          rel: ["pc-mss", "web-pmtud"],
          c: [
            { id: "hgw-msscalc", l: "MSS の計算", t: false, ly: "L4", v: "1454 − 20（IP）− 20（TCP）＝ 1414", d: "MSS は TCP のデータ部分の上限なので、MTU から IP ヘッダーと TCP ヘッダーの固定部分を引いて求める。オプションの長さは含めない。", s: [RFC(879, "TCP の最大セグメントサイズ"), RFC(6691, "TCP のオプションと MSS")], r: "MTU 1492 なら 1452、フレッツの 1454 なら 1414 になる。" },
            { id: "hgw-ckrecalc", l: "チェックサムの計算し直し", t: false, ly: "L4", d: "TCP のヘッダーの値を書き換えた機器は、TCP のチェックサムを計算し直さなければならない。", s: [RFC(9293, "TCP")], r: "MSS を書き換えると TCP のチェックサムも合わなくなるので、ホームゲートウェイが直して送る。" },
            { id: "hgw-mss6", l: "IPv6 の MSS", t: false, ly: "L4", ip: 6, v: "ipv6 tcp adjust-mss 1394", d: "IPv6 では基本ヘッダーが40バイトなので、MSS は MTU から60（IPv6 40＋TCP 20）を引いた値になる。", s: [RFC(6691, "TCP のオプションと MSS")], r: "IPv4 と同じ MTU でも MSS は20小さい。IPv6 の SYN にも同じように書き換えをかける。" },
          ],
        },
        {
          id: "hgw-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 ⇔ 203.0.113.5:61001",
          r: "IPCP でもらった1つのグローバルアドレスを家の全部の端末で分け合う。PPPoE に包む前に送信元を書き換える。",
          rel: ["pc-private"],
          c: [{ id: "hgw-nattable", l: "変換表", full: "NAPT の変換表", t: false, ly: "L4", ip: 4, v: "192.168.1.10:50000 ⇔ 203.0.113.5:61001", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。", s: [RFC(3022, "NAPT")], r: "戻りのパケットの宛先ポート 61001 を見て、PC の 192.168.1.10:50000 に戻す。" }],
        },
        { id: "hgw-v6fw", l: "ステートフルインスペクション", ly: "L4", ip: 6, r: "IPv6 は NAPT がなく家の PC のアドレスが外から見えるので、家の中から始めた通信の戻りだけを通して守る。" },
        { id: "hgw-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "192.168.1.2〜100", r: "家の PC に 192.168.1.0/24 のアドレスと、デフォルトゲートウェイ・DNS サーバー（どちらも 192.168.1.1）を配る。", c: [{ id: "hgw-lease", l: "リース", tc: ["ccna"], ly: "L7", ip: 4, v: "例：24時間", r: "家の PC に貸すアドレスの期間。WAN 側の PPPoE がつなぎ直しても、LAN 側のリースはそのまま続く。" }, { id: "hgw-dnsrelay", l: "DNS の中継", t: false, ly: "L7", ip: 4, d: "端末から受けた DNS の問い合わせを、上位の DNS サーバーへそのまま取り次ぐ機能。DNS プロキシともいう。", s: [RFC(1034, "DNS の考え方")], r: "PC の問い合わせを、IPCP でもらったプロバイダの DNS サーバーへ取り次ぐ。PPPoE がつなぎ直してアドレスが変わっても PC の設定は変えずに済む。" }] },
        {
          id: "hgw-dialer", l: "dialer インターフェイス", full: "Cisco IOS の PPPoE クライアント（interface Dialer）", t: false, ly: "L2", v: "interface Dialer1",
          d: "Cisco のルーターで PPPoE のクライアントを作るときの論理インターフェイス。物理インターフェイスを dial-pool で結び付け、PPP の設定（認証・アドレス・MTU）はここに書く。",
          s: [CISCO, CISCOJP],
          r: "家庭用ルーターの画面で入れる設定を、Cisco IOS ではこう書く。CCNA で出る PPPoE クライアントの形。",
          c: [
            { id: "hgw-dialpool", l: "pppoe-client dial-pool-number", t: false, ly: "L2", v: "pppoe enable group global／pppoe-client dial-pool-number 1", d: "物理インターフェイスで PPPoE を有効にし、どの dialer pool の Dialer インターフェイスに使わせるかを決める Cisco IOS のコマンド。Dialer 側は dialer pool 1 で受ける。", s: [CISCO], r: "ONU につながる WAN のポートに書く。このポートには IP アドレスを付けない。" },
            { id: "hgw-negotiated", l: "ip address negotiated", t: false, ly: "L3", ip: 4, v: "ip address negotiated", d: "PPP の IPCP で相手から示されたアドレスを、そのインターフェイスのアドレスにする Cisco IOS のコマンド。", s: [CISCO, CISCOJP], r: "Dialer1 に書くと、IPCP で 203.0.113.5 をもらって付く。" },
            { id: "hgw-chapcmd", l: "ppp chap hostname", t: false, ly: "L2", v: "ppp chap hostname user01@example.jp／ppp chap password 0 …", d: "CHAP で名乗るユーザー名と、応答の計算に使うパスワードを決める Cisco IOS のコマンド。PAP は ppp pap sent-username で書く。", s: [CISCO, CISCOJP], r: "プロバイダの書類にある認証 ID とパスワードをそのまま入れる。" },
            { id: "hgw-defroute", l: "デフォルトルート", ly: "L3", v4: "ip route 0.0.0.0 0.0.0.0 Dialer1", v6: "ipv6 route ::/0 Dialer2", r: "PPP は1対1なので、次の相手のアドレスではなくインターフェイス（Dialer）を出口に指定できる。" },
            { id: "hgw-encppp", l: "encapsulation ppp", t: false, ly: "L2", v: "encapsulation ppp", d: "インターフェイスのデータリンク層を PPP にする Cisco IOS のコマンド。Dialer インターフェイスに書く。", s: [CISCO, CISCOJP], r: "Dialer1 の上で LCP・認証・IPCP が動くようになる。" },
            { id: "hgw-natout", l: "ip nat outside", t: false, ly: "L3", ip: 4, v: "Dialer1 に ip nat outside、LAN に ip nat inside", d: "Cisco IOS の NAT で、インターフェイスが外側か内側かを決めるコマンド。外側のアドレスに変換して送り出す。", s: [CISCOJP], r: "物理ポートではなく Dialer1 を外側にする。IPCP でもらったアドレスに変換される。" },
            { id: "hgw-debug", l: "debug", ly: "L2", v: "debug ppp negotiation／debug ppp authentication", r: "LCP・CHAP・IPCP のやり取りを1行ずつ表示する。どこで止まったかが分かる。" },
            { id: "hgw-showpppoe", l: "show pppoe session", t: false, ly: "L2", v: "1 client session（状態 UP、SID 0x1A2B）", d: "Cisco IOS で PPPoE のセッションの一覧（セッション ID・相手の MAC・状態）を見るコマンド。PPP の交渉は debug ppp negotiation で追う。", s: [CISCO], r: "つながらないとき、発見段階で止まっているのか PPP の段階で止まっているのかを見分ける。" },
          ],
        },
      ],
    },
    {
      id: "onu", l: "ONU", full: "ONU（光回線終端装置）", zone: "home", col: 2, row: 1, icon: "plug-connected", t: false,
      d: "家に置く光回線の終端装置。光ファイバーの信号と Ethernet の信号を変換する。",
      s: [EAST, EPON],
      r: "ホームゲートウェイの WAN のポートをここにつなぐ。フレームの中身（PPPoE の包み）には手を付けない。",
      c: [
        { id: "onu-conv", l: "光と電気の変換", t: false, ly: "L2", d: "ONU が、家の側の Ethernet（電気）と局につながる光ファイバー（光）の信号を相互に変換すること。", s: [EAST], r: "MAC アドレスも PPPoE のヘッダーも変わらない。ルーターから見ると、網終端装置まで1本の Ethernet に見える。" },
        { id: "onu-ftth", l: "FTTH", ly: "L2", r: "光ファイバーを家の中まで引き込む方式。この ONU がその終点。" },
        { id: "onu-pon", l: "PON", full: "PON（光ファイバーを分けて使う方式）", t: false, ly: "L2", d: "局側の装置（OLT）から出た1本の光ファイバーを途中の光スプリッターで分け、何軒もの家の ONU を結ぶ方式。Ethernet を運ぶものを EPON という。", s: [EPON], r: "近所の家と光ファイバーを分け合い、局の OLT まで行く。" },
      ],
    },

    /* ---------------- NGN（フレッツ網） ---------------- */
    {
      id: "ngn", l: "NGN", full: "NGN（NTT 西日本のフレッツ網）", zone: "ngn", col: 0, row: 1, icon: "network", t: false,
      d: "NTT 東日本・西日本の光回線（フレッツ 光）の網。利用者の回線を収容し、PPPoE ではプロバイダごとの網終端装置へ、IPoE では接続事業者のゲートウェイへ通信を運ぶ。",
      s: [EAST, FLETS],
      r: "家の PPPoE のフレームを網終端装置まで運ぶ。中の IP パケットは見ない。",
      c: [
        { id: "ngn-olt", l: "OLT", full: "OLT（局側の光回線終端装置）", t: false, ly: "L2", d: "PON で局側に置く装置。何軒もの ONU と光でつながり、上り下りの送信の順番を割り振る。", s: [EPON], r: "那覇の局のビルにあり、家の ONU からの光を受けて NGN へ渡す。" },
        { id: "ngn-path", l: "PPPoE の通り道", t: false, ly: "L2", d: "NGN の中で、PPPoE のフレームを中の IP アドレスを見ずに、契約しているプロバイダの網終端装置まで運ぶ道。IPoE の道とは別。", s: [EAST, FLETS], r: "那覇の局から、プロバイダの網終端装置まで運ぶ。途中で TTL は減らない。" },
        { id: "ngn-padilimit", l: "PADI の回数制限", t: false, ly: "L2", v: "5分間に20回を超えると PADO を返さないことがある", d: "フレッツの技術参考資料にある決まり。1つの回線から短い間に多くの PADI が来ると、網は一定期間 PADO を返さないことがある。再接続の間隔は5秒以上あける。", s: [FLETS], r: "パスワードを間違えたまま再接続を繰り返すと、正しく直してもしばらくつながらない。" },
        { id: "ngn-sessions", l: "PPPoE のセッション数", t: false, ly: "L2", v: "同時に2本まで（品目による）", d: "1つのフレッツの回線で同時に張れる PPPoE のセッションの数。技術参考資料では品目ごとに上限が決まっている。", s: [FLETS], r: "IPv4 用と IPv6 用は別のアカウントで2本張る。3本目は張れないことがある。" },
      ],
    },
    {
      id: "bng", l: "網終端装置", full: "網終端装置（BRAS／BNG、プロバイダごと）", zone: "ngn", col: 1, row: 1, icon: "server-cog", t: false,
      d: "PPPoE のセッションを終わらせ、包みを外した IP パケットをプロバイダの網へ渡す装置。BRAS とも、Broadband Forum の呼び方で BNG（Broadband Network Gateway）ともいう。",
      s: [EAST, BBF],
      r: "PPPoE の相手（AC）であり、PPP の認証で RADIUS に問い合わせる NAS であり、アドレスを配る役。ここから先はふつうの IP パケットになる。",
      c: [
        {
          id: "bng-ac", l: "AC", full: "AC（アクセスコンセントレーター）", t: false, ly: "L2", v: "AC-Name: naha-bng01",
          d: "PPPoE でクライアントの PADI に答え、セッションを受け持つ側。PADO で自分の名前（AC-Name）を名乗り、PADS でセッション ID を決める。",
          s: [RFC(2516, "PPPoE"), FLETS],
          r: "ホームゲートウェイの PADI に PADO を返し、PADS でセッション ID 0x1A2B を決める。",
          c: [{ id: "bng-cookie", l: "AC-Cookie", t: false, ly: "L2", d: "PADO に入れて渡し、PADR で同じ値を返してもらう PPPoE のタグ。送り主のなりすましや PADR の大量送信を防ぐのに使う。", s: [RFC(2516, "PPPoE"), FLETS], r: "PADR に正しい AC-Cookie が入っているかで、本当に PADO を受けた相手かを確かめる。" }],
        },
        { id: "bng-term", l: "PPP の終端", t: false, ly: "L2", d: "PPP のリンクの相手として LCP・認証・NCP を受け持ち、PPPoE と PPP の包みを外して中の IP パケットを取り出すこと。", s: [RFC(1661, "PPP"), RFC(2516, "PPPoE")], r: "ここで包みが外れ、TTL を1減らしてプロバイダのルーターへ送る。LCP のエコーにも答える。" },
        { id: "bng-mtudrop", l: "MTU を超えるパケット", full: "MTU を超えるパケットの扱い", t: false, ly: "L3", v: "1454 を超えると分割か破棄（IPv6 は破棄）", d: "PPPoE の区間の MTU より大きいパケットを受けたときの動き。IPv4 で DF がなければ分割し、DF 付きや IPv6 なら捨てて ICMP で知らせる。", s: [FLETS, RFC(1191, "Path MTU Discovery"), RFC(8201, "IPv6 の Path MTU Discovery")], r: "サーバーからの 1500 バイトのパケットは、ここで通れずに ICMP が返る。", c: [{ id: "bng-frag", l: "フラグメント", tc: ["ccna"], ly: "L3", ip: 4, v: "1500 → 1452＋68 など（8バイト単位で分ける）", r: "IPv4 で DF が立っていなければ、網終端装置が 1454 に収まるように分けて送る。組み立てるのは宛先の PC。" }] },
        {
          id: "bng-nas", l: "NAS", full: "NAS（RADIUS のクライアント）", tc: ["ccna"], ly: "L7",
          r: "CHAP の応答を受けると、自分では判定せずに RADIUS サーバーへ Access-Request で問い合わせる。",
          rel: ["rad-req", "hgw-user"],
          c: [{ id: "bng-realm", l: "レルム", t: false, ly: "L7", v: "@example.jp", d: "「ユーザー名@ドメイン」の形の利用者 ID（NAI）の、@ の後ろの部分。どの組織の利用者かを表し、RADIUS の問い合わせをどこへ回すかに使う。", s: [RFC(7542, "NAI")], r: "example.jp を見て、そのプロバイダの RADIUS サーバーへ問い合わせを回す。" }],
        },
        { id: "bng-pool", l: "アドレスプール", t: false, ly: "L3", v4: "203.0.113.0/24 の中から", v6: "2001:db8:1200::/40 から /48 ずつ", d: "接続してきた利用者に配るために、網終端装置やプロバイダが用意しておくアドレスやプレフィックスの範囲。", s: [RFC(1332, "IPCP"), RFC(8415, "DHCPv6")], r: "RADIUS の答えやプールから、IPCP でアドレスを、DHCPv6-PD でプレフィックスを配る。" },
        {
          id: "bng-congest", l: "混雑", full: "網終端装置の混雑", t: "ボトルネック", ly: "L3",
          r: "PPPoE の通信はすべてここを通るので、利用者が集中する夜の時間帯に処理が追いつかず、遅くなりやすい。",
          c: [
            { id: "bng-besteffort", l: "ベストエフォート", ly: "L3", r: "フレッツもプロバイダも速さを保証しない。網終端装置が混めば、回線の速さに関係なく遅くなる。" },
            { id: "bng-ipoe", l: "IPoE", ly: "L3", r: "PPPoE を使わず、網終端装置も通らない方式。混雑を避けるために IPoE に切り替える家が多い（シナリオ「dualstack」）。" },
          ],
        },
      ],
    },

    /* ---------------- プロバイダの網（東京） ---------------- */
    {
      id: "radius", l: "RADIUS サーバー", full: "RADIUS サーバー（プロバイダ）", zone: "isp", col: 0, row: 0, icon: "user-check", t: "RADIUS",
      r: "プロバイダの契約者の一覧を持ち、網終端装置からの問い合わせにユーザー名とパスワードが合っているかを答える。接続の記録も取る。",
      c: [
        { id: "rad-req", l: "Access-Request", ly: "L7", v: "UDP 1812・User-Name=user01@example.jp・CHAP-Password", r: "網終端装置が CHAP のチャレンジと応答をそのまま入れて送る。サーバーが同じ計算をして比べる。", rel: ["hgw-chap"] },
        { id: "rad-acc", l: "Access-Accept", ly: "L7", v: "Framed-IP-Address など", r: "合っていれば返す。配るアドレスなどの属性を入れることもある。", c: [{ id: "rad-framed", l: "Framed-IP-Address", t: false, ly: "L7", v: "203.0.113.5", d: "RADIUS の属性（タイプ 8）。利用者に使わせる IPv4 アドレスを、サーバーから NAS に伝える。", s: [RFC(2865, "RADIUS")], r: "決まったアドレスを使う契約なら、ここで示したアドレスを網終端装置が IPCP で配る。" }] },
        { id: "rad-rej", l: "Access-Reject", ly: "L7", r: "ユーザー名やパスワードが違うと返す。網終端装置は CHAP の Failure を返して PPP を切る。" },
        { id: "rad-aaa", l: "AAA", ly: "L7", r: "認証（契約者か）・認可（どのアドレスを使わせるか）・記録（いつ接続したか）を RADIUS でまとめて受け持つ。" },
        { id: "rad-secret", l: "共有シークレット", full: "RADIUS の共有シークレット", t: false, ly: "L7", d: "RADIUS のクライアント（NAS）とサーバーが前もって決めておく秘密の文字列。応答の正しさを確かめたり、パスワードの属性を隠したりするのに使う。", s: [RFC(2865, "RADIUS")], r: "網終端装置とプロバイダの RADIUS サーバーの間で決めておき、偽の Access-Accept を見抜く。" },
        { id: "rad-acct", l: "アカウンティング", tc: ["ccna"], ly: "L7", v: "Accounting-Request（Start／Stop、UDP 1813）", r: "いつからいつまで、どのアドレスで接続したかを記録する。問い合わせに答えるときの記録にもなる。" },
      ],
    },
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 1, row: 1, icon: "building-broadcast-tower", t: false,
      d: "プロバイダの網の中心のルーター。網終端装置から来た契約者のパケットを、IX などを通ってインターネットへ送り出す。",
      s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
      r: "網終端装置で包みを外したパケットを受け、東京のデータセンターへ送る。ここからはふつうの Ethernet（MTU 1500）。",
      c: [
        { id: "isp-ttl", l: "TTL", ly: "L3", v: "62 → 61", r: "ホームゲートウェイ・網終端装置・このルーターと、L3 の機器を通るたびに1減る（IPv6 はホップリミット）。NGN の中は PPPoE に包まれているので減らない。" },
        { id: "isp-hop", l: "ホップリミット", ly: "L3", ip: 6, v: "62 → 61", r: "IPv6 では TTL の代わりにこの欄が1ずつ減る。" },
        { id: "isp-bgp", l: "BGP", ly: "L3", r: "契約者に配ったアドレスの範囲（203.0.113.0/24 など）をまとめてインターネットに広告し、戻りのパケットを引き寄せる。" },
      ],
    },
    {
      id: "dns", l: "DNS サーバー", full: "フルサービスリゾルバー（プロバイダ）", zone: "isp", col: 1, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "IPCP（IPv6 は DHCPv6）で知らされたプロバイダの DNS サーバー。家の問い合わせに答えを探して返す。",
      c: [
        { id: "dns-a", l: "Aレコード", ly: "L7", ip: 4, v: "www.example.jp → 192.0.2.80", r: "IPv4 のアドレスを返す。" },
        { id: "dns-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "www.example.jp → 2001:db8:80::80", r: "IPv6 のアドレスを返す。" },
        { id: "dns-recursive", l: "再帰問い合わせ", ly: "L7", r: "ホームゲートウェイの中継から「最後まで調べて」と頼まれ、ルートから順にたどって答えを探す。" },
        { id: "dns-cache", l: "DNS キャッシュ", ly: "L7", r: "同じプロバイダの利用者が引いた答えを TTL の間覚えておき、すぐ返す。" },
        { id: "dns-v6opt", l: "DHCPv6 の DNS のオプション", t: false, ly: "L7", ip: 6, v: "2001:db8:53::53", d: "DHCPv6 で DNS サーバーのアドレスを知らせるオプション（OPTION_DNS_SERVERS）。IPv6CP には DNS を知らせる仕組みがない。", s: [RFC(3646, "DHCPv6 の DNS のオプション"), FLETS], r: "IPv6 用のセッションでは、DNS サーバーのアドレスもプレフィックスと一緒に DHCPv6 でもらう。" },
      ],
    },

    /* ---------------- データセンター（東京） ---------------- */
    {
      id: "fw", l: "ファイアウォール", full: "サイトのファイアウォール", zone: "dc", col: 0, row: 1, icon: "wall",
      r: "サイトの入口。TCP 443 だけを通すルールにしているが、ICMP まで止めてしまうと PMTUD が働かなくなる。",
      c: [
        {
          id: "fw-icmp", l: "ICMP", ly: "L3",
          r: "「小さくして送り直して」という知らせも ICMP。ping を止めるつもりで ICMP を全部捨てると、この知らせまで捨てる。",
          c: [
            { id: "fw-fragneed", l: "Fragmentation Needed and DF Set", ly: "L3", ip: 4, v: "タイプ 3・コード 4・次の MTU 1454", r: "網終端装置が「1454 を超えるので通せない」と返す ICMP。これを通さないとサーバーは小さくできない。" },
            { id: "fw-icmpv6", l: "ICMPv6", ly: "L3", ip: 6, r: "IPv6 では近隣探索も Packet Too Big も ICMPv6。全部止めると IPv6 は正しく動かない。" },
            { id: "fw-ptb", l: "Packet Too Big", ly: "L3", ip: 6, v: "ICMPv6 タイプ 2・MTU 1454", r: "IPv6 では途中で分割しないので、この知らせが届かないと大きいパケットは永久に通らない。" },
          ],
        },
        { id: "fw-filter", l: "パケットフィルタリング", ly: "L3", v: "許可：TCP 443／ICMP タイプ 3（IPv6 はタイプ 2）", r: "宛先ポートなどで通すかを決める。PMTUD の知らせだけは通すようにルールを書く。" },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "443 番の接続の状態を覚え、それに関係する ICMP のエラーを通せる製品も多い。" },
      ],
    },
    {
      id: "web", l: "Webサーバー", full: "Web サーバー（www.example.jp）", zone: "dc", col: 1, row: 1, icon: "world-www", t: false,
      d: "HTTP の要求に応えてページを返すサーバー。ここでは TLS も受け持つ。",
      s: [RFC(8446, "TLS 1.3")],
      v4: "192.0.2.80", v6: "2001:db8:80::80",
      r: "東京のサイト。自分の LAN は MTU 1500 なので、相手の MSS が大きければ 1500 いっぱいのパケットを送ってくる。",
      c: [
        {
          id: "web-pmtud", l: "PMTUD", ly: "L3",
          r: "DF 付きで送り、途中から ICMP が返ればその MTU に合わせて小さくする。ICMP が途中で捨てられると、大きいパケットだけが黙って消える（ブラックホール）。",
          rel: ["fw-icmp", "hgw-mss"],
          c: [{ id: "web-df", l: "DF ビット", ly: "L3", ip: 4, r: "PMTUD を使うので、サーバーは DF を立てて送る。途中のルーターは分割できず、捨てて ICMP を返すしかない。" }, { id: "web-blackhole", l: "PMTUD のブラックホール", t: false, ly: "L3", d: "PMTUD で、MTU を超えたことを知らせる ICMP が途中のファイアウォールなどで捨てられ、送り手が大きさを下げられないまま大きいパケットだけが消え続ける状態。", s: [RFC(2923, "TCP と PMTUD の問題"), RFC(4821, "PLPMTUD")], r: "SYN や小さいパケットは通るので接続はできるのに、証明書など大きいデータのところで止まる。MSS の書き換えはこれを避ける手。", rel: ["fw-icmp", "hgw-mss"] }, { id: "web-plpmtud", l: "PLPMTUD", t: false, ly: "L4", d: "Packetization Layer Path MTU Discovery。ICMP に頼らず、送ったパケットが届いたか（ACK）で通れる大きさを探る方法。", s: [RFC(4821, "PLPMTUD")], r: "ICMP が捨てられる道でも、大きいパケットが届かないことに気づいて小さくできる。" }, { id: "web-cert", l: "サーバ証明書", ly: "TLS", r: "数キロバイトあり、MSS いっぱいのセグメントで続けて送られる。小さい SYN は通るのに、ここで止まるのが PMTUD の問題の典型。" }],
        },
        { id: "web-mss", l: "MSS", full: "MSS（サーバー側）", ly: "L4", v4: "自分は 1460・送るのは相手の 1414 まで", v6: "自分は 1440・送るのは相手の 1394 まで", r: "サーバーは SYN で知らされた相手の MSS を超えて送らない。書き換えが効くのはこのため。" },
        { id: "web-retrans", l: "再送", ly: "L4", r: "ACK が返らないと同じ大きさで送り直す。原因が大きさなら、何度送っても届かない。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "hgw"], ["hgw", "onu"], ["onu", "ngn"], ["ngn", "bng"],
    ["bng", "radius"], ["bng", "isprt"], ["isprt", "dns"], ["isprt", "fw"], ["fw", "web"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { t: "ホームゲートウェイの WAN のポートを ONU につなぐ。ONU は光と電気を変換するだけで、光ファイバーは近所の家と分け合って局の OLT へ行く。", path: ["hgw", "onu", "ngn"], on: ["onu-conv", "onu-pon", "ngn-olt"] },
    /* 1 */ { t: "PPPoE の発見段階。ホームゲートウェイが PADI をブロードキャストで送る（イーサタイプ 0x8863、コード 0x09、セッション ID 0x0000）。IPv6 も使うなら、IPv6 用のアカウントで同じ手順の2本目を張る。", path: ["hgw", "onu", "ngn", "bng"], pk: [
      { seg: ["hgw", "bng"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:02", "イーサタイプ": "0x8863", "PPPoE コード": "0x09（PADI）", "セッションID": "0x0000", note: "相手が分からないのでブロードキャスト。ONU と NGN は中身に触れずに運ぶ。" },
    ], on: ["hgw-pppoe", "hgw-disc", "hgw-padi", "hgw-bcast", "hgw-etype", "ngn-sessions"] },
    /* 2 */ { t: "網終端装置（AC）が PADO をユニキャストで返す。AC-Name と AC-Cookie が入っている。ホームゲートウェイはここで相手の MAC アドレスを知る。", path: ["bng", "ngn", "onu", "hgw"], on: ["hgw-pado", "hgw-acname", "bng-ac", "bng-cookie"] },
    /* 3 */ { t: "ホームゲートウェイが選んだ AC に PADR を送る（コード 0x19、AC-Cookie をそのまま返す）。", path: ["hgw", "onu", "ngn", "bng"], on: ["hgw-padr", "bng-cookie"] },
    /* 4 */ { t: "網終端装置が PADS でセッション ID を決める。ここから先のフレームはイーサタイプ 0x8864 と、このセッション ID で見分ける。", path: ["bng", "ngn", "onu", "hgw"], pk: [
      { seg: ["bng", "hgw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", "イーサタイプ": "0x8863", "PPPoE コード": "0x65（PADS）", "セッションID": ["0x1A2B", "0x1A2C"], note: "セッション ID が決まる。IPv6 用の2本目は別の番号になる。" },
    ], on: ["hgw-pads", "hgw-sid", "bng-ac"] },
    /* 5 */ { t: "PPP の LCP。両端が Configure-Request で MRU（網は 1454 を求める）・認証方式（CHAP、MD5）・マジックナンバーを示し、Configure-Ack で合意する。", path: ["hgw", "onu", "ngn", "bng", "ngn", "onu", "hgw"], pk: [
      { seg: ["hgw", "bng"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "イーサタイプ": "0x8864", "PPPoE コード": "0x00（セッション）", "セッションID": ["0x1A2B", "0x1A2C"], "PPP プロトコル": "0xC021（LCP）", "LCP": "Configure-Request（MRU 1454・マジックナンバー）" },
      { seg: ["bng", "hgw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", "イーサタイプ": "0x8864", "PPPoE コード": "0x00（セッション）", "セッションID": ["0x1A2B", "0x1A2C"], "PPP プロトコル": "0xC021（LCP）", "LCP": "Configure-Request（認証 CHAP/MD5）→ Configure-Ack", note: "セッション段階ではイーサタイプが 0x8864 に変わり、中に PPP のプロトコル番号が入る。" },
    ], on: ["hgw-ppp", "hgw-lcp", "hgw-confreq", "hgw-mru", "hgw-magic", "hgw-8byte"] },
    /* 6 */ { t: "CHAP の認証。網終端装置が毎回ちがうチャレンジを送り、ホームゲートウェイは MD5(Identifier＋パスワード＋チャレンジ) と、ユーザー名 user01@example.jp を返す。", path: ["bng", "ngn", "onu", "hgw", "onu", "ngn", "bng"], on: ["hgw-auth", "hgw-chap", "hgw-md5", "hgw-user"] },
    /* 7 */ { t: "網終端装置は NAS として、@ の後ろの example.jp からプロバイダの RADIUS サーバーを選び、Access-Request（UDP 1812）で問い合わせる。合っていれば Access-Accept が返る。", path: ["bng", "radius", "bng"], pk: [
      { seg: ["bng", "radius"], sip: "198.51.100.2", dip: "198.51.100.18", ttl: "64", sport: "40100", dport: "1812", "RADIUS": "Access-Request（User-Name・CHAP-Password・CHAP-Challenge）", note: "PPP の認証が、網終端装置で RADIUS の問い合わせに変わる。ここはふつうの IP と UDP。" },
    ], on: ["bng-nas", "rad-req", "rad-acc", "hgw-user"] },
    /* 8 */ { t: "網終端装置が CHAP の Success を返し、RADIUS にアカウンティングの Start を送って接続の記録を始める。PPP は NCP の段階へ進む。", path: ["bng", "ngn", "onu", "hgw"], on: ["hgw-chap", "hgw-chapres", "rad-acct", "hgw-ncp"] },
    /* 9 */ { ip: 4, t: "IPCP。ホームゲートウェイが IP-Address 0.0.0.0 と DNS 0.0.0.0 を申し込み、網終端装置が Configure-Nak で 203.0.113.5 と 198.51.100.53 を示す。申し込み直して Ack で決まる。", path: ["hgw", "onu", "ngn", "bng", "ngn", "onu", "hgw"], on: ["hgw-ipcp", "hgw-wanip", "hgw-dnsopt", "bng-pool"] },
    /* 10 */ { ip: 4, t: "ホームゲートウェイは 203.0.113.5/32 を WAN に付け、デフォルトルートを PPPoE のセッションに向ける。MTU を 1454 にし、TCP の MSS を 1414 に書き換える設定を入れる。", path: ["hgw"], on: ["hgw-mtu", "hgw-1454", "hgw-mss", "hgw-defroute", "hgw-napt"] },
    /* 11 */ { ip: 6, t: "IPv6 用のセッションで IPv6CP。両端がインタフェース ID を示し合い、リンクローカルアドレス fe80::200:5eff:fe00:5302 ができる。グローバルなアドレスはまだない。", path: ["hgw", "onu", "ngn", "bng", "ngn", "onu", "hgw"], on: ["hgw-ipv6cp", "hgw-ifid", "hgw-lla"] },
    /* 12 */ { ip: 6, t: "DHCPv6-PD。リンクローカルアドレスから Solicit を送り、Advertise・Request・Reply で 2001:db8:1200::/48 と DNS サーバー 2001:db8:53::53 をもらう。", path: ["hgw", "onu", "ngn", "bng", "ngn", "onu", "hgw"], pk: [
      { seg: ["hgw", "bng"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "セッションID": "0x1A2C", "PPP プロトコル": "0x0057（IPv6）", sip: "fe80::200:5eff:fe00:5302", dip: "ff02::1:2", ttl: "1", sport: "546", dport: "547", "DHCPv6": "Solicit（IA_PD）", note: "宛先は全 DHCP サーバー宛てのリンクローカルのマルチキャスト。PPP のリンクの外へは出ない。" },
      { seg: ["bng", "hgw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", "セッションID": "0x1A2C", "PPP プロトコル": "0x0057（IPv6）", sip: "fe80::1", dip: "fe80::200:5eff:fe00:5302", ttl: "64", sport: "547", dport: "546", "DHCPv6": "Reply（IA_PD 2001:db8:1200::/48・DNS 2001:db8:53::53）" },
    ], on: ["hgw-pd", "hgw-dhcpv6", "hgw-ff0212", "dns-v6opt", "bng-pool"] },
    /* 13 */ { ip: 6, t: "ホームゲートウェイが /48 から 2001:db8:1200:1::/64 を切り出して家の LAN に RA で知らせる。PC は SLAAC で 2001:db8:1200:1::10 を作る。IPv6 の MSS も 1394 に書き換える設定にする。", path: ["hgw", "pc"], on: ["hgw-ra", "pc-slaac", "pc-addr", "hgw-mss6", "hgw-defroute"] },
    /* 14 */ { ip: 4, t: "家の PC は DHCP で 192.168.1.10/24 をもらう。デフォルトゲートウェイも DNS サーバーもホームゲートウェイ（192.168.1.1）。", path: ["pc", "hgw", "pc"], on: ["pc-dhcp", "hgw-dhcpd", "hgw-lease", "pc-private", "pc-gw"] },
    /* 15 */ { t: "同じことを Cisco のルーターで書くと、WAN のポートに pppoe-client dial-pool-number 1、interface Dialer1 に ip address negotiated・ppp chap hostname・ip mtu 1454。show pppoe session でセッションを確かめる。", path: ["hgw"], on: ["hgw-dialer", "hgw-dialpool", "hgw-negotiated", "hgw-chapcmd", "hgw-showpppoe"] },
    /* 16 */ { t: "つながっている間、ホームゲートウェイと網終端装置は LCP の Echo-Request と Echo-Reply を決まった間隔でやり取りし、相手が生きているかを確かめる。", path: ["hgw", "onu", "ngn", "bng", "ngn", "onu", "hgw"], on: ["hgw-echo", "hgw-keepalive", "hgw-magic"] },
    /* 17 */ { ip: 4, t: "ブラウザに https://www.example.jp/ と入れる。ホームゲートウェイが DNS の問い合わせを、IPCP でもらった 198.51.100.53 へ取り次ぐ。A レコード 192.0.2.80 が返る。", path: ["pc", "hgw", "onu", "ngn", "bng", "isprt", "dns"], on: ["hgw-dnsopt", "dns-a"] },
    /* 18 */ { ip: 6, t: "ブラウザに https://www.example.jp/ と入れる。DHCPv6 でもらった 2001:db8:53::53 に問い合わせ、AAAA レコード 2001:db8:80::80 が返る。", path: ["pc", "hgw", "onu", "ngn", "bng", "isprt", "dns"], on: ["dns-v6opt", "dns-aaaa"] },
    /* 19 */ { ip: 4, t: "PC が MSS 1460 の SYN を送る。ホームゲートウェイは NAPT で送信元を書き換え、MSS を 1414 に書き換え、PPPoE と PPP に包んで送る。網終端装置で包みを外し、ふつうの IP で東京へ。", path: ["pc", "hgw", "onu", "ngn", "bng", "isprt", "fw", "web"], pk: [
      { seg: ["pc", "hgw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443", "MSS": "1460" },
      { seg: ["hgw", "bng"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "イーサタイプ": "0x8864", "セッションID": "0x1A2B", "PPP プロトコル": "0x0021（IPv4）", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "61001", dport: "443", "MSS": "1414", note: "NAPT で送信元が、adjust-mss で MSS が書き換わり、PPPoE の8バイトが付く。" },
      { seg: ["bng", "isprt"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", "イーサタイプ": "0x0800", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "62", sport: "61001", dport: "443", "MSS": "1414", note: "網終端装置が PPPoE と PPP の包みを外す。イーサタイプはふつうの IPv4（0x0800）に戻り、TTL が1減る。" },
      { seg: ["isprt", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:31", "イーサタイプ": "0x0800", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "56", sport: "61001", dport: "443", "MSS": "1414", note: "インターネットのルーターの数だけ TTL が減る。MSS は書き換えられた 1414 のまま届く。" },
    ], on: ["pc-3way", "pc-syn", "pc-mss", "hgw-mss", "hgw-napt", "hgw-tunnel", "isp-ttl"] },
    /* 20 */ { ip: 6, t: "PC が MSS 1440 の SYN を送る。NAPT はなく、ホームゲートウェイは MSS を 1394 に書き換えて IPv6 用のセッション（0x1A2C）に包む。", path: ["pc", "hgw", "onu", "ngn", "bng", "isprt", "fw", "web"], pk: [
      { seg: ["pc", "hgw"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1200:1::10", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443", "MSS": "1440" },
      { seg: ["hgw", "bng"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", "イーサタイプ": "0x8864", "セッションID": "0x1A2C", "PPP プロトコル": "0x0057（IPv6）", sip: "2001:db8:1200:1::10", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "443", "MSS": "1394", note: "IPv6 はアドレスがそのまま。書き換わるのは MSS と、外側に付く PPPoE の包み。" },
      { seg: ["bng", "isprt"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", "イーサタイプ": "0x86DD", sip: "2001:db8:1200:1::10", dip: "2001:db8:80::80", ttl: "62", sport: "50000", dport: "443", "MSS": "1394", note: "網終端装置で包みを外すと、ふつうの IPv6（0x86DD）に戻る。" },
      { seg: ["isprt", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:31", "イーサタイプ": "0x86DD", sip: "2001:db8:1200:1::10", dip: "2001:db8:80::80", ttl: "56", sport: "50000", dport: "443", "MSS": "1394" },
    ], on: ["pc-3way", "pc-syn", "pc-mss", "hgw-mss", "hgw-mss6", "hgw-tunnel"] },
    /* 21 */ { t: "Web サーバーが SYN/ACK を返し、PC が ACK を返して接続ができる。サーバーは相手の MSS（1414、IPv6 は 1394）より大きいセグメントを送らない。", path: ["web", "fw", "isprt", "bng", "ngn", "onu", "hgw", "pc"], on: ["pc-3way", "pc-mss", "web-pmtud"] },
    /* 22 */ { t: "TLS のハンドシェイク。サーバー証明書は MSS いっぱいのセグメントで続けて届く。IP パケットは 1454 バイトに収まるので、PPPoE の区間も分割なしで通る。", path: ["web", "fw", "isprt", "bng", "ngn", "onu", "hgw", "pc"], pk: [
      { seg: ["web", "isprt"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:80", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.5", "2001:db8:1200:1::10"], ttl: "64", sport: "443", dport: ["61001", "50000"], "IP の全長": "1454" },
      { seg: ["bng", "hgw"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", "イーサタイプ": "0x8864", "セッションID": ["0x1A2B", "0x1A2C"], sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["203.0.113.5", "2001:db8:1200:1::10"], ttl: "56", sport: "443", dport: ["61001", "50000"], "IP の全長": "1454", note: "網終端装置が PPPoE に包み直す。1454＋8＝1462 バイトで Ethernet の 1500 に収まる。" },
      { seg: ["hgw", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["192.0.2.80", "2001:db8:80::80"], dip: ["192.168.1.10", "2001:db8:1200:1::10"], ttl: "55", sport: "443", dport: "50000", "IP の全長": "1454", note: "IPv4 は NAPT の変換表で宛先を PC に戻す。PPPoE の包みは外れる。" },
    ], on: ["pc-tls", "web-cert", "hgw-1454", "pc-mtu"] },
    /* 23 */ { t: "暗号化した HTTP のやり取りが進み、ページが表示される。どのパケットも MSS の書き換えのおかげで PPPoE の区間を通れる大きさになっている。", path: ["pc", "hgw", "onu", "ngn", "bng", "isprt", "fw", "web"], on: ["pc-tls", "hgw-mss", "hgw-tunnel"] },
    /* 24 */ { t: "比べる例。夜の混む時間帯は、PPPoE の通信がすべて集まる網終端装置で待ちが増え、回線は空いていても遅くなる。IPoE はこの装置を通らない。", path: ["hgw", "onu", "ngn", "bng", "isprt"], on: ["bng-congest", "bng-besteffort", "bng-ipoe"] },
    /* 25 */ { t: "ルーターを再起動すると、ホームゲートウェイが PADT（コード 0xA7）を送ってセッションを終える。網終端装置は RADIUS にアカウンティングの Stop を送る。つなぎ直すときは5秒以上あけて PADI から。", path: ["hgw", "onu", "ngn", "bng", "radius"], on: ["hgw-padt", "hgw-sid", "rad-acct"] },
  ],

  faults: [
    {
      id: "auth-fail", l: "PPPoE の認証に失敗する（ユーザー名やパスワードの誤り）",
      after: 7,
      at: "radius",
      steps: [
        { t: "ユーザー名の @ の後ろを example.jp ではなく exmaple.jp と打ち間違えていた（またはパスワードの誤り）。RADIUS サーバーは契約者と合わず Access-Reject を返す。", path: ["bng", "radius", "bng"], on: ["bng-nas", "rad-req", "rad-rej", "hgw-user"] },
        { t: "網終端装置が CHAP の Failure を返し、LCP の Terminate と PADT でセッションを閉じる。IPCP（IPv6 では IPv6CP と DHCPv6-PD）まで進まないので、アドレスは何ももらえない。", path: ["bng", "ngn", "onu", "hgw"], on: ["hgw-chap", "hgw-chapres", "hgw-terminate", "hgw-padt", "hgw-auth"] },
        { t: "ホームゲートウェイは PADI から何度もやり直す。フレッツでは1回線から5分間に PADI が20回を超えると、しばらく PADO が返らなくなることがある。", path: ["hgw", "onu", "ngn", "bng"], on: ["hgw-padi", "hgw-pado"] },
        { t: "ルーターの PPP のランプが消えたままで、管理画面には「PPP 認証エラー」と出る。PC は家の LAN にはつながるが、どのサイトも開けない。", path: ["hgw", "pc"], on: ["hgw-ppp", "pc-gw"] },
      ],
      check: "ルーターのログで、発見段階（PADO が来ない）で止まっているのか認証で止まっているのかを見る。Cisco なら show pppoe session と debug ppp authentication。認証なら @ の後ろとパスワードをプロバイダの書類と照らし合わせる。",
    },
    {
      id: "pmtud-blackhole", l: "MSS を書き換えず、サイトの FW が ICMP を捨てる（PMTUD のブラックホール）",
      after: 19,
      at: "fw",
      steps: [
        { t: "ホームゲートウェイに MSS の書き換えを入れ忘れていた。SYN は MSS 1460（IPv6 は 1440）のまま Web サーバーに届き、小さい SYN/ACK と ClientHello は普通に通る。", path: ["pc", "hgw", "onu", "ngn", "bng", "isprt", "fw", "web"], on: ["pc-syn", "pc-mss", "hgw-mss"] },
        { ip: 4, t: "サーバーが証明書を 1500 バイトの DF 付きパケットで送る。網終端装置は 1454 を超えるので PPPoE に包めずに捨て、ICMP の Fragmentation Needed（次の MTU 1454）を返すが、サイトのファイアウォールが ICMP を全部捨てる。", path: ["web", "fw", "isprt", "bng", "isprt", "fw"], pk: [
          { seg: ["web", "bng"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:80", sip: "192.0.2.80", dip: "203.0.113.5", ttl: "64", sport: "443", dport: "61001", "IP の全長": "1500", "DF": "1" },
          { seg: ["bng", "fw"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "198.51.100.2", dip: "192.0.2.80", ttl: "64", "ICMP": "タイプ 3・コード 4（次の MTU 1454）", note: "網終端装置が送り主のサーバーへ返す知らせ。ファイアウォールで捨てられ、サーバーには届かない。" },
        ], on: ["web-cert", "web-pmtud", "fw-icmp", "fw-fragneed", "hgw-1454"] },
        { ip: 6, t: "サーバーが証明書を 1500 バイトの IPv6 パケットで送る。IPv6 は途中で分割しないので、網終端装置は捨てて ICMPv6 の Packet Too Big（MTU 1454）を返すが、ファイアウォールが捨てる。", path: ["web", "fw", "isprt", "bng", "isprt", "fw"], on: ["web-cert", "web-pmtud", "fw-icmp", "fw-ptb", "hgw-1454"] },
        { t: "サーバーは小さくすべきだと知らないまま、同じ大きさで再送を繰り返す。ブラウザは読み込み中のまま止まり、しばらくして「接続がタイムアウトしました」と出る。ping や小さいページは通るので気づきにくい。", path: ["web", "pc"], on: ["web-retrans", "web-blackhole", "pc-tls"] },
      ],
      check: "ping -f -l 1426 192.0.2.80（Linux は ping -M do -s 1426）が通り 1427 で落ちるなら経路の MTU は 1454。ルーターで ip tcp adjust-mss 1414（IPv6 は 1394）を入れ、サイト側は ICMP のタイプ 3 コード 4 と ICMPv6 の Packet Too Big を通す。",
    },
    {
      id: "bng-congest", l: "夜だけ遅い（網終端装置の混雑）",
      after: 23,
      at: "bng",
      steps: [
        { t: "夜の9時ごろ、同じ網終端装置に入る利用者の通信が一斉に増え、装置の処理と出口が追いつかなくなる。待ちきれないパケットは捨てられる。", path: ["hgw", "onu", "ngn", "bng"], on: ["bng-congest", "bng-besteffort"] },
        { t: "TCP は ACK が返らないので再送し、送る量を絞る。ページの読み込みや動画が遅くなり、ping の往復時間も昼より大きくぶれる。IPv6 も PPPoE 方式なら同じ網終端装置の道を通るので逃げられない。", path: ["web", "fw", "isprt", "bng", "ngn", "onu", "hgw", "pc"], on: ["web-retrans", "hgw-tunnel"] },
        { t: "回線は光の1Gbps なのに、速度の測定では夜だけ数 Mbps しか出ない。昼や早朝に測ると速い。", path: ["pc"], on: ["pc-tls", "bng-ipoe"] },
      ],
      check: "時間帯を変えて速度と ping の往復時間を測り、夜だけ落ちるなら家の中ではなく網終端装置の混雑を疑う。プロバイダの IPoE（IPv6 と IPv4 over IPv6）に切り替えるか、プロバイダを変えて比べる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（WAN 側の PPPoE）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }, RFC(2516, "PPPoE")],
      fields: [
        ["宛先MACアドレス", 48, "PADI はブロードキャスト FF:FF:FF:FF:FF:FF。それ以降は網終端装置の 00:00:5E:00:53:10。"],
        ["送信元MACアドレス", 48, "ホームゲートウェイの WAN 側 00:00:5E:00:53:02。"],
        ["タイプ", 16, "PPPoE の発見段階は 0x8863、セッション段階は 0x8864。LAN 側の IPv4 は 0x0800、IPv6 は 0x86DD。"],
        ["データ", 0, "PPPoE のヘッダーと PPP の中身。上限 1500 バイト（その中の IP は 1492 まで）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    pppoe: {
      title: "PPPoE ヘッダー（＋PPP のプロトコル番号）", src: [RFC(2516, "PPPoE"), RFC(1661, "PPP"), FLETS],
      fields: [
        ["VER", 4, "版。1。"], ["TYPE", 4, "種類。1。"],
        ["CODE", 8, "PADI 0x09・PADO 0x07・PADR 0x19・PADS 0x65・PADT 0xA7。セッション段階は 0x00。"],
        ["SESSION_ID", 16, "セッション ID。発見段階の PADI〜PADR は 0x0000、PADS で決まる（例 0x1A2B）。"],
        ["LENGTH", 16, "PPPoE のペイロードの長さ（このヘッダー6バイトは含まない）。"],
        ["PPP のプロトコル", 16, "セッション段階のペイロードの先頭にある PPP の欄。IPv4 0x0021・IPv6 0x0057・LCP 0xC021・PAP 0xC023・CHAP 0xC223・IPCP 0x8021・IPv6CP 0x8057。ヘッダーと合わせて8バイト。"],
        ["タグ／PPP の中身", 0, "発見段階はタグ（Service-Name 0x0101・AC-Name 0x0102・Host-Uniq 0x0103・AC-Cookie 0x0104）。セッション段階は IP パケットや LCP など。"],
      ],
    },
    lcp: {
      title: "LCP パケット（IPCP・IPv6CP も同じ形）", src: [RFC(1661, "PPP"), RFC(1332, "IPCP"), RFC(1877, "IPCP の DNS のオプション"), RFC(5072, "IPv6 over PPP（IPv6CP）")],
      fields: [
        ["コード", 8, "1 Configure-Request・2 Configure-Ack・3 Configure-Nak・4 Configure-Reject・5 Terminate-Request・6 Terminate-Ack・9 Echo-Request・10 Echo-Reply。"],
        ["識別子", 8, "要求と応答を対応づける番号。"],
        ["長さ", 16, "コードからデータの終わりまでの長さ（バイト）。"],
        ["オプション／データ", 0, "タイプ・長さ・値の並び。LCP は 1 MRU（例 1454）・3 認証プロトコル（0xC223 と MD5 の 5）・5 マジックナンバー。IPCP は 3 IP-Address・129／131 DNS、IPv6CP は 1 Interface-Identifier。エコーではマジックナンバーが入る。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせた長さ。PPPoE の区間では 1454（または 1492）以下でないと通れない。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。DF が立っていると、大きすぎるパケットは捨てられて ICMP が返る。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。NGN の中は PPPoE に包まれているので減らない。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17、ICMP は 1。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは IPCP でもらった 203.0.113.5）。"], ["宛先IPアドレス", 32, "192.0.2.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "基本ヘッダー40バイトの後ろの長さ。全体で 1454 を超えると PPPoE の区間を通れない。"],
        ["次ヘッダー", 8, "TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1200:1::10（委任された /48 から作った家の LAN のアドレス）。"], ["宛先IPアドレス", 128, "2001:db8:80::80。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP"), RFC(879, "TCP の最大セグメントサイズ"), RFC(6691, "TCP のオプションと MSS")],
      fields: [
        ["送信元ポート", 16, "50000（IPv4 は NAPT のあと 61001）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。オプションがあると大きくなる。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN。MSS は SYN のときだけ入れる。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。MSS を書き換えたルーターは計算し直す。"], ["緊急ポインタ", 16, "ふだんは 0。"],
        ["オプション（MSS）", 0, "種類 2・長さ 4・値16ビット。PC は 1460（IPv6 は 1440）を入れ、ip tcp adjust-mss が 1414（IPv6 は 1394）に書き換える。"],
      ],
    },
  },
};
