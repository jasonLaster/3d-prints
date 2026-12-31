import type { BufferGeometry, Object3D } from "three";
import { OriginalOverlayToggle, ScaleControl } from "../../inspector/controls";
import { ParameterControls } from "../../inspector/ParameterControls";
import { StructuralAssessment } from "../../inspector/StructureChecks";
import {
  definePrint,
  lengths,
  lengthsWith,
  type ExportMesh,
  type InspectorProps,
} from "../definition";
import {
  createDiningTableHardwareGeometries,
  createDiningTableWoodGeometry,
  getDiningTableAuditValue,
  getDiningTableDimensions,
  getDiningTableParameterLimits,
  getDiningTableStructuralAssessment,
  updateDiningTableGuide,
} from "../diningTable";
import { getParam } from "../shared";
import type { DiningTableModelDefinition, ModelParams } from "../types";
import { getTableFileName, getTableStatus } from "./tables";

const isOff = (key: string) => (params: ModelParams) =>
  Number.isFinite(params[key]) && params[key] < 0.5;

/** The Whisperer without feet is all wood. Other tables print in two colors. */
const hasHardware = (params: ModelParams, { id }: DiningTableModelDefinition) =>
  id !== "whisperer" || getParam(params, "levelingFeetEnabled") >= 0.5;

/** Tabletop down on the bed, so it needs no supports. */
const upsideDown =
  (params: ModelParams) =>
  (geometry: BufferGeometry): ExportMesh => ({
    geometry,
    place: (mesh: Object3D) => {
      mesh.rotation.x = Math.PI;
      mesh.position.z = getDiningTableDimensions(params).height;
    },
  });

function hardwareParts(params: ModelParams) {
  const { plates, channels, feet } = createDiningTableHardwareGeometries(params);
  return Object.entries({ plate: plates, channel: channels, "leveling-foot": feet }).flatMap(
    ([name, geometries]) =>
      geometries.map((geometry, index) => ({
        key: `${name}-${index + 1}`,
        geometry,
        material: "metal",
      })),
  );
}

function DiningControls(props: InspectorProps<DiningTableModelDefinition>) {
  const { config, onChange, params } = props;
  const toggle = (key: string, label: string, hint?: { on: string; off: string }) => {
    if (!Number.isFinite(params[key])) return null;
    const checked = params[key] >= 0.5;
    return (
      <div className={hint ? "gridfinity-option" : undefined}>
        <OriginalOverlayToggle
          checked={checked}
          label={label}
          onChange={(next) => onChange(key, next ? 1 : 0)}
        />
        {hint ? <small>{checked ? hint.on : hint.off}</small> : null}
      </div>
    );
  };
  return (
    <>
      <ScaleControl
        limits={getDiningTableParameterLimits(config, params, "mockScale")}
        onChange={(value) => onChange("mockScale", value)}
        value={getParam(params, "mockScale")}
      />
      {config.id === "whisperer"
        ? toggle("levelingFeetEnabled", "Use independent leveling feet")
        : null}
      {toggle("legGrooveEnabled", "Post-top groove / rabbet", {
        on: "The recessed band meets a rounded lower shoulder below the tabletop.",
        off: "The top roundover returns to the post edge with no recessed band.",
      })}
      {toggle("levelingFeetEnabled", "Independent leg leveling", {
        on: "Four threaded feet adjust independently while the tabletop height stays fixed.",
        off: "Wood posts contact the floor directly.",
      })}
      <ParameterControls {...props} definition={diningTable} />
    </>
  );
}

