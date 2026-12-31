import { findPrintDefinition } from "./registry";
import {
  getKeyholeTabsAuditValue,
  getKeyholeTabsDimensions,
  getKeyholeTabsParameterLimits,
  getKeyholeTabsSpec,
} from "./keyholeLevelingTabs";
export {
  createKeyholeTabsGeometry,
  createKeyholeTabPrintGeometry,
  createKeyholeTabsPreviewParts,
  getKeyholeTabsSpec,
  updateKeyholeTabsGuide,
  KEYHOLE_FRACTIONS,
  keyholeVariantName,
  getKeyholeTabsViewBounds,
} from "./keyholeLevelingTabs";
export {
  createMiterSledBracketBracketGeometry,
  createMiterSledBracketCouponGeometry,
  createMiterSledBracketGeometry,
  createMiterSledBracketPartGeometries,
  createMiterSledBracketPreviewParts,
  createMiterSledBracketRailGeometry,
  getMiterSledBracketSpec,
  updateMiterSledBracketGuide,
} from "./miterSledBracket";
export type {
  MiterSledBracketPart,
  MiterSledBracketPreviewPart,
  MiterSledBracketSpec,
} from "./miterSledBracket";
export { initCsg, isCsgReady } from "./csg";
import {
  getMiterSledBracketAuditValue,
  getMiterSledBracketDimensions,
  getMiterSledBracketParameterLimits,
  getMiterSledBracketStatusItems,
} from "./miterSledBracket";
import { formatLength, toUnit } from "../units";
import {
  getHolderAuditValue,
  getHolderDimensions,
  getHolderParameterLimits,
} from "./paperTowelHolder";
import { getParam, getParameter } from "./shared";
import {
  getTrayAuditValue,
  getTrayDimensions,
  getTrayParameterLimits,
} from "./japandiTray";
import {
  getDoorLockAdapterAuditValue,
  getDoorLockAdapterDimensions,
  getDoorLockAdapterParameterLimits,
} from "./doorLockAdapter";
import {
  getCompactWallBracketAuditValue,
  getCompactWallBracketDimensions,
  getCompactWallBracketParameterLimits,
  getCompactWallBracketSpec,
} from "./compactWallBracket";
import {
  getConcentricTubeJigAuditValue,
  getConcentricTubeJigDimensions,
  getConcentricTubeJigParameterLimits,
} from "./concentricTubeJig";
import {
  getDrillBitHolderAuditValue,
  getDrillBitHolderDimensions,
  getDrillBitHolderParameterLimits,
} from "./drillBitHolder";
import {
  getMetricNutKnobAuditValue,
  getMetricNutKnobDimensions,
  getMetricNutKnobParameterLimits,
} from "./metricNutKnob";
import {
  getPipeClampBedAuditValue,
  getPipeClampBedDimensions,
  getPipeClampBedParameterLimits,
  getPipeClampBedSpec,
} from "./pipeClampBed";
import {
  formatMiterRunnerFitLength,
  getMiterRunnerWedgeAuditValue,
  getMiterRunnerWedgeDimensions,
  getMiterRunnerWedgeParameterLimits,
  getMiterRunnerWedgeSpec,
} from "./miterRunnerWedge";
import {
  getRouterMortiseJigAuditValue,
  getRouterMortiseJigDimensions,
  getRouterMortiseJigParameterLimits,
} from "./routerMortiseJigPhoto";
import {
  getRouterTenonJigAuditValue,
  getRouterTenonJigDimensions,
  getRouterTenonJigParameterLimits,
} from "./routerTenonJig";
import {
  getBandsawSledAuditValue,
  getBandsawSledDimensions,
  getBandsawSledParameterLimits,
  getBandsawSledSpec,
} from "./bandsawSled";
import {
  getDiningTableAuditValue,
  getDiningTableDimensions,
  getDiningTableParameterLimits,
} from "./diningTable";
import {
  getHoverDiningTableAuditValue,
  getHoverDiningTableDimensions,
  getHoverDiningTableParameterLimits,
} from "./hoverDiningTable";
import type {
  AuditCheckDefinition,
  AuditItem,
  LengthUnit,
  ModelDefinition,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

export {
  applyHolderMorph,
  createRoundedTopGeometry,
  createSandChamberFloorGeometry,
  createSandPreviewGeometry,
  updateHolderGuide,
  updateWeightedCore,
} from "./paperTowelHolder";
export {
  applyTrayMorph,
  createGridfinityBaseGeometry,
  createTrayDividerGeometries,
  createTrayStackingLipGeometry,
  createSimpleBoxLidGeometries,
  createSimpleBoxLidPrintGeometries,
  updateTrayGuide,
  getGridfinityUnitCount,
  snapGridfinityDimension,
} from "./japandiTray";
export {
  createDoorLockAdapterGeometry,
  updateDoorLockAdapterGuide,
} from "./doorLockAdapter";
export {
  createCompactWallBracketGeometry,
  createCompactWallBracketTwoUpGeometries,
  getCompactWallBracketSpec,
  updateCompactWallBracketGuide,
} from "./compactWallBracket";
export type { CompactWallBracketSpec } from "./compactWallBracket";
export {
  createConcentricTubeJigGeometry,
  updateConcentricTubeJigGuide,
} from "./concentricTubeJig";
export {
  createDrillBitHolderGeometry,
  DRILL_BIT_PARAMETER_KEYS,
  getDrillBitDiameters,
  getDrillBitHolderLayout,
  isDrillBitDiameterKey,
  updateDrillBitHolderGuide,
} from "./drillBitHolder";
export {
  createMetricNutKnobGeometry,
  getMetricNutKnobSpec,
  updateMetricNutKnobGuide,
} from "./metricNutKnob";
export type { MetricNutKnobSpec } from "./metricNutKnob";
export {
  createPipeClampBedFitCouponGeometry,
  createPipeClampBedGeometry,
  createPipeClampBedPreviewParts,
  createPipeClampBedPrintGeometry,
  getPipeClampBedSpec,
  updatePipeClampBedGuide,
} from "./pipeClampBed";
export type { PipeClampBedSpec } from "./pipeClampBed";
export {
  createMiterRunnerWedgeGeometry,
  formatMiterRunnerFitLength,
  getMiterRunnerWedgeProfile,
  getMiterRunnerWedgeSpec,
  updateMiterRunnerWedgeGuide,
} from "./miterRunnerWedge";
export type { MiterRunnerWedgeSpec } from "./miterRunnerWedge";
export {
  createRouterMortiseJigFenceGeometry,
  createRouterMortiseJigGuideGeometry,
  createRouterMortiseJigPartGeometries,
  createRouterMortiseJigPreviewParts,
  getRouterMortiseJigSpec,
  updateRouterMortiseJigGuide,
} from "./routerMortiseJigPhoto";
export type {
  RouterMortiseJigPart,
  RouterMortiseJigPreviewPart,
  RouterMortiseJigSpec,
} from "./routerMortiseJigPhoto";
export {
  createRouterTenonJigBaseGeometry,
  createRouterTenonJigCheekGuideGeometry,
  createRouterTenonJigEdgeGuideGeometry,
  createRouterTenonJigPartGeometries,
  createRouterTenonJigPreviewParts,
  getRouterTenonJigSpec,
  updateRouterTenonJigGuide,
} from "./routerTenonJig";
export type {
  RouterTenonJigPart,
  RouterTenonJigPreviewPart,
  RouterTenonJigSpec,
} from "./routerTenonJig";
export {
  createBandsawSledBaseGeometry,
  createBandsawSledBracketGeometry,
  createBandsawSledFenceGeometry,
  createBandsawSledGeometry,
  createBandsawSledLockKnobGeometry,
  createBandsawSledPartGeometries,
  createBandsawSledPreviewParts,
  getBandsawSledSpec,
  updateBandsawSledGuide,
} from "./bandsawSled";
export type {
  BandsawSledPart,
  BandsawSledPreviewPart,
  BandsawSledSpec,
} from "./bandsawSled";
export {
  createDiningTableHardwareGeometries,
  createDiningTableWoodGeometry,
  getDiningTableStructuralAssessment,
  updateDiningTableGuide,
} from "./diningTable";
export {
  assertHoverDiningTableSpec,
  createHoverDiningTableCutPartGeometry,
  createHoverDiningTableExplodedParts,
  createHoverDiningTableGeometry,
  createHoverDiningTableHardwareGeometries,
  getHoverDiningTableEndBoxFabricationProfiles,
  getHoverDiningTableStileFabricationLayout,
  getHoverDiningTableCutList,
  getHoverDiningTablePieceCount,
  getHoverDiningTableStructuralAssessment,
  updateHoverDiningTableGuide,
} from "./hoverDiningTable";
export type {
  HoverDiningTableStructuralAssessment,
  HoverDiningTableStructuralGrade,
  HoverDiningTableStructuralMetric,
} from "./hoverDiningTable";
export {
  createHoverDiningTableTemplateSegments,
  getHoverDiningTableTemplateSummary,
} from "./hoverDiningTableTemplates";
export { getDefaultParams, getParam, getParameter } from "./shared";
export type {
  AuditItem,
  LengthUnit,
  ModelDefinition,
  ModelParameter,
  ModelParams,
  NumberLimits,
} from "./types";

function getAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: ModelDefinition,
): AuditItem {
  const definition = findPrintDefinition(model);
  if (definition) return definition.audit(check, params, unit, model);
  if (model.viewer === "keyhole-leveling-tabs-v1") {
    return getKeyholeTabsAuditValue(check, params, unit, model);
  }
  if (model.viewer === "door-lock-adapter-v1") {
    return getDoorLockAdapterAuditValue(check, params, unit, model);
  }
  if (model.viewer === "compact-wall-bracket-v1") {
    return getCompactWallBracketAuditValue(check, params, unit, model);
  }
  if (model.viewer === "concentric-tube-jig-v1") {
    return getConcentricTubeJigAuditValue(check, params, unit, model);
  }
  if (model.viewer === "drill-bit-holder-v1") {
    return getDrillBitHolderAuditValue(check, params, unit, model);
  }
  if (model.viewer === "metric-nut-knob-v1") {
    return getMetricNutKnobAuditValue(check, params, unit, model);
  }
  if (model.viewer === "pipe-clamp-bed-v1") {
    return getPipeClampBedAuditValue(check, params, unit, model);
  }
  if (model.viewer === "miter-runner-wedge-v1") {
    return getMiterRunnerWedgeAuditValue(check, params, unit, model);
  }
  if (model.viewer === "router-mortise-jig-v1") {
    return getRouterMortiseJigAuditValue(check, params, unit, model);
  }
  if (model.viewer === "router-tenon-jig-v1") {
    return getRouterTenonJigAuditValue(check, params, unit, model);
  }
  if (model.viewer === "miter-sled-bracket-v1") {
    return getMiterSledBracketAuditValue(check, params, unit, model);
  }
  if (model.viewer === "bandsaw-sled-v1") {
    return getBandsawSledAuditValue(check, params, unit, model);
  }
  if (model.viewer === "dining-table-v1") {
    return getDiningTableAuditValue(check, params, unit);
  }
  if (model.viewer === "hover-dining-table-v1") {
    return getHoverDiningTableAuditValue(check, params, unit);
  }

  if (model.viewer !== "weighted-paper-towel-holder-v1") {
    return getTrayAuditValue(check, params, unit, model);
  }

  return getHolderAuditValue(check, params, unit, model);
}

