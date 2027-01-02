// Hangs the light's half on the wall half inside a model of the light, at the
// defaults and at every corner of the limits the app allows.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson, root } from "../../scripts/slice/parts.mjs";

const id = "sconce-french-cleat";
const dir = path.join(root, "public/models", id);
const model = readJson(path.join(dir, "model.json"));
const defaults = defaultParams(model);
const g = model.geometry;
const code = await loadModelCode();
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
for (const { key, stl } of await buildParts(model, defaults)) {
  const { fileName } = model.parts.find((part) => part.key === key);
  check(Buffer.compare(stl, fs.readFileSync(path.join(dir, fileName))) === 0, `${key} STL is up to date`);
}

function inspect(params) {
  const problems = [];
  const expect = (ok, message) => { if (!ok) problems.push(message); };
  code.withCsg(({ Manifold }, scope) => {
    const keep = (solid) => scope.track(solid);
    const moved = (solid, x, y, z) => keep(solid.translate(x, y, z));
    const overlap = (a, b) => keep(a.intersect(b)).volume();
    const hits = (a, b) => overlap(a, b) > 0.05;
    const box = (x0, y0, z0, x1, y1, z1) => moved(keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])), x0, y0, z0);
    const spec = code.getSconceFrenchCleatSpec(params, model);
    const light = code.buildLightCleat(scope, spec, g);
    const wall = code.buildWallCleat(scope, spec, g);
    expect(light.decompose().length === 1 && wall.decompose().length === 1, "a half is in pieces");
    const size = wall.boundingBox();
    expect(Math.abs(size.max[0] - size.min[0] - params.length) < 1e-3, "wall half has the wrong length");
    expect(params.length <= g.bedSize - 2 * g.bedMargin, "wall half does not fit the bed");

    // Hanging: the 45° faces carry the light and hold it to the wall.
    expect(!hits(light, wall), "the halves collide when hung");
    expect(hits(moved(light, 0, 0, -0.1), wall), "the 45° faces do not touch");
    expect(hits(moved(light, 0, 0.1, 0), wall), "the light can pull straight off the wall");
    // The stops: free for half the play, then solid.
    for (const side of [-1, 1]) {
      expect(!hits(moved(light, side * (spec.play / 2 - 0.01), 0, 0), wall), "no side play");
      expect(hits(moved(light, side * (spec.play / 2 + 0.05), 0, 0), wall), "a stop does not stop the light");
      // Still caught when the light is lifted almost clear of the wedge.
      expect(hits(moved(light, side * (spec.play / 2 + 0.05), 0, g.wedge - 1.5), wall), "the light slides over a stop when bumped");
    }
    // Lifting on, with the board above and whatever closes the opening below.
    const board = box(-400, 0, 0, 400, 80, params.topThickness);
    const below = box(-400, 0, -params.gapHeight - 20, 400, 80, -params.gapHeight);
    for (let i = 0; i <= 10; i += 1) {
      const z = (g.wedge * i) / 10;
      for (const part of [light, board, below]) expect(!hits(moved(part, 0, 0, z), wall), "something catches while the light is lowered");
    }
    for (const y of [1, 4, 8, 20]) for (const part of [light, board, below]) expect(!hits(moved(part, 0, y, g.wedge + 0.01), wall), "something catches on the way in");

    // Screws up into the light, at 45° from the open back.
    const slanted = (r0, r1, from, length, x) => moved(keep(keep(Manifold.cylinder(length, r0, r1, 64)).rotate([-45, 0, 0])),
      x, spec.seat[0] + from * Math.SQRT1_2, spec.seat[1] + from * Math.SQRT1_2);
    const { shaft, head, headDegrees } = g.lightScrew;
    const rim = head / 2 - 0.15;
    const cone = (rim - shaft / 2) / Math.tan((headDegrees * Math.PI) / 360);
    expect(Boolean(spec.lightScrew) && spec.lightScrew - spec.inPlastic >= 9, "light screws bite less than 9 mm");
    for (const x of spec.lightScrews) {
      const screw = (from) => keep(Manifold.union([
        slanted(rim, shaft / 2, from, cone, x),
        slanted(shaft / 2, shaft / 2, from + 0.5, spec.lightScrew - 0.5, x),
      ]));
      expect(!hits(light, screw(0.1)), "light screw does not sit in its pocket");
      expect(overlap(light, screw(0.8)) > 1, "light screw head has no seat");
      expect(screw(0.1).boundingBox().max[2] <= params.topThickness - 1.9, "light screw comes too close to the top");
      const driver = slanted(3.6, 3.6, -120, 119.9, x);
      expect(!hits(light, driver), "the hook is in the way of a screwdriver");
      // While it passes under the light's back edge, it stays in the opening.
      const inside = keep(driver.intersect(box(-400, 0, -200, 400, 80, 200))).boundingBox();
      expect(inside.min[2] >= -params.gapHeight, "a screwdriver does not fit through the opening");
    }
    // Screws into the wall, at both ends of their levelling slots.
    const middle = (spec.wallScrews.length - 1) / 2;
    spec.wallScrews.forEach((x, i) => {
      for (const dz of i === middle ? [0] : [-g.wallScrew.levelTravel, g.wallScrew.levelTravel]) {
        const depth = (spec.headRadius - spec.shank / 2) / Math.tan((g.wallScrew.headDegrees * Math.PI) / 360);
        const turned = (r0, r1, y, length) => moved(keep(keep(Manifold.cylinder(length, r0, r1, 64)).rotate([-90, 0, 0])), x, y, spec.wallScrewZ + dz);
        const screw = keep(Manifold.union([turned(spec.shank / 2, spec.headRadius, g.wedge - 0.15 - depth, depth), turned(spec.shank / 2, spec.shank / 2, -25, 30)]));
        expect(!hits(wall, screw), "wall screw stands out of the plate");
        expect(overlap(wall, moved(screw, 0, -0.6, 0)) > 1, "wall screw head has no seat");
        expect(!hits(light, screw), "wall screw touches the light's half");
        expect(g.wedge - depth - 0.15 >= 2, "too little plastic under a wall screw");
      }
    });
  });
  return problems;
}

