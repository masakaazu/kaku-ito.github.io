/*
  図解スライドの各ページで「このページの言葉」（read.html）に出る用語を数え、
  用語集にない言葉の候補を出す。
  使い方: node tools/slides/termcheck.js ccna 01
  - 探し方は assets/js/reader.js と同じ（用語の見出し名、カッコ内の略語、「- 別名：」の行）
  - 候補：見出し（h1）・太字（b）・表の左の列（td.t, th）・箱の題（.box）・dt にあって、どの用語にも当たらない言葉
*/
const fs = require("fs");
const [topic, nn] = process.argv.slice(2);
const md = fs.readFileSync(`${topic}/terms/${nn}.md`, "utf8");
const html = fs.readFileSync(`tools/slides/${topic}-${nn}.html`, "utf8");

const terms = [];
let term = null;
for (const raw of md.split(/\r?\n/)) {
  const line = raw.trim();
  if (/^##\s+問題演習/.test(line)) break;
  const head = line.match(/^####\s+(.+)$/);
  if (head) {
    const m = head[1].match(/^(.*?)（(.*)）$/);
    const name = (m ? m[1] : head[1]).trim();
    const sub = m ? m[2] : "";
    term = { name, keys: [name], meaning: "" };
    const abbr = sub.match(/(?:^|\/)\s*([A-Za-z0-9][A-Za-z0-9./+-]{1,12})\s*[:：]/);
    if (abbr && abbr[1] !== name) term.keys.push(abbr[1]);
    terms.push(term);
    continue;
  }
  if (/^#{1,3}\s/.test(line)) { term = null; continue; }
  if (!term) continue;
  const alias = line.match(/^-\s*別名[：:]\s*(.*)$/);
  if (alias) alias[1].split(/[、，,／]/).map((k) => k.trim()).filter(Boolean).forEach((k) => term.keys.push(k));
  if (/^-\s*意味[：:]/.test(line)) term.meaning = line;
}
const live = terms.filter((t) => t.meaning);
const esc = (k) => k.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
const hit = (text, key) => {
  if (key.length < 2) return false;
  if (/^[A-Za-z0-9./+-]+$/.test(key)) return new RegExp(`(^|[^A-Za-z0-9])${esc(key)}(?![A-Za-z0-9])`).test(text);
  return text.includes(key);
};
const strip = (s) => s.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();

const sections = html.split("<body>")[1].match(/<section class="slide[^"]*".*?<\/section>/gs);
let total = 0;
sections.forEach((s, i) => {
  if (/class="slide (title|chapter)/.test(s) || s.includes('data-gen="sources"')) return;
  const text = strip(s.replace(/<div class="cite">.*?<\/div>/gs, ""));
  const found = live.filter((t) => t.keys.some((k) => hit(text, k)));
  total += found.length;
  const cands = new Set();
  const grab = (re) => { for (const m of s.matchAll(re)) { const w = strip(m[1]); if (w && w.length <= 30) cands.add(w); } };
  grab(/<b>(.*?)<\/b>/gs);
  grab(/<td class="t"[^>]*>(.*?)<\/td>/gs);
  grab(/<th[^>]*>(.*?)<\/th>/gs);
  grab(/<dt>(.*?)<\/dt>/gs);
  grab(/<div class="box[^"]*">([^<]*)/gs);
  const h1 = strip((s.match(/<h1>(.*?)<\/h1>/s) || ["", ""])[1].replace(/<small>.*?<\/small>/s, ""));
  h1.split(/[・、／と（）()]/).forEach((w) => w.trim() && cands.add(w.trim()));
  const miss = [...cands].filter((w) => !live.some((t) => t.keys.some((k) => hit(w, k) || hit(k, w))));
  console.log(`p${i + 1} [${found.length}] ${h1.slice(0, 28)}`);
  console.log(`   ある: ${found.map((t) => t.name).join("、") || "なし"}`);
  if (miss.length) console.log(`   候補: ${miss.slice(0, 25).join(" | ")}`);
});
console.log(`用語 ${live.length} 語、ページあたり平均 ${(total / sections.length).toFixed(1)} 語`);
