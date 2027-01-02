// Measures the committed STLs with rays and triangle normals, not with the code
// that drew them, then rebuilds the bracket for every preset and limit.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/compact-wall-bracket/model.json"));
const model = readJson(configPath);
const p = defaultParams(model);
const g = model.geometry;
const tol = model.audit.toleranceMm;
const code = await loadModelCode();
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
const near = (a, b, t = tol) => Math.abs(a - b) <= t;

function measure(bytes) {
  const geometry = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const pos = geometry.getAttribute("position");
  const key = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => v.toFixed(4)).join(",");
  const edges = new Map();
  const parent = new Map();
  const find = (k) => { while (parent.get(k) !== k) k = parent.get(k); return k; };
  const overhangs = [];
  let volume = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const t = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k));
    const keys = [0, 1, 2].map((k) => key(i + k));
    for (const k of keys) if (!parent.has(k)) parent.set(k, k);
    parent.set(find(keys[1]), find(keys[0]));
    parent.set(find(keys[2]), find(keys[0]));
    volume += t[0].dot(new THREE.Vector3().crossVectors(t[1], t[2])) / 6;
    const normal = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0]));
    if (normal.length() > 1e-6 && Math.min(...t.map((v) => v.z)) > 0.01 && normal.z / normal.length() < -0.72) overhangs.push(t);
    for (const [s, e] of [[0, 1], [1, 2], [2, 0]]) {
      const edge = [keys[s], keys[e]].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  return {
    volume, overhangs, box: geometry.boundingBox, size: geometry.boundingBox.getSize(new THREE.Vector3()),
    vertices: new Set(parent.keys()),
    shells: new Set([...parent.keys()].map(find)).size,
    closed: [...edges.values()].every((n) => n === 2),
    mesh: new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
  };
}

/** Distances along a ray, without the doubles where it meets a shared edge. */
function hits(mesh, origin, direction) {
  const all = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction)).intersectObject(mesh).map((h) => h.distance);
  return all.filter((d, i) => i === 0 || d - all[i - 1] > 1e-3);
}

/** The left bracket's screw axes on the plate: point on the board side, and the way the driver leaves. */
function axesOf(spec, box) {
  const [x0, y0] = [box.min.x, box.min.y];
  return [
    ...spec.shelfScrews.map((x) => ({ name: `shelf ${x.toFixed(0)}`, at: [x0 + x, y0, spec.laneCenter], out: [0, 1, 0], across: [1, 0, 0] })),
    ...spec.wallScrews.map((y) => ({ name: `wall ${y.toFixed(0)}`, at: [x0, y0 + y, spec.laneCenter], out: [1, 0, 0], across: [0, 1, 0] })),
  ];
}

/** Every way a left bracket can be unprintable or impossible to screw on. */
function problems(part, spec) {
  const found = [];
  if (!part.closed || !(part.volume > 0)) found.push("open mesh");
  if (part.shells !== 1) found.push(`${part.shells} shells`);
  if (!near(part.box.min.z, 0)) found.push("not on Z = 0");
  if (!near(part.size.x, spec.shelfLeg) || !near(part.size.y, spec.wallLeg) || !near(part.size.z, spec.width)) found.push("wrong size");
  if (Math.max(...part.size.toArray()) > spec.usable) found.push("does not fit the bed");
  const axes = axesOf(spec, part.box);
  for (const { name, at, out, across } of axes) {
    const ring = (radius, start) => Array.from({ length: 12 }, (_, i) => {
      const angle = ((i + 0.37) / 12) * 2 * Math.PI;
      return at.map((v, k) => v + out[k] * start + across[k] * Math.cos(angle) * radius + (k === 2 ? Math.sin(angle) * radius : 0));
    });
    if (ring(spec.hole / 2 - 0.1, -1).some((o) => hits(part.mesh, o, out).length)) found.push(`${name} hole is blocked`);
    if (ring(spec.head / 2 - 0.1, spec.flange + 0.05).some((o) => hits(part.mesh, o, out).length)) found.push(`${name} driver path is blocked`);
    for (const o of ring((spec.hole + spec.head) / 4, -1)) {
      const [enter, leave] = hits(part.mesh, o, out);
      if (!near(enter, 1) || !near(leave - enter, spec.flange)) found.push(`${name} seat is ${(leave - enter).toFixed(2)} mm thick`);
    }
  }
  // Only the round roofs of the screw holes and seats may hang in the air.
  const inScrew = (t) => axes.some(({ at, out }) => t.every((v) => {
    const d = v.toArray().map((value, k) => value - at[k]);
    const along = d[0] * out[0] + d[1] * out[1];
    return Math.hypot(d[0] - along * out[0], d[1] - along * out[1], d[2]) <= spec.head / 2 + 0.01;
  }));
  const loose = part.overhangs.filter((t) => !inScrew(t)).length;
  if (loose) found.push(`${loose} overhanging faces`);
  return [...new Set(found)];
}

