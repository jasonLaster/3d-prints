import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { dovetailGroove, dovetailTongue, getDovetailRoot, type DovetailSize } from "../parts/dovetail";
import {
  boltSlot,
  getNutSlotSize,
  getTSlotSize,
  gusset,
  nutSlot,
  tSlot,
  type HexHardware,
} from "../parts/features";
import { getHardware } from "../parts/hardware";
import { circle } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { ScenePart } from "./definition";
import { createHardwareStandIn, getGapMark } from "./hardwareFitGauge";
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

// A small test print of each joint in the parts kit. Everything is built in its
// print orientation: centered on X and Y, resting on Z = 0.

/** Written to links and saved versions. Never reuse or change one. */
export const JOINT = { dovetail: 1, tSlot: 2, boltSlot: 3, nutSlot: 4, gusset: 5 } as const;

export type JointSamplerModelDefinition = ModelConfig & {
  viewer: "joint-sampler-v1";
  geometry: {
    /** Plastic beside and under each joint. */
    wall: number;
    plateThickness: number;
    /** Plastic around a bolt slot. */
    slotMargin: number;
    keyHandle: number;
    pieceGap: number;
    rootGap: number;
    leadIn: number;
    /** Space between the tongue's tip and the end of a stopped groove. */
    stopGap: number;
    gussetFillet: number;
    bedSize: number;
    bedMargin: number;
  };
};

const PLAN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };

function box(scope: CsgScope, [x0, x1]: Vec2, [y0, y1]: Vec2, [z0, z1]: Vec2) {
  return extrudeInFrame(scope, PLAN, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1);
}

export function getSamplerJoint(params: ModelParams) {
  return Math.round(getParam(params, "joint"));
}

function getHex(params: ModelParams, key: "tSlotBolt" | "nut"): HexHardware {
  const item = getHardware(getParam(params, key));
  if (item.kind !== "nut" && item.kind !== "bolt-head") throw new Error(`${item.label} is not a nut or bolt`);
  return item;
}

export function getJointSamplerSpec(params: ModelParams, { geometry: g }: JointSamplerModelDefinition) {
  const length = getParam(params, "length");
  const stopped = getParam(params, "stopped") >= 0.5;
  const blockLength = length + (stopped ? g.wall : 0);
  const end: "open" | "stopped" = stopped ? "stopped" : "open";
  const gap = getParam(params, "hardwareClearance");

  const dovetail: DovetailSize = {
    mouth: getParam(params, "mouth"),
    depth: getParam(params, "dovetailDepth"),
    flankDegrees: getParam(params, "flankAngle"),
    rootGap: g.rootGap,
    leadIn: g.leadIn,
  };
  const root = getDovetailRoot(dovetail);
  const blockWidth = root + 2 * g.wall;
  const keyWidth = root + g.wall;

  const bolt = getHex(params, "tSlotBolt");
  const slotSize = getTSlotSize(bolt, { lip: getParam(params, "tSlotLip"), gap });

  const nut = getHex(params, "nut");
  const nutSize = getNutSlotSize(nut, gap);
  const nutAxis = nutSize.belowAxis + g.wall;

  const travel = getParam(params, "slotTravel");
  const run = getParam(params, "gussetRun");
  const rise = getParam(params, "gussetRise");
  const rib = getParam(params, "gussetThickness");

  const joint = getSamplerJoint(params);
  const sizes: Record<number, ModelDimensions> = {
    [JOINT.dovetail]: {
      length: g.keyHandle + length,
      width: blockWidth + g.pieceGap + keyWidth,
      height: dovetail.depth + g.wall,
    },
    [JOINT.tSlot]: {
      length: slotSize.width + 2 * g.wall,
      width: slotSize.lip + slotSize.height + g.wall,
      height: blockLength,
    },
    [JOINT.boltSlot]: {
      length: travel + nut.shaft + 2 * g.slotMargin,
      width: nut.shaft + 2 * g.slotMargin,
      height: g.plateThickness,
    },
    [JOINT.nutSlot]: {
      length: nutSize.width + 2 * g.wall,
      width: nutSize.thickness + 2 * g.wall,
      height: nutAxis * 2,
    },
    [JOINT.gusset]: {
      length: run + 2 * g.wall,
      width: rib + 2 * (g.gussetFillet + g.wall),
      height: rise + 2 * g.wall,
    },
  };
  return {
    joint,
    size: sizes[joint],
    length,
    stopped,
    end,
    blockLength,
    dovetail,
    blockWidth,
    keyWidth,
    tongueLength: stopped ? length - g.stopGap : length,
    clearance: getParam(params, "dovetailClearance"),
    bolt,
    slotSize,
    nut,
    nutSize,
    nutAxis,
    gap,
    travel,
    run,
    rise,
    rib,
  };
}

