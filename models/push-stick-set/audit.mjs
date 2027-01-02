// Checks the committed push stick STLs against the JSON defaults, measuring
// the dovetail fit and the slots with rays rather than the code that cut them.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { buildParts, defaultParams, readJson } from "../../scripts/slice/parts.mjs";

const configPath = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, "../../public/models/push-stick-set/model.json"),
);
const model = readJson(configPath);
const dir = path.dirname(configPath);
const p = defaultParams(model);
const g = model.geometry;
const tol = model.audit.toleranceMm;
let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${message}`);
  if (!ok) failed = true;
};
const near = (a, b, t = tol) => Math.abs(a - b) <= t;
const IN = 25.4;

const STICKS = [["thin", "thinThickness"], ["medium", "mediumThickness"], ["thick", "thickThickness"], ["extra", "extraThickness"]];
check(near(p.thinThickness, IN / 8, 1e-6) && near(p.mediumThickness, IN / 4, 1e-6) && near(p.thickThickness, IN / 2, 1e-6) &&
  near(p.extraThickness, IN, 1e-6), "default sticks are 1/8, 1/4, 1/2 and 1 in");

function load(key) {
  const { fileName } = model.parts.find((part) => part.key === key);
  const bytes = fs.readFileSync(path.join(dir, fileName));
  const geometry = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const pos = geometry.getAttribute("position");
  const edges = new Map();
  const vkey = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => v.toFixed(4)).join(",");
  let volume = 0;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
    for (const [s, e] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
      const edge = [vkey(s), vkey(e)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  return { bytes, volume, box: geometry.boundingBox, mesh, manifold: [...edges.values()].every((n) => n === 2) };
}

/** Lengths of solid material along a ray, in order. */
function solidRuns(mesh, origin, direction) {
  const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
  const hits = ray.intersectObject(mesh).map((hit) => hit.distance);
  const runs = [];
  for (let i = 0; i + 1 < hits.length; i += 2) runs.push([hits[i], hits[i + 1]]);
  return runs;
}

// Committed files are what the code builds today.
const built = new Map((await buildParts(model, p)).map(({ key, stl }) => [key, stl]));
const parts = Object.fromEntries(model.parts.map(({ key }) => [key, load(key)]));
for (const { key } of model.parts) {
  check(Buffer.compare(built.get(key), parts[key].bytes) === 0, `${key} STL is up to date`);
  const part = parts[key];
  check(part.manifold && part.volume > 0, `${key} is a closed 2-manifold (${(part.volume / 1000).toFixed(1)} cm³)`);
  check(near(part.box.min.z, 0), `${key} rests on Z=0`);
  const usable = g.bedSize - 2 * g.bedMargin;
  const size = part.box.getSize(new THREE.Vector3());
  check(size.x <= usable && size.y <= usable, `${key} fits the ${g.bedSize} mm bed (${size.x.toFixed(1)} × ${size.y.toFixed(1)} mm)`);
}

const hook = p.hookDepth;
for (const [name, param] of STICKS) {
  const stick = parts[`stick-${name}`];
  const foot = parts[`foot-${name}`];
  const t = p[param];
  check(near(stick.box.max.z, t) && near(foot.box.max.z, t), `${name} stick and foot are both ${t.toFixed(3)} mm thick`);
  check(near(stick.box.max.x - stick.box.min.x, p.stickLength), `${name} stick is ${p.stickLength} mm long`);
  check(near(stick.box.max.y, hook + p.handleHeight), `${name} handle top ${p.handleHeight} mm above the sole`);
  check(near(foot.box.min.y, 0) && near(foot.box.max.y, hook + p.footHeight + g.tabDepth),
    `${name} foot: ${hook} mm hook below the sole, tabs ${g.tabDepth} mm above the ${p.footHeight} mm strip`);

  // Tab and socket widths halfway up the tab, measured across X.
  const y = hook + p.footHeight + g.tabDepth / 2;
  const flank = Math.atan((g.tabWidth - g.tabNeck) / 2 / g.tabDepth);
  const expectedGap = (2 * p.footClearance) / Math.cos(flank);
  const x = g.tabInset;
  const start = -5;
  const at = x - start;
  const tab = solidRuns(foot.mesh, [start, y, t / 2], [1, 0, 0]).find(([s, e]) => s < at && e > at);
  const stickRuns = solidRuns(stick.mesh, [start, y, t / 2], [1, 0, 0]);
  // The gap in the stick that contains the tab station is the socket.
  const gapIndex = stickRuns.findIndex(([, end], i) => i + 1 < stickRuns.length && end < at && stickRuns[i + 1][0] > at);
  const socket = gapIndex >= 0 ? stickRuns[gapIndex + 1][0] - stickRuns[gapIndex][1] : NaN;
  const tabWidth = tab ? tab[1] - tab[0] : NaN;
  check(near(socket - tabWidth, expectedGap, 0.02),
    `${name} socket is ${(socket - tabWidth).toFixed(3)} mm wider than the tab (${p.footClearance} mm per side)`);

  // Cutouts: a ray along the body, through the middle of the thickness, crosses a row of holes.
  // Offset from the row center so the ray misses the hexagons' corners.
  const bodyY = hook + (p.footHeight + p.bodyHeight) / 2 + 1.1;
  const holes = solidRuns(stick.mesh, [-5, bodyY, t / 2], [1, 0, 0]).length - 1;
  // And one across the middle of the post crosses at least one opening.
  const postOpenings = solidRuns(stick.mesh, [-5, hook + (p.bodyHeight + p.handleHeight) / 2 + 0.7, t / 2], [1, 0, 0]).length - 1;
  const grid = p.cutouts === 1 || p.cutouts === 2;
  check(p.cutouts === 0 ? holes === 0 && postOpenings === 0 : postOpenings >= 1 && (!grid || holes >= 3),
    `${name} stick has ${holes} cutouts along the body and ${postOpenings} across the post`);

  // Roundover: just inside the flat top of the body the stick is thinner than
  // its full thickness; a radius further down it is full thickness.
  const r = Math.max(0, Math.min(p.edgeRound, t / 2 - 0.3));
  const flatX = p.stickLength * 0.55;
  const thicknessAt = (y) => solidRuns(stick.mesh, [flatX, y, -5], [0, 0, 1]).reduce((sum, [a, b]) => sum + b - a, 0);
  const edge = thicknessAt(hook + p.bodyHeight - 0.2);
  const inside = thicknessAt(hook + p.bodyHeight - r - 0.5);
  const expectedEdge = t - 2 * (r - Math.sqrt(Math.max(0, r * r - (r - 0.2) ** 2)));
  check(near(inside, t, 0.01) && (r < 0.05 ? near(edge, t, 0.01) : edge < t - 0.3 && near(edge, expectedEdge, 0.35)),
    `${name} edges round over ${r.toFixed(2)} mm: ${edge.toFixed(2)} mm thick 0.2 mm from the top, ${inside.toFixed(2)} mm further in`);
}

// Plastic saved, against the same sticks built solid with square edges.
const solid = new Map((await buildParts(model, { ...p, cutouts: 0, edgeRound: 0 })).map(({ key, stl }) => [key, stl]));
const volumeOf = (bytes) => {
  const geometry = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const pos = geometry.getAttribute("position");
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let volume = 0;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
  }
  return volume;
};
const sticksNow = STICKS.reduce((sum, [name]) => sum + parts[`stick-${name}`].volume, 0);
const sticksSolid = STICKS.reduce((sum, [name]) => sum + volumeOf(solid.get(`stick-${name}`)), 0);
const saved = 1 - sticksNow / sticksSolid;
check(p.cutouts === 0 || saved > 0.03,
  `cutouts and roundovers save ${(saved * 100).toFixed(0)}% of the sticks' plastic (${(sticksNow / 1000).toFixed(0)} of ${(sticksSolid / 1000).toFixed(0)} cm³)`);

