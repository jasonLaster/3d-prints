import { getAngledDrillGuideSpec, type AngledDrillGuideModelDefinition } from "../models/angledDrillGuide";
import { getMetricNutKnobSpec } from "../models/metricNutKnob";
import { getMiterRunnerWedgeSpec } from "../models/miterRunnerWedge";
import { getMiterSledBracketSpec } from "../models/miterSledBracket";
import { getRouterSledRiserLegSpec, type RouterSledRiserLegModelDefinition } from "../models/routerSledRiserLeg";
import { getSandpaperBoxSpec, type SandpaperBoxModelDefinition } from "../models/sandpaperBox";
import { getParam } from "../models/shared";
import type {
  MiterRunnerWedgeModelDefinition,
  MiterSledBracketModelDefinition,
  ModelConfig,
  ModelParams,
  SimpleBoxModelDefinition,
} from "../models/types";
import type { ClearanceMeaning, JointType } from "./library";

// What every raw clearance number in the catalog does to the geometry. Each
// entry was read from the model's geometry code, not from the parameter name,
// and fit-library.spec.ts measures the built geometry to keep it true.

type NamedFitMapping = {
  joint: JointType;
  /** model parameter = joint clearance × factor (0.5 when the joint is a total and the parameter is per side). */
  factor: number;
  engagedLengthMm: (params: ModelParams, model: ModelConfig) => number;
  /** Reason named fits do not apply at these settings, or null when they do. */
  unavailable?: (params: ModelParams, model: ModelConfig) => string | null;
  caveat?: string;
};

export type ClearanceMapping = {
  meaning: ClearanceMeaning;
  detail: string;
} & ({ fit: NamedFitMapping; noFit?: undefined } | { fit?: undefined; noFit: string });

function narrow<C extends ModelConfig>(model: ModelConfig, viewer: C["viewer"]) {
  if (model.viewer !== viewer) throw new Error(`Expected ${viewer}, got ${model.viewer}`);
  return model as C;
}

/**
 * The box is a stretched source mesh, so its wall grows with length and width,
 * while the lid and stacking foot assume the original wall. Returns the real
 * gap per side in each direction for a given clearance.
 */
export function getSimpleBoxActualGaps(clearance: number, params: ModelParams, model: SimpleBoxModelDefinition) {
  const { stackingLipWallInset: wall, originalLength, originalWidth } = model.geometry;
  return {
    length: clearance + wall * (1 - getParam(params, "length") / originalLength),
    width: clearance + wall * (1 - getParam(params, "width") / originalWidth),
  };
}

function boxFit(key: "lidClearance" | "lipClearance", engaged: NamedFitMapping["engagedLengthMm"]): NamedFitMapping {
  return {
    joint: "flat-tongue",
    factor: 0.5,
    engagedLengthMm: engaged,
    caveat: "The coupon tongue is 20 mm wide. A long box can also warp or shrink.",
    unavailable: (params, model) => {
      if (key === "lipClearance" && getParam(params, "gridfinityCompatible") >= 0.5) {
        return "Not used while Gridfinity is on; that foot has fixed dimensions.";
      }
      const clearance = getParam(params, key);
      const gaps = getSimpleBoxActualGaps(clearance, params, narrow<SimpleBoxModelDefinition>(model, "simple-box-v1"));
      if (Math.max(Math.abs(gaps.length - clearance), Math.abs(gaps.width - clearance)) > 0.02) {
        const show = (gap: number) => (gap < 0 ? `${(-gap).toFixed(2)} mm overlap` : `${gap.toFixed(2)} mm gap`);
        return `Box walls stretch with its size, so the real fit per side here is ${show(gaps.length)} (length) and ${show(gaps.width)} (width). Named fits only work at the original size.`;
      }
      return null;
    },
  };
}

