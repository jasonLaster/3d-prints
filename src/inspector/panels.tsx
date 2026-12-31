import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import type { AuditItem } from "../models/types";

export function AuditList({ items }: { items: AuditItem[] }) {
  return (
    <div className="audit-list">
      {items.map((item) => (
        <div className="audit-row" key={item.label}>
          <span className={`status-dot ${item.status}`} />
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}

export function CollapsiblePanelSection({
  children,
  expanded,
  id,
  onToggle,
  title,
}: {
  children: ReactNode;
  expanded: boolean;
  id: string;
  onToggle: () => void;
  title: string;
}) {
  const contentId = `${id}-content`;
  return (
    <section
      className="panel-section collapsible-panel-section"
      data-expanded={expanded}
    >
      <h2>
        <button
          aria-controls={contentId}
          aria-expanded={expanded}
          className="panel-section-toggle"
          onClick={onToggle}
          type="button"
        >
          <span>{title}</span>
          <ChevronDown aria-hidden="true" />
        </button>
      </h2>
      <div
        className="collapsible-panel-content"
        hidden={!expanded}
        id={contentId}
      >
        {children}
      </div>
    </section>
  );
}
