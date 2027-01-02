import type { CrossSection, Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { getPocketDepth, hardwarePocket } from "../parts/pockets";
import { STARTING_GAP, type Hardware } from "../parts/hardware";
import { formatLength } from "../units";
import {
  extrudeInFrame,
  frameMatrix,
  getCsg,
  hullInFrame,
  manifoldToGeometry,
  subtractAll,
  unionAll,
  withCsg,
  type CsgScope,
  type Frame,
} from "./csg";
import type { AssemblyMode, MaterialSpec, ScenePart } from "./definition";
import { getParam, getParameter } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  LengthUnit,
  ModelConfig,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

// A cylinder lying on its side, split at mid-height. The lower half is the
// printed base; the upper half is an optional lid on two hinges. Discs
// stand on edge. Dividers drop into slots between ribs on the side walls.
//
// Coordinates (mm): X along the cylinder, Y across with the hinge at +Y, Z up
// from the plate. Angles in the cross-section are measured from straight down.

export const MAX_DIVIDERS = 6;
export const DIVIDER_SLOT_KEYS = Array.from({ length: MAX_DIVIDERS }, (_, i) => `dividerSlot${i + 1}`);

export type SandpaperBoxModelDefinition = ModelConfig & {
  viewer: "sandpaper-box-v1" | "sandpaper-box-mesh-v1";
  geometry: {
    /** Half-width of the slot-free floor, so a disc cannot drop into a slot. */
    smoothFloorDegrees: number;
    /** Gap around the divider's round edge, inside the ribs. */
    dividerEdgeGap: number;
    /** Gap between a divider's ears and the bottom of the slots. */
    earGap: number;
    /** Gap along the arc under each ear. The ears rest here. */
    earRestGap: number;
    /** Ears stop this far below the rim. */
    earTopGap: number;
    dividerCornerRadius: number;
    /** Each slot mouth is wider by this much per side. */
    leadInWidth: number;
    leadInDepth: number;
    minimumRib: number;
    /** Each slot runs between two fins this thick. Narrow ribs stay solid. */
    finThickness: number;
    /** The lid's rim is thicker by this much, on the inside. */
    lidRimBand: number;
    hingePinDiameter: number;
    hingeKnuckleDiameter: number;
    hingeKnuckleWidth: number;
    /** Gap around every moving hinge surface, and between the two rims. */
    hingeGap: number;
    /** From the end of the box to the middle of each hinge. */
    hingeInset: number;
    /** Plastic around the latch magnet, and under it at the lip's thinnest point. */
    latchWall: number;
    latchFloor: number;
    /** The lid's lip sticks out this much further than the base's, to lift it by. */
    latchThumb: number;
    bedSize: number;
    bedMargin: number;
    /** Only in the open version: hexagon windows, and short fins instead of full ones. */
    mesh?: MeshGeometry;
  };
};
type MeshGeometry = {
  /** Slope of the flanks. Above 63° the slicer does not slow down for overhangs. */
  flankDegrees: number;
  /** The solid strip reaches this far past where a disc pushed to one side still stands. */
  floorStrip: number;
  /** Solid edge around the windows, and from the rim to the windows in each wall. */
  edge: number;
  baseRimBand: number;
  lidRimBand: number;
  endRimBand: number;
  /** The upper fins reach this far below the rim. */
  rimFinHeight: number;
  /** The lower fins stand on the floor, end at this angle and flare out at the top. */
  floorFinDegrees: number;
  floorFinFlare: number;
};
type Box = SandpaperBoxModelDefinition;

const SEGMENTS = 192;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Slots that fit, leaving at least one pitch before each end wall. */
function countSlots(params: ModelParams) {
  const inner = getParam(params, "length") - 2 * getParam(params, "wallThickness");
  return Math.max(1, Math.floor(inner / getParam(params, "slotPitch") + 1e-6) - 1);
}

export const countDividers = (params: ModelParams) => Math.round(getParam(params, "dividerCount"));

/**
 * One slot per divider, in order and never shared. `anchor` is the divider
 * that was just moved: it stays and pushes its neighbors along.
 */
export function resolveDividerSlots(params: ModelParams, anchor = 0) {
  const count = countDividers(params);
  const last = countSlots(params);
  const slots = Array.from({ length: count }, (_, i) =>
    Math.min(last - (count - 1 - i), Math.max(i + 1, Math.round(getParam(params, DIVIDER_SLOT_KEYS[i])))),
  );
  const start = Math.min(anchor, count - 1);
  for (let i = start + 1; i < count; i += 1) slots[i] = Math.max(slots[i], slots[i - 1] + 1);
  for (let i = start - 1; i >= 0; i -= 1) slots[i] = Math.min(slots[i], slots[i + 1] - 1);
  return slots;
}

export function getSandpaperBoxSpec(params: ModelParams, { geometry }: Box) {
  const discRadius = getParam(params, "discDiameter") / 2;
  const length = getParam(params, "length");
  const wall = getParam(params, "wallThickness");
  const pitch = getParam(params, "slotPitch");
  const dividerThickness = getParam(params, "dividerThickness");
  /** Inner face of the ribs, which is also the floor the discs stand on. */
  const ribRadius = discRadius + getParam(params, "discGap");
  const slotRadius = ribRadius + getParam(params, "ribDepth");
  const outerRadius = slotRadius + wall;
  const slotWidth = dividerThickness + getParam(params, "slotClearance");
  const slotCount = countSlots(params);
  const slotX = (slot: number) => (slot - (slotCount + 1) / 2) * pitch;
  const dividerXs = resolveDividerSlots(params).map(slotX);
  const innerHalf = length / 2 - wall;
  const edges = [-innerHalf, ...dividerXs.flatMap((x) => [x - dividerThickness / 2, x + dividerThickness / 2]), innerHalf];
  const compartments = Array.from({ length: dividerXs.length + 1 }, (_, i) => ({
    start: edges[2 * i],
    width: edges[2 * i + 1] - edges[2 * i],
  }));
  const hinged = getParam(params, "hingeMounts") >= 0.5;
  const knuckleRadius = geometry.hingeKnuckleDiameter / 2;
  const hingeY = outerRadius + knuckleRadius + geometry.hingeGap;
  const latch = hinged && getParam(params, "magnetLatch") >= 0.5 ? getLatch(params, geometry, outerRadius) : null;
  const maxY = hinged ? hingeY + knuckleRadius : outerRadius;
  return {
    discRadius,
    length,
    wall,
    pitch,
    flank: geometry.mesh?.flankDegrees ?? 45,
    /** Window width across the flats and the web between windows. 0 is a solid shell. */
    meshCell: geometry.mesh ? getParam(params, "meshCell") : 0,
    meshWeb: geometry.mesh ? getParam(params, "meshWeb") : 0,
    innerHalf,
    ribRadius,
    slotRadius,
    outerRadius,
    /** Base height. The cylinder's axis is level with the rim. The floor is one wall thick. */
    rim: ribRadius + wall,
    slotWidth,
    ribWidth: pitch - slotWidth,
    slotCount,
    slotX,
    dividerThickness,
    dividerXs,
    dividerRadius: ribRadius - geometry.dividerEdgeGap,
    dividerRise: getParam(params, "dividerRise"),
    /** Without rails under the slots, a divider stands this much lower, on the floor. */
    dividerSink: geometry.mesh ? geometry.dividerEdgeGap : 0,
    compartments,
    hinged,
    knuckleRadius,
    hingeY,
    hingeZ: ribRadius + wall + geometry.hingeGap / 2,
    hingeXs: [-1, 1].map((side) => side * (length / 2 - geometry.hingeInset)),
    latch,
    minY: latch ? latch.tipY : -outerRadius,
    maxY,
    width: maxY - (latch ? latch.tipY : -outerRadius),
  };
}

/** One magnet in a lip on the front of each half, opposite the hinge. */
function getLatch(params: ModelParams, geometry: Box["geometry"], outerRadius: number) {
  const diameter = getParam(params, "magnetDiameter");
  const height = getParam(params, "magnetThickness");
  const magnet = { id: 0, label: "Latch magnet", kind: "magnet", diameter, height } satisfies Hardware;
  const pocketRadius = (diameter + STARTING_GAP.magnet) / 2;
  const lipRadius = pocketRadius + geometry.latchWall;
  const centerY = -(outerRadius + pocketRadius + 0.4);
  return {
    magnet,
    lipRadius,
    centerY,
    tipY: centerY - lipRadius,
    thickness: getPocketDepth(magnet) + geometry.latchFloor,
  };
}
export type Spec = ReturnType<typeof getSandpaperBoxSpec>;

/** Cross-section frame: u across, v up, extruded along the cylinder. */
export const profileFrame = (z: number, x = 0, y = 0): Frame => ({
  origin: [x, y, z],
  u: [0, 1, 0],
  v: [0, 0, 1],
  w: [1, 0, 0],
});

/** Points on an arc, by degrees from straight down (+90 is the hinge side). */
export function arc(radius: number, from: number, to: number): Vec2[] {
  const steps = Math.max(1, Math.ceil((Math.abs(to - from) / 360) * SEGMENTS));
  return Array.from({ length: steps + 1 }, (_, i): Vec2 => {
    const angle = radians(from + ((to - from) * i) / steps);
    return [radius * Math.sin(angle), -radius * Math.cos(angle)];
  });
}

export const mirror = (outline: Vec2[]) => outline.map(([y, z]): Vec2 => [-y, z]).reverse();

/**
 * Half of the cross-section, opening up: round above the flank angle, then
 * straight flanks to a flat foot, so it cannot roll or overhang. Used inside
 * and out, which keeps the shell one wall thick.
 */
export function halfOutline(radius: number, foot: number, flank: number): Vec2[] {
  const reach = footReach(radius, foot, flank);
  return [...arc(radius, -90, -flank), [-reach, -foot], [reach, -foot], ...arc(radius, flank, 90)];
}

/** Half-width of the flat foot. */
const footReach = (radius: number, foot: number, flank: number) =>
  flank === 45 ? Math.SQRT2 * radius - foot : (radius - foot * Math.cos(radians(flank))) / Math.sin(radians(flank));

/**
 * The slots: a pair of fins for each one on both side walls, joined at the rim
 * by a cap that keeps a divider out of the gaps between slots.
 */
function buildGuides(
  scope: CsgScope,
  spec: Spec,
  geometry: Box["geometry"],
  slots: { x: number; width: number }[],
  length: number,
) {
  const { ribRadius, slotRadius, wall, pitch } = spec;
  const start = geometry.smoothFloorDegrees;
  const outer = slotRadius + wall / 2;
  const frame = profileFrame(spec.rim);
  const plan: Frame = { origin: [0, 0, spec.rim], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
  const both = (outline: Vec2[], from: number, to: number) =>
    [outline, mirror(outline)].map((side) => extrudeInFrame(scope, frame, side, from, to));
  const { mesh } = geometry;
  const fin: Vec2[] = mesh
    ? rimFin(spec, mesh)
    : [...arc(ribRadius, start, 90), ...intoWall(outer, 90, start, spec.flank)];
  // 45° underneath, so it prints without support.
  const cap: Vec2[] = [[ribRadius, -1.5], [outer, -1.5 - (outer - ribRadius)], [outer, 0], [ribRadius, 0]];
  const mouth = (sign: number, reach: number): Vec2[] =>
    [[-reach, ribRadius - 1], [reach, ribRadius - 1], [reach, slotRadius], [-reach, slotRadius]].map(
      ([dx, y]): Vec2 => [dx, sign * y],
    );
  const added = both(cap, -length / 2, length / 2);
  const cutters: Manifold[] = [];
  for (const { x, width } of slots) {
    const half = width / 2;
    const rib = pitch - width;
    const thickness = rib < 2 * geometry.finThickness + 1.2 ? rib / 2 + 0.01 : geometry.finThickness;
    added.push(...both(fin, x - half - thickness, x - half), ...both(fin, x + half, x + half + thickness));
    if (mesh) {
      const flare = Math.min(mesh.floorFinFlare, rib / 2 - thickness);
      for (const side of [-1, 1]) {
        const from = side > 0 ? x + half : x - half - thickness;
        added.push(...both(floorFin(spec, mesh, start), from, from + thickness).map((part) => flareTop(scope, part, side * flare, spec, mesh)));
      }
    }
    for (const sign of [-1, 1]) {
      const slot = hullInFrame(scope, plan, [
        { outline: mouth(sign, half), w: -spec.rim / 2 },
        { outline: mouth(sign, half), w: -geometry.leadInDepth },
        { outline: mouth(sign, half), w: 1 },
      ]);
      const flare = hullInFrame(scope, plan, [
        { outline: mouth(sign, half), w: -geometry.leadInDepth },
        { outline: mouth(sign, half + geometry.leadInWidth), w: 0 },
        { outline: mouth(sign, half + geometry.leadInWidth), w: 1 },
      ]);
      cutters.push(scope.track(slot.translate(x, 0, 0)), scope.track(flare.translate(x, 0, 0)));
    }
  }
  return subtractAll(scope, unionAll(scope, added), cutters);
}

/** The open version's upper fin: short, and 45° underneath. */
function rimFin({ ribRadius, slotRadius, wall }: Spec, { rimFinHeight }: MeshGeometry): Vec2[] {
  const outer = slotRadius + wall / 2;
  const below = (depth: number, radius: number) => 90 - (Math.asin(depth / radius) * 180) / Math.PI;
  return [
    ...arc(ribRadius, below(rimFinHeight, ribRadius), 90),
    ...arc(outer, 90, below(rimFinHeight + outer - ribRadius, outer)),
  ];
}

/** The open version's lower fin, standing in the corner of the floor outside the disc space. */
function floorFin({ ribRadius, slotRadius, wall, flank }: Spec, mesh: MeshGeometry, start: number): Vec2[] {
  const outer = slotRadius + wall / 2;
  const floor = -(ribRadius + wall / 2);
  const edge = arc(ribRadius, start, mesh.floorFinDegrees);
  return [
    ...edge,
    intoWall(outer, 90, mesh.floorFinDegrees, flank).pop()!,
    [footReach(outer, -floor, flank), floor],
    [edge[0][0], floor],
  ];
}

const FLARE_HEIGHT = 5;

/** Leans the top of a lower fin away from its slot, to catch a divider that comes down at a slant. */
function flareTop(scope: CsgScope, fin: Manifold, by: number, { rim, ribRadius }: Spec, mesh: MeshGeometry) {
  const from = rim - ribRadius * Math.cos(radians(mesh.floorFinDegrees)) - FLARE_HEIGHT;
  const [top, rest] = fin.splitByPlane([0, 0, 1], from).map((part) => scope.track(part));
  const slope = by / FLARE_HEIGHT;
  return unionAll(scope, [rest, scope.track(top.transform([1, 0, 0, 0, 0, 1, 0, 0, slope, 0, 1, 0, -slope * from, 0, 0, 1]))]);
}

/** The wall's own curve between two angles on one side: round, then the flank. */
export function intoWall(radius: number, from: number, to: number, flank: number): Vec2[] {
  const onFlank = (degrees: number): Vec2 => {
    const reach = radius / Math.cos(radians(flank - degrees));
    return [reach * Math.sin(radians(degrees)), -reach * Math.cos(radians(degrees))];
  };
  return to < flank ? [...arc(radius, from, flank), onFlank(to)] : arc(radius, from, to);
}

/** A low rail along each side, just below the slots. The dividers' ears rest on it. */
function buildRails(scope: CsgScope, spec: Spec, geometry: Box["geometry"], length: number) {
  const { ribRadius, slotRadius, wall } = spec;
  const top = geometry.smoothFloorDegrees;
  const bottom = top - (geometry.finThickness / ribRadius) * (180 / Math.PI);
  const outer = slotRadius + wall / 2;
  const [high, low] = [top, bottom].map((degrees) => intoWall(outer, 90, degrees, spec.flank).pop()!);
  const outline: Vec2[] = [...arc(ribRadius, bottom, top), high, low];
  return [outline, mirror(outline)].map((side) =>
    extrudeInFrame(scope, profileFrame(spec.rim), side, -length / 2, length / 2),
  );
}

function buildShell(scope: CsgScope, spec: Spec, length: number) {
  return extrudeInFrame(scope, profileFrame(spec.rim), halfOutline(spec.outerRadius, spec.rim, spec.flank), -length / 2, length / 2);
}

/** Everything inside the shell, past the rim. */
function buildCavity(scope: CsgScope, spec: Spec, length: number) {
  const { slotRadius, ribRadius } = spec;
  const outline: Vec2[] = [...halfOutline(slotRadius, ribRadius, spec.flank), [slotRadius, 1], [-slotRadius, 1]];
  return extrudeInFrame(scope, profileFrame(spec.rim), outline, -length / 2, length / 2);
}

/** A thicker rim along the lid's long edges, on a 45° slope so it prints. */
function buildLidRim(scope: CsgScope, spec: Spec, { lidRimBand: band }: Box["geometry"], length: number) {
  const [inner, outer] = [spec.slotRadius - band, spec.slotRadius + spec.wall / 2];
  const outline: Vec2[] = [[inner, -3], [outer, -3 - (outer - inner)], [outer, 0], [inner, 0]];
  return [outline, mirror(outline)].map((side) =>
    extrudeInFrame(scope, profileFrame(spec.rim), side, -length / 2, length / 2),
  );
}

/**
 * One half shell, opening up. The lid is the same shell without slots and with
 * its hinge knuckles in the gaps of the base's.
 */
function buildHalf(scope: CsgScope, spec: Spec, { geometry }: Box, half: "base" | "lid"): Manifold {
  const inner = 2 * spec.innerHalf;
  const shell = subtractAll(scope, buildShell(scope, spec, spec.length), [
    buildCavity(scope, spec, inner),
    ...(geometry.mesh ? buildWindows(scope, spec, geometry, geometry.mesh, half) : []),
  ]);
  const slots = Array.from({ length: spec.slotCount }, (_, i) => ({ x: spec.slotX(i + 1), width: spec.slotWidth }));
  const inside = half === "base"
    ? [
        buildGuides(scope, spec, geometry, slots, inner + 0.5),
        // Without rails, dividers stand on the floor strip.
        ...(geometry.mesh ? [] : buildRails(scope, spec, geometry, inner + 0.5)),
      ]
    : buildLidRim(scope, spec, geometry, inner + 0.5);
  const body = unionAll(scope, [shell, ...inside]);
  const lipped = spec.latch ? addLatch(scope, spec, spec.latch, geometry, body, half) : body;
  return spec.hinged ? addHinge(scope, spec, geometry, lipped, half) : lipped;
}

type Strip = { width: number; top: number; bottom: number };
type Cell = { u: number; outline: Vec2[] };

/**
 * Hexagon windows that fill a strip, points up, with 45° sides to the points
 * so they print without support. Cells stretch a little in both directions to
 * come out even, with a web rather than a window in the middle.
 */
function hexagons({ width, top, bottom }: Strip, { meshCell, meshWeb: web }: Spec): Cell[] {
  const height = top - bottom;
  let columns = Math.max(2, 2 * Math.round((width + web) / (meshCell + web) / 2));
  // A window this low needs to be narrower than it is tall.
  while ((width + web) / columns - web > height) columns += 2;
  const pitch = (width + web) / columns;
  const size = pitch - web;
  // The sloped sides of two rows are one web apart.
  const nest = size / 2 + (Math.SQRT2 - 0.5) * web;
  const sideFor = (rows: number) => (height - size - (rows - 1) * nest) / rows;
  const rows = Math.max(1, Math.round((height - size + nest) / (0.6 * size + nest)));
  const side = sideFor(rows);
  if (size < 4 || side < 0) return [];
  return Array.from({ length: rows }, (_, row) => {
    const middle = top - size / 2 - side / 2 - row * (side + nest);
    const count = row % 2 ? columns - 1 : columns;
    return Array.from({ length: count }, (_, i): Cell => {
      const u = (i - (count - 1) / 2) * pitch;
      const [x, y] = [size / 2, side / 2];
      const points: Vec2[] = [[0, y + x], [-x, y], [-x, -y], [0, -y - x], [x, -y], [x, y]];
      return { u, outline: points.map(([a, b]): Vec2 => [u + a, middle + b]) };
    });
  }).flat();
}

/** Cutters for the hexagon windows in the floor, both side walls and both ends. */
function buildWindows(scope: CsgScope, spec: Spec, geometry: Box["geometry"], mesh: MeshGeometry, half: "base" | "lid") {
  const { rim, outerRadius, slotRadius, ribRadius, innerHalf, wall, flank, length, latch } = spec;
  const width = 2 * (innerHalf - mesh.edge);
  const top = rim - (half === "base" ? mesh.baseRimBand : mesh.lidRimBand);
  const foot = footReach(slotRadius, ribRadius, flank) - mesh.edge;
  const cutters: Manifold[] = [];

  // Floor: both sides of the strip the discs stand on, clear of the lower fins.
  const finStart = ribRadius * Math.sin(radians(geometry.smoothFloorDegrees)) - 1;
  const plan: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
  for (const { outline } of hexagons({ width, top: half === "base" ? Math.min(foot, finStart) : foot, bottom: ribRadius - spec.discRadius + mesh.floorStrip }, spec)) {
    cutters.push(...[outline, mirrorV(outline)].map((cell) => extrudeInFrame(scope, plan, cell, -1, wall + 0.5)));
  }

  // Sides, cut straight across so every layer of a web has the same width.
  const bottom = half === "base" ? rim - ribRadius * Math.cos(radians(mesh.floorFinDegrees)) : wall + mesh.edge;
  const hinges = spec.hinged ? spec.hingeXs : [];
  const hingeDepth = Math.SQRT2 * spec.knuckleRadius + spec.hingeY - outerRadius + 3;
  const pads = {
    [-1]: latch ? [{ x: 0, reach: latch.lipRadius + 6, low: rim - latchDrop(spec, latch, geometry, half) - 2 }] : [],
    1: hinges.map((x) => ({ x, reach: 1.5 * geometry.hingeKnuckleWidth + geometry.hingeGap + 1, low: rim - hingeDepth })),
  };
  for (const side of [-1, 1] as const) {
    const frame: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], w: [0, side, 0] };
    for (const { u, outline } of hexagons({ width, top, bottom }, spec)) {
      const peak = outline[0][1];
      // Lower a window under a hinge or the magnet lip. Its roof falls away at 45°.
      const limit = Math.min(peak, ...pads[side].map(({ x, reach, low }) => low + Math.max(0, Math.abs(u - x) - reach)));
      const half = outline[5][0] - u;
      const shoulder = limit - half;
      const floor = outline[2][1];
      if (shoulder < floor) continue;
      const lowered = outline.map(([a, b], i): Vec2 => [a, i === 0 ? limit : i === 1 || i === 5 ? shoulder : b]);
      cutters.push(extrudeInFrame(scope, frame, lowered, 20, 2 * outerRadius));
    }
  }

  // Ends, trimmed to the curve of the walls. Only the bottoms get trimmed.
  const inside = extrudeInFrame(scope, profileFrame(rim), halfOutline(slotRadius - mesh.edge, ribRadius - mesh.edge, flank), -length, length);
  const ends = hexagons({ width: 2 * (slotRadius - mesh.edge), top: rim - mesh.endRimBand, bottom: wall + mesh.edge }, spec)
    .map(({ outline }) => extrudeInFrame(scope, profileFrame(0), outline, -length, length));
  if (ends.length) cutters.push(scope.track(unionAll(scope, ends).intersect(inside)));
  return cutters;
}

