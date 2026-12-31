import { TrayOrientationTools } from "../../inspector/TrayOrientationTools";
import { definePrint, lengths } from "../definition";
import {
  applyTrayMorph,
  getTrayAuditValue,
  getTrayDimensions,
  getTrayParameterLimits,
  updateTrayGuide,
} from "../japandiTray";
import type { TrayModelDefinition } from "../types";
import { lengthStatus, listAllInFileName, trayHandles } from "./shared";

export const japandiTray = definePrint<TrayModelDefinition>({
  viewer: "japandi-tray-v1",
  parameters: {
    ...lengths("length", "width", "height", "floorThickness", "ribRelief"),
    rotation: { kind: "angle", hidden: true },
  },
  precision: 1,
  settlePasses: { load: 0, change: 0 },
  limits: getTrayParameterLimits,
  dimensions: getTrayDimensions,
  audit: getTrayAuditValue,
  status: (params, unit, config) => lengthStatus(config, params, unit),
  scene: { body: { morph: applyTrayMorph }, guide: updateTrayGuide },
  camera: { minDistance: 80 },
  ViewerTools: TrayOrientationTools,
  handles: trayHandles(3.3),
  export: {
    fileName: (params, config) =>
      listAllInFileName(config, params, (value) => value.toFixed(1)),
  },
});
