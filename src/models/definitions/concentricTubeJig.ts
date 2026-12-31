import {
  createConcentricTubeJigGeometry,
  getConcentricTubeJigAuditValue,
  getConcentricTubeJigDimensions,
  getConcentricTubeJigParameterLimits,
  updateConcentricTubeJigGuide,
} from "../concentricTubeJig";
import { definePrint, lengths } from "../definition";
import type { ConcentricTubeJigModelDefinition } from "../types";
import { compactNumber, lengthStatus, listAllInFileName } from "./shared";

export const concentricTubeJig = definePrint<ConcentricTubeJigModelDefinition>({
  viewer: "concentric-tube-jig-v1",
  parameters: lengths("firstDiameter", "increment", "tubeHeight", "boreDiameter"),
  settlePasses: { load: 0, change: 0 },
  limits: getConcentricTubeJigParameterLimits,
  dimensions: getConcentricTubeJigDimensions,
  audit: getConcentricTubeJigAuditValue,
  status: (params, unit, config) => lengthStatus(config, params, unit),
  scene: {
    body: { create: createConcentricTubeJigGeometry },
    guide: updateConcentricTubeJigGuide,
  },
  export: {
    fileName: (params, config) =>
      listAllInFileName(config, params, (value) => compactNumber(value, 4)),
  },
});
