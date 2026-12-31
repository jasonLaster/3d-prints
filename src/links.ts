import { clamp } from "./appTypes";
import type { ParameterSpec, PrintDefinition } from "./models/definition";
import { openParams } from "./models/parameters";
import { findDefinitionByModelId, PRINT_REGISTRY } from "./models/registry";
import { getDefaultParams } from "./models/shared";
import type { LengthUnit, ModelConfig, ModelParams, NumberLimits } from "./models/types";
import { formatLengthNumber, fromUnit, isLengthUnit, toUnit } from "./units";

export const DEFAULT_LENGTH_UNIT: LengthUnit = "in";

/** How a value is written to a link. Lengths use the unit in the link. */
function formatLinkValue(spec: ParameterSpec | undefined, value: number, unit: LengthUnit) {
  if (!spec || spec.kind === "length" || spec.linkedAsLength) {
    return formatLengthNumber(value, unit);
  }
  return Number(value.toFixed(spec.kind === "curve" ? 4 : 1)).toString();
}

function parseLinkValue(
  spec: ParameterSpec | undefined,
  rawValue: string,
  unit: LengthUnit,
  { max }: NumberLimits,
) {
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) return null;
  if (spec && spec.kind !== "length" && !spec.linkedAsLength) return parsed;
  // Early links held millimeters whatever their unit said. A number that only
  // makes sense in millimeters is read that way.
  const isLegacyMillimeters = parsed > toUnit(max, unit) && parsed <= max;
  return isLegacyMillimeters ? parsed : fromUnit(parsed, unit);
}

/** Read a model's values from a link, with defaults for anything missing. */
export function readLinkParams(
  definition: PrintDefinition,
  config: ModelConfig,
  search: URLSearchParams,
) {
  let params = getDefaultParams(config);
  if (search.get("model") !== config.id) return params;
  const requestedUnit = search.get("unit");
  const unit = isLengthUnit(requestedUnit) ? requestedUnit : DEFAULT_LENGTH_UNIT;
  for (const { key, limits } of config.parameters) {
    const name = [key, ...(definition.link?.aliases?.[key] ?? [])].find((candidate) =>
      search.has(candidate),
    );
    if (!name) continue;
    const parsed = parseLinkValue(
      definition.parameters[key],
      search.get(name)!,
      unit,
      limits,
    );
    if (parsed !== null) params[key] = clamp(parsed, limits.min, limits.max);
  }
  params = definition.link?.read?.(params, search, unit, config) ?? params;
  return openParams(definition, config, params);
}

/** Every key any registered model reads from links. */
const REGISTERED_LINK_KEYS = new Set(
  PRINT_REGISTRY.flatMap(({ definition: { parameters, link } }) => [
    ...Object.keys(parameters),
    ...(link?.extraKeys ?? []),
    ...Object.values(link?.aliases ?? {}).flat(),
  ]),
);

export function clearLinkParams(url: URL) {
  for (const key of REGISTERED_LINK_KEYS) {
    url.searchParams.delete(key);
  }
}

function writeLinkParams(
  url: URL,
  { link, parameters }: PrintDefinition,
  params: ModelParams,
  unit: LengthUnit,
) {
  for (const [key, value] of Object.entries(params)) {
    if (Number.isFinite(value) && !link?.omit?.(key)) {
      url.searchParams.set(key, formatLinkValue(parameters[key], value, unit));
    }
  }
  for (const [key, value] of Object.entries(link?.write?.(params, unit) ?? {})) {
    url.searchParams.set(key, value);
  }
}

export function getInitialUnit(): LengthUnit {
  const unit = new URLSearchParams(window.location.search).get("unit");
  return isLengthUnit(unit) ? unit : DEFAULT_LENGTH_UNIT;
}

/** Write values under the keys and units their model uses. */
export function writeParamsToUrl(
  url: URL,
  modelId: string,
  params: ModelParams,
  unit: LengthUnit,
) {
  const definition = findDefinitionByModelId(modelId);
  clearLinkParams(url);
  if (definition) writeLinkParams(url, definition, params, unit);
}

export function writeUrlState({
  modelId,
  params,
  unit,
}: {
  modelId: string;
  params: ModelParams;
  unit: LengthUnit;
}) {
  const url = new URL(window.location.href);
  url.searchParams.set("model", modelId);
  url.searchParams.set("unit", unit);
  url.searchParams.delete("theme");
  writeParamsToUrl(url, modelId, params, unit);

  window.history.replaceState(null, "", url);
}

export function getRequestedModelId() {
  return new URLSearchParams(window.location.search).get("model") ?? "";
}
