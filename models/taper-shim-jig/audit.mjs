import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/taper-shim-jig/model.json"),
);
const model = JSON.parse(fs.readFileSync(configPath, "utf8"));
const dir = path.dirname(configPath);
const p = Object.fromEntries(model.parameters.map((entry) => [entry.key, entry.default]));
const g = model.geometry;
const tol = model.audit.toleranceMm;
let failed = false;
const check = (ok, msg) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
  if (!ok) failed = true;
};
const near = (a, b, t = tol) => Math.abs(a - b) <= t;

// Expected values, derived independently from the JSON defaults.
const slope = p.taperDepth / p.taperReferenceLength;
const glueLength = p.jigLength - p.footLength;
const heel = p.toeThickness + glueLength * slope;
const footTop = heel + p.footHeight;
const usable = g.bedSize - g.bedMargin * 2;

check(near(p.taperDepth, 0.125 * 25.4, 1e-6) && near(p.taperReferenceLength, 12 * 25.4, 1e-6),
  "default taper is 1/8 in over 12 in");
check(near((Math.atan(slope) * 180) / Math.PI, 0.5968, 1e-3), `taper angle ${((Math.atan(slope) * 180) / Math.PI).toFixed(4)}°`);
check(near(p.jigWidth, 2.5 * 25.4, 1e-6), "default width matches 2.5 in stock");
check(near(p.footHeight, 0.5 * 25.4, 1e-6), "default foot is 1/2 in tall");
check(p.toeThickness - p.cornerRelief >= g.minimumWallThickness, "wall under the relief meets the minimum");

function load(name) {
  const buf = fs.readFileSync(path.join(dir, name));
  const geometry = new STLLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const pos = geometry.getAttribute("position");
  const edges = new Map();
  const key = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => v.toFixed(4)).join(",");
  let volume = 0;
  let degenerate = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
    if (new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).lengthSq() <= 1e-10) degenerate += 1;
    for (const [s, e] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
      const edge = [key(s), key(e)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  return {
    pos,
    volume,
    degenerate,
    manifold: [...edges.values()].every((n) => n === 2),
    box: geometry.boundingBox,
  };
}

const ref = load(model.stl.fileName);
const size = ref.box.getSize(new THREE.Vector3());
check(ref.manifold && ref.degenerate === 0, "reference STL is a closed 2-manifold with no degenerate triangles");
check(ref.volume > 0, `reference STL volume ${(ref.volume / 1000).toFixed(1)} cm³`);
check(near(size.x, p.jigLength), `length ${size.x.toFixed(2)} mm`);
check(near(size.y, p.jigWidth), `width ${size.y.toFixed(2)} mm`);
check(near(ref.box.min.z, 0), "fence face on Z=0");
check(near(size.z, footTop), `foot top ${size.z.toFixed(2)} mm = heel + foot height`);

// Measure the glue-face slope from the top vertices between toe and relief.
const x0 = ref.box.min.x;
const reliefStart = x0 + glueLength - p.cornerRelief * g.reliefWidthRatio;
const top = [];
for (let i = 0; i < ref.pos.count; i += 1) {
  const x = ref.pos.getX(i);
  const z = ref.pos.getZ(i);
  if (z > 0.1 && x <= reliefStart + 1e-3) top.push([x, z]);
}
const toe = top.reduce((m, q) => (q[0] < m[0] ? q : m));
const end = top.reduce((m, q) => (q[0] > m[0] ? q : m));
const measured = (end[1] - toe[1]) / (end[0] - toe[0]);
check(near(measured, slope, 1e-6), `glue-face slope ${measured.toFixed(6)} (target ${slope.toFixed(6)})`);
check(near(measured * p.taperReferenceLength, p.taperDepth, 0.005),
  `rise over reference length ${(measured * p.taperReferenceLength / 25.4).toFixed(4)} in`);
check(near(toe[1], p.toeThickness), `toe thickness ${toe[1].toFixed(2)} mm`);

const print = load("taper-shim-jig-p2s.stl");
check(print.manifold, "print STL is a closed 2-manifold");
check(near(print.volume, ref.volume, 0.5), "print STL volume matches reference");
check(
  print.box.min.x >= g.bedMargin - tol && print.box.min.y >= g.bedMargin - tol &&
    print.box.max.x <= g.bedSize - g.bedMargin + tol && print.box.max.y <= g.bedSize - g.bedMargin + tol,
  `print STL fits the ${g.bedSize} mm bed with ${g.bedMargin} mm margin (x ${print.box.min.x.toFixed(1)}–${print.box.max.x.toFixed(1)}, y ${print.box.min.y.toFixed(1)}–${print.box.max.y.toFixed(1)})`,
);
check(near(print.box.min.z, 0), "print STL rests on the plate");
check(p.jigLength <= usable * Math.SQRT2 - p.jigWidth, "default length is within the diagonal limit");

if (failed) process.exit(1);
