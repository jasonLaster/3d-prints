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
import {
  getParam,
  type LengthUnit,
  type ModelDefinition,
  type ModelParams,
} from "../models";
import type { ModelConfig, PrintDefinition } from "../models/definition";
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
  onExportTwoUp,
  onExportLid,
  onExportBoxAndLid,
  onExportHoverTemplates,
  onRenderModeChange,
  onSavedVersion,
  onShowOriginalChange,
  onThemeChange,
}: {
  activeVersionId: Id<"versions"> | null;
  convexEnabled: boolean;
  exportFileName: string;
  model: ModelDefinition;
  params: ModelParams;
  renderMode: RenderMode;
  showOriginal: boolean;
  theme: ThemeMode;
  unit: LengthUnit;
  onCreateStlBlob: () => Blob | null;
  onExport: () => void;
  definition?: PrintDefinition;
  onExportExtra: (index: number) => void;
  onExportTwoUp: () => void;
  onExportLid: () => void;
  onExportBoxAndLid: () => void;
  onExportHoverTemplates: () => void;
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
              {definition ? (
                definition.scene.original?.toggle !== false && (
                  <OriginalOverlayToggle
                    checked={showOriginal}
                    label={definition.scene.original?.label}
                    onChange={onShowOriginalChange}
                  />
                )
              ) : model.viewer !== "dining-table-v1" &&
              model.viewer !== "hover-dining-table-v1" ? (
                <OriginalOverlayToggle
                  checked={showOriginal}
                  label={
                    model.viewer === "weighted-paper-towel-holder-v1"
                      ? "Original inlay"
                      : model.viewer === "compact-wall-bracket-v1"
                        ? "Default compact STL"
                      : "Original STL"
                  }
                  onChange={onShowOriginalChange}
                />
              ) : null}
            </div>
            <div className="workspace-menu-group">
              <button className="primary-action" onClick={onExport} type="button">
                <Download aria-hidden="true" />
                {definition
                  ? getExportLabel(definition, model, params)
                  : model.viewer === "dining-table-v1" &&
                (model.id !== "whisperer" ||
                  getParam(params, "levelingFeetEnabled") >= 0.5)
                  ? "Export two-color STLs"
                  : model.viewer === "router-mortise-jig-v1"
                    ? "Export 10 individual STLs"
                  : model.viewer === "router-tenon-jig-v1"
                    ? "Export 5 individual STLs"
                  : model.viewer === "miter-sled-bracket-v1"
                    ? "Export bracket, rail & coupon STLs"
                  : model.viewer === "bandsaw-sled-v1"
                    ? "Export 4 printed-part STLs"
                  : model.viewer === "compact-wall-bracket-v1"
                    ? "Export single STL"
                  : "Export"}
              </button>
              {definition?.export.extras?.map(({ label }, index) => (
                <button key={label} onClick={() => onExportExtra(index)} type="button">
                  <Download aria-hidden="true" />
                  {label}
                </button>
              ))}
              {!definition && model.viewer === "compact-wall-bracket-v1" ? (
                <button onClick={onExportTwoUp} type="button">
                  <Download aria-hidden="true" />
                  Export two-up STL
                </button>
              ) : null}
              {!definition && model.viewer === "simple-box-v1" ? (
                <>
                  <button onClick={onExportLid} type="button">
                    <Download aria-hidden="true" />
                    Export lid
                  </button>
                  <button onClick={onExportBoxAndLid} type="button">
                    <Download aria-hidden="true" />
                    Export box + lid
                  </button>
                </>
              ) : null}
              {!definition && model.viewer === "hover-dining-table-v1" ? (
                <button onClick={onExportHoverTemplates} type="button">
                  <Download aria-hidden="true" />
                  Export routing-template STL set
                </button>
              ) : null}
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
  onExportTwoUp,
  onExportLid,
  onExportBoxAndLid,
  onExportHoverTemplates,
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
  model: ModelDefinition;
  params: ModelParams;
  renderMode: RenderMode;
  showOriginal: boolean;
  theme: ThemeMode;
  unit: LengthUnit;
  onCreateStlBlob: () => Blob | null;
  onExport: () => void;
  definition?: PrintDefinition;
  onExportExtra: (index: number) => void;
  onExportTwoUp: () => void;
  onExportLid: () => void;
  onExportBoxAndLid: () => void;
  onExportHoverTemplates: () => void;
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
          <p>{model.subtitle}</p>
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
          onExportTwoUp={onExportTwoUp}
          onExportLid={onExportLid}
          onExportBoxAndLid={onExportBoxAndLid}
          onExportHoverTemplates={onExportHoverTemplates}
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
