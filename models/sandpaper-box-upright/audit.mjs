// Tests the upright-printed box as solids: fit, movement, overhangs in print
// position and the saved STLs. Uses real boolean overlaps, not the numbers the
// geometry code reports.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import Module from "manifold-3d-v4";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

// The setups are independent, so four processes share them.
const SHARDS = 4;
const shard = process.env.AUDIT_SHARD === undefined ? null : Number(process.env.AUDIT_SHARD);
if (shard === null) {
  const codes = await Promise.all(Array.from({ length: SHARDS }, (_, i) => new Promise((resolve) => {
    const child = spawn(process.execPath, process.argv.slice(1), { env: { ...process.env, AUDIT_SHARD: String(i) }, stdio: ["ignore", "pipe", "inherit"] });
    let text = "";
    child.stdout.on("data", (chunk) => { text += chunk; });
    child.on("close", (code) => { process.stdout.write(text); resolve(code); });
  })));
  process.exit(codes.every((code) => code === 0) ? 0 : 1);
}

const publicModels = path.join(import.meta.dirname, "../../public/models");
const configPath = path.resolve(process.argv[2] ?? path.join(publicModels, "sandpaper-box-upright/model.json"));
const model = readJson(configPath);
const lying = readJson(path.join(publicModels, "sandpaper-box/model.json"));
const defaults = defaultParams(model);
const code = await loadModelCode();
const { CrossSection, Manifold, Mesh } = await Module().then((module) => (module.setup(), module));
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};

function solid(geometry) {
  const { array } = geometry.getAttribute("position");
  // Join identical corners only. Mesh.merge() also joins corners that are merely close.
  const corners = new Map();
  const vertProperties = [];
  const triVerts = new Uint32Array(array.length / 3);
  for (let i = 0; i < triVerts.length; i += 1) {
    const point = array.slice(3 * i, 3 * i + 3);
    const key = point.join();
    if (!corners.has(key)) {
      corners.set(key, corners.size);
      vertProperties.push(...point);
    }
    triVerts[i] = corners.get(key);
  }
  return new Manifold(new Mesh({ numProp: 3, vertProperties: new Float32Array(vertProperties), triVerts }));
}
const overlap = (a, b) => a.intersect(b).volume();
const size = ({ min, max }) => max.map((value, i) => value - min[i]);
const dims = (part, digits = 0) => size(part.boundingBox()).map((v) => v.toFixed(digits)).join(" × ");
const disc = (spec, x, thickness = 1, z = 0) =>
  Manifold.cylinder(thickness, spec.discRadius, spec.discRadius, 128, true)
    .rotate(0, 90, 0)
    .translate(x, 0, spec.rim - spec.ribRadius + spec.discRadius + z);
/** Downward-facing area that is off the plate and flatter than 45°. */
function overhang(geometry) {
  const { array } = geometry.getAttribute("position");
  let area = 0;
  for (let i = 0; i < array.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = array.subarray(i, i + 9);
    const n = [(by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)];
    const length = Math.hypot(...n);
    if (length > 1e-9 && n[2] / length < -Math.SQRT1_2 - 0.01 && Math.max(az, bz, cz) > 0.01) area += length / 2;
  }
  return area;
}
/** How far the center of mass is inside the footprint's box, so a tall part does not tip. */
function standing(geometry) {
  const { array } = geometry.getAttribute("position");
  const moment = [0, 0];
  const foot = [[Infinity, -Infinity], [Infinity, -Infinity]];
  let volume = 0;
  for (let i = 0; i < array.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((j) => array.subarray(i + j, i + j + 3));
    const v = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    volume += v;
    for (const axis of [0, 1]) moment[axis] += (v * (a[axis] + b[axis] + c[axis])) / 4;
    for (const p of [a, b, c]) if (p[2] < 0.01) for (const axis of [0, 1]) {
      foot[axis] = [Math.min(foot[axis][0], p[axis]), Math.max(foot[axis][1], p[axis])];
    }
  }
  return Math.min(...[0, 1].map((axis) => Math.min(moment[axis] / volume - foot[axis][0], foot[axis][1] - moment[axis] / volume)));
}
const flatOnPlate = (part) => part.status() === "NoError" && part.decompose().length === 1 && Math.abs(part.boundingBox().min[2]) < 1e-4;

