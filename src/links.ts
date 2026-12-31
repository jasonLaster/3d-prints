import {
  DRILL_BIT_PARAMETER_KEYS,
  getDrillBitDiameters,
  getDefaultParams,
  getParameterLimits,
  isDrillBitDiameterKey,
  snapGridfinityDimension,
  type LengthUnit,
  type ModelDefinition,
  type ModelParameter,
  type ModelParams,
} from "./models";
import type { ModelConfig, ParameterSpec, PrintDefinition } from "./models/definition";
import { openParams } from "./models/parameters";
import {
  findDefinitionByModelId,
  findPrintDefinition,
  PRINT_REGISTRY,
} from "./models/registry";
import type { NumberLimits } from "./models/types";
import {
  formatLengthNumber,
  fromUnit,
  isLengthUnit,
  parseLengthInput,
  toUnit,
} from "./units";
import { clamp } from "./appTypes";
import { synchronizeHoverCrossbarDimensions } from "./models/hoverSync";

export const DRILL_BIT_PARAMETER_KEY_SET = new Set<string>(
  DRILL_BIT_PARAMETER_KEYS,
);

export const DEFAULT_LENGTH_UNIT: LengthUnit = "in";

export const PARAM_QUERY_KEYS = [
  "bladeSide",
  "legLength",
  "flangeHeight",
  "flangeThickness",
  "ribThickness",
  "ribProtrusion",
  "fenceHoleHeight",
  "fitClearance",
  "washerDiameter",
  "plywoodThickness",
  "variant",
  "previewMode",
  "padWidth",
  "padHeight",
  "padThickness",
  "legWidth",
  "legDepth",
  "keyholeSlotWidth",
  "keyholeDepth",
  "rimThickness",
  "wideOpeningDiameter",
  "openingCenterDrop",
  "screwHeadDiameter",
  "screwShankDiameter",
  "screwHeadThickness",
  "wallGap",
  "clearance",
  "tapeThickness",
  "bumpDiameter",
  "bumpHeight",

  "height",
  "diameter",
  "tubeDiameter",
  "tubeLength",
  "boxWidth",
  "boxLength",
  "notchHeight",
  "notchWidth",
  "notchLength",
  "cutoutWidth",
  "cutoutLength",
  "cutoutRotation",
  "firstDiameter",
  "increment",
  "tubeHeight",
  "boreDiameter",
  "bits",
  "bitCount",
  "bitClearance",
  "bitSpacing",
  "edgeMargin",
  "holderHeight",
  "holeDepth",
  "cornerRadius",
  "edgeBevel",
  ...DRILL_BIT_PARAMETER_KEYS,
  "knobDiameter",
  "handleHeight",
  "lobeCount",
  "lobeDepth",
  "lobeRadius",
  "handleRoundover",
  "guardBaseDiameter",
  "guardTopDiameter",
  "guardHeight",
  "boltDiameter",
  "boltClearance",
  "nutAcrossFlats",
  "nutClearance",
  "nutPocketDepth",
  "nutLeadIn",
  "miterSlotWidth",
  "runningClearance",
  "mortiseWidth",
  "mortiseLength",
  "routerBitDiameter",
  "guideBushingDiameter",
  "templateWiggle",
  "workpieceWidth",
  "stockThickness",
  "workpieceWiggle",
  "jawDepth",
  "insertPocketDiameter",
  "insertDepth",
  "assemblyView",
  "railGap",
  "plateThickness",
  "stopThickness",
  "railScrewLength",
  "stopScrewLength",
  "routerBaseDiameter",
  "tenonThickness",
  "tenonWidth",
  "tenonLength",
  "routerCutterDiameter",
  "guideBearingDiameter",
  "tenonAllowance",
  "workpieceThickness",
  "activeGuidePair",
  "baseThickness",
  "guidePlateThickness",
  "knobScrewLength",
  "baseWidth",
  "baseDepth",
  "fenceWidth",
  "fenceHeight",
  "fenceThickness",
  "fencePosition",
  "bladeKerf",
  "bracketSpacing",
  "bracketWidth",
  "bracketDepth",
  "bracketGussetDepth",
  "lockBoltDiameter",
  "lockBoltLength",
  "baseInsertDiameter",
  "baseInsertDepth",
  "boardBoltDiameter",
  "boardBoltLength",
  "mockScale",
  "tableLength",
  "tableWidth",
  "overallHeight",
  "topThickness",
  "topEdgeThickness",
  "undersideBevelInset",
  "legTopWidth",
  "legFootWidth",
  "legThickness",
  "legFootChamfer",
  "longApronLength",
  "longApronHeight",
  "sideApronLength",
  "sideApronHeight",
  "apronThickness",
  "apronSetback",
  "tabletopCornerRadius",
  "topRoundoverRadius",
  "bottomRoundoverRadius",
  "legSize",
  "legCornerRadius",
  "legOuterCornerRadius",
  "legEdgeInset",
  "legGrooveEnabled",
  "legGrooveHeight",
  "legGrooveDepth",
  "revealOffset",
  "revealHeight",
  "revealDepth",
  "legTopRoundoverRadius",
  "legBottomRoundoverRadius",
  "plateSize",
  "plateThickness",
  "plateEdgeInset",
  "channelPosition1",
  "channelPosition2",
  "channelPosition3",
  "channelLength",
  "channelWidth",
  "channelDepth",
  "topEdgeRoll",
  "topEdgeTension",
  "topPlanCornerRadius",
  "topEndFaceRoundover",
  "sideOverhang",
  "endOverhang",
  "endFrameStyle",
  "frameDepth",
  "frameSideWidth",
  "frameBottomRailHeight",
  "frameTopRailHeight",
  "frameBottomSpread",
  "frameOuterTopCornerRadius",
  "frameOuterBottomCornerRadius",
  "frameInnerTopCornerRadius",
  "frameInnerBottomCornerRadius",
  "frameOuterRailCurveTension",
  "frameOuterStileCurveTension",
  "frameInnerRailCurveTension",
  "frameInnerStileCurveTension",
  "levelingFeetEnabled",
  "levelingFootPadDiameter",
  "levelingFootPadThickness",
  "levelingFootRodDiameter",
  "levelingFootRodLength",
  "levelingFootExtension",
  "levelingFootExtensionLeftFront",
  "levelingFootExtensionLeftRear",
  "levelingFootExtensionRightFront",
  "levelingFootExtensionRightRear",
  "topSupportStyle",
  "bottomSupportStyle",
  "syncCrossbarDimensions",
  "topSupportWidth",
  "topSupportThickness",
  "topSupportEndpointInset",
  "topSupportEdgeRadius",
  "bottomSupportWidth",
  "bottomSupportThickness",
  "bottomSupportEndpointInset",
  "bottomSupportEdgeRadius",
  "bottomSupportTopEdgeRadius",
  // Legacy shared/split support keys are retained only for URL migration.
  "xBraceWidth",
  "xBraceThickness",
  "xBraceEndpointInset",
  "xBraceEdgeRadius",
  // Retain the former shared-radius and split-brace keys so old links migrate
  // once and are then removed when the canonical state is written.
  "frameOuterCornerRadius",
  "frameInnerCornerRadius",
  "frameOuterCurveTension",
  "frameInnerCurveTension",
  "frameEdgeRoundover",
  "upperBraceWidth",
  "upperBraceThickness",
  "upperBraceEndpointInset",
  "upperBraceEdgeRadius",
  "lowerBraceWidth",
  "lowerBraceThickness",
  "lowerBraceEndpointInset",
  "lowerBraceEdgeRadius",
  "halfLapClearance",
  "templateThickness",
  "templatePlateLength",
  "templateDovetailDepth",
  "templateJointClearance",
  // Retain superseded base keys so older shared URLs are cleaned on load.
  "hoverGap",
  "stretcherHeight",
  "stretcherThickness",
  "stretcherEdgeRadius",
  "supportPadLength",
  "supportPadWidth",
  "length",
  "width",
  "floorThickness",
  "ribRelief",
  "rotation",
];

