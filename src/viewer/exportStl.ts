import * as THREE from "three";
import { cleanTriangles } from "../cleanTriangles.mjs";

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function createCleanExportGeometry(geometry: THREE.BufferGeometry) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const cleanPositions = cleanTriangles(source.getAttribute("position").array);
  source.dispose();

  const cleanGeometry = new THREE.BufferGeometry();
  cleanGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(cleanPositions, 3),
  );
  cleanGeometry.computeVertexNormals();
  cleanGeometry.computeBoundingBox();
  cleanGeometry.computeBoundingSphere();

  return cleanGeometry;
}
