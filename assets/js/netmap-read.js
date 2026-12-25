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
  const stepLi = (s) => `<li${s.bad ? ' class="is-bad"' : ""}><p>${esc(s.t)}</p><p class="nm-read-path">${s.path.map((id) => esc(name(id))).join(" → ")}</p>${pkTable(s.pk)}</li>`;

  const render = () => {
    const d = state.data;
    document.title = `ネットワーク全体図（読み物）｜${d.title}`;
    root.querySelector("[data-title]").textContent = d.title;
    root.querySelector("[data-lead]").textContent = d.lead;
    root.querySelector("[data-back]").href = `netmap.html?s=${encodeURIComponent(d.id)}`;
    root.querySelectorAll("[data-ip]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.ip) === state.ip)));
    root.querySelector("[data-steps]").innerHTML = d.steps.filter(ok).map(stepLi).join("");
    const fs = d.faults || [];
    root.querySelector("[data-faults-sec]").hidden = !fs.length;
    root.querySelector("[data-faults]").innerHTML = fs.map((f) => {
      const startAt = d.steps.slice(0, f.after).filter(ok).length;
      return `<article class="nm-read-fault"><h3>${esc(f.l)}</h3>
        <p class="nm-read-path">壊れている所：${esc(name(f.at))}。ふつうの手順の ${startAt} 番目のあとから：</p>
        <ol class="nm-read-steps" start="${startAt + 1}">${f.steps.filter(ok).map((s) => stepLi({ ...s, bad: true })).join("")}</ol>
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
