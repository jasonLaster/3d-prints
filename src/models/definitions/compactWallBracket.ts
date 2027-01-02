import * as THREE from "three";
import {
  createCompactWallBracketGeometry,
  createCompactWallBracketPartGeometries,
  createCompactWallBracketPreviewParts,
  getCompactWallBracketAuditValue,
  getCompactWallBracketDimensions,
  getCompactWallBracketParameterLimits,
  getCompactWallBracketPoint,
  getCompactWallBracketSpec,
  getCompactWallBracketStatusItems,
  updateCompactWallBracketGuide,
} from "../compactWallBracket";
import { definePrint, lengths } from "../definition";
import { getParam } from "../shared";
import type { CompactWallBracketModelDefinition } from "../types";
import { compactNumber } from "./shared";

const COLOR = "#ece8df";

export const compactWallBracket = definePrint<CompactWallBracketModelDefinition>({
  viewer: "compact-wall-bracket-v1",
  kernels: ["csg"],
  parameters: {
    ...lengths("shelfLeg", "wallLeg", "width", "flangeThickness", "trussThickness", "braceThickness"),
    edgeChamfer: { kind: "length", fine: true },
    screwHole: { kind: "length", fine: true, hint: "5.2 mm clears a #10 or 5 mm screw." },
    screwHead: { kind: "length", fine: true, hint: "Flat seat for a pan, washer or hex head. Flat-head screws would split the layers." },
    shelfThickness: { kind: "length", hint: "Sets the longest shelf screw." },
    shelfDepth: { kind: "length", hint: "Preview only. Checks that the leg reaches far enough." },
    pairGap: { kind: "length", fine: true },
  },
  presets: {
    title: "Size",
    name: "Bracket sizes",
    hint: "Each size also sets its width and thicknesses.",
    items: ({ presets }) => presets,
  },
  // Settings of the earlier bracket without screw holes. Its links still open.
  link: { extraKeys: ["span", "rise", "depth", "baseThickness", "diagonalThickness", "centerWebThickness", "plateSize", "plateEdgeMargin"] },
  limits: getCompactWallBracketParameterLimits,
  dimensions: getCompactWallBracketDimensions,
  audit: getCompactWallBracketAuditValue,
  status: getCompactWallBracketStatusItems,
  scene: {
    body: { create: createCompactWallBracketGeometry },
    parts: ({ params, config }) => createCompactWallBracketPreviewParts(params, config),
    materials: { body: { color: COLOR } },
    guide: updateCompactWallBracketGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height * 0.55),
    fitWidth: true,
    // From below the shelf's front edge, where the brackets show.
    iso: ({ distance }) => [distance * 0.62, -distance * 0.95, distance * 0.12],
  },
  thumbnail: { body: () => ({ color: COLOR }) },
  handles: [
    {
      parameter: "shelfLeg",
      label: "Shelf leg",
      at: (params, config) => {
        const spec = getCompactWallBracketSpec(params, config);
        return getCompactWallBracketPoint(params, config, [spec.shelfLeg, spec.flange / 2, spec.width / 2]);
      },
    },
    {
      parameter: "wallLeg",
      label: "Wall leg",
      at: (params, config) => {
        const spec = getCompactWallBracketSpec(params, config);
        // The foot stays on the floor of the view, so the shelf flange is what moves.
        return getCompactWallBracketPoint(params, config, [spec.shelfLeg * 0.7, spec.flange, spec.width - 3.2]);
      },
    },
    {
      parameter: "width",
      label: "Width",
      at: (params, config) => {
        const spec = getCompactWallBracketSpec(params, config);
        return getCompactWallBracketPoint(params, config, [spec.shelfLeg / 2, spec.flange / 2, spec.width]);
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("shelfLeg")}x${mm("wallLeg")}x${mm("width")}.stl`;
    },
    parts: createCompactWallBracketPartGeometries,
    label: "Export left & right STLs",
    extras: [
      {
        label: "Export pair on one plate STL",
        files: ({ params, config, baseName }) => [
          {
            fileName: `${baseName}-two-up.stl`,
            meshes: createCompactWallBracketPartGeometries(params, config).map(({ geometry }) => ({ geometry })),
          },
        ],
      },
    ],
  },
  inspector: {
    notes: {
      title: "Print & mount",
      items: [
        "Lying on the truss side, no supports",
        "5 walls and 40% infill",
        "Wall, per bracket: three #10 × 2 1/2 in pan-head or washer-head wood screws, into a stud",
        "Shelf, per bracket: two #10 pan-head wood screws, no longer than the audit shows",
      ],
      steps: [
        "Find two studs and draw a level line for the shelf's underside.",
        "Hold a bracket to the line with its screw holes over the middle of the stud. Drill pilot holes and drive the top two wall screws, then the bottom one.",
        "Mount the other hand the same way, so the two open sides face each other.",
        "Lay the shelf on, drill short pilot holes from below and drive the shelf screws by hand.",
        "Load it a little at a time and watch for cracks or sag before you trust it.",
      ],
      paragraphs: [
        "No load rating: this bracket has not been load tested. Do not hang it over a bed, a seat or a path where a fall could hurt someone.",
        "PLA slowly bends under a constant load and softens in heat. Keep it away from sun, radiators and parked cars, and look it over now and then. PETG or ASA hold up better to warmth.",
        "The screws pull on the flanges where the layers are weakest. Tighten them until they seat, and no further. Plain drywall anchors are not enough for a loaded shelf.",
      ],
    },
  },
});
