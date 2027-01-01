import type { Manifold, Vec2 } from "manifold-3d-v4";
import { extrudeInFrame, type CsgScope, type Frame } from "../models/csg";
import { STARTING_GAP, type Hardware } from "./hardware";

// Printed features that jigs keep needing: slots for bolts, T-slots, side
// entries for nuts, and gussets. Frames follow pockets.ts: the origin is on the
// surface and w points out of it. Cutters go to `subtractAll`.

const CUT = 1;
const OVERLAP = 0.01;
const SEGMENTS = 32;
/** Extra height in a T-slot so a bolt head slides instead of jamming. */
const HEAD_ROOM = 0.4;

export type HexHardware = Extract<Hardware, { acrossFlats: number }>;

function rectangle(a0: number, b0: number, a1: number, b1: number): Vec2[] {
  return [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
}

/** A slot outline with round ends, centered on the origin and long in u. */
export function capsule(length: number, width: number, arcSegments = SEGMENTS): Vec2[] {
  const radius = width / 2;
  const straight = Math.max(0, length - width) / 2;
  return [1, -1].flatMap((side) =>
    Array.from({ length: arcSegments + 1 }, (_, i): Vec2 => {
      const angle = (-side * Math.PI) / 2 + (i / arcSegments) * Math.PI;
      return [side * straight + Math.cos(angle) * radius, Math.sin(angle) * radius];
    }),
  );
}

/** An adjustment slot: a bolt can move `travel` along u. */
export function boltSlot(
  scope: CsgScope,
  frame: Frame,
  { width, travel, through, arcSegments }: { width: number; travel: number; through: number; arcSegments?: number },
): Manifold {
  return extrudeInFrame(scope, frame, capsule(travel + width, width, arcSegments), -through, CUT);
}

export type TSlotSize = {
  /** Opening at the surface, for the bolt's shaft. */
  neck: number;
  /** Plastic above the head, which takes the clamping force. */
  lip: number;
  /** Width and height of the channel for the head. */
  width: number;
  height: number;
};

/** A T-slot that a hex bolt head or nut slides along without turning. */
export function getTSlotSize(item: HexHardware, { lip, gap = STARTING_GAP[item.kind] }: { lip: number; gap?: number }): TSlotSize {
  return { neck: item.shaft, lip, width: item.acrossFlats + gap, height: item.height + HEAD_ROOM };
}

/**
 * The slot enters at the origin and runs along u. Stand it on end to print it,
 * because lying down the lips start in mid-air.
 */
export function tSlot(
  scope: CsgScope,
  { origin, u, v, w }: Frame,
  size: TSlotSize,
  { length, end }: { length: number; end: "open" | "stopped" },
): Manifold[] {
  const alongSlot: Frame = { origin, u: v, v: w, w: u };
  const stop = end === "open" ? length + CUT : length;
  return [
    extrudeInFrame(scope, alongSlot, rectangle(-size.neck / 2, -size.lip - OVERLAP, size.neck / 2, CUT), -CUT, stop),
    extrudeInFrame(scope, alongSlot, rectangle(-size.width / 2, -size.lip - size.height, size.width / 2, -size.lip), -CUT, stop),
  ];
}

export type NutSlotSize = {
  width: number;
  thickness: number;
  /** From the bolt's axis to the bottom of the slot. */
  belowAxis: number;
};

/** A slot for dropping a nut in from the side, with a corner of the nut down. */
export function getNutSlotSize(nut: HexHardware, gap = STARTING_GAP[nut.kind]): NutSlotSize {
  const width = nut.acrossFlats + gap;
  return { width, thickness: nut.height + gap, belowAxis: width / 2 / Math.cos(Math.PI / 6) };
}

/**
 * Uses the frame of the bolt's hole. The nut drops in along -v, and ends up
 * `setback` below the surface. Cut the hole separately.
 */
export function nutSlot(
  scope: CsgScope,
  frame: Frame,
  size: NutSlotSize,
  { setback, opening }: { setback: number; /** From the axis to the face the nut enters through. */ opening: number },
): Manifold {
  return extrudeInFrame(
    scope,
    frame,
    rectangle(-size.width / 2, -size.belowAxis, size.width / 2, opening + CUT),
    -setback - size.thickness,
    -setback,
  );
}

/**
 * A triangular rib that stiffens an inside corner. The origin is in the corner,
 * u runs out along the floor, v up the wall, and the rib is centered on w.
 */
export function gusset(
  scope: CsgScope,
  frame: Frame,
  { run, rise, thickness, toe = 0, topFlat = 0, fillet = 0 }: {
    run: number;
    rise: number;
    thickness: number;
    /** Height of the blunt end on the floor. */
    toe?: number;
    /** Width of the flat end on the wall. */
    topFlat?: number;
    /** Size of the sloped strip where each side meets the floor. */
    fillet?: number;
  },
): Manifold[] {
  const half = thickness / 2;
  const { origin, u, v, w } = frame;
  const acrossRib: Frame = { origin, u: w, v, w: [-u[0], -u[1], -u[2]] };
  return [
    extrudeInFrame(
      scope,
      frame,
      [[-OVERLAP, -OVERLAP], [run, -OVERLAP], [run, toe], [topFlat, rise], [-OVERLAP, rise]],
      -half,
      half,
    ),
    ...(fillet > 0 ? [1, -1] : []).map((side) =>
      extrudeInFrame(
        scope,
        acrossRib,
        [
          [side * (half - OVERLAP), -OVERLAP],
          [side * (half + fillet), -OVERLAP],
          [side * (half - OVERLAP), fillet],
        ],
        -(run - 0.5),
        OVERLAP,
      ),
    ),
  ];
}
