import { Box, Focus, Layers3, Ruler } from "lucide-react";
import { clamp } from "../../appTypes";
import { HoverDiningTableCutList } from "../../components/HoverDiningTableCutList";
import { HoverTableControls } from "../../inspector/HoverTableControls";
import { SegmentedControl } from "../../inspector/SegmentedControl";
import { StructuralAssessment } from "../../inspector/StructureChecks";
import { formatLength } from "../../units";
import {
  definePrint,
  lengths,
  lengthsWith,
  type AssemblyMode,
  type ChoiceOption,
  type InspectorProps,
  type OverlayProps,
  type ParameterSpec,
} from "../definition";
import {
  createHoverDiningTableGeometry,
  getHoverDiningTableAuditValue,
  getHoverDiningTableDimensions,
  getHoverDiningTableParameterLimits,
  getHoverDiningTablePieceCount,
  getHoverDiningTableStructuralAssessment,
  updateHoverDiningTableGuide,
} from "../hoverDiningTable";
import {
  createHoverDiningTableTemplateSegments,
  getHoverDiningTableTemplateSummary,
} from "../hoverDiningTableTemplates";
import {
  getHoverSupportSyncPair,
  getHoverSyncedParameterLimits,
  isHoverCrossbarSyncActive,
  synchronizeHoverCrossbarDimensions,
} from "../hoverSync";
import { getParam } from "../shared";
import type { HoverDiningTableModelDefinition, ModelParams } from "../types";
import { createHardwareParts, createHoverScene } from "./hoverDiningTableScene";
import { getTableFileName, getTableStatus } from "./tables";

type Hover = HoverDiningTableModelDefinition;

const NO_FLOOR_SUPPORT = 2;
const isWave = ({ id }: Hover) => id === "wave-dining-table";

const supportStyle = (name: string, options: ChoiceOption[]): ParameterSpec => ({
  kind: "choice",
  name,
  options,
});

/** Earlier versions had one shared brace, then an upper and a lower one. */
function braceAliases(size: string) {
  const [upper, shared, lower] = ["upperBrace", "xBrace", "lowerBrace"].map(
    (name) => `${name}${size}`,
  );
  return {
    [`topSupport${size}`]: [upper, shared, lower],
    [`bottomSupport${size}`]: [lower, shared, upper],
  };
}

function clampKeys(params: ModelParams, config: Hover, ...keys: string[]) {
  for (const key of keys) {
    const { min, max } = getHoverDiningTableParameterLimits(config, params, key);
    params[key] = clamp(params[key], min, max);
  }
}

/** Keep joined parts consistent after one of them changed. */
function fixUp(
  params: ModelParams,
  { key, current, config }: { key: string; current: ModelParams; config: Hover },
) {
  const next = { ...params };
  if (key === "levelingFeetEnabled" && next.levelingFeetEnabled >= 0.5) {
    clampKeys(next, config, "frameOuterBottomCornerRadius", "levelingFootExtension");
  }
  const pair = isHoverCrossbarSyncActive(next) ? getHoverSupportSyncPair(key) : undefined;
  if (pair) next[pair[0] === key ? pair[1] : pair[0]] = next[key];
  const changed = (candidate: string) =>
    key === candidate || pair?.some((entry) => entry === candidate);

  if (key === "frameSideWidth") {
    next.frameEdgeRoundover = current.frameEdgeRoundover;
    clampKeys(next, config, "frameEdgeRoundover");
  }
  if (changed("topSupportThickness")) {
    next.frameTopRailHeight = Math.max(
      current.frameTopRailHeight,
      next.topSupportThickness,
    );
  }
  if (changed("bottomSupportThickness")) {
    next.frameBottomRailHeight = Math.max(
      current.frameBottomRailHeight,
      next.bottomSupportThickness,
    );
  }
  if (key === "topSupportStyle") clampKeys(next, config, "topSupportEdgeRadius");
  if (key === "bottomSupportStyle") {
    clampKeys(next, config, "bottomSupportEdgeRadius", "bottomSupportTopEdgeRadius");
  }
  return ["syncCrossbarDimensions", "topSupportStyle", "bottomSupportStyle"].includes(key)
    ? synchronizeHoverCrossbarDimensions(config, next)
    : next;
}

