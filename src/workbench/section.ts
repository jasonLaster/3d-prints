/** Cutting plane: exact outline of the cut, plus stencil-filled cut faces. */
import * as THREE from "three";
import { EdgeGraph } from "./meshFeatures";

export type SectionAxis = "x" | "y" | "z";
export type SectionState = { axis: SectionAxis; position: number; flipped: boolean };

export const AXIS_VECTORS: Record<SectionAxis, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};

/** Three.js keeps the side where the plane distance is positive. */
export function sectionPlane({ axis, position, flipped }: SectionState) {
  const normal = AXIS_VECTORS[axis].clone().multiplyScalar(flipped ? 1 : -1);
  return new THREE.Plane(normal, flipped ? -position : position);
}

/**
 * Intersects a mesh with a plane. Returns world-space segments as a flat
 * [ax, ay, az, bx, by, bz, …] array.
 */
export function sliceGeometry(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, plane: THREE.Plane) {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const local = plane.clone().applyMatrix4(matrix.clone().invert());
  const { x: nx, y: ny, z: nz } = local.normal;
  const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const side = [0, 0, 0];
  const crossing = new THREE.Vector3();
  const output: number[] = [];
  for (let corner = 0; corner + 2 < count; corner += 3) {
    for (let k = 0; k < 3; k += 1) {
      const source = index ? index.getX(corner + k) : corner + k;
      const x = position.getX(source);
      const y = position.getY(source);
      const z = position.getZ(source);
      points[k].set(x, y, z);
      // Nudging points that lie on the plane keeps every crossing two-ended.
      side[k] = nx * x + ny * y + nz * z + local.constant || 1e-9;
    }
    if (side[0] > 0 === side[1] > 0 && side[1] > 0 === side[2] > 0) continue;
    for (let k = 0; k < 3; k += 1) {
      const next = (k + 1) % 3;
      if (side[k] > 0 === side[next] > 0) continue;
      crossing
        .lerpVectors(points[k], points[next], side[k] / (side[k] - side[next]))
        .applyMatrix4(matrix);
      output.push(crossing.x, crossing.y, crossing.z);
    }
  }
  return output;
}

/** Whether a point on the plane lies inside the sliced solid. */
export function insideSlice(segments: number[], axis: SectionAxis, point: THREE.Vector3) {
  const u = axis === "x" ? 1 : 0;
  const v = axis === "z" ? 1 : 2;
  const pu = point.getComponent(u);
  const pv = point.getComponent(v);
  let inside = false;
  for (let index = 0; index < segments.length; index += 6) {
    const av = segments[index + v];
    const bv = segments[index + 3 + v];
    if (av > pv === bv > pv) continue;
    const au = segments[index + u];
    const bu = segments[index + 3 + u];
    if (pu < au + ((pv - av) / (bv - av)) * (bu - au)) inside = !inside;
  }
  return inside;
}

/** The cut outline as snappable edges. */
export function sliceEdges(segments: number[]) {
  const vertices: THREE.Vector3[] = [];
  const lookup = new Map<string, number>();
  const links: number[] = [];
  const vertexAt = (offset: number) => {
    const point = new THREE.Vector3(segments[offset], segments[offset + 1], segments[offset + 2]);
    const key = `${Math.round(point.x * 1e3)},${Math.round(point.y * 1e3)},${Math.round(point.z * 1e3)}`;
    let vertex = lookup.get(key);
    if (vertex === undefined) {
      vertex = vertices.push(point) - 1;
      lookup.set(key, vertex);
    }
    return vertex;
  };
  for (let index = 0; index < segments.length; index += 6) {
    const a = vertexAt(index);
    const b = vertexAt(index + 3);
    if (a !== b) links.push(a, b);
  }
  return new EdgeGraph(vertices, links);
}

const stencilMaterial = (side: THREE.Side, pass: THREE.StencilOp, plane: THREE.Plane) =>
  new THREE.MeshBasicMaterial({
    clippingPlanes: [plane],
    colorWrite: false,
    depthTest: false,
    depthWrite: false,
    side,
    stencilFail: pass,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilWrite: true,
    stencilZFail: pass,
    stencilZPass: pass,
  });