const SETUPS = {
  default: {},
  mesh: { mesh: 1 },
  "fine mesh, thin walls": { mesh: 1, meshCell: 16, meshWeb: 2, wallThickness: 0.8 },
  "coarse mesh, thick walls": { mesh: 1, meshCell: 60, meshWeb: 8, wallThickness: 2.4 },
  "shortest, 5 in discs": { discDiameter: 127, length: 120, dividerCount: 2 },
  "tightest slots": { slotPitch: 7, dividerThickness: 1.6, slotClearance: 0.2, ribDepth: 2 },
  "closest default slots": { slotPitch: 8.5 },
  "widest slots": { slotPitch: 30, dividerThickness: 4, slotClearance: 1.2, ribDepth: 5 },
  largest: { discDiameter: 165, discGap: 12, length: 248, ribDepth: 5, wallThickness: 2.4, dividerThickness: 4, slotClearance: 1.2, slotPitch: 20, dividerRise: 90 },
  "solid dividers": { dividerOpenings: 0 },
  "six full-height dividers": { dividerCount: 6, dividerRise: 80 },
  "no hinge": { hingeMounts: 0 },
  "no latch": { magnetLatch: 0 },
  "smallest magnets": { magnetDiameter: 5, magnetThickness: 1 },
  "largest magnets, small discs": { discDiameter: 100, dividerRise: 30, magnetDiameter: 12, magnetThickness: 5 },
};
for (const [name, change] of Object.entries(SETUPS).filter((_, i) => i % SHARDS === shard)) {
  const params = { ...defaults, ...change };
  const outside = model.parameters.filter(({ key }) => {
    const { min, max } = code.getParameterLimits(model, params, key);
    return !key.startsWith("dividerSlot") && (params[key] < min - 1e-9 || params[key] > max + 1e-9);
  });
  if (outside.length) throw Error(`${name}: outside the limits: ${outside.map(({ key }) => key)}`);
  const tag = (text) => `${name}: ${text}`;
  const spec = code.getSandpaperBoxUprightSpec(params, model);
  const parts = Object.fromEntries(code.createSandpaperBoxUprightPartGeometries(params, model).map((part) => [part.key, part]));
  const printed = Object.fromEntries(Object.entries(parts).map(([key, part]) => [key, solid(part.geometry)]));

  // In print position.
  check(Object.values(printed).every(flatOnPlate), tag("every part is one closed solid on the plate"));
  const worst = Object.values(printed).map((part) => size(part.boundingBox()));
  check(worst.every((box) => Math.max(...box) <= 248.01), tag(`base stands ${dims(printed.base)} mm, lid ${dims(printed.lid)} mm`));
  const flat = Object.entries(parts).filter(([key]) => key !== "hinge-pin").map(([key, { geometry }]) => [key, overhang(geometry)]);
  check(flat.every(([, area]) => area < 1), tag(`nothing overhangs past 45° in print ${flat.filter(([, area]) => area >= 1).map(([key, area]) => `${key} ${area.toFixed(2)} mm²`)}`));
  check(standing(parts.base.geometry) > 20 && standing(parts.lid.geometry) > 20, tag("both halves stand at least 20 mm inside their footprint"));

  // Lying on the bench.
  const base = solid(code.createSandpaperBoxUprightGeometry(params, model));
  const turned = printed.base.translate(0, 0, spec.minX).rotate(0, 90, 0);
  check(turned.subtract(base).volume() + base.subtract(turned).volume() < 1, tag("the printed base is the base on the bench, turned"));
  const placed = code.createSandpaperBoxUprightPlacedParts(params, model);
  const closed = solid(placed.lid);
  // Turned over about its long side, not mirrored: a real part can do that.
  const over = printed.lid.translate(0, 0, spec.minX).rotate(0, 90, 0);
  const moved = over.translate(...[0, 1, 2].map((i) => closed.boundingBox().min[i] - over.boundingBox().min[i]));
  check(moved.subtract(closed).volume() + closed.subtract(moved).volume() < 1, tag("the printed lid is the closed lid, turned"));
  const [dividers, pins, magnets] = [placed.dividers, placed.pins, placed.magnets].map((list) => list.map(solid));
  const plate = solid(placed.endPlate);

  const first = dividers[0].translate(-spec.dividerXs[0], 0, 0);
  const play = (spec.slotWidth - spec.dividerThickness) / 2;
  let clash = 0;
  let loose = 0;
  for (let slot = 1; slot <= spec.slotCount; slot += 1) {
    const at = (shift) => overlap(base, first.translate(spec.slotX(slot) + shift, 0, 0));
    clash += at(0) + at(play - 0.02) + at(0.02 - play);
    if (at(play + 0.1) < 0.01 || at(-play - 0.1) < 0.01) loose += 1;
  }
  for (let lift = 2; lift <= spec.rim + 4; lift += 4) clash += overlap(base, first.translate(spec.dividerXs[0], 0, lift));
  check(clash < 1e-3 && loose === 0, tag(`a divider fits all ${spec.slotCount} slots with ${(2 * play).toFixed(1)} mm of play and lifts straight out`));
  check(overlap(base, first.translate(spec.dividerXs[0], 0, -0.7)) > 0.01, tag("a divider rests on its ears"));
  check(overlap(base, first.translate(spec.dividerXs[0] + spec.pitch / 2, 0, 0)) > 1, tag("a divider cannot drop between slots"));
  let sunk = 0;
  for (let slot = 1; slot <= spec.slotCount; slot += 1) sunk += overlap(base, disc(spec, spec.slotX(slot), 0.8, -0.5)) > 0.3 ? 0 : 1;
  for (let x = -spec.innerHalf + 1; x < spec.innerHalf; x += 3.1) sunk += overlap(base, disc(spec, x, 0.8, -0.5)) > 0.3 ? 0 : 1;
  check(sunk === 0, tag("a single disc rests on the floor anywhere, also over a window or slot"));

  let plateClash = overlap(base, plate) + overlap(closed, plate);
  for (let lift = 2; lift <= spec.rim + 4; lift += 4) plateClash += overlap(base, plate.translate(0, 0, lift));
  check(plateClash < 1e-3, tag("the end plate drops straight in and clears the closed lid"));
  check([-1, 1].every((side) => overlap(base, plate.translate(side, 0, 0)) > 1) && overlap(base, plate.translate(0, 0, -1.1)) > 0.01 && overlap(closed, plate.translate(0, 0, 3)) > 1,
    tag("the end plate is held both ways, and the closed lid keeps it down"));

  const contents = Manifold.union([plate, ...dividers, ...spec.compartments.map(({ start, width }) => disc(spec, start + width / 2, width - 0.1, 0.02))]);
  check(overlap(base, contents) < 0.5, tag("full sections of discs fit"));
  check(overlap(closed, base) + overlap(closed, contents) < 1e-3, tag("the closed lid clears the base, end plate, dividers and discs"));
  const swing = (part, angle) => part.translate(0, -spec.hingeY, -spec.hingeZ).rotate(-angle, 0, 0).translate(0, spec.hingeY, spec.hingeZ);
  if (spec.hinged) {
    check(parts["hinge-pin"].quantity === 2 && pins.length === 2, tag("two hinge pins"));
    const allPins = Manifold.union(pins);
    let lidClash = 0;
    let pinClash = overlap(allPins, base) + overlap(allPins, closed) + overlap(allPins, contents);
    const steps = name === "default" ? 5 : 20;
    for (let angle = steps; angle <= 180; angle += steps) {
      const at = swing(closed, angle);
      lidClash += overlap(at, base) + overlap(at, contents);
      pinClash += overlap(allPins, at);
    }
    const low = swing(closed, 180).boundingBox().min[2];
    check(lidClash < 1e-3 && low >= -0.01 && low < 1, tag("the lid swings 180° and lies on the bench"));
    check(pinClash < 1e-3, tag("both snap pins clear the base and lid through the whole swing"));
    check(pins.every((pin) => [-1, 1].every((shift) => overlap(pin.translate(shift, 0, 0), base) > 0.02)), tag("both snap pins are held in both ways"));
  } else check(!parts["hinge-pin"] && pins.length === 0, tag("no hinge pins"));

  check(magnets.length === (spec.latch ? 2 : 0), tag(spec.latch ? "two latch magnets" : "no latch magnets"));
  if (spec.latch) {
    const { magnet, centerY, thickness } = spec.latch;
    const [low, high] = magnets.map((part) => part.boundingBox());
    const gap = high.min[2] - low.max[2];
    check([0, 1].every((axis) => Math.abs(low.min[axis] - high.min[axis]) < 0.01) && gap > 0.5 && gap < 1, tag(`latch magnets face each other ${gap.toFixed(1)} mm apart`));
    check(overlap(magnets[0], base) + overlap(magnets[1], closed) < 1e-3
      && overlap(magnets[0].translate(0, 0, -0.5), base) > 1 && overlap(magnets[1].translate(0, 0, 0.5), closed) > 1,
      tag(`${magnet.diameter} × ${magnet.height} mm magnets fit their pockets and rest on a floor`));
    // 1 mm of plastic around the pocket, above its 45° peak too.
    const r = (magnet.diameter + 0.2) / 2;
    const probe = [[r + 1, 0], [-r - 1, 0], [0, -r - 1], [0, r * Math.SQRT2 + 1.2]].map(([y, x]) =>
      Manifold.cube([0.3, 0.3, thickness - 1], true).translate(x, centerY - y, spec.rim - thickness / 2));
    check(probe.every((point) => overlap(point, base) > point.volume() * 0.99), tag("plastic all the way around the magnet pocket"));
  }
}