function AssemblyPanel({
  assemblyMode,
  onAssemblyModeChange,
  params,
}: InspectorProps<Hover>) {
  return (
    <>
      <SegmentedControl<AssemblyMode>
        name="X-Hover assembly view"
        onChange={onAssemblyModeChange}
        options={[
          { value: "assembled", label: "Assembled", icon: <Box aria-hidden="true" /> },
          { value: "exploded", label: "Exploded", icon: <Layers3 aria-hidden="true" /> },
          { value: "cut-list", label: "Cut list", icon: <Ruler aria-hidden="true" /> },
          { value: "templates", label: "Templates", icon: <Focus aria-hidden="true" /> },
        ]}
        value={assemblyMode}
      />
      <p className="assembly-mode-note">
        Switch between the assembled model, all {getHoverDiningTablePieceCount(params)}{" "}
        pieces, the full-size cut sheet, and routing templates.
      </p>
    </>
  );
}

function TemplateLegend({ config, params, unit }: OverlayProps<Hover>) {
  const { plateLength, templates, thickness } = getHoverDiningTableTemplateSummary(
    params,
    config,
  );
  const stile =
    getParam(params, "endFrameStyle") >= 0.5 ? "Full-height leg" : "Vertical stile";
  const kinds = {
    "top-rail": { swatch: "rail", name: "Top rail · B1", mirror: "by end" },
    "bottom-rail": { swatch: "bottom-rail", name: "Bottom rail · B2", mirror: "by end" },
    "vertical-stile": { swatch: "stile", name: `${stile} · B3`, mirror: "left/right" },
  };
  return (
    <aside className="hover-template-legend" aria-label="Routing template summary">
      {templates.map(({ kind, segmentCount }) => (
        <div key={kind}>
          <span className={`template-swatch ${kinds[kind].swatch}`} aria-hidden="true" />
          <strong>{kinds[kind].name}</strong>
          <span>
            {segmentCount} plates · mirror {kinds[kind].mirror}
          </span>
        </div>
      ))}
      <p>
        {formatLength(thickness, unit)} thick · {formatLength(plateLength, unit)} usable
        plate · full-size STL export
      </p>
    </aside>
  );
}

function Overlay(props: OverlayProps<Hover>) {
  const { assemblyMode, config, params, unit } = props;
  if (assemblyMode === "cut-list") {
    return <HoverDiningTableCutList model={config} params={params} unit={unit} />;
  }
  return assemblyMode === "templates" ? <TemplateLegend {...props} /> : null;
}

function modeStatus({ assemblyMode, config, params }: OverlayProps<Hover>) {
  const pieces = `${getHoverDiningTablePieceCount(params)} pieces`;
  if (assemblyMode === "exploded") return [`Exploded · ${pieces}`];
  if (assemblyMode === "cut-list") return [`Cut list · full-size · ${pieces}`];
  if (assemblyMode !== "templates") return [];
  const codes = { "top-rail": "B1", "bottom-rail": "B2", "vertical-stile": "B3" };
  const profiles = getHoverDiningTableTemplateSummary(params, config).templates.map(
    ({ kind }) => codes[kind],
  );
  return [`Routing templates · exact ${profiles.join(" + ")} profiles · segmented STLs`];
}

