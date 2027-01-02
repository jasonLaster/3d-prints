import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createSconceBracketGeometry,
  createSconceBracketPartGeometries,
  createSconceBracketPreviewParts,
  getSconceBracketAuditValue,
  getSconceBracketDimensions,
  getSconceBracketLimits,
  getSconceBracketSpec,
  getSconceBracketStatus,
  updateSconceBracketGuide,
  type SconceBracketModelDefinition,
} from "../sconceBracket";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

const measured = { fine: true, decimalInches: true, fineMetric: true };

export const sconceBracket = definePrint<SconceBracketModelDefinition>({
  viewer: "sconce-bracket-v1",
  kernels: ["csg"],
  parameters: {
    sconceLength: { kind: "length", hint: "Only sets how far apart to drill the wall. It does not change the print." },
    oakThickness: { kind: "length", hint: "Sets the longest screw that stays inside the oak, and the wall spacing." },
    ...lengths("height", "legDepth"),
    ...lengthsWith(measured, "wallScrewHead", "wallScrewShank", "sidePlay"),
  },
  limits: getSconceBracketLimits,
  dimensions: getSconceBracketDimensions,
  audit: getSconceBracketAuditValue,
  status: getSconceBracketStatus,
  scene: {
    body: { create: createSconceBracketGeometry },
    parts: ({ params, config }) => createSconceBracketPreviewParts(params, config),
    guide: updateSconceBracketGuide,
  },
  camera: {
    target: (params, config) => {
      const { length, legDepth, height } = getSconceBracketSpec(params, config);
      return new THREE.Vector3(length / 2, legDepth / 2, height / 2);
    },
    // From inside the light, looking back at the wall and the oak return.
    iso: ({ distance }) => [distance * 0.75, distance * 0.95, distance * 0.6],
    fitWidth: true,
  },
  handles: [
    {
      parameter: "legDepth",
      label: "Oak leg length",
      at: (params, config) => {
        const { legDepth, height } = getSconceBracketSpec(params, config);
        return [config.geometry.oakLegThickness / 2, legDepth, height / 2];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("height")}x${mm("legDepth")}-head-${mm("wallScrewHead")}-play-${mm("sidePlay")}.stl`;
    },
    parts: createSconceBracketPartGeometries,
    label: "Export part STLs",
  },
});