if (shard > 0) process.exit(failed ? 1 : 0);

// The zigzag must stay one wall thick, on slopes and corners alike.
for (const [name, change] of [["default", {}], ["45° slopes", { slotPitch: 8.5 }], ["0.8 mm wall", { wallThickness: 0.8 }]]) {
  const params = { ...defaults, ...change };
  const spec = code.getSandpaperBoxUprightSpec(params, model);
  const base = solid(code.createSandpaperBoxUprightGeometry(params, model));
  // A cut along the box, 55° up from the bottom of the trough.
  const section = base.translate(0, 0, -spec.rim).rotate(35, 0, 0).slice(0);
  const { min, max } = section.bounds();
  const wall = spec.wall;
  const strip = section.intersect(new CrossSection([[-spec.innerHalf + 1, min[1]], [max[0], min[1]], [max[0], max[1]], [-spec.innerHalf + 1, max[1]]]));
  const sides = strip.decompose().filter((part) => part.area() > 100);
  check(sides.length >= 1 && sides.every((side) => side.offset(-(wall / 2 - 0.06), "Miter").decompose().filter((part) => part.area() > 0.01).length === 1
    && side.offset(-(wall / 2 + 0.12), "Miter").area() < 1),
    `${name}: the zigzag wall is ${wall} mm thick from end to end`);
}