type Spec = ReturnType<typeof getJointSamplerSpec>;

/** The pieces of the chosen joint, as they lie on the plate. */
export function buildJointPieces(scope: CsgScope, spec: Spec, { geometry: g }: JointSamplerModelDefinition): Manifold[] {
  const [x, y, z] = [spec.size.length / 2, spec.size.width / 2, spec.size.height];
  switch (spec.joint) {
    case JOINT.dovetail: {
      // The block has its groove up, so the flanks need no supports. The key
      // lies on its back beside it.
      const top = spec.dovetail.depth + g.wall;
      const blockY = y - spec.blockWidth / 2;
      const keyY = -y + spec.keyWidth / 2;
      const across = (center: number, width: number): Vec2 => [center - width / 2, center + width / 2];
      const block = subtractAll(
        scope,
        box(scope, [-x, -x + spec.blockLength], across(blockY, spec.blockWidth), [0, top]),
        dovetailGroove(scope, { ...PLAN, origin: [-x, blockY, top] }, spec.dovetail, spec),
      );
      const key = subtractAll(
        scope,
        unionAll(scope, [
          box(scope, [-x, -x + g.keyHandle + spec.tongueLength], across(keyY, spec.keyWidth), [0, g.wall]),
          dovetailTongue(
            scope,
            { origin: [-x + g.keyHandle, keyY, g.wall], u: [1, 0, 0], v: [0, -1, 0], w: [0, 0, -1] },
            spec.dovetail,
            { length: spec.tongueLength, clearance: spec.clearance },
          ),
        ]),
        engrave(scope, getGapMark(spec.clearance), -x + g.keyHandle / 2, keyY, g.wall),
      );
      return [block, key];
    }
    case JOINT.tSlot:
      // Standing on end, with the bolt entering from the top.
      return [
        subtractAll(
          scope,
          box(scope, [-x, x], [-y, y], [0, z]),
          tSlot(scope, { origin: [0, -y, z], u: [0, 0, -1], v: [1, 0, 0], w: [0, -1, 0] }, spec.slotSize, spec),
        ),
      ];
    case JOINT.boltSlot:
      return [
        subtractAll(scope, box(scope, [-x, x], [-y, y], [0, z]), [
          boltSlot(scope, { ...PLAN, origin: [0, 0, z] }, { width: spec.nut.shaft, travel: spec.travel, through: z + 1 }),
        ]),
      ];
    case JOINT.nutSlot: {
      const hole: Frame = { origin: [0, -y, spec.nutAxis], u: [1, 0, 0], v: [0, 0, 1], w: [0, -1, 0] };
      return [
        subtractAll(scope, box(scope, [-x, x], [-y, y], [0, z]), [
          extrudeInFrame(scope, hole, circle(spec.nut.shaft, true), -2 * y - 1, 1),
          nutSlot(scope, hole, spec.nutSize, { setback: g.wall, opening: z - spec.nutAxis }),
        ]),
      ];
    }
    default:
      return [
        unionAll(scope, [
          box(scope, [-x, x], [-y, y], [0, g.wall]),
          box(scope, [-x, -x + g.wall], [-y, y], [0, z]),
          ...gusset(
            scope,
            { origin: [-x + g.wall, 0, g.wall], u: [1, 0, 0], v: [0, 0, 1], w: [0, -1, 0] },
            { run: spec.run, rise: spec.rise, thickness: spec.rib, toe: 2, topFlat: 2, fillet: g.gussetFillet },
          ),
        ]),
      ];
  }
}

export function createJointSamplerGeometry(params: ModelParams, model: JointSamplerModelDefinition) {
  return withCsg((_csg, scope) =>
    manifoldToGeometry(unionAll(scope, buildJointPieces(scope, getJointSamplerSpec(params, model), model))),
  );
}

/** The bolt head or nut, hovering over the slot it drops into. */
export function createJointSamplerPreviewParts(params: ModelParams, model: JointSamplerModelDefinition): ScenePart[] {
  const spec = getJointSamplerSpec(params, model);
  const { wall } = model.geometry;
  const show = (item: HexHardware, frontY: number): ScenePart[] => [
    {
      key: "hardware",
      // Turned to lie across the slot, with a flat on each side.
      geometry: createHardwareStandIn(item).rotateX(Math.PI / 2),
      material: "metal",
      position: [0, frontY + item.height, spec.size.height + item.acrossFlats * 0.8],
    },
  ];
  if (spec.joint === JOINT.tSlot) return show(spec.bolt, -spec.size.width / 2 + spec.slotSize.lip);
  if (spec.joint === JOINT.nutSlot) return show(spec.nut, -spec.size.width / 2 + wall);
  return [];
}

