import { prepareSolidExport } from "./solidExport.mjs";
import solidWasm from "manifold-3d/manifold.wasm?url";
import csgWasm from "manifold-3d-v4/manifold.wasm?url";
import { KeyholeTabsControls } from "./components/KeyholeTabsControls";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CatalogSeedModel, SavedLibraryVersion } from "./LibraryPanel";
import {
  HoverBrochurePanel,
  type BrochureGenerationState,
} from "./components/HoverBrochurePanel";
import {
  buildAuditItems,
  initCsg,
  getDrillBitDiameters,
  getHoverDiningTablePieceCount,
  getDefaultParams,
  getGridfinityUnitCount,
  getParam,
  getParameterLimits,
  isDrillBitDiameterKey,
  snapGridfinityDimension,
  type LengthUnit,
  type ModelDefinition,
  type ModelParams,
} from "./models";
import type { Id } from "../convex/_generated/dataModel";
import {
  type RenderMode,
  type ThemeMode,
  type MobileInspectorSection,
  clamp,
} from "./appTypes";
import {
  BROCHURE_ASSET_KINDS,
  type BrochureAssetKind,
  type BrochureAsset,
  type StoredBrochureAsset,
  type SavedBrochure,
  type BrochureRecordInput,
  type BrochurePersistence,
  type PendingBrochureSave,
  getBrochureClientId,
  requestDiningTableBrochure,
} from "./brochure";
import {
  SIDEBAR_WIDTH_KEY,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
  INSPECTOR_COLLAPSED_WIDTH,
  LIBRARY_SIDEBAR_WIDTH_KEY,
  THEME_STORAGE_KEY,
  LIBRARY_SIDEBAR_MIN_WIDTH,
  LIBRARY_SIDEBAR_MAX_WIDTH,
  LIBRARY_SIDEBAR_COLLAPSED_WIDTH,
  getInitialTheme,
  useMediaQuery,
  getStoredSidebarWidth,
  getStoredLibrarySidebarWidth,
} from "./workspace/preferences";
import { WorkspaceHeader } from "./workspace/WorkspaceHeader";
import { WorkspaceLibrarySidebar } from "./workspace/WorkspaceLibrarySidebar";
import { LoadingShell } from "./workspace/LoadingShell";
import {
  NumberControl,
  ScaleControl,
  AngleControl,
  OriginalOverlayToggle,
} from "./inspector/controls";
import { AuditList, CollapsiblePanelSection } from "./inspector/panels";
import { HoverDesignChecks } from "./inspector/StructureChecks";
import { DrillBitSizesControl } from "./inspector/DrillBitSizesControl";
import {
  RouterMortisePresetControl,
  RouterMortiseAssemblyControl,
  RouterTenonPresetControl,
  RouterTenonGuidePairControl,
  MiterSledBladeSideControl,
  HoverDiningTableParameterControls,
  CompactWallBracketParameterControls,
  MetricNutKnobParameterControls,
  PipeClampBedParameterControls,
  MiterRunnerWedgeParameterControls,
  DividerControls,
  AssemblyPreviewControl,
  HoverAssemblyControl,
  CoreViewControl,
  GridfinityToggle,
  PostGrooveToggle,
  PlateLevelingFeetToggle,
} from "./inspector/legacyControls";
import {
  DRILL_BIT_PARAMETER_KEY_SET,
  clearLinkParams,
  ANGLE_PARAM_KEYS,
  CURVE_PARAM_KEYS,
  OPTION_PARAM_KEYS,
  LEG_GROOVE_PARAM_KEYS,
  PLATE_LEVELING_FOOT_PARAM_KEYS,
  DIVIDER_PARAM_KEYS,
  getInitialUnit,
  getParamsFromUrl,
  writeParamsToUrl,
  writeUrlState,
  getRequestedModelId,
} from "./links";
import {
  getHoverSupportSyncPair,
  isHoverCrossbarSyncActive,
  getHoverSyncedParameterLimits,
  synchronizeHoverCrossbarDimensions,
} from "./models/hoverSync";
import {
  type ViewerHandle,
  getExportFileName,
  HolderViewer,
} from "./viewer/LegacyViewer";
import type { AssemblyMode, CoreViewMode } from "./models/definition";
import { ParameterControls } from "./inspector/ParameterControls";
import { PrintNotes } from "./inspector/PrintNotes";
import { loadKernels } from "./kernels";
import { changeParam, openSavedParams } from "./models/parameters";
import { findPrintDefinition } from "./models/registry";
import { ModelViewer, type ModelViewerHandle } from "./viewer/ModelViewer";

type ModelCatalogEntry = {
  id: string;
  name: string;
  configUrl: string;
};

type ModelCatalog = {
  version: number;
  models: ModelCatalogEntry[];
};

const CATALOG_URL = "/models/index.json";

