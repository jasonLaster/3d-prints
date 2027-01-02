import fs from "node:fs";
import path from "node:path";
import { crossings, gaps, overlap, readStl, toSolid } from "../../scripts/audit-solids.mjs";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/router-mortise-jig/model.json"));
const model = readJson(configPath);
const p = defaultParams(model);
const g = model.geometry;
const code = await loadModelCode();
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
const near = (a, b, tolerance = model.audit.toleranceMm) => Math.abs(a - b) <= tolerance;

const parts = {};
const built = new Map((await buildParts(model, p)).map(({ key, stl }) => [key, stl]));
for (const { key, fileName } of model.parts) {
  const bytes = fs.readFileSync(path.join(path.dirname(configPath), fileName));
  parts[key] = readStl(bytes);
  const solid = toSolid(parts[key]);
  check(Buffer.compare(built.get(key), bytes) === 0, `${key} STL is up to date`);
  check(solid.decompose().length === 1 && solid.volume() > 0, `${key} is one closed solid (${(solid.volume() / 1000).toFixed(1)} cm³)`);
  check(near(parts[key].boundingBox.min.z, 0), `${key} rests on Z=0`);
}
const settle = (params) => {
  const next = { ...params };
  for (let pass = 0; pass < 3; pass += 1) {
    for (const { key } of model.parameters) {
      const { min, max } = code.getParameterLimits(model, next, key);
      next[key] = Math.min(max, Math.max(min, next[key]));
    }
  }
  return next;
};

// ------------------------------------------------------------------ Template
const [openingWidth] = gaps(parts.template, [3, -200, 5], [0, 1, 0]);
const [openingLength] = gaps(parts.template, [-200, 0.8, 5], [1, 0, 0]);
// The bushing touches both walls, so the bit cuts the opening less the bushing plus the bit.
const cut = (opening) => opening - p.guideBushingDiameter + p.routerBitDiameter - p.templateWiggle;
check(near(cut(openingWidth), p.mortiseWidth) && near(cut(openingLength), p.mortiseLength),
  `a ${openingWidth.toFixed(2)} × ${openingLength.toFixed(2)} mm opening cuts a ${cut(openingWidth).toFixed(2)} × ${cut(openingLength).toFixed(2)} mm mortise`);

// ---------------------------------------------------------------------- Deck
const t = p.deckThickness;
const washerSeat = crossings(parts.deck, [g.stationX + 6.2, code.jawCenter(50), 100], [0, 0, -1])[0];
check(near(100 - washerSeat, t - code.JIG.recess), `washers sit ${(washerSeat - 100 + t).toFixed(2)} mm below the top`);
check(near(parts["depth-gauge"].boundingBox.max.y, t + p.mortiseDepth), `depth gauge is ${parts["depth-gauge"].boundingBox.max.y.toFixed(2)} mm: deck + mortise depth`);

// ------------------------------------------------------------------ Assembly
function collisions(params) {
  const placed = new Map(code.createRouterMortiseJigPreviewParts(params, model).map((part) => [part.key, part.geometry]));
  const deck = code.createRouterMortiseJigDeckGeometry(params, model);
  const bad = [];
  const clear = (name, a, b) => { const shared = overlap(a, b); if (shared > 0.01) bad.push(`${name} ${shared.toFixed(2)} mm³`); };
  clear("template in deck", placed.get("template"), deck);
  clear("bushing in template", placed.get("guide-bushing"), placed.get("template"));
  for (const side of ["left", "right"]) {
    const jaw = placed.get(`${side}-jaw`);
    clear(`${side} jaw in deck`, jaw, deck);
    clear(`${side} jaw in stock`, jaw, placed.get("workpiece"));
    clear("jaws", jaw, placed.get("template"));
    for (const station of [0, 1]) for (const item of ["screw", "washer"]) {
      const metal = placed.get(`clamp-${item}-${side}-${side === "right" ? station : station + 2}`);
      clear(`${item} in deck`, metal, deck);
      clear(`${item} in jaw`, metal, jaw);
      metal.computeBoundingBox();
      if (metal.boundingBox.max.z > params.deckThickness - 0.5) bad.push(`${item} stands too high`);
    }
  }
  return bad;
}
for (const workpieceWidth of [g.minimumStock, p.workpieceWidth, g.maximumStock]) {
  const bad = collisions(settle({ ...p, workpieceWidth }));
  check(bad.length === 0, bad.length ? `at ${workpieceWidth} mm stock: ${bad.join("; ")}` : `nothing collides or stands above the deck with ${workpieceWidth} mm stock`);
}
for (const deckThickness of [13, 18]) {
  const bad = collisions(settle({ ...p, deckThickness }));
  check(bad.length === 0, bad.length ? `${deckThickness} mm deck: ${bad.join("; ")}` : `a ${deckThickness} mm deck fits the same screws`);
}
check(code.screwGrip(13) >= 4.7 && code.screwGrip(18) >= 4.7, "the jaw screws go all the way through their nuts");

// -------------------------------------------------------------------- Limits
const bad = [];
const cases = model.parameters.flatMap(({ key, limits }) => [limits.min, limits.max].map((value) => [`${key}=${value}`, settle({ ...p, [key]: value })]));
for (const [name, params] of cases) {
  for (const { key, stl } of await buildParts(model, params)) {
    const geometry = readStl(stl);
    const size = geometry.boundingBox;
    const one = toSolid(geometry).decompose().length === 1;
    if (!one || Math.max(size.max.x - size.min.x, size.max.y - size.min.y) > 248) bad.push(`${name} ${key}`);
  }
}
check(bad.length === 0, bad.length ? `limits fail: ${bad.join("; ")}` : `${cases.length} settings at their limits stay in one piece and on the bed`);

if (failed) process.exit(1);
