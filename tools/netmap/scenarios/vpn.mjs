/*
  シナリオ3：テレワークで、那覇の自宅 PC から東京本社のネットワークに VPN でつなぐ

  書き方は web.mjs と同じ（build.mjs が common/netmap/vpn.json に変える）。
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr の意味は web.mjs の冒頭を見る。

  方式は IPsec（IKEv2）のリモートアクセス VPN。利用者は EAP-TLS（クライアント証明書）で認証し、
  VPN 装置はサーバー証明書で自分を示す。社内のアドレスは IKEv2 の構成ペイロード（CP）で配り、
  社内あての通信だけをトンネルに入れる（スプリットトンネル）。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849・example.jp）と、社内は私設の 10.10.0.0/16。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });

export default {
  id: "vpn",
  order: 3,
  title: "テレワークで会社のネットワークに VPN でつなぐ",
  lead: "那覇の自宅 PC から、インターネット越しに東京本社の VPN 装置へ IPsec のトンネルを張り、社内のファイルサーバーと業務システムに届くまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dmz", label: "本社の DMZ", place: "tokyo", line: 1 },
    { id: "inner", label: "本社の社内LAN", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（自宅は那覇、本社は東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX と本社", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。トンネルのパケットもふつうのパケットと同じ道を通る
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    via: [["isprt", "core"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(4301, "IPsec のアーキテクチャ"), RFC(4303, "ESP"), RFC(7296, "IKEv2"), RFC(3948, "ESP の UDP カプセル化"),
    RFC(4106, "ESP の AES-GCM"), RFC(3748, "EAP"), RFC(5216, "EAP-TLS"), RFC(2865, "RADIUS"), RFC(3579, "RADIUS の EAP 対応"),
    RFC(8598, "IKEv2 のスプリット DNS"), RFC(3022, "NAPT"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(768, "UDP"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（VPN クライアント）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "192.168.1.10", v6: "2001:db8:1::10",
      d: "利用者が使うパソコン。VPN クライアントのソフトが入っていて、会社の VPN 装置とトンネルを作る。",
      s: [RFC(7296, "IKEv2")],
      r: "このシナリオの出発点。自宅の LAN にはもうつながっていて、ここから会社までトンネルを張る。",
      c: [
        {
          id: "pc-vpncl", l: "VPNクライアント", t: "VPN クライアント", ly: "L7",
          r: "接続先 vpn.example.jp と自分の証明書が設定してあり、ボタン1つで IKEv2 を始める。",
          rel: ["gw-ikesa"],
          c: [
            { id: "pc-ra", l: "リモートアクセスVPN", t: "リモートアクセス VPN", ly: "L7", r: "拠点どうしではなく、PC 1台を会社につなぐ形。端末ごとに利用者を認証する。" },
            { id: "pc-name", l: "接続先の名前", t: "FQDN", ly: "L7", v4: "vpn.example.jp → 198.51.100.10", v6: "vpn.example.jp → 2001:db8:100::10", r: "VPN 装置の名前。まずふつうの DNS で外向けのアドレスを調べる。" },
            {
              id: "pc-vnic", l: "仮想アダプター", t: false, ly: "L3",
              d: "VPN クライアントが OS に足す、ソフトウェアで作ったネットワークのインタフェース。ここへ送られたパケットを暗号化してトンネルに入れる。",
              s: [RFC(7296, "IKEv2")],
              r: "社内のアドレスはこの仮想アダプターに付く。実物の NIC とは別の、2つ目の出口になる。",
              rel: ["pc-inaddr"],
            },
          ],
        },
        {
          id: "pc-ike", l: "IKEv2", ly: "L7",
          r: "VPN 装置と、互いの確認・暗号の約束・鍵づくりをする。2往復（4メッセージ）で IKE SA と最初の IPsec SA ができる。",
          rel: ["gw-ikesa"],
          c: [
            {
              id: "pc-init", l: "IKE_SA_INIT", ly: "L7",
              r: "1往復目。暗号の候補、DH の公開値、ナンスを交換する。まだ暗号化されていない。",
              c: [
                { id: "pc-dh", l: "Diffie-Hellman 鍵交換", ly: "L7", r: "公開値だけを送り合い、それぞれが同じ秘密を計算する。ここから IKE SA の鍵を作る。", rel: ["gw-pfs"] },
                { id: "pc-nonce", l: "ナンス", ly: "L7", r: "毎回新しい乱数。同じ相手でも毎回違う鍵になる。" },
                { id: "pc-natd", l: "NAT の検出", ly: "L4", r: "届いたアドレスとポートのハッシュが送った値と違えば、途中に NAT がある。自宅ルーターの NAPT がここで見つかる。", rel: ["hrt-napt", "pc-natt"] },
                {
                  id: "pc-ikeport", l: "IKE のポート", t: false, ly: "L4", ip: 4, v: "UDP 500 → 4500",
                  d: "IKE は UDP 500 番で始め、途中に NAT があると分かったら、そのあとのやり取りをすべて UDP 4500 番に移す。",
                  s: [RFC(7296, "IKEv2")],
                  r: "NAT が見つかったので、2往復目の IKE_AUTH から UDP 4500 番を使う。",
                },
              ],
            },
            {
              id: "pc-auth", l: "IKE_AUTH", ly: "L7",
              r: "2往復目から。IKE SA の鍵で暗号化して、互いを認証し、守る範囲と社内のアドレスを決める。",
              c: [
                {
                  id: "pc-eap", l: "EAP", t: false, ly: "L7",
                  d: "いろいろな認証の方式を運べる枠組み。IKEv2 では、利用者を EAP で認証し、VPN 装置は証明書の署名で自分を示す組み合わせにする。",
                  s: [RFC(7296, "IKEv2"), RFC(3748, "EAP")],
                  r: "最初の IKE_AUTH に AUTH を入れないことで「EAP で認証したい」と伝える。中身は EAP-TLS。",
                  rel: ["rad-eaptls", "gw-aaa"],
                },
                { id: "pc-srvcert", l: "サーバ証明書", full: "VPN 装置のサーバー証明書の検証", ly: "L7", v: "CN／SAN：vpn.example.jp", r: "VPN 装置から届いた証明書が vpn.example.jp のもので、信頼する認証局の署名があるかを確かめる。偽の VPN 装置につながらないため。", rel: ["gw-cert"] },
                { id: "pc-ts", l: "トラフィックセレクター", ly: "L3", v4: "TSi 10.10.255.21 ⇔ TSr 10.10.0.0/16", v6: "TSi 2001:db8:10:ff::21 ⇔ TSr 2001:db8:10::/48", r: "この IPsec SA で守る範囲。PC の社内アドレスと社内のネットワークの組。", rel: ["pc-split"] },
              ],
            },
            { id: "pc-ikesa", l: "IKE SA", ly: "L7", r: "IKE_SA_INIT でできる制御用の SA。IKE_AUTH 以降のやり取りはこの鍵で守られる。", rel: ["gw-ikesa"] },
          ],
        },
        {
          id: "pc-cp", l: "社内アドレスの配布", full: "構成ペイロード（CP）での社内アドレスの配布", t: false, ly: "L3",
          d: "IKEv2 の構成ペイロード（Configuration Payload）。端末が CFG_REQUEST で求め、VPN 装置が CFG_REPLY で社内のアドレス・DNS サーバー・社内のネットワークの範囲などを返す。",
          s: [RFC(7296, "IKEv2")],
          r: "IKE_AUTH の中で、トンネルの中で使う社内のアドレスなどをもらう。DHCP の代わりのような役。",
          rel: ["gw-pool"],
          c: [
            {
              id: "pc-inaddr", l: "社内のIPアドレス", t: false, ly: "L3", v4: "10.10.255.21", v6: "2001:db8:10:ff::21",
              d: "CP の INTERNAL_IP4_ADDRESS（IPv6 は INTERNAL_IP6_ADDRESS）。トンネルの内側で端末が使うアドレス。",
              s: [RFC(7296, "IKEv2")],
              r: "仮想アダプターに付く。社内のサーバーから見ると、PC は社内のこのアドレスにいる。",
              rel: ["pc-vnic", "gw-pool"],
            },
            {
              id: "pc-indns", l: "社内のDNSサーバー", t: false, ly: "L7", v4: "10.10.1.53", v6: "2001:db8:10:1::53",
              d: "CP の INTERNAL_IP4_DNS（IPv6 は INTERNAL_IP6_DNS）。トンネルの内側で使う DNS サーバーのアドレス。",
              s: [RFC(7296, "IKEv2")],
              r: "fs.corp.example.jp のような社内だけの名前は、ここに問い合わせる。",
              rel: ["idns"],
            },
            {
              id: "pc-split", l: "スプリットトンネル", ly: "L3",
              r: "会社あて（10.10.0.0/16）だけトンネルに入れ、ほかのインターネットは自宅から直接出す。会社の回線が混まずに済む。",
              rel: ["pc-ts"],
              c: [
                { id: "pc-splitinc", l: "スプリットインクルード", ly: "L3", v4: "10.10.0.0/16 → 仮想アダプター", v6: "2001:db8:10::/48 → 仮想アダプター", r: "CP の INTERNAL_IP4_SUBNET（IPv6 は INTERNAL_IP6_SUBNET）で知らされた範囲だけ、ルーティングテーブルで仮想アダプターへ向ける。" },
                { id: "pc-full", l: "フルトンネル", ly: "L3", r: "反対に、全部の通信をトンネルに入れる設定。会社の FW や監視を必ず通せるが、会社の回線が混む。" },
              ],
            },
          ],
        },
        {
          id: "pc-ipsec", l: "IPsec", ly: "L3",
          r: "社内あてのパケットを ESP で暗号化し、外側に新しい IP ヘッダーを付けて送る。",
          rel: ["gw-decap"],
          c: [
            { id: "pc-ipsecsa", l: "IPsec SA", ly: "L3", r: "ESP で守るための SA。行き（PC → VPN 装置）と帰りで別の SA と SPI を使う。", rel: ["gw-sad"] },
            {
              id: "pc-tunnel", l: "トンネルモード", ly: "L3",
              r: "社内あての元の IP パケットを丸ごと暗号化し、外側に VPN 装置あての IP ヘッダーを付ける。",
              c: [
                { id: "pc-inner", l: "内側のIPヘッダー", t: false, ly: "L3", v4: "10.10.255.21 → 10.10.1.10", v6: "2001:db8:10:ff::21 → 2001:db8:10:1::10", d: "トンネルモードで暗号化される、元のパケットの IP ヘッダー。社内のアドレスどうしが入る。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "暗号化されるので、途中の機器からは見えない。" },
                { id: "pc-outer4", l: "外側のIPv4ヘッダー", t: false, ly: "L3", ip: 4, v: "192.168.1.10 → 198.51.100.10", d: "トンネルモードで新しく付ける IP ヘッダー。トンネルの両端（端末と VPN 装置）のアドレスが入る。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "インターネットのルーターはこれだけを見て運ぶ。プロトコル番号は ESP なら 50、NAT トラバーサルなら UDP の 17。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "pc-outer6", l: "外側のIPv6ヘッダー", t: false, ly: "L3", ip: 6, v: "2001:db8:1::10 → 2001:db8:100::10", d: "トンネルモードで新しく付ける IP ヘッダー。トンネルの両端（端末と VPN 装置）のアドレスが入る。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "次ヘッダーは ESP の 50。IPv6 には NAT がないので、UDP で包まずに ESP をそのまま送る。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
            {
              id: "pc-esphdr", l: "ESP", ly: "L3",
              r: "ESP ヘッダー（SPI・シーケンス番号）、暗号化した中身、ESP トレーラー、ICV の順に並べる。",
              c: [
                { id: "hdr-esp", hdr: "esp" },
                { id: "pc-espseq", l: "ESP のシーケンス番号", t: false, ly: "L3", v: "1, 2, 3 …", d: "ESP ヘッダーにある 32 ビットの通し番号。SA ごとに 1 から数え、受け手は同じ番号を2度受け取らない。", s: [RFC(4303, "ESP")], r: "録られたパケットを送り直されても、VPN 装置が見抜ける。", rel: ["gw-replay"] },
              ],
            },
            {
              id: "pc-gcm", l: "GCM-AES", ly: "L3", v: "AES-GCM（鍵 256 ビット、ICV 16 バイト）",
              r: "暗号化と改ざんの検出を一度にする。ESP ヘッダーは暗号化しないが、改ざんの検出の対象には入る。",
              c: [
                { id: "pc-aead", l: "認証付き暗号", ly: "L3", r: "AES-GCM はこの種類の暗号。別に HMAC を付けなくても完全性を確かめられる。" },
                { id: "pc-iv", l: "IV", ly: "L3", v: "8 バイト", r: "パケットごとに変える値。暗号化した中身の先頭に、そのまま（平文で）入れる。" },
                { id: "pc-icv", l: "ICV", ly: "L3", v: "16 バイト", r: "ESP の最後に付く改ざん検出の値。VPN 装置はこれが合わないパケットを捨てる。", rel: ["gw-icvchk"] },
              ],
            },
          ],
        },
        {
          id: "pc-natt", l: "NAT トラバーサル", ly: "L4", ip: 4,
          r: "ESP にはポート番号がないので、そのままでは自宅ルーターの NAPT を通れない。UDP 4500 番で包んで通す。",
          rel: ["hrt-espport", "pc-natd"],
          c: [
            { id: "pc-udpenc", l: "UDPカプセル化", t: false, ly: "L4", v: "UDP 4500 → 4500", d: "ESP のパケットを、外側の IP ヘッダーと ESP ヘッダーの間に UDP ヘッダーを挟んで送ること。NAPT がポート番号で通信を見分けられるようになる。", s: [RFC(3948, "ESP の UDP カプセル化")], r: "外側の IP ヘッダーのプロトコル番号は UDP（17）になり、その中に ESP が入る。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            { id: "pc-nonesp", l: "Non-ESP Marker", ly: "L4", v: "0x00000000", r: "同じ UDP 4500 番に IKE と ESP が流れる。IKE には先頭に4バイトの 0 を置き、SPI が 0 にならない ESP と見分ける。" },
            { id: "pc-keepalive", l: "NAT キープアライブ", ly: "L4", v: "0xFF（20 秒ごと）", r: "しばらく何も送らないと、自宅ルーターの変換表が消える。中身 1 バイトのパケットを送って残しておく。", rel: ["hrt-table"] },
          ],
        },
        {
          id: "pc-mtu", l: "オーバーヘッド", full: "トンネルのオーバーヘッドと MSS", tc: ["ccna"], ly: "L3", v: "外側 IP 20＋UDP 8＋ESP 8＋IV 8＋トレーラー 2〜＋ICV 16",
          r: "包んだ分だけパケットが大きくなる。MTU 1500 の回線では、元のパケットを小さめにしないと分割（フラグメント）が起きる。",
          rel: ["gw-mss"],
          c: [{ id: "pc-mss", l: "MSS", ly: "L4", v: "例：1360 バイト", r: "TCP の1セグメントに入れるデータの上限。トンネルの分を見込んで小さくしておくと、分割せずに済む。" }],
        },
      ],
    },
    {
      id: "hrt", l: "ルーター", full: "自宅のブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "PC のデフォルトゲートウェイ。トンネルのパケットも、ほかのパケットと同じようにプロバイダへ送る。",
      c: [
        {
          id: "hrt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "外へ出るとき送信元を 192.168.1.10:4500 から 203.0.113.5:61002 に書き換える。VPN 装置からはこのアドレスとポートに見える。",
          rel: ["pc-natd"],
          c: [
            { id: "hrt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダから1つだけもらうアドレス。家の端末がこれを共有する。" },
            { id: "hrt-table", l: "変換表", t: false, ly: "L4", v: "192.168.1.10:4500 ⇔ 203.0.113.5:61002", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。しばらく使わない行は消える。", s: [RFC(3022, "NAPT")], r: "VPN 装置からの返事を PC に戻すのに使う。NAT キープアライブで消えないようにする。", rel: ["pc-keepalive"] },
          ],
        },
        {
          id: "hrt-espport", l: "ESP とポート番号", t: false, ly: "L4", ip: 4,
          d: "ESP は TCP や UDP と並ぶ別のプロトコル（番号 50）で、ポート番号の欄がない。ポート番号で端末を見分ける NAPT は、ESP をそのままでは変換できない。",
          s: [RFC(3948, "ESP の UDP カプセル化")],
          r: "だから PC は ESP を UDP 4500 番で包んで送る（NAT トラバーサル）。",
          rel: ["pc-natt"],
        },
        { id: "hrt-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:1::10", r: "IPv6 では PC 自身がインターネットで通じるアドレスを持つ。NAT がないので、ESP（次ヘッダー 50）をそのまま通す。" },
      ],
    },

    /* ---------------- ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家のルーターから届いたパケットを、インターネットの別のネットワークへ送り出す。中身が暗号化されていても、外側の IP ヘッダーだけで運ぶ。",
      c: [
        { id: "isp-cgn", l: "CGN", tc: ["ccna"], ly: "L4", ip: 4, r: "プロバイダによっては、ここでもう一度 NAT をかける。NAT が2段でも、NAT トラバーサルなら UDP 4500 で越えられる。", rel: ["pc-natt"] },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダと本社の回線のネットワーク（AS）をつなぎ、BGP で選んだ経路で運ぶ。",
      c: [
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "那覇のプロバイダと本社の回線のプロバイダは、東京の IX などでつながっている。" },
        { id: "core-vpn", l: "インターネットVPN", ly: "L3", r: "専用線を引かず、ふつうのインターネットの上に暗号化したトンネルを作る。途中のルーターは VPN を意識しない。" },
      ],
    },

    /* ---------------- 本社の DMZ ---------------- */
    {
      id: "fw", l: "FW", full: "本社のファイアウォール", zone: "dmz", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "本社の入口。VPN 装置あての IKE と ESP だけを通し、社内 LAN へ直接入る通信は止める。",
      c: [
        { id: "fw-rule", l: "許可ルール", t: false, ly: "L4", v: "any → 198.51.100.10 UDP 500・4500、ESP（50）許可", d: "通してよい通信を、送信元・宛先・プロトコル・ポート番号の組で書いた規則。上から順に当てはめる。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "IKE（UDP 500）、NAT トラバーサル（UDP 4500）、ESP（プロトコル 50）を VPN 装置あてだけ通す。" },
        { id: "fw-dmz", l: "DMZ", ly: "L3", r: "VPN 装置はインターネットからも社内 LAN からも区切った DMZ に置く。乗っ取られても社内に直結しない。" },
      ],
    },
    {
      id: "vpngw", l: "VPN装置", full: "VPN 装置（VPN ゲートウェイ）", zone: "dmz", col: 1, row: 1, icon: "shield-lock", t: "VPN ゲートウェイ",
      v4: "198.51.100.10", v6: "2001:db8:100::10",
      r: "トンネルの会社側の端。利用者を認証して社内のアドレスを配り、届いた ESP をほどいて社内 LAN へ渡す。",
      c: [
        {
          id: "gw-ikesa", l: "IKE SA", full: "IKE SA（応答側）", ly: "L7",
          r: "PC から始まった IKEv2 に答え、IKE SA を作る。IPsec SA の作成・作り直し・削除はすべてこの上で行う。",
          rel: ["pc-ike"],
          c: [
            { id: "gw-cert", l: "サーバ証明書", full: "VPN 装置のサーバー証明書", ly: "L7", v: "vpn.example.jp", r: "利用者を EAP で認証するときも、VPN 装置は証明書の署名で自分を示すことが決まっている。", rel: ["pc-srvcert"] },
            { id: "gw-aaa", l: "RADIUS への問い合わせ", t: false, ly: "L7", d: "VPN 装置が RADIUS のクライアントになり、届いた EAP のメッセージを RADIUS に入れて認証サーバーへ取り次ぐこと。VPN 装置自身は利用者の証明書を調べない。", s: [RFC(3579, "RADIUS の EAP 対応")], r: "PC の EAP を RADIUS サーバーへそのまま渡し、結果だけを受け取る。", rel: ["rad-req"] },
            { id: "gw-dpd", l: "DPD", ly: "L7", r: "しばらく何も届かないと、中身のない INFORMATIONAL を送って PC が生きているか確かめる。答えがなければ SA を消す。" },
            {
              id: "gw-rekey", l: "リキー", ly: "L7",
              r: "SA の寿命（例：8 時間）が来る前に新しい SA を作り、古い SA を消す。同じ鍵で暗号化しすぎない。",
              c: [
                { id: "gw-child", l: "CREATE_CHILD_SA", ly: "L7", r: "IPsec SA の作り直しに使う交換。IKE SA の鍵で守られている。" },
                { id: "gw-pfs", l: "PFS", ly: "L7", r: "作り直しのときにも DH をやり直す。古い鍵がもれても、新しい鍵は計算できない。", rel: ["pc-dh"] },
              ],
            },
            { id: "gw-info", l: "INFORMATIONAL", ly: "L7", r: "切断のときは Delete を送り合って SA を消す。DPD の生存確認もこの交換。" },
          ],
        },
        {
          id: "gw-sad", l: "SAD", ly: "L3",
          r: "PC ごとの IPsec SA の一覧。届いた ESP の SPI で、どの鍵で復号するかを引く。",
          rel: ["pc-ipsecsa"],
          c: [
            { id: "gw-spi", l: "SPI", tc: ["ccna"], ly: "L3", v: "行き 0x1A2B3C4D／帰り 0x5E6F7081", r: "ESP ヘッダーの先頭の番号。多くの PC が同じ VPN 装置につないでいても、これで SA を見分ける。" },
            { id: "gw-replay", l: "リプレイ防止", ly: "L3", r: "シーケンス番号を窓（例：64 個分）で覚えておき、もう受け取った番号や古すぎる番号を捨てる。", rel: ["pc-espseq"] },
          ],
        },
        { id: "gw-spd", l: "SPD", tc: ["ccna"], ly: "L3", v: "10.10.0.0/16 ⇔ 10.10.255.0/24 は PROTECT", r: "社内と VPN 利用者の間の通信は、必ず IPsec で守る（PROTECT）と決めた表。" },
        { id: "gw-pool", l: "アドレスプール", ly: "L3", v4: "10.10.255.0/24", v6: "2001:db8:10:ff::/64", r: "VPN でつなぐ PC に配る社内アドレスの範囲。切断すると返してもらう。", rel: ["pc-inaddr"] },
        {
          id: "gw-decap", l: "復号と転送", t: false, ly: "L3",
          d: "トンネルの出口で、届いた ESP の完全性を確かめて復号し、外側のヘッダーを外して元のパケットを LAN へ送ること。",
          s: [RFC(4303, "ESP"), RFC(4301, "IPsec のアーキテクチャ")],
          r: "取り出した内側のパケット（10.10.255.21 → 10.10.1.10）を、ふつうのルーターのように社内 LAN へ送る。",
          rel: ["pc-ipsec"],
          c: [
            { id: "gw-icvchk", l: "ICV の確認", t: false, ly: "L3", d: "受け手が同じ鍵で ICV を計算し直し、届いた値と比べること。合わなければ途中で書き換えられたか、鍵が違うので捨てる。", s: [RFC(4303, "ESP")], r: "復号より先に確かめ、合わないパケットはその場で捨てる。", rel: ["pc-icv"] },
            { id: "gw-mss", l: "ip tcp adjust-mss", ly: "L4", v: "例：1360", r: "トンネルを通る TCP の SYN の MSS を小さく書き換え、包んだあとでも MTU に収まるようにする（Cisco の例）。", rel: ["pc-mtu"] },
          ],
        },
      ],
    },

    /* ---------------- 本社の社内LAN ---------------- */
    {
      id: "radius", l: "RADIUS", full: "RADIUS サーバー（認証サーバー）", zone: "inner", col: 0, row: 0, icon: "user-check", t: "RADIUS",
      v4: "10.10.1.5", v6: "2001:db8:10:1::5",
      r: "VPN 装置から頼まれて利用者を認証する。社員の証明書を発行した認証局を信頼している。",
      c: [
        { id: "rad-req", l: "Access-Request", ly: "L7", v: "UDP 1812", r: "VPN 装置が EAP のメッセージを入れて送ってくる問い合わせ。", rel: ["gw-aaa"] },
        {
          id: "rad-eaptls", l: "EAP-TLS", ly: "L7",
          r: "PC と RADIUS サーバーが、EAP の中で TLS のハンドシェイクをして互いの証明書を確かめる。パスワードは使わない。",
          rel: ["pc-eap"],
          c: [{ id: "rad-clcert", l: "クライアント証明書", ly: "L7", v: "CN：taro@example.jp", r: "社員の PC に入れた証明書。会社の認証局が発行し、退職などで失効させれば VPN に入れなくなる。" }],
        },
        { id: "rad-accept", l: "Access-Accept", ly: "L7", r: "認証できたら返す。EAP の鍵の材料も入っていて、VPN 装置はこれを IKE の AUTH の計算に使う。" },
      ],
    },
    {
      id: "idns", l: "社内DNS", full: "社内の DNS サーバー", zone: "inner", col: 1, row: 0, icon: "address-book", t: "DNS サーバー",
      v4: "10.10.1.53", v6: "2001:db8:10:1::53",
      r: "社内だけの名前（corp.example.jp）を答える。インターネットからは問い合わせられない。",
      c: [
        { id: "dns-a", l: "Aレコード", full: "A レコード（fs）", ly: "L7", ip: 4, v: "fs.corp.example.jp → 10.10.1.10", r: "ファイルサーバーの社内のアドレスを答える。" },
        { id: "dns-aaaa", l: "AAAAレコード", full: "AAAA レコード（fs）", ly: "L7", ip: 6, v: "fs.corp.example.jp → 2001:db8:10:1::10", r: "ファイルサーバーの社内の IPv6 アドレスを答える。" },
        {
          id: "dns-split", l: "スプリットDNS", t: false, ly: "L7",
          d: "同じドメインについて、社内から聞かれたときと社外から聞かれたときで、別の DNS サーバー（別の答え）を使い分ける運用。",
          s: [RFC(8598, "IKEv2 のスプリット DNS")],
          r: "PC は corp.example.jp の名前だけをトンネルの中の社内 DNS に聞き、ほかの名前は自宅側の DNS に聞く。",
          rel: ["pc-indns"],
        },
      ],
    },
    {
      id: "fs", l: "ファイルサーバー", zone: "inner", col: 0, row: 1, icon: "folders", t: false,
      v4: "10.10.1.10", v6: "2001:db8:10:1::10",
      d: "部署で共有するファイルを置くサーバー。Windows のファイル共有（SMB）で読み書きする。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "このシナリオの行き先の1つ。インターネットには公開せず、トンネルの中からだけ届く。",
      c: [
        { id: "fs-smb", l: "SMB", ly: "L7", v: "TCP 445、\\\\fs.corp.example.jp\\share", r: "共有フォルダーを開く。送信元は PC の社内アドレス 10.10.255.21 に見える。" },
        { id: "fs-acl", l: "アクセス制御", ly: "L7", r: "VPN でつながっても、見られるのは自分の部署のフォルダーだけ。つながることと、何をしてよいかは別に決める。" },
      ],
    },
    {
      id: "biz", l: "業務システム", zone: "inner", col: 1, row: 1, icon: "briefcase", t: false,
      v4: "10.10.1.20", v6: "2001:db8:10:1::20",
      d: "勤怠や経費の精算など、社内の仕事に使う Web アプリケーション。社内のネットワークからだけ使える。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "もう1つの行き先。ブラウザで https://biz.corp.example.jp/ を開く。",
      c: [
        { id: "biz-intra", l: "イントラネット", ly: "L7", r: "インターネットと同じ技術（TCP/IP・Web）で作った社内だけのネットワーク。VPN でつなぐと、自宅の PC もこの中にいる扱いになる。" },
        { id: "biz-zt", l: "ゼロトラスト", ly: "L7", r: "VPN の中なら信頼する、という考え方への反省から生まれた考え方。アクセスのたびに利用者と端末を確かめる。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "hrt"], ["hrt", "isprt"], ["isprt", "core"], ["core", "fw"], ["fw", "vpngw"],
    ["vpngw", "radius"], ["vpngw", "idns"], ["vpngw", "fs"], ["vpngw", "biz"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "自宅の LAN にもうつながっている PC で、VPN クライアントを起動する。まず接続先 vpn.example.jp の外向けのアドレスを DNS で調べる。", path: ["pc", "hrt", "isprt", "hrt", "pc"], on: ["pc-vpncl", "pc-ra", "pc-name"] },
    { ip: 4, t: "IKE_SA_INIT を UDP 500 番で送る。暗号の候補、DH の公開値、ナンス、NAT の検出用のハッシュを入れる。自宅ルーターが NAPT で送信元を書き換える。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-ike", "pc-init", "pc-dh", "pc-nonce", "pc-natd", "pc-ikeport", "hrt-napt", "hrt-global"] },
    { ip: 6, t: "IKE_SA_INIT を UDP 500 番で送る。暗号の候補、DH の公開値、ナンス、NAT の検出用のハッシュを入れる。IPv6 なので送信元は 2001:db8:1::10 のまま。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-ike", "pc-init", "pc-dh", "pc-nonce", "pc-natd", "hrt-gua"] },
    { t: "本社の FW は、VPN 装置あての IKE と ESP だけを通す許可ルールで通す。VPN 装置は DMZ にある。", path: ["fw", "vpngw"], on: ["fw-rule", "fw-dmz"] },
    { t: "VPN 装置が IKE_SA_INIT の答えを返す。両方が DH で同じ秘密を計算し、IKE SA ができる。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-ikesa", "pc-ikesa", "pc-dh"] },
    { ip: 4, t: "ハッシュを比べると送信元が書き換わっている。途中に NAT があると分かったので、ここから UDP 4500 番に移り、NAT トラバーサルを使う。", path: ["pc"], on: ["pc-natd", "pc-ikeport", "pc-natt", "hrt-espport"] },
    { ip: 6, t: "ハッシュが一致し、途中に NAT はない。UDP で包まず、ESP をそのまま送れる。", path: ["pc"], on: ["pc-natd", "hrt-gua"] },
    { t: "IKE_AUTH を送る。IKE SA の鍵で暗号化し、自分の ID、守りたい範囲（トラフィックセレクター）、社内アドレスの要求（CP）を入れる。AUTH を入れないので EAP を使う合図になる。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-auth", "pc-ts", "pc-cp", "pc-eap"] },
    { ip: 4, t: "UDP 4500 番の IKE には、先頭に4バイトの 0（Non-ESP Marker）を置いて ESP と区別する。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-nonesp", "pc-udpenc"] },
    { t: "VPN 装置がサーバー証明書と署名を返す。PC は vpn.example.jp の証明書で、信頼する認証局の署名があるかを確かめる。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-cert", "pc-srvcert"] },
    { t: "EAP-TLS のやり取り。VPN 装置は EAP を RADIUS の Access-Request に入れて RADIUS サーバーへ取り次ぎ、PC のクライアント証明書が確かめられる。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "radius"], on: ["pc-eap", "gw-aaa", "rad-req", "rad-eaptls", "rad-clcert"] },
    { t: "RADIUS サーバーが Access-Accept を返す。VPN 装置は認証の成功を EAP で PC に伝える。", path: ["radius", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["rad-accept", "gw-aaa"] },
    { t: "最後の IKE_AUTH で両方が AUTH を送り合う。VPN 装置はアドレスプールから社内アドレス、社内 DNS、社内の範囲を CP で返し、最初の IPsec SA（行きと帰りの2つ）ができる。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-pool", "pc-inaddr", "pc-indns", "pc-ipsecsa", "gw-sad", "gw-spi", "gw-spd"] },
    { t: "PC は仮想アダプターに社内アドレスを付け、社内の範囲だけを仮想アダプターへ向ける経路を足す（スプリットトンネル）。", path: ["pc"], on: ["pc-vnic", "pc-inaddr", "pc-split", "pc-splitinc"] },
    { t: "エクスプローラーで \\\\fs.corp.example.jp を開く。社内の名前なので、トンネルの中で社内 DNS に問い合わせる。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "idns"], on: ["pc-indns", "dns-split"] },
    { ip: 4, t: "社内 DNS が A レコード 10.10.1.10 を返す。答えもトンネルを通って PC に届く。", path: ["idns", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["dns-a"] },
    { ip: 6, t: "社内 DNS が AAAA レコード 2001:db8:10:1::10 を返す。答えもトンネルを通って PC に届く。", path: ["idns", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["dns-aaaa"] },
    { t: "SMB の TCP の SYN（宛先 445 番）を作る。社内あてなので、トンネルモードで元のパケットごと AES-GCM で暗号化し、ESP ヘッダー（SPI・シーケンス番号）と ICV を付ける。", path: ["pc"], on: ["pc-ipsec", "pc-tunnel", "pc-inner", "pc-esphdr", "pc-espseq", "pc-gcm", "pc-aead", "pc-iv", "pc-icv"] },
    { ip: 4, t: "外側の IPv4 ヘッダー（192.168.1.10 → 198.51.100.10）と UDP 4500 番のヘッダーを付けて送る。自宅ルーターは UDP として NAPT で書き換え、変換表に覚える。", path: ["pc", "hrt", "isprt"], on: ["pc-outer4", "pc-udpenc", "hrt-napt", "hrt-table", "isp-cgn"] },
    { ip: 6, t: "外側の IPv6 ヘッダー（2001:db8:1::10 → 2001:db8:100::10、次ヘッダー 50）を付け、ESP をそのまま送る。", path: ["pc", "hrt", "isprt"], on: ["pc-outer6", "hrt-gua"] },
    { t: "海底ケーブルと基幹回線を通って東京の IX へ。途中のルーターは外側の IP ヘッダーだけを見て運び、中身は読めない。", path: ["isprt", "core", "fw", "vpngw"], on: ["core-ix", "core-vpn", "fw-rule"] },
    { t: "VPN 装置が SPI で SA を引き、シーケンス番号でリプレイでないか、ICV で改ざんがないかを確かめてから復号する。外側のヘッダーを外し、内側のパケットを社内 LAN へ送る。", path: ["vpngw", "fs"], on: ["gw-sad", "gw-spi", "gw-replay", "gw-decap", "gw-icvchk"] },
    { t: "トンネルの分だけパケットが大きくなるので、VPN 装置は SYN の MSS を小さく書き換えておく。大きなファイルを送っても分割されにくい。", path: ["vpngw", "fs"], on: ["gw-mss", "pc-mtu", "pc-mss"] },
    { t: "ファイルサーバーが SMB で共有フォルダーを返す。見られるのは許可された部署のフォルダーだけ。", path: ["fs"], on: ["fs-smb", "fs-acl"] },
    { ip: 4, t: "返事は VPN 装置が帰りの SA で暗号化し、UDP 4500 番で返す。自宅ルーターは変換表を見て PC に戻す。", path: ["fs", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["pc-ipsecsa", "gw-spi", "hrt-table"] },
    { ip: 6, t: "返事は VPN 装置が帰りの SA で暗号化し、ESP のまま PC に届く。", path: ["fs", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["pc-ipsecsa", "gw-spi"] },
    { t: "業務システムも同じトンネルで使う。https://biz.corp.example.jp/ は社内の範囲なので、暗号化されてから VPN 装置を通って届く。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "biz"], on: ["biz-intra", "pc-splitinc"] },
    { t: "社外の Web サイトは社内の範囲の外なので、トンネルに入れず自宅のルーターから直接インターネットへ出る（スプリットトンネル）。", path: ["pc", "hrt", "isprt", "core"], on: ["pc-split", "pc-full", "biz-zt"] },
    { ip: 4, t: "しばらく通信がないときは、PC が 20 秒ごとに NAT キープアライブを送り、自宅ルーターの変換表を残す。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-keepalive", "hrt-table"] },
    { t: "VPN 装置は DPD で PC が生きているか確かめ、SA の寿命の前には CREATE_CHILD_SA で鍵を作り直す（PFS で DH もやり直す）。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-dpd", "gw-rekey", "gw-child", "gw-pfs"] },
    { t: "仕事が終わって切断すると、INFORMATIONAL の Delete で SA を消し、社内アドレスはアドレスプールに戻る。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["gw-info", "gw-pool"] },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    esp: {
      title: "ESP（トンネルモード、AES-GCM）", src: [RFC(4303, "ESP"), RFC(4106, "ESP の AES-GCM")],
      fields: [
        ["SPI", 32, "どの SA で守ったかを表す番号。受け手はこれで鍵を引く。ここから下の ICV までが改ざんの検出の対象。"],
        ["シーケンス番号", 32, "SA ごとの通し番号。1 から増え、受け手はリプレイを見抜くのに使う。"],
        ["IV", 64, "AES-GCM の初期化ベクトル（8バイト）。パケットごとに変え、平文で送る。"],
        ["ペイロードデータ", 0, "暗号化された元の IP パケット（内側の IP ヘッダー 10.10.255.21 → 10.10.1.10 から）。"],
        ["パディング", 0, "長さをそろえるための詰め物（0〜255バイト）。暗号化される。"],
        ["パディング長", 8, "パディングのバイト数。暗号化される。"],
        ["次ヘッダー", 8, "中身の種類。トンネルモードでは IPv4 なら 4、IPv6 なら 41。暗号化されるので途中からは見えない。"],
        ["ICV", 128, "改ざんを見つける値（16バイト）。合わなければ受け手は捨てる。"],
      ],
    },
    ip4: {
      title: "外側の IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。トンネルの分だけ元より大きい。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。ESP は 50、NAT トラバーサルで UDP に包んだときは 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。トンネルの PC 側の端。"], ["宛先IPアドレス", 32, "198.51.100.10。VPN 装置。"],
      ],
    },
    ip6: {
      title: "外側の IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。ここでは ESP の 50。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。PC。"], ["宛先IPアドレス", 128, "2001:db8:100::10。VPN 装置。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー（NAT トラバーサル）", src: [RFC(768, "UDP"), RFC(3948, "ESP の UDP カプセル化")],
      fields: [
        ["送信元ポート", 16, "4500（自宅ルーターの NAPT のあとは 61002 など）。"], ["宛先ポート", 16, "4500。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "IPv4 ではふつう 0（使わない）で送る。"],
      ],
    },
  },
};
