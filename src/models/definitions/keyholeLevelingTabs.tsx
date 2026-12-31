import * as THREE from "three";
import { KeyholeTabsControls } from "../../components/KeyholeTabsControls";
import { definePrint, lengths } from "../definition";
import {
  createKeyholeTabPrintGeometry,
  createKeyholeTabsGeometry,
  createKeyholeTabsPreviewParts,
  getKeyholeTabsAuditValue,
  getKeyholeTabsDimensions,
  getKeyholeTabsParameterLimits,
  getKeyholeTabsSpec,
  getKeyholeTabsViewBounds,
  KEYHOLE_FRACTIONS,
  keyholeVariantName,
  updateKeyholeTabsGuide,
} from "../keyholeLevelingTabs";
import type { KeyholeTabsModelDefinition } from "../types";

const ALL_EIGHT = 1;

export const keyholeLevelingTabs = definePrint<KeyholeTabsModelDefinition>({
  viewer: "keyhole-leveling-tabs-v1",
  parameters: {
    variant: {
      kind: "choice",
      name: "Fixed offset variants",
      options: KEYHOLE_FRACTIONS.map((fraction, index) => ({
        value: index + 1,
        label: `${fraction}″`,
      })),
    },
    previewMode: {
      kind: "choice",
      name: "Tab preview",
      options: [
        { value: 0, label: "Selected tab" },
        { value: ALL_EIGHT, label: "All eight" },
        { value: 2, label: "Installed section" },
      ],
    },
    ...lengths(
      "padWidth",
      "padHeight",
      "padThickness",
      "legWidth",
      "legDepth",
      "keyholeSlotWidth",
      "keyholeDepth",
      "rimThickness",
      "wideOpeningDiameter",
      "openingCenterDrop",
      "screwHeadDiameter",
      "screwShankDiameter",
      "screwHeadThickness",
      "wallGap",
      "clearance",
      "tapeThickness",
    ),
  },
  // Parameters of an earlier version.
  link: { extraKeys: ["bumpDiameter", "bumpHeight"] },
  limits: getKeyholeTabsParameterLimits,
  dimensions: getKeyholeTabsDimensions,
  audit: getKeyholeTabsAuditValue,
  status: (params, _unit, config) => [
    `Lift +${getKeyholeTabsSpec(params, config).offset.toFixed(5)} mm`,
    "Flat pad on bed · leg up",
    "PLA Tough / PETG",
    "Prototype · measurements pending",
  ],
  scene: {
    body: { create: createKeyholeTabsGeometry },
    parts: ({ params, config }) => createKeyholeTabsPreviewParts(params, config),
    partMaterials: { frame: "workpiece", screw: "metal" },
    guide: updateKeyholeTabsGuide,
  },
  camera: {
    fitWidth: true,
    target: (params, config) =>
      getKeyholeTabsViewBounds(params, config).getCenter(new THREE.Vector3()),
    // Single tabs are easier to read from behind the frame.
    iso: ({ distance, params, target }) =>
      Math.round(params.previewMode) === ALL_EIGHT
        ? [distance * 0.7, -distance * 0.78, distance * 0.52]
        : [distance * 0.95, distance * 0.65, target.z + distance * 0.48],
    resetOn: ["previewMode"],
  },
  thumbnail: { parts: false },
  export: {
    fileName: (params, config) =>
      keyholeVariantName(getKeyholeTabsSpec(params, config).variant),
    combined: ({ params, config }) => [
      { geometry: createKeyholeTabPrintGeometry(params, config) },
    ],
  },
  inspector: { Controls: KeyholeTabsControls },
});
