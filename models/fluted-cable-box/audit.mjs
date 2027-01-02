import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { gaps, overlap, readStl, toSolid } from "../../scripts/audit-solids.mjs";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/fluted-cable-box/model.json"));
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
const mm = (value) => value.toFixed(2);
const size = (geometry) => {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  return [max.x - min.x, max.y - min.y, max.z - min.z];
};

/** Total area of surfaces that face down at less than 45° from flat, above the bed. */
function steepArea(geometry) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const a = flat.getAttribute("position").array;
  let area = 0;
  for (let i = 0; i < a.length; i += 9) {
    const u = [a[i + 3] - a[i], a[i + 4] - a[i + 1], a[i + 5] - a[i + 2]];
    const v = [a[i + 6] - a[i], a[i + 7] - a[i + 1], a[i + 8] - a[i + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n);
    if (length && n[2] / length < -0.715 && Math.max(a[i + 2], a[i + 5], a[i + 8]) > 0.01) area += length / 2;
  }
  return area;
}

/** The outside of a box in its floor, below the slots. */
const footprint = (geometry) => toSolid(geometry).slice(g.floorThickness / 2);
/** Area by which an outline differs from its own mirror images. A cut-short flute shows up here. */
const unevenness = (section) =>
  [[1, 0], [0, 1]].reduce((total, axis) => {
    const mirrored = section.mirror(axis);
    return total + section.subtract(mirrored).area() + mirrored.subtract(section).area();
  }, 0);
/** Counts the flutes by walking the outline and counting its high points. */
function countRidges(section, { core, fluteDepth }) {
  const [outline] = section.toPolygons();
  const straight = (core.length - core.width) / 2;
  const out = outline.map(([x, y]) => Math.hypot(Math.max(0, Math.abs(x) - straight), y) - core.width / 2 > fluteDepth / 2);
  return out.filter((high, i) => high && !out[(i + out.length - 1) % out.length]).length;
}

const parts = {};
const built = new Map((await buildParts(model, p)).map(({ key, stl }) => [key, stl]));
for (const { key, fileName } of model.parts) {
  const bytes = fs.readFileSync(path.join(path.dirname(configPath), fileName));
  parts[key] = readStl(bytes);
  const solid = toSolid(parts[key]);
  check(Buffer.compare(built.get(key), bytes) === 0, `${key} STL is up to date`);
  check(solid.decompose().length === 1 && solid.volume() > 0, `${key} is one closed solid (${(solid.volume() / 1000).toFixed(1)} cm³)`);
  check(near(parts[key].boundingBox.min.z, 0), `${key} rests on Z=0`);
  check(steepArea(parts[key]) < 0.01, `${key} has no overhang steeper than 45°`);
}

// --------------------------------------------------------- The default sizes
const { box, lid } = parts;
const spec = code.getFlutedCableBoxSpec(p, model);
const [lidSize, boxSize] = [size(lid), size(box)];
check(near(lidSize[0], 209.55) && near(lidSize[1], 50.8) && near(boxSize[2] + g.lidTop, 76.2), `closed box is ${mm(lidSize[0])} × ${mm(lidSize[1])} × ${mm(boxSize[2] + g.lidTop)} mm, 8 1/4 × 2 × 3 in`);
const ridges = countRidges(footprint(box), spec);
check(ridges === spec.flutes && ridges === 82, `${ridges} whole flutes, ${mm(spec.flutePitch)} mm apart`);
check(unevenness(footprint(box)) < 0.5, "flutes match on both sides and both ends, with no seam");
// The narrowest place inside is where the flutes are deepest.
const widths = Array.from({ length: 60 }, (_, i) => gaps(box, [-20 + i / 5, -200, 40], [0, 1, 0])[0]);
const insert = Math.abs(gaps(lid, [-20, -200, g.lidTop + 2], [0, 1, 0])[0]) + g.insertWall * 2;
check(near((Math.min(...widths) - insert) / 2, p.lidClearance), `lid insert has ${mm((Math.min(...widths) - insert) / 2)} mm of clearance per side`);
for (const [name, side, width, bottom] of [
  ["wide", 1, p.wideSlotWidth, p.wideSlotBottom],
  ["narrow", -1, p.narrowSlotWidth, p.narrowSlotBottom],
]) {
  const solid = toSolid(box);
  /** Whether the end wall has plastic at this height and this far from its middle. */
  const wallAt = (y, z) => {
    const reach = p.wallThickness + p.fluteDepth * 2;
    const x = side * (spec.core.length / 2 + p.fluteDepth - reach / 2);
    return solid.intersect(toSolid(new THREE.BoxGeometry(reach, 0.02, 0.02).translate(x, y, z))).volume() > 1e-7;
  };
  const edge = width / 2;
  const heights = [bottom + 0.1, p.height / 2, boxSize[2] - 0.1];
  check(heights.every((z) => [1, -1].every((s) => !wallAt(s * (edge - 0.05), z) && wallAt(s * (edge + 0.05), z))), `${name} slot is ${mm(width)} mm wide all the way up`);
  check(wallAt(0, bottom - 0.1) && heights.every((z) => !wallAt(0, z)), `${name} slot is open from ${mm(bottom)} mm to the top`);
}