const mirrorV = (outline: Vec2[]) => outline.map(([u, v]): Vec2 => [u, -v]).reverse();

/** A lip at the front rim with a magnet pocket in its top, on a 45° web. */
function addLatch(
  scope: CsgScope,
  spec: Spec,
  latch: NonNullable<Spec["latch"]>,
  geometry: Box["geometry"],
  body: Manifold,
  half: "base" | "lid",
) {
  const { outerRadius, rim, length } = spec;
  const { lipRadius, centerY, thickness, magnet } = latch;
  const thumb = half === "lid" ? geometry.latchThumb : 0;
  const plan: Frame = { origin: [0, 0, rim], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
  const drop = latchDrop(spec, latch, geometry, half);
  const root = lipRadius + 5;
  const top: Vec2[] = [
    [root, -outerRadius + 0.8],
    [-root, -outerRadius + 0.8],
    ...Array.from({ length: 49 }, (_, i): Vec2 => {
      const angle = Math.PI * (1 + i / 48);
      return [lipRadius * Math.cos(angle), centerY - thumb + lipRadius * Math.sin(angle)];
    }),
  ];
  const webY = -Math.sqrt(outerRadius ** 2 - drop ** 2) + 0.8;
  const foot: Vec2[] = [[root, webY + 0.1], [-root, webY + 0.1], [-root, webY], [root, webY]];
  const lip = hullInFrame(scope, plan, [
    { outline: top, w: 0 },
    { outline: top, w: -thickness },
    { outline: foot, w: -drop },
  ]);
  const pocket = hardwarePocket(scope, { ...plan, origin: [0, centerY, rim] }, magnet, { through: length });
  return subtractAll(scope, unionAll(scope, [body, subtractAll(scope, lip, [buildCore(scope, spec)])]), pocket);
}

/** Down the lip's web at 45° to where it is safely inside the curving wall. */
function latchDrop({ outerRadius }: Spec, latch: NonNullable<Spec["latch"]>, geometry: Box["geometry"], half: "base" | "lid") {
  const { lipRadius, centerY, thickness } = latch;
  const reach = lipRadius + (half === "lid" ? geometry.latchThumb : 0) - centerY;
  let drop = thickness;
  while (reach - (drop - thickness) > Math.sqrt(outerRadius ** 2 - drop ** 2) - 0.8) drop += 0.25;
  return drop;
}

/** Just the two lips, cut off flat below the pocket, to try the magnets in. */
export function createSandpaperBoxLatchTestGeometries(params: ModelParams, model: Box) {
  const spec = getSandpaperBoxSpec(params, model);
  const { latch, outerRadius, rim } = spec;
  if (!latch) return [];
  return (["base", "lid"] as const).map((half) =>
    withCsg((csg, scope) => {
      const reach = 2 * latch.lipRadius + model.geometry.latchThumb + 4;
      const box = scope.track(csg.Manifold.cube([2 * latch.lipRadius + 10, reach, latch.thickness]));
      const keep = scope.track(box.translate(-latch.lipRadius - 5, -outerRadius - reach + 2, rim - latch.thickness));
      const piece = scope.track(buildHalf(scope, spec, model, half).intersect(keep));
      return {
        key: `latch-${half}`,
        geometry: manifoldToGeometry(scope.track(piece.translate(0, outerRadius, latch.thickness - rim))),
      };
    }),
  );
}

/** Both magnets where they sit in the closed box: the base's, then the lid's. */
export function createSandpaperBoxPlacedMagnets(params: ModelParams, model: Box, openDegrees = 0) {
  const spec = getSandpaperBoxSpec(params, model);
  const { latch, rim } = spec;
  if (!latch) return [];
  return ["base", "lid"].map((half) =>
    withCsg((csg, scope) => {
      const { diameter, height } = latch.magnet;
      const magnet = scope.track(csg.Manifold.cylinder(height, diameter / 2, diameter / 2, 48));
      const seated = scope.track(magnet.translate(0, latch.centerY, rim - getPocketDepth(latch.magnet)));
      return manifoldToGeometry(half === "base" ? seated : hangLid(scope, spec, seated, openDegrees));
    }),
  );
}

/** Trims what is added outside, so it cannot reach through the thin wall. */
function buildCore(scope: CsgScope, spec: Spec) {
  const radius = spec.slotRadius + spec.wall / 2;
  // Steep flanks leave the circle high enough for a lip to reach through them.
  const outline = spec.flank === 45
    ? arc(radius, 0, 360 - 360 / SEGMENTS)
    : [...halfOutline(radius, spec.ribRadius + spec.wall / 2, spec.flank), ...arc(radius, 90, 270).slice(1, -1)];
  return extrudeInFrame(scope, profileFrame(spec.rim), outline, -spec.length, spec.length);
}

function addHinge(scope: CsgScope, spec: Spec, geometry: Box["geometry"], body: Manifold, half: "base" | "lid") {
  const { hingeY, hingeZ, knuckleRadius: radius, outerRadius, rim } = spec;
  const width = geometry.hingeKnuckleWidth;
  const offsets = half === "base" ? [-1, 1] : [0];
  const circle = (r: number): Vec2[] =>
    Array.from({ length: 48 }, (_, i): Vec2 => {
      const angle = (i * Math.PI) / 24;
      return [hingeY + r * Math.cos(angle), hingeZ - rim + r * Math.sin(angle)];
    });
  const frame = profileFrame(rim);
  // A 45° web carries each knuckle from the wall, below the rim only, so the
  // other half's rim has room above it.
  const wallY = outerRadius - 1.5;
  const webDrop = Math.SQRT2 * radius + hingeY - wallY;
  const knuckles = spec.hingeXs.flatMap((center) =>
    offsets.flatMap((offset) => {
      const middle = center + offset * (width + geometry.hingeGap);
      const [from, to] = [middle - width / 2, middle + width / 2];
      const lower = circle(radius).filter(([, z]) => z <= 0);
      return [
        extrudeInFrame(scope, frame, circle(radius), from, to),
        hullInFrame(scope, frame, [from, to].map((w) => ({
          outline: [...lower, [wallY, 0] as Vec2, [wallY, -webDrop] as Vec2],
          w,
        }))),
      ];
    }),
  );
  const pin = extrudeInFrame(scope, frame, circle(geometry.hingePinDiameter / 2), -spec.length, spec.length);
  const outside = subtractAll(scope, unionAll(scope, knuckles), [buildCore(scope, spec)]);
  return subtractAll(scope, unionAll(scope, [body, outside]), [pin]);
}

/** Divider outline in the cross-section, centered on the cylinder's axis. */
export function dividerSection(scope: CsgScope, spec: Spec, { geometry }: Box): CrossSection {
  const { CrossSection } = getCsg();
  const radius = spec.dividerRadius;
  const disc = scope.track(new CrossSection([arc(radius, 0, 360 - 360 / SEGMENTS)]));
  const below = scope.track(
    new CrossSection([[[-radius - 1, -radius - 1], [radius + 1, -radius - 1], [radius + 1, spec.dividerRise], [-radius - 1, spec.dividerRise]]]),
  );
  const cut = scope.track(disc.intersect(below));
  const corner = geometry.dividerCornerRadius;
  const face = scope.track(scope.track(cut.offset(-corner, "Round", 2, 96)).offset(corner, "Round", 2, 96));
  const earRadius = spec.slotRadius - geometry.earGap;
  const start = geometry.smoothFloorDegrees + (geometry.earRestGap / spec.slotRadius) * (180 / Math.PI);
  // Cut the ear off level below the rim.
  const end = 90 - (Math.asin(geometry.earTopGap / earRadius) * 180) / Math.PI;
  const ear: Vec2[] = [...arc(earRadius, start, end), [radius - 2, -geometry.earTopGap], ...arc(radius - 2, end, start)];
  const ears = scope.track(new CrossSection([ear, mirror(ear)]));
  return scope.track(face.add(ears));
}

export function placeDivider(scope: CsgScope, spec: Spec, model: Box, frame: Frame) {
  const plate = scope.track(getCsg().Manifold.extrude(dividerSection(scope, spec, model), spec.dividerThickness));
  return scope.track(plate.transform(frameMatrix(frame)));
}

export function createSandpaperBoxGeometry(params: ModelParams, model: Box) {
  return withCsg((_csg, scope) =>
    manifoldToGeometry(buildHalf(scope, getSandpaperBoxSpec(params, model), model, "base")),
  );
}

/** One divider, flat on the plate. */
export function createSandpaperBoxDividerGeometry(params: ModelParams, model: Box) {
  const spec = getSandpaperBoxSpec(params, model);
  const middle = (Math.min(spec.dividerRise, spec.dividerRadius) - spec.dividerRadius) / 2;
  return withCsg((_csg, scope) =>
    manifoldToGeometry(
      placeDivider(scope, spec, model, { origin: [0, -middle, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] }),
    ),
  );
}

export function createSandpaperBoxPartGeometries(params: ModelParams, model: Box) {
  return [
    { key: "base", geometry: createSandpaperBoxGeometry(params, model), quantity: 1 },
    { key: "divider", geometry: createSandpaperBoxDividerGeometry(params, model), quantity: countDividers(params) },
  ];
}

const TEST_PITCH = 14;

/**
 * The three slots of the test prints. Each mark keeps its clearance whatever
 * the box is set to, so a printed test piece never changes meaning.
 */
export const sandpaperBoxTestSlots = [
  { x: -TEST_PITCH, notches: 1, clearance: 0.4 },
  { x: 0, notches: 2, clearance: 0.6 },
  { x: TEST_PITCH, notches: 3, clearance: 0.8 },
];

/** One hinge, in the middle of the slice. */
const fitTestSpec = (spec: Spec): Spec => ({ ...spec, pitch: TEST_PITCH, length: 3 * TEST_PITCH, hingeXs: [0] });

/**
 * A short, open-ended slice of the base with one hinge, for trying a divider,
 * some discs and the lid first. Notches in the front rim number the slots,
 * tightest first.
 */
export function createSandpaperBoxFitTestGeometry(params: ModelParams, model: Box) {
  return withCsg((_csg, scope) => manifoldToGeometry(buildBaseSlice(scope, params, model)));
}

function buildBaseSlice(scope: CsgScope, params: ModelParams, model: Box) {
  const csg = getCsg();
  const { geometry } = model;
  const spec = fitTestSpec(getSandpaperBoxSpec(params, model));
  const shell = subtractAll(scope, buildShell(scope, spec, spec.length), [buildCavity(scope, spec, 2 * spec.length)]);
  const slots = sandpaperBoxTestSlots.map(({ x, clearance }) => ({ x, width: spec.dividerThickness + clearance }));
  const notches = sandpaperBoxTestSlots.flatMap(({ x, notches: count }) =>
    Array.from({ length: count }, (_, i) => {
      const notch = scope.track(csg.Manifold.cube([1.4, 2, 10], true));
      return scope.track(notch.translate(x + (i - (count - 1) / 2) * 3, -spec.outerRadius, spec.rim));
    }),
  );
  const body = subtractAll(
    scope,
    unionAll(scope, [shell, buildGuides(scope, spec, geometry, slots, spec.length), ...buildRails(scope, spec, geometry, spec.length)]),
    notches,
  );
  return spec.hinged ? addHinge(scope, spec, geometry, body, "base") : body;
}

/**
 * The matching slice of the lid. Without `openDegrees` it is in print
 * position, opening up; with it, it hangs on the hinge of the test slice.
 */
export function createSandpaperBoxLidTestGeometry(params: ModelParams, model: Box, openDegrees?: number) {
  const spec = fitTestSpec(getSandpaperBoxSpec(params, model));
  return withCsg((_csg, scope) => {
    const half = buildLidSlice(scope, spec, model);
    return manifoldToGeometry(openDegrees === undefined ? half : hangLid(scope, spec, half, openDegrees));
  });
}

function buildLidSlice(scope: CsgScope, spec: Spec, model: Box) {
  const shell = subtractAll(scope, buildShell(scope, spec, spec.length), [buildCavity(scope, spec, 2 * spec.length)]);
  const body = unionAll(scope, [shell, ...buildLidRim(scope, spec, model.geometry, spec.length)]);
  return spec.hinged ? addHinge(scope, spec, model.geometry, body, "lid") : body;
}

/** How much of the wall below the rim the quick test keeps. */
const QUICK_DEPTH = 30;
const QUICK_FOOT = 1.2;

/**
 * The smallest useful test: only the hinge-side rim of both slices, each on a
 * thin foot, and a piece of divider. It tries the slots and hinge, not the
 * disc room. `placed` keeps the pieces where they belong in the box.
 */
export function createSandpaperBoxQuickTestGeometries(params: ModelParams, model: Box, placed = false) {
  const spec = fitTestSpec(getSandpaperBoxSpec(params, model));
  const { outerRadius, rim, length } = spec;
  const floor = rim - QUICK_DEPTH;
  return withCsg((csg, scope) => {
    const block = (min: [number, number, number], max: [number, number, number]) => {
      const cube = scope.track(csg.Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]]));
      return scope.track(cube.translate(...min));
    };
    const wallY = Math.sqrt(outerRadius ** 2 - QUICK_DEPTH ** 2);
    // The same numbering as the fit test, cut into the foot under each slot.
    const marks = sandpaperBoxTestSlots.flatMap(({ x, notches }) =>
      Array.from({ length: notches }, (_, i) => {
        const at = x + (i - (notches - 1) / 2) * 3;
        return block([at - 0.7, wallY - 16, floor - 1], [at + 0.7, wallY - 11, floor + QUICK_FOOT + 1]);
      }),
    );
    const rimOnly = (slice: Manifold, cuts: Manifold[] = []) => {
      const kept = scope.track(slice.intersect(block([-length, 0, floor], [length, 2 * outerRadius, 2 * rim])));
      const foot = block([-length / 2, wallY - 15, floor], [length / 2, wallY + 3, floor + QUICK_FOOT]);
      const piece = unionAll(scope, [kept, subtractAll(scope, foot, cuts)]);
      return placed ? piece : scope.track(piece.translate(0, -wallY, -floor));
    };
    // Cut from a whole divider, standing on the foot, with room to hold it.
    const top = Math.min(spec.dividerRise, 15);
    const inner = spec.ribRadius - 35;
    const frame = placed
      ? profileFrame(rim, -spec.dividerThickness / 2)
      : { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] } satisfies Frame;
    const keep = placed
      ? block([-5, inner, floor + QUICK_FOOT + 0.2], [5, 2 * outerRadius, rim + top])
      : block([inner, QUICK_FOOT + 0.2 - QUICK_DEPTH, -1], [2 * outerRadius, top, 10]);
    const chip = scope.track(placeDivider(scope, spec, model, frame).intersect(keep));
    return [
      { key: "quick-base", geometry: manifoldToGeometry(rimOnly(buildBaseSlice(scope, params, model), marks)) },
      { key: "quick-lid", geometry: manifoldToGeometry(rimOnly(buildLidSlice(scope, spec, model))) },
      { key: "quick-divider", geometry: manifoldToGeometry(placed ? chip : scope.track(chip.translate(-outerRadius, 0, 0))) },
    ];
  });
}

