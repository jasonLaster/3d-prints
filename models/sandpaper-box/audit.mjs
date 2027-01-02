// Tests the box as solids: fit, movement, overhangs and the saved STLs. Uses
// real boolean overlaps, not the numbers the geometry code reports. The mesh
// box runs the same checks, plus its own.
import fs from "node:fs";
import path from "node:path";
import Module from "manifold-3d-v4";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/sandpaper-box/model.json"),
);
const model = readJson(configPath);
const defaults = defaultParams(model);
const { shape } = model.geometry;
const mesh = "meshCell" in defaults;
const code = await loadModelCode();
const { Manifold, Mesh } = await Module().then((module) => (module.setup(), module));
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
  const mesh = new Mesh({ numProp: 3, vertProperties: new Float32Array(vertProperties), triVerts });
  return new Manifold(mesh);
}
const overlap = (a, b) => a.intersect(b).volume();
const size = ({ min, max }) => max.map((value, i) => value - min[i]);
const disc = (spec, x, thickness = 1, z = 0, y = 0) =>
  Manifold.cylinder(thickness, spec.discRadius, spec.discRadius, 128, true)
    .rotate(0, 90, 0)
    .translate(x, y, spec.rim - spec.ribRadius + spec.discRadius + z);
/** Largest downward-facing area that is off the plate and flatter than 45°. */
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

/** The floor, flanks and short fins, which the open version also cuts windows around. */
function checkShape({ name, spec, base, params, first, tag }) {
  const box = (from, to) => Manifold.cube(to.map((value, i) => value - from[i])).translate(from);
  const full = (part, region) => part.intersect(region).volume() > region.volume() * 0.999;
  const lid = solid(code.createSandpaperBoxLidPartGeometries(params, model)[0].geometry);
  const side = spec.ribRadius - spec.discRadius;
  const strip = box([-spec.innerHalf, -side - 1.5, 0.01], [spec.innerHalf, side + 1.5, spec.wall - 0.01]);
  check(full(base, strip) && full(lid, strip), tag("no holes in the floor strip, even where a disc pushed to one side stands"));
  let sunk = 0;
  for (let x = -spec.innerHalf + 0.5; x < spec.innerHalf; x += 11.3) {
    for (const y of [-side, 0, side]) if (overlap(base, disc(spec, x, 1, -0.5, y)) < 1) sunk += 1;
  }
  check(sunk === 0, tag("a 1 mm disc is carried along the whole floor"));
  // Solid shell: a thin layer inside the wall, where the hinges and lip join it.
  const ring = (x0, x1, low, side) => {
    const [r0, r1] = [spec.slotRadius + 0.2, spec.outerRadius - 0.2];
    const tube = Manifold.cylinder(x1 - x0, r1, r1, 192).subtract(Manifold.cylinder(x1 - x0, r0, r0, 192));
    return tube.rotate(0, 90, 0).translate(x0, 0, spec.rim)
      .intersect(box([x0, side > 0 ? 0 : -2 * r1, low], [x1, side > 0 ? 2 * r1 : 0, spec.rim - 1]));
  };
  if (spec.hinged) {
    const reach = 1.5 * model.geometry.hingeKnuckleWidth + model.geometry.hingeGap;
    const low = spec.rim - Math.SQRT2 * spec.knuckleRadius - (spec.hingeY - spec.outerRadius) - 1.5;
    check([base, lid].every((part) => spec.hingeXs.every((x) =>
      full(part, ring(Math.max(x - reach, -spec.innerHalf), Math.min(x + reach, spec.innerHalf), low, 1)))), tag("the wall is solid behind the hinges"));
  }
  if (spec.latch) {
    const { lipRadius } = spec.latch;
    // The lip's web ends where the shape outside the shell does.
    const shell = Manifold.cylinder(spec.length, spec.outerRadius + 0.05, spec.outerRadius + 0.05, 192, true).rotate(0, 90, 0).translate(0, 0, spec.rim);
    check([base, lid].every((part) => {
      const lip = part.intersect(box([-lipRadius - 5, -spec.outerRadius - 99, 0], [lipRadius + 5, -spec.outerRadius * 0.7, spec.rim])).subtract(shell);
      const flank = spec.rim - spec.outerRadius * Math.cos((shape.flankDegrees * Math.PI) / 180);
      const low = Math.max(flank, lip.trimByPlane([0, 0, 1], flank).boundingBox().min[2]);
      return full(part, ring(-lipRadius - 4, lipRadius + 4, low, -1));
    }), tag("the wall is solid behind the magnet lip"));
  }
  // Coming down as slanted as the rim fins allow, a divider still enters the flared lower slots.
  if (name === "default") {
    const { leadInDepth, smoothFloorDegrees } = model.geometry;
    const height = (degrees) => spec.rim - spec.ribRadius * Math.cos((degrees * Math.PI) / 180);
    const lean = (Math.atan((spec.slotWidth - spec.dividerThickness) / (shape.rimFinHeight - leadInDepth)) * 180) / Math.PI;
    const pivot = [spec.dividerXs[0], 0, spec.rim - (shape.rimFinHeight + leadInDepth) / 2];
    const lift = height(shape.floorFinDegrees) - height(smoothFloorDegrees) - 0.5;
    const clash = [-1, 1].map((side) => overlap(base, first
      .translate([0, 0, lift]).translate(pivot.map((value) => -value)).rotate(0, side * lean, 0).translate(pivot)
      .trimByPlane([0, 0, -1], -(spec.rim - 2 * shape.rimFinHeight))));
    check(Math.max(...clash) < 1e-3, tag(`a divider slanted by ${lean.toFixed(1)}° still finds its lower slots`));
  }
}

