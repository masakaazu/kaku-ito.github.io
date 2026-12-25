/*
  シナリオ10：那覇の自宅 PC から、東京のクラウドの Linux サーバーに SSH でログインする

  書き方は web.mjs の冒頭と同じ（build.mjs が common/netmap/ssh.json に変える）
    id・l・full・t・tc・ly・r・d・s・v / v4 / v6・ip・rel・c・hdr

  例の値は説明用に予約されたもの（RFC 5737 の 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24、
  RFC 3849 の 2001:db8::/32）と、私設の 192.168.0.0/16・10.0.0.0/8 を使う。
  クラウドは特定の事業者ではなく、よくある形（VPC・インターネットゲートウェイ・セキュリティグループ）で描く。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const NIST215 = { label: "NIST SP 800-215「Guide to a Secure Enterprise Network Landscape」（VPC などクラウドの中の私設ネットワーク）", href: "https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-215.pdf" };
const NIST125B = { label: "NIST SP 800-125B「Secure Virtual Network Configuration for VM Protection」（仮想ファイアウォールとセキュリティグループ）", href: "https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-125B.pdf" };
const MAN_SSH = { label: "OpenSSH マニュアル ssh(1)（-J・known_hosts・ホスト鍵の確認）", href: "https://man.openbsd.org/ssh" };
const MAN_SSHD = { label: "OpenSSH マニュアル sshd(8)（authorized_keys）", href: "https://man.openbsd.org/sshd" };
const MAN_SSHDC = { label: "OpenSSH マニュアル sshd_config(5)（PasswordAuthentication・PermitRootLogin・AuthenticationMethods・SyslogFacility）", href: "https://man.openbsd.org/sshd_config" };
const MAN_CONF = { label: "OpenSSH マニュアル ssh_config(5)（既定の方式の順・ProxyJump・ServerAliveInterval・ForwardAgent・LocalForward）", href: "https://man.openbsd.org/ssh_config" };
const MAN_AGENT = { label: "OpenSSH マニュアル ssh-agent(1)", href: "https://man.openbsd.org/ssh-agent" };
const MAN_ADD = { label: "OpenSSH マニュアル ssh-add(1)", href: "https://man.openbsd.org/ssh-add" };
const OSSH_PQ = { label: "OpenSSH「Post-Quantum Cryptography」（9.0 から sntrup761x25519-sha512、10.0 から mlkem768x25519-sha256 が既定）", href: "https://www.openssh.org/pq.html" };
const AWS_NACL = { label: "Amazon VPC ユーザーガイド「ネットワーク ACL」（よくある形の例として）", href: "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-network-acls.html" };
const AWS_CMP = { label: "Amazon VPC ユーザーガイド「Infrastructure security」（セキュリティグループとネットワーク ACL の比較の表）", href: "https://docs.aws.amazon.com/vpc/latest/userguide/infrastructure-security.html" };
const AWS_NATGW = { label: "Amazon VPC ユーザーガイド「NAT ゲートウェイ」", href: "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html" };
const AWS_EIGW = { label: "Amazon VPC ユーザーガイド「Egress-only インターネットゲートウェイ」（IPv6 の外向き専用の出口）", href: "https://docs.aws.amazon.com/vpc/latest/userguide/egress-only-internet-gateway.html" };
const F2B = { label: "fail2ban（GitHub。ログを見て、失敗を繰り返す IP アドレスをファイアウォールで一時的に遮断する）", href: "https://github.com/fail2ban/fail2ban" };
const CABLE = [
  { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
  { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
];

export default {
  id: "ssh",
  order: 10,
  title: "クラウドのサーバーに SSH でログインする",
  lead: "那覇の自宅 PC から、東京のクラウドのリージョンにある Linux サーバーへ、踏み台サーバーを経由して SSH でログインし、コマンドを打てるようになるまで。",
  /* 区間。place は日本地図の上のどこに置くか、line はその場所の中で何行目に並べるか */
  zones: [
    { id: "home", label: "自宅LAN", place: "okinawa", line: 0 },
    { id: "isp", label: "プロバイダ（ISP）", place: "okinawa", line: 0 },
    { id: "net", label: "インターネット（IX）", place: "tokyo", line: 0 },
    { id: "edge", label: "VPC の入口", place: "tokyo", line: 0 },
    { id: "pub", label: "パブリックサブネット", place: "tokyo", line: 1 },
    { id: "priv", label: "プライベートサブネット", place: "tokyo", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（利用者は那覇、IX とクラウドのリージョンは東京） */
  geo: {
    places: [
      { id: "okinawa", label: "沖縄・那覇", sub: "自宅とプロバイダ", lon: 127.68, lat: 26.21, lab: "below" },
      { id: "tokyo", label: "東京", sub: "IX とクラウドのリージョン", lon: 139.77, lat: 35.69, lab: "left" },
    ],
    // 沖縄と本土を結ぶ海底ケーブル（web.mjs と同じ。東ルートを主に描き、西ルートは点線で添える）
    cables: [
      { l: "海底ケーブル 東ルート（八重瀬町〜宮崎）", pts: [[127.72, 26.13], [129.4, 28.6], [131.42, 31.91]], main: true },
      { l: "西ルート（名護〜日置）", pts: [[127.98, 26.59], [129.0, 29.3], [130.4, 31.63]] },
    ],
    backbone: { l: "国内の基幹回線", pts: [[131.42, 31.91], [133.0, 33.6], [135.5, 34.69], [137.0, 35.1], [139.77, 35.69]] },
    via: [["isprt", "core"]],
    sources: [
      { label: "週刊アスキー「沖縄と九州を東シナ海経由で結ぶ新たな海底ケーブル」（2019年、既設の宮崎〜八重瀬町ルート2本）", href: "https://weekly.ascii.jp/elem/000/001/821/1821585/" },
      { label: "BUSINESS NETWORK「沖縄セルラー 沖縄〜九州海底ケーブル」運用開始（名護〜日置、2020年4月）", href: "https://businessnetwork.jp/?p=7938" },
      { label: "インターネットマルチフィード「JPNAP 東京の接続拠点」（大手町）", href: "https://www.mfeed.ad.jp/ja/2018/2018-10-01/20181001.pdf" },
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    RFC(4251, "SSH の全体構成"), RFC(4252, "SSH のユーザー認証"), RFC(4253, "SSH のトランスポート層"), RFC(4254, "SSH のコネクション層"),
    RFC(8731, "curve25519-sha256 の鍵交換"), RFC(8709, "SSH の Ed25519 鍵"), RFC(4344, "SSH の CTR モード"), RFC(6668, "SSH の SHA-2 の MAC"),
    RFC(9293, "TCP"), RFC(791, "IPv4"), RFC(8200, "IPv6"), RFC(3022, "NAT と NAPT"), RFC(1918, "私設アドレス"), RFC(6335, "ポート番号の割り当て"),
    RFC(4256, "SSH のキーボード対話認証"), RFC(7748, "楕円曲線 Curve25519 と Curve448"), RFC(8032, "EdDSA"), RFC(6238, "TOTP"),
    NIST215, NIST125B, MAN_SSH, MAN_SSHD, MAN_SSHDC, MAN_CONF, MAN_AGENT, OSSH_PQ, AWS_CMP,
  ],
  devices: [
    /* ---------------- 自宅LAN ---------------- */
    {
      id: "pc", l: "PC", full: "PC（SSH クライアント）", zone: "home", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。端末のソフトで ssh コマンドを動かし、SSH のクライアントになる。",
      s: [RFC(4251, "SSH の全体構成"), MAN_SSH],
      r: "このシナリオの出発点。ssh コマンドで、踏み台サーバー経由で東京の Linux サーバーにつなぐ。",
      c: [
        {
          id: "pc-ssh", l: "SSH", ly: "L7", v: "ssh -J ops@bastion.example.jp ops@10.0.2.20",
          r: "暗号化した道の上で、離れたサーバーにログインして操作する。サーバーの待ち受けは TCP 22 番。",
          rel: ["srv-sshd"],
          c: [
            {
              id: "pc-trans", l: "SSHのトランスポート層", ly: "L7",
              r: "最初に版を名乗り合い、使う暗号を決め、鍵交換で共通の秘密を作る。ここでサーバーのホスト鍵も受け取る。",
              rel: ["srv-hostkey"],
              c: [
                { id: "pc-version", l: "バージョン交換", t: false, ly: "L7", v: "SSH-2.0-OpenSSH_9.9", d: "TCP の接続ができた直後に、両者が「SSH-2.0-ソフト名」の1行を平文で送り合い、SSH の版を確かめる手順。", s: [RFC(4253, "SSH のトランスポート層")], r: "両方が SSH の版2 であることを確かめる。ここまでは暗号化されていない。" },
                { id: "pc-kexinit", l: "KEXINIT", t: false, ly: "L7", v: "鍵交換 curve25519-sha256・暗号 aes128-ctr・MAC hmac-sha2-256", d: "SSH の鍵交換の始めに、使える方式（鍵交換・ホスト鍵・暗号・MAC・圧縮）を好みの順に並べて送り合うメッセージ。両者に共通する最初の方式に決まる。", s: [RFC(4253, "SSH のトランスポート層")], r: "PC とサーバーが方式の一覧を送り合い、使う組み合わせを決める。OpenSSH の既定なら耐量子のハイブリッド方式と chacha20-poly1305 が先に選ばれるが、ここではサーバーの設定で curve25519-sha256・aes128-ctr・hmac-sha2-256 に絞ってある。", rel: ["pc-pq", "srv-chacha"] },
                {
                  id: "pc-kex", l: "鍵交換", ly: "L7",
                  r: "盗み見られても大丈夫なように、両方の公開値だけをやり取りして共通の秘密を作る。",
                  c: [
                    { id: "pc-ecdh", l: "ECDH", ly: "L7", v: "curve25519-sha256", r: "毎回その場で作る使い捨ての鍵の組で計算する。秘密そのものはネットに流れない。", rel: ["srv-pfs"] },
                    { id: "pc-sid", l: "セッションID", tc: ["ccna"], ly: "L7", v: "H（交換の中身全体の SHA-256）", r: "最初の鍵交換で作るハッシュ値。暗号の鍵の元になり、公開鍵認証の署名にも含めるので、別の接続に使い回せない。", rel: ["pc-sig"] },
                    { id: "pc-newkeys", l: "NEWKEYS", t: false, ly: "L7", d: "鍵交換が終わったことを知らせ、以後のパケットを新しい鍵で暗号化し始める合図のメッセージ。", s: [RFC(4253, "SSH のトランスポート層")], r: "これを送り合ったあとのパケットは、すべて暗号化と MAC つきになる。" },
                  ],
                },
                { id: "pc-pq", l: "耐量子のハイブリッド鍵交換", t: false, ly: "L7", v: "mlkem768x25519-sha256・sntrup761x25519-sha512", d: "量子コンピュータでも解きにくいとされる方式（ML-KEM や Streamlined NTRU Prime）と X25519 の ECDH を組み合わせた SSH の鍵交換。どちらか一方が破られなければ秘密は守られる。", s: [OSSH_PQ, MAN_CONF], r: "今の OpenSSH が既定で一番に選ぶ方式。このシナリオでは仕組みを追いやすいよう、curve25519-sha256 に絞った設定にしている。", rel: ["pc-kexinit", "pc-x25519"] },
                { id: "pc-dh", l: "Diffie-Hellman", t: "Diffie-Hellman鍵共有", ly: "L7", v: "公開値を送り合い、同じ秘密 K を計算", r: "ECDH の元になった考え方。盗み見た公開値からは K を計算できない。", rel: ["pc-ecdh"] },
                { id: "pc-ecc", l: "楕円曲線暗号", ly: "L7", v: "Curve25519（鍵交換）・edwards25519（署名）", r: "鍵交換の ECDH も、ホスト鍵やユーザーの鍵の Ed25519 も楕円曲線を使う。RSA より短い鍵で同じ強さになる。", rel: ["srv-ed25519"] },
                { id: "pc-x25519", l: "Curve25519", t: false, ly: "L7", v: "公開値 32 バイト", d: "D. J. Bernstein が設計した楕円曲線。この曲線で行う ECDH を X25519 と呼び、公開値も秘密値も 32 バイト。", s: [RFC(7748, "楕円曲線 Curve25519 と Curve448"), RFC(8731, "curve25519-sha256 の鍵交換")], r: "curve25519-sha256 の鍵交換で、PC とサーバーがそれぞれ使い捨ての 32 バイトの公開値を送り合う。", rel: ["pc-ecdh"] },
                { id: "pc-sha", l: "SHA-256", ly: "L7", v: "H = SHA-256(版の文字列・KEXINIT・ホスト鍵・両方の公開値・K)", r: "curve25519-sha256 の後半。交換の中身をまとめてハッシュし、H（最初の H がセッション ID）を作る。", rel: ["pc-sid"] },
                { id: "pc-kdf", l: "鍵の導出", t: false, ly: "L7", v: "HASH(K ‖ H ‖ \"A\"〜\"F\" ‖ session_id)", d: "SSH で、鍵交換の共通の秘密 K と交換のハッシュ H から、向きごとの初期値（IV）・暗号の鍵・MAC の鍵の6つを、文字 A〜F を混ぜてハッシュで作ること。", s: [RFC(4253, "SSH のトランスポート層")], r: "1つの秘密から、PC→サーバーとサーバー→PC で別々の鍵を作る。", rel: ["srv-aes", "srv-mac"] },
                { id: "pc-rekey", l: "鍵の再交換", t: false, ly: "L7", v: "1 GB ごと、または1時間ごとが目安", d: "SSH の接続を続けたまま、もう一度鍵交換をして新しい鍵に切り替えること。RFC 4253 は1ギガバイト送るか1時間たつごとに行うよう勧めている。", s: [RFC(4253, "SSH のトランスポート層")], r: "長くログインしたままでも、同じ鍵で暗号化する量を増やしすぎない。セッション ID は変わらない。", rel: ["pc-sid"] },
              ],
            },
            {
              id: "pc-auth", l: "SSHのユーザー認証層", ly: "L7",
              r: "暗号化された道の中で、ログインするユーザー（ops）が本人かを確かめる。",
              c: [
                {
                  id: "pc-pubkey", l: "公開鍵認証", ly: "L7", v: "方式 publickey",
                  r: "パスワードを送らずに、秘密鍵で作った署名で本人だと示す。サーバーは登録された公開鍵で確かめる。",
                  rel: ["srv-authkeys"],
                  c: [
                    { id: "pc-keypair", l: "秘密鍵と公開鍵", ly: "L7", v: "~/.ssh/id_ed25519 と id_ed25519.pub", r: "秘密鍵は PC から出さない。公開鍵だけをサーバーに登録しておく。" },
                    { id: "pc-sig", l: "デジタル署名", ly: "L7", v: "ssh-ed25519", r: "セッション ID とユーザー名などに秘密鍵で署名して送る。盗み見られても、別の接続では使えない。", rel: ["pc-sid"] },
                    { id: "pc-pkok", l: "PK_OK", t: false, ly: "L7", d: "公開鍵認証で、署名を付けずに公開鍵だけを示したとき、サーバーが「その鍵なら受け付ける」と答えるメッセージ。", s: [RFC(4252, "SSH のユーザー認証")], r: "先に鍵が登録済みかを確かめてから、署名の計算をする。" },
                    { id: "pc-passphrase", l: "パスフレーズ", t: false, ly: "L7", d: "秘密鍵のファイルを暗号化しておくための合言葉。ファイルが盗まれても、パスフレーズがなければ鍵として使えない。", s: [{ label: "OpenSSH マニュアル ssh-keygen(1)", href: "https://man.openbsd.org/ssh-keygen" }], r: "PC の秘密鍵はパスフレーズで守っておく。サーバーには送らない。" },
                  ],
                },
                { id: "pc-pkc", l: "公開鍵暗号方式", ly: "L7", r: "公開鍵認証もホスト鍵の確認も、この方式の署名で行う。秘密鍵を送らずに本人だと示せる。", rel: ["pc-keypair"] },
                { id: "pc-replay", l: "リプレイ攻撃", ly: "L7", r: "署名にはこの接続だけのセッション ID が入るので、盗んだ署名を別の接続で送り直してもログインできない。", rel: ["pc-sid", "pc-sig"] },
                {
                  id: "pc-kbdint", l: "keyboard-interactive", t: false, ly: "L7", v: "方式 keyboard-interactive",
                  d: "SSH のユーザー認証の方式の1つ。サーバーが質問（プロンプト）を送り、利用者がキーボードで答えを返す。質問の数や中身はサーバーが決める。",
                  s: [RFC(4256, "SSH のキーボード対話認証")],
                  r: "踏み台がワンタイムパスワードを聞くときに使う。",
                  rel: ["bastion-otp"],
                },
              ],
            },
            {
              id: "pc-conn", l: "SSHのコネクション層", ly: "L7",
              r: "1本の暗号化された道の中に、チャネルを何本も作る。端末の画面も、踏み台を抜ける転送もチャネルの1本。",
              c: [
                { id: "pc-channel", l: "チャネル", t: false, ly: "L7", v: "session・direct-tcpip", d: "SSH の1本の接続の中に作る論理の通り道。端末の操作（session）、TCP の転送（direct-tcpip）などの種類があり、番号で区別する。", s: [RFC(4254, "SSH のコネクション層")], r: "サーバーの端末に1本、踏み台を通る転送に1本使う。" },
                { id: "pc-pty", l: "疑似端末", t: false, ly: "L7", v: "pty-req（端末の種類と画面の大きさ）", d: "ネットワーク越しのログインのために OS が作る仮想の端末。SSH では pty-req の要求で、端末の種類や行数・桁数を伝えて作らせる。", s: [RFC(4254, "SSH のコネクション層")], r: "サーバー側に端末を作らせ、キー入力と画面の表示をそこにつなぐ。" },
                { id: "pc-shell", l: "シェル", ly: "L7", v: "要求 shell → bash", r: "shell の要求でサーバーのシェルが起動し、ログインした状態になる。", rel: ["srv-shell"] },
                { id: "pc-fwd", l: "ポートフォワーディング", t: false, ly: "L7", v: "-L 8080:localhost:80（ローカル）・-R（リモート）・-D（SOCKS）", d: "SSH の接続の中に TCP の転送を作り、片側のポートに来た接続を、反対側から見た宛先とポートへ中継する機能。ローカル・リモート・ダイナミック（SOCKS）がある。ルーターの静的 NAPT のポートフォワーディングとは別のもの。", s: [RFC(4254, "SSH のコネクション層"), MAN_CONF], r: "サーバーの中だけで動く管理画面などを、暗号化した道を通して PC から見られる。ProxyJump も同じ direct-tcpip のチャネルを使う。", rel: ["pc-channel", "bastion-fwd"] },
                { id: "pc-flow", l: "フロー制御", ly: "L7", v: "SSH_MSG_CHANNEL_WINDOW_ADJUST", r: "チャネルごとに受け取れる量（ウィンドウ）を伝え、使った分だけ広げ直す。1本のチャネルが詰まっても、ほかのチャネルを止めない。" },
                { id: "pc-alive", l: "キープアライブ", t: false, ly: "L7", v: "ServerAliveInterval 60", d: "しばらく何も流れない接続が生きているかを確かめ、途中の機器に接続を忘れられないよう、決まった間隔で送る小さなメッセージ。OpenSSH の ServerAliveInterval は暗号化した道の中で送る。", s: [MAN_CONF], r: "何も打たない間も、家のルーターの NAPT の変換表やファイアウォールの状態が消えないようにする。", rel: ["rt-table", "sg-stateful"] },
                { id: "pc-exit", l: "exit-status", t: false, ly: "L7", v: "exit-status 0", d: "SSH のチャネルで、サーバー側のコマンドやシェルが終わったときの終了コードをクライアントに知らせるメッセージ。", s: [RFC(4254, "SSH のコネクション層")], r: "exit でシェルが終わると終了コードが届き、チャネルが閉じる。" },
              ],
            },
          ],
        },
        {
          id: "pc-known", l: "known_hosts", t: false, ly: "L7", v: "~/.ssh/known_hosts",
          d: "SSH のクライアントが、前に確かめたサーバーのホスト名と公開鍵（ホスト鍵）の組を覚えておくファイル。次の接続で届いたホスト鍵と見比べる。",
          s: [RFC(4251, "SSH の全体構成"), MAN_SSH],
          r: "届いたホスト鍵が前回と同じなら、同じ本物のサーバーだと分かる。違えば警告を出して接続を止める。",
          rel: ["srv-hostkey"],
          c: [
            { id: "pc-fp", l: "フィンガープリント", t: false, ly: "L7", v: "SHA256:（ホスト鍵のハッシュ値を Base64 にした文字列）", d: "公開鍵をハッシュ関数で短くした値。人が目で見比べやすいように、SHA-256 の値を Base64 で表すことが多い。", s: [MAN_SSH, { label: "OpenSSH マニュアル ssh-keygen(1)", href: "https://man.openbsd.org/ssh-keygen" }], r: "初めての接続で画面に出る。管理者から別の道で聞いた値と同じかを確かめてから yes と答える。", rel: ["srv-hostkey"] },
            { id: "pc-tofu", l: "初回の確認", t: false, ly: "L7", d: "初めてつなぐサーバーのホスト鍵は照らす相手がないので、利用者が確かめて受け入れ、以後はそれを信じる考え方。TOFU（Trust On First Use）ともいう。", s: [RFC(4251, "SSH の全体構成")], r: "1回目に偽物を受け入れると見抜けないので、フィンガープリントの確認が大事。" },
            { id: "pc-mitm", l: "中間者攻撃", ly: "L7", r: "途中で偽のサーバーが割り込むと、ホスト鍵が変わる。known_hosts との食い違いで気づける。" },
          ],
        },
        {
          id: "pc-jump", l: "ProxyJump", t: false, ly: "L7", v: "-J ops@bastion.example.jp",
          d: "SSH のクライアントが、まず踏み台サーバーに SSH でつなぎ、そこから目的のサーバーへの TCP の転送を作らせて、その中で目的のサーバーと SSH をする機能。",
          s: [MAN_SSH, RFC(4254, "SSH のコネクション層")],
          r: "SSH の中にもう1本 SSH を通す形になる。サーバーとの暗号は PC とサーバーの間で決まるので、踏み台は中身を読めず、秘密鍵も踏み台に置かずに済む。",
          rel: ["bastion-fwd"],
        },
        {
          id: "pc-agent", l: "ssh-agent", t: false, ly: "L7", v: "SSH_AUTH_SOCK",
          d: "秘密鍵をメモリに持っておき、ssh コマンドに頼まれて署名だけを作るプログラム。秘密鍵そのものは ssh に渡さない。",
          s: [MAN_AGENT],
          r: "パスフレーズを打つのは最初の1回だけ。踏み台とサーバーへの2回の公開鍵認証の署名を代わりに作る。",
          rel: ["pc-sig", "pc-passphrase"],
          c: [
            { id: "pc-sshadd", l: "ssh-add", t: false, ly: "L7", v: "ssh-add ~/.ssh/id_ed25519", d: "ssh-agent に秘密鍵を登録するコマンド。パスフレーズで守られた鍵なら、ここでパスフレーズを聞く。", s: [MAN_ADD], r: "ログインの前に、鍵を ssh-agent に預けておく。" },
            { id: "pc-agentfwd", l: "エージェント転送", t: false, ly: "L7", v: "ForwardAgent no（既定）", d: "接続先のサーバーから、手元の ssh-agent に署名を頼めるようにする機能。接続先で管理者の権限を持つ者も、その間は鍵を使えてしまう（鍵そのものは取り出せない）。", s: [MAN_CONF], r: "踏み台に入ってから ssh し直す使い方では要るが危ない。ProxyJump なら転送なしで済む。", rel: ["pc-jump"] },
          ],
        },
        { id: "pc-config", l: "ssh_config", t: false, ly: "L7", v: "Host srv / HostName 10.0.2.20 / ProxyJump bastion", d: "SSH のクライアントの設定ファイル（~/.ssh/config など）。接続先ごとに、ホスト名・ユーザー・鍵・踏み台などをまとめて書ける。", s: [MAN_CONF], r: "毎回 -J を打たなくても、ssh srv だけで踏み台経由になる。", rel: ["pc-jump"] },
        {
          id: "pc-dns", l: "DNS", ly: "L7", v4: "bastion.example.jp → 203.0.113.10", v6: "bastion.example.jp → 2001:db8:a:1::10",
          r: "つなぐ前に、踏み台の名前を IP アドレスに変える。",
          c: [
            { id: "pc-a", l: "Aレコード", ly: "L7", ip: 4, v: "bastion.example.jp. A 203.0.113.10", r: "IPv4 でつなぐときに引く。値は踏み台のパブリック IP アドレス。" },
            { id: "pc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "bastion.example.jp. AAAA 2001:db8:a:1::10", r: "IPv6 でつなぐときに引く。" },
            { id: "pc-cache", l: "キャッシュDNSサーバ", ly: "L7", v: "プロバイダの DNS サーバー", r: "PC の問い合わせを受けて代わりに調べ、答えをしばらく覚えておく。" },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "SSH は TCP の上で動く。まず踏み台サーバーの 22 番と接続を作る。",
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK のあと、SSH のバージョン交換が始まる。" },
            {
              id: "pc-port", l: "ポート番号", ly: "L4", v: "50000 → 22",
              r: "宛先は SSH の 22 番、PC 側は OS が選んだ番号。",
              c: [
                { id: "pc-wellknown", l: "ウェルノウンポート", ly: "L4", v: "22（SSH）", r: "SSH は 22 番。Telnet（23 番）と違い、中身が暗号化される。" },
                { id: "pc-ephemeral", l: "エフェメラルポート", ly: "L4", v: "50000", r: "PC 側の送信元ポート。接続ごとに OS が選ぶ。" },
              ],
            },
            { id: "pc-tcphdr", l: "TCPヘッダー", full: "TCP ヘッダー", ly: "L4", r: "下の図で、ポート番号やフラグが入る場所を確かめる。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "pc-seq", l: "シーケンス番号", ly: "L4", r: "SSH の暗号化されたパケットも、TCP から見ればただのバイト列。番号で順番を守り、抜けたら再送する。" },
            { id: "pc-nagle", l: "Nagle アルゴリズム", t: false, ly: "L4", v: "TCP_NODELAY で無効にする", d: "小さなデータを、前に送ったデータの ACK が返るまでためてまとめて送り、小さなパケットが増えすぎないようにする TCP のしくみ。", s: [RFC(896, "Nagle アルゴリズム"), RFC(9293, "TCP")], r: "対話の SSH では1文字ずつすぐ送りたいので、OpenSSH はこれを無効にする。" },
          ],
        },
        {
          id: "pc-ip", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1::10",
          r: "PC の住所。宛先は踏み台サーバーのパブリック IP アドレス（IPv6 ではグローバルアドレス）。",
          c: [
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "宛先は自分のネットワークの外なので、ルーターに渡す。" },
            { id: "pc-arp", l: "ARP", ly: "L2", ip: 4, v: "192.168.1.1 → 00:00:5E:00:53:01", r: "ルーターの MAC アドレスを調べ、イーサネットのフレームの宛先にする。" },
            { id: "pc-ndp", l: "近隣探索", ly: "L2", ip: 6, v: "fe80::1 → 00:00:5E:00:53:01", r: "IPv6 では ARP のかわりに、ICMPv6 の近隣要請でルーターの MAC アドレスを調べる。" },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 のパケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "宛先 203.0.113.10。途中の NAPT と 1対1 の NAT で、送信元と宛先が書き換わる。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
            { id: "pc-ip6hdr", l: "IPv6 ヘッダー", t: false, ly: "L3", ip: 6, d: "IPv6 のパケットの先頭に付く40バイトの基本ヘッダー。送信元・宛先の IP アドレスやホップリミットが入る。", s: [RFC(8200, "IPv6")], r: "送信元 2001:db8:1::10、宛先 2001:db8:a:1::10 が、書き換えなしで端から端まで届く。", c: [{ id: "hdr-ip6", hdr: "ip6" }] },
          ],
        },
      ],
    },
    {
      id: "rt", l: "ルーター", full: "ブロードバンドルーター", zone: "home", col: 1, row: 1, icon: "router", t: false,
      d: "家庭の LAN とプロバイダの回線をつなぐルーター。NAPT・DHCP サーバー・DNS の中継などを1台でこなす。",
      s: [RFC(3022, "NAT と NAPT")],
      r: "家の LAN の出口。IPv4 では送信元を家のグローバル IP アドレスに書き換える。",
      c: [
        {
          id: "rt-napt", l: "NAPT", ly: "L4", ip: 4, v: "192.168.1.10:50000 ⇔ 198.51.100.7:61001",
          r: "送信元を家のグローバル IP アドレスとポートに書き換え、返事が来たら元に戻す。",
          c: [
            { id: "rt-global", l: "グローバルIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "198.51.100.7", r: "サーバー側からは、この家のアドレスから来たように見える。セキュリティグループで許す送信元もこれ。", rel: ["sg-in"] },
            { id: "rt-table", l: "変換表", ly: "L4", r: "SSH の接続が続く間、対応を覚えておく。長く何も打たないと消えることがあるので、SSH はキープアライブを送れる。" },
          ],
        },
        { id: "rt-default", l: "デフォルトルート", ly: "L3", v4: "0.0.0.0/0 → ISP", v6: "::/0 → ISP", r: "インターネットのどこ宛てでも、まずプロバイダへ送る。" },
      ],
    },

    /* ---------------- ISP ---------------- */
    {
      id: "isprt", l: "ISPルーター", full: "プロバイダのルーター", zone: "isp", col: 0, row: 1, icon: "building-broadcast-tower", t: "ISP",
      r: "家のルーターから届いたパケットを、海底ケーブルと国内の基幹回線を通して東京の IX へ送り出す。",
      c: [
        { id: "isp-assign", l: "アドレスの割り当て", t: false, ly: "L3", v4: "198.51.100.7", v6: "2001:db8:1::/64", d: "プロバイダが契約者に、インターネットで使う IP アドレス（IPv6 ではプレフィックス）を割り当てること。", s: [RFC(8200, "IPv6")], r: "家に割り当てたアドレス。家のアドレスが変わると、セキュリティグループのルールも直す必要がある。", rel: ["sg-in"] },
        { id: "isp-cable", l: "海底ケーブル", t: false, ly: "L2", v: "沖縄〜九州（八重瀬町〜宮崎 など）", d: "海の底に敷いた光ファイバーの通信ケーブル。島と本土、国と国を結ぶ。", s: CABLE, r: "那覇から本土へは海底ケーブルを通り、九州から国内の基幹回線で東京へ向かう。" },
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダとクラウドの事業者のネットワーク（AS）どうしをつなぎ、BGP で経路を交換する。",
      c: [
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "プロバイダとクラウドの事業者は、東京の IX などでつながっている。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "64 → 減っていく", r: "ルーターを1台通るごとに1減る（IPv6 ではホップリミット）。那覇から東京まで何台も通る。" },
        { id: "core-as", l: "AS", full: "AS（自律システム）", t: false, ly: "L3", v: "AS 64500（プロバイダ）→ AS 64501（クラウド）", d: "1つの方針で運用される IP ネットワークのまとまり。AS 番号で区別し、AS どうしは BGP で経路を交換する。", s: [{ label: "JPNIC「インターネット用語1分解説：AS（Autonomous System）とは」", href: "https://www.nic.ad.jp/ja/basics/terms/as.html" }, RFC(5398, "文書用の AS 番号")], r: "プロバイダとクラウドの事業者は別々の AS。IX で経路を交換してつながる。" },
        { id: "core-rtt", l: "RTT", ly: "L4", v: "那覇〜東京で往復 数十ミリ秒", r: "打った文字はサーバーのシェルが返した表示で画面に出るので、1文字ごとに往復の時間がかかる。" },
      ],
    },

    /* ---------------- VPC の入口 ---------------- */
    {
      id: "igw", l: "IGW", full: "インターネットゲートウェイ", zone: "edge", col: 0, row: 1, icon: "cloud-network", t: false,
      d: "クラウドの中に作った私設のネットワーク（VPC）とインターネットをつなぐ出入口。IPv4 では、サーバーのプライベート IP アドレスと、割り当てたパブリック IP アドレスを1対1で書き換える。",
      s: [NIST215, RFC(3022, "NAT と NAPT")],
      r: "東京のリージョンにある VPC の入口。インターネットから届いたパケットを VPC の中へ通す。",
      c: [
        {
          id: "igw-vpc", l: "VPC", full: "VPC（仮想の私設ネットワーク）", t: false, ly: "L3", v: "10.0.0.0/16（IPv6 は 2001:db8:a::/56）",
          d: "クラウドの事業者のネットワークの中に、利用者ごとに切り分けて作る仮想の私設ネットワーク。アドレスの範囲・サブネット・経路・通信の許可を利用者が決める。",
          s: [NIST215],
          r: "このシナリオのサーバーはすべてこの VPC の中にある。ほかの利用者の VPC とは分けられている。",
          c: [
            { id: "igw-region", l: "リージョン", ly: "L3", v: "東京", r: "利用者に近い東京のリージョンを選ぶと、那覇からの遅延が小さい。" },
            { id: "igw-az", l: "アベイラビリティゾーン", ly: "L3", r: "サブネットはどれか1つのゾーンに作る。止まっても困らないよう、ゾーンを分けて置くこともある。" },
            { id: "igw-subnet", l: "サブネット化", ly: "L3", v: "パブリック 10.0.1.0/24・プライベート 10.0.2.0/24", r: "VPC を、インターネットに出られるパブリックサブネットと、出られないプライベートサブネットに分ける。" },
            { id: "igw-dmz", l: "DMZ", ly: "L3", r: "パブリックサブネットは DMZ にあたる。外から入れる踏み台だけを置き、大事なサーバーは奥のプライベートサブネットに置く。" },
          ],
        },
        {
          id: "igw-nat", l: "スタティック NAT", full: "1対1 の NAT（スタティック NAT）", ly: "L3", ip: 4, v: "203.0.113.10 ⇔ 10.0.1.10",
          r: "宛先のパブリック IP アドレスを、踏み台サーバーのプライベート IP アドレスに書き換えて中へ渡す。帰りは逆に戻す。",
          c: [
            { id: "igw-public", l: "パブリックIPアドレス", t: "グローバル IP アドレス", ly: "L3", v: "203.0.113.10", r: "踏み台サーバーにだけ割り当てた、インターネットから届くアドレス。サーバー自身の OS からは見えない。" },
            { id: "igw-private", l: "プライベートIPアドレス", t: "プライベート IP アドレス", ly: "L3", v: "10.0.1.10", r: "VPC の中だけで通じるアドレス。踏み台サーバーの OS が持っているのはこちら。" },
          ],
        },
        { id: "igw-v6", l: "グローバルユニキャストアドレス", ly: "L3", ip: 6, v: "2001:db8:a:1::10", r: "IPv6 ではサーバー自身がインターネットで通じるアドレスを持つので、書き換えずにそのまま通す。" },
        { id: "igw-natgw", l: "NAT ゲートウェイ", t: false, ly: "L3", ip: 4, v: "10.0.2.20 → 203.0.113.20", d: "プライベートサブネットのサーバーが外へ出るとき、送信元を NAT ゲートウェイのパブリック IP アドレスに書き換えるクラウドのサービス。外から始まる接続は受け付けない。", s: [AWS_NATGW], r: "SSH には使わない。ログインしたサーバーが更新を取りに行くときの出口。地図では入口にまとめたが、実際はパブリックサブネットに置く。" },
        {
          id: "igw-rtb", l: "ルートテーブル", t: "ルーティングテーブル", ly: "L3",
          r: "サブネットごとに付ける経路の表。インターネットへの経路があるかどうかで、パブリックかプライベートかが決まる。",
          c: [
            { id: "igw-default", l: "デフォルトルート", full: "デフォルトルート（パブリックサブネット）", ly: "L3", v4: "0.0.0.0/0 → IGW", v6: "::/0 → IGW", r: "パブリックサブネットだけが持つ。プライベートサブネットにはこの行がないので、インターネットから直接は届かない。" },
            { id: "igw-local", l: "VPC の中の経路", t: false, ly: "L3", v: "10.0.0.0/16 → local", d: "VPC のアドレス範囲あての通信を VPC の中で届ける経路。どのサブネットのルートテーブルにも最初から入っている。", s: [NIST215], r: "踏み台サーバーからプライベートサブネットのサーバーへは、この経路で届く。", rel: ["bastion-fwd"] },
            { id: "igw-longest", l: "ロンゲストマッチ", ly: "L3", v: "10.0.2.20 は 10.0.0.0/16（/16）が 0.0.0.0/0（/0）に勝つ", r: "VPC の中あては、プレフィックスの長い local の経路が選ばれる。" },
            { id: "igw-privrt", l: "プライベートサブネットの経路", t: false, ly: "L3", v4: "0.0.0.0/0 → NAT ゲートウェイ", v6: "::/0 → 外向き専用のゲートウェイ", d: "プライベートサブネットのルートテーブルでは、外あての経路を IGW ではなく NAT ゲートウェイ（IPv6 では外向き専用のゲートウェイ）に向ける。中から外へは出られるが、外から始まる通信は入れない。", s: [AWS_NATGW, AWS_EIGW], r: "サーバーは OS の更新を取りに外へ出られるが、インターネットから直接 SSH されることはない。", rel: ["igw-natgw"] },
          ],
        },
      ],
    },
    {
      id: "sg", l: "SG", full: "セキュリティグループ", zone: "edge", col: 1, row: 1, icon: "shield-lock", t: false,
      d: "クラウドの仮想マシンのネットワークの口ごとにかける、仮想のファイアウォール。許可する通信だけをルールに書き、ほかは通さない。ステートフルに動く。",
      s: [NIST125B],
      r: "踏み台サーバーとサーバーの手前で、SSH を許した相手だけを通す。地図では入口に置いたが、実際は各サーバーの口にかかる。",
      c: [
        {
          id: "sg-in", l: "インバウンドルール", t: false, ly: "L4", v4: "TCP 22 ← 198.51.100.7/32", v6: "TCP 22 ← 2001:db8:1::/64",
          d: "外から入ってくる通信のうち、通してよいものを、プロトコル・ポート番号・送信元で書いた規則。",
          s: [NIST125B],
          r: "踏み台サーバーへの SSH は、自宅のアドレスからだけ許す。世界中から 22 番を開けると総当たり攻撃の的になる。",
          rel: ["rt-global", "srv-brute"],
          c: [
            { id: "sg-deny", l: "暗黙の拒否", t: false, ly: "L4", d: "どのルールにも当てはまらない通信をすべて捨てる、最後の決まり。", s: [NIST125B], r: "許していないポートや送信元からの通信は、サーバーに届く前に落ちる。" },
            { id: "sg-ref", l: "グループの参照", t: false, ly: "L4", v: "サーバーの SG：TCP 22 ← 踏み台の SG", d: "ルールの送信元を IP アドレスではなく、別のセキュリティグループで指定すること。そのグループに属する仮想マシンからの通信だけを許す。", s: [NIST125B], r: "サーバーへの SSH は、踏み台サーバーからだけ許す。踏み台のアドレスが変わっても書き直さずに済む。" },
            { id: "sg-allow", l: "許可ルールだけ", t: false, ly: "L4", d: "セキュリティグループには許可のルールしか書けず、拒否は書けないこと。全部のルールを見て、どれかに当たれば通す。", s: [AWS_CMP], r: "特定の相手だけを拒否したいときは、ネットワーク ACL の拒否のルールを使う。", rel: ["sg-nacl"] },
            { id: "sg-scan", l: "ポートスキャン", ly: "L4", r: "許していない送信元には 22 番も応答しないので、開いているポートを探られにくい。" },
          ],
        },
        { id: "sg-stateful", l: "ステートフルインスペクション", ly: "L4", r: "入ってきた SSH の接続を覚えておき、その返事は出ていく向きのルールを書かなくても通す。" },
        { id: "sg-least", l: "最小権限の原則", ly: "L7", r: "開けるのは 22 番だけ、送信元も必要な相手だけに絞る。" },
        {
          id: "sg-nacl", l: "ネットワークACL", full: "ネットワーク ACL", t: false, ly: "L4", v: "インバウンド 100：TCP 22 ← 198.51.100.7/32 許可・*：拒否",
          d: "クラウドのサブネットの出入口でかける通信の規則。許可と拒否の両方を書け、番号の小さい順に照らす。ステートレスで、戻りの通信にも別に許可が要る。",
          s: [AWS_NACL, AWS_CMP],
          r: "セキュリティグループ（仮想マシンごと・許可だけ・ステートフル）の手前で、サブネット全体にかかる粗い網。2段で守る。",
          rel: ["sg-in", "sg-stateful"],
          c: [
            { id: "sg-acl", l: "ACL", tc: ["ccna"], ly: "L4", r: "ネットワーク ACL も、ルーターの ACL と同じく、アドレスとポートの条件に許可・拒否を並べたもの。" },
            { id: "sg-pf", l: "パケットフィルタリング", ly: "L4", r: "パケットを1つずつ、ヘッダーのアドレス・ポート・向きだけで判断する。" },
            { id: "sg-order", l: "ルールの番号順", t: false, ly: "L4", v: "100 → 200 → … → *", d: "ネットワーク ACL のルールは番号の小さい順に照らし、最初に当てはまったルールで許可か拒否かが決まる。どれにも当たらなければ最後の * で拒否する。", s: [AWS_NACL], r: "全部のルールを見てから決めるセキュリティグループと違い、順番を間違えると意図しない通信が通る。" },
            { id: "sg-stateless", l: "ステートレス", t: false, ly: "L4", d: "通信の状態（どの接続の行きか帰りか）を覚えず、パケットごとにルールだけで判断すること。", s: [AWS_CMP], r: "ネットワーク ACL は SSH の接続を覚えないので、行きを許しても帰りには別のルールが要る。" },
            { id: "sg-return", l: "戻りの許可", t: false, ly: "L4", v4: "アウトバウンド：TCP 1024-65535 → 198.51.100.7/32 許可", v6: "アウトバウンド：TCP 1024-65535 → 2001:db8:1::/64 許可", d: "ステートレスなフィルタで、応答のパケットが通れるよう、相手のエフェメラルポートあての向きのルールを書いておくこと。", s: [AWS_NACL], r: "踏み台からの返事は家のエフェメラルポートあて。番号は決まっていないので、広めの範囲を開けておく。", rel: ["pc-ephemeral"] },
          ],
        },
      ],
    },

    /* ---------------- パブリックサブネット ---------------- */
    {
      id: "bastion", l: "踏み台", full: "踏み台サーバー", zone: "pub", col: 0, row: 1, icon: "stairs-up", t: "踏み台サーバ",
      v4: "10.0.1.10（パブリック 203.0.113.10）", v6: "2001:db8:a:1::10",
      r: "インターネットから SSH で入れる唯一の入口。ここを通らないと、プライベートサブネットのサーバーには入れない。",
      c: [
        { id: "bastion-sshd", l: "SSHサーバー", full: "SSH サーバー（sshd）", t: false, ly: "L7", v: "TCP 22 で待ち受け", d: "SSH の接続を待ち受け、鍵交換・ユーザー認証・チャネルの処理をするサーバーのプログラム。OpenSSH では sshd。", s: [RFC(4251, "SSH の全体構成"), MAN_SSHD], r: "PC との1本目の SSH の相手。公開鍵認証で ops を確かめる。" },
        {
          id: "bastion-2fa", l: "二要素認証", ly: "L7", v: "秘密鍵（持っているもの）＋スマホのワンタイムパスワード",
          r: "入口になる踏み台だけは、公開鍵に加えてワンタイムパスワードも求める。秘密鍵が盗まれても入れない。",
          c: [
            { id: "bastion-authm", l: "AuthenticationMethods", t: false, ly: "L7", v: "publickey,keyboard-interactive", d: "OpenSSH の sshd_config の設定。ログインに要る認証の方式の組み合わせを書き、並べた方式を全部通らないとログインさせない。", s: [MAN_SSHDC], r: "公開鍵認証が通ったあと、続けてキーボード対話認証を求める。", rel: ["pc-pubkey", "pc-kbdint"] },
            { id: "bastion-otp", l: "ワンタイムパスワード", ly: "L7", v: "6桁（30秒ごとに変わる）", r: "スマホのアプリに出る数字を打つ。盗み見られても、すぐ使えなくなる。" },
            { id: "bastion-totp", l: "TOTP", t: false, ly: "L7", v: "30 秒ごと・6 桁", d: "共有した秘密の鍵と今の時刻から、決まった時間ごとに変わるワンタイムパスワードを HMAC で作る方式。", s: [RFC(6238, "TOTP")], r: "スマホと踏み台が同じ鍵と時刻で計算するので、時計が合っていることが前提になる。", rel: ["bastion-time"] },
          ],
        },
        {
          id: "bastion-f2b", l: "fail2ban", t: false, ly: "L4", v: "失敗が続いた送信元を一定時間遮断",
          d: "ログを見張り、ログインの失敗を繰り返す IP アドレスを、ファイアウォールのルールで一時的に遮断するソフトウェア。",
          s: [F2B],
          r: "セキュリティグループをうっかり広げたときの次の守り。総当たり攻撃の送信元を自動で止める（多層の防御）。",
          rel: ["srv-brute", "sg-in"],
          c: [
            { id: "bastion-authlog", l: "認証ログ", t: false, ly: "L7", v: "/var/log/auth.log（Debian・Ubuntu の場合）", d: "ログインの成功・失敗、使った方式、送信元の IP アドレスなどを書いた OS のログ。sshd は syslog の AUTH の区分で書く。", s: [MAN_SSHDC], r: "fail2ban はここに出る失敗の行を数える。" },
            { id: "bastion-ips", l: "IPS", ly: "L4", r: "fail2ban は、1台のサーバーの中で動く小さな IPS のように働く。" },
          ],
        },
        {
          id: "bastion-fwd", l: "TCPの転送", full: "TCP の転送（direct-tcpip）", t: false, ly: "L7", v: "宛先 10.0.2.20:22",
          d: "SSH のクライアントから direct-tcpip のチャネルを頼まれたサーバーが、指定された宛先へ自分から TCP の接続を作り、チャネルとつないで中身を中継すること。",
          s: [RFC(4254, "SSH のコネクション層")],
          r: "PC に頼まれて、サーバーの 22 番へ TCP でつなぐ。流れる中身は2本目の SSH で暗号化されたままなので、踏み台は読めない。",
          rel: ["pc-jump", "igw-local"],
        },
        {
          id: "bastion-acct", l: "アカウンティング", ly: "L7", v: "いつ・誰が・どこから・どこへ", r: "踏み台に入口を1つにまとめるので、誰がいつどのサーバーへ入ったかを記録しやすい。",
          c: [
            { id: "bastion-syslog", l: "syslog", ly: "L7", v: "facility AUTH → ログ用のサーバー", r: "sshd はログインの記録を syslog で書く。別のログ用サーバーに集めておけば、踏み台が乗っ取られても消されにくい。" },
            { id: "bastion-time", l: "時刻同期", ly: "L7", v: "NTP", r: "踏み台とサーバーのログの時刻を合わせ、操作の順番を突き合わせられるようにする。TOTP にも正しい時計が要る。" },
            { id: "bastion-audit", l: "監査証跡", ly: "L7", r: "誰がいつどのサーバーに入ったかの記録が、あとから確かめられる証拠になる。" },
          ],
        },
        { id: "bastion-vm", l: "仮想マシン", ly: "L7", r: "踏み台もサーバーも、クラウドのハイパーバイザーの上で動く仮想マシン。", c: [{ id: "bastion-iaas", l: "IaaS", ly: "L7", r: "仮想マシンとネットワークを借りる形。OS の更新や SSH の設定は利用者の責任になる。", rel: ["srv-shared"] }, { id: "bastion-hv", l: "ハイパーバイザー", ly: "L7", r: "1台の物理サーバーの上で、ほかの利用者の仮想マシンと分けて動かす。" }] },
      ],
    },

    /* ---------------- プライベートサブネット ---------------- */
    {
      id: "srv", l: "Linux", full: "Linux サーバー", zone: "priv", col: 0, row: 1, icon: "server-2", t: false,
      v4: "10.0.2.20", v6: "2001:db8:a:2::20",
      d: "Linux の OS が動くサーバー。管理者は SSH でログインし、シェルでコマンドを打って操作する。",
      s: [RFC(4251, "SSH の全体構成")],
      r: "ログインしたい目的のサーバー。パブリック IP アドレスを持たず、インターネットからは直接届かない。",
      c: [
        {
          id: "srv-sshd", l: "SSHサーバー", full: "SSH サーバー（sshd）", t: false, ly: "L7", v: "TCP 22 で待ち受け",
          d: "SSH の接続を待ち受け、鍵交換・ユーザー認証・チャネルの処理をするサーバーのプログラム。OpenSSH では sshd。",
          s: [RFC(4251, "SSH の全体構成"), MAN_SSHD],
          r: "PC との2本目の SSH の相手。踏み台から届いた TCP の接続の上で、PC と直接、鍵交換と認証をする。",
          c: [
            {
              id: "srv-hostkey", l: "ホスト鍵", ly: "L7", v: "/etc/ssh/ssh_host_ed25519_key",
              r: "鍵交換のとき、このサーバーの秘密鍵で署名し、公開鍵を PC に渡す。PC は known_hosts と見比べる。",
              rel: ["pc-known", "pc-fp"],
              c: [{ id: "srv-ed25519", l: "Ed25519", t: false, ly: "L7", v: "ssh-ed25519", d: "Curve25519 と同じ曲線を、ねじれエドワーズ曲線の形（edwards25519）で使うデジタル署名の方式（EdDSA）。鍵も署名も短く、計算が速い。", s: [RFC(8032, "EdDSA"), RFC(8709, "SSH の Ed25519 鍵")], r: "ホスト鍵とユーザーの鍵の両方に使う、よくある方式。" }],
            },
            { id: "srv-authkeys", l: "authorized_keys", t: false, ly: "L7", v: "~ops/.ssh/authorized_keys", d: "SSH のサーバーで、そのユーザーとしてログインしてよい公開鍵を1行に1つ並べたファイル。届いた署名をここの公開鍵で確かめる。", s: [MAN_SSHD], r: "PC の id_ed25519.pub をここに登録しておく。踏み台とサーバーの両方に置く。", rel: ["pc-pubkey"] },
            {
              id: "srv-nopass", l: "パスワード認証の無効化", t: false, ly: "L7", v: "PasswordAuthentication no",
              d: "SSH のサーバーで、パスワードによるログインを受け付けないようにする設定。公開鍵認証だけにする。",
              s: [MAN_SSHDC],
              r: "パスワードを当てられてログインされる心配がなくなる。",
              c: [{ id: "srv-brute", l: "総当たり攻撃", ly: "L7", r: "インターネットに 22 番を開けると、絶えずパスワードを試される。公開鍵認証と送信元の絞り込みで防ぐ。", rel: ["sg-in"] }],
            },
            { id: "srv-noroot", l: "root ログインの禁止", t: false, ly: "L7", v: "PermitRootLogin no", d: "SSH のサーバーで、管理者（root）として直接ログインすることを許さない設定。一般のユーザーで入ってから権限を上げさせる。", s: [MAN_SSHDC], r: "誰が操作したかがログで分かり、root を狙った総当たりも効かない。", rel: ["srv-sudo"] },
          ],
        },
        {
          id: "srv-crypt", l: "暗号化された通信路", t: false, ly: "L7",
          d: "SSH のトランスポート層が、鍵交換で作った鍵で、パケットごとに暗号化と改ざんの検出をすること。",
          s: [RFC(4253, "SSH のトランスポート層")],
          r: "打ったコマンドも返ってくる表示も、PC とサーバーの間で暗号化され、途中の踏み台やルーターからは読めない。",
          c: [
            {
              id: "srv-packet", l: "SSHのパケット", ly: "L7",
              r: "長さ・パディングの長さ・中身・パディングを暗号化し、最後に MAC を付けて送る。",
              c: [
                { id: "srv-padding", l: "ランダムパディング", t: false, ly: "L7", v: "4〜255 バイト", d: "SSH のパケットで、全体の長さを暗号のブロックの倍数にそろえるために足す乱数の詰め物。4バイト以上入れる。", s: [RFC(4253, "SSH のトランスポート層")], r: "1文字のキー入力でも、パケットの長さを暗号のブロックにそろえる。" },
                { id: "srv-hdr", l: "SSHのパケットの形", full: "SSH のパケットの形（図）", t: false, ly: "L7", d: "RFC 4253 で決まっている SSH のパケットの欄の並び。", s: [RFC(4253, "SSH のトランスポート層")], r: "下の図で欄の並びを確かめる。", c: [{ id: "hdr-ssh", hdr: "ssh" }] },
              ],
            },
            {
              id: "srv-aes", l: "共通鍵暗号方式", ly: "L7", v: "aes128-ctr",
              r: "鍵交換で決めた共通鍵で、速く暗号化する。向きごと（PC→サーバー、サーバー→PC）に別の鍵を使う。",
              c: [
                { id: "srv-aesalg", l: "AES", ly: "L7", v: "鍵長 128 ビット", r: "よく使われるブロック暗号。" },
                { id: "srv-ctr", l: "CTRモード", ly: "L7", r: "カウンタを暗号化した列と排他的論理和をとる。SSH の aes128-ctr はこのモード。" },
              ],
            },
            { id: "srv-mac", l: "MAC", full: "MAC（メッセージ認証符号）", ly: "L7", v: "hmac-sha2-256", r: "パケットごとに、通し番号と中身から計算して付ける。途中で1ビットでも書き換わると合わなくなり、接続を切る。", c: [{ id: "srv-hmac", l: "HMAC", ly: "L7", v: "HMAC-SHA-256", r: "SHA-256 と共通の鍵で計算する MAC。" }] },
            { id: "srv-chacha", l: "ChaCha20-Poly1305", ly: "L7", v: "chacha20-poly1305@openssh.com", r: "今の OpenSSH が既定で一番に選ぶ暗号。これに決まれば MAC は別に使わない。このシナリオでは aes128-ctr と hmac-sha2-256 に絞った設定にしている。", rel: ["srv-aes", "srv-mac"], c: [{ id: "srv-aead", l: "AEAD", ly: "L7", r: "暗号化と改ざんの検出を一度に行う。aes128-gcm@openssh.com もこの仲間。" }] },
            { id: "srv-pfs", l: "前方秘匿性", ly: "L7", r: "鍵交換は毎回使い捨ての値で行うので、あとでホスト鍵が漏れても、録られていた昔の通信は解読できない。", rel: ["pc-ecdh"] },
          ],
        },
        { id: "srv-shell", l: "シェル", full: "シェル（ログインした状態）", ly: "L7", v: "ops@srv:~$", r: "疑似端末の上でシェルが動き、打ったコマンドを実行して結果を返す。", rel: ["pc-shell", "pc-pty"] },
        { id: "srv-sudo", l: "sudo", t: false, ly: "L7", v: "sudo apt update", d: "許可されたユーザーが、別のユーザー（ふつうは root）の権限でコマンドを実行するためのコマンド。実行した記録がログに残る。", s: [{ label: "sudo マニュアル sudo(8)", href: "https://www.sudo.ws/docs/man/sudo.man/" }], r: "ops で入ったあと、管理者の権限が要るコマンドだけを sudo で実行する。", rel: ["sg-least", "srv-noroot"] },
        { id: "srv-shared", l: "責任共有モデル", ly: "L7", r: "クラウドの事業者は建物や物理の機器を守り、OS・SSH の設定・鍵の管理・セキュリティグループは利用者が守る。" },
      ],
    },
  ],

  /* 機器どうしのつながり（段1で線を引き、パケットはこの上を動く） */
  links: [
    ["pc", "rt"], ["rt", "isprt"], ["isprt", "core"], ["core", "igw"], ["igw", "sg"], ["sg", "bastion"], ["bastion", "srv"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "PC で ssh -J ops@bastion.example.jp ops@10.0.2.20 と打つ。まず踏み台サーバーに SSH でつなぎ、その中を通ってサーバーへ行く。", path: ["pc"], on: ["pc-ssh", "pc-jump", "pc-config", "pc-agent", "pc-sshadd"] },
    { t: "まず踏み台の名前 bastion.example.jp を、プロバイダのキャッシュ DNS サーバーに問い合わせて IP アドレスに変える（IPv4 は A レコード、IPv6 は AAAA レコード）。", path: ["pc", "rt", "isprt"], on: ["pc-dns", "pc-a", "pc-aaaa", "pc-cache"] },
    { ip: 4, t: "踏み台のパブリック IP アドレス 203.0.113.10 の 22 番へ TCP の SYN を送る。ルーターは NAPT で送信元を 198.51.100.7:61001 に書き換える。", path: ["pc", "rt", "isprt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "192.168.1.10", dip: "203.0.113.10", ttl: "64", sport: "50000", dport: "22" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "198.51.100.7", dip: "203.0.113.10", ttl: "63", sport: "61001", dport: "22", note: "NAPT で送信元の IP とポートが家のグローバル IP アドレス 198.51.100.7:61001 に書き換わる。MAC は付け替え、TTL は1減る。" },
    ], on: ["pc-3way", "pc-port", "pc-wellknown", "pc-seq", "pc-gw", "pc-arp", "rt-napt", "rt-global"] },
    { ip: 6, t: "踏み台の 2001:db8:a:1::10 の 22 番へ TCP の SYN を送る。IPv6 では書き換えなしで進む。", path: ["pc", "rt", "isprt"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: "2001:db8:1::10", dip: "2001:db8:a:1::10", ttl: "64", sport: "50000", dport: "22" },
      { seg: ["rt", "isprt"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:02", sip: "2001:db8:1::10", dip: "2001:db8:a:1::10", ttl: "63", sport: "50000", dport: "22", note: "IPv6 では NAPT がなく、アドレスとポートはそのまま。変わるのは MAC とホップリミットだけ。" },
    ], on: ["pc-3way", "pc-port", "pc-wellknown", "pc-seq", "pc-gw", "pc-ndp", "pc-ip6hdr"] },
    { t: "海底ケーブルと国内の基幹回線を通って東京へ。IX で BGP の経路に従ってクラウドの事業者の AS へ渡る。", path: ["isprt", "core", "igw"], pk: [
      { seg: ["isprt", "core"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:11", sip: ["198.51.100.7", "2001:db8:1::10"], dip: ["203.0.113.10", "2001:db8:a:1::10"], ttl: "62", sport: ["61001", "50000"], dport: "22" },
      { seg: ["core", "igw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: ["198.51.100.7", "2001:db8:1::10"], dip: ["203.0.113.10", "2001:db8:a:1::10"], ttl: "55", sport: ["61001", "50000"], dport: "22", note: "那覇から東京までルーターを何台も通るので、TTL（ホップリミット）はその数だけ減っている。" },
    ], on: ["rt-default", "isp-cable", "core-ix", "core-as", "core-ttl"] },
    { ip: 4, t: "インターネットゲートウェイが宛先 203.0.113.10 を踏み台のプライベート IP アドレス 10.0.1.10 に書き換え（1対1 の NAT）、パブリックサブネットへ渡す。", path: ["igw"], pk: [
      { seg: ["core", "igw"], dmac: "00:00:5E:00:53:30", smac: "00:00:5E:00:53:21", sip: "198.51.100.7", dip: "203.0.113.10", ttl: "55", sport: "61001", dport: "22" },
      { seg: ["igw", "bastion"], dmac: "00:00:5E:00:53:40", smac: "00:00:5E:00:53:31", sip: "198.51.100.7", dip: "10.0.1.10", ttl: "54", sport: "61001", dport: "22", note: "1対1 の NAT で宛先だけがプライベート IP アドレスに変わる。送信元（家のアドレス）とポートはそのまま。SG は線の途中で調べるだけで書き換えない。" },
    ], on: ["igw-vpc", "igw-region", "igw-dmz", "igw-nat", "igw-public", "igw-private"] },
    { ip: 6, t: "インターネットゲートウェイは宛先 2001:db8:a:1::10 をそのまま VPC の中へ通す。", path: ["igw"], on: ["igw-vpc", "igw-region", "igw-dmz", "igw-v6"] },
    { t: "まずサブネットの入口のネットワーク ACL がルールを番号の小さい順に照らし、「TCP 22 ← 自宅のアドレス 許可」で通す。次に踏み台のセキュリティグループが、送信元が自宅のアドレスで TCP 22 番かを確かめて通す。ほかは暗黙の拒否で落ちる。", path: ["igw", "sg", "bastion"], on: ["sg-nacl", "sg-acl", "sg-pf", "sg-order", "sg-in", "sg-deny", "sg-allow", "sg-scan", "sg-least"] },
    { t: "踏み台が SYN/ACK を返し、PC が ACK を返して TCP の接続ができる。戻りはセキュリティグループならステートフルインスペクションで自動で通るが、ステートレスなネットワーク ACL では戻りの許可のルールで通る。NAT は逆に戻す。", path: ["bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["sg-stateful", "sg-stateless", "sg-return", "rt-table", "pc-tcphdr"] },
    { t: "両者が SSH-2.0 の1行を送り合って版を確かめ、続けて KEXINIT で鍵交換・暗号・MAC の方式を決める。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-trans", "pc-version", "pc-kexinit", "pc-pq", "bastion-sshd"] },
    { t: "ECDH で使い捨ての公開値を送り合う。踏み台は自分のホスト鍵と、交換の中身 H への署名も返す。", path: ["bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["pc-kex", "pc-ecdh", "pc-dh", "pc-ecc", "pc-x25519", "pc-sha", "pc-sid"] },
    { t: "PC は踏み台のホスト鍵を known_hosts と見比べる。初めてならフィンガープリントを表示し、確かめてから登録する。", path: ["pc"], on: ["pc-known", "pc-fp", "pc-tofu", "pc-mitm"] },
    { t: "NEWKEYS を送り合い、共通の秘密とセッション ID から作った鍵で、ここから先を暗号化する。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-newkeys", "pc-kdf", "srv-crypt", "srv-pfs"] },
    { t: "ユーザー認証。公開鍵だけを示すと、踏み台は authorized_keys にある鍵なので PK_OK を返す。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-auth", "pc-pubkey", "pc-keypair", "pc-pkc", "pc-pkok"] },
    { t: "ssh-agent がセッション ID などに秘密鍵で署名し、PC が送る。踏み台は登録された公開鍵で署名を確かめる。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-sig", "pc-agent", "pc-passphrase", "pc-replay", "srv-authkeys", "srv-ed25519"] },
    { t: "踏み台は AuthenticationMethods で、続けて keyboard-interactive を求める。スマホのアプリの6桁の TOTP を打って二要素認証が通り、ログインが認められる。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["bastion-2fa", "bastion-authm", "pc-kbdint", "bastion-otp", "bastion-totp"] },
    { t: "PC が direct-tcpip のチャネルを開き、「10.0.2.20 の 22 番へつないで」と頼む。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-conn", "pc-channel", "bastion-fwd", "pc-agentfwd"] },
    { t: "踏み台がサーバーへ TCP でつなぐ。VPC の中の経路で届き、サーバーのセキュリティグループは送信元が踏み台のグループなので通す。", path: ["bastion", "sg", "srv"], pk: [
      { seg: ["pc", "bastion"], sip: ["198.51.100.7", "2001:db8:1::10"], dip: ["10.0.1.10", "2001:db8:a:1::10"], sport: ["61001", "50000"], dport: "22", "中身": "1本目の SSH（direct-tcpip で 10.0.2.20:22 を頼む）" },
      { seg: ["bastion", "srv"], sip: "10.0.1.10", dip: "10.0.2.20", ttl: "64", sport: "40000", dport: "22", "中身": "TCP の SYN（まだ SSH は始まっていない）", note: "踏み台が自分のアドレスから新しい TCP の接続を作る。IP もポートもすべて新しい。PC が IPv6 で来ていても、宛先 10.0.2.20 なのでこの区間は IPv4。" },
    ], on: ["igw-local", "igw-longest", "igw-subnet", "igw-rtb", "sg-ref"] },
    { t: "そのチャネルの中で、PC とサーバーが2本目の SSH を始める。版の交換と鍵交換は PC とサーバーの間で行い、踏み台は中身を読めない。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], pk: [
      { seg: ["pc", "rt"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:0A", sip: ["192.168.1.10", "2001:db8:1::10"], dip: ["203.0.113.10", "2001:db8:a:1::10"], ttl: "64", sport: "50000", dport: "22", "中身": "1本目の SSH の暗号の中に、2本目の SSH（PC⇔サーバー）" },
      { seg: ["bastion", "srv"], sip: "10.0.1.10", dip: "10.0.2.20", ttl: "64", sport: "40000", dport: "22", "中身": "2本目の SSH だけ（PC とサーバーの鍵で暗号化）", note: "踏み台は1本目の暗号を解いてチャネルの中身を取り出し、別の TCP の接続に載せ替える。2本目の暗号は解けないので、中身は読めない。" },
    ], on: ["pc-jump", "pc-kexinit", "pc-ecdh", "srv-sshd"] },
    { t: "PC はサーバーのホスト鍵を、10.0.2.20 の分として known_hosts と見比べる。", path: ["srv", "bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["srv-hostkey", "srv-ed25519", "pc-known", "pc-fp"] },
    { t: "サーバーにも公開鍵認証でログインする。パスワード認証は無効にしてあるので、総当たり攻撃は効かない。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["pc-pubkey", "pc-sig", "srv-authkeys", "srv-nopass", "srv-noroot", "srv-brute"] },
    { t: "session のチャネルを開き、pty-req で疑似端末、shell でシェルを頼む。プロンプト ops@srv:~$ が出てログインできる。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["pc-channel", "pc-pty", "pc-shell", "srv-shell"] },
    { t: "打ったキーは1文字ずつ SSH のパケットに入れ、パディングを足して AES で暗号化し、MAC を付けて送る。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["srv-packet", "srv-padding", "srv-hdr", "srv-aes", "srv-ctr", "srv-mac", "srv-hmac", "pc-nagle", "core-rtt"] },
    { t: "既定の設定なら、ここは ChaCha20-Poly1305 の AEAD で暗号化と改ざんの検出を一度に行う。大量に流れたり1時間ほどたったりすると、接続したまま鍵を交換し直す。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["srv-chacha", "srv-aead", "pc-rekey", "pc-flow"] },
    { t: "管理者の権限が要るコマンドは sudo で実行する。サーバーが更新を取りに行くときは NAT ゲートウェイを出口にする（外から始まる通信は入れない）。", path: ["srv", "igw", "core"], on: ["srv-sudo", "igw-natgw", "igw-privrt", "sg-least"] },
    { t: "何も打たない間は、ServerAliveInterval のキープアライブで NAPT の変換表を保つ。-L のポートフォワーディングを足せば、サーバーの中の管理画面も同じ道で見られる。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["pc-alive", "rt-table", "pc-fwd", "pc-channel"] },
    { ip: 4, t: "コマンドの結果が同じ道を戻る。インターネットゲートウェイは送信元を 203.0.113.10 に、家のルーターは宛先を 192.168.1.10:50000 に戻す。", path: ["srv", "bastion", "sg", "igw", "core", "isprt", "rt", "pc"], pk: [
      { seg: ["srv", "bastion"], sip: "10.0.2.20", dip: "10.0.1.10", ttl: "64", sport: "22", dport: "40000", "中身": "2本目の SSH" },
      { seg: ["bastion", "igw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "10.0.1.10", dip: "198.51.100.7", ttl: "64", sport: "22", dport: "61001", "中身": "1本目の SSH の中に2本目の SSH", note: "踏み台が中身を1本目の SSH に包み直し、PC との接続で送り返す。" },
      { seg: ["igw", "core"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:30", sip: "203.0.113.10", dip: "198.51.100.7", ttl: "63", sport: "22", dport: "61001", note: "1対1 の NAT で、送信元が踏み台のパブリック IP アドレスに戻る。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "203.0.113.10", dip: "192.168.1.10", ttl: "54", sport: "22", dport: "50000", note: "家のルーターが NAPT の変換表を見て、宛先を PC の 192.168.1.10:50000 に戻す。" },
    ], on: ["igw-nat", "rt-table", "sg-stateful"] },
    { ip: 6, t: "コマンドの結果が同じ道を戻る。IPv6 では書き換えなしで PC の 2001:db8:1::10 に届く。", path: ["srv", "bastion", "sg", "igw", "core", "isprt", "rt", "pc"], pk: [
      { seg: ["srv", "bastion"], sip: "10.0.2.20", dip: "10.0.1.10", ttl: "64", sport: "22", dport: "40000", "中身": "2本目の SSH" },
      { seg: ["bastion", "igw"], dmac: "00:00:5E:00:53:31", smac: "00:00:5E:00:53:40", sip: "2001:db8:a:1::10", dip: "2001:db8:1::10", ttl: "64", sport: "22", dport: "50000", "中身": "1本目の SSH の中に2本目の SSH", note: "VPC の中は IPv4 でも、踏み台が PC との IPv6 の接続に包み直して送る。" },
      { seg: ["rt", "pc"], dmac: "00:00:5E:00:53:0A", smac: "00:00:5E:00:53:01", sip: "2001:db8:a:1::10", dip: "2001:db8:1::10", ttl: "54", sport: "22", dport: "50000", note: "IPv6 は書き換えなし。変わるのは MAC とホップリミットだけ。" },
    ], on: ["igw-v6", "sg-stateful", "pc-ip6hdr"] },
    { t: "exit で exit-status が届き、チャネルと TCP の接続が終わる。踏み台は誰がいつどこからどのサーバーへ入ったかを syslog でログ用のサーバーへ送り、失敗が続く送信元は fail2ban が遮断する。", path: ["srv", "bastion"], on: ["pc-exit", "bastion-acct", "bastion-syslog", "bastion-time", "bastion-audit", "bastion-f2b", "bastion-authlog", "bastion-ips"] },
    { t: "踏み台もサーバーも、ハイパーバイザーの上の仮想マシン。OS・SSH の設定・鍵・通信の規則を守るのは利用者の責任になる。", path: ["bastion", "srv"], on: ["bastion-vm", "bastion-hv", "bastion-iaas", "srv-shared"] },
  ],
  faults: [
    {
      id: "sg-src", l: "家のアドレスが変わり、セキュリティグループで落ちる",
      after: 7,
      at: "sg",
      steps: [
        { t: "プロバイダの割り当てが変わり、家のグローバル IP アドレス（IPv6 ならプレフィックス）が SG に書いた値と違っていた。SYN はどの許可ルールにも当たらず、暗黙の拒否で黙って捨てられる。", path: ["igw", "sg"], on: ["sg-in", "sg-deny", "isp-assign", "rt-global"] },
        { t: "SYN/ACK も RST も返らないので、PC は間隔を倍に延ばしながら SYN を送り直す。", path: ["pc", "rt", "isprt", "core", "igw", "sg"], on: ["pc-3way", "pc-seq", "sg-allow"] },
        { t: "何度送っても返事がなく、ssh は「connect to host bastion.example.jp port 22: Connection timed out」と出して終わる。", path: ["pc"], on: ["pc-ssh", "pc-tcp"] },
      ],
      check: "Connection refused でなくタイムアウトなら、途中で捨てられている。今の家のグローバル IP アドレスを調べ、SG のインバウンドルールとネットワーク ACL の送信元と見比べる。",
    },
    {
      id: "totp-clock", l: "踏み台の時計がずれ、ワンタイムパスワードが通らない",
      after: 15,
      at: "bastion",
      steps: [
        { t: "公開鍵認証は通り、続けて keyboard-interactive で6桁の数字を聞かれる。スマホのアプリの数字を打つ。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["bastion-authm", "pc-kbdint", "bastion-otp"] },
        { t: "踏み台は NTP が止まっていて時計が数分ずれている。同じ秘密の鍵でも時刻が違うので、計算した TOTP がスマホの数字と合わず、失敗を認証ログに書く。", path: ["bastion"], on: ["bastion-totp", "bastion-time", "bastion-authlog"] },
        { t: "何度打っても通らず、ssh は「Permission denied」と出してログインできない。失敗が続くと fail2ban に家のアドレスを遮断されることもある。", path: ["bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["pc-auth", "bastion-f2b"] },
      ],
      check: "踏み台に別の道（クラウドのコンソールなど）で入り、認証ログで公開鍵は通って keyboard-interactive で落ちているかを見る。timedatectl や chronyc tracking で時計のずれと NTP の同期を確かめる。",
    },
    {
      id: "hostkey", l: "サーバーを作り直してホスト鍵が変わる",
      after: 19,
      at: "srv",
      steps: [
        { t: "サーバーを作り直したので、ホスト鍵も新しく作られていた。鍵交換でサーバーは新しいホスト鍵と署名を返す。署名そのものは正しい。", path: ["srv", "bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["srv-hostkey", "srv-ed25519"] },
        { t: "PC が known_hosts の 10.0.2.20 の行と見比べると、鍵が違う。中間者攻撃と見分けがつかないので、ssh は先へ進まない。", path: ["pc"], on: ["pc-known", "pc-fp", "pc-mitm"] },
        { t: "画面に「WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!」と新しいフィンガープリントが出て、「Host key verification failed.」で接続が切れる。ユーザー認証までは進まない。", path: ["pc"], on: ["pc-known", "pc-tofu"] },
      ],
      check: "管理者に新しいホスト鍵のフィンガープリントを別の道で聞いて画面の値と比べる。作り直しと確かめられたら ssh-keygen -R 10.0.2.20 で古い行を消してつなぎ直し、理由が分からなければ中間者攻撃を疑う。",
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
        ["プロトコル", 8, "中身の種類。TCP は 6。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。アドレスや TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "192.168.1.10（家の NAPT のあとは 198.51.100.7）。"], ["宛先IPアドレス", 32, "203.0.113.10（インターネットゲートウェイのあとは 10.0.1.10）。"],
      ],
    },
    ip6: {
      title: "IPv6 ヘッダー", src: [RFC(8200, "IPv6")],
      fields: [
        ["バージョン", 4, "6。"], ["トラフィッククラス", 8, "優先度（QoS）。IPv4 の DSCP／ECN にあたる。"],
        ["フローラベル", 20, "同じ流れのパケットに付ける印。"], ["ペイロード長", 16, "ヘッダーの後ろのデータの長さ（基本ヘッダー40バイトは含まない）。"],
        ["次ヘッダー", 8, "次に続くヘッダーの種類。TCP は 6。"], ["ホップリミット", 8, "IPv4 の TTL にあたる。ルーターごとに1減る。"],
        ["送信元IPアドレス", 128, "2001:db8:1::10。"], ["宛先IPアドレス", 128, "2001:db8:a:1::10（踏み台サーバー）。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "50000（家の NAPT のあとは 61001）。"], ["宛先ポート", 16, "22（SSH）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    ssh: {
      title: "SSH のパケット（バイナリパケット）", src: [RFC(4253, "SSH のトランスポート層"), RFC(4344, "SSH の CTR モード"), RFC(6668, "SSH の SHA-2 の MAC")],
      fields: [
        ["packet_length", 32, "MAC を除いた残り（padding_length から random padding まで）のバイト数。aes128-ctr ではここも暗号化される。"],
        ["padding_length", 8, "後ろの random padding の長さ（4〜255 バイト）。"],
        ["payload", 0, "中身。先頭1バイトがメッセージの番号（例：94 はチャネルのデータ）で、打ったキーや表示の文字が入る。"],
        ["random padding", 0, "全体を暗号のブロック（AES は16バイト）の倍数にそろえる乱数。"],
        ["mac", 0, "通し番号とここまでの平文から計算した HMAC-SHA-256（32バイト）。この欄は暗号化しない。"],
      ],
    },
  },
};
