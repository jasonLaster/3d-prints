import { getHoverDiningTableParameterLimits } from "./hoverDiningTable";
import { getParam } from "./shared";
import type { HoverDiningTableModelDefinition, ModelParams } from "./types";
import { clamp } from "../appTypes";

export const HOVER_SUPPORT_SYNC_PAIRS = [
  ["topSupportWidth", "bottomSupportWidth"],
  ["topSupportThickness", "bottomSupportThickness"],
  ["topSupportEndpointInset", "bottomSupportEndpointInset"],
  ["topSupportEdgeRadius", "bottomSupportEdgeRadius"],
] as const;

export function getHoverSupportSyncPair(key: string) {
  return HOVER_SUPPORT_SYNC_PAIRS.find(
    ([topKey, bottomKey]) => topKey === key || bottomKey === key,
  );
}

export function isHoverCrossbarSyncActive(params: ModelParams) {
  return (
    getParam(params, "syncCrossbarDimensions") >= 0.5 &&
    getParam(params, "topSupportStyle") < 0.5 &&
    getParam(params, "bottomSupportStyle") < 0.5
  );
}

export function getHoverSyncedParameterLimits(
  model: HoverDiningTableModelDefinition,
  params: ModelParams,
  key: string,
) {
  const limits = getHoverDiningTableParameterLimits(model, params, key);
  const pair = getHoverSupportSyncPair(key);
  if (!pair || !isHoverCrossbarSyncActive(params)) return limits;
  const partnerKey = pair[0] === key ? pair[1] : pair[0];
  const partnerLimits = getHoverDiningTableParameterLimits(model, params, partnerKey);
  const min = Math.max(limits.min, partnerLimits.min);
  return {
    ...limits,
    min,
    max: Math.max(min, Math.min(limits.max, partnerLimits.max)),
  };
}

export function synchronizeHoverCrossbarDimensions(
  model: HoverDiningTableModelDefinition,
  params: ModelParams,
) {
  if (!isHoverCrossbarSyncActive(params)) return params;
  const next = { ...params };
  for (const [topKey, bottomKey] of HOVER_SUPPORT_SYNC_PAIRS) {
    const limits = getHoverSyncedParameterLimits(model, next, topKey);
    const value = Number(
      clamp(getParam(next, topKey), limits.min, limits.max).toFixed(1),
    );
    next[topKey] = value;
    next[bottomKey] = value;
  }
  return next;
}
