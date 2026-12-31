import {
  ChevronRight,
  Clock3,
  Images,
  Layers3,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  filterLibraryModels,
  type CatalogSeedModel,
  type SavedLibraryVersion,
} from "../LibraryPanel";
import { MiniModelViewer } from "../components/MiniModelViewer";
import type { Id } from "../../convex/_generated/dataModel";
import type { ThemeMode } from "../appTypes";
import type { SavedBrochure } from "../brochure";
import { WorkspaceSavedBrochures, WorkspaceSavedVersions } from "./SavedWork";

export type WorkspaceLibrarySidebarProps = {
  activeVersionId: Id<"versions"> | null;
  brochures?: SavedBrochure[];
  catalogModels: CatalogSeedModel[];
  convexEnabled: boolean;
  designChecks: ReactNode | null;
  isBrochureOpen: boolean;
  isCollapsed: boolean;
  isCompactOpen: boolean;
  selectedModelId: string;
  theme: ThemeMode;
  onGenerateBrochure?: () => void;
  onOpenModel: (modelId: string) => void;
  onOpenBrochure: (brochure: SavedBrochure) => void;
  onOpenVersion: (version: SavedLibraryVersion) => void;
  onToggleCollapsed: () => void;
};

export function WorkspaceLibrarySidebar({
  activeVersionId,
  brochures,
  catalogModels,
  convexEnabled,
  designChecks,
  isBrochureOpen,
  isCollapsed,
  isCompactOpen,
  selectedModelId,
  theme,
  onGenerateBrochure,
  onOpenModel,
  onOpenBrochure,
  onOpenVersion,
  onToggleCollapsed,
}: WorkspaceLibrarySidebarProps) {
  const [activeSection, setActiveSection] = useState<
    "models" | "versions" | "brochures" | "checks"
  >("models");
  const [query, setQuery] = useState("");
  const hasDesignChecks = designChecks !== null;
  const filteredModels = useMemo(
    () => filterLibraryModels(catalogModels, query),
    [catalogModels, query],
  );
  const selectedModelName =
    catalogModels.find((modelEntry) => modelEntry.key === selectedModelId)?.name ??
    "Selected model";

  useEffect(() => {
    if (hasDesignChecks) {
      setActiveSection("checks");
    } else {
      setActiveSection((current) =>
        current === "checks" ? "models" : current,
      );
    }
  }, [hasDesignChecks, selectedModelId]);

  useEffect(() => {
    if (isBrochureOpen) {
      setActiveSection("brochures");
    }
  }, [isBrochureOpen]);

  if (isCollapsed) {
    return (
      <aside
        className="workspace-library-sidebar collapsed"
        aria-label="Workspace model library"
      >
        <button
          aria-label="Expand model library"
          className="library-collapse-button"
          onClick={onToggleCollapsed}
          title="Expand model library"
          type="button"
        >
          <PanelLeftOpen aria-hidden="true" />
        </button>
        <button
          aria-label="Show models"
          className={activeSection === "models" ? "active" : ""}
          onClick={() => {
            setActiveSection("models");
            onToggleCollapsed();
          }}
          title="Model Library"
          type="button"
        >
          <Layers3 aria-hidden="true" />
        </button>
        <button
          aria-label="Show saved versions"
          className={activeSection === "versions" ? "active" : ""}
          onClick={() => {
            setActiveSection("versions");
            onToggleCollapsed();
          }}
          title="Saved Versions"
          type="button"
        >
          <Clock3 aria-hidden="true" />
        </button>
        <button
          aria-label="Show brochures"
          className={activeSection === "brochures" ? "active" : ""}
          onClick={() => {
            setActiveSection("brochures");
            onToggleCollapsed();
          }}
          title="Brochures"
          type="button"
        >
          <Images aria-hidden="true" />
        </button>
        {hasDesignChecks ? (
          <button
            aria-label="Show design checks"
            className={activeSection === "checks" ? "active" : ""}
            onClick={() => {
              setActiveSection("checks");
              onToggleCollapsed();
            }}
            title="Design checks"
            type="button"
          >
            <SlidersHorizontal aria-hidden="true" />
          </button>
        ) : null}
      </aside>
    );
  }

  return (
    <aside
      className={`workspace-library-sidebar${isCompactOpen ? " compact-open" : ""}`}
      aria-label="Workspace model library"
    >
      <div className="workspace-library-topbar">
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

      <nav className="workspace-library-nav" aria-label="Workspace library sections">
        <button
          className={activeSection === "models" ? "active" : ""}
          onClick={() => setActiveSection("models")}
          type="button"
        >
          <Layers3 aria-hidden="true" />
          Model Library
        </button>
        <button
          className={activeSection === "versions" ? "active" : ""}
          onClick={() => setActiveSection("versions")}
          type="button"
        >
          <Clock3 aria-hidden="true" />
          Saved Versions
        </button>
        <button
          className={activeSection === "brochures" ? "active" : ""}
          onClick={() => setActiveSection("brochures")}
          type="button"
        >
          <Images aria-hidden="true" />
          Brochures
        </button>
        {hasDesignChecks ? (
          <button
            className={activeSection === "checks" ? "active" : ""}
            onClick={() => setActiveSection("checks")}
            type="button"
          >
            <SlidersHorizontal aria-hidden="true" />
            Design checks
          </button>
        ) : null}
      </nav>

      {activeSection === "models" ? (
        <div className="workspace-sidebar-section workspace-models-section">
          <div className="workspace-sidebar-section-heading">
            <span>Models</span>
          </div>
          <label className="workspace-library-search">
            <Search aria-hidden="true" />
            <input
              aria-label="Search workspace models"
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Search models..."
              type="search"
              value={query}
            />
            <SlidersHorizontal aria-hidden="true" />
          </label>
          <div className="workspace-model-list">
            {filteredModels.map((modelEntry) => {
              const isActive = modelEntry.key === selectedModelId;
              return (
                <article
                  className={`workspace-model-card${isActive ? " active" : ""}`}
                  key={modelEntry.key}
                >
                  <MiniModelViewer
                    configUrl={modelEntry.configUrl}
                    modelKey={modelEntry.key}
                    modelName={modelEntry.name}
                    theme={theme}
                  />
                  <button
                    aria-current={isActive ? "page" : undefined}
                    aria-label={`Open ${modelEntry.name}`}
                    className="workspace-model-card-open"
                    onClick={() => onOpenModel(modelEntry.key)}
                    type="button"
                  >
                    <span className="workspace-model-card-copy">
                      <strong>{modelEntry.name}</strong>
                      <span>
                        {modelEntry.description ?? "Parametric STL model"}
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      ) : activeSection === "versions" ? (
        <WorkspaceSavedVersions
          activeVersionId={activeVersionId}
          convexEnabled={convexEnabled}
          selectedModelId={selectedModelId}
          selectedModelName={selectedModelName}
          onOpenVersion={onOpenVersion}
        />
      ) : activeSection === "brochures" ? (
        <WorkspaceSavedBrochures
          brochures={brochures}
          convexEnabled={convexEnabled}
          onGenerateBrochure={onGenerateBrochure}
          onOpenBrochure={onOpenBrochure}
          selectedModelId={selectedModelId}
          selectedModelName={selectedModelName}
        />
      ) : (
        <div
          aria-label="Hover-table design checks"
          className="workspace-design-checks"
        >
          {designChecks}
        </div>
      )}
    </aside>
  );
}
