import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createMiterSledBracketGeometry,
  createMiterSledBracketPartGeometries,
  createMiterSledBracketPreviewParts,
  getMiterSledBracketAuditValue,
  getMiterSledBracketDimensions,
  getMiterSledBracketParameterLimits,
  getMiterSledBracketSpec,
  getMiterSledBracketStatusItems,
  updateMiterSledBracketGuide,
} from "../miterSledBracket";
import { getParam } from "../shared";
import type { MiterSledBracketModelDefinition, ModelParams } from "../types";
import { compactNumber } from "./shared";

const isLeft = (params: ModelParams) => getParam(params, "bladeSide") < 0.5;

/**
 * A point given as a share of each leg. The preview is centered on the
 * triangle's square, and mirrored for a sled left of the blade.
 */
function onPlan(params: ModelParams, x: number, y: number, z: number): [number, number, number] {
  const leg = getParam(params, "legLength");
  return [(isLeft(params) ? 0.5 - x : x - 0.5) * leg, (y - 0.5) * leg, z];
}

export const miterSledBracket = definePrint<MiterSledBracketModelDefinition>({
  viewer: "miter-sled-bracket-v1",
  kernels: ["csg"],
  parameters: {
    bladeSide: {
      kind: "choice",
      title: "Sled position",
      name: "Sled side of the blade",
      options: [
        { value: 0, label: "Left of blade", caption: "Locating edge on the left" },
        { value: 1, label: "Right of blade", caption: "Locating edge on the right" },
      ],
      hint: "Seen from behind the sled, with the fence behind the work. Print the bracket and rail for the same side.",
    },
    ...lengths(
      "legLength",
      "plateThickness",
      "flangeHeight",
      "flangeThickness",
      "ribThickness",
      "ribProtrusion",
      "fenceHoleHeight",
      "washerDiameter",
      "plywoodThickness",
      "fenceThickness",
      "fenceHeight",
    ),
    ...lengthsWith({ fine: true }, "fitClearance"),
  },
  limits: getMiterSledBracketParameterLimits,
  dimensions: getMiterSledBracketDimensions,
  audit: getMiterSledBracketAuditValue,
  status: getMiterSledBracketStatusItems,
  scene: {
    body: { create: createMiterSledBracketGeometry },
    parts: ({ params, config }) => createMiterSledBracketPreviewParts(params, config),
    partMaterials: { wood: "wood", "printed-accent": "accent", metal: "metal" },
    materials: {
      body: { color: "#4a628c" },
      accent: { color: "#86b6e4" },
      // Buried screw shanks would show through the plastic if raised.
      metal: { raised: false },
    },
    guide: updateMiterSledBracketGuide,
  },
  camera: {
    // Look over the plywood corner so the fence does not hide the flange.
    iso: ({ distance, params }) => [
      (isLeft(params) ? 1 : -1) * distance * 0.5,
      -distance * 0.8,
      distance * 0.85,
    ],
    resetOn: ["bladeSide"],
  },
  thumbnail: { body: () => ({ color: "#4a628c" }) },
  legend: {
    name: "Miter sled bracket material legend",
    className: "miter-sled-legend",
    items: [
      { swatch: "bracket-blue", label: "Printed bracket" },
      { swatch: "rail-blue", label: "Printed locating rail" },
      { swatch: "wood", label: "Plywood base & wood fence" },
      { swatch: "steel", label: "Screws, washers & nuts" },
    ],
  },
  handles: [
    {
      parameter: "legLength",
      label: "Leg length",
      at: (params) => onPlan(params, 0, 1, getParam(params, "plateThickness")),
    },
    {
      parameter: "flangeHeight",
      label: "Flange height",
      at: (params, config) =>
        onPlan(params, 0.5, 0.5, getMiterSledBracketSpec(params, config).flangeTop),
    },
  ],
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${isLeft(params) ? "left" : "right"}-leg-${size("legLength")}-flange-${size("flangeHeight")}-fit-${size("fitClearance")}.stl`;
    },
    parts: createMiterSledBracketPartGeometries,
    label: "Export bracket, rail & coupon STLs",
  },
  inspector: {
    notes: {
      title: "Print set, wood & hardware",
      items: [
        "Print: triangular bracket, base down",
        "Print: locating rail, outer face down with the tongue up",
        "Print first: dovetail fit coupons at 0.25 / 0.30 / 0.35 mm (4 / 5 / 6 notches)",
        "Wood: 19 mm plywood base with a straight edge parallel to the runner; straight hardwood fence",
        "4 #8 × 3/4 in pan-head screws through the flange into the fence",
        "3 #8 × 1 in washer-head screws + washers in the round base holes",
        "2 M3 × 14 mm screws + 2 M3 nuts in the captive slots",
      ],
      steps: [
        "With the saw disconnected, check the plywood edge runs parallel to the runner.",
        "Drop the M3 nuts into their slots, slide the rail in from the open end until it stops, and snug the M3 screws without pulling the lip out of line.",
        "Hold the full lip against the plywood edge, check the flange with a 45° square, then drive the base screws.",
        "Pilot and fasten the fence against the flange; check it is vertical and straight.",
        "Confirm the blade envelope through full travel, then prove accuracy with paired test miters against a 90° square.",
      ],
      paragraphs: [
        "Printed parts are blue; wood and hardware are preview only. Values are starting CAD parameters, not certified tolerances—print the coupons first and inspect the joint regularly.",
      ],
    },
  },
});
