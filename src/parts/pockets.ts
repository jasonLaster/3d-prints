import type { Manifold, Vec2 } from "manifold-3d-v4";
import { extrudeInFrame, hullInFrame, type CsgScope, type Frame } from "../models/csg";
import { STARTING_GAP, type Hardware } from "./hardware";

// Cutters for bought parts. Subtract them from a body with `subtractAll`.
//
// Each cutter sits in a frame whose origin is the center of the opening and
// whose w axis points out of the surface, so the pocket runs toward -w.
// For a horizontal hole, point v up and pass `teardrop: true`: round parts get
// a 45° roof that prints without supports. Hex pockets already have a corner at +v.

const CUT = 1;
const SEGMENTS = 64;
/** Extra depth so a magnet ends up level with the surface, not proud of it. */
const MAGNET_RECESS = 0.2;
/** Room below an insert for the plastic it pushes down. */
const INSERT_EXTRA_DEPTH = 1;
const INSERT_LEAD = 0.5;
/** Added to a socket head so it drops in even when the shaft hole is tight. */
const HEAD_ROOM = 0.5;

export type PocketOptions = {
  /** Added to the diameter or width across flats. Defaults to STARTING_GAP. */
  gap?: number;
  /** How far the through hole runs below the surface. */
  through: number;
  teardrop?: boolean;
};

export function circle(diameter: number, teardrop = false): Vec2[] {
  const r = diameter / 2;
  const points = Array.from({ length: SEGMENTS }, (_, i): Vec2 => {
    const angle = (i / SEGMENTS) * Math.PI * 2;
    return [r * Math.cos(angle), r * Math.sin(angle)];
  });
  if (!teardrop) return points;
  // The roof leaves the circle at 45° and 135° and meets above the center.
  const low = points.filter(([, y]) => y < r * Math.SQRT1_2 - 1e-9);
  const side = r * Math.SQRT1_2;
  const right = low.filter(([x, y]) => x > 0 && y >= 0);
  const rest = low.filter((point) => !right.includes(point));
  return [...right, [side, side], [0, r * Math.SQRT2], [-side, side], ...rest];
}

export function hexagon(acrossFlats: number): Vec2[] {
  const r = acrossFlats / 2 / Math.cos(Math.PI / 6);
  return Array.from({ length: 6 }, (_, i): Vec2 => {
    const angle = Math.PI / 6 + (i * Math.PI) / 3;
    return [r * Math.cos(angle), r * Math.sin(angle)];
  });
}

/** Depth of the shaped pocket below the surface, without the through hole. */
export function getPocketDepth(item: Hardware) {
  switch (item.kind) {
    case "magnet":
      return item.height + MAGNET_RECESS;
    case "insert":
      return item.length + INSERT_EXTRA_DEPTH;
    case "bearing":
      return item.width;
    default:
      return item.height;
  }
}

/** Widest opening at the surface. */
export function getPocketWidth(item: Hardware, gap = STARTING_GAP[item.kind]) {
  switch (item.kind) {
    case "magnet":
      return item.diameter + gap;
    case "insert":
      return item.hole + gap + 2 * INSERT_LEAD;
    case "bearing":
      return item.outer + gap;
    case "socket-screw":
      return item.head + HEAD_ROOM + gap;
    case "flat-screw":
      return item.head + gap;
    default:
      return (item.acrossFlats + gap) / Math.cos(Math.PI / 6);
  }
}

/** Diameter of the hole behind the pocket, or 0 for a blind pocket. */
export function getThroughHole(item: Hardware, gap = STARTING_GAP[item.kind]) {
  switch (item.kind) {
    case "insert":
      return 0;
    case "magnet":
      // For pushing a stuck magnet back out.
      return Math.max(1.5, item.diameter / 3);
    case "bearing":
      // Leaves a shoulder under the outer ring that stays clear of the inner one.
      return (item.outer + item.bore) / 2;
    case "nut":
    case "bolt-head":
      return item.shaft;
    default:
      return item.shaft + gap;
  }
}

export function hardwarePocket(
  scope: CsgScope,
  frame: Frame,
  item: Hardware,
  { gap = STARTING_GAP[item.kind], through, teardrop = false }: PocketOptions,
): Manifold[] {
  const depth = getPocketDepth(item);
  const prism = (outline: Vec2[], bottom: number) =>
    extrudeInFrame(scope, frame, outline, -bottom, CUT);
  const cutters: Manifold[] = [];
  const hole = getThroughHole(item, gap);
  if (hole > 0) cutters.push(prism(circle(hole, teardrop), through));

  switch (item.kind) {
    case "magnet":
      cutters.push(prism(circle(item.diameter + gap, teardrop), depth));
      break;
    case "bearing":
      cutters.push(prism(circle(item.outer + gap, teardrop), depth));
      break;
    case "insert": {
      const mouth = circle(item.hole + gap + 2 * INSERT_LEAD, teardrop);
      const bore = circle(item.hole + gap, teardrop);
      cutters.push(
        prism(bore, depth),
        prism(mouth, 0),
        hullInFrame(scope, frame, [{ outline: mouth, w: 0 }, { outline: bore, w: -INSERT_LEAD }]),
      );
      break;
    }
    case "socket-screw":
      cutters.push(prism(circle(item.head + HEAD_ROOM + gap, teardrop), depth));
      break;
    case "flat-screw": {
      // 90° head: the cone narrows by 1 mm in radius for each mm of depth.
      const mouth = circle(item.head + gap, teardrop);
      const neck = item.shaft + gap;
      cutters.push(
        prism(mouth, 0),
        hullInFrame(scope, frame, [
          { outline: mouth, w: 0 },
          { outline: circle(neck, teardrop), w: -(item.head - item.shaft) / 2 },
        ]),
      );
      break;
    }
    default:
      cutters.push(prism(hexagon(item.acrossFlats + gap), depth));
  }
  return cutters;
}
