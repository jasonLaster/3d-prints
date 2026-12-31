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
  handles: [
    {
      parameter: "knobDiameter",
      label: "Knob diameter",
      at: (params) => {
        // The first lobe points along +Y. Use the one nearest the front right.
        const pitch = (Math.PI * 2) / Math.round(getParam(params, "lobeCount"));
        const angle = Math.PI / 2 - Math.round((Math.PI * 0.75) / pitch) * pitch;
        const radius = getParam(params, "knobDiameter") / 2;
        return [
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          getParam(params, "handleHeight") / 2,
        ];
      },
    },
    {
      parameter: "handleHeight",
      label: "Handle height",
      at: (params) => [
        0,
        -getParam(params, "guardBaseDiameter") / 2,
        getParam(params, "handleHeight"),
      ],
    },
    {
      parameter: "guardHeight",
      label: "Guard height",
      at: (params) => [
        0,
        -getParam(params, "guardTopDiameter") / 2,
        getParam(params, "handleHeight") + getParam(params, "guardHeight"),
      ],
    },
  ],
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
