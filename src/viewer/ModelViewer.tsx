import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  type RenderMode,
  type ThemeMode,
  type ViewPreset,
  type ViewerInteractionMode,
  RENDER_MODE_LABELS,
} from "../appTypes";
import { PrintReview } from "../components/PrintReview";
import type {
  AssemblyMode,
  CoreViewMode,
  ModelConfig,
  PrintDefinition,
} from "../models/definition";
import type { LengthUnit, ModelParams } from "../models/types";
import { createWoodTexture } from "../woodTexture";
import { Workbench } from "../workbench/Workbench";
import { getBrochureCameras, getCameraView, placeCamera } from "./camera";
import { ModelObject } from "./modelObject";
import { createPrintFiles, downloadPrintFiles, type PrintFile } from "./printFiles";
import { createStage, type Stage } from "./stage";
import { OrientationCube, ViewerToolRail } from "./ViewerChrome";

export type ModelViewerHandle = {
  /** The printed parts at the current settings, one STL each. */
  getPrintFiles: () => PrintFile[];
  /** All printed geometry in one STL. This is what a saved version stores. */
  getStlBlob: () => Blob | null;
  /** Download what the main Export button offers. */
  exportStl: () => void;
  /** Download one of the definition's `export.extras`. */
  exportExtra: (index: number) => void;
  captureBrochureViews: () => Promise<string[]>;
  resetCamera: () => void;
  setView: (preset: ViewPreset) => void;
};

export type ModelViewerProps = {
  definition: PrintDefinition;
  config: ModelConfig;
  params: ModelParams;
  unit: LengthUnit;
  theme: ThemeMode;
  renderMode: RenderMode;
  coreViewMode: CoreViewMode;
  assemblyMode: AssemblyMode;
  showOriginal: boolean;
  onResetParams: () => void;
  onParamChange: (key: string, value: number) => void;
};

