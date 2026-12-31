import type { Manifold, Vec2, Vec3 } from "manifold-3d-v4";
import * as THREE from "three";
import { formatLength } from "../units";
import {
  extrudeInFrame,
  hullInFrame,
  manifoldToGeometry,
  subtractAll,
  unionAll,
  withCsg,
  type CsgScope,
  type Frame,
} from "./csg";
import { getParam, getParameter } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  LengthUnit,
  MiterSledBracketModelDefinition,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

// Self-registering 45° miter sled bracket (design brief Revision A).
//
// Coordinates (mm) follow the brief: the origin is the right-angle corner of
// the triangular bracket on the plywood top face. The plywood reference edge
// runs along +X at Y = 0 and the plywood lies at Y > 0, Z < 0. The hypotenuse
// (fence contact plane) lies on X + Y = leg; the flange thickness extends
// inward from that plane, so the fence angle never depends on flange thickness.
// Stations S are measured along the hypotenuse from (leg, 0) toward (0, leg).
//
// That layout is the right-of-blade hand: pushing the sled along +X with the
// fence behind the work, the reference edge is on the right and the blade on the
// left. Solids are always built that way; the left-of-blade hand is a mirror
// image (x → leg - x) applied to the finished bracket, rail, and preview.
//
// Printed parts are true CSG solids built with the shared Manifold kernel
// (./csg.ts), so every exported STL is watertight and manifold.

const EPSILON = 1e-6;
const SQRT2 = Math.SQRT2;
const FENCE_ANGLE_DEGREES = 45;
const BRIEF_HYPOTENUSE = 120 * SQRT2;

type P2 = Vec2;
type V3 = Vec3;

export type MiterSledBracketSpec = {
  bladeSide: "left" | "right";
  leg: number;
  hypotenuse: number;
  plateThickness: number;
  flangeHeight: number;
  flangeTop: number;
  flangeThickness: number;
  flangeStart: number;
  flangeEnd: number;
  reliefStep: number;
  ribThickness: number;
  ribHeight: number;
  ribFillet: number;
  ribStations: number[];
  ribProtrusions: number[];
  requestedRibProtrusion: number;
  fenceHoleStations: number[];
  fenceHoleHeight: number;
  fenceHoleDiameter: number;
  fenceHoleEdgeDistance: number;
  fenceHoleRibClearance: number;
  slots: Array<{ x: number; y: number }>;
  slotLength: number;
  slotWidth: number;
  washerDiameter: number;
  slotWasherClearance: number;
  slotPlasticWeb: number;
  bossWidth: number;
  bossHeight: number;
  grooveDepth: number;
  grooveMouth: number;
  grooveRoot: number;
  grooveCenterZ: number;
  grooveEnd: number;
  grooveFloor: number;
  leadIn: number;
  fitClearance: number;
  rootGap: number;
  tongueDepth: number;
  tongueEnd: number;
  tongueEngagedLength: number;
  lipProjection: number;
  lipThickness: number;
  railLength: number;
  retainerXs: number[];
  retainerHoleDiameter: number;
  retainerScrewLength: number;
  nutSlotWidth: number;
  nutSlotThickness: number;
  nutSlotY: number;
  nutSlotBottom: number;
  retainerBlindEnd: number;
  retainerTipY: number;
  retainerFlangeClearance: number;
  plywoodThickness: number;
  fenceThickness: number;
  fenceHeight: number;
  fenceLength: number;
  fenceScrewLength: number;
  fenceScrewCover: number;
  baseScrewLength: number;
  baseScrewCover: number;
  washerThickness: number;
  bedSize: number;
  railPrintLength: number;
  fitsBed: boolean;
  couponClearances: number[];
  couponLength: number;
  couponNotches: number[];
};

export type MiterSledBracketPartKey = "bracket" | "locating-rail" | "fit-coupons";

export type MiterSledBracketPart = {
  key: MiterSledBracketPartKey;
  label: string;
  quantity: number;
  geometry: THREE.BufferGeometry;
};

export type MiterSledBracketPreviewPart = {
  key: string;
  material: "wood" | "printed-accent" | "metal";
  geometry: THREE.BufferGeometry;
};

// ---------------------------------------------------------------------------
// 2D clearance helpers (plan view, X/Y)
// ---------------------------------------------------------------------------

