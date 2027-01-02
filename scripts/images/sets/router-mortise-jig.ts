import { JIG } from "../../../src/models/routerJigParts";
import { getRouterMortiseJigSpec } from "../../../src/models/routerMortiseJig";
import type { ModelConfig, ModelParams, RouterMortiseJigModelDefinition } from "../../../src/models/types";
import { benchVise, trimRouter } from "./bench";
import type { SetBuilder } from "./solids";

function mortiseVise(params: ModelParams, config: ModelConfig, withRouter: boolean) {
  const spec = getRouterMortiseJigSpec(params, config as RouterMortiseJigModelDefinition);
  const held = spec.stock + 2 * JIG.jawThickness;
  return [
    ...benchVise({ held, top: -2, span: [-150, 150] }),
    ...(withRouter ? trimRouter({ ...spec, x: 8, y: 0, deck: spec.thickness }) : []),
  ];
}

export const sets: Record<string, SetBuilder> = {
  "in-vise": (params, config) => mortiseVise(params, config, false),
  routing: (params, config) => mortiseVise(params, config, true),
};
