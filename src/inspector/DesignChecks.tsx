import type { ReactNode } from "react";
import type { AuditItem } from "../models/types";
import { AuditList, CollapsiblePanelSection } from "./panels";

/** Structure and audit panels of a furniture model. */
export function DesignChecks({
  auditExpanded,
  auditItems,
  children,
  idPrefix,
  onAuditToggle,
  onStructureToggle,
  structureExpanded,
}: {
  auditExpanded: boolean;
  auditItems: AuditItem[];
  children: ReactNode;
  idPrefix: string;
  onAuditToggle: () => void;
  onStructureToggle: () => void;
  structureExpanded: boolean;
}) {
  return (
    <>
      <CollapsiblePanelSection
        expanded={structureExpanded}
        id={`${idPrefix}-structure`}
        onToggle={onStructureToggle}
        title="Structure"
      >
        {children}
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
