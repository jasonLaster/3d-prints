import * as THREE from "three";
import type { MaterialName, MaterialSpec } from "../models/definition";
import type { ThemeMode } from "../appTypes";

export const SCENE_MATERIALS: Record<MaterialName, MaterialSpec> = {
  body: { color: "#d8dee9", roughness: 0.78, metalness: 0.08 },
  accent: { color: "#111318", roughness: 0.72, metalness: 0.06 },
  metal: { color: "#16191d", roughness: 0.48, metalness: 0.82, raised: true },
  router: {
    color: "#4f7fa8",
    roughness: 0.32,
    metalness: 0.42,
    opacity: 0.34,
    depthWrite: false,
  },
  workpiece: { color: "#c99a62", roughness: 0.78, metalness: 0, opacity: 0.58 },
  wood: { color: "#d2a66f", roughness: 0.8, metalness: 0 },
  brass: { color: "#b9892f", roughness: 0.36, metalness: 0.72 },
  bit: { color: "#d14f44", roughness: 0.38, metalness: 0.72 },
  sand: {
    color: "#c7a45d",
    roughness: 0.86,
    metalness: 0,
    opacity: 0.9,
    singleSided: true,
  },
};

export function materialColor(color: MaterialSpec["color"], theme: ThemeMode) {
  return typeof color === "string" ? color : color[theme];
}

export function createMaterial(
  spec: MaterialSpec,
  theme: ThemeMode,
  texture: THREE.Texture | null = null,
) {
  return new THREE.MeshStandardMaterial({
    color: materialColor(spec.color, theme),
    map: texture,
    roughness: spec.roughness,
    metalness: spec.metalness,
    transparent: spec.opacity !== undefined,
    opacity: spec.opacity ?? 1,
    depthWrite: spec.depthWrite ?? true,
    side: spec.singleSided ? THREE.FrontSide : THREE.DoubleSide,
    polygonOffset: spec.raised ?? false,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}
