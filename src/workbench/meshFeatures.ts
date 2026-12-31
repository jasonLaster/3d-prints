/**
 * Recovers CAD-like features (corners, edges, circles, flat faces) from a
 * triangle mesh, so the measure tool can snap to what a person sees rather
 * than to triangulation artefacts. Pure math: no scene, DOM, or renderer.
 */
import * as THREE from "three";

const WELD = 1e-3;
/** Triangles closer to coplanar than this belong to the same flat face. */
const FLAT_COS = Math.cos(THREE.MathUtils.degToRad(0.4));
/** Sharper folds than this are edges a person can see. */
const SHARP_COS = Math.cos(THREE.MathUtils.degToRad(25));
const COLLINEAR_COS = Math.cos(THREE.MathUtils.degToRad(0.3));
const MIN_CIRCLE_SEGMENTS = 10;

export type Circle = {
  center: THREE.Vector3;
  normal: THREE.Vector3;
  radius: number;
};

export type SnapEdge =
  | { type: "line"; a: THREE.Vector3; b: THREE.Vector3 }
  | { type: "circle"; circle: Circle; loop: THREE.Vector3[] }
  | { type: "curve"; a: THREE.Vector3; b: THREE.Vector3 };

/** Outline segments with their corners, straight runs, and circles resolved. */
export class EdgeGraph {
  readonly corners: number[] = [];
  private readonly links = new Map<number, number[]>();
  private readonly cornerSet = new Set<number>();
  private readonly circles = new Map<number, { circle: Circle; loop: number[] } | null>();

  constructor(
    readonly vertices: THREE.Vector3[],
    /** Vertex index pairs. */
    readonly segments: number[],
  ) {
    for (let index = 0; index < segments.length; index += 2) {
      this.link(segments[index], segments[index + 1]);
      this.link(segments[index + 1], segments[index]);
    }
    for (const [vertex, neighbors] of this.links) {
      if (neighbors.length === 2 && this.turnCos(neighbors[0], vertex, neighbors[1]) > SHARP_COS) continue;
      this.corners.push(vertex);
      this.cornerSet.add(vertex);
    }
  }

  private link(from: number, to: number) {
    const list = this.links.get(from);
    if (!list) this.links.set(from, [to]);
    else if (!list.includes(to)) list.push(to);
  }

  /** Cosine of the change of direction walking a → b → c. 1 is straight on. */
  private turnCos(a: number, b: number, c: number) {
    const from = this.vertices[b].clone().sub(this.vertices[a]).normalize();
    return from.dot(this.vertices[c].clone().sub(this.vertices[b]).normalize());
  }

  /** Follow the outline from a → b while the bend stays within `minCos`. */
  private walk(a: number, b: number, minCos: number) {
    const path = [a, b];
    for (;;) {
      const current = path[path.length - 1];
      const previous = path[path.length - 2];
      if (current === a || this.cornerSet.has(current)) return path;
      const next = this.links.get(current)!.find((vertex) => vertex !== previous);
      if (next === undefined || this.turnCos(previous, current, next) < minCos) return path;
      path.push(next);
    }
  }

  private loopThrough(a: number, b: number) {
    const cached = this.circles.get(a);
    if (cached !== undefined) return cached;
    const path = this.walk(a, b, SHARP_COS);
    const closed = path.length > MIN_CIRCLE_SEGMENTS && path[path.length - 1] === a;
    const loop = closed ? path.slice(0, -1) : path;
    // A cut also crosses the diagonal inside each flat facet. Those points lie
    // on the chord, short of the true radius, so only real bends count.
    const bends = loop.filter((vertex, index) =>
      this.turnCos(loop[(index || loop.length) - 1], vertex, loop[(index + 1) % loop.length]) < COLLINEAR_COS);
    const circle = closed ? fitCircle(bends.map((vertex) => this.vertices[vertex])) : null;
    const result = circle ? { circle, loop } : null;
    for (const vertex of closed ? loop : [a]) this.circles.set(vertex, result);
    return result;
  }

