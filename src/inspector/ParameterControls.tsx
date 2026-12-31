import { NamedFitControl } from "../fits/NamedFitControl";
import type { InspectorProps, ParameterSpec, PrintDefinition } from "../models/definition";
import { applyPreset, getEditLimits } from "../models/parameters";
import { getParam } from "../models/shared";
import type { ModelParameter, ModelParams } from "../models/types";
import {
  AngleControl,
  BezierCurveControl,
  NumberControl,
  OriginalOverlayToggle,
  ScalarControl,
  ScaleControl,
} from "./controls";

type Props = InspectorProps & { definition: PrintDefinition };
type ChoiceSpec = Extract<ParameterSpec, { kind: "choice" }>;

const isHidden = (spec: ParameterSpec, params: ModelParams) =>
  typeof spec.hidden === "function" ? spec.hidden(params) : spec.hidden ?? false;

const getHint = (spec: ParameterSpec, params: ModelParams) =>
  typeof spec.hint === "function" ? spec.hint(params) : spec.hint;

function PresetButtons({ config, definition, onUpdate, params }: Props) {
  const { presets } = definition;
  if (!presets) return null;
  return (
    <>
      <h3>{presets.title}</h3>
      <div className="preset-buttons">
        <div aria-label={presets.name} className="preset-marker-grid" role="group">
          {presets.items(config).map(({ label, caption, values }) => {
            const active = Object.entries(values).every(
              ([key, value]) => Math.abs(getParam(params, key) - value) < 1e-6,
            );
            return (
              <button
                aria-pressed={active}
                className={active ? "active" : ""}
                key={label}
                onClick={() =>
                  onUpdate((current) => applyPreset(definition, config, current, values))
                }
                type="button"
              >
                <strong>{label}</strong>
                <span>{caption}</span>
              </button>
            );
          })}
        </div>
        <small>{presets.hint}</small>
      </div>
    </>
  );
}

function ChoiceControl({
  hint,
  onChange,
  spec,
  value,
}: {
  hint?: string;
  onChange: (value: number) => void;
  spec: ChoiceSpec;
  value: number;
}) {
  const segmented = spec.style === "segmented";
  return (
    <div className="choice-control">
      {spec.title ? <span>{spec.title}</span> : null}
      <div
        aria-label={spec.name}
        className={segmented ? "segmented-control" : "preset-marker-grid"}
        role="group"
      >
        {spec.options.map((option) => {
          const active = Math.round(value) === option.value;
          return (
            <button
              aria-pressed={active}
              className={active ? "active" : ""}
              key={option.value}
              onClick={() => onChange(option.value)}
              type="button"
            >
              {segmented ? option.label : <strong>{option.label}</strong>}
              {option.caption ? <span>{option.caption}</span> : null}
            </button>
          );
        })}
      </div>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

function ParameterControl({
  parameter: { key, label },
  spec,
  ...props
}: Props & { parameter: ModelParameter; spec: ParameterSpec }) {
  const { config, definition, params, unit, onChange, onUnitChange } = props;
  const value = getParam(params, key);
  const shared = {
    label,
    limits: getEditLimits(definition, config, params, key),
    onChange: (next: number) => onChange(key, next),
  };
  const hint = getHint(spec, params);
  switch (spec.kind) {
    case "length":
      return (
        <NumberControl
          {...shared}
          footer={
            <NamedFitControl
              model={config}
              onChange={shared.onChange}
              paramKey={key}
              params={params}
            />
          }
          onUnitChange={onUnitChange}
          preferDecimalInches={spec.decimalInches}
          preferFineMetric={spec.fineMetric}
          preferFineStep={spec.fine}
          unit={unit}
          valueMm={value}
        />
      );
    case "angle":
      return <AngleControl {...shared} value={value} />;
    case "count":
      return <ScalarControl {...shared} integer value={value} />;
    case "scale":
      return <ScaleControl {...shared} value={value} />;
    case "curve":
      return <BezierCurveControl {...shared} value={value} />;
    case "choice":
      return (
        <ChoiceControl hint={hint} onChange={shared.onChange} spec={spec} value={value} />
      );
    case "toggle":
      return (
        <div className="gridfinity-option">
          <OriginalOverlayToggle
            checked={value >= 0.5}
            label={spec.label ?? label}
            onChange={(checked) => onChange(key, checked ? 1 : 0)}
          />
          {hint ? <small>{hint}</small> : null}
        </div>
      );
  }
}

/** The controls a definition's parameters ask for, in config order. */
export function ParameterControls(props: Props) {
  const { config, definition, params } = props;
  const visible = config.parameters.flatMap((parameter) => {
    const spec = definition.parameters[parameter.key];
    if (!spec) throw new Error(`${config.id} parameter "${parameter.key}" has no kind`);
    return isHidden(spec, params) ? [] : [{ parameter, spec }];
  });
  // Presets and choices set up the whole model, so they come first.
  const choices = visible.filter(({ spec }) => spec.kind === "choice");
  const settings = visible.filter(({ spec }) => spec.kind !== "choice");
  const ungrouped = settings.filter(({ parameter }) => !parameter.group);
  const groups = [...new Set(settings.flatMap(({ parameter }) => parameter.group ?? []))];
  const render = (items: typeof visible) =>
    // The key goes first: after a spread, Playwright cannot load this file.
    items.map((item) => <ParameterControl key={item.parameter.key} {...props} {...item} />);

  return (
    <>
      {definition.presets || choices.length ? (
        <div className="preset-section">
          <PresetButtons {...props} />
          {render(choices)}
        </div>
      ) : null}
      {render(ungrouped)}
      {groups.length ? (
        <div className="parameter-groups">
          {groups.map((group) => (
            <section className="nested-parameter-section" key={group}>
              <div className="divider-controls-heading">
                <h3>{group}</h3>
              </div>
              {render(settings.filter(({ parameter }) => parameter.group === group))}
            </section>
          ))}
        </div>
      ) : null}
    </>
  );
}
