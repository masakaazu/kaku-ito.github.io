/*
  シナリオ8：那覇の事務所で、社内ログオンしてファイルサーバーの共有フォルダーを開く

  書き方は web.mjs の冒頭を見る（id・l・full・t・tc・ly・r・d・s・v・ip・rel・c・hdr）。
  通信は事務所の中だけで完結する（場所は1つ、海底ケーブルなどはなし）。

  例の値：社内の IPv4 は私設の 10.1.0.0/16（VLAN 10 が 10.1.10.0/24、VLAN 100 が 10.1.100.0/24）、
  IPv6 は RFC 3849 の 2001:db8::/32、MAC は RFC 7042 の 00:00:5E:00:53:xx、ドメインは ad.example.jp。
  VRRP の仮想 MAC 00:00:5E:00:01:0A は RFC 5798 が決めた形（末尾が VRID の 10）。
*/

const RFC = (n, title) => ({ label: `RFC ${n}（${title}）`, href: `https://www.rfc-editor.org/rfc/rfc${n}` });
const IEEE1 = { label: "IEEE 802.1 作業部会（ブリッジ・VLAN・リンクアグリゲーション）", href: "https://www.ieee802.org/1/" };
const SMB2 = { label: "Microsoft「[MS-SMB2] SMB2 Packet Header - SYNC」", href: "https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-smb2/fb188936-5050-48d3-b350-dc43059638a4" };
const SMBSEC = { label: "Microsoft Learn「SMB Security Enhancements」", href: "https://learn.microsoft.com/en-us/windows-server/storage/file-server/smb-security" };
const DCLOC = { label: "Microsoft Learn「Locating Active Directory Domain Controllers」", href: "https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/dc-locator" };
const SKEW = { label: "Microsoft Learn「Maximum tolerance for computer clock synchronization」", href: "https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/security-policy-settings/maximum-tolerance-for-computer-clock-synchronization" };
const SPN = { label: "Microsoft Learn「Service principal names」", href: "https://learn.microsoft.com/en-us/windows/win32/ad/service-principal-names" };
const SIDS = { label: "Microsoft Learn「Security Identifiers」", href: "https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/understand-security-identifiers" };
const PERM = { label: "Dell「NTFS File Folder and Share Permissions in Windows」", href: "https://www.dell.com/support/kbdoc/en-us/000137238/understanding-file-and-folder-permissions-in-windows" };

