/*
  シナリオ：那覇の新しい本社ビルで、コントローラーが SD-Access のファブリックをまとめて動かし、
  社員がどの階でつないでも同じ決まりで通信する

  書き方は web.mjs と同じ（id・l・full・t・tc・ly・r・d・s・v／v4／v6・ip・rel・c・hdr）。
  主役はコントローラーとファブリック：3つのプレーン・ノースバウンド／サウスバウンド・インテント・
  ファブリックの役割（エッジ・ボーダー・コントロールプレーンノード）・LISP の登録と問い合わせ・
  VXLAN-GPO で運ぶ SGT・VN（VRF）・エニーキャストゲートウェイ・階の移動・アシュアランス。
  VXLAN と BGP EVPN の細部は vxlan.mjs、NETCONF と Ansible の細部は netconf.mjs、VLAN と STP は campus.mjs に任せる。
  製品は一般名で書き、例として Cisco Catalyst Center と Cisco ISE を挙げる。
  例の値は説明用に予約されたもの（RFC 5737・RFC 3849 の 2001:db8::/32・RFC 7042 の MAC 00:00:5E:00:53:xx）と私設アドレスを使う。

  この例の値
    VN「社員」：LISP のインスタンス ID と L3 の VNI は 4099
      IP プール 社員-総務 10.10.10.0/24・2001:db8:88:10::/64、社員-設計 10.10.20.0/24・2001:db8:88:20::/64
      ゲートウェイはどのエッジでも .1・::1、MAC 00:00:5E:00:53:01（エニーキャストゲートウェイ）
    2階のノート PC 10.10.10.21・2001:db8:88:10::21・MAC :21（SGT 4 社員）
    10階の PC 10.10.20.31・2001:db8:88:20::31・MAC :31（SGT 4 社員）
    業務サーバー 10.20.0.10・2001:db8:88:200::10・MAC :60（SGT 10 業務サーバー）。ボーダーのサーバー側 :0C
    RLOC（Loopback0）：ボーダー 172.16.0.1・2階のエッジ 172.16.0.2・10階のエッジ 172.16.0.10・コントロールプレーンノード 172.16.0.100
    アンダーレイの MAC：2階のエッジ :02・10階のエッジ :1A・ボーダー :0B・CP ノード :64・中間ノード（2階向け :50・10階向け :51・CP 向け :52・ボーダー向け :53）
    共有サービス（ボーダーのこちら側 :0C）：コントローラー 10.99.0.10（MAC :70）・ISE 10.99.0.20・DHCP 10.99.0.30・運用担当の PC 10.99.1.5
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const CVD = { label: "Cisco「Software-Defined Access Solution Design Guide」（Cisco Validated Design）", href: "https://www.cisco.com/c/en/us/td/docs/solutions/CVD/Campus/cisco-sda-design-guide.html" };
const GPO = { label: "IETF「VXLAN Group Policy Option」（draft-smith-vxlan-group-policy-05）", href: "https://datatracker.ietf.org/doc/draft-smith-vxlan-group-policy/" };
const APIAUTH = { label: "Cisco DevNet「Catalyst Center API: Authentication」（X-Auth-Token）", href: "https://developer.cisco.com/docs/catalyst-center/authentication/" };
const SGACL = { label: "Cisco「Configure and Verify SGACL on Catalyst」（show cts role-based permissions・counters）", href: "https://www.cisco.com/c/en/us/support/docs/wireless/catalyst-9800-series-wireless-controllers/224722-configure-and-verify-sgacl-on-catalyst.html" };
const IEEE1X = { label: "IEEE 802.1 作業部会「802.1X - Port Based Network Access Control」", href: "https://www.ieee802.org/1/pages/802.1x-2004.html" };

export default {
  id: "sda",
  order: 88,
  title: "那覇の新しい本社ビルで、コントローラーが SD-Access のファブリックをまとめて動かし、社員がどの階でつないでも同じ決まりで通信する",
  lead: "コントローラー（例えば Cisco Catalyst Center）が IS-IS のアンダーレイとファブリックの役割を配り、2階の社員のノート PC が 802.1X で SGT をもらう。エッジノードが LISP で場所（EID と RLOC）を登録・問い合わせ、VXLAN-GPO で 10階の社員の PC と本社のサーバーへ運び、SGT の決まりで通すまで。ノート PC が 10階へ移っても同じ住所と決まりのまま通じ、コントローラーはテレメトリで様子を見張る。",
  /* 区間。全部が那覇の本社ビルの中 */
  zones: [
    { id: "f2", label: "2階の執務室（ファブリックのエッジ）", place: "naha", line: 0 },
    { id: "f10", label: "10階の執務室（ファブリックのエッジ）", place: "naha", line: 0 },
    { id: "core", label: "ビルの基幹（アンダーレイ）", place: "naha", line: 1 },
    { id: "svc", label: "サーバー室と運用室（共有サービス）", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の本社ビル1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "新しい本社ビルの SD-Access", lon: 127.68, lat: 26.21, lab: "below" },
    ],
    sources: [
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(9300, "LISP のデータプレーン"), RFC(9301, "LISP のコントロールプレーン"), RFC(8060, "LISP の汎用アドレス形式 LCAF"),
    RFC(7348, "VXLAN"), GPO, CVD, APIAUTH, SGACL, IEEE1X,
    RFC(7426, "SDN の層と用語"), RFC(6241, "NETCONF"), RFC(2865, "RADIUS"), RFC(1195, "IP のための IS-IS"),
    RFC(2131, "DHCP"), RFC(3046, "DHCP リレーエージェント情報オプション"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"),
    RFC(826, "ARP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(768, "UDP"),
  ],
  devices: [
    /* ---------------- 2階 ---------------- */
    {
      id: "pc2", l: "2階のノートPC", full: "2階の社員のノート PC（総務部）", zone: "f2", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "利用者が使う持ち運びのできるパソコン。OS が 802.1X・DHCP・SLAAC・ARP・近隣探索・HTTPS のクライアントになる。",
      s: [IEEE1X, RFC(2131, "DHCP")],
      r: "このシナリオの出発点。2階の机でつなぎ、10階の同僚の PC と本社の業務サーバーへ。あとで 10階の会議室へ持って行く。",
      c: [
        {
          id: "pc2-supp", l: "サプリカント", tc: ["ccna"], ly: "L2",
          r: "OS の 802.1X の部品。つないだら EAPOL でエッジノードに名乗り、社員の証明書で認証を受ける。",
          rel: ["e2-auth", "ise-radius"],
          c: [
            { id: "pc2-eapol", l: "EAPOL", ly: "L2", v: "宛先 01:80:C2:00:00:03", r: "EAP をイーサネットのフレームに入れて、PC とエッジノードの間だけで運ぶ。まだ IP アドレスはいらない。" },
            { id: "pc2-eaptls", l: "EAP-TLS", tc: ["ccna"], ly: "L2", r: "会社が配った PC の証明書と、認証サーバーの証明書で互いを確かめる。パスワードを流さない。" },
          ],
        },
        {
          id: "pc2-addr", l: "IPアドレス", t: "IP アドレス", tc: ["ccna"], ly: "L3", v4: "10.10.10.21", v6: "2001:db8:88:10::21",
          r: "どの階でつないでも変わらない住所。LISP ではこれが EID（誰か）になる。",
          rel: ["e2-eid"],
          c: [
            { id: "pc2-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4, r: "IPv4 の住所はサーバー室の DHCP サーバーからもらう。エッジノードがリレーして取り次ぐ。", rel: ["e2-relay"] },
            { id: "pc2-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "エッジノードの RA のプレフィックス 2001:db8:88:10::/64 から自分で住所を作る。" },
          ],
        },
        {
          id: "pc2-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.10.10.1", v6: "2001:db8:88:10::1",
          r: "宛先が別のサブネットならここへ渡す。どの階のエッジノードも同じアドレスと MAC を持つので、階を移っても設定を変えなくてよい。",
          rel: ["e2-agw"],
          c: [
            { id: "pc2-arp", l: "ARP", ly: "L2", ip: 4, v: "10.10.10.1 → 00:00:5E:00:53:01", r: "ゲートウェイの MAC を尋ねる。答えるのはつながっているエッジノード自身。" },
            { id: "pc2-nd", l: "近隣探索", ly: "L3", ip: 6, v: "2001:db8:88:10::1 → 00:00:5E:00:53:01", r: "IPv6 ではゲートウェイの MAC を近隣要請（NS）で尋ねる。" },
          ],
        },
        {
          id: "pc2-frame", l: "Ethernet II フレーム", ly: "L2",
          rel: ["pc2-mac"],
          r: "PC が出すのはふつうのフレーム。VXLAN もSGT も知らず、包むのはエッジノードの仕事。",
          c: [
            { id: "pc2-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 10.10.10.21。ファブリックの中では VXLAN の内側に入って運ばれる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc2-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:88:10::21。外側（アンダーレイ）は IPv4 のまま運ぶ。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "hdr-eth", hdr: "eth" },
          ],
        },
        { id: "pc2-mac", l: "MAC アドレス", tc: ["ccna"], ly: "L2", v: "00:00:5E:00:53:21", r: "エッジノードはこの MAC と IP を組で覚えて端末を見つけ、登録のきっかけにする。" },
        { id: "pc2-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "本社の業務サーバーの画面を開く。ファブリックは中身を見ず、SGT と宛先で通すかを決める。" },
        {
          id: "pc2-roam", l: "階の移動", t: false, ly: "L3",
          d: "端末が別のエッジノードにつなぎ直すこと。LISP では EID はそのままで、対応する RLOC だけが新しいエッジに変わる。",
          s: [RFC(9301, "LISP のコントロールプレーン"), CVD],
          r: "ノート PC を 10階の会議室でつなぎ直しても、住所・ゲートウェイ・SGT はそのまま。変わるのは登録された場所（RLOC）だけ。",
          rel: ["e10-reg", "e2-smr"],
        },
      ],
    },
    {
      id: "edge2", l: "2階のエッジノード", full: "2階のエッジノード（RLOC 172.16.0.2）", zone: "f2", col: 1, row: 1, icon: "network", t: false,
      d: "SD-Access のファブリックで端末をつなぐスイッチ。認証・ゲートウェイ・LISP の xTR・VXLAN の VTEP・SGT の付与を1台で受け持つ。",
      s: [CVD],
      r: "ノート PC がつながるスイッチ。PC のフレームを受けて、場所を LISP で引き、VXLAN-GPO で包んで送り出す。",
      c: [
        {
          id: "e2-edge", l: "エッジノード", tc: ["ccna"], ly: "L3",
          r: "従来のアクセススイッチの位置にいるが、L3 のゲートウェイとトンネルの端も兼ねる。",
          c: [
            { id: "e2-vlan", l: "VLAN", tc: ["ccna"], ly: "L2", v: "IP プール 社員-総務", r: "ポートの VLAN は認可で決まる。VLAN は IP プールと結びつき、どの階でも同じ名前で同じプールになる。" },
            { id: "e2-auth", l: "オーセンティケータ", ly: "L2", r: "PC の EAPOL を RADIUS に入れ替えて ISE へ取り次ぎ、答え（許可・IP プール・SGT）をポートに当てる。", rel: ["ise-radius"] },
            {
              id: "e2-relay", l: "DHCP リレーエージェント", ly: "L7", ip: 4, v: "giaddr 10.10.10.1",
              r: "PC の DISCOVER をサーバー室の DHCP サーバーへユニキャストで取り次ぐ。どのエッジも giaddr が同じなので、オプション 82 に自分の RLOC を入れて返事の行き先を示す。",
              c: [
                { id: "e2-giaddr", l: "giaddr", tc: ["ccna"], ly: "L7", v: "10.10.10.1", r: "エニーキャストゲートウェイのアドレスを書くので、DHCP サーバーは社員-総務のプールから配る。" },
                { id: "e2-opt82", l: "オプション 82", ly: "L7", v: "RLOC 172.16.0.2 を含む", r: "ボーダーノードはこれを見て、DHCP の返事を正しいエッジノードへ送り返す。" },
              ],
            },
          ],
        },
        {
          id: "e2-agw", l: "エニーキャストゲートウェイ", ly: "L3", v4: "10.10.10.1", v6: "2001:db8:88:10::1",
          r: "社員-総務のプールのゲートウェイを、2階も10階も全部のエッジノードが同じ IP と MAC で持つ。PC は一番近いエッジで外へ出られる。",
          c: [
            { id: "e2-svi", l: "SVI", ly: "L3", v: "MAC 00:00:5E:00:53:01", r: "ゲートウェイの実体はエッジノードの SVI。全部のエッジが同じ MAC を名乗るので、移っても ARP キャッシュを消さずに済む。" },
            { id: "e2-ra", l: "RA", tc: ["ccna"], ly: "L3", ip: 6, v: "2001:db8:88:10::/64", r: "IPv6 の PC にプレフィックスとゲートウェイを知らせる。全部のエッジが同じ内容を出す。" },
          ],
        },
        {
          id: "e2-lisp", l: "LISP", ly: "L3",
          r: "ファブリックのコントロールプレーン。「誰か（EID）」と「どこにいるか（RLOC）」を分け、対応はコントロールプレーンノードに預ける。",
          rel: ["cp-ms"],
          c: [
            { id: "e2-xtr", l: "ITR と ETR", ly: "L3", r: "送るときは宛先の EID を RLOC に引いて包む ITR、受けるときは包みを外して PC に渡す ETR。エッジノードは両方（xTR）。" },
            { id: "e2-eid", l: "EID", ly: "L3", v4: "10.10.10.21/32", v6: "2001:db8:88:10::21/128", r: "ノート PC の住所。どの階にいても変わらない。" },
            {
              id: "e2-rloc", l: "RLOC", ly: "L3", v: "172.16.0.2",
              r: "このエッジノードの場所。アンダーレイの IS-IS で届くアドレスで、VXLAN の外側の宛先になる。",
              c: [{ id: "e2-lo", l: "ループバックインタフェース", ly: "L3", v: "Loopback0 172.16.0.2/32", r: "リンクが1本切れても落ちない Loopback0 のアドレスを RLOC にする。" }],
            },
            { id: "e2-iid", l: "インスタンス ID", t: false, ly: "L3", v: "4099（VN 社員）", d: "LISP で、同じ EID が別の仮想ネットワークにあっても区別できるように付ける番号。LCAF の形で EID に添える。", s: [RFC(8060, "LISP の汎用アドレス形式 LCAF"), CVD], r: "VN（VRF）ごとに番号を分け、登録も問い合わせも VN の中だけで行う。VXLAN の VNI と同じ値にそろえる。" },
            {
              id: "e2-reg", l: "Map-Register", ly: "L3", v: "UDP 4342 宛て",
              r: "PC を見つけたら「10.10.10.21 は 172.16.0.2 にいる」とコントロールプレーンノードに登録する。1分ごとに送り直す。",
              c: [
                { id: "hdr-lisp", hdr: "lispreg" },
                { id: "e2-hmac", l: "登録の認証", t: false, ly: "L3", v: "HMAC-SHA-256-128", d: "Map-Register に付ける認証データ。ETR と Map-Server が共有する鍵で計算し、鍵が合わない登録は捨てられる。", s: [RFC(9301, "LISP のコントロールプレーン")], r: "勝手な機器が他人の EID を登録して通信を横取りしないようにする。" },
              ],
            },
            { id: "e2-req", l: "Map-Request", ly: "L3", r: "宛先の EID が Map-Cache にないとき、コントロールプレーンノードに場所を問い合わせる。" },
            { id: "e2-cache", l: "Map-Cache", ly: "L3", v: "10.10.20.31/32 → 172.16.0.10", r: "引いた答えを覚えておき、次からは問い合わせを省く。必要な宛先だけを持つ（pull 型）ので表が小さい。" },
            { id: "e2-smr", l: "SMR", full: "SMR（Solicit-Map-Request）", t: false, ly: "L3", d: "Map-Request に立てる印で、相手の ITR に「古い対応を問い合わせ直して」と頼むもの。", s: [RFC(9301, "LISP のコントロールプレーン")], r: "PC が去ったあとに古い宛先で届いた通信の送り主へ送り、新しい RLOC を引き直させる。" },
          ],
        },
        { id: "e2-learn", l: "端末の検出", t: false, ly: "L3", v: "00:00:5E:00:53:21 ⇔ 10.10.10.21", d: "エッジノードが、端末の出す DHCP・ARP・近隣探索などのパケットから MAC と IP の組を覚え、LISP の登録のきっかけにすること。", s: [CVD], r: "PC が住所を使い始めたのを見て、すぐコントロールプレーンノードに登録する。" },
        {
          id: "e2-vtep", l: "VTEP", ly: "L3", v: "172.16.0.2",
          r: "ファブリックのデータプレーンの端。PC のパケットを VXLAN で包み、相手の RLOC 宛てに送る。",
          c: [
            {
              id: "e2-vxlan", l: "VXLAN", ly: "L3",
              r: "SD-Access は VXLAN で運ぶ。包むのはエッジとボーダーだけで、中間ノードは外側の IP を見て送るだけ。",
              c: [
                {
                  id: "e2-gpo", l: "VXLAN-GPO", t: false, ly: "L3", v: "G=1・グループ ID 4",
                  d: "VXLAN ヘッダーの予約の欄に、送信元のグループの番号（16ビット）と印を入れる拡張。IETF の個人ドラフトで、SD-Access はこれを元にした形を使う。",
                  s: [GPO, CVD],
                  r: "送信元の SGT 4 を外側のヘッダーに載せて運ぶので、出口のエッジは送り主のグループを知って決まりを当てられる。",
                  c: [{ id: "hdr-gpo", hdr: "vxgpo" }],
                },
                { id: "e2-vni", l: "VNI", ly: "L3", v: "4099", r: "どの VN（VRF）の通信かを表す。別の VN とは中身が混ざらない。" },
                { id: "e2-udp", l: "UDP", ly: "L4", v: "宛先 4789", r: "VXLAN は UDP で運ぶ。送信元ポートは中身のハッシュで変え、中間ノードの ECMP で道を散らす。", c: [{ id: "hdr-udp", hdr: "udp" }] },
              ],
            },
            { id: "e2-encap", l: "カプセル化", tc: ["ccna"], ly: "L3", v: "50バイトの上乗せ", r: "外側の Ethernet・IPv4・UDP・VXLAN を付ける。中が IPv6 でも外側は IPv4 のアンダーレイ。" },
          ],
        },
        {
          id: "e2-sgt", l: "SGT", ly: "L3", v: "4（社員）",
          r: "ISE がノート PC に付けたグループの番号。IP アドレスではなくこの番号で「誰と話してよいか」を決める。",
          rel: ["ise-authz", "e10-sgacl"],
        },
        {
          id: "e2-vn", l: "VN", ly: "L3", v: "社員",
          r: "ファブリックの中の仮想ネットワーク。社員・来客・IoT を VN で分け、VN をまたぐ通信はファブリックの外のファイアウォールを通す。",
          c: [
            { id: "e2-vrf", l: "VRF", ly: "L3", v: "VRF 社員", r: "VN の実体はエッジノードの中の VRF。ルーティングテーブルが VN ごとに分かれる。" },
            { id: "e2-macro", l: "マクロセグメンテーション", ly: "L3", r: "VN で大きく分けること。同じ VN の中の細かい分け方は SGT に任せる。", rel: ["e10-micro"] },
          ],
        },
        { id: "e2-mtu", l: "MTU", tc: ["ccna"], ly: "L2", v: "9100", r: "VXLAN で 50 バイト増えるので、アンダーレイのリンクはジャンボフレームにする。設計ガイドはビル全体で 9100 を勧める。", rel: ["in-routed"] },
      ],
    },

    /* ---------------- 10階 ---------------- */
    {
      id: "pc10", l: "10階のPC", full: "10階の社員の PC（設計部）", zone: "f10", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。OS が IP・ICMP・TCP などの処理をする。",
      s: [RFC(791, "IPv4")],
      r: "2階の同僚から届く相手。設計部なので IP プールは違うが、SGT は同じ社員の 4。",
      c: [
        { id: "p10-addr", l: "IPアドレス", t: "IP アドレス", tc: ["ccna"], ly: "L3", v4: "10.10.20.31", v6: "2001:db8:88:20::31", r: "社員-設計のプールの住所。10階のエッジノードがコントロールプレーンノードに登録済み。" },
        { id: "p10-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.10.20.1", v6: "2001:db8:88:20::1", r: "10階のエッジノードのエニーキャストゲートウェイ。返事はここから 2階へ向かう。" },
        { id: "p10-ping", l: "ping", ly: "L3", v4: "ping 10.10.20.31", v6: "ping 2001:db8:88:20::31", r: "まずは届くかを確かめる。エコー要求と応答が往復する。", c: [{ id: "p10-icmp", l: "ICMP", ly: "L3", v4: "タイプ 8 と 0", v6: "ICMPv6 タイプ 128 と 129", r: "ping のエコー要求と応答。SGACL で ICMP を止めていれば届かない。" }] },
      ],
    },
    {
      id: "edge10", l: "10階のエッジノード", full: "10階のエッジノード（RLOC 172.16.0.10）", zone: "f10", col: 1, row: 1, icon: "network", t: false,
      d: "SD-Access のファブリックで端末をつなぐスイッチ。2階のエッジノードと同じ設定と役割を持つ。",
      s: [CVD],
      r: "10階の PC がつながるスイッチ。届いた VXLAN を外し、SGT の決まりを確かめてから PC に渡す。",
      c: [
        { id: "e10-decap", l: "カプセル化を外す", t: false, ly: "L3", d: "VXLAN の外側のヘッダーを取り除いて元のパケットに戻すこと。ETR（VTEP の受け側）の仕事。", s: [RFC(7348, "VXLAN"), RFC(9300, "LISP のデータプレーン")], r: "外側の宛先 172.16.0.10 が自分なので外し、VNI 4099 から VRF 社員で宛先を引く。送信元の SGT はヘッダーから読み取る。" },
        { id: "e10-agw", l: "エニーキャストゲートウェイ", ly: "L3", v4: "10.10.10.1 と 10.10.20.1", v6: "2001:db8:88:10::1 と 2001:db8:88:20::1", r: "10階にも社員-総務のゲートウェイがあるので、2階から来たノート PC も住所を変えずに使える。" },
        {
          id: "e10-sgacl", l: "SGACL", t: false, ly: "L3", v: "社員(4) → 社員(4)：許可",
          d: "送信元のグループ（SGT）と宛先のグループの組ごとに、許可・拒否を書いた ACL。IP アドレスではなくグループで書き、ふつうは出口の機器で当てる。",
          s: [SGACL, CVD],
          r: "宛先の PC がいるこのエッジで当てる。送信元の SGT は VXLAN-GPO で届き、宛先の SGT は自分が知っている。",
          rel: ["ise-matrix"],
          c: [{ id: "e10-micro", l: "マイクロセグメンテーション", ly: "L3", r: "同じ VN 社員の中でも、グループの組ごとに通信を細かく分ける。来客のグループからは社員の PC へ届かない。" }],
        },
        { id: "e10-reg", l: "Map-Register", full: "Map-Register（移ってきた PC の登録）", ly: "L3", v: "10.10.10.21 → 172.16.0.10", r: "会議室のポートでノート PC を見つけ、同じ EID を新しい RLOC で登録し直す。" },
      ],
    },

    /* ---------------- 基幹 ---------------- */
    {
      id: "inter", l: "中間ノード", full: "中間ノード（ビルの基幹スイッチ）", zone: "core", col: 0, row: 1, icon: "binary-tree-2", tc: ["ccna"],
      r: "各階のエッジとボーダー・コントロールプレーンノードを結ぶ L3 スイッチ。VXLAN の中身は見ず、外側の宛先 IP だけで送る。",
      c: [
        {
          id: "in-underlay", l: "アンダーレイ", tc: ["ccna"], ly: "L3",
          r: "Loopback0（RLOC）どうしが届けばよい、素直なルーテッド網。L2 の広がりも STP もない。",
          c: [
            { id: "in-isis", l: "IS-IS", tc: ["ccna"], ly: "L3", v: "Loopback0 を広告", r: "LAN Automation が既定で使うルーティングプロトコル。各機器の Loopback0 を広告し合う。", c: [{ id: "in-ls", l: "リンクステート型", ly: "L3", r: "全員が同じ地図を持ち、最短の道を計算する。リンクが切れてもすぐ道を作り直す。" }] },
            { id: "in-routed", l: "ルーテッドポート", ly: "L3", v: "MTU 9100", r: "スイッチ間のリンクは全部 L3。VLAN でつながないので、ループの心配がない。", c: [{ id: "in-jumbo", l: "ジャンボフレーム", ly: "L2", r: "1500 バイトを超えるフレーム。VXLAN の上乗せ分を入れるため、アンダーレイの全リンクで使う。" }] },
            { id: "in-rtable", l: "ルーティングテーブル", ly: "L3", v: "172.16.0.10/32 → 10階向け", r: "載っているのは RLOC などアンダーレイの経路だけ。社員の PC の住所は載らないので表が小さい。" },
            { id: "in-ecmp", l: "ECMP", ly: "L3", r: "同じ長さの道が2本あれば両方使う。VXLAN の外側の UDP の送信元ポートで流れを散らす。" },
            { id: "in-bfd", l: "BFD", ly: "L3", r: "リンクの先が生きているかを短い間隔で確かめ、故障を IS-IS にすぐ知らせる。" },
          ],
        },
        { id: "in-ttl", l: "TTL", ly: "L3", v: "外側 64 → 63", r: "外側の IPv4 の TTL を1減らす。中のパケットには触らない。" },
      ],
    },
    {
      id: "cp", l: "コントロールプレーンノード", full: "コントロールプレーンノード（172.16.0.100）", zone: "core", col: 1, row: 0, icon: "address-book", t: false,
      d: "SD-Access のファブリックで、端末の EID と、つながっているエッジの RLOC の対応表を持つスイッチ。LISP の Map-Server と Map-Resolver を兼ねる。",
      s: [CVD, RFC(9301, "LISP のコントロールプレーン")],
      r: "ビルの全部の端末の「誰がどこにいるか」を知る、ファブリックの電話帳。データの通り道ではない。",
      c: [
        { id: "cp-node", l: "コントロールプレーンノード", tc: ["ccna"], ly: "L3", r: "ふつうは2台にして、片方が落ちても登録と問い合わせが続くようにする。" },
        { id: "cp-cp", l: "コントロールプレーン", tc: ["ap"], ly: "L3", r: "どこへ送るかを決める働き。ファブリックでは LISP の登録と問い合わせがそれにあたり、転送（データプレーン）とは別の機器に分けられる。" },
        {
          id: "cp-ms", l: "Map-Server と Map-Resolver", ly: "L3", v: "UDP 4342",
          r: "エッジとボーダーから登録（Map-Register）を受け、問い合わせ（Map-Request）に答える。",
          c: [
            { id: "cp-htdb", l: "ホスト追跡データベース", t: false, ly: "L3", v: "10.10.10.21 → 172.16.0.2", d: "コントロールプレーンノードが持つ、EID と RLOC の対応の一覧。登録のたびに書き換わる。", s: [CVD], r: "VN（インスタンス ID）ごとに、どの端末がどのエッジにいるかを持つ。" },
            { id: "cp-notify", l: "Map-Notify", t: false, ly: "L3", d: "Map-Server が ETR に、登録を受け付けたことを知らせる LISP のメッセージ。送信元・宛先とも UDP 4342。", s: [RFC(9301, "LISP のコントロールプレーン")], r: "登録した新しいエッジへの確認と、端末が去った古いエッジへの知らせに使う。" },
            { id: "cp-reply", l: "Map-Reply", t: false, ly: "L3", d: "Map-Request への答えとして、EID に対応する RLOC の組と、覚えてよい時間（TTL）を返す LISP のメッセージ。", s: [RFC(9301, "LISP のコントロールプレーン")], r: "「10.10.20.31 は 172.16.0.10」と答える。" },
            { id: "cp-neg", l: "ネガティブ Map-Reply", t: false, ly: "L3", d: "宛先の EID が登録されていないときに返す、RLOC の空の Map-Reply。", s: [RFC(9301, "LISP のコントロールプレーン")], r: "ファブリックの外（サーバー室など）の宛先には空の答えが返り、エッジはボーダーノードへ送る。" },
            { id: "cp-timeout", l: "登録の期限", t: false, ly: "L3", v: "3分", d: "Map-Server は、有効な Map-Register が3分届かない ETR の登録を消してよい。ETR はふつう1分ごとに送り直す。", s: [RFC(9301, "LISP のコントロールプレーン")], r: "消えたエッジの古い対応がいつまでも残らないようにする。" },
          ],
        },
      ],
    },
    {
      id: "border", l: "ボーダーノード", full: "ボーダーノード（172.16.0.1）", zone: "core", col: 1, row: 2, icon: "router", t: false,
      d: "SD-Access のファブリックと外のネットワークをつなぐ出入口のスイッチやルーター。VXLAN を外して VN ごとの VRF のまま外へ渡す。",
      s: [CVD],
      r: "サーバー室（共有サービス）への出入口。ファブリックに登録のない宛先は、まずここへ送られる。",
      c: [
        { id: "bd-node", l: "ボーダーノード", tc: ["ccna"], ly: "L3", r: "外のネットワークの経路をファブリックへ、ファブリックの EID のプレフィックスを外へ知らせる。" },
        { id: "bd-default", l: "デフォルトルート", ly: "L3", v: "0.0.0.0/0・::/0", r: "外部ボーダーは、行き先の分からない通信の最後の出口になる。" },
        { id: "bd-handoff", l: "VRF のままの受け渡し", t: false, ly: "L3", v: "VRF 社員 → サーバー室", d: "ボーダーノードが VXLAN を外し、VN ごとの VRF を保ったまま外のルーターへ渡すこと。外とは BGP で経路を交わすことが多い。", s: [CVD], r: "VXLAN を外すので SGT はヘッダーから消える。サーバー室の機器から見れば、ふつうの IP パケットが届く。" },
        { id: "bd-bgp", l: "BGP", tc: ["ccna"], ly: "L3", r: "外のルーターと VRF ごとに経路を交わし、EID のプレフィックスを外へ、サーバー室の経路を中へ伝える。" },
        { id: "bd-fw", l: "ファイアウォール", ly: "L3", r: "ファブリックの外に置く。VN をまたぐ通信（来客 → 社員など）は必ずここを通して調べる。" },
        { id: "bd-sgtmap", l: "IP と SGT の対応づけ", t: false, ly: "L3", v: "10.20.0.0/24 → SGT 10", d: "認証しない機器（サーバーなど）に、IP アドレスやサブネットで SGT を割り当てる設定。", s: [SGACL, CVD], r: "業務サーバーは 802.1X をしないので、アドレスで SGT 10 を付け、出口のここで SGACL を当てる。" },
      ],
    },

    /* ---------------- サーバー室と運用室 ---------------- */
    {
      id: "ctrl", l: "コントローラー", full: "コントローラー（例えば Cisco Catalyst Center・10.99.0.10）", zone: "svc", col: 0, row: 0, icon: "server-cog", t: false,
      d: "ネットワーク全体を把握し、設計・機器の設定・ポリシー・見張りを1か所で行うソフトウェア。SD-Access では、例えば Cisco Catalyst Center がこの役。",
      s: [CVD],
      r: "ファブリックを作って動かす司令塔。運用担当は1台ずつ CLI で設定せず、ここで「何をしたいか」を決める。",
      c: [
        {
          id: "ct-cbn", l: "コントローラー型のネットワーク", ly: "L7",
          r: "設定と決まりをコントローラーがまとめて配る。新しい階のスイッチも同じ手順で増やせる。",
          c: [
            { id: "ct-trad", l: "従来型のネットワーク", ly: "L7", r: "前の本社では、各階のスイッチに VLAN・ACL を1台ずつ入れ、階ごとにサブネットも違った。" },
            { id: "ct-sdn", l: "SDN", ly: "L7", r: "ネットワークをソフトウェアで制御する考え方。SD-Access もその1つ。" },
            { id: "ct-central", l: "集中管理", ly: "L7", r: "全部の階のスイッチの設定と見張りを1か所で行う。" },
            { id: "ct-gview", l: "グローバルビュー", ly: "L7", r: "全部の機器・リンク・端末の様子を1つの画面で見られる。" },
            { id: "ct-abstract", l: "抽象化", ly: "L7", r: "「VN 社員」「社員はサーバーへ HTTPS 可」と書けば、機器ごとの VRF・LISP・SGACL の設定に直して配る。" },
          ],
        },
        {
          id: "ct-planes", l: "3つのプレーン", t: false, ly: "L7",
          d: "ネットワーク機器の働きを、経路を決めるコントロールプレーン、実際に転送するデータプレーン、設定や監視をするマネジメントプレーンに分けて考えること。",
          s: [RFC(7426, "SDN の層と用語")],
          r: "ファブリックではコントロールプレーン（LISP）・データプレーン（VXLAN）・ポリシープレーン（SGT）がはっきり分かれ、マネジメントプレーンはコントローラーが担う。",
          c: [
            { id: "ct-dp", l: "データプレーン", tc: ["ccna"], ly: "L3", r: "エッジ・中間・ボーダーが VXLAN を実際に運ぶ。コントローラーが止まってもこれは止まらない。" },
            { id: "ct-mp", l: "マネジメントプレーン", ly: "L7", r: "コントローラーが機器を設定し、見張る働き。" },
            { id: "ct-pp", l: "ポリシープレーン", ly: "L7", r: "誰が誰と話せるか。SGT と SGACL で受け持つ。" },
          ],
        },
        {
          id: "ct-ibn", l: "インテントベースネットワーキング", ly: "L7",
          r: "業務の意図を決めれば、コントローラーが設定に直して配り、思いどおり動いているかを見張り続ける。",
          c: [
            { id: "ct-loop", l: "閉じたループ", ly: "L7", r: "決める → 配る → 見張る → 直す、を回し続ける。" },
            { id: "ct-design", l: "Design", tc: ["ccna"], ly: "L7", r: "IP プール、DHCP・DNS サーバー、機器のイメージを決める。", c: [{ id: "ct-hier", l: "ネットワーク階層", ly: "L7", v: "那覇本社 → 本社ビル → 2階・10階", r: "どの機器がどの階にいるかを表す。ヘルスや課題もこの単位で見る。" }] },
            { id: "ct-policy", l: "Policy", tc: ["ccna"], ly: "L7", r: "VN と、グループどうしの決まり（社員 → 業務サーバー：HTTPS 可など）を決める。" },
            { id: "ct-provision", l: "Provision", tc: ["ccna"], ly: "L7", r: "各スイッチにエッジ・ボーダー・コントロールプレーンノードの役割を割り当て、設定を配る。", c: [{ id: "ct-swim", l: "SWIM", ly: "L7", r: "全部のスイッチの OS イメージをそろえ、決めた版に上げる。" }] },
            {
              id: "ct-assure", l: "Assurance", tc: ["ccna"], ly: "L7",
              r: "機器と端末の様子を集め、意図どおりかを確かめる。問題を見つけたら原因と直し方の案を出す。",
              c: [
                { id: "ct-health", l: "ヘルススコア", ly: "L7", v: "例：有線の端末 98%", r: "機器・端末の健康を数字にして、悪いものから順に見られる。" },
                {
                  id: "ct-mdt", l: "モデル駆動テレメトリ", tc: ["ccna"], ly: "L7", r: "スイッチが YANG のデータを決まった間隔で押し出す。ポーリングより細かく、遅れも少ない。",
                  c: [
                    { id: "ct-collector", l: "コレクター", t: false, ly: "L7", d: "テレメトリで機器が押し出すデータを受け取り、ためて分析に回すサーバーやソフトウェア。機器は購読の設定で送り先（受信側）の IP とポートを指定する。", s: [{ label: "Cisco Blogs「Getting Started with Model-Driven Telemetry」", href: "https://blogs.cisco.com/developer/getting-started-with-model-driven-telemetry" }], r: "コントローラーの中でテレメトリを受けてためる。" },
                    { id: "ct-polling", l: "ポーリング", tc: ["ccna"], ly: "L7", r: "SNMP で間隔ごとに聞きに行くやり方。テレメトリはその逆で、機器から押し出す。" },
                  ],
                },
                { id: "ct-ai", l: "AI Network Analytics", ly: "L7", r: "集めたデータを機械学習で分析し、課題の原因の見当を付ける。" },
                { id: "ct-anomaly", l: "異常検知", ly: "L7", r: "いつもの様子（ベースライン）と比べ、外れた動きを課題として出す。" },
                { id: "ct-issue", l: "P1・P2", ly: "L7", r: "見つけた課題の重さ。登録の失敗や MTU の不一致なども課題として出る。" },
              ],
            },
          ],
        },
        {
          id: "ct-nb", l: "ノースバウンド API", ly: "L7",
          rel: ["ct-rbac"],
          r: "上のアプリやスクリプトに向けた入口。運用担当のスクリプトや IT サービス管理の仕組みがここから操作する。",
          c: [
            { id: "ct-itsm", l: "ITSM", ly: "L7", r: "コントローラーが出した課題を、社内の障害受付のチケットに自動で起こす。" },
            { id: "ct-rbac", l: "RBAC", ly: "L7", r: "API を使う人やスクリプトの役割で、できる操作を絞る。毎朝の見張りのスクリプトは読むだけ。" },
            {
              id: "ct-rest", l: "REST API", ly: "L7", v: "GET /dna/intent/api/v1/…",
              r: "HTTPS の GET・POST などで、機器の一覧やヘルスを読み、設定の変更を頼む。",
              c: [
                { id: "ct-intent", l: "Intent API", ly: "L7", r: "「機器の一覧」「端末のヘルス」など、したいことの単位で呼べる REST API。" },
                { id: "ct-token", l: "トークン", tc: ["ccna"], ly: "L7", v: "X-Auth-Token（60分）", r: "最初に POST /dna/system/api/v1/auth/token で利用者名とパスワードを送ってもらい、以後の要求のヘッダーに付ける。" },
                { id: "ct-json", l: "JSON", tc: ["ccna"], ly: "L7", r: "答えは JSON で返り、スクリプトでそのまま扱える。" },
                { id: "ct-method", l: "HTTP のメソッド", ly: "L7", v: "GET・POST・PUT・DELETE", r: "読むのは GET、作るのは POST。設定の変更は時間がかかるので、受付の番号（タスク）が返る。" },
              ],
            },
          ],
        },
        {
          id: "ct-sb", l: "サウスバウンド API", ly: "L7",
          r: "コントローラーから機器へ向かう下向きの道。設定を入れ、状態を集める。",
          c: [
            { id: "ct-netconf", l: "NETCONF", tc: ["ccna"], ly: "L7", v: "SSH の上・TCP 830", r: "YANG の形で設定をまとめて入れる。" },
            { id: "ct-ssh", l: "SSH", tc: ["ccna"], ly: "L7", v: "TCP 22", r: "CLI の設定を暗号化した道で入れる。" },
            { id: "ct-yang", l: "YANG", tc: ["ccna"], ly: "L7", r: "NETCONF やテレメトリで運ぶデータの形を決める言葉。" },
            { id: "ct-discovery", l: "Discovery", ly: "L7", r: "すでにある機器を SSH・SNMP で探してインベントリーに取り込む。" },
            { id: "ct-inventory", l: "インベントリー", ly: "L7", r: "管理している全部のスイッチの一覧。型番・OS の版・役割が並ぶ。" },
            { id: "ct-snmp", l: "SNMP", tc: ["ccna"], ly: "L7", v: "UDP 161", r: "機器の状態を読む昔からの道。機器の発見や監視にも使う。" },
          ],
        },
        {
          id: "ct-lanauto", l: "LAN Automation", ly: "L3",
          r: "新しいスイッチを配線するだけで、ルーテッドポート・Loopback0・IS-IS のアンダーレイを自動で作る。",
          c: [{ id: "ct-pnp", l: "PnP", tc: ["ccna"], ly: "L7", r: "箱から出したスイッチが、コントローラーを見つけて最初の設定を受け取るしくみ。" }],
        },
        {
          id: "ct-fabric", l: "ファブリック", tc: ["ccna"], ly: "L3",
          r: "アンダーレイの上に、エッジ・ボーダーどうしをトンネルで結んだ網。端末から見ると、ビル全体が1つのスイッチのように見える。",
          c: [
            { id: "ct-overlay", l: "オーバーレイ", tc: ["ccna"], ly: "L3", r: "VXLAN で作る仮想の網。VN ごとに分かれ、アンダーレイの形に縛られない。" },
            { id: "ct-sda", l: "SD-Access", tc: ["ccna"], ly: "L3", r: "コントローラーで作るキャンパス向けのファブリック。LISP・VXLAN・SGT の組み合わせ。" },
          ],
        },
      ],
    },
    {
      id: "ise", l: "認証サーバー", full: "認証サーバー（例えば Cisco ISE・10.99.0.20）", zone: "svc", col: 1, row: 0, icon: "shield-check", t: false,
      d: "端末や利用者を認証し、つないでよいか、どの決まりを当てるかを返すサーバー。SD-Access では、例えば Cisco ISE がこの役。",
      s: [CVD, RFC(2865, "RADIUS")],
      r: "ノート PC の証明書を確かめ、社員の SGT と IP プールを決めてエッジに返す。グループどうしの決まりも持つ。",
      c: [
        { id: "ise-radius", l: "RADIUS", ly: "L7", v: "UDP 1812", r: "エッジノードとの間の認証のやり取り。中に EAP を入れて運ぶ。" },
        { id: "ise-authz", l: "認可", tc: ["ccna"], ly: "L7", v: "IP プール 社員-総務・SGT 4", r: "認証が通ったら、どの IP プール（VLAN）に入れ、どの SGT を付けるかを返す。どの階のエッジでも同じ答え。" },
        { id: "ise-mab", l: "MAB", ly: "L7", r: "802.1X を話せないプリンターなどは MAC アドレスで確かめ、プリンターの SGT を付ける。" },
        { id: "ise-coa", l: "CoA", ly: "L7", v: "UDP 3799", r: "決まりや状態が変わったとき、ISE からエッジノードへ認証のやり直しや切断を頼む。" },
        { id: "ise-matrix", l: "ポリシーのマトリクス", t: false, ly: "L7", v: "送信元 SGT × 宛先 SGT", d: "送信元のグループを行、宛先のグループを列にして、組ごとの許可・拒否（SGACL）を書いた表。", s: [SGACL, CVD], r: "コントローラーの Policy で決めた内容がここに入り、エッジとボーダーが必要な行をダウンロードする。" },
      ],
    },
    {
      id: "dhcp", l: "DHCPサーバー", full: "DHCP サーバー（10.99.0.30）", zone: "svc", col: 1, row: 1, icon: "server", t: "DHCP サーバー",
      r: "IP プールごとに IPv4 の住所を配る。ファブリックの外のサーバー室にいる。",
      c: [{ id: "dhcp-pool", l: "アドレスプール", t: false, ly: "L7", v: "10.10.10.0/24（社員-総務）", d: "DHCP サーバーが配るアドレスの範囲。giaddr を見て、どの範囲から配るかを選ぶ。", s: [RFC(2131, "DHCP")], r: "どのエッジから来ても giaddr は 10.10.10.1 なので、同じプールから配る。", ip: 4 }],
    },
    {
      id: "srv", l: "業務サーバー", full: "本社の業務サーバー（10.20.0.10）", zone: "svc", col: 0, row: 2, icon: "server", t: false,
      d: "社員が使う業務アプリを動かすサーバー。HTTPS で画面を返す。",
      s: [RFC(791, "IPv4")],
      r: "社員の PC からの HTTPS を受ける。SGT はボーダーノードがアドレスで付ける 10（業務サーバー）。",
      c: [
        { id: "srv-addr", l: "IPアドレス", t: "IP アドレス", tc: ["ccna"], ly: "L3", v4: "10.20.0.10", v6: "2001:db8:88:200::10", r: "ファブリックの外のサーバー室の住所。LISP には登録されていない。" },
        { id: "srv-sgt", l: "SGT", full: "SGT（業務サーバー）", ly: "L3", v: "10（業務サーバー）", r: "サーバー自身は SGT を知らない。ボーダーノードがアドレスから決めて、決まりの宛先のグループにする。", rel: ["bd-sgtmap"] },
      ],
    },
    {
      id: "ops", l: "運用担当のPC", full: "運用担当の PC（10.99.1.5）", zone: "svc", col: 1, row: 2, icon: "device-desktop", t: false,
      d: "ネットワークの運用担当が使うパソコン。ブラウザでコントローラーの画面を開き、スクリプトから API を呼ぶ。",
      s: [APIAUTH],
      r: "コントローラーの画面で意図を決め、スクリプトで毎朝ヘルスを読む。スイッチに直接ログインすることはほとんどない。",
      c: [{ id: "ops-script", l: "Python", ly: "L7", r: "REST API を呼ぶスクリプトを書く言語。トークンを取り、端末のヘルスを JSON で受け取って一覧にする。" }],
    },
  ],

  links: [
    ["pc2", "edge2"], ["pc2", "edge10"], ["pc10", "edge10"], ["edge2", "inter"], ["edge10", "inter"],
    ["inter", "cp"], ["inter", "border"], ["border", "ctrl"], ["border", "ise"], ["border", "dhcp"], ["border", "srv"], ["border", "ops"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { t: "新しいビルのスイッチを配線してつなぐ。PnP でコントローラーを見つけ、LAN Automation がルーテッドポート・Loopback0・IS-IS を設定してアンダーレイができる。", path: ["edge2", "inter", "border", "ctrl"], on: ["ct-pnp", "ct-lanauto", "in-underlay", "in-isis", "in-routed", "e2-lo"] },
    /* 1 */ { t: "運用担当がコントローラーの画面で意図を決める。Design で階の階層と IP プール、Policy で VN 社員と「社員どうし可・社員 → 業務サーバーは HTTPS 可」。", path: ["ops", "border", "ctrl"], on: ["ct-ibn", "ct-design", "ct-policy", "ct-abstract", "e2-vn", "ise-matrix"] },
    /* 2 */ { t: "Provision。コントローラーがサウスバウンド（NETCONF・SSH）で各スイッチに役割を配る。2階・10階はエッジ、基幹の1台はコントロールプレーンノード、サーバー室側はボーダー。", path: ["ctrl", "border", "inter", "edge2"], pk: [
      { seg: ["ctrl", "border"], dmac: "00:00:5E:00:53:0C", smac: "00:00:5E:00:53:70", sip: "10.99.0.10", dip: "172.16.0.2", ttl: "64", sport: "50100", dport: "830", note: "NETCONF は SSH の上で TCP 830。宛先は 2階のエッジの Loopback0。" },
      { seg: ["border", "inter"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:0B", sip: "10.99.0.10", dip: "172.16.0.2", ttl: "63", sport: "50100", dport: "830", note: "管理の通信はアンダーレイ（VXLAN なし）をふつうの IP で進む。ルーターを越えるたびに MAC が付け替わり TTL が減る。" },
      { seg: ["inter", "edge2"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:50", sip: "10.99.0.10", dip: "172.16.0.2", ttl: "62", sport: "50100", dport: "830" },
    ], on: ["ct-provision", "ct-sb", "ct-netconf", "ct-ssh", "ct-mp", "e2-edge", "cp-node", "bd-node", "ct-fabric"] },
    /* 3 */ { t: "2階の机でノート PC をつなぐ。サプリカントが EAPOL で名乗り、エッジノードが RADIUS に入れ替えて認証サーバーへ取り次ぐ。", path: ["pc2", "edge2", "inter", "border", "ise"], on: ["pc2-supp", "pc2-eapol", "e2-auth", "ise-radius"] },
    /* 4 */ { t: "証明書が正しいので認可。認証サーバーは IP プール 社員-総務 と SGT 4（社員）を返し、エッジノードはそのポートに当てる。", path: ["ise", "border", "inter", "edge2"], on: ["ise-authz", "e2-sgt", "e2-vn", "e2-vrf"] },
    /* 5 */ { ip: 4, t: "PC が DHCPDISCOVER をブロードキャスト。エッジノードがリレーして、giaddr 10.10.10.1 と自分の RLOC 入りのオプション 82 を付けてサーバー室の DHCP サーバーへ。10.10.10.21 が決まる。", path: ["pc2", "edge2", "inter", "border", "dhcp"], on: ["pc2-dhcp", "e2-relay", "e2-opt82", "dhcp-pool", "pc2-addr"] },
    /* 6 */ { ip: 6, t: "エッジノードの RA がプレフィックス 2001:db8:88:10::/64 とゲートウェイを知らせる。PC は 2001:db8:88:10::21 を作る。", path: ["edge2", "pc2"], on: ["pc2-slaac", "e2-ra", "e2-agw", "pc2-addr"] },
    /* 7 */ { t: "エッジノードが PC を見つけ、Map-Register で「EID 10.10.10.21（2001:db8:88:10::21）は RLOC 172.16.0.2」とコントロールプレーンノードに登録。Map-Notify で受付が返る。10階の PC も同じように 172.16.0.10 で登録済み。", path: ["edge2", "inter", "cp"], pk: [
      { seg: ["edge2", "inter"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", sip: "172.16.0.2", dip: "172.16.0.100", ttl: "64", sport: "61000", dport: "4342", "インスタンス ID": "4099", EID: ["10.10.10.21/32", "2001:db8:88:10::21/128"], RLOC: "172.16.0.2", note: "LISP の制御は UDP 4342 宛て（送信元ポートは乱数）。EID が IPv6 でも、運ぶのは IPv4 のアンダーレイ。" },
      { seg: ["inter", "cp"], dmac: "00:00:5E:00:53:64", smac: "00:00:5E:00:53:52", sip: "172.16.0.2", dip: "172.16.0.100", ttl: "63", sport: "61000", dport: "4342", "インスタンス ID": "4099", EID: ["10.10.10.21/32", "2001:db8:88:10::21/128"], RLOC: "172.16.0.2", note: "中間ノードはふつうのルーターとして MAC を付け替え、TTL を1減らすだけ。" },
    ], on: ["e2-learn", "e2-lisp", "e2-reg", "e2-eid", "e2-rloc", "e2-iid", "e2-hmac", "cp-ms", "cp-htdb", "cp-notify"] },
    /* 8 */ { ip: 4, t: "ping 10.10.20.31。宛先は別のサブネットなので、ゲートウェイ 10.10.10.1 の MAC を ARP で尋ねる。答えるのは 2階のエッジノードのエニーキャストゲートウェイ。", path: ["pc2", "edge2", "pc2"], on: ["p10-ping", "pc2-gw", "pc2-arp", "e2-agw", "e2-svi"] },
    /* 9 */ { ip: 6, t: "ping 2001:db8:88:20::31。ゲートウェイ 2001:db8:88:10::1 の MAC を近隣探索で尋ね、2階のエッジノードが答える。", path: ["pc2", "edge2", "pc2"], on: ["p10-ping", "pc2-gw", "pc2-nd", "e2-agw", "e2-svi"] },
    /* 10 */ { t: "エッジノードは VRF 社員で宛先を引くが、Map-Cache にない。インスタンス ID 4099 を付けて Map-Request をコントロールプレーンノードへ送る。", path: ["edge2", "inter", "cp"], on: ["e2-cache", "e2-req", "e2-iid", "e2-xtr", "cp-cp"] },
    /* 11 */ { t: "コントロールプレーンノードがホスト追跡データベースを引き、Map-Reply で「RLOC は 172.16.0.10」と答える。エッジノードは Map-Cache に覚える。", path: ["cp", "inter", "edge2"], on: ["cp-reply", "cp-htdb", "e2-cache", "e2-rloc"] },
    /* 12 */ { ip: 4, t: "エッジノードが VXLAN-GPO で包む。外側は 172.16.0.2 → 172.16.0.10、UDP 4789、VNI 4099、グループ ID に SGT 4。中間ノードは外側だけを見て送る。", path: ["pc2", "edge2", "inter", "edge10", "pc10"], pk: [
      { seg: ["pc2", "edge2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.10.10.21", dip: "10.10.20.31", ttl: "64", note: "宛先 MAC はエニーキャストゲートウェイ。PC はまだ VXLAN も SGT も知らない。" },
      { seg: ["edge2", "inter"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", "外側の送信元IP": "172.16.0.2", "外側の宛先IP": "172.16.0.10", "外側の TTL": "64", "外側の宛先ポート": "UDP 4789", VNI: "4099", SGT: "4", sip: "10.10.10.21", dip: "10.10.20.31", note: "外側の Ethernet・IPv4・UDP・VXLAN を付ける。MAC はここから外側のもの。中の IP はそのまま。" },
      { seg: ["inter", "edge10"], dmac: "00:00:5E:00:53:1A", smac: "00:00:5E:00:53:51", "外側の送信元IP": "172.16.0.2", "外側の宛先IP": "172.16.0.10", "外側の TTL": "63", "外側の宛先ポート": "UDP 4789", VNI: "4099", SGT: "4", sip: "10.10.10.21", dip: "10.10.20.31", note: "中間ノードは外側の MAC を付け替え、外側の TTL を減らすだけ。VNI と SGT には触らない。" },
      { seg: ["edge10", "pc10"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:01", sip: "10.10.10.21", dip: "10.10.20.31", note: "10階のエッジノードが外側を外し、SGACL で許可を確かめてから、ゲートウェイの MAC で PC に渡す。" },
    ], on: ["e2-vtep", "e2-vxlan", "e2-gpo", "e2-vni", "e2-udp", "e2-encap", "e2-sgt", "in-ecmp", "in-ttl"] },
    /* 13 */ { ip: 6, t: "IPv6 のパケットも同じく VXLAN-GPO で包む。中は IPv6 でも、外側は IPv4 の RLOC どうし。", path: ["pc2", "edge2", "inter", "edge10", "pc10"], pk: [
      { seg: ["pc2", "edge2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:88:10::21", dip: "2001:db8:88:20::31", ttl: "64" },
      { seg: ["edge2", "inter"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", "外側の送信元IP": "172.16.0.2", "外側の宛先IP": "172.16.0.10", "外側の TTL": "64", "外側の宛先ポート": "UDP 4789", VNI: "4099", SGT: "4", sip: "2001:db8:88:10::21", dip: "2001:db8:88:20::31", note: "オーバーレイは IPv6、アンダーレイは IPv4。中の IPv6 はそのまま運ぶ。" },
      { seg: ["inter", "edge10"], dmac: "00:00:5E:00:53:1A", smac: "00:00:5E:00:53:51", "外側の送信元IP": "172.16.0.2", "外側の宛先IP": "172.16.0.10", "外側の TTL": "63", "外側の宛先ポート": "UDP 4789", VNI: "4099", SGT: "4", sip: "2001:db8:88:10::21", dip: "2001:db8:88:20::31" },
      { seg: ["edge10", "pc10"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:01", sip: "2001:db8:88:10::21", dip: "2001:db8:88:20::31", note: "外側を外して PC に渡す。" },
    ], on: ["e2-vtep", "e2-vxlan", "e2-gpo", "e2-vni", "e2-encap", "e2-sgt", "pc2-ip6hdr", "in-ttl"] },
    /* 14 */ { t: "10階のエッジノードが外側を外し、送信元 SGT 4・宛先 SGT 4 の組で SGACL を引く。「社員 → 社員：許可」なので PC に渡す。", path: ["edge10", "pc10"], on: ["e10-decap", "e10-sgacl", "e10-micro", "ise-matrix", "ct-pp"] },
    /* 15 */ { t: "10階の PC が応答を返す。10階のエッジノードも Map-Request で 2階の RLOC 172.16.0.2 を引き、同じように包んで送る。ping が通る。", path: ["pc10", "edge10", "inter", "edge2", "pc2"], on: ["p10-ping", "p10-addr", "e2-xtr", "e2-cache", "ct-dp"] },
    /* 16 */ { t: "次に業務サーバーを開く。サーバーの住所は LISP に登録がないので、ネガティブ Map-Reply が返る。エッジノードはボーダーノードへ送ればよいと知る。", path: ["pc2", "edge2", "inter", "cp", "inter", "edge2"], on: ["pc2-https", "e2-req", "cp-neg", "bd-default"] },
    /* 17 */ { ip: 4, t: "VXLAN-GPO でボーダーノード 172.16.0.1 へ。ボーダーが外して VRF 社員のままサーバー室へ渡す。宛先は SGT 10 なので、SGACL「社員 → 業務サーバー：HTTPS 可」で通す。", path: ["pc2", "edge2", "inter", "border", "srv"], pk: [
      { seg: ["pc2", "edge2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "10.10.10.21", dip: "10.20.0.10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["edge2", "inter"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", "外側の送信元IP": "172.16.0.2", "外側の宛先IP": "172.16.0.1", "外側の TTL": "64", "外側の宛先ポート": "UDP 4789", VNI: "4099", SGT: "4", sip: "10.10.10.21", dip: "10.20.0.10", sport: "50000", dport: "443", note: "外側の宛先はボーダーノードの RLOC。" },
      { seg: ["border", "srv"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:0C", sip: "10.10.10.21", dip: "10.20.0.10", sport: "50000", dport: "443", VRF: "社員", note: "ボーダーが VXLAN を外し、VRF 社員のままふつうの IP で渡す。SGT はヘッダーから消える。" },
    ], on: ["bd-node", "bd-handoff", "bd-sgtmap", "srv-addr", "srv-sgt", "pc2-https", "ct-pp"] },
    /* 18 */ { ip: 6, t: "IPv6 でも同じ。2001:db8:88:200::10 宛てをボーダーノードまで VXLAN-GPO で運び、外して渡す。", path: ["pc2", "edge2", "inter", "border", "srv"], pk: [
      { seg: ["pc2", "edge2"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:21", sip: "2001:db8:88:10::21", dip: "2001:db8:88:200::10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["edge2", "inter"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:02", "外側の送信元IP": "172.16.0.2", "外側の宛先IP": "172.16.0.1", "外側の TTL": "64", "外側の宛先ポート": "UDP 4789", VNI: "4099", SGT: "4", sip: "2001:db8:88:10::21", dip: "2001:db8:88:200::10", sport: "50000", dport: "443" },
      { seg: ["border", "srv"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:0C", sip: "2001:db8:88:10::21", dip: "2001:db8:88:200::10", sport: "50000", dport: "443", VRF: "社員", note: "外したあとはふつうの IPv6。SGT はヘッダーから消える。" },
    ], on: ["bd-node", "bd-handoff", "bd-sgtmap", "srv-addr", "pc2-https"] },
    /* 19 */ { t: "サーバーの応答はボーダーノードが受け、コントロールプレーンノードで 10.10.10.21 の RLOC を引いて 2階のエッジへ包んで送る。業務アプリの画面が出る。", path: ["srv", "border", "inter", "edge2", "pc2"], on: ["bd-node", "cp-reply", "e2-xtr", "pc2-https"] },
    /* 20 */ { t: "午後、ノート PC を 10階の会議室でつなぐ。802.1X で同じ SGT 4 と IP プールになり、ゲートウェイも同じなので住所 10.10.10.21 のまま。10階のエッジノードが新しい RLOC で登録し直す。", path: ["pc2", "edge10", "inter", "cp"], pk: [
      { seg: ["edge10", "inter"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:1A", sip: "172.16.0.10", dip: "172.16.0.100", ttl: "64", sport: "61010", dport: "4342", "インスタンス ID": "4099", EID: ["10.10.10.21/32", "2001:db8:88:10::21/128"], RLOC: "172.16.0.10", note: "同じ EID を新しい RLOC で登録する。PC の住所は何も変わらない。" },
      { seg: ["inter", "cp"], dmac: "00:00:5E:00:53:64", smac: "00:00:5E:00:53:52", sip: "172.16.0.10", dip: "172.16.0.100", ttl: "63", sport: "61010", dport: "4342", "インスタンス ID": "4099", EID: ["10.10.10.21/32", "2001:db8:88:10::21/128"], RLOC: "172.16.0.10" },
    ], on: ["pc2-roam", "e10-agw", "e10-reg", "ise-authz", "cp-htdb"] },
    /* 21 */ { t: "コントロールプレーンノードは表を書き換え、古い 2階のエッジに Map-Notify で知らせる。古い宛先で届いた通信には、2階のエッジが SMR を返して送り主に引き直させる。", path: ["cp", "inter", "edge2", "inter", "border"], on: ["cp-notify", "cp-htdb", "e2-smr", "e2-cache", "pc2-roam"] },
    /* 22 */ { t: "スイッチはテレメトリでコントローラーに様子を送り続ける。運用担当のスクリプトがトークンを取り、REST API で端末のヘルスを JSON で読む。どの階でも同じ決まりで動いていることを確かめる。", path: ["edge2", "inter", "border", "ctrl", "border", "ops"], on: ["ct-assure", "ct-mdt", "ct-health", "ct-nb", "ct-rest", "ct-intent", "ct-token", "ct-json", "ops-script", "ct-gview"] },
  ],

  faults: [
    {
      id: "underlay-mtu", l: "アンダーレイの1本が MTU 1500 のままで、大きいパケットだけ落ちる",
      after: 12,
      at: "inter",
      steps: [
        { t: "10階へのリンクは後から手で足したもので、MTU が既定の 1500 のままだった。小さい ping は VXLAN で包んでも 1500 以下なので通る。", path: ["pc2", "edge2", "inter", "edge10", "pc10"], on: ["e2-mtu", "in-routed", "p10-ping"] },
        { t: "大きいファイルを送ると、中の 1500 バイトのパケットが包まれて外側で 1550 バイトになる。VTEP は分割しないので、中間ノードはこのリンクに出せずに捨てる（途中で分割されても、受け側の VTEP は断片を捨ててよい）。", path: ["pc2", "edge2", "inter"], on: ["e2-encap", "e2-vxlan", "e2-mtu", "in-underlay"] },
        { t: "PC からは、ping やログインは通るのに、ファイルのコピーや大きいページだけが途中で止まって見える。", path: ["pc2"], on: ["pc2-frame", "pc2-https"] },
      ],
      check: "ping -f -l 1472 10.10.20.31 と -l 1400 で比べる（IPv6 は ping -l 1452 2001:db8:88:20::31）。中間ノードで show interfaces の MTU を見て、ほかのリンクと同じ 9100 にそろえる。",
    },
    {
      id: "sgacl-deny", l: "マトリクスの誤りで「社員 → 社員」が拒否になり、10階の PC にだけ届かない",
      after: 14,
      at: "edge10",
      steps: [
        { t: "前日、Policy の画面で来客の行を直したつもりが、「社員 → 社員」のマスを拒否にしていた。10階のエッジノードはこの SGACL をダウンロード済み。", path: ["ctrl", "border", "ise"], on: ["ct-policy", "ise-matrix", "e10-sgacl"] },
        { t: "包まれたパケットは 10階のエッジまで届く。外して送信元 SGT 4・宛先 SGT 4 で引くと拒否なので、捨てる。ARP も LISP の問い合わせも正常に済んでいる。", path: ["pc2", "edge2", "inter", "edge10"], on: ["e10-decap", "e10-sgacl", "e10-micro", "e2-sgt"] },
        { t: "PC には「要求がタイムアウトしました」と出る。業務サーバーへの HTTPS は別の行（社員 → 業務サーバー）なので通り、ネットワークの故障に見えにくい。", path: ["pc2"], on: ["p10-ping", "pc2-https"] },
      ],
      check: "10階のエッジで show cts role-based permissions を見て 4 → 4 の SGACL を確かめ、show cts role-based counters で拒否の数が増えているかを見る。直すのはコントローラーの Policy のマトリクス。",
    },
    {
      id: "lisp-reg-fail", l: "10階のエッジの登録の鍵が合わず、移った PC の新しい場所が登録できない",
      after: 20,
      at: "edge10",
      steps: [
        { t: "ノート PC を 10階でつなぐ。認証と住所は前と同じ。ところが 10階のエッジノードは交換したばかりで、LISP の登録の鍵が手で入れた違う値になっていた。", path: ["pc2", "edge10"], on: ["pc2-roam", "e10-agw", "e10-reg"] },
        { t: "Map-Register の認証データが合わず、コントロールプレーンノードは登録を捨てる。Map-Notify は返らず、表には古い RLOC 172.16.0.2 が残る。", path: ["edge10", "inter", "cp"], on: ["e10-reg", "e2-hmac", "cp-ms", "cp-htdb", "cp-notify"] },
        { t: "業務サーバーからの応答は古い 2階のエッジ宛てに包まれ、そこに PC はいないので届かない。PC は住所もゲートウェイもあるのに、画面が開かずタイムアウトになる。コントローラーの Assurance には課題が出る。", path: ["srv", "border", "inter", "edge2"], on: ["bd-node", "e2-cache", "pc2-https", "ct-issue"] },
      ],
      check: "コントロールプレーンノードで show lisp site を見て、10.10.10.21 の登録元が 172.16.0.10 になっているかを確かめる。10階のエッジは show lisp instance-id 4099 ipv4 database で自分の登録を見て、鍵をコントローラーから配り直す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（PC が出すフレーム、または VXLAN の外側）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }, RFC(7348, "VXLAN")],
      fields: [
        ["宛先MACアドレス", 48, "PC が出すときはエニーキャストゲートウェイの 00:00:5E:00:53:01。外側なら次の機器（中間ノード）の MAC。"],
        ["送信元MACアドレス", 48, "PC の 00:00:5E:00:53:21、外側ならエッジノードの 00:00:5E:00:53:02。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、EAPOL は 0x888E。"],
        ["データ", 0, "PC の IP パケット（最大 1500 バイト）。外側なら IPv4・UDP・VXLAN と中身で、アンダーレイは MTU 9100。"],
        ["FCS", 32, "誤りを見つける検査値。区間ごとに付け直す。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー（PC のパケット、または VXLAN・LISP の外側）", src: [RFC(791, "IPv4"), RFC(7348, "VXLAN")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ふつうは 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度。エッジは中の値を外側に写すことが多い。"], ["全長", 16, "外側なら中のフレームと VXLAN・UDP を含めた長さ。中が 1500 なら 1550。"],
        ["識別子", 16, "断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）。VTEP は包んだパケットを分割しない。"],
        ["フラグメントオフセット", 13, "断片の位置。"], ["TTL", 8, "外側は中間ノードで1減る。中は VXLAN の中にいる間は変わらない。"],
        ["プロトコル", 8, "外側は UDP の 17（VXLAN も LISP の制御も UDP）。中の TCP は 6、ICMP は 1。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "外側は送る側の RLOC（例 172.16.0.2）、中は PC の 10.10.10.21。"], ["宛先IPアドレス", 32, "外側は相手の RLOC（例 172.16.0.10）、中は 10.10.20.31 や 10.20.0.10。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー（VXLAN の中で運ばれる PC のパケット）", src: [RFC(8200, "IPv6"), CVD],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れに付ける印。"], ["ペイロード長", 16, "基本ヘッダー40バイトの後ろの長さ。"],
        ["次ヘッダー", 8, "TCP は 6、ICMPv6（ping・近隣探索・RA）は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。PC は 64 で送る。"],
        ["送信元IPアドレス", 128, "PC の 2001:db8:88:10::21。どの階に移っても同じ。"], ["宛先IPアドレス", 128, "10階の PC の 2001:db8:88:20::31、または業務サーバーの 2001:db8:88:200::10。外側はアンダーレイの IPv4 の RLOC になる。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー（VXLAN の外側）", src: [RFC(768, "UDP"), RFC(7348, "VXLAN")],
      fields: [
        ["送信元ポート", 16, "中のパケットのヘッダーのハッシュからエッジが決める。中間ノードの ECMP で道を散らす材料。"],
        ["宛先ポート", 16, "4789（IANA が VXLAN に割り当てた番号）。LISP の制御なら 4342。"],
        ["長さ", 16, "UDP ヘッダー・VXLAN ヘッダー・中のフレームを合わせた長さ。"],
        ["チェックサム", 16, "VXLAN では 0 で送ってよい。"],
      ],
    },
    vxgpo: {
      title: "VXLAN-GPO ヘッダー（外側 UDP の後ろの8バイト）", src: [GPO, RFC(7348, "VXLAN"), CVD],
      fields: [
        ["G フラグ", 1, "1 ならグループポリシー ID の欄に送信元のグループが入っている。"],
        ["予約", 3, "0。"],
        ["I フラグ", 1, "1 なら VNI が有効（元の VXLAN と同じ印）。"],
        ["予約", 4, "0。"],
        ["D フラグ", 1, "Don't Learn。1 なら受け側の VTEP は送信元を学習しない。"],
        ["予約", 2, "0。"],
        ["A フラグ", 1, "Policy Applied。1 ならポリシーはもう当ててあるので、ほかの機器は当てない。"],
        ["予約", 3, "0。"],
        ["グループポリシー ID", 16, "送信元のグループの番号。SD-Access ではここに SGT（ノート PC は 4）を入れる。"],
        ["VNI", 24, "どの網かを表す番号。ここでは VN 社員の 4099。"],
        ["予約", 8, "0。"],
        ["元のフレーム", 0, "PC が出したフレーム（中の IPv4 または IPv6 のパケット）。"],
      ],
    },
    lispreg: {
      title: "LISP の Map-Register（UDP 4342 宛て）", src: [RFC(9301, "LISP のコントロールプレーン"), RFC(8060, "LISP の汎用アドレス形式 LCAF")],
      fields: [
        ["タイプ", 4, "3（Map-Register）。Map-Request は 1、Map-Reply は 2、Map-Notify は 4。"],
        ["P・S・I フラグ", 3, "P は「代わりに Map-Reply を返して」、S は LISP-SEC に対応、I は末尾に xTR-ID がある印。"],
        ["予約", 15, "0。"],
        ["E・T・a・R・M フラグ", 5, "M は「受け付けたら Map-Notify を返して」の印。"],
        ["レコード数", 8, "登録する EID の数。"],
        ["ナンス", 64, "要求と返事（Map-Notify）を結びつける乱数。"],
        ["鍵 ID・アルゴリズム ID", 16, "どの鍵とどの方式（HMAC-SHA-256-128 など）で認証データを計算したか。"],
        ["認証データ長", 16, "次の認証データの長さ。"],
        ["認証データ", 0, "共有した鍵で計算した値。合わなければ Map-Server は登録を捨てる。"],
        ["レコード TTL", 32, "この対応を覚えてよい時間（分）。"],
        ["ロケーター数・EID マスク長など", 32, "RLOC の数、EID のプレフィックス長（/32 や /128）、動作の印。"],
        ["予約・マップバージョン・EID の AFI", 32, "EID の種類を表す。SD-Access ではインスタンス ID を添える LCAF の形にする。"],
        ["EID プレフィックス", 0, "登録する端末の住所。例 10.10.10.21 や 2001:db8:88:10::21。"],
        ["優先度・重み", 32, "RLOC が複数あるときの使い分け（ユニキャストとマルチキャストで各8ビット）。"],
        ["フラグ・ロケーターの AFI", 32, "L は自分のロケーター、R は届く印。後ろの16ビットで RLOC の種類。"],
        ["ロケーター（RLOC）", 0, "エッジノードの Loopback0。例 172.16.0.2。"],
      ],
    },
  },
};
