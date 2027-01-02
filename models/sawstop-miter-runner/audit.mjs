// Slides the runner through a solid model of the saw's slot and drives the
// adjusting screws into it, at the defaults and at every limit.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/sawstop-miter-runner/model.json"),
);
const model = readJson(configPath);
const defaults = defaultParams(model);
const g = model.geometry;
const code = await loadModelCode();
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;
const tan = (degrees) => Math.tan((degrees * Math.PI) / 180);

for (const { key, stl } of await buildParts(model, defaults)) {
  const { fileName } = model.parts.find((part) => part.key === key);
  check(Buffer.compare(stl, fs.readFileSync(path.join(path.dirname(configPath), fileName))) === 0, `${key} STL is up to date`);
}

function inspect(params, coupon) {
  const problems = [];
  const expect = (ok, message) => { if (!ok) problems.push(message); };
  code.withCsg(({ Manifold }, scope) => {
    const keep = (solid) => scope.track(solid);
    const spec = code.getSawStopMiterRunnerSpec(params, model);
    const layout = coupon ? code.getCouponLayout(g) : spec;
    const runner = code.buildRunner(scope, spec, g, layout);
    const overlap = (a, b) => keep(a.intersect(b)).volume();
    const box = (x0, y0, z0, x1, y1, z1) => keep(keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate(x0, y0, z0));
    const cylinder = (x, z0, r0, z1, r1) => keep(keep(Manifold.cylinder(z1 - z0, r0, r1, 96)).translate(x, 0, z0));
    const moved = (solid, y, z) => keep(solid.translate(0, y, z));

    expect(runner.decompose().length === 1, "runner is in pieces");
    const { min, max } = runner.boundingBox();
    expect(near(max[0] - min[0], layout.length) && near(max[1] - min[1], spec.footWidth) && near(min[2], 0) && near(max[2], spec.height), "outside size is wrong");

    // The saw: table top at the slot's depth, slot floor at -floorGap.
    const floor = -g.floorGap;
    const top = floor + params.slotDepth;
    const [L, w, t] = [200, params.slotWidth / 2, params.tSlotWidth / 2];
    const table = keep(box(-L, -40, floor - 5, L, 40, top).subtract(keep(Manifold.union([
      box(-L - 1, -w, floor, L + 1, w, top + 1),
      box(-L - 1, -t, floor, L + 1, t, floor + params.undercutHeight),
    ]))));
    expect(overlap(table, runner) < 1e-3, "runner does not go into the slot");
    const play = spec.clearance / 2;
    for (const side of [-1, 1]) {
      expect(overlap(table, moved(runner, side * (play - 0.01), 0)) < 1e-3, "something touches before the bar does");
      expect(overlap(table, moved(runner, side * (play + 0.05), 0)) > 0.5, "the bar does not guide");
    }
    if (spec.foot) {
      expect(overlap(table, moved(runner, 0, g.lipGap - 0.01)) < 1e-3, "T foot rubs on the lips");
      expect(overlap(table, moved(runner, 0, g.lipGap + 0.05)) > 0.5, "T foot does not hold the sled down");
    }
    // The guiding edge is unbroken along its whole length.
    const edge = box(-layout.length / 2 + 3, -spec.width / 2, spec.footHeight + 0.6, layout.length / 2 - 3, -spec.width / 2 + 2, spec.height - 0.6);
    expect(overlap(runner, edge) > edge.volume() - 1e-3, "solid edge has a gap");

    const { spring, screw } = g;
    const slope = tan(screw.headDegrees / 2);
    const flatHead = (x, depth) => keep(Manifold.union([
      cylinder(x, depth, spec.headRadius, depth + (spec.headRadius - screw.shaft / 2) / slope, screw.shaft / 2),
      cylinder(x, depth, screw.shaft / 2, spec.height + 20, screw.shaft / 2),
    ]));
    for (const x of layout.adjusters) {
      const halfSlit = spring.halfLength;
      const inner = spec.width / 2 - spring.thickness;
      // Cut the spring free at both ends to move it like a rigid pad.
      const pad = keep(runner.intersect(box(x - spring.bossHalf - 0.5, spring.bossReach - 1e-4, 0, x + spring.bossHalf + 0.5, spec.width / 2, spec.height)));
      const body = keep(runner.subtract(box(x - halfSlit, spring.bossReach - 1e-4, -1, x + halfSlit, spec.width / 2 + 0.01, spec.height + 1)));
      const spring0 = keep(pad.decompose().sort((a, b) => b.volume() - a.volume())[0]);
      expect(overlap(spring0, box(x - 1, inner, 1, x + 1, spec.width / 2, spec.height - 1)) > 1, "no boss on the spring");
      const touching = (depth, out) => overlap(flatHead(x, depth), moved(spring0, out, 0));
      expect(touching(spring.contactDepth - 0.05, 0) < 1e-3, "screw pushes the spring before it should");
      for (const turn of [0.25, 0.5, 1]) {
        const depth = spring.contactDepth + turn * (spring.stopDepth - spring.contactDepth);
        const out = (depth - spring.contactDepth) * tan(spring.rampDegrees);
        expect(touching(depth, out + 0.02) < 1e-3 && touching(depth, out - 0.03) > 0, `spring does not move ${out.toFixed(2)} mm`);
      }
      expect(overlap(flatHead(x, spring.stopDepth - 0.05), body) < 1e-3, "adjusting screw hits the bar too early");
      expect(overlap(flatHead(x, spring.stopDepth + 0.1), body) > 0.5, "adjusting screw has no stop");
      // Nothing holds the spring between its two ends.
      const lane = box(x - halfSlit, inner - spring.slit + 0.01, -1, x - spring.bossHalf - 0.01, inner - 0.01, spec.height + 1);
      expect(overlap(runner, lane) < 1e-3, "slit is blocked");
    }
    expect(spec.reach >= spec.clearance + 0.1, "springs cannot reach the slot");
    expect(spec.strain <= 0.015, `spring bends ${(spec.strain * 100).toFixed(1)}%`);
    for (const x of layout.mounts) {
      const fastener = spec.bolts
        ? keep(Manifold.union([cylinder(x, g.boltHeadRecess, spec.bolt.acrossFlats / 2, g.boltHeadRecess + spec.bolt.height, spec.bolt.acrossFlats / 2), cylinder(x, 1, 3.175, spec.height + 20, 3.175)]))
        : flatHead(x, screw.headRecess);
      expect(overlap(runner, fastener) < 1e-3, "mounting hole is too small");
      expect(overlap(runner, moved(fastener, 0, 0.6)) > 1, "mounting head has no seat");
    }
    expect(spec.seat >= 3, `only ${spec.seat.toFixed(1)} mm under a mounting head`);

    // Flat or nearly flat undersides above the bed are bridges around bolt pockets only.
    const mesh = runner.getMesh();
    const p = (i) => Array.from(mesh.vertProperties.slice(i * mesh.numProp, i * mesh.numProp + 3));
    let overhang = 0;
    for (let i = 0; i < mesh.triVerts.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => p(mesh.triVerts[i + k]));
      const [u, v] = [b.map((n, k) => n - a[k]), c.map((n, k) => n - a[k])];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const size = Math.hypot(...n);
      const z = (a[2] + b[2] + c[2]) / 3;
      const pocketRoof = spec.bolts && z >= spec.boltDepth - 0.02 && z <= spec.boltDepth + 2 * g.layerHeight + 0.01;
      if (z > 0.01 && !pocketRoof && n[2] / size < -Math.sin((50 * Math.PI) / 180)) overhang += size / 2;
    }
    expect(overhang < 0.05, `${overhang.toFixed(1)} mm² needs supports`);
  });
  return problems;
}

