import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { getHardware, STARTING_GAP } from "../parts/hardware";
import { circle, hexagon } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, getCsg, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { ScenePart } from "./definition";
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

// A sled runner for the T-shaped miter slots of a SawStop Industrial Cabinet
// Saw. One edge is solid and straight. The other has leaf springs, each pushed
// out by a screw head that rides up a steep ramp, so the play can be taken out
// without touching the screws that hold the runner to the sled.
//
// Print coordinates (mm): X along the slot, Y across it with the springs at
// +Y, Z = 0 at the face next to the slot floor. The screws go in from there.
// The viewer shows the runner turned over, the way it is screwed on.

export type SawStopMiterRunnerModelDefinition = ModelConfig & {
  viewer: "sawstop-miter-runner-v1";
  geometry: {
    /** Space under the runner, so that it never carries the sled. */
    floorGap: number;
    /** Space above the T foot, under the lip of the slot. */
    lipGap: number;
    /** Total side play of the T foot, which must never do the guiding. */
    footPlay: number;
    endMargin: number;
    minimumPitch: number;
    endChamfer: number;
    edgeChamfer: number;
    spring: {
      thickness: number;
      /** Half the length of the slit behind each spring. */
      halfLength: number;
      slit: number;
      reliefRadius: number;
      bossHalf: number;
      bossGap: number;
      /** How close the boss comes to the screw's axis. */
      bossReach: number;
      rampDegrees: number;
      /** Depth of the widest part of the screw head when it first touches, and at the stop. */
      contactDepth: number;
      stopDepth: number;
    };
    screw: { shaft: number; hole: number; headDegrees: number; headRoom: number; headRecess: number };
    screwThreadPitch: number;
    boltHardwareId: number;
    boltHeadRecess: number;
    layerHeight: number;
    couponEnd: number;
    saw: { slotSpacing: number; arborFlangeToRightSlot: number };
    bedSize: number;
    bedMargin: number;
  };
};

type Geometry = SawStopMiterRunnerModelDefinition["geometry"];

const PLAN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
const rectangle = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function getSawStopMiterRunnerSpec(params: ModelParams, model: SawStopMiterRunnerModelDefinition) {
  const g = model.geometry;
  const { spring, screw } = g;
  const length = getParam(params, "length");
  const slotWidth = getParam(params, "slotWidth");
  const clearance = getParam(params, "runningClearance");
  const undercut = getParam(params, "undercutHeight");
  const foot = getParam(params, "tFoot") >= 0.5;
  const bolts = getParam(params, "fastener") >= 0.5;
  const headRadius = getParam(params, "screwHead") / 2;
  const width = slotWidth - clearance;
  const height = getParam(params, "slotDepth") - g.floorGap;
  const bays = Math.max(1, Math.floor((length - 2 * g.endMargin) / g.minimumPitch));
  const pitch = (length - 2 * g.endMargin) / bays;
  const first = -length / 2 + g.endMargin;
  const reach = (spring.stopDepth - spring.contactDepth) * tan(spring.rampDegrees);
  const arm = spring.halfLength - spring.bossHalf;
  const bolt = getHardware(g.boltHardwareId);
  if (bolt.kind !== "bolt-head") throw new Error("The runner needs a hex bolt");
  const boltDepth = bolt.height + g.boltHeadRecess;
  // Plastic left between the fastener's seat and the sled.
  const screwSeat = height - screw.headRecess - (headRadius - screw.shaft / 2) / tan(screw.headDegrees / 2);
  return {
    length,
    slotWidth,
    clearance,
    undercut,
    foot,
    bolts,
    headRadius,
    width,
    height,
    bays,
    pitch,
    mounts: Array.from({ length: bays + 1 }, (_, i) => first + i * pitch),
    adjusters: Array.from({ length: bays }, (_, i) => first + (i + 0.5) * pitch),
    footWidth: foot ? getParam(params, "tSlotWidth") - g.footPlay : width,
    footHeight: foot ? undercut - g.floorGap - g.lipGap : 0,
    /** Farthest a spring moves out, at the screw head's stop. */
    reach,
    /** Widest slot the springs can still press against. */
    widestSlot: width + reach,
    reachPerTurn: g.screwThreadPitch * tan(spring.rampDegrees),
    /** Bending strain when a spring just fills the slot, and at the stop. */
    workingStrain: (3 * spring.thickness * clearance) / arm ** 2,
    strain: (3 * spring.thickness * reach) / arm ** 2,
    bolt,
    boltDepth,
    seat: bolts ? height - boltDepth : screwSeat,
  };
}

