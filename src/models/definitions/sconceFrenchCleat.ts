import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createSconceFrenchCleatPartGeometries,
  createSconceFrenchCleatPreviewParts,
  createSconceFrenchCleatViewGeometry,
  getSconceFrenchCleatAuditValue,
  getSconceFrenchCleatDimensions,
  getSconceFrenchCleatLimits,
  getSconceFrenchCleatStatus,
  updateSconceFrenchCleatGuide,
  type SconceFrenchCleatModelDefinition,
} from "../sconceFrenchCleat";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

const measured = { fine: true, decimalInches: true, fineMetric: true };

export const sconceFrenchCleat = definePrint<SconceFrenchCleatModelDefinition>({
  viewer: "sconce-french-cleat-v1",
  kernels: ["csg"],
  parameters: {
    gapHeight: { kind: "length", hint: "Open height in the back of the light, measured down from the underside of the top board." },
    topThickness: { kind: "length", hint: "Sets the longest screw that stays inside the wood. It does not change the print." },
    ...lengths("length"),
    ...lengthsWith(measured, "sidePlay", "wallScrewHead", "wallScrewShank"),
  },
  limits: getSconceFrenchCleatLimits,
  dimensions: getSconceFrenchCleatDimensions,
  audit: getSconceFrenchCleatAuditValue,
  status: getSconceFrenchCleatStatus,
  scene: {
    body: { create: createSconceFrenchCleatViewGeometry },
    parts: ({ params, config }) => createSconceFrenchCleatPreviewParts(params, config),
    guide: updateSconceFrenchCleatGuide,
  },
  camera: {
    target: (_params, config, { height }) => new THREE.Vector3(0, config.geometry.ridge.front / 2, height / 2),
    iso: ({ distance }) => [-distance * 0.45, distance * 0.95, distance * 0.55],
    fitWidth: true,
  },
  handles: [
    {
      parameter: "length",
      label: "Cleat length",
      at: (params, config) => [getParam(params, "length") / 2, config.geometry.wedge / 2, 8],
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("length")}-gap-${mm("gapHeight")}-play-${mm("sidePlay")}.stl`;
    },
    parts: createSconceFrenchCleatPartGeometries,
    label: "Export both cleat STLs",
  },
  inspector: {
    notes: {
      title: "Print set & use",
      items: [
        "4 #6 flat-head wood screws for the light: 1 in long for a 1/2 in top board",
        "3 #8 flat-head screws for the wall, with anchors where there is no stud. Use the middle hole and both end holes; the other two are spares for reaching a stud",
      ],
      steps: [
        "Hold the light's half against the underside of the top board, centered, with its hook facing the wall and its back about 0.5 mm in from the oak's back edge.",
        "Drill 45° pilot holes through the open back with a stop on the bit, then drive the #6 screws by hand.",
        "Screw the wall half up by its middle hole, 45° face up and sloping down toward the wall. Level it, then drive the end screws.",
        "Hold the light flat to the wall just above the cleat and lower it between the stops.",
      ],
      paragraphs: [
        "The 45° faces pull the light to the wall as it settles. Nothing locks it down: lifting it takes it off.",
        "New design, not test printed or loaded yet. It has no weight rating.",
      ],
    },
  },
});