// ----------------------------------------------------- Every size it can have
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
function problems(params) {
  const bad = [];
  const s = code.getFlutedCableBoxSpec(params, model);
  const body = code.createFlutedCableBoxGeometry(params, model);
  const cover = code.createPlacedFlutedCableBoxLidGeometry(params, model);
  for (const [name, part] of Object.entries({ box: body, lid: code.createFlutedCableBoxLidGeometry(params, model) })) {
    const solid = toSolid(part);
    if (solid.decompose().length !== 1 || solid.volume() <= 0) bad.push(`${name} is not one solid`);
    if (steepArea(part) > 0.01) bad.push(`${name} overhangs`);
  }
  if (!near(size(cover)[0], params.length) || !near(size(cover)[1], params.width) || !near(cover.boundingBox.max.z, params.height)) bad.push("wrong size");
  const outline = footprint(body);
  if (unevenness(outline) > 1) bad.push(`flutes are uneven by ${mm(unevenness(outline))} mm²`);
  if (s.fluteDepth > 0.05 && countRidges(outline, s) !== s.flutes) bad.push("a flute is missing");
  if (s.flutes % 2 || Math.abs(s.flutePitch / params.fluteSpacing - 1) > 0.1) bad.push("flute spacing is far off");
  const play = params.lidClearance - 0.03;
  for (const turned of [0, Math.PI]) {
    for (const [dx, dy] of [[0, 0], [play, 0], [0, play], [play * 0.7, play * 0.7]]) {
      const placed = cover.clone().rotateZ(turned).translate(dx, dy, 0.01);
      if (overlap(placed, body) > 0.01) bad.push(`lid jams${turned ? " turned round" : ""} at ${mm(dx)}, ${mm(dy)}`);
    }
  }
  if (overlap(cover.clone().translate(0, 0, -0.1), body) < 1) bad.push("lid does not rest on the rim");
  if (code.buildAuditItems(params, "mm", model).some(({ status }) => status !== "pass")) bad.push("the app shows a warning");
  return bad;
}
const cases = [{}];
for (const { key, limits } of model.parameters) cases.push({ [key]: limits.min }, { [key]: limits.max });
cases.push(
  { length: 80, width: 35, height: 35 },
  { length: 250, width: 150, height: 150, wallThickness: 3 },
  { fluteSpacing: 14, fluteDepth: 2, wallThickness: 3 },
  { width: 80, wideSlotWidth: 40, narrowSlotWidth: 40, wideSlotBottom: 6 },
  ...[201.3, 187.7, 163.1, 144.4].map((length, i) => ({ length, width: 41.3 + i * 9.1, fluteSpacing: 4.3 + i })),
);
let bad = 0;
for (const change of cases) {
  const found = problems(settle({ ...p, ...change }));
  if (found.length) { bad += 1; console.log(`  ${JSON.stringify(change)}: ${found.join(", ")}`); }
}
check(bad === 0, `${cases.length} setups build as solids with even flutes, take their lid both ways round and print without supports`);

const test = code.createFlutedCableBoxFitTest(p, model);
check(near(size(test.rim)[2], g.testHeight) && toSolid(test.rim).volume() > 0 && overlap(test.lid.clone().rotateX(Math.PI).translate(0, 0, g.testHeight + g.lidTop + 0.01), test.rim) < 0.01, "the fit test's lid fits its rim");

if (failed) process.exitCode = 1;
else console.log(`${model.name} audit complete`);
