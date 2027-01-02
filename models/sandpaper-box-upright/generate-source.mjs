// Writes the default STLs from the same code the app uses.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, readJson, root } from "../../scripts/slice/parts.mjs";

const dir = path.join(root, "public/models/sandpaper-box-upright");
const model = readJson(path.join(dir, "model.json"));
for (const { key, stl } of await buildParts(model, defaultParams(model))) {
  const { fileName } = model.parts.find((part) => part.key === key);
  fs.writeFileSync(path.join(dir, fileName), stl);
  console.log(`Generated public/models/sandpaper-box-upright/${fileName}`);
}
