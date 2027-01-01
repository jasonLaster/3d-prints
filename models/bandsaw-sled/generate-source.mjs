// Writes the four default part STLs from the same code the app uses.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, readJson, root } from "../../scripts/slice/parts.mjs";

const dir = path.join(root, "public/models/bandsaw-sled");
const model = readJson(path.join(dir, "model.json"));
for (const { key, stl } of await buildParts(model, defaultParams(model))) {
  const part = model.parts.find((candidate) => candidate.key === key);
  if (!part) throw new Error(`Missing part definition for ${key}`);
  fs.writeFileSync(path.join(dir, part.fileName), stl);
  console.log(`Generated public/models/bandsaw-sled/${part.fileName}`);
}