/** Snap pin sizes to try. Each mark keeps its diameter, as with the slots. */
export const sandpaperBoxPinSizes = [
  { key: "pin-1", notches: 1, diameter: 2.8 },
  { key: "pin-2", notches: 2, diameter: 3.0 },
  { key: "pin-3", notches: 3, diameter: 3.2 },
];

/** Printed snap pin, in mm. Its two prongs close by `flex` each to pass the hole. */
export const sandpaperBoxPin = {
  headWidth: 7,
  headLength: 2,
  /** End play between the head and the barbs, beyond the three knuckles. */
  play: 0.4,
  barbDiameter: 3.2,
  barbLength: 4,
  flex: 0.5,
  slit: 14,
  /** The flat it prints on is this far below its center. */
  flat: 0.9,
};

export const pinGrip = (geometry: Box["geometry"]) =>
  3 * geometry.hingeKnuckleWidth + 2 * geometry.hingeGap + sandpaperBoxPin.play;

/**
 * A snap pin that replaces a metal hinge pin, lying on its flat with the
 * layers along its length. The barbs spring out past the far knuckle; squeeze
 * them to take the pin out. X is 0 at the near knuckle's outer face.
 */
export function buildPin(scope: CsgScope, geometry: Box["geometry"], diameter: number, notches = 0) {
  const csg = getCsg();
  const { headWidth, headLength, barbDiameter, barbLength, flex, slit, flat } = sandpaperBoxPin;
  const grip = pinGrip(geometry);
  const along: Frame = { origin: [0, 0, flat], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] };
  // Coarser than the box: finer facets leave slivers on a part this small.
  const circle = (r: number, y = 0) =>
    Array.from({ length: 48 }, (_, i): Vec2 => [y + r * Math.sin((i * Math.PI) / 24), r * Math.cos((i * Math.PI) / 24)]);
  const block = (x0: number, x1: number, y0: number, y1: number, z0 = -5, z1 = 10) =>
    scope.track(scope.track(csg.Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate(x0, y0, z0));
  const shank = extrudeInFrame(scope, along, circle(diameter / 2), -headLength / 2, grip + 0.5);
  const gap = [
    block(grip - slit, grip + barbLength + 1, -flex, flex),
    scope.track(scope.track(csg.Manifold.cylinder(20, flex, flex, 24, true)).translate(grip - slit, 0, 0)),
  ];
  const barbs = [-1, 1].map((side) => {
    const barb = hullInFrame(scope, along, [
      { outline: circle(barbDiameter / 2, side * flex), w: grip },
      { outline: circle(barbDiameter / 2, side * flex), w: grip + 1 },
      { outline: circle(0.9, side * flex), w: grip + barbLength },
    ]);
    return scope.track(barb.intersect(side > 0 ? block(0, 99, 0, 9) : block(0, 99, -9, 0)));
  });
  const head = block(-headLength, 0, -headWidth / 2, headWidth / 2, 0, flat + 1.5);
  const marks = Array.from({ length: notches }, (_, i) => {
    const y = (i - (notches - 1) / 2) * 2;
    return block(-headLength - 1, -headLength + 0.8, y - 0.5, y + 0.5);
  });
  return subtractAll(scope, unionAll(scope, [shank, head, ...barbs]), [...gap, ...marks, block(-9, 99, -9, 9, -5, 0)]);
}