export type CapSource = { mesh: THREE.Mesh; matrix: THREE.Matrix4; color: THREE.Color; layer: number };

/**
 * Fills the cut. Counting back faces up and front faces down along each view
 * ray leaves a nonzero stencil exactly where the plane passes through solid
 * material, including where shells overlap. Each cap resets the stencil, so
 * every part gets its own color.
 */
export class SectionCaps {
  readonly group = new THREE.Group();
  private readonly plane: THREE.Plane;
  private readonly back: THREE.Material;
  private readonly front: THREE.Material;
  private readonly quad = new THREE.PlaneGeometry(1, 1);
  private readonly outline: THREE.LineSegments;
  private caps: THREE.Mesh[] = [];
  private counters: Array<{ source: CapSource; meshes: THREE.Mesh[] }> = [];

  constructor(plane: THREE.Plane) {
    this.plane = plane;
    this.back = stencilMaterial(THREE.BackSide, THREE.IncrementWrapStencilOp, plane);
    this.front = stencilMaterial(THREE.FrontSide, THREE.DecrementWrapStencilOp, plane);
    this.outline = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: "#1b1f26" }),
    );
    this.outline.renderOrder = 900;
    this.outline.frustumCulled = false;
  }

  setSources(sources: CapSource[]) {
    this.clear();
    sources.forEach((source, index) => {
      const meshes = [this.back, this.front].map((material) => {
        const mesh = new THREE.Mesh(source.mesh.geometry, material);
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        // Later parts win where parts overlap, such as a screw in wood.
        mesh.renderOrder = 10 + source.layer * 100 + index * 0.02;
        this.group.add(mesh);
        return mesh;
      });
      this.counters.push({ source, meshes });
      const cap = new THREE.Mesh(
        this.quad,
        new THREE.MeshStandardMaterial({
          color: source.color,
          metalness: 0,
          roughness: 0.9,
          side: THREE.DoubleSide,
          stencilFail: THREE.KeepStencilOp,
          stencilFunc: THREE.NotEqualStencilFunc,
          stencilRef: 0,
          stencilWrite: true,
          stencilZFail: THREE.ReplaceStencilOp,
          stencilZPass: THREE.ReplaceStencilOp,
        }),
      );
      cap.frustumCulled = false;
      cap.renderOrder = 10 + source.layer * 100 + index * 0.02 + 0.01;
      this.caps.push(cap);
      this.group.add(cap);
    });
    this.group.add(this.outline);
  }

  /** Follow the plane and any exploded offsets. */
  update(section: SectionState, bounds: THREE.Box3, segments: number[][]) {
    const center = bounds.getCenter(new THREE.Vector3());
    center[section.axis] = section.position;
    const size = bounds.getSize(new THREE.Vector3()).length() * 1.5 + 10;
    for (const cap of this.caps) {
      cap.position.copy(center);
      cap.scale.set(size, size, 1);
      cap.quaternion.setFromUnitVectors(AXIS_VECTORS.z, this.plane.normal.clone().negate());
    }
    for (const { source, meshes } of this.counters) {
      for (const mesh of meshes) mesh.matrix.copy(source.matrix);
    }
    const positions = segments.flat();
    this.outline.geometry.dispose();
    this.outline.geometry = new THREE.BufferGeometry();
    this.outline.geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    // Sit just in front of the fill, on the side the viewer can see.
    this.outline.position.copy(this.plane.normal).multiplyScalar(-0.02);
  }

  private clear() {
    for (const cap of this.caps) (cap.material as THREE.Material).dispose();
    this.caps = [];
    this.counters = [];
    this.group.clear();
  }

  dispose() {
    this.clear();
    this.back.dispose();
    this.front.dispose();
    this.quad.dispose();
    this.outline.geometry.dispose();
    (this.outline.material as THREE.Material).dispose();
    this.group.removeFromParent();
  }
}
