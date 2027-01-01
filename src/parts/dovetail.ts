import type { Manifold, Vec2 } from "manifold-3d-v4";
import { extrudeInFrame, hullInFrame, unionAll, type CsgScope, type Frame } from "../models/csg";

// A printed sliding dovetail: a groove cutter and the tongue that slides into it.
//
// Both use the same frame, so passing it twice gives the assembled joint. The
// origin is the middle of the groove's mouth at its open end, u runs along the
// slide into the joint, v runs across the mouth, and w points out of the grooved
// surface. The tongue grows from a part whose face lies on that surface.
//
// The clearance belongs to the fit, so it comes from the fit library
// (src/fits/library.ts, "sliding-dovetail") and has no default here.

export type DovetailSize = {
  /** Width of the groove at the surface. */
  mouth: number;
  /** Depth of the groove. */
  depth: number;
  /** How far each flank leans away from straight in: 0 is a plain slot. */
  flankDegrees: number;
  /** Space between the tip of the tongue and the bottom of the groove. */
  rootGap: number;
  /** How much the groove's entry is widened, and the tongue's tip narrowed, over 3 × this length. */
  leadIn: number;
};

const CUT = 1;
/** How far the tongue reaches into the part it grows from. */
const EMBED = 0.5;
const OVERLAP = 0.01;

/** Sideways run of a flank per mm of depth, exactly 1 at 45°. */
const getSlope = ({ flankDegrees }: Pick<DovetailSize, "flankDegrees">) =>
  Number(Math.tan((flankDegrees * Math.PI) / 180).toFixed(12));

/** Width of the groove at its bottom. */
export const getDovetailRoot = (size: Pick<DovetailSize, "mouth" | "depth" | "flankDegrees">) => size.mouth + 2 * size.depth * getSlope(size);

/** Sideways play on each side for a clearance measured square to the flank. */
export const getDovetailSidePlay = (size: DovetailSize, clearance: number) =>
  clearance * Math.hypot(1, getSlope(size));

/** Turns a frame so an outline drawn as (depth, across) is extruded along the slide. */
function alongSlide({ origin, u, v, w }: Frame): Frame {
  return { origin, u: [-w[0], -w[1], -w[2]], v, w: u };
}

function trapezoid(from: number, to: number, halfWidth: (depth: number) => number): Vec2[] {
  if (halfWidth(from) <= 0) throw new Error("The dovetail is too narrow for its flank angle");
  return [
    [from, -halfWidth(from)],
    [to, -halfWidth(to)],
    [to, halfWidth(to)],
    [from, halfWidth(from)],
  ];
}

/** Cutters for a groove that enters at the origin. A stopped groove ends at `length`. */
export function dovetailGroove(
  scope: CsgScope,
  frame: Frame,
  size: DovetailSize,
  { length, end }: { length: number; end: "open" | "stopped" },
): Manifold[] {
  const slide = alongSlide(frame);
  const profile = (open: number) =>
    trapezoid(-CUT, size.depth, (depth) => size.mouth / 2 + depth * getSlope(size) + open);
  return [
    extrudeInFrame(scope, slide, profile(0), -CUT, end === "open" ? length + CUT : length),
    hullInFrame(scope, slide, [
      { outline: profile(size.leadIn), w: -CUT },
      { outline: profile(size.leadIn), w: 0 },
      { outline: profile(0), w: size.leadIn * 3 },
    ]),
  ];
}

/** The tongue, from the origin to `length`, with its narrowed tip at the far end. */
export function dovetailTongue(
  scope: CsgScope,
  frame: Frame,
  size: DovetailSize,
  { length, clearance }: { length: number; clearance: number },
): Manifold {
  const slide = alongSlide(frame);
  const play = getDovetailSidePlay(size, clearance);
  const profile = (shrink: number) =>
    trapezoid(
      -EMBED,
      size.depth - size.rootGap - shrink,
      (depth) => size.mouth / 2 + depth * getSlope(size) - play - shrink,
    );
  const taper = length - size.leadIn * 3;
  return unionAll(scope, [
    extrudeInFrame(scope, slide, profile(0), 0, taper + OVERLAP),
    hullInFrame(scope, slide, [
      { outline: profile(0), w: taper },
      { outline: profile(size.leadIn), w: length },
    ]),
  ]);
}
