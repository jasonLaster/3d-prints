// Checks the default checker and every single-parameter extreme for a closed,
// outward-facing shell with the requested size.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/backgammon-checker/model.json"),
);
const model = readJson(configPath);
const defaults = defaultParams(model);
const code = await loadModelCode();
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};

function measure(geometry) {
  const { array } = geometry.getAttribute("position");
  const index = geometry.getIndex().array;
  const edges = new Map();
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]];
    corners.forEach((from, n) => {
      const edge = `${from}>${corners[(n + 1) % 3]}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    });
    const [a, b, c] = corners.map((v) => array.slice(v * 3, v * 3 + 3));
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) +
      a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  const closed = [...edges].every(([edge, count]) =>
    count === 1 && edges.get(edge.split(">").reverse().join(">")) === 1);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  return { closed, volume, bottom: min.z, diameter: max.x - min.x, height: max.z };
}

const near = (a, b) => Math.abs(a - b) <= model.audit.toleranceMm;
const cases = [["default", {}], ...model.parameters.flatMap(({ key }) => {
  const { min, max } = code.getParameterLimits(model, defaults, key);
  return [[`${key} ${min}`, { [key]: min }], [`${key} ${max}`, { [key]: max }]];
})];
for (const [name, change] of cases) {
  const params = { ...defaults, ...change };
  // Settle limits that depend on the changed value, as the app does.
  for (const { key } of [...model.parameters, ...model.parameters]) {
    const { min, max } = code.getParameterLimits(model, params, key);
    params[key] = Math.min(max, Math.max(min, params[key]));
  }
  const geometry = code.createBackgammonCheckerGeometry(params, model);
  const got = measure(geometry);
  geometry.dispose();
  check(got.closed && got.volume > 0 && Math.abs(got.bottom) < 1e-6 &&
      near(got.diameter, params.diameter) && near(got.height, params.thickness),
    `${name}: closed shell, ${got.diameter.toFixed(3)} × ${got.height.toFixed(3)} mm, ${got.volume.toFixed(0)} mm³`);
}
check(near(defaults.diameter, 28.575) && near(defaults.thickness, 7.9375), 'defaults are 1-1/8" × 5/16"');
const [{ stl }] = await buildParts(model, defaults);
check(stl.equals(fs.readFileSync(path.join(path.dirname(configPath), model.stl.fileName))),
  "committed STL matches the app's geometry");
process.exit(failed ? 1 : 0);