/** The three marked pins of the pin test. */
export function createSandpaperBoxPinGeometries({ geometry }: Pick<Box, "geometry">) {
  return sandpaperBoxPinSizes.map(({ key, notches, diameter }) =>
    withCsg((_csg, scope) => ({ key, geometry: manifoldToGeometry(buildPin(scope, geometry, diameter, notches)) })),
  );
}

/** Both pins where they sit in the closed box, heads toward its ends. */
export function createSandpaperBoxPlacedPins(params: ModelParams, model: Box) {
  const spec = getSandpaperBoxSpec(params, model);
  if (!spec.hinged) return [];
  return spec.hingeXs.map((x) =>
    withCsg((_csg, scope) => {
      const pin = buildPin(scope, model.geometry, getParam(params, "snapPinDiameter"));
      const centered = scope.track(pin.translate(-pinGrip(model.geometry) / 2, 0, -sandpaperBoxPin.flat));
      const turned = x < 0 ? centered : scope.track(centered.rotate(0, 0, 180));
      return manifoldToGeometry(scope.track(turned.translate(x, spec.hingeY, spec.hingeZ)));
    }),
  );
}

/** What a lid needs, in print position. Without hinges it is a loose cover and needs no pins. */
export function createSandpaperBoxLidPartGeometries(params: ModelParams, model: Box) {
  const spec = getSandpaperBoxSpec(params, model);
  return withCsg((_csg, scope) => [
    { key: "lid", geometry: manifoldToGeometry(buildHalf(scope, spec, model, "lid")), quantity: 1 },
    ...(spec.hinged
      ? [{
          key: "hinge-pin",
          geometry: manifoldToGeometry(buildPin(scope, model.geometry, getParam(params, "snapPinDiameter"))),
          quantity: spec.hingeXs.length,
        }]
      : []),
  ]);
}

