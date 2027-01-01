import * as THREE from "three";
import {
  createBackgammonCheckerGeometry,
  getBackgammonCheckerAuditValue,
  getBackgammonCheckerDimensions,
  getBackgammonCheckerParameterLimits,
  getBackgammonCheckerStatusItems,
  updateBackgammonCheckerGuide,
  type BackgammonCheckerModelDefinition,
} from "../backgammonChecker";
import { definePrint, lengthsWith } from "../definition";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

export const backgammonChecker = definePrint<BackgammonCheckerModelDefinition>({
  viewer: "backgammon-checker-v1",
  parameters: {
    ...lengthsWith(
      { fine: true },
      "diameter",
      "thickness",
      "dishDiameter",
      "dishDepth",
      "rimDrop",
      "fluteDepth",
    ),
    fluteCount: { kind: "count" },
  },
  limits: getBackgammonCheckerParameterLimits,
  dimensions: getBackgammonCheckerDimensions,
  audit: getBackgammonCheckerAuditValue,
  status: getBackgammonCheckerStatusItems,
  scene: {
    body: { create: createBackgammonCheckerGeometry },
    guide: updateBackgammonCheckerGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
  },
  handles: [
    {
      parameter: "diameter",
      label: "Diameter",
      fine: true,
      at: (params) => [0, -getParam(params, "diameter") / 2, getParam(params, "thickness") / 2],
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("diameter")}x${mm("thickness")}-dish-${mm("dishDiameter")}x${mm("dishDepth")}-rim-${mm("rimDrop")}-flutes-${mm("fluteCount")}x${mm("fluteDepth")}.stl`;
    },
  },
  inspector: {
    notes: {
      title: "Print notes",
      items: [
        "Print flat side down with the dish up; no supports",
        "A full set is 15 checkers in each of two colors",
        "A 0.12 mm layer height shows the flutes better than 0.20 mm",
      ],
      paragraphs: ["Print one checker and stack it with a real one before printing a set."],
    },
  },
});
