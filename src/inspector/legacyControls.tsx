import {
  Box,
  ChevronDown,
  Focus,
  GitFork,
  Layers3,
  Plus,
  Ruler,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "../components/ui/select";
import {
  formatMiterRunnerFitLength,
  getMiterRunnerWedgeSpec,
  getParam,
  getParameterLimits,
  type LengthUnit,
  type ModelDefinition,
  type ModelParams,
} from "../models";
import {
  UNIT_OPTIONS,
  formatLengthInput,
  formatLength,
  parseLengthInput,
} from "../units";
import { clamp } from "../appTypes";
import {
  NumberControl,
  ScaleControl,
  BezierCurveControl,
  ScalarControl,
  OriginalOverlayToggle,
} from "./controls";
import { CURVE_PARAM_KEYS } from "../links";
import { getHoverSyncedParameterLimits } from "../models/hoverSync";
import type { AssemblyMode, CoreViewMode } from "../models/definition";

export function DrillBitSizesControl({
  bitDiameters,
  maximumBitCount,
  maximumBitDiameter,
  minimumBitDiameter,
  onChange,
  unit,
}: {
  bitDiameters: number[];
  maximumBitCount: number;
  maximumBitDiameter: number;
  minimumBitDiameter: number;
  onChange: (values: number[]) => void;
  unit: LengthUnit;
}) {
  const formatValues = () =>
    bitDiameters.map((value) => formatLengthInput(value, unit)).join(", ");
  const [draft, setDraft] = useState(formatValues);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft(formatValues());
    setError("");
  }, [bitDiameters, unit]);

  const apply = () => {
    const entries = draft
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (entries.length === 0) {
      setError("Enter at least one bit diameter.");
      return;
    }
    if (entries.length > maximumBitCount) {
      setError(`Use no more than ${maximumBitCount} bit diameters.`);
      return;
    }
    const values = entries.map((entry) => parseLengthInput(entry, unit));
    if (values.some((value) => value === null)) {
      setError("Separate valid dimensions with commas.");
      return;
    }
    const parsed = values as number[];
    if (
      parsed.some(
        (value) => value < minimumBitDiameter || value > maximumBitDiameter,
      )
    ) {
      setError(
        `Each bit must be between ${formatLength(minimumBitDiameter, unit)} and ${formatLength(maximumBitDiameter, unit)}.`,
      );
      return;
    }
    setError("");
    onChange(parsed.map((value) => Number(value.toFixed(4))));
  };

  return (
    <div className="drill-bit-list-control">
      <label htmlFor="drill-bit-sizes">
        Bit diameters ({UNIT_OPTIONS[unit].label})
      </label>
      <input
        aria-describedby="drill-bit-sizes-help"
        aria-invalid={error ? "true" : "false"}
        id="drill-bit-sizes"
        onBlur={apply}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
        }}
        spellCheck={false}
        type="text"
        value={draft}
      />
      <small id="drill-bit-sizes-help">
        Comma-separated, left to right. Add an entry for a hole; delete one to
        remove it. The largest entry sets the box width. Press Enter or leave
        the field to apply.
      </small>
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}

export function RouterMortisePresetControl({
  model,
  params,
  onSelect,
}: {
  model: Extract<ModelDefinition, { viewer: "router-mortise-jig-v1" }>;
  params: ModelParams;
  onSelect: (
    preset: Extract<
      ModelDefinition,
      { viewer: "router-mortise-jig-v1" }
    >["presets"][number],
  ) => void;
}) {
  return (
    <div className="router-mortise-presets">
      <div aria-label="Common mortise presets" className="preset-marker-grid" role="group">
        {model.presets.map((preset) => {
          const active =
            Math.abs(getParam(params, "mortiseWidth") - preset.mortiseWidth) <
              1e-6 &&
            Math.abs(getParam(params, "mortiseLength") - preset.mortiseLength) <
              1e-6 &&
            Math.abs(
              getParam(params, "routerBitDiameter") - preset.routerBitDiameter,
            ) < 1e-6;
          return (
            <button
              aria-pressed={active}
              className={active ? "active" : ""}
              key={preset.label}
              onClick={() => onSelect(preset)}
              type="button"
            >
              <strong>{preset.label}</strong>
              <span>{preset.routerBitDiameter} mm cutter</span>
            </button>
          );
        })}
      </div>
      <small>
        Quick starting points. Confirm the cutter, guide bushing, and a scrap cut
        before routing the workpiece.
      </small>
    </div>
  );
}