type Spec = ReturnType<typeof getSawStopMiterRunnerSpec>;
type Layout = { length: number; mounts: number[]; adjusters: number[] };

// ------------------------------------------------------------------- Solids

/** A bar with chamfered corners. Every side moves in by `inset` at height `w`. */
function bar(scope: CsgScope, length: number, width: number, chamfer: number, sections: Array<[w: number, inset: number]>): Manifold {
  return hullInFrame(scope, PLAN, sections.map(([w, inset]) => {
    const [x, y] = [length / 2 - inset, width / 2 - inset];
    const corner = chamfer - inset * (2 - Math.SQRT2);
    return {
      w,
      outline: [[x - corner, -y], [x, -y + corner], [x, y - corner], [x - corner, y], [-x + corner, y], [-x, y - corner], [-x, -y + corner], [-x + corner, -y]] as Vec2[],
    };
  }));
}

function cone(scope: CsgScope, x: number, z0: number, r0: number, z1: number, r1: number): Manifold {
  const { Manifold } = getCsg();
  return scope.track(scope.track(Manifold.cylinder(z1 - z0, r0, r1, 96)).translate(x, 0, z0));
}

/** Cutters for one screw or bolt that holds the runner to the sled. */
function mountCutters(scope: CsgScope, spec: Spec, g: Geometry, x: number): Manifold[] {
  const at: Frame = { ...PLAN, origin: [x, 0, 0] };
  const { height } = spec;
  if (spec.bolts) {
    const flats = spec.bolt.acrossFlats + STARTING_GAP["bolt-head"];
    const [r, top, layer] = [spec.bolt.shaft / 2, spec.boltDepth, g.layerHeight];
    return [
      extrudeInFrame(scope, at, circle(spec.bolt.shaft), -1, height + 1),
      extrudeInFrame(scope, at, hexagon(flats), -1, top),
      // Two stepped layers carry the pocket's roof around the hole without supports.
      extrudeInFrame(scope, at, rectangle(-flats / 2, -r, flats / 2, r), top - 0.01, top + layer),
      extrudeInFrame(scope, at, rectangle(-r, -r, r, r), top, top + 2 * layer),
    ];
  }
  const { hole, headDegrees, headRoom, headRecess } = g.screw;
  const wide = spec.headRadius + headRoom;
  const slope = tan(headDegrees / 2);
  // The widest part of the head stops at the recess depth; the pocket is a little wider.
  const start = headRecess - headRoom / slope;
  return [
    cone(scope, x, -1, hole / 2, height + 1, hole / 2),
    cone(scope, x, -1, wide, start, wide),
    cone(scope, x, start, wide, start + (wide - hole / 2) / slope, hole / 2),
  ];
}