const SETUPS = {
  default: {},
  "shortest, 5 in discs": { discDiameter: 127, length: 120, dividerCount: 2 },
  "tightest slots": { slotPitch: 7, dividerThickness: 1.6, slotClearance: 0.2, ribDepth: 2, wallThickness: 2 },
  "largest": { discDiameter: 165, discGap: 12, length: 248, ribDepth: 5, wallThickness: 4, dividerThickness: 4, slotClearance: 1.2, dividerRise: 90 },
  "six full-height dividers": { dividerCount: 6, dividerRise: 80 },
  "thinnest walls": { wallThickness: 1.2 },
  "solid dividers": { dividerOpenings: 0 },
  "no hinge": { hingeMounts: 0 },
  "no latch": { magnetLatch: 0 },
  "smallest magnets, thin wall": { magnetDiameter: 5, magnetThickness: 1, wallThickness: 2 },
  "largest magnets, thin wall, small discs": { discDiameter: 100, dividerRise: 30, magnetDiameter: 12, magnetThickness: 5, wallThickness: 2 },
  ...(mesh && {
    "smallest windows": { meshCell: 16, meshWeb: 2 },
    "largest windows": { meshCell: 60, meshWeb: 8 },
    "largest windows, short box": { meshCell: 60, meshWeb: 2, length: 120, dividerCount: 2, discDiameter: 127 },
  }),
};
for (const [name, change] of Object.entries(SETUPS)) {
  const params = { ...defaults, ...change };
  const outside = model.parameters.filter(({ key }) => {
    const { min, max } = code.getParameterLimits(model, params, key);
    return !key.startsWith("dividerSlot") && (params[key] < min || params[key] > max);
  });
  if (outside.length) throw Error(`${name}: outside the limits: ${outside.map(({ key }) => key)}`);
  const spec = code.getSandpaperBoxSpec(params, model);
  const baseGeometry = code.createSandpaperBoxGeometry(params, model);
  const dividerGeometry = code.createSandpaperBoxDividerGeometry(params, model);
  const base = solid(baseGeometry);
  const divider = solid(dividerGeometry);
  const placed = code.createSandpaperBoxPlacedDividers(params, model).map(solid);
  const tag = (text) => `${name}: ${text}`;
  check([base, divider].every((part) => part.status() === "NoError" && part.volume() > 0 && part.decompose().length === 1),
    tag("base and divider are single closed solids"));
  const [x, y, z] = size(base.boundingBox());
  check(Math.max(x, y) <= 248.01 && Math.abs(base.boundingBox().min[2]) < 1e-4, tag(`base ${x.toFixed(1)} × ${y.toFixed(1)} × ${z.toFixed(1)} mm fits the bed`));
  const flat = size(divider.boundingBox());
  check(divider.genus() === (params.dividerOpenings ? 2 : 0), tag(`divider has ${params.dividerOpenings ? "two openings" : "no openings"}`));
  check(Math.max(flat[0], flat[1]) <= 248 && Math.abs(divider.boundingBox().min[2]) < 1e-4, tag(`divider ${flat[0].toFixed(1)} × ${flat[1].toFixed(1)} mm lies flat`));
  // Only the roofs of the pin holes, a quarter turn each, may overhang.
  const { hingePinDiameter, hingeKnuckleWidth } = model.geometry;
  const pinRoofs = spec.hinged ? (Math.PI / 4) * hingePinDiameter * hingeKnuckleWidth * 4 : 0;
  check(overhang(baseGeometry) < pinRoofs + 1 && overhang(dividerGeometry) < 0.01,
    tag(`no overhangs${spec.hinged ? ` except ${hingePinDiameter} mm pin holes` : ""}`));

  // One divider in every slot, and lifted straight out in steps.
  const first = placed[0];
  let clash = 0;
  for (let slot = 1; slot <= spec.slotCount; slot += 1) {
    clash += overlap(base, first.translate(spec.slotX(slot) - spec.dividerXs[0], 0, 0));
  }
  for (let lift = 2; lift <= spec.rim + 4; lift += 4) clash += overlap(base, first.translate(0, 0, lift));
  check(clash < 1e-3, tag(`divider fits all ${spec.slotCount} slots and lifts straight out`));
  check(overlap(base, first.translate(0, 0, -0.7)) > 0.01, tag("divider rests on the floor"));
  // Dropped onto its rest, a divider must not turn out of its slots.
  check(overlap(base, first.translate(spec.pitch / 2, 0, 0)) > 1, tag("divider is held between slots"));
  // A disc nudged by hand into any position along the floor stays on the ribs.
  let sunk = 0;
  for (let slot = 1; slot <= spec.slotCount; slot += 1) {
    const at = disc(spec, spec.slotX(slot), 0.8, -1);
    sunk += overlap(base, at) > 1 ? 0 : 1;
  }
  check(sunk === 0, tag("a disc over an empty slot still rests on the floor"));
  checkShape({ name, spec, base, params, first, tag });

  const contents = Manifold.union([...placed, ...spec.compartments.map(({ start, width }) => disc(spec, start + width / 2, width - 0.1, 0.02))]);
  check(overlap(base, contents) < 1e-3 + 0.5, tag("full sections of discs fit between the ribs"));
  // The latch: pockets that meet, closed sides, and nothing poking into the box.
  const magnets = code.createSandpaperBoxPlacedMagnets(params, model).map(solid);
  check(magnets.length === (spec.latch ? 2 : 0), tag(spec.latch ? "two latch magnets" : "no latch magnets"));
  const lid = (angle) => solid(code.createSandpaperBoxLidGeometry(params, model, angle));
  const closed = lid(0);
  const [lidPart, pinPart] = code.createSandpaperBoxLidPartGeometries(params, model);
  const printedLid = solid(lidPart.geometry);
  const lidSize = size(printedLid.boundingBox());
  check(printedLid.decompose().length === 1 && Math.abs(printedLid.boundingBox().min[2]) < 1e-4 && Math.max(lidSize[0], lidSize[1]) <= 248.01 && overhang(lidPart.geometry) < pinRoofs / 2 + 1,
    tag(`lid ${lidSize.map((v) => v.toFixed(1)).join(" × ")} mm is one solid, flat on the bed, with no other overhangs`));
  check(Boolean(pinPart) === spec.hinged && (!pinPart || pinPart.quantity === 2), tag("two hinge pins, only with hinges"));
  check(overlap(closed, base) + overlap(closed, contents) < 1e-3, tag("closed lid clears the base, dividers and discs"));
  if (spec.latch) {
    const { magnet, lipRadius, centerY } = spec.latch;
    const [low, high] = magnets.map((part) => part.boundingBox());
    const gap = high.min[2] - low.max[2];
    check([0, 1].every((axis) => Math.abs(low.min[axis] - high.min[axis]) < 0.01) && gap > 0.5 && gap < 1,
      tag(`latch magnets face each other ${gap.toFixed(1)} mm apart`));
    check(overlap(magnets[0], base) + overlap(magnets[1], closed) < 1e-3
      && overlap(magnets[0].translate(0, 0, -0.5), base) > 1 && overlap(magnets[1].translate(0, 0, 0.5), closed) > 1,
      tag(`${magnet.diameter} × ${magnet.height} mm magnets fit their pockets and rest on a floor`));
    const ring = Manifold.cylinder(1, lipRadius - 0.1, lipRadius - 0.1, 48).subtract(Manifold.cylinder(1, lipRadius - 1.5, lipRadius - 1.5, 48));
    check([[base, spec.rim - 1.1], [closed, 2 * spec.hingeZ - spec.rim + 0.1]].every(([half, at]) => {
      const around = ring.translate(0, centerY, at);
      return overlap(half, around) > around.volume() * 0.999;
    }), tag("plastic all the way around each magnet"));
    const plain = { ...params, magnetLatch: 0 };
    const plainBase = solid(code.createSandpaperBoxGeometry(plain, model));
    const plainLid = solid(code.createSandpaperBoxLidGeometry(plain, model, 0));
    const inside = Manifold.cylinder(2 * spec.innerHalf, spec.slotRadius - 0.01, spec.slotRadius - 0.01, 192, true).rotate(0, 90, 0).translate(0, 0, spec.rim);
    check(base.subtract(plainBase).intersect(inside).volume() + closed.subtract(plainLid).intersect(inside).volume() < 1e-3,
      tag("the lips add nothing inside the box"));
    check(plainBase.subtract(base).volume() + plainLid.subtract(closed).volume() < 1e-3, tag("the magnet pockets do not open into the box"));
    const tests = code.createSandpaperBoxLatchTestGeometries(params, model);
    check(tests.every(({ geometry }) => solid(geometry).decompose().length === 1 && Math.abs(solid(geometry).boundingBox().min[2]) < 1e-4 && overhang(geometry) < 0.01),
      tag("magnet lip test pieces are single solids, flat on the plate"));
    // A base printed before the latch existed still takes the new lid.
    let old = 0;
    for (let angle = 0; angle <= 180; angle += 30) old += overlap(lid(angle), plainBase);
    check(old < 1e-3, tag("lid with a lip still closes on a base without one"));
  }
  if (spec.hinged) {
    let swing = 0;
    const eachPin = code.createSandpaperBoxPlacedPins(params, model).map(solid);
    const pins = Manifold.union(eachPin);
    let pinClash = overlap(pins, base) + overlap(pins, closed) + overlap(pins, contents);
    const steps = name === "default" ? 5 : 30;
    for (let angle = steps; angle <= 180; angle += steps) {
      const at = lid(angle);
      swing += overlap(at, base) + overlap(at, contents);
      pinClash += overlap(pins, at);
    }
    check(pinClash < 1e-3, tag("both snap pins clear the base and the lid through the whole swing"));
    // Pushed 1 mm either way, each pin must hit a knuckle with its head or barbs.
    check(eachPin.every((pin) => [-1, 1].every((shift) => overlap(pin.translate(shift, 0, 0), base) > 0.1)), tag("both snap pins are held in"));
    const low = lid(180).boundingBox().min[2];
    check(swing < 1e-3 && low >= -0.01 && low < 1, tag("lid swings 180° and lies on the bench"));
  }
}

