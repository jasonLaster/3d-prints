import { definePrint, lengths } from "../definition";
import {
  createDoorLockAdapterGeometry,
  getDoorLockAdapterAuditValue,
  getDoorLockAdapterDimensions,
  getDoorLockAdapterParameterLimits,
  updateDoorLockAdapterGuide,
} from "../doorLockAdapter";
import { getParam } from "../shared";
import type { DoorLockAdapterModelDefinition } from "../types";
import { lengthStatus, listAllInFileName } from "./shared";

export const doorLockAdapter = definePrint<DoorLockAdapterModelDefinition>({
  viewer: "door-lock-adapter-v1",
  parameters: {
    ...lengths(
      "tubeDiameter",
      "tubeLength",
      "boxWidth",
      "boxLength",
      "notchHeight",
      "notchWidth",
      "notchLength",
      "cutoutWidth",
      "cutoutLength",
    ),
    cutoutRotation: { kind: "angle" },
  },
  precision: 1,
  settlePasses: { load: 1, change: 0 },
  limits: getDoorLockAdapterParameterLimits,
  dimensions: getDoorLockAdapterDimensions,
  audit: getDoorLockAdapterAuditValue,
  status: (params, unit, config) => lengthStatus(config, params, unit),
  scene: {
    body: { create: createDoorLockAdapterGeometry },
    guide: updateDoorLockAdapterGuide,
  },
  camera: { topDistance: ({ distance }) => distance },
  handles: [
    {
      parameter: "tubeLength",
      label: "Tube length",
      fine: true,
      at: (params) => [0, -getParam(params, "tubeDiameter") / 2, getParam(params, "tubeLength")],
    },
    {
      parameter: "tubeDiameter",
      label: "Tube diameter",
      fine: true,
      at: (params) => [
        getParam(params, "tubeDiameter") / 2,
        0,
        (getParam(params, "tubeLength") * 3 + getParam(params, "boxLength")) / 4,
      ],
    },
    {
      parameter: "boxWidth",
      label: "Box width",
      fine: true,
      at: (params) => [getParam(params, "boxWidth") / 2, 0, getParam(params, "tubeLength") / 2],
    },
    {
      parameter: "boxLength",
      label: "Box length",
      fine: true,
      at: (params) => [
        0,
        -getParam(params, "boxWidth") / 2,
        (getParam(params, "tubeLength") - getParam(params, "boxLength")) / 2,
      ],
    },
  ],
  export: {
    fileName: (params, config) =>
      listAllInFileName(config, params, (value) => value.toFixed(1)),
  },
});
