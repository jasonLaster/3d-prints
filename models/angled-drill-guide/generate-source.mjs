import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";

const root = path.resolve(import.meta.dirname, "../..");
const outDir = path.join(root, "public/models/angled-drill-guide");
const model = JSON.parse(fs.readFileSync(path.join(outDir, "model.json"), "utf8"));
const params = Object.fromEntries(model.parameters.map((p) => [p.key, p.default]));
const bundlePath = path.join(os.tmpdir(), `angled-drill-guide-${process.pid}-${Date.now()}.mjs`);
try {
  await build({ bundle: true, entryPoints: [path.join(root, "src/models/angledDrillGuide.ts")], format: "esm", outfile: bundlePath, platform: "node" });
  const { createAngledDrillGuideGeometry } = await import(`${pathToFileURL(bundlePath).href}?v=${Date.now()}`);
  const mesh = new THREE.Mesh(createAngledDrillGuideGeometry(params, model));
  mesh.name = model.id;
  const result = new STLExporter().parse(mesh, { binary: true });
  fs.writeFileSync(path.join(outDir, model.stl.fileName), Buffer.from(result.buffer, result.byteOffset, result.byteLength));
  console.log(`Generated public/models/angled-drill-guide/${model.stl.fileName}`);
} finally {
  fs.rmSync(bundlePath, { force: true });
}
