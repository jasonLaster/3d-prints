import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const configPath = process.argv[2] ?? path.join(root, "public/models/sandpaper-canister/model.json");
const model = JSON.parse(fs.readFileSync(configPath));
const defaults = Object.fromEntries(model.parameters.map(({ key, default: value }) => [key, value]));
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "canister-audit-"));
const bundle = path.join(workspace, "geometry.mjs");

function checkSolid(geometry, diameter, height) {
  const bounds = geometry.boundingBox;
  assert.equal(bounds.min.z, 0);
  for (const span of [bounds.max.x - bounds.min.x, bounds.max.y - bounds.min.y]) {
    assert.ok(Math.abs(span - diameter) < 0.05, "Outside diameter");
  }
  assert.ok(Math.abs(bounds.max.z - height) < 0.001, "Part height");
  const vertices = geometry.getAttribute("position");
  const edges = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  let signedVolume = 0;
  for (let i = 0; i < vertices.count; i += 3) {
    a.fromBufferAttribute(vertices, i);
    b.fromBufferAttribute(vertices, i + 1);
    c.fromBufferAttribute(vertices, i + 2);
    assert.ok(ab.subVectors(b, a).cross(ac.subVectors(c, a)).lengthSq() > 1e-9, "Triangle area");
    signedVolume += a.dot(ab.crossVectors(b, c)) / 6;
    const keys = [a, b, c].map((point) => point.toArray().map((value) => Math.round(value * 1e5)).join(","));
    for (let j = 0; j < 3; j++) {
      const left = keys[j];
      const right = keys[(j + 1) % 3];
      const edge = left < right ? `${left}|${right}` : `${right}|${left}`;
      const usage = edges.get(edge) ?? { count: 0, winding: 0 };
      usage.count++;
      usage.winding += left < right ? 1 : -1;
      edges.set(edge, usage);
    }
  }
  assert.ok(signedVolume > 0, "Outward winding");
  for (const { count, winding } of edges.values()) {
    assert.equal(count, 2, "Closed manifold edge");
    assert.equal(winding, 0, "Consistent edge orientation");
  }
}

const degrees = Math.PI / 180;
const ray = new THREE.Raycaster();

function radialIntersections(mesh, angle, z) {
  ray.ray.origin.set(0, 0, z);
  ray.ray.direction.set(Math.cos(angle * degrees), Math.sin(angle * degrees), 0);
  return ray.intersectObject(mesh).map((hit) => hit.distance);
}

// Sample the actual tessellated solids through the lug and shoulder heights.
// In assembled coordinates a clockwise turn increases the body's angle
// relative to the lid. Flipping the lid for printing reverses that angle.
function measureLock(body, lid, spec) {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const bodyMesh = new THREE.Mesh(body, material);
  const lidMesh = new THREE.Mesh(lid, material);
  for (const z of [spec.shoulder - 0.02, spec.shoulder + 0.02, spec.rim - 0.02]) {
    const [inside, outside] = radialIntersections(bodyMesh, 17.5, z);
    assert.ok(outside - inside > 1.1, "Continuous neck wall through the shoulder");
  }
  const lugSections = [];
  for (const offset of [0, 120, 240]) {
    for (const local of [-3.85, -3, -1, 0.1, 1, 3, 3.85]) {
      const angle = offset + local;
      for (const z of [spec.lugStart + 0.07, spec.lugFullStart - 0.13,
        spec.lugFullStart + 0.03, spec.lugTop - 0.16, spec.lugTop + 0.08]) {
        const outside = radialIntersections(bodyMesh, angle, z).at(-1);
        assert.ok(Number.isFinite(outside), "Lug surface exists");
        lugSections.push({ angle, z, outside });
      }
    }
  }
  const clearanceAt = (clockwise, lift) => {
    let clearance = Infinity;
    for (const { angle, z, outside } of lugSections) {
      const lidZ = spec.lidZ + lift - z;
      if (lidZ >= spec.skirtHeight) continue;
      const inside = radialIntersections(lidMesh, -angle - clockwise, lidZ)[0];
      assert.ok(Number.isFinite(inside), "Lid track surface exists");
      clearance = Math.min(clearance, inside - outside);
    }
    return clearance;
  };
  for (const lift of [0, 0.45, 0.9, 1.4, 2, 3, 4]) {
    assert.ok(clearanceAt(0, lift) > 0.15, "Lid drops and lifts through entry slots");
  }
  for (const turn of [0, 3, 6, 9, 12, 15, 18, 21, 24, 27]) {
    assert.ok(clearanceAt(turn, 0) > 0.15, `Lid rotates clockwise through ${turn}°`);
  }
  assert.ok(clearanceAt(31, 0) < -0.5, "Positive clockwise stop");
  assert.ok(clearanceAt(-7, 0) < -0.5, "Reverse rotation blocked at the entry");
  assert.ok(clearanceAt(27, 2.3) < -0.4, "Rail retains the lifted lid");
  assert.ok(spec.lidZ - spec.skirtHeight > spec.shoulder, "Skirt clears the body shoulder");
  assert.ok(spec.lidZ - spec.lidTop > spec.rim, "Lid clears the rim");
  const lockedClearanceAtHalfMillimeterLift = clearanceAt(27, 0.5);
  material.dispose();
  return lockedClearanceAtHalfMillimeterLift;
}

