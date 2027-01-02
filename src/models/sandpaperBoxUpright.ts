import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { STARTING_GAP } from "../parts/hardware";
import { getPocketDepth, hardwarePocket } from "../parts/pockets";
import { formatLength } from "../units";
import {
  extrudeInFrame,
  getCsg,
  hullInFrame,
  manifoldToGeometry,
  subtractAll,
  unionAll,
  withCsg,
  type CsgScope,
  type Frame,
} from "./csg";
import type { AssemblyMode, ScenePart } from "./definition";
import {
  arc,
  buildPin,
  countDividers,
  createDiscStack,
  createSandpaperBoxDividerGeometry,
  createSandpaperBoxPlacedDividers,
  DIVIDER_SLOT_KEYS,
  dividerSection,
  getSandpaperBoxParameterLimits,
  getSandpaperBoxSpec,
  halfOutline,
  hangLid,
  intoWall,
  LID_LOOK,
  LID_PREVIEW_DEGREES,
  mirror,
  pinGrip,
  placeDivider,
  profileFrame,
  resolveDividerSlots,
  sandpaperBoxPin,
  sandpaperBoxTestSlots,
  STACKS,
  type SandpaperBoxModelDefinition,
} from "./sandpaperBox";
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

// The sandpaper box again, shaped to print standing on one end. Assembled it is
// the same: it lies on its side and takes the same dividers and hinge pins.
//
// Coordinates match sandpaperBox.ts: X along the cylinder, Z up, with X = 0 in
// the middle of the inside. Each half prints with its -X end on the plate, so
// X is up in print and nothing may face -X flatter than 45°.
//
// The base's wall zigzags in and out. Its valleys are the divider slots, and a
// layer is one unbroken loop. The slopes stand at about 62° where the spacing
// allows: at 45° the slicer slows down for overhangs, about 3 minutes a slot.
// The far end stays open in print. A full-height plate in a slot closes it.

export type SandpaperBoxUprightModelDefinition = ModelConfig & {
  viewer: "sandpaper-box-upright-v1";
  geometry: SandpaperBoxModelDefinition["geometry"] & {
    /** Thickness of the end that prints on the plate. */
    endWall: number;
    /** Flat wall between the last slot and the open end. */
    endLand: number;
    endPlateThickness: number;
    /** Gap around the end plate inside the lid and above the floor. */
    endPlateGap: number;
    /** Slope of the zigzag as length along the box per mm of depth. */
    slopeRatio: number;
    minimumLand: number;
    /** Height of the outer skin that ties the zigzag together at the rim. */
    rimSkin: number;
    /** Unbroken floor each side of the line the discs stand on. */
    floorStrip: number;
  };
};
type Box = SandpaperBoxUprightModelDefinition;

/** The same settings as the lying box sees them. */
const asBox = (model: Box) => model as unknown as SandpaperBoxModelDefinition;

/** Where the round sides turn into straight flanks, as on the lying box. */
const FLANK = 45;

type Slot = {
  x: number;
  /** Half the width at the bottom of the valley. */
  half: number;
  /** How far along the box each slope runs. */
  run: number;
};

/** A valley whose width where the ears' tips sit is the thickness plus clearance. */
function shapeSlot(params: ModelParams, { geometry }: Box, thickness: number, room: number): Omit<Slot, "x"> {
  const depth = getParam(params, "ribDepth");
  const half = (thickness + getParam(params, "slotClearance")) / 2;
  const tip = geometry.earGap / depth;
  const run = Math.max(depth, Math.min(depth * geometry.slopeRatio, (half - 0.1) / tip, (room - half) / (1 - tip)));
  return { half: half - tip * run, run };
}

/** Sizes along the box, and the same box's settings for the shared code. */
function layOut(params: ModelParams, model: Box) {
  const { geometry } = model;
  const wall = getParam(params, "wallThickness");
  const plate = geometry.endPlateThickness;
  const end = shapeSlot(params, model, plate, Infinity);
  const beyond = plate / 2 + end.half + end.run + geometry.endLand;
  const inside = getParam(params, "length") - geometry.endWall - beyond;
  return { end, beyond, inside, shared: { ...params, length: inside + 2 * wall } };
}

