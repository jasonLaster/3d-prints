import * as T from "three";
import { layout, type Loops, type Point } from "./letters";
import { parts as p, type Design } from "./product";

// Adapted from jig's leeStepStool.ts (3447f3f). Inches, Z up, front at -Y.
// Cap and wall routines share loops, including the islands inside A, B, O, etc.
export function legCenters(d: Design): Point[] {
  return [-1, 1].flatMap((x) =>
    [-1, 1].map((y): Point => [x * (d.length / 2 - p.inset), y * (d.depth / 2 - p.inset)]),
  );
}

function outline(d: Design, inset: number): Point[] {
  const x = d.length / 2 - p.corner,
    y = d.depth / 2 - p.corner;
  const r = p.corner - inset;
  return [
    [x, y],
    [-x, y],
    [-x, -y],
    [x, -y],
  ].flatMap(([cx, cy], i) =>
    Array.from({ length: 13 }, (_, j): Point => {
      const a = ((i + j / 12) * Math.PI) / 2;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }),
  );
}

function socket([x, y]: Point): Point[] {
  const r = p.legRadius + p.socketGap;
  return Array.from({ length: 64 }, (_, i) => [
    x + r * Math.cos((i * Math.PI) / 32),
    y + r * Math.sin((i * Math.PI) / 32),
  ]);
}

function roundInset(loop: Point[], distance: number): Point[] {
  return loop.map(([x, y], i) => {
    const [px, py] = loop[(i + loop.length - 1) % loop.length];
    const [nx, ny] = loop[(i + 1) % loop.length];
    const a = new T.Vector2(x - px, y - py).normalize();
    const b = new T.Vector2(nx - x, ny - y).normalize();
    const scale = distance / Math.max(0.35, 1 + a.dot(b));
    return [x - (a.y + b.y) * scale, y + (a.x + b.x) * scale];
  });
}

class Solid {
  vertices: number[] = [];
  light: number[] = [];

  vertex(v: Point, z: number, shade: number) {
    this.vertices.push(v[0], v[1], z);
    this.light.push(shade, shade, shade);
  }

  cap([perimeter, ...holes]: Loops, z: number, up = true, light = 1) {
    const all = [perimeter, ...holes].flat();
    const vectors = (loop: Point[]) => loop.map(([x, y]) => new T.Vector2(x, y));
    for (const t of T.ShapeUtils.triangulateShape(vectors(perimeter), holes.map(vectors))) {
      if (!up) t.reverse();
      t.forEach((i) => this.vertex(all[i], z, light));
    }
  }

  wall(lower: Point[], upper: Point[], z0: number, z1: number, inside = false, l0 = 1, l1 = 1) {
    lower.forEach((_, i) => {
      const j = (i + 1) % lower.length;
      const [a, b] = inside ? [j, i] : [i, j];
      this.vertex(lower[a], z0, l0);
      this.vertex(lower[b], z0, l0);
      this.vertex(upper[b], z1, l1);
      this.vertex(lower[a], z0, l0);
      this.vertex(upper[b], z1, l1);
      this.vertex(upper[a], z1, l1);
    });
  }

