// Measures the committed router sled leg with rays, and checks that changing
// the rail spacing or thickness leaves the rail slots as they were.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { buildParts, defaultParams, readJson } from "../../scripts/slice/parts.mjs";

const PRINTED_SHA256 = "f44df7a1b611c412d418af7d0deb94bd198985d39f8ce2c6dd8f53f7766dfbdf";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/slab-jig-leg/model.json"),
);
const model = readJson(configPath);
const defaults = defaultParams(model);
const g = model.geometry;
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
const near = (a, b, t = model.audit.toleranceMm) => Math.abs(a - b) <= t;

const source = fs.readFileSync(path.join(path.dirname(configPath), model.stl.fileName));
check(createHash("sha256").update(source).digest("hex") === PRINTED_SHA256, "STL is the SBR20 leg as printed");

function measure(bytes) {
  const geometry = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const position = geometry.getAttribute("position");
  const edges = new Map();
  const key = (i) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(3)).join(",");
  for (let i = 0; i < position.count; i += 3) {
    for (const [a, b] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
      const edge = [key(a), key(b)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  /** Nearest wall from a point, both ways along an axis. */
  const opening = (x, y, axis) => {
    const origin = new THREE.Vector3(x, y, size.z / 2);
    return [1, -1].map((sign) => {
      const direction = axis === "x" ? new THREE.Vector3(sign, 0, 0) : new THREE.Vector3(0, sign, 0);
      return new THREE.Raycaster(origin, direction).intersectObject(mesh)[0]?.distance ?? NaN;
    });
  };
  return { opening, size, box: geometry.boundingBox, closed: [...edges.values()].every((n) => n === 2) };
}

const cases = [["default", defaults]];
for (const { key, limits } of model.parameters) {
  cases.push([`${key} ${limits.min}`, { ...defaults, [key]: limits.min }], [`${key} ${limits.max}`, { ...defaults, [key]: limits.max }]);
}
for (const [name, params] of cases) {
  const [{ stl }] = await buildParts(model, params);
  const leg = measure(stl);
  check(leg.closed && near(leg.box.min.z, 0), `${name}: closed and flat on Z=0`);
  check(
    near(leg.size.x, g.sourceLength + params.railSpacing - g.sourceRailSpacing) && near(leg.size.y, g.sourceHeight) && near(leg.size.z, params.thickness),
    `${name}: ${leg.size.toArray().map((v) => v.toFixed(1)).join(" × ")} mm`,
  );
  const baseY = leg.box.min.y + g.railBaseHeight;
  const centers = [-1, 1].map((side) => {
    const x = (side * params.railSpacing) / 2;
    const [right, left] = leg.opening(x, baseY + 2.5, "x");
    const [shaftRight, shaftLeft] = leg.opening(x, baseY + 27, "x");
    const [, down] = leg.opening(x, baseY + 2.5, "y");
    check(near(right + left, g.railBaseOpening[0]) && near(shaftRight + shaftLeft, g.shaftOpening),
      `${name}: ${side < 0 ? "left" : "right"} slot is ${(right + left).toFixed(2)} mm at the base and ${(shaftRight + shaftLeft).toFixed(2)} mm at the shaft`);
    // The slot floor sits one clearance below the rail.
    const clearance = (g.railBaseOpening[1] - 5) / 2;
    check(near(down - 2.5, clearance), `${name}: rail base ${(baseY - leg.box.min.y).toFixed(1)} mm above the feet, ${clearance.toFixed(2)} mm clearance`);
    return x + (right - left) / 2;
  });
  check(near(centers[1] - centers[0], params.railSpacing), `${name}: rails ${(centers[1] - centers[0]).toFixed(3)} mm apart`);
}

if (failed) process.exit(1);
