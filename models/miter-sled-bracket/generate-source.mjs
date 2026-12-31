import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";

const root = path.resolve(import.meta.dirname, "../..");
const outDir = path.join(root, "public/models/miter-sled-bracket");
const model = JSON.parse(fs.readFileSync(path.join(outDir, "model.json"), "utf8"));
const params = Object.fromEntries(model.parameters.map((p) => [p.key, p.default]));
// Bundle inside the repo so the externals (three, manifold-3d-v4 + its .wasm)
// resolve from node_modules.
const bundlePath = path.join(import.meta.dirname, `.bundle-${process.pid}-${Date.now()}.mjs`);

try {
  await build({
    bundle: true,
    stdin: {
      contents: 'export * from "./src/models/miterSledBracket.ts"; export { initCsg } from "./src/models/csg.ts";',
      resolveDir: root,
      loader: "ts",
    },
    external: ["manifold-3d-v4", "three"],
    format: "esm",
    outfile: bundlePath,
    platform: "node",
  });
  const module = await import(pathToFileURL(bundlePath).href);
  await module.initCsg();
  const exporter = new STLExporter();
  for (const part of module.createMiterSledBracketPartGeometries(params, model)) {
    const definition = model.parts.find((candidate) => candidate.key === part.key);
    if (!definition) throw new Error(`Missing part definition for ${part.key}`);
    const mesh = new THREE.Mesh(part.geometry);
    mesh.name = `${model.id}-${part.key}`;
    const result = exporter.parse(mesh, { binary: true });
    fs.writeFileSync(path.join(outDir, definition.fileName), Buffer.from(result.buffer, result.byteOffset, result.byteLength));
    part.geometry.dispose();
    console.log(`Generated public/models/miter-sled-bracket/${definition.fileName}`);
  }
  const spec = module.getMiterSledBracketSpec(params, model);
  console.log(JSON.stringify({
    ribProtrusions: spec.ribProtrusions,
    slotWasherClearance: spec.slotWasherClearance,
    slotPlasticWeb: spec.slotPlasticWeb,
    fenceHoleEdgeDistance: spec.fenceHoleEdgeDistance,
    fenceHoleRibClearance: spec.fenceHoleRibClearance,
    grooveEnd: spec.grooveEnd,
    retainerXs: spec.retainerXs,
    retainerFlangeClearance: spec.retainerFlangeClearance,
    fenceScrewCover: spec.fenceScrewCover,
    baseScrewCover: spec.baseScrewCover,
  }));
} finally {
  fs.rmSync(bundlePath, { force: true });
}
