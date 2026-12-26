/*
  シナリオ：那覇の会社の50台の PC が、グローバルアドレス1つを PAT で分け合ってインターネットに出る

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役は Cisco のルーターの NAT：4つのアドレスの呼び方（inside local・inside global・outside local・outside global）、
  スタティック NAT・ダイナミック NAT・PAT（overload）、ip nat inside／outside、変換する範囲を決める ACL、
  変換表（show ip nat translations）とタイムアウト、ポートの割り当てと上限、ICMP の識別子、
  ALG（FTP のアクティブモード）、IPsec の AH と NAT トラバーサル、IPv6 では NAT を使わない考え方（NPTv6 は別物）。
  家庭の NAPT の流れは web、NAT のタイプと NAT 越えは game、CGN と NAT64 は nat64・dualstack が受け持つので、ここでは深入りしない。
  例の値は私設アドレスと、RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、RFC 3849 の 2001:db8::/32、
  RFC 7042 の MAC 00:00:5E:00:53:xx を使う。

  この例の値
    社内LAN 192.168.10.0/24・2001:db8:10::/64（ルーター g0/0 .1・fe80::1）
      PC-A 192.168.10.11・2001:db8:10::11（MAC :11）  PC-B 192.168.10.12・2001:db8:10::12（MAC :12）
      公開サーバー 192.168.10.20・2001:db8:10::20（MAC :20）  ほかの PC は .13〜.60 の 48台
    ISP からもらった 203.0.113.0/28（ISP ルーター .1・会社のルーター g0/1 .2・公開サーバー用 .5・プール用 .8〜.11）
      IPv6 の WAN 2001:db8:ffff:1::/64（ISP ::1・会社 ::2）
    MAC：ルーター g0/0 :01・g0/1 :02、ISP ルーター 会社側 :03・東京側 :04、IX のルーター ISP 側 :05・東京側 :06
    東京：Web サーバー 198.51.100.80・2001:db8:80::80（MAC :80）  FTP サーバー 198.51.100.21・2001:db8:80::21（MAC :21）
          本社の VPN 装置 198.51.100.50・2001:db8:80::50（MAC :50）  取引先の PC 192.0.2.30・2001:db8:2::30（MAC :30）

  ルーターの設定
    interface g0/0 → ip nat inside        interface g0/1 → ip nat outside
    access-list 1 permit 192.168.10.0 0.0.0.255
    ip nat inside source list 1 interface g0/1 overload       … PAT（203.0.113.2 を 50台で分け合う）
    ip nat inside source static 192.168.10.20 203.0.113.5     … 公開サーバーのスタティック NAT
    ip route 0.0.0.0 0.0.0.0 203.0.113.1
    （前の設定：ip nat pool POOL4 203.0.113.8 203.0.113.11 netmask 255.255.255.240
                ip nat inside source list 1 pool POOL4         … overload なしのダイナミック NAT）
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const NATCONS = { label: "Cisco「IP Addressing: NAT Configuration Guide（IOS XE 16）- Configuring NAT for IP Address Conservation」", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipaddr_nat/configuration/xe-16/nat-xe-16-book/iadnat-addr-consv.html" };
const NATALG = { label: "Cisco「IP Addressing: NAT Configuration Guide（IOS XE 16）- Using Application-Level Gateways with NAT」", href: "https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipaddr_nat/configuration/xe-16/nat-xe-16-book/iadnat-applvlgw.html" };
const NATFAQ = { label: "Cisco「Network Address Translation (NAT) Frequently Asked Questions」（PAT のポートの範囲 0-511・512-1023・1024-65535）", href: "https://www.cisco.com/c/en/us/support/docs/ip/network-address-translation-nat/26704-nat-faq-00.html" };
const NATORDER = { label: "Cisco「Understand the NAT Order of Operation」", href: "https://www.cisco.com/c/en/us/support/docs/ip/network-address-translation-nat/6209-5.html" };

export default {
  id: "pat",
  order: 71,
  title: "那覇の会社の50台の PC が、グローバルアドレス1つを PAT で分け合ってインターネットに出る",
  lead: "那覇の会社のルーターに ip nat inside／outside と ACL と overload を設定し、50台の PC が 203.0.113.2 の1つを分け合って東京の Web サーバーへ出るまで。同じポートがぶつかったときの付け替え、変換表とタイムアウト、公開サーバーのスタティック NAT、ping の識別子、FTP の ALG、IPsec の NAT トラバーサル。IPv6 は変換なしで端から端まで届くのと比べる。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "office", label: "那覇の会社の社内LAN", place: "naha", line: 0 },
    { id: "edge", label: "会社の出口（NAT ルーター）", place: "naha", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "naha", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "partner", label: "取引先", place: "tokyo", line: 0 },
    { id: "dc", label: "東京のデータセンター", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（会社は那覇、IX とデータセンターは東京・大手町あたり） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "会社とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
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
    NATCONS, NATALG, NATFAQ, NATORDER,
    RFC(1918, "私設アドレス"), RFC(3022, "Traditional NAT（Basic NAT と NAPT）"), RFC(2663, "NAT の用語と考慮点"),
    RFC(4787, "UDP の NAT の振る舞いの要件"), RFC(6146, "ステートフル NAT64（比べるため）"), RFC(2993, "NAT が設計に与える影響"),
    RFC(3715, "IPsec と NAT の両立の要件"), RFC(3948, "ESP の UDP カプセル化"), RFC(959, "FTP"),
    RFC(4864, "IPv6 のローカルネットワークの守り"), RFC(6296, "NPTv6"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(792, "ICMP"),
    RFC(4303, "ESP"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 那覇の会社の社内LAN ---------------- */
    {
      id: "pc", l: "PC-A", full: "PC-A（社員の PC）", zone: "office", col: 0, row: 0, icon: "device-desktop", t: false,
      d: "社員が使うパソコン。社内LAN の私設アドレスを持ち、ルーターをデフォルトゲートウェイにしてインターネットへ出る。",
      s: [RFC(1918, "私設アドレス")],
      r: "50台の代表。Web を見る・ping を打つ・FTP でファイルを取る・本社へ VPN を張る。どれも出口のルーターでアドレスが書き換わる。",
      c: [
        {
          id: "pc-addr", l: "IPアドレス", full: "IP アドレス（PC-A）", t: "IP アドレス", ly: "L3", v4: "192.168.10.11/24", v6: "2001:db8:10::11/64",
          r: "IPv4 では送信元に入る私設アドレス。外へ出るときルーターが 203.0.113.2 に置き換える。IPv6 はこのまま外へ出る。",
          c: [
            { id: "pc-private", l: "プライベートアドレス", tc: ["ccna"], ly: "L3", ip: 4, v: "192.168.10.0/24（RFC 1918）", r: "インターネットに経路が流れないので、このままでは返事が戻らない。だから NAT で正規のアドレスに変える。", rel: ["rt-il"] },
            { id: "pc-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:10::11", r: "IPv6 では PC 自身がインターネットで通じるアドレスを持つ。変換しなくても返事が戻る。", rel: ["rt-nonat6"] },
          ],
        },
        { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "外へのパケットはすべてルーターの g0/0 へ渡す。NAT が働くのはこのルーター。" },
        { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:10::/64 ＋ ::11", r: "RA のプレフィックスから自分のアドレスを作る。IPv6 では50台それぞれが別のグローバルアドレスを持つ。", rel: ["rt-ra"] },
        {
          id: "pc-port", l: "ポート番号", tc: ["ccna"], ly: "L4", v: "51000 → 443",
          r: "PAT は送信元ポートで50台を見分ける。PC-A の 51000 は空いていたので、外でも 51000 のまま。",
          rel: ["rt-portalloc"],
          c: [
            { id: "pc-ephem", l: "エフェメラルポート", ly: "L4", v: "49152〜65535 など", r: "OS が通信ごとに選ぶ送信元ポート。別の PC が同じ番号を選ぶこともあり、そのとき PAT が付け替える。" },
            { id: "pc-3way", l: "3 ウェイハンドシェイク", ly: "L4", r: "最初の SYN が出口を通るときに変換表の行ができ、SYN/ACK と ACK はその行で変換される。" },
            { id: "hdr-tcp", hdr: "tcp" },
          ],
        },
        {
          id: "pc-dns", l: "DNS の問い合わせ", t: false, ly: "L7", v: "UDP 51500 → 53",
          d: "名前から IP アドレスを調べる問い合わせ。ふつうは UDP の宛先ポート 53 で送り、答えも1つの UDP で返る。",
          s: [RFC(768, "UDP")],
          r: "UDP も PAT でポートごとに変換表の行ができる。1往復で終わるので、行は短いタイムアウトで消える。",
          rel: ["rt-udpto"],
          c: [
            { id: "pc-udp", l: "UDP", tc: ["ccna"], ly: "L4", r: "接続の始まりも終わりもないので、NAT は「しばらく使われなかったら消す」しかない。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        {
          id: "pc-ping", l: "ping", tc: ["ccna"], ly: "L3", ip: 4, v: "ping 198.51.100.80",
          r: "ICMP にはポート番号がない。PAT は Echo の識別子をポートの代わりにして、どの PC の ping かを見分ける。",
          rel: ["rt-icmpid"],
          c: [
            { id: "pc-echo", l: "echo と echo-reply", ly: "L3", v: "Type 8・Type 0、識別子 1", r: "返事の echo-reply にも同じ識別子が入って戻るので、ルーターは識別子で PC を引き当てる。", c: [{ id: "hdr-icmp4", hdr: "icmp4" }] },
            { id: "pc-trace", l: "traceroute", tc: ["ccna"], ly: "L3", r: "途中のルーターが返す Time Exceeded の中には元のパケットのヘッダーが入る。NAT はその中のアドレスとポートも戻して PC へ渡す。", rel: ["rt-icmperr"] },
          ],
        },
        {
          id: "pc-ftp", l: "FTP", tc: ["ccna"], ly: "L7", v: "制御 TCP 21",
          r: "東京の FTP サーバーから帳票を取る。データの中に自分の IP アドレスを書くので、NAT と相性が悪い。",
          rel: ["rt-ftpalg"],
          c: [
            {
              id: "pc-active", l: "アクティブモード", ly: "L7",
              r: "PC が「ここへつないで」と PORT コマンドで自分のアドレスとポートを伝え、サーバーがポート 20 から PC へデータの接続を張る。",
              c: [
                { id: "pc-portcmd", l: "PORT コマンド", t: false, ly: "L7", v: "PORT 192,168,10,11,200,10", d: "FTP のアクティブモードで、クライアントがデータの接続を待つ IP アドレスとポートを、10進の数6つで知らせるコマンド。最後の2つは上位と下位のバイトで、200×256＋10＝51210。", s: [RFC(959, "FTP")], r: "中身に私設アドレス 192.168.10.11 がそのまま書いてある。ALG が書き換えないと、サーバーは届かない住所へつなごうとする。" },
              ],
            },
            { id: "pc-passive", l: "パッシブモード", ly: "L7", r: "データの接続も PC から張る方式。PC から始まる通信なので、ALG がなくても PAT を通る。今のクライアントはこちらが標準。" },
          ],
        },
        {
          id: "pc-vpn", l: "IPsec", tc: ["ccna"], ly: "L3", v: "東京本社の VPN 装置 198.51.100.50 へ",
          r: "本社へ VPN を張る。NAT がアドレスを書き換えるので、AH は壊れ、ESP は NAT トラバーサルで UDP に包んで通す。",
          rel: ["rt-natt"],
          c: [
            { id: "pc-ah", l: "AH", ly: "L3", r: "完全性のチェックに外側の送信元・宛先アドレスも含める。NAT が送信元を変えると相手で検証に失敗するので、NAT とは根本から両立しない（RFC 3715）。", rel: ["vpn-icv"] },
            { id: "pc-esp", l: "ESP", ly: "L3", v: "IP プロトコル番号 50", r: "外側のアドレスは守らないので NAT で変えてよいが、ポート番号がない。PAT では戻りの ESP をどの PC へ返すか決められない。" },
          ],
        },
      ],
    },
    {
      id: "pc2", l: "PC-B", full: "PC-B（同じポートを選んだ PC）", zone: "office", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "別の社員のノート PC。PC-A と同じ社内LAN にいて、同じグローバルアドレスを分け合う。",
      s: [RFC(1918, "私設アドレス")],
      r: "たまたま PC-A と同じ送信元ポート 51000 を選ぶ。PAT が外側のポートを付け替えて見分ける。",
      c: [
        { id: "pc2-addr", l: "IPアドレス", full: "IP アドレス（PC-B）", t: "IP アドレス", ly: "L3", v4: "192.168.10.12/24", v6: "2001:db8:10::12/64", r: "inside local は PC-A と違うが、inside global は同じ 203.0.113.2 になる。" },
        { id: "pc2-port", l: "送信元ポート", full: "送信元ポート（PC-B）", t: false, ly: "L4", v: "51000（PC-A と同じ）", d: "パケットを送った側のポート番号。返事はこの番号宛てに戻る。", s: [RFC(9293, "TCP")], r: "外側の 203.0.113.2:51000 は PC-A が使っているので、ルーターは 203.0.113.2:1024 に付け替える。" },
        { id: "pc2-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "ルーターの DHCP サーバーから 192.168.10.12 をもらう。50台に配る範囲は ACL 1 の範囲の中に収める。", rel: ["rt-dhcp"] },
        {
          id: "pc2-many", l: "50台の PC", t: false, ly: "L4", v: "192.168.10.11〜.60",
          d: "社内LAN にいる社員の PC 全部。外から見ると、どれも1つのグローバルアドレスからの通信に見える。",
          s: [RFC(3022, "Traditional NAT")],
          r: "1台がブラウザで数十の接続を開くので、同時の変換は数千行になることもある。それでも1アドレスのポートで足りる。",
          rel: ["rt-portlimit"],
        },
      ],
    },
    {
      id: "pubsrv", l: "公開サーバー", full: "公開サーバー（会社の Web サイト）", zone: "office", col: 0, row: 2, icon: "server", t: false,
      d: "会社の案内ページを外に公開するサーバー。社内LAN の私設アドレスを持ち、ルーターのスタティック NAT で外から届くようにする。",
      s: [NATCONS],
      r: "外から通信が始まるので、通信のたびに作る PAT の行では受けられない。常に変換表に載るスタティック NAT を使う。",
      c: [
        { id: "pub-addr", l: "IPアドレス", full: "IP アドレス（公開サーバー）", t: "IP アドレス", ly: "L3", v4: "192.168.10.20（外からは 203.0.113.5）", v6: "2001:db8:10::20", r: "inside local は 192.168.10.20、inside global は 203.0.113.5。1対1で固定。", rel: ["rt-static"] },
        { id: "pub-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "取引先が https://www.example.jp/ を開くと、203.0.113.5:443 宛てに届く。" },
        { id: "pub-split", l: "スプリット DNS", ly: "L7", v: "社内向け 192.168.10.20・社外向け 203.0.113.5", r: "社内の PC には内側のアドレスを答えれば、NAT で折り返さずに直接届く。", rel: ["rt-hairpin"] },
      ],
    },
    {
      id: "sw", l: "L2スイッチ", zone: "office", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "50台の PC と公開サーバーをルーターの g0/0 につなぐ。アドレスは書き換えない。",
      c: [
        { id: "sw-table", l: "MAC アドレステーブル", ly: "L2", v: "00:00:5E:00:53:11 → ポート1 など", r: "宛先 MAC のポートだけにフレームを出す。NAT の前なので、ここでは送信元は私設アドレスのまま。", c: [{ id: "hdr-eth", hdr: "eth" }] },
        { id: "sw-access", l: "アクセスポート", ly: "L2", r: "PC ごとに1ポート。全部同じ VLAN で、同じ 192.168.10.0/24 に入る。" },
        { id: "sw-vlan", l: "VLAN", ly: "L2", v: "VLAN 10", r: "社内LAN は1つの VLAN。ここを流れるのは全部 NAT の inside 側の通信。", c: [
          { id: "sw-bdomain", l: "ブロードキャストドメイン", ly: "L2", r: "DHCP の探索はこの中だけに届く。ルーターの g0/0 で区切られ、NAT の外へは出ない。" },
        ] },
      ],
    },

    /* ---------------- 会社の出口 ---------------- */
    {
      id: "rt", l: "NATルーター", full: "ルーター（会社の出口・NAT）", zone: "edge", col: 0, row: 1, icon: "router", t: "ルーター",
      r: "社内LAN（inside）と ISP（outside）の境目で、送信元のアドレスとポートを書き換え、変換表に覚えて戻りを元に戻す。このシナリオの主役。",
      c: [
        {
          id: "rt-if", l: "インタフェース", tc: ["ccna"], ly: "L3", v4: "g0/0 192.168.10.1（社内）・g0/1 203.0.113.2（ISP）", v6: "g0/0 2001:db8:10::1・g0/1 2001:db8:ffff:1::2",
          r: "NAT は inside と outside の間を通るパケットだけを変換する。どちら側かはインタフェースごとに決める。",
          c: [
            { id: "rt-inside", l: "ip nat inside", t: "ip nat inside / ip nat outside", ly: "L3", ip: 4, v: "interface g0/0 → ip nat inside", r: "社内LAN 側。ここから入って outside へ出るパケットの送信元を変える。" },
            { id: "rt-outside", l: "ip nat outside", t: "ip nat inside / ip nat outside", ly: "L3", ip: 4, v: "interface g0/1 → ip nat outside", r: "ISP 側。ここから入る戻りのパケットの宛先を、変換表で元に戻す。" },
            {
              id: "rt-default", l: "デフォルトルート", tc: ["ccna"], ly: "L3", v4: "ip route 0.0.0.0 0.0.0.0 203.0.113.1", v6: "::/0 → 2001:db8:ffff:1::1",
              r: "行きは経路を引いてから変換するので、出口が outside の g0/1 でないと変換されない。",
              c: [{ id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを越えるので1減る。NAT はアドレスとポートを変えるが、TTL の扱いはふつうのルーティングと同じ。" }],
            },
            {
              id: "rt-order", l: "NAT の処理順", ly: "L3", v: "行き：入力 ACL → ルーティング → NAT ／ 戻り：入力 ACL → NAT → ルーティング",
              r: "戻りは先に宛先を 192.168.10.11 に戻してから経路を引く。だから社内への経路で g0/0 へ出せる。",
              c: [{ id: "rt-aclinout", l: "入力 ACL と出力 ACL", ly: "L3", v: "g0/1 in：permit tcp any host 203.0.113.5 eq 443", r: "outside の in の ACL は NAT の前に見るので、公開サーバーへの許可は inside global の 203.0.113.5 で書く。" }],
            },
          ],
        },
        {
          id: "rt-nat", l: "NAT", tc: ["ccna"], ly: "L3", ip: 4,
          r: "通り抜けるパケットの IP アドレスを書き換える。この会社では ISP からもらった16個のアドレスで、50台と公開サーバーを外につなぐ。",
          c: [
            {
              id: "rt-4addr", l: "NAT の4つのアドレス", t: false, ly: "L3",
              d: "Cisco が NAT で使うアドレスの呼び方。inside／outside は「どちらのホストのアドレスか」、local／global は「内側と外側のどちらから見た形か」を表す。",
              s: [NATCONS, RFC(2663, "NAT の用語と考慮点")],
              r: "show ip nat translations の4列がこの順に並ぶ。2語に分けて読む。",
              c: [
                { id: "rt-il", l: "inside local アドレス", ly: "L3", v: "192.168.10.11", r: "PC-A に実際に設定されているアドレス。社内で見える、変換前の送信元。" },
                { id: "rt-ig", l: "inside global アドレス", ly: "L3", v: "203.0.113.2（公開サーバーは 203.0.113.5）", r: "外から見た PC-A のアドレス。50台がこの1つを分け合う。" },
                { id: "rt-ol", l: "outside local アドレス", ly: "L3", v: "198.51.100.80", r: "社内から見た Web サーバーのアドレス。外側は変換しないので、outside global と同じ値。" },
                { id: "rt-og", l: "outside global アドレス", ly: "L3", v: "198.51.100.80", r: "Web サーバーに持ち主が実際に設定しているアドレス。" },
              ],
            },
            {
              id: "rt-isnat", l: "inside source NAT", ly: "L3", v: "ip nat inside source …",
              r: "内側のホストの送信元を変える形。行きで送信元を、戻りで宛先を書き換える。この会社の設定は全部これ。",
              c: [
                { id: "rt-osnat", l: "outside source NAT", ly: "L3", r: "外側のホストのアドレスを社内では別の形に見せる。このときだけ outside local と outside global が違う値になる。今回は使わない。" },
                { id: "rt-twice", l: "Twice NAT", ly: "L3", r: "送信元と宛先の両方を変える。合併した会社どうしでアドレスが重なったときなどに使う。" },
              ],
            },
            { id: "rt-basic", l: "Basic NAT", ly: "L3", r: "アドレスだけを変える NAT（スタティック・ダイナミック）。ポートまで変える PAT とあわせて Traditional NAT と呼ぶ（RFC 3022）。" },
            { id: "rt-global", l: "正規アドレス", ly: "L3", v: "203.0.113.0/28", r: "ISP から割り当てられた16個。inside global にはこの中のアドレスを使う。" },
            {
              id: "rt-addrsave", l: "アドレスの節約", t: false, ly: "L3",
              d: "IPv4 のアドレスが足りないため、多くの内側のホストに少ない正規アドレスを使い回させること。NAT のいちばんの目的。",
              s: [RFC(1918, "私設アドレス"), RFC(3022, "Traditional NAT")],
              r: "50台に1つずつ正規アドレスを配る代わりに、PAT で1つを分け合う。残りは公開サーバーなどに回せる。",
            },
            { id: "rt-cksum", l: "チェックサムの再計算", ly: "L3", r: "送信元を変えたら IP ヘッダーのチェックサムと、疑似ヘッダーを含む TCP・UDP のチェックサムも直す。差の分だけ足せば済む。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
          ],
        },
        {
          id: "rt-static", l: "スタティック NAT", ly: "L3", ip: 4, v: "ip nat inside source static 192.168.10.20 203.0.113.5",
          r: "公開サーバーを 203.0.113.5 に1対1で固定する。設定したときから変換表に載っているので、外から通信を始められる。",
          rel: ["pub-addr", "partner-syn"],
          c: [
            { id: "rt-simple", l: "simple エントリー", ly: "L3", v: "--- 203.0.113.5  192.168.10.20  ---  ---", r: "スタティックの土台の行。相手もポートもなく、タイムアウトで消えない。" },
            { id: "rt-staticpat", l: "スタティック PAT", ly: "L4", v: "ip nat inside source static tcp 192.168.10.20 443 203.0.113.2 443", r: "正規アドレスが1つしかなければ、ポート 443 だけを公開サーバーへ向ける（ポートフォワード）。" },
            { id: "rt-hairpin", l: "ヘアピン", ly: "L3", r: "社内の PC が 203.0.113.5 を開くと、ルーターが外へ出さずに社内へ折り返す必要がある。スプリット DNS ならこれに頼らずに済む。" },
          ],
        },
        {
          id: "rt-dynamic", l: "ダイナミック NAT", ly: "L3", ip: 4, v: "ip nat inside source list 1 pool POOL4",
          r: "前の設定。通信を始めた PC に、プールの空いたアドレスを1対1で貸す。同時に外へ出られるのはプールの4台まで。",
          c: [
            { id: "rt-pool", l: "NAT プール", ly: "L3", v: "ip nat pool POOL4 203.0.113.8 203.0.113.11 netmask 255.255.255.240", r: "貸し出す正規アドレスの範囲。最初と最後のアドレスで書く。", c: [
              { id: "rt-mask", l: "サブネットマスク", ly: "L3", v: "255.255.255.240（/28）", r: "プールのアドレスが入るネットワークの大きさ。ISP からもらった 203.0.113.0/28 に合わせる（prefix-length 28 でもよい）。" },
            ] },
            { id: "rt-exhaust", l: "プールの枯渇", ly: "L3", r: "5台目の PC はアドレスを借りられず、パケットが捨てられる。overload を足せば4つのアドレスをポートで分け合える。" },
          ],
        },
        {
          id: "rt-pat", l: "PAT", ly: "L4", ip: 4, v: "ip nat inside source list 1 interface g0/1 overload",
          r: "50台の送信元を 203.0.113.2 の1つにまとめ、送信元ポートで見分ける。overload の1語でダイナミック NAT が PAT になる。",
          c: [
            { id: "rt-ifover", l: "インタフェースオーバーロード", ly: "L4", v: "interface g0/1 overload", r: "プールを作らず、outside の g0/1 のアドレス 203.0.113.2 を使う。ISP がアドレスを変えても設定を直さずに済む。" },
            {
              id: "rt-natacl", l: "NAT で使う ACL", ly: "L3", v: "access-list 1 permit 192.168.10.0 0.0.0.255",
              r: "どの送信元を変換するかを選ぶ。パケットを捨てるためではなく、変換する範囲を決めるための ACL。",
              c: [
                { id: "rt-wild", l: "ワイルドカードマスク", ly: "L3", v: "0.0.0.255", r: "192.168.10.0〜192.168.10.255 の全部に合う。50台も公開サーバーもこの範囲に入る。" },
                { id: "rt-implicit", l: "暗黙の deny", ly: "L3", r: "ACL に合わない送信元は変換されない。あとから 192.168.11.0/24 を足したら、ACL にも行を足す。" },
                { id: "rt-permitany", l: "permit any を避ける", t: false, ly: "L3", d: "NAT の ACL に permit any のような広すぎる条件を書くと、ルーター自身の通信や戻りのパケットまで変換の対象になり、思わぬ動きや負荷の原因になる。Cisco の手引きは使わないよう注意している。", s: [NATCONS], r: "範囲は社内LAN の /24 だけに絞って書く。" },
              ],
            },
            {
              id: "rt-portalloc", l: "PAT のポートの割り当て", ly: "L4", v: "0〜511・512〜1023・1024〜65535",
              r: "まず元の送信元ポートをそのまま使い、ふさがっていれば同じ範囲の先頭から空きを探す。PC-B の 51000 は 1024 に変わる。",
              c: [
                { id: "rt-portpres", l: "ポートの保持", t: false, ly: "L4", v: "PC-A の 51000 → 51000", d: "NAT が、内側で使われていた送信元ポートを外側でもできるだけそのまま使うこと。RFC 4787 は port preservation と呼ぶ。", s: [RFC(4787, "UDP の NAT の振る舞いの要件"), NATFAQ], r: "PC-A のポートは空いていたので変わらない。PAT は必ずポートを変えるわけではない。" },
                { id: "rt-portlimit", l: "ポートの数の上限", t: false, ly: "L4", v: "1アドレスで TCP・UDP それぞれ約6.4万", d: "ポート番号は16ビットなので、1つの外側アドレスで同時に区別できる組は、プロトコルごとに 65536 個ほどが上限になる。使えない番号を除くとそれより少ない。", s: [RFC(3022, "Traditional NAT"), NATFAQ], r: "50台なら1台あたり千を超える。数千台を1つに詰めるとあふれるので、プールに overload を付けてアドレスを増やす。" },
                { id: "rt-nonpat", l: "ポートのないプロトコル", t: false, ly: "L4", d: "TCP・UDP・ICMP 以外（ESP や GRE など）は見分けるポートや識別子がないので、PAT では多くのホストで1つのアドレスを分け合えない。", s: [NATCONS], r: "ESP をそのまま送ると、2台目からは戻りを返す先が決められない。NAT トラバーサルで UDP に包む理由。" },
              ],
            },
            {
              id: "rt-icmpid", l: "ICMP Query ID", ly: "L3", v: "PC-A 1 → 1、PC-B 1 → 2（例）",
              r: "ping にはポートがないので、Echo の識別子をポートの代わりに書き換えて見分ける。変えたら ICMP のチェックサムも直す。",
              c: [{ id: "rt-icmperr", l: "ICMP エラーの中の変換", t: false, ly: "L3", d: "Time Exceeded や到達不能などの ICMP エラーには、元のパケットの IP ヘッダーと先頭8バイトが入る。NAT は外側のヘッダーだけでなく、この中のアドレスとポートも変換表で元に戻す。", s: [RFC(3022, "Traditional NAT"), RFC(792, "ICMP")], r: "traceroute の答えや PMTUD の知らせが、ちゃんと元の PC に届く。" }],
            },
            {
              id: "rt-mapping", l: "マッピングの振る舞い", ly: "L4",
              r: "同じ PC の同じポートは、宛先が変わっても同じ外側のポートを使うのが望ましい（RFC 4787 の Endpoint-Independent Mapping）。",
              c: [
                { id: "rt-filter", l: "フィルタリングの振る舞い", ly: "L4", r: "外から来たパケットを、PC が前に送った相手からのものだけ通すか。変換表にない通信は戻せないので捨てる。" },
                { id: "rt-stun", l: "STUN", ly: "L7", r: "Web 会議などは、外から自分がどのアドレス:ポートに見えるかを STUN で調べる。マッピングが安定していないと働かない。" },
              ],
            },
          ],
        },
        {
          id: "rt-table", l: "変換表", ly: "L4", ip: 4,
          r: "inside local と inside global の対応を覚える表。戻りのパケットはこの表を引いて宛先を元に戻す。表にない戻りは届けられない。",
          c: [
            { id: "rt-extended", l: "extended エントリー", ly: "L4", v: "tcp 203.0.113.2:1024  192.168.10.12:51000  198.51.100.80:443  198.51.100.80:443", r: "PAT の行。プロトコル・アドレス:ポートまで持つので、同じ 203.0.113.2 でも行ごとに別の PC を指す。" },
            {
              id: "rt-show", l: "show ip nat translations", ly: "L4",
              r: "4列が Inside global・Inside local・Outside local・Outside global の順で出る。Inside global が先なのに注意。",
              c: [{ id: "rt-verbose", l: "show ip nat translations verbose", ly: "L4", r: "行ごとに、できてからの時間・最後に使われてからの時間・消えるまでの残りが出る。" }],
            },
            {
              id: "rt-stats", l: "show ip nat statistics", ly: "L4", v: "Total active translations: 103 (1 static, 102 dynamic; 102 extended)",
              r: "inside と outside のインタフェース、行の数、Hits と Misses、使っている ACL とプールを一度に見る。",
              c: [
                { id: "rt-hits", l: "Hits と Misses", ly: "L4", r: "Hits は表で行が見つかった数、Misses は新しく作ろうとした数。プールの行の misses は割り当ての失敗。" },
                { id: "rt-clearstats", l: "clear ip nat statistics", ly: "L4", r: "数を 0 に戻し、通信を流して Hits が増えるかを見る。増えなければパケットが NAT のルールに合っていない。" },
              ],
            },
            {
              id: "rt-timeout", l: "変換のタイムアウト", ly: "L4", v: "ip nat translation timeout 86400（初期値 24 時間）",
              r: "使われなくなった行を消すまでの時間。消えると、その外側のポートはほかの PC が使えるようになる。",
              c: [
                { id: "rt-tcpto", l: "TCP の行の寿命", t: false, ly: "L4", d: "TCP の変換の行は、3ウェイハンドシェイクが終わらないうちは短い時間で、FIN や RST を見たあとも短い時間で消す。接続が続いている間は長く残す。", s: [NATFAQ, NATCONS], r: "Cisco の FAQ では、終わりかけの行は 60 秒で消す。長く黙る接続は、行が消えると戻りが届かなくなる。" },
                { id: "rt-udpto", l: "UDP の行の寿命", t: false, ly: "L4", v: "ip nat translation udp-timeout 300", d: "UDP には接続の終わりがないので、最後に使われてから決めた時間がたつと行を消す。RFC 4787 は2分より短くしてはならず、5分以上を勧める。", s: [RFC(4787, "UDP の NAT の振る舞いの要件"), NATCONS], r: "DNS の問い合わせの行は数分で消え、ポートが空く。" },
              ],
            },
            { id: "rt-clear", l: "clear ip nat translation", ly: "L4", v: "clear ip nat translation *", r: "ACL やプールを変えたあと、古い行を消してから試す。スタティックの行は消えない。" },
            { id: "rt-debug", l: "debug ip nat", ly: "L4", v: "NAT: s=192.168.10.11->203.0.113.2, d=198.51.100.80", r: "行きで s= が、戻りで d= が変わる2行がそろうかを見る。CPU を食うので最後の手段。" },
            {
              id: "rt-return", l: "戻りのパケット", t: false, ly: "L4", v: "宛先 203.0.113.2:1024 → 192.168.10.12:51000",
              d: "外から内側のホストへ返る応答。NAT は宛先のアドレス:ポートを変換表で引き、内側のアドレス:ポートに戻してから届ける。",
              s: [RFC(3022, "Traditional NAT"), NATORDER],
              r: "Web サーバーは 203.0.113.2 しか知らない。ポートが 1024 なので PC-B 宛てだと分かる。",
            },
            { id: "rt-log", l: "変換の記録", t: false, ly: "L4", d: "いつ、どの内側のアドレス:ポートを、どの外側のアドレス:ポートに変換したかを残すログ。外から見ると全員が同じアドレスなので、問い合わせを受けたときに誰の通信かを突き止めるのに要る。", s: [RFC(3022, "Traditional NAT")], r: "Web サーバーのログには 203.0.113.2 しか残らない。時刻とポートで社内のどの PC かを引き当てる。", rel: ["web-log"] },
          ],
        },
        { id: "rt-dhcp", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲 192.168.10.11〜.60", r: "50台に私設アドレスを配る。配る範囲は NAT の ACL 1 の範囲に入っていること。" },
        {
          id: "rt-alg", l: "ALG", ly: "L7", ip: 4,
          r: "データの中にアドレスやポートを書くアプリのために、NAT が中身まで書き換える。中身が暗号化されていると書き換えられない。",
          c: [
            {
              id: "rt-ftpalg", l: "FTP の ALG", t: false, ly: "L7", v: "PORT 192,168,10,11,200,10 → PORT 203,0,113,2,200,10",
              d: "NAT が FTP の制御の接続を見張り、PORT コマンドや PASV の応答に書かれたアドレスとポートを外側の値に書き換え、データの接続のための変換の行を先に作っておく機能。",
              s: [RFC(3022, "Traditional NAT"), NATALG],
              r: "サーバーが 203.0.113.2:51210 へつなぐと、作っておいた行で PC-A へ届く。",
              c: [{ id: "rt-seqadj", l: "シーケンス番号の調整", t: false, ly: "L4", d: "ALG が中身を書き換えて長さが変わったとき、その差の分だけ TCP のシーケンス番号と確認応答番号を以後ずっと直し続けること。", s: [RFC(3022, "Traditional NAT")], r: "「192,168,10,11」より「203,0,113,2」は2文字短い。直さないと TCP の番号がずれて接続が壊れる。" }],
            },
            { id: "rt-sipalg", l: "SIP と H.323 の ALG", t: false, ly: "L7", d: "IP 電話の呼び出し（SIP・H.323）の中身に書かれたアドレスとポートを書き換える ALG。IOS XE では初期値で有効。", s: [NATALG], r: "電話機を置くなら意識する。ALG が中途半端に書き換えて通話が片方向になることもある。" },
            { id: "rt-e2e", l: "端から端の原則", t: false, ly: "L3", d: "通信の中身や判断は両端のホストが受け持ち、途中のネットワークは運ぶだけにする考え方。NAT は途中でアドレスを書き換え、変換表という状態を持つので、この原則を崩す。", s: [RFC(2993, "NAT が設計に与える影響")], r: "外から社内の PC へは通信を始められず、アドレスを書くアプリや AH が壊れる。ALG はその場しのぎ。" },
            {
              id: "rt-natt", l: "NAT トラバーサル", ly: "L4", v: "UDP 4500",
              r: "ESP を UDP 4500 に包む。UDP にはポートがあるので、PAT が PC ごとに見分けられる。",
              c: [
                { id: "rt-natd", l: "NAT の検出", ly: "L4", r: "IKE の最初のやり取りでアドレスとポートのハッシュを比べ、途中に NAT があると分かったら UDP 4500 に切り替える。" },
                { id: "rt-ka", l: "NAT キープアライブ", ly: "L4", v: "既定 20 秒ごと", r: "黙っていると UDP の行がタイムアウトで消えるので、1バイトのパケットを送って行を残す。" },
                { id: "hdr-udpesp", hdr: "udpesp" },
              ],
            },
          ],
        },
        {
          id: "rt-nonat6", l: "NAT のない IPv6", t: false, ly: "L3", ip: 6,
          d: "IPv6 はアドレスが十分にあるので、ホストごとにグローバルアドレスを配り、変換せずに通信させる考え方。NAT に期待された守りは、ステートフルなファイアウォールや一時アドレスで別に実現する（RFC 4864）。",
          s: [RFC(4864, "IPv6 のローカルネットワークの守り")],
          r: "IPv6 では ip nat も変換表もない。ルーターは MAC とホップリミットだけ変えて転送する。",
          c: [
            { id: "rt-ra", l: "RA", ly: "L3", v: "プレフィックス 2001:db8:10::/64", r: "社内LAN にプレフィックスを配る。50台が同じ /64 からそれぞれ別のアドレスを作る。" },
            { id: "rt-spi", l: "ステートフルインスペクション", ly: "L4", r: "外から始まる通信を止め、社内から始めた通信の戻りだけを通す。NAT がなくても「外から入れない」守りはこれで作る。" },
            { id: "rt-temp", l: "一時アドレス", ly: "L3", r: "外へ出るときに乱数のアドレスを使えば、どの PC かを外から追いにくい。NAT の「隠す」効果の代わり。" },
            { id: "rt-ula", l: "ユニークローカルアドレス", ly: "L3", v: "fd00::/8 など（FC00::/7 の範囲）", r: "社内だけの通信に使う IPv6 アドレス。外へ出るときは GUA を使うので、IPv4 の私設アドレスと違い NAT は要らない。" },
            {
              id: "rt-nptv6", l: "NPTv6", t: false, ly: "L3",
              d: "IPv6 のプレフィックスだけを1対1で付け替える、状態を持たない変換（RFC 6296、実験的）。ポートは変えず、チェックサムが変わらないように計算するので、NAT とは別物。",
              s: [RFC(6296, "NPTv6")],
              r: "回線を複数持つ拠点などで使うことがある。アドレスの節約のための仕組みではない。",
            },
            {
              id: "rt-nat64", l: "NAT64", tc: ["ccna"], ly: "L3",
              r: "IPv6 だけの端末を IPv4 のサーバーにつなぐ翻訳（RFC 6146）。IPv4 側を分け合う点は PAT と同じだが、ヘッダーそのものを作り直す。",
              c: [
                { id: "rt-dns64", l: "DNS64", tc: ["ccna"], ly: "L7", r: "AAAA がない名前に、IPv4 アドレスを埋め込んだ AAAA を作って答え、NAT64 へ向かわせる。" },
                { id: "rt-cgn", l: "CGN", ly: "L3", r: "ISP の網の中の PAT。この会社は正規アドレスをもらっているので通らないが、家庭の回線では会社の PAT の外でもう一度変換されることがある。", c: [
                  { id: "rt-nat444", l: "NAT444", ly: "L3", r: "家のルーターと CGN で2回変換する形。外から内側へ通信を始めるのはさらに難しい。" },
                ] },
                { id: "rt-shared", l: "共有アドレス空間", ly: "L3", v: "100.64.0.0/10", r: "CGN と契約者の間で使う範囲。この会社は ISP から正規アドレスをもらっているので使っていない。" },
              ],
            },
          ],
        },
      ],
    },

    /* ---------------- プロバイダ ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "router", t: false,
      d: "契約者の回線を収容し、インターネットへ中継するプロバイダのルーター。",
      s: [RFC(791, "IPv4")],
      r: "会社に 203.0.113.0/28 を割り当て、その経路をインターネットに広告する。私設アドレスの送信元は受け付けない。",
      c: [
        { id: "isp-alloc", l: "割り当てたアドレス", t: false, ly: "L3", v4: "203.0.113.0/28", v6: "WAN 2001:db8:ffff:1::/64・社内LAN 2001:db8:10::/64", d: "プロバイダが契約者に使わせるアドレスの範囲。プロバイダはその範囲への経路を持ち、戻りのパケットを契約者へ届ける。", s: [RFC(1918, "私設アドレス")], r: "戻りの宛先 203.0.113.2 や 203.0.113.5 は、この経路で会社へ届く。" },
        { id: "isp-rtable", l: "ルーティングテーブル", tc: ["ccna"], ly: "L3", v: "S 203.0.113.0/28 via 会社の回線", r: "192.168.10.0/24 への経路はない。だから変換されずに出た私設アドレスのパケットには、返事が戻れない。" },
        { id: "isp-bcp38", l: "BCP 38", ly: "L3", r: "契約者から届くパケットのうち、割り当てた範囲の外の送信元（私設アドレスを含む）は捨てる。NAT の付け忘れはここで止まる。", c: [
          { id: "isp-urpf", l: "uRPF", ly: "L3", r: "送信元への経路が届いたインタフェースの先にあるかを確かめて捨てる仕組み。BCP 38 をルーターで手軽に実現する。" },
        ] },
        { id: "isp-ttl", l: "TTL", full: "TTL（ISP ルーター）", ly: "L3", v: "63 → 62", r: "ISP のルーターでも1減る。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "IXのルーター", full: "インターネットのルーター（IX）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "ISP とデータセンターの経路を BGP で交換し、那覇から東京までパケットを運ぶ。アドレスは書き換えない。",
      c: [
        {
          id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3",
          d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。",
          s: [RFC(4271, "BGP-4")],
          r: "ISP は 203.0.113.0/24 などを広告する。私設アドレスの経路はインターネットには流れない。",
          c: [{ id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "沖縄の ISP と東京のデータセンターは、大手町の IX などでつながっている。" }],
        },
        { id: "core-hop", l: "ホップ", t: false, ly: "L3", d: "パケットがルーターを1台通ること。経路の長さを通るルーターの台数で数える。", s: [RFC(791, "IPv4")], r: "インターネットのルーターを何台か通るので、東京に着くころには TTL が 55 ほどに減っている。" },
      ],
    },
    {
      id: "partner", l: "取引先のPC", full: "取引先の PC（東京）", zone: "partner", col: 0, row: 1, icon: "users-group", t: false,
      d: "会社の外から、会社の公開サーバーを見る取引先のパソコン。",
      s: [RFC(791, "IPv4")],
      r: "外から通信を始める側。スタティック NAT があるので、203.0.113.5 宛てで公開サーバーに届く。",
      c: [
        { id: "partner-addr", l: "IPアドレス", full: "IP アドレス（取引先）", t: "IP アドレス", ly: "L3", v4: "192.0.2.30", v6: "2001:db8:2::30", r: "公開サーバーから見た outside global（＝ outside local）。" },
        { id: "partner-a", l: "Aレコード", ly: "L7", ip: 4, v: "www.example.jp → 203.0.113.5", r: "社外向けの DNS は inside global の 203.0.113.5 を答える。" },
        { id: "partner-syn", l: "SYN", full: "SYN（取引先から）", ly: "L4", v: "192.0.2.30:52000 → 203.0.113.5:443", r: "外から始まる最初のパケット。PAT の行は内側から始めないとできないので、スタティック NAT がないと捨てられる。" },
      ],
    },

    /* ---------------- 東京のデータセンター ---------------- */
    {
      id: "web", l: "Webサーバー", full: "Web サーバー（www.example.com）", zone: "dc", col: 0, row: 0, icon: "world-www", t: false,
      d: "社員がよく見る東京の Web サイトのサーバー。HTTPS で応答する。",
      s: [RFC(9293, "TCP")],
      r: "50台の PC からの接続は、全部 203.0.113.2 から来たように見える。返事は 203.0.113.2 の各ポートへ返す。",
      c: [
        { id: "web-addr", l: "IPアドレス", full: "IP アドレス（Web サーバー）", t: "IP アドレス", ly: "L3", v4: "198.51.100.80", v6: "2001:db8:80::80", r: "NAT の4つの呼び方では outside global。外側は変換しないので outside local も同じ。", rel: ["rt-og"] },
        { id: "web-https", l: "HTTPS", full: "HTTPS（Web サーバー）", ly: "L7", v: "TCP 443", r: "送信元が同じ 203.0.113.2 でも、送信元ポートが違えば別の TCP 接続として扱う。", c: [
          { id: "web-5tuple", l: "5 タプル", ly: "L4", v: "TCP・203.0.113.2:1024・198.51.100.80:443", r: "接続は送信元・宛先のアドレスとポート、プロトコルの5つで見分ける。PAT はこのうち送信元ポートを変えて、50台の接続が重ならないようにする。" },
        ] },
        {
          id: "web-log", l: "アクセスログ", t: false, ly: "L7", v: "203.0.113.2 - - [26/Dec/2026:10:00:00 +0900] \"GET / HTTP/1.1\" 200",
          d: "Web サーバーが要求ごとに、送信元のアドレス・時刻・要求・応答の番号を書き残す記録。",
          s: [RFC(9293, "TCP")],
          r: "50台が全部 203.0.113.2 と記録される。アドレスで回数を制限するサイトでは、1台の使いすぎで会社全体が止められることもある。",
          rel: ["rt-log"],
        },
      ],
    },
    {
      id: "ftp", l: "FTPサーバー", full: "FTP サーバー（帳票の置き場）", zone: "dc", col: 0, row: 1, icon: "folders", t: false,
      d: "取引先が帳票を置く東京のファイルサーバー。FTP で受け渡しをする。",
      s: [RFC(959, "FTP")],
      r: "アクティブモードでは、サーバーから PC へデータの接続を張りに来る。宛先は PORT コマンドに書かれたアドレス。",
      c: [
        { id: "ftp-ctl", l: "制御の接続", t: false, ly: "L7", v: "TCP 21", d: "FTP でコマンドと応答をやり取りする TCP の接続。クライアントからサーバーの 21 番へ張る。", s: [RFC(959, "FTP")], r: "PORT コマンドはこの接続で届く。ALG はここを見張る。" },
        { id: "ftp-data", l: "データの接続", t: false, ly: "L7", v: "198.51.100.21:20 → 203.0.113.2:51210", d: "FTP でファイルや一覧を運ぶ TCP の接続。アクティブモードではサーバーの 20 番からクライアントへ、パッシブモードではクライアントから張る。", s: [RFC(959, "FTP")], r: "外から始まる接続なので、ALG が先に変換の行を作っていないと NAT で捨てられる。" },
        { id: "ftp-pasv", l: "PASV の応答", t: false, ly: "L7", v: "227 Entering Passive Mode (198,51,100,21,195,80)", d: "パッシブモードで、サーバーがデータの接続を待つアドレスとポートを知らせる応答。クライアントはそこへ接続を張る。", s: [RFC(959, "FTP")], r: "このサーバーは NAT の後ろにないので書き換えは要らない。サーバー側が NAT の内側なら、その NAT の ALG がここを書き換える。" },
        { id: "ftp-reply", l: "FTP の応答コード", ly: "L7", v: "425 Can't open data connection", r: "データの接続が張れないと 425 が返る。NAT の問題を疑う手がかり。" },
        { id: "ftp-ftps", l: "FTPS", ly: "L7", r: "制御の接続を TLS で暗号化すると、ALG は PORT の中身を読めない。だからパッシブモードと組み合わせる。" },
      ],
    },
    {
      id: "vpn", l: "VPN装置", full: "本社の VPN 装置", zone: "dc", col: 0, row: 2, icon: "shield-lock", t: false,
      d: "東京本社の入口で IPsec のトンネルを受ける装置。",
      s: [RFC(3948, "ESP の UDP カプセル化")],
      r: "那覇の PC との IKE で途中の NAT に気づき、ESP を UDP 4500 に包んでやり取りする。",
      c: [
        { id: "vpn-ike", l: "IKE", ly: "L7", v: "UDP 500 → NAT が分かったら UDP 4500", r: "最初は UDP 500 で始め、NAT の検出で NAT がいると分かると、以後は UDP 4500 に移る。" },
        { id: "vpn-sa", l: "IPsec SA", ly: "L3", v: "SPI 0x1001", r: "ESP のパケットは SPI で SA を見分ける。UDP に包んでも中の SPI は変わらない。" },
        { id: "vpn-nonesp", l: "Non-ESP Marker", ly: "L4", r: "UDP 4500 で IKE を送るときは先頭4バイトを 0 にし、SPI で始まる ESP と見分ける。" },
        { id: "vpn-icv", l: "ICV", ly: "L3", r: "AH の ICV は外側の IP アドレスを含めて計算するので、NAT で送信元が変わると合わず、パケットは捨てられる。" },
        { id: "vpn-tunnel", l: "トンネルモード", ly: "L3", r: "元のパケットを丸ごと包み、外側に新しい IP ヘッダーを付ける。NAT が変えるのは外側の送信元だけ。" },
        { id: "vpn-transport", l: "トランスポートモード", ly: "L3", r: "元の IP ヘッダーをそのまま使う。TCP・UDP のチェックサムが元のアドレスで計算されているので、NAT を越えると受け手で直す手当てが要る（RFC 3948）。" },
        { id: "vpn-dpd", l: "DPD", ly: "L7", r: "相手が生きているかを確かめる仕組み。NAT キープアライブは行を残すためのもので、目的が違う。" },
      ],
    },
  ],

  links: [
    ["pc", "sw"], ["pc2", "sw"], ["pubsrv", "sw"], ["sw", "rt"], ["rt", "isprt"], ["isprt", "core"],
    ["core", "web"], ["core", "ftp"], ["core", "vpn"], ["core", "partner"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "PC-A を社内LAN につなぐ。IPv4 は DHCP で 192.168.10.11/24、IPv6 は RA から 2001:db8:10::11 を作り、ゲートウェイはルーター。", path: ["pc", "sw", "rt"], on: ["pc-addr", "pc-gw", "pc-slaac", "rt-ra", "rt-dhcp", "sw-access"] },
    { ip: 4, t: "情シスがルーターの役割を決める。社内側の g0/0 に ip nat inside、ISP 側の g0/1 に ip nat outside。NAT はこの2つの間を通るパケットだけを変える。", path: ["rt"], on: ["rt-if", "rt-inside", "rt-outside", "rt-nat", "rt-4addr"] },
    { ip: 4, t: "変換する範囲を access-list 1 permit 192.168.10.0 0.0.0.255 で選び、ip nat inside source list 1 interface g0/1 overload で PAT にする。前のプール4つのダイナミック NAT から切り替えた。", path: ["rt"], on: ["rt-natacl", "rt-wild", "rt-implicit", "rt-permitany", "rt-pat", "rt-ifover", "rt-dynamic", "rt-pool", "rt-addrsave"] },
    { ip: 4, t: "公開サーバーは ip nat inside source static 192.168.10.20 203.0.113.5 で1対1に固定する。変換表にはこの行が最初から載る。", path: ["rt"], on: ["rt-static", "rt-simple", "rt-global", "pub-addr", "rt-staticpat"] },
    { ip: 6, t: "IPv6 には NAT の設定をしない。50台はそれぞれ 2001:db8:10::/64 のグローバルアドレスを持ち、ルーターはふつうに転送するだけ。外からの通信はステートフルなフィルターで止める。", path: ["rt"], on: ["rt-nonat6", "rt-spi", "rt-temp", "rt-ula", "pc-gua"] },
    { ip: 4, t: "PC-A が東京の Web サーバー 198.51.100.80 へ SYN を送る。ルーターは経路を引き、出口が outside の g0/1 なので変換する。51000 は空いていたので、送信元は 203.0.113.2:51000。", path: ["pc", "sw", "rt", "isprt", "core", "web"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "192.168.10.11", dip: "198.51.100.80", ttl: "64", sport: "51000", dport: "443", "NAT の呼び方": "送信元 = inside local" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "203.0.113.2", dip: "198.51.100.80", ttl: "63", sport: "51000", dport: "443", "NAT の呼び方": "送信元 = inside global", note: "PAT で送信元の IP が 203.0.113.2 に変わる。ポートは空いていたので元のまま。チェックサムも直す。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:04", sip: "203.0.113.2", dip: "198.51.100.80", ttl: "62", sport: "51000", dport: "443" },
      { seg: ["core", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:06", sip: "203.0.113.2", dip: "198.51.100.80", ttl: "55", sport: "51000", dport: "443", note: "インターネットのルーターの数だけ TTL が減る。アドレスとポートはもう変わらない。" },
    ], on: ["pc-port", "pc-ephem", "pc-3way", "rt-order", "rt-default", "rt-ttl", "rt-portpres", "rt-il", "rt-ig", "rt-cksum"] },
    { ip: 4, t: "変換表に extended の行が1つできる。Inside global 203.0.113.2:51000、Inside local 192.168.10.11:51000、Outside local と Outside global はどちらも 198.51.100.80:443。", path: ["rt"], on: ["rt-table", "rt-extended", "rt-show", "rt-4addr", "rt-il", "rt-ig", "rt-ol", "rt-og", "rt-isnat"] },
    { ip: 4, t: "PC-B もたまたま送信元 51000 で同じ Web サーバーへ SYN を送る。203.0.113.2:51000 は PC-A が使っているので、ルーターは同じ範囲（1024〜65535）の先頭の空き 1024 に付け替える。", path: ["pc2", "sw", "rt", "isprt", "core", "web"], pk: [
      { seg: ["pc2", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:12", sip: "192.168.10.12", dip: "198.51.100.80", ttl: "64", sport: "51000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "203.0.113.2", dip: "198.51.100.80", ttl: "63", sport: "1024", dport: "443", note: "送信元の IP に加えてポートも 51000 → 1024 に変わる。これで PC-A の行と見分けられる。" },
      { seg: ["core", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:06", sip: "203.0.113.2", dip: "198.51.100.80", ttl: "55", sport: "1024", dport: "443" },
    ], on: ["pc2-addr", "pc2-port", "rt-portalloc", "rt-pat", "rt-extended", "pc2-many", "web-5tuple"] },
    { ip: 4, t: "Web サーバーが PC-B へ SYN/ACK を返す。宛先は 203.0.113.2:1024。ルーターは outside の g0/1 で受け、先に変換表で宛先を 192.168.10.12:51000 に戻してから経路を引く。", path: ["web", "core", "isprt", "rt", "sw", "pc2"], pk: [
      { seg: ["web", "core"], dmac: "00:00:5E:00:53:06", smac: "00:00:5E:00:53:80", sip: "198.51.100.80", dip: "203.0.113.2", ttl: "64", sport: "443", dport: "1024" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:03", sip: "198.51.100.80", dip: "203.0.113.2", ttl: "56", sport: "443", dport: "1024" },
      { seg: ["rt", "pc2"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:01", sip: "198.51.100.80", dip: "192.168.10.12", ttl: "55", sport: "443", dport: "51000", note: "変換表を引いて宛先を inside local に戻す。ポートの 1024 が PC-B の行を指していた。" },
    ], on: ["rt-return", "rt-order", "rt-table", "web-https", "rt-filter"] },
    { ip: 6, t: "IPv6 で PC-A が 2001:db8:80::80 へ SYN を送る。ルーターは変換せず、MAC とホップリミットだけ変えて転送する。Web サーバーには PC-A 自身のアドレスが届く。", path: ["pc", "sw", "rt", "isprt", "core", "web"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "2001:db8:10::11", dip: "2001:db8:80::80", ttl: "64", sport: "51000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "2001:db8:10::11", dip: "2001:db8:80::80", ttl: "63", sport: "51000", dport: "443", note: "IPv6 では NAT がなく、アドレスもポートもそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["core", "web"], dmac: "00:00:5E:00:53:80", smac: "00:00:5E:00:53:06", sip: "2001:db8:10::11", dip: "2001:db8:80::80", ttl: "55", sport: "51000", dport: "443" },
    ], on: ["pc-gua", "rt-nonat6", "pc-port", "web-addr"] },
    { ip: 6, t: "PC-B も 51000 番で接続するが、送信元アドレスが 2001:db8:10::12 なので付け替えは要らない。戻りも宛先をそのまま見て届き、ルーターに変換表はない。", path: ["web", "core", "isprt", "rt", "sw", "pc2"], on: ["pc2-addr", "pc2-port", "rt-nonat6", "rt-spi"] },
    { ip: 4, t: "PC-A と PC-B が同じ識別子 1 で ping を打つ。ICMP にはポートがないので、PAT は PC-B の識別子を空いている番号（例 2）に書き換えて見分け、echo-reply の識別子で元に戻す。", path: ["pc2", "sw", "rt", "isprt", "core", "web"], pk: [
      { seg: ["pc2", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:12", sip: "192.168.10.12", dip: "198.51.100.80", ttl: "64", "ICMP": "Type 8（echo）", "識別子": "1" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "203.0.113.2", dip: "198.51.100.80", ttl: "63", "ICMP": "Type 8（echo）", "識別子": "2", note: "識別子 1 は PC-A の ping が使っているので、ポートの代わりに識別子を書き換える。ICMP のチェックサムも直す。" },
    ], on: ["pc-ping", "pc-echo", "rt-icmpid", "rt-icmperr", "pc-trace"] },
    { ip: 4, t: "PC-A が DNS を引く（UDP 53）。UDP にも PAT の行ができるが、接続の終わりがないので、udp-timeout の 300 秒使われなければ消えてポートが空く。", path: ["pc", "sw", "rt", "isprt"], on: ["pc-dns", "pc-udp", "rt-timeout", "rt-udpto", "rt-verbose"] },
    { ip: 4, t: "東京の取引先が www.example.jp を開く。DNS の答えは 203.0.113.5。SYN が outside の g0/1 に届き、スタティック NAT の行で宛先を 192.168.10.20 に戻して公開サーバーへ渡す。", path: ["partner", "core", "isprt", "rt", "sw", "pubsrv"], pk: [
      { seg: ["partner", "core"], dmac: "00:00:5E:00:53:06", smac: "00:00:5E:00:53:30", sip: "192.0.2.30", dip: "203.0.113.5", ttl: "64", sport: "52000", dport: "443" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:03", sip: "192.0.2.30", dip: "203.0.113.5", ttl: "56", sport: "52000", dport: "443", "ACL の判定": "g0/1 in：permit tcp any host 203.0.113.5 eq 443", note: "outside の in の ACL は NAT の前なので、宛先はまだ inside global。" },
      { seg: ["rt", "pubsrv"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:01", sip: "192.0.2.30", dip: "192.168.10.20", ttl: "55", sport: "52000", dport: "443", note: "スタティック NAT で宛先だけが inside local に変わる。ポートは変えない。" },
    ], on: ["partner-a", "partner-syn", "rt-static", "rt-aclinout", "pub-https", "partner-addr"] },
    { ip: 4, t: "社内の PC が 203.0.113.5 で公開サーバーを開こうとすると、NAT で折り返す（ヘアピン）必要がある。社内向けの DNS が 192.168.10.20 を答えれば、ルーターを通らずに届く。", path: ["pc", "sw", "pubsrv"], on: ["rt-hairpin", "pub-split"] },
    { ip: 4, t: "show ip nat translations で行を見て、show ip nat statistics で数を確かめる。50台で 102 行、1アドレスの TCP のポートは約6.4万なので十分に余る。", path: ["rt"], on: ["rt-show", "rt-stats", "rt-hits", "rt-clearstats", "rt-portlimit", "rt-extended", "rt-simple"] },
    { ip: 4, t: "PC-A が FTP のアクティブモードで帳票の一覧を頼む。制御の接続で PORT 192,168,10,11,200,10 を送ると、ルーターの ALG が 203,0,113,2,200,10 に書き換え、2文字短くなった分のシーケンス番号を直す。", path: ["pc", "sw", "rt", "isprt", "core", "ftp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "192.168.10.11", dip: "198.51.100.21", ttl: "64", sport: "51100", dport: "21", "FTP の中身": "PORT 192,168,10,11,200,10" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "203.0.113.2", dip: "198.51.100.21", ttl: "63", sport: "51100", dport: "21", "FTP の中身": "PORT 203,0,113,2,200,10", note: "ALG がデータの中身まで書き換え、ポート 51210 のための変換の行を先に作る。" },
    ], on: ["pc-ftp", "pc-active", "pc-portcmd", "rt-alg", "rt-ftpalg", "rt-seqadj", "ftp-ctl"] },
    { ip: 4, t: "FTP サーバーがポート 20 から 203.0.113.2:51210 へデータの接続を張る。ALG が作っておいた行で宛先を 192.168.10.11:51210 に戻し、一覧が届く。", path: ["ftp", "core", "isprt", "rt", "sw", "pc"], on: ["ftp-data", "rt-ftpalg", "rt-return", "pc-passive", "ftp-pasv", "rt-e2e"] },
    { ip: 4, t: "PC-A が本社の VPN 装置へ IPsec を張る。AH は外側のアドレスまで ICV で守るので、NAT が送信元を変えると検証に失敗する。ESP を使い、IKE の NAT の検出で途中の NAT に気づく。", path: ["pc", "sw", "rt", "isprt", "core", "vpn"], on: ["pc-vpn", "pc-ah", "vpn-icv", "pc-esp", "vpn-ike", "rt-natd", "rt-nonpat"] },
    { ip: 4, t: "以後は ESP を UDP 4500 に包む（NAT トラバーサル）。PAT は UDP のポートで PC を見分けられ、黙っている間も NAT キープアライブで行を残す。", path: ["pc", "sw", "rt", "isprt", "core", "vpn"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "192.168.10.11", dip: "198.51.100.50", ttl: "64", sport: "4500", dport: "4500", "SPI": "0x1001" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "203.0.113.2", dip: "198.51.100.50", ttl: "63", sport: "4500", dport: "4500", "SPI": "0x1001", note: "外側の UDP の送信元が変わるだけ。中の ESP（SPI と暗号文）には触れない。2台目の PC が来れば外側のポートが変わる。" },
      { seg: ["core", "vpn"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:06", sip: "203.0.113.2", dip: "198.51.100.50", ttl: "55", sport: "4500", dport: "4500", "SPI": "0x1001" },
    ], on: ["rt-natt", "rt-ka", "vpn-sa", "vpn-nonesp", "vpn-tunnel", "vpn-transport", "vpn-dpd", "pc-esp"] },
    { ip: 6, t: "IPv6 では同じ VPN を NAT なしで張る。途中で何も書き換わらないので、ESP をそのまま（IP プロトコル番号 50）送れ、UDP に包む必要もない。", path: ["pc", "sw", "rt", "isprt", "core", "vpn"], on: ["pc-esp", "pc-vpn", "rt-nonat6", "rt-e2e", "vpn-sa"] },
    { ip: 6, t: "比べる：IPv6 でもプレフィックスを付け替える NPTv6 はあるが、状態を持たない1対1の変換で、アドレスの節約のためではない。IPv6 だけの端末を IPv4 へ出す NAT64 も別の仕組み。", path: ["rt"], on: ["rt-nptv6", "rt-nat64", "rt-dns64"] },
    { t: "まとめ：IPv4 は NAT で1つのアドレスを50台で分け合えるが、外から始まる通信やアドレスを書くアプリは苦手で、ALG や NAT トラバーサルで補う。IPv6 は変換なしで端から端まで届く。", path: ["pc", "sw", "rt", "isprt", "core", "web"], on: ["rt-e2e", "rt-addrsave", "rt-log", "web-log", "rt-cgn", "rt-nat444", "rt-shared", "rt-mapping", "rt-stun"] },
  ],

  faults: [
    {
      id: "nat-inside-missing", l: "ip nat inside を付け忘れ、私設アドレスのまま外へ出る",
      after: 5,
      at: "rt",
      steps: [
        { ip: 4, t: "g0/0 に ip nat inside が付いていなかった。PC-A の SYN は inside から来たと見なされず、変換されないまま 192.168.10.11 を送信元にして g0/1 から出る。", path: ["pc", "sw", "rt", "isprt"], pk: [
          { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:11", sip: "192.168.10.11", dip: "198.51.100.80", ttl: "64", sport: "51000", dport: "443" },
          { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:03", smac: "00:00:5E:00:53:02", sip: "192.168.10.11", dip: "198.51.100.80", ttl: "63", sport: "51000", dport: "443", note: "送信元が私設アドレスのまま。変換表にも行はできない。" },
        ], on: ["rt-inside", "rt-outside", "pc-private"] },
        { ip: 4, t: "ISP ルーターは、割り当てた 203.0.113.0/28 の外の送信元を BCP 38 のフィルターで捨てる。仮に通っても、192.168.10.11 への経路はインターネットにないので返事は戻らない。", path: ["isprt"], on: ["isp-bcp38", "isp-urpf", "isp-rtable", "isp-alloc"] },
        { ip: 4, t: "PC-A は SYN を送り直した末にあきらめ、ブラウザは「接続がタイムアウトしました」（ERR_CONNECTION_TIMED_OUT）と出す。50台全部が同じ。", path: ["pc"], on: ["pc-port", "pc-addr"] },
        { ip: 6, t: "IPv6 では ip nat inside / outside は使わない。PC のアドレスがそのまま外で通じるので、付け忘れても IPv6 の通信は届く。この障害は IPv4 の NAT のときだけ起きる。", path: ["pc", "sw", "rt", "isprt", "core", "web"], on: [] },
      ],
      check: "show ip nat statistics の「Inside interfaces」に g0/0 が出ているか見る。show ip nat translations が空で、debug ip nat に何も出ないなら、inside／outside の付け忘れか ACL の範囲違いを疑う。",
    },
    {
      id: "pool-exhausted", l: "overload を付けず、プールの4つが尽きて5台目から出られない",
      after: 5,
      at: "rt",
      steps: [
        { ip: 4, t: "設定が前のまま ip nat inside source list 1 pool POOL4（overload なし）だった。朝から4台が通信を始め、203.0.113.8〜.11 の4つを1対1で借りている。", path: ["rt"], on: ["rt-dynamic", "rt-pool", "rt-simple"] },
        { ip: 4, t: "5台目の PC-B が SYN を送る。プールに空きがないので変換できず、ルーターはパケットを捨てる。プールの misses が増え、allocated は 100% になる。", path: ["pc2", "sw", "rt"], on: ["rt-exhaust", "rt-hits", "rt-stats", "pc2-addr"] },
        { ip: 4, t: "先に借りた4台は使えるのに、PC-B ではどのサイトも「接続がタイムアウトしました」と出る。だれかの行がタイムアウトで消えると急に使えるようになるので、症状が出たり消えたりする。", path: ["pc2"], on: ["pc2-many", "rt-timeout"] },
        { ip: 6, t: "IPv6 では NAT を使わないので、プールもポートの数も関係ない。PC-B も自分のグローバルな IPv6 アドレスのまま東京の Web サーバーへ届く。この障害は IPv4 の NAT のときだけ起きる。", path: ["pc", "sw", "rt", "isprt", "core", "web"], on: [] },
      ],
      check: "show ip nat statistics でプールの allocated が 100% か、misses が増えているかを見る。ip nat inside source list 1 pool POOL4 overload か interface g0/1 overload に直し、clear ip nat translation * で古い行を消してから試す。",
    },
    {
      id: "ftp-alg-off", l: "FTP の ALG が働かず、アクティブモードで一覧が取れない",
      after: 16,
      at: "rt",
      steps: [
        { ip: 4, t: "ルーターで FTP の ALG が止まっていた。PC-A の PORT 192,168,10,11,200,10 は書き換えられず、私設アドレスのまま FTP サーバーへ届く。データの接続のための行もできない。", path: ["pc", "sw", "rt", "isprt", "core", "ftp"], on: ["pc-portcmd", "rt-ftpalg", "rt-alg"] },
        { ip: 4, t: "FTP サーバーはポート 20 から 192.168.10.11:51210 へつなごうとするが、私設アドレスなのでインターネットでは届かない（届いても会社の NAT には行がない）。", path: ["ftp", "core"], on: ["ftp-data", "pc-private", "rt-e2e"] },
        { ip: 4, t: "ログインまではできるのに、ls や get で止まる。しばらくして FTP クライアントに「425 Can't open data connection」と出る。", path: ["pc"], on: ["ftp-reply", "pc-active"] },
        { ip: 6, t: "IPv6 では NAT がないので、PC-A が EPRT で伝える IPv6 のアドレスとポートはそのまま本物で、ALG が止まっていても FTP サーバーからのデータの接続は届く（会社の FW が戻りを通すなら）。この障害は IPv4 の PAT のときだけ起きる。", path: ["ftp", "core", "isprt", "rt", "sw", "pc"], on: ["pc-active"] },
      ],
      check: "ログインはできてデータだけ失敗するなら、制御とデータの接続を分けて考える。クライアントをパッシブモードに切り替えて通るか試し、show ip nat translations に 51210 の行ができているか、パケットキャプチャで PORT の中身が書き換わっているかを見る。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "PC から見るとルーターの g0/0 の 00:00:5E:00:53:01。ルーターを越えるたびに付け替わる。"],
        ["送信元MACアドレス", 48, "PC-A なら 00:00:5E:00:53:11。NAT は MAC には関わらない。"],
        ["タイプ", 16, "IPv4 は 0x0800、IPv6 は 0x86DD。NAT がかかるのは IPv4 だけ。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー（NAT が書き換える欄）", src: [RFC(791, "IPv4"), RFC(3022, "Traditional NAT")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ふつう 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度と混雑の通知。NAT は変えない。"], ["全長", 16, "ヘッダーとデータを合わせた長さ。ALG が中身の長さを変えたら変わる。"],
        ["識別子", 16, "フラグメントの断片どうしを見分ける番号。"], ["フラグ", 3, "DF と MF。"],
        ["フラグメントオフセット", 13, "断片の位置。2つ目からの断片にはポートがないので、PAT は断片をまとめて扱う必要がある。"], ["TTL", 8, "ルーターで1減る。"],
        ["プロトコル", 8, "TCP は 6、UDP は 17、ICMP は 1、ESP は 50。PAT で分け合えるのは TCP・UDP・ICMP。"], ["ヘッダーチェックサム", 16, "アドレスと TTL が変わるので直す。"],
        ["送信元IPアドレス", 32, "行きで inside local 192.168.10.11 → inside global 203.0.113.2 に書き換える。"], ["宛先IPアドレス", 32, "戻りで inside global 203.0.113.2 → inside local 192.168.10.11 に戻す。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー（PAT が書き換える欄）", src: [RFC(9293, "TCP"), RFC(3022, "Traditional NAT")],
      fields: [
        ["送信元ポート", 16, "行きで PAT が付け替える。PC-A は 51000 のまま、PC-B は 51000 → 1024。"], ["宛先ポート", 16, "443。戻りでは PAT がここを元の番号に戻す。"],
        ["シーケンス番号", 32, "ふつうは変えない。FTP の ALG が中身の長さを変えたときだけ差の分を直す。"], ["確認応答番号", 32, "ALG が長さを変えたときは、戻りでこちらを直す。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "SYN・ACK・FIN・RST など。NAT は SYN で行を作り、FIN・RST を見ると行の寿命を短くする。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "IP アドレスを含む疑似ヘッダーも対象なので、アドレスを変えただけでも直す。"], ["緊急ポインタ", 16, "ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "DNS の問い合わせなら OS が選んだ番号。PAT が付け替えることがある。"], ["宛先ポート", 16, "DNS は 53、NAT トラバーサルは 4500。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ。"], ["チェックサム", 16, "疑似ヘッダーを含むので NAT が直す。0（使わない）なら直さない。"],
      ],
    },
    icmp4: {
      title: "ICMP Echo（ping）", src: [RFC(792, "ICMP"), RFC(3022, "Traditional NAT")],
      fields: [
        ["タイプ", 8, "8 が echo、0 が echo-reply。"],
        ["コード", 8, "0。"],
        ["チェックサム", 16, "識別子を変えたら直す。"],
        ["識別子", 16, "問い合わせを見分ける番号。返事にも同じ値が入る。PAT はポートの代わりにここを書き換える。"],
        ["シーケンス番号", 16, "同じ ping の中で1つずつ増える番号。"],
        ["データ", 0, "任意の中身。返事にそのまま戻る。"],
      ],
    },
    udpesp: {
      title: "UDP に包んだ ESP（NAT トラバーサル）", src: [RFC(3948, "ESP の UDP カプセル化"), RFC(4303, "ESP")],
      fields: [
        ["送信元ポート", 16, "4500。PAT は、PC が2台目以降ならここを付け替えて見分ける。"],
        ["宛先ポート", 16, "4500。"],
        ["長さ", 16, "UDP ヘッダーと中身の長さ。"],
        ["チェックサム", 16, "0 にして送る（ESP 自身が完全性を守る）。"],
        ["SPI", 32, "ESP の始まり。0 にはならないので、先頭4バイトが 0 の IKE（Non-ESP Marker）と見分けられる。"],
        ["シーケンス番号", 32, "SA ごとの通し番号。"],
        ["暗号化された中身と ICV", 0, "元のパケット（トンネルモードなら内側の IP ヘッダーから）。NAT はここに触れない。"],
      ],
    },
  },
};
