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

/**
 * Write `<directory>/parts.json` and one raw triangle file per part. A shot can
 * change `params`, `hide` parts by id, `show` stand-ins and add a `set`.
 */
export async function exportParts(configUrl, directory, { params: changes, hide = [], show = [], set } = {}) {
  const app = await loadApp();
  const config = readJson(path.join(publicDir, configUrl));
  const definition = app.getPrintDefinition(config);
  const params = { ...app.getDefaultParams(config), ...changes };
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
    .filter((part) => part.kind !== "reference" || part.finish === "sand" || show.includes(part.id))
    .filter((part) => !hide.includes(part.id));
  fs.rmSync(directory, { recursive: true, force: true });
  fs.mkdirSync(directory, { recursive: true });
  const write = (name, meshes) => {
    fs.writeFileSync(path.join(directory, name), triangles(meshes));
    return name;
  };
  const manifest = parts.map(({ id, label, kind, finish, color, explode, meshes }, index) => ({
    id, label, kind, finish, color, explode: explode.toArray(), file: write(`${index}.f32`, meshes),
  }));
  if (set) {
    for (const { id, finish, color, geometry } of app.buildSet(config.id, set, params, config)) {
      const file = write(`set-${id}.f32`, [new THREE.Mesh(geometry)]);
      manifest.push({ id, kind: "set", finish, color, explode: [0, 0, 0], file });
    }
  }
  fs.writeFileSync(path.join(directory, "parts.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}
