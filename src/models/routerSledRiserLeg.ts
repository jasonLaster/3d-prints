import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { getHardware } from "../parts/hardware";
import { circle, hexagon } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, getCsg, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { ScenePart } from "./definition";
import { getThicknessLabel } from "./pushStickSet";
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

// A router sled leg that changes height with stacked spacers. Two legs hold a
// pair of SBR20 rails. Under each rail the leg stands on a shoe, with any of
// four spacers between them. An M8 bolt runs up from the shoe and clamps the
// stack against the leg, and a key on top of every piece fits a socket in the
// flat underside of the one above, so nothing can slide or turn.
//
// Use coordinates (mm): X from rail to rail, Y along the rails, Z up from the
// bench. Foot coordinates: X = 0 under the rail, positive toward the middle.
// The leg prints on its side. Shoes and spacers print as they stand, keys up.

export type RouterSledRiserLegModelDefinition = ModelConfig & {
  viewer: "router-sled-riser-leg-v1";
  fitCouponStl: { url: string; fileName: string };
  geometry: {
    /** Underside of the rails with no spacers. */
    lowestRail: number;
    shoeHeight: number;
    /** Smallest first. Every multiple of the first, up to their sum, can be stacked. */
    spacers: number[];
    barHeight: number;
    rail: { shaft: number; shaftCenter: number; baseWidth: number; baseThickness: number; neckWidth: number };
    /** Per side: around the shaft, and around the flat base. */
    railFits: Array<{ label: string; radial: number; planar: number }>;
    endWall: number;
    shaftWall: number;
    fillet: number;
    edgeChamfer: number;
    footOuter: number;
    footInner: number;
    footCorner: number;
    /** The foot keeps its full width up to here, then narrows to `footTip` at the bolt. */
    footShoulder: number;
    footTip: number;
    /** Height of the bar between the feet, lower than at the bolts. */
    waistHeight: number;
    shoeChamfer: number;
    /**
     * Hidden slits around the bolt. A slicer runs its walls along both sides of
     * a slit, so each one adds solid plastic that carries the clamp. `ring` is
     * the plastic between the bolt hole and the slit, `cover` what hides it.
     */
    clampSlit: { ring: number; width: number; cover: number };
    boltX: number;
    boltHardwareId: number;
    nutHardwareId: number;
    boltHeadRecess: number;
    boltHeadGap: number;
    washerThickness: number;
    washerDiameter: number;
    /** Thread that must show past the nut. */
    boltReserve: number;
    boltLengths: number[];
    keyWidth: number;
    keyDepth: number;
    keyRoom: number;
    /** Leg left on each side of its key sockets, along the rails. */
    keyEndWall: number;
    /** Print layer, for the steps that carry the shoe's pocket roof around the bolt hole. */
    layerHeight: number;
    bedSize: number;
    bedMargin: number;
  };
};

type Geometry = RouterSledRiserLegModelDefinition["geometry"];

const EPSILON = 1e-6;
const PLAN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
/** Side view of the leg: drawn in X and Z, extruded along Y. */
const SIDE: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], w: [0, -1, 0] };

const rectangle = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Largest pieces first; works because the spacers are 1, 2, 3 and 4 steps tall. */
export function getSpacerStack(rise: number, spacers: number[]) {
  const stack: number[] = [];
  let left = rise;
  for (const spacer of [...spacers].sort((a, b) => b - a)) {
    if (spacer <= left + EPSILON) {
      stack.push(spacer);
      left -= spacer;
    }
  }
  return { stack, missing: Math.max(0, left) };
}