export const ANGLE_PARAM_KEYS = new Set(["rotation", "cutoutRotation"]);

export const SCALAR_PARAM_KEYS = new Set([
  "bladeSide",
  "variant",
  "previewMode",
  "bitCount",
  "lobeCount",
  "dividerCount",
  "gridfinityCompatible",
  "legGrooveEnabled",
  "mockScale",
  "topEdgeTension",
  "frameOuterRailCurveTension",
  "frameOuterStileCurveTension",
  "frameInnerRailCurveTension",
  "frameInnerStileCurveTension",
  "endFrameStyle",
  "topSupportStyle",
  "bottomSupportStyle",
  "syncCrossbarDimensions",
  "levelingFeetEnabled",
]);

export const CURVE_PARAM_KEYS = new Set([
  "topEdgeTension",
  "frameOuterRailCurveTension",
  "frameOuterStileCurveTension",
  "frameInnerRailCurveTension",
  "frameInnerStileCurveTension",
]);

export const OPTION_PARAM_KEYS = new Set([
  "assemblyView",
  "bladeSide",
  "bitCount",
  "gridfinityCompatible",
  "legGrooveEnabled",
  "endFrameStyle",
  "syncCrossbarDimensions",
  "levelingFeetEnabled",
]);

export const LEG_GROOVE_PARAM_KEYS = new Set([
  "legGrooveHeight",
  "legGrooveDepth",
]);