const knob: Record<string, ClearanceMapping> = {
  boltClearance: {
    meaning: "diametral",
    detail: "added to the bolt diameter",
    fit: {
      joint: "shaft-hole",
      factor: 1,
      engagedLengthMm: (params) => {
        const spec = getMetricNutKnobSpec(params);
        return spec.overallHeight - spec.nutPocketDepth;
      },
    },
  },
  nutClearance: {
    meaning: "total",
    detail: "added to the nut's across-flats size",
    fit: {
      joint: "nut-pocket",
      factor: 1,
      engagedLengthMm: (params) => getParam(params, "nutPocketDepth"),
      caveat: "This pocket prints face down; the coupon pocket prints face up.",
    },
  },
};

const dividerSlot: Record<string, ClearanceMapping> = {
  slotClearance: {
    meaning: "total",
    detail: "slot width minus the divider's thickness",
    fit: {
      joint: "flat-tongue",
      factor: 1,
      // Each ear is held by the short fins at the rim and at the floor.
      engagedLengthMm: (params, model) => {
        const box = model as SandpaperBoxModelDefinition;
        const { rimFinHeight, floorFinDegrees } = box.geometry.shape;
        const lower = (getSandpaperBoxSpec(params, box).slotRadius * (floorFinDegrees - box.geometry.smoothFloorDegrees) * Math.PI) / 180;
        return rimFinHeight + lower;
      },
      caveat: "Dividers move often, so prefer a loose fit. A long box can also warp a little.",
    },
  },
};