export function getSandpaperBoxUprightSpec(params: ModelParams, model: Box) {
  const { geometry } = model;
  const { end, beyond, inside, shared } = layOut(params, model);
  const spec = getSandpaperBoxSpec(shared, asBox(model));
  const slot = shapeSlot(params, model, spec.dividerThickness, (spec.pitch - geometry.minimumLand) / 2);
  const endPlateX = spec.innerHalf + geometry.endPlateThickness / 2;
  return {
    ...spec,
    depth: getParam(params, "ribDepth"),
    slot,
    slots: [
      ...Array.from({ length: spec.slotCount }, (_, i): Slot => ({ x: spec.slotX(i + 1), ...slot })),
      { x: endPlateX, ...end },
    ],
    endPlateX,
    minX: -spec.innerHalf - geometry.endWall,
    maxX: spec.innerHalf + beyond,
    printHeight: getParam(params, "length"),
    hingeXs: [-1, 1].map((side) => side * (inside / 2 - geometry.hingeInset)),
    mesh: getParam(params, "mesh") >= 0.5
      ? { cell: getParam(params, "meshCell"), web: getParam(params, "meshWeb") }
      : null,
  };
}
type Spec = ReturnType<typeof getSandpaperBoxUprightSpec>;

const prism = (scope: CsgScope, spec: Spec, outline: Vec2[], from: number, to: number) =>
  extrudeInFrame(scope, profileFrame(spec.rim), outline, from, to);
const bothSides = (outline: Vec2[]) => [outline, mirror(outline)];
/** Carries a half outline on above the rim, for cutting. */
const openTop = (outline: Vec2[], radius: number): Vec2[] => [...outline, [radius, 1], [-radius, 1]];

/**
 * One slot on both side walls, as wedges from the axis out to `radius`. They
 * narrow to `half` at the bottom. `above` carries them on past the rim.
 */
function buildValley(scope: CsgScope, spec: Spec, slot: Slot, radius: number, half: number, start: number, above = 0) {
  const { depth } = spec;
  const shapes: ((r: number) => Vec2[])[] = [(r) => [[0, 0], ...intoWall(r, 90, start, FLANK).reverse()]];
  if (above) shapes.push((r) => [[0, -1], [r, -1], [r, above], [0, above]]);
  return shapes.flatMap((shape) => [0, 1].map((side) => {
    const [deep, shallow] = [radius, radius - depth].map((r) => bothSides(shape(r))[side]);
    return hullInFrame(scope, profileFrame(spec.rim, slot.x), [
      { outline: deep, w: -half },
      { outline: deep, w: half },
      { outline: shallow, w: -half - slot.run },
      { outline: shallow, w: half + slot.run },
    ]);
  }));
}

/** One half, opening up, with its closed end at -X. */
function buildHalf(scope: CsgScope, spec: Spec, model: Box, half: "base" | "lid"): Manifold {
  const { geometry } = model;
  const { ribRadius, slotRadius, outerRadius, wall, rim, minX, maxX, depth } = spec;
  const inside = minX + geometry.endWall;
  const narrow = openTop(halfOutline(ribRadius, ribRadius, FLANK), ribRadius);
  const solids: Manifold[] = [];
  const cutters: Manifold[] = [];
  const added: Manifold[] = [];
  if (half === "base") {
    const start = geometry.smoothFloorDegrees;
    const skirt = start - (wall / slotRadius) * (180 / Math.PI);
    solids.push(prism(scope, spec, halfOutline(ribRadius + wall, rim, FLANK), minX, maxX));
    cutters.push(prism(scope, spec, narrow, inside, maxX + 1));
    for (const slot of spec.slots) {
      // Keeps the wall equally thick on the slopes.
      const miter = wall * Math.tan(Math.atan(depth / slot.run) / 2);
      solids.push(...buildValley(scope, spec, slot, outerRadius, slot.half + miter, skirt));
      cutters.push(...buildValley(scope, spec, slot, slotRadius, slot.half, start, 2));
    }
    // A straight edge along the rim, and a cap that covers the zigzag's hollows.
    const from = 90 - (geometry.rimSkin / outerRadius) * (180 / Math.PI);
    const skin: Vec2[] = [...arc(outerRadius, from, 90), ...arc(outerRadius - wall, 90, from)];
    const edge = Math.sqrt(outerRadius ** 2 - wall ** 2) - 0.01;
    const cap: Vec2[] = [[ribRadius, -wall], [edge, -wall], [edge, 0], [ribRadius, 0]];
    solids.push(...[skin, cap].flatMap((outline) => bothSides(outline).map((side) => prism(scope, spec, side, minX, maxX))));
  } else {
    const wide = openTop(halfOutline(slotRadius, ribRadius, FLANK), slotRadius);
    // The open end steps in to cover the gap around the end plate.
    const step = maxX - geometry.endLand - depth;
    solids.push(prism(scope, spec, halfOutline(outerRadius, rim, FLANK), minX, maxX));
    cutters.push(
      prism(scope, spec, wide, inside, step),
      hullInFrame(scope, profileFrame(rim), [{ outline: wide, w: step }, { outline: narrow, w: step + depth }]),
      prism(scope, spec, narrow, step + depth, maxX + 1),
    );
    // The rim turns in, as wide as the base's.
    const flange: Vec2[] = [[ribRadius, -wall], [slotRadius + wall / 2, -wall], [slotRadius + wall / 2, 0], [ribRadius, 0]];
    added.push(...bothSides(flange).map((side) => prism(scope, spec, side, minX + geometry.endWall / 2, maxX)));
  }
  const holes: Manifold[] = spec.mesh ? buildWindows(scope, spec, spec.mesh, model, half) : [];
  if (spec.hinged) {
    solids.push(...buildKnuckles(scope, spec, geometry, half));
    holes.push(prism(scope, spec, hingeCircle(spec, geometry.hingePinDiameter / 2), -spec.length, spec.length));
  }
  if (spec.latch) {
    solids.push(buildLip(scope, spec, spec.latch, geometry, half));
    const frame: Frame = { origin: [0, spec.latch.centerY, rim], u: [0, -1, 0], v: [1, 0, 0], w: [0, 0, 1] };
    holes.push(...hardwarePocket(scope, frame, spec.latch.magnet, { through: spec.latch.thickness + 1, teardrop: true }));
  }
  const shell = subtractAll(scope, unionAll(scope, solids), cutters);
  return subtractAll(scope, added.length ? unionAll(scope, [shell, ...added]) : shell, holes);
}