export const PLATE_LEVELING_FOOT_PARAM_KEYS = new Set([
  "levelingFootPadDiameter",
  "levelingFootPadThickness",
  "levelingFootRodDiameter",
  "levelingFootRodLength",
  "levelingFootExtensionLeftFront",
  "levelingFootExtensionLeftRear",
  "levelingFootExtensionRightFront",
  "levelingFootExtensionRightRear",
]);

export const DIVIDER_PARAM_KEYS = new Set([
  "dividerCount",
  "dividerPosition1",
  "dividerPosition2",
  "dividerPosition3",
  "dividerPosition4",
]);

/** How a value is written to a link. Lengths use the unit in the link. */
function formatLinkValue(spec: ParameterSpec | undefined, value: number, unit: LengthUnit) {
  if (!spec || spec.kind === "length" || spec.linkedAsLength) {
    return formatLengthNumber(value, unit);
  }
  return Number(value.toFixed(spec.kind === "curve" ? 4 : 1)).toString();
}

function parseLinkValue(
  spec: ParameterSpec | undefined,
  rawValue: string,
  unit: LengthUnit,
  { max }: NumberLimits,
) {
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) return null;
  if (spec && spec.kind !== "length" && !spec.linkedAsLength) return parsed;
  // Early links held millimeters whatever their unit said. A number that only
  // makes sense in millimeters is read that way.
  const isLegacyMillimeters = parsed > toUnit(max, unit) && parsed <= max;
  return isLegacyMillimeters ? parsed : fromUnit(parsed, unit);
}

/** Read a model's values from a link, with defaults for anything missing. */
export function readLinkParams(
  definition: PrintDefinition,
  config: ModelConfig,
  search: URLSearchParams,
) {
  let params = getDefaultParams(config);
  if (search.get("model") !== config.id) return params;
  const requestedUnit = search.get("unit");
  const unit = isLengthUnit(requestedUnit) ? requestedUnit : DEFAULT_LENGTH_UNIT;
  for (const { key, limits } of config.parameters) {
    const name = [key, ...(definition.link?.aliases?.[key] ?? [])].find((candidate) =>
      search.has(candidate),
    );
    if (!name) continue;
    const parsed = parseLinkValue(
      definition.parameters[key],
      search.get(name)!,
      unit,
      limits,
    );
    if (parsed !== null) params[key] = clamp(parsed, limits.min, limits.max);
  }
  params = definition.link?.read?.(params, search, unit, config) ?? params;
  return openParams(definition, config, params);
}

/** Every key any registered model reads from links. */
const REGISTERED_LINK_KEYS = new Set(
  PRINT_REGISTRY.flatMap(({ definition: { parameters, link } }) => [
    ...Object.keys(parameters),
    ...(link?.extraKeys ?? []),
    ...Object.values(link?.aliases ?? {}).flat(),
  ]),
);

export function clearLinkParams(url: URL) {
  for (const key of [...PARAM_QUERY_KEYS, ...REGISTERED_LINK_KEYS]) {
    url.searchParams.delete(key);
  }
}

function writeLinkParams(
  url: URL,
  { link, parameters }: PrintDefinition,
  params: ModelParams,
  unit: LengthUnit,
) {
  clearLinkParams(url);
  for (const [key, value] of Object.entries(params)) {
    if (Number.isFinite(value) && !link?.omit?.(key)) {
      url.searchParams.set(key, formatLinkValue(parameters[key], value, unit));
    }
  }
  for (const [key, value] of Object.entries(link?.write?.(params, unit) ?? {})) {
    url.searchParams.set(key, value);
  }
}

export function getInitialUnit(): LengthUnit {
  const unit = new URLSearchParams(window.location.search).get("unit");
  return isLengthUnit(unit) ? unit : DEFAULT_LENGTH_UNIT;
}