const report = (label, cases) => {
  const problems = [...new Set(cases.flatMap(([params, coupon]) => inspect(params, coupon)))];
  check(problems.length === 0, `${label}${problems.length ? `: ${problems.join("; ")}` : ""}`);
};
report("the default runner fits the slot, hooks under its lips, and every spring, stop and seat works", [[defaults, false]]);
report("the fit coupon does too", [[defaults, true]]);
const cases = [];
for (const { key, limits } of model.parameters) {
  for (const value of [limits.min, limits.max]) {
    const params = { ...defaults, [key]: value };
    for (const fastener of [0, 1]) cases.push([key === "fastener" ? params : { ...params, fastener }, false]);
  }
}
report(`the same holds at every limit (${cases.length} setups)`, cases);

// Each test piece must go into a slot of its labelled size and no smaller.
const boxOf = (geometry) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox;
};
const sizes = code.createSawStopMiterRunnerTestGeometries(defaults, model).map(({ key, geometry }) => {
  const [kind, label] = key.split("-");
  const { min, max } = boxOf(geometry);
  const position = geometry.getAttribute("position");
  let footTop = 0;
  for (let i = 0; i < position.count; i += 1) {
    if (position.getY(i) < -12) footTop = Math.max(footTop, position.getZ(i));
  }
  const width = max.y - min.y;
  const ok = near(max.z, defaults.slotDepth - g.floorGap) && near(min.z, 0) && (
    kind === "width" ? near(width, Number(label))
      : kind === "foot" ? near(footTop, Number(label)) && near(width, defaults.tSlotWidth - g.footPlay)
        : near(width, defaults.slotWidth - defaults.runningClearance));
  return [key, ok];
});
const wrong = sizes.filter(([, ok]) => !ok).map(([key]) => key);
check(wrong.length === 0, `all ${sizes.length} test pieces match their labels${wrong.length ? `: ${wrong.join(", ")}` : ""}`);

if (failed) process.exit(1);
