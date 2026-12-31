import { Info } from "lucide-react";
import { useId, useState } from "react";
import {
  getDiningTableStructuralAssessment,
  getHoverDiningTableStructuralAssessment,
  type AuditItem,
  type LengthUnit,
  type HoverDiningTableStructuralMetric,
  type ModelParams,
} from "../models";
import { formatLength } from "../units";
import { AuditList, CollapsiblePanelSection } from "./panels";

export type StructuralCalculationInput =
  HoverDiningTableStructuralMetric["calculation"]["inputs"][number];

export type StructuralReferenceKey =
  | HoverDiningTableStructuralMetric["key"]
  | "overall";

export type StructuralAssessmentModel =
  | "dining-table"
  | "hover-dining-table"
  | "whisperer";

export const STRUCTURAL_SOURCE_URLS: Record<
  StructuralAssessmentModel,
  { source: string; spec: string }
> = {
  "dining-table": {
    source:
      "https://github.com/jasonLaster/3d-prints/blob/main/src/models/diningTable.ts",
    spec:
      "https://github.com/jasonLaster/3d-prints/blob/main/docs/dining-table-audit-specifications.md",
  },
  "hover-dining-table": {
    source:
      "https://github.com/jasonLaster/3d-prints/blob/main/src/models/hoverDiningTable.ts",
    spec:
      "https://github.com/jasonLaster/3d-prints/blob/main/docs/hover-dining-table-audit-specifications.md",
  },
  whisperer: {
    source:
      "https://github.com/jasonLaster/3d-prints/blob/main/src/models/whispererTable.ts",
    spec:
      "https://github.com/jasonLaster/3d-prints/blob/main/docs/whisperer-table-audit-specifications.md",
  },
};

export const HOVER_STRUCTURAL_REFERENCES: Record<
  StructuralReferenceKey,
  { label: string; specAnchor: string; sourceLines: string }
> = {
  overall: {
    label: "Overall structural score",
    specAnchor: "overall-weighting-and-grades",
    sourceLines: "L4843-L4866",
  },
  "longitudinal-racking": {
    label: "Lengthwise racking",
    specAnchor: "lengthwise-racking",
    sourceLines: "L4272-L4291",
  },
  "end-box-racking": {
    label: "End-box racking",
    specAnchor: "end-box-racking",
    sourceLines: "L4293-L4300",
  },
  torsion: {
    label: "Torsional rigidity",
    specAnchor: "torsional-rigidity",
    sourceLines: "L4302-L4332",
  },
  tipping: {
    label: "Tipping margin",
    specAnchor: "tipping-margin",
    sourceLines: "L4334-L4347",
  },
  "floor-rocking": {
    label: "Floor rocking tolerance",
    specAnchor: "floor-rocking-tolerance",
    sourceLines: "L4349-L4370",
  },
  "member-stiffness": {
    label: "Member stiffness",
    specAnchor: "member-stiffness",
    sourceLines: "L4372-L4398",
  },
};

export const PLATE_STRUCTURAL_REFERENCES: Record<
  StructuralReferenceKey,
  { label: string; specAnchor: string; sourceLines: string }
> = {
  overall: {
    label: "Overall structural score",
    specAnchor: "overall-weighting-and-grades",
    sourceLines: "L883-L904",
  },
  "longitudinal-racking": {
    label: "Apronless post racking",
    specAnchor: "apronless-post-racking",
    sourceLines: "L724-L754",
  },
  "end-box-racking": {
    label: "Plate-joint leverage",
    specAnchor: "plate-joint-leverage",
    sourceLines: "L756-L783",
  },
  torsion: {
    label: "Tabletop torsional rigidity",
    specAnchor: "tabletop-torsional-rigidity",
    sourceLines: "L785-L815",
  },
  tipping: {
    label: "Tipping margin",
    specAnchor: "tipping-margin",
    sourceLines: "L817-L837",
  },
  "floor-rocking": {
    label: "Floor rocking tolerance",
    specAnchor: "floor-rocking-tolerance",
    sourceLines: "L839-L854",
  },
  "member-stiffness": {
    label: "Member stiffness",
    specAnchor: "member-stiffness",
    sourceLines: "L856-L881",
  },
};

