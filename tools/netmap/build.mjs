#!/usr/bin/env node
/*
  ネットワーク全体図のデータを作る。
    node tools/netmap/build.mjs        … 全シナリオ
    node tools/netmap/build.mjs web    … 1つだけ

  tools/netmap/scenarios/<id>.mjs を読み、語ごとの意味を用語集の md から引いて
  common/netmap/<id>.json と common/netmap/index.json（シナリオの一覧）に書き出す。
  意味は 応用情報 → CCNA → 支援士 の順で最初に見つかったものを使い、
  どの資格の用語集に載っているかを「試験の印」として付ける。
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "common/netmap");

const CERTS = [
  { id: "ap", label: "応用", name: "応用情報", dir: "ap/terms", link: (e) => `../ap/termmap.html?t=${encodeURIComponent(e.name)}` },
  { id: "ccna", label: "CCNA", name: "CCNA", dir: "ccna/terms", link: (e) => `../ccna/termmap.html?t=${encodeURIComponent(e.name)}` },
  { id: "sc", label: "支援士", name: "支援士", dir: "sc/terms", link: (e) => `../sc/terms/${e.file}.html` },
];

/* 線画（Tabler Icons）の名前 → 立体風の絵（assets/icons/iso）の名前 */
const ISO_MAP = {
  "device-landline-phone": "deskphone", temperature: "sensor", "device-cctv": "camera",
  "device-desktop": "pc", "device-laptop": "laptop", "device-mobile": "phone", "device-tv": "tv", "device-gamepad-2": "console",
  router: "router", network: "switch", "binary-tree-2": "switch",
  "arrows-split-2": "lb", "arrows-exchange": "lb", "arrows-shuffle": "lb",
  server: "server", "server-cog": "server", "server-bolt": "server", inbox: "server", folders: "server", "mail-forward": "server",
  "mail-cog": "server", settings: "server", archive: "server", "world-www": "server", "server-2": "rack",
  "address-book": "dns", database: "db", wall: "firewall",
  "shield-lock": "shield", "shield-check": "shield", "shield-search": "shield", filter: "shield", "radar-2": "radar",
  world: "globe", "building-broadcast-tower": "tower", antenna: "tower", "access-point": "ap",
  cloud: "cloud", "cloud-network": "cloud",
};

/* 用語名の比べ方：全角半角・空白・長音・中黒の違いを無視する */
const norm = (s) =>
  s.normalize("NFKC").replace(/[\s・ー‐－-]/g, "").toLowerCase();

