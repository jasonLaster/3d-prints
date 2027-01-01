// Builds every joint at its defaults and limits, then puts real-size hardware
// and the matching half inside it to check that the gaps are what they claim.
import fs from "node:fs";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/joint-sampler/model.json"),
);
const model = readJson(configPath);
const defaults = defaultParams(model);
const code = await loadModelCode();
const { JOINT } = code;
const { wall, keyHandle, slotMargin, bedSize, bedMargin } = model.geometry;
const limit = (key) => model.parameters.find((entry) => entry.key === key).limits;
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
/** Distance tested on each side of a contact, in mm. */
const NEAR = 0.02;

/** Every combination of the lowest, default and highest value of some settings. */
function variations(joint, keys) {
  return keys.reduce(
    (sets, key) => sets.flatMap((set) =>
      [...new Set([limit(key).min, defaults[key], limit(key).max])].map((value) => ({ ...set, [key]: value }))),
    [{ ...defaults, joint }],
  );
}

function audit(label, cases, fits) {
  const problems = [];
  for (const params of cases) {
    code.withCsg(({ Manifold }, scope) => {
      const keep = (solid) => scope.track(solid);
      const spec = code.getJointSamplerSpec(params, model);
      const pieces = code.buildJointPieces(scope, spec, model);
      const fail = (message) => problems.push(`${message} at ${JSON.stringify(params)}`);
      const overlap = (a, b) => keep(a.intersect(b)).volume() > 1e-4;
      for (const piece of pieces) {
        if (piece.decompose().map(keep).length !== 1) fail("a piece is not one solid");
        if (Math.abs(piece.boundingBox().min[2]) > 1e-4) fail("a piece is off the plate");
        // Faces that lean out more than 45° need supports.
        const { numTri, triVerts, vertProperties: p, numProp } = piece.getMesh();
        for (let t = 0; t < numTri; t += 1) {
          const [a, b, c] = [0, 1, 2].map((i) => [0, 1, 2].map((k) => p[triVerts[t * 3 + i] * numProp + k]));
          const [e, f] = [b, c].map((point) => point.map((value, k) => value - a[k]));
          const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
          const area = Math.hypot(...n);
          if (area > 1e-3 && Math.max(a[2], b[2], c[2]) > 0.01 && n[2] / area < -0.72) {
            fail("a face needs supports");
            break;
          }
        }
      }
      const { min, max } = keep(Manifold.union(pieces)).boundingBox();
      const size = [spec.size.length, spec.size.width, spec.size.height];
      const wanted = params.stopped && spec.joint === JOINT.dovetail ? [size[0] - 0.3, ...size.slice(1)] : size;
      if (wanted.some((value, i) => Math.abs(max[i] - min[i] - value) > 0.001)) fail("the size is not what the app says");
      if (Math.max(...size) > bedSize - 2 * bedMargin) fail("it is too big for the bed");
      fits?.({ Manifold, keep, spec, pieces, overlap, fail });
    });
  }
  check(problems.length === 0, `${label} (${cases.length} sizes)${problems.length ? `: ${problems.length} problems, first: ${problems[0]}` : ""}`);
}

audit("dovetail: key slides in with exactly its clearance on each flank",
  variations(JOINT.dovetail, ["mouth", "dovetailDepth", "flankAngle", "length", "dovetailClearance", "stopped"]),
  ({ keep, spec, pieces: [block, key], overlap, fail }) => {
    const blockY = spec.size.width / 2 - spec.blockWidth / 2;
    const keyY = -spec.size.width / 2 + spec.keyWidth / 2;
    const inside = keep(keep(key.rotate([180, 0, 0])).translate([-keyHandle, blockY + keyY, spec.size.height + wall]));
    const moved = (y, z = 0) => keep(inside.translate([0, y, z]));
    const play = spec.clearance / Math.cos((spec.dovetail.flankDegrees * Math.PI) / 180);
    for (const side of [1, -1]) {
      if (overlap(block, moved(side * (play - NEAR), 0.001))) fail("the key is too tight");
      if (!overlap(block, moved(side * (play + NEAR), 0.001))) fail("the key is too loose");
    }
  });

