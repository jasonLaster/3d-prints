import type { ModelConfig, ParameterSpec, PrintDefinition } from "./definition";
import { getDefaultParams } from "./shared";
import type { ModelParams, NumberLimits } from "./types";

// How parameter values change. Everything here is a plain function of a
// definition, its config and the current values, so it also runs in Node.

const clampTo = (value: number, { min, max }: NumberLimits) =>
  Math.min(max, Math.max(min, value));

/** Clamp every value to its limits, which may depend on the other values. */
export function settle(
  definition: PrintDefinition,
  config: ModelConfig,
  params: ModelParams,
  passes = definition.settlePasses?.change ?? 2,
) {
  const next = { ...params };
  for (let pass = 0; pass < passes; pass += 1) {
    for (const { key } of config.parameters) {
      next[key] = clampTo(next[key], definition.limits(config, next, key));
    }
  }
  return next;
}

/** Limits to offer in a control. */
export function getEditLimits(
  definition: PrintDefinition,
  config: ModelConfig,
  params: ModelParams,
  key: string,
) {
  return (definition.editLimits ?? definition.limits)(config, params, key);
}

function decimals(definition: PrintDefinition, spec: ParameterSpec | undefined) {
  const precision = definition.precision ?? 4;
  if (spec?.kind === "length") return spec.decimals ?? precision;
  return spec?.kind === "curve" ? Math.max(3, precision) : precision;
}

/** The values after a person sets one parameter. */
export function changeParam(
  definition: PrintDefinition,
  config: ModelConfig,
  current: ModelParams,
  key: string,
  value: number,
) {
  const limits = getEditLimits(definition, config, current, key);
  let nextValue = clampTo(value, limits);
  nextValue =
    definition.adjust?.(nextValue, { key, limits, current, config }) ?? nextValue;
  const next = settle(definition, config, {
    ...current,
    [key]: Number(nextValue.toFixed(decimals(definition, definition.parameters[key]))),
  });
  return definition.afterChange?.(next, { key, current, config }) ?? next;
}

/** The values after a person picks a preset. */
export function applyPreset(
  definition: PrintDefinition,
  config: ModelConfig,
  current: ModelParams,
  values: ModelParams,
) {
  return settle(definition, config, { ...current, ...values });
}

/** Make values from a link or a saved version consistent. */
export function openParams(
  definition: PrintDefinition,
  config: ModelConfig,
  params: ModelParams,
) {
  const prepared = definition.beforeLoad?.(params, config) ?? params;
  const settled = settle(
    definition,
    config,
    prepared,
    definition.settlePasses?.load ?? 2,
  );
  return definition.afterLoad?.(settled, config) ?? settled;
}

/** The values of a saved version, with defaults for parameters added since. */
export function openSavedParams(
  definition: PrintDefinition,
  config: ModelConfig,
  saved: ModelParams,
) {
  const params = getDefaultParams(config);
  for (const { key, limits } of config.parameters) {
    if (Number.isFinite(saved[key])) params[key] = clampTo(saved[key], limits);
  }
  return openParams(
    definition,
    config,
    definition.link?.readSaved?.(params, saved, config) ?? params,
  );
}
