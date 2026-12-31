import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import type { Id } from "../convex/_generated/dataModel";
import type { RenderMode, ThemeMode } from "./appTypes";
import { type BrochurePersistence, type SavedBrochure, getBrochureClientId } from "./brochure";
import { HoverBrochurePanel } from "./components/HoverBrochurePanel";
import { DesignChecks } from "./inspector/DesignChecks";
import { type ChecksState, Inspector } from "./inspector/Inspector";
import type { CatalogSeedModel, SavedLibraryVersion } from "./LibraryPanel";
import {
  clearLinkParams,
  getInitialUnit,
  readLinkParams,
  writeParamsToUrl,
  writeUrlState,
} from "./links";
import { buildAuditItems } from "./models";
import type { AssemblyMode, CoreViewMode, InspectorProps } from "./models/definition";
import { changeParam, openSavedParams } from "./models/parameters";
import { getPrintDefinition } from "./models/registry";
import { getDefaultParams } from "./models/shared";
import type { LengthUnit, ModelParams } from "./models/types";
import { ModelViewer, type ModelViewerHandle } from "./viewer/ModelViewer";
import { LoadingShell } from "./workspace/LoadingShell";
import { PanelResizer } from "./workspace/PanelResizer";
import {
  INSPECTOR_COLLAPSED_WIDTH,
  LIBRARY_SIDEBAR_COLLAPSED_WIDTH,
  LIBRARY_SIDEBAR_MAX_WIDTH,
  LIBRARY_SIDEBAR_MIN_WIDTH,
  LIBRARY_SIDEBAR_WIDTH_KEY,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_KEY,
  THEME_STORAGE_KEY,
  getInitialTheme,
  getStoredLibrarySidebarWidth,
  getStoredSidebarWidth,
  useMediaQuery,
} from "./workspace/preferences";
import { useBrochure } from "./workspace/useBrochure";
import { useModelLibrary } from "./workspace/useModelLibrary";
import { WorkspaceHeader } from "./workspace/WorkspaceHeader";
import { WorkspaceLibrarySidebar } from "./workspace/WorkspaceLibrarySidebar";

