import { House, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { SavedBrochure } from "../brochure";
import type { CatalogEntry } from "../library/catalog";
import { ModelIndex } from "../library/ModelIndex";
import { libraryHref, linkTo } from "../library/route";
import { SiteName } from "../library/SiteName";
import { WorkspaceSavedBrochures } from "./SavedWork";
import "../library/library.css";

export type WorkspaceLibrarySidebarProps = {
  brochures?: SavedBrochure[];
  convexEnabled: boolean;
  designChecks: ReactNode | null;
  isCollapsed: boolean;
  isCompactOpen: boolean;
  models: CatalogEntry[];
  selectedModelId: string;
  /** Only for models that have brochures. */
  onGenerateBrochure?: () => void;
  onOpenModel: (modelId: string) => void;
  onOpenBrochure: (brochure: SavedBrochure) => void;
  onToggleCollapsed: () => void;
};

/** The library's model index, framed as a panel of the editor. */
export function WorkspaceLibrarySidebar({
  brochures,
  convexEnabled,
  designChecks,
  isCollapsed,
  isCompactOpen,
  models,
  selectedModelId,
  onGenerateBrochure,
  onOpenModel,
  onOpenBrochure,
  onToggleCollapsed,
}: WorkspaceLibrarySidebarProps) {
  const [query, setQuery] = useState("");
  const selectedModelName =
    models.find(({ id }) => id === selectedModelId)?.name ?? "Selected model";

  if (isCollapsed) {
    return (
      <aside aria-label="Workspace model library" className="workspace-library-sidebar collapsed">
        <button
          aria-label="Expand model library"
          className="library-collapse-button"
          onClick={onToggleCollapsed}
          title="Expand model library"
          type="button"
        >
          <PanelLeftOpen aria-hidden="true" />
        </button>
        <a
          aria-label="All models"
          className="library-collapse-button"
          title="All models"
          {...linkTo(libraryHref())}
        >
          <House aria-hidden="true" />
        </a>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Workspace model library"
      className={`workspace-library-sidebar${isCompactOpen ? " compact-open" : ""}`}
    >
      <div className="workspace-library-topbar">
        <SiteName />
        <button
          aria-label="Collapse model library"
          className="library-collapse-button"
          onClick={onToggleCollapsed}
          title="Collapse model library"
          type="button"
        >
          <PanelLeftClose aria-hidden="true" />
        </button>
      </div>
      <ModelIndex
        activeId={selectedModelId}
        models={models}
        onOpenModel={onOpenModel}
        onQueryChange={setQuery}
        panels={
          designChecks || onGenerateBrochure ? (
            <div className="workspace-index-panels">
              {designChecks ? (
                <div aria-label="Hover-table design checks" className="workspace-design-checks">
                  {designChecks}
                </div>
              ) : null}
              {onGenerateBrochure ? (
                <WorkspaceSavedBrochures
                  brochures={brochures}
                  convexEnabled={convexEnabled}
                  onGenerateBrochure={onGenerateBrochure}
                  onOpenBrochure={onOpenBrochure}
                  selectedModelId={selectedModelId}
                  selectedModelName={selectedModelName}
                />
              ) : null}
            </div>
          ) : null
        }
        query={query}
        shown={isCompactOpen}
      />
    </aside>
  );
}
