import type { ModelConfig, ModelParams } from "../../../src/models/types";
import { sets as fenceMiterJig } from "./fence-miter-jig";
import { sets as miterRunnerWedge } from "./miter-runner-wedge";
import { sets as routerMortiseJig } from "./router-mortise-jig";
import { sets as routerTenonJig } from "./router-tenon-jig";
import { sets as sawstopMiterRunner } from "./sawstop-miter-runner";
import type { PropPart, SetBuilder } from "./solids";

// Where a model is used. A render in models/<id>/listing.json names one of its
// sets with "set". Each model has its own file here.
const SETS: Record<string, Record<string, SetBuilder>> = {
  "fence-miter-jig": fenceMiterJig,
  "miter-runner-wedge": miterRunnerWedge,
  "router-mortise-jig": routerMortiseJig,
  "router-tenon-jig": routerTenonJig,
  "sawstop-miter-runner": sawstopMiterRunner,
};

export function buildSet(id: string, name: string, params: ModelParams, config: ModelConfig): PropPart[] {
  const build = SETS[id]?.[name];
  if (!build) throw new Error(`scripts/images/sets/${id}.ts has no set "${name}"`);
  return build(params, config);
}
