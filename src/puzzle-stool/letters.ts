import C from "clipper-lib";
import { parts, endMargin, validName, type Design } from "./product";

export type Point = [number, number];
export type Loops = Point[][];
export type Letter = {
  insert: Loops;
  pocket: Loops;
  center: number;
  width: number;
  height: number;
  thumb: Point;
};

// Centerlines for a one-piece, round-ended alphabet, on a 100 × 100 grid.
// Curves are sampled here so the model, top-down proof and bag use identical paths.
function arc(cx: number, cy: number, rx: number, ry: number, start: number, end: number) {
  const steps = Math.ceil(Math.abs(end - start) / 10);
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = ((start + ((end - start) * i) / steps) * Math.PI) / 180;
    return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
  });
}
const bowl = arc(34, 75, 66, 25, 90, -90);
const oval = [[...arc(50, 73, 50, 27, 0, 180), ...arc(50, 27, 50, 27, 180, 360), [100, 73]]] as Loops;
const strokes: Record<string, Loops> = {
  A: [
    [
      [0, 0],
      [50, 100],
      [100, 0],
    ],
    [
      [16, 25],
      [84, 25],
    ],
  ],
  B: [
    [[0, 50], [0, 100], ...bowl, [0, 50]],
    [[0, 0], [0, 50], ...arc(34, 25, 66, 25, 90, -90), [0, 0]],
  ],
  C: [[...arc(51, 73, 51, 27, 24, 180), ...arc(51, 27, 51, 27, 180, 336)]],
  D: [[[0, 0], [0, 100], ...arc(31, 66, 69, 34, 90, 0), ...arc(31, 34, 69, 34, 0, -90), [0, 0]]],
  F: [
    [
      [0, 0],
      [0, 100],
      [100, 100],
    ],
    [
      [0, 52],
      [76, 52],
    ],
  ],
  G: [[...arc(51, 73, 51, 27, 29, 180), ...arc(50, 27, 50, 27, 180, 360), [100, 46], [63, 46]]],
  H: [
    [
      [0, 0],
      [0, 100],
    ],
    [
      [100, 0],
      [100, 100],
    ],
    [
      [0, 50],
      [100, 50],
    ],
  ],
  I: [
    [
      [50, 0],
      [50, 100],
    ],
    [
      [6, 0],
      [94, 0],
    ],
    [
      [6, 100],
      [94, 100],
    ],
  ],
  J: [[[29, 100], [100, 100], ...arc(50, 26, 50, 26, 0, -180)]],
  K: [
    [
      [0, 0],
      [0, 100],
    ],
    [
      [100, 100],
      [0, 48],
    ],
    [
      [36, 66],
      [100, 0],
    ],
  ],
  M: [
    [
      [0, 0],
      [0, 100],
      [50, 43],
      [100, 100],
      [100, 0],
    ],
  ],
  N: [
    [
      [0, 0],
      [0, 100],
      [100, 0],
      [100, 100],
    ],
  ],
  O: oval,
  P: [[[0, 0], [0, 100], ...bowl, [0, 50]]],
  Q: [
    ...oval,
    [
      [63, 23],
      [100, 0],
    ],
  ],
  R: [
    [[0, 0], [0, 100], ...bowl, [0, 50]],
    [
      [44, 50],
      [100, 0],
    ],
  ],
  S: [[...arc(50, 75, 50, 25, 30, 270), ...arc(50, 25, 50, 25, 90, -150).slice(1)]],
  T: [
    [
      [0, 100],
      [100, 100],
    ],
    [
      [50, 100],
      [50, 0],
    ],
  ],
  U: [[[0, 100], ...arc(50, 28, 50, 28, 180, 360), [100, 100]]],
  V: [
    [
      [0, 100],
      [50, 0],
      [100, 100],
    ],
  ],
  W: [
    [
      [0, 100],
      [17, 0],
      [50, 61],
      [83, 0],
      [100, 100],
    ],
  ],
  X: [
    [
      [0, 0],
      [100, 100],
    ],
    [
      [0, 100],
      [100, 0],
    ],
  ],
  Y: [
    [
      [0, 100],
      [50, 53],
      [100, 100],
    ],
    [
      [50, 53],
      [50, 0],
    ],
  ],
  Z: [
    [
      [0, 100],
      [100, 100],
      [0, 0],
      [100, 0],
    ],
  ],
};

const precision = 100000;
function path(loop: Point[]): C.Path {
  return loop.map(([x, y]) => ({ X: Math.round(x * precision), Y: Math.round(y * precision) }));
}
function points(paths: C.Paths): Loops {
  return paths
    .map((p) => C.Clipper.CleanPolygon(p, 10))
    .filter((p) => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 0.00005 * precision ** 2)
    .sort((a, b) => C.Clipper.Area(b) - C.Clipper.Area(a))
    .map((p) => p.map(({ X, Y }) => [X / precision, Y / precision]));
}
function expand(loops: Loops, radius: number, stroke = false): Loops {
  const offset = new C.ClipperOffset(2, 0.001 * precision);
  for (const loop of loops) {
    const line = path(loop);
    const first = line[0],
      last = line[line.length - 1];
    // A closed stroke needs a continuous join. Two round endcaps in the
    // same spot leave very short edges that fold over on the top roundover.
    const closed = first.X === last.X && first.Y === last.Y;
    const end = closed ? C.EndType.etClosedLine : C.EndType.etOpenRound;
    offset.AddPath(line, C.JoinType.jtRound, stroke ? end : C.EndType.etClosedPolygon);
  }
  const result: C.Paths = [];
  offset.Execute(result, radius * precision);
  return points(result);
}

