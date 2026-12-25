/*
  シナリオ9：那覇の事務所のノート PC を、会社の無線 LAN（WPA3-Enterprise）につないで認証する

  書き方（build.mjs が common/netmap/wifi.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    tc   … 引く資格を絞る（同じ名前で意味の違う語のとき）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 3849 の 2001:db8::/32）と、
  社内で使う私設アドレス（10.0.0.0/8）を使う。SSID や会社名は仮の例。
  構成は仮の例：那覇の事務所の AP を、東京本社の無線 LAN コントローラー（WLC）が WAN 越しに管理する（FlexConnect）。
  認証は WLC が受け持ち（WLC がオーセンティケーター＝RADIUS クライアント）、本社の RADIUS サーバーが EAP-TLS で確かめる。
  データは AP から事務所の LAN にそのまま出し（ローカルスイッチング）、アドレスは事務所の L3 スイッチが本社の DHCP サーバーへ中継する。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE11 = { label: "IEEE 802.11 作業部会（無線 LAN）", href: "https://www.ieee802.org/11/" };
const IEEE1X = { label: "IEEE 802.1 作業部会（802.1X ポートベースのアクセス制御）", href: "https://www.ieee802.org/1/" };
const WFA = { label: "Wi-Fi Alliance「Security」（WPA3・PMF）", href: "https://www.wi-fi.org/discover-wi-fi/security" };

export default {
  id: "wifi",
  order: 9,
  title: "会社の無線 LAN につないで認証する",
  lead: "那覇の事務所のノート PC が、AP を見つけてつなぎ、東京本社の RADIUS サーバーに証明書で認証されて、DHCP でアドレスをもらうまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "wlan", label: "事務所の無線LAN", place: "okinawa", line: 0 },
    { id: "olan", label: "事務所の有線LAN", place: "okinawa", line: 0 },
    { id: "hq", label: "本社のネットワーク", place: "tokyo", line: 0 },
    { id: "srv", label: "本社のサーバールーム", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（事務所は那覇、本社は東京・大手町あたり）。
     那覇と東京は、通信事業者の閉域網（IP-VPN）でつながっている例 */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "事務所（ノート PC と AP）", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "本社（WLC・RADIUS・DHCP）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）。事業者の閉域網（IP-VPN）が通る道の例
    backbone: { l: "閉域網（IP-VPN）の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、沖縄と東京をまたぐもの（この道を通って描く）
    via: [["wanrt", "hqrt"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    IEEE11, IEEE1X, WFA,
    RFC(3748, "EAP"), RFC(5216, "EAP-TLS"), RFC(9190, "EAP-TLS 1.3"), RFC(2865, "RADIUS"), RFC(2866, "RADIUS アカウンティング"),
    RFC(3579, "RADIUS で EAP を運ぶ"), RFC(3580, "802.1X と RADIUS"), RFC(2548, "Microsoft の RADIUS 属性（MPPE の鍵）"),
    RFC(5415, "CAPWAP"), RFC(5416, "CAPWAP の 802.11 向け定め"),
    RFC(2131, "DHCP"), RFC(1542, "BOOTP／DHCP の中継"), RFC(8415, "DHCPv6"), RFC(4861, "IPv6 の近隣探索"), RFC(826, "ARP"),
  ],
  devices: [
    /* ---------------- 事務所の無線LAN ---------------- */
    {
      id: "pc", l: "ノートPC", full: "ノート PC（サプリカント）", zone: "wlan", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "社員が使う持ち運べるパソコン。無線 LAN のアダプターを内蔵し、OS が 802.11 の接続と 802.1X の認証を受け持つ。",
      s: [IEEE11],
      v: "MAC 00:00:5E:00:53:21",
      r: "このシナリオの出発点。事務所で電源を入れ、会社の SSID を見つけて、社員の証明書で認証を受ける。",
      c: [
        {
          id: "pc-nic", l: "無線LANインタフェースカード", ly: "L2",
          r: "電波を送受信する部品。AP を探し、802.11 のフレームを組み立てて送る。",
          c: [
            {
              id: "pc-wifi6", l: "Wi-Fi 6", ly: "L2", v: "IEEE 802.11ax", r: "PC と AP がともに対応している規格。人の多い事務所でも効率よく電波を分け合う。",
              c: [
                { id: "pc-ofdma", l: "OFDMA", ly: "L2", r: "AP が 20MHz のチャネルを小さな RU に分け、近くの複数の PC へ同じ時間に送る。小さなパケットの多い事務所で効く。", rel: ["pc-mumimo"] },
                { id: "pc-mumimo", l: "MU-MIMO", ly: "L2", r: "AP が複数のアンテナで空間を分け、離れた席の PC どうしへ同時に送る。PC の側も対応が要る。", rel: ["pc-ofdma"] },
                { id: "pc-color", l: "BSSカラー", ly: "L2", v: "例：色 5", r: "同じ 36ch を使う隣のビルの AP の弱い電波なら、待たずに送ってよいと見分ける。" },
                { id: "pc-twt", l: "TWT", ly: "L2", r: "AP と起きて話す時刻を決め、それまで眠って電池を節約する。ノート PC より IoT の端末で効く。" },
              ],
            },
            { id: "pc-rssi", l: "RSSI", ly: "L2", v: "例：−55dBm", r: "同じ SSID の AP が複数見えたら、電波の強い AP を選んでつなぐ。" },
            {
              id: "pc-scan", l: "スキャン", t: false, ly: "L2",
              d: "端末が、周りの AP と SSID を探すこと。ビーコンを待つパッシブスキャンと、プローブ要求を送るアクティブスキャンがある。",
              s: [IEEE11],
              r: "チャネルを順に切り替えながら、会社の SSID を出している AP を探す。",
              c: [
                { id: "pc-passive", l: "パッシブスキャン", ly: "L2", r: "各チャネルでビーコンを待ち、AP の SSID・チャネル・セキュリティの種類を知る。", rel: ["ap-beacon"] },
                { id: "pc-active", l: "アクティブスキャン", ly: "L2", r: "プローブ要求を送って、AP にプローブ応答で答えてもらう。待つより早く見つかる。", rel: ["ap-probe"] },
              ],
            },
            {
              id: "pc-csma", l: "CSMA/CA", ly: "L2",
              r: "無線は送りながら衝突を見つけられないので、空きを確かめてからランダムに待って送り、届いたら ACK をもらう。",
              c: [
                {
                  id: "pc-difs", l: "DIFS とバックオフ", t: false, ly: "L2", v: "例：DIFS 34µs＋スロット 9µs×乱数（5GHz帯）",
                  d: "電波が空いたあと、決まった待ち時間（DIFS）とランダムなスロット数（バックオフ）だけ待ってから送る仕組み。複数の端末が同時に送り出すのを避ける。",
                  s: [IEEE11],
                  r: "ほかの端末と同時に送り始めないよう、毎回ずらして待つ。",
                },
                {
                  id: "pc-wack", l: "ACK（802.11）", t: false, ly: "L2",
                  d: "ユニキャストのフレームを受け取った側が、短い待ち時間（SIFS）のあとすぐ返す確認のフレーム（制御フレーム）。来なければ送り手は再送する。",
                  s: [IEEE11],
                  r: "AP がフレームを受け取るたびに返す。届かなければ PC は Retry の印を立てて送り直す。",
                },
                {
                  id: "pc-nav", l: "NAV", t: false, ly: "L2", v: "Duration の値（µs）",
                  d: "Network Allocation Vector。他の端末のフレームの Duration／ID 欄を読んで、その時間は電波が使われていると見なし送るのを控える仕組み（仮想キャリアセンス）。",
                  s: [IEEE11],
                  r: "PC は他人のフレームや CTS の Duration を読んで、その間は送らずに待つ。",
                  rel: ["pc-rts"],
                },
                { id: "pc-wmm", l: "WMM", ly: "L2", v: "音声・映像・ふつう・裏方の4つ", r: "Web 会議の音声は待ち時間を短くして先に電波を取る。どの種類かは QoS 制御の欄の優先度（TID）で示す。" },
                { id: "pc-hidden", l: "隠れ端末問題", ly: "L2", r: "AP からは見えるが互いに電波が届かない端末どうしは、空きを確かめても衝突する。", c: [{ id: "pc-rts", l: "RTS/CTS", ly: "L2", r: "大きなフレームの前に RTS を送り、AP の CTS を聞いたほかの端末に、その間待ってもらう。" }] },
              ],
            },
            {
              id: "pc-frame", l: "802.11 フレーム", t: false, ly: "L2",
              d: "無線 LAN を流れる単位。管理・制御・データの3種類があり、アドレスの欄が最大4つある。",
              s: [IEEE11],
              r: "PC から AP へのデータフレームは、宛先1が AP（BSSID）、2が PC、3が本当の宛先になる。",
              c: [
                { id: "hdr-wlan", hdr: "wlan" },
                { id: "pc-fc", l: "フレーム制御", t: false, ly: "L2", d: "802.11 フレームの先頭2バイト。フレームの種類（タイプとサブタイプ）、To DS／From DS、再送、暗号化の印などが入る。", s: [IEEE11], r: "ビーコンかデータか、暗号化してあるかを受け手がまずここで見る。", c: [{ id: "hdr-fc", hdr: "fc" }] },
              ],
            },
          ],
        },
        {
          id: "pc-wpa3", l: "WPA3-Enterprise", ly: "L2",
          r: "会社の SSID のセキュリティ方式。PSK（合言葉）は使わず、社員ごとに 802.1X で認証し、鍵も接続ごとに作る。",
          c: [
            {
              id: "pc-8021x", l: "IEEE 802.1X", ly: "L2",
              r: "認証が済むまで、ネットワークに入れない仕組み。無線では AP（WLC）が入口の番をする。",
              c: [
                { id: "pc-3roles", l: "サプリカント・オーセンティケーター・認証サーバー", full: "802.1X の3つの役", ly: "L2", r: "ここでは PC・WLC・RADIUS サーバー。PC と RADIUS は直接話さず、WLC が中継する。" },
                { id: "pc-eap", l: "EAP と EAPOL", ly: "L2", r: "PC〜WLC は EAPOL、WLC〜RADIUS は RADIUS に入れて、同じ EAP のメッセージを運ぶ。", c: [{ id: "pc-eapcode", l: "EAP のコード", ly: "L2", v: "1 Request・2 Response・3 Success・4 Failure", r: "Identity を聞くのは Request、答えは Response、最後に Success が届く。" }] },
              ],
            },
            { id: "pc-wpa2", l: "WPA2", ly: "L2", r: "1つ前の方式。WPA3 では PMF が必須になり、Enterprise でもサーバー証明書の確認が求められる。" },
            { id: "pc-psk", l: "PSK", ly: "L2", tc: ["ccna"], r: "家庭向けの方式。全員が同じ合言葉なので、退職者が出ると全員の設定を変えることになる。会社では使わない。" },
            { id: "pc-sae", l: "SAE", ly: "L2", r: "WPA3-Personal の方式。今回の Enterprise では使わず、鍵の元（PMK）は 802.1X の認証から生まれる。" },
          ],
        },
        {
          id: "pc-supp", l: "サプリカント", ly: "L2", tc: ["ccna", "sc"],
          r: "802.1X で認証を受ける側のソフト。OS に入っていて、社員の証明書を使って EAP-TLS で答える。",
          rel: ["wlc-auth", "rad-eap"],
          c: [
            {
              id: "pc-eapol", l: "EAPOL", ly: "L2",
              r: "認証が済むまで、PC が無線で送れるのは EAPOL だけ。EAP のメッセージをこれに入れて AP に渡す。",
              c: [
                { id: "pc-eapstart", l: "EAPOL-Start と EAPOL-Logoff", ly: "L2", r: "アソシエーションのあと、PC から「認証を始めたい」と知らせる（オーセンティケーターから先に Identity を聞くこともある）。" },
                { id: "pc-identity", l: "EAP-Response/Identity", t: false, ly: "L2", v: "例：taro@example.jp", d: "「あなたはだれか」という EAP-Request/Identity への答え。認証を受ける者の名前を返す。", s: [RFC(3748, "EAP")], r: "社員の名前を返す。これが RADIUS の問い合わせの最初になる。" },
                { id: "hdr-eapol", hdr: "eapol" },
              ],
            },
            {
              id: "pc-eaptls", l: "EAP-TLS", ly: "TLS",
              r: "TLS のハンドシェイクを EAP の中で行い、サーバーと PC が互いの証明書で確かめ合う（相互認証）。パスワードは使わない。",
              rel: ["rad-eap"],
              c: [
                {
                  id: "pc-servercert", l: "サーバ証明書", ly: "TLS", v: "radius.example.jp", r: "RADIUS サーバーの証明書を、社内 CA の証明書で確かめる。偽の AP に誘われないための大事な確認。", rel: ["rad-ca"],
                  c: [
                    { id: "pc-rootcert", l: "ルート証明書", ly: "TLS", r: "社内 CA のルート証明書を、会社が前もって PC に入れておく。これが信頼の出発点。" },
                    { id: "pc-mitm", l: "中間者攻撃", ly: "TLS", r: "同じ SSID の偽の AP と偽の認証サーバーを置かれても、サーバー証明書を確かめていれば見破れる。" },
                  ],
                },
                {
                  id: "pc-clientcert", l: "クライアント証明書", ly: "TLS", v: "CN＝taro（社内 CA が発行）", r: "社員と PC のための証明書と秘密鍵を PC に入れておき、RADIUS サーバーに示す。",
                  c: [
                    { id: "pc-x509", l: "X.509", ly: "TLS", r: "証明書の形。持ち主の名前・公開鍵・有効期限・発行した CA の署名が入る。" },
                    { id: "pc-privkey", l: "秘密鍵と公開鍵", ly: "TLS", r: "秘密鍵は PC の外に出さない。TLS の中で秘密鍵の署名を示し、証明書の本当の持ち主だと証明する。" },
                    { id: "pc-sig", l: "デジタル署名", ly: "TLS", r: "RADIUS は証明書の公開鍵で PC の署名を確かめる。" },
                  ],
                },
              ],
            },
            {
              id: "pc-4way", l: "4ウェイハンドシェイク", ly: "L2",
              r: "認証で得た PMK から、この PC と AP の間だけの鍵（PTK）を作る4回の EAPOL-Key のやり取り。鍵そのものは流さない。",
              rel: ["wlc-pmk"],
              c: [
                { id: "pc-anonce", l: "ANonce と SNonce", t: false, ly: "L2", d: "4ウェイハンドシェイクで、オーセンティケーター（ANonce）と端末（SNonce）がそれぞれ作る1回だけの乱数。PMK と2つの MAC アドレスと合わせて PTK を計算する。", s: [IEEE11], r: "毎回ちがう乱数を混ぜるので、同じ PMK でも接続ごとに鍵が変わる。" },
                { id: "pc-ptk", l: "PTK", t: false, ly: "L2", d: "Pairwise Transient Key。端末と AP の1対1の通信を守る鍵の束。EAPOL-Key を守る KCK・KEK と、データを暗号化する TK に分けて使う。", s: [IEEE11], r: "メッセージ2でこの鍵から作った MIC を付け、PC が同じ PMK を持っていることを示す。" },
                { id: "pc-gtk", l: "GTK", ly: "L2", r: "メッセージ3で暗号化して届く。AP から届くブロードキャストやマルチキャスト（ほかの端末の ARP 要求、RA など）を読むのに使う。" },
              ],
            },
          ],
        },
        {
          id: "pc-roam", l: "ローミング", ly: "L2", tc: ["ccna"],
          r: "事務所の中を歩いて別の AP の電波のほうが強くなると、つながったまま移る。",
          c: [
            { id: "pc-ess", l: "ESS", ly: "L2", r: "那覇の AP も東京の AP も同じ SSID を出しているので、どこでも同じ設定でつながる。" },
            { id: "pc-11k", l: "802.11k", ly: "L2", r: "つないでいる AP に近くの AP の一覧（ネイバーレポート）をもらい、全部のチャネルを探さずに移る先の候補を知る。" },
            { id: "pc-11v", l: "802.11v", ly: "L2", r: "AP（WLC）が BSS Transition で「隣の AP に移ってはどうか」と勧める。移るかどうかは PC が決める。" },
            { id: "pc-11r", l: "802.11r", ly: "L2", r: "移るたびに RADIUS まで EAP-TLS をやり直すと東京との往復で時間がかかる。鍵の手続きを短くして途切れを減らす。", rel: ["pc-pmkr"] },
            {
              id: "pc-pmkr", l: "PMK-R0 と PMK-R1", t: false, ly: "L2",
              d: "802.11r（FT）の鍵の階層。最初の 802.1X 認証で得た MSK から PMK-R0 を作り、そこから AP ごとの PMK-R1 を作る。移った先の AP は PMK-R1 から新しい PTK を作るので、認証サーバーまで戻らずに済む。",
              s: [IEEE11],
              r: "最初の接続で WLC が PMK-R0 を持ち、移る先の AP 用の PMK-R1 を作っておく。",
              rel: ["wlc-msk"],
            },
          ],
        },
        {
          id: "pc-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4,
          r: "認証が済んで初めて、DHCPDISCOVER をブロードキャストで送れる。",
          rel: ["l3-relay", "dhcp-scope"],
          c: [
            {
              id: "pc-dora", l: "DORA", ly: "L7",
              r: "4回のやり取りで設定が決まる。ここでは全部がリレーを通って東京と往復する。",
              c: [
                { id: "pc-discover", l: "DHCPDISCOVER", ly: "L7", r: "送信元 0.0.0.0、宛先 255.255.255.255 のブロードキャスト。L3 スイッチで止まり、そこから先はリレーが運ぶ。" },
                { id: "pc-offer", l: "DHCPOFFER", ly: "L7", r: "本社の DHCP サーバーが 10.20.20.101 を提案する。" },
                { id: "pc-request", l: "DHCPREQUEST", ly: "L7", r: "「その 10.20.20.101 を使いたい」と頼む。" },
                { id: "pc-dhcpack", l: "DHCPACK", ly: "L7", r: "サーバーが貸し出しを確定する。ここからアドレスを使える。" },
                { id: "pc-dhcpport", l: "DHCP のポート", ly: "L4", v: "UDP 68 → 67", r: "PC は 68 番から送り、サーバーとリレーは 67 番で受ける。" },
              ],
            },
            { id: "pc-lease", l: "リース", ly: "L7", tc: ["ccna"], v: "例：8時間", r: "アドレスは借り物。期限の半分を過ぎると、本社の DHCP サーバーに延長を頼む。" },
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v: "10.20.20.101/24", r: "本社の DHCP サーバーから借りた、事務所の社員用 VLAN 20 のアドレス。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v: "10.20.20.1", r: "事務所の L3 スイッチの VLAN 20 のインタフェース。本社のサーバーへはここを通る。" },
            { id: "pc-garp", l: "ARP", ly: "L2", r: "ゲートウェイ 10.20.20.1 の MAC アドレスを調べてから、社内のシステムへ通信を始める。" },
          ],
        },
        {
          id: "pc-v6", l: "DHCPv6", ly: "L7", ip: 6,
          r: "IPv6 では、L3 スイッチの RA の M フラグを見て、DHCPv6 でアドレスをもらう。",
          rel: ["l3-relay6"],
          c: [
            { id: "pc-mflag", l: "M フラグ", ly: "L3", v: "M＝1", r: "RA に立っているので、アドレスは DHCPv6 サーバーからもらう。" },
            { id: "pc-addr6", l: "IPv6 アドレス", t: false, ly: "L3", v: "2001:db8:20:20::101", d: "128 ビットの IP アドレス。上位がネットワーク（プレフィックス）、下位がインタフェースを表す。", s: [RFC(8415, "DHCPv6")], r: "本社の DHCPv6 サーバーから借りた、社員用 VLAN 20 のアドレス。" },
          ],
        },
      ],
    },
    {
      id: "ap", l: "AP", full: "無線 LAN アクセスポイント", zone: "wlan", col: 1, row: 1, icon: "access-point", t: "アクセスポイント", tc: ["ccna", "sc"],
      v: "BSSID 00:00:5E:00:53:A0／管理用 10.20.10.11",
      r: "天井に付けた AP。電波で PC とつなぎ、本社の WLC に CAPWAP で管理される。データは事務所の LAN へそのまま出す。",
      c: [
        {
          id: "ap-bss", l: "BSS", ly: "L2",
          r: "この AP と、つないでいる端末のまとまり。",
          c: [
            { id: "ap-ssid", l: "SSID", ly: "L2", v: "CORP-WIFI", r: "会社の無線 LAN の名前。那覇でも東京でも同じ SSID を出す（ESS）。", c: [{ id: "ap-bcast", l: "Broadcast SSID", ly: "L2", v: "有効", r: "ビーコンに SSID を入れて知らせる。隠しても、PC のプローブ要求などから名前は分かるので、守りにはならない。" }] },
            { id: "ap-bssid", l: "BSSID", ly: "L2", v: "00:00:5E:00:53:A0", r: "この AP の電波の MAC アドレス。PC から AP へのフレームの宛先1に入る。" },
            {
              id: "ap-channel", l: "周波数チャネル", ly: "L2", v: "5GHz帯 36ch（5180MHz）、幅 20MHz",
              r: "隣の AP と重ならないチャネルを WLC が選ぶ。5GHz帯は 2.4GHz帯より重ならないチャネルが多い。",
              c: [
                { id: "ap-5g", l: "5GHz帯", ly: "L2", r: "電子レンジなどの干渉が少ない。そのぶん壁で弱まりやすい。" },
                { id: "ap-dfs", l: "DFS", ly: "L2", r: "52〜144ch を使うときは、レーダーを見つけたらチャネルを移る。36ch は対象外。" },
                { id: "ap-24g", l: "2.4GHz帯", ly: "L2", r: "重ならないチャネルが 1・6・11 などわずかで混みやすい。古い端末向けに残すことが多い。" },
                { id: "ap-width", l: "チャネル幅", ly: "L2", v: "20MHz", r: "幅を広げると速くなるが、使えるチャネルの数が減る。AP の多い事務所では狭くする。", rel: ["ap-bond"] },
                { id: "ap-bond", l: "チャネルボンディング", ly: "L2", v: "例：36ch＋40ch で 40MHz", r: "隣り合うチャネルをつなげて速くする方法。この事務所は AP が多いので使わず、20MHz のままにしている。" },
                { id: "ap-6g", l: "6GHz帯", ly: "L2", r: "この AP と PC は Wi-Fi 6 なので使わない。使うには Wi-Fi 6E 以降の対応が要り、WPA3 と PMF が必須になる。" },
              ],
            },
          ],
        },
        {
          id: "ap-mgmt", l: "管理フレーム", ly: "L2",
          r: "見つける・つなぐ・切るための 802.11 のフレーム。ビーコン・プローブ・認証・アソシエーションはすべてこれ。",
          c: [
            {
              id: "ap-beacon", l: "ビーコン", ly: "L2", v: "約 100TU（102.4ms）ごと",
              r: "SSID・チャネル・速さ・RSN（WPA3-Enterprise、PMF 必須）を知らせ続ける。",
              c: [{ id: "ap-rsn", l: "AKM", ly: "L2", v: "802.1X（WPA3-Enterprise）", r: "ビーコンの RSN の欄で「鍵は 802.1X の認証で決める」と知らせる。PSK や SAE ではない。802.11r に対応した端末向けに FT-802.1X も並べる。" }],
            },
            { id: "ap-probe", l: "プローブ", ly: "L2", r: "PC のプローブ要求に、ビーコンと同じような中身のプローブ応答を返す。" },
            {
              id: "ap-open", l: "802.11 の認証", t: false, ly: "L2",
              d: "アソシエーションの前に行う 802.11 の手続き。802.1X を使う WPA2／WPA3-Enterprise では中身を確かめない Open System 認証で、本当の認証はあとの 802.1X で行う。",
              s: [IEEE11],
              r: "PC の Authentication 要求に、AP（WLC）が成功を返すだけ。本当の認証はアソシエーションのあと。",
            },
            {
              id: "ap-assoc", l: "アソシエーション", ly: "L2",
              r: "PC が SSID と使う暗号（AES-CCMP、PMF）を申し込み、受け入れられると AID（端末の番号）をもらう。",
              c: [{ id: "ap-pmf", l: "PMF", ly: "L2", r: "WPA3 では必須。偽の切断（deauthentication）で PC を追い出す攻撃を防ぐ。" }],
            },
          ],
        },
        {
          id: "ap-port", l: "制御されたポート", t: false, ly: "L2",
          d: "802.1X で、認証が済むまで EAPOL 以外のフレームを通さない論理的な出入口。認証が済むと開き、ふつうのデータを通す。",
          s: [IEEE1X],
          r: "アソシエーションしただけの PC からは、EAPOL しか受け付けない。",
        },
        {
          id: "ap-ccmp", l: "AES-CCMP", ly: "L2",
          r: "4ウェイハンドシェイクで決まった TK で、PC とのデータフレームを暗号化し、改ざんを見つける MIC を付ける。",
          c: [{ id: "ap-aes", l: "AES", ly: "L2", v: "鍵 128 ビット", r: "CCMP の中で使う共通鍵暗号。WPA3-Enterprise でも、ふつうは WPA2 と同じ AES-CCMP を使う。" }, { id: "ap-gcmp", l: "GCMP", ly: "L2", v: "GCMP-256", r: "WPA3-Enterprise の 192 ビットモードで使う、より強い暗号。今回の例は CCMP-128 で、192 ビットモードは使わない。" }, { id: "ap-mic", l: "MIC", full: "MIC（メッセージ完全性コード）", t: false, ly: "L2", v: "8バイト（CCMP-128）", d: "Message Integrity Code。フレームが途中で書き換えられていないかを確かめるための値。鍵を持つ者しか正しく計算できない。", s: [IEEE11], r: "暗号化したフレームの後ろに付け、受け手が計算し直して一致を確かめる。" }],
        },
        {
          id: "ap-flex", l: "FlexConnect", ly: "L2", tc: ["ccna"],
          r: "制御（CAPWAP）だけを WAN 越しに本社の WLC へ送り、PC のデータは AP の有線のポートから事務所の LAN に出す。",
          rel: ["wlc-capwap"],
          c: [
            { id: "ap-trunk", l: "トランクにつなぐAP", ly: "L2", v: "ネイティブ VLAN 10（管理）、VLAN 20（社員）", r: "AP の管理用の VLAN と、PC のデータを流す VLAN を1本のケーブルで運ぶ。" },
          ],
        },
      ],
    },

    /* ---------------- 事務所の有線LAN ---------------- */
    {
      id: "poesw", l: "PoEスイッチ", full: "PoE 対応の L2 スイッチ", zone: "olan", col: 0, row: 1, icon: "network", t: "L2 スイッチ",
      r: "AP にケーブル1本で電気とデータを送る。AP からの VLAN 10 と 20 を L3 スイッチへ運ぶ。",
      c: [
        { id: "sw-poe", l: "PoE", ly: "L2", v: "IEEE 802.3at（最大 30W）", r: "天井の AP には電源のコンセントがいらない。" },
        { id: "sw-vlan", l: "VLAN", ly: "L2", v: "VLAN 10＝AP の管理、VLAN 20＝社員", r: "AP の管理の通信と社員のデータを、別のネットワークとして分ける。", c: [{ id: "sw-trunkport", l: "トランクポート", ly: "L2", r: "AP と L3 スイッチにつなぐポート。IEEE 802.1Q のタグで VLAN を見分ける。", c: [{ id: "sw-dot1q", l: "IEEE 802.1Q", ly: "L2", v: "タグ VLAN 20", r: "PC のフレームには VLAN 20 のタグが付く。" }, { id: "sw-native", l: "ネイティブVLAN", ly: "L2", v: "VLAN 10", r: "AP 自身の管理の通信はタグなしで流す。" }] }] },
      ],
    },
    {
      id: "l3", l: "L3スイッチ", zone: "olan", col: 1, row: 1, icon: "router",
      r: "事務所の VLAN どうしと、WAN の入口をつなぐ。PC のデフォルトゲートウェイで、DHCP の中継もする。",
      c: [
        { id: "l3-svi", l: "SVI", ly: "L3", v: "VLAN 10＝10.20.10.1、VLAN 20＝10.20.20.1", r: "VLAN ごとのゲートウェイのアドレス。PC は 10.20.20.1 を使う。" },
        {
          id: "l3-relay", l: "DHCP リレーエージェント", ly: "L3", ip: 4,
          r: "PC のブロードキャストを受け取り、本社の DHCP サーバー 10.1.20.20 へユニキャストで送り直す。",
          rel: ["dhcp-scope"],
          c: [
            { id: "l3-helper", l: "ip helper-address", ly: "L3", v: "ip helper-address 10.1.20.20", r: "VLAN 20 の SVI に入れる設定。ブロードキャストの転送先を決める。" },
            { id: "l3-giaddr", l: "giaddr", ly: "L3", v: "10.20.20.1", r: "サーバーはこの値を見て、VLAN 20 の範囲からアドレスを選ぶ。" },
          ],
        },
        { id: "l3-relay6", l: "DHCPv6 リレー", ly: "L3", ip: 6, v: "宛先 2001:db8:1:20::20", r: "PC の DHCPv6 のメッセージを Relay-Forward に包んで本社の DHCPv6 サーバーへ送る。" },
      ],
    },
    {
      id: "wanrt", l: "WANルーター", full: "事務所の WAN ルーター", zone: "olan", col: 2, row: 1, icon: "router", t: false,
      d: "拠点の LAN と、通信事業者の WAN（閉域網など）をつなぐルーター。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類10", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "事務所から本社へのパケットを、通信事業者の閉域網に送り出す。",
      c: [
        { id: "wan-ipvpn", l: "IP-VPN", ly: "L3", r: "インターネットを通らない事業者の閉じた網で、那覇と東京の社内ネットワークをつなぐ。", c: [{ id: "wan-mpls", l: "MPLS", ly: "L3", tc: ["ccna"], r: "事業者の網の中では、ラベルを付けて契約者ごとに分けて運ぶ。" }] },
      ],
    },

    /* ---------------- 本社 ---------------- */
    {
      id: "hqrt", l: "本社ルーター", full: "本社の WAN ルーター（コアスイッチ）", zone: "hq", col: 0, row: 1, icon: "router", t: false,
      d: "本社の LAN と WAN の入口。拠点から届いたパケットを、本社の中のサーバーへ送る。",
      s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類10", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
      r: "那覇からの CAPWAP・DHCP の中継を受け、本社の WLC やサーバーへ渡す。",
      c: [
        { id: "hq-rtable", l: "ルーティングテーブル", ly: "L3", v: "10.20.0.0/16 → 那覇（IP-VPN）", r: "那覇の事務所宛ての返事は IP-VPN へ送る。" },
      ],
    },
    {
      id: "wlc", l: "WLC", full: "無線 LAN コントローラー", zone: "hq", col: 1, row: 1, icon: "server-cog", t: "無線LANコントローラー",
      v: "10.1.10.5",
      r: "全国の AP をまとめて管理する。SSID・チャネルの設定を配り、端末の認証では RADIUS サーバーに問い合わせる。",
      c: [
        {
          id: "wlc-capwap", l: "CAPWAP", ly: "L4",
          r: "AP と WLC の間のトンネル。AP は起動すると WLC を見つけて参加し、設定をもらう。",
          c: [
            { id: "wlc-ports", l: "UDP 5246 と 5247", ly: "L4", r: "ここでは制御の 5246 だけが WAN を通る。データ（5247）は FlexConnect のローカルスイッチングなので使わない。" },
            { id: "wlc-dtls", l: "DTLS", ly: "L4", r: "AP と WLC の制御のメッセージ（UDP 5246）を暗号化する。WAN を通っても SSID の設定などを読まれない。" },
            { id: "wlc-split", l: "スプリットMAC", ly: "L2", r: "ビーコンや ACK など急ぐ仕事は AP、認証や設定の管理は WLC が受け持つ。" },
            { id: "wlc-profile", l: "WLAN プロファイル", ly: "L2", v: "SSID CORP-WIFI、WPA3、AKM 802.1X", r: "AP に配る SSID とセキュリティの設定。" },
            {
              id: "wlc-states", l: "CAPWAPの状態", ly: "L4",
              r: "AP は WLC を見つけ、DTLS で制御を暗号化し、参加して設定をもらってから電波を出す。",
              c: [{ id: "wlc-opt43", l: "DHCP オプション 43", ly: "L7", v: "10.1.10.5", r: "AP が自分のアドレスをもらうとき、DHCP で WLC のアドレスも教わる。" }],
            },
          ],
        },
        {
          id: "wlc-auth", l: "オーセンティケータ", ly: "L2",
          r: "PC と RADIUS サーバーの間に立つ役。EAPOL で届いた EAP を RADIUS に入れ替えて中継する。",
          rel: ["pc-supp", "rad-eap"],
          c: [
            { id: "wlc-nas", l: "NAS", full: "NAS（RADIUS クライアント）", ly: "L7", tc: ["ccna", "sc"], v: "10.1.10.5", r: "RADIUS から見たクライアント。RADIUS サーバーとは共有の秘密（シークレット）を決めておく。" },
            {
              id: "wlc-secret", l: "共有シークレット", t: false, ly: "L7", v: "WLC と RADIUS に同じ文字列を設定",
              d: "RADIUS クライアント（NAS）と RADIUS サーバーが前もって決めておく秘密の文字列。応答の Authenticator の計算や、パスワード・鍵の属性の暗号化に使い、ネットワークには流さない。",
              s: [RFC(2865, "RADIUS"), RFC(2548, "Microsoft の RADIUS 属性")],
              r: "RADIUS サーバーは、知らない NAS や秘密の違う NAS からの問い合わせには答えない。",
            },
            {
              id: "wlc-msk", l: "MSK", t: false, ly: "L2", v: "64 バイト",
              d: "Master Session Key。EAP の認証が成功したとき、端末と認証サーバーの両方で作られる鍵の材料。認証サーバーから NAS に渡され、下の層の鍵の元になる。",
              s: [RFC(3748, "EAP"), RFC(5216, "EAP-TLS")],
              r: "EAP-TLS の結果から PC と RADIUS がそれぞれ計算し、RADIUS は MS-MPPE の属性に入れて WLC に渡す。",
              rel: ["wlc-pmk", "rad-mppe"],
            },
            { id: "wlc-pmk", l: "PMK", ly: "L2", r: "Access-Accept で受け取った MSK の先頭 256 ビット。これを元に PC と 4ウェイハンドシェイクを行う（802.11r で接続したときは MSK から PMK-R0 を作る）。", rel: ["wlc-msk"] },
            { id: "wlc-rrm", l: "RRM", ly: "L2", r: "那覇の AP どうしの電波を見て、チャネルと送信の強さを自動で決める。" },
            { id: "wlc-override", l: "AAA Override", ly: "L2", r: "RADIUS が返した VLAN 20 で、PC を入れる VLAN を決める。" },
          ],
        },
      ],
    },

    /* ---------------- 本社のサーバールーム ---------------- */
    {
      id: "radius", l: "RADIUS", full: "RADIUS サーバー（認証サーバー）", zone: "srv", col: 0, row: 1, icon: "shield-lock", t: "RADIUS",
      v: "10.1.20.10",
      r: "本当に確かめる役。PC の証明書を社内 CA で確かめ、許可したら鍵の材料と VLAN を WLC に返す。",
      c: [
        {
          id: "rad-msg", l: "RADIUS のメッセージ", ly: "L7",
          r: "Access-Request（問い合わせ）に、Access-Challenge（続きを聞く）か Access-Accept／Reject（結果）で答える。",
          c: [
            {
              id: "rad-port", l: "RADIUS のポート", t: false, ly: "L4", v: "UDP 1812（認証）・1813（アカウンティング）",
              d: "RADIUS が使う UDP のポート番号。認証と認可は 1812 番、アカウンティングは 1813 番。古い機器は 1645・1646 を使うこともある。",
              s: [RFC(2865, "RADIUS"), RFC(2866, "RADIUS アカウンティング")],
              r: "WLC から 10.1.20.10 の UDP 1812 番へ送る。",
              c: [{ id: "hdr-radius", hdr: "radius" }, { id: "hdr-udp", hdr: "udp" }, { id: "hdr-ip4", hdr: "ip4" }],
            },
            {
              id: "rad-attr", l: "RADIUS の属性", ly: "L7",
              r: "EAP のメッセージそのもの、鍵の材料、VLAN などを Type・Length・Value の形で入れる。",
              c: [
                { id: "rad-eapmsg", l: "EAP-Message", t: false, ly: "L7", v: "属性 79", d: "RADIUS のパケットに EAP のメッセージをそのまま入れて運ぶための属性。使うときは Message-Authenticator も必ず付ける。", s: [RFC(3579, "RADIUS で EAP を運ぶ")], r: "PC の EAP をこの属性に入れて、WLC と RADIUS の間を往復させる。" },
                { id: "rad-ma", l: "Message-Authenticator", ly: "L7", v: "属性 80", r: "パケットが書き換えられていないことと、正しい NAS から来たことを確かめる。" },
                { id: "rad-mppe", l: "MS-MPPE-Recv-Key／Send-Key", t: false, ly: "L7", d: "Microsoft の RADIUS の属性で、認証で生まれた鍵の材料を NAS に渡すためのもの。共有の秘密で暗号化して入れる。", s: [RFC(2548, "Microsoft の RADIUS 属性"), RFC(3580, "802.1X と RADIUS")], r: "EAP-TLS で生まれた MSK を、Access-Accept でこれに入れて WLC に渡す。" },
                {
                  id: "rad-station", l: "Called-Station-Id と Calling-Station-Id", t: false, ly: "L7", v: "00-00-5E-00-53-A0:CORP-WIFI と 00-00-5E-00-53-21",
                  d: "RADIUS の属性 30 と 31。802.1X では、Called-Station-Id に AP の MAC アドレス（無線では後ろに「:SSID」）、Calling-Station-Id に端末の MAC アドレスを入れる。",
                  s: [RFC(2865, "RADIUS"), RFC(3580, "802.1X と RADIUS")],
                  r: "どの AP・どの SSID に、どの PC がつなごうとしているかを RADIUS に伝える。記録や、SSID ごとの許可に使う。",
                },
                {
                  id: "rad-tunnel", l: "Tunnel-Type と Tunnel-Medium-Type", t: false, ly: "L7", v: "Tunnel-Type＝13（VLAN）、Tunnel-Medium-Type＝6（802）",
                  d: "RADIUS の属性 64 と 65。802.1X で VLAN を割り当てるときは、Tunnel-Private-Group-ID（VLAN の番号）と一緒にこの2つを返す。",
                  s: [RFC(3580, "802.1X と RADIUS")],
                  r: "Access-Accept に「これは VLAN の指定」と示す値を入れ、VLAN 20 の指示を WLC に正しく読ませる。",
                  rel: ["rad-vlan"],
                },
                { id: "rad-vlan", l: "動的 VLAN", ly: "L7", v: "Tunnel-Private-Group-ID＝20", r: "社員の証明書なので、社員用の VLAN 20 に入れるよう WLC に指示する。" },
              ],
            },
          ],
        },
        {
          id: "rad-eap", l: "EAP-TLS", full: "EAP-TLS（サーバー側）", ly: "TLS",
          r: "PC と TLS のハンドシェイクを行い、自分のサーバー証明書を示し、PC のクライアント証明書を確かめる。",
          rel: ["pc-eaptls"],
          c: [
            { id: "rad-ca", l: "認証局", full: "社内の認証局（CA）", ly: "TLS", r: "社員の証明書と RADIUS の証明書を発行した社内の CA。この CA の署名で両方を確かめる。", c: [{ id: "rad-pki", l: "PKI", ly: "TLS", r: "社内 CA が証明書を発行し、失効も管理する仕組み全体。退職や紛失のときは失効させる。" }] },
            { id: "rad-crl", l: "CRL と OCSP", ly: "TLS", r: "退職者や紛失した PC の証明書が失効していないかを確かめる。" },
          ],
        },
        {
          id: "rad-aaa", l: "AAA", ly: "L7",
          r: "RADIUS サーバーは認証・認可・アカウンティングの3つを受け持つ。",
          c: [
            { id: "rad-authz", l: "認可", ly: "L7", r: "社員の証明書なら VLAN 20、来客なら別の VLAN、と入れる先を決める。" },
            { id: "rad-acct", l: "Accounting-Request", ly: "L7", r: "PC が接続したら WLC が送る記録（Start）。だれがいつどの AP につないだかが残る。" },
          ],
        },
        {
          id: "rad-dir", l: "ディレクトリサービス", ly: "L7",
          r: "証明書の名前 taro が、いまも有効な社員のアカウントかを、社内のディレクトリで確かめる。",
          c: [
            { id: "rad-ad", l: "Active Directory", ly: "L7", r: "社員とグループの情報をまとめた台帳。所属グループで VLAN を変えることもできる。" },
            { id: "rad-ldap", l: "LDAP", ly: "L7", r: "RADIUS サーバーがディレクトリに問い合わせるプロトコル。" },
          ],
        },
      ],
    },
    {
      id: "dhcp", l: "DHCP", full: "DHCP サーバー", zone: "srv", col: 1, row: 1, icon: "server", t: false,
      v4: "10.1.20.20", v6: "2001:db8:1:20::20",
      d: "端末に IP アドレスやデフォルトゲートウェイ、DNS サーバーなどの設定を貸し出すサーバー。",
      s: [RFC(2131, "DHCP")],
      r: "全国の拠点の分のアドレスをまとめて配る。那覇の PC にはリレーを通して答える。",
      c: [
        {
          id: "dhcp-scope", l: "スコープ", t: false, ly: "L7", ip: 4, v: "10.20.20.100〜199（那覇 VLAN 20）",
          d: "DHCP サーバーが、1つのサブネットに配るアドレスの範囲と、ゲートウェイなどの設定のまとまり。",
          s: [RFC(2131, "DHCP")],
          r: "リレーの giaddr 10.20.20.1 を見て、那覇の VLAN 20 のスコープから 10.20.20.101 を選ぶ。",
          c: [{ id: "dhcp-opt", l: "DHCP オプション", ly: "L7", v: "3＝10.20.20.1（ルーター）、6＝DNS", r: "アドレスと一緒に、ゲートウェイや DNS サーバーのアドレスを配る。" }],
        },
        { id: "dhcp-v6", l: "DHCPv6", full: "DHCPv6 サーバー", ly: "L7", ip: 6, v: "2001:db8:20:20::/64", r: "Relay-Reply に包んで、那覇の PC 向けのアドレスを返す。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く）。pc と ap の間は電波 */
  links: [
    ["pc", "ap"], ["ap", "poesw"], ["poesw", "l3"], ["l3", "wanrt"], ["wanrt", "hqrt"],
    ["hqrt", "wlc"], ["hqrt", "radius"], ["hqrt", "dhcp"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "AP の電源を入れる。PoE で電気をもらい、CAPWAP で東京の WLC に参加して、SSID CORP-WIFI とチャネル 36 の設定をもらう。", path: ["ap", "poesw", "l3", "wanrt", "hqrt", "wlc"], pk: [
      { seg: ["ap", "l3"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:A1", sip: "10.20.10.11", dip: "10.1.10.5", ttl: "64", sport: "50500", dport: "5246", VLAN: "なし（ネイティブ VLAN 10）", CAPWAP: "制御（DTLS で暗号化）" },
      { seg: ["l3", "wanrt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", sip: "10.20.10.11", dip: "10.1.10.5", ttl: "63", sport: "50500", dport: "5246", VLAN: "なし", CAPWAP: "制御（DTLS で暗号化）", note: "L3 スイッチが VLAN 10 から WAN 側へルーティングする。MAC が付け替わり TTL が1減る。" },
      { seg: ["hqrt", "wlc"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:05", sip: "10.20.10.11", dip: "10.1.10.5", ttl: "61", sport: "50500", dport: "5246", VLAN: "なし", CAPWAP: "制御（DTLS で暗号化）", note: "IP-VPN を通って本社へ。事業者の網の中ではラベルで運ばれ、出口で元のパケットに戻る。TTL は通ったルーターの数だけ減る。" },
    ], on: ["sw-poe", "ap-flex", "ap-trunk", "wlc-capwap", "wlc-ports", "wlc-profile", "wlc-states", "wlc-opt43", "sw-native", "wlc-rrm", "wlc-dtls"] },
    { t: "AP がビーコンを約 100TU ごとに送る。SSID・BSSID・AKM 802.1X（WPA3-Enterprise）・PMF 必須を知らせる。", path: ["ap", "pc"], on: ["ap-beacon", "ap-ssid", "ap-bssid", "ap-rsn", "ap-channel", "pc-passive", "ap-bcast", "ap-width", "ap-bond"] },
    { t: "PC がチャネルを切り替えながら、プローブ要求で CORP-WIFI を探す。AP がプローブ応答を返す。", path: ["pc", "ap", "pc"], on: ["pc-scan", "pc-active", "ap-probe", "ap-5g", "pc-rssi", "pc-wifi6", "ap-6g", "ap-24g"] },
    { t: "送る前に、電波が空いているのを確かめ、DIFS とランダムなバックオフだけ待つ。受け取った AP はすぐ ACK を返す。", path: ["pc", "ap", "pc"], on: ["pc-csma", "pc-difs", "pc-wack", "pc-frame", "pc-fc", "pc-hidden", "pc-rts", "pc-nav", "pc-color"] },
    { t: "802.11 の認証（Open System）。中身は確かめず、成功が返るだけ。", path: ["pc", "ap", "pc"], on: ["ap-mgmt", "ap-open"] },
    { t: "アソシエーション要求で AES-CCMP と PMF を申し込み、応答で AID をもらう。ここでは EAPOL しか通れない。", path: ["pc", "ap", "pc"], on: ["ap-assoc", "ap-pmf", "ap-port", "ap-bss", "pc-wpa3", "pc-8021x", "ap-gcmp"] },
    { t: "PC が EAPOL-Start を送る。オーセンティケーター（WLC）が EAP-Request/Identity で「だれか」と聞く。", path: ["pc", "ap", "poesw", "l3", "wanrt", "hqrt", "wlc", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], on: ["pc-supp", "pc-eapol", "pc-eapstart", "wlc-auth", "pc-3roles", "pc-eap", "pc-eapcode"] },
    { t: "PC が EAP-Response/Identity を返す。WLC は EAP を RADIUS の Access-Request に入れ、UDP 1812 で RADIUS サーバーへ送る。", path: ["pc", "ap", "poesw", "l3", "wanrt", "hqrt", "wlc", "hqrt", "radius"], pk: [
      { seg: ["pc", "ap"], dmac: "00:00:5E:00:53:A0", smac: "00:00:5E:00:53:21", "フレーム": "802.11（まだ暗号化なし）", "タイプ": "0x888E（EAPOL）", EAP: "Response/Identity（taro@example.jp）" },
      { seg: ["wlc", "hqrt"], dmac: "00:00:5E:00:53:04", smac: "00:00:5E:00:53:50", sip: "10.1.10.5", dip: "10.1.20.10", ttl: "64", sport: "50010", dport: "1812", "フレーム": "Ethernet II", RADIUS: "Access-Request（EAP-Message・Message-Authenticator 入り）", note: "WLC が EAP を取り出し、RADIUS の Access-Request に入れ直す。IP も UDP も新しい。" },
      { seg: ["hqrt", "radius"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:05", sip: "10.1.10.5", dip: "10.1.20.10", ttl: "63", sport: "50010", dport: "1812", "フレーム": "Ethernet II", RADIUS: "Access-Request（EAP-Message・Message-Authenticator 入り）", note: "本社ルーターがサーバーのセグメントへルーティングする。" },
    ], on: ["pc-identity", "wlc-nas", "rad-msg", "rad-port", "rad-eapmsg", "rad-ma", "rad-station", "wlc-secret"] },
    { t: "RADIUS が Access-Challenge で EAP-TLS の開始を返し、PC が ClientHello を送る。", path: ["radius", "hqrt", "wlc", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], on: ["pc-eaptls", "rad-eap", "rad-attr"] },
    { t: "RADIUS がサーバー証明書を送る。PC は社内 CA の証明書で署名をたどり、radius.example.jp の本物か確かめる。", path: ["radius", "hqrt", "wlc", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], on: ["pc-servercert", "rad-ca", "pc-rootcert", "pc-mitm"] },
    { t: "PC がクライアント証明書と、秘密鍵で作った署名を送る。RADIUS は社内 CA の署名と失効を確かめる。", path: ["pc", "ap", "poesw", "l3", "wanrt", "hqrt", "wlc", "hqrt", "radius"], on: ["pc-clientcert", "rad-ca", "rad-crl", "pc-x509", "pc-privkey", "pc-sig", "rad-pki", "rad-dir", "rad-ad", "rad-ldap"] },
    { t: "RADIUS が Access-Accept を返す。EAP-Success、鍵の材料（MS-MPPE の鍵）、VLAN 20 を入れる。WLC は PMK を得て、PC を VLAN 20 に入れる。", path: ["radius", "hqrt", "wlc"], pk: [
      { seg: ["radius", "hqrt"], dmac: "00:00:5E:00:53:05", smac: "00:00:5E:00:53:60", sip: "10.1.20.10", dip: "10.1.10.5", ttl: "64", sport: "1812", dport: "50010", RADIUS: "Access-Accept", "属性": "EAP-Message（Success）・MS-MPPE の鍵・Tunnel-Private-Group-ID＝20" },
      { seg: ["hqrt", "wlc"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:04", sip: "10.1.20.10", dip: "10.1.10.5", ttl: "63", sport: "1812", dport: "50010", RADIUS: "Access-Accept", "属性": "EAP-Message（Success）・MS-MPPE の鍵・Tunnel-Private-Group-ID＝20", note: "鍵の材料は共有シークレットで暗号化して運ぶ。WLC はここから PMK を取り出し、VLAN 20 を当てる。" },
    ], on: ["rad-mppe", "rad-vlan", "wlc-pmk", "wlc-override", "rad-aaa", "rad-authz", "wlc-msk", "rad-tunnel"] },
    { t: "WLC が EAP-Success を PC へ送る。PC も EAP-TLS の結果から同じ PMK を自分で計算する（PMK はネットに流れない）。", path: ["wlc", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], on: ["wlc-pmk", "pc-eaptls", "wlc-msk"] },
    { t: "4ウェイハンドシェイク①②。ANonce を受け取った PC が SNonce を作って PTK を計算し、MIC を付けて SNonce を返す。", path: ["wlc", "hqrt", "wanrt", "l3", "poesw", "ap", "pc", "ap", "poesw", "l3", "wanrt", "hqrt", "wlc"], on: ["pc-4way", "pc-anonce", "pc-ptk"] },
    { t: "4ウェイハンドシェイク③④。GTK を暗号化して渡し、PC が確認を返す。TK が AP に入り、制御されたポートが開く。", path: ["wlc", "hqrt", "wanrt", "l3", "poesw", "ap", "pc", "ap"], on: ["pc-4way", "pc-gtk", "ap-port", "ap-ccmp"] },
    { t: "ここから PC と AP の間のデータは AES-CCMP で暗号化し、MIC で改ざんを見つける。管理フレームも PMF で守る。", path: ["pc", "ap"], on: ["ap-ccmp", "ap-mic", "ap-pmf", "ap-aes"] },
    { t: "WLC が RADIUS に Accounting-Request（Start）を UDP 1813 で送り、接続の記録を残す。", path: ["wlc", "hqrt", "radius"], on: ["rad-acct", "rad-port"] },
    { ip: 4, t: "PC が DHCPDISCOVER をブロードキャストで送る。AP は VLAN 20 のタグを付けて有線に出し、L3 スイッチまで届く。", path: ["pc", "ap", "poesw", "l3"], pk: [
      { seg: ["pc", "ap"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", BSSID: "00:00:5E:00:53:A0", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "フレーム": "802.11（CCMP で暗号化）", VLAN: "なし（無線）" },
      { seg: ["ap", "l3"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", "フレーム": "Ethernet II", VLAN: "20（タグ付き）", note: "AP が暗号を解いて 802.11 のフレームを Ethernet に作り直し、VLAN 20 のタグを付けて有線に出す。PoE スイッチはタグを見て運ぶだけ。" },
    ], on: ["pc-dhcp", "ap-trunk", "sw-vlan", "sw-trunkport", "sw-dot1q", "pc-dora", "pc-discover", "pc-dhcpport"] },
    { ip: 4, t: "L3 スイッチ（リレーエージェント）が giaddr 10.20.20.1 を書き、本社の DHCP サーバーへユニキャストで送り直す。", path: ["l3", "wanrt", "hqrt", "dhcp"], pk: [
      { seg: ["pc", "l3"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "64", sport: "68", dport: "67", VLAN: "20（タグ付き）", giaddr: "0.0.0.0" },
      { seg: ["l3", "wanrt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", sip: "10.20.20.1", dip: "10.1.20.20", ttl: "64", sport: "67", dport: "67", VLAN: "なし", giaddr: "10.20.20.1", note: "リレーエージェントがブロードキャストを受け止め、自分のアドレスから DHCP サーバー宛てのユニキャストで送り直す。giaddr で那覇の VLAN 20 からだと分かる。" },
      { seg: ["hqrt", "dhcp"], dmac: "00:00:5E:00:53:70", smac: "00:00:5E:00:53:05", sip: "10.20.20.1", dip: "10.1.20.20", ttl: "61", sport: "67", dport: "67", VLAN: "なし", giaddr: "10.20.20.1", note: "IP-VPN を通るあいだに、通ったルーターの数だけ TTL が減る。" },
    ], on: ["l3-relay", "l3-helper", "l3-giaddr", "l3-svi", "wan-ipvpn", "wan-mpls"] },
    { ip: 4, t: "DHCP サーバーが那覇の VLAN 20 のスコープから 10.20.20.101 を選び、OFFER をリレーへ返す。リレーが PC へ渡す。", path: ["dhcp", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], on: ["dhcp-scope", "dhcp-opt", "hq-rtable", "pc-offer"] },
    { ip: 4, t: "REQUEST と ACK も同じ道を往復し、アドレス・ゲートウェイ・DNS が決まる。", path: ["pc", "ap", "poesw", "l3", "wanrt", "hqrt", "dhcp", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], on: ["pc-addr", "pc-gw", "pc-request", "pc-dhcpack", "pc-lease"] },
    { ip: 6, t: "L3 スイッチの RA に M フラグが立っている。PC は DHCPv6 の Solicit をマルチキャストで送る。", path: ["l3", "poesw", "ap", "pc", "ap", "poesw", "l3"], on: ["pc-v6", "pc-mflag"] },
    { ip: 6, t: "L3 スイッチが Relay-Forward に包んで本社の DHCPv6 サーバーへ送り、Relay-Reply で 2001:db8:20:20::101 が返る。", path: ["l3", "wanrt", "hqrt", "dhcp", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], pk: [
      { seg: ["pc", "l3"], dmac: "33:33:00:01:00:02", smac: "00:00:5E:00:53:21", sip: "fe80::21", dip: "ff02::1:2", ttl: "1", sport: "546", dport: "547", DHCPv6: "Solicit", VLAN: "20（タグ付き）" },
      { seg: ["l3", "wanrt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:01", sip: "2001:db8:20:20::1", dip: "2001:db8:1:20::20", ttl: "64", sport: "547", dport: "547", DHCPv6: "Relay-Forward（中に Solicit）", VLAN: "なし", note: "リンクローカルのマルチキャストはルーターを越えないので、リレーが Relay-Forward に包み、DHCPv6 サーバー宛てのユニキャストで送り直す。" },
      { seg: ["hqrt", "dhcp"], dmac: "00:00:5E:00:53:70", smac: "00:00:5E:00:53:05", sip: "2001:db8:20:20::1", dip: "2001:db8:1:20::20", ttl: "61", sport: "547", dport: "547", DHCPv6: "Relay-Forward（中に Solicit）", VLAN: "なし" },
      { seg: ["l3", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: "fe80::1", dip: "fe80::21", ttl: "64", sport: "547", dport: "546", DHCPv6: "Advertise（2001:db8:20:20::101）", VLAN: "20（タグ付き）", note: "Relay-Reply を受けたリレーが中身を取り出し、PC のリンクローカルアドレスへ返す。" },
    ], on: ["l3-relay6", "dhcp-v6", "pc-addr6", "wan-ipvpn"] },
    { ip: 4, t: "PC がゲートウェイ 10.20.20.1 の MAC アドレスを ARP で調べる。これで社内のシステムを使える。", path: ["pc", "ap", "poesw", "l3", "poesw", "ap", "pc"], on: ["pc-garp", "pc-gw", "pc-gtk"] },
    { t: "Web 会議を始める。AP は OFDMA と MU-MIMO で近くの複数の PC へ同時に送り、WMM で音声のフレームを先に送る。", path: ["pc", "ap", "pc"], on: ["pc-wifi6", "pc-ofdma", "pc-mumimo", "pc-wmm", "pc-twt", "pc-color"] },
    { t: "会議室へ歩くと電波が弱くなる。802.11k のネイバーレポートで隣の AP を知り、802.11v の BSS Transition で移る先を勧められる。", path: ["pc", "ap", "pc"], on: ["pc-roam", "pc-11k", "pc-11v", "pc-rssi", "pc-ess"] },
    { t: "802.11r で、WLC が用意した PMK-R1 から隣の AP との鍵を作り、東京の RADIUS とやり直さずに移る。", path: ["pc", "ap"], on: ["pc-11r", "pc-pmkr", "wlc-pmk"] },
  ],
  faults: [
    {
      id: "secret-mismatch", l: "WLC と RADIUS の共有シークレットが違う",
      after: 7, at: "wlc",
      steps: [
        { t: "WLC が Access-Request を送る。WLC に設定した共有シークレットが RADIUS 側と1文字違うので、Message-Authenticator の値が合わない。", path: ["wlc", "hqrt", "radius"], on: ["wlc-secret", "rad-ma", "rad-msg"] },
        { t: "RADIUS は正しい NAS からの要求と確かめられないので、返事をせずに黙って捨てる。WLC は何度か送り直し、やがてタイムアウトする。", path: ["wlc", "hqrt", "radius"], on: ["rad-ma", "wlc-nas", "rad-port"] },
        { t: "PC には EAP の続きが来ず、しばらく「接続中」のあと「このネットワークに接続できません」と出る。同じ WLC を使うほかの社員も全員つながらない。", path: ["pc"], on: ["pc-supp", "pc-eap"] },
      ],
      check: "RADIUS サーバーのログに、認証子が不正（共有シークレットの不一致）で捨てた記録があるかを見る。WLC の RADIUS の統計でタイムアウトばかり増えていれば、両方の共有シークレットを入れ直す。",
    },
    {
      id: "client-cert-expired", l: "PC のクライアント証明書が期限切れ",
      after: 10, at: "pc",
      steps: [
        { t: "PC がクライアント証明書と署名を送る。証明書の有効期限（notAfter）が先月で切れている。", path: ["pc", "ap", "poesw", "l3", "wanrt", "hqrt", "wlc", "hqrt", "radius"], on: ["pc-clientcert", "pc-x509", "rad-ca"] },
        { t: "RADIUS は署名は正しくても期限切れの証明書を受け付けず、Access-Reject に EAP-Failure を入れて返す。VLAN も鍵の材料も渡さない。", path: ["radius", "hqrt", "wlc"], on: ["rad-eap", "rad-authz", "pc-eapcode"] },
        { t: "WLC が EAP-Failure を PC に送り、接続を切る。制御されたポートは閉じたまま。PC には「このネットワークに接続できません」と出て、何度やり直しても同じ。", path: ["wlc", "hqrt", "wanrt", "l3", "poesw", "ap", "pc"], on: ["ap-port", "pc-eapcode"] },
      ],
      check: "RADIUS サーバーのログで拒否の理由（証明書の期限切れ）を見る。PC の証明書ストア（certmgr.msc）でクライアント証明書の有効期限を確かめ、社内 CA から取り直す。",
    },
    {
      id: "dhcp-pool-exhausted", l: "DHCP のスコープのアドレスが尽きる",
      after: 19, at: "dhcp",
      steps: [
        { t: "中継された DISCOVER が DHCP サーバーに届くが、那覇の VLAN 20 のスコープ（10.20.20.100〜199 の100個）は、私物のスマートフォンなども含めてリースで埋まっていて空きがない。", path: ["dhcp"], on: ["dhcp-scope", "pc-lease"] },
        { t: "サーバーは OFFER を返さない。PC は間隔をあけて DISCOVER を送り直すが、答えは来ない。", path: ["pc", "ap", "poesw", "l3", "wanrt", "hqrt", "dhcp"], on: ["pc-discover", "l3-relay", "pc-dora"] },
        { t: "PC は 169.254.x.x のアドレスを自分で付ける。Wi-Fi の表示は「接続済み」（認証は通っている）なのに「インターネットなし」で、社内のシステムも開けない。", path: ["pc"], on: ["pc-addr", "pc-gw"] },
      ],
      check: "PC の ipconfig で 169.254 で始まるアドレスなら DHCP の応答がない。DHCP サーバーでスコープの使用率を見て、尽きていればリース期間を短くするかスコープを広げる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    wlan: {
      title: "802.11 データフレーム（QoS データ、CCMP で暗号化）", src: [IEEE11],
      fields: [
        ["フレーム制御", 16, "種類・To DS／From DS・Retry・Protected などの印。下の図で中身を見る。"],
        ["Duration／ID", 16, "このやり取りが終わるまで電波を使う時間（µs）。ほかの端末はこの間送るのを控える（NAV）。"],
        ["アドレス1", 48, "受け取る機器（RA）。PC → AP なら AP の BSSID 00:00:5E:00:53:A0。"],
        ["アドレス2", 48, "送った機器（TA）。PC の 00:00:5E:00:53:21。"],
        ["アドレス3", 48, "本当の宛先（DA）。To DS のときは有線側の相手、例えばゲートウェイの MAC。"],
        ["シーケンス制御", 16, "フラグメント番号（4ビット）とシーケンス番号（12ビット）。再送された重複を見分ける。"],
        ["QoS制御", 16, "優先度（TID）など。WMM のフレームに付く。"],
        ["CCMPヘッダー", 64, "パケット番号（PN）と鍵の番号。PN で同じフレームの再送り込み（リプレイ）を見つける。"],
        ["フレーム本体", 0, "暗号化された中身（LLC/SNAP と IP パケット）。"],
        ["MIC", 64, "改ざんを見つける値（CCMP-128 は 8 バイト）。"],
        ["FCS", 32, "電波で壊れていないかを調べる CRC。壊れていれば ACK を返さない。"],
      ],
    },
    fc: {
      title: "802.11 のフレーム制御（2バイト）", src: [IEEE11],
      fields: [
        ["プロトコルバージョン", 2, "いまは 0。"],
        ["タイプ", 2, "0＝管理、1＝制御、2＝データ。"],
        ["サブタイプ", 4, "タイプの中の種類。管理ならビーコン 8・プローブ要求 4・アソシエーション要求 0・認証 11 など。"],
        ["To DS", 1, "端末から AP（有線側）へ向かうとき 1。"],
        ["From DS", 1, "AP から端末へ向かうとき 1。"],
        ["More Fragments", 1, "フラグメントの続きがあるとき 1。"],
        ["Retry", 1, "再送したフレームなら 1。ACK が来なかったときに立てる。"],
        ["Power Management", 1, "送ったあと省電力の状態に入るなら 1。"],
        ["More Data", 1, "AP にまだ端末宛てのデータがたまっているとき 1。"],
        ["Protected Frame", 1, "本体が暗号化してあれば 1。4ウェイハンドシェイクのあとは 1。"],
        ["+HTC／Order", 1, "HT 制御の欄が付くとき 1。"],
      ],
    },
    eapol: {
      title: "EAPOL フレーム（802.1X）", src: [IEEE1X],
      fields: [
        ["プロトコルバージョン", 8, "802.1X の版。"],
        ["パケットタイプ", 8, "0＝EAP パケット、1＝EAPOL-Start、2＝EAPOL-Logoff、3＝EAPOL-Key（4ウェイハンドシェイク）。"],
        ["本体の長さ", 16, "後ろに続く本体のバイト数。"],
        ["本体", 0, "EAP のメッセージ（Code・Identifier・Length・Type・データ）か、EAPOL-Key の中身（ANonce・MIC・暗号化した GTK など）。"],
      ],
    },
    radius: {
      title: "RADIUS パケット", src: [RFC(2865, "RADIUS"), RFC(3579, "RADIUS で EAP を運ぶ")],
      fields: [
        ["Code", 8, "1＝Access-Request、2＝Access-Accept、3＝Access-Reject、11＝Access-Challenge、4・5＝アカウンティング。"],
        ["Identifier", 8, "要求と応答を対応させる番号。"],
        ["Length", 16, "パケット全体のバイト数。"],
        ["Authenticator", 128, "要求では乱数、応答では共有の秘密を使って計算した値。応答が本物かを確かめる。"],
        ["属性", 0, "Type・Length・Value の並び。EAP-Message（79）、Message-Authenticator（80）、Tunnel-Private-Group-ID（81）など。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート番号", 16, "WLC が選んだ番号。"],
        ["宛先ポート番号", 16, "RADIUS の認証は 1812、アカウンティングは 1813。"],
        ["長さ", 16, "UDP ヘッダーとデータを合わせた長さ（バイト）。"],
        ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "WLC の 10.1.10.5。"], ["宛先IPアドレス", 32, "RADIUS サーバーの 10.1.20.10。"],
      ],
    },
  },
};
