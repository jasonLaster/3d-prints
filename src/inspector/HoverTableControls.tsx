import {
  Box,
  ChevronDown,
  Focus,
  GitFork,
  Layers3,
  Ruler,
  SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "../components/ui/select";
import type { InspectorProps } from "../models/definition";
import { getHoverSyncedParameterLimits } from "../models/hoverSync";
import { getParam } from "../models/shared";
import type { HoverDiningTableModelDefinition, ModelParams } from "../models/types";
import {
  BezierCurveControl,
  NumberControl,
  OriginalOverlayToggle,
  ScaleControl,
} from "./controls";

function HoverSupportLayoutControl({
  model,
  params,
  onChange,
}: {
  model: HoverDiningTableModelDefinition;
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

const HOVER_PARAMETER_GROUPS = [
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

const OPEN_LEG_HIDDEN_PARAMETER_KEYS = new Set([
  "frameBottomRailHeight",
  "frameOuterBottomCornerRadius",
  "frameInnerBottomCornerRadius",
]);

function HoverParameterGroupIcon({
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

export function HoverTableControls({
  config: model,
  params,
  unit,
  onChange,
  onUnitChange,
}: InspectorProps<HoverDiningTableModelDefinition>) {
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
                if (parameter.key.endsWith("Tension")) {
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
