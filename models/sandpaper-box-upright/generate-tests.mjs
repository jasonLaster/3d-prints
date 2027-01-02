// Writes the Bambu Studio projects for the test prints:
// sandpaper-box-upright-quick-test.3mf   slots, end plate, hinge and a snap pin
// sandpaper-box-upright-magnet-test.3mf  the two latch lips on their own
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultParams, readJson, root } from "../../scripts/slice/parts.mjs";
import { sliceModel } from "../../scripts/slice/slice-model.mjs";

const source = path.join(root, "public/models/sandpaper-box-upright");
const model = readJson(path.join(source, "model.json"));
const projects = {
  "quick-test": ["test-base", "test-lid", "test-divider", "test-end-plate", "hinge-pin"],
  "magnet-test": ["magnet-base", "magnet-lid"],
};

await Promise.all(Object.entries(projects).map(async ([name, parts]) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "upright-test-"));
  try {
    fs.writeFileSync(path.join(dir, "print.json"), JSON.stringify({ ...readJson(path.join(source, "print.json")), parts }));
    const report = await sliceModel(
      { id: model.id, model, dir },
      defaultParams(model),
      path.join(source, `sandpaper-box-upright-${name}.3mf`),
    );
    for (const plate of report.plates) {
      console.log(`${name}: ${plate.parts.join(" + ")}, ${Math.round(plate.seconds / 60)} min, ${plate.grams} g`);
    }
    for (const { level, message } of report.warnings) console.log(`${name}: ${level}: ${message}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}));
