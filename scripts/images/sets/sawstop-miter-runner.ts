import { getSawStopMiterRunnerSpec, type SawStopMiterRunnerModelDefinition } from "../../../src/models/sawStopMiterRunner";
import { getParam } from "../../../src/models/shared";
import type { ModelConfig, ModelParams } from "../../../src/models/types";
import { crosscutSled, inLeftSlot, SAW, tableSaw } from "./tableSaw";
import type { PropPart, SetBuilder } from "./solids";

function sawStopSlot(params: ModelParams, config: ModelConfig, { height = 0, sled = [] as PropPart[], along = 0 } = {}) {
  const spec = getSawStopMiterRunnerSpec(params, config as SawStopMiterRunnerModelDefinition);
  const slot = {
    width: spec.slotWidth,
    depth: getParam(params, "slotDepth"),
    wide: { width: getParam(params, "tSlotWidth"), height: spec.undercut },
  };
  return inLeftSlot([...tableSaw({ slot, height }), ...sled], spec.height, along);
}

export const sets: Record<string, SetBuilder> = {
  "in-slot": (params, config) => sawStopSlot(params, config, { height: 40 }),
  "sled-above": (params, config) => sawStopSlot(params, config, { height: 40, sled: crosscutSled({ lift: 100 }) }),
  "on-sled": (params, config) => {
    const spec = getSawStopMiterRunnerSpec(params, config as SawStopMiterRunnerModelDefinition);
    return inLeftSlot(crosscutSled({ lift: 0 }), spec.height);
  },
  // At the operator's end of the table, so the runner shows under the sled.
  "sled-on-saw": (params, config) => sawStopSlot(params, config, { height: 55, along: SAW.front + 50, sled: crosscutSled({ lift: 0, y: SAW.front + 150 }) }),
};