export function buildAuditItems(
  params: ModelParams,
  unit: LengthUnit,
  model: ModelDefinition,
): AuditItem[] {
  return model.audit.checks.map((check) =>
    getAuditValue(check, params, unit, model),
  );
}

export function getParameterLimits(
  model: ModelDefinition,
  params: ModelParams,
  key: string,
): NumberLimits {
  const definition = findPrintDefinition(model);
  if (definition) return definition.limits(model, params, key);
  if (model.viewer === "keyhole-leveling-tabs-v1") {
    return getKeyholeTabsParameterLimits(model, params, key);
  }
  if (model.viewer === "door-lock-adapter-v1") {
    return getDoorLockAdapterParameterLimits(model, params, key);
  }
  if (model.viewer === "compact-wall-bracket-v1") {
    return getCompactWallBracketParameterLimits(model, params, key);
  }
  if (model.viewer === "concentric-tube-jig-v1") {
    return getConcentricTubeJigParameterLimits(model, params, key);
  }
  if (model.viewer === "drill-bit-holder-v1") {
    return getDrillBitHolderParameterLimits(model, params, key);
  }
  if (model.viewer === "metric-nut-knob-v1") {
    return getMetricNutKnobParameterLimits(model, params, key);
  }
  if (model.viewer === "pipe-clamp-bed-v1") {
    return getPipeClampBedParameterLimits(model, params, key);
  }
  if (model.viewer === "miter-runner-wedge-v1") {
    return getMiterRunnerWedgeParameterLimits(model, params, key);
  }
  if (model.viewer === "router-mortise-jig-v1") {
    return getRouterMortiseJigParameterLimits(model, params, key);
  }
  if (model.viewer === "router-tenon-jig-v1") {
    return getRouterTenonJigParameterLimits(model, params, key);
  }
  if (model.viewer === "miter-sled-bracket-v1") {
    return getMiterSledBracketParameterLimits(model, params, key);
  }
  if (model.viewer === "bandsaw-sled-v1") {
    return getBandsawSledParameterLimits(model, params, key);
  }
  if (model.viewer === "dining-table-v1") {
    return getDiningTableParameterLimits(model, params, key);
  }
  if (model.viewer === "hover-dining-table-v1") {
    return getHoverDiningTableParameterLimits(model, params, key);
  }

  if (model.viewer === "weighted-paper-towel-holder-v1") {
    return getHolderParameterLimits(model, params, key);
  }

  return getTrayParameterLimits(model, params, key);
}