export const MODEL_CLEARANCES: Record<string, Record<string, ClearanceMapping>> = {
  "miter-sled-bracket": {
    fitClearance: {
      meaning: "per flank",
      detail: "gap square to each 45° flank",
      fit: {
        joint: "sliding-dovetail",
        factor: 1,
        engagedLengthMm: (params, model) => getMiterSledBracketSpec(params, narrow<MiterSledBracketModelDefinition>(model, "miter-sled-bracket-v1")).tongueEnd,
      },
    },
  },
  "simple-box": {
    lidClearance: {
      meaning: "per side",
      detail: "gap on every side of the lid skirt",
      fit: boxFit(
        "lidClearance",
        (params, model) => getParam(params, "lidSkirtHeight") - narrow<SimpleBoxModelDefinition>(model, "simple-box-v1").geometry.stackingLipFloorOverlap,
      ),
    },
    lipClearance: {
      meaning: "per side",
      detail: "gap on every side of the stacking foot",
      fit: boxFit("lipClearance", (params, model) => {
        const { stackingLipFloorOverlap, stackingLipChamferHeight } = narrow<SimpleBoxModelDefinition>(model, "simple-box-v1").geometry;
        return getParam(params, "lipHeight") - stackingLipFloorOverlap - stackingLipChamferHeight;
      }),
    },
  },
  "sandpaper-box": dividerSlot,
  "sandpaper-box-mesh": dividerSlot,
  "sandpaper-box-upright": {
    slotClearance: {
      meaning: "total",
      detail: "slot width where the tips of the divider's ears sit, minus the divider's thickness",
      noFit: "The slot is a V with sloping sides, not a flat tongue. Use the quick test print.",
    },
  },
  "push-stick-set": {
    footClearance: {
      meaning: "per side",
      detail: "gap square to each side of the foot's dovetail tabs",
      noFit: "A TPU foot in a PLA socket. Use the push stick's own fit coupon.",
    },
    slotClearance: {
      meaning: "per side",
      detail: "gap on each side of a stick in its rack slot",
      noFit: "Loose storage slots, not a joint.",
    },
  },
  "fence-miter-jig": {
    fenceClearance: {
      meaning: "total",
      detail: "channel width minus the fence's widest reading",
      noFit: "Fences vary along their length. Use the jig's own fit gauge.",
    },
  },
  "router-sled-riser-leg": {
    keyClearance: {
      meaning: "total",
      detail: "socket size minus the key, in both directions",
      fit: {
        joint: "flat-tongue",
        factor: 1,
        engagedLengthMm: (params, model) =>
          getRouterSledRiserLegSpec(params, narrow<RouterSledRiserLegModelDefinition>(model, "router-sled-riser-leg-v1")).keyLength,
        caveat: "The key is boxed in on all four sides, and the leg's socket prints on its side. Try one shoe and one spacer first.",
      },
    },
  },
  "sawstop-miter-runner": {
    runningClearance: {
      meaning: "total",
      detail: "slot width minus the solid bar, before the springs are adjusted",
      noFit: "The springs take up the play, so this only has to let the bar in. Use the runner's own fit coupon.",
    },
  },
  "metric-nut-knob": knob,
  "metric-nut-knob-large-grip": knob,
  "metric-nut-knob-three-lobe": knob,
  "drill-bit-holder": {
    bitClearance: {
      meaning: "diametral",
      detail: "added to every bit's diameter",
      fit: {
        joint: "shaft-hole",
        factor: 1,
        engagedLengthMm: (params) => Math.min(getParam(params, "holeDepth"), getParam(params, "holderHeight")),
      },
    },
  },
  "angled-drill-guide": {
    boreClearance: {
      meaning: "diametral",
      detail: "added to the bit's diameter",
      fit: {
        joint: "shaft-hole",
        factor: 1,
        engagedLengthMm: (params, model) => getAngledDrillGuideSpec(params, narrow<AngledDrillGuideModelDefinition>(model, "angled-drill-guide-v1")).guidedLength,
        caveat: "The coupon hole prints upright; this bore prints at an angle and its bit spins.",
      },
    },
  },
  "miter-runner-wedge": {
    runningClearance: {
      meaning: "total",
      detail: "slot width minus the finished runner",
      fit: {
        joint: "runner-slot",
        factor: 1,
        engagedLengthMm: (params, model) => getMiterRunnerWedgeSpec(params, narrow<MiterRunnerWedgeModelDefinition>(model, "miter-runner-wedge-v1")).length,
      },
    },
  },
  "joint-sampler": {
    dovetailClearance: {
      meaning: "per flank",
      detail: "gap square to each flank",
      fit: {
        joint: "sliding-dovetail",
        factor: 1,
        engagedLengthMm: (params) => getParam(params, "length"),
        caveat: "The coupon groove prints on its side; this one prints facing up.",
      },
    },
    hardwareClearance: {
      meaning: "total",
      detail: "added to the bolt head's or nut's width across flats",
      noFit: "Starting value: nobody has test printed this slot yet.",
    },
  },
  "pipe-clamp-bed": {
    pipeClearance: {
      meaning: "diametral",
      detail: "added to the pipe diameter",
      noFit: "No named fit: this is a snap clip, so the hook undercut and wall flex set how it feels. Use its own fit coupon.",
    },
  },
  "miter-box": {
    workClearance: {
      meaning: "total",
      detail: "added to the channel width",
      noFit: "No named fit: the work is held against one wall, so this gap does not guide it.",
    },
    bladeClearance: {
      meaning: "total",
      detail: "added to the saw kerf to get the slot width",
      noFit: "No named fit: this is a steel saw in a plastic slot. Use the model's own blade gauge.",
    },
  },
  "router-mortise-jig": {
    templateWiggle: {
      meaning: "total",
      detail: "added to the length and width of the template opening",
      noFit: "No named fit: this also makes the cut mortise bigger by the same amount.",
    },
    workpieceWiggle: {
      meaning: "total",
      detail: "shared between the two fence jaws",
      noFit: "No named fit: the jaws slide, so you set this gap by hand. It only moves the printed markers and preview.",
    },
  },
  "router-tenon-jig": {
    tenonAllowance: {
      meaning: "total",
      detail: "extra wood left on the tenon",
      noFit: "No named fit: a bigger number makes a tighter wood joint, the opposite of a clearance.",
    },
  },
  "keyhole-leveling-tabs": {
    clearance: {
      meaning: "total",
      detail: "minimum allowed gap used by the checks and the leg-width limit",
      noFit: "No named fit: it does not add a gap to the printed tab.",
    },
  },
};

export function getClearanceMapping(modelId: string, key: string): ClearanceMapping | undefined {
  return MODEL_CLEARANCES[modelId]?.[key];
}