const hingeCircle = ({ hingeY, hingeZ, rim }: Spec, radius: number) =>
  Array.from({ length: 48 }, (_, i): Vec2 => {
    const angle = (i * Math.PI) / 24;
    return [hingeY + radius * Math.cos(angle), hingeZ - rim + radius * Math.sin(angle)];
  });

/** Knuckles in the same places as the lying box's, with undersides that climb at 45° away from the wall. */
function buildKnuckles(scope: CsgScope, spec: Spec, geometry: Box["geometry"], half: "base" | "lid") {
  const { hingeY, knuckleRadius: radius, outerRadius, ribRadius, rim } = spec;
  const width = geometry.hingeKnuckleWidth;
  const circle = hingeCircle(spec, radius);
  const web: Vec2[] = [
    ...circle.filter(([, z]) => z <= 0),
    [ribRadius, 0],
    [ribRadius, outerRadius - hingeY - Math.SQRT2 * radius],
  ];
  const footY = outerRadius - 0.6;
  // The snap pin's barbs rest against the lowest knuckle this far from its axis.
  const barbY = hingeY - sandpaperBoxPin.barbDiameter / 2 - sandpaperBoxPin.flex;
  return spec.hingeXs.flatMap((center) =>
    (half === "base" ? [-1, 1] : [0]).map((offset) => {
      const middle = center + offset * (width + geometry.hingeGap);
      // Nothing is below the lowest knuckle, so it starts lower and the barbs
      // meet plastic where the lying box has it.
      const from = middle - width / 2 - (offset < 0 ? barbY - footY : 0);
      const to = middle + width / 2;
      const block = unionAll(scope, [
        prism(scope, spec, circle, from, to),
        // Reaches down behind the rim, where the zigzag wall is further in.
        hullInFrame(scope, profileFrame(rim), [{ outline: web, w: Math.max(from - 9, spec.minX) }, { outline: web, w: to }]),
      ]);
      const reach = 30;
      const ramp = extrudeInFrame(
        scope,
        { origin: [from, footY, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] },
        [[-reach, -reach], [reach, reach], [-reach, reach]],
        0,
        2 * rim,
      );
      return subtractAll(scope, block, [ramp]);
    }),
  );
}