// Slots: a ray across the rack below the rim crosses walls and dividers only.
const caddy = parts.caddy;
const slotFloor = p.hookDepth + g.caddyFloor;
const rayZ = slotFloor + p.caddyDepth / 2;
const walls = solidRuns(caddy.mesh, [0, -200, rayZ], [0, 1, 0]);
const gaps = walls.slice(1).map(([start], i) => start - walls[i][1]);
const expected = STICKS.map(([, param]) => p[param] + 2 * p.slotClearance);
check(gaps.length === expected.length && expected.every((w, i) => near(gaps[i], w, 0.02)),
  `rack has one slot per stick: ${gaps.map((w) => w.toFixed(2)).join(" / ")} mm`);
check(near(caddy.box.max.z, slotFloor + p.caddyDepth), `rack is ${slotFloor + p.caddyDepth} mm tall`);
// Slots run out both ends: a ray along a slot meets no plastic.
const along = solidRuns(caddy.mesh, [-400, caddy.box.min.y + g.baseMargin + g.caddyWall + 1, rayZ], [1, 0, 0]);
check(along.length === 0, "slots are open at both ends");
const rackLength = p.stickLength - g.frontOverhang - g.hookLength - g.rearMargin;
check(near(caddy.box.max.x - caddy.box.min.x, rackLength),
  `rack is ${rackLength} mm long, so the ${p.hookDepth} mm hook hangs past its end above the ${g.caddyFloor} mm floor`);