// At the default sizes, the mesh and solid boxes swap dividers, lids and pins.
if (mesh) {
  const other = readJson(path.join(import.meta.dirname, "../../public/models/sandpaper-box/model.json"));
  const kinds = [[model, defaults, "mesh"], [other, defaultParams(other), "solid"]].map(([config, params, label]) => ({
    label,
    spec: code.getSandpaperBoxSpec(params, config),
    base: solid(code.createSandpaperBoxGeometry(params, config)),
    divider: solid(code.createSandpaperBoxPlacedDividers(params, config)[0]),
    lid: (angle) => solid(code.createSandpaperBoxLidGeometry(params, config, angle)),
    magnets: code.createSandpaperBoxPlacedMagnets(params, config).map(solid),
    pins: Manifold.union(code.createSandpaperBoxPlacedPins(params, config).map(solid)),
  }));
  for (const [mine, theirs] of [kinds, [...kinds].reverse()]) {
    // Line both boxes up at the rim, where the hinge is.
    const up = mine.spec.rim - theirs.spec.rim;
    const divider = theirs.divider.translate(-theirs.spec.dividerXs[0], 0, up);
    // It may stand a little higher or lower than in its own box.
    const clashAt = (slot, lift) => overlap(mine.base, divider.translate(mine.spec.slotX(slot), 0, lift));
    const rest = Array.from({ length: 31 }, (_, i) => i / 10 - 1.5).find((lift) => clashAt(1, lift) < 1e-3);
    let clash = 0;
    for (let slot = 1; slot <= mine.spec.slotCount; slot += 1) clash += clashAt(slot, rest ?? 0);
    check(rest !== undefined && rest > -1.5 && clash < 1e-3,
      `a ${theirs.label} divider fits all ${mine.spec.slotCount} slots of the ${mine.label} box and comes to rest ${Math.abs(rest).toFixed(1)} mm ${rest < 0 ? "lower" : "higher"} than in its own`);
    let swing = overlap(mine.base, theirs.pins.translate(0, 0, up));
    for (let angle = 0; angle <= 175; angle += 5) swing += overlap(mine.base, theirs.lid(angle).translate(0, 0, up));
    const off = mine.magnets[0].boundingBox().min.slice(0, 2).map((value, i) => Math.abs(value - theirs.magnets[1].boundingBox().min[i]));
    check(swing < 1e-3 && Math.max(...off) < 0.05, `a ${theirs.label} lid and its pins fit the ${mine.label} base, and the magnets line up`);
  }
}

