import { JIG } from "../../../src/models/routerJigParts";
import { getRouterTenonJigSpec } from "../../../src/models/routerTenonJig";
import type { ModelConfig, ModelParams, RouterTenonJigModelDefinition } from "../../../src/models/types";
import { benchVise, trimRouter } from "./bench";
import type { SetBuilder } from "./solids";

function tenonVise(params: ModelParams, config: ModelConfig, withRouter: boolean) {
  const spec = getRouterTenonJigSpec(params, config as RouterTenonJigModelDefinition);
  return [
    ...benchVise({ held: spec.held + 2 * JIG.jawThickness, top: -spec.depth - 6, span: [spec.jaw.x0 - 160, -6] }),
    ...(withRouter ? trimRouter({ ...spec, x: spec.bushing / 2 + 12, y: -12, deck: spec.thickness, projection: spec.thickness + spec.depth }) : []),
  ];
}

export const sets: Record<string, SetBuilder> = {
  "in-vise": (params, config) => tenonVise(params, config, false),
  routing: (params, config) => tenonVise(params, config, true),
};
