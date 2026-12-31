import { solidStl } from "../solidExport.mjs";
import { PrintReview } from "../components/PrintReview";
import { Focus, Hand, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { HoverDiningTableCutList } from "../components/HoverDiningTableCutList";
import {
  applyHolderMorph,
  applyTrayMorph,
  createBandsawSledGeometry,
  createBandsawSledPartGeometries,
  createBandsawSledPreviewParts,
  createCompactWallBracketGeometry,
  createCompactWallBracketTwoUpGeometries,
  createConcentricTubeJigGeometry,
  createDrillBitHolderGeometry,
  createMetricNutKnobGeometry,
  createMiterRunnerWedgeGeometry,
  createMiterSledBracketGeometry,
  createMiterSledBracketPartGeometries,
  createMiterSledBracketPreviewParts,
  updateMiterSledBracketGuide,
  createKeyholeTabsGeometry,
  createKeyholeTabPrintGeometry,
  createKeyholeTabsPreviewParts,
  getKeyholeTabsSpec,
  updateKeyholeTabsGuide,
  keyholeVariantName,
  getKeyholeTabsViewBounds,
  createPipeClampBedGeometry,
  createPipeClampBedPreviewParts,
  createPipeClampBedPrintGeometry,
  createRouterMortiseJigGuideGeometry,
  createRouterMortiseJigPartGeometries,
  createRouterMortiseJigPreviewParts,
  createRouterTenonJigBaseGeometry,
  createRouterTenonJigPartGeometries,
  createRouterTenonJigPreviewParts,
  getDrillBitDiameters,
  createDiningTableHardwareGeometries,
  createDiningTableWoodGeometry,
  createDoorLockAdapterGeometry,
  createHoverDiningTableExplodedParts,
  createHoverDiningTableGeometry,
  createHoverDiningTableHardwareGeometries,
  createHoverDiningTableTemplateSegments,
  getHoverDiningTableTemplateSummary,
  getHoverDiningTablePieceCount,
  createRoundedTopGeometry,
  createSandChamberFloorGeometry,
  createSandPreviewGeometry,
  createSimpleBoxLidGeometries,
  createSimpleBoxLidPrintGeometries,
  createTrayDividerGeometries,
  createTrayStackingLipGeometry,
  getBandsawSledSpec,
  getCompactWallBracketSpec,
  getMiterRunnerWedgeSpec,
  getModelDimensions,
  getParam,
  getRouterTenonJigSpec,
  getStatusItems,
  updateDoorLockAdapterGuide,
  updateCompactWallBracketGuide,
  updateConcentricTubeJigGuide,
  updateDrillBitHolderGuide,
  updateMetricNutKnobGuide,
  updateMiterRunnerWedgeGuide,
  updatePipeClampBedGuide,
  updateBandsawSledGuide,
  updateRouterMortiseJigGuide,
  updateRouterTenonJigGuide,
  updateDiningTableGuide,
  updateHoverDiningTableGuide,
  updateHolderGuide,
  updateTrayGuide,
  updateWeightedCore,
  type LengthUnit,
  type ModelDefinition,
  type ModelParams,
} from "../models";
import { formatLength } from "../units";
import { createWoodTexture } from "../woodTexture";
import {
  type RenderMode,
  type ThemeMode,
  type ViewPreset,
  type ViewerInteractionMode,
  RENDER_MODE_LABELS,
  clamp,
} from "../appTypes";
import { TrayOrientationSnapControl } from "../inspector/legacyControls";
import { downloadBlob, createCleanExportGeometry } from "./exportStl";
import { normalizeGeometry } from "./sourceGeometry";
import type { AssemblyMode, CoreViewMode } from "../models/definition";

export type ViewerHandle = {
  captureBrochureViews: () => Promise<string[]>;
  exportStl: () => void;
  exportTwoUpStl: () => void;
  exportLidStl: () => void;
  exportBoxAndLidStl: () => void;
  exportHoverTemplateStls: () => void;
  getStlBlob: () => Blob | null;
  resetCamera: () => void;
  setView: (preset: ViewPreset) => void;
};

export const ENABLE_TRAY_ORIENTATION_CONTROLS =
  import.meta.env.VITE_ENABLE_TRAY_ORIENTATION_CONTROLS === "true";

export const SCENE_BACKGROUND = {
  light: "#f7f8fb",
  dark: "#090c11",
} satisfies Record<ThemeMode, string>;

export const SCENE_GRID_COLORS = {
  light: { center: "#c7ced8", grid: "#e2e6ec" },
  dark: { center: "#526073", grid: "#222a36" },
} satisfies Record<ThemeMode, { center: string; grid: string }>;

export function applyRenderOptions(
  mainMaterial: THREE.MeshStandardMaterial,
  secondaryMaterial: THREE.MeshStandardMaterial | null,
  sandMesh: THREE.Mesh | null,
  guideMesh: THREE.Mesh,
  coreMode: CoreViewMode,
  renderMode: RenderMode,
  model: ModelDefinition,
) {
  const isWeightedHolder = model.viewer === "weighted-paper-towel-holder-v1";
  const isCoreSection = isWeightedHolder && coreMode === "section";
  const isCoreFill = isWeightedHolder && coreMode === "fill";
  const isWireframe = renderMode === "wire" || isCoreSection;
  const isTransparent = renderMode !== "solid" || isCoreFill || isCoreSection;
  const opacity = (() => {
    if (isWireframe) {
      return 0.32;
    }
    if (renderMode === "xray") {
      return isCoreFill ? 0.42 : 0.55;
    }
    if (isCoreFill) {
      return 0.62;
    }
    return 1;
  })();

  const materials = secondaryMaterial
    ? [mainMaterial, secondaryMaterial]
    : [mainMaterial];
  materials.forEach((material) => {
    material.transparent = isTransparent;
    material.opacity = opacity;
    material.wireframe = isWireframe;
    material.depthWrite = !isTransparent;
    material.needsUpdate = true;
  });
  if (sandMesh) {
    sandMesh.visible = isWeightedHolder && coreMode !== "surface";
  }
  guideMesh.visible = renderMode !== "solid" || isCoreSection;
}

export function orientDiningTableForSupportFreePrint(
  object: THREE.Object3D,
  height: number,
) {
  object.rotation.x = Math.PI;
  object.position.z = height;
}

export function getExportFileName(model: ModelDefinition, params: ModelParams) {
  if (model.viewer === "dining-table-v1") {
    return `${model.export.filePrefix}-scale-1-${getParam(params, "mockScale").toFixed(0)}-length-${getParam(params, "tableLength").toFixed(1)}-width-${getParam(params, "tableWidth").toFixed(1)}.stl`;
  }
  if (model.viewer === "hover-dining-table-v1") {
    return `${model.export.filePrefix}-scale-1-${getParam(params, "mockScale").toFixed(0)}-length-${getParam(params, "tableLength").toFixed(1)}-width-${getParam(params, "tableWidth").toFixed(1)}.stl`;
  }
  if (model.viewer === "drill-bit-holder-v1") {
    const compact = (value: number) =>
      value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
    const compactSetting = (value: number) =>
      value.toFixed(1).replace(/0+$/, "").replace(/\.$/, "");
    const bits = getDrillBitDiameters(params, model).map(compact).join("_");
    return `${model.export.filePrefix}-bits-${bits}-clearance-${compactSetting(getParam(params, "bitClearance"))}-gap-${compactSetting(getParam(params, "bitSpacing"))}-margin-${compactSetting(getParam(params, "edgeMargin"))}-height-${compactSetting(getParam(params, "holderHeight"))}-depth-${compactSetting(getParam(params, "holeDepth"))}-radius-${compactSetting(getParam(params, "cornerRadius"))}-bevel-${compactSetting(getParam(params, "edgeBevel"))}.stl`;
  }
  if (model.viewer === "metric-nut-knob-v1") {
    const compact = (value: number) =>
      value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return `${model.export.filePrefix}-bolt-${compact(getParam(params, "boltDiameter"))}-nut-af-${compact(getParam(params, "nutAcrossFlats"))}-handle-${compact(getParam(params, "knobDiameter"))}x${compact(getParam(params, "handleHeight"))}-guard-${compact(getParam(params, "guardBaseDiameter"))}x${compact(getParam(params, "guardTopDiameter"))}x${compact(getParam(params, "guardHeight"))}.stl`;
  }
  if (model.viewer === "pipe-clamp-bed-v1") {
    const compact = (value: number) =>
      value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return `${model.export.filePrefix}-${compact(getParam(params, "bedLength"))}x${compact(getParam(params, "bedWidth"))}-pipe-${compact(getParam(params, "pipeDiameter"))}-clearance-${compact(getParam(params, "pipeClearance"))}-clips-${compact(getParam(params, "hookWidth"))}.stl`;
  }
  if (model.viewer === "keyhole-leveling-tabs-v1") {
    return keyholeVariantName(getKeyholeTabsSpec(params, model).variant);
  }
  if (model.viewer === "miter-runner-wedge-v1") {
    const compact = (value: number) =>
      value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    const spec = getMiterRunnerWedgeSpec(params, model);
    return `${model.export.filePrefix}-runner-${compact(spec.finishedRunnerWidth)}-slot-${compact(spec.slotWidth)}-clearance-${compact(spec.runningClearance)}.stl`;
  }
  if (model.viewer === "router-mortise-jig-v1") {
    const compact = (value: number) =>
      value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return `${model.export.filePrefix}-${compact(getParam(params, "mortiseWidth"))}x${compact(getParam(params, "mortiseLength"))}-bit-${compact(getParam(params, "routerBitDiameter"))}-bushing-${compact(getParam(params, "guideBushingDiameter"))}-stock-${compact(getParam(params, "workpieceWidth"))}.stl`;
  }
  if (model.viewer === "router-tenon-jig-v1") {
    const compact = (value: number) =>
      value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return `${model.export.filePrefix}-${compact(getParam(params, "tenonThickness"))}x${compact(getParam(params, "tenonWidth"))}x${compact(getParam(params, "tenonLength"))}-cutter-${compact(getParam(params, "routerCutterDiameter"))}-bearing-${compact(getParam(params, "guideBearingDiameter"))}.stl`;
  }
  if (model.viewer === "miter-sled-bracket-v1") {
    const compact = (value: number) =>
      value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return `${model.export.filePrefix}-${getParam(params, "bladeSide") < 0.5 ? "left" : "right"}-leg-${compact(getParam(params, "legLength"))}-flange-${compact(getParam(params, "flangeHeight"))}-fit-${compact(getParam(params, "fitClearance"))}.stl`;
  }
  if (model.viewer === "bandsaw-sled-v1") {
    const compact = (value: number) =>
      value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    const spec = getBandsawSledSpec(params, model);
    return `${model.export.filePrefix}-base-${compact(spec.baseWidth)}x${compact(spec.baseDepth)}-fence-${compact(spec.fenceWidth)}x${compact(spec.fenceHeight)}-setback-${compact(spec.fencePosition)}-bracket-${compact(spec.bracketDepth)}-gusset-${compact(spec.bracketGussetDepth)}.stl`;
  }
  if (model.viewer === "compact-wall-bracket-v1") {
    const compact = (value: number) =>
      value.toFixed(1).replace(/\.0$/, "");
    const spec = getCompactWallBracketSpec(params, model);
    return `${model.export.filePrefix}-${compact(spec.span)}x${compact(spec.rise)}x${compact(spec.depth)}.stl`;
  }
  const suffix = model.parameters
    .map(
      (parameter) => {
        const value = getParam(params, parameter.key);
        const formatted = model.viewer === "concentric-tube-jig-v1"
          ? value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")
          : value.toFixed(1);
        return `${parameter.key}-${formatted}`;
      },
    )
    .join("-");

  return `${model.export.filePrefix}-${suffix}.stl`;
}

export const HolderViewer = forwardRef<
  ViewerHandle,
  {
    model: ModelDefinition;
    params: ModelParams;
    coreViewMode: CoreViewMode;
    renderMode: RenderMode;
    showOriginal: boolean;
    theme: ThemeMode;
    unit: LengthUnit;
    assemblyMode: AssemblyMode;
    onResetParams: () => void;
    onTrayRotationChange: (value: number) => void;
  }
>(function HolderViewer(
  {
    model,
    assemblyMode,
    onTrayRotationChange,
    onResetParams,
    params,
    coreViewMode,
    renderMode,
    showOriginal,
    theme,
    unit,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reviewOpen = useRef(false);
  const onReviewChange = useCallback((open: boolean) => { reviewOpen.current = open; }, []);
  const [meshReady, setMeshReady] = useState(false);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const mainMeshRef = useRef<THREE.Mesh | null>(null);
  const domeMeshRef = useRef<THREE.Mesh | null>(null);
  const sandMeshRef = useRef<THREE.Mesh | null>(null);
  const sandFloorMeshRef = useRef<THREE.Mesh | null>(null);
  const trayLipMeshRef = useRef<THREE.Mesh | null>(null);
  const trayDividerGroupRef = useRef<THREE.Group | null>(null);
  const assemblyPreviewGroupRef = useRef<THREE.Group | null>(null);
  const diningHardwareGroupRef = useRef<THREE.Group | null>(null);
  const hoverHardwareGroupRef = useRef<THREE.Group | null>(null);
  const hoverExplodedGroupRef = useRef<THREE.Group | null>(null);
  const routerMortisePreviewGroupRef = useRef<THREE.Group | null>(null);
  const ghostMeshRef = useRef<THREE.Mesh | null>(null);
  const guideMeshRef = useRef<THREE.Mesh | null>(null);
  const mainMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const domeMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const diningMetalMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const routerPreviewMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const routerWorkpieceMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const routerBitMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const jigWoodMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const brassMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const mainBaseRef = useRef<Float32Array | null>(null);
  const animationRef = useRef<number | null>(null);
  const latestParamsRef = useRef(params);
  const latestCoreViewModeRef = useRef(coreViewMode);
  const latestRenderModeRef = useRef(renderMode);
  const latestShowOriginalRef = useRef(showOriginal);
  const latestAssemblyModeRef = useRef(assemblyMode);
  const latestInteractionModeRef = useRef<ViewerInteractionMode>("orbit");
  const [interactionMode, setInteractionMode] = useState<ViewerInteractionMode>(
    "orbit",
  );
  const hoverTemplateSummary = useMemo(
    () =>
      model.viewer === "hover-dining-table-v1"
        ? getHoverDiningTableTemplateSummary(params, model)
        : null,
    [model, params],
  );
  const [cubeTransform, setCubeTransform] = useState(
    "rotateX(-28deg) rotateY(34deg)",
  );

  const updateCubeOrientation = useCallback(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) {
      return;
    }

    const offset = camera.position.clone().sub(controls.target);
    const horizontalDistance = Math.hypot(offset.x, offset.y);
    const pitch = clamp(
      -THREE.MathUtils.radToDeg(Math.atan2(offset.z, horizontalDistance)),
      -82,
      82,
    );
    const yaw =
      horizontalDistance < 0.001
        ? 0
        : -THREE.MathUtils.radToDeg(Math.atan2(offset.x, -offset.y));
    setCubeTransform(`rotateX(${pitch.toFixed(1)}deg) rotateY(${yaw.toFixed(1)}deg)`);
  }, []);

  const setCameraView = useCallback((preset: ViewPreset) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) {
      return;
    }

    const currentParams = latestParamsRef.current;
    const dimensions = getModelDimensions(model, currentParams);
    const distance = Math.max(
      dimensions.height * 2.2,
      dimensions.length * 1.55,
      dimensions.width * 2.25,
    ) * (model.viewer === "keyhole-leveling-tabs-v1"
      ? Math.max(1, 1 / camera.aspect)
      : 1);
    const target = new THREE.Vector3(
      0,
      0,
      model.viewer === "compact-wall-bracket-v1"
        ? dimensions.height * 0.5
        : model.viewer !== "weighted-paper-towel-holder-v1"
        ? dimensions.height * 0.25
        : dimensions.height * 0.42,
    );
    if (model.viewer === "keyhole-leveling-tabs-v1")
      target.copy(
        getKeyholeTabsViewBounds(currentParams, model).getCenter(new THREE.Vector3()),
      );
    const edgeViewZ = target.z + dimensions.height * 0.2;

    camera.up.set(0, 0, 1);
    if (preset === "top") {
      camera.up.set(0, 1, 0);
      const topDistance =
        model.viewer === "door-lock-adapter-v1"
          ? distance
          : model.viewer === "dining-table-v1"
            ? distance * 1.05
          : Math.max(distance, dimensions.height * 10);
      camera.position.set(0, 0, target.z + topDistance);
    } else if (preset === "bottom") {
      camera.up.set(0, -1, 0);
      const bottomDistance =
        model.viewer === "dining-table-v1"
          ? distance * 1.05
          : Math.max(distance, dimensions.height * 10);
      camera.position.set(0, 0, target.z - bottomDistance);
    } else if (preset === "xEdge") {
      camera.position.set(0, -distance, edgeViewZ);
    } else if (preset === "yEdge") {
      camera.position.set(distance, 0, edgeViewZ);
    } else if (model.viewer === "miter-sled-bracket-v1") {
      // Look over the plywood corner so the fence does not hide the flange.
      const handSign = getParam(currentParams, "bladeSide") < 0.5 ? 1 : -1;
      camera.position.set(handSign * distance * 0.5, -distance * 0.8, distance * 0.85);
    } else if (model.viewer !== "weighted-paper-towel-holder-v1") {
      if (model.viewer === "keyhole-leveling-tabs-v1" && Math.round(currentParams.previewMode) !== 1) {
        camera.position.set(distance * 0.95, distance * 0.65, target.z + distance * 0.48);
      } else if (model.viewer === "compact-wall-bracket-v1") {
        camera.position.set(
          distance * 1.05,
          -distance * 1.1,
          distance * 1.25,
        );
      } else {
        camera.position.set(
          distance * 0.7,
          model.viewer === "bandsaw-sled-v1"
            ? distance * 0.78
            : -distance * 0.78,
          distance * 0.52,
        );
      }
    } else {
      camera.position.set(distance * 0.72, -distance, dimensions.height * 1.25);
    }

    if (model.viewer === "keyhole-leveling-tabs-v1") {
      camera.position.x += target.x;
      camera.position.y += target.y;
    }
    camera.near = 0.5;
    camera.far = 2000;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    controls.target.copy(target);
    controls.update();
    updateCubeOrientation();
  }, [model, updateCubeOrientation]);

  const resetCamera = useCallback(() => {
    setCameraView("iso");
  }, [setCameraView]);

  const zoomBy = useCallback((scale: number) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) {
      return;
    }

    const offset = camera.position.clone().sub(controls.target);
    const nextDistance = Math.min(
      controls.maxDistance,
      Math.max(controls.minDistance, offset.length() * scale),
    );
    offset.setLength(nextDistance);
    camera.position.copy(controls.target).add(offset);
    camera.updateProjectionMatrix();
    controls.update();
  }, []);

  const updateMeshes = useCallback(() => {
    const mainMesh = mainMeshRef.current;
    const domeMesh = domeMeshRef.current;
    const sandMesh = sandMeshRef.current;
    const sandFloorMesh = sandFloorMeshRef.current;
    const trayLipMesh = trayLipMeshRef.current;
    const trayDividerGroup = trayDividerGroupRef.current;
    const assemblyPreviewGroup = assemblyPreviewGroupRef.current;
    const diningHardwareGroup = diningHardwareGroupRef.current;
    const hoverHardwareGroup = hoverHardwareGroupRef.current;
    const hoverExplodedGroup = hoverExplodedGroupRef.current;
    const routerMortisePreviewGroup = routerMortisePreviewGroupRef.current;
    const ghostMesh = ghostMeshRef.current;
    const guideMesh = guideMeshRef.current;
    const holderMaterial = mainMaterialRef.current;
    const domeMaterial = domeMaterialRef.current;
    const diningMetalMaterial = diningMetalMaterialRef.current;
    const routerPreviewMaterial = routerPreviewMaterialRef.current;
    const routerWorkpieceMaterial = routerWorkpieceMaterialRef.current;
    const routerBitMaterial = routerBitMaterialRef.current;
    const jigWoodMaterial = jigWoodMaterialRef.current;
    const brassMaterial = brassMaterialRef.current;
    const base = mainBaseRef.current;
    if (
      !mainMesh ||
      !ghostMesh ||
      !guideMesh ||
      !holderMaterial ||
      !base
    ) {
      return;
    }

    if (model.viewer === "weighted-paper-towel-holder-v1") {
      if (!domeMesh || !sandMesh || !sandFloorMesh || !domeMaterial) {
        return;
      }
      applyHolderMorph(mainMesh.geometry, base, latestParamsRef.current, model);
      updateHolderGuide(guideMesh, latestParamsRef.current);
      updateWeightedCore(
        domeMesh,
        sandMesh,
        sandFloorMesh,
        latestParamsRef.current,
        model,
      );
    } else if (model.viewer === "door-lock-adapter-v1") {
      mainMesh.geometry.dispose();
      mainMesh.geometry = createDoorLockAdapterGeometry(
        latestParamsRef.current,
        model,
      );
      updateDoorLockAdapterGuide(guideMesh, latestParamsRef.current);
    } else if (model.viewer === "compact-wall-bracket-v1") {
      mainMesh.geometry.dispose();
      mainMesh.geometry = createCompactWallBracketGeometry(
        latestParamsRef.current,
        model,
      );
      updateCompactWallBracketGuide(guideMesh, latestParamsRef.current);
    } else if (model.viewer === "concentric-tube-jig-v1") {
      mainMesh.geometry.dispose();
      mainMesh.geometry = createConcentricTubeJigGeometry(
        latestParamsRef.current,
        model,
      );
      updateConcentricTubeJigGuide(guideMesh, latestParamsRef.current, model);
    } else if (model.viewer === "drill-bit-holder-v1") {
      mainMesh.geometry.dispose();
      mainMesh.geometry = createDrillBitHolderGeometry(
        latestParamsRef.current,
        model,
      );
      updateDrillBitHolderGuide(guideMesh, latestParamsRef.current, model);
    } else if (model.viewer === "metric-nut-knob-v1") {
      mainMesh.geometry.dispose();
      mainMesh.geometry = createMetricNutKnobGeometry(
        latestParamsRef.current,
        model,
      );
      updateMetricNutKnobGuide(guideMesh, latestParamsRef.current, model);
    } else if (model.viewer === "pipe-clamp-bed-v1") {
      if (!routerMortisePreviewGroup || !routerPreviewMaterial) {
        return;
      }
      mainMesh.geometry.dispose();
      mainMesh.geometry = createPipeClampBedGeometry(
        latestParamsRef.current,
        model,
      );
      routerMortisePreviewGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      routerMortisePreviewGroup.clear();
      for (const part of createPipeClampBedPreviewParts(
        latestParamsRef.current,
        model,
      )) {
        const mesh = new THREE.Mesh(part.geometry, routerPreviewMaterial);
        mesh.name = `${model.id}-${part.key}`;
        routerMortisePreviewGroup.add(mesh);
      }
      updatePipeClampBedGuide(guideMesh, latestParamsRef.current);
    } else if (model.viewer === "keyhole-leveling-tabs-v1") {
      mainMesh.geometry.dispose();
      mainMesh.geometry = createKeyholeTabsGeometry(latestParamsRef.current, model);
      if (routerMortisePreviewGroup && routerWorkpieceMaterial && diningMetalMaterial) {
        routerMortisePreviewGroup.children.forEach((child) => {
          if (child instanceof THREE.Mesh) child.geometry.dispose();
        });
        routerMortisePreviewGroup.clear();
        for (const part of createKeyholeTabsPreviewParts(latestParamsRef.current, model)) {
          const mesh = new THREE.Mesh(
            part.geometry,
            part.material === "frame" ? routerWorkpieceMaterial : diningMetalMaterial,
          );
          mesh.name = `${model.id}-${part.key}`;
          routerMortisePreviewGroup.add(mesh);
        }
      }
      updateKeyholeTabsGuide(guideMesh, latestParamsRef.current, model);
    } else if (model.viewer === "miter-runner-wedge-v1") {
      mainMesh.geometry.dispose();
      mainMesh.geometry = createMiterRunnerWedgeGeometry(
        latestParamsRef.current,
        model,
      );
      updateMiterRunnerWedgeGuide(
        guideMesh,
        latestParamsRef.current,
        model,
      );
    } else if (model.viewer === "router-mortise-jig-v1") {
      if (
        !routerMortisePreviewGroup ||
        !routerPreviewMaterial ||
        !routerWorkpieceMaterial ||
        !routerBitMaterial ||
        !diningMetalMaterial ||
        !jigWoodMaterial ||
        !domeMaterial
      ) {
        return;
      }
      mainMesh.geometry.dispose();
      mainMesh.geometry = createRouterMortiseJigGuideGeometry(
        latestParamsRef.current,
        model,
      );
      routerMortisePreviewGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      routerMortisePreviewGroup.clear();
      for (const part of createRouterMortiseJigPreviewParts(
        latestParamsRef.current,
        model,
      )) {
        const material =
          part.material === "printed"
            ? holderMaterial
            : part.material === "printed-accent"
              ? jigWoodMaterial
            : part.material === "knob"
              ? domeMaterial
            : part.material === "workpiece"
              ? routerWorkpieceMaterial
              : part.material === "router"
                ? routerPreviewMaterial
                : part.material === "bit"
                  ? routerBitMaterial
                  : diningMetalMaterial;
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.name = `${model.id}-${part.key}`;
        routerMortisePreviewGroup.add(mesh);
      }
      updateRouterMortiseJigGuide(
        guideMesh,
        latestParamsRef.current,
        model,
      );
    } else if (model.viewer === "router-tenon-jig-v1") {
      if (
        !routerMortisePreviewGroup ||
        !routerPreviewMaterial ||
        !routerWorkpieceMaterial ||
        !routerBitMaterial ||
        !diningMetalMaterial
      ) {
        return;
      }
      mainMesh.geometry.dispose();
      mainMesh.geometry = createRouterTenonJigBaseGeometry(
        latestParamsRef.current,
        model,
      );
      routerMortisePreviewGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      routerMortisePreviewGroup.clear();
      for (const part of createRouterTenonJigPreviewParts(
        latestParamsRef.current,
        model,
      )) {
        const material =
          part.material === "printed"
            ? holderMaterial
            : part.material === "workpiece"
              ? routerWorkpieceMaterial
              : part.material === "tenon"
                ? routerWorkpieceMaterial
                : part.material === "router"
                  ? routerPreviewMaterial
                  : part.material === "bit"
                    ? routerBitMaterial
                    : diningMetalMaterial;
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.name = `${model.id}-${part.key}`;
        routerMortisePreviewGroup.add(mesh);
      }
      updateRouterTenonJigGuide(
        guideMesh,
        latestParamsRef.current,
        model,
      );
    } else if (model.viewer === "miter-sled-bracket-v1") {
      if (!routerMortisePreviewGroup || !jigWoodMaterial || !domeMaterial || !diningMetalMaterial) return;
      mainMesh.geometry.dispose();
      mainMesh.geometry = createMiterSledBracketGeometry(latestParamsRef.current, model);
      routerMortisePreviewGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      routerMortisePreviewGroup.clear();
      for (const part of createMiterSledBracketPreviewParts(latestParamsRef.current, model)) {
        const material = part.material === "wood"
          ? jigWoodMaterial
          : part.material === "printed-accent"
            ? domeMaterial
            : diningMetalMaterial;
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.name = `${model.id}-${part.key}`;
        routerMortisePreviewGroup.add(mesh);
      }
      updateMiterSledBracketGuide(guideMesh, latestParamsRef.current, model);
    } else if (model.viewer === "bandsaw-sled-v1") {
      if (!routerMortisePreviewGroup || !jigWoodMaterial || !brassMaterial || !domeMaterial || !diningMetalMaterial) return;
      mainMesh.geometry.dispose();
      mainMesh.geometry = createBandsawSledGeometry(latestParamsRef.current, model);
      routerMortisePreviewGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      routerMortisePreviewGroup.clear();
      for (const part of createBandsawSledPreviewParts(latestParamsRef.current, model)) {
        const material = part.material === "wood"
          ? jigWoodMaterial
          : part.material === "printed"
            ? holderMaterial
            : part.material === "printed-accent"
              ? domeMaterial
              : part.material === "brass"
                ? brassMaterial
                : diningMetalMaterial;
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.name = `${model.id}-${part.key}`;
        routerMortisePreviewGroup.add(mesh);
      }
      updateBandsawSledGuide(guideMesh, latestParamsRef.current, model);
    } else if (model.viewer === "dining-table-v1") {
      if (!diningHardwareGroup || !diningMetalMaterial) return;
      mainMesh.geometry.dispose();
      mainMesh.geometry = createDiningTableWoodGeometry(
        latestParamsRef.current,
        model,
      );
      diningHardwareGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      diningHardwareGroup.clear();
      const hardware = createDiningTableHardwareGeometries(
        latestParamsRef.current,
      );
      hardware.plates.forEach((geometry, index) => {
        const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
        mesh.name = `${model.id}-plate-${index + 1}`;
        diningHardwareGroup.add(mesh);
      });
      hardware.channels.forEach((geometry, index) => {
        const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
        mesh.name = `${model.id}-channel-${index + 1}`;
        diningHardwareGroup.add(mesh);
      });
      hardware.feet.forEach((geometry, index) => {
        const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
        mesh.name = `${model.id}-leveling-foot-${index + 1}`;
        diningHardwareGroup.add(mesh);
      });
      updateDiningTableGuide(guideMesh, latestParamsRef.current);
    } else if (model.viewer === "hover-dining-table-v1") {
      if (!hoverHardwareGroup || !hoverExplodedGroup || !diningMetalMaterial) {
        return;
      }
      mainMesh.geometry.dispose();
      mainMesh.geometry = createHoverDiningTableGeometry(
        latestParamsRef.current,
        model,
      );
      hoverExplodedGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (child.userData.ownsTemplateMaterial) {
            const material = child.material;
            if (Array.isArray(material)) {
              material.forEach((entry) => entry.dispose());
            } else {
              material.dispose();
            }
          }
        }
      });
      hoverExplodedGroup.clear();
      const exploded = latestAssemblyModeRef.current === "exploded";
      const cutList = latestAssemblyModeRef.current === "cut-list";
      const templates = latestAssemblyModeRef.current === "templates";
      mainMesh.visible = !exploded && !cutList && !templates;
      hoverHardwareGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      hoverHardwareGroup.clear();
      const hardware = createHoverDiningTableHardwareGeometries(
        latestParamsRef.current,
      );
      hardware.channels.forEach((geometry, index) => {
        const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
        mesh.name = `${model.id}-c-channel-${index + 1}`;
        hoverHardwareGroup.add(mesh);
      });
      hardware.feet.forEach((geometry, index) => {
        const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
        mesh.name = `${model.id}-leveling-foot-${index + 1}`;
        hoverHardwareGroup.add(mesh);
      });
      hoverHardwareGroup.visible = !exploded && !cutList && !templates;
      hoverExplodedGroup.visible = exploded || templates;
      if (exploded) {
        for (const part of createHoverDiningTableExplodedParts(
          latestParamsRef.current,
          model,
        )) {
          const mesh = new THREE.Mesh(
            part.geometry,
            part.material === "Steel" ? diningMetalMaterial : holderMaterial,
          );
          mesh.name = `${model.id}-${part.name}`;
          mesh.position.copy(part.offset);
          mesh.userData.assemblyCategory = part.category;
          hoverExplodedGroup.add(mesh);
        }
      } else if (templates) {
        const previewScale = getParam(latestParamsRef.current, "mockScale");
        const segments = createHoverDiningTableTemplateSegments(
          latestParamsRef.current,
          model,
          previewScale,
        );
        const families = (["top-rail", "bottom-rail", "vertical-stile"] as const)
          .filter((family) =>
            segments.some((segment) => segment.template === family),
          );
        const familyRows = families.map((family) => {
          const familySegments = segments.filter((segment) => segment.template === family);
          const bounds = familySegments.reduce(
            (bounds, segment) => {
              segment.geometry.computeBoundingBox();
              const geometryBounds = segment.geometry.boundingBox;
              if (!geometryBounds) return bounds;
              return {
                minX: Math.min(bounds.minX, segment.assemblyOffset.x),
                maxX: Math.max(
                  bounds.maxX,
                  segment.assemblyOffset.x + geometryBounds.max.x,
                ),
                minY: Math.min(bounds.minY, segment.assemblyOffset.y),
                maxY: Math.max(
                  bounds.maxY,
                  segment.assemblyOffset.y + geometryBounds.max.y,
                ),
              };
            },
            {
              minX: Number.POSITIVE_INFINITY,
              maxX: Number.NEGATIVE_INFINITY,
              minY: Number.POSITIVE_INFINITY,
              maxY: Number.NEGATIVE_INFINITY,
            },
          );
          return {
            family,
            segments: familySegments,
            bounds,
            width: bounds.maxX - bounds.minX,
            height: bounds.maxY - bounds.minY,
          };
        });
        const rowGap = 8;
        const totalRowsHeight =
          familyRows.reduce((total, row) => total + row.height, 0) +
          rowGap * (familyRows.length - 1);
        let nextRowTop = totalRowsHeight / 2;
        familyRows.forEach((row, familyIndex) => {
          const rowY = nextRowTop - row.height;
          nextRowTop = rowY - rowGap;
          const seamReveal = Math.max(
            0.8,
            (getParam(latestParamsRef.current, "templateThickness") /
              previewScale) *
              2.5,
          );
          row.segments.forEach((segment) => {
            const palette =
              row.family === "top-rail"
                ? ["#e4a457", "#f1c77e"]
                : row.family === "bottom-rail"
                  ? ["#9db27d", "#c5d5a9"]
                  : ["#86a9c4", "#b8cfdf"];
            const templateMaterial = new THREE.MeshStandardMaterial({
              color: palette[segment.index % palette.length],
              metalness: 0,
              roughness: 0.7,
              side: THREE.DoubleSide,
            });
            const mesh = new THREE.Mesh(segment.geometry, templateMaterial);
            mesh.name = `${model.id}-${segment.template}-template-${segment.index + 1}`;
            mesh.position.set(
              segment.assemblyOffset.x -
                (row.bounds.minX + row.width / 2) +
                (segment.index - (segment.count - 1) / 2) * seamReveal,
              segment.assemblyOffset.y - row.bounds.minY + rowY,
              familyIndex * Math.max(0.3, segment.thickness * 1.5),
            );
            mesh.userData.template = segment.template;
            mesh.userData.templatePart = segment.index + 1;
            mesh.userData.ownsTemplateMaterial = true;
            hoverExplodedGroup.add(mesh);
          });
        });
      }
      updateHoverDiningTableGuide(guideMesh, latestParamsRef.current);
    } else {
      applyTrayMorph(mainMesh.geometry, base, latestParamsRef.current, model);
      updateTrayGuide(guideMesh, latestParamsRef.current);
      if (model.viewer === "simple-box-v1" && trayLipMesh) {
        trayLipMesh.geometry.dispose();
        trayLipMesh.geometry = createTrayStackingLipGeometry(
          latestParamsRef.current,
          model,
        );
      }
      if (model.viewer === "simple-box-v1" && trayDividerGroup) {
        trayDividerGroup.children.forEach((child) => {
          if (child instanceof THREE.Mesh) child.geometry.dispose();
        });
        trayDividerGroup.clear();
        for (const geometry of createTrayDividerGeometries(latestParamsRef.current, model)) {
          trayDividerGroup.add(new THREE.Mesh(geometry, holderMaterial));
        }
      }
      if (model.viewer === "simple-box-v1") {
        const printBedOffset =
          latestAssemblyModeRef.current === "print-layout"
            ? getParam(latestParamsRef.current, "lipHeight") -
              model.geometry.stackingLipFloorOverlap
            : 0;
        mainMesh.position.z = printBedOffset;
        if (trayLipMesh) trayLipMesh.position.z = printBedOffset;
        if (trayDividerGroup) trayDividerGroup.position.z = printBedOffset;
      }
      if (model.viewer === "simple-box-v1" && assemblyPreviewGroup) {
        assemblyPreviewGroup.children.forEach((child) => {
          if (child instanceof THREE.Mesh) child.geometry.dispose();
        });
        assemblyPreviewGroup.clear();
        const previewMaterial = holderMaterial;
        if (latestAssemblyModeRef.current === "stacked") {
          const offsetZ =
            getParam(latestParamsRef.current, "height") +
            (getParam(latestParamsRef.current, "gridfinityCompatible") >= 0.5
              ? model.geometry.gridfinityBottomChamfer +
                model.geometry.gridfinityStraightHeight +
                model.geometry.gridfinityTopChamfer
              : 0);
          const upperBody = new THREE.Mesh(mainMesh.geometry.clone(), previewMaterial);
          upperBody.position.z = offsetZ;
          assemblyPreviewGroup.add(upperBody);
          if (trayLipMesh) {
            const upperLip = new THREE.Mesh(trayLipMesh.geometry.clone(), previewMaterial);
            upperLip.position.z = offsetZ;
            assemblyPreviewGroup.add(upperLip);
          }
          trayDividerGroup?.children.forEach((child) => {
            if (child instanceof THREE.Mesh) {
              const divider = new THREE.Mesh(child.geometry.clone(), previewMaterial);
              divider.position.z = offsetZ;
              assemblyPreviewGroup.add(divider);
            }
          });
        } else if (latestAssemblyModeRef.current === "lid") {
          const offsetZ = getParam(latestParamsRef.current, "height");
          for (const geometry of createSimpleBoxLidGeometries(
            latestParamsRef.current,
            model,
          )) {
            const lidPart = new THREE.Mesh(geometry, previewMaterial);
            lidPart.position.z = offsetZ;
            assemblyPreviewGroup.add(lidPart);
          }
        } else if (latestAssemblyModeRef.current === "print-layout") {
          const offsetY = -(getParam(latestParamsRef.current, "width") + 10);
          for (const geometry of createSimpleBoxLidPrintGeometries(
            latestParamsRef.current,
            model,
          )) {
            const lidPart = new THREE.Mesh(geometry, previewMaterial);
            lidPart.position.y = offsetY;
            assemblyPreviewGroup.add(lidPart);
          }
        }
      }
    }

    applyRenderOptions(
      holderMaterial,
      model.viewer === "dining-table-v1" ||
        model.viewer === "hover-dining-table-v1"
        ? diningMetalMaterial
        : domeMaterial,
      sandMesh,
      guideMesh,
      latestCoreViewModeRef.current,
      latestRenderModeRef.current,
      model,
    );

    ghostMesh.visible =
      model.viewer !== "dining-table-v1" &&
      model.viewer !== "hover-dining-table-v1" &&
      model.viewer !== "pipe-clamp-bed-v1" &&
      latestShowOriginalRef.current;
  }, [model]);

  const createStlBlob = useCallback(() => {
    const mainMesh = mainMeshRef.current;
    const domeMesh = domeMeshRef.current;
    const sandFloorMesh = sandFloorMeshRef.current;
    const trayLipMesh = trayLipMeshRef.current;
    const trayDividerGroup = trayDividerGroupRef.current;
    const hoverHardwareGroup = hoverHardwareGroupRef.current;
    if (!mainMesh) {
      return null;
    }

    const group = new THREE.Group();
    const pipeClampPrintGeometry =
      model.viewer === "keyhole-leveling-tabs-v1"
        ? createKeyholeTabPrintGeometry(latestParamsRef.current, model)
        : model.viewer === "pipe-clamp-bed-v1"
        ? createPipeClampBedPrintGeometry(latestParamsRef.current, model)
        : null;
    const holder = new THREE.Mesh(
      createCleanExportGeometry(pipeClampPrintGeometry ?? mainMesh.geometry),
    );
    pipeClampPrintGeometry?.dispose();
    holder.name = `${model.id}-body`;
    if (model.viewer === "dining-table-v1") {
      orientDiningTableForSupportFreePrint(
        holder,
        getModelDimensions(model, latestParamsRef.current).height,
      );
    }
    group.add(holder);

    let roundedTop: THREE.Mesh | null = null;
    let sandFloor: THREE.Mesh | null = null;
    if (model.viewer === "weighted-paper-towel-holder-v1" && domeMesh) {
      roundedTop = new THREE.Mesh(createCleanExportGeometry(domeMesh.geometry));
      roundedTop.name = `${model.id}-rounded-weighted-center-tube-top`;
      group.add(roundedTop);
    }
    if (model.viewer === "weighted-paper-towel-holder-v1" && sandFloorMesh) {
      sandFloor = new THREE.Mesh(createCleanExportGeometry(sandFloorMesh.geometry));
      sandFloor.name = `${model.id}-flush-sand-chamber-floor`;
      group.add(sandFloor);
    }
    let trayLip: THREE.Mesh | null = null;
    if (model.viewer === "simple-box-v1" && trayLipMesh) {
      trayLip = new THREE.Mesh(createCleanExportGeometry(trayLipMesh.geometry));
      trayLip.name = `${model.id}-stacking-lip`;
      group.add(trayLip);
    }
    const exportDividers: THREE.Mesh[] = [];
    if (model.viewer === "simple-box-v1" && trayDividerGroup) {
      trayDividerGroup.children.forEach((child, index) => {
        if (child instanceof THREE.Mesh) {
          const divider = new THREE.Mesh(createCleanExportGeometry(child.geometry));
          divider.name = `${model.id}-divider-${index + 1}`;
          exportDividers.push(divider);
          group.add(divider);
        }
      });
    }
    const exportHoverHardware: THREE.Mesh[] = [];
    if (model.viewer === "hover-dining-table-v1" && hoverHardwareGroup) {
      hoverHardwareGroup.children.forEach((child, index) => {
        if (child instanceof THREE.Mesh) {
          const hardwareMesh = new THREE.Mesh(
            createCleanExportGeometry(child.geometry),
          );
          hardwareMesh.name =
            index < 3
              ? `${model.id}-c-channel-${index + 1}`
              : `${model.id}-leveling-foot-${index - 2}`;
          exportHoverHardware.push(hardwareMesh);
          group.add(hardwareMesh);
        }
      });
    }
    const exportRouterMortiseFences: THREE.Mesh[] = [];
    if (model.viewer === "router-mortise-jig-v1") {
      const parts = createRouterMortiseJigPartGeometries(
        latestParamsRef.current,
        model,
      );
      parts.forEach((part, index) => {
        const mesh = new THREE.Mesh(createCleanExportGeometry(part.geometry));
        mesh.name = `${model.id}-${part.key}`;
        mesh.position.x = (index % 5) * 285;
        mesh.position.y = Math.floor(index / 5) * 245;
        part.geometry.dispose();
        exportRouterMortiseFences.push(mesh);
        group.add(mesh);
      });
    }
    const exportRouterTenonGuides: THREE.Mesh[] = [];
    if (model.viewer === "router-tenon-jig-v1") {
      const parts = createRouterTenonJigPartGeometries(
        latestParamsRef.current,
        model,
      );
      parts[0]?.geometry.dispose();
      const spec = getRouterTenonJigSpec(latestParamsRef.current, model);
      parts.slice(1).forEach((part, index) => {
        const mesh = new THREE.Mesh(createCleanExportGeometry(part.geometry));
        mesh.name = `${model.id}-${part.key}`;
        mesh.position.x = (index - 1.5) * 120;
        mesh.position.y = spec.baseWidth / 2 + spec.cheekPlateWidth / 2 + 10;
        part.geometry.dispose();
        exportRouterTenonGuides.push(mesh);
        group.add(mesh);
      });
    }
    group.updateMatrixWorld(true);

    const exporter = new STLExporter();
    const result = model.viewer === "simple-box-v1" || model.viewer === "weighted-paper-towel-holder-v1"
      ? solidStl(group)
      : exporter.parse(group, { binary: true });
    const blob = new Blob([result], { type: "model/stl" });

    holder.geometry.dispose();
    roundedTop?.geometry.dispose();
    sandFloor?.geometry.dispose();
    trayLip?.geometry.dispose();
    exportDividers.forEach((divider) => divider.geometry.dispose());
    exportHoverHardware.forEach((hardwareMesh) =>
      hardwareMesh.geometry.dispose(),
    );
    exportRouterMortiseFences.forEach((fence) => fence.geometry.dispose());
    exportRouterTenonGuides.forEach((guide) => guide.geometry.dispose());

    return blob;
  }, [model]);

  const createDiningTableHardwareStlBlob = useCallback(() => {
    if (model.viewer !== "dining-table-v1") {
      return null;
    }
    const hardware = createDiningTableHardwareGeometries(
      latestParamsRef.current,
    );
    const sources = [
      ...hardware.plates.map((geometry, index) => ({
        geometry,
        name: `${model.id}-plate-${index + 1}`,
      })),
      ...hardware.channels.map((geometry, index) => ({
        geometry,
        name: `${model.id}-c-channel-${index + 1}`,
      })),
      ...hardware.feet.map((geometry, index) => ({
        geometry,
        name: `${model.id}-leveling-foot-${index + 1}`,
      })),
    ];
    const group = new THREE.Group();
    const printHeight = getModelDimensions(
      model,
      latestParamsRef.current,
    ).height;
    const meshes = sources.map(({ geometry, name }) => {
      const mesh = new THREE.Mesh(createCleanExportGeometry(geometry));
      mesh.name = name;
      orientDiningTableForSupportFreePrint(mesh, printHeight);
      group.add(mesh);
      return mesh;
    });
    group.updateMatrixWorld(true);
    const result = new STLExporter().parse(group, { binary: true });
    sources.forEach(({ geometry }) => geometry.dispose());
    meshes.forEach((mesh) => mesh.geometry.dispose());
    return new Blob([result], { type: "model/stl" });
  }, [model]);

  const exportTwoUpStl = useCallback(() => {
    if (model.viewer !== "compact-wall-bracket-v1") return;
    const sources = createCompactWallBracketTwoUpGeometries(
      latestParamsRef.current,
      model,
    );
    const group = new THREE.Group();
    const meshes = sources.map((geometry, index) => {
      const mesh = new THREE.Mesh(createCleanExportGeometry(geometry));
      mesh.name = `${model.id}-${index === 0 ? "left" : "right"}`;
      group.add(mesh);
      return mesh;
    });
    group.updateMatrixWorld(true);
    const result = new STLExporter().parse(group, { binary: true });
    downloadBlob(
      new Blob([result], { type: "model/stl" }),
      getExportFileName(model, latestParamsRef.current).replace(
        /\.stl$/,
        "-two-up.stl",
      ),
    );
    sources.forEach((geometry) => geometry.dispose());
    meshes.forEach((mesh) => mesh.geometry.dispose());
  }, [model]);

  const printFiles = useCallback(() => {
    const current = latestParamsRef.current;
    const name = getExportFileName(model, current);
    const parts = model.viewer === "router-mortise-jig-v1"
      ? createRouterMortiseJigPartGeometries(current, model)
      : model.viewer === "router-tenon-jig-v1"
        ? createRouterTenonJigPartGeometries(current, model)
        : model.viewer === "bandsaw-sled-v1"
          ? createBandsawSledPartGeometries(current, model)
          : model.viewer === "miter-sled-bracket-v1"
            ? createMiterSledBracketPartGeometries(current, model)
            : null;
    if (!parts) {
      const blob = createStlBlob();
      return blob ? [{ blob, fileName: name }] : [];
    }
    return parts.map((part) => {
      const mesh = new THREE.Mesh(createCleanExportGeometry(part.geometry));
      mesh.name = `${model.id}-${part.key}`;
      mesh.updateMatrixWorld(true);
      const result = model.viewer === "bandsaw-sled-v1" && part.key.endsWith("-bracket")
        ? solidStl(mesh)
        : new STLExporter().parse(mesh, { binary: true });
      part.geometry.dispose();
      mesh.geometry.dispose();
      return {
        blob: new Blob([result], { type: "model/stl" }),
        fileName: name.replace(/\.stl$/, `-${part.key}.stl`),
      };
    });
  }, [model, createStlBlob]);

  const exportStl = useCallback(() => {
    if (model.viewer === "router-mortise-jig-v1" ||
        model.viewer === "router-tenon-jig-v1" ||
        model.viewer === "bandsaw-sled-v1" ||
        model.viewer === "miter-sled-bracket-v1") {
      const files = printFiles();
      const downloadNext = (index: number) => {
        const file = files[index];
        if (!file) return;
        downloadBlob(file.blob, file.fileName);
        if (index + 1 < files.length) window.setTimeout(() => downloadNext(index + 1), 100);
      };
      downloadNext(0);
      return;
    }
    const blob = createStlBlob();
    if (!blob) {
      return;
    }
    const fileName = getExportFileName(model, latestParamsRef.current);
    if (
      model.viewer === "dining-table-v1" &&
      (model.id !== "whisperer" ||
        getParam(latestParamsRef.current, "levelingFeetEnabled") >= 0.5)
    ) {
      const hardwareBlob = createDiningTableHardwareStlBlob();
      downloadBlob(
        blob,
        fileName.replace(/\.stl$/, "-support-free-wood-color-1.stl"),
      );
      if (hardwareBlob) {
        downloadBlob(
          hardwareBlob,
          fileName.replace(/\.stl$/, "-support-free-hardware-color-2.stl"),
        );
      }
      return;
    }
    downloadBlob(blob, fileName);
  }, [
    createDiningTableHardwareStlBlob,
    createStlBlob,
    printFiles,
    model,
  ]);

  const exportLidStl = useCallback(() => {
    if (model.viewer !== "simple-box-v1") return;
    const group = new THREE.Group();
    const meshes = createSimpleBoxLidPrintGeometries(latestParamsRef.current, model).map(
      (geometry, index) => {
        const mesh = new THREE.Mesh(createCleanExportGeometry(geometry));
        mesh.name = `${model.id}-lid-${index === 0 ? "plate" : "registration-skirt"}`;
        geometry.dispose();
        group.add(mesh);
        return mesh;
      },
    );
    group.updateMatrixWorld(true);
    const result = solidStl(group);
    downloadBlob(
      new Blob([result], { type: "model/stl" }),
      `${model.id}-lid-length-${getParam(latestParamsRef.current, "length").toFixed(1)}-width-${getParam(latestParamsRef.current, "width").toFixed(1)}.stl`,
    );
    meshes.forEach((mesh) => mesh.geometry.dispose());
  }, [model]);

  const exportBoxAndLidStl = useCallback(() => {
    if (model.viewer !== "simple-box-v1") return;
    const mainMesh = mainMeshRef.current;
    const trayLipMesh = trayLipMeshRef.current;
    const trayDividerGroup = trayDividerGroupRef.current;
    if (!mainMesh || !trayLipMesh || !trayDividerGroup) return;
    const group = new THREE.Group();
    const meshes: THREE.Mesh[] = [];
    const addMesh = (geometry: THREE.BufferGeometry, name: string) => {
      const mesh = new THREE.Mesh(createCleanExportGeometry(geometry));
      mesh.name = name;
      meshes.push(mesh);
      group.add(mesh);
      return mesh;
    };
    const boxPrintBedOffset =
      getParam(latestParamsRef.current, "lipHeight") -
      model.geometry.stackingLipFloorOverlap;
    addMesh(mainMesh.geometry, `${model.id}-body`).position.z = boxPrintBedOffset;
    addMesh(trayLipMesh.geometry, `${model.id}-stacking-lip`).position.z =
      boxPrintBedOffset;
    trayDividerGroup.children.forEach((child, index) => {
      if (child instanceof THREE.Mesh) {
        addMesh(child.geometry, `${model.id}-divider-${index + 1}`).position.z =
          boxPrintBedOffset;
      }
    });
    const offsetY = -(getParam(latestParamsRef.current, "width") + 10);
    createSimpleBoxLidPrintGeometries(latestParamsRef.current, model).forEach(
      (geometry, index) => {
        const mesh = addMesh(
          geometry,
          `${model.id}-lid-${index === 0 ? "plate" : "registration-skirt"}`,
        );
        mesh.position.y = offsetY;
        geometry.dispose();
      },
    );
    group.updateMatrixWorld(true);
    const result = solidStl(group);
    downloadBlob(
      new Blob([result], { type: "model/stl" }),
      `${model.id}-box-and-lid-length-${getParam(latestParamsRef.current, "length").toFixed(1)}-width-${getParam(latestParamsRef.current, "width").toFixed(1)}.stl`,
    );
    meshes.forEach((mesh) => mesh.geometry.dispose());
  }, [model]);

  const exportHoverTemplateStls = useCallback(() => {
    if (model.viewer !== "hover-dining-table-v1") return;
    const segments = createHoverDiningTableTemplateSegments(
      latestParamsRef.current,
      model,
      1,
    );
    const files = segments.map((segment) => {
      const mesh = new THREE.Mesh(createCleanExportGeometry(segment.geometry));
      mesh.name = `${model.id}-${segment.template}-template-part-${segment.index + 1}`;
      mesh.updateMatrixWorld(true);
      const result = new STLExporter().parse(mesh, { binary: true });
      mesh.geometry.dispose();
      segment.geometry.dispose();
      return {
        blob: new Blob([result], { type: "model/stl" }),
        fileName: segment.fileName,
      };
    });
    const downloadNext = (index: number) => {
      const file = files[index];
      if (!file) return;
      downloadBlob(file.blob, file.fileName);
      if (index + 1 < files.length) {
        window.setTimeout(() => downloadNext(index + 1), 100);
      }
    };
    downloadNext(0);
  }, [model]);

  const captureBrochureViews = useCallback(async () => {
    if (
      model.viewer !== "hover-dining-table-v1" &&
      model.viewer !== "dining-table-v1"
    ) {
      throw new Error("Brochure capture is only available for dining tables.");
    }
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    if (!camera || !controls || !renderer || !scene) {
      throw new Error("The 3D model is not ready for brochure capture.");
    }

    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const savedPosition = camera.position.clone();
    const savedUp = camera.up.clone();
    const savedTarget = controls.target.clone();
    const savedDamping = controls.enableDamping;
    const dimensions = getModelDimensions(model, latestParamsRef.current);
    const distance = Math.max(
      dimensions.height * 2.2,
      dimensions.length * 1.55,
      dimensions.width * 2.25,
    );
    const target = new THREE.Vector3(0, 0, dimensions.height * 0.25);
    const captures: string[] = [];
    const cameraPositions = [
      new THREE.Vector3(distance * 0.7, -distance * 0.78, distance * 0.52),
      new THREE.Vector3(-distance * 0.7, distance * 0.78, distance * 0.52),
      new THREE.Vector3(0, -distance, target.z + dimensions.height * 0.2),
      new THREE.Vector3(distance * 0.45, -distance * 0.55, target.z + distance * 0.82),
    ];

    controls.enableDamping = false;
    try {
      for (const position of cameraPositions) {
        camera.up.set(0, 0, 1);
        camera.position.copy(position);
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        controls.target.copy(target);
        controls.update();
        renderer.render(scene, camera);
        captures.push(renderer.domElement.toDataURL("image/jpeg", 0.86));
      }
    } finally {
      camera.up.copy(savedUp);
      camera.position.copy(savedPosition);
      controls.target.copy(savedTarget);
      controls.enableDamping = savedDamping;
      controls.update();
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      updateCubeOrientation();
    }

    if (captures.length !== 4 || captures.some((image) => image.length < 1_000)) {
      throw new Error("The multi-angle CAD references could not be captured.");
    }
    return captures;
  }, [model, updateCubeOrientation]);

  useImperativeHandle(
    ref,
    () => ({
      captureBrochureViews,
      exportStl,
      exportTwoUpStl,
      exportLidStl,
      exportBoxAndLidStl,
      exportHoverTemplateStls,
      getStlBlob: createStlBlob,
      resetCamera,
      setView: setCameraView,
    }),
    [captureBrochureViews, createStlBlob, exportBoxAndLidStl, exportHoverTemplateStls, exportLidStl, exportStl, exportTwoUpStl, resetCamera, setCameraView],
  );

  useEffect(() => {
    // The two hands of the miter sled bracket need mirrored viewpoints.
    const bladeSideChanged =
      model.viewer === "miter-sled-bracket-v1" &&
      latestParamsRef.current.bladeSide !== params.bladeSide;
    const keyholeViewChanged =
      model.viewer === "keyhole-leveling-tabs-v1" &&
      latestParamsRef.current.previewMode !== params.previewMode;
    latestParamsRef.current = params;
    latestCoreViewModeRef.current = coreViewMode;
    latestRenderModeRef.current = renderMode;
    latestShowOriginalRef.current = showOriginal;
    latestAssemblyModeRef.current = assemblyMode;
    updateMeshes();
    if (keyholeViewChanged || bladeSideChanged) resetCamera();
  }, [params, coreViewMode, renderMode, showOriginal, assemblyMode, updateMeshes, model.viewer, resetCamera]);

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background =
        theme === "dark" ? null : new THREE.Color(SCENE_BACKGROUND[theme]);
    }
    if (rendererRef.current) {
      rendererRef.current.setClearAlpha(theme === "dark" ? 0 : 1);
    }
    const mainMaterial = mainMaterialRef.current;
    if (mainMaterial && model.viewer === "weighted-paper-towel-holder-v1") {
      mainMaterial.color.set(theme === "dark" ? "#202734" : "#111318");
      mainMaterial.needsUpdate = true;
    }
  }, [model.viewer, theme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }

    const scene = new THREE.Scene();
    scene.background =
      theme === "dark" ? null : new THREE.Color(SCENE_BACKGROUND[theme]);
    sceneRef.current = scene;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setClearAlpha(theme === "dark" ? 0 : 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    rendererRef.current = renderer;
    container.append(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 2000);
    camera.up.set(0, 0, 1);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.mouseButtons.LEFT =
      latestInteractionModeRef.current === "pan"
        ? THREE.MOUSE.PAN
        : THREE.MOUSE.ROTATE;
    controls.touches.ONE =
      latestInteractionModeRef.current === "pan"
        ? THREE.TOUCH.PAN
        : THREE.TOUCH.ROTATE;
    controls.minDistance =
      model.viewer === "door-lock-adapter-v1" ||
      model.viewer === "compact-wall-bracket-v1" ||
      model.viewer === "concentric-tube-jig-v1" ||
      model.viewer === "drill-bit-holder-v1" ||
      model.viewer === "metric-nut-knob-v1" ||
      model.viewer === "pipe-clamp-bed-v1" ||
      model.viewer === "keyhole-leveling-tabs-v1" ||
      model.viewer === "miter-runner-wedge-v1" ||
      model.viewer === "router-mortise-jig-v1" ||
      model.viewer === "router-tenon-jig-v1" ||
      model.viewer === "bandsaw-sled-v1" ||
      model.viewer === "miter-sled-bracket-v1"
        ? 18
        : 80;
    controls.maxDistance = 1400;
    controlsRef.current = controls;
    const handleControlChange = () => updateCubeOrientation();
    let trackpadGestureUntil = 0;
    const handleTrackpadPan = (event: WheelEvent) => {
      if (event.ctrlKey) {
        trackpadGestureUntil = 0;
        return;
      }

      const now = performance.now();
      const isContinuingTrackpadGesture = now < trackpadGestureUntil;
      const isTrackpadGesture =
        event.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
        (isContinuingTrackpadGesture ||
          Math.abs(event.deltaX) > 0 ||
          Math.abs(event.deltaY) <= 12);
      if (!isTrackpadGesture) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      trackpadGestureUntil = now + 160;

      const cameraOffset = camera.position.clone().sub(controls.target);
      const worldUnitsPerPixel =
        (2 *
          cameraOffset.length() *
          Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
        Math.max(renderer.domElement.clientHeight, 1);
      const movement = new THREE.Vector3()
        .setFromMatrixColumn(camera.matrix, 0)
        .multiplyScalar(-event.deltaX * worldUnitsPerPixel);
      movement.add(
        new THREE.Vector3()
          .setFromMatrixColumn(camera.matrix, 1)
          .multiplyScalar(event.deltaY * worldUnitsPerPixel),
      );
      camera.position.add(movement);
      controls.target.add(movement);
      controls.update();
    };
    renderer.domElement.addEventListener("wheel", handleTrackpadPan, {
      capture: true,
      passive: false,
    });
    controls.addEventListener("change", handleControlChange);

    scene.add(new THREE.HemisphereLight("#ffffff", "#aeb7c4", 2.1));
    const keyLight = new THREE.DirectionalLight("#ffffff", 2.4);
    keyLight.position.set(180, -160, 260);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight("#dbeafe", 0.78);
    fillLight.position.set(-220, 140, 120);
    scene.add(fillLight);

    const initialDimensions = getModelDimensions(model, latestParamsRef.current);
    const gridSize = Math.max(
      initialDimensions.length * 1.8,
      initialDimensions.width * 1.8,
      260,
    );
    const gridColors = SCENE_GRID_COLORS[theme];
    const grid = new THREE.GridHelper(
      gridSize,
      26,
      gridColors.center,
      gridColors.grid,
    );
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.2;
    scene.add(grid);

    const initialParams = latestParamsRef.current;
    const guideGeometry =
      model.viewer === "weighted-paper-towel-holder-v1"
        ? new THREE.CylinderGeometry(
            getParam(initialParams, "diameter") / 2,
            getParam(initialParams, "diameter") / 2,
            getParam(initialParams, "height"),
            128,
            1,
            true,
          )
        : new THREE.BoxGeometry(
            initialDimensions.length,
            initialDimensions.width,
            initialDimensions.height,
          );
    const guide = new THREE.Mesh(
      guideGeometry,
      new THREE.MeshBasicMaterial({
        color: "#2563eb",
        transparent: true,
        opacity: 0.2,
        wireframe: true,
      }),
    );
    if (model.viewer === "weighted-paper-towel-holder-v1") {
      guide.rotation.x = Math.PI / 2;
    }
    guideMeshRef.current = guide;
    scene.add(guide);

    let disposed = false;
    const loader = new STLLoader();

    loader
      .loadAsync(model.stl.url)
      .then((mainGeometry) => {
        if (disposed) {
          mainGeometry.dispose();
          return;
        }

        const normalizedMain = normalizeGeometry(
          mainGeometry,
          model.geometry.mainAxis,
        );
        mainBaseRef.current = normalizedMain.basePositions;

        const woodTexture =
          model.viewer === "dining-table-v1"
            ? createWoodTexture(renderer, "oak")
            : model.viewer === "hover-dining-table-v1"
              ? createWoodTexture(renderer, "oak")
              : null;
        const isWoodFurniture =
          model.viewer === "dining-table-v1" ||
          model.viewer === "hover-dining-table-v1";
        const mainMaterial = new THREE.MeshStandardMaterial({
          color:
            model.viewer === "miter-sled-bracket-v1"
              ? "#4a628c"
              : model.viewer === "router-mortise-jig-v1"
              ? "#eee5d2"
              : isWoodFurniture
              ? "#ffffff"
              : model.viewer !== "weighted-paper-towel-holder-v1"
                ? "#d8dee9"
                : theme === "dark"
                  ? "#202734"
                  : "#111318",
          map: woodTexture,
          roughness:
            model.viewer === "hover-dining-table-v1"
              ? 0.62
              : model.viewer === "dining-table-v1"
                ? 0.72
                : 0.78,
          metalness: isWoodFurniture ? 0 : 0.08,
          side: THREE.DoubleSide,
        });
        mainMaterialRef.current = mainMaterial;
        const domeMaterial = new THREE.MeshStandardMaterial({
          color: model.viewer === "miter-sled-bracket-v1" ? "#86b6e4" : "#111318",
          roughness: 0.72,
          metalness: 0.06,
          side: THREE.DoubleSide,
        });
        domeMaterialRef.current = domeMaterial;
        const diningMetalMaterial = new THREE.MeshStandardMaterial({
          color: "#16191d",
          roughness: 0.48,
          metalness: 0.82,
          side: THREE.DoubleSide,
          // Buried screw shanks would bleed through the plastic with an offset.
          polygonOffset: model.viewer !== "miter-sled-bracket-v1",
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        diningMetalMaterialRef.current = diningMetalMaterial;
        const routerPreviewMaterial = new THREE.MeshStandardMaterial({
          color: "#4f7fa8",
          roughness: 0.32,
          metalness: 0.42,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        routerPreviewMaterialRef.current = routerPreviewMaterial;
        const routerWorkpieceMaterial = new THREE.MeshStandardMaterial({
          color: "#c99a62",
          roughness: 0.78,
          metalness: 0,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
        });
        routerWorkpieceMaterialRef.current = routerWorkpieceMaterial;
        const jigWoodMaterial = new THREE.MeshStandardMaterial({
          color: "#d2a66f",
          roughness: 0.8,
          metalness: 0,
          side: THREE.DoubleSide,
        });
        jigWoodMaterialRef.current = jigWoodMaterial;
        const brassMaterial = new THREE.MeshStandardMaterial({
          color: "#b9892f",
          roughness: 0.36,
          metalness: 0.72,
          side: THREE.DoubleSide,
        });
        brassMaterialRef.current = brassMaterial;
        const routerBitMaterial = new THREE.MeshStandardMaterial({
          color: "#d14f44",
          roughness: 0.38,
          metalness: 0.72,
          side: THREE.DoubleSide,
        });
        routerBitMaterialRef.current = routerBitMaterial;
        const sandMaterial = new THREE.MeshStandardMaterial({
          color: "#c7a45d",
          roughness: 0.86,
          metalness: 0,
          transparent: true,
          opacity: 0.9,
        });
        const ghostMaterial = new THREE.MeshBasicMaterial({
          color: "#7f8794",
          transparent: true,
          opacity: 0.22,
          wireframe: true,
        });

        const displayedGeometry = model.viewer === "door-lock-adapter-v1"
          ? createDoorLockAdapterGeometry(latestParamsRef.current, model)
          : model.viewer === "compact-wall-bracket-v1"
            ? createCompactWallBracketGeometry(latestParamsRef.current, model)
          : model.viewer === "concentric-tube-jig-v1"
            ? createConcentricTubeJigGeometry(latestParamsRef.current, model)
            : model.viewer === "drill-bit-holder-v1"
              ? createDrillBitHolderGeometry(latestParamsRef.current, model)
            : model.viewer === "metric-nut-knob-v1"
              ? createMetricNutKnobGeometry(latestParamsRef.current, model)
            : model.viewer === "pipe-clamp-bed-v1"
              ? createPipeClampBedGeometry(latestParamsRef.current, model)
            : model.viewer === "keyhole-leveling-tabs-v1"
              ? createKeyholeTabsGeometry(latestParamsRef.current, model)
            : model.viewer === "miter-runner-wedge-v1"
              ? createMiterRunnerWedgeGeometry(latestParamsRef.current, model)
            : model.viewer === "router-mortise-jig-v1"
              ? createRouterMortiseJigGuideGeometry(latestParamsRef.current, model)
            : model.viewer === "router-tenon-jig-v1"
              ? createRouterTenonJigBaseGeometry(latestParamsRef.current, model)
            : model.viewer === "miter-sled-bracket-v1"
              ? createMiterSledBracketGeometry(latestParamsRef.current, model)
            : model.viewer === "bandsaw-sled-v1"
              ? createBandsawSledGeometry(latestParamsRef.current, model)
            : model.viewer === "dining-table-v1"
              ? createDiningTableWoodGeometry(latestParamsRef.current, model)
            : model.viewer === "hover-dining-table-v1"
              ? createHoverDiningTableGeometry(latestParamsRef.current, model)
            : normalizedMain.geometry;
        const mainMesh = new THREE.Mesh(displayedGeometry, mainMaterial);
        mainMesh.name = `${model.id}-adjustable-body`;
        scene.add(mainMesh);
        mainMeshRef.current = mainMesh;

        if (model.viewer === "weighted-paper-towel-holder-v1") {
          const domeMesh = new THREE.Mesh(
            createRoundedTopGeometry(latestParamsRef.current, model),
            domeMaterial,
          );
          domeMesh.name = `${model.id}-rounded-weighted-center-tube-top`;
          scene.add(domeMesh);
          domeMeshRef.current = domeMesh;

          const sandFloorMesh = new THREE.Mesh(
            createSandChamberFloorGeometry(latestParamsRef.current, model),
            mainMaterial,
          );
          sandFloorMesh.name = `${model.id}-flush-sand-chamber-floor`;
          scene.add(sandFloorMesh);
          sandFloorMeshRef.current = sandFloorMesh;

          const sandMesh = new THREE.Mesh(
            createSandPreviewGeometry(latestParamsRef.current, model),
            sandMaterial,
          );
          sandMesh.name = `${model.id}-sand-fill-preview`;
          sandMesh.visible = latestCoreViewModeRef.current !== "surface";
          scene.add(sandMesh);
          sandMeshRef.current = sandMesh;
        } else if (model.viewer === "simple-box-v1") {
          const trayLipMesh = new THREE.Mesh(
            createTrayStackingLipGeometry(latestParamsRef.current, model),
            mainMaterial,
          );
          trayLipMesh.name = `${model.id}-stacking-lip`;
          scene.add(trayLipMesh);
          trayLipMeshRef.current = trayLipMesh;

          const dividerGroup = new THREE.Group();
          dividerGroup.name = `${model.id}-dividers`;
          for (const geometry of createTrayDividerGeometries(latestParamsRef.current, model)) {
            dividerGroup.add(new THREE.Mesh(geometry, mainMaterial));
          }
          scene.add(dividerGroup);
          trayDividerGroupRef.current = dividerGroup;

          const assemblyPreviewGroup = new THREE.Group();
          assemblyPreviewGroup.name = `${model.id}-assembly-preview`;
          scene.add(assemblyPreviewGroup);
          assemblyPreviewGroupRef.current = assemblyPreviewGroup;
        } else if (
          model.viewer === "router-mortise-jig-v1" ||
          model.viewer === "router-tenon-jig-v1" ||
          model.viewer === "bandsaw-sled-v1" ||
          model.viewer === "miter-sled-bracket-v1" ||
          model.viewer === "pipe-clamp-bed-v1" ||
          model.viewer === "keyhole-leveling-tabs-v1"
        ) {
          const previewGroup = new THREE.Group();
          previewGroup.name = `${model.id}-preview-stand-ins`;
          scene.add(previewGroup);
          routerMortisePreviewGroupRef.current = previewGroup;
        } else if (model.viewer === "dining-table-v1") {
          const hardwareGroup = new THREE.Group();
          hardwareGroup.name = `${model.id}-hardware`;
          const hardware = createDiningTableHardwareGeometries(
            latestParamsRef.current,
          );
          hardware.plates.forEach((geometry, index) => {
            const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
            mesh.name = `${model.id}-plate-${index + 1}`;
            hardwareGroup.add(mesh);
          });
          hardware.channels.forEach((geometry, index) => {
            const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
            mesh.name = `${model.id}-channel-${index + 1}`;
            hardwareGroup.add(mesh);
          });
          hardware.feet.forEach((geometry, index) => {
            const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
            mesh.name = `${model.id}-leveling-foot-${index + 1}`;
            hardwareGroup.add(mesh);
          });
          scene.add(hardwareGroup);
          diningHardwareGroupRef.current = hardwareGroup;
        } else if (model.viewer === "hover-dining-table-v1") {
          const hardwareGroup = new THREE.Group();
          hardwareGroup.name = `${model.id}-hardware`;
          const hardware = createHoverDiningTableHardwareGeometries(
            latestParamsRef.current,
          );
          hardware.channels.forEach((geometry, index) => {
            const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
            mesh.name = `${model.id}-c-channel-${index + 1}`;
            hardwareGroup.add(mesh);
          });
          hardware.feet.forEach((geometry, index) => {
            const mesh = new THREE.Mesh(geometry, diningMetalMaterial);
            mesh.name = `${model.id}-leveling-foot-${index + 1}`;
            hardwareGroup.add(mesh);
          });
          scene.add(hardwareGroup);
          hoverHardwareGroupRef.current = hardwareGroup;

          const explodedGroup = new THREE.Group();
          explodedGroup.name = `${model.id}-exploded-assembly`;
          explodedGroup.visible = latestAssemblyModeRef.current === "exploded";
          scene.add(explodedGroup);
          hoverExplodedGroupRef.current = explodedGroup;
        }

        const ghostMesh = new THREE.Mesh(
          normalizedMain.geometry.clone(),
          ghostMaterial,
        );
        ghostMesh.name = `${model.id}-original-overlay`;
        ghostMesh.visible = latestShowOriginalRef.current;
        scene.add(ghostMesh);
        ghostMeshRef.current = ghostMesh;

        if (
          model.viewer === "door-lock-adapter-v1" ||
          model.viewer === "compact-wall-bracket-v1" ||
          model.viewer === "concentric-tube-jig-v1" ||
          model.viewer === "drill-bit-holder-v1" ||
          model.viewer === "metric-nut-knob-v1" ||
          model.viewer === "pipe-clamp-bed-v1" ||
          model.viewer === "keyhole-leveling-tabs-v1" ||
          model.viewer === "miter-runner-wedge-v1" ||
          model.viewer === "router-mortise-jig-v1" ||
          model.viewer === "router-tenon-jig-v1" ||
          model.viewer === "miter-sled-bracket-v1" ||
          model.viewer === "dining-table-v1" ||
          model.viewer === "hover-dining-table-v1"
        ) {
          normalizedMain.geometry.dispose();
        }

        updateMeshes();
        resetCamera();

        mainGeometry.dispose();
        setMeshReady(true);
      })
      .catch((error) => {
        console.error(`Unable to load STL for ${model.name}`, error);
      });

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    const animate = () => {
      animationRef.current = requestAnimationFrame(animate);
      if (reviewOpen.current) return;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("wheel", handleTrackpadPan, true);
      controls.removeEventListener("change", handleControlChange);
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) {
            material.forEach((entry) => entry.dispose());
          } else {
            material.dispose();
          }
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [model, resetCamera, updateCubeOrientation, updateMeshes]);

  useEffect(() => {
    latestInteractionModeRef.current = interactionMode;
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }
    controls.mouseButtons.LEFT =
      interactionMode === "pan" ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.touches.ONE =
      interactionMode === "pan" ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  }, [interactionMode]);

  return (
    <div
      className="viewer"
      data-assembly-mode={assemblyMode}
      data-interaction-mode={interactionMode}
      ref={containerRef}
    >
      <div className="viewer-backdrop" aria-hidden="true" />
      {meshReady && assemblyMode !== "cut-list" && assemblyMode !== "templates" && (
        <PrintReview files={printFiles} params={params} onOpenChange={onReviewChange} />
      )}
      {model.viewer === "hover-dining-table-v1" &&
      assemblyMode === "cut-list" ? (
        <HoverDiningTableCutList model={model} params={params} unit={unit} />
      ) : null}
      {model.viewer === "hover-dining-table-v1" &&
      assemblyMode === "templates" &&
      hoverTemplateSummary ? (
        <aside className="hover-template-legend" aria-label="Routing template summary">
          {hoverTemplateSummary.templates.map((template) => {
            const isTop = template.kind === "top-rail";
            const isBottom = template.kind === "bottom-rail";
            return (
              <div key={template.kind}>
                <span
                  className={`template-swatch ${isTop ? "rail" : isBottom ? "bottom-rail" : "stile"}`}
                  aria-hidden="true"
                />
                <strong>
                  {isTop
                    ? "Top rail · B1"
                    : isBottom
                      ? "Bottom rail · B2"
                      : `${getParam(params, "endFrameStyle") >= 0.5 ? "Full-height leg" : "Vertical stile"} · B3`}
                </strong>
                <span>
                  {template.segmentCount} plates · {isTop || isBottom ? "mirror by end" : "mirror left/right"}
                </span>
              </div>
            );
          })}
          <p>
            {formatLength(hoverTemplateSummary.thickness, unit)} thick · {formatLength(hoverTemplateSummary.plateLength, unit)} usable plate · full-size STL export
          </p>
        </aside>
      ) : null}
      {model.viewer === "bandsaw-sled-v1" ? (
        <aside aria-label="Bandsaw sled material legend" className="bandsaw-material-legend">
          <span><i className="wood" aria-hidden="true" />Wood cut parts</span>
          <span><i className="printed" aria-hidden="true" />Printed STL parts</span>
          <span><i className="steel" aria-hidden="true" />Steel bolts &amp; washers</span>
          <span><i className="brass" aria-hidden="true" />Threaded inserts</span>
        </aside>
      ) : null}
      {model.viewer === "miter-sled-bracket-v1" ? (
        <aside aria-label="Miter sled bracket material legend" className="bandsaw-material-legend miter-sled-legend">
          <span><i className="bracket-blue" aria-hidden="true" />Printed bracket</span>
          <span><i className="rail-blue" aria-hidden="true" />Printed locating rail</span>
          <span><i className="wood" aria-hidden="true" />Plywood base &amp; wood fence</span>
          <span><i className="steel" aria-hidden="true" />Screws, washers &amp; nuts</span>
        </aside>
      ) : null}
      <div className="viewer-status" data-testid="viewer-status">
        {getStatusItems(model, params, unit).map((item) => (
          <span key={item}>{item}</span>
        ))}
        {model.viewer === "router-mortise-jig-v1" ? (
          <span>
            Router base stand-in {formatLength(getParam(params, "routerBaseDiameter"), unit)} Ø · preview only
          </span>
        ) : null}
        {model.viewer === "router-tenon-jig-v1" ? (
          <span>
            Auxiliary sub-base stand-in {formatLength(getParam(params, "routerBaseDiameter"), unit)} Ø · preview only
          </span>
        ) : null}
        <span>{RENDER_MODE_LABELS[renderMode]}</span>
        {model.viewer === "hover-dining-table-v1" &&
        assemblyMode === "exploded" ? (
          <span>Exploded · {getHoverDiningTablePieceCount(params)} pieces</span>
        ) : null}
        {model.viewer === "hover-dining-table-v1" &&
        assemblyMode === "cut-list" ? (
          <span>
            Cut list · full-size · {getHoverDiningTablePieceCount(params)} pieces
          </span>
        ) : null}
        {model.viewer === "hover-dining-table-v1" &&
        assemblyMode === "templates" ? (
          <span>
            Routing templates · exact {hoverTemplateSummary?.templates
              .map((template) =>
                template.kind === "top-rail"
                  ? "B1"
                  : template.kind === "bottom-rail"
                    ? "B2"
                    : "B3",
              )
              .join(" + ")} profiles · segmented STLs
          </span>
        ) : null}
      </div>
      <div className="viewer-nav" aria-label="3D view controls">
        <div className="viewer-tool-rail" role="group" aria-label="View tools">
          <button
            aria-label="Zoom in"
            onClick={() => zoomBy(0.82)}
            title="Zoom in"
            type="button"
          >
            <ZoomIn aria-hidden="true" />
          </button>
          <button
            aria-label="Zoom out"
            onClick={() => zoomBy(1.22)}
            title="Zoom out"
            type="button"
          >
            <ZoomOut aria-hidden="true" />
          </button>
          <button
            aria-label="Pan view"
            aria-pressed={interactionMode === "pan"}
            className={interactionMode === "pan" ? "active" : undefined}
            onClick={() =>
              setInteractionMode((current) =>
                current === "pan" ? "orbit" : "pan",
              )
            }
            title="Pan view with a mouse or one finger"
            type="button"
          >
            <Hand aria-hidden="true" />
          </button>
          <button
            aria-label="Center view"
            onClick={resetCamera}
            title="Center view"
            type="button"
          >
            <Focus aria-hidden="true" />
          </button>
          <button
            aria-label="Reset parameters"
            onClick={onResetParams}
            title="Reset parameters"
            type="button"
          >
            <RotateCcw aria-hidden="true" />
          </button>
          {ENABLE_TRAY_ORIENTATION_CONTROLS &&
          model.viewer === "japandi-tray-v1" ? (
            <TrayOrientationSnapControl
              maxRotation={model.geometry.footprintRotationDegrees}
              onChange={onTrayRotationChange}
              value={getParam(params, "rotation")}
            />
          ) : null}
        </div>
      </div>
      <div
        aria-label="Current camera orientation"
        className="orientation-cube-control"
        role="img"
      >
        <span aria-hidden="true" className="orientation-cube-scene">
          <span
            className="orientation-cube"
            style={{ transform: cubeTransform }}
          >
            <span className="orientation-cube-face orientation-cube-face-top">
              Top
            </span>
            <span className="orientation-cube-face orientation-cube-face-front">
              Front
            </span>
            <span className="orientation-cube-face orientation-cube-face-right">
              Right
            </span>
            <span className="orientation-cube-face orientation-cube-face-bottom">
              Bottom
            </span>
            <span className="orientation-cube-face orientation-cube-face-back">
              Back
            </span>
            <span className="orientation-cube-face orientation-cube-face-left">
              Left
            </span>
          </span>
        </span>
      </div>
    </div>
  );
});
