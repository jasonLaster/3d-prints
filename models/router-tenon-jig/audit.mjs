import fs from "node:fs";
import path from "node:path";
import { gaps, overlap, readStl, toSolid } from "../../scripts/audit-solids.mjs";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/router-tenon-jig/model.json"));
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

// --------------------------------------------------------------------- Parts
const middle = (parts.deck.boundingBox.max.x - g.bridgeLength - g.windowLength / 2);
const [windowLength] = gaps(parts.deck, [-300, 0.1, 3], [1, 0, 0]).filter((gap) => gap > 50);
const windowWidth = gaps(parts.deck, [middle, -300, 3], [0, 1, 0])[0];
check(near(windowLength, g.windowLength) && near(windowWidth, g.windowWidth), `window is ${windowLength.toFixed(2)} × ${windowWidth.toFixed(2)} mm`);

const stop = -parts["length-stop"].boundingBox.min.x;
const shoulder = (p.guideBushingDiameter - p.routerCutterDiameter) / 2;
check(near(windowLength - stop - shoulder, p.tenonLength), `a ${stop.toFixed(2)} mm length stop gives a ${(windowLength - stop - shoulder).toFixed(2)} mm tenon`);

const heights = [12, 36].map((x) => gaugeHeight(parts["depth-gauge"], x)).sort((a, b) => a - b);
const faces = p.workpieceThickness - p.tenonThickness - p.tenonAllowance;
const edges = p.workpieceWidth - p.tenonWidth;
const wanted = [p.deckThickness + edges / 2, p.deckThickness + faces / 2].sort((a, b) => a - b);
check(heights.every((height, i) => near(height, wanted[i])), `depth gauge steps are ${heights.map((h) => h.toFixed(2)).join(" and ")} mm, for a ${p.tenonThickness} + ${p.tenonAllowance} mm tenon ${p.tenonWidth} mm wide`);

function gaugeHeight(geometry, x) {
  const points = geometry.getAttribute("position");
  let height = 0;
  for (let i = 0; i < points.count; i += 1) if (Math.abs(points.getX(i) - x) <= 12.1 && Math.abs(points.getX(i) - x) >= 11.9) height = Math.max(height, points.getY(i) * (near(points.getX(i), x + (x < 24 ? -12 : 12), 0.1) ? 1 : 0));
  return height;
}

// ------------------------------------------------------------------ Assembly
function collisions(params) {
  const place = (view) => new Map(code.createRouterTenonJigPreviewParts({ ...params, assemblyView: view }, model).map((part) => [part.key, part.geometry]));
  const [routing, setting] = [place(0), place(1)];
  // The preview draws the deck in place. The print is centered on the plate.
  const deck = code.createRouterTenonJigDeckGeometry(params, model);
  const spec = code.getRouterTenonJigSpec(params, model);
  const bad = [];
  const clear = (name, a, b) => { const shared = overlap(a, b); if (shared > 0.01) bad.push(`${name} ${shared.toFixed(2)} mm³`); };
  clear("bushing in deck", routing.get("guide-bushing"), deck);
  clear("bit in the finished tenon", routing.get("router-bit"), routing.get("workpiece"));
  clear("length stop in deck", setting.get("length-stop"), deck);
  clear("length stop in stock", setting.get("length-stop"), setting.get("workpiece"));
  for (const side of ["left", "right"]) {
    const jaw = routing.get(`${side}-jaw`);
    clear(`${side} jaw in deck`, jaw, deck);
    clear(`${side} jaw in stock`, jaw, routing.get("workpiece"));
    // The bit at the shoulder, run from side to side.
    for (const y of [-1, -0.5, 0, 0.5, 1]) clear("bit in jaw", routing.get("router-bit").clone().translate(0, (y * (g.windowWidth - spec.bushing)) / 2, 0), jaw);
    for (const station of [0, 1]) for (const item of ["screw", "washer"]) {
      const metal = routing.get(`clamp-${item}-${side}-${side === "right" ? station : station + 2}`);
      clear(`${item} in deck`, metal, deck);
      clear(`${item} in jaw`, metal, jaw);
      metal.computeBoundingBox();
      if (metal.boundingBox.max.z > params.deckThickness - 0.5) bad.push(`${item} stands too high`);
    }
  }
  return bad;
}
const sizes = [["the defaults", {}], ["18 mm square stock", { workpieceWidth: 18, workpieceThickness: 18, tenonWidth: 12, tenonThickness: 6 }], ["92 × 50 mm stock", { workpieceWidth: 92, workpieceThickness: 50, tenonWidth: 70, tenonThickness: 16 }]];
for (const [name, changes] of sizes) for (const activeGuidePair of [0, 1]) {
  const bad = collisions(settle({ ...p, ...changes, activeGuidePair }));
  const pass = activeGuidePair ? "edge" : "face";
  check(bad.length === 0, bad.length ? `${name}, ${pass} pass: ${bad.join("; ")}` : `${name}, ${pass} pass: nothing collides, and the bit misses the jaws`);
}
check(code.screwGrip(14) >= 4.7 && code.screwGrip(18) >= 4.7, "the jaw screws go all the way through their nuts");

// -------------------------------------------------------------------- Limits
const bad = [];
const cases = model.parameters.flatMap(({ key, limits }) => [limits.min, limits.max].map((value) => [`${key}=${value}`, settle({ ...p, [key]: value })]));
for (const [name, params] of cases) {
  const spec = code.getRouterTenonJigSpec(params, model);
  if (Math.min(spec.endOverrun, spec.sideOverrun) < g.minimumOverrun - 1e-6) bad.push(`${name} bit does not pass the stock`);
  for (const { key, stl } of await buildParts(model, params)) {
    const geometry = readStl(stl);
    const size = geometry.boundingBox;
    const one = toSolid(geometry).decompose().length === 1;
    if (!one || Math.max(size.max.x - size.min.x, size.max.y - size.min.y) > 248) bad.push(`${name} ${key}`);
  }
}
check(bad.length === 0, bad.length ? `limits fail: ${bad.join("; ")}` : `${cases.length} settings at their limits stay in one piece, on the bed and long enough for the bit`);

if (failed) process.exit(1);