export function parseUrlParam(
  rawValue: string,
  unit: LengthUnit,
  parameter: ModelParameter,
) {
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  if (ANGLE_PARAM_KEYS.has(parameter.key) || SCALAR_PARAM_KEYS.has(parameter.key)) {
    return parsed;
  }

  if (unit === "mm") {
    return parsed;
  }

  const displayMax = toUnit(parameter.limits.max, unit);
  const looksLikeLegacyMillimeters =
    parsed > displayMax && parsed <= parameter.limits.max;

  return looksLikeLegacyMillimeters ? parsed : fromUnit(parsed, unit);
}

export function getParamsFromUrl(model: ModelDefinition) {
  const searchParams = new URLSearchParams(window.location.search);
  const definition = findPrintDefinition(model);
  if (definition) return readLinkParams(definition, model, searchParams);
  const params = getDefaultParams(model);
  const requestedUnit = searchParams.get("unit");
  const unit = isLengthUnit(requestedUnit)
    ? requestedUnit
    : DEFAULT_LENGTH_UNIT;

  if (searchParams.get("model") !== model.id) {
    return params;
  }

  if (model.viewer === "hover-dining-table-v1") {
    const legacyAliases: Record<string, string[]> = {
      frameOuterTopCornerRadius: ["frameOuterCornerRadius"],
      frameOuterBottomCornerRadius: ["frameOuterCornerRadius"],
      frameInnerTopCornerRadius: ["frameInnerCornerRadius"],
      frameInnerBottomCornerRadius: ["frameInnerCornerRadius"],
      frameOuterRailCurveTension: ["frameOuterCurveTension"],
      frameOuterStileCurveTension: ["frameOuterCurveTension"],
      frameInnerRailCurveTension: ["frameInnerCurveTension"],
      frameInnerStileCurveTension: ["frameInnerCurveTension"],
      topSupportWidth: ["upperBraceWidth", "xBraceWidth", "lowerBraceWidth"],
      bottomSupportWidth: ["lowerBraceWidth", "xBraceWidth", "upperBraceWidth"],
      topSupportThickness: [
        "upperBraceThickness",
        "xBraceThickness",
        "lowerBraceThickness",
      ],
      bottomSupportThickness: [
        "lowerBraceThickness",
        "xBraceThickness",
        "upperBraceThickness",
      ],
      topSupportEndpointInset: [
        "upperBraceEndpointInset",
        "xBraceEndpointInset",
        "lowerBraceEndpointInset",
      ],
      bottomSupportEndpointInset: [
        "lowerBraceEndpointInset",
        "xBraceEndpointInset",
        "upperBraceEndpointInset",
      ],
      topSupportEdgeRadius: [
        "upperBraceEdgeRadius",
        "xBraceEdgeRadius",
        "lowerBraceEdgeRadius",
      ],
      bottomSupportEdgeRadius: [
        "lowerBraceEdgeRadius",
        "xBraceEdgeRadius",
        "upperBraceEdgeRadius",
      ],
    };
    for (const [canonicalKey, aliases] of Object.entries(legacyAliases)) {
      if (searchParams.has(canonicalKey)) continue;
      const parameter = model.parameters.find(
        (candidate) => candidate.key === canonicalKey,
      );
      if (!parameter) continue;
      const legacyValue = aliases
        .map((alias) => searchParams.get(alias))
        .find((value): value is string => value !== null);
      if (legacyValue === undefined) continue;
      const parsed = parseUrlParam(legacyValue, unit, parameter);
      if (parsed !== null) {
        params[canonicalKey] = clamp(
          parsed,
          parameter.limits.min,
          parameter.limits.max,
        );
      }
    }
  }

  for (const parameter of model.parameters) {
    const value = searchParams.get(parameter.key);
    if (value === null) {
      continue;
    }
    const parsed = parseUrlParam(value, unit, parameter);
    if (parsed !== null) {
      params[parameter.key] = clamp(
        parsed,
        parameter.limits.min,
        parameter.limits.max,
      );
    }
  }

  if (model.viewer === "drill-bit-holder-v1") {
    const rawBits = searchParams.get("bits");
    if (rawBits !== null) {
      const parsedBits = rawBits
        .split(",")
        .map((value) => parseLengthInput(value.trim(), unit));
      const validBits = parsedBits.filter(
        (value): value is number =>
          value !== null &&
          value >= model.geometry.minimumBitDiameter &&
          value <= model.geometry.maximumBitDiameter,
      );
      if (
        validBits.length === parsedBits.length &&
        validBits.length >= 1 &&
        validBits.length <= model.geometry.maximumBitCount
      ) {
        params.bitCount = validBits.length;
        validBits.forEach((value, index) => {
          params[`bitDiameter${index + 1}`] = Number(value.toFixed(4));
        });
      }
    }
  }

  if (
    model.viewer === "simple-box-v1" &&
    params.gridfinityCompatible >= 0.5
  ) {
    for (const key of ["length", "width"] as const) {
      const limits = getParameterLimits(model, params, key);
      params[key] = snapGridfinityDimension(
        params[key],
        limits.min,
        limits.max,
        model.geometry.gridfinityGridSize,
      );
    }
  }

  if (
    model.viewer === "door-lock-adapter-v1" ||
    model.viewer === "compact-wall-bracket-v1" ||
    model.viewer === "drill-bit-holder-v1" ||
    model.viewer === "metric-nut-knob-v1" ||
    model.viewer === "pipe-clamp-bed-v1" ||
    model.viewer === "keyhole-leveling-tabs-v1" ||
    model.viewer === "miter-runner-wedge-v1" ||
    model.viewer === "router-mortise-jig-v1" ||
    model.viewer === "router-tenon-jig-v1" ||
    model.viewer === "bandsaw-sled-v1" ||
    model.viewer === "miter-sled-bracket-v1"
  ) {
    const passes =
      model.viewer === "drill-bit-holder-v1" ||
      model.viewer === "metric-nut-knob-v1" ||
      model.viewer === "pipe-clamp-bed-v1" ||
      model.viewer === "keyhole-leveling-tabs-v1" ||
      model.viewer === "miter-runner-wedge-v1" ||
      model.viewer === "compact-wall-bracket-v1" ||
      model.viewer === "router-mortise-jig-v1" ||
      model.viewer === "router-tenon-jig-v1" ||
      model.viewer === "bandsaw-sled-v1" ||
      model.viewer === "miter-sled-bracket-v1"
        ? 2
        : 1;
    for (let pass = 0; pass < passes; pass += 1) {
      for (const parameter of model.parameters) {
        const limits = getParameterLimits(model, params, parameter.key);
        params[parameter.key] = clamp(
          params[parameter.key],
          limits.min,
          limits.max,
        );
      }
    }
  }

  if (model.viewer === "hover-dining-table-v1") {
    if (model.id === "wave-dining-table") {
      params.bottomSupportStyle = 2;
    }
    // Two passes settle limits whose valid ranges depend on other image-derived
    // dimensions (opening size, member width, radii, and reveal height).
    for (let pass = 0; pass < 2; pass += 1) {
      for (const parameter of model.parameters) {
        const limits = getParameterLimits(model, params, parameter.key);
        params[parameter.key] = clamp(
          params[parameter.key],
          limits.min,
          limits.max,
        );
      }
    }
    return synchronizeHoverCrossbarDimensions(model, params);
  }

  return params;
}