  /** What the segment belongs to: a hole rim, a straight edge, or a curve. */
  resolve(segment: number): SnapEdge {
    const a = this.segments[segment * 2];
    const b = this.segments[segment * 2 + 1];
    const round = this.loopThrough(a, b);
    if (round) {
      return { type: "circle", circle: round.circle, loop: round.loop.map((vertex) => this.vertices[vertex]) };
    }
    const forward = this.walk(a, b, COLLINEAR_COS);
    const backward = this.walk(b, a, COLLINEAR_COS);
    const endB = forward[forward.length - 1];
    const endA = backward[backward.length - 1];
    const length = this.vertices[endA].distanceTo(this.vertices[endB]);
    // One facet of a rounded corner looks straight, but its neighbors are of
    // similar length and bend away. A real straight edge dwarfs them.
    const facet = [endA, endB].some((end, side) => {
      if (this.cornerSet.has(end)) return false;
      const inside = side === 0 ? backward[backward.length - 2] : forward[forward.length - 2];
      const beyond = this.links.get(end)!.find((vertex) => vertex !== inside);
      return beyond !== undefined && length < 2.5 * this.vertices[end].distanceTo(this.vertices[beyond]);
    });
    return { type: facet ? "curve" : "line", a: this.vertices[endA], b: this.vertices[endB] };
  }
}

export function fitCircle(points: THREE.Vector3[]): Circle | null {
  if (points.length < MIN_CIRCLE_SEGMENTS) return null;
  const third = Math.floor(points.length / 3);
  const [a, b, c] = [points[0], points[third], points[third * 2]];
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const normal = ab.clone().cross(ac);
  const doubled = normal.lengthSq();
  if (doubled < 1e-9) return null;
  const center = normal
    .clone()
    .cross(ab)
    .multiplyScalar(ac.lengthSq())
    .add(ac.clone().cross(normal).multiplyScalar(ab.lengthSq()))
    .divideScalar(2 * doubled)
    .add(a);
  normal.normalize();
  const radius = center.distanceTo(a);
  const tolerance = Math.max(0.002, radius * 0.002);
  const round = points.every((point) => {
    const offset = point.clone().sub(center);
    return Math.abs(offset.length() - radius) < tolerance && Math.abs(offset.dot(normal)) < tolerance;
  });
  return round ? { center, normal, radius } : null;
}

export type FaceRegion = {
  normal: THREE.Vector3;
  point: THREE.Vector3;
  /** False for one facet of a cylinder, fillet, or other curved surface. */
  flat: boolean;
  triangles: number[];
};

export class MeshFeatures {
  readonly vertices: THREE.Vector3[] = [];
  readonly edges: EdgeGraph;
  /** Welded vertex index per triangle corner. */
  private readonly corners: Uint32Array;
  private readonly normals: Float64Array;
  private readonly areas: Float64Array;
  /** Neighbor triangle across each triangle side, or -1. */
  private readonly neighbors: Int32Array;

