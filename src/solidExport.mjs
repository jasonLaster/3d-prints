import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import Module from "manifold-3d";

let ready;
let kernel;
export function prepareSolidExport(wasmUrl) {
  return ready ??= Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined).then(module => {
    module.setup();
    kernel = module;
  });
}

// Weld coincident triangle corners, then union only touching/intersecting shells.
// A separate lid on the same plate remains a separate component.
export function solidStl(object) {
  object.updateMatrixWorld(true);
  const coords = [];
  const point = new THREE.Vector3();
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { index, attributes: { position } } = mesh.geometry;
    for (let i = 0; i < (index?.count ?? position.count); i++) {
      point.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      coords.push(point.x, point.y, point.z);
    }
  });
  const mesh = new kernel.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(coords),
    triVerts: Uint32Array.from({ length: coords.length / 3 }, (_, i) => i),
  });
  mesh.merge();
  const input = new kernel.Manifold(mesh);
  const resources = [input];
  const geometry = new THREE.BufferGeometry();
  try {
    const shells = input.decompose();
    resources.push(...shells);
    const union = kernel.Manifold.union(shells);
    resources.push(union);
    const result = union.getMesh();
    if (!result.triVerts.length) throw Error("Solid union returned an empty mesh");
    geometry.setAttribute("position", new THREE.BufferAttribute(result.vertProperties, 3));
    geometry.setIndex(new THREE.BufferAttribute(result.triVerts, 1));
    return new STLExporter().parse(new THREE.Mesh(geometry), { binary: true });
  } finally {
    geometry.dispose();
    resources.reverse().forEach(resource => resource.delete());
  }
}
