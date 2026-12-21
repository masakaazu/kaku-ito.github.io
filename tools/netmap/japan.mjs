/* 日本地図（段1の下地）を作る。地図データは Natural Earth（パブリックドメイン）を
   TopoJSON にした world-atlas の countries-10m.json を使う。
   使い方（一度だけ。出来た common/netmap/japan.json をコミットする）:
     mkdir -p /tmp/jpmap && cd /tmp/jpmap && npm i d3-geo@3 topojson-client@3 world-atlas@2.0.2
     NODE_PATH=/tmp/jpmap/node_modules node --preserve-symlinks <repo>/tools/netmap/japan.mjs /tmp/jpmap/node_modules/world-atlas/countries-10m.json
   投影はメルカトル。ページ側は d3.geoMercator().scale(scale).translate(translate) で同じ位置に点を置ける。 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(path.join(process.env.NODE_PATH || ".", "x.js"));
const { feature } = require("topojson-client");
const { geoMercator, geoPath } = require("d3-geo");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const src = process.argv[2];
const topo = JSON.parse(fs.readFileSync(src, "utf8"));
const jp = feature(topo, topo.objects.countries).features.find((f) => f.properties.name === "Japan");

// 沖縄本島から関東までが 1000×800 に入るように合わせる（北海道は枠の外に出てよい）
const W = 1000, H = 800;
const proj = geoMercator().fitExtent([[20, 20], [W - 20, H - 20]], { type: "MultiPoint", coordinates: [[126.9, 24.9], [142.2, 37.6]] });
const area = geoPath(proj);
// 画面でほとんど見えない小さな島は落とす（面積 0.02 未満）
const polys = jp.geometry.coordinates.filter((p) => area.area({ type: "Polygon", coordinates: p }) > 0.02);
const d = geoPath(proj).digits(2)({ type: "MultiPolygon", coordinates: polys });

const out = {
  source: "Natural Earth 1:10m（パブリックドメイン）／world-atlas 2.0.2",
  width: W,
  height: H,
  scale: proj.scale(),
  translate: proj.translate(),
  d,
};
fs.writeFileSync(path.join(ROOT, "common/netmap/japan.json"), JSON.stringify(out));
console.log(`japan.json: 島 ${polys.length}・${d.length} 文字`);