export const diningTable = definePrint<DiningTableModelDefinition>({
  viewer: "dining-table-v1",
  parameters: {
    // Shown above the list by DiningControls.
    mockScale: { kind: "scale", hidden: true },
    legGrooveEnabled: { kind: "toggle", hidden: true },
    levelingFeetEnabled: { kind: "toggle", hidden: true },
    ...lengthsWith({ hidden: isOff("legGrooveEnabled") }, "legGrooveHeight", "legGrooveDepth"),
    ...lengthsWith(
      { hidden: isOff("levelingFeetEnabled") },
      "levelingFootPadDiameter",
      "levelingFootPadThickness",
      "levelingFootRodDiameter",
      "levelingFootRodLength",
      "levelingFootExtensionLeftFront",
      "levelingFootExtensionLeftRear",
      "levelingFootExtensionRightFront",
      "levelingFootExtensionRightRear",
    ),
    ...lengths(
      "tableLength",
      "tableWidth",
      "overallHeight",
      "topThickness",
      "topEdgeThickness",
      "undersideBevelInset",
      "tabletopCornerRadius",
      "topRoundoverRadius",
      "bottomRoundoverRadius",
      "legSize",
      "legCornerRadius",
      "legOuterCornerRadius",
      "legEdgeInset",
      "legTopRoundoverRadius",
      "legBottomRoundoverRadius",
      "legTopWidth",
      "legFootWidth",
      "legThickness",
      "legFootChamfer",
      "levelingFootExtension",
      "plateSize",
      "plateThickness",
      "plateEdgeInset",
      "channelPosition1",
      "channelPosition2",
      "channelPosition3",
      "channelLength",
      "channelWidth",
      "channelDepth",
      "longApronLength",
      "longApronHeight",
      "sideApronLength",
      "sideApronHeight",
      "apronThickness",
      "apronSetback",
    ),
  },
  precision: 1,
  settlePasses: { load: 0, change: 0 },
  // Parameters of earlier versions.
  link: { extraKeys: ["revealOffset", "revealHeight", "revealDepth"] },
  limits: getDiningTableParameterLimits,
  afterChange: (params, { key, config }) => {
    if (config.id !== "whisperer" || key !== "levelingFeetEnabled") return params;
    if (params.levelingFeetEnabled < 0.5) return params;
    const next = { ...params };
    for (const footKey of [
      "levelingFootPadThickness",
      "levelingFootRodDiameter",
      "levelingFootExtension",
      "levelingFootRodLength",
      "levelingFootExtension",
    ]) {
      const { min, max } = getDiningTableParameterLimits(config, next, footKey);
      next[footKey] = Math.min(max, Math.max(min, next[footKey]));
    }
    return next;
  },
  dimensions: getDiningTableDimensions,
  audit: getDiningTableAuditValue,
  status: getTableStatus,
  scene: {
    body: { create: createDiningTableWoodGeometry },
    parts: ({ params }) => hardwareParts(params),
    materials: {
      body: { color: "#ffffff", texture: "oak", roughness: 0.72, metalness: 0 },
    },
    seeThrough: ["body", "metal"],
    guide: updateDiningTableGuide,
    original: { toggle: false, draw: false },
  },
  camera: {
    minDistance: 80,
    topDistance: ({ distance }) => distance * 1.05,
    bottomDistance: ({ distance }) => distance * 1.05,
  },
  thumbnail: {
    body: ({ id }) =>
      id === "dining-table"
        ? { color: "#b9824f", roughness: 0.72, metalness: 0 }
        : undefined,
  },
  export: {
    fileName: getTableFileName,
    combined: ({ body, params }) => [upsideDown(params)(body)],
    primary: ({ baseName, body, config, params }) => {
      const flip = upsideDown(params);
      if (!hasHardware(params, config)) {
        return [{ fileName: `${baseName}.stl`, meshes: [flip(body)] }];
      }
      return [
        { fileName: `${baseName}-support-free-wood-color-1.stl`, meshes: [flip(body)] },
        {
          fileName: `${baseName}-support-free-hardware-color-2.stl`,
          meshes: hardwareParts(params).map(({ geometry }) => flip(geometry)),
        },
      ];
    },
    label: (params, config) =>
      hasHardware(params, config) ? "Export two-color STLs" : "Export",
  },
  inspector: { Controls: DiningControls },
  furniture: {
    Checks: ({ config, params, unit }) => (
      <StructuralAssessment
        assessment={getDiningTableStructuralAssessment(params)}
        assessmentModel={config.id === "whisperer" ? "whisperer" : "dining-table"}
        unit={unit}
      />
    ),
  },
});
