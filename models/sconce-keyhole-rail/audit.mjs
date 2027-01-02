// Moves the wall screws off their marks, sets the buttons with the spacer, and
// hangs the rail on them inside a model of the light, at the defaults and at
// every corner of the limits the app allows.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson, root } from "../../scripts/slice/parts.mjs";

const id = "sconce-keyhole-rail";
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
    const spec = code.getSconceKeyholeRailSpec(params, model);
    const light = code.buildRail(scope, spec, g);
    const spacer = code.buildSpacer(scope, spec, g);
    const marker = code.buildMarker(scope, spec, g);
    const button = code.buildButton(scope, spec, g);
    for (const part of [light, spacer, marker, button]) expect(part.decompose().length === 1, "a part is in pieces");
    const size = light.boundingBox();
    expect(Math.abs(size.max[0] - size.min[0] - params.spacing - 2 * g.railEnd) < 1e-3, "rail has the wrong length");
    expect(size.max[0] - size.min[0] <= g.bedSize - 2 * g.bedMargin, "rail does not fit the bed");
    const ends = [-params.spacing / 2, params.spacing / 2];
    const on = (solid, x, dz = 0) => moved(solid, x, 0, spec.center + dz);

    // The spacer centers both markers and both buttons at the brackets' own spacing.
    for (const x of ends) {
      for (const part of [marker, button]) {
        expect(!hits(spacer, on(part, x)), "a cup of the spacer is too tight");
        expect(hits(spacer, on(part, x + 0.3)) && hits(spacer, on(part, x, 0.3)), "a cup of the spacer is too loose");
      }
      expect(!hits(on(marker, x), moved(keep(keep(Manifold.cylinder(60, 1.7, 1.7, 48)).rotate([-90, 0, 0])), x, -20, spec.center)), "marker hole is blocked");
    }

    // Wall screws that miss by the full allowance in any direction.
    const front = spec.neckLength + g.button.cap;
    const cone = (spec.headRadius - spec.shank / 2) / Math.tan((g.button.headDegrees * Math.PI) / 360);
    const rod = (r0, r1, y, length) => moved(keep(keep(Manifold.cylinder(length, r0, r1, 64)).rotate([-90, 0, 0])), 0, y, 0);
    const wallScrew = keep(Manifold.union([rod(spec.shank / 2, spec.headRadius, front - 0.15 - cone, cone), rod(spec.shank / 2, spec.shank / 2, -30, 32)]));
    const wallDriver = rod(4, 4, front, 60);
    expect(spec.wiggle >= 2, "less than 2 mm of room to miss");
    for (let i = 0; i < 12; i += 1) {
      const angle = (i * Math.PI) / 6;
      for (const miss of [0, spec.wiggle / 2, spec.wiggle]) {
        // Turn the button so that its slot points at the screw.
        const turned = keep(button.rotate([0, (-angle * 180) / Math.PI, 0]));
        const at = (solid, push = 0) => moved(solid, miss * Math.cos(angle), push, miss * Math.sin(angle));
        expect(!hits(turned, at(wallScrew)), "a button cannot reach a screw that missed");
        expect(overlap(turned, at(wallScrew, -0.6)) > 1, "wall screw head has no seat");
        expect(!hits(spacer, moved(at(wallDriver), ends[0], 0, spec.center)), "the spacer is in the way of a screwdriver");
      }
    }
    expect(front - cone - 0.15 >= 3, "too little plastic under a wall screw");

    // Hanging on the buttons. The ramp squeezes the last bit by `grip` and no more.
    const wall = keep(Manifold.union(ends.map((x) => on(button, x))));
    const loose = (y) => moved(wall, 0, y, 0);
    expect(!hits(light, loose(g.button.grip + 0.001)), "the rail collides with the buttons when hung");
    expect(overlap(light, wall) > 0.5, "the ramp does not pull the light to the wall");
    expect(hits(moved(light, 0, 0, -0.1), loose(0.2)), "the brackets do not rest on the buttons");
    expect(hits(moved(light, 0, 0.6, 0), wall), "the light can pull straight off the wall");
    for (const side of [-1, 1]) {
      expect(!hits(moved(light, side * 0.15, 0, 0.1), loose(0.2)), "no side play");
      expect(hits(moved(light, side * 0.4, 0, 0), loose(0.2)), "the light can slide sideways");
    }
    // A button that ends up 0.7 mm out of place still does not bind.
    for (const dx of [-0.7, 0.7]) expect(!hits(moved(light, 0, 0, 0.2), keep(Manifold.union([on(button, ends[0]), on(button, ends[1] + dx)])).translate(0, 0.2, 0)), "the second bracket binds");
    // Starting up to 2 mm to one side, the flared slots still go over the necks.
    const necks = keep(Manifold.union(ends.map((x) => moved(rod(spec.neck, spec.neck, 0, spec.neckLength - 0.01), x, 0, spec.center))));
    for (const dx of [-2, 2]) expect(!hits(moved(light, dx, 0, spec.neck + Math.SQRT1_2), necks), "no lead-in");

    // Lifting on, with the board above and whatever closes the opening below.
    const board = box(-400, 0, 0, 400, 80, params.topThickness);
    const below = box(-400, 0, -params.gapHeight - 20, 400, 80, -params.gapHeight);
    for (let i = 0; i <= 12; i += 1) {
      const z = (spec.lift * i) / 12;
      for (const part of [light, board, below]) expect(!hits(moved(part, 0, 0, z), loose(g.button.grip + 0.001)), "something catches while the light is lowered");
    }
    for (const y of [0, 1, 3, 6, 9, 20]) for (const part of [light, board, below]) expect(!hits(moved(part, 0, y, spec.lift), wall), "something catches on the way in");

    // Screws up into the light, at 45° from the open back.
    const slanted = (r0, r1, from, length, x) => moved(keep(keep(Manifold.cylinder(length, r0, r1, 64)).rotate([-45, 0, 0])),
      x, spec.seat[0] + from * Math.SQRT1_2, spec.seat[1] + from * Math.SQRT1_2);
    const { shaft, head, headDegrees } = g.lightScrew;
    const rim = head / 2 - 0.15;
    const lightCone = (rim - shaft / 2) / Math.tan((headDegrees * Math.PI) / 360);
    expect(Boolean(spec.lightScrew) && spec.lightScrew - spec.inPlastic >= 9, "light screws bite less than 9 mm");
    for (const x of spec.lightScrews) {
      const screw = (from) => keep(Manifold.union([
        slanted(rim, shaft / 2, from, lightCone, x),
        slanted(shaft / 2, shaft / 2, from + 0.5, spec.lightScrew - 0.5, x),
      ]));
      expect(!hits(light, screw(0.1)), "light screw does not sit in its pocket");
      expect(overlap(light, screw(0.8)) > 1, "light screw head has no seat");
      expect(screw(0.1).boundingBox().max[2] <= params.topThickness - 1.9, "light screw comes too close to the top");
      const driver = slanted(3.6, 3.6, -120, 119.9, x);
      expect(!hits(light, driver), "a bracket is in the way of a screwdriver");
      // While it passes under the light's back edge, it stays in the opening.
      const inside = keep(driver.intersect(box(-400, 0, -200, 400, 80, 200))).boundingBox();
      expect(inside.min[2] >= -params.gapHeight, "a screwdriver does not fit through the opening");
    }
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
await report("buttons reach screws that missed, the spacer sets them, and the light drops on and pulls tight", [defaults]);
const keys = model.parameters.filter(({ key }) => key !== "view");
const corners = Array.from({ length: 2 ** keys.length }, (_, mask) =>
  settled({ ...defaults, ...Object.fromEntries(keys.map(({ key, limits }, i) => [key, mask & (1 << i) ? limits.max : limits.min])) }));
await report(`the same holds at every corner of the limits (${corners.length} setups)`, corners);
if (failed) process.exit(1);