function verifyStl(part, geometry, prefix = "sandpaper-canister") {
  const result = new STLExporter().parse(new THREE.Mesh(geometry), { binary: true });
  const bytes = new Uint8Array(result.buffer, result.byteOffset, result.byteLength);
  const output = path.join(path.dirname(configPath), `${prefix}-${part}.stl`);
  if (process.argv.includes("--write-stls")) fs.writeFileSync(output, bytes);
  assert.deepEqual(fs.readFileSync(output), Buffer.from(bytes), `${prefix} ${part} matches the model`);
}

try {
  await build({
    bundle: true,
    entryPoints: [path.join(root, "src/models/sandpaperCanister.ts")],
    outfile: bundle,
    format: "esm",
    platform: "node",
  });
  const { createSandpaperCanisterBody, createSandpaperCanisterLid, getSandpaperCanisterSpec } =
    await import(pathToFileURL(bundle));
  const limitParams = (limit) =>
    Object.fromEntries(model.parameters.map(({ key, limits }) => [key, limits[limit]]));
  const minimum = limitParams("min");
  const maximum = limitParams("max");
  const cases = {
    default: defaults,
    minimum,
    maximum,
    "lid fit test": {
      ...defaults,
      outsideDiameter: minimum.outsideDiameter,
      stackDepth: minimum.stackDepth,
    },
    "short body with loosest lock": {
      ...minimum,
      radialClearance: maximum.radialClearance,
      axialClearance: maximum.axialClearance,
    },
  };
  for (const [setting, params] of Object.entries(cases)) {
    const spec = getSandpaperCanisterSpec(params);
    const body = createSandpaperCanisterBody(params);
    const lid = createSandpaperCanisterLid(params);
    checkSolid(body, spec.diameter, spec.rim);
    checkSolid(lid, spec.diameter, spec.skirtHeight);
    const liftedClearance = measureLock(body, lid, spec);
    if (setting === "default") {
      assert.ok(Math.abs(spec.mouth * 2 - 155) < 0.001);
      assert.equal(spec.stackDepth, 45);
      verifyStl("body", body);
      verifyStl("lid", lid);
    }
    if (setting === "lid fit test") {
      verifyStl("body", body, "sandpaper-canister-fit-test");
      verifyStl("lid", lid, "sandpaper-canister-fit-test");
      const tightLid = createSandpaperCanisterLid(params, { radial: 0.15, axial: 0.23 });
      checkSolid(tightLid, spec.diameter, spec.skirtHeight);
      assert.ok(liftedClearance > 0, "Original lid has room to lift 0.5 mm");
      assert.ok(measureLock(body, tightLid, spec) < 0, "Tighter lid catches before 0.5 mm lift");
      verifyStl("lid", tightLid, "sandpaper-canister-fit-test-tight");
      tightLid.dispose();
    }
    console.log(`PASS ${setting} dimensions, closed solids, insertion, twist, stops and retention`);
    body.dispose();
    lid.dispose();
  }
} finally {
  fs.rmSync(workspace, { recursive: true, force: true });
}
