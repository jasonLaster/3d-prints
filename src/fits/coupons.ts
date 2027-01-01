import type { Manifold, Vec2, Vec3 } from "manifold-3d-v4";
import type * as THREE from "three";
import {
  extrudeInFrame,
  hullInFrame,
  manifoldToGeometry,
  subtractAll,
  unionAll,
  withCsg,
  type CsgScope,
  type Frame,
} from "../models/csg";
import { COUPON_FAMILIES, COUPON_JOINTS, getCouponMark, type CouponJoint } from "./marks";

// The standard fit coupon set. Its dimensions are fixed on purpose: a mark has
// to mean the same thing on every print, so nothing here is a parameter.

const CUT = 1;
const SQRT2 = Math.SQRT2;
const PLAN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
/** (Y, Z) outlines extruded along +X. */
const ALONG_X: Frame = { origin: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] };

export const COUPON_DIMENSIONS = {
  // Same groove section and print orientation as the miter sled bracket, so old
  // and new dovetail results can be compared.
  dovetail: { length: 25, mouth: 5, depth: 3, rootGap: 0.3, bossHeight: 14, bossWidth: 12, lead: 0.5, handle: 17, keyThickness: 5 },
  peg: { diameter: 8, segments: 96 },
  tongue: { thickness: 4, width: 20, sideGap: 1 },
  bolt: { diameter: 5, segments: 96 },
  nut: { acrossFlats: 8, pocketDepth: 4.7, throughHole: 5.8 },
  bar: { thickness: 10, pitch: 16, edge: 3, chamfer: 0.6 },
  mark: { height: 5, width: 2.8, gap: 1.4, stroke: 0.9, depth: 0.6 },
} as const;
const D = COUPON_DIMENSIONS;

function rectangle(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function ring(x: number, y: number, radius: number, segments: number, phase = 0): Vec2[] {
  return Array.from({ length: segments }, (_, index) => {
    const angle = phase + (index / segments) * Math.PI * 2;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius] as Vec2;
  });
}

function hexagon(x: number, y: number, acrossFlats: number) {
  return ring(x, y, acrossFlats / 2 / Math.cos(Math.PI / 6), 6, Math.PI / 6);
}

// Stroke font on a 1 × 1 cell; only the characters the marks need.
const GLYPHS: Record<string, Vec2[][]> = {
  "0": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
  "1": [[[0.15, 0.75], [0.5, 1], [0.5, 0]], [[0.1, 0], [0.9, 0]]],
  "2": [[[0, 1], [1, 1], [1, 0.5], [0, 0.5], [0, 0], [1, 0]]],
  "3": [[[0, 1], [1, 1], [1, 0], [0, 0]], [[0.2, 0.5], [1, 0.5]]],
  "4": [[[0, 1], [0, 0.45], [1, 0.45]], [[1, 1], [1, 0]]],
  "5": [[[1, 1], [0, 1], [0, 0.5], [1, 0.5], [1, 0], [0, 0]]],
  "6": [[[1, 1], [0, 1], [0, 0], [1, 0], [1, 0.5], [0, 0.5]]],
  "7": [[[0, 1], [1, 1], [0.35, 0]]],
  "8": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], [[0, 0.5], [1, 0.5]]],
  "9": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0.5], [1, 0.5]]],
  B: [[[0, 0], [0, 1], [0.7, 1], [1, 0.8], [0.7, 0.5], [0, 0.5]], [[0.7, 0.5], [1, 0.25], [0.7, 0], [0, 0]]],
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  R: [[[0, 0], [0, 1], [0.7, 1], [1, 0.78], [0.7, 0.5], [0, 0.5]], [[0.5, 0.5], [1, 0]]],
  T: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]],
  V: [[[0, 1], [0.5, 0], [1, 1]]],
};

/** Cutters that engrave `text`, centered on (x, y), into a top face at z. */
export function engrave(scope: CsgScope, text: string, x: number, y: number, z: number): Manifold[] {
  const { height, width, gap, stroke, depth } = D.mark;
  const cellWidth = width - stroke;
  const cellHeight = height - stroke;
  const start = x - (text.length * width + (text.length - 1) * gap) / 2 + stroke / 2;
  return [...text].flatMap((character, index) => {
    const glyph = GLYPHS[character];
    if (!glyph) throw new Error(`No glyph for "${character}"`);
    const place = ([u, v]: Vec2): Vec2 => [start + index * (width + gap) + u * cellWidth, y - cellHeight / 2 + v * cellHeight];
    return glyph.flatMap((line) =>
      line.slice(1).map((end, segment) => {
        const a = place(line[segment]);
        const b = place(end);
        return hullInFrame(scope, PLAN, [z - depth, z + CUT].map((w) => ({ outline: [...ring(a[0], a[1], stroke / 2, 12), ...ring(b[0], b[1], stroke / 2, 12)], w })));
      }),
    );
  });
}