/** Everything to cut for one spring, and the boss to put back on it. */
function adjuster(scope: CsgScope, spec: Spec, g: Geometry, x: number) {
  const { spring, screw } = g;
  const { headRadius, height } = spec;
  const inner = spec.width / 2 - spring.thickness;
  const end = spring.halfLength;
  const cut = (outline: Vec2[], z0 = -1, z1 = height + 1) => extrudeInFrame(scope, { ...PLAN, origin: [x, 0, 0] }, outline, z0, z1);
  const moved = (outline: Vec2[], dx: number, dy: number) => outline.map(([a, b]): Vec2 => [a + dx, b + dy]);
  const slope = tan(screw.headDegrees / 2);
  const wide = headRadius + spring.slit / 2;
  const seat = spring.stopDepth - spring.slit / 2 / slope;
  const pocket = spring.bossHalf + spring.bossGap;
  const cutters = [
    cut(rectangle(-end, inner - spring.slit, end, inner)),
    // Round ends spread the bending where each spring joins the bar.
    ...[-end, end].map((dx) => cut(moved(circle(2 * spring.reliefRadius), dx, inner - spring.reliefRadius))),
    cut(rectangle(-pocket, screw.hole / 2 - 0.8, pocket, inner)),
    cone(scope, x, -1, screw.hole / 2, height + 1, screw.hole / 2),
    cone(scope, x, -1, wide, seat, wide),
    cone(scope, x, seat, wide, seat + (wide - screw.hole / 2) / slope, screw.hole / 2),
  ];
  if (spec.foot) {
    // The T foot stops short of the spring, so that the spring bends freely.
    const clear = end + spring.reliefRadius + 1;
    cutters.push(cut(rectangle(-clear, spec.width / 2, clear, spec.footWidth / 2 + 1), -1, spec.footHeight + 0.001));
  }
  // The ramp: the head's rim touches at contactDepth, then pushes the boss away.
  // It is flat, so the round head meets it at one point however far it has moved.
  const rampAt = (z: number) => headRadius + (spring.contactDepth - z) * tan(spring.rampDegrees);
  const block = cut(rectangle(-spring.bossHalf, spring.bossReach, spring.bossHalf, inner + 0.5), 0, height - g.edgeChamfer);
  const side: Frame = { origin: [x, 0, 0], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] };
  const ramp: Vec2[] = [[0, -1], [rampAt(-1), -1], [rampAt(height), height], [0, height]];
  const boss = subtractAll(scope, block, [extrudeInFrame(scope, side, ramp, -spring.bossHalf - 1, spring.bossHalf + 1)]);
  return { cutters, boss };
}

/** The runner in print position. */
export function buildRunner(scope: CsgScope, spec: Spec, g: Geometry, layout: Layout = spec): Manifold {
  const e = g.edgeChamfer;
  const { length } = layout;
  const solids = [bar(scope, length, spec.width, g.endChamfer, [[0, e], [e, 0], [spec.height - e, 0], [spec.height, e]])];
  if (spec.foot) solids.push(bar(scope, length, spec.footWidth, g.endChamfer, [[0, e], [e, 0], [spec.footHeight, 0]]));
  const springs = layout.adjusters.map((x) => adjuster(scope, spec, g, x));
  const body = subtractAll(scope, unionAll(scope, solids), [
    ...layout.mounts.flatMap((x) => mountCutters(scope, spec, g, x)),
    ...springs.flatMap(({ cutters }) => cutters),
  ]);
  return unionAll(scope, [body, ...springs.map(({ boss }) => boss)]);
}

/** One spring on a short bar, to try in the slot before printing the runners. */
export function getCouponLayout(g: Geometry): Layout {
  return { length: 2 * (g.spring.halfLength + g.couponEnd), mounts: [], adjusters: [0] };
}

// --------------------------------------------------------------- Geometries

function runnerGeometry(params: ModelParams, model: SawStopMiterRunnerModelDefinition, layout?: Layout) {
  const spec = getSawStopMiterRunnerSpec(params, model);
  return withCsg((_csg, scope) => manifoldToGeometry(buildRunner(scope, spec, model.geometry, layout)));
}

export function createSawStopMiterRunnerPrintGeometry(params: ModelParams, model: SawStopMiterRunnerModelDefinition) {
  return runnerGeometry(params, model);
}

/** Turned over for the viewer: screw heads and springs in sight. */
export function createSawStopMiterRunnerGeometry(params: ModelParams, model: SawStopMiterRunnerModelDefinition) {
  const { height } = getSawStopMiterRunnerSpec(params, model);
  return runnerGeometry(params, model).rotateX(Math.PI).translate(0, 0, height);
}

