import * as THREE from "three";
import type { ViewPreset } from "../appTypes";
import type { CameraView, ModelConfig, PrintDefinition } from "../models/definition";
import type { ModelParams } from "../models/types";

const DEFAULT_ISO = [0.7, -0.78, 0.52] as const;

export function getCameraView(
  definition: PrintDefinition,
  config: ModelConfig,
  params: ModelParams,
  aspect: number,
): CameraView {
  const dimensions = definition.dimensions(params, config);
  const { camera } = definition;
  const distance =
    Math.max(dimensions.height * 2.2, dimensions.length * 1.55, dimensions.width * 2.25) *
    (camera?.fitWidth ? Math.max(1, 1 / aspect) : 1);
  const target =
    camera?.target?.(params, config, dimensions) ??
    new THREE.Vector3(0, 0, dimensions.height * 0.25);
  return { distance, dimensions, target, params };
}

/** Where the camera sits for a view preset, and which way is up. */
export function placeCamera(
  preset: ViewPreset,
  view: CameraView,
  camera: PrintDefinition["camera"],
) {
  const { distance, dimensions, target } = view;
  const flatDistance = Math.max(distance, dimensions.height * 10);
  const edgeZ = target.z + dimensions.height * 0.2;
  const up = new THREE.Vector3(0, 0, 1);
  const position = new THREE.Vector3();
  switch (preset) {
    case "top":
      up.set(0, 1, 0);
      position.z = target.z + (camera?.topDistance?.(view) ?? flatDistance);
      break;
    case "bottom":
      up.set(0, -1, 0);
      position.z = target.z - (camera?.bottomDistance?.(view) ?? flatDistance);
      break;
    case "xEdge":
      position.set(0, -distance, edgeZ);
      break;
    case "yEdge":
      position.set(distance, 0, edgeZ);
      break;
    case "iso":
      if (camera?.iso) position.set(...camera.iso(view));
      else position.set(...DEFAULT_ISO).multiplyScalar(distance);
  }
  position.x += target.x;
  position.y += target.y;
  return { position, up };
}

/** Four fixed angles used as references for generated brochure photos. */
export function getBrochureCameras({ distance, dimensions, target }: CameraView) {
  return [
    new THREE.Vector3(distance * 0.7, -distance * 0.78, distance * 0.52),
    new THREE.Vector3(-distance * 0.7, distance * 0.78, distance * 0.52),
    new THREE.Vector3(0, -distance, target.z + dimensions.height * 0.2),
    new THREE.Vector3(distance * 0.45, -distance * 0.55, target.z + distance * 0.82),
  ];
}
