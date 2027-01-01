import * as THREE from "three";
import { HARDWARE, HARDWARE_GROUPS, STARTING_GAP, getHardware } from "../../parts/hardware";
import { definePrint, lengthsWith, type InspectorProps } from "../definition";
import {
  createHardwareFitGaugeGeometry,
  createHardwareFitGaugePreviewParts,
  getHardwareFitGaugeAuditValue,
  getHardwareFitGaugeDimensions,
  getHardwareFitGaugeParameterLimits,
  getHardwareFitGaugeStatusItems,
  updateHardwareFitGaugeGuide,
  type HardwareFitGaugeModelDefinition,
} from "../hardwareFitGauge";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

function HardwarePicker({ onChange, params }: InspectorProps<HardwareFitGaugeModelDefinition>) {
  const item = getHardware(getParam(params, "hardware"));
  return (
    <div className="named-fit">
      <label className="parameter-derived-note" htmlFor="gauge-hardware">
        Hardware
      </label>
      <div className="named-fit-row">
        <select id="gauge-hardware" onChange={(event) => onChange("hardware", Number(event.target.value))} value={item.id}>
          {HARDWARE_GROUPS.map(({ title, kinds }) => (
            <optgroup key={title} label={title}>
              {HARDWARE.filter(({ kind }) => kinds.includes(kind)).map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <p>
        {item.kind === "insert"
          ? "Gap 0 is the supplier's hole size."
          : `The parts kit starts at a ${STARTING_GAP[item.kind].toFixed(2)} mm gap.`}
      </p>
    </div>
  );
}

export const hardwareFitGauge = definePrint<HardwareFitGaugeModelDefinition>({
  viewer: "hardware-fit-gauge-v1",
  kernels: ["csg"],
  parameters: {
    hardware: {
      kind: "choice",
      hidden: true,
      name: "Hardware",
      options: HARDWARE.map(({ id, label }) => ({ value: id, label })),
    },
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "firstGap", "gapStep"),
    pocketCount: { kind: "count" },
  },
  limits: getHardwareFitGaugeParameterLimits,
  // Ids are not consecutive, so an edited link can name one that does not exist.
  beforeLoad: (params) =>
    HARDWARE.some(({ id }) => id === params.hardware) ? params : { ...params, hardware: 2 },
  dimensions: getHardwareFitGaugeDimensions,
  audit: getHardwareFitGaugeAuditValue,
  status: getHardwareFitGaugeStatusItems,
  scene: {
    body: { create: createHardwareFitGaugeGeometry },
    guide: updateHardwareFitGaugeGuide,
    parts: ({ params, config }) => createHardwareFitGaugePreviewParts(params, config),
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
    fitWidth: true,
    resetOn: ["hardware"],
  },
  export: {
    fileName: (params, config) => {
      const { label } = getHardware(getParam(params, "hardware"));
      const name = label
        .toLowerCase()
        .replace(/\(.*\)/, "")
        .replace(/ × /g, "x")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/-$/, "");
      const value = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${name}-from-${value("firstGap")}-step-${value("gapStep")}-x${value("pocketCount")}.stl`;
    },
  },
  inspector: {
    AfterControls: HardwarePicker,
    notes: {
      title: "How to use",
      items: [
        "Print flat with the pockets up, in the filament and settings you will use for the real part",
        "The number by each pocket is its gap in hundredths of a millimeter: 20 is 0.20 mm",
        "Try the real part in each pocket and keep the tightest one you can still use",
        "Turn a stuck magnet, nut or bearing out from behind through the small hole",
      ],
      paragraphs: [
        "The gap is the total added to the diameter, or to the width across flats for nuts and bolt heads. Bought parts vary too, so measure yours if none of the pockets fit.",
      ],
    },
  },
});