export function getModelDimensions(
  model: ModelDefinition,
  params: ModelParams,
): ModelDimensions {
  const definition = findPrintDefinition(model);
  if (definition) return definition.dimensions(params, model);
  if (model.viewer === "keyhole-leveling-tabs-v1") {
    return getKeyholeTabsDimensions(params, model);
  }
  if (model.viewer === "door-lock-adapter-v1") {
    return getDoorLockAdapterDimensions(params);
  }
  if (model.viewer === "compact-wall-bracket-v1") {
    return getCompactWallBracketDimensions(params);
  }
  if (model.viewer === "concentric-tube-jig-v1") {
    return getConcentricTubeJigDimensions(params, model);
  }
  if (model.viewer === "drill-bit-holder-v1") {
    return getDrillBitHolderDimensions(params, model);
  }
  if (model.viewer === "metric-nut-knob-v1") {
    return getMetricNutKnobDimensions(params, model);
  }
  if (model.viewer === "pipe-clamp-bed-v1") {
    return getPipeClampBedDimensions(params);
  }
  if (model.viewer === "miter-runner-wedge-v1") {
    return getMiterRunnerWedgeDimensions(params, model);
  }
  if (model.viewer === "router-mortise-jig-v1") {
    return getRouterMortiseJigDimensions(params, model);
  }
  if (model.viewer === "router-tenon-jig-v1") {
    return getRouterTenonJigDimensions(params, model);
  }
  if (model.viewer === "miter-sled-bracket-v1") {
    return getMiterSledBracketDimensions(params, model);
  }
  if (model.viewer === "bandsaw-sled-v1") {
    return getBandsawSledDimensions(params, model);
  }
  if (model.viewer === "dining-table-v1") {
    return getDiningTableDimensions(params);
  }
  if (model.viewer === "hover-dining-table-v1") {
    return getHoverDiningTableDimensions(params);
  }

  if (model.viewer === "weighted-paper-towel-holder-v1") {
    return getHolderDimensions(params);
  }

  return getTrayDimensions(params);
}

