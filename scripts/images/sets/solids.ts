import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { extrudeInFrame, hullInFrame, manifoldToGeometry, withCsg, type CsgScope, type Frame } from "../../../src/models/csg";
import type { ModelConfig, ModelParams } from "../../../src/models/types";

// Shop props for the studio renders, built to scale in mm so that a part can be
// shown where it is used. They are plain on purpose, and carry no brand.

export type PropPart = {
  id: string;
  /** How Blender paints it: see `finish` in studio.py. */
  finish: "wood" | "ply" | "bench" | "steel" | "iron" | "aluminium" | "paint" | "black" | "clear" | "plastic";
  color?: string;
  geometry: THREE.BufferGeometry;
};

/**
 * Surroundings for one model. Every set is in the model's own coordinates and
 * takes its sizes from the model, so that a part that would not fit shows.
 */
export type SetBuilder = (params: ModelParams, config: ModelConfig) => PropPart[];

export const PLAN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };

export const solid = (build: (scope: CsgScope) => Manifold) => withCsg((_csg, scope) => manifoldToGeometry(build(scope)));
export const rectangle = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function box(scope: CsgScope, [x0, y0, z0]: number[], [x1, y1, z1]: number[], ease = 0): Manifold {
  if (!ease) return extrudeInFrame(scope, PLAN, rectangle(x0, y0, x1, y1), z0, z1);
  const inset = rectangle(x0 + ease, y0 + ease, x1 - ease, y1 - ease);
  const full = rectangle(x0, y0, x1, y1);
  return hullInFrame(scope, PLAN, [{ outline: inset, w: z0 }, { outline: full, w: z0 + ease }, { outline: full, w: z1 - ease }, { outline: inset, w: z1 }]);
}

export const boxGeometry = (from: number[], to: number[], ease = 1) => solid((scope) => box(scope, from, to, ease));

/** A round bar between two points. */
export function rod(from: [number, number, number], to: [number, number, number], radius: number, endRadius = radius) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const geometry = new THREE.CylinderGeometry(endRadius, radius, a.distanceTo(b), 48);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return geometry.applyQuaternion(turn).translate(...a.add(b).multiplyScalar(0.5).toArray());
}

/** Move and turn a whole set from its own frame into the model's. */
export function place(parts: PropPart[], matrix: THREE.Matrix4): PropPart[] {
  for (const part of parts) part.geometry.applyMatrix4(matrix);
  return parts;
}