// The mesh box has no test prints of its own: these are the solid box's.
if (!mesh) {
  const spec = code.getSandpaperBoxSpec(defaults, model);
  const geometry = code.createSandpaperBoxFitTestGeometry(defaults, model);
  const test = solid(geometry);
  const divider = solid(code.createSandpaperBoxPlacedDividers(defaults, model)[0]).translate(-spec.dividerXs[0], 0, 0);
  check(test.decompose().length === 1 && overhang(geometry) < 66, `fit test is one solid, ${size(test.boundingBox()).map((v) => v.toFixed(0)).join(" × ")} mm, overhanging only in its pin holes`);
  for (const { x, notches, clearance } of code.sandpaperBoxTestSlots) {
    const at = (shift) => overlap(test, divider.translate(x + shift, 0, 0));
    check(at(clearance / 2 - 0.01) < 1e-3 && at(0.01 - clearance / 2) < 1e-3 && at(clearance / 2 + 0.05) > 0.5,
      `fit test slot ${notches} has ${clearance.toFixed(1)} mm of clearance`);
  }
  // Print position, then every 5° of the swing with the slice as full as the box.
  const flat = code.createSandpaperBoxLidTestGeometry(defaults, model);
  check(solid(flat).decompose().length === 1 && overhang(flat) < 33 && Math.abs(solid(flat).boundingBox().min[2]) < 1e-4,
    "lid slice is one solid and sits flat on the plate");
  const contents = Manifold.union([divider, disc(spec, -12, 16, 0.02), disc(spec, 12, 16, 0.02)]);
  let clash = 0;
  for (let angle = 0; angle <= 180; angle += 5) {
    const lid = solid(code.createSandpaperBoxLidTestGeometry(defaults, model, angle));
    clash += overlap(lid, test) + overlap(lid, contents);
  }
  check(clash < 1e-3, "lid slice closes over a divider and discs, and swings 180°");
  // A 3 mm pin passes through all three knuckles, and there is plastic around it.
  const closed = solid(code.createSandpaperBoxLidTestGeometry(defaults, model, 0));
  const pin = (r) => Manifold.cylinder(60, r, r, 64, true).rotate(0, 90, 0).translate(0, spec.hingeY, spec.hingeZ);
  check(overlap(pin(1.5), test) + overlap(pin(1.5), closed) < 1e-6 && overlap(pin(2), test) > 1 && overlap(pin(2), closed) > 1,
    "a 3 mm pin passes through the whole test hinge");

  const flatQuick = code.createSandpaperBoxQuickTestGeometries(defaults, model);
  check(flatQuick.every(({ geometry }) => solid(geometry).decompose().length === 1 && Math.abs(solid(geometry).boundingBox().min[2]) < 1e-4 && overhang(geometry) < 66),
    `quick test pieces are single solids on the plate: ${flatQuick.map(({ geometry }) => size(solid(geometry).boundingBox()).map((v) => v.toFixed(0)).join("×")).join(", ")} mm`);
  const [quickBase, quickLid, chip] = code.createSandpaperBoxQuickTestGeometries(defaults, model, true).map(({ geometry }) => solid(geometry));
  for (const { x, notches, clearance } of code.sandpaperBoxTestSlots) {
    const at = (shift) => overlap(quickBase, chip.translate(x + shift, 0, 0));
    check(at(clearance / 2 - 0.01) < 1e-3 && at(0.01 - clearance / 2) < 1e-3 && at(clearance / 2 + 0.05) > 0.1,
      `quick test slot ${notches} has ${clearance.toFixed(1)} mm of clearance`);
  }
  let quickClash = 0;
  for (let angle = 0; angle <= 180; angle += 5) {
    const lid = quickLid.translate(0, -spec.hingeY, -spec.hingeZ).mirror([0, 0, 1]).rotate(-angle, 0, 0).translate(0, spec.hingeY, spec.hingeZ);
    quickClash += overlap(lid, quickBase) + overlap(lid, chip);
  }
  check(quickClash < 1e-3, "quick test lid swings 180° past the base and divider");

  // Snap pins: in the real hinge, loose, then with the prongs squeezed to pass.
  const { hingePinDiameter: hole, hingeKnuckleWidth, hingeGap } = model.geometry;
  const hinge = 3 * hingeKnuckleWidth + 2 * hingeGap;
  const { flat: pinFlat, flex, play } = code.sandpaperBoxPin;
  const pins = code.createSandpaperBoxPinGeometries(model);
  pins.forEach(({ geometry }, i) => {
    const { diameter } = code.sandpaperBoxPinSizes[i];
    const raw = solid(geometry);
    const centered = raw.translate(0, 0, -pinFlat);
    const seat = (part) => part.translate(-hinge / 2 - play / 2, spec.hingeY, spec.hingeZ);
    let clash = 0;
    for (let angle = 0; angle <= 180; angle += 15) {
      const lid = quickLid.translate(0, -spec.hingeY, -spec.hingeZ).mirror([0, 0, 1]).rotate(-angle, 0, 0).translate(0, spec.hingeY, spec.hingeZ);
      for (const turn of [0, 45, 90, 135, 180, 270]) {
        const pin = seat(centered.rotate(turn, 0, 0));
        clash += overlap(pin, quickBase) + overlap(pin, lid);
      }
    }
    check(raw.decompose().length === 1 && Math.abs(raw.boundingBox().min[2]) < 1e-4 && clash < 1e-3,
      `${diameter} mm snap pin is one solid on its flat and sits in the hinge at any angle`);
    // Each way out is blocked: the barbs hit one knuckle and the head the other.
    check(overlap(seat(centered).translate(-1, 0, 0), quickBase) > 0.1 && overlap(seat(centered).translate(1, 0, 0), quickBase) > 1,
      `${diameter} mm snap pin is held by its barbs and its head`);
    const tip = centered.trimByPlane([1, 0, 0], hinge + play);
    const closed = [tip.trimByPlane([0, 1, 0], 0).translate(0, -flex, 0), tip.trimByPlane([0, -1, 0], 0).translate(0, flex, 0)];
    const bore = Manifold.cylinder(99, hole / 2, hole / 2, 96).rotate(0, 90, 0);
    check(closed.every((half) => half.subtract(bore).volume() < 1e-3) && overlap(...closed) < 1e-3,
      `${diameter} mm snap pin's prongs fit through the hole when squeezed`);
  });
}