function pointSegmentDistance(p: P2, a: P2, b: P2) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq < EPSILON ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segmentsIntersect(a: P2, b: P2, c: P2, d: P2) {
  const orient = (p: P2, q: P2, r: P2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

function segmentDistance(a: P2, b: P2, c: P2, d: P2) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

function pointInPolygon(p: P2, polygon: P2[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polygonSegmentDistance(polygon: P2[], a: P2, b: P2) {
  if (pointInPolygon(a, polygon) || pointInPolygon(b, polygon)) return 0;
  let best = Infinity;
  for (let index = 0; index < polygon.length; index += 1) {
    best = Math.min(best, segmentDistance(polygon[index], polygon[(index + 1) % polygon.length], a, b));
  }
  return best;
}

function polygonDistance(first: P2[], second: P2[]) {
  let best = Infinity;
  for (let index = 0; index < second.length; index += 1) {
    best = Math.min(best, polygonSegmentDistance(first, second[index], second[(index + 1) % second.length]));
  }
  return best;
}

// ---------------------------------------------------------------------------
// Spec
// ---------------------------------------------------------------------------

/** Point on the bracket in plan at hypotenuse station S, depth d inward. */
function hypotenusePoint(leg: number, station: number, depth: number): P2 {
  return [leg - station / SQRT2 - depth / SQRT2, station / SQRT2 - depth / SQRT2];
}

function ribFootprint(spec: { leg: number; flangeThickness: number }, station: number, halfWidth: number, protrusion: number): P2[] {
  const { leg, flangeThickness } = spec;
  return [
    hypotenusePoint(leg, station - halfWidth, flangeThickness),
    hypotenusePoint(leg, station - halfWidth, flangeThickness + protrusion),
    hypotenusePoint(leg, station + halfWidth, flangeThickness + protrusion),
    hypotenusePoint(leg, station + halfWidth, flangeThickness),
  ];
}

function slotSegment(slot: { x: number; y: number }, slotLength: number, slotWidth: number): [P2, P2] {
  const half = Math.max(0, slotLength / 2 - slotWidth / 2);
  return [
    [slot.x - half, slot.y],
    [slot.x + half, slot.y],
  ];
}

export function getMiterSledBracketSpec(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
): MiterSledBracketSpec {
  const g = model.geometry;
  const leg = getParam(params, "legLength");
  const hypotenuse = leg * SQRT2;
  const scale = leg / 120;
  const stationScale = hypotenuse / BRIEF_HYPOTENUSE;
  const plateThickness = getParam(params, "plateThickness");
  const flangeHeight = getParam(params, "flangeHeight");
  const flangeThickness = getParam(params, "flangeThickness");
  const ribThickness = getParam(params, "ribThickness");
  const requestedRibProtrusion = getParam(params, "ribProtrusion");
  const fitClearance = getParam(params, "fitClearance");
  const fenceHoleHeight = getParam(params, "fenceHoleHeight");
  const plywoodThickness = getParam(params, "plywoodThickness");
  const fenceThickness = getParam(params, "fenceThickness");
  const fenceHeight = getParam(params, "fenceHeight");
  const washerDiameter = getParam(params, "washerDiameter");

  const flangeStart = flangeThickness; // inner-face mitre at each end
  const flangeEnd = hypotenuse - flangeStart;
  const ribHeight = flangeHeight - g.ribTopDrop;
  const grooveDepth = g.grooveDepth;
  const grooveMouth = g.grooveMouth;
  const grooveRoot = grooveMouth + 2 * grooveDepth * Math.tan((g.dovetailFlankDegrees * Math.PI) / 180);
  const bossHeight = g.bossHeight;
  const bossWidth = g.bossWidth;
  const grooveCenterZ = bossHeight / 2;
  // Stop the groove before the flange footprint reaches the groove band.
  const grooveEnd = leg - flangeThickness * SQRT2 - grooveDepth - g.grooveStopWall;
  const retainerXs = [g.retainerStartInset, grooveEnd - g.retainerEndInset];
  const tongueEnd = grooveEnd - g.tongueStopGap;
  const tongueEngagedLength = tongueEnd - retainerXs.length * g.retainerHoleDiameter;

  const slots = g.slotCenters.map(([x, y]) => ({ x: x * scale, y: y * scale }));
  const ribStations = g.ribStations.map((station) => station * stationScale);
  const fenceHoleStations = g.fenceHoleStations.map((station) => station * stationScale);
  const nutSlotY = g.grooveDepth + g.nutSlotSetback;
  const nutSlotRects: P2[][] = retainerXs.map((x) =>
    rectangle(x - g.nutSlotWidth / 2, nutSlotY, x + g.nutSlotWidth / 2, nutSlotY + g.nutSlotThickness),
  );

  // Trim each rib so it keeps washer, groove, edge, and nut-trap clearance.
  const ribHalfWidth = ribThickness / 2 + g.ribFillet;
  const washerRadius = washerDiameter / 2;
  const ribFits = (station: number, protrusion: number) => {
    const footprint = ribFootprint({ leg, flangeThickness }, station, ribHalfWidth, protrusion);
    if (footprint.some(([x, y]) => x < g.edgeMargin || y < grooveDepth + g.grooveStopWall)) return false;
    for (const slot of slots) {
      const [a, b] = slotSegment(slot, g.slotLength, g.slotWidth);
      if (polygonSegmentDistance(footprint, a, b) < washerRadius + g.washerMargin) return false;
    }
    return nutSlotRects.every((rect) => polygonDistance(footprint, rect) >= g.nutSlotMargin);
  };
  const ribProtrusions = ribStations.map((station) => {
    if (ribFits(station, requestedRibProtrusion)) return requestedRibProtrusion;
    let low = 0;
    let high = requestedRibProtrusion;
    for (let step = 0; step < 40; step += 1) {
      const mid = (low + high) / 2;
      if (ribFits(station, mid)) low = mid;
      else high = mid;
    }
    return Math.floor(low * 10) / 10;
  });

  // Washer clearance to every obstacle a washer could hit along its slot.
  const obstacles: P2[][] = [
    ...ribStations.map((station, index) => ribFootprint({ leg, flangeThickness }, station, ribHalfWidth, ribProtrusions[index])),
    ...nutSlotRects,
  ];
  let slotWasherClearance = Infinity;
  let slotPlasticWeb = Infinity;
  for (const slot of slots) {
    const [a, b] = slotSegment(slot, g.slotLength, g.slotWidth);
    for (const obstacle of obstacles) {
      slotWasherClearance = Math.min(slotWasherClearance, polygonSegmentDistance(obstacle, a, b) - washerRadius);
    }
    slotWasherClearance = Math.min(slotWasherClearance, slot.y - bossWidth - washerRadius);
    const flangeLine = leg - (flangeThickness + g.flangeFillet) * SQRT2;
    for (const [x, y] of [a, b]) {
      slotWasherClearance = Math.min(slotWasherClearance, (flangeLine - x - y) / SQRT2 - washerRadius);
      slotWasherClearance = Math.min(slotWasherClearance, x - washerRadius);
      slotPlasticWeb = Math.min(slotPlasticWeb, x - g.slotWidth / 2, y - bossWidth - g.slotWidth / 2, (leg - x - y) / SQRT2 - flangeThickness - g.slotWidth / 2);
    }
  }

  // Fence holes: edge distance to flange ends and clearance to rib faces.
  const fenceHoleDiameter = g.fenceHoleDiameter;
  const fenceHoleEdgeDistance = Math.min(
    ...fenceHoleStations.map((station) => Math.min(station - flangeStart, flangeEnd - station)),
  );
  const fenceHoleRibClearance = Math.min(
    ...fenceHoleStations.flatMap((station) =>
      ribStations.map((rib) => Math.abs(rib - station) - ribThickness / 2 - g.ribFillet),
    ),
  );

  const retainerScrewLength = g.retainerScrewLength;
  const retainerTipY = -g.lipThickness + retainerScrewLength;
  const retainerBlindEnd = bossWidth - g.retainerBackWall;
  const retainerFlangeClearance = Math.min(
    ...retainerXs.map(
      (x) => (leg - flangeThickness * SQRT2 - (x + g.nutSlotWidth / 2) - (nutSlotY + g.nutSlotThickness)) / SQRT2,
    ),
  );

  const fenceScrewLength = g.fenceScrewLength;
  const baseScrewLength = g.baseScrewLength;
  const railPrintLength = leg;
  return {
    leg,
    hypotenuse,
    plateThickness,
    flangeHeight,
    flangeTop: plateThickness + flangeHeight,
    flangeThickness,
    flangeStart,
    flangeEnd,
    reliefStep: g.reliefStep,
    ribThickness,
    ribHeight,
    ribFillet: g.ribFillet,
    ribStations,
    ribProtrusions,
    requestedRibProtrusion,
    fenceHoleStations,
    fenceHoleHeight,
    fenceHoleDiameter,
    fenceHoleEdgeDistance,
    fenceHoleRibClearance,
    slots,
    slotLength: g.slotLength,
    slotWidth: g.slotWidth,
    washerDiameter,
    slotWasherClearance,
    slotPlasticWeb,
    bossWidth,
    bossHeight,
    grooveDepth,
    grooveMouth,
    grooveRoot,
    grooveCenterZ,
    grooveEnd,
    grooveFloor: grooveCenterZ - grooveRoot / 2,
    leadIn: g.leadIn,
    fitClearance,
    rootGap: g.tongueRootGap,
    tongueDepth: grooveDepth - g.tongueRootGap,
    tongueEnd,
    tongueEngagedLength,
    lipProjection: g.lipProjection,
    lipThickness: g.lipThickness,
    railLength: leg,
    retainerXs,
    retainerHoleDiameter: g.retainerHoleDiameter,
    retainerScrewLength,
    nutSlotWidth: g.nutSlotWidth,
    nutSlotThickness: g.nutSlotThickness,
    nutSlotY,
    nutSlotBottom: grooveCenterZ - g.nutSlotDepthBelowAxis,
    retainerBlindEnd,
    retainerTipY,
    retainerFlangeClearance,
    plywoodThickness,
    fenceThickness,
    fenceHeight,
    fenceLength: g.fencePreviewLength,
    fenceScrewLength,
    fenceScrewCover: flangeThickness + fenceThickness - fenceScrewLength,
    baseScrewLength,
    baseScrewCover: plateThickness + g.washerThickness + plywoodThickness - baseScrewLength,
    washerThickness: g.washerThickness,
    bedSize: g.bedSize,
    railPrintLength,
    fitsBed: leg <= g.bedSize - 2 * g.bedMargin && railPrintLength <= g.bedSize - 2 * g.bedMargin,
    couponClearances: g.couponClearances,
    couponLength: g.couponLength,
    // One notch at 0.10 mm, plus one per 0.05 mm, so counts stay unique across
    // coupon sets printed at different times.
    couponNotches: g.couponClearances.map((value) => Math.max(1, Math.round(value / 0.05) - 1)),
    bladeSide: getParam(params, "bladeSide") < 0.5 ? "left" : "right",
  };
}

// ---------------------------------------------------------------------------
// CSG construction
// ---------------------------------------------------------------------------

const AXIS_X: V3 = [1, 0, 0];
const AXIS_Y: V3 = [0, 1, 0];
const AXIS_Z: V3 = [0, 0, 1];
const AXIS_NEG_Y: V3 = [0, -1, 0];
const ORIGIN: V3 = [0, 0, 0];
const INWARD: V3 = [-1 / SQRT2, -1 / SQRT2, 0];
const OUTWARD: V3 = [1 / SQRT2, 1 / SQRT2, 0];
const ALONG: V3 = [-1 / SQRT2, 1 / SQRT2, 0];
const CUT = 1;

function frame(origin: V3, u: V3, v: V3, w: V3): Frame {
  return { origin, u, v, w };
}

const PLAN = frame(ORIGIN, AXIS_X, AXIS_Y, AXIS_Z);
// (Y, Z) profiles extruded along +X.
const ALONG_X = frame(ORIGIN, AXIS_Y, AXIS_Z, AXIS_X);
// (X, Z) profiles extruded along −Y (toward the outside of the plywood edge).
const ALONG_NEG_Y = frame(ORIGIN, AXIS_X, AXIS_Z, AXIS_NEG_Y);

function rectangle(a0: number, b0: number, a1: number, b1: number): P2[] {
  return [
    [a0, b0],
    [a1, b0],
    [a1, b1],
    [a0, b1],
  ];
}

function circle(a: number, b: number, radius: number, segments = 32): P2[] {
  return Array.from({ length: segments }, (_, index) => {
    const angle = (index / segments) * Math.PI * 2;
    return [a + Math.cos(angle) * radius, b + Math.sin(angle) * radius] as P2;
  });
}

/** Teardrop hole with its 45° roof pointing toward +v (up when printed). */
function teardrop(a: number, b: number, radius: number, segments = 28): P2[] {
  const points: P2[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const angle = (3 * Math.PI) / 4 + (index / segments) * ((3 * Math.PI) / 2);
    points.push([a + Math.cos(angle) * radius, b + Math.sin(angle) * radius]);
  }
  points.push([a, b + radius * SQRT2]);
  return points;
}

function capsule(a: number, b: number, length: number, width: number, segments = 12): P2[] {
  const radius = width / 2;
  const half = Math.max(0, length / 2 - radius);
  const points: P2[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const angle = -Math.PI / 2 + (index / segments) * Math.PI;
    points.push([a + half + Math.cos(angle) * radius, b + Math.sin(angle) * radius]);
  }
  for (let index = 0; index <= segments; index += 1) {
    const angle = Math.PI / 2 + (index / segments) * Math.PI;
    points.push([a - half + Math.cos(angle) * radius, b + Math.sin(angle) * radius]);
  }
  return points;
}

/** Dovetail profile in (Y, Z); `open` widens the flanks for lead-ins. */
function dovetailProfile(spec: MiterSledBracketSpec, depth: number, open: number, front = -CUT): P2[] {
  const zc = spec.grooveCenterZ;
  const half = (y: number) => spec.grooveMouth / 2 + y + open;
  return [
    [front, zc - half(front)],
    [depth, zc - half(depth)],
    [depth, zc + half(depth)],
    [front, zc + half(front)],
  ];
}

function grooveCutter(scope: CsgScope, spec: MiterSledBracketSpec, length: number) {
  const nominal = dovetailProfile(spec, spec.grooveDepth, 0);
  const open = dovetailProfile(spec, spec.grooveDepth, spec.leadIn);
  return unionAll(scope, [
    extrudeInFrame(scope, ALONG_X, nominal, -CUT, length),
    hullInFrame(scope, ALONG_X, [
      { outline: open, w: -CUT },
      { outline: open, w: 0 },
      { outline: nominal, w: spec.leadIn * 3 },
    ]),
  ]);
}

/** Removes the bottom outside edge along the reference face (elephant foot). */
function frontChamferCutter(scope: CsgScope, spec: MiterSledBracketSpec, length: number) {
  const r = spec.reliefStep;
  return extrudeInFrame(
    scope,
    ALONG_X,
    [
      [-CUT, -CUT],
      [r + CUT, -CUT],
      [-CUT, r + CUT],
    ],
    -CUT,
    length + CUT,
  );
}

function wallFrame(spec: MiterSledBracketSpec, station = 0): Frame {
  const [x, y] = hypotenusePoint(spec.leg, station, 0);
  return frame([x, y, 0], ALONG, AXIS_Z, OUTWARD);
}

function buildBracket(scope: CsgScope, spec: MiterSledBracketSpec, model: MiterSledBracketModelDefinition): Manifold {
  const { leg, hypotenuse: L, plateThickness: plate, flangeThickness: t, flangeTop } = spec;
  const solids: Manifold[] = [
    extrudeInFrame(scope, PLAN, [[0, 0], [leg, 0], [0, leg]], 0, plate),
    extrudeInFrame(scope, PLAN, rectangle(0, 0, leg, spec.bossWidth), 0, spec.bossHeight),
    // Flange: outer face on the hypotenuse, thickness inward (w < 0).
    extrudeInFrame(scope, wallFrame(spec), rectangle(-10, 0, L + 10, flangeTop), -t, 0),
  ];
  // Root fillet between flange and plate, along the whole inner face.
  const filletSize = model.geometry.flangeFillet;
  solids.push(
    extrudeInFrame(
      scope,
      frame([leg, 0, 0], INWARD, AXIS_Z, ALONG),
      [
        [t - 0.01, plate - 0.01],
        [t + filletSize, plate - 0.01],
        [t - 0.01, plate + filletSize],
      ],
      -10,
      L + 10,
    ),
  );
  // Gussets with root fillets on both sides.
  spec.ribStations.forEach((station, index) => {
    const protrusion = spec.ribProtrusions[index];
    if (protrusion < 4) return;
    const [x, y] = hypotenusePoint(leg, station, 0);
    const toe = 2;
    const topFlat = Math.min(3, protrusion / 3);
    solids.push(
      extrudeInFrame(
        scope,
        frame([x, y, 0], INWARD, AXIS_Z, ALONG),
        [
          [t - 0.01, plate - 0.01],
          [t + protrusion, plate - 0.01],
          [t + protrusion, plate + toe],
          [t + topFlat, plate + spec.ribHeight],
          [t - 0.01, plate + spec.ribHeight],
        ],
        -spec.ribThickness / 2,
        spec.ribThickness / 2,
      ),
    );
    const h = spec.ribThickness / 2;
    const f = spec.ribFillet;
    for (const side of [1, -1]) {
      solids.push(
        extrudeInFrame(
          scope,
          frame([x, y, 0], ALONG, AXIS_Z, OUTWARD),
          [
            [side * (h - 0.01), plate - 0.01],
            [side * (h + f), plate - 0.01],
            [side * (h - 0.01), plate + f],
          ],
          -(t + protrusion - 0.5),
          -(t - 0.01),
        ),
      );
    }
  });

  // Clip everything to the triangle so flange ends and fillets are mitred.
  const clip = extrudeInFrame(scope, PLAN, [[0, 0], [leg, 0], [0, leg]], -CUT, flangeTop + CUT);
  const body = scope.track(unionAll(scope, solids).intersect(clip));

  const reliefLine = leg - spec.reliefStep * SQRT2;
  const cutters: Manifold[] = [
    grooveCutter(scope, spec, spec.grooveEnd),
    frontChamferCutter(scope, spec, leg),
    // Inside-corner relief where the fence meets the plywood: the bottom of the
    // fence face steps back so a fence or plywood arris cannot hold it off.
    extrudeInFrame(
      scope,
      PLAN,
      [
        [reliefLine + 50, -50],
        [leg + 200, -50],
        [-50, leg + 200],
        [-50, reliefLine + 50],
      ],
      -CUT,
      spec.reliefStep,
    ),
    ...spec.slots.map((slot) =>
      extrudeInFrame(scope, PLAN, capsule(slot.x, slot.y, spec.slotLength, spec.slotWidth), -CUT, plate + CUT),
    ),
    ...spec.fenceHoleStations.map((station) =>
      extrudeInFrame(
        scope,
        wallFrame(spec),
        teardrop(station, plate + spec.fenceHoleHeight, spec.fenceHoleDiameter / 2),
        -t - CUT,
        CUT,
      ),
    ),
    ...spec.retainerXs.flatMap((x) => [
      // M3 clearance hole along Y (horizontal, so teardrop), blind at the back.
      extrudeInFrame(
        scope,
        ALONG_NEG_Y,
        teardrop(x, spec.grooveCenterZ, spec.retainerHoleDiameter / 2),
        -spec.retainerBlindEnd,
        CUT,
      ),
      // Captive nut slot, open from the top of the boss.
      extrudeInFrame(
        scope,
        PLAN,
        rectangle(x - spec.nutSlotWidth / 2, spec.nutSlotY, x + spec.nutSlotWidth / 2, spec.nutSlotY + spec.nutSlotThickness),
        spec.nutSlotBottom,
        spec.bossHeight + CUT,
      ),
    ]),
  ];
  return subtractAll(scope, body, cutters);
}

export function createMiterSledBracketBracketGeometry(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
) {
  const spec = getMiterSledBracketSpec(params, model);
  return withCsg((_, scope) => applyHand(manifoldToGeometry(buildBracket(scope, spec, model)), spec));
}

/** Mirror a finished geometry (x → leg - x) for the left-of-blade hand. */
function applyHand(geometry: THREE.BufferGeometry, spec: MiterSledBracketSpec) {
  if (spec.bladeSide === "right") return geometry;
  const mirrored = geometry.index ? geometry.toNonIndexed() : geometry;
  if (mirrored !== geometry) geometry.dispose();
  const position = mirrored.getAttribute("position");
  for (let index = 0; index < position.count; index += 3) {
    // Reflection flips triangle winding, so swap two corners to face outward.
    const [ax, ay, az] = [position.getX(index + 1), position.getY(index + 1), position.getZ(index + 1)];
    position.setXYZ(index, spec.leg - position.getX(index), position.getY(index), position.getZ(index));
    position.setXYZ(index + 1, spec.leg - position.getX(index + 2), position.getY(index + 2), position.getZ(index + 2));
    position.setXYZ(index + 2, spec.leg - ax, ay, az);
  }
  mirrored.deleteAttribute("uv");
  mirrored.computeVertexNormals();
  mirrored.computeBoundingBox();
  mirrored.computeBoundingSphere();
  return mirrored;
}

function tongueProfile(spec: MiterSledBracketSpec, clearance: number, shrink: number): P2[] {
  const zc = spec.grooveCenterZ;
  const depth = spec.tongueDepth - shrink;
  const half = (y: number) => spec.grooveMouth / 2 + y - clearance * SQRT2 - shrink;
  const back = -0.5;
  return [
    [back, zc - half(back)],
    [depth, zc - half(depth)],
    [depth, zc + half(depth)],
    [back, zc + half(back)],
  ];
}

/** Male dovetail along X with a lead-in chamfer on its leading (+X) end. */
function tongue(scope: CsgScope, spec: MiterSledBracketSpec, clearance: number, x0: number, x1: number) {
  const nominal = tongueProfile(spec, clearance, 0);
  const lead = tongueProfile(spec, clearance, spec.leadIn);
  const chamfer = spec.leadIn * 3;
  return unionAll(scope, [
    extrudeInFrame(scope, ALONG_X, nominal, x0, x1 - chamfer + 0.01),
    hullInFrame(scope, ALONG_X, [
      { outline: nominal, w: x1 - chamfer },
      { outline: lead, w: x1 },
    ]),
  ]);
}

function buildRail(scope: CsgScope, spec: MiterSledBracketSpec, clearance: number): Manifold {
  const length = spec.railLength;
  const bottom = -spec.lipProjection;
  const c = spec.leadIn * 3;
  // Body in (X, Z), extruded from the registration face (Y = 0) outward.
  const body = extrudeInFrame(
    scope,
    ALONG_NEG_Y,
    [
      [0, bottom + c],
      [c, bottom],
      [length - c, bottom],
      [length, bottom + c],
      [length, spec.bossHeight],
      [0, spec.bossHeight],
    ],
    0,
    spec.lipThickness,
  );
  const solid = unionAll(scope, [body, tongue(scope, spec, clearance, 0, spec.tongueEnd)]);
  // Retaining-screw holes print vertically when the rail lies on its face.
  const holes = spec.retainerXs.map((x) =>
    extrudeInFrame(scope, ALONG_NEG_Y, circle(x, spec.grooveCenterZ, spec.retainerHoleDiameter / 2), -spec.grooveDepth - CUT, spec.lipThickness + CUT),
  );
  return subtractAll(scope, solid, holes);
}

/** Rail in assembled position: registration face on Y = 0, lip below Z = 0. */
export function createMiterSledBracketRailGeometry(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
) {
  const spec = getMiterSledBracketSpec(params, model);
  return withCsg((_, scope) => applyHand(manifoldToGeometry(buildRail(scope, spec, spec.fitClearance)), spec));
}

/** Lay the rail on its outer face with the tongue up, resting on Z = 0. */
function orientRailForPrint(geometry: THREE.BufferGeometry, spec: MiterSledBracketSpec) {
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, spec.bossHeight, spec.lipThickness);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createMiterSledBracketCouponGeometry(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
) {
  const spec = getMiterSledBracketSpec(params, model);
  const length = spec.couponLength;
  return withCsg((_, scope) => {
    // Female coupon: a straight, open-ended section of the grooved boss with a
    // base tab, printed the same way as the bracket.
    const female = subtractAll(
      scope,
      unionAll(scope, [
        extrudeInFrame(scope, PLAN, rectangle(0, 0, length, spec.bossWidth), 0, spec.bossHeight),
        extrudeInFrame(scope, PLAN, rectangle(0, 0, length, spec.bossWidth + 10), 0, spec.plateThickness),
      ]),
      [grooveCutter(scope, spec, length + CUT), frontChamferCutter(scope, spec, length)],
    );
    const pieces = [manifoldToGeometry(female)];
    spec.couponClearances.forEach((clearance, index) => {
      const body = unionAll(scope, [
        extrudeInFrame(scope, ALONG_NEG_Y, rectangle(0, 0, length, spec.bossHeight), 0, spec.lipThickness),
        tongue(scope, spec, clearance, 0, length),
      ]);
      // Notch count on the back edge identifies the clearance.
      const notches = Array.from({ length: spec.couponNotches[index] }, (_, notch) => {
        const x = length - 4 - notch * 3.5;
        return extrudeInFrame(
          scope,
          ALONG_NEG_Y,
          [
            [x - 0.9, spec.bossHeight + CUT],
            [x, spec.bossHeight - 1.5],
            [x + 0.9, spec.bossHeight + CUT],
          ],
          -CUT,
          spec.lipThickness + CUT,
        );
      });
      const male = orientRailForPrint(manifoldToGeometry(subtractAll(scope, body, notches)), spec);
      male.translate(0, spec.bossWidth + 16 + index * (spec.bossHeight + 6), 0);
      pieces.push(male);
    });
    return mergePositionGeometries(pieces);
  });
}

function mergePositionGeometries(geometries: THREE.BufferGeometry[]) {
  const positions: number[] = [];
  for (const geometry of geometries) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    positions.push(...(source.getAttribute("position").array as Float32Array));
    if (source !== geometry) source.dispose();
    geometry.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}


export function createMiterSledBracketPartGeometries(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
): MiterSledBracketPart[] {
  const spec = getMiterSledBracketSpec(params, model);
  return [
    {
      key: "bracket",
      label: "Triangular bracket (Part A)",
      quantity: 1,
      geometry: createMiterSledBracketBracketGeometry(params, model),
    },
    {
      key: "locating-rail",
      label: "Locating rail with registration lip (Part B)",
      quantity: 1,
      geometry: orientRailForPrint(createMiterSledBracketRailGeometry(params, model), spec),
    },
    {
      key: "fit-coupons",
      label: `Dovetail fit coupons (${spec.couponClearances.map((value) => value.toFixed(2)).join(" / ")} mm)`,
      quantity: 1,
      geometry: createMiterSledBracketCouponGeometry(params, model),
    },
  ];
}

// ---------------------------------------------------------------------------
// Preview (wood and hardware stand-ins). Everything is shifted so the bracket
// footprint is centered on the viewer origin.
// ---------------------------------------------------------------------------

function previewOffset(spec: MiterSledBracketSpec): V3 {
  return [-spec.leg / 2, -spec.leg / 2, 0];
}

export function createMiterSledBracketGeometry(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
) {
  const spec = getMiterSledBracketSpec(params, model);
  const geometry = createMiterSledBracketBracketGeometry(params, model);
  geometry.translate(...previewOffset(spec));
  return geometry;
}

function cylinderBetween(start: V3, end: V3, radius: number, segments = 16) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const length = a.distanceTo(b);
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments);
  const direction = b.clone().sub(a).normalize();
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction));
  const middle = a.add(b).multiplyScalar(0.5);
  geometry.translate(middle.x, middle.y, middle.z);
  return geometry;
}