export function RouterMortiseAssemblyControl({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const options = [{ value: 0, label: "Main jig" }, { value: 1, label: "Positioning" }, { value: 2, label: "Centering" }];
  return (
    <div className="router-mortise-assembly-control">
      <div aria-label="Mortise jig assembly setup" className="segmented-control" role="group">
        {options.map((option) => (
          <button aria-pressed={Math.round(value) === option.value} className={Math.round(value) === option.value ? "active" : ""} key={option.value} onClick={() => onChange(option.value)} type="button">{option.label}</button>
        ))}
      </div>
      <small>Inspect the photographed main frame, positioning bridge, and vertical centering fixture.</small>
    </div>
  );
}

export function RouterTenonPresetControl({
  model,
  params,
  onSelect,
}: {
  model: Extract<ModelDefinition, { viewer: "router-tenon-jig-v1" }>;
  params: ModelParams;
  onSelect: (
    preset: Extract<
      ModelDefinition,
      { viewer: "router-tenon-jig-v1" }
    >["presets"][number],
  ) => void;
}) {
  return (
    <div className="router-mortise-presets">
      <div aria-label="Common tenon presets" className="preset-marker-grid" role="group">
        {model.presets.map((preset) => {
          const active =
            Math.abs(getParam(params, "tenonThickness") - preset.tenonThickness) < 1e-6 &&
            Math.abs(getParam(params, "tenonWidth") - preset.tenonWidth) < 1e-6 &&
            Math.abs(getParam(params, "tenonLength") - preset.tenonLength) < 1e-6;
          return (
            <button
              aria-pressed={active}
              className={active ? "active" : ""}
              key={preset.label}
              onClick={() => onSelect(preset)}
              type="button"
            >
              <strong>{preset.label}</strong>
              <span>T × W × L</span>
            </button>
          );
        })}
      </div>
      <small>
        Quick starting points. Measure the bearing and cutter, then confirm both
        guide levels and the depth stop with a scrap cut.
      </small>
    </div>
  );
}

export function RouterTenonGuidePairControl({
  onChange,
  value,
}: {
  onChange: (value: number) => void;
  value: number;
}) {
  return (
    <div className="router-tenon-guide-pair">
      <span>Assembly setup</span>
      <div aria-label="Active tenon guide pair" className="preset-marker-grid" role="group">
        <button
          aria-pressed={value < 0.5}
          className={value < 0.5 ? "active" : ""}
          onClick={() => onChange(0)}
          type="button"
        >
          <strong>Width pass</strong>
          <span>Cheek guides</span>
        </button>
        <button
          aria-pressed={value >= 0.5}
          className={value >= 0.5 ? "active" : ""}
          onClick={() => onChange(1)}
          type="button"
        >
          <strong>Thickness pass</strong>
          <span>Edge guides</span>
        </button>
      </div>
      <small>Install only the selected opposing pair; both screws in each guide must be tight before routing.</small>
    </div>
  );
}

export function MiterSledBladeSideControl({
  onChange,
  value,
}: {
  onChange: (value: number) => void;
  value: number;
}) {
  return (
    <div className="router-tenon-guide-pair">
      <span>Sled position</span>
      <div aria-label="Sled side of the blade" className="preset-marker-grid" role="group">
        {[
          { hand: "Left of blade", edge: "Locating edge on the left", option: 0 },
          { hand: "Right of blade", edge: "Locating edge on the right", option: 1 },
        ].map(({ hand, edge, option }) => (
          <button
            aria-pressed={value === option}
            className={value === option ? "active" : ""}
            key={option}
            onClick={() => onChange(option)}
            type="button"
          >
            <strong>{hand}</strong>
            <span>{edge}</span>
          </button>
        ))}
      </div>
      <small>Seen from behind the sled, with the fence behind the work. Print the bracket and rail for the same side.</small>
    </div>
  );
}

export function HoverSupportLayoutControl({
  model,
  params,
  onChange,
}: {
  model: ModelDefinition;
  params: ModelParams;
  onChange: (key: string, value: number) => void;
}) {
  const bothSupportsAreCrossbars =
    getParam(params, "topSupportStyle") < 0.5 &&
    getParam(params, "bottomSupportStyle") < 0.5;
  const topSupportOptions = [
    {
      value: "0",
      label: "Cross bars (X)",
      description: "Diagonal X-brace layout",
      symbol: "X",
    },
    {
      value: "1",
      label: "Original stretchers",
      description: "Two lengthwise members",
      symbol: "Ⅱ",
    },
  ];
  const bottomSupportOptions = [
    {
      value: "0",
      label: "Cross bars (X)",
      description: "Diagonal X-brace layout",
      symbol: "X",
    },
    {
      value: "1",
      label: "Single center board",
      description: "One lengthwise member",
      symbol: "Ⅰ",
    },
    {
      value: "2",
      label: "None",
      description: "No floor-level support",
      symbol: "—",
    },
  ];
  const bottomSupportParameter = model.parameters.find(
    (parameter) => parameter.key === "bottomSupportStyle",
  );
  const availableBottomSupportOptions = bottomSupportParameter
    ? bottomSupportOptions.filter((option) => {
        if (model.id === "wave-dining-table") {
          return option.value === "2";
        }
        const value = Number(option.value);
        return (
          value >= bottomSupportParameter.limits.min &&
          value <= bottomSupportParameter.limits.max
        );
      })
    : bottomSupportOptions;

  const supportSelect = (
    label: string,
    parameterKey: "topSupportStyle" | "bottomSupportStyle",
    options: typeof topSupportOptions,
  ) => {
    const id = `${parameterKey === "topSupportStyle" ? "top" : "bottom"}-support-style`;
    const value = String(Math.round(getParam(params, parameterKey)));
    const selected = options.find((option) => option.value === value) ?? options[0];

    return (
      <div className="select-control">
        <label htmlFor={id}>{label}</label>
        <Select
          onValueChange={(nextValue) => onChange(parameterKey, Number(nextValue))}
          value={value}
        >
          <SelectTrigger
            aria-label={`${label} style`}
            className="support-style-select-trigger"
            id={id}
          >
            <span className="support-style-select-value">
              <span aria-hidden="true" className="support-style-symbol">
                {selected.symbol}
              </span>
              <span className="support-style-copy">
                <strong>{selected.label}</strong>
                <small>{selected.description}</small>
              </span>
            </span>
          </SelectTrigger>
          <SelectContent
            align="start"
            className="support-style-select-content"
            sideOffset={6}
          >
            {options.map((option) => (
              <SelectItem
                className="support-style-select-item"
                key={option.value}
                value={option.value}
              >
                <span aria-hidden="true" className="support-style-symbol">
                  {option.symbol}
                </span>
                <span className="support-style-copy">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  return (
    <div className="hover-support-layout-controls">
      {supportSelect("Top support", "topSupportStyle", topSupportOptions)}
      {supportSelect(
        "Bottom support",
        "bottomSupportStyle",
        availableBottomSupportOptions,
      )}
      {bothSupportsAreCrossbars ? (
        <div className="crossbar-sync-option">
          <OriginalOverlayToggle
            checked={getParam(params, "syncCrossbarDimensions") >= 0.5}
            label="Keep top and bottom crossbars in sync"
            onChange={(checked) =>
              onChange("syncCrossbarDimensions", checked ? 1 : 0)
            }
          />
          <small>Enabling uses the current top crossbar dimensions.</small>
        </div>
      ) : null}
    </div>
  );
}

export const HOVER_PARAMETER_GROUPS = [
  "Overall",
  "Tabletop",
  "End boxes",
  "Adjustable feet",
  "Support layout",
  "Top support members",
  "Corner braces",
  "Bottom support members",
  "Support joinery",
  "Routing templates",
] as const;

export const OPEN_LEG_HIDDEN_PARAMETER_KEYS = new Set([
  "frameBottomRailHeight",
  "frameOuterBottomCornerRadius",
  "frameInnerBottomCornerRadius",
]);

export function HoverParameterGroupIcon({
  group,
}: {
  group: (typeof HOVER_PARAMETER_GROUPS)[number];
}) {
  if (group === "Overall") return <SlidersHorizontal aria-hidden="true" />;
  if (group === "Tabletop") return <Layers3 aria-hidden="true" />;
  if (group === "End boxes") return <Box aria-hidden="true" />;
  if (group === "Adjustable feet") return <SlidersHorizontal aria-hidden="true" />;
  if (group === "Support layout") return <GitFork aria-hidden="true" />;
  if (group === "Support joinery") return <Focus aria-hidden="true" />;
  if (group === "Routing templates") return <Ruler aria-hidden="true" />;
  return <Layers3 aria-hidden="true" />;
}

export function HoverDiningTableParameterControls({
  model,
  params,
  unit,
  onChange,
  onUnitChange,
}: {
  model: ModelDefinition;
  params: ModelParams;
  unit: LengthUnit;
  onChange: (key: string, value: number) => void;
  onUnitChange: (unit: LengthUnit) => void;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    () => new Set(),
  );
  const openLegFrames = getParam(params, "endFrameStyle") >= 0.5;
  const floorMustRemainOpen = model.id === "wave-dining-table";

  return (
    <div className="parameter-groups">
      {HOVER_PARAMETER_GROUPS.map((group) => {
        if (floorMustRemainOpen && group === "Bottom support members") {
          return null;
        }
        const parameters = model.parameters.filter(
          (parameter) => parameter.group === group,
        );
        if (parameters.length === 0) return null;
        const groupSlug = group.toLowerCase().replace(/\s+/g, "-");
        const headingId = `parameter-group-${groupSlug}`;
        const contentId = `${headingId}-content`;
        const expanded = expandedGroups.has(group);
        return (
          <section
            aria-labelledby={headingId}
            className="nested-parameter-section parameter-group"
            data-expanded={expanded}
            key={group}
          >
            <div className="divider-controls-heading">
              <button
                aria-controls={contentId}
                aria-expanded={expanded}
                className="parameter-group-toggle"
                onClick={() => {
                  setExpandedGroups((current) => {
                    const next = new Set(current);
                    if (next.has(group)) next.delete(group);
                    else next.add(group);
                    return next;
                  });
                }}
                type="button"
              >
                <span className="parameter-group-icon">
                  <HoverParameterGroupIcon group={group} />
                </span>
                <h3 id={headingId}>
                  {group === "End boxes" && openLegFrames ? "Leg frames" : group}
                </h3>
                <ChevronDown aria-hidden="true" />
              </button>
            </div>
            <div
              className="parameter-group-content"
              hidden={!expanded}
              id={contentId}
            >
              {group === "Support layout" ? (
                <p className="parameter-group-description">
                  {floorMustRemainOpen
                    ? "Choose the top architecture; The Wave keeps the floor open with no lower support."
                    : "Choose the top and floor architecture independently."}
                </p>
              ) : group === "Top support members" ? (
                <p className="parameter-group-description">
                  Dimensions for the selected top X or stretcher members.
                </p>
              ) : group === "Corner braces" ? (
                <p className="parameter-group-description">
                  Four mirrored 45° braces close the top frame into plan-view
                  triangles. Reach is measured along both joined rail faces.
                </p>
              ) : group === "Bottom support members" ? (
                <p className="parameter-group-description">
                  Dimensions for the selected bottom X, board, or no support.
                </p>
              ) : group === "Support joinery" ? (
                <p className="parameter-group-description">
                  Half-lap clearance applies only to selected X supports.
                </p>
              ) : group === "End boxes" ? (
                <p className="parameter-group-description">
                  {openLegFrames
                    ? "Each end uses one sculpted wave-curve top rail and two full-height legs; no bottom rail closes the frame."
                    : "Top and bottom radii are independent. Inner and outer rail-side sweeps shape the horizontal returns; their stile-side sweeps control how long the sides stay straight."}
                </p>
              ) : group === "Adjustable feet" ? (
                <p className="parameter-group-description">
                  Four feet align beneath the stiles. Extension raises the
                  complete wood base while overall tabletop height stays fixed.
                </p>
              ) : null}
              {group === "Support layout" ? (
                <HoverSupportLayoutControl
                  model={model}
                  params={params}
                  onChange={onChange}
                />
              ) : parameters.map((parameter) => {
                if (
                  openLegFrames &&
                  OPEN_LEG_HIDDEN_PARAMETER_KEYS.has(parameter.key)
                ) {
                  return null;
                }
                if (parameter.key === "endFrameStyle") {
                  return (
                    <OriginalOverlayToggle
                      checked={openLegFrames}
                      key={parameter.key}
                      label={parameter.label}
                      onChange={(checked) =>
                        onChange(parameter.key, checked ? 1 : 0)
                      }
                    />
                  );
                }
                if (
                  parameter.key === "halfLapClearance" &&
                  getParam(params, "topSupportStyle") >= 0.5 &&
                  getParam(params, "bottomSupportStyle") >= 0.5
                ) {
                  return null;
                }
                if (parameter.key === "mockScale") {
                  return (
                    <ScaleControl
                      key={parameter.key}
                      limits={getHoverSyncedParameterLimits(
                        model,
                        params,
                        parameter.key,
                      )}
                      onChange={(value) => onChange(parameter.key, value)}
                      value={getParam(params, parameter.key)}
                    />
                  );
                }
                if (parameter.key === "levelingFeetEnabled") {
                  return (
                    <OriginalOverlayToggle
                      checked={getParam(params, parameter.key) >= 0.5}
                      key={parameter.key}
                      label={parameter.label}
                      onChange={(checked) =>
                        onChange(parameter.key, checked ? 1 : 0)
                      }
                    />
                  );
                }
                if (CURVE_PARAM_KEYS.has(parameter.key)) {
                  return (
                    <BezierCurveControl
                      key={parameter.key}
                      label={parameter.label}
                      limits={getHoverSyncedParameterLimits(
                        model,
                        params,
                        parameter.key,
                      )}
                      onChange={(value) => onChange(parameter.key, value)}
                      value={getParam(params, parameter.key)}
                    />
                  );
                }
                return (
                  <NumberControl
                    key={parameter.key}
                    label={parameter.label}
                    limits={getHoverSyncedParameterLimits(
                      model,
                      params,
                      parameter.key,
                    )}
                    onChange={(value) => onChange(parameter.key, value)}
                    onUnitChange={onUnitChange}
                    preferFineStep={parameter.key.endsWith("Clearance")}
                    unit={unit}
                    valueMm={params[parameter.key]}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export const COMPACT_WALL_BRACKET_PARAMETER_GROUPS = [
  "Bracket envelope",
  "Strength sections",
  "Two-up layout",
] as const;

export function CompactWallBracketParameterControls({
  model,
  params,
  unit,
  onChange,
  onUnitChange,
}: {
  model: Extract<ModelDefinition, { viewer: "compact-wall-bracket-v1" }>;
  params: ModelParams;
  unit: LengthUnit;
  onChange: (key: string, value: number) => void;
  onUnitChange: (unit: LengthUnit) => void;
}) {
  return (
    <div className="parameter-groups compact-wall-bracket-parameter-groups">
      {COMPACT_WALL_BRACKET_PARAMETER_GROUPS.map((group) => (
        <section className="nested-parameter-section" key={group}>
          <div className="divider-controls-heading">
            <h3>{group}</h3>
          </div>
          {model.parameters
            .filter((parameter) => parameter.group === group)
            .map((parameter) => (
              <NumberControl
                key={parameter.key}
                label={parameter.label}
                limits={getParameterLimits(model, params, parameter.key)}
                onChange={(value) => onChange(parameter.key, value)}
                onUnitChange={onUnitChange}
                preferFineStep={
                  parameter.key === "edgeChamfer" ||
                  parameter.key === "plateEdgeMargin" ||
                  parameter.key === "pairGap"
                }
                unit={unit}
                valueMm={params[parameter.key]}
              />
            ))}
        </section>
      ))}
    </div>
  );
}

export const METRIC_NUT_KNOB_PARAMETER_GROUPS = [
  "Handle",
  "Spacer / guard",
  "Fastener fit",
] as const;

export function MetricNutKnobParameterControls({
  model,
  params,
  unit,
  onChange,
  onUnitChange,
}: {
  model: Extract<ModelDefinition, { viewer: "metric-nut-knob-v1" }>;
  params: ModelParams;
  unit: LengthUnit;
  onChange: (key: string, value: number) => void;
  onUnitChange: (unit: LengthUnit) => void;
}) {
  return (
    <div className="parameter-groups metric-nut-knob-parameter-groups">
      {METRIC_NUT_KNOB_PARAMETER_GROUPS.map((group) => (
        <section className="nested-parameter-section" key={group}>
          <div className="divider-controls-heading">
            <h3>{group}</h3>
          </div>
          {model.parameters
            .filter((parameter) => parameter.group === group)
            .map((parameter) =>
              parameter.key === "lobeCount" ? (
                <ScalarControl
                  integer={parameter.key === "lobeCount"}
                  key={parameter.key}
                  label={parameter.label}
                  limits={getParameterLimits(model, params, parameter.key)}
                  onChange={(value) => onChange(parameter.key, value)}
                  value={params[parameter.key]}
                />
              ) : (
                <NumberControl
                  key={parameter.key}
                  label={parameter.label}
                  limits={getParameterLimits(model, params, parameter.key)}
                  onChange={(value) => onChange(parameter.key, value)}
                  onUnitChange={onUnitChange}
                  preferFineStep={
                    parameter.key.includes("Clearance") ||
                    parameter.key === "nutLeadIn"
                  }
                  unit={unit}
                  valueMm={params[parameter.key]}
                />
              ),
            )}
        </section>
      ))}
    </div>
  );
}

export const PIPE_CLAMP_BED_PARAMETER_GROUPS = [
  "Bed surface",
  "Pipe fit & height",
  "Snap clips",
] as const;

export function PipeClampBedParameterControls({
  model,
  params,
  unit,
  onChange,
  onUnitChange,
}: {
  model: Extract<ModelDefinition, { viewer: "pipe-clamp-bed-v1" }>;
  params: ModelParams;
  unit: LengthUnit;
  onChange: (key: string, value: number) => void;
  onUnitChange: (unit: LengthUnit) => void;
}) {
  return (
    <div className="parameter-groups pipe-clamp-bed-parameter-groups">
      {PIPE_CLAMP_BED_PARAMETER_GROUPS.map((group) => (
        <section className="nested-parameter-section" key={group}>
          <div className="divider-controls-heading">
            <h3>{group}</h3>
          </div>
          {model.parameters
            .filter((parameter) => parameter.group === group)
            .map((parameter) => (
              <NumberControl
                key={parameter.key}
                label={parameter.label}
                limits={getParameterLimits(model, params, parameter.key)}
                onChange={(value) => onChange(parameter.key, value)}
                onUnitChange={onUnitChange}
                preferDecimalInches={
                  parameter.key === "pipeDiameter" ||
                  parameter.key === "pipeClearance" ||
                  parameter.key === "crownCapThickness" ||
                  parameter.key === "hookWallThickness" ||
                  parameter.key === "hookUndercut"
                }
                preferFineStep={
                  parameter.key === "pipeClearance" ||
                  parameter.key === "crownCapThickness" ||
                  parameter.key === "hookWallThickness" ||
                  parameter.key === "hookUndercut"
                }
                unit={unit}
                valueMm={params[parameter.key]}
              />
            ))}
        </section>
      ))}
    </div>
  );
}

export function MiterRunnerWedgeParameterControls({
  model,
  params,
  unit,
  onChange,
  onUnitChange,
}: {
  model: Extract<ModelDefinition, { viewer: "miter-runner-wedge-v1" }>;
  params: ModelParams;
  unit: LengthUnit;
  onChange: (key: string, value: number) => void;
  onUnitChange: (unit: LengthUnit) => void;
}) {
  const spec = getMiterRunnerWedgeSpec(params, model);
  return (
    <div className="parameter-groups miter-runner-wedge-parameter-groups">
      <section className="nested-parameter-section">
        <div className="divider-controls-heading">
          <h3>Slot fit</h3>
        </div>
        {model.parameters.map((parameter) => (
          <NumberControl
            key={parameter.key}
            label={parameter.label}
            limits={getParameterLimits(model, params, parameter.key)}
            onChange={(value) => onChange(parameter.key, value)}
            onUnitChange={onUnitChange}
            preferDecimalInches
            preferFineMetric
            preferFineStep
            unit={unit}
            valueMm={params[parameter.key]}
          />
        ))}
        <p className="parameter-derived-note" data-testid="miter-runner-derived-width">
          Finished runner: {formatMiterRunnerFitLength(spec.finishedRunnerWidth, unit)}
          {spec.addedWidth > 0.0001
            ? ` · wedge adds ${formatMiterRunnerFitLength(spec.addedWidth, unit)}`
            : " · source width"}
        </p>
      </section>
    </div>
  );
}

export function DividerControls({
  model,
  params,
  unit,
  onAdd,
  onRemove,
  onPositionChange,
  onUnitChange,
}: {
  model: ModelDefinition;
  params: ModelParams;
  unit: LengthUnit;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onPositionChange: (index: number, value: number) => void;
  onUnitChange: (unit: LengthUnit) => void;
}) {
  const count = Math.round(getParam(params, "dividerCount"));
  return (
    <div className="divider-controls">
      <div className="divider-controls-heading">
        <p>{count === 0 ? "No dividers" : `${count} divider${count === 1 ? "" : "s"}`}</p>
        <button disabled={count >= 4} onClick={onAdd} type="button">
          <Plus aria-hidden="true" /> Add divider
        </button>
      </div>
      {Array.from({ length: count }, (_, index) => (
        <div className="divider-control" key={index}>
          <NumberControl
            label={`Divider ${index + 1} position`}
            limits={getParameterLimits(model, params, `dividerPosition${index + 1}`)}
            onChange={(value) => onPositionChange(index, value)}
            onUnitChange={onUnitChange}
            unit={unit}
            valueMm={getParam(params, `dividerPosition${index + 1}`)}
          />
          <button
            aria-label={`Remove divider ${index + 1}`}
            className="divider-remove-button"
            onClick={() => onRemove(index)}
            title={`Remove divider ${index + 1}`}
            type="button"
          >
            <Trash2 aria-hidden="true" />
          </button>
        </div>
      ))}
      <small>Positions are measured from the left end of the box.</small>
    </div>
  );
}

export function AssemblyPreviewControl({
  value,
  onChange,
}: {
  value: AssemblyMode;
  onChange: (value: AssemblyMode) => void;
}) {
  return (
    <div className="segmented-control assembly-preview-control" aria-label="Assembly preview">
      {([
        ["box", "Box"],
        ["stacked", "Stacked pair"],
        ["lid", "Fitted lid"],
        ["print-layout", "Print layout"],
      ] as const).map(([mode, label]) => (
        <button
          aria-pressed={value === mode}
          className={value === mode ? "active" : ""}
          key={mode}
          onClick={() => onChange(mode)}
          type="button"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function HoverAssemblyControl({
  value,
  onChange,
}: {
  value: AssemblyMode;
  onChange: (value: AssemblyMode) => void;
}) {
  return (
    <div className="segmented-control" aria-label="X-Hover assembly view">
      {([
        ["assembled", "Assembled", <Box aria-hidden="true" />],
        ["exploded", "Exploded", <Layers3 aria-hidden="true" />],
        ["cut-list", "Cut list", <Ruler aria-hidden="true" />],
        ["templates", "Templates", <Focus aria-hidden="true" />],
      ] as const).map(([mode, label, icon]) => (
        <button
          aria-pressed={value === mode}
          className={value === mode ? "active" : ""}
          data-mode={mode}
          key={mode}
          onClick={() => onChange(mode)}
          type="button"
        >
          {icon}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export function CoreViewControl({
  value,
  onChange,
}: {
  value: CoreViewMode;
  onChange: (value: CoreViewMode) => void;
}) {
  const options: { value: CoreViewMode; label: string }[] = [
    { value: "surface", label: "Surface" },
    { value: "fill", label: "Fill" },
    { value: "section", label: "Section" },
  ];

  return (
    <div className="segmented-control" aria-label="Weighted center view">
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

export function GridfinityToggle({
  checked,
  lengthUnits,
  onChange,
  widthUnits,
}: {
  checked: boolean;
  lengthUnits: number;
  onChange: (checked: boolean) => void;
  widthUnits: number;
}) {
  return (
    <div className="gridfinity-option">
      <OriginalOverlayToggle
        checked={checked}
        label="Gridfinity compatibility"
        onChange={onChange}
      />
      <small>
        {checked
          ? `${lengthUnits} × ${widthUnits} units · 42 mm pitch · standard base + stacking rim`
          : "Snap the footprint to whole grid units and add standard mating feet and rim."}
      </small>
    </div>
  );
}

export function PostGrooveToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="gridfinity-option">
      <OriginalOverlayToggle
        checked={checked}
        label="Post-top groove / rabbet"
        onChange={onChange}
      />
      <small>
        {checked
          ? "The recessed band meets a rounded lower shoulder below the tabletop."
          : "The top roundover returns to the post edge with no recessed band."}
      </small>
    </div>
  );
}

export function PlateLevelingFeetToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="gridfinity-option">
      <OriginalOverlayToggle
        checked={checked}
        label="Independent leg leveling"
        onChange={onChange}
      />
      <small>
        {checked
          ? "Four threaded feet adjust independently while the tabletop height stays fixed."
          : "Wood posts contact the floor directly."}
      </small>
    </div>
  );
}

export function TrayOrientationSnapControl({
  maxRotation,
  onChange,
  value,
}: {
  maxRotation: number;
  onChange: (value: number) => void;
  value: number;
}) {
  const clampedValue = clamp(value, 0, maxRotation);
  const displayValue = Number(clampedValue.toFixed(1));
  const sourceLabel = `${Number(maxRotation.toFixed(1))}\u00b0`;

  return (
    <div className="tray-orientation-snap-control" aria-label="Tray orientation">
      <button
        aria-label="Align tray to X axis"
        aria-pressed={displayValue === 0}
        className={displayValue === 0 ? "active" : ""}
        onClick={() => onChange(0)}
        title="Align tray to X axis"
        type="button"
      >
        X
      </button>
      <button
        aria-label="Use tray source angle"
        aria-pressed={displayValue === maxRotation}
        className={displayValue === maxRotation ? "active" : ""}
        onClick={() => onChange(maxRotation)}
        title="Use tray source angle"
        type="button"
      >
        {sourceLabel}
      </button>
    </div>
  );
}
