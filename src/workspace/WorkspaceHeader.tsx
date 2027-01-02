import {
  ChevronDown,
  Download,
  MoreHorizontal,
  PanelLeftOpen,
} from "lucide-react";
import { useState } from "react";
import { libraryHref, linkTo, modelHref } from "../library/route";
import type { ModelConfig, PrintDefinition } from "../models/definition";
import type { ModelParams } from "../models/types";
import type { RenderMode, ThemeChoice } from "../appTypes";
import { RenderModeControl, OriginalOverlayToggle } from "../inspector/controls";
import { ThemeControl } from "./ThemeControl";

function getExportLabel(
  { export: { label = "Export" } }: PrintDefinition,
  config: ModelConfig,
  params: ModelParams,
) {
  return typeof label === "function" ? label(params, config) : label;
}

export function WorkspaceActionsMenu({
  model,
  params,
  renderMode,
  showOriginal,
  themeChoice,
  onExport,
  definition,
  onExportExtra,
  onRenderModeChange,
  onShowOriginalChange,
  onThemeChoice,
}: {
  model: ModelConfig;
  params: ModelParams;
  renderMode: RenderMode;
  showOriginal: boolean;
  onExport: () => void;
  definition: PrintDefinition;
  onExportExtra: (index: number) => void;
  onRenderModeChange: (renderMode: RenderMode) => void;
  onShowOriginalChange: (checked: boolean) => void;
  onThemeChoice: (choice: ThemeChoice) => void;
  themeChoice: ThemeChoice;
}) {
  const [isOpen, setIsOpen] = useState(false);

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
            <div className="workspace-menu-group workspace-menu-theme">
              <span className="workspace-menu-label">Theme</span>
              <ThemeControl choice={themeChoice} onChange={onThemeChoice} />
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
  model,
  params,
  renderMode,
  showOriginal,
  themeChoice,
  onExport,
  definition,
  onExportExtra,
  onRenderModeChange,
  onShowOriginalChange,
  onThemeChoice,
  onOpenNavigation,
  showNavigationTrigger,
}: {
  model: ModelConfig;
  params: ModelParams;
  renderMode: RenderMode;
  showOriginal: boolean;
  onExport: () => void;
  definition: PrintDefinition;
  onExportExtra: (index: number) => void;
  onRenderModeChange: (renderMode: RenderMode) => void;
  onShowOriginalChange: (checked: boolean) => void;
  onThemeChoice: (choice: ThemeChoice) => void;
  themeChoice: ThemeChoice;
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
          <h1>{model.name}</h1>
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
          model={model}
          onExport={onExport}
          definition={definition}
          onExportExtra={onExportExtra}
          onRenderModeChange={onRenderModeChange}
          onShowOriginalChange={onShowOriginalChange}
          onThemeChoice={onThemeChoice}
          params={params}
          renderMode={renderMode}
          showOriginal={showOriginal}
          themeChoice={themeChoice}
        />
      </div>
    </header>
  );
}
