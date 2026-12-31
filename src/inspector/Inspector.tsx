import { PanelRightClose, PanelRightOpen, Redo2, Undo2 } from "lucide-react";
import { useState } from "react";
import type { MobileInspectorSection } from "../appTypes";
import { SliceEstimate } from "../components/SliceEstimate";
import { FitLibrarySection } from "../fits/FitLibrarySection";
import type { InspectorProps, PrintDefinition } from "../models/definition";
import type { AuditItem } from "../models/types";
import { DesignChecks } from "./DesignChecks";
import { AuditList, CollapsiblePanelSection } from "./panels";
import { ParameterControls } from "./ParameterControls";
import { PrintNotes } from "./PrintNotes";

const MOBILE_SECTIONS: [MobileInspectorSection, string][] = [
  ["assembly", "Assembly"],
  ["parameters", "Parameters"],
  ["checks", "Checks"],
];

export type ChecksState = {
  auditExpanded: boolean;
  auditItems: AuditItem[];
  onAuditToggle: () => void;
  onStructureToggle: () => void;
  structureExpanded: boolean;
};

export function Inspector({
  checks,
  collapsed,
  definition,
  history,
  isCompact,
  isMobile,
  onCollapsedChange,
  ...props
}: InspectorProps & {
  checks: ChecksState;
  collapsed: boolean;
  definition: PrintDefinition;
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  isCompact: boolean;
  isMobile: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}) {
  const [mobileSection, setMobileSection] = useState<MobileInspectorSection>("assembly");
  const { furniture, inspector } = definition;
  const Assembly = furniture?.Assembly;
  const AfterControls = inspector?.AfterControls;

  return (
    <aside
      className={`inspector${collapsed ? " collapsed" : ""}`}
      aria-label="Parameters and audit"
      data-mobile-section={Assembly ? mobileSection : undefined}
    >
      {collapsed ? (
        <button
          aria-label="Expand inspector"
          className="inspector-collapse-button"
          onClick={() => onCollapsedChange(false)}
          title="Expand inspector"
          type="button"
        >
          <PanelRightOpen aria-hidden="true" />
        </button>
      ) : (
        <>
          <header className="inspector-header">
            <div>
              {Assembly ? null : <p>Model controls</p>}
              <h2>Inspector</h2>
            </div>
            <div className="inspector-actions">
              <button
                aria-label="Undo parameter change"
                className="inspector-collapse-button"
                disabled={!history.canUndo}
                onClick={history.undo}
                title="Undo (Ctrl+Z or ⌘Z)"
                type="button"
              >
                <Undo2 aria-hidden="true" />
              </button>
              <button
                aria-label="Redo parameter change"
                className="inspector-collapse-button"
                disabled={!history.canRedo}
                onClick={history.redo}
                title="Redo (Ctrl+Shift+Z or ⇧⌘Z)"
                type="button"
              >
                <Redo2 aria-hidden="true" />
              </button>
              <button
                aria-label="Collapse inspector"
                className="inspector-collapse-button"
                onClick={() => onCollapsedChange(true)}
                title="Collapse inspector"
                type="button"
              >
                <PanelRightClose aria-hidden="true" />
              </button>
            </div>
          </header>

          {Assembly && isMobile ? (
            <nav aria-label="Mobile inspector section" className="mobile-workspace-tabs">
              {MOBILE_SECTIONS.map(([section, label]) => (
                <button
                  aria-pressed={mobileSection === section}
                  className={mobileSection === section ? "active" : ""}
                  key={section}
                  onClick={() => setMobileSection(section)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </nav>
          ) : null}

          <div className="inspector-body">
            {Assembly ? (
              <section className="panel-section assembly-panel-section">
                <h2>Assembly</h2>
                <Assembly {...props} />
              </section>
            ) : null}

            <section className="panel-section model-controls-panel-section">
              <h2>{Assembly ? "Model controls" : "Parameters"}</h2>
              {inspector?.Controls ? (
                <inspector.Controls {...props} />
              ) : (
                <ParameterControls {...props} definition={definition} />
              )}
              {AfterControls ? <AfterControls {...props} /> : null}
            </section>

            <FitLibrarySection />

            {inspector?.sections?.map(({ title, Content }) => (
              <section className="panel-section" key={title}>
                <h2>{title}</h2>
                <Content {...props} />
              </section>
            ))}
            {inspector?.notes ? (
              <PrintNotes config={props.config} notes={inspector.notes} />
            ) : null}

            <SliceEstimate modelId={props.config.id} params={props.params} />

            {!furniture ? (
              <CollapsiblePanelSection
                expanded={checks.auditExpanded}
                id="inspector-audit"
                onToggle={checks.onAuditToggle}
                title="Audit"
              >
                <AuditList items={checks.auditItems} />
              </CollapsiblePanelSection>
            ) : isCompact ? (
              <div className="inspector-design-checks">
                <DesignChecks {...checks} idPrefix="inspector-design-checks">
                  <furniture.Checks {...props} />
                </DesignChecks>
              </div>
            ) : null}
          </div>
        </>
      )}
    </aside>
  );
}
