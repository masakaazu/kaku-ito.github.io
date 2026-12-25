/*
  シナリオ25：コンテナ基盤（Kubernetes）で動く Web アプリに、那覇のスマホからアクセスする

  那覇の自宅のスマホから、東京のクラウドのリージョンにある Kubernetes のクラスターで動くショップのアプリ
  （app.example.jp）を開く。クラウドのロードバランサー（L4）→ NodePort と kube-proxy → Ingress コントローラー
  （TLS の終端）→ Service の名前を CoreDNS で引く → サービスメッシュのサイドカーどうしが mTLS でつなぎ、
  CNI の VXLAN のオーバーレイでほかのノードの Pod へ届ける。混んできたら HPA が Pod を増やし、
  新しい Pod はレジストリからコンテナイメージを取ってくる。特定のクラウド事業者や製品の名前は出さない。

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/k8s.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 に準じた example.jp）と、私設の 10/8・192.168/16 を使う。
  クラスターは IPv4／IPv6 のデュアルスタック。ノードのネットワーク 10.0.1.0/24、Pod のネットワーク 10.244.0.0/16
  （ノードごとに /24）、Service のネットワーク 10.96.0.0/12 はよく使われる初期値に合わせた例。
  IPv6 の Pod・Service のアドレスも 2001:db8::/32 から取った例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const K = (path, title) => ({ label: `Kubernetes 文書「${title}」`, href: `https://kubernetes.io/docs/${path}` });
const K_SVC = K("concepts/services-networking/service/", "Service");
const K_ING = K("concepts/services-networking/ingress/", "Ingress");
const K_INGC = K("concepts/services-networking/ingress-controllers/", "Ingress Controllers");
const K_VIP = K("reference/networking/virtual-ips/", "Virtual IPs and Service Proxies");
const K_DNS = K("concepts/services-networking/dns-pod-service/", "DNS for Services and Pods");
const K_DNSC = K("tasks/administer-cluster/dns-custom-nameservers/", "Customizing DNS Service（CoreDNS）");
const K_EPS = K("concepts/services-networking/endpoint-slices/", "EndpointSlices");
const K_HPA = K("tasks/run-application/horizontal-pod-autoscale/", "Horizontal Pod Autoscaling");
const K_NODEAS = K("concepts/cluster-administration/node-autoscaling/", "Node Autoscaling");
const K_DEP = K("concepts/workloads/controllers/deployment/", "Deployments");
const K_PROBE = K("concepts/configuration/liveness-readiness-startup-probes/", "Liveness, Readiness, and Startup Probes");
const K_DUAL = K("concepts/services-networking/dual-stack/", "IPv4/IPv6 dual-stack");
const K_LABEL = K("concepts/overview/working-with-objects/labels/", "Labels and Selectors");
const K_NET = K("concepts/services-networking/", "Services, Load Balancing, and Networking（ネットワークモデル）");
const K_SIDE = K("concepts/workloads/pods/sidecar-containers/", "Sidecar Containers");
const K_CTRL = K("concepts/architecture/controller/", "Controllers");
const K_METRICS = K("tasks/debug/debug-cluster/resource-metrics-pipeline/", "Resource metrics pipeline");
const K_IMG = K("concepts/containers/images/", "Images");
const ISTIO_SEC = { label: "Istio 文書「Security」（相互 TLS と SPIFFE の ID）", href: "https://istio.io/latest/docs/concepts/security/" };
const ISTIO_ARCH = { label: "Istio 文書「Architecture」（サイドカーのプロキシとコントロールプレーン）", href: "https://istio.io/latest/docs/ops/deployment/architecture/" };
const ISTIO_PORTS = { label: "Istio 文書「Application Requirements」（サイドカーが横取りするポート 15001・15006）", href: "https://istio.io/latest/docs/ops/deployment/application-requirements/" };
const ISTIO_TM = { label: "Istio 文書「Traffic Management」", href: "https://istio.io/latest/docs/concepts/traffic-management/" };
const SPIFFE = { label: "SPIFFE「SPIFFE Concepts」", href: "https://spiffe.io/docs/latest/spiffe-about/spiffe-concepts/" };
const OCI_DIST = { label: "Open Container Initiative「Distribution Specification」", href: "https://specs.opencontainers.org/distribution-spec/" };
const SIGSTORE = { label: "Sigstore 文書（コンテナイメージの署名と検証）", href: "https://docs.sigstore.dev/" };
const VETH = { label: "Linux man page「veth(4)」", href: "https://man7.org/linux/man-pages/man4/veth.4.html" };
const XFF = { label: "MDN「X-Forwarded-For」", href: "https://developer.mozilla.org/ja/docs/Web/HTTP/Headers/X-Forwarded-For" };
const VPC = { label: "AWS 文書「Amazon VPC とは」（クラウドの仮想ネットワークの例）", href: "https://docs.aws.amazon.com/vpc/latest/userguide/what-is-amazon-vpc.html" };
const SG = { label: "AWS 文書「セキュリティグループ」（クラウドの仮想ファイアウォールの例）", href: "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html" };
const K_SECRET = K("concepts/configuration/secret/", "Secrets");
const K_GW = K("concepts/services-networking/gateway/", "Gateway API");
const K_SPREAD = K("concepts/scheduling-eviction/topology-spread-constraints/", "Pod Topology Spread Constraints");
const K_NS = K("concepts/overview/working-with-objects/namespaces/", "Namespaces");
const K_RES = K("concepts/configuration/manage-resources-containers/", "Resource Management for Pods and Containers");
const K_SA = K("concepts/security/service-accounts/", "Service Accounts");
const COREDNS_K = { label: "CoreDNS 文書「kubernetes」プラグイン（TTL の既定は5秒）", href: "https://coredns.io/plugins/kubernetes/" };
const ISTIO_CB = { label: "Istio 文書「Circuit Breaking」", href: "https://istio.io/latest/docs/tasks/traffic-management/circuit-breaking/" };
const IPA_SYL = { label: "IPA「応用情報技術者試験 シラバス」中分類4", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" };

export default {
  id: "k8s",
  order: 25,
  title: "コンテナ基盤（Kubernetes）の Web アプリにアクセスする",
  lead: "那覇の自宅のスマホから、東京のクラウドで動く Kubernetes のアプリを開く。ロードバランサー・Ingress・Service・サイドカーの mTLS・VXLAN のオーバーレイを通って Pod に届き、混んだら Pod が自動で増えるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX と DNS）", place: "tokyo", line: 0 },
    { id: "edge", label: "クラウドのリージョン（入口）", place: "tokyo", line: 0 },
    { id: "cluster", label: "Kubernetes クラスター（ワーカーノード）", place: "tokyo", line: 1 },
    { id: "ctrl", label: "コントロールプレーンとレジストリ", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、IX とクラウドのリージョンは東京・大手町あたり）。
     lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅のスマホとプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とクラウドのリージョン（Kubernetes のクラスター）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。沖縄〜東京は海底ケーブルと基幹回線を通る
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    K_SVC, K_ING, K_INGC, K_VIP, K_DNS, K_DNSC, K_EPS, K_HPA, K_NODEAS, K_DEP, K_PROBE, K_DUAL, K_NET, K_SIDE, K_CTRL, K_METRICS, K_IMG,
    K_SECRET, K_GW, K_SPREAD, K_NS, K_RES, K_SA, COREDNS_K, ISTIO_SEC, ISTIO_ARCH, ISTIO_TM, ISTIO_CB, SPIFFE, OCI_DIST, SIGSTORE,
    RFC(7348, "VXLAN"), RFC(8446, "TLS 1.3"), RFC(7301, "ALPN"), RFC(9113, "HTTP/2"), RFC(9110, "HTTP の意味"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"),
    RFC(2131, "DHCP"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(1035, "DNS の仕組み"), RFC(3022, "NAPT"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "phone", l: "スマホ", full: "スマホ（ブラウザ）", zone: "home", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      v4: "192.168.1.20", v6: "2001:db8:1::20",
      r: "このシナリオの出発点。自宅の Wi-Fi につなぎ、ブラウザで https://app.example.jp/ を開く。相手がコンテナで動いていることはスマホからは見えない。",
      c: [
        {
          id: "ph-wifi", l: "無線LANへの接続", t: false, ly: "L2",
          d: "端末がアクセスポイントを見つけ、認証と暗号化の鍵の取り決めをしてから、IP アドレスの設定をもらうまでの手順。",
          s: [RFC(2131, "DHCP")],
          r: "まず自宅の無線 LAN ルーターにつなぎ、インターネットへ出られる状態にする。",
          c: [
            { id: "ph-dhcp", l: "DHCP", ly: "L7", ip: 4, v: "192.168.1.20 をもらう", r: "ルーターから IP アドレス・デフォルトゲートウェイ・DNS サーバーを借りる。", rel: ["rt-dhcpd"] },
            { id: "ph-slaac", l: "SLAAC", ly: "L3", ip: 6, v: "2001:db8:1::20", r: "ルーターの RA のプレフィックスから、自分で IPv6 アドレスを作る。", rel: ["rt-ra"] },
          ],
        },
        {
          id: "ph-stub", l: "スタブリゾルバー", ly: "L7",
          r: "app.example.jp の IP アドレスを、プロバイダのフルサービスリゾルバーに丸ごと頼んで調べる。",
          rel: ["resolver"],
          c: [
            { id: "ph-fqdn", l: "FQDN", ly: "L7", v: "app.example.jp.", r: "調べる名前。答えはクラスターの中の Pod ではなく、クラウドのロードバランサーのアドレスになる。" },
            { id: "ph-a", l: "Aレコード", ly: "L7", ip: 4, v: "app.example.jp → 192.0.2.80", r: "IPv4 アドレスを知りたいので A レコードを問い合わせる。", rel: ["auth-a"] },
            { id: "ph-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "app.example.jp → 2001:db8:80::80", r: "IPv6 アドレスを知りたいので AAAA レコードを問い合わせる。", rel: ["auth-aaaa"] },
          ],
        },
        {
          id: "ph-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
          r: "スマホの TLS の相手は、クラスターの中の Ingress コントローラー。ロードバランサーは TLS を解かずに通す。",
          rel: ["ing-tls"],
          c: [
            { id: "ph-tcp", l: "3ウェイハンドシェイク", ly: "L4", v: "50000 → 443", r: "TLS の前に TCP の SYN → SYN/ACK → ACK で接続を作る。相手は Ingress コントローラーの Pod まで届く。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "ph-sni", l: "SNI", t: false, ly: "TLS", v: "app.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。1つの IP アドレスに複数のサイトがあっても正しい証明書を選べる。", s: [RFC(6066, "TLS の拡張")], r: "Ingress コントローラーはこの名前を見て、app.example.jp の証明書を選ぶ。" },
            { id: "ph-alpn", l: "ALPN", t: false, ly: "TLS", v: "h2", d: "Application-Layer Protocol Negotiation。TLS の握手の中で、その上で使うアプリのプロトコル（HTTP/2 なら h2）を決める拡張。", s: [RFC(7301, "ALPN")], r: "ClientHello で h2 を申し出て、Ingress コントローラーが選ぶ。これで握手のあと すぐ HTTP/2 で話せる。", rel: ["ph-h2"] },
            { id: "ph-ecdh", l: "ECDH", ly: "TLS", r: "スマホと Ingress コントローラーが公開値を交換し、同じ鍵をそれぞれ計算する。鍵そのものはネットを流れない。" },
            {
              id: "ph-cert", l: "サーバ証明書", ly: "TLS", v: "SAN：app.example.jp", r: "Ingress コントローラーが出す証明書を、署名をたどって確かめる。", rel: ["ing-tls"],
              c: [{ id: "ph-root", l: "ルート証明書", ly: "TLS", r: "スマホの OS に最初から入っている信頼の起点。クラスターの中の mTLS の証明書とは別の、公開の認証局の系列。" }],
            },
            { id: "ph-tlsrec", l: "TLSレコード", t: false, ly: "TLS", d: "TLS が送るデータの単位。5バイトのヘッダーの後ろに暗号化された中身が続き、TLS 1.3 では外から見える種類はいつも application_data になる。", s: [RFC(8446, "TLS 1.3")], r: "暗号化された HTTP/2 はこの形で TCP に載る。ロードバランサーやクラウドの網からは中身が見えない。", c: [{ id: "hdr-tls", hdr: "tls" }] },
          ],
        },
        { id: "ph-h2", l: "HTTP/2", ly: "L7", v: "GET /  :authority app.example.jp", r: "1本の TCP 接続の中で、ページと画像などの要求を並べて送る。:authority（HTTP/1.1 の Host）で Ingress が行き先の Service を選ぶ。", rel: ["ing-rule"] },
        {
          id: "ph-pkt", l: "IPパケット", t: false, ly: "L3",
          d: "IP のヘッダーに送信元と宛先のアドレスを入れ、データを運ぶ単位。",
          s: [RFC(791, "IPv4"), RFC(8200, "IPv6")],
          r: "暗号化された TLS レコードは TCP に入り、さらに IP パケットに包まれて運ばれる。",
          c: [
            { id: "ph-ip4", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く20バイト（オプションなし）の欄。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.20（ルーターで 203.0.113.5 に変わる）、宛先 192.0.2.80。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "ph-ip6", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く40バイトの基本ヘッダー。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::20、宛先 2001:db8:80::80。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
            { id: "ph-udp", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけを持つ。", s: [RFC(768, "UDP")], r: "名前解決（DNS）は UDP 53 番。クラスターの中の VXLAN も UDP で包む。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "無線LANルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の無線 LAN とプロバイダの回線をつなぐルーター。アクセスポイント・DHCP サーバー・NAPT などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。スマホに設定を配り、外へ出るパケットの送信元を書き換える。",
      c: [
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.1.2〜100", r: "スマホに IP アドレス・デフォルトゲートウェイ・DNS サーバーを貸し出す。", rel: ["ph-dhcp"] },
        { id: "rt-ra", l: "RA（ルーター広告）", t: false, ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", d: "IPv6 のルーターが、LAN のプレフィックスや自分がデフォルトゲートウェイであることを知らせる ICMPv6 のメッセージ。", s: [RFC(4861, "IPv6 の近隣探索")], r: "スマホはこのプレフィックスで自分のアドレスを作る。", rel: ["ph-slaac"] },
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "スマホから見た家の出口。宛先がクラウドのアドレスなので、まずここへ渡す。" },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.20:50000 ⇔ 203.0.113.5:61001", r: "外へ出るとき送信元を 203.0.113.5 に書き換える。クラスターの Ingress から見える送信元もこのアドレスになる。", rel: ["ing-xff"] },
      ],
    },

    /* ---------------- ISP（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家から届いたパケットを、海底ケーブルと基幹回線を通して東京の IX へ送り出す。",
      c: [
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.5", v6: "2001:db8:1::/64", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "IPv4 は1つのアドレス、IPv6 は家の LAN 全体のプレフィックスをもらう。" },
        { id: "isp-bgp", l: "BGP", ly: "L3", r: "クラウドの AS が広告する 192.0.2.0/24・2001:db8:80::/48 への経路を BGP で知り、そちらへ送る。" },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（キャッシュ DNS サーバー）", zone: "isp", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "app.example.jp の IP アドレスを、ルートから順にたどって調べて返す。",
      c: [
        { id: "res-iter", l: "反復問い合わせ", ly: "L7", r: "ルート → .jp → example.jp の権威 DNS サーバーへと、紹介をたどって順に聞いていく。" },
        { id: "res-cache", l: "DNS キャッシュ", ly: "L7", r: "一度調べた答えを TTL の間覚えておき、ほかの利用者の同じ問い合わせにすぐ答える。", rel: ["auth-ttl"] },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "ix", l: "IX", full: "IX（インターネットエクスチェンジ）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。",
      s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }],
      r: "那覇のプロバイダから来たパケットを、クラウド事業者のネットワークへ渡す。",
      c: [
        { id: "ix-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダとクラウド事業者はそれぞれ別の AS。IX でつながる。" },
      ],
    },
    {
      id: "auth", l: "権威DNS", full: "権威 DNS サーバー（example.jp）", zone: "net", col: 0, row: 0, icon: "address-book", t: "権威 DNS サーバー",
      r: "example.jp の情報を持つ本人。app.example.jp の答えとして、クラウドのロードバランサーのアドレスを返す。",
      c: [
        { id: "auth-a", l: "Aレコード", full: "A レコード（app）", ly: "L7", ip: 4, v: "app.example.jp. IN A 192.0.2.80", r: "答えの IPv4 アドレス。クラウドのロードバランサーの仮想 IP アドレス。", rel: ["lb-vip"] },
        { id: "auth-aaaa", l: "AAAAレコード", full: "AAAA レコード（app）", ly: "L7", ip: 6, v: "app.example.jp. IN AAAA 2001:db8:80::80", r: "答えの IPv6 アドレス。", rel: ["lb-vip"] },
        { id: "auth-ttl", l: "TTL（DNS）", ly: "L7", v: "60", r: "答えを覚えておいてよい秒数。ロードバランサーを作り直してアドレスが変わってもすぐ伝わるよう、短めにする。" },
      ],
    },

    /* ---------------- クラウドのリージョン（東京） ---------------- */
    {
      id: "clb", l: "クラウドLB", full: "クラウドのロードバランサー（L4）", zone: "edge", col: 0, row: 1, icon: "arrows-split-2", t: "ロードバランサ",
      r: "クラスターの入口。TCP の接続を中身を見ずに、動いているワーカーノードの NodePort へ振り分ける。",
      c: [
        { id: "lb-vip", l: "仮想IPアドレス", full: "仮想 IP アドレス（VIP）", t: false, ly: "L3", v4: "192.0.2.80", v6: "2001:db8:80::80", d: "複数のサーバーの代表として外に見せる1つの IP アドレス。DNS はこのアドレスを答える。", s: [IPA_SYL], r: "スマホから見た相手はこのアドレス。裏で Pod が増えても減っても変わらない。" },
        { id: "lb-svc", l: "type: LoadBalancer", t: false, ly: "L4", v: "443 → NodePort 30443", d: "Kubernetes の Service の種類の1つ。クラスターの外のロードバランサー（クラウドのものなど）を自動で用意させ、その宛先として各ノードの NodePort を使う。", s: [K_SVC], r: "Ingress コントローラーの Service をこの種類にしておくと、クラウドがロードバランサーを作り、ノードの増減に合わせて振り分け先を直す。", rel: ["n1-nodeport"] },
        { id: "lb-l4", l: "L4 の負荷分散", t: false, ly: "L4", d: "IP アドレスとポート番号（TCP・UDP）だけを見て振り分ける負荷分散。HTTP の中身や TLS は解かないので速く、暗号はそのまま後ろへ届く。", s: [K_SVC, IPA_SYL], r: "TLS を解かずに TCP の接続ごとにノードを選ぶ。HTTP の中を見た振り分けは、後ろの Ingress コントローラーが受け持つ。", rel: ["ing-rule"] },
        { id: "lb-health", l: "ヘルスチェック", t: false, ly: "L4", d: "振り分け先のサーバーが動いているかを定期的に確かめること。応答しないサーバーには振り分けない。", s: [IPA_SYL], r: "各ノードの NodePort に定期的につなぎ、応答しないノードには送らない。" },
        { id: "lb-az", l: "アベイラビリティゾーン", ly: "L3", r: "ワーカーノードを東京リージョンの複数のゾーンに分けて置き、1つのデータセンターが止まっても残りのノードで受ける。", rel: ["lb-region"] },
        { id: "lb-region", l: "リージョン", ly: "L3", v: "東京", r: "クラスター全体が置かれた地域。那覇から近い東京を選ぶと、行き来の遅れ（RTT）が短くて済む。" },
        { id: "lb-sg", l: "セキュリティグループ", t: false, ly: "L4", v: "0.0.0.0/0・::/0 → TCP 443 許可", d: "クラウドの仮想マシンやロードバランサーに付ける仮想のファイアウォール。許可するポートと送信元を書き、返りの通信は自動で通す（ステートフル）。", s: [SG], r: "インターネットからは 443 番だけを入れ、ノードの NodePort にはロードバランサーからだけ届くようにする。" },
      ],
    },

    /* ---------------- Kubernetes クラスター（東京） ---------------- */
    {
      id: "node1", l: "ノード1", full: "ワーカーノード1（Ingress コントローラー）", zone: "cluster", col: 0, row: 1, icon: "server-2", t: "ワーカーノード",
      v4: "10.0.1.11", v6: "2001:db8:10:1::11",
      r: "Ingress コントローラーの Pod が動くマシン。ロードバランサーから届いた接続を kube-proxy の決まりで Pod に渡し、ほかのノードの Pod へは VXLAN で送る。",
      c: [
        { id: "n1-vpc", l: "VPC のサブネット", t: false, ly: "L3", v4: "10.0.1.0/24", v6: "2001:db8:10:1::/64", d: "クラウドの中に利用者ごとに作る仮想のネットワーク（VPC）を、さらに区切った範囲。仮想マシンはここからアドレスをもらう。", s: [VPC], r: "ノード1・ノード2はこの同じサブネットにいる。これが VXLAN を運ぶ下の網（アンダーレイ）になる。", rel: ["cni-under"] },
        { id: "n1-vnic", l: "仮想NIC", ly: "L2", v: "eth0：10.0.1.11", r: "ノード（仮想マシン）に付いた NIC。ロードバランサーからの接続も、VXLAN のパケットもここから出入りする。" },
        {
          id: "n1-kubeproxy", l: "kube-proxy", ly: "L4",
          r: "Service と EndpointSlice の情報を見て、ノードの iptables に「この宛先はこの Pod へ」という決まりを入れておく。パケットは kube-proxy のプロセスを通らず、カーネルの中で書き換わる。",
          rel: ["svc", "cp-api"],
          c: [
            { id: "n1-nodeport", l: "NodePort", t: false, ly: "L4", v: "30443（30000〜32767 から）", d: "Service をすべてのノードの同じポート番号で受けられるようにする Kubernetes の仕組み。どのノードに届いても、Service の Pod へ渡される。", s: [K_SVC], r: "クラウドのロードバランサーはこのポート宛てに送る。Ingress コントローラーの Pod がほかのノードにいても届く。", rel: ["lb-svc"] },
            { id: "n1-dnat", l: "iptables の DNAT", t: false, ly: "L3", v: "10.0.1.11:30443 → 10.244.1.7:443", d: "Linux のパケットフィルタ（netfilter／iptables）で、宛先の IP アドレスとポート番号を書き換えること。kube-proxy の iptables モードは、Service 宛てのパケットの宛先を Pod の1つに書き換える。", s: [K_VIP], r: "NodePort 宛てのパケットの宛先を、Ingress コントローラーの Pod の IP アドレスに書き換える。Pod が複数あれば確率で1つ選ぶ。" },
            { id: "n1-conntrack", l: "コネクション追跡", full: "コネクション追跡（conntrack）", t: false, ly: "L4", d: "Linux のカーネルが、通っている接続ごとにアドレスとポートの組と、した書き換えを覚えておく仕組み。返りのパケットを逆に書き換えるのに使う。", s: [K_VIP], r: "最初の SYN で選んだ Pod を覚え、同じ接続の続きと返りのパケットを同じように（逆向きに）書き換える。", rel: ["n1-dnat"] },
          ],
        },
        {
          id: "ing", l: "Ingress コントローラー", t: false, ly: "L7", v4: "Pod 10.244.1.7", v6: "Pod 2001:db8:244:1::7",
          d: "Kubernetes の Ingress（HTTP の名前やパスで Service へ振り分ける決まり）を読んで、そのとおりに動くリバースプロキシ。Pod として動き、ロードバランサーの後ろでクラスターの入口になる。",
          s: [K_ING, K_INGC],
          r: "スマホの TLS を終わらせ、Host とパスを見て、どの Service に渡すかを決める。",
          rel: ["svc"],
          c: [
            { id: "ing-tls", l: "TLS の終端", t: false, ly: "TLS", d: "クライアントとの TLS を、アプリより手前の機器やプロキシで終わらせて復号すること。後ろは復号された中身を見て振り分けられる。", s: [K_ING, RFC(8446, "TLS 1.3")], r: "Secret に入れた app.example.jp の証明書と秘密鍵を使い、ここで TLS を解く。", rel: ["ph-tls", "ph-cert", "ing-secret"] },
            { id: "ing-secret", l: "Secret", t: false, ly: "TLS", v: "kubernetes.io/tls 型", d: "パスワード・鍵・証明書などの秘密の値を、Pod の定義と分けて置いておく Kubernetes の資源。使う Pod だけに渡せる。", s: [K_SECRET], r: "app.example.jp の証明書と秘密鍵を入れておく。Ingress のルールの tls 欄からこの名前を指す。" },
            { id: "ing-rule", l: "Ingress のルール", t: false, ly: "L7", v: "app.example.jp  /  → Service web:80", d: "Ingress に書く「この名前とパスへの HTTP は、この Service のこのポートへ」という決まり。", s: [K_ING], r: "Host（:authority）が app.example.jp でパスが / なら、Service の web へ渡す。", rel: ["ph-h2", "svc"] },
            { id: "ing-rproxy", l: "リバースプロキシ", ly: "L7", r: "スマホの代わりに、後ろの Pod へ新しい接続を作って要求を取り次ぐ。アプリの Pod はインターネットに直接さらされない。" },
            { id: "ing-gw", l: "Gateway API", t: false, ly: "L7", d: "Ingress の後を継ぐ、クラスターの入口の経路を決める Kubernetes の API。入口の管理者とアプリの担当者で役割を分けて書ける。Ingress の機能は凍結され、新しい機能はこちらに入る。", s: [K_GW, K_ING], r: "このシナリオでは Ingress で書いたが、同じ振り分けを Gateway と HTTPRoute でも書ける。" },
            { id: "ing-xff", l: "X-Forwarded-For", t: false, ly: "L7", v: "X-Forwarded-For: 203.0.113.5", d: "プロキシを通るとき、元のクライアントの IP アドレスを書き足していく HTTP のヘッダー。後ろのサーバーは送信元がプロキシに見えるので、これで元の利用者を知る。", s: [XFF], r: "アプリから見ると相手は Ingress の Pod。スマホ（NAPT のあとの 203.0.113.5）のアドレスはこのヘッダーで伝える。", rel: ["rt-napt"] },
          ],
        },
        {
          id: "svc", l: "Service", ly: "L4",
          r: "web の Pod が何個に増えても入れ替わっても、変わらない名前（web.shop.svc.cluster.local）とアドレスで呼べるようにする。",
          rel: ["dns-svc", "n1-kubeproxy"],
          c: [
            { id: "svc-cip", l: "ClusterIP", t: false, ly: "L3", v4: "10.96.45.10", v6: "2001:db8:96::45:10", d: "Service に割り当てる、クラスターの中だけで通じる仮想の IP アドレス。どの機器のインタフェースにも付いておらず、kube-proxy などがこの宛先を Pod のアドレスに書き換える。", s: [K_SVC, K_VIP], r: "web の Service の住所。サイドカーのない Pod からなら、kube-proxy の決まりでここから Pod に書き換わる。" },
            { id: "svc-sel", l: "ラベルセレクター", t: false, ly: "L7", v: "app=web", d: "Kubernetes の資源に付けたラベル（キーと値）で、対象を選ぶ条件。Service はこれに合う Pod を自分の行き先にする。", s: [K_LABEL], r: "app=web のラベルを持つ Pod が、web の Service の行き先になる。" },
            { id: "svc-eps", l: "EndpointSlice", t: false, ly: "L3", v: "10.244.2.15:8080 ほか", d: "Service の行き先になっている Pod の IP アドレスとポート、準備ができているか（ready）を並べた Kubernetes の資源。kube-proxy やサービスメッシュはこれを見て送り先を決める。", s: [K_EPS], r: "準備のできた web の Pod だけが並ぶ。Pod が増えると、ここに自動で足される。", rel: ["web-ready"] },
          ],
        },
        {
          id: "sc1", l: "サイドカー", full: "サイドカーのプロキシ（Ingress 側）", t: false, ly: "L7",
          d: "Pod の中で、アプリのコンテナの横に一緒に置くコンテナ。サービスメッシュでは、Pod に出入りする通信を横取りして、暗号化・振り分け・再試行・計測を引き受けるプロキシをサイドカーとして置く。",
          s: [K_SIDE, ISTIO_ARCH],
          r: "Ingress コントローラーの Pod に一緒に入っていて、web へ向かう通信を横取りし、相手の Pod を選んで mTLS で送る。",
          rel: ["sc2", "mesh-cp"],
          c: [
            { id: "mesh", l: "サービスメッシュ", ly: "L7", r: "アプリを変えずに、Pod どうしの通信の暗号化・経路の制御・監視を、全部の Pod の横のプロキシにまとめて任せる。" },
            { id: "sc-redirect", l: "通信の横取り", t: false, ly: "L4", v: "外向き 15001・内向き 15006（Istio の例）", d: "Pod のネットワークの名前空間の中の iptables で、アプリが出す通信と Pod に届く通信を、同じ Pod の中のプロキシのポートへ向け直すこと。", s: [ISTIO_PORTS], r: "Ingress コントローラーは ClusterIP 宛てに送ったつもりでも、実際にはまずサイドカーが受け取る。" },
            { id: "sc-ep", l: "エンドポイントの選択", t: false, ly: "L4", v: "→ 10.244.2.15:8080", d: "サービスメッシュのプロキシが、メッシュのコントロールプレーンから受け取った Pod の一覧（エンドポイント）の中から、送る先を自分で選ぶこと。", s: [ISTIO_TM], r: "サイドカーは ClusterIP のままにせず、web の Pod の IP アドレスを自分で選ぶ。だから kube-proxy の書き換えはこの区間では使わない。", rel: ["svc-eps"] },
            { id: "sc-rr", l: "ラウンドロビン", tc: ["ccna"], ly: "L7", r: "web の Pod が複数あれば、要求ごとに順番に送る先を替える（メッシュの設定で、空いている順などにもできる）。" },
            {
              id: "mtls", l: "mTLS", full: "mTLS（相互 TLS 認証）", t: false, ly: "TLS",
              d: "TLS で、サーバーだけでなくクライアントも証明書を出し、両方が相手を確かめ合うやり方。TLS 1.3 では、サーバーが CertificateRequest で求めたときにクライアントが証明書を送る。",
              s: [RFC(8446, "TLS 1.3"), ISTIO_SEC],
              r: "サイドカーどうしが互いの証明書を確かめてから暗号化する。同じクラスターの中でも、つなぐ相手が本当に web かを毎回確かめる。",
              rel: ["sc2"],
              c: [
                { id: "mtls-cert", l: "クライアント証明書", ly: "TLS", r: "Ingress 側のサイドカーも証明書を出す。web 側はこれで「Ingress コントローラーから来た」と分かる。" },
                { id: "mtls-id", l: "ワークロードの ID", full: "ワークロードの ID（SPIFFE ID）", t: false, ly: "TLS", v: "spiffe://cluster.local/ns/shop/sa/web", d: "動いているソフトウェア（ワークロード）を見分ける名前を URI で表す決まり（SPIFFE）。証明書の SAN に入れて、IP アドレスではなくこの名前で相手を確かめる。", s: [SPIFFE, ISTIO_SEC], r: "Pod の IP アドレスは入れ替わるので、名前空間 shop・サービスアカウント web という ID で相手を確かめる。" },
                { id: "mtls-x509", l: "X.509", ly: "TLS", v: "SAN（URI）：spiffe://…", r: "サイドカーの証明書もふつうの X.509 の形。相手の名前は DNS 名ではなく SAN の URI 欄に入る。" },
                { id: "mtls-zt", l: "ゼロトラスト", ly: "TLS", r: "「クラスターの中だから安全」とは考えず、Pod どうしの通信も全部認証して暗号化する。" },
              ],
            },
            { id: "sc-retry", l: "再試行とタイムアウト", t: false, ly: "L7", v: "タイムアウト 3秒・再試行 2回の例", d: "サービスメッシュのプロキシが、決めた時間内に応答がなければ打ち切り、失敗した要求を別の宛先へ送り直す機能。アプリに手を入れずに設定で決められる。", s: [ISTIO_TM], r: "web の Pod が1つ落ちても、サイドカーが別の Pod へ送り直すので、スマホにはエラーが見えにくい。" },
            { id: "sc-cb", l: "サーキットブレーカー", t: false, ly: "L7", d: "失敗が続く宛先や混みすぎた宛先への送信を一時的に止め、障害がほかへ広がる（連鎖する）のを防ぐ仕組み。", s: [ISTIO_CB], r: "エラーを返し続ける Pod をしばらく送り先から外し、ほかの Pod で受ける。" },
            { id: "sc-obs", l: "オブザーバビリティ", ly: "L7", r: "サイドカーは要求ごとの応答時間・エラー数を数え、トレースの ID を付けて送る。どの Pod で遅くなったかを後から追える。" },
          ],
        },
        {
          id: "cni", l: "CNI", ly: "L2",
          r: "Pod ができるたびに、Pod に IP アドレスを付け、ノードをまたいで Pod どうしが NAT なしで話せる網（オーバーレイ）につなぐ。",
          rel: ["n2-vtep"],
          c: [
            { id: "cni-model", l: "ネットワークモデル", full: "Kubernetes のネットワークモデル", t: false, ly: "L3", d: "Kubernetes の網の決まり。Pod はそれぞれクラスターで一意の IP アドレスを持ち、どのノードの Pod どうしも NAT なしで直接通信できなければならない。CNI のプラグインがこれを実現する。", s: [K_NET], r: "ノード1の Pod 10.244.1.7 は、ノード2の Pod 10.244.2.15 にそのまま宛先を書いて送れる。" },
            { id: "cni-cidr", l: "Pod のアドレス範囲", t: false, ly: "L3", v4: "ノード1：10.244.1.0/24", v6: "ノード1：2001:db8:244:1::/64", d: "ノードごとに割り当てられた、そのノードの Pod に配るアドレスの範囲（Pod CIDR）。宛先の範囲を見れば、どのノードの Pod かが分かる。", s: [K_NET, K_DUAL], r: "10.244.2.0/24 はノード2の範囲なので、ノード2の VTEP へ包んで送ればよいと分かる。" },
            { id: "vtep1", l: "VTEP", ly: "L2", v: "10.0.1.11", r: "Pod が出したフレームを VXLAN で包む入口。外側の送信元はノード1、宛先はノード2のアドレスになる。", rel: ["n2-vtep"] },
            {
              id: "vxlan", l: "VXLAN", ly: "L2", v: "UDP 4789（CNI によっては 8472）",
              r: "Pod どうしのフレームを丸ごと UDP に包み、ノードの網（VPC）の上を運ぶ。VPC は Pod のアドレスを知らなくてよい。",
              c: [
                { id: "vxlan-encap", l: "カプセル化", tc: ["ccna"], ly: "L2", r: "Pod どうしのフレームの外側に、ノードの IP・UDP・VXLAN のヘッダーを付けて運び、相手のノードで外す。" },
                { id: "vxlan-vni", l: "VNI", ly: "L2", v: "VNI 1", r: "このクラスターの Pod の網を表す番号。" },
                { id: "vxlan-hdr", l: "VXLAN ヘッダー", t: false, ly: "L2", d: "VXLAN で包むときに、外側の UDP の後ろ・元のフレームの前に付ける8バイトのヘッダー。I フラグと 24 ビットの VNI を持つ。", s: [RFC(7348, "VXLAN")], r: "外側 Ethernet＋IPv4＋UDP＋VXLAN で 50 バイト増える。", c: [{ id: "hdr-vxlan", hdr: "vxlan" }] },
              ],
            },
            { id: "cni-dual", l: "デュアルスタック", ly: "L3", r: "Pod と Service に IPv4 と IPv6 の両方のアドレスを付ける。スマホが IPv6 で来ても、クラスターの中を IPv6 のまま進める。" },
            { id: "cni-overlay", l: "オーバーレイ", tc: ["ccna"], ly: "L3", v: "10.244.0.0/16", r: "ノードの網の上に、トンネルで作った Pod 用の網。Pod のアドレスはこの網の中だけで通じる。" },
            { id: "cni-under", l: "アンダーレイ", ly: "L3", v: "10.0.1.0/24", r: "VXLAN のパケットを実際に運ぶ、ノードどうしの VPC の網。", rel: ["n1-vpc"] },
            { id: "cni-mtu", l: "MTU", ly: "L2", v: "Pod 側 1450（1500 − 50）", r: "VXLAN で 50 バイト増える分、Pod の MTU を小さくしておき、包んだあとも VPC の 1500 に収める。" },
            { id: "cni-netpol", l: "NetworkPolicy", t: "コンテナオーケストレーションのアクセス制御", ly: "L4", v: "web へは Ingress の Pod から 8080 だけ許可", r: "Pod の間の通信を、ラベルとポートで許したものだけに絞る。メッシュの認証と重ねて守る。" },
          ],
        },
      ],
    },
    {
      id: "node2", l: "ノード2", full: "ワーカーノード2（web アプリ）", zone: "cluster", col: 1, row: 1, icon: "server-2", t: false,
      v4: "10.0.1.12", v6: "2001:db8:10:1::12",
      d: "Kubernetes で、Pod（コンテナ）を実際に動かすマシン。ここではクラウドの仮想マシンで、別のアベイラビリティゾーンに置いた2台目。",
      s: [K_NET],
      r: "web アプリの Pod が動くマシン。VXLAN を外して Pod に渡し、kubelet が Pod を起動して見張る。",
      c: [
        {
          id: "n2-vm", l: "仮想マシン", ly: "L7", v: "4 vCPU・16 GB の例",
          r: "ワーカーノードはクラウドの仮想マシン。その上でさらにコンテナを動かす二重の仮想化になる。",
          c: [{ id: "n2-hv", l: "ハイパーバイザー", ly: "L7", r: "クラウドの物理サーバーの上で、ノードの仮想マシンを動かしている。利用者からは見えない。" }],
        },
        { id: "n2-vtep", l: "VTEP", full: "VTEP（外す側）", ly: "L2", v: "10.0.1.12", r: "UDP の VXLAN を受け取って外側のヘッダーを外し、中の Pod 宛てのフレームを取り出す。", rel: ["vtep1"] },
        { id: "n2-veth", l: "veth ペア", t: false, ly: "L2", v: "eth0（Pod の中）⇔ vethXXXX（ノード側）", d: "Linux の仮想のイーサネットの組。片方に送ったフレームがもう片方から出てくる。片方をコンテナのネットワークの名前空間に入れて、ノードとつなぐのに使う。", s: [VETH], r: "VXLAN から取り出したフレームを、この管を通して web の Pod の eth0 へ渡す。" },
        {
          id: "web", l: "Pod", full: "Pod（web アプリ）", ly: "L7", v4: "10.244.2.15", v6: "2001:db8:244:2::f",
          r: "web アプリのコンテナとサイドカーのコンテナが、同じ IP アドレスとネットワークを分け合って動く単位。",
          rel: ["svc-sel"],
          c: [
            {
              id: "web-ctr", l: "コンテナ", ly: "L7", v: "アプリは 8080 番で待つ",
              r: "web アプリが動く箱。ノードの OS のカーネルを分け合いながら、ほかの Pod とは見えるものと使える資源を分ける。",
              c: [
                { id: "web-ns", l: "名前空間", ly: "L7", r: "Pod ごとにネットワークのインタフェース・ルーティングテーブル・iptables を分ける。サイドカーの横取りの決まりもこの中だけに効く。" },
                { id: "web-cg", l: "cgroups", ly: "L7", v: "CPU 500m・メモリ 512Mi", r: "Pod が使える CPU とメモリの上限を決める。HPA はこの要求量に対する使用率を見る。", rel: ["hpa"] },
                { id: "web-cv", l: "コンテナ型仮想化", ly: "L7", r: "仮想マシンと違いゲスト OS を持たないので、数秒で起動でき、混んだときにすぐ増やせる。" },
              ],
            },
            { id: "sc2", l: "サイドカー", full: "サイドカーのプロキシ（web 側）", t: false, ly: "TLS", d: "Pod の中で、アプリのコンテナの横に一緒に置くコンテナ。サービスメッシュでは、Pod に出入りする通信を横取りするプロキシ。", s: [K_SIDE, ISTIO_ARCH], r: "届いた mTLS を解いて相手の ID を確かめ、許された相手なら localhost:8080 のアプリへ渡す。", rel: ["mtls", "sc1"] },
            { id: "web-sa", l: "サービスアカウント", t: false, ly: "L7", v: "shop 名前空間の web", d: "Kubernetes で、人ではなく Pod（の中のプロセス）に与える ID。API を使う権限や、サービスメッシュの証明書の名前の元になる。", s: [K_SA, ISTIO_SEC], r: "web の Pod はサービスアカウント web で動く。サイドカーの証明書の SPIFFE ID はこれから作られる。", rel: ["mtls-id"] },
            { id: "web-kns", l: "Kubernetes の名前空間", t: false, ly: "L7", v: "shop", d: "1つのクラスターの資源を、チームやアプリごとに分けて名前が重ならないようにする Kubernetes の区切り。Linux の名前空間とは別のもの。", s: [K_NS], r: "ショップのアプリは shop にまとめる。Service の DNS 名や SPIFFE ID にもこの名前が入る。", rel: ["dns-svc"] },
            { id: "web-res", l: "HTTPレスポンス", t: false, ly: "L7", v: "200 OK", d: "サーバーが要求に答えるメッセージ。ステータスコード、ヘッダー、本文からなる。", s: [RFC(9110, "HTTP の意味")], r: "アプリが作ったページ。サイドカー・Ingress を通ってスマホに返る。" },
            { id: "web-ready", l: "レディネスプローブ", t: false, ly: "L7", v: "GET /healthz → 200", d: "kubelet がコンテナに定期的に問い合わせ、要求を受けられる状態かを確かめる仕組み。失敗している Pod は Service の行き先から外される。", s: [K_PROBE], r: "起動したての Pod は、準備ができるまで EndpointSlice で ready にならず、要求が来ない。", rel: ["svc-eps"] },
            { id: "web-live", l: "ライブネスプローブ", t: false, ly: "L7", d: "kubelet がコンテナの生き死にを定期的に確かめ、応答しなくなったコンテナを再起動させる仕組み。", s: [K_PROBE], r: "アプリが固まったら kubelet がコンテナを作り直す。" },
            { id: "web-sl", l: "ステートレス", ly: "L7", r: "Pod はいつ増えても消えてもよいように、ログインの状態などは Pod の中に持たず、外の DB やキャッシュに置く。" },
            { id: "web-ms", l: "マイクロサービスアーキテクチャ", ly: "L7", r: "web は注文・在庫などの小さなサービスの1つ。サービスどうしも Service の名前とサイドカーの mTLS で呼び合う。" },
          ],
        },
        {
          id: "kubelet", l: "kubelet", ly: "L7",
          r: "このノードに割り当てられた Pod を、コンテナランタイムに頼んで起動し、プローブで見張り、状態を kube-apiserver に知らせ続ける。",
          rel: ["cp-api"],
          c: [
            { id: "kl-rt", l: "コンテナランタイム", ly: "L7", r: "kubelet に頼まれて、イメージを取ってきてコンテナを起動する。" },
            { id: "kl-img", l: "コンテナイメージ", ly: "L7", v: "registry.example.jp/shop/web:1.4.2", r: "web アプリとライブラリを固めたもの。タグではなくダイジェスト（sha256）で指すと、中身が入れ替わらない。", rel: ["reg-digest"] },
          ],
        },
      ],
    },
    {
      id: "coredns", l: "CoreDNS", full: "CoreDNS（クラスターの DNS）", zone: "cluster", col: 0, row: 0, icon: "address-book", t: false,
      v4: "10.96.0.10", v6: "2001:db8:96::a",
      d: "Kubernetes でクラスターの中の名前解決をする DNS サーバー。Pod として動き、Service の名前を ClusterIP に変えて答える。",
      s: [K_DNSC, K_DNS, COREDNS_K],
      r: "Ingress コントローラーが web.shop.svc.cluster.local を問い合わせると、web の Service の ClusterIP を答える。",
      c: [
        { id: "dns-svc", l: "Service の DNS 名", t: false, ly: "L7", v4: "web.shop.svc.cluster.local → 10.96.45.10", v6: "web.shop.svc.cluster.local → 2001:db8:96::45:10", d: "Kubernetes が Service ごとに付ける「Service名.名前空間.svc.クラスターのドメイン」の形の名前。ClusterIP の Service なら A／AAAA レコードで ClusterIP を返す。", s: [K_DNS], r: "Pod の数や IP アドレスが変わっても、この名前と ClusterIP は変わらない。", rel: ["svc-cip"] },
        { id: "dns-ttl", l: "TTL（DNS）", full: "TTL（CoreDNS の答え）", ly: "L7", v: "5", r: "Service の答えは5秒しか覚えさせない。Service が作り直されても、すぐ新しい答えに変わる。" },
        { id: "dns-ndots", l: "ndots", t: false, ly: "L7", v: "options ndots:5", d: "resolv.conf の設定。名前に含まれる「.」がこの数より少ないと、検索ドメインを足した名前から先に試す。Kubernetes の Pod では 5 が初期値。", s: [K_DNS], r: "web.shop.svc.cluster.local のように最後に「.」を付けない名前は、まず検索ドメインを足して試すので問い合わせが増えることがある。", rel: ["dns-search"] },
        { id: "dns-search", l: "検索ドメイン", t: false, ly: "L7", v: "search shop.svc.cluster.local svc.cluster.local cluster.local", d: "短い名前を問い合わせたとき、後ろに順に足して試すドメイン名の並び。Kubernetes は Pod の /etc/resolv.conf に書き込む。", s: [K_DNS], r: "同じ名前空間の Pod からは、単に web と書くだけで web.shop.svc.cluster.local が引ける。" },
      ],
    },

    /* ---------------- コントロールプレーンとレジストリ（東京） ---------------- */
    {
      id: "cp", l: "コントロールプレーン", zone: "ctrl", col: 0, row: 1, icon: "server-cog", t: "コントロールプレーン", tc: ["ccna"],
      r: "クラスターのあるべき姿（Pod を何個、どこで動かすか）を覚え、実際の様子をそれに近づけ続ける。利用者の要求そのものは通らない。",
      c: [
        {
          id: "cp-k8s", l: "Kubernetes", ly: "L7", r: "このクラスターを動かすオーケストレーションのソフト。ノード・Pod・Service をまとめて管理する。",
          c: [
            { id: "cp-orch", l: "オーケストレーター", ly: "L7", r: "「web を5個」と宣言するだけで、置くノードを決め、落ちたら作り直して数を保つ。" },
            { id: "cp-loop", l: "コントロールループ", t: false, ly: "L7", d: "あるべき状態（宣言）と実際の状態を見比べ、差があれば近づける操作を繰り返す仕組み。Kubernetes のコントローラーはみなこの形で動く。", s: [K_CTRL], r: "Deployment のコントローラーは、Pod が5個より少なければ足し、多ければ消す。" },
          ],
        },
        { id: "cp-api", l: "kube-apiserver", ly: "L7", v: "HTTPS 6443", r: "すべての操作と状態の窓口。kubelet・kube-proxy・HPA もここを通して読み書きする。", rel: ["kubelet", "n1-kubeproxy"] },
        { id: "cp-etcd", l: "etcd", ly: "L7", r: "Deployment・Service・EndpointSlice などの全部の情報をためておく。" },
        {
          id: "cp-sched", l: "kube-scheduler", ly: "L7", r: "増えた Pod を、CPU とメモリに空きがあり、ゾーンが偏らないノードに割り当てる。",
          c: [
            { id: "sched-req", l: "リソース要求", full: "リソース要求（requests）", t: false, ly: "L7", v: "cpu: 500m・memory: 512Mi", d: "コンテナが使う予定の CPU・メモリの量。スケジューラーはこの合計が収まるノードだけを選び、HPA の使用率もこの値に対する割合で数える。", s: [K_RES], r: "ノードの空きがこの量より少なければ、そのノードには置かない。", rel: ["web-cg"] },
            { id: "sched-spread", l: "トポロジー分散", full: "Pod のトポロジー分散の制約", t: false, ly: "L7", d: "Pod をゾーンやノードにまんべんなく散らすよう、スケジューラーに求める決まり。1つのゾーンが止まっても全部の Pod が消えないようにする。", s: [K_SPREAD], r: "web の Pod を東京リージョンの複数のゾーンに散らして置く。", rel: ["lb-az"] },
          ],
        },
        {
          id: "cp-dep", l: "Deployment", t: false, ly: "L7", v: "replicas: 3 → 5",
          d: "同じ Pod を何個動かすか（レプリカ数）と、使うイメージを宣言しておく Kubernetes の資源。数が足りなければ作り、更新のときは少しずつ入れ替える。",
          s: [K_DEP, K_CTRL],
          r: "web の Pod を何個動かすかの宣言。HPA がこの数を書き換える。",
          c: [
            { id: "cp-rolling", l: "ローリングアップデート", ly: "L7", r: "新しいイメージにするとき、Pod を少しずつ入れ替え、利用者の要求を止めない。" },
            { id: "cp-canary", l: "カナリアリリース", ly: "L7", r: "サービスメッシュの重み付けで、新しい版の Pod にまず 5% だけ送って様子を見る。" },
            { id: "cp-iac", l: "IaC", ly: "L7", r: "Deployment や Service は YAML のコード（マニフェスト）で書き、リポジトリで管理して同じ環境を作り直せるようにする。" },
          ],
        },
        {
          id: "hpa", l: "HPA", full: "HPA（Pod の水平オートスケール）", t: false, ly: "L7", v: "CPU 使用率の目標 70%",
          d: "Horizontal Pod Autoscaler。Pod の CPU 使用率などを定期的に見て、目標に合うように Deployment のレプリカ数を自動で増減する Kubernetes の仕組み。必要な数は「今の数 × 今の値 ÷ 目標値」を切り上げて求める。",
          s: [K_HPA],
          r: "混んで平均の CPU 使用率が目標を超えたら Pod を増やし、空いたら減らす。",
          c: [
            { id: "hpa-so", l: "スケールアウト", ly: "L7", v: "3 × 115% ÷ 70% → 5個", r: "Pod の数を増やして処理を分け合う。1つの Pod を大きくするスケールアップとは違う。" },
            { id: "hpa-si", l: "スケールイン", ly: "L7", r: "空いてきたら Pod を減らす。急に減らしすぎないよう、既定では5分の様子見（安定化ウィンドウ）をはさむ。" },
            { id: "hpa-metrics", l: "メトリクスサーバー", t: false, ly: "L7", d: "各ノードの kubelet から Pod とノードの CPU・メモリの使用量を集め、Kubernetes の API で見せる部品。HPA はこの値を使う。", s: [K_METRICS], r: "HPA に、web の Pod の今の CPU 使用率を渡す。" },
            { id: "hpa-ca", l: "ノードの自動追加", full: "ノードのオートスケール（Cluster Autoscaler など）", t: false, ly: "L7", d: "割り当て先のノードが足りず置けない Pod があるとき、クラウドに仮想マシンを頼んでノードを足し、空いたら減らす仕組み。", s: [K_NODEAS], r: "Pod を増やしてもノードに空きがなければ、ノードそのものを足す。" },
          ],
        },
        { id: "mesh-cp", l: "メッシュのコントロールプレーン", t: false, ly: "L7", d: "サービスメッシュで、各サイドカーに送り先の一覧・経路の決まり・証明書を配る部品。利用者の通信そのものは通らない。", s: [ISTIO_ARCH, ISTIO_SEC], r: "サイドカーに web の Pod の一覧を配り、短い期限（例：24時間）の証明書を自動で発行・更新する。", rel: ["sc1", "sc2"] },
      ],
    },
    {
      id: "registry", l: "レジストリ", full: "コンテナレジストリ", zone: "ctrl", col: 0, row: 0, icon: "package", t: "レジストリ",
      r: "web アプリのコンテナイメージを置いておき、新しい Pod を起動するノードに配る。",
      c: [
        { id: "reg-pull", l: "イメージの取得", full: "イメージの取得（pull）", t: false, ly: "L7", v: "GET /v2/shop/web/manifests/1.4.2", d: "コンテナランタイムが、レジストリから HTTPS の API でイメージの目次（マニフェスト）と中身の層（レイヤー）を取ってくること。決まりは OCI の Distribution Specification。", s: [OCI_DIST, K_IMG], r: "ノード2の kubelet に頼まれたランタイムが、まだ持っていない層だけを取ってくる。" },
        { id: "reg-tag", l: "タグ", full: "イメージのタグ", t: false, ly: "L7", v: "1.4.2", d: "イメージに付ける人が読める名前（版の番号など）。同じタグを別の中身に付け替えられるので、中身を固定するにはダイジェストを使う。", s: [K_IMG], r: "版を人に分かりやすく示す。Deployment ではダイジェストも合わせて書く。" },
        { id: "reg-digest", l: "ダイジェスト", full: "イメージのダイジェスト", t: false, ly: "L7", v: "sha256:…", d: "イメージの中身から計算したハッシュ値。中身が1ビットでも変わると値が変わるので、イメージを正確に指し、改ざんを見つけられる。", s: [OCI_DIST, K_IMG], r: "取ってきた層のハッシュ値を確かめてから使う。", rel: ["kl-img"] },
        { id: "reg-sign", l: "イメージの署名", t: false, ly: "L7", d: "コンテナイメージに作った人のデジタル署名を付け、使う前に検証すること。信頼できる作り手のもので、書き換えられていないことを確かめる。", s: [SIGSTORE], r: "署名を確かめられないイメージはクラスターで動かさないようにする。" },
        { id: "reg-sec", l: "コンテナセキュリティ", ly: "L7", r: "イメージを置くときに脆弱性を検査し、重い脆弱性のあるイメージは配らない。" },
        { id: "reg-sbom", l: "SBOM", ly: "L7", r: "イメージに入っているライブラリと版の一覧。新しい脆弱性が見つかったとき、どのイメージが当たるかをすぐ調べられる。" },
        { id: "reg-docker", l: "Docker", ly: "L7", r: "開発者が Dockerfile からイメージを作る代表的な道具。作ったイメージは OCI の形なので、Kubernetes のランタイムでそのまま動く。" },
        { id: "reg-cicd", l: "CI/CD", ly: "L7", r: "コードを変えるとテストしてイメージを作り、レジストリに置いて、Deployment のイメージを書き換えるまでを自動で行う。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["isprt", "ix"], ["ix", "auth"], ["ix", "clb"],
    ["clb", "node1"], ["clb", "node2"], ["node1", "node2"], ["node1", "coredns"],
    ["node1", "cp"], ["node2", "cp"], ["node2", "registry"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "スマホを自宅の Wi-Fi につなぐ。ルーターの DHCP サーバーから 192.168.1.20・デフォルトゲートウェイ・DNS サーバーを借りる。", path: ["phone", "rt", "phone"], on: ["ph-wifi", "ph-dhcp", "rt-dhcpd"] },
    { ip: 6, t: "スマホを自宅の Wi-Fi につなぐ。ルーターの RA のプレフィックス 2001:db8:1::/64 から、SLAAC で自分の IPv6 アドレスを作る。", path: ["rt", "phone"], on: ["ph-wifi", "ph-slaac", "rt-ra"] },
    { ip: 4, t: "ブラウザに https://app.example.jp/ と入れる。スタブリゾルバーがプロバイダのフルサービスリゾルバーに A レコードを問い合わせる。", path: ["phone", "rt", "isprt", "resolver"], on: ["ph-stub", "ph-fqdn", "ph-a", "ph-udp"] },
    { ip: 6, t: "ブラウザに https://app.example.jp/ と入れる。スタブリゾルバーがプロバイダのフルサービスリゾルバーに AAAA レコードを問い合わせる。", path: ["phone", "rt", "isprt", "resolver"], on: ["ph-stub", "ph-fqdn", "ph-aaaa", "ph-udp"] },
    { ip: 4, t: "リゾルバーはルート・.jp の順にたどり、example.jp の権威 DNS サーバーから A レコード 192.0.2.80（クラウドのロードバランサー）を得て、スマホに返す。", path: ["resolver", "isprt", "ix", "auth", "ix", "isprt", "resolver", "isprt", "rt", "phone"], on: ["auth-a", "auth-ttl", "res-cache", "lb-vip"] },
    { ip: 6, t: "リゾルバーはルート・.jp の順にたどり、example.jp の権威 DNS サーバーから AAAA レコード 2001:db8:80::80 を得て、スマホに返す。", path: ["resolver", "isprt", "ix", "auth", "ix", "isprt", "resolver", "isprt", "rt", "phone"], on: ["auth-aaaa", "auth-ttl", "res-cache", "lb-vip"] },
    { ip: 4, t: "TCP の SYN を送る。ルーターが NAPT で送信元を 203.0.113.5:61001 に書き換え、海底ケーブルと基幹回線、IX を通って東京のクラウドへ届く。", path: ["phone", "rt", "isprt", "ix", "clb"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: "192.168.1.20", dip: "192.0.2.80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "63", sport: "61001", dport: "443", note: "NAPT で送信元が 203.0.113.5:61001 に書き換わる。MAC も付け替わり、TTL は1減る。" },
      { seg: ["ix", "clb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: "203.0.113.5", dip: "192.0.2.80", ttl: "56", sport: "61001", dport: "443", note: "那覇から東京まで、途中のルーターの数だけ TTL が減る。" },
    ], on: ["ph-tcp", "ph-ip4", "rt-napt", "isp-bgp", "ix-as"] },
    { ip: 6, t: "TCP の SYN を送る。IPv6 では NAPT がなく、送信元 2001:db8:1::20 のまま IX を通って東京のクラウドへ届く。", path: ["phone", "rt", "isprt", "ix", "clb"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: "2001:db8:1::20", dip: "2001:db8:80::80", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::20", dip: "2001:db8:80::80", ttl: "63", sport: "50000", dport: "443", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["ix", "clb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: "2001:db8:1::20", dip: "2001:db8:80::80", ttl: "56", sport: "50000", dport: "443" },
    ], on: ["ph-tcp", "ph-ip6", "isp-bgp", "ix-as"] },
    { t: "クラウドのロードバランサーがセキュリティグループで 443 番を通し、ヘルスチェックに応えているノードの1台（ノード1）の NodePort 30443 へ、TCP のまま振り分ける。", path: ["clb", "node1"], pk: [
      { seg: ["ix", "clb"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["192.0.2.80", "2001:db8:80::80"], ttl: "56", sport: ["61001", "50000"], dport: "443" },
      { seg: ["clb", "node1"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:41", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["10.0.1.11", "2001:db8:10:1::11"], ttl: "55", sport: ["61001", "50000"], dport: "30443", note: "L4 のロードバランサーが、宛先を VIP からノード1の NodePort 30443 に書き換える。TCP は終わらせず、そのまま渡す。" },
    ], on: ["lb-sg", "lb-svc", "lb-health", "lb-az", "n1-nodeport"] },
    { t: "ノード1のカーネルで、kube-proxy が入れておいた iptables の決まりが働き、宛先を Ingress コントローラーの Pod 10.244.1.7:443 に書き換える（DNAT）。conntrack がこの対応を覚える。", path: ["node1"], pk: [
      { seg: ["clb", "node1"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:41", sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["10.0.1.11", "2001:db8:10:1::11"], ttl: "55", sport: ["61001", "50000"], dport: "30443" },
      { seg: ["node1", "ing"], sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["10.244.1.7", "2001:db8:244:1::7"], ttl: "54", sport: ["61001", "50000"], dport: "443", note: "kube-proxy の iptables が宛先を Ingress の Pod に書き換え（DNAT）、ノードがルーターとして veth へ送る。送信元が残るのは externalTrafficPolicy: Local の例で、既定の Cluster ならノードのアドレスに書き換わる（SNAT）。" },
    ], on: ["n1-kubeproxy", "n1-dnat", "n1-conntrack", "ing"] },
    { t: "Ingress コントローラーの Pod が SYN/ACK を返す。conntrack が送信元を戻し、ロードバランサーを通ってスマホへ。スマホが ACK を返して TCP の接続ができる。", path: ["node1", "clb", "ix", "isprt", "rt", "phone"], on: ["ph-tcp", "n1-conntrack", "hdr-tcp"] },
    { t: "スマホが TLS 1.3 の ClientHello を送る。SNI は app.example.jp。ロードバランサーは中身を見ずに通す。", path: ["phone", "rt", "isprt", "ix", "clb", "node1"], on: ["ph-tls", "ph-sni", "ing-tls"] },
    { t: "Ingress コントローラーが Secret の証明書で応え、スマホはルート証明書から署名をたどって確かめる。鍵が決まり、ここから先の HTTP は暗号化される。", path: ["node1", "clb", "ix", "isprt", "rt", "phone"], on: ["ing-tls", "ph-cert", "ph-tlsrec"] },
    { t: "暗号化した HTTP/2 の GET / を送る。Ingress コントローラーが TLS を解き、:authority と パスを Ingress のルールに当てて、行き先を Service の web に決める。", path: ["phone", "rt", "isprt", "ix", "clb", "node1"], on: ["ph-h2", "ing-rule", "ing-rproxy", "ing-xff", "svc"] },
    { ip: 4, t: "Ingress コントローラーが CoreDNS に web.shop.svc.cluster.local を問い合わせ、A レコードで ClusterIP 10.96.45.10 を得る。", path: ["node1", "coredns", "node1"], on: ["coredns", "dns-svc", "dns-search", "svc-cip"] },
    { ip: 6, t: "Ingress コントローラーが CoreDNS に web.shop.svc.cluster.local を問い合わせ、AAAA レコードで ClusterIP 2001:db8:96::45:10 を得る。", path: ["node1", "coredns", "node1"], on: ["coredns", "dns-svc", "dns-search", "svc-cip"] },
    { t: "ClusterIP 宛ての接続を、同じ Pod のサイドカーが iptables で横取りする。メッシュのコントロールプレーンから配られた一覧から、web の Pod 10.244.2.15:8080 を選ぶ。", path: ["node1"], pk: [
      { seg: ["ing", "sc1"], sip: ["10.244.1.7", "2001:db8:244:1::7"], dip: ["10.96.45.10", "2001:db8:96::45:10"], ttl: "64", sport: "41000", dport: "80", note: "Ingress コントローラーは Service web の ClusterIP の 80 番へ送ったつもりでいる。" },
      { seg: ["node1", "web"], sip: ["10.244.1.7", "2001:db8:244:1::7"], dip: ["10.244.2.15", "2001:db8:244:2::f"], ttl: "64", sport: "41002", dport: "8080", "暗号": "mTLS", note: "サイドカーが横取りし、選んだ Pod へ自分の接続を張る。宛先は ClusterIP ではなく Pod のアドレスとポートになり、中身は mTLS で暗号化される。" },
    ], on: ["sc1", "mesh", "sc-redirect", "sc-ep", "sc-rr", "svc-eps"] },
    { t: "サイドカーどうしが mTLS で握手する。両方が SPIFFE ID 入りの証明書を出し、相手が Ingress コントローラーと web であることを確かめ合う。", path: ["node1", "node2", "node1"], on: ["mtls", "mtls-cert", "mtls-id", "mtls-zt", "sc2"] },
    { t: "宛先 10.244.2.15 はノード2の Pod の範囲。CNI の VTEP がフレームを VXLAN（UDP 4789、VNI 1）で包み、外側 10.0.1.11 → 10.0.1.12 として VPC の上を送る。", path: ["node1", "node2"], pk: [
      { seg: ["sc1", "node1"], sip: ["10.244.1.7", "2001:db8:244:1::7"], dip: ["10.244.2.15", "2001:db8:244:2::f"], ttl: "64", sport: "41002", dport: "8080", "暗号": "mTLS" },
      { seg: ["node1", "node2"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:11", "外側の送信元IP": "10.0.1.11", "外側の宛先IP": "10.0.1.12", "外側のUDP": "→ 4789", "VNI": "1", sip: ["10.244.1.7", "2001:db8:244:1::7"], dip: ["10.244.2.15", "2001:db8:244:2::f"], ttl: "63", sport: "41002", dport: "8080", "暗号": "mTLS", note: "VTEP が外側の Ethernet・IPv4・UDP・VXLAN を付ける（50 バイト増える）。中の Pod どうしのアドレスはそのままで、ノードを通った分 TTL が1減る。" },
    ], on: ["cni", "cni-model", "cni-cidr", "vtep1", "vxlan", "vxlan-vni", "vxlan-hdr", "cni-overlay", "cni-under", "cni-mtu"] },
    { t: "ノード2の VTEP が外側を外し、veth ペアで web の Pod へ渡す。NetworkPolicy で許された通信なので通る。", path: ["node2"], pk: [
      { seg: ["node1", "node2"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:11", "外側の送信元IP": "10.0.1.11", "外側の宛先IP": "10.0.1.12", "外側のUDP": "→ 4789", "VNI": "1", sip: ["10.244.1.7", "2001:db8:244:1::7"], dip: ["10.244.2.15", "2001:db8:244:2::f"], ttl: "63", sport: "41002", dport: "8080", "暗号": "mTLS" },
      { seg: ["node2", "web"], sip: ["10.244.1.7", "2001:db8:244:1::7"], dip: ["10.244.2.15", "2001:db8:244:2::f"], ttl: "62", sport: "41002", dport: "8080", "暗号": "mTLS", note: "外側のヘッダーを外し、ノード2がルーターとして veth へ送る。TTL がもう1減る。" },
    ], on: ["n2-vtep", "n2-veth", "web", "web-ns", "cni-netpol"] },
    { t: "web 側のサイドカーが mTLS を解き、相手の ID を確かめて localhost:8080 のアプリへ渡す。アプリはページを作って 200 OK を返す。", path: ["node2"], on: ["sc2", "web-ctr", "web-sl", "web-ms"] },
    { t: "応答は同じ道を逆にたどる。サイドカーの mTLS・VXLAN でノード1へ戻り、Ingress コントローラーがスマホとの TLS で暗号化し直して返す。サイドカーは応答時間を記録する。", path: ["node2", "node1", "clb", "ix", "isprt", "rt", "phone"], on: ["mtls", "vxlan", "ing-tls", "n1-conntrack", "sc-obs"] },
    { ip: 4, t: "ルーターが NAPT の変換表で宛先を 192.168.1.20:50000 に戻し、スマホの画面にページが出る。", path: ["rt", "phone"], on: ["rt-napt", "ph-h2"] },
    { t: "セールで利用者が増え、web の Pod の CPU 使用率が上がる。メトリクスサーバーが kubelet から使用量を集める。", path: ["node2", "cp"], on: ["web-cg", "kubelet", "hpa-metrics"] },
    { t: "HPA が平均 115% と目標 70% から必要な数を 5個と計算し、kube-apiserver を通して Deployment のレプリカ数を書き換える（etcd に記録）。kube-scheduler が新しい Pod をノード2に割り当てる。", path: ["cp"], on: ["hpa", "hpa-so", "cp-dep", "cp-api", "cp-etcd", "cp-sched", "cp-k8s"] },
    { t: "ノード2の kubelet がコンテナランタイムに頼み、レジストリから web のコンテナイメージを取ってくる。ダイジェストと署名を確かめてから起動する。", path: ["cp", "node2", "registry", "node2"], on: ["kubelet", "kl-rt", "kl-img", "reg-pull", "reg-digest", "reg-sign", "web-cv"] },
    { t: "CNI が新しい Pod に IP アドレスを付ける。レディネスプローブが通ると EndpointSlice に足され、メッシュのコントロールプレーンがサイドカーに、kube-proxy が iptables に反映する。", path: ["node2", "cp", "node1"], on: ["cni", "web-ready", "svc-eps", "mesh-cp", "n1-kubeproxy"] },
    { t: "次からの要求は増えた Pod にも順に振り分けられる。ノードに空きがなくなれば、ノードの自動追加でワーカーノードそのものが増える。", path: ["node1", "node2"], on: ["sc-rr", "hpa-ca", "svc"] },
  ],

  /* 障害モード。after はふつうの手順をいくつ使うか、at は壊れている機器 */
  faults: [
    {
      id: "no-endpoints", l: "Service のラベルセレクターが Pod と合わない",
      after: 16, at: "cp",
      steps: [
        { t: "新しい版のマニフェストで Pod のラベルを app=web-v2 に変えたが、Service web のセレクターは app=web のまま。合う Pod がなく、EndpointSlice が空になっている。", path: ["cp", "node1"], on: ["svc-sel", "svc-eps", "svc"] },
        { t: "サイドカーは ClusterIP 宛ての接続を横取りしても、送り先の Pod が一覧に1つもない。Ingress コントローラーへ失敗を返す。", path: ["node1"], on: ["sc1", "sc-ep", "ing-rproxy"] },
        { t: "Ingress コントローラーが 503 Service Unavailable を返し、スマホの画面に「503 Service Temporarily Unavailable」と出る。Pod 自体は Running で、ログにも何も出ない。", path: ["node1", "clb", "ix", "isprt", "rt", "phone"], on: ["ph-h2", "ing-tls"] },
      ],
      check: "kubectl get endpointslices -l kubernetes.io/service-name=web で中身が空かを見る。kubectl get pods --show-labels で Pod のラベルと Service のセレクターを比べる。",
    },
    {
      id: "vxlan-mtu", l: "VXLAN の分を引かない MTU で大きいパケットだけ落ちる",
      after: 17, at: "node1",
      steps: [
        { t: "CNI の設定で Pod の MTU を 1500 のままにしていた。サイドカーどうしの TCP の握手は小さいので通るが、証明書を載せた満杯のパケットは VXLAN で 50 バイト足すと 1550 バイトになり、VPC の 1500 を超えて途中で捨てられる。", path: ["node1", "node2"], on: ["cni-mtu", "vxlan", "vxlan-hdr", "cni-under"] },
        { t: "同じ大きさで送り直しても届かず、mTLS の握手が終わらない。サイドカーは決めた時間で諦めて再試行し、それも失敗する。", path: ["node2", "node1"], on: ["mtls", "mtls-cert", "sc-retry"] },
        { t: "スマホではしばらく待たされたあと、Ingress コントローラーの 503 や 504 のエラーが出る。同じノードの Pod どうしや、ヘルスチェックのような小さい通信は成功するので気づきにくい。", path: ["phone"], on: ["ph-h2"] },
      ],
      check: "Pod の中で ip link を見て MTU が 1450 になっているか確かめる。ping -M do -s 1472 で落ち、-s 1422 で通るなら、VXLAN の分の MTU の問題。",
    },
    {
      id: "image-pull", l: "新しい Pod がコンテナイメージを取れない",
      after: 25, at: "registry",
      steps: [
        { t: "ノード2の kubelet がレジストリに web:1.4.2 のマニフェストを頼むが、イメージを取るための認証情報（imagePullSecrets）の期限が切れていて 401 で断られる。", path: ["cp", "node2", "registry", "node2"], on: ["kubelet", "kl-img", "reg-pull", "reg-tag"] },
        { t: "kubelet は間を延ばしながら取り直す（ImagePullBackOff）。コンテナが起動しないので、レディネスプローブも通らず EndpointSlice に足されない。", path: ["node2", "cp"], on: ["kubelet", "web-ready", "svc-eps", "hpa-so"] },
        { t: "Pod は 3個のまま増えず、混雑が続く。スマホではページの表示が遅くなり、ときどき 504 Gateway Timeout が出る。", path: ["node1", "clb", "ix", "isprt", "rt", "phone"], on: ["ph-h2", "sc-retry"] },
      ],
      check: "kubectl get pods で ImagePullBackOff の Pod を探し、kubectl describe pod のイベントで 401（認証）か not found（タグ違い）かを確かめる。imagePullSecrets とイメージのタグを見直す。",
    },
  ],

  /* 段5のヘッダー図 */
  headers: {
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17（VXLAN の外側も 17）。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "スマホからは 192.168.1.20（NAPT のあとは 203.0.113.5）。VXLAN の外側ならノード1の 10.0.1.11。"],
        ["宛先IPアドレス", 32, "192.0.2.80（ロードバランサー）。ノード1で DNAT されると 10.244.1.7。VXLAN の外側ならノード2の 10.0.1.12。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::20（スマホ）。"], ["宛先IPアドレス", 128, "2001:db8:80::80（ロードバランサー）。ノード1で DNAT されると Pod の 2001:db8:244:1::7。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。"], ["宛先ポート", 16, "443（HTTPS）。ロードバランサーのあとは NodePort 30443、DNAT のあとは Pod の 443。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。ウィンドウ制御に使う。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。DNAT で宛先が変わると計算し直す。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP"), RFC(7348, "VXLAN")],
      fields: [
        ["送信元ポート", 16, "DNS の問い合わせなら OS が選んだ番号。VXLAN では中のフレームのハッシュから決め、ECMP で道が分かれるようにする。"],
        ["宛先ポート", 16, "DNS は 53。VXLAN は 4789（IANA の番号。CNI によっては Linux の既定の 8472）。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。IPv4 の VXLAN では 0（使わない）でもよい。"],
      ],
    },
    tls: {
      title: "TLS 1.3 のレコード（暗号化されたもの）", src: [RFC(8446, "TLS 1.3")],
      fields: [
        ["種類（opaque_type）", 8, "外から見える中身の種類。暗号化後はいつも 23（application_data）。本当の種類は暗号の中に隠す。"],
        ["バージョン（legacy_record_version）", 16, "いつも 0x0303（TLS 1.2 の番号）。古い中継機器を通すための値で、実際の版は握手の中で決める。"],
        ["長さ", 16, "後ろに続く暗号化された部分のバイト数。最大 2^14＋256。"],
        ["暗号化された中身（encrypted_record）", 0, "HTTP/2 のデータと本当の種類を AEAD で暗号化したもの。末尾に改ざん検知の認証タグが付く。"],
      ],
    },
    vxlan: {
      title: "VXLAN ヘッダー（外側 UDP の後ろの8バイト）", src: [RFC(7348, "VXLAN")],
      fields: [
        ["フラグ", 8, "8ビットのうち I フラグ（VNI が有効の印）だけを 1 にする。ほかは 0。"],
        ["予約", 24, "将来のために空けてある。0 で送り、受け手は見ない。"],
        ["VNI", 24, "どの VXLAN の網かを表す番号。約1600万個。ここでは 1（Pod の網）。"],
        ["予約", 8, "0 で送り、受け手は見ない。"],
        ["元のフレーム", 0, "Pod が出した Ethernet フレーム（宛先 MAC・送信元 MAC・タイプ・Pod どうしの IP パケット）。FCS は含めない。"],
      ],
    },
  },
};