const dir = path.dirname(configPath);
const read = (fileName) => fs.readFileSync(path.join(dir, fileName));
const built = new Map((await buildParts(model, p)).map(({ key, stl }) => [key, stl]));
const parts = {};
for (const { key, fileName } of model.parts) {
  const bytes = read(fileName);
  parts[key] = measure(bytes);
  check(Buffer.compare(built.get(key), bytes) === 0, `${key} STL is up to date`);
  check(parts[key].closed && parts[key].shells === 1 && parts[key].volume > 0, `${key} is one closed shell (${(parts[key].volume / 1000).toFixed(1)} cm³)`);
}

const spec = code.getCompactWallBracketSpec(p, model);
const left = parts.left;
const wrong = problems(left, spec);
check(wrong.length === 0, wrong.length ? `left bracket: ${wrong.join("; ")}`
  : `left bracket is ${left.size.toArray().map((v) => v.toFixed(1)).join(" × ")} mm, needs no supports, and all 5 screws have a clear hole, a ${spec.flange} mm seat and a straight driver path`);

// Reflecting the left bracket across the plate's diagonal must give the right one.
const shift = [parts.right.box.max.x + left.box.min.y, parts.right.box.max.y + left.box.min.x];
const position = left.mesh.geometry.getAttribute("position");
const target = parts.right.mesh.geometry.getAttribute("position");
const grid = new Set();
for (let i = 0; i < target.count; i += 1) grid.add([target.getX(i), target.getY(i), target.getZ(i)].map((v) => Math.round(v * 100)).join(","));
let unmatched = 0;
for (let i = 0; i < position.count; i += 1) {
  const q = [shift[0] - position.getY(i), shift[1] - position.getX(i), position.getZ(i)].map((v) => Math.round(v * 100));
  const some = [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => [-1, 0, 1].some((c) => grid.has(`${q[0] + a},${q[1] + b},${q[2] + c}`))));
  if (!some) unmatched += 1;
}
check(unmatched === 0 && near(left.volume, parts.right.volume, 1), "right bracket is the mirror image of the left");

// Cross the brace at a quarter of its length, clear of the strut, halfway up the truss.
const [nx, ny] = spec.normal;
const quarter = [spec.shelfLeg - g.toe - (spec.shelfLeg - g.toe - spec.flange) / 4, spec.flange + (spec.wallLeg - g.toe - spec.flange) / 4];
const outside = [left.box.min.x + quarter[0] + nx * 5, left.box.min.y + quarter[1] + ny * 5, spec.truss / 2];
const [enter, leave] = hits(left.mesh, outside, [-nx, -ny, 0]);
check(near(enter, 5) && near(leave - enter, spec.brace), `brace is ${(leave - enter).toFixed(2)} mm wide`);

const pair = measure(read(model.twoUpStl.fileName));
check(pair.closed && pair.shells === 2, "pair STL holds two separate closed shells");
check(Math.max(pair.size.x, pair.size.y) <= g.bedSize - 2 * g.bedMargin && near(pair.box.min.z, 0),
  `pair nests in ${pair.size.x.toFixed(1)} × ${pair.size.y.toFixed(1)} mm on a ${g.bedSize} mm bed`);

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
const cases = model.presets.map(({ label, values }) => {
  const params = { ...p, ...values };
  check(JSON.stringify(settle(params)) === JSON.stringify(params) && code.getCompactWallBracketSpec(params, model).pairFits, `${label} preset is inside its limits and its pair fits the bed`);
  return [label, params];
});
for (const { key, limits } of model.parameters) {
  for (const value of [limits.min, limits.max]) cases.push([`${key}=${value}`, settle({ ...p, [key]: value })]);
}
const extreme = (end) => settle(Object.fromEntries(model.parameters.map(({ key, limits }) => [key, limits[end]])));
cases.push(["all minimum", extreme("min")], ["all maximum", extreme("max")]);
cases.push(["short wall leg", settle({ ...p, shelfLeg: 220, wallLeg: 100 })], ["short shelf leg", settle({ ...p, shelfLeg: 100, wallLeg: 220 })]);
const bad = [];
for (const [name, params] of cases) {
  const caseSpec = code.getCompactWallBracketSpec(params, model);
  const both = await buildParts(model, params);
  const found = problems(measure(both[0].stl), caseSpec);
  if (!measure(both[1].stl).closed) found.push("right is open");
  if (found.length) bad.push(`${name} (${found.join(", ")})`);
}
check(bad.length === 0, bad.length ? `settings fail: ${bad.join("; ")}` : `${cases.length} presets and limits stay closed, support-free, on the bed and reachable with a driver`);

if (failed) process.exit(1);