export function getStatusItems(
  model: ModelDefinition,
  params: ModelParams,
  unit: LengthUnit,
) {
  const definition = findPrintDefinition(model);
  if (definition) return definition.status(params, unit, model);
  if (model.viewer === "keyhole-leveling-tabs-v1") {
    const spec = getKeyholeTabsSpec(params, model);
    return [
      `Lift +${spec.offset.toFixed(5)} mm`,
      "Flat pad on bed · leg up",
      "PLA Tough / PETG",
      "Prototype · measurements pending",
    ];
  }
  if (
    model.viewer === "dining-table-v1" ||
    model.viewer === "hover-dining-table-v1"
  ) {
    return [
      `Scale 1:${getParam(params, "mockScale").toFixed(0)}`,
      `Length ${formatLength(getParam(params, "tableLength"), unit)}`,
      `Width ${formatLength(getParam(params, "tableWidth"), unit)}`,
      `Height ${formatLength(getParam(params, "overallHeight"), unit)}`,
    ];
  }
  if (model.viewer === "drill-bit-holder-v1") {
    return ["bitClearance", "bitSpacing", "holderHeight", "holeDepth"].map(
      (key) => {
        const parameter = getParameter(model, key);
        const label = parameter.statusLabel ?? parameter.label;
        return `${label} ${formatLength(getParam(params, key), unit)}`;
      },
    );
  }
  if (model.viewer === "metric-nut-knob-v1") {
    return ["knobDiameter", "handleHeight", "guardHeight", "boltDiameter"].map(
      (key) => {
        const parameter = getParameter(model, key);
        const label = parameter.statusLabel ?? parameter.label;
        return `${label} ${formatLength(getParam(params, key), unit)}`;
      },
    );
  }
  if (model.viewer === "pipe-clamp-bed-v1") {
    const spec = getPipeClampBedSpec(params);
    const pipeDiameter =
      unit === "in"
        ? `${toUnit(spec.pipeDiameter, unit).toFixed(3)} in`
        : formatLength(spec.pipeDiameter, unit);
    return [
      `Bed ${formatLength(spec.bedLength, unit)} × ${formatLength(spec.bedWidth, unit)}`,
      `Pipe ${pipeDiameter} · ${formatLength(spec.pipeClearance, unit)} total clearance`,
      `Surface ${formatLength(spec.surfaceLiftAboveCrown, unit)} above crown`,
      `${formatLength(spec.workpieceThickness, unit)} stock center ${formatLength(spec.workpieceCenterZ, unit)} above pipe axis`,
      `2 × ${formatLength(spec.hookWidth, unit)} easy-release clips`,
    ];
  }
  if (model.viewer === "miter-runner-wedge-v1") {
    const spec = getMiterRunnerWedgeSpec(params, model);
    return [
      `Slot ${formatMiterRunnerFitLength(spec.slotWidth, unit)}`,
      `Runner ${formatMiterRunnerFitLength(spec.finishedRunnerWidth, unit)}`,
      `Clearance ${formatMiterRunnerFitLength(spec.runningClearance, unit)} total`,
      `Wedge +${formatMiterRunnerFitLength(spec.addedWidth, unit)} from source`,
      `${spec.taperAngleDegrees.toFixed(3)}° taper · ${formatMiterRunnerFitLength(spec.thickness, unit)} thick`,
    ];
  }
  if (model.viewer === "router-mortise-jig-v1") {
    const width = getParam(params, "mortiseWidth");
    const length = getParam(params, "mortiseLength");
    const openingWidth =
      width +
      getParam(params, "guideBushingDiameter") -
      getParam(params, "routerBitDiameter") +
      getParam(params, "templateWiggle");
    const openingLength =
      length +
      getParam(params, "guideBushingDiameter") -
      getParam(params, "routerBitDiameter") +
      getParam(params, "templateWiggle");
    return [
      `Mortise ${formatLength(width, unit)} × ${formatLength(length, unit)}`,
      `Opening ${formatLength(openingWidth, unit)} × ${formatLength(openingLength, unit)}`,
      `Stock ${formatLength(getParam(params, "workpieceWidth"), unit)}`,
      getParam(params, "assemblyView") >= 1.5 ? "Centering fixture" : getParam(params, "assemblyView") >= 0.5 ? "Positioning bridge" : "Main jig",
      "M5 heat-set inserts × 12",
    ];
  }
  if (model.viewer === "router-tenon-jig-v1") {
    return [
      `Tenon ${formatLength(getParam(params, "tenonThickness"), unit)} T × ${formatLength(getParam(params, "tenonWidth"), unit)} W × ${formatLength(getParam(params, "tenonLength"), unit)} L`,
      `Bearing bit ${formatLength(getParam(params, "routerCutterDiameter"), unit)} cutter / ${formatLength(getParam(params, "guideBearingDiameter"), unit)} bearing`,
      `Stock ${formatLength(getParam(params, "workpieceWidth"), unit)} × ${formatLength(getParam(params, "workpieceThickness"), unit)}`,
      `${getParam(params, "activeGuidePair") >= 0.5 ? "Thickness / edge" : "Width / cheek"} guide pair`,
      "M5 heat-set inserts × 8",
    ];
  }
  if (model.viewer === "miter-sled-bracket-v1") {
    return getMiterSledBracketStatusItems(params, unit, model);
  }
  if (model.viewer === "bandsaw-sled-v1") {
    const spec = getBandsawSledSpec(params, model);
    return [
      `Wood base ${formatLength(spec.baseWidth, unit)} × ${formatLength(spec.baseDepth, unit)} × ${formatLength(spec.baseThickness, unit)}`,
      `Wood fence ${formatLength(spec.fenceWidth, unit)} × ${formatLength(spec.fenceHeight, unit)}`,
      `Fence setback ${formatLength(spec.fencePosition, unit)}`,
      `Bracket ${formatLength(spec.bracketDepth, unit)} · slot ${formatLength(spec.lockSlotLength, unit)} · gusset ${formatLength(spec.bracketGussetDepth, unit)}`,
      "Printed brackets × 2 · lock knobs × 2",
      "M5 heat-set inserts × 4 · M6 wood inserts × 2",
    ];
  }
  if (model.viewer === "compact-wall-bracket-v1") {
    const spec = getCompactWallBracketSpec(params, model);
    return [
      `Bracket ${formatLength(spec.span, unit)} × ${formatLength(spec.rise, unit)} × ${formatLength(spec.depth, unit)}`,
      `Base ${formatLength(spec.baseThickness, unit)} · diagonal/web ${formatLength(spec.diagonalThickness, unit)}`,
      `Two-up ${formatLength(spec.twoUpWidth, unit)} × ${formatLength(spec.twoUpDepth, unit)}`,
      spec.twoUpFits
        ? "Two-up plate fit passes"
        : "Two-up plate fit needs adjustment",
    ];
  }
  return model.parameters.slice(0, 4).map((parameter) => {
    const label = parameter.statusLabel ?? parameter.label;
    return `${label} ${formatLength(getParam(params, parameter.key), unit)}`;
  });
}
