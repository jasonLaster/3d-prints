import type { Object3D } from "three";
import { formatLength } from "../../units";
import { definePrint, lengths } from "../definition";
import {
  createRouterTenonJigBaseGeometry,
  createRouterTenonJigPartGeometries,
  createRouterTenonJigPreviewParts,
  getRouterTenonJigAuditValue,
  getRouterTenonJigDimensions,
  getRouterTenonJigParameterLimits,
  getRouterTenonJigSpec,
  updateRouterTenonJigGuide,
} from "../routerTenonJig";
import { getParam } from "../shared";
import type { ModelParams, RouterTenonJigModelDefinition } from "../types";
import { compactNumber } from "./shared";

const tenonShoulder = (params: ModelParams) =>
  getParam(params, "baseThickness") - getParam(params, "tenonLength");
/** Halfway up the tenon. */
const tenonMiddle = (params: ModelParams) =>
  getParam(params, "baseThickness") - getParam(params, "tenonLength") / 2;

export const routerTenonJig = definePrint<RouterTenonJigModelDefinition>({
  viewer: "router-tenon-jig-v1",
  parameters: {
    activeGuidePair: {
      kind: "choice",
      title: "Assembly setup",
      name: "Active tenon guide pair",
      options: [
        { value: 0, label: "Width pass", caption: "Cheek guides" },
        { value: 1, label: "Thickness pass", caption: "Edge guides" },
      ],
      hint: "Install only the selected opposing pair; both screws in each guide must be tight before routing.",
      linkedAsLength: true,
    },
    ...lengths(
      "tenonThickness",
      "tenonWidth",
      "tenonLength",
      "routerCutterDiameter",
      "guideBearingDiameter",
      "tenonAllowance",
      "workpieceWidth",
      "workpieceThickness",
      "baseThickness",
      "guidePlateThickness",
      "insertPocketDiameter",
      "insertDepth",
      "knobScrewLength",
      "routerBaseDiameter",
    ),
  },
  presets: {
    title: "Common tenons · T × W × L",
    name: "Common tenon presets",
    hint: "Quick starting points. Measure the bearing and cutter, then confirm both guide levels and the depth stop with a scrap cut.",
    items: ({ presets }) =>
      presets.map(({ label, tenonThickness, tenonWidth, tenonLength }) => ({
        label,
        caption: "T × W × L",
        values: { tenonThickness, tenonWidth, tenonLength },
      })),
  },
  limits: getRouterTenonJigParameterLimits,
  dimensions: getRouterTenonJigDimensions,
  audit: getRouterTenonJigAuditValue,
  status: (params, unit) => {
    const size = (key: string) => formatLength(getParam(params, key), unit);
    return [
      `Tenon ${size("tenonThickness")} T × ${size("tenonWidth")} W × ${size("tenonLength")} L`,
      `Bearing bit ${size("routerCutterDiameter")} cutter / ${size("guideBearingDiameter")} bearing`,
      `Stock ${size("workpieceWidth")} × ${size("workpieceThickness")}`,
      `${getParam(params, "activeGuidePair") >= 0.5 ? "Thickness / edge" : "Width / cheek"} guide pair`,
      "M5 heat-set inserts × 8",
    ];
  },
  viewerStatus: ({ params, unit }) => ({
    before: [
      `Auxiliary sub-base stand-in ${formatLength(getParam(params, "routerBaseDiameter"), unit)} Ø · preview only`,
    ],
  }),
  scene: {
    body: { create: createRouterTenonJigBaseGeometry },
    parts: ({ params, config }) => createRouterTenonJigPreviewParts(params, config),
    partMaterials: { printed: "body", tenon: "workpiece" },
    guide: updateRouterTenonJigGuide,
  },
  handles: [
    {
      parameter: "tenonWidth",
      label: "Tenon width",
      at: (params) => [getParam(params, "tenonWidth") / 2, 0, tenonMiddle(params)],
    },
    {
      parameter: "tenonThickness",
      label: "Tenon thickness",
      at: (params) => [0, -getParam(params, "tenonThickness") / 2, tenonMiddle(params)],
    },
    {
      parameter: "tenonLength",
      label: "Tenon length",
      at: (params) => [
        -getParam(params, "workpieceWidth") / 2,
        -getParam(params, "workpieceThickness") / 2,
        tenonShoulder(params),
      ],
    },
    {
      parameter: "workpieceWidth",
      label: "Workpiece width",
      at: (params) => [getParam(params, "workpieceWidth") / 2, 0, tenonShoulder(params) - 70],
    },
    {
      parameter: "workpieceThickness",
      label: "Workpiece thickness",
      at: (params) => [0, -getParam(params, "workpieceThickness") / 2, tenonShoulder(params) - 40],
    },
  ],
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${size("tenonThickness")}x${size("tenonWidth")}x${size("tenonLength")}-cutter-${size("routerCutterDiameter")}-bearing-${size("guideBearingDiameter")}.stl`;
    },
    parts: createRouterTenonJigPartGeometries,
    combined: ({ body, params, config }) => {
      const spec = getRouterTenonJigSpec(params, config);
      const [base, ...guides] = createRouterTenonJigPartGeometries(params, config);
      base.geometry.dispose();
      const y = spec.baseWidth / 2 + spec.cheekPlateWidth / 2 + 10;
      return [
        { geometry: body },
        ...guides.map(({ geometry }, index) => ({
          geometry,
          place: (mesh: Object3D) => mesh.position.set((index - 1.5) * 120, y, 0),
        })),
      ];
    },
    label: "Export 5 individual STLs",
  },
  inspector: {
    notes: {
      title: "Print set & hardware",
      items: [
        "1 base-bridge STL",
        "2 individual cheek-guide STLs",
        "2 individual edge-guide STLs",
        "8 M5 heat-set inserts",
        "8 M5 × 16 mm knob screws + 16 mm washers at the defaults",
      ],
      paragraphs: [
        "Install one opposing guide pair in the recessed floor; its top seats flush with the raised platform. Use both screws in every guide. The 150 mm auxiliary sub-base, router, bit, depth-stop band, hardware, and sample stock are preview-only. Measure your actual sub-base and screw stack, clamp the setup, and prove it with shallow passes on scrap.",
      ],
    },
  },
});
