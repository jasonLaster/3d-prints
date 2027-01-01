// Writes the default joint STL from the same code the app uses.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, readJson, root } from "../../scripts/slice/parts.mjs";

const dir = path.join(root, "public/models/joint-sampler");
const model = readJson(path.join(dir, "model.json"));
const [{ stl }] = await buildParts(model, defaultParams(model));
fs.writeFileSync(path.join(dir, model.stl.fileName), stl);
console.log(`Generated public/models/joint-sampler/${model.stl.fileName}`);
