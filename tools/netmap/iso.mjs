#!/usr/bin/env node
/*
  ネットワーク全体図の「立体風の絵」（斜め上から見た等角投影の機器）を作る。
    node tools/netmap/iso.mjs   … assets/icons/iso/<名前>.svg を書き出す

  絵はすべてこのファイルの中で箱・円柱などの組み合わせとして描く（自作・外部の素材なし）。
  面の色は CSS のクラス（iso-<材質>-t/l/r＝上面・左の面・右の面）で付け、
  ページ側の netmap.css が植物園風の色（明るい／暗い配色の両方）を当てる。
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "assets/icons/iso");

const C = Math.cos(Math.PI / 6), S = 0.5;
// 等角投影：x は右下、y は左下、z は上へ
const P = (x, y, z) => [(x - y) * C, (x + y) * S - z];
const f = (n) => Math.round(n * 100) / 100;
const pts = (list) => list.map(([x, y, z]) => P(x, y, z).map(f).join(",")).join(" ");

class Pic {
  constructor() { this.parts = []; this.xs = []; this.ys = []; }
  track(list) { list.forEach(([x, y, z]) => { const [a, b] = P(x, y, z); this.xs.push(a); this.ys.push(b); }); }
  poly(list, cls) { this.track(list); this.parts.push(`<polygon class="${cls}" points="${pts(list)}"/>`); return this; }
  // 箱：上面・手前左（y の大きい面）・手前右（x の大きい面）の3面を描く
  box(x, y, z, dx, dy, dz, m) {
    const X = x + dx, Y = y + dy, Z = z + dz;
    this.poly([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], `iso-${m}-l`);
    this.poly([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], `iso-${m}-r`);
    this.poly([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], `iso-${m}-t`);
    return this;
  }
  // 手前左の面（y=一定）に貼る板（画面・ポートなど）
  faceL(x, y, z, dx, dz, m) { return this.poly([[x, y, z], [x + dx, y, z], [x + dx, y, z + dz], [x, y, z + dz]], `iso-${m}-l`); }
  // 手前右の面（x=一定）に貼る板
  faceR(x, y, z, dy, dz, m) { return this.poly([[x, y, z], [x, y + dy, z], [x, y + dy, z + dz], [x, y, z + dz]], `iso-${m}-r`); }
  // 上面（z=一定）に貼る板
  faceT(x, y, z, dx, dy, m) { return this.poly([[x, y, z], [x + dx, y, z], [x + dx, y + dy, z], [x, y + dy, z]], `iso-${m}-t`); }
  // 縦の円柱（上の楕円と胴）
  cyl(cx, cy, z, r, h, m) {
    const n = 36, top = [], bot = [];
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      top.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z + h]);
      bot.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z]);
    }
    // 胴は手前半分（画面で下に来る側）だけ見える。左右の端の点で切る
    const scr = (p) => P(...p)[0];
    let iL = 0, iR = 0;
    top.forEach((p, i) => { if (scr(p) < scr(top[iL])) iL = i; if (scr(p) > scr(top[iR])) iR = i; });
    const front = [];
    for (let i = iR; ; i = (i + 1) % n) { front.push(i); if (i === iL) break; }
    const body = [...front.map((i) => bot[i]), ...front.slice().reverse().map((i) => top[i])];
    this.poly(body, `iso-${m}-l`);
    this.poly(top, `iso-${m}-t`);
    return this;
  }
  // 画面上の円（地球・雲のふくらみ）
  circle(x, y, z, r, cls) {
    const [a, b] = P(x, y, z);
    this.xs.push(a - r, a + r); this.ys.push(b - r, b + r);
    this.parts.push(`<circle class="${cls}" cx="${f(a)}" cy="${f(b)}" r="${f(r)}"/>`);
    return this;
  }
  ellipse(x, y, z, rx, ry, cls) {
    const [a, b] = P(x, y, z);
    this.parts.push(`<ellipse class="${cls}" cx="${f(a)}" cy="${f(b)}" rx="${f(rx)}" ry="${f(ry)}"/>`);
    return this;
  }
  svg() {
    const pad = 1.2;
    const x0 = Math.min(...this.xs) - pad, y0 = Math.min(...this.ys) - pad;
    const w = Math.max(...this.xs) + pad - x0, h = Math.max(...this.ys) + pad - y0;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x0)} ${f(y0)} ${f(w)} ${f(h)}">${this.parts.join("")}</svg>\n`;
  }
}

const pics = {
  // パソコン：モニター・台・キーボード
  pc: () => new Pic().box(6, 3, 0, 3, 2, 3, "body").box(1, 4, 3, 13, 1.2, 9, "dark").faceL(1.8, 5.2, 3.8, 11.4, 7.4, "screen").box(1, 8, 0, 13, 4, 0.7, "body"),
  // ノートパソコン
  laptop: () => new Pic().box(0, 0, 0, 14, 9, 0.8, "body").box(0, 0, 0.8, 14, 0.7, 9, "dark").faceL(0.8, 0.7, 1.6, 12.4, 7.4, "screen").faceT(2, 3, 0.8, 10, 4, "dark"),
  // スマホ（立てた姿）
  phone: () => new Pic().box(0, 0, 0, 6, 1, 12, "dark").faceL(0.5, 1, 1, 5, 10, "screen"),
  // 卓上の電話機（IP 電話）：台・傾いた画面・受話器
  deskphone: () => new Pic().box(0, 0, 0, 12, 10, 3, "body").box(1, 1, 3, 3, 8, 1.6, "dark").faceT(5, 2, 3, 6, 5, "screen").box(6, 8, 3, 5, 1.5, 0.6, "dark"),
  // センサー（IoT）：小さな箱と、上に突き出た測る部分
  sensor: () => new Pic().box(0, 0, 0, 8, 6, 5, "body").faceL(1, 6, 1.5, 2.5, 2, "screen").faceL(5, 6, 3, 1, 1, "led").box(3, 2, 5, 1.5, 1.5, 5, "accent"),
  // 監視カメラ（IoT 機器）：台と筒
  camera: () => new Pic().box(4, 4, 0, 4, 4, 1, "dark").box(5.4, 5.4, 1, 1.2, 1.2, 4, "dark").box(0, 3, 5, 12, 6, 4, "body").faceL(0.4, 9, 5.8, 3, 2.4, "dark"),
  // テレビ
  tv: () => new Pic().box(7, 3, 0, 5, 3, 1, "body").box(9, 4, 1, 1, 1, 2.5, "body").box(0, 4, 3.5, 19, 1, 11, "dark").faceL(0.6, 5, 4.1, 17.8, 9.8, "screen"),
  // ゲーム機
  console: () => new Pic().box(0, 0, 0, 12, 9, 3, "body").faceL(1, 9, 1, 4, 1, "dark").box(9, 9, 1.2, 1, 0.1, 0.6, "led").box(3, 11, 0, 6, 3, 1.2, "dark"),
  // ルーター：薄い箱とアンテナ2本、表のランプ
  router: () => new Pic().box(1, 7, 3, 0.7, 0.7, 8, "dark").box(12, 7, 3, 0.7, 0.7, 8, "dark").box(0, 0, 0, 14, 9, 3, "body").faceL(2, 9, 1, 0.8, 0.8, "led").faceL(4, 9, 1, 0.8, 0.8, "led").faceL(6, 9, 1, 0.8, 0.8, "led"),
  // スイッチ：横長の箱と表のポート
  switch: () => { const p = new Pic().box(0, 0, 0, 20, 8, 2.6, "body"); for (let i = 0; i < 8; i += 1) p.faceL(1.2 + i * 2.3, 8, 0.6, 1.6, 1.3, "dark"); return p.faceR(20, 1, 0.8, 1, 1, "led"); },
  // 負荷分散装置：スイッチに色の帯
  lb: () => { const p = new Pic().box(0, 0, 0, 16, 9, 3, "body").faceT(0, 3.5, 3, 16, 2, "accent"); for (let i = 0; i < 4; i += 1) p.faceL(1.5 + i * 3.5, 9, 0.8, 2.4, 1.4, "dark"); return p; },
  // サーバー（縦長の筐体）
  server: () => { const p = new Pic().box(0, 0, 0, 8, 12, 20, "body"); for (let i = 0; i < 5; i += 1) p.faceL(0.8, 12, 3 + i * 3.2, 6.4, 1.6, "dark"); return p.faceL(1.2, 12, 18, 1, 0.8, "led").faceL(3, 12, 18, 1, 0.8, "led"); },
  // サーバーラック
  rack: () => { const p = new Pic().box(0, 0, 0, 12, 12, 24, "dark"); for (let i = 0; i < 6; i += 1) p.faceL(1, 12, 1.5 + i * 3.6, 10, 2.8, "body").faceL(1.6, 12, 2.6 + i * 3.6, 1, 0.6, "led"); return p; },
  // DNS などの名前のサーバー：葉の色の筐体
  dns: () => { const p = new Pic().box(0, 0, 0, 8, 12, 18, "leaf"); for (let i = 0; i < 4; i += 1) p.faceL(0.8, 12, 3 + i * 3.4, 6.4, 1.8, "dark"); return p.faceL(1.2, 12, 16, 1, 0.8, "led"); },
  // データベース：重ねた円柱
  db: () => new Pic().cyl(6, 6, 0, 6, 4.5, "body").cyl(6, 6, 4.7, 6, 4.5, "body").cyl(6, 6, 9.4, 6, 4.5, "accent"),
  // ファイアウォール：レンガの壁
  firewall: () => {
    const p = new Pic().box(0, 0, 0, 18, 4, 10, "brick");
    for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) p.faceL(0.3 + c * 4.5 + (r % 2 ? 2.2 : 0) - (r % 2 && c === 3 ? 4.5 : 0), 4, 0.3 + r * 2.45, 4.1, 2.1, "brick2");
    return p;
  },
  // セキュリティ装置：箱と盾の印
  shield: () => new Pic().box(0, 0, 0, 13, 10, 4.5, "body").poly([[4, 2.5, 4.5], [9, 2.5, 4.5], [9, 5.5, 4.5], [6.5, 8.5, 4.5], [4, 5.5, 4.5]], "iso-accent-t").faceL(1, 10, 1.2, 1, 1, "led"),
  // 監視装置（IDS・IPS）：箱とレーダーの皿
  radar: () => new Pic().box(0, 0, 0, 12, 10, 4, "body").box(5.5, 4.5, 4, 1, 1, 3, "dark").cyl(6, 5, 7, 4, 0.8, "accent"),
  // インターネットの中の大きなルーター：地球と台
  globe: () => new Pic().box(0, 0, 0, 14, 14, 2, "body").circle(7, 7, 10, 8, "iso-globe").ellipse(7, 7, 10, 8, 3, "iso-line").ellipse(7, 7, 10, 3.2, 8, "iso-line").ellipse(7, 7, 13.5, 6.5, 1.2, "iso-line").ellipse(7, 7, 6.5, 6.5, 1.2, "iso-line"),
  // 基地局・アンテナの塔
  tower: () => new Pic().box(0, 0, 0, 10, 10, 1.5, "body").box(4, 4, 1.5, 2, 2, 22, "dark").box(3, 6, 17, 1, 0.5, 5, "body").box(6, 6, 17, 1, 0.5, 5, "body").box(6, 3, 17, 0.5, 1, 5, "body").box(4.5, 4.5, 23.5, 1, 1, 1, "led"),
  // 無線LANのアクセスポイント：平たい円盤
  ap: () => new Pic().cyl(7, 7, 0, 7, 2, "body").ellipse(7, 7, 2, 2, 1, "iso-led"),
  // クラウド：ふくらみを重ねた雲
  cloud: () => new Pic().box(1, 1, 0, 16, 9, 2, "cloudbase").circle(5, 9, 5, 4.2, "iso-cloud").circle(10, 7, 8, 5.4, "iso-cloud").circle(15, 4, 5.5, 4.4, "iso-cloud").circle(9, 10, 3.5, 3.8, "iso-cloud"),
  // 家：壁・屋根・窓・戸
  house: () => new Pic().box(0, 0, 0, 14, 11, 8, "wall")
    .poly([[0, 11, 8], [14, 11, 8], [14, 5.5, 14], [0, 5.5, 14]], "iso-roof-l")
    .poly([[14, 0, 8], [14, 11, 8], [14, 5.5, 14]], "iso-wall-r")
    .faceL(2, 11, 0, 3, 5.5, "dark").faceL(8, 11, 3, 4, 3, "screen").faceR(14, 3, 3, 4, 3, "screen")
    .box(10, 2, 11, 2, 2, 5, "brick"),
  // 事務所・本社のビル
  office: () => { const p = new Pic().box(0, 0, 0, 12, 10, 22, "wall"); for (let r = 0; r < 5; r += 1) for (let c = 0; c < 3; c += 1) { p.faceL(1 + c * 3.8, 10, 3 + r * 3.8, 2.6, 2.4, "screen"); p.faceR(12, 1 + c * 3.1, 3 + r * 3.8, 2, 2.4, "screen"); } return p.faceL(4.8, 10, 0, 2.4, 2.4, "dark"); },
  // データセンターの建物：横長の箱と屋上の機械
  dc: () => { const p = new Pic().box(0, 0, 0, 22, 13, 9, "wall"); for (let c = 0; c < 6; c += 1) p.faceL(1.2 + c * 3.5, 13, 3, 2.4, 4.5, "dark"); return p.box(3, 2, 9, 4, 4, 2, "body").box(10, 2, 9, 4, 4, 2, "body").box(17, 3, 9, 3, 6, 3, "dark").faceL(1.2, 13, 0, 2, 2.4, "dark"); },
};

fs.mkdirSync(OUT, { recursive: true });
for (const [name, make] of Object.entries(pics)) fs.writeFileSync(path.join(OUT, `${name}.svg`), make().svg());
console.log(`立体風の絵 ${Object.keys(pics).length} 枚: ${Object.keys(pics).join("・")}`);
