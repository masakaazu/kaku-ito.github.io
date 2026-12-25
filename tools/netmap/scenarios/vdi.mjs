/*
  シナリオ40：在宅の社員が、東京のデータセンターの仮想デスクトップ（VDI）にリモートでつないで仕事をする

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/vdi.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp）と、
  私設の 192.168.0.0/16・172.16.0.0/12 を使う。
  主役は「画面転送」。PC から社内のネットワークに入る VPN（vpn）や、アプリごとに入口を絞る ZTNA（ztna）、
  Web のシングルサインオン（sso）とは違い、PC には画面の絵だけが届き、データと処理はデータセンターの仮想マシンに残る。
  構成は Windows Server の Remote Desktop Services（RD ゲートウェイ・RD 接続ブローカー・RD 仮想化ホスト）の
  よくある形で描く。同じ仕組みをクラウドのサービスとして借りる DaaS（Azure Virtual Desktop など）にも触れる。
  会社は example.jp（RD ゲートウェイ rdgw.example.jp、社内のドメイン corp.example.jp）とする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const OS = (code, title, path) => ({ label: `Microsoft Learn「[${code}]: ${title}」`, href: `https://learn.microsoft.com/en-us/openspecs/windows_protocols/${path}` });
const ML = (title, path) => ({ label: `Microsoft Learn「${title}」`, href: `https://learn.microsoft.com/${path}` });

const BCGR = OS("MS-RDPBCGR", "Remote Desktop Protocol: Basic Connectivity and Graphics Remoting", "ms-rdpbcgr/5073f4ed-1e93-45e1-b039-6e30c385867c");
const EUDP = OS("MS-RDPEUDP", "Remote Desktop Protocol: UDP Transport Extension", "ms-rdpeudp/2744a3ee-04fb-407b-a9e3-b3b2ded422b1");
const EMT = OS("MS-RDPEMT", "Remote Desktop Protocol: Multitransport Extension（1.3 Overview）", "ms-rdpemt/5aa61c5c-e864-4ec6-bd80-e1df51555a48");
const EGFX = OS("MS-RDPEGFX", "Remote Desktop Protocol: Graphics Pipeline Extension（1 Introduction）", "ms-rdpegfx/0926f8c8-33e1-44ef-baee-3446f2192b0f");
const TSGU = OS("MS-TSGU", "Terminal Services Gateway Server Protocol（Introduction）", "ms-tsgu/b68cd6a0-999f-46cf-9038-4d4b3afbc7c3");
const FPIN = OS("MS-RDPBCGR", "2.2.8.1.2 Client Fast-Path Input Event PDU (TS_FP_INPUT_PDU)", "ms-rdpbcgr/b8e7c588-51cb-455b-bb73-92d480903133");
const X224 = OS("MS-RDPBCGR", "4.1.1 Client X.224 Connection Request PDU", "ms-rdpbcgr/e78db616-689f-4b8a-8a99-525f7a433ee2");
const ROLES = ML("Remote Desktop Services roles", "en-us/windows-server/remote/remote-desktop-services/rds-roles");
const RDMFA = ML("Plan Multifactor Authentication for Remote Desktop Services", "en-us/windows-server/remote/remote-desktop-services/rds-plan-mfa");
const NPSX = ML("Integrate RDG with Microsoft Entra multifactor authentication NPS extension", "en-us/entra/identity/authentication/howto-mfa-nps-extension-rdg");
const RDVH = ML("Remote Desktop Virtualization Host（Windows Server 2008 R2）", "en-us/previous-versions/windows/it-pro/windows-server-2008-R2-and-2008/ee891045(v=ws.10)");
const NLA = ML("Configure Network Level Authentication for Remote Desktop Services Connections（Windows Server 2008 R2）", "en-us/previous-versions/windows/it-pro/windows-server-2008-R2-and-2008/cc732713(v=ws.10)");
const AVDNET = ML("Understanding Azure Virtual Desktop network connectivity", "en-us/azure/virtual-desktop/network-connectivity");
const AVDBW = ML("Direct Stream bandwidth requirements Azure Virtual Desktop", "en-us/azure/virtual-desktop/rdp-bandwidth");
const AVDSP = ML("DS Shortpath - Azure Virtual Desktop", "en-us/azure/virtual-desktop/rdp-shortpath");
const AVDQ = ML("Troubleshoot connection quality in Azure Virtual Desktop", "troubleshoot/azure/virtual-desktop/troubleshoot-connection-quality");
const CLIP = ML("Configure clipboard redirection over Direct Stream - Azure Virtual Desktop", "en-us/azure/virtual-desktop/redirection-configure-clipboard");
const DRIVE = ML("Configure fixed, removable, and network drive redirection over the Remote Desktop Protocol", "en-us/azure/virtual-desktop/redirection-configure-drives-storage");
const UPD = ML("Remote Desktop Services - Secure data storage", "en-us/windows-server/remote/remote-desktop-services/rds-plan-secure-data-storage");
const AVD = ML("What is Azure Virtual Desktop?", "en-us/azure/virtual-desktop/overview");

export default {
  id: "vdi",
  order: 40,
  title: "在宅の社員が、東京のデータセンターの仮想デスクトップ（VDI）にリモートでつないで仕事をする",
  lead: "那覇の家の PC のリモートデスクトップクライアントが、東京のデータセンターの RD ゲートウェイへ HTTPS（443）でつなぎ、多要素認証を通って、接続ブローカーが選んだ空きの仮想マシンへ RDP で入るまで。画面は差分を圧縮して届き、キーとマウスだけが上っていく。ファイルは手元に残らない。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "那覇の自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dmz", label: "データセンターの DMZ", place: "tokyo", line: 0 },
    { id: "inner", label: "データセンターの内部LAN（認証とブローカー）", place: "tokyo", line: 1 },
    { id: "vdi", label: "データセンターの VDI 基盤", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（社員の家は那覇、IX とデータセンターは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "社員の自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX と会社のデータセンター", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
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
    ROLES, RDMFA, NPSX, RDVH, NLA, UPD, BCGR, EUDP, EMT, EGFX, TSGU, FPIN, X224,
    AVD, AVDNET, AVDBW, AVDSP, AVDQ, CLIP, DRIVE,
    RFC(1006, "TPKT（TCP の上の ISO トランスポート）"), RFC(2865, "RADIUS"), RFC(9147, "DTLS 1.3"), RFC(8446, "TLS 1.3"),
    RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"), RFC(4861, "IPv6 の近隣探索"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 那覇の自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "自宅の PC（リモートデスクトップクライアント）", zone: "home", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "192.168.1.10", v6: "2001:db8:1::10",
      d: "在宅の社員が使うノート PC。ここで動くリモートデスクトップクライアントが、遠くの仮想デスクトップの画面を映し、キーとマウスの操作を送る。",
      s: [ROLES, BCGR],
      r: "このシナリオの出発点。業務のアプリもファイルもこの PC には入れず、東京の仮想デスクトップを「画面だけ」使う。",
      c: [
        { id: "pc-telework", l: "テレワーク", ly: "L7", r: "家から会社の仕事をする。VDI なら私物に近い PC でも、データを家に持ち帰らずに済む。" },
        {
          id: "pc-client", l: "リモートデスクトップクライアント", t: false, ly: "L7",
          d: "RDP で遠くの Windows の画面を表示し、キーボードとマウスの操作を送るアプリ。Windows のリモートデスクトップ接続（mstsc）や Windows App など。",
          s: [ROLES, BCGR],
          r: "ゲートウェイを通って仮想デスクトップにつなぐ。届いた画面を描き、操作を小さなデータにして送る。",
          rel: ["rdgw", "vd-rdp"],
          c: [
            {
              id: "pc-rdpfile", l: "接続の設定（.rdp）", t: false, ly: "L7", v: "gatewayhostname:s:rdgw.example.jp",
              d: "RDP の接続先・ゲートウェイ・リダイレクトの可否などを書いた設定ファイル。RD Web アクセスやフィードから配られる。",
              s: [ROLES, AVDNET],
              r: "会社が配った設定。ゲートウェイ rdgw.example.jp と「業務デスクトップ」のコレクションが書いてある。",
            },
            { id: "pc-thin", l: "シンクライアント", ly: "L7", r: "PC は画面を映して操作を送るだけ。アプリの処理とデータはデータセンター側にある。" },
            {
              id: "pc-reconnect", l: "自動再接続", t: false, ly: "L7",
              d: "回線が一時的に切れたとき、RDP クライアントが同じセッションへ自動でつなぎ直す働き。セッションはサーバー側に残っている。",
              s: [BCGR, ROLES],
              r: "Wi-Fi が一瞬切れても、仮想マシンの中のアプリは動いたまま。つなぎ直すと続きから使える。",
              rel: ["broker-reconnect"],
            },
            {
              id: "pc-quality", l: "接続の品質の表示", t: false, ly: "L7",
              d: "RDP クライアントの接続バーに出る、回線の品質（帯域と往復時間）の目安。UDP が使われているかも確かめられる。",
              s: [AVDBW, AVDQ],
              r: "操作が重いとき、まずここを見る。往復時間が長い、UDP が使えていない、などが分かる。",
            },
          ],
        },
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレス、同じネットワークの範囲、外へ出るときの出口、名前を調べる先。",
          s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
          r: "IPv4 は家のルーターの DHCP、IPv6 は RA でもらう。IPv4 と IPv6 の両方を持つ。",
          c: [
            { id: "pc-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "家の LAN につなぐと、ルーターから 192.168.1.10 と出口・DNS の設定をもらう。", rel: ["rt-dhcp"] },
            { id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "ルーターの RA のプレフィックス 2001:db8:1::/64 から、自分で 2001:db8:1::10 を作る。", rel: ["rt-ra"] },
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.10/24", v6: "2001:db8:1::10/64", r: "送るパケットの送信元に入る。IPv4 は私設なので、外へ出るときにルーターが NAPT で置き換える。", rel: ["rt-napt"] },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "データセンターはネットワークの外なので、パケットは家のルーターに渡す。" },
            { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.1.1 → 00:00:5E:00:53:01", r: "デフォルトゲートウェイの MAC アドレスを調べる。" },
            { id: "pc-ndp", l: "近隣探索", ly: "L3", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では ICMPv6 の近隣要請と近隣広告で、ゲートウェイの MAC アドレスを調べる。" },
            {
              id: "pc-dns", l: "DNS", ly: "L7",
              r: "ゲートウェイの名前 rdgw.example.jp の IP アドレスを調べる。社内の仮想マシンの名前は、PC からは引かない。",
              rel: ["isprt-res"],
              c: [
                { id: "pc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "rdgw.example.jp → 198.51.100.10", r: "ゲートウェイの公開用の IPv4 アドレス。データセンターのファイアウォールが内側のアドレスに変換する。", rel: ["fw-nat"] },
                { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "rdgw.example.jp → 2001:db8:10::10", r: "ゲートウェイの IPv6 アドレス。変換なしでそのまま届く。" },
              ],
            },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", tc: ["ccna"], ly: "L4",
          r: "まずゲートウェイの 443 番と TCP の接続を作る。UDP が使えないときも、画面と操作はこの TCP の上で流れる。",
          rel: ["rdgw-https"],
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK の3回で接続ができる。那覇〜東京の往復時間がそのまま待ち時間になる。" },
            { id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "宛先は HTTPS の 443 番。RDP の 3389 番を外に開けないので、家や出先のネットワークでも通りやすい。" },
            {
              id: "pc-retrans", l: "再送制御", ly: "L4",
              r: "TCP は落ちたパケットを送り直すまで後ろのデータを渡さない。回線でパケットが落ちると、画面がまとめて止まって見える原因になる。",
              rel: ["vd-rudp"],
            },
            { id: "pc-window", l: "ウィンドウ制御", ly: "L4", r: "ACK を待たずにまとめて送る。往復時間が長い那覇〜東京でも、画面の大きな更新を速く運べる。" },
            { id: "pc-mss", l: "MSS", ly: "L4", v: "1460バイト（MTU 1500 のとき）", r: "1つのセグメントに入れるデータの上限。画面のデータは大きいので、いくつにも分けて運ぶ。" },
          ],
        },
        {
          id: "pc-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
          r: "ゲートウェイとの間を暗号化する。中を通る RDP は、さらに仮想マシンとの間でも TLS で守られる（二重の暗号化）。",
          rel: ["rdgw-tls", "vd-tls"],
          c: [
            {
              id: "pc-sni", l: "SNI", t: false, ly: "TLS", v: "rdgw.example.jp",
              d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。",
              s: [RFC(6066, "TLS の拡張")],
              r: "ゲートウェイの名前を伝え、その名前のサーバー証明書を返してもらう。",
            },
            { id: "pc-ecdh", l: "ECDH", ly: "TLS", r: "PC とゲートウェイが公開値を交換し、それぞれが同じ鍵を計算する。" },
            { id: "pc-certverify", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS", r: "届いた証明書が rdgw.example.jp のもので、期限内で、信頼できる認証局の署名があるかを確かめる。", rel: ["rdgw-cert"] },
            { id: "pc-rootcert", l: "ルート証明書", ly: "TLS", r: "PC に最初から入っている信頼の出発点。公開の認証局の証明書なら、私物の PC でもそのまま確かめられる。" },
          ],
        },
        {
          id: "pc-udp", l: "UDP", tc: ["ccna"], ly: "L4", v: "50010 → 3391",
          r: "TCP とは別に、ゲートウェイの UDP 3391 番へもう1本の通り道を作る。落ちても待たないので、画面と操作の遅れが小さい。",
          rel: ["rdgw-udp", "vd-multi"],
          c: [
            { id: "pc-ephemeral", l: "動的ポート", t: false, ly: "L4", v: "49152〜65535", d: "クライアントが通信のたびに一時的に使うポート番号の範囲。エフェメラルポートともいう。", s: [RFC(6335, "ポート番号の割り当て")], r: "PC 側の 50000 番や 50010 番は、OS がこの範囲から選んだもの。" },
            { id: "pc-udphdr", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけで、順番の管理や再送はしない。", s: [RFC(768, "UDP")], r: "RDP の UDP トランスポートは、この上に順番と再送の仕組みを自分で持つ。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        {
          id: "pc-input", l: "キー入力とマウス", t: false, ly: "L7",
          d: "リモートデスクトップで、手元のキーボードとマウスの操作を相手のコンピューターへ送り、そこで押したことにする仕組み。",
          s: [BCGR, AVDBW],
          r: "上りに流れるのは、ほぼ操作だけ。1回の操作は100バイトにも満たないので帯域はほとんど使わないが、往復時間が操作感を決める。",
          rel: ["vd-input", "core-rtt"],
          c: [
            {
              id: "pc-fastpath", l: "高速パスの入力", t: false, ly: "L7",
              d: "RDP の入力を短い形で送る方式（Fast-Path Input）。TPKT・X.224・MCS の包みを省き、1バイトの見出しの後ろにキーやマウスのイベントを並べる。",
              s: [FPIN],
              r: "キー1つは数バイトのイベントになり、TLS で暗号化されて送られる。",
              c: [{ id: "hdr-fpin", hdr: "fpin" }],
            },
          ],
        },
        {
          id: "pc-decode", l: "画面の描画（デコード）", t: false, ly: "L7",
          d: "届いた画面のデータ（差分の領域と圧縮された絵）を伸長して、手元の画面に描くこと。",
          s: [EGFX, AVDBW],
          r: "変わった部分だけが届くので、それを手元の画面の上に重ねて描く。動画の圧縮は PC の GPU でほどくこともある。",
          rel: ["vd-codec"],
        },
        {
          id: "pc-encap", l: "カプセル化", ly: "L2",
          r: "RDP → TLS → HTTP のトンネル → TLS → TCP → IP → Ethernet の順に包む。RDP の TLS がゲートウェイの TLS の中に入る。",
          c: [
            { id: "pc-frame", l: "Ethernet II フレーム", t: false, ly: "L2", d: "LAN を流れる単位。宛先と送信元の MAC アドレス、中身の種類（タイプ）、データ、誤りを見つける FCS からなる。", s: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }], r: "宛先 MAC は家のルーターの MAC になる。", c: [{ id: "hdr-eth", hdr: "eth" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元と宛先の IP アドレス・TTL・中身のプロトコルなどの欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.10、宛先 198.51.100.10。家のルーターとデータセンターの FW で書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。送信元と宛先のアドレス・ホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::10、宛先 2001:db8:10::10。途中で書き換わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "pc-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "1回のフレームで送れる中身の上限。TLS を二重に重ねるぶん、1パケットに入る画面のデータは少し減る。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "自宅のブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。PC のデフォルトゲートウェイで、IPv4 では外へ出るパケットの送信元を書き換える。",
      c: [
        { id: "rt-dhcp", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.1.2〜100", r: "PC に IP アドレス・サブネットマスク・デフォルトゲートウェイ・DNS サーバーを配る。", rel: ["pc-dhcp"] },
        { id: "rt-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", r: "PC にプレフィックスを知らせ、自分がデフォルトゲートウェイだと伝える。", rel: ["pc-slaac"] },
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "送信元を 192.168.1.10:50000 から 203.0.113.5:61001 に書き換える。UDP の 50010 番も 61010 番に置き換え、返事が来たら戻す。",
          rel: ["pc-addr"],
          c: [
            { id: "rt-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダからもらう、インターネットで通じるアドレス。ゲートウェイからは社員がこのアドレスに見える。" },
            {
              id: "rt-nat-table", l: "変換表", t: false, ly: "L4", v: "192.168.1.10:50010/UDP ⇔ 203.0.113.5:61010",
              d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。",
              s: [RFC(3022, "NAPT")],
              r: "UDP は接続の終わりが分からないので、しばらく通信がないと対応が消える。RDP は定期的に小さなデータを流して保つ。",
            },
          ],
        },
        { id: "rt-dnsfwd", l: "DNSの中継", t: false, ly: "L7", d: "端末から受けた DNS の問い合わせを、プロバイダのフルサービスリゾルバーへ取り次ぐ機能。", s: [RFC(1034, "DNS の考え方")], r: "PC の問い合わせを受けて、プロバイダのリゾルバーへ取り次ぐ。" },
        { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを1台通るごとに1減らす（IPv6 ではホップリミット）。" },
      ],
    },

    /* ---------------- ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: false,
      d: "プロバイダの中で、契約者の回線をまとめてインターネットへつなぐルーター。",
      s: [RFC(4271, "BGP-4")],
      r: "那覇の家の回線を受け、海底ケーブルと国内の基幹回線を通って東京の IX へ送る。",
      c: [
        { id: "isprt-res", l: "キャッシュDNSサーバ", ly: "L7", v4: "198.51.100.53", v6: "2001:db8:53::53", r: "rdgw.example.jp を権威 DNS サーバーまでたどって調べ、答えをしばらく覚えておく。", rel: ["pc-dns"] },
        { id: "isprt-dual", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方を通す。ゲートウェイに AAAA レコードがあれば、PC はふつう IPv6 を先に使う。" },
        { id: "isprt-ipoe", l: "IPoE", ly: "L2", r: "家の回線は IPoE で IPv6 につながる。PPPoE より混みにくく、在宅勤務の時間帯の遅れを減らせる。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "IX", full: "IX とインターネットの基幹ルーター", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "インターネットの基幹にあるルーター。プロバイダやデータセンターの組織（AS）どうしが IX で接続し、BGP で経路を交換する。",
      s: [RFC(4271, "BGP-4")],
      r: "プロバイダの網から会社のデータセンターの網へ、AS をまたいでパケットを渡す。",
      c: [
        {
          id: "core-cable", l: "海底ケーブル", t: false, ly: "L2",
          d: "海の底に敷いた光ファイバーの通信ケーブル。沖縄と九州の間は複数のルートで結ばれている。",
          s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }],
          r: "那覇の家からの画面の通信は、まず海底ケーブルで九州へ渡り、国内の基幹回線で東京へ行く。距離のぶん往復時間がのびる。",
        },
        { id: "core-bgp", l: "BGP", ly: "L3", r: "データセンターのアドレス 198.51.100.0/24 と 2001:db8:10::/48 への経路を、AS どうしが知らせ合う。" },
        {
          id: "core-rtt", l: "RTT", ly: "L4", v: "例：那覇〜東京で約30〜40ミリ秒",
          r: "キーを押してから画面に文字が出るまでには、少なくとも1往復かかる。距離が遠いほど長くなり、操作感を決める。",
          rel: ["pc-input", "vd-latency"],
        },
      ],
    },

    /* ---------------- データセンターの DMZ ---------------- */
    {
      id: "fw", l: "FW", full: "データセンターのファイアウォール", zone: "dmz", col: 0, row: 1, icon: "wall", t: false,
      d: "外（インターネット）・DMZ・内部LAN の3つの口を持ち、決めたルールに合う通信だけを通すルーター兼ファイアウォール。",
      s: [ROLES],
      r: "外からはゲートウェイの TCP 443 と UDP 3391 だけを通す。DMZ から内側へも、ゲートウェイからの必要な通信だけを通す。",
      c: [
        { id: "fw-filter", l: "パケットフィルタリング", ly: "L4", v: "外 → 198.51.100.10：TCP 443・UDP 3391 だけ許可", r: "インターネットから入れるのはゲートウェイの2つの口だけ。仮想マシンの 3389 番には外から直接届かない。" },
        { id: "fw-ips", l: "IPS", ly: "L7", r: "ゲートウェイへのパスワードの総当たりや、既知の脆弱性を狙う通信を見つけて止める。" },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "内から返る応答は、行きの通信を覚えておいて自動で通す。" },
        { id: "fw-nat", l: "NAT", ly: "L3", ip: 4, v: "198.51.100.10 ⇔ 172.16.0.10", r: "公開用のアドレスを、DMZ のゲートウェイのアドレスに1対1で変換する（宛先が書き換わる）。IPv6 では変換しない。", rel: ["pc-arec"] },
        { id: "fw-dmz", l: "DMZ", ly: "L3", v: "172.16.0.0/24・2001:db8:10::/64", r: "外から入ってよいゲートウェイだけを置く区間。ゲートウェイが乗っ取られても、内部LAN には FW のルールが残る。" },
        {
          id: "fw-inner", l: "内側へのルール", t: false, ly: "L4", v: "172.16.0.10 → 172.16.1.0/24：TCP/UDP 3389・RADIUS",
          d: "DMZ から内部LAN へ通してよい通信を、送信元・宛先・ポートで決めたルール。",
          s: [ROLES, NPSX],
          r: "ゲートウェイから仮想マシンの RDP と、認証サーバーの RADIUS だけを通す。",
        },
        {
          id: "fw-3389", l: "RDP を直接公開しない", t: false, ly: "L4",
          d: "RDP の 3389 番をインターネットに開けたままにすると、パスワードの総当たりや RDP の脆弱性を狙った攻撃を受けやすい。ゲートウェイや VPN の内側に置くのが基本。",
          s: [ROLES, RDMFA],
          r: "外に見えるのは HTTPS のゲートウェイだけ。多要素認証を通らないと 3389 番には届かない。",
        },
      ],
    },
    {
      id: "rdgw", l: "RDゲートウェイ", full: "RD ゲートウェイ（rdgw.example.jp）", zone: "dmz", col: 1, row: 1, icon: "shield-lock", t: false,
      v4: "172.16.0.10（公開 198.51.100.10）", v6: "2001:db8:10::10",
      d: "インターネットにいる利用者の RDP を、HTTPS（TCP 443）と UDP で受けて内部の仮想デスクトップへ中継するサーバー。Remote Desktop Services の役割の1つ。",
      s: [ROLES, TSGU],
      r: "外からの唯一の入口。利用者を認証し、許された接続先へだけ RDP を中継する。VPN と違い、PC を社内のネットワークに参加させない。",
      c: [
        {
          id: "rdgw-https", l: "HTTPS", ly: "L7", v: "TCP 443",
          r: "利用者は HTTPS でつなぐ。ふつうの Web と同じ 443 番なので、家やホテルのネットワークでも止められにくい。",
          c: [
            { id: "rdgw-tls", l: "TLS", ly: "TLS", r: "ゲートウェイで TLS を終わらせる。中から出てくるのは RDP（それ自体も TLS で暗号化されている）。" },
            { id: "rdgw-cert", l: "サーバー証明書", t: "サーバ証明書", ly: "TLS", v: "CN=rdgw.example.jp", r: "公開の認証局が発行したもの。名前が rdgw.example.jp と合っていないと、クライアントは接続をやめる。" },
            {
              id: "rdgw-tunnel", l: "メインチャネル（HTTP トランスポート）", t: false, ly: "L7",
              d: "RD ゲートウェイの通り道のうち、HTTP（または RPC over HTTP）の上に作る主なもの。RDP のデータをこの中に入れてファイアウォールを越える。",
              s: [TSGU],
              r: "TLS の中に HTTP のトンネルを作り、その中を RDP が流れる。UDP が使えないときは、画面も入力もすべてここを通る。",
            },
          ],
        },
        {
          id: "rdgw-udp", l: "サイドチャネル（UDP トランスポート）", t: false, ly: "L4", v: "UDP 3391",
          d: "RD ゲートウェイの通り道のうち、UDP の上に作る補助のもの。メインチャネルが HTTP のときだけ作られる。",
          s: [TSGU, ROLES],
          r: "UDP 3391 番で受けて、仮想マシンの UDP 3389 番へ中継する。落ちたパケットを待たないぶん、画面の遅れが小さい。",
          rel: ["vd-multi"],
          c: [{ id: "rdgw-dtls", l: "DTLS", ly: "TLS", r: "UDP の通り道は、TLS の UDP 版である DTLS で暗号化する。", rel: ["vd-rudp"] }],
        },
        {
          id: "rdgw-relay", l: "RDP の中継", t: false, ly: "L4",
          d: "ゲートウェイが利用者側のトンネルを終わらせ、内部の接続先へ別の TCP（UDP）の接続を作って、RDP のデータを受け渡すこと。",
          s: [TSGU, ROLES],
          r: "外側の 443 の接続と、内側の 3389 の接続は別物。IP・ポート・TTL がすべて変わる。",
        },
        {
          id: "rdgw-auth", l: "ゲートウェイでの認証", t: false, ly: "L7",
          d: "RD ゲートウェイが、トンネルを作る前に利用者を確かめること。ID とパスワードに加え、RADIUS で多要素認証を組み合わせられる。",
          s: [NPSX, RDMFA],
          r: "ゲートウェイ自身は RADIUS クライアントになり、判定は認証サーバー（NPS）に任せる。",
          rel: ["nps"],
          c: [
            { id: "rdgw-radius", l: "RADIUS", ly: "L7", v: "UDP 1812", r: "利用者名とパスワードを Access-Request に入れて NPS に送り、Access-Accept か Access-Reject を受け取る。", rel: ["nps-radius"] },
            {
              id: "rdgw-cap", l: "RD CAP", t: false, ly: "L7",
              d: "RD 接続承認ポリシー。誰が RD ゲートウェイにつないでよいか、どの認証方法を求めるかを決める。",
              s: [NPSX],
              r: "「在宅勤務のグループ」に入っていて、多要素認証を通った人だけを通す。NPS で一元管理する。",
            },
            {
              id: "rdgw-rap", l: "RD RAP", t: false, ly: "L7",
              d: "RD リソース承認ポリシー。ゲートウェイを通って、どの内部のコンピューターにつないでよいかを決める。",
              s: [NPSX],
              r: "行き先は VDI の仮想マシンのグループだけ。ほかのサーバーへは中継しない。",
            },
            { id: "rdgw-timeout", l: "タイムアウト", ly: "L7", v: "RADIUS の応答待ち：既定 3秒 → 30〜60秒", r: "スマートフォンで承認する時間を見込んで、NPS の応答を待つ時間をのばしておく。", rel: ["nps-push"] },
            {
              id: "rdgw-log", l: "接続のログ", t: false, ly: "L7", v: "イベント ID 200（CAP 合格）・300（RAP 合格）",
              d: "RD ゲートウェイが、誰がいつどの接続先に入ったかを残す記録（TerminalServices-Gateway の Operational ログ）。",
              s: [NPSX],
              r: "不審な接続の調査や、つながらないときの切り分けに使う。",
            },
          ],
        },
        { id: "rdgw-lb", l: "ロードバランサ", ly: "L4", r: "社員が多いときはゲートウェイを何台か並べ、前に置いたロードバランサーで振り分ける。" },
        {
          id: "rdgw-vpn", l: "リモートアクセス VPN との違い", t: "リモートアクセス VPN", ly: "L3",
          r: "VPN は PC を社内のネットワークに参加させ、ファイルも PC に落とせる。VDI のゲートウェイは画面の中継だけで、PC は社内の IP アドレスを持たない。",
        },
      ],
    },

    /* ---------------- データセンターの内部LAN（認証とブローカー） ---------------- */
    {
      id: "broker", l: "接続ブローカー", full: "RD 接続ブローカー", zone: "inner", col: 0, row: 1, icon: "arrows-split-2", t: false,
      v4: "172.16.1.20", v6: "2001:db8:10:1::20",
      d: "入ってくるリモートデスクトップの接続を受け、コレクションの中のどのサーバーや仮想マシンへつなぐかを決める役割。切れたセッションへのつなぎ直しも受け持つ。",
      s: [ROLES],
      r: "最初の RDP をいったん受け、空いている仮想マシンを選んで、そこへ行くようにクライアントを案内する。",
      c: [
        {
          id: "broker-pool", l: "プール型の仮想デスクトップ", t: false, ly: "L7", v: "「業務デスクトップ」30台",
          d: "同じイメージから作った仮想マシンを何台も用意し、来た人に空いている1台を貸す方式。人ごとに決まった1台を持つ個人用（パーソナル）と対になる。",
          s: [RDVH, ROLES],
          r: "社員は毎回同じマシンとは限らない。どれに入っても同じデスクトップに見える。",
          c: [
            {
              id: "broker-idle", l: "空きの割り当て", t: false, ly: "L7", v: "vdi-017（172.16.1.117）",
              d: "ブローカーが、プールの中でまだ誰も使っていない仮想マシンを選び、利用者に割り当てること。",
              s: [RDVH, ROLES],
              r: "使用中のマシンを避けて vdi-017 を選ぶ。止まっていれば仮想化ホストに起動を頼む。",
              rel: ["hv-vm"],
            },
          ],
        },
        {
          id: "broker-collection", l: "コレクション", t: false, ly: "L7", v: "業務デスクトップ",
          d: "Remote Desktop Services で、同じ用途のサーバーや仮想マシンをまとめ、使ってよい利用者のグループを決めた単位。",
          s: [ROLES],
          r: "「業務デスクトップ」のコレクションに、在宅勤務のグループだけを入れてある。",
        },
        {
          id: "broker-web", l: "RD Web アクセス", t: false, ly: "L7",
          d: "使えるデスクトップやアプリを Web のページ（ポータル）で一覧にし、接続の設定を配る役割。HTTPS（TCP 443）で使う。",
          s: [ROLES],
          r: "社員はここ（またはフィード）から .rdp の設定を受け取る。小さな会社ではゲートウェイと同じサーバーに置く。",
          rel: ["pc-rdpfile"],
        },
        {
          id: "broker-ha", l: "ブローカーの冗長化", t: false, ly: "L7",
          d: "RD 接続ブローカーを複数台にして、1台が止まっても接続を受けられるようにすること。セッションの情報は SQL のデータベースに置く。",
          s: [ROLES],
          r: "ブローカーが止まると誰も新しく入れないので、2台以上で動かす。",
        },
        {
          id: "broker-redirect", l: "リダイレクト", t: false, ly: "L7",
          d: "ブローカーが接続先を決めたあと、クライアントにその行き先（とルーティングトークン）を返し、そこへつなぎ直させること。",
          s: [ROLES, X224],
          r: "クライアントは同じゲートウェイを通って、今度は vdi-017 の 3389 番へつなぎ直す。",
        },
        {
          id: "broker-reconnect", l: "セッションへの再接続", t: false, ly: "L7",
          d: "切断したセッションが残っていれば、ブローカーが同じサーバー（仮想マシン）へ利用者を戻すこと。",
          s: [ROLES],
          r: "ウィンドウを閉じただけならセッションは残る。次につなぐと、作業の続きの画面に戻る。",
          rel: ["pc-reconnect"],
        },
      ],
    },
    {
      id: "nps", l: "認証サーバー", full: "認証サーバー（NPS と多要素認証の拡張機能）", zone: "inner", col: 1, row: 1, icon: "user-check", t: false,
      v4: "172.16.1.30", v6: "2001:db8:10:1::30",
      d: "Windows Server のネットワークポリシーサーバー（NPS）。RADIUS サーバーとして認証と承認を行い、拡張機能でクラウドの多要素認証につなぐ。",
      s: [NPSX],
      r: "ゲートウェイから頼まれて、パスワードの確認と多要素認証をし、結果を RADIUS で返す。",
      c: [
        { id: "nps-radius", l: "RADIUS サーバー", t: "RADIUS", ly: "L7", v: "UDP 1812", r: "ゲートウェイの Access-Request を受け、Active Directory でパスワードを確かめる。", rel: ["rdgw-radius", "ad-ad"] },
        { id: "nps-aaa", l: "AAA", ly: "L7", r: "認証（だれか）・承認（何をしてよいか）・記録（いつ使ったか）をまとめて受け持つ。" },
        {
          id: "nps-secret", l: "共有シークレット", t: false, ly: "L7",
          d: "RADIUS のクライアントとサーバーが前もって決めておく秘密の文字列。メッセージの正しさの確認とパスワードの隠しに使う。",
          s: [RFC(2865, "RADIUS"), NPSX],
          r: "ゲートウェイと NPS が同じ値を持つ。合わないと要求は捨てられる。",
        },
        {
          id: "nps-mfa", l: "多要素認証", ly: "L7",
          r: "パスワード（知識）に、社員のスマートフォン（所持）での承認を加える。パスワードが漏れても、それだけでは入れない。",
          c: [
            {
              id: "nps-ext", l: "NPS 拡張機能", t: false, ly: "L7",
              d: "NPS に入れて、RADIUS の認証に Microsoft Entra の多要素認証を加える拡張機能。パスワードが合ったあとで2つめの確認を頼む。",
              s: [NPSX],
              r: "AD でパスワードが合うと、インターネット越しにクラウドの多要素認証へ確認を頼む。",
            },
            {
              id: "nps-push", l: "プッシュ通知での承認", t: false, ly: "L7",
              d: "認証アプリ（Microsoft Authenticator など）に届く通知で、本人が「承認」か「拒否」を選ぶ確認の方法。",
              s: [NPSX],
              r: "社員のスマートフォンに通知が届き、「承認」を押す。承認までの数秒〜数十秒、ゲートウェイは返事を待つ。",
              rel: ["rdgw-timeout"],
            },
            {
              id: "nps-entra", l: "Microsoft Entra ID", t: false, ly: "L7",
              d: "Microsoft のクラウドの ID 管理サービス。オンプレミスの Active Directory の利用者を同期して、多要素認証などを行う。",
              s: [NPSX],
              r: "社内の AD の社員アカウントが同期してあり、登録したスマートフォンへ確認を送る。",
            },
            {
              id: "nps-app", l: "認証アプリ", t: false, ly: "L7",
              d: "スマートフォンに入れて、多要素認証の通知に応えたり、ワンタイムのコードを出したりするアプリ。",
              s: [NPSX],
              r: "社員のスマートフォンの Microsoft Authenticator。通知で「承認」を押す。",
            },
            { id: "nps-otp", l: "ワンタイムパスワード", ly: "L7", r: "RD ゲートウェイの画面にはコードを入れる欄がないので、この形では使えない。プッシュ通知か電話で確かめる。" },
          ],
        },
      ],
    },
    {
      id: "ad", l: "AD", full: "ドメインコントローラー（Active Directory）", zone: "inner", col: 1, row: 0, icon: "address-book", t: false,
      v4: "172.16.1.40", v6: "2001:db8:10:1::40",
      d: "社内の利用者とコンピューターのアカウントを管理し、認証するサーバー。社内の DNS も受け持つことが多い。",
      s: [NPSX, NLA],
      r: "社員のアカウント（corp\\tanaka）を持つ。NPS のパスワード確認と、仮想マシンへのサインインの両方で使う。",
      c: [
        { id: "ad-ad", l: "Active Directory", ly: "L7", r: "社員のアカウントとグループ（在宅勤務・VDI 利用者）を管理する。RD CAP の条件もこのグループで決める。" },
        { id: "ad-dns", l: "DNS", ly: "L7", v: "vdi-017.corp.example.jp → 172.16.1.117", r: "社内の名前を引く DNS。ゲートウェイやブローカーは、仮想マシンの名前をここで調べる。PC からは見えない。" },
        { id: "ad-ntp", l: "NTP", ly: "L7", r: "仮想マシンやサーバーの時計を AD に合わせる。Kerberos は時計が大きくずれる（既定5分）と認証に失敗する。", rel: ["ad-kerberos"] },
        { id: "ad-kerberos", l: "Kerberos", ly: "L7", r: "仮想マシンへのサインインを、チケットで確かめる。パスワードそのものはネットワークに流れない。" },
        {
          id: "ad-gpo", l: "グループポリシー", t: false, ly: "L7",
          d: "Active Directory で、ドメインのコンピューターや利用者に設定をまとめて配る仕組み（GPO）。",
          s: [CLIP, DRIVE],
          r: "仮想マシンに「クリップボードのリダイレクトを許可しない」「ドライブのリダイレクトを許可しない」を配る。",
          rel: ["vd-clip", "vd-drive"],
        },
      ],
    },

    /* ---------------- データセンターの VDI 基盤 ---------------- */
    {
      id: "hv", l: "仮想化ホスト", full: "仮想化ホスト（ハイパーバイザー）", zone: "vdi", col: 0, row: 1, icon: "server-2", t: "ハイパーバイザー",
      v4: "172.16.1.5",
      r: "1台の物理サーバーの上で、社員の仮想デスクトップを何十台も動かす。RD 仮想化ホストの役割で、ブローカーの頼みを受けて仮想マシンを用意する。",
      c: [
        { id: "hv-type", l: "ハイパーバイザー型仮想化", ly: "L7", r: "ホスト OS を挟まず、ハイパーバイザーの上で直接 Windows のデスクトップを動かす（Hyper-V など）。" },
        { id: "hv-vm", l: "仮想マシン", ly: "L7", v: "1台あたり 2vCPU・8GB", r: "社員1人に1台。CPU・メモリ・ディスクは物理サーバーの資源を分けて使う。", rel: ["broker-idle"] },
        { id: "hv-vswitch", l: "仮想スイッチ", ly: "L2", r: "仮想マシンの仮想 NIC（MAC 00:00:5E:00:53:77）を、物理サーバーの NIC を通して内部LAN につなぐ。" },
        {
          id: "hv-gold", l: "マスターイメージ", t: false, ly: "L7",
          d: "OS と業務アプリを入れて整えた、仮想マシンのひな形のディスク。ここから同じ構成の仮想マシンをまとめて作る（ゴールデンイメージともいう）。",
          s: [RDVH],
          r: "アプリの更新はマスターイメージに1回入れて、プールの仮想マシンを作り直す。",
        },
        {
          id: "hv-rollback", l: "サインアウトで元に戻す", t: false, ly: "L7",
          d: "プール型の仮想マシンで、利用者がサインアウトしたときに変更を捨て、ひな形の状態に戻す設定。",
          s: [RDVH],
          r: "マルウェアが入っても次の人には残らない。個人の設定はユーザープロファイルディスクに分けて残す。",
        },
        { id: "hv-live", l: "ライブマイグレーション", ly: "L7", r: "ホストの保守のとき、使用中の仮想デスクトップを止めずに別のホストへ移す。社員の画面は切れない。" },
        { id: "hv-san", l: "SAN", ly: "L2", r: "仮想マシンのディスクを共有のストレージに置く。どのホストからも同じディスクが見えるので、ライブマイグレーションできる。" },
        { id: "hv-vdi", l: "VDI", ly: "L7", r: "このシナリオの仕組み全体。デスクトップはデータセンターの仮想マシンで動き、手元には画面だけが届く。" },
        {
          id: "hv-daas", l: "DaaS", ly: "L7",
          r: "同じ仕組みをクラウドのサービスとして借りる形（Azure Virtual Desktop など）。ゲートウェイとブローカーは事業者が動かし、会社は仮想マシンとポリシーを用意する。",
          c: [
            {
              id: "hv-reverse", l: "逆向きの接続（リバースコネクト）", t: false, ly: "L4",
              d: "Azure Virtual Desktop で、仮想マシンが外から接続を待たず、自分からサービスのゲートウェイへ HTTPS で出ていき、そこで利用者の接続とつなぐ方式。仮想マシンに受け口のポートを開けなくてよい。",
              s: [AVDNET],
              r: "このシナリオの FW の「内側へのルール」がいらなくなる。UDP は DS Shortpath（STUN・TURN）で直接つなぎにいく。",
              rel: ["fw-inner"],
            },
          ],
        },
      ],
    },
    {
      id: "vd", l: "仮想デスクトップ", full: "仮想デスクトップ（vdi-017）", zone: "vdi", col: 1, row: 1, icon: "device-desktop", t: false,
      v4: "172.16.1.117", v6: "2001:db8:10:1::117",
      d: "仮想化ホストの上で動く Windows の仮想マシン。社員の業務アプリはここで動き、画面だけがリモートデスクトップで送られる。",
      s: [RDVH, BCGR],
      r: "社員の本当の作業場所。RDP サーバーとして画面を送り、キーとマウスの操作を受け取る。",
      c: [
        {
          id: "vd-rdp", l: "RDP", t: false, ly: "L7", v: "TCP 3389・UDP 3389",
          d: "Remote Desktop Protocol。遠くのコンピューターの画面の情報を利用者へ送り、利用者の入力を遠くのコンピューターへ運ぶプロトコル。サーバーは標準で TCP 3389 番で待つ。",
          s: [BCGR],
          r: "仮想マシンが RDP サーバー。ゲートウェイからの接続を 3389 番で受ける。",
          c: [
            {
              id: "vd-x224", l: "X.224 接続要求", t: false, ly: "L7",
              d: "RDP の接続の最初に、クライアントが送るメッセージ。TPKT の包みに入り、ルーティングトークンや使える暗号方式（TLS・CredSSP など）の希望を伝える。",
              s: [X224, RFC(1006, "TPKT")],
              r: "最初はブローカーへ、リダイレクトのあとは vdi-017 へ送る。2回目はトークンでブローカーが決めた相手だと分かる。",
              c: [{ id: "hdr-tpkt", hdr: "tpkt" }],
            },
            {
              id: "vd-nla", l: "ネットワークレベル認証（NLA）", t: false, ly: "L7",
              d: "リモートデスクトップで、サインイン画面やセッションを作る前に利用者を認証する方式。サーバーの資源を使う前に確かめるので、攻撃を受けにくい。",
              s: [NLA],
              r: "資格情報が正しいと分かってから、仮想マシンは Windows のセッションを作る。",
              c: [
                {
                  id: "vd-credssp", l: "CredSSP", t: false, ly: "TLS",
                  d: "Credential Security Support Provider。TLS の中で Kerberos や NTLM の認証を行い、確かめたうえで資格情報をサーバーへ渡すプロトコル。NLA の土台。",
                  s: [NLA],
                  r: "TLS の中で Kerberos を使って社員を確かめ、サインインに使う資格情報を渡す。",
                  rel: ["ad-kerberos"],
                },
              ],
            },
            { id: "vd-tls", l: "TLS", ly: "TLS", r: "クライアントと仮想マシンの間の TLS。ゲートウェイの TLS の内側にもう1つできるので、ゲートウェイでも RDP の中身は読めない。" },
            {
              id: "vd-multi", l: "マルチトランスポート", t: false, ly: "L4",
              d: "RDP のメインの接続（TCP）に加えて、UDP の通り道を別に作り、画面などのデータをそちらへ移す拡張。UDP が使えなければ TCP のまま続く。",
              s: [EMT, BCGR],
              r: "接続ができると、仮想マシンが UDP の通り道を作ろうと申し出る。",
              c: [
                {
                  id: "vd-rudp", l: "RDP の UDP トランスポート", t: false, ly: "L4",
                  d: "RDP を UDP で運ぶための仕組み。順番と再送を自分で管理する「信頼型」と、落ちても送り直さない「損失許容型」がある。信頼型は TLS、損失許容型は DTLS で守る。",
                  s: [EUDP, EMT],
                  r: "TCP のように1つの落ちたパケットで後ろ全部を止めないので、遅れのばらつきが小さい。",
                  rel: ["pc-retrans"],
                },
              ],
            },
          ],
        },
        {
          id: "vd-gfx", l: "画面転送", t: false, ly: "L7",
          d: "サーバーで描いたデスクトップの画面を、圧縮して利用者の端末へ送ること。端末はそれを表示するだけ。",
          s: [EGFX, AVDBW],
          r: "1920×1080 の画面をそのまま毎秒30回送ると約237Mbps になる。そこで、いろいろな工夫で大きく減らす。",
          c: [
            { id: "vd-diff", l: "差分だけ送る", t: false, ly: "L7", d: "画面のうち、前の絵から変わった部分だけを送ること。変化がなければ何も送らない。", s: [AVDBW], r: "文字を打つときは、カーソルのまわりの小さな四角だけが送られる。止まっていれば通信はほぼゼロ。" },
            {
              id: "vd-codec", l: "H.264/AVC", t: false, ly: "L7",
              d: "動画の圧縮に広く使われる符号化方式。RDP のグラフィックスパイプラインでは、動きの多い画面をこれで圧縮して送る。",
              s: [EGFX, AVDBW],
              r: "動画やスクロールのような動きの多い部分は、動画の方式でまとめて圧縮する。",
              c: [
                { id: "vd-lossy", l: "非可逆圧縮", ly: "L7", r: "写真や動画は、目立たない情報を捨てて小さくする。少しぼやけても、すぐに細かい絵で上書きされる。" },
                { id: "vd-lossless", l: "可逆圧縮", ly: "L7", r: "文字や窓の線は、にじむと読めないので、元どおりに戻せる方式で送る。" },
              ],
            },
            { id: "vd-avc444", l: "AVC 444 モード", t: false, ly: "L7", d: "色の情報を間引かずに H.264/AVC で送る RDP のグラフィックスの形。文字のにじみが少ない代わりに、文書作業では帯域を多めに使う。", s: [AVDBW, EGFX], r: "文字の多い事務作業で、細い文字の色がにじまないようにする。" },
            { id: "vd-cache", l: "クライアント側のキャッシュ", t: false, ly: "L7", d: "一度送った絵の部品を端末に覚えさせ、同じものは番号だけで描かせる工夫。", s: [AVDBW], r: "アイコンやボタンなど、何度も出る絵は2回目から送らない。" },
            { id: "vd-fps", l: "フレームレートの調整", t: false, ly: "L7", d: "1秒あたりに画面を送る回数を、回線の空きと画面の動きに合わせて変えること。", s: [AVDBW], r: "帯域が足りないときは回数と画質を下げ、操作の反応を優先する。" },
            {
              id: "vd-bw", l: "帯域", t: false, ly: "L2", v: "例：文書作成 0.1〜0.3Mbps、動画 2.5〜9.5Mbps",
              d: "回線が一定の時間に運べるデータの量。bps（ビット毎秒）で表す。",
              s: [AVDBW],
              r: "ふだんの事務作業なら細い回線で足りる。動画や印刷は多く使う。RDP は回線の空きと往復時間を測り続けて合わせる。",
            },
            { id: "vd-latency", l: "遅延", tc: ["ccna"], ly: "L4", v: "目安：150ミリ秒まで", r: "画面の描き直しや動画がない作業なら、往復150ミリ秒ほどまでは気にならない。200ミリ秒を超えると操作感が落ちる。", rel: ["core-rtt"] },
            { id: "vd-jitter", l: "ジッター", ly: "L4", r: "遅れのばらつき。ばらつくと、カーソルがときどき飛ぶように感じる。" },
            { id: "vd-qos", l: "QoS", ly: "L3", r: "社内の回線では、RDP の UDP に優先の印（DSCP）を付けたり、使う帯域に上限を決めたりできる。" },
          ],
        },
        {
          id: "vd-dvc", l: "仮想チャネル", t: false, ly: "L7",
          d: "RDP の1本の接続の中を、画面・入力・クリップボード・プリンターなどの用途ごとに分けた通り道。",
          s: [AVDBW, BCGR],
          r: "画面も入力もリダイレクトも、同じ接続の中の別のチャネルとして流れる。UDP の通り道ができると、まとめてそちらへ移る。",
          c: [
            { id: "vd-heartbeat", l: "ハートビート", t: false, ly: "L7", v: "約20バイト／5秒", d: "通信が生きていることを確かめるため、定期的に送り合う小さなデータ。", s: [AVDBW], r: "画面が止まっていても少しずつ流れるので、家のルーターの NAPT の変換表が消えにくい。", rel: ["rt-nat-table"] },
          ],
        },
        {
          id: "vd-input", l: "入力の受け取り", t: false, ly: "L7",
          d: "RDP サーバーが、届いたキーやマウスのイベントを、その場で押したことにして OS に渡すこと。",
          s: [BCGR],
          r: "受け取ったキーで文字を入れ、変わった画面の部分をすぐに送り返す。",
          rel: ["pc-input"],
        },
        {
          id: "vd-redir", l: "デバイスのリダイレクト", t: false, ly: "L7",
          d: "手元の端末のクリップボード・ドライブ・プリンターなどを、リモートのセッションの中から使えるようにする仕組み。",
          s: [CLIP, DRIVE, BCGR],
          r: "便利だが、データを手元に持ち出す道にもなる。会社のポリシーで止める。",
          c: [
            {
              id: "vd-clip", l: "クリップボードのリダイレクト", t: false, ly: "L7", v: "redirectclipboard:i:0",
              d: "手元とリモートの間でコピーと貼り付けをできるようにする設定。向き（どちらからどちらへ）や種類を絞れる製品もある。",
              s: [CLIP],
              r: "禁止にしてあるので、仮想マシンの中でコピーした文字を手元の PC に貼れない。",
            },
            {
              id: "vd-drive", l: "ドライブのリダイレクト", t: false, ly: "L7", v: "drivestoredirect:s:（空＝しない）",
              d: "手元の PC のディスクや USB メモリを、リモートのセッションの中にドライブとして見せる設定。",
              s: [DRIVE],
              r: "禁止にしてあるので、手元のディスクにファイルを保存できない。クリップボードでのファイルのコピーも止まる。",
            },
            { id: "vd-print", l: "プリンターのリダイレクト", t: false, ly: "L7", d: "手元の PC につながったプリンターで、リモートのセッションから印刷できるようにする設定。", s: [AVDBW], r: "許すかどうかは会社次第。印刷のデータは画面より大きく、帯域を多く使う。" },
            { id: "vd-dlp", l: "DLP", ly: "L7", r: "リダイレクトを止めるのも情報漏えい対策の1つ。仮想マシン側で、メールや Web へ機密を出すのを見張る仕組みと組み合わせる。" },
          ],
        },
        {
          id: "vd-data", l: "データは手元に残らない", t: false, ly: "L7",
          d: "VDI では、ファイルとアプリの処理がデータセンター側にあり、端末には画面の絵しか届かないこと。端末をなくしても業務のデータは漏れにくい。",
          s: [ROLES, AVD],
          r: "作業したファイルはデータセンターの中に保存される。PC を家に置き忘れても、盗まれても、中に業務のファイルはない。",
          c: [
            {
              id: "vd-fs", l: "ファイルサーバー", t: false, ly: "L7",
              d: "社内でファイルを共有して保存するサーバー。Windows では SMB でつなぐ。",
              s: [ROLES],
              r: "作業したファイルは、仮想マシンから同じデータセンターのファイルサーバーに保存する。社内の LAN の中だけで速く読み書きできる。",
            },
            {
              id: "vd-profile", l: "ユーザープロファイルディスク", t: false, ly: "L7",
              d: "利用者ごと・コレクションごとの仮想ディスク（VHD）をファイル共有に置き、サインインのたびにつないで、設定やドキュメントをどのマシンでも同じに見せる仕組み（UPD）。",
              s: [UPD],
              r: "毎回違う仮想マシンに入っても、デスクトップの設定やドキュメントがついてくる。",
            },
          ],
        },
        { id: "vd-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "172.16.1.117/24", v6: "2001:db8:10:1::117/64", r: "内部LAN のアドレス。インターネットからは見えず、ゲートウェイからだけ届く。" },
      ],
    },
  ],

  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "core"], ["core", "fw"], ["fw", "rdgw"],
    ["fw", "broker"], ["fw", "nps"], ["nps", "ad"], ["broker", "hv"], ["hv", "vd"], ["fw", "vd"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "那覇の家で、社員が PC を LAN につなぐ。家のルーターの DHCP で 192.168.1.10・デフォルトゲートウェイ・DNS サーバーをもらう。", path: ["pc", "rt", "pc"], on: ["pc-ipconf", "pc-dhcp", "rt-dhcp", "pc-addr", "pc-gw", "pc-telework"] },
    { ip: 6, t: "那覇の家で、社員が PC を LAN につなぐ。ルーターの RA のプレフィックスから、SLAAC で 2001:db8:1::10 を作る。", path: ["pc", "rt", "pc"], on: ["pc-ipconf", "pc-slaac", "rt-ra", "pc-addr", "pc-gw", "pc-telework", "isprt-ipoe"] },
    { t: "リモートデスクトップクライアントを開き、会社が配った接続の設定で「業務デスクトップ」を選ぶ。行き先はゲートウェイ rdgw.example.jp。PC には業務のアプリもファイルも入っていない。", path: ["pc"], on: ["pc-client", "pc-rdpfile", "pc-thin", "broker-web"] },
    { ip: 4, t: "ゲートウェイの MAC を ARP で調べ、rdgw.example.jp の A レコードを問い合わせる。プロバイダのリゾルバーが 198.51.100.10 を返す。", path: ["pc", "rt", "isprt", "rt", "pc"], on: ["pc-arp", "pc-dns", "pc-arec", "rt-dnsfwd", "isprt-res"] },
    { ip: 6, t: "ゲートウェイの MAC を近隣探索で調べ、rdgw.example.jp の AAAA レコードを問い合わせる。答えは 2001:db8:10::10。", path: ["pc", "rt", "isprt", "rt", "pc"], on: ["pc-ndp", "pc-dns", "pc-aaaa", "rt-dnsfwd", "isprt-res"] },
    { ip: 4, t: "ゲートウェイの 443 番へ TCP の SYN を送る。家のルーターが NAPT で送信元を、データセンターの FW が NAT で宛先を書き換える。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "61001", dport: "443", note: "NAPT で送信元の IP とポートが書き換わる。MAC はルーターを越えるたびに付け替える。" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "55", sport: "61001", dport: "443", note: "海底ケーブルと国内の基幹回線を通り、途中のルーターの数だけ TTL が減る。" },
      { seg: ["fw", "rdgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.5", dip: "172.16.0.10", ttl: "54", sport: "61001", dport: "443", note: "FW がルール（TCP 443 は許可）を確かめ、NAT で宛先を DMZ のゲートウェイのアドレスに書き換える。" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "rt-napt", "rt-global", "rt-ttl", "core-bgp", "fw-filter", "fw-nat", "fw-dmz", "fw-3389", "fw-ips", "core-cable", "isprt-dual"] },
    { ip: 6, t: "ゲートウェイの 443 番へ TCP の SYN を送る。IPv6 では NAPT も NAT もなく、2001:db8:1::10 から 2001:db8:10::10 へそのまま届く。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:10::10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:10::10", ttl: "63", sport: "50000", dport: "443", note: "IPv6 では書き換えなし。変わるのは MAC とホップリミットだけ。" },
      { seg: ["fw", "rdgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:1::10", dip: "2001:db8:10::10", ttl: "54", sport: "50000", dport: "443", note: "FW はルールで通すかどうかだけを決める。途中のルーターの数だけホップリミットが減る。" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "rt-ttl", "core-bgp", "fw-filter", "fw-dmz", "fw-3389", "fw-ips", "core-cable", "isprt-dual"] },
    { t: "TLS 1.3 の ClientHello（SNI は rdgw.example.jp）を送る。ゲートウェイがサーバー証明書を返し、PC はルート証明書から署名をたどって確かめる。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "core", "isprt", "rt", "pc"], on: ["pc-tls", "pc-sni", "pc-ecdh", "pc-certverify", "pc-rootcert", "rdgw-https", "rdgw-tls", "rdgw-cert", "fw-stateful", "rdgw-lb"] },
    { t: "暗号化した TLS の中で、HTTP のトンネル（メインチャネル）を作る要求を送り、社員の利用者名とパスワードを渡す。VPN と違い、PC に社内のアドレスは配られない。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw"], on: ["rdgw-tunnel", "rdgw-auth", "pc-encap", "pc-frame", "pc-ip4hdr", "pc-ip6hdr", "rdgw-vpn"] },
    { t: "ゲートウェイは RADIUS クライアントとして、Access-Request を NPS の UDP 1812 番へ送る。NPS は Active Directory でパスワードを確かめる。", path: ["rdgw", "fw", "nps", "ad", "nps"], pk: [
      { seg: ["rdgw", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: ["172.16.0.10", "2001:db8:10::10"], dip: ["172.16.1.30", "2001:db8:10:1::30"], ttl: "64", sport: "50100", dport: "1812" },
      { seg: ["fw", "nps"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:32", sip: ["172.16.0.10", "2001:db8:10::10"], dip: ["172.16.1.30", "2001:db8:10:1::30"], ttl: "63", sport: "50100", dport: "1812", note: "DMZ から内部LAN へは FW がルーターとして転送する。内側へのルールで RADIUS だけを通し、MAC を付け替えて TTL を1減らす。" },
    ], on: ["rdgw-radius", "nps-radius", "nps-aaa", "nps-secret", "ad-ad", "fw-inner", "rdgw-auth"] },
    { t: "パスワードが合うと、NPS 拡張機能がインターネット越しにクラウドの多要素認証を頼む。社員のスマートフォンにプッシュ通知が届き、社員が「承認」を押す。", path: ["nps", "fw", "core", "fw", "nps"], on: ["nps-mfa", "nps-ext", "nps-push", "nps-entra", "nps-app", "nps-otp", "rdgw-timeout"] },
    { t: "NPS が Access-Accept を返し、RD CAP に合格する。ゲートウェイは RD RAP で、行き先が VDI の仮想マシンのグループかを確かめ、ログに残す。", path: ["nps", "fw", "rdgw"], on: ["rdgw-cap", "rdgw-rap", "rdgw-log", "ad-ad"] },
    { t: "トンネルの中で、クライアントが RDP の X.224 接続要求を送る。ゲートウェイはそれを接続ブローカーの 3389 番へ中継する。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "broker"], on: ["vd-rdp", "vd-x224", "rdgw-relay", "broker-collection", "broker-ha"] },
    { t: "ブローカーはプールの中から空いている vdi-017 を選び、仮想化ホストに準備を頼む。止まっていれば、マスターイメージから作った仮想マシンを起動する。", path: ["broker", "hv", "vd"], on: ["broker-pool", "broker-idle", "hv-type", "hv-vm", "hv-gold", "hv-vdi", "hv-daas", "hv-reverse", "hv-san"] },
    { t: "ブローカーはクライアントにリダイレクト（行き先 vdi-017 とルーティングトークン）を返す。クライアントは同じゲートウェイを通って接続し直す。", path: ["broker", "fw", "rdgw", "fw", "core", "isprt", "rt", "pc"], on: ["broker-redirect", "vd-x224", "pc-client", "ad-dns"] },
    { ip: 4, t: "ゲートウェイが vdi-017 の 3389 番へ新しい TCP の接続を作り、トンネルの中の RDP を受け渡す。外側の 443 の接続とは別物になる。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "vd"], pk: [
      { seg: ["fw", "rdgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.5", dip: "172.16.0.10", ttl: "54", sport: "61001", dport: "443" },
      { seg: ["rdgw", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "172.16.0.10", dip: "172.16.1.117", ttl: "64", sport: "50200", dport: "3389", note: "ゲートウェイがトンネルを終わらせ、仮想マシンへ別の TCP 接続を作る。IP・ポート・TTL がすべて新しくなる。" },
      { seg: ["fw", "vd"], dmac: "00:00:5E:00:53:77", smac: "00:00:5E:00:53:32", sip: "172.16.0.10", dip: "172.16.1.117", ttl: "63", sport: "50200", dport: "3389", note: "FW が内側へのルールで 3389 番を通し、MAC を付け替えて TTL を1減らす。仮想スイッチは MAC を変えない。" },
    ], on: ["rdgw-relay", "fw-inner", "vd-rdp", "vd-addr", "hv-vswitch"] },
    { ip: 6, t: "ゲートウェイが vdi-017（2001:db8:10:1::117）の 3389 番へ新しい TCP の接続を作り、トンネルの中の RDP を受け渡す。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "vd"], pk: [
      { seg: ["fw", "rdgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:1::10", dip: "2001:db8:10::10", ttl: "54", sport: "50000", dport: "443" },
      { seg: ["rdgw", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "2001:db8:10::10", dip: "2001:db8:10:1::117", ttl: "64", sport: "50200", dport: "3389", note: "IPv6 でも、ゲートウェイの中継で接続は別物になる。送信元はゲートウェイ自身のアドレス。" },
      { seg: ["fw", "vd"], dmac: "00:00:5E:00:53:77", smac: "00:00:5E:00:53:32", sip: "2001:db8:10::10", dip: "2001:db8:10:1::117", ttl: "63", sport: "50200", dport: "3389", note: "FW を越えるのでホップリミットが1減る。" },
    ], on: ["rdgw-relay", "fw-inner", "vd-rdp", "vd-addr", "hv-vswitch"] },
    { t: "クライアントと vdi-017 の間で、トンネルの内側にもう1つ TLS を作る。NLA（CredSSP）で、セッションを作る前に Kerberos で社員を確かめる。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "vd", "fw", "ad"], on: ["vd-tls", "vd-nla", "vd-credssp", "ad-kerberos", "ad-ntp", "pc-tls"] },
    { t: "vdi-017 がマルチトランスポートを申し出る。クライアントはゲートウェイの UDP 3391 番へ DTLS の通り道を作り、ゲートウェイは vdi-017 の UDP 3389 番へ中継する。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "vd"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["198.51.100.10", "2001:db8:10::10"], ttl: "64", sport: "50010", dport: "3391" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.10", "2001:db8:10::10"], ttl: "63", sport: ["61010", "50010"], dport: "3391", note: "IPv4 では UDP も NAPT で変換表に載る。IPv6 は書き換えなし。" },
      { seg: ["fw", "rdgw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["172.16.0.10", "2001:db8:10::10"], ttl: "54", sport: ["61010", "50010"], dport: "3391", note: "FW のルールで UDP 3391 を通す。IPv4 は NAT で宛先が書き換わる。" },
      { seg: ["rdgw", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: ["172.16.0.10", "2001:db8:10::10"], dip: ["172.16.1.117", "2001:db8:10:1::117"], ttl: "64", sport: "50300", dport: "3389", note: "ゲートウェイが DTLS を終わらせ、仮想マシンの UDP 3389 番へ別の流れとして送る。" },
    ], on: ["vd-multi", "vd-rudp", "rdgw-udp", "rdgw-dtls", "pc-udp", "pc-ephemeral", "pc-udphdr", "rt-nat-table", "fw-filter"] },
    { t: "サインインが終わり、デスクトップの画面が届く。変わった部分だけを、文字は可逆、写真や動きは H.264 の非可逆で圧縮し、UDP で送る。PC はほどいて描く。", path: ["vd", "fw", "rdgw", "fw", "core", "isprt", "rt", "pc"], pk: [
      { seg: ["vd", "fw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:77", sip: ["172.16.1.117", "2001:db8:10:1::117"], dip: ["172.16.0.10", "2001:db8:10::10"], ttl: "64", sport: "3389", dport: "50300" },
      { seg: ["rdgw", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: ["172.16.0.10", "2001:db8:10::10"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "64", sport: "3391", dport: ["61010", "50010"], note: "ゲートウェイが画面のデータを DTLS に入れ直し、社員の家へ向けて送り出す。" },
      { seg: ["fw", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: ["198.51.100.10", "2001:db8:10::10"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "63", sport: "3391", dport: ["61010", "50010"], note: "IPv4 では FW の NAT が、送信元を公開用の 198.51.100.10 に戻す。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["198.51.100.10", "2001:db8:10::10"], dip: ["192.168.1.10", "2001:db8:1::10"], ttl: "54", sport: "3391", dport: "50010", note: "IPv4 では家のルーターが変換表を見て、宛先を PC の 192.168.1.10:50010 に戻す。" },
    ], on: ["vd-gfx", "vd-diff", "vd-codec", "vd-lossy", "vd-lossless", "vd-cache", "vd-avc444", "vd-dvc", "pc-decode", "pc-window", "fw-stateful", "hv-vdi"] },
    { t: "社員がキーを押す。高速パスの入力イベント（数バイト）が TLS に包まれて上っていく。vdi-017 が文字を入れ、変わった部分を送り返す。1往復の時間がそのまま反応の遅れになる。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "vd", "fw", "rdgw", "fw", "core", "isprt", "rt", "pc"], on: ["pc-input", "pc-fastpath", "vd-input", "core-rtt", "vd-latency", "pc-mss", "pc-quality"] },
    { t: "家族が動画を見はじめて家の回線が混む。RDP は帯域と往復時間を測り続けていて、フレームレートと画質を下げ、操作の反応を優先する。", path: ["vd", "fw", "rdgw", "fw", "core", "isprt", "rt", "pc"], on: ["vd-bw", "vd-fps", "vd-jitter", "vd-qos", "vd-heartbeat", "pc-quality", "pc-retrans"] },
    { t: "仮想マシンの中の顧客名簿をコピーして、手元の PC に貼ろうとする。グループポリシーでクリップボードとドライブのリダイレクトを止めてあるので、貼れない。", path: ["ad", "fw", "vd"], on: ["vd-redir", "vd-clip", "vd-drive", "vd-print", "vd-dlp", "ad-gpo"] },
    { t: "作業したファイルはデータセンターの中に保存される。個人の設定はユーザープロファイルディスクに残る。PC に残るのは画面の絵だけ。", path: ["vd"], on: ["vd-data", "vd-fs", "vd-profile", "pc-thin", "hv-live"] },
    { t: "昼休みにウィンドウを閉じると切断になり、セッションは vdi-017 に残る。午後につなぐと、ブローカーが同じ仮想マシンへ戻す。夕方サインアウトすると、仮想マシンは元のイメージに戻る。", path: ["pc", "rt", "isprt", "core", "fw", "rdgw", "fw", "broker", "hv", "vd"], on: ["broker-reconnect", "pc-reconnect", "hv-rollback", "broker-redirect"] },
  ],

  faults: [
    {
      id: "radius-timeout", l: "多要素認証の承認待ちで RADIUS が時間切れ",
      after: 10,
      at: "rdgw",
      steps: [
        { t: "NPS 拡張機能が多要素認証を頼み、社員のスマートフォンに通知が届く。社員がかばんからスマートフォンを出すまでに十数秒かかる。", path: ["nps", "fw", "core", "fw", "nps"], on: ["nps-ext", "nps-push", "nps-mfa"] },
        { t: "ゲートウェイの RADIUS の応答待ちが既定の3秒のままだった。返事が来ないので要求は落ちたと見なし、NPS を使えないものとして扱う。", path: ["rdgw"], on: ["rdgw-timeout", "rdgw-radius"] },
        { t: "社員が「承認」を押したときには、ゲートウェイはもう認証を失敗にしている。クライアントには、RD ゲートウェイで認証できなかったというエラーが出て、つながらない。", path: ["rdgw", "fw", "core", "isprt", "rt", "pc"], on: ["pc-client", "rdgw-auth"] },
      ],
      check: "NPS の AzureMfa のログでは承認が成功しているのに、ゲートウェイ側で失敗しているなら時間切れを疑う。ゲートウェイの NPS の「リモート RADIUS サーバー」の応答待ちを30〜60秒にのばす。",
    },
    {
      id: "udp-blocked", l: "UDP 3391 が止められて TCP だけになる（操作が重い）",
      after: 18,
      at: "fw",
      steps: [
        { t: "vdi-017 がマルチトランスポートを申し出て、クライアントはゲートウェイの UDP 3391 番へ送る。ところが FW のルールの変更で UDP 3391 の許可が消えていて、捨てられる。", path: ["pc", "rt", "isprt", "core", "fw"], on: ["vd-multi", "rdgw-udp", "fw-filter", "pc-udp"] },
        { t: "しばらく待っても返事がないので、クライアントは UDP をあきらめ、TCP 443 のメインチャネルだけで続ける。つながりはする。", path: ["pc"], on: ["rdgw-tunnel", "pc-tcp"] },
        { t: "回線でパケットが少し落ちるたびに TCP の再送を待つので、画面がまとめて止まり、文字が遅れて出る。接続バーの品質の表示は低く、UDP は使われていない。", path: ["vd", "fw", "rdgw", "fw", "core", "isprt", "rt", "pc"], on: ["pc-retrans", "pc-quality", "vd-latency", "vd-jitter"] },
      ],
      check: "接続バーの品質の表示で UDP が使われているかを確かめ、FW のログで UDP 3391 の拒否が出ていないか、ゲートウェイの UDP トランスポートが有効かを見る。",
    },
    {
      id: "pool-exhausted", l: "プールの仮想マシンが全部使用中で割り当てられない",
      after: 13,
      at: "broker",
      steps: [
        { t: "ブローカーがプールを探すが、30台すべてにセッションがある。多くは、前の日に切断したまま残ったセッションだった。", path: ["broker", "hv"], on: ["broker-pool", "broker-idle", "hv-vm", "broker-reconnect"] },
        { t: "空きがないので、ブローカーは割り当てられないと返し、接続を終える。", path: ["broker", "fw", "rdgw", "fw", "core", "isprt", "rt", "pc"], on: ["broker-redirect", "rdgw-relay"] },
        { t: "クライアントには、使える仮想マシンがないので接続できないというエラーが出る。ゲートウェイと多要素認証は通っているので、社員には原因が分かりにくい。", path: ["pc"], on: ["pc-client"] },
      ],
      check: "サーバーマネージャーのコレクションで、仮想マシンごとのセッションと状態を見る。切断したセッションを一定時間で終わらせる設定や、プールの台数を見直す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。家の LAN ではルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。家の LAN では PC の 00:00:5E:00:53:0A。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。社内の回線なら RDP の UDP に優先の印を付けられる。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL やアドレスが変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（家のルーターの NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "198.51.100.10（データセンターの FW の NAT のあとは 172.16.0.10）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "2001:db8:10::10（ゲートウェイ）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。ゲートウェイから仮想マシンへは 50200。"], ["宛先ポート", 16, "ゲートウェイへは 443、仮想マシンへは RDP の 3389。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "PC の 50010（NAPT のあとは 61010）。ゲートウェイから仮想マシンへは 50300。"], ["宛先ポート", 16, "ゲートウェイへは 3391、仮想マシンへは 3389。DNS は 53、RADIUS は 1812。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    tpkt: {
      title: "TPKT ヘッダー（RDP の接続要求の包み）", src: [RFC(1006, "TPKT"), X224],
      fields: [
        ["バージョン", 8, "3。"],
        ["予約", 8, "0。"],
        ["長さ", 16, "TPKT ヘッダーを含めたパケット全体の長さ（バイト）。"],
        ["X.224 の TPDU", 0, "接続要求（Connection Request）。中にルーティングトークンやクッキー（mstshash=…）と、使いたい暗号方式（TLS・CredSSP など）の希望が入る。"],
      ],
    },
    fpin: {
      title: "RDP の高速パス入力 PDU（キー1つの例）", src: [FPIN, BCGR],
      fields: [
        ["action", 2, "0 なら高速パス。3 なら TPKT で始まるふつうの形（最初の1バイトが TPKT のバージョン 3 と重なる）。"],
        ["イベントの数", 4, "この PDU に入っているイベントの数（1〜15）。"],
        ["flags", 2, "暗号化やチェックサムの印。TLS を使うときは 0 でよい。"],
        ["長さ", 8, "PDU 全体の長さ。最上位ビットが 1 なら、次の1バイトと合わせて長さを表す。"],
        ["イベントの見出し", 8, "上位3ビットがイベントの種類（キー・マウス・Unicode など）、下位5ビットが印（キーを離したか など）。"],
        ["キーコード", 8, "押したキーのスキャンコード。"],
      ],
    },
  },
};
