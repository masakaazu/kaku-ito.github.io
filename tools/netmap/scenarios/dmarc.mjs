/*
  シナリオ31：東京の会社 example.jp のメールと、example.jp を名乗るなりすましメールを、
  大阪の受信サーバーが SPF・DKIM・DMARC で見分け、なりすましを迷惑メールフォルダへ振り分ける

  書き方（build.mjs が common/netmap/dmarc.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.jp に準じた名前と
  example.com・example.net・example.org）を使う。
  送る会社のドメインは example.jp、受け取る側のドメインは example.com（利用者は那覇から読む）、
  なりすまし業者が自分で取った使い捨てのドメインは example.net、メーリングリストは example.org という仮の例。
  シナリオ2（mail）は送る側の流れが主役。ここでは受け取る側の検査を主役にする。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });

export default {
  id: "dmarc",
  order: 31,
  title: "なりすましメールを SPF・DKIM・DMARC で見分けて迷惑メールに振り分ける",
  lead: "東京の会社 example.jp が DKIM で署名して送ったメールと、example.jp を名乗る業者のメールが、大阪の受信サーバーで SPF・DKIM・DMARC の検査を受け、本物は受信箱へ、なりすましは迷惑メールフォルダへ入って、那覇の利用者が読むまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "利用者の自宅LAN", place: "okinawa", line: 0 },
    { id: "jpco", label: "送る会社（example.jp）", place: "tokyo", line: 0 },
    { id: "list", label: "メーリングリストの運営者", place: "tokyo", line: 1 },
    { id: "spam", label: "なりすまし業者のサーバー（例）", place: "fukuoka", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "osaka", line: 0 },
    { id: "dc", label: "受け取る側のデータセンター", place: "osaka", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、送る会社は東京、受信サーバーは大阪のデータセンター、
     なりすまし業者のサーバーは福岡に点を置く。実際には国内外どこからでも来る） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "メールを読む利用者", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京", sub: "送る会社とメーリングリスト", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "fukuoka", label: "福岡（例）", sub: "なりすまし業者のサーバー", lon: 130.4, lat: 33.59, lab: "left" },
      { id: "osaka", label: "大阪", sub: "IX と受信側のデータセンター", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。どこから来るメールも大阪の IX を通ってデータセンターへ入る
    routes: [
      { from: "okinawa", to: "osaka", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.4, 34.66]] },
      { from: "tokyo", to: "osaka", pts: [[139.6, 35.62], [137.0, 35.1], [135.6, 34.72]] },
      { from: "fukuoka", to: "osaka", pts: [[130.5, 33.6], [132.0, 34.0], [133.9, 34.4], [135.4, 34.68]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(5321, "SMTP"), RFC(5322, "メールの形式"), RFC(3207, "SMTP の STARTTLS"), RFC(7208, "SPF"),
    RFC(6376, "DKIM"), RFC(8463, "DKIM の Ed25519"), RFC(7489, "DMARC（初版）"), RFC(9989, "DMARC"),
    RFC(9990, "DMARC の集約レポート"), RFC(9991, "DMARC の失敗レポート"), RFC(8601, "Authentication-Results"),
    RFC(8617, "ARC"), RFC(7372, "メール認証の拡張ステータスコード"), RFC(8461, "MTA-STS"), RFC(8460, "TLS-RPT"),
    RFC(7435, "日和見セキュリティ"), RFC(5782, "DNS のブロックリスト"), RFC(6647, "グレーリスティング"),
    RFC(5228, "Sieve"), RFC(2919, "List-Id"), RFC(9051, "IMAP4rev2"), RFC(4035, "DNSSEC のプロトコル"),
    RFC(1035, "DNS の仕組み"), RFC(6891, "EDNS(0)"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"),
  ],
  devices: [
    /* ---------------- 利用者の自宅LAN（那覇） ---------------- */
    {
      id: "pc", l: "利用者のPC", full: "利用者の PC（メールソフト）", zone: "home", col: 0, row: 1, icon: "device-laptop", t: false,
      d: "メールを受け取る利用者のパソコン。メールソフトが IMAP のクライアントになり、受信箱サーバーにあるメールを読む。",
      s: [RFC(9051, "IMAP4rev2")],
      r: "このシナリオの終点。hanako@example.com の受信箱と迷惑メールフォルダを、那覇から読む。",
      c: [
        { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1::10", r: "PC の住所。IPv4 では家の中だけのアドレスで、ルーターが NAPT で置き換える。", rel: ["rt-napt"] },
        {
          id: "pc-mua", l: "メールソフト（MUA）", t: false, ly: "L7",
          d: "Mail User Agent。利用者がメールを書いたり読んだりするソフト。受け取りは IMAP や POP3 でメールボックスから取り出す。",
          s: [RFC(5598, "インターネットメールの構成")],
          r: "受信箱サーバーにつないだまま待ち、新しいメールが来たら一覧に出す。",
          c: [
            {
              id: "pc-imap", l: "IMAP4", ly: "L7",
              r: "メールをサーバーに置いたまま読む。迷惑メールフォルダもサーバー側のフォルダなので、どの端末でも同じ振り分けが見える。",
              c: [
                { id: "pc-imaps", l: "IMAPS", ly: "TLS", v: "TCP 993", r: "つないだ瞬間から TLS で話すので、パスワードもメールの中身も暗号化される。", rel: ["mb-store"] },
                { id: "pc-idle", l: "IDLE", t: false, ly: "L7", d: "IMAP の接続をつないだまま待ち、新しいメールが届いたらサーバーから知らせてもらうコマンド。", s: [RFC(9051, "IMAP4rev2")], r: "受信箱に入った瞬間に知らせが来る。" },
              ],
            },
            { id: "pc-hdrview", l: "ヘッダーの表示", t: false, ly: "L7", v: "Authentication-Results: mx.example.com; …", d: "メールソフトの「ソースを表示」などで、ふだん隠れているヘッダーを全部見る機能。", s: [RFC(5322, "メールの形式")], r: "なぜ迷惑メールに入ったかは、受信サーバーが足した Authentication-Results を見れば分かる。", rel: ["mx-authres"] },
          ],
        },
        {
          id: "pc-junk", l: "迷惑メールフォルダ", t: false, ly: "L7",
          d: "迷惑メールと判定されたメールを入れる、受信箱とは別のフォルダ。消さずに残すので、間違って入った本物のメールも取り出せる。",
          s: [RFC(9989, "DMARC")],
          r: "DMARC が fail で、送る側の方針が p=quarantine のメールがここに入る。",
          rel: ["mx-disp", "mb-sieve"],
          c: [
            { id: "pc-warn", l: "警告の表示", t: false, ly: "L7", d: "送信元の認証に失敗したメールに、メールソフトや Web メールが出す注意の帯。リンクや添付を開けなくすることもある。", s: [RFC(8601, "Authentication-Results")], r: "「差出人を確認できませんでした」と出し、本文のリンクを押せなくする。" },
          ],
        },
        {
          id: "pc-bec", l: "ビジネスメール詐欺", ly: "L7",
          r: "なりすましの狙いは「振込先が変わりました」のような偽の依頼。DMARC は差出人のドメインの偽りを止めるが、だます中身までは見ない。",
          c: [
            { id: "pc-phish", l: "フィッシング", ly: "L7", r: "本物そっくりのログイン画面へ誘うメールも多い。リンク先のドメインを確かめる。" },
            { id: "pc-lookalike", l: "似たドメイン", t: false, ly: "L7", d: "本物のドメインと1文字だけ違う名前や、ハイフンを足した名前など、見間違えを狙って取られたドメイン。", s: [RFC(9989, "DMARC")], r: "業者が似たドメインを自分で取って SPF・DKIM・DMARC をそろえれば全部 pass になる。DMARC は「そのドメインを名乗る権利」しか確かめない。" },
          ],
        },
        { id: "pc-smime", l: "S/MIME", ly: "L7", r: "DKIM は送ったドメインを証明する。送った人本人を証明し、中身を暗号化するなら S/MIME で署名・暗号化する。" },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。NAPT や DHCP サーバーなどを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "利用者の PC の出口。受信箱サーバーへの IMAPS の接続はここを通る。",
      c: [
        { id: "rt-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "PC から見た出口。大阪のデータセンター宛てのパケットはまずここへ渡す。" },
        { id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 → 203.0.113.5:61001", r: "外へ出るとき送信元を家のグローバル IP アドレスに書き換える。", rel: ["pc-addr"] },
        { id: "rt-ds", l: "デュアルスタック", ly: "L3", r: "IPv4 と IPv6 の両方で通信できる。IPv6 では NAPT を通らず、PC のアドレスのまま届く。" },
      ],
    },

    /* ---------------- 送る会社（東京） ---------------- */
    {
      id: "mta", l: "送信サーバー", full: "送る会社の送信メールサーバー（mail.example.jp）", zone: "jpco", col: 0, row: 1, icon: "mail-forward", t: "MTA",
      v4: "198.51.100.25", v6: "2001:db8:25::25",
      r: "社員 taro@example.jp のメールに DKIM で署名し、example.com の受信サーバーへ SMTP で送る。",
      c: [
        { id: "mta-sub", l: "サブミッション", t: false, ly: "L7", v: "TCP 587・SMTP-AUTH", d: "メールソフトが送信サーバーへメールを渡すこと。認証した利用者のメールだけを受け付ける（メールソフトからの流れはシナリオ2）。", s: [RFC(6409, "メールのサブミッション")], r: "社員のメールソフトから受け取り、ここからサーバーどうしの配送になる。" },
        { id: "mta-received", l: "Receivedヘッダー", t: false, ly: "L7", v: "Received: from … by mail.example.jp …", d: "メールを受け取った SMTP サーバーが、どこから受け取ったかと時刻を先頭に足すヘッダー。通った道の記録になる。", s: [RFC(5321, "SMTP")], r: "受け付けたときに1行足す。受信サーバーも同じように足していく。" },
        {
          id: "mta-dkim", l: "DKIM 署名", t: "DKIM", ly: "L7",
          r: "本文のハッシュ値と主なヘッダーから、example.jp の秘密鍵で署名を作って DKIM-Signature を足す。",
          rel: ["mx-dkim", "jp-dkimkey"],
          c: [
            {
              id: "mta-dkimhdr", l: "DKIM-Signature", t: false, ly: "L7", v: "v=1; a=rsa-sha256; c=relaxed/relaxed; d=example.jp; s=sel2026; h=from:to:subject:date; bh=…; b=…",
              d: "DKIM の署名を入れるヘッダー。署名したドメイン（d=）、鍵の名前（s=）、署名したヘッダーの一覧（h=）、本文のハッシュ値（bh=）、署名そのもの（b=）などのタグを並べる。",
              s: [RFC(6376, "DKIM")],
              r: "受信サーバーはこのタグを読んで、どこの鍵で何を確かめればよいかを知る。",
              c: [
                { id: "mta-h", l: "署名するヘッダー（h=）", t: false, ly: "L7", v: "h=from:to:subject:date", d: "署名の計算に入れるヘッダーの名前の一覧。From は必ず入れる。", s: [RFC(6376, "DKIM")], r: "From を署名に含めるので、差出人を書き換えると署名が壊れる。" },
                { id: "mta-bh", l: "本文のハッシュ値（bh=）", t: false, ly: "L7", d: "正規化した本文をハッシュ関数にかけた値を Base64 にしたもの。本文が1文字でも変われば値が変わる。", s: [RFC(6376, "DKIM")], r: "メーリングリストがフッターを足すと、この値が合わなくなる。", c: [{ id: "mta-sha", l: "SHA-256", ly: "L7", r: "a=rsa-sha256 の sha256。本文とヘッダーのハッシュ値をこれで計算する。" }] },
                { id: "mta-canon", l: "正規化", t: false, ly: "L7", v: "c=relaxed/relaxed", d: "署名と検証の前に、空白の数やヘッダー名の大文字小文字などを決まった形にそろえること。simple と relaxed の2つがある。", s: [RFC(6376, "DKIM")], r: "途中のサーバーが空白や改行を直しても壊れないよう、relaxed でそろえてから計算する。" },
                { id: "hdr-dkim", hdr: "dkim" },
              ],
            },
            { id: "mta-sel", l: "セレクター", t: false, ly: "L7", v: "s=sel2026", d: "DKIM で、どの公開鍵を使うかを表す名前。公開鍵は <セレクター>._domainkey.<ドメイン> の TXT に置く。", s: [RFC(6376, "DKIM")], r: "受け手に sel2026._domainkey.example.jp を引けばよいと教える。", rel: ["jp-dkimkey"] },
            {
              id: "mta-priv", l: "公開鍵と秘密鍵", ly: "L7",
              r: "秘密鍵はこの送信サーバーだけが持ち、署名に使う。公開鍵は example.jp の DNS に載せて誰でも検証に使えるようにする。",
              c: [
                { id: "mta-rsa", l: "RSA暗号", ly: "L7", v: "2048ビット", r: "a=rsa-sha256 の鍵。2048 ビットの公開鍵は長いので、TXT レコードを複数の文字列に分けて載せる。" },
                { id: "mta-ed25519", l: "Ed25519", t: false, ly: "L7", v: "a=ed25519-sha256", d: "楕円曲線を使う署名方式。RSA より鍵も署名も短い。対応していない検証側に備えて、RSA の署名と並べて2つ付けることが多い。", s: [RFC(8463, "DKIM の Ed25519")], r: "対応していない受け手もあるので、使うなら RSA の署名も一緒に付ける。" },
              ],
            },
          ],
        },
        { id: "mta-mx", l: "MXレコード", ly: "L7", v: "example.com. IN MX 10 mx.example.com.", r: "宛先 hanako@example.com の @ の右を見て MX を引き、mx.example.com の A・AAAA を引いて送り先を決める（流れはシナリオ2と同じ）。" },
        {
          id: "mta-smtp", l: "SMTP", ly: "L7",
          r: "受信サーバーの 25 番につなぎ、EHLO・MAIL FROM・RCPT TO・DATA の順でメールを渡す。",
          c: [
            { id: "mta-25", l: "25番ポート", t: false, ly: "L4", v: "TCP 25", d: "メールサーバーどうしが SMTP でメールを受け渡すときのポート番号。", s: [RFC(5321, "SMTP")], r: "サーバーどうしの配送には認証がない。だから受け手は SPF・DKIM・DMARC で相手を見極める。" },
            {
              id: "mta-starttls", l: "STARTTLS", ly: "TLS",
              r: "受信サーバーの一覧に STARTTLS があれば、途中から TLS に切り替えて中身を暗号化する。",
              c: [
                { id: "mta-opp", l: "日和見暗号化", t: false, ly: "TLS", d: "相手が対応していれば暗号化し、対応していなければ平文のまま送るやり方。途中で STARTTLS を消されると気づけない。", s: [RFC(7435, "日和見セキュリティ"), RFC(3207, "SMTP の STARTTLS")], r: "サーバーどうしの STARTTLS はふつうこれ。暗号化は通り道を守るだけで、送り主の証明にはならない。" },
                { id: "mta-mtasts", l: "MTA-STS", t: false, ly: "TLS", d: "受信側のドメインが「TLS で、正しい証明書でだけ送って」という方針を HTTPS で公開し、送信側に守らせる仕組み。", s: [RFC(8461, "MTA-STS")], r: "example.com が方針を出していれば、証明書を確かめられないときは送らずに待つ。" },
                { id: "mta-tlsrpt", l: "TLS-RPT", t: false, ly: "TLS", d: "送信側が、相手のドメインへの TLS の接続の成功と失敗の数を1日ごとにまとめて報告する仕組み。宛先は _smtp._tls の TXT に書く。", s: [RFC(8460, "TLS-RPT")], r: "DMARC の rua と似た考え方の、暗号化についての報告。" },
              ],
            },
            { id: "mta-envfrom", l: "MAIL FROM", t: false, ly: "L7", v: "MAIL FROM:<taro@example.jp>", d: "エンベロープの送信者を伝える SMTP のコマンド。届かなかったときの通知はここへ返る。利用者の画面には出ない。", s: [RFC(5321, "SMTP")], r: "SPF はこのアドレスのドメイン example.jp で検査される。", rel: ["mx-spfid"] },
            { id: "mta-from", l: "Fromヘッダー", t: false, ly: "L7", v: "From: Taro <taro@example.jp>", d: "メールの中身のヘッダーにある作成者のアドレス。メールソフトが差出人として画面に出すのはこれ。", s: [RFC(5322, "メールの形式")], r: "DMARC が守るのはこの From のドメイン。SPF と DKIM の結果をここに結びつける。", rel: ["mx-align"] },
          ],
        },
        {
          id: "mta-queue", l: "メールキュー", t: false, ly: "L7",
          d: "送信サーバーが、まだ配送できていないメールをためておく場所。一時的な失敗（4xx）なら間隔を空けて送り直す。",
          s: [RFC(5321, "SMTP")],
          r: "受信サーバーが 4xx を返したらここに残して再試行する。5xx なら送り主にバウンスメールを返す。",
          c: [{ id: "mta-bounce", l: "バウンスメール", t: false, ly: "L7", d: "配送できなかったことを知らせるメール。エンベロープの送信者（MAIL FROM）宛てに返す。", s: [RFC(5321, "SMTP"), RFC(3464, "配送状態通知")], r: "550 で断られたら、応答コードの文を付けて taro に返す。" }],
        },
        {
          id: "mta-ruabox", l: "集約レポートの受け口", t: false, ly: "L7", v: "dmarc-rua@example.jp",
          d: "DMARC レコードの rua= に書いた、受信側からの集約レポートを受け取るメールアドレス。",
          s: [RFC(9989, "DMARC")],
          r: "各地の受信サーバーから、example.jp を名乗るメールの認証の結果が毎日届く。",
          c: [{ id: "mta-xml", l: "集約レポートの中身", t: false, ly: "L7", v: "203.0.113.66：件数 120・dkim fail・spf pass（example.net）・処置 quarantine", d: "送信元の IP アドレスごとに、件数・SPF と DKIM の結果・揃っていたか・どう処置したかを並べた XML。ふつう gzip で縮めて添付する。", s: [RFC(9990, "DMARC の集約レポート")], r: "自社の送信サーバー以外の IP から example.jp を名乗るメールが出ていると分かる。p=reject へ上げる判断の材料。" }],
        },
      ],
    },
    {
      id: "authjp", l: "権威DNS", full: "権威 DNS サーバー（example.jp）", zone: "jpco", col: 1, row: 1, icon: "address-book", t: "権威 DNS サーバー",
      v4: "198.51.100.53", v6: "2001:db8:25::53",
      r: "送る会社のドメイン example.jp の情報を持つ。受信サーバーは SPF・DKIM・DMARC の答えをここに聞きに来る。",
      c: [
        { id: "jp-a", l: "Aレコード", full: "A レコード（mail）", ly: "L7", ip: 4, v: "mail.example.jp. IN A 198.51.100.25", r: "逆引きで得た名前を、もう一度正引きして同じ IP アドレスに戻るか確かめるのに使われる。" },
        { id: "jp-aaaa", l: "AAAAレコード", full: "AAAA レコード（mail）", ly: "L7", ip: 6, v: "mail.example.jp. IN AAAA 2001:db8:25::25", r: "IPv6 で送るときの送信サーバーのアドレス。逆引きの照合にも使われる。" },
        { id: "jp-ptr", l: "PTRレコード", ly: "L7", v4: "25.100.51.198.in-addr.arpa. IN PTR mail.example.jp.", v6: "5.2.0.0.….5.2.0.0.8.b.d.0.1.0.0.2.ip6.arpa. IN PTR mail.example.jp.", r: "送信サーバーの IP アドレスから名前を引けるようにしておく。逆引きできない送信元は迷惑メールと疑われやすい。" },
        {
          id: "jp-txt", l: "TXT レコード", ly: "L7",
          r: "SPF・DKIM の公開鍵・DMARC の方針は、どれも TXT レコードに文字で書く。置く名前で区別する。",
          c: [
            {
              id: "jp-spf", l: "SPF レコード", t: false, ly: "L7", v: "example.jp. IN TXT \"v=spf1 ip4:198.51.100.25 ip6:2001:db8:25::25 -all\"",
              d: "そのドメインのメールを送ってよいサーバーの IP アドレスを書いた TXT レコード。v=spf1 で始まり、左から順に照らし合わせる。",
              s: [RFC(7208, "SPF")],
              r: "「example.jp のメールは mail.example.jp からしか出さない」と宣言している。",
              c: [
                { id: "jp-ip4", l: "ip4: の機構", t: false, ly: "L7", ip: 4, v: "ip4:198.51.100.25", d: "SPF で、送信元の IPv4 アドレスがこのアドレス（または /24 などの範囲）に入れば一致とする書き方。", s: [RFC(7208, "SPF")], r: "IPv4 でつないできた送信元を照らす。" },
                { id: "jp-ip6", l: "ip6: の機構", t: false, ly: "L7", ip: 6, v: "ip6:2001:db8:25::25", d: "SPF で、送信元の IPv6 アドレスがこのアドレス（または範囲）に入れば一致とする書き方。", s: [RFC(7208, "SPF")], r: "IPv6 で送るなら必ず書く。書き忘れると IPv6 のメールだけ fail になる。" },
                { id: "jp-include", l: "include:", t: false, ly: "L7", v: "include:_spf.example.net", d: "ほかのドメインの SPF レコードを取り込む書き方。メール配信サービスを使うときに足す。取り込むたびに DNS の参照が増える。", s: [RFC(7208, "SPF")], r: "今回は使わない。足しすぎると DNS の参照が10回を超えて SPF が壊れる。", rel: ["mx-spflimit"] },
                { id: "jp-all", l: "-all と ~all", t: false, ly: "L7", v: "-all", d: "SPF レコードの最後に置く、どれにも当てはまらない送信元の扱い。-all は fail（認めない）、~all は softfail（たぶん認めない）。", s: [RFC(7208, "SPF")], r: "ほかの IP アドレスから来た example.jp のメールは fail にしてよい、という意味。" },
              ],
            },
            { id: "jp-dkimkey", l: "DKIM の公開鍵", t: false, ly: "L7", v: "sel2026._domainkey.example.jp. IN TXT \"v=DKIM1; k=rsa; p=MIIB…\"", d: "DKIM の署名を確かめるための公開鍵を載せた TXT レコード。セレクターの名前の下に置く。", s: [RFC(6376, "DKIM")], r: "受信サーバーはこの公開鍵で b= の署名を確かめる。", rel: ["mta-priv"], c: [{ id: "jp-rotate", l: "鍵の入れ替え", t: false, ly: "L7", v: "sel2025 → sel2026", d: "DKIM の鍵を定期的に新しくすること。新しいセレクターで公開鍵を先に載せ、署名を切り替え、配送中のメールが届き終わってから古い鍵を消す。", s: [RFC(6376, "DKIM")], r: "古い鍵を早く消しすぎると、まだ届いていないメールの検証が失敗する。" }] },
            {
              id: "jp-dmarc", l: "DMARC レコード", t: false, ly: "L7", v: "_dmarc.example.jp. IN TXT \"v=DMARC1; p=quarantine; rua=mailto:dmarc-rua@example.jp\"",
              d: "ドメインの DMARC の方針を書いた TXT レコード。_dmarc.<ドメイン> に置き、v=DMARC1 で始まる。",
              s: [RFC(9989, "DMARC")],
              r: "認証に失敗した example.jp のメールは迷惑メールとして扱い、集計を dmarc-rua@example.jp へ送ってほしい、という意味。",
              c: [
                { id: "jp-p", l: "ポリシー（p=）", t: false, ly: "L7", v: "p=none → quarantine → reject", d: "DMARC に失敗したメールをどう扱ってほしいかの方針。none は何もしない（様子見）、quarantine は隔離（迷惑メールへ）、reject は拒否。", s: [RFC(9989, "DMARC")], r: "最初は none でレポートだけ集め、正しいメールが全部 pass するのを確かめてから quarantine、reject と上げる。" },
                { id: "jp-sp", l: "sp= と np=", t: false, ly: "L7", v: "sp=reject; np=reject", d: "サブドメインに使う方針（sp=）と、DNS に存在しないサブドメインに使う方針（np=）。書かなければ p= と同じ。", s: [RFC(9989, "DMARC")], r: "業者が shop.example.jp のような実在しない名前を名乗っても、np= で断れる。" },
                { id: "jp-adkim", l: "adkim= と aspf=", t: false, ly: "L7", v: "adkim=r; aspf=r（既定）", d: "DKIM と SPF のアライメントを relaxed（同じ組織のドメインなら一致）にするか strict（完全に同じ名前だけ一致）にするかの指定。", s: [RFC(9989, "DMARC")], r: "書いていないので relaxed。mail.example.jp で認証しても example.jp と揃っているとみなす。" },
                { id: "jp-ruatag", l: "rua=", t: false, ly: "L7", v: "rua=mailto:dmarc-rua@example.jp", d: "集約レポートの送り先。書かなければ受信側は集約レポートを送らない。", s: [RFC(9989, "DMARC")], r: "自社のドメインがどこから名乗られているかを知る唯一の手がかりなので、必ず書く。", rel: ["mta-ruabox"] },
                { id: "jp-t", l: "t=（テストモード）", t: false, ly: "L7", v: "t=y", d: "方針を試しに出していることを示すタグ。y なら受信側は1段ゆるく扱う（reject を quarantine のように）。初版 RFC 7489 の pct= に代わるもの。", s: [RFC(9989, "DMARC")], r: "方針を上げた直後に t=y を付けておけば、影響を見ながら進められる。" },
                { id: "hdr-dmarc", hdr: "dmarc" },
              ],
            },
          ],
        },
        { id: "jp-dnssec", l: "DNSSEC", ly: "L7", r: "example.jp の答えに署名を付ける。SPF や DKIM の公開鍵を偽の答えにすり替えられると、検査そのものがだまされるため。", rel: ["dc-dnssec"] },
      ],
    },

    /* ---------------- メーリングリスト（東京） ---------------- */
    {
      id: "ml", l: "メーリングリスト", full: "メーリングリストのサーバー（lists.example.org）", zone: "list", col: 0, row: 1, icon: "users-group", t: false,
      v4: "203.0.113.80", v6: "2001:db8:ab::80",
      d: "1つの宛先（list@example.org）に送られたメールを、登録した全員へ配り直すサーバー。件名やフッターを足すことが多い。",
      s: [RFC(2919, "List-Id"), RFC(9989, "DMARC")],
      r: "障害の例で使う中継者。中身を書き換えて自分の IP アドレスから送り直すので、SPF も DKIM も壊れやすい。",
      c: [
        { id: "ml-subj", l: "件名とフッターの書き足し", t: false, ly: "L7", v: "Subject: [list] …／本文末尾に配信停止の案内", d: "メーリングリストが、配るメールの件名に印を付けたり本文の最後に案内を足したりすること。", s: [RFC(9989, "DMARC")], r: "署名した後に Subject と本文が変わるので、DKIM の b= も bh= も合わなくなる。", rel: ["mta-bh"] },
        { id: "ml-envfrom", l: "送信者の付け替え", t: false, ly: "L7", v: "MAIL FROM:<list-bounces@example.org>", d: "配り直すとき、エンベロープの送信者をリストのアドレスにすること。届かない宛先の通知をリストが受けて、登録を整理できる。", s: [RFC(5321, "SMTP")], r: "SPF は example.org で pass になるが、From の example.jp とは揃わない。" },
        { id: "ml-listid", l: "List-Id", t: false, ly: "L7", v: "List-Id: <list.example.org>", d: "どのメーリングリストから配られたメールかを表すヘッダー。メールソフトの振り分けに使う。", s: [RFC(2919, "List-Id")], r: "受け手はこれでリストのメールだと分かる。" },
        {
          id: "ml-arc", l: "ARC", t: false, ly: "L7", v: "i=1; cv=none",
          d: "Authenticated Received Chain。中継者が、受け取った時点の認証の結果を署名付きのヘッダーで残し、次の受け手に伝える仕組み（実験的な RFC）。中継するたびに i= を1つ増やして3つのヘッダーを足す。",
          s: [RFC(8617, "ARC")],
          r: "リストが受け取った時点では dkim=pass だったことを、署名付きで残してから書き換える。",
          rel: ["mx-arcv"],
          c: [
            { id: "ml-aar", l: "ARC-Authentication-Results", t: false, ly: "L7", v: "i=1; lists.example.org; dkim=pass header.d=example.jp; dmarc=pass", d: "ARC で、中継者が自分の見た認証の結果を写すヘッダー。中身は Authentication-Results と同じ形。", s: [RFC(8617, "ARC")], r: "書き換える前の結果を残す。" },
            { id: "ml-ams", l: "ARC-Message-Signature", t: false, ly: "L7", d: "ARC で、中継者が書き換えたあとのメールに付ける DKIM とほぼ同じ形の署名。", s: [RFC(8617, "ARC")], r: "リストが書き換えた後の中身を、リストの鍵で署名する。" },
            { id: "ml-as", l: "ARC-Seal", t: false, ly: "L7", v: "i=1; cv=none; d=example.org; s=arc1", d: "ARC で、それまでの ARC のヘッダー全部にまとめて付ける署名。cv= に前の鎖の検証の結果（none・pass・fail）を書く。", s: [RFC(8617, "ARC")], r: "最初の中継なので cv=none。次の中継者は前の鎖を確かめて cv=pass と書く。" },
          ],
        },
        { id: "ml-fromrw", l: "From の書き換え", t: false, ly: "L7", v: "From: \"Taro via list\" <list@example.org>", d: "DMARC で弾かれないよう、メーリングリストが From を自分のアドレスに置き換え、元の差出人を Reply-To などに移すやり方。", s: [RFC(9989, "DMARC")], r: "From が example.org になれば、リスト自身の SPF・DKIM と揃って DMARC を通る。" },
      ],
    },

    /* ---------------- なりすまし業者（福岡、例） ---------------- */
    {
      id: "spoof", l: "なりすまし業者", full: "なりすまし業者の送信サーバー（例）", zone: "spam", col: 0, row: 1, icon: "spy", t: false,
      v4: "203.0.113.66", v6: "2001:db8:bad::66",
      d: "他人のドメインを差出人に書いたメールを大量に送るサーバー。借りたサーバーや、乗っ取ったパソコンが使われる。",
      s: [RFC(9989, "DMARC")],
      r: "example.jp の経理部を名乗るメールを送ってくる。SMTP には送り主を確かめる仕組みがないので、From には何でも書ける。",
      c: [
        { id: "sp-bot", l: "ボット", ly: "L7", r: "乗っ取られたパソコンから送られることもある。", c: [{ id: "sp-botnet", l: "ボットネット", ly: "L7", r: "大量のボットを C&C サーバーから動かし、同じ文面を一斉に送る。" }] },
        { id: "sp-op25b", l: "OP25B", ly: "L4", r: "家庭の回線のボットは、プロバイダが外への 25 番を止めているので直接送れない。だから業者はサーバーを借りて送る。" },
        { id: "sp-spoof", l: "差出人のなりすまし", t: false, ly: "L7", v: "From: 経理部 <keiri@example.jp>", d: "メールの From ヘッダーに、自分が使う権利のないドメインのアドレスを書くこと。DMARC はこれを見抜くための仕組み。", s: [RFC(9989, "DMARC")], r: "画面には example.jp の経理部と出る。IP アドレスを偽る IP スプーフィングとは別の話。", rel: ["mx-align"] },
        {
          id: "sp-domain", l: "使い捨てのドメイン", t: false, ly: "L7", v: "example.net",
          d: "業者が自分で取ったドメイン。そのドメインとしてなら SPF も DKIM も正しく用意できる。",
          s: [RFC(9989, "DMARC")],
          r: "MAIL FROM と DKIM の d= には自分のドメイン example.net を使う。SPF と DKIM は pass するが、From の example.jp とは揃わない。",
          c: [
            { id: "sp-spf", l: "業者の SPF レコード", t: false, ly: "L7", v: "example.net. IN TXT \"v=spf1 ip4:203.0.113.66 ip6:2001:db8:bad::66 -all\"", d: "業者が自分のドメインに用意した SPF レコード。中身は正しいので、自分のサーバーから送れば pass する。", s: [RFC(7208, "SPF")], r: "SPF だけを見る受信サーバーなら通ってしまう。" },
            { id: "sp-dkim", l: "業者の DKIM 署名", t: false, ly: "L7", v: "d=example.net; s=s1", d: "業者が自分のドメインの鍵で付けた DKIM の署名。署名そのものは正しく検証できる。", s: [RFC(6376, "DKIM")], r: "dkim=pass になるが、d=example.net なので From の example.jp の証明にはならない。" },
          ],
        },
        { id: "sp-soc", l: "ソーシャルエンジニアリング", ly: "L7", r: "「至急」「請求書の振込先変更」など、急がせて確かめさせない文面を使う。" },
      ],
    },

    /* ---------------- インターネット（大阪） ---------------- */
    {
      id: "core", l: "IXのルーター", full: "インターネットのルーター（大阪の IX）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "東京の会社、福岡の業者、那覇の利用者のプロバイダの経路が集まり、データセンターへの入口につなぐ。経路は BGP で決まる。",
      c: [
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "送る会社のプロバイダも業者のプロバイダも別の AS。どちらのメールも同じように届く。" },
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "東京の会社のメールも福岡の業者のメールも、大阪の IX でデータセンターの AS へ渡される。" },
        { id: "core-rt", l: "ルーティングテーブル", ly: "L3", r: "宛先 192.0.2.0/24（2001:db8:c0::/48）はデータセンターへ。送信元が本物か偽物かは見ない。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "64 → 58（途中のルーターの数による）", r: "ルーターを通るたびに1減る。IPv6 ではホップリミット。" },
      ],
    },

    /* ---------------- 受け取る側のデータセンター（大阪） ---------------- */
    {
      id: "fw", l: "FW", full: "ファイアウォール", zone: "dc", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "データセンターの入口。受信サーバーの 25 番、受信箱サーバーの 993 番、リゾルバーが引いた DNS の答えだけを通す。",
      c: [
        { id: "fw-filter", l: "パケットフィルタリング", ly: "L4", v: "any → 192.0.2.25 TCP 25 許可", r: "どこからでも 25 番は通す。本物か偽物かは中身を見ないと分からないので、判定は受信サーバーに任せる。" },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "リゾルバーが外へ出した DNS の問い合わせを覚えておき、その答えだけを通す。" },
        { id: "fw-dmz", l: "DMZ", ly: "L3", r: "インターネットから届く受信サーバーと受信箱サーバーは、社内 LAN と分けたこの区画に置く。" },
      ],
    },
    {
      id: "mx", l: "受信サーバー", full: "受信メールサーバー（mx.example.com）", zone: "dc", col: 1, row: 1, icon: "shield-check", t: "MTA",
      v4: "192.0.2.25", v6: "2001:db8:c0::25",
      r: "このシナリオの主役。example.com 宛てのメールを 25 番で受け取り、SPF・DKIM・DMARC で送り主のドメインを確かめてから、受信箱か迷惑メールフォルダへ渡す。",
      c: [
        {
          id: "mx-smtp", l: "SMTP の受信", t: false, ly: "L7",
          d: "SMTP のサーバー役として、EHLO・MAIL FROM・RCPT TO・DATA を受け、コマンドごとに応答コードを返すこと。",
          s: [RFC(5321, "SMTP")],
          r: "コマンドを受けるたびに検査を進め、怪しければその場で 4xx か 5xx を返す。",
          c: [
            {
              id: "mx-tcp", l: "TCP", ly: "L4",
              r: "送信サーバーからの 25 番への接続を受ける。",
              c: [
                { id: "mx-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で接続ができてから、受信サーバーが 220 で挨拶する。" },
                { id: "mx-port", l: "ポート番号", ly: "L4", v: "41000 → 25", r: "宛先は SMTP の 25 番、送信元は送信サーバーが選んだ空き番号。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
                { id: "mx-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く欄。送信元と宛先の IP アドレス、TTL、中身のプロトコルなどが入る。", s: [RFC(791, "IPv4")], r: "送信元 IP アドレスが SPF で照らす値になる。TCP の接続ができているので、偽った IP アドレスではない。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "mx-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの基本ヘッダー。送信元と宛先の IPv6 アドレス、ホップリミットなどが入る。", s: [RFC(8200, "IPv6")], r: "IPv6 でつないできたら、SPF は ip6: の機構で照らす。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
            { id: "mx-ehlo", l: "EHLO", t: false, ly: "L7", v: "EHLO mail.example.jp", d: "SMTP の最初に、送る側が自分の名前を名乗り、相手が使える拡張の一覧を求めるコマンド。", s: [RFC(5321, "SMTP")], r: "一覧に STARTTLS を載せて返す。名乗った名前は SPF の HELO の検査にも使える。" },
            { id: "mx-tls", l: "TLS", ly: "TLS", r: "STARTTLS で暗号化する。通り道の盗み見は防げるが、送り主が本物かは TLS では分からない。", c: [{ id: "mx-cert", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：mx.example.com", r: "送信側が MTA-STS で確かめるのはこの証明書。" }] },
            {
              id: "mx-iprev", l: "逆引き", ly: "L7",
              r: "つないできた IP アドレスの PTR を引いて名前を得て、その名前の A・AAAA が同じ IP アドレスに戻るかを確かめる。",
              rel: ["jp-ptr"],
              c: [
                { id: "mx-inaddr", l: "in-addr.arpa", t: false, ly: "L7", ip: 4, v: "25.100.51.198.in-addr.arpa", d: "IPv4 の逆引きに使う DNS の名前。アドレスの4つの数を逆順に並べ、後ろに in-addr.arpa を付ける。", s: [RFC(1035, "DNS の仕組み")], r: "198.51.100.25 を逆順にした名前で PTR を引く。" },
                { id: "mx-ip6arpa", l: "ip6.arpa", t: false, ly: "L7", ip: 6, d: "IPv6 の逆引きに使う DNS の名前。アドレスの32けたの16進数を1けたずつ逆順に並べ、後ろに ip6.arpa を付ける。", s: [RFC(3596, "IPv6 の DNS")], r: "2001:db8:25::25 を省略せず書いた32けたを逆順にして PTR を引く。" },
              ],
            },
            {
              id: "mx-reply", l: "応答コード", t: false, ly: "L7", v: "250・451・550",
              d: "SMTP のサーバーが返す3けたの数字。2xx は成功、4xx は一時的な失敗（あとで送り直して）、5xx は恒久的な失敗。",
              s: [RFC(5321, "SMTP")],
              r: "quarantine なら 250 で受け取って迷惑メールへ。reject なら 550 で断る。DNS が引けないときは 451 で送り直してもらう。",
              c: [{ id: "mx-esc", l: "拡張ステータスコード", t: false, ly: "L7", v: "5.7.23（SPF の失敗）／5.7.26（複数の認証の失敗）", d: "応答コードの後ろに付ける x.y.z の形の詳しい理由。メール認証の失敗には 5.7.20〜5.7.26 が決まっている。", s: [RFC(7372, "メール認証の拡張ステータスコード")], r: "バウンスメールに載るので、送った側はどの検査で落ちたかが分かる。" }],
            },
          ],
        },
        {
          id: "mx-rep", l: "送信元の評判", t: false, ly: "L7",
          d: "送信元の IP アドレスやドメインが過去に迷惑メールを送っていたかどうか。DNS で引けるブロックリストなどで調べる。",
          s: [RFC(5782, "DNS のブロックリスト")],
          r: "認証の前の、つないだ時点での見張り。評判の悪い IP アドレスは 220 を返す前に断ることもある。",
          c: [
            { id: "mx-dnsbl", l: "DNSBL", t: false, ly: "L7", v: "66.113.0.203.bl.example.org", d: "迷惑メールの送信元の IP アドレスを載せたリストを、DNS の問い合わせで引けるようにしたもの。載っていれば A レコードが返る。", s: [RFC(5782, "DNS のブロックリスト")], r: "業者の 203.0.113.66 がまだ載っていなければ素通りする。だから認証の検査も要る。" },
            { id: "mx-ip25b", l: "IP25B", ly: "L4", r: "プロバイダの家庭向けの動的 IP アドレスからの 25 番を断る。ボットの直送はここで落ちる。" },
            { id: "mx-greylist", l: "グレーリスティング", t: false, ly: "L7", d: "初めての送信元からのメールを一度 4xx で断り、しばらくして送り直してきたら受け取るやり方。再試行しない送信ソフトを落とせる。", s: [RFC(6647, "グレーリスティング")], r: "業者のサーバーがきちんと再試行すれば通ってしまう。" },
          ],
        },
        {
          id: "mx-spf", l: "SPF", ly: "L7",
          r: "MAIL FROM のドメインの SPF レコードを引き、つないできた IP アドレスが載っているかを照らし合わせる。",
          rel: ["jp-spf"],
          c: [
            { id: "mx-spfid", l: "SPF で調べる名前", t: false, ly: "L7", v: "MAIL FROM のドメイン（空なら EHLO の名前）", d: "SPF が検査するのは、中身の From ではなく MAIL FROM のドメイン。バウンスメールのように MAIL FROM が空なら EHLO で名乗った名前を使う。", s: [RFC(7208, "SPF")], r: "業者は MAIL FROM に自分の example.net を書くので SPF は pass する。From の偽りは SPF だけでは見抜けない。", rel: ["mta-envfrom"] },
            { id: "mx-spfres", l: "SPF の結果", t: false, ly: "L7", v: "pass・fail・softfail・neutral・none・temperror・permerror", d: "SPF の検査の答え。DNS が一時的に引けないときは temperror、レコードの書き間違いなどは permerror。", s: [RFC(7208, "SPF")], r: "本物は 198.51.100.25 が ip4: に当たって pass。" },
            { id: "mx-spflimit", l: "DNS 参照の上限", t: false, ly: "L7", v: "10回", d: "SPF の検査で include・a・mx などによる DNS の問い合わせは10回まで。超えると permerror になる。", s: [RFC(7208, "SPF")], r: "1通ごとに多くの DNS を引かせる攻撃を防ぐための上限。" },
            { id: "mx-rspf", l: "Received-SPF", t: false, ly: "L7", v: "Received-SPF: pass (… 198.51.100.25 is permitted) client-ip=198.51.100.25; envelope-from=…", d: "SPF の結果を書いてメールに足すヘッダー。Authentication-Results に書いてもよい。", s: [RFC(7208, "SPF")], r: "どの IP アドレスでどう判定したかを残す。" },
          ],
        },
        {
          id: "mx-dkim", l: "DKIM の検証", t: "DKIM", ly: "L7",
          r: "DKIM-Signature の d= と s= から公開鍵を DNS で引き、本文のハッシュ値と署名を確かめる。",
          rel: ["mta-dkim", "jp-dkimkey"],
          c: [
            { id: "mx-bhchk", l: "本文のハッシュ値の照合", t: false, ly: "L7", d: "受け取った本文を同じ方法で正規化してハッシュ値を計算し、bh= と比べること。違えば署名は確かめるまでもなく失敗。", s: [RFC(6376, "DKIM")], r: "合わなければ「body hash did not verify」で fail。メーリングリストのフッターでよく起きる。" },
            { id: "mx-dsig", l: "デジタル署名", ly: "L7", r: "公開鍵で b= を確かめられれば、example.jp の秘密鍵で署名され、h= のヘッダーと本文が途中で書き換えられていないと分かる。" },
            { id: "mx-dkimres", l: "DKIM の結果", t: false, ly: "L7", v: "pass（header.d=example.jp）", d: "DKIM の検証の答え。pass・fail・none（署名なし）・temperror・permerror（鍵がないなど）があり、署名ごとに出す。", s: [RFC(6376, "DKIM"), RFC(8601, "Authentication-Results")], r: "どのドメインの署名が pass したかが大事。業者のメールも d=example.net なら pass する。" },
            { id: "mx-multisig", l: "複数の署名", t: false, ly: "L7", d: "1通のメールに DKIM の署名が2つ以上付くこと。配信サービスと自社の両方が署名する場合などで、受け手は全部を検証する。", s: [RFC(6376, "DKIM")], r: "DMARC はその中に From と揃った pass が1つでもあればよい。" },
          ],
        },
        {
          id: "mx-dmarc", l: "DMARC", ly: "L7",
          r: "From のドメインの _dmarc を引き、SPF か DKIM の pass のドメインが From のドメインと揃っているかを見る。どちらか1つ揃えば pass。",
          rel: ["jp-dmarc", "mta-from"],
          c: [
            { id: "mx-hdrfrom", l: "From のドメインの取り出し", t: false, ly: "L7", v: "From: 経理部 <keiri@example.jp> → example.jp", d: "DMARC の検査の出発点として、From ヘッダーのアドレスからドメインを取り出すこと。From が無い・複数あるなど1つに決まらないメールは、DMARC では判定できない。", s: [RFC(9989, "DMARC")], r: "画面に出る差出人のドメインで _dmarc を引く。業者のメールでも example.jp を取り出す。" },
            { id: "mx-orgdom", l: "組織ドメイン", t: false, ly: "L7", v: "example.jp", d: "relaxed のアライメントで「同じ組織」とみなす基準のドメイン。今の DMARC は DNS の _dmarc を親へたどって決める（DNS Tree Walk。初版はパブリックサフィックスリストを使った）。", s: [RFC(9989, "DMARC"), RFC(7489, "DMARC（初版）")], r: "mail.example.jp も example.jp も組織ドメインは example.jp なので揃うと判定する。" },
            {
              id: "mx-align", l: "アライメント", t: false, ly: "L7", v: "From：example.jp ⇔ SPF：example.net／DKIM：example.net",
              d: "SPF で認証したドメイン、または DKIM の d= のドメインが、From ヘッダーのドメインと揃っていること。",
              s: [RFC(9989, "DMARC")],
              r: "業者のメールは SPF も DKIM も pass だが、どちらも example.net。From の example.jp と揃わないので DMARC は fail。",
              c: [{ id: "mx-relaxed", l: "relaxed と strict", t: false, ly: "L7", v: "relaxed（既定）", d: "アライメントの比べ方。relaxed は同じ組織ドメインなら一致、strict は完全に同じ名前だけを一致とする。", s: [RFC(9989, "DMARC")], r: "本物のメールはどれも example.jp なので、どちらでも揃う。" }],
            },
            { id: "mx-dres", l: "DMARC の結果", t: false, ly: "L7", v: "pass／fail", d: "DMARC の判定の答え。From と揃った SPF か DKIM の pass があれば pass、なければ fail。", s: [RFC(9989, "DMARC")], r: "本物は pass、業者のなりすましは fail。" },
            { id: "mx-disp", l: "処置", t: false, ly: "L7", v: "none・quarantine・reject", d: "DMARC が fail のとき、受信側が実際にどう扱ったか。送る側の方針（p=）を参考に、受信側が自分の判断で決める。", s: [RFC(9989, "DMARC")], r: "example.jp は p=quarantine なので、受け取って迷惑メールフォルダへ入れる。p=reject なら DATA の終わりに 550 で断る。" },
            { id: "mx-ruarec", l: "集約レポートの記録", t: false, ly: "L7", d: "受信側が、ドメインごと・送信元の IP アドレスごとに認証の結果と処置を数えておき、1日分ずつ rua の宛先へ送ること。", s: [RFC(9990, "DMARC の集約レポート")], r: "本物の件数と、業者の 203.0.113.66 からの件数を分けて数える。" },
            { id: "mx-ruf", l: "失敗レポート（ruf）", t: false, ly: "L7", d: "DMARC に失敗したメール1通ごとに、その情報を送る報告。個人情報を含むので送らない受信側も多い。", s: [RFC(9991, "DMARC の失敗レポート")], r: "この受信サーバーは集約レポートだけを送る。" },
          ],
        },
        { id: "mx-arcv", l: "ARC の検証", t: false, ly: "L7", d: "届いたメールの ARC-Seal と ARC-Message-Signature を確かめ、途中の中継者が記録した認証の結果を信頼できるかを判断すること。", s: [RFC(8617, "ARC")], r: "信頼する中継者の鎖が cv=pass なら、DMARC が fail でも中継前の dkim=pass を参考に受信箱へ入れてよい。", rel: ["ml-arc"] },
        {
          id: "mx-authres", l: "Authentication-Results", t: false, ly: "L7", v: "mx.example.com; spf=pass smtp.mailfrom=example.jp; dkim=pass header.d=example.jp header.s=sel2026; dmarc=pass header.from=example.jp",
          d: "受信サーバーが、SPF・DKIM・DMARC などの検査の結果を書いてメールに足すヘッダー。先頭に検査したサーバーの名前（authserv-id）を書く。",
          s: [RFC(8601, "Authentication-Results")],
          r: "結果を書き残し、振り分けの規則やメールソフトの警告がこれを見る。",
          c: [{ id: "mx-strip", l: "偽の結果の削除", t: false, ly: "L7", d: "受け取ったメールに、自分の名前（authserv-id）で書かれた Authentication-Results がすでにあれば消すこと。外から偽の「pass」を書き込まれるのを防ぐ。", s: [RFC(8601, "Authentication-Results")], r: "業者が「mx.example.com; dmarc=pass」と書いて送ってきても、消してから自分の結果を足す。" }],
        },
        {
          id: "mx-filter", l: "迷惑メールフィルター", t: false, ly: "L7",
          d: "送信元の評判・認証の結果・中身の特徴などから、迷惑メールやマルウェア付きのメールを見分けて止める仕組み。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "DMARC が pass でも中身は別。添付ファイルや本文の URL を調べる。",
          c: [
            { id: "mx-malware", l: "マルウェア", ly: "L7", r: "なりすましメールの添付ファイルには、開くと感染するマルウェアが入っていることが多い。" },
            { id: "mx-sandbox", l: "サンドボックス", ly: "L7", r: "定義ファイルにない添付ファイルは、隔離した環境で開いて振る舞いを見る。" },
          ],
        },
      ],
    },
    {
      id: "dcres", l: "リゾルバー", full: "フルサービスリゾルバー（データセンター）", zone: "dc", col: 1, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "192.0.2.53", v6: "2001:db8:c0::53",
      r: "受信サーバーに頼まれて、PTR・SPF・DKIM の公開鍵・DMARC の答えを、東京や業者の権威 DNS サーバーまで聞きに行く。1通で何度も引く。",
      c: [
        { id: "dc-udp", l: "UDP", ly: "L4", v: "UDP 53", r: "ふつうの問い合わせは UDP 53 番。DKIM の長い公開鍵で答えが大きいときは EDNS で大きく受けるか、TCP 53 番に切り替える。", c: [{ id: "hdr-udp", hdr: "udp" }] },
        { id: "dc-edns", l: "EDNS", t: false, ly: "L7", v: "UDP で 1232 バイトまで受けられると知らせる", d: "DNS のメッセージに OPT レコードを足して、UDP で受け取れる大きさや DNSSEC の署名が欲しいこと（DO ビット）を相手に伝える拡張。", s: [RFC(6891, "EDNS(0)")], r: "DKIM の公開鍵や DNSSEC の署名で答えが 512 バイトを超えても、UDP のまま受け取れる。" },
        {
          id: "dc-cache", l: "DNS キャッシュ", ly: "L7",
          r: "引いた答えを覚えておく。同じドメインのメールが続けば、SPF も DMARC もすぐ答えられる。",
          c: [{ id: "dc-ttl", l: "TTL（DNS）", t: false, ly: "L7", v: "例：3600秒", d: "DNS の答えを覚えておいてよい秒数。権威 DNS サーバーの管理者がレコードごとに決める。", s: [RFC(1035, "DNS の仕組み")], r: "SPF や DMARC を書き換えても、古い答えはこの秒数だけ残る。" }],
        },
        { id: "dc-dnssec", l: "DNSSEC", ly: "L7", r: "example.jp の答えの署名を確かめる。検証できた答えだけを受信サーバーに返す。", rel: ["jp-dnssec"], c: [{ id: "dc-poison", l: "キャッシュポイズニング", ly: "L7", r: "偽の SPF や DKIM の公開鍵を覚えさせられると、なりすましが pass してしまう。DNSSEC で防ぐ。" }] },
        { id: "dc-temperr", l: "DNS の一時的な失敗", t: false, ly: "L7", v: "temperror", d: "DNS の問い合わせに答えが返らない・SERVFAIL が返るなど、一時的に引けないこと。SPF・DKIM・DMARC の結果は temperror になる。", s: [RFC(7208, "SPF"), RFC(9989, "DMARC")], r: "受信サーバーは判定を決められないので、451 で送り直してもらう。" },
      ],
    },
    {
      id: "mbox", l: "受信箱サーバー", full: "メールボックスサーバー（imap.example.com）", zone: "dc", col: 2, row: 1, icon: "inbox", t: false,
      v4: "192.0.2.143", v6: "2001:db8:c0::143",
      d: "利用者ごとの受信箱を持ち、IMAP や POP3 で利用者にメールを読ませるサーバー。",
      s: [RFC(9051, "IMAP4rev2")],
      r: "hanako の受信箱と迷惑メールフォルダを持つ。那覇の PC は 993 番でここにつなぐ。",
      c: [
        { id: "mb-mda", l: "MDA（配送）", t: false, ly: "L7", d: "Mail Delivery Agent。MTA から受け取ったメールを、宛先の利用者のメールボックスへ書き込む役。", s: [RFC(5598, "インターネットメールの構成")], r: "受信サーバーから渡されたメールを、規則に従ってフォルダへ書き込む。" },
        { id: "mb-sieve", l: "振り分けの規則（Sieve）", t: false, ly: "L7", v: "if header :contains \"Authentication-Results\" \"dmarc=fail\" { fileinto \"Junk\"; }", d: "メールボックスに入れるときの振り分けを書く言語。ヘッダーの中身を見て、入れるフォルダを決める。", s: [RFC(5228, "Sieve")], r: "受信サーバーが付けた結果を見て、dmarc=fail のメールを Junk フォルダへ入れる。" },
        { id: "mb-store", l: "メールボックス", t: false, ly: "L7", v: "INBOX／Junk", d: "メールサーバーの中にある、利用者ごとのメールの置き場（受信箱やフォルダ）。", s: [RFC(9051, "IMAP4rev2")], r: "本物は INBOX、なりすましは Junk に入る。どちらもサーバーに残る。" },
        { id: "mb-quar", l: "隔離", t: false, ly: "L7", d: "疑わしいメールを利用者の目に触れない場所にとどめ、管理者が確かめてから渡すか消すこと。迷惑メールフォルダより強い扱い。", s: [RFC(9989, "DMARC")], r: "マルウェア付きと判定されたら、迷惑メールフォルダではなく管理者の隔離へ回す。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "core"], ["mta", "authjp"], ["mta", "core"], ["authjp", "core"], ["ml", "core"],
    ["spoof", "core"], ["core", "fw"], ["fw", "mx"], ["fw", "dcres"], ["mx", "dcres"], ["fw", "mbox"], ["mx", "mbox"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "那覇の PC が LAN につながり、受信箱サーバー 192.0.2.143 の 993 番へ IMAPS でつなぐ。ルーターが NAPT で送信元を書き換える。IDLE で新着を待つ。", path: ["pc", "rt", "core", "fw", "mbox"], on: ["pc-addr", "rt-gw", "rt-napt", "pc-imap", "pc-imaps", "pc-idle", "fw-stateful"] },
    { ip: 6, t: "那覇の PC が LAN につながり、受信箱サーバー 2001:db8:c0::143 の 993 番へ IMAPS でつなぐ。NAPT は通らない。IDLE で新着を待つ。", path: ["pc", "rt", "core", "fw", "mbox"], on: ["pc-addr", "rt-gw", "rt-ds", "pc-imap", "pc-imaps", "pc-idle"] },
    { t: "東京の会社で、社員 taro@example.jp が hanako@example.com へのメールを送信サーバーに渡す（流れはシナリオ2）。送信サーバーは Received ヘッダーを足してキューに入れる。", path: ["mta"], on: ["mta-sub", "mta-received", "mta-from", "mta-queue"] },
    { t: "送信サーバーが DKIM で署名する。本文を relaxed で正規化して SHA-256 の値を bh= に入れ、From・To・Subject・Date と合わせて秘密鍵で署名し、DKIM-Signature（d=example.jp・s=sel2026）を足す。", path: ["mta"], on: ["mta-dkim", "mta-dkimhdr", "mta-h", "mta-bh", "mta-sha", "mta-canon", "mta-sel", "mta-priv", "mta-rsa", "mta-ed25519"] },
    { ip: 4, t: "example.com の MX を引いて mx.example.com を得て、その A レコード 192.0.2.25 を得る。", path: ["mta"], on: ["mta-mx"] },
    { ip: 6, t: "example.com の MX を引いて mx.example.com を得て、その AAAA レコード 2001:db8:c0::25 を得る。", path: ["mta"], on: ["mta-mx"] },
    { ip: 4, t: "192.0.2.25 の 25 番へ TCP の SYN を送る。大阪の IX を通ってデータセンターへ入り、ファイアウォールは 25 番の許可ルールで通す。", path: ["mta", "core", "fw", "mx"], pk: [
      { seg: ["mta", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:25", sip: "198.51.100.25", dip: "192.0.2.25", ttl: "64", sport: "41000", dport: "25", "TCP フラグ": "SYN" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:20", sip: "198.51.100.25", dip: "192.0.2.25", ttl: "58", sport: "41000", dport: "25", "TCP フラグ": "SYN", note: "東京から大阪までのルーターの数だけ TTL が減り、MAC は区間ごとに付け替わる。" },
      { seg: ["fw", "mx"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:30", sip: "198.51.100.25", dip: "192.0.2.25", ttl: "57", sport: "41000", dport: "25", "TCP フラグ": "SYN", note: "受信サーバーが見る送信元 198.51.100.25 が、このあと SPF で照らす値になる。" },
    ], on: ["mta-smtp", "mta-25", "core-as", "core-ix", "core-rt", "core-ttl", "fw-filter", "fw-dmz", "mx-tcp", "mx-3way", "mx-port", "mx-ip4hdr"] },
    { ip: 6, t: "2001:db8:c0::25 の 25 番へ TCP の SYN を送る。IPv6 でも道は同じで、変わるのは MAC とホップリミットだけ。", path: ["mta", "core", "fw", "mx"], pk: [
      { seg: ["mta", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:25", sip: "2001:db8:25::25", dip: "2001:db8:c0::25", ttl: "64", sport: "41000", dport: "25", "TCP フラグ": "SYN" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:20", sip: "2001:db8:25::25", dip: "2001:db8:c0::25", ttl: "58", sport: "41000", dport: "25", "TCP フラグ": "SYN", note: "途中のルーターの数だけホップリミットが減る。" },
      { seg: ["fw", "mx"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:30", sip: "2001:db8:25::25", dip: "2001:db8:c0::25", ttl: "57", sport: "41000", dport: "25", "TCP フラグ": "SYN", note: "送信元 2001:db8:25::25 を、このあと SPF の ip6: で照らす。" },
    ], on: ["mta-smtp", "mta-25", "core-as", "core-ix", "core-rt", "core-ttl", "fw-filter", "fw-dmz", "mx-tcp", "mx-3way", "mx-port", "mx-ip6hdr"] },
    { t: "受信サーバーが 220 で挨拶し、EHLO mail.example.jp に拡張の一覧を返す。STARTTLS で TLS に切り替える。ふつうは日和見暗号化で、example.com が MTA-STS を出していれば証明書も確かめる。", path: ["mx", "fw", "core", "mta", "core", "fw", "mx"], on: ["mx-ehlo", "mx-tls", "mx-cert", "mta-starttls", "mta-opp", "mta-mtasts", "mta-tlsrpt", "mx-smtp"] },
    { t: "受信サーバーはつないできた IP アドレスを逆引きし、mail.example.jp を得て、正引きで同じ IP アドレスに戻ることを確かめる。評判（DNSBL）も引く。", path: ["mx", "dcres", "fw", "core", "authjp", "core", "fw", "dcres", "mx"], on: ["mx-iprev", "mx-inaddr", "mx-ip6arpa", "jp-ptr", "jp-a", "jp-aaaa", "mx-rep", "mx-dnsbl", "dcres"] },
    { ip: 4, t: "MAIL FROM:<taro@example.jp> を受け、リゾルバーに example.jp の TXT を頼む。SPF レコードの ip4:198.51.100.25 につないできた IP アドレスが当たるので SPF は pass。", path: ["mx", "dcres", "fw", "core", "authjp", "core", "fw", "dcres", "mx"], pk: [
      { seg: ["mx", "dcres"], dmac: "00:00:5E:00:53:63", smac: "00:00:5E:00:53:60", sip: "192.0.2.25", dip: "192.0.2.53", ttl: "64", sport: "40100", dport: "53", "問い合わせ": "example.jp. TXT", "RD（再帰の要求）": "1" },
      { seg: ["dcres", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:63", sip: "192.0.2.53", dip: "198.51.100.53", ttl: "64", sport: "40053", dport: "53", "問い合わせ": "example.jp. TXT", "RD（再帰の要求）": "0", note: "リゾルバーが自分の問い合わせとして権威 DNS サーバーに聞き直す（反復問い合わせ）。送信元も宛先も変わる。" },
      { seg: ["fw", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:31", sip: "192.0.2.53", dip: "198.51.100.53", ttl: "63", sport: "40053", dport: "53", "問い合わせ": "example.jp. TXT", "RD（再帰の要求）": "0", note: "ファイアウォールはこの問い合わせを覚え、答えだけを通す。" },
      { seg: ["core", "authjp"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:21", sip: "192.0.2.53", dip: "198.51.100.53", ttl: "58", sport: "40053", dport: "53", "問い合わせ": "example.jp. TXT", "RD（再帰の要求）": "0", note: "大阪から東京までのルーターの数だけ TTL が減る。" },
    ], on: ["mx-spf", "mx-spfid", "mx-spfres", "mx-spflimit", "mta-envfrom", "jp-txt", "jp-spf", "jp-ip4", "jp-include", "jp-all", "dc-udp", "dc-cache", "dc-ttl", "fw-stateful"] },
    { ip: 6, t: "MAIL FROM:<taro@example.jp> を受け、example.jp の TXT を引く。つないできた 2001:db8:25::25 が ip6: に当たるので SPF は pass。", path: ["mx", "dcres", "fw", "core", "authjp", "core", "fw", "dcres", "mx"], on: ["mx-spf", "mx-spfid", "mx-spfres", "mx-spflimit", "mta-envfrom", "jp-txt", "jp-spf", "jp-ip6", "jp-include", "jp-all", "dc-udp", "dc-cache", "dc-ttl", "fw-stateful"] },
    { t: "RCPT TO:<hanako@example.com> に 250、DATA でヘッダーと本文を受け取る。受信サーバーは SPF の結果を Received-SPF に残す。", path: ["mta", "core", "fw", "mx"], on: ["mx-smtp", "mx-reply", "mx-rspf"] },
    { t: "DKIM-Signature の d=example.jp・s=sel2026 から sel2026._domainkey.example.jp の TXT を引く。リゾルバーは DNSSEC で答えの署名を確かめてから返す。", path: ["mx", "dcres", "fw", "core", "authjp", "core", "fw", "dcres", "mx"], pk: [
      { seg: ["mx", "dcres"], dmac: "00:00:5E:00:53:63", smac: "00:00:5E:00:53:60", sip: ["192.0.2.25", "2001:db8:c0::25"], dip: ["192.0.2.53", "2001:db8:c0::53"], ttl: "64", sport: "40101", dport: "53", "問い合わせ": "sel2026._domainkey.example.jp. TXT", "RD（再帰の要求）": "1" },
      { seg: ["dcres", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:63", sip: ["192.0.2.53", "2001:db8:c0::53"], dip: ["198.51.100.53", "2001:db8:25::53"], ttl: "64", sport: "40054", dport: "53", "問い合わせ": "sel2026._domainkey.example.jp. TXT", "RD（再帰の要求）": "0", "DO（DNSSEC が欲しい）": "1", note: "リゾルバーが DNSSEC の署名（RRSIG）も一緒に求めて問い合わせ直す。" },
      { seg: ["core", "authjp"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:21", sip: ["192.0.2.53", "2001:db8:c0::53"], dip: ["198.51.100.53", "2001:db8:25::53"], ttl: "58", sport: "40054", dport: "53", "問い合わせ": "sel2026._domainkey.example.jp. TXT", "RD（再帰の要求）": "0", "DO（DNSSEC が欲しい）": "1", note: "答えの公開鍵は 2048 ビットの RSA で長いので、UDP なら EDNS で大きめに受ける。" },
    ], on: ["mx-dkim", "jp-dkimkey", "jp-rotate", "mta-sel", "dc-dnssec", "dc-poison", "jp-dnssec", "dc-udp", "dc-edns"] },
    { t: "受け取った本文のハッシュ値を計算して bh= と照らし、公開鍵で b= の署名を確かめる。どちらも合うので dkim=pass（header.d=example.jp）。", path: ["mx"], on: ["mx-dkim", "mx-bhchk", "mx-dsig", "mx-dkimres", "mx-multisig", "mta-bh", "mta-h"] },
    { t: "From のドメイン example.jp の DMARC レコードを _dmarc.example.jp に引く。SPF の example.jp も DKIM の d=example.jp も From と揃うので DMARC は pass。", path: ["mx", "dcres", "fw", "core", "authjp", "core", "fw", "dcres", "mx"], pk: [
      { seg: ["mx", "dcres"], dmac: "00:00:5E:00:53:63", smac: "00:00:5E:00:53:60", sip: ["192.0.2.25", "2001:db8:c0::25"], dip: ["192.0.2.53", "2001:db8:c0::53"], ttl: "64", sport: "40102", dport: "53", "問い合わせ": "_dmarc.example.jp. TXT", "From のドメイン": "example.jp" },
      { seg: ["dcres", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:63", sip: ["192.0.2.53", "2001:db8:c0::53"], dip: ["198.51.100.53", "2001:db8:25::53"], ttl: "64", sport: "40055", dport: "53", "問い合わせ": "_dmarc.example.jp. TXT", note: "答えはキャッシュになかったので、リゾルバーが権威 DNS サーバーに聞きに行く。" },
      { seg: ["authjp", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:53", sip: ["198.51.100.53", "2001:db8:25::53"], dip: ["192.0.2.53", "2001:db8:c0::53"], ttl: "64", sport: "53", dport: "40055", "答え": "v=DMARC1; p=quarantine; rua=mailto:dmarc-rua@example.jp", note: "帰りは送信元と宛先が入れ替わり、TTL は権威 DNS サーバーが新しく 64 から始める。" },
    ], on: ["mx-dmarc", "mx-hdrfrom", "mx-orgdom", "mx-align", "mx-relaxed", "mx-dres", "jp-dmarc", "jp-p", "jp-sp", "jp-adkim", "jp-t", "mta-from"] },
    { t: "受信サーバーは外から来た偽の Authentication-Results を消してから、spf=pass・dkim=pass・dmarc=pass を書き足す。添付ファイルも検査し、250 を返す。送信サーバーはキューから消す。", path: ["mx", "fw", "core", "mta"], on: ["mx-authres", "mx-strip", "mx-filter", "mx-malware", "mx-sandbox", "mx-reply", "mta-queue"] },
    { t: "MDA が規則に従って INBOX に書き込む。IDLE で待っていた那覇の PC に新着の知らせが届き、利用者が本物のメールを読む。", path: ["mx", "mbox", "fw", "core", "rt", "pc"], on: ["mb-mda", "mb-sieve", "mb-store", "pc-idle", "pc-mua"] },
    { ip: 4, t: "ここからなりすまし。福岡の業者のサーバー 203.0.113.66 が受信サーバーの 25 番につなぐ。家庭のボットは OP25B で直接送れないので、借りたサーバーを使う。DNSBL にはまだ載っていない。", path: ["spoof", "core", "fw", "mx"], pk: [
      { seg: ["spoof", "core"], dmac: "00:00:5E:00:53:23", smac: "00:00:5E:00:53:66", sip: "203.0.113.66", dip: "192.0.2.25", ttl: "64", sport: "52000", dport: "25", "TCP フラグ": "SYN" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:20", sip: "203.0.113.66", dip: "192.0.2.25", ttl: "59", sport: "52000", dport: "25", "TCP フラグ": "SYN", note: "本物と同じように届く。ルーターもファイアウォールも差出人の偽りは見ない。" },
      { seg: ["fw", "mx"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:30", sip: "203.0.113.66", dip: "192.0.2.25", ttl: "58", sport: "52000", dport: "25", "TCP フラグ": "SYN", note: "IP アドレスは偽れない（偽れば TCP の返事が届かない）。偽るのはこのあと送る From。" },
    ], on: ["spoof", "sp-bot", "sp-botnet", "sp-op25b", "mx-rep", "mx-dnsbl", "mx-ip25b", "mx-greylist", "fw-filter"] },
    { ip: 6, t: "ここからなりすまし。福岡の業者のサーバー 2001:db8:bad::66 が受信サーバーの 25 番に IPv6 でつなぐ。DNSBL にはまだ載っていない。", path: ["spoof", "core", "fw", "mx"], on: ["spoof", "sp-bot", "sp-botnet", "sp-op25b", "mx-rep", "mx-dnsbl", "mx-greylist", "fw-filter", "mx-ip6hdr"] },
    { t: "業者は MAIL FROM:<bounce@example.net> と自分のドメインを名乗る。受信サーバーが example.net の SPF を引くと（業者は DNS も同じサーバーに置いた例）、業者のサーバーが載っているので SPF は pass。", path: ["mx", "dcres", "fw", "core", "spoof", "core", "fw", "dcres", "mx"], on: ["mx-spf", "mx-spfid", "mx-spfres", "sp-domain", "sp-spf"] },
    { t: "DATA の中身は From: 経理部 <keiri@example.jp>、件名「振込先変更のお願い」。DKIM の署名は d=example.net なので、検証すると pass。", path: ["spoof", "core", "fw", "mx"], on: ["sp-spoof", "sp-dkim", "sp-soc", "mx-dkimres", "mx-multisig", "pc-bec"] },
    { t: "From のドメイン example.jp の _dmarc を引く（キャッシュにあればすぐ答える）。SPF も DKIM も pass だがどちらも example.net で、From の example.jp と揃わない。DMARC は fail。", path: ["mx", "dcres", "mx"], on: ["mx-dmarc", "mx-hdrfrom", "mx-align", "mx-orgdom", "mx-dres", "jp-dmarc", "dc-cache", "sp-domain"] },
    { t: "example.jp の方針は p=quarantine なので、250 で受け取ったうえで Authentication-Results に dmarc=fail を書く。集約レポートの件数にも数える。", path: ["mx", "fw", "core", "spoof"], on: ["mx-disp", "mx-authres", "mx-reply", "mx-ruarec", "mx-ruf", "jp-p"] },
    { t: "MDA の Sieve の規則が dmarc=fail を見て Junk フォルダへ入れる。添付がマルウェアと判定されれば、管理者の隔離へ回す。", path: ["mx", "mbox"], on: ["mb-mda", "mb-sieve", "mb-store", "mb-quar", "mx-malware"] },
    { t: "那覇の利用者が迷惑メールフォルダを開くと「差出人を確認できませんでした」と出る。ヘッダーを見れば dmarc=fail の理由が分かる。似たドメインで送られたら DMARC では止まらないので、振込の依頼は電話などで確かめる。", path: ["mbox", "fw", "core", "rt", "pc"], on: ["pc-junk", "pc-warn", "pc-hdrview", "pc-bec", "pc-phish", "pc-lookalike", "pc-smime"] },
    { t: "翌日、受信サーバーが前日分の集約レポート（XML を gzip）を dmarc-rua@example.jp へ送る。example.jp の管理者は 203.0.113.66 から自社を名乗るメールが出ていると知り、p=reject に上げる。", path: ["mx", "fw", "core", "mta"], on: ["mx-ruarec", "mta-ruabox", "mta-xml", "jp-ruatag", "jp-p", "jp-t"] },
    { t: "p=reject のあとは、同じなりすましは DATA の終わりに 550 5.7.26 で断られ、利用者の受信箱にも迷惑メールフォルダにも入らない。", path: ["spoof", "core", "fw", "mx", "fw", "core", "spoof"], pk: [
      { seg: ["spoof", "mx"], sip: ["203.0.113.66", "2001:db8:bad::66"], dip: ["192.0.2.25", "2001:db8:c0::25"], sport: "52001", dport: "25", "MAIL FROM": "<bounce@example.net>", "From": "経理部 <keiri@example.jp>", note: "業者が送ってくるメール（DATA の中身まで）。" },
      { seg: ["mx", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:60", sip: ["192.0.2.25", "2001:db8:c0::25"], dip: ["203.0.113.66", "2001:db8:bad::66"], ttl: "64", sport: "25", dport: "52001", "応答": "550 5.7.26 Multiple authentication checks failed", note: "帰りは送信元と宛先が入れ替わる。受け取らないので、バウンスメールも作らない。" },
      { seg: ["core", "spoof"], dmac: "00:00:5E:00:53:66", smac: "00:00:5E:00:53:23", sip: ["192.0.2.25", "2001:db8:c0::25"], dip: ["203.0.113.66", "2001:db8:bad::66"], ttl: "58", sport: "25", dport: "52001", "応答": "550 5.7.26 Multiple authentication checks failed" },
    ], on: ["mx-disp", "mx-reply", "mx-esc", "jp-p", "jp-sp", "mx-dres"] },
  ],

  faults: [
    {
      id: "spf-ip6", l: "SPF に ip6: を書き忘れ、IPv6 で送ると断られる",
      after: 10,
      at: "authjp",
      steps: [
        { t: "送信サーバーが IPv6（2001:db8:25::25）でつないできた。ところが example.jp の SPF レコードは \"v=spf1 ip4:198.51.100.25 -all\" だけで、ip6: がない。どれにも当たらず -all で SPF は fail。", path: ["mx", "dcres", "fw", "core", "authjp", "core", "fw", "dcres", "mx"], on: ["mx-spf", "mx-spfres", "jp-spf", "jp-ip6", "jp-all", "mx-ip6hdr"] },
        { t: "この受信サーバーは SPF の fail で即座に断る設定なので、DKIM と DMARC を見る前に MAIL FROM の段階で 550 5.7.23 を返す。DKIM の署名は正しいのに確かめてもらえない。", path: ["mx", "fw", "core", "mta"], on: ["mx-reply", "mx-esc", "mx-dkim"] },
        { t: "送信サーバーは taro にバウンスメールを返す。taro には「550 5.7.23 SPF validation failed」と書かれた「配送できませんでした」のメールが届く。IPv4 で送ったメールは届くので、相手によって届いたり届かなかったりする。", path: ["mta"], on: ["mta-bounce", "mta-queue"] },
      ],
      check: "バウンスの送信元が IPv6 か、dig TXT example.jp に ip6: があるかを見る。受信側は DMARC の判定まで SPF の fail で断らない設定も検討する（RFC 7489 10.1）。",
    },
    {
      id: "ml-break", l: "メーリングリストが件名を書き換えて DKIM が壊れる",
      after: 4,
      at: "ml",
      steps: [
        { t: "taro が list@example.org に送る。メーリングリストは受け取った時点の dkim=pass を ARC-Authentication-Results に残し、件名に [list] を付け本文にフッターを足して、MAIL FROM を list-bounces@example.org に付け替える。", path: ["mta", "core", "ml"], on: ["ml-subj", "ml-envfrom", "ml-listid", "ml-arc", "ml-aar", "ml-ams", "ml-as"] },
        { t: "メーリングリストから受け取った受信サーバーが検査する。SPF は example.org で pass だが From と揃わない。本文のハッシュ値が bh= と合わず DKIM は fail。DMARC は fail になる。", path: ["ml", "core", "fw", "mx"], on: ["mx-spfid", "mx-bhchk", "mx-dkimres", "mx-align", "mx-dres", "mta-bh"] },
        { t: "ARC-Seal を確かめるが、example.org はこの受信サーバーが信頼する中継者の一覧にない。p=quarantine に従って Junk フォルダへ入れる。", path: ["mx", "mbox"], on: ["mx-arcv", "mx-disp", "mb-sieve", "mx-authres"] },
        { t: "利用者からは「メーリングリストのメールだけ、いつも迷惑メールフォルダに入る」と見える。", path: ["mbox", "fw", "core", "rt", "pc"], on: ["pc-junk", "pc-warn", "pc-hdrview"] },
      ],
      check: "Authentication-Results の dkim=fail（body hash did not verify）と ARC のヘッダーを見る。リストで件名とフッターを変えないか、From をリストのアドレスに書き換える。",
    },
    {
      id: "dns-timeout", l: "受信側のリゾルバーが答えず、判定が temperror になる",
      after: 10,
      at: "dcres",
      steps: [
        { t: "MAIL FROM を受けて example.jp の TXT を頼むが、リゾルバーが止まっていて答えが返らない。受信サーバーは数秒待って問い合わせを送り直す。", path: ["mx", "dcres"], on: ["mx-spf", "dc-temperr", "dc-udp"] },
        { t: "SPF の結果は temperror。判定を決められないので、断りも受け取りもせず 451 4.7.24（SPF の検査の一時的な失敗）を返す。", path: ["mx", "fw", "core", "mta"], on: ["mx-spfres", "mx-reply", "mx-esc", "dc-temperr"] },
        { t: "4xx なので送信サーバーはキューに残し、間隔を空けて再試行する。リゾルバーが直れば届くが、利用者には数十分から数時間遅れて届き、taro には「まだ配送できていません」という遅延の通知が来ることもある。", path: ["mta"], on: ["mta-queue", "mta-bounce"] },
      ],
      check: "受信サーバーで dig @192.0.2.53 TXT example.jp が返るか、メールのログの temperror と 451 4.7.24 を見る。",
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
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。SMTP は TCP、DNS はふつう UDP。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "198.51.100.25（本物の送信サーバー）か 203.0.113.66（業者）。SPF はこの値で照らす。"], ["宛先IPアドレス", 32, "192.0.2.25（受信サーバー）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:25::25（本物）か 2001:db8:bad::66（業者）。SPF は ip6: の機構で照らす。"], ["宛先IPアドレス", 128, "2001:db8:c0::25（受信サーバー）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "41000（送信サーバーが選んだ空き番号）。"], ["宛先ポート", 16, "25（サーバーどうしの SMTP）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "問い合わせる側が選んだ番号（40053 など）。"], ["宛先ポート", 16, "DNS は 53。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    dkim: {
      title: "DKIM-Signature のタグ（文字の欄なので長さは決まっていない）", src: [RFC(6376, "DKIM")],
      fields: [
        ["v=", 0, "版。1。"], ["a=", 0, "署名の方式。rsa-sha256（または ed25519-sha256）。"],
        ["c=", 0, "ヘッダーと本文の正規化。relaxed/relaxed。"], ["d=", 0, "署名したドメイン。example.jp。DMARC は From のドメインとこれを比べる。"],
        ["s=", 0, "セレクター。sel2026。公開鍵は sel2026._domainkey.example.jp にある。"], ["h=", 0, "署名に入れたヘッダーの名前。from:to:subject:date（From は必須）。"],
        ["bh=", 0, "正規化した本文のハッシュ値（Base64）。"], ["t=", 0, "署名した時刻（省略できる）。x= を付ければ署名の期限も書ける。"],
        ["b=", 0, "署名そのもの（Base64）。b= 自身を空にしたこのヘッダーと h= のヘッダーから計算する。"],
      ],
    },
    dmarc: {
      title: "DMARC レコードのタグ（文字の欄なので長さは決まっていない）", src: [RFC(9989, "DMARC"), RFC(9990, "DMARC の集約レポート")],
      fields: [
        ["v=", 0, "版。DMARC1。必ず最初に書く。"], ["p=", 0, "方針。none・quarantine・reject。ここでは quarantine。"],
        ["sp=", 0, "サブドメインの方針（省略すると p= と同じ）。"], ["np=", 0, "DNS に存在しないサブドメインの方針（省略すると sp= か p= と同じ）。"],
        ["adkim=", 0, "DKIM のアライメント。r（relaxed、既定）か s（strict）。"], ["aspf=", 0, "SPF のアライメント。r（既定）か s。"],
        ["rua=", 0, "集約レポートの送り先。mailto:dmarc-rua@example.jp。"], ["ruf=", 0, "失敗レポートの送り先（省略できる）。"],
        ["t=", 0, "テストモード。y なら受信側は1段ゆるく扱う。既定は n。"],
      ],
    },
  },
};
