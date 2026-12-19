/*
  用語マップのデータを作る（{資格}/terms/NN.md → {資格}/termmap.json）

    node tools/termmap/build.mjs          応用情報（ap/terms/01〜23.md → ap/termmap.json）
    node tools/termmap/build.mjs ccna     CCNA（ccna/terms/01〜25.md → ccna/termmap.json）

  資格ごとの違い（md の場所・分類・自動リンクの決まり）は下の CERTS に書く。

  用語集の md を差し替えたら、もう一度実行する（何度実行しても同じ結果になる）。
  md の読み方は assets/js/terms.js の parse と同じ（見出し「#### 用語名（よみ / English）」、
  「- 意味：」などの行、「| 用語 | 英語 | 解説 |」の表）。「## 問題演習」より下は使わない。

  できる JSON（ページは assets/js/termmap.js が読む）
    fields  分野番号 → [分野名, 系（0 テクノロジ／1 マネジメント／2 ストラテジ）]
    groups  [グループ名, 分野番号, [用語の番号…]]   … md の同じ「###」に並ぶ用語どうし
    terms   1行1用語
      n 用語名 / y 読み / e 英語 / k 系 / fl 印（要確認・重複）
      s 分野ごとの説明 [{f 分野番号, h 中分類, m 意味, p ポイント, x 例, w 語の意味, a たとえ, o 注, c 要確認, r その他の行}]
        説明の中に出てくるほかの用語は [[用語名]] にしてある
      g 入っているグループの番号 / m 説明の中に出てくる用語の番号
    （CCNA など CERTS に meta がある資格だけ）
    meta    { title 資格名, majors 大分類の名前の一覧, tree 立体表示用の段の情報があるか }
    terms[].al 別名の一覧 / terms[].s[].q その説明がある md の「###」の題（立体表示の段に使う）

  変換そのもの（buildTermmap）はファイルを読まない関数なので、ブラウザからも呼べる。
*/

const LABELS = { 意味: "m", ポイント: "p", 例: "x", 注: "o", "⚠要確認": "c", 語の意味: "w", たとえ: "a", 別名: "al" };
const LABEL_RE = /^(意味|ポイント|例|注|⚠要確認|語の意味|たとえ)[：:]\s*(.*)$/;
const LABEL_RE_AL = /^(意味|ポイント|例|注|⚠要確認|語の意味|たとえ|別名)[：:]\s*(.*)$/;
const KEI = { technology: 0, management: 1, strategy: 2 };
const TEXT_KEYS = ["m", "p", "x", "a", "o", "w", "c"];