export function getJointSamplerDimensions(params: ModelParams, model: JointSamplerModelDefinition): ModelDimensions {
  return getJointSamplerSpec(params, model).size;
}

export function updateJointSamplerGuide(mesh: THREE.Mesh, params: ModelParams, model: JointSamplerModelDefinition) {
  const { length, width, height } = getJointSamplerDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.z = height / 2;
}

export function getJointSamplerParameterLimits(
  model: JointSamplerModelDefinition,
  _params: ModelParams,
  key: string,
): NumberLimits {
  return { ...getParameter(model, key).limits };
}

const mm = (value: number) => `${value.toFixed(2)} mm`;

export function getJointSamplerStatusItems(params: ModelParams, unit: LengthUnit, model: JointSamplerModelDefinition) {
  const spec = getJointSamplerSpec(params, model);
  const size = (value: number) => formatLength(value, unit);
  const ending = spec.stopped ? "stopped" : "open both ends";
  const items: Record<number, string[]> = {
    [JOINT.dovetail]: ["Sliding dovetail", `${mm(spec.clearance)} per flank`, `${size(spec.length)} long · ${ending}`],
    [JOINT.tSlot]: ["T-slot", spec.bolt.label, `${size(spec.length)} long · ${ending}`],
    [JOINT.boltSlot]: ["Bolt slot", `${mm(spec.nut.shaft)} wide`, `${size(spec.travel)} travel`],
    [JOINT.nutSlot]: ["Side nut slot", spec.nut.label],
    [JOINT.gusset]: ["Gusset", `${size(spec.run)} out · ${size(spec.rise)} up`, `${size(spec.rib)} thick`],
  };
  return items[spec.joint];
}

export function getJointSamplerAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: JointSamplerModelDefinition,
): AuditItem {
  const spec = getJointSamplerSpec(params, model);
  const { geometry: g } = model;
  const row = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  const pick = (values: Record<number, string>) => values[spec.joint];
  switch (check.key) {
    case "samplerOpening":
      return row(
        pick({
          [JOINT.dovetail]: `${mm(spec.dovetail.mouth)} mouth, ${mm(getDovetailRoot(spec.dovetail))} at the bottom, ${mm(spec.dovetail.depth)} deep`,
          [JOINT.tSlot]: `${mm(spec.slotSize.neck)} opening over a ${mm(spec.slotSize.width)} × ${mm(spec.slotSize.height)} channel`,
          [JOINT.boltSlot]: `${mm(spec.nut.shaft)} wide for the bolt`,
          [JOINT.nutSlot]: `${mm(spec.nutSize.width)} × ${mm(spec.nutSize.thickness)} slot, ${mm(spec.nut.shaft)} bolt hole`,
          [JOINT.gusset]: "No opening",
        }),
      );
    case "samplerGap":
      return row(
        pick({
          [JOINT.dovetail]: `${mm(spec.clearance)} on each flank, ${mm(g.rootGap)} under the tongue`,
          [JOINT.tSlot]: `${mm(spec.gap)} across the flats, not test printed`,
          [JOINT.boltSlot]: "Normal-fit clearance hole for the bolt",
          [JOINT.nutSlot]: `${mm(spec.gap)} across the flats, not test printed`,
          [JOINT.gusset]: "One solid piece",
        }),
      );
    case "samplerWalls":
      return row(
        spec.joint === JOINT.boltSlot
          ? `${mm(g.slotMargin)} around the slot`
          : `${mm(g.wall)} walls${spec.joint === JOINT.tSlot ? `, ${mm(spec.slotSize.lip)} lips` : ""}`,
      );
    case "samplerBed": {
      const { length, width, height } = spec.size;
      const room = g.bedSize - 2 * g.bedMargin;
      return row(
        `${formatLength(length, unit)} × ${formatLength(width, unit)} × ${formatLength(height, unit)}`,
        Math.max(length, width, height) <= room,
      );
    }
    case "printOrientation":
      return row(
        pick({
          [JOINT.dovetail]: "Groove up and tongue up, no supports",
          [JOINT.tSlot]: "Standing on end, no supports",
          [JOINT.boltSlot]: "Flat on the plate, no supports",
          [JOINT.nutSlot]: "Nut slot up, no supports",
          [JOINT.gusset]: "Floor on the plate, no supports",
        }),
      );
    default:
      return row("Unsupported audit check", false);
  }
}