/** The magnet lip. In print it is a shelf on a 45° underside, and its pocket has a 45° peak. */
function buildLip(
  scope: CsgScope,
  spec: Spec,
  { lipRadius, centerY, thickness, magnet }: NonNullable<Spec["latch"]>,
  geometry: Box["geometry"],
  half: "base" | "lid",
) {
  const { CrossSection } = getCsg();
  const nose = centerY - (half === "lid" ? geometry.latchThumb : 0);
  const peak = ((magnet.diameter + STARTING_GAP.magnet) / 2) * (Math.SQRT2 - 1);
  const wallY = -spec.ribRadius;
  const points = Array.from({ length: 48 }, (_, i): Vec2[] => {
    const angle = (i * Math.PI) / 24;
    const [x, y] = [lipRadius * Math.cos(angle), nose + lipRadius * Math.sin(angle)];
    return [[x, y], [x + peak, y]];
  }).flat();
  points.push([nose - wallY - Math.SQRT2 * lipRadius, wallY], [lipRadius + peak, wallY]);
  const outline = scope.track(CrossSection.hull([points])).toPolygons()[0] as Vec2[];
  return extrudeInFrame(
    scope,
    { origin: [0, 0, spec.rim], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] },
    outline,
    -thickness,
    0,
  );
}

/**
 * Hexagon windows, stretched so their tops and bottoms stand at 45° in print.
 * The base keeps its slotted sides and the strip its discs stand on.
 */
function buildWindows(scope: CsgScope, spec: Spec, { cell, web }: NonNullable<Spec["mesh"]>, model: Box, half: "base" | "lid") {
  const { CrossSection } = getCsg();
  const { outerRadius, ribRadius, rim, wall, minX, maxX } = spec;
  // Distances along the outline, from the middle of the foot up to the rim.
  const r = half === "lid" ? outerRadius : ribRadius + wall;
  const foot = Math.SQRT2 * r - rim;
  const flank = Math.hypot(foot - r * Math.SQRT1_2, rim - r * Math.SQRT1_2);
  const total = foot + flank + (Math.PI / 4) * r;
  const at = (s: number) => {
    if (s < foot) return { y: s, z: -rim, angle: 0 };
    const along = (s - foot) * Math.SQRT1_2;
    if (s < foot + flank) return { y: foot + along, z: along - rim, angle: Math.PI / 4 };
    const angle = Math.PI / 4 + (s - foot - flank) / r;
    return { y: r * Math.sin(angle), z: -r * Math.cos(angle), angle };
  };
  const from = half === "base" ? model.geometry.floorStrip : web / 2;
  const slotStart = foot + flank - ((45 - model.geometry.smoothFloorDegrees) * Math.PI * r) / 180;
  const to = half === "base" ? slotStart - wall - 2 : total - 14;
  const columns = Math.max(1, Math.round((to - from + web) / (cell + web)));
  const pitch = (to - from + web) / columns;
  const width = pitch - web;
  const side = cell / Math.sqrt(3);
  const height = side + width;
  const step = side + width / 2 + web * (Math.SQRT2 - 0.5);
  const [bottom, top] = [minX + 5, maxX - 9];
  const rows = Math.max(1, Math.floor((top - bottom - height) / step) + 1);
  const hexagon: Vec2[] = [
    [0, height / 2], [-width / 2, side / 2], [-width / 2, -side / 2],
    [0, -height / 2], [width / 2, -side / 2], [width / 2, side / 2],
  ];
  const cutters: Manifold[] = [];
  for (let row = 0; row < rows; row += 1) {
    const x = (bottom + top) / 2 + (row - (rows - 1) / 2) * step;
    const shift = row % 2 ? pitch / 2 : 0;
    for (let i = 0; i <= columns; i += 1) {
      const middle = from + width / 2 + i * pitch - shift;
      const low = Math.max(from, middle - width / 2);
      const high = Math.min(to, middle + width / 2);
      if (high - low < 5) continue;
      const clip: Vec2[] = [[low - middle, -height], [high - middle, -height], [high - middle, height], [low - middle, height]];
      const outline = scope
        .track(scope.track(new CrossSection([hexagon])).intersect(scope.track(new CrossSection([clip]))))
        .toPolygons()[0] as Vec2[];
      const { y, z, angle } = at(middle);
      for (const sign of [-1, 1]) {
        const mounts = sign > 0 ? (spec.hinged ? spec.hingeXs : []) : spec.latch ? [0] : [];
        // Solid wall around the hinges and the magnet lip.
        if (high > total - 24 && mounts.some((mount) => Math.abs(mount - x) < 24 + height / 2)) continue;
        // Points up along the box; w is the wall's outward normal.
        const frame: Frame = {
          origin: [x, sign * y, rim + z],
          u: [0, -Math.cos(angle), -sign * Math.sin(angle)],
          v: [1, 0, 0],
          w: [0, sign * Math.sin(angle), -Math.cos(angle)],
        };
        const facing = sign > 0 ? outline.map(([a, b]): Vec2 => [-a, b]).reverse() : outline;
        cutters.push(extrudeInFrame(scope, frame, facing, -wall - 3, 4));
      }
    }
  }
  return cutters;
}

