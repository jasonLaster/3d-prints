import { definePrint, lengths } from "../definition";
import {
  createFlutedCableBoxFitTest,
  createFlutedCableBoxGeometry,
  createFlutedCableBoxPartGeometries,
  createFlutedCableBoxPreviewParts,
  getFlutedCableBoxAuditValue,
  getFlutedCableBoxDimensions,
  getFlutedCableBoxParameterLimits,
  getFlutedCableBoxSpec,
  updateFlutedCableBoxGuide,
  type FlutedCableBoxModelDefinition,
} from "../flutedCableBox";
import { getParam } from "../shared";
import { compactNumber, lengthStatus } from "./shared";

function Attribution() {
  return (
    <p>
      Inspired by “[riffle cable box]” by [B3D]. This box began as a resize of that design. Its geometry was then
      redrawn here, with other sizes, softer flutes and two different cable slots. B3D was not involved and has not
      endorsed it.
    </p>
  );
}

export const flutedCableBox = definePrint<FlutedCableBoxModelDefinition>({
  viewer: "fluted-cable-box-v1",
  kernels: ["csg"],
  parameters: {
    ...lengths("length", "width", "height"),
    wallThickness: { kind: "length", fine: true, fineMetric: true },
    fluteDepth: { kind: "length", fine: true, fineMetric: true, hint: "0 gives smooth walls." },
    fluteSpacing: { kind: "length", fine: true, fineMetric: true, hint: "Rounded a little, so that whole flutes fit around the box." },
    lidClearance: { kind: "length", fine: true, fineMetric: true, decimals: 3, hint: "Print the lid fit test before changing this." },
    wideSlotWidth: { kind: "length", hint: "Measure the cable, not its plug. Plugs go in through the top." },
    wideSlotBottom: { kind: "length", hint: "From the table to the bottom of the slot." },
    narrowSlotWidth: { kind: "length" },
    narrowSlotBottom: { kind: "length" },
  },
  limits: getFlutedCableBoxParameterLimits,
  dimensions: getFlutedCableBoxDimensions,
  audit: getFlutedCableBoxAuditValue,
  status: (params, unit, config) => lengthStatus(config, params, unit, ["length", "width", "height"]),
  scene: {
    body: { create: createFlutedCableBoxGeometry },
    parts: ({ params, config }) => createFlutedCableBoxPreviewParts(params, config),
    materials: { body: { color: "#8fa08a" } },
    guide: updateFlutedCableBoxGuide,
  },
  camera: { fitWidth: true },
  thumbnail: { body: () => ({ color: "#8fa08a" }) },
  handles: [
    {
      parameter: "length",
      label: "Length",
      at: (params, { geometry }) => [getParam(params, "length") / 2, 0, getParam(params, "height") - geometry.lidTop / 2],
    },
    {
      parameter: "width",
      label: "Width",
      at: (params, { geometry }) => [0, -getParam(params, "width") / 2, getParam(params, "height") - geometry.lidTop / 2],
    },
    {
      parameter: "height",
      label: "Height",
      at: (params) => [-getParam(params, "length") / 5, 0, getParam(params, "height")],
    },
    {
      parameter: "wideSlotBottom",
      label: "Wide slot bottom",
      at: (params, config) => {
        const { core, slots, wall } = getFlutedCableBoxSpec(params, config);
        return [core.length / 2 - wall / 2, 0, slots[0].bottom];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("length")}x${mm("width")}x${mm("height")}.stl`;
    },
    parts: createFlutedCableBoxPartGeometries,
    label: "Export box & lid STLs",
    extras: [
      {
        label: "Export lid fit test",
        files: ({ params, config, baseName }) => {
          const { lid, rim, width } = createFlutedCableBoxFitTest(params, config);
          return [{
            fileName: `${baseName}-lid-fit-test.stl`,
            meshes: [{ geometry: rim }, { geometry: lid, place: (mesh) => mesh.position.setY(width + 6) }],
          }];
        },
      },
    ],
  },
  inspector: {
    sections: [{ title: "Attribution", Content: Attribution }],
    notes: {
      title: "Print & use",
      items: [
        "Box upright and lid top face down, no supports",
        "For cables only. Chargers, adapters and power strips can overheat in a closed box",
      ],
      steps: [
        "Export the lid fit test from the menu and print it first. The short lid should drop in and lift out without force.",
        "Lay the cables in from the top and bring each end out through a slot.",
        "Set the lid on, either way round.",
      ],
      paragraphs: [
        "The fit test is shorter than the box, so it cannot show whether long walls bow. If the full lid rubs, add a little lid clearance and print only the lid again.",
        "Nobody is known to have printed this version yet.",
      ],
    },
  },
});