  finish(d: Design) {
    const uv = [];
    for (let i = 0; i < this.vertices.length; i += 3) {
      const [x, y, z] = this.vertices.slice(i, i + 3);
      uv.push(
        0.5 + x / (d.length * 1.04),
        0.51 + (y + (z - d.height) * 0.85) / ((d.depth + 3.5) * 1.05),
      );
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.vertices, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.light, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

export function stoolGeometry(d: Design) {
  const slab = new Solid();
  const letters = layout(d);
  const sockets = legCenters(d).map(socket);
  const z = d.height,
    base = z - p.thickness,
    floor = z - p.pieceDepth;
  const edge = outline(d, p.edge),
    outer = outline(d, 0);
  slab.cap([edge, ...sockets], base, false);
  slab.cap([edge, ...sockets, ...letters.map((l) => l.pocket[0])], z);
  sockets.forEach((hole) => slab.wall(hole, hole, base, z, true, 0.2, 0.6));
  slab.wall(outer, outer, base + p.edge, z - p.edge);
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 16,
      b = ((j + 1) * Math.PI) / 16;
    const ring = (angle: number) => outline(d, p.edge * (1 - Math.cos(angle)));
    const dz = (angle: number) => p.edge * (1 - Math.sin(angle));
    slab.wall(ring(b), ring(a), base + dz(b), base + dz(a));
    slab.wall(ring(a), ring(b), z - dz(a), z - dz(b));
  }

  const inserts = letters.map(({ insert, pocket, width }) => {
    slab.cap(pocket, floor, true, 0.38);
    pocket.forEach((loop, i) => {
      if (i) slab.cap([loop], z);
      slab.wall(loop, loop, floor, z, true, 0.16, 0.65);
    });
    const piece = new Solid();
    const r = (p.roundover * width) / 2;
    piece.cap(insert, floor, false);
    piece.cap(
      insert.map((loop) => roundInset(loop, r)),
      z,
    );
    insert.forEach((loop) => {
      piece.wall(loop, loop, floor, z - r, false, 0.65, 1);
      let prev = loop;
      for (let i = 1; i <= 5; i++) {
        const a = (i * Math.PI) / 10,
          b = ((i - 1) * Math.PI) / 10;
        const next = roundInset(loop, r * (1 - Math.cos(a)));
        piece.wall(prev, next, z - r + r * Math.sin(b), z - r + r * Math.sin(a));
        prev = next;
      }
    });
    return piece.finish(d);
  });

  return { top: slab.finish(d), inserts, ...joint(d) };
}

// Both halves of the split leg and the wedge use the same cut lines.
// The short arcs at the ends of the wedge follow the outside of the leg.
function profile(width: number) {
  const r = p.legRadius;
  const a = Math.acos(width / (2 * r));
  const right = Array.from({ length: 33 }, (_, i): Point => {
    const t = (i / 16 - 1) * a;
    return [r * Math.cos(t), r * Math.sin(t)];
  });
  const left = right.map(([x, y]): Point => [-x, -y]);
  const back: Point = [0, r],
    front: Point = [0, -r];
  return {
    right,
    left,
    band: [right[right.length - 1], back, left[0], left[left.length - 1], front, right[0]],
    ring: [...right, back, ...left, front],
  };
}

function joint(d: Design) {
  const leg = new Solid(),
    wedge = new Solid();
  const lower = profile(p.wedgeTip),
    upper = profile(p.wedgeWidth);
  const z = d.height - p.wedgeDepth;
  leg.cap([lower.ring], 0, false, 0.72);
  const shaft = d.height - p.thickness;
  // Shade the foot and the section in the seat's shadow.
  const ring = lower.ring;
  leg.wall(ring, ring, 0, 1.6, false, 0.68, 1);
  leg.wall(ring, ring, 1.6, shaft - 1.6);
  leg.wall(ring, ring, shaft - 1.6, shaft, false, 1, 0.68);
  leg.wall(ring, ring, shaft, z, false, 0.68, 0.68);
  leg.cap([lower.band], z, true, 0.45);
  for (const side of ["left", "right"] as const) {
    leg.wall(lower[side], upper[side], z, d.height, false, 0.68, 0.68);
    leg.cap([upper[side]], d.height, true, 0.72);
  }
  wedge.cap([lower.band], z, false);
  wedge.wall(lower.band, upper.band, z, d.height);
  wedge.cap([upper.band], d.height);
  return { leg: finishJoint(leg, d), wedge: finishJoint(wedge, d) };
}

function finishJoint(solid: Solid, d: Design) {
  const g = solid.finish(d);
  const { position, normal, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    if (Math.abs(normal.getZ(i)) > 0.99) {
      uv.setXY(i, 0.21 + x * 0.24, 0.32 + y * 0.25);
    } else {
      // Smooth the cylindrical surface, leaving the mating faces flat.
      if (normal.getX(i) * x + normal.getY(i) * y > p.legRadius * 0.9)
        normal.setXYZ(i, x / p.legRadius, y / p.legRadius, 0);
      uv.setXY(i, 0.04 + (0.92 * z) / d.height, 0.45 + x * 0.18 + y * 0.15);
    }
  }
  return g;
}
