/*
  シナリオ62：那覇の家で、スマホから無線 LAN のプリンターに写真を印刷する。外出先からはクラウドを経由して

  書き方は web.mjs の冒頭を見る（id・l・full・t・tc・ly・r・d・s・v・ip・rel・c・hdr）。
  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 6598 の 100.64.0.0/10（CGN の内側）、
  RFC 2606 の example.jp に準じた名前）を使う。mDNS の宛先 MAC（01:00:5E:00:00:FB・33:33:00:00:00:FB）は
  マルチキャストのアドレスから決まる値。
  家の中はドライバー無しの印刷（mDNS／DNS-SD で見つけ、IPP で送る。PWG の IPP Everywhere の考え方）。
  外出先からは、東京のクラウド印刷サービスにジョブを預け、プリンターが自分から取りに行く
  （PWG の IPP Shared Infrastructure Extensions（INFRA）の形。メーカーのサービスの中身は各社で違い、ここでは仮の例）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const EVE = { label: "PWG 5100.14-2020「IPP Everywhere v1.1」", href: "https://ftp.pwg.org/pub/pwg/candidates/cs-ippeve11-20200515-5100.14.pdf" };
const EVEPAGE = { label: "Printer Working Group「IPP Everywhere」", href: "https://www.pwg.org/ipp/everywhere.html" };
const INFRA = { label: "PWG 5100.18-2015「IPP Shared Infrastructure Extensions（INFRA）」", href: "https://ftp.pwg.org/pub/pwg/candidates/cs-ippinfra10-20150619-5100.18.pdf" };
const RASTER = { label: "PWG 5102.4-2012「PWG Raster Format」", href: "https://ftp.pwg.org/pub/pwg/candidates/cs-ippraster10-20120420-5102.4.pdf" };
const BONJOUR = { label: "Apple「Bonjour Printing Specification Version 1.2.1」", href: "https://developer.apple.com/bonjour/printing-specification/bonjourprinting-1.2.1.pdf" };
const APPLEPORT = { label: "Apple「TCP and UDP ports used by Apple software products」（631 IPP・5353 mDNS・515 LPR・9100）", href: "https://support.apple.com/en-us/103229" };
const MOPRIA = { label: "Mopria アライアンス「Wi-Fi Direct 印刷が Android 9 のデフォルト印刷サービスの一つに」（2018年8月）", href: "https://mopria.org/Documents/Mopria%20Android%209%20Press%20Release%20Final%20JP.pdf" };
const WFD = { label: "Wi-Fi Alliance「Wi-Fi Direct」", href: "https://www.wi-fi.org/discover-wi-fi/wi-fi-direct" };
const P2P = { label: "hostap「README-P2P」（Wi-Fi Direct の SSID は DIRECT- で始まる）", href: "https://w1.fi/cgit/hostap/plain/wpa_supplicant/README-P2P" };
const CUPSBUG = { label: "Red Hat Bugzilla「CVE-2024-47176 cups-browsed: UDP 631 で外からの要求を受ける」", href: "https://bugzilla.redhat.com/show_bug.cgi?id=2314252" };
const WIFI = { label: "IEEE 802.11 作業部会（無線 LAN）", href: "https://www.ieee802.org/11/" };

export default {
  id: "print",
  order: 62,
  title: "那覇の家で、スマホから無線 LAN のプリンターに写真を印刷する。外出先からはクラウドを経由して",
  lead: "家の Wi-Fi でスマホがプリンターを mDNS／DNS-SD で見つけ、ドライバー無しで IPP（ポート 631）の印刷ジョブを送り、用紙やインクの状態を確かめるまで。外出先からは東京のクラウド印刷サービスに預け、プリンターが取りに行く。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "家の Wi-Fi LAN", place: "okinawa", line: 0 },
    { id: "out", label: "外出先（携帯の基地局）", place: "okinawa", line: 1 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "cloud", label: "クラウド印刷サービス", place: "tokyo", line: 0 },
  ],
  /* 段1の日本地図。場所は仮の例（家と外出先は那覇、IX とクラウドは東京・大手町あたり） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "家のプリンターと外出先のスマホ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX とクラウド印刷サービス", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 沖縄と東京をまたぐつながりの道（家の光回線も、スマホの携帯回線も、海底ケーブルと基幹回線を通る）
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    ],
    // 無線の区間（位置は仮の例）。家の Wi-Fi の電波と、外出先のスマホから基地局への携帯の電波
    lines: [
      { l: "家の Wi-Fi の電波（IEEE 802.11）", kind: "radio", pts: [[127.66, 26.20], [127.67, 26.21], [127.68, 26.21]] },
      { l: "LTE／5G の電波", kind: "radio", pts: [[127.68, 26.21], [127.69, 26.24], [127.70, 26.26]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(8011, "IPP/1.1 の意味とモデル"), RFC(8010, "IPP/1.1 の符号化と運び方"), RFC(7472, "IPP over HTTPS（ipps）"), RFC(3996, "IPP の ippget による通知"),
    EVE, EVEPAGE, INFRA, RASTER, BONJOUR, APPLEPORT, MOPRIA, WFD,
    RFC(6762, "マルチキャスト DNS"), RFC(6763, "DNS-SD"), RFC(2782, "DNS SRV レコード"), RFC(1035, "DNS の仕組み"),
    RFC(3805, "プリンター MIB v2"), RFC(2790, "ホストリソース MIB"), RFC(3414, "SNMPv3 のユーザーベースのセキュリティ"), RFC(1179, "LPD"),
    RFC(2131, "DHCP"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"), RFC(3022, "NAPT"), RFC(6598, "CGN の共有アドレス"),
    RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(8446, "TLS 1.3"), RFC(9110, "HTTP の意味"), RFC(6749, "OAuth 2.0"), RFC(5905, "NTPv4"),
  ],
  devices: [
    /* ---------------- 家の Wi-Fi LAN ---------------- */
    {
      id: "phone", l: "スマホ", full: "スマートフォン（写真アプリと OS の印刷機能）", zone: "home", col: 0, row: 1, icon: "device-mobile", t: "スマートフォン",
      r: "このシナリオの出発点。家では Wi-Fi でプリンターを探して直接 IPP で送り、外出先では LTE でクラウド印刷サービスに預ける。",
      c: [
        {
          id: "phone-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.30", v6: "2001:db8:1::30",
          r: "家の Wi-Fi でのスマホの住所。プリンターとは同じネットワークなので、ルーターを越えずに直接届く。",
          c: [
            { id: "phone-dhcp", l: "DHCP クライアント", ly: "L7", ip: 4, r: "Wi-Fi につないだとき、ルーターから 192.168.1.30 とデフォルトゲートウェイ・DNS サーバーをもらう。" },
            { id: "phone-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "ルーターの RA のプレフィックス 2001:db8:1::/64 から、自分で 2001:db8:1::30 を作る。" },
            { id: "phone-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "家の外へ出るときの出口。家の中の印刷はプリンターへ直接送るので使わない。" },
            { id: "hdr-ip4", hdr: "ip4" }, { id: "hdr-ip6", hdr: "ip6" },
          ],
        },
        {
          id: "phone-print", l: "OS の印刷機能", t: false, ly: "L7",
          d: "スマホの OS に組み込まれた、ネットワークのプリンターを探して印刷する仕組み。アプリは印刷の頼みを OS に渡すだけで、プリンターとのやり取りは OS が受け持つ。",
          s: [MOPRIA, BONJOUR],
          r: "写真アプリの「印刷」を押すと、OS の印刷機能がプリンターを探し、用紙や色の選択肢を出す。",
          c: [
            {
              id: "phone-driverless", l: "ドライバーレス印刷", t: false, ly: "L7",
              d: "機種ごとのドライバーを入れずに、決まったプロトコル（IPP）と決まった文書の形式（PWG Raster・JPEG・PDF など）で印刷すること。PWG の IPP Everywhere が仕様を定める。",
              s: [EVEPAGE, EVE],
              r: "プリンターが何をできるかは、DNS-SD の TXT と IPP の属性で聞けばよいので、機種を知らなくても印刷できる。",
              rel: ["pr-ipp", "pr-attrs"],
            },
            { id: "phone-devdrv", l: "デバイスドライバ", ly: "L7", r: "昔のやり方では、機種ごとのドライバーがプリンター独自の言葉にデータを変えていた。ドライバーレス印刷ではこれがいらない。" },
            { id: "phone-mopria", l: "Mopria", t: false, ly: "L7", d: "Mopria アライアンスが定める、モバイル機器からの印刷の認証の仕組み。mDNS で探し、IPP で印刷する。Android のデフォルト印刷サービスに技術が入っている。", s: [MOPRIA], r: "Android のスマホは、Mopria の印刷技術で同じ Wi-Fi のプリンターを自動で見つける。" },
            { id: "phone-airprint", l: "AirPrint", t: false, ly: "L7", d: "Apple の機器に組み込まれた、ドライバー無しの印刷の仕組み。Bonjour（mDNS／DNS-SD）で探し、IPP で印刷する。", s: [BONJOUR, APPLEPORT], r: "iPhone の場合はこちら。中身は Mopria と同じく mDNS と IPP なので、多くのプリンターが両方に対応する。" },
          ],
        },
        {
          id: "phone-mdns", l: "mDNS", full: "mDNS（マルチキャスト DNS）", t: false, ly: "L7", v: "UDP 5353",
          d: "DNS サーバーを置かずに、同じリンクの中で DNS の問い合わせをマルチキャストで全員に投げ、持ち主自身が答える仕組み。名前は .local で終わる。",
          s: [RFC(6762, "マルチキャスト DNS")],
          r: "家に DNS サーバーがなくても、スマホは「IPP のプリンターはいますか」と LAN の全員に聞ける。",
          c: [
            { id: "phone-mcast", l: "マルチキャスト", ly: "L3", v4: "224.0.0.251", v6: "ff02::fb", r: "mDNS の宛先。リンクローカルの範囲なのでルーターを越えず、同じ LAN の中だけに届く。" },
            { id: "phone-udp", l: "UDP", ly: "L4", v: "5353 → 5353", r: "mDNS は UDP 5353 番どうしでやり取りする。IP の TTL は 255 で送る。", c: [{ id: "hdr-udp", hdr: "udp" }] },
            { id: "phone-local", l: ".local の名前", t: false, ly: "L7", v: "printer-a1.local", d: "mDNS で使う名前の領域。.local で終わる名前は、インターネットの DNS ではなくマルチキャストで同じ LAN に問い合わせる。", s: [RFC(6762, "マルチキャスト DNS")], r: "プリンターのホスト名 printer-a1.local の IP アドレスも mDNS で引く。", c: [{ id: "hdr-mdns", hdr: "mdns" }] },
            { id: "phone-qu", l: "QU（ユニキャストで答えて）", t: false, ly: "L7", d: "mDNS の問い合わせのクラスの最上位ビット。立てると、答えをマルチキャストではなく問い合わせた端末だけにユニキャストで返してよいと伝える。", s: [RFC(6762, "マルチキャスト DNS")], r: "つないだ直後の最初の問い合わせで立て、LAN の全員に答えを流さずに済ませる。" },
            { id: "phone-known", l: "既知の答えの抑制", t: false, ly: "L7", d: "mDNS の問い合わせに、すでに知っている答えを添えておき、同じ答えを何度も返させない工夫。", s: [RFC(6762, "マルチキャスト DNS")], r: "一覧を出し直すとき、知っているプリンターは答えなくてよいと伝え、無線の帯域を節約する。" },
            { id: "phone-mcache", l: "mDNS のキャッシュ", t: false, ly: "L7", d: "mDNS で受け取った答えを、レコードの TTL の間だけ覚えておくこと。ほかの端末あての答えも聞こえたものは覚える。", s: [RFC(6762, "マルチキャスト DNS")], r: "一度見つけたプリンターは、次に印刷するとき問い合わせずにすぐ一覧に出る。", rel: ["pr-recttl"] },
          ],
        },
        {
          id: "phone-dnssd", l: "DNS-SD", t: false, ly: "L7",
          d: "DNS のレコード（PTR・SRV・TXT）を使って、ネットワークの中のサービスを種類ごとに一覧し、選んだサービスの場所と性質を調べる仕組み。",
          s: [RFC(6763, "DNS-SD")],
          r: "mDNS の上で「_ipps._tcp のサービスの一覧」を聞き、選んだプリンターのポート番号と能力を調べる。",
          c: [
            { id: "phone-browse", l: "サービスの一覧（PTR）", t: false, ly: "L7", v: "_ipps._tcp.local → Home Printer._ipps._tcp.local", d: "DNS-SD で、サービスの種類の名前に PTR レコードを問い合わせ、その種類のサービスのインスタンス名を一覧で受け取ること。逆引きの PTR とは使い方が違う。", s: [RFC(6763, "DNS-SD")], r: "「IPP over HTTPS のプリンター」を一覧で受け取り、名前を画面に並べる。" },
            { id: "phone-sub", l: "サブタイプ _print", t: false, ly: "L7", v: "_print._sub._ipps._tcp", d: "DNS-SD のサービスの種類をさらに絞る印。IPP Everywhere に合うプリンターは _print のサブタイプも広告する。", s: [EVE, RFC(6763, "DNS-SD")], r: "IPP を話すだけでなく、IPP Everywhere の決まり（文書の形式など）を満たすプリンターだけを選べる。" },
            { id: "phone-srv", l: "SRVレコード", t: false, ly: "L7", v: "printer-a1.local:631", d: "サービスを提供するホストの名前とポート番号・優先度を引く DNS のレコード。", s: [RFC(2782, "DNS SRV レコード"), RFC(6763, "DNS-SD")], r: "インスタンス名から、ホスト printer-a1.local のポート 631 だと分かる。" },
            { id: "phone-txt", l: "TXT レコード", ly: "L7", v: "rp=ipp/print・pdl=…・Color=T・TLS=1.3", r: "DNS-SD では「キー=値」を並べてサービスの性質を知らせる。プリンターの能力（色・両面・文書の形式・TLS）がつなぐ前に分かる。", rel: ["pr-txtkeys"] },
            { id: "phone-arec", l: "A レコード", ly: "L7", ip: 4, v: "printer-a1.local → 192.168.1.40", r: "ホスト名から IPv4 アドレスを引く。mDNS の答えにまとめて入ってくる。" },
            { id: "phone-aaaa", l: "AAAA レコード", ly: "L7", ip: 6, v: "printer-a1.local → 2001:db8:1::40", r: "IPv6 アドレスを引く。リンクローカルの fe80::40 も返るが、IPP の URI にはグローバルのほうを使う。" },
            { id: "phone-instance", l: "インスタンス名", t: false, ly: "L7", v: "Home Printer._ipps._tcp.local", d: "DNS-SD で、1つ1つのサービスに付ける人が読める名前。画面の一覧にはこの名前が出る。", s: [RFC(6763, "DNS-SD")], r: "IP アドレスではなくこの名前で覚えるので、アドレスが変わっても同じプリンターを選べる。" },
          ],
        },
        {
          id: "phone-ipp", l: "IPP クライアント", t: false, ly: "L7",
          d: "Internet Printing Protocol で印刷を頼む側。HTTP の POST に IPP のメッセージを入れて、プリンターに操作（属性の問い合わせ・ジョブの作成・文書の送信など）を頼む。",
          s: [RFC(8011, "IPP/1.1 の意味とモデル"), RFC(8010, "IPP/1.1 の符号化と運び方")],
          r: "OS の印刷機能が IPP のクライアントになり、プリンターの能力を聞いてから写真を送る。",
          rel: ["pr-ipp"],
          c: [
            { id: "phone-uri", l: "プリンターの URI", t: false, ly: "L7", v: "ipps://printer-a1.local:631/ipp/print", d: "IPP でプリンターを指す名前。ipp は HTTP、ipps は HTTPS に置き換えて運び、ポートを書かなければ 631 番を使う。", s: [RFC(8010, "IPP/1.1 の符号化と運び方"), RFC(7472, "IPP over HTTPS（ipps）")], r: "SRV のホスト名とポート、TXT の rp（ipp/print）を組み合わせて作る。" },
            {
              id: "phone-ippmsg", l: "IPP のメッセージ", t: false, ly: "L7",
              d: "IPP の要求と応答の形。版・操作の番号（応答では状態コード）・リクエスト ID のあと、属性のグループが並び、最後に文書のデータが続く。",
              s: [RFC(8010, "IPP/1.1 の符号化と運び方")],
              r: "下の図で、操作の番号や属性がどこに入るかを確かめる。",
              c: [
                { id: "phone-reqid", l: "リクエスト ID", t: false, ly: "L7", v: "1, 2, 3…", d: "IPP のクライアントが要求ごとに付ける番号。応答にも同じ番号が入り、どの要求への答えかが分かる。", s: [RFC(8010, "IPP/1.1 の符号化と運び方")], r: "続けて送った要求と応答の組を、この番号で結び付ける。" },
                { id: "phone-ippver", l: "IPP の版", t: false, ly: "L7", v: "2.0", d: "IPP のメッセージの先頭に入る版の番号。IPP/1.1 の上に、必須の機能を足した IPP/2.0・2.1・2.2 がある。IPP Everywhere は IPP/2.0 を必須とする。", s: [RFC(8010, "IPP/1.1 の符号化と運び方"), EVEPAGE], r: "スマホは 2.0 で要求し、プリンターも同じ版で答える。" },
                { id: "phone-ippstatus", l: "IPP の状態コード", t: false, ly: "L7", v: "0x0000 successful-ok", d: "IPP の応答の先頭に入る結果の番号。0x0000 が成功、0x04xx がクライアントの誤り（形式に未対応など）、0x05xx がプリンターの誤り。HTTP のステータスコードとは別。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "HTTP は 200 OK でも、IPP の状態コードで受け付けられたかを確かめる。" },
                { id: "hdr-ipp", hdr: "ipp" },
              ],
            },
            { id: "phone-gpa", l: "Get-Printer-Attributes", t: false, ly: "L7", v: "操作 0x000B", d: "プリンターの属性（対応する文書の形式・用紙・状態など）を問い合わせる IPP の操作。", s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE], r: "印刷の画面を出す前に、用紙の種類・カラーかどうか・いまの状態を聞く。", rel: ["pr-attrs"] },
            { id: "phone-validate", l: "Validate-Job", t: false, ly: "L7", v: "操作 0x0004", d: "ジョブを作らずに、その設定で印刷できるかだけをプリンターに確かめてもらう IPP の操作。", s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE], r: "写真用紙・フチなしなどの組み合わせが受け付けられるかを先に確かめる。" },
            { id: "phone-createjob", l: "Create-Job と Send-Document", t: false, ly: "L7", v: "操作 0x0005・0x0006", d: "先にジョブだけを作って番号（job-id）をもらい、続けて文書のデータを送る IPP の操作の組。1回で送る Print-Job（0x0002）もある。", s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE], r: "先に job-id をもらうので、送っている途中でも取り消せる。IPP Everywhere では必須。", rel: ["pr-jobstate"] },
            { id: "phone-getjob", l: "Get-Job-Attributes", t: false, ly: "L7", v: "操作 0x0009", d: "ジョブの状態（待ち・処理中・止まった・完了）と理由を問い合わせる IPP の操作。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "印刷が終わったか、止まったならなぜかを画面に出すために聞く。", rel: ["pr-jobstate"] },
            { id: "phone-jobid", l: "job-id", t: false, ly: "L7", v: "例 42", d: "プリンターがジョブを作ったときに付ける番号。以後の問い合わせや取り消しはこの番号で指す。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "Create-Job の答えでもらい、Send-Document・Get-Job-Attributes に付ける。" },
            { id: "phone-cancel", l: "Cancel-Job", t: false, ly: "L7", v: "操作 0x0008", d: "作ったジョブを取り消す IPP の操作。", s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE], r: "間違えて送った写真を、印刷が始まる前に止められる。" },
            { id: "phone-identify", l: "Identify-Printer", t: false, ly: "L7", v: "操作 0x003C", d: "プリンターに音を鳴らしたりランプを光らせたりさせて、どれが目当ての1台かを人に知らせる IPP の操作。", s: [EVE], r: "同じ機種が並んでいても、どれに送るかを確かめられる。" },
            { id: "phone-jobattr", l: "ジョブの属性", t: false, ly: "L7", v: "copies=1・media=L 判・print-quality=high", d: "印刷ジョブに付ける設定の値（部数・用紙・印刷品質・両面など）。プリンターが対応する値は Get-Printer-Attributes で分かる。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "画面で選んだ用紙や部数を、この属性にしてジョブと一緒に送る。" },
            {
              id: "phone-format", l: "文書の形式", full: "文書の形式（document-format）", t: false, ly: "L7", v: "image/jpeg",
              d: "IPP で送る文書のデータの種類。MIME の形式名（image/pwg-raster・image/jpeg・application/pdf など）で書く。",
              s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE],
              r: "プリンターが対応する形式の中から選ぶ。写真はそのまま JPEG で送れば、スマホで変換しなくて済む。",
              rel: ["pr-docfmt"],
              c: [
                { id: "phone-raster", l: "PWG Raster", t: false, ly: "L7", v: "image/pwg-raster", d: "PWG が定めた、ページを点の並び（ラスター）で表す簡単な文書の形式。IPP Everywhere のプリンターは必ず受け付ける。", s: [RASTER, EVE], r: "どんな IPP Everywhere のプリンターにも通じる共通の形式。スマホがページを点に描いてから送る。" },
                { id: "phone-jpeg", l: "JPEG", ly: "L7", r: "IPP Everywhere では、カラーのプリンターは JPEG を必ず受け付ける。写真のファイルをそのまま送れる。" },
                { id: "phone-pdf", l: "PDF", ly: "L7", r: "IPP Everywhere では推奨の形式。文書を印刷するときに使い、プリンター自身がページを描く。" },
              ],
            },
          ],
        },
        { id: "phone-post", l: "POST", ly: "L7", v: "POST /ipp/print", r: "IPP の要求はどれも HTTP の POST で送る。中身は Web のページではなく IPP のメッセージ。", rel: ["phone-ctype"] },
        { id: "phone-ctype", l: "Content-Type: application/ipp", t: false, ly: "L7", d: "IPP の要求と応答を運ぶ HTTP のメッセージに付ける、中身の種類のヘッダー。", s: [RFC(8010, "IPP/1.1 の符号化と運び方")], r: "受け手は、この HTTP の中身が IPP のメッセージだと分かる。" },
        { id: "phone-chunked", l: "チャンク転送", t: false, ly: "L7", v: "Transfer-Encoding: chunked", d: "HTTP/1.1 で、全体の長さを先に決めずに、データを長さ付きの小分け（チャンク）にして送る方法。IPP のサーバーは要求のチャンク転送に必ず対応する。", s: [RFC(8010, "IPP/1.1 の符号化と運び方")], r: "写真を描きながら送るとき、全体の大きさが分からなくても Send-Document で送り始められる。" },
        {
          id: "phone-tcp", l: "TCP", ly: "L4", v: "50500 → 631",
          r: "IPP は HTTP の上で動くので、まず TCP 631 番に接続を作る。",
          c: [
            { id: "phone-eph", l: "エフェメラルポート", ly: "L4", v: "50500", r: "スマホ側は OS が空いている番号を選ぶ。" },
            { id: "hdr-tcp", hdr: "tcp" },
          ],
        },
        { id: "phone-tls", l: "TLS", ly: "TLS", r: "ipps では TCP の上で TLS を張り、写真のデータを LAN の中でも暗号化して送る。", rel: ["pr-ipps"] },
        {
          id: "phone-cloudapp", l: "クラウド印刷のアプリ", t: false, ly: "L7",
          d: "プリンターのメーカーが配るスマホのアプリ。外出先から、メーカーのクラウド印刷サービスに写真を預けて、家のプリンターで印刷させる。",
          s: [INFRA],
          r: "外出先ではプリンターに直接届かないので、東京のクラウドに頼む。",
          rel: ["cloud-api"],
          c: [
            { id: "phone-https", l: "HTTPS", ly: "L7", v: "https://print.example.jp/", r: "写真と印刷の設定を、TLS で暗号化した HTTP でクラウドへ送る。" },
            { id: "phone-token", l: "アクセストークン", ly: "L7", r: "ログインのときにもらったトークンを付けて送る。クラウドはこれで、どの利用者のどのプリンター宛てかを確かめる。", rel: ["cloud-oauth"] },
            { id: "phone-lte", l: "LTE の回線", t: false, ly: "L2", v4: "100.64.1.30", v6: "2001:db8:4::30", d: "携帯電話の回線でつなぐときに、携帯会社から割り当てられるスマホのアドレスと通り道。", s: [{ label: "3GPP「LTE」", href: "https://www.3gpp.org/technologies/lte" }], r: "外出先では Wi-Fi から LTE に切り替わり、アドレスも家の LAN のものではなくなる。", rel: ["bs-lte"] },
          ],
        },
        { id: "phone-snmpmgr", l: "SNMP マネージャー", ly: "L7", r: "プリンターの管理アプリや PC の監視ソフトは、SNMP でインクや用紙の状態を読みに行くことがある。", rel: ["pr-snmp"] },
        {
          id: "phone-p2p", l: "Wi-Fi Direct", ly: "L2",
          r: "Wi-Fi のルーターがない場所では、スマホがプリンターの Wi-Fi Direct に直接つなぐ。その上の探し方と印刷（mDNS・IPP）は同じ。",
          rel: ["pr-p2p"],
          c: [
            { id: "phone-p2pssid", l: "DIRECT- の SSID", t: false, ly: "L2", v: "DIRECT-ab-Printer", d: "Wi-Fi Direct のグループの SSID。規格で DIRECT- と英数字2文字で始める決まりがあり、後ろに機器の名前などを足せる。", s: [P2P, WFD], r: "スマホの Wi-Fi の一覧に出るプリンターの名前。ここにつなぐと、ルーター無しでプリンターと同じネットワークになる。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "Wi-Fiルーター", full: "家の Wi-Fi ルーター（ブロードバンドルーター）", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家の LAN とプロバイダの回線をつなぐルーター。無線 LAN のアクセスポイント・DHCP サーバー・NAPT・外からの通信を止める機能などを1台でこなす。",
      s: [RFC(3022, "NAPT"), WIFI],
      r: "スマホとプリンターを同じ Wi-Fi でつなぎ、インターネットへの出口にもなる。家の中の印刷は L2 で中継するだけ。",
      c: [
        {
          id: "rt-ap", l: "アクセスポイント", ly: "L2",
          r: "スマホとプリンターは同じ SSID につながる。家の中の mDNS と IPP は、ここで書き換えずに中継する。",
          c: [
            { id: "rt-ssid", l: "SSID", ly: "L2", v: "home-example", r: "家の無線 LAN の名前。プリンターとスマホが同じ SSID（同じ LAN）にいないと mDNS で見つけ合えない。" },
            { id: "rt-wpa3", l: "WPA3", ly: "L2", r: "無線の区間を暗号化する。プリンターもこの合言葉で家の Wi-Fi に入る。" },
            { id: "rt-mcastfwd", l: "マルチキャストの転送", t: false, ly: "L2", d: "無線 LAN のアクセスポイントが、マルチキャストのフレームをつながっている端末へ届けること。省電力などの設定で止めたり絞ったりできる。", s: [WIFI, RFC(6762, "マルチキャスト DNS")], r: "mDNS は 224.0.0.251・ff02::fb 宛て。ここで止まると、スマホはプリンターを見つけられない。", rel: ["phone-mcast"] },
            { id: "rt-sep", l: "プライバシーセパレータ", ly: "L2", r: "有効にすると、同じアクセスポイントの端末どうしが通信できない。ゲスト用の SSID に向くが、家のプリンターは見えなくなる。" },
            { id: "rt-guest", l: "来客用の SSID", t: false, ly: "L2", v: "home-guest", d: "家の LAN とは分けて、来客にインターネットだけを使わせるための無線 LAN の名前。家の LAN の機器や端末どうしへは届かないように設定されることが多い。", s: [WIFI], r: "ここにつないだスマホからは、家のプリンターは見えない。" },
          ],
        },
        { id: "rt-dhcpd", l: "DHCP サーバー", ly: "L7", ip: 4, v: "配る範囲：192.168.1.2〜100", r: "スマホとプリンターに IPv4 アドレス・デフォルトゲートウェイ・DNS サーバーを配る。" },
        { id: "rt-ra", l: "RA（ルーター広告）", t: false, ly: "L3", ip: 6, v: "プレフィックス 2001:db8:1::/64", d: "IPv6 のルーターが、LAN のプレフィックスや自分がデフォルトゲートウェイであることを知らせる ICMPv6 のメッセージ。", s: [RFC(4861, "IPv6 の近隣探索")], r: "スマホとプリンターはこのプレフィックスから自分の IPv6 アドレスを作る。" },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.40:50700 ⇔ 203.0.113.5:61700", r: "プリンターがクラウドへ張る接続の送信元を、家のグローバル IP アドレスに書き換える。外から始まる通信は変換表がないので入れない。" },
        { id: "rt-spi", l: "ステートフルインスペクション", ly: "L4", ip: 6, r: "IPv6 では NAPT はないが、家の中から始めた通信の戻りだけを通し、外から始まる通信は止める。だからプリンターは自分からクラウドへつなぐ。" },
        { id: "rt-pf", l: "ポートフォワーディング", ly: "L4", r: "外から 631 番や 9100 番を家のプリンターへ転送する設定はしない。誰でも印刷でき、設定も覗かれる。外からはクラウドを経由する。", rel: ["pr-exposure"] },
        { id: "rt-fw", l: "ファイアウォール", ly: "L4", r: "外から始まる接続は既定で止める。プリンターを外から丸見えにしない最後の守り。" },
      ],
    },
    {
      id: "printer", l: "プリンター", full: "無線 LAN のプリンター（IPP Everywhere 対応）", zone: "home", col: 2, row: 1, icon: "printer", t: false,
      d: "Wi-Fi で LAN につながり、IPP で印刷ジョブを受け付けるプリンター。mDNS／DNS-SD で自分を広告し、状態を IPP や SNMP で知らせる。",
      s: [EVE, BONJOUR],
      r: "このシナリオの行き先。家の中ではスマホから直接、外出先からのジョブはクラウドから自分で取りに行って印刷する。",
      c: [
        {
          id: "pr-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.40", v6: "2001:db8:1::40",
          r: "家の Wi-Fi でのプリンターの住所。DHCP で変わってもよいように、スマホは名前（printer-a1.local）で探す。",
          c: [
            { id: "pr-dhcpc", l: "DHCP クライアント", ly: "L7", ip: 4, r: "Wi-Fi につないだとき、ルーターから 192.168.1.40 をもらう。" },
            { id: "pr-slaac", l: "SLAAC", ly: "L3", ip: 6, r: "RA のプレフィックスから 2001:db8:1::40 を作る。" },
            { id: "pr-lla", l: "リンクローカルアドレス", tc: ["ap"], ly: "L3", ip: 6, v: "fe80::40", r: "IPv6 で同じ LAN の中だけで使うアドレス。IPP Everywhere では、プリンターの URI にリンクローカルアドレスを入れてはいけない。" },
          ],
        },
        {
          id: "pr-responder", l: "mDNS の応答", t: false, ly: "L7",
          d: "mDNS で、自分の名前やサービスについての問い合わせに、持ち主として答える働き。起動時には名前の重なりを確かめ、自分のレコードを知らせる。",
          s: [RFC(6762, "マルチキャスト DNS")],
          r: "スマホの「IPP のプリンターはいますか」に、自分のサービスと能力をまとめて答える。",
          rel: ["phone-mdns"],
          c: [
            { id: "pr-hostname", l: "ホスト名", t: false, ly: "L7", v: "printer-a1.local", d: "mDNS で使う機器の名前。.local の下に機器が自分で決め、A・AAAA レコードで自分のアドレスを答える。", s: [RFC(6762, "マルチキャスト DNS")], r: "IP アドレスが変わっても、スマホはこの名前で引き直せる。" },
            { id: "pr-probe", l: "プロービング", t: false, ly: "L7", d: "mDNS で、使いたい名前をほかの機器がもう使っていないか、決める前に問い合わせて確かめる手順。答えがあれば名前を変える。", s: [RFC(6762, "マルチキャスト DNS")], r: "同じ機種が2台あっても名前が重ならないよう、使う前に確かめる。" },
            { id: "pr-announce", l: "アナウンス", t: false, ly: "L7", d: "mDNS で、名前が決まった直後などに、自分のレコードを問い合わせを待たずにマルチキャストで知らせること。", s: [RFC(6762, "マルチキャスト DNS")], r: "電源を入れると、自分の IPP のサービスを LAN に知らせる。すでに一覧を見ているスマホにすぐ出る。" },
            { id: "pr-svc", l: "広告するサービス", t: false, ly: "L7", v: "_ipp._tcp・_ipps._tcp・_print._sub", d: "プリンターが DNS-SD で広告するサービスの種類。IPP は _ipp._tcp、IPP over HTTPS は _ipps._tcp で、IPP Everywhere に合うものは _print のサブタイプも付ける。", s: [EVE, BONJOUR], r: "スマホはこのどれかを問い合わせて、プリンターを見つける。" },
            { id: "pr-txtkeys", l: "TXT のキー", t: false, ly: "L7", v: "txtvers=1 rp=ipp/print pdl=image/pwg-raster,image/jpeg Color=T TLS=1.3", d: "IPP のプリンターが DNS-SD の TXT レコードに入れる「キー=値」。rp は URI のパス、pdl は文書の形式、Color・Duplex は色と両面、TLS は対応する TLS の版、UUID はプリンターの識別子。", s: [EVE, BONJOUR], r: "つなぐ前に、カラーか・どの形式を受け付けるか・暗号化できるかがスマホに分かる。" },
            { id: "pr-flagship", l: "_printer._tcp（ポート 0）", t: false, ly: "L7", d: "LPD のサービスの種類。IPP Everywhere のプリンターは、LPD を使わなくても名前を確保するため、ポート 0 でこれを広告する。", s: [EVE, RFC(6763, "DNS-SD")], r: "ポート 0 は「LPD は使えない」の印。同じ名前を別の機器に取られないようにするためだけに出す。" },
            { id: "pr-recttl", l: "レコードの TTL（mDNS）", t: false, ly: "L7", v: "120秒・75分", d: "mDNS のレコードを覚えておいてよい秒数。ホスト名に関わるレコード（A・AAAA・SRV）は 120 秒、それ以外（PTR・TXT）は 75 分が推奨。", s: [RFC(6762, "マルチキャスト DNS")], r: "アドレスの記録は短く、サービスの一覧は長く覚えておく。" },
            { id: "pr-goodbye", l: "グッバイ（TTL 0）", t: false, ly: "L7", d: "mDNS で、機器が止まる前に自分のレコードを TTL 0 で送り直し、ほかの機器のキャッシュから消してもらうこと。", s: [RFC(6762, "マルチキャスト DNS")], r: "プリンターの電源を切ると、スマホの一覧からすぐ消える。" },
            { id: "pr-loc", l: "LOC レコード", t: false, ly: "L7", d: "機器の緯度・経度・高さを入れる DNS のレコード。IPP Everywhere のプリンターは mDNS で置き場所として広告する。", s: [EVE, RFC(1035, "DNS の仕組み")], r: "近くのプリンターを選びやすくするための手がかり。家では手で設定しておく。" },
            { id: "pr-uuid", l: "printer-uuid", t: false, ly: "L7", v: "TXT の UUID=…", d: "プリンターを世界で1台に見分ける識別子。IPP の属性と、DNS-SD の TXT の UUID キーに同じ値を入れる。", s: [EVE], r: "_ipp と _ipps の両方で見つかっても、スマホは同じ1台だと分かって一覧に1つだけ出す。" },
            { id: "pr-air", l: "air（必要な認証）", t: false, ly: "L7", v: "none", d: "DNS-SD の TXT に入れる、印刷に必要な認証の種類。none・username,password・certificate・negotiate・oauth がある。", s: [EVE], r: "家のプリンターは none。会社のプリンターなら、ここを見てスマホが利用者名とパスワードを先に聞く。" },
          ],
        },
        {
          id: "pr-ipp", l: "IPP プリンター", full: "IPP プリンター（IPP Everywhere）", t: false, ly: "L7",
          d: "IPP の要求を受けて、属性を答え、ジョブを受け付けて印刷する側。IPP Everywhere は、必須の操作・属性・文書の形式・DNS-SD の広告を決めている。",
          s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE],
          r: "スマホから届く Get-Printer-Attributes・Create-Job・Send-Document に答え、写真を印刷する。",
          c: [
            { id: "pr-631", l: "ウェルノウンポート", ly: "L4", v: "631（IPP）", r: "IPP の決まった番号は TCP 631。ipps も同じ 631 番で TLS を張る。" },
            { id: "pr-ipps", l: "IPP over HTTPS", full: "IPP over HTTPS（ipps）", t: false, ly: "TLS", d: "IPP のメッセージを HTTPS（TLS で守った HTTP）で運ぶ方式。URI は ipps:// で書く。", s: [RFC(7472, "IPP over HTTPS（ipps）")], r: "LAN の中でも写真の中身を暗号化して受け取る。TXT の TLS=1.3 で対応を知らせている。" },
            { id: "pr-selfcert", l: "自己署名証明書", ly: "TLS", r: "家のプリンターは認証局の証明書を持たないことが多く、自分で作った証明書で TLS を張る。スマホは初めて見た証明書を覚えておく。" },
            { id: "pr-spool", l: "スプーリング", ly: "L7", r: "受け取った写真をいったんメモリにためておき、印刷の速さに合わせて少しずつ紙に出す。スマホは送り終われば待たずに済む。" },
            { id: "pr-jobstate", l: "ジョブの状態", full: "ジョブの状態（job-state）", t: false, ly: "L7", v: "3 pending → 5 processing → 9 completed", d: "IPP の印刷ジョブの状態を表す番号。待ち（3）・処理中（5）・処理が止まった（6）・取り消し（7）・中止（8）・完了（9）など。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "スマホは Get-Job-Attributes でこれを聞き、「印刷中」「完了」を表示する。" },
          ],
        },
        {
          id: "pr-attrs", l: "プリンターの属性", t: false, ly: "L7",
          d: "IPP のプリンターが持つ、能力（対応する形式・用紙・解像度）と状態（動いているか・何が起きているか）の値の集まり。Get-Printer-Attributes で読める。",
          s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE],
          r: "スマホはこれを読んで、印刷の画面の選択肢と、プリンターの状態の表示を作る。",
          c: [
            { id: "pr-docfmt", l: "document-format-supported", t: false, ly: "L7", v: "image/pwg-raster, image/jpeg, application/pdf", d: "プリンターが受け付ける文書の形式の一覧（MIME の形式名）。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "スマホはこの中から送る形式を選ぶ。JPEG があれば写真をそのまま送れる。" },
            { id: "pr-media", l: "media-ready", t: false, ly: "L7", v: "iso_a4_210x297mm・L 判の写真用紙など", d: "プリンターにいま入っている用紙の種類と大きさの一覧。", s: [RFC(8011, "IPP/1.1 の意味とモデル"), EVE], r: "トレイに入っている用紙だけを画面の選択肢に出せる。" },
            { id: "pr-dpi", l: "dpi", ly: "L7", v: "300・600dpi", r: "プリンターが対応する解像度は printer-resolution-supported で分かる。PWG Raster で送るときは、この細かさでスマホが描く。" },
            { id: "pr-state", l: "printer-state", t: false, ly: "L7", v: "3 idle・4 processing・5 stopped", d: "プリンター全体の状態。待機中（3）・処理中（4）・止まっている（5）の3つ。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "stopped なら、新しいジョブは受け付けても印刷は進まない。" },
            { id: "pr-reasons", l: "printer-state-reasons", t: false, ly: "L7", v: "none・media-empty-error・marker-supply-low-warning", d: "プリンターの状態の理由を表す語の並び。用紙切れ（media-empty）・インクやトナーの残りが少ない（marker-supply-low）・カバーが開いている（cover-open）などに、重さを表す -error・-warning・-report を付ける。", s: [RFC(8011, "IPP/1.1 の意味とモデル")], r: "スマホの「用紙がありません」「インクが少なくなっています」の表示は、この値から作る。" },
          ],
        },
        {
          id: "pr-snmp", l: "SNMP エージェント", ly: "L7",
          r: "プリンターの中で動き、UDP 161 番でインクや用紙の状態を答える。IPP より古くからある状態の確かめ方。",
          c: [
            { id: "pr-mib", l: "MIB", ly: "L7", r: "プリンターの状態の値が木の形に並ぶ。プリンター向けにはプリンター MIB とホストリソース MIB がある。" },
            { id: "pr-oid", l: "OID", ly: "L7", v: "1.3.6.1.2.1.43（プリンター MIB）", r: "プリンター MIB は mib-2 の 43 番の下にある。どのメーカーでも同じ番号で同じ値を指せる。" },
            { id: "pr-printmib", l: "プリンター MIB", t: false, ly: "L7", d: "プリンターの給紙トレイ・排紙・消耗品・カバー・警告などを並べた、標準の MIB。", s: [RFC(3805, "プリンター MIB v2")], r: "どのメーカーのプリンターでも、同じ形でトレイの残りやインクの量が読める。" },
            { id: "pr-trap", l: "SNMP トラップ", ly: "L7", r: "用紙切れなどが起きたとき、聞かれる前にプリンターから知らせる（UDP 162）。会社の監視サーバー向け。" },
            { id: "pr-supplies", l: "prtMarkerSuppliesLevel", t: false, ly: "L7", v: "例：シアン 15（最大 100）", d: "プリンター MIB の、インク・トナーなど消耗品の残りの量を表す値。最大量（prtMarkerSuppliesMaxCapacity）と比べて割合が分かる。", s: [RFC(3805, "プリンター MIB v2")], r: "管理アプリはこれを読んで、インクの残りを棒グラフで出す。" },
            { id: "pr-hrerr", l: "hrPrinterDetectedErrorState", t: false, ly: "L7", v: "noPaper のビットが立つ", d: "ホストリソース MIB の、プリンターが見つけた異常を1ビットずつ表す値。用紙が少ない・無い・トナーが少ない・無い・カバーが開いている・紙詰まりなど。", s: [RFC(2790, "ホストリソース MIB")], r: "用紙切れなら noPaper のビットが立つ。IPP の media-empty と同じことを SNMP で知る方法。" },
            { id: "pr-community", l: "コミュニティ名", ly: "L7", r: "SNMPv1・v2c の合言葉。初期値の public のままだと、同じ LAN の誰でも状態や設定を読める。" },
            { id: "pr-snmpv3", l: "SNMPv3", ly: "L7", r: "ユーザーごとの認証と暗号化ができる版。プリンターで選べるなら、v1・v2c を止めて v3 を使う。" },
          ],
        },
        {
          id: "pr-legacy", l: "昔からの印刷方式", t: false, ly: "L7",
          d: "IPP より前から使われている、プリンターにデータを流し込むだけの方式。ジョブの状態や能力を聞く仕組みはほとんどなく、データはドライバーが作る。",
          s: [RFC(1179, "LPD"), BONJOUR],
          r: "古いプリンターや会社の印刷サーバーでは今も使う。IPP と違い、送る前にプリンターの能力を聞けない。",
          c: [
            { id: "pr-lpr", l: "LPR／LPD", t: false, ly: "L7", v: "TCP 515", d: "Line Printer Daemon の印刷の方式。印刷の待ち行列の名前を指定して、制御ファイルとデータファイルを送る。", s: [RFC(1179, "LPD"), APPLEPORT], r: "UNIX の時代からの方式。暗号化も、用紙切れなどの細かい状態の知らせもない。" },
            { id: "pr-raw", l: "RAW（ポート 9100）", t: false, ly: "L7", v: "TCP 9100（_pdl-datastream._tcp）", d: "TCP 9100 番に、プリンターの言葉で書いた印刷データをそのまま流し込む方式。認証も応答の決まりもない。", s: [BONJOUR, APPLEPORT], r: "つながれば何でも印刷されるので、外から届くと勝手に紙を出される。" },
          ],
        },
        { id: "pr-p2p", l: "Wi-Fi Direct のグループオーナー", t: false, ly: "L2", d: "Wi-Fi Direct で、アクセスポイントの役を受け持つ機器。SSID を出し、つないできた機器に暗号化した無線とアドレスを与える。", s: [P2P, WFD, MOPRIA], r: "プリンターがグループオーナーになり、スマホを直接つなぐ。ルーターも家の Wi-Fi の合言葉もいらない。", rel: ["phone-p2p"] },
        { id: "pr-ippusb", l: "IPP-USB", t: false, ly: "L7", d: "USB ケーブルの上で IPP を使う方式。ネットワークのときと同じ IPP の要求で、USB でつないだプリンターにもドライバー無しで印刷できる。IPP Everywhere の推奨。", s: [EVEPAGE], r: "PC と USB でつないだときも、やり取りの中身は Wi-Fi の IPP と同じ。" },
        {
          id: "pr-infra", l: "クラウドへのつなぎ", full: "クラウドへのつなぎ（INFRA のプロキシ）", t: false, ly: "L7",
          d: "プリンターが自分からクラウドの印刷サービスへつなぎ、預けられたジョブを取りに行く仕組み。PWG の INFRA では、プリンター側をプロキシ、クラウド側をインフラストラクチャプリンターと呼ぶ。",
          s: [INFRA],
          r: "家の中へは外から入れないので、プリンターが内から外へ HTTPS でつなぎ、ジョブを引き取る。",
          rel: ["cloud-infra"],
          c: [
            { id: "pr-register", l: "出力装置の登録", t: false, ly: "L7", v: "Update-Output-Device-Attributes", d: "プロキシ（プリンター）が、自分の能力と状態をクラウドの印刷サービスに知らせる INFRA の操作。", s: [INFRA], r: "起動するとクラウドへ用紙やインクの状態を送る。外出先のアプリにもこれが見える。" },
            { id: "pr-getnotif", l: "Get-Notifications", t: false, ly: "L7", v: "notify-wait=true", d: "プリンターに起きた出来事の通知を、クライアントが問い合わせて受け取る IPP の操作（ippget）。notify-wait を付けると、新しい出来事が起きるまで応答を待たせられる。", s: [RFC(3996, "IPP の ippget による通知"), INFRA], r: "プリンターは「新しいジョブはありますか」と聞いて、答えが出るまで待つ。来たら job-fetchable の知らせが返る。" },
            { id: "pr-polling", l: "ポーリング（クラウドへの問い合わせ）", t: false, ly: "L7", v: "notify-get-interval で次の間隔を指示", d: "クライアントが決まった間隔で相手に問い合わせて、新しい出来事を受け取るやり方。ippget では、次に聞く間隔をサーバーが答えで指示する。", s: [RFC(3996, "IPP の ippget による通知")], r: "外からはプリンターに声をかけられないので、プリンターの側から聞き続ける。メーカーのサービスによっては独自の常時接続を使う。" },
            { id: "pr-fetchjob", l: "Fetch-Job と Acknowledge-Job", t: false, ly: "L7", d: "プロキシがクラウドに預けられたジョブの属性を受け取り、引き受けたことを知らせる INFRA の操作の組。", s: [INFRA], r: "ジョブを引き受けると、クラウドはほかの機器に同じジョブを渡さない。" },
            { id: "pr-fetchdoc", l: "Fetch-Document", t: false, ly: "L7", d: "プロキシがジョブの文書のデータをクラウドから受け取る INFRA の操作。受け取りたい形式を頼める。", s: [INFRA], r: "写真のデータを、自分が印刷できる形式で受け取る。" },
            { id: "pr-updstatus", l: "Update-Job-Status", t: false, ly: "L7", d: "プロキシが、引き受けたジョブの進み具合（処理中・完了・止まった理由）をクラウドに知らせる INFRA の操作。", s: [INFRA], r: "印刷が終わったら completed を知らせ、外出先のアプリに「印刷しました」が出る。" },
            { id: "pr-ntp", l: "NTP", ly: "L7", r: "クラウドの証明書の有効期限を確かめるには、プリンターの時計が合っている必要がある。電源を入れると NTP で時刻を合わせる。" },
          ],
        },
        {
          id: "pr-exposure", l: "外から丸見えにしない", t: false, ly: "L4",
          d: "プリンターの 631・9100・515 番や管理画面をインターネットから届く状態にしないこと。届くと勝手に印刷されたり、設定や印刷の履歴を見られたり、弱点を突かれたりする。",
          s: [RFC(8011, "IPP/1.1 の意味とモデル"), CUPSBUG],
          r: "外から印刷したいときも、ポートを開けずにクラウド（プリンターから外へ張る接続）か VPN を使う。",
          rel: ["rt-pf"],
          c: [
            { id: "pr-portscan", l: "ポートスキャン", ly: "L4", r: "インターネットでは 9100 番や 631 番を探す走査が絶えない。開いていれば、プリンターだとすぐ見つかる。" },
            { id: "pr-admin", l: "管理画面", t: false, ly: "L7", v: "adminurl=https://printer-a1.local/", d: "プリンターの設定を Web ブラウザーで変える画面。DNS-SD の TXT の adminurl で場所を知らせる。", s: [EVE], r: "初期のパスワードのままにしない。LAN の中からだけ開けるようにする。" },
            { id: "pr-firmware", l: "ファームウェア", ly: "L7", r: "プリンターの中のソフト。IPP や mDNS の処理の弱点が見つかることがあるので、更新を当てる。" },
            { id: "pr-vpn", l: "VPN", ly: "L3", r: "外から家の LAN の機器を直接使いたいときは、ポートを開けずに VPN で入る。ただし mDNS はルーターを越えないので、プリンターは URI で指定する。" },
          ],
        },
      ],
    },
    /* ---------------- 外出先 ---------------- */
    {
      id: "bs", l: "基地局", full: "携帯電話の基地局", zone: "out", col: 0, row: 1, icon: "building-broadcast-tower", t: "基地局",
      r: "外出先のスマホと電波でやり取りし、携帯会社の網を通ってインターネットへつなぐ。",
      c: [
        { id: "bs-lte", l: "LTE の無線区間", t: false, ly: "L2", d: "スマホと基地局の間の携帯電話の電波の区間。Ethernet の MAC アドレスはなく、携帯会社の網の中をトンネルで運ばれてインターネットへ出る。", s: [{ label: "3GPP「LTE」", href: "https://www.3gpp.org/technologies/lte" }], r: "外出先のスマホのパケットは、ここから携帯会社の網を通ってインターネットへ出る。", rel: ["phone-lte"] },
        { id: "bs-cgn", l: "CGN", ly: "L4", ip: 4, v: "100.64.1.30 → 203.0.113.200", r: "IPv4 では、携帯会社の網の中の大きな NAT がスマホの送信元を共有のグローバル IP アドレスに書き換える。", c: [{ id: "bs-shared", l: "シェアードアドレス", ly: "L3", ip: 4, v: "100.64.0.0/10", r: "スマホがもらう 100.64.1.30 はこの範囲。家の LAN の 192.168 とぶつからない。" }] },
      ],
    },
    /* ---------------- 東京 ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（IX でつなぐ）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "沖縄から来たプロバイダや携帯会社の網と、クラウドの網をつなぐ。どの道で届けるかを BGP で決める。",
      c: [
        { id: "core-ix", l: "IX", t: false, ly: "L3", v: "大手町", d: "Internet eXchange。たくさんのプロバイダやクラウドの網が集まり、互いに直接つなぎ合う場所。", s: [{ label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" }], r: "那覇の家の光回線のプロバイダも携帯会社も、ここでクラウドの網とつながる。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "64 → 52 など", r: "ルーターを通るたびに1減る（IPv6 ではホップリミット）。那覇から東京まで何台も通る。" },
      ],
    },
    {
      id: "cloud", l: "クラウド印刷", full: "クラウド印刷サービス（東京のリージョン）", zone: "cloud", col: 0, row: 1, icon: "cloud", t: false,
      v4: "198.51.100.20", v6: "2001:db8:c::20",
      d: "プリンターのメーカーが運営する、インターネットの印刷の受付。利用者のアカウントとプリンターを結び付け、預かったジョブをプリンターが取りに来るまで保管する。",
      s: [INFRA],
      r: "外出先のスマホと家のプリンターの間を取り持つ。どちらもここへ内から外へつなぐので、家の中へ外から入る必要がない。",
      c: [
        { id: "cloud-api", l: "Web API", ly: "L7", v: "https://print.example.jp/", r: "スマホのアプリから、写真と印刷の設定を HTTPS で受け取る窓口。", rel: ["phone-https"] },
        { id: "cloud-oauth", l: "OAuth 2.0", ly: "L7", r: "アプリはログインのときにもらったアクセストークンを付けて頼む。クラウドはトークンで、利用者とその人のプリンターを確かめる。" },
        { id: "cloud-infra", l: "インフラストラクチャプリンター", t: false, ly: "L7", d: "INFRA で、クライアントからはふつうの IPP プリンターに見え、実際のジョブはプロキシ（本物のプリンター）が取りに来る、クラウドの側の論理的なプリンター。", s: [INFRA], r: "外出先からのジョブをいったん受け取り、家のプリンターが取りに来るまで預かる。" },
        { id: "cloud-spool", l: "ジョブの預かり", t: false, ly: "L7", d: "クラウド印刷サービスが、プリンターが取りに来るまでジョブと文書のデータを保管しておくこと。", s: [INFRA], r: "家のプリンターの電源が切れていても、ジョブは預けておける。次につないだときに印刷される。" },
        { id: "cloud-conv", l: "形式の変換", t: false, ly: "L7", d: "預かった文書を、プリンターが受け付ける形式（PWG Raster など）に変えること。プロキシが Fetch-Document で形式を頼めば、それに合わせる。", s: [INFRA], r: "スマホから届いた JPEG を、そのプリンターが印刷できる形式で渡す。" },
        { id: "cloud-user", l: "利用者とプリンターの結び付け", t: false, ly: "L7", d: "クラウド印刷サービスが、どの利用者のアカウントにどのプリンターが登録されているかを覚えておく表。", s: [INFRA], r: "トークンで分かった利用者から、どのプリンター宛てのジョブかを決める。ほかの家のプリンターには送らない。" },
        { id: "cloud-json", l: "JSON", ly: "L7", r: "アプリが送る印刷の設定（用紙・部数）や、受付の結果を書く形式の例。" },
        { id: "cloud-event", l: "job-fetchable の知らせ", t: false, ly: "L7", d: "INFRA で、取りに来てよいジョブができたことをプロキシに知らせる出来事。待たせていた Get-Notifications の答えとして返る。", s: [INFRA, RFC(3996, "IPP の ippget による通知")], r: "プリンターが待っていた問い合わせに、新しいジョブがあると答える。" },
        { id: "cloud-cert", l: "サーバ証明書", ly: "TLS", r: "print.example.jp の証明書。スマホもプリンターも、これを確かめてから写真やジョブをやり取りする。" },
        { id: "cloud-region", l: "リージョン", ly: "L7", v: "東京", r: "クラウドのサーバーは東京のリージョンにある。外出先からの印刷は那覇→東京→那覇と往復する。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["phone", "rt"], ["rt", "printer"], ["phone", "printer"],
    ["rt", "core"], ["core", "cloud"], ["phone", "bs"], ["bs", "core"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "プリンターを家の Wi-Fi（WPA3）につなぐ。DHCP で 192.168.1.40 とデフォルトゲートウェイ 192.168.1.1 をもらう。", path: ["printer", "rt", "printer"], on: ["pr-addr", "pr-dhcpc", "rt-ap", "rt-ssid", "rt-wpa3", "rt-dhcpd"] },
    { ip: 6, t: "プリンターを家の Wi-Fi（WPA3）につなぐ。リンクローカル fe80::40 を作り、RA のプレフィックスから 2001:db8:1::40 も作る。", path: ["printer", "rt", "printer"], on: ["pr-addr", "pr-lla", "pr-slaac", "rt-ap", "rt-ssid", "rt-wpa3", "rt-ra"] },
    { t: "プリンターが mDNS で、名前 printer-a1.local を使ってよいかを確かめる（プロービング）。誰も答えないので自分の名前にする。", path: ["printer", "rt"], on: ["pr-responder", "pr-hostname", "pr-probe", "phone-local", "rt-mcastfwd"] },
    { t: "プリンターが自分のサービスをアナウンスする。_ipp._tcp・_ipps._tcp と _print のサブタイプ、LPD の名前取りの _printer._tcp（ポート 0）、能力を書いた TXT。", path: ["printer", "rt", "phone"], on: ["pr-announce", "pr-svc", "pr-txtkeys", "pr-flagship", "pr-loc", "pr-air", "rt-mcastfwd"] },
    { ip: 4, t: "スマホも同じ SSID につなぎ、DHCP で 192.168.1.30 をもらう。", path: ["phone", "rt", "phone"], on: ["phone-addr", "phone-dhcp", "phone-gw", "rt-ssid", "rt-dhcpd"] },
    { ip: 6, t: "スマホも同じ SSID につなぎ、RA から 2001:db8:1::30 を作る。", path: ["phone", "rt", "phone"], on: ["phone-addr", "phone-slaac", "phone-gw", "rt-ssid", "rt-ra"] },
    { t: "写真アプリで「印刷」を押す。OS の印刷機能が mDNS で _print._sub._ipps._tcp.local の PTR を問い合わせる。宛先はマルチキャストで、LAN の全員に届く。", path: ["phone", "rt", "printer"], pk: [
      { seg: ["phone", "printer"], dmac: ["01:00:5E:00:00:FB", "33:33:00:00:00:FB"], smac: "00:00:5E:00:53:30", sip: ["192.168.1.30", "fe80::30"], dip: ["224.0.0.251", "ff02::fb"], ttl: "255", sport: "5353", dport: "5353", "問い合わせ": "PTR _print._sub._ipps._tcp.local", note: "アクセスポイントは L2 の中継なので何も書き換えない。宛先 MAC はマルチキャストの IP アドレスから決まる。mDNS は TTL 255 で送る。" },
    ], on: ["phone-print", "phone-mdns", "phone-dnssd", "phone-browse", "phone-sub", "phone-mcast", "phone-udp", "phone-qu", "phone-known", "rt-mcastfwd"] },
    { t: "プリンターが答える。PTR でインスタンス名 Home Printer、SRV で printer-a1.local:631、TXT で能力、A・AAAA でアドレスをまとめて返す。", path: ["printer", "rt", "phone"], on: ["pr-responder", "pr-svc", "phone-instance", "phone-srv", "phone-txt", "phone-arec", "phone-aaaa", "pr-txtkeys", "pr-recttl", "phone-mcache"] },
    { t: "スマホは TXT の Color=T・pdl・TLS=1.3 を見て、プリンターを一覧に出す。機種ごとのドライバーは入れない。Android は Mopria、iPhone は AirPrint の仕組みで同じことをする。", path: ["phone"], on: ["phone-txt", "pr-uuid", "phone-driverless", "phone-devdrv", "phone-mopria", "phone-airprint"] },
    { t: "スマホがプリンターの TCP 631 番に接続し、TLS を張る（ipps）。プリンターは自己署名証明書を出し、スマホは初めて見た証明書として覚える。", path: ["phone", "rt", "printer"], pk: [
      { seg: ["phone", "printer"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: ["192.168.1.30", "2001:db8:1::30"], dip: ["192.168.1.40", "2001:db8:1::40"], ttl: "64", sport: "50500", dport: "631", note: "同じ LAN の中なのでルーターを越えない。MAC も TTL も変わらずプリンターに届く。" },
    ], on: ["phone-tcp", "phone-eph", "phone-tls", "pr-631", "pr-ipps", "pr-selfcert"] },
    { t: "Get-Printer-Attributes（操作 0x000B）を HTTP の POST /ipp/print で送る。Content-Type は application/ipp、リクエスト ID は 1。", path: ["phone", "rt", "printer"], on: ["phone-ipp", "phone-uri", "phone-gpa", "phone-ippmsg", "phone-ippver", "phone-reqid", "phone-post", "phone-ctype", "pr-ipp"] },
    { t: "プリンターが属性を返す。対応する形式（PWG Raster・JPEG・PDF）、入っている用紙、解像度、printer-state は idle、理由は none。状態コードは successful-ok。", path: ["printer", "rt", "phone"], on: ["pr-attrs", "pr-docfmt", "pr-media", "pr-dpi", "pr-state", "pr-reasons", "phone-ippstatus"] },
    { t: "画面で L 判・1部を選ぶ。写真はそのまま JPEG で送ることにし、Validate-Job でこの組み合わせを受け付けるか確かめる。", path: ["phone", "rt", "printer", "rt", "phone"], on: ["phone-format", "phone-jpeg", "phone-raster", "phone-pdf", "phone-validate", "phone-jobattr"] },
    { t: "Create-Job で job-id をもらい、Send-Document で JPEG を送る。プリンターはスプールして印刷を始め、ジョブは pending から processing になる。", path: ["phone", "rt", "printer"], on: ["phone-createjob", "phone-jobid", "phone-chunked", "phone-format", "pr-spool", "pr-jobstate", "phone-cancel"] },
    { t: "スマホは Get-Job-Attributes でジョブの状態を聞く。completed になり、画面に「印刷しました」と出る。", path: ["phone", "rt", "printer", "rt", "phone"], on: ["phone-getjob", "pr-jobstate", "phone-ippstatus"] },
    { t: "管理アプリが SNMP でインクの残りを読む（UDP 161）。プリンター MIB の prtMarkerSuppliesLevel を OID で指定する。SNMPv3 なら合言葉が平文で流れない。", path: ["phone", "rt", "printer", "rt", "phone"], pk: [
      { seg: ["phone", "printer"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:30", sip: ["192.168.1.30", "2001:db8:1::30"], dip: ["192.168.1.40", "2001:db8:1::40"], ttl: "64", sport: "50600", dport: "161", "SNMP": "GetRequest 1.3.6.1.2.1.43.11.1.1.9" },
      { seg: ["printer", "phone"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:40", sip: ["192.168.1.40", "2001:db8:1::40"], dip: ["192.168.1.30", "2001:db8:1::30"], ttl: "64", sport: "161", dport: "50600", "SNMP": "Response シアン 15／100", note: "答えは送信元と宛先を入れ替えて返る。IPP の printer-state-reasons でも marker-supply-low として分かる。" },
    ], on: ["phone-snmpmgr", "pr-snmp", "pr-mib", "pr-printmib", "pr-oid", "pr-supplies", "pr-snmpv3", "pr-community", "pr-reasons"] },
    { t: "Wi-Fi のルーターがない実家などでは、プリンターが Wi-Fi Direct のグループオーナーになり、DIRECT-ab-Printer の SSID を出す。スマホが直接つなぎ、同じく mDNS で見つけて IPP で送る。", path: ["phone", "printer", "phone"], on: ["phone-p2p", "phone-p2pssid", "pr-p2p", "phone-mdns", "phone-ipp"] },
    { t: "昔からの LPR（TCP 515）や RAW（TCP 9100）は、ドライバーが作ったデータを流し込むだけ。能力も状態も聞けず、暗号化もない。IPP はその両方を1つのプロトコルでこなす。", path: ["printer"], on: ["pr-legacy", "pr-lpr", "pr-raw", "phone-devdrv", "pr-ipp", "pr-ippusb"] },
    { t: "外からの印刷に備え、プリンターが NTP で時刻を合わせ、東京のクラウドへ HTTPS でつないで自分を出力装置として登録する。ルーターの NAPT で送信元が 203.0.113.5:61700 になる。", ip: 4, path: ["printer", "rt", "core", "cloud"], pk: [
      { seg: ["printer", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:40", sip: "192.168.1.40", dip: "198.51.100.20", ttl: "64", sport: "50700", dport: "443" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.20", ttl: "63", sport: "61700", dport: "443", note: "NAPT で送信元の IP とポートが家のグローバルアドレスに書き換わる。MAC はルーターを越えるたびに付け替える。" },
      { seg: ["core", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.20", ttl: "52", sport: "61700", dport: "443", note: "那覇から東京まで、途中のルーターの数だけ TTL が減る。" },
    ], on: ["pr-infra", "pr-register", "pr-ntp", "rt-napt", "core-ix", "core-ttl", "cloud-infra", "cloud-cert"] },
    { t: "外からの印刷に備え、プリンターが NTP で時刻を合わせ、東京のクラウドへ HTTPS でつないで自分を出力装置として登録する。IPv6 では NAPT がなく、送信元 2001:db8:1::40 のまま出る。", ip: 6, path: ["printer", "rt", "core", "cloud"], pk: [
      { seg: ["printer", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:40", sip: "2001:db8:1::40", dip: "2001:db8:c::20", ttl: "64", sport: "50700", dport: "443" },
      { seg: ["rt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::40", dip: "2001:db8:c::20", ttl: "63", sport: "50700", dport: "443", note: "IPv6 では書き換えなし。ルーターはこの接続を覚え、戻りだけを通す（ステートフルインスペクション）。" },
      { seg: ["core", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "2001:db8:1::40", dip: "2001:db8:c::20", ttl: "52", sport: "50700", dport: "443" },
    ], on: ["pr-infra", "pr-register", "pr-ntp", "rt-spi", "core-ix", "core-ttl", "cloud-infra", "cloud-cert"] },
    { t: "プリンターは Get-Notifications（notify-wait）で「新しいジョブはありますか」と聞き、クラウドは出来事が起きるまで答えを待たせる。答えが返れば、また聞き直す。", path: ["printer", "rt", "core", "cloud"], on: ["pr-getnotif", "pr-polling", "cloud-event", "cloud-infra"] },
    { ip: 4, t: "外出先でクラウド印刷のアプリから写真を送る。LTE でクラウドの Web API へ HTTPS、アクセストークン付き。携帯会社の CGN で送信元が書き換わる。", path: ["phone", "bs", "core", "cloud"], pk: [
      { seg: ["phone", "bs"], sip: "100.64.1.30", dip: "198.51.100.20", ttl: "64", sport: "50800", dport: "443", note: "携帯の電波の区間なので Ethernet の MAC はない。スマホのアドレスは CGN の内側の共有アドレス。" },
      { seg: ["bs", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:70", sip: "203.0.113.200", dip: "198.51.100.20", ttl: "62", sport: "40800", dport: "443", note: "CGN で送信元が携帯会社の共有のグローバルアドレスとポートに書き換わる。" },
      { seg: ["core", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:21", sip: "203.0.113.200", dip: "198.51.100.20", ttl: "52", sport: "40800", dport: "443" },
    ], on: ["phone-cloudapp", "phone-https", "phone-token", "phone-lte", "bs-lte", "bs-cgn", "bs-shared", "cloud-api", "cloud-oauth", "cloud-json"] },
    { ip: 6, t: "外出先でクラウド印刷のアプリから写真を送る。LTE でクラウドの Web API へ HTTPS、アクセストークン付き。IPv6 は書き換えなしで届く。", path: ["phone", "bs", "core", "cloud"], on: ["phone-cloudapp", "phone-https", "phone-token", "phone-lte", "bs-lte", "cloud-api", "cloud-oauth", "cloud-json"] },
    { t: "クラウドがジョブを預かり、待たせていた Get-Notifications に job-fetchable を返す。答えはプリンターが張った接続の戻りの向きで届く。", path: ["cloud", "core", "rt", "printer"], pk: [
      { seg: ["cloud", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:60", sip: ["198.51.100.20", "2001:db8:c::20"], dip: ["203.0.113.5", "2001:db8:1::40"], ttl: "64", sport: "443", dport: ["61700", "50700"] },
      { seg: ["rt", "printer"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:01", sip: ["198.51.100.20", "2001:db8:c::20"], dip: ["192.168.1.40", "2001:db8:1::40"], ttl: "52", sport: "443", dport: "50700", note: "IPv4 ではルーターが NAPT の変換表を見て宛先をプリンターに戻す。IPv6 ではステートフルインスペクションが戻りとして通す。" },
    ], on: ["cloud-user", "cloud-spool", "cloud-event", "cloud-infra", "pr-getnotif", "rt-napt", "rt-spi"] },
    { t: "プリンターが Fetch-Job で属性を受け取り、Acknowledge-Job で引き受け、Fetch-Document で写真を自分の印刷できる形式で受け取る。", path: ["printer", "rt", "core", "cloud", "core", "rt", "printer"], on: ["pr-fetchjob", "pr-fetchdoc", "cloud-conv", "cloud-spool"] },
    { t: "印刷が終わると Update-Job-Status で completed を知らせる。クラウドからアプリへ知らせが届き、「家のプリンターで印刷しました」と出る。", path: ["printer", "rt", "core", "cloud", "core", "bs", "phone"], on: ["pr-updstatus", "pr-jobstate", "cloud-api", "cloud-region"] },
    { t: "外からは、プリンターがつないだ接続だけで届く。ルーターで 631 番や 9100 番をポートフォワーディングして公開すると、ポートスキャンで見つかり、誰でも印刷や設定ができてしまう。", path: ["rt", "printer"], on: ["rt-pf", "rt-fw", "pr-exposure", "pr-portscan", "pr-raw", "pr-admin", "pr-firmware", "pr-vpn"] },
  ],
  faults: [
    {
      id: "ap-isolation", l: "プライバシーセパレータでプリンターが見えない",
      after: 6,
      at: "rt",
      steps: [
        { t: "スマホは来客用の SSID につないでいた。この SSID はプライバシーセパレータが有効で、端末どうしの通信を止める。", path: ["phone", "rt"], on: ["rt-guest", "rt-ssid", "rt-sep"] },
        { t: "mDNS の問い合わせ（224.0.0.251・ff02::fb）がアクセスポイントで止まり、プリンターに届かない。プリンターのアナウンスもスマホに来ない。", path: ["phone", "rt"], on: ["phone-mdns", "phone-mcast", "rt-mcastfwd", "rt-sep"] },
        { t: "何秒待っても答えがなく、印刷の画面に「プリンターが見つかりません」と出る。IP アドレスを直接入れても TCP 631 に届かない。", path: ["phone"], on: ["phone-print", "phone-dnssd"] },
      ],
      check: "スマホとプリンターが同じ SSID・同じセグメントか（来客用 SSID でないか）を見る。ルーターのプライバシーセパレータとマルチキャストの設定を確かめ、PC で dns-sd -B _ipp._tcp（Linux は avahi-browse -rt _ipp._tcp）を実行して広告が見えるか比べる。",
    },
    {
      id: "media-empty", l: "用紙切れでジョブが止まる",
      after: 13,
      at: "printer",
      steps: [
        { t: "Send-Document の写真は受け付けられ、ジョブは processing になる。ところがトレイの L 判が切れていた。", path: ["phone", "rt", "printer"], on: ["phone-createjob", "pr-spool", "pr-jobstate", "pr-media"] },
        { t: "プリンターは printer-state を stopped にし、printer-state-reasons に media-empty-error を入れる。ジョブは processing-stopped（6）で止まり、SNMP でも noPaper のビットが立つ。", path: ["printer"], on: ["pr-state", "pr-reasons", "pr-jobstate", "pr-hrerr", "pr-trap"] },
        { t: "スマホの Get-Job-Attributes の答えに理由が入り、画面に「用紙がありません。用紙を補給してください」と出る。用紙を入れればジョブは続きから印刷される。", path: ["phone", "rt", "printer", "rt", "phone"], on: ["phone-getjob", "phone-ippstatus", "pr-reasons"] },
      ],
      check: "ipptool -tv ipps://printer-a1.local/ipp/print get-printer-attributes.test で printer-state と printer-state-reasons を見る。SNMP なら hrPrinterDetectedErrorState のビットや prtInput の残量を読む。",
    },
    {
      id: "clock-skew", l: "プリンターの時計がずれてクラウドにつながらない",
      after: 18,
      at: "printer",
      steps: [
        { t: "停電のあと、プリンターの時計が初期値の 2000年1月1日に戻った。NTP の問い合わせもまだ答えを得ていない。", path: ["printer"], on: ["pr-ntp", "pr-infra"] },
        { t: "クラウドへ HTTPS をつなぐと、サーバー証明書の有効期間の始まりが「まだ先」に見え、検証に失敗する。TLS を打ち切り、出力装置の登録も Get-Notifications もできない。", path: ["printer", "rt", "core", "cloud"], on: ["cloud-cert", "pr-register", "pr-getnotif"] },
        { t: "外出先から送った写真はクラウドに預けられるが、プリンターが取りに来ない。アプリには「プリンターがオフラインです」と出て、家の中からの印刷だけはできる。", path: ["phone", "bs", "core", "cloud"], on: ["phone-cloudapp", "cloud-spool", "cloud-infra"] },
      ],
      check: "プリンターの管理画面で日時・NTP サーバー・クラウド接続の状態とエラーを見る。家の中の印刷（IPP）は通るので、問題はクラウドへの接続の側だと切り分けられる。",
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
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。mDNS は 255 で送る。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "スマホの 192.168.1.30。"], ["宛先IPアドレス", 32, "プリンターの 192.168.1.40（mDNS では 224.0.0.251）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。mDNS は 255 で送る。"],
        ["送信元IPアドレス", 128, "スマホの 2001:db8:1::30（mDNS では fe80::30）。"], ["宛先IPアドレス", 128, "プリンターの 2001:db8:1::40（mDNS では ff02::fb）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "スマホが選んだ番号（例 50500）。"], ["宛先ポート", 16, "IPP・ipps は 631、クラウドへの HTTPS は 443。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。大きな写真を送るときに効く。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "mDNS は 5353。SNMP の問い合わせは OS が選んだ番号。"], ["宛先ポート", 16, "mDNS は 5353、SNMP は 161。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    mdns: {
      title: "mDNS（DNS）のメッセージのヘッダー", src: [RFC(1035, "DNS の仕組み"), RFC(6762, "マルチキャスト DNS")],
      fields: [
        ["ID", 16, "問い合わせの番号。mDNS のマルチキャストではふつう 0。"], ["QR", 1, "0 が問い合わせ、1 が応答。"],
        ["Opcode", 4, "0（ふつうの問い合わせ）。"], ["AA", 1, "mDNS の応答では 1（持ち主自身が答えている）。"],
        ["TC", 1, "続きの答えがある印。"], ["RD・RA・Z・AD・CD", 5, "mDNS では使わず 0。"],
        ["RCODE", 4, "応答の結果。mDNS では 0。"], ["質問の数", 16, "Question 欄の数。"],
        ["回答の数", 16, "Answer 欄の数。PTR・SRV・TXT・A・AAAA をまとめて返す。"], ["権威の数", 16, "Authority 欄の数。プロービングで使う。"],
        ["追加の数", 16, "Additional 欄の数。SRV や A・AAAA を先回りして入れる。"], ["質問・回答", 0, "名前・種類（PTR 12・SRV 33・TXT 16 など）・クラスと値。クラスの最上位ビットはユニキャストで答えてほしい印（QU）。"],
      ],
    },
    ipp: {
      title: "IPP のメッセージ（HTTP の POST の中身）", src: [RFC(8010, "IPP/1.1 の符号化と運び方")],
      fields: [
        ["版（version-number）", 16, "上位8ビットが主版、下位8ビットが副版。IPP/2.0 なら 0x0200。"],
        ["操作 ID／状態コード", 16, "要求では操作（Get-Printer-Attributes は 0x000B、Create-Job は 0x0005）。応答では状態コード（成功は 0x0000）。"],
        ["リクエスト ID", 32, "要求ごとの番号。応答にも同じ値が入る。"],
        ["グループの区切り", 8, "属性のグループの始まり。操作の属性は 0x01、ジョブは 0x02、プリンターは 0x04。"],
        ["値の種類（value-tag）", 8, "続く値の型。文字列・整数・列挙・キーワードなど。"],
        ["名前の長さ", 16, "属性の名前のバイト数。"], ["名前", 0, "例 requested-attributes・document-format。"],
        ["値の長さ", 16, "値のバイト数。"], ["値", 0, "例 image/jpeg。属性の数だけ「値の種類〜値」がくり返す。"],
        ["属性の終わり", 8, "0x03（end-of-attributes-tag）。"],
        ["データ", 0, "Send-Document や Print-Job のときの文書（JPEG・PWG Raster など）。"],
      ],
    },
  },
};
