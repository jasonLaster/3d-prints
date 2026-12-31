import type { Object3D } from "three";
import { formatLength } from "../../units";
import { definePrint, lengths } from "../definition";
import {
  createRouterMortiseJigGuideGeometry,
  createRouterMortiseJigPartGeometries,
  createRouterMortiseJigPreviewParts,
  getRouterMortiseJigAuditValue,
  getRouterMortiseJigDimensions,
  getRouterMortiseJigGeometry,
  getRouterMortiseJigParameterLimits,
  getRouterMortiseJigSpec,
  updateRouterMortiseJigGuide,
} from "../routerMortiseJigPhoto";
import { getParam } from "../shared";
import type { ModelParams, RouterMortiseJigModelDefinition } from "../types";
import { compactNumber } from "./shared";

const isCentering = (params: ModelParams) => getParam(params, "assemblyView") >= 1.5;

const SETUPS = ["Main jig", "Positioning bridge", "Centering fixture"];

export const routerMortiseJig = definePrint<RouterMortiseJigModelDefinition>({
  viewer: "router-mortise-jig-v1",
  parameters: {
    assemblyView: {
      kind: "choice",
      style: "segmented",
      name: "Mortise jig assembly setup",
      options: [
        { value: 0, label: "Main jig" },
        { value: 1, label: "Positioning" },
        { value: 2, label: "Centering" },
      ],
      hint: "Inspect the photographed main frame, positioning bridge, and vertical centering fixture.",
      linkedAsLength: true,
    },
    ...lengths(
      "mortiseWidth",
      "mortiseLength",
      "routerBitDiameter",
      "guideBushingDiameter",
      "templateWiggle",
      "workpieceWidth",
      "stockThickness",
      "workpieceWiggle",
      "railGap",
      "plateThickness",
      "stopThickness",
      "jawDepth",
      "insertPocketDiameter",
      "insertDepth",
      "railScrewLength",
      "stopScrewLength",
      "routerBaseDiameter",
    ),
  },
  presets: {
    title: "Common mortises",
    name: "Common mortise presets",
    hint: "Quick starting points. Confirm the cutter, guide bushing, and a scrap cut before routing the workpiece.",
    items: ({ presets }) =>
      presets.map(({ label, mortiseWidth, mortiseLength, routerBitDiameter }) => ({
        label,
        caption: `${routerBitDiameter} mm cutter`,
        values: { mortiseWidth, mortiseLength, routerBitDiameter },
      })),
  },
  limits: getRouterMortiseJigParameterLimits,
  dimensions: getRouterMortiseJigDimensions,
  audit: getRouterMortiseJigAuditValue,
  status: (params, unit) => {
    const width = getParam(params, "mortiseWidth");
    const length = getParam(params, "mortiseLength");
    const guideOffset = (size: number) =>
      size +
      getParam(params, "guideBushingDiameter") -
      getParam(params, "routerBitDiameter") +
      getParam(params, "templateWiggle");
    return [
      `Mortise ${formatLength(width, unit)} × ${formatLength(length, unit)}`,
      `Opening ${formatLength(guideOffset(width), unit)} × ${formatLength(guideOffset(length), unit)}`,
      `Stock ${formatLength(getParam(params, "workpieceWidth"), unit)}`,
      SETUPS[Math.round(getParam(params, "assemblyView"))],
      "M5 heat-set inserts × 12",
    ];
  },
  viewerStatus: ({ params, unit }) => ({
    before: [
      `Router base stand-in ${formatLength(getParam(params, "routerBaseDiameter"), unit)} Ø · preview only`,
    ],
  }),
  scene: {
    body: { create: createRouterMortiseJigGuideGeometry },
    parts: ({ params, config }) => createRouterMortiseJigPreviewParts(params, config),
    partMaterials: { printed: "body", "printed-accent": "wood", knob: "accent" },
    materials: { body: { color: "#eee5d2" } },
    guide: updateRouterMortiseJigGuide,
  },
  thumbnail: {
    body: () => ({ color: "#eee5d2" }),
    partMaterial: (material) =>
      ({ "printed-accent": "workpiece", knob: "metal" } as const)[material],
  },
  handles: [
    {
      parameter: "workpieceWidth",
      label: "Workpiece width",
      at: (params, config) => {
        const geometry = getRouterMortiseJigGeometry(config);
        const front = -getParam(params, "workpieceWidth") / 2;
        // The centering fixture holds the workpiece upright.
        return isCentering(params)
          ? [0, front, geometry.centeringBaseThickness + 110]
          : [geometry.workpiecePreviewLength / 2, front, -getParam(params, "stockThickness") / 2];
      },
    },
    {
      parameter: "jawDepth",
      label: "Fence depth",
      when: (params) => !isCentering(params),
      at: (params, config) => {
        const { jawCenterY, jawDepth, jawLength } = getRouterMortiseJigSpec(params, config);
        return [jawLength / 2, -jawCenterY, -jawDepth];
      },
    },
    {
      parameter: "plateThickness",
      label: "Rail thickness",
      when: (params) => !isCentering(params),
      at: (params, config) => {
        const { overallWidth, railThickness } = getRouterMortiseJigSpec(params, config);
        return [20, -overallWidth / 2, railThickness];
      },
    },
    {
      parameter: "stopThickness",
      label: "Stop thickness",
      when: (params) => !isCentering(params),
      at: (params, config) => {
        const { railLength, railThickness, stopThickness } = getRouterMortiseJigSpec(params, config);
        const { stopLength, stopWidth } = getRouterMortiseJigGeometry(config);
        return [stopWidth / 2 + 5 - railLength / 2, -stopLength / 2, railThickness + stopThickness];
      },
    },
    {
      parameter: "railGap",
      label: "Router opening",
      when: (params) => !isCentering(params),
      at: (params, config) => {
        const { railGap, railThickness } = getRouterMortiseJigSpec(params, config);
        return [-40, -railGap / 2, railThickness];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${size("mortiseWidth")}x${size("mortiseLength")}-bit-${size("routerBitDiameter")}-bushing-${size("guideBushingDiameter")}-stock-${size("workpieceWidth")}.stl`;
    },
    parts: createRouterMortiseJigPartGeometries,
    combined: ({ body, params, config }) => [
      { geometry: body },
      ...createRouterMortiseJigPartGeometries(params, config).map(
        ({ geometry }, index) => ({
          geometry,
          place: (mesh: Object3D) =>
            mesh.position.set((index % 5) * 285, Math.floor(index / 5) * 245, 0),
        }),
      ),
    ],
    label: "Export 10 individual STLs",
  },
  inspector: {
    notes: {
      title: "Print set & hardware",
      items: [
        "2 deck-rail STLs + 2 cross-stop STLs",
        "2 under-deck fence-jaw STLs",
        "1 positioning-bridge STL",
        "1 centering-base STL + 2 centering-fence STLs",
        "12 M5 heat-set inserts",
        "8 M5 × 18 mm rail/centering screws + 4 M5 × 16 mm stop screws with 32 mm washers",
      ],
      paragraphs: [
        "Match screw length to thickness changes. Router, bushing, cutter, knobs, washers, screws, clamps, and sample stock are preview-only. Test all three setups on scrap and use shallow passes.",
      ],
    },
  },
});
