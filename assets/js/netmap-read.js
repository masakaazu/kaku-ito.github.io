/*
  ネットワーク全体図の「読み物」（common/netmap-read.html）。
  1つのシナリオの手順を上から順に並べ、封筒の中身（区間ごとの欄の値、前の区間から変わった欄に印）と
  障害（途中から先の手順と切り分け）を地図なしで読めるようにする。印刷にも向く。
*/
(() => {
  "use strict";
  const root = document.querySelector(".nm-read");
  if (!root) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const q = new URLSearchParams(location.search);
  const state = { id: q.get("s") || "web", ip: q.get("ip") === "6" ? 6 : 4, data: null, names: new Map() };
  const sel = root.querySelector("#nm-read-scenario");

  const ROWS = [["dmac", "宛先MAC"], ["smac", "送信元MAC"], ["sip", "送信元IP"], ["dip", "宛先IP"], ["ttl", null], ["sport", "送信元ポート"], ["dport", "宛先ポート"]];
  const val = (v) => (Array.isArray(v) ? v[state.ip === 4 ? 0 : 1] : v);
  const ok = (s) => !s.ip || s.ip === state.ip;
  const name = (id) => state.names.get(id) || id;

  const pkTable = (pk) => {
    if (!pk || !pk.length) return "";
    const keys = ROWS.map(([k]) => k);
    pk.forEach((c) => Object.keys(c).forEach((k) => { if (k !== "seg" && k !== "note" && !keys.includes(k)) keys.push(k); }));
    const rows = keys.filter((k) => pk.some((c) => val(c[k]) != null));
    const label = (k) => { const r = ROWS.find(([x]) => x === k); return r ? (r[1] ?? (state.ip === 4 ? "TTL" : "ホップリミット")) : k; };
    let h = '<div class="nm-pkt"><table class="nm-pkt-table"><thead><tr><th></th>';
    pk.forEach((c) => { h += `<th scope="col">${esc(name(c.seg[0]))}<span>→</span>${esc(name(c.seg[1]))}</th>`; });
    h += "</tr></thead><tbody>";
    rows.forEach((k) => {
      h += `<tr><th scope="row">${esc(label(k))}</th>`;
      pk.forEach((c, j) => {
        const v = val(c[k]), p = j ? val(pk[j - 1][k]) : undefined;
        h += `<td${j && v != null && p != null && v !== p ? ' class="is-chg"' : ""}>${v == null ? "" : esc(v)}</td>`;
      });
      h += "</tr>";
    });
    h += "</tbody></table>";
    const notes = pk.map((c) => val(c.note)).filter(Boolean);
    if (notes.length) h += `<p class="nm-pkt-note">${notes.map(esc).join("　")}</p>`;
    return `${h}</div>`;
  };
  const stepLi = (s, k, pre = "st") => `<li id="${pre}-${k + 1}"${s.bad ? ' class="is-bad"' : ""}><p>${esc(s.t)}</p><p class="nm-read-path">${s.path.map((id) => esc(name(id))).join(" → ")}</p>${pkTable(s.pk)}</li>`;

  const render = () => {
    const d = state.data;
    document.title = `ネットワーク全体図（読み物）｜${d.title}`;
    root.querySelector("[data-title]").textContent = d.title;
    root.querySelector("[data-lead]").textContent = d.lead;
    root.querySelector("[data-back]").href = `netmap.html?s=${encodeURIComponent(d.id)}`;
    // はしご図の行を押したら、その手順の説明へ飛ぶ
  root.addEventListener("click", (e) => {
    const r = e.target.closest(".nm-ld-row");
    if (!r) return;
    const box = r.closest("[data-fault-ladder]");
    const start = box ? Number(box.nextElementSibling.getAttribute("start")) : 1;
    const id = box ? `f-${box.dataset.faultLadder}-${Number(r.dataset.k) + start}` : `st-${Number(r.dataset.k) + 1}`;
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  root.querySelectorAll("[data-ip]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.ip) === state.ip)));
    const list = d.steps.filter(ok);
    root.querySelector("[data-steps]").innerHTML = list.map((s, k) => stepLi(s, k)).join("");
    const L = window.NetmapLadder, time = d.geo ? L.timing(d) : null;
    const ladder = (steps, at, start) => L.svg({ devices: d.devices, zones: d.zones, steps, at, start, colW: 46, time });
    root.querySelector("[data-ladder]").innerHTML = ladder(list, "", 1);
    const tot = root.querySelector("[data-ladder-total]");
    if (time) {
      const all = list.map((s) => time.step(s));
      tot.hidden = false;
      tot.innerHTML = `伝わる時間の目安：全体で約 <b>${L.fmtMs(all.reduce((a, t) => a + t.ms, 0))} ms</b>、遠い地点の間を <b>${all.reduce((a, t) => a + t.far, 0)}</b> 回わたる（光ファイバーの中を進む時間だけ。1 km あたり 5 マイクロ秒、道のりは直線距離の1.5倍。処理や混雑の時間は入れていない）。右の数字は、その手順で増える時間とここまでの合計（ms）。`;
    } else tot.hidden = true;
    // IPv4 と IPv6 で違う手順：共通の手順のあいだに入る、版ごとの手順のまとまりを左右に並べる
    const diff = [];
    let cur = null, prevCommon = null;
    const no = { 4: 0, 6: 0 };
    d.steps.forEach((s) => {
      if (!s.ip) { no[4]++; no[6]++; prevCommon = s; cur = null; return; }
      no[s.ip]++;
      if (!cur) { cur = { after: prevCommon, 4: [], 6: [] }; diff.push(cur); }
      cur[s.ip].push({ s, n: no[s.ip] });
    });
    const side = (xs, v) => xs.length ? `<ol class="nm-read-steps">${xs.map(({ s, n }) => `<li value="${n}"><p>${esc(s.t)}</p><p class="nm-read-path">${s.path.map((id) => esc(name(id))).join(" → ")}</p></li>`).join("")}</ol>` : `<p class="nm-read-path">（IPv${v} では、この所に手順はない）</p>`;
    root.querySelector("[data-diff-sec]").hidden = !diff.length;
    root.querySelector("[data-diff]").innerHTML = diff.map((g) => `<div class="nm-diff">
      <p class="nm-diff-after">${g.after ? `「${esc(g.after.t.length > 40 ? g.after.t.slice(0, 40) + "…" : g.after.t)}」のあと` : "最初"}</p>
      <div class="nm-diff-cols"><div><h3>IPv4</h3>${side(g[4], 4)}</div><div><h3>IPv6</h3>${side(g[6], 6)}</div></div></div>`).join("");
    const fs = d.faults || [];
    root.querySelector("[data-faults-sec]").hidden = !fs.length;
    root.querySelector("[data-faults]").innerHTML = fs.map((f) => {
      const startAt = d.steps.slice(0, f.after).filter(ok).length;
      return `<article class="nm-read-fault"><h3>${esc(f.l)}</h3>
        <p class="nm-read-path">壊れている所：${esc(name(f.at))}。ふつうの手順の ${startAt} 番目のあとから：</p>
        <div class="nm-ld-wrap is-read" data-fault-ladder="${esc(f.id)}">${ladder(f.steps.filter(ok).map((s, i, a) => ({ ...s, bad: true, last: i === a.length - 1 })), f.at, startAt + 1)}</div>
        <ol class="nm-read-steps" start="${startAt + 1}">${f.steps.filter(ok).map((s, k) => stepLi({ ...s, bad: true }, k + startAt, `f-${f.id}`)).join("")}</ol>
        ${f.check ? `<p class="nm-check"><b>切り分け</b>${esc(f.check)}</p>` : ""}</article>`;
    }).join("");
    const srcs = [...(d.sources || []), ...((d.geo && d.geo.sources) || [])];
    root.querySelector("[data-src]").innerHTML = srcs.map((x) => `<li><a href="${esc(x.href)}" target="_blank" rel="noopener">${esc(x.label)}</a></li>`).join("");
    history.replaceState(null, "", `?s=${encodeURIComponent(d.id)}&ip=${state.ip}`);
  };

  const load = async (id) => {
    state.data = await (await fetch(`netmap/${id}.json`)).json();
    state.names = new Map();
    const walk = (n) => { if (n.l) state.names.set(n.id, n.l); (n.c || []).forEach(walk); };
    state.data.devices.forEach(walk);
    render();
  };

  root.querySelectorAll("[data-ip]").forEach((b) => b.addEventListener("click", () => { state.ip = Number(b.dataset.ip); render(); }));
  root.querySelector("[data-print]").addEventListener("click", () => window.print());
  sel.addEventListener("change", () => load(sel.value));

  (async () => {
    try {
      const index = await (await fetch("netmap/index.json")).json();
      sel.innerHTML = index.scenarios.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join("");
      if (!index.scenarios.some((s) => s.id === state.id)) state.id = index.scenarios[0].id;
      sel.value = state.id;
      await load(state.id);
    } catch (error) {
      console.error("[netmap-read]", error);
      root.querySelector("[data-title]").textContent = "データを読み込めませんでした。";
    }
  })();
})();
