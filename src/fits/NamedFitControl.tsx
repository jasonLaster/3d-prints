import type { ModelDefinition, ModelParams } from "../models/types";
import { getParameterLimits } from "../models";
import { FIT_LABELS, FIT_NAMES, formatClearance, JOINTS, resolveFits, type FitName } from "./library";
import { getClearanceMapping } from "./modelClearances";
import { useFitLibrary } from "./store";
import "./fits.css";

type Props = {
  model: ModelDefinition;
  params: ModelParams;
  paramKey: string;
  onChange: (value: number) => void;
};

// The URL keeps four decimals of an inch, so a reloaded 0.30 mm reads 0.2997 mm.
const SAME_CLEARANCE_MM = 0.0015;

/** Named-fit choice shown under a raw clearance. Renders nothing for other parameters. */
export function NamedFitControl({ model, params, paramKey, onChange }: Props) {
  const { measurements, setup } = useFitLibrary();
  const mapping = getClearanceMapping(model.id, paramKey);
  const parameter = model.parameters.find((entry) => entry.key === paramKey);
  if (!mapping || !parameter) return null;

  const meaning = `${mapping.meaning[0].toUpperCase()}${mapping.meaning.slice(1)}: ${mapping.detail}.`;
  const { fit } = mapping;
  const blocked = mapping.noFit ?? fit?.unavailable?.(params, model);
  if (!fit || blocked) {
    return (
      <div className="named-fit" data-testid={`named-fit-${paramKey}`}>
        <p>{meaning} {blocked}</p>
      </div>
    );
  }

  const resolved = resolveFits(fit.joint, { measurements, setup, engagedLengthMm: fit.engagedLengthMm(params, model) });
  const limits = getParameterLimits(model, params, paramKey);
  const choices = FIT_NAMES.map((name) => {
    const value = Number((resolved[name].clearanceMm * fit.factor).toFixed(4));
    return { ...resolved[name], value, allowed: value >= limits.min - 1e-6 && value <= limits.max + 1e-6 };
  });
  const current = choices.find((choice) => choice.allowed && Math.abs(choice.value - params[paramKey]) <= SAME_CLEARANCE_MM);

  return (
    <div className="named-fit" data-testid={`named-fit-${paramKey}`}>
      <div className="named-fit-row">
        <select
          aria-label={`${parameter.label} named fit`}
          onChange={(event) => {
            const choice = choices.find((entry) => entry.fit === (event.target.value as FitName));
            if (choice) onChange(choice.value);
          }}
          value={current?.fit ?? "custom"}
        >
          {current ? null : <option value="custom">Custom · {formatClearance(params[paramKey])}</option>}
          {choices.map((choice) => (
            <option disabled={!choice.allowed} key={choice.fit} value={choice.fit}>
              {FIT_LABELS[choice.fit]} · {formatClearance(choice.value)} · {choice.allowed ? choice.source : "outside this model's range"}
            </option>
          ))}
        </select>
        <span className="fit-source" data-source={current?.source ?? "custom"}>
          {current ? (current.source === "measured" ? "Measured" : "Default") : "Custom"}
        </span>
      </div>
      <p>
        {meaning}
        {fit.factor === 1 ? "" : ` The library stores this joint as a ${JOINTS[fit.joint].meaning}, so ${formatClearance(params[paramKey] / fit.factor)} there.`}
      </p>
      {current ? <p>{[...current.caveats, fit.caveat].filter(Boolean).join(" ")}</p> : null}
    </div>
  );
}
