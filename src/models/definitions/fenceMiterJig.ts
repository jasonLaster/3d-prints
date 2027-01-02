import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createFenceMiterJigGeometry,
  createFenceMiterJigPartGeometries,
  createFenceMiterJigPreviewParts,
  getFenceMiterJigAuditValue,
  getFenceMiterJigDimensions,
  getFenceMiterJigParameterLimits,
  getFenceMiterJigPoint,
  getFenceMiterJigSpec,
  getFenceMiterJigStatusItems,
  updateFenceMiterJigGuide,
  type FenceMiterJigModelDefinition,
} from "../fenceMiterJig";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

export const fenceMiterJig = definePrint<FenceMiterJigModelDefinition>({
  viewer: "fence-miter-jig-v1",
  kernels: ["csg"],
  parameters: {
    bladeSide: {
      kind: "choice",
      name: "Fence side",
      title: "Fence is",
      style: "segmented",
      options: [
        { value: 0, label: "Right of blade" },
        { value: 1, label: "Left of blade" },
      ],
      hint: "The blade must tilt away from the fence. SawStop and most US cabinet saws tilt left, so the fence goes on the right.",
    },
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "fenceWidth"),
    ...lengths("fenceHeight"),
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "fenceClearance"),
    ...lengths("length", "faceHeight", "faceThickness", "handleHeight", "stopProtrusion"),
    bladeTilt: { kind: "angle", hint: "Preview only. The tilt you set on the saw is the angle of the point." },
    stockThickness: { kind: "length", hint: "Preview only. Checks that the blade gets through your board." },
  },
  limits: getFenceMiterJigParameterLimits,
  dimensions: getFenceMiterJigDimensions,
  audit: getFenceMiterJigAuditValue,
  status: getFenceMiterJigStatusItems,
  scene: {
    body: { create: createFenceMiterJigGeometry },
    parts: ({ params, config }) => createFenceMiterJigPreviewParts(params, config),
    materials: { body: { color: "#d9822b" } },
    guide: updateFenceMiterJigGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height * 0.45),
    fitWidth: true,
    // From the operator's end, on the blade's side.
    iso: ({ distance, params }) => [distance * (getParam(params, "bladeSide") < 0.5 ? -0.85 : 0.85), -distance * 1.05, distance * 0.75],
    resetOn: ["bladeSide"],
  },
  thumbnail: { body: () => ({ color: "#d9822b" }) },
  legend: {
    name: "Fence miter jig material legend",
    items: [
      { swatch: "brass", label: "Printed jig" },
      { swatch: "wood", label: "Board being cut" },
      { swatch: "blade", label: "Fence and blade" },
    ],
  },
  handles: [
    {
      parameter: "faceHeight",
      label: "Face height",
      at: (params, config) => {
        const spec = getFenceMiterJigSpec(params, config);
        return getFenceMiterJigPoint(params, config, [-spec.face / 2, spec.faceHeight, spec.length / 2]);
      },
    },
    {
      parameter: "handleHeight",
      label: "Handle height",
      at: (params, config) => {
        const spec = getFenceMiterJigSpec(params, config);
        return getFenceMiterJigPoint(params, config, [spec.handleCenter, spec.handleTop, config.geometry.handleDepth / 2]);
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      const hand = getParam(params, "bladeSide") < 0.5 ? "right" : "left";
      return `${config.export.filePrefix}-${hand}-fence-${mm("fenceWidth")}x${mm("fenceHeight")}-fit-${mm("fenceClearance")}-L${mm("length")}-H${mm("faceHeight")}.stl`;
    },
    parts: createFenceMiterJigPartGeometries,
    label: "Export jig & fit gauge STLs",
  },
  inspector: {
    notes: {
      title: "Fit, print & use",
      items: [
        "Print the fit gauge first: it is small and settles the fence fit",
        "Jig: stands on its operator end, no supports",
        "No screws or other hardware. You need one clamp to hold the board",
      ],
      steps: [
        "Measure across the fence, face plates included, at the front, middle and back. Enter the widest reading, and the height from the table to the fence's highest point.",
        "Print the gauge and push it down over the fence. Set Fence fit to the tightest mark that still slides along the whole fence.",
        "Print the jig. With the saw unplugged, lower it over the fence, with the handle toward you.",
        "Stand the board on end on the table, flat against the tall face with its edge against the stop, and clamp it to the face above the fence.",
        "Tilt the blade away from the fence to the angle of the point. Move the fence until the blade just clears the face, lock it, and push the jig through by hand to check that nothing but wood can touch the blade.",
        "Cut with the handle, in one steady push. Stop the saw before reaching for the offcut: it lies under the tilted blade.",
      ],
      paragraphs: [
        "Keep clamps and any other metal out of the blade's path. On a SawStop, metal touching the blade sets off the brake.",
        "The stop ends above the blade's reach, so nothing backs up the board where the blade comes out. If that edge splinters, stand a scrap strip between the board and the stop, or tape the edge.",
      ],
    },
  },
});
