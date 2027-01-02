// Writes the parts that the viewer shows, at default settings, for Blender.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { publicDir, readJson, root } from "./listing.mjs";

let appPromise;
function loadApp() {
  return (appPromise ??= (async () => {
    // Inside node_modules so the external packages resolve from the bundle.
    const dir = path.join(root, "node_modules/.cache/images");
    fs.mkdirSync(dir, { recursive: true });
    const outfile = path.join(dir, `app-${process.pid}.mjs`);
    try {
      await build({
        bundle: true,
        entryPoints: [fileURLToPath(new URL("models.entry.ts", import.meta.url))],
        format: "esm",
        jsx: "automatic",
        loader: { ".css": "empty" },
        logLevel: "error",
        outfile,
        packages: "external",
        platform: "node",
      });
      const app = await import(pathToFileURL(outfile).href);
      await Promise.all([app.initCsg(), app.prepareSolidExport()]);
      return app;
    } finally {
      fs.rmSync(outfile, { force: true });
    }
  })());
}

/** Triangle corners in viewer millimetres, nine floats per triangle. */
function triangles(meshes) {
  const chunks = meshes.map((mesh) => {
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const positions = geometry.getAttribute("position").clone().applyMatrix4(mesh.matrixWorld);
    return Buffer.from(Float32Array.from(positions.array).buffer);
  });
  return Buffer.concat(chunks);
}

/** Write `<directory>/parts.json` and one raw triangle file per part. */
export async function exportParts(configUrl, directory) {
  const app = await loadApp();
  const config = readJson(path.join(publicDir, configUrl));
  const definition = app.getPrintDefinition(config);
  const params = app.getDefaultParams(config);
  const bytes = fs.readFileSync(path.join(publicDir, config.stl.url));
  const source = new STLLoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  );
  const object = new app.ModelObject(definition, config, source, () => null);
  object.update({
    params,
    assemblyMode: definition.initialAssemblyMode ?? "box",
    coreViewMode: "surface",
    renderMode: "solid",
    showOriginal: false,
    theme: "light",
  });
  const scene = new THREE.Scene();
  scene.add(object.group);
  scene.updateMatrixWorld(true);
  const parts = app
    .buildParts(app.findPartMeshes(scene, config.id), config, params)
    // Stand-ins such as a plain cylinder for a router are not worth a photo.
    .filter((part) => part.kind !== "reference" || part.finish === "sand");
  fs.rmSync(directory, { recursive: true, force: true });
  fs.mkdirSync(directory, { recursive: true });
  const manifest = parts.map((part, index) => {
    const file = `${index}.f32`;
    fs.writeFileSync(path.join(directory, file), triangles(part.meshes));
    const { id, label, kind, finish, color, explode } = part;
    return { id, label, kind, finish, color, explode: explode.toArray(), file };
  });
  fs.writeFileSync(path.join(directory, "parts.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}
