import type { ModelConfig, PrintDefinition } from "./definition";
import { bandsawSled } from "./definitions/bandsawSled";
import { compactWallBracket } from "./definitions/compactWallBracket";
import { concentricTubeJig } from "./definitions/concentricTubeJig";
import { doorLockAdapter } from "./definitions/doorLockAdapter";
import { drillBitHolder } from "./definitions/drillBitHolder";
import { japandiTray } from "./definitions/japandiTray";
import { keyholeLevelingTabs } from "./definitions/keyholeLevelingTabs";
import { metricNutKnob } from "./definitions/metricNutKnob";
import { miterRunnerWedge } from "./definitions/miterRunnerWedge";
import { miterSledBracket } from "./definitions/miterSledBracket";
import { paperTowelHolder } from "./definitions/paperTowelHolder";
import { pipeClampBed } from "./definitions/pipeClampBed";
import { routerMortiseJig } from "./definitions/routerMortiseJig";
import { routerTenonJig } from "./definitions/routerTenonJig";
import { simpleBox } from "./definitions/simpleBox";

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
  { definition: doorLockAdapter, models: ["door-lock-adapter"] },
  { definition: compactWallBracket, models: ["compact-wall-bracket"] },
  { definition: drillBitHolder, models: ["drill-bit-holder"] },
  {
    definition: metricNutKnob,
    models: ["metric-nut-knob", "metric-nut-knob-large-grip", "metric-nut-knob-three-lobe"],
  },
  { definition: pipeClampBed, models: ["pipe-clamp-bed"] },
  { definition: miterRunnerWedge, models: ["miter-runner-wedge"] },
  {
    definition: routerMortiseJig,
    models: [
      { id: "router-mortise-jig", configUrl: "/models/router-mortise-jig/photo-model.json" },
    ],
  },
  { definition: routerTenonJig, models: ["router-tenon-jig"] },
  { definition: bandsawSled, models: ["bandsaw-sled"] },
  { definition: miterSledBracket, models: ["miter-sled-bracket"] },
  { definition: keyholeLevelingTabs, models: ["keyhole-leveling-tabs"] },
  { definition: concentricTubeJig, models: [], retired: ["concentric-tube-jig"] },
];

const byViewer = new Map(
  PRINT_REGISTRY.map(({ definition }) => [definition.viewer as string, definition]),
);

// Used while models move over. Undefined means the old code handles it.
export function findPrintDefinition(config: Pick<ModelConfig, "viewer">) {
  return byViewer.get(config.viewer);
}

export function getPrintDefinition(config: Pick<ModelConfig, "viewer">): PrintDefinition {
  const definition = findPrintDefinition(config);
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