/** The plate that closes the far end: as tall as both halves, with a divider's ears. */
function buildEndPlate(scope: CsgScope, spec: Spec, model: Box) {
  const { CrossSection, Manifold } = getCsg();
  const radius = spec.ribRadius - model.geometry.endPlateGap;
  const ears = dividerSection(scope, { ...spec, dividerRise: spec.dividerRadius }, asBox(model));
  const lower = halfOutline(radius, radius, FLANK);
  const face = scope.track(new CrossSection([[...lower, ...lower.map(([y, z]): Vec2 => [-y, -z])]]));
  const plate = scope.track(Manifold.extrude(scope.track(ears.add(face)), model.geometry.endPlateThickness));
  return plate;
}

/** From the box lying open side up to the print: closed end down. */
const stand = (scope: CsgScope, solid: Manifold, minX: number) =>
  scope.track(scope.track(solid.rotate(0, -90, 0)).translate(0, 0, -minX));
/** The lid closes by turning over, so the real part is the mirror image of an upturned half. */
const standLid = (scope: CsgScope, solid: Manifold, minX: number) =>
  stand(scope, scope.track(solid.mirror([0, 0, 1])), minX);

function placePin(scope: CsgScope, spec: Spec, params: ModelParams, model: Box, center: number) {
  const { geometry } = asBox(model);
  const pin = buildPin(scope, geometry, getParam(params, "snapPinDiameter"));
  const centered = scope.track(pin.translate(-pinGrip(geometry) / 2, 0, -sandpaperBoxPin.flat));
  // Both heads are at the open end of the box, against flat knuckle faces.
  return scope.track(scope.track(centered.rotate(0, 0, 180)).translate(center, spec.hingeY, spec.hingeZ));
}

type Part = { key: string; geometry: THREE.BufferGeometry; quantity: number };

/** Every part of the box in print position. */
export function createSandpaperBoxUprightPartGeometries(params: ModelParams, model: Box): Part[] {
  const spec = getSandpaperBoxUprightSpec(params, model);
  return withCsg((_csg, scope) => {
    const part = (key: string, solid: Manifold, quantity = 1): Part => ({ key, geometry: manifoldToGeometry(solid), quantity });
    return [
      part("base", stand(scope, buildHalf(scope, spec, model, "base"), spec.minX)),
      part("lid", standLid(scope, buildHalf(scope, spec, model, "lid"), spec.minX)),
      part("end-plate", buildEndPlate(scope, spec, model)),
      {
        key: "divider",
        geometry: createSandpaperBoxDividerGeometry(layOut(params, model).shared, asBox(model)),
        quantity: countDividers(params),
      },
      ...(spec.hinged
        ? [part("hinge-pin", buildPin(scope, asBox(model).geometry, getParam(params, "snapPinDiameter")), spec.hingeXs.length)]
        : []),
    ];
  });
}

/** The base as it stands on the bench. */
export function createSandpaperBoxUprightGeometry(params: ModelParams, model: Box) {
  return withCsg((_csg, scope) =>
    manifoldToGeometry(buildHalf(scope, getSandpaperBoxUprightSpec(params, model), model, "base")),
  );
}

/** Lid, end plate, dividers, pins and magnets where they sit. The lid turns open about its pins. */
export function createSandpaperBoxUprightPlacedParts(params: ModelParams, model: Box, openDegrees = 0) {
  const spec = getSandpaperBoxUprightSpec(params, model);
  const { latch, rim } = spec;
  const dividers = createSandpaperBoxPlacedDividers(layOut(params, model).shared, asBox(model));
  return withCsg((csg, scope) => {
    const plate = buildEndPlate(scope, spec, model);
    const magnets = latch ? ["base", "lid"].map((half) => {
      const { diameter, height } = latch.magnet;
      const magnet = scope.track(csg.Manifold.cylinder(height, diameter / 2, diameter / 2, 48));
      const seated = scope.track(magnet.translate(0, latch.centerY, rim - getPocketDepth(latch.magnet)));
      return manifoldToGeometry(half === "base" ? seated : hangLid(scope, spec, seated, openDegrees));
    }) : [];
    return {
      lid: manifoldToGeometry(hangLid(scope, spec, buildHalf(scope, spec, model, "lid"), openDegrees)),
      // Its own X is the box's Y, and its Y is up.
      endPlate: manifoldToGeometry(scope.track(plate.transform(
        [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, spec.innerHalf, 0, rim, 1],
      ))),
      dividers,
      pins: spec.hinged
        ? spec.hingeXs.map((x) => manifoldToGeometry(placePin(scope, spec, params, model, x)))
        : [],
      magnets,
    };
  });
}

