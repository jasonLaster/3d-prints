// Builds the gauge for every item in the parts kit and measures the pockets
// with rays, without using the code that cut them.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/hardware-fit-gauge/model.json"),
);
const model = readJson(configPath);
const defaults = defaultParams(model);
const code = await loadModelCode();
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
const near = (a, b) => Math.abs(a - b) <= model.audit.toleranceMm;

/** What a caliper would read on the real part, as [width, height]. */
function caliper(item) {
  switch (item.kind) {
    case "magnet": return [item.diameter, item.height];
    case "insert": return [item.hole, item.length];
    case "bearing": return [item.outer, item.width];
    case "nut": case "bolt-head": return [item.acrossFlats, item.height];
    default: return [item.shaft, 0];
  }
}

for (const item of code.HARDWARE) {
  const params = { ...defaults, hardware: item.id };
  const spec = code.getHardwareFitGaugeSpec(params, model);
  const geometry = code.createHardwareFitGaugeGeometry(params, model);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const hit = (origin, direction) => {
    ray.set(new THREE.Vector3(...origin), new THREE.Vector3(...direction));
    return ray.intersectObject(mesh)[0]?.distance ?? Infinity;
  };
  const [width, height] = caliper(item);
  // Screws are measured in the shaft hole, everything else low in the pocket.
  const z = height ? spec.height - height * 0.9 : 0.5;
  const widths = spec.gaps.map((gap, i) => {
    const from = [spec.stationX(i), spec.pocketY, z];
    return hit(from, [1, 0, 0]) + hit(from, [-1, 0, 0]) - gap;
  });
  const offset = Math.min(width * 0.45, width / 2 - 0.1);
  const depth = height ? hit([spec.stationX(0) + offset, spec.pocketY, spec.height + 1], [0, 0, -1]) - 1 : 0;
  check(widths.every((got) => near(got, width)) && depth >= height - 1e-4 && depth <= height + 1.05,
    `${item.label}: every pocket is ${width.toFixed(2)} mm plus its gap${height ? `, ${depth.toFixed(2)} mm deep` : ""}`);
  geometry.dispose();
}
const ids = code.HARDWARE.map(({ id }) => id);
check(new Set(ids).size === ids.length, "hardware ids are unique");
const [{ stl }] = await buildParts(model, defaults);
check(stl.equals(fs.readFileSync(path.join(path.dirname(configPath), model.stl.fileName))),
  "committed STL matches the app's geometry");
process.exit(failed ? 1 : 0);