  constructor(geometry: THREE.BufferGeometry) {
    const position = geometry.getAttribute("position");
    const index = geometry.getIndex();
    const cornerCount = index ? index.count : position.count;
    const triangleCount = Math.floor(cornerCount / 3);
    this.corners = new Uint32Array(triangleCount * 3);
    this.normals = new Float64Array(triangleCount * 3);
    this.areas = new Float64Array(triangleCount);
    this.neighbors = new Int32Array(triangleCount * 3).fill(-1);

    const welded = new Map<string, number>();
    for (let corner = 0; corner < triangleCount * 3; corner += 1) {
      const source = index ? index.getX(corner) : corner;
      const x = position.getX(source);
      const y = position.getY(source);
      const z = position.getZ(source);
      const key = `${Math.round(x / WELD)},${Math.round(y / WELD)},${Math.round(z / WELD)}`;
      let vertex = welded.get(key);
      if (vertex === undefined) {
        vertex = this.vertices.length;
        welded.set(key, vertex);
        this.vertices.push(new THREE.Vector3(x, y, z));
      }
      this.corners[corner] = vertex;
    }

    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const sides = new Map<number, number[]>();
    const stride = this.vertices.length;
    for (let triangle = 0; triangle < triangleCount; triangle += 1) {
      const [a, b, c] = this.triangle(triangle);
      ab.subVectors(this.vertices[b], this.vertices[a]);
      ac.subVectors(this.vertices[c], this.vertices[a]);
      const cross = ab.cross(ac);
      const doubled = cross.length();
      this.areas[triangle] = doubled / 2;
      if (doubled < 1e-9) continue;
      cross.divideScalar(doubled).toArray(this.normals, triangle * 3);
      [[a, b], [b, c], [c, a]].forEach(([from, to], side) => {
        const key = Math.min(from, to) * stride + Math.max(from, to);
        const list = sides.get(key);
        if (list) list.push(triangle * 3 + side);
        else sides.set(key, [triangle * 3 + side]);
      });
    }

    const outline: number[] = [];
    for (const [key, list] of sides) {
      if (list.length === 2) {
        const [first, second] = list;
        this.neighbors[first] = Math.floor(second / 3);
        this.neighbors[second] = Math.floor(first / 3);
        if (this.foldCos(this.neighbors[first], this.neighbors[second]) > SHARP_COS) continue;
      }
      outline.push(Math.floor(key / stride), key % stride);
    }
    this.edges = new EdgeGraph(this.vertices, outline);
  }

  triangle(index: number): [number, number, number] {
    return [this.corners[index * 3], this.corners[index * 3 + 1], this.corners[index * 3 + 2]];
  }

  private foldCos(first: number, second: number) {
    const n = this.normals;
    return n[first * 3] * n[second * 3] + n[first * 3 + 1] * n[second * 3 + 1] + n[first * 3 + 2] * n[second * 3 + 2];
  }

  /** The flat region around a triangle. */
  face(seed: number): FaceRegion {
    const normal = new THREE.Vector3().fromArray(this.normals, seed * 3);
    const point = this.vertices[this.corners[seed * 3]];
    const seen = new Set([seed]);
    const triangles = [seed];
    const folds: Array<{ triangle: number; side: number; beyond: number }> = [];
    for (let cursor = 0; cursor < triangles.length; cursor += 1) {
      const triangle = triangles[cursor];
      for (let side = 0; side < 3; side += 1) {
        const beyond = this.neighbors[triangle * 3 + side];
        if (beyond < 0 || seen.has(beyond)) continue;
        const cos = this.foldCos(seed, beyond);
        if (cos > FLAT_COS) {
          seen.add(beyond);
          triangles.push(beyond);
        } else if (this.foldCos(triangle, beyond) > SHARP_COS) {
          folds.push({ triangle, side, beyond });
        }
      }
    }
    // Curved surfaces are strips of similar width that bend gently into each
    // other. A flat face may also end in a gentle bend (a fillet), but then it
    // is much wider than the first strip of the fillet.
    const curved = folds.some(({ triangle, side, beyond }) => {
      const from = this.vertices[this.corners[triangle * 3 + side]];
      const to = this.vertices[this.corners[triangle * 3 + ((side + 1) % 3)]];
      const along = to.clone().sub(from);
      const length = along.length();
      if (length < 1e-6) return false;
      const across = along.divideScalar(length).cross(normal);
      let width = 0;
      for (const member of triangles) {
        for (const vertex of this.triangle(member)) {
          width = Math.max(width, Math.abs(this.vertices[vertex].clone().sub(from).dot(across)));
        }
      }
      return width < 2.5 * ((2 * this.areas[beyond]) / length);
    });
    return { normal, point, flat: !curved, triangles };
  }
}
