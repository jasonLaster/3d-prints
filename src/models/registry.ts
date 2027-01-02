import type { ModelConfig, PrintDefinition } from "./definition";
import { angledDrillGuide } from "./definitions/angledDrillGuide";
import { backgammonChecker } from "./definitions/backgammonChecker";
import { bandsawSled } from "./definitions/bandsawSled";
import { compactWallBracket } from "./definitions/compactWallBracket";
import { concentricTubeJig } from "./definitions/concentricTubeJig";
import { diningTable } from "./definitions/diningTable";
import { fenceMiterJig } from "./definitions/fenceMiterJig";
import { doorLockAdapter } from "./definitions/doorLockAdapter";
import { drillBitHolder } from "./definitions/drillBitHolder";
import { flutedCableBox } from "./definitions/flutedCableBox";
import { hardwareFitGauge } from "./definitions/hardwareFitGauge";
import { hoverDiningTable } from "./definitions/hoverDiningTable";
import { japandiTray } from "./definitions/japandiTray";
import { jointSampler } from "./definitions/jointSampler";
import { pushStickSet } from "./definitions/pushStickSet";
import { keyholeLevelingTabs } from "./definitions/keyholeLevelingTabs";
import { metricNutKnob } from "./definitions/metricNutKnob";
import { miterBox } from "./definitions/miterBox";
import { miterRunnerWedge } from "./definitions/miterRunnerWedge";
import { miterSledBracket } from "./definitions/miterSledBracket";
import { paperTowelHolder } from "./definitions/paperTowelHolder";
import { pipeClampBed } from "./definitions/pipeClampBed";
import { routerMortiseJig } from "./definitions/routerMortiseJig";
import { routerSledRiserLeg } from "./definitions/routerSledRiserLeg";
import { routerTenonJig } from "./definitions/routerTenonJig";
import { sandpaperBox, sandpaperBoxMesh } from "./definitions/sandpaperBox";
import { sandpaperBoxUpright } from "./definitions/sandpaperBoxUpright";
import { sawStopMiterRunner } from "./definitions/sawStopMiterRunner";
import { sconceBracket } from "./definitions/sconceBracket";
import { sconceFrenchCleat } from "./definitions/sconceFrenchCleat";
import { sconceKeyholeRail } from "./definitions/sconceKeyholeRail";
import { simpleBox } from "./definitions/simpleBox";
import { slabJigLeg } from "./definitions/slabJigLeg";
import { taperShimJig } from "./definitions/taperShimJig";

/** A config file path is only needed when it is not `<id>/model.json`. */
export type RegisteredModel = string | { id: string; configUrl: string };

export type RegistryEntry = {
  definition: PrintDefinition;
  /** Models in the library, in the order they are listed. */
  models: RegisteredModel[];
  /** Models that left the library. Their links show "Unknown model". */
  retired?: string[];
};

export const PRINT_REGISTRY: RegistryEntry[] = [
  { definition: paperTowelHolder, models: ["paper-towel-holder"] },
  { definition: japandiTray, models: ["japandi-tray"] },
  { definition: simpleBox, models: ["simple-box"] },
  { definition: flutedCableBox, models: ["fluted-cable-box"] },
  { definition: doorLockAdapter, models: ["door-lock-adapter"] },
  { definition: compactWallBracket, models: ["compact-wall-bracket"] },
  { definition: drillBitHolder, models: ["drill-bit-holder"] },
  {
    definition: metricNutKnob,
    models: ["metric-nut-knob", "metric-nut-knob-large-grip", "metric-nut-knob-three-lobe"],
  },
  { definition: pipeClampBed, models: ["pipe-clamp-bed"] },
  { definition: miterRunnerWedge, models: ["miter-runner-wedge"] },
  { definition: routerMortiseJig, models: ["router-mortise-jig"] },
  { definition: routerTenonJig, models: ["router-tenon-jig"] },
  { definition: bandsawSled, models: ["bandsaw-sled"] },
  { definition: miterSledBracket, models: ["miter-sled-bracket"] },
  { definition: miterBox, models: ["miter-box"] },
  { definition: keyholeLevelingTabs, models: ["keyhole-leveling-tabs"] },
  { definition: angledDrillGuide, models: ["angled-drill-guide"] },
  { definition: backgammonChecker, models: ["backgammon-checker"] },
  { definition: hardwareFitGauge, models: ["hardware-fit-gauge"] },
  { definition: jointSampler, models: ["joint-sampler"] },
  { definition: sandpaperBoxUpright, models: ["sandpaper-box-upright"] },
  { definition: pushStickSet, models: ["push-stick-set"] },
  { definition: fenceMiterJig, models: ["fence-miter-jig"] },
  { definition: slabJigLeg, models: ["slab-jig-leg"] },
  { definition: routerSledRiserLeg, models: ["router-sled-riser-leg"] },
  { definition: sawStopMiterRunner, models: ["sawstop-miter-runner"] },
  { definition: sconceBracket, models: ["sconce-keyhole-bracket"] },
  { definition: sconceKeyholeRail, models: ["sconce-keyhole-rail"] },
  { definition: sconceFrenchCleat, models: ["sconce-french-cleat"] },
  { definition: concentricTubeJig, models: [], retired: ["concentric-tube-jig"] },
  { definition: taperShimJig, models: [], retired: ["taper-shim-jig"] },
  // The upright box still uses this model's code for its slots, dividers and pins.
  { definition: sandpaperBox, models: [], retired: ["sandpaper-box"] },
  { definition: sandpaperBoxMesh, models: [], retired: ["sandpaper-box-mesh"] },
  { definition: diningTable, models: [], retired: ["dining-table", "whisperer"] },
  {
    definition: hoverDiningTable,
    models: [],
    retired: ["hover-dining-table", "wave-dining-table"],
  },
];

const byViewer = new Map(
  PRINT_REGISTRY.map(({ definition }) => [definition.viewer, definition]),
);

export function getPrintDefinition(config: Pick<ModelConfig, "viewer">): PrintDefinition {
  const definition = byViewer.get(config.viewer);
  if (!definition) throw new Error(`No definition is registered for "${config.viewer}"`);
  return definition;
}

const modelId = (model: RegisteredModel) =>
  typeof model === "string" ? model : model.id;

export function findDefinitionByModelId(id: string): PrintDefinition | undefined {
  return PRINT_REGISTRY.find(
    ({ models, retired = [] }) =>
      models.some((model) => modelId(model) === id) || retired.includes(id),
  )?.definition;
}

/** Every library model with its config path, in library order. */
export function listRegisteredModels() {
  return PRINT_REGISTRY.flatMap(({ models }) =>
    models.map((model) =>
      typeof model === "string"
        ? { id: model, configUrl: `/models/${model}/model.json` }
        : model,
    ),
  );
}
