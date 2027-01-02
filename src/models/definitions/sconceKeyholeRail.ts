import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createSconceKeyholeRailPartGeometries,
  createSconceKeyholeRailPreviewParts,
  createSconceKeyholeRailViewGeometry,
  getSconceKeyholeRailAuditValue,
  getSconceKeyholeRailDimensions,
  getSconceKeyholeRailLimits,
  getSconceKeyholeRailSpec,
  getSconceKeyholeRailStatus,
  updateSconceKeyholeRailGuide,
  type SconceKeyholeRailModelDefinition,
} from "../sconceKeyholeRail";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

const measured = { fine: true, decimalInches: true, fineMetric: true };

export const sconceKeyholeRail = definePrint<SconceKeyholeRailModelDefinition>({
  viewer: "sconce-keyhole-rail-v1",
  kernels: ["csg"],
  parameters: {
    view: {
      kind: "choice",
      name: "Shown step",
      title: "Show",
      style: "segmented",
      options: [
        { value: 0, label: "Hung" },
        { value: 1, label: "Setting the buttons" },
      ],
    },
    gapHeight: { kind: "length", hint: "Open height in the back of the light, measured down from the underside of the top board." },
    topThickness: { kind: "length", hint: "Sets the longest screw that stays inside the wood. It does not change the print." },
    ...lengths("spacing"),
    wiggle: { kind: "length", ...measured, hint: "How far each wall screw can miss its mark. More needs a taller opening." },
    ...lengthsWith(measured, "wallScrewHead", "wallScrewShank"),
  },
  limits: getSconceKeyholeRailLimits,
  dimensions: getSconceKeyholeRailDimensions,
  audit: getSconceKeyholeRailAuditValue,
  status: getSconceKeyholeRailStatus,
  scene: {
    body: { create: createSconceKeyholeRailViewGeometry },
    parts: ({ params, config }) => createSconceKeyholeRailPreviewParts(params, config),
    guide: updateSconceKeyholeRailGuide,
  },
  camera: {
    target: (_params, config, { height }) => new THREE.Vector3(0, config.geometry.ridge.front / 2, height / 2),
    iso: ({ distance }) => [-distance * 0.45, distance * 0.95, distance * 0.55],
    fitWidth: true,
  },
  handles: [
    {
      parameter: "spacing",
      label: "Bracket spacing",
      at: (params, config) => {
        const spec = getSconceKeyholeRailSpec(params, config);
        return [spec.length / 2, 4, spec.spacerHeight - 2];
      },
      when: (params) => getParam(params, "view") < 0.5,
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("spacing")}-wiggle-${mm("wiggle")}-head-${mm("wallScrewHead")}.stl`;
    },
    parts: createSconceKeyholeRailPartGeometries,
    label: "Export all part STLs",
  },
  inspector: {
    notes: {
      title: "Print set & use",
      items: [
        "1 rail, 2 buttons, 1 spacer and 2 markers",
        "2 #8 flat-head screws for the wall, with anchors where there is no stud",
        "4 #6 flat-head wood screws for the light: 1 in long for a 1/2 in top board",
      ],
      steps: [
        "Put a marker in each cup of the spacer. Hold its top edge where the underside of the light's top board will be, level it, and mark both holes.",
        "Drill, and set the anchors flush. Put each screw through a button, wide side out, and leave it loose.",
        "Take the markers out and press the spacer over both buttons. Turn and slide the buttons until it lies flat, and level it again.",
        "Tighten both screws through the spacer, then pull it off.",
        "Screw the rail up under the top board through the open back, brackets against the wall and about 0.5 mm in from the oak's back edge.",
        "Hold the light to the wall just above the buttons and lower it. The ramps pull it in.",
      ],
      paragraphs: [
        "One bracket is snug and sets the position. The other has 2 mm of play, so the two never fight each other.",
        "New design, not test printed or loaded yet. It has no weight rating.",
      ],
    },
  },
});
