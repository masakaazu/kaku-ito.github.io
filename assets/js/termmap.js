/*
  用語マップ（ap/termmap.html）

  - termmap.json（tools/termmap/build.mjs が用語集 md から作る）を1回だけ読む
  - 資格ごとの違い（資格名・大分類の名前）は termmap.json の meta に入っている（ないときは応用情報の3系）
  - 表示は2種類（meta.tree がある資格は3種類）
    つながり    … 選んだ用語を真ん中に置き、関連用語を周りに最大26個並べる。点をタップするとその用語が新しい中心になる
    分野の全体  … 1分野の用語をすべて1枚に並べる。点をタップすると、その用語とつながる用語だけが浮かび上がる
    立体        … 用語→グループ→中分類→小分野→大分類を高さの段にした立体（assets/js/termmap3d.js、選んだときだけ読む）
  - 関連は3種類：説明に出てくる用語（太線）／同じグループの用語（細線）／この用語を説明に使っている用語（点線）
  - termmap.html?t=用語名 で、その用語を中心に開く（用語集の「マップで見る」から来るときの形）。?f=分野番号 を付けると分野の全体で開く
  - 見た目は assets/css/termmap.css、グラフの動きは d3（d3-force）
*/
(() => {
  const main = document.querySelector(".termmap");
  if (!main) return;

  const MAX = 26; // つながり表示で周りに出す用語の数
  // 大分類（系）の名前と灰色の濃さ。meta.majors があればそれを使う（濃さの段は CSS の --tm-k0〜）
  let KEI = ["テクノロジ系", "マネジメント系", "ストラテジ系"];
  const KEI_COLOR = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => `var(--tm-k${k})`);
  const LABEL = [
    ["m", "意味"],
    ["a", "たとえ"],
    ["p", "ポイント"],
    ["x", "例"],
    ["w", "語の意味"],
    ["o", "注"],
    ["c", "要確認"],
  ];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const $ = (sel) => main.querySelector(sel);
  const panel = $(".termmap-panel");
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  let T = [];
  let G = [];
  let F = {};
  let byName = new Map();
  let meta = null;
  const loose = (s) => String(s).replace(/ (?=[^\x00-\x7f])|(?<=[^\x00-\x7f]) /g, "");
  let byLoose = new Map(); // 半角スペースを抜いた名前・別名 → 番号（?t= で来た名前の書き方が少し違っても開けるように）
  const find = (name) => (name == null ? undefined : byName.get(name) ?? byLoose.get(loose(name)));
  let back = [];
  let center = -1; // いま説明を出している用語
  let onlyField = ""; // 分野で絞る（"" は全分野）
  let view = "focus"; // "focus"（つながり）／"field"（分野の全体）

  /* ---------- 文字の整形 ---------- */

  // **太字**・`コード`・[[用語]]・[[用語|文の中の書き方]] だけを HTML にする
  const unesc = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const rich = (text) =>
    escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[\[([^\]]+)\]\]/g, (m, inner) => {
        let raw = unesc(inner);
        let shown = inner;
        // 名前に「|」を含む用語（show running-config | include …）もあるので、まず全体を名前として探す
        if (!byName.has(raw) && raw.includes("|")) {
          const k = raw.indexOf("|");
          shown = escapeHtml(raw.slice(k + 1));
          raw = raw.slice(0, k);
        }
        const i = byName.get(raw);
        return i == null ? shown : `<a class="term-link" href="?t=${encodeURIComponent(raw)}" data-id="${i}">${shown}</a>`;
      });

  const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const norm = (s) => toHira((s || "").normalize("NFKC").toLowerCase());
  const fieldsOf = (i) => [...new Set(T[i].s.map((s) => String(s.f)))];
  const inField = (i, f = onlyField) => !f || fieldsOf(i).includes(f);
  const labelOf = (i) => (T[i].n.length > 14 ? `${T[i].n.slice(0, 13)}…` : T[i].n);

  /* ---------- 関連用語 ---------- */

  const neighbours = (c) => {
    const rel = new Map(); // 番号 → "mention" | "group" | "back"
    T[c].m.forEach((j) => rel.set(j, "mention"));
    T[c].g.forEach((gi) => G[gi][2].forEach((j) => j !== c && !rel.has(j) && rel.set(j, "group")));
    back[c].forEach((j) => !rel.has(j) && rel.set(j, "back"));
    const order = { mention: 0, group: 1, back: 2 };
    return [...rel.entries()].sort((a, b) => order[a[1]] - order[b[1]]).slice(0, MAX);
  };

  /* ---------- マップの土台 ---------- */

  const canvas = $(".termmap-canvas");
  const svgEl = $(".termmap-svg");
  const svg = d3.select(svgEl);
  const root = svg.append("g");
  const gLinks = root.append("g");
  const gNodes = root.append("g");
  let W = 0;
  let H = 0;
  const measure = () => {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    svg.attr("viewBox", [0, 0, W, H]);
  };
  measure();

  // 拡大しても点と文字の大きさは変えない（間だけが広がるので、混んだところも読める）
  let zk = 1;
  const placeNodes = () => gNodes.selectAll("g.node").attr("transform", (d) => `translate(${d.x},${d.y}) scale(${1 / zk})`);
  const zoom = d3
    .zoom()
    .scaleExtent([0.2, 4])
    .on("zoom", (e) => {
      root.attr("transform", e.transform);
      zk = e.transform.k;
      placeNodes();
      svgEl.classList.toggle("is-zoomed", e.transform.k >= 1.6);
    });
  svg.call(zoom).on("dblclick.zoom", null);

  // 画面の広さに合わせて点どうしの間を変える（スマホで詰め、広い画面では広げてマップ全体を使う）
  const spread = () => Math.max(0.6, Math.min(1.5, Math.min(W, H) / 440));

  const sim = d3
    .forceSimulation()
    .force("charge", d3.forceManyBody())
    .force("link", d3.forceLink().id((d) => d.id))
    .force("collide", d3.forceCollide())
    .force("x", d3.forceX())
    .force("y", d3.forceY())
    .on("tick", () => {
      gLinks
        .selectAll("line")
        .attr("x1", (d) => d.source.x)
        .attr("y1", (d) => d.source.y)
        .attr("x2", (d) => d.target.x)
        .attr("y2", (d) => d.target.y);
      placeNodes();
    });

  const nodeOf = new Map(); // 番号 → 点（位置を覚えておき、組み替えても残る点はそのまま動かす）
  let shown = new Set();

  // 点と線を描く（両方の表示で共通）。nodes/links は d3 の形
  const paint = (nodes, links) => {
    const linkKey = (d) => `${d.source.id ?? d.source}-${d.target.id ?? d.target}`;
    const L = gLinks.selectAll("line").data(links, linkKey);
    L.exit().remove();
    L.enter().append("line");
    gLinks.selectAll("line").attr("class", (d) => `is-${d.kind}`);

    const N = gNodes.selectAll("g.node").data(nodes, (d) => d.id);
    N.exit().remove();
    const enter = N.enter()
      .append("g")
      .attr("class", "node")
      .attr("tabindex", 0)
      .attr("role", "button")
      .on("click", (e, d) => tap(d.id))
      .on("keydown", (e, d) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          tap(d.id);
        }
      })
      .call(
        d3
          .drag()
          .on("start", (e, d) => {
            if (!e.active) sim.alphaTarget(0.2).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on("drag", (e, d) => {
            d.fx = e.x;
            d.fy = e.y;
          })
          .on("end", (e, d) => {
            if (!e.active) sim.alphaTarget(0);
            if (!(view === "focus" && d.id === center)) d.fx = d.fy = null;
          })
      );
    enter.append("circle");
    enter.append("text").attr("text-anchor", "middle");
    return gNodes.selectAll("g.node");
  };

  const settle = (alpha) => {
    if (reduceMotion) {
      sim.alpha(1).stop();
      for (let k = 0; k < 300; k += 1) sim.tick();
      sim.on("tick")();
    } else {
      sim.alpha(alpha).restart();
    }
  };

  /* ---------- つながり表示 ---------- */

  const drawFocus = (c, from) => {
    svgEl.classList.remove("has-pick");
    const nb = neighbours(c);
    const ids = [c, ...nb.map(([j]) => j)];
    const origin = (from != null && nodeOf.get(from)) || { x: W / 2, y: H / 2 };
    const nodes = ids.map((id) => {
      let n = nodeOf.get(id);
      if (!n) nodeOf.set(id, (n = { id }));
      if (!shown.has(id) || n.x == null) {
        n.x = origin.x + (Math.random() - 0.5) * 40;
        n.y = origin.y + (Math.random() - 0.5) * 40;
      }
      n.fx = n.fy = null;
      n.r = id === c ? 16 : 7 + Math.min(6, Math.sqrt(back[id].length + T[id].m.length));
      return n;
    });
    const cn = nodeOf.get(c);
    cn.fx = W / 2;
    cn.fy = H / 2;
    shown = new Set(ids);

    const set = new Set(ids);
    const links = nb.map(([j, kind]) => ({ source: c, target: j, kind }));
    nb.forEach(([a]) => T[a].m.forEach((b) => b !== c && set.has(b) && links.push({ source: a, target: b, kind: "cross" })));

    const all = paint(nodes, links);
    all
      .classed("is-center", (d) => d.id === c)
      .classed("is-picked", false)
      .classed("is-near", false)
      .classed("is-other", (d) => d.id !== c && !inField(d.id))
      .attr("aria-label", (d) => T[d.id].n);
    all.select("circle").attr("r", (d) => d.r).attr("fill", (d) => (d.id === c ? "var(--tm-center)" : KEI_COLOR[T[d.id].k]));
    all
      .select("text")
      .classed("is-quiet", false)
      .text((d) => (d.id === c ? T[d.id].n : labelOf(d.id)))
      .attr("dy", (d) => (d.id === c ? "2.2em" : "1.8em"));
    all.filter((d) => d.id === c).raise();

    const k = spread();
    sim.force("charge").strength(-260 * k).distanceMax(Infinity);
    sim.force("link").distance((l) => (l.kind === "cross" ? 150 : 110) * k).strength((l) => (l.kind === "cross" ? 0.05 : 0.5));
    sim.force("collide").radius((d) => d.r + Math.min(60, labelOf(d.id).length * 7) / 2).strength(0.7);
    sim.force("x").x(W / 2).strength(0.04);
    sim.force("y").y(H / 2).strength(0.06);
    sim.nodes(nodes);
    sim.force("link").links(links);
    settle(0.9);
    svg.call(zoom.transform, d3.zoomIdentity);
  };

  /* ---------- 分野の全体 ---------- */

  let fieldShown = ""; // いま全体を出している分野
  let fieldLinks = [];

  const drawField = (f) => {
    const ids = T.map((t, i) => i).filter((i) => inField(i, f));
    const set = new Set(ids);
    // 線：説明に出てくる用語（同じ分野どうし）＋同じグループ（グループの先頭の用語から放射状に）
    const seen = new Set();
    const links = [];
    const add = (a, b, kind) => {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (a === b || seen.has(key)) return;
      seen.add(key);
      links.push({ source: a, target: b, kind });
    };
    ids.forEach((a) => T[a].m.forEach((b) => set.has(b) && add(a, b, "mention")));
    G.forEach(([, gf, members]) => {
      if (String(gf) !== f) return;
      const inside = members.filter((j) => set.has(j));
      inside.slice(1).forEach((j) => add(inside[0], j, "group"));
    });
    fieldLinks = links;

    const degree = new Map(ids.map((i) => [i, 0]));
    links.forEach((l) => {
      degree.set(l.source, degree.get(l.source) + 1);
      degree.set(l.target, degree.get(l.target) + 1);
    });
    // 名前を出すのは、つながりの多い上位の用語だけ（拡大するか、選ぶと全部出る）
    const ranked = [...ids].sort((a, b) => degree.get(b) - degree.get(a));
    const loud = new Set(ranked.slice(0, Math.max(25, Math.round(ids.length * 0.15))));

    const fresh = fieldShown !== f;
    const nodes = ids.map((id) => {
      let n = nodeOf.get(id);
      if (!n) nodeOf.set(id, (n = { id }));
      if (fresh || n.x == null) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * Math.min(W, H) * 0.4;
        n.x = W / 2 + Math.cos(a) * r;
        n.y = H / 2 + Math.sin(a) * r;
      }
      n.fx = n.fy = null;
      n.r = 4 + Math.min(8, Math.sqrt(degree.get(id)) * 1.6);
      return n;
    });
    shown = new Set(ids);
    fieldShown = f;

    const all = paint(nodes, links);
    all
      .classed("is-center", false)
      .classed("is-other", false)
      .attr("aria-label", (d) => T[d.id].n);
    all.select("circle").attr("r", (d) => d.r).attr("fill", (d) => KEI_COLOR[T[d.id].k]);
    all
      .select("text")
      .text((d) => labelOf(d.id))
      .attr("dy", (d) => `${(d.r + 11) / 12}em`)
      .classed("is-quiet", (d) => !loud.has(d.id));

    sim.force("charge").strength(-40).distanceMax(260);
    sim.force("link").distance((l) => (l.kind === "group" ? 30 : 55)).strength((l) => (l.kind === "group" ? 0.4 : 0.15));
    sim.force("collide").radius((d) => d.r + 3).strength(0.8);
    sim.force("x").x(W / 2).strength(0.05);
    sim.force("y").y(H / 2).strength(0.05);
    sim.nodes(nodes);
    sim.force("link").links(links);

    // 一度落ち着かせてから全体が入る大きさにする（数百語あるので、動かしながらだと重い）
    if (fresh) {
      sim.alpha(1).stop();
      for (let k = 0; k < 220; k += 1) sim.tick();
      sim.on("tick")();
      fit(nodes);
    }
    highlight(center);
  };

  const fit = (nodes, { animate = false, maxScale = 2 } = {}) => {
    if (!nodes.length) return;
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const pad = 40;
    const k = Math.min(maxScale, (W - pad * 2) / Math.max(1, x1 - x0), (H - pad * 2) / Math.max(1, y1 - y0));
    const t = d3.zoomIdentity.translate(W / 2 - (k * (x0 + x1)) / 2, H / 2 - (k * (y0 + y1)) / 2).scale(k);
    if (animate && !reduceMotion) svg.transition().duration(600).call(zoom.transform, t);
    else svg.call(zoom.transform, t);
  };

  // 分野の全体で、選んだ用語とつながる用語だけを浮かび上がらせる
  // zoomIn のときは、その用語とつながる用語が画面いっぱいに入るまで寄る
  const highlight = (c, zoomIn = false) => {
    const all = gNodes.selectAll("g.node");
    if (view !== "field" || c < 0 || !shown.has(c)) {
      svgEl.classList.remove("has-pick");
      all.classed("is-picked", false).classed("is-near", false);
      gLinks.selectAll("line").classed("is-near", false);
      return;
    }
    const near = new Set([c]);
    fieldLinks.forEach((l) => {
      const a = l.source.id ?? l.source;
      const b = l.target.id ?? l.target;
      if (a === c) near.add(b);
      if (b === c) near.add(a);
    });
    svgEl.classList.add("has-pick");
    if (zoomIn) fit([...near].map((i) => nodeOf.get(i)), { animate: true, maxScale: 2.4 });
    all.classed("is-picked", (d) => d.id === c).classed("is-near", (d) => near.has(d.id));
    all.filter((d) => near.has(d.id)).raise();
    gLinks.selectAll("line").classed("is-near", (d) => (d.source.id ?? d.source) === c || (d.target.id ?? d.target) === c);
  };

  new ResizeObserver(() => {
    measure();
    if (center < 0) return;
    sim.force("x").x(W / 2);
    sim.force("y").y(H / 2);
    if (view === "focus") {
      const cn = nodeOf.get(center);
      cn.fx = W / 2;
      cn.fy = H / 2;
      sim.alpha(0.4).restart();
    } else if (refit) {
      fit(sim.nodes());
    }
    refit = false;
  }).observe(canvas);

  /* ---------- 全画面 ---------- */

  // マップだけを画面いっぱいに出す。iPhone の Safari は要素の全画面に対応していないので、CSS で画面全体に広げる。
  // 対応しているブラウザ（PC・Android）では、ブラウザ自体も全画面にする
  let refit = false;
  const fullButton = $("[data-full]");
  const peek = $(".termmap-peek");
  const isFull = () => main.classList.contains("is-full");
  const setFull = (on) => {
    if (on === isFull()) return;
    main.classList.toggle("is-full", on);
    document.documentElement.classList.toggle("termmap-locked", on);
    fullButton.setAttribute("aria-pressed", String(on));
    fullButton.setAttribute("aria-label", on ? "全画面を閉じる" : "マップを全画面で表示");
    fullButton.title = on ? "全画面を閉じる" : "全画面";
    refit = view === "field";
    if (on) {
      showPeek(center);
      const el = document.documentElement;
      if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {});
    } else {
      peek.hidden = true;
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }
  };
  fullButton.addEventListener("click", () => setFull(!isFull()));
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && isFull()) setFull(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isFull()) setFull(false);
  });

  // 全画面では説明パネルが見えないので、選んだ用語の名前と意味を下に小さく出す
  const showPeek = (c) => {
    if (!isFull() || c < 0) return;
    const t = T[c];
    const s = t.s.find((x) => x.m) || t.s[0];
    peek.innerHTML = `<p class="termmap-peek-name">${escapeHtml(t.n)}${t.y ? `<small>${escapeHtml(t.y)}</small>` : ""}</p>${
      s && s.m ? `<p class="termmap-peek-text">${rich(s.m).replace(/<a [^>]*>|<\/a>/g, "")}</p>` : ""
    }<button type="button" class="termmap-peek-more">説明を全部見る</button>`;
    peek.hidden = false;
  };
  peek.addEventListener("click", (e) => {
    if (e.target.closest(".termmap-peek-more")) setFull(false);
  });

  /* ---------- 説明パネル ---------- */

  const chips = (ids) =>
    `<div class="termmap-chips">${ids
      .map((j) => `<button type="button" data-id="${j}" style="--c:${KEI_COLOR[T[j].k]}">${escapeHtml(T[j].n)}</button>`)
      .join("")}</div>`;

  const showPanel = (c) => {
    const t = T[c];
    const fieldNos = [...new Set(t.s.map((s) => s.f))];
    const multi = t.s.length > 1;
    let html = `<ul class="termmap-kicker"><li>${KEI[t.k]}</li>${fieldNos
      .map((f) => `<li><a href="field.html?f=${f}">#${f} ${escapeHtml(F[f][0])}</a></li>`)
      .join("")}</ul>`;
    html += `<h2>${escapeHtml(t.n)}${(t.fl || []).map((f) => `<span class="termmap-flag">⚠${escapeHtml(f)}</span>`).join("")}</h2>`;
    if (t.y || t.e) html += `<p class="termmap-sub">${escapeHtml([t.y, t.e].filter(Boolean).join(" ／ "))}</p>`;
    t.s.forEach((s) => {
      html += `<section class="termmap-sec">${multi ? `<h3>${escapeHtml(F[s.f][0])}（${escapeHtml(s.h)}）</h3>` : ""}<dl>`;
      LABEL.forEach(([k, label]) => {
        if (s[k]) html += `<dt>${label}</dt><dd class="${k === "m" ? "is-meaning" : k === "c" ? "is-caution" : ""}">${rich(s[k])}</dd>`;
      });
      (s.r || []).forEach((r) => (html += `<dd>${rich(r)}</dd>`));
      html += "</dl></section>";
    });

    html += `<section class="termmap-rel"><h3>関連用語</h3>`;
    if (t.m.length) html += `<h4>説明の中に出てくる用語</h4>${chips(t.m)}`;
    t.g.forEach((gi) => {
      const ids = G[gi][2].filter((j) => j !== c);
      if (ids.length) html += `<h4>同じグループ「${escapeHtml(G[gi][0])}」（${escapeHtml(F[G[gi][1]][0])}）</h4>${chips(ids)}`;
    });
    if (back[c].length) {
      html += `<h4>この用語を説明に使っている用語</h4>${chips(back[c].slice(0, 60))}`;
      if (back[c].length > 60) html += `<p class="termmap-more">ほか ${back[c].length - 60} 語</p>`;
    }
    if (!t.m.length && !t.g.length && !back[c].length) html += `<p class="termmap-more">つながっている用語はまだありません。</p>`;
    html += "</section>";

    panel.innerHTML = html;
    showPeek(c);
    panel.scrollTop = 0;
  };

  panel.addEventListener("click", (e) => {
    const el = e.target.closest("[data-id]");
    if (!el) return;
    e.preventDefault();
    tap(Number(el.dataset.id));
  });

  /* ---------- たどった道・URL ---------- */

  const trail = [];
  const trailBox = $(".termmap-trail");
  const showTrail = () => {
    const past = trail.slice(0, -1);
    trailBox.innerHTML = past.length
      ? `たどった道：${past.map((j) => `<button type="button" data-id="${j}">${escapeHtml(T[j].n)}</button>`).join("")}`
      : "";
  };
  trailBox.addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    if (b) tap(Number(b.dataset.id));
  });

  const remember = () => {
    try {
      const url = new URL(location.href);
      url.searchParams.set("t", T[center].n);
      if (view === "field" && fieldShown) url.searchParams.set("f", fieldShown);
      else url.searchParams.delete("f");
      if (view === "tree") url.searchParams.set("v", "tree");
      else url.searchParams.delete("v");
      history.replaceState(null, "", url);
    } catch (e) {
      /* URL を書き換えられなくても使える */
    }
  };

  // 用語を選ぶ（点・関連用語・検索・たどった道から）。分野の全体では、その分野の用語ならそのまま浮かび上がらせる
  const tap = (id) => {
    if (!T[id]) return;
    if (view === "field" && !shown.has(id)) setView("focus", false);
    const same = id === center;
    const from = center;
    center = id;
    if (!same) {
      const k = trail.indexOf(id);
      if (k >= 0) trail.splice(k, 1);
      trail.push(id);
      if (trail.length > 9) trail.shift();
      showPanel(id);
      showTrail();
    }
    if (view === "tree") {
      tree.select(id);
    } else if (view === "focus") {
      if (!same || !shown.has(id) || shown.size <= 1) drawFocus(id, from);
    } else {
      highlight(id, true);
    }
    remember();
  };

  // 分野の全体で何もないところをタップすると、選択を外して全体に戻る
  svg.on("click", (e) => {
    if (view !== "field" || e.target !== svgEl) return;
    highlight(-1);
    fit(sim.nodes(), { animate: true });
  });

  /* ---------- 表示の切り替え ---------- */

  let modeButtons = [...main.querySelectorAll("[data-mode]")];
  const setView = (next, redraw = true) => {
    const was = view;
    view = next;
    main.dataset.view = next;
    modeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === next)));
    if (was === "tree" && next !== "tree") tree.hide();
    if (!redraw || center < 0) return;
    if (next === "tree") {
      tree.show();
    } else if (next === "field") {
      // 分野を選んでいなければ、いまの用語の最初の分野
      const f = onlyField || fieldsOf(center)[0];
      if (!onlyField) {
        onlyField = f;
        fieldSelect.value = f;
      }
      drawField(f);
    } else {
      shown = new Set();
      drawFocus(center, null);
    }
    remember();
  };
  modeButtons.forEach((b) => b.addEventListener("click", () => setView(b.dataset.mode)));

  /* ---------- 立体（meta.tree がある資格だけ） ---------- */

  // 中身は assets/js/termmap3d.js。「立体」を選んだときに初めて読む（平面の表示は重くならない）
  const tree = {
    api: null,
    loading: null,
    canUse: () => {
      try {
        return !!document.createElement("canvas").getContext("webgl2");
      } catch (e) {
        return false;
      }
    },
    load() {
      if (!this.loading) {
        this.loading = import(new URL("termmap3d.js", document.querySelector('script[src$="termmap.js"]').src).href).then((mod) =>
          mod.mount({ main, canvas, T, G, F, back, meta, KEI, reduceMotion, escapeHtml, panel, inField, fieldsOf, tap: (id) => tap(id), getCenter: () => center, getField: () => onlyField })
        );
      }
      return this.loading;
    },
    show() {
      main.classList.add("is-tree");
      this.load()
        .then((api) => {
          this.api = api;
          if (view === "tree") api.show(onlyField || fieldsOf(center)[0], center);
        })
        .catch((error) => {
          console.warn("[termmap 3d]", error);
          main.classList.remove("is-tree");
          setView("focus");
        });
    },
    hide() {
      main.classList.remove("is-tree");
      if (this.api) this.api.hide();
    },
    select(id) {
      if (this.api) this.api.select(id, onlyField || fieldsOf(id)[0]);
    },
  };
  const addTreeButton = () => {
    if (!meta || !meta.tree || !tree.canUse()) return;
    const box = main.querySelector(".termmap-mode");
    box.insertAdjacentHTML("beforeend", `<button type="button" data-mode="tree" aria-pressed="false">立体</button>`);
    const b = box.lastElementChild;
    b.addEventListener("click", () => setView("tree"));
    modeButtons = [...main.querySelectorAll("[data-mode]")];
    main.querySelector(".termmap-legend").insertAdjacentHTML("beforeend", `<li data-only="tree"><span class="is-up"></span>上のくくり（用語→グループ→中分類→小分野→大分類）</li>`);
  };

  /* ---------- 検索・分野・ランダム ---------- */

  const q = $("#termmap-q");
  const results = $("#termmap-results");
  let index = [];
  let hits = [];
  let sel = 0;

  const close = () => {
    results.hidden = true;
    q.setAttribute("aria-expanded", "false");
  };
  const search = () => {
    const s = norm(q.value.trim());
    if (!s) return close();
    const scored = [];
    index.forEach((keys, i) => {
      if (!inField(i)) return;
      let best = 99;
      keys.forEach((x, j) => {
        if (!x) return;
        const k = Math.min(j, 2); // 別名は英語と同じ重み
        if (x === s) best = Math.min(best, k);
        else if (x.startsWith(s)) best = Math.min(best, 3 + k);
        else if (x.includes(s)) best = Math.min(best, 6 + k);
      });
      if (best < 99) scored.push([best, T[i].n.length, i]);
    });
    scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    hits = scored.slice(0, 12).map((x) => x[2]);
    sel = 0;
    results.innerHTML = hits.length
      ? hits
          .map(
            (i, k) =>
              `<li role="option" id="termmap-opt-${k}" data-id="${i}" aria-selected="${k === 0}"><span>${escapeHtml(T[i].n)}</span><span class="sub">${escapeHtml(
                [T[i].y, T[i].e].filter(Boolean).join(" / ")
              )}</span></li>`
          )
          .join("")
      : `<li aria-disabled="true"><span class="sub">見つかりませんでした。読み（ひらがな）や英語でも探せます</span></li>`;
    results.hidden = false;
    q.setAttribute("aria-expanded", "true");
  };
  const pick = (i) => {
    close();
    q.value = "";
    q.blur();
    tap(i);
  };
  q.addEventListener("input", search);
  q.addEventListener("keydown", (e) => {
    if (results.hidden || !hits.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      sel = (sel + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
      [...results.children].forEach((li, k) => li.setAttribute("aria-selected", String(k === sel)));
      q.setAttribute("aria-activedescendant", `termmap-opt-${sel}`);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(hits[sel]);
    } else if (e.key === "Escape") close();
  });
  results.addEventListener("mousedown", (e) => {
    const li = e.target.closest("[data-id]");
    if (!li) return;
    e.preventDefault();
    pick(Number(li.dataset.id));
  });
  q.addEventListener("blur", () => setTimeout(close, 120));

  const fieldSelect = $("#termmap-field");
  fieldSelect.addEventListener("change", () => {
    onlyField = fieldSelect.value;
    if (center < 0) return;
    if (view === "tree") {
      if (onlyField && !inField(center)) {
        const p = pool().sort((a, b) => T[b].m.length + back[b].length - (T[a].m.length + back[a].length));
        if (p.length) center = p[0];
        showPanel(center);
      }
      tree.show();
      return;
    }
    if (view === "field") {
      if (!onlyField) return setView("focus");
      drawField(onlyField);
      // いまの用語がその分野にないときは、その分野でつながりの多い用語を選んでおく
      if (!inField(center)) {
        const p = pool().sort((a, b) => T[b].m.length + back[b].length - (T[a].m.length + back[a].length));
        if (p.length) tap(p[0]);
      }
      remember();
    } else {
      drawFocus(center, center);
      if (onlyField && !inField(center)) random();
    }
  });

  // その分野で、つながりの多い用語から（ランダムや分野の切り替えで使う）
  const pool = () => T.map((t, i) => i).filter((i) => inField(i) && T[i].m.length + back[i].length >= 3);
  const random = () => {
    const p = pool();
    if (p.length) tap(p[Math.floor(Math.random() * p.length)]);
  };
  main.querySelector("[data-random]").addEventListener("click", random);

  /* ---------- 読み込み ---------- */

  fetch(main.dataset.src, { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((data) => {
      T = data.terms;
      G = data.groups;
      F = data.fields;
      meta = data.meta || null;
      if (meta && meta.majors) {
        KEI = meta.majors;
        main.dataset.levels = String(meta.majors.length);
      }
      byName = new Map(T.map((t, i) => [t.n, i]));
      byLoose = new Map();
      T.forEach((t, i) => (t.al || []).forEach((a) => !byLoose.has(loose(a)) && byLoose.set(loose(a), i)));
      T.forEach((t, i) => byLoose.set(loose(t.n), i));
      back = T.map(() => []);
      T.forEach((t, i) => t.m.forEach((j) => back[j].push(i)));
      index = T.map((t) => [norm(t.n), norm(t.y), norm(t.e), ...(t.al || []).map(norm)]);
      addTreeButton();
      $("[data-count]").textContent = `全${T.length.toLocaleString()}語`;
      Object.entries(F)
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .forEach(([no, [name]]) => fieldSelect.insertAdjacentHTML("beforeend", `<option value="${no}">#${no} ${escapeHtml(name)}</option>`));

      const params = new URLSearchParams(location.search);
      const want = params.get("t");
      const f = params.get("f");
      const v = params.get("v");
      const start = find(want) ?? byName.get("DNS") ?? 0;
      if (f && F[f]) {
        onlyField = f;
        fieldSelect.value = f;
        center = inField(start) ? start : pool()[0] ?? start;
        trail.push(center);
        showPanel(center);
        setView(v === "tree" && modeButtons.some((b) => b.dataset.mode === "tree") ? "tree" : "field");
      } else if (v === "tree" && modeButtons.some((b) => b.dataset.mode === "tree")) {
        center = start;
        trail.push(center);
        showPanel(center);
        showTrail();
        setView("tree");
      } else {
        main.dataset.view = "focus";
        tap(start);
      }
    })
    .catch((error) => {
      console.warn("[termmap]", error);
      panel.innerHTML = `<p class="termmap-error">用語のデータを読み込めませんでした。電波のある場所でページを開き直してください。</p>`;
    });
})();
