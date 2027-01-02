import {
  ChevronDown,
  Download,
  MoreHorizontal,
  Moon,
  PanelLeftOpen,
  Sun,
} from "lucide-react";
import { useState } from "react";
import { LibraryUnavailableMessage, SaveForkControls } from "../LibraryPanel";
import { libraryHref, linkTo, modelHref } from "../library/route";
import type { ModelConfig, PrintDefinition } from "../models/definition";
import type { LengthUnit, ModelParams } from "../models/types";
import type { Id } from "../../convex/_generated/dataModel";
import type { RenderMode, ThemeMode } from "../appTypes";
import { RenderModeControl, OriginalOverlayToggle } from "../inspector/controls";

function getExportLabel(
  { export: { label = "Export" } }: PrintDefinition,
  config: ModelConfig,
  params: ModelParams,
) {
  return typeof label === "function" ? label(params, config) : label;
}

export function WorkspaceActionsMenu({
  activeVersionId,
  convexEnabled,
  exportFileName,
  model,
  params,
  renderMode,
  showOriginal,
  theme,
  unit,
  onCreateStlBlob,
  onExport,
  definition,
  onExportExtra,
  onRenderModeChange,
  onSavedVersion,
  onShowOriginalChange,
  onThemeChange,
}: {
  activeVersionId: Id<"versions"> | null;
  convexEnabled: boolean;
  exportFileName: string;
  model: ModelConfig;
  params: ModelParams;
  renderMode: RenderMode;
  showOriginal: boolean;
  theme: ThemeMode;
  unit: LengthUnit;
  onCreateStlBlob: () => Blob | null;
  onExport: () => void;
  definition: PrintDefinition;
  onExportExtra: (index: number) => void;
  onRenderModeChange: (renderMode: RenderMode) => void;
  onSavedVersion: (versionId: Id<"versions">, title: string) => void;
  onShowOriginalChange: (checked: boolean) => void;
  onThemeChange: (theme: ThemeMode) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const isDark = theme === "dark";

  return (
    <div
      className="workspace-actions-menu-shell"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setIsOpen(false);
        }
      }}
    >
      <button
        aria-expanded={isOpen}
        aria-label="Workspace actions"
        className="workspace-actions-trigger"
        onClick={() => setIsOpen((current) => !current)}
        title="Workspace actions"
        type="button"
      >
        <MoreHorizontal aria-hidden="true" />
        <ChevronDown aria-hidden="true" />
      </button>
      {isOpen ? (
        <>
          <div
            aria-hidden="true"
            className="workspace-actions-mask"
            onMouseDown={() => setIsOpen(false)}
          />
          <div
            aria-label="Workspace actions"
            className="workspace-actions-menu"
            role="dialog"
          >
            <div className="workspace-menu-group">
              {convexEnabled ? (
                <SaveForkControls
                  activeVersionId={activeVersionId}
                  currentModel={{ id: model.id, name: model.name }}
                  exportFileName={exportFileName}
                  onCreateStlBlob={onCreateStlBlob}
                  onSavedVersion={onSavedVersion}
                  params={params}
                  theme={theme}
                  unit={unit}
                />
              ) : (
                <LibraryUnavailableMessage>
                  Library sync is unavailable here. You can still edit and export;
                  Save/Fork return when Convex reconnects.
                </LibraryUnavailableMessage>
              )}
            </div>
            <div className="workspace-menu-group">
              <button
                aria-label={isDark ? "Use light theme" : "Use dark theme"}
                onClick={() => onThemeChange(isDark ? "light" : "dark")}
                type="button"
              >
                {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
                {isDark ? "Light theme" : "Dark theme"}
              </button>
            </div>
            <div
              aria-label="Rendering settings"
              className="workspace-menu-group workspace-rendering-settings"
            >
              <span className="workspace-menu-label">Rendering</span>
              <RenderModeControl
                onChange={onRenderModeChange}
                value={renderMode}
              />
              {definition.scene.original?.toggle === false ? null : (
                <OriginalOverlayToggle
                  checked={showOriginal}
                  label={definition.scene.original?.label}
                  onChange={onShowOriginalChange}
                />
              )}
            </div>
            <div className="workspace-menu-group">
              <button className="primary-action" onClick={onExport} type="button">
                <Download aria-hidden="true" />
                {getExportLabel(definition, model, params)}
              </button>
              {definition.export.extras?.map(({ label }, index) => (
                <button key={label} onClick={() => onExportExtra(index)} type="button">
                  <Download aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function WorkspaceHeader({
  activeVersionId,
  activeVersionTitle,
  convexEnabled,
  exportFileName,
  model,
  params,
  renderMode,
  showOriginal,
  theme,
  unit,
  onCreateStlBlob,
  onExport,
  definition,
  onExportExtra,
  onRenderModeChange,
  onSavedVersion,
  onShowOriginalChange,
  onThemeChange,
  onOpenNavigation,
  showNavigationTrigger,
}: {
  activeVersionId: Id<"versions"> | null;
  activeVersionTitle: string | null;
  convexEnabled: boolean;
  exportFileName: string;
  model: ModelConfig;
  params: ModelParams;
  renderMode: RenderMode;
  showOriginal: boolean;
  theme: ThemeMode;
  unit: LengthUnit;
  onCreateStlBlob: () => Blob | null;
  onExport: () => void;
  definition: PrintDefinition;
  onExportExtra: (index: number) => void;
  onRenderModeChange: (renderMode: RenderMode) => void;
  onSavedVersion: (versionId: Id<"versions">, title: string) => void;
  onShowOriginalChange: (checked: boolean) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onOpenNavigation: () => void;
  showNavigationTrigger: boolean;
}) {
  return (
    <header className="workspace-header">
      <div className="workspace-title">
        <div>
          <p>
            <a {...linkTo(libraryHref())}>3D Prints</a>
            <span aria-hidden="true"> / </span>
            <a {...linkTo(modelHref(model.id))}>Model page</a>
          </p>
          <h1>{activeVersionTitle ?? model.name}</h1>
        </div>
      </div>
      <div className="workspace-actions">
        {showNavigationTrigger ? (
          <button
            aria-label="Open workspace navigation"
            className="workspace-quick-action workspace-navigation-trigger"
            onClick={onOpenNavigation}
            title="Open model library and design checks"
            type="button"
          >
            <PanelLeftOpen aria-hidden="true" />
          </button>
        ) : null}
        <WorkspaceActionsMenu
          activeVersionId={activeVersionId}
          convexEnabled={convexEnabled}
          exportFileName={exportFileName}
          model={model}
          onCreateStlBlob={onCreateStlBlob}
          onExport={onExport}
          definition={definition}
          onExportExtra={onExportExtra}
          onRenderModeChange={onRenderModeChange}
          onSavedVersion={onSavedVersion}
          onShowOriginalChange={onShowOriginalChange}
          onThemeChange={onThemeChange}
          params={params}
          renderMode={renderMode}
          showOriginal={showOriginal}
          theme={theme}
          unit={unit}
        />
      </div>
    </header>
  );
}