// ------------------------------------------------------------------ Test prints

const TEST_DEPTH = 27;
const TEST_FOOT = 18;

/** A 53 mm tall stretch of the box around one hinge, with three slots and the end slot. */
function getTestSpec(params: ModelParams, model: Box): Spec {
  const spec = getSandpaperBoxUprightSpec(params, model);
  const { geometry } = model;
  const pitch = 12.5;
  const room = (pitch - geometry.minimumLand) / 2;
  const slots = sandpaperBoxTestSlots.map(({ clearance }, i): Slot => ({
    x: -15 + i * pitch,
    ...shapeSlot({ ...params, slotClearance: clearance }, model, spec.dividerThickness, room),
  }));
  const end = spec.slots[spec.slots.length - 1];
  const endPlateX = 22.5;
  return {
    ...spec,
    slots: [...slots, { ...end, x: endPlateX }],
    endPlateX,
    minX: -23.5 - geometry.endWall,
    maxX: endPlateX + (spec.maxX - spec.endPlateX),
    hingeXs: [0],
    latch: null,
    mesh: null,
  };
}

/**
 * The hinge-side rim of both halves, standing as the real ones print, and a
 * piece of divider and end plate. V notches in the free edge number the slots:
 * 0.4, 0.6 and 0.8 mm of clearance. `placed` keeps the pieces in the box.
 */
export function createSandpaperBoxUprightTestGeometries(params: ModelParams, model: Box, placed = false): Part[] {
  const spec = getTestSpec(params, model);
  const { outerRadius, rim, minX, maxX } = spec;
  return withCsg((csg, scope) => {
    const block = (min: [number, number, number], max: [number, number, number]) =>
      scope.track(scope.track(csg.Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]])).translate(...min));
    const wallY = Math.sqrt(outerRadius ** 2 - TEST_DEPTH ** 2);
    const keep = block([minX - 1, wallY - TEST_FOOT, rim - TEST_DEPTH], [maxX + 1, 2 * outerRadius, 2 * rim]);
    const marks = sandpaperBoxTestSlots.flatMap(({ notches }, i) =>
      Array.from({ length: notches }, (_, n) => extrudeInFrame(
        scope,
        // On the edge away from the hinge, in line with each slot.
        { origin: [spec.slots[i].x + (n - (notches - 1) / 2) * 2.6, 0, rim - TEST_DEPTH], u: [-1, 0, 0], v: [0, 0, 1], w: [0, 1, 0] },
        [[-1.1, -0.1], [1.1, -0.1], [0, 1]],
        wallY - 6,
        outerRadius + 1,
      )),
    );
    const base = scope.track(subtractAll(scope, buildHalf(scope, spec, model, "base"), marks).intersect(keep));
    const lid = scope.track(buildHalf(scope, spec, model, "lid").intersect(keep));
    const shared = { ...spec, dividerRise: Math.min(spec.dividerRise, 15) };
    const chips = [
      { key: "test-divider", solid: placeDivider(scope, shared, asBox(model), { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] }) },
      { key: "test-end-plate", solid: buildEndPlate(scope, spec, model) },
    ].map(({ key, solid }) => ({
      key,
      solid: scope.track(solid.intersect(block([spec.ribRadius - 35, -TEST_DEPTH, -1], [2 * outerRadius, 15, 10]))),
    }));
    const part = (key: string, solid: Manifold): Part => ({ key, geometry: manifoldToGeometry(solid), quantity: 1 });
    return [
      part("test-base", placed ? base : scope.track(stand(scope, base, minX).translate(rim, -wallY, 0))),
      part("test-lid", placed ? hangLid(scope, spec, lid, 0) : scope.track(standLid(scope, lid, minX).translate(-rim, -wallY, 0))),
      ...chips.map(({ key, solid }, i) => {
        const x = i ? spec.endPlateX - model.geometry.endPlateThickness / 2 : spec.slots[0].x - spec.dividerThickness / 2;
        return part(key, placed
          ? scope.track(solid.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x, 0, rim, 1]))
          : scope.track(solid.translate(-outerRadius, 0, 0)));
      }),
    ];
  });
}

/** Where the test slots are, for the audit. */
export const getSandpaperBoxUprightTestSpec = getTestSpec;

