import { Plus, Trash2 } from "lucide-react";
import type { InspectorProps } from "../models/definition";
import { getTrayParameterLimits } from "../models/japandiTray";
import { getParam } from "../models/shared";
import type { ModelParams, SimpleBoxModelDefinition } from "../models/types";
import { NumberControl } from "./controls";

const MAX_DIVIDERS = 4;
const SUGGESTED_SPACING = 25.4;

function addDivider(params: ModelParams): ModelParams {
  const count = Math.min(MAX_DIVIDERS, Math.round(params.dividerCount ?? 0));
  if (count >= MAX_DIVIDERS) return params;
  const position =
    count > 0
      ? params[`dividerPosition${count}`] + SUGGESTED_SPACING
      : params.length / 2;
  return {
    ...params,
    dividerCount: count + 1,
    [`dividerPosition${count + 1}`]: Number(
      Math.min(params.length - 5, Math.max(5, position)).toFixed(1),
    ),
  };
}

function removeDivider(params: ModelParams, index: number): ModelParams {
  const count = Math.round(params.dividerCount ?? 0);
  const next = { ...params, dividerCount: Math.max(0, count - 1) } as ModelParams;
  for (let slot = index + 1; slot < count; slot += 1) {
    next[`dividerPosition${slot}`] = params[`dividerPosition${slot + 1}`];
  }
  return next;
}

export function DividerControls({
  config,
  onChange,
  onUnitChange,
  onUpdate,
  params,
  unit,
}: InspectorProps<SimpleBoxModelDefinition>) {
  const count = Math.round(getParam(params, "dividerCount"));
  return (
    <div className="divider-controls">
      <div className="divider-controls-heading">
        <p>{count === 0 ? "No dividers" : `${count} divider${count === 1 ? "" : "s"}`}</p>
        <button
          disabled={count >= MAX_DIVIDERS}
          onClick={() => onUpdate(addDivider)}
          type="button"
        >
          <Plus aria-hidden="true" /> Add divider
        </button>
      </div>
      {Array.from({ length: count }, (_, index) => {
        const key = `dividerPosition${index + 1}`;
        return (
          <div className="divider-control" key={index}>
            <NumberControl
              label={`Divider ${index + 1} position`}
              limits={getTrayParameterLimits(config, params, key)}
              onChange={(value) => onChange(key, value)}
              onUnitChange={onUnitChange}
              unit={unit}
              valueMm={getParam(params, key)}
            />
            <button
              aria-label={`Remove divider ${index + 1}`}
              className="divider-remove-button"
              onClick={() => onUpdate((current) => removeDivider(current, index))}
              title={`Remove divider ${index + 1}`}
              type="button"
            >
              <Trash2 aria-hidden="true" />
            </button>
          </div>
        );
      })}
      <small>Positions are measured from the left end of the box.</small>
    </div>
  );
}