// Retain the jig's softened corners and short center arm on Lee's two glyphs.
function leeOutline(letter: string, w: number, h: number): Loops {
  const s = w * 0.36;
  const outline: Point[] = [
    [0, 0],
    [w, 0],
    [w, s],
    [s, s],
  ];
  if (letter === "E") {
    const mid = (h - s) / 2;
    outline.push(
      [s, mid],
      [w * 0.82, mid],
      [w * 0.82, mid + s],
      [s, mid + s],
      [s, h - s],
      [w, h - s],
      [w, h],
    );
  } else outline.push([s, h]);
  outline.push([0, h]);
  return [
    outline.flatMap(([x, y], i) => {
      const [px, py] = outline[(i + outline.length - 1) % outline.length];
      const [nx, ny] = outline[(i + 1) % outline.length];
      const r = Math.min(0.45 * s, 0.49 * Math.hypot(x - px, y - py), 0.49 * Math.hypot(x - nx, y - ny));
      return Array.from({ length: 11 }, (_, j): Point => {
        const a = r * (1 - j / 10) ** 2,
          b = r * (j / 10) ** 2;
        return [
          x + a * Math.sign(px - x) + b * Math.sign(nx - x),
          y + a * Math.sign(py - y) + b * Math.sign(ny - y),
        ];
      });
    }),
  ];
}

function glyph(letter: string, w: number, h: number): Loops {
  if ("LE".includes(letter)) return leeOutline(letter, w, h);
  const s = ("AMW".includes(letter) ? 0.26 : "BRPS".includes(letter) ? 0.3 : 0.34) * w;
  const lines = strokes[letter].map((line) =>
    line.map(([x, y]): Point => [s / 2 + (x / 100) * (w - s), s / 2 + (y / 100) * (h - s)]),
  );
  return expand(lines, s / 2, true);
}

// Slice just above the lowest point to find the actual feet, including
// rounded stems and slanted strokes. Prefer the left foot on a tie.
function fingerWell(outline: Point[], width: number) {
  const bottom = Math.min(...outline.map(([, y]) => y));
  const level = bottom + width * 0.015;
  const crossings: number[] = [];
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    if (y > level !== ny > level) crossings.push(x + ((nx - x) * (level - y)) / (ny - y));
  });
  crossings.sort((a, b) => a - b);
  let best = 0;
  for (let i = 2; i < crossings.length; i += 2) {
    if (crossings[i + 1] - crossings[i] > crossings[best + 1] - crossings[best] + width * 0.01) best = i;
  }
  const x = (crossings[best] + crossings[best + 1]) / 2;
  const thumb: Point = [x, bottom - parts.pieceGap];
  // Limit overhang at outside stems so the scoop stays inside its letter's bay.
  const radius = Math.min((parts.thumb * width) / 2, x + 0.06, width - x + 0.06);
  return { thumb, radius };
}

function cutPocket(insert: Loops, thumb: Point, radius: number) {
  const gap = expand(insert, parts.pieceGap);
  const cutter = new C.Clipper();
  cutter.AddPaths(gap.map(path), C.PolyType.ptSubject, true);
  cutter.AddPath(path(arc(thumb[0], thumb[1], radius, radius, 0, 360)), C.PolyType.ptClip, true);
  const result: C.Paths = [];
  cutter.Execute(C.ClipType.ctUnion, result, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return points(result);
}

export function layout({ name, length }: Pick<Design, "name" | "length">): Letter[] {
  const count = name.length;
  if (!validName(name)) return [];
  const available = length - 2 * endMargin;
  const gap = Math.min(count <= 3 ? 1 : 0.55, (available - 1.35 * count) / Math.max(1, count - 1));
  const w = Math.min(2, (available - gap * (count - 1)) / count);
  const h = (w * 3.25) / 2;
  return Array.from(name, (char, i) => {
    const center = (i - (count - 1) / 2) * (w + gap);
    const insert = glyph(char, w, h);
    const { thumb, radius } = fingerWell(insert[0], w);
    const pocket = cutPocket(insert, thumb, radius);
    const shift = (loops: Loops) =>
      loops.map((loop) => loop.map(([x, y]): Point => [x - w / 2 + center, y - h / 2]));
    return {
      center,
      width: w,
      height: h,
      insert: shift(insert),
      pocket: shift(pocket),
      thumb: [thumb[0] - w / 2 + center, thumb[1] - h / 2],
    };
  });
}
