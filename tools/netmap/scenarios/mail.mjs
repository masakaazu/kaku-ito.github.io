/*
  シナリオ2：沖縄の PC から taro@example.jp が hanako@example.com へメールを送り、相手が受け取る

  書き方（build.mjs が common/netmap/mail.json に変える）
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
  RFC 3849 の 2001:db8::/32、RFC 2606 の example.jp に準じた名前と example.com）を使う。
  送る側のドメイン example.jp はプロバイダのもの、受ける側の example.com は相手の会社のもの、という仮の例。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });

export default {
  id: "mail",
  order: 2,
  title: "メールを送って、相手が受け取る",
  lead: "那覇の自宅の PC から taro@example.jp が hanako@example.com へメールを送り、大阪のデータセンターのメールサーバーに届いて、相手が IMAP で読むまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "ispnet", label: "プロバイダの回線", place: "okinawa", line: 0 },
    { id: "ispmail", label: "プロバイダのメールと DNS", place: "tokyo", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "dc", label: "相手のデータセンター", place: "osaka", line: 0 },
    { id: "office", label: "相手の会社", place: "osaka", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（送る人は那覇、プロバイダのメールサーバーと IX は東京・大手町あたり、
     相手のドメインのメールサーバーは大阪のデータセンター）。lab は場所の名前を点の左（left）か下（below）に出すか */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "送る人の自宅とプロバイダの回線", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京・大手町", sub: "プロバイダのメールサーバーと IX", lon: 139.77, lat: 35.69, lab: "left" },
      { id: "osaka", label: "大阪", sub: "相手のデータセンターと会社", lon: 135.5, lat: 34.69, lab: "below" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    // 本土の基幹回線（宮崎→大阪→東京）
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    // 場所の組ごとの道。沖縄〜東京は海底ケーブルと基幹回線、東京〜大阪は基幹回線の東側を通る
    routes: [
      { from: "okinawa", to: "tokyo", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
      { from: "tokyo", to: "osaka", pts: [[139.6, 35.62], [137.0, 35.1], [135.6, 34.72]] },
    ],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(5321, "SMTP"), RFC(5322, "メールの形式"), RFC(6409, "メールのサブミッション"), RFC(3207, "SMTP の STARTTLS"),
    RFC(4954, "SMTP AUTH"), RFC(4616, "SASL PLAIN"), RFC(8314, "メールの暗黙の TLS"), RFC(2045, "MIME"),
    RFC(5598, "インターネットメールの構成"), RFC(7208, "SPF"), RFC(6376, "DKIM"), RFC(9989, "DMARC"),
    RFC(8601, "Authentication-Results"), RFC(8461, "MTA-STS"), RFC(7672, "SMTP の DANE"), RFC(8617, "ARC"), RFC(7435, "日和見セキュリティ"), RFC(6647, "グレーリスティング"),
    RFC(3464, "配送状態通知"), RFC(9051, "IMAP4rev2"), RFC(1939, "POP3"), RFC(1035, "DNS の仕組み"),
    RFC(8446, "TLS 1.3"), RFC(9293, "TCP"), RFC(768, "UDP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"), RFC(4271, "BGP-4"),
  ],
  devices: [
    /* ---------------- 自宅LAN（那覇） ---------------- */
    {
      id: "pc", l: "PC", full: "PC（メールソフト）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。メールソフトがメールを書いて送る・受け取る役（MUA）になり、OS がその下の TCP/IP の処理をする。",
      s: [RFC(5598, "インターネットメールの構成")],
      r: "このシナリオの出発点。taro@example.jp として、hanako@example.com 宛てのメールを書いて送る。",
      c: [
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1::10",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(791, "IPv4")],
          r: "LAN につないだとき DHCP（IPv6 は RA）でもらう。流れはシナリオ1と同じ。",
          c: [
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "メールサーバーは LAN の外なので、パケットはまずルーターへ渡す。", rel: ["rt-napt"] },
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "192.168.1.1", v6: "2001:db8:1::1", r: "送信サーバー smtp.example.jp の IP アドレスを調べる先。ルーターがプロバイダのリゾルバーへ取り次ぐ。", rel: ["resolver"] },
          ],
        },
        {
          id: "pc-mua", l: "メールソフト（MUA）", t: false, ly: "L7",
          d: "Mail User Agent。利用者がメールを書き、送り、読むためのソフト。送るときはメールを MSA（サブミッションサーバー）へ渡す。",
          s: [RFC(5598, "インターネットメールの構成")],
          r: "宛先・件名・本文を受け取り、メールの形に整えて送信サーバーへ渡す。宛先のメールサーバーへ直接は送らない。",
          c: [
            {
              id: "pc-account", l: "送信サーバーの設定", t: false, ly: "L7", v: "smtp.example.jp・587番・STARTTLS・認証あり",
              d: "メールソフトに登録する、送信に使うサーバーの名前・ポート番号・暗号化の方式・認証の有無の組。",
              s: [RFC(6409, "メールのサブミッション")],
              r: "プロバイダが案内する値を入れておく。毎回ここに書いたサーバーへ送る。",
              rel: ["jp-a", "smtp-sub"],
            },
          ],
        },
        {
          id: "pc-msg", l: "メッセージの形式", t: false, ly: "L7",
          d: "メールの中身の書き方。「名前: 値」のヘッダーの行が並び、空行のあとに本文が続く。",
          s: [RFC(5322, "メールの形式")],
          r: "メールソフトが書いた内容をこの形にまとめる。あとで DATA の中身として送る。",
          c: [
            {
              id: "pc-hdr", l: "メールヘッダー", t: false, ly: "L7", v: "From・To・Subject・Date・Message-ID",
              d: "メールの先頭に並ぶ「名前: 値」の行。差出人・宛先・件名・日時など、画面に出る情報を運ぶ。",
              s: [RFC(5322, "メールの形式")],
              r: "メールソフトが作る。途中のメールサーバーは Received や DKIM-Signature を上に足していく。",
              c: [
                {
                  id: "pc-from", l: "Fromヘッダー", t: false, ly: "L7", v: "From: Taro <taro@example.jp>",
                  d: "メールを書いた人を表すヘッダー。受け取った人のメールソフトに差出人として表示される。",
                  s: [RFC(5322, "メールの形式")],
                  r: "画面に出る差出人。DMARC はこのドメイン example.jp を守る対象にする。",
                  rel: ["mx-align"],
                },
                {
                  id: "pc-msgid", l: "Message-ID", t: false, ly: "L7", v: "<20261221.1234@example.jp>",
                  d: "メール1通ごとに付ける、世界で重ならない識別子。返信のつながりや重複の判定に使う。",
                  s: [RFC(5322, "メールの形式")],
                  r: "メールソフト（または送信サーバー）が付ける。返信は In-Reply-To でこれを指す。",
                },
              ],
            },
            {
              id: "pc-mime", l: "MIME", ly: "L7",
              r: "日本語の本文や添付ファイルを、メールで送れる文字の並びに変えて入れる。",
              c: [
                { id: "pc-ctype", l: "Content-Type", t: false, ly: "L7", v: "multipart/mixed（本文 text/plain; charset=UTF-8 と添付）", d: "MIME で、中身が何のデータか（文字・画像・複数の部分の組など）と文字コードを表すヘッダー。", s: [RFC(2045, "MIME")], r: "本文と添付ファイルを別の部分に分け、それぞれの種類を書く。" },
                { id: "pc-b64", l: "Base64", t: false, ly: "L7", d: "3バイトのデータを英数字と + / の64種類の文字4つで表す符号化。画像などのバイナリーを文字だけで運べる。", s: [RFC(2045, "MIME")], r: "添付ファイルを Base64 にする。大きさは約4/3倍になる。" },
              ],
            },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "SMTP は TCP の上で動く。まず送信サーバーの 587 番と接続を作る。",
          rel: ["smtp-sub"],
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で接続ができてから、サーバーの挨拶（220）が来る。" },
            {
              id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 587",
              r: "宛先はサブミッションポート 587 番。PC 側は OS が選んだ空き番号。",
              c: [{ id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "下の図で、宛先ポート 587 がどこに入るかを確かめる。", c: [{ id: "hdr-tcp", hdr: "tcp" }] }],
            },
            {
              id: "pc-encap", l: "カプセル化", ly: "L3",
              r: "SMTP → TLS → TCP → IP → Ethernet の順に包んで送り出す。",
              c: [
                { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く欄。送信元と宛先の IP アドレス、TTL、中身のプロトコルなどが入る。", s: [RFC(791, "IPv4")], r: "送信元 192.168.1.10、宛先 198.51.100.25（送信サーバー）。ルーターの NAPT で送信元だけ変わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
                { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの基本ヘッダー。送信元と宛先の IPv6 アドレス、ホップリミットなどが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::10、宛先 2001:db8:25::25。端から端まで変わらない。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
              ],
            },
          ],
        },
        {
          id: "pc-smtp", l: "SMTP", ly: "L7",
          r: "メールソフトと送信サーバーの間も SMTP。コマンドを1行ずつ送り、3けたの応答コードを受け取る。",
          c: [
            {
              id: "pc-ehlo", l: "EHLO", t: false, ly: "L7", v: "EHLO [192.168.1.10]",
              d: "SMTP の最初のコマンド。自分の名前を名乗り、サーバーが使える拡張機能の一覧を返してもらう。",
              s: [RFC(5321, "SMTP")],
              r: "挨拶のあとに送り、STARTTLS や AUTH が使えるかを確かめる。",
              c: [{ id: "pc-ext", l: "拡張の一覧", t: false, ly: "L7", v: "250-STARTTLS／250-AUTH PLAIN／250-SIZE", d: "EHLO への応答に並ぶ、サーバーが使える SMTP の拡張機能の名前。", s: [RFC(5321, "SMTP")], r: "暗号化の前は STARTTLS だけを見せ、AUTH は暗号化のあとに見せるサーバーが多い。" }],
            },
            {
              id: "pc-envelope", l: "エンベロープ", t: false, ly: "L7",
              d: "SMTP のコマンドで伝える送信者と宛先。手紙の封筒にあたり、中身のヘッダー（From・To）とは別のもの。",
              s: [RFC(5321, "SMTP")],
              r: "メールサーバーは中身ではなく、この封筒の宛先を見て配送する。",
              c: [
                { id: "pc-mailfrom", l: "MAIL FROM", t: false, ly: "L7", v: "MAIL FROM:<taro@example.jp>", d: "エンベロープの送信者を伝える SMTP のコマンド。届かなかったときのエラーの通知はここへ返る。", s: [RFC(5321, "SMTP")], r: "SPF はこのアドレスのドメインで検査する。", rel: ["mx-envfrom", "smtp-bounce"] },
                { id: "pc-rcptto", l: "RCPT TO", t: false, ly: "L7", v: "RCPT TO:<hanako@example.com>", d: "エンベロープの宛先を伝える SMTP のコマンド。宛先が複数なら繰り返す。", s: [RFC(5321, "SMTP")], r: "送信サーバーは @ の右の example.com を見て、配送先を探す。", rel: ["smtp-mxq"] },
                { id: "pc-data", l: "DATA", t: false, ly: "L7", d: "メールの中身（ヘッダーと本文）を送り始める SMTP のコマンド。「.」だけの行で終わりを表す。", s: [RFC(5321, "SMTP")], r: "354 の応答のあと中身を流し、最後に「.」の行を送る。" },
              ],
            },
            { id: "pc-reply", l: "応答コード", t: false, ly: "L7", v: "220・250・354・235・535", d: "SMTP のサーバーが返す3けたの数字。2xx は成功、3xx は続きを待つ、4xx は一時的な失敗、5xx は恒久的な失敗。", s: [RFC(5321, "SMTP")], r: "メールソフトは数字を見て次の動作を決める。250 で受付完了。" },
          ],
        },
        {
          id: "pc-starttls", l: "STARTTLS", ly: "TLS",
          r: "平文でつないだ 587 番のまま、STARTTLS のコマンドで TLS に切り替える。パスワードを送る前に暗号化する。",
          rel: ["smtp-sub"],
          c: [
            {
              id: "pc-tlshs", l: "TLS のハンドシェイク", t: "TLS", ly: "TLS",
              r: "220 Ready のあと ClientHello から TLS 1.3 のやり取りを始め、鍵を決める。",
              c: [
                { id: "pc-certchk", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：smtp.example.jp", r: "設定したサーバー名 smtp.example.jp の証明書かを確かめ、偽のサーバーにパスワードを渡さない。" },
                { id: "pc-tlsrec", l: "TLS レコード", t: false, ly: "TLS", d: "TLS が送るデータの1かたまり。5バイトのヘッダー（種類・版・長さ）のあとに暗号化した中身が続く。", s: [RFC(8446, "TLS 1.3")], r: "これ以降の SMTP のコマンドは、すべて TLS レコードの中に入る。", c: [{ id: "hdr-tls", hdr: "tls" }] },
              ],
            },
            { id: "pc-ehlo2", l: "EHLO のやり直し", t: false, ly: "L7", d: "STARTTLS で暗号化したあと、クライアントはもう一度 EHLO を送る。サーバーもクライアントも、暗号化の前に知ったことは捨てる。", s: [RFC(3207, "SMTP の STARTTLS")], r: "暗号化の前の一覧は書き換えられているかもしれないので、もう一度聞く。今度は AUTH が並ぶ。" },
          ],
        },
        {
          id: "pc-auth", l: "SMTP-AUTH", ly: "L7",
          r: "契約者の ID とパスワードでサーバーに名乗る。認証した人のメールだけを外へ中継させる。",
          rel: ["smtp-relayctl"],
          c: [
            { id: "pc-plain", l: "AUTH PLAIN", t: false, ly: "L7", v: "AUTH PLAIN AHRhcm8A…", d: "ID とパスワードを Base64 にしてそのまま送る SASL の認証方式。暗号ではないので、TLS の中でだけ使う。", s: [RFC(4616, "SASL PLAIN"), RFC(4954, "SMTP AUTH")], r: "TLS の中で送る。成功なら 235、失敗なら 535 が返る。" },
            { id: "pc-oauth", l: "OAuth", ly: "L7", v: "AUTH OAUTHBEARER …", r: "大手のメールサービスでは、パスワードの代わりに OAuth のアクセストークンで認証する方式（SASL の OAUTHBEARER など）も使う。" },
            { id: "pc-popbefore", l: "POP before SMTP", ly: "L7", r: "SMTP-AUTH が広まる前の古いやり方。ここでは使わず、SMTP の中で SMTP-AUTH で名乗る。" },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。DHCP サーバー・NAPT・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAPT")],
      r: "家の LAN の出口。メールのパケットもここを通ってプロバイダへ出る。",
      c: [
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 → 203.0.113.5:61001",
          r: "外へ出るとき送信元を書き換え、返事が来たら元に戻す。IPv6 では書き換えない。",
          c: [{ id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5", r: "プロバイダが契約者に貸す、動的に変わることがあるアドレス。送信サーバーからはこの送信元に見える。", rel: ["isp-dyn"] }],
        },
      ],
    },

    /* ---------------- プロバイダの回線（那覇） ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター（沖縄）", zone: "ispnet", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家からのパケットを受け、海底ケーブルと基幹回線を通るプロバイダの網で東京のメールサーバーへ運ぶ。",
      c: [
        {
          id: "isp-op25b", l: "OP25B", ly: "L4",
          r: "契約者の回線から外部のメールサーバーの 25 番への接続を止める。PC が迷惑メールを直接ばらまけないようにするため。587 番は止めない。",
          rel: ["smtp-sub", "smtp-25"],
          c: [
            { id: "isp-dyn", l: "動的IPアドレス", t: false, ly: "L3", v: "203.0.113.5", d: "接続のたびに変わることがある、プロバイダが一時的に貸す IP アドレス。家庭向けの回線で使う。", s: [{ label: "JPNIC「インターネット用語1分解説：OP25Bとは」", href: "https://www.nic.ad.jp/ja/basics/terms/op25b.html" }], r: "このアドレスから外への 25 番は通らない。だからメールソフトはプロバイダの送信サーバーの 587 番へ送る。" },
            { id: "isp-ip25b", l: "IP25B", ly: "L4", r: "受ける側の考え方。ほかのプロバイダの動的 IP アドレスからの 25 番を断る。このシナリオでは送るのがプロバイダのサーバーなので当たらない。" },
          ],
        },
      ],
    },

    /* ---------------- プロバイダのメールと DNS（東京） ---------------- */
    {
      id: "smtp", l: "送信サーバー", full: "プロバイダの送信メールサーバー（smtp.example.jp）", zone: "ispmail", col: 0, row: 1, icon: "mail-forward", t: "MTA",
      v4: "198.51.100.25", v6: "2001:db8:25::25",
      r: "契約者のメールを 587 番で受け付け（MSA）、相手のドメインのメールサーバーへ 25 番で届ける（MTA）。",
      c: [
        {
          id: "smtp-sub", l: "サブミッションポート", ly: "L4", v: "TCP 587",
          r: "契約者のメールソフトからの送信を受ける口。SMTP-AUTH で認証できた人のメールだけを受け付ける。",
          rel: ["pc-auth", "isp-op25b"],
          c: [
            { id: "smtp-465", l: "465番（暗黙の TLS）", t: false, ly: "TLS", v: "TCP 465", d: "つないだ瞬間から TLS で話すサブミッションの口。STARTTLS で途中から切り替える 587 番より、こちらを使うよう勧められている。", s: [RFC(8314, "メールの暗黙の TLS")], r: "プロバイダによっては 465 番も開けている。どちらでも中身は同じ SMTP。" },
            { id: "smtp-relayctl", l: "第三者中継", ly: "L7", r: "認証した契約者のメールだけを外へ中継する。誰のメールでも中継すると迷惑メールの踏み台になる。" },
          ],
        },
        {
          id: "smtp-dkim", l: "DKIM 署名", t: "DKIM", ly: "L7",
          r: "外へ送る前に、example.jp の秘密鍵でメールに署名を付ける。受け手は DNS の公開鍵で確かめる。",
          rel: ["mx-dkim", "jp-dkimkey"],
          c: [
            {
              id: "smtp-dkimhdr", l: "DKIM-Signature", t: false, ly: "L7", v: "v=1; a=rsa-sha256; c=relaxed/relaxed; d=example.jp; s=sel1; h=from:to:subject:date; bh=…; b=…",
              d: "DKIM の署名を入れるヘッダー。署名したドメイン（d=）、鍵の名前（s=）、署名の対象のヘッダー（h=）、本文のハッシュ値（bh=）、署名（b=）などを書く。",
              s: [RFC(6376, "DKIM")],
              r: "送信サーバーがメールの先頭に足す。メールソフトから見えないところで付く。",
              c: [
                { id: "smtp-sha", l: "SHA-256", ly: "L7", r: "本文を SHA-256 にかけた値を bh= に入れる。本文が1文字でも変われば検証に失敗する。" },
                { id: "smtp-canon", l: "正規化", t: false, ly: "L7", v: "c=relaxed/relaxed", d: "署名と検証の前に、空白の数やヘッダー名の大文字小文字などを決まった形にそろえること。simple と relaxed の2つがある。", s: [RFC(6376, "DKIM")], r: "途中のサーバーが空白を直しても署名が壊れないよう、relaxed でそろえてから計算する。" },
                { id: "smtp-selector", l: "セレクター", t: false, ly: "L7", v: "s=sel1", d: "DKIM で、どの公開鍵を使うかを表す名前。公開鍵は <セレクター>._domainkey.<ドメイン> の TXT に置く。", s: [RFC(6376, "DKIM")], r: "受け手に sel1._domainkey.example.jp を引けばよいと教える。鍵を替えるときは新しいセレクターを使う。" },
              ],
            },
            { id: "smtp-privkey", l: "秘密鍵と公開鍵", ly: "L7", r: "秘密鍵はこの送信サーバーだけが持ち、署名に使う。公開鍵は example.jp の DNS に載せる。", rel: ["jp-dkimkey"] },
          ],
        },
        {
          id: "smtp-queue", l: "メールキュー", t: false, ly: "L7",
          d: "MTA が受け付けたメールを、配送が終わるまでためておく場所。届けられなければ、ここに残して後でやり直す。",
          s: [RFC(5321, "SMTP")],
          r: "250 で受け付けた時点で、配送の責任はこのサーバーに移る。キューから順に送り出す。",
          c: [
            {
              id: "smtp-retry", l: "再試行", t: false, ly: "L7",
              d: "相手が 4xx（一時的な失敗）を返したり、つながらなかったりしたとき、間を空けて送り直すこと。間隔は30分以上、あきらめるまで4〜5日以上が目安。",
              s: [RFC(5321, "SMTP")],
              r: "相手がグレーリスティングで一度断っても、しばらくして送り直せば受け取ってもらえる。",
              rel: ["mx-greylist"],
              c: [{ id: "smtp-bounce", l: "バウンスメール", t: false, ly: "L7", d: "配送できなかったことを知らせるメール。エンベロープの送信者（MAIL FROM）宛てに返す。形式は配送状態通知（DSN）で決まっている。", s: [RFC(5321, "SMTP"), RFC(3464, "配送状態通知")], r: "5xx で断られたときや、再試行の期限を過ぎたとき、taro@example.jp に届かなかったことを知らせる。" }],
            },
          ],
        },
        {
          id: "smtp-mxq", l: "MX の検索", t: false, ly: "L7",
          d: "MTA が宛先の @ の右のドメインの MX レコードを DNS で引き、配送先のメールサーバーを決めること。優先度の数が小さいものから試す。",
          s: [RFC(5321, "SMTP")],
          r: "example.com の MX を引き、mx.example.com へ送ればよいと知る。",
          rel: ["com-mx", "resolver"],
          c: [{ id: "smtp-implicitmx", l: "暗黙の MX", t: false, ly: "L7", d: "ドメインに MX レコードがないとき、そのドメインの A・AAAA レコードのアドレスを優先度 0 の MX とみなして送ること。", s: [RFC(5321, "SMTP")], r: "example.com には MX があるので、今回は使わない。" }],
        },
        {
          id: "smtp-relay", l: "SMTP の中継", t: "SMTP", ly: "L7",
          r: "相手の受信サーバーへ、メールソフトと同じ SMTP の手順（EHLO・MAIL FROM・RCPT TO・DATA）で届ける。こんどは送信サーバーがクライアント役。",
          rel: ["mx-smtp"],
          c: [
            { id: "smtp-25", l: "25番ポート", t: false, ly: "L4", v: "TCP 25", d: "メールサーバーどうしが SMTP でメールを受け渡すときのポート番号。", s: [RFC(5321, "SMTP")], r: "サーバーどうしの配送は 25 番。認証はなく、受け手は SPF などで相手を見極める。" },
            {
              id: "smtp-tls", l: "SMTP over TLS", ly: "TLS",
              r: "相手が EHLO で STARTTLS を見せたら、25 番のまま暗号化してから中身を送る。",
              c: [
                { id: "smtp-opp", l: "日和見暗号化", t: false, ly: "TLS", d: "相手が対応していれば暗号化し、対応していなければ平文のまま送るやり方。証明書を厳しく確かめないことが多く、途中で STARTTLS を消されると気づけない。", s: [RFC(7435, "日和見セキュリティ"), RFC(3207, "SMTP の STARTTLS")], r: "サーバーどうしの STARTTLS はふつうこれ。暗号化できなくても配送はあきらめない。" },
                { id: "smtp-dane", l: "DANE", t: false, ly: "TLS", v: "_25._tcp.mx.example.com TLSA 3 1 1 …", d: "受信サーバーの証明書（または公開鍵）のハッシュ値を DNSSEC で署名した TLSA レコードに載せ、送信側がそれと照らし合わせて確かめる仕組み。", s: [RFC(7672, "SMTP の DANE")], r: "example.com が DNSSEC と TLSA を用意していれば、STARTTLS を消されたり偽の証明書を出されたりしても気づける。", rel: ["dcres-dnssec"] },
                { id: "smtp-mtasts", l: "MTA-STS", t: false, ly: "TLS", d: "受信側のドメインが「TLS で、正しい証明書でだけ送って」という方針を HTTPS で公開し、送信側に守らせる仕組み。", s: [RFC(8461, "MTA-STS")], r: "example.com が方針を出していれば、証明書を確かめられないときは送らずに再試行する。" },
              ],
            },
            { id: "smtp-received", l: "Receivedヘッダー", t: false, ly: "L7", v: "Received: from [203.0.113.5] by smtp.example.jp …", d: "メールを受け取った SMTP サーバーが、どこから受け取ったかと時刻を先頭に足すヘッダー。通った道の記録になる。", s: [RFC(5321, "SMTP")], r: "受け付けたときに足す。受信サーバーも同じように1行足す。" },
          ],
        },
      ],
    },
    {
      id: "resolver", l: "リゾルバー", full: "フルサービスリゾルバー（プロバイダ）", zone: "ispmail", col: 1, row: 1, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "198.51.100.53", v6: "2001:db8:53::53",
      r: "プロバイダの DNS サーバー。PC からは送信サーバーの名前を、送信サーバーからは相手のドメインの MX を頼まれる。",
      c: [
        { id: "res-recursive", l: "再帰問い合わせ", ly: "L7", r: "PC や送信サーバーから「最後まで調べて答えて」と頼まれる。" },
        { id: "res-iter", l: "反復問い合わせ", ly: "L7", r: "ルート → .com → example.com の権威 DNS サーバーと、教えられた次の相手へ自分で聞きに行く（流れはシナリオ1と同じ）。", rel: ["com-mx"] },
        { id: "res-cache", l: "DNS キャッシュ", ly: "L7", r: "引いた MX などを覚えておき、同じドメイン宛てのメールが続けばすぐ答える。", c: [{ id: "res-ttl", l: "TTL（DNS）", ly: "L7", v: "3600", r: "example.com の管理者が決めた秒数だけ覚えておく。" }] },
        {
          id: "res-dnsmsg", l: "DNSメッセージ", t: false, ly: "L7",
          d: "DNS の問い合わせと答えの入れ物。12バイトのヘッダーのあとに、質問・答え・権威・追加の4つの部分が続く。",
          s: [RFC(1035, "DNS の仕組み")],
          r: "質問の部分に「example.com の MX」のように名前と型を入れて送る。",
          c: [
            {
              id: "res-port", l: "DNS のポート", ly: "L4", v: "UDP 53",
              r: "ふつうは UDP 53 番。答えが大きいときは TCP 53 番に切り替える。",
              c: [
                { id: "res-udphdr", l: "UDPヘッダー", t: false, ly: "L4", d: "UDP データグラムの先頭に付く8バイトの欄。ポート番号・長さ・チェックサムだけで、再送はしない。", s: [RFC(768, "UDP")], r: "DNS の問い合わせは1往復で済むので UDP を使う。", c: [{ id: "hdr-udp", hdr: "udp" }] },
                { id: "res-dnshdr", l: "DNS ヘッダー", ly: "L7", r: "ID で問い合わせと答えを組にし、RD（再帰してほしい）や RCODE（結果）の印を見る。", c: [{ id: "hdr-dns", hdr: "dns" }] },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "authjp", l: "権威DNS", full: "権威 DNS サーバー（example.jp）", zone: "ispmail", col: 1, row: 0, icon: "address-book", t: "権威 DNS サーバー",
      r: "送る側のドメイン example.jp の情報を持つ。受信サーバーはここに SPF・DKIM・DMARC の答えを聞きに来る。",
      c: [
        { id: "jp-a", l: "Aレコード", full: "A レコード（smtp）", ly: "L7", ip: 4, v: "smtp.example.jp. IN A 198.51.100.25", r: "メールソフトが送信サーバーの IPv4 アドレスを知るために引く。" },
        { id: "jp-aaaa", l: "AAAAレコード", full: "AAAA レコード（smtp）", ly: "L7", ip: 6, v: "smtp.example.jp. IN AAAA 2001:db8:25::25", r: "メールソフトが送信サーバーの IPv6 アドレスを知るために引く。" },
        {
          id: "jp-txt", l: "TXT レコード", ly: "L7",
          r: "メールの送信ドメイン認証の情報は、どれも TXT レコードに文字で書く。",
          c: [
            {
              id: "jp-spfrec", l: "SPF レコード", t: false, ly: "L7", v: "example.jp. IN TXT \"v=spf1 ip4:198.51.100.0/24 ip6:2001:db8:25::/48 -all\"",
              d: "そのドメインのメールを送ってよいサーバーの IP アドレスを書いた TXT レコード。v=spf1 で始まる。",
              s: [RFC(7208, "SPF")],
              r: "「example.jp のメールは 198.51.100.0/24 からしか出さない」と宣言している。",
              c: [{ id: "jp-spfall", l: "-all と ~all", t: false, ly: "L7", v: "-all", d: "SPF レコードの最後に置く、どれにも当てはまらない送信元の扱い。-all は fail（認めない）、~all は softfail（たぶん認めない）。", s: [RFC(7208, "SPF")], r: "ほかの IP アドレスから来た example.jp のメールは fail にしてよい、という意味。" }],
            },
            { id: "jp-dkimkey", l: "DKIM の公開鍵", t: false, ly: "L7", v: "sel1._domainkey.example.jp. IN TXT \"v=DKIM1; k=rsa; p=MIIB…\"", d: "DKIM の署名を確かめるための公開鍵を載せた TXT レコード。セレクターの名前の下に置く。", s: [RFC(6376, "DKIM")], r: "受信サーバーはこの公開鍵で b= の署名を確かめる。", rel: ["smtp-privkey"] },
            { id: "jp-dmarcrec", l: "DMARC レコード", t: false, ly: "L7", v: "_dmarc.example.jp. IN TXT \"v=DMARC1; p=reject; rua=mailto:dmarc@example.jp\"", d: "ドメインの DMARC の方針を書いた TXT レコード。_dmarc.<ドメイン> に置き、v=DMARC1 で始まる。", s: [RFC(9989, "DMARC")], r: "認証に失敗した example.jp のメールは拒否して、結果の集計を dmarc@example.jp へ送ってほしい、という意味。" },
          ],
        },
        { id: "jp-ptr", l: "PTRレコード", ly: "L7", v: "25.100.51.198.in-addr.arpa. IN PTR smtp.example.jp.", r: "送信サーバーの IP アドレスから名前を引けるようにしておく。198.51.100.0/24 を持つプロバイダが登録する。" },
      ],
    },

    /* ---------------- インターネット（東京） ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダの AS と、相手のデータセンターの AS をつなぐ。経路は BGP で決まる。",
      c: [
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", d: "1つの組織の方針で運用されるネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [RFC(4271, "BGP-4")], r: "プロバイダもデータセンターもそれぞれ1つの AS。メールのパケットはその境目を越える。" },
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "東京の IX でつながり、基幹回線で大阪のデータセンターへ向かう。" },
      ],
    },

    /* ---------------- 相手のデータセンター（大阪） ---------------- */
    {
      id: "fw", l: "FW", full: "ファイアウォール", zone: "dc", col: 0, row: 1, icon: "wall", t: "ファイアウォール",
      r: "データセンターの入口。メールの受信（25 番）と、メールを読む接続（993 番）と DNS だけを通す。",
      c: [
        {
          id: "fw-filter", l: "パケットフィルタリング", ly: "L4",
          r: "宛先の IP アドレスとポート番号を見て、許可したサービスへの通信だけを通す。",
          c: [{ id: "fw-rule", l: "許可ルール", t: false, ly: "L4", v: "any → 192.0.2.25 TCP 25 許可／any → 192.0.2.143 TCP 993 許可", d: "通してよい通信を、送信元・宛先・プロトコル・ポート番号の組で書いた規則。上から順に当てはめ、どれにも合わなければ捨てる。", s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }], r: "受信サーバーには 25 番、受信箱サーバーには 993 番だけを開ける。平文の 110 番や 143 番は開けない。" }],
        },
        { id: "fw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "行きの接続を覚えておき、その返事だけを通す。受信サーバーが DNS を引いた答えも自動で通る。" },
        { id: "fw-dmz", l: "DMZ", ly: "L3", r: "インターネットから届く受信サーバーと受信箱サーバーは、社内 LAN と分けたこの区画に置く。" },
      ],
    },
    {
      id: "mx", l: "受信サーバー", full: "相手の受信メールサーバー（mx.example.com）", zone: "dc", col: 1, row: 1, icon: "server-2", t: "MTA",
      v4: "192.0.2.25", v6: "2001:db8:c0::25",
      r: "example.com 宛てのメールを 25 番で受け取る。送り主が本物のドメインかを確かめてから受信箱へ渡す。",
      c: [
        {
          id: "mx-smtp", l: "SMTP の受信", t: false, ly: "L7",
          d: "SMTP のサーバー役として、EHLO・MAIL FROM・RCPT TO・DATA を受け、コマンドごとに応答コードを返すこと。",
          s: [RFC(5321, "SMTP")],
          r: "コマンドごとに相手を確かめ、怪しければその場で 5xx を返して断る。",
          c: [
            { id: "mx-ptr", l: "逆引き", ly: "L7", r: "つないできた 198.51.100.25 の PTR を引いて smtp.example.jp を得て、その名前の A がまた 198.51.100.25 になるかも確かめる。", rel: ["jp-ptr"] },
            { id: "mx-rcpt", l: "宛先の確認", t: false, ly: "L7", v: "250（あり）／550（なし）", d: "RCPT TO のアドレスが自分の受け持つ実在の宛先かを、その場で確かめること。ないアドレスは 550 で断る。", s: [RFC(5321, "SMTP")], r: "受け取ってからバウンスを返すと偽の送信者に迷惑メールを返すことになるので、受け取る前に断る。" },
          ],
        },
        {
          id: "mx-spf", l: "SPF", ly: "L7",
          r: "MAIL FROM のドメイン example.jp の SPF レコードを引き、つないできた IP アドレスが載っているかを照らし合わせる。",
          rel: ["jp-spfrec"],
          c: [
            { id: "mx-envfrom", l: "エンベロープの送信者", t: false, ly: "L7", v: "taro@example.jp", d: "SPF が検査するのは、中身の From ではなく MAIL FROM（と EHLO）のドメイン。", s: [RFC(7208, "SPF")], r: "画面に出る From とは別なので、SPF だけでは From のなりすましを止められない。だから DMARC で組み合わせる。", rel: ["pc-mailfrom"] },
            {
              id: "mx-spfres", l: "SPF の結果", t: false, ly: "L7", v: "pass",
              d: "SPF の検査の答え。pass・fail・softfail・neutral・none と、DNS の不具合を表す temperror・permerror がある。",
              s: [RFC(7208, "SPF")],
              r: "198.51.100.25 は ip4:198.51.100.0/24 に入るので pass。",
              c: [{ id: "mx-spflimit", l: "DNS 参照の上限", t: false, ly: "L7", v: "10回", d: "SPF の検査で include などによる DNS の問い合わせは10回まで。超えると permerror になる。", s: [RFC(7208, "SPF")], r: "外部のサービスを include で足しすぎると、正しいメールでも SPF が壊れる。" }],
            },
          ],
        },
        {
          id: "mx-dkim", l: "DKIM の検証", t: "DKIM", ly: "L7",
          r: "DKIM-Signature の d=example.jp と s=sel1 から公開鍵を引き、署名と本文のハッシュ値を確かめる。",
          rel: ["smtp-dkim", "jp-dkimkey"],
          c: [
            { id: "mx-dsig", l: "デジタル署名", ly: "L7", r: "公開鍵で検証できれば、example.jp の秘密鍵で署名され、途中で書き換えられていないと分かる。", c: [{ id: "mx-pubkey", l: "公開鍵と秘密鍵", ly: "L7", r: "検証に使うのは DNS に載った公開鍵。秘密鍵は送信サーバーから出ない。" }] },
            { id: "mx-forward", l: "転送と認証", t: false, ly: "L7", d: "メールを転送すると送信元の IP アドレスが変わるので SPF は失敗しやすい。DKIM は中身が変わらなければ署名が残る。", s: [RFC(9989, "DMARC")], r: "転送されてきたメールでも、DKIM が pass なら DMARC を通れる。", c: [{ id: "mx-arc", l: "ARC", t: false, ly: "L7", v: "ARC-Seal・ARC-Message-Signature・ARC-Authentication-Results", d: "Authenticated Received Chain。メーリングリストなどの中継者が、受け取った時点の認証の結果を署名付きのヘッダーで残し、次の受け手に伝える仕組み（実験的な RFC）。", s: [RFC(8617, "ARC")], r: "メーリングリストを通って件名などが書き換わり DKIM が壊れても、途中の認証の結果を信頼できる中継者のものなら参考にできる。" }] },
          ],
        },
        {
          id: "mx-dmarc", l: "DMARC", ly: "L7",
          r: "_dmarc.example.jp を引き、SPF か DKIM の pass のドメインが From のドメインと一致するかを見る。どちらかが合えば pass。",
          rel: ["jp-dmarcrec", "pc-from"],
          c: [
            {
              id: "mx-align", l: "アライメント", t: false, ly: "L7", v: "From・MAIL FROM・d= がすべて example.jp",
              d: "SPF で認証したドメイン、または DKIM の d= のドメインが、From ヘッダーのドメインと一致していること。",
              s: [RFC(9989, "DMARC")],
              r: "画面に出る差出人のドメインが本当にそのドメインから送られたかを、ここで結びつける。",
              c: [{ id: "mx-relaxed", l: "relaxed と strict", t: false, ly: "L7", v: "adkim=r; aspf=r（既定）", d: "アライメントの比べ方。relaxed は同じ組織のドメイン（mail.example.jp と example.jp など）なら一致、strict は完全に同じ名前だけを一致とする。", s: [RFC(9989, "DMARC")], r: "今回はどれも example.jp なので、どちらでも一致する。" }],
            },
            { id: "mx-policy", l: "ポリシー", t: false, ly: "L7", v: "p=none／quarantine／reject", d: "DMARC に失敗したメールをどう扱ってほしいかの、送る側のドメインの方針。何もしない・隔離（迷惑メールへ）・拒否の3つ。", s: [RFC(9989, "DMARC")], r: "example.jp は p=reject。なりすましのメールなら受信サーバーは 5xx で断る。" },
            { id: "mx-rua", l: "集約レポート", t: false, ly: "L7", d: "受信側が、受け取ったメールの認証の結果を送信元の IP アドレスごとにまとめ、rua に書かれた宛先へ定期的に送る報告。", s: [RFC(9989, "DMARC")], r: "example.jp の管理者は、自分のドメインを名乗るメールがどこから出ているかを知れる。" },
          ],
        },
        { id: "mx-authres", l: "Authentication-Results", t: false, ly: "L7", v: "spf=pass; dkim=pass header.d=example.jp; dmarc=pass", d: "受信サーバーが、SPF・DKIM・DMARC などの検査の結果を書いてメールに足すヘッダー。", s: [RFC(8601, "Authentication-Results")], r: "結果を書き残し、迷惑メールの判定やメールソフトの表示に使う。" },
        {
          id: "mx-filter", l: "迷惑メールフィルター", t: false, ly: "L7",
          d: "送信元の評判・認証の結果・中身の特徴などから、迷惑メールやマルウェア付きのメールを見分けて止める仕組み。",
          s: [{ label: "IPA「応用情報技術者試験 シラバス」中分類11", href: "https://www.ipa.go.jp/shiken/syllabus/index.html" }],
          r: "認証が pass でも中身は別。添付ファイルや本文の URL を調べてから受信箱へ渡す。",
          c: [
            { id: "mx-pattern", l: "パターンマッチング法", ly: "L7", r: "添付ファイルを既知のマルウェアの定義ファイルと照らし合わせる。" },
            { id: "mx-sandbox", l: "サンドボックス", ly: "L7", r: "定義ファイルにない添付ファイルは、隔離した環境で実際に開いて振る舞いを見る。" },
            { id: "mx-greylist", l: "グレーリスティング", t: false, ly: "L7", d: "初めての送信元からのメールを一度 4xx で断り、しばらくして送り直してきたら受け取るやり方。再試行しない迷惑メールの送信ソフトを落とせる。", s: [RFC(6647, "グレーリスティング")], r: "使っていれば、初回は断られ、送信サーバーの再試行で届く。", rel: ["smtp-retry"] },
          ],
        },
      ],
    },
    {
      id: "dcres", l: "リゾルバー", full: "フルサービスリゾルバー（データセンター）", zone: "dc", col: 1, row: 0, icon: "address-book", t: "フルサービスリゾルバー",
      v4: "192.0.2.53", v6: "2001:db8:c0::53",
      r: "受信サーバーに頼まれて、example.jp の PTR・SPF・DKIM・DMARC の答えを東京の権威 DNS サーバーまで聞きに行く。",
      c: [{ id: "dcres-dnssec", l: "DNSSEC", ly: "L7", r: "答えの署名を確かめる。SPF や DKIM の公開鍵を偽の答えにすり替えられると、検査そのものがだまされるため。" }],
    },
    {
      id: "authcom", l: "権威DNS", full: "権威 DNS サーバー（example.com）", zone: "dc", col: 0, row: 0, icon: "address-book", t: "権威 DNS サーバー",
      v4: "192.0.2.54", v6: "2001:db8:c0::54",
      r: "受け取る側のドメイン example.com の情報を持つ。example.com 宛てのメールをどこへ送ればよいかを答える。",
      c: [
        {
          id: "com-mx", l: "MXレコード", full: "MX レコード（example.com）", ly: "L7", v: "example.com. IN MX 10 mx.example.com.",
          r: "example.com 宛てのメールは mx.example.com が受け取る、という答え。値はホスト名で、IP アドレスは別に引く。",
          rel: ["smtp-mxq"],
          c: [
            { id: "com-pref", l: "優先度", t: false, ly: "L7", v: "10", d: "MX レコードに付ける数。小さいほど先に試す。同じ数なら順番を散らす。", s: [RFC(5321, "SMTP")], r: "MX が1つなら数に意味はない。複数あれば小さい方から試す。" },
            { id: "com-backup", l: "予備の MX", t: false, ly: "L7", v: "example.com. IN MX 20 mx2.example.com.", d: "優先度の数を大きくして置く2台目のメールサーバー。1台目が応答しないときに送られる。", s: [RFC(5321, "SMTP")], r: "受信サーバーが止まっていても、予備があれば受け取りが止まらない。" },
          ],
        },
        { id: "com-a", l: "Aレコード", full: "A レコード（mx）", ly: "L7", ip: 4, v: "mx.example.com. IN A 192.0.2.25", r: "受信サーバーの IPv4 アドレス。送信サーバーはここへ 25 番でつなぐ。" },
        { id: "com-aaaa", l: "AAAAレコード", full: "AAAA レコード（mx）", ly: "L7", ip: 6, v: "mx.example.com. IN AAAA 2001:db8:c0::25", r: "受信サーバーの IPv6 アドレス。" },
      ],
    },
    {
      id: "mbox", l: "受信箱サーバー", full: "メールボックスサーバー（imap.example.com）", zone: "dc", col: 2, row: 1, icon: "inbox", t: false,
      v4: "192.0.2.143", v6: "2001:db8:c0::143",
      d: "利用者ごとの受信箱を持ち、IMAP や POP3 で利用者にメールを読ませるサーバー。",
      s: [RFC(9051, "IMAP4rev2")],
      r: "hanako の受信箱。相手のメールソフトはここに IMAP でつないでメールを読む。",
      c: [
        {
          id: "mbox-store", l: "メールボックス", t: false, ly: "L7",
          d: "メールサーバーの中にある、利用者ごとのメールの置き場（受信箱やフォルダ）。",
          s: [RFC(9051, "IMAP4rev2")],
          r: "受け取ったメールが hanako の INBOX に入る。",
          c: [{ id: "mbox-mda", l: "MDA（配送）", t: false, ly: "L7", d: "Mail Delivery Agent。MTA から受け取ったメールを、宛先の利用者のメールボックスへ書き込む役。", s: [RFC(5598, "インターネットメールの構成")], r: "受信サーバーから渡されたメールを INBOX に書き込む。", c: [{ id: "mbox-returnpath", l: "Return-Path", t: false, ly: "L7", v: "Return-Path: <taro@example.jp>", d: "最後に配送したサーバーが、エンベロープの送信者（MAIL FROM）をメールの先頭に書き足すヘッダー。届かなかったときの通知の宛先を残す。", s: [RFC(5321, "SMTP")], r: "受信箱に入れるとき足す。SPF が検査したのはこのアドレスのドメイン。", rel: ["pc-mailfrom"] }] }],
        },
        {
          id: "mbox-imaps", l: "IMAPS", ly: "TLS", v: "TCP 993",
          r: "つないだ瞬間から TLS で話す IMAP の口。パスワードもメールの中身も暗号化される。",
          c: [
            { id: "mbox-implicit", l: "暗黙の TLS", t: false, ly: "TLS", d: "決まったポートにつないだら、すぐ TLS のハンドシェイクを始めるやり方。平文で始めて切り替える STARTTLS より、こちらが勧められている。", s: [RFC(8314, "メールの暗黙の TLS")], r: "993 番は最初から TLS。平文の 143 番から STARTTLS で切り替える方法より安全とされる。" },
            { id: "mbox-cert", l: "サーバ証明書", ly: "TLS", v: "CN／SAN：imap.example.com", r: "相手のメールソフトが、本物の imap.example.com かを確かめる。" },
          ],
        },
        {
          id: "mbox-imap", l: "IMAP4", ly: "L7",
          r: "メールをサーバーに置いたまま、一覧を見たり本文を取り出したりする。",
          c: [
            { id: "mbox-login", l: "AUTHENTICATE", t: false, ly: "L7", d: "IMAP で利用者を認証するコマンド。SASL の方式（PLAIN・OAUTHBEARER など）を選んで使う。", s: [RFC(9051, "IMAP4rev2")], r: "TLS の中で hanako として認証する。" },
            { id: "mbox-idle", l: "IDLE", t: false, ly: "L7", d: "IMAP の接続をつないだまま待ち、新しいメールが届いたらサーバーから知らせてもらうコマンド。", s: [RFC(9051, "IMAP4rev2")], r: "メールソフトは何度も聞きに来なくても、届いたことをすぐ知れる。" },
            { id: "mbox-fetch", l: "FETCH", t: false, ly: "L7", d: "IMAP で、メールのヘッダー・本文・印（既読など）を取り出すコマンド。", s: [RFC(9051, "IMAP4rev2")], r: "まずヘッダーで一覧を出し、開いたときに本文を取り出す。" },
          ],
        },
        { id: "mbox-pop3", l: "POP3", ly: "L7", r: "比べると、POP3 はメールを PC に取り出してサーバーから消すのがふつう。TLS で守るなら POP3S（995 番）。", c: [{ id: "mbox-apop", l: "APOP", ly: "L7", r: "POP3 でパスワードを平文で流さないための古い認証。MD5 を使うので今は勧められず、POP3S を使う。" }] },
      ],
    },

    /* ---------------- 相手の会社（大阪） ---------------- */
    {
      id: "rpc", l: "相手のPC", full: "相手の PC（メールソフト）", zone: "office", col: 0, row: 1, icon: "device-laptop", t: false,
      v4: "192.168.2.20", v6: "2001:db8:2::20",
      d: "メールを受け取る利用者のパソコン。メールソフトが IMAP のクライアントになる。",
      s: [RFC(9051, "IMAP4rev2")],
      r: "このシナリオの終点。hanako が受信箱サーバーにつないで、届いたメールを読む。",
      c: [
        {
          id: "rpc-tls", l: "TLS", ly: "TLS",
          r: "受信箱サーバーの 993 番につなぎ、すぐ TLS のハンドシェイクをする。",
          c: [{ id: "rpc-path", l: "証明書パス検証", ly: "TLS", r: "imap.example.com の証明書から中間認証局、信頼するルート証明書まで署名をたどって確かめる。" }],
        },
        { id: "rpc-mfa", l: "多要素認証", ly: "L7", r: "パスワードだけで読めると、盗まれたときに受信箱を丸ごと見られる。会社では OAuth と多要素認証の組み合わせが多い。" },
        { id: "rpc-sync", l: "フォルダの同期", t: false, ly: "L7", d: "IMAP では既読などの印やフォルダがサーバー側にあるので、どの端末から見ても同じ状態になる。", s: [RFC(9051, "IMAP4rev2")], r: "PC で読めば、スマートフォンのメールソフトでも既読になる。" },
        { id: "rpc-bec", l: "ビジネスメール詐欺", ly: "L7", r: "DMARC が pass でも、似たドメインや乗っ取られた本物のアカウントからのメールは防げない。送金の依頼などは別の手段で確かめる。", c: [{ id: "rpc-phish", l: "フィッシング", ly: "L7", r: "本物そっくりのログイン画面へ誘うメールも、送信ドメイン認証だけでは防ぎきれない。リンク先のドメインを確かめる。" }] },
        { id: "rpc-smime", l: "S/MIME", ly: "L7", r: "ここまでの TLS は区間ごとの暗号化で、サーバーの中では平文。送った人から受け取る人までを守るなら S/MIME で署名・暗号化する。", c: [{ id: "rpc-pgp", l: "PGP", ly: "L7", r: "S/MIME と同じく送った人から受け取る人までを守る方式。認証局ではなく、利用者どうしが鍵を信頼し合う（信頼の輪）。" }] },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "resolver"], ["isprt", "smtp"],
    ["smtp", "resolver"], ["resolver", "authjp"], ["resolver", "core"], ["smtp", "core"], ["core", "authjp"],
    ["core", "fw"], ["core", "dcres"], ["fw", "authcom"], ["fw", "mx"], ["fw", "mbox"],
    ["mx", "dcres"], ["mx", "mbox"], ["rpc", "fw"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { ip: 4, t: "PC を LAN につなぎ、DHCP で IP アドレス・デフォルトゲートウェイ・DNS サーバーをもらう（流れはシナリオ1と同じ）。", path: ["pc", "rt", "pc"], on: ["pc-ipconf", "pc-gw", "pc-dnsaddr"] },
    { ip: 6, t: "PC を LAN につなぎ、ルーターの RA でプレフィックスをもらって自分の IPv6 アドレスを作る（流れはシナリオ1と同じ）。", path: ["pc", "rt", "pc"], on: ["pc-ipconf", "pc-gw", "pc-dnsaddr"] },
    { t: "メールソフトで宛先 hanako@example.com・件名・本文を書き、写真を添付して送信を押す。メールソフトはヘッダーと本文の形にまとめ、添付は MIME で Base64 にする。", path: ["pc"], on: ["pc-mua", "pc-msg", "pc-hdr", "pc-from", "pc-msgid", "pc-mime", "pc-ctype", "pc-b64"] },
    { ip: 4, t: "設定の送信サーバー smtp.example.jp の A レコードを DNS で調べる。東京のリゾルバーが example.jp の権威 DNS サーバーから 198.51.100.25 を得る。", path: ["pc", "rt", "isprt", "resolver", "authjp", "resolver", "isprt", "rt", "pc"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "192.168.1.1", ttl: "64", sport: "50001", dport: "53", "問い合わせ": "smtp.example.jp. A", "RD（再帰の要求）": "1" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.53", ttl: "64", sport: "40001", dport: "53", "問い合わせ": "smtp.example.jp. A", "RD（再帰の要求）": "1", note: "ルーターは DNS の中継として、自分のアドレスで問い合わせ直す（IP もポートも新しくなる）。" },
      { seg: ["isprt", "resolver"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.53", ttl: "63", sport: "40001", dport: "53", "問い合わせ": "smtp.example.jp. A", "RD（再帰の要求）": "1" },
      { seg: ["resolver", "authjp"], dmac: "00:00:5E:00:53:54", smac: "00:00:5E:00:53:53", sip: "198.51.100.53", dip: "198.51.100.54", ttl: "64", sport: "40053", dport: "53", "問い合わせ": "smtp.example.jp. A", "RD（再帰の要求）": "0", note: "リゾルバーが自分の問い合わせとして権威 DNS サーバーに聞く（反復問い合わせ）。再帰は頼まないので RD は 0。" },
    ], on: ["pc-account", "pc-dnsaddr", "res-recursive", "res-dnsmsg", "res-port", "res-udphdr", "res-dnshdr", "jp-a"] },
    { ip: 6, t: "設定の送信サーバー smtp.example.jp の AAAA レコードを DNS で調べ、2001:db8:25::25 を得る。", path: ["pc", "rt", "isprt", "resolver", "authjp", "resolver", "isprt", "rt", "pc"], on: ["pc-account", "pc-dnsaddr", "res-recursive", "res-dnsmsg", "res-port", "res-udphdr", "res-dnshdr", "jp-aaaa"] },
    { ip: 4, t: "198.51.100.25 の 587 番へ TCP の SYN を送る。ルーターが NAPT で送信元を 203.0.113.5 に書き換える。プロバイダは OP25B で外への 25 番を止めているが、587 番は通す。", path: ["pc", "rt", "isprt", "smtp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "198.51.100.25", ttl: "64", sport: "50000", dport: "587" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.25", ttl: "63", sport: "61001", dport: "587", note: "NAPT で送信元の IP とポートが書き換わる。MAC は付け替わり、TTL は1減る。" },
      { seg: ["isprt", "smtp"], dmac: "00:00:5E:00:53:25", smac: "00:00:5E:00:53:12", sip: "203.0.113.5", dip: "198.51.100.25", ttl: "62", sport: "61001", dport: "587", note: "宛先が 25 番ではなく 587 番なので、OP25B に止められずに通る。" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "pc-tcphdr", "pc-encap", "pc-ip4hdr", "rt-napt", "rt-global", "isp-op25b", "isp-dyn", "smtp-sub"] },
    { ip: 6, t: "2001:db8:25::25 の 587 番へ TCP の SYN を送る。NAPT はなく、送信元のまま届く。プロバイダの OP25B は IPv6 でも外への 25 番を止める。", path: ["pc", "rt", "isprt", "smtp"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:25::25", ttl: "64", sport: "50000", dport: "587" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:25::25", ttl: "63", sport: "50000", dport: "587", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "smtp"], dmac: "00:00:5E:00:53:25", smac: "00:00:5E:00:53:12", sip: "2001:db8:1::10", dip: "2001:db8:25::25", ttl: "62", sport: "50000", dport: "587" },
    ], on: ["pc-tcp", "pc-3way", "pc-port", "pc-tcphdr", "pc-encap", "pc-ip6hdr", "isp-op25b", "smtp-sub"] },
    { t: "接続ができるとサーバーが 220 で挨拶する。PC が EHLO を送り、拡張の一覧に STARTTLS があるのを確かめる。", path: ["smtp", "isprt", "rt", "pc", "rt", "isprt", "smtp", "isprt", "rt", "pc"], on: ["pc-smtp", "pc-ehlo", "pc-ext", "pc-reply"] },
    { t: "STARTTLS を送り、220 のあと TLS 1.3 のハンドシェイク。PC はサーバー証明書が smtp.example.jp のものかを確かめる。ここから先は TLS レコードの中。", path: ["pc", "rt", "isprt", "smtp", "isprt", "rt", "pc"], on: ["pc-starttls", "pc-tlshs", "pc-certchk", "pc-tlsrec", "smtp-465"] },
    { t: "暗号化した中で EHLO をやり直す。今度の一覧には AUTH PLAIN が並ぶ。", path: ["pc", "rt", "isprt", "smtp", "isprt", "rt", "pc"], on: ["pc-ehlo2", "pc-ext"] },
    { t: "AUTH PLAIN で ID とパスワードを送り、235 で認証が通る。認証した契約者のメールだけを中継するので、第三者中継にならない。", path: ["pc", "rt", "isprt", "smtp", "isprt", "rt", "pc"], on: ["pc-auth", "pc-plain", "pc-oauth", "smtp-relayctl", "pc-reply"] },
    { t: "MAIL FROM・RCPT TO で封筒を伝え、DATA でヘッダーと本文を送って「.」の行で終える。250 が返ればメールソフトの仕事は終わり。", path: ["pc", "rt", "isprt", "smtp", "isprt", "rt", "pc"], on: ["pc-envelope", "pc-mailfrom", "pc-rcptto", "pc-data", "pc-reply"] },
    { t: "送信サーバーは Received ヘッダーを足し、本文の SHA-256 と主なヘッダーから example.jp の秘密鍵で DKIM の署名を作って DKIM-Signature を足す。", path: ["smtp"], on: ["smtp-received", "smtp-dkim", "smtp-dkimhdr", "smtp-sha", "smtp-canon", "smtp-selector", "smtp-privkey"] },
    { t: "メールをキューに入れ、宛先ドメイン example.com の MX を引く。リゾルバーがルート → .com とたどり、大阪の権威 DNS サーバーから mx.example.com（優先度 10）を得る。", path: ["smtp", "resolver", "core", "fw", "authcom", "fw", "core", "resolver", "smtp"], pk: [
      { seg: ["smtp", "resolver"], dmac: "00:00:5E:00:53:53", smac: "00:00:5E:00:53:25", sip: ["198.51.100.25", "2001:db8:25::25"], dip: ["198.51.100.53", "2001:db8:53::53"], ttl: "64", sport: "40100", dport: "53", "問い合わせ": "example.com. MX", "RD（再帰の要求）": "1" },
      { seg: ["resolver", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:53", sip: ["198.51.100.53", "2001:db8:53::53"], dip: ["192.0.2.54", "2001:db8:c0::54"], ttl: "64", sport: "40053", dport: "53", "問い合わせ": "example.com. MX", "RD（再帰の要求）": "0", note: "リゾルバーが自分の問い合わせとして相手の権威 DNS サーバーに聞く（反復問い合わせ）。送信元も宛先も変わる。" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["198.51.100.53", "2001:db8:53::53"], dip: ["192.0.2.54", "2001:db8:c0::54"], ttl: "58", sport: "40053", dport: "53", "問い合わせ": "example.com. MX", "RD（再帰の要求）": "0", note: "東京から大阪までのルーターの数だけ TTL が減っている。" },
      { seg: ["fw", "authcom"], dmac: "00:00:5E:00:53:61", smac: "00:00:5E:00:53:31", sip: ["198.51.100.53", "2001:db8:53::53"], dip: ["192.0.2.54", "2001:db8:c0::54"], ttl: "57", sport: "40053", dport: "53", "問い合わせ": "example.com. MX", "RD（再帰の要求）": "0" },
    ], on: ["smtp-queue", "smtp-mxq", "smtp-implicitmx", "res-iter", "res-cache", "res-ttl", "com-mx", "com-pref", "com-backup"] },
    { ip: 4, t: "mx.example.com の A レコードを引き、192.0.2.25 を得る。", path: ["smtp", "resolver", "core", "fw", "authcom", "fw", "core", "resolver", "smtp"], on: ["com-a", "res-recursive"] },
    { ip: 6, t: "mx.example.com の AAAA レコードを引き、2001:db8:c0::25 を得る。", path: ["smtp", "resolver", "core", "fw", "authcom", "fw", "core", "resolver", "smtp"], on: ["com-aaaa", "res-recursive"] },
    { t: "受信サーバーの 25 番へ TCP でつなぐ。東京の IX で AS を越え、基幹回線で大阪へ。ファイアウォールは 25 番の許可ルールに合うので通す。", path: ["smtp", "core", "fw", "mx"], pk: [
      { seg: ["pc", "smtp"], sip: ["203.0.113.5", "2001:db8:1::10"], dip: ["198.51.100.25", "2001:db8:25::25"], sport: ["61001", "50000"], dport: "587", "MAIL FROM": "<taro@example.jp>", "RCPT TO": "<hanako@example.com>", note: "PC から受け取ったときの接続（サブミッション）。" },
      { seg: ["smtp", "core"], dmac: "00:00:5E:00:53:22", smac: "00:00:5E:00:53:25", sip: ["198.51.100.25", "2001:db8:25::25"], dip: ["192.0.2.25", "2001:db8:c0::25"], ttl: "64", sport: "41000", dport: "25", "MAIL FROM": "<taro@example.jp>", "RCPT TO": "<hanako@example.com>", note: "送信サーバーが MTA として受信サーバーへ新しくつなぎ直す。IP もポートも全部変わるが、封筒（MAIL FROM・RCPT TO）はそのまま引き継ぐ。" },
      { seg: ["core", "fw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["198.51.100.25", "2001:db8:25::25"], dip: ["192.0.2.25", "2001:db8:c0::25"], ttl: "58", sport: "41000", dport: "25", "MAIL FROM": "<taro@example.jp>", "RCPT TO": "<hanako@example.com>", note: "途中のルーターの数だけ TTL が減る。" },
      { seg: ["fw", "mx"], dmac: "00:00:5E:00:53:60", smac: "00:00:5E:00:53:31", sip: ["198.51.100.25", "2001:db8:25::25"], dip: ["192.0.2.25", "2001:db8:c0::25"], ttl: "57", sport: "41000", dport: "25", "MAIL FROM": "<taro@example.jp>", "RCPT TO": "<hanako@example.com>" },
    ], on: ["smtp-relay", "smtp-25", "core-as", "core-ix", "fw-filter", "fw-rule", "fw-dmz"] },
    { t: "受信サーバーの 220 と EHLO のあと、STARTTLS で暗号化する。ふつうは日和見暗号化だが、example.com が MTA-STS を出していれば証明書も確かめる。", path: ["smtp", "core", "fw", "mx", "fw", "core", "smtp"], on: ["smtp-tls", "smtp-opp", "smtp-mtasts", "mx-smtp"] },
    { t: "受信サーバーは、つないできた 198.51.100.25 を逆引きして smtp.example.jp を得る。問い合わせはデータセンターのリゾルバーから東京の権威 DNS サーバーへ。", path: ["mx", "dcres", "core", "authjp", "core", "dcres", "mx"], on: ["mx-ptr", "jp-ptr", "dcres"] },
    { t: "MAIL FROM:<taro@example.jp> を受け、example.jp の SPF レコードを引く。198.51.100.25 が ip4: の範囲に入るので SPF は pass。", path: ["mx", "dcres", "core", "authjp", "core", "dcres", "mx"], on: ["mx-spf", "mx-envfrom", "mx-spfres", "mx-spflimit", "jp-txt", "jp-spfrec", "jp-spfall"] },
    { t: "RCPT TO:<hanako@example.com> が実在の宛先なので 250。DATA でヘッダーと本文を受け取る。", path: ["smtp", "core", "fw", "mx"], on: ["mx-rcpt", "pc-rcptto", "pc-data"] },
    { t: "DKIM-Signature の d=example.jp・s=sel1 から公開鍵を引き、署名を検証して pass。リゾルバーは DNSSEC で答えの署名も確かめる。", path: ["mx", "dcres", "core", "authjp", "core", "dcres", "mx"], on: ["mx-dkim", "mx-dsig", "mx-pubkey", "mx-forward", "jp-dkimkey", "dcres-dnssec"] },
    { t: "_dmarc.example.jp を引く。From のドメインと SPF・DKIM のドメインがそろって example.jp なのでアライメントが合い、DMARC は pass。失敗なら p=reject で 5xx を返して断る。", path: ["mx", "dcres", "core", "authjp", "core", "dcres", "mx"], on: ["mx-dmarc", "mx-align", "mx-relaxed", "mx-policy", "mx-rua", "jp-dmarcrec", "pc-from"] },
    { t: "結果を Authentication-Results に書き、添付ファイルを検査する。問題がなければ 250 を返し、送信サーバーはキューから消す。", path: ["mx", "fw", "core", "smtp"], on: ["mx-authres", "mx-filter", "mx-pattern", "mx-sandbox", "smtp-queue"] },
    { t: "（断られたとき）4xx なら送信サーバーはキューに残して再試行する。グレーリスティングの一時拒否もこれで通る。5xx や期限切れなら、MAIL FROM 宛てにバウンスメールを返す。", path: ["mx", "fw", "core", "smtp"], on: ["smtp-retry", "mx-greylist", "smtp-bounce", "pc-reply"] },
    { t: "受信サーバーが MDA を通して hanako のメールボックス（INBOX）にメールを書き込む。", path: ["mx", "mbox"], on: ["mbox-store", "mbox-mda"] },
    { t: "相手の PC のメールソフトが imap.example.com の 993 番につなぎ、すぐ TLS を始める。証明書をルート証明書までたどって確かめる。", path: ["rpc", "fw", "mbox", "fw", "rpc"], on: ["rpc-tls", "rpc-path", "mbox-imaps", "mbox-implicit", "mbox-cert", "fw-stateful"] },
    { t: "AUTHENTICATE で認証し、IDLE で待っていたところへ新着の知らせが来る。FETCH でヘッダーと本文を取り出す。", path: ["rpc", "fw", "mbox", "fw", "rpc"], on: ["mbox-imap", "mbox-login", "mbox-idle", "mbox-fetch", "rpc-mfa"] },
    { t: "メールはサーバーに残り、既読の印はほかの端末ともそろう。相手がメールを開く。認証が pass でも、中身の真偽や送った人の本人性まで保証するには S/MIME が要る。", path: ["rpc"], on: ["rpc-sync", "mbox-pop3", "rpc-bec", "rpc-smime", "mx-authres"] },
  ],
  faults: [
    {
      id: "auth-fail", l: "SMTP-AUTH の認証に失敗する",
      after: 10,
      at: "smtp",
      steps: [
        { t: "AUTH PLAIN で ID とパスワードを送るが、パスワードが変更前のままだったので、送信サーバーは 535（認証の失敗）を返す。", path: ["pc", "rt", "isprt", "smtp", "isprt", "rt", "pc"], on: ["pc-auth", "pc-plain", "pc-reply"] },
        { t: "認証していない利用者のメールは中継しない（第三者中継の防止）ので、MAIL FROM・RCPT TO に進めない。", path: ["smtp"], on: ["smtp-relayctl"] },
        { t: "メールソフトは「送信サーバーの認証に失敗しました」と出してパスワードを聞き直す。メールは送信トレイに残る。", path: ["pc"], on: ["pc-mua", "pc-account"] },
      ],
      check: "応答コードが 535 なら ID・パスワードか認証方式の問題。メールソフトの送信サーバーの設定（ユーザー名・587番・STARTTLS）を見直し、Web メールでログインできるかと比べる。",
    },
    {
      id: "mx-down", l: "相手の受信サーバーが止まっている",
      after: 16,
      at: "mx",
      steps: [
        { t: "送信サーバーが 192.0.2.25 の 25 番へ SYN を送るが、受信サーバーが止まっていて返事がない。SYN を何度か送り直してから接続をあきらめる。", path: ["smtp", "core", "fw", "mx"], on: ["smtp-relay", "smtp-25"] },
        { t: "優先度 20 の予備の MX があればそちらへ送るが、ここでは予備もつながらない。メールはキューに残り、送信サーバーは間隔を空けて再試行する。", path: ["smtp"], on: ["com-backup", "smtp-queue", "smtp-retry"] },
        { t: "決めた日数（例：5日）たっても届かないと再試行をやめ、MAIL FROM の taro@example.jp 宛てにバウンスメールを送る。メールソフトに「配送できませんでした」というメールが届く。", path: ["smtp", "isprt", "rt", "pc"], on: ["smtp-bounce", "pc-mua"] },
      ],
      check: "dig example.com MX で MX を確かめ、送信サーバーから nc -vz mx.example.com 25 でつながるかを見る。送信サーバーのキュー（mailq）に残った理由を読む。",
    },
    {
      id: "user-unknown", l: "宛先のアドレスの書き間違い（550）",
      after: 20,
      at: "mx",
      steps: [
        { t: "RCPT TO:<hanoko@example.com>（綴りの間違い）を受けた受信サーバーは、メールボックスにない宛先なので 550（宛先なし）を返す。", path: ["mx", "fw", "core", "smtp"], on: ["mx-rcpt", "pc-rcptto"] },
        { t: "5xx は一時的な失敗ではないので、送信サーバーは再試行せず、すぐ MAIL FROM 宛てのバウンスメールを作る。", path: ["smtp"], on: ["smtp-bounce", "smtp-queue"] },
        { t: "taro のメールソフトに「Undelivered Mail Returned to Sender」などの件名で、550 5.1.1 User unknown を含むバウンスメールが届く。", path: ["smtp", "isprt", "rt", "pc"], on: ["smtp-bounce", "pc-mua"] },
      ],
      check: "バウンスメールの本文の応答コード（5.1.1 は宛先なし）と宛先の綴りを見る。4xx なら一時的な失敗なので再試行を待つ。",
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
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。SMTP・IMAP は TCP、DNS はふつう UDP。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（NAPT のあとは 203.0.113.5）。サーバーどうしの配送では 198.51.100.25。"], ["宛先IPアドレス", 32, "198.51.100.25（送信サーバー）。配送では 192.0.2.25（受信サーバー）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6、UDP は 17。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。配送では 2001:db8:25::25。"], ["宛先IPアドレス", 128, "2001:db8:25::25。配送では 2001:db8:c0::25。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（NAPT のあとは 61001）。OS が選んだ空き番号。"], ["宛先ポート", 16, "587（サブミッション）。サーバーどうしは 25、IMAPS は 993。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    udp: {
      title: "UDP ヘッダー", src: [RFC(768, "UDP")],
      fields: [
        ["送信元ポート", 16, "問い合わせる側が選んだ番号。"], ["宛先ポート", 16, "DNS は 53。"],
        ["長さ", 16, "ヘッダーとデータを合わせた長さ（バイト）。"], ["チェックサム", 16, "誤りを見つける値。"],
      ],
    },
    dns: {
      title: "DNS ヘッダー", src: [RFC(1035, "DNS の仕組み"), RFC(4035, "DNSSEC のプロトコル")],
      fields: [
        ["ID", 16, "問い合わせごとの番号。答えにも同じ番号が入り、組を見分ける。"],
        ["QR", 1, "0 は問い合わせ、1 は答え。"], ["Opcode", 4, "問い合わせの種類。ふつうの問い合わせは 0。"],
        ["AA", 1, "答えが権威 DNS サーバーからのものなら 1。"], ["TC", 1, "答えが大きくて切り詰めたら 1。TCP で聞き直す。"],
        ["RD", 1, "再帰してほしいとき 1。PC や送信サーバーからリゾルバーへの問い合わせで立てる。"], ["RA", 1, "サーバーが再帰に応じられるなら 1。"],
        ["Z（AD・CD）", 3, "1ビットは予約。残りの2ビットは DNSSEC の AD（検証済み）と CD（検証しない）に使う。"], ["RCODE", 4, "結果。0 は成功、3 は名前がない（NXDOMAIN）。"],
        ["QDCOUNT", 16, "質問の数。ふつう 1（example.com の MX など）。"], ["ANCOUNT", 16, "答えのレコードの数。"],
        ["NSCOUNT", 16, "権威の部分のレコードの数。紹介のときは NS が入る。"], ["ARCOUNT", 16, "追加の部分のレコードの数。MX の答えでは mx.example.com の A を添えることがある。"],
      ],
    },
    tls: {
      title: "TLS レコード", src: [RFC(8446, "TLS 1.3")],
      fields: [
        ["種類（ContentType）", 8, "22 は handshake、23 は application_data。TLS 1.3 では暗号化したあとのレコードはすべて 23 に見える。"],
        ["版（legacy_record_version）", 16, "古い機器との互換のため 0x0303（TLS 1.2 の番号）を入れる。本当の版はハンドシェイクで決まる。"],
        ["長さ", 16, "後ろに続く中身のバイト数。最大は 2^14 バイトに暗号化の増分を足した値。"],
        ["中身（暗号化したデータ）", 0, "暗号化した SMTP のコマンドやメールの中身。途中の機器からは読めない。"],
      ],
    },
  },
};