export function getRouterSledRiserLegSpec(params: ModelParams, model: RouterSledRiserLegModelDefinition) {
  const g = model.geometry;
  const board = getParam(params, "boardThickness");
  const boardGap = getParam(params, "boardGap");
  const railSpacing = getParam(params, "railSpacing");
  const legThickness = getParam(params, "legThickness");
  const footWidth = getParam(params, "footWidth");
  const keyGap = getParam(params, "keyClearance");
  const fit = g.railFits[Math.round(getParam(params, "railFit"))];
  const step = g.spacers[0];
  const maxRise = g.spacers.reduce((sum, height) => sum + height, 0);
  const wanted = Math.max(0, board + boardGap - g.lowestRail);
  const rise = Math.min(maxRise, Math.ceil(wanted / step - EPSILON) * step);
  const { stack, missing } = getSpacerStack(rise, g.spacers);
  const railHeight = g.lowestRail + rise;
  const bolt = getHardware(g.boltHardwareId);
  const nut = getHardware(g.nutHardwareId);
  if (bolt.kind !== "bolt-head" || nut.kind !== "nut") throw new Error("The sled leg needs a hex bolt and nut");
  const headDepth = bolt.height + g.boltHeadRecess;
  const boltNeeded = g.shoeHeight - headDepth + rise + g.barHeight + g.washerThickness + nut.height + g.boltReserve;
  const boltLength = g.boltLengths.find((length) => length >= boltNeeded - EPSILON);
  const legBottom = g.shoeHeight + rise;
  const legLength = railSpacing + g.rail.baseWidth + 2 * (fit.planar + g.endWall);
  const legHeight = g.lowestRail - g.shoeHeight + g.rail.shaftCenter + g.rail.shaft / 2 + fit.radial + g.shaftWall;
  let bed = Infinity;
  for (let degrees = 0; degrees <= 45; degrees += 1) {
    const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
    bed = Math.min(bed, Math.max(legLength * c + legHeight * s, legLength * s + legHeight * c));
  }
  return {
    board,
    boardGap,
    railSpacing,
    legThickness,
    footWidth,
    keyGap,
    fit,
    rise,
    maxRise,
    stack,
    missing,
    railHeight,
    actualGap: railHeight - board,
    /** Leg underside to rail underside. */
    web: g.lowestRail - g.shoeHeight,
    legBottom,
    legLength,
    legHeight,
    headDepth,
    bolt,
    nut,
    boltNeeded,
    boltLength,
    boltTip: headDepth + (boltLength ?? boltNeeded),
    railTop: railHeight + g.rail.shaftCenter + g.rail.shaft / 2,
    socketDepth: g.keyDepth + g.keyRoom,
    keyLength: legThickness - 2 * g.keyEndWall,
    legFitsBed: bed <= g.bedSize - 2 * g.bedMargin,
    boltOffset: railSpacing / 2 - g.boltX,
  };
}

type Spec = ReturnType<typeof getRouterSledRiserLegSpec>;

// ------------------------------------------------------------------- Solids

/** A key standing on top of a piece at height z, with a small lead-in. */
function buildKey(scope: CsgScope, spec: Spec, g: Geometry, z: number): Manifold {
  const outline = (inset: number) => {
    const [x, y] = [g.keyWidth / 2 - inset, spec.keyLength / 2 - inset];
    return rectangle(-x, -y, x, y);
  };
  return hullInFrame(scope, PLAN, [
    { outline: outline(0), w: z - 1 },
    { outline: outline(0), w: z + g.keyDepth - 0.6 },
    { outline: outline(0.6), w: z + g.keyDepth },
  ]);
}

/** The socket in an underside on Z = 0, centered under x. */
function socketCutter(scope: CsgScope, spec: Spec, g: Geometry, x: number): Manifold {
  const [halfX, halfY] = [(g.keyWidth + spec.keyGap) / 2, (spec.keyLength + spec.keyGap) / 2];
  return extrudeInFrame(scope, PLAN, rectangle(x - halfX, -halfY, x + halfX, halfY), -1, spec.socketDepth);
}

/** Hidden upright slits around a leg's bolt hole. They put solid ribs under the washer. */
function legClampSlits(scope: CsgScope, spec: Spec, g: Geometry, x: number): Manifold[] {
  const { ring, width, cover } = g.clampSlit;
  const hole = (spec.bolt.kind === "bolt-head" ? spec.bolt.shaft : 9) / 2;
  const end = Math.min(spec.legThickness / 2 - cover, g.washerDiameter / 2 + 1);
  const slit = (offset: number, from: number, to: number) =>
    extrudeInFrame(scope, PLAN, rectangle(x + offset - width / 2, from, x + offset + width / 2, to), cover, g.barHeight - cover);
  const beside = hole + ring + width / 2;
  const between = beside / 2;
  // The teardrop's point reaches farther than the round side of the hole.
  const point = hole * Math.SQRT2 + 0.4;
  return [
    ...[-beside, beside].map((offset) => slit(offset, -end, end)),
    ...[-between, between].flatMap((offset) => [slit(offset, -end, -hole), slit(offset, hole, end)]),
    slit(0, -end, -point),
    slit(0, point, end),
  ];
}