export const hoverDiningTable = definePrint<Hover>({
  viewer: "hover-dining-table-v1",
  parameters: {
    mockScale: { kind: "scale" },
    topEdgeTension: { kind: "curve" },
    frameOuterRailCurveTension: { kind: "curve" },
    frameOuterStileCurveTension: { kind: "curve" },
    frameInnerRailCurveTension: { kind: "curve" },
    frameInnerStileCurveTension: { kind: "curve" },
    endFrameStyle: { kind: "toggle" },
    levelingFeetEnabled: { kind: "toggle" },
    syncCrossbarDimensions: { kind: "toggle" },
    topSupportStyle: supportStyle("Top support style", [
      { value: 0, label: "Cross bars (X)" },
      { value: 1, label: "Original stretchers" },
    ]),
    bottomSupportStyle: supportStyle("Bottom support style", [
      { value: 0, label: "Cross bars (X)" },
      { value: 1, label: "Single center board" },
      { value: NO_FLOOR_SUPPORT, label: "None" },
    ]),
    ...lengths(
      "tableLength",
      "tableWidth",
      "overallHeight",
      "topThickness",
      "topEdgeRoll",
      "topPlanCornerRadius",
      "topEndFaceRoundover",
      "sideOverhang",
      "endOverhang",
      "channelSideInset",
      "channelWidth",
      "channelDepth",
      "channelWallThickness",
      "frameDepth",
      "frameSideWidth",
      "frameBottomRailHeight",
      "frameTopRailHeight",
      "frameBottomSpread",
      "frameOuterTopCornerRadius",
      "frameOuterBottomCornerRadius",
      "frameInnerTopCornerRadius",
      "frameInnerBottomCornerRadius",
      "frameEdgeRoundover",
      "levelingFootPadDiameter",
      "levelingFootPadThickness",
      "levelingFootRodDiameter",
      "levelingFootRodLength",
      "levelingFootExtension",
      "topSupportWidth",
      "topSupportThickness",
      "topSupportEndpointInset",
      "topSupportEdgeRadius",
      "cornerBraceReach",
      "bottomSupportWidth",
      "bottomSupportThickness",
      "bottomSupportEndpointInset",
      "bottomSupportEdgeRadius",
      "bottomSupportTopEdgeRadius",
      "templateThickness",
      "templatePlateLength",
      "templateDovetailDepth",
    ),
    ...lengthsWith(
      { fine: true },
      "channelEndClearance",
      "halfLapClearance",
      "templateJointClearance",
    ),
  },
  precision: 1,
  settlePasses: { load: 2, change: 0 },
  limits: getHoverDiningTableParameterLimits,
  editLimits: getHoverSyncedParameterLimits,
  adjust: (value, { key, config }) =>
    isWave(config) && key === "bottomSupportStyle" ? NO_FLOOR_SUPPORT : value,
  afterChange: fixUp,
  beforeLoad: (params, config) =>
    isWave(config) ? { ...params, bottomSupportStyle: NO_FLOOR_SUPPORT } : params,
  afterLoad: (params, config) => synchronizeHoverCrossbarDimensions(config, params),
  link: {
    aliases: {
      frameOuterTopCornerRadius: ["frameOuterCornerRadius"],
      frameOuterBottomCornerRadius: ["frameOuterCornerRadius"],
      frameInnerTopCornerRadius: ["frameInnerCornerRadius"],
      frameInnerBottomCornerRadius: ["frameInnerCornerRadius"],
      frameOuterRailCurveTension: ["frameOuterCurveTension"],
      frameOuterStileCurveTension: ["frameOuterCurveTension"],
      frameInnerRailCurveTension: ["frameInnerCurveTension"],
      frameInnerStileCurveTension: ["frameInnerCurveTension"],
      ...braceAliases("Width"),
      ...braceAliases("Thickness"),
      ...braceAliases("EndpointInset"),
      ...braceAliases("EdgeRadius"),
    },
    // The first base design. Its values have no equivalent now.
    extraKeys: [
      "hoverGap",
      "stretcherHeight",
      "stretcherThickness",
      "stretcherEdgeRadius",
      "supportPadLength",
      "supportPadWidth",
    ],
  },
  dimensions: getHoverDiningTableDimensions,
  audit: getHoverDiningTableAuditValue,
  status: getTableStatus,
  viewerStatus: (props) => ({ after: modeStatus(props) }),
  scene: {
    body: { create: createHoverDiningTableGeometry },
    placeBody: ({ assemblyMode }) => ({
      visible: !["exploded", "cut-list", "templates"].includes(assemblyMode),
    }),
    parts: createHoverScene,
    materials: {
      body: { color: "#ffffff", texture: "oak", roughness: 0.62, metalness: 0 },
    },
    seeThrough: ["body", "metal"],
    guide: updateHoverDiningTableGuide,
    original: { toggle: false, draw: false },
  },
  camera: { minDistance: 80 },
  thumbnail: { body: () => ({ color: "#b9824f", roughness: 0.72, metalness: 0 }) },
  Overlay,
  hideReviewIn: ["cut-list", "templates"],
  initialAssemblyMode: "assembled",
  export: {
    fileName: getTableFileName,
    combined: ({ body, params }) => [{ geometry: body }, ...createHardwareParts(params)],
    extras: [
      {
        label: "Export routing-template STL set",
        files: ({ params, config }) =>
          createHoverDiningTableTemplateSegments(params, config, 1).map(
            ({ fileName, geometry }) => ({ fileName, meshes: [{ geometry }] }),
          ),
      },
    ],
  },
  inspector: { Controls: HoverTableControls },
  furniture: {
    Checks: ({ params, unit }) => (
      <StructuralAssessment
        assessment={getHoverDiningTableStructuralAssessment(params)}
        assessmentModel="hover-dining-table"
        unit={unit}
      />
    ),
    Assembly: AssemblyPanel,
  },
});
