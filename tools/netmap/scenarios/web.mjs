/*
  シナリオ1：PC のブラウザで https://www.example.jp/ を開く

  書き方（build.mjs が common/netmap/web.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp に準じた名前）を使う。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });

export default {
  id: "web",
  order: 1,
  title: "ブラウザで HTTPS の Web ページを開く",
  lead: "PC を LAN につないでから、https://www.example.jp/ のページが画面に出るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX と DNS）", place: "tokyo", line: 0 },
    { id: "dmz", label: "データセンターの DMZ", place: "tokyo", line: 1 },
    { id: "inner", label: "データセンターの内部LAN", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（クライアントは那覇、IX とデータセンターは東京・大手町あたり）。
     機器のまとまりは点の真上に置く。lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。プロバイダの回線が東京の IX まで行く道の例
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["isprt", "core"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(2131, "DHCP"), RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"),
    RFC(1034, "DNS の考え方"), RFC(1035, "DNS の仕組み"), RFC(3022, "NAPT"), RFC(9293, "TCP"),
    RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(8446, "TLS 1.3"),
    RFC(9110, "HTTP の意味"), RFC(9112, "HTTP/1.1"), RFC(6265, "Cookie"), RFC(6335, "ポート番号の割り当て"),
    RFC(4271, "BGP-4"), RFC(1191, "Path MTU Discovery"),
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（ブラウザ）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。Web ブラウザが HTTP のクライアントになり、OS がその下の TCP/IP の処理をする。",
      s: [RFC(9110, "HTTP の意味")],
      r: "このシナリオの出発点。LAN につないで設定をもらい、ブラウザに https://www.example.jp/ と入れる。",
      c: [
        {
          id: "pc-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4,
          r: "LAN につなぐと、まず DHCP で IP アドレスなどの設定をもらう。まだアドレスがないので送信元 0.0.0.0、宛先 255.255.255.255 のブロードキャストで探す。",
          rel: ["rt-dhcpd"],
          c: [
            {
              id: "pc-dora", l: "DORA", ly: "L7",
              r: "DISCOVER → OFFER → REQUEST → ACK の4回のやり取りで設定が決まる。",
              c: [
                { id: "pc-discover", l: "DHCPDISCOVER", ly: "L7", r: "「DHCP サーバーはいますか」とブロードキャストで送る。" },
                { id: "pc-offer", l: "DHCPOFFER", ly: "L7", r: "ルーターの DHCP サーバーが「192.168.1.10 をどうぞ」と候補を返す。" },
                { id: "pc-request", l: "DHCPREQUEST", ly: "L7", r: "「その 192.168.1.10 を使います」と申し込む。" },
                { id: "pc-dhcpack", l: "DHCPACK", ly: "L7", r: "サーバーが確定を返し、ここから IP アドレスを使える。" },
              ],
            },
            { id: "pc-dhcpport", l: "DHCP のポート", ly: "L4", v: "UDP 68 → 67", r: "クライアントは UDP 68 番、サーバーは UDP 67 番を使う。" },
            {
              id: "pc-lease", l: "リース期間", t: false, ly: "L7", v: "例：24時間",
              d: "DHCP で借りた IP アドレスを使ってよい期間。期限の半分を過ぎるとクライアントは延長を申し込む。",
              s: [RFC(2131, "DHCP")],
              r: "アドレスは借り物なので、使い続けるには期限内に延長を申し込む。",
            },
          ],
        },
        {
          id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6,
          r: "IPv6 では、ルーターが配る RA のプレフィックスと自分のインタフェース ID を組み合わせて、自分でアドレスを作る。",
          rel: ["rt-ra"],
          c: [
            {
              id: "pc-rs", l: "RS（ルーター要請）", t: false, ly: "L3",
              d: "IPv6 の端末が「ルーターはいますか」と RA を求める ICMPv6 のメッセージ。宛先は全ルーター宛てのマルチキャスト ff02::2。",
              s: [RFC(4861, "IPv6 の近隣探索")],
              r: "つないだ直後、RA を待たずに早く設定するために送る。",
            },
            { id: "pc-ifid", l: "インタフェース ID", t: "サブネットプレフィックスとインタフェース ID", ly: "L3", v: "::10（下位64ビット）", r: "アドレスの下位64ビット。上位64ビットは RA のプレフィックスを使う。" },
            {
              id: "pc-dad", l: "重複アドレス検出（DAD）", t: false, ly: "L3",
              d: "作った IPv6 アドレスを使い始める前に、同じアドレスの端末がいないかを近隣要請で確かめる手順。",
              s: [RFC(4862, "SLAAC")],
              r: "自分で作ったアドレスなので、使う前にほかと重なっていないか確かめる。",
            },
          ],
        },
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(2131, "DHCP")],
          r: "DHCP（IPv6 では RA）でもらった値。この4つがそろって初めて外と通信できる。",
          c: [
            {
              id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1::10",
              r: "この PC の住所。送るパケットの送信元に入る。",
              c: [
                { id: "pc-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "192.168.0.0/16 の範囲", r: "家の中だけで使えるアドレス。インターネットへ出るときはルーターがグローバル IP アドレスに置き換える（NAPT）。", rel: ["rt-napt"] },
                { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::10", r: "IPv6 では PC 自身がインターネットで通じるアドレスを持つので、NAPT はいらない。" },
                { id: "pc-lla", l: "リンクローカルアドレス", ly: "L3", ip: 6, v: "fe80::10", r: "同じ LAN の中だけで使うアドレス。RA や近隣探索はこれでやり取りする。" },
              ],
            },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "192.168.1.0〜192.168.1.255 が同じネットワークだと分かる。宛先がこの外ならデフォルトゲートウェイへ送る。" },
            { id: "pc-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "上位64ビットが同じなら同じネットワーク。IPv6 の LAN は /64 が基本。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "宛先が自分のネットワークの外のとき、パケットを渡す出口。ここではブロードバンドルーター。", rel: ["rt-gw"] },
            {
              id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1::1",
              r: "名前を問い合わせる先。家庭ではルーターが DNS の問い合わせを中継することが多い。", rel: ["rt-dnsfwd"],
            },
          ],
        },
        {
          id: "pc-stub", l: "スタブリゾルバー", ly: "L7",
          r: "ブラウザから頼まれて www.example.jp の IP アドレスを調べる、OS の中の DNS の部品。答えは自分では探さず、DNS サーバーに丸ごと頼む（再帰問い合わせ）。",
          rel: ["rt-dnsfwd", "res-recursive"],
          c: [
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "www.example.jp.", r: "調べる名前。ホスト名 www とドメイン名 example.jp を合わせた完全な名前。" },
            { id: "pc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "www.example.jp → 192.0.2.80", r: "IPv4 アドレスを知りたいので A レコードを問い合わせる。", rel: ["auth-a"] },
            { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "www.example.jp → 2001:db8:80::80", r: "IPv6 アドレスを知りたいので AAAA レコードを問い合わせる。", rel: ["auth-aaaa"] },
            { id: "pc-dnsport", l: "DNS のポート", ly: "L4", v: "UDP 53", r: "ふつうの問い合わせは UDP 53 番。答えが大きいときは TCP 53 番を使う。" },
            {
              id: "pc-dnscache", l: "DNS キャッシュ", ly: "L7",
              r: "OS やブラウザは一度調べた答えを TTL の間だけ覚えておく。覚えていれば問い合わせ自体を省く。",
              c: [{ id: "pc-ttl", l: "TTL（DNS）", ly: "L7", v: "例：300秒", r: "答えを覚えておいてよい秒数。権威 DNS サーバーが決める。", rel: ["auth-ttl"] }],
            },
          ],
        },
        {
          id: "pc-arp", l: "ARP", ly: "L2", ip: 4,
          r: "宛先はネットワークの外なので、実際にはデフォルトゲートウェイ 192.168.1.1 にフレームを渡す。その MAC アドレスを ARP で調べる。",
          rel: ["sw-table", "rt-gw"],
          c: [
            {
              id: "pc-arpreq", l: "ARPリクエスト", t: false, ly: "L2", v: "192.168.1.1 の MAC は？",
              d: "IP アドレスに対応する MAC アドレスを尋ねるメッセージ。宛先 MAC をブロードキャスト（FF:FF:FF:FF:FF:FF）にして LAN の全員に送る。",
              s: [RFC(826, "ARP")],
              r: "LAN の全員に「192.168.1.1 の人は MAC を教えて」と聞く。",
              c: [{ id: "pc-bcast", l: "ブロードキャストアドレス", ly: "L2", v: "FF:FF:FF:FF:FF:FF", r: "LAN の全員に届く宛先。ルーターは越えない。" }],
            },
            {
              id: "pc-arprep", l: "ARPリプライ", t: false, ly: "L2", v: "00:00:5E:00:53:01",
              d: "ARP リクエストで聞かれた本人が、自分の MAC アドレスを返すメッセージ。返事は尋ねた端末だけに送る（ユニキャスト）。",
              s: [RFC(826, "ARP")],
              r: "ルーターが自分の MAC アドレスを PC にだけ返す。",
            },
            { id: "pc-arpcache", l: "ARP キャッシュ", ly: "L2", v: "192.168.1.1 → 00:00:5E:00:53:01", r: "調べた対応を覚えておき、次からは ARP を省く。" },
          ],
        },
        {
          id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6,
          r: "IPv6 には ARP がなく、ICMPv6 の近隣探索で相手の MAC アドレスを調べる。",
          rel: ["rt-ra"],
          c: [
            {
              id: "pc-ns", l: "近隣要請（NS）", t: false, ly: "L3", v: "fe80::1 の MAC は？",
              d: "IPv6 アドレスに対応する MAC アドレスを尋ねる ICMPv6 のメッセージ。全員宛てではなく、要請ノードマルチキャストアドレスに送る。",
              s: [RFC(4861, "IPv6 の近隣探索")],
              r: "ルーター fe80::1 の MAC アドレスを尋ねる。ブロードキャストではなくマルチキャストなので、関係のない端末を起こさない。",
            },
            {
              id: "pc-na", l: "近隣広告（NA）", t: false, ly: "L3", v: "00:00:5E:00:53:01",
              d: "近隣要請への答えとして、自分の MAC アドレスを知らせる ICMPv6 のメッセージ。",
              s: [RFC(4861, "IPv6 の近隣探索")],
              r: "ルーターが MAC アドレスを返す。",
            },
            { id: "pc-icmpv6", l: "ICMPv6", ly: "L3", r: "RA・RS・NS・NA はすべて ICMPv6 のメッセージ。IPv6 では止めてはいけない通信になる。" },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "Web の通信は TCP の上で行う。まず相手（ロードバランサー）と接続を作る。",
          rel: ["lb-vip"],
          c: [
            {
              id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4",
              r: "SYN → SYN/ACK → ACK の3回で接続ができる。この間はまだ HTTP の中身は流れない。",
              c: [
                { id: "pc-syn", l: "SYN", t: "SYN", ly: "L4", d: "TCP の接続を始めたいときに立てる印（フラグ）。最初のシーケンス番号を相手に知らせる。", s: [RFC(9293, "TCP")], r: "PC が「つなぎたい」と送る最初のセグメント。" },
                { id: "pc-ack", l: "ACK", ly: "L4", r: "受け取ったことを知らせる印。SYN/ACK に ACK を返すと接続ができる。" },
                { id: "pc-seq", l: "シーケンス番号", t: "シーケンス番号", ly: "L4", d: "送るデータの1バイトごとに付く通し番号。受け手はこれで順番を並べ直し、抜けを見つける。", s: [RFC(9293, "TCP")], r: "受け手が順番どおりに並べ、欠けたら再送を頼めるようにする。" },
              ],
            },
            {
              id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443",
              r: "どのアプリ宛てかを表す番号。HTTPS の宛先は 443 番、PC 側は空いている番号を使う。",
              c: [
                { id: "pc-wellknown", l: "ウェルノウンポート", t: "ウェルノウンポート", ly: "L4", v: "443（HTTPS）", d: "0〜1023 番のポート。よく使うサービスに決まった番号が割り当てられている。", s: [RFC(6335, "ポート番号の割り当て")], r: "サーバー側の 443 番は HTTPS の決まった番号。" },
                { id: "pc-ephemeral", l: "動的ポート", t: false, ly: "L4", v: "49152〜65535", d: "クライアントが通信のたびに一時的に使うポート番号の範囲。エフェメラルポートともいう。", s: [RFC(6335, "ポート番号の割り当て")], r: "PC 側の 50000 番はこの範囲から OS が選んだもの。" },
              ],
            },
            {
              id: "pc-tcpseg", l: "TCPセグメント", t: false, ly: "L4",
              d: "TCP が送るデータの1かたまり。TCP ヘッダーの後ろに上の層のデータが続く。",
              s: [RFC(9293, "TCP")],
              r: "HTTP のデータは TCP セグメントに入れて送る。",
              c: [
                { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "下の図で、どこにどの値が入るかを確かめる。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
                { id: "pc-window", l: "ウィンドウ制御", ly: "L4", r: "相手の ACK を待たずに、受け手が知らせた量までまとめて送る。" },
                { id: "pc-mss", l: "MSS", ly: "L4", v: "1460バイト（MTU 1500 のとき）", r: "1つのセグメントに入れるデータの上限。接続のときに SYN で知らせ合う。" },
              ],
            },
            {
              id: "pc-udphdr", l: "UDPヘッダー", t: false, ly: "L4",
              d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけで、順番の管理や再送はしない。",
              s: [RFC(768, "UDP")],
              r: "DNS と DHCP は UDP を使う。中身が小さく1往復で済むので、接続を作らない UDP が向く。",
              c: [{ id: "hdr-udp", hdr: "udp" }],
            },
          ],
        },
        {
          id: "pc-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
          r: "TCP の接続の上で、暗号化の約束を決める。1往復で鍵が決まり、そのあとの HTTP はすべて暗号化される。",
          rel: ["lb-tls"],
          c: [
            {
              id: "pc-hello", l: "ClientHello", t: false, ly: "TLS",
              d: "TLS の最初のメッセージ。使える暗号の組み合わせ、鍵を作るための値（key_share）、接続したいサーバー名（SNI）などを送る。",
              s: [RFC(8446, "TLS 1.3")],
              r: "PC が「この暗号が使えます。鍵の材料はこれです」と送る。",
              c: [
                { id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "www.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "同じ IP アドレスで複数のサイトを動かしていても、ロードバランサーが www.example.jp の証明書を選べる。" },
                { id: "pc-ecdhe", l: "ECDH", ly: "TLS", r: "PC とサーバーが公開値を交換し、それぞれが同じ鍵を計算する。鍵そのものはネットに流れない。" },
              ],
            },
            {
              id: "pc-certverify", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS",
              r: "届いた証明書が www.example.jp のもので、信頼できる認証局が署名しているかを確かめる。",
              c: [
                { id: "pc-rootcert", l: "ルート証明書", ly: "TLS", r: "OS やブラウザに最初から入っている、信頼の出発点。ここから証明書の署名をたどる。" },
                { id: "pc-sig", l: "デジタル署名", ly: "TLS", r: "認証局の署名が正しければ、証明書の中身は書き換えられていない。" },
              ],
            },
            { id: "pc-symkey", l: "共通鍵暗号方式", ly: "TLS", v: "例：AES-GCM", r: "鍵が決まったあとのデータは、速い共通鍵暗号で暗号化する。" },
          ],
        },
        {
          id: "pc-http", l: "HTTPリクエスト", t: false, ly: "L7",
          d: "クライアントがサーバーに「このページをください」と頼むメッセージ。1行目にメソッドとパス、続いてヘッダーを書く。",
          s: [RFC(9110, "HTTP の意味"), RFC(9112, "HTTP/1.1")],
          r: "暗号化された TLS の中で、ブラウザが GET / HTTP/1.1 を送る。",
          rel: ["web-res"],
          c: [
            { id: "pc-get", l: "GET", ly: "L7", v: "GET / HTTP/1.1", r: "ページを取得するメソッド。" },
            { id: "pc-host", l: "Hostヘッダー", t: false, ly: "L7", v: "Host: www.example.jp", d: "HTTP/1.1 で必ず付けるヘッダー。どのサイト宛ての要求かをサーバーに伝える。", s: [RFC(9112, "HTTP/1.1")], r: "1台のサーバーで複数のサイトを動かしていても、どのサイト宛てかが分かる。" },
            { id: "pc-cookie", l: "Cookie", t: false, ly: "L7", v: "Cookie: sid=…", d: "サーバーが Set-Cookie で渡した値を、ブラウザが次の要求から付けて送る仕組み。ログイン状態などを保つのに使う。", s: [RFC(6265, "Cookie")], r: "2回目以降の要求で、前にもらったセッション ID を付けて送る。", rel: ["web-setcookie", "ap-sid"] },
          ],
        },
        {
          id: "pc-encap", l: "カプセル化", t: "カプセル化", ly: "L2",
          d: "上の層のデータに、層ごとのヘッダーを外側へ順に付けていくこと。受け手は外側から順に外す。",
          s: [RFC(791, "IPv4")],
          r: "HTTP → TLS → TCP → IP → Ethernet の順に包んで LAN に送り出す。",
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", ly: "L2", r: "LAN を流れる単位。宛先 MAC はデフォルトゲートウェイ（ルーター）の MAC になる。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 192.168.1.10、宛先 192.0.2.80 が入る。途中で変わらない（NAPT を除く）。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:1::10、宛先 2001:db8:80::80 が入り、端から端まで変わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "pc-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "1回のフレームで送れる中身の大きさの上限。Ethernet は 1500 バイト。" },
          ],
        },
      ],
    },
    {
      id: "sw", l: "L2スイッチ", zone: "home", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "PC とルーターの間でフレームを中継する。家庭ではルーターに内蔵されていることが多い。",
      c: [
        {
          id: "sw-table", l: "MACアドレステーブル", t: "MAC アドレステーブル", ly: "L2",
          r: "どのポートの先にどの MAC アドレスがいるかを覚え、宛先 MAC のポートだけにフレームを出す。",
          c: [
            { id: "sw-learn", l: "MACアドレスの学習", t: "MAC アドレスの学習", ly: "L2", r: "PC から届いたフレームで「00:00:5E:00:53:0A はポート1の先」と覚える。" },
            { id: "sw-flood", l: "フラッディング", t: "フラッディング", ly: "L2", d: "宛先 MAC アドレスが表にないときや、ブロードキャストのときに、受け取ったポート以外の全ポートへフレームを出すこと。", s: [{ label: "IEEE 802.1 作業部会（ブリッジ）", href: "https://www.ieee802.org/1/" }], r: "ARP リクエストや DHCPDISCOVER のブロードキャストは全ポートに出す。" },
          ],
        },
        { id: "sw-bdomain", l: "ブロードキャストドメイン", ly: "L2", r: "ブロードキャストが届く範囲。ルーターで区切られるので、ARP や DHCP の探索は家の外へ出ない。" },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 2, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・DNS の中継・PPPoE の接続などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。PC のデフォルトゲートウェイで、外へ出るパケットの送信元を書き換える。",
      c: [
        {
          id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1",
          r: "PC から見た出口。受け取ったパケットを、ルーティングテーブルに従って次のルーターへ送る。",
          c: [
            { id: "rt-rtable", l: "ルーティングテーブル", t: "ルーティングテーブル", ly: "L3", d: "宛先のネットワークごとに、次にどのルーターへ送るかを書いた表。", s: [RFC(791, "IPv4")], r: "192.168.1.0/24 は LAN へ、それ以外はプロバイダへ送る。", c: [{ id: "rt-default", l: "デフォルトルート", t: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → ISP", v6: "::/0 → ISP", d: "表のどの経路にも当てはまらない宛先を送る先。0.0.0.0/0（IPv6 は ::/0）と書く。", s: [RFC(791, "IPv4")], r: "インターネットのどこ宛てでも、まずプロバイダへ送る。" }] },
            { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを1台通るごとに1減らす。0 になったら捨てて、ループし続けるのを防ぐ（IPv6 ではホップリミット）。" },
          ],
        },
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "外へ出るとき送信元を 192.168.1.10:50000 から 203.0.113.5:61001 に書き換え、対応を表に覚える。返事が来たら逆に戻す。",
          rel: ["pc-private"],
          c: [
            { id: "rt-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダから1つだけもらう、インターネットで通じるアドレス。家の全部の端末がこれを共有する。" },
            { id: "rt-nat-table", l: "変換表", t: false, ly: "L4", v: "192.168.1.10:50000 ⇔ 203.0.113.5:61001", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。", s: [RFC(3022, "NAPT")], r: "返事の宛先 203.0.113.5:61001 を見て、PC の 192.168.1.10:50000 に戻す。" },
          ],
        },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.1.2〜100", r: "PC に IP アドレス・サブネットマスク・デフォルトゲートウェイ・DNS サーバーを配る。", rel: ["pc-dhcp"] },
        {
          id: "rt-ra", l: "RA（ルーター広告）", t: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64",
          d: "IPv6 のルーターが、LAN のプレフィックスや自分がデフォルトゲートウェイであることを知らせる ICMPv6 のメッセージ。",
          s: [RFC(4861, "IPv6 の近隣探索")],
          r: "PC はこのプレフィックスで自分のアドレスを作り、送り主のルーターをデフォルトゲートウェイにする。",
          rel: ["pc-slaac"],
        },
        {
          id: "rt-dnsfwd", l: "DNSの中継", full: "DNS フォワーダー（DNS の中継）", t: false, ly: "L7",
          d: "端末から受けた DNS の問い合わせを、プロバイダのフルサービスリゾルバーへそのまま取り次ぐ機能。DNS プロキシともいう。",
          s: [RFC(1034, "DNS の考え方")],
          r: "PC の問い合わせを受けて、プロバイダのフルサービスリゾルバーへ取り次ぐ。",
          rel: ["res-recursive"],
        },
        { id: "rt-pppoe", l: "PPPoE", ly: "L2", v: "MTU 1492", r: "プロバイダとの接続方式の1つ。PPPoE のヘッダーの分だけ MTU が小さくなる。", rel: ["core-pmtud"] },
      ],
    },

    /* ---------------- ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家のルーターから届いたパケットを、インターネットの別のネットワークへ送り出す。",
      c: [
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.5", v6: "2001:db8:1::/64", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "IPv4 は1つのアドレス、IPv6 は家の LAN 全体のプレフィックスをもらう。" },
        { id: "isp-edge", l: "エッジルーター", ly: "L3", r: "契約者の回線を収容し、プロバイダの中のネットワークへつなぐ。" },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（キャッシュ DNS サーバー）", zone: "isp", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "プロバイダの DNS サーバー。頼まれた名前の答えを、ルートから順にたどって探してくる。",
      c: [
        { id: "res-recursive", l: "再帰問い合わせ", t: "再帰問い合わせ", ly: "L7", d: "「最終的な答えを返して」と頼む問い合わせ。頼まれた側が代わりに探し回る。スタブリゾルバーはこの形で頼む。", s: [RFC(1034, "DNS の考え方")], r: "家から「www.example.jp の答えをください」と丸ごと頼まれる。", rel: ["pc-stub"] },
        {
          id: "res-iterative", l: "反復問い合わせ", t: "反復問い合わせ", ly: "L7",
          d: "問い合わせた相手が知っている範囲（次に聞くべきサーバー）だけを答えてもらい、自分で順にたどっていく問い合わせ。",
          s: [RFC(1034, "DNS の考え方")],
          r: "ルート → .jp → example.jp と、教えられた次のサーバーへ自分で聞きに行く。",
          rel: ["root-ns", "tld-ns", "auth-a"],
          c: [{ id: "res-hint", l: "ルートヒント", t: false, ly: "L7", d: "ルートサーバーの名前と IP アドレスの一覧。フルサービスリゾルバーは、たどり始める最初の相手をここで知る。", s: [RFC(1034, "DNS の考え方")], r: "最初にどのルートサーバーへ聞くかを、この一覧で知る。" }],
        },
        { id: "res-cache", l: "DNS キャッシュ", ly: "L7", r: "答えを TTL の間覚えておき、同じ名前を聞かれたらすぐ返す。" },
        { id: "res-dnssec", l: "DNSSEC", ly: "L7", r: "答えに付いた署名を確かめ、途中で書き換えられた偽の答えを見抜く。" },
        { id: "res-open", l: "オープンリゾルバー", ly: "L7", r: "誰の問い合わせにも答える状態のこと。DNS 増幅攻撃の踏み台になるので、プロバイダは契約者だけに答える。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダやデータセンターのネットワーク（AS）どうしをつなぎ、BGP で経路を交換する。",
      c: [
        {
          id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3",
          d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。",
          s: [RFC(4271, "BGP-4")],
          r: "プロバイダもデータセンターもそれぞれ1つの AS。パケットは AS をいくつかまたいで届く。",
          c: [{ id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "プロバイダとデータセンターの AS は IX などでつながっている。" }],
        },
        { id: "core-hop", l: "ホップ", t: false, ly: "L3", d: "パケットがルーターを1台通ること。経路の長さを通るルーターの台数で数える。", s: [RFC(791, "IPv4")], r: "1ホップごとに TTL（ホップリミット）が1減る。" },
        {
          id: "core-pmtud", l: "Path MTU Discovery", ly: "L3",
          r: "途中に MTU の小さい区間（PPPoE など）があると、大きすぎるパケットは通れない。経路全体で通せる大きさを探して合わせる。",
          c: [
            { id: "core-fragneed", l: "Fragmentation Needed and DF Set", ly: "L3", ip: 4, r: "DF ビット付きで大きすぎるパケットを受けたルーターが、捨てたうえで「小さくして」と返す ICMP。" },
            { id: "core-frag", l: "フラグメント", ly: "L3", r: "IPv4 では途中のルーターがパケットを分割できるが、IPv6 では途中で分割しない（送り元だけが分ける）。" },
          ],
        },
      ],
    },
    {
      id: "root", l: "ルートDNS", full: "ルートサーバー", zone: "net", col: 1, row: 0, icon: "binary-tree-2", t: false,
      d: "DNS の木構造のいちばん上（ルート）を受け持つ権威 DNS サーバー。a〜m の13の名前で運用され、それぞれ世界中に多数の拠点がある。",
      s: [{ label: "JPRS「DNS の仕組みと運用」（資料 006）", href: "https://jprs.jp/related-info/guide/006.pdf" }],
      r: "「.jp のことは .jp の DNS サーバーに聞いて」と、次に聞く先だけを教える。",
      c: [{ id: "root-ns", l: "NSレコード", t: "NS レコード", ly: "L7", v: "jp. → a.dns.jp ほか", r: ".jp を受け持つサーバーの名前を返す。" }],
    },
    {
      id: "tld", l: "TLD DNS", full: "TLD の DNS サーバー（.jp）", zone: "net", col: 2, row: 0, icon: "binary-tree-2", t: false,
      d: "jp・com などのトップレベルドメイン（TLD）を受け持つ権威 DNS サーバー。.jp は JPRS が運用している。",
      s: [{ label: "JPRS「DNS の仕組みと運用」（資料 006）", href: "https://jprs.jp/related-info/guide/006.pdf" }],
      r: "「example.jp のことは example.jp の DNS サーバーに聞いて」と教える。",
      c: [{ id: "tld-ns", l: "NSレコード", full: "NS レコード（.jp）", t: "NS レコード", ly: "L7", v: "example.jp. → ns1.example.jp", r: "example.jp を受け持つサーバーの名前を返す。" }],
    },
    {
      id: "auth", l: "権威DNS", full: "権威 DNS サーバー（example.jp）", zone: "net", col: 3, row: 0, icon: "address-book", t: "権威 DNS サーバー",
      r: "example.jp の情報を持つ本人。www.example.jp の IP アドレスの正式な答えを返す。",
      c: [
        {
          id: "auth-zone", l: "ゾーンファイル", t: false, ly: "L7",
          d: "権威 DNS サーバーが受け持つドメインのレコードを書き並べたもの。",
          s: [RFC(1035, "DNS の仕組み")],
          r: "example.jp の名前と IP アドレスの対応がここに書いてある。",
          c: [
            { id: "auth-a", l: "Aレコード", full: "A レコード（www）", ly: "L7", ip: 4, v: "www.example.jp. IN A 192.0.2.80", r: "答えの IPv4 アドレス。データセンターのロードバランサーの仮想 IP アドレス。", rel: ["lb-vip"] },
            { id: "auth-aaaa", l: "AAAAレコード", full: "AAAA レコード（www）", ly: "L7", ip: 6, v: "www.example.jp. IN AAAA 2001:db8:80::80", r: "答えの IPv6 アドレス。", rel: ["lb-vip"] },
            { id: "auth-cname", l: "CNAMEレコード", ly: "L7", v: "img.example.jp. → CDN の名前", r: "画像用の名前を CDN の名前に付け替え、CDN へ案内する。", rel: ["cdn-edge"] },
            { id: "auth-ttl", l: "TTL（DNS）", full: "TTL（権威側で決める）", ly: "L7", v: "300", r: "答えを覚えておいてよい秒数。短いほど変更がすぐ伝わるが、問い合わせが増える。" },
          ],
        },
      ],
    },
    {
      id: "cdn", l: "CDN", full: "CDN のエッジサーバー", zone: "net", col: 1, row: 1, icon: "cloud", t: "CDN",
      r: "画像などの変わらないファイルを、利用者の近くのサーバーから配る。このシナリオでは HTML 以外の画像を受け持つ。",
      c: [
        { id: "cdn-edge", l: "エッジサーバー", t: false, ly: "L7", d: "CDN が利用者の近くに置く配信用のサーバー。オリジンサーバーのファイルの写し（キャッシュ）を配る。", s: [{ label: "AWS「Amazon CloudFront とは何ですか?」", href: "https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/Introduction.html" }], r: "PC に近い場所から画像を返すので、遠いデータセンターまで行かずに済む。" },
        { id: "cdn-origin", l: "オリジンサーバー", t: false, ly: "L7", d: "CDN が配るファイルの元を持つサーバー。エッジにキャッシュがないときだけ取りに行く。", s: [{ label: "AWS「Amazon CloudFront とは何ですか?」", href: "https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/Introduction.html" }], r: "このシナリオでは、データセンターの Web サーバーが元になる。", rel: ["web-static"] },
      ],
    },

    /* ---------------- DMZ ---------------- */
    {
      id: "fw", l: "FW", full: "ファイアウォール", zone: "dmz", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "データセンターの入口。許可した通信（宛先 192.0.2.80 の TCP 443 番など）だけを通す。",
      c: [
        {
          id: "fw-filter", l: "パケットフィルタリング", ly: "L4",
          r: "送信元・宛先の IP アドレスとポート番号を見て、ルールに合う通信だけを通す。",
          c: [
            { id: "fw-rule", l: "許可ルール", t: false, ly: "L4", v: "any → 192.0.2.80 TCP 443 許可", d: "通してよい通信を、送信元・宛先・プロトコル・ポート番号の組で書いた規則。上から順に当てはめる。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "HTTPS で Web を見る通信だけを入れる。" },
            { id: "fw-deny", l: "暗黙の拒否", t: false, ly: "L4", d: "どのルールにも当てはまらない通信をすべて捨てる、最後の決まり。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "許可していない通信（データベースへの直接の接続など）は全部落とす。" },
          ],
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "行きの通信を覚えておき、その返事だけを自動で通す。戻りのルールを別に書かなくてよい。" },
        { id: "fw-dmz", l: "DMZ", ly: "L3", r: "インターネットからも内部 LAN からも区切った区画。公開する Web の機器はここに置く。" },
      ],
    },
    {
      id: "ips", l: "IPS", zone: "dmz", col: 1, row: 1, icon: "radar-2", t: "IPS",
      r: "通り道に入って流れるパケットを調べ、攻撃のパターンに合うものをその場で止める。",
      c: [
        { id: "ips-vs-ids", l: "IPS と IDS", ly: "L7", r: "IPS は通り道に入って止める。IDS は写しを見て知らせるだけで、止めない。" },
        { id: "ips-sig", l: "シグネチャ型", t: "シグネチャ型", ly: "L7", d: "知られている攻撃のパターン（シグネチャ）と照らし合わせて見つける方式。未知の攻撃は見つけにくい。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "攻撃のパターン集と見比べる。" },
        { id: "ips-anomaly", l: "アノマリ型", t: "アノマリ型", ly: "L7", d: "ふだんの通信の様子から外れたものを異常として見つける方式。未知の攻撃も見つけられるが、誤検知が増えやすい。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "いつもと違う量や形の通信を怪しむ。" },
        { id: "ips-tls", l: "暗号化された中身", t: false, ly: "TLS", d: "TLS で暗号化された通信は、途中の機器からは IP・TCP のヘッダーしか読めない。中身を調べるには、どこかで TLS を終端（復号）する必要がある。", s: [RFC(8446, "TLS 1.3")], r: "ここではまだ TLS の中なので、HTTP の中身までは見えない。中身はロードバランサーで復号したあと WAF が調べる。", rel: ["lb-tls", "waf-inspect"] },
      ],
    },
    {
      id: "lb", l: "LB", full: "ロードバランサー", zone: "dmz", col: 2, row: 1, icon: "arrows-split-2", t: "ロードバランサ",
      r: "TCP と TLS の相手役。暗号を解いてから、複数ある Web サーバーの1台に要求を振り分ける。",
      c: [
        { id: "lb-vip", l: "仮想IPアドレス", full: "仮想 IP アドレス（VIP）", t: false, ly: "L3", v4: "192.0.2.80", v6: "2001:db8:80::80", d: "複数のサーバーの代表として外に見せる1つの IP アドレス。DNS はこのアドレスを答える。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "PC から見た通信相手はこのアドレス。裏に何台サーバーがあるかは見えない。" },
        {
          id: "lb-tls", l: "TLS の終端", t: false, ly: "TLS",
          d: "クライアントとの TLS を、サーバーより手前の機器（ロードバランサーなど）で終わらせて復号すること。暗号の計算をまとめて引き受けるので、SSL アクセラレーターとも呼ぶ。後ろの機器は復号された中身を検査できる。",
          s: [RFC(8446, "TLS 1.3"), { label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "サーバー証明書と秘密鍵をここに置き、TLS をここで終わらせて復号する。Web サーバーの暗号の負担を減らせる（SSL アクセラレーター）。",
          rel: ["pc-tls", "ips-tls"],
          c: [{ id: "lb-cert", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：www.example.jp", r: "www.example.jp の持ち主であることを示す証明書。ClientHello の SNI を見て選ぶ。" }],
        },
        {
          id: "lb-balance", l: "負荷分散", t: false, ly: "L7",
          d: "要求を複数のサーバーに分けて渡し、1台に負担が集中しないようにすること。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "2台の Web サーバーに、順番などのルールで要求を割り振る。",
          c: [
            { id: "lb-rr", l: "ラウンドロビン", tc: ["ccna"], ly: "L7", r: "1台目、2台目、1台目…と順番に渡す。" },
            { id: "lb-sticky", l: "スティッキーセッション", ly: "L7", r: "同じ利用者の要求は同じサーバーへ渡し、ログイン状態を保つ。Cookie などで見分ける。" },
          ],
        },
        { id: "lb-health", l: "ヘルスチェック", t: false, ly: "L7", d: "振り分け先のサーバーが動いているかを定期的に確かめること。応答しないサーバーには振り分けない。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "止まった Web サーバーへは要求を渡さない。" },
        { id: "lb-rproxy", l: "リバースプロキシ", ly: "L7", r: "利用者の代わりにサーバーへ取り次ぐ役。Web サーバーは直接インターネットにさらされない。" },
      ],
    },
    {
      id: "waf", l: "WAF", zone: "dmz", col: 3, row: 1, icon: "shield-check", t: "WAF",
      r: "復号された HTTP の中身を読み、Web アプリへの攻撃を止める。",
      c: [
        {
          id: "waf-inspect", l: "HTTPの中身の検査", t: false, ly: "L7",
          d: "URL・ヘッダー・送られた値など、HTTP の中身を調べて攻撃の形を見つけること。ファイアウォールや IPS より上の層を見る。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "TLS が解かれたあとの GET の中身や送信フォームの値を調べる。",
          c: [
            { id: "waf-sqli", l: "SQL インジェクション", ly: "L7", r: "入力欄に SQL の断片を入れて DB を操作する攻撃。WAF で止め、AP サーバーでもプレースホルダで防ぐ。", rel: ["ap-prepared"] },
            { id: "waf-xss", l: "クロスサイトスクリプティング", t: "クロスサイトスクリプティング", ly: "L7", d: "利用者の入力をそのままページに出すことで、ほかの利用者のブラウザで悪意のスクリプトを動かされる攻撃。XSS ともいう。", s: [{ label: "IPA「安全なウェブサイトの作り方」", href: "https://www.ipa.go.jp/security/vuln/websecurity/about.html" }], r: "スクリプトを含む入力を見つけて止める。" },
          ],
        },
      ],
    },
    {
      id: "web", l: "Web", full: "Web サーバー", zone: "dmz", col: 4, row: 1, icon: "server", t: false,
      v4: "172.16.1.11", v6: "2001:db8:80:1::11",
      d: "HTTP の要求を受けて、ページを返すサーバー。決まったファイルは自分で返し、利用者ごとに変わる部分はアプリケーションサーバーに作らせる。",
      s: [RFC(9110, "HTTP の意味")],
      r: "HTML の骨組みを返す。ログインした人の名前など、毎回変わる部分は AP サーバーに頼む。",
      c: [
        {
          id: "web-res", l: "HTTPレスポンス", t: false, ly: "L7",
          d: "サーバーが要求に答えるメッセージ。1行目にステータスコード、続いてヘッダー、空行のあとに本文が来る。",
          s: [RFC(9110, "HTTP の意味"), RFC(9112, "HTTP/1.1")],
          r: "HTTP/1.1 200 OK と HTML を返す。",
          rel: ["pc-http"],
          c: [
            { id: "web-status", l: "ステータスコード", ly: "L7", v: "200 OK", r: "要求の結果を表す3けたの番号。200 は成功、404 は見つからない、500 はサーバーのエラー。" },
            { id: "web-ctype", l: "Content-Type と Accept", ly: "L7", v: "Content-Type: text/html; charset=utf-8", r: "本文が何のデータかを伝える。ブラウザはこれを見て HTML として表示する。" },
            { id: "web-setcookie", l: "Set-Cookie", t: false, ly: "L7", v: "Set-Cookie: sid=…; Secure; HttpOnly", d: "サーバーがブラウザに Cookie を保存させるヘッダー。Secure は HTTPS のときだけ送る、HttpOnly はスクリプトから読ませない印。", s: [RFC(6265, "Cookie")], r: "AP サーバーが作ったセッション ID をブラウザに預ける。", rel: ["pc-cookie", "ap-sid"] },
            { id: "web-keepalive", l: "持続的接続", t: false, ly: "L4", d: "1つの TCP 接続で複数の要求と応答をやり取りすること。HTTP/1.1 ではこれがふつうで、接続を作り直す手間を省ける。", s: [RFC(9112, "HTTP/1.1")], r: "画像や CSS の要求も同じ接続で続けて送れる。" },
          ],
        },
        { id: "web-static", l: "静的コンテンツ", t: false, ly: "L7", d: "誰がいつ見ても同じ中身のファイル（画像・CSS・JavaScript など）。", s: [RFC(9110, "HTTP の意味")], r: "Web サーバーが自分で返す。画像は CDN が写しを持って配る。", rel: ["cdn-origin"] },
        { id: "web-3tier", l: "3層構成", t: "3層クライアントサーバシステム", ly: "L7", r: "Web（見せる）・AP（処理する）・DB（ためる）に分ける。DMZ に置くのは Web だけで、AP と DB は内部 LAN に置く。", rel: ["ap-logic", "db-sql"] },
      ],
    },

    /* ---------------- 内部LAN ---------------- */
    {
      id: "ap", l: "AP", full: "AP サーバー（アプリケーションサーバー）", zone: "inner", col: 0, row: 1, icon: "server-2", t: false,
      v4: "172.16.2.21", v6: "2001:db8:80:2::21",
      d: "業務の処理（ログインの確認、商品の検索など）をするプログラムが動くサーバー。Web サーバーから頼まれて動き、必要なデータは DB サーバーに問い合わせる。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "ページのうち利用者ごとに変わる部分を作る。",
      c: [
        {
          id: "ap-logic", l: "アプリケーションの処理", t: false, ly: "L7",
          d: "画面から受け取った値を使って、業務の決まりに沿った計算や判断をすること。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "Cookie のセッション ID で誰かを確かめ、その人向けの中身を作る。",
          c: [{ id: "ap-sid", l: "セッションID", ly: "L7", v: "sid=…（推測できない長い値）", r: "ログインした利用者を見分ける番号。推測されると乗っ取られるので、長く予測できない値にする。", rel: ["pc-cookie", "web-setcookie"] }],
        },
        {
          id: "ap-db", l: "DBへの接続", t: false, ly: "L7",
          d: "アプリケーションが DBMS に SQL を送り、結果を受け取るための接続。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類9", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "DB サーバーの 5432 番（PostgreSQL の場合）へ接続して SQL を送る。",
          c: [
            { id: "ap-pool", l: "コネクションプーリング", t: false, ly: "L7", d: "DB への接続を前もって何本か作っておき、使い回す仕組み。要求のたびに接続を作る手間と時間を省く。", s: [{ label: "PostgreSQL 文書「接続とプーリング」", href: "https://www.postgresql.org/docs/current/runtime-config-connection.html" }], r: "アクセスが多くても、作っておいた接続を順に使い回す。" },
            { id: "ap-prepared", l: "プレースホルダ", t: "プレースホルダ", ly: "L7", v: "WHERE id = $1", d: "SQL の文の形を先に決め、利用者の入力は後から値として当てはめる書き方。入力が SQL の命令として解釈されないので、SQL インジェクションを防げる。", s: [{ label: "IPA「安全なウェブサイトの作り方」", href: "https://www.ipa.go.jp/security/vuln/websecurity/about.html" }], r: "入力をそのまま SQL の文につなげないことで、SQL インジェクションの根本対策になる。", rel: ["waf-sqli"] },
          ],
        },
      ],
    },
    {
      id: "db", l: "DB", full: "DB サーバー", zone: "inner", col: 1, row: 1, icon: "database", t: false,
      v4: "172.16.3.31", v6: "2001:db8:80:3::31",
      d: "データを整理してためておき、SQL の問い合わせに答えるサーバー。DBMS（PostgreSQL など）が動く。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類9", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "利用者の情報や商品の情報をためている。インターネットからは直接届かない場所に置く。",
      c: [
        {
          id: "db-sql", l: "SQLの実行", t: false, ly: "L7",
          d: "DBMS が受け取った SQL を読み、データを探したり書き換えたりして結果を返すこと。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類9", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "SELECT 文で利用者の情報を探して返す。",
          c: [
            { id: "db-index", l: "インデックス", ly: "L7", r: "本の索引のように、探す列に付けておくと全部の行を読まずに済む。" },
            { id: "db-tx", l: "トランザクション", ly: "L7", r: "注文と在庫の更新のように、全部成功か全部取り消しかでまとめて扱う処理の単位。", c: [{ id: "db-acid", l: "ACID特性", ly: "L7", r: "原子性・一貫性・独立性・耐久性。トランザクションが守るべき4つの性質。" }] },
          ],
        },
        { id: "db-port", l: "DBMSのポート", t: false, ly: "L4", v: "TCP 5432（PostgreSQL）", d: "DBMS が接続を待ち受けるポート番号。PostgreSQL は 5432 番、MySQL は 3306 番が初期値。", s: [{ label: "PostgreSQL 文書「接続と認証」", href: "https://www.postgresql.org/docs/current/runtime-config-connection.html" }], r: "AP サーバーからの接続だけを許し、ほかからは届かないようにする。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "sw"], ["sw", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["isprt", "core"],
    ["core", "root"], ["core", "tld"], ["core", "auth"], ["core", "cdn"], ["core", "fw"],
    ["fw", "ips"], ["ips", "lb"], ["lb", "waf"], ["waf", "web"], ["web", "ap"], ["ap", "db"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "PC を LAN につなぐ。DHCPDISCOVER をブロードキャストで送り、ルーターの DHCP サーバーを探す。", path: ["pc", "sw", "rt"], on: ["pc-dhcp", "pc-discover", "sw-flood", "rt-dhcpd"] },
    { ip: 4, t: "ルーターが OFFER を返し、PC が REQUEST、ルーターが ACK。IP アドレス・サブネットマスク・デフォルトゲートウェイ・DNS サーバーが決まる。", path: ["rt", "sw", "pc"], on: ["pc-dora", "pc-ipconf", "pc-addr", "pc-mask", "pc-gw", "pc-dnsaddr"] },
    { ip: 6, t: "PC を LAN につなぐ。RS を送ってルーターの RA を求める。", path: ["pc", "sw", "rt"], on: ["pc-slaac", "pc-rs"] },
    { ip: 6, t: "ルーターが RA でプレフィックス 2001:db8:1::/64 を知らせる。PC はインタフェース ID を足して自分のアドレスを作り、DAD で重複がないか確かめる。", path: ["rt", "sw", "pc"], on: ["rt-ra", "pc-ifid", "pc-dad", "pc-gua", "pc-gw"] },
    { t: "ブラウザに https://www.example.jp/ と入れる。まず www.example.jp の IP アドレスを調べる必要がある。", path: ["pc"], on: ["pc-stub", "pc-fqdn", "pc-dnscache"] },
    { ip: 4, t: "問い合わせ先の DNS サーバー（ルーター 192.168.1.1）の MAC アドレスを、ARP リクエストのブロードキャストで尋ねる。", path: ["pc", "sw", "rt"], on: ["pc-arp", "pc-arpreq", "pc-bcast", "sw-flood"] },
    { ip: 4, t: "ルーターが ARP リプライで自分の MAC アドレスを返す。PC は ARP キャッシュに覚える。", path: ["rt", "sw", "pc"], on: ["pc-arprep", "pc-arpcache", "sw-learn"] },
    { ip: 6, t: "ルーター fe80::1 の MAC アドレスを近隣要請（NS）で尋ね、近隣広告（NA）で答えをもらう。", path: ["pc", "sw", "rt", "sw", "pc"], on: ["pc-ndp", "pc-ns", "pc-na", "pc-icmpv6"] },
    { ip: 4, t: "スタブリゾルバーが A レコードを問い合わせる（UDP 53）。ルーターはプロバイダのフルサービスリゾルバーへ取り次ぐ（再帰問い合わせ）。", path: ["pc", "sw", "rt", "isprt", "resolver"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.168.1.1", ttl: "64", sport: "50001", dport: "53" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.53", ttl: "64", sport: "40001", dport: "53", note: "ルーターは DNS の取り次ぎ役として、自分のアドレスで問い合わせ直す（宛先も送信元も新しくなる）。" },
      { seg: ["isprt", "resolver"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.53", ttl: "63", sport: "40001", dport: "53" },
    ], on: ["pc-arec", "pc-dnsport", "pc-udphdr", "rt-dnsfwd", "res-recursive"] },
    { ip: 6, t: "スタブリゾルバーが AAAA レコードを問い合わせる（UDP 53）。フルサービスリゾルバーへ再帰問い合わせとして届く。", path: ["pc", "sw", "rt", "isprt", "resolver"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:1::1", ttl: "64", sport: "50001", dport: "53" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:ffff::2", dip: "2001:db8:53::53", ttl: "64", sport: "40001", dport: "53", note: "ルーターは DNS の取り次ぎ役として、自分のアドレスで問い合わせ直す。" },
      { seg: ["isprt", "resolver"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:11", sip: "2001:db8:ffff::2", dip: "2001:db8:53::53", ttl: "63", sport: "40001", dport: "53" },
    ], on: ["pc-aaaa", "pc-dnsport", "pc-udphdr", "rt-dnsfwd", "res-recursive"] },
    { t: "フルサービスリゾルバーはキャッシュに答えがないので、ルートヒントを見てルートサーバーに聞く。答えは「.jp の DNS サーバーに聞いて」。", path: ["resolver", "isprt", "core", "root", "core", "isprt", "resolver"], on: ["res-iterative", "res-hint", "root-ns"] },
    { t: ".jp の DNS サーバーに聞く。答えは「example.jp の DNS サーバーに聞いて」。", path: ["resolver", "isprt", "core", "tld", "core", "isprt", "resolver"], on: ["res-iterative", "tld-ns"] },
    { ip: 4, t: "example.jp の権威 DNS サーバーに聞き、A レコード 192.0.2.80 を得る。リゾルバーは TTL の間キャッシュする。", path: ["resolver", "isprt", "core", "auth", "core", "isprt", "resolver"], on: ["auth-zone", "auth-a", "auth-ttl", "res-cache"] },
    { ip: 6, t: "example.jp の権威 DNS サーバーに聞き、AAAA レコード 2001:db8:80::80 を得る。リゾルバーは TTL の間キャッシュする。", path: ["resolver", "isprt", "core", "auth", "core", "isprt", "resolver"], on: ["auth-zone", "auth-aaaa", "auth-ttl", "res-cache"] },
    { t: "答えがルーターを通って PC に返る。PC も TTL の間覚えておく。", path: ["resolver", "isprt", "rt", "sw", "pc"], on: ["pc-dnscache", "pc-ttl"] },
    { ip: 4, t: "宛先 192.0.2.80 はサブネットマスクで見ると自分のネットワークの外。デフォルトゲートウェイ（ルーター）宛てのフレームに入れて送る。", path: ["pc"], on: ["pc-mask", "pc-gw", "pc-encap", "pc-frame", "pc-ip4hdr"] },
    { ip: 6, t: "宛先 2001:db8:80::80 は /64 の外。デフォルトゲートウェイ（ルーター）宛てのフレームに入れて送る。", path: ["pc"], on: ["pc-prefix", "pc-gw", "pc-encap", "pc-frame", "pc-ip6hdr"] },
    { ip: 4, t: "TCP の SYN を送る。ルーターは NAPT で送信元を 203.0.113.5:61001 に書き換え、TTL を1減らしてプロバイダへ送る。", path: ["pc", "sw", "rt", "isprt", "core"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "61001", dport: "443", note: "NAPT で送信元の IP とポートが書き換わる。MAC はルーターを越えるたびに付け替える。TTL は1減る。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "62", sport: "61001", dport: "443" },
    ], on: ["pc-3way", "pc-syn", "pc-port", "rt-napt", "rt-nat-table", "rt-ttl", "rt-default"] },
    { ip: 6, t: "TCP の SYN を送る。IPv6 では NAPT がなく、送信元 2001:db8:1::10 のままインターネットを進む。", path: ["pc", "sw", "rt", "isprt", "core"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "443", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:1::10", dip: "2001:db8:80::80", ttl: "62", sport: "50000", dport: "443" },
    ], on: ["pc-3way", "pc-syn", "pc-port", "pc-gua", "rt-ttl", "rt-default"] },
    { t: "BGP で選んだ経路で、AS をまたいでデータセンターへ。ファイアウォールが宛先 TCP 443 番の許可ルールに合うのを確かめて通し、IPS も調べる。", path: ["core", "fw", "ips", "lb"], pk: [
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "55", sport: ["61001", "50000"], dport: "443", note: "インターネットのルーターを何台も通るので、TTL（ホップリミット）はその数だけ減っている。" },
      { seg: ["fw", "lb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "54", sport: ["61001", "50000"], dport: "443", note: "IPS は線の途中に入る透過型なので、何も書き換えない。" },
    ], on: ["core-as", "core-hop", "fw-filter", "fw-rule", "ips-sig"] },
    { t: "ロードバランサーが SYN/ACK を返し、PC が ACK を返して TCP の接続ができる。戻りはファイアウォールのステートフルインスペクションで自動的に通る。", path: ["lb", "ips", "fw", "core", "isprt", "rt", "sw", "pc"], on: ["pc-ack", "pc-seq", "fw-stateful", "lb-vip"] },
    { t: "TLS 1.3 の ClientHello を送る。使える暗号・鍵の材料（key_share）・SNI（www.example.jp）を入れる。", path: ["pc", "sw", "rt", "isprt", "core", "fw", "ips", "lb"], on: ["pc-tls", "pc-hello", "pc-sni", "pc-ecdhe"] },
    { t: "ロードバランサーが ServerHello・サーバー証明書・Finished を返す。PC はルート証明書から署名をたどって証明書を確かめ、共通鍵を計算する。", path: ["lb", "ips", "fw", "core", "isprt", "rt", "sw", "pc"], on: ["lb-tls", "lb-cert", "pc-certverify", "pc-rootcert", "pc-sig", "pc-symkey"] },
    { t: "暗号化した HTTP リクエスト（GET / HTTP/1.1、Host: www.example.jp）を送る。途中の機器や IPS からは中身が見えない。", path: ["pc", "sw", "rt", "isprt", "core", "fw", "ips", "lb"], on: ["pc-http", "pc-get", "pc-host", "ips-tls"] },
    { t: "ロードバランサーが TLS を復号し、ラウンドロビンで Web サーバーを選ぶ。WAF が HTTP の中身に攻撃がないか調べてから渡す。", path: ["lb", "waf", "web"], pk: [
      { seg: ["pc", "lb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "54", sport: ["61001", "50000"], dport: "443" },
      { seg: ["lb", "web"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:41", sip: ["172.16.1.1", "2001:db8:80:1::1"], dip: ["172.16.1.11", "2001:db8:80:1::11"], ttl: "64", sport: "40001", dport: "80", note: "LB はリバースプロキシとして TLS を終わらせ、Web サーバーへは別の TCP 接続で送る。IP・ポート・TTL がすべて新しくなる。" },
    ], on: ["lb-tls", "lb-balance", "lb-rr", "lb-rproxy", "waf-inspect"] },
    { t: "Web サーバーは利用者ごとの部分を AP サーバーに頼む。AP サーバーはプールの接続を使い、プレースホルダ付きの SQL を DB サーバーへ送る。", path: ["web", "ap", "db"], on: ["web-3tier", "ap-logic", "ap-pool", "ap-prepared", "db-sql", "db-port"] },
    { t: "DB の結果から AP サーバーが中身を作り、Web サーバーが 200 OK と HTML を返す。セッション ID は Set-Cookie で渡す。", path: ["db", "ap", "web", "waf", "lb"], on: ["db-index", "ap-sid", "web-res", "web-status", "web-setcookie"] },
    { ip: 4, t: "ロードバランサーが応答を TLS で暗号化して送る。ルーターは変換表を見て、宛先を 192.168.1.10:50000 に戻して PC へ渡す。", path: ["lb", "ips", "fw", "core", "isprt", "rt", "sw", "pc"], pk: [
      { seg: ["lb", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "192.0.2.80", dip: "203.0.113.5", ttl: "64", sport: "443", dport: "61001" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: "192.0.2.80", dip: "203.0.113.5", ttl: "55", sport: "443", dport: "61001" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "192.0.2.80", dip: "192.168.1.10", ttl: "54", sport: "443", dport: "50000", note: "ルーターが NAPT の変換表を見て、宛先を PC の 192.168.1.10:50000 に戻す。" },
    ], on: ["lb-tls", "fw-stateful", "rt-nat-table", "pc-symkey"] },
    { ip: 6, t: "ロードバランサーが応答を TLS で暗号化して送る。宛先 2001:db8:1::10 のまま、書き換えなしで PC に届く。", path: ["lb", "ips", "fw", "core", "isprt", "rt", "sw", "pc"], pk: [
      { seg: ["lb", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "2001:db8:80::80", dip: "2001:db8:1::10", ttl: "64", sport: "443", dport: "50000" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: "2001:db8:80::80", dip: "2001:db8:1::10", ttl: "55", sport: "443", dport: "50000" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "2001:db8:80::80", dip: "2001:db8:1::10", ttl: "54", sport: "443", dport: "50000", note: "IPv6 は書き換えなし。変わるのは MAC とホップリミットだけ。" },
    ], on: ["lb-tls", "fw-stateful", "pc-gua", "pc-symkey"] },
    { t: "ブラウザが HTML を表示する。画像は img.example.jp の CNAME で案内された CDN のエッジサーバーから、同じように取ってくる。", path: ["pc", "sw", "rt", "isprt", "core", "cdn"], on: ["pc-http", "auth-cname", "cdn-edge", "cdn-origin", "web-keepalive"] },
  ],
  faults: [
    {
      id: "dns-down", l: "DNS のリゾルバーが止まる",
      after: 8,
      at: "resolver",
      steps: [
        { t: "問い合わせはルーターの取り次ぎでリゾルバーまで届くが、答えが返らない。スタブリゾルバーは数秒待って同じ問い合わせを送り直す。", path: ["pc", "sw", "rt", "isprt", "resolver"], on: ["pc-stub", "pc-dnsport", "rt-dnsfwd", "res-recursive"] },
        { t: "何度送っても答えがない。IP アドレスが分からないので TCP の SYN も送れず、ブラウザは「サーバーの IP アドレスが見つかりませんでした」（DNS_PROBE_FINISHED_NO_INTERNET など）と出す。", path: ["pc"], on: ["pc-stub", "pc-dnscache"] },
      ],
      check: "ping 192.0.2.80 は通るのに名前では開けない → 名前解決の問題。nslookup www.example.jp 198.51.100.53 で答えが返るか、別の DNS サーバーを指定して比べる。",
    },
    {
      id: "pmtud-blackhole", l: "PMTUD のブラックホール（大きいパケットだけ落ちる）",
      after: 22,
      at: "fw",
      steps: [
        { t: "SYN では両端が MSS 1460 を名乗ったので、ロードバランサーは ServerHello と証明書を 1500 バイトいっぱいの DF 付きパケットで送る。小さい SYN/ACK や ClientHello は通っていた。", path: ["lb", "ips", "fw", "core", "isprt"], on: ["lb-tls", "lb-cert", "pc-mss", "pc-mtu"] },
        { t: "ISP ルーターから家のルーターまでは PPPoE で MTU 1492。1500 バイトのパケットは DF 付きなので分割できず捨て、送り主へ ICMP の Fragmentation Needed（IPv6 では Packet Too Big）を返す。", path: ["isprt", "core", "fw"], on: ["rt-pppoe", "core-pmtud", "core-fragneed"] },
        { t: "ファイアウォールが ICMP を許可ルールに入れておらず、暗黙の拒否で捨てる。ロードバランサーは小さくすべきだと知らないまま同じ大きさで再送を繰り返す。", path: ["fw"], on: ["fw-filter", "fw-deny"] },
        { t: "PC には証明書が届かず、TLS のハンドシェイクが終わらない。ブラウザは読み込み中のまま止まり、しばらくして「接続がタイムアウトしました」と出す。ping のような小さい通信は通るので気づきにくい。", path: ["pc"], on: ["pc-tls", "pc-certverify"] },
      ],
      check: "ping -M do -s 1464 192.0.2.80（Windows は ping -f -l 1464）で大きさを変えて、どこから落ちるかを見る。ファイアウォールで ICMP の Type 3 Code 4 を通すか、ルーターで TCP MSS を 1452 に書き換える（MSS クランプ）。",
    },
    {
      id: "cert-expired", l: "サーバー証明書の期限切れ",
      after: 22,
      at: "lb",
      steps: [
        { t: "ロードバランサーが ServerHello とサーバー証明書を返す。ところが証明書の有効期限（notAfter）が昨日で切れていた。更新した証明書をロードバランサーに入れ忘れていた。", path: ["lb", "ips", "fw", "core", "isprt", "rt", "sw", "pc"], on: ["lb-tls", "lb-cert"] },
        { t: "PC は署名をたどるところまでは進むが、今日の日付が有効期間の外なので検証に失敗し、TLS のアラートを送ってハンドシェイクを打ち切る。HTTP のリクエストは送られない。", path: ["pc"], on: ["pc-certverify", "pc-rootcert", "pc-sig"] },
        { t: "ブラウザは「この接続ではプライバシーが保護されません」（NET::ERR_CERT_DATE_INVALID）と警告を出す。", path: ["pc"], on: ["pc-tls"] },
      ],
      check: "openssl s_client -connect www.example.jp:443 -servername www.example.jp で証明書を取り、openssl x509 -noout -dates で notAfter を見る。PC の時計がずれていないかも確かめる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。ここではルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。ここでは PC の 00:00:5E:00:53:0A。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17、ICMP は 1。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "192.0.2.80。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "2001:db8:80::80。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "443（HTTPS）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "DNS の問い合わせなら OS が選んだ番号。"], ["宛先ポート", 16, "DNS は 53、DHCP サーバーは 67。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
  },
};
