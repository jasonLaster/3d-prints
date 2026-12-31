/**
 * Path-traced photo of the parts on screen. This module and its path tracer
 * load only when a render starts. Nothing here invents geometry: the triangles
 * are the viewer's own, with studio materials and lighting around them.
 */
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GradientEquirectTexture, WebGLPathTracer } from "three-gpu-pathtracer";
import { createWoodTexture } from "../woodTexture";
import type { PhotoPart } from "./engine";
import { MeshFeatures } from "./meshFeatures";

export type PhotoRequest = {
  parts: PhotoPart[];
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  samples: number;
};

export type PhotoJob = {
  canvas: HTMLCanvasElement;
  save: () => Promise<Blob>;
  cancel: () => void;
};

/** Model space is Z-up; the path tracer's sky is Y-up. */
const TO_Y_UP = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

export function startPhotoRender(
  { parts, camera: viewCamera, width, height, samples }: PhotoRequest,
  onProgress: (done: number) => void,
  onError: (error: unknown) => void,
): PhotoJob {
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  let stopped = false;
  let timer = 0;
  const cancel = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    renderer.dispose();
    renderer.forceContextLoss();
  };

  const camera = viewCamera.clone();
  viewCamera.updateMatrixWorld();
  TO_Y_UP.clone().multiply(viewCamera.matrixWorld).decompose(camera.position, camera.quaternion, camera.scale);
  // Show at least everything the viewport shows, whatever the photo's shape.
  const viewAspect = viewCamera.aspect;
  camera.aspect = width / height;
  if (camera.aspect < viewAspect) {
    const half = Math.tan(THREE.MathUtils.degToRad(viewCamera.fov / 2)) * (viewAspect / camera.aspect);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half));
  }
  camera.updateProjectionMatrix();

  const run = async () => {
    const scene = buildStudio(parts, camera, renderer);
    const tracer = new WebGLPathTracer(renderer);
    tracer.bounces = 6;
    tracer.filterGlossyFactor = 0.4;
    tracer.rasterizeScene = false;
    tracer.renderDelay = 0;
    tracer.minSamples = 1;
    tracer.fadeDuration = 0;
    // Small tiles keep the page responsive on modest GPUs.
    tracer.tiles.set(3, 3);
    tracer.setScene(scene, camera);
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    const gl = renderer.getContext() as WebGL2RenderingContext;
    let reported = -1;
    let fence: WebGLSync | null = null;
    const step = () => {
      if (stopped) return;
      try {
        if (gl.isContextLost()) throw new Error("The graphics device stopped responding.");
        // Submitting returns at once. Without waiting for the device, passes
        // pile up, the page freezes, and the progress shown is not real.
        if (fence) {
          if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
            timer = window.setTimeout(step, 2);
            return;
          }
          gl.deleteSync(fence);
          fence = null;
          const done = Math.floor(tracer.samples + 1e-3);
          if (done !== reported) {
            reported = done;
            onProgress(done);
          }
          if (done >= samples) return;
        }
        tracer.renderSample();
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      } catch (error) {
        cancel();
        onError(error);
        return;
      }
      timer = window.setTimeout(step, 0);
    };
    step();
  };
  // Let the dialog paint before the scene build blocks the thread.
  timer = window.setTimeout(() => {
    run().catch((error) => {
      cancel();
      onError(error);
    });
  }, 30);

  return {
    canvas: renderer.domElement,
    cancel,
    save: () =>
      new Promise((resolve, reject) =>
        renderer.domElement.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("The image could not be encoded."))),
          "image/png",
        ),
      ),
  };
}

