// Writes the left, right and nested pair STLs from the same code the app uses.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson, root, stl } from "../../scripts/slice/parts.mjs";

const dir = path.join(root, "public/models/compact-wall-bracket");
const model = readJson(path.join(dir, "model.json"));
const write = (fileName, bytes) => {
  fs.writeFileSync(path.join(dir, fileName), bytes);
  console.log(`Generated public/models/compact-wall-bracket/${fileName}`);
};
for (const part of await buildParts(model, defaultParams(model))) {
  write(model.parts.find(({ key }) => key === part.key).fileName, part.stl);
}
const code = await loadModelCode();
write(model.twoUpStl.fileName, stl(code.createCompactWallBracketPartGeometries(defaultParams(model), model).map(({ geometry }) => geometry)));
