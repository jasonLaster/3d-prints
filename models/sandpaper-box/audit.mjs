// Tests the box as solids: fit, movement, overhangs and the saved STLs. Uses
// real boolean overlaps, not the numbers the geometry code reports.
import fs from "node:fs";
import path from "node:path";
import Module from "manifold-3d-v4";
import { buildParts, defaultParams, loadModelCode, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/sandpaper-box/model.json"),
);
const model = readJson(configPath);
const defaults = defaultParams(model);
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
const disc = (spec, x, thickness = 1, z = 0) =>
  Manifold.cylinder(thickness, spec.discRadius, spec.discRadius, 128, true)
    .rotate(0, 90, 0)
    .translate(x, 0, spec.rim - spec.ribRadius + spec.discRadius + z);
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

const SETUPS = {
  default: {},
  "shortest, 5 in discs": { discDiameter: 127, length: 120, dividerCount: 2 },
  "tightest slots": { slotPitch: 7, dividerThickness: 1.6, slotClearance: 0.2, ribDepth: 2, wallThickness: 2 },
  "largest": { discDiameter: 165, discGap: 12, length: 248, ribDepth: 5, wallThickness: 4, dividerThickness: 4, slotClearance: 1.2, dividerRise: 90 },
  "six full-height dividers": { dividerCount: 6, dividerRise: 80 },
  "no hinge": { hingeMounts: 0 },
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
  check(overlap(base, first.translate(0, 0, -0.7)) > 0.01, tag("divider rests on the slot ends"));
  // Dropped onto its rest, a divider must not turn out of its slots.
  check(overlap(base, first.translate(spec.pitch / 2, 0, 0)) > 1, tag("divider is held between slots"));
  // A disc nudged by hand into any position along the floor stays on the ribs.
  let sunk = 0;
  for (let slot = 1; slot <= spec.slotCount; slot += 1) {
    const at = disc(spec, spec.slotX(slot), 0.8, -1);
    sunk += overlap(base, at) > 1 ? 0 : 1;
  }
  check(sunk === 0, tag("a disc over an empty slot still rests on the floor"));

  const contents = Manifold.union([...placed, ...spec.compartments.map(({ start, width }) => disc(spec, start + width / 2, width - 0.1, 0.02))]);
  check(overlap(base, contents) < 1e-3 + 0.5, tag("full sections of discs fit between the ribs"));
  const lid = (angle) => solid(code.createSandpaperBoxLidGeometry(params, model, angle));
  const closed = lid(0);
  check(overlap(closed, base) + overlap(closed, contents) < 1e-3, tag("closed lid clears the base, dividers and discs"));
  if (spec.hinged) {
    let swing = 0;
    const steps = name === "default" ? 5 : 30;
    for (let angle = steps; angle <= 180; angle += steps) {
      const at = lid(angle);
      swing += overlap(at, base) + overlap(at, contents);
    }
    const low = lid(180).boundingBox().min[2];
    check(swing < 1e-3 && low >= -0.01 && low < 1, tag("lid swings 180° and lies on the bench"));
  }
}

{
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

const dir = path.dirname(configPath);
const built = await buildParts(model, defaults);
for (const { key, stl } of built) {
  const { fileName } = model.parts.find((part) => part.key === key);
  check(stl.equals(fs.readFileSync(path.join(dir, fileName))), `${fileName} matches the app's geometry`);
}
check(!built.some(({ key }) => key === "lid"), "the full lid is not a printed part");
process.exit(failed ? 1 : 0);
