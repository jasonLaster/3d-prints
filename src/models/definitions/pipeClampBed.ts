import { formatLength, toUnit } from "../../units";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createPipeClampBedGeometry,
  createPipeClampBedPreviewParts,
  createPipeClampBedPrintGeometry,
  getPipeClampBedAuditValue,
  getPipeClampBedDimensions,
  getPipeClampBedParameterLimits,
  getPipeClampBedSpec,
  updatePipeClampBedGuide,
} from "../pipeClampBed";
import { getParam } from "../shared";
import type { PipeClampBedModelDefinition } from "../types";
import { compactNumber } from "./shared";

export const pipeClampBed = definePrint<PipeClampBedModelDefinition>({
  viewer: "pipe-clamp-bed-v1",
  parameters: {
    ...lengths("bedLength", "bedWidth", "bedThickness", "workpieceThickness", "hookWidth"),
    ...lengthsWith({ decimalInches: true }, "pipeDiameter"),
    ...lengthsWith(
      { fine: true, decimalInches: true },
      "pipeClearance",
      "crownCapThickness",
      "hookWallThickness",
      "hookUndercut",
    ),
  },
  limits: getPipeClampBedParameterLimits,
  dimensions: getPipeClampBedDimensions,
  audit: getPipeClampBedAuditValue,
  status: (params, unit) => {
    const spec = getPipeClampBedSpec(params);
    const pipeDiameter =
      unit === "in"
        ? `${toUnit(spec.pipeDiameter, unit).toFixed(3)} in`
        : formatLength(spec.pipeDiameter, unit);
    return [
      `Bed ${formatLength(spec.bedLength, unit)} × ${formatLength(spec.bedWidth, unit)}`,
      `Pipe ${pipeDiameter} · ${formatLength(spec.pipeClearance, unit)} total clearance`,
      `Surface ${formatLength(spec.surfaceLiftAboveCrown, unit)} above crown`,
      `${formatLength(spec.workpieceThickness, unit)} stock center ${formatLength(spec.workpieceCenterZ, unit)} above pipe axis`,
      `2 × ${formatLength(spec.hookWidth, unit)} easy-release clips`,
    ];
  },
  scene: {
    body: { create: createPipeClampBedGeometry },
    parts: ({ params, config }) => createPipeClampBedPreviewParts(params, config),
    partMaterials: { pipe: "router" },
    guide: updatePipeClampBedGuide,
    // The menu has always offered the overlay here without drawing it.
    original: { draw: false },
  },
  handles: [
    {
      parameter: "bedLength",
      label: "Bed length",
      at: (params) => [
        getParam(params, "bedLength") / 2,
        0,
        getPipeClampBedSpec(params).supportSurfaceZ,
      ],
    },
    {
      parameter: "bedWidth",
      label: "Bed width",
      at: (params) => {
        const { bedThickness, bedWidth, supportSurfaceZ } = getPipeClampBedSpec(params);
        return [-getParam(params, "bedLength") / 4, -bedWidth / 2, supportSurfaceZ - bedThickness / 2];
      },
    },
    {
      parameter: "bedThickness",
      label: "Bed thickness",
      at: (params) => {
        const { bedBottomZ, bedWidth } = getPipeClampBedSpec(params);
        return [0, -bedWidth / 2, bedBottomZ];
      },
    },
    {
      parameter: "hookWidth",
      label: "Clip width",
      at: (params) => {
        const { bedLength, hookOuterRadius, hookWidth } = getPipeClampBedSpec(params);
        return [bedLength / 2 - hookWidth, -hookOuterRadius, 0];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${size("bedLength")}x${size("bedWidth")}-pipe-${size("pipeDiameter")}-clearance-${size("pipeClearance")}-clips-${size("hookWidth")}.stl`;
    },
    combined: ({ params, config }) => [
      { geometry: createPipeClampBedPrintGeometry(params, config) },
    ],
  },
  inspector: {
    notes: {
      title: "Fit & print notes",
      items: [
        "Print with the broad support face on the build plate and both clips opening upward",
        "The blue pipe is a fit preview and is excluded from STL exports",
        "Use Tough PLA, at least four perimeters, and avoid placing a seam at either clip root",
        "Snap the bed straight down; peel one edge upward to remove it instead of twisting the full 7-inch body",
      ],
      paragraphs: [
        "Print the short fit coupon first and inspect for whitening, cracks, or excessive looseness on the actual pipe. Adjust total clearance and clip retention before printing the full bed.",
      ],
      link: ({ fitCouponStl }) => ({
        label: "Download default fit coupon STL",
        ...fitCouponStl,
      }),
    },
  },
});
