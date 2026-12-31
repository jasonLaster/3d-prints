import { formatLength } from "../../units";
import {
  createBandsawSledGeometry,
  createBandsawSledPartGeometries,
  createBandsawSledPreviewParts,
  getBandsawSledAuditValue,
  getBandsawSledDimensions,
  getBandsawSledParameterLimits,
  getBandsawSledSpec,
  updateBandsawSledGuide,
} from "../bandsawSled";
import { definePrint, lengths } from "../definition";
import { getParam } from "../shared";
import type { BandsawSledModelDefinition } from "../types";
import { compactNumber } from "./shared";

export const bandsawSled = definePrint<BandsawSledModelDefinition>({
  viewer: "bandsaw-sled-v1",
  kernels: ["solid-export"],
  parameters: lengths(
    "baseWidth",
    "baseDepth",
    "baseThickness",
    "fenceWidth",
    "fenceHeight",
    "fenceThickness",
    "fencePosition",
    "bladeKerf",
    "bracketSpacing",
    "bracketWidth",
    "bracketDepth",
    "bracketGussetDepth",
    "lockBoltDiameter",
    "lockBoltLength",
    "baseInsertDiameter",
    "baseInsertDepth",
    "boardBoltDiameter",
    "boardBoltLength",
    "insertPocketDiameter",
    "insertDepth",
  ),
  limits: getBandsawSledParameterLimits,
  dimensions: getBandsawSledDimensions,
  audit: getBandsawSledAuditValue,
  status: (params, unit, config) => {
    const spec = getBandsawSledSpec(params, config);
    return [
      `Wood base ${formatLength(spec.baseWidth, unit)} × ${formatLength(spec.baseDepth, unit)} × ${formatLength(spec.baseThickness, unit)}`,
      `Wood fence ${formatLength(spec.fenceWidth, unit)} × ${formatLength(spec.fenceHeight, unit)}`,
      `Fence setback ${formatLength(spec.fencePosition, unit)}`,
      `Bracket ${formatLength(spec.bracketDepth, unit)} · slot ${formatLength(spec.lockSlotLength, unit)} · gusset ${formatLength(spec.bracketGussetDepth, unit)}`,
      "Printed brackets × 2 · lock knobs × 2",
      "M5 heat-set inserts × 4 · M6 wood inserts × 2",
    ];
  },
  scene: {
    body: { create: createBandsawSledGeometry },
    parts: ({ params, config }) => createBandsawSledPreviewParts(params, config),
    partMaterials: { printed: "body", "printed-accent": "accent" },
    guide: updateBandsawSledGuide,
  },
  // The brackets sit behind the fence.
  camera: { iso: ({ distance }) => [distance * 0.7, distance * 0.78, distance * 0.52] },
  legend: {
    name: "Bandsaw sled material legend",
    items: [
      { swatch: "wood", label: "Wood cut parts" },
      { swatch: "printed", label: "Printed STL parts" },
      { swatch: "steel", label: "Steel bolts & washers" },
      { swatch: "brass", label: "Threaded inserts" },
    ],
  },
  // The view starts from the back, where the brackets are.
  handles: [
    {
      parameter: "baseWidth",
      label: "Base width",
      at: (params) => [
        getParam(params, "baseWidth") / 2,
        getParam(params, "baseDepth") / 4,
        getParam(params, "baseThickness") / 2,
      ],
    },
    {
      parameter: "baseDepth",
      label: "Base depth",
      at: (params) => [
        0,
        getParam(params, "baseDepth") / 2,
        getParam(params, "baseThickness") / 2,
      ],
    },
    {
      parameter: "fenceWidth",
      label: "Fence width",
      at: (params) => [
        getParam(params, "fenceWidth") / 2,
        getParam(params, "fencePosition"),
        getParam(params, "baseThickness") + getParam(params, "fenceHeight") * 0.6,
      ],
    },
    {
      parameter: "fenceHeight",
      label: "Fence height",
      at: (params) => [
        0,
        getParam(params, "fencePosition"),
        getParam(params, "baseThickness") + getParam(params, "fenceHeight"),
      ],
    },
    {
      parameter: "fencePosition",
      label: "Fence position",
      at: (params) => [
        -getParam(params, "bracketSpacing") / 6,
        getParam(params, "fencePosition") + getParam(params, "fenceThickness") / 2,
        getParam(params, "baseThickness") + getParam(params, "fenceHeight") / 4,
      ],
    },
    {
      parameter: "bracketDepth",
      label: "Bracket depth",
      at: (params, config) => {
        const spec = getBandsawSledSpec(params, config);
        return [
          spec.bracketSpacing / 2,
          spec.fencePosition + spec.fenceThickness / 2 + spec.bracketDepth,
          spec.baseThickness + spec.bracketFootThickness / 2,
        ];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const spec = getBandsawSledSpec(params, config);
      const size = (value: number) => compactNumber(value);
      return `${config.export.filePrefix}-base-${size(spec.baseWidth)}x${size(spec.baseDepth)}-fence-${size(spec.fenceWidth)}x${size(spec.fenceHeight)}-setback-${size(spec.fencePosition)}-bracket-${size(spec.bracketDepth)}-gusset-${size(spec.bracketGussetDepth)}.stl`;
    },
    // Each bracket is built from overlapping shells.
    parts: (params, config) =>
      createBandsawSledPartGeometries(params, config).map((part) => ({
        ...part,
        solid: part.key.endsWith("-bracket"),
      })),
    label: "Export 4 printed-part STLs",
  },
  inspector: {
    notes: {
      title: "Wood, print set & hardware",
      items: [
        "Wood: 1 plywood base, 1 sacrificial fence, 1 hardwood runner",
        "Print: 2 gusseted fence-bracket STLs",
        "Print: 2 captive M6 lock-knob STLs",
        "4 M5 heat-set inserts for the printed bracket backs",
        "4 M5 × 25 mm bolts + 14 mm washers through the wood fence",
        "2 M6 screw-in inserts in the wood base",
        "2 M6 × 25 mm bolts + 18 mm washers captured by the knobs",
      ],
      paragraphs: [
        "The fence slot grows with the bracket while retaining 12 mm at each end, so the longest 8 in foot provides just over 7 in of slot length. The triangular gusset stays independently adjustable and defaults shorter to save filament. The wood-base depth expands as needed to keep the nominal foot supported.",
        "Tan parts are wood cut/drill parts, light gray and black parts are printed, steel hardware is dark, and threaded inserts are brass. Square the fence, tighten both knobs, and cut the kerf only after the sled tracks correctly.",
      ],
    },
  },
});