export const WHISPERER_STRUCTURAL_REFERENCES: Record<
  StructuralReferenceKey,
  { label: string; specAnchor: string; sourceLines: string }
> = {
  overall: {
    label: "Overall structural score",
    specAnchor: "overall-weighting-and-grades",
    sourceLines: "L749-L801",
  },
  "longitudinal-racking": {
    label: "Long-apron racking",
    specAnchor: "long-apron-racking",
    sourceLines: "L527-L634",
  },
  "end-box-racking": {
    label: "Side-frame racking",
    specAnchor: "side-frame-racking",
    sourceLines: "L531-L654",
  },
  torsion: {
    label: "Apron-frame torsion",
    specAnchor: "apron-frame-torsion",
    sourceLines: "L545-L674",
  },
  tipping: {
    label: "Splayed-foot tipping margin",
    specAnchor: "splayed-foot-tipping-margin",
    sourceLines: "L565-L695",
  },
  "floor-rocking": {
    label: "Floor rocking tolerance",
    specAnchor: "floor-rocking-tolerance",
    sourceLines: "L583-L727",
  },
  "member-stiffness": {
    label: "Member stiffness",
    specAnchor: "member-stiffness",
    sourceLines: "L599-L748",
  },
};

export function StructuralReferenceLinks({
  assessmentModel,
  referenceKey,
}: {
  assessmentModel: StructuralAssessmentModel;
  referenceKey: StructuralReferenceKey;
}) {
  const references =
    assessmentModel === "dining-table"
      ? PLATE_STRUCTURAL_REFERENCES
      : assessmentModel === "whisperer"
        ? WHISPERER_STRUCTURAL_REFERENCES
        : HOVER_STRUCTURAL_REFERENCES;
  const reference = references[referenceKey];
  const urls = STRUCTURAL_SOURCE_URLS[assessmentModel];
  return (
    <p className="structural-reference-links">
      <a
        aria-label={`${reference.label} detailed specification`}
        href={`${urls.spec}#${reference.specAnchor}`}
        rel="noreferrer"
        target="_blank"
      >
        Detailed specification
      </a>
      <span aria-hidden="true">·</span>
      <a
        aria-label={`${reference.label} formula source code`}
        href={`${urls.source}#${reference.sourceLines}`}
        rel="noreferrer"
        target="_blank"
      >
        Formula source
      </a>
    </p>
  );
}

export function formatStructuralCalculationInput(
  input: StructuralCalculationInput,
  unit: LengthUnit,
) {
  if (input.format === "length" && typeof input.value === "number") {
    return formatLength(input.value, unit);
  }
  if (input.format === "number" && typeof input.value === "number") {
    return `${input.value.toFixed(input.precision ?? 2)}${input.suffix ?? ""}`;
  }
  return String(input.value);
}

