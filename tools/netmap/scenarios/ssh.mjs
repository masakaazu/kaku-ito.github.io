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
const MAN_SSHDC = { label: "OpenSSH マニュアル sshd_config(5)（PasswordAuthentication）", href: "https://man.openbsd.org/sshd_config" };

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
    NIST215, NIST125B, MAN_SSH, MAN_SSHD,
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
                { id: "pc-kexinit", l: "KEXINIT", t: false, ly: "L7", v: "鍵交換 curve25519-sha256・暗号 aes128-ctr・MAC hmac-sha2-256", d: "SSH の鍵交換の始めに、使える方式（鍵交換・ホスト鍵・暗号・MAC・圧縮）を好みの順に並べて送り合うメッセージ。両者に共通する最初の方式に決まる。", s: [RFC(4253, "SSH のトランスポート層")], r: "PC とサーバーが方式の一覧を送り合い、使う組み合わせを決める。" },
                {
                  id: "pc-kex", l: "鍵交換", ly: "L7",
                  r: "盗み見られても大丈夫なように、両方の公開値だけをやり取りして共通の秘密を作る。",
                  c: [
                    { id: "pc-ecdh", l: "ECDH", ly: "L7", v: "curve25519-sha256", r: "毎回その場で作る使い捨ての鍵の組で計算する。秘密そのものはネットに流れない。", rel: ["srv-pfs"] },
                    { id: "pc-sid", l: "セッションID", tc: ["ccna"], ly: "L7", v: "H（交換の中身全体の SHA-256）", r: "最初の鍵交換で作るハッシュ値。暗号の鍵の元になり、公開鍵認証の署名にも含めるので、別の接続に使い回せない。", rel: ["pc-sig"] },
                    { id: "pc-newkeys", l: "NEWKEYS", t: false, ly: "L7", d: "鍵交換が終わったことを知らせ、以後のパケットを新しい鍵で暗号化し始める合図のメッセージ。", s: [RFC(4253, "SSH のトランスポート層")], r: "これを送り合ったあとのパケットは、すべて暗号化と MAC つきになる。" },
                  ],
                },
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
              ],
            },
            {
              id: "pc-conn", l: "SSHのコネクション層", ly: "L7",
              r: "1本の暗号化された道の中に、チャネルを何本も作る。端末の画面も、踏み台を抜ける転送もチャネルの1本。",
              c: [
                { id: "pc-channel", l: "チャネル", t: false, ly: "L7", v: "session・direct-tcpip", d: "SSH の1本の接続の中に作る論理の通り道。端末の操作（session）、TCP の転送（direct-tcpip）などの種類があり、番号で区別する。", s: [RFC(4254, "SSH のコネクション層")], r: "サーバーの端末に1本、踏み台を通る転送に1本使う。" },
                { id: "pc-pty", l: "疑似端末", t: false, ly: "L7", v: "pty-req（端末の種類と画面の大きさ）", d: "ネットワーク越しのログインのために OS が作る仮想の端末。SSH では pty-req の要求で、端末の種類や行数・桁数を伝えて作らせる。", s: [RFC(4254, "SSH のコネクション層")], r: "サーバー側に端末を作らせ、キー入力と画面の表示をそこにつなぐ。" },
                { id: "pc-shell", l: "シェル", ly: "L7", v: "要求 shell → bash", r: "shell の要求でサーバーのシェルが起動し、ログインした状態になる。", rel: ["srv-shell"] },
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
          ],
        },
        {
          id: "pc-ip", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "192.168.1.10", v6: "2001:db8:1::10",
          r: "PC の住所。宛先は踏み台サーバーのパブリック IP アドレス（IPv6 ではグローバルアドレス）。",
          c: [
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "192.168.1.1", v6: "fe80::1", r: "宛先は自分のネットワークの外なので、ルーターに渡す。" },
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
      ],
    },

    /* ---------------- インターネット ---------------- */
    {
      id: "core", l: "BGPルーター", full: "インターネットのルーター（AS の境界）", zone: "net", col: 0, row: 1, icon: "world", t: "BGP",
      r: "プロバイダとクラウドの事業者のネットワーク（AS）どうしをつなぎ、BGP で経路を交換する。",
      c: [
        { id: "core-ix", l: "IX", full: "IX（インターネットエクスチェンジ）", t: false, ly: "L3", d: "多くのプロバイダやデータセンターが集まって、ネットワークを相互につなぐ場所。", s: [{ label: "JPNIC「インターネット用語1分解説：IX」", href: "https://www.nic.ad.jp/ja/basics/terms/ix.html" }], r: "プロバイダとクラウドの事業者は、東京の IX などでつながっている。" },
        { id: "core-ttl", l: "TTL", ly: "L3", v: "64 → 減っていく", r: "ルーターを1台通るごとに1減る（IPv6 ではホップリミット）。那覇から東京まで何台も通る。" },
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
        {
          id: "igw-rtb", l: "ルートテーブル", t: "ルーティングテーブル", ly: "L3",
          r: "サブネットごとに付ける経路の表。インターネットへの経路があるかどうかで、パブリックかプライベートかが決まる。",
          c: [
            { id: "igw-default", l: "デフォルトルート", full: "デフォルトルート（パブリックサブネット）", ly: "L3", v4: "0.0.0.0/0 → IGW", v6: "::/0 → IGW", r: "パブリックサブネットだけが持つ。プライベートサブネットにはこの行がないので、インターネットから直接は届かない。" },
            { id: "igw-local", l: "VPC の中の経路", t: false, ly: "L3", v: "10.0.0.0/16 → local", d: "VPC のアドレス範囲あての通信を VPC の中で届ける経路。どのサブネットのルートテーブルにも最初から入っている。", s: [NIST215], r: "踏み台サーバーからプライベートサブネットのサーバーへは、この経路で届く。", rel: ["bastion-fwd"] },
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
          ],
        },
        { id: "sg-stateful", l: "ステートフルインスペクション", ly: "L4", r: "入ってきた SSH の接続を覚えておき、その返事は出ていく向きのルールを書かなくても通す。" },
        { id: "sg-least", l: "最小権限の原則", ly: "L7", r: "開けるのは 22 番だけ、送信元も必要な相手だけに絞る。" },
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
          id: "bastion-fwd", l: "TCPの転送", full: "TCP の転送（direct-tcpip）", t: false, ly: "L7", v: "宛先 10.0.2.20:22",
          d: "SSH のクライアントから direct-tcpip のチャネルを頼まれたサーバーが、指定された宛先へ自分から TCP の接続を作り、チャネルとつないで中身を中継すること。",
          s: [RFC(4254, "SSH のコネクション層")],
          r: "PC に頼まれて、サーバーの 22 番へ TCP でつなぐ。流れる中身は2本目の SSH で暗号化されたままなので、踏み台は読めない。",
          rel: ["pc-jump", "igw-local"],
        },
        { id: "bastion-acct", l: "アカウンティング", ly: "L7", v: "いつ・誰が・どこから・どこへ", r: "踏み台に入口を1つにまとめるので、誰がいつどのサーバーへ入ったかを記録しやすい。" },
        { id: "bastion-vm", l: "仮想マシン", ly: "L7", r: "踏み台もサーバーも、クラウドのハイパーバイザーの上で動く仮想マシン。", c: [{ id: "bastion-iaas", l: "IaaS", ly: "L7", r: "仮想マシンとネットワークを借りる形。OS の更新や SSH の設定は利用者の責任になる。", rel: ["srv-shared"] }] },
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
              c: [{ id: "srv-ed25519", l: "Ed25519", t: false, ly: "L7", v: "ssh-ed25519", d: "楕円曲線（Curve25519 と同じ曲線）を使うデジタル署名の方式。鍵も署名も短く、計算が速い。", s: [RFC(8709, "SSH の Ed25519 鍵")], r: "ホスト鍵とユーザーの鍵の両方に使う、よくある方式。" }],
            },
            { id: "srv-authkeys", l: "authorized_keys", t: false, ly: "L7", v: "~ops/.ssh/authorized_keys", d: "SSH のサーバーで、そのユーザーとしてログインしてよい公開鍵を1行に1つ並べたファイル。届いた署名をここの公開鍵で確かめる。", s: [MAN_SSHD], r: "PC の id_ed25519.pub をここに登録しておく。踏み台とサーバーの両方に置く。", rel: ["pc-pubkey"] },
            {
              id: "srv-nopass", l: "パスワード認証の無効化", t: false, ly: "L7", v: "PasswordAuthentication no",
              d: "SSH のサーバーで、パスワードによるログインを受け付けないようにする設定。公開鍵認証だけにする。",
              s: [MAN_SSHDC],
              r: "パスワードを当てられてログインされる心配がなくなる。",
              c: [{ id: "srv-brute", l: "総当たり攻撃", ly: "L7", r: "インターネットに 22 番を開けると、絶えずパスワードを試される。公開鍵認証と送信元の絞り込みで防ぐ。", rel: ["sg-in"] }],
            },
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
            { id: "srv-pfs", l: "前方秘匿性", ly: "L7", r: "鍵交換は毎回使い捨ての値で行うので、あとでホスト鍵が漏れても、録られていた昔の通信は解読できない。", rel: ["pc-ecdh"] },
          ],
        },
        { id: "srv-shell", l: "シェル", full: "シェル（ログインした状態）", ly: "L7", v: "ops@srv:~$", r: "疑似端末の上でシェルが動き、打ったコマンドを実行して結果を返す。", rel: ["pc-shell", "pc-pty"] },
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
    { t: "PC で ssh -J ops@bastion.example.jp ops@10.0.2.20 と打つ。まず踏み台サーバーに SSH でつなぎ、その中を通ってサーバーへ行く。", path: ["pc"], on: ["pc-ssh", "pc-jump"] },
    { ip: 4, t: "踏み台のパブリック IP アドレス 203.0.113.10 の 22 番へ TCP の SYN を送る。ルーターは NAPT で送信元を 198.51.100.7:61001 に書き換える。", path: ["pc", "rt", "isprt"], on: ["pc-3way", "pc-port", "pc-wellknown", "pc-gw", "rt-napt", "rt-global"] },
    { ip: 6, t: "踏み台の 2001:db8:a:1::10 の 22 番へ TCP の SYN を送る。IPv6 では書き換えなしで進む。", path: ["pc", "rt", "isprt"], on: ["pc-3way", "pc-port", "pc-wellknown", "pc-gw", "pc-ip6hdr"] },
    { t: "海底ケーブルと国内の基幹回線を通って東京へ。IX で BGP の経路に従ってクラウドの事業者の AS へ渡る。", path: ["isprt", "core", "igw"], on: ["rt-default", "core-ix", "core-ttl"] },
    { ip: 4, t: "インターネットゲートウェイが宛先 203.0.113.10 を踏み台のプライベート IP アドレス 10.0.1.10 に書き換え（1対1 の NAT）、パブリックサブネットへ渡す。", path: ["igw"], on: ["igw-vpc", "igw-region", "igw-nat", "igw-public", "igw-private"] },
    { ip: 6, t: "インターネットゲートウェイは宛先 2001:db8:a:1::10 をそのまま VPC の中へ通す。", path: ["igw"], on: ["igw-vpc", "igw-region", "igw-v6"] },
    { t: "踏み台のセキュリティグループが、送信元が自宅のアドレスで TCP 22 番かを確かめる。ルールに合うので通す。ほかは暗黙の拒否で落ちる。", path: ["igw", "sg", "bastion"], on: ["sg-in", "sg-deny", "sg-least"] },
    { t: "踏み台が SYN/ACK を返し、PC が ACK を返して TCP の接続ができる。戻りはセキュリティグループのステートフルインスペクションで通り、NAT は逆に戻す。", path: ["bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["sg-stateful", "rt-table", "pc-tcphdr"] },
    { t: "両者が SSH-2.0 の1行を送り合って版を確かめ、続けて KEXINIT で鍵交換・暗号・MAC の方式を決める。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-trans", "pc-version", "pc-kexinit", "bastion-sshd"] },
    { t: "ECDH で使い捨ての公開値を送り合う。踏み台は自分のホスト鍵と、交換の中身 H への署名も返す。", path: ["bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["pc-kex", "pc-ecdh", "pc-sid"] },
    { t: "PC は踏み台のホスト鍵を known_hosts と見比べる。初めてならフィンガープリントを表示し、確かめてから登録する。", path: ["pc"], on: ["pc-known", "pc-fp", "pc-tofu", "pc-mitm"] },
    { t: "NEWKEYS を送り合い、共通の秘密とセッション ID から作った鍵で、ここから先を暗号化する。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-newkeys", "srv-crypt", "srv-pfs"] },
    { t: "ユーザー認証。公開鍵だけを示すと、踏み台は authorized_keys にある鍵なので PK_OK を返す。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-auth", "pc-pubkey", "pc-keypair", "pc-pkok"] },
    { t: "PC はセッション ID などに秘密鍵で署名して送る。踏み台は登録された公開鍵で署名を確かめ、ログインを認める。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-sig", "pc-passphrase", "srv-authkeys", "srv-ed25519"] },
    { t: "PC が direct-tcpip のチャネルを開き、「10.0.2.20 の 22 番へつないで」と頼む。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion"], on: ["pc-conn", "pc-channel", "bastion-fwd"] },
    { t: "踏み台がサーバーへ TCP でつなぐ。VPC の中の経路で届き、サーバーのセキュリティグループは送信元が踏み台のグループなので通す。", path: ["bastion", "sg", "srv"], on: ["igw-local", "igw-subnet", "igw-rtb", "sg-ref"] },
    { t: "そのチャネルの中で、PC とサーバーが2本目の SSH を始める。版の交換と鍵交換は PC とサーバーの間で行い、踏み台は中身を読めない。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["pc-jump", "pc-kexinit", "pc-ecdh", "srv-sshd"] },
    { t: "PC はサーバーのホスト鍵を、10.0.2.20 の分として known_hosts と見比べる。", path: ["srv", "bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["srv-hostkey", "srv-ed25519", "pc-known", "pc-fp"] },
    { t: "サーバーにも公開鍵認証でログインする。パスワード認証は無効にしてあるので、総当たり攻撃は効かない。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["pc-pubkey", "pc-sig", "srv-authkeys", "srv-nopass", "srv-brute"] },
    { t: "session のチャネルを開き、pty-req で疑似端末、shell でシェルを頼む。プロンプト ops@srv:~$ が出てログインできる。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["pc-channel", "pc-pty", "pc-shell", "srv-shell"] },
    { t: "打ったキーは1文字ずつ SSH のパケットに入れ、パディングを足して AES で暗号化し、MAC を付けて送る。", path: ["pc", "rt", "isprt", "core", "igw", "sg", "bastion", "srv"], on: ["srv-packet", "srv-padding", "srv-hdr", "srv-aes", "srv-ctr", "srv-mac", "srv-hmac"] },
    { ip: 4, t: "コマンドの結果が同じ道を戻る。インターネットゲートウェイは送信元を 203.0.113.10 に、家のルーターは宛先を 192.168.1.10:50000 に戻す。", path: ["srv", "bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["igw-nat", "rt-table", "sg-stateful"] },
    { ip: 6, t: "コマンドの結果が同じ道を戻る。IPv6 では書き換えなしで PC の 2001:db8:1::10 に届く。", path: ["srv", "bastion", "sg", "igw", "core", "isprt", "rt", "pc"], on: ["igw-v6", "sg-stateful", "pc-ip6hdr"] },
    { t: "踏み台は、誰がいつどこからどのサーバーへ入ったかを記録する。exit でチャネルを閉じ、TCP の接続も終わる。", path: ["bastion"], on: ["bastion-acct", "bastion-vm", "bastion-iaas", "srv-shared"] },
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
