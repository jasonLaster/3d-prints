import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";

const root = path.resolve(import.meta.dirname, "../..");
const configPath = path.join(root, "public/models/drill-bit-holder/model.json");
const outputPath = path.join(root, "public/models/drill-bit-holder/drill-bit-holder.stl");
// Inside the repo, so the externals resolve from node_modules.
const bundlePath = path.join(import.meta.dirname, `.bundle-${process.pid}-${Date.now()}.mjs`);
const model = JSON.parse(fs.readFileSync(configPath, "utf8"));
const params = Object.fromEntries(
  model.parameters.map((parameter) => [parameter.key, parameter.default]),
);

try {
  await build({
    bundle: true,
    stdin: {
      contents: 'export * from "./src/models/drillBitHolder.ts"; export { initCsg } from "./src/models/csg.ts";',
      resolveDir: root,
      loader: "ts",
    },
    external: ["manifold-3d-v4", "three"],
    format: "esm",
    outfile: bundlePath,
    platform: "node",
  });
  const { createDrillBitHolderGeometry, initCsg } = await import(
    `${pathToFileURL(bundlePath).href}?v=${Date.now()}`
  );
  await initCsg();
  const geometry = createDrillBitHolderGeometry(params, model);
  const mesh = new THREE.Mesh(geometry);
  mesh.name = "drill-bit-holder-seven-bit-index";
  const result = new STLExporter().parse(mesh, { binary: true });
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(
    outputPath,
    Buffer.from(result.buffer, result.byteOffset, result.byteLength),
  );
  geometry.dispose();
  console.log(`Generated ${path.relative(root, outputPath)}`);
} finally {
  fs.rmSync(bundlePath, { force: true });
}
