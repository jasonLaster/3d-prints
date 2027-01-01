import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";

const root = path.resolve(import.meta.dirname, "../..");
const outDir = path.join(root, "public/models/taper-shim-jig");
const model = JSON.parse(fs.readFileSync(path.join(outDir, "model.json"), "utf8"));
const params = Object.fromEntries(model.parameters.map((p) => [p.key, p.default]));
const bundlePath = path.join(os.tmpdir(), `taper-shim-jig-${process.pid}-${Date.now()}.mjs`);

try {
  await build({
    bundle: true,
    entryPoints: [path.join(root, "src/models/taperShimJig.ts")],
    format: "esm",
    outfile: bundlePath,
    platform: "node",
  });
  const { createTaperShimJigGeometry, getTaperShimJigPrintRotation } = await import(
    `${pathToFileURL(bundlePath).href}?v=${Date.now()}`
  );
  const exporter = new STLExporter();
  const write = (fileName, geometry) => {
    const mesh = new THREE.Mesh(geometry);
    mesh.name = model.id;
    const result = exporter.parse(mesh, { binary: true });
    fs.writeFileSync(
      path.join(outDir, fileName),
      Buffer.from(result.buffer, result.byteOffset, result.byteLength),
    );
    geometry.dispose();
    console.log(`Generated public/models/taper-shim-jig/${fileName}`);
  };

  write(model.stl.fileName, createTaperShimJigGeometry(params, model));

  // Print copy centered on the P2S bed, rotated onto the diagonal if needed.
  const print = createTaperShimJigGeometry(params, model);
  print.rotateZ(getTaperShimJigPrintRotation(params, model));
  print.translate(model.geometry.bedSize / 2, model.geometry.bedSize / 2, 0);
  write("taper-shim-jig-p2s.stl", print);
} finally {
  fs.rmSync(bundlePath, { force: true });
}
