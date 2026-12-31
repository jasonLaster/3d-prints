import { definePrint, lengthsWith, type InspectorProps } from "../definition";
import {
  createMiterRunnerWedgeGeometry,
  formatMiterRunnerFitLength,
  getMiterRunnerWedgeAuditValue,
  getMiterRunnerWedgeDimensions,
  getMiterRunnerWedgeParameterLimits,
  getMiterRunnerWedgeSpec,
  updateMiterRunnerWedgeGuide,
} from "../miterRunnerWedge";
import type { MiterRunnerWedgeModelDefinition } from "../types";
import { compactNumber } from "./shared";

function FinishedRunner({
  config,
  params,
  unit,
}: InspectorProps<MiterRunnerWedgeModelDefinition>) {
  const spec = getMiterRunnerWedgeSpec(params, config);
  return (
    <p className="parameter-derived-note" data-testid="miter-runner-derived-width">
      Finished runner: {formatMiterRunnerFitLength(spec.finishedRunnerWidth, unit)}
      {spec.addedWidth > 0.0001
        ? ` · wedge adds ${formatMiterRunnerFitLength(spec.addedWidth, unit)}`
        : " · source width"}
    </p>
  );
}

export const miterRunnerWedge = definePrint<MiterRunnerWedgeModelDefinition>({
  viewer: "miter-runner-wedge-v1",
  parameters: lengthsWith(
    { fine: true, decimalInches: true, fineMetric: true },
    "miterSlotWidth",
    "runningClearance",
  ),
  limits: getMiterRunnerWedgeParameterLimits,
  dimensions: getMiterRunnerWedgeDimensions,
  audit: getMiterRunnerWedgeAuditValue,
  status: (params, unit, config) => {
    const spec = getMiterRunnerWedgeSpec(params, config);
    const fit = (value: number) => formatMiterRunnerFitLength(value, unit);
    return [
      `Slot ${fit(spec.slotWidth)}`,
      `Runner ${fit(spec.finishedRunnerWidth)}`,
      `Clearance ${fit(spec.runningClearance)} total`,
      `Wedge +${fit(spec.addedWidth)} from source`,
      `${spec.taperAngleDegrees.toFixed(3)}° taper · ${fit(spec.thickness)} thick`,
    ];
  },
  scene: {
    body: { create: createMiterRunnerWedgeGeometry },
    guide: updateMiterRunnerWedgeGuide,
  },
  export: {
    fileName: (params, config) => {
      const spec = getMiterRunnerWedgeSpec(params, config);
      return `${config.export.filePrefix}-runner-${compactNumber(spec.finishedRunnerWidth)}-slot-${compactNumber(spec.slotWidth)}-clearance-${compactNumber(spec.runningClearance)}.stl`;
    },
  },
  inspector: {
    AfterControls: FinishedRunner,
    notes: {
      title: "Fit & print notes",
      items: [
        "Measure the slot at the front, middle, and rear; use the smallest reading",
        "Finished runner width = measured slot width − total running clearance",
        "The fixed Main Part is already 18.8 mm wide, so this wedge can only add width",
        "Print with either broad face on the build plate; no supports are required",
      ],
      paragraphs: [
        "Start with 0.15–0.25 mm total clearance for a typical FDM print, then verify the complete runner by hand before attaching a jig or sled. Printer, material, and slot variation can shift the best setting.",
      ],
    },
  },
});