// Slicers and mesh tools join corners closer than about a micron. Every pin
// size must still be closed after that, with two triangles on each edge.
function openEdges(geometry) {
  const { array } = geometry.getAttribute("position");
  const edges = new Map();
  for (let i = 0; i < array.length; i += 9) {
    const corners = [0, 3, 6].map((j) => Array.from(array.subarray(i + j, i + j + 3), (v) => Math.round(v * 1000)).join());
    if (new Set(corners).size < 3) continue;
    for (let j = 0; j < 3; j += 1) {
      const key = [corners[j], corners[(j + 1) % 3]].sort().join("|");
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return [...edges.values()].filter((count) => count !== 2).length;
}
const pinSizes = Array.from({ length: 7 }, (_, i) => 2.6 + i / 10);
const openPins = pinSizes.filter((snapPinDiameter) =>
  openEdges(code.createSandpaperBoxLidPartGeometries({ ...defaults, snapPinDiameter }, model)[1].geometry) > 0);
const openTests = mesh ? [] : code.createSandpaperBoxPinGeometries(model).filter(({ geometry }) => openEdges(geometry) > 0);
check(openPins.length + openTests.length === 0, `every snap pin size is a clean closed mesh ${[...openPins, ...openTests.map(({ key }) => key)].join(" ")}`);

const dir = path.dirname(configPath);
const built = await buildParts(model, defaults);
for (const { key, stl } of built) {
  const { fileName } = model.parts.find((part) => part.key === key);
  check(stl.equals(fs.readFileSync(path.join(dir, fileName))), `${fileName} matches the app's geometry`);
}
const project = readJson(path.join(path.dirname(configPath), "print.json"));
check(["base", "divider", "lid", "hinge-pin"].every((key) => project.parts.includes(key)), "the main print project holds the whole box");
process.exit(failed ? 1 : 0);