/** Turn a lid from print position to closed, then open about the hinge pin. */
export function hangLid(scope: CsgScope, { hingeY, hingeZ }: Spec, half: Manifold, openDegrees: number) {
  const atPin = scope.track(half.translate(0, -hingeY, -hingeZ));
  const closed = scope.track(atPin.mirror([0, 0, 1]));
  const turned = scope.track(closed.rotate(-openDegrees, 0, 0));
  return scope.track(turned.translate(0, hingeY, hingeZ));
}

/** Everything the slicer can print. print.json picks what goes in a project. */
export function createSandpaperBoxPrintSet(params: ModelParams, model: Box) {
  return [
    ...createSandpaperBoxPartGeometries(params, model),
    ...createSandpaperBoxLidPartGeometries(params, model),
    { key: "fit-test", geometry: createSandpaperBoxFitTestGeometry(params, model), quantity: 1 },
    { key: "lid-test", geometry: createSandpaperBoxLidTestGeometry(params, model), quantity: 1 },
    ...createSandpaperBoxQuickTestGeometries(params, model).map((part) => ({ ...part, quantity: 1 })),
    ...createSandpaperBoxPinGeometries(model).map((part) => ({ ...part, quantity: 1 })),
    ...createSandpaperBoxLatchTestGeometries(params, model).map((part) => ({ ...part, quantity: 1 })),
  ];
}

