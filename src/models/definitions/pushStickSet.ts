import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createPushStickCaddyGeometry,
  CUTOUT,
  createPushStickSetPartGeometries,
  createPushStickSetPreviewParts,
  getPushStickPreviewPoint,
  getPushStickSetAuditValue,
  getPushStickSetDimensions,
  getPushStickSetParameterLimits,
  getPushStickSetSpec,
  getPushStickSetStatusItems,
  updatePushStickSetGuide,
  type PushStickSetModelDefinition,
} from "../pushStickSet";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

const THICK = 2;

export const pushStickSet = definePrint<PushStickSetModelDefinition>({
  viewer: "push-stick-set-v1",
  kernels: ["csg"],
  parameters: {
    ...lengthsWith({ fine: true }, "thinThickness", "mediumThickness", "thickThickness", "extraThickness"),
    ...lengths("stickLength", "bodyHeight", "handleHeight", "footHeight", "hookDepth", "caddyDepth"),
    handleLean: { kind: "angle" },
    cutouts: {
      kind: "choice",
      name: "Cutout shape",
      title: "Cutouts",
      style: "segmented",
      options: [
        { value: CUTOUT.none, label: "Solid" },
        { value: CUTOUT.hexagons, label: "Honeycomb" },
        { value: CUTOUT.circles, label: "Circles" },
        { value: CUTOUT.windows, label: "Windows" },
      ],
      hint: "Honeycomb is one regular grid clipped to the border. Windows save the most plastic at about solid print time; honeycomb and circles add walls around every hole, so they print slower.",
    },
    cutoutSize: { kind: "length", hidden: (params) => [CUTOUT.none, CUTOUT.windows].includes(getParam(params, "cutouts") as 0 | 3) },
    edgeRound: { kind: "length", fine: true, hint: "Rounds both faces' edges for the hand. Thin sticks are limited to leave a flat band mid-edge; the sole stays square for the foot." },
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "footClearance", "slotClearance"),
  },
  limits: getPushStickSetParameterLimits,
  dimensions: getPushStickSetDimensions,
  audit: getPushStickSetAuditValue,
  status: getPushStickSetStatusItems,
  scene: {
    body: { create: createPushStickCaddyGeometry },
    parts: ({ params, config }) => createPushStickSetPreviewParts(params, config),
    partMaterials: { stick: "accent" },
    materials: { body: { color: "#4a628c" }, accent: { color: "#e0a23a" } },
    guide: updatePushStickSetGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height * 0.35),
    fitWidth: true,
  },
  thumbnail: { body: () => ({ color: "#4a628c" }), partMaterial: (material) => (material === "stick" ? "brass" : undefined) },
  legend: {
    name: "Push stick set material legend",
    items: [
      { swatch: "bracket-blue", label: "Printed rack" },
      { swatch: "brass", label: "Printed push sticks" },
      { swatch: "steel", label: "TPU feet" },
    ],
  },
  handles: [
    {
      parameter: "stickLength",
      label: "Stick length",
      at: (params, config) => {
        const { length, footHeight, bodyHeight } = getPushStickSetSpec(params, config);
        const thickness = getParam(params, "thickThickness");
        return getPushStickPreviewPoint(params, config, THICK, [length, (footHeight + bodyHeight) / 2, thickness / 2]);
      },
    },
    {
      parameter: "handleHeight",
      label: "Handle height",
      at: (params, config) => {
        const { handle, handleHeight } = getPushStickSetSpec(params, config);
        const thickness = getParam(params, "thickThickness");
        return getPushStickPreviewPoint(params, config, THICK, [handle.top[0], handleHeight, thickness / 2]);
      },
    },
    {
      parameter: "caddyDepth",
      label: "Slot depth",
      at: (params, config) => {
        const spec = getPushStickSetSpec(params, config);
        return [0, -spec.caddyWidth / 2 + config.geometry.caddyWall / 2, spec.caddyHeight];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("thinThickness")}-${mm("mediumThickness")}-${mm("thickThickness")}-${mm("extraThickness")}-L${mm("stickLength")}-fit-${mm("footClearance")}.stl`;
    },
    parts: createPushStickSetPartGeometries,
    label: "Export sticks, feet, rack & coupon STLs",
  },
  inspector: {
    notes: {
      title: "Print set & use",
      items: [
        "PLA: four push sticks, printed flat, and the rack, base down",
        "TPU (95A): four feet, printed flat, in the same thickness as their sticks",
        "Print first: the fit coupon in PLA and the thin foot in TPU",
        "No supports anywhere",
      ],
      steps: [
        "Press a tab of the thin TPU foot into each coupon socket. Keep the clearance that goes in by thumb and does not fall out, and set Foot fit to it.",
        "Lay each foot under its stick and press the tabs in sideways, heel hook at the handle end.",
        "Rest the sole on the stock and hook the heel over its trailing end. Grip the handle and push forward and down.",
        "Replace the foot when the blade has nicked it.",
        "Store the sticks standing on their soles in the rack, or hang them by the hole in the handle.",
      ],
      paragraphs: [
        "Each stick is its nominal thickness all the way up, so use the one no thicker than the gap between blade and fence. The engraved number on the body is its size.",
      ],
    },
  },
});