/** Straight cut through a bar with a small lead-in on both faces. */
function throughCut(scope: CsgScope, outline: (grow: number) => Vec2[]) {
  const { thickness, chamfer } = D.bar;
  return [
    extrudeInFrame(scope, PLAN, outline(0), -CUT, thickness + CUT),
    hullInFrame(scope, PLAN, [{ outline: outline(chamfer), w: 0 }, { outline: outline(0), w: chamfer }]),
    hullInFrame(scope, PLAN, [{ outline: outline(0), w: thickness - chamfer }, { outline: outline(chamfer), w: thickness }]),
    // Carries the chamfer past each face so no zero-thickness skin is left.
    extrudeInFrame(scope, PLAN, outline(chamfer), -CUT, 0),
    extrudeInFrame(scope, PLAN, outline(chamfer), thickness, thickness + CUT),
  ];
}

/** Shaft standing on a handle, with a tapered tip. */
function plug(scope: CsgScope, handle: Vec2[], outline: (grow: number) => Vec2[]) {
  const base = 4;
  const top = base + D.bar.thickness + 2;
  return unionAll(scope, [
    extrudeInFrame(scope, PLAN, handle, 0, base),
    extrudeInFrame(scope, PLAN, outline(0), base - 0.01, top - 0.8),
    hullInFrame(scope, PLAN, [{ outline: outline(0), w: top - 0.8 }, { outline: outline(-0.8), w: top }]),
  ]);
}

function dovetailBlock(scope: CsgScope) {
  const { length, mouth, depth, bossHeight, bossWidth, lead } = D.dovetail;
  const center = bossHeight / 2;
  const profile = (open: number): Vec2[] => [
    [-CUT, center - (mouth / 2 - CUT + open)],
    [depth, center - (mouth / 2 + depth + open)],
    [depth, center + (mouth / 2 + depth + open)],
    [-CUT, center + (mouth / 2 - CUT + open)],
  ];
  return subtractAll(
    scope,
    unionAll(scope, [
      extrudeInFrame(scope, PLAN, rectangle(0, 0, length, bossWidth), 0, bossHeight),
      extrudeInFrame(scope, PLAN, rectangle(0, 0, length, bossWidth + 10), 0, 8),
    ]),
    [
      extrudeInFrame(scope, ALONG_X, profile(0), -CUT, length + CUT),
      hullInFrame(scope, ALONG_X, [
        { outline: profile(lead), w: -CUT },
        { outline: profile(lead), w: 0 },
        { outline: profile(0), w: lead * 3 },
      ]),
      ...engrave(scope, COUPON_FAMILIES["sliding-dovetail"].letter, length / 2, bossWidth + 5, 8),
    ],
  );
}

/** Key lying on its back: tongue up, marked handle at -X. */
function dovetailKey(scope: CsgScope, clearance: number) {
  const { length, mouth, depth, rootGap, bossHeight, lead, handle, keyThickness: face } = D.dovetail;
  const center = bossHeight / 2;
  const profile = (shrink: number): Vec2[] => {
    const tip = depth - rootGap - shrink;
    const half = (h: number) => mouth / 2 + h - clearance * SQRT2 - shrink;
    return [
      [center - half(-0.5), face - 0.5],
      [center + half(-0.5), face - 0.5],
      [center + half(tip), face + tip],
      [center - half(tip), face + tip],
    ];
  };
  return subtractAll(
    scope,
    unionAll(scope, [
      extrudeInFrame(scope, PLAN, rectangle(-handle, 0, length, bossHeight), 0, face),
      extrudeInFrame(scope, ALONG_X, profile(0), 0, length - lead * 3 + 0.01),
      hullInFrame(scope, ALONG_X, [{ outline: profile(0), w: length - lead * 3 }, { outline: profile(lead), w: length }]),
    ]),
    engrave(scope, getCouponMark("sliding-dovetail", clearance), -handle / 2, center, face),
  );
}

/** X position of each marked hole, slot or pocket on a bar. */
export function getStationX(index: number) {
  return D.bar.edge + D.bar.pitch * (index + 0.5);
}

function markedBar(
  scope: CsgScope,
  joint: CouponJoint,
  openingDepth: number,
  cut: (x: number, y: number, clearance: number) => Manifold[],
) {
  const { clearancesMm } = COUPON_FAMILIES[joint];
  const { thickness, pitch, edge } = D.bar;
  const markRow = D.mark.height + 3;
  const depth = edge + markRow + openingDepth + edge;
  return subtractAll(
    scope,
    extrudeInFrame(scope, PLAN, rectangle(0, 0, pitch * clearancesMm.length + edge * 2, depth), 0, thickness),
    clearancesMm.flatMap((clearance, index) => [
      ...cut(getStationX(index), edge + markRow + openingDepth / 2, clearance),
      ...engrave(scope, getCouponMark(joint, clearance), getStationX(index), edge + D.mark.height / 2, thickness),
    ]),
  );
}