export function serializeUrlParam(key: string, valueMm: number, unit: LengthUnit) {
  if (CURVE_PARAM_KEYS.has(key)) {
    return Number(valueMm.toFixed(4)).toString();
  }
  if (ANGLE_PARAM_KEYS.has(key) || SCALAR_PARAM_KEYS.has(key)) {
    return Number(valueMm.toFixed(1)).toString();
  }

  const value = unit === "mm" ? valueMm : toUnit(valueMm, unit);
  return Number(value.toFixed(4)).toString();
}

export function writeParamsToUrl(
  url: URL,
  modelId: string,
  params: ModelParams,
  unit: LengthUnit,
) {
  const definition = findDefinitionByModelId(modelId);
  if (definition) return writeLinkParams(url, definition, params, unit);
  clearLinkParams(url);

  for (const [key, value] of Object.entries(params)) {
    if (
      Number.isFinite(value) &&
      !(
        modelId === "drill-bit-holder" &&
        (key === "bitCount" || isDrillBitDiameterKey(key))
      )
    ) {
      url.searchParams.set(key, serializeUrlParam(key, value, unit));
    }
  }
  if (modelId === "drill-bit-holder") {
    const bits = getDrillBitDiameters(params)
      .map((value) => serializeUrlParam("bits", value, unit))
      .join(",");
    url.searchParams.set("bits", bits);
  }
}

export function writeUrlState({
  modelId,
  params,
  unit,
}: {
  modelId: string;
  params: ModelParams;
  unit: LengthUnit;
}) {
  const url = new URL(window.location.href);
  url.searchParams.set("model", modelId);
  url.searchParams.set("unit", unit);
  url.searchParams.delete("theme");
  writeParamsToUrl(url, modelId, params, unit);

  window.history.replaceState(null, "", url);
}

export function getRequestedModelId() {
  return new URLSearchParams(window.location.search).get("model") ?? "";
}