export default function App({
  brochureClientId = getBrochureClientId(),
  brochurePersistence,
  convexEnabled = false,
  savedBrochures,
}: {
  brochureClientId?: string;
  brochurePersistence?: BrochurePersistence;
  convexEnabled?: boolean;
  savedBrochures?: SavedBrochure[];
}) {
  const [params, setParams] = useState<ModelParams | null>(null);
  const [unit, setUnit] = useState<LengthUnit>(() => getInitialUnit());
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [assemblyMode, setAssemblyMode] = useState<AssemblyMode>("box");
  const [coreViewMode, setCoreViewMode] = useState<CoreViewMode>("surface");
  const [renderMode, setRenderMode] = useState<RenderMode>("solid");
  const [showOriginal, setShowOriginal] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(getStoredSidebarWidth);
  const [libraryWidth, setLibraryWidth] = useState(getStoredLibrarySidebarWidth);
  const [isLibraryCollapsed, setIsLibraryCollapsed] = useState(false);
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState(false);
  const [isAuditExpanded, setIsAuditExpanded] = useState(true);
  const [isStructureExpanded, setIsStructureExpanded] = useState(true);
  const [isLibraryDrawerOpen, setIsLibraryDrawerOpen] = useState(false);
  const isCompact = useMediaQuery("(max-width: 1240px)");
  const isMobile = useMediaQuery("(max-width: 840px)");
  const [version, setVersion] = useState<{ id: Id<"versions">; title: string } | null>(null);
  const viewerRef = useRef<ModelViewerHandle>(null);

  const library = useModelLibrary((config) => {
    const definition = getPrintDefinition(config);
    setParams(
      readLinkParams(definition, config, new URLSearchParams(window.location.search)),
    );
    setShowOriginal(false);
    setCoreViewMode("surface");
    setRenderMode("solid");
    brochure.resetBrochure();
    setAssemblyMode(definition.initialAssemblyMode ?? "box");
  });
  const { catalog, loadError, model, selectedModelId } = library;
  const definition = model ? getPrintDefinition(model) : null;

  const brochure = useBrochure({
    assemblyMode,
    brochureClientId,
    brochurePersistence,
    canGenerate: Boolean(definition?.furniture),
    model,
    onAssemblyModeChange: setAssemblyMode,
    onOpenModel: library.selectModel,
    params,
    savedBrochures,
    viewerRef,
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(inspectorWidth));
  }, [inspectorWidth]);

  useEffect(() => {
    window.localStorage.setItem(LIBRARY_SIDEBAR_WIDTH_KEY, String(libraryWidth));
  }, [libraryWidth]);

  useEffect(() => {
    if (model && params && model.id === selectedModelId) {
      writeUrlState({ modelId: model.id, params, unit });
    }
  }, [model, params, selectedModelId, unit]);

  const auditItems = useMemo(
    () => (model && params ? buildAuditItems(params, unit, model) : []),
    [model, params, unit],
  );

  const catalogModels = useMemo<CatalogSeedModel[]>(
    () =>
      (catalog?.models ?? []).map(({ id, name, configUrl }) => ({
        key: id,
        name,
        configUrl,
        ...(model?.id === id && {
          description: model.description,
          publicStlUrl: model.stl.url,
          fileName: model.stl.fileName,
        }),
      })),
    [catalog, model],
  );

  if (loadError) return <LoadingShell message={loadError} />;
  if (!catalog) return <LoadingShell message="Loading model library" />;
  if (!model || !definition || !params) return <LoadingShell message="Loading model" />;

  const updateParams = (update: (current: ModelParams) => ModelParams) =>
    setParams((current) => current && update(current));

  const updateParam = (key: string, value: number) =>
    updateParams((current) => changeParam(definition, model, current, key, value));

  const changeAssemblyMode = (mode: AssemblyMode) =>
    mode === "brochure" ? brochure.startBrochureGeneration() : setAssemblyMode(mode);

  const leaveBrochure = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("brochure");
    window.history.replaceState(null, "", url);
    setAssemblyMode(definition.initialAssemblyMode ?? "box");
  };

  const openModel = (modelId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("model", modelId);
    url.searchParams.set("unit", unit);
    url.searchParams.delete("theme");
    url.searchParams.delete("brochure");
    clearLinkParams(url);
    window.history.replaceState(null, "", url);

    setVersion(null);
    setParams(null);
    library.openModel(modelId);
  };

  const openVersion = (saved: SavedLibraryVersion) => {
    const url = new URL(window.location.href);
    url.searchParams.set("model", saved.modelKey);
    url.searchParams.set("unit", saved.unit);
    url.searchParams.delete("theme");
    url.searchParams.delete("brochure");
    writeParamsToUrl(url, saved.modelKey, saved.params, saved.unit);
    window.history.replaceState(null, "", url);

    setUnit(saved.unit);
    setVersion({ id: saved._id, title: saved.title });
    if (model.id === saved.modelKey) {
      setParams(openSavedParams(definition, model, saved.params));
    }
    library.selectModel(saved.modelKey);
  };

  const viewProps = { assemblyMode, config: model, coreViewMode, params, unit };
  const inspectorProps: InspectorProps = {
    ...viewProps,
    onAssemblyModeChange: changeAssemblyMode,
    onChange: updateParam,
    onCoreViewModeChange: setCoreViewMode,
    onUnitChange: setUnit,
    onUpdate: updateParams,
  };
  const checks: ChecksState = {
    auditExpanded: isAuditExpanded,
    auditItems,
    onAuditToggle: () => setIsAuditExpanded((current) => !current),
    onStructureToggle: () => setIsStructureExpanded((current) => !current),
    structureExpanded: isStructureExpanded,
  };
  const { furniture } = definition;

  return (
    <main
      className="workspace-shell"
      style={
        {
          "--inspector-width": `${inspectorWidth}px`,
          "--inspector-panel-width": `${
            isInspectorCollapsed ? INSPECTOR_COLLAPSED_WIDTH : inspectorWidth
          }px`,
          "--library-sidebar-width": `${
            isLibraryCollapsed ? LIBRARY_SIDEBAR_COLLAPSED_WIDTH : libraryWidth
          }px`,
        } as CSSProperties
      }
    >
      <WorkspaceHeader
        activeVersionId={version?.id ?? null}
        activeVersionTitle={version?.title ?? null}
        convexEnabled={convexEnabled}
        definition={definition}
        exportFileName={definition.export.fileName(params, model)}
        model={model}
        onCreateStlBlob={() => viewerRef.current?.getStlBlob() ?? null}
        onExport={() => viewerRef.current?.exportStl()}
        onExportExtra={(index) => viewerRef.current?.exportExtra(index)}
        onOpenNavigation={() => setIsLibraryDrawerOpen(true)}
        onRenderModeChange={setRenderMode}
        onSavedVersion={(id, title) => setVersion({ id, title })}
        onShowOriginalChange={setShowOriginal}
        onThemeChange={setTheme}
        params={params}
        renderMode={renderMode}
        showNavigationTrigger={isCompact}
        showOriginal={showOriginal}
        theme={theme}
        unit={unit}
      />

      <div className="app-shell">
        {isCompact && isLibraryDrawerOpen ? (
          <button
            aria-label="Close workspace navigation"
            className="workspace-library-drawer-mask"
            onClick={() => setIsLibraryDrawerOpen(false)}
            type="button"
          />
        ) : null}
        <WorkspaceLibrarySidebar
          activeVersionId={version?.id ?? null}
          brochures={savedBrochures}
          catalogModels={catalogModels}
          convexEnabled={convexEnabled}
          designChecks={
            furniture ? (
              <DesignChecks {...checks} idPrefix="sidebar-design-checks">
                <furniture.Checks config={model} params={params} unit={unit} />
              </DesignChecks>
            ) : null
          }
          isBrochureOpen={assemblyMode === "brochure"}
          isCollapsed={!isCompact && isLibraryCollapsed}
          isCompactOpen={isCompact && isLibraryDrawerOpen}
          onGenerateBrochure={
            furniture
              ? () => {
                  setIsLibraryDrawerOpen(false);
                  brochure.startBrochureGeneration();
                }
              : undefined
          }
          onOpenBrochure={(saved) => {
            brochure.openSavedBrochure(saved);
            setIsLibraryDrawerOpen(false);
          }}
          onOpenModel={openModel}
          onOpenVersion={openVersion}
          onToggleCollapsed={() =>
            isCompact
              ? setIsLibraryDrawerOpen(false)
              : setIsLibraryCollapsed((current) => !current)
          }
          selectedModelId={selectedModelId}
          theme={theme}
        />

        {!isLibraryCollapsed && !isCompact ? (
          <PanelResizer
            className="library-resizer"
            label="Resize model library"
            max={LIBRARY_SIDEBAR_MAX_WIDTH}
            min={LIBRARY_SIDEBAR_MIN_WIDTH}
            onChange={setLibraryWidth}
            side="left"
            width={libraryWidth}
          />
        ) : null}

        <section aria-label={`${model.name} model viewer`} className="scene-panel">
          <ModelViewer
            {...viewProps}
            definition={definition}
            key={model.id}
            onParamChange={updateParam}
            onResetParams={() => setParams(getDefaultParams(model))}
            ref={viewerRef}
            renderMode={renderMode}
            showOriginal={showOriginal}
            theme={theme}
          />
          {furniture && assemblyMode === "brochure" ? (
            <HoverBrochurePanel
              modelName={model.name}
              onBack={leaveBrochure}
              onRegenerate={brochure.startBrochureGeneration}
              onRetrySave={brochure.retryBrochureSave}
              state={brochure.brochureState}
            />
          ) : null}
        </section>

        {!isInspectorCollapsed ? (
          <PanelResizer
            className="inspector-resizer"
            label="Resize inspector"
            max={SIDEBAR_MAX_WIDTH}
            min={SIDEBAR_MIN_WIDTH}
            onChange={setInspectorWidth}
            side="right"
            width={inspectorWidth}
          />
        ) : null}

        <Inspector
          {...inspectorProps}
          checks={checks}
          collapsed={isInspectorCollapsed}
          definition={definition}
          isCompact={isCompact}
          isMobile={isMobile}
          onCollapsedChange={setIsInspectorCollapsed}
        />
      </div>
    </main>
  );
}
