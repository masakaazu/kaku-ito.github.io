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
    RFC(8598, "IKEv2 のスプリット DNS"), RFC(3022, "NAPT"), RFC(2866, "RADIUS アカウンティング"), RFC(9370, "IKEv2 の追加の鍵交換"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(768, "UDP"), RFC(4271, "BGP-4"),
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
            {
              id: "pc-ra", l: "リモートアクセスVPN", t: "リモートアクセス VPN", ly: "L7", r: "拠点どうしではなく、PC 1台を会社につなぐ形。端末ごとに利用者を認証する。",
              c: [
                { id: "pc-vpn", l: "VPN", ly: "L7", r: "インターネットという共用の網の上に、会社の LAN の続きのような専用の通り道を作る。" },
                { id: "pc-s2s", l: "サイト間 VPN", ly: "L7", r: "拠点のルーターどうしでトンネルを張る形。この場面と違い、PC にクライアントは要らない。", rel: ["vpngw"] },
              ],
            },
            {
              id: "pc-ssl", l: "SSL-VPN", ly: "TLS",
              r: "このシナリオは IPsec（IKEv2）を使うが、TLS（TCP 443）でトンネルを張る方式もある。HTTPS と同じポートなので、出先の FW で止められにくい。",
              c: [
                { id: "pc-clientless", l: "クライアントレス VPN", ly: "TLS", r: "ソフトを入れずブラウザーだけで使う SSL-VPN。届くのは Web の画面から使えるものに限られ、SMB のファイルサーバーには向かない。" },
                { id: "pc-dtls", l: "DTLS", ly: "TLS", v: "UDP 443", r: "SSL-VPN のクライアントは、データを DTLS（UDP）で運んで TCP の上に TCP を重ねる遅さを避けることが多い。" },
              ],
            },
            { id: "pc-always", l: "Always-On", ly: "L7", r: "社外にいるときは VPN につながないとインターネットにも出させない設定（Cisco Secure Client の例）。つなぎ忘れを防ぐ。", rel: ["pc-full"] },
            { id: "pc-tnd", l: "Trusted Network Detection", ly: "L7", r: "社内の網にいるかを見分け、社内なら VPN を切る（Cisco Secure Client の例）。自宅は社内ではないので VPN をつなぐ。" },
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
          r: "VPN 装置と、互いの確認・暗号の約束・鍵づくりをする。証明書や事前共有鍵だけなら2往復（4メッセージ）で IKE SA と最初の IPsec SA ができる。EAP を使うと、その分 IKE_AUTH の往復が増える。",
          rel: ["gw-ikesa"],
          c: [
            {
              id: "pc-init", l: "IKE_SA_INIT", ly: "L7",
              r: "1往復目。暗号の候補、DH の公開値、ナンスを交換する。まだ暗号化されていない。",
              c: [
                { id: "pc-dh", l: "Diffie-Hellman 鍵交換", ly: "L7", r: "公開値だけを送り合い、それぞれが同じ秘密を計算する。ここから IKE SA の鍵を作る。", rel: ["gw-pfs"] },
                { id: "pc-pub", l: "公開値", ly: "L7", v: "KE ペイロード（グループ 19 なら 64 バイト）", r: "自分だけが知る乱数から計算して送る値。回線で盗み見られても、元の乱数は逆算できない。", rel: ["pc-dh"] },
                { id: "pc-secret", l: "共有の秘密", t: false, ly: "L7", v: "g^ir（回線には流れない）", d: "Diffie-Hellman で、相手の公開値と自分の秘密の値から両者がそれぞれ計算する同じ値。IKEv2 では g^ir と書き、ここから SKEYSEED を作る。", s: [RFC(7296, "IKEv2")], r: "VPN 装置の答え（KE）が届いた時点で、PC と VPN 装置が別々に同じ値を得る。", rel: ["pc-skeyseed"] },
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
                {
                  id: "pc-id", l: "ID ペイロード", t: false, ly: "L7", v: "IDi：taro@example.jp",
                  d: "IKE_AUTH で自分がだれかを名乗るペイロード。開始側は IDi、応答側は IDr。中身はメールアドレス・FQDN・IP アドレス・証明書の名前などの形で書く。",
                  s: [RFC(7296, "IKEv2")],
                  r: "IKE SA の鍵で暗号化されて送るので、途中の人には利用者の名前が見えない。",
                },
                {
                  id: "pc-authpl", l: "AUTH ペイロード", t: false, ly: "L7",
                  d: "IKE_AUTH で、自分が送った IKE_SA_INIT のメッセージなどに署名や MAC を付けて、本人であることを示すペイロード。EAP を使うときは、EAP で得た鍵（MSK）で計算する。",
                  s: [RFC(7296, "IKEv2")],
                  r: "VPN 装置は証明書の秘密鍵で署名した AUTH を、PC は EAP が終わってから MSK で計算した AUTH を送る。",
                  rel: ["gw-sig", "rad-msk"],
                },
                { id: "pc-psk", l: "事前共有鍵", ly: "L7", r: "両側に同じ文字列を設定して AUTH を計算するやり方。リモートアクセスで全員に同じ鍵を配るともれやすいので、ここでは証明書と EAP にしている。" },
                { id: "pc-ts", l: "トラフィックセレクター", ly: "L3", v4: "TSi 10.10.255.21 ⇔ TSr 10.10.0.0/16", v6: "TSi 2001:db8:10:ff::21 ⇔ TSr 2001:db8:10::/48", r: "この IPsec SA で守る範囲。PC の社内アドレスと社内のネットワークの組。", rel: ["pc-split"] },
              ],
            },
            {
              id: "pc-prop", l: "プロポーザル", ly: "L7", v: "AES-GCM-256／PRF-HMAC-SHA2-256／DH 19",
              r: "IKE_SA_INIT の SA ペイロードで出す暗号の候補。VPN 装置が1つ選んで返す。合うものがなければ、ここで接続は失敗する。",
              c: [
                { id: "pc-dhgrp", l: "DH グループ", ly: "L7", v: "19（256 ビットの楕円曲線）", r: "鍵交換に使う数の組の番号。候補の DH グループと公開値の種類が VPN 装置と合わないと、INVALID_KE_PAYLOAD で選び直しになる。", rel: ["pc-dh", "gw-pfs"] },
                { id: "pc-ecc", l: "楕円曲線暗号", ly: "L7", r: "DH グループ 19・20 は楕円曲線の上で DH をする。2048 ビットの素数を使うグループ 14 より短い値で同じくらいの強さになる。" },
                {
                  id: "pc-prf", l: "PRF", full: "PRF（擬似乱数関数）", t: false, ly: "L7", v: "PRF_HMAC_SHA2_256",
                  d: "Pseudorandom Function。鍵と入力から、乱数のように見える値を作る関数。IKEv2 では HMAC を使い、プロポーザルで選ぶ。",
                  s: [RFC(7296, "IKEv2")],
                  r: "共有の秘密とナンスから SKEYSEED、そこから暗号と完全性の鍵を作るのに使う。",
                  rel: ["pc-skeyseed"],
                },
                { id: "pc-pqc", l: "量子耐性暗号", ly: "L7", r: "今の DH は、将来の大きな量子コンピューターで解かれるおそれがある。IKEv2 では ML-KEM などを DH に足す使い方が決められている（RFC 9370）。" },
              ],
            },
            {
              id: "pc-ikesa", l: "IKE SA", ly: "L7", r: "IKE_SA_INIT でできる制御用の SA。IKE_AUTH 以降のやり取りはこの鍵で守られる。", rel: ["gw-ikesa"],
              c: [
                {
                  id: "pc-skeyseed", l: "SKEYSEED", t: false, ly: "L7", v: "prf(Ni | Nr, g^ir)",
                  d: "IKEv2 で、ナンスと Diffie-Hellman の共有の秘密から PRF で作る、すべての鍵の元。ここから SK_d（IPsec SA 用）、SK_ai・SK_ar（完全性）、SK_ei・SK_er（暗号）、SK_pi・SK_pr（AUTH の計算）を作る。",
                  s: [RFC(7296, "IKEv2")],
                  r: "ナンスが毎回変わるので、同じ相手でも IKE SA ごとに違う鍵になる。",
                  rel: ["pc-secret", "pc-prf"],
                },
                {
                  id: "pc-ikespi", l: "IKE の SPI", t: false, ly: "L7", v: "SPIi 0x1122334455667788／SPIr 0x99AABBCCDDEEFF00",
                  d: "IKE SA を見分ける 8 バイトの番号。開始側（SPIi）と応答側（SPIr）がそれぞれ選び、IKE ヘッダーの先頭に2つ並べる。",
                  s: [RFC(7296, "IKEv2")],
                  r: "最初の IKE_SA_INIT では SPIr はまだ 0。VPN 装置が答えで自分の SPI を入れる。",
                  c: [{ id: "hdr-ike", hdr: "ike" }],
                },
              ],
            },
            { id: "pc-ikev1", l: "IKEv1", ly: "L7", r: "古い版。メインモード（6メッセージ）とクイックモード（3メッセージ）の2段階で SA を作る。IKEv2 はこれを整理して少ない往復にした。" },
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
              id: "pc-indomain", l: "社内のドメイン名", t: false, ly: "L7", v: "corp.example.jp",
              d: "CP の INTERNAL_DNS_DOMAIN。トンネルの中の DNS サーバーで名前を引くべきドメインを端末に知らせる属性。",
              s: [RFC(8598, "IKEv2 のスプリット DNS")],
              r: "この名前で終わるものだけ社内 DNS に聞き、ほかは自宅側の DNS に聞く（スプリット DNS）。",
              rel: ["dns-split", "pc-indns"],
            },
            {
              id: "pc-split", l: "スプリットトンネル", ly: "L3",
              r: "会社あて（10.10.0.0/16）だけトンネルに入れ、ほかのインターネットは自宅から直接出す。会社の回線が混まずに済む。",
              rel: ["pc-ts"],
              c: [
                { id: "pc-splitinc", l: "スプリットインクルード", ly: "L3", v4: "10.10.0.0/16 → 仮想アダプター", v6: "2001:db8:10::/48 → 仮想アダプター", r: "CP の INTERNAL_IP4_SUBNET（IPv6 は INTERNAL_IP6_SUBNET）で知らされた範囲だけ、ルーティングテーブルで仮想アダプターへ向ける。" },
                { id: "pc-splitex", l: "スプリットエクスクルード", ly: "L3", r: "逆の書き方。外に出す範囲（例：Web 会議のサーバー）だけを決めて、ほかは全部トンネルに入れる。" },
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
            {
              id: "pc-ipsecsa", l: "IPsec SA", ly: "L3", r: "ESP で守るための SA。行き（PC → VPN 装置）と帰りで別の SA と SPI を使う。", rel: ["gw-sad"],
              c: [{ id: "pc-sa", l: "SA", ly: "L3", r: "どのプロトコル・アルゴリズム・鍵で守るかの取り決め。片方向なので、行きと帰りで2つ。鍵は IKE SA の SK_d から作る。", rel: ["pc-skeyseed"] }],
            },
            {
              id: "pc-tunnel", l: "トンネルモード", ly: "L3",
              r: "社内あての元の IP パケットを丸ごと暗号化し、外側に VPN 装置あての IP ヘッダーを付ける。",
              c: [
                { id: "pc-inner", l: "内側のIPヘッダー", t: false, ly: "L3", v4: "10.10.255.21 → 10.10.1.10", v6: "2001:db8:10:ff::21 → 2001:db8:10:1::10", d: "トンネルモードで暗号化される、元のパケットの IP ヘッダー。社内のアドレスどうしが入る。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "暗号化されるので、途中の機器からは見えない。" },
                { id: "pc-outer4", l: "外側のIPv4ヘッダー", t: false, ly: "L3", ip: 4, v: "192.168.1.10 → 198.51.100.10", d: "トンネルモードで新しく付ける IP ヘッダー。トンネルの両端（端末と VPN 装置）のアドレスが入る。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "インターネットのルーターはこれだけを見て運ぶ。プロトコル番号は ESP なら 50、NAT トラバーサルなら UDP の 17。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "pc-transport", l: "トランスポートモード", ly: "L3", r: "元の IP ヘッダーを残して中身だけ守るモード。社内のアドレスを運べないので、リモートアクセス VPN ではトンネルモードを使う。" },
                { id: "pc-outer6", l: "外側のIPv6ヘッダー", t: false, ly: "L3", ip: 6, v: "2001:db8:1::10 → 2001:db8:100::10", d: "トンネルモードで新しく付ける IP ヘッダー。トンネルの両端（端末と VPN 装置）のアドレスが入る。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "次ヘッダーは ESP の 50。IPv6 には NAT がないので、UDP で包まずに ESP をそのまま送る。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
            {
              id: "pc-esphdr", l: "ESP", ly: "L3",
              r: "ESP ヘッダー（SPI・シーケンス番号）、暗号化した中身、ESP トレーラー、ICV の順に並べる。",
              c: [
                { id: "hdr-esp", hdr: "esp" },
                { id: "pc-espseq", l: "ESP のシーケンス番号", t: false, ly: "L3", v: "1, 2, 3 …", d: "ESP ヘッダーにある 32 ビットの通し番号。SA ごとに 1 から数え、受け手は同じ番号を2度受け取らない。", s: [RFC(4303, "ESP")], r: "録られたパケットを送り直されても、VPN 装置が見抜ける。", rel: ["gw-replay"] },
                { id: "pc-pad", l: "パディング", full: "ESP のパディング", t: false, ly: "L3", v: "0〜255 バイト", d: "ESP で、暗号化する部分の長さをそろえるために中身の後ろに足す詰め物。何バイト足したかは直後のパディング長に書く。", s: [RFC(4303, "ESP")], r: "AES-GCM はブロックにそろえなくてよいが、パディング長と次ヘッダーまでで 4 バイトの境界にそろえる。" },
                { id: "pc-nh", l: "次ヘッダー", full: "ESP の次ヘッダー（Next Header）", t: false, ly: "L3", v: "4（IPv4）／41（IPv6）", d: "ESP トレーラーの最後の 1 バイトで、暗号化した中身が何かを表す番号。IP のプロトコル番号と同じ値を使う。", s: [RFC(4303, "ESP")], r: "トンネルモードなので中身は IP パケット。暗号化されるので、途中からは中身の種類も見えない。" },
              ],
            },
            {
              id: "pc-gcm", l: "GCM-AES", ly: "L3", v: "AES-GCM（鍵 256 ビット、ICV 16 バイト）",
              r: "暗号化と改ざんの検出を一度にする。ESP ヘッダーは暗号化しないが、改ざんの検出の対象には入る。",
              c: [
                { id: "pc-aes", l: "AES", ly: "L3", v: "鍵 256 ビット", r: "共通鍵暗号。GCM は AES を使ったカウンターで暗号化し、同時に改ざん検出の値も作る。" },
                { id: "pc-conf", l: "機密性", ly: "L3", r: "暗号化で、途中のルーターや公衆の回線から中身（社内のアドレスやファイル）を読めなくする。" },
                { id: "pc-integ", l: "完全性", tc: ["ccna"], ly: "L3", r: "ICV で、途中で1ビットでも書き換えられたら分かるようにする。" },
                { id: "pc-origin", l: "送信元の認証", ly: "L3", r: "SA の鍵を持つ相手しか正しい ICV を作れないので、ICV が合えば PC から来たと分かる。" },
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
          c: [
            { id: "pc-mss", l: "MSS", ly: "L4", v: "例：1360 バイト", r: "TCP の1セグメントに入れるデータの上限。トンネルの分を見込んで小さくしておくと、分割せずに済む。" },
            { id: "pc-mtu1", l: "MTU", ly: "L3", v: "1500 バイト（PPPoE なら 1454 など）", r: "回線が1度に運べる大きさ。包んだあとのパケットがこれに収まらないと困る。" },
            { id: "pc-frag", l: "フラグメント", ly: "L3", r: "包んだあとに大きすぎると分割される。VPN 装置は断片を全部集めてから復号するので遅く、断片が1つ消えると全部無駄になる。" },
            { id: "pc-pmtud", l: "PMTUD", ly: "L3", r: "道の途中で一番小さい MTU を ICMP で知るしくみ。途中の FW が ICMP を捨てると働かず、大きなファイルだけ止まる。", rel: ["pc-df"] },
            { id: "pc-df", l: "DF ビット", ly: "L3", ip: 4, r: "立っていると、ルーターは分割せずに捨て、ICMP で「大きすぎる」と返す。PMTUD はこれを使う。" },
          ],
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
            { id: "hrt-priv", l: "プライベートアドレス", ly: "L3", v: "192.168.1.0/24（自宅）／10.10.0.0/16（会社）", r: "自宅も会社も私設のアドレス。家どうしで 10.10.0.0/16 が重なると、社内あてがトンネルに入らなくなるので、会社は家庭で使われにくい範囲を選ぶ。" },
            { id: "hrt-table", l: "変換表", t: false, ly: "L4", v: "192.168.1.10:4500 ⇔ 203.0.113.5:61002", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。しばらく使わない行は消える。", s: [RFC(3022, "NAPT")], r: "VPN 装置からの返事を PC に戻すのに使う。NAT キープアライブで消えないようにする。", rel: ["pc-keepalive"] },
          ],
        },
        {
          id: "hrt-espport", l: "ESP とポート番号", t: false, ly: "L4", ip: 4,
          d: "ESP は TCP や UDP と並ぶ別のプロトコル（番号 50）で、ポート番号の欄がない。ポート番号で端末を見分ける NAPT は、ESP をそのままでは変換できない。",
          s: [RFC(3948, "ESP の UDP カプセル化")],
          r: "だから PC は ESP を UDP 4500 番で包んで送る（NAT トラバーサル）。",
          rel: ["pc-natt"],
          c: [
            { id: "hrt-pat", l: "PAT", ly: "L4", r: "Cisco の呼び名で、NAPT と同じもの。ポート番号のない ESP（50）は、戻りをどの端末へ返すか決められない。" },
            { id: "hrt-ah", l: "AH", ly: "L3", r: "IPsec のもう1つのプロトコル（番号 51）。外側の IP アドレスも改ざん検出に含めるので、NAT で書き換えると検査が合わない。暗号化もしないので、この場面では使わない。" },
          ],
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
        {
          id: "core-vpn", l: "インターネットVPN", ly: "L3", r: "専用線を引かず、ふつうのインターネットの上に暗号化したトンネルを作る。途中のルーターは VPN を意識しない。",
          c: [
            { id: "core-tunnel", l: "トンネル", t: false, ly: "L3", v: "外から見えるのは 203.0.113.5 → 198.51.100.10 だけ", d: "パケットを別のパケットの中に包んで（カプセル化して）運ぶ、仮想の通り道。外から見えるのは外側のヘッダー（トンネルの両端のアドレス）だけになる。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "BGP ルーターから見ると、自宅の外向けアドレスと VPN 装置の間のふつうの UDP（IPv6 では ESP）のパケット。" },
          ],
        },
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
        { id: "gw-headend", l: "VPN ヘッドエンド", ly: "L7", r: "多くの社員の PC からの接続を1台で受ける会社側の機器。認証の取り次ぎ・アドレスの配布・スプリットトンネルの設定の配布をここが行う。" },
        {
          id: "gw-gpol", l: "グループポリシー", ly: "L7", v: "営業部：スプリットトンネル、社内 DNS 10.10.1.53",
          r: "利用者のまとまりごとに配る設定。スプリットトンネルの範囲や社内 DNS はここで決め、CP で PC に届ける（Cisco の ASA などの呼び名）。",
          rel: ["pc-split", "pc-cp"],
          c: [{ id: "gw-posture", l: "ポスチャ", ly: "L7", r: "製品によっては、つないだ PC の OS の更新やウイルス対策が最新かも確かめ、条件を満たさなければ社内に入れない。" }],
        },
        {
          id: "gw-ikesa", l: "IKE SA", full: "IKE SA（応答側）", ly: "L7",
          r: "PC から始まった IKEv2 に答え、IKE SA を作る。IPsec SA の作成・作り直し・削除はすべてこの上で行う。",
          rel: ["pc-ike"],
          c: [
            { id: "gw-cert", l: "サーバ証明書", full: "VPN 装置のサーバー証明書", ly: "L7", v: "vpn.example.jp", r: "利用者を EAP で認証するときも、VPN 装置は証明書の署名で自分を示すことが決まっている。", rel: ["pc-srvcert"],
              c: [
                { id: "gw-ca", l: "認証局", ly: "L7", r: "VPN 装置の証明書に署名した CA。PC はこの CA の証明書を信頼するものとして持っているので、署名を確かめられる。" },
                { id: "gw-sig", l: "デジタル署名", ly: "L7", r: "VPN 装置は自分の秘密鍵で AUTH の署名を作り、PC は証明書の公開鍵で確かめる。証明書を盗んで送っても、秘密鍵がなければ署名は作れない。", rel: ["pc-authpl"] },
              ],
            },
            { id: "gw-aaa", l: "RADIUS への問い合わせ", t: false, ly: "L7", d: "VPN 装置が RADIUS のクライアントになり、届いた EAP のメッセージを RADIUS に入れて認証サーバーへ取り次ぐこと。VPN 装置自身は利用者の証明書を調べない。", s: [RFC(3579, "RADIUS の EAP 対応")], r: "PC の EAP を RADIUS サーバーへそのまま渡し、結果だけを受け取る。", rel: ["rad-req"],
              c: [
                { id: "gw-aaa2", l: "AAA", ly: "L7", r: "だれか（認証）、何をしてよいか（認可：どのグループポリシーか）、いつつないだか（アカウンティング）を RADIUS サーバーにまとめて任せる。", rel: ["rad-acct"] },
                { id: "gw-rauth", l: "リモートアクセスの認証", ly: "L7", r: "VPN の強さは、つなぐ人と端末をどれだけ強く確かめるかで決まる。ここでは会社が発行した証明書が入った PC でなければ入れない。" },
              ],
            },
            { id: "gw-dpd", l: "DPD", ly: "L7", r: "しばらく何も届かないと、中身のない INFORMATIONAL を送って PC が生きているか確かめる。答えがなければ SA を消す。" },
            {
              id: "gw-rekey", l: "リキー", ly: "L7",
              r: "SA の寿命（例：8 時間）が来る前に新しい SA を作り、古い SA を消す。同じ鍵で暗号化しすぎない。",
              c: [
                { id: "gw-life", l: "SA の寿命", ly: "L7", v: "例：IKE SA 8 時間／IPsec SA 1 時間", r: "1つの鍵を使ってよい時間や量の上限。切れる前に作り直さないと、通信が途切れる。" },
                { id: "gw-child", l: "CREATE_CHILD_SA", ly: "L7", r: "IPsec SA の作り直しに使う交換。IKE SA の鍵で守られている。" },
                { id: "gw-pfs", l: "PFS", ly: "L7", r: "作り直しのときにも DH をやり直す。古い鍵がもれても、新しい鍵は計算できない。", rel: ["pc-dh"] },
              ],
            },
            { id: "gw-info", l: "INFORMATIONAL", t: false, ly: "L7", d: "IKEv2 の交換の1つ（番号 37）。エラーの通知、SA の削除（Delete）、相手が生きているかの確認に使う。IKE SA の鍵で守られ、受けた側は必ず応答する。", s: [RFC(7296, "IKEv2")], r: "切断のときは Delete を送り合って SA を消す。DPD の生存確認もこの交換。" },
          ],
        },
        {
          id: "gw-sad", l: "SAD", ly: "L3",
          r: "PC ごとの IPsec SA の一覧。届いた ESP の SPI で、どの鍵で復号するかを引く。",
          rel: ["pc-ipsecsa"],
          c: [
            { id: "gw-spi", l: "SPI", tc: ["ccna"], ly: "L3", v: "行き 0x1A2B3C4D／帰り 0x5E6F7081", r: "ESP ヘッダーの先頭の番号。多くの PC が同じ VPN 装置につないでいても、これで SA を見分ける。" },
            {
              id: "gw-replay", l: "リプレイ防止", ly: "L3", r: "シーケンス番号を窓（例：64 個分）で覚えておき、もう受け取った番号や古すぎる番号を捨てる。", rel: ["pc-espseq"],
              c: [
                { id: "gw-window", l: "リプレイウィンドウ", t: false, ly: "L3", v: "64 個分", d: "受け手が、今までに受け取った一番大きいシーケンス番号から下の決まった数（最低 32、既定 64 が勧め）について、受け取ったかどうかを覚えておく範囲。窓より古い番号と受け取り済みの番号は捨てる。", s: [RFC(4303, "ESP")], r: "インターネットでは順番が入れ替わって届くことがあるので、窓の中なら遅れて届いたものも受け取る。" },
                { id: "gw-esn", l: "ESN", full: "ESN（拡張シーケンス番号）", t: false, ly: "L3", v: "64 ビット（送るのは下位 32 ビット）", d: "Extended Sequence Number。ESP のシーケンス番号を 64 ビットに広げたもの。ヘッダーには下位 32 ビットだけを入れ、上位は送り手と受け手がそれぞれ数えて ICV の計算に含める。", s: [RFC(4303, "ESP")], r: "32 ビットの番号は一周させてはいけない。速い回線で約 43 億個を使い切りそうなら ESN にするか、その前にリキーする。" },
              ],
            },
          ],
        },
        { id: "gw-spd", l: "SPD", tc: ["ccna"], ly: "L3", v: "10.10.0.0/16 ⇔ 10.10.255.0/24 は PROTECT", r: "社内と VPN 利用者の間の通信は、必ず IPsec で守る（PROTECT）と決めた表。" },
        { id: "gw-pad", l: "PAD", full: "PAD（Peer Authorization Database）", t: false, ly: "L7", v: "CA：社内 CA → グループ：社員、EAP は RADIUS へ", d: "IPsec の3つ目の表。どの相手を、どの認証方法で認証してよいか、認証できた相手にどの範囲の SA を作らせてよいかを決め、IKE と SPD をつなぐ。", s: [RFC(4301, "IPsec のアーキテクチャ")], r: "IKE_AUTH で名乗った ID と認証の方法がここに合うかを見てから、SPD に沿った IPsec SA を作る。", rel: ["gw-spd", "pc-id"] },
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
          c: [
            {
              id: "rad-clcert", l: "クライアント証明書", ly: "L7", v: "CN：taro@example.jp", r: "社員の PC に入れた証明書。会社の認証局が発行し、退職などで失効させれば VPN に入れなくなる。",
              c: [
                { id: "rad-crl", l: "CRL", ly: "L7", r: "RADIUS サーバーは、届いた証明書が社内 CA の失効リストに載っていないかを確かめる。" },
                { id: "rad-ocsp", l: "OCSP", ly: "L7", r: "失効リストを丸ごと持つ代わりに、その証明書1枚が失効していないかを CA の OCSP レスポンダーにその場で聞くこともできる。" },
              ],
            },
            { id: "rad-mfa", l: "多要素認証", ly: "L7", r: "証明書の秘密鍵を PC の TPM などに入れ、Windows のサインインや PIN と組み合わせれば、持っているもの＋知っているものの2要素になる。" },
          ],
        },
        {
          id: "rad-accept", l: "Access-Accept", ly: "L7", r: "認証できたら返す。EAP の鍵の材料も入っていて、VPN 装置はこれを IKE の AUTH の計算に使う。",
          c: [
            { id: "rad-msk", l: "MSK", full: "MSK（マスターセッション鍵）", t: false, ly: "L7", v: "64 バイト", d: "Master Session Key。EAP の方式（EAP-TLS など）が、認証の終わりに端末と認証サーバーの両方で作る鍵。認証サーバーは RADIUS の属性で NAS に渡す。", s: [RFC(3748, "EAP"), RFC(5216, "EAP-TLS")], r: "PC は EAP-TLS から、VPN 装置は Access-Accept から同じ MSK を得て、最後の AUTH をこの鍵で計算し合う。", rel: ["pc-authpl"] },
          ],
        },
        { id: "rad-acct", l: "アカウンティング", ly: "L7", v: "Accounting-Request（UDP 1813）", r: "VPN 装置は接続の開始（Start）と終了（Stop）を RADIUS に送り、だれがいつからいつまで、どのアドレスでつないだかを記録する。", rel: ["gw-aaa2"] },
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
        {
          id: "fs-acl", l: "アクセス制御", ly: "L7", r: "VPN でつながっても、見られるのは自分の部署のフォルダーだけ。つながることと、何をしてよいかは別に決める。",
          c: [{ id: "fs-least", l: "最小権限の原則", ly: "L7", r: "仕事に要るフォルダーにだけ、要る権限（読むだけ、など）を与える。VPN の PC が乗っ取られても、被害を狭くできる。" }],
        },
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
        {
          id: "biz-zt", l: "ゼロトラスト", ly: "L7", r: "VPN の中なら信頼する、という考え方への反省から生まれた考え方。アクセスのたびに利用者と端末を確かめる。",
          c: [
            { id: "biz-ztna", l: "ZTNA", ly: "L7", r: "VPN は社内の網ごと中に入れるが、ZTNA は業務システムならそのアプリだけにつなぐ。つないだ PC から社内のほかの機器は見えない。" },
            { id: "biz-pep", l: "PEP", ly: "L7", r: "ゼロトラストで、利用者とアプリの間に立って接続を開け閉めする門。VPN 装置は網の入口の門だが、PEP はアプリごと・セッションごとに判断を守らせる。" },
          ],
        },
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
    { t: "自宅の LAN にもうつながっている PC で、VPN クライアントが起動する。社内の網にいないと分かるので VPN が要る（Always-On なら自動でつなぐ）。方式は IPsec（IKEv2）で、TLS で張る SSL-VPN ではない。まず接続先 vpn.example.jp の外向けのアドレスを DNS で調べる。", path: ["pc", "hrt", "isprt", "hrt", "pc"], on: ["pc-vpncl", "pc-ra", "pc-vpn", "pc-s2s", "pc-tnd", "pc-always", "pc-ssl", "pc-clientless", "pc-dtls", "pc-name"] },
    { ip: 4, t: "IKE_SA_INIT を UDP 500 番で送る。暗号の候補（プロポーザル）、DH グループ 19 の公開値、ナンス、NAT の検出用のハッシュを入れる。自宅ルーターが NAPT で送信元を書き換え、本社の FW は VPN 装置（DMZ）あての IKE だけを許可ルールで通す。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], pk: [
      { seg: ["pc", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.10", ttl: "64", sport: "500", dport: "500", "IKE の SPI": "SPIi 0x1122334455667788／SPIr 0" },
      { seg: ["hrt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "61001", dport: "500", "IKE の SPI": "SPIi 0x1122334455667788／SPIr 0", note: "NAPT で送信元の IP とポートが書き換わる。中の NAT 検出用のハッシュは元の値のままなので、VPN 装置は NAT に気づく。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "62", sport: "61001", dport: "500", "IKE の SPI": "SPIi 0x1122334455667788／SPIr 0" },
      { seg: ["fw", "vpngw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "55", sport: "61001", dport: "500", "IKE の SPI": "SPIi 0x1122334455667788／SPIr 0", note: "途中のルーターの数だけ TTL が減る。SPIr は VPN 装置が答えるまで 0。" },
    ], on: ["pc-ike", "pc-init", "pc-prop", "pc-dhgrp", "pc-ecc", "pc-dh", "pc-pub", "pc-nonce", "pc-natd", "pc-ikeport", "pc-ikespi", "hrt-napt", "hrt-global", "fw-rule", "fw-dmz"] },
    { ip: 6, t: "IKE_SA_INIT を UDP 500 番で送る。暗号の候補（プロポーザル）、DH グループ 19 の公開値、ナンス、NAT の検出用のハッシュを入れる。IPv6 なので送信元は 2001:db8:1::10 のまま。本社の FW は VPN 装置（DMZ）あての IKE だけを許可ルールで通す。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-ike", "pc-init", "pc-prop", "pc-dhgrp", "pc-ecc", "pc-dh", "pc-pub", "pc-nonce", "pc-natd", "pc-ikespi", "hrt-gua", "fw-rule", "fw-dmz"] },
    { t: "VPN 装置が候補から1つ選び、自分の公開値・ナンス・SPI を入れて答える。両方が DH で同じ秘密を計算し、PRF で SKEYSEED とそこからの鍵を作って IKE SA ができる（IKEv1 なら 6 メッセージかかったところ）。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-ikesa", "pc-ikesa", "pc-dh", "pc-secret", "pc-skeyseed", "pc-prf", "pc-pqc", "pc-ikev1"] },
    { ip: 4, t: "ハッシュを比べると送信元が書き換わっている。途中に NAT があると分かったので、ここから UDP 4500 番に移り、NAT トラバーサルを使う。", path: ["pc"], on: ["pc-natd", "pc-ikeport", "pc-natt", "hrt-espport"] },
    { ip: 6, t: "ハッシュが一致し、途中に NAT はない。UDP で包まず、ESP をそのまま送れる。", path: ["pc"], on: ["pc-natd", "hrt-gua"] },
    { t: "IKE_AUTH を送る。IKE SA の鍵で暗号化し、自分の ID、守りたい範囲（トラフィックセレクター）、社内アドレス・DNS・ドメイン名の要求（CP）を入れる。AUTH を入れないので EAP を使う合図になる（事前共有鍵は使わない）。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-auth", "pc-id", "pc-psk", "pc-ts", "pc-cp", "pc-indomain", "pc-eap"] },
    { ip: 4, t: "UDP 4500 番の IKE には、先頭に4バイトの 0（Non-ESP Marker）を置いて ESP と区別する。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-nonesp"] },
    { t: "VPN 装置が自分の ID、サーバー証明書、秘密鍵で署名した AUTH を返す。PC は vpn.example.jp の証明書に信頼する認証局の署名があるかを確かめ、証明書の公開鍵で AUTH の署名を確かめる。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-cert", "pc-srvcert", "gw-ca", "gw-sig", "pc-authpl"] },
    { t: "EAP-TLS のやり取り。VPN ヘッドエンドは EAP を RADIUS の Access-Request に入れて RADIUS サーバーへ取り次ぐ（AAA）。RADIUS サーバーは PC のクライアント証明書を確かめ、CRL や OCSP で失効していないかも見る。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "radius"], on: ["pc-eap", "gw-headend", "gw-aaa", "gw-aaa2", "gw-rauth", "rad-req", "rad-eaptls", "rad-clcert", "rad-crl", "rad-ocsp", "rad-mfa"] },
    { t: "RADIUS サーバーが Access-Accept を返す。中には EAP-TLS で作った MSK が入っている。VPN 装置は認証の成功を EAP で PC に伝える。", path: ["radius", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["rad-accept", "rad-msk", "gw-aaa"] },
    { t: "最後の IKE_AUTH で、両方が MSK で計算した AUTH を送り合う。VPN 装置は PAD と SPD で範囲を確かめ、グループポリシーに沿って、アドレスプールから社内アドレス、社内 DNS、社内の範囲を CP で返す。最初の IPsec SA（行きと帰りの2つ）ができる。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["pc-authpl", "rad-msk", "gw-pad", "gw-spd", "gw-gpol", "gw-posture", "gw-pool", "pc-inaddr", "pc-indns", "pc-indomain", "pc-ipsecsa", "pc-sa", "gw-sad", "gw-spi"] },
    { t: "PC は仮想アダプターに社内アドレスを付け、社内の範囲だけを仮想アダプターへ向ける経路を足す（スプリットインクルード。外に出す範囲を決めるスプリットエクスクルードという書き方もある）。", path: ["pc"], on: ["pc-vnic", "pc-inaddr", "pc-split", "pc-splitinc", "pc-splitex", "hrt-priv"] },
    { t: "エクスプローラーで \\\\fs.corp.example.jp を開く。corp.example.jp で終わる社内の名前なので、トンネルの中で社内 DNS に問い合わせる。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "idns"], on: ["pc-indns", "pc-indomain", "dns-split"] },
    { ip: 4, t: "社内 DNS が A レコード 10.10.1.10 を返す。答えもトンネルを通って PC に届く。", path: ["idns", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["dns-a"] },
    { ip: 6, t: "社内 DNS が AAAA レコード 2001:db8:10:1::10 を返す。答えもトンネルを通って PC に届く。", path: ["idns", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["dns-aaaa"] },
    { t: "SMB の TCP の SYN（宛先 445 番）を作る。社内あてなので、トンネルモードで元のパケットごと AES-GCM で暗号化し、ESP ヘッダー（SPI・シーケンス番号）と ICV を付ける。", path: ["pc"], on: ["pc-ipsec", "pc-sa", "pc-tunnel", "pc-transport", "pc-inner", "pc-esphdr", "pc-espseq", "pc-pad", "pc-nh", "pc-gcm", "pc-aes", "pc-aead", "pc-iv", "pc-icv", "pc-conf", "pc-integ", "pc-origin"] },
    { ip: 4, t: "外側の IPv4 ヘッダー（192.168.1.10 → 198.51.100.10）と UDP 4500 番のヘッダーを付けて送る。自宅ルーターは UDP として NAPT で書き換え、変換表に覚える。", path: ["pc", "hrt", "isprt"], pk: [
      { seg: ["pc", "fs"], "内側の送信元IP": "10.10.255.21", "内側の宛先IP": "10.10.1.10", "内側のポート": "50000 → 445", note: "トンネルに入れる前の元のパケット。社内アドレスどうしの SMB の SYN。" },
      { seg: ["pc", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.10", ttl: "64", sport: "4500", dport: "4500", SPI: "0x1A2B3C4D", "ESP のシーケンス番号": "1", "内側の送信元IP": "（暗号化）", "内側の宛先IP": "（暗号化）", "内側のポート": "（暗号化）", note: "元のパケットごと暗号化して ESP に入れ、UDP 4500 と外側の IPv4 ヘッダーを付ける。" },
      { seg: ["hrt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "61002", dport: "4500", SPI: "0x1A2B3C4D", "ESP のシーケンス番号": "1", "内側の送信元IP": "（暗号化）", "内側の宛先IP": "（暗号化）", "内側のポート": "（暗号化）", note: "自宅ルーターはふつうの UDP として外側だけを NAPT で書き換える。ESP の中は触れない。" },
    ], on: ["pc-outer4", "pc-udpenc", "hrt-napt", "hrt-table", "hrt-espport", "hrt-pat", "hrt-ah", "isp-cgn"] },
    { ip: 6, t: "外側の IPv6 ヘッダー（2001:db8:1::10 → 2001:db8:100::10、次ヘッダー 50）を付け、ESP をそのまま送る。", path: ["pc", "hrt", "isprt"], on: ["pc-outer6", "hrt-gua"] },
    { t: "海底ケーブルと基幹回線を通って東京の IX へ。途中のルーターは外側の IP ヘッダーだけを見て運び、中身は読めない。", path: ["isprt", "core", "fw", "vpngw"], pk: [
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "62", sport: ["61002", "（UDP なし）"], dport: ["4500", "（UDP なし）"], SPI: "0x1A2B3C4D", "ESP のシーケンス番号": "1" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "56", sport: ["61002", "（UDP なし）"], dport: ["4500", "（UDP なし）"], SPI: "0x1A2B3C4D", "ESP のシーケンス番号": "1", note: "途中のルーターの数だけ TTL が減る。見えるのは外側のヘッダーと SPI だけ。" },
      { seg: ["fw", "vpngw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "55", sport: ["61002", "（UDP なし）"], dport: ["4500", "（UDP なし）"], SPI: "0x1A2B3C4D", "ESP のシーケンス番号": "1" },
    ], on: ["core-ix", "core-vpn", "core-tunnel", "fw-rule"] },
    { t: "VPN 装置が SPI で SA を引き、シーケンス番号でリプレイでないか、ICV で改ざんがないかを確かめてから復号する。外側のヘッダーを外し、内側のパケットを社内 LAN へ送る。", path: ["vpngw", "fs"], pk: [
      { seg: ["fw", "vpngw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "55", sport: ["61002", "（UDP なし）"], dport: ["4500", "（UDP なし）"], SPI: "0x1A2B3C4D" },
      { seg: ["vpngw", "fs"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: ["10.10.255.21", "2001:db8:10:ff::21"], dip: ["10.10.1.10", "2001:db8:10:1::10"], ttl: "63", sport: "50000", dport: "445", note: "外側のヘッダーと ESP を外して出てきた元のパケット。TTL は内側のヘッダーの値（PC が付けた 64）から1減る。" },
    ], on: ["gw-sad", "gw-spi", "gw-replay", "gw-window", "gw-esn", "gw-decap", "gw-icvchk"] },
    { t: "トンネルの分だけパケットが大きくなり、MTU 1500 を超えると分割される。PMTUD は途中で ICMP が捨てられると働かないので、VPN 装置は SYN の MSS を小さく書き換えておく。大きなファイルを送っても分割されにくい。", path: ["vpngw", "fs"], pk: [
      { seg: ["pc", "vpngw"], "内側の送信元IP": ["10.10.255.21", "2001:db8:10:ff::21"], "内側の宛先IP": ["10.10.1.10", "2001:db8:10:1::10"], "内側のポート": "50000 → 445", "TCP フラグ": "SYN", MSS: ["1460", "1440"], note: "PC は自分の MTU 1500 から MSS を決める（トンネルの分は見込んでいない）。" },
      { seg: ["vpngw", "fs"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: ["10.10.255.21", "2001:db8:10:ff::21"], dip: ["10.10.1.10", "2001:db8:10:1::10"], ttl: "63", sport: "50000", dport: "445", "TCP フラグ": "SYN", MSS: "1360", note: "VPN 装置が SYN の MSS を 1360 に書き換える。ファイルサーバーはこれより大きいセグメントを送らない。" },
    ], on: ["gw-mss", "pc-mtu", "pc-mss", "pc-mtu1", "pc-frag", "pc-pmtud", "pc-df"] },
    { t: "ファイルサーバーが SMB で共有フォルダーを返す。見られるのは許可された部署のフォルダーだけ（最小権限の原則）。", path: ["fs"], on: ["fs-smb", "fs-acl", "fs-least"] },
    { ip: 4, t: "返事は VPN 装置が帰りの SA で暗号化し、UDP 4500 番で返す。自宅ルーターは変換表を見て PC に戻す。", path: ["fs", "vpngw", "fw", "core", "isprt", "hrt", "pc"], pk: [
      { seg: ["fs", "vpngw"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:50", sip: "10.10.1.10", dip: "10.10.255.21", ttl: "64", sport: "445", dport: "50000" },
      { seg: ["vpngw", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "198.51.100.10", dip: "203.0.113.5", ttl: "64", sport: "4500", dport: "61002", SPI: "0x5E6F7081", "ESP のシーケンス番号": "1", note: "帰りの SA で暗号化し、帰り用の SPI を付ける。外側の宛先は自宅ルーターの外向けアドレスとポート。" },
      { seg: ["isprt", "hrt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: "198.51.100.10", dip: "203.0.113.5", ttl: "55", sport: "4500", dport: "61002", SPI: "0x5E6F7081", "ESP のシーケンス番号": "1" },
      { seg: ["hrt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "198.51.100.10", dip: "192.168.1.10", ttl: "54", sport: "4500", dport: "4500", SPI: "0x5E6F7081", "ESP のシーケンス番号": "1", note: "自宅ルーターが変換表を見て、宛先を 192.168.1.10:4500 に戻す。" },
    ], on: ["pc-ipsecsa", "gw-spi", "hrt-table"] },
    { ip: 6, t: "返事は VPN 装置が帰りの SA で暗号化し、ESP のまま PC に届く。", path: ["fs", "vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["pc-ipsecsa", "gw-spi"] },
    { t: "業務システムも同じトンネルで使う。https://biz.corp.example.jp/ は社内の範囲なので、暗号化されてから VPN 装置を通って届く。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "biz"], on: ["biz-intra", "pc-splitinc"] },
    { t: "社外の Web サイトは社内の範囲の外なので、トンネルに入れず自宅のルーターから直接インターネットへ出る（スプリットトンネル）。会社の FW を通らないので、端末そのものを守ることが大事になる。ゼロトラスト（ZTNA）では、網ごと中に入れる VPN の代わりに、アプリごとに確かめてつなぐ。", path: ["pc", "hrt", "isprt", "core"], on: ["pc-split", "pc-full", "biz-zt", "biz-ztna", "biz-pep"] },
    { ip: 4, t: "しばらく通信がないときは、PC が 20 秒ごとに NAT キープアライブを送り、自宅ルーターの変換表を残す。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-keepalive", "hrt-table"] },
    { t: "VPN 装置は DPD で PC が生きているか確かめ、SA の寿命の前には CREATE_CHILD_SA で鍵を作り直す（PFS で同じ DH グループの DH もやり直す）。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-dpd", "gw-rekey", "gw-life", "gw-child", "gw-pfs", "pc-dhgrp"] },
    { t: "仕事が終わって切断すると、INFORMATIONAL の Delete で SA を消し、社内アドレスはアドレスプールに戻る。VPN 装置は RADIUS に Accounting-Request（Stop）を送り、接続の記録を閉じる。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "radius"], on: ["gw-info", "gw-pool", "rad-acct", "gw-aaa2"] },
  ],
  faults: [
    {
      id: "fw-4500", l: "FW の許可ルールに UDP 4500 と ESP がない",
      after: 6,
      at: "fw",
      steps: [
        { ip: 4, t: "NAT があるので IKE_AUTH を UDP 4500 番で送る。ところが FW の許可ルールには UDP 500 しかなく、暗黙の拒否で捨てられる。", path: ["pc", "hrt", "isprt", "core", "fw"], on: ["pc-natt", "pc-udpenc", "fw-rule"] },
        { ip: 4, t: "PC は IKE_AUTH を何度か送り直すが返事がない。VPN クライアントは「ゲートウェイから応答がありません」と出して接続をやめる。", path: ["pc"], on: ["pc-vpncl"] },
        { ip: 6, t: "NAT がないので IKE は UDP 500 のまま。IKE_AUTH も通り、VPN クライアントは「接続済み」になる。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw"], on: ["pc-auth", "pc-ipsecsa"] },
        { ip: 6, t: "ところが ESP（プロトコル 50）が許可ルールにないので、社内あてのパケットは FW で全部捨てられる。「接続済み」なのに \\\\fs.corp.example.jp も社内 DNS も応答しない。", path: ["pc", "hrt", "isprt", "core", "fw"], on: ["pc-esphdr", "fw-rule"] },
      ],
      check: "FW のログで UDP 4500・ESP（50）の拒否を探す。VPN 装置に IKE_SA_INIT は届くのに IKE_AUTH が来ない、または SA はあるのに ESP の受信数が 0 なら、途中で止まっている。",
    },
    {
      id: "cert-revoked", l: "クライアント証明書が失効している",
      after: 9,
      at: "radius",
      steps: [
        { t: "EAP-TLS で PC がクライアント証明書を送る。VPN 装置は RADIUS の Access-Request に入れて取り次ぐ。", path: ["pc", "hrt", "isprt", "core", "fw", "vpngw", "radius"], on: ["pc-eap", "gw-aaa", "rad-req", "rad-eaptls", "rad-clcert"] },
        { t: "RADIUS サーバーが CRL（または OCSP）を調べると、この証明書は端末の紛失届けで失効済み。Access-Reject を返す。", path: ["radius", "vpngw"], on: ["rad-crl", "rad-ocsp"] },
        { t: "VPN 装置は EAP の失敗を伝え、IKE_AUTH を AUTHENTICATION_FAILED で終える。VPN クライアントは「認証に失敗しました」と出す。", path: ["vpngw", "fw", "core", "isprt", "hrt", "pc"], on: ["gw-rauth", "pc-vpncl"] },
      ],
      check: "RADIUS サーバーのログで拒否の理由（失効・期限切れ・発行元の違い）を見る。PC の証明書のシリアル番号と有効期限を確かめ、CRL に載っていないか比べる。",
    },
    {
      id: "dns-order", l: "社内の名前が引けない（DNS がトンネルに入らない）",
      after: 13,
      at: "pc",
      steps: [
        { t: "社内 DNS は CP で届いているが、OS が自宅 LAN のアダプターの DNS（ルーター）を先に使う。fs.corp.example.jp の問い合わせがトンネルに入らず、自宅ルーターからプロバイダの DNS へ出ていく。", path: ["pc", "hrt", "isprt"], on: ["pc-indns", "pc-vnic", "dns-split"] },
        { t: "インターネットの DNS は社内の名前を知らないので、NXDOMAIN（その名前はない）が返る。", path: ["isprt", "hrt", "pc"], on: ["dns-split", "pc-indomain"] },
        { t: "エクスプローラーは「ネットワーク パスが見つかりません」（0x80070035）と出す。\\\\10.10.1.10 と IP アドレスで開くと開ける。", path: ["pc"], on: ["fs-smb"] },
      ],
      check: "nslookup fs.corp.example.jp 10.10.1.53 と社内 DNS に直接聞いて答えが返れば、DNS を使う順番の問題。ipconfig /all で仮想アダプターの DNS とインタフェースのメトリックを見る。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    ike: {
      title: "IKEv2 ヘッダー", src: [RFC(7296, "IKEv2")],
      fields: [
        ["開始側の SPI", 64, "IKE SA を見分ける番号のうち PC が選んだもの（SPIi）。"],
        ["応答側の SPI", 64, "VPN 装置が選んだもの（SPIr）。最初の IKE_SA_INIT ではまだ 0。"],
        ["次ペイロード", 8, "ヘッダーのすぐ後ろのペイロードの種類。IKE_SA_INIT なら SA（33）、IKE_AUTH なら暗号化された中身 SK（46）。"],
        ["メジャーバージョン", 4, "2（IKEv2）。"], ["マイナーバージョン", 4, "0。"],
        ["交換の種類", 8, "IKE_SA_INIT は 34、IKE_AUTH は 35、CREATE_CHILD_SA は 36、INFORMATIONAL は 37。"],
        ["フラグ", 8, "I（開始側が送った）と R（応答）などの印。"],
        ["メッセージID", 32, "要求と応答の組を対応づける通し番号。IKE_SA_INIT が 0、IKE_AUTH が 1 から。再送の見分けとリプレイ防止にも使う。"],
        ["長さ", 32, "ヘッダーとペイロードを合わせたメッセージ全体の長さ（バイト）。"],
      ],
    },
    esp: {
      title: "ESP（トンネルモード、AES-GCM）", src: [RFC(4303, "ESP"), RFC(4106, "ESP の AES-GCM")],
      fields: [
        ["SPI", 32, "どの SA で守ったかを表す番号。受け手はこれで鍵を引く。ここから次ヘッダーまで（ICV の手前まで）が改ざんの検出の対象。"],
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