async function overhangs(params) {
  const problems = [];
  for (const { key, stl } of await buildParts(model, params)) {
    const triangles = Array.from({ length: stl.readUInt32LE(80) }, (_, i) => Array.from({ length: 9 }, (_, k) => stl.readFloatLE(84 + i * 50 + 12 + k * 4)));
    let lowest = Infinity;
    let area = 0;
    for (const t of triangles) lowest = Math.min(lowest, t[2], t[5], t[8]);
    for (const t of triangles) {
      const [u, v] = [[0, 1, 2].map((k) => t[3 + k] - t[k]), [0, 1, 2].map((k) => t[6 + k] - t[k])];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = Math.hypot(...n);
      if ((t[2] + t[5] + t[8]) / 3 > lowest + 0.01 && n[2] / length < -Math.sin((50 * Math.PI) / 180)) area += length / 2;
    }
    if (Math.abs(lowest) > 1e-3) problems.push(`${key} is not on the bed`);
    // Only the undersides of the small slanted screw holes may be steeper.
    if (area > 60) problems.push(`${key} has ${area.toFixed(0)} mm² of steep overhang`);
  }
  return problems;
}

const report = async (label, cases) => {
  const problems = new Set();
  for (const params of cases) for (const p of [...inspect(params), ...(await overhangs(params))]) problems.add(p);
  check(problems.size === 0, `${label}${problems.size ? `: ${[...problems].join("; ")}` : ""}`);
};
const settled = (params) => {
  const next = { ...params };
  for (let pass = 0; pass < 2; pass += 1) {
    for (const { key } of model.parameters) {
      const { min, max } = code.getParameterLimits(model, next, key);
      next[key] = Math.min(max, Math.max(min, next[key]));
    }
  }
  return next;
};
await report("the light lifts on, sits on the 45° faces, stays between the stops, and a driver reaches every screw", [defaults]);
const corners = Array.from({ length: 2 ** model.parameters.length }, (_, mask) =>
  settled(Object.fromEntries(model.parameters.map(({ key, limits }, i) => [key, mask & (1 << i) ? limits.max : limits.min]))));
await report(`the same holds at every corner of the limits (${corners.length} setups)`, corners);
if (failed) process.exit(1);
