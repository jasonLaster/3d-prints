import { definePrint, lengths } from "../definition";
import {
  createDoorLockAdapterGeometry,
  getDoorLockAdapterAuditValue,
  getDoorLockAdapterDimensions,
  getDoorLockAdapterParameterLimits,
  updateDoorLockAdapterGuide,
} from "../doorLockAdapter";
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
  export: {
    fileName: (params, config) =>
      listAllInFileName(config, params, (value) => value.toFixed(1)),
  },
});
