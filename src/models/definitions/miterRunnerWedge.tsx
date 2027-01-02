import * as THREE from "three";
import { definePrint, lengthsWith, type InspectorProps } from "../definition";
import {
  createMiterRunnerPartGeometries,
  createMiterRunnerPreviewParts,
  createPlacedMiterRunnerWedgeGeometry,
} from "../miterRunnerBody";
import {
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

function Attribution() {
  return (
    <p>
      Based on{" "}
      <a href="https://makerworld.com/en/models/1619057" style={{ color: "var(--accent)" }} target="_blank" rel="noreferrer">
        Adjustable Width Miter Track Runner
      </a>{" "}
      by Claymuh on MakerWorld. The runner is redrawn from that design, and the wedge is resized to fit your slot.
      Claymuh was not involved and has not endorsed it.
    </p>
  );
}

export const miterRunnerWedge = definePrint<MiterRunnerWedgeModelDefinition>({
  viewer: "miter-runner-wedge-v1",
  kernels: ["csg"],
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
    body: { create: createPlacedMiterRunnerWedgeGeometry },
    parts: createMiterRunnerPreviewParts,
    materials: { body: { color: "#e8762d" }, accent: { color: { light: "#474d55", dark: "#6b727b" } } },
    guide: updateMiterRunnerWedgeGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
    fitWidth: true,
    // From the wedge's side, so that both parts show.
    iso: ({ distance }) => [distance * 0.3, -distance * 0.7, distance * 0.75],
  },
  export: {
    parts: createMiterRunnerPartGeometries,
    combined: ({ params, config }) =>
      createMiterRunnerPartGeometries(params, config).map(({ geometry }, index) => ({
        geometry,
        place: (mesh) => mesh.position.set(0, index * 25, 0),
      })),
    label: "Export runner & wedge STLs",
    fileName: (params, config) => {
      const spec = getMiterRunnerWedgeSpec(params, config);
      return `${config.export.filePrefix}-runner-${compactNumber(spec.finishedRunnerWidth)}-slot-${compactNumber(spec.slotWidth)}-clearance-${compactNumber(spec.runningClearance)}.stl`;
    },
  },
  inspector: {
    AfterControls: FinishedRunner,
    sections: [{ title: "Attribution", Content: Attribution }],
    notes: {
      title: "Fit & print notes",
      items: [
        "Measure the slot at the front, middle, and rear; use the smallest reading",
        "Finished runner width = measured slot width − total running clearance",
        "The runner is already 18.8 mm wide, so the wedge can only add width",
        "Print the runner once, screw holes wide side down, and the wedge flat; no supports are required",
      ],
      steps: [
        "Measure the slot, print both parts, and lay the wedge on the runner's shelf against the sloped face.",
        "Put them in the slot dry. The pair should slide the whole way without side play. If not, change the clearance and print another wedge, which takes a few minutes.",
        "Glue the wedge to the runner, flush at the top, and wipe off any glue that squeezes out.",
        "Screw the runner to the sled or jig from below, through its four countersunk holes.",
      ],
      paragraphs: [
        "Start with 0.15–0.25 mm total clearance for a typical FDM print, then verify the complete runner by hand before attaching a jig or sled. Printer, material, and slot variation can shift the best setting.",
      ],
    },
  },
});
