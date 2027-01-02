// Measures the committed STLs with rays and triangle normals, not with the
// code that drew them, then rebuilds the jig at its limits.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/fence-miter-jig/model.json"));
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
  const edges = new Map();
  const key = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => v.toFixed(4)).join(",");
  const triangles = [];
  let volume = 0;
  let steepest = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const t = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k));
    triangles.push(t);
    volume += t[0].dot(new THREE.Vector3().crossVectors(t[1], t[2])) / 6;
    const normal = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0]));
    // Downward faces off the bed. Flat ledges are allowed up to one 0.2 mm layer step.
    if (normal.length() > 1e-6 && Math.min(...t.map((v) => v.z)) > 0.01 && normal.z / normal.length() < -0.72) {
      const edge = [[0, 1], [1, 2], [2, 0]].map(([a, b]) => t[a].distanceTo(t[b]));
      steepest = Math.max(steepest, normal.length() / Math.max(...edge));
    }
    for (const [s, e] of [[0, 1], [1, 2], [2, 0]]) {
      const edge = [key(i + s), key(i + e)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  return {
    triangles, volume, ledge: steepest, box: geometry.boundingBox,
    mesh: new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
    closed: [...edges.values()].every((n) => n === 2),
  };
}

/** Empty gaps between solids along a ray. */
function gaps(mesh, origin, direction) {
  const hits = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction)).intersectObject(mesh).map((h) => h.distance);
  const unique = hits.filter((d, i) => i === 0 || d - hits[i - 1] > 1e-4);
  return unique.slice(1, -1).flatMap((d, i) => (i % 2 === 0 ? [unique[i + 2] - d] : []));
}

/** Lowest plastic on the blade's side of the face, in mm above the table. */
function lowestBladeSidePlastic({ triangles }, spec) {
  let lowest = Infinity;
  for (const t of triangles) {
    // Plate coordinates back to the saw: a across from the face, b up from the table.
    const q = t.map((v) => ({ a: spec.side * v.x + spec.center + spec.face, b: spec.height / 2 - v.y }));
    for (let i = 0; i < 3; i += 1) {
      const [s, e] = [q[i], q[(i + 1) % 3]];
      if (s.a < -0.01) lowest = Math.min(lowest, s.b);
      if (s.a < -0.01 !== e.a < -0.01) lowest = Math.min(lowest, s.b + ((e.b - s.b) * (-0.01 - s.a)) / (e.a - s.a));
    }
  }
  return lowest;
}

const dir = path.dirname(configPath);
const built = new Map((await buildParts(model, p)).map(({ key, stl }) => [key, stl]));
const parts = {};
for (const { key, fileName } of model.parts) {
  const bytes = fs.readFileSync(path.join(dir, fileName));
  const part = (parts[key] = measure(bytes));
  check(Buffer.compare(built.get(key), bytes) === 0, `${key} STL is up to date`);
  check(part.closed && part.volume > 0, `${key} is a closed 2-manifold (${(part.volume / 1000).toFixed(1)} cm³)`);
  check(near(part.box.min.z, 0), `${key} rests on Z=0`);
  check(part.ledge <= 0.21, `${key} needs no supports: widest flat ledge in the air is ${part.ledge.toFixed(2)} mm`);
}

const spec = code.getFenceMiterJigSpec(p, model);
const jig = parts.jig;
const channelY = spec.height / 2 - p.fenceHeight / 2;
const [channel] = gaps(jig.mesh, [-300, channelY, p.length / 2], [1, 0, 0]);
check(near(channel, p.fenceWidth + p.fenceClearance, 0.01), `channel is ${channel.toFixed(3)} mm for a ${p.fenceWidth} mm fence`);

const lowest = lowestBladeSidePlastic(jig, spec);
check(near(lowest, g.stopStart) && lowest > g.bladeReach + 5,
  `no plastic on the blade's side of the face below ${lowest.toFixed(2)} mm; the blade reaches ${g.bladeReach} mm`);

const holeX = spec.side * (spec.screwA - spec.center);
for (const b of spec.screws) {
  const ray = new THREE.Raycaster(new THREE.Vector3(holeX, spec.height / 2 - b, -5), new THREE.Vector3(0, 0, 1));
  check(ray.intersectObject(jig.mesh).length === 0 && b - g.screwHead / 2 > g.bladeReach + 10,
    `screw hole at ${b} mm runs through and is ${(b - g.screwHead / 2 - g.bladeReach).toFixed(1)} mm above the blade's reach`);
}

const steps = g.gaugeClearances.map((_, i) => gaps(parts["fit-gauge"].mesh, [-300, (i + 0.5) * g.gaugeStep + 0.03, 1.1], [1, 0, 0])[0]);
const wanted = [...g.gaugeClearances].sort((a, b) => b - a).map((c) => p.fenceWidth + c);
check(steps.every((w, i) => near(w, wanted[i], 0.01)), `gauge steps are ${steps.map((w) => w.toFixed(2)).join(" / ")} mm from mouth to roof`);

// Each parameter at each end, for both hands, with every other limit settled.
const usable = g.bedSize - 2 * g.bedMargin;
const settle = (params) => {
  const next = { ...params };
  for (let pass = 0; pass < 2; pass += 1) {
    for (const { key } of model.parameters) {
      const { min, max } = code.getParameterLimits(model, next, key);
      next[key] = Math.min(max, Math.max(min, next[key]));
    }
  }
  return next;
};
const cases = [];
for (const { key, limits } of model.parameters) {
  if (["bladeTilt", "stockThickness", "boardThickness"].includes(key)) continue;
  for (const value of [limits.min, limits.max]) cases.push([`${key}=${value}`, settle({ ...p, [key]: value })]);
}
const extreme = (end) => settle(Object.fromEntries(model.parameters.map(({ key, limits }) => [key, limits[end]])));
cases.push(["all minimum", extreme("min")], ["all maximum", extreme("max")]);
const bad = [];
for (const [name, params] of cases) {
  const part = measure((await buildParts(model, params)).find(({ key }) => key === "jig").stl);
  const size = part.box.getSize(new THREE.Vector3());
  const plastic = lowestBladeSidePlastic(part, code.getFenceMiterJigSpec(params, model));
  const ok = part.closed && part.volume > 0 && part.ledge <= 0.21 && Math.max(size.x, size.y, size.z) <= usable + tol && plastic > g.bladeReach + 5;
  if (!ok) bad.push(`${name} (closed ${part.closed}, ledge ${part.ledge.toFixed(2)}, ${size.toArray().map((v) => v.toFixed(1)).join(" × ")}, plastic from ${plastic.toFixed(1)})`);
}
check(bad.length === 0, bad.length ? `limits fail: ${bad.join("; ")}` : `${cases.length} settings at their limits stay closed, support-free, on the bed and clear of the blade`);

if (failed) process.exit(1);
