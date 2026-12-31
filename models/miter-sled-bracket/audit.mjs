import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

const configPath = path.resolve(process.argv[2] ?? "");
const model = JSON.parse(fs.readFileSync(configPath, "utf8"));
const root = path.resolve(path.dirname(configPath), "../../..");
const g = model.geometry;
const parameter = (key) => model.parameters.find((entry) => entry.key === key);
const value = (key) => parameter(key).default;
const tolerance = model.audit.toleranceMm;
const assert = (condition, message) => {
  console.log(`${condition ? "PASS" : "FAIL"} ${message}`);
  if (!condition) process.exitCode = 1;
};

function stlInfo(filePath) {
  const input = fs.readFileSync(filePath);
  const geometry = new STLLoader().parse(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
  const position = geometry.getAttribute("position");
  const edges = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let degenerate = 0;
  let volume = 0;
  const key = (index) => [position.getX(index), position.getY(index), position.getZ(index)].map((v) => v.toFixed(4)).join(",");
  for (let index = 0; index < position.count; index += 3) {
    a.fromBufferAttribute(position, index);
    b.fromBufferAttribute(position, index + 1);
    c.fromBufferAttribute(position, index + 2);
    if (new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).lengthSq() <= 1e-12) degenerate += 1;
    volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
    for (const [start, end] of [[key(index), key(index + 1)], [key(index + 1), key(index + 2)], [key(index + 2), key(index)]]) {
      const edge = start < end ? `${start}|${end}` : `${end}|${start}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  return {
    degenerate,
    finite: Array.from(position.array).every(Number.isFinite),
    nonManifoldEdges: [...edges.values()].filter((count) => count !== 2).length,
    box,
    size: box.getSize(new THREE.Vector3()),
    volume,
    triangles: position.count / 3,
  };
}

console.log(`Auditing ${model.name}`);
assert(model.id === "miter-sled-bracket", "model id is miter-sled-bracket");
assert(model.viewer === "miter-sled-bracket-v1", "viewer is supported");
assert(model.parts.length === 3, "bracket, rail, and fit-coupon STLs are registered");
for (const entry of model.parameters) {
  assert(entry.default >= entry.limits.min && entry.default <= entry.limits.max, `${entry.key} default is inside limits`);
}

const leg = value("legLength");
const plate = value("plateThickness");
const flangeTop = plate + value("flangeHeight");
const root2 = Math.SQRT2;
const grooveRoot = g.grooveMouth + 2 * g.grooveDepth * Math.tan((g.dovetailFlankDegrees * Math.PI) / 180);
assert(Math.abs(leg * root2 - 169.71) < 0.01, "hypotenuse is 169.71 mm at the default 120 mm legs");
assert(Math.abs(grooveRoot - 11) < 1e-9, "dovetail root is 11 mm for a 5 mm mouth, 3 mm depth, and 45° flanks");
assert(g.tongueRootGap > 0, "tongue is shallower than the groove so it cannot bottom out");
assert(value("plywoodThickness") - g.lipProjection >= g.minimumPlywoodBelowLip, "registration lip leaves plywood below it");
assert(value("flangeThickness") + value("fenceThickness") - g.fenceScrewLength >= g.minimumScrewCover, "fence screws stop short of the fence workpiece face");
assert(plate + g.washerThickness + value("plywoodThickness") - g.baseScrewLength >= g.minimumScrewCover, "base screws stop short of the plywood bottom");
const grooveEnd = leg - value("flangeThickness") * root2 - g.grooveDepth - g.grooveStopWall;
const retainerEnd = grooveEnd - g.retainerEndInset;
const nutFar = retainerEnd + g.nutSlotWidth / 2 + g.grooveDepth + g.nutSlotSetback + g.nutSlotThickness;
assert(nutFar < leg - value("flangeThickness") * root2, "second captive nut slot stays clear of the flange footprint");
assert(-g.lipThickness + g.retainerScrewLength <= g.bossWidth - g.retainerBackWall, "M3 screw tip stays inside the blind retainer hole");
for (const [x, y] of g.baseHoleCenters) {
  assert(y - g.bossWidth - value("washerDiameter") / 2 >= 0, `base hole at (${x}, ${y}) washer clears the dovetail boss`);
}

for (const part of model.parts) {
  const filePath = path.join(root, "public", part.url.replace(/^\/+/, ""));
  assert(fs.existsSync(filePath), `${part.label} STL exists`);
  if (!fs.existsSync(filePath)) continue;
  const info = stlInfo(filePath);
  assert(info.finite, `${part.label} STL has finite coordinates`);
  assert(info.degenerate === 0, `${part.label} STL has no degenerate triangles`);
  assert(info.nonManifoldEdges === 0, `${part.label} STL is watertight and manifold`);
  assert(info.volume > 0, `${part.label} STL is outward-oriented with positive volume`);
  assert(Math.abs(info.box.min.z) <= tolerance, `${part.label} rests on Z=0`);
  assert(info.size.x <= g.bedSize - 2 * g.bedMargin && info.size.y <= g.bedSize - 2 * g.bedMargin, `${part.label} fits the ${g.bedSize} mm bed`);
  if (part.key === "bracket") {
    assert(Math.abs(info.size.x - leg) <= tolerance && Math.abs(info.size.y - leg) <= tolerance, "bracket legs measure the leg length");
    assert(Math.abs(info.size.z - flangeTop) <= tolerance, "bracket height is plate plus flange");
  } else if (part.key === "locating-rail") {
    assert(Math.abs(info.size.x - leg) <= tolerance, "rail length matches the leg");
    assert(Math.abs(info.size.y - (g.lipProjection + g.bossHeight)) <= tolerance, "rail spans lip plus boss height");
    assert(Math.abs(info.size.z - (g.lipThickness + g.grooveDepth - g.tongueRootGap)) <= tolerance, "rail prints face down with the tongue up");
  }
}

if (!process.exitCode) console.log(`${model.name} audit complete`);