// Parts shared with the lying-down box.
{
  const theirs = defaultParams(lying);
  // The lying-down box's slots are deeper, so its dividers' ears are longer.
  const fitted = { ...theirs, ribDepth: defaults.ribDepth };
  const same = (a, b) => a.subtract(b).volume() + b.subtract(a).volume() < 0.01;
  const ours = Object.fromEntries(code.createSandpaperBoxUprightPartGeometries(defaults, model).map(({ key, geometry }) => [key, solid(geometry)]));
  check(same(ours.divider, solid(code.createSandpaperBoxDividerGeometry(fitted, lying))), "dividers match the lying-down box's at the same slot depth");
  check(same(ours["hinge-pin"], solid(code.createSandpaperBoxLidPartGeometries(theirs, lying)[1].geometry)), "hinge pins are the same part as the lying-down box's");
  const inside = (spec) => 2 * spec.innerHalf;
  check(Math.abs(inside(code.getSandpaperBoxUprightSpec(defaults, model)) - inside(code.getSandpaperBoxSpec(theirs, lying))) < 1,
    `inside length ${inside(code.getSandpaperBoxUprightSpec(defaults, model)).toFixed(1)} mm, within 1 mm of the lying-down box`);
}

// Test prints.
{
  const spec = code.getSandpaperBoxUprightTestSpec(defaults, model);
  const flat = [
    ...code.createSandpaperBoxUprightTestGeometries(defaults, model),
    ...code.createSandpaperBoxUprightMagnetTestGeometries(defaults, model),
  ];
  check(flat.length === 6 && flat.every(({ geometry }) => flatOnPlate(solid(geometry)) && overhang(geometry) < 0.05),
    `test pieces are single solids on the plate without overhangs: ${flat.map(({ geometry }) => dims(solid(geometry))).join(", ")} mm`);
  const [base, lid, chip, plateChip] = code.createSandpaperBoxUprightTestGeometries(defaults, model, true).map(({ geometry }) => solid(geometry));
  [0.4, 0.6, 0.8].forEach((clearance, i) => {
    const at = (shift) => overlap(base, chip.translate(spec.slots[i].x - spec.slots[0].x + shift, 0, 0));
    check(at(clearance / 2 - 0.02) < 1e-3 && at(0.02 - clearance / 2) < 1e-3 && at(clearance / 2 + 0.1) > 0.05,
      `quick test slot ${i + 1} has ${clearance.toFixed(1)} mm of clearance`);
  });
  check(overlap(base, plateChip) < 1e-3 && overlap(base, plateChip.translate(1, 0, 0)) > 0.5, "quick test end plate piece fits its slot");
  let clash = 0;
  for (let angle = 0; angle <= 180; angle += 5) {
    const at = lid.translate(0, -spec.hingeY, -spec.hingeZ).rotate(-angle, 0, 0).translate(0, spec.hingeY, spec.hingeZ);
    clash += overlap(at, base) + overlap(at, chip) + overlap(at, plateChip);
  }
  check(clash < 1e-3, "quick test lid swings 180° past the base, divider and end plate pieces");
  const real = code.getSandpaperBoxUprightSpec(defaults, model);
  const pin = solid(code.createSandpaperBoxUprightPlacedParts(defaults, model).pins[0]).translate(-real.hingeXs[0], 0, 0);
  check(overlap(pin, base) + overlap(pin, lid) < 1e-3, "a snap pin fits the quick test hinge");
}

const dir = path.dirname(configPath);
const built = await buildParts(model, defaults);
for (const { key, stl } of built) {
  const { fileName } = model.parts.find((part) => part.key === key);
  check(stl.equals(fs.readFileSync(path.join(dir, fileName))), `${fileName} matches the app's geometry`);
}
const project = readJson(path.join(dir, "print.json"));
check(["base", "lid", "end-plate", "divider", "hinge-pin"].every((key) => project.parts.includes(key)), "the main print project holds the whole box");
process.exit(failed ? 1 : 0);