export function createSawStopMiterRunnerPartGeometries(params: ModelParams, model: SawStopMiterRunnerModelDefinition) {
  return [
    { key: "runner", label: "Runner", quantity: 2, geometry: runnerGeometry(params, model) },
    { key: "fit-coupon", label: "Fit coupon", quantity: 1, geometry: runnerGeometry(params, model, getCouponLayout(model.geometry)) },
  ];
}

/** Labelled test pieces that each vary one size, to find the unknowns of a slot. */
export const TEST_PIECES = {
  /** Bar widths, without the T foot, so only the top of the slot decides. */
  widths: [18.6, 18.7, 18.8, 18.9, 19],
  /** T foot heights, on a loose bar, so only the wide part of the slot decides. */
  footHeights: [2.2, 2.6, 3, 3.4, 3.8],
  looseWidth: 18.6,
  /** Spring thicknesses on either side of the runner's own. */
  springs: [2, 2.8],
  gaugeLength: 22,
};

export function createSawStopMiterRunnerTestGeometries(params: ModelParams, model: SawStopMiterRunnerModelDefinition) {
  const t = TEST_PIECES;
  const slotWidth = getParam(params, "slotWidth");
  const gauge: Layout = { length: t.gaugeLength, mounts: [], adjusters: [] };
  const coupon = getCouponLayout(model.geometry);
  const piece = (key: string, label: string, changes: ModelParams, layout: Layout, g: Geometry = model.geometry, x = 0, y = 0) => {
    const spec = getSawStopMiterRunnerSpec({ ...params, ...changes }, { ...model, geometry: g });
    const geometry = withCsg((_csg, scope) =>
      manifoldToGeometry(subtractAll(scope, buildRunner(scope, spec, g, layout), engrave(scope, label, x, y, spec.height))));
    return { key, geometry };
  };
  const { floorGap, lipGap } = model.geometry;
  return [
    ...t.widths.map((width) =>
      piece(`width-${width.toFixed(1)}`, width.toFixed(1), { tFoot: 0, runningClearance: slotWidth - width }, gauge)),
    ...t.footHeights.map((height) =>
      piece(`foot-${height.toFixed(1)}`, `T${height.toFixed(1)}`, { tFoot: 1, runningClearance: slotWidth - t.looseWidth, undercutHeight: height + floorGap + lipGap }, gauge)),
    ...t.springs.map((thickness) =>
      piece(`spring-${thickness.toFixed(1)}`, thickness.toFixed(1), { tFoot: 0 }, coupon,
        { ...model.geometry, spring: { ...model.geometry.spring, thickness } }, -coupon.length / 4 - 2, -4)),
  ];
}

/** The screws, in the viewer's turned-over position. */
export function createSawStopMiterRunnerPreviewParts(params: ModelParams, model: SawStopMiterRunnerModelDefinition): ScenePart[] {
  const spec = getSawStopMiterRunnerSpec(params, model);
  const { screw, spring, boltHeadRecess } = model.geometry;
  const headHeight = (spec.headRadius - screw.shaft / 2) / tan(screw.headDegrees / 2);
  const below = 14;
  const upright = (top: number, r0: number, r1: number, height: number, x: number, sides = 32) =>
    new THREE.CylinderGeometry(r0, r1, height, sides).rotateX(Math.PI / 2).translate(x, 0, top - height / 2);
  const flatHead = (name: string, x: number, depth: number, i: number): ScenePart[] => {
    const top = spec.height - depth;
    return [
      { key: `${name}-head-${i + 1}`, material: "metal", geometry: upright(top, spec.headRadius, screw.shaft / 2, headHeight, x) },
      { key: `${name}-${i + 1}`, material: "metal", geometry: upright(top - headHeight, screw.shaft / 2, screw.shaft / 2, top - headHeight + below, x) },
    ];
  };
  const mounts = spec.mounts.flatMap((x, i): ScenePart[] => {
    if (!spec.bolts) return flatHead("mount", x, screw.headRecess, i);
    const top = spec.height - boltHeadRecess;
    return [
      { key: `mount-head-${i + 1}`, material: "metal", geometry: upright(top, spec.bolt.acrossFlats / Math.sqrt(3), spec.bolt.acrossFlats / Math.sqrt(3), spec.bolt.height, x, 6) },
      { key: `mount-${i + 1}`, material: "metal", geometry: upright(top - spec.bolt.height, 3.175, 3.175, top - spec.bolt.height + below + 8, x) },
    ];
  });
  return [...mounts, ...spec.adjusters.flatMap((x, i) => flatHead("adjuster", x, spring.contactDepth, i))];
}

