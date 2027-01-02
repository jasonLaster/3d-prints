// Puts every spacer stack together as solids and checks it the way a person
// would: does it seat, is it the right height, does the bolt pass, is there
// play where there should be and nowhere else.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/router-sled-riser-leg/model.json"),
);
const model = readJson(configPath);
const dir = path.dirname(configPath);
const defaults = defaultParams(model);
const g = model.geometry;
const IN = 25.4;
const code = await loadModelCode();
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;
const NEAR = 0.02;
const limit = (key) => model.parameters.find((entry) => entry.key === key).limits;

for (const { key, stl } of await buildParts(model, defaults)) {
  const { fileName } = model.parts.find((part) => part.key === key);
  check(Buffer.compare(stl, fs.readFileSync(path.join(dir, fileName))) === 0, `${key} STL is up to date`);
}

// Every board in 1/16 in steps gets its gap from a stack that exists.
const rises = new Map();
let worst = Infinity;
let stacksOk = true;
for (let sixteenths = 8; sixteenths <= 48; sixteenths += 1) {
  const params = { ...defaults, boardThickness: (sixteenths / 16) * IN };
  const spec = code.getRouterSledRiserLegSpec(params, model);
  worst = Math.min(worst, spec.actualGap);
  const sum = spec.stack.reduce((total, height) => total + height, 0);
  stacksOk &&= near(sum, spec.rise) && new Set(spec.stack).size === spec.stack.length && spec.boltLength > 0;
  rises.set(Math.round(spec.rise * 100), params);
}
check(worst >= defaults.boardGap - 1e-6, `boards from 1/2 to 3 in clear the rails by at least ${worst.toFixed(2)} mm`);
check(stacksOk, "each of those stacks uses a spacer at most once and has a bolt long enough");
check(rises.size === 11, `${rises.size} heights, 0 to 2 1/2 in of spacers`);

const overlap = (a, b) => a.intersect(b).volume();