/** The open version is the box and its lid. Its test prints are the solid box's. */
export function createSandpaperBoxMeshPrintSet(params: ModelParams, model: Box) {
  return [...createSandpaperBoxPartGeometries(params, model), ...createSandpaperBoxLidPartGeometries(params, model)];
}

/** Dividers where they sit in the box. */
export function createSandpaperBoxPlacedDividers(params: ModelParams, model: Box) {
  const spec = getSandpaperBoxSpec(params, model);
  return spec.dividerXs.map((x) =>
    withCsg((_csg, scope) =>
      manifoldToGeometry(placeDivider(scope, spec, model, profileFrame(spec.rim - spec.dividerSink, x - spec.dividerThickness / 2))),
    ),
  );
}

/** The lid, turned open about the hinge pin: 0° is closed, 180° lies on the bench. */
export function createSandpaperBoxLidGeometry(params: ModelParams, model: Box, openDegrees = 0) {
  const spec = getSandpaperBoxSpec(params, model);
  return withCsg((_csg, scope) =>
    manifoldToGeometry(hangLid(scope, spec, buildHalf(scope, spec, model, "lid"), openDegrees)),
  );
}

// Disc colors and how full each section looks. Preview only.
export const STACKS = [
  { color: "#b5533c", fill: 0.85 },
  { color: "#c9803f", fill: 0.6 },
  { color: "#d1a54a", fill: 0.8 },
  { color: "#7d9a5b", fill: 0.5 },
  { color: "#4f8a8b", fill: 0.75 },
  { color: "#5a6fa3", fill: 0.55 },
  { color: "#85608f", fill: 0.7 },
];

