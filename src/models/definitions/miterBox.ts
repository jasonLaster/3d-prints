import { definePrint, lengths, lengthsWith, type MaterialSpec } from "../definition";
import {
  createMiterBoxGeometry,
  createMiterBoxPartGeometries,
  createMiterBoxPreviewParts,
  getMiterBoxAuditValue,
  getMiterBoxDimensions,
  getMiterBoxParameterLimits,
  getMiterBoxSpec,
  getMiterBoxStatusItems,
  updateMiterBoxGuide,
  type MiterBoxModelDefinition,
} from "../miterBox";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

const BLADE: MaterialSpec = { color: "#8fa3b3", roughness: 0.35, metalness: 0.1, opacity: 0.55, depthWrite: false };

export const miterBox = definePrint<MiterBoxModelDefinition>({
  viewer: "miter-box-v1",
  kernels: ["csg"],
  parameters: {
    ...lengths("workWidth", "workHeight", "boxLength", "wallThickness", "guideHeight"),
    ...lengthsWith(
      { fine: true },
      "workClearance",
      "cutDepth",
      "floorThickness",
      "platformHeight",
      "screwDiameter",
      "headDiameter",
    ),
    ...lengthsWith({ fine: true, fineMetric: true, decimalInches: true }, "bladeKerf", "bladeClearance"),
    miterAngle: { kind: "angle", hint: "From a square cut. The box gets a left and a right slot at this angle." },
    squareCut: { kind: "toggle" },
    extraCut: { kind: "toggle" },
    extraAngle: {
      kind: "angle",
      hidden: (params) => getParam(params, "extraCut") < 0.5,
      hint: "From a square cut. Negative leans left, positive leans right.",
    },
    slotLayout: {
      kind: "choice",
      title: "Slot layout",
      name: "Slot layout",
      options: [
        { value: 0, label: "Side by side", caption: "Steadier work, longer box" },
        { value: 1, label: "Crossed", caption: "Shorter box, less plastic" },
      ],
    },
    screwHoles: { kind: "toggle" },
  },
  limits: getMiterBoxParameterLimits,
  dimensions: getMiterBoxDimensions,
  audit: getMiterBoxAuditValue,
  status: getMiterBoxStatusItems,
  scene: {
    body: { create: createMiterBoxGeometry },
    parts: ({ params, config }) =>
      createMiterBoxPreviewParts(params, config).map((part) => ({
        ...part,
        material: part.material === "blade" ? BLADE : part.material,
      })),
    guide: updateMiterBoxGuide,
  },
  camera: {
    fitWidth: true,
    // High enough to see the slots over the work.
    iso: ({ distance }) => [distance * 0.5, -distance * 0.8, distance * 1.05],
  },
  thumbnail: { parts: false },
  legend: {
    name: "Miter box material legend",
    items: [
      { swatch: "wood", label: "Workpiece" },
      { swatch: "blade", label: "Saw blade" },
    ],
  },
  handles: [
    {
      parameter: "boxLength",
      label: "Box length",
      at: (params, config) => {
        const { length, outerWidth, wallThickness, height } = getMiterBoxSpec(params, config);
        return [length / 2, -(outerWidth - wallThickness) / 2, height / 2];
      },
    },
    {
      parameter: "workWidth",
      label: "Work width",
      at: (params, config) => {
        const { outerWidth, height } = getMiterBoxSpec(params, config);
        // Not the actual length, which can grow with the width.
        return [getParam(params, "boxLength") / 2 - 5, -outerWidth / 2, height / 2];
      },
    },
    {
      parameter: "workHeight",
      label: "Work height",
      at: (params, config) => {
        const { outerWidth, wallThickness, height } = getMiterBoxSpec(params, config);
        return [getParam(params, "boxLength") / 2 - 5, -(outerWidth - wallThickness) / 2, height];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${mm("workWidth")}x${mm("workHeight")}-miter-${mm("miterAngle")}-slot-${compactNumber(getMiterBoxSpec(params, config).slotWidth)}.stl`;
    },
    parts: createMiterBoxPartGeometries,
    label: "Export box & blade gauge STLs",
  },
  inspector: {
    notes: {
      title: "How to use",
      items: [
        "Measure the kerf your saw cuts, not the blade: saw a scrap and measure the slot, or measure across the set of the teeth",
        "Print the blade gauge first. Its slots have 0.1 to 0.5 mm of clearance, marked with 1 to 5 notches",
        "Use the tightest slot the saw slides through freely, and enter its clearance as the blade clearance",
        "PLA is fine for occasional cuts. PETG or ASA wears and handles saw heat better",
      ],
      steps: [
        "Screw or clamp the box to the bench.",
        "Push the work against the far wall and hold it there. Shim work that is much narrower than the channel.",
        "Rest the saw in both slots and cut with light, full strokes until it reaches the platform.",
        "Brush sawdust out of the two gutters between cuts.",
      ],
      paragraphs: [
        "Test with two scraps cut at 45°, held together against a square, before cutting real parts.",
      ],
    },
  },
});
