// Builds the same printable STLs the app exports, without a browser.
// tests/e2e/slice.spec.ts compares this output with the app's own export.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { cleanTriangles } from "../../src/cleanTriangles.mjs";
import { prepareSolidExport, solidStl } from "../../src/solidExport.mjs";

export const root = fileURLToPath(new URL("../../", import.meta.url));
const publicDir = path.join(root, "public");

export const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));

/** Catalog entries with their parsed model definition and folder. */
export function loadCatalog() {
  return readJson(path.join(publicDir, "models/index.json")).models.map(entry => {
    const configPath = path.join(publicDir, entry.configUrl);
    return { id: entry.id, configPath, model: readJson(configPath), dir: path.join(publicDir, "models", entry.id) };
  });
}

export const defaultParams = model =>
  Object.fromEntries(model.parameters.map(p => [p.key, p.default]));

let modelsPromise;
export function loadModelCode() {
  return modelsPromise ??= (async () => {
    // Inside node_modules so the external packages resolve from the bundle.
    const dir = path.join(root, "node_modules/.cache/slice");
    fs.mkdirSync(dir, { recursive: true });
    const outfile = path.join(dir, `models-${process.pid}.mjs`);
    try {
      await build({
        bundle: true,
        entryPoints: [path.join(root, "src/models/index.ts")],
        external: ["three", "manifold-3d-v4"],
        format: "esm",
        logLevel: "error",
        outfile,
        platform: "node",
      });
      const code = await import(pathToFileURL(outfile).href);
      await Promise.all([code.initCsg(), prepareSolidExport()]);
      return code;
    } finally {
      fs.rmSync(outfile, { force: true });
    }
  })();
}

// Matches createCleanExportGeometry in src/viewer/exportStl.ts.
function cleanMesh(geometry) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const kept = cleanTriangles(source.getAttribute("position").array);
  const clean = new THREE.BufferGeometry();
  clean.setAttribute("position", new THREE.Float32BufferAttribute(kept, 3));
  clean.computeVertexNormals();
  return new THREE.Mesh(clean);
}

export function stl(geometries, fuse) {
  const group = new THREE.Group();
  for (const geometry of geometries) group.add(cleanMesh(geometry));
  group.updateMatrixWorld(true);
  const view = fuse ? solidStl(group) : new STLExporter().parse(group, { binary: true });
  return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
}

/** The committed source mesh, recentred the way the viewer does, for morph-based models. */
function sourceGeometry(model) {
  const bytes = fs.readFileSync(path.join(publicDir, model.stl.url));
  const loaded = new STLLoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const { x, y, z = 0 } = model.geometry.mainAxis;
  loaded.translate(-x, -y, -z);
  return loaded;
}

const partSets = {
  "router-mortise-jig-v1": "createRouterMortiseJigPartGeometries",
  "router-tenon-jig-v1": "createRouterTenonJigPartGeometries",
  "bandsaw-sled-v1": "createBandsawSledPartGeometries",
  "miter-sled-bracket-v1": "createMiterSledBracketPartGeometries",
  "sandpaper-box-v1": "createSandpaperBoxPrintSet",
  "sandpaper-box-mesh-v1": "createSandpaperBoxMeshPrintSet",
  "sandpaper-box-upright-v1": "createSandpaperBoxUprightPrintSet",
  "router-sled-riser-leg-v1": "createRouterSledRiserLegPartGeometries",
  "fence-miter-jig-v1": "createFenceMiterJigPartGeometries",
  "miter-box-v1": "createMiterBoxPartGeometries",
  "miter-runner-wedge-v1": "createMiterRunnerPartGeometries",
  "sawstop-miter-runner-v1": "createSawStopMiterRunnerPartGeometries",
  "sconce-french-cleat-v1": "createSconceFrenchCleatPartGeometries",
  "sconce-keyhole-rail-v1": "createSconceKeyholeRailPartGeometries",
  "sconce-bracket-v1": "createSconceBracketPartGeometries",
  "compact-wall-bracket-v1": "createCompactWallBracketPartGeometries",
  "fluted-cable-box-v1": "createFlutedCableBoxPartGeometries",
  "push-stick-set-v1": "createPushStickSetPartGeometries",
};
const singleParts = {
  "door-lock-adapter-v1": "createDoorLockAdapterGeometry",
  "drill-bit-holder-v1": "createDrillBitHolderGeometry",
  "metric-nut-knob-v1": "createMetricNutKnobGeometry",
  "pipe-clamp-bed-v1": "createPipeClampBedPrintGeometry",
  "keyhole-leveling-tabs-v1": "createKeyholeTabPrintGeometry",
  "taper-shim-jig-v1": "createTaperShimJigPrintGeometry",
  "angled-drill-guide-v1": "createAngledDrillGuideGeometry",
  "backgammon-checker-v1": "createBackgammonCheckerGeometry",
  "hardware-fit-gauge-v1": "createHardwareFitGaugeGeometry",
  "joint-sampler-v1": "createJointSamplerGeometry",
};

/** Returns [{ key, stl }] for every printable part, in print orientation. */
export async function buildParts(model, params) {
  const code = await loadModelCode();
  if (partSets[model.viewer]) {
    return code[partSets[model.viewer]](params, model).map(({ key, geometry, quantity }) => ({
      key,
      // Only set when the number of copies depends on the parameters.
      ...(quantity === undefined ? {} : { quantity }),
      stl: stl([geometry]),
    }));
  }
  if (singleParts[model.viewer]) {
    return [{ key: "body", stl: stl([code[singleParts[model.viewer]](params, model)]) }];
  }
  const body = sourceGeometry(model);
  const base = body.getAttribute("position").array.slice();
  if (model.viewer === "weighted-paper-towel-holder-v1") {
    code.applyHolderMorph(body, base, params, model);
    return [{ key: "body", stl: stl([
      body,
      code.createRoundedTopGeometry(params, model),
      code.createSandChamberFloorGeometry(params, model),
    ], true) }];
  }
  if (model.viewer === "slab-jig-leg-v1") {
    code.applySlabJigLegMorph(body, base, params, model);
    return [{ key: "body", quantity: 2, stl: stl([body]) }];
  }
  if (model.viewer === "japandi-tray-v1" || model.viewer === "simple-box-v1") {
    code.applyTrayMorph(body, base, params, model);
    if (model.viewer === "japandi-tray-v1") return [{ key: "body", stl: stl([body]) }];
    return [
      { key: "body", stl: stl([
        body,
        code.createTrayStackingLipGeometry(params, model),
        ...code.createTrayDividerGeometries(params, model),
      ], true) },
      { key: "lid", stl: stl(code.createSimpleBoxLidPrintGeometries(params, model), true) },
    ];
  }
  throw Error(`No printable parts defined for viewer ${model.viewer}`);
}