/** A stack of sheets as one ridged shell, without the faces hidden between them. */
export function createDiscStack(spec: Spec, start: number, sheets: number) {
  const profile = [new THREE.Vector2(0, 0)];
  for (let i = 0; i < sheets; i += 1) {
    profile.push(new THREE.Vector2(spec.discRadius, i * 1.5), new THREE.Vector2(spec.discRadius, i * 1.5 + 1));
    if (i < sheets - 1) profile.push(new THREE.Vector2(spec.discRadius - 1, i * 1.5 + 1.25));
  }
  profile.push(new THREE.Vector2(0, (sheets - 1) * 1.5 + 1));
  return new THREE.LatheGeometry(profile, 72)
    .rotateZ(-Math.PI / 2)
    .translate(start, 0, spec.rim - spec.ribRadius + spec.discRadius);
}

/** Part-way up, to stay in the picture. The real lid would swing on to the bench. */
export const LID_PREVIEW_DEGREES = 80;
export const LID_LOOK: MaterialSpec = { color: "#8fa9c4", roughness: 0.6, metalness: 0.04 };

export function createSandpaperBoxPreviewParts(
  params: ModelParams,
  model: Box,
  assemblyMode: AssemblyMode = "box",
): ScenePart[] {
  const spec = getSandpaperBoxSpec(params, model);
  const parts: ScenePart[] = createSandpaperBoxPlacedDividers(params, model).map((geometry, index) => ({
    key: `divider-${index + 1}`,
    geometry,
    material: "accent",
  }));
  // "box" is the empty box, so the ribs and slots can be seen.
  if (assemblyMode !== "box") spec.compartments.forEach(({ start, width }, index) => {
    const { color, fill } = STACKS[index % STACKS.length];
    const sheets = Math.max(1, Math.floor((width * fill) / 1.5));
    parts.push({
      key: `discs-${index + 1}`,
      geometry: createDiscStack(spec, start + 0.25, sheets),
      material: { color, roughness: 0.95, metalness: 0 },
    });
  });
  if (assemblyMode === "lid" || assemblyMode === "lid-open") {
    const open = assemblyMode === "lid-open";
    parts.push({
      key: "lid",
      geometry: createSandpaperBoxLidGeometry(params, model, open ? LID_PREVIEW_DEGREES : 0),
      // See through the closed lid to the discs.
      material: open ? LID_LOOK : { ...LID_LOOK, opacity: 0.4, depthWrite: false },
    });
    createSandpaperBoxPlacedPins(params, model).forEach((geometry, index) =>
      parts.push({ key: `hinge-pin-${index + 1}`, geometry, material: "accent" }),
    );
    createSandpaperBoxPlacedMagnets(params, model, open ? LID_PREVIEW_DEGREES : 0).forEach((geometry, index) =>
      parts.push({ key: `magnet-${index + 1}`, geometry, material: { color: "#c9ccd1", roughness: 0.3, metalness: 0.9 } }),
    );
  }
  return parts;
}

