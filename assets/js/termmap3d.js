/*
  用語マップの「立体」表示（termmap.js が、立体を選んだときにだけ読む）

  - 高さ（y）が「くくりの大きさ」。下から 0 用語 → 1 グループ（md の ###）→ 2 中分類（##）→ 3 小分野 → 4 大分類 → 5 資格名
  - 線：段のあいだは子と親（縦の細い線）／0 段の中は「説明に出てくる」と「同じグループ」／
        1〜3 段の中は、子どうしの「説明に出てくる」線の本数を親どうしの線の太さにまとめたもの
  - 範囲は3つ。どれも「その範囲の木」だけを出す
      1分野     … 選んだ分野の 小分野→中分類→グループ→用語（ほかの分野の点・線は出さない）
      1大分類   … 選んだ分野が入る大分類の 大分類→小分野→中分類→グループ→用語
      くくりだけ … 全分野の 1〜5 段（用語なし）
    「分野で絞る」が全分野のときは、中心の用語の最初の分野の木
  - 用語が2つ以上の分野にあるときは、分野ごとに別の点にする（親が1つに決まり、真下に集まる）
  - ライブラリは 3d-force-graph 1.81.0 と three.js 0.187.0（cdn.jsdelivr.net、版を固定）。
    1.81.0 は中で使う three がすべて 0.187.0 にそろっている（1.80.3 は 0.186.1 と 0.187.0 が混ざる）
*/
const LIB = "https://cdn.jsdelivr.net/npm/3d-force-graph@1.81.0/+esm";
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.187.0/+esm";

const GAP = 80; // 段と段の高さの差
const LV_NAME = ["用語", "グループ", "中分類", "小分野", "大分類", "資格"];
const NODE_VAL = [1.2, 2.5, 4, 7, 11, 14];
const LABEL_H = [8, 9, 12, 15, 19, 22];