export default {
  id: "lanfile",
  order: 8,
  title: "社内 LAN でファイルサーバーを使う",
  lead: "那覇の事務所で PC を LAN につなぎ、ドメインにログオンして、ファイルサーバーの共有フォルダーのファイルを開くまで。",
  /* 区間。全部が那覇の事務所の中 */
  zones: [
    { id: "floor", label: "執務室（VLAN 10）", place: "naha", line: 0 },
    { id: "core", label: "ネットワーク室（コア）", place: "naha", line: 0 },
    { id: "srv", label: "サーバー室（VLAN 100）", place: "naha", line: 1 },
  ],
  /* 段1の日本地図。場所は仮の例（那覇の事務所1か所だけ） */
  geo: {
    places: [
      { id: "naha", label: "沖縄・那覇", sub: "事務所の社内LAN", lon: 127.68, lat: 26.21, lab: "below" },
    ],
    sources: [
      { label: "地図：Natural Earth（パブリックドメイン）", href: "https://www.naturalearthdata.com/" },
    ],
  },
  sources: [
    IEEE1, RFC(2131, "DHCP"), RFC(1542, "BOOTP の中継"), RFC(826, "ARP"), RFC(4861, "IPv6 の近隣探索"), RFC(4862, "SLAAC"),
    RFC(8106, "RA の DNS 設定"), RFC(2782, "DNS SRV レコード"), RFC(4120, "Kerberos V5"), RFC(4511, "LDAP"),
    RFC(4178, "SPNEGO"), RFC(5798, "VRRP v3"), RFC(5905, "NTP v4"), RFC(9293, "TCP"), RFC(791, "IPv4"),
    SMB2, SMBSEC, DCLOC, SKEW, PERM, SPN, SIDS,
  ],
  devices: [
    /* ---------------- 執務室 ---------------- */
    {
      id: "pc", l: "PC", full: "PC（経理部の社員）", zone: "floor", col: 0, row: 1, icon: "device-desktop", t: false,
      d: "利用者が使うパソコン。ドメインに参加していて、OS がログオン・名前解決・ファイル共有のクライアントになる。",
      s: [DCLOC],
      r: "このシナリオの出発点。経理部の社員がログオンし、共有フォルダー \\\\fs1.ad.example.jp\\keiri のファイルを開く。",
      c: [
        {
          id: "pc-dhcp", l: "DHCPクライアント", t: "DHCP クライアント", ly: "L7", ip: 4,
          r: "LAN につなぐと、まず DHCP で IP アドレスなどの設定をもらう。DHCP サーバーは別の VLAN（サーバー室）にいる。",
          rel: ["c1-relay", "dc-dhcp"],
          c: [
            { id: "pc-discover", l: "DHCPDISCOVER", ly: "L7", v: "0.0.0.0 → 255.255.255.255", r: "VLAN 10 の中にブロードキャストで送る。ルーター（L3 スイッチ）はふつうブロードキャストを越えさせない。", rel: ["acc-flood"] },
            { id: "pc-offer", l: "DHCPOFFER", ly: "L7", v: "10.1.10.21", r: "DC の DHCP サーバーが、リレーエージェント（giaddr 10.1.10.2）経由で返す「このアドレスを使えます」。" },
            { id: "pc-request", l: "DHCPREQUEST", ly: "L7", r: "PC が受け取った OFFER を選び、「この 10.1.10.21 を使います」と正式に頼む。" },
            { id: "pc-ack", l: "DHCPACK", ly: "L7", r: "サーバーが承認する。ここで初めて PC は 10.1.10.21・ゲートウェイ・DNS サーバーを使い始める。" },
            { id: "pc-lease", l: "リース", tc: ["ccna"], ly: "L7", v: "8日（Windows の DHCP サーバーの既定）", r: "期間の半分を過ぎると PC は同じ DC に更新を頼み、同じアドレスを使い続ける。", rel: ["dc-scope"] },
          ],
        },
        {
          id: "pc-slaac", l: "SLAAC", ly: "L3", ip: 6,
          r: "L3 スイッチの RA にあるプレフィックス 2001:db8:a:10::/64 と自分のインタフェース ID から、自分でアドレスを作る。",
          rel: ["c1-ra"],
          c: [
            {
              id: "pc-rdnss", l: "RDNSS オプション", t: false, ly: "L3", v: "2001:db8:a:100::10",
              d: "RA に DNS サーバーのアドレスを入れて配るためのオプション。DHCPv6 がなくても端末が DNS サーバーを知れる。",
              s: [RFC(8106, "RA の DNS 設定")],
              r: "DNS サーバー（DC）の IPv6 アドレスを RA から知る。",
            },
          ],
        },
        {
          id: "pc-ipconf", l: "IPアドレスの設定", t: false, ly: "L3",
          d: "通信に使う自分の IP アドレスと、同じネットワークの範囲、外へ出るときの出口、名前を調べる先の4つ。",
          s: [RFC(2131, "DHCP")],
          r: "DHCP（IPv6 では RA）でもらう。社内でも VLAN が違えば「外」なので、デフォルトゲートウェイが要る。",
          c: [
            { id: "pc-addr", l: "IPアドレス", t: "IP アドレス", ly: "L3", v4: "10.1.10.21", v6: "2001:db8:a:10::21", r: "この PC の住所。VLAN 10 の範囲から配られる。" },
            { id: "pc-mask", l: "サブネットマスク", ly: "L3", ip: 4, v: "255.255.255.0（/24）", r: "10.1.10.0〜10.1.10.255 が自分の VLAN。ファイルサーバー 10.1.100.20 はこの外なのでゲートウェイへ送る。" },
            { id: "pc-gw", l: "デフォルトゲートウェイ", ly: "L3", v4: "10.1.10.1", v6: "fe80::1", r: "L3 スイッチ2台が VRRP で共有する仮想の IP アドレス。どちらが動いていても同じ宛先で済む。", rel: ["c1-vip"] },
            { id: "pc-dnsaddr", l: "DNSサーバーのアドレス", t: "DNS サーバー", ly: "L7", v4: "10.1.100.10", v6: "2001:db8:a:100::10", r: "社内では DC が DNS サーバーを兼ねる。ドメインの名前はここでしか引けない。", rel: ["dc-dns"] },
          ],
        },
        {
          id: "pc-arp", l: "ARP", ly: "L2", ip: 4,
          r: "ゲートウェイ 10.1.10.1 の MAC アドレスを ARP で調べる。答えは L3 スイッチの実の MAC ではなく VRRP の仮想 MAC。",
          rel: ["c1-vmac"],
          c: [
            {
              id: "pc-arpreq", l: "ARPリクエスト", t: false, ly: "L2", v: "10.1.10.1 の MAC は？",
              d: "IP アドレスに対応する MAC アドレスを尋ねるメッセージ。宛先 MAC をブロードキャスト（FF:FF:FF:FF:FF:FF）にして LAN の全員に送る。",
              s: [RFC(826, "ARP")],
              r: "VLAN 10 の全員に届くが、ほかの VLAN には届かない。",
            },
            { id: "pc-arpcache", l: "ARPキャッシュ", t: "ARP キャッシュ", ly: "L2", v: "10.1.10.1 → 00:00:5E:00:01:0A", r: "答えをしばらく覚え、ゲートウェイ宛てのたびに ARP を出さずに済ませる。うその応答で書き換えられる弱点もある。", rel: ["acc-arpspoof"] },
          ],
        },
        {
          id: "pc-ndp", l: "近隣探索", t: false, ly: "L3", ip: 6,
          d: "IPv6 で、同じリンクの相手の MAC アドレスを ICMPv6 の近隣要請（NS）と近隣広告（NA）で調べる仕組み。ARP の代わり。",
          s: [RFC(4861, "IPv6 の近隣探索")],
          r: "ゲートウェイ fe80::1 の MAC アドレスを NS で尋ね、マスターの L3 スイッチが NA で答える。",
          c: [
            { id: "pc-ns", l: "近隣要請", ly: "L3", v: "宛先 ff02::1:ff00:1（要請ノードマルチキャスト）", r: "ブロードキャストではなく、fe80::1 の末尾24ビットから作ったマルチキャスト宛てに送る。" },
            { id: "pc-na", l: "近隣広告", ly: "L3", v: "00:00:5E:00:02:0A", r: "VRRP マスターが IPv6 用の仮想 MAC で答える。" },
          ],
        },
        {
          id: "pc-locator", l: "DCの探索", full: "DC ロケーター（ドメインコントローラーの探索）", t: false, ly: "L7",
          d: "ドメインに参加した Windows が、ログオンに使うドメインコントローラーを探す仕組み。DNS の SRV レコードで候補を知り、LDAP の UDP 検索で動いているかを確かめる。",
          s: [DCLOC],
          r: "ログオンの前に、ad.example.jp のドメインコントローラーがどこにいるかを DNS で調べる。",
          rel: ["dc-dns"],
          c: [
            {
              id: "pc-srv", l: "SRVレコード", t: false, ly: "L7", v: "_ldap._tcp.ad.example.jp → dc1.ad.example.jp:389",
              d: "あるサービスを提供するサーバーの名前とポート番号を引く DNS のレコード。名前は _サービス._プロトコル.ドメイン の形。",
              s: [RFC(2782, "DNS SRV レコード")],
              r: "「このドメインの LDAP サーバー（DC）は誰か」を問い合わせる。",
              rel: ["dc-srvrec"],
            },
            {
              id: "pc-cldap", l: "LDAP ping", t: false, ly: "L7", v: "UDP 389",
              d: "DC ロケーターが候補の DC に送る、UDP の LDAP 検索。答えた DC が動いていると分かり、最初に答えた DC を使う。",
              s: [DCLOC],
              r: "見つけた dc1 が本当に動いているか確かめ、使う DC を覚えておく。",
              rel: ["dc-ldap"],
            },
          ],
        },
        {
          id: "pc-logon", l: "ドメインログオン", t: false, ly: "L7",
          d: "ドメインのアカウント（ユーザー名とパスワード）で PC にサインインすること。認証はドメインコントローラーが行う。",
          s: [RFC(4120, "Kerberos V5"), DCLOC],
          r: "ユーザー名 sato@ad.example.jp とパスワードを入れる。パスワードそのものはネットワークに流さない。",
          c: [
            {
              id: "pc-kerb", l: "Kerberos", ly: "L7",
              r: "ログオンもファイルサーバーへの接続も、DC が発行するチケットで認証する。",
              rel: ["dc-kdc"],
              c: [
                {
                  id: "pc-asreq", l: "AS-REQ", t: false, ly: "L7",
                  d: "Kerberos で、利用者が KDC の認証サービス（AS）に TGT を求めるメッセージ。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "ログオンのときに DC へ「TGT をください」と送る。",
                },
                {
                  id: "pc-preauth", l: "事前認証", t: false, ly: "L7", v: "PA-ENC-TIMESTAMP",
                  d: "AS-REQ に、パスワードから作った鍵で暗号化した現在時刻を付けること。KDC は復号できれば本人と判断する。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "時刻を暗号化して送るので、パスワードは流れない。時計がずれていると失敗する。",
                  rel: ["pc-ntp"],
                },
                { id: "pc-tgt", l: "TGT", ly: "L7", r: "AS-REP で受け取る。以後はこれを見せてサービスチケットをもらうので、パスワードを入れ直さなくてよい。" },
                {
                  id: "pc-tgsreq", l: "TGS-REQ", t: false, ly: "L7", v: "cifs/fs1.ad.example.jp",
                  d: "Kerberos で、TGT を見せて KDC のチケット発行サービス（TGS）に、特定のサービス用のチケットを求めるメッセージ。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "ファイルサーバーの SMB（サービス名 cifs/fs1.ad.example.jp）用のチケットを求める。",
                },
                {
                  id: "pc-st", l: "サービスチケット", t: false, ly: "L7",
                  d: "特定のサーバーを使うためのチケット。そのサーバーの鍵で暗号化されていて、中に利用者の名前とセッション鍵が入る。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "ファイルサーバー fs1 の鍵で暗号化されているので、PC には中身を読めない。そのまま fs1 に渡す。",
                  rel: ["fs-token"],
                },
                {
                  id: "pc-kport", l: "Kerberos のポート", t: false, ly: "L4", v: "UDP／TCP 88",
                  d: "Kerberos の KDC が待ち受けるポート番号。UDP と TCP の 88 番。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "AS-REQ と TGS-REQ は DC の 88 番へ送る。",
                },
                {
                  id: "pc-spn", l: "SPN", full: "SPN（サービスプリンシパル名）", t: false, ly: "L7", v: "cifs/fs1.ad.example.jp",
                  d: "Service Principal Name。サービスの実体を一意に表す名前で、「サービスの種類/ホスト名」の形。Kerberos は SPN でサービスとそのアカウント（鍵）を結び付ける。",
                  s: [SPN],
                  r: "PC は UNC パスのサーバー名から SPN を組み立てて TGS-REQ に入れる。DC はこの SPN が登録された fs1 のアカウントの鍵でチケットを暗号化する。",
                  rel: ["pc-tgsreq"],
                },
                {
                  id: "pc-sesskey", l: "セッション鍵", t: false, ly: "L7",
                  d: "Kerberos で、KDC がチケットごとに作り、利用者とサーバーの両方に渡す使い捨ての共通鍵。利用者にはチケットと別に暗号化して渡し、サーバーにはチケットの中に入れて渡す。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "PC はこの鍵でオーセンティケーターを作り、fs1 はチケットから同じ鍵を取り出して確かめる。",
                },
                {
                  id: "pc-apreq", l: "AP-REQ", t: false, ly: "L7",
                  d: "Kerberos で、利用者がサービスチケットとオーセンティケーターをサーバーに渡して認証を求めるメッセージ。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "SMB の SESSION_SETUP の中に SPNEGO で包んで入れる。KDC を通らず、PC から fs1 へ直接渡る。",
                  rel: ["pc-sessetup"],
                },
                {
                  id: "pc-authr", l: "オーセンティケーター", t: false, ly: "L7", v: "名前＋時刻（セッション鍵で暗号化）",
                  d: "Kerberos で、利用者の名前と現在時刻をセッション鍵で暗号化したもの。チケットを盗んだだけの者には作れないので、本人がいま送っていることを示す（802.1X のオーセンティケータとは別物）。",
                  s: [RFC(4120, "Kerberos V5")],
                  r: "fs1 は時刻が許容範囲（既定5分）の中か、同じものを前に受け取っていないかを確かめる。",
                  rel: ["pc-ntp"],
                },
              ],
            },
            { id: "pc-sso", l: "シングルサインオン", ly: "L7", r: "一度ログオンすれば、ファイルサーバーやプリンターには、TGT で裏でサービスチケットをもらって自動的に入れる。" },
            {
              id: "pc-ntp", l: "時刻同期", ly: "L7", v: "許すずれ：5分（既定）",
              r: "Kerberos はタイムスタンプで使い回しの攻撃を防ぐので、PC と DC の時計のずれが既定で5分を超えると認証できない。PC は DC に時刻を合わせる。",
              rel: ["dc-ntp"],
              c: [
                { id: "pc-replay", l: "リプレイ攻撃", ly: "L7", r: "盗んだ AS-REQ やオーセンティケーターを後で送り直しても、時刻が古いので拒否される。時刻を比べるために時計をそろえる。" },
              ],
            },
          ],
        },
        {
          id: "pc-smb", l: "SMB", full: "SMB クライアント", ly: "L7",
          r: "エクスプローラーで \\\\fs1.ad.example.jp\\keiri を開くと、OS の SMB クライアントがファイルサーバーと話す。",
          rel: ["fs-smb"],
          c: [
            {
              id: "pc-unc", l: "UNCパス", t: false, ly: "L7", v: "\\\\fs1.ad.example.jp\\keiri",
              d: "\\\\サーバー名\\共有名\\パス の形で、ネットワーク上の共有フォルダーやファイルを指す書き方。",
              s: [SMB2],
              r: "サーバー名 fs1.ad.example.jp を DNS で引き、共有名 keiri につなぐ。",
              rel: ["dc-arec"],
            },
            {
              id: "pc-445", l: "SMB のポート", t: false, ly: "L4", v: "TCP 445",
              d: "SMB を TCP の上で直接やり取りするときのポート番号。",
              s: [SMB2],
              r: "ファイルサーバーの TCP 445 番に接続する。",
            },
            {
              id: "pc-dialect", l: "SMB 3.1.1", t: false, ly: "L7",
              d: "SMB2 系の最新の版（方言）。接続のはじめの交渉で暗号化やハッシュの方式も決め、交渉のやり取りが書き換えられていないかを確かめる（事前認証の完全性）。",
              s: [SMBSEC],
              r: "NEGOTIATE で PC とサーバーが両方使える一番新しい版として選ぶ。",
              c: [
                {
                  id: "pc-preint", l: "事前認証の完全性", t: false, ly: "L7", v: "SHA-512",
                  d: "SMB 3.1.1 で必須の機能。NEGOTIATE と SESSION_SETUP のやり取りをハッシュでつなぎ、その値をセッションの鍵の材料にする。途中で書き換えて古い版へ下げさせる攻撃を見つけると接続を切る。",
                  s: [SMBSEC, SMB2],
                  r: "誰かが NEGOTIATE を書き換えて暗号化なしの SMB 2 に下げようとしても、ハッシュが合わず気づける。",
                },
                {
                  id: "pc-sign", l: "SMB 署名", t: false, ly: "L7", v: "AES-128-GMAC（3.1.1）",
                  d: "SMB のメッセージごとに、セッションの鍵で作った検査値を SMB2 ヘッダーの Signature に入れ、改ざんやなりすましを見つける機能。SMB 3.1.1 では AES-128-GMAC か AES-128-CMAC を使う。",
                  s: [SMBSEC],
                  r: "暗号化した共有では、暗号化の方式（AES-GCM）が改ざんの検出も兼ねるので、署名の設定にかかわらず守られる。",
                  rel: ["fs-enc"],
                },
              ],
            },
            {
              id: "pc-smbseq", l: "SMB のやり取り", t: false, ly: "L7",
              d: "SMB2 のコマンドの流れ。NEGOTIATE → SESSION_SETUP → TREE_CONNECT → CREATE → READ／WRITE → CLOSE の順に進む。",
              s: [SMB2],
              r: "版の交渉、認証、共有への接続、ファイルを開く、読む、の順に進む。",
              c: [
                { id: "pc-negotiate", l: "NEGOTIATE", t: false, ly: "L7", v: "コマンド 0x0000", d: "SMB2 の最初のコマンド。使える版（方言）や機能を伝え合って決める。", s: [SMB2], r: "SMB 3.1.1 と暗号化の方式（AES-128-GCM）を決める。" },
                { id: "pc-sessetup", l: "SESSION_SETUP", t: false, ly: "L7", v: "コマンド 0x0001", d: "SMB2 で利用者を認証してセッションを作るコマンド。Windows のドメインでは中に Kerberos のチケットを入れる（SPNEGO で包む）。", s: [SMB2, RFC(4178, "SPNEGO")], r: "サービスチケットを渡して認証を受ける。パスワードは聞かれない。", rel: ["pc-st"] },
                { id: "pc-treeconn", l: "TREE_CONNECT", t: false, ly: "L7", v: "コマンド 0x0003", d: "SMB2 で共有フォルダーにつなぐコマンド。返された TreeId を以後のコマンドに付ける。", s: [SMB2], r: "共有 keiri につなぐ。ここで共有のアクセス許可を確かめられる。", rel: ["fs-shareperm"] },
                { id: "pc-create", l: "CREATE", t: false, ly: "L7", v: "コマンド 0x0005", d: "SMB2 でファイルやフォルダーを開く（なければ作る）コマンド。どんな操作をしたいか（読み・書きなど）を一緒に伝える。", s: [SMB2], r: "「予算.xlsx を読み書きで開きたい」と伝える。サーバーは NTFS のアクセス権を確かめる。", rel: ["fs-acl"] },
                { id: "pc-read", l: "READ", t: false, ly: "L7", v: "コマンド 0x0008", d: "SMB2 で開いたファイルの中身を読むコマンド。位置と長さを指定する。", s: [SMB2], r: "ファイルの中身を受け取る。暗号化された SMB の中を流れる。", rel: ["fs-enc"] },
              ],
            },
            { id: "pc-smbhdr", l: "SMB2 ヘッダー", t: false, ly: "L7", d: "SMB2 のメッセージの先頭に付く64バイトの欄。コマンドの種類・メッセージ ID・セッション ID・署名などが入る。", s: [SMB2], r: "下の図で、どの欄にコマンドやセッションの番号が入るかを確かめる。", c: [{ id: "hdr-smb2", hdr: "smb2" }] },
          ],
        },
        {
          id: "pc-tcp", l: "TCP", ly: "L4",
          r: "SMB は TCP の上で行う。ファイルサーバーの 445 番と接続を作る。",
          c: [
            { id: "pc-3way", l: "3ウェイハンドシェイク", ly: "L4", r: "SYN → SYN/ACK → ACK で接続ができる。ここから先は1本の接続の上で SMB が何度も行き来する。" },
            { id: "pc-tcphdr", l: "TCPヘッダー", t: false, ly: "L4", d: "TCP セグメントの先頭に付く、ポート番号・シーケンス番号・フラグなどの欄。", s: [RFC(9293, "TCP")], r: "宛先ポートに 445 が入る。", c: [{ id: "hdr-tcp", hdr: "tcp" }] },
            { id: "pc-ip4hdr", l: "IPv4 ヘッダー", t: false, ly: "L3", ip: 4, d: "IPv4 パケットの先頭に付く、送信元・宛先の IP アドレスや TTL などの欄。", s: [RFC(791, "IPv4")], r: "送信元 10.1.10.21、宛先 10.1.100.20。VLAN をまたぐと TTL が1減る。", c: [{ id: "hdr-ip4", hdr: "ip4" }] },
          ],
        },
        { id: "pc-frame", l: "Ethernet II フレーム", ly: "L2", r: "PC が出すフレームにはタグが付かない。どの VLAN かはスイッチのポートで決まる。", c: [{ id: "hdr-eth", hdr: "eth" }] },
      ],
    },
    {
      id: "accsw", l: "L2スイッチ", full: "アクセススイッチ（L2 スイッチ）", zone: "floor", col: 1, row: 1, icon: "network", t: "L2 スイッチ",
      r: "執務室の PC をつなぐスイッチ。ポートごとに VLAN を決め、上のコアへはトランクで束ねて送る。",
      c: [
        {
          id: "acc-vlan", l: "VLAN", ly: "L2", v: "VLAN 10（経理・総務）／20（営業）／30（来客）",
          r: "1台のスイッチを部署ごとの論理的な LAN に分ける。VLAN が違えば同じスイッチでもフレームは直接届かない。",
          c: [
            { id: "acc-bdomain", l: "ブロードキャストドメイン", ly: "L2", r: "VLAN ごとに分かれる。DHCPDISCOVER や ARP は VLAN 10 の中にしか広がらない。" },
            { id: "acc-portvlan", l: "ポートVLAN", ly: "L2", r: "どのポートをどの VLAN にするかを、スイッチの設定で決めておく方式。この事務所はこれ。" },
            { id: "acc-normal", l: "標準範囲VLAN", ly: "L2", v: "10・20・30・100・999", r: "この事務所の VLAN はどれも 2〜1001 の標準範囲。VID は12ビットで 1〜4094 まで使え、1006 以上は拡張範囲。" },
          ],
        },
        {
          id: "acc-access", l: "アクセスポート", ly: "L2", v: "ポート1 = VLAN 10",
          r: "PC をつなぐポート。VLAN を1つだけ持ち、タグのないフレームを受け取って VLAN 10 のものとして扱う。",
          c: [
            { id: "acc-pvid", l: "PVID", ly: "L2", v: "10", r: "タグのないフレームをどの VLAN に入れるかの番号。" },
            { id: "acc-portfast", l: "PortFast", ly: "L2", r: "PC だけをつなぐポートは STP の待ち時間を飛ばし、すぐ転送を始める（RSTP ではエッジポート）。", c: [
              { id: "acc-edge", l: "エッジポート", ly: "L2", r: "PC の抜き差しでリンクが上下しても、トポロジーの変化として扱わないので、MAC アドレステーブルを消さずに済む。" },
            ] },
            { id: "acc-bpduguard", l: "BPDUガード", ly: "L2", r: "PC のポートに誰かがスイッチをつないで BPDU が来たら、ポートを止めてループを防ぐ。" },
            {
              id: "acc-portsec", l: "ポートセキュリティ", ly: "L2", v: "最大 MAC 数 1・違反時 shutdown",
              r: "ポート1につないでよいのは、この PC の MAC 00:00:5E:00:53:21 だけにする。私物の機器を差し替えるとポートが止まる。",
              c: [
                { id: "acc-sticky", l: "スティッキー学習", ly: "L2", r: "最初につないだ PC の MAC を自動で覚え、設定に書き込む。1台ずつ手で MAC を打たなくてよい。" },
                { id: "acc-errdis", l: "err-disabled", ly: "L2", r: "違反や BPDU ガードで止められたポートの状態。管理者が原因を取り除いて戻すまで通信できない。" },
              ],
            },
          ],
        },
        {
          id: "acc-trunk", l: "トランクポート", ly: "L2", v: "許可 VLAN 10,20,30,100",
          r: "コアの L3 スイッチへつなぐポート。1本の線で複数の VLAN のフレームを、タグで見分けて運ぶ。",
          rel: ["c1-svi"],
          c: [
            {
              id: "acc-dot1q", l: "IEEE 802.1Q", ly: "L2",
              r: "トランクで使うタグの決まり。送信元 MAC アドレスとタイプの間に4バイトのタグを差し込む。",
              c: [
                { id: "acc-tag", l: "VLANタグ", ly: "L2", v: "TPID 0x8100・VID 10", r: "PC のフレームをトランクへ出すときに付け、PC 側へ出すときに外す。図で欄を確かめる。", c: [{ id: "hdr-dot1q", hdr: "dot1q" }] },
                { id: "acc-native", l: "ネイティブVLAN", ly: "L2", v: "VLAN 999（使わない番号）", r: "トランクでタグを付けずに流す VLAN。両端でそろえる。VLAN ホッピング対策で、使わない番号にしておく。" },
                { id: "acc-allowed", l: "許可VLANリスト", ly: "L2", r: "トランクで運ぶ VLAN を必要なものだけに絞る。" },
                { id: "acc-babygiant", l: "ベビージャイアント", ly: "L2", v: "最大 1522 バイト", r: "タグの4バイトの分、フレームが1518バイトより大きくなる。トランクの機器はこれを受け取れる必要がある。" },
              ],
            },
            { id: "acc-hopping", l: "VLANホッピング", tc: ["ccna"], ly: "L2", r: "来客用 VLAN 30 の端末が、二重タグや DTP でサーバー室の VLAN 100 へ入り込む攻撃。ネイティブ VLAN を 999 にし、DTP を止めて防ぐ。", rel: ["acc-native", "acc-dtp"] },
            { id: "acc-dtp", l: "DTP", tc: ["ccna"], ly: "L2", v: "トランクは nonegotiate、PC 側は access 固定", r: "トランクにするかを自動で交渉する Cisco の仕組み。勝手にトランクを作られないよう、全ポートで交渉を止める。" },
          ],
        },
        {
          id: "acc-lag", l: "リンクアグリゲーション", ly: "L2", v: "2本 × 1Gbps",
          r: "コア1台目への線を2本たばね、1本の論理リンクとして使う。帯域が増え、1本切れても通信は続く。",
          c: [
            {
              id: "acc-lacp", l: "LACP", ly: "L2",
              r: "両端のスイッチが LACPDU をやり取りして、どの線を束に入れるかを自動で決める（IEEE 802.1AX）。",
              c: [{ id: "acc-lacpdu", l: "LACPDU", ly: "L2", r: "定期的に送り合う制御フレーム。届かなくなった線は束から外す。" }],
            },
            { id: "acc-po", l: "ポートチャネル", ly: "L2", v: "Po1（トランク）", r: "2本の物理ポートを束ねた論理インタフェース。トランクや許可 VLAN の設定はここに入れ、STP も1本のポートとして扱う。" },
            { id: "acc-hash", l: "負荷分散", tc: ["ccna"], ly: "L2", v: "送信元と宛先の IP の組み合わせ", r: "フレームのアドレスからハッシュで線を選ぶ。同じ PC とサーバーの通信は同じ線を通るので、順番が入れ替わらない。" },
          ],
        },
        {
          id: "acc-stp", l: "STP", full: "RSTP（スパニングツリー）", ly: "L2",
          r: "コア2台と三角形につないでいるのでループができる。STP で1か所を止め、木の形にする。",
          c: [
            { id: "acc-bpdu", l: "BPDU", ly: "L2", r: "スイッチどうしが送り合う STP の制御フレーム。ブリッジ ID やパスコストを伝える。" },
            { id: "acc-rootport", l: "ルートポート", ly: "L2", v: "コア1台目への束（ポートチャネル）", r: "ルートブリッジに一番近いポート。ふだんはここだけで上へ送る。" },
            { id: "acc-cost", l: "パスコスト", ly: "L2", v: "束 2Gbps：10000／1Gbps：20000（長い方式）", r: "ルートブリッジまでのコストの合計を比べる。束のほうがコア2台目経由より小さいので、束がルートポートになる。" },
            { id: "acc-desig", l: "指定ポート", ly: "L2", r: "線ごとにルートブリッジに近い側のポート。アクセススイッチとコア2台目の線では、コア2台目側が指定ポートになり、こちらは代替ポートになる。" },
            { id: "acc-alt", l: "代替ポート", ly: "L2", v: "コア2台目への線", r: "ふだんは止めておく予備のポート（RSTP の alternate）。ルートポートが切れるとすぐ転送を始める。" },
            { id: "acc-storm", l: "ブロードキャストストーム", ly: "L2", r: "STP がないと、ブロードキャストがループを回り続けて LAN が止まる。これを防ぐのが STP の目的。" },
          ],
        },
        {
          id: "acc-mactable", l: "MACアドレステーブル", ly: "L2",
          r: "VLAN ごとに、どの MAC アドレスがどのポートの先にいるかを覚える。",
          c: [{ id: "acc-flood", l: "フラッディング", ly: "L2", r: "ブロードキャストは同じ VLAN の全ポートとトランクに出す。VLAN 20 や 30 のポートには出さない。" }],
        },
        {
          id: "acc-snoop", l: "DHCP スヌーピング", ly: "L2", v: "VLAN 10・20・30 で有効",
          r: "誰かが私物のルーターをつないで偽の DHCP サーバーになっても、その応答を捨てる。PC は本物の DC からだけ設定をもらう。",
          c: [
            { id: "acc-trust", l: "信頼ポート", ly: "L2", v: "コアへの束 Po1", r: "本物の DHCP サーバー（リレーするコア）のほうを向くポートだけを信頼にする。PC のポートから来た OFFER や ACK は捨てる。" },
            { id: "acc-binding", l: "バインディングテーブル", ly: "L2", v: "00:00:5E:00:53:21・10.1.10.21・VLAN 10・ポート1", r: "ACK を見て、どのポートの誰にどのアドレスが配られたかを記録する。DAI がこれを使う。" },
          ],
        },
        {
          id: "acc-dai", l: "DAI", full: "DAI（ダイナミック ARP インスペクション）", ly: "L2",
          r: "PC のポートから来た ARP を、バインディングテーブルと照らし合わせる。合わない IP と MAC の組の ARP は捨てる。",
          rel: ["acc-binding"],
          c: [
            { id: "acc-arpspoof", l: "ARPスプーフィング", t: "ARP スプーフィング", ly: "L2", r: "悪意の端末が「10.1.10.1 は自分の MAC」とうそを言い、ゲートウェイになりすまして通信を盗み見る攻撃。DAI はこのうその ARP を捨てる。", rel: ["pc-arpcache"] },
          ],
        },
      ],
    },

    /* ---------------- ネットワーク室 ---------------- */
    {
      id: "core1", l: "L3スイッチ1", full: "コアスイッチ1台目（L3 スイッチ）", zone: "core", col: 0, row: 1, icon: "router", t: "L3スイッチ",
      r: "VLAN の間をつなぐ社内の中心。ふだんの VRRP マスターで、STP のルートブリッジ。",
      c: [
        {
          id: "c1-svi", l: "SVI", ly: "L3", v: "VLAN 10：10.1.10.2／VLAN 100：10.1.100.2",
          r: "VLAN ごとに作る仮想のインタフェース。ここに IP アドレスを付けると、その VLAN のゲートウェイになれる。",
          c: [
            { id: "c1-ivr", l: "VLAN間ルーティング", ly: "L3", r: "VLAN 10 の PC から VLAN 100 のサーバーへのパケットを、スイッチの中でルーティングする。外のルーターまで行かない。" },
            { id: "c1-connected", l: "直結ルート", ly: "L3", v: "10.1.10.0/24・10.1.100.0/24", r: "SVI を作るとルーティングテーブルに自動で入る。設定なしで VLAN どうしが届く。" },
          ],
        },
        {
          id: "c1-vrrp", l: "VRRP", ly: "L3", v: "VRID 10・優先度 110",
          r: "2台の L3 スイッチで1つのゲートウェイを演じる。優先度の高いこちらがマスターとして応答する。",
          rel: ["c2-backup"],
          c: [
            {
              id: "c1-vip", l: "仮想IPアドレス", t: false, ly: "L3", v4: "10.1.10.1", v6: "fe80::1",
              d: "VRRP のグループで共有する IP アドレス。端末はこれをデフォルトゲートウェイにし、どの機器が実際に応答しているかを気にしない。",
              s: [RFC(5798, "VRRP v3")],
              r: "PC のデフォルトゲートウェイ。マスターが持つ。",
            },
            { id: "c1-adv", l: "VRRP の広告", ly: "L3", v: "1秒ごと・宛先 224.0.0.18（IPv6 は ff02::12）", r: "マスターだけが送り続ける。2台目はこれが約3秒届かないと、1台目が止まったと判断する。", rel: ["c2-backup"] },
            { id: "c1-vmac", l: "仮想 MAC アドレス", ly: "L2", v4: "00:00:5E:00:01:0A", v6: "00:00:5E:00:02:0A", r: "ARP の答えに使う MAC。マスターが替わっても同じ値なので、PC の ARP キャッシュを直さなくてよい。" },
            { id: "c1-preempt", l: "プリエンプト", ly: "L3", r: "1台目が直って戻ってきたら、優先度の高い1台目がマスターに戻る。" },
          ],
        },
        { id: "c1-relay", l: "リレーエージェント", ly: "L7", ip: 4, v: "転送先 10.1.100.10", r: "VLAN 10 の DHCPDISCOVER を受けて、別の VLAN の DHCP サーバーへユニキャストで中継する。送り元 VLAN のアドレス 10.1.10.2 を付けるので、サーバーはどの範囲から配るかが分かる。", rel: ["dc-scope"], c: [
          { id: "c1-giaddr", l: "giaddr", ly: "L7", ip: 4, v: "10.1.10.2", r: "DHCP のメッセージに書き込む、VLAN 10 の SVI のアドレス。DC はこれを見て VLAN 10 のスコープを選び、返事をここへ送る。" },
        ] },
        { id: "c1-ra", l: "RA", ly: "L3", ip: 6, v: "2001:db8:a:10::/64", r: "VLAN 10 にプレフィックスと DNS サーバーを知らせる。", rel: ["pc-slaac"] },
        {
          id: "c1-root", l: "ルートブリッジ", ly: "L2",
          r: "STP の木の根。どのポートを止めるかは、ここからの近さで決まる。",
          c: [
            { id: "c1-prio", l: "ブリッジプライオリティ", ly: "L2", v: "4096", r: "小さいほどルートブリッジになりやすい。既定の 32768 より小さくして、1台目が確実に根になるようにする。" },
            { id: "c1-bid", l: "ブリッジID", ly: "L2", r: "プライオリティと MAC アドレスを並べた値。一番小さいスイッチがルートブリッジになる。" },
          ],
        },
        {
          id: "c1-acl", l: "ACL", tc: ["ccna"], ly: "L3", v: "VLAN 30 → 10.1.100.0/24 を拒否",
          r: "来客用 VLAN からサーバー室への通信を、VLAN 30 の SVI で止める。",
          c: [{ id: "c1-deny", l: "暗黙の deny", ly: "L3", r: "ACL のどの行にも当たらないパケットは最後に捨てられる。許可したい通信は明示して書く。" }],
        },
      ],
    },
    {
      id: "core2", l: "L3スイッチ2", full: "コアスイッチ2台目（予備）", zone: "core", col: 0, row: 0, icon: "router", t: false,
      d: "1台目と同じ設定を持つ予備の L3 スイッチ。ふだんは VRRP のバックアップで、1台目が止まると代わりにゲートウェイになる。",
      s: [RFC(5798, "VRRP v3")],
      r: "1台目が壊れたときの予備。ふだんはパケットをほとんど運ばない。",
      c: [
        {
          id: "c2-backup", l: "VRRP のバックアップ", t: false, ly: "L3", v: "優先度 100",
          d: "VRRP でマスターの広告を聞いて待っている機器。広告が一定時間届かないと、自分がマスターになって仮想 IP アドレスに応答する。",
          s: [RFC(5798, "VRRP v3")],
          r: "1台目の広告が途切れたら、10.1.10.1 と仮想 MAC を引き継ぐ。",
          c: [
            { id: "c2-garp", l: "Gratuitous ARP", ly: "L2", ip: 4, v: "10.1.10.1 → 00:00:5E:00:01:0A", r: "マスターになった直後に出す。アクセススイッチの MAC アドレステーブルで、仮想 MAC の行き先をコア2台目のポートに書き換えさせる（IPv6 では非要請の NA）。", rel: ["acc-mactable"] },
          ],
        },
        { id: "c2-secondary", l: "root primary と root secondary", ly: "L2", v: "プライオリティ 8192（手で設定）", r: "1台目 4096 の次に小さい値にして、1台目が止まったら次のルートブリッジになるようにする。root secondary のコマンドなら自動で 28672 になる。" },
      ],
    },

    /* ---------------- サーバー室 ---------------- */
    {
      id: "dc", l: "DC", full: "ドメインコントローラー（dc1.ad.example.jp）", zone: "srv", col: 0, row: 1, icon: "id-badge-2", t: "ドメインコントローラ",
      r: "ドメイン ad.example.jp の利用者とパスワード、グループを管理し、ログオンの認証をする。DNS と DHCP も兼ねる。",
      c: [
        {
          id: "dc-ad", l: "Active Directory", ly: "L7",
          r: "社員・PC・グループの情報をまとめて持つ。どの PC からでも同じアカウントでログオンできる。",
          c: [
            { id: "dc-dir", l: "ディレクトリサービス", ly: "L7", r: "社員や機器の情報を木の形で整理して持ち、検索できるようにする。AD はその実装の1つ。" },
            { id: "dc-ldap", l: "LDAP", ly: "L7", v: "TCP／UDP 389", r: "ディレクトリを読むプロトコル。PC の DC 探索（LDAP ping）や、利用者・グループの情報の検索に使う。" },
            {
              id: "dc-group", l: "セキュリティグループ", t: false, ly: "L7", v: "経理部",
              d: "AD で、アクセス権をまとめて与えるための利用者の集まり。ファイルのアクセス権は人ではなくグループに付けるのが基本。",
              s: [PERM],
              r: "sato さんは「経理部」グループに入っている。共有 keiri の権限はこのグループに付ける。",
              rel: ["fs-ace"],
            },
            {
              id: "dc-sid", l: "SID", full: "SID（セキュリティ識別子）", t: false, ly: "L7", v: "S-1-5-21-…-1105",
              d: "Windows で利用者やグループを一意に表す番号。ドメインの SID と、アカウントごとの RID をつないで作り、使い回さない。",
              s: [SIDS],
              r: "PAC やアクセストークン、ACE の中では、名前ではなくこの番号で sato さんや経理部を表す。",
              rel: ["fs-token", "fs-ace"],
            },
          ],
        },
        {
          id: "dc-kdc", l: "KDC", full: "KDC（鍵配布センター）", t: false, ly: "L7", v: "UDP／TCP 88",
          d: "Kerberos でチケットを発行するサーバー。認証サービス（AS）とチケット発行サービス（TGS）からなり、すべての利用者とサーバーの鍵を持つ。",
          s: [RFC(4120, "Kerberos V5")],
          r: "AD では DC が KDC を兼ねる。PC にはチケットを渡すだけで、ファイルサーバーとの間には入らない。",
          c: [
            { id: "dc-as", l: "認証サービス（AS）", t: false, ly: "L7", d: "KDC のうち、利用者を確かめて TGT を発行する部分。", s: [RFC(4120, "Kerberos V5")], r: "事前認証の時刻を復号できたら、sato さんに TGT を渡す。" },
            {
              id: "dc-krbtgt", l: "krbtgt アカウント", t: false, ly: "L7", v: "RID 502",
              d: "AD のドメインに必ずある、KDC のサービスが使うアカウント。TGT はこのアカウントの鍵で暗号化されるので、KDC だけが TGT を読める。",
              s: [SIDS, RFC(4120, "Kerberos V5")],
              r: "sato さんの TGT を暗号化する鍵。PC は TGT の中身を読めず、TGS-REQ でそのまま DC に見せる。",
              rel: ["pc-tgt"],
            },
            { id: "dc-tgs", l: "チケット発行サービス（TGS）", t: false, ly: "L7", d: "KDC のうち、TGT を確かめてサービスごとのチケットを発行する部分。", s: [RFC(4120, "Kerberos V5")], r: "TGT を見て、fs1 の鍵で暗号化したサービスチケットを作る。" },
            {
              id: "dc-pac", l: "PAC", t: false, ly: "L7",
              d: "Privilege Attribute Certificate。Windows の KDC がチケットに入れる、利用者の SID と所属グループの一覧。",
              s: [{ label: "Microsoft「[MS-PAC] Privilege Attribute Certificate Data Structure」", href: "https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-pac/166d8064-c863-41e1-9c23-edaaa5f36962" }],
              r: "サービスチケットに「経理部の一員」という情報が入るので、ファイルサーバーは DC に聞かずに権限を判断できる。",
              rel: ["fs-token"],
            },
          ],
        },
        {
          id: "dc-dns", l: "DNS サーバー", ly: "L7", v4: "10.1.100.10", v6: "2001:db8:a:100::10",
          r: "社内のドメイン ad.example.jp の名前を答える。DC は自分の SRV レコードを自動で登録する。",
          c: [
            { id: "dc-srvrec", l: "SRV レコード", t: false, ly: "L7", v: "_ldap._tcp.ad.example.jp", d: "サービスを提供するサーバーの名前・ポート番号・優先度を引く DNS のレコード。", s: [RFC(2782, "DNS SRV レコード")], r: "DC が自分を「このドメインの LDAP サーバー」として登録しておく。" },
            { id: "dc-arec", l: "Aレコード", ly: "L7", ip: 4, v: "fs1.ad.example.jp → 10.1.100.20", r: "ファイルサーバーの名前から IPv4 アドレスを答える。" },
            { id: "dc-aaaa", l: "AAAAレコード", ly: "L7", ip: 6, v: "fs1.ad.example.jp → 2001:db8:a:100::20", r: "ファイルサーバーの名前から IPv6 アドレスを答える。" },
          ],
        },
        {
          id: "dc-dhcp", l: "DHCP サーバー", ly: "L7", ip: 4,
          r: "中継されてきた DHCP の要求に答え、PC に設定を配る。",
          c: [
            {
              id: "dc-scope", l: "スコープ", t: false, ly: "L7", v: "10.1.10.20〜10.1.10.199",
              d: "DHCP サーバーが1つのサブネットに配るアドレスの範囲と、一緒に配るゲートウェイ・DNS サーバーなどの設定のまとまり。",
              s: [RFC(2131, "DHCP")],
              r: "中継の印（giaddr 10.1.10.2）から VLAN 10 のスコープを選ぶ。",
            },
          ],
        },
        { id: "dc-ntp", l: "NTP", ly: "L7", v: "UDP 123", r: "ドメインの PC は DC に時刻を合わせる（Windows では W32Time）。DC は外の正しい時刻に合わせておく。" },
      ],
    },
    {
      id: "fs", l: "ファイルサーバー", full: "ファイルサーバー（fs1.ad.example.jp）", zone: "srv", col: 1, row: 1, icon: "folders", t: false,
      d: "ネットワーク越しにフォルダーやファイルを共有させるサーバー。Windows では SMB で共有し、NTFS のアクセス権で守る。",
      s: [SMB2],
      r: "共有 keiri に経理部のファイルを置く。誰が開けるかはアクセス権で決める。",
      c: [
        { id: "fs-smb", l: "SMB", full: "SMB サーバー", ly: "L7", v: "TCP 445", r: "PC の SMB クライアントの要求に答え、ファイルを読み書きさせる。", rel: ["pc-smb"] },
        {
          id: "fs-token", l: "アクセストークン", t: false, ly: "L7", v: "sato・経理部・Domain Users",
          d: "Windows で、ログオンした利用者を表す情報。利用者の SID と所属グループの SID が入り、アクセス権を判断するときに使う。",
          s: [{ label: "Microsoft Learn「Access Tokens」", href: "https://learn.microsoft.com/en-us/windows/win32/secauthz/access-tokens" }],
          r: "SESSION_SETUP で受け取ったサービスチケットを自分の鍵で復号し、PAC のグループ情報からこれを作る。",
          rel: ["dc-pac"],
        },
        {
          id: "fs-share", l: "共有フォルダー", t: false, ly: "L7", v: "keiri → D:\\share\\keiri",
          d: "ネットワーク越しに使えるように公開したフォルダー。共有名でつなぐ。",
          s: [PERM],
          r: "TREE_CONNECT で PC がつなぐ先。",
          c: [
            {
              id: "fs-shareperm", l: "共有のアクセス許可", t: false, ly: "L7", v: "経理部：変更",
              d: "共有フォルダーに付ける権限。ネットワーク越しのときだけ効き、NTFS のアクセス権と両方かかるときは厳しいほうになる。",
              s: [PERM],
              r: "経理部グループに「変更」を許す。ほかの部署はここで入れない。",
            },
          ],
        },
        {
          id: "fs-ntfs", l: "NTFS", ly: "L7",
          r: "ファイルサーバーのディスクの形式。ファイルやフォルダーごとにアクセス権を持てる。",
          c: [
            { id: "fs-acl", l: "ACL", tc: ["ap"], ly: "L7", r: "フォルダー keiri に付いている権限の一覧。CREATE のたびにアクセストークンと照らし合わせる。", c: [
              { id: "fs-ace", l: "ACE", t: false, ly: "L7", v: "許可：経理部 → 読み取り・書き込み", d: "ACL の1行。誰（SID）に何（読み取り・書き込みなど）を許すか、または拒否するかを書く。", s: [{ label: "Microsoft Learn「Access Control Lists」", href: "https://learn.microsoft.com/en-us/windows/win32/secauthz/access-control-lists" }], r: "トークンの「経理部」がこの行に当たるので、読み書きできる。" },
            ] },
            { id: "fs-perm", l: "ファイルアクセス権", ly: "L7", r: "実際に使える権限は、共有のアクセス許可と NTFS のアクセス権の厳しいほう。" },
            { id: "fs-dac", l: "任意アクセス制御", ly: "L7", r: "フォルダーの所有者や管理者が権限を決める方式。NTFS のアクセス権はこれ。" },
            { id: "fs-least", l: "最小権限の原則", ly: "L7", r: "経理部以外には権限を与えず、経理部にも削除や権限変更は与えない。" },
          ],
        },
        {
          id: "fs-enc", l: "SMB の暗号化", t: false, ly: "L7", v: "AES-128-GCM",
          d: "SMB 3.0 以降で、SMB のデータを端から端まで暗号化する機能。SMB 3.1.1 の既定は AES-128-GCM。",
          s: [SMBSEC],
          r: "共有 keiri は暗号化を必須にしてある。社内 LAN でも盗み見を防ぐ。",
          c: [{ id: "fs-aes", l: "AES", ly: "L7", r: "鍵は SESSION_SETUP の認証から作る。共通鍵暗号なので速い。" }],
        },
        { id: "fs-raid", l: "RAID5", ly: "L2", r: "ディスクを1台失ってもデータが残るように、パリティを分散して書く。ただし消したファイルは戻らないので、バックアップは別に取る。" },
      ],
    },
  ],

  links: [
    ["pc", "accsw"], ["accsw", "core1"], ["accsw", "core2"], ["core1", "core2"],
    ["core1", "dc"], ["core1", "fs"], ["core2", "dc"], ["core2", "fs"],
  ],

  /* 手順の再生。path は封筒が動く機器の順、on は光らせる語、ip で片方だけの手順を表す */
  steps: [
    { t: "朝、スイッチどうしが BPDU を送り合い、プライオリティの一番小さいコア1台目がルートブリッジになる。アクセススイッチのコア2台目への線は代替ポートとして止める。", path: ["core1", "accsw", "core2"], on: ["c1-root", "c1-prio", "c1-bid", "acc-stp", "acc-bpdu", "acc-cost", "acc-rootport", "acc-desig", "acc-alt", "c2-secondary"] },
    { t: "アクセススイッチとコア1台目の2本の線は、LACPDU を送り合って1本の束（ポートチャネル Po1）になる。トランクの設定は Po1 に入れ、DTP の交渉は止めておく。", path: ["accsw", "core1"], on: ["acc-lag", "acc-lacp", "acc-lacpdu", "acc-po", "acc-dtp"] },
    { t: "PC を執務室のポート1につなぐ。アクセスポートで VLAN 10 に入り、PortFast（エッジポート）なのですぐ転送が始まる。ポートセキュリティがこの PC の MAC を覚える。", path: ["pc", "accsw"], on: ["acc-access", "acc-pvid", "acc-portfast", "acc-edge", "acc-vlan", "acc-portvlan", "acc-normal", "acc-portsec", "acc-sticky"] },
    { ip: 4, t: "PC が DHCPDISCOVER をブロードキャストで送る。スイッチは VLAN 10 のポートとトランクにだけ流し、トランクでは VID 10 のタグを付ける。", path: ["pc", "accsw", "core1"], pk: [
      { seg: ["pc", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "128", sport: "68", dport: "67", VLAN: "なし（アクセスポート）" },
      { seg: ["accsw", "core1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", ttl: "128", sport: "68", dport: "67", VLAN: "10（タグ付き）", note: "トランクに出すときに VID 10 のタグを差し込む。MAC も IP も変わらない。" },
    ], on: ["pc-dhcp", "pc-discover", "acc-flood", "acc-bdomain", "acc-trunk", "acc-dot1q", "acc-tag"] },
    { ip: 4, t: "コア1台目のリレーエージェントが、受け取った DISCOVER をサーバー VLAN の DHCP サーバー（DC）へユニキャストで中継する。", path: ["core1", "dc"], pk: [
      { seg: ["pc", "core1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", sip: "0.0.0.0", dip: "255.255.255.255", sport: "68", dport: "67", VLAN: "10（タグ付き）", giaddr: "0.0.0.0" },
      { seg: ["core1", "dc"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:01", sip: "10.1.10.2", dip: "10.1.100.10", sport: "67", dport: "67", VLAN: "なし（VLAN 100 のポート）", giaddr: "10.1.10.2", note: "リレーエージェントがブロードキャストを受け止め、自分のアドレスから DHCP サーバー宛てのユニキャストで送り直す。giaddr に VLAN 10 側のアドレスを入れるので、サーバーはどのスコープから貸すか分かる。" },
    ], on: ["c1-relay", "c1-giaddr", "dc-dhcp", "dc-scope"] },
    { ip: 4, t: "DC が VLAN 10 のスコープから 10.1.10.21 を選び、giaddr のコア1台目経由で OFFER を返す。アクセススイッチは信頼ポート（コアへの束）から来た応答だけを通す。", path: ["dc", "core1", "accsw", "pc"], on: ["pc-offer", "c1-giaddr", "dc-scope", "acc-snoop", "acc-trust", "acc-tag"] },
    { ip: 4, t: "REQUEST・ACK のあと、IP アドレス・サブネットマスク・ゲートウェイ 10.1.10.1・DNS サーバー 10.1.100.10 とリース期間が決まる。アクセススイッチは ACK を見てバインディングテーブルに記録する。", path: ["pc", "accsw", "core1", "dc", "core1", "accsw", "pc"], on: ["pc-request", "pc-ack", "pc-lease", "pc-ipconf", "pc-addr", "pc-mask", "pc-gw", "pc-dnsaddr", "acc-binding"] },
    { ip: 6, t: "コア1台目が VLAN 10 に RA を出す。PC はプレフィックス 2001:db8:a:10::/64 から自分のアドレスを作り、RDNSS で DNS サーバーを知る。", path: ["core1", "accsw", "pc"], on: ["c1-ra", "pc-slaac", "pc-rdnss", "pc-addr", "pc-gw", "pc-dnsaddr"] },
    { ip: 4, t: "DNS サーバーは別の VLAN にいるので、ゲートウェイ 10.1.10.1 の MAC を ARP で尋ねる。VRRP のマスター（コア1台目）が仮想 MAC 00:00:5E:00:01:0A で答える。", path: ["pc", "accsw", "core1", "accsw", "pc"], pk: [
      { seg: ["pc", "accsw"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", ARP: "要求：10.1.10.1 の MAC は？（送り主 10.1.10.21）", VLAN: "なし（アクセスポート）" },
      { seg: ["accsw", "core1"], dmac: "FF:FF:FF:FF:FF:FF", smac: "00:00:5E:00:53:21", ARP: "要求：10.1.10.1 の MAC は？（送り主 10.1.10.21）", VLAN: "10（タグ付き）" },
      { seg: ["core1", "accsw"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:01:0A", ARP: "応答：10.1.10.1 は 00:00:5E:00:01:0A", VLAN: "10（タグ付き）", note: "VRRP のマスターは、自分の機器の MAC ではなく仮想 MAC で答える。" },
      { seg: ["accsw", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:01:0A", ARP: "応答：10.1.10.1 は 00:00:5E:00:01:0A", VLAN: "なし（アクセスポート）", note: "アクセスポートから出すときにタグを外す。" },
    ], on: ["pc-arp", "pc-arpreq", "pc-arpcache", "pc-mask", "c1-vrrp", "c1-vip", "c1-vmac"] },
    { ip: 4, t: "同じ VLAN の悪意の端末が「10.1.10.1 は自分」とうその ARP 応答を出しても、DAI がバインディングテーブルと合わないので捨てる。PC の ARP キャッシュは書き換わらない。", path: ["accsw"], on: ["acc-dai", "acc-arpspoof", "acc-binding", "pc-arpcache"] },
    { ip: 6, t: "ゲートウェイ fe80::1 の MAC を近隣要請（NS）で尋ね、VRRP マスターのコア1台目が近隣広告（NA）で答える。", path: ["pc", "accsw", "core1", "accsw", "pc"], on: ["pc-ndp", "pc-ns", "pc-na", "c1-vrrp", "c1-vip", "c1-vmac"] },
    { t: "DC を探すため、SRV レコード _ldap._tcp.ad.example.jp を DNS に問い合わせる。コア1台目が SVI で VLAN 10 から VLAN 100 へルーティングして DC に届ける。", path: ["pc", "accsw", "core1", "dc"], pk: [
      { seg: ["pc", "accsw"], dmac: ["00:00:5E:00:01:0A", "00:00:5E:00:02:0A"], smac: "00:00:5E:00:53:21", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.10", "2001:db8:a:100::10"], ttl: "128", sport: "50001", dport: "53", VLAN: "なし（アクセスポート）" },
      { seg: ["accsw", "core1"], dmac: ["00:00:5E:00:01:0A", "00:00:5E:00:02:0A"], smac: "00:00:5E:00:53:21", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.10", "2001:db8:a:100::10"], ttl: "128", sport: "50001", dport: "53", VLAN: "10（タグ付き）", note: "宛先 MAC はゲートウェイの仮想 MAC。スイッチはタグを付けるだけで、ほかは変えない。" },
      { seg: ["core1", "dc"], dmac: "00:00:5E:00:53:10", smac: "00:00:5E:00:53:01", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.10", "2001:db8:a:100::10"], ttl: "127", sport: "50001", dport: "53", VLAN: "なし（VLAN 100 のポート）", note: "コア1台目が VLAN 10 から VLAN 100 へルーティングする。MAC を付け替え、TTL（ホップリミット）を1減らす。" },
    ], on: ["pc-locator", "pc-srv", "c1-svi", "c1-ivr", "c1-connected", "dc-dns", "dc-srvrec"] },
    { t: "答えは dc1.ad.example.jp。PC は LDAP の UDP 検索（LDAP ping）を送り、DC が動いていることを確かめて覚える。", path: ["dc", "core1", "accsw", "pc", "accsw", "core1", "dc"], on: ["pc-cldap", "dc-ldap", "dc-ad", "dc-dir"] },
    { t: "PC の時計を DC に合わせる。Kerberos は時刻のずれが既定で5分を超えると認証できない。", path: ["pc", "accsw", "core1", "dc", "core1", "accsw", "pc"], on: ["pc-ntp", "dc-ntp", "pc-replay"] },
    { t: "社員がユーザー名とパスワードを入れる。PC はパスワードから作った鍵で現在時刻を暗号化し、AS-REQ として DC の 88 番へ送る（事前認証）。", path: ["pc", "accsw", "core1", "dc"], on: ["pc-logon", "pc-kerb", "pc-asreq", "pc-preauth", "pc-kport", "dc-kdc", "dc-as"] },
    { t: "DC の認証サービスが時刻を復号できたので本人と判断し、krbtgt の鍵で暗号化した TGT と、その TGT 用のセッション鍵を返す。ログオンが終わり、以後はパスワードを入れ直さなくてよい。", path: ["dc", "core1", "accsw", "pc"], on: ["pc-tgt", "dc-as", "dc-krbtgt", "pc-sesskey", "dc-sid", "pc-sso"] },
    { t: "エクスプローラーで \\\\fs1.ad.example.jp\\keiri を開く。まずサーバー名を DNS に問い合わせ、A レコード 10.1.100.20（IPv6 では AAAA レコード）を得る。", path: ["pc", "accsw", "core1", "dc", "core1", "accsw", "pc"], on: ["pc-smb", "pc-unc", "dc-arec", "dc-aaaa"] },
    { t: "TGT を見せて、SPN cifs/fs1.ad.example.jp のサービスチケットを TGS-REQ で求める。DC は所属グループの SID（PAC）を入れ、fs1 の鍵で暗号化したチケットと新しいセッション鍵を返す。", path: ["pc", "accsw", "core1", "dc", "core1", "accsw", "pc"], on: ["pc-tgsreq", "pc-spn", "pc-st", "pc-sesskey", "dc-tgs", "dc-pac", "dc-group", "dc-sid"] },
    { t: "ファイルサーバーの TCP 445 番へ SYN を送る。アクセススイッチはハッシュで束の1本を選び、コア1台目がサーバー VLAN へルーティングする。", path: ["pc", "accsw", "core1", "fs"], pk: [
      { seg: ["pc", "accsw"], dmac: ["00:00:5E:00:01:0A", "00:00:5E:00:02:0A"], smac: "00:00:5E:00:53:21", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.20", "2001:db8:a:100::20"], ttl: "128", sport: "50002", dport: "445", VLAN: "なし（アクセスポート）" },
      { seg: ["accsw", "core1"], dmac: ["00:00:5E:00:01:0A", "00:00:5E:00:02:0A"], smac: "00:00:5E:00:53:21", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.20", "2001:db8:a:100::20"], ttl: "128", sport: "50002", dport: "445", VLAN: "10（タグ付き）", "束の線": "Po1 のうち1本（IP の組のハッシュで選ぶ）", note: "同じ送信元と宛先の組はいつも同じ線を通るので、順番が入れ替わらない。" },
      { seg: ["core1", "fs"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:01", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.20", "2001:db8:a:100::20"], ttl: "127", sport: "50002", dport: "445", VLAN: "なし（VLAN 100 のポート）", note: "サーバー VLAN へルーティング。MAC が付け替わり TTL が1減る。" },
    ], on: ["pc-tcp", "pc-3way", "pc-445", "pc-tcphdr", "pc-ip4hdr", "acc-hash", "c1-ivr"] },
    { t: "SMB2 の NEGOTIATE で、版を SMB 3.1.1、暗号化を AES-128-GCM に決める。", path: ["pc", "accsw", "core1", "fs", "core1", "accsw", "pc"], on: ["pc-smbseq", "pc-negotiate", "pc-dialect", "pc-preint", "pc-smbhdr", "fs-smb"] },
    { t: "SESSION_SETUP の中に AP-REQ（サービスチケットとオーセンティケーター）を入れて渡す。ファイルサーバーは自分の鍵でチケットを復号し、時刻を確かめ、DC に聞かずに sato さんと所属グループを知ってアクセストークンを作る。", path: ["pc", "accsw", "core1", "fs"], on: ["pc-sessetup", "pc-apreq", "pc-authr", "pc-st", "pc-sesskey", "fs-token", "dc-pac", "pc-sso"] },
    { t: "TREE_CONNECT で共有 keiri につなぐ。共有のアクセス許可で、経理部グループに「変更」があることを確かめる。", path: ["pc", "accsw", "core1", "fs"], on: ["pc-treeconn", "fs-share", "fs-shareperm"] },
    { t: "CREATE で 予算.xlsx を開く。NTFS の ACL の ACE とトークンのグループを照らし合わせ、共有と NTFS の厳しいほうで読み書きを許す。", path: ["pc", "accsw", "core1", "fs"], on: ["pc-create", "fs-ntfs", "fs-acl", "fs-ace", "dc-sid", "fs-perm", "fs-dac", "fs-least"] },
    { t: "READ でファイルの中身が返る。SMB の中は AES-GCM で暗号化され改ざんの検出も兼ねるので、途中のスイッチからは読めず書き換えもできない。", path: ["fs", "core1", "accsw", "pc"], pk: [
      { seg: ["fs", "core1"], dmac: "00:00:5E:00:53:01", smac: "00:00:5E:00:53:20", sip: ["10.1.100.20", "2001:db8:a:100::20"], dip: ["10.1.10.21", "2001:db8:a:10::21"], ttl: "128", sport: "445", dport: "50002", VLAN: "なし（VLAN 100 のポート）", SMB: "READ の応答（AES-128-GCM で暗号化）" },
      { seg: ["core1", "accsw"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: ["10.1.100.20", "2001:db8:a:100::20"], dip: ["10.1.10.21", "2001:db8:a:10::21"], ttl: "127", sport: "445", dport: "50002", VLAN: "10（タグ付き）", SMB: "READ の応答（AES-128-GCM で暗号化）", note: "コア1台目が VLAN 10 へルーティングし、トランクに出すので VID 10 のタグを付ける。" },
      { seg: ["accsw", "pc"], dmac: "00:00:5E:00:53:21", smac: "00:00:5E:00:53:01", sip: ["10.1.100.20", "2001:db8:a:100::20"], dip: ["10.1.10.21", "2001:db8:a:10::21"], ttl: "127", sport: "445", dport: "50002", VLAN: "なし（アクセスポート）", SMB: "READ の応答（AES-128-GCM で暗号化）", note: "途中の機器は SMB の中身を読めず、書き換えれば GCM の検査で見つかる。" },
    ], on: ["pc-read", "fs-enc", "fs-aes", "pc-sign", "fs-raid"] },
    { t: "来客用 VLAN 30 のノート PC がサーバー室へつなごうとしても、コア1台目の ACL で捨てられる。二重タグで VLAN 100 へ飛び移ろうとしても、ネイティブ VLAN が 999 なので届かない。", path: ["accsw", "core1"], on: ["c1-acl", "c1-deny", "acc-vlan", "acc-hopping", "acc-native"] },
    { t: "誰かが PC を外して私物の機器をポート1に差すと、MAC が覚えたものと違うので、ポートセキュリティがポートを err-disabled にする。", path: ["accsw"], on: ["acc-portsec", "acc-sticky", "acc-errdis"] },
    { t: "束の線が1本抜けても、LACP が残りの1本だけで通信を続ける。PC の SMB 接続は切れない。", path: ["pc", "accsw", "core1", "fs"], on: ["acc-lag", "acc-lacp", "acc-lacpdu"] },
    { t: "コア1台目が止まると、2台目が VRRP の広告が来ないのに気づいてマスターになり、10.1.10.1 と仮想 MAC を引き継いで Gratuitous ARP を出す。STP では代替ポートがすぐ転送を始め、通信は2台目を通る。1台目が直ればプリエンプトでマスターに戻る。", path: ["pc", "accsw", "core2", "fs"], pk: [
      { seg: ["pc", "accsw"], dmac: ["00:00:5E:00:01:0A", "00:00:5E:00:02:0A"], smac: "00:00:5E:00:53:21", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.20", "2001:db8:a:100::20"], ttl: "128", sport: "50002", dport: "445", VLAN: "なし（アクセスポート）", note: "宛先 MAC は前と同じ仮想 MAC。PC は何も変えずに送り続ける。" },
      { seg: ["accsw", "core2"], dmac: ["00:00:5E:00:01:0A", "00:00:5E:00:02:0A"], smac: "00:00:5E:00:53:21", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.20", "2001:db8:a:100::20"], ttl: "128", sport: "50002", dport: "445", VLAN: "10（タグ付き）", note: "Gratuitous ARP でスイッチの MAC アドレステーブルが書き換わり、仮想 MAC 宛てのフレームはコア2台目への線へ出る。" },
      { seg: ["core2", "fs"], dmac: "00:00:5E:00:53:20", smac: "00:00:5E:00:53:02", sip: ["10.1.10.21", "2001:db8:a:10::21"], dip: ["10.1.100.20", "2001:db8:a:100::20"], ttl: "127", sport: "50002", dport: "445", VLAN: "なし（VLAN 100 のポート）", note: "コア2台目がルーティングする。送信元 MAC が2台目のものになる。" },
    ], on: ["c2-backup", "c1-adv", "c2-garp", "c1-vmac", "c1-vip", "acc-alt", "c2-secondary", "c1-preempt"] },
  ],
  faults: [
    {
      id: "trunk-vlan-missing", l: "トランクの許可 VLAN から VLAN 10 が漏れる",
      after: 3, at: "accsw",
      steps: [
        { t: "PC が DHCPDISCOVER をブロードキャストで送る。アクセススイッチは VLAN 10 のポートに流すが、Po1 の許可 VLAN リストに 10 がないので、トランクには出さない。", path: ["pc", "accsw"], on: ["pc-discover", "acc-flood", "acc-trunk", "acc-allowed"] },
        { t: "コア1台目に届かないので、リレーも OFFER もない。PC は間隔をあけて何度か送り直す。IPv6 の RA も届かない。", path: ["pc", "accsw"], on: ["pc-dhcp", "c1-relay", "c1-ra"] },
        { t: "PC は 169.254.x.x のアドレスを自分で付け、タスクバーには「インターネットなし」。\\\\fs1.ad.example.jp\\keiri を開くと「ネットワークパスが見つかりません」と出て、ドメインのサインインもできない。", path: ["pc"], on: ["pc-ipconf", "pc-addr", "pc-unc"] },
      ],
      check: "PC で ipconfig を見て 169.254 で始まれば DHCP の応答が来ていない。スイッチで show interfaces trunk を見て、Po1 に VLAN 10 が許可されているか確かめる。",
    },
    {
      id: "kerberos-skew", l: "時刻のずれで Kerberos の認証に失敗",
      after: 13, at: "pc",
      steps: [
        { t: "PC の時刻同期が働いておらず、時計が DC より10分進んでいる。社員がパスワードを入れると、ずれた時刻を暗号化した AS-REQ が DC に届く。", path: ["pc", "accsw", "core1", "dc"], on: ["pc-ntp", "pc-asreq", "pc-preauth", "dc-kdc"] },
        { t: "DC は時刻を復号できるが、許すずれの5分を超えているので、リプレイ攻撃のおそれがあるとして KRB_AP_ERR_SKEW のエラーを返す。TGT は出ない。", path: ["dc", "core1", "accsw", "pc"], on: ["dc-as", "pc-replay", "pc-tgt"] },
        { t: "画面に、時刻が違うためサインインできないという内容のエラーが出る（キャッシュの資格情報で PC に入れても、共有フォルダーのサービスチケットはもらえず開けない）。", path: ["pc"], on: ["pc-logon", "pc-sso"] },
      ],
      check: "w32tm /query /status で時刻の同期先とずれを見て、w32tm /resync で合わせ直す。DC のイベントログに KRB_AP_ERR_SKEW が出ていないかも見る。",
    },
    {
      id: "stale-group", l: "グループの追加が反映されずアクセス拒否",
      after: 21, at: "fs",
      steps: [
        { t: "朝のログオンのあとで、管理者が sato さんを経理部グループに入れた。TGT はその前に出ているので、PAC にも、それをもとに作ったアクセストークンにも経理部の SID がない。", path: ["pc", "accsw", "core1", "fs"], on: ["pc-tgt", "dc-pac", "dc-group", "fs-token"] },
        { t: "TREE_CONNECT で共有 keiri につなごうとすると、共有のアクセス許可にトークンのグループが1つも当たらず、ファイルサーバーは STATUS_ACCESS_DENIED を返す。", path: ["fs", "core1", "accsw", "pc"], on: ["pc-treeconn", "fs-share", "fs-shareperm", "fs-least"] },
        { t: "エクスプローラーに「\\\\fs1.ad.example.jp\\keiri にアクセスできません。アクセス許可がない可能性があります」と出る。ほかの人は同じフォルダーを開ける。", path: ["pc"], on: ["pc-unc", "pc-smb"] },
      ],
      check: "PC で whoami /groups を見て経理部が入っているか確かめる。入っていなければサインインし直すか、klist purge でチケットを捨てて取り直す。",
    },
  ],

  /* 段5のヘッダー図。fields は [名前, ビット数, 説明]。ビット数 0 は長さが変わる欄 */
  headers: {
    eth: {
      title: "Ethernet II フレーム（PC とアクセスポートの間）", src: [{ label: "IEEE 802.3 作業部会（Ethernet）", href: "https://www.ieee802.org/3/" }],
      fields: [
        ["宛先MACアドレス", 48, "VLAN の外へ送るので、ゲートウェイの仮想 MAC 00:00:5E:00:01:0A。"],
        ["送信元MACアドレス", 48, "PC の 00:00:5E:00:53:21。"],
        ["タイプ", 16, "中身のプロトコル。IPv4 は 0x0800、IPv6 は 0x86DD、ARP は 0x0806。"],
        ["データ", 0, "IP パケット。46〜1500 バイト（上限が MTU）。"],
        ["FCS", 32, "誤りを見つけるための検査値（CRC）。壊れたフレームは捨てる。"],
      ],
    },
    dot1q: {
      title: "IEEE 802.1Q タグ付きフレーム（トランクの上）", src: [IEEE1],
      fields: [
        ["宛先MACアドレス", 48, "タグがない場合と同じ。"],
        ["送信元MACアドレス", 48, "タグがない場合と同じ。"],
        ["TPID", 16, "0x8100。ここにタイプではなく 0x8100 があることで、タグ付きだと分かる。"],
        ["PCP", 3, "優先度（0〜7）。IEEE 802.1p の QoS に使う。"],
        ["DEI", 1, "混雑したとき先に捨ててよい印。もとは CFI。"],
        ["VID", 12, "VLAN の番号。ここでは 10。0 と 4095 は予約なので、使えるのは 1〜4094。"],
        ["タイプ", 16, "もとのフレームのタイプ（IPv4 は 0x0800）。"],
        ["データ", 0, "IP パケット。46〜1500 バイト。"],
        ["FCS", 32, "タグを足すと中身が変わるので、スイッチが計算し直す。"],
      ],
    },
    ip4: {
      title: "IPv4 ヘッダー", src: [RFC(791, "IPv4")],
      fields: [
        ["バージョン", 4, "4。"], ["ヘッダー長", 4, "ヘッダーの長さ（4バイト単位）。オプションがなければ 5（20バイト）。"],
        ["DSCP／ECN", 8, "優先度（QoS）と混雑の通知に使う。"], ["全長", 16, "ヘッダーとデータを合わせたパケットの長さ（バイト）。"],
        ["識別子", 16, "フラグメントしたとき、同じパケットの断片どうしを見分ける番号。"], ["フラグ", 3, "DF（分割禁止）と MF（続きあり）の印。"],
        ["フラグメントオフセット", 13, "断片が元のパケットのどこにあたるか。"], ["TTL", 8, "L3 スイッチで VLAN をまたぐと1減る。"],
        ["プロトコル", 8, "中身の種類。TCP は 6、UDP は 17。"], ["ヘッダーチェックサム", 16, "ヘッダーの誤りを見つける値。TTL が変わるたびに計算し直す。"],
        ["送信元IPアドレス", 32, "PC の 10.1.10.21。"], ["宛先IPアドレス", 32, "ファイルサーバーの 10.1.100.20。社内なので途中で書き換えない。"],
      ],
    },
    tcp: {
      title: "TCP ヘッダー", src: [RFC(9293, "TCP")],
      fields: [
        ["送信元ポート", 16, "PC が選んだ動的ポート（例 50000）。"], ["宛先ポート", 16, "445（SMB）。"],
        ["シーケンス番号", 32, "送るデータの先頭のバイトの通し番号。"], ["確認応答番号", 32, "次に受け取りたいバイトの番号。ACK フラグと一緒に使う。"],
        ["データオフセット", 4, "TCP ヘッダーの長さ（4バイト単位）。"], ["予約", 4, "将来のために空けてある。"],
        ["フラグ", 8, "CWR・ECE・URG・ACK・PSH・RST・SYN・FIN の印。接続の始まりは SYN、終わりは FIN。"], ["ウィンドウ", 16, "受け手がまだ受け取れるバイト数。大きなファイルを速く読むのに効く。"],
        ["チェックサム", 16, "ヘッダーとデータの誤りを見つける値。"], ["緊急ポインタ", 16, "URG のときに使う。ふだんは 0。"],
      ],
    },
    smb2: {
      title: "SMB2 ヘッダー（同期、64バイト）", src: [SMB2],
      fields: [
        ["ProtocolId", 32, "0xFE と 'SMB' の4バイト。SMB2 以降の印。"],
        ["StructureSize", 16, "ヘッダーの大きさ。必ず 64。"],
        ["CreditCharge", 16, "この要求が使うクレジット（同時に出せる要求の枠）の数。"],
        ["ChannelSequence／Status", 32, "要求ではチャネルの番号、応答では結果（0 は成功、アクセス拒否などはエラーの値）。"],
        ["Command", 16, "コマンドの種類。NEGOTIATE 0x0000、SESSION_SETUP 0x0001、TREE_CONNECT 0x0003、CREATE 0x0005、READ 0x0008。"],
        ["CreditRequest／Response", 16, "要求ではほしいクレジットの数、応答では与えた数。"],
        ["Flags", 32, "応答か要求か、署名付きか（SMB2_FLAGS_SIGNED）などの印。"],
        ["NextCommand", 32, "複数のコマンドを1つにまとめたとき、次のヘッダーまでの距離。なければ 0。"],
        ["MessageId", 64, "要求と応答を対応させる番号。"],
        ["Reserved", 32, "使わない（0）。"],
        ["TreeId", 32, "TREE_CONNECT でもらった共有の番号。"],
        ["SessionId", 64, "SESSION_SETUP でもらったセッションの番号。"],
        ["Signature", 128, "署名するときの16バイトの値。改ざんを見つける。"],
      ],
    },
  },
};
