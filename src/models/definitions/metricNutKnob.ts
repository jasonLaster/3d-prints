import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createMetricNutKnobGeometry,
  getMetricNutKnobAuditValue,
  getMetricNutKnobDimensions,
  getMetricNutKnobParameterLimits,
  updateMetricNutKnobGuide,
} from "../metricNutKnob";
import { getParam } from "../shared";
import type { MetricNutKnobModelDefinition } from "../types";
import { compactNumber, lengthStatus } from "./shared";

export const metricNutKnob = definePrint<MetricNutKnobModelDefinition>({
  viewer: "metric-nut-knob-v1",
  parameters: {
    ...lengths(
      "knobDiameter",
      "handleHeight",
      "lobeDepth",
      "lobeRadius",
      "handleRoundover",
      "guardBaseDiameter",
      "guardTopDiameter",
      "guardHeight",
      "boltDiameter",
      "nutAcrossFlats",
      "nutPocketDepth",
    ),
    ...lengthsWith({ fine: true }, "boltClearance", "nutClearance", "nutLeadIn"),
    lobeCount: { kind: "count" },
  },
  limits: getMetricNutKnobParameterLimits,
  dimensions: getMetricNutKnobDimensions,
  audit: getMetricNutKnobAuditValue,
  status: (params, unit, config) =>
    lengthStatus(config, params, unit, [
      "knobDiameter",
      "handleHeight",
      "guardHeight",
      "boltDiameter",
    ]),
  scene: {
    body: { create: createMetricNutKnobGeometry },
    guide: updateMetricNutKnobGuide,
  },
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-bolt-${size("boltDiameter")}-nut-af-${size("nutAcrossFlats")}-handle-${size("knobDiameter")}x${size("handleHeight")}-guard-${size("guardBaseDiameter")}x${size("guardTopDiameter")}x${size("guardHeight")}.stl`;
    },
  },
  inspector: {
    notes: {
      title: "Fit & print notes",
      items: [
        "Print with the broad handle face and nut opening on the build plate",
        "Bolt bore = nominal bolt diameter + diametral clearance",
        "Nut pocket = measured across-flats size + across-flats clearance",
        "Base/top guard diameters may differ to create a tapered spacer",
      ],
      paragraphs: [
        "Metric nut thickness varies by standard and style. Measure the actual nut and test a short fit coupon or one knob before committing to a production batch. The geometry audit checks printable topology and minimum material, not torque capacity or pull-out strength.",
      ],
    },
  },
});
