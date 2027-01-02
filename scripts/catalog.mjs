// Rewrite public/models/index.json from the registry in src/models/registry.ts.
// Names come from each model.json, the rest from models/<id>/listing.json and
// the images that `npm run images` made.
import { build } from "esbuild";
import { readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describeListing } from "./images/listing.mjs";

const root = new URL("../", import.meta.url);
// Next to package.json, so that the bundle finds node_modules.
const bundle = new URL(`.catalog-${process.pid}.mjs`, root);

let models;
try {
  await build({
    entryPoints: [fileURLToPath(new URL("src/models/registry.ts", root))],
    outfile: fileURLToPath(bundle),
    bundle: true,
    format: "esm",
    logLevel: "error",
    packages: "external",
    platform: "node",
  });
  models = (await import(bundle)).listRegisteredModels();
} finally {
  await rm(bundle, { force: true });
}

const entries = await Promise.all(
  models.map(async ({ id, configUrl }) => {
    const config = JSON.parse(await readFile(new URL(`public${configUrl}`, root), "utf8"));
    if (config.id !== id) throw new Error(`${configUrl} has the id "${config.id}", not "${id}"`);
    const entry = { id, name: config.name, configUrl };
    return { ...entry, ...describeListing(entry) };
  }),
);
const json = JSON.stringify({ version: 1, models: entries }, null, 2);
await writeFile(new URL("public/models/index.json", root), `${json}\n`);
console.log(`public/models/index.json lists ${entries.length} models.`);