export function HoverStructuralMetric({
  assessmentModel,
  metric,
  unit,
}: {
  assessmentModel: StructuralAssessmentModel;
  metric: HoverDiningTableStructuralMetric;
  unit: LengthUnit;
}) {
  const [isCalculationExpanded, setIsCalculationExpanded] = useState(false);
  const calculationId = useId();
  return (
    <div
      className="structural-metric"
      data-calculation-expanded={isCalculationExpanded}
      data-metric={metric.key}
      data-score={metric.score}
      role="listitem"
    >
      <div className="structural-metric-heading">
        <div className="structural-metric-title">
          <span>{metric.label}</span>
          <button
            aria-controls={calculationId}
            aria-expanded={isCalculationExpanded}
            aria-label={`Explain ${metric.label} calculation`}
            className="structural-info-button"
            onClick={() => setIsCalculationExpanded((current) => !current)}
            title={`Show the ${metric.label.toLowerCase()} formula and inputs`}
            type="button"
          >
            <Info aria-hidden="true" />
          </button>
        </div>
        <strong>
          {metric.grade} · {metric.score}
        </strong>
      </div>
      <div
        aria-label={`${metric.label}: ${metric.score} out of 100`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={metric.score}
        className="structural-score-track"
        role="meter"
      >
        <span style={{ width: `${metric.score}%` }} />
      </div>
      <small>{metric.detail}</small>
      <div
        aria-label={`${metric.label} calculation details`}
        className="structural-calculation-panel"
        hidden={!isCalculationExpanded}
        id={calculationId}
        role="note"
      >
        <div className="structural-calculation-section">
          <h4>Rationale</h4>
          <p>{metric.calculation.rationale}</p>
          <StructuralReferenceLinks
            assessmentModel={assessmentModel}
            referenceKey={metric.key}
          />
        </div>
        <div className="structural-calculation-section">
          <h4>Formula</h4>
          <code className="structural-formula">
            {metric.calculation.formula}
          </code>
        </div>
        <div className="structural-calculation-section">
          <h4>Current inputs</h4>
          <dl className="structural-calculation-inputs">
            {metric.calculation.inputs.map((input) => (
              <div key={input.key}>
                <dt>
                  <span>{input.label}</span>
                  <code>{input.key}</code>
                </dt>
                <dd>{formatStructuralCalculationInput(input, unit)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="structural-scoring-note">
          {metric.calculation.scoringNote}
        </p>
      </div>
    </div>
  );
}

export function HoverStructuralAssessment({
  modelId,
  modelViewer,
  params,
  unit,
}: {
  modelId: string;
  modelViewer: "dining-table-v1" | "hover-dining-table-v1";
  params: ModelParams;
  unit: LengthUnit;
}) {
  const assessmentModel: StructuralAssessmentModel =
    modelId === "whisperer"
      ? "whisperer"
      : modelViewer === "dining-table-v1"
      ? "dining-table"
      : "hover-dining-table";
  const assessment =
    modelViewer === "dining-table-v1"
      ? getDiningTableStructuralAssessment(params)
      : getHoverDiningTableStructuralAssessment(params);
  const [isOverallCalculationExpanded, setIsOverallCalculationExpanded] =
    useState(false);
  const overallCalculationId = useId();
  const formatDelta = (delta: number) =>
    `${delta > 0 ? "+" : ""}${delta.toFixed(1)}`;
  return (
    <section
      aria-label="Structural wobble assessment"
      className="structural-assessment"
      data-overall-score={assessment.overallScore}
    >
      <div className="structural-score-header">
        <div className="structural-assessment-title">
          <div>
            <p>Geometry-only screening</p>
            <h3>Wobble resistance</h3>
          </div>
          <button
            aria-controls={overallCalculationId}
            aria-expanded={isOverallCalculationExpanded}
            aria-label="Explain overall structural score calculation"
            className="structural-info-button"
            onClick={() =>
              setIsOverallCalculationExpanded((current) => !current)
            }
            title="Show the overall weighting and grade calculation"
            type="button"
          >
            <Info aria-hidden="true" />
          </button>
        </div>
        <div
          aria-label={`Overall structural grade ${assessment.overallGrade}, ${assessment.overallScore} out of 100`}
          className={`structural-grade grade-${assessment.overallGrade.toLowerCase()}`}
        >
          <span>Grade {assessment.overallGrade}</span>
          <strong>{assessment.overallScore}</strong>
        </div>
      </div>
      <p className="structural-disclaimer">
        Higher is better. This compares CAD proportions and support topology;
        it does not certify joints, glue, grain, floor flatness, or durability.
      </p>
      <div
        aria-label="Overall structural score calculation details"
        className="structural-calculation-panel structural-overall-calculation"
        hidden={!isOverallCalculationExpanded}
        id={overallCalculationId}
        role="note"
      >
        <div className="structural-calculation-section">
          <h4>Rationale</h4>
          <p>{assessment.overallCalculation.rationale}</p>
          <StructuralReferenceLinks
            assessmentModel={assessmentModel}
            referenceKey="overall"
          />
        </div>
        <div className="structural-calculation-section">
          <h4>Formula</h4>
          <code className="structural-formula">
            {assessment.overallCalculation.formula}
          </code>
        </div>
        <div className="structural-calculation-section">
          <h4>Current weighted inputs</h4>
          <dl className="structural-calculation-inputs">
            {assessment.metrics.map((metric) => (
              <div key={metric.key}>
                <dt>
                  <span>{metric.label}</span>
                  <code>
                    {(metric.calculation.weight * 100).toFixed(0)}% weight
                  </code>
                </dt>
                <dd>
                  {metric.score} × {metric.calculation.weight.toFixed(2)} ={" "}
                  {(metric.score * metric.calculation.weight).toFixed(1)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="structural-scoring-note">
          {assessment.overallCalculation.scoringNote}
        </p>
      </div>
      <div className="structural-metrics" role="list">
        {assessment.metrics.map((metric) => (
          <HoverStructuralMetric
            assessmentModel={assessmentModel}
            key={metric.key}
            metric={metric}
            unit={unit}
          />
        ))}
      </div>
      <div className="structural-sensitivity">
        <div>
          <h4>Overall-height sensitivity</h4>
          <p>One parameter at a time; all other dimensions stay fixed.</p>
        </div>
        <div className="structural-sensitivity-values">
          {assessment.heightSensitivity.lower ? (
            <span>
              {formatLength(
                assessment.heightSensitivity.lower.heightMm,
                unit,
              )}{" "}
              <strong>
                {assessment.heightSensitivity.lower.score} ({formatDelta(
                  assessment.heightSensitivity.lower.delta,
                )})
              </strong>
            </span>
          ) : null}
          {assessment.heightSensitivity.higher ? (
            <span>
              {formatLength(
                assessment.heightSensitivity.higher.heightMm,
                unit,
              )}{" "}
              <strong>
                {assessment.heightSensitivity.higher.score} ({formatDelta(
                  assessment.heightSensitivity.higher.delta,
                )})
              </strong>
            </span>
          ) : null}
        </div>
      </div>
      <p className="structural-validation-note">
        Build validation: shim-free corner-rock test, measured lateral push at
        tabletop height, loaded deflection, and repeated-load joint inspection.
      </p>
    </section>
  );
}

export function HoverDesignChecks({
  auditExpanded,
  auditItems,
  idPrefix,
  modelId,
  modelViewer,
  onAuditToggle,
  onStructureToggle,
  params,
  structureExpanded,
  unit,
}: {
  auditExpanded: boolean;
  auditItems: AuditItem[];
  idPrefix: string;
  modelId: string;
  modelViewer: "dining-table-v1" | "hover-dining-table-v1";
  onAuditToggle: () => void;
  onStructureToggle: () => void;
  params: ModelParams;
  structureExpanded: boolean;
  unit: LengthUnit;
}) {
  return (
    <>
      <CollapsiblePanelSection
        expanded={structureExpanded}
        id={`${idPrefix}-structure`}
        onToggle={onStructureToggle}
        title="Structure"
      >
        <HoverStructuralAssessment
          modelId={modelId}
          modelViewer={modelViewer}
          params={params}
          unit={unit}
        />
      </CollapsiblePanelSection>
      <CollapsiblePanelSection
        expanded={auditExpanded}
        id={`${idPrefix}-audit`}
        onToggle={onAuditToggle}
        title="Audit"
      >
        <AuditList items={auditItems} />
      </CollapsiblePanelSection>
    </>
  );
}
