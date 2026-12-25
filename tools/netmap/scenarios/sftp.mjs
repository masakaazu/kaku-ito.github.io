/*
  シナリオ38：那覇の会社が、東京の取引先のサーバーへ SFTP で毎晩の売上ファイルを送る

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/sftp.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  SSH そのもの（対話のログイン・踏み台・ポートフォワーディング）は ssh.mjs が主役なので、
  ここでは人のいないバッチがファイルを確実に渡すところ（SFTP の要求、一時名とリネーム、チェックサム、
  受け側の chroot と送信元 IP の制限、FTP・FTPS・SCP との違い）を主役にする。

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32、RFC 7042 の MAC 00:00:5E:00:53:xx、RFC 2606 の example.com）と、
  私設の 192.168.0.0/16・172.16.0.0/12 を使う。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const FILEXFER = { label: "draft-ietf-secsh-filexfer-02「SSH File Transfer Protocol」（SFTP の版3。OpenSSH が実装している版）", href: "https://datatracker.ietf.org/doc/html/draft-ietf-secsh-filexfer-02" };
const OSSH_PROTO = { label: "OpenSSH「PROTOCOL」（posix-rename@openssh.com などの拡張）", href: "https://cvsweb.openbsd.org/src/usr.bin/ssh/PROTOCOL?rev=HEAD&content-type=text/plain" };
const MAN_SFTP = { label: "OpenSSH マニュアル sftp(1)（-b のバッチモード・-B の既定 32768 バイト・-R の既定 64・put -a）", href: "https://man.openbsd.org/sftp" };
const MAN_SFTPSRV = { label: "OpenSSH マニュアル sftp-server(8)", href: "https://man.openbsd.org/sftp-server" };
const MAN_SSH = { label: "OpenSSH マニュアル ssh(1)（known_hosts・ホスト鍵の確認）", href: "https://man.openbsd.org/ssh" };
const MAN_CONF = { label: "OpenSSH マニュアル ssh_config(5)（BatchMode・StrictHostKeyChecking・KexAlgorithms の既定）", href: "https://man.openbsd.org/ssh_config" };
const MAN_SSHD = { label: "OpenSSH マニュアル sshd(8)（authorized_keys の書き方、from= と restrict、ファイルの権限）", href: "https://man.openbsd.org/sshd" };
const MAN_SSHDC = { label: "OpenSSH マニュアル sshd_config(5)（ChrootDirectory・ForceCommand internal-sftp・Subsystem・StrictModes・Match）", href: "https://man.openbsd.org/sshd_config" };
const MAN_KEYGEN = { label: "OpenSSH マニュアル ssh-keygen(1)（-l のフィンガープリント・-F・-R）", href: "https://man.openbsd.org/ssh-keygen" };
const MAN_SCP = { label: "OpenSSH マニュアル scp(1)", href: "https://man.openbsd.org/scp" };
const OSSH90 = { label: "OpenSSH 9.0 リリースノート（scp が既定で SFTP の手順を使うようになった。-O で昔の scp/rcp の手順）", href: "https://www.openssh.org/txt/release-9.0" };
const MAN_CRONTAB = { label: "OpenBSD マニュアル crontab(5)", href: "https://man.openbsd.org/crontab.5" };
const MAN_RENAME = { label: "OpenBSD マニュアル rename(2)（置き換えの途中でも宛先の名前は必ずどちらかが残る。別のファイルシステムの間は EXDEV）", href: "https://man.openbsd.org/rename.2" };
const MAN_SHA = { label: "Linux man-pages sha256sum(1)（--check）", href: "https://man7.org/linux/man-pages/man1/sha256sum.1.html" };
const CABLE = [
  { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
  { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
];

export default {
  id: "sftp",
  order: 38,
  title: "那覇の会社が、東京の取引先のサーバーへ SFTP で毎晩の売上ファイルを送る",
  lead: "那覇の会社のバッチサーバーが毎晩 cron で動き、その日の売上の CSV を、東京の取引先の SFTP サーバーへ送る。一時名で送ってからリネームし、取引先の取り込みサーバーが拾うまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "office", label: "那覇の会社のLAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "edge", label: "取引先の入口", place: "tokyo", line: 0 },
    { id: "dmz", label: "取引先の DMZ", place: "tokyo", line: 1 },
    { id: "inner", label: "取引先の内部LAN", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（送る側は那覇の会社、受ける側は東京の取引先のサーバー室） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "会社とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京", sub: "IX と取引先のサーバー室", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    via: [["isprt", "core"]],
    sources: [
      ...CABLE,
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(4251, "SSH の全体構成"), RFC(4252, "SSH のユーザー認証"), RFC(4253, "SSH のトランスポート層"), RFC(4254, "SSH のコネクション層"),
    RFC(8731, "curve25519-sha256 の鍵交換"), FILEXFER, OSSH_PROTO, MAN_SFTP, MAN_SFTPSRV, MAN_SSH, MAN_CONF, MAN_SSHD, MAN_SSHDC, MAN_KEYGEN,
    MAN_SCP, OSSH90, RFC(959, "FTP"), RFC(1579, "ファイアウォールを通りやすい FTP（PASV）"), RFC(4217, "FTP over TLS（FTPS）"),
    MAN_CRONTAB, MAN_RENAME, MAN_SHA, RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAPT"), RFC(6335, "ポート番号の割り当て"),
  ],
  devices: [
    /* ---------------- 那覇の会社 ---------------- */
    {
      id: "batch", l: "バッチサーバー", full: "バッチサーバー（SFTP クライアント）", zone: "office", col: 0, row: 1, icon: "server-cog", t: false,
      d: "決まった時刻に人の操作なしで処理（ジョブ）を動かすためのサーバー。夜間の集計やファイルの受け渡しなどを受け持つ。",
      s: [MAN_CRONTAB],
      r: "このシナリオの出発点。毎晩 1時30分に cron が送信のスクリプトを動かし、売上の CSV を取引先へ SFTP で送る。画面の前には誰もいない。",
      c: [
        {
          id: "batch-cron", l: "cron", ly: "L7", v: "30 1 * * * /opt/sales/send.sh",
          r: "crontab に書いた予定どおり、毎日 1時30分に送信のスクリプトを起動する。",
          rel: ["batch-script"],
          c: [
            { id: "batch-batchproc", l: "バッチ処理", ly: "L7", r: "1日分の売上をためておき、夜にまとめて書き出して送る。取引先も夜のうちに取り込む。" },
            { id: "batch-script", l: "シェルスクリプト", ly: "L7", v: "send.sh", r: "書き出し → チェックサムの計算 → sftp で送信 → 結果の確認、の順に動かす台本。" },
            {
              id: "batch-exit", l: "終了コード", t: false, ly: "L7", v: "0 は成功、それ以外は失敗（ssh の接続の失敗は 255）",
              d: "コマンドが終わったときに OS に返す数。0 が成功で、0 以外は失敗を表すのが UNIX 系の決まり。スクリプトはこれを見て次に進むか止まるかを決める。",
              s: [MAN_SFTP, MAN_SSH],
              r: "sftp の -b のバッチモードは、put や rename が1つでも失敗するとそこで止まり、0 以外を返す。スクリプトはそれを見て担当者に知らせる。",
              rel: ["batch-sftp"],
            },
            {
              id: "batch-retry", l: "再実行", t: false, ly: "L7", v: "15分おきに3回まで",
              d: "一時的な失敗（回線の瞬断・相手の再起動など）のあと、同じ処理をもう一度動かすこと。何度動かしても結果が同じになるように作っておく。",
              s: [MAN_SFTP],
              r: "送信に失敗したら少し待って最初から送り直す。同じ一時名で上書きしてからリネームするので、二重に届くことはない。",
              rel: ["batch-tmpname", "app-idem"],
            },
            {
              id: "batch-notify", l: "失敗の通知", t: false, ly: "L7", v: "メールや監視のシステムへ",
              d: "ジョブが失敗したとき、担当者が気づけるように知らせること。夜間のジョブは、知らせがなければ朝まで誰も気づかない。",
              s: [MAN_CRONTAB],
              r: "3回送り直しても失敗したら担当者に知らせ、取引先にも連絡する。",
              rel: ["batch-exit"],
            },
          ],
        },
        {
          id: "batch-csv", l: "CSV形式", full: "売上ファイル（CSV）", ly: "L7", v: "sales_20261224.csv（約 40 MB）",
          r: "その日の売上を1行1件で書き出したファイル。取引先の取り込みサーバーが読む形を、前もって決めておく。",
          rel: ["db-export"],
          c: [{ id: "batch-fname", l: "日付入りのファイル名", t: false, ly: "L7", v: "sales_YYYYMMDD.csv", d: "ファイル名に対象の日付を入れ、何日分のデータかを名前だけで分かるようにする決まり。同じ日の送り直しは同じ名前になる。", s: [MAN_RENAME], r: "取り込み側は名前の日付で、どの日の売上を入れ替えるかを決める。", rel: ["app-idem"] }],
        },
        {
          id: "batch-sum", l: "チェックサムファイル", t: false, ly: "L7", v: "sales_20261224.csv.sha256",
          d: "ファイルのハッシュ値を書いた小さなファイル。受け手が同じ計算をして一致すれば、ファイルが欠けたり壊れたりせずに届いたと分かる。sha256sum で作り、sha256sum --check で確かめる。",
          s: [MAN_SHA],
          r: "CSV と一緒に送る。SSH の MAC は通信の途中の改ざんを見るだけなので、書き出しの失敗や途中で切れたファイルまで含めて、端から端で確かめるために使う。",
          rel: ["app-verify", "batch-mac"],
          c: [
            { id: "batch-sha", l: "SHA-256", ly: "L7", v: "64 桁の16進数", r: "CSV が1バイトでも違えば、まったく違う値になる。" },
            { id: "batch-digest", l: "メッセージダイジェスト", ly: "L7", r: "チェックサムファイルに書くのは、CSV のメッセージダイジェスト（ハッシュ値）。" },
          ],
        },
        {
          id: "batch-sftp", l: "SFTP", ly: "L7", v: "sftp -b put.txt -i ~/.ssh/id_sales sales@sftp.example.com",
          r: "SSH の暗号化した道の中で、ファイルを開く・書く・閉じる・名前を変える、を1つずつ要求として送る。-b で命令の一覧を読み、人の入力なしで動く。",
          rel: ["batch-ssh", "srv-internal"],
          c: [
            {
              id: "batch-cmds", l: "命令の一覧", t: false, ly: "L7", v: "cd /incoming・put sales.csv sales.csv.part・rename …",
              d: "sftp の -b で読ませる、1行に1つの命令を書いたファイル。上から順に実行し、put や rename が失敗するとそこで止まる。",
              s: [MAN_SFTP],
              r: "人が打つ代わりに、送る・名前を変えるの順番を決めておく。",
            },
            { id: "batch-bwlimit", l: "帯域の制限", t: false, ly: "L4", v: "sftp -l 50000（Kbit/s）", d: "OpenSSH の sftp の -l で、転送に使う帯域の上限を Kbit/s で決める機能。", s: [MAN_SFTP], r: "夜間でもほかの業務の通信があるので、会社の回線を使い切らないよう上限を付けられる。" },
            {
              id: "batch-subsys", l: "サブシステム", t: false, ly: "L7", v: "subsystem \"sftp\"",
              d: "SSH のセッションのチャネルで、決まった名前のサービスを起動させる要求。SFTP はこの名前 sftp で起動する。",
              s: [RFC(4254, "SSH のコネクション層"), FILEXFER],
              r: "チャネルを開いたら、シェルではなく sftp のサブシステムを要求する。サーバー側では internal-sftp がこれを受ける。",
              rel: ["batch-channel", "srv-internal"],
            },
            {
              id: "batch-init", l: "SSH_FXP_INIT", full: "SSH_FXP_INIT と SSH_FXP_VERSION", t: false, ly: "L7", v: "版 3",
              d: "SFTP の最初のやり取り。クライアントが使える版を送り、サーバーが使う版と、使える拡張の一覧を返す。",
              s: [FILEXFER],
              r: "OpenSSH どうしでは版3に決まる。サーバーは posix-rename などの拡張が使えることも知らせる。",
              c: [
                {
                  id: "batch-ext", l: "posix-rename の拡張", t: false, ly: "L7", v: "posix-rename@openssh.com",
                  d: "OpenSSH が足した SFTP の拡張。サーバーの OS の rename(2) と同じ意味で名前を変える。版3の SSH_FXP_RENAME は、新しい名前のファイルがすでにあると失敗する決まり。",
                  s: [OSSH_PROTO, FILEXFER],
                  r: "同じ名前のファイルが残っていても、置き換えを1回でできる。",
                  rel: ["batch-rename"],
                },
              ],
            },
            {
              id: "batch-open", l: "SSH_FXP_OPEN", t: false, ly: "L7", v: "/incoming/sales_20261224.csv.part（WRITE・CREAT・TRUNC）",
              d: "SFTP でファイルを開く要求。書く・なければ作る・あれば空にする、などの印を付け、サーバーはハンドル（以後の要求で使う札）を返す。",
              s: [FILEXFER],
              r: "まず一時名のファイルを書き込み用に開く。前の失敗で残っていても空にしてから書く。",
              rel: ["batch-tmpname"],
              c: [{ id: "batch-handle", l: "ハンドル", t: false, ly: "L7", v: "例：\"1\"（中身はサーバーが決める）", d: "SFTP で、開いたファイルを指すためにサーバーが返す札。以後の WRITE や CLOSE はファイル名ではなくこの札で指す。", s: [FILEXFER], r: "書き込みの要求には、このハンドルとオフセットを入れる。" }],
            },
            {
              id: "batch-write", l: "SSH_FXP_WRITE", t: false, ly: "L7", v: "オフセット＋最大 32768 バイト",
              d: "SFTP でファイルに書き込む要求。ハンドル・ファイルの先頭からの位置（オフセット）・データを入れる。要求ごとに番号を付け、返事（SSH_FXP_STATUS）と対応させる。",
              s: [FILEXFER, MAN_SFTP],
              r: "40 MB の CSV を 32 KB ずつに分けて送る。OpenSSH の sftp は1回の要求を既定で 32768 バイトにする。",
              c: [
                { id: "hdr-fxpwrite", hdr: "fxpwrite" },
                {
                  id: "batch-pipeline", l: "要求の先送り", t: false, ly: "L7", v: "-R 64（既定）",
                  d: "前の要求の返事を待たずに、次の要求を続けて送っておくこと。OpenSSH の sftp は既定で 64 個まで返事待ちの要求を持てる。",
                  s: [MAN_SFTP],
                  r: "那覇〜東京の往復を1回ずつ待つと遅いので、返事を待たずに次々送る。",
                  rel: ["batch-bdp", "batch-rtt"],
                },
                { id: "batch-bdp", l: "帯域遅延積", ly: "L4", v: "32 KB × 64 ＝ 2 MB まで返事待ちにできる", r: "往復の時間が長い回線を使い切るには、それだけの量を返事待ちのまま送っておく必要がある。", rel: ["batch-rtt"] },
              ],
            },
            {
              id: "batch-close", l: "SSH_FXP_CLOSE", t: false, ly: "L7",
              d: "SFTP で開いたハンドルを閉じる要求。サーバーはファイルを閉じて結果を返す。",
              s: [FILEXFER],
              r: "全部書き終えたら一時名のファイルを閉じる。成功の返事を見てからリネームに進む。",
            },
            {
              id: "batch-status", l: "SSH_FXP_STATUS", t: false, ly: "L7", v: "SSH_FX_OK・SSH_FX_PERMISSION_DENIED・SSH_FX_FAILURE など",
              d: "SFTP の要求への返事のうち、結果だけを返すもの。0 が成功で、権限がない・ファイルがない・その他の失敗などを番号で返す。",
              s: [FILEXFER],
              r: "1つずつの要求の成否が分かる。失敗が返れば sftp のバッチは止まり、スクリプトが気づく。",
              rel: ["batch-exit"],
            },
            {
              id: "batch-tmpname", l: "一時名で送る", t: false, ly: "L7", v: "sales_20261224.csv.part",
              d: "受け手が拾わない名前でファイルを書き、書き終えてから本当の名前に変えるやり方。書きかけのファイルを相手が読んでしまうのを防ぐ。",
              s: [MAN_RENAME],
              r: "取り込みサーバーは *.csv だけを拾うので、.part のうちは書きかけでも読まれない。途中で切れても .part が残るだけ。",
              rel: ["app-pattern", "batch-rename"],
            },
            {
              id: "batch-rename", l: "リネーム", t: false, ly: "L7", v: "sales_20261224.csv.part → sales_20261224.csv",
              d: "ファイルの中身を動かさずに名前だけを変える操作。同じファイルシステムの中なら、OS の rename(2) は名前の付け替えを1回で済ませ、途中の状態を見せない。",
              s: [MAN_RENAME, FILEXFER, OSSH_PROTO],
              r: "閉じて成功を確かめてから名前を変える。取り込み側から見ると、完全なファイルが一瞬で現れる。",
              rel: ["batch-ext", "srv-fs"],
            },
            {
              id: "batch-resume", l: "途中からの再開", t: false, ly: "L7", v: "put -a",
              d: "途中で切れた転送を、相手にすでにある分の続きから送ること。OpenSSH の sftp では put -a で行う。",
              s: [MAN_SFTP],
              r: "大きなファイルでは使えるが、このスクリプトでは確実さを取り、毎回はじめから送り直して最後にチェックサムで確かめる。",
            },
          ],
        },
        {
          id: "batch-cmp", l: "ほかのファイル転送との違い", t: false, ly: "L7",
          d: "ファイルを送る方法には FTP・FTPS・SCP・SFTP などがあり、暗号化の有無、使うコネクションの数、できる操作が違う。",
          s: [RFC(959, "FTP"), RFC(4217, "FTP over TLS（FTPS）"), OSSH90],
          r: "SFTP を選んだのは、TCP 22 の1本だけで済み、暗号化と公開鍵認証があり、一覧・リネームもできるから。",
          c: [
            {
              id: "batch-ftp", l: "FTP", ly: "L7", v: "制御 TCP 21・データは別のコネクション",
              r: "ユーザー名・パスワードもファイルも平文で流れる。コマンドとデータで別のコネクションを使うので、ファイアウォールの設定が面倒になる。",
              c: [
                { id: "batch-ctrl", l: "制御とデータのコネクション", t: false, ly: "L4", v: "制御 TCP 21・データ TCP 20 か PASV で決めたポート", d: "FTP は、命令と返事をやり取りする制御のコネクションと、ファイルや一覧を運ぶデータのコネクションを別々に張る。データの方はファイルごとに張り直す。", s: [RFC(959, "FTP")], r: "データ用のポート番号は制御のコネクションの中で知らせ合うので、途中の NAT やファイアウォールは中身を読まないと分からない。", rel: ["batch-alg"] },
                { id: "batch-active", l: "アクティブモード", ly: "L4", r: "取引先のサーバーから那覇の会社へデータのコネクションを張るので、会社のルーターの NAPT やファイアウォールで止められやすい。" },
                { id: "batch-passive", l: "パッシブモード", ly: "L4", v: "例：データ用に TCP 50000〜50100 を開ける", r: "向きは内から外になるが、取引先のファイアウォールでデータ用のポートの範囲を広く開けておく必要がある。SFTP なら 22 番だけでよい。" },
                { id: "batch-alg", l: "ALG", ly: "L4", r: "NAT がFTP の PORT・PASV の中のアドレスを書き換える仕組み。FTPS で暗号化されると中身が読めず、働かない。" },
                { id: "batch-sniff", l: "盗聴", ly: "L7", r: "FTP ではパスワードと売上データがそのまま読める。SFTP では全部 SSH の暗号の中。" },
              ],
            },
            { id: "batch-tftp", l: "TFTP", ly: "L7", v: "UDP 69", r: "認証も暗号化もない。機器の設定ファイルの受け渡しなど LAN の中の用途向けで、取引先との受け渡しには使えない。" },
            { id: "batch-ftps", l: "FTPS", ly: "TLS", v: "AUTH TLS・PROT P", r: "FTP を TLS で暗号化したもの。SFTP とは別物で、コネクションが2本ある問題はそのまま残る。認証は証明書とパスワードが中心。" },
            { id: "batch-scp", l: "SCP", ly: "L7", v: "scp（OpenSSH 9.0 から既定で SFTP の手順を使う。-O で昔の手順）", r: "SSH でファイルをコピーするだけの簡単な道具。一覧・リネーム・削除などの操作は持たない。" },
          ],
        },
        {
          id: "batch-ssh", l: "SSH", ly: "L7", v: "OpenSSH 9.9",
          r: "SFTP を運ぶ暗号化した道。TCP 22 の上に、トランスポート層・ユーザー認証層・コネクション層を順に重ねる。",
          c: [
            {
              id: "batch-trans", l: "SSHのトランスポート層", ly: "L7",
              r: "サーバーが本物かを確かめ、鍵を決め、以後のパケットを暗号化と MAC で守る。",
              c: [
                {
                  id: "batch-ver", l: "バージョン交換", t: false, ly: "L7", v: "SSH-2.0-OpenSSH_9.9",
                  d: "TCP の接続ができた直後に、両者が「SSH-2.0-ソフト名」の1行を平文で送り合い、SSH の版を確かめる手順。",
                  s: [RFC(4253, "SSH のトランスポート層")],
                  r: "両方が SSH の版2であることを確かめる。ここまでは暗号化されていない。",
                },
                {
                  id: "batch-kex", l: "鍵交換", ly: "L7", v: "curve25519-sha256",
                  r: "KEXINIT で方式の一覧を送り合ったあと、使い捨ての公開値を交換して共通の秘密を作る。今の OpenSSH の既定は耐量子のハイブリッド方式が先だが、ここでは取引先の設定に合わせて curve25519-sha256 に決まった例。",
                  rel: ["srv-hostkey"],
                  c: [
                    {
                      id: "batch-kexinit", l: "KEXINIT", t: false, ly: "L7", v: "鍵交換・ホスト鍵・暗号・MAC・圧縮の方式の一覧",
                      d: "SSH の鍵交換の始めに、使える方式を好みの順に並べて送り合うメッセージ。種類ごとに、クライアントの一覧で先にあり、サーバーも使える方式に決まる。",
                      s: [RFC(4253, "SSH のトランスポート層")],
                      r: "バッチサーバーと SFTP サーバーが一覧を送り合い、使う組み合わせを決める。共通の方式がなければ、ここで接続が切れる。",
                    },
                    { id: "batch-dh", l: "Diffie-Hellman鍵共有", ly: "L7", r: "ECDH の元になった考え方。盗み見た公開値からは共通の秘密を計算できない。", rel: ["batch-ecdh"] },
                    { id: "batch-ecc", l: "楕円曲線暗号", ly: "L7", v: "Curve25519（鍵交換）・Ed25519（署名）", r: "鍵交換もホスト鍵や利用者の鍵の署名も楕円曲線を使う。短い鍵で同じ強さになる。" },
                    { id: "batch-ecdh", l: "ECDH", ly: "L7", v: "Curve25519 の公開値 32 バイトずつ", r: "サーバーとバッチがそれぞれ公開値を送り、同じ秘密を計算する。秘密そのものは流れない。" },
                    { id: "batch-pfs", l: "前方秘匿性", ly: "L7", r: "毎晩使い捨ての鍵で交換するので、あとで秘密鍵が漏れても、録られた過去の売上ファイルは解読できない。" },
                    { id: "batch-sid", l: "セッションID", tc: ["ccna"], ly: "L7", v: "交換の中身全体の SHA-256", r: "最初の鍵交換で決まる値。公開鍵認証の署名にも入るので、署名を別の接続で使い回せない。", rel: ["batch-sig"] },
                    {
                      id: "batch-newkeys", l: "NEWKEYS", t: false, ly: "L7",
                      d: "SSH で鍵交換が終わったことを知らせ、以後のパケットを新しい鍵で暗号化し始める合図のメッセージ。",
                      s: [RFC(4253, "SSH のトランスポート層")],
                      r: "これを送り合ったあとは、SFTP の要求もファイルの中身も暗号化と MAC つきになる。",
                    },
                  ],
                },
                { id: "batch-aes", l: "共通鍵暗号方式", ly: "L7", v: "例：chacha20-poly1305・aes256-gcm", r: "鍵が決まったあとの SFTP の要求とファイルの中身は、速い共通鍵暗号で暗号化する。", c: [{ id: "batch-conf", l: "機密性", ly: "L7", r: "売上の数字は取引上の秘密。途中のプロバイダや IX で録られても読めない。" }] },
                { id: "batch-mac", l: "MAC", full: "MAC（メッセージ認証符号）", ly: "L7", r: "SSH のパケットごとに付き、途中の書き換えを見つける。届いたファイルが元と同じかまでは見ないので、チェックサムと役割が違う。", rel: ["batch-sum"], c: [{ id: "hdr-sshpkt", hdr: "sshpkt" }] },
              ],
            },
            {
              id: "batch-known", l: "known_hosts", t: false, ly: "L7", v: "~/.ssh/known_hosts",
              d: "SSH のクライアントが、前に確かめたサーバーのホスト鍵を、名前やアドレスと組にして覚えておくファイル。次からは届いたホスト鍵と照らし合わせる。",
              s: [MAN_SSH],
              r: "取引先のホスト鍵を前もって登録しておく。毎晩、届いたホスト鍵がこれと同じかを確かめる。",
              rel: ["srv-hostkey"],
              c: [
                {
                  id: "batch-fp", l: "フィンガープリント", t: false, ly: "L7", v: "SHA256:（ホスト鍵のハッシュ値を Base64 にした文字列）",
                  d: "公開鍵をハッシュ関数で短くした値。人が目で見比べやすいように、SHA-256 の値を Base64 で表すことが多い。ssh-keygen -l で表示する。",
                  s: [MAN_KEYGEN, MAN_SSH],
                  r: "最初の登録のとき、取引先から電話や書面など別の道で聞いた値と同じかを確かめる。",
                },
                {
                  id: "batch-strict", l: "BatchMode と StrictHostKeyChecking", t: false, ly: "L7", v: "BatchMode yes・StrictHostKeyChecking yes",
                  d: "OpenSSH のクライアントの設定。BatchMode yes でパスワードやホスト鍵の確認の問いかけを出さなくなり、StrictHostKeyChecking yes で知らないホスト鍵を自動で登録しない。",
                  s: [MAN_CONF],
                  r: "夜中に「yes と答えますか」で止まらず、知らない鍵や変わった鍵ならすぐ失敗にする。",
                },
                {
                  id: "batch-tofu", l: "初回の確認", t: false, ly: "L7", v: "ssh-keyscan の結果を、別の道で聞いたフィンガープリントと照らしてから登録",
                  d: "初めてつなぐサーバーのホスト鍵は照らす相手がないので、利用者が確かめて受け入れ、以後はそれを信じる考え方。TOFU（Trust On First Use）ともいう。",
                  s: [RFC(4251, "SSH の全体構成"), { label: "OpenSSH マニュアル ssh-keyscan(1)", href: "https://man.openbsd.org/ssh-keyscan" }],
                  r: "バッチを動かす前に、人が一度だけ確かめて known_hosts に入れておく。夜中のバッチには確かめる人がいない。",
                },
                { id: "batch-mitm", l: "中間者攻撃", ly: "L7", r: "途中で偽のサーバーが割り込むとホスト鍵が変わる。known_hosts と食い違えば送らないので、売上ファイルを偽物に渡さない。" },
              ],
            },
            {
              id: "batch-auth", l: "SSHのユーザー認証層", ly: "L7", v: "ユーザー sales",
              r: "暗号化した道の中で、バッチが取引先に登録された利用者 sales 本人だと示す。",
              c: [
                {
                  id: "batch-pubkey", l: "公開鍵認証", ly: "L7", v: "方式 publickey・ssh-ed25519",
                  r: "パスワードを置いておかずに済み、総当たりにも強い。人がいないバッチに向く。",
                  rel: ["srv-authkeys"],
                  c: [
                    { id: "batch-keypair", l: "秘密鍵と公開鍵", ly: "L7", v: "~/.ssh/id_sales と id_sales.pub", r: "秘密鍵はバッチサーバーから出さない。公開鍵だけを取引先に渡して登録してもらう。" },
                    { id: "batch-sig", l: "デジタル署名", ly: "L7", r: "セッション ID とユーザー名などに秘密鍵で署名して送る。サーバーは登録された公開鍵で確かめる。", rel: ["batch-sid"] },
                    {
                      id: "batch-pkok", l: "PK_OK", t: false, ly: "L7",
                      d: "公開鍵認証で、署名を付けずに公開鍵だけを示したとき、サーバーが「その鍵なら受け付ける」と答えるメッセージ。",
                      s: [RFC(4252, "SSH のユーザー認証")],
                      r: "先に鍵が登録済みかを確かめてから署名を送る。断られれば、その鍵では署名の計算もしない。",
                    },
                    { id: "batch-replay", l: "リプレイ攻撃", ly: "L7", r: "署名にはこの接続だけのセッション ID が入るので、録った署名を別の接続で送り直してもログインできない。", rel: ["batch-sid"] },
                    {
                      id: "batch-nopass", l: "パスフレーズのない鍵", t: false, ly: "L7", v: "chmod 600 id_sales",
                      d: "秘密鍵のファイルをパスフレーズで暗号化せずに置いたもの。人の入力なしで使えるが、ファイルを盗まれるとそのまま使われる。",
                      s: [MAN_KEYGEN],
                      r: "夜中に自動で使うためパスフレーズを付けない。そのぶん、ファイルの権限を絞り、取引先側で from= と restrict で使い道を狭める。",
                      rel: ["srv-from"],
                    },
                  ],
                },
              ],
            },
            {
              id: "batch-conn", l: "SSHのコネクション層", ly: "L7",
              r: "認証のあと、暗号化した道の中にチャネルを開き、そこで sftp のサブシステムを動かす。",
              c: [
                {
                  id: "batch-channel", l: "チャネル", t: false, ly: "L7", v: "session",
                  d: "SSH の1本の接続の中に作る論理の通り道。種類と番号で区別し、それぞれに受け取れる量（ウィンドウ）がある。",
                  s: [RFC(4254, "SSH のコネクション層")],
                  r: "session のチャネルを1本開き、シェルではなく sftp のサブシステムを要求する。",
                  rel: ["batch-subsys"],
                  c: [{ id: "batch-flow", l: "フロー制御", ly: "L7", v: "SSH_MSG_CHANNEL_WINDOW_ADJUST", r: "チャネルごとに受け取れる量を知らせ、使った分だけ広げ直す。SFTP サーバーの書き込みが追いつかないと、送る側が待たされる。" }],
                },
              ],
            },
          ],
        },
        {
          id: "batch-tcp", l: "TCP", ly: "L4",
          r: "SSH は TCP の上で動く。接続は1本だけで、SFTP の要求もファイルの中身も全部この中を流れる。",
          c: [
            { id: "batch-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK のあと、SSH のバージョン交換が始まる。" },
            {
              id: "batch-port", l: "ポート番号", ly: "L4", v: "50022 → 22",
              r: "宛先は SSH の 22 番。SFTP も同じ 22 番で、FTP のように別のポートは使わない。",
              c: [
                { id: "batch-wk", l: "ウェルノウンポート", ly: "L4", v: "22（SSH）", r: "取引先のファイアウォールで開けるのはこの1つだけ。" },
                { id: "batch-eph", l: "エフェメラルポート", ly: "L4", v: "50022", r: "バッチサーバー側の送信元ポート。接続のたびに OS が選ぶ。" },
              ],
            },
            { id: "batch-tcphdr", l: "TCPヘッダー", full: "TCP ヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "下の図で、ポート番号やフラグが入る場所を確かめる。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "batch-mss", l: "MSS", ly: "L4", v: "1460バイト（IPv6 は 1440）", r: "32 KB の SFTP の要求も、TCP ではこの大きさのセグメントに分かれて流れる。" },
            { id: "batch-rtt", l: "RTT", ly: "L4", v: "那覇〜東京で往復 数十ミリ秒", r: "1つずつ返事を待つと、この時間が要求の数だけ積み重なる。SFTP の要求の先送りで隠す。", rel: ["batch-pipeline"] },
          ],
        },
        {
          id: "batch-ip", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.10.20", v6: "2001:db8:10::20",
          r: "バッチサーバーのアドレス。IPv6 ではこのまま取引先に届くので、取引先の許可リストにもこのアドレスを書く。",
          c: [
            { id: "batch-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "宛先の 198.51.100.22 は自分のネットワークの外だと分かる。" },
            { id: "batch-prefix", l: "プレフィックス長", ly: "L3", ip: 6, v: "/64", r: "宛先の 2001:db8:22::22 は自分の /64 の外だと分かる。" },
            { id: "batch-mtu", l: "MTU", ly: "L2", v: "1500バイト", r: "大きなファイルも、1500 バイトに収まる TCP のセグメントに分けて運ぶ。" },
            { id: "batch-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.10.1", v6: "fe80::1", r: "宛先は会社の外なので、会社のルーターに渡す。" },
            { id: "batch-a", l: "Aレコード", ly: "L7", ip: 4, v: "sftp.example.com. A 198.51.100.22", r: "取引先の SFTP サーバーの IPv4 の入口。実際は取引先のファイアウォールのアドレス。" },
            { id: "batch-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "sftp.example.com. AAAA 2001:db8:22::22", r: "IPv6 では SFTP サーバー自身のアドレス。" },
            { id: "batch-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.10.1 → 00:00:5E:00:53:01", r: "会社のルーターの MAC アドレスを調べて、フレームの宛先にする。" },
            { id: "batch-ndp", l: "近隣探索", ly: "L2", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では ICMPv6 の近隣要請でルーターの MAC アドレスを調べる。" },
            { id: "batch-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "会社のルーターの NAPT で送信元が、取引先のファイアウォールのスタティック NAT で宛先が書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "batch-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:10::20、宛先 2001:db8:22::22 のまま、書き換えなしで届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "db", l: "販売管理DB", full: "販売管理のデータベースサーバー", zone: "office", col: 0, row: 0, icon: "database", t: false,
      d: "店や営業所の売上を記録しておく、会社の販売管理システムのデータベース。",
      s: [MAN_CRONTAB],
      r: "送る売上の元。バッチサーバーがここからその日の分を取り出す。",
      c: [
        {
          id: "db-export", l: "売上の書き出し", t: false, ly: "L7", v: "SELECT … WHERE 売上日 = '2026-12-24'",
          d: "データベースから条件に合う行を取り出し、ほかのシステムが読める形のファイルに書くこと。",
          s: [MAN_CRONTAB],
          r: "締めのあとにその日の売上を取り出し、CSV にする。書き出しが失敗したら、送らずに止める。",
          rel: ["batch-csv"],
        },
        { id: "db-enc", l: "文字コードと改行", t: false, ly: "L7", v: "UTF-8・CRLF", d: "テキストのファイルで、文字を何のバイト列で表すか（UTF-8 や Shift_JIS）と、行の終わりを何で表すか（CRLF や LF）の決まり。", s: [RFC(4180, "CSV の形式")], r: "取引先と合わせておかないと、届いても文字化けや1行ずれで取り込めない。SFTP はバイト列をそのまま運び、変換しない。" },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "会社のルーター", zone: "office", col: 1, row: 1, icon: "router", t: false,
      d: "会社の LAN とプロバイダの回線をつなぐルーター。NAPT や外向きの通信の制御を受け持つ。",
      s: [RFC(3022, "NAPT")],
      r: "会社の出口。IPv4 では送信元を、プロバイダから借りている固定のグローバル IP アドレスに書き換える。",
      c: [
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.10.20:50022 ⇔ 203.0.113.5:61022",
          r: "外へ出るとき送信元を書き換える。取引先からは、会社の 203.0.113.5 から来たように見える。",
          c: [
            { id: "rt-table", l: "変換表", t: false, ly: "L4", v: "192.168.10.20:50022 ⇔ 203.0.113.5:61022", d: "NAPT が、内側のアドレスとポート番号を外側のどのポート番号に置き換えたかを覚えておく表。", s: [RFC(3022, "NAPT")], r: "取引先からの返事の宛先 203.0.113.5:61022 を見て、バッチサーバーに戻す。" },
            { id: "rt-global", l: "グローバルIPアドレス", ly: "L3", v: "203.0.113.5（固定）", r: "取引先のファイアウォールの許可リストに載っているアドレス。変わると届かなくなるので、固定の契約にしている。", rel: ["pfw-allow", "isp-fixed"] },
          ],
        },
        { id: "rt-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:10::/64（会社の LAN）", r: "IPv6 では NAPT がなく、バッチサーバーのアドレス 2001:db8:10::20 がそのまま外に出る。" },
        { id: "rt-ttl", l: "TTL", ly: "L3", v: "64 → 63", r: "ルーターを1台通るごとに1減る（IPv6 ではホップリミット）。" },
        { id: "rt-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → ISP", v6: "::/0 → ISP", r: "インターネットのどこ宛てでも、まずプロバイダへ送る。" },
      ],
    },

    /* ---------------- ISP・インターネット ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "会社の回線を受け、インターネットへ中継する。那覇から本土へは海底ケーブルを通る。",
      c: [
        { id: "isp-fixed", l: "固定IPアドレスの割り当て", t: false, ly: "L3", v4: "203.0.113.5", v6: "2001:db8:10::/64", d: "プロバイダが契約者に、いつも同じ IP アドレス（IPv6 ではプレフィックス）を割り当てること。接続し直しても変わらない。", s: [RFC(8200, "IPv6")], r: "取引先は送信元の IP アドレスで通信を絞るので、会社の側は変わらないアドレスが要る。", rel: ["rt-global", "pfw-allow"] },
        { id: "isp-cable", l: "海底ケーブル", t: false, ly: "L2", v: "沖縄〜九州（八重瀬町〜宮崎 など）", d: "海の底に敷いた光ファイバーの通信ケーブル。島と本土、国と国を結ぶ。", s: CABLE, r: "那覇から本土へは海底ケーブルを通り、九州から国内の基幹回線で東京へ向かう。" },
      ],
    },
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダと取引先の回線の事業者は別々の AS。東京の IX などで経路を交換してつながる。",
      c: [
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "会社のプロバイダと、取引先がつないでいる事業者は、東京の IX などで行き来する。" },
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", v: "AS 64500（会社のプロバイダ）→ AS 64501（取引先の事業者）", d: "1つの方針で運用される IP ネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [{ label: "JPNIC「インターネット用語1分解説：AS（Autonomous System）とは」", href: "https://www.nic.ad.jp/ja/basics/terms/as.html" }, RFC(5398, "文書用の AS 番号")], r: "那覇の会社のプロバイダと、取引先がつないでいる事業者は別々の AS。" },
        { id: "core-route", l: "BGP の経路", ly: "L3", v4: "198.51.100.0/24 → AS 64501", v6: "2001:db8:22::/48 → AS 64501", r: "取引先のアドレスへの経路を BGP で覚えていて、そちらへ送る。" },
        { id: "core-hop", l: "TTL", full: "TTL（途中のルーター）", ly: "L3", v: "63 → 55 など", r: "インターネットのルーターを通るたびに1ずつ減る。" },
      ],
    },

    /* ---------------- 取引先 ---------------- */
    {
      id: "pfw", l: "ファイアウォール", full: "取引先のファイアウォール", zone: "edge", col: 0, row: 1, icon: "wall",
      r: "取引先の入口。インターネットからは、決めた相手の 22 番だけを DMZ の SFTP サーバーへ通す。DMZ と内部LAN の間も区切る。",
      c: [
        {
          id: "pfw-filter", l: "パケットフィルタリング", ly: "L4",
          r: "送信元・宛先のアドレスとポートでルールを上から照らし、最初に合ったもので決める。",
          c: [
            {
              id: "pfw-allow", l: "許可リスト", ly: "L4", v4: "送信元 203.0.113.5/32 → 宛先 TCP 22 許可", v6: "送信元 2001:db8:10::20/128 → 宛先 TCP 22 許可",
              r: "那覇の会社のアドレスからの 22 番だけを通す。鍵を盗まれても、ほかの場所からは接続すらできない。",
              rel: ["rt-global", "srv-from"],
            },
            { id: "pfw-deny", l: "暗黙の deny", ly: "L4", r: "許可リストにない送信元は、最後の「ほかは全部拒否」で黙って捨てる。RST も返さない。" },
            { id: "pfw-scan", l: "ポートスキャン", ly: "L4", r: "22 番を世界中に開けると、毎日のようにスキャンされる。送信元を絞れば、ほとんどが入口で消える。" },
            { id: "pfw-brute", l: "ブルートフォース攻撃", ly: "L7", r: "22 番に届けばパスワードの総当たりが来る。送信元の制限と公開鍵認証だけにする設定で二重に防ぐ。", rel: ["srv-nopw"] },
          ],
        },
        { id: "pfw-stateful", l: "ステートフルインスペクション", ly: "L4", r: "許可した接続を状態表に覚え、その戻りのパケットは自動で通す。" },
        { id: "pfw-ids", l: "IDS", ly: "L7", r: "22 番への怪しい試み（総当たりやスキャン）を見つけて知らせる。SSH の中身は暗号化されているので、見るのは接続の数や送信元。" },
        { id: "pfw-pub", l: "グローバルIPアドレス", ly: "L3", ip: 4, v: "198.51.100.22（sftp.example.com）", r: "取引先が外に見せている SFTP の入口。DNS の A レコードの値。" },
        { id: "pfw-snat", l: "スタティック NAT", ly: "L3", ip: 4, v: "198.51.100.22 ⇔ 172.16.10.22", r: "公開用のアドレス宛ての通信を、DMZ の SFTP サーバーの私設アドレスへ1対1で書き換える。" },
        { id: "pfw-dmz", l: "DMZ", ly: "L3", v4: "172.16.10.0/24", v6: "2001:db8:22::/64", r: "外から届くのは DMZ の SFTP サーバーまで。内部LAN へは内側から取りに行く向きだけを許す。", rel: ["app-fetch"] },
        {
          id: "pfw-log", l: "拒否のログ", t: false, ly: "L4", v: "DENY TCP 203.0.113.77:61022 → 198.51.100.22:22",
          d: "ファイアウォールがルールで捨てた通信を、時刻・送信元・宛先とともに記録したもの。届かない原因を調べるときに見る。",
          s: [{ label: "NIST SP 800-41 Rev. 1「Guidelines on Firewalls and Firewall Policy」", href: "https://csrc.nist.gov/pubs/sp/800/41/r1/final" }],
          r: "会社の側から「つながらない」と言われたら、取引先はここで送信元のアドレスを確かめる。",
        },
      ],
    },
    {
      id: "sftpsrv", l: "SFTPサーバー", full: "取引先の SFTP サーバー", zone: "dmz", col: 0, row: 1, icon: "folders", t: false,
      d: "SFTP でファイルを受け取るサーバー。OpenSSH の sshd が SSH の接続を受け、SFTP のサブシステムで読み書きを受け付ける。",
      s: [MAN_SSHD, MAN_SFTPSRV],
      r: "売上ファイルの受け口。取引先ごとに閉じ込めたディレクトリの中だけで、書き込みとリネームを許す。",
      c: [
        {
          id: "srv-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "172.16.10.22", v6: "2001:db8:22::22",
          r: "SFTP サーバー自身のアドレス。",
          c: [
            { id: "srv-private", l: "プライベートIPアドレス", ly: "L3", ip: 4, v: "172.16.10.22", r: "IPv4 では DMZ の私設アドレス。外からはファイアウォールのスタティック NAT を通して届く。", rel: ["pfw-snat"] },
            { id: "srv-gua", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:22::22", r: "IPv6 では DNS の AAAA レコードの値そのもの。NAT はない。" },
          ],
        },
        {
          id: "srv-sshd", l: "デーモン", full: "sshd（SSH のデーモン）", ly: "L7", v: "sshd（TCP 22 で待つ）",
          r: "22 番で接続を待ち、鍵交換・認証のあと、sftp のサブシステムの要求を受ける。",
          c: [
            { id: "srv-hostkey", l: "ホスト鍵", ly: "L7", v: "ssh-ed25519（/etc/ssh/ssh_host_ed25519_key）", r: "鍵交換のときに、このサーバーの秘密鍵で署名して本物だと示す。サーバーを入れ替えると変わるので、取引先に前もって知らせてもらう。", rel: ["batch-known"] },
            {
              id: "srv-authkeys", l: "authorized_keys", t: false, ly: "L7", v: "/home/sales/.ssh/authorized_keys",
              d: "SSH のサーバーで、その利用者としてログインしてよい公開鍵を1行に1つ書いておくファイル。行の頭に制限のオプションを付けられる。",
              s: [MAN_SSHD],
              r: "那覇の会社から受け取った公開鍵を登録する。署名がこの鍵で確かめられれば認証が通る。",
              c: [
                {
                  id: "srv-from", l: "from= と restrict", t: false, ly: "L7", v: "from=\"203.0.113.5,2001:db8:10::20\",restrict ssh-ed25519 AAAA…",
                  d: "authorized_keys の行の頭に付ける制限。from= は使ってよい送信元のアドレスを、restrict はポートフォワーディング・エージェント転送・端末の割り当てなどをまとめて禁止する。",
                  s: [MAN_SSHD],
                  r: "鍵が盗まれても、会社のアドレス以外からは使えず、ファイルの受け渡し以外の使い道もない。",
                  rel: ["pfw-allow", "batch-nopass"],
                },
                { id: "srv-perm", l: "ファイルアクセス権", ly: "L7", v: "~/.ssh は 700、authorized_keys は 600", r: "本人以外が書き換えられる権限だと、sshd は StrictModes（既定で有効）によりこのファイルを使わない。" },
              ],
            },
            {
              id: "srv-nopw", l: "パスワード認証を止める", t: false, ly: "L7", v: "PasswordAuthentication no",
              d: "sshd の設定で、パスワードでのログインを受け付けないようにすること。公開鍵認証など、ほかの方式だけが残る。",
              s: [MAN_SSHDC],
              r: "総当たりで当てられるものを置かない。",
            },
            { id: "srv-syslog", l: "syslog", ly: "L7", v: "Accepted publickey for sales from 203.0.113.5 port 61022 ssh2", r: "認証の成功や失敗を記録する。失敗の理由（権限の誤りなど）もここに出る。" },
          ],
        },
        {
          id: "srv-internal", l: "internal-sftp", t: false, ly: "L7", v: "Match User sales / ForceCommand internal-sftp -l INFO",
          d: "sshd の中で動く SFTP のサーバー。ForceCommand で指定すると、その利用者はシェルを使えず SFTP だけになり、別のプログラムを置かずに chroot の中で動ける。",
          s: [MAN_SSHDC, MAN_SFTPSRV],
          r: "利用者 sales にはシェルを渡さず、SFTP だけを使わせる。",
          rel: ["batch-subsys"],
          c: [
            { id: "srv-match", l: "Match User", t: false, ly: "L7", v: "Match User sales", d: "sshd_config で、条件（利用者・グループ・送信元のアドレスなど）に合う接続にだけ、続く設定を当てる書き方。", s: [MAN_SSHDC], r: "管理者の通常のログインはそのままに、取引先の利用者だけを SFTP 専用・chroot にする。" },
            { id: "srv-access", l: "アクセスログ", ly: "L7", v: "例：open \"/incoming/sales_20261224.csv.part\" flags WRITE,CREATE,TRUNCATE …", r: "internal-sftp -l INFO で、誰がいつどのファイルを開き、名前を変えたかを残す。届いた・届かないの言い合いを記録で決着できる。" },
          ],
        },
        {
          id: "srv-chroot", l: "chroot", t: false, ly: "L7", v: "ChrootDirectory /sftp/%u",
          d: "プロセスから見たルートディレクトリを、決めたディレクトリに付け替えること。その外のファイルは見えず、たどれない。OpenSSH は ChrootDirectory で使う。",
          s: [MAN_SSHDC],
          r: "sales には /sftp/sales の中だけが / に見える。ほかの取引先のファイルやサーバーの設定には届かない。",
          c: [
            { id: "srv-root", l: "ルートディレクトリ", ly: "L7", v: "/sftp/sales が / に見える", r: "ChrootDirectory の道すじは、全部 root の持ち物で、グループやほかの人が書けないことが条件。" },
            {
              id: "srv-incoming", l: "受け口のディレクトリ", t: false, ly: "L7", v: "/incoming（実体は /sftp/sales/incoming）",
              d: "chroot の中で、利用者が書き込めるように用意したディレクトリ。chroot の一番上は root の持ち物で書けないので、その下に作る。",
              s: [MAN_SSHDC],
              r: "sales が書けるのはここだけ。一時名のファイルもリネームもこの中で行う。",
            },
            { id: "srv-trav", l: "ディレクトリトラバーサル", ly: "L7", r: "../ をたどっても chroot の外には出られない。" },
            { id: "srv-quota", l: "ディスククオータ", ly: "L7", v: "sales は 10 GB まで", r: "1つの取引先がディスクを埋め尽くして、ほかの受け取りまで止めないよう上限を付ける。" },
            { id: "srv-least", l: "最小権限の原則", ly: "L7", r: "取引先には「自分の受け口に書いて名前を変える」ことだけを許す。" },
          ],
        },
        {
          id: "srv-fs", l: "ファイルシステム", ly: "L7", v: "/sftp は1つのファイルシステム",
          r: "一時名と本当の名前が同じファイルシステムにあるので、リネームは中身を動かさず名前の付け替えだけで終わる。",
          rel: ["batch-rename"],
        },
      ],
    },
    {
      id: "app", l: "取り込みサーバー", full: "取引先の取り込みサーバー", zone: "inner", col: 0, row: 1, icon: "server", t: false,
      d: "外から届いたファイルを読み、自社のシステムのデータベースに登録する、取引先の内部のサーバー。",
      s: [MAN_SFTP],
      r: "届いた売上ファイルを、内部LAN から DMZ の SFTP サーバーへ取りに行き、自社のシステムに取り込む。",
      c: [
        {
          id: "app-fetch", l: "内側から取りに行く", t: false, ly: "L7", v: "5分おきに sftp で一覧を見る",
          d: "DMZ のサーバーから内部LAN へ接続させず、内部LAN のサーバーのほうから決まった間隔で DMZ へ見に行く形。DMZ が乗っ取られても内部へは入られにくい。",
          s: [{ label: "NIST SP 800-41 Rev. 1「Guidelines on Firewalls and Firewall Policy」", href: "https://csrc.nist.gov/pubs/sp/800/41/r1/final" }],
          r: "ファイアウォールは内部LAN → DMZ の 22 番だけを許す。",
          rel: ["pfw-dmz"],
        },
        {
          id: "app-pattern", l: "拾う名前の決まり", t: false, ly: "L7", v: "*.csv だけ（*.part は無視）",
          d: "受け口のディレクトリの中から、取り込むファイルを名前の形で選ぶ決まり。送る側と前もって決めておく。",
          s: [MAN_RENAME],
          r: "書きかけの .part は見ないので、リネームされて現れた完全なファイルだけを取り込む。",
          rel: ["batch-tmpname"],
        },
        {
          id: "app-verify", l: "チェックサムの照合", t: false, ly: "L7", v: "sha256sum --check sales_20261224.csv.sha256",
          d: "届いたファイルのハッシュ値を計算し、送り手が付けた値と比べること。一致しなければ壊れているか足りないので、取り込まない。",
          s: [MAN_SHA],
          r: "一致したら取り込み、違えば那覇の会社に送り直しを頼む。",
          rel: ["batch-sum"],
        },
        {
          id: "app-move", l: "取り込み済みへ移す", t: false, ly: "L7", v: "/incoming → /done",
          d: "取り込みが終わったファイルを別のディレクトリへ移し、次の見回りで同じファイルを拾わないようにすること。",
          s: [MAN_SFTP],
          r: "移したあとに残る *.csv は、まだ取り込んでいないものだけになる。",
        },
        {
          id: "app-alert", l: "届かないときの連絡", t: false, ly: "L7", v: "朝 6時までに届かなければ",
          d: "決まった時刻までにファイルが届かないことを、受け手の側でも見張って知らせる仕組み。送り手の通知が届かない場合の備え。",
          s: [MAN_CRONTAB],
          r: "那覇の会社の側が気づかない失敗（通知の設定漏れなど）も、取引先の側で拾える。",
        },
        { id: "app-idem", l: "べき等", ly: "L7", r: "同じ日付のファイルを二度取り込んでも、日付ごとに入れ替えるので結果は同じ。送り直しがあっても売上が二重にならない。", rel: ["batch-retry"] },
      ],
    },
  ],
  links: [
    ["db", "batch"], ["batch", "rt"], ["rt", "isprt"], ["isprt", "core"], ["core", "pfw"], ["pfw", "sftpsrv"], ["pfw", "app"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "毎晩 1時30分、cron がバッチサーバーの送信のスクリプトを起動する。まず販売管理 DB からその日の売上を取り出し、CSV に書き出す。", path: ["batch", "db", "batch"], on: ["batch-cron", "batch-batchproc", "batch-script", "db-export", "batch-csv", "batch-fname", "db-enc"] },
    { t: "CSV の SHA-256 を計算してチェックサムファイルを作る。送る命令（put・rename）を書いた一覧を用意する。", path: ["batch"], on: ["batch-sum", "batch-sha", "batch-digest", "batch-sftp", "batch-cmds"] },
    { ip: 4, t: "sftp.example.com の A レコードを引き、198.51.100.22（取引先のファイアウォールの公開用アドレス）を得る。会社のルーターの MAC アドレスは ARP で調べる。", path: ["batch", "rt", "isprt"], on: ["batch-a", "batch-arp", "batch-gw", "batch-mask", "pfw-pub"] },
    { ip: 6, t: "sftp.example.com の AAAA レコードを引き、2001:db8:22::22 を得る。ルーター fe80::1 の MAC アドレスは近隣探索で調べる。", path: ["batch", "rt", "isprt"], on: ["batch-aaaa", "batch-ndp", "batch-gw", "batch-prefix"] },
    { ip: 4, t: "TCP 22 番へ SYN を送る。会社のルーターは NAPT で送信元を固定のグローバル IP アドレス 203.0.113.5 に書き換え、海底ケーブルを通って東京へ。", path: ["batch", "rt", "isprt", "core", "pfw"], pk: [
      { seg: ["batch", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.10.20", dip: "198.51.100.22", ttl: "64", sport: "50022", dport: "22" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.22", ttl: "63", sport: "61022", dport: "22", note: "NAPT で送信元の IP とポートが会社の固定のアドレスに書き換わる。MAC は付け替え、TTL は1減る。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "203.0.113.5", dip: "198.51.100.22", ttl: "62", sport: "61022", dport: "22" },
    ], on: ["batch-3way", "batch-port", "batch-wk", "batch-eph", "rt-napt", "rt-table", "rt-global", "rt-ttl", "isp-cable", "isp-fixed", "batch-mss", "batch-mtu"] },
    { ip: 6, t: "TCP 22 番へ SYN を送る。IPv6 では NAPT がなく、送信元 2001:db8:10::20 のまま東京へ向かう。", path: ["batch", "rt", "isprt", "core", "pfw"], pk: [
      { seg: ["batch", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "64", sport: "50022", dport: "22" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "63", sport: "50022", dport: "22", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "62", sport: "50022", dport: "22" },
    ], on: ["batch-3way", "batch-port", "batch-wk", "batch-eph", "rt-gua", "rt-ttl", "isp-cable", "isp-fixed", "batch-mss", "batch-mtu"] },
    { ip: 4, t: "取引先のファイアウォールが、送信元 203.0.113.5 が許可リストに合うのを確かめて通す。スタティック NAT で宛先を DMZ の 172.16.10.22 に書き換える。", path: ["core", "pfw", "sftpsrv"], pk: [
      { seg: ["core", "pfw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "203.0.113.5", dip: "198.51.100.22", ttl: "55", sport: "61022", dport: "22", note: "インターネットのルーターを何台も通るので、TTL はその数だけ減っている。" },
      { seg: ["pfw", "sftpsrv"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.5", dip: "172.16.10.22", ttl: "54", sport: "61022", dport: "22", note: "スタティック NAT で宛先だけが DMZ の私設アドレスに変わる。送信元は会社のアドレスのままなので、サーバーのログにも 203.0.113.5 が残る。" },
    ], on: ["pfw-filter", "pfw-allow", "pfw-snat", "pfw-dmz", "pfw-pub", "pfw-ids", "core-hop", "core-ix", "core-as", "core-route", "srv-private"] },
    { ip: 6, t: "取引先のファイアウォールが、送信元 2001:db8:10::20 が許可リストに合うのを確かめて通す。アドレスは書き換えない。", path: ["core", "pfw", "sftpsrv"], pk: [
      { seg: ["core", "pfw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "55", sport: "50022", dport: "22", note: "インターネットのルーターを何台も通るので、ホップリミットはその数だけ減っている。" },
      { seg: ["pfw", "sftpsrv"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "54", sport: "50022", dport: "22", note: "ファイアウォールはルーターとして MAC を付け替え、ホップリミットを1減らすだけ。" },
    ], on: ["pfw-filter", "pfw-allow", "pfw-dmz", "pfw-ids", "core-hop", "core-ix", "core-as", "core-route", "srv-gua"] },
    { t: "SFTP サーバーが SYN/ACK を返し、バッチサーバーが ACK を返して TCP の接続ができる。戻りはファイアウォールのステートフルインスペクションで通る。", path: ["sftpsrv", "pfw", "core", "isprt", "rt", "batch"], on: ["batch-3way", "pfw-stateful", "srv-sshd"] },
    { t: "両方が「SSH-2.0-OpenSSH_9.9」の1行を平文で送り合い、SSH の版2であることを確かめる。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv", "pfw", "core", "isprt", "rt", "batch"], on: ["batch-ssh", "batch-trans", "batch-ver"] },
    { t: "KEXINIT で方式を決め、curve25519-sha256 で使い捨ての公開値を送り合う。サーバーは交換の中身にホスト鍵で署名して返す。最初の交換のハッシュがセッション ID になる。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv", "pfw", "core", "isprt", "rt", "batch"], on: ["batch-kex", "batch-kexinit", "batch-ecdh", "batch-dh", "batch-ecc", "batch-pfs", "batch-sid", "srv-hostkey"] },
    { t: "届いたホスト鍵を known_hosts と照らし、登録済みのものと同じなので先へ進む。BatchMode yes なので、違っていれば問いかけずに失敗する。以後のパケットは暗号化と MAC つきになる。", path: ["batch"], on: ["batch-known", "batch-fp", "batch-strict", "batch-mitm", "batch-tofu", "batch-newkeys", "batch-aes", "batch-conf", "batch-mac"] },
    { t: "公開鍵認証。セッション ID などに秘密鍵で署名して送る。sshd は authorized_keys の公開鍵で署名を確かめ、from= の送信元とファイルの権限も見て通す。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv"], on: ["batch-auth", "batch-pubkey", "batch-keypair", "batch-pkok", "batch-sig", "batch-replay", "batch-nopass", "srv-authkeys", "srv-from", "srv-perm", "srv-syslog"] },
    { t: "session のチャネルを開き、sftp のサブシステムを要求する。sshd は ForceCommand で internal-sftp を動かし、/sftp/sales に chroot する。SSH_FXP_INIT と VERSION で版3と拡張の一覧が決まる。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv"], on: ["batch-conn", "batch-channel", "batch-subsys", "batch-init", "batch-ext", "srv-internal", "srv-match", "srv-chroot", "srv-root", "srv-least"] },
    { t: "SSH_FXP_OPEN で /incoming/sales_20261224.csv.part を書き込み用に開く。chroot の中なので、実体は /sftp/sales/incoming にできる。サーバーはハンドルを返す。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv"], on: ["batch-open", "batch-handle", "batch-tmpname", "srv-incoming", "srv-trav", "srv-access", "srv-quota"] },
    { ip: 4, t: "SSH_FXP_WRITE で 32 KB ずつ書く。返事を待たずに 64 個まで先に送り、往復の時間を隠す。中身は SSH の暗号の中なので、途中の機器からはポート 22 の TCP にしか見えない。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv"], pk: [
      { seg: ["batch", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.10.20", dip: "198.51.100.22", ttl: "64", sport: "50022", dport: "22", "中身": "SSH のパケット（暗号化）の中に SSH_FXP_WRITE 32768 バイト" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "203.0.113.5", dip: "198.51.100.22", ttl: "63", sport: "61022", dport: "22", "中身": "変わらない（暗号化のまま）", note: "NAPT は IP とポートだけを書き換える。SSH の中身には触れず、FTP のような ALG も要らない。" },
      { seg: ["pfw", "sftpsrv"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "203.0.113.5", dip: "172.16.10.22", ttl: "54", sport: "61022", dport: "22", "中身": "変わらない（暗号化のまま）", note: "スタティック NAT で宛先が書き換わる。sshd が復号して、internal-sftp が書き込む。" },
    ], on: ["batch-write", "batch-pipeline", "batch-bdp", "batch-rtt", "batch-bwlimit", "batch-flow", "batch-aes", "batch-mac"] },
    { ip: 6, t: "SSH_FXP_WRITE で 32 KB ずつ書く。返事を待たずに 64 個まで先に送り、往復の時間を隠す。アドレスは端から端まで書き換わらない。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv"], pk: [
      { seg: ["batch", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "64", sport: "50022", dport: "22", "中身": "SSH のパケット（暗号化）の中に SSH_FXP_WRITE 32768 バイト" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "63", sport: "50022", dport: "22", "中身": "変わらない（暗号化のまま）" },
      { seg: ["pfw", "sftpsrv"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:10::20", dip: "2001:db8:22::22", ttl: "54", sport: "50022", dport: "22", "中身": "変わらない（暗号化のまま）", note: "変わるのは MAC とホップリミットだけ。" },
    ], on: ["batch-write", "batch-pipeline", "batch-bdp", "batch-rtt", "batch-bwlimit", "batch-flow", "batch-aes", "batch-mac"] },
    { t: "最後まで書いたら SSH_FXP_CLOSE で閉じ、SSH_FX_OK の返事を確かめる。チェックサムファイルも同じように一時名で送る。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv", "pfw", "core", "isprt", "rt", "batch"], on: ["batch-close", "batch-status", "batch-sum"] },
    { t: "posix-rename で .part を sales_20261224.csv に変える。同じファイルシステムの中なので、名前の付け替えだけで一瞬で終わり、書きかけの姿は誰にも見えない。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv"], on: ["batch-rename", "batch-ext", "srv-fs", "srv-incoming"] },
    { t: "全部の命令が成功したので sftp が終わり、チャネルと TCP の接続を閉じる。終了コード 0 を見て、スクリプトは「送信済み」を記録する。", path: ["sftpsrv", "pfw", "core", "isprt", "rt", "batch"], on: ["batch-exit", "batch-status", "srv-syslog"] },
    { ip: 4, t: "取引先の取り込みサーバーが、5分おきの見回りで内部LAN から DMZ の SFTP サーバーへつなぎ、*.csv だけを取ってくる。ファイアウォールは内部LAN → DMZ の向きだけを許す。", path: ["app", "pfw", "sftpsrv"], pk: [
      { seg: ["app", "pfw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:50", sip: "172.16.20.30", dip: "172.16.10.22", ttl: "64", sport: "52000", dport: "22" },
      { seg: ["pfw", "sftpsrv"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "172.16.20.30", dip: "172.16.10.22", ttl: "63", sport: "52000", dport: "22", note: "内部LAN と DMZ の間は NAT なし。ファイアウォールはルーターとして MAC を付け替え、TTL を1減らす。" },
    ], on: ["app-fetch", "app-pattern", "pfw-dmz", "pfw-filter"] },
    { ip: 6, t: "取引先の取り込みサーバーが、5分おきの見回りで内部LAN から DMZ の SFTP サーバーへつなぎ、*.csv だけを取ってくる。ファイアウォールは内部LAN → DMZ の向きだけを許す。", path: ["app", "pfw", "sftpsrv"], pk: [
      { seg: ["app", "pfw"], dmac: "00:00:5E:00:53:32", smac: "00:00:5E:00:53:50", sip: "2001:db8:22:20::30", dip: "2001:db8:22::22", ttl: "64", sport: "52000", dport: "22" },
      { seg: ["pfw", "sftpsrv"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "2001:db8:22:20::30", dip: "2001:db8:22::22", ttl: "63", sport: "52000", dport: "22", note: "ファイアウォールはルーターとして MAC を付け替え、ホップリミットを1減らす。" },
    ], on: ["app-fetch", "app-pattern", "pfw-dmz", "pfw-filter"] },
    { t: "取り込みサーバーは sha256sum --check で値が合うのを確かめてから、その日の売上を取り込む。同じ日付は入れ替えるので、送り直しがあっても二重にならない。", path: ["sftpsrv", "pfw", "app"], on: ["app-verify", "app-idem", "app-move", "app-alert", "batch-sum"] },
    { t: "（比べると）FTP なら制御とデータで2本のコネクションが要り、パッシブモードのポートの範囲も開ける必要があった。パスワードも平文。FTPS は暗号化されるが2本のまま、SCP はリネームができない。SFTP は 22 番の1本で済む。", path: ["batch"], on: ["batch-cmp", "batch-ftp", "batch-active", "batch-passive", "batch-alg", "batch-sniff", "batch-ctrl", "batch-tftp", "batch-ftps", "batch-scp"] },
  ],

  faults: [
    {
      id: "src-ip-changed", l: "送信元の IP アドレスが変わり、取引先の FW で止まる",
      after: 4,
      at: "pfw",
      steps: [
        { t: "会社の回線を予備の回線に切り替えた日、送信元が許可リストにないアドレス（IPv4 は予備回線の 203.0.113.77、IPv6 は予備回線のプレフィックスの 2001:db8:11::20）になっていた。SYN はいつもどおり東京まで届く。", path: ["batch", "rt", "isprt", "core", "pfw"], pk: [
          { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: ["203.0.113.77", "2001:db8:11::20"], dip: ["198.51.100.22", "2001:db8:22::22"], ttl: "63", sport: ["61022", "50022"], dport: "22", note: "送信元が許可リストの 203.0.113.5（2001:db8:10::20）と違う。" },
        ], on: ["rt-napt", "rt-global", "isp-fixed", "batch-3way"] },
        { t: "取引先のファイアウォールは許可リストに合わないので、暗黙の deny で黙って捨て、拒否のログに残す。RST も返らないので、バッチサーバーは SYN を送り直し続ける。", path: ["pfw"], on: ["pfw-allow", "pfw-deny", "pfw-log"] },
        { t: "しばらくして sftp は「ssh: connect to host sftp.example.com port 22: Connection timed out」で終わり、終了コード 255 を返す。スクリプトが担当者に送信の失敗を知らせる。", path: ["batch"], on: ["batch-exit", "batch-retry", "batch-notify"] },
      ],
      check: "タイムアウト（拒否ではない）なら途中で捨てられている。会社の今の送信元アドレスを確かめ、取引先に FW の拒否のログを見てもらい、許可リストと authorized_keys の from= の両方を直してもらう。",
    },
    {
      id: "hostkey-changed", l: "取引先がサーバーを入れ替え、ホスト鍵が変わる",
      after: 11,
      at: "sftpsrv",
      steps: [
        { t: "取引先が SFTP サーバーを新しい機械に入れ替え、ホスト鍵が作り直されていた。鍵交換で届いたホスト鍵の署名は正しいが、鍵そのものが known_hosts の登録と違う。", path: ["sftpsrv", "pfw", "core", "isprt", "rt", "batch"], on: ["srv-hostkey", "batch-kex", "batch-known", "batch-fp"] },
        { t: "ssh は中間者攻撃の恐れがあるとみなす。BatchMode yes と StrictHostKeyChecking yes なので問いかけず、認証に進まないまま接続を切る。売上ファイルは1バイトも送らない。", path: ["batch"], on: ["batch-strict", "batch-mitm"] },
        { t: "ログには「WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!」と「Host key verification failed.」が出て、sftp は終了コード 255 で終わる。", path: ["batch"], on: ["batch-exit"] },
      ],
      check: "ssh-keygen -F sftp.example.com -l で登録済みのフィンガープリントを見て、取引先から電話など別の道で新しい値を聞いて照らす。合っていれば ssh-keygen -R で古い鍵を消して新しい鍵を登録する。",
    },
    {
      id: "authkeys-perm", l: "authorized_keys の権限の誤りで公開鍵認証が通らない",
      after: 12,
      at: "sftpsrv",
      steps: [
        { t: "取引先の担当者が鍵を登録し直したとき、authorized_keys をグループも書ける権限（664）で作ってしまった。バッチサーバーはいつもどおり秘密鍵で署名して送る。", path: ["batch", "rt", "isprt", "core", "pfw", "sftpsrv"], on: ["batch-pubkey", "batch-sig", "srv-authkeys"] },
        { t: "sshd は StrictModes により、他人が書き換えられるファイルの鍵は信用せず、このファイルを使わない。syslog に「Authentication refused: bad ownership or modes for file /home/sales/.ssh/authorized_keys」と残し、認証の失敗を返す。", path: ["sftpsrv"], on: ["srv-perm", "srv-syslog", "srv-nopw"] },
        { t: "パスワード認証も止めてあるので、ほかに試す方式がない。sftp は「Permission denied (publickey).」で終わり、終了コード 255 を返す。", path: ["sftpsrv", "pfw", "core", "isprt", "rt", "batch"], on: ["batch-auth", "batch-exit"] },
      ],
      check: "sftp -vvv で、ホスト鍵の確認は通り、公開鍵を出したところで断られているかを見る。取引先にサーバーの認証のログを見てもらい、chmod 700 ~/.ssh と chmod 600 authorized_keys で直してもらう。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "受け取る機器の MAC アドレス。最初の区間では会社のルーターの 00:00:5E:00:53:01。"],
        ["送信元MACアドレス", 48, "送った機器の MAC アドレス。最初の区間ではバッチサーバーの 00:00:5E:00:53:0A。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "ルーターを通るたびに1減る。0 で捨てる。"],
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL やアドレスが変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.10.20（NAPT のあとは 203.0.113.5）。"], ["宛先IPアドレス", 32, "198.51.100.22（取引先のスタティック NAT のあとは 172.16.10.22）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:10::20。"], ["宛先IPアドレス", 128, "2001:db8:22::22。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50022（NAPT のあとは 61022）。"], ["宛先ポート", 16, "22（SSH。SFTP も同じ）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    sshpkt: {
      title: "SSH のバイナリパケット", src: [RFC(4253, "SSH のトランスポート層")],
      fields: [
        ["パケット長", 32, "パディング長・ペイロード・パディングを合わせた長さ（バイト）。MAC は含まない。"],
        ["パディング長", 8, "後ろのランダムなパディングの長さ。4〜255 バイト。"],
        ["ペイロード", 0, "SSH のメッセージ。チャネルのデータとして、SFTP の要求（SSH_FXP_WRITE など）がここに入る。"],
        ["ランダムなパディング", 0, "暗号のブロックの長さの倍数にそろえ、中身の長さを分かりにくくする詰め物。"],
        ["MAC", 0, "パケットの番号と中身から計算する値。途中の書き換えを見つける。AEAD の暗号（chacha20-poly1305・aes-gcm）では暗号の認証タグがこの位置に入る。"],
      ],
    },
    fxpwrite: {
      title: "SFTP の SSH_FXP_WRITE（版3）", src: [FILEXFER],
      fields: [
        ["長さ", 32, "この SFTP のメッセージの長さ（この欄自身は含まない）。"],
        ["タイプ", 8, "メッセージの種類。SSH_FXP_WRITE は 6（OPEN は 3、CLOSE は 4、RENAME は 18、STATUS は 101）。"],
        ["要求の番号", 32, "要求ごとに付ける番号。返事の SSH_FXP_STATUS に同じ番号が入り、先送りした要求と対応させる。"],
        ["ハンドル", 0, "SSH_FXP_OPEN で受け取った札（長さ 32 ビット＋中身）。どのファイルに書くかを表す。"],
        ["オフセット", 64, "ファイルの先頭から何バイト目に書くか。"],
        ["データ", 0, "書き込む中身（長さ 32 ビット＋中身）。OpenSSH の sftp は既定で最大 32768 バイト。"],
      ],
    },
  },
};