export function getSandpaperBoxDimensions(params: ModelParams, model: Box): ModelDimensions {
  const { length, width, rim } = getSandpaperBoxSpec(params, model);
  return { length, width, height: rim };
}

export function updateSandpaperBoxGuide(mesh: THREE.Mesh, params: ModelParams, model: Box) {
  const { length, width, rim, minY, maxY } = getSandpaperBoxSpec(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, rim);
  mesh.position.set(0, (minY + maxY) / 2, rim / 2);
}

export function getSandpaperBoxParameterLimits(model: Box, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const { geometry } = model;
  const slot = DIVIDER_SLOT_KEYS.indexOf(key);
  if (slot >= 0) {
    const count = countDividers(params);
    const last = countSlots(params);
    if (slot < count) return { ...limits, min: slot + 1, max: Math.max(slot + 1, last - (count - 1 - slot)) };
    return limits;
  }
  switch (key) {
    case "length":
      limits.max = Math.min(limits.max, geometry.bedSize - 2 * geometry.bedMargin);
      break;
    case "slotPitch":
      // Keep a solid rib between the widened slot mouths.
      limits.min = Math.max(
        limits.min,
        getParam(params, "dividerThickness") +
          getParam(params, "slotClearance") +
          2 * geometry.leadInWidth +
          geometry.minimumRib,
      );
      break;
    case "dividerCount":
      limits.max = Math.min(limits.max, countSlots(params));
      break;
    case "dividerRise":
      limits.max = Math.min(
        limits.max,
        getParam(params, "discDiameter") / 2 + getParam(params, "discGap") - geometry.dividerEdgeGap,
      );
      break;
  }
  return limits;
}

export function getSandpaperBoxStatusItems(params: ModelParams, unit: LengthUnit, model: Box) {
  const spec = getSandpaperBoxSpec(params, model);
  return [
    `Base ${[spec.length, spec.width, spec.rim].map((value) => formatLength(value, unit)).join(" × ")}`,
    `Opening ${formatLength(2 * spec.ribRadius, unit)} for ${formatLength(2 * spec.discRadius, unit)} discs`,
    `Sections ${spec.compartments.map(({ width }) => formatLength(width, unit)).join(" · ")}`,
  ];
}

export function getSandpaperBoxAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: Box,
): AuditItem {
  const spec = getSandpaperBoxSpec(params, model);
  const { geometry } = model;
  const show = (value: number) => formatLength(value, unit);
  const row = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "discRoom":
      return row(
        `${show(2 * (spec.ribRadius - spec.discRadius))} wider than the disc`,
        spec.ribRadius - spec.discRadius >= 3,
      );
    case "smoothFloor":
      return row(`No slots in the bottom ${2 * geometry.smoothFloorDegrees}°, where discs rest`);
    case "windows":
      return row(`Hexagon windows about ${show(spec.meshCell)} wide with ${show(spec.meshWeb)} webs; they let dust in`, spec.meshWeb >= 2);
    case "slotGrid":
      return row(
        `${spec.slotCount} slots every ${show(spec.pitch)}; ${spec.ribWidth.toFixed(1)} mm between slots`,
        spec.ribWidth >= geometry.minimumRib,
      );
    case "dividerFit":
      return row(
        `${spec.dividerThickness.toFixed(1)} mm divider in a ${spec.slotWidth.toFixed(1)} mm slot`,
        spec.slotWidth - spec.dividerThickness >= 0.4,
      );
    case "sections":
      return row(spec.compartments.map(({ width }) => show(width)).join(" · "));
    case "lidReady":
      return row(
        spec.hinged
          ? `Two hinges: ${getParam(params, "snapPinDiameter").toFixed(1)} mm snap pins in ${geometry.hingePinDiameter.toFixed(1)} mm holes`
          : "No hinge knuckles; the lid is a loose cover",
      );
    case "latch":
      return row(
        spec.latch
          ? `Two ${spec.latch.magnet.diameter} × ${spec.latch.magnet.height} mm magnets, one in each front lip`
          : "No magnet latch; the lid's weight keeps it shut",
      );
    case "bedFit": {
      const room = geometry.bedSize - 2 * geometry.bedMargin;
      return row(
        `Base ${show(spec.length)} × ${show(spec.width)} on a ${geometry.bedSize} mm P2S bed`,
        spec.length <= room && spec.width <= room,
      );
    }
    case "printOrientation":
      return row("Base and lid flat side down, dividers and pins flat; no supports");
    default:
      return row("Unsupported audit check", false);
  }
}
