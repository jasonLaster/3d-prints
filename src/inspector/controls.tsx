import { type ReactNode, useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import type { LengthUnit, NumberLimits } from "../models/types";
import {
  UNIT_OPTIONS,
  formatLengthInput,
  parseLengthInput,
  stepLengthInput,
  toUnit,
} from "../units";
import { type RenderMode, RENDER_MODE_LABELS, clamp } from "../appTypes";

export function formatNumberControlValue(
  valueMm: number,
  unit: LengthUnit,
  preferDecimalInches: boolean,
  preferFineMetric: boolean,
) {
  if (unit === "in" && preferDecimalInches) {
    return toUnit(valueMm, unit).toFixed(3);
  }
  if (preferFineMetric && unit !== "in") {
    return toUnit(valueMm, unit).toFixed(unit === "mm" ? 2 : 3);
  }
  return formatLengthInput(valueMm, unit);
}

export function NumberControl({
  label,
  valueMm,
  limits,
  unit,
  onChange,
  onUnitChange,
  preferDecimalInches = false,
  preferFineMetric = false,
  preferFineStep = false,
  footer,
}: {
  footer?: ReactNode;
  label: string;
  valueMm: number;
  limits: NumberLimits;
  unit: LengthUnit;
  onChange: (valueMm: number) => void;
  onUnitChange: (unit: LengthUnit) => void;
  preferDecimalInches?: boolean;
  preferFineMetric?: boolean;
  preferFineStep?: boolean;
}) {
  const id = label.toLowerCase().replace(/\s+/g, "-");
  const unitId = `${id}-unit`;
  const unitOption = UNIT_OPTIONS[unit];
  const [draftValue, setDraftValue] = useState(() =>
    formatNumberControlValue(
      valueMm,
      unit,
      preferDecimalInches,
      preferFineMetric,
    ),
  );
  const displayValue = Number(toUnit(valueMm, unit).toFixed(4));
  const displayMin = Number(toUnit(limits.min, unit).toFixed(4));
  const displayMax = Number(toUnit(limits.max, unit).toFixed(4));
  const displayStep = Number(toUnit(limits.step, unit).toFixed(4));
  const clampValue = (nextMm: number) =>
    Math.min(limits.max, Math.max(limits.min, nextMm));
  const updateValue = (rawValue: string) => {
    const nextMm = parseLengthInput(rawValue, unit);
    if (nextMm === null) {
      return;
    }
    onChange(clampValue(nextMm));
  };
  const stepValue = (direction: -1 | 1) => {
    const parsedMm = parseLengthInput(draftValue, unit);
    const sourceMm = clampValue(parsedMm ?? valueMm);
    const nextMm = clampValue(
      stepLengthInput(sourceMm, unit, limits.step, direction, preferFineStep),
    );
    setDraftValue(
      formatNumberControlValue(
        nextMm,
        unit,
        preferDecimalInches,
        preferFineMetric,
      ),
    );
    onChange(nextMm);
  };

  useEffect(() => {
    setDraftValue(
      formatNumberControlValue(
        valueMm,
        unit,
        preferDecimalInches,
        preferFineMetric,
      ),
    );
  }, [preferDecimalInches, preferFineMetric, unit, valueMm]);

  return (
    <div className="number-control">
      <label htmlFor={id}>{label}</label>
      <div className="number-row">
        <input
          id={id}
          type="range"
          min={displayMin}
          max={displayMax}
          step={displayStep}
          value={displayValue}
          onChange={(event) => updateValue(event.currentTarget.value)}
        />
        <input
          aria-label={`${label} in ${unitOption.name}`}
          inputMode={unit === "in" ? "text" : "decimal"}
          type="text"
          value={draftValue}
          onBlur={() =>
            setDraftValue(
              formatNumberControlValue(
                valueMm,
                unit,
                preferDecimalInches,
                preferFineMetric,
              ),
            )
          }
          onChange={(event) => {
            setDraftValue(event.currentTarget.value);
            updateValue(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
              return;
            }
            event.preventDefault();
            stepValue(event.key === "ArrowUp" ? 1 : -1);
          }}
        />
        <Select
          onValueChange={(value) => onUnitChange(value as LengthUnit)}
          value={unit}
        >
          <SelectTrigger
            aria-label={`${label} units`}
            className="unit-select-trigger"
            id={unitId}
            title={`${label} units`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(UNIT_OPTIONS).map(([value, option]) => (
              <SelectItem key={value} value={value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {footer}
    </div>
  );
}

export function ScaleControl({
  limits,
  onChange,
  value,
}: {
  limits: NumberLimits;
  onChange: (value: number) => void;
  value: number;
}) {
  const update = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChange(Math.round(clamp(parsed, limits.min, limits.max)));
  };
  return (
    <div className="number-control">
      <label htmlFor="mock-scale-denominator">Mock scale</label>
      <div className="number-row angle-number-row">
        <input
          id="mock-scale-denominator"
          max={limits.max}
          min={limits.min}
          onChange={(event) => update(event.currentTarget.value)}
          step={limits.step}
          type="range"
          value={value}
        />
        <input
          aria-label="Mock scale denominator"
          inputMode="numeric"
          onChange={(event) => update(event.currentTarget.value)}
          type="number"
          value={value}
        />
        <span aria-label={`Scale 1 to ${value}`}>1:{value}</span>
      </div>
    </div>
  );
}

export function BezierCurveControl({
  label,
  limits,
  onChange,
  value,
}: {
  label: string;
  limits: NumberLimits;
  onChange: (value: number) => void;
  value: number;
}) {
  const id = label.toLowerCase().replace(/\s+/g, "-");
  const update = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChange(clamp(parsed, limits.min, limits.max));
  };
  return (
    <div className="number-control">
      <label htmlFor={id}>{label}</label>
      <div className="number-row angle-number-row">
        <input
          id={id}
          max={limits.max}
          min={limits.min}
          onChange={(event) => update(event.currentTarget.value)}
          step={limits.step}
          type="range"
          value={value}
        />
        <input
          aria-label={`${label} Bézier tension`}
          inputMode="decimal"
          max={limits.max}
          min={limits.min}
          onChange={(event) => update(event.currentTarget.value)}
          step={limits.step}
          type="number"
          value={value.toFixed(3)}
        />
        <span aria-label={`${label} kappa ${value.toFixed(3)}`}>κ</span>
      </div>
    </div>
  );
}

export function ScalarControl({
  label,
  limits,
  onChange,
  value,
  integer = false,
}: {
  label: string;
  limits: NumberLimits;
  onChange: (value: number) => void;
  value: number;
  integer?: boolean;
}) {
  const id = label.toLowerCase().replace(/\s+/g, "-");
  const update = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const next = clamp(parsed, limits.min, limits.max);
    onChange(integer ? Math.round(next) : next);
  };
  return (
    <div className="number-control">
      <label htmlFor={id}>{label}</label>
      <div className="number-row angle-number-row">
        <input
          id={id}
          max={limits.max}
          min={limits.min}
          onChange={(event) => update(event.currentTarget.value)}
          step={limits.step}
          type="range"
          value={value}
        />
        <input
          aria-label={label}
          inputMode={integer ? "numeric" : "decimal"}
          max={limits.max}
          min={limits.min}
          onChange={(event) => update(event.currentTarget.value)}
          step={limits.step}
          type="number"
          value={integer ? Math.round(value) : value}
        />
        <span aria-hidden="true">—</span>
      </div>
    </div>
  );
}

export function AngleControl({
  label,
  limits,
  onChange,
  value,
}: {
  label: string;
  limits: NumberLimits;
  onChange: (value: number) => void;
  value: number;
}) {
  const id = label.toLowerCase().replace(/\s+/g, "-");
  const [draftValue, setDraftValue] = useState(() => value.toFixed(0));
  const clampAngle = (nextValue: number) =>
    Math.min(limits.max, Math.max(limits.min, nextValue));
  const updateValue = (rawValue: string) => {
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed)) onChange(clampAngle(parsed));
  };

  useEffect(() => {
    setDraftValue(value.toFixed(0));
  }, [value]);

  return (
    <div className="number-control">
      <label htmlFor={id}>{label}</label>
      <div className="number-row angle-number-row">
        <input
          id={id}
          max={limits.max}
          min={limits.min}
          onChange={(event) => updateValue(event.currentTarget.value)}
          step={limits.step}
          type="range"
          value={value}
        />
        <input
          aria-label={`${label} in degrees`}
          inputMode="decimal"
          onBlur={() => setDraftValue(value.toFixed(0))}
          onChange={(event) => {
            setDraftValue(event.currentTarget.value);
            updateValue(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const direction = event.key === "ArrowUp" ? 1 : -1;
            const nextValue = clampAngle(value + direction * limits.step);
            setDraftValue(nextValue.toFixed(0));
            onChange(nextValue);
          }}
          type="text"
          value={draftValue}
        />
        <span aria-hidden="true" className="angle-unit">
          °
        </span>
      </div>
    </div>
  );
}

export function RenderModeControl({
  value,
  onChange,
}: {
  value: RenderMode;
  onChange: (value: RenderMode) => void;
}) {
  const options: { value: RenderMode; label: string }[] = [
    { value: "solid", label: RENDER_MODE_LABELS.solid },
    { value: "xray", label: RENDER_MODE_LABELS.xray },
    { value: "wire", label: RENDER_MODE_LABELS.wire },
  ];

  return (
    <div className="segmented-control" aria-label="Rendering mode">
      {options.map((option) => (
        <button
          className={value === option.value ? "active" : ""}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function OriginalOverlayToggle({
  checked,
  label = "Original STL",
  onChange,
}: {
  checked: boolean;
  label?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="toggle-control">
      <span>{label}</span>
      <input
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        type="checkbox"
      />
      <span className="toggle-track" aria-hidden="true">
        <span />
      </span>
    </label>
  );
}
