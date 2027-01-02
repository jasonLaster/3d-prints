import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createRiserLegGeometry,
  createRiserLegPrintGeometry,
  createRouterSledRiserLegPartGeometries,
  createRouterSledRiserLegPreviewParts,
  getBoardHandle,
  getRouterSledRiserLegAuditValue,
  getRouterSledRiserLegDimensions,
  getRouterSledRiserLegLimits,
  getRouterSledRiserLegSpec,
  getRouterSledRiserLegStatus,
  updateRouterSledRiserLegGuide,
  type RouterSledRiserLegModelDefinition,
} from "../routerSledRiserLeg";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

export const routerSledRiserLeg = definePrint<RouterSledRiserLegModelDefinition>({
  viewer: "router-sled-riser-leg-v1",
  kernels: ["csg"],
  parameters: {
    boardThickness: { kind: "length", hint: "Picks the spacers to stack. The printed parts stay the same." },
    boardGap: { kind: "length", hint: "Smallest space to leave between the board and the rails." },
    ...lengths("railSpacing", "legThickness", "footWidth"),
    railFit: {
      kind: "choice",
      name: "Rail fit",
      title: "Rail fit",
      style: "segmented",
      options: [
        { value: 0, label: "Snug" },
        { value: 1, label: "Medium" },
        { value: 2, label: "Loose" },
      ],
      hint: "The S, M and L of the rail fit coupons.",
    },
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "keyClearance"),
  },
  limits: getRouterSledRiserLegLimits,
  dimensions: getRouterSledRiserLegDimensions,
  audit: getRouterSledRiserLegAuditValue,
  status: getRouterSledRiserLegStatus,
  scene: {
    body: { create: createRiserLegGeometry },
    parts: ({ params, config }) => createRouterSledRiserLegPreviewParts(params, config),
    partMaterials: { shoe: "body", spacer: "accent" },
    materials: { body: { color: "#4a628c" }, accent: { color: "#e0a23a" } },
    guide: updateRouterSledRiserLegGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 20, height * 0.45),
    iso: ({ distance }) => [distance * 0.45, -distance * 1.05, distance * 0.6],
    fitWidth: true,
  },
  thumbnail: {
    body: () => ({ color: "#4a628c" }),
    partMaterial: (material) => (material === "spacer" ? "brass" : undefined),
  },
  legend: {
    name: "Adjustable sled leg material legend",
    items: [
      { swatch: "bracket-blue", label: "Leg and shoes" },
      { swatch: "brass", label: "Spacers" },
      { swatch: "steel", label: "Rails and M8 bolts" },
    ],
  },
  handles: [
    { parameter: "boardThickness", label: "Board thickness", at: getBoardHandle },
    {
      parameter: "railSpacing",
      label: "Rail spacing",
      at: (params, config) => {
        const spec = getRouterSledRiserLegSpec(params, config);
        return [spec.legLength / 2, 0, spec.legBottom + config.geometry.barHeight / 2];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      const { fit } = getRouterSledRiserLegSpec(params, config);
      return `${config.export.filePrefix}-rails-${mm("railSpacing")}-${fit.label.toLowerCase()}-foot-${mm("footWidth")}-key-${mm("keyClearance")}.stl`;
    },
    parts: createRouterSledRiserLegPartGeometries,
    combined: ({ params, config }) => [{ geometry: createRiserLegPrintGeometry(params, config) }],
    label: "Export leg, shoe & spacer STLs",
  },
  inspector: {
    notes: {
      title: "Print set & use",
      items: [
        "For one sled: 2 legs, 4 shoes, and 4 of each spacer",
        "Hardware: 4 fully threaded M8 hex bolts per length, 4 washers, 4 nuts",
        "M8 × 60 covers 0 to 1 in of spacers, × 80 up to 1 3/4 in, × 100 up to 2 1/2 in",
        "Print one shoe and one 1/4 in spacer first to check the key fit",
      ],
      steps: [
        "Set the board thickness to see which spacers go under each rail.",
        "Push a bolt up through a shoe so its head sits in the pocket.",
        "Stack the spacers on it, flat side down, then the leg. Use the same spacers under all four feet.",
        "Add the washer and nut and tighten until snug; more only squashes the plastic. Set the final depth with the router.",
      ],
      paragraphs: [
        "Measure the board from the surface the legs stand on: include any spoilboard or shims under it.",
        "New design, not test printed yet. The rail slots and spacing follow the SBR20 leg, a remix of ndom91's Slab Flattening Jig - Legs (CC BY-SA); this model carries the same license.",
      ],
      link: ({ fitCouponStl }) => ({ label: "Download rail fit coupons (S, M, L)", ...fitCouponStl }),
    },
  },
});
