/*
  図解スライド（HTML）の点検。はみ出し・重なりを探す。
  使い方: node tools/slides/check.js tools/slides/ccna-01.html
  - 1枚（.slide）の中身が 960×540 からはみ出していないか
  - 出典（.cite）と本文が重なっていないか
  問題のあったページの番号と見出しを出す。なければ「OK」。
*/
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const src = process.argv[2];
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.goto("file://" + path.resolve(src));
  await page.waitForTimeout(300);
  const res = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll("section.slide").forEach((s, i) => {
      const r = s.getBoundingClientRect();
      const h1 = (s.querySelector("h1") || {}).textContent || "";
      const probs = [];
      if (s.scrollHeight > s.clientHeight + 1) probs.push(`縦に${s.scrollHeight - s.clientHeight}pxはみ出し`);
      if (s.scrollWidth > s.clientWidth + 1) probs.push(`横に${s.scrollWidth - s.clientWidth}pxはみ出し`);
      const cite = s.querySelector(".cite, .refs");
      const citeTop = cite ? cite.getBoundingClientRect().top : r.bottom - 18;
      let maxBottom = 0;
      s.querySelectorAll("*").forEach((el) => {
        if (el.closest(".cite, .refs, .foot, .refs-legend")) return;
        if (getComputedStyle(el).position === "absolute") return;
        const b = el.getBoundingClientRect();
        if (b.height === 0) return;
        if (b.right > r.right + 1) probs.push(`右にはみ出し: <${el.tagName.toLowerCase()} class="${el.className.baseVal ?? el.className}">`);
        maxBottom = Math.max(maxBottom, b.bottom);
      });
      if (maxBottom > citeTop + 1) probs.push(`本文が出典と ${Math.round(maxBottom - citeTop)}px 重なる`);
      if (cite && cite.getBoundingClientRect().top < r.top + 60) probs.push("出典が長すぎる");
      if (probs.length) out.push(`p${i + 1} ${h1.trim().slice(0, 30)}: ${[...new Set(probs)].slice(0, 4).join(" / ")}`);
    });
    return { n: document.querySelectorAll("section.slide").length, out };
  });
  console.log(`${src}: ${res.n}枚`);
  console.log(res.out.length ? res.out.join("\n") : "OK");
  await browser.close();
})();