export function createMiterSledBracketPreviewParts(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
): MiterSledBracketPreviewPart[] {
  const spec = getMiterSledBracketSpec(params, model);
  const offset = previewOffset(spec);
  const parts: MiterSledBracketPreviewPart[] = [];
  const push = (key: string, material: MiterSledBracketPreviewPart["material"], geometry: THREE.BufferGeometry) => {
    const handed = applyHand(geometry, spec);
    handed.translate(...offset);
    parts.push({ key, material, geometry: handed });
  };

  // The rail builder already applies the hand, so it bypasses push().
  const rail = createMiterSledBracketRailGeometry(params, model);
  rail.translate(...offset);
  parts.push({ key: "locating-rail", material: "printed-accent", geometry: rail });

  // Plywood base: reference edge on Y = 0, top face on Z = 0.
  const plywoodLength = spec.leg + spec.fenceLength * 0.9;
  const plywoodDepth = spec.leg + spec.fenceLength * 0.55;
  const plywood = new THREE.BoxGeometry(plywoodLength, plywoodDepth, spec.plywoodThickness);
  plywood.translate(spec.leg + 40 - plywoodLength / 2, plywoodDepth / 2, -spec.plywoodThickness / 2);
  push("plywood-base", "wood", plywood);

  // Wood fence against the flange's outer face, its near end cut flush with
  // the plywood reference edge, running at 45° to the runner.
  const fencePlan = new THREE.Shape([
    new THREE.Vector2(spec.leg, 0),
    new THREE.Vector2(spec.leg - spec.fenceLength / SQRT2, spec.fenceLength / SQRT2),
    new THREE.Vector2(
      spec.leg - spec.fenceLength / SQRT2 + spec.fenceThickness / SQRT2,
      spec.fenceLength / SQRT2 + spec.fenceThickness / SQRT2,
    ),
    new THREE.Vector2(spec.leg + spec.fenceThickness * SQRT2, 0),
  ]);
  const fence = new THREE.ExtrudeGeometry(fencePlan, { bevelEnabled: false, depth: spec.fenceHeight, steps: 1 });
  push("wood-fence", "wood", fence);

  // Fence screws through the flange into the fence.
  const holeZ = spec.plateThickness + spec.fenceHoleHeight;
  spec.fenceHoleStations.forEach((station, index) => {
    const head = hypotenusePoint(spec.leg, station, spec.flangeThickness + 2.5);
    const tip = hypotenusePoint(spec.leg, station, spec.flangeThickness - spec.fenceScrewLength);
    push(`fence-screw-${index + 1}`, "metal", cylinderBetween([head[0], head[1], holeZ], [tip[0], tip[1], holeZ], 2.1));
    const headA = hypotenusePoint(spec.leg, station, spec.flangeThickness);
    push(`fence-screw-head-${index + 1}`, "metal", cylinderBetween([headA[0], headA[1], holeZ], [head[0], head[1], holeZ], 4.3, 20));
  });

  // Base screws with washers in the slots.
  spec.slots.forEach((slot, index) => {
    const top = spec.plateThickness + spec.washerThickness;
    push(`base-washer-${index + 1}`, "metal", cylinderBetween([slot.x, slot.y, spec.plateThickness], [slot.x, slot.y, top], spec.washerDiameter / 2, 24));
    push(`base-screw-${index + 1}`, "metal", cylinderBetween([slot.x, slot.y, top + 3], [slot.x, slot.y, top - spec.baseScrewLength], 2.1));
    push(`base-screw-head-${index + 1}`, "metal", cylinderBetween([slot.x, slot.y, top], [slot.x, slot.y, top + 3], 4.3, 20));
  });

  // M3 retaining screws and captive nuts.
  spec.retainerXs.forEach((x, index) => {
    const zc = spec.grooveCenterZ;
    push(`retainer-screw-${index + 1}`, "metal", cylinderBetween([x, -spec.lipThickness - 2.5, zc], [x, spec.retainerTipY, zc], 1.5));
    push(`retainer-head-${index + 1}`, "metal", cylinderBetween([x, -spec.lipThickness - 2.5, zc], [x, -spec.lipThickness, zc], 2.8, 20));
    push(`retainer-nut-${index + 1}`, "metal", cylinderBetween([x, spec.nutSlotY + 0.15, zc], [x, spec.nutSlotY + spec.nutSlotThickness - 0.15, zc], 3.1, 6));
  });
  return parts;
}

