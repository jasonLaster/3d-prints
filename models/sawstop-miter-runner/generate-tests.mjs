// Writes the Bambu Studio projects to print before the runners:
// sawstop-miter-runner-fit-coupon.3mf  the default fit coupon
// sawstop-miter-runner-slot-gauges.3mf  labelled bar widths and T foot heights, light and quick
// sawstop-miter-runner-spring-tests.3mf  a softer and a stiffer spring
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson, root, stl } from "../../scripts/slice/parts.mjs";
import { sliceModel } from "../../scripts/slice/slice-model.mjs";

const source = path.join(root, "public/models/sawstop-miter-runner");
const model = readJson(path.join(source, "model.json"));
const params = defaultParams(model);
const code = await loadModelCode();
const tests = code.createSawStopMiterRunnerTestGeometries(params, model).map(({ key, geometry }) => ({ key, stl: stl([geometry]) }));
const isSpring = ({ key }) => key.startsWith("spring");
const projects = {
  "fit-coupon": { built: (await buildParts(model, params)).filter(({ key }) => key === "fit-coupon") },
  "slot-gauges": { built: tests.filter((part) => !isSpring(part)), settings: { walls: 2, infillPercent: 10 } },
  "spring-tests": { built: tests.filter(isSpring) },
};

await Promise.all(Object.entries(projects).map(async ([name, { built, settings: own }]) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sawstop-test-"));
  try {
    const settings = { ...readJson(path.join(source, "print.json")), ...own, parts: built.map(({ key }) => key) };
    fs.writeFileSync(path.join(dir, "print.json"), JSON.stringify(settings));
    const report = await sliceModel({ id: model.id, model, dir, built }, params, path.join(source, `${model.id}-${name}.3mf`));
    for (const plate of report.plates) {
      console.log(`${name}: ${plate.parts.join(" + ")}, ${Math.round(plate.seconds / 60)} min, ${plate.grams} g`);
    }
    for (const { level, message } of report.warnings) console.log(`${name}: ${level}: ${message}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}));
