// Writes the Bambu Studio projects for the test prints:
// sandpaper-box-quick-test.3mf  rim pieces and a piece of divider
// sandpaper-box-pin-test.3mf    three sizes of snap-in hinge pin
// sandpaper-box-fit-test.3mf    full slices of the base and lid, and one divider
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultParams, readJson, root } from "../../scripts/slice/parts.mjs";
import { sliceModel } from "../../scripts/slice/slice-model.mjs";

const source = path.join(root, "public/models/sandpaper-box");
const model = readJson(path.join(source, "model.json"));
const projects = {
  "quick-test": ["quick-base", "quick-lid", "quick-divider"],
  "pin-test": ["pin-1", "pin-2", "pin-3"],
  "fit-test": ["divider", "fit-test", "lid-test"],
};

await Promise.all(Object.entries(projects).map(async ([name, parts]) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fit-test-"));
  try {
    const settings = { ...readJson(path.join(source, "print.json")), parts };
    fs.writeFileSync(path.join(dir, "print.json"), JSON.stringify(settings));
    const report = await sliceModel(
      { id: model.id, model, dir },
      { ...defaultParams(model), dividerCount: 1 },
      path.join(source, `sandpaper-box-${name}.3mf`),
    );
    for (const plate of report.plates) {
      console.log(`${name}: ${plate.parts.join(" + ")}, ${Math.round(plate.seconds / 60)} min, ${plate.grams} g`);
    }
    for (const { level, message } of report.warnings) console.log(`${name}: ${level}: ${message}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}));
