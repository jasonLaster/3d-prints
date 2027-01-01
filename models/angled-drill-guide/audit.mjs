import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

const configPath = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/angled-drill-guide/model.json"));
const model = JSON.parse(fs.readFileSync(configPath, "utf8"));
const p = Object.fromEntries(model.parameters.map((e) => [e.key, e.default]));
const tol = model.audit.toleranceMm;
let failed = false;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed = true; };
const near = (a, b, t = tol) => Math.abs(a - b) <= t;

const angle = (p.drillAngle * Math.PI) / 180;
const sin = Math.sin(angle), cos = Math.cos(angle);
const bore = p.bitDiameter + p.boreClearance;
const r = bore / 2;
const H = p.guideHeight;
const R = r + p.entryBand;
const lip = 1;
const run = H * cos / sin;
const halfX = r / sin;
const pocketHalfX = R / sin;
const xMin = -run - pocketHalfX - p.boreWall;
const xMax = halfX + p.boreWall;
const shift = -(xMin + xMax) / 2;
const length = xMax - xMin;
const width = 2 * (R + p.boreWall) + 2 * p.clampLand;
const exitX = shift;
const entryZ = H - lip - R * cos;
const entryX = exitX - entryZ * cos / sin;
const floor = H - lip - 2 * R * cos;
const guided = entryZ / sin;
const axisUp = new THREE.Vector3(-cos, 0, sin);

check(p.drillAngle === 45, "default angle is 45°");
check(p.bitDiameter === 9.75, "default bit is 9.75 mm");

const buf = fs.readFileSync(path.join(path.dirname(configPath), model.stl.fileName));
const g = new STLLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const pos = g.getAttribute("position");
const edges = new Map();
const key = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((x) => x.toFixed(4)).join(",");
let volume = 0;
let degenerate = 0;
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
for (let i = 0; i < pos.count; i += 3) {
  a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
  volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
  if (new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).lengthSq() <= 1e-10) degenerate += 1;
  for (const [s, e] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
    const k = [key(s), key(e)].sort().join("|");
    edges.set(k, (edges.get(k) ?? 0) + 1);
  }
}
g.computeBoundingBox();
const size = g.boundingBox.getSize(new THREE.Vector3());
check([...edges.values()].every((n) => n === 2) && degenerate === 0, "closed 2-manifold, no degenerate triangles");
check(volume > 0, `outward-facing shell, volume ${(volume / 1000).toFixed(1)} cm³`);
check(near(size.x, length) && near(size.y, width) && near(size.z, p.guideHeight),
  `envelope ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} mm`);

// Upward faces: either the flat top at Z = H, or the spot-face square to the
// bore. The angled sight-groove faces on the ±Y ends and the cylindrical bore
// and pocket walls are excluded.
let stray = 0, facetArea = 0, facetMinR = Infinity, facetMaxR = 0;
const entry = new THREE.Vector3(entryX, 0, entryZ);
const radial = (q) => { const rel = q.clone().sub(entry); return rel.sub(axisUp.clone().multiplyScalar(rel.dot(axisUp))).length(); };
for (let i = 0; i < pos.count; i += 3) {
  a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  const area = n.length() / 2; n.normalize();
  if (n.z < 1e-3 || [a, b, c].some((q) => Math.abs(q.y) > width / 2 - 2.5)) continue;
  if (n.z > 1 - 1e-6 && [a, b, c].every((q) => Math.abs(q.z - H) < 1e-4)) continue;
  // Bore and pocket walls are cylinders about the axis; their low sides face up.
  if ([r, R].some((rad) => [a, b, c].every((q) => Math.abs(radial(q) - rad) < 1e-3))) continue;
  if (n.dot(axisUp) > 1 - 1e-6 && [a, b, c].every((q) => Math.abs(q.clone().sub(entry).dot(axisUp)) < 1e-3)) {
    facetArea += area;
    for (const q of [a, b, c]) { const d = radial(q); facetMinR = Math.min(facetMinR, d); facetMaxR = Math.max(facetMaxR, d); }
    continue;
  }
  stray += 1;
}
check(stray === 0, "every upward face is the flat parallel top or the entry spot-face");
check(near(facetMinR, r, 0.01) && near(facetMaxR, R, 0.01),
  `spot-face square to the bore: ${(2 * facetMinR).toFixed(2)} mm bore inside a ${(2 * facetMaxR).toFixed(2)} mm face, ${(facetMaxR - facetMinR).toFixed(2)} mm band`);
check(facetArea > Math.PI * (R * R - r * r) * 0.99, `spot-face area ${facetArea.toFixed(0)} mm²`);
check(floor >= model.geometry.minimumWallThickness, `${floor.toFixed(2)} mm under the low side of the spot-face`);

// Bore: exit ellipse centered at exitX on the base.
let sx = 0, n = 0, maxY = 0;
for (let i = 0; i < pos.count; i += 1) {
  if (Math.abs(pos.getZ(i)) > 1e-4) continue;
  const x = pos.getX(i), y = pos.getY(i);
  if (Math.abs(y) <= r + 1e-4 && Math.abs(x - exitX) <= halfX + 1e-4) { sx += x; n += 1; maxY = Math.max(maxY, Math.abs(y)); }
}
const measuredAngle = (Math.atan2(entryZ, sx / n - entryX) * 180) / Math.PI;
check(near(measuredAngle, p.drillAngle, 0.05), `bore axis ${measuredAngle.toFixed(3)}° from the seating face`);
check(near(maxY * 2, bore, 0.01) && near(2 * facetMinR, bore, 0.02), `bore ${bore.toFixed(2)} mm across, open at the spot-face and the base`);
check(near(guided, 29.02, 0.01), `guided length ${guided.toFixed(2)} mm`);
check(p.clampLand >= model.geometry.minimumClampLand, `clamp land ${p.clampLand} mm each side`);

// Sight grooves: the groove root on the -Y end sits at exit X on the base and
// entry X on the top, so its slope matches the bore.
const grooveRoot = (z) => {
  for (let i = 0; i < pos.count; i += 1) {
    if (Math.abs(pos.getZ(i) - z) < 1e-4 && Math.abs(pos.getY(i) - (-width / 2 + 2)) < 1e-4) return pos.getX(i);
  }
  return NaN;
};
const gBottom = grooveRoot(0);
const gTop = grooveRoot(H);
check(near(gBottom, exitX) && near(gTop, exitX - run), `end sight grooves run from the exit point (x ${gBottom.toFixed(2)}) up to the entry (x ${gTop.toFixed(2)})`);
check(near((Math.atan2(H, gBottom - gTop) * 180) / Math.PI, p.drillAngle, 0.01), "sight grooves are parallel to the bore");

if (failed) process.exit(1);