/** The 3D view of one model. Give it `key={config.id}` so each model starts fresh. */
export const ModelViewer = forwardRef<ModelViewerHandle, ModelViewerProps>(
  function ModelViewer(props, ref) {
    const { config, definition, params, unit, theme, renderMode, assemblyMode } = props;
    const latest = useRef(props);
    latest.current = props;
    const containerRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<Stage | null>(null);
    const objectRef = useRef<ModelObject | null>(null);
    const reviewOpen = useRef(false);
    const workbenchFrame = useRef<(() => boolean) | null>(null);
    const getStage = useCallback(() => stageRef.current, []);
    const [ready, setReady] = useState(false);
    const [interactionMode, setInteractionMode] = useState<ViewerInteractionMode>("orbit");
    const [cubeTransform, setCubeTransform] = useState("rotateX(-28deg) rotateY(34deg)");

    const onReviewChange = useCallback((open: boolean) => {
      reviewOpen.current = open;
    }, []);

    const updateCube = useCallback(() => {
      if (stageRef.current) setCubeTransform(stageRef.current.cubeTransform());
    }, []);

    const setView = useCallback(
      (preset: ViewPreset) => {
        const stage = stageRef.current;
        if (!stage) return;
        const { camera, controls } = stage;
        const view = getCameraView(
          definition,
          config,
          latest.current.params,
          camera.aspect,
        );
        const { position, up } = placeCamera(preset, view, definition.camera);
        camera.up.copy(up);
        camera.position.copy(position);
        camera.lookAt(view.target);
        controls.target.copy(view.target);
        controls.update();
        updateCube();
      },
      [config, definition, updateCube],
    );
    const resetCamera = useCallback(() => setView("iso"), [setView]);

    const printFiles = useCallback(() => {
      const object = objectRef.current;
      if (!object) return null;
      return createPrintFiles(
        definition,
        config,
        latest.current.params,
        object.body.geometry,
      );
    }, [config, definition]);
    const getPrintFiles = useCallback(() => printFiles()?.parts() ?? [], [printFiles]);

    const captureBrochureViews = useCallback(async () => {
      const stage = stageRef.current;
      if (!stage) throw new Error("The 3D model is not ready for brochure capture.");
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const { camera, controls, renderer, scene } = stage;
      const saved = {
        position: camera.position.clone(),
        up: camera.up.clone(),
        target: controls.target.clone(),
        damping: controls.enableDamping,
      };
      const view = getCameraView(definition, config, latest.current.params, camera.aspect);
      const captures: string[] = [];
      controls.enableDamping = false;
      try {
        for (const position of getBrochureCameras(view)) {
          camera.up.set(0, 0, 1);
          camera.position.copy(position);
          controls.target.copy(view.target);
          controls.update();
          renderer.render(scene, camera);
          captures.push(renderer.domElement.toDataURL("image/jpeg", 0.86));
        }
      } finally {
        camera.up.copy(saved.up);
        camera.position.copy(saved.position);
        controls.target.copy(saved.target);
        controls.enableDamping = saved.damping;
        controls.update();
        renderer.render(scene, camera);
        updateCube();
      }
      if (captures.some((image) => image.length < 1_000)) {
        throw new Error("The multi-angle CAD references could not be captured.");
      }
      return captures;
    }, [config, definition, updateCube]);

    useImperativeHandle(
      ref,
      () => ({
        getPrintFiles,
        getStlBlob: () => printFiles()?.combined().blob ?? null,
        exportStl: () => downloadPrintFiles(printFiles()?.primary() ?? []),
        exportExtra: (index) => downloadPrintFiles(printFiles()?.extra(index) ?? []),
        captureBrochureViews,
        resetCamera,
        setView,
      }),
      [captureBrochureViews, getPrintFiles, printFiles, resetCamera, setView],
    );

    // Start the 3D view and load the model's source STL.
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return undefined;
      const { params: initialParams, theme: initialTheme } = latest.current;
      const stage = createStage(container, {
        theme: initialTheme,
        dimensions: definition.dimensions(initialParams, config),
        minDistance: definition.camera?.minDistance ?? 18,
        interactionMode: "orbit",
        isPaused: () => reviewOpen.current,
        onCameraMove: updateCube,
        beforeRender: () => workbenchFrame.current?.() ?? true,
      });
      stageRef.current = stage;

      let disposed = false;
      new STLLoader()
        .loadAsync(config.stl.url)
        .then((sourceStl) => {
          if (!disposed) {
            const object = new ModelObject(definition, config, sourceStl, (texture) =>
              createWoodTexture(stage.renderer, texture),
            );
            objectRef.current = object;
            object.update(latest.current);
            stage.scene.add(object.group);
            resetCamera();
            setReady(true);
          }
          sourceStl.dispose();
        })
        .catch((error) => {
          console.error(`Unable to load STL for ${config.name}`, error);
        });

      return () => {
        disposed = true;
        objectRef.current?.dispose();
        objectRef.current = null;
        stageRef.current = null;
        stage.dispose();
      };
    }, [config, definition, resetCamera, updateCube]);

    const { coreViewMode, showOriginal } = props;
    useEffect(() => {
      objectRef.current?.update(latest.current);
    }, [params, assemblyMode, coreViewMode, renderMode, showOriginal, theme]);

    useEffect(() => stageRef.current?.setTheme(theme), [theme]);
    useEffect(
      () => stageRef.current?.setInteractionMode(interactionMode),
      [interactionMode],
    );

    // Some choices, such as a left or right part, need a new viewpoint.
    const viewpoint = definition.camera?.resetOn?.map((key) => params[key]).join();
    useEffect(() => {
      if (objectRef.current) resetCamera();
    }, [viewpoint, resetCamera]);

    const { legend, Overlay, ViewerTools } = definition;
    const overlayProps = { config, params, unit, assemblyMode };
    const notes = definition.viewerStatus?.(overlayProps);
    return (
      <div
        className="viewer"
        data-assembly-mode={assemblyMode}
        data-interaction-mode={interactionMode}
        ref={containerRef}
      >
        <div className="viewer-backdrop" aria-hidden="true" />
        {ready && !definition.hideReviewIn?.includes(assemblyMode) ? (
          <PrintReview files={getPrintFiles} params={params} onOpenChange={onReviewChange} />
        ) : null}
        {ready ? (
          <Workbench
            frameRef={workbenchFrame}
            host={containerRef.current?.parentElement ?? null}
            model={config}
            onParamChange={props.onParamChange}
            onView={setView}
            params={params}
            stage={getStage}
            unit={unit}
          />
        ) : null}
        {Overlay ? <Overlay {...overlayProps} /> : null}
        {legend ? (
          <aside
            aria-label={legend.name}
            className={["bandsaw-material-legend", legend.className].filter(Boolean).join(" ")}
          >
            {legend.items.map(({ swatch, label }) => (
              <span key={swatch}>
                <i className={swatch} aria-hidden="true" />
                {label}
              </span>
            ))}
          </aside>
        ) : null}
        <div className="viewer-status" data-testid="viewer-status">
          {[
            ...definition.status(params, unit, config),
            ...(notes?.before ?? []),
            RENDER_MODE_LABELS[renderMode],
            ...(notes?.after ?? []),
          ].map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
        <ViewerToolRail
          interactionMode={interactionMode}
          onCenter={resetCamera}
          onInteractionModeChange={setInteractionMode}
          onResetParams={props.onResetParams}
          onZoom={(scale) => stageRef.current?.zoomBy(scale)}
        >
          {ViewerTools ? <ViewerTools {...overlayProps} onChange={props.onParamChange} /> : null}
        </ViewerToolRail>
        <OrientationCube transform={cubeTransform} />
      </div>
    );
  },
);
