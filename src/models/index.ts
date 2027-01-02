import { getPrintDefinition } from "./registry";
import type { AuditItem, LengthUnit, ModelConfig, ModelParams } from "./types";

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
export {
  createMiterBoxGaugeGeometry,
  createMiterBoxGeometry,
  createMiterBoxPartGeometries,
  createMiterBoxPreviewParts,
  getMiterBoxSpec,
} from "./miterBox";
export type { MiterBoxModelDefinition } from "./miterBox";
export { initCsg, isCsgReady } from "./csg";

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
  createCompactWallBracketPartGeometries,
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
export { createMiterRunnerBodyGeometry, createMiterRunnerPartGeometries, createPlacedMiterRunnerWedgeGeometry } from "./miterRunnerBody";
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
export {
  createTaperShimJigGeometry,
  createTaperShimJigPrintGeometry,
  getTaperShimJigPrintRotation,
  getTaperShimJigSpec,
} from "./taperShimJig";
export type { TaperShimJigModelDefinition } from "./taperShimJig";
export { createAngledDrillGuideGeometry, getAngledDrillGuideSpec } from "./angledDrillGuide";
export type { AngledDrillGuideModelDefinition } from "./angledDrillGuide";
export { createBackgammonCheckerGeometry, getBackgammonCheckerSpec } from "./backgammonChecker";
export type { BackgammonCheckerModelDefinition } from "./backgammonChecker";
export { createHardwareFitGaugeGeometry, getHardwareFitGaugeSpec } from "./hardwareFitGauge";
export type { HardwareFitGaugeModelDefinition } from "./hardwareFitGauge";
export { buildJointPieces, createJointSamplerGeometry, getJointSamplerSpec, JOINT } from "./jointSampler";
export type { JointSamplerModelDefinition } from "./jointSampler";
export { createPushStickSetPartGeometries, CUTOUT, cutoutCenters, getPushStickSetSpec, getThicknessLabel } from "./pushStickSet";
export type { PushStickSetModelDefinition } from "./pushStickSet";
export { createFenceMiterJigGeometry, createFenceMiterJigPartGeometries, getFenceMiterJigSpec } from "./fenceMiterJig";
export type { FenceMiterJigModelDefinition } from "./fenceMiterJig";
export { buildFootPiece, buildRiserLeg, createRouterSledRiserLegPartGeometries, getRouterSledRiserLegSpec, getSpacerStack } from "./routerSledRiserLeg";
export type { RouterSledRiserLegModelDefinition } from "./routerSledRiserLeg";
export { buildRunner, createSawStopMiterRunnerPartGeometries, createSawStopMiterRunnerTestGeometries, getCouponLayout, getSawStopMiterRunnerSpec } from "./sawStopMiterRunner";
export type { SawStopMiterRunnerModelDefinition } from "./sawStopMiterRunner";
export { applySlabJigLegMorph, getSlabJigLegBedFit } from "./slabJigLeg";
export type { SlabJigLegModelDefinition } from "./slabJigLeg";
export { buildLightCleat, buildWallCleat, createSconceFrenchCleatPartGeometries, getSconceFrenchCleatSpec } from "./sconceFrenchCleat";
export type { SconceFrenchCleatModelDefinition } from "./sconceFrenchCleat";
export { buildButton, buildMarker, buildRail, buildSpacer, createSconceKeyholeRailPartGeometries, getSconceKeyholeRailSpec } from "./sconceKeyholeRail";
export type { SconceKeyholeRailModelDefinition } from "./sconceKeyholeRail";
export { buildSconceBracket, buildScrewGauge, createSconceBracketPartGeometries, getSconceBracketSpec } from "./sconceBracket";
export type { SconceBracketModelDefinition } from "./sconceBracket";
export { withCsg } from "./csg";
export {
  createSandpaperBoxDividerGeometry,
  createSandpaperBoxFitTestGeometry,
  createSandpaperBoxGeometry,
  createSandpaperBoxLidGeometry,
  createSandpaperBoxLidTestGeometry,
  createSandpaperBoxPartGeometries,
  createSandpaperBoxPlacedDividers,
  createSandpaperBoxPrintSet,
  createSandpaperBoxMeshPrintSet,
  createSandpaperBoxQuickTestGeometries,
  sandpaperBoxTestSlots,
  sandpaperBoxPin,
  sandpaperBoxPinSizes,
  createSandpaperBoxPinGeometries,
  createSandpaperBoxLidPartGeometries,
  createSandpaperBoxPlacedPins,
  createSandpaperBoxPlacedMagnets,
  createSandpaperBoxLatchTestGeometries,
  getSandpaperBoxSpec,
} from "./sandpaperBox";
export type { SandpaperBoxModelDefinition } from "./sandpaperBox";
export {
  createSandpaperBoxUprightGeometry,
  createSandpaperBoxUprightMagnetTestGeometries,
  createSandpaperBoxUprightPartGeometries,
  createSandpaperBoxUprightPlacedParts,
  createSandpaperBoxUprightPrintSet,
  createSandpaperBoxUprightTestGeometries,
  getSandpaperBoxUprightSpec,
  getSandpaperBoxUprightTestSpec,
} from "./sandpaperBoxUpright";
export type { SandpaperBoxUprightModelDefinition } from "./sandpaperBoxUpright";
export { getHardware, HARDWARE } from "../parts/hardware";
export { changeParam, getEditLimits } from "./parameters";
export { getDefaultParams, getParam, getParameter } from "./shared";
export type {
  AuditItem,
  LengthUnit,
  ModelConfig,
  ModelParameter,
  ModelParams,
  NumberLimits,
} from "./types";

export { getPrintDefinition };

export function buildAuditItems(
  params: ModelParams,
  unit: LengthUnit,
  model: ModelConfig,
): AuditItem[] {
  const { audit } = getPrintDefinition(model);
  return model.audit.checks.map((check) => audit(check, params, unit, model));
}

export function getParameterLimits(
  model: ModelConfig,
  params: ModelParams,
  key: string,
) {
  return getPrintDefinition(model).limits(model, params, key);
}

export function getModelDimensions(model: ModelConfig, params: ModelParams) {
  return getPrintDefinition(model).dimensions(params, model);
}

export function getStatusItems(
  model: ModelConfig,
  params: ModelParams,
  unit: LengthUnit,
) {
  return getPrintDefinition(model).status(params, unit, model);
}