const readTerms = (cert) => {
  const dir = path.join(ROOT, cert.dir);
  const list = [];
  for (const f of fs.readdirSync(dir).filter((f) => /^\d+\.md$/.test(f)).sort()) {
    const file = f.replace(/\.md$/, "");
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    const title = (text.match(/^# .*?#(\d+)\s*([^（\n]+)/m) || []).slice(1);
    const fieldLabel = title.length ? `#${title[0]} ${title[1].trim()}` : `#${file}`;
    const blocks = text.split(/^#### /m).slice(1);
    for (const b of blocks) {
      const head = b.split("\n")[0].trim();
      const m = head.match(/^(.+)（([^（）]*)）$/);
      const name = (m ? m[1] : head).trim();
      const paren = m ? m[2].split(" / ") : [];
      const kana = paren.length > 1 || /^[ぁ-ゖー・\s]+$/.test(paren[0] || "") ? paren[0] : "";
      const en = paren.length > 1 ? paren.slice(1).join(" / ") : kana ? "" : paren[0] || "";
      const line = (key) => {
        const r = b.match(new RegExp(`^- ${key}：(.+)$`, "m"));
        return r ? r[1].trim() : "";
      };
      list.push({ name, kana, en, meaning: line("意味"), point: line("ポイント"), alias: line("別名"), file, fieldLabel, key: norm(name) });
    }
  }
  return list;
};

const DB = Object.fromEntries(CERTS.map((c) => [c.id, readTerms(c)]));

/* 用語集の「## 問題演習」（#### 問 ID の4択）。語のパネルに「この語が出る問題」として出す。
   コードや表の入った問題は、パネルで崩れるので使わない */
const readQuestions = (cert) => {
  const dir = path.join(ROOT, cert.dir);
  const out = [];
  for (const f of fs.readdirSync(dir).filter((f) => /^\d+\.md$/.test(f)).sort()) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    const at = text.search(/^## 問題演習/m);
    if (at < 0) continue;
    let sec = "";
    for (const part of text.slice(at).split(/^(?=### |#### 問 )/m)) {
      if (part.startsWith("### ")) { sec = part.split("\n")[0].slice(4).trim(); continue; }
      if (!part.startsWith("#### 問 ") || part.includes("```") || /^\s*\|/m.test(part)) continue;
      const id = part.split("\n")[0].slice(6).trim();
      const line = (key) => { const r = part.match(new RegExp(`^- ${key}：(.+)$`, "m")); return r ? r[1].trim() : ""; };
      const q = line("問"), o = ["ア", "イ", "ウ", "エ"].map(line), a = "アイウエ".indexOf(line("正解"));
      if (!q || o.some((x) => !x) || a < 0) continue;
      out.push({ id, cert: cert.id, q, o, a, e: line("解説"), src: line("出典"), sec: sec || "問題演習", past: /^IPA|過去問/.test(line("出典")) });
    }
  }
  return out;
};
const QUESTIONS = CERTS.flatMap(readQuestions);
const QUESTION_USED = {};
/* 語（見出しの名前と、全体図での名前）が問題文か正解の選択肢に出てくる問題を、過去問を先に3問まで */
const questionsFor = (names) => {
  const keys = [...new Set(names.filter(Boolean).map((x) => x.normalize("NFKC")))].filter((x) => x.length >= 3 || (/^[A-Za-z0-9]+$/.test(x) && x.length >= 3));
  if (!keys.length) return [];
  const hit = (txt, k) => (/^[A-Za-z0-9 .-]+$/.test(k) ? new RegExp(`(^|[^A-Za-z0-9])${k.replace(/[.]/g, "\\.")}($|[^A-Za-z0-9])`).test(txt) : txt.includes(k));
  const found = QUESTIONS.filter((x) => keys.some((k) => hit(x.q.normalize("NFKC"), k) || hit(x.o[x.a].normalize("NFKC"), k)));
  found.sort((a, b) => Number(b.past) - Number(a.past));
  // 同じ問題が別の ID で載っていることがあるので、問題文で1つにする
  const seenQ = new Set();
  const pick = found.filter((x) => (seenQ.has(x.q) ? false : seenQ.add(x.q))).slice(0, 3);
  pick.forEach((x) => { QUESTION_USED[x.id] = x; });
  return pick.map((x) => x.id);
};

/* 応用情報はネットワーク・セキュリティ・システム構成要素・データベースの分野を先に見る */
const AP_ORDER = ["10", "11", "04", "09"];
const find = (certId, word, byAlias) => {
  const key = norm(word);
  const hits = byAlias
    ? DB[certId].filter((e) => e.alias && e.alias.split(/[、,]/).some((a) => norm(a) === key))
    : DB[certId].filter((e) => e.key === key);
  if (!hits.length) return null;
  if (certId === "ap") hits.sort((a, b) => (AP_ORDER.indexOf(a.file) + 1 || 99) - (AP_ORDER.indexOf(b.file) + 1 || 99));
  return hits.find((e) => e.meaning) || hits[0];
};

const build = async (id) => {
  const src = (await import(pathToFileURL(path.join(ROOT, "tools/netmap/scenarios", `${id}.mjs`)).href)).default;
  const ids = new Set();
  const missing = [];
  let words = 0;

  const walk = (n, depth) => {
    if (n.hdr) {
      if (!src.headers[n.hdr]) throw new Error(`ヘッダー図がない: ${n.hdr}`);
      ids.add(n.id);
      return { id: n.id, hdr: n.hdr, lv: 5 };
    }
    if (ids.has(n.id)) throw new Error(`id が重なっている: ${n.id}`);
    if (depth > 5) throw new Error(`段5より深い語（画面に描けない）: ${n.id}`);
    ids.add(n.id);
    words += 1;
    const out = { id: n.id, l: n.l, lv: depth };
    for (const k of ["full", "ly", "r", "v", "v4", "v6", "ip", "rel", "icon", "zone", "col", "row"]) if (n[k] !== undefined) out[k] = n[k];
    const look = n.t === false ? null : n.t || n.l;
    if (look) {
      const marks = [];
      let info = null;
      /* 同じ名前で意味の違う語（ラウンドロビンなど）は tc で引く資格を絞る。別名は名前で見つからないときだけ使う */
      const certs = CERTS.filter((c) => !n.tc || n.tc.includes(c.id));
      const exact = certs.some((c) => find(c.id, look, false));
      for (const c of certs) {
        const e = find(c.id, look, !exact);
        if (!e) continue;
        // id は用語集のクイズの記録 ID（terms.js の termId と同じ形）。苦手な語の印に使う
        marks.push({ c: c.id, label: c.label, href: c.link(e), field: `${c.name} ${e.fieldLabel}`, id: `${c.id}-${Number(e.file)}-${e.name}` });
        // 用語集 → 全体図の逆引き（資格:見出し → [シナリオ, 語の id]）
        (TERM_INDEX[`${c.id}:${e.name}`] ||= []).push([src.id, n.id]);
        if (!info && e.meaning) info = { name: e.name, kana: e.kana, en: e.en, meaning: e.meaning, point: e.point, from: `${c.name} 用語集 ${e.fieldLabel}`, href: c.link(e) };
      }
      if (marks.length) out.marks = marks;
      const qs = questionsFor([n.l, ...(info ? [info.name] : []), ...marks.map((m) => m.id.split("-").slice(2).join("-"))]);
      if (qs.length) out.qs = qs;
      if (info) out.info = info;
      else if (!n.d) missing.push(`${n.id}（${look}）`);
    }
    if (n.d) out.own = { d: n.d, s: n.s || [] };
    if (n.c) out.c = n.c.map((ch) => walk(ch, depth + 1));
    return out;
  };

  const devices = src.devices.map((d) => walk(d, 1));

  /* つながりの確かめ */
  const problems = [];
  const check = (where, list) => (list || []).forEach((x) => ids.has(x) || problems.push(`${where} → ${x}`));
  const visit = (n) => { check(`${n.id} の rel`, n.rel); (n.c || []).forEach(visit); };
  devices.forEach(visit);
  src.links.forEach(([a, b]) => check("links", [a, b]));
  const checkPk = (where, s) => (s.pk || []).forEach((c, j) => {
    check(`${where} pk${j + 1} seg`, c.seg);
    if (j > 0 && c.seg && !s.path.includes(c.seg[0])) problems.push(`${where} pk${j + 1} の seg の始まり ${c.seg[0]} が path にない`);
  });
  src.steps.forEach((s, i) => { check(`手順${i + 1} path`, s.path); check(`手順${i + 1} on`, s.on); checkPk(`手順${i + 1}`, s); });
  (src.faults || []).forEach((f) => {
    check(`障害 ${f.id} at`, [f.at]);
    if (!(f.after >= 0 && f.after <= src.steps.length)) problems.push(`障害 ${f.id} の after が範囲外`);
    (f.steps || []).forEach((s, i) => { check(`障害 ${f.id} 手順${i + 1} path`, s.path); check(`障害 ${f.id} 手順${i + 1} on`, s.on); checkPk(`障害 ${f.id} 手順${i + 1}`, s); });
  });
  if (problems.length) throw new Error(`見つからない id:\n  ${problems.join("\n  ")}`);

  /* 機器の絵（Tabler Icons、MIT）。svg の中身だけを入れておき、ページで <symbol> にする */
  const icons = {};
  for (const name of new Set([...src.devices.map((d) => d.icon), "mail"])) {
    const svg = fs.readFileSync(path.join(ROOT, "assets/icons/tabler", `${name}.svg`), "utf8");
    icons[name] = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<path stroke="none"[^>]*\/>/, "").replace(/\s+/g, " ").trim();
  }

  /* 立体風の絵（tools/netmap/iso.mjs で作る自作の SVG）。機器の絵の名前から選び、ないものは線画のまま */
  const isoOf = (icon) => ISO_MAP[icon];
  const decoOf = (label) => (/自宅|家/.test(label) ? "house" : /データセンター|クラウド|リージョン/.test(label) ? "dc" : /事務所|支社|本社|会社|オフィス|執務室|社内/.test(label) ? "office" : null);
  const iso = {};
  const addIso = (name) => {
    if (!name || iso[name]) return;
    const svg = fs.readFileSync(path.join(ROOT, "assets/icons/iso", `${name}.svg`), "utf8");
    iso[name] = { vb: svg.match(/viewBox="([^"]+)"/)[1], inner: svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").trim() };
  };
  // 立体の絵がない機器は、サーバーの絵に元の線の絵を札（badge）として添える
  devices.forEach((d, i) => { const m = isoOf(src.devices[i].icon) || "server"; d.iso = m; addIso(m); if (!isoOf(src.devices[i].icon)) d.badge = true; });
  const zones = src.zones.map((z) => { const deco = z.deco ?? decoOf(z.label); if (deco) addIso(deco); return deco ? { ...z, deco } : z; });

  const json = {
    id: src.id, title: src.title, lead: src.lead, zones, geo: src.geo, iso, sources: src.sources,
    devices, links: src.links, steps: src.steps, faults: src.faults || [], headers: src.headers, icons,
  };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify(json));
  console.log(`${id}: ${words}語（ヘッダー図 ${Object.keys(src.headers).length}）・手順 ${src.steps.length}・中身つき ${src.steps.filter((s) => s.pk).length}・障害 ${(src.faults || []).length}`);
  if (missing.length) console.log(`  用語集に意味がなく、d もない語: ${missing.join("、")}`);
  // 一覧のカード用：語の数・手順の数（IPv4 の版）・障害の数・地図の地点
  const places = ((src.geo && src.geo.places) || []).map((p) => p.label.replace(/・.*$/, ""));
  return { id: src.id, title: src.title, lead: src.lead, order: src.order, words, steps: src.steps.filter((s) => !s.ip || s.ip === 4).length, faults: (src.faults || []).length, places };
};

const TERM_INDEX = {};
const only = process.argv[2];
const all = fs.readdirSync(path.join(ROOT, "tools/netmap/scenarios")).filter((f) => f.endsWith(".mjs")).map((f) => f.replace(/\.mjs$/, ""));
const list = [];
for (const id of only ? [only] : all) list.push(await build(id));
// 一覧はシナリオの order の順（ないものは後ろ）
list.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
if (!only) fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ scenarios: list.map(({ order, ...s }) => s) }, null, 1));
// 用語集のページの「全体図で見る」に使う逆引き。シナリオの並びは一覧と同じ順
if (!only) {
  const rank = new Map(list.map((s, i) => [s.id, i]));
  for (const k of Object.keys(TERM_INDEX)) TERM_INDEX[k].sort((a, b) => rank.get(a[0]) - rank.get(b[0]));
  fs.writeFileSync(path.join(OUT, "terms.json"), JSON.stringify(TERM_INDEX));
  const qsOut = Object.fromEntries(Object.values(QUESTION_USED).map(({ id, past, ...x }) => [id, x]));
  fs.writeFileSync(path.join(OUT, "questions.json"), JSON.stringify(qsOut));
  console.log(`語のパネルに出す問題: ${Object.keys(qsOut).length}問（用語集の問題 ${QUESTIONS.length}問から）`);
  console.log(`用語集からの逆引き: ${Object.keys(TERM_INDEX).length}語`);
}