export function getMiterSledBracketDimensions(
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
): ModelDimensions {
  const spec = getMiterSledBracketSpec(params, model);
  return {
    length: spec.leg + spec.lipThickness,
    width: spec.leg + spec.lipThickness,
    height: spec.flangeTop + spec.lipProjection,
  };
}

export function updateMiterSledBracketGuide(
  mesh: THREE.Mesh,
  params: ModelParams,
  model: MiterSledBracketModelDefinition,
) {
  const spec = getMiterSledBracketSpec(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(spec.leg, spec.leg, spec.flangeTop);
  mesh.position.set(0, 0, spec.flangeTop / 2);
}

// ---------------------------------------------------------------------------
// Limits, status, audit
// ---------------------------------------------------------------------------

export function getMiterSledBracketParameterLimits(
  model: MiterSledBracketModelDefinition,
  params: ModelParams,
  key: string,
): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const g = model.geometry;
  if (key === "fenceHoleHeight") {
    limits.max = Math.min(limits.max, getParam(params, "flangeHeight") - g.fenceHoleTopMargin);
  } else if (key === "flangeHeight") {
    limits.min = Math.max(limits.min, getParam(params, "fenceHoleHeight") + g.fenceHoleTopMargin);
    limits.max = Math.min(limits.max, getParam(params, "fenceHeight") - g.fenceAboveFlange);
  } else if (key === "fenceHeight") {
    limits.min = Math.max(limits.min, getParam(params, "flangeHeight") + g.fenceAboveFlange);
  } else if (key === "ribProtrusion") {
    limits.max = Math.min(limits.max, getParam(params, "legLength") / 4);
  } else if (key === "plywoodThickness") {
    limits.min = Math.max(limits.min, g.lipProjection + g.minimumPlywoodBelowLip);
  }
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

export function getMiterSledBracketStatusItems(
  params: ModelParams,
  unit: LengthUnit,
  model: MiterSledBracketModelDefinition,
) {
  const spec = getMiterSledBracketSpec(params, model);
  return [
    `For sled ${spec.bladeSide} of blade`,
    `Fence ${FENCE_ANGLE_DEGREES}° to runner`,
    `Legs ${formatLength(spec.leg, unit)} · hypotenuse ${formatLength(spec.hypotenuse, unit)}`,
    `Flange ${formatLength(spec.flangeHeight, unit)} above plate`,
    `Fit ${formatLength(spec.fitClearance, unit)} per flank`,
  ];
}

function list(values: number[], unit: LengthUnit) {
  return values.map((value) => formatLength(value, unit)).join(", ");
}

export function getMiterSledBracketAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: MiterSledBracketModelDefinition,
): AuditItem {
  const spec = getMiterSledBracketSpec(params, model);
  const g = model.geometry;
  const pass = (value: string): AuditItem => ({ label: check.label, value, status: "pass" });
  const warn = (value: string): AuditItem => ({ label: check.label, value, status: "warn" });

  switch (check.key) {
    case "bladeSide":
      return pass(
        `Sled ${spec.bladeSide} of blade · locating edge on the outer ${spec.bladeSide} side, fence behind the work`,
      );
    case "fenceAngle":
      return pass(
        `${FENCE_ANGLE_DEGREES.toFixed(3)}° in plan · fence face on X + Y = ${formatLength(spec.leg, unit)}, flange thickness inward`,
      );
    case "triangle":
      return pass(
        `${formatLength(spec.leg, unit)} × ${formatLength(spec.leg, unit)} legs · ${formatLength(spec.hypotenuse, unit)} hypotenuse · ${formatLength(spec.plateThickness, unit)} plate`,
      );
    case "flange":
      return pass(
        `${formatLength(spec.flangeHeight, unit)} above plate × ${formatLength(spec.flangeThickness, unit)} thick · ${formatLength(spec.hypotenuse, unit)} fence contact`,
      );
    case "gussets": {
      const trimmed = spec.ribProtrusions.filter((value) => value < spec.requestedRibProtrusion - EPSILON).length;
      const text = `3 × ${formatLength(spec.ribThickness, unit)} ribs, ${formatLength(spec.ribHeight, unit)} tall · protrusion ${list(spec.ribProtrusions, unit)}${trimmed ? ` (${trimmed} trimmed for clearance)` : ""}`;
      return spec.ribProtrusions.every((value) => value >= g.minimumRibProtrusion) ? pass(text) : warn(`${text} · a rib is too short to brace the flange`);
    }
    case "fenceHoles": {
      const text = `4 × Ø${formatLength(spec.fenceHoleDiameter, unit)} teardrop at ${formatLength(spec.fenceHoleHeight, unit)} · ${formatLength(spec.fenceHoleEdgeDistance, unit)} end distance · ${formatLength(spec.fenceHoleRibClearance, unit)} to ribs`;
      return spec.fenceHoleEdgeDistance >= g.minimumHoleEdgeDistance && spec.fenceHoleRibClearance >= g.screwHeadDiameter / 2
        ? pass(text)
        : warn(`${text} · driver or edge clearance is tight`);
    }
    case "baseSlots": {
      const text = `3 × ${formatLength(spec.slotLength, unit)} × ${formatLength(spec.slotWidth, unit)} slots · Ø${formatLength(spec.washerDiameter, unit)} washers clear by ${formatLength(spec.slotWasherClearance, unit)} · ${formatLength(spec.slotPlasticWeb, unit)} min web`;
      return spec.slotWasherClearance >= 0 && spec.slotPlasticWeb >= g.minimumSlotWeb ? pass(text) : warn(`${text} · washer or web clearance fails`);
    }
    case "dovetail":
      return pass(
        `${formatLength(spec.grooveDepth, unit)} deep · ${formatLength(spec.grooveMouth, unit)} mouth / ${formatLength(spec.grooveRoot, unit)} root · ${g.dovetailFlankDegrees}° flanks · ${formatLength(spec.grooveEnd, unit)} long, stopped`,
      );
    case "railFit": {
      const text = `${formatLength(spec.fitClearance, unit)} per flank · ${formatLength(spec.rootGap, unit)} root gap · ${formatLength(spec.tongueEngagedLength, unit)} engaged`;
      return spec.rootGap > 0 ? pass(text) : warn(`${text} · tongue can bottom out`);
    }
    case "registrationLip": {
      const text = `${formatLength(spec.lipProjection, unit)} below plate × ${formatLength(spec.lipThickness, unit)} · straight ${formatLength(spec.railLength, unit)} face`;
      return spec.plywoodThickness - spec.lipProjection >= g.minimumPlywoodBelowLip - EPSILON
        ? pass(text)
        : warn(`${text} · lip is too deep for the plywood`);
    }
    case "retainers": {
      const text = `2 × M3 × ${formatLength(spec.retainerScrewLength, unit)} at X = ${list(spec.retainerXs, unit)} · captive nuts`;
      return spec.retainerFlangeClearance >= 0 && spec.retainerTipY <= spec.retainerBlindEnd
        ? pass(text)
        : warn(`${text} · nut trap or screw tip conflicts`);
    }
    case "hardware": {
      const text = `#8 × ${formatLength(spec.fenceScrewLength, unit)} fence screws leave ${formatLength(spec.fenceScrewCover, unit)} · #8 × ${formatLength(spec.baseScrewLength, unit)} base screws leave ${formatLength(spec.baseScrewCover, unit)}`;
      return spec.fenceScrewCover >= g.minimumScrewCover && spec.baseScrewCover >= g.minimumScrewCover
        ? pass(text)
        : warn(`${text} · a screw tip could break through`);
    }
    case "bedFit":
      return spec.fitsBed
        ? pass(`Bracket ${formatLength(spec.leg, unit)} square and rail ${formatLength(spec.railPrintLength, unit)} each fit the ${spec.bedSize} mm P2S bed`)
        : warn(`A part exceeds the ${spec.bedSize} mm bed`);
    case "fitCoupons":
      return pass(
        `${spec.couponClearances.length} male coupons at ${spec.couponClearances.map((value) => value.toFixed(2)).join(" / ")} mm + 1 female, ${formatLength(spec.couponLength, unit)} long`,
      );
    case "printOrientation":
      return pass("Bracket base down · rail on its outer face, tongue up · no supports");
    case "bladePath":
      return warn("Not modeled · verify the full blade envelope with the saw disconnected");
    default:
      return warn("Unsupported audit check");
  }
}