const unescape = (text) => text.replace(/\\([\\`*_{}[\]()#+\-.!&:<>|~])/g, "$1");

/* terms.js の parseHeading と同じ */
const parseHeading = (raw) => {
  let text = raw.trim();
  const flags = [];
  text = text
    .replace(/⚠(要確認|重複)/g, (_, f) => {
      flags.push(f);
      return "";
    })
    .trim();
  const m = text.match(/^(.*?)（([^（）]*)）$/);
  let name = text;
  let reading = "";
  let english = "";
  if (m) {
    name = m[1].trim();
    const parts = m[2].split(" / ");
    if (parts.length >= 2) {
      reading = parts[0].trim();
      english = parts.slice(1).join(" / ").trim();
    } else if (/^[\x20-\x7E]+$/.test(parts[0])) {
      english = parts[0].trim();
    } else {
      reading = parts[0].trim();
    }
  }
  return { name, reading, english, flags };
};

/* 1つの md から グループ（中分類・題・用語）を取り出す。aliases のときは「- 別名：」も読む（terms.js と同じ） */
const parse = (md, { aliases = false } = {}) => {
  const labelRe = aliases ? LABEL_RE_AL : LABEL_RE;
  const lines = md
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => unescape(l.trimEnd()));
  const groups = [];
  let section = "";
  let group = null;
  let term = null;
  let summary = false;
  let inMeta = true;
  let tableHead = null;
  const ensureGroup = () => {
    if (!group) {
      group = { section, title: section, terms: [] };
      groups.push(group);
    }
    return group;
  };

  for (const line of lines) {
    if (!line.startsWith("|")) tableHead = null;
    if (/^#\s/.test(line)) continue;
    if (/^##\s+問題演習/.test(line)) break;
    if (/^##\s/.test(line)) {
      inMeta = false;
      section = line.replace(/^##\s+/, "");
      group = null;
      term = null;
      summary = section.includes("まとめ");
      continue;
    }
    if (/^###\s/.test(line)) {
      inMeta = false;
      const title = line.replace(/^###\s+/, "");
      term = null;
      if (title.includes("まとめ")) {
        summary = true;
        group = null;
      } else {
        summary = false;
        group = { section, title, terms: [] };
        groups.push(group);
      }
      continue;
    }
    if (/^####\s/.test(line)) {
      inMeta = false;
      summary = false;
      term = { ...parseHeading(line.replace(/^####\s+/, "")), section, fields: {}, extra: [] };
      ensureGroup().terms.push(term);
      continue;
    }
    if (/^-{3,}$/.test(line)) {
      inMeta = false;
      summary = false;
      continue;
    }
    if (inMeta || summary) continue;
    if (line.startsWith("|")) {
      if (/^\|[\s:|-]+$/.test(line)) continue;
      const cells = line
        .replace(/^\|+/, "")
        .replace(/\|+$/, "")
        .split("|")
        .map((c) => c.trim());
      if (!tableHead) {
        tableHead = cells;
        continue;
      }
      if (!tableHead.includes("用語")) continue;
      const cell = (label) => cells[tableHead.indexOf(label)] || "";
      const raw = cell("用語");
      const bare = /\s*⚠\s*$/.test(raw);
      const head = parseHeading(raw.replace(/\s*⚠\s*$/, ""));
      if (bare) head.flags.push("要確認");
      if (cell("英語") && cell("英語") !== head.name && !head.english) head.english = cell("英語");
      ensureGroup().terms.push({ ...head, section, fields: { m: cell("解説") || cell("意味"), p: cell("ポイント") }, extra: [] });
      term = null;
      continue;
    }
    if (term && /^\s*-\s+/.test(line)) {
      const body = line.replace(/^\s*-\s+/, "");
      const m = body.match(labelRe);
      if (m) {
        const k = LABELS[m[1]];
        term.fields[k] = `${term.fields[k] || ""} ${m[2]}`.trim();
      } else {
        term.extra.push(body);
      }
    }
  }
  return groups.filter((g) => g.terms.length);
};

/* catalog.js の fields（23分野）から 分野番号 → [分野名, 系] */
export const loadFields = (catalogSrc) => {
  const out = {};
  for (const [, no, grp, name] of catalogSrc.matchAll(/\{\s*no:\s*(\d+),\s*group:\s*"(\w+)",[^}\n]*?name:\s*"([^"]+)"/g)) {
    if (grp in KEI && !(Number(no) in out)) out[Number(no)] = [name, KEI[grp]];
  }
  return out;
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* catalog.js の topics.{資格キー}（groups が大分類、fields が小分野）から 分野番号 → [分野名, 大分類の順番] */
export const loadTopicFields = (catalogSrc, key) => {
  const topic = loadTopic(catalogSrc, key);
  const order = Object.fromEntries(topic.groups.map((g, i) => [g.id, i]));
  const out = {};
  topic.fields.forEach((f) => (out[f.no] = [f.name, order[f.group]]));
  return out;
};
const loadTopic = (catalogSrc, key) => {
  const window = {};
  new Function("window", catalogSrc)(window);
  return window.SITE_CATALOG.topics[key];
};

/*
  資格ごとの設定。ap は応用情報版を作ったときのまま（出力を変えないため、決まりを足さない）
    dir        資格フォルダ（md は dir/terms/NN.md、出力は dir/termmap.json）
    fields     分野番号 → [分野名, 系] を catalog.js から作る
    meta       ページに渡す資格名・大分類の名前（tree: 立体表示用の段の情報も出す）
    aliases    「- 別名：」を読み、検索に使う（説明の文には入れない）
    spaces     英数字と日本語の間の半角スペースの有無を同じ名前とみなす（まとめ方・自動リンクとも）
    kana       カタカナの名前を、カタカナ語の途中には当てない（「クラスター」の中の「クラス」など）
    noLink     自動リンクしない名前（同じ名前で、別の意味でも使われる語）
*/
export const CERTS = {
  ap: { dir: "ap", fields: (src) => loadFields(src) },
  ccna: {
    dir: "ccna",
    fields: (src) => loadTopicFields(src, "ccna"),
    meta: (src) => {
      const t = loadTopic(src, "ccna");
      return { title: t.short, majors: t.groups.map((g) => g.name), tree: true };
    },
    aliases: true,
    spaces: true,
    kana: true,
    // MAC＝#11 のメッセージ認証コード、ヘッダー＝#25 の HTTP ヘッダー、タイプ＝#06 のタイプ欄、クラス＝#04 の IPv4 のクラス。
    // 説明の中では「送信元 MAC」「IP ヘッダー」「ICMP のタイプ」「PoE のクラス」など別の意味で出てくるので、つながない
    noLink: ["MAC", "ヘッダー", "タイプ", "クラス"],
  },
};

/*
  mdOf(分野番号) → その分野の md の文字列（ないときは null）
  opt は CERTS の aliases・spaces・kana・noLink・meta（ap は何も渡さない）
  返り値は { json: ファイルに書く文字列, terms, groups, links }
*/
export const buildTermmap = (fields, mdOf, opt = {}) => {
  // 名前の比べ方（spaces のときは、英数字と日本語の間の半角スペースを無視する）
  const keyOf = opt.spaces ? (s) => s.replace(/ (?=[^\x00-\x7f])|(?<=[^\x00-\x7f]) /g, "") : (s) => s;
  const terms = [];
  const index = new Map();
  const groups = [];
  const nos = Object.keys(fields)
    .map(Number)
    .sort((a, b) => a - b);

  for (const no of nos) {
    const md = mdOf(no);
    if (md == null) continue;
    for (const g of parse(md, { aliases: !!opt.aliases })) {
      const ids = [];
      for (const t of g.terms) {
        const text = {};
        Object.entries(t.fields).forEach(([k, v]) => v && (text[k] = v));
        if (t.extra.length) text.r = t.extra;
        if (!text.m) continue; // 名前だけの用語（説明がない）はマップに出さない
        const al = text.al;
        delete text.al;
        if (opt.meta && opt.meta.tree) text.q = g.title;
        const key = keyOf(t.name);
        if (!index.has(key)) {
          index.set(key, terms.length);
          terms.push({ n: t.name, y: t.reading, e: t.english, k: fields[no][1], fl: [], s: [], g: [] });
        }
        const rec = terms[index.get(key)];
        if (al) {
          rec.al = rec.al || [];
          al.split(/[、,]/).map((a) => a.trim()).filter((a) => a && a !== rec.n && !rec.al.includes(a)).forEach((a) => rec.al.push(a));
        }
        if (t.reading && !rec.y) rec.y = t.reading;
        if (t.english && !rec.e) rec.e = t.english;
        rec.fl = [...new Set([...rec.fl, ...t.flags])].sort();
        // 重複掲載は説明を足さない（グループのつながりだけ残す）
        if (!(t.flags.includes("重複") && rec.s.length)) rec.s.push({ f: no, h: t.section, ...text });
        if (!ids.includes(index.get(key))) ids.push(index.get(key));
      }
      if (ids.length > 1) {
        const gi = groups.length;
        groups.push([g.title, no, ids]);
        ids.forEach((i) => terms[i].g.push(gi));
      }
    }
  }

  // 説明の中に出てくるほかの用語を [[ ]] にする（長い名前を先に。日本語は3文字以上、英字は単語の切れ目だけ）
  const len = (s) => [...s].length;
  const linkable = (name) => (/[^\x00-\x7f]/.test(name) ? len(name) >= 3 : len(name) >= 2 && !/^\d+$/.test(name));
  const KANA = "\\u30A1-\\u30FA\\u30FC";
  const pat = (name) => {
    let e = escapeRe(name);
    if (/^[A-Za-z0-9]/.test(name)) e = `(?<![A-Za-z0-9])${e}`;
    if (/[A-Za-z0-9]$/.test(name)) e = `${e}(?![A-Za-z0-9])`;
    return e;
  };
  // kana のとき：カタカナで始まる（終わる）名前の前（後ろ）がカタカナなら、語の途中なので当てない
  const kanaRe = new RegExp(`[${KANA}]`);
  const midWord = (hit, before, after) => opt.kana && ((kanaRe.test(hit[0]) && kanaRe.test(before || "")) || (kanaRe.test(hit[hit.length - 1]) && kanaRe.test(after || "")));
  const noLink = new Set((opt.noLink || []).map(keyOf));
  const nameOf = new Map(terms.map((t) => [keyOf(t.n), t.n])); // 比べる形 → 表示する名前
  const names = [...index.keys()].filter((k) => linkable(nameOf.get(k)) && !noLink.has(k)).sort((a, b) => len(b) - len(a));
  const big = new RegExp(names.map((k) => pat(opt.spaces ? k : nameOf.get(k))).join("|"), "gu");

  // spaces のとき：文から英数字と日本語の間の半角スペースを抜いた形で探し、見つかった所を元の文に戻す
  const replaceLoose = (seg, rep) => {
    let ns = "";
    const at = [];
    [...seg].forEach((c, i, a) => {
      if (c === " " && i > 0 && i < a.length - 1 && a[i - 1] !== " " && a[i + 1] !== " " && /[\x00-\x7f]/.test(a[i - 1]) !== /[\x00-\x7f]/.test(a[i + 1])) return;
      at.push(i); // ns の k 文字目は seg の at[k] 文字目
      ns += c;
    });
    const chars = [...seg];
    const nsChars = [...ns];
    let out = "";
    let last = 0;
    const idxOf = new Map(); // ns の UTF-16 位置 → 文字の番号
    nsChars.reduce((u, c, k) => (idxOf.set(u, k), u + c.length), 0);
    idxOf.set(ns.length, nsChars.length);
    for (const m of ns.matchAll(big)) {
      if (midWord(m[0], ns[m.index - 1], ns[m.index + m[0].length])) continue;
      const a = idxOf.get(m.index);
      const b = idxOf.get(m.index + m[0].length);
      const start = at[a];
      const end = at[b - 1] + 1; // 当たった最後の文字の次（後ろの半角スペースは含めない）
      out += chars.slice(last, start).join("") + rep(chars.slice(start, end).join(""));
      last = end;
    }
    return out + chars.slice(last).join("");
  };
  const protect = /(`[^`]*`|\[\[[^\]]*\]\])/;

  terms.forEach((rec) => {
    const used = new Set();
    const rep = (hit) => {
      const k = keyOf(hit);
      if (k === keyOf(rec.n) || used.has(k) || used.size >= 15) return hit;
      used.add(k);
      return opt.spaces && hit !== nameOf.get(k) ? `[[${nameOf.get(k)}|${hit}]]` : `[[${nameOf.get(k)}]]`;
    };
    const link = (s) =>
      s
        .split(protect)
        .map((seg, i) => (i % 2 === 1 ? seg : opt.spaces ? replaceLoose(seg, rep) : seg.replace(big, (hit, at, str) => (midWord(hit, str[at - 1], str[at + hit.length]) ? hit : rep(hit)))))
        .join("");
    rec.s.forEach((s) => {
      TEXT_KEYS.forEach((k) => {
        if (k in s && k !== "w") s[k] = link(s[k]);
      });
      if (s.r) s.r = s.r.map(link);
    });
    rec.m = [...used].map((k) => index.get(k)).sort((a, b) => a - b);
    if (rec.al && !rec.al.length) delete rec.al;
    if (!rec.fl.length) delete rec.fl;
    if (!rec.y) delete rec.y;
    if (!rec.e) delete rec.e;
  });

  const fieldsOut = {};
  nos.forEach((no) => (fieldsOut[no] = fields[no]));
  const json =
    (opt.meta ? `{"meta":${JSON.stringify(opt.meta)},\n"fields":${JSON.stringify(fieldsOut)}` : `{"fields":${JSON.stringify(fieldsOut)}`) +
    `,\n"groups":${JSON.stringify(groups)}` +
    `,\n"terms":[\n${terms.map((t) => JSON.stringify(t)).join(",\n")}\n]}\n`;
  return { json, terms: terms.length, groups: groups.length, links: terms.reduce((n, t) => n + t.m.length, 0) };
};

/* ---------- node tools/termmap/build.mjs [資格キー] で実行したとき ---------- */
const isCli = typeof process !== "undefined" && !!process.argv && !!process.argv[1] && decodeURIComponent(new URL(import.meta.url).pathname) === process.argv[1];
if (isCli) {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)), "..", "..");
  const key = process.argv[2] || "ap";
  const cert = CERTS[key];
  if (!cert) {
    console.error(`資格キーは ${Object.keys(CERTS).join("・")} のどれか`);
    process.exit(1);
  }
  const src = fs.readFileSync(path.join(root, "assets", "js", "catalog.js"), "utf8");
  const fields = cert.fields(src);
  const mdOf = (no) => {
    const file = path.join(root, cert.dir, "terms", `${String(no).padStart(2, "0")}.md`);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  };
  const out = path.join(root, cert.dir, "termmap.json");
  const opt = cert.meta ? { ...cert, meta: cert.meta(src) } : {};
  const result = buildTermmap(fields, mdOf, opt);
  fs.writeFileSync(out, result.json);
  console.log(`用語 ${result.terms}語・グループ ${result.groups}・説明の中のつながり ${result.links}本 → ${cert.dir}/termmap.json（${Math.floor(fs.statSync(out).size / 1024)}KB）`);
}