function tongueOutline(x: number, y: number, thickness: number, width: number) {
  return (grow: number) => rectangle(x - thickness / 2 - grow, y - width / 2 - grow, x + thickness / 2 + grow, y + width / 2 + grow);
}

export type CouponPiece = { name: string; solid: Manifold };

/** Pieces for one joint, each in its print orientation on Z = 0. */
export function buildCouponPieces(scope: CsgScope, joint: CouponJoint): CouponPiece[] {
  const { clearancesMm } = COUPON_FAMILIES[joint];
  switch (joint) {
    case "sliding-dovetail":
      return [
        { name: "block", solid: dovetailBlock(scope) },
        ...clearancesMm.map((clearance) => ({ name: getCouponMark(joint, clearance), solid: dovetailKey(scope, clearance) })),
      ];
    case "round-peg":
      return [
        {
          name: "bar",
          solid: markedBar(scope, joint, 11, (x, y, clearance) =>
            throughCut(scope, (grow) => ring(x, y, (D.peg.diameter + clearance) / 2 + grow, D.peg.segments)),
          ),
        },
        { name: "peg", solid: plug(scope, rectangle(-9, -9, 9, 9), (grow) => ring(0, 0, D.peg.diameter / 2 + grow, D.peg.segments)) },
      ];
    case "flat-tongue":
      return [
        {
          name: "bar",
          solid: markedBar(scope, joint, D.tongue.width + D.tongue.sideGap + 2, (x, y, clearance) =>
            throughCut(scope, tongueOutline(x, y, D.tongue.thickness + clearance, D.tongue.width + D.tongue.sideGap)),
          ),
        },
        { name: "tongue", solid: plug(scope, rectangle(-6, -13, 6, 13), tongueOutline(0, 0, D.tongue.thickness, D.tongue.width)) },
      ];
    case "shaft-hole":
      return [
        {
          name: "bar",
          solid: markedBar(scope, joint, 9, (x, y, clearance) =>
            throughCut(scope, (grow) => ring(x, y, (D.bolt.diameter + clearance) / 2 + grow, D.bolt.segments)),
          ),
        },
      ];
    case "nut-pocket":
      return [
        {
          name: "bar",
          solid: markedBar(scope, joint, 12, (x, y, clearance) => [
            extrudeInFrame(scope, PLAN, hexagon(x, y, D.nut.acrossFlats + clearance), D.bar.thickness - D.nut.pocketDepth, D.bar.thickness + CUT),
            extrudeInFrame(scope, PLAN, ring(x, y, D.nut.throughHole / 2, 48), -CUT, D.bar.thickness),
          ]),
        },
      ];
  }
}

const PLATE_GAP = 6;
const PLATE_WIDTH = 110;

/** Lay pieces out left to right in rows so nothing touches. */
function arrange(scope: CsgScope, pieces: CouponPiece[], offsetY = 0) {
  let x = 0;
  let y = offsetY;
  let rowDepth = 0;
  const placed = pieces.map(({ solid }) => {
    const { min, max } = solid.boundingBox();
    const width = max[0] - min[0];
    if (x > 0 && x + width > PLATE_WIDTH) {
      x = 0;
      y += rowDepth + PLATE_GAP;
      rowDepth = 0;
    }
    const move: Vec3 = [x - min[0], y - min[1], 0];
    x += width + PLATE_GAP;
    rowDepth = Math.max(rowDepth, max[1] - min[1]);
    return scope.track(solid.translate(move));
  });
  return { placed, nextY: y + rowDepth + PLATE_GAP };
}

/** One joint's coupons laid out for printing. */
export function createCouponGeometry(joint: CouponJoint): THREE.BufferGeometry {
  return withCsg((_, scope) => manifoldToGeometry(unionAll(scope, arrange(scope, buildCouponPieces(scope, joint)).placed)));
}

/** Every joint's coupons on one plate. */
export function createCouponSetGeometry(): THREE.BufferGeometry {
  return withCsg((_, scope) => {
    let y = 0;
    const solids: Manifold[] = [];
    for (const joint of COUPON_JOINTS) {
      const { placed, nextY } = arrange(scope, buildCouponPieces(scope, joint), y);
      solids.push(...placed);
      y = nextY;
    }
    return manifoldToGeometry(unionAll(scope, solids));
  });
}