/** The leg in use, with its underside on Z = 0. */
export function buildRiserLeg(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { CrossSection, Manifold } = getCsg();
  const keep = <T extends { delete(): void }>(object: T) => scope.track(object);
  const { rail } = g;
  const shaftZ = spec.web + rail.shaftCenter;
  const outerRadius = rail.shaft / 2 + spec.fit.radial + g.shaftWall;
  const sides = [-1, 1].map((side) => (side * spec.railSpacing) / 2);
  const outline = keep(CrossSection.union([
    keep(new CrossSection([rectangle(-spec.legLength / 2, 0, spec.legLength / 2, g.waistHeight)])),
    // Full height from each end to just past the bolt's washer.
    ...[-1, 1].map((side) => {
      const ends = [(side * spec.legLength) / 2, side * (spec.boltOffset - g.washerDiameter / 2 - 2)];
      return keep(new CrossSection([rectangle(Math.min(...ends), 0, Math.max(...ends), g.barHeight)]));
    }),
    ...sides.flatMap((x) => [
      keep(new CrossSection([rectangle(x - outerRadius, 0, x + outerRadius, shaftZ)])),
      keep(keep(CrossSection.circle(outerRadius, 96)).translate(x, shaftZ)),
    ]),
  ]));
  // Fill the inside corners where the rail uprights meet the bar.
  const filled = keep(keep(outline.offset(g.fillet, "Round", 2, 64)).offset(-g.fillet, "Round", 2, 64));
  const face = keep(filled.simplify(0.005));

  const half = spec.legThickness / 2;
  const steps = 4;
  const size = g.edgeChamfer / steps;
  const slab = (inset: number, from: number, to: number) => {
    const section = inset > 0 ? keep(keep(face.offset(-inset, "Miter", 2)).simplify(0.005)) : face;
    return keep(keep(Manifold.extrude(section, to - from)).translate(0, 0, from));
  };
  const slabs = [slab(0, -half + g.edgeChamfer, half - g.edgeChamfer)];
  for (let i = 0; i < steps; i += 1) {
    const inset = g.edgeChamfer - size * (i + 0.5);
    slabs.push(slab(inset, -half + size * i, -half + size * (i + 1)), slab(inset, half - size * (i + 1), half - size * i));
  }
  // From the drawing plane (x, z) to the standing leg.
  const standing = keep(unionAll(scope, slabs).transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]));

  const cut = half + 1;
  const shaftHole = spec.bolt.kind === "bolt-head" ? spec.bolt.shaft : 9;
  const { radial, planar } = spec.fit;
  const cutters = sides.flatMap((x) => {
    const baseHalf = rail.baseWidth / 2 + planar;
    const neckHalf = rail.neckWidth / 2 + planar;
    const shaft = circle(rail.shaft + 2 * radial).map(([a, b]): Vec2 => [x + a, shaftZ + b]);
    // The bolt hole lies sideways in the print: give it a roof on the upper side.
    const bolt: Frame = { origin: [x - Math.sign(x) * g.boltX, 0, 0], u: [-1, 0, 0], v: [0, 1, 0], w: [0, 0, -1] };
    return [
      extrudeInFrame(scope, SIDE, rectangle(x - baseHalf, spec.web - planar, x + baseHalf, spec.web + rail.baseThickness + planar), -cut, cut),
      extrudeInFrame(scope, SIDE, rectangle(x - neckHalf, spec.web + 1, x + neckHalf, shaftZ), -cut, cut),
      extrudeInFrame(scope, SIDE, shaft, -cut, cut),
      socketCutter(scope, spec, g, x),
      extrudeInFrame(scope, bolt, circle(shaftHole, true), -g.barHeight - 1, 1),
      ...legClampSlits(scope, spec, g, bolt.origin[0]),
    ];
  });
  return subtractAll(scope, standing, cutters);
}

/** A hidden slit around the bolt hole of a shoe or spacer, between two heights. */
function clampSlit(scope: CsgScope, g: Geometry, hole: number, from: number, to: number): Manifold {
  const { ring, width, cover } = g.clampSlit;
  const inner = hole + 2 * ring;
  const at: Frame = { ...PLAN, origin: [g.boltX, 0, 0] };
  return extrudeInFrame(scope, at, circle(inner + 2 * width), from + cover, to - cover, [circle(inner)]);
}