const DEFAULT_MODEL_ID = "japandi-tray";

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
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [model, setModel] = useState<ModelDefinition | null>(null);
  const [params, setParams] = useState<ModelParams | null>(null);
  const [loadError, setLoadError] = useState("");
  const [unit, setUnit] = useState<LengthUnit>(() => getInitialUnit());
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [assemblyMode, setAssemblyMode] = useState<AssemblyMode>("box");
  const [inspectorWidth, setInspectorWidth] = useState(() => getStoredSidebarWidth());
  const [librarySidebarWidth, setLibrarySidebarWidth] = useState(() =>
    getStoredLibrarySidebarWidth(),
  );
  const [isLibrarySidebarCollapsed, setIsLibrarySidebarCollapsed] =
    useState(false);
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState(false);
  const [isAuditExpanded, setIsAuditExpanded] = useState(true);
  const [isStructureExpanded, setIsStructureExpanded] = useState(true);
  const isCompactWorkspace = useMediaQuery("(max-width: 1240px)");
  const isMobileWorkspace = useMediaQuery("(max-width: 840px)");
  const [isCompactLibraryOpen, setIsCompactLibraryOpen] = useState(false);
  const [mobileInspectorSection, setMobileInspectorSection] =
    useState<MobileInspectorSection>("assembly");
  const [coreViewMode, setCoreViewMode] = useState<CoreViewMode>("surface");
  const [renderMode, setRenderMode] = useState<RenderMode>("solid");
  const [showOriginal, setShowOriginal] = useState(false);
  const [activeVersionId, setActiveVersionId] = useState<Id<"versions"> | null>(
    null,
  );
  const [activeVersionTitle, setActiveVersionTitle] = useState<string | null>(
    null,
  );
  const viewerRef = useRef<(ModelViewerHandle & Partial<ViewerHandle>) | null>(null);
  const brochureAbortRef = useRef<AbortController | null>(null);
  const brochureRequestRef = useRef(0);
  const brochurePendingSaveRef = useRef<PendingBrochureSave | null>(null);
  const [brochureState, setBrochureState] =
    useState<BrochureGenerationState>({ status: "idle" });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(inspectorWidth));
  }, [inspectorWidth]);

  useEffect(() => {
    window.localStorage.setItem(
      LIBRARY_SIDEBAR_WIDTH_KEY,
      String(librarySidebarWidth),
    );
  }, [librarySidebarWidth]);

  useEffect(() => {
    let cancelled = false;

    async function loadCatalog() {
      try {
        const response = await fetch(CATALOG_URL);
        if (!response.ok) {
          throw new Error(`Unable to load ${CATALOG_URL}`);
        }
        const nextCatalog = (await response.json()) as ModelCatalog;
        if (cancelled) {
          return;
        }
        setCatalog(nextCatalog);
        setSelectedModelId((current) => {
          if (current) {
            return current;
          }
          const requestedModelId = getRequestedModelId();
          if (!requestedModelId) {
            const defaultModel =
              nextCatalog.models.find((entry) => entry.id === DEFAULT_MODEL_ID) ??
              nextCatalog.models[0];
            if (!defaultModel) {
              setLoadError("No models are available.");
              return "";
            }
            const url = new URL(window.location.href);
            url.searchParams.set("model", defaultModel.id);
            url.searchParams.delete("theme");
            clearLinkParams(url);
            window.history.replaceState(null, "", url);
            return defaultModel.id;
          }
          const requestedModel = nextCatalog.models.find(
            (entry) => entry.id === requestedModelId,
          );
          if (!requestedModel) {
            setLoadError(`Unknown model "${requestedModelId}"`);
            return "";
          }
          return requestedModel.id;
        });
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      }
    }

    loadCatalog();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!catalog) {
      return undefined;
    }

    if (!selectedModelId) {
      setModel(null);
      setParams(null);
      if (!getRequestedModelId()) {
        setLoadError("");
      }
      return undefined;
    }

    const entry = catalog.models.find((candidate) => candidate.id === selectedModelId);
    if (!entry) {
      setLoadError(`Unknown model "${selectedModelId}"`);
      return undefined;
    }

    const configUrl = entry.configUrl;
    let cancelled = false;
    async function loadModel() {
      try {
        setLoadError("");
        const response = await fetch(configUrl);
        if (!response.ok) {
          throw new Error(`Unable to load ${configUrl}`);
        }
        const nextModel = (await response.json()) as ModelDefinition;
        const nextDefinition = findPrintDefinition(nextModel);
        if (nextDefinition) await loadKernels(nextDefinition);
        if (["simple-box-v1", "weighted-paper-towel-holder-v1", "bandsaw-sled-v1"].includes(nextModel.viewer)) {
          await prepareSolidExport(solidWasm);
        }
        if (nextModel.viewer === "miter-sled-bracket-v1") {
          // Its geometry builders call the CSG kernel synchronously.
          await initCsg({ wasmUrl: csgWasm });
        }
        if (cancelled) {
          return;
        }
        setModel(nextModel);
        setParams(getParamsFromUrl(nextModel));
        setShowOriginal(false);
        setCoreViewMode("surface");
        setRenderMode("solid");
        brochureAbortRef.current?.abort();
        setBrochureState({ status: "idle" });
        setAssemblyMode(
          nextModel.viewer === "hover-dining-table-v1" ? "assembled" : "box",
        );
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      }
    }

    loadModel();
    return () => {
      cancelled = true;
    };
  }, [catalog, selectedModelId]);

  const auditItems = useMemo(() => {
    if (!model || !params) {
      return [];
    }
    return buildAuditItems(params, unit, model);
  }, [model, params, unit]);

  const catalogSeedModels = useMemo<CatalogSeedModel[]>(() => {
    if (!catalog) {
      return [];
    }

    return catalog.models.map((entry) => {
      const isCurrentModel = model?.id === entry.id;
      const seedModel: CatalogSeedModel = {
        key: entry.id,
        name: entry.name,
        configUrl: entry.configUrl,
      };
      if (isCurrentModel) {
        seedModel.description = model.description;
        seedModel.publicStlUrl = model.stl.url;
        seedModel.fileName = model.stl.fileName;
      }
      return seedModel;
    });
  }, [catalog, model]);

  useEffect(() => {
    if (!model || !params || !selectedModelId || model.id !== selectedModelId) {
      return;
    }

    writeUrlState({
      modelId: selectedModelId,
      params,
      unit,
    });
  }, [model, params, selectedModelId, unit]);

  useEffect(() => {
    const generationId = new URLSearchParams(window.location.search).get(
      "brochure",
    );
    if (!generationId || !model || !savedBrochures) return;
    const brochure = savedBrochures.find(
      (candidate) => candidate.generationId === generationId,
    );
    if (!brochure) return;
    if (model.id !== brochure.modelKey) {
      setSelectedModelId(brochure.modelKey);
      return;
    }
    setAssemblyMode("brochure");
    setBrochureState({
      status: "success",
      assets: brochure.assets,
      dimensions: brochure.dimensions,
      generationId: brochure.generationId,
      saved: true,
    });
  }, [model, savedBrochures]);

  const startBrochureGeneration = () => {
    if (
      !model ||
      !params ||
      (model.viewer !== "hover-dining-table-v1" &&
        model.viewer !== "dining-table-v1")
    ) {
      return;
    }
    const viewer = viewerRef.current;
    if (!viewer) {
      setBrochureState({
        status: "error",
        message: "The 3D viewer is not ready yet. Try again in a moment.",
      });
      return;
    }

    setAssemblyMode("brochure");
    const brochureUrl = new URL(window.location.href);
    brochureUrl.searchParams.delete("brochure");
    window.history.replaceState(null, "", brochureUrl);
    const requestId = brochureRequestRef.current + 1;
    brochureRequestRef.current = requestId;
    brochureAbortRef.current?.abort();
    const controller = new AbortController();
    brochureAbortRef.current = controller;
    brochurePendingSaveRef.current = null;
    setBrochureState({ status: "generating" });

    void (async () => {
      const generationId = globalThis.crypto.randomUUID();
      const dimensions = {
        height: getParam(params, "overallHeight"),
        length: getParam(params, "tableLength"),
        topThickness: getParam(params, "topThickness"),
        width: getParam(params, "tableWidth"),
      };
      const record: BrochureRecordInput = {
        clientId: brochureClientId,
        dimensions,
        generationId,
        imageModel: "openai/gpt-image-2",
        modelKey: model.id,
        modelName: model.name,
        params,
        promptVersion: "v4",
        referenceCount: 4,
        outputCount: BROCHURE_ASSET_KINDS.length,
      };
      try {
        await brochurePersistence?.create(record);
        const uploads = await brochurePersistence?.createUploadUrls([
          ...BROCHURE_ASSET_KINDS,
        ]);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const images = await viewer.captureBrochureViews();
        const result = await requestDiningTableBrochure({
          clientId: brochureClientId,
          generationId,
          images,
          model,
          params,
          signal: controller.signal,
          uploads,
        });
        if (brochureRequestRef.current !== requestId) return;

        if (!brochurePersistence) {
          const assets: BrochureAsset[] = result.assets.map((asset) => ({
            kind: asset.kind as BrochureAssetKind,
            imageUrl: asset.imageDataUrl!,
            mediaType: asset.mediaType!,
          }));
          setBrochureState({
            status: "success",
            assets,
            dimensions,
            generationId,
            saved: false,
            saveError: "brochure storage is unavailable",
          });
          return;
        }
        const storedAssets: StoredBrochureAsset[] = result.assets.map(
          (asset) => ({
            kind: asset.kind as BrochureAssetKind,
            storageId: "storageId" in asset ? asset.storageId! : "",
            mediaType: asset.mediaType!,
          }),
        );
        const pendingSave: PendingBrochureSave = {
          assets: storedAssets,
          record: { ...record, imageModel: result.model },
          warnings: result.warnings,
        };
        brochurePendingSaveRef.current = pendingSave;
        setBrochureState({ status: "saving" });
        const saved = await brochurePersistence.complete({
          assets: storedAssets,
          clientId: brochureClientId,
          generationId,
          warnings: result.warnings,
        });
        if (brochureRequestRef.current !== requestId) return;
        const url = new URL(window.location.href);
        url.searchParams.set("brochure", generationId);
        window.history.replaceState(null, "", url);
        brochurePendingSaveRef.current = null;
        setBrochureState({
          status: "success",
          assets: saved.assets,
          dimensions,
          generationId,
          saved: true,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (brochureRequestRef.current === requestId) {
          const message =
            error instanceof Error
              ? error.message
              : "Brochure generation failed. Please try again.";
          const pendingSave = brochurePendingSaveRef.current;
          if (pendingSave?.record.generationId === generationId) {
            setBrochureState({
              status: "error",
              message: `The images were created but could not be added to Brochures: ${message}`,
              retrySave: true,
            });
          } else {
            setBrochureState({ status: "error", message });
            void brochurePersistence?.fail({
              clientId: brochureClientId,
              errorMessage: message,
              generationId,
            });
          }
        }
      }
    })();
  };

  const retryBrochureSave = () => {
    const pendingSave = brochurePendingSaveRef.current;
    if (!pendingSave || !brochurePersistence) return;
    const requestId = brochureRequestRef.current;
    setBrochureState({ status: "saving" });
    void (async () => {
      try {
        await brochurePersistence.create(pendingSave.record);
        const saved = await brochurePersistence.complete({
          assets: pendingSave.assets,
          clientId: brochureClientId,
          generationId: pendingSave.record.generationId,
          warnings: pendingSave.warnings,
        });
        if (brochureRequestRef.current !== requestId) return;
        const url = new URL(window.location.href);
        url.searchParams.set("brochure", pendingSave.record.generationId);
        window.history.replaceState(null, "", url);
        brochurePendingSaveRef.current = null;
        setBrochureState({
          status: "success",
          assets: saved.assets,
          dimensions: pendingSave.record.dimensions,
          generationId: pendingSave.record.generationId,
          saved: true,
        });
      } catch (error) {
        if (brochureRequestRef.current !== requestId) return;
        setBrochureState({
          status: "error",
          message:
            error instanceof Error ? error.message : "Unable to save brochure.",
          retrySave: true,
        });
      }
    })();
  };

  useEffect(() => {
    if (assemblyMode !== "brochure") {
      brochureAbortRef.current?.abort();
      brochureRequestRef.current += 1;
    }
  }, [assemblyMode]);

  useEffect(
    () => () => {
      brochureAbortRef.current?.abort();
    },
    [],
  );

  const changeHoverAssemblyMode = (nextMode: AssemblyMode) => {
    if (nextMode === "brochure") {
      startBrochureGeneration();
      return;
    }
    setAssemblyMode(nextMode);
  };

  const leaveBrochure = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("brochure");
    window.history.replaceState(null, "", url);
    setAssemblyMode(
      model?.viewer === "hover-dining-table-v1" ? "assembled" : "box",
    );
  };

  const definition = model ? findPrintDefinition(model) : undefined;

  const updateParam = (key: string, value: number) => {
    if (!model) {
      return;
    }
    if (definition) {
      setParams(
        (current) => current && changeParam(definition, model, current, key, value),
      );
      return;
    }
    setParams((current) => {
      if (!current) {
        return current;
      }
      const limits =
        model.viewer === "hover-dining-table-v1"
          ? getHoverSyncedParameterLimits(model, current, key)
          : getParameterLimits(model, current, key);
      let nextValue = Math.min(limits.max, Math.max(limits.min, value));
      if (model.id === "wave-dining-table" && key === "bottomSupportStyle") {
        nextValue = 2;
      }
      if (
        model.viewer === "simple-box-v1" &&
        current.gridfinityCompatible >= 0.5 &&
        (key === "length" || key === "width")
      ) {
        nextValue = snapGridfinityDimension(
          nextValue,
          limits.min,
          limits.max,
          model.geometry.gridfinityGridSize,
        );
      }
      const next = {
        ...current,
        [key]: Number(
          nextValue.toFixed(
            model.viewer === "concentric-tube-jig-v1" ||
            model.viewer === "drill-bit-holder-v1" ||
            model.viewer === "metric-nut-knob-v1" ||
            model.viewer === "pipe-clamp-bed-v1" ||
            model.viewer === "keyhole-leveling-tabs-v1" ||
            model.viewer === "miter-runner-wedge-v1" ||
            model.viewer === "router-mortise-jig-v1" ||
            model.viewer === "router-tenon-jig-v1" ||
            model.viewer === "compact-wall-bracket-v1" ||
            model.viewer === "bandsaw-sled-v1" ||
            model.viewer === "miter-sled-bracket-v1"
              ? 4
              : CURVE_PARAM_KEYS.has(key)
                ? 3
                : 1,
          ),
        ),
      };
      if (model.viewer === "drill-bit-holder-v1") {
        for (let pass = 0; pass < 2; pass += 1) {
          for (const parameter of model.parameters) {
            const dependentLimits = getParameterLimits(
              model,
              next,
              parameter.key,
            );
            next[parameter.key] = clamp(
              next[parameter.key],
              dependentLimits.min,
              dependentLimits.max,
            );
          }
        }
      }
      if (
        model.viewer === "metric-nut-knob-v1" ||
        model.viewer === "pipe-clamp-bed-v1" ||
        model.viewer === "keyhole-leveling-tabs-v1" ||
        model.viewer === "miter-runner-wedge-v1"
      ) {
        for (let pass = 0; pass < 2; pass += 1) {
          for (const parameter of model.parameters) {
            const dependentLimits = getParameterLimits(
              model,
              next,
              parameter.key,
            );
            next[parameter.key] = clamp(
              next[parameter.key],
              dependentLimits.min,
              dependentLimits.max,
            );
          }
        }
      }
      if (model.viewer === "router-mortise-jig-v1") {
        for (let pass = 0; pass < 2; pass += 1) {
          for (const parameter of model.parameters) {
            const dependentLimits = getParameterLimits(
              model,
              next,
              parameter.key,
            );
            next[parameter.key] = clamp(
              next[parameter.key],
              dependentLimits.min,
              dependentLimits.max,
            );
          }
        }
      }
      if (model.viewer === "router-tenon-jig-v1") {
        for (let pass = 0; pass < 2; pass += 1) {
          for (const parameter of model.parameters) {
            const dependentLimits = getParameterLimits(
              model,
              next,
              parameter.key,
            );
            next[parameter.key] = clamp(
              next[parameter.key],
              dependentLimits.min,
              dependentLimits.max,
            );
          }
        }
      }
      if (model.viewer === "bandsaw-sled-v1" || model.viewer === "miter-sled-bracket-v1") {
        for (let pass = 0; pass < 2; pass += 1) {
          for (const parameter of model.parameters) {
            const dependentLimits = getParameterLimits(model, next, parameter.key);
            next[parameter.key] = clamp(next[parameter.key], dependentLimits.min, dependentLimits.max);
          }
        }
      }
      if (model.viewer === "compact-wall-bracket-v1") {
        for (let pass = 0; pass < 2; pass += 1) {
          for (const parameter of model.parameters) {
            const dependentLimits = getParameterLimits(
              model,
              next,
              parameter.key,
            );
            next[parameter.key] = clamp(
              next[parameter.key],
              dependentLimits.min,
              dependentLimits.max,
            );
          }
        }
      }
      if (
        model.id === "whisperer" &&
        key === "levelingFeetEnabled" &&
        next.levelingFeetEnabled >= 0.5
      ) {
        for (const footKey of [
          "levelingFootPadThickness",
          "levelingFootRodDiameter",
          "levelingFootExtension",
          "levelingFootRodLength",
          "levelingFootExtension",
        ]) {
          const footLimits = getParameterLimits(model, next, footKey);
          next[footKey] = clamp(
            next[footKey],
            footLimits.min,
            footLimits.max,
          );
        }
      }
      if (model.viewer === "hover-dining-table-v1") {
        if (key === "levelingFeetEnabled" && next.levelingFeetEnabled >= 0.5) {
          const radiusLimits = getParameterLimits(
            model,
            next,
            "frameOuterBottomCornerRadius",
          );
          next.frameOuterBottomCornerRadius = clamp(
            next.frameOuterBottomCornerRadius,
            radiusLimits.min,
            radiusLimits.max,
          );
          const extensionLimits = getParameterLimits(
            model,
            next,
            "levelingFootExtension",
          );
          next.levelingFootExtension = clamp(
            next.levelingFootExtension,
            extensionLimits.min,
            extensionLimits.max,
          );
        }
        const syncPair = getHoverSupportSyncPair(key);
        if (syncPair && isHoverCrossbarSyncActive(next)) {
          const partnerKey = syncPair[0] === key ? syncPair[1] : syncPair[0];
          next[partnerKey] = next[key];
        }
        if (key === "frameSideWidth") {
          const roundoverLimits = getParameterLimits(
            model,
            next,
            "frameEdgeRoundover",
          );
          next.frameEdgeRoundover = clamp(
            current.frameEdgeRoundover,
            roundoverLimits.min,
            roundoverLimits.max,
          );
        } else if (
          key === "topSupportThickness" ||
          (syncPair?.[0] === "topSupportThickness" &&
            isHoverCrossbarSyncActive(next))
        ) {
          next.frameTopRailHeight = Math.max(
            current.frameTopRailHeight,
            next.topSupportThickness,
          );
        }
        if (
          key === "bottomSupportThickness" ||
          (syncPair?.[1] === "bottomSupportThickness" &&
            isHoverCrossbarSyncActive(next))
        ) {
          next.frameBottomRailHeight = Math.max(
            current.frameBottomRailHeight,
            next.bottomSupportThickness,
          );
        }
        if (
          key === "syncCrossbarDimensions" ||
          key === "topSupportStyle" ||
          key === "bottomSupportStyle"
        ) {
          if (key === "topSupportStyle" || key === "bottomSupportStyle") {
            const radiusKeys =
              key === "topSupportStyle"
                ? ["topSupportEdgeRadius"]
                : ["bottomSupportEdgeRadius", "bottomSupportTopEdgeRadius"];
            for (const radiusKey of radiusKeys) {
              const radiusLimits = getParameterLimits(model, next, radiusKey);
              next[radiusKey] = clamp(
                next[radiusKey],
                radiusLimits.min,
                radiusLimits.max,
              );
            }
          }
          return synchronizeHoverCrossbarDimensions(model, next);
        }
      }
      return next;
    });
  };

  const setGridfinityCompatible = (checked: boolean) => {
    if (!model || model.viewer !== "simple-box-v1") return;
    setParams((current) => {
      if (!current) return current;
      if (!checked) {
        return { ...current, gridfinityCompatible: 0 };
      }
      const lengthLimits = getParameterLimits(model, current, "length");
      const widthLimits = getParameterLimits(model, current, "width");
      return {
        ...current,
        gridfinityCompatible: 1,
        length: snapGridfinityDimension(
          current.length,
          lengthLimits.min,
          lengthLimits.max,
          model.geometry.gridfinityGridSize,
        ),
        width: snapGridfinityDimension(
          current.width,
          widthLimits.min,
          widthLimits.max,
          model.geometry.gridfinityGridSize,
        ),
      };
    });
  };

  const addDivider = () => {
    setParams((current) => {
      if (!current) return current;
      const count = Math.min(4, Math.round(current.dividerCount ?? 0));
      if (count >= 4) return current;
      const previousPosition = count > 0 ? current[`dividerPosition${count}`] : 0;
      const suggestedPosition = Math.min(
        current.length - 5,
        Math.max(5, previousPosition + (count > 0 ? 25.4 : current.length / 2)),
      );
      return {
        ...current,
        dividerCount: count + 1,
        [`dividerPosition${count + 1}`]: Number(suggestedPosition.toFixed(1)),
      };
    });
  };

  const removeDivider = (index: number) => {
    setParams((current) => {
      if (!current) return current;
      const count = Math.round(current.dividerCount ?? 0);
      const next: ModelParams = {
        ...current,
        dividerCount: Math.max(0, count - 1),
      };
      for (let slot = index + 1; slot < count; slot += 1) {
        next[`dividerPosition${slot}`] = current[`dividerPosition${slot + 1}`];
      }
      return next;
    });
  };

  const updateDrillBitSizes = (values: number[]) => {
    if (model?.viewer !== "drill-bit-holder-v1") return;
    setParams((current) => {
      if (!current) return current;
      const next: ModelParams = { ...current, bitCount: values.length };
      for (const key of Object.keys(next)) {
        if (isDrillBitDiameterKey(key)) delete next[key];
      }
      values.forEach((value, index) => {
        next[`bitDiameter${index + 1}`] = value;
      });
      for (const key of ["cornerRadius", "edgeBevel"] as const) {
        const limits = getParameterLimits(model, next, key);
        next[key] = clamp(next[key], limits.min, limits.max);
      }
      return next;
    });
  };

  const applyRouterMortisePreset = (
    preset: Extract<
      ModelDefinition,
      { viewer: "router-mortise-jig-v1" }
    >["presets"][number],
  ) => {
    if (model?.viewer !== "router-mortise-jig-v1") return;
    setParams((current) => {
      if (!current) return current;
      const next: ModelParams = {
        ...current,
        mortiseWidth: preset.mortiseWidth,
        mortiseLength: preset.mortiseLength,
        routerBitDiameter: preset.routerBitDiameter,
      };
      for (let pass = 0; pass < 2; pass += 1) {
        for (const parameter of model.parameters) {
          const limits = getParameterLimits(model, next, parameter.key);
          next[parameter.key] = clamp(
            next[parameter.key],
            limits.min,
            limits.max,
          );
        }
      }
      return next;
    });
  };

  const applyRouterTenonPreset = (
    preset: Extract<
      ModelDefinition,
      { viewer: "router-tenon-jig-v1" }
    >["presets"][number],
  ) => {
    if (model?.viewer !== "router-tenon-jig-v1") return;
    setParams((current) => {
      if (!current) return current;
      const next: ModelParams = {
        ...current,
        tenonThickness: preset.tenonThickness,
        tenonWidth: preset.tenonWidth,
        tenonLength: preset.tenonLength,
      };
      for (let pass = 0; pass < 2; pass += 1) {
        for (const parameter of model.parameters) {
          const limits = getParameterLimits(model, next, parameter.key);
          next[parameter.key] = clamp(
            next[parameter.key],
            limits.min,
            limits.max,
          );
        }
      }
      return next;
    });
  };

  const resetParams = () => {
    if (model) {
      setParams(getDefaultParams(model));
    }
  };

  const openModel = (modelId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("model", modelId);
    url.searchParams.set("unit", unit);
    url.searchParams.delete("theme");
    url.searchParams.delete("brochure");
    clearLinkParams(url);
    window.history.replaceState(null, "", url);

    setActiveVersionId(null);
    setActiveVersionTitle(null);
    setLoadError("");
    setModel(null);
    setParams(null);
    setSelectedModelId(modelId);
  };

  const updateTheme = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
  };

  const openLibraryVersion = (version: SavedLibraryVersion) => {
    const url = new URL(window.location.href);
    url.searchParams.set("model", version.modelKey);
    url.searchParams.set("unit", version.unit);
    url.searchParams.delete("theme");
    url.searchParams.delete("brochure");
    writeParamsToUrl(url, version.modelKey, version.params, version.unit);
    window.history.replaceState(null, "", url);

    setUnit(version.unit);
    setActiveVersionId(version._id);
    setActiveVersionTitle(version.title);

    if (definition && model?.id === version.modelKey) {
      setParams(openSavedParams(definition, model, version.params));
    } else if (model?.id === version.modelKey) {
      const nextParams = getDefaultParams(model);
      for (const parameter of model.parameters) {
        const value = version.params[parameter.key];
        if (Number.isFinite(value)) {
          nextParams[parameter.key] = clamp(
            value,
            parameter.limits.min,
            parameter.limits.max,
          );
        }
      }
      if (model.viewer === "drill-bit-holder-v1") {
        const count = version.params.bitCount;
        if (Number.isFinite(count)) {
          nextParams.bitCount = clamp(
            Math.round(count),
            1,
            model.geometry.maximumBitCount,
          );
          for (const [key, value] of Object.entries(version.params)) {
            if (isDrillBitDiameterKey(key) && Number.isFinite(value)) {
              nextParams[key] = clamp(
                value,
                model.geometry.minimumBitDiameter,
                model.geometry.maximumBitDiameter,
              );
            }
          }
        }
      }
      if (
        model.viewer === "metric-nut-knob-v1" ||
        model.viewer === "pipe-clamp-bed-v1" ||
        model.viewer === "keyhole-leveling-tabs-v1" ||
        model.viewer === "miter-runner-wedge-v1"
      ) {
        for (let pass = 0; pass < 2; pass += 1) {
          for (const parameter of model.parameters) {
            const limits = getParameterLimits(model, nextParams, parameter.key);
            nextParams[parameter.key] = clamp(
              nextParams[parameter.key],
              limits.min,
              limits.max,
            );
          }
        }
      }
      setParams(nextParams);
    }

    setSelectedModelId(version.modelKey);
  };

  const openSavedBrochure = (brochure: SavedBrochure) => {
    const url = new URL(window.location.href);
    url.searchParams.set("model", brochure.modelKey);
    url.searchParams.set("brochure", brochure.generationId);
    window.history.replaceState(null, "", url);
    brochurePendingSaveRef.current = null;
    setAssemblyMode("brochure");
    setBrochureState({
      status: "success",
      assets: brochure.assets,
      dimensions: brochure.dimensions,
      generationId: brochure.generationId,
      saved: true,
    });
    setIsCompactLibraryOpen(false);
  };

  const handleSavedVersion = (versionId: Id<"versions">, title: string) => {
    setActiveVersionId(versionId);
    setActiveVersionTitle(title);
  };

  const resizeSidebarBy = (delta: number) => {
    setInspectorWidth((currentWidth) =>
      clamp(
        currentWidth + delta,
        SIDEBAR_MIN_WIDTH,
        SIDEBAR_MAX_WIDTH,
      ),
    );
  };

  const resizeLibrarySidebarBy = (delta: number) => {
    setLibrarySidebarWidth((currentWidth) =>
      clamp(
        currentWidth + delta,
        LIBRARY_SIDEBAR_MIN_WIDTH,
        LIBRARY_SIDEBAR_MAX_WIDTH,
      ),
    );
  };

  const startLibrarySidebarResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const resize = (pointerEvent: PointerEvent) => {
      setLibrarySidebarWidth(
        clamp(
          pointerEvent.clientX,
          LIBRARY_SIDEBAR_MIN_WIDTH,
          LIBRARY_SIDEBAR_MAX_WIDTH,
        ),
      );
    };
    const stopResize = () => {
      window.removeEventListener("pointermove", resize);
      window.removeEventListener("pointerup", stopResize);
      document.body.classList.remove("is-resizing-sidebar");
    };

    document.body.classList.add("is-resizing-sidebar");
    window.addEventListener("pointermove", resize);
    window.addEventListener("pointerup", stopResize, { once: true });
  };

  const startSidebarResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const resize = (pointerEvent: PointerEvent) => {
      setInspectorWidth(
        clamp(
          window.innerWidth - pointerEvent.clientX,
          SIDEBAR_MIN_WIDTH,
          SIDEBAR_MAX_WIDTH,
        ),
      );
    };
    const stopResize = () => {
      window.removeEventListener("pointermove", resize);
      window.removeEventListener("pointerup", stopResize);
      document.body.classList.remove("is-resizing-sidebar");
    };

    document.body.classList.add("is-resizing-sidebar");
    window.addEventListener("pointermove", resize);
    window.addEventListener("pointerup", stopResize, { once: true });
  };

  if (loadError) {
    return <LoadingShell message={loadError} />;
  }

  if (!catalog) {
    return <LoadingShell message="Loading model library" />;
  }

  if (!model || !params) {
    return <LoadingShell message="Loading model" />;
  }

  const inspectorProps = definition && {
    assemblyMode,
    config: model,
    coreViewMode,
    definition,
    onAssemblyModeChange: changeHoverAssemblyMode,
    onChange: updateParam,
    onCoreViewModeChange: setCoreViewMode,
    onUnitChange: setUnit,
    onUpdate: (update: (current: ModelParams) => ModelParams) =>
      setParams((current) => current && update(current)),
    params,
    unit,
  };
  const Controls = definition?.inspector?.Controls ?? ParameterControls;
  const AfterControls = definition?.inspector?.AfterControls;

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
            isLibrarySidebarCollapsed
              ? LIBRARY_SIDEBAR_COLLAPSED_WIDTH
              : librarySidebarWidth
          }px`,
        } as CSSProperties
      }
    >
      <WorkspaceHeader
        activeVersionId={activeVersionId}
        activeVersionTitle={activeVersionTitle}
        convexEnabled={convexEnabled}
        definition={definition}
        exportFileName={
          definition?.export.fileName(params, model) ?? getExportFileName(model, params)
        }
        onExportExtra={(index) => viewerRef.current?.exportExtra(index)}
        model={model}
        onCreateStlBlob={() => viewerRef.current?.getStlBlob() ?? null}
        onExport={() => viewerRef.current?.exportStl()}
        onExportTwoUp={() => viewerRef.current?.exportTwoUpStl?.()}
        onExportLid={() => viewerRef.current?.exportLidStl?.()}
        onExportBoxAndLid={() => viewerRef.current?.exportBoxAndLidStl?.()}
        onExportHoverTemplates={() =>
          viewerRef.current?.exportHoverTemplateStls?.()
        }
        onRenderModeChange={setRenderMode}
        onSavedVersion={handleSavedVersion}
        onShowOriginalChange={setShowOriginal}
        onThemeChange={updateTheme}
        onOpenNavigation={() => setIsCompactLibraryOpen(true)}
        params={params}
        renderMode={renderMode}
        showNavigationTrigger={isCompactWorkspace}
        showOriginal={showOriginal}
        theme={theme}
        unit={unit}
      />

      <div className="app-shell">
        {isCompactWorkspace && isCompactLibraryOpen ? (
          <button
            aria-label="Close workspace navigation"
            className="workspace-library-drawer-mask"
            onClick={() => setIsCompactLibraryOpen(false)}
            type="button"
          />
        ) : null}
        <WorkspaceLibrarySidebar
          activeVersionId={activeVersionId}
          brochures={savedBrochures}
          catalogModels={catalogSeedModels}
          convexEnabled={convexEnabled}
          designChecks={
            (model.viewer === "dining-table-v1" ||
              model.viewer === "hover-dining-table-v1") ? (
              <HoverDesignChecks
                auditExpanded={isAuditExpanded}
                auditItems={auditItems}
                idPrefix="sidebar-design-checks"
                modelId={model.id}
                modelViewer={model.viewer}
                onAuditToggle={() =>
                  setIsAuditExpanded((current) => !current)
                }
                onStructureToggle={() =>
                  setIsStructureExpanded((current) => !current)
                }
                params={params}
                structureExpanded={isStructureExpanded}
                unit={unit}
              />
            ) : null
          }
          isBrochureOpen={assemblyMode === "brochure"}
          isCollapsed={isCompactWorkspace ? false : isLibrarySidebarCollapsed}
          isCompactOpen={isCompactWorkspace && isCompactLibraryOpen}
          selectedModelId={selectedModelId}
          theme={theme}
          onGenerateBrochure={
            model.viewer === "hover-dining-table-v1" ||
            model.viewer === "dining-table-v1"
              ? () => {
                  setIsCompactLibraryOpen(false);
                  startBrochureGeneration();
                }
              : undefined
          }
          onOpenModel={openModel}
          onOpenBrochure={openSavedBrochure}
          onOpenVersion={openLibraryVersion}
          onToggleCollapsed={() =>
            isCompactWorkspace
              ? setIsCompactLibraryOpen(false)
              : setIsLibrarySidebarCollapsed((current) => !current)
          }
        />

        {!isLibrarySidebarCollapsed && !isCompactWorkspace ? (
          <div
            aria-label="Resize model library"
            aria-orientation="vertical"
            aria-valuemax={LIBRARY_SIDEBAR_MAX_WIDTH}
            aria-valuemin={LIBRARY_SIDEBAR_MIN_WIDTH}
            aria-valuenow={librarySidebarWidth}
            className="sidebar-resizer library-resizer"
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                resizeLibrarySidebarBy(-20);
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                resizeLibrarySidebarBy(20);
              } else if (event.key === "Home") {
                event.preventDefault();
                setLibrarySidebarWidth(LIBRARY_SIDEBAR_MIN_WIDTH);
              } else if (event.key === "End") {
                event.preventDefault();
                setLibrarySidebarWidth(LIBRARY_SIDEBAR_MAX_WIDTH);
              }
            }}
            onPointerDown={startLibrarySidebarResize}
            role="separator"
            tabIndex={0}
          />
        ) : null}

        <section
          className="scene-panel"
          aria-label={`${model.name} model viewer`}
        >
          {definition ? (
            <ModelViewer
              assemblyMode={assemblyMode}
              config={model}
              coreViewMode={coreViewMode}
              definition={definition}
              key={model.id}
              onParamChange={updateParam}
              onResetParams={resetParams}
              params={params}
              ref={viewerRef}
              renderMode={renderMode}
              showOriginal={showOriginal}
              theme={theme}
              unit={unit}
            />
          ) : <HolderViewer
            assemblyMode={assemblyMode}
            coreViewMode={coreViewMode}
            key={model.id}
            model={model}
            onResetParams={resetParams}
            onTrayRotationChange={(value) => updateParam("rotation", value)}
            params={params}
            ref={viewerRef as never}
            renderMode={renderMode}
            showOriginal={showOriginal}
            theme={theme}
            unit={unit}
          />}
          {(model.viewer === "hover-dining-table-v1" ||
            model.viewer === "dining-table-v1") &&
          assemblyMode === "brochure" ? (
            <HoverBrochurePanel
              modelName={model.name}
              onBack={leaveBrochure}
              onRegenerate={startBrochureGeneration}
              onRetrySave={retryBrochureSave}
              state={brochureState}
            />
          ) : null}
        </section>

        {!isInspectorCollapsed ? (
          <div
            aria-label="Resize inspector"
            aria-orientation="vertical"
            aria-valuemax={SIDEBAR_MAX_WIDTH}
            aria-valuemin={SIDEBAR_MIN_WIDTH}
            aria-valuenow={inspectorWidth}
            className="sidebar-resizer inspector-resizer"
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                resizeSidebarBy(20);
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                resizeSidebarBy(-20);
              } else if (event.key === "Home") {
                event.preventDefault();
                setInspectorWidth(SIDEBAR_MAX_WIDTH);
              } else if (event.key === "End") {
                event.preventDefault();
                setInspectorWidth(SIDEBAR_MIN_WIDTH);
              }
            }}
            onPointerDown={startSidebarResize}
            role="separator"
            tabIndex={0}
          />
        ) : null}

        <aside
          className={`inspector${isInspectorCollapsed ? " collapsed" : ""}`}
          aria-label="Parameters and audit"
          data-mobile-section={
            model.viewer === "hover-dining-table-v1"
              ? mobileInspectorSection
              : undefined
          }
        >
          {isInspectorCollapsed ? (
            <button
              aria-label="Expand inspector"
              className="inspector-collapse-button"
              onClick={() => setIsInspectorCollapsed(false)}
              title="Expand inspector"
              type="button"
            >
              <PanelRightOpen aria-hidden="true" />
            </button>
          ) : (
            <>
              <header className="inspector-header">
                <div>
                  {model.viewer === "hover-dining-table-v1" ? null : (
                    <p>Model controls</p>
                  )}
                  <h2>Inspector</h2>
                </div>
                <button
                  aria-label="Collapse inspector"
                  className="inspector-collapse-button"
                  onClick={() => setIsInspectorCollapsed(true)}
                  title="Collapse inspector"
                  type="button"
                >
                  <PanelRightClose aria-hidden="true" />
                </button>
              </header>

              {model.viewer === "hover-dining-table-v1" &&
              isMobileWorkspace ? (
                <nav
                  aria-label="Mobile inspector section"
                  className="mobile-workspace-tabs"
                >
                  {(
                    [
                      ["assembly", "Assembly"],
                      ["parameters", "Parameters"],
                      ["checks", "Checks"],
                    ] as const
                  ).map(([section, label]) => (
                    <button
                      aria-pressed={mobileInspectorSection === section}
                      className={
                        mobileInspectorSection === section ? "active" : ""
                      }
                      key={section}
                      onClick={() => setMobileInspectorSection(section)}
                      type="button"
                    >
                      {label}
                    </button>
                  ))}
                </nav>
              ) : null}

              <div className="inspector-body">
                {model.viewer === "hover-dining-table-v1" ? (
                  <section className="panel-section assembly-panel-section">
                    <h2>Assembly</h2>
                    <HoverAssemblyControl
                      onChange={changeHoverAssemblyMode}
                      value={assemblyMode}
                    />
                    <p className="assembly-mode-note">
                      Switch between the assembled model, all{" "}
                      {getHoverDiningTablePieceCount(params)} pieces, the
                      full-size cut sheet, and routing templates.
                    </p>
                  </section>
                ) : null}

                <section className="panel-section model-controls-panel-section">
                  <h2>
                    {model.viewer === "hover-dining-table-v1"
                      ? "Model controls"
                      : "Parameters"}
                  </h2>
                  {definition ? (
                    <>
                      <Controls {...inspectorProps!} />
                      {AfterControls ? <AfterControls {...inspectorProps!} /> : null}
                    </>
                  ) : <>
                  {model.viewer === "router-mortise-jig-v1" ? (
                    <div className="preset-section">
                      <h3>Common mortises</h3>
                      <RouterMortisePresetControl
                        model={model}
                        onSelect={applyRouterMortisePreset}
                        params={params}
                      />
                      <RouterMortiseAssemblyControl onChange={(value) => updateParam("assemblyView", value)} value={getParam(params, "assemblyView")} />
                    </div>
                  ) : null}
                  {model.viewer === "router-tenon-jig-v1" ? (
                    <div className="preset-section">
                      <h3>Common tenons · T × W × L</h3>
                      <RouterTenonPresetControl
                        model={model}
                        onSelect={applyRouterTenonPreset}
                        params={params}
                      />
                      <RouterTenonGuidePairControl
                        onChange={(value) => updateParam("activeGuidePair", value)}
                        value={getParam(params, "activeGuidePair")}
                      />
                    </div>
                  ) : null}
                  {model.viewer === "miter-sled-bracket-v1" ? (
                    <div className="preset-section">
                      <MiterSledBladeSideControl
                        onChange={(value) => updateParam("bladeSide", value)}
                        value={getParam(params, "bladeSide")}
                      />
                    </div>
                  ) : null}
                  {model.viewer === "dining-table-v1" ? (
                    <>
                      <ScaleControl
                        limits={getParameterLimits(model, params, "mockScale")}
                        onChange={(value) => updateParam("mockScale", value)}
                        value={getParam(params, "mockScale")}
                      />
                      {model.id === "whisperer" ? (
                        <OriginalOverlayToggle
                          checked={getParam(params, "levelingFeetEnabled") >= 0.5}
                          label="Use independent leveling feet"
                          onChange={(checked) =>
                            updateParam("levelingFeetEnabled", checked ? 1 : 0)
                          }
                        />
                      ) : null}
                      {Number.isFinite(params.legGrooveEnabled) ? (
                        <PostGrooveToggle
                          checked={params.legGrooveEnabled >= 0.5}
                          onChange={(checked) =>
                            updateParam("legGrooveEnabled", checked ? 1 : 0)
                          }
                        />
                      ) : null}
                      {Number.isFinite(params.levelingFeetEnabled) ? (
                        <PlateLevelingFeetToggle
                          checked={params.levelingFeetEnabled >= 0.5}
                          onChange={(checked) =>
                            updateParam("levelingFeetEnabled", checked ? 1 : 0)
                          }
                        />
                      ) : null}
                    </>
                  ) : null}
                  {model.viewer === "keyhole-leveling-tabs-v1" ? (
                    <KeyholeTabsControls
                      config={model}
                      params={params}
                      onChange={updateParam}
                    />
                  ) : model.viewer === "pipe-clamp-bed-v1" ? (
                    <PipeClampBedParameterControls
                      model={model}
                      onChange={updateParam}
                      onUnitChange={setUnit}
                      params={params}
                      unit={unit}
                    />
                  ) : model.viewer === "miter-runner-wedge-v1" ? (
                    <MiterRunnerWedgeParameterControls
                      model={model}
                      onChange={updateParam}
                      onUnitChange={setUnit}
                      params={params}
                      unit={unit}
                    />
                  ) : model.viewer === "metric-nut-knob-v1" ? (
                    <MetricNutKnobParameterControls
                      model={model}
                      onChange={updateParam}
                      onUnitChange={setUnit}
                      params={params}
                      unit={unit}
                    />
                  ) : model.viewer === "compact-wall-bracket-v1" ? (
                    <CompactWallBracketParameterControls
                      model={model}
                      onChange={updateParam}
                      onUnitChange={setUnit}
                      params={params}
                      unit={unit}
                    />
                  ) : model.viewer === "hover-dining-table-v1" ? (
                    <HoverDiningTableParameterControls
                      model={model}
                      onChange={updateParam}
                      onUnitChange={setUnit}
                      params={params}
                      unit={unit}
                    />
                  ) : model.parameters
                    .filter((parameter) => {
                      if (
                        model.viewer === "dining-table-v1" &&
                        Number.isFinite(params.legGrooveEnabled) &&
                        params.legGrooveEnabled < 0.5 &&
                        LEG_GROOVE_PARAM_KEYS.has(parameter.key)
                      ) {
                        return false;
                      }
                      if (
                        model.viewer === "dining-table-v1" &&
                        Number.isFinite(params.levelingFeetEnabled) &&
                        params.levelingFeetEnabled < 0.5 &&
                        PLATE_LEVELING_FOOT_PARAM_KEYS.has(parameter.key)
                      ) {
                        return false;
                      }
                      return (
                        parameter.key !== "mockScale" &&
                        !(
                          model.viewer === "router-tenon-jig-v1" &&
                          parameter.key === "activeGuidePair"
                        ) &&
                        !DRILL_BIT_PARAMETER_KEY_SET.has(parameter.key) &&
                        !ANGLE_PARAM_KEYS.has(parameter.key) &&
                        !CURVE_PARAM_KEYS.has(parameter.key) &&
                        !DIVIDER_PARAM_KEYS.has(parameter.key) &&
                        !OPTION_PARAM_KEYS.has(parameter.key)
                      );
                    })
                    .map((parameter) => (
                      <NumberControl
                        key={parameter.key}
                        label={parameter.label}
                        limits={getParameterLimits(model, params, parameter.key)}
                        onChange={(value) => updateParam(parameter.key, value)}
                        onUnitChange={setUnit}
                        preferFineStep={parameter.key.endsWith("Clearance")}
                        unit={unit}
                        valueMm={params[parameter.key]}
                      />
                    ))}
                  {model.viewer === "simple-box-v1" ? (
                    <GridfinityToggle
                      checked={params.gridfinityCompatible >= 0.5}
                      lengthUnits={getGridfinityUnitCount(
                        params.length,
                        getParameterLimits(model, params, "length").min,
                        getParameterLimits(model, params, "length").max,
                        model.geometry.gridfinityGridSize,
                      )}
                      onChange={setGridfinityCompatible}
                      widthUnits={getGridfinityUnitCount(
                        params.width,
                        getParameterLimits(model, params, "width").min,
                        getParameterLimits(model, params, "width").max,
                        model.geometry.gridfinityGridSize,
                      )}
                    />
                  ) : null}
                  {model.viewer === "door-lock-adapter-v1" ? (
                    <AngleControl
                      label="Inner cutout rotation"
                      limits={getParameterLimits(
                        model,
                        params,
                        "cutoutRotation",
                      )}
                      onChange={(value) => updateParam("cutoutRotation", value)}
                      value={getParam(params, "cutoutRotation")}
                    />
                  ) : null}
                  </>}
                </section>

                {definition ? (
                  <>
                    {definition.inspector?.sections?.map(({ title, Content }) => (
                      <section className="panel-section" key={title}>
                        <h2>{title}</h2>
                        <Content {...inspectorProps!} />
                      </section>
                    ))}
                    {definition.inspector?.notes ? (
                      <PrintNotes config={model} notes={definition.inspector.notes} />
                    ) : null}
                  </>
                ) : <>

                {model.viewer === "drill-bit-holder-v1" ? (
                  <section className="panel-section">
                    <h2>Bit sizes</h2>
                    <DrillBitSizesControl
                      bitDiameters={getDrillBitDiameters(params, model)}
                      maximumBitCount={model.geometry.maximumBitCount}
                      maximumBitDiameter={model.geometry.maximumBitDiameter}
                      minimumBitDiameter={model.geometry.minimumBitDiameter}
                      onChange={updateDrillBitSizes}
                      unit={unit}
                    />
                  </section>
                ) : null}

                {model.viewer === "metric-nut-knob-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Fit &amp; print notes</h2>
                    <ul>
                      <li>Print with the broad handle face and nut opening on the build plate</li>
                      <li>Bolt bore = nominal bolt diameter + diametral clearance</li>
                      <li>Nut pocket = measured across-flats size + across-flats clearance</li>
                      <li>Base/top guard diameters may differ to create a tapered spacer</li>
                    </ul>
                    <p>
                      Metric nut thickness varies by standard and style. Measure
                      the actual nut and test a short fit coupon or one knob
                      before committing to a production batch. The geometry
                      audit checks printable topology and minimum material, not
                      torque capacity or pull-out strength.
                    </p>
                  </section>
                ) : null}

                {model.viewer === "pipe-clamp-bed-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Fit &amp; print notes</h2>
                    <ul>
                      <li>Print with the broad support face on the build plate and both clips opening upward</li>
                      <li>The blue pipe is a fit preview and is excluded from STL exports</li>
                      <li>Use Tough PLA, at least four perimeters, and avoid placing a seam at either clip root</li>
                      <li>Snap the bed straight down; peel one edge upward to remove it instead of twisting the full 7-inch body</li>
                    </ul>
                    <p>
                      Print the short fit coupon first and inspect for whitening,
                      cracks, or excessive looseness on the actual pipe. Adjust
                      total clearance and clip retention before printing the
                      full bed.
                    </p>
                    <a
                      download={model.fitCouponStl.fileName}
                      href={model.fitCouponStl.url}
                    >
                      Download default fit coupon STL
                    </a>
                  </section>
                ) : null}

                {model.viewer === "miter-runner-wedge-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Fit &amp; print notes</h2>
                    <ul>
                      <li>Measure the slot at the front, middle, and rear; use the smallest reading</li>
                      <li>Finished runner width = measured slot width − total running clearance</li>
                      <li>The fixed Main Part is already 18.8 mm wide, so this wedge can only add width</li>
                      <li>Print with either broad face on the build plate; no supports are required</li>
                    </ul>
                    <p>
                      Start with 0.15–0.25 mm total clearance for a typical
                      FDM print, then verify the complete runner by hand before
                      attaching a jig or sled. Printer, material, and slot
                      variation can shift the best setting.
                    </p>
                  </section>
                ) : null}

                {model.viewer === "router-mortise-jig-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Print set &amp; hardware</h2>
                    <ul>
                      <li>2 deck-rail STLs + 2 cross-stop STLs</li>
                      <li>2 under-deck fence-jaw STLs</li>
                      <li>1 positioning-bridge STL</li>
                      <li>1 centering-base STL + 2 centering-fence STLs</li>
                      <li>12 M5 heat-set inserts</li>
                      <li>8 M5 × 18 mm rail/centering screws + 4 M5 × 16 mm stop screws with 32 mm washers</li>
                    </ul>
                    <p>
                      Match screw length to thickness changes. Router, bushing,
                      cutter, knobs, washers, screws, clamps, and sample stock are
                      preview-only. Test all three setups on scrap and use shallow passes.
                    </p>
                  </section>
                ) : null}

                {model.viewer === "router-tenon-jig-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Print set &amp; hardware</h2>
                    <ul>
                      <li>1 base-bridge STL</li>
                      <li>2 individual cheek-guide STLs</li>
                      <li>2 individual edge-guide STLs</li>
                      <li>8 M5 heat-set inserts</li>
                      <li>8 M5 × 16 mm knob screws + 16 mm washers at the defaults</li>
                    </ul>
                    <p>
                      Install one opposing guide pair in the recessed floor; its
                      top seats flush with the raised platform. Use both screws
                      in every guide. The 150 mm auxiliary sub-base, router, bit,
                      depth-stop band, hardware, and sample stock are preview-only.
                      Measure your actual sub-base and screw stack, clamp the
                      setup, and prove it with shallow passes on scrap.
                    </p>
                  </section>
                ) : null}

                {model.viewer === "miter-sled-bracket-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Print set, wood &amp; hardware</h2>
                    <ul>
                      <li>Print: triangular bracket, base down</li>
                      <li>Print: locating rail, outer face down with the tongue up</li>
                      <li>Print first: dovetail fit coupons at 0.25 / 0.30 / 0.35 mm (4 / 5 / 6 notches)</li>
                      <li>Wood: 19 mm plywood base with a straight edge parallel to the runner; straight hardwood fence</li>
                      <li>4 #8 × 3/4 in pan-head screws through the flange into the fence</li>
                      <li>3 #8 × 1 in washer-head screws + washers in the round base holes</li>
                      <li>2 M3 × 14 mm screws + 2 M3 nuts in the captive slots</li>
                    </ul>
                    <ol>
                      <li>With the saw disconnected, check the plywood edge runs parallel to the runner.</li>
                      <li>Drop the M3 nuts into their slots, slide the rail in from the open end until it stops, and snug the M3 screws without pulling the lip out of line.</li>
                      <li>Hold the full lip against the plywood edge, check the flange with a 45° square, then drive the base screws.</li>
                      <li>Pilot and fasten the fence against the flange; check it is vertical and straight.</li>
                      <li>Confirm the blade envelope through full travel, then prove accuracy with paired test miters against a 90° square.</li>
                    </ol>
                    <p>
                      Printed parts are blue; wood and hardware are preview only. Values are starting CAD
                      parameters, not certified tolerances—print the coupons first and inspect the joint regularly.
                    </p>
                  </section>
                ) : null}

                {model.viewer === "bandsaw-sled-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Wood, print set &amp; hardware</h2>
                    <ul>
                      <li>Wood: 1 plywood base, 1 sacrificial fence, 1 hardwood runner</li>
                      <li>Print: 2 gusseted fence-bracket STLs</li>
                      <li>Print: 2 captive M6 lock-knob STLs</li>
                      <li>4 M5 heat-set inserts for the printed bracket backs</li>
                      <li>4 M5 × 25 mm bolts + 14 mm washers through the wood fence</li>
                      <li>2 M6 screw-in inserts in the wood base</li>
                      <li>2 M6 × 25 mm bolts + 18 mm washers captured by the knobs</li>
                    </ul>
                    <p>
                      The fence slot grows with the bracket while retaining 12 mm at each end,
                      so the longest 8 in foot provides just over 7 in of slot length.
                      The triangular gusset stays independently adjustable and defaults shorter to save filament.
                      The wood-base depth expands as needed to keep the nominal foot supported.
                    </p>
                    <p>
                      Tan parts are wood cut/drill parts, light gray and black parts are printed,
                      steel hardware is dark, and threaded inserts are brass. Square the fence,
                      tighten both knobs, and cut the kerf only after the sled tracks correctly.
                    </p>
                  </section>
                ) : null}

                {model.viewer === "compact-wall-bracket-v1" ? (
                  <section className="panel-section print-notes">
                    <h2>Two-up print</h2>
                    <ul>
                      <li>Single-bracket STL for individual placement</li>
                      <li>Two-up STL with the configured gap already applied</li>
                      <li>Broad chamfered faces rest on the build plate at Z = 0</li>
                      <li>25.6 mm depth, 10 mm base, and 6.4 mm diagonal/web minimums</li>
                    </ul>
                    <p>
                      The supplied source body has no bolt bores or countersinks,
                      so the remake does not invent or resize a bolt interface.
                      The shorter span improves the geometric lever arm, but this
                      model does not certify material, layer bonding, wall
                      attachment, fasteners, or load capacity. Confirm the final
                      two-copy layout in your slicer, then proof-load the installed
                      pair gradually.
                    </p>
                  </section>
                ) : null}

                {model.viewer === "simple-box-v1" ? (
                  <section className="panel-section">
                    <h2>Assembly proof</h2>
                    <AssemblyPreviewControl
                      onChange={setAssemblyMode}
                      value={assemblyMode}
                    />
                  </section>
                ) : null}

                {model.viewer === "simple-box-v1" ? (
                  <section className="panel-section">
                    <h2>Dividers</h2>
                    <DividerControls
                      model={model}
                      onAdd={addDivider}
                      onPositionChange={(index, value) =>
                        updateParam(`dividerPosition${index + 1}`, value)
                      }
                      onRemove={removeDivider}
                      onUnitChange={setUnit}
                      params={params}
                      unit={unit}
                    />
                  </section>
                ) : null}

                {model.viewer === "weighted-paper-towel-holder-v1" ? (
                  <section className="panel-section">
                    <h2>Weighted Center</h2>
                    <CoreViewControl
                      onChange={setCoreViewMode}
                      value={coreViewMode}
                    />
                  </section>
                ) : null}
                </>}

                {(model.viewer === "dining-table-v1" ||
                  model.viewer === "hover-dining-table-v1") ? (
                  isCompactWorkspace ? (
                    <div className="inspector-design-checks">
                      <HoverDesignChecks
                        auditExpanded={isAuditExpanded}
                        auditItems={auditItems}
                        idPrefix="inspector-design-checks"
                        modelId={model.id}
                        modelViewer={model.viewer}
                        onAuditToggle={() =>
                          setIsAuditExpanded((current) => !current)
                        }
                        onStructureToggle={() =>
                          setIsStructureExpanded((current) => !current)
                        }
                        params={params}
                        structureExpanded={isStructureExpanded}
                        unit={unit}
                      />
                    </div>
                  ) : null
                ) : (
                  <CollapsiblePanelSection
                    expanded={isAuditExpanded}
                    id="inspector-audit"
                    onToggle={() => setIsAuditExpanded((current) => !current)}
                    title="Audit"
                  >
                    <AuditList items={auditItems} />
                  </CollapsiblePanelSection>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