const coupon = parts["fit-coupon"];
check(near(coupon.box.max.x - coupon.box.min.x, g.couponPitch * g.couponClearances.length),
  `fit coupon has ${g.couponClearances.length} sockets at ${g.couponPitch} mm pitch`);

// The MakerWorld source repeats the defaults and fixed sizes; keep them the same.
const scad = fs.readFileSync(path.join(import.meta.dirname, "makerworld/push-stick-set.scad"), "utf8");
const scadValue = (name) => Number(scad.match(new RegExp(`^${name} = ([\\d.]+);`, "m"))?.[1]);
const scadNames = {
  thin_thickness: p.thinThickness, medium_thickness: p.mediumThickness, thick_thickness: p.thickThickness, extra_thickness: p.extraThickness,
  stick_length: p.stickLength, body_height: p.bodyHeight, handle_height: p.handleHeight, handle_lean: p.handleLean, edge_round: p.edgeRound,
  cutout_size: p.cutoutSize, foot_fit: p.footClearance, foot_height: p.footHeight, hook_depth: p.hookDepth, slot_depth: p.caddyDepth, slot_play: p.slotClearance,
  bed: g.bedSize - 2 * g.bedMargin, handle_width: g.handleWidth, pommel_flare: g.pommelFlare, waist_sag: g.waistSag, toe_taper: g.toeTaper,
  crotch_radius: g.crotchRadius, hang_hole: g.hangHoleDiameter, corner_radius: g.cornerRadius, toe_chamfer: g.toeChamfer, hook_length: g.hookLength,
  tab_neck: g.tabNeck, tab_width: g.tabWidth, tab_depth: g.tabDepth, tab_inset: g.tabInset, tab_spacing: g.tabSpacing, min_wall: g.minimumWall,
  rim: g.cutoutRim, web: g.cutoutWeb, window_frame: g.windowFrame, window_corner: g.windowCorner, front_overhang: g.frontOverhang, rear_margin: g.rearMargin,
  rack_wall: g.caddyWall, rack_floor: g.caddyFloor, rack_divider: g.caddyDivider, rack_corner: g.caddyCorner, lead_in: g.slotLeadIn,
  base_margin: g.baseMargin, base_thickness: g.baseThickness, base_corner: g.baseCorner, mount_hole: g.mountHoleDiameter, coupon_pitch: g.couponPitch,
};
const drifted = Object.entries(scadNames).filter(([name, value]) => scadValue(name) !== value).map(([name]) => name);
check(drifted.length === 0, drifted.length ? `MakerWorld source differs from the model: ${drifted.join(", ")}` : `MakerWorld source has the model's ${Object.keys(scadNames).length} sizes (not rendered here)`);

if (failed) process.exit(1);