/** Just the two magnet lips, each on a strip of wall, standing as they print. */
export function createSandpaperBoxUprightMagnetTestGeometries(params: ModelParams, model: Box): Part[] {
  const spec = getSandpaperBoxUprightSpec(params, model);
  const { latch, rim, outerRadius } = spec;
  if (!latch) return [];
  const low = latch.centerY - model.geometry.latchThumb + spec.ribRadius - Math.SQRT2 * latch.lipRadius - 2;
  const short: Spec = { ...spec, slots: [], hinged: false, mesh: null, minX: low - model.geometry.endWall, maxX: 2 * latch.lipRadius };
  return withCsg((csg, scope) => (["base", "lid"] as const).map((half) => {
    const size: [number, number, number] = [200, 2 * outerRadius, rim];
    const keep = scope.track(scope.track(csg.Manifold.cube(size)).translate(-100, 14 - 3 * outerRadius, rim - 16));
    const piece = scope.track(buildHalf(scope, short, model, half).intersect(keep));
    const upright = half === "base"
      ? scope.track(stand(scope, piece, short.minX).translate(rim, outerRadius, 0))
      : scope.track(standLid(scope, piece, short.minX).translate(-rim, outerRadius, 0));
    return { key: `magnet-${half}`, geometry: manifoldToGeometry(upright), quantity: 1 };
  }));
}

/** Everything the slicer can print. print.json picks what goes in a project. */
export function createSandpaperBoxUprightPrintSet(params: ModelParams, model: Box) {
  return [
    ...createSandpaperBoxUprightPartGeometries(params, model),
    ...createSandpaperBoxUprightTestGeometries(params, model),
    ...createSandpaperBoxUprightMagnetTestGeometries(params, model),
  ];
}

// --------------------------------------------------------------------- Preview

/** Both halves back to back, as they stand on the bed. */
function createPrintLayout(params: ModelParams, model: Box): ScenePart[] {
  const { bedSize } = model.geometry;
  const [base, lid] = createSandpaperBoxUprightPartGeometries(params, model);
  return [
    { key: "base-standing", geometry: base.geometry.translate(-2, 0, 0), material: "body" },
    { key: "lid-standing", geometry: lid.geometry.translate(2, 0, 0), material: LID_LOOK },
    {
      key: "bed",
      geometry: new THREE.BoxGeometry(bedSize, bedSize, 2).translate(0, 0, -1.05),
      material: { color: "#3c4148", roughness: 0.9, metalness: 0 },
    },
  ];
}

export function createSandpaperBoxUprightPreviewParts(
  params: ModelParams,
  model: Box,
  assemblyMode: AssemblyMode = "box",
): ScenePart[] {
  if (assemblyMode === "print-layout") return createPrintLayout(params, model);
  const spec = getSandpaperBoxUprightSpec(params, model);
  const open = assemblyMode === "lid-open";
  const placed = createSandpaperBoxUprightPlacedParts(params, model, open ? LID_PREVIEW_DEGREES : 0);
  const parts: ScenePart[] = placed.dividers.map((geometry, i) => ({ key: `divider-${i + 1}`, geometry, material: "accent" }));
  parts.push({ key: "end-plate", geometry: placed.endPlate, material: LID_LOOK });
  // "box" is the empty box, so the slots can be seen.
  if (assemblyMode !== "box") spec.compartments.forEach(({ start, width }, index) => {
    const { color, fill } = STACKS[index % STACKS.length];
    const sheets = Math.max(1, Math.floor((width * fill) / 1.5));
    parts.push({
      key: `discs-${index + 1}`,
      geometry: createDiscStack(spec, start + 0.25, sheets),
      material: { color, roughness: 0.95, metalness: 0 },
    });
  });
  if (open || assemblyMode === "lid") {
    parts.push({
      key: "lid",
      geometry: placed.lid,
      // See through the closed lid to the discs.
      material: open ? LID_LOOK : { ...LID_LOOK, opacity: 0.4, depthWrite: false },
    });
    placed.pins.forEach((geometry, i) => parts.push({ key: `hinge-pin-${i + 1}`, geometry, material: "accent" }));
    placed.magnets.forEach((geometry, i) =>
      parts.push({ key: `magnet-${i + 1}`, geometry, material: { color: "#c9ccd1", roughness: 0.3, metalness: 0.9 } }),
    );
  } else {
    placed.lid.dispose();
  }
  return parts;
}

export function getSandpaperBoxUprightDimensions(params: ModelParams, model: Box): ModelDimensions {
  const { minX, maxX, width, rim } = getSandpaperBoxUprightSpec(params, model);
  return { length: maxX - minX, width, height: rim };
}