function footOutline(spec: Spec, g: Geometry, inset: number): Vec2[] {
  const r = g.footCorner - inset;
  const wide = spec.footWidth / 2 - g.footCorner;
  const tip = Math.min(wide, g.footTip / 2 - g.footCorner);
  const end = g.footInner - g.footCorner;
  // Corner centers in order, each with the directions its arc starts and ends at.
  const slope = (Math.atan2(end - g.footShoulder, wide - tip) * 180) / Math.PI;
  return ([
    [end, tip, 0, slope],
    [g.footShoulder, wide, slope, 90],
    [-g.footOuter + g.footCorner, wide, 90, 180],
    [-g.footOuter + g.footCorner, -wide, 180, 270],
    [g.footShoulder, -wide, 270, 360 - slope],
    [end, -tip, 360 - slope, 360],
  ] as const).flatMap(([cx, cy, from, to]) => {
    const steps = Math.max(1, Math.round((to - from) / 7.5));
    return Array.from({ length: steps + 1 }, (_, i): Vec2 => {
      const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    });
  });
}

/** A spacer, or the shoe when `height` is left out, in foot coordinates with its underside on Z = 0. */
export function buildFootPiece(scope: CsgScope, spec: Spec, g: Geometry, spacer?: number): Manifold {
  const height = spacer ?? g.shoeHeight;
  const below = spacer === undefined ? g.shoeChamfer : 0.5;
  const block = hullInFrame(scope, PLAN, [
    { outline: footOutline(spec, g, below), w: 0 },
    { outline: footOutline(spec, g, 0), w: below },
    { outline: footOutline(spec, g, 0), w: height - 0.5 },
    { outline: footOutline(spec, g, 0.5), w: height },
  ]);
  const at: Frame = { ...PLAN, origin: [g.boltX, 0, 0] };
  const shaft = spec.bolt.kind === "bolt-head" ? spec.bolt.shaft : 9;
  const body = unionAll(scope, [block, buildKey(scope, spec, g, height)]);
  const cutters = [
    extrudeInFrame(scope, at, circle(shaft), -1, height + 1),
    clampSlit(scope, g, shaft, spacer === undefined ? spec.headDepth : 0, height),
  ];
  if (spacer === undefined) {
    const flats = (spec.bolt.kind === "bolt-head" ? spec.bolt.acrossFlats : 13) + g.boltHeadGap;
    const [r, top, layer] = [shaft / 2, spec.headDepth, g.layerHeight];
    cutters.push(
      extrudeInFrame(scope, at, hexagon(flats), -1, top),
      // The pocket's roof would have to start in mid-air around the bolt hole.
      // One layer bridges beside the hole, the next closes its ends, then it is round.
      extrudeInFrame(scope, at, rectangle(-flats / 2, -r, flats / 2, r), top - 0.01, top + layer),
      extrudeInFrame(scope, at, rectangle(-r, -r, r, r), top, top + 2 * layer),
    );
    return subtractAll(scope, body, cutters);
  }
  // The size goes on top, next to the key.
  const label = engrave(scope, getThicknessLabel(spacer), 16, spec.footWidth / 4, height);
  return subtractAll(scope, body, [...cutters, socketCutter(scope, spec, g, 0), ...label]);
}

// --------------------------------------------------------------- Geometries

const geometryOf = (build: (scope: CsgScope) => Manifold) => withCsg((_csg, scope) => manifoldToGeometry(build(scope)));

/** The leg standing at the height of the current stack. This is the viewer's main body. */
export function createRiserLegGeometry(params: ModelParams, model: RouterSledRiserLegModelDefinition) {
  const spec = getRouterSledRiserLegSpec(params, model);
  return geometryOf((scope) => buildRiserLeg(scope, spec, model.geometry)).translate(0, 0, spec.legBottom);
}

/** The leg on its side, as it prints. */
export function createRiserLegPrintGeometry(params: ModelParams, model: RouterSledRiserLegModelDefinition) {
  const spec = getRouterSledRiserLegSpec(params, model);
  return geometryOf((scope) => buildRiserLeg(scope, spec, model.geometry))
    .rotateX(Math.PI / 2)
    .translate(0, 0, spec.legThickness / 2);
}

const spacerKey = (height: number) => `spacer-${getThicknessLabel(height).replace("/", "-")}`;

