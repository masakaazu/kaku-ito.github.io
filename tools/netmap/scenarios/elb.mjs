/*
  シナリオ：那覇の観光の予約サイトが、夏休みのセールで急に混んでも、
  クラウドのロードバランサーとオートスケールで止まらずに予約を受ける

  書き方は web.mjs と同じ（build.mjs が common/netmap/elb.json に変える）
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

  主役はリージョンの中の L7 のロードバランサーとオートスケール。
  DNS で拠点を選ぶ話は gslb、コンテナの中の振り分けは k8s、ふつうの Web の閲覧は web で扱う。
  製品名は一般名で書き、必要なところだけ「例えば AWS では ALB」のように添える。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、example.jp）と、私設の 10.0.0.0/8 を使う。
  ロードバランサーの DNS 名も、実際はクラウドが決める長い名前の代わりに example.com の仮の名前にする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const AWS = (p, title) => ({ label: `AWS 文書「${title}」`, href: `https://docs.aws.amazon.com/ja_jp/${p}.html` });

const ELB_HOW = AWS("elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works", "Elastic Load Balancing の仕組み（ノード・クロスゾーン・L4 と L7・DNS の TTL 60 秒）");
const ALB_WHAT = AWS("elasticloadbalancing/latest/application/introduction", "Application Load Balancer とは");
const ALB_LB = AWS("elasticloadbalancing/latest/application/application-load-balancers", "Application Load Balancer（サブネットは2つ以上の AZ、IP アドレスの種類 dualstack、アイドルタイムアウト60秒）");
const ALB_LIS = AWS("elasticloadbalancing/latest/application/load-balancer-listeners", "Application Load Balancer のリスナー");
const ALB_HTTPS = AWS("elasticloadbalancing/latest/application/create-https-listener", "HTTPS リスナーを作成する（証明書で TLS を終わらせて復号する、セキュリティポリシー）");
const ALB_CERT = AWS("elasticloadbalancing/latest/application/https-listener-certificates", "Application Load Balancer の SSL 証明書");
const ALB_POL = AWS("elasticloadbalancing/latest/application/describe-ssl-policies", "Application Load Balancer のセキュリティポリシー");
const ALB_RULE = AWS("elasticloadbalancing/latest/application/rule-condition-types", "リスナールールの条件タイプ（host-header・path-pattern）");
const ALB_TG = AWS("elasticloadbalancing/latest/application/load-balancer-target-groups", "Application Load Balancer のターゲットグループ");
const ALB_HC = AWS("elasticloadbalancing/latest/application/target-group-health-checks", "ターゲットグループのヘルスチェック（既定 30 秒ごと・タイムアウト 5 秒・正常 5 回・異常 2 回）");
const ALB_TGA = AWS("elasticloadbalancing/latest/application/edit-target-group-attributes", "ターゲットグループの属性（登録解除の遅延 300 秒・ラウンドロビン・最小の未処理のリクエスト・スティッキーセッション）");
const ALB_XFF = AWS("elasticloadbalancing/latest/application/x-forwarded-headers", "X-Forwarded ヘッダー");
const ALB_TS = AWS("elasticloadbalancing/latest/application/load-balancer-troubleshooting", "Application Load Balancer のトラブルシューティング（502・503・504）");
const ALB_CW = AWS("elasticloadbalancing/latest/application/load-balancer-cloudwatch-metrics", "Application Load Balancer の CloudWatch メトリクス");
const ALB_ACT = AWS("elasticloadbalancing/latest/application/rule-action-types", "リスナールールのアクション（forward・redirect・fixed-response）");
const VPC_NATGW = AWS("vpc/latest/userguide/vpc-nat-gateway", "NAT ゲートウェイ");
const ASG_HOOK = AWS("autoscaling/ec2/userguide/lifecycle-hooks", "Amazon EC2 Auto Scaling のライフサイクルフック");
const NLB = AWS("elasticloadbalancing/latest/network/introduction", "Network Load Balancer とは（OSI の第 4 層、フローハッシュ、AZ ごとの静的 IP）");
const ASG_WHAT = AWS("autoscaling/ec2/userguide/what-is-amazon-ec2-auto-scaling", "Amazon EC2 Auto Scaling とは");
const ASG_CAP = AWS("autoscaling/ec2/userguide/asg-capacity-limits", "Auto Scaling グループのスケーリング制限（最小・希望・最大）");
const ASG_TT = AWS("autoscaling/ec2/userguide/as-scaling-target-tracking", "ターゲット追跡スケーリングポリシー（CPU 使用率 50% の例、ウォームアップ）");
const ASG_WARM = AWS("autoscaling/ec2/userguide/ec2-auto-scaling-default-instance-warmup", "インスタンスのデフォルトウォームアップ");
const ASG_PROT = AWS("autoscaling/ec2/userguide/ec2-auto-scaling-instance-protection", "インスタンスのスケールイン保護");
const ASG_LT = AWS("autoscaling/ec2/userguide/launch-templates", "Auto Scaling 起動テンプレート");
const ASG_LB = AWS("autoscaling/ec2/userguide/attach-load-balancer-asg", "Auto Scaling グループにロードバランサーをアタッチする（ELB のヘルスチェック）");
const ASG_GRACE = AWS("autoscaling/ec2/userguide/health-check-grace-period", "ヘルスチェックの猶予期間");
const ASG_AZ = AWS("autoscaling/ec2/userguide/ec2-auto-scaling-availability-zone-balanced", "Auto Scaling グループのアベイラビリティーゾーンの分散");
const VPC_WHAT = AWS("vpc/latest/userguide/what-is-amazon-vpc", "Amazon VPC とは");
const VPC_SUB = AWS("vpc/latest/userguide/configure-subnets", "VPC のサブネット（パブリック・プライベート）");
const VPC_IGW = AWS("vpc/latest/userguide/VPC_Internet_Gateway", "インターネットゲートウェイ（IPv4 では NAT もする）");
const VPC_SG = AWS("vpc/latest/userguide/vpc-security-groups", "セキュリティグループ（ステートフル）");
const VPC_NACL = AWS("vpc/latest/userguide/vpc-network-acls", "ネットワーク ACL（ステートレス）");
const EC2_REG = AWS("AWSEC2/latest/UserGuide/using-regions-availability-zones", "リージョンとアベイラビリティーゾーン");
const REGIONS = AWS("global-infrastructure/latest/regions/aws-regions", "AWS リージョン（ap-northeast-1 東京は AZ が4つ）");
const R53_ALIAS = AWS("Route53/latest/DeveloperGuide/resource-record-sets-choosing-alias-non-alias", "エイリアスレコードと非エイリアスレコードの選択（Zone Apex に CNAME は置けない）");
const R53_ELB = AWS("Route53/latest/DeveloperGuide/routing-to-elb-load-balancer", "ELB ロードバランサーへのトラフィックのルーティング");
const RDS_RR = AWS("AmazonRDS/latest/UserGuide/USER_ReadRepl", "DB インスタンスのリードレプリカ（読み取り専用・非同期のコピー）");
const RDS_MAZ = AWS("AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby", "マルチ AZ DB インスタンスのデプロイ（同期のスタンバイ）");
const CACHE = AWS("AmazonElastiCache/latest/dg/WhatIs", "Amazon ElastiCache とは（Valkey・Redis OSS・Memcached）");
const REDIS_EXPIRE = { label: "Redis 文書「EXPIRE」（キーに有効期限を付ける）", href: "https://redis.io/docs/latest/commands/expire/" };
const REDIS_CONF = { label: "Redis の設定ファイル redis.conf（port 6379）", href: "https://github.com/redis/redis/blob/unstable/redis.conf" };
const PG_CONN = { label: "PostgreSQL 文書「接続と認証」（port 5432）", href: "https://www.postgresql.org/docs/current/runtime-config-connection.html" };
const PG_LOCK = { label: "PostgreSQL 文書「明示的ロック」（SELECT … FOR UPDATE の行ロック）", href: "https://www.postgresql.org/docs/current/explicit-locking.html" };

export default {
  id: "elb",
  order: 85,
  title: "那覇の観光の予約サイトが、夏休みのセールで急に混んでも、クラウドのロードバランサーとオートスケールで止まらずに予約を受ける",
  lead: "那覇の利用者がスマホで予約サイトを開くと、DNS の別名（ALIAS）でロードバランサーの名前を引き、東京リージョンの2つの AZ にあるデュアルスタックの L7 ロードバランサーが TLS を終わらせ、パスで振り分けて Web サーバーに渡す。セールで CPU が 50% を超えるとオートスケールが台数を増やし、セッションは外のキャッシュ、データは読み取りレプリカに分けて、止まらずに予約を受けるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "cdns", label: "クラウドの DNS サービス", place: "tokyo", line: 0 },
    { id: "pub", label: "VPC のパブリックサブネット（AZ-a・AZ-c）", place: "tokyo", line: 0 },
    { id: "priv", label: "VPC のプライベートサブネット（AZ-a・AZ-c）", place: "tokyo", line: 1 },
    { id: "data", label: "データの層（キャッシュと DB）", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、クラウドのリージョンは東京）。
     リージョンの中の AZ の場所は公開されていないので、東京の点1つにまとめる */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "利用者のスマホとプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京リージョン", sub: "クラウドのリージョン（AZ を2つ使う、場所は仮の例）", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。那覇〜東京は海底ケーブルと基幹回線を通る
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      REGIONS, EC2_REG,
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    ELB_HOW, ALB_WHAT, ALB_LB, ALB_HTTPS, ALB_RULE, ALB_HC, ALB_TGA, ALB_XFF, ALB_TS, NLB,
    ASG_WHAT, ASG_CAP, ASG_TT, ASG_WARM, ASG_PROT, ASG_LT, ASG_LB,
    VPC_SUB, VPC_IGW, R53_ALIAS, RDS_RR,
    RFC(7239, "Forwarded ヘッダー"), RFC(9110, "HTTP の意味"), RFC(9113, "HTTP/2"), RFC(8446, "TLS 1.3"),
    RFC(6066, "TLS の拡張（SNI）"), RFC(7301, "ALPN"), RFC(8305, "Happy Eyeballs v2"), RFC(3022, "NAPT"),
    RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(1034, "DNS の考え方"),
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "phone", l: "スマホ", full: "利用者のスマホ（ブラウザで予約サイト）", zone: "home", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      r: "那覇の家の Wi-Fi から、東京リージョンの予約サイト https://www.example.jp/ を開いて、夏休みのツアーを予約する。",
      c: [
        { id: "phone-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.20", v6: "2001:db8:1::20", r: "家の LAN でもらったアドレス。IPv4 は私設なのでルーターで書き換わり、IPv6 はそのままサイトまで届く。" },
        {
          id: "phone-stub", l: "スタブリゾルバー", ly: "L7",
          r: "www.example.jp のアドレスを、プロバイダのフルサービスリゾルバーに丸ごと頼んで調べる。",
          rel: ["resolver"],
          c: [
            { id: "phone-a", l: "Aレコード", ly: "L7", ip: 4, v: "www.example.jp → 198.51.100.10, 198.51.100.20", r: "ロードバランサーのノードの IPv4 アドレスが2つ（AZ ごとに1つ）返る。", rel: ["dns-a"] },
            { id: "phone-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "www.example.jp → 2001:db8:100::10, 2001:db8:100:1::20", r: "デュアルスタックのロードバランサーなので IPv6 アドレスも返る。", rel: ["dns-aaaa"] },
          ],
        },
        { id: "phone-he", l: "Happy Eyeballs", ly: "L4", r: "A と AAAA を両方引き、IPv6 を先に試しつつ少し遅れて IPv4 も試す。片方が届かなくても、もう片方で予約を続けられる。", rel: ["alb-dual"] },
        {
          id: "phone-tcp", l: "TCP", ly: "L4",
          r: "ロードバランサーのノードと TCP の接続を作る。Web サーバーとは直接つながらない。",
          rel: ["alb-rproxy"],
          c: [
            { id: "phone-syn", l: "SYN", ly: "L4", r: "接続の始まりの印。宛先はロードバランサーのノードで、Web サーバーまでは届かない。" },
            { id: "phone-port", l: "ポート番号", ly: "L4", v: "50000 → 443", r: "宛先は HTTPS の 443 番。ロードバランサーのリスナーがこの番号で待つ。", rel: ["alb-listener"] },
            { id: "hdr-tcp", hdr: "tcp" },
          ],
        },
        { id: "phone-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 192.168.1.20、宛先はロードバランサーのノード 198.51.100.10。途中で2回書き換わる（家の NAPT とクラウドの入口の NAT）。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
        { id: "phone-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:1::20、宛先 2001:db8:100::10 のまま、ロードバランサーまで書き換えなしで届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
        {
          id: "phone-tls", l: "TLS 1.3", t: "TLS", ly: "TLS",
          r: "ロードバランサーと TLS をつなぐ。暗号を解くのはロードバランサーで、その後ろの Web サーバーではない。",
          rel: ["alb-tls"],
          c: [
            { id: "phone-sni", l: "SNI", t: false, ly: "TLS", v: "www.example.jp", d: "Server Name Indication。ClientHello に接続したいサーバー名を入れる TLS の拡張。1つのアドレスで複数の名前の証明書を使い分けられる。", s: [RFC(6066, "TLS の拡張")], r: "ロードバランサーはこの名前で、リスナーに入れた証明書のどれを出すかを選ぶ。", rel: ["alb-cert"] },
            { id: "phone-alpn", l: "ALPN", t: false, ly: "TLS", v: "h2, http/1.1", d: "Application-Layer Protocol Negotiation。TLS のハンドシェイクの中で、その上で使うアプリのプロトコル（HTTP/2 なら h2）を決める拡張。", s: [RFC(7301, "ALPN")], r: "HTTP/2 で話すことを TLS の中で決める。ロードバランサーの手前は HTTP/2、後ろは HTTP/1.1 になる。", rel: ["alb-http2"] },
            { id: "phone-ecdh", l: "ECDH", ly: "TLS", r: "スマホとロードバランサーが公開値を交換して、同じ共通鍵を計算する。鍵そのものは流れない。" },
            { id: "phone-cert", l: "サーバ証明書の検証", t: "サーバ証明書", ly: "TLS", r: "届いた証明書が www.example.jp のもので期限内か、信頼できる認証局の署名があるかを確かめる。" },
          ],
        },
        {
          id: "phone-http", l: "HTTPリクエスト", t: false, ly: "L7",
          d: "クライアントがサーバーに処理を頼むメッセージ。メソッド・パス・ヘッダー・（必要なら）本文からなる。",
          s: [RFC(9110, "HTTP の意味")],
          r: "空き状況を見て、予約の申し込みを送る。ロードバランサーはこの中身を読んで行き先を決める。",
          c: [
            { id: "phone-post", l: "POST とパス", t: false, ly: "L7", v: "POST /api/reserve", d: "POST は本文のデータをサーバーに処理させるメソッド。パスは URL のうちホスト名の後ろの部分で、どの処理を頼むかを表す。", s: [RFC(9110, "HTTP の意味")], r: "/api/ で始まるパスなので、ロードバランサーは予約 API のターゲットグループへ回す。", rel: ["alb-path"] },
            { id: "phone-host", l: "Host（:authority）", t: false, ly: "L7", v: "www.example.jp", d: "要求の宛先のホスト名。HTTP/1.1 では Host ヘッダー、HTTP/2 では :authority 疑似ヘッダーに入れる。", s: [RFC(9110, "HTTP の意味"), RFC(9113, "HTTP/2")], r: "ロードバランサーはホスト名でも振り分けられる（www と admin を別のサーバー群へ）。", rel: ["alb-host"] },
            { id: "phone-cookie", l: "cookie", ly: "L7", v: "Cookie: sid=7f3a…", r: "ログインのセッション ID を毎回送る。どの Web サーバーに当たっても、外のキャッシュで同じセッションを引ける。", rel: ["cache-sid"] },
            { id: "phone-status", l: "ステータスコード", ly: "L7", v: "201 Created（混雑時の失敗は 503・504）", r: "予約ができたら 201。ロードバランサーが返す 502・503・504 は、後ろの Web サーバー側で何か起きた印。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "Wi-Fi ルーター（ブロードバンドルーター）", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。無線 LAN の親機・DHCP サーバー・NAPT などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "スマホにアドレスを配り、外へ出るパケットをプロバイダへ送る。",
      c: [
        { id: "rt-dhcp", l: "DHCP サーバー", ly: "L7", ip: 4, v: "192.168.1.20 を貸す", r: "スマホに IPv4 アドレス・デフォルトゲートウェイ・DNS サーバーを配る。" },
        { id: "rt-ra", l: "RA", ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", r: "スマホはこのプレフィックスで自分の IPv6 アドレスを作り、ルーターを出口にする。" },
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "スマホから見た家の出口。宛先が東京のクラウドでも、まずここへ渡す。" },
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "送信元を 192.168.1.20:50000 から 203.0.113.5:61001 に書き換える。ロードバランサーから見える利用者のアドレスはこちら。",
          c: [{ id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "家の端末が共有する外向きのアドレス。X-Forwarded-For に入るのもこの値。", rel: ["alb-xff"] }],
        },
      ],
    },

    /* ---------------- プロバイダ（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家の回線をまとめ、海底ケーブルと国内の基幹回線を通って東京のクラウドへパケットを運ぶ。",
      c: [
        { id: "isprt-bgp", l: "BGP", ly: "L3", v: "198.51.100.0/24 → クラウドの AS", r: "クラウド事業者が広告しているアドレスの経路を BGP で知り、そちらへ送る。" },
        { id: "isprt-ttl", l: "TTL", ly: "L3", v: "63 → 54（途中のルーターの数だけ減る）", r: "ルーターを通るたびに1減る（IPv6 ではホップリミット）。" },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（プロバイダ）", zone: "isp", col: 0, row: 0, icon: "server-cog", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "スマホの代わりに、ルート・.jp・example.jp の権威 DNS へ順にたどって答えを探し、TTL の間覚えておく。",
      c: [
        { id: "res-iter", l: "反復問い合わせ", ly: "L7", r: "最後に、example.jp を受け持つクラウドの DNS サービスに www.example.jp を聞く。", rel: ["dns"] },
        { id: "res-cache", l: "キャッシュ", full: "DNS キャッシュ", ly: "L7", r: "答えを覚えておき、同じ名前を聞いたほかの利用者にはすぐ返す。セールで問い合わせが集中しても権威 DNS に毎回は聞かない。" },
        { id: "res-ttl", l: "DNSのTTL", ly: "L7", v: "60秒", r: "ロードバランサーのアドレスは増減で変わるので、覚えておく時間が短い。60秒たったら引き直す。", rel: ["dns-ttl"] },
      ],
    },

    /* ---------------- クラウドの DNS（東京） ---------------- */
    {
      id: "dns", l: "クラウドDNS", full: "クラウドの DNS サービス（example.jp の権威 DNS。例えば AWS では Route 53）", zone: "cdns", col: 0, row: 1, icon: "address-book", t: "権威 DNS サーバー",
      r: "example.jp のゾーンを持ち、www.example.jp をロードバランサーの名前へ結び付けて答える。",
      c: [
        { id: "dns-zone", l: "ホストゾーン", t: false, ly: "L7", v: "example.jp", d: "クラウドの DNS サービスで、1つのドメインのレコードをまとめて入れておく入れ物。ふつうの DNS のゾーンにあたる。", s: [R53_ALIAS], r: "予約サイトの名前のレコードをここに置く。" },
        {
          id: "dns-alias", l: "ALIAS レコード", full: "ALIAS レコード（エイリアス）", t: false, ly: "L7", v: "www.example.jp → web-alb.elb.example.com（仮の名前）",
          d: "名前をクラウドのリソース（ロードバランサーなど）の DNS 名に結び付け、DNS サービスがそのリソースの今のアドレスを A・AAAA として直接答えるレコード。CNAME と違い、ドメインの頂点にも置ける。",
          s: [R53_ALIAS, R53_ELB],
          r: "ロードバランサーのノードのアドレスは増減で変わるので、アドレスではなく名前に結び付けておく。リゾルバーには A・AAAA の答えが返る。",
          c: [
            { id: "dns-cname", l: "CNAMEレコード", ly: "L7", v: "www.example.jp CNAME web-alb.elb.example.com", r: "ふつうの DNS ならこちらでもロードバランサーの名前を引ける。ただし問い合わせが1段増える。" },
            { id: "dns-apex", l: "ゾーンの頂点", full: "ゾーンの頂点（Zone Apex）", t: false, ly: "L7", v: "example.jp そのもの", d: "ゾーンと同じ名前（www などが付かないドメイン名そのもの）。SOA・NS レコードがあるので、CNAME レコードは置けない。", s: [R53_ALIAS, RFC(1034, "DNS の考え方")], r: "https://example.jp/ でも開けるようにしたいときは、CNAME は使えず ALIAS を使う。" },
          ],
        },
        { id: "dns-a", l: "Aレコード", ly: "L7", ip: 4, v: "198.51.100.10（AZ-a）, 198.51.100.20（AZ-c）", r: "ALIAS の先のロードバランサーの、AZ ごとのノードの IPv4 アドレス。", rel: ["alb-nodes"] },
        { id: "dns-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "2001:db8:100::10, 2001:db8:100:1::20", r: "デュアルスタックにしたので、ロードバランサーの IPv6 アドレスも答えられる。", rel: ["alb-dual"] },
        { id: "dns-ttl", l: "TTL（DNS）", ly: "L7", v: "60秒", r: "ロードバランサーの DNS の答えの TTL は 60 秒。ノードが増えたり替わったりしても、利用者はすぐ新しいアドレスへ移る。", rel: ["alb-scale"] },
      ],
    },

    /* ---------------- VPC のパブリックサブネット（東京リージョン） ---------------- */
    {
      id: "igw", l: "IGW", full: "インターネットゲートウェイ（VPC の出入り口）", zone: "pub", col: 0, row: 1, icon: "cloud-network", t: false,
      d: "VPC とインターネットをつなぐ、クラウドが用意する出入り口。ルートテーブルの行き先になり、IPv4 ではパブリックアドレスとプライベートアドレスの変換（NAT）もする。",
      s: [VPC_IGW],
      r: "インターネットから来たパケットを VPC に入れる。IPv4 では宛先のパブリックアドレスを、ロードバランサーのノードのプライベートアドレスに変える。",
      c: [
        {
          id: "igw-region", l: "リージョン", ly: "L3", v: "東京（ap-northeast-1、AZ が4つ）",
          r: "予約サイトを置いたクラウドの地域。那覇の利用者から近い東京を選んだ。",
          c: [{ id: "igw-az", l: "アベイラビリティゾーン", ly: "L3", v: "AZ-a と AZ-c の2つを使う", r: "1つの AZ が止まっても、もう1つの AZ のロードバランサーのノードとサーバーで受け続けられる。", rel: ["alb-nodes", "asg-multiaz"] }],
        },
        {
          id: "igw-vpc", l: "VPC", full: "VPC（仮想のプライベートネットワーク）", t: false, ly: "L3", v4: "10.0.0.0/16", v6: "2001:db8:100::/56",
          d: "クラウドの中に自分専用に区切った仮想のネットワーク。アドレスの範囲を決め、AZ ごとにサブネットに分けて使う。",
          s: [VPC_WHAT],
          r: "予約サイトの機器はすべてこの中に置く。IPv4 と IPv6 の範囲を両方持たせてデュアルスタックにした。",
          c: [
            { id: "igw-pubsub", l: "パブリックサブネット", t: false, ly: "L3", v: "10.0.0.0/24（AZ-a）, 10.0.1.0/24（AZ-c）", d: "ルートテーブルにインターネットゲートウェイへの直接の経路があるサブネット。中の機器はインターネットとやり取りできる。", s: [VPC_SUB], r: "ロードバランサーのノードだけを置く。利用者からの入口になる。" },
            { id: "igw-privsub", l: "プライベートサブネット", t: false, ly: "L3", v: "10.0.10.0/24（AZ-a）, 10.0.11.0/24（AZ-c）", d: "インターネットゲートウェイへの直接の経路がないサブネット。インターネットからは直接届かない。", s: [VPC_SUB], r: "Web サーバー・キャッシュ・DB を置く。外から入れるのはロードバランサー経由だけ。" },
            { id: "igw-rtb", l: "ルーティングテーブル", full: "ルートテーブル", ly: "L3", v4: "0.0.0.0/0 → IGW", v6: "::/0 → IGW", r: "パブリックサブネットのルートテーブル。IPv4 と IPv6 の両方にインターネットゲートウェイへの経路を書く。" },
          ],
        },
        { id: "igw-nat", l: "NAT", full: "NAT（1対1の変換）", ly: "L3", ip: 4, v: "198.51.100.10 ⇔ 10.0.0.10", r: "IPv4 ではパブリックアドレスとノードのプライベートアドレスを1対1で変換する。ポートは変えない。IPv6 は変換しない。" },
        { id: "igw-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:100::10", r: "IPv6 ではロードバランサーのノードがインターネットで通じるアドレスを直接持つので、変換はいらない。" },
        { id: "igw-natgw", l: "NAT ゲートウェイ", t: false, ly: "L3", ip: 4, v: "プライベートサブネットの 0.0.0.0/0 → NAT ゲートウェイ", d: "プライベートサブネットの機器が、外から接続されずに VPC の外へ出ていけるようにする NAT のサービス。", s: [VPC_NATGW], r: "Web サーバーが更新ファイルを取りに行くときの出口。利用者からの要求の通り道ではない。" },
        { id: "igw-nacl", l: "ネットワークACL", t: false, ly: "L4", v: "TCP 443 と戻りの 1024〜65535 を許可", d: "サブネットの出入り口で通信を許可・拒否する決まり。前の通信を覚えないステートレスなので、戻りの通信も別に許可する必要がある。", s: [VPC_NACL], r: "サブネットの単位で粗く絞る。戻りのエフェメラルポートを許可し忘れると、行きは届くのに返事が戻らない。", rel: ["alb-sg"] },
      ],
    },
    {
      id: "alb", l: "L7 LB", full: "L7 のロードバランサー（例えば AWS では ALB）", zone: "pub", col: 1, row: 1, icon: "arrows-split-2", t: "ロードバランサ",
      r: "TLS を終わらせて HTTP の中身を読み、パスやホスト名で行き先のサーバー群を決め、その中の健康なサーバーに要求を振り分ける。",
      c: [
        {
          id: "alb-nodes", l: "ノード", full: "ロードバランサーのノード", t: false, ly: "L3", v4: "10.0.0.10（AZ-a）, 10.0.1.20（AZ-c）", v6: "2001:db8:100::10, 2001:db8:100:1::20",
          d: "ロードバランサーの実体。有効にした AZ ごとにサブネットの中に作られ、DNS 名はそれぞれのノードのアドレスに解決される。作るときは2つ以上の AZ のサブネットを選ぶ。",
          s: [ALB_LB, ELB_HOW],
          r: "AZ-a と AZ-c に1つずつある。利用者は DNS の答えでどちらかのノードにつなぐ。",
          c: [
            { id: "alb-crosszone", l: "クロスゾーン負荷分散", t: false, ly: "L7", d: "ロードバランサーのノードが、自分の AZ だけでなく、有効なすべての AZ のターゲットに振り分けること。", s: [ELB_HOW], r: "AZ-a のノードに来た要求も AZ-c のサーバーへ渡せる。L7 のロードバランサーでは常に有効。" },
            { id: "alb-spof", l: "SPOF", ly: "L3", r: "ロードバランサーが1台だけだと単一障害点になる。ノードを2つの AZ に置いて避ける。" },
            { id: "alb-scale", l: "LB 自体の増減", full: "ロードバランサー自体の増減", t: false, ly: "L3", v: "サブネットは /27 以上・空きアドレス8個以上", d: "ロードバランサーは通信量に合わせて自分のノードを増やしたり替えたりし、DNS の答えを更新する。そのためサブネットに空きアドレスが要る。", s: [ALB_LB, ELB_HOW], r: "セールで急に混むとロードバランサーも裏で大きくなる。アドレスが変わるので、DNS は ALIAS と短い TTL で追いかける。" },
          ],
        },
        { id: "alb-dual", l: "デュアルスタック", ly: "L3", v: "IP アドレスの種類：dualstack", r: "利用者とは IPv4 でも IPv6 でもつなぐ。後ろの Web サーバーとは、ターゲットグループの種類（ここでは IPv4）で話す。" },
        {
          id: "alb-l4l7", l: "L4 と L7 の違い", t: false, ly: "L7",
          d: "L4 のロードバランサーは IP アドレスとポート番号（と TCP の情報）だけで振り分け先を決める。L7 のロードバランサーは TLS を解いて HTTP のパス・ホスト名・Cookie などの中身を見て決める。",
          s: [ELB_HOW, NLB],
          r: "予約サイトはパスで行き先を分けたいので L7 を選んだ。",
          c: [
            { id: "alb-nlb", l: "L4 のロードバランサー", full: "L4 のロードバランサー（例えば AWS では NLB）", t: false, ly: "L4", d: "OSI の第 4 層で動くロードバランサー。HTTP の中身は見ないぶん速く、AZ ごとに固定の IP アドレスを持てる。TCP の接続はそのまま1台のターゲットへ渡す。", s: [NLB], r: "固定のアドレスが要るときや、HTTP 以外のプロトコルを扱うときはこちらを使う。" },
            { id: "alb-flowhash", l: "フローハッシュ", t: false, ly: "L4", d: "プロトコル・送信元と宛先の IP アドレスとポート番号・TCP のシーケンス番号から計算した値で振り分け先を決める方式。1つの TCP 接続はずっと同じターゲットへ行く。", s: [NLB, ELB_HOW], r: "L4 のロードバランサーの選び方。L7 のように要求ごとには分けられない。" },
          ],
        },
        {
          id: "alb-listener", l: "リスナー", t: false, ly: "L4", v: "HTTPS : 443",
          d: "ロードバランサーが、決めたプロトコルとポート番号で接続を待ち受ける設定。受けた要求をルールに従ってターゲットグループへ回す。",
          s: [ALB_LIS],
          r: "HTTPS の 443 番で待つ。HTTP の 80 番には HTTPS へのリダイレクトだけを返す。",
          c: [
            {
              id: "alb-tls", l: "TLS の終端", t: false, ly: "TLS",
              d: "クライアントとの TLS を、サーバーより手前の機器で終わらせて復号すること。暗号の計算をまとめて引き受け、復号した中身を見て振り分けられる。",
              s: [ALB_HTTPS, RFC(8446, "TLS 1.3")],
              r: "ここで TLS を解くので、パスやホスト名、Cookie を読める。Web サーバーは暗号の計算をしなくてよい。",
              c: [
                {
                  id: "alb-cert", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：www.example.jp, example.jp",
                  r: "リスナーに入れた証明書。SNI の名前に合うものを出す。",
                  c: [{ id: "alb-acm", l: "証明書の管理サービス", full: "証明書の管理サービス（例えば AWS では ACM）", t: false, ly: "TLS", d: "クラウドの中でサーバー証明書を発行・保管し、ロードバランサーなどに配るサービス。秘密鍵を取り出さずに使え、期限の前に自動で更新できる。", s: [ALB_HTTPS, ALB_CERT], r: "証明書の更新し忘れで予約サイトが止まらないようにする。" }],
                },
                { id: "alb-secpol", l: "セキュリティポリシー", t: false, ly: "TLS", v: "例：TLS 1.3 と 1.2 だけを許す", d: "ロードバランサーが受け入れる TLS のバージョンと暗号の組み合わせを決めた設定。", s: [ALB_HTTPS, ALB_POL], r: "古い TLS 1.0 などを断り、安全な組み合わせだけで話す。" },
              ],
            },
            { id: "alb-redirect", l: "HTTPS へのリダイレクト", t: false, ly: "L7", v: "HTTP:80 → 301 https://www.example.jp/", d: "リスナールールのアクションの1つで、要求を別の URL（HTTP から HTTPS など）へ転送するよう答えること。サーバーには届かない。", s: [ALB_ACT], r: "http:// で来た利用者を、ロードバランサーだけで https:// へ案内する。" },
            { id: "alb-http2", l: "HTTP/2", ly: "L7", r: "利用者とは HTTP/2 で話し、後ろの Web サーバーとは既定で HTTP/1.1 で話す。ロードバランサーが変換する。" },
            {
              id: "alb-rule", l: "リスナールール", t: false, ly: "L7",
              d: "リスナーが受けた要求を、条件（ホスト名・パス・ヘッダーなど）に合わせてどのターゲットグループへ送るかを決める規則。優先度の順に評価する。",
              s: [ALB_RULE, ELB_HOW],
              r: "予約 API・画面・管理画面を、別々のサーバー群へ分ける。",
              c: [
                { id: "alb-path", l: "パスでの振り分け", t: false, ly: "L7", v: "/api/* → 予約 API のグループ、それ以外 → 画面のグループ", d: "要求の URL のパスの形（path-pattern）で行き先を決めること。", s: [ALB_RULE], r: "POST /api/reserve は予約 API のターゲットグループへ回す。" },
                { id: "alb-host", l: "ホストでの振り分け", t: false, ly: "L7", v: "admin.example.jp → 管理画面のグループ", d: "Host ヘッダーのホスト名（host-header）で行き先を決めること。1つのロードバランサーで複数のサイトをまとめられる。", s: [ALB_RULE], r: "同じロードバランサーで、管理画面を別のサーバー群に分ける。" },
              ],
            },
          ],
        },
        {
          id: "alb-tg", l: "ターゲットグループ", t: false, ly: "L7", v: "予約 API（HTTP : 80、IPv4、ターゲット 2〜10台）",
          d: "ロードバランサーが要求を渡す相手（サーバーなど）をまとめたもの。プロトコル・ポート・ヘルスチェック・振り分け方はグループごとに決める。",
          s: [ALB_TG],
          r: "オートスケールのグループとつないでおき、増えたサーバーは自動で登録、減ったサーバーは自動で登録解除される。",
          rel: ["asg"],
          c: [
            { id: "alb-ttype", l: "ターゲットの種類", t: false, ly: "L3", v: "instance（IPv4）", d: "ターゲットグループに登録する相手を、仮想マシンの ID・IP アドレスなどのどれで指定するかの種類。IPv4 と IPv6 のどちらで話すかもグループで決まる。", s: [ALB_TG], r: "IPv4 のグループなので、IPv6 で来た利用者の要求も後ろへは IPv4 で渡す。", rel: ["alb-dual"] },
            {
              id: "alb-hc", l: "ヘルスチェック", t: false, ly: "L7",
              d: "ロードバランサーが、登録したターゲットに定期的に要求を送って動いているかを確かめること。合格しているターゲットにだけ振り分ける。",
              s: [ALB_HC],
              r: "各 Web サーバーの /health を定期的に叩き、答えないサーバーには予約を回さない。",
              c: [
                { id: "alb-interval", l: "間隔とタイムアウト", t: false, ly: "L7", v: "30秒ごと・5秒で失敗（既定値）", d: "ヘルスチェックを送る間隔と、答えを待つ時間。答えがその時間内に来なければ失敗と数える。", s: [ALB_HC], r: "短くすると早く気づけるが、サーバーへの余計な要求が増える。" },
                { id: "alb-threshold", l: "しきい値", tc: ["ap"], ly: "L7", v: "異常：2回連続の失敗、正常に戻す：5回連続の成功（既定値）", r: "1回の失敗で外さず、続けて失敗したら外す。戻すときは慎重に、続けて成功してから戻す。" },
                { id: "alb-failopen", l: "フェイルオープン", t: false, ly: "L7", d: "健康なターゲットが足りないとき、ロードバランサーがヘルスチェックの結果にかかわらず登録済みの全ターゲットに送ること。", s: [ALB_TGA, ALB_HC], r: "全部が不合格でも予約を止めずに送り続ける。ただし原因が後ろにあればエラーは続く。" },
                { id: "alb-hcpath", l: "パスと成功コード", t: false, ly: "L7", v: "GET /health → 200", d: "ヘルスチェックで要求するパスと、合格とみなす HTTP のステータスコード（既定は 200）。", s: [ALB_HC], r: "トップページではなく、DB やキャッシュに届くかまで確かめる軽いページを用意する。", rel: ["weba-health"] },
              ],
            },
            {
              id: "alb-algo", l: "振り分け方", t: false, ly: "L7",
              d: "ターゲットグループの中から、要求を渡す1台を選ぶ方法。既定はラウンドロビン。",
              s: [ALB_TGA],
              r: "予約の処理は重さがまちまちなので、最小未処理リクエストを選んだ。",
              c: [
                { id: "alb-rr", l: "ラウンドロビン", tc: ["ccna"], ly: "L7", r: "健康なターゲットに順番に1つずつ渡す（既定）。要求の重さがそろっているときに向く。" },
                { id: "alb-slow", l: "スロースタート", t: false, ly: "L7", d: "新しく登録したターゲットに、決めた時間をかけて少しずつ要求を増やしていく設定。最小未処理リクエストとは一緒に使えない。", s: [ALB_TGA], r: "ラウンドロビンのときに、立ち上げ直後のサーバーにいきなり大量の予約が行かないようにする。" },
                { id: "alb-lor", l: "最小未処理リクエスト", t: false, ly: "L7", d: "処理中の要求がいちばん少ないターゲットに渡す振り分け方。要求の重さや、サーバーの能力がまちまちなときに向く。", s: [ALB_TGA], r: "重い予約を抱えたサーバーを避け、空いているサーバーへ回す。" },
              ],
            },
            {
              id: "alb-sticky", l: "スティッキーセッション", ly: "L7", v: "Cookie: AWSALB=…（期間ベースの例）",
              r: "同じ利用者を同じサーバーへ送り続ける設定。ここではセッションを外のキャッシュに置くので使わない（使うと増えたサーバーに要求が回りにくい）。",
              c: [{ id: "alb-lbcookie", l: "LB が作る Cookie", t: false, ly: "L7", d: "スティッキーセッションのためにロードバランサーが発行する Cookie。中身は暗号化され、どのターゲットに結び付けたかを覚える。", s: [ALB_TGA], r: "これを付けて来た要求は、振り分け方を飛ばして同じターゲットへ行く。" }],
            },
            { id: "alb-dereg", l: "登録解除の遅延", full: "登録解除の遅延（コネクションドレイニング）", t: false, ly: "L4", v: "300秒（既定値）", d: "ターゲットを外すとき、新しい要求は止め、処理中の要求が終わるまで決めた時間だけ待つこと。", s: [ALB_TGA], r: "スケールインで外すサーバーでも、書きかけの予約は最後まで処理させる。" },
          ],
        },
        {
          id: "alb-xff", l: "X-Forwarded-For", t: false, ly: "L7", v4: "X-Forwarded-For: 203.0.113.5", v6: "X-Forwarded-For: 2001:db8:1::20",
          d: "プロキシやロードバランサーが、元のクライアントの IP アドレスを書き足して後ろへ伝える HTTP ヘッダー。途中で書き換えられることもあるので、信頼できる機器が足した値だけを使う。",
          s: [ALB_XFF, RFC(7239, "Forwarded ヘッダー")],
          r: "Web サーバーから見た送信元はロードバランサーのノードになるので、利用者のアドレスはこのヘッダーで知る。",
          c: [
            { id: "alb-fwd", l: "Forwarded ヘッダー", t: false, ly: "L7", v: 'Forwarded: for=203.0.113.5;proto=https（IPv6 は for="[2001:db8:1::20]"）', d: "X-Forwarded-For などをまとめた標準の HTTP ヘッダー。for（元のクライアント）・proto（元のプロトコル）・by などを書き、IPv6 は角かっこと引用符で囲む。", s: [RFC(7239, "Forwarded ヘッダー")], r: "標準ではこちらが決まっている。L7 のロードバランサーは X-Forwarded-For 系を足すことが多い。" },
            { id: "alb-xfp", l: "X-Forwarded-Proto", t: false, ly: "L7", v: "https", d: "元のクライアントがロードバランサーに HTTP と HTTPS のどちらでつないだかを伝える HTTP ヘッダー。", s: [ALB_XFF], r: "後ろは HTTP なので、アプリはこれを見て「利用者とは HTTPS だった」と分かる。" },
          ],
        },
        {
          id: "alb-rproxy", l: "リバースプロキシ", ly: "L4",
          r: "利用者との接続とサーバーとの接続は別々。送信元も宛先もポートも、ロードバランサーで全部新しくなる。",
          c: [
            { id: "alb-mux", l: "接続の多重化", t: false, ly: "L4", d: "複数の利用者からの要求を、ロードバランサーとターゲットの間の少ない接続にまとめて流すこと。接続を作り直す手間が減る。", s: [ELB_HOW], r: "セールで利用者が何万人いても、Web サーバーとの接続は少なく済む。" },
            { id: "alb-idle", l: "アイドルタイムアウト", t: false, ly: "L4", v: "60秒（既定値）", d: "接続でデータが流れない時間がこれを超えると、ロードバランサーが接続を閉じる設定。", s: [ALB_LB], r: "サーバーがこの間に答えないと、ロードバランサーは 504 Gateway Timeout を返す。", rel: ["phone-status"] },
          ],
        },
        { id: "alb-5xx", l: "LB が返すエラー", t: false, ly: "L7", v: "502・503・504", d: "ロードバランサー自身が返す 5xx。502 はターゲットの応答がおかしい・接続を切られた、503 は登録されたターゲットがない、504 はターゲットが時間内に答えない、が主な原因。", s: [ALB_TS, RFC(9110, "HTTP の意味")], r: "サーバーが返した 500 と区別して、どこで起きたかを切り分ける手がかりにする。", rel: ["phone-status"] },
        { id: "alb-waf", l: "WAF", ly: "L7", r: "ロードバランサーにつないで、予約フォームへの攻撃や大量のボットの要求を手前で止めることもできる。" },
        { id: "alb-sg", l: "セキュリティグループ", t: false, ly: "L4", v: "LB：443 を 0.0.0.0/0 と ::/0 から許可", d: "機器（ネットワークインターフェース）ごとに付ける、クラウドの仮想のファイアウォール。許可のルールだけを書き、行きを許せば戻りは自動で通るステートフル。", s: [VPC_SG], r: "ロードバランサーには利用者からの 443 を、Web サーバーには「ロードバランサーのセキュリティグループから」の 80 だけを許す。" },
      ],
    },

    /* ---------------- VPC のプライベートサブネット ---------------- */
    {
      id: "weba", l: "Web（AZ-a）", full: "Web/AP サーバー（AZ-a の仮想マシン）", zone: "priv", col: 0, row: 1, icon: "server", t: false,
      v: "10.0.10.11",
      d: "予約の画面と API を動かすサーバー。クラウドの仮想マシン（例えば AWS では EC2 インスタンス）で、オートスケールのグループが起動・終了する。",
      s: [ASG_WHAT],
      r: "ロードバランサーから回ってきた予約の要求を処理する。自分の中には利用者の状態を持たない。",
      c: [
        { id: "weba-vm", l: "仮想マシン", ly: "L7", r: "起動テンプレートから作られる。どれも同じ中身なので、何台増やしても同じように動く。", rel: ["asg-lt"] },
        { id: "weba-ip", l: "プライベートIPアドレス", ly: "L3", v: "10.0.10.11", r: "インターネットからは届かないアドレス。ロードバランサーだけがここへ要求を送る。" },
        { id: "weba-server", l: "Webサーバ", ly: "L7", v: "HTTP : 80", r: "ロードバランサーとは暗号なしの HTTP で話す（VPC の中だけの通信）。" },
        { id: "weba-stateless", l: "ステートレス", ly: "L7", r: "セッションを自分のメモリに置かず、外のキャッシュに置く。だから、どのサーバーが止まっても、増えても減っても、利用者のログインは切れない。", rel: ["cache-share"] },
        { id: "weba-health", l: "/health の応答", t: false, ly: "L7", v: "200 OK", d: "ヘルスチェックのために用意する軽いページ。アプリが動き、DB やキャッシュにつながるときだけ 200 を返す。", s: [ALB_HC], r: "ロードバランサーが 30 秒ごとに確かめに来る。" },
        { id: "weba-log", l: "アクセスログ", ly: "L7", v: "client=203.0.113.5（X-Forwarded-For から）", r: "送信元はいつもロードバランサーなので、利用者のアドレスは X-Forwarded-For から取って記録する。", rel: ["alb-xff"] },
        { id: "weba-3tier", l: "3層構成", t: "3層クライアントサーバシステム", ly: "L7", r: "ロードバランサーの後ろに Web/AP、その後ろにキャッシュと DB。増やすのは真ん中の層だけで済む。" },
        { id: "weba-rw", l: "読み書きの分け方", t: false, ly: "L7", d: "データベースへの書き込みはプライマリへ、読み取りだけの問い合わせはレプリカへ、と接続先を分けること。", s: [RDS_RR], r: "空き状況の検索はレプリカへ、予約の確定はプライマリへ送る。", rel: ["db-replica", "db-primary"] },
      ],
    },
    {
      id: "webc", l: "Web（AZ-c）", full: "Web/AP サーバー（AZ-c。セール中に増えた1台を含む）", zone: "priv", col: 1, row: 1, icon: "server", t: false,
      v: "10.0.11.21（増えた1台は 10.0.11.22）",
      d: "AZ-a のサーバーと同じ起動テンプレートから作った予約サイトのサーバー。オートスケールが AZ の間で台数をそろえて起動する。",
      s: [ASG_WHAT, ASG_AZ],
      r: "AZ-c の側で予約を受ける。セールで足された新しい1台もここに入る。",
      c: [
        { id: "webc-boot", l: "起動とユーザーデータ", t: false, ly: "L7", d: "仮想マシンが起動するときに一度だけ実行させる設定やスクリプト。アプリの起動や設定の取り込みに使う。", s: [ASG_LT], r: "新しい1台は起動するとユーザーデータでアプリを立ち上げ、/health が 200 を返すようになる。", rel: ["asg-lt"] },
        { id: "webc-reg", l: "登録と初回のヘルスチェック", t: false, ly: "L7", d: "ターゲットグループに登録されたターゲットは、最初のヘルスチェックに1回合格すると正常とみなされ、要求を受け始める。", s: [ALB_HC], r: "オートスケールが自動で登録し、/health に合格したら予約が回ってくる。" },
        { id: "webc-drain", l: "登録解除中", t: false, ly: "L4", d: "ターゲットグループから外す途中の状態（draining）。新しい要求は来ず、処理中の要求が終わるのを待つ。", s: [ALB_TGA], r: "スケールインで終了するサーバーは、この状態で処理中の予約を終えてから止まる。", rel: ["alb-dereg"] },
      ],
    },
    {
      id: "asg", l: "オートスケール", full: "オートスケールのグループ（例えば AWS では EC2 Auto Scaling）", zone: "priv", col: 0, row: 0, icon: "chart-line", t: "オートスケーリング",
      r: "Web サーバーの台数を決めた範囲で自動で増減し、壊れたサーバーは作り直して、いつも希望の台数を保つ。",
      c: [
        { id: "asg-cap", l: "最小・希望・最大", t: false, ly: "L7", v: "最小 2・希望 2 → 4・最大 10", d: "グループの台数の範囲。希望の台数は最小以上・最大以下で、グループはいつも希望の台数を保とうとする。", s: [ASG_CAP], r: "ふだんは各 AZ に1台ずつの2台。最小を2にしておけば、夜にすいても1つの AZ だけにはならない。" },
        {
          id: "asg-lt", l: "起動テンプレート", t: false, ly: "L7", v: "マシンイメージ・インスタンスの種類・セキュリティグループ・ユーザーデータ",
          d: "仮想マシンを起動するときの設定一式をまとめたひな形。版（バージョン）を分けて管理できる。",
          s: [ASG_LT],
          r: "これがあるので、増やすサーバーはいつも同じ中身・同じ設定になる。",
          c: [{ id: "asg-image", l: "マシンイメージ", full: "マシンイメージ（例えば AWS では AMI）", t: false, ly: "L7", d: "OS とアプリを入れた状態のディスクの写し。ここから仮想マシンを起動する。", s: [ASG_LT], r: "アプリを入れ済みのイメージにしておくと、起動から予約を受けられるまでが短くなる。" }],
        },
        {
          id: "asg-policy", l: "ターゲット追跡", full: "ターゲット追跡のスケーリングポリシー", t: false, ly: "L7", v: "グループの平均 CPU 使用率を 50% に保つ",
          d: "決めた指標（平均 CPU 使用率など）を目標の値に近づけるように、台数を自動で計算して増減するポリシー。",
          s: [ASG_TT],
          r: "セールで平均 CPU が 50% を超えたら増やし、下回ったら減らす。",
          c: [
            { id: "asg-cpu", l: "使用率", full: "CPU 使用率（グループの平均）", tc: ["ap"], ly: "L7", v: "50% → 85%", r: "監視の仕組みが集めたグループ全体の平均。目標の 50% から離れるとアラームが鳴る。" },
            { id: "asg-out", l: "スケールアウト", ly: "L7", r: "台数を2から4へ増やす。2台が足されるのは、目標に戻るまでに要る台数を切り上げて計算するから。" },
            { id: "asg-in", l: "スケールイン", ly: "L7", r: "セールが終わって CPU が下がったら、台数を減らして費用を抑える。" },
            { id: "asg-warm", l: "ウォームアップ", t: false, ly: "L7", v: "例：120秒", d: "起動したばかりのサーバーの数値を、決めた時間がたつまでグループの平均に入れない設定。起動中の高い CPU で増やしすぎないようにする。", s: [ASG_TT, ASG_WARM], r: "新しいサーバーの立ち上がり中の数値で、さらに増やしたり減らしたりしないようにする。" },
          ],
        },
        { id: "asg-protect", l: "スケールインの保護", t: false, ly: "L7", d: "指定したサーバーを、スケールインで終了させる対象から外す設定。", s: [ASG_PROT], r: "長い処理（予約の集計など）を受け持つ1台に付け、途中で消されないようにする。" },
        {
          id: "asg-hc", l: "LB のヘルスチェックを使う", t: false, ly: "L7",
          d: "オートスケールのグループが、仮想マシンの状態だけでなくロードバランサーのヘルスチェックの結果でも故障を判断し、異常なサーバーを作り直す設定。",
          s: [ASG_LB],
          r: "マシンは動いていてもアプリが止まったサーバーを、自動で新しいサーバーに入れ替える。",
          c: [{ id: "asg-grace", l: "猶予期間", full: "ヘルスチェックの猶予期間", t: false, ly: "L7", v: "例：300秒", d: "起動したサーバーのヘルスチェックの結果を、決めた時間がたつまで判断に使わない設定。", s: [ASG_GRACE], r: "立ち上げ中で /health がまだ答えないサーバーを、壊れたと見なして消さないようにする。" }],
        },
        { id: "asg-multiaz", l: "AZ の間でそろえる", t: false, ly: "L7", d: "オートスケールのグループが、有効な AZ の間でサーバーの台数をそろえて起動すること。1つの AZ で起動できなければ別の AZ で起動する。", s: [ASG_AZ], r: "4台に増やすときは AZ-a に2台、AZ-c に2台になる。" },
        { id: "asg-hook", l: "ライフサイクルフック", t: false, ly: "L7", d: "オートスケールがサーバーを起動したあと・終了する前に一時停止させ、準備や後片付けの処理をはさむ仕組み。", s: [ASG_HOOK], r: "終了の前にログを外へ送り切るなど、消える前の後片付けに使う。" },
        { id: "asg-hscale", l: "水平負荷分散システム", ly: "L7", r: "同じ役割のサーバーを並べて、要求を分け合う形。オートスケールはこの台数を自動で変える。" },
        { id: "asg-iac", l: "IaC", ly: "L7", r: "VPC・ロードバランサー・グループ・起動テンプレートの設定をコードで書いておけば、同じ構成を作り直せる。" },
        { id: "asg-up", l: "スケールアップ", ly: "L7", r: "1台を大きな仮想マシンに替えるやり方。止めて替える必要があり上限もあるので、急な混雑には台数を増やすスケールアウトで応える。" },
        { id: "asg-capplan", l: "キャパシティプランニング", ly: "L7", r: "去年のセールの数から最大の台数を見積もる。最大を小さくしすぎると、オートスケールがそこで止まる。" },
      ],
    },

    /* ---------------- データの層 ---------------- */
    {
      id: "cache", l: "キャッシュ", full: "セッションを置くキャッシュ（例えば AWS では ElastiCache）", zone: "data", col: 0, row: 0, icon: "server-bolt", t: "インメモリデータベース",
      v: "10.0.20.30",
      r: "ログインのセッションや予約の途中の入力をメモリに置き、どの Web サーバーからも読み書きできるようにする。",
      c: [
        { id: "cache-share", l: "セッション共有", ly: "L7", r: "セッションを Web サーバーの外に置くことで、サーバーをステートレスにできる。スティッキーセッションが要らなくなる。", rel: ["weba-stateless", "alb-sticky"] },
        { id: "cache-sid", l: "セッションID", tc: ["ap"], ly: "L7", v: "キー：sess:7f3a…", r: "Cookie で届いたセッション ID をキーにして、利用者の状態を引く。" },
        { id: "cache-redis", l: "Redis", ly: "L7", v: "TCP 6379", r: "キャッシュのエンジンの例。キーと値の形で、ミリ秒より短い時間で答える。" },
        { id: "cache-ttl", l: "有効期限", t: false, ly: "L7", v: "30分", d: "キーに付ける寿命。期限が来たキーは自動で消える（Redis の EXPIRE など）。", s: [REDIS_EXPIRE], r: "放っておかれたセッションは 30 分で消え、メモリがあふれないようにする。" },
        { id: "cache-port", l: "キャッシュのポート", t: false, ly: "L4", v: "TCP 6379", d: "Redis 互換のキャッシュが接続を待ち受けるポート番号。既定は 6379 番。", s: [REDIS_CONF, CACHE], r: "セキュリティグループで、Web サーバーのグループからの 6379 だけを許す。" },
        { id: "cache-fo", l: "フェールオーバ", ly: "L7", r: "キャッシュも別の AZ にレプリカを置き、主が止まったら自動で切り替える。ここが止まると全員のログインが切れる。" },
      ],
    },
    {
      id: "db", l: "DB", full: "データベース（プライマリと読み取りレプリカ。例えば AWS では RDS）", zone: "data", col: 0, row: 1, icon: "database", t: "データベースサーバ",
      v: "プライマリ 10.0.20.40、レプリカ 10.0.21.41",
      r: "ツアーの在庫と予約を記録する。Web サーバーと違って台数を気軽に増やせないので、読み取りをレプリカに逃がす。",
      c: [
        { id: "db-primary", l: "プライマリ", t: false, ly: "L7", d: "データベースで書き込みを受け付ける本体。更新はここで行い、レプリカへ写す。", s: [RDS_RR], r: "予約の確定（在庫を減らして予約を記録）はここだけで行う。" },
        {
          id: "db-replica", l: "読み取りレプリカ", t: false, ly: "L7",
          d: "プライマリの読み取り専用の写し。読み取りの問い合わせをこちらに回して、プライマリの負荷を減らす。",
          s: [RDS_RR],
          r: "セールで増える「空き状況を見る」だけの問い合わせを受け持つ。",
          c: [
            { id: "db-repl", l: "レプリケーション", ly: "L7", r: "プライマリの更新は非同期でレプリカに写る。少し遅れて届く。" },
            { id: "db-lag", l: "レプリカの遅れ", t: false, ly: "L7", d: "非同期のレプリケーションで、プライマリの更新がレプリカに届くまでの時間差。", s: [RDS_RR], r: "レプリカで「空きあり」でも、確定はプライマリで在庫を確かめ直す。" },
          ],
        },
        { id: "db-maz", l: "マルチ AZ", t: false, ly: "L7", d: "別の AZ に同期のスタンバイを置き、プライマリが止まったら自動で切り替えるデータベースの構成。スタンバイは読み取りには使えない。", s: [RDS_MAZ], r: "AZ-a が止まっても予約の記録を失わない。読み取りを増やす読み取りレプリカとは目的が違う。" },
        { id: "db-tx", l: "トランザクション", ly: "L7", r: "在庫を1つ減らすことと予約を記録することを、全部成功か全部取り消しかでまとめる。" },
        { id: "db-lock", l: "排他制御", ly: "L7", v: "SELECT … FOR UPDATE", r: "同じ最後の1席に2台の Web サーバーから同時に予約が来ても、行ロックで1件だけ通す。", rel: ["db-tx"] },
        { id: "db-conn", l: "接続の上限", t: false, ly: "L4", v: "max_connections", d: "DBMS が同時に受け付ける接続の数の上限。超えると新しい接続は断られる。", s: [PG_CONN], r: "Web サーバーを10台に増やすと接続も増える。アプリ側で接続を使い回し（プール）、上限を超えないようにする。", rel: ["asg-cap"] },
        { id: "db-port", l: "DBMSのポート", t: false, ly: "L4", v: "TCP 5432（PostgreSQL）", d: "DBMS が接続を待ち受けるポート番号。PostgreSQL は 5432 番が初期値。", s: [PG_CONN], r: "Web サーバーのセキュリティグループからだけ受ける。台数が増えると接続の数も増えるので上限に気をつける。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["isprt", "dns"], ["isprt", "igw"],
    ["igw", "alb"], ["alb", "weba"], ["alb", "webc"], ["asg", "weba"], ["asg", "webc"], ["asg", "alb"],
    ["weba", "cache"], ["webc", "cache"], ["weba", "db"], ["webc", "db"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 0 */ { ip: 4, t: "スマホを家の Wi-Fi につなぐ。ルーターの DHCP サーバーから 192.168.1.20 とデフォルトゲートウェイ 192.168.1.1 をもらう。", path: ["phone", "rt", "phone"], on: ["phone-addr", "rt-dhcp", "rt-gw"] },
    /* 1 */ { ip: 6, t: "スマホを家の Wi-Fi につなぐ。ルーターの RA でプレフィックス 2001:db8:1::/64 を知り、2001:db8:1::20 を作る。", path: ["phone", "rt", "phone"], on: ["phone-addr", "rt-ra", "rt-gw"] },
    /* 2 */ { t: "夏休みのセールの知らせを見て、予約サイト https://www.example.jp/ を開く。スタブリゾルバーが A と AAAA を両方、プロバイダのリゾルバーに問い合わせる（Happy Eyeballs の準備）。", path: ["phone", "rt", "isprt", "resolver"], on: ["phone-stub", "phone-he"] },
    /* 3 */ { t: "リゾルバーはルートと .jp をたどり、example.jp を受け持つクラウドの DNS サービスに聞く。www.example.jp は ALIAS でロードバランサーの名前に結び付けてある。CNAME と違い、ゾーンの頂点 example.jp にも置ける。", path: ["resolver", "isprt", "dns", "isprt", "resolver"], on: ["res-iter", "dns-zone", "dns-alias", "dns-cname", "dns-apex"] },
    /* 4 */ { ip: 4, t: "DNS サービスはロードバランサーの今のノードのアドレスを調べ、A レコード 198.51.100.10 と 198.51.100.20（AZ ごとに1つ）を TTL 60 秒で答える。", path: ["resolver", "isprt", "rt", "phone"], on: ["dns-a", "dns-ttl", "res-ttl", "phone-a", "alb-nodes"] },
    /* 5 */ { ip: 6, t: "ロードバランサーはデュアルスタックなので、AAAA レコード 2001:db8:100::10 と 2001:db8:100:1::20 も TTL 60 秒で返る。スマホは IPv6 を先に試す。", path: ["resolver", "isprt", "rt", "phone"], on: ["dns-aaaa", "dns-ttl", "res-ttl", "phone-aaaa", "alb-dual", "phone-he"] },
    /* 6 */ { ip: 4, t: "AZ-a のノード 198.51.100.10 の 443 番へ TCP の SYN を送る。家のルーターが NAPT で送信元を 203.0.113.5:61001 に書き換え、海底ケーブルを通って東京へ。", path: ["phone", "rt", "isprt", "igw"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.20", dip: "198.51.100.10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.10", ttl: "63", sport: "61001", dport: "443", note: "NAPT で送信元の IP とポートが書き換わる。MAC はルーターを越えるたびに付け替わり、TTL は1減る。" },
      { seg: ["isprt", "igw"], sip: "203.0.113.5", dip: "198.51.100.10", ttl: "54", sport: "61001", dport: "443", note: "インターネットのルーターを何台も通るので、TTL はその数だけ減っている。" },
    ], on: ["phone-tcp", "phone-port", "phone-ip4hdr", "rt-napt", "rt-global", "isprt-bgp", "isprt-ttl"] },
    /* 7 */ { ip: 6, t: "AZ-a のノード 2001:db8:100::10 の 443 番へ TCP の SYN を送る。IPv6 では NAPT がなく、送信元 2001:db8:1::20 のまま東京へ。", path: ["phone", "rt", "isprt", "igw"], pk: [
      { seg: ["phone", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::20", dip: "2001:db8:100::10", ttl: "64", sport: "50000", dport: "443" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::20", dip: "2001:db8:100::10", ttl: "63", sport: "50000", dport: "443", note: "IPv6 はアドレスもポートもそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "igw"], sip: "2001:db8:1::20", dip: "2001:db8:100::10", ttl: "54", sport: "50000", dport: "443", note: "途中のルーターの数だけホップリミットが減る。" },
    ], on: ["phone-tcp", "phone-port", "phone-ip6hdr", "isprt-bgp", "isprt-ttl"] },
    /* 8 */ { t: "東京リージョンの VPC の入口、インターネットゲートウェイに着く。IPv4 は宛先のパブリックアドレスをノードのプライベートアドレス 10.0.0.10 に1対1で変換する（IPv6 は変換しない）。ルートテーブルでパブリックサブネットへ入り、ネットワーク ACL とセキュリティグループが 443 番を通す。", path: ["isprt", "igw", "alb"], pk: [
      { seg: ["isprt", "igw"], sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["198.51.100.10", "2001:db8:100::10"], ttl: "54", sport: ["61001", "50000"], dport: "443" },
      { seg: ["igw", "alb"], sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["10.0.0.10", "2001:db8:100::10"], sport: ["61001", "50000"], dport: "443", note: "IPv4 はインターネットゲートウェイが宛先をノードのプライベートアドレスに変える。ポートと送信元はそのまま。IPv6 は何も変えない。" },
    ], on: ["igw-region", "igw-az", "igw-vpc", "igw-pubsub", "igw-rtb", "igw-nat", "igw-nacl", "alb-sg"] },
    /* 9 */ { t: "ロードバランサーのノードが SYN/ACK を返して TCP がつながる。スマホは TLS 1.3 の ClientHello に SNI（www.example.jp）と ALPN（h2）を入れて送る。リスナーは HTTPS の 443 番で待っている。", path: ["igw", "alb", "igw", "isprt", "rt", "phone", "rt", "isprt", "igw", "alb"], on: ["alb-listener", "phone-tls", "phone-sni", "phone-alpn", "alb-rproxy"] },
    /* 10 */ { t: "ロードバランサーが SNI に合う証明書を選び、セキュリティポリシーで許す TLS 1.3 で答える。証明書は管理サービスが自動で更新している。スマホは証明書を確かめ、TLS がつながる。", path: ["alb", "igw", "isprt", "rt", "phone"], on: ["alb-tls", "alb-cert", "alb-acm", "alb-secpol", "phone-cert"] },
    /* 11 */ { t: "HTTP/2 で予約の要求 POST /api/reserve を送る。Host（:authority）は www.example.jp、ログインのセッション ID は Cookie に入れる。ロードバランサーが TLS を解いて中身を読む。", path: ["phone", "rt", "isprt", "igw", "alb"], on: ["phone-http", "phone-post", "phone-host", "phone-cookie", "alb-http2", "alb-tls"] },
    /* 12 */ { t: "リスナールールを優先度の順に当てる。ホスト名は www、パスが /api/* なので予約 API のターゲットグループに決まる。L4 のロードバランサーは HTTP の中身を見ないので、ここまではできない。", path: ["alb"], on: ["alb-rule", "alb-host", "alb-path", "alb-tg", "alb-l4l7", "alb-nlb", "alb-flowhash"] },
    /* 13 */ { t: "ターゲットグループの中のヘルスチェックに合格したサーバーから、処理中の要求がいちばん少ない1台を選ぶ（最小未処理リクエスト）。クロスゾーン負荷分散で、AZ-c のサーバーも候補に入る。", path: ["alb"], on: ["alb-algo", "alb-lor", "alb-rr", "alb-crosszone", "alb-hc"] },
    /* 14 */ { t: "選んだ AZ-a の Web サーバーへ、別の TCP 接続（HTTP/1.1・80 番）で要求を渡す。送信元はノードの 10.0.0.10 になるので、利用者のアドレスは X-Forwarded-For に書き足す。IPv6 の利用者でも、後ろは IPv4 で話す。", path: ["alb", "weba"], pk: [
      { seg: ["phone", "alb"], sip: ["203.0.113.5", "2001:db8:1::20"], dip: ["10.0.0.10", "2001:db8:100::10"], sport: ["61001", "50000"], dport: "443", "プロトコル": "HTTP/2（TLS の中）" },
      { seg: ["alb", "weba"], sip: "10.0.0.10", dip: "10.0.10.11", ttl: "64", sport: "40001", dport: "80", "プロトコル": "HTTP/1.1", "X-Forwarded-For": ["203.0.113.5", "2001:db8:1::20"], "X-Forwarded-Proto": "https", note: "ロードバランサーで TLS も TCP も終わり、新しい接続になる。IP・ポート・TTL がすべて変わり、元の送信元はヘッダーに移る。" },
    ], on: ["alb-rproxy", "alb-mux", "alb-xff", "alb-fwd", "alb-xfp", "alb-dual", "weba-ip", "weba-server", "weba-log"] },
    /* 15 */ { t: "Web サーバーは自分ではセッションを持たない（ステートレス）。Cookie のセッション ID をキーに、キャッシュの 6379 番から利用者のログイン状態を引く。", path: ["weba", "cache", "weba"], pk: [
      { seg: ["weba", "cache"], sip: "10.0.10.11", dip: "10.0.20.30", ttl: "64", sport: "45000", dport: "6379", "キー": "sess:7f3a…", note: "VPC の中の通信。どの Web サーバーからでも同じキーで同じセッションが引ける。" },
    ], on: ["weba-stateless", "cache-share", "cache-sid", "cache-redis", "cache-port", "cache-ttl"] },
    /* 16 */ { t: "空き状況は読み取りレプリカで調べ、予約の確定はプライマリでトランザクションにする。最後の1席の取り合いは行ロックで1件だけ通す。レプリカは少し遅れるので、確定の前にプライマリで在庫を確かめ直す。", path: ["weba", "db", "weba"], on: ["weba-rw", "db-replica", "db-repl", "db-lag", "db-primary", "db-tx", "db-lock", "db-port"] },
    /* 17 */ { t: "201 Created の応答がロードバランサーを通って返る。ロードバランサーが TLS で包み直し、IPv4 はインターネットゲートウェイと家のルーターが逆の変換をしてスマホに届く。", path: ["weba", "alb", "igw", "isprt", "rt", "phone"], pk: [
      { seg: ["weba", "alb"], sip: "10.0.10.11", dip: "10.0.0.10", ttl: "64", sport: "80", dport: "40001", "プロトコル": "HTTP/1.1" },
      { seg: ["alb", "igw"], sip: ["10.0.0.10", "2001:db8:100::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61001", "50000"], "プロトコル": "HTTP/2（TLS の中）", note: "ロードバランサーが利用者との接続に戻して返す。" },
      { seg: ["igw", "isprt"], sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["203.0.113.5", "2001:db8:1::20"], ttl: "64", sport: "443", dport: ["61001", "50000"], note: "IPv4 はインターネットゲートウェイが送信元をパブリックアドレスに戻す。IPv6 はそのまま。" },
      { seg: ["rt", "phone"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["198.51.100.10", "2001:db8:100::10"], dip: ["192.168.1.20", "2001:db8:1::20"], ttl: "54", sport: "443", dport: "50000", note: "IPv4 は家のルーターが NAPT の変換表を見て、宛先をスマホの 192.168.1.20:50000 に戻す。" },
    ], on: ["phone-status", "rt-napt", "igw-nat", "alb-tls"] },
    /* 18 */ { t: "その間もロードバランサーは 30 秒ごとに各サーバーの /health を叩く。5 秒で答えがなければ失敗、2 回続けば外し、5 回続けて成功すれば戻す。", path: ["alb", "weba", "alb", "webc", "alb"], on: ["alb-hc", "alb-interval", "alb-threshold", "alb-hcpath", "weba-health"] },
    /* 19 */ { t: "セールが始まり要求が一気に増える。グループの平均 CPU 使用率が 50% を超えて 85% に。ターゲット追跡のポリシーが、希望の台数を 2 から 4 に上げる（最大は 10）。", path: ["weba", "asg"], on: ["asg-policy", "asg-cpu", "asg-out", "asg-cap", "asg-capplan", "asg-up"] },
    /* 20 */ { t: "オートスケールが起動テンプレートからサーバーを2台起動する。AZ の間でそろえるので、AZ-a と AZ-c に1台ずつ。新しいサーバーはユーザーデータでアプリを立ち上げる。", path: ["asg", "weba", "asg", "webc"], on: ["asg-lt", "asg-image", "asg-multiaz", "weba-vm", "webc-boot"] },
    /* 21 */ { t: "新しいサーバーはターゲットグループに自動で登録され、初回のヘルスチェックに合格すると予約が回ってくる。ウォームアップの間は CPU の平均に数えず、猶予期間の間は壊れたと見なさない。", path: ["asg", "alb", "webc", "alb"], pk: [
      { seg: ["alb", "webc"], sip: "10.0.1.20", dip: "10.0.11.22", ttl: "64", sport: "40100", dport: "80", "要求": "GET /health", note: "AZ-c のノードから、新しいサーバーへのヘルスチェック。200 が返れば正常になる。" },
    ], on: ["webc-reg", "alb-hc", "asg-warm", "asg-hc", "asg-grace"] },
    /* 22 */ { t: "ロードバランサー自体も通信量に合わせてノードを増やし、DNS の答えを入れ替える。TTL が 60 秒なので、利用者はすぐ新しいノードへ向かう。AZ を2つ使うので単一障害点にもならない。", path: ["alb", "dns"], on: ["alb-scale", "alb-nodes", "alb-spof", "dns-ttl"] },
    /* 23 */ { t: "セールが終わり CPU が下がると、スケールインで台数を戻す。外すサーバーは登録解除中になり、処理中の予約を最大 300 秒待ってから終了する。保護を付けた1台は終了させない。", path: ["asg", "alb", "webc"], on: ["asg-in", "asg-protect", "alb-dereg", "webc-drain", "alb-sticky", "alb-lbcookie"] },
  ],

  /* 障害モード。after はふつうの手順の先頭から何個を使うか */
  faults: [
    {
      id: "cache-down", l: "セッションのキャッシュに届かない",
      after: 15,
      at: "cache",
      steps: [
        { t: "Web サーバーがセッションを引こうとキャッシュの 6379 番へつなぐが、答えがない（キャッシュのノードが止まり、切り替えも済んでいない）。アプリは数秒待ってあきらめる。", path: ["weba", "cache"], on: ["weba-stateless", "cache-port", "cache-fo"] },
        { t: "ステートレスにしたぶん、セッションはどこにもない。どの Web サーバーに振り分け直しても同じで、ロードバランサーは悪くない。/health もキャッシュを確かめているので、全部のサーバーが不合格になる。", path: ["weba", "alb", "webc"], on: ["cache-share", "weba-health", "alb-hc"] },
        { t: "全部のターゲットが不合格になると、ロードバランサーは全部に送り続ける（フェイルオープン）。アプリは 500 を返すかログイン画面に戻し、利用者には「エラーが発生しました」や「もう一度ログインしてください」と出て、入力途中の予約が消える。", path: ["alb", "igw", "isprt", "rt", "phone"], on: ["phone-status", "phone-cookie"] },
      ],
      check: "ロードバランサーのメトリクスで HTTPCode_Target_5XX_Count（サーバーが返したエラー）が増え、HTTPCode_ELB_5XX_Count は増えていなければ後ろの問題。Web サーバーのログで 10.0.20.30:6379 への接続失敗を見て、キャッシュの状態とセキュリティグループを確かめる。",
    },
    {
      id: "max-too-small", l: "最大の台数が小さすぎてスケールアウトが止まる",
      after: 20,
      at: "asg",
      steps: [
        { t: "ポリシーは CPU を 50% に戻すため台数を増やそうとするが、最大が 2（最小と同じ）のまま残っていた。希望の台数は最大を超えられず、1台も増えない。", path: ["asg"], on: ["asg-cap", "asg-policy", "asg-out", "asg-capplan"] },
        { t: "2台の CPU は 100% に張り付く。最小未処理リクエストで空いている方へ回しても、どちらも埋まっていて応答がどんどん遅くなる。", path: ["alb", "weba", "alb", "webc"], on: ["alb-lor", "asg-cpu", "weba-server"] },
        { t: "サーバーが 60 秒のアイドルタイムアウトの間に答えず、ロードバランサーは 504 Gateway Timeout を返す。利用者の画面は長く読み込んだ末に「504 Gateway Timeout」と出て、予約ボタンを押し直す人が増え、さらに混む。", path: ["alb", "igw", "isprt", "rt", "phone"], on: ["alb-idle", "phone-status"] },
      ],
      check: "オートスケールのアクティビティ履歴と最小・希望・最大を見て、希望が最大に張り付いていないか確かめる。ロードバランサーの TargetResponseTime と HTTPCode_ELB_504_Count が増えていれば、最大を上げるか、セールの前に台数を増やしておく。",
    },
    {
      id: "hc-blocked", l: "新しいサーバーのヘルスチェックがセキュリティグループで止まる",
      after: 21,
      at: "webc",
      steps: [
        { t: "起動テンプレートの新しい版で、Web サーバーのセキュリティグループの付け方を間違え、ロードバランサーからの 80 番を許していなかった。新しいサーバーへの /health は届かず、5 秒でタイムアウトする。", path: ["alb", "webc"], pk: [
          { seg: ["alb", "webc"], sip: "10.0.1.20", dip: "10.0.11.22", ttl: "64", sport: "40100", dport: "80", "要求": "GET /health", note: "セキュリティグループが黙って捨てるので、RST も返らずタイムアウトになる。" },
        ], on: ["alb-sg", "asg-lt", "alb-interval", "webc-reg"] },
        { t: "ヘルスチェックに一度も合格しないので、新しいサーバーには予約が回らない。猶予期間が過ぎると、オートスケールは異常と見なして終了し、同じ起動テンプレートでまた作る。これを繰り返す。", path: ["alb", "asg", "webc"], on: ["alb-threshold", "asg-hc", "asg-grace", "asg-lt"] },
        { ip: 6, t: "IPv6 の利用者も同じ。ロードバランサーの手前は IPv6 でも、後ろのヘルスチェックと要求は IPv4 で、同じセキュリティグループに止められる。", path: ["alb", "webc"], on: ["alb-dual", "alb-sg"] },
        { t: "台数の上では4台でも、実際に予約を受けるのは最初の2台だけ。そこに要求が集まって遅くなり、利用者の画面は読み込みが長引いたり、ときどき「504 Gateway Timeout」と出たりする。", path: ["alb", "weba", "alb", "igw", "isprt", "rt", "phone"], on: ["alb-hc", "asg-cap", "phone-status"] },
      ],
      check: "ターゲットグループのターゲットの状態と理由（Target.Timeout）を見る。Web サーバーのセキュリティグループに、ロードバランサーのセキュリティグループからの TCP 80 があるかを確かめ、起動テンプレートの版を見比べる。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17、ICMP は 1。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL やアドレスが変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.20（家の NAPT のあとは 203.0.113.5。ロードバランサーから後ろはノードの 10.0.0.10）。"],
        ["宛先IPアドレス", 32, "198.51.100.10（インターネットゲートウェイの NAT のあとは 10.0.0.10。後ろの接続では Web サーバーの 10.0.10.11）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17、ICMPv6 は 58。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::20。ロードバランサーまで変わらない。"],
        ["宛先IPアドレス", 128, "2001:db8:100::10（AZ-a のノード）。後ろの Web サーバーへは IPv4 の別の接続になる。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（IPv4 は NAPT のあと 61001）。ロードバランサーから後ろの接続では 40001 など。"], ["宛先ポート", 16, "443（HTTPS のリスナー）。後ろの接続では 80。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
  },
};