/** A hex prism of the real part's size, lying along Y with a flat on each side. */
const hex = ({ Manifold, keep }, acrossFlats, height, turn = 0) =>
  keep(keep(Manifold.cylinder(height, acrossFlats / Math.sqrt(3), undefined, 6, true)).rotate([90, 0, 0]).rotate([0, 30 + turn, 0]));

const ids = (kind) => code.HARDWARE.filter((item) => item.kind === kind).map(({ id }) => id);
audit("T-slot: each bolt head slides and cannot turn",
  ids("bolt-head").flatMap((tSlotBolt) =>
    variations(JOINT.tSlot, ["tSlotLip", "stopped", "length"]).map((params) => ({ ...params, tSlotBolt }))),
  (test) => {
    const { spec, pieces: [block], keep, overlap, fail } = test;
    const { acrossFlats, height } = spec.bolt;
    const y = -spec.size.width / 2 + spec.slotSize.lip + spec.slotSize.height / 2;
    const at = (solid) => keep(solid.translate([0, y, spec.size.height - spec.length / 2]));
    if (overlap(block, at(hex(test, acrossFlats + spec.gap - NEAR, height, 0)))) fail("the head does not fit");
    if (!overlap(block, at(hex(test, acrossFlats + spec.gap + NEAR, height, 0)))) fail("the channel is too wide");
    if (!overlap(block, at(hex(test, acrossFlats, height, 30)))) fail("the head can turn");
  });

audit("bolt slot: each bolt moves exactly the travel",
  ids("nut").flatMap((nut) => variations(JOINT.boltSlot, ["slotTravel"]).map((params) => ({ ...params, nut }))),
  ({ Manifold, keep, spec, pieces: [plate], overlap, fail }) => {
    const shaft = (x) => keep(keep(Manifold.cylinder(50, spec.nut.shaft / 2 - NEAR, undefined, 64, true)).translate([x, 0, 0]));
    for (const side of [1, -1]) {
      if (overlap(plate, shaft((side * spec.travel) / 2))) fail("the bolt does not reach the end");
      if (!overlap(plate, shaft(side * (spec.travel / 2 + 0.1)))) fail("the slot is too long");
    }
    if (Math.abs((spec.size.width - spec.nut.shaft) / 2 - slotMargin) > 1e-6) fail("the margin is wrong");
  });

audit("side nut slot: each nut drops in, lines up with its bolt and cannot turn",
  ids("nut").map((nut) => ({ ...defaults, joint: JOINT.nutSlot, nut })),
  (test) => {
    const { Manifold, spec, pieces: [block], keep, overlap, fail } = test;
    const { acrossFlats, height, shaft } = spec.nut;
    const y = -spec.size.width / 2 + wall + spec.nutSize.thickness / 2;
    for (const up of [0, 3, 10]) {
      if (overlap(block, keep(hex(test, acrossFlats, height).translate([0, y, spec.nutAxis + up])))) fail("the nut does not drop in");
    }
    if (!overlap(block, keep(hex(test, acrossFlats, height, 30).translate([0, y, spec.nutAxis])))) fail("the nut can turn");
    const bolt = keep(keep(Manifold.cylinder(100, shaft / 2 - NEAR, undefined, 64, true)).rotate([90, 0, 0]));
    if (overlap(block, keep(bolt.translate([0, 0, spec.nutAxis])))) fail("the bolt does not pass");
  });

audit("gusset: one solid corner", variations(JOINT.gusset, ["gussetRun", "gussetRise", "gussetThickness"]));

const [{ stl }] = await buildParts(model, defaults);
check(stl.equals(fs.readFileSync(path.join(path.dirname(configPath), model.stl.fileName))),
  "committed STL matches the app's geometry");
process.exit(failed ? 1 : 0);
