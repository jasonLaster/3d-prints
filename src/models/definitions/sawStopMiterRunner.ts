import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createSawStopMiterRunnerGeometry,
  createSawStopMiterRunnerPartGeometries,
  createSawStopMiterRunnerPreviewParts,
  getSawStopMiterRunnerAuditValue,
  getSawStopMiterRunnerDimensions,
  getSawStopMiterRunnerLimits,
  getSawStopMiterRunnerSpec,
  getSawStopMiterRunnerStatus,
  updateSawStopMiterRunnerGuide,
  type SawStopMiterRunnerModelDefinition,
} from "../sawStopMiterRunner";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

const measured = { fine: true, decimalInches: true, fineMetric: true };

export const sawStopMiterRunner = definePrint<SawStopMiterRunnerModelDefinition>({
  viewer: "sawstop-miter-runner-v1",
  kernels: ["csg"],
  parameters: {
    ...lengthsWith(measured, "slotWidth", "slotDepth"),
    tFoot: { kind: "toggle", label: "Hook under the slot's lips" },
    tSlotWidth: { kind: "length", ...measured, hidden: (params) => params.tFoot < 0.5 },
    undercutHeight: {
      kind: "length",
      ...measured,
      hidden: (params) => params.tFoot < 0.5,
      hint: "Height of the wide part at the bottom of the slot. SawStop does not publish it, so measure yours.",
    },
    ...lengths("length"),
    fastener: {
      kind: "choice",
      name: "Mounting",
      title: "Mounting",
      style: "segmented",
      options: [
        { value: 0, label: "#8 screws" },
        { value: 1, label: "1/4-20 bolts" },
      ],
      hint: "The adjusters always use #8 flat-head wood screws.",
    },
    runningClearance: { kind: "length", ...measured },
    screwHead: { kind: "length", ...measured, hint: "Measure across one of your #8 screws." },
  },
  limits: getSawStopMiterRunnerLimits,
  dimensions: getSawStopMiterRunnerDimensions,
  audit: getSawStopMiterRunnerAuditValue,
  status: getSawStopMiterRunnerStatus,
  scene: {
    body: { create: createSawStopMiterRunnerGeometry },
    parts: ({ params, config }) => createSawStopMiterRunnerPreviewParts(params, config),
    materials: { body: { color: "#4a628c" } },
    guide: updateSawStopMiterRunnerGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
    iso: ({ distance }) => [distance * 0.35, -distance * 0.75, distance * 0.75],
    fitWidth: true,
  },
  thumbnail: { body: () => ({ color: "#4a628c" }) },
  handles: [
    {
      parameter: "length",
      label: "Runner length",
      at: (params, config) => {
        const spec = getSawStopMiterRunnerSpec(params, config);
        return [spec.length / 2, 0, spec.height / 2];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      const { foot, bolts } = getSawStopMiterRunnerSpec(params, config);
      return `${config.export.filePrefix}-${mm("length")}-slot-${mm("slotWidth")}x${mm("slotDepth")}-gap-${mm("runningClearance")}${foot ? "" : "-no-foot"}${bolts ? "-bolts" : ""}.stl`;
    },
    parts: createSawStopMiterRunnerPartGeometries,
    combined: ({ body }) => [{ geometry: body }],
    label: "Export runner & fit coupon STLs",
  },
  inspector: {
    notes: {
      title: "Print set & use",
      items: [
        "Two runners end to end make one long guide, or use one in each slot",
        "Per runner at the default length: 7 #8 flat-head wood screws, 4 to mount and 3 to adjust",
        "Print the fit coupon first and slide it along the whole slot",
        "Slide the runner in from the end of the table: the T foot cannot drop in from above",
      ],
      steps: [
        "Measure the slot's top width at both ends, its depth, and the wide part at the bottom. Enter the narrowest width.",
        "Lay the runner on the sled against a straightedge, solid edge toward the blade. Drill a pilot hole at every screw and drive the mounting screws snug.",
        "Turn each adjusting screw in until it just touches, then slide the sled into the slot.",
        "Take the sled out, turn every adjuster 1/8 turn, and try again until the side play is gone and it still glides. Stop there.",
      ],
      paragraphs: [
        "The runner is shown as it sits in the slot, with the screws pointing up into the sled. Their heads and the springs' ramps are underneath. SawStop lists the Industrial Cabinet Saw's slots as 3/4 in wide at the top, 1 in at the bottom and 3/8 in deep, 11 1/8 in apart.",
        "Unplug the saw while you fit the runner. Keep every screw head below the plastic, and check that no screw comes through the sled.",
        "New design, not test printed yet and not made or endorsed by SawStop. The idea of a runner widened by its screws comes from franklindroosevelt's RIDGID rails, and the editable slot and fasteners from davide's T-slot generator, both on MakerWorld. No files were reused.",
      ],
    },
  },
});
