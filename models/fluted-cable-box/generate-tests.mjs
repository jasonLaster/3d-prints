// Writes fluted-cable-box-lid-fit-test.3mf, the Bambu Studio project to print before the box.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultParams, loadModelCode, readJson, root, stl } from "../../scripts/slice/parts.mjs";
import { sliceModel } from "../../scripts/slice/slice-model.mjs";

const source = path.join(root, "public/models/fluted-cable-box");
const model = readJson(path.join(source, "model.json"));
const params = defaultParams(model);
const code = await loadModelCode();
const { rim, lid } = code.createFlutedCableBoxFitTest(params, model);
const built = Object.entries({ "test-rim": rim, "test-lid": lid }).map(([key, geometry]) => ({ key, stl: stl([geometry]) }));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cable-box-test-"));
try {
  const settings = { ...readJson(path.join(source, "print.json")), parts: built.map(({ key }) => key) };
  fs.writeFileSync(path.join(dir, "print.json"), JSON.stringify(settings));
  const report = await sliceModel({ id: model.id, model, dir, built }, params, path.join(source, `${model.id}-lid-fit-test.3mf`));
  for (const plate of report.plates) console.log(`${plate.parts.join(" + ")}, ${Math.round(plate.seconds / 60)} min, ${plate.grams} g`);
  for (const { level, message } of report.warnings) console.log(`${level}: ${message}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
