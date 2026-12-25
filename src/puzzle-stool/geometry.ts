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

  const leg = new T.CylinderGeometry(p.legRadius, p.legRadius, z, 64, 12);
  leg.rotateX(Math.PI / 2).translate(0, 0, z / 2);
  const light = [],
    { position, normal, uv } = leg.attributes;
  for (let i = 0; i < position.count; i++) {
    // The two UVs at the cylinder seam share one exact position. sin(2π)
    // otherwise leaves a tiny negative X at the end of each ring.
    if (Math.abs(position.getX(i)) < 1e-12) position.setX(i, 0);
    if (Math.abs(position.getY(i)) < 1e-12) position.setY(i, 0);
    const h = position.getZ(i),
      end = Math.abs(normal.getZ(i)) > 0.99;
    const shade = end ? 0.72 : 0.68 + 0.32 * T.MathUtils.smoothstep(Math.min(h, base - h), 0, 1.6);
    light.push(shade, shade, shade);
    if (end) uv.setXY(i, 0.05 + uv.getX(i) * 0.32, 0.15 + uv.getY(i) * 0.35);
    else uv.setXY(i, 0.04 + (0.92 * h) / z, 0.25 + 0.4 * uv.getX(i));
  }
  leg.setAttribute("color", new T.Float32BufferAttribute(light, 3));
  return { top: slab.finish(d), inserts, leg };
}
