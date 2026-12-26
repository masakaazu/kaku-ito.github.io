/*
  ネットワーク全体図（common/netmap.html）の動き

  ■ しくみ
    ・語は木になっている（機器＝段1 → 役割・手順＝段2 → 層とヘッダー＝段3 → 細部＝段4 → ヘッダー図＝段5）。
    ・子の語は、親の箱の中に 1/R の大きさで並べる。だから R 倍に寄るたびに次の段の語がちょうど読める大きさになる。
    ・文字は、その段に入ったあとは画面の上で同じ大きさのまま（拡大しても字だけは大きくならない）。
    ・いまの段より細かい語は隠し、粗い語は薄い見出しとして残す。
  ■ データ
    common/netmap/index.json（シナリオの一覧）と common/netmap/<id>.json。作り方は tools/netmap/build.mjs。
  ■ 端末に覚えること
    最後に見ていたシナリオ・IP の版・倍率・位置だけ（localStorage の netmap:view）。
*/
(() => {
  const R = 2.6;                       // 1段ぶんの倍率
  const LEVELS = 5;
  const FAR_K = 0.3; // これより引くと、機器を隠して日本地図の眺めにする
  const LEVEL_NAMES = ["", "日本地図と機器", "機器と手順", "層とヘッダー", "細部", "ヘッダー図"];
  const PX = [0, 15, 13.5, 13, 12.5, 11.5]; // 段ごとの文字の大きさ（画面の px）
  const STORE = "netmap:view";
  const NS = "http://www.w3.org/2000/svg";

  const root = document.querySelector(".netmap");
  if (!root) return;
  const svgEl = root.querySelector(".nm-svg");
  const canvasBox = root.querySelector(".nm-canvas");
  const panel = root.querySelector(".nm-panel");
  const nowEl = root.querySelector(".nm-now");
  const stepText = root.querySelector(".nm-steps-text");
  const stepCount = root.querySelector(".nm-steps-count");
  const pktBox = root.querySelector(".nm-pkt");
  const faultSel = root.querySelector("#nm-fault");
  const checkBox = root.querySelector(".nm-check");
  const autoBox = root.querySelector("#nm-auto");
  const scenarioSel = root.querySelector("#nm-scenario");

  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  })();

  const state = {
    data: null,
    ip: saved.ip === 6 ? 6 : 4,
    level: 1,
    k: 1,
    sel: null,
    step: -1,
    byId: new Map(),
    nodes: [],
  };

  const kOf = (lv) => Math.pow(R, lv - 1);
  const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
  const unit = (lv) => 1 / kOf(lv);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const el = (name, attrs = {}, parent) => {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };

  /* ---------- 文字の幅を測る ---------- */
  const ctx = document.createElement("canvas").getContext("2d");
  const fontSans = getComputedStyle(document.documentElement).getPropertyValue("--theme-font-sans") || "sans-serif";
  const fontMono = getComputedStyle(document.documentElement).getPropertyValue("--theme-font-mono") || "monospace";
  const textW = (text, px, mono, bold) => {
    ctx.font = `${bold ? 600 : 400} ${px}px ${mono ? fontMono : fontSans}`;
    return ctx.measureText(text).width;
  };

  const valueOf = (n) => n.v ?? (state.ip === 4 ? n.v4 : n.v6);
  const shown = (n) => !n.ip || n.ip === state.ip;

  /* ---------- 並べ方 ---------- */
  const HDR_BIT = 13;   // ヘッダー図の1ビットの幅（段5に入ったときの画面の px）
  const HDR_ROW = 30;

  const headerRows = (hdr) => {
    // フィールドを 32 ビットの行に流し込む。長さ 0（可変）は1行まるごと使う
    const segs = [];
    let row = 0, bit = 0;
    hdr.fields.forEach((f, fi) => {
      let len = f[1];
      if (!len) {
        if (bit) { row += 1; bit = 0; }
        segs.push({ fi, row, bit: 0, len: 32, first: true, variable: true });
        row += 1;
        return;
      }
      let first = true;
      while (len > 0) {
        const take = Math.min(len, 32 - bit);
        segs.push({ fi, row, bit, len: take, first });
        first = false;
        len -= take;
        bit += take;
        if (bit === 32) { row += 1; bit = 0; }
      }
    });
    return { segs, rows: row + (bit ? 1 : 0) };
  };

  const measure = (n) => {
    const lv = n.lv;
    const u = unit(lv);
    if (n.hdr) {
      const hdr = state.data.headers[n.hdr];
      n.hdrLayout = headerRows(hdr);
      n.headW = 32 * HDR_BIT + 2;
      n.headH = 0;
      n.w = (32 * HDR_BIT + 16) * u;
      n.h = (28 + n.hdrLayout.rows * HDR_ROW + 22) * u;
      n.kids = [];
      return;
    }
    const px = PX[lv];
    const label = n.l;
    const val = valueOf(n);
    const lw = textW(label, px, false, true);
    const vw = val ? textW(val, px - 1.5, true) : 0;
    if (lv === 1) {
      n.headW = Math.max(52, lw + 12, vw + 12);
      n.headH = 52 + px * 1.35 + (val ? (px - 1.5) * 1.35 : 0);
    } else {
      n.headW = Math.max(lw, vw) + 26;
      n.headH = px * 1.35 + (val ? (px - 1.5) * 1.35 : 0) + 10;
    }
    n.kids = (n.c || []).filter(shown);
    n.kids.forEach(measure);
    let w = n.headW * u;
    let h = n.headH * u;
    if (n.kids.length) {
      const cu = unit(lv + 1);
      const gap = 12 * cu;
      const pad = 10 * cu;
      const count = n.kids.length;
      const ncol = count <= 2 ? count : Math.ceil(Math.sqrt(count * 1.4));
      const colW = Array(ncol).fill(0);
      const rowH = [];
      n.kids.forEach((c, i) => {
        const col = i % ncol, row = Math.floor(i / ncol);
        colW[col] = Math.max(colW[col], c.w);
        rowH[row] = Math.max(rowH[row] || 0, c.h);
      });
      const gridW = colW.reduce((a, b) => a + b, 0) + gap * (ncol - 1);
      const gridH = rowH.reduce((a, b) => a + b, 0) + gap * (rowH.length - 1);
      n.grid = { ncol, colW, rowH, gap, pad, gridW };
      w = Math.max(w, gridW + pad * 2);
      h = h + gap + gridH + pad;
    }
    n.w = w;
    n.h = h;
  };

  const place = (n, x, y) => {
    n.x = x;
    n.y = y;
    if (!n.kids || !n.kids.length) return;
    const g = n.grid;
    const startX = x + (n.w - g.gridW) / 2;
    let yy = y + n.headH * unit(n.lv) + g.gap;
    let ri = 0;
    for (let i = 0; i < n.kids.length; i += g.ncol) {
      let xx = startX;
      for (let j = 0; j < g.ncol && i + j < n.kids.length; j += 1) {
        const c = n.kids[i + j];
        place(c, xx + (g.colW[j] - c.w) / 2, yy);
        xx += g.colW[j] + g.gap;
      }
      yy += g.rowH[ri] + g.gap;
      ri += 1;
    }
  };

  /* 区間（ゾーン）は左から右へ並べ、line が 1 の区間は次の段（下の行）に続ける。
     機器は区間の中で col（列）と row（0＝上の脇道、1＝本筋）に置く。
     日本地図があるシナリオは、場所（place）ごとにこのまとまりを作り、地図の上の点のそばに置く */
  const GEO_M = 60; // 地図の1目盛り（幅 1000 の地図）を全体図の何単位にするか。機器のまとまりが那覇や東京の街の大きさになる
  const ZPAD = 36, ZHEAD = 56, DGAP = 44, LGAP = 70;

  const layoutBlock = (zonesAll, ox, oy, outZones, outBreaks) => {
    const d = state.data;
    const lines = [...new Set(zonesAll.map((z) => z.line || 0))].sort();
    let y = oy, maxW = 0;
    lines.forEach((line, li) => {
      const zones = zonesAll.filter((z) => (z.line || 0) === line);
      const devsIn = d.devices.filter((v) => zones.some((z) => z.id === v.zone));
      const rowH = [0, 1].map((r) => Math.max(0, ...devsIn.filter((v) => (v.row ?? 1) === r).map((v) => v.h)));
      let x = ox;
      const lineZones = [];
      zones.forEach((z) => {
        const devs = d.devices.filter((v) => v.zone === z.id);
        const ncol = Math.max(...devs.map((v) => v.col)) + 1;
        const colW = Array(ncol).fill(0);
        devs.forEach((v) => { colW[v.col] = Math.max(colW[v.col], v.w); });
        const labelW = textW(z.label, 18, false, true) + 40;
        const inner = colW.reduce((a, b) => a + b, 0) + DGAP * (ncol - 1);
        const width = Math.max(inner + ZPAD * 2, labelW);
        const left = x + (width - inner) / 2;
        devs.forEach((v) => {
          const cx = left + colW.slice(0, v.col).reduce((a, b) => a + b, 0) + DGAP * v.col + colW[v.col] / 2;
          const yTop = y + ZHEAD + ((v.row ?? 1) === 1 && rowH[0] ? rowH[0] + DGAP : 0);
          place(v, cx - v.w / 2, yTop);
          v.place = z.place;
        });
        lineZones.push({ ...z, x, y, w: width });
        x += width;
      });
      const h = ZHEAD + (rowH[0] ? rowH[0] + DGAP : 0) + rowH[1] + ZPAD;
      lineZones.forEach((z) => { z.h = h; outZones.push(z); });
      maxW = Math.max(maxW, x - ox);
      y += h;
      if (li < lines.length - 1) { outBreaks.push(y + LGAP / 2); y += LGAP; }
    });
    return { w: maxW, h: y - oy };
  };

  const geoXY = (lon, lat) => {
    const [x, y] = state.proj([lon, lat]);
    return { x: x * GEO_M, y: y * GEO_M };
  };

  const layout = () => {
    const d = state.data;
    d.devices.forEach(measure);
    state.zones = [];
    state.lineBreaks = [];
    state.places = [];
    if (!d.geo || !state.japan) {
      const size = layoutBlock(d.zones, 0, 0, state.zones, state.lineBreaks);
      state.world = { x: 0, y: 0, w: size.w, h: size.h };
      return;
    }
    const J = state.japan;
    state.proj = d3.geoMercator().scale(J.scale).translate(J.translate);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    d.geo.places.forEach((pl) => {
      const zones = d.zones.filter((z) => z.place === pl.id);
      const size = layoutBlock(zones, 0, 0, [], []); // 大きさだけ先に測る
      const pin = geoXY(pl.lon, pl.lat);
      // まとまりは地図の点の真上に置く（dx・dy は地図の目盛りでのずれ）
      const bx = pin.x + (pl.dx || 0) * GEO_M - size.w / 2;
      const by = pin.y + (pl.dy || 0) * GEO_M - size.h / 2;
      layoutBlock(zones, bx, by, state.zones, state.lineBreaks);
      // 点からまとまりの縁へ引く線の端
      const edge = { x: pin.x, y: pin.y };
      state.places.push({ ...pl, pin, box: { x: bx, y: by, w: size.w, h: size.h }, edge });
      grow(pin.x, pin.y); grow(bx, by); grow(bx + size.w, by + size.h);
    });
    // 地図の文字（左の西ルート、下の那覇の名前）が切れないよう、左と下を広めにあける
    const bw = x1 - x0, bh = y1 - y0;
    const pad = { l: bw * 0.2, r: bw * 0.06, t: bh * 0.06, b: bh * 0.26 }; // 下は左下の層の凡例と那覇の説明が重ならない分も
    state.world = { x: x0 - pad.l, y: y0 - pad.t, w: bw + pad.l + pad.r, h: bh + pad.t + pad.b };
  };

  /* 機器と機器をつなぐ道（線と封筒が通る折れ線）。行が変わるときは行の間のすき間を通る */
  const route = (p, q) => {
    if (Math.abs(p.y - q.y) < 1) return [p, q];
    const lo = Math.min(p.y, q.y), hi = Math.max(p.y, q.y);
    const gapY = (state.lineBreaks || []).find((b) => b > lo && b < hi);
    const my = gapY ?? (p.y + q.y) / 2;
    return [p, { x: p.x, y: my }, { x: q.x, y: my }, q];
  };

  /* 場所をまたぐつながりは、海底ケーブル → 基幹回線 の順に通る */
  const geoPathPts = (fromPlace, toPlace) => {
    const g = state.data.geo;
    // routes に場所の組ごとの道があればそれを使う（from→to の向きに書いた経度・緯度の並び）
    const r = (g.routes || []).find((x) => (x.from === fromPlace && x.to === toPlace) || (x.from === toPlace && x.to === fromPlace));
    if (r) {
      const pts = r.pts.map(([lon, lat]) => geoXY(lon, lat));
      return r.from === fromPlace ? pts : pts.reverse();
    }
    const main = (g.cables || []).find((c) => c.main) || (g.cables || [])[0];
    let mid = [...(main ? main.pts : []), ...(g.backbone ? g.backbone.pts.slice(1) : [])].map(([lon, lat]) => geoXY(lon, lat));
    // 地図の点の並びは沖縄→東京。逆向きなら裏返す（どちらの場所が先かは places の順で決める）
    const order = g.places.map((p) => p.id);
    if (order.indexOf(fromPlace) > order.indexOf(toPlace)) mid = mid.reverse();
    return mid;
  };

  const routeDev = (a, b) => {
    const p = anchor(a), q = anchor(b);
    if (!state.places.length || !a.place || a.place === b.place) return route(p, q);
    const g = geoPathPts(a.place, b.place);
    // 機器から海底ケーブルの陸揚げ地へまっすぐ行き、基幹回線の終わりから相手の機器へまっすぐ入る
    return [p, ...g, q].filter((pt, i, arr) => i === 0 || Math.hypot(pt.x - arr[i - 1].x, pt.y - arr[i - 1].y) > 0.5);
  };

  /* ---------- 描く ---------- */
  // 日本地図・海底ケーブル・基幹回線・場所の点。文字と点は画面の上で同じ大きさ（refresh で合わせる）
  const drawGeo = (g) => {
    const J = state.japan, geo = state.data.geo;
    el("path", { d: J.d, class: "nm-land", transform: `scale(${GEO_M})` }, g);
    const line = (pts, cls) => el("path", { d: pts.map(([lon, lat], i) => { const p = geoXY(lon, lat); return `${i ? "L" : "M"}${p.x} ${p.y}`; }).join(""), class: cls }, g);
    const label = (p, text, cls, px, anchorX = "start") => {
      const t = el("text", { x: p.x, y: p.y, class: cls, "data-gpx": px, "text-anchor": anchorX }, g);
      t.textContent = text;
      return t;
    };
    (geo.cables || []).forEach((c) => {
      line(c.pts, c.main ? "nm-cable is-main" : "nm-cable");
      // 主のケーブルは真ん中の右に、もう1本は九州側の端の左に名前を置く（線と文字が重ならないように）
      const m = c.main ? c.pts[Math.floor((c.pts.length - 1) / 2)] : c.pts[c.pts.length - 1];
      const p = geoXY(m[0], m[1]);
      label({ x: p.x, y: p.y }, c.l, "nm-geo-note", 11.5, c.main ? "start" : "end").dataset.off = c.main ? "10,4" : "-10,10";
    });
    if (geo.backbone) {
      line(geo.backbone.pts, "nm-backbone");
      const bm = geo.backbone.pts[1];
      label(geoXY(bm[0], bm[1]), geo.backbone.l, "nm-geo-note", 11.5, "start").dataset.off = "10,14";
    }
    // そのほかの線（kind: "backbone"・"cable"・"radio"）。名前は線の真ん中の点の右に置く
    (geo.lines || []).forEach((ln) => {
      line(ln.pts, ln.kind === "backbone" ? "nm-backbone" : ln.kind === "radio" ? "nm-radio" : "nm-cable is-main");
      if (ln.l) {
        const m = ln.pts[Math.floor((ln.pts.length - 1) / 2)];
        label(geoXY(m[0], m[1]), ln.l, "nm-geo-note", 11.5, "start").dataset.off = "10,4";
      }
    });
    state.places.forEach((pl) => {
      el("circle", { cx: pl.pin.x, cy: pl.pin.y, r: 6, class: "nm-pin", "data-r": 6 }, g);
      // 名前は点の左（lab: "left"）・右（"right"）・下（"below"）・上（"above"）に置く
      const below = pl.lab === "below", above = pl.lab === "above", right = pl.lab === "right";
      const anc = below || above ? "middle" : right ? "start" : "end";
      const t = label(pl.pin, pl.label, "nm-place", 15, anc);
      t.dataset.off = below ? "0,26" : above ? "0,-30" : right ? "12,-4" : "-12,-4";
      const sub = label(pl.pin, pl.sub, "nm-place-sub", 12, anc);
      sub.dataset.off = below ? "0,44" : above ? "0,-14" : right ? "12,14" : "-12,14";
    });
  };

  let gWorld, gLinks, gRel, gPacket;
  const icon = (name, parent, x, y, size, cls = "nm-icon") => {
    const g = el("g", { class: cls, transform: `translate(${x} ${y}) scale(${size / 24})` }, parent);
    el("use", { href: `#nm-ic-${name}`, width: 24, height: 24 }, g);
    return g;
  };

  // 立体風の絵の機器は、線（ケーブル）を足もとの台の真ん中につなぐ
  const anchor = (n) => (n.lv === 1 ? { x: n.x + n.w / 2, y: n.y + (n.iso ? 45 : 26) } : { x: n.x + (n.headW * unit(n.lv)) / 2, y: n.y + (n.headH * unit(n.lv)) / 2 });

  const draw = () => {
    const d = state.data;
    svgEl.innerHTML = "";
    const defs = el("defs", {}, svgEl);
    for (const [name, inner] of Object.entries(d.icons)) {
      const sym = el("symbol", { id: `nm-ic-${name}`, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }, defs);
      sym.innerHTML = inner;
    }
    // 立体風の絵（色は netmap.css の iso-* のクラスで付ける）
    for (const [name, pic] of Object.entries(d.iso || {})) {
      const sym = el("symbol", { id: `nm-iso-${name}`, viewBox: pic.vb, class: "nm-iso" }, defs);
      sym.innerHTML = pic.inner;
    }
    gWorld = el("g", { class: "nm-world" }, svgEl);
    if (state.places.length) drawGeo(el("g", { class: "nm-geo" }, gWorld));
    const gZones = el("g", {}, gWorld);
    state.zones.forEach((z) => {
      const g = el("g", { class: "nm-zone" }, gZones);
      el("rect", { x: z.x, y: z.y, width: z.w, height: z.h }, g);
      // 自宅・事務所・データセンターの区間には、右上に建物の絵を添える
      if (z.deco && d.iso?.[z.deco]) el("use", { href: `#nm-iso-${z.deco}`, x: z.x + z.w - 86, y: z.y + 8, width: 76, height: 64, class: "nm-zone-deco", preserveAspectRatio: "xMidYMax meet" }, g);
      const t = el("text", { x: z.x + 18, y: z.y + 16, class: "nm-zone-label", "data-room": z.w - 30 - (z.deco ? 90 : 0) }, g);
      t.textContent = z.label;
    });
    gLinks = el("g", { class: "nm-links" }, gWorld);
    const devs = new Map(d.devices.map((v) => [v.id, v]));
    state.linkEls = d.links.map(([a, b]) => {
      const pts = routeDev(devs.get(a), devs.get(b));
      const path = pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join("");
      const e = el("path", { d: path, class: "nm-link", "data-a": a, "data-b": b }, gLinks);
      return { a, b, e };
    });
    const gFrames = el("g", { class: "nm-frames" }, gWorld);
    const gNodes = el("g", { class: "nm-nodes" }, gWorld);
    gRel = el("g", { class: "nm-rels" }, gWorld);
    state.byId.clear();
    state.nodes = [];
    const visit = (n, parent) => {
      n.parent = parent;
      state.byId.set(n.id, n);
      state.nodes.push(n);
      drawNode(n, gFrames, gNodes);
      (n.kids || []).forEach((c) => visit(c, n));
    };
    d.devices.forEach((v) => visit(v, null));
    gPacket = el("g", { class: "nm-packet", visibility: "hidden" }, gWorld);
    el("circle", { r: 15 }, gPacket);
    icon("mail", gPacket, -9, -9, 18);
  };

  const drawNode = (n, gFrames, gNodes) => {
    const lv = n.lv;
    const u = unit(lv);
    if (n.kids && n.kids.length && !n.hdr) {
      n.frameEl = el("rect", { x: n.x, y: n.y, width: n.w, height: n.h, rx: 10 * u, class: "nm-frame", "data-lv": lv }, gFrames);
    }
    const g = el("g", { class: "nm-node", "data-id": n.id, "data-lv": lv, ...(n.ly ? { "data-ly": n.ly } : {}) }, gNodes);
    n.el = g;
    if (n.hdr) return drawHeader(n, g);
    const head = el("g", { class: "nm-head", tabindex: 0, role: "button", "aria-label": n.full || n.l }, g);
    n.headEl = head;
    const val = valueOf(n);
    if (lv === 1) {
      const cx = n.x + n.w / 2;
      if (n.iso && state.data.iso?.[n.iso]) {
        // 立体風の絵：足もとの菱形の台（光る・選ぶの印もここに出る）と、斜め上から見た機器
        n.bgEl = el("path", { d: `M${cx - 30} ${n.y + 45}L${cx} ${n.y + 34}L${cx + 30} ${n.y + 45}L${cx} ${n.y + 56}Z`, class: "nm-icon-bg nm-iso-plate" }, head);
        el("use", { href: `#nm-iso-${n.iso}`, x: cx - 32, y: n.y - 14, width: 64, height: 64, preserveAspectRatio: "xMidYMax meet" }, head);
        if (n.badge) {
          // 何の機器かを、元の線の絵の札で示す
          el("circle", { cx: cx + 17, cy: n.y + 4, r: 11, class: "nm-badge" }, head);
          icon(n.icon, head, cx + 9, n.y - 4, 16, "nm-icon nm-badge-icon");
        }
      } else {
        n.bgEl = el("rect", { x: cx - 26, y: n.y, width: 52, height: 52, rx: 14, class: "nm-icon-bg" }, head);
        icon(n.icon, head, cx - 17, n.y + 9, 34);
      }
      const t = el("text", { x: cx, y: n.y + 58, "text-anchor": "middle", class: "nm-lbl", "data-px": PX[1] }, head);
      t.textContent = n.l;
      if (val) {
        const tv = el("tspan", { x: cx, dy: "1.35em", class: "nm-val" }, t);
        tv.textContent = val;
      }
      n.textEl = t;
    } else {
      n.pillEl = el("rect", { x: n.x, y: n.y, rx: 6 * u, class: "nm-pill" }, head);
      if (n.ly) n.dotEl = el("circle", { cx: n.x + 9 * u, cy: n.y + n.headH * u / 2, r: 4 * u, class: "nm-dot", "data-ly": n.ly }, head);
      const t = el("text", { x: n.x + 18 * u, y: n.y + 5 * u, class: "nm-lbl", "data-px": PX[lv] }, head);
      t.textContent = n.l;
      if (val) {
        const tv = el("tspan", { x: n.x + 18 * u, dy: "1.35em", class: "nm-val" }, t);
        tv.textContent = val;
      }
      n.textEl = t;
    }
    head.addEventListener("click", (e) => { e.stopPropagation(); select(n.id); });
    head.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(n.id); } });
  };

  const drawHeader = (n, g) => {
    const hdr = state.data.headers[n.hdr];
    const u = unit(5);
    const x0 = n.x + 8 * u, y0 = n.y;
    const title = el("text", { x: x0, y: y0, class: "nm-hdr-title", "data-px": 13 }, g);
    title.textContent = hdr.title;
    // ビットの目盛り
    [0, 8, 16, 24, 31].forEach((b) => {
      const t = el("text", { x: x0 + (b + 0.5) * HDR_BIT * u, y: y0 + 18 * u, class: "nm-hdr-bits", "text-anchor": "middle", "data-px": 9.5 }, g);
      t.textContent = b;
    });
    const top = y0 + 30 * u;
    n.cells = [];
    n.hdrLayout.segs.forEach((s) => {
      const f = hdr.fields[s.fi];
      const x = x0 + s.bit * HDR_BIT * u, y = top + s.row * HDR_ROW * u;
      const w = s.len * HDR_BIT * u, h = HDR_ROW * u;
      const r = el("rect", { x, y, width: w, height: h, class: `nm-hdr-cell${s.variable ? " is-var" : ""}`, "data-fi": s.fi, tabindex: 0, role: "button", "aria-label": f[0] }, g);
      r.addEventListener("click", (e) => { e.stopPropagation(); selectField(n, s.fi); });
      r.addEventListener("keydown", (e) => { if (e.key === "Enter") selectField(n, s.fi); });
      n.cells.push(r);
      if (s.first || s.len >= 12) {
        const name = s.first ? f[0] : `${f[0]}（続き）`;
        const label = s.first && f[1] ? `${name}` : name;
        const t = el("text", { x: x + w / 2, y: y + 8 * u, class: "nm-hdr-label", "data-px": s.len >= 6 ? 10.5 : 9 }, g);
        t.textContent = label;
        if (s.first && s.len >= 6) {
          const tb = el("tspan", { x: x + w / 2, dy: "1.3em", class: "nm-hdr-bits" }, t);
          tb.textContent = f[1] ? `${f[1]}ビット` : "可変";
        }
      }
    });
  };

  /* ---------- 今どこの小さな地図 ----------
     寄っているときだけ、右下に全体の小さな地図を出す。今見ている範囲を枠で、封筒の位置を点で示す。押すとそこへ移る */
  const mini = root.querySelector(".nm-mini");
  let miniView = null, miniDot = null;
  const buildMini = () => {
    if (!mini) return;
    const W = state.world;
    mini.setAttribute("viewBox", `${W.x} ${W.y} ${W.w} ${W.h}`);
    mini.innerHTML = "";
    if (state.places.length && state.japan) el("path", { d: state.japan.d, class: "nm-mini-land", transform: `scale(${GEO_M})` }, mini);
    state.zones.forEach((z) => el("rect", { x: z.x, y: z.y, width: z.w, height: z.h, class: "nm-mini-zone" }, mini));
    const r = Math.max(W.w, W.h) / 120;
    state.data.devices.forEach((d) => { const n = state.byId.get(d.id); if (n) { const a = anchor(n); el("circle", { cx: a.x, cy: a.y, r, class: "nm-mini-dev" }, mini); } });
    miniView = el("rect", { class: "nm-mini-view", "vector-effect": "non-scaling-stroke" }, mini);
    miniDot = el("circle", { r: r * 2.2, class: "nm-mini-dot", visibility: "hidden" }, mini);
    updateMini();
  };
  const updateMini = () => {
    if (!mini || !miniView || !state.t) return;
    const t = state.t, { w, h } = viewSize();
    const fitK = fitTransform().k;
    // SVG の要素には hidden の性質がないので、属性で出し入れする
    const off = t.k < fitK * 2.2;
    mini.toggleAttribute("hidden", off);
    if (off) return;
    // 深く寄ると枠が点のように小さくなるので、小さな地図の上で見える大きさは保つ
    const W = state.world, min = Math.max(W.w, W.h) / 25;
    const vw = Math.max(w / t.k, min), vh = Math.max(h / t.k, min * 0.75);
    const cx = (w / 2 - t.x) / t.k, cy = (h / 2 - t.y) / t.k;
    miniView.setAttribute("x", cx - vw / 2); miniView.setAttribute("y", cy - vh / 2);
    miniView.setAttribute("width", vw); miniView.setAttribute("height", vh);
    const vis = gPacket && gPacket.getAttribute("visibility") !== "hidden" && packetPos;
    miniDot.setAttribute("visibility", vis ? "visible" : "hidden");
    if (vis) { miniDot.setAttribute("cx", packetPos.x); miniDot.setAttribute("cy", packetPos.y); }
  };
  if (mini) {
    const go = (e) => {
      const b = mini.getBoundingClientRect(), W = state.world;
      // viewBox は縦横比を保って真ん中に置かれるので、その分を差し引いて世界の座標に直す
      const s = Math.min(b.width / W.w, b.height / W.h);
      const ox = (b.width - W.w * s) / 2, oy = (b.height - W.h * s) / 2;
      const x = W.x + (e.clientX - b.left - ox) / s, y = W.y + (e.clientY - b.top - oy) / s;
      zoomTo(state.t.k, x, y, 400);
    };
    mini.addEventListener("click", go);
  }

  /* ---------- 倍率に合わせる ---------- */
  const levelOf = (k) => Math.max(1, Math.min(LEVELS, 1 + Math.floor(Math.log(k * 1.0001) / Math.log(R))));

  let raf = 0;
  const onZoom = (t) => {
    if (!gWorld) return;
    gWorld.setAttribute("transform", t.toString());
    state.k = t.k;
    state.t = t;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; refresh(); updateMini(); moveBubble(); });
  };

  const refresh = () => {
    const k = state.k;
    const level = levelOf(k);
    const changed = level !== state.level;
    state.level = level;
    svgEl.dataset.level = level;
    // 文字は「その段に入った倍率」より大きくは描かない（画面の上で同じ大きさ）
    svgEl.querySelectorAll("text[data-px]").forEach((t) => {
      const lv = Number(t.closest("[data-lv]")?.dataset.lv || 1);
      // 段1の名前は、引いた全体の眺めでも読めるよう少し大きめに保つ
      t.setAttribute("font-size", Number(t.dataset.px) / Math.max(k, lv === 1 ? Math.min(k * 1.6, 0.75) || 0.75 : kOf(lv)));
    });
    // 地図の文字と点は画面の上で同じ大きさ。引いているときは機器を隠し、場所の名前で見せる
    svgEl.classList.toggle("has-geo", state.places.length > 0);
    svgEl.classList.toggle("is-far", state.places.length > 0 && k < FAR_K);
    // 日本全体の眺めと機器の眺めは、倍率に合わせて混ぜ合わせる（いきなり切り替えない）
    const near = state.places.length ? ramp(k, FAR_K * 0.4, FAR_K) : 1;
    svgEl.querySelectorAll(".nm-nodes, .nm-frames, .nm-rels").forEach((g) => {
      g.style.opacity = near;
      g.style.display = near > 0 ? "" : "none";
    });
    svgEl.querySelectorAll(".nm-zone-label, .nm-zone-deco").forEach((t) => { t.style.opacity = near; });
    svgEl.querySelectorAll(".nm-place, .nm-place-sub, .nm-pin").forEach((t) => { t.style.opacity = 1 - near; t.style.display = near < 1 ? "" : "none"; });
    svgEl.querySelectorAll("text[data-gpx]").forEach((t) => {
      t.setAttribute("font-size", Number(t.dataset.gpx) / k);
      const [ox, oy] = (t.dataset.off || "0,0").split(",").map(Number);
      t.setAttribute("transform", `translate(${ox / k} ${oy / k})`);
    });
    svgEl.querySelectorAll("circle[data-r]").forEach((c) => c.setAttribute("r", Number(c.dataset.r) / k));
    // 区間の名前は画面上で一定の大きさ。ただし帯の幅からはみ出すときは縮める
    svgEl.querySelectorAll(".nm-zone-label").forEach((t) => {
      const want = 18 / Math.min(Math.max(k, 0.35), 1.6);
      t.setAttribute("font-size", want);
      const room = Number(t.dataset.room) || Infinity;
      const len = t.getComputedTextLength();
      if (len > room) t.setAttribute("font-size", want * room / len);
    });
    state.nodes.forEach((n) => {
      const lv = n.lv;
      // 段の切り替えはなめらかに：その段の倍率の 6 割から少しずつ現れ、深く寄るほど少しずつ薄くなる
      const appear = lv === 1 ? 1 : ramp(k / kOf(lv), 0.6, 1);
      const depth = Math.max(0, Math.log(k / kOf(lv)) / Math.log(R));
      const visible = appear > 0;
      n.el.style.display = visible ? "" : "none";
      n.el.style.opacity = appear * Math.max(0.45, 1 - 0.28 * depth);
      if (n.frameEl) {
        const fa = ramp(k / kOf(lv + 1), 0.6, 1);
        n.frameEl.style.display = fa > 0 ? "" : "none";
        n.frameEl.style.opacity = fa;
      }
      if (visible && n.pillEl) {
        // 札（文字の下地）は、文字と同じく画面の上で同じ大きさにする
        const s = Math.max(k, kOf(lv));
        n.pillEl.setAttribute("width", n.headW / s);
        n.pillEl.setAttribute("height", n.headH / s);
        n.pillEl.setAttribute("rx", 6 / s);
        if (n.dotEl) {
          n.dotEl.setAttribute("cx", n.x + 9 / s);
          n.dotEl.setAttribute("cy", n.y + n.headH / s / 2);
          n.dotEl.setAttribute("r", 4 / s);
        }
        n.textEl.setAttribute("x", n.x + 18 / s);
        n.textEl.setAttribute("y", n.y + 5 / s);
        n.textEl.querySelectorAll("tspan").forEach((ts) => ts.setAttribute("x", n.x + 18 / s));
      }
    });
    gPacket.setAttribute("data-k", k);
    if (packetPos) placePacket(packetPos);
    root.querySelectorAll("[data-level]").forEach((b) => b.setAttribute("aria-current", Number(b.dataset.level) === level ? "true" : "false"));
    nowEl.textContent = `段${level}／${LEVELS}　${LEVEL_NAMES[level]}`;
    if (changed) drawRel();
    save();
  };

  /* ---------- 拡大縮小 ---------- */
  let zoom;
  const svg = d3.select(svgEl);
  const viewSize = () => ({ w: canvasBox.clientWidth, h: canvasBox.clientHeight });

  const setupZoom = () => {
    zoom = d3.zoom()
      .scaleExtent([0.004, kOf(LEVELS) * 3])
      .on("zoom", (e) => onZoom(e.transform));
    svg.call(zoom).on("dblclick.zoom", null);
    svg.on("click", () => clearSel());
  };

  const fitTransform = () => {
    const { w, h } = viewSize();
    const { x: X, y: Y, w: W, h: H } = state.world;
    const k = Math.min(w / W, h / H) * 0.96;
    return d3.zoomIdentity.translate((w - W * k) / 2 - X * k, (h - H * k) / 2 - Y * k).scale(k);
  };

  const zoomTo = (k, cx, cy, ms = 600) => {
    const { w, h } = viewSize();
    const t = d3.zoomIdentity.translate(w / 2 - cx * k, h / 2 - cy * k).scale(k);
    svg.transition().duration(ms).call(zoom.transform, t);
  };

  const center = () => {
    const { w, h } = viewSize();
    const t = state.t || d3.zoomIdentity;
    return { x: (w / 2 - t.x) / t.k, y: (h / 2 - t.y) / t.k };
  };

  const zoomToNode = (n, lv) => {
    const target = Math.max(lv || n.lv, n.lv);
    const p = anchor(n);
    const { w, h } = viewSize();
    // その語の段が読める倍率にし、箱ごと入るならもう少し寄る
    let k = kOf(target) * 1.25;
    const box = n.parent && target === n.lv ? n.parent : n;
    const fitK = Math.min(w / box.w, h / box.h) * 0.85;
    if (fitK > k && fitK < kOf(target + 1) * 0.95) k = fitK;
    zoomTo(Math.min(k, kOf(LEVELS) * 2.5), p.x, p.y + (h * 0.1) / k);
  };

  root.querySelectorAll("[data-level]").forEach((b) => b.addEventListener("click", () => {
    // 選んだ語があればそこへ、なければ画面の真ん中にいちばん近いその段の語へ寄る
    const lv = Number(b.dataset.level);
    if (lv === 1 && state.places.length) { svg.transition().duration(600).call(zoom.transform, fitTransform()); return; }
    const c = center();
    let n = state.sel && state.byId.get(state.sel);
    if (n && lv === LEVELS) n = n.hdr ? n : (n.kids || []).find((m) => m.hdr);
    if (!n || n.lv > lv) {
      let best = Infinity;
      state.nodes.filter((m) => (lv === LEVELS ? m.hdr : m.lv === lv)).forEach((m) => {
        const p = anchor(m);
        const dd = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
        if (dd < best) { best = dd; n = m; }
      });
    }
    const p = !n ? c : n.hdr ? { x: n.x + n.w / 2, y: n.y + n.h / 2 } : anchor(n);
    let k = kOf(lv) * 1.3;
    if (n && n.hdr) { const { w, h } = viewSize(); k = Math.max(kOf(lv) * 1.05, Math.min((w - 120) / n.w, h / n.h) * 0.9); }
    zoomTo(k, p.x, p.y);
  }));
  root.querySelector('[data-zoom="in"]').addEventListener("click", () => svg.transition().duration(300).call(zoom.scaleBy, 1.6));
  root.querySelector('[data-zoom="out"]').addEventListener("click", () => svg.transition().duration(300).call(zoom.scaleBy, 1 / 1.6));
  root.querySelector('[data-zoom="fit"]').addEventListener("click", () => svg.transition().duration(500).call(zoom.transform, fitTransform()));

  /* ---------- 選ぶ・用語パネル ---------- */
  const isPhone = () => matchMedia("(max-width: 820px)").matches;

  const clearMarks = (cls) => svgEl.querySelectorAll(`.${cls}`).forEach((e) => e.classList.remove(cls));

  const clearSel = () => {
    state.sel = null;
    clearMarks("is-sel");
    clearMarks("is-rel");
    if (gRel) gRel.innerHTML = "";
  };

  const drawRel = () => {
    gRel.innerHTML = "";
    const n = state.sel && state.byId.get(state.sel);
    if (!n || n.hdr) return;
    const p = anchor(n);
    (n.rel || []).map((id) => state.byId.get(id)).filter(Boolean).forEach((m) => {
      if (m.lv > state.level) return;
      const q = anchor(m);
      const mx = (p.x + q.x) / 2, my = Math.min(p.y, q.y) - Math.abs(p.x - q.x) * 0.15;
      el("path", { d: `M${p.x} ${p.y}Q${mx} ${my} ${q.x} ${q.y}`, class: "nm-rel-line" }, gRel);
    });
  };

  const lyName = { L2: "L2 データリンク層", L3: "L3 ネットワーク層", L4: "L4 トランスポート層", TLS: "TLS（L4 と L7 の間）", L7: "L7 アプリケーション層" };

  const chip = (m) => `<button type="button" data-go="${esc(m.id)}">${esc(m.l)}</button>`;

  const openPanel = () => {
    if (isPhone()) {
      panel.classList.add("is-open");
      panel.focus({ preventScroll: true });
    } else {
      panel.scrollTop = 0;
    }
  };

  const select = (id, opts = {}) => {
    const n = state.byId.get(id);
    if (!n) return;
    // 推理モードの間は、図の語を押すと「その機器を調べる」になる
    if (mystery.on && !opts.force) { investigate(n); return; }
    clearSel();
    state.sel = id;
    n.el.classList.add("is-sel");
    (n.rel || []).forEach((r) => state.byId.get(r)?.el.classList.add("is-rel"));
    drawRel();
    renderPanel(n);
    if (opts.zoom) zoomToNode(n);
    openPanel();
  };

  const renderPanel = (n) => {
    const info = n.info;
    const val = valueOf(n);
    const rel = (n.rel || []).map((r) => state.byId.get(r)).filter(Boolean);
    const kids = (n.kids || []).filter((c) => !c.hdr);
    const hdrKid = (n.kids || []).find((c) => c.hdr);
    const path = [];
    for (let p = n.parent; p; p = p.parent) path.unshift(p);
    const meaning = info ? info.meaning : n.own ? n.own.d : "";
    const sources = [];
    if (info) sources.push(`<a href="${esc(info.href)}">${esc(info.from)}「${esc(info.name)}」</a>`);
    if (!info && n.own) n.own.s.forEach((s) => sources.push(`<a href="${esc(s.href)}" target="_blank" rel="noopener">${esc(s.label)}</a>`));
    panel.innerHTML = `
      <button type="button" class="nm-close" data-close>閉じる</button>
      ${path.length ? `<p class="nm-kana">${path.map((p) => `<a href="#" data-go="${esc(p.id)}">${esc(p.l)}</a>`).join(" › ")}</p>` : ""}
      <h2>${esc(n.full || n.l)}</h2>
      ${info && (info.kana || info.en) ? `<p class="nm-kana">${esc([info.kana, info.en].filter(Boolean).join(" / "))}</p>` : ""}
      ${n.ly ? `<p class="nm-meta"><i style="background: var(--nm-${n.ly})"></i>${esc(lyName[n.ly])}・段${n.lv}</p>` : `<p class="nm-meta">段${n.lv}</p>`}
      ${n.marks ? `<div class="nm-marks" aria-label="この語が載っている用語集">${n.marks.map((m) => `<a class="nm-mark" href="${esc(m.href)}" title="${esc(m.field)}">${esc(m.label)}</a>`).join("")}</div>` : ""}
      ${n.r ? `<h3>この通信では</h3><p class="nm-role">${esc(n.r)}</p>` : ""}
      ${val ? `<h3>例の値（IPv${state.ip}）</h3><p class="nm-value">${esc(val)}</p>` : ""}
      ${meaning ? `<h3>意味</h3><p>${esc(meaning)}</p>` : ""}
      ${info && info.point ? `<h3>ポイント</h3><p>${esc(info.point)}</p>` : ""}
      ${rel.length ? `<h3>関係する語</h3><div class="nm-chips">${rel.map(chip).join("")}</div>` : ""}
      ${kids.length ? `<h3>もっと細かい語（段${n.lv + 1}）</h3><div class="nm-chips">${kids.map(chip).join("")}</div>` : ""}
      ${hdrKid ? `<h3>ヘッダー図（段5）</h3><div class="nm-chips"><button type="button" data-go="${esc(hdrKid.id)}">${esc(state.data.headers[hdrKid.hdr].title)}を見る</button></div>` : ""}
      ${n.qs ? `<h3>この語が出る問題</h3><div class="nm-qs"><p class="nm-src">読み込んでいます…</p></div>` : ""}
      ${sources.length ? `<h3>出典</h3><p class="nm-src">${sources.join("<br>")}</p>` : ""}
    `;
    if (n.qs) renderQs(n);
  };

  /* 語のパネルの「この語が出る問題」：用語集の問題演習（common/netmap/questions.json）をその場で解ける。
     答えは用語集と同じ記録 ID で recordAnswer に送るので、用語集の「間違えた問題」にもつながる */
  let questionsP = null;
  const renderQs = async (n) => {
    questionsP ||= fetch("netmap/questions.json").then((r) => r.json()).catch(() => ({}));
    const all = await questionsP;
    const box = panel.querySelector(".nm-qs");
    if (!box || state.sel !== n.id) return;
    const list = n.qs.map((id) => [id, all[id]]).filter(([, q]) => q);
    if (!list.length) { box.innerHTML = '<p class="nm-src">問題を読み込めませんでした。</p>'; return; }
    box.innerHTML = list.map(([id, q]) => `<details data-qid="${esc(id)}"><summary>${esc(short(q.q, 60))}<span class="nm-q-src">${esc(q.src)}</span></summary>
      <p>${esc(q.q)}</p>
      <ol class="nm-quiz-opts">${q.o.map((o, j) => `<li><button type="button" data-qa="${j}">${"アイウエ"[j]}　${esc(o)}</button></li>`).join("")}</ol>
      <div class="nm-q-after" hidden></div></details>`).join("");
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-qa]");
      if (!b || b.disabled) return;
      const d = b.closest("details"), id = d.dataset.qid, q = all[id];
      const j = Number(b.dataset.qa), right = j === q.a;
      d.querySelectorAll("[data-qa]").forEach((x, k) => { x.disabled = true; if (k === q.a) x.classList.add("is-right"); else if (k === j) x.classList.add("is-wrong"); });
      if (typeof window.recordAnswer === "function") window.recordAnswer(id, q.sec, right);
      const after = d.querySelector(".nm-q-after");
      after.hidden = false;
      after.innerHTML = `<p class="nm-quiz-res ${right ? "is-right" : "is-wrong"}">${right ? "正解" : `不正解（正解は${"アイウエ"[q.a]}）`}</p>${q.e ? `<p class="nm-q-exp">${esc(q.e)}</p>` : ""}`;
    });
  };

  const selectField = (n, fi) => {
    const hdr = state.data.headers[n.hdr];
    const f = hdr.fields[fi];
    clearSel();
    n.cells.forEach((c) => c.classList.toggle("is-sel", Number(c.dataset.fi) === fi));
    const parent = n.parent;
    panel.innerHTML = `
      <button type="button" class="nm-close" data-close>閉じる</button>
      <p class="nm-kana"><a href="#" data-go="${esc(parent.id)}">${esc(parent.l)}</a> › ${esc(hdr.title)}</p>
      <h2>${esc(f[0])}</h2>
      <p class="nm-meta">${f[1] ? `${f[1]}ビット` : "長さは決まっていない"}・段5</p>
      <h3>この欄に入るもの</h3><p class="nm-role">${esc(f[2])}</p>
      <h3>同じヘッダーの欄</h3>
      <div class="nm-chips">${hdr.fields.map((g, i) => `<button type="button" data-field="${i}">${esc(g[0])}</button>`).join("")}</div>
      <h3>出典</h3><p class="nm-src">${hdr.src.map((s) => `<a href="${esc(s.href)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join("<br>")}</p>
    `;
    panel.dataset.hdr = n.id;
    openPanel();
  };

  panel.addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (go) {
      e.preventDefault();
      const n = state.byId.get(go.dataset.go);
      if (!n) return;
      if (n.hdr) {
        selectField(n, 0);
        if (!isPhone()) zoomToNode(n, 5);
        else { panel.classList.remove("is-open"); zoomToNode(n, 5); }
        return;
      }
      select(n.id, { zoom: !isPhone() });
      return;
    }
    const field = e.target.closest("[data-field]");
    if (field) {
      const n = state.byId.get(panel.dataset.hdr);
      if (n) selectField(n, Number(field.dataset.field));
      return;
    }
    if (e.target.closest("[data-close]")) {
      panel.classList.remove("is-open");
      const n = state.sel && state.byId.get(state.sel);
      if (n && isPhone()) zoomToNode(n);
    }
  });

  /* ---------- 進み具合（端末に保存） ----------
     シナリオごとに、手順を最後まで見たか・クイズの最高点・推理の正解数を覚え、シナリオの一覧に印を付ける */
  const PROG = "nm-progress";
  const progAll = () => { try { return JSON.parse(localStorage.getItem(PROG) || "{}"); } catch { return {}; } };
  const progSet = (id, patch) => {
    const all = progAll();
    all[id] = { ...(all[id] || {}), ...patch };
    try { localStorage.setItem(PROG, JSON.stringify(all)); } catch { /* 保存できなくても動きは変わらない */ }
    labelScenarios();
  };
  const labelScenarios = () => {
    const all = progAll();
    [...scenarioSel.options].forEach((o) => {
      const p = all[o.value] || {};
      const base = o.dataset.title || (o.dataset.title = o.textContent);
      const marks = [p.done ? "✓" : "", p.best != null ? `クイズ${p.best}/10` : "", p.myst ? `推理${p.myst}` : ""].filter(Boolean).join("・");
      o.textContent = marks ? `${base}（${marks}）` : base;
    });
  };

  /* ---------- 手順の再生 ---------- */
  // 障害を選んでいるときは、ふつうの手順の after 個目までに、障害の手順をつなげる
  const curFault = () => (state.data.faults || []).find((f) => f.id === state.fault);
  const steps = () => {
    const ok = (s) => !s.ip || s.ip === state.ip;
    const f = curFault();
    const list = !f ? state.data.steps.filter(ok)
      : [...state.data.steps.slice(0, f.after).filter(ok), ...f.steps.filter(ok).map((s, i, a) => ({ ...s, bad: true, last: i === a.length - 1 }))];
    // 層で絞っているときは、その層の語が光る手順だけ（障害の手順は流れが切れないよう残す）
    if (!state.lyf) return list;
    return list.filter((s) => s.bad || s.on.some((id) => state.byId.get(id)?.ly === state.lyf));
  };
  const faultStart = () => { const i = steps().findIndex((s) => s.bad); return i < 0 ? 0 : i; };
  const fillFaults = () => {
    const fs = state.data.faults || [];
    faultSel.innerHTML = '<option value="">なし（ふつうの通信）</option>' + fs.map((f) => `<option value="${esc(f.id)}">${esc(f.l)}</option>`).join("");
    faultSel.closest(".nm-fault").hidden = !fs.length;
    state.fault = "";
    faultSel.value = "";
  };
  // 壊れている機器に赤い縁と ✕ の札を付ける
  const markBroken = () => {
    clearMarks("is-broken");
    svgEl.querySelectorAll(".nm-broken-x").forEach((e) => e.remove());
    const f = curFault();
    const n = f && state.byId.get(f.at);
    if (!n) return;
    n.el.classList.add("is-broken");
    const a = anchor(n), r = n.lv === 1 ? 13 : 9 * unit(n.lv);
    const x = n.lv === 1 ? a.x + 26 : a.x + (n.headW * unit(n.lv)) / 2, y = n.lv === 1 ? n.y + 2 : a.y - (n.headH * unit(n.lv)) / 2;
    const g = el("g", { class: "nm-broken-x" }, n.el);
    el("circle", { cx: x, cy: y, r }, g);
    el("path", { d: `M${x - r * 0.45} ${y - r * 0.45}L${x + r * 0.45} ${y + r * 0.45}M${x + r * 0.45} ${y - r * 0.45}L${x - r * 0.45} ${y + r * 0.45}` }, g);
  };
  faultSel.addEventListener("change", () => {
    stopPlay();
    state.fault = faultSel.value;
    markBroken();
    const f = curFault();
    // 障害が効きはじめる手順から見せる（前の手順は「◀」で戻れる）
    showStep(f ? faultStart() : -1);
  });
  let packetPos = null;
  let packetAnim = 0;

  /* 封筒の吹き出し：今の手順の最初の一文を、封筒の少し上に出す（画面の外にはみ出さないよう寄せる） */
  const bubble = root.querySelector(".nm-bubble");
  /* 手順の文の中で、この手順で光る語（s.on）に当たる所を押せる語にする。見出しの「（…）」の外と中、空白の有無の違いは同じと見る。
     文の中に見つからない語は、文の下に札として並べる */
  const linkTerms = (s) => {
    const text = s.t || "";
    // 空白を除いた文と、元の位置との対応
    const idx = [], flat = [];
    [...text].forEach((c, i) => { if (!/\s/.test(c)) { flat.push(c); idx.push(i); } });
    const F = flat.join("").toLowerCase();
    const chars = [...text];
    const taken = new Array(chars.length).fill(false);
    const hits = [], miss = [];
    const terms = s.on.map((id) => state.byId.get(id)).filter((n) => n && n.l);
    const cands = (l) => {
      const out = new Set([l]);
      const m = l.match(/^(.+?)[（(](.+?)[)）]$/);
      if (m) { out.add(m[1]); out.add(m[2]); }
      return [...out].map((x) => x.replace(/\s/g, "").toLowerCase()).filter((x) => [...x].length >= 2).sort((a, b) => b.length - a.length);
    };
    terms.forEach((n) => {
      let done = false;
      for (const c of cands(n.l)) {
        let from = 0;
        while (!done) {
          const at = F.indexOf(c, from);
          if (at < 0) break;
          const a = idx[at], b = idx[at + [...c].length - 1];
          let free = true;
          for (let k = a; k <= b; k++) if (taken[k]) { free = false; break; }
          if (free) { for (let k = a; k <= b; k++) taken[k] = true; hits.push({ a, b, id: n.id }); done = true; }
          from = at + 1;
        }
        if (done) break;
      }
      if (!done) miss.push(n);
    });
    hits.sort((x, y) => x.a - y.a);
    let h = "", p = 0;
    hits.forEach(({ a, b, id }) => {
      h += esc(chars.slice(p, a).join(""));
      h += `<button type="button" class="nm-bub-term" data-term="${esc(id)}">${esc(chars.slice(a, b + 1).join(""))}</button>`;
      p = b + 1;
    });
    h += esc(chars.slice(p).join(""));
    const ms = stepText.querySelector(".nm-ms");
    if (ms) h += ` ${ms.outerHTML}`;
    if (miss.length) h += `<span class="nm-bub-terms">${miss.map((n) => `<button type="button" class="nm-bub-term is-chip" data-term="${esc(n.id)}">${esc(n.l)}</button>`).join("")}</span>`;
    return h;
  };
  if (bubble) bubble.addEventListener("click", (e) => {
    const b = e.target.closest("[data-term]");
    if (!b) return;
    stopPlay();
    select(b.dataset.term);
  });
  // 手順の文は下の欄に出さず、全部この吹き出しに出す（下の欄は手順を始める前の案内だけ）
  const setBubble = (s) => {
    if (!bubble) return;
    if (!s) { bubble.hidden = true; root.classList.remove("has-bubble"); return; }
    // 封筒の中身は開け閉めできる（スマホでは図が隠れるので最初は閉じる。開けたかどうかは覚える）
    const pref = localStorage.getItem("nm-bub-pk-open");
    const open = pref ? pref === "1" : !isPhone();
    bubble.innerHTML = linkTerms(s) + (state.bubPk ? `<details class="nm-bub-det"${open ? " open" : ""}><summary>封筒の中身</summary><div class="nm-bub-pk">${state.bubPk(0)}</div></details>` : "");
    const det = bubble.querySelector(".nm-bub-det");
    if (det) det.addEventListener("toggle", () => { localStorage.setItem("nm-bub-pk-open", det.open ? "1" : "0"); moveBubble(); });
    bubble.classList.toggle("is-bad", !!s.bad);
    bubble.hidden = false;
    root.classList.add("has-bubble");
    moveBubble();
  };
  const moveBubble = () => {
    if (!bubble || bubble.hidden || !packetPos || !state.t) return;
    const { w, h } = viewSize();
    const x = state.t.applyX(packetPos.x), y = state.t.applyY(packetPos.y);
    const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    // 封筒が画面の外にあるときは、地図の上の真ん中に出しておく
    if (x < -20 || x > w + 20 || y < -20 || y > h + 20) { bubble.style.left = `${Math.max(8, (w - bw) / 2)}px`; bubble.style.top = "10px"; return; }
    // 封筒を隠さない置き場所を、上・下・横（右か左の空いているほう）の順に探す
    const G = 28, clampX = (v) => Math.max(8, Math.min(w - bw - (isPhone() ? 62 : 96), v)), clampY = (v) => Math.max(8, Math.min(h - bh - 8, v));
    let left, top;
    if (y - bh - G >= 8) { left = clampX(x - bw / 2); top = y - bh - G; }
    else if (y + G + bh <= h - 8) { left = clampX(x - bw / 2); top = y + G; }
    else {
      top = clampY(y - bh / 2);
      left = x + G + bw <= w - 100 ? x + G : x - G - bw >= 8 ? x - G - bw : clampX(x < w / 2 ? x + G : x - G - bw);
    }
    bubble.style.left = `${left}px`; bubble.style.top = `${top}px`;
  };
  const placePacket = (p) => {
    packetPos = p;
    moveBubble();
    const s = 1 / state.k;
    gPacket.setAttribute("transform", `translate(${p.x} ${p.y}) scale(${s})`);
    if (miniDot && !mini.hasAttribute("hidden")) { miniDot.setAttribute("visibility", "visible"); miniDot.setAttribute("cx", p.x); miniDot.setAttribute("cy", p.y); }
  };

  const runPacket = (path, onHop) => {
    cancelAnimationFrame(packetAnim);
    const devs = path.map((id) => state.byId.get(id)).filter(Boolean);
    if (devs.length < 2) {
      gPacket.setAttribute("visibility", devs.length ? "visible" : "hidden");
      if (devs.length) placePacket(anchor(devs[0]));
      return;
    }
    // 機器の間は、線と同じ折れ線で動く
    const pts = [anchor(devs[0])];
    const devAt = [0]; // devAt[j] = j 番目の機器に着く点の番号
    for (let i = 1; i < devs.length; i += 1) { pts.push(...routeDev(devs[i - 1], devs[i]).slice(1)); devAt.push(pts.length - 1); }
    const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    const total = lens.reduce((a, b) => a + b, 0) || 1;
    const ms = Math.min(4200, 700 + (devs.length - 1) * 420);
    const t0 = performance.now();
    gPacket.setAttribute("visibility", "visible");
    const tick = (now) => {
      const f = Math.min(1, (now - t0) / ms);
      const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      let dist = e * total, i = 0;
      while (i < lens.length - 1 && dist > lens[i]) { dist -= lens[i]; i += 1; }
      const a = pts[i], b = pts[i + 1], r = lens[i] ? dist / lens[i] : 1;
      placePacket({ x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r });
      // 封筒がいま出発した機器の番号（パケットの中身の表で、その区間の列を光らせる）
      let dj = 0;
      while (dj < devAt.length - 1 && devAt[dj + 1] <= i + (r >= 1 ? 1 : 0)) dj += 1;
      if (onHop) onHop(f < 1 ? dj : devs.length - 1);
      if (f < 1) packetAnim = requestAnimationFrame(tick);
    };
    packetAnim = requestAnimationFrame(tick);
  };

  /* ---------- パケットの中身（手順の pk） ----------
     pk: [{ seg: ["pc","rt"], dmac, smac, sip, dip, ttl, sport, dport, ...その他の欄, note }]
     値は文字列か [IPv4 のとき, IPv6 のとき]。前の区間から変わった欄に印を付ける */
  const PK_ROWS = [["dmac", "宛先MAC"], ["smac", "送信元MAC"], ["sip", "送信元IP"], ["dip", "宛先IP"], ["ttl", null], ["sport", "送信元ポート"], ["dport", "宛先ポート"]];
  const pkVal = (v) => (Array.isArray(v) ? v[state.ip === 4 ? 0 : 1] : v);
  const renderPkt = (s) => {
    const pk = (s && s.pk) || [];
    if (!pk.length) { pktBox.hidden = true; pktBox.innerHTML = ""; state.bubPk = null; return null; }
    const name = (id) => state.byId.get(id)?.l ?? id;
    const keys = [...PK_ROWS.map(([k]) => k)];
    pk.forEach((c) => Object.keys(c).forEach((k) => { if (!["seg", "note"].includes(k) && !keys.includes(k)) keys.push(k); }));
    const label = (k) => { const r = PK_ROWS.find(([x]) => x === k); return r ? (r[1] ?? (state.ip === 4 ? "TTL" : "ホップリミット")) : k; };
    const rows = keys.filter((k) => pk.some((c) => pkVal(c[k]) != null));
    // 開け閉めできる。スマホでは図が狭くなるので、最初は閉じておく（開けたかどうかは覚える）
    const openPref = localStorage.getItem("nm-pkt-open");
    const isOpen = openPref ? openPref === "1" : !isPhone();
    let html = `<details class="nm-pkt-box"${isOpen ? " open" : ""}><summary>封筒の中身（区間ごとに何が書き換わるか）</summary>`;
    html += '<table class="nm-pkt-table"><thead><tr><th scope="col"></th>';
    pk.forEach((c, j) => { html += `<th scope="col" data-col="${j}">${esc(name(c.seg[0]))}<span>→</span>${esc(name(c.seg[1]))}</th>`; });
    html += "</tr></thead><tbody>";
    rows.forEach((k) => {
      html += `<tr><th scope="row">${esc(label(k))}</th>`;
      pk.forEach((c, j) => {
        const v = pkVal(c[k]), prev = j ? pkVal(pk[j - 1][k]) : undefined;
        const chg = j > 0 && v != null && prev != null && v !== prev;
        html += `<td data-col="${j}"${chg ? ' class="is-chg" title="前の区間から書き換わった"' : ""}>${v == null ? "" : esc(v)}</td>`;
      });
      html += "</tr>";
    });
    html += "</tbody></table>";
    const notes = pk.map((c) => pkVal(c.note)).filter(Boolean);
    if (notes.length) html += `<p class="nm-pkt-note">${notes.map(esc).join("　")}</p>`;
    html += "</details>";
    pktBox.innerHTML = html;
    pktBox.querySelector("details").addEventListener("toggle", (e) => localStorage.setItem("nm-pkt-open", e.target.open ? "1" : "0"));
    pktBox.hidden = false;
    // 吹き出しに出す、1つの区間の封筒の中身（前の区間から書き換わった欄に印）
    const bubPk = (col) => {
      const c = pk[col];
      if (!c) return "";
      let h = `<p class="nm-bub-pk-head">封筒の中身：${esc(name(c.seg[0]))} → ${esc(name(c.seg[1]))}${pk.length > 1 ? `（${col + 1}/${pk.length}区間）` : ""}</p><table>`;
      rows.forEach((k) => {
        const v = pkVal(c[k]), prev = col ? pkVal(pk[col - 1][k]) : undefined;
        if (v == null) return;
        const chg = col > 0 && prev != null && v !== prev;
        h += `<tr${chg ? ' class="is-chg"' : ""}><th>${esc(label(k))}</th><td>${chg ? `<span class="nm-bub-old"><s>${esc(prev)}</s> → </span>` : ""}${esc(v)}</td></tr>`;
      });
      h += "</table>";
      const note = pkVal(c.note);
      if (note) h += `<p class="nm-bub-pk-note">${esc(note)}</p>`;
      return h;
    };
    state.bubPk = bubPk;
    let bubCol = -1;
    // 封筒が path の何番目の機器から出たかで、その区間の列を光らせる（吹き出しの中身もその区間に替える）
    return (dj) => {
      const from = s.path[dj];
      let col = -1;
      pk.forEach((c, j) => { const at = s.path.indexOf(c.seg[0]); if (at >= 0 && at <= dj) col = j; });
      if (col < 0 && from) col = 0;
      pktBox.querySelectorAll("[data-col]").forEach((e) => e.classList.toggle("is-now", Number(e.dataset.col) === col));
      // 前の手順の封筒の動きが残っていても、今の手順の吹き出しだけを書き替える
      if (col !== bubCol && col >= 0 && state.bubPk === bubPk) {
        bubCol = col;
        const box = bubble && bubble.querySelector(".nm-bub-pk");
        if (box) { box.innerHTML = bubPk(col); moveBubble(); }
      }
    };
  };

  /* ---------- はしご図 ----------
     今の手順の並び（障害・層の絞り込みも反映）を、機器の縦線と矢印で描いてパネルに出す。行を押すとその手順へ移る */
  const renderLadder = (open = true) => {
    const f = curFault();
    const L = window.NetmapLadder;
    const list = steps();
    const time = L && state.data.geo ? L.timing(state.data) : null;
    const svgText = L ? L.svg({ devices: state.data.devices, zones: state.data.zones, steps: list, at: f ? f.at : "", cur: state.step, colW: 30, time }) : "";
    let sumText = "";
    if (time) {
      const all = list.map((s) => time.step(s));
      const ms = all.reduce((a, t) => a + t.ms, 0), far = all.reduce((a, t) => a + t.far, 0);
      sumText = `<details class="nm-ld-total"><summary>伝わる時間の目安：全体で約 <b>${L.fmtMs(ms)} ms</b>。遠い地点の間を <b>${far}</b> 回わたります。</summary>
        <p class="nm-src">光ファイバーの中を光が進む時間だけの見積もりです（1 km あたり 5 マイクロ秒、道のりは2地点の直線距離の1.5倍）。機器の処理や混雑、サーバーの計算の時間は入れていないので、実際はもっとかかります。左の数字は、その手順で増える時間と、ここまでの合計です。</p></details>`;
    }
    panel.innerHTML = `<button type="button" class="nm-close" data-close>閉じる</button>
      <p class="nm-kana">はしご図・${esc(state.data.title)}${f ? `・障害「${esc(f.l)}」` : ""}</p>
      <h2>手順の流れ</h2>
      <p class="nm-src">縦の線が機器、上から下へ時間が進みます。矢印は1区間ずつの通り道です。行を押すと、その手順へ移ります。${f ? "赤は障害の手順、✕は止まった所です。" : ""}</p>
      ${sumText}
      <div class="nm-ld-wrap">${svgText}</div>`;
    const cur = panel.querySelector(".nm-ld-row.is-cur");
    if (cur) cur.scrollIntoView({ block: "nearest" });
    if (open) openPanel();
  };
  const ladderShown = () => !!panel.querySelector(".nm-ld-wrap");
  root.querySelector("[data-ladder]").addEventListener("click", () => { endMystery(); clearSel(); renderLadder(); });
  const ladderGo = (e) => {
    const r = e.target.closest(".nm-ld-row");
    if (!r || !panel.contains(r)) return;
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    showStep(Number(r.dataset.k));
    if (isPhone()) panel.classList.remove("is-open");
  };
  panel.addEventListener("click", ladderGo);
  panel.addEventListener("keydown", ladderGo);

  const showStep = (i) => {
    const list = steps();
    state.step = Math.max(-1, Math.min(list.length - 1, i));
    if (ladderShown()) renderLadder(false);
    clearMarks("is-on");
    state.linkEls.forEach((l) => l.e.classList.remove("is-path"));
    root.querySelector('[data-step="prev"]').disabled = state.step <= 0;
    root.querySelector('[data-step="next"]').disabled = state.step >= list.length - 1;
    if (state.step < 0) {
      stepCount.textContent = `0／${list.length}`;
      stepText.textContent = "「次へ」で、通信の手順を1つずつ進めます。";
      gPacket.setAttribute("visibility", "hidden");
      packetPos = null;
      setBubble(null);
      renderPkt(null);
      checkBox.hidden = true;
      stepText.classList.remove("is-bad");
      const f = curFault();
      if (f) stepText.textContent = `障害「${f.l}」：「次へ」で、ふつうの手順から順に進めます。`;
      return;
    }
    const s = list[state.step];
    stepCount.textContent = `${state.step + 1}／${list.length}`;
    if (state.step === list.length - 1 && !curFault() && !state.lyf) progSet(state.data.id, { done: true });
    stepText.textContent = s.t;
    if (state.data.geo && window.NetmapLadder) {
      // 手順の時間の目安（伝わる時間だけ）。遠い地点をまたぐ手順だけ出す
      const time = window.NetmapLadder.timing(state.data), t = time.step(s);
      if (t.far) {
        const upto = list.slice(0, state.step + 1).reduce((a, x) => a + time.step(x).ms, 0);
        const m = document.createElement("span");
        m.className = "nm-ms";
        m.textContent = `⏱ この手順 約${window.NetmapLadder.fmtMs(t.ms)} ms（ここまで約${window.NetmapLadder.fmtMs(upto)} ms）`;
        stepText.append(" ", m);
      }
    }
    stepText.classList.toggle("is-bad", !!s.bad);
    const f = curFault();
    checkBox.hidden = !(s.last && f && f.check);
    if (!checkBox.hidden) checkBox.innerHTML = `<b>切り分け</b>${esc(f.check)}`;
    gPacket.classList.toggle("is-bad", !!s.bad);
    const onHop = renderPkt(s);
    setBubble(s);
    const on = s.on.map((id) => state.byId.get(id)).filter(Boolean);
    on.forEach((n) => n.el.classList.add("is-on"));
    s.path.forEach((id) => state.byId.get(id)?.el.classList.add("is-on"));
    for (let j = 1; j < s.path.length; j += 1) {
      const a = s.path[j - 1], b = s.path[j];
      state.linkEls.forEach((l) => { if ((l.a === a && l.b === b) || (l.a === b && l.b === a)) l.e.classList.add("is-path"); });
    }
    if (autoBox.checked && (s.path.length || on.length)) {
      // 通信目線で寄る：封筒の通り道（機器）が全部入る引きの画面にする。機器の中の細かい段へは自動では寄らない
      // （いちばん寄っても段2「機器と手順」の入口まで）。今の画面にもう通り道が程よく入っていれば動かさない
      const devs = (s.path.length ? s.path.map((id) => state.byId.get(id)) : on.map(deviceOf)).filter(Boolean);
      const ps = devs.map((n) => anchor(n));
      const px = ps.map((p) => p.x), py = ps.map((p) => p.y);
      const { w, h } = viewSize();
      const minX = Math.min(...px), maxX = Math.max(...px), minY = Math.min(...py), maxY = Math.max(...py);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const MAX_K = kOf(2) * 0.9;
      // 右端の段ボタン（約110px）に機器が隠れないよう、その分を除いた幅に収めて、真ん中も左へずらす
      const side = Math.min(110, w * 0.2);
      const fit = Math.min((w - side) / ((maxX - minX) * 1.25 + 260), h / ((maxY - minY) * 1.3 + 220));
      const k = Math.max(Math.min(fit, MAX_K), 0.004);
      const t = state.t || d3.zoomIdentity;
      const inView = ps.every((p) => { const x = t.applyX(p.x), y = t.applyY(p.y); return x > 40 && x < w - side - 20 && y > 40 && y < h - 40; });
      if (inView && t.k <= MAX_K * 1.05 && t.k >= k * 0.55) { runPacket(s.path, onHop); return; }
      zoomTo(k, cx + side / 2 / k, cy, 700);
      setTimeout(() => runPacket(s.path, onHop), 720);
    } else {
      runPacket(s.path, onHop);
    }
  };

  root.querySelector('[data-step="next"]').addEventListener("click", () => { stopPlay(); showStep(state.step + 1); });
  root.querySelector('[data-step="prev"]').addEventListener("click", () => { stopPlay(); showStep(state.step - 1); });

  /* ---------- 自動再生 ----------
     手順を1つずつ自動で進める。待つ時間は、文の長さ（1字 70 ms）＋2秒を速さで割ったもの。寄る動きがあるときは少し足す。
     「次へ」「前へ」、シナリオ・障害・IP の切り替え、クイズ・推理を始めると止まる */
  const playBtn = root.querySelector("[data-play]"), speedSel = root.querySelector("[data-speed]");
  let playTimer = 0;
  const stopPlay = () => {
    clearTimeout(playTimer); playTimer = 0;
    playBtn.setAttribute("aria-pressed", "false"); playBtn.textContent = "自動再生";
    root.classList.remove("is-playing");
  };
  const playTick = () => {
    const list = steps();
    if (state.step >= list.length - 1) { stopPlay(); return; }
    showStep(state.step + 1);
    const s = list[state.step];
    const wait = (2000 + [...(s.t || "")].length * 70 + (autoBox.checked ? 900 : 0)) / Number(speedSel.value || 1);
    playTimer = setTimeout(playTick, wait);
  };
  playBtn.addEventListener("click", () => {
    if (playTimer) { stopPlay(); return; }
    playBtn.setAttribute("aria-pressed", "true"); playBtn.textContent = "一時停止";
    root.classList.add("is-playing");
    if (state.step >= steps().length - 1) showStep(-1);
    playTimer = setTimeout(playTick, 50);
  });

  /* ---------- シナリオの一覧 ---------- */
  const renderList = () => {
    const all = progAll();
    panel.innerHTML = `<button type="button" class="nm-close" data-close>閉じる</button>
      <p class="nm-kana">シナリオの一覧</p><h2>全${state.index.length}本</h2>
      <p class="nm-src">✓は手順を最後まで見たもの。クイズの最高点と推理の正解数も出ます。</p>
      <ul class="nm-cards">${state.index.map((x) => {
        const p = all[x.id] || {};
        const marks = [p.done ? "✓ 見た" : "", p.best != null ? `クイズ ${p.best}/10` : "", p.myst ? `推理 ${p.myst}` : ""].filter(Boolean);
        return `<li><button type="button" class="nm-card${x.id === state.data.id ? " is-cur" : ""}${p.done ? " is-done" : ""}" data-go="${esc(x.id)}">
          <b>${esc(x.title)}</b><span class="nm-card-lead">${esc(x.lead)}</span>
          <span class="nm-card-meta">${[x.words ? `${x.words}語` : "", x.steps ? `手順${x.steps}` : "", x.faults ? `障害${x.faults}` : "", (x.places || []).join("・")].filter(Boolean).map(esc).join("　")}</span>
          ${marks.length ? `<span class="nm-card-prog">${marks.map(esc).join("　")}</span>` : ""}</button></li>`;
      }).join("")}</ul>`;
    openPanel();
    panel.querySelector(".nm-card.is-cur")?.scrollIntoView({ block: "center" });
  };
  root.querySelector("[data-list]").addEventListener("click", () => { stopPlay(); endMystery(); clearSel(); renderList(); });
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("[data-go]");
    if (!b) return;
    scenarioSel.value = b.dataset.go;
    scenarioSel.dispatchEvent(new Event("change"));
    if (isPhone()) panel.classList.remove("is-open");
  });

  /* ---------- 苦手な語 ----------
     回答記録（quiz_results）で最後の答えが不正解の、用語集の語（ap-10-名前 など）と問題を集め、
     その語に赤い点を付ける。ログインしていなければ何もしない */
  let weakIds = null;
  const weakPanel = root.querySelector(".nm-weak-list");
  const isWeak = (n) => weakIds && ((n.marks || []).some((m) => weakIds.has(m.id)) || (n.qs || []).some((q) => weakIds.has(q)));
  const markWeak = () => {
    svgEl.querySelectorAll(".nm-weak").forEach((e) => e.remove());
    if (!weakIds || !weakIds.size || !state.data) { if (weakPanel) weakPanel.hidden = true; return; }
    const weak = [...state.byId.values()].filter((n) => !n.hdr && shown(n) && isWeak(n));
    weak.forEach((n) => {
      const head = n.el.querySelector(".nm-head");
      if (!head) return;
      if (n.lv === 1) el("circle", { cx: n.x + n.w / 2 + 24, cy: n.y + 4, r: 6, class: "nm-weak" }, head);
      else { const u = unit(n.lv); el("circle", { cx: n.x + 2 * u, cy: n.y + 2 * u, r: 4 * u, class: "nm-weak" }, head); }
    });
    // 一覧は同じ名前を1つにまとめる（同じ語が別の機器にも出るため）
    const seenL = new Set();
    const weakList = weak.filter((n) => (seenL.has(n.l) ? false : seenL.add(n.l)));
    state.weak = weakList;
    const btn = root.querySelector("[data-weak]");
    btn.hidden = !weakList.length;
    btn.textContent = `苦手な語（${weakList.length}）`;
    if (weakPanel) {
      weakPanel.hidden = !weakList.length;
      weakPanel.innerHTML = weakList.length ? `<h3>このシナリオの苦手な語（${weakList.length}）</h3><div class="nm-chips">${weakList.slice(0, 40).map(chip).join("")}</div>` : "";
    }
  };
  // 「苦手な語」ボタン：パネルに一覧を出す（語を押すとその語へ）
  root.querySelector("[data-weak]").addEventListener("click", () => {
    const weak = state.weak || [];
    clearSel();
    panel.innerHTML = `<button type="button" class="nm-close" data-close>閉じる</button>
      <h2>苦手な語（${weak.length}）</h2>
      <p class="nm-role">用語集のクイズや問題演習で、最後の答えが不正解だった語です。語を押すと、その語に寄って意味と問題が出ます。</p>
      <div class="nm-chips">${weak.map(chip).join("")}</div>`;
    openPanel();
  });
  const loadWeak = async () => {
    if (!window.StudySync || !window.StudySync.fetchAllStats) return;
    try {
      const rows = await window.StudySync.fetchAllStats();
      weakIds = new Set(rows.filter((r) => r.last_answer_correct === false).map((r) => r.question_id));
      markWeak();
    } catch (error) { console.error("[netmap]", error); }
  };
  // 空のパネル（使い方）の苦手な語のチップから語へ飛ぶ
  weakPanel?.addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (!go) return;
    e.preventDefault();
    e.stopPropagation();
    select(go.dataset.go, { zoom: true });
  });

  /* ---------- 層で絞る ----------
     凡例の層を押すと、その層の語だけを残して薄くし、「次へ」もその層の語が光る手順だけにする */
  root.querySelectorAll("[data-lyf]").forEach((b) => b.addEventListener("click", () => {
    const ly = b.dataset.lyf;
    state.lyf = state.lyf === ly ? "" : ly;
    root.querySelectorAll("[data-lyf]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.lyf === state.lyf)));
    if (state.lyf) svgEl.setAttribute("data-lyf", state.lyf); else svgEl.removeAttribute("data-lyf");
    showStep(-1);
  }));

  /* ---------- 推理モード ----------
     障害を1つ伏せて選び、最後に利用者に見える症状だけを出す。図の機器を押すと、その機器で見えること（障害の手順のうち
     その機器を通るもの）が手がかりとして出る。調べるのは3台まで。最後に原因を3つの障害から選ぶ。
     答えは recordAnswer("netmap-<シナリオ>-mystery-<障害>", "ネットワーク全体図", 正解か) */
  const mystery = { on: false, f: null, looked: [] };
  const MYSTERY_MAX = 3;
  const renderMystery = (msg = "") => {
    const f = mystery.f;
    const ok = (s) => !s.ip || s.ip === state.ip;
    const last = f.steps.filter(ok).slice(-1)[0];
    const left = MYSTERY_MAX - mystery.looked.length;
    panel.innerHTML = `<button type="button" class="nm-close" data-close data-mystery-end>やめる</button>
      <p class="nm-kana">推理モード・${esc(state.data.title)}</p>
      <h2>何が起きている？</h2>
      <h3>症状</h3><p class="nm-role">${esc(last ? last.t : "")}</p>
      <h3>調べた機器（あと${left}台）</h3>
      ${mystery.looked.length ? `<ul class="nm-clues">${mystery.looked.map((c) => `<li><b>${esc(c.l)}</b>${esc(c.t)}</li>`).join("")}</ul>` : `<p class="nm-src">地図を拡大して、図の機器を押してください（どの段の語を押しても、その機器を調べます）。3台まで調べられます。</p>`}
      ${left > 0 ? `<p class="nm-phone-only"><button type="button" class="nm-quiz-btn" data-mystery-map>地図で調べる</button></p>` : ""}
      ${msg ? `<p class="nm-src">${esc(msg)}</p>` : ""}
      <h3>原因はどれ？</h3>
      <ol class="nm-quiz-opts">${mystery.opts.map((o, j) => `<li><button type="button" data-myans="${j}">${esc(o.l)}</button></li>`).join("")}</ol>
      <div class="nm-quiz-after" hidden></div>`;
  };
  const startMystery = () => {
    stopPlay();
    const fs = state.data.faults || [];
    if (fs.length < 2) { panel.innerHTML = "<p>このシナリオには障害がないので、推理モードは使えません。</p>"; openPanel(); return; }
    faultSel.value = ""; state.fault = ""; markBroken(); showStep(-1); clearSel();
    mystery.on = true;
    mystery.f = pick(fs);
    mystery.opts = shuffle(fs);
    mystery.looked = [];
    root.classList.add("is-mystery");
    renderMystery();
    openPanel();
  };
  const endMystery = () => { mystery.on = false; root.classList.remove("is-mystery"); clearMarks("is-looked"); };
  const investigate = (n) => {
    const dev = deviceOf(n);
    const f = mystery.f;
    if (mystery.looked.some((c) => c.id === dev.id)) { renderMystery(`${dev.l} はもう調べました。`); openPanel(); return; }
    if (mystery.looked.length >= MYSTERY_MAX) { renderMystery("調べられるのは3台までです。原因を選んでください。"); openPanel(); return; }
    const ok = (s) => !s.ip || s.ip === state.ip;
    // その機器を通る障害の手順を手がかりにする。壊れた機器そのものなら、最初に通る手順を「ここで止まっている」として出す
    const fsteps = f.steps.filter(ok);
    const symptom = fsteps[fsteps.length - 1];
    const hits = fsteps.filter((s) => s !== symptom && s.path.includes(dev.id));
    let t;
    if (dev.id === f.at) t = `：この機器で様子がおかしい。${hits.length ? hits[0].t : ""}`;
    else if (hits.length) t = `：通信はここを通っている。${hits[0].t}`;
    else if (symptom && symptom.path.includes(dev.id)) t = "：利用者の端末。症状のとおりで、ほかに手がかりはない。";
    else t = "：この機器では、ふだんと違うところは見つからない。";
    mystery.looked.push({ id: dev.id, l: dev.full || dev.l, t });
    dev.el.classList.add("is-looked");
    renderMystery();
    if (isPhone()) openPanel();
  };
  root.querySelector("[data-mystery]").addEventListener("click", startMystery);
  panel.addEventListener("click", (e) => {
    if (e.target.closest("[data-mystery-end]")) { endMystery(); return; }
    if (e.target.closest("[data-mystery-again]")) { startMystery(); return; }
    if (e.target.closest("[data-mystery-map]")) { panel.classList.remove("is-open"); return; }
    const b = e.target.closest("[data-myans]");
    if (!b || b.disabled || !mystery.f) return;
    const pickF = mystery.opts[Number(b.dataset.myans)], right = pickF === mystery.f;
    panel.querySelectorAll("[data-myans]").forEach((x, k) => { x.disabled = true; if (mystery.opts[k] === mystery.f) x.classList.add("is-right"); else if (x === b) x.classList.add("is-wrong"); });
    if (typeof window.recordAnswer === "function") window.recordAnswer(`netmap-${state.data.id}-mystery-${mystery.f.id}`, "ネットワーク全体図", right);
    if (right) progSet(state.data.id, { myst: (progAll()[state.data.id]?.myst || 0) + 1 });
    const f = mystery.f;
    endMystery();
    const after = panel.querySelector(".nm-quiz-after");
    after.hidden = false;
    after.innerHTML = `<p class="nm-quiz-res ${right ? "is-right" : "is-wrong"}">${right ? "正解" : "不正解"}（${esc(f.l)}）</p>
      <p>壊れていたのは <b>${esc(state.byId.get(f.at)?.l || f.at)}</b>。</p>
      ${f.check ? `<p class="nm-check"><b>切り分け</b>${esc(f.check)}</p>` : ""}
      <div class="nm-chips"><button type="button" data-mystery-show>障害の流れを見る</button><button type="button" data-mystery-again>もう一問</button></div>`;
    after.querySelector("[data-mystery-show]").addEventListener("click", () => {
      faultSel.value = f.id; faultSel.dispatchEvent(new Event("change"));
      if (isPhone()) panel.classList.remove("is-open");
    });
  });

  /* ---------- クイズ ----------
     シナリオのデータから自動で作る4種類：次に起こる手順／語が働く機器／欄が書き換わる区間／障害の原因。
     答えは recordAnswer("netmap-<シナリオ>-<種類>-<鍵>", "ネットワーク全体図", 正解か) で回答記録に残す */
  const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const deviceOf = (n) => { let p = n; while (p.parent) p = p.parent; return p; };
  const short = (t, n = 70) => (t.length > n ? `${t.slice(0, n)}…` : t);

  const makeQuiz = () => {
    const d = state.data;
    const ok = (s) => !s.ip || s.ip === state.ip;
    const list = d.steps.filter(ok);
    const qs = [];
    // 1. 次に起こる手順
    for (let i = 0; i < list.length - 1; i += 1) {
      const wrong = shuffle(list.filter((_, j) => j !== i && j !== i + 1 && list[j].t !== list[i + 1].t)).slice(0, 3);
      if (wrong.length < 3) continue;
      qs.push({ type: "next", key: `${d.steps.indexOf(list[i])}`, q: `この次に起こるのはどれ？`, ctx: list[i].t,
        opts: shuffle([{ t: list[i + 1].t, ok: true }, ...wrong.map((w) => ({ t: w.t }))]),
        why: `${i + 2}番目の手順。`, show: () => showStep(i + 1) });
    }
    // 2. 語が働く機器
    const devs = d.devices.map((x) => state.byId.get(x.id)).filter(Boolean);
    const terms = [...state.byId.values()].filter((n) => n.lv >= 2 && n.lv <= 4 && !n.hdr && shown(n) && n.r);
    terms.forEach((n) => {
      const dev = deviceOf(n);
      const others = shuffle(devs.filter((x) => x !== dev && x.l !== dev.l)).slice(0, 3);
      if (others.length < 3) return;
      qs.push({ type: "where", key: n.id, q: `「${n.l}」が出てくるのはどの機器？`, ctx: (n.info && n.info.meaning) || (n.own && n.own.d) || "",
        opts: shuffle([{ t: dev.full || dev.l, ok: true }, ...others.map((x) => ({ t: x.full || x.l }))]),
        why: `${dev.full || dev.l} の中の語。`, show: () => select(n.id, { zoom: true }) });
    });
    // 3. 欄が書き換わる区間（その手順の中で1か所だけ変わる欄）
    d.steps.forEach((s, si) => {
      if (!ok(s) || !s.pk || s.pk.length < 3) return;
      const name = (id) => state.byId.get(id)?.l ?? id;
      const segs = s.pk.map((c) => `${name(c.seg[0])} → ${name(c.seg[1])}`);
      if (new Set(segs).size !== segs.length) return;
      const keys = new Set(); s.pk.forEach((c) => Object.keys(c).forEach((k) => { if (!["seg", "note"].includes(k)) keys.add(k); }));
      keys.forEach((k) => {
        const ch = [];
        s.pk.forEach((c, j) => { if (j && pkVal(c[k]) != null && pkVal(s.pk[j - 1][k]) != null && pkVal(c[k]) !== pkVal(s.pk[j - 1][k])) ch.push(j); });
        if (ch.length !== 1) return;
        const j = ch[0];
        const lab = (PK_ROWS.find(([x]) => x === k) || [k, k])[1] ?? (state.ip === 4 ? "TTL" : "ホップリミット");
        qs.push({ type: "pk", key: `${si}-${k}`, q: `この手順で「${lab}」が書き換わるのはどの区間？`, ctx: s.t,
          opts: shuffle(segs.map((t, x) => ({ t, ok: x === j }))),
          why: `${pkVal(s.pk[j - 1][k])} → ${pkVal(s.pk[j][k])}。${pkVal(s.pk[j].note) || ""}`, show: () => { faultSel.value = ""; state.fault = ""; markBroken(); showStep(list.indexOf(s)); } });
      });
    });
    // 4. 障害の原因（症状から当てる）
    const fs = d.faults || [];
    if (fs.length >= 2) fs.forEach((f) => {
      const last = f.steps.filter(ok).slice(-1)[0];
      if (!last) return;
      qs.push({ type: "fault", key: f.id, q: "この症状の原因はどれ？", ctx: last.t,
        opts: shuffle(fs.map((g) => ({ t: g.l, ok: g === f }))),
        why: f.check ? `切り分け：${f.check}` : "", show: () => { faultSel.value = f.id; faultSel.dispatchEvent(new Event("change")); } });
    });
    // 5. 値を当てる（封筒の中身の空欄。前の区間の値をヒントに、書き換わった後の値を選ぶ）
    const allVals = {};
    d.steps.forEach((s) => ok(s) && (s.pk || []).forEach((c) => Object.keys(c).forEach((k) => { const v = pkVal(c[k]); if (k !== "seg" && k !== "note" && v != null) (allVals[k] ||= new Set()).add(v); })));
    d.steps.forEach((s, si) => {
      if (!ok(s) || !s.pk) return;
      const name = (id) => state.byId.get(id)?.l ?? id;
      s.pk.forEach((c, j) => {
        if (!j) return;
        Object.keys(c).forEach((k) => {
          if (k === "seg" || k === "note") return;
          const v = pkVal(c[k]), prev = pkVal(s.pk[j - 1][k]);
          if (v == null || prev == null || v === prev) return;
          const pool = shuffle([...(allVals[k] || [])].filter((x) => x !== v && x !== prev)).slice(0, 2);
          const opts = [...new Set([v, prev, ...pool])].slice(0, 4);
          if (opts.length < 3) return;
          const lab = (PK_ROWS.find(([x]) => x === k) || [k, k])[1] ?? (state.ip === 4 ? "TTL" : "ホップリミット");
          qs.push({ type: "val", key: `${si}-${j}-${k}`, q: `「${name(c.seg[0])} → ${name(c.seg[1])}」の区間で、「${lab}」に入るのはどれ？`,
            ctx: `${s.t}（前の区間「${name(s.pk[j - 1].seg[0])} → ${name(s.pk[j - 1].seg[1])}」では ${prev}）`,
            opts: shuffle(opts.map((t) => ({ t, ok: t === v }))),
            why: pkVal(c.note) || `${prev} → ${v} に書き換わる。`, show: () => { faultSel.value = ""; state.fault = ""; markBroken(); showStep(list.indexOf(s)); } });
        });
      });
    });
    // 6. 並べ替え（続いた4つの手順をばらして、起こる順に押す）
    for (let i = 0; i + 4 <= list.length; i += 2) {
      const part = list.slice(i, i + 4);
      if (new Set(part.map((x) => x.t)).size < 4) continue;
      qs.push({ type: "order", key: `${d.steps.indexOf(part[0])}`, q: "起こる順に押してください", ctx: "",
        seq: part.map((x) => x.t), opts: shuffle(part.map((x, k) => ({ t: x.t, k }))),
        why: `${i + 1}〜${i + 4}番目の手順。`, show: () => showStep(i) });
    }
    // 7. 道順（その手順で封筒が通る機器を、通る順に押す。同じ機器を2回通らない3〜6台の手順だけ）
    list.forEach((s, i) => {
      const p = s.path.filter((id, k) => id !== s.path[k - 1]);
      if (p.length < 3 || p.length > 6 || new Set(p).size !== p.length) return;
      const pathDevs = p.map((id) => state.byId.get(id)).filter(Boolean);
      if (pathDevs.length !== p.length) return;
      // まぎらわしい機器：経路の機器と同じ区間か、隣の区間にある機器から2台
      const zs = new Set(pathDevs.map((n) => n.zone));
      const near = shuffle(devs.filter((x) => !p.includes(x.id) && zs.has(x.zone)));
      const extra = (near.length >= 2 ? near : shuffle(devs.filter((x) => !p.includes(x.id)))).slice(0, 2);
      const name = (n) => n.full || n.l;
      if (new Set([...pathDevs, ...extra].map(name)).size !== pathDevs.length + extra.length) return;
      qs.push({ type: "route", key: `${d.steps.indexOf(s)}`, q: `この手順で封筒が通る ${p.length} 台の機器を、通る順に押してください`, ctx: s.t,
        seq: pathDevs.map(name), opts: shuffle([...pathDevs.map((n, k) => ({ t: name(n), k, id: n.id })), ...extra.map((n) => ({ t: name(n), k: -1, id: n.id }))]),
        why: `${i + 1}番目の手順。`, show: () => { faultSel.value = ""; state.fault = ""; markBroken(); showStep(i); } });
    });
    // 種類がかたよらないよう、種類ごとに混ぜて10問
    const by = {}; qs.forEach((q) => (by[q.type] ||= []).push(q));
    Object.keys(by).forEach((k) => { by[k] = shuffle(by[k]); });
    const out = [];
    while (out.length < 10 && Object.values(by).some((a) => a.length)) for (const k of shuffle(Object.keys(by))) { if (by[k].length && out.length < 10) out.push(by[k].pop()); }
    return out;
  };

  const quiz = { qs: [], i: 0, score: 0 };
  const QUIZ_KIND = { next: "手順", where: "語の場所", pk: "書き換わり", fault: "障害", val: "封筒の中身", order: "並べ替え", route: "道順" };
  const renderQuiz = () => {
    if (quiz.i >= quiz.qs.length) {
      const prev = progAll()[state.data.id]?.best;
      if (quiz.qs.length === 10 && (prev == null || quiz.score > prev)) progSet(state.data.id, { best: quiz.score });
      panel.innerHTML = `<button type="button" class="nm-close" data-close>閉じる</button>
        <h2>クイズの結果</h2><p class="nm-quiz-score">${quiz.qs.length}問中 ${quiz.score}問 正解</p>
        <p>答えは回答記録に残りました（ログインしているとき）。</p>
        <div class="nm-chips"><button type="button" data-quiz-again>もう一度（別の10問）</button></div>`;
      return;
    }
    const q = quiz.qs[quiz.i];
    panel.innerHTML = `<button type="button" class="nm-close" data-close>閉じる</button>
      <p class="nm-kana">クイズ ${quiz.i + 1}／${quiz.qs.length}・${QUIZ_KIND[q.type]}</p>
      <h2>${esc(q.q)}</h2>
      ${q.ctx ? `<p class="nm-role">${esc(q.ctx)}</p>` : ""}
      ${q.type === "order" || q.type === "route"
        ? `<ol class="nm-quiz-opts is-order${q.type === "route" ? " is-route" : ""}">${q.opts.map((o, j) => `<li><button type="button" data-ord="${j}"><b class="nm-ord-no"></b>${esc(o.t)}</button></li>`).join("")}</ol>`
        : `<ol class="nm-quiz-opts">${q.opts.map((o, j) => `<li><button type="button" data-ans="${j}">${esc(o.t)}</button></li>`).join("")}</ol>`}
      <div class="nm-quiz-after" hidden></div>`;
    quiz.picked = [];
  };
  // 採点のあとの共通部分（記録・解説・次へ）
  const afterAnswer = (q, right, extra = "") => {
    if (right) quiz.score += 1;
    if (typeof window.recordAnswer === "function") window.recordAnswer(`netmap-${state.data.id}-${q.type}-${q.key}`, "ネットワーク全体図", right);
    const after = panel.querySelector(".nm-quiz-after");
    after.hidden = false;
    after.innerHTML = `<p class="nm-quiz-res ${right ? "is-right" : "is-wrong"}">${right ? "正解" : "不正解"}</p>
      ${extra}${q.why ? `<p>${esc(q.why)}</p>` : ""}
      <div class="nm-chips"><button type="button" data-quiz-show>図で見る</button><button type="button" data-quiz-next class="nm-quiz-next">${quiz.i + 1 < quiz.qs.length ? "次の問題" : "結果を見る"}</button></div>`;
  };
  const startQuiz = () => {
    endMystery(); stopPlay();
    quiz.qs = makeQuiz(); quiz.i = 0; quiz.score = 0;
    if (!quiz.qs.length) { panel.innerHTML = "<p>このシナリオではクイズを作れませんでした。</p>"; openPanel(); return; }
    clearSel();
    renderQuiz();
    openPanel();
  };
  root.querySelector("[data-quiz]").addEventListener("click", startQuiz);
  panel.addEventListener("click", (e) => {
    if (e.target.closest("[data-quiz-again]")) { startQuiz(); return; }
    if (e.target.closest("[data-quiz-next]")) { quiz.i += 1; renderQuiz(); panel.scrollTop = 0; return; }
    if (e.target.closest("[data-quiz-show]")) {
      const q = quiz.qs[quiz.i];
      if (isPhone()) panel.classList.remove("is-open");
      const keep = panel.innerHTML;
      q.show();
      // 語を選ぶとパネルが意味に変わるので、クイズの画面に戻しておく
      panel.innerHTML = keep;
      if (isPhone()) panel.classList.remove("is-open");
      return;
    }
    // 並べ替え：押した順に番号を付け、4つ押したら採点（押し直しは、番号の付いたものをもう一度押す）
    const o = e.target.closest("[data-ord]");
    if (o && !o.disabled && ["order", "route"].includes(quiz.qs[quiz.i]?.type)) {
      const q = quiz.qs[quiz.i], j = Number(o.dataset.ord);
      const at = quiz.picked.indexOf(j);
      if (at >= 0) quiz.picked.splice(at, 1); else quiz.picked.push(j);
      panel.querySelectorAll("[data-ord]").forEach((b, x) => { const p = quiz.picked.indexOf(x); b.querySelector(".nm-ord-no").textContent = p >= 0 ? String(p + 1) : ""; b.classList.toggle("is-picked", p >= 0); });
      if (q.type === "route") {
        // 押した機器を図でも印にする
        clearMarks("is-looked");
        quiz.picked.forEach((x) => state.byId.get(q.opts[x].id)?.el.classList.add("is-looked"));
      }
      if (quiz.picked.length === q.seq.length) {
        const right = quiz.picked.every((x, k) => q.opts[x].k === k);
        panel.querySelectorAll("[data-ord]").forEach((b, x) => {
          b.disabled = true;
          const p = quiz.picked.indexOf(x);
          if (p >= 0) b.classList.add(p === q.opts[x].k ? "is-right" : "is-wrong");
          else if (q.opts[x].k >= 0) b.classList.add("is-wrong");
        });
        if (q.type === "route") clearMarks("is-looked");
        const ans = q.type === "route" ? `<p class="nm-ord-answer">${q.seq.map(esc).join(" → ")}</p>` : `<ol class="nm-ord-answer">${q.seq.map((t) => `<li>${esc(short(t, 80))}</li>`).join("")}</ol>`;
        afterAnswer(q, right, right ? "" : ans);
      }
      return;
    }
    const a = e.target.closest("[data-ans]");
    if (!a || a.disabled) return;
    const q = quiz.qs[quiz.i];
    const j = Number(a.dataset.ans), right = !!q.opts[j].ok;
    panel.querySelectorAll("[data-ans]").forEach((b, x) => { b.disabled = true; if (q.opts[x].ok) b.classList.add("is-right"); else if (x === j) b.classList.add("is-wrong"); });
    afterAnswer(q, right);
  });

  /* ---------- 覚えておく ---------- */
  let saveTimer = 0;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const t = state.t;
      if (!t || !state.data) return;
      try {
        localStorage.setItem(STORE, JSON.stringify({ s: state.data.id, ip: state.ip, x: t.x, y: t.y, k: t.k, vw: canvasBox.clientWidth }));
      } catch { /* 保存できなくても動きは変わらない */ }
    }, 400);
  };

  /* ---------- 読み込み ---------- */
  const build = (keepView) => {
    const t = state.t;
    layout();
    draw();
    buildMini();
    if (keepView && t) svg.call(zoom.transform, t);
    else svg.call(zoom.transform, fitTransform());
    refresh();
    markBroken();
    markWeak();
    showStep(-1);
  };

  const loadScenario = async (id, restore) => {
    const res = await fetch(`netmap/${id}.json`);
    state.data = await res.json();
    if (state.data.geo && !state.japan) state.japan = await (await fetch("netmap/japan.json")).json();
    root.querySelector("[data-lead]").textContent = state.data.lead;
    document.title = `ネットワーク全体図｜${state.data.title}`;
    fillFaults();
    endMystery();
    stopPlay();
    root.querySelector("[data-read]").href = `netmap-read.html?s=${encodeURIComponent(id)}&ip=${state.ip}`;
    clearSel();
    layout();
    draw();
    buildMini();
    if (restore && saved.s === id && saved.k && Math.abs((saved.vw || 0) - canvasBox.clientWidth) < 200) {
      svg.call(zoom.transform, d3.zoomIdentity.translate(saved.x, saved.y).scale(saved.k));
    } else {
      svg.call(zoom.transform, fitTransform());
    }
    refresh();
    markWeak();
    showStep(-1);
  };

  root.querySelectorAll("[data-ip]").forEach((b) => b.addEventListener("click", () => {
    stopPlay();
    const ip = Number(b.dataset.ip);
    if (ip === state.ip) return;
    state.ip = ip;
    root.querySelector("[data-read]").href = `netmap-read.html?s=${encodeURIComponent(state.data.id)}&ip=${ip}`;
    root.querySelectorAll("[data-ip]").forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.ip) === ip)));
    clearSel();
    build(true);
  }));

  scenarioSel.addEventListener("change", () => loadScenario(scenarioSel.value, false));

  window.addEventListener("resize", () => { if (state.data) refresh(); });

  const start = async () => {
    setupZoom();
    root.querySelectorAll("[data-ip]").forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.ip) === state.ip)));
    try {
      const index = await (await fetch("netmap/index.json")).json();
      state.index = index.scenarios;
      scenarioSel.innerHTML = index.scenarios.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join("");
      labelScenarios();
      // 用語集の「全体図で見る」から来たときは ?s=シナリオ&n=語 を開いて、その語に寄る
      const q = new URLSearchParams(location.search);
      const want = q.get("s"), wantNode = q.get("n");
      const has = (id) => index.scenarios.some((s) => s.id === id);
      const first = has(want) ? want : has(saved.s) ? saved.s : index.scenarios[0].id;
      scenarioSel.value = first;
      await loadScenario(first, !has(want));
      loadWeak();
      if (has(want) && wantNode && state.byId.get(wantNode)) {
        const n = state.byId.get(wantNode);
        if (n.ip && n.ip !== state.ip) root.querySelector(`[data-ip="${n.ip}"]`).click();
        setTimeout(() => select(wantNode, { zoom: true }), 300);
      }
    } catch (error) {
      console.error("[netmap]", error);
      panel.innerHTML = `<p>全体図のデータを読み込めませんでした。通信の状態を確かめて、もう一度開いてください。</p>`;
    }
  };

  start();
})();