/** Every printed part, flat on Z = 0 the way it prints. */
export function createRouterSledRiserLegPartGeometries(params: ModelParams, model: RouterSledRiserLegModelDefinition) {
  const spec = getRouterSledRiserLegSpec(params, model);
  const g = model.geometry;
  const piece = (spacer?: number) => geometryOf((scope) => buildFootPiece(scope, spec, g, spacer));
  return [
    { key: "leg", label: "Leg", quantity: 2, geometry: createRiserLegPrintGeometry(params, model) },
    { key: "shoe", label: "Shoe", quantity: 4, geometry: piece() },
    ...g.spacers.map((height) => ({
      key: spacerKey(height),
      label: `${getThicknessLabel(height)} in spacer`,
      quantity: 4,
      geometry: piece(height),
    })),
  ];
}

// ------------------------------------------------------------------ Preview

export function createRouterSledRiserLegPreviewParts(params: ModelParams, model: RouterSledRiserLegModelDefinition): ScenePart[] {
  const spec = getRouterSledRiserLegSpec(params, model);
  const g = model.geometry;
  const parts: ScenePart[] = [];
  const railLength = 170;
  const { rail } = g;
  for (const [name, side] of [["left", -1], ["right", 1]] as const) {
    const x = (side * spec.railSpacing) / 2;
    // Foot coordinates point toward the middle, so the right foot is turned around.
    const place = (geometry: THREE.BufferGeometry, z: number) => {
      if (side > 0) geometry.rotateZ(Math.PI);
      return geometry.translate(x, 0, z);
    };
    parts.push({ key: `shoe-${name}`, material: "shoe", geometry: place(geometryOf((scope) => buildFootPiece(scope, spec, g)), 0) });
    let z = g.shoeHeight;
    for (const height of spec.stack) {
      parts.push({
        key: `${spacerKey(height)}-${name}`,
        material: "spacer",
        geometry: place(geometryOf((scope) => buildFootPiece(scope, spec, g, height)), z),
      });
      z += height;
    }
    const boltX = x - side * g.boltX;
    const length = spec.boltLength ?? spec.boltNeeded;
    const upright = (diameter: number, height: number, bottom: number, sides = 32) =>
      new THREE.CylinderGeometry(diameter / 2, diameter / 2, height, sides).rotateX(Math.PI / 2).translate(boltX, 0, bottom + height / 2);
    const hex = 1 / Math.cos(Math.PI / 6);
    const flats = spec.nut.kind === "nut" ? spec.nut.acrossFlats : 13;
    const top = spec.legBottom + g.barHeight;
    parts.push(
      { key: `bolt-${name}`, material: "metal", geometry: upright(8, length, spec.headDepth) },
      { key: `bolt-head-${name}`, material: "metal", geometry: upright(flats * hex, spec.bolt.height!, g.boltHeadRecess, 6) },
      { key: `washer-${name}`, material: "metal", geometry: upright(g.washerDiameter, g.washerThickness, top) },
      { key: `nut-${name}`, material: "metal", geometry: upright(flats * hex, spec.nut.height!, top + g.washerThickness, 6) },
      {
        key: `rail-base-${name}`,
        material: "metal",
        geometry: new THREE.BoxGeometry(rail.baseWidth, railLength, rail.baseThickness).translate(x, railLength / 2 - 30, spec.railHeight + rail.baseThickness / 2),
      },
      {
        key: `rail-neck-${name}`,
        material: "metal",
        geometry: new THREE.BoxGeometry(10, railLength, rail.shaftCenter - rail.baseThickness).translate(x, railLength / 2 - 30, spec.railHeight + (rail.shaftCenter + rail.baseThickness) / 2),
      },
      {
        key: `rail-shaft-${name}`,
        material: "metal",
        geometry: new THREE.CylinderGeometry(rail.shaft / 2, rail.shaft / 2, railLength, 48).translate(x, railLength / 2 - 30, spec.railHeight + rail.shaftCenter),
      },
    );
  }
  const boardDepth = 90;
  parts.push({
    key: "board",
    material: "wood",
    geometry: new THREE.BoxGeometry(spec.legLength + 40, boardDepth, spec.board).translate(0, getBoardFront(spec) + boardDepth / 2, spec.board / 2),
  });
  return parts;
}

const getBoardFront = (spec: Spec) => spec.footWidth / 2 + 15;

