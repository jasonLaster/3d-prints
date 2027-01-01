import * as THREE from "three";
import { getHardware, HARDWARE, type HardwareKind } from "../../parts/hardware";
import { definePrint, lengthsWith, type InspectorProps, type ParameterSpec } from "../definition";
import {
  createJointSamplerGeometry,
  createJointSamplerPreviewParts,
  getJointSamplerAuditValue,
  getJointSamplerDimensions,
  getJointSamplerParameterLimits,
  getJointSamplerSpec,
  getJointSamplerStatusItems,
  getSamplerJoint,
  JOINT,
  updateJointSamplerGuide,
  type JointSamplerModelDefinition,
} from "../jointSampler";
import { getParam } from "../shared";
import type { ModelParams } from "../types";
import { compactNumber } from "./shared";

const not = (...joints: number[]) => (params: ModelParams) => !joints.includes(getSamplerJoint(params));
const ofKind = (kind: HardwareKind) => HARDWARE.filter((item) => item.kind === kind);

const HARDWARE_KINDS = { tSlotBolt: "bolt-head", nut: "nut" } as const;
type HardwareKey = keyof typeof HARDWARE_KINDS;
const hardwareChoice = (key: HardwareKey): ParameterSpec => ({
  kind: "choice",
  hidden: true,
  name: "Hardware",
  options: ofKind(HARDWARE_KINDS[key]).map(({ id, label }) => ({ value: id, label })),
});

/** Only the T-slot, bolt slot and nut slot are sized from a bought part. */
function getHardwareKey(params: ModelParams): HardwareKey | null {
  const joint = getSamplerJoint(params);
  if (joint === JOINT.tSlot) return "tSlotBolt";
  return joint === JOINT.boltSlot || joint === JOINT.nutSlot ? "nut" : null;
}