function buildStudio(parts: PhotoPart[], camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const wood = createWoodTexture(renderer, "oak");
  wood?.repeat.set(1, 1);
  const bounds = new THREE.Box3();
  for (const part of parts) {
    const geometry = photoGeometry(part);
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox!);
    scene.add(new THREE.Mesh(geometry, photoMaterial(part, wood)));
  }
  const size = bounds.getSize(new THREE.Vector3()).length() || 100;
  const center = bounds.getCenter(new THREE.Vector3());
  const floorY = bounds.min.y - size * 1e-4;

  const sky = new GradientEquirectTexture(64);
  sky.topColor.set("#ffffff");
  sky.bottomColor.set("#9aa0aa");
  sky.exponent = 1.4;
  sky.update();
  scene.environment = sky;
  scene.environmentIntensity = 0.75;
  scene.background = new THREE.Color("#e9e9e7");

  // A seamless sweep all the way around, so no horizon line shows from any
  // angle. Views from underneath have to look through the floor instead.
  if (camera.position.y > floorY) {
    const radius = Math.max(size * 5, camera.position.distanceTo(center) * 1.6);
    const bend = radius * 0.45;
    const profile = [new THREE.Vector2(0, 0), new THREE.Vector2(radius - bend, 0)];
    for (let step = 1; step <= 24; step += 1) {
      const angle = (step / 24) * (Math.PI / 2);
      profile.push(new THREE.Vector2(radius - bend + Math.sin(angle) * bend, bend - Math.cos(angle) * bend));
    }
    const sweep = new THREE.Mesh(
      new THREE.LatheGeometry(profile, 96),
      new THREE.MeshStandardMaterial({ color: "#dddcd8", roughness: 0.95, side: THREE.DoubleSide }),
    );
    sweep.position.set(center.x, floorY, center.z);
    scene.add(sweep);
  }

  // Key light up and to the left of the camera, with a cooler rim opposite.
  const toCamera = camera.position.clone().sub(center).setY(0).normalize();
  if (toCamera.lengthSq() < 0.5) toCamera.set(0, 0, 1);
  const left = new THREE.Vector3(-toCamera.z, 0, toCamera.x).negate();
  const softbox = (color: string, intensity: number, extent: number, at: THREE.Vector3) => {
    const light = new THREE.RectAreaLight(color, intensity, extent, extent);
    light.position.copy(center).add(at);
    light.lookAt(center);
    scene.add(light);
  };
  softbox("#fff4e6", 9, size * 0.9,
    left.clone().multiplyScalar(size * 1.1).addScaledVector(toCamera, size * 0.5).setY(size * 1.5));
  softbox("#e6efff", 3.5, size * 0.8,
    left.clone().multiplyScalar(-size * 1.3).addScaledVector(toCamera, -size * 0.7).setY(size * 1.1));
  return scene;
}

function photoGeometry(part: PhotoPart) {
  // Clone first: the viewer owns the original and may be about to replace it.
  const source = new THREE.BufferGeometry();
  source.setAttribute("position", part.geometry.getAttribute("position").clone());
  if (part.geometry.index) source.setIndex(part.geometry.index.clone());
  // Smooth shading across facets, sharp at real edges. Positions do not move.
  const geometry = toCreasedNormals(source, THREE.MathUtils.degToRad(30));
  addGrainCoordinates(geometry, part.finish === "wood" ? grainDirection(source) : new THREE.Vector3(1, 0, 0));
  geometry.applyMatrix4(TO_Y_UP.clone().multiply(part.matrix));
  source.dispose();
  return geometry;
}

/** Grain runs along the longest edge of the board. */
function grainDirection(geometry: THREE.BufferGeometry) {
  const { vertices, segments } = new MeshFeatures(geometry).edges;
  const grain = new THREE.Vector3(1, 0, 0);
  let longest = 0;
  for (let index = 0; index < segments.length; index += 2) {
    const edge = vertices[segments[index + 1]].clone().sub(vertices[segments[index]]);
    if (edge.lengthSq() > longest) {
      longest = edge.lengthSq();
      grain.copy(edge).normalize();
    }
  }
  return grain;
}

function addGrainCoordinates(geometry: THREE.BufferGeometry, grain: THREE.Vector3) {
  const position = geometry.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let index = 0; index < position.count; index += 3) {
    a.fromBufferAttribute(position, index);
    b.fromBufferAttribute(position, index + 1);
    c.fromBufferAttribute(position, index + 2);
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const endGrain = Math.abs(normal.dot(grain)) > 0.8;
    const along = endGrain
      ? (Math.abs(normal.z) < 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).cross(normal).normalize()
      : grain.clone().addScaledVector(normal, -grain.dot(normal)).normalize();
    const across = normal.clone().cross(along);
    [a, b, c].forEach((point, corner) => {
      uv[(index + corner) * 2] = point.dot(along) / 300;
      uv[(index + corner) * 2 + 1] = point.dot(across) / 80;
    });
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

function photoMaterial(part: PhotoPart, wood: THREE.Texture | null) {
  switch (part.finish) {
    case "wood":
      return new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.62, side: THREE.DoubleSide });
    case "steel":
      return new THREE.MeshPhysicalMaterial({ color: "#c3c6ca", metalness: 1, roughness: 0.26, side: THREE.DoubleSide });
    case "brass":
      return new THREE.MeshPhysicalMaterial({ color: "#d9ad5b", metalness: 1, roughness: 0.28, side: THREE.DoubleSide });
    case "sand":
      return new THREE.MeshPhysicalMaterial({ color: part.color, roughness: 1, side: THREE.DoubleSide });
    default:
      return new THREE.MeshPhysicalMaterial({
        color: part.color,
        roughness: 0.42,
        specularIntensity: 0.9,
        side: THREE.DoubleSide,
      });
  }
}