/** A point on the board's top edge, for its drag handle. */
export function getBoardHandle(params: ModelParams, model: RouterSledRiserLegModelDefinition): [number, number, number] {
  const spec = getRouterSledRiserLegSpec(params, model);
  return [0, getBoardFront(spec) + 2, spec.board];
}

export function getRouterSledRiserLegDimensions(params: ModelParams, model: RouterSledRiserLegModelDefinition): ModelDimensions {
  const spec = getRouterSledRiserLegSpec(params, model);
  return { length: spec.legLength, width: spec.footWidth, height: spec.legBottom + spec.legHeight };
}

export function updateRouterSledRiserLegGuide(mesh: THREE.Mesh, params: ModelParams, model: RouterSledRiserLegModelDefinition) {
  const { length, width, height } = getRouterSledRiserLegDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, 0, height / 2);
}

// ------------------------------------------------------------ Limits, audit

export function getRouterSledRiserLegLimits(model: RouterSledRiserLegModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  // The leg never overhangs its feet along the rails.
  if (key === "footWidth") limits.min = Math.max(limits.min, getParam(params, "legThickness"));
  if (key === "legThickness") limits.max = Math.min(limits.max, getParam(params, "footWidth"));
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

const stackText = (spec: Spec) =>
  spec.stack.length ? spec.stack.map((height) => `${getThicknessLabel(height)} in`).join(" + ") : "no spacers";

export function getRouterSledRiserLegStatus(params: ModelParams, unit: LengthUnit, model: RouterSledRiserLegModelDefinition) {
  const spec = getRouterSledRiserLegSpec(params, model);
  return [
    `Board ${formatLength(spec.board, unit)}`,
    `Stack per foot: ${stackText(spec)}`,
    `${formatLength(spec.railHeight, unit)} under the rails`,
    spec.boltLength ? `M8 × ${spec.boltLength} bolts` : "No listed bolt is long enough",
  ];
}

export function getRouterSledRiserLegAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: RouterSledRiserLegModelDefinition,
): AuditItem {
  const spec = getRouterSledRiserLegSpec(params, model);
  const g = model.geometry;
  const f = (value: number) => formatLength(value, unit);
  const item = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "spacerStack":
      return item(`${stackText(spec)} under each rail`, spec.missing < EPSILON);
    case "boardClearance":
      return spec.actualGap >= spec.boardGap - EPSILON
        ? item(`${f(spec.actualGap)} between board and rails`)
        : item(`${f(spec.actualGap)} between board and rails · the full stack is not tall enough`, false);
    case "heightRange":
      return item(`${f(g.lowestRail)} to ${f(g.lowestRail + spec.maxRise)} under the rails, in ${f(g.spacers[0])} steps`);
    case "boltLength":
      return spec.boltLength
        ? item(`M8 × ${spec.boltLength}, fully threaded · needs ${spec.boltNeeded.toFixed(1)} mm`)
        : item(`Needs ${spec.boltNeeded.toFixed(1)} mm · longer than ${Math.max(...g.boltLengths)} mm`, false);
    case "boltTip": {
      const over = spec.boltTip - spec.railTop;
      return item(over <= 0 ? `${f(-over)} below the top of the rails` : `${f(over)} above the top of the rails · check the carriage plate`, over <= spec.bolt.height! * 2);
    }
    case "railFit":
      return item(`${spec.fit.label} · ${(g.rail.shaft + 2 * spec.fit.radial).toFixed(1)} mm shaft · ${(g.rail.baseWidth + 2 * spec.fit.planar).toFixed(1)} mm base`);
    case "keyJoint":
      return item(`${f(g.keyWidth)} × ${f(spec.keyLength)} key, ${f(g.keyDepth)} deep · ${spec.keyGap.toFixed(2)} mm play`);
    case "minimumWalls": {
      const wall = Math.min(spec.web - spec.fit.planar - spec.socketDepth, g.spacers[0] - spec.socketDepth, g.shoeHeight - spec.headDepth);
      return item(`${wall.toFixed(1)} mm thinnest floor`, wall >= 2.4);
    }
    case "bedFit":
      return spec.legFitsBed ? item(`The leg fits the ${g.bedSize} mm bed turned diagonally`) : item(`The leg is too long for the ${g.bedSize} mm bed`, false);
    case "printOrientation":
      return item("Leg on its side · shoes and spacers flat side down · no supports");
    default:
      return item("Unsupported audit check", false);
  }
}
