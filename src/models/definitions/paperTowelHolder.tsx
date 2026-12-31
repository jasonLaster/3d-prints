import * as THREE from "three";
import { SegmentedControl } from "../../inspector/SegmentedControl";
import { definePrint, lengths, type InspectorProps } from "../definition";
import {
  applyHolderMorph,
  createRoundedTopGeometry,
  createSandChamberFloorGeometry,
  createSandPreviewGeometry,
  getDomeBase,
  getHolderAuditValue,
  getHolderDimensions,
  getHolderParameterLimits,
  updateHolderGuide,
} from "../paperTowelHolder";
import { getParam } from "../shared";
import type { HolderModelDefinition } from "../types";
import { lengthStatus, listAllInFileName } from "./shared";

function CoreView({ coreViewMode, onCoreViewModeChange }: InspectorProps<HolderModelDefinition>) {
  return (
    <SegmentedControl
      name="Weighted center view"
      onChange={onCoreViewModeChange}
      options={[
        { value: "surface", label: "Surface" },
        { value: "fill", label: "Fill" },
        { value: "section", label: "Section" },
      ]}
      value={coreViewMode}
    />
  );
}

export const paperTowelHolder = definePrint<HolderModelDefinition>({
  viewer: "weighted-paper-towel-holder-v1",
  kernels: ["solid-export"],
  parameters: lengths("height", "diameter", "tubeDiameter"),
  precision: 1,
  settlePasses: { load: 0, change: 0 },
  limits: getHolderParameterLimits,
  dimensions: getHolderDimensions,
  audit: getHolderAuditValue,
  status: (params, unit, config) => lengthStatus(config, params, unit),
  scene: {
    body: { morph: applyHolderMorph },
    parts: ({ params, config, coreViewMode }) => [
      {
        key: "rounded-weighted-center-tube-top",
        geometry: createRoundedTopGeometry(params, config),
        material: "accent",
      },
      {
        key: "flush-sand-chamber-floor",
        geometry: createSandChamberFloorGeometry(params, config),
        material: "body",
      },
      {
        key: "sand-fill-preview",
        geometry: createSandPreviewGeometry(params, config),
        material: "sand",
        visible: coreViewMode !== "surface",
      },
    ],
    materials: { body: { color: { light: "#111318", dark: "#202734" } } },
    guide: updateHolderGuide,
    original: { label: "Original inlay" },
  },
  camera: {
    minDistance: 80,
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height * 0.42),
    iso: ({ distance, dimensions }) => [
      distance * 0.72,
      -distance,
      dimensions.height * 1.25,
    ],
  },
  thumbnail: { body: () => ({ color: { light: "#596273", dark: "#8d97a8" } }) },
  handles: [
    {
      parameter: "height",
      label: "Height",
      // The rim dips toward the front, so the full height is at the back.
      at: (params) => [0, getParam(params, "diameter") / 2, getParam(params, "height")],
    },
    {
      parameter: "diameter",
      label: "Diameter",
      at: (params) => [getParam(params, "diameter") / 2, 0, getParam(params, "height") / 4],
    },
    {
      parameter: "tubeDiameter",
      label: "Tube diameter",
      at: (params, config) => [
        0,
        -getParam(params, "tubeDiameter") / 2,
        getDomeBase(params, config),
      ],
    },
  ],
  export: {
    fileName: (params, config) =>
      listAllInFileName(config, params, (value) => value.toFixed(1)),
    combined: ({ body, params, config }) => [
      { geometry: body },
      { geometry: createRoundedTopGeometry(params, config) },
      { geometry: createSandChamberFloorGeometry(params, config) },
    ],
    solid: true,
  },
  inspector: { sections: [{ title: "Weighted Center", Content: CoreView }] },
});
