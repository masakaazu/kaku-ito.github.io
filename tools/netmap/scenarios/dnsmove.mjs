/*
  シナリオ：那覇の会社が、example.jp の権威 DNS サーバーを古いサーバーからクラウドの DNS へ引っ越す

  書き方（build.mjs が common/netmap/dnsmove.json に変える）
    id   … 全体で重ならない名前
    l    … 全体図に出す短い名前
    full … 用語パネルの見出し（省くと l）
    t    … 用語集で引く名前（省くと l、false なら引かない）
    tc   … 用語集を引く資格を絞る（同じ名前で意味の違う語のとき）
    ly   … OSI の層の印：L2・L3・L4・TLS・L7
    r    … この通信での役割（用語パネルの「この通信では」）
    d    … 用語集にない語の意味（書くときは s に出典）
    v / v4 / v6 … 例の値（IPv4 と IPv6 で違うときは v4・v6）
    ip   … 4 か 6 なら、そのときだけ出す
    rel  … 関係する語の id
    c    … 一段細かい語（段が1つ下がる）
    hdr  … 段5のヘッダー図（fields: [名前, ビット数, 説明]）

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp・example.net・example.com に準じた名前）を使う。
  .jp の DNS サーバー（a.dns.jp）の名前は本物だが、アドレスは文書用の範囲の仮の値にしてある。
  会社・クラウドの DNS の事業者・指定事業者・東京の利用者は仮の例。
  引っ越しの順番は JPRS トピックス＆コラム No.019「DNSサーバーの引っ越し」（新しいデータで並行運用してから委任を替え、
  TTL の間待ってから古いサーバーを止める）に、DNSSEC の鍵の引っ越しは RFC 6781 4.3.5 に従う。
  既存の web・doh（名前を引く側と DNSSEC の検証）・publish（ドメイン名の登録）・mail・dmarc・gslb と重ならないよう、
  権威 DNS の運用（ゾーン・SOA・ゾーン転送・委任・TTL・鍵の引っ越し）を主役にする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const JG = (id, name) => ({ label: `JPRS 用語辞典「${name}」`, href: `https://jprs.jp/glossary/index.php?ID=${id}` });
const JPRS_MOVE = { label: "JPRS トピックス＆コラム No.019「DNSサーバーの引っ越し ～トラブル発生を未然に防ぐ手順とポイント～」", href: "https://jprs.jp/related-info/guide/019.pdf" };
const JPRS_DNSSEC = { label: "JPRS トピックス＆コラム No.015「DNSSECの円滑導入と安定運用の実現のために」", href: "https://jprs.jp/related-info/guide/015.pdf" };
const JPRS_DSTTL = { label: "JPRS 米谷嘉朗「DS TTL shortening experience」（ICANN 48、2013年。.jp の DS の TTL を 86400 秒から 7200 秒へ）", href: "https://archive.icann.org/meetings/buenosaires2013/en/schedule/wed-dnssec/presentation-ds-ttl-20nov13-en.pdf" };
const JPCERT_OR = { label: "JPCERT/CC「DNS の再帰的な問い合わせを使った DDoS 攻撃に関する注意喚起」（JPCERT-AT-2013-0022）", href: "https://www.jpcert.or.jp/at/2013/at130022.html" };
const MFEED = { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" };
const BIND = { label: "ISC BIND 9 Administrator Reference Manual（dig・ゾーン転送・TSIG の設定）", href: "https://bind9.readthedocs.io/en/latest/" };

export default {
  id: "dnsmove",
  order: 97,
  title: "権威 DNS をクラウドへ引っ越し、Web とメールを止めずに切り替える",
  lead: "那覇の会社が、自社ドメイン example.jp の権威 DNS サーバーを社内の古いサーバーから東京のクラウドの DNS へ移す。TTL を前もって短くし、ゾーン転送で新旧を同じ中身にそろえ、指定事業者を通して .jp の委任（NS）を替え、キャッシュが消えるのを待ってから古いサーバーを止め、DNSSEC の鍵も引っ越すまで。東京の利用者のフルサービスリゾルバーが名前を引いて Web に届く流れも追う。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "ndmz", label: "那覇の会社（DMZ）", place: "naha", line: 0 },
    { id: "noffice", label: "那覇の会社（社内LAN）", place: "naha", line: 1 },
    { id: "tnet", label: "インターネット（東京の IX）", place: "tokyo", line: 0 },
    { id: "tcloud", label: "クラウドの DNS（東京のリージョン）", place: "tokyo", line: 0 },
    { id: "tjprs", label: "JPRS（.jp の DNS）", place: "tokyo", line: 0 },
    { id: "treg", label: "指定事業者（レジストラ）", place: "tokyo", line: 1 },
    { id: "tuser", label: "東京の利用者の会社", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（引っ越す会社と古いサーバーは那覇、クラウドの DNS・.jp の DNS・指定事業者・利用者は東京・大手町あたり）。
     .jp の DNS サーバーは国内外にいくつもあるので、東京の1台に答えてもらう形にする */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "引っ越す会社と古い権威 DNS", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "IX・クラウドの DNS・.jp・利用者", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 機器のつながりのうち、那覇と東京をまたぐもの（この道を通って描く）
    via: [["fw", "ix"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      MFEED,
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(1034, "DNS の考え方"), RFC(1035, "DNS の仕組み"), RFC(1982, "シリアル番号の比べ方"), RFC(1995, "IXFR"), RFC(1996, "NOTIFY"),
    RFC(2181, "DNS の仕様の明確化"), RFC(2182, "セカンダリ DNS サーバーの選び方と運用"), RFC(2308, "ネガティブキャッシュ"), RFC(3596, "AAAA レコード"), RFC(5936, "AXFR"), RFC(8945, "TSIG"),
    RFC(4033, "DNSSEC の考え方"), RFC(4034, "DNSSEC のレコード"), RFC(4035, "DNSSEC のプロトコルの変更"), RFC(6781, "DNSSEC の運用"), RFC(9364, "DNSSEC（BCP 237）"),
    RFC(8499, "DNS の用語（2024年に RFC 9499 へ改訂）"), RFC(9499, "DNS の用語"), RFC(5358, "再帰サーバーを反射攻撃に使わせない"), RFC(7208, "SPF"), RFC(6376, "DKIM"), RFC(8659, "CAA"), RFC(6891, "EDNS(0)"),
    RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"),
    JPRS_MOVE, JPRS_DNSSEC, JPRS_DSTTL, JPCERT_OR, BIND,
  ],
  devices: [
    /* ---------------- 那覇の会社（社内LAN） ---------------- */
    {
      id: "admin", l: "運用担当のPC", full: "運用担当の PC（那覇の会社の情報システム係）", zone: "noffice", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "192.168.10.20", v6: "2001:db8:a:10::20",
      d: "会社のネットワークやサーバーを管理する担当者が使うパソコン。ゾーンファイルの編集・dig での確認・指定事業者の管理画面の操作をここから行う。",
      s: [JPRS_MOVE],
      r: "引っ越しの作業をする場所。計画を立て、ゾーンを書き換え、新旧の答えを dig で見比べ、指定事業者に NS の変更を申し込む。",
      c: [
        {
          id: "adm-dig", l: "dig", ly: "L7",
          r: "引っ越しの確かめの道具。聞く先・再帰の有無・たどり方を変えて、どのサーバーが何を答えているかを見る。",
          c: [
            { id: "dig-at", l: "@サーバー", full: "@サーバー（聞く先を決める）", t: false, ly: "L7", v: "dig @ns1.example.net www.example.jp", d: "dig で、問い合わせを送る DNS サーバーを名前かアドレスで決める書き方。書かなければ OS に設定されたリゾルバーに聞く。", s: [BIND], r: "キャッシュを通さず、新旧の権威 DNS に直接聞いて答えを見比べる。" },
            { id: "dig-norec", l: "+norecurse", t: false, ly: "L7", v: "dig +norecurse @ns1.example.net example.jp SOA", d: "dig で RD ビットを 0 にして問い合わせるオプション。サーバーは自分の持つデータだけで答える（再帰しない）。", s: [BIND, RFC(1035, "DNS の仕組み")], r: "権威 DNS が自分のゾーンとして答えているか（AA が立つか）を確かめる。" },
            { id: "dig-trace", l: "+trace", t: false, ly: "L7", v: "dig +trace www.example.jp", d: "dig がルートから順に反復問い合わせをして、紹介（NS）をたどる様子を全部表示するオプション。キャッシュの影響を受けない。", s: [BIND], r: "委任を替えたあと、.jp がもう新しい NS を返しているかを、キャッシュに関係なく確かめる。" },
            { id: "dig-aa", l: "AA ビット", ly: "L7", v: "flags: qr aa", r: "答えに aa が付けば、そのサーバーがゾーンを持つ本人として答えている。付かなければキャッシュや紹介の答え。", c: [{ id: "hdr-dns", hdr: "dns" }] },
            { id: "dig-cd", l: "+cd", t: false, ly: "L7", v: "dig +cd www.example.jp", d: "dig で CD ビットを 1 にし、リゾルバーに DNSSEC の検証をしないで答えてもらうオプション。", s: [BIND, RFC(4035, "DNSSEC のプロトコルの変更")], r: "+cd なしで SERVFAIL、+cd ありで答えが返れば、原因は DNSSEC の食い違いだと切り分けられる。" },
            { id: "dig-short", l: "+short", t: false, ly: "L7", v: "dig +short @ns1.example.net www.example.jp", d: "dig で答えの値だけを短く表示するオプション。", s: [BIND], r: "新旧のサーバーに同じ名前を次々に聞き、値が同じかを手早く見比べる。" },
            { id: "dig-axfr", l: "AXFR の試し", t: false, ly: "L7", v: "dig @ns1.example.jp example.jp AXFR", d: "dig でゾーン転送を求め、ゾーンの全レコードが返るか、断られるかを見る使い方。", s: [BIND, RFC(5936, "AXFR")], r: "鍵なしでは「Transfer failed」になる（だれにでもゾーンを渡していない）ことを確かめる。" },
          ],
        },
        { id: "adm-nslookup", l: "nslookup", ly: "L7", r: "Windows でも使える確かめの道具。「権威のない回答（Non-authoritative answer）」はキャッシュの答えだと分かる。" },
        {
          id: "adm-zonefile", l: "ゾーンファイル", t: false, ly: "L7",
          d: "ゾーンの情報を、リソースレコードを1行ずつ並べたテキストで書いたファイル。権威 DNS サーバーはこれを読み込んで答える。",
          s: [JG("0183", "ゾーンファイル"), RFC(1035, "DNS の仕組み")],
          r: "古いサーバーの example.jp のゾーンファイルを書き換えて、TTL を短くし、NS を新しいサーバーに向ける。",
          c: [
            { id: "zf-ttl", l: "$TTL", t: false, ly: "L7", v: "$TTL 86400 → $TTL 300", d: "ゾーンファイルで、TTL を書かなかったレコードに使う既定の TTL を決める指示。", s: [RFC(2308, "ネガティブキャッシュ")], r: "引っ越しの前に 1日から 5分に短くし、古い答えが残る時間を減らす。", rel: ["res-ttl"] },
            { id: "zf-serial", l: "シリアルの付け方", full: "シリアル番号の付け方（年月日＋通し番号）", t: false, ly: "L7", v: "2026121501 → 2026122001", d: "SOA のシリアル番号を「年月日＋その日の通し番号2桁」で付ける慣習。書き換えるたびに必ず大きくする。", s: [JG("0194", "SOAリソースレコード"), RFC(1982, "シリアル番号の比べ方")], r: "上げ忘れるとセカンダリは変化に気づかず、古い中身のまま答え続ける。", rel: ["soa-serial"] },
          ],
        },
        { id: "adm-ssh", l: "SSH", ly: "L7", v: "TCP 22", r: "古いサーバーに SSH でログインしてゾーンファイルを書き換え、再読み込みする。" },
        { id: "adm-change", l: "変更管理", ly: "L7", r: "TTL を下げる日・NS を替える日・古いサーバーを止める日を変更の申請として記録し、影響と戻し方を承認してもらう。" },
        { id: "adm-rehearsal", l: "移行リハーサル", t: "移行リハーサル", ly: "L7", r: "本番の前に、クラウドへのゾーン転送と dig での確かめを試し、何分かかるか・戻す手順も確かめておく。" },
        { id: "adm-rollback", l: "切り戻し", t: false, ly: "L7", d: "移行がうまくいかないとき、元の状態に戻すこと。戻す手順と、戻せる期限を前もって決めておく。", s: [JPRS_MOVE], r: "古いサーバーを並行して動かしている間なら、NS を元に戻せば切り戻せる。TTL を短くしてあるので戻りも速い。" },
      ],
    },

    /* ---------------- 那覇の会社（DMZ） ---------------- */
    {
      id: "fw", l: "FW", full: "那覇の会社の境界ファイアウォール（ルーターを兼ねる）", zone: "ndmz", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      v4: "203.0.113.1", v6: "2001:db8:a::1",
      r: "会社の出入口。DMZ の DNS・Web・メールへの通信と、社内からインターネットへの通信を、ルールで通したり止めたりする。",
      c: [
        { id: "fw-port53", l: "DNS のポート", full: "DNS のポート（UDP 53 と TCP 53）", t: "DNS とポート 53", ly: "L4", v: "UDP 53・TCP 53", r: "ふつうの問い合わせは UDP 53。ゾーン転送と大きい答えは TCP 53 なので、両方通す。" },
        { id: "fw-acl", l: "ACL", tc: ["ccna"], ly: "L4", v: "TCP 53 は 198.51.100.53・198.51.100.153 からだけ許可", r: "ゾーン転送の TCP 53 は、クラウドの DNS のアドレスからだけ通す。" },
        { id: "fw-dmz", l: "DMZ", ly: "L3", v: "203.0.113.0/26", r: "外から見せる DNS・Web・メールを置く区画。社内 LAN とは分けてある。" },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "内から出た問い合わせへの答えは、状態表を見て自動で通す。外から始まる通信はルールにあるものだけ。" },
        { id: "fw-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.10.20 → 203.0.113.1", r: "運用担当の PC が外へ出るとき、送信元を会社のグローバルアドレスに置き換える。" },
      ],
    },
    {
      id: "olddns", l: "古い権威DNS", full: "古い権威 DNS サーバー（ns1.example.jp、社内に置いた1台）", zone: "ndmz", col: 1, row: 0, icon: "address-book", t: "権威DNSサーバ",
      v4: "203.0.113.53", v6: "2001:db8:a::53",
      r: "これまで example.jp の答えを一人で返してきたサーバー。引っ越しの間はプライマリとしてクラウドにゾーンを渡し、最後に止める。",
      c: [
        {
          id: "old-zone", l: "ゾーン", full: "ゾーン（example.jp）", ly: "L7",
          r: ".jp から任された example.jp の範囲。新旧のサーバーで、このレコードを全部同じにしておく。",
          c: [
            {
              id: "old-soa", l: "SOA レコード", ly: "L7", v: "example.jp. 300 IN SOA ns1.example.jp. hostmaster.example.jp. 2026122001 3600 900 1209600 300",
              r: "ゾーンの管理の値。セカンダリはこの値に従って、いつ確かめ、いつまで答えてよいかを決める。",
              c: [
                { id: "soa-serial", l: "SERIAL", full: "SERIAL（シリアル番号）", t: false, ly: "L7", v: "2026122001", d: "ゾーンの版の番号（32ビット）。セカンダリはプライマリの値が自分より大きいときだけ転送する。大小は RFC 1982 の比べ方で決める。", s: [RFC(1035, "DNS の仕組み"), RFC(1982, "シリアル番号の比べ方"), JG("0194", "SOAリソースレコード")], r: "書き換えたら上げる。クラウドはこの番号を見て、新しい版を取りに来る。" },
                { id: "soa-refresh", l: "REFRESH", t: false, ly: "L7", v: "3600秒（1時間）", d: "セカンダリが、プライマリの SOA を見に行って更新を確かめる間隔。", s: [RFC(1035, "DNS の仕組み"), JG("0194", "SOAリソースレコード")], r: "NOTIFY が届かなくても、1時間ごとにクラウドが確かめに来る。" },
                { id: "soa-retry", l: "RETRY", t: false, ly: "L7", v: "900秒（15分）", d: "REFRESH の確かめに失敗したとき、次に試すまでの間隔。", s: [RFC(1035, "DNS の仕組み"), JG("0194", "SOAリソースレコード")], r: "古いサーバーに届かなかったら、15分ごとにやり直す。" },
                { id: "soa-expire", l: "EXPIRE", t: false, ly: "L7", v: "1209600秒（14日）", d: "プライマリから更新できない状態がこの時間続いたら、セカンダリはそのゾーンに答えるのをやめる。", s: [RFC(1035, "DNS の仕組み"), JG("0194", "SOAリソースレコード")], r: "古いサーバーを止めたあとクラウドをプライマリにし忘れると、14日後にクラウドも答えなくなる。" },
                { id: "soa-minimum", l: "MINIMUM", full: "MINIMUM（ネガティブキャッシュの TTL）", t: false, ly: "L7", v: "300秒", d: "今の使い方では「その名前はない」という答えをキャッシュしてよい秒数。実際には SOA の TTL とこの値の小さいほうを使う。", s: [RFC(2308, "ネガティブキャッシュ"), JG("0194", "SOAリソースレコード")], r: "新しい名前を足す前に引かれて NXDOMAIN がキャッシュされても、5分で消える。", rel: ["res-neg"] },
                { id: "hdr-soa", hdr: "soa" },
              ],
            },
            {
              id: "old-ns", l: "NSレコード", full: "NS レコード（ゾーンの中の NS）", ly: "L7", v: "example.jp. 300 IN NS ns1.example.jp. → ns1.example.net.・ns2.example.net.",
              r: "子の側が名乗る権威 DNS の名前。引っ越しの前に、古いサーバーの中でも新しいサーバーを指すように書き換える。",
              c: [{ id: "old-nsttl", l: "子の NS の TTL", t: false, ly: "L7", v: "86400秒 → 300秒", d: "ゾーンの中の NS レコードに付ける TTL。リゾルバーは親の紹介より子の答えを信用して覚えるので、これが長いと古い NS が長く残る。", s: [RFC(2181, "DNS の仕様の明確化"), JPRS_MOVE], r: "前もって短くしておくと、リゾルバーが古い NS を覚えている時間が短くなる。" }],
            },
            { id: "old-rr", l: "リソースレコード", ly: "L7", v: "名前・TTL・クラス・種類・データ", r: "ゾーンはこの1件ずつの集まり。新旧で1件も欠けずに同じになっているかを確かめる。" },
            { id: "old-nsaddr", l: "ネームサーバーのアドレス", t: false, ly: "L7", v: "ns1.example.jp. A 203.0.113.53・AAAA 2001:db8:a::53", d: "ゾーンの中に置く、そのゾーンのネームサーバー自身の A・AAAA レコード。親のグルーはこれと同じ値にしておく。", s: [JG("0185", "グルーレコード"), RFC(1034, "DNS の考え方")], r: "古いサーバーを止めるまでは消さない。古い NS を覚えたリゾルバーがまだ使う。" },
            { id: "old-a", l: "Aレコード", ly: "L7", ip: 4, v: "www.example.jp. 300 IN A 203.0.113.80", r: "Web サーバーの IPv4 アドレス。Web は引っ越さないので値は変えず、新しいサーバーにも同じ値を置く。", rel: ["websrv"] },
            { id: "old-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "www.example.jp. 300 IN AAAA 2001:db8:a::80", r: "Web サーバーの IPv6 アドレス。こちらも新旧で同じ値にする。", rel: ["websrv"] },
            {
              id: "old-mx", l: "MXレコード", ly: "L7", v: "example.jp. 300 IN MX 10 mail.example.jp.", r: "メールの宛先のサーバー。写し忘れると、引っ越しのあとメールが届かなくなる。", rel: ["mailsrv"],
              c: [{ id: "old-mxpref", l: "MX の優先度", t: false, ly: "L7", v: "10", d: "MX レコードに付ける数。小さいほど先に使われ、同じなら順番は決まらない。", s: [RFC(1035, "DNS の仕組み")], r: "予備のメールサーバーがあれば大きい数で並べる。数も新旧で同じにする。" }],
            },
            {
              id: "old-cname", l: "CNAMEレコード", ly: "L7", v: "shop.example.jp. 300 IN CNAME shops.example.com.",
              r: "ネットショップは外の SaaS に任せているので、別名で向ける。",
              c: [{ id: "old-apex", l: "頂点の CNAME の禁止", t: false, ly: "L7", d: "CNAME を置いた名前には、ほかのレコードを置けない。ゾーンの頂点（example.jp. そのもの）には SOA と NS が必ずあるので、CNAME は置けない。", s: [RFC(1034, "DNS の考え方"), RFC(2181, "DNS の仕様の明確化")], r: "クラウドの DNS に独自の別名機能があっても、ふつうの CNAME で頂点を向けることはできない。" }],
            },
            { id: "old-caa", l: "CAA", full: "CAA レコード", ly: "L7", v: "example.jp. 300 IN CAA 0 issue \"ca.example.net\"", r: "証明書を出してよい認証局を書く。写し忘れても今の証明書は使えるが、更新のとき認証局の確かめで困ることがある。" },
            { id: "old-txt", l: "TXT レコード", ly: "L7", v: "example.jp. 300 IN TXT \"v=spf1 ip4:203.0.113.25 ip6:2001:db8:a::25 -all\"", r: "SPF などの文字列。写し忘れると、相手のメールサーバーで送信元の確かめに失敗する。", rel: ["mail-spf"] },
          ],
        },
        {
          id: "old-primary", l: "プライマリサーバー", t: false, ly: "L7",
          d: "ゾーンの元のデータを持ち、書き換えを受け付ける権威 DNS サーバー。セカンダリはここからゾーン転送で写しを受け取る。",
          s: [JG("0091", "プライマリサーバー（マスターサーバー）"), RFC(1996, "NOTIFY")],
          r: "引っ越しの間は古いサーバーがプライマリ、クラウドがセカンダリになり、書き換えは古いサーバーで行う。",
          c: [{ id: "old-notify", l: "NOTIFY", t: false, ly: "L7", v: "Opcode 4（UDP 53）", d: "ゾーンを書き換えたプライマリが、セカンダリに「新しい版がある」と知らせるメッセージ。受けたセカンダリは SOA を確かめ、シリアルが大きければ転送する。", s: [RFC(1996, "NOTIFY")], r: "REFRESH の1時間を待たず、書き換えてすぐにクラウドが写しを取りに来る。" }],
        },
        {
          id: "old-xfer", l: "ゾーン転送", ly: "L7",
          r: "古いサーバーのゾーンを、クラウドの DNS に丸ごと写す。これで新旧が同じ中身になる。",
          c: [
            { id: "xfer-axfr", l: "AXFR", t: false, ly: "L7", v: "QTYPE 252", d: "ゾーン全体を転送する問い合わせ。TCP の上で、SOA で始まり SOA で終わる形でレコードを全部送る。", s: [RFC(5936, "AXFR"), RFC(1035, "DNS の仕組み")], r: "最初の1回は全部を写す。" },
            { id: "xfer-ixfr", l: "IXFR", t: false, ly: "L7", v: "QTYPE 251", d: "セカンダリが持っている版から後の差分だけを転送する問い合わせ。プライマリが差分を持っていなければ AXFR と同じく全部を送る。", s: [RFC(1995, "IXFR")], r: "2回目からは、書き換えた分だけを写す。" },
            { id: "xfer-tcp", l: "TCP 53 番", t: "DNS のポート", ly: "L4", v: "TCP 53", r: "ゾーン転送は答えが大きいので TCP を使う。ファイアウォールで UDP 53 だけ開けていると転送できない。" },
            { id: "xfer-acl", l: "転送先の制限", t: false, ly: "L7", v: "allow-transfer { key xfer-key; };", d: "ゾーン転送を、決めた相手（アドレスや TSIG の鍵）にだけ許す設定。だれにでも許すと、ゾーンの中身を丸ごと持っていかれる。", s: [BIND, RFC(5936, "AXFR")], r: "クラウドの DNS だけに、鍵付きで転送を許す。" },
          ],
        },
        {
          id: "old-tsig", l: "TSIG", t: false, ly: "L7", v: "鍵名 xfer-key、hmac-sha256",
          d: "Transaction SIGnature。DNS のメッセージに、両者で分け合った秘密鍵で作った HMAC と時刻を付け、相手と中身が本物かを確かめる仕組み。",
          s: [RFC(8945, "TSIG")],
          r: "ゾーン転送と NOTIFY に付け、なりすましたセカンダリにゾーンを渡さず、途中での書き換えも見つける。",
          c: [
            { id: "tsig-hmac", l: "HMAC", ly: "L7", v: "HMAC-SHA256", r: "古いサーバーとクラウドに同じ鍵を置き、メッセージから計算した値が合うかで確かめる。" },
            { id: "tsig-fudge", l: "時刻の許容（Fudge）", t: false, ly: "L7", v: "300秒", d: "TSIG に入れた署名の時刻と、受け手の時計の差をどこまで許すかの秒数。外れると BADTIME で断る。", s: [RFC(8945, "TSIG")], r: "時計が5分以上ずれると、鍵が正しくても転送が断られる。" },
            { id: "tsig-ntp", l: "NTP", ly: "L7", r: "TSIG と DNSSEC の署名は時刻を使うので、古いサーバーもクラウドも NTP で時計を合わせる。" },
            { id: "hdr-tsig", hdr: "tsig" },
          ],
        },
        { id: "old-bind", l: "BIND", t: false, ly: "L7", v: "named", d: "ISC が作る DNS サーバーのソフトウェア。権威 DNS にもフルサービスリゾルバーにもなり、dig も付いてくる。", s: [BIND], r: "古いサーバーで動いていたソフト。named.conf にゾーン・転送先・TSIG の鍵を書く。" },
        {
          id: "old-dnssec", l: "DNSSEC", ly: "L7",
          r: "example.jp は署名してある。署名の鍵は古いサーバーが持っているので、引っ越しでは鍵の扱いも決める。",
          c: [
            { id: "old-ksk", l: "KSK", full: "KSK（鍵署名鍵）", t: false, ly: "L7", v: "鍵タグ 11111（古い）", d: "Key Signing Key。ゾーンの DNSKEY の束にだけ署名する鍵。親の DS がこの鍵のハッシュを指す。", s: [JG("0232", "KSK"), RFC(6781, "DNSSEC の運用")], r: ".jp の DS はこの鍵を指している。消すときは DS を替えてから。" },
            { id: "old-zsk", l: "ZSK", full: "ZSK（ゾーン署名鍵）", t: false, ly: "L7", d: "Zone Signing Key。ゾーンの中のふつうのレコードに署名する鍵。", s: [JG("0233", "ZSK"), RFC(6781, "DNSSEC の運用")], r: "www の A などの RRSIG はこの鍵で作ってある。" },
            { id: "old-rrsig", l: "RRSIG", t: false, ly: "L7", d: "同じ名前・同じ種類のレコードの束（RRset）へのデジタル署名を載せるレコード。", s: [JG("0224", "RRSIGリソースレコード"), RFC(4034, "DNSSEC のレコード")], r: "ゾーン転送では署名もそのまま写るので、クラウドも同じ署名を返せる。" },
            { id: "old-sigexp", l: "署名の有効期間", t: false, ly: "L7", v: "例：2026-12-20〜2027-01-17", d: "RRSIG に入っている、署名を使ってよい期間の始まりと終わり。期限の前に署名し直さないと、期限の日から検証に失敗する。", s: [RFC(4034, "DNSSEC のレコード")], r: "古いサーバーは署名し直しを続け、クラウドはゾーン転送でその新しい署名を受け取る。古いサーバーを止める前に、クラウドが自分で署名できるようにしておく。" },
            { id: "old-dnskey", l: "DNSKEY", t: false, ly: "L7", d: "ゾーンの署名を確かめるための公開鍵を載せるレコード。", s: [JG("0214", "DNSKEYリソースレコード"), RFC(4034, "DNSSEC のレコード")], r: "新しい鍵に替えるときは、新旧の DNSKEY を一緒に載せる期間を作る。" },
          ],
        },
        {
          id: "old-mixed", l: "権威とキャッシュの同居", t: false, ly: "L7", rel: ["old-bind"],
          d: "1台の DNS サーバーが、自分のゾーンに答える権威の役と、利用者のために答えを探し回るキャッシュの役を兼ねている状態。外から再帰を受けるとオープンリゾルバーになりやすく、偽の答えがキャッシュに入ると自分のゾーンの答えも疑わしくなる。",
          s: [RFC(5358, "再帰サーバーを反射攻撃に使わせない"), JPCERT_OR],
          r: "古いサーバーは社内向けのキャッシュも兼ねていた。引っ越しを機に、権威はクラウド、キャッシュは社内の別のサーバーに分ける。",
          c: [{ id: "old-allowrec", l: "再帰の許可範囲", t: false, ly: "L7", v: "allow-recursion { 192.168.10.0/24; };", d: "DNS サーバーが再帰の問い合わせを受け付ける相手を決める設定。キャッシュの役は社内のアドレスだけに絞る。", s: [BIND, RFC(5358, "再帰サーバーを反射攻撃に使わせない")], r: "古いサーバーは社内だけに絞ってあったが、分けたほうが設定の誤りで外に開く心配がない。" }, { id: "old-amp", l: "DNS 増幅攻撃", ly: "L7", r: "外からの再帰に答える設定のままだと、送信元を偽った問い合わせで大きい答えを第三者に浴びせる踏み台にされる。" }],
        },
      ],
    },
    {
      id: "websrv", l: "Webサーバー", full: "Web サーバー（www.example.jp）", zone: "ndmz", col: 1, row: 1, icon: "world-www", t: false,
      v4: "203.0.113.80", v6: "2001:db8:a::80",
      d: "会社の Web サイトを HTTPS で返すサーバー。",
      s: [RFC(9293, "TCP")],
      r: "引っ越さないサーバー。DNS だけが替わるので、アドレスは同じままで利用者は気づかずにつながり続ける。",
      c: [
        { id: "web-https", l: "HTTPS", ly: "L7", v: "TCP 443", r: "名前が引ければ、どちらの権威 DNS が答えても同じアドレスへ HTTPS でつながる。" },
        { id: "web-cert", l: "サーバ証明書", ly: "TLS", v: "www.example.jp", r: "証明書は名前に対して出るので、DNS の引っ越しでは替えなくてよい。" },
      ],
    },
    {
      id: "mailsrv", l: "メールサーバー", full: "メールサーバー（mail.example.jp）", zone: "ndmz", col: 2, row: 1, icon: "mail-forward", t: "MTA",
      v4: "203.0.113.25", v6: "2001:db8:a::25",
      r: "引っ越さないサーバー。相手のメールサーバーは MX を引いてここへ送るので、MX と SPF の写し忘れがいちばん怖い。",
      c: [
        { id: "mail-smtp", l: "SMTP", ly: "L7", v: "TCP 25", r: "相手のサーバーは MX → mail.example.jp の A／AAAA を引いてから、TCP 25 でつなぐ。" },
        { id: "mail-dkim", l: "DKIM", ly: "L7", v: "sel1._domainkey.example.jp TXT", r: "署名を確かめる公開鍵も TXT レコード。写し忘れると相手側で DKIM の検証に失敗する。" },
        { id: "mail-ptr", l: "PTRレコード", ly: "L7", v: "25.113.0.203.in-addr.arpa → mail.example.jp", r: "逆引きのゾーンはアドレスを貸す ISP 側にあるので、この引っ越しでは動かない。" },
        { id: "mail-spf", l: "SPF", ly: "L7", r: "TXT レコードに書いた送信元のアドレス。新しい DNS にも同じ文字列がないと、送ったメールが迷惑メール扱いになる。", rel: ["old-txt"] },
      ],
    },

    /* ---------------- 東京：インターネット ---------------- */
    {
      id: "ix", l: "IXのルーター", full: "インターネットのルーター（東京の IX）", zone: "tnet", col: 0, row: 1, icon: "world", t: false,
      d: "複数のネットワーク（AS）が相互に接続する点（IX）につながるルーター。ここではクラウド・.jp・利用者・那覇の会社への道が集まる。",
      s: [MFEED],
      r: "那覇の会社・クラウドの DNS・.jp の DNS・指定事業者・東京の利用者の通信は、みなここを通る。",
      c: [{ id: "ix-bgp", l: "BGP", ly: "L3", r: "那覇の会社・クラウド・JPRS は別々の AS。BGP の経路で互いに届く。" }, { id: "ix-ttl", l: "TTL", full: "TTL（IP パケット）", ly: "L3", v: "那覇まで 8 ほど減る", r: "ルーターを通るたびに1減る IP の TTL。DNS の TTL（キャッシュしてよい秒数）とは別のもの。" }],
    },

    /* ---------------- 東京：クラウドの DNS ---------------- */
    {
      id: "cloud", l: "クラウドDNS", full: "クラウドの権威 DNS（ns1.example.net・ns2.example.net）", zone: "tcloud", col: 0, row: 1, icon: "cloud-network", t: false,
      v4: "198.51.100.53（ns1）・198.51.100.153（ns2）", v6: "2001:db8:c::53（ns1）・2001:db8:c:1::53（ns2）",
      d: "クラウドの事業者が運用する権威 DNS のサービス。複数のサーバーで同じゾーンに答え、利用者は管理画面や API でレコードを書き換える。",
      s: [RFC(1034, "DNS の考え方")],
      r: "引っ越し先。はじめは古いサーバーのセカンダリとしてゾーンを写し、委任を替えたあとはプライマリになって署名もする。",
      c: [
        { id: "cl-saas", l: "SaaS", ly: "L7", r: "サーバーの運用や冗長化は事業者に任せ、会社はゾーンの中身だけを管理する。" },
        {
          id: "cl-secondary", l: "セカンダリサーバー", t: false, ly: "L7",
          d: "プライマリからゾーン転送で写しを受け取り、同じ答えを返す権威 DNS サーバー。自分では書き換えない。",
          s: [JG("0079", "セカンダリサーバー（スレーブサーバー）"), RFC(1996, "NOTIFY")],
          r: "引っ越しの間は古いサーバーのセカンダリになり、ゾーン転送で同じ中身にそろえる。",
          c: [
            { id: "cl-serialcmp", l: "シリアルの比較", t: false, ly: "L7", v: "2026122001 < 2026122401 → 転送する", d: "セカンダリが、プライマリの SOA のシリアル番号を自分の持つ版と比べ、大きいときだけ転送する手順。", s: [RFC(1982, "シリアル番号の比べ方"), RFC(1996, "NOTIFY")], r: "NOTIFY を受けたら SOA を引き、番号が大きければ IXFR で差分を取る。" },
            { id: "cl-promote", l: "プライマリへの切り替え", t: false, ly: "L7", d: "セカンダリとして写していたゾーンを、自分が元のデータを持つプライマリとして扱うように変えること。ゾーン転送の受け取りはやめる。", s: [JPRS_MOVE], r: "古いサーバーを止める前にこれをしないと、EXPIRE の 14日後にクラウドも答えなくなる。", rel: ["soa-expire"] },
          ],
        },
        {
          id: "cl-authonly", l: "権威とキャッシュの分離", t: false, ly: "L7",
          d: "自分のゾーンに答える権威 DNS サーバーと、利用者のために答えを探すキャッシュ DNS サーバー（フルサービスリゾルバー）を別のサーバーにすること。権威側は再帰を受けない。",
          s: [RFC(5358, "再帰サーバーを反射攻撃に使わせない"), JPCERT_OR],
          r: "クラウドの DNS は権威だけ。ほかのドメインを聞かれても探しに行かず断る。",
          c: [
            { id: "cl-ra", l: "RA ビット", ly: "L7", v: "0", r: "答えの RA が 0 なので、再帰を受けないサーバーだと分かる。" },
            { id: "cl-rcode", l: "RCODE", ly: "L7", v: "5（REFUSED）", r: "自分のゾーン以外を聞かれたら REFUSED を返す。オープンリゾルバーにならない。" },
          ],
        },
        {
          id: "cl-keys", l: "鍵の引っ越し", t: false, ly: "L7",
          d: "DNSSEC の署名をする事業者を替えるとき、新しい事業者の鍵を前もって公開し、親の DS を新しい鍵に替えてから、古い鍵を外す手順。秘密鍵そのものは渡さない。",
          s: [RFC(6781, "DNSSEC の運用"), JPRS_DNSSEC],
          r: "クラウドは自分の KSK と ZSK で署名し直す。そのための DS を .jp に出し直す。",
          c: [
            { id: "cl-prepub", l: "DNSKEY の事前公開", t: false, ly: "L7", v: "鍵タグ 11111（古い）と 22222（新しい）を両方載せる", d: "新しい鍵で署名を始める前に、その公開鍵を DNSKEY に載せ、古い DNSKEY のキャッシュが消えるまで待つこと。", s: [RFC(6781, "DNSSEC の運用")], r: "どちらの鍵で署名された答えでも、リゾルバーが確かめられるようにする。" },
            { id: "cl-newds", l: "新しい DS", t: false, ly: "L7", v: "example.jp. DS 22222 13 2 ハッシュ値", d: "新しい KSK のハッシュ値。登録者が指定事業者を通して親ゾーンに登録する。", s: [RFC(4034, "DNSSEC のレコード"), JPRS_DNSSEC], r: "これが .jp に載り、古い DS の TTL が切れてから、古い鍵を外す。", rel: ["jp-ds"] },
          ],
        },
        { id: "cl-api", l: "API", ly: "L7", r: "プライマリになったあとは、管理画面や API でレコードを書き換える。書き換えるとシリアルは自動で上がる。" },
        { id: "cl-ns2", l: "2台以上の NS", t: false, ly: "L7", v: "ns1.example.net・ns2.example.net", d: "1つのゾーンには、別々のネットワークにある2台以上の権威 DNS サーバーを置くべきだという考え方。1台が止まっても名前が引ける。", s: [RFC(2182, "セカンダリ DNS サーバーの選び方と運用")], r: "古い構成は1台だけだった。クラウドでは別の場所の2台に分ける。" },
        { id: "cl-edns", l: "EDNS(0)", ly: "L7", v: "UDP 1232 バイトまで", r: "署名付きの答えは大きいので、EDNS(0) で UDP の大きさを広げて返す。入らなければ TC を立てる。" },
        { id: "cl-anycast", l: "エニーキャスト", ly: "L3", r: "クラウドの DNS は同じアドレスを各地のサーバーで受け持つことが多い。止まった拠点があっても、近いほかの拠点が答える。" },
      ],
    },

    /* ---------------- 東京：JPRS ---------------- */
    {
      id: "jp", l: ".jpのDNS", full: ".jp の権威 DNS サーバー（a.dns.jp、JPRS）", zone: "tjprs", col: 0, row: 1, icon: "binary-tree-2", t: "TLD",
      v4: "192.0.2.30（仮）", v6: "2001:db8:3::30（仮）",
      r: "example.jp の親。example.jp のゾーンの中身は持たず、「example.jp はこのサーバーに聞いて」という委任と DS だけを持つ。",
      c: [
        {
          id: "jp-deleg", l: "委任", t: false, ly: "L7",
          d: "親ゾーンが、下の名前の管理を子ゾーンの権威 DNS サーバーに任せること。親ゾーンに子の NS レコードを置いて表す。",
          s: [JG("0152", "委任"), JG("0192", "委任情報"), JG("0140", "親ゾーン")],
          r: "引っ越しの要。.jp の中の example.jp の NS が古いサーバーを指す限り、利用者の問い合わせは那覇へ行く。",
          c: [
            { id: "jp-ns", l: "NSレコード", full: "NS レコード（.jp に置く委任）", ly: "L7", v: "example.jp. NS ns1.example.jp. → ns1.example.net.・ns2.example.net.", r: "指定事業者を通して書き換える。ゾーンの中の NS と同じ組にしておく。" },
            { id: "jp-glue", l: "グルーレコード", t: false, ly: "L7", v: "ns1.example.jp. A 203.0.113.53・AAAA 2001:db8:a::53", d: "委任先のネームサーバーの名前が委任先のゾーンの中にあるとき、親が紹介に添えるそのアドレス。ないと名前を引くのにその名前が要る堂々巡りになる。権威は持たない。", s: [JG("0185", "グルーレコード"), RFC(9499, "DNS の用語")], r: "古い ns1.example.jp は example.jp の中の名前なのでグルーが要った。新しい ns1.example.net は外の名前なので要らない。" },
            { id: "jp-referral", l: "紹介", ly: "L7", r: ".jp は example.jp の答えを知らないので、NS（と必要ならグルー）を返して「そちらに聞いて」と案内する。AA は付かない。" },
            { id: "jp-parentttl", l: "親の NS の TTL", t: false, ly: "L7", d: "親ゾーンが委任の NS に付ける TTL。親の運用者が決め、子の持ち主は短くできない。", s: [JPRS_MOVE, RFC(2181, "DNS の仕様の明確化")], r: "委任を替えたあとも、この TTL の間は古い紹介を覚えたリゾルバーが残る。だから古いサーバーをすぐ止めない。" },
          ],
        },
        {
          id: "jp-ds", l: "DSレコード", full: "DS レコード（example.jp の鍵の要約）", t: false, ly: "L7", v: "example.jp. DS 11111 13 2 ハッシュ値",
          d: "子ゾーンの KSK のハッシュ値を親ゾーンに置くレコード。親がこれに署名するので、子の鍵を親が保証する形になる。",
          s: [JG("0213", "DSリソースレコード"), RFC(4034, "DNSSEC のレコード")],
          r: "子の DNSKEY と合わなくなると、検証するリゾルバーは example.jp 全体を引けなくなる。",
          c: [{ id: "jp-sha", l: "SHA-256", ly: "L7", v: "ダイジェストの種類 2", r: "DS は KSK を SHA-256 でハッシュにした値。DNSKEY から計算して合うか確かめる。" }, { id: "jp-dsttl", l: "DS の TTL", t: false, ly: "L7", v: "7200秒（2時間）", d: "親ゾーンの DS に付ける TTL。.jp では 2013年に 86400 秒から 7200 秒に短くされた。", s: [JPRS_DSTTL], r: "新しい DS を出したあと、古い DS のキャッシュが消えるまで少なくとも2時間は古い鍵を残す。" }],
        },
        { id: "jp-parent", l: "親ゾーン", t: false, ly: "L7", v: "jp.", d: "あるゾーンから見て、その名前の管理を任せている一つ上のゾーン。example.jp の親は jp。", s: [JG("0140", "親ゾーン")], r: "NS と DS は親ゾーンにも置くので、子のゾーンを替えるだけでは引っ越しにならない。" },
        { id: "jp-child", l: "子ゾーン", t: false, ly: "L7", v: "example.jp.", d: "親ゾーンから管理を任された、一つ下のゾーン。", s: [JG("0141", "子ゾーン")], r: "中身（A・MX など）は子だけが持ち、親は持たない。" },
        { id: "jp-registry", l: "レジストリ", t: false, ly: "L7", d: "TLD のドメイン名のデータベースを管理し、その TLD の権威 DNS を運用する組織。.jp は JPRS。", s: [JG("0102", "レジストリ"), JG("0045", "JPRS")], r: "指定事業者から届いた NS や DS の変更を .jp のゾーンに反映する。" },
        { id: "jp-lame", l: "lame delegation", t: false, ly: "L7", d: "委任されている権威 DNS サーバーが、そのゾーンの答えを適切に返さない状態。名前解決の遅れや失敗、ドメイン名ハイジャックの原因になる。", s: [JG("0176", "lame delegation")], r: "古いサーバーを止めたまま NS に残すと、この状態になる。NS は使うサーバーだけにする。" },
      ],
    },

    /* ---------------- 東京：指定事業者 ---------------- */
    {
      id: "registrar", l: "指定事業者", full: "指定事業者（レジストラ）の管理画面", zone: "treg", col: 0, row: 1, icon: "building-bank", t: false,
      d: "JP ドメイン名で、登録者と JPRS の間に入って登録の窓口をする事業者。ネームサーバーや DS の変更もここを通して JPRS に届ける。",
      s: [JG("0076", "指定事業者"), JG("0101", "レジストラ")],
      r: "会社は管理画面で example.jp のネームサーバーを新しいものに替え、DS も出し直す。",
      c: [
        { id: "reg-ns", l: "ネームサーバーの変更", t: false, ly: "L7", v: "ns1.example.jp → ns1.example.net・ns2.example.net", d: "ドメイン名の登録情報のうち、親ゾーンに載せる権威 DNS サーバーの名前を変える申し込み。", s: [JPRS_MOVE, JG("0076", "指定事業者")], r: "新しいサーバーが同じ中身で答えると確かめてから申し込む。" },
        { id: "reg-ds", l: "DS の登録", t: false, ly: "L7", d: "子ゾーンの KSK から作った DS を、指定事業者を通して親ゾーンに登録すること。", s: [JPRS_DNSSEC], r: "新しい KSK の DS を足し、移り終わったら古い DS を外す。順番を逆にすると検証に失敗する。" },
        { id: "reg-domain", l: "ドメイン名", ly: "L7", v: "example.jp", r: "ドメイン名の登録は指定事業者のまま。替えるのは、そこに載せるネームサーバーの名前だけ。" },
        { id: "reg-mfa", l: "多要素認証", ly: "L7", r: "管理画面にはパスワードとスマートフォンの確認コードで入る。" },
        { id: "reg-lock", l: "レジストリロック", t: false, ly: "L7", d: "登録者が申し出ない限り、ドメイン名の登録情報（ネームサーバーなど）を変えられないようにする、レジストリの仕組み。", s: [JG("0193", "レジストリロックサービス")], r: "使っていれば、NS を替える前に解除の手続きがいる。乗っ取り対策になる。" },
        { id: "reg-hijack", l: "ドメイン名ハイジャック", ly: "L7", r: "管理画面に入られると NS を勝手に替えられ、全部の通信を横取りされる。多要素認証で守る。" },
      ],
    },

    /* ---------------- 東京：利用者の会社 ---------------- */
    {
      id: "pc", l: "利用者のPC", full: "東京の利用者の PC（ブラウザ）", zone: "tuser", col: 0, row: 1, icon: "device-desktop", t: false,
      v4: "172.16.1.10", v6: "2001:db8:b:1::10",
      d: "東京の別の会社で、那覇の会社の Web サイトを見る人のパソコン。",
      s: [RFC(1034, "DNS の考え方")],
      r: "引っ越しの影響を受ける側。名前が引ければ、どちらの権威 DNS が答えても同じ Web につながる。",
      c: [
        {
          id: "pc-stub", l: "スタブリゾルバー", ly: "L7",
          r: "www.example.jp の答えを、社内のフルサービスリゾルバーに丸ごと頼む。",
          c: [
            { id: "pc-fqdn", l: "FQDN", ly: "L7", v: "www.example.jp.", r: "調べる名前。" },
            { id: "pc-a", l: "Aレコード", full: "A レコードの問い合わせ", ly: "L7", ip: 4, v: "QTYPE 1", r: "IPv4 アドレスを知りたいので A を聞く。" },
            { id: "pc-aaaa", l: "AAAAレコード", full: "AAAA レコードの問い合わせ", ly: "L7", ip: 6, v: "QTYPE 28", r: "IPv6 アドレスを知りたいので AAAA を聞く。" },
            { id: "pc-rd", l: "RD ビット", ly: "L7", v: "1", r: "「最後まで調べて」と頼む印。リゾルバーが権威 DNS に聞くときは 0 にする。" },
            { id: "pc-dnsport", l: "DNS のポート", ly: "L4", v: "UDP 53", r: "ふつうの問い合わせは UDP 53 番。", c: [{ id: "hdr-udp", hdr: "udp" }] },
          ],
        },
        { id: "pc-name", l: "名前解決", ly: "L7", r: "www.example.jp から IP アドレスを調べる。引っ越しの間も、この結果が変わらないのが目標。", c: [{ id: "pc-fwd", l: "正引き", ly: "L7", r: "名前からアドレスを引く方向。A・AAAA を引く。" }, { id: "pc-cache", l: "DNS キャッシュ", full: "DNS キャッシュ（PC の中）", ly: "L7", r: "PC も答えを TTL の間覚える。古い答えが残るのはリゾルバーだけではない。" }] },
        { id: "pc-addr", l: "IP アドレス", ly: "L3", v4: "172.16.1.10", v6: "2001:db8:b:1::10", r: "問い合わせと Web への通信の送信元。" },
        { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先のアドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "Web へは 172.16.1.10 → 203.0.113.80。DNS の引っ越しでは宛先は変わらない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
        { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 パケットの先頭に付く、送信元・宛先のアドレスやホップリミットなどの欄。", s: [RFC(8200, "IPv6")], r: "Web へは 2001:db8:b:1::10 → 2001:db8:a::80。こちらも宛先は変わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
        { id: "pc-tcp", l: "TCP", ly: "L4", v: "50000 → 443", r: "名前が引けたら、Web サーバーと TCP の接続を作って HTTPS で話す。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
      ],
    },
    {
      id: "trt", l: "ルーター", full: "東京の利用者の会社のルーター", zone: "tuser", col: 1, row: 1, icon: "router", t: false,
      v4: "172.16.1.1・172.16.2.1（内側）、192.0.2.1（外側）", v6: "2001:db8:b:1::1・2001:db8:b:2::1",
      d: "社内の利用者のセグメントとサーバーのセグメントをつなぎ、インターネットへの出口にもなるルーター。",
      s: [RFC(3022, "NAPT")],
      r: "PC からリゾルバーへは区間を越えるだけ。リゾルバーが外へ聞くときは、IPv4 では NAPT で送信元を 192.0.2.1 に替える。",
      c: [
        { id: "trt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "172.16.1.1", v6: "2001:db8:b:1::1", r: "PC から見た出口。リゾルバーは別のセグメントにあるので、ここを通る。" },
        { id: "trt-route", l: "ルーティングテーブル", ly: "L3", v: "172.16.1.0/24・172.16.2.0/24 → 直結、0.0.0.0/0 → IX 方向", r: "社内の2つのセグメントの間と、インターネットへの出口を決める。" },
        { id: "trt-napt", l: "NAPT", ly: "L4", ip: 4, v: "172.16.2.53:41000 ⇔ 192.0.2.1:61000", r: "リゾルバーの問い合わせの送信元を、会社のグローバルアドレスとポートに置き換える。" },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（東京の利用者の会社）", zone: "tuser", col: 1, row: 0, icon: "server-cog", t: "フルサービスリゾルバー",
      v4: "172.16.2.53", v6: "2001:db8:b:2::53",
      r: "PC の代わりに .jp → example.jp の権威 DNS と順にたどり、答えを TTL の間覚える。古い答えを持ち続けるのもここ。",
      c: [
        {
          id: "res-cache", l: "DNS キャッシュ", ly: "L7",
          r: "答えも、紹介でもらった NS も覚えておく。権威 DNS を替えても、覚えている間は古いほうに聞きに行く。",
          c: [
            { id: "res-ttl", l: "DNSのTTL", ly: "L7", v: "86400秒 → 300秒", r: "覚えておいてよい秒数は権威 DNS が答えに付ける。短くした値が届くのは、前の長い TTL が切れてから。", rel: ["zf-ttl"] },
            { id: "res-oldns", l: "古い NS の残り", t: false, ly: "L7", v: "example.jp. NS ns1.example.jp.（残り 20000 秒）", d: "委任を替えたあとも、前に覚えた NS の TTL が切れるまでリゾルバーが古い権威 DNS に問い合わせ続けること。", s: [JPRS_MOVE, RFC(2181, "DNS の仕様の明確化")], r: "このあいだ古いサーバーも新しい中身で答えていれば、どちらに聞いても同じ答えになる。" },
            { id: "res-neg", l: "ネガティブキャッシュ", ly: "L7", v: "最長 300秒", r: "「その名前はない」という答えも、SOA の TTL と MINIMUM の小さいほうの間だけ覚える。", rel: ["soa-minimum"] },
          ],
        },
        {
          id: "res-iter", l: "反復問い合わせ", ly: "L7", r: ".jp → example.jp の権威 DNS と、RD を 0 にして順に聞いていく。",
          c: [
            { id: "res-root", l: "ルートサーバー", ly: "L7", r: "「.jp はこちら」という紹介はもうキャッシュにあるので、ここでは聞かない。" },
            { id: "res-tc", l: "TC ビット", ly: "L7", r: "署名付きの大きい答えが UDP に入らず TC が立ったら、TCP 53 で聞き直す。" },
            { id: "res-srcport", l: "送信元ポートのランダム化", ly: "L4", v: "41000・41010 など", r: "問い合わせごとに送信元ポートを変え、偽の答えを当てにくくする。" },
          ],
        },
        {
          id: "res-validate", l: "DNSSEC の検証", t: false, ly: "L7",
          d: "フルサービスリゾルバーが、親の DS → 子の DNSKEY → 答えの RRSIG と署名の鎖をたどり、答えが本物か確かめること。合わなければ SERVFAIL を返す。",
          s: [RFC(4035, "DNSSEC のプロトコルの変更"), RFC(9364, "DNSSEC（BCP 237）")],
          r: "鍵の引っ越しで DS と DNSKEY が食い違うと、ここで失敗して example.jp が全部引けなくなる。",
          c: [
            { id: "res-ta", l: "トラストアンカー", full: "トラストアンカー（ルートの KSK）", t: false, ly: "L7", d: "DNSSEC の検証の出発点として、リゾルバーが初めから信じている公開鍵。ふつうはルートゾーンの KSK。", s: [RFC(4033, "DNSSEC の考え方")], r: "ルート → .jp → example.jp と、DS と DNSKEY を順にたどって確かめる。" },
            { id: "res-ad", l: "AD ビット", t: false, ly: "L7", v: "1", d: "フルサービスリゾルバーが DNSSEC で確かめられた答えに立てる、DNS ヘッダーのビット。", s: [RFC(4035, "DNSSEC のプロトコルの変更")], r: "鍵の引っ越しのあとも AD が立てば、署名の鎖がつながっている。" },
            { id: "res-servfail", l: "SERVFAIL", t: false, ly: "L7", v: "RCODE 2", d: "サーバーが答えを作れなかったことを表す返事。DNSSEC の検証に失敗したときや、権威 DNS が答えないときに返る。", s: [RFC(1035, "DNS の仕組み"), RFC(4035, "DNSSEC のプロトコルの変更")], r: "PC から見ると、名前がないのか DNS が壊れているのか区別しにくい。dig の status で見分ける。" },
            { id: "res-poison", l: "キャッシュポイズニング", ly: "L7", r: "DNSSEC で確かめれば、偽の答えを覚えさせられても見破れる。" },
          ],
        },
        { id: "res-open", l: "オープンリゾルバー", ly: "L7", r: "このリゾルバーは社内のアドレスからの再帰だけを受ける。外から受けると DNS 増幅攻撃の踏み台になる。", c: [{ id: "res-acl", l: "ACL", tc: ["ccna"], ly: "L4", v: "172.16.0.0/16 からの UDP・TCP 53 だけ許可", r: "再帰を受ける相手を社内のアドレスに絞る。" }] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["admin", "fw"], ["fw", "olddns"], ["fw", "websrv"], ["fw", "mailsrv"], ["fw", "ix"],
    ["ix", "cloud"], ["ix", "jp"], ["ix", "registrar"], ["ix", "trt"], ["trt", "pc"], ["trt", "resolver"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    /* 引っ越しの前：いつもの名前解決 */
    { t: "東京の利用者の PC が社内 LAN につながり、DNS サーバーとして社内のフルサービスリゾルバー（172.16.2.53）を使う設定をもらう。リゾルバーは社内からの再帰だけを受ける。", path: ["pc", "trt", "resolver"], on: ["pc-stub", "pc-addr", "trt-gw", "trt-route", "res-open", "res-acl"] },
    { ip: 4, t: "ブラウザに https://www.example.jp/ と入れる。スタブリゾルバーが A レコードを RD=1 で問い合わせる（UDP 53）。", path: ["pc", "trt", "resolver"], pk: [
      { seg: ["pc", "trt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "172.16.1.10", dip: "172.16.2.53", ttl: "64", sport: "50001", dport: "53", "QTYPE": "A", "RD": "1" },
      { seg: ["trt", "resolver"], dmac: "00:00:5E:00:53:35", smac: "00:00:5E:00:53:02", sip: "172.16.1.10", dip: "172.16.2.53", ttl: "63", sport: "50001", dport: "53", "QTYPE": "A", "RD": "1", note: "ルーターはセグメントを越えるだけ。MAC を付け替えて TTL を1減らす。" },
    ], on: ["pc-fqdn", "pc-a", "pc-rd", "pc-dnsport"] },
    { ip: 6, t: "ブラウザに https://www.example.jp/ と入れる。スタブリゾルバーが AAAA レコードを RD=1 で問い合わせる（UDP 53）。", path: ["pc", "trt", "resolver"], pk: [
      { seg: ["pc", "trt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:b:1::10", dip: "2001:db8:b:2::53", ttl: "64", sport: "50001", dport: "53", "QTYPE": "AAAA", "RD": "1" },
      { seg: ["trt", "resolver"], dmac: "00:00:5E:00:53:35", smac: "00:00:5E:00:53:02", sip: "2001:db8:b:1::10", dip: "2001:db8:b:2::53", ttl: "63", sport: "50001", dport: "53", "QTYPE": "AAAA", "RD": "1", note: "IPv6 でも、変わるのは MAC とホップリミットだけ。" },
    ], on: ["pc-fqdn", "pc-aaaa", "pc-rd", "pc-dnsport"] },
    { t: "リゾルバーはキャッシュになく、.jp の DNS サーバーに RD=0 で聞く。.jp は答えを持たないので、NS ns1.example.jp と、その名前が example.jp の中にあるためグルー（アドレス）を添えて紹介する。", path: ["resolver", "trt", "ix", "jp", "ix", "trt", "resolver"], on: ["res-iter", "res-root", "res-srcport", "jp-deleg", "jp-ns", "jp-glue", "jp-referral"] },
    { ip: 4, t: "紹介に従い、那覇の古い権威 DNS（203.0.113.53）に A を聞く。AA 付きで 203.0.113.80（TTL 86400）が返る。", path: ["resolver", "trt", "ix", "fw", "olddns"], pk: [
      { seg: ["resolver", "trt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:35", sip: "172.16.2.53", dip: "203.0.113.53", ttl: "64", sport: "41000", dport: "53", "RD": "0" },
      { seg: ["trt", "ix"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:03", sip: "192.0.2.1", dip: "203.0.113.53", ttl: "63", sport: "61000", dport: "53", "RD": "0", note: "NAPT で送信元の IP とポートが会社のグローバルアドレスに替わる。" },
      { seg: ["ix", "fw"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: "192.0.2.1", dip: "203.0.113.53", ttl: "55", sport: "61000", dport: "53", "RD": "0", note: "東京から海底ケーブルを通って那覇まで。途中のルーターの数だけ TTL が減る。" },
      { seg: ["fw", "olddns"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:51", sip: "192.0.2.1", dip: "203.0.113.53", ttl: "54", sport: "61000", dport: "53", "RD": "0" },
    ], on: ["old-zone", "old-a", "dig-aa", "fw-port53", "ix-bgp", "ix-ttl", "trt-napt"] },
    { ip: 6, t: "紹介に従い、那覇の古い権威 DNS（2001:db8:a::53）に AAAA を聞く。AA 付きで 2001:db8:a::80（TTL 86400）が返る。", path: ["resolver", "trt", "ix", "fw", "olddns"], on: ["old-zone", "old-aaaa", "dig-aa", "fw-port53"] },
    { t: "リゾルバーは答えを TTL の間キャッシュして PC に返す。PC は那覇の Web サーバーと TCP 443 の接続を作る。", path: ["resolver", "trt", "pc", "trt", "ix", "fw", "websrv"], on: ["res-cache", "pc-name", "pc-fwd", "pc-cache", "pc-tcp", "pc-ip4hdr", "pc-ip6hdr", "fw-dmz", "fw-stateful", "web-https"] },

    /* 準備：TTL を短くし、クラウドにゾーンを写す */
    { t: "引っ越しを決めた那覇の会社。まず古いサーバーのゾーンファイルで $TTL と NS の TTL を 86400 から 300 に下げ、シリアルを 2026122001 に上げる。前の TTL（1日）が切れるまで、次へ進まずに待つ。", path: ["admin", "fw", "olddns"], on: ["adm-change", "adm-ssh", "adm-zonefile", "zf-ttl", "zf-serial", "old-nsttl", "soa-serial", "res-ttl"] },
    { t: "クラウドの DNS に example.jp を、古いサーバーのセカンダリとして作る。SOA の REFRESH（1時間）と RETRY（15分）で、クラウドが確かめに来る間隔が決まる。両方に同じ TSIG の鍵を置き、古いサーバーはその鍵を持つ相手にだけ転送を許す。ファイアウォールはクラウドのアドレスから TCP 53 を通す。", path: ["admin", "fw", "ix", "cloud"], on: ["cl-saas", "cl-secondary", "old-soa", "soa-refresh", "soa-retry", "old-tsig", "tsig-hmac", "xfer-acl", "fw-acl", "old-primary"] },
    { ip: 4, t: "クラウドが SOA を確かめてから、TCP 53 で AXFR を求める。TSIG の HMAC と時刻が合い、ゾーンの全レコード（署名も含む）が写る。", path: ["cloud", "ix", "fw", "olddns"], pk: [
      { seg: ["cloud", "ix"], dmac: "00:00:5E:00:53:42", smac: "00:00:5E:00:53:60", sip: "198.51.100.53", dip: "203.0.113.53", ttl: "64", sport: "49200", dport: "53", "プロトコル": "TCP", "QTYPE": "AXFR（252）", "TSIG": "xfer-key（hmac-sha256）" },
      { seg: ["ix", "fw"], dmac: "00:00:5E:00:53:50", smac: "00:00:5E:00:53:41", sip: "198.51.100.53", dip: "203.0.113.53", ttl: "56", sport: "49200", dport: "53", "プロトコル": "TCP", "QTYPE": "AXFR（252）", "TSIG": "xfer-key（hmac-sha256）", note: "那覇までのルーターの数だけ TTL が減る。" },
      { seg: ["fw", "olddns"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:51", sip: "198.51.100.53", dip: "203.0.113.53", ttl: "55", sport: "49200", dport: "53", "プロトコル": "TCP", "QTYPE": "AXFR（252）", "TSIG": "xfer-key（hmac-sha256）", note: "ファイアウォールは ACL で、クラウドのアドレスからの TCP 53 だけを通す。" },
    ], on: ["old-xfer", "xfer-axfr", "xfer-tcp", "fw-port53", "tsig-fudge", "tsig-ntp", "old-rrsig"] },
    { ip: 6, t: "IPv6 でも同じように、クラウド（2001:db8:c::53）が古いサーバー（2001:db8:a::53）から TCP 53 の AXFR でゾーンを写す。", path: ["cloud", "ix", "fw", "olddns"], on: ["old-xfer", "xfer-axfr", "xfer-tcp", "tsig-hmac", "old-rrsig"] },
    { t: "JPRS の手順どおり、委任を替える前に古いサーバーの中の NS を ns1.example.net・ns2.example.net に書き換え、シリアルを 2026122401 に上げる。古いサーバーが NOTIFY を送り、クラウドはシリアルを比べて IXFR で差分を取る。", path: ["olddns", "fw", "ix", "cloud"], pk: [
      { seg: ["olddns", "fw"], dmac: "00:00:5E:00:53:51", smac: "00:00:5E:00:53:53", sip: ["203.0.113.53", "2001:db8:a::53"], dip: ["198.51.100.53", "2001:db8:c::53"], ttl: "64", sport: "40500", dport: "53", "Opcode": "4（NOTIFY）", "SERIAL": "2026122401" },
      { seg: ["fw", "ix"], dmac: "00:00:5E:00:53:41", smac: "00:00:5E:00:53:50", sip: ["203.0.113.53", "2001:db8:a::53"], dip: ["198.51.100.53", "2001:db8:c::53"], ttl: "63", sport: "40500", dport: "53", "Opcode": "4（NOTIFY）", "SERIAL": "2026122401" },
      { seg: ["ix", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:42", sip: ["203.0.113.53", "2001:db8:a::53"], dip: ["198.51.100.53", "2001:db8:c::53"], ttl: "55", sport: "40500", dport: "53", "Opcode": "4（NOTIFY）", "SERIAL": "2026122401", note: "NOTIFY は UDP の小さい知らせ。このあとクラウドから TCP で IXFR を求める（QTYPE 251）。" },
    ], on: ["old-ns", "old-notify", "cl-serialcmp", "xfer-ixfr", "soa-serial"] },
    { t: "運用担当が dig @ns1.example.net +norecurse で SOA・NS・A・AAAA・MX・CNAME・TXT を引き、AA 付きで古いサーバーと同じ答えか見比べる。ほかのドメインを聞くと REFUSED（RA=0）で、オープンリゾルバーでないことも確かめる。", path: ["admin", "fw", "ix", "cloud", "ix", "fw", "admin"], on: ["adm-dig", "dig-at", "dig-norec", "dig-short", "dig-aa", "old-rr", "old-caa", "cl-authonly", "cl-ra", "cl-rcode", "old-mx", "old-cname", "old-apex", "old-txt", "adm-rehearsal"] },
    { t: "鍵なしで dig @ns1.example.jp example.jp AXFR を試すと Transfer failed になる。ゾーンを渡すのはクラウドだけだと確かめる。", path: ["admin", "fw", "olddns", "fw", "admin"], on: ["dig-axfr", "xfer-acl", "fw-napt"] },

    /* 切り替え：.jp の委任を替える */
    { t: "指定事業者の管理画面に多要素認証で入り、example.jp のネームサーバーを ns1.example.net・ns2.example.net に替える。新しい名前は example.jp の外なのでグルーは要らない。", path: ["admin", "fw", "ix", "registrar"], on: ["reg-ns", "reg-domain", "reg-mfa", "reg-lock", "reg-hijack", "jp-glue", "old-nsaddr"] },
    { t: "指定事業者が JPRS に変更を届け、.jp のゾーンの example.jp の NS が新しいものに替わる。DS は古い鍵のまま（クラウドは古い鍵の署名を写して返しているので合う）。", path: ["registrar", "ix", "jp"], on: ["jp-registry", "jp-parent", "jp-child", "jp-ns", "jp-deleg", "jp-ds", "old-dnssec"] },
    { t: "前に古い NS を覚えたリゾルバーは、TTL が切れるまで那覇の古いサーバーに聞き続ける。古いサーバーも新しい中身（新しい NS）で答えるので、利用者には違いが出ない。", path: ["resolver", "trt", "ix", "fw", "olddns"], on: ["res-oldns", "jp-parentttl", "old-ns", "adm-rollback"] },
    { ip: 4, t: "キャッシュが切れたリゾルバーは .jp から新しい紹介（ns1.example.net）を受け、example.net 側でそのアドレスを引いてから、クラウドに A を聞く。AA 付きで同じ 203.0.113.80 が返る。", path: ["resolver", "trt", "ix", "cloud"], pk: [
      { seg: ["resolver", "trt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:35", sip: "172.16.2.53", dip: "198.51.100.53", ttl: "64", sport: "41010", dport: "53", "RD": "0" },
      { seg: ["trt", "ix"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:03", sip: "192.0.2.1", dip: "198.51.100.53", ttl: "63", sport: "61010", dport: "53", "RD": "0", note: "NAPT で送信元が替わる。" },
      { seg: ["ix", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:42", sip: "192.0.2.1", dip: "198.51.100.53", ttl: "62", sport: "61010", dport: "53", "RD": "0", note: "宛先が那覇から東京のクラウドに替わり、通るルーターも TTL の減りも少なくなる。" },
    ], on: ["jp-referral", "cl-secondary", "cl-edns", "old-a", "dig-aa", "trt-napt"] },
    { ip: 6, t: "IPv6 でも、リゾルバーはクラウド（2001:db8:c::53）に AAAA を聞き、AA 付きで同じ 2001:db8:a::80 を得る。", path: ["resolver", "trt", "ix", "cloud"], pk: [
      { seg: ["resolver", "trt"], dmac: "00:00:5E:00:53:02", smac: "00:00:5E:00:53:35", sip: "2001:db8:b:2::53", dip: "2001:db8:c::53", ttl: "64", sport: "41010", dport: "53", "RD": "0" },
      { seg: ["trt", "ix"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:03", sip: "2001:db8:b:2::53", dip: "2001:db8:c::53", ttl: "63", sport: "41010", dport: "53", "RD": "0", note: "IPv6 は NAPT がなく、送信元はそのまま。" },
      { seg: ["ix", "cloud"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:42", sip: "2001:db8:b:2::53", dip: "2001:db8:c::53", ttl: "62", sport: "41010", dport: "53", "RD": "0" },
    ], on: ["jp-referral", "cl-secondary", "old-aaaa", "dig-aa"] },
    { t: "答えのアドレスは前と同じなので、PC は那覇の Web サーバーにそのままつながる。相手のメールサーバーも MX と SPF を新しい DNS から引き、メールも止まらない。", path: ["resolver", "trt", "pc", "trt", "ix", "fw", "websrv"], on: ["web-https", "web-cert", "pc-tcp", "mail-smtp", "mail-spf", "mail-dkim", "mail-ptr", "old-mx", "old-mxpref", "old-txt"] },
    { t: "運用担当が dig +trace www.example.jp で、キャッシュに関係なく .jp がもう ns1.example.net を紹介することを確かめる。", path: ["admin", "fw", "ix", "jp", "ix", "cloud", "ix", "fw", "admin"], on: ["dig-trace", "jp-ns", "adm-nslookup"] },

    /* 仕上げ：プライマリの交代、鍵の引っ越し、古いサーバーを止める */
    { t: "鍵の引っ越しの準備。クラウドで新しい KSK・ZSK を作り、その DNSKEY を古いサーバーのゾーンに足す（新旧の鍵を両方載せ、ゾーン転送でクラウドにも写る）。指定事業者を通して、新しい DS（鍵タグ 22222）を古い DS と並べて .jp に足す。", path: ["admin", "fw", "ix", "registrar", "ix", "jp"], on: ["cl-keys", "cl-prepub", "cl-newds", "reg-ds", "jp-ds", "jp-sha", "old-dnskey"] },
    { t: "親の NS の TTL と子の TTL が十分すぎ、古いサーバーへの問い合わせがログで見えなくなった。クラウドをプライマリに切り替えて自分の鍵で署名を始め、ゾーン転送の受け取りをやめる。古い DS を外し、DS の TTL（7200秒）と DNSKEY の TTL を待ってから古い鍵を外す。", path: ["admin", "fw", "ix", "cloud"], on: ["cl-promote", "soa-expire", "jp-parentttl", "res-oldns", "jp-dsttl", "old-ksk", "old-zsk", "old-sigexp", "cl-api"] },
    { t: "検証するリゾルバーは、.jp の DS → クラウドの DNSKEY → 答えの RRSIG と鎖をたどって合うことを確かめ、答えを本物として返す。", path: ["resolver", "trt", "ix", "jp", "ix", "cloud"], on: ["res-validate", "res-ta", "res-ad", "res-tc", "jp-ds", "cl-newds", "old-rrsig", "res-poison"] },
    { t: "クラウドの管理画面で新しい名前 status.example.jp を足す。足す前に引いた人のリゾルバーは NXDOMAIN を覚えているが、SOA の MINIMUM（300秒）で消えて、次からは答えが返る。", path: ["pc", "trt", "resolver", "trt", "ix", "cloud"], on: ["res-neg", "soa-minimum", "res-cache"] },
    { t: "最後に古いサーバーを止める。NS から外してあるので lame delegation にはならない。社内のキャッシュ用は別のサーバーに分け、TTL は 3600 に戻す。", path: ["admin", "fw", "olddns"], on: ["old-mixed", "old-allowrec", "old-amp", "old-bind", "jp-lame", "cl-ns2", "cl-anycast", "res-ttl"] },
  ],

  faults: [
    {
      id: "serial-forgot", l: "シリアル番号を上げ忘れ、クラウドに変更が届かない",
      after: 11,
      at: "olddns",
      steps: [
        { t: "古いサーバーで NS を新しいものに書き換えたが、SOA のシリアルを 2026122001 のまま再読み込みした。NOTIFY は送られる。", path: ["admin", "fw", "olddns"], on: ["adm-zonefile", "zf-serial", "old-ns", "soa-serial"] },
        { t: "クラウドは NOTIFY を受けて SOA を引くが、シリアルが自分の版と同じなので「新しい版はない」と判断し、IXFR を求めない。", path: ["olddns", "fw", "ix", "cloud", "ix", "fw", "olddns"], on: ["old-notify", "cl-serialcmp", "xfer-ixfr"] },
        { t: "委任を替えたあと、クラウドに聞いたリゾルバーには古い NS（ns1.example.jp）と古い中身が返り、新旧で答えが食い違う。古いサーバーを止めると、新しく足した名前を引いた利用者のブラウザに「サーバーの IP アドレスが見つかりませんでした」と出る。", path: ["resolver", "trt", "ix", "cloud", "ix", "trt", "pc"], on: ["res-cache", "pc-stub", "old-zone"] },
      ],
      check: "dig +norecurse @ns1.example.jp example.jp SOA と dig +norecurse @ns1.example.net example.jp SOA の SERIAL を比べる。同じなら書き換えたあとシリアルを上げて再読み込みし、クラウドのログで IXFR が成功したか（TCP 53 や TSIG で断られていないか）を見る。",
    },
    {
      id: "old-stopped-early", l: "古いサーバーを早く止め、古い NS を覚えたリゾルバーが引けない",
      after: 16,
      at: "olddns",
      steps: [
        { t: ".jp の NS が替わったのを見て、運用担当はすぐに古いサーバーを止めた。親の NS の TTL と子の NS の TTL はまだ切れていない。", path: ["admin", "fw", "olddns"], on: ["jp-parentttl", "old-nsttl"] },
        { t: "古い NS（ns1.example.jp）を覚えたリゾルバーは、203.0.113.53 に問い合わせるが答えがない。覚えている NS はその1台だけなので、送り直したあと SERVFAIL を返す。", path: ["resolver", "trt", "ix", "fw", "olddns"], on: ["res-oldns", "res-cache", "res-servfail", "jp-lame"] },
        { t: "その会社の利用者だけ、ブラウザに「サーバーの IP アドレスが見つかりませんでした」と出て、メールも相手側で遅れる。ほかの会社では引けるので気づきにくく、キャッシュが切れるまで続く。", path: ["resolver", "trt", "pc"], on: ["pc-stub", "res-ttl"] },
      ],
      check: "dig +trace では新しい NS が見えるのに、dig @リゾルバー www.example.jp が SERVFAIL なら、dig @リゾルバー example.jp NS で残りの TTL を見る。古いサーバーを新しい中身で動かし直し、TTL が切れるまで並行運用を続ける。",
    },
    {
      id: "ds-mismatch", l: "鍵を替えたのに .jp の DS を替えず、検証で SERVFAIL",
      after: 21,
      at: "jp",
      steps: [
        { t: "クラウドで新しい鍵を作ったが、指定事業者での新しい DS の登録を忘れたまま、クラウドをプライマリにして新しい鍵だけで署名し、古い DNSKEY も外した。.jp には古い鍵タグ 11111 の DS しかない。", path: ["admin", "fw", "ix", "cloud"], on: ["cl-keys", "cl-promote", "old-ksk", "jp-ds", "reg-ds"] },
        { t: "検証するリゾルバーは .jp の DS（11111）に合う KSK を example.jp の DNSKEY から見つけられず、署名の鎖が切れたと判断して SERVFAIL を返す。検証しないリゾルバーでは引ける。", path: ["resolver", "trt", "ix", "jp", "ix", "cloud"], on: ["res-validate", "res-servfail", "dig-cd", "jp-ds", "cl-newds"] },
        { t: "DNSSEC を検証するリゾルバーを使う利用者だけ、Web もメールも名前が引けず、ブラウザに「サーバーの IP アドレスが見つかりませんでした」と出る。", path: ["resolver", "trt", "pc"], on: ["pc-stub", "res-validate"] },
      ],
      check: "dig www.example.jp が SERVFAIL で dig +cd www.example.jp（検証なし）なら答えが返る → DNSSEC の食い違い。dig example.jp DS @a.dns.jp と dig example.jp DNSKEY @ns1.example.net の鍵タグを比べ、新しい DS を登録するか古い鍵を戻し、DS の TTL（7200秒）を待つ。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    dns: {
      title: "DNS ヘッダー", src: [RFC(1035, "DNS の仕組み"), RFC(4035, "DNSSEC のプロトコルの変更"), RFC(1996, "NOTIFY")],
      fields: [
        ["ID", 16, "問い合わせと答えを結び付ける番号。"], ["QR", 1, "0 が問い合わせ、1 が答え。"],
        ["Opcode", 4, "0 がふつうの問い合わせ、4 が NOTIFY。"], ["AA", 1, "権威 DNS が自分のゾーンとして答えたら 1。"],
        ["TC", 1, "答えが切れたら 1。TCP で聞き直す。"], ["RD", 1, "再帰してほしいとき 1。リゾルバーが権威 DNS に聞くときは 0。"],
        ["RA", 1, "再帰を受けられるサーバーなら 1。クラウドの権威 DNS は 0。"], ["Z", 1, "予約。0。"],
        ["AD", 1, "リゾルバーが DNSSEC で確かめた答えなら 1。"], ["CD", 1, "検証しないでほしいとき 1（dig +cd）。"],
        ["RCODE", 4, "0 NOERROR・2 SERVFAIL・3 NXDOMAIN・5 REFUSED・9 NOTAUTH（TSIG の失敗など）。"],
        ["QDCOUNT", 16, "問い合わせの数。ふつう 1。"], ["ANCOUNT", 16, "答えのレコードの数。"],
        ["NSCOUNT", 16, "権威の部（紹介の NS や SOA）のレコードの数。"], ["ARCOUNT", 16, "追加の部（グルーや TSIG・OPT）のレコードの数。"],
      ],
    },
    soa: {
      title: "SOA レコードの RDATA", src: [RFC(1035, "DNS の仕組み"), RFC(2308, "ネガティブキャッシュ"), JG("0194", "SOAリソースレコード")],
      fields: [
        ["MNAME", 0, "プライマリの名前。ns1.example.jp.（引っ越し後は ns1.example.net.）"],
        ["RNAME", 0, "管理者のメールアドレス。@ を . にして hostmaster.example.jp.。"],
        ["SERIAL", 32, "ゾーンの版の番号。2026122001 など。書き換えたら上げる。"],
        ["REFRESH", 32, "セカンダリが更新を確かめる間隔（秒）。3600。"],
        ["RETRY", 32, "確かめに失敗したときのやり直しの間隔（秒）。900。"],
        ["EXPIRE", 32, "更新できないまま答え続けてよい上限（秒）。1209600。"],
        ["MINIMUM", 32, "ネガティブキャッシュの TTL（秒）。300。"],
      ],
    },
    tsig: {
      title: "TSIG レコードの RDATA", src: [RFC(8945, "TSIG")],
      fields: [
        ["Algorithm Name", 0, "HMAC の種類。hmac-sha256.。"],
        ["Time Signed", 48, "署名した時刻（1970年からの秒）。"],
        ["Fudge", 16, "時刻の差をどこまで許すか（秒）。300 が勧められている。"],
        ["MAC Size", 16, "MAC の長さ（バイト）。"],
        ["MAC", 0, "分け合った鍵とメッセージから計算した HMAC の値。"],
        ["Original ID", 16, "元のメッセージの ID。"],
        ["Error", 16, "0 なら成功。16 BADSIG・17 BADKEY・18 BADTIME。"],
        ["Other Len", 16, "Other Data の長さ。"],
        ["Other Data", 0, "BADTIME のときに相手の時刻を入れる。ふだんは空。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。DNS の TTL とは別。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。"],
        ["送信元IPアドレス", 32, "リゾルバーの問い合わせは 172.16.2.53（NAPT のあとは 192.0.2.1）。"], ["宛先IPアドレス", 32, "引っ越し前は 203.0.113.53、引っ越し後は 198.51.100.53。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "基本ヘッダーの後ろのデータの長さ。"],
        ["次ヘッダー", 8, "TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "リゾルバーの問い合わせは 2001:db8:b:2::53。"], ["宛先IPアドレス", 128, "引っ越し前は 2001:db8:a::53、引っ越し後は 2001:db8:c::53。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "問い合わせ側が選んだ番号。"], ["宛先ポート", 16, "DNS は 53。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "Web なら PC の 50000、ゾーン転送ならクラウドの 49200。"], ["宛先ポート", 16, "Web は 443、ゾーン転送は 53。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "SYN・ACK・FIN などの印。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "ふだんは 0。"],
      ],
    },
  },
};