export function getSawStopMiterRunnerDimensions(params: ModelParams, model: SawStopMiterRunnerModelDefinition): ModelDimensions {
  const spec = getSawStopMiterRunnerSpec(params, model);
  return { length: spec.length, width: spec.footWidth, height: spec.height };
}

export function updateSawStopMiterRunnerGuide(mesh: THREE.Mesh, params: ModelParams, model: SawStopMiterRunnerModelDefinition) {
  const { length, width, height } = getSawStopMiterRunnerDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, 0, height / 2);
}

// ------------------------------------------------------------ Limits, audit

export function getSawStopMiterRunnerLimits(model: SawStopMiterRunnerModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  // A T-slot is wider at the bottom than at the top.
  if (key === "tSlotWidth") limits.min = Math.max(limits.min, getParam(params, "slotWidth") + 3);
  return limits;
}

export function getSawStopMiterRunnerStatus(params: ModelParams, unit: LengthUnit, model: SawStopMiterRunnerModelDefinition) {
  const spec = getSawStopMiterRunnerSpec(params, model);
  return [
    `${spec.width.toFixed(2)} mm wide · springs reach ${spec.widestSlot.toFixed(2)} mm`,
    `${formatLength(spec.length, unit)} long`,
    `${spec.mounts.length} mounting ${spec.bolts ? "bolts" : "screws"} · ${spec.adjusters.length} ${spec.adjusters.length === 1 ? "adjuster" : "adjusters"}`,
  ];
}

export function getSawStopMiterRunnerAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: SawStopMiterRunnerModelDefinition,
): AuditItem {
  const spec = getSawStopMiterRunnerSpec(params, model);
  const g = model.geometry;
  const item = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "slotFit":
      return item(`${spec.width.toFixed(2)} mm bar in a ${spec.slotWidth.toFixed(2)} mm slot · ${g.floorGap} mm off the floor`);
    case "adjustRange": {
      const spare = spec.reach - spec.clearance;
      return item(`0 to ${spec.reach.toFixed(2)} mm · about ${(spec.reachPerTurn / 8).toFixed(2)} mm per 1/8 turn`, spare >= 0.1);
    }
    case "springStrain":
      return item(`${(spec.workingStrain * 100).toFixed(1)}% in the slot · ${(spec.strain * 100).toFixed(1)}% at the stop`, spec.strain <= 0.015);
    case "tFoot":
      if (!spec.foot) return item("Off · the sled can lift out of the slot");
      return item(`${spec.footWidth.toFixed(1)} × ${spec.footHeight.toFixed(1)} mm · ${((spec.footWidth - spec.slotWidth) / 2).toFixed(1)} mm under each lip`, spec.footHeight >= 1.2);
    case "fastenerSeat":
      return item(`${spec.seat.toFixed(1)} mm of plastic under each ${spec.bolts ? "1/4-20 bolt" : "#8 screw"} head`, spec.seat >= 3);
    case "bedFit": {
      const usable = g.bedSize - 2 * g.bedMargin;
      if (spec.length <= usable) return item(`Fits the ${g.bedSize} mm bed`);
      const diagonal = (spec.length + spec.footWidth) / Math.SQRT2;
      return item(diagonal <= usable ? `Fits the ${g.bedSize} mm bed turned 45°` : `Too long for the ${g.bedSize} mm bed`, diagonal <= usable);
    }
    case "printOrientation":
      return item(`Sled side up, ${spec.foot ? "T foot" : "screw heads"} on the bed · no supports`);
    default:
      return item("Unsupported audit check", false);
  }
}