function assemble(params) {
  const problems = [];
  code.withCsg(({ Manifold }, scope) => {
    const keep = (solid) => scope.track(solid);
    const spec = code.getRouterSledRiserLegSpec(params, model);
    const expect = (ok, message) => { if (!ok) problems.push(message); };
    const moved = (solid, x, y, z) => keep(solid.translate(x, y, z));
    const x = -spec.railSpacing / 2;
    const pieces = [{ name: "shoe", solid: moved(code.buildFootPiece(scope, spec, g), x, 0, 0) }];
    let z = g.shoeHeight;
    for (const height of spec.stack) {
      pieces.push({ name: `${height} spacer`, solid: moved(code.buildFootPiece(scope, spec, g, height), x, 0, z) });
      z += height;
    }
    const legSolid = code.buildRiserLeg(scope, spec, g);
    const leg = moved(legSolid, 0, 0, z);
    pieces.push({ name: "leg", solid: leg });
    for (const { name, solid } of pieces) expect(solid.status() === "NoError" || solid.status() === 0, `${name} is not a valid solid`);
    for (const { name, solid } of pieces) expect(solid.decompose().length === 1, `${name} is in pieces`);

    // Nothing sticks out below a piece, and its underside stands flat.
    const pose = [g.shoeHeight, ...spec.stack].map((_, i, all) => all.slice(0, i).reduce((a, b) => a + b, 0)).concat(z);
    for (const [i, { name, solid }] of pieces.entries()) {
      expect(near(solid.boundingBox().min[2], pose[i]), `${name} has something below its underside`);
      const { min, max } = solid.boundingBox();
      const slab = moved(keep(Manifold.cube([max[0] - min[0], max[1] - min[1], NEAR])), min[0], min[1], pose[i]);
      expect(overlap(solid, slab) / NEAR > 1500, `${name} has too little underside to stand on`);
    }

    for (let i = 1; i < pieces.length; i += 1) {
      const [below, above] = [pieces[i - 1], pieces[i]];
      const joint = `${above.name} on ${below.name}`;
      // Seated: touching faces share no volume, and pushing down collides over a broad face.
      expect(overlap(below.solid, above.solid) < 0.5, `${joint} overlaps`);
      expect(overlap(below.solid, moved(above.solid, 0, 0, -NEAR)) / NEAR > 800, `${joint} has too little contact`);
      // The key stops a slide after half the play, in both directions.
      const play = spec.keyGap / 2;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        expect(overlap(below.solid, moved(above.solid, dx * (play - NEAR), dy * (play - NEAR), 0.01)) < 0.5, `${joint} binds`);
        expect(overlap(below.solid, moved(above.solid, dx * (play + 0.1), dy * (play + 0.1), 0.01)) > 1, `${joint} can slide`);
      }
    }

    // An 8 mm bolt and its head pass through the whole stack.
    const bolt = moved(keep(Manifold.cylinder(300, 4, 4, 64)), x + g.boltX, 0, spec.headDepth);
    const head = moved(keep(Manifold.cylinder(spec.bolt.height, spec.bolt.acrossFlats / 2, spec.bolt.acrossFlats / 2, 64)), x + g.boltX, 0, g.boltHeadRecess);
    for (const { name, solid } of pieces) expect(overlap(solid, bolt) < 1e-3 && overlap(solid, head) < 1e-3, `bolt hits the ${name}`);
    // The slits that stiffen the clamp stay inside: solid plastic above and below each.
    const band = (z0) => {
      const [outer, inner] = [spec.bolt.shaft / 2 + 4, spec.bolt.shaft / 2 + 1];
      const ring = keep(keep(Manifold.cylinder(0.1, outer, outer, 64)).subtract(keep(Manifold.cylinder(0.1, inner, inner, 64))));
      return moved(ring, x + g.boltX, 0, z0);
    };
    for (const [i, { name, solid }] of pieces.entries()) {
      if (name === "leg") continue;
      const height = i ? spec.stack[i - 1] : g.shoeHeight;
      const face = pose[i] + height;
      const full = band(0).volume();
      expect(overlap(solid, band(face - 0.7)) > full * 0.99, `${name} has an open slit on top`);
      expect(overlap(solid, band(face - g.clampSlit.cover - 0.3)) < full * 0.95, `${name} has no slit around the bolt`);
      if (i) expect(overlap(solid, band(pose[i] + 0.3)) > full * 0.99, `${name} has an open slit underneath`);
    }
    // Room for a wrench socket around the nut, and flat plastic under the washer.
    const top = z + g.barHeight;
    const socket = moved(keep(Manifold.cylinder(40, 11, 11, 64)), x + g.boltX, 0, top + 0.01);
    expect(overlap(leg, socket) < 1e-3, "no room for a 22 mm socket on the nut");
    const washer = moved(keep(Manifold.cylinder(1, g.washerDiameter / 2, g.washerDiameter / 2, 64)), x + g.boltX, 0, top - 1);
    const hole = (Math.PI * (spec.bolt.shaft / 2) ** 2);
    expect(overlap(leg, washer) > Math.PI * (g.washerDiameter / 2) ** 2 - hole * 1.2, "washer is not fully supported");

    // A nominal rail slides in, its underside at the promised height.
    const { rail } = g;
    for (const side of [-1, 1]) {
      const rx = (side * spec.railSpacing) / 2;
      const box = (width, height, bottom) => moved(keep(Manifold.cube([width, 200, height], true)), rx, 0, bottom + height / 2);
      const shaft = moved(keep(keep(Manifold.cylinder(200, rail.shaft / 2, rail.shaft / 2, 96, true)).rotate(90, 0, 0)), rx, 0, spec.railHeight + rail.shaftCenter);
      const solid = keep(Manifold.union([box(rail.baseWidth, rail.baseThickness, spec.railHeight), box(rail.neckWidth, rail.shaftCenter, spec.railHeight), shaft]));
      expect(overlap(leg, solid) < 1e-3, "rail does not fit its slot");
      expect(overlap(leg, moved(solid, 0, 0, -spec.fit.planar - 0.05)) > 1, "rail sits lower than it should");
      expect(overlap(leg, moved(solid, 0, 0, spec.fit.radial + spec.fit.planar + 0.2)) > 1, "rail can lift out");
    }
    expect(near(spec.railHeight, g.lowestRail + spec.stack.reduce((a, b) => a + b, 0)), "rail height is not base plus spacers");

    // Print faces: a broad flat side on the bed.
    const print = keep(keep(legSolid.rotate(90, 0, 0)).translate(0, 0, spec.legThickness / 2));
    expect(near(print.boundingBox().min[2], 0), "leg does not rest on the bed");
    expect(spec.legFitsBed || spec.railSpacing > defaults.railSpacing + 20, "leg does not fit the bed");
  });
  return problems;
}

const report = (label, cases) => {
  const problems = [...new Set(cases.flatMap(assemble))];
  check(problems.length === 0, `${label}${problems.length ? `: ${problems.join("; ")}` : ""}`);
};
report("all 11 stacks seat flat, lock in place, and take the bolt and both rails", [...rises.values()]);
const cases = [];
for (const key of ["railSpacing", "legThickness", "footWidth", "keyClearance"]) {
  for (const value of [limit(key).min, limit(key).max]) {
    const params = { ...defaults, [key]: value };
    // A wide leg needs the foot width the limits ask for.
    if (key === "legThickness") params.footWidth = Math.max(params.footWidth, value);
    if (key === "footWidth") params.legThickness = Math.min(params.legThickness, value);
    cases.push(params);
  }
}
for (const railFit of [0, 2]) cases.push({ ...defaults, railFit });
report("the same holds at every size and fit limit", cases);

if (failed) process.exit(1);