export function updateSandpaperBoxUprightGuide(mesh: THREE.Mesh, params: ModelParams, model: Box) {
  const { width, rim, minX, maxX, minY, maxY } = getSandpaperBoxUprightSpec(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(maxX - minX, width, rim);
  mesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, rim / 2);
}

// ------------------------------------------------------------- Limits and audit

export const resolveUprightDividerSlots = (params: ModelParams, model: Box, anchor = 0) =>
  resolveDividerSlots(layOut(params, model).shared, anchor);

export function getSandpaperBoxUprightParameterLimits(model: Box, params: ModelParams, key: string): NumberLimits {
  const { geometry } = model;
  if (key === "slotPitch") {
    const limits = { ...getParameter(model, key).limits };
    const depth = getParam(params, "ribDepth");
    const slot = getParam(params, "dividerThickness") + getParam(params, "slotClearance") - 2 * geometry.earGap;
    const least = slot + 2 * depth + geometry.minimumLand;
    return { ...limits, min: Math.max(limits.min, Math.ceil(least / limits.step - 1e-6) * limits.step) };
  }
  const limits = getSandpaperBoxParameterLimits(asBox(model), layOut(params, model).shared, key);
  return key === "length" ? { ...limits, max: Math.min(limits.max, geometry.bedSize - 2 * geometry.bedMargin) } : limits;
}

export function getSandpaperBoxUprightStatusItems(params: ModelParams, unit: LengthUnit, model: Box) {
  const spec = getSandpaperBoxUprightSpec(params, model);
  return [
    `Box ${[spec.maxX - spec.minX, spec.width, 2 * spec.rim].map((value) => formatLength(value, unit)).join(" × ")}`,
    `Inside ${formatLength(2 * spec.innerHalf, unit)} long, ${formatLength(2 * spec.ribRadius, unit)} across`,
    `Sections ${spec.compartments.map(({ width }) => formatLength(width, unit)).join(" · ")}`,
  ];
}

export function getSandpaperBoxUprightAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: Box,
): AuditItem {
  const spec = getSandpaperBoxUprightSpec(params, model);
  const { geometry } = model;
  const show = (value: number) => formatLength(value, unit);
  const row = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "discRoom":
      return row(
        `${show(2 * (spec.ribRadius - spec.discRadius))} wider than the disc`,
        spec.ribRadius - spec.discRadius >= 3,
      );
    case "slotGrid": {
      const land = spec.pitch - 2 * (spec.slot.half + spec.slot.run);
      return row(`${spec.slotCount} slots every ${show(spec.pitch)}, plus one for the end plate`, land >= geometry.minimumLand - 0.01);
    }
    case "slopes": {
      const steepest = (slot: Slot) => (Math.atan(slot.run / spec.depth) * 180) / Math.PI;
      const degrees = Math.min(...spec.slots.map(steepest));
      return row(`Zigzag wall at ${degrees.toFixed(0)}° or steeper; 45° prints without supports`, degrees >= 44.9);
    }
    case "dividerFit":
      return row(
        `${(spec.slotWidth - spec.dividerThickness).toFixed(1)} mm of clearance at the ears' tips`,
        spec.slotWidth - spec.dividerThickness >= 0.4,
      );
    case "sections":
      return row(spec.compartments.map(({ width }) => show(width)).join(" · "));
    case "walls":
      return row(
        spec.mesh
          ? `${spec.wall.toFixed(1)} mm walls with open hexagons, so dust gets in`
          : `${spec.wall.toFixed(1)} mm solid walls`,
        spec.wall >= 1.2,
      );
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
        `Stands ${show(spec.printHeight)} tall on ${show(spec.width)} × ${show(spec.rim)} of a ${geometry.bedSize} mm P2S`,
        spec.printHeight <= room && spec.width <= room,
      );
    }
    case "printOrientation":
      return row("Base and lid stand on their closed ends; everything else lies flat; no supports");
    default:
      return row("Unsupported audit check", false);
  }
}

/** Two dividers never share a slot; the one that moved pushes the others. */
export function settleUprightDividers(params: ModelParams, model: Box, movedKey?: string): ModelParams {
  const slots = resolveUprightDividerSlots(params, model, Math.max(0, DIVIDER_SLOT_KEYS.indexOf(movedKey ?? "")));
  return { ...params, ...Object.fromEntries(slots.map((slot, i) => [DIVIDER_SLOT_KEYS[i], slot])) };
}
