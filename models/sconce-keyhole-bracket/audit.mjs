// Hangs the bracket on a solid model of its wall screw, at the defaults and at every limit the app allows.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson, root } from "../../scripts/slice/parts.mjs";

const id = "sconce-keyhole-bracket";
{
  const configPath = path.join(root, `public/models/${id}/model.json`);
  const model = readJson(configPath);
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
    check(Buffer.compare(stl, fs.readFileSync(path.join(path.dirname(configPath), fileName))) === 0, `${key} STL is up to date`);
  }

  function inspect(params) {
    const problems = [];
    const expect = (ok, message) => { if (!ok) problems.push(message); };
    code.withCsg(({ Manifold }, scope) => {
      const keep = (solid) => scope.track(solid);
      const spec = code.getSconceBracketSpec(params, model);
      const bracket = code.buildSconceBracket(scope, spec, g);
      const moved = (solid, x, y, z) => keep(solid.translate(x, y, z));
      const overlap = (a, b) => keep(a.intersect(b)).volume();
      const hits = (a, b) => overlap(a, b) > 0.02;
      const along = (axis, r0, r1, length) => keep(keep(Manifold.cylinder(length, r0, r1, 96)).rotate(axis === "x" ? [0, 90, 0] : [-90, 0, 0]));
      expect(bracket.decompose().length === 1, "bracket is in pieces");
      const { min, max } = bracket.boundingBox();
      expect([min[0], min[1], min[2], max[0] - spec.length, max[1] - spec.legDepth, max[2] - spec.height].every((n) => Math.abs(n) < 1e-3), "outside size is wrong");

      // Oak screws: the head drops in level, has plastic under it, and a driver reaches it.
      for (const [y, z] of spec.oakScrews) {
        const t = g.oakLegThickness;
        const cone = (g.oakScrew.head / 2 - 0.15 - g.oakScrew.shaft / 2) / Math.tan((41 * Math.PI) / 180);
        const screw = keep(Manifold.union([
          moved(along("x", g.oakScrew.shaft / 2, g.oakScrew.head / 2 - 0.15, cone), t - 0.1 - cone, y, z),
          moved(along("x", g.oakScrew.shaft / 2, g.oakScrew.shaft / 2, 20), t - 20, y, z),
        ]));
        expect(!hits(bracket, screw), "oak screw does not sit below the face");
        expect(overlap(bracket, moved(screw, -0.6, 0, 0)) > 1, "oak screw head has no seat");
        expect(t - cone - 0.1 >= 2, "too little plastic under an oak screw");
        expect(!hits(bracket, moved(along("x", 4, 4, 100), t + 0.01, y, z)), "a driver cannot reach an oak screw");
      }

      {
        // A pan head whose underside is `gap` off the wall, at height z from the opening.
        const screwAt = (z, gap, x = 0) => keep(Manifold.union([
          moved(along("y", spec.headRadius, spec.headRadius, 3), spec.screwX + x, gap, spec.height / 2 + z),
          moved(along("y", spec.shank / 2, spec.shank / 2, 40), spec.screwX + x, gap - 40, spec.height / 2 + z),
        ]));
        const side = spec.play / 2 - 0.02;
        for (const end of [1, -1]) {
          for (const back of [0, 2, 4, 8]) expect(!hits(moved(bracket, 0, back, 0), screwAt(0, spec.gauge)), "screw head does not go through the opening");
          const seated = keep(bracket.intersect(screwAt(end * spec.travel, spec.gauge)));
          // The last of the drop squeezes the plastic by `grip`, and no more than that.
          const squeeze = g.keyhole.grip;
          expect(seated.volume() > 1, "screw head does not pull on the bracket");
          for (let i = 0; i <= 20; i += 1) {
            for (const x of [-side, 0, side]) {
              expect(!hits(bracket, screwAt((end * (Math.abs(x) > 0 ? spec.drop : spec.travel - 0.02) * i) / 20, spec.gauge + squeeze + 0.001, x)), "screw catches on the way down");
            }
          }
          // Loose at first, so that it drops on easily, and tight only near the seat.
          expect(!hits(bracket, screwAt(end * 1, spec.gauge - 0.5)), "screw binds as soon as it enters");
          expect(hits(bracket, screwAt(end * (spec.travel + 0.1), 20)), "slot is too long");
          expect(hits(moved(bracket, 0, 1, 0), screwAt(end * (spec.travel - 0.02), spec.gauge + squeeze)), "light can pull off the screw");
        }
        const gauge = code.buildScrewGauge(scope, spec, g);
        const shaft = keep(Manifold.cylinder(40, spec.shank / 2, spec.shank / 2, 64));
        for (let y = 0; y <= 30; y += 2) expect(!hits(gauge, moved(shaft, 0, y, -10)), "gauge does not slip on the screw");
        expect(gauge.boundingBox().max[2] === spec.gauge || Math.abs(gauge.boundingBox().max[2] - spec.gauge) < 1e-4, "gauge thickness is wrong");
      }
    });
    return [...new Set(problems)];
  }

  async function overhangs(params) {
    const problems = [];
    for (const { key, stl } of await buildParts(model, params)) {
      let area = 0;
      let lowest = Infinity;
      const count = stl.readUInt32LE(80);
      const triangles = Array.from({ length: count }, (_, i) => Array.from({ length: 9 }, (_, k) => stl.readFloatLE(84 + i * 50 + 12 + k * 4)));
      for (const t of triangles) lowest = Math.min(lowest, t[2], t[5], t[8]);
      for (const t of triangles) {
        const [u, v] = [[0, 1, 2].map((k) => t[3 + k] - t[k]), [0, 1, 2].map((k) => t[6 + k] - t[k])];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const size = Math.hypot(...n);
        if ((t[2] + t[5] + t[8]) / 3 > lowest + 0.01 && n[2] / size < -Math.sin((50 * Math.PI) / 180)) area += size / 2;
      }
      if (Math.abs(lowest) > 1e-3) problems.push(`${key} is not on the bed`);
      // Roofs of small round holes bridge. Anything bigger would need supports.
      if (area > 75) problems.push(`${key} has ${area.toFixed(0)} mm² of steep overhang`);
    }
    return problems;
  }

  const report = async (label, cases) => {
    const problems = new Set();
    for (const params of cases) for (const p of [...inspect(params), ...(await overhangs(params))]) problems.add(p);
    check(problems.size === 0, `${label}${problems.size ? `: ${[...problems].join("; ")}` : ""}`);
  };
  await report("the bracket goes over its screw, drops both ways up, and pulls tight at the seat", [defaults]);

  const cases = [];
  const settled = (params) => {
    const next = { ...params };
    for (let pass = 0; pass < 3; pass += 1) {
      for (const { key } of model.parameters) {
        const { min, max } = code.getParameterLimits(model, next, key);
        next[key] = Math.min(max, Math.max(min, next[key]));
      }
    }
    return next;
  };
  const sizes = ["height", "legDepth", "wallScrewHead", "wallScrewShank", "sidePlay"].map((key) => model.parameters.find((p) => p.key === key));
  for (let mask = 0; mask < 2 ** sizes.length; mask += 1) {
    cases.push(settled({ ...defaults, ...Object.fromEntries(sizes.map(({ key, limits }, i) => [key, mask & (1 << i) ? limits.max : limits.min])) }));
  }
  await report(`the same holds at every corner of the limits (${cases.length} setups)`, cases);
  if (failed) process.exit(1);
}
