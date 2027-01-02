// Measures the committed STLs with rays, independently of the model code.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

const configPath = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/miter-box/model.json"));
const model = JSON.parse(fs.readFileSync(configPath, "utf8"));
const p = Object.fromEntries(model.parameters.map((entry) => [entry.key, entry.default]));
const g = model.geometry;
const tol = model.audit.toleranceMm;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) process.exitCode = 1;
};
const near = (a, b, t = tol) => Math.abs(a - b) <= t;

function load(key) {
  const { fileName } = model.parts.find((part) => part.key === key);
  const bytes = fs.readFileSync(path.join(path.dirname(configPath), fileName));
  const geometry = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const position = geometry.getAttribute("position");
  const edges = new Map();
  const name = (i) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(4)).join(",");
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let volume = 0;
  let steepest = 0;
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    // Downward faces above the plate need support when flatter than 45°.
    if (Math.max(a.z, b.z, c.z) > 0.01) steepest = Math.max(steepest, -normal.z);
    for (const [s, e] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
      const edge = [name(s), name(e)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  /** Distances along a ray where it meets the surface. */
  const hits = (origin, direction) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
    const found = ray.intersectObject(mesh).map(({ distance }) => distance);
    return found.filter((d, i) => i === 0 || d - found[i - 1] > 1e-4);
  };
  return {
    box: geometry.boundingBox,
    size: geometry.boundingBox.getSize(new THREE.Vector3()),
    closed: [...edges.values()].every((count) => count === 2),
    volume,
    overhang: steepest,
    hits,
  };
}

console.log(`Auditing ${model.name}`);
const body = load("box");
const inner = p.workWidth + p.workClearance;
const outer = inner + 2 * p.wallThickness;
const top = p.floorThickness + p.platformHeight;
const height = top + p.workHeight + p.guideHeight;
const slotWidth = p.bladeKerf + p.bladeClearance;

check(body.closed && body.volume > 0, `box is a closed solid of ${(body.volume / 1000).toFixed(0)} cm³`);
check(near(body.box.min.z, 0), "box stands on Z = 0");
check(near(body.size.x, p.boxLength) && near(body.size.y, outer) && near(body.size.z, height),
  `box measures ${body.size.toArray().map((v) => v.toFixed(2)).join(" × ")} mm`);
check(Math.max(body.size.x, body.size.y) <= g.bedSize - 2 * g.bedMargin, `box fits the ${g.bedSize} mm bed`);
check(body.overhang <= Math.SQRT1_2 + 1e-3, "box has no face that needs support");

// Across the channel, 3 mm in from the end: wall, gap, wall.
const nearEnd = p.boxLength / 2 - 3;
const across = body.hits([nearEnd, -200, top + 10], [0, 1, 0]);
check(across.length === 4 && near(across[2] - across[1], inner), `channel is ${(across[2] - across[1]).toFixed(2)} mm wide`);
check(near(200 - body.hits([nearEnd, 0, 200], [0, 0, -1])[0], top), `platform is ${top} mm above the bench`);
check(near(200 - body.hits([nearEnd, inner / 2 - g.gutterWidth / 2, 200], [0, 0, -1])[0], p.floorThickness), "a gutter runs beside the platform");

// Rays along X through the middle of each wall find the slots.
const along = (y) => {
  const found = body.hits([-300, y, height - 10], [1, 0, 0]).map((d) => d - 300);
  return Array.from({ length: found.length / 2 - 1 }, (_, i) => ({
    x: (found[2 * i + 1] + found[2 * i + 2]) / 2,
    width: found[2 * i + 2] - found[2 * i + 1],
  }));
};
const wallY = (inner + p.wallThickness) / 2;
const [front, back] = [along(-wallY), along(wallY)];
const expected = [-p.miterAngle, 0, p.miterAngle];
check(front.length === 3 && back.length === 3, "three slots go through both walls");
expected.forEach((angle, i) => {
  const measured = (Math.atan2(back[i].x - front[i].x, 2 * wallY) * 180) / Math.PI;
  check(near(measured, angle, 0.01), `slot ${i + 1} is at ${measured.toFixed(3)}°`);
  for (const slot of [front[i], back[i]]) {
    check(near(slot.width * Math.cos((angle * Math.PI) / 180), slotWidth, 0.01), `slot ${i + 1} is ${slotWidth.toFixed(2)} mm wide`);
  }
  const x = (front[i].x + back[i].x) / 2;
  check(near(200 - body.hits([x, 0, 200], [0, 0, -1])[0], top - p.cutDepth), `slot ${i + 1} stops ${p.cutDepth} mm into the platform`);
});
check(top - p.cutDepth >= g.minimumFloorUnderCut, `${(top - p.cutDepth).toFixed(1)} mm of plastic stays under the cuts`);

// Screw holes: a ray down the axis meets nothing, and the rim is the head size.
for (const side of [-1, 1]) {
  const x = side * (p.boxLength / 2 - p.headDiameter / 2 - g.screwEndMargin);
  check(body.hits([x, 0, 200], [0, 0, -1]).length === 0, `screw hole at x = ${x} goes through`);
  const measure = (z) => {
    const [d] = body.hits([x, 0, z], [0, 1, 0]);
    return d * 2;
  };
  check(near(measure(1), p.screwDiameter, 0.06), `hole is ${measure(1).toFixed(2)} mm`);
  check(near(measure(top - 0.2), p.headDiameter, 0.06), `countersink is ${measure(top - 0.2).toFixed(2)} mm`);
}

const gauge = load("blade-gauge");
check(gauge.closed && gauge.volume > 0 && near(gauge.box.min.z, 0), "gauge is a closed solid on Z = 0");
check(near(gauge.size.y, p.wallThickness), "gauge is as thick as the box wall");
const gaugeHits = gauge.hits([-100, 0, g.gaugeHeight - 5], [1, 0, 0]);
g.gaugeClearances.forEach((clearance, i) => {
  const width = gaugeHits[2 * i + 2] - gaugeHits[2 * i + 1];
  check(near(width, p.bladeKerf + clearance, 0.01), `gauge slot ${i + 1} is ${width.toFixed(2)} mm`);
});
if (!process.exitCode) console.log(`${model.name} audit complete`);
