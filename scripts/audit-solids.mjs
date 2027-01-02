// Solid checks for model audits: measures STLs and looks for parts that collide.
import Module from "manifold-3d-v4";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

const wasm = await Module();
wasm.setup();
const { Manifold, Mesh } = wasm;

export function readStl(bytes) {
  const geometry = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  geometry.computeBoundingBox();
  return geometry;
}

/** Throws when the surface is not closed. */
export function toSolid(geometry) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const points = flat.getAttribute("position");
  const ids = new Map();
  const corners = [];
  const triangles = Uint32Array.from({ length: points.count }, (_, i) => {
    const corner = [points.getX(i), points.getY(i), points.getZ(i)];
    // A lathe's seam can differ in the last digit.
    const key = corner.map((value) => Math.round(value * 1e5)).join();
    if (!ids.has(key)) {
      ids.set(key, ids.size);
      corners.push(...corner);
    }
    return ids.get(key);
  });
  return new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(corners), triVerts: triangles }));
}

/** Shared volume of two parts in mm³. */
export function overlap(a, b) {
  return toSolid(a).intersect(toSolid(b)).volume();
}

/** Where a line goes into and out of the surface, as distances from `origin`. */
export function crossings(geometry, origin, direction) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const hits = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction)).intersectObject(mesh).map((hit) => hit.distance);
  return hits.filter((distance, i) => i === 0 || distance - hits[i - 1] > 1e-4);
}

/** Empty space between solids along a line. */
export function gaps(geometry, origin, direction) {
  const all = crossings(geometry, origin, direction);
  return all.slice(1, -1).flatMap((distance, i) => (i % 2 === 0 ? [all[i + 2] - distance] : []));
}
