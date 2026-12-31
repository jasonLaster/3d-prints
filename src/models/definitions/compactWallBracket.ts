import * as THREE from "three";
import { formatLength } from "../../units";
import {
  createCompactWallBracketGeometry,
  createCompactWallBracketTwoUpGeometries,
  getCompactWallBracketAuditValue,
  getCompactWallBracketDimensions,
  getCompactWallBracketParameterLimits,
  getCompactWallBracketSpec,
  updateCompactWallBracketGuide,
} from "../compactWallBracket";
import { definePrint, lengths, lengthsWith } from "../definition";
import { getParam } from "../shared";
import type { CompactWallBracketModelDefinition } from "../types";

const compact = (value: number) => value.toFixed(1).replace(/\.0$/, "");

export const compactWallBracket = definePrint<CompactWallBracketModelDefinition>({
  viewer: "compact-wall-bracket-v1",
  parameters: {
    ...lengths(
      "span",
      "rise",
      "depth",
      "baseThickness",
      "diagonalThickness",
      "centerWebThickness",
      "plateSize",
    ),
    ...lengthsWith({ fine: true }, "edgeChamfer", "plateEdgeMargin", "pairGap"),
  },
  limits: getCompactWallBracketParameterLimits,
  dimensions: getCompactWallBracketDimensions,
  audit: getCompactWallBracketAuditValue,
  status: (params, unit, config) => {
    const spec = getCompactWallBracketSpec(params, config);
    return [
      `Bracket ${formatLength(spec.span, unit)} × ${formatLength(spec.rise, unit)} × ${formatLength(spec.depth, unit)}`,
      `Base ${formatLength(spec.baseThickness, unit)} · diagonal/web ${formatLength(spec.diagonalThickness, unit)}`,
      `Two-up ${formatLength(spec.twoUpWidth, unit)} × ${formatLength(spec.twoUpDepth, unit)}`,
      spec.twoUpFits ? "Two-up plate fit passes" : "Two-up plate fit needs adjustment",
    ];
  },
  scene: {
    body: { create: createCompactWallBracketGeometry },
    guide: updateCompactWallBracketGuide,
    original: { label: "Default compact STL" },
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height * 0.5),
    iso: ({ distance }) => [distance * 1.05, -distance * 1.1, distance * 1.25],
  },
  handles: [
    {
      parameter: "span",
      label: "Span",
      at: (params) => {
        const [span, base] = [getParam(params, "span"), getParam(params, "baseThickness")];
        // The two bottom corners are cut off by this much.
        const corner = Math.min(4.5, base * 0.45, span * 0.04);
        return [span / 2, corner - getParam(params, "rise") / 2, getParam(params, "depth") / 2];
      },
    },
    {
      parameter: "rise",
      label: "Rise",
      at: (params) => [0, getParam(params, "rise") / 2, getParam(params, "depth") / 2],
    },
    {
      parameter: "depth",
      label: "Depth",
      at: (params) => [
        0,
        (getParam(params, "baseThickness") - getParam(params, "rise")) / 2,
        getParam(params, "depth"),
      ],
    },
  ],
  export: {
    fileName: (params, config) => {
      const { span, rise, depth } = getCompactWallBracketSpec(params, config);
      return `${config.export.filePrefix}-${compact(span)}x${compact(rise)}x${compact(depth)}.stl`;
    },
    label: "Export single STL",
    extras: [
      {
        label: "Export two-up STL",
        files: ({ params, config, baseName }) => [
          {
            fileName: `${baseName}-two-up.stl`,
            meshes: createCompactWallBracketTwoUpGeometries(params, config).map(
              (geometry) => ({ geometry }),
            ),
          },
        ],
      },
    ],
  },
  inspector: {
    notes: {
      title: "Two-up print",
      items: [
        "Single-bracket STL for individual placement",
        "Two-up STL with the configured gap already applied",
        "Broad chamfered faces rest on the build plate at Z = 0",
        "25.6 mm depth, 10 mm base, and 6.4 mm diagonal/web minimums",
      ],
      paragraphs: [
        "The supplied source body has no bolt bores or countersinks, so the remake does not invent or resize a bolt interface. The shorter span improves the geometric lever arm, but this model does not certify material, layer bonding, wall attachment, fasteners, or load capacity. Confirm the final two-copy layout in your slicer, then proof-load the installed pair gradually.",
      ],
    },
  },
});
