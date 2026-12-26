/*
  シナリオ68：那覇のホテルの全館の無線 LAN を、東京のデータセンターの無線 LAN コントローラー（WLC）でまとめて動かす

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  wifi（802.1X の認証）・mesh（家のメッシュと 802.11k/v/r）・inflight（キャプティブポータルの検出と RFC 8908/8910）とは主役を分け、
  ここでは軽量 AP が WLC を見つけて CAPWAP で参加し、設定と電波の調整（RRM）を受け取るまでと、
  ローカルモード（セントラルスイッチング）で客のデータが CAPWAP のトンネルで東京まで運ばれる様子、WLC の Web 認証、
  WLC が受け持つ AP 間のローミング、WLC のポート・インタフェース・LAG を見る。FlexConnect・自律型・クラウド管理型は比べる相手として書く。

  確かめた資料:
    ・RFC 5415：制御 UDP 5246・データ UDP 5247（AC 側の決まった番号。AP 側は任意）、Discovery Request は 255.255.255.255・224.0.1.140・
      AC のユニキャスト宛て（IPv6 は All ACs マルチキャスト）、状態は Discovery → DTLS Setup → Join → (Image Data) → Configure → Data Check → Run、
      制御は DTLS 必須・データの DTLS は任意、EchoInterval と DataChannelKeepAlive の既定は30秒、IPv4 では UDP チェックサムを 0 にする、
      IPv6 のデータチャネルは UDP-Lite が既定（UDP も可、ポート番号は同じ）、CAPWAP ヘッダーの欄（4.3 節）。
    ・RFC 5416：Split MAC では Distribution・Integration・アソシエーション・802.1X は AC、ビーコン・プローブ応答は WTP。
    ・RFC 5417：DHCP の CAPWAP AC オプション（IPv4 138、DHCPv6 52）。Cisco の AP は IPv4 では Option 43（ベンダー固有）を使う。
    ・Cisco「Understand the AP Join Process with the Catalyst 9800 WLC」：Option 43／52、DNS の CISCO-CAPWAP-CONTROLLER.localdomain、
      プライマリ→セカンダリ→ターシャリ、どれもなければ受け入れられる AP の数に余裕の大きい WLC、Image Data、データの暗号化は任意。
    ・Cisco「Wireless Controller Configuration Guide 8.10」Ports and Interfaces：ディストリビューションシステムポート、サービスポート（802.1Q 不可）、
      管理インタフェース、仮想インタフェース（Web 認証と DHCP リレー、192.0.2.0/24 などを勧める）、ダイナミックインタフェース、
      LAG（LACP・PAgP なし、mode on、グループは1つ、変えたらすぐ再起動）。
    ・Cisco「Catalyst 9800 Software Configuration Guide 17.9」：RRM、Web-Based Authentication（HTTP を横取りしてログインページ、仮想 IP、事前認証 ACL）、
      FlexConnect、Link Aggregation Group、Mobility。
    ・Cisco Meraki「Meraki Cloud Architecture」：クラウドに流れるのは管理のデータだけで、利用者のデータはクラウドを通らない。
  場所・ホテル・アドレスの割り当ては仮の例。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、RFC 3849 の 2001:db8::/32、
  RFC 7042 の MAC 00:00:5E:00:53:xx、example.jp／example.com）と、私設アドレス（10.0.0.0/8）を使う。
  アドレスの例：
    ホテル：AP の管理 VLAN 10＝10.68.10.0/24・2001:db8:68:10::/64（ゲートウェイはホテルのルーター .1）、ロビーの AP .21、客室階の AP .22。
    東京：WLC の管理 VLAN 99＝10.1.99.5・2001:db8:1:99::5、DHCP・DNS サーバー 10.1.20.53・2001:db8:1:20::53、
          客の VLAN 30＝10.30.0.0/22・2001:db8:30::/64（ゲートウェイはコアスイッチ 10.30.0.1・fe80::1）、客のスマホ 10.30.1.25・2001:db8:30::25、
          出口の NAPT 203.0.113.68、客が開くサイト www.example.com＝198.51.100.80・2001:db8:80::80。
  MAC の例：スマホ :25、ロビーの AP 有線 :21・BSSID :A1、客室階の AP 有線 :22・BSSID :A2、ホテルのルーター LAN :01・WAN :02、
            DC のルーター WAN :10・内側 :11、コアスイッチ :30、WLC :05、DHCP・DNS サーバー :53、ファイアウォール 内 :40・外 :41、その先のルーター :50。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE11 = { label: "IEEE 802.11 作業部会（無線 LAN）", href: "https://www.ieee802.org/11/" };
const JOIN = { label: "Cisco「Understand the AP Join Process with the Catalyst 9800 WLC」", href: "https://www.cisco.com/c/en/us/support/docs/wireless/catalyst-9120axe-access-point/221056-understand-the-ap-join-process-with-the.html" };
const PORTS = { label: "Cisco「Wireless Controller Configuration Guide, Release 8.10」Ports and Interfaces", href: "https://www.cisco.com/c/en/us/td/docs/wireless/controller/8-10/config-guide/b_cg810/ports_and_interfaces.html" };
const C9800 = "https://www.cisco.com/c/en/us/td/docs/wireless/controller/9800/17-9/config-guide/b_wl_17_9_cg/";
const WEBAUTH = { label: "Cisco「Catalyst 9800 Software Configuration Guide 17.9」Web-Based Authentication", href: `${C9800}m_vewlc_sec_webauth_cg.html` };
const RRM = { label: "Cisco「Catalyst 9800 Software Configuration Guide 17.9」Radio Resource Management", href: `${C9800}m_rrm_c9800.html` };
const FLEX = { label: "Cisco「Catalyst 9800 Software Configuration Guide 17.9」FlexConnect", href: `${C9800}m_vewlc_flex_connect.html` };
const LAG = { label: "Cisco「Catalyst 9800 Software Configuration Guide 17.9」Link Aggregation Group", href: `${C9800}m_lacp_pagp.html` };
const MOB = { label: "Cisco「Catalyst 9800 Software Configuration Guide 17.9」Mobility", href: `${C9800}m_vewlc_mobility.html` };
const WMI = { label: "Cisco「Catalyst 9800 Software Configuration Guide 17.9」Wireless Management Interface", href: `${C9800}m_config-wmi.html` };
const MERAKI = { label: "Cisco Meraki「Meraki Cloud Architecture」", href: "https://documentation.meraki.com/Architectures_and_Best_Practices/Cisco_Meraki_Best_Practice_Design/Meraki_Cloud_Architecture" };

export default {
  id: "wlc",
  order: 68,
  title: "那覇のホテルの全館の無線 LAN を、東京のデータセンターの無線 LAN コントローラーでまとめて動かす",
  lead: "那覇のホテルの天井の AP が、電源を入れてから東京の WLC を見つけて CAPWAP で参加し、設定をもらって電波を出すまで。続いて客のスマホが Web 認証を済ませ、ロビーから客室階へ歩いて AP を移るまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "wlan", label: "ホテルの無線LAN", place: "okinawa", line: 0 },
    { id: "hlan", label: "ホテルの有線LAN", place: "okinawa", line: 0 },
    { id: "dcnet", label: "データセンターのネットワーク", place: "tokyo", line: 0 },
    { id: "inet", label: "インターネット", place: "tokyo", line: 0 },
    { id: "dcsrv", label: "データセンターの WLC とサーバー", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（ホテルは那覇、WLC のあるデータセンターは東京・大手町あたり）。
     ホテルとデータセンターは、通信事業者の閉域網（IP-VPN）でつながっている例 */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "ホテル（軽量 AP と客のスマホ）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "データセンター（WLC・DHCP・DNS・出口）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。事業者の閉域網（IP-VPN）が通る道の例
    backbone: { l: "閉域網（IP-VPN）の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["hrt", "dcrt"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(5415, "CAPWAP"), RFC(5416, "CAPWAP の 802.11 向け定め"), RFC(5417, "CAPWAP の AC を知らせる DHCP オプション"),
    JOIN, PORTS, RRM, WEBAUTH, FLEX, LAG, MOB, WMI, MERAKI, IEEE11,
    RFC(2131, "DHCP"), RFC(8415, "DHCPv6"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(3022, "NAPT"), RFC(768, "UDP"), RFC(3828, "UDP-Lite"),
  ],
  devices: [
    /* ---------------- ホテルの無線LAN ---------------- */
    {
      id: "phone", l: "客のスマホ", zone: "wlan", col: 0, row: 1, icon: "device-mobile", t: false,
      d: "宿泊客が持ち込むスマートフォン。無線 LAN の端末として AP を見つけてつなぎ、OS とブラウザがその上の通信をする。",
      s: [IEEE11],
      v: "MAC 00:00:5E:00:53:25",
      r: "チェックインした客がロビーで電源を入れ、ゲスト用の SSID につないで Web 認証を済ませ、部屋へ向かう。",
      c: [
        {
          id: "ph-ssid", l: "SSID", ly: "L2", v: "HOTEL-GUEST",
          r: "ゲスト用の無線 LAN の名前。全館のどの AP も同じ SSID を出す。設定は AP ではなく東京の WLC が配る。",
          c: [
            { id: "ph-probe", l: "プローブ", ly: "L2", r: "スマホがプローブ要求を出し、AP がプローブ応答を返す。急ぐ仕事なので AP が自分で答える（Split MAC）。" },
            { id: "ph-assoc", l: "アソシエーション", ly: "L2", r: "アソシエーション要求は AP が CAPWAP に包んで WLC へ送り、受け入れるかは WLC が決める。" },
            {
              id: "ph-open", l: "オープンな SSID", t: false, ly: "L2", v: "Layer 2 Security＝None",
              d: "パスワードも 802.1X もなく、だれでもつなげる無線 LAN。無線の区間は暗号化されない（OWE を使えば暗号化はできる）。",
              s: [IEEE11, WEBAUTH],
              r: "客がすぐつなげるよう、無線の段階では認証しない。つないだあと Web 認証で入口を守るが、電波の中身は暗号化されない。",
              rel: ["wlc-webauth"],
            },
          ],
        },
        { id: "ph-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4, r: "つないだら DHCPDISCOVER をブロードキャスト。WLC がトンネルの出口で客の VLAN 30 に流し、東京の DHCP サーバーが答える。", rel: ["dcsw-relay"] },
        { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "東京のコアスイッチが VLAN 30 に出す RA が、WLC と CAPWAP を通ってロビーまで届く。そのプレフィックスで自分のアドレスを作る。", rel: ["dcsw-ra"] },
        {
          id: "ph-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.30.1.25", v6: "2001:db8:30::25",
          r: "客の VLAN 30 のアドレス。那覇にいるのに、東京の VLAN のアドレスになるのがセントラルスイッチングの特徴。",
          c: [{ id: "ph-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.30.0.1", v6: "fe80::1", r: "東京のコアスイッチ。スマホのフレームの宛先 MAC は東京の機器になる（L2 が CAPWAP で東京まで延びている）。" }],
        },
        { id: "ph-arp", l: "ARP", ly: "L2", ip: 4, r: "ゲートウェイ 10.30.0.1 の MAC を尋ねるブロードキャストも、トンネルで東京の VLAN 30 まで運ばれる。" },
        { id: "ph-ndp", l: "近隣探索", ly: "L3", ip: 6, r: "ゲートウェイ fe80::1 の MAC を近隣要請で尋ねる。これもトンネルの中を通る。" },
        {
          id: "ph-captive", l: "ログイン画面の表示", t: false, ly: "L7",
          d: "OS がつないだ直後に決まった URL を HTTP で取りに行き、思った答えが返らないとき、ログインが要るネットワークだと判断してログイン用の画面を開く動き。",
          s: [RFC(8952, "キャプティブポータルの全体の形")],
          r: "接続確認の HTTP を WLC が横取りしてログインページへ案内するので、スマホにログインの画面が自動で出る。",
          rel: ["wlc-redirect"],
        },
        {
          id: "ph-roam", l: "ローミング", tc: ["ccna"], ly: "L2",
          r: "ロビーから客室階へ歩くと、電波の強い AP に移る。移るかを決めるのはスマホで、WLC は端末の情報を持ち替えるだけ。",
          rel: ["wlc-roam"],
          c: [
            { id: "ph-bssid", l: "BSSID", ly: "L2", v: "00:00:5E:00:53:A1 → 00:00:5E:00:53:A2", r: "変わるのは BSSID とチャネル。SSID と IP アドレスは変わらない。" },
            {
              id: "ph-reassoc", l: "再アソシエーション", t: false, ly: "L2",
              d: "同じ ESS の中で別の AP に移るとき、端末が新しい AP に送る Reassociation Request と、その応答の管理フレーム。前の AP の BSSID を入れて知らせる。",
              s: [IEEE11],
              r: "客室階の AP に送り、AP が CAPWAP で WLC へ。WLC は端末の情報をロビーの AP から付け替える。",
            },
          ],
        },
        {
          id: "ph-frame", l: "802.11 のデータフレーム", t: false, ly: "L2",
          d: "無線 LAN でデータを運ぶフレーム。端末から AP へは、アドレス1＝BSSID、アドレス2＝送信元、アドレス3＝本当の宛先の3つの MAC アドレスを持つ。",
          s: [IEEE11],
          r: "スマホから AP への区間。アドレス3（本当の宛先）は東京のコアスイッチの MAC。",
          c: [{ id: "hdr-dot11", hdr: "dot11" }],
        },
      ],
    },
    {
      id: "ap1", l: "ロビーのAP", full: "ロビーの軽量 AP", zone: "wlan", col: 1, row: 0, icon: "access-point", t: "軽量AP",
      v4: "管理 10.68.10.21", v6: "管理 2001:db8:68:10::21",
      r: "天井に付けた軽量 AP。自分では設定を持たず、電源を入れると東京の WLC を探して参加し、設定をもらってから電波を出す。",
      c: [
        { id: "ap-poe", l: "PoE", tc: ["ccna"], ly: "L2", v: "IEEE 802.3at（PoE+、最大 30W）", r: "天井まで LAN ケーブル1本で電気とデータを送る。電源の工事がいらない。", c: [{ id: "ap-poestd", l: "PoE の規格", ly: "L2", r: "Wi-Fi 6 の AP は 802.3at（30W）を求めることが多い。足りないと無線の一部を止めて動く機種もある。" }] },
        {
          id: "ap-disc", l: "WLCの見つけ方", t: false, ly: "L7",
          d: "軽量 AP が参加する WLC のアドレスを知る方法。前に参加した WLC の記憶、AP への静的な設定、DHCP のオプション、DNS、同じサブネットへのブロードキャストなどがある。",
          s: [RFC(5415, "CAPWAP"), JOIN],
          r: "ホテルと WLC はサブネットが違う（東京）ので、ブロードキャストは届かない。DHCP と DNS で WLC のアドレスを教わる。",
          c: [
            { id: "ap-opt43", l: "DHCPオプション43", ly: "L7", ip: 4, v: "f1 04 0a 01 63 05（10.1.99.5）", r: "AP がアドレスをもらうとき、WLC の管理インタフェースのアドレスも教わる。f1＝種類、04＝長さ、0a016305＝10.1.99.5。", rel: ["srv-dhcp"] },
            {
              id: "ap-opt52", l: "DHCPv6 のオプション 52", t: false, ly: "L7", ip: 6, v: "2001:db8:1:99::5",
              d: "DHCPv6 で CAPWAP の AC（WLC）のアドレスを知らせるオプション（OPTION_CAPWAP_AC_V6）。IPv4 の標準は 138 だが、Cisco の AP は IPv4 ではオプション 43 を使う。",
              s: [RFC(5417, "CAPWAP の AC を知らせる DHCP オプション"), JOIN],
              r: "IPv6 では、DHCPv6 の答えに WLC の IPv6 アドレスが入っている。",
              rel: ["srv-dhcp6"],
            },
            { id: "ap-dnsdisc", l: "DNSによるWLCの発見", ly: "L7", v: "CISCO-CAPWAP-CONTROLLER.hotel.example.jp", r: "DHCP でもらったドメイン名を付けてこの名前を引き、A（AAAA）レコードの WLC のアドレスを候補に足す。", rel: ["srv-dns"] },
            {
              id: "ap-discreq", l: "Discovery Request", t: false, ly: "L4", v: "宛先 UDP 5246",
              d: "CAPWAP で AP が「参加できる WLC はいますか」と尋ねるメッセージ。ブロードキャスト・マルチキャスト・WLC のユニキャスト宛てに送り、WLC は Discovery Response をユニキャストで返す。",
              s: [RFC(5415, "CAPWAP")],
              r: "教わった WLC のアドレスへユニキャストで送る。まだ DTLS の前なので平文。",
            },
            { id: "ap-primary", l: "プライマリWLC", ly: "L7", v: "WLC-TOKYO-1 10.1.99.5", r: "AP Join プロファイルで決めておく。応答した WLC の中に名前があればそこに参加する。" },
          ],
        },
        { id: "ap-wtp", l: "WTP と AC", ly: "L7", r: "RFC では AP を WTP、WLC を AC と呼ぶ。この AP は WTP、東京の WLC は AC。" },
        {
          id: "ap-states", l: "CAPWAPの状態", ly: "L4",
          r: "Discovery → DTLS Setup → Join →（Image Data）→ Configure → Data Check → Run。止まった段階が原因の場所。",
          c: [
            { id: "ap-dtls", l: "DTLS", tc: ["ccna"], ly: "L4", r: "AP と WLC が証明書で互いを確かめ、制御のチャネルを暗号化する。ここから先の制御は全部暗号化される。" },
            {
              id: "ap-cert", l: "AP の証明書", t: false, ly: "L4",
              d: "AP が工場で入れられて持っている、自分を証明するための証明書と秘密鍵。DTLS の確認に使う。証明書には有効期間があるので、時計がずれると確認に失敗する。",
              s: [JOIN, RFC(5415, "CAPWAP")],
              r: "WLC は AP の証明書を、AP は WLC の証明書を確かめる。偽の WLC や偽の AP が入り込めない。",
              rel: ["srv-ntp"],
            },
            {
              id: "ap-join", l: "Join Request", t: false, ly: "L7",
              d: "DTLS のあと、AP が WLC に参加を申し込むメッセージ。WLC は受け入れるか（AP の数の上限、認可など）を Join Response で返す。",
              s: [RFC(5415, "CAPWAP")],
              r: "AP の型番・ソフトの版・無線の数を知らせ、WLC が受け入れる。",
            },
            {
              id: "ap-image", l: "Image Data", t: false, ly: "L7",
              d: "AP のソフトの版が WLC と違うとき、WLC から新しいソフトを受け取る CAPWAP の段階。受け取ると AP は再起動し、Discovery からやり直す。",
              s: [RFC(5415, "CAPWAP"), JOIN],
              r: "ホテル全館の AP のソフトを、WLC が1か所からそろえる。今回は版が同じなので飛ばす。",
            },
            {
              id: "ap-config", l: "Configuration Status", t: false, ly: "L7",
              d: "AP が今の設定を WLC に知らせ、WLC が上書きする設定を返す CAPWAP のメッセージ（Configuration Status Request／Response）。",
              s: [RFC(5415, "CAPWAP")],
              r: "WLC から SSID・VLAN・チャネル・送信出力などの設定が届く。",
            },
            {
              id: "ap-echo", l: "Echo Request", t: false, ly: "L7", v: "既定 30秒ごと",
              d: "参加したあと、AP が WLC に定期的に送る生存確認の CAPWAP のメッセージ。WLC は Echo Response を返す。データのチャネルは Keep-Alive で保つ。",
              s: [RFC(5415, "CAPWAP")],
              r: "答えが返らなくなると、AP は WLC を失ったと判断する。",
            },
          ],
        },
        {
          id: "ap-split", l: "スプリットMAC", ly: "L2",
          r: "ビーコン・プローブ応答・暗号化のような急ぐ仕事は AP、アソシエーション・認証・有線へのつなぎ（Integration）は WLC。",
          c: [
            { id: "ap-beacon", l: "ビーコン", ly: "L2", v: "SSID HOTEL-GUEST・HOTEL-STAFF", r: "WLC から配られた SSID を、AP が 約100ms ごとに知らせる。" },
            { id: "ap-localmac", l: "ローカルMAC", ly: "L2", r: "RFC 5416 のもう1つの形。データを AP で有線に出す。このホテルの AP は Split MAC で、データを WLC へ運ぶ。" },
          ],
        },
        {
          id: "ap-local", l: "ローカルモード", tc: ["ccna"], ly: "L2",
          r: "このホテルの AP のモード。全部の WLAN の客のデータを CAPWAP で東京の WLC まで運ぶ（セントラルスイッチング）。",
          rel: ["wlc-central"],
          c: [{ id: "ap-accessport", l: "アクセスポートにつなぐAP", ly: "L2", v: "VLAN 10（AP の管理）", r: "客のデータはトンネルの中なので、スイッチのポートは AP の管理の VLAN 1つのアクセスポートでよい。" }],
        },
        {
          id: "ap-flex", l: "FlexConnectモード", ly: "L2",
          r: "比べる相手。WLAN ごとに、データを AP のところでホテルの LAN に出す（ローカルスイッチング）か WLC へ運ぶか選べる。制御は WLC へ行く。",
          c: [
            { id: "ap-localsw", l: "ローカルスイッチング", ly: "L2", r: "客の通信が東京を往復しないので、WAN の帯域と遅延を節約できる。代わりに VLAN をホテルごとに用意し、AP のポートはトランクにする。" },
            { id: "ap-standalone", l: "スタンドアロンモード", ly: "L2", r: "FlexConnect の AP は WLC を失ってもローカルスイッチングの WLAN を続ける。ローカルモードの AP は電波を止める。" },
          ],
        },
        { id: "ap-ch", l: "5GHz帯", ly: "L2", v: "36ch（20MHz）", r: "WLC の DCA が決めたチャネル。隣の客室階の AP とは重ならないチャネルにする。" },
        { id: "ap-txpower", l: "送信出力", ly: "L2", v: "例：14dBm（WLC の TPC が決める）", r: "AP が密に並ぶ場所ほど、WLC が出力を下げて隣と干渉しないようにする。" },
        { id: "ap-bss", l: "BSS", ly: "L2", r: "この AP の1つの無線と、そこにつながる端末のまとまり。SSID ごとに BSSID が分かれる。" },
        { id: "ap-ess", l: "ESS", ly: "L2", r: "全館の AP が同じ SSID を出して1つの ESS になる。客は部屋へ移っても同じ SSID のまま。" },
        {
          id: "ap-encap", l: "CAPWAP のカプセル化", t: false, ly: "L4",
          d: "AP が端末のフレームの外側に CAPWAP ヘッダー・UDP・IP・Ethernet のヘッダーを付けて、WLC まで運ぶこと。WLC が外側を外して中のフレームを取り出す。",
          s: [RFC(5415, "CAPWAP"), RFC(5416, "CAPWAP の 802.11 向け定め")],
          r: "スマホのフレームを丸ごと包み、宛先 10.1.99.5 の UDP 5247 で東京へ送る。途中のルーターは外側の IP しか見ない。",
          c: [
            { id: "hdr-capwap", hdr: "capwap" },
            { id: "ap-tbit", l: "Tビット", t: "CAPWAPのヘッダー", ly: "L4", v: "T＝1（802.11 のまま）", r: "Split MAC では有線へのつなぎが WLC なので、AP は 802.11 のフレームのまま運び、WLC が 802.3 に変える。" },
            { id: "ap-frag", l: "フラグメンテーション", tc: ["ccna"], ly: "L3", r: "外側のヘッダーの分だけ大きくなるので、1500 バイト近い客のパケットは CAPWAP の F ビットで分けて運ぶことがある。" },
          ],
        },
        { id: "ap-monitor", l: "モニターモード", ly: "L2", r: "比べる相手。端末をつながず電波の監視だけをするモード。このホテルでは全部の AP をローカルモードにしている。" },
      ],
    },
    {
      id: "ap2", l: "客室階のAP", full: "客室階の軽量 AP", zone: "wlan", col: 1, row: 2, icon: "access-point", t: "軽量AP",
      v4: "管理 10.68.10.22", v6: "管理 2001:db8:68:10::22",
      r: "客室の廊下の天井の AP。ロビーの AP と同じ手順で WLC に参加し、同じ SSID を別のチャネルで出す。",
      c: [
        { id: "ap2-bssid", l: "BSSID", ly: "L2", v: "00:00:5E:00:53:A2", r: "SSID は同じでも、AP が違えば BSSID は違う。スマホはこれで AP を見分ける。" },
        { id: "ap2-ch", l: "重ならないチャネル", ly: "L2", v: "44ch（20MHz）", r: "ロビーの 36ch と重ならないチャネルを WLC の DCA が選んだ。" },
        { id: "ap2-cell", l: "セル", tc: ["ccna"], ly: "L2", r: "この AP の電波が届く範囲。ローミングのため、ロビーの AP のセルと少し重ねる。" },
      ],
    },

    /* ---------------- ホテルの有線LAN ---------------- */
    {
      id: "poesw", l: "PoEスイッチ", full: "PoE 対応の L2 スイッチ", zone: "hlan", col: 0, row: 1, icon: "network", t: "L2 スイッチ",
      r: "各階の AP に電気を送り、AP の管理 VLAN 10 をルーターまで運ぶ。客の VLAN はここには来ない。",
      c: [
        { id: "sw-vlan", l: "VLAN", tc: ["ccna"], ly: "L2", v: "VLAN 10＝AP の管理", r: "ローカルモードなので、ホテルの中に要る VLAN は AP の管理用だけ。" },
        { id: "sw-portfast", l: "PortFast", ly: "L2", v: "spanning-tree portfast", r: "AP のポートで STP の待ちを飛ばし、起動してすぐ DHCP と WLC 探しを始められるようにする。" },
        { id: "sw-lldp", l: "LLDP", ly: "L2", r: "AP が LLDP（Cisco では CDP も）で要る電力を知らせ、スイッチが給電を合わせる。" },
        { id: "sw-trunk", l: "トランクにつなぐAP", ly: "L2", r: "比べる相手。FlexConnect でホテルの VLAN に客を出すなら、AP のポートを VLAN 10（ネイティブ）と客の VLAN のトランクにする。" },
      ],
    },
    {
      id: "hrt", l: "ホテルのルーター", full: "ホテルの WAN ルーター", zone: "hlan", col: 1, row: 1, icon: "router", t: false,
      d: "拠点の LAN と通信事業者の WAN（閉域網など）をつなぐルーター。拠点の VLAN のゲートウェイや DHCP の中継も受け持つ。",
      s: [RFC(1542, "BOOTP／DHCP の中継")],
      r: "AP の管理 VLAN のゲートウェイ。AP の DHCP を東京へ中継し、CAPWAP のパケットを閉域網で東京へ送る。",
      c: [
        { id: "hrt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.68.10.1", v6: "fe80::1（2001:db8:68:10::1）", r: "AP から見た出口。東京の WLC 宛ての CAPWAP はここから WAN へ出る。" },
        { id: "hrt-relay", l: "リレーエージェント", tc: ["ccna"], ly: "L3", ip: 4, r: "AP の DHCPDISCOVER を受け、東京の DHCP サーバーへユニキャストで送り直す。", c: [{ id: "hrt-helper", l: "ip helper-address", ly: "L3", v: "ip helper-address 10.1.20.53", r: "VLAN 10 のインタフェースに入れる設定。giaddr は 10.68.10.1 になり、サーバーは AP 用の範囲から選ぶ。" }] },
        {
          id: "hrt-relay6", l: "DHCPv6 リレー", t: false, ly: "L3", ip: 6, v: "宛先 2001:db8:1:20::53",
          d: "端末の DHCPv6 のメッセージを Relay-Forward に包んで、別のネットワークの DHCPv6 サーバーへ送る働き。",
          s: [RFC(8415, "DHCPv6")],
          r: "AP の DHCPv6 を東京のサーバーへ中継する。答えにはオプション 52（WLC のアドレス）が入る。",
        },
        { id: "hrt-ipvpn", l: "IP-VPN", ly: "L3", r: "那覇のホテルと東京のデータセンターを、インターネットを通らない事業者の閉域網でつなぐ。CAPWAP も客のデータもここを通る。", c: [{ id: "hrt-mpls", l: "MPLS", tc: ["ccna"], ly: "L3", r: "事業者の網の中では、ラベルで契約者ごとに分けて運ぶ。" }] },
        { id: "hrt-mtu", l: "MTU", tc: ["ccna"], ly: "L3", v: "1500バイト", r: "CAPWAP の外側のヘッダーで客のパケットがはみ出すと分割が起きる。経路の MTU を確かめておく。" },
      ],
    },

    /* ---------------- データセンターのネットワーク ---------------- */
    {
      id: "dcrt", l: "DCのルーター", full: "データセンターの WAN ルーター", zone: "dcnet", col: 0, row: 1, icon: "router", t: false,
      d: "データセンターの LAN と WAN の入口。各拠点から届いたパケットを中のネットワークへ送る。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類10", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "全国のホテルからの CAPWAP を受け、WLC のいるコアスイッチへ渡す。",
      c: [
        { id: "dcrt-rtable", l: "ルーティングテーブル", tc: ["ccna"], ly: "L3", v: "10.68.0.0/16 → 那覇（IP-VPN）", r: "WLC から AP への返事を那覇のホテルへ送る。" },
        { id: "dcrt-ttl", l: "TTL", tc: ["ccna"], ly: "L3", r: "外側の IP パケットはルーターごとに1減る。中の客のパケットの TTL はトンネルの中なので減らない。" },
      ],
    },
    {
      id: "dcsw", l: "コアスイッチ", full: "データセンターの L3 コアスイッチ", zone: "dcnet", col: 1, row: 1, icon: "network", t: "L3スイッチ",
      r: "WLC・サーバー・出口をつなぐ。客の VLAN 30 のゲートウェイで、WLC とは LAG のトランクでつながる。",
      c: [
        { id: "dcsw-svi", l: "SVI", tc: ["ccna"], ly: "L3", v: "VLAN 30＝10.30.0.1、VLAN 99＝10.1.99.1", r: "客の VLAN と WLC の管理 VLAN のゲートウェイ。WLC 自身はルーティングしない。" },
        { id: "dcsw-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:30::/64", r: "VLAN 30 に RA を出す。WLC がトンネルで各 AP の客に届ける。" },
        { id: "dcsw-relay", l: "ip helper-address", ly: "L3", ip: 4, v: "VLAN 30 に ip helper-address 10.1.20.53", r: "客の DHCPDISCOVER を DHCP サーバーへ中継する。giaddr 10.30.0.1 で客の範囲から選ばれる。" },
        {
          id: "dcsw-trunk", l: "トランク", tc: ["ccna"], ly: "L2", v: "VLAN 30・99",
          r: "WLC のディストリビューションシステムポートとつなぐ。客の VLAN 30 と管理の VLAN 99 をタグで運ぶ。",
          c: [
            { id: "dcsw-prune", l: "VLANの刈り込み", ly: "L2", v: "switchport trunk allowed vlan 30,99", r: "必要な VLAN だけ通す。新しい WLAN の VLAN を足し忘れると、客は IP アドレスをもらえない。" },
            { id: "dcsw-native", l: "ネイティブVLAN", tc: ["ccna"], ly: "L2", v: "使わない VLAN 999", r: "WLC の上りでは管理も客もタグ付きで運ぶ。" },
          ],
        },
        {
          id: "dcsw-lag", l: "LAG", ly: "L2",
          r: "WLC のポート2本を1本の論理ポートに束ねる。1本切れても残りで動き、全館の通信が止まらない。",
          c: [
            { id: "dcsw-modeon", l: "mode on", ly: "L2", v: "channel-group 1 mode on", r: "AireOS の WLC は LACP も PAgP も話さないので、交渉なしで束ねる。Catalyst 9800 なら LACP も使える。" },
            { id: "dcsw-ec", l: "EtherChannel", tc: ["ccna"], ly: "L2", r: "スイッチ側から見た束ねたポート。送信元と宛先の組で、どの線に流すかを分ける。" },
          ],
        },
      ],
    },
    {
      id: "fw", l: "ファイアウォール", full: "インターネットの出口のファイアウォール", zone: "dcnet", col: 2, row: 1, icon: "wall", t: "ファイアウォール", tc: ["ap"],
      v4: "外側 203.0.113.68",
      r: "客の VLAN 30 からインターネットへの出口。社内のネットワークには入れず、外へだけ出す。",
      c: [
        { id: "fw-napt", l: "NAPT", ly: "L4", ip: 4, v: "10.30.1.25:50000 ⇔ 203.0.113.68:62001", r: "全国のホテルの客のアドレスを、出口のグローバルアドレスに書き換える。" },
        {
          id: "fw-zone", l: "ゲストと社内の分離", t: false, ly: "L3", v: "VLAN 30 → 社内のセグメント：拒否",
          d: "来客用のネットワークから社内のサーバーやほかの拠点へ行く通信を止め、インターネットへの通信だけを許すルール。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "客のスマホからはホテルの業務システムに届かない。",
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "客が始めた通信の戻りだけを自動で通す。" },
      ],
    },

    {
      id: "site", l: "Webサイト", full: "客が開く Web サイト（www.example.com）", zone: "inet", col: 0, row: 1, icon: "world-www", t: false,
      v4: "198.51.100.80", v6: "2001:db8:80::80",
      d: "インターネットの上で Web のページを返すサーバー。ここでは客がふつうに見るサイトの例。",
      s: [RFC(9110, "HTTP の意味")],
      r: "客が Web 認証のあとに開くサイト。送信元はファイアウォールの出口 203.0.113.68（IPv6 では客のアドレスのまま）に見える。",
    },

    /* ---------------- データセンターの WLC とサーバー ---------------- */
    {
      id: "wlc", l: "WLC", full: "無線 LAN コントローラー", zone: "dcsrv", col: 0, row: 1, icon: "server-cog", t: "無線LANコントローラー",
      v4: "10.1.99.5", v6: "2001:db8:1:99::5",
      r: "全国のホテルの AP をまとめて動かす。AP の参加を受け、設定と電波の調整を配り、客のデータをトンネルの出口で VLAN に流す。",
      c: [
        {
          id: "wlc-capwap", l: "CAPWAP", tc: ["ccna"], ly: "L4",
          r: "AP と WLC の間の標準のトンネル（RFC 5415）。制御で AP を動かし、データで客のフレームを運ぶ。",
          c: [
            { id: "wlc-ports", l: "UDP 5246 と 5247", ly: "L4", r: "WLC 側は制御が 5246、データが 5247。AP 側の番号は AP が選ぶ。間にファイアウォールがあれば両方を通す。" },
            { id: "wlc-lwapp", l: "LWAPP", ly: "L4", r: "CAPWAP の元になった Cisco の古い方式（UDP 12222／12223）。今の AP は使わない。" },
            {
              id: "wlc-dtlsdata", l: "データの暗号化", t: false, ly: "L4", v: "既定：しない",
              d: "CAPWAP のデータチャネル（UDP 5247）も DTLS で暗号化する設定。制御は必ず暗号化されるが、データの暗号化は任意。",
              s: [RFC(5415, "CAPWAP"), JOIN],
              r: "閉域網の中なので既定のまま。インターネット越しなら有効にする。無線の区間の暗号化とは別のもの。",
            },
          ],
        },
        { id: "wlc-apsum", l: "show ap summary", ly: "L7", r: "参加している AP の一覧。ロビーと客室階の AP が出ていれば Join は済んでいる。" },
        { id: "wlc-joinprof", l: "AP Join プロファイル", ly: "L7", r: "CAPWAP の設定（プライマリ WLC、Echo の間隔など）をサイトタグで AP に配る。" },
        {
          id: "wlc-wlan", l: "WLAN", tc: ["ccna"], ly: "L2", v: "WLAN 1 HOTEL-STAFF、WLAN 2 HOTEL-GUEST",
          r: "SSID・セキュリティ・QoS・VLAN をまとめた設定。全館の AP に同じ WLAN を配る。",
          c: [
            { id: "wlc-profile", l: "プロファイル名", ly: "L2", v: "guest-naha（SSID は HOTEL-GUEST）", r: "WLC の中で見分ける名前。端末に見える SSID とは別。" },
            { id: "wlc-wlanprof", l: "WLANプロファイル", ly: "L2", r: "9800 で SSID とセキュリティを持つ設定。" },
            { id: "wlc-policy", l: "ポリシープロファイル", ly: "L2", v: "VLAN 30・セントラルスイッチング", r: "客を入れる VLAN、QoS、データを WLC へ運ぶかを決める。" },
            { id: "wlc-tags", l: "ポリシータグ", ly: "L2", r: "WLAN プロファイルとポリシープロファイルを結び、AP に付ける。" },
            { id: "wlc-site", l: "サイトタグ", ly: "L2", v: "site-naha-hotel", r: "ホテルの AP をまとめる単位。中に AP Join プロファイルを入れる。" },
            { id: "wlc-rftag", l: "RFタグ", ly: "L2", r: "2.4／5GHz の電波の設定（RF プロファイル）を AP に付ける。" },
            { id: "wlc-maxcl", l: "端末数の上限", ly: "L2", r: "ロビーに客が集中しても、1つの AP や WLAN が抱える端末の数を抑えられる。" },
          ],
        },
        {
          id: "wlc-rrm", l: "RRM", ly: "L2",
          r: "AP が聞いた隣の AP の電波や雑音を WLC が集め、全館のチャネルと送信出力を自動で決める。自律型 AP なら1台ずつ手で調整する仕事。",
          c: [
            { id: "wlc-dca", l: "DCA", ly: "L2", r: "ロビーは 36ch、客室階は 44ch のように、隣どうしが重ならないチャネルを選ぶ。" },
            { id: "wlc-tpc", l: "TPC", tc: ["ccna"], ly: "L2", r: "隣の AP が決まった強さで聞こえるところまで出力を下げ、干渉を減らす。" },
            { id: "wlc-chd", l: "CHD", ly: "L2", r: "客室の奥など電波の弱い場所の端末が多ければ、近くの AP の出力を上げる。" },
            { id: "wlc-rfgroup", l: "RFグループ", ly: "L2", r: "RRM を一緒に計算する WLC の集まり。今回は WLC が1台なので、その WLC が全館の AP の測定から計算する。" },
            { id: "wlc-cleanair", l: "CleanAir", ly: "L2", r: "厨房の電子レンジのような Wi-Fi 以外の干渉を見分け、DCA がそのチャネルを避ける。" },
          ],
        },
        {
          id: "wlc-central", l: "セントラルスイッチング", ly: "L2",
          r: "客のデータを CAPWAP で WLC まで運び、WLC から客の VLAN 30 に出す。全国のホテルの客を1つの出口とルールで扱える。",
          c: [{ id: "wlc-centralauth", l: "Central Authentication と Central DHCP", ly: "L7", r: "ローカルモードの AP では、認証も DHCP も WLC 側で扱う。FlexConnect ならそれぞれ選べる。" }],
        },
        {
          id: "wlc-webauth", l: "Web認証", t: "Layer 3 Security", ly: "L7",
          r: "ゲスト用の SSID の入口。つないだ客の HTTP を横取りしてログインページを出し、フロントで渡した当日のパスワードを確かめる。",
          c: [
            { id: "wlc-virtual", l: "仮想インタフェース", ly: "L3", v: "192.0.2.1", r: "ログインページを出す WLC の中だけのアドレス。実際に届く必要はなく、文書用のアドレスを使う。" },
            {
              id: "wlc-preauth", l: "事前認証の ACL", t: false, ly: "L3", v: "DNS と DHCP だけ許可",
              d: "Web 認証が済む前の端末に、通してよい通信（DNS・DHCP・ログインページなど）を決めるアクセスリスト。ほかの通信は止めるかログインページへ向ける。",
              s: [WEBAUTH],
              r: "認証前の客は名前解決と DHCP だけ通り、Web はログインページへ案内される。",
            },
            {
              id: "wlc-redirect", l: "HTTP のリダイレクト", t: false, ly: "L7", v: "Location: https://192.0.2.1/login.html",
              d: "Web 認証の前の端末が送った HTTP の要求に、WLC が本物のサーバーの代わりに答え、ログインページの URL へ移るよう返すこと。",
              s: [WEBAUTH],
              r: "スマホの接続確認の HTTP にも答えるので、OS がログインの画面を自動で開く。",
            },
            { id: "wlc-sessto", l: "セッションタイムアウト", ly: "L7", v: "86400秒（1泊）", r: "過ぎたら、もう一度ログインさせる。" },
            { id: "wlc-p2p", l: "P2Pブロッキング", ly: "L2", r: "同じ SSID のほかの客のスマホへ直接届く通信を WLC で止める。" },
            { id: "wlc-qos", l: "QoSプロファイル", ly: "L2", v: "Bronze", r: "ゲストの通信は優先度を下げ、スタッフの業務用の SSID を守る。" },
          ],
        },
        { id: "wlc-clstate", l: "クライアントの状態", ly: "L7", v: "Associated → IP Learn → Web Auth Pending → Run", r: "どこで止まっているかで原因が分かる。Run になって初めて自由に通信できる。" },
        {
          id: "wlc-ifs", l: "WLC のポートとインタフェース", t: false, ly: "L2",
          d: "WLC の物理ポート（データ用のディストリビューションシステムポート、管理専用のサービスポート）と、その上の論理インタフェース（管理・仮想・ダイナミック）の組み合わせ。",
          s: [PORTS, WMI],
          r: "物理ポートは LAG で束ね、その上に管理用と客の VLAN 用の論理インタフェースを載せる。",
          c: [
            { id: "wlc-dsport", l: "ディストリビューションシステムポート", ly: "L2", r: "コアスイッチとつなぐデータ用のポート。トランクで VLAN 30 と 99 を運ぶ。" },
            { id: "wlc-svcport", l: "サービスポート", ly: "L2", r: "管理専用のポート。802.1Q のタグを扱えないので、管理用のアクセスポートにつなぐ。AP の通信は通らない。" },
            { id: "wlc-mgmt", l: "管理インタフェース", ly: "L3", v4: "10.1.99.5（VLAN 99）", v6: "2001:db8:1:99::5", r: "AP との CAPWAP、GUI、RADIUS や DHCP との通信に使う。AP に教えるのはこのアドレス。" },
            { id: "wlc-dyn", l: "ダイナミックインタフェース", ly: "L3", v: "guest（VLAN 30）", r: "WLAN HOTEL-GUEST を VLAN 30 に結ぶ入れ物。9800 ではポリシープロファイルの VLAN にあたる。" },
            {
              id: "wlc-wmi", l: "WMI", full: "ワイヤレス管理インタフェース（WMI）", t: false, ly: "L3",
              d: "Catalyst 9800 で、AP との CAPWAP や管理に使う SVI（または物理ポートのアドレス）。AireOS の管理インタフェースにあたる。",
              s: [WMI],
              r: "9800 では VLAN 99 の SVI をワイヤレス管理インタフェースに指定する。",
            },
          ],
        },
        {
          id: "wlc-roam", l: "ローミングの管理", t: "ローミング", tc: ["ccna"], ly: "L2",
          r: "客が AP を移っても、WLC が端末の情報（認証の済み・VLAN・IP）をそのまま引き継ぐ。出口が WLC なので IP アドレスも変わらない。",
          c: [
            {
              id: "wlc-intra", l: "コントローラ内のローミング", t: false, ly: "L2",
              d: "同じ WLC に参加している AP どうしの間で端末が移ること。WLC の中で、端末が今どの AP にいるかを書き換えるだけで済む。",
              s: [MOB],
              r: "ロビーの AP から客室階の AP へ移っても、同じ WLC なので Web 認証のやり直しはない。",
            },
            { id: "wlc-11k", l: "802.11k", ly: "L2", r: "移る先の AP の一覧（ネイバーレポート）を AP から端末に渡し、探す時間を減らす。" },
            { id: "wlc-11r", l: "802.11r", ly: "L2", r: "鍵の手続きを速くする規格。オープンな SSID では鍵の手続きがないので使わず、スタッフ用の SSID で使う。" },
            { id: "wlc-mobility", l: "モビリティグループ", ly: "L2", r: "WLC を2台にしたら同じグループにして、WLC をまたぐ移動でも端末の情報を渡し合う。" },
            { id: "wlc-anchor", l: "アンカーとフォーリン", ly: "L2", r: "来客用の通信を DMZ の WLC へトンネルで運ぶゲストアンカーにも使う形。今回は1台なので使わない。" },
          ],
        },
        {
          id: "wlc-arch", l: "無線 LAN のアーキテクチャ", t: false, ly: "L7",
          d: "AP をどう管理し、端末のデータをどこで有線に出すかの形。自律型・集中型（WLC）・FlexConnect・クラウド管理型・組み込み型がある。",
          s: [PORTS, MERAKI],
          r: "このホテルの形は集中型。AP が多く、全国のホテルを同じ設定でまとめたいので WLC を選んだ。",
          c: [
            { id: "wlc-auto", l: "自律型AP", ly: "L2", r: "AP 1台ずつに設定を入れる形。全館で数十台の AP があると、SSID の変更やチャネルの調整を1台ずつやることになる。" },
            { id: "wlc-cloud", l: "クラウド型の管理", ly: "L7", r: "Meraki のように設定と監視をクラウドで行う形。クラウドに流れるのは管理のデータだけで、客のデータは AP から直接出る。" },
            { id: "wlc-ewc", l: "組み込み型コントローラ", ly: "L7", r: "1台の AP の中でコントローラーを動かす形。小さな宿なら WLC の機械がいらない。" },
            { id: "wlc-9800", l: "Catalyst 9800", ly: "L7", r: "この WLC の例。IOS XE で動き、タグとプロファイルで設定する。" },
            { id: "wlc-9800cl", l: "Catalyst 9800-CL", ly: "L7", r: "仮想マシンの WLC。パブリッククラウドに置くなら FlexConnect（ローカルスイッチング）だけになる。" },
            { id: "wlc-aireos", l: "AireOS", ly: "L7", r: "古い WLC のソフト。ポート・インタフェース・LAG の考え方は CCNA でよく問われる。" },
          ],
        },
      ],
    },
    {
      id: "srv", l: "DHCP・DNSサーバー", zone: "dcsrv", col: 1, row: 1, icon: "address-book", t: false,
      v4: "10.1.20.53", v6: "2001:db8:1:20::53",
      d: "データセンターに置いた、全拠点の DHCP と社内の DNS を受け持つサーバー。",
      s: [RFC(2131, "DHCP"), RFC(8415, "DHCPv6")],
      r: "ホテルの AP にはアドレスと WLC の場所を、客のスマホにはアドレスを配る。WLC の名前も答える。",
      c: [
        {
          id: "srv-dhcp", l: "DHCP", tc: ["ccna"], ly: "L7", ip: 4,
          r: "giaddr を見て範囲を選ぶ。10.68.10.1 なら AP 用（オプション 43 つき）、10.30.0.1 なら客用。",
          c: [
            { id: "srv-lease", l: "リース", tc: ["ccna"], ly: "L7", v: "AP 用 8日、客用 1日", r: "客は入れ替わるので短くし、プールが尽きないようにする。" },
            {
              id: "srv-domain", l: "ドメイン名のオプション", t: false, ly: "L7", v: "オプション 15＝hotel.example.jp",
              d: "DHCP で端末に DNS のドメイン名を知らせるオプション（IPv4 は 15）。端末は短い名前にこれを付けて引く。",
              s: [RFC(2132, "DHCP のオプション")],
              r: "AP は CISCO-CAPWAP-CONTROLLER にこれを付けて DNS を引く。",
            },
          ],
        },
        { id: "srv-dhcp6", l: "DHCPv6", ly: "L7", ip: 6, r: "AP に IPv6 アドレスと、オプション 52 で WLC の IPv6 アドレスを配る。" },
        {
          id: "srv-dns", l: "DNS サーバー", tc: ["ccna"], ly: "L7",
          r: "WLC の発見に使う名前と、客の名前解決に答える。",
          c: [
            { id: "srv-arec", l: "Aレコード", ly: "L7", ip: 4, v: "CISCO-CAPWAP-CONTROLLER.hotel.example.jp → 10.1.99.5", r: "AP が WLC を見つけるための登録。" },
            { id: "srv-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "CISCO-CAPWAP-CONTROLLER.hotel.example.jp → 2001:db8:1:99::5", r: "IPv6 で WLC を見つけるための登録。" },
          ],
        },
        { id: "srv-ntp", l: "NTP", tc: ["ccna"], ly: "L7", r: "WLC と AP の時計を合わせる。時計がずれると証明書の有効期間の確認で DTLS が失敗する。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "ap1"], ["phone", "ap2"], ["ap1", "poesw"], ["ap2", "poesw"], ["poesw", "hrt"], ["hrt", "dcrt"],
    ["dcrt", "dcsw"], ["dcsw", "wlc"], ["dcsw", "srv"], ["dcsw", "fw"], ["fw", "site"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { t: "東京のデータセンター。WLC のディストリビューションシステムポート2本を LAG で束ね、コアスイッチのトランク（VLAN 30・99）につないである。管理インタフェースは 10.1.99.5、サービスポートは管理専用の別の線。", path: ["wlc", "dcsw"], on: ["wlc-ifs", "wlc-dsport", "wlc-svcport", "wlc-mgmt", "wlc-dyn", "wlc-wmi", "dcsw-lag", "dcsw-modeon", "dcsw-ec", "dcsw-trunk"] },
    /* 1 */ { t: "那覇のホテル。ロビーの天井の AP を PoE スイッチにつなぐ。LLDP で要る電力を知らせて給電を受け、起動する。ポートは PortFast のアクセスポート（AP の管理 VLAN 10）。", path: ["ap1", "poesw"], on: ["ap-poe", "ap-poestd", "sw-lldp", "sw-portfast", "sw-vlan", "ap-accessport"] },
    /* 2 */ { ip: 4, t: "AP が DHCPDISCOVER をブロードキャストで出す。ホテルのルーターが ip helper-address で東京の DHCP サーバーへユニキャストで中継する。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "srv"], pk: [
      { seg: ["ap1", "hrt"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67" },
      { seg: ["hrt", "dcrt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "10.68.10.1", dip: "10.1.20.53", ttl: "64", sport: "67", dport: "67", giaddr: "10.68.10.1", note: "リレーエージェントがブロードキャストを受け取り、自分のアドレスから東京のサーバーへユニキャストで送り直す。giaddr でどの範囲かが分かる。" },
      { seg: ["dcsw", "srv"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:30", sip: "10.68.10.1", dip: "10.1.20.53", ttl: "62", sport: "67", dport: "67", giaddr: "10.68.10.1", note: "DC のルーターとコアスイッチを越えるたびに MAC が付け替わり、TTL が減る。" },
    ], on: ["hrt-relay", "hrt-helper", "srv-dhcp"] },
    /* 3 */ { ip: 4, t: "DHCP サーバーが giaddr 10.68.10.1 を見て AP 用の範囲から 10.68.10.21 を選び、オプション 43（WLC 10.1.99.5）・ドメイン名・DNS サーバーを付けて返す。", path: ["srv", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["srv-dhcp", "srv-lease", "srv-domain", "ap-opt43", "hrt-gw"] },
    /* 4 */ { ip: 6, t: "AP がホテルのルーターの RA を受けてゲートウェイを知り、DHCPv6 でアドレスを求める。ルーターが東京のサーバーへ中継し、答えに 2001:db8:68:10::21 とオプション 52（WLC 2001:db8:1:99::5）が入る。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "srv", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["hrt-gw", "hrt-relay6", "srv-dhcp6", "ap-opt52"] },
    /* 5 */ { ip: 4, t: "AP は WLC の候補を増やすため、DNS でも CISCO-CAPWAP-CONTROLLER.hotel.example.jp を引き、A レコード 10.1.99.5 を得る。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "srv", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["ap-disc", "ap-dnsdisc", "srv-dns", "srv-arec"] },
    /* 6 */ { ip: 6, t: "AP は DNS でも CISCO-CAPWAP-CONTROLLER.hotel.example.jp を引き、AAAA レコード 2001:db8:1:99::5 を得る。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "srv", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["ap-disc", "ap-dnsdisc", "srv-dns", "srv-aaaa"] },
    /* 7 */ { ip: 4, t: "AP が教わった WLC へ Discovery Request を送る（宛先 UDP 5246）。まだ DTLS の前なので平文。WLC は Discovery Response を返す。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc"], pk: [
      { seg: ["ap1", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.68.10.21", dip: "10.1.99.5", ttl: "64", sport: "5264", dport: "5246", "DTLS": "なし（Discovery は平文）" },
      { seg: ["hrt", "dcrt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "10.68.10.21", dip: "10.1.99.5", ttl: "63", sport: "5264", dport: "5246", "DTLS": "なし（Discovery は平文）", note: "ホテルのルーターを越えて閉域網（IP-VPN）へ。MAC が付け替わり、TTL が1減る。" },
      { seg: ["dcsw", "wlc"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:30", sip: "10.68.10.21", dip: "10.1.99.5", ttl: "61", sport: "5264", dport: "5246", "DTLS": "なし（Discovery は平文）", note: "DC のルーターとコアスイッチを越えるので、TTL はさらに2減る。" },
    ], on: ["ap-discreq", "ap-wtp", "wlc-capwap", "wlc-ports", "ap-states"] },
    /* 8 */ { ip: 6, t: "AP が WLC の IPv6 アドレスへ Discovery Request を送る（宛先 UDP 5246）。WLC が Discovery Response を返す。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc"], on: ["ap-discreq", "ap-wtp", "wlc-capwap", "wlc-ports", "ap-states"] },
    /* 9 */ { t: "AP は応答の中からプライマリ WLC（WLC-TOKYO-1）を選び、DTLS のハンドシェイクを始める。AP と WLC が互いの証明書を確かめ、制御のチャネルを暗号化する。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["ap-primary", "ap-dtls", "ap-cert", "srv-ntp", "ap-states"] },
    /* 10 */ { t: "暗号化した制御で Join Request を送る。WLC は AP の数の上限などを確かめて Join Response を返す。show ap summary にロビーの AP が出る。ソフトの版は同じなので Image Data は飛ばす。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc"], pk: [
      { seg: ["ap1", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: ["10.68.10.21", "2001:db8:68:10::21"], dip: ["10.1.99.5", "2001:db8:1:99::5"], ttl: "64", sport: "5264", dport: "5246", "DTLS": "あり（中身は読めない）" },
      { seg: ["dcsw", "wlc"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:30", sip: ["10.68.10.21", "2001:db8:68:10::21"], dip: ["10.1.99.5", "2001:db8:1:99::5"], ttl: "61", sport: "5264", dport: "5246", "DTLS": "あり（中身は読めない）", note: "途中の機器から見えるのは外側の IP と UDP だけ。中の Join Request は DTLS で暗号化されている。" },
    ], on: ["ap-join", "ap-image", "wlc-apsum", "wlc-joinprof", "wlc-9800"] },
    /* 11 */ { t: "Configure の段階。WLC がタグとプロファイルから、SSID（HOTEL-STAFF・HOTEL-GUEST）・VLAN・セキュリティ・QoS・電波の設定を AP に配る。", path: ["wlc", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["ap-config", "wlc-wlan", "wlc-profile", "wlc-wlanprof", "wlc-policy", "wlc-tags", "wlc-site", "wlc-rftag"] },
    /* 12 */ { t: "データチャネル（UDP 5247）の Keep-Alive が届いて Run になる。AP はビーコンで SSID を出し始め、制御では30秒ごとに Echo で生存を確かめる。データの暗号化は既定でしない。", path: ["ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc"], on: ["ap-echo", "ap-beacon", "ap-bss", "wlc-dtlsdata", "wlc-ports", "ap-states"] },
    /* 13 */ { t: "客室階の AP も同じ手順で参加する。2台の AP がお互いの電波を測って WLC に送り、WLC の RRM が DCA でロビー 36ch・客室階 44ch を選び、TPC で出力を下げる。", path: ["ap2", "poesw", "hrt", "dcrt", "dcsw", "wlc", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["wlc-rrm", "wlc-dca", "wlc-tpc", "wlc-chd", "wlc-rfgroup", "wlc-cleanair", "ap-ch", "ap-txpower", "ap2-ch", "ap2-cell", "ap-ess"] },
    /* 14 */ { t: "客がロビーでスマホの Wi-Fi を入れ、HOTEL-GUEST を選ぶ。プローブには AP が答え、アソシエーション要求は AP が CAPWAP に包んで WLC へ送る。受け入れを決めるのは WLC（Split MAC）。", path: ["phone", "ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc"], on: ["ph-ssid", "ph-probe", "ph-assoc", "ph-open", "ap-split", "ap-localmac", "wlc-clstate", "wlc-maxcl"] },
    /* 15 */ { ip: 4, t: "スマホの DHCPDISCOVER を AP が CAPWAP（UDP 5247）に包んで東京へ。WLC が外側を外し、ダイナミックインタフェースの VLAN 30 のタグを付けてコアスイッチへ。コアスイッチが DHCP サーバーへ中継する。", path: ["phone", "ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc", "dcsw", "srv"], pk: [
      { seg: ["phone", "ap1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:25", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "BSSID": "00:00:5E:00:53:A1" },
      { seg: ["ap1", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.68.10.21", dip: "10.1.99.5", ttl: "64", sport: "5265", dport: "5247", "中身": "スマホの 802.11 フレーム（DHCPDISCOVER）", note: "AP が外側に IP・UDP 5247・CAPWAP ヘッダーを付ける。中のブロードキャストはトンネルの中なのでホテルの LAN には広がらない。" },
      { seg: ["dcsw", "wlc"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:30", sip: "10.68.10.21", dip: "10.1.99.5", ttl: "61", sport: "5265", dport: "5247", "中身": "スマホの 802.11 フレーム（DHCPDISCOVER）" },
      { seg: ["wlc", "dcsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:25", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "VLAN": "30", note: "WLC が CAPWAP を外し、802.11 を 802.3 に変えて VLAN 30 のタグを付ける。ここで初めて客のフレームが有線に出る。" },
      { seg: ["dcsw", "srv"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:30", sip: "10.30.0.1", dip: "10.1.20.53", ttl: "64", sport: "67", dport: "67", giaddr: "10.30.0.1", note: "コアスイッチの SVI がリレーエージェントになり、客の範囲を示す giaddr を入れて中継する。" },
    ], on: ["ph-dhcp", "ap-encap", "ap-tbit", "wlc-central", "wlc-dyn", "dcsw-svi", "dcsw-relay", "dcsw-trunk"] },
    /* 16 */ { ip: 4, t: "DHCP サーバーが 10.30.1.25 を返し、逆の道でトンネルを通ってスマホへ。ゲートウェイ 10.30.0.1 の MAC を ARP で尋ねると、東京のコアスイッチが答える。", path: ["srv", "dcsw", "wlc", "dcsw", "dcrt", "hrt", "poesw", "ap1", "phone"], on: ["ph-addr", "ph-gw", "ph-arp", "srv-lease"] },
    /* 17 */ { ip: 6, t: "コアスイッチが VLAN 30 に出した RA を WLC が受け、CAPWAP でロビーの AP へ。スマホはプレフィックス 2001:db8:30::/64 でアドレスを作り、近隣探索でゲートウェイ fe80::1 の MAC を知る。", path: ["dcsw", "wlc", "dcsw", "dcrt", "hrt", "poesw", "ap1", "phone"], pk: [
      { seg: ["dcsw", "wlc"], dmac: "33:33:00:00:00:01", smac: "00:00:5E:00:53:30", sip: "fe80::1", dip: "ff02::1", ttl: "255", "VLAN": "30" },
      { seg: ["wlc", "dcsw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:05", sip: "2001:db8:1:99::5", dip: "2001:db8:68:10::21", ttl: "64", sport: "5247", dport: "5265", "中身": "RA の 802.11 フレーム", note: "WLC が RA を CAPWAP で包み、外側の宛先はロビーの AP になる。RFC 5415 では IPv6 のデータチャネルは UDP-Lite が既定（ポート番号は同じ）。" },
      { seg: ["ap1", "phone"], dmac: "33:33:00:00:00:01", smac: "00:00:5E:00:53:30", sip: "fe80::1", dip: "ff02::1", ttl: "255", "BSSID": "00:00:5E:00:53:A1", note: "AP が外側を外して電波に出す。RA のホップリミット 255 はトンネルを通っても変わらない。" },
    ], on: ["dcsw-ra", "ph-slaac", "ph-addr", "ph-gw", "ph-ndp"] },
    /* 18 */ { t: "スマホの OS が接続確認の HTTP を送る。WLC は Web 認証の前なので、事前認証の ACL で DNS だけ通し、HTTP には仮想インタフェース 192.0.2.1 のログインページへのリダイレクトで答える。スマホにログインの画面が出る。", path: ["phone", "ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc", "dcsw", "dcrt", "hrt", "poesw", "ap1", "phone"], on: ["ph-captive", "wlc-webauth", "wlc-preauth", "wlc-redirect", "wlc-virtual", "wlc-clstate"] },
    /* 19 */ { t: "客がフロントで渡された当日のパスワードを入れる。WLC が確かめて状態を Run にし、セッションタイムアウト 1泊・QoS Bronze・P2P ブロッキングをかける。", path: ["phone", "ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc"], on: ["wlc-webauth", "wlc-clstate", "wlc-sessto", "wlc-qos", "wlc-p2p"] },
    /* 20 */ { ip: 4, t: "客が https://www.example.com/ を開く。フレームはトンネルで東京へ運ばれ、WLC が VLAN 30 に出し、コアスイッチがルーティング、ファイアウォールが NAPT でインターネットへ出す。", path: ["phone", "ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc", "dcsw", "fw", "site"], pk: [
      { seg: ["phone", "ap1"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:25", sip: "10.30.1.25", dip: "198.51.100.80", ttl: "64", sport: "50000", dport: "443", "BSSID": "00:00:5E:00:53:A1", note: "宛先 MAC は東京のコアスイッチ。無線の区間はオープンな SSID なので暗号化されない（中の HTTPS は TLS で守られる）。" },
      { seg: ["ap1", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.68.10.21", dip: "10.1.99.5", ttl: "64", sport: "5265", dport: "5247", "中身": "10.30.1.25 → 198.51.100.80 の 802.11 フレーム", note: "AP が CAPWAP で包む。外側の宛先は WLC、送信元は AP の管理アドレス。" },
      { seg: ["dcsw", "wlc"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:30", sip: "10.68.10.21", dip: "10.1.99.5", ttl: "61", sport: "5265", dport: "5247", "中身": "10.30.1.25 → 198.51.100.80 の 802.11 フレーム", note: "外側の TTL はルーターごとに減ったが、中の客のパケットの TTL は 64 のまま。" },
      { seg: ["wlc", "dcsw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:25", sip: "10.30.1.25", dip: "198.51.100.80", ttl: "64", sport: "50000", dport: "443", "VLAN": "30", note: "WLC が CAPWAP を外し、VLAN 30 のタグを付けて出す。" },
      { seg: ["dcsw", "fw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: "10.30.1.25", dip: "198.51.100.80", ttl: "63", sport: "50000", dport: "443", note: "コアスイッチがルーティングするので、ここで初めて客のパケットの TTL が1減る。" },
      { seg: ["fw", "site"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: "203.0.113.68", dip: "198.51.100.80", ttl: "62", sport: "62001", dport: "443", note: "ファイアウォールの外側。NAPT で送信元が出口のアドレスとポートに書き換わる。" },
    ], on: ["ph-frame", "ap-encap", "ap-frag", "wlc-central", "dcsw-svi", "fw-napt", "fw-zone", "fw-stateful", "dcrt-ttl", "hrt-ipvpn", "hrt-mtu"] },
    /* 21 */ { ip: 6, t: "客が https://www.example.com/ を開く。トンネルで東京へ運ばれ、VLAN 30 からコアスイッチ、ファイアウォールを通ってインターネットへ。IPv6 なので NAPT はない。", path: ["phone", "ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc", "dcsw", "fw", "site"], pk: [
      { seg: ["phone", "ap1"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:25", sip: "2001:db8:30::25", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443", "BSSID": "00:00:5E:00:53:A1" },
      { seg: ["ap1", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:68:10::21", dip: "2001:db8:1:99::5", ttl: "64", sport: "5265", dport: "5247", "中身": "2001:db8:30::25 → 2001:db8:80::80 の 802.11 フレーム", note: "外側も内側も IPv6。外側は AP から WLC へのトンネル。" },
      { seg: ["wlc", "dcsw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:25", sip: "2001:db8:30::25", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443", "VLAN": "30", note: "WLC が CAPWAP を外し、VLAN 30 に出す。" },
      { seg: ["dcsw", "fw"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: "2001:db8:30::25", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "443" },
      { seg: ["fw", "site"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: "2001:db8:30::25", dip: "2001:db8:80::80", ttl: "62", sport: "50000", dport: "443", note: "IPv6 では書き換えない。ファイアウォールはステートフルに戻りだけを通す。" },
    ], on: ["ph-frame", "ap-encap", "wlc-central", "dcsw-svi", "fw-zone", "fw-stateful", "dcrt-ttl", "hrt-ipvpn"] },
    /* 22 */ { t: "比べてみる。このホテルはローカルモードなので、客の通信は全部東京を往復する。FlexConnect のローカルスイッチングなら AP のところでホテルの VLAN に出せ、WAN が切れても続く（スタンドアロン）が、ホテルごとに VLAN と出口が要る。", path: ["ap1", "poesw", "hrt"], on: ["ap-local", "ap-flex", "ap-localsw", "ap-standalone", "wlc-central", "wlc-centralauth", "sw-trunk"] },
    /* 23 */ { t: "客がエレベーターで客室階へ。ロビーの AP の電波が弱まり、802.11k の一覧を見て客室階の AP（44ch）に再アソシエーションする。要求は CAPWAP で WLC へ届き、WLC が端末の居場所を付け替える。Web 認証のやり直しはない。", path: ["phone", "ap2", "poesw", "hrt", "dcrt", "dcsw", "wlc"], on: ["ph-roam", "ph-reassoc", "ph-bssid", "ap2-bssid", "wlc-roam", "wlc-intra", "wlc-11k", "wlc-11r", "ap-ess"] },
    /* 24 */ { t: "ローミングのあとも同じ IP アドレスのまま通信が続く。変わるのはトンネルの入口（外側の送信元が客室階の AP）だけで、WLC から先は前と同じ。", path: ["phone", "ap2", "poesw", "hrt", "dcrt", "dcsw", "wlc", "dcsw", "fw", "site"], pk: [
      { seg: ["phone", "ap2"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:25", sip: ["10.30.1.25", "2001:db8:30::25"], dip: ["198.51.100.80", "2001:db8:80::80"], ttl: "64", sport: "50000", dport: "443", "BSSID": "00:00:5E:00:53:A2", note: "BSSID が客室階の AP に変わった。IP アドレスはそのまま。" },
      { seg: ["ap2", "hrt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:22", sip: ["10.68.10.22", "2001:db8:68:10::22"], dip: ["10.1.99.5", "2001:db8:1:99::5"], ttl: "64", sport: "5265", dport: "5247", note: "外側の送信元が客室階の AP の管理アドレスに変わる。宛先は同じ WLC。" },
      { seg: ["wlc", "dcsw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:25", sip: ["10.30.1.25", "2001:db8:30::25"], dip: ["198.51.100.80", "2001:db8:80::80"], ttl: "64", sport: "50000", dport: "443", "VLAN": "30", note: "WLC から先はローミングの前と全く同じ。出口が WLC なので、サイトから見ても同じ客の同じ接続のまま。" },
    ], on: ["ph-roam", "ph-addr", "wlc-roam", "wlc-central", "wlc-mobility"] },
    /* 25 */ { t: "まとめ。AP が数十台あっても、SSID の追加やチャネルの見直しは東京の WLC で1回で済む。自律型なら1台ずつ、Meraki のようなクラウド管理型なら設定はクラウド・データは AP から直接、小さな宿なら AP に組み込んだコントローラーでもよい。", path: ["wlc"], on: ["wlc-arch", "wlc-auto", "wlc-cloud", "wlc-ewc", "wlc-9800", "wlc-9800cl", "wlc-aireos", "wlc-lwapp", "ap-monitor", "wlc-anchor"] },
  ],

  faults: [
    {
      id: "no-opt43", l: "WLC が見つからない（オプション 43 の書き忘れ）",
      after: 5,
      at: "srv",
      steps: [
        { t: "DHCP サーバーを新しくしたとき、AP 用の範囲にオプション 43（52）を入れ忘れた。AP はアドレスはもらえたが、WLC の場所は教わらない。", path: ["srv", "dcsw", "dcrt", "hrt", "poesw", "ap1"], on: ["srv-dhcp", "ap-opt43", "ap-opt52"] },
        { t: "DNS にも CISCO-CAPWAP-CONTROLLER を登録していなかったので名前が引けない。AP は自分のサブネット 10.68.10.0/24 にブロードキャストで Discovery Request を出すが、WLC は東京なので届かない。", path: ["ap1", "poesw", "hrt"], on: ["ap-disc", "ap-dnsdisc", "ap-discreq", "srv-dns"] },
        { t: "AP は CAPWAP の Discovery の状態のまま、探すのを繰り返す。ローカルモードの AP は WLC に参加するまで電波を出さないので、客のスマホの Wi-Fi の一覧に HOTEL-GUEST が出てこない。", path: ["ap1"], on: ["ap-states", "ap-local"] },
      ],
      check: "WLC で show ap summary に AP が出るか、AP のコンソールで CAPWAP の状態が Discovery のままかを見る。DHCP の範囲にオプション 43（f1 04 0a 01 63 05）があるか、nslookup CISCO-CAPWAP-CONTROLLER.hotel.example.jp が引けるかを確かめる（急ぐなら AP で capwap ap primary-base を設定）。",
    },
    {
      id: "vlan-pruned", l: "客の VLAN がトランクで許可されていない",
      after: 15,
      at: "dcsw",
      steps: [
        { t: "アソシエーションまでは進む。スマホの DHCPDISCOVER（IPv6 では RS）はトンネルで WLC に届き、WLC は VLAN 30 のタグを付けて LAG に出す。", path: ["phone", "ap1", "poesw", "hrt", "dcrt", "dcsw", "wlc"], on: ["ph-dhcp", "ph-slaac", "ap-encap", "wlc-central", "wlc-dyn"] },
        { t: "コアスイッチの WLC 向けトランクの allowed vlan が 99 だけで、新しく作った客の VLAN 30 を足し忘れていた。タグ 30 のフレームは捨てられ、DHCP の中継も RA も届かない。", path: ["wlc", "dcsw"], on: ["dcsw-trunk", "dcsw-prune", "dcsw-lag"] },
        { t: "WLC の上で客の状態は IP Learn のまま止まる。スマホは何度も DHCP を送り直し、やがて「インターネット接続なし」と出る（IPv4 は 169.254 のアドレスになる）。ログインの画面も出ない。", path: ["phone"], on: ["ph-addr", "wlc-clstate"] },
      ],
      check: "コアスイッチで show interfaces trunk を見て、Port-channel の allowed vlan に 30 があるかを確かめる。WLC で show wireless client mac-address 00:00:5E:00:53:25 detail の状態が IP Learn なら、VLAN か DHCP の道を疑う。",
    },
    {
      id: "wan-down", l: "那覇〜東京の回線が切れる（ローカルモードの AP が止まる）",
      after: 22,
      at: "hrt",
      steps: [
        { t: "工事で閉域網の回線が切れる。客のデータ（UDP 5247）も、AP の Echo Request（UDP 5246）も東京へ届かなくなる。", path: ["phone", "ap1", "poesw", "hrt"], on: ["hrt-ipvpn", "ap-echo", "wlc-ports"] },
        { t: "Echo に答えがないまま再送も尽き、AP は WLC を失ったと判断する。ローカルモードの AP は客をつないだまま中継することができないので、客を切ってビーコンを止め、Discovery からやり直す。", path: ["ap1", "poesw", "hrt"], on: ["ap-states", "ap-local", "ap-beacon"] },
        { t: "WLC の側でもロビーと客室階の AP が一覧から消える。客のスマホは Wi-Fi が切れ、HOTEL-GUEST が一覧から消えて、モバイル回線に切り替わる。", path: ["wlc", "phone"], on: ["wlc-apsum", "ph-ssid", "ap-standalone"] },
      ],
      check: "ホテルのルーターから ping 10.1.99.5 と show ip route で東京への経路を確かめ、WLC の show ap summary で那覇の AP がまとめて消えていないかを見る。回線断で全館が止まると困るなら、回線を二重にするか、ゲストの WLAN を FlexConnect のローカルスイッチングにする。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    dot11: {
      title: "802.11 データフレーム（スマホ → AP、3アドレス）", src: [IEEE11],
      fields: [
        ["フレーム制御", 16, "種類（データ）・To DS＝1（AP へ）・From DS＝0・Protected などの印。オープンな SSID なので Protected は 0。"],
        ["Duration／ID", 16, "このやり取りが終わるまで電波を使う時間（µs）。ほかの機器はこの間送るのを控える。"],
        ["アドレス1（BSSID）", 48, "受け取る AP。ロビーなら 00:00:5E:00:53:A1、ローミングのあとは 00:00:5E:00:53:A2。"],
        ["アドレス2（送信元）", 48, "スマホ 00:00:5E:00:53:25。"],
        ["アドレス3（宛先）", 48, "本当の宛先。東京のコアスイッチ（ゲートウェイ）00:00:5E:00:53:30。"],
        ["シーケンス制御", 16, "フラグメント番号（4ビット）とシーケンス番号（12ビット）。再送の重複を見分ける。"],
        ["QoS制御", 16, "優先度（TID）など。WLAN の QoS（Bronze）が上限になる。"],
        ["フレーム本体", 0, "LLC/SNAP と IP パケット。Split MAC では AP はこのフレームのまま CAPWAP に包む。"],
        ["FCS", 32, "電波で壊れていないかを調べる CRC。"],
      ],
    },
    capwap: {
      title: "CAPWAP ヘッダー（UDP 5246／5247 の中）", src: [RFC(5415, "CAPWAP"), RFC(5416, "CAPWAP の 802.11 向け定め")],
      fields: [
        ["プリアンブル：バージョン", 4, "0。"],
        ["プリアンブル：種類", 4, "0＝この後ろが平文の CAPWAP ヘッダー、1＝DTLS で暗号化（制御は Discovery 以外すべて 1）。"],
        ["HLEN", 5, "CAPWAP ヘッダーの長さ（4バイト単位）。省略できる欄を含む。"],
        ["RID", 5, "AP の中のどの無線か（1〜31）。"],
        ["WBID", 5, "無線の種類。1＝IEEE 802.11。"],
        ["T", 1, "1＝中身は 802.11 のフレームのまま、0＝802.3 に変えてある。Split MAC の客のデータは 1。"],
        ["F", 1, "1＝フラグメント（分割した断片）。"],
        ["L", 1, "F が 1 のとき、最後の断片なら 1。"],
        ["W", 1, "無線ごとの情報（Wireless Specific Information）の欄があるか。"],
        ["M", 1, "受け取った AP の無線の MAC アドレスの欄があるか。"],
        ["K", 1, "1＝データチャネルの Keep-Alive。客のデータでは 0。"],
        ["フラグ", 3, "予約。0。"],
        ["フラグメント ID", 16, "同じパケットの断片どうしを見分ける番号。"],
        ["フラグメントオフセット", 13, "断片が元のどこにあたるか（8バイト単位）。"],
        ["予約", 3, "0。"],
        ["無線の MAC アドレス", 0, "M が 1 のときだけ付く。"],
        ["無線ごとの情報", 0, "W が 1 のときだけ付く（802.11 では電波の強さなど）。"],
        ["中身", 0, "制御のメッセージ（Join Request など）か、客のフレーム。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー（CAPWAP の外側）", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度。AP は客のフレームの優先度に合わせて外側にも値を写す。"], ["全長", 16, "外側のパケットの長さ。客のパケットに CAPWAP・UDP・IP の分が足される。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。中の客のパケットの TTL とは別。"],
        ["プロトコル", 8, "UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "AP の管理アドレス 10.68.10.21（WLC からの返事では 10.1.99.5）。"], ["宛先IPアドレス", 32, "WLC の管理インタフェース 10.1.99.5。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー（CAPWAP の外側）", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "UDP は 17、UDP-Lite は 136（RFC 5415 では IPv6 のデータチャネルの既定）。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "AP の管理アドレス 2001:db8:68:10::21。"], ["宛先IPアドレス", 128, "WLC 2001:db8:1:99::5。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー（CAPWAP の外側）", src: [RFC(768, "UDP"), RFC(5415, "CAPWAP")],
      fields: [
        ["送信元ポート", 16, "AP が選んだ番号（例 5264 制御・5265 データ）。WLC からの返事では 5246／5247。"], ["宛先ポート", 16, "WLC の 5246（制御）か 5247（データ）。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "IPv4 の CAPWAP では 0 にする決まり（RFC 5415）。"],
      ],
    },
  },
};
