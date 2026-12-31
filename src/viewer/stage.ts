import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { type ThemeMode, type ViewerInteractionMode, clamp } from "../appTypes";
import type { ModelDimensions } from "../models/types";

export const SCENE_BACKGROUND: Record<ThemeMode, string> = {
  light: "#f7f8fb",
  dark: "#090c11",
};

const GRID_COLORS: Record<ThemeMode, { center: string; grid: string }> = {
  light: { center: "#c7ced8", grid: "#e2e6ec" },
  dark: { center: "#526073", grid: "#222a36" },
};

function addGround(scene: THREE.Scene, theme: ThemeMode, { length, width }: ModelDimensions) {
  scene.add(new THREE.HemisphereLight("#ffffff", "#aeb7c4", 2.1));
  const keyLight = new THREE.DirectionalLight("#ffffff", 2.4);
  keyLight.position.set(180, -160, 260);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight("#dbeafe", 0.78);
  fillLight.position.set(-220, 140, 120);
  scene.add(fillLight);
  const { center, grid } = GRID_COLORS[theme];
  const helper = new THREE.GridHelper(
    Math.max(length * 1.8, width * 1.8, 260),
    26,
    center,
    grid,
  );
  helper.rotation.x = Math.PI / 2;
  helper.position.z = -0.2;
  scene.add(helper);
  return helper;
}

/** Two-finger scrolling on a trackpad pans. A mouse wheel still zooms. */
function addTrackpadPan(controls: OrbitControls, camera: THREE.PerspectiveCamera, canvas: HTMLElement) {
  let gestureUntil = 0;
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey) {
      gestureUntil = 0;
      return;
    }
    const now = performance.now();
    const isTrackpad =
      event.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
      (now < gestureUntil || Math.abs(event.deltaX) > 0 || Math.abs(event.deltaY) <= 12);
    if (!isTrackpad) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    gestureUntil = now + 160;

    const worldUnitsPerPixel =
      (2 *
        camera.position.distanceTo(controls.target) *
        Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
      Math.max(canvas.clientHeight, 1);
    const axis = (column: number, pixels: number) =>
      new THREE.Vector3()
        .setFromMatrixColumn(camera.matrix, column)
        .multiplyScalar(pixels * worldUnitsPerPixel);
    const movement = axis(0, -event.deltaX).add(axis(1, event.deltaY));
    camera.position.add(movement);
    controls.target.add(movement);
    controls.update();
  };
  canvas.addEventListener("wheel", onWheel, { capture: true, passive: false });
  return () => canvas.removeEventListener("wheel", onWheel, true);
}

/** Renderer, lights, grid, camera and mouse controls for one 3D view. */
export function createStage(
  container: HTMLElement,
  options: {
    theme: ThemeMode;
    dimensions: ModelDimensions;
    minDistance: number;
    interactionMode: ViewerInteractionMode;
    isPaused: () => boolean;
    /** Runs before each frame is drawn. Return false to skip drawing it. */
    beforeFrame: () => boolean;
    onCameraMove: () => void;
  },
) {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    // For the filled faces of the workbench cut plane.
    stencil: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 2000);
  camera.up.set(0, 0, 1);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.minDistance = options.minDistance;
  controls.maxDistance = 1400;
  const removeTrackpadPan = addTrackpadPan(controls, camera, renderer.domElement);
  controls.addEventListener("change", options.onCameraMove);
  const grid = addGround(scene, options.theme, options.dimensions);

  const resize = () => {
    const { width, height } = container.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  let frame = 0;
  const animate = () => {
    frame = requestAnimationFrame(animate);
    if (options.isPaused()) return;
    controls.update();
    if (!options.beforeFrame()) return;
    renderer.render(scene, camera);
  };

  const stage = {
    scene,
    renderer,
    camera,
    controls,
    setTheme(theme: ThemeMode) {
      scene.background = theme === "dark" ? null : new THREE.Color(SCENE_BACKGROUND[theme]);
      renderer.setClearAlpha(theme === "dark" ? 0 : 1);
    },
    setInteractionMode(mode: ViewerInteractionMode) {
      const pan = mode === "pan";
      controls.mouseButtons.LEFT = pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      controls.touches.ONE = pan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    },
    zoomBy(scale: number) {
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(
        clamp(offset.length() * scale, controls.minDistance, controls.maxDistance),
      );
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
    /** CSS transform that turns the orientation cube like the camera. */
    cubeTransform() {
      const offset = camera.position.clone().sub(controls.target);
      const horizontal = Math.hypot(offset.x, offset.y);
      const degrees = THREE.MathUtils.radToDeg;
      const pitch = clamp(-degrees(Math.atan2(offset.z, horizontal)), -82, 82);
      const yaw = horizontal < 0.001 ? 0 : -degrees(Math.atan2(offset.x, -offset.y));
      return `rotateX(${pitch.toFixed(1)}deg) rotateY(${yaw.toFixed(1)}deg)`;
    },
    dispose() {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      removeTrackpadPan();
      controls.removeEventListener("change", options.onCameraMove);
      controls.dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
  stage.setTheme(options.theme);
  stage.setInteractionMode(options.interactionMode);
  animate();
  return stage;
}

export type Stage = ReturnType<typeof createStage>;
