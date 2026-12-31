import Module from "manifold-3d-v4";
import type { Manifold, ManifoldToplevel, Mat4, Vec2, Vec3 } from "manifold-3d-v4";
import * as THREE from "three";

// Shared solid-modeling kernel. Manifold (https://github.com/elalish/manifold)
// guarantees watertight, manifold boolean results, so printable parts with
// holes, slots, grooves, and nut traps can be modeled as real CSG instead of
// overlapping shells.
//
// This uses Manifold 4 (npm alias `manifold-3d-v4`), whose booleans leave no
// slivers in these parts. `solidExport.mjs` stays on `manifold-3d` 3.0.1: 4.0.0
// rejects some of the older hand-built meshes it welds.
//
// The kernel is WASM and loads asynchronously. Call `initCsg()` once at startup
// (the app does this when it loads a CSG model; Node scripts and tests await it too),
// then geometry functions may call `getCsg()` synchronously.

let toplevel: ManifoldToplevel | null = null;
let loading: Promise<ManifoldToplevel> | null = null;

export function initCsg(options: { wasmUrl?: string } = {}) {
  if (toplevel) return Promise.resolve(toplevel);
  if (!loading) {
    const config = options.wasmUrl ? { locateFile: () => options.wasmUrl! } : undefined;
    loading = Module(config).then((module) => {
      module.setup();
      toplevel = module;
      return module;
    });
  }
  return loading;
}

export function isCsgReady() {
  return toplevel !== null;
}

export function getCsg(): ManifoldToplevel {
  if (!toplevel) {
    throw new Error("CSG kernel is not initialized; await initCsg() before building CSG geometry");
  }
  return toplevel;
}

/**
 * Tracks WASM objects created while building a part so they can be freed in
 * one call. Manifold objects live in WASM memory and are not garbage collected.
 */
export class CsgScope {
  private readonly objects: Array<{ delete(): void }> = [];

  track<T extends { delete(): void }>(object: T): T {
    this.objects.push(object);
    return object;
  }

  dispose() {
    for (const object of this.objects.splice(0)) object.delete();
  }
}

/** Run a builder with a scope that is always disposed afterwards. */
export function withCsg<T>(build: (csg: ManifoldToplevel, scope: CsgScope) => T): T {
  const scope = new CsgScope();
  try {
    return build(getCsg(), scope);
  } finally {
    scope.dispose();
  }
}

export type Frame = { origin: Vec3; u: Vec3; v: Vec3; w: Vec3 };

/** Column-major 4×4 matrix mapping local (u, v, w) coordinates into a frame. */
export function frameMatrix({ origin, u, v, w }: Frame): Mat4 {
  return [u[0], u[1], u[2], 0, v[0], v[1], v[2], 0, w[0], w[1], w[2], 0, origin[0], origin[1], origin[2], 1];
}

/**
 * Extrude a 2D outline drawn in a frame's (u, v) plane along its w axis from
 * w0 to w1. Holes are given as separate polygons and subtracted (even-odd).
 */
export function extrudeInFrame(
  scope: CsgScope,
  frame: Frame,
  outline: Vec2[],
  w0: number,
  w1: number,
  holes: Vec2[][] = [],
): Manifold {
  const { Manifold, CrossSection } = getCsg();
  const section = scope.track(CrossSection.evenOdd([outline, ...holes]));
  const prism = scope.track(Manifold.extrude(section, w1 - w0)).translate(0, 0, w0);
  scope.track(prism);
  return scope.track(prism.transform(frameMatrix(frame)));
}

/** Convex hull of several outlines placed at different w stations (lofted lead-ins). */
export function hullInFrame(scope: CsgScope, frame: Frame, sections: Array<{ outline: Vec2[]; w: number }>): Manifold {
  const { Manifold } = getCsg();
  const points: Vec3[] = [];
  for (const { outline, w } of sections) {
    for (const [a, b] of outline) {
      points.push([
        frame.origin[0] + frame.u[0] * a + frame.v[0] * b + frame.w[0] * w,
        frame.origin[1] + frame.u[1] * a + frame.v[1] * b + frame.w[1] * w,
        frame.origin[2] + frame.u[2] * a + frame.v[2] * b + frame.w[2] * w,
      ]);
    }
  }
  return scope.track(Manifold.hull(points));
}

export function unionAll(scope: CsgScope, parts: Manifold[]): Manifold {
  const { Manifold } = getCsg();
  return scope.track(Manifold.union(parts));
}

export function subtractAll(scope: CsgScope, body: Manifold, cutters: Manifold[]): Manifold {
  if (cutters.length === 0) return body;
  return scope.track(body.subtract(unionAll(scope, cutters)));
}

/** Convert a Manifold solid into an indexed three.js BufferGeometry. */
export function manifoldToGeometry(solid: Manifold): THREE.BufferGeometry {
  const mesh = solid.getMesh();
  const positions = new Float32Array(mesh.numVert * 3);
  for (let vertex = 0; vertex < mesh.numVert; vertex += 1) {
    positions[vertex * 3] = mesh.vertProperties[vertex * mesh.numProp];
    positions[vertex * 3 + 1] = mesh.vertProperties[vertex * mesh.numProp + 1];
    positions[vertex * 3 + 2] = mesh.vertProperties[vertex * mesh.numProp + 2];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  flat.computeBoundingBox();
  flat.computeBoundingSphere();
  return flat;
}
