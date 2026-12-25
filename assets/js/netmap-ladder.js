/*
  ネットワーク全体図の「はしご図」（シーケンス図）。
  機器を左から右へ縦の線（ライフライン）に並べ、手順ごとに経路の1区間ずつを矢印で描く（上から下へ時間が進む）。
  全体図（netmap.js）のパネルと読み物（netmap-read.js）の両方が使う。
  NetmapLadder.svg({ devices, zones, steps, at, cur, colW }) → SVG の文字列
    devices: [{ id, l, zone }]（左からの順）／zones: [{ id, label }]／steps: [{ t, path, bad }]
    at: 壊れている機器の id（障害のとき）／cur: 今の手順の番号（強調）／colW: 1列の幅
  手順の行は data-k="<番号>" を持つので、押されたら呼び出し側でその手順へ移れる。
*/
(() => {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const svg = ({ devices, zones = [], steps, at = "", cur = -1, colW = 64, start = 1 }) => {
    // 手順に出てくる機器だけを列にする（順番は devices のまま）
    const used = new Set(steps.flatMap((s) => s.path));
    if (at) used.add(at); // 壊れた機器が経路に出てこない版（IPv4 だけ別の道など）でも、✕を置く線は出す
    const cols = devices.filter((d) => used.has(d.id));
    const x = new Map(cols.map((d, i) => [d.id, 40 + colW / 2 + i * colW]));
    const W = 40 + cols.length * colW + 40;
    const zoneH = 18, headH = Math.min(140, 14 + 9.6 * Math.max(...cols.map((d) => [...d.l].length), 2)), top = zoneH + headH + 6, hopH = 9, gap = 10;
    let y = top, rows = "";
    steps.forEach((s, k) => {
      const hops = [];
      for (let i = 1; i < s.path.length; i++) if (s.path[i] !== s.path[i - 1]) hops.push([s.path[i - 1], s.path[i]]);
      const h = Math.max(1, hops.length) * hopH + gap;
      const cls = ["nm-ld-row", s.bad ? "is-bad" : "", k === cur ? "is-cur" : ""].filter(Boolean).join(" ");
      let g = `<g class="${cls}" data-k="${k}" tabindex="0" role="button" aria-label="手順${k + start}"><title>${esc(`${k + start}. ${s.t}`)}</title>`;
      g += `<rect class="nm-ld-hit" x="0" y="${y - gap / 2}" width="${W}" height="${h}"/>`;
      g += `<text class="nm-ld-num" x="6" y="${y + 6}">${k + start}</text>`;
      if (!hops.length && s.path.length) {
        // 1台の中だけで済む手順は、その機器の上に点を打つ
        g += `<circle class="nm-ld-dot" cx="${x.get(s.path[0])}" cy="${y + 3}" r="3.5"/>`;
      }
      hops.forEach(([a, b], i) => {
        const yy = y + i * hopH + 3, x1 = x.get(a), x2 = x.get(b), dir = x2 > x1 ? 1 : -1;
        g += `<line class="nm-ld-arrow" x1="${x1}" y1="${yy}" x2="${x2 - dir * 5}" y2="${yy + hopH * 0.6}"/>`;
        g += `<path class="nm-ld-head" d="M${x2},${yy + hopH * 0.6}l${-dir * 6},-3.5v7z"/>`;
      });
      if (s.bad && s.last && at && x.has(at)) {
        const yy = y + Math.max(0, hops.length - 1) * hopH + 6;
        g += `<g class="nm-ld-x" transform="translate(${x.get(at)},${yy})"><circle r="7"/><path d="M-3.5,-3.5L3.5,3.5M3.5,-3.5L-3.5,3.5"/></g>`;
      }
      rows += `${g}</g>`;
      y += h;
    });
    const H = y + 6;
    // 区間（自宅LAN・ISP…）の帯
    // 帯に入りきらない名前は、入る長さで切って「…」を付ける（日本語1字≒10px、英数字はその半分）
    const fit = (t, w) => {
      let n = 0, out = "";
      for (const c of t) { n += /[\x20-\x7e]/.test(c) ? 5.5 : 10; if (n > w - 12) return `${out}…`; out += c; }
      return out;
    };
    let zs = "", i = 0;
    while (i < cols.length) {
      let j = i;
      while (j + 1 < cols.length && cols[j + 1].zone === cols[i].zone) j++;
      const z = zones.find((v) => v.id === cols[i].zone);
      const x0 = 40 + i * colW, w = (j - i + 1) * colW;
      zs += `<g class="nm-ld-zone"><rect x="${x0 + 1}" y="0" width="${w - 2}" height="${H}" rx="6"/><text x="${x0 + w / 2}" y="13">${esc(fit(z ? z.label.replace(/[（(].*$/, "") : "", w))}</text></g>`;
      i = j + 1;
    }
    const heads = cols.map((d) => {
      const cx = x.get(d.id), broken = d.id === at ? " is-broken" : "";
      const lab = `<text class="nm-ld-dev${broken}" transform="translate(${cx + 3},${zoneH + headH}) rotate(-60)">${esc(d.l)}</text>`;
      return `${lab}<line class="nm-ld-life${broken}" x1="${cx}" y1="${top - 4}" x2="${cx}" y2="${H - 4}"/>`;
    }).join("");
    return `<svg class="nm-ld" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="はしご図">${zs}${heads}${rows}</svg>`;
  };
  window.NetmapLadder = { svg };
})();