export const mount = async (ctx) => {
  const { main, canvas, T, G, F, back, meta, KEI, reduceMotion, escapeHtml, panel } = ctx;
  const [{ default: ForceGraph3D }, THREE] = await Promise.all([import(LIB), import(THREE_URL)]);

  /* ---------- 色（theme.css の値を、three.js が読める rgb にする） ---------- */
  const probe = document.createElement("span");
  probe.style.display = "none";
  main.appendChild(probe);
  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (cssValue) => {
    probe.style.color = cssValue;
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = "#000";
    pen.fillStyle = getComputedStyle(probe).color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
    return `rgb(${r},${g},${b})`;
  };
  let C = {};
  const readColors = () => {
    C = {
      bg: rgb("var(--theme-bg)"),
      heading: rgb("var(--theme-heading)"),
      line: rgb("var(--theme-line)"),
      faint: rgb("var(--theme-faint)"),
      muted: rgb("var(--theme-muted)"),
      accent: rgb("var(--tm-center)"),
      dim: rgb("color-mix(in oklab, var(--theme-line) 60%, var(--theme-bg))"),
      k: KEI.map((_, k) => rgb(`var(--tm-k${k})`)),
    };
  };
  readColors();
  const font = getComputedStyle(main).fontFamily;

  /* ---------- 段の点（全部の分野ぶんを一度だけ作る） ---------- */
  const fieldNos = Object.keys(F).map(Number).sort((a, b) => a - b);
  const majorOf = (f) => F[f][1];
  const up = []; // 1〜5 段の点
  const upById = new Map();
  const addUp = (id, lv, name, extra) => {
    const n = { id, lv, name, ...extra };
    up.push(n);
    upById.set(id, n);
    return n;
  };
  addUp("Q", 5, meta.title || "", { major: -1 });
  KEI.forEach((name, k) => addUp(`m${k}`, 4, name, { major: k, parent: "Q" }));
  fieldNos.forEach((f) => addUp(`f${f}`, 3, `#${f} ${F[f][0]}`, { major: majorOf(f), field: f, parent: `m${majorOf(f)}` }));

  const copies = new Map(); // 用語の番号 → [{ f, group } …]（分野ごとの点）
  T.forEach((t, i) => {
    const seen = new Set();
    t.s.forEach((s) => {
      if (seen.has(s.f)) return;
      seen.add(s.f);
      const sec = `s${s.f}:${s.h}`;
      const grp = `g${s.f}:${s.h}:${s.q || ""}`;
      if (!upById.has(sec)) addUp(sec, 2, s.h, { major: majorOf(s.f), field: s.f, parent: `f${s.f}` });
      if (!upById.has(grp)) addUp(grp, 1, s.q || s.h, { major: majorOf(s.f), field: s.f, parent: sec });
      if (!copies.has(i)) copies.set(i, []);
      copies.get(i).push({ f: s.f, group: grp });
    });
  });
  const termsUnder = new Map(); // 段の点 → その下にある用語の番号
  copies.forEach((list, i) =>
    list.forEach(({ f, group }) => {
      let id = group;
      while (id) {
        if (!termsUnder.has(id)) termsUnder.set(id, new Set());
        termsUnder.get(id).add(i);
        id = upById.get(id).parent;
      }
    })
  );

  // 1〜3 段の中の線：子どうしの「説明に出てくる」線を、親どうしにまとめて数える
  const sums = new Map(); // "a|b" → 本数
  const bump = (a, b) => {
    if (a === b) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    sums.set(key, (sums.get(key) || 0) + 1);
  };
  T.forEach((t, i) =>
    (copies.get(i) || []).forEach((ci) =>
      t.m.forEach((j) => {
        const cj = copies.get(j) || [];
        const same = cj.find((c) => c.f === ci.f);
        if (same) {
          bump(ci.group, same.group);
          bump(upById.get(ci.group).parent, upById.get(same.group).parent);
        } else {
          cj.forEach((c) => bump(`f${ci.f}`, `f${c.f}`));
        }
      })
    )
  );

  /* ---------- 画面 ---------- */
  const box = document.createElement("div");
  box.className = "termmap-3d";
  canvas.insertBefore(box, canvas.querySelector("[data-full]"));
  const wait = document.createElement("p");
  wait.className = "termmap-3d-wait";
  wait.textContent = "立体に並べています…";
  canvas.appendChild(wait);
  const bar = document.createElement("div");
  bar.className = "termmap-3d-bar";
  bar.innerHTML = `
    <div class="termmap-mode" role="group" aria-label="立体で出す範囲">
      <button type="button" data-scope="field" aria-pressed="true">1分野</button>
      <button type="button" data-scope="major" aria-pressed="false">1大分類</button>
      <button type="button" data-scope="all" aria-pressed="false">くくりだけ</button>
    </div>
    <div class="termmap-mode" role="group" aria-label="見る向き">
      <button type="button" data-cam="top">上から</button>
      <button type="button" data-cam="side">横から</button>
      <button type="button" data-cam="near">この用語に寄る</button>
    </div>`;
  canvas.appendChild(bar);

  const graph = new ForceGraph3D(box, { controlType: "orbit" })
    .backgroundColor(C.bg)
    .showNavInfo(false)
    .enableNodeDrag(false)
    .nodeId("id")
    .nodeVal((n) => NODE_VAL[n.lv])
    .nodeResolution(10)
    .nodeOpacity(1)
    .linkOpacity(0.55)
    .nodeLabel(() => "")
    .width(canvas.clientWidth)
    .height(canvas.clientHeight);
  graph.d3Force("charge").strength(-28);
  graph.d3Force("link").strength((l) => (l.k === "up" || l.k === "sum" ? 0 : l.k === "group" ? 0.15 : 0.25)).distance(30);
  // 子を親の真下あたりに寄せる（y は段で決まっているので x・z だけ）
  let simNodes = [];
  const pull = (alpha) =>
    simNodes.forEach((n) => {
      const p = n.par;
      if (!p) return;
      n.vx += (p.x - n.x) * 0.06 * alpha;
      n.vz += (p.z - n.z) * 0.06 * alpha;
    });
  pull.initialize = (ns) => (simNodes = ns);
  graph.d3Force("parent", pull);

  /* ---------- 文字の札 ---------- */
  const sprite = (text, h) => {
    const c = document.createElement("canvas");
    const g = c.getContext("2d");
    const px = 44;
    g.font = `${px}px ${font}`;
    c.width = Math.ceil(g.measureText(text).width) + 12;
    c.height = px + 14;
    g.font = `${px}px ${font}`;
    g.fillStyle = C.heading;
    g.textBaseline = "middle";
    g.fillText(text, 6, c.height / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
    sp.scale.set((h * c.width) / c.height, h, 1);
    sp.position.y = h * 0.9 + 2;
    sp.renderOrder = 2;
    return sp;
  };
  const short = (s) => (s.length > 16 ? `${s.slice(0, 15)}…` : s);

  /* ---------- 組み立て ---------- */
  let scope = "field";
  let curField = fieldNos[0];
  let built = "";
  let nodes = [];
  let byId = new Map();
  let picked = -1;
  let loud = new Set();
  let near = new Set();
  let aimed = false;

  const build = () => {
    const key = `${scope}:${scope === "all" ? "" : scope === "major" ? majorOf(curField) : curField}`;
    if (key === built) return false;
    built = key;
    const want = (f) => (scope === "field" ? f === curField : scope === "major" ? majorOf(f) === majorOf(curField) : false);
    // 段の点も、その範囲の木の分だけ（1分野は小分野が、1大分類は大分類がてっぺん）
    const wantUp = (n) => (scope === "all" ? true : scope === "field" ? n.lv <= 3 && n.field === curField : n.lv <= 4 && n.major === majorOf(curField));
    const keep = new Map(); // 前の位置を引き継ぐ
    nodes.forEach((n) => keep.set(n.id, n));
    nodes = up.filter(wantUp).map((n) => Object.assign(keep.get(n.id) || {}, n, { fy: (n.lv - (scope === "all" ? 1 : 0)) * GAP }));
    const tIds = [];
    copies.forEach((list, i) =>
      list.forEach(({ f, group }) => {
        if (!want(f)) return;
        const id = `t${f}:${i}`;
        tIds.push(id);
        nodes.push(Object.assign(keep.get(id) || {}, { id, lv: 0, ti: i, field: f, major: majorOf(f), parent: group, name: T[i].n, fy: 0 }));
      })
    );
    byId = new Map(nodes.map((n) => [n.id, n]));
    nodes.forEach((n) => {
      n.par = n.parent ? byId.get(n.parent) : null;
      if (n.x == null && n.par && n.par.x != null) {
        n.x = n.par.x + (Math.random() - 0.5) * 20;
        n.z = n.par.z + (Math.random() - 0.5) * 20;
      }
    });
    const links = [];
    nodes.forEach((n) => n.parent && byId.has(n.parent) && links.push({ source: n.id, target: n.parent, k: "up" }));
    // 0 段：説明に出てくる（同じ分野の点どうし）・同じグループ（グループの先頭から放射状）
    const firstOf = new Map();
    const degree = new Map();
    tIds.forEach((id) => {
      const n = byId.get(id);
      T[n.ti].m.forEach((j) => {
        const other = `t${n.field}:${j}`;
        if (byId.has(other)) {
          links.push({ source: id, target: other, k: "mention" });
          degree.set(id, (degree.get(id) || 0) + 1);
          degree.set(other, (degree.get(other) || 0) + 1);
        }
      });
      if (!firstOf.has(n.parent)) firstOf.set(n.parent, id);
      else links.push({ source: firstOf.get(n.parent), target: id, k: "group" });
    });
    // 1〜3 段：まとめた線（多いものから。細かすぎる線は出さない）
    const sumLinks = [...sums.entries()]
      .map(([key, count]) => [...key.split("|"), count])
      .filter(([a, b, count]) => byId.has(a) && byId.has(b) && (byId.get(a).lv >= 3 || count >= 2))
      .sort((x, y) => y[2] - x[2])
      .slice(0, 220);
    const maxCount = sumLinks.length ? sumLinks[0][2] : 1;
    sumLinks.forEach(([a, b, count]) => links.push({ source: a, target: b, k: "sum", w: 0.3 + 2.2 * Math.sqrt(count / maxCount), count }));
    // 名前を出す点：2 段より上は全部。用語とグループは、つながりの多い上位だけ（選んだ用語のまわりは全部）
    const ranked = tIds.sort((a, b) => (degree.get(b) || 0) - (degree.get(a) || 0));
    loud = new Set(ranked.slice(0, Math.max(25, Math.round(ranked.length * (scope === "field" ? 0.15 : 0.05)))));
    if (scope === "field") nodes.forEach((n) => n.lv === 1 && loud.add(n.id));
    aimed = false;
    wait.hidden = false;
    box.dataset.points = String(nodes.length); // 点の数（確かめるとき用）
    graph
      .warmupTicks(reduceMotion ? 300 : 40)
      .cooldownTicks(reduceMotion ? 0 : 160)
      .graphData({ nodes, links });
    return true;
  };

  const isNear = (n) => picked < 0 || n.lv > 0 || near.has(n.ti);
  const paint = () => {
    graph
      .nodeColor((n) => (n.lv === 0 && n.ti === picked ? C.accent : !isNear(n) ? C.dim : n.lv === 5 ? C.heading : C.k[n.major] || C.muted))
      .nodeThreeObjectExtend(true)
      .nodeThreeObject((n) => {
        const show = n.lv >= 2 || loud.has(n.id) || (picked >= 0 && n.lv === 0 && near.has(n.ti));
        return show ? sprite(short(n.name), LABEL_H[n.lv] * (n.ti === picked ? 1.4 : 1)) : null;
      })
      .linkColor((l) => (l.k === "up" ? C.line : l.k === "sum" ? C.muted : l.k === "group" ? C.line : C.faint))
      .linkWidth((l) => (l.k === "sum" ? l.w : 0))
      .linkVisibility((l) => {
        if (picked < 0 || l.k !== "mention") return true;
        const a = l.source.ti ?? byId.get(l.source)?.ti;
        const b = l.target.ti ?? byId.get(l.target)?.ti;
        return a === picked || b === picked || (near.has(a) && near.has(b));
      });
  };

  /* ---------- 見る向き ---------- */
  const extent = () => {
    const xs = nodes.filter((n) => n.x != null);
    if (!xs.length) return { cx: 0, cz: 0, r: 300, top: 5 * GAP };
    const cx = xs.reduce((s, n) => s + n.x, 0) / xs.length;
    const cz = xs.reduce((s, n) => s + n.z, 0) / xs.length;
    const r = Math.max(150, ...xs.map((n) => Math.hypot(n.x - cx, n.z - cz)));
    return { cx, cz, r, top: Math.max(...xs.map((n) => n.fy ?? 0)) };
  };
  const ms = reduceMotion ? 0 : 900;
  const camera = (kind) => {
    const { cx, cz, r, top } = extent();
    const mid = top / 2;
    // 縦長の画面（スマホ）は横が狭いので、そのぶん離れる
    const d = (r * 1.25 + 80) * Math.max(1, (canvas.clientHeight / Math.max(1, canvas.clientWidth)) * 0.8);
    if (kind === "top") graph.cameraPosition({ x: cx, y: top + d, z: cz + 1 }, { x: cx, y: mid, z: cz }, ms);
    else if (kind === "side") graph.cameraPosition({ x: cx, y: mid, z: cz + d }, { x: cx, y: mid, z: cz }, ms);
    else if (kind === "near") {
      const n = nodes.find((x) => x.lv === 0 && x.ti === picked);
      if (n) graph.cameraPosition({ x: n.x + 70, y: n.y + 60, z: n.z + 90 }, { x: n.x, y: n.y, z: n.z }, ms);
    } else graph.cameraPosition({ x: cx + d * 0.55, y: mid + d * 0.45, z: cz + d * 0.75 }, { x: cx, y: mid * 0.7, z: cz }, ms);
  };
  // 並べ始めたら（最初の一コマで）「並べています」を消し、全体が入る向きにカメラを置く
  // 並び終わったら、まだ自分で回していなければ、広がった全体が入るようにもう一度向け直す
  let moved = false;
  graph.controls().addEventListener("start", () => (moved = true));
  const aim = () => {
    wait.hidden = true;
    if (!aimed) {
      aimed = true;
      moved = false;
      camera("start");
    }
  };
  graph.onEngineTick(aim).onEngineStop(() => {
    aim();
    if (!moved) camera("start");
  });

  /* ---------- タップ ---------- */
  const strongest = (id) =>
    [...sums.entries()]
      .filter(([key]) => key.split("|").includes(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([key, count]) => [key.split("|").find((x) => x !== id), count]);

  // 段の点を選んだとき：その中の用語の数と、つながりの強い相手を出す
  const showUpper = (n) => {
    const inside = [...(termsUnder.get(n.id) || [])];
    const top = inside.sort((a, b) => T[b].m.length + back[b].length - (T[a].m.length + back[a].length)).slice(0, 24);
    const partners = strongest(n.id).filter(([id]) => upById.has(id));
    let html = `<ul class="termmap-kicker"><li>${escapeHtml(LV_NAME[n.lv])}</li>${n.major >= 0 ? `<li>${escapeHtml(KEI[n.major])}</li>` : ""}${
      n.field && n.lv < 3 ? `<li><a href="field.html?f=${n.field}">#${n.field} ${escapeHtml(F[n.field][0])}</a></li>` : ""
    }</ul>`;
    html += `<h2>${escapeHtml(n.name)}</h2><p class="termmap-sub">用語 ${inside.length.toLocaleString()}語</p>`;
    if (partners.length)
      html += `<section class="termmap-rel"><h4>説明のつながりが強い${escapeHtml(LV_NAME[n.lv])}</h4><div class="termmap-chips">${partners
        .map(([id, count]) => `<button type="button" data-node="${escapeHtml(id)}">${escapeHtml(upById.get(id).name)}（${count}本）</button>`)
        .join("")}</div></section>`;
    if (top.length)
      html += `<section class="termmap-rel"><h4>つながりの多い用語</h4><div class="termmap-chips">${top
        .map((j) => `<button type="button" data-id="${j}" style="--c:var(--tm-k${T[j].k})">${escapeHtml(T[j].n)}</button>`)
        .join("")}</div></section>`;
    panel.innerHTML = html;
    panel.scrollTop = 0;
  };
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("[data-node]");
    if (!b || main.dataset.view !== "tree") return;
    const n = byId.get(b.dataset.node) || upById.get(b.dataset.node);
    if (n) {
      showUpper(n);
      if (n.x != null) graph.cameraPosition({ x: n.x + 120, y: n.y + 80, z: n.z + 160 }, { x: n.x, y: n.y, z: n.z }, ms);
    }
  });

  graph.onNodeClick((n) => {
    if (n.lv === 0) ctx.tap(n.ti);
    else showUpper(n);
  });

  const select = (id, f) => {
    if (id == null || id < 0) return;
    const list = copies.get(id) || [];
    if (scope !== "all" && !list.some((c) => (scope === "field" ? c.f === curField : majorOf(c.f) === majorOf(curField)))) {
      curField = list.some((c) => c.f === Number(f)) ? Number(f) : list[0] ? list[0].f : curField;
      build();
    }
    picked = id;
    near = new Set([id, ...T[id].m, ...back[id]]);
    T[id].g.forEach((gi) => G[gi][2].forEach((j) => near.add(j)));
    paint();
  };

  bar.addEventListener("click", (e) => {
    const s = e.target.closest("[data-scope]");
    const c = e.target.closest("[data-cam]");
    if (s) {
      scope = s.dataset.scope;
      bar.querySelectorAll("[data-scope]").forEach((b) => b.setAttribute("aria-pressed", String(b === s)));
      if (build()) paint();
    } else if (c) camera(c.dataset.cam);
  });

  new ResizeObserver(() => {
    if (box.hidden) return;
    graph.width(canvas.clientWidth).height(canvas.clientHeight);
  }).observe(canvas);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    readColors();
    graph.backgroundColor(C.bg);
    paint();
  });

  return {
    show(f, id) {
      box.hidden = bar.hidden = false;
      graph.width(canvas.clientWidth).height(canvas.clientHeight).resumeAnimation();
      if (f) curField = Number(f);
      build();
      select(id, f);
    },
    select,
    hide() {
      box.hidden = bar.hidden = wait.hidden = true;
      graph.pauseAnimation();
    },
  };
};