function HardwarePicker({ onChange, params }: InspectorProps<JointSamplerModelDefinition>) {
  const key = getHardwareKey(params);
  if (!key) return null;
  // Each nut in the table also knows the hole its bolt needs.
  const boltOnly = getSamplerJoint(params) === JOINT.boltSlot;
  return (
    <div className="named-fit">
      <label htmlFor="sampler-hardware">{boltOnly ? "Bolt size" : "Hardware"}</label>
      <div className="named-fit-row">
        <select
          id="sampler-hardware"
          onChange={(event) => onChange(key, Number(event.target.value))}
          value={Math.round(getParam(params, key))}
        >
          {ofKind(HARDWARE_KINDS[key]).map(({ id, label }) => (
            <option key={id} value={id}>
              {boltOnly ? label.replace(" hex nut", "") : label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

const FILE_NAMES: Record<number, (params: ModelParams) => string> = {
  [JOINT.dovetail]: (params) => `dovetail-fit-${value(params, "dovetailClearance")}-length-${value(params, "length")}`,
  [JOINT.tSlot]: (params) => `t-slot-${hardwareName(params)}-length-${value(params, "length")}`,
  [JOINT.boltSlot]: (params) => `bolt-slot-${hardwareName(params)}-travel-${value(params, "slotTravel")}`,
  [JOINT.nutSlot]: (params) => `nut-slot-${hardwareName(params)}-gap-${value(params, "hardwareClearance")}`,
  [JOINT.gusset]: (params) => `gusset-${value(params, "gussetRun")}x${value(params, "gussetRise")}`,
};
const value = (params: ModelParams, key: string) => compactNumber(getParam(params, key));
const hardwareName = (params: ModelParams) => {
  const { label } = getHardware(getParam(params, getHardwareKey(params)!));
  return label.split(" ")[0].toLowerCase().replace("/", "-");
};

export const jointSampler = definePrint<JointSamplerModelDefinition>({
  viewer: "joint-sampler-v1",
  kernels: ["csg"],
  parameters: {
    joint: {
      kind: "choice",
      title: "Joint",
      name: "Joint",
      options: [
        { value: JOINT.dovetail, label: "Sliding dovetail", caption: "Two printed parts" },
        { value: JOINT.tSlot, label: "T-slot", caption: "For a hex bolt head" },
        { value: JOINT.boltSlot, label: "Bolt slot", caption: "To adjust and clamp" },
        { value: JOINT.nutSlot, label: "Side nut slot", caption: "Holds a hidden nut" },
        { value: JOINT.gusset, label: "Gusset", caption: "Stiffens a corner" },
      ],
    },
    tSlotBolt: hardwareChoice("tSlotBolt"),
    nut: hardwareChoice("nut"),
    length: { kind: "length", hidden: not(JOINT.dovetail, JOINT.tSlot) },
    stopped: {
      kind: "toggle",
      hidden: not(JOINT.dovetail, JOINT.tSlot),
      label: "Close the far end",
    },
    dovetailClearance: { kind: "length", fine: true, hidden: not(JOINT.dovetail) },
    ...lengthsWith({ hidden: not(JOINT.dovetail) }, "mouth", "dovetailDepth"),
    flankAngle: { kind: "angle", hidden: not(JOINT.dovetail) },
    tSlotLip: { kind: "length", hidden: not(JOINT.tSlot) },
    hardwareClearance: { kind: "length", fine: true, hidden: not(JOINT.tSlot, JOINT.nutSlot) },
    slotTravel: { kind: "length", hidden: not(JOINT.boltSlot) },
    ...lengthsWith({ hidden: not(JOINT.gusset) }, "gussetRun", "gussetRise", "gussetThickness"),
  },
  limits: getJointSamplerParameterLimits,
  dimensions: getJointSamplerDimensions,
  audit: getJointSamplerAuditValue,
  status: getJointSamplerStatusItems,
  scene: {
    body: { create: createJointSamplerGeometry },
    guide: updateJointSamplerGuide,
    parts: ({ params, config }) => createJointSamplerPreviewParts(params, config),
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
    // Leaves room for the bolt head or nut above the part.
    iso: ({ distance, params }) => {
      const scale = getSamplerJoint(params) === JOINT.nutSlot ? 1.7 : getSamplerJoint(params) === JOINT.tSlot ? 1.25 : 1;
      return [0.7 * distance * scale, -0.78 * distance * scale, 0.52 * distance * scale];
    },
    fitWidth: true,
    resetOn: ["joint"],
  },
  handles: [
    {
      parameter: "length",
      label: "Length",
      when: (params) => getSamplerJoint(params) === JOINT.dovetail,
      at: (params, config) => {
        const { dovetail, keyWidth, size } = getJointSamplerSpec(params, config);
        const { wall, rootGap } = config.geometry;
        return [
          // Just behind the narrowed tip.
          size.length / 2 - 2,
          keyWidth / 2 - size.width / 2,
          wall + dovetail.depth - rootGap,
        ];
      },
    },
    {
      parameter: "length",
      label: "Length",
      when: (params) => getSamplerJoint(params) === JOINT.tSlot,
      at: (params, config) => {
        const { length, width, height } = getJointSamplerDimensions(params, config);
        return [length / 2 - 1, width / 2 - 1, height];
      },
    },
    {
      parameter: "slotTravel",
      label: "Travel",
      when: (params) => getSamplerJoint(params) === JOINT.boltSlot,
      at: (params, config) => {
        const { length, height } = getJointSamplerDimensions(params, config);
        return [length / 2, 0, height / 2];
      },
    },
    {
      parameter: "gussetRise",
      label: "Height up the wall",
      when: (params) => getSamplerJoint(params) === JOINT.gusset,
      at: (params, config) => {
        const { length, height } = getJointSamplerDimensions(params, config);
        return [-length / 2 + config.geometry.wall / 2, 0, height];
      },
    },
  ],
  export: {
    fileName: (params, config) =>
      `${config.export.filePrefix}-${FILE_NAMES[getSamplerJoint(params)](params)}.stl`,
  },
  inspector: {
    AfterControls: HardwarePicker,
    notes: {
      title: "How to use",
      items: [
        "Print in the filament and settings you will use for the real part. No joint needs supports",
        "Dovetail: slide the key into the block. The number on the key is its clearance in hundredths of a millimeter",
        "T-slot: drop a hex bolt head in from the top and slide it. It should not turn",
        "Side nut slot: drop the nut in from the top, then start a bolt from the front",
        "Log how a dovetail fits under Fits & coupons, so other models can use it",
      ],
      paragraphs: [
        "Only the sliding dovetail has been printed and measured so far. The T-slot, nut slot and bolt slot sizes come from published bolt tables plus a starting gap.",
        "The fit coupons cut their groove on its side, like the miter sled bracket. This one faces up, so the same clearance may feel a little different.",
      ],
    },
  },
});
