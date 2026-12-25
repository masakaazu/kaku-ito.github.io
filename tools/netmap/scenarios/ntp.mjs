/*
  シナリオ16：那覇の自宅 PC の時計を、NTP でインターネットの時刻サーバーに合わせる

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/ntp.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 2606 に準じた example.jp）と、私設の 192.168.0.0/16 を使う。
  NICT の公開 NTP（ntp.nict.jp）とインターネットマルチフィードの公開 NTP（ntp.jst.mfeed.ad.jp）は
  実在のサービスの名前で書くが、アドレスは例の値にしてある。プロバイダの NTP サーバーは仮の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const NICT_NTP = { label: "NICT「公開NTP」（ntp.nict.jp、日本標準時に直結した時刻サーバ）", href: "https://jjy.nict.go.jp/tsp/PubNtp/index.html" };
const NICT_FAQ = { label: "NICT「NICT公開NTP FAQ」（stratum 1・精度・処理能力・問い合わせ回数・IPv6・2036年）", href: "https://jjy.nict.go.jp/tsp/PubNtp/qa.html" };
const NICT_JJY = { label: "NICT「標準電波の出し方」（JJY の送信所・周波数・日本標準時の作り方）", href: "https://jjy.nict.go.jp/jjy/trans/index.html" };
const NICT_ACCESS = { label: "NICT「アクセス」（本部：東京都小金井市貫井北町4-2-1）", href: "https://www.nict.go.jp/about/access.html" };
const NICT_LEAP = { label: "NICT 報道発表「うるう秒」挿入のお知らせ（2017年1月1日 8時59分60秒）", href: "https://www.nict.go.jp/press/2016/07/08-1.html" };
const BIPM_R4 = { label: "BIPM「第27回国際度量衡総会（2022年）決議4」（UT1−UTC の上限を2035年までに広げる）", href: "https://www.bipm.org/en/cgpm-2022/resolution-4" };
const GOOGLE_SMEAR = { label: "Google Public NTP「Leap Smear」（正午から正午までの24時間でならす）", href: "https://developers.google.com/time/smear" };
const MFEED = { label: "インターネットマルチフィード「時刻情報提供サービス for Public とは」（JPNAP 経由で多くの ISP に隣接）", href: "https://www.mfeed.ad.jp/ntp/overview/" };
const MFEED_USE = { label: "インターネットマルチフィード「PUBLIC NTP の使い方」（ntp.jst.mfeed.ad.jp）", href: "https://www.mfeed.ad.jp/ntp/usage/" };
const CISA_NTP = { label: "CISA「NTP Amplification Attacks Using CVE-2013-5211」（monlist と対策）", href: "https://www.cisa.gov/news-events/alerts/2014/01/13/ntp-amplification-attacks-using-cve-2013-5211" };
const MS_W32TIME = { label: "Microsoft Learn「Windows タイム サービスのしくみ」", href: "https://learn.microsoft.com/ja-jp/windows-server/networking/windows-time-service/how-the-windows-time-service-works" };
const MAN_RTC = { label: "Linux man-pages rtc(4)（電池で動くハードウェアの時計）", href: "https://man7.org/linux/man-pages/man4/rtc.4.html" };
const CHRONY = { label: "chrony プロジェクト（NTP の実装）", href: "https://chrony-project.org/" };
const MAN_CLOCK = { label: "Linux man-pages clock_gettime(2)（CLOCK_MONOTONIC）", href: "https://man7.org/linux/man-pages/man2/clock_gettime.2.html" };

export default {
  id: "ntp",
  order: 16,
  title: "PC の時計をインターネットで合わせる（NTP）",
  lead: "那覇の自宅 PC が、プロバイダの NTP サーバーに UDP 123 番で時刻を問い合わせ、ストラタムの階層を東京・大手町のストラタム2、小金井の NICT のストラタム1とたどって、日本標準時に合うまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "IX とストラタム2", place: "tokyo", line: 0 },
    { id: "nict", label: "NICT（日本標準時）", place: "koganei", line: 0 },
    { id: "atk", label: "攻撃の例", place: "osaka", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（PC は那覇、IX とストラタム2は東京・大手町あたり）。
     NICT は実際の本部の場所（東京都小金井市）。大手町と近いので、まとまりを東西に少しずらす（dx）。
     標準電波の送信所2か所は点だけ置く */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "osaka", label: "大阪", sub: "攻撃者（仮の例）", lon: 135.5, lat: 34.69, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とストラタム2の NTP", lon: 139.77, lat: 35.69, lab: "below", dx: 4 },
      { id: "koganei", label: "東京・小金井", sub: "NICT（日本標準時・ストラタム1）", lon: 139.49, lat: 35.71, lab: "above", dx: -4 },
      { id: "ohtakadoya", label: "おおたかどや山", sub: "標準電波 40 kHz（福島県田村市）", lon: 140.85, lat: 37.37, lab: "left" },
      { id: "hagane", label: "はがね山", sub: "標準電波 60 kHz（佐賀県佐賀市）", lon: 130.18, lat: 33.47, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。那覇〜大手町は海底ケーブルと基幹回線、大手町〜小金井は専用線とインターネット（道は仮の例）、大阪〜大手町は基幹回線
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "tokyo", to: "koganei", pts: [[139.77, 35.69], [139.63, 35.70], [139.49, 35.71]] },
      { from: "osaka", to: "tokyo", pts: [[135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 標準電波（長波）。送信所から電波時計へ届く向きの例
    lines: [
      { l: "標準電波 JJY 40 kHz", kind: "radio", pts: [[140.85, 37.37], [140.4, 37.0], [139.95, 36.6]] },
      { l: "標準電波 JJY 60 kHz", kind: "radio", pts: [[130.18, 33.47], [130.6, 33.1], [131.0, 32.7]] },
    ],
    sources: [
      NICT_ACCESS, NICT_JJY, NICT_NTP, MFEED,
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(5905, "NTPv4"), RFC(4330, "SNTPv4"), RFC(8633, "NTP の運用の勧め"), RFC(8915, "NTS"),
    RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"), RFC(4787, "NAT の UDP の振る舞い"),
    RFC(2132, "DHCP のオプション"), RFC(2827, "入口フィルタリング"), RFC(5280, "X.509 証明書"), RFC(6238, "TOTP"), RFC(4120, "Kerberos"),
    NICT_NTP, NICT_FAQ, NICT_JJY, NICT_LEAP, BIPM_R4, GOOGLE_SMEAR, MFEED, MFEED_USE, CISA_NTP, MS_W32TIME,
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（NTP クライアント）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。OS の時刻同期の機能が NTP（または SNTP）のクライアントになり、ネットワークの時刻サーバーに合わせて自分の時計を直す。",
      s: [MS_W32TIME, RFC(5905, "NTPv4")],
      r: "このシナリオの出発点。電源を入れると、プロバイダの NTP サーバー ntp.example.jp に時刻を問い合わせ、日本標準時に合わせる。",
      c: [
        {
          id: "pc-svc", l: "時刻同期サービス", t: false, ly: "L7",
          d: "OS の中で、決まった時刻サーバーに定期的に問い合わせて時計を合わせる常駐の部品。Windows の W32Time、Linux の chrony や systemd-timesyncd など。",
          s: [MS_W32TIME],
          r: "PC の設定画面の「インターネット時刻」に書いたサーバーへ、OS が自動で問い合わせる。",
          rel: ["in-srv"],
          c: [
            {
              id: "pc-ntp", l: "NTP", ly: "L7",
              r: "時刻を問い合わせ、返ってきた4つのタイムスタンプからずれと遅延を計算する。待ち受けは UDP 123 番。",
              rel: ["in-srv", "pc-calc"],
              c: [
                { id: "pc-ntpv4", l: "NTPv4", ly: "L7", v: "VN = 4", r: "パケットの版の欄は 4。NICT の公開 NTP は版1を受け付けないので、版2以上を使う。" },
                { id: "pc-mode", l: "NTP のモード", ly: "L7", v: "3（client）→ 4（server）", r: "PC はモード3で問い、サーバーはモード4で答える。対等に合わせ合うのはルーターどうしなど。" },
                { id: "pc-client", l: "NTP クライアントモード", ly: "L7", r: "PC は時刻をもらうだけで、ほかの機器には配らない。" },
                {
                  id: "pc-poll", l: "ポーリング間隔", ly: "L7", v: "64 秒 → 1024 秒", r: "合ってきたら間隔を伸ばし、サーバーの負担を減らす。NICT は1時間平均20回までと頼んでいる。", rel: ["nict-limit"],
                  c: [{ id: "pc-maxpoll", l: "minpoll と maxpoll", t: false, ly: "L7", v: "minpoll 6・maxpoll 10", d: "ntpd などで、ポーリング間隔の下限と上限を 2 の何乗秒かで決める設定。6 は 64 秒、10 は 1024 秒。", s: [NICT_FAQ], r: "NICT に合わせるときは maxpoll を 8（256 秒）以上にするよう頼まれている。" }],
                },
                { id: "pc-iburst", l: "iburst", ly: "L7", r: "最初だけ続けて何回か問い合わせ、数秒で合わせ始める。" },
                { id: "pc-reach", l: "reach", ly: "L7", v: "377（8回とも応答あり）", r: "最近の応答のあり・なしの記録。0 ならサーバーに届いていない。" },
              ],
            },
            {
              id: "pc-sntp", l: "SNTP", ly: "L7",
              r: "パケットの形は NTP と同じで、複数のサーバーを比べる計算などを省いたもの。末端の PC やスマホはこれで足りることが多い。",
              c: [
                {
                  id: "pc-w32", l: "Windows タイムサービス", t: false, ly: "L7", v: "W32Time",
                  d: "Windows の時刻同期の部品。NTP をそのまま実装したものではないが、NTP の仕様のアルゴリズムを使って時刻源を選び、時計を合わせる。",
                  s: [MS_W32TIME],
                  r: "ドメインに入った PC は、インターネットではなくドメインコントローラーに合わせる。",
                  rel: ["pc-kerb"],
                },
                { id: "pc-chrony", l: "chrony", t: false, ly: "L7", v: "chronyd", d: "Linux などで広く使われる NTP の実装の1つ。クライアントにもサーバーにもなる。", s: [CHRONY], r: "Linux の PC やサーバーでは、これが NTP のクライアントとして動くことが多い。" },
              ],
            },
          ],
        },
        {
          id: "pc-clock", l: "PC の時計", t: false, ly: "L2",
          d: "OS が持つソフトウェアの時計。起動のときにハードウェアの時計（RTC）から時刻を読み、あとは発振器の刻みで進める。",
          s: [MAN_RTC],
          r: "放っておくと少しずつずれる。NTP はこの時計を直す。",
          c: [
            {
              id: "pc-rtc", l: "RTC", full: "RTC（リアルタイムクロック）", t: false, ly: "L2",
              d: "マザーボードの上にある、電池で動き続けるハードウェアの時計。電源を切っても時刻を保つ。",
              s: [MAN_RTC],
              r: "起動したての時刻の出どころ。電池が切れると大きくずれる。",
              c: [
                { id: "pc-xtal", l: "水晶振動子", ly: "L2", v: "32.768 kHz", r: "時計の刻みの元。温度などでわずかに速さが変わり、合わせないと1日に数秒ずれることもある。" },
              ],
            },
            {
              id: "pc-tz", l: "タイムゾーン", t: false, ly: "L7", v: "JST（UTC＋9時間）",
              d: "地域ごとの時刻の決め方。日本標準時（JST）は協定世界時（UTC）を9時間進めたもの。",
              s: [NICT_JJY],
              r: "NTP が運ぶのは UTC だけ。画面に出す時刻は、OS が UTC に9時間足して作る。",
              rel: ["jst-utc"],
            },
            { id: "pc-unsync", l: "未同期", ly: "L7", v: "ストラタム 16", r: "まだ一度も合っていない状態。時刻源として人に配ってはいけない。", c: [{ id: "pc-star", l: "NTP と時刻の「*」", ly: "L7", r: "ルーターなどのログの時刻の先頭に * が付いていたら、その機器の時計は NTP で合っていない。" }] },
            {
              id: "pc-mono", l: "単調な時計", t: false, ly: "L7", v: "CLOCK_MONOTONIC",
              d: "時刻合わせで日時が飛んでも戻らない、起動からの経過を数える時計。経過時間を測るのに使う。",
              s: [MAN_CLOCK],
              r: "時計を一度に合わせて時刻が戻っても、タイムアウトの計算などは狂わない。",
            },
          ],
        },
        {
          id: "pc-calc", l: "ずれと遅延の計算", t: false, ly: "L7",
          d: "NTP の1回のやり取りで記録した4つの時刻から、相手の時計とのずれ（オフセット）と往復の時間（遅延）を求めること。",
          s: [RFC(5905, "NTPv4")],
          r: "途中の遅延を差し引いて、サーバーの時刻と自分の時刻の差だけを取り出す。",
          c: [
            {
              id: "pc-ts", l: "タイムスタンプ T1〜T4", ly: "L7",
              v: "T1 12:00:00.000／T2 12:00:00.502／T3 12:00:00.503／T4 12:00:00.005",
              r: "T1 と T4 は PC の時計、T2 と T3 はサーバーの時計で測る。応答の中に T1〜T3 が入って返ってくる。",
              c: [{ id: "hdr-ntp", hdr: "ntp" }],
            },
            { id: "pc-offset", l: "オフセット", ly: "L7", v: "θ ＝ {（0.502−0）＋（0.503−0.005）}÷2 ＝ 0.500 秒", r: "PC の時計はサーバーより 0.5 秒遅れている。" },
            {
              id: "pc-delay", l: "往復遅延", t: "往復の時間", tc: ["ccna"], ly: "L7", v: "δ ＝（0.005−0）−（0.503−0.502）＝ 0.004 秒",
              r: "那覇の中のサーバーなので往復 4 ミリ秒。遅延が小さいほど計算の誤差も小さい。",
              c: [
                {
                  id: "pc-half", l: "片道は往復の半分", t: false, ly: "L7",
                  d: "NTP は行きと帰りの時間が同じだとみなして、ずれを計算する。行きと帰りの時間の差がそのまま誤差になる（最大で往復の時間の半分）。",
                  s: [RFC(5905, "NTPv4")],
                  r: "近いサーバーほど往復が短く、誤差の上限も小さい。",
                  rel: ["core-asym"],
                },
              ],
            },
            { id: "pc-disp", l: "ディスパージョン", ly: "L7", r: "測定のばらつきと、前に合わせてからの時間の分だけ、誤差の見積りを大きくする。" },
            {
              id: "pc-filter", l: "時刻源の選び方", t: false, ly: "L7",
              d: "NTP が、同じサーバーへの最近の測定から遅延の最も小さいものを選び（クロックフィルター）、さらに複数のサーバーの答えを比べて、外れたもの（falseticker）を除いて組み合わせる手順。",
              s: [RFC(5905, "NTPv4")],
              r: "混雑で遅れた測定や、時刻のおかしいサーバーを使わないようにする。",
              rel: ["in-upstream", "core-jitter"],
              c: [
                { id: "pc-clockfilter", l: "クロックフィルター", t: false, ly: "L7", v: "最近の8回から選ぶ", d: "同じサーバーへの最近の測定（8回分）の中から、往復の遅延がいちばん小さいものを選ぶ NTP の手順。遅延の小さい測定ほど誤差が小さいため。", s: [RFC(5905, "NTPv4")], r: "混雑で遅れた1回の測定に引きずられない。" },
                { id: "pc-falseticker", l: "falseticker", t: false, ly: "L7", d: "複数のサーバーの答えを比べたとき、ほかと重ならない（時刻が外れている）と判断されたサーバー。正しいと判断されたものは truechimer という。", s: [RFC(5905, "NTPv4")], r: "1台だけ狂っていても、多数の答えと比べて外せる。だからサーバーは3台以上がよい。" },
              ],
            },
          ],
        },
        { id: "pc-step", l: "ステップとスルー", ly: "L7", v: "0.5 秒 → ステップ", r: "最初の 0.5 秒のずれは大きいので一度に合わせ、その後の小さなずれは進む速さを変えて少しずつ寄せる。", rel: ["pc-mono"] },
        {
          id: "pc-stub", l: "スタブリゾルバー", ly: "L7",
          r: "NTP サーバーの名前からアドレスを調べる。設定はアドレスではなくホスト名で書くのが勧め（アドレスは変わることがある）。",
          rel: ["resolver"],
          c: [
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "ntp.example.jp", r: "プロバイダの NTP サーバーの名前（例）。", c: [{ id: "pc-cname", l: "CNAMEレコード", ly: "L7", v: "ntp.vendor.example.jp → ntp.nict.jp", r: "機器の会社が自分の名前で NICT を使うときは、アドレスを決め打ちせず CNAME で ntp.nict.jp を指すよう頼まれている。" }] },
            { id: "pc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "ntp.example.jp → 198.51.100.123", r: "IPv4 で問い合わせる先のアドレス。", c: [{ id: "pc-dnscache", l: "DNS キャッシュ", ly: "L7", r: "一度引いた答えは TTL の間覚えておき、次の問い合わせから名前解決を省く。" }] },
            { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "ntp.example.jp → 2001:db8:5::123", r: "IPv6 で問い合わせる先のアドレス。" },
          ],
        },
        {
          id: "pc-udp", l: "UDP", ly: "L4",
          r: "NTP は UDP で送る。1往復の小さなパケットで済み、再送で遅れた答えはかえって役に立たない。",
          c: [
            {
              id: "pc-port", l: "NTP のポート", t: false, ly: "L4", v: "UDP 50123 → 123",
              d: "NTP は UDP の 123 番。サーバーどうしは送り元も 123 番にすることが多く、PC の SNTP は空いている番号を使うことが多い。",
              s: [RFC(5905, "NTPv4"), RFC(4330, "SNTPv4")],
              r: "宛先は 123 番。ファイアウォールで UDP 123 の戻りを通す必要がある。",
              c: [
                { id: "pc-wellknown", l: "ウェルノウンポート", ly: "L4", v: "123（NTP）", r: "123 番は NTP に割り当てられた番号。" },
                { id: "pc-ephemeral", l: "エフェメラルポート", ly: "L4", v: "50123", r: "PC 側の送信元は OS が選んだ一時的な番号（例）。" },
              ],
            },
            { id: "pc-udphdr", l: "UDP ヘッダー", ly: "L4", r: "ポート番号・長さ・チェックサムの8バイトだけ。後ろに NTP の 48 バイトが続く。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", ly: "L3", ip: 4, r: "送信元 192.168.1.10、宛先 198.51.100.123。ルーターで送信元が書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", ly: "L3", ip: 6, r: "送信元 2001:db8:1::10、宛先 2001:db8:5::123。書き換えはない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
        {
          id: "pc-impact", l: "時刻がずれると困ること", t: false, ly: "L7",
          d: "時刻を使う仕組みの多くは、相手と時計が合っていることを前提にしている。ずれると、認証や暗号の確認が失敗したり、記録を突き合わせられなくなったりする。",
          s: [RFC(5280, "X.509 証明書"), RFC(4120, "Kerberos"), RFC(6238, "TOTP")],
          r: "NTP は目立たないが、セキュリティの土台の1つ。",
          c: [
            {
              id: "pc-certtime", l: "証明書の有効期間", t: false, ly: "TLS", v: "notBefore 〜 notAfter",
              d: "X.509 の証明書に書かれた、使ってよい期間の始めと終わり。確かめる側は自分の時計で今が期間の中かを判断する。",
              s: [RFC(5280, "X.509 証明書")],
              r: "PC の時計が大きく狂うと、正しい証明書でも「期限切れ」「まだ有効でない」とされ、HTTPS がつながらない。",
              c: [
                { id: "pc-tls", l: "TLS", ly: "TLS", r: "TLS の握手で証明書を確かめるときに、PC の時計を使う。" },
                { id: "pc-ocsp", l: "OCSP", ly: "TLS", r: "失効の確認の答えにも「いつまで有効か」の時刻が入り、PC の時計で確かめる。" },
              ],
            },
            {
              id: "pc-kerb", l: "Kerberos", ly: "L7", v: "許容のずれ：既定で5分ほど", r: "会社のドメインでは、PC とドメインコントローラーの時計がずれるとログインできなくなる。",
              c: [{ id: "pc-ticket", l: "チケットの有効期限", t: false, ly: "L7", d: "Kerberos の KDC が発行するチケットに書かれた、使ってよい期間の始めと終わり。認証の要求には時刻（authenticator）も入れ、受け手は自分の時計と比べる。", s: [RFC(4120, "Kerberos")], r: "時計がずれると、チケットや時刻の入った要求が「古い」「未来」と判断されて断られる。" }],
            },
            {
              id: "pc-otp", l: "ワンタイムパスワード", ly: "L7",
              r: "認証アプリの6桁の数字は、時刻から作る。",
              c: [{ id: "pc-totp", l: "TOTP", t: false, ly: "L7", v: "30 秒ごとに変わる", d: "共有した秘密の鍵と現在の時刻（ふつう30秒刻み）から、使い捨てのパスワードを計算する方式。", s: [RFC(6238, "TOTP")], r: "スマホとサーバーの時計がずれると、数字が合わなくなる。" }],
            },
            { id: "pc-replay", l: "リプレイ攻撃", ly: "L7", r: "Kerberos のように時刻の入った認証は、古いメッセージを捨てて再送を防ぐ。これも時計が合っていることが前提。" },
            {
              id: "pc-sync", l: "時刻同期", ly: "L7",
              r: "家や会社の全部の機器を NTP で同じ時刻源に合わせておくと、記録を並べて比べられる。",
              c: [
                { id: "pc-corr", l: "ログの相関分析", ly: "L7", r: "ファイアウォール・サーバー・PC のログを時刻で並べ、攻撃の流れをたどる。1台でもずれていると順番が狂う。" },
                { id: "pc-syslog", l: "syslog", ly: "L7", r: "ログを1か所に集めるしくみ。NTP とセットで使う。" },
                { id: "pc-clocksync", l: "クロックの同期", ly: "L7", r: "情報セキュリティの管理策でも、会社の機器の時計を決めた時刻源に合わせることを求めている。" },
                { id: "pc-siem", l: "SIEM", ly: "L7", r: "集めたログを自動で突き合わせる仕組みも、時刻がそろっていることが前提。" },
              ],
            },
            { id: "pc-tsa", l: "タイムスタンプ", tc: ["ap"], ly: "L7", r: "電子文書の「いつ」を時刻認証局が証明する仕組み。こちらは時刻認証局の時計の正しさが土台になる。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・ファイアウォールなどを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "PC の NTP の問い合わせを外へ出し、応答を PC に戻す。",
      c: [
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "PC から見た出口。NTP サーバーは LAN の外なので、ここへ渡す。" },
        {
          id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4,
          r: "PC に IP アドレスなどを配る。NTP サーバーのアドレスも配れる。",
          c: [
            {
              id: "rt-opt42", l: "DHCP オプション 42", t: false, ly: "L7", v: "NTP サーバー：198.51.100.123",
              d: "DHCP で、使ってほしい NTP サーバーのアドレスを配るオプション（番号 42）。使うかどうかは端末しだい。",
              s: [RFC(2132, "DHCP のオプション")],
              r: "ルーターがプロバイダの NTP サーバーを配れば、PC の設定を手で変えずに済む（使わない OS もある）。",
            },
          ],
        },
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4,
          r: "送信元 192.168.1.10:50123 を 203.0.113.5:61123 に書き換えて外へ出す。応答が来たら元に戻す。",
          c: [
            { id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "NTP サーバーからは、この家のアドレスとして見える。" },
            { id: "rt-portmap", l: "PAT のポートの割り当て", ly: "L4", v: "50123 → 61123", r: "外側のポート番号を選ぶ決まり。ここでは 61123 番が選ばれた例。" },
            {
              id: "rt-udptimer", l: "UDP の対応の保持時間", t: false, ly: "L4", v: "2 分以上（勧めは 5 分以上）",
              d: "NAPT が UDP の変換の対応を覚えておく時間。通信がないまま過ぎると対応を消す。",
              s: [RFC(4787, "NAT の UDP の振る舞い")],
              r: "NTP の応答はすぐ返るので問題ない。次の問い合わせ（64 秒後など）は新しい対応で出ていく。",
            },
          ],
        },
        { id: "rt-spi", l: "ステートフルパケットインスペクション", ly: "L4", r: "内側から出た UDP 123 の問い合わせを覚えておき、その応答だけを通す。外から始まる UDP 123 は通さない。" },
      ],
    },

    /* ---------------- プロバイダ ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家の回線を受け、プロバイダの NTP サーバーや東京の IX へパケットを送る。送信元を偽ったパケットはここで止める。",
      c: [
        {
          id: "isp-ingress", l: "入口フィルタリング", ly: "L3",
          r: "お客さんに割り当てた範囲の外の送信元アドレスのパケットを捨てる。偽った送信元の問い合わせが外へ出ない。",
          rel: ["isp-reflect"],
          c: [
            { id: "isp-urpf", l: "uRPF", ly: "L3", r: "送信元への戻りの経路を経路表で確かめて、入口フィルタリングを自動でする。" },
            { id: "isp-bcp38", l: "BCP 38", ly: "L3", v: "RFC 2827", r: "入口フィルタリングを勧める文書。各プロバイダが守れば、送信元を偽る攻撃の元を断てる。" },
          ],
        },
        {
          id: "isp-ddos", l: "DDoS攻撃", ly: "L4",
          r: "NTP サーバーは、送信元を偽った問い合わせで、第三者を攻める踏み台にされることがある。",
          c: [
            {
              id: "isp-reflect", l: "リフレクション・増幅攻撃", ly: "L4",
              r: "被害者のアドレスを送信元にして NTP サーバーに小さな要求を送り、大きな応答を被害者に浴びせる。",
              rel: ["in-reflect", "atk-spoof"],
              c: [{ id: "isp-amp", l: "増幅率", ly: "L4", v: "NTP（monlist）で約 557 倍", r: "攻撃者が 1 送ると、被害者に 500 倍以上が届く。" }],
            },
            { id: "isp-udpflood", l: "UDPフラッド攻撃", ly: "L4", r: "反射された大量の UDP 123 の応答で、被害者の回線があふれる。" },
          ],
        },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（キャッシュ DNS サーバー）", zone: "isp", col: 0, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      r: "PC から ntp.example.jp を頼まれて、アドレスを調べて返す。プロバイダ自身の名前なのでキャッシュにあることが多い。",
      c: [{ id: "res-recursive", l: "再帰問い合わせ", tc: ["ccna"], ly: "L7", r: "PC のスタブリゾルバーは「最後まで調べて答えだけ返して」と頼む。" }],
    },
    {
      id: "ispntp", l: "ISPのNTP", full: "プロバイダの NTP サーバー（ntp.example.jp）", zone: "isp", col: 1, row: 1, icon: "clock", t: false,
      v4: "198.51.100.123", v6: "2001:db8:5::123",
      d: "プロバイダがお客さん向けに置く時刻サーバー。上位の NTP サーバーに合わせ、自分の時刻を配る。",
      s: [RFC(5905, "NTPv4"), NICT_FAQ],
      r: "PC が直接問い合わせる先（仮の例）。東京のストラタム2に合わせているので、自分はストラタム3。近いので往復の時間が短い。",
      c: [
        {
          id: "in-srv", l: "NTP サーバー", ly: "L7", v: "モード 4 で応答", r: "PC の問い合わせを受けた時刻（T2）と返す時刻（T3）を書き込んで返す。",
          c: [{ id: "in-prec", l: "Precision", full: "Precision（時計の細かさ）", t: false, ly: "L7", v: "例：−23（約 0.1 マイクロ秒）", d: "NTP パケットの欄。送り手の時計を読める細かさを、2 の何乗秒かで表す。", s: [RFC(5905, "NTPv4")], r: "サーバーがどのくらい細かく時刻を書き込めるかを PC に伝える。" }],
        },
        {
          id: "in-stratum", l: "ストラタム", ly: "L7", v: "3",
          r: "日本標準時から NTP で3回受け渡した段。PC がこれに合わせると、PC はストラタム4になる。",
          c: [
            { id: "in-secondary", l: "一次サーバーと二次サーバー", ly: "L7", v: "二次サーバー", r: "NICT の ntp.nict.jp が一次（ストラタム1）、mfeed とこのサーバーは二次。" },
            { id: "in-hier", l: "NTP の階層設計", ly: "L7", r: "家の PC が全部 NICT に問い合わせると集中するので、プロバイダや会社のサーバーが段々に配る。" },
          ],
        },
        { id: "in-refid", l: "Reference ID", ly: "L7", v4: "192.0.2.12（同期先の例）", v6: "同期先の IPv6 アドレスのハッシュの先頭 32 bit", r: "このサーバーがどこに合わせているかを応答に書く。" },
        {
          id: "in-upstream", l: "上位サーバーを複数持つ", t: false, ly: "L7", v: "ntp1〜3.jst.mfeed.ad.jp ＋ ntp.nict.jp",
          d: "NTP サーバーは、上位の時刻源を4つ以上参照することが勧められている。1つがおかしくなっても、多数決で見分けられる。",
          s: [RFC(8633, "NTP の運用の勧め")],
          r: "どれか1台が止まったり時刻が狂ったりしても、残りで正しい時刻を保つ。",
          rel: ["pc-falseticker"],
          c: [{ id: "in-pool", l: "pool の指定", t: false, ly: "L7", v: "pool ntp.nict.jp", d: "ntpd などで、1つの名前が返す複数のアドレスを、まとめて別々のサーバーとして使う設定。", s: [NICT_FAQ], r: "1行書くだけで、名前の裏の複数台に合わせられる。" }],
        },
        {
          id: "in-kod", l: "KoD", full: "KoD（Kiss-o'-Death）", t: false, ly: "L7", v: "ストラタム 0、コード RATE",
          d: "NTP サーバーが、問い合わせの多すぎる相手などに返す特別な応答。ストラタムを 0 にし、Reference ID の欄に理由の4文字（RATE・DENY など）を入れる。",
          s: [RFC(5905, "NTPv4")],
          r: "間隔を守らずに問い合わせる機器に「減らして」と伝える。",
          c: [{ id: "in-ratelimit", l: "応答の流量制限", t: false, ly: "L7", d: "NTP サーバーが、同じ相手からの問い合わせが多すぎるときに応答を減らしたり KoD を返したりすること。踏み台にされたときの被害も小さくなる。", s: [RFC(8633, "NTP の運用の勧め")], r: "壊れた機器や攻撃で問い合わせが殺到しても、サーバーを守る。" }],
        },
        {
          id: "in-auth", l: "NTP 認証", ly: "L7",
          r: "偽の NTP サーバーにうその時刻を教えられると、証明書の確認や Kerberos が狂う。鍵で応答を確かめると防げる。",
          rel: ["pc-impact"],
          c: [
            {
              id: "in-nts", l: "NTS", ly: "L7",
              r: "鍵を前もって配らずに、TLS で鍵を決めて NTP の応答を守る。対応したサーバーとクライアントどうしで使う。",
              c: [
                { id: "in-ntske", l: "NTS-KE", ly: "TLS", v: "TCP 4460", r: "最初に TLS 1.3 で鍵の材料と cookie をもらい、その後の NTP（UDP 123）に認証の印を付ける。" },
                { id: "in-ntscookie", l: "NTS の cookie", t: false, ly: "L7", d: "NTS-KE でサーバーから受け取る、鍵の情報を暗号化した小さなデータ。NTP の問い合わせの拡張フィールドに入れて送り、サーバーは自分で鍵を覚えておかなくて済む。", s: [RFC(8915, "NTS")], r: "毎回使い捨てにするので、問い合わせを結び付けて追跡されにくい。" },
              ],
            },
          ],
        },
        {
          id: "in-reflect", l: "NTPリフレクション攻撃", ly: "L7",
          r: "古い ntpd を外から問い合わせ放題にしておくと、このサーバーが攻撃の踏み台になる。",
          rel: ["isp-reflect"],
          c: [
            {
              id: "in-monlist", l: "monlist", t: false, ly: "L7", v: "直近 600 件のアドレスを返す",
              d: "古い ntpd（4.2.7 より前）で初めから使えた監視用の問い合わせ。小さな要求に、最近つないできた最大600件のアドレスの一覧という大きな応答を返す。",
              s: [CISA_NTP],
              r: "ntpd を 4.2.7 以降にするか、restrict default に noquery を付けて答えないようにする。",
              c: [{ id: "in-noquery", l: "restrict noquery", t: false, ly: "L7", v: "restrict default noquery", d: "ntpd の設定で、時刻の問い合わせには答えるが、状態の問い合わせ（モード6・7）には答えないようにする指定。", s: [CISA_NTP], r: "更新できない古い ntpd でも、monlist で踏み台にされなくなる。" }],
            },
            {
              id: "in-mode7", l: "モード 6・7", t: false, ly: "L7", v: "6＝制御、7＝ntpd 独自の監視",
              d: "NTP の Mode 欄のうち、時刻合わせではなく、サーバーの状態を問い合わせたり設定したりするためのもの。monlist はモード7。",
              s: [RFC(5905, "NTPv4"), RFC(8633, "NTP の運用の勧め")],
              r: "時刻を配るのに必要なのはモード3と4だけ。外からのモード6・7には答えない。",
            },
          ],
        },
      ],
    },

    /* ---------------- 東京・大手町 ---------------- */
    {
      id: "core", l: "IX", full: "IX（インターネットエクスチェンジ、大手町）", zone: "net", col: 0, row: 1, icon: "world", t: false,
      d: "多くのプロバイダやデータセンターのネットワークが集まり、互いにつなぎ合う場所。東京では大手町に大きな接続拠点がある。",
      s: [MFEED, { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" }],
      r: "沖縄のプロバイダの回線が東京の NTP サーバーにつながる場所。",
      c: [
        { id: "core-bgp", l: "BGP", ly: "L3", r: "プロバイダどうしが経路を交換し、NTP のパケットがどの AS を通るかが決まる。" },
        {
          id: "core-asym", l: "経路の非対称", t: false, ly: "L3",
          d: "行きと帰りのパケットが別の道を通り、かかる時間が違うこと。NTP は往復の半分を片道とみなすので、この差の半分がそのまま時刻の誤差になる。",
          s: [RFC(5905, "NTPv4"), NICT_NTP],
          r: "沖縄から東京へ行きは東ルート、帰りは西ルート、のように道が違うと、ずれの計算に誤差が出る。",
          rel: ["pc-half"],
          c: [{ id: "core-cable", l: "海底ケーブルの2ルート", t: false, ly: "L2", v: "東：八重瀬町〜宮崎／西：名護〜日置", d: "沖縄と九州を結ぶ海底ケーブル。宮崎へ向かう東ルートと、鹿児島の日置へ向かう西ルートがあり、長さが違う。", s: [{ label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" }, { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" }], r: "障害で片方のルートに切り替わると、遅延も変わる。NTP は測り直して追いかける。" }],
        },
        {
          id: "core-jitter", l: "ジッター", ly: "L3",
          r: "混雑すると、NTP のパケットの遅延が毎回ばらつく。NTP は何回も測って遅延の小さい測定を使う。",
          c: [
            {
              id: "core-queue", l: "キューイング遅延", t: false, ly: "L3",
              d: "ルーターの出口が混んでいて、パケットが送り出しの順番を待つ時間。混み具合で毎回変わる。",
              s: [NICT_FAQ],
              r: "NICT も、利用者が得る精度は途中の混雑しだいで、数ミリ秒から数百ミリ秒まで変わるとしている。",
            },
          ],
        },
      ],
    },
    {
      id: "mfeed", l: "ストラタム2", full: "公開 NTP サーバー（ntp.jst.mfeed.ad.jp）", zone: "net", col: 1, row: 1, icon: "clock", t: false,
      v4: "192.0.2.12（例）", v6: "2001:db8:12::12（例）",
      d: "インターネットマルチフィード（mfeed）が無償で公開している NTP サーバー。NICT の日本標準時と専用線で同期したストラタム2。",
      s: [NICT_FAQ, MFEED, MFEED_USE],
      r: "プロバイダの NTP サーバーが合わせにいく上位のサーバー。自分は NICT に合わせている。",
      c: [
        { id: "mf-line", l: "専用線", ly: "L2", r: "NICT との間は専用線でつなぎ、インターネットの混雑の影響を受けない。" },
        {
          id: "mf-ix", l: "IX に直結", t: false, ly: "L3",
          d: "mfeed の NTP は、自社の IX（JPNAP）を通じて多くのプロバイダのネットワークに隣接している。経由するネットワークが少ないほど遅延のばらつきが小さい。",
          s: [MFEED],
          r: "プロバイダのサーバーから途中の AS を通らずに届くので、精度を保ったまま配れる。",
          rel: ["core"],
          c: [{ id: "mf-jpnap", l: "JPNAP", t: false, ly: "L3", d: "インターネットマルチフィードが運営する IX のサービス。東京では大手町などに接続拠点がある。", s: [MFEED, { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" }], r: "多くのプロバイダがここにつないでいるので、NTP のパケットの道が短くなる。" }],
        },
        {
          id: "mf-servers", l: "サーバーの冗長化", t: false, ly: "L7", v: "ntp1・ntp2・ntp3.jst.mfeed.ad.jp",
          d: "同じ役割のサーバーを複数台並べ、1台が止まっても時刻を配り続けられるようにすること。",
          s: [MFEED_USE],
          r: "使う側は3台とも設定しておき、NTP が良いものを選ぶ。",
        },
        {
          id: "mf-root", l: "ルート遅延とルート分散", t: false, ly: "L7", v: "Root Delay・Root Dispersion",
          d: "NTP パケットの欄。ストラタム1の時刻源までの往復の遅延の合計と、誤差の見積りの合計。段を下るごとに足されていく。",
          s: [RFC(5905, "NTPv4")],
          r: "ストラタムの数だけでなく、この値で「日本標準時からどのくらい確かか」が分かる。",
          rel: ["pc-disp"],
        },
      ],
    },

    /* ---------------- 東京・小金井（NICT） ---------------- */
    {
      id: "nictntp", l: "ストラタム1", full: "NICT 公開 NTP サーバー（ntp.nict.jp）", zone: "nict", col: 0, row: 1, icon: "server-bolt", t: false,
      v4: "192.0.2.123（例）", v6: "2001:db8:123::123（例）",
      d: "情報通信研究機構（NICT）が日本標準時に直結して公開している時刻サーバー。ストラタム1で、申し込みなしに無料で使える。",
      s: [NICT_NTP, NICT_FAQ],
      r: "階層のいちばん上。mfeed などのストラタム2はここに合わせる。PC から直接問い合わせることもできる。",
      c: [
        { id: "nict-redund", l: "冗長構成", t: false, ly: "L2", d: "時刻源・サーバー・ネットワーク・電源のすべてを二重以上にし、一部が壊れても止まらないようにした構成。NICT の公開 NTP は24時間の自動監視で、壊れたサーバーだけを切り離す。", s: [NICT_FAQ], r: "国の時刻の配り口なので、どこか1か所の故障で止まらないようにしてある。" },
        {
          id: "nict-public", l: "公開 NTP サービス", t: false, ly: "L7", v: "ntp.nict.jp（IPv4・IPv6）",
          d: "インターネットを通して日本標準時を配る NICT のサービス。サーバーのタイムスタンプは日本標準時に対して10ナノ秒以内で、毎秒100万リクエスト以上を処理できる。",
          s: [NICT_NTP, NICT_FAQ],
          r: "サーバーそのものはとても正確でも、利用者が得る精度は途中のネットワークで決まる。",
          rel: ["core-queue"],
          c: [
            {
              id: "nict-limit", l: "問い合わせ回数の目安", t: false, ly: "L7", v: "1時間平均20回まで",
              d: "NICT が公開 NTP の利用者に頼んでいる問い合わせの上限。1日の合計で480回まで。超えるときは前もって連絡する。",
              s: [NICT_FAQ],
              r: "プロバイダや会社はストラタム2を置いて配下に配り、NICT への集中を防ぐ。",
            },
            {
              id: "nict-host", l: "ホスト名で設定する", t: false, ly: "L7",
              d: "NTP サーバーはアドレスではなくホスト名で指定する。サーバーのアドレスは変わることがあり、アドレスで決め打ちした機器が古いアドレスに問い合わせ続けた例がある。",
              s: [NICT_FAQ, RFC(4330, "SNTPv4")],
              r: "ntp.nict.jp と書いておけば、サーバーが入れ替わっても DNS が新しいアドレスを返す。",
              rel: ["pc-stub"],
            },
            { id: "nict-free", l: "申し込みと費用", t: false, ly: "L7", v: "申し込み不要・無料", d: "NICT の公開 NTP は、基本的に申し込みなしで無料で使える。問い合わせが多いときや、製品の初期設定にするときは前もって連絡する。", s: [NICT_FAQ], r: "個人の PC がストラタム1に直接問い合わせてもよい、と NICT は答えている。" },
          ],
        },
        {
          id: "nict-leap", l: "うるう秒", t: false, ly: "L7", v: "2017年1月1日 8時59分60秒（JST）",
          d: "地球の自転から決まる時刻と原子時計の時刻のずれを調整するため、UTC に1秒を足す（または引く）こと。日本では NICT が日本標準時に入れる。",
          s: [NICT_LEAP, BIPM_R4],
          r: "NTP は前もって LI の欄で予告し、その日の最後の1分を61秒にする。",
          c: [
            { id: "nict-li", l: "LI", ly: "L7", v: "1（最後の1分が61秒）", r: "ストラタム1から下の段へ予告が伝わり、PC も同じ瞬間に1秒を入れる。" },
            {
              id: "nict-smear", l: "うるう秒のならし", full: "うるう秒のならし（スミア）", t: false, ly: "L7", v: "24時間で1秒",
              d: "うるう秒を一度に入れず、前後の時間に少しずつ散らして時計の進みをわずかに遅くするやり方。Google の公開 NTP は正午から正午までの24時間でならす。",
              s: [GOOGLE_SMEAR],
              r: "ならすサーバーと、ならさないサーバーを混ぜて使うと、その間は最大で0.5秒ほど食い違う。",
            },
            {
              id: "nict-end", l: "うるう秒の廃止", t: false, ly: "L7", v: "2035年までに",
              d: "2022年の国際度量衡総会が、UT1 と UTC の差の上限を2035年までに広げると決めた。実際にはうるう秒をやめる方向。",
              s: [BIPM_R4],
              r: "うるう秒の処理の誤りでシステムが止まる問題がなくなる。",
            },
          ],
        },
        {
          id: "nict-era", l: "NTP の時刻の表し方", t: false, ly: "L7", v: "1900年1月1日からの秒（32 bit）＋秒の端数（32 bit）",
          d: "NTP のタイムスタンプは64ビット。上位32ビットが1900年1月1日 0時（UTC）からの秒数、下位32ビットが1秒未満の端数。",
          s: [RFC(5905, "NTPv4")],
          r: "端数の32ビットで、1秒を約0.23ナノ秒刻みで表せる。",
          c: [
            {
              id: "nict-2036", l: "2036年問題", t: false, ly: "L7", v: "2036年2月7日 6時28分16秒（UTC）",
              d: "NTP の秒の欄（32ビット）が一周し、0 に戻る時刻。古い実装は1900年と区別できず、時刻を取り違えるおそれがある。",
              s: [RFC(5905, "NTPv4"), NICT_FAQ],
              r: "時刻が未設定のサーバーの「0」を2036年と読む実装もあるので、ストラタム（0 は無効）も併せて見る。",
            },
            { id: "nict-unix", l: "UNIX 時間との違い", t: false, ly: "L7", v: "差は 2,208,988,800 秒（70年分）", d: "UNIX の OS は1970年1月1日 0時（UTC）からの秒数で時刻を持つ。NTP の起点は1900年なので、変換するときはその差を引く。", s: [RFC(5905, "NTPv4"), MAN_CLOCK], r: "PC の OS は受け取った NTP の時刻から 70 年分を引いて、自分の時計に入れる。" },
          ],
        },
      ],
    },
    {
      id: "jst", l: "日本標準時", full: "日本標準時（JST）を作る原子時計", zone: "nict", col: 1, row: 1, icon: "atom", t: false,
      d: "NICT が原子時計の群れで作り、国の標準として保つ時刻。協定世界時（UTC）を9時間進めたもの。",
      s: [NICT_JJY],
      r: "このシナリオの時刻の大もと。ストラタム1のサーバーはこの時刻に直結している。",
      c: [
        {
          id: "jst-utc", l: "UTC", ly: "L7", r: "NTP のパケットが運ぶのは UTC。日本標準時は UTC＋9時間。",
          c: [{ id: "jst-ut1", l: "UT1", t: false, ly: "L7", d: "地球の自転をもとにした時刻。自転の速さはゆらぐので、原子時計で刻む UTC との差が開いていく。差が大きくなりそうなときに入れてきたのがうるう秒。", s: [BIPM_R4], r: "うるう秒の原因。UTC と UT1 の差が 0.9 秒に近づくとうるう秒を入れてきた。", rel: ["nict-leap"] }],
        },
        {
          id: "jst-atomic", l: "原子時計", t: false, ly: "L2",
          d: "原子が出し入れする光（電磁波）の決まった周波数を物差しにして、秒を刻む時計。NICT ではセシウムビーム型・水素メーザ型などを使う。",
          s: [NICT_JJY],
          r: "1秒の長さの正確さは 10 のマイナス13乗の桁。PC の水晶とは桁違い。",
          c: [
            { id: "jst-cs", l: "セシウム原子時計", t: false, ly: "L2", d: "セシウム原子の決まった周波数（約 9.19 GHz）を物差しにする原子時計。秒の定義もセシウムの周波数で決まっている。", s: [NICT_JJY, { label: "BIPM「SI 基本単位：秒」", href: "https://www.bipm.org/en/si-base-units/second" }], r: "日本標準時の国家標準の中心の1つ。" },
            { id: "jst-hmaser", l: "水素メーザ", t: false, ly: "L2", d: "水素原子の決まった周波数を使う原子時計。短い時間での安定度が高い。", s: [NICT_JJY], r: "セシウム原子時計と組み合わせて、日本標準時を安定させる。" },
            {
              id: "jst-compare", l: "国際時刻比較", t: false, ly: "L2",
              d: "人工衛星などを使って各国の標準時の時計を比べ、国際標準とのずれを確かめること。",
              s: [NICT_JJY],
              r: "日本標準時が世界の UTC と合っていることを確かめ続ける。",
            },
          ],
        },
        {
          id: "jst-jjy", l: "標準電波", full: "標準電波（JJY）", t: false, ly: "L2", v: "40 kHz（福島）・60 kHz（佐賀）",
          d: "日本標準時を長波で送る電波。おおたかどや山（福島県田村市、40 kHz）と、はがね山（佐賀県佐賀市、60 kHz）の2つの送信所から常に出している。",
          s: [NICT_JJY],
          r: "ネットワークを使わない時刻の配り方。電波時計はこれを受けて合わせる。",
          c: [
            {
              id: "jst-rclock", l: "電波時計", t: false, ly: "L2",
              d: "標準電波を受信して、のせられた時刻の符号で自分の時刻を合わせる時計。",
              s: [NICT_JJY],
              r: "PC は NTP、壁の時計は JJY と、同じ日本標準時を別の道でもらう。",
            },
            { id: "jst-ohtaka", l: "おおたかどや山", full: "おおたかどや山標準電波送信所", t: false, ly: "L2", v: "40 kHz・50 kW", d: "福島県田村市都路町にある標準電波の送信所。40 kHz で JJY を出す。", s: [NICT_JJY], r: "主に東日本の電波時計がこの電波で合わせる。" },
            { id: "jst-hagane", l: "はがね山", full: "はがね山標準電波送信所", t: false, ly: "L2", v: "60 kHz・50 kW", d: "佐賀県佐賀市富士町にある標準電波の送信所。60 kHz で JJY を出す。", s: [NICT_JJY], r: "主に西日本の電波時計がこの電波で合わせる。" },
            { id: "jst-tcode", l: "タイムコード", t: false, ly: "L2", v: "1 秒ごとに 0.2・0.5・0.8 秒のマーク", d: "標準電波の振幅を1秒ごとに変え、その長さ（0.2・0.5・0.8 秒）で時・分・日などの符号を送る形式。", s: [NICT_JJY], r: "電波時計は1分かけて符号を読み取り、時刻を合わせる。" },
          ],
        },
        { id: "jst-gps", l: "GPS", ly: "L2", r: "世の中の多くのストラタム1は GPS の時刻を基準にする。NICT の公開 NTP は日本標準時が基準。" },
        {
          id: "jst-ptp", l: "PTP", ly: "L2", r: "マイクロ秒より細かく合わせたい放送や金融では、NTP ではなく PTP を使う。",
          c: [
            { id: "jst-gm", l: "グランドマスター", ly: "L2", r: "PTP の時刻の大もと。GPS などの基準につないで置く。" },
            { id: "jst-bc", l: "境界クロック", ly: "L2", r: "途中のスイッチが時刻を受けて配り直し、遅延のばらつきを減らす。" },
            { id: "jst-tc", l: "透過クロック", ly: "L2", r: "スイッチの中で待たされた時間を測って書き足し、受け手が差し引けるようにする。" },
          ],
        },
      ],
    },

    /* ---------------- 攻撃の例（大阪） ---------------- */
    {
      id: "attacker", l: "攻撃者", full: "攻撃者（ボット）", zone: "atk", col: 0, row: 1, icon: "spy", t: false,
      d: "乗っ取った機器などから、送信元を偽った NTP の要求を送る者。場所は仮の例。",
      s: [CISA_NTP],
      r: "NTP サーバーを直接ではなく、踏み台にして第三者を攻める例として置く。",
      c: [
        { id: "atk-spoof", l: "IP スプーフィング", ly: "L3", v: "送信元 203.0.113.5（被害者）", r: "UDP は握手がないので、送信元を被害者のアドレスにした要求をそのまま送れる。" },
        { id: "atk-bot", l: "ボットネット", ly: "L7", r: "たくさんの乗っ取った機器から同時に送り、被害者に届く量をさらに増やす。", c: [{ id: "atk-c2", l: "C&Cサーバ", ly: "L7", r: "ボットに「この相手を、この NTP サーバーで攻めよ」と指令を出す。" }] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["isprt", "ispntp"], ["isprt", "core"],
    ["core", "mfeed"], ["core", "nictntp"], ["mfeed", "nictntp"], ["nictntp", "jst"], ["attacker", "core"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "PC の電源を入れる。OS は RTC の時刻を読んで時計を動かし始めるが、水晶のずれで 0.5 秒遅れている。", path: ["pc"], on: ["pc-clock", "pc-rtc", "pc-xtal", "pc-unsync"] },
    { ip: 4, t: "LAN につなぐと、ルーターの DHCP で IP アドレスなどをもらう。オプション 42 で NTP サーバーのアドレスが配られることもある。", path: ["pc", "rt", "pc"], on: ["rt-dhcpd", "rt-opt42", "rt-gw"] },
    { t: "時刻同期サービスが動き出す。設定にある NTP サーバーの名前 ntp.example.jp を調べるため、スタブリゾルバーがプロバイダのリゾルバーに問い合わせる。", path: ["pc", "rt", "isprt", "resolver"], on: ["pc-svc", "pc-stub", "pc-fqdn", "nict-host"] },
    { ip: 4, t: "リゾルバーが A レコード 198.51.100.123 を返す。", path: ["resolver", "isprt", "rt", "pc"], on: ["pc-arec"] },
    { ip: 6, t: "リゾルバーが AAAA レコード 2001:db8:5::123 を返す。", path: ["resolver", "isprt", "rt", "pc"], on: ["pc-aaaa"] },
    { t: "PC がモード3（client）の NTP パケットを作る。送る直前の自分の時計の時刻 T1 を記録して、Transmit Timestamp に入れる。", path: ["pc"], on: ["pc-ntp", "pc-ntpv4", "pc-mode", "pc-client", "pc-ts"] },
    { ip: 4, t: "UDP の宛先 123 番で送る。ルーターは NAPT で送信元を 203.0.113.5:61123 に書き換え、対応を覚える。", path: ["pc", "rt", "isprt", "ispntp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.123", ttl: "64", sport: "50123", dport: "123", "モード": "3（client）", "Transmit Timestamp": "T1 12:00:00.000" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.123", ttl: "63", sport: "61123", dport: "123", "モード": "3（client）", "Transmit Timestamp": "T1 12:00:00.000", note: "NAPT で送信元が 203.0.113.5:61123 に変わる。NTP の中身（タイムスタンプ）は書き換えない。" },
      { seg: ["isprt", "ispntp"], dmac: "00:00:5E:00:53:7B", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.123", ttl: "62", sport: "61123", dport: "123", "モード": "3（client）", "Transmit Timestamp": "T1 12:00:00.000" },
    ], on: ["pc-udp", "pc-port", "pc-wellknown", "pc-udphdr", "pc-ip4hdr", "rt-napt", "rt-global", "rt-udptimer"] },
    { ip: 6, t: "UDP の宛先 123 番で送る。IPv6 では NAPT がなく、送信元 2001:db8:1::10 のまま届く。", path: ["pc", "rt", "isprt", "ispntp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:5::123", ttl: "64", sport: "50123", dport: "123", "モード": "3（client）", "Transmit Timestamp": "T1 12:00:00.000" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:5::123", ttl: "63", sport: "50123", dport: "123", "モード": "3（client）", "Transmit Timestamp": "T1 12:00:00.000", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "ispntp"], dmac: "00:00:5E:00:53:7B", smac: "00:00:5E:00:53:11", sip: "2001:db8:1::10", dip: "2001:db8:5::123", ttl: "62", sport: "50123", dport: "123", "モード": "3（client）", "Transmit Timestamp": "T1 12:00:00.000" },
    ], on: ["pc-udp", "pc-port", "pc-wellknown", "pc-udphdr", "pc-ip6hdr"] },
    { t: "プロバイダの NTP サーバーが受けた時刻 T2 と、返す時刻 T3 を書き込み、モード4で応答する。ストラタム 3、Reference ID（同期先）、LI も入れる。", path: ["ispntp"], on: ["in-srv", "in-stratum", "in-refid", "nict-li"] },
    { t: "応答が戻る。ルーターのステートフルパケットインスペクションは、内側から出た問い合わせの応答なので通す。", path: ["ispntp", "isprt", "rt", "pc"], pk: [
      { seg: ["ispntp", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:7B", sip: ["198.51.100.123", "2001:db8:5::123"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "64", sport: "123", dport: ["61123", "50123"], "モード": "4（server）", "ストラタム": "3", "Originate Timestamp": "T1 12:00:00.000", "Receive Timestamp": "T2 12:00:00.502", "Transmit Timestamp": "T3 12:00:00.503", note: "サーバーは T1 を Originate に写し、受けた時刻 T2 と返す時刻 T3 を書き込む。" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: ["198.51.100.123", "2001:db8:5::123"], dip: ["203.0.113.5", "2001:db8:1::10"], ttl: "63", sport: "123", dport: ["61123", "50123"], "モード": "4（server）", "ストラタム": "3", "Originate Timestamp": "T1 12:00:00.000", "Receive Timestamp": "T2 12:00:00.502", "Transmit Timestamp": "T3 12:00:00.503" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: ["198.51.100.123", "2001:db8:5::123"], dip: ["192.168.1.10", "2001:db8:1::10"], ttl: "62", sport: "123", dport: "50123", "モード": "4（server）", "ストラタム": "3", "Originate Timestamp": "T1 12:00:00.000", "Receive Timestamp": "T2 12:00:00.502", "Transmit Timestamp": "T3 12:00:00.503", note: "IPv4 ではルーターが NAPT の変換表を見て、宛先を PC の 192.168.1.10:50123 に戻す。T4 は PC が受けたときに自分で記録する（パケットには入らない）。" },
    ], on: ["rt-spi", "rt-napt"] },
    { t: "PC が受けた時刻 T4 を記録する。4つの時刻から、往復遅延 4 ミリ秒、オフセット 0.5 秒（PC が遅れている）と計算する。", path: ["pc"], on: ["pc-calc", "pc-ts", "pc-offset", "pc-delay", "pc-half"] },
    { t: "iburst で続けて何回か問い合わせ、遅延のいちばん小さい測定を選ぶ。ばらつきからディスパージョンも見積もる。", path: ["pc", "rt", "isprt", "ispntp", "isprt", "rt", "pc"], on: ["pc-iburst", "pc-filter", "pc-disp", "pc-reach"] },
    { t: "0.5 秒は大きいので、時計を一度に進めて合わせる（ステップ）。経過時間を測る単調な時計は飛ばない。以後の小さなずれは少しずつ寄せる（スルー）。", path: ["pc"], on: ["pc-step", "pc-mono", "pc-tz"] },
    { t: "合ってきたら、問い合わせの間隔を 64 秒から 1024 秒へ伸ばす。PC はストラタム4になる。", path: ["pc"], on: ["pc-poll", "in-hier"] },
    { t: "プロバイダの NTP サーバー自身も、東京・大手町の mfeed のストラタム2に問い合わせている。海底ケーブルと基幹回線を通り、IX で mfeed に直結する。", path: ["ispntp", "isprt", "core", "mfeed"], pk: [
      { seg: ["ispntp", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:7B", sip: ["198.51.100.123", "2001:db8:5::123"], dip: ["192.0.2.12", "2001:db8:12::12"], ttl: "64", sport: "123", dport: "123", "モード": "3（client）", note: "サーバーどうしの問い合わせでは、送信元のポートも 123 を使うことが多い。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: ["198.51.100.123", "2001:db8:5::123"], dip: ["192.0.2.12", "2001:db8:12::12"], ttl: "63", sport: "123", dport: "123", "モード": "3（client）" },
      { seg: ["core", "mfeed"], dmac: "00:00:5E:00:53:12", smac: "00:00:5E:00:53:21", sip: ["198.51.100.123", "2001:db8:5::123"], dip: ["192.0.2.12", "2001:db8:12::12"], ttl: "56", sport: "123", dport: "123", "モード": "3（client）", note: "海底ケーブルと基幹回線のルーターの数だけ TTL が減っている。" },
    ], on: ["in-upstream", "in-secondary", "core-bgp", "mf-ix", "mf-servers"] },
    { t: "那覇と東京の往復は数十ミリ秒。行きと帰りで道や混み具合が違うと、その差の半分が誤差になる。応答のルート遅延とルート分散も見て、良い時刻源を選ぶ。", path: ["mfeed", "core", "isprt", "ispntp"], on: ["core-asym", "core-jitter", "core-queue", "mf-root", "pc-filter"] },
    { t: "mfeed のストラタム2は、小金井の NICT のストラタム1と専用線で同期している。", path: ["mfeed", "nictntp"], on: ["mf-line", "in-secondary", "nict-public"] },
    { t: "NICT のストラタム1は、原子時計の群れが作る日本標準時に直結している。タイムスタンプは 1900 年からの秒と端数の 64 ビットで表す。", path: ["jst", "nictntp"], on: ["jst", "jst-atomic", "jst-utc", "nict-era", "jst-gps"] },
    { t: "同じ日本標準時は、標準電波 JJY でも福島と佐賀の送信所から送られ、電波時計を合わせる。国際比較で UTC とのずれも確かめている。", path: ["jst"], on: ["jst-jjy", "jst-rclock", "jst-compare"] },
    { t: "PC から ntp.nict.jp に直接問い合わせることもできる。ただし問い合わせは1時間平均20回までにし、ふだんは近いプロバイダのサーバーを使う。", path: ["pc", "rt", "isprt", "core", "nictntp"], on: ["nict-public", "nict-limit", "pc-sntp", "in-kod"] },
    { t: "うるう秒があるときは、ストラタム1が前もって LI を 1 にし、段を下って PC まで予告が届く。日本標準時では 8時59分60秒が入る。", path: ["jst", "nictntp", "mfeed", "core", "isprt", "ispntp", "isprt", "rt", "pc"], on: ["nict-leap", "nict-li", "nict-smear", "nict-end"] },
    { t: "偽の NTP サーバーにうその時刻を教えられないよう、対応した相手どうしは NTS で応答を守れる。最初に TCP 4460 番の TLS で鍵を決める。", path: ["pc", "rt", "isprt", "ispntp"], on: ["in-auth", "in-nts", "in-ntske"] },
    { t: "攻撃の例：攻撃者が送信元を被害者 203.0.113.5 に偽り、古い ntpd に monlist（モード7）の要求を送る。", path: ["attacker", "core", "isprt", "ispntp"], pk: [
      { seg: ["attacker", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:66", sip: "203.0.113.5", dip: "198.51.100.123", ttl: "64", sport: "40000", dport: "123", "モード": "7（monlist の要求）", note: "送信元は攻撃者自身ではなく、被害者の家のアドレス 203.0.113.5 に偽ってある。" },
      { seg: ["isprt", "ispntp"], dmac: "00:00:5E:00:53:7B", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.123", ttl: "55", sport: "40000", dport: "123", "モード": "7（monlist の要求）", note: "送信元の確かめ（入口フィルタリング）がどこにもないと、偽りのまま届く。TTL は途中のルーターの数だけ減る。" },
    ], on: ["atk-spoof", "atk-bot", "in-monlist", "in-mode7", "in-reflect"] },
    { t: "サーバーは最大600件のアドレスの一覧という大きな応答を、被害者の家へ送ってしまう（増幅率は約557倍）。", path: ["ispntp", "isprt", "rt"], pk: [
      { seg: ["ispntp", "isprt"], dmac: "00:00:5E:00:53:11", smac: "00:00:5E:00:53:7B", sip: "198.51.100.123", dip: "203.0.113.5", ttl: "64", sport: "123", dport: "40000", "モード": "7（monlist の応答。何十個ものパケット）", note: "サーバーは偽りの送信元を信じ、小さな要求に対して大きな応答を被害者へ返す。" },
      { seg: ["isprt", "rt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:10", sip: "198.51.100.123", dip: "203.0.113.5", ttl: "63", sport: "123", dport: "40000", "モード": "7（monlist の応答。何十個ものパケット）", note: "家のルーターの NAPT には対応がないので捨てるが、そこまでの回線の帯域はもう埋まっている。" },
    ], on: ["isp-ddos", "isp-reflect", "isp-amp"] },
    { t: "対策：サーバーは ntpd を更新し、外からのモード6・7に答えない。ネットワークの入口では、送信元を偽ったパケットを入口フィルタリングや uRPF で捨てる。", path: ["ispntp", "isprt"], on: ["in-monlist", "in-mode7", "isp-ingress", "isp-urpf"] },
    { t: "時計が合っていると、HTTPS の証明書の有効期間、Kerberos、TOTP の確認が正しく働き、ログを時刻で突き合わせられる。", path: ["pc"], on: ["pc-impact", "pc-certtime", "pc-tls", "pc-kerb", "pc-totp", "pc-replay", "pc-sync", "pc-corr"] },
  ],

  /* 障害モード。after はふつうの手順をいくつ使うか、at は壊れている機器 */
  faults: [
    {
      id: "server-down", l: "NTP サーバーが止まり、時刻源が1つしかない",
      after: 8, at: "ispntp",
      steps: [
        { t: "プロバイダの NTP サーバーが止まっていて、届いた問い合わせに答えない。PC は間を置いて送り直すが、やはり返事がない。", path: ["pc", "rt", "isprt", "ispntp"], on: ["pc-port", "pc-reach", "in-srv"] },
        { t: "8回続けて答えがなく、reach は 0 になる。設定した時刻源がこれ1つだけなので、ほかに選べるものがない。", path: ["pc"], on: ["pc-reach", "pc-filter", "in-upstream"] },
        { t: "PC はストラタム 16（未同期）のまま、水晶のずれで少しずつ時計が狂っていく。何週間かたってずれが数十秒を超えると、TOTP のワンタイムパスワードが「コードが正しくありません」と弾かれる。", path: ["pc"], on: ["pc-unsync", "pc-xtal", "pc-totp", "pc-impact"] },
      ],
      check: "chronyc sources や w32tm /query /status で、reach と最後に同期した時刻を見る。時刻源はプロバイダ・mfeed・NICT など複数を設定しておく。",
    },
    {
      id: "rtc-dead", l: "RTC の電池切れで時計が大きく狂い、合わせられない",
      after: 10, at: "pc",
      steps: [
        { t: "T4 を記録して計算すると、オフセットは約 8 億秒（約 26 年）。RTC の電池が切れていて、電源を入れたとき時計が 2000 年 1 月 1 日に戻っていた。", path: ["pc"], on: ["pc-calc", "pc-offset", "pc-rtc"] },
        { t: "ずれが大きすぎるので、時刻同期のソフトは異常と見て合わせない。ntpd は -g なしだと 1000 秒を超えるずれで止まり、Windows タイムサービスも単体の PC では既定で 15 時間を超えるずれを直さない。", path: ["pc"], on: ["pc-step", "pc-w32", "pc-unsync"] },
        { t: "ブラウザでは HTTPS のサイトがどれも「時計が遅れています」（NET::ERR_CERT_DATE_INVALID）になる。証明書の有効期間がまだ始まっていないように見えるため。", path: ["pc"], on: ["pc-certtime", "pc-tls", "pc-impact"] },
      ],
      check: "date や w32tm /stripchart /computer:ntp.nict.jp で、年月日ごとずれていないかを見る。手で大まかに合わせるか ntpd -g・chrony の makestep で一度に合わせ、RTC の電池を替える。",
    },
    {
      id: "kod-rate", l: "問い合わせが多すぎて KoD で断られる",
      after: 19, at: "pc",
      steps: [
        { t: "ntp.nict.jp に直接聞く設定で、自作のスクリプトが数秒おきに問い合わせを送っていた（設定の誤り）。", path: ["pc", "rt", "isprt", "core", "nictntp"], on: ["nict-public", "nict-limit", "pc-sntp"] },
        { t: "流量制限をかけたサーバーは、多すぎる相手にストラタム 0・Reference ID「RATE」の KoD を返すか、答えずに捨てる（どちらにするかはサーバーの設定による）。", path: ["nictntp", "core", "isprt", "rt", "pc"], on: ["in-kod", "in-ratelimit"] },
        { t: "正しいクライアントなら問い合わせの間隔を広げるが、このスクリプトは KoD を無視して送り続ける。時刻はいつまでも合わず、ログには応答なしやストラタム 0 が並ぶ。", path: ["pc"], on: ["pc-unsync", "in-kod", "pc-poll"] },
      ],
      check: "パケットキャプチャで、応答のストラタムが 0、Reference ID が RATE になっていないかを見る。問い合わせは NICT の目安（1時間平均20回）以内にし、ふだんは近いプロバイダのサーバーを使う。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    ntp: {
      title: "NTP パケット（NTPv4）", src: [RFC(5905, "NTPv4")],
      fields: [
        ["LI", 2, "うるう秒の予告。0＝なし、1＝最後の1分が61秒、2＝59秒、3＝未同期。"],
        ["VN", 3, "版。4。"],
        ["Mode", 3, "3＝client（PC の問い合わせ）、4＝server（応答）。6・7 は制御と監視。"],
        ["Stratum", 8, "段。1＝一次サーバー、2〜15＝二次、16＝未同期。0 は KoD など。"],
        ["Poll", 8, "問い合わせの間隔（2 の何乗秒か）。6 なら 64 秒。"],
        ["Precision", 8, "時計の細かさ（2 の何乗秒か）。"],
        ["Root Delay", 32, "ストラタム1の時刻源までの往復の遅延の合計。"],
        ["Root Dispersion", 32, "ストラタム1の時刻源までの誤差の見積りの合計。"],
        ["Reference ID", 32, "同期先。ストラタム1なら時刻源の4文字、それより下なら同期先の IPv4 アドレス（IPv6 はハッシュの先頭）。"],
        ["Reference Timestamp", 64, "最後に時計を合わせた時刻。"],
        ["Origin Timestamp", 64, "応答では、問い合わせの T1 をそのまま返す。"],
        ["Receive Timestamp", 64, "サーバーが問い合わせを受けた時刻 T2。"],
        ["Transmit Timestamp", 64, "送った時刻。問い合わせでは T1、応答では T3。"],
        ["拡張フィールド", 0, "NTS の cookie や認証の印などを入れる（あるときだけ）。"],
        ["Key Identifier", 32, "対称鍵の NTP 認証で使う鍵の番号（あるときだけ）。"],
        ["Digest", 128, "鍵で計算した認証の値（あるときだけ）。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。NTP なら 20＋8＋48＝76。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "198.51.100.123（ntp.example.jp）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ。NTP なら 8＋48＝56。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "2001:db8:5::123（ntp.example.jp）。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "PC が選んだ番号（例 50123、NAPT のあとは 61123）。サーバーどうしなら 123 のことが多い。"], ["宛先ポート", 16, "123（NTP）。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。拡張がなければ 8＋48＝56。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
  },
};
