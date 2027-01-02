import { DrillBitSizesControl } from "../../inspector/DrillBitSizesControl";
import { formatLengthNumber, parseLengthInput } from "../../units";
import { definePrint, lengths, lengthsWith, type InspectorProps } from "../definition";
import {
  createDrillBitHolderGeometry,
  DRILL_BIT_PARAMETER_KEYS,
  getDrillBitDiameters,
  getDrillBitHolderAuditValue,
  getDrillBitHolderDimensions,
  getDrillBitHolderLayout,
  getDrillBitHolderParameterLimits,
  isDrillBitDiameterKey,
  updateDrillBitHolderGuide,
} from "../drillBitHolder";
import { getParam } from "../shared";
import type { DrillBitHolderModelDefinition, ModelParams } from "../types";
import { compactNumber, lengthStatus } from "./shared";

function setBits(params: ModelParams, diameters: number[]) {
  const next = Object.fromEntries(
    Object.entries(params).filter(([key]) => !isDrillBitDiameterKey(key)),
  );
  next.bitCount = diameters.length;
  diameters.forEach((diameter, index) => {
    next[`bitDiameter${index + 1}`] = diameter;
  });
  return next;
}

function BitSizes({
  config,
  onUpdate,
  params,
  unit,
}: InspectorProps<DrillBitHolderModelDefinition>) {
  const { maximumBitCount, maximumBitDiameter, minimumBitDiameter } = config.geometry;
  return (
    <DrillBitSizesControl
      bitDiameters={getDrillBitDiameters(params, config)}
      maximumBitCount={maximumBitCount}
      maximumBitDiameter={maximumBitDiameter}
      minimumBitDiameter={minimumBitDiameter}
      onChange={(diameters) =>
        onUpdate((current) => {
          const next = setBits(current, diameters);
          for (const key of ["cornerRadius", "edgeBevel"]) {
            const { min, max } = getDrillBitHolderParameterLimits(config, next, key);
            next[key] = Math.min(max, Math.max(min, next[key]));
          }
          return next;
        })
      }
      unit={unit}
    />
  );
}

export const drillBitHolder = definePrint<DrillBitHolderModelDefinition>({
  viewer: "drill-bit-holder-v1",
  kernels: ["csg"],
  parameters: {
    bitCount: { kind: "count", hidden: true },
    ...lengthsWith({ hidden: true }, ...DRILL_BIT_PARAMETER_KEYS),
    ...lengthsWith({ fine: true }, "bitClearance"),
    ...lengths(
      "bitSpacing",
      "edgeMargin",
      "holderHeight",
      "holeDepth",
      "cornerRadius",
      "edgeBevel",
    ),
  },
  limits: getDrillBitHolderParameterLimits,
  link: {
    // Links list every bit once: bits=6,8,10.
    extraKeys: ["bits"],
    omit: (key) => key === "bitCount" || isDrillBitDiameterKey(key),
    write: (params, unit) => ({
      bits: getDrillBitDiameters(params)
        .map((diameter) => formatLengthNumber(diameter, unit))
        .join(","),
    }),
    read: (params, search, unit, { geometry }) => {
      const list = search.get("bits");
      if (list === null) return params;
      const diameters = list.split(",").map((entry) => parseLengthInput(entry.trim(), unit));
      const valid = diameters.filter(
        (diameter): diameter is number =>
          diameter !== null &&
          diameter >= geometry.minimumBitDiameter &&
          diameter <= geometry.maximumBitDiameter,
      );
      if (valid.length !== diameters.length || valid.length > geometry.maximumBitCount) {
        return params;
      }
      const next = { ...params, bitCount: valid.length };
      valid.forEach((diameter, index) => {
        Object.assign(next, { [`bitDiameter${index + 1}`]: Number(diameter.toFixed(4)) });
      });
      return next;
    },
    readSaved: (params, saved, { geometry }) => {
      if (!Number.isFinite(saved.bitCount)) return params;
      const next = { ...params };
      next.bitCount = Math.min(
        geometry.maximumBitCount,
        Math.max(1, Math.round(saved.bitCount)),
      );
      for (const [key, value] of Object.entries(saved)) {
        if (isDrillBitDiameterKey(key) && Number.isFinite(value)) {
          next[key] = Math.min(
            geometry.maximumBitDiameter,
            Math.max(geometry.minimumBitDiameter, value),
          );
        }
      }
      return next;
    },
  },
  dimensions: getDrillBitHolderDimensions,
  audit: getDrillBitHolderAuditValue,
  status: (params, unit, config) =>
    lengthStatus(config, params, unit, [
      "bitClearance",
      "bitSpacing",
      "holderHeight",
      "holeDepth",
    ]),
  scene: {
    body: { create: createDrillBitHolderGeometry },
    guide: updateDrillBitHolderGuide,
  },
  handles: [
    {
      parameter: "holderHeight",
      label: "Holder height",
      at: (params, config) => [
        0,
        -getDrillBitHolderLayout(params, config).width / 4,
        getParam(params, "holderHeight"),
      ],
    },
    {
      parameter: "edgeMargin",
      label: "Edge margin",
      at: (params, config) => {
        const { height, width } = getDrillBitHolderLayout(params, config);
        return [0, -width / 2, height / 2];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const bits = getDrillBitDiameters(params, config).map((bit) => compactNumber(bit, 4));
      const setting = (key: string) => compactNumber(getParam(params, key), 1);
      return `${config.export.filePrefix}-bits-${bits.join("_")}-clearance-${setting("bitClearance")}-gap-${setting("bitSpacing")}-margin-${setting("edgeMargin")}-height-${setting("holderHeight")}-depth-${setting("holeDepth")}-radius-${setting("cornerRadius")}-bevel-${setting("edgeBevel")}.stl`;
    },
  },
  inspector: { sections: [{ title: "Bit sizes", Content: BitSizes }] },
});
