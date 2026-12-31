/** Distances between snapped features, and how they are written out. */
import * as THREE from "three";
import type { LengthUnit } from "../models/types";
import { formatLength, toUnit, UNIT_OPTIONS } from "../units";

export type SnapMode = "auto" | "corner" | "edge" | "face";

/** Something the measure tool can snap to, in assembled model millimeters. */
export type MeasureTarget =
  | { type: "corner"; at: THREE.Vector3 }
  | { type: "point"; at: THREE.Vector3 }
  | { type: "line"; at: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3 }
  | {
      type: "circle";
      at: THREE.Vector3;
      center: THREE.Vector3;
      normal: THREE.Vector3;
      radius: number;
      loop: THREE.Vector3[];
    }
  | {
      type: "face";
      at: THREE.Vector3;
      normal: THREE.Vector3;
      /** Triangle corners of the flat face, for highlighting. */
      triangles: THREE.Vector3[];
    };

export type Measurement = {
  distance: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** What the number means, in words. */
  basis: string;
  /** Degrees, when the two features are not parallel. */
  angle?: number;
};

const PARALLEL_COS = Math.cos(THREE.MathUtils.degToRad(0.05));
const PERPENDICULAR_SIN = Math.sin(THREE.MathUtils.degToRad(0.05));

const lineDirection = (line: { a: THREE.Vector3; b: THREE.Vector3 }) =>
  line.b.clone().sub(line.a).normalize();

function footOnLine(point: THREE.Vector3, line: { a: THREE.Vector3; b: THREE.Vector3 }) {
  const direction = lineDirection(line);
  return line.a.clone().addScaledVector(direction, point.clone().sub(line.a).dot(direction));
}

function footOnPlane(point: THREE.Vector3, plane: { at: THREE.Vector3; normal: THREE.Vector3 }) {
  return point.clone().addScaledVector(plane.normal, -point.clone().sub(plane.at).dot(plane.normal));
}

/** Closest points of two segments (Ericson, Real-Time Collision Detection). */
function closestOnSegments(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3) {
  const d1 = q1.clone().sub(p1);
  const d2 = q2.clone().sub(p2);
  const r = p1.clone().sub(p2);
  const a = d1.lengthSq();
  const e = d2.lengthSq();
  const f = d2.dot(r);
  const b = d1.dot(d2);
  const c = d1.dot(r);
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  let s = clamp((b * f - c * e) / (a * e - b * b));
  let t = (b * s + f) / e;
  if (t < 0 || t > 1) {
    t = clamp(t);
    s = clamp((b * t - c) / a);
  }
  return [p1.clone().addScaledVector(d1, s), p2.clone().addScaledVector(d2, t)] as const;
}

const pointOf = (target: MeasureTarget) => (target.type === "circle" ? target.center : target.at);

const pointName = (target: MeasureTarget) =>
  target.type === "circle" ? "hole center" : target.type === "corner" ? "corner" : "point";

export function measureBetween(first: MeasureTarget, second: MeasureTarget): Measurement {
  const result = (from: THREE.Vector3, to: THREE.Vector3, basis: string, angle?: number): Measurement => ({
    from: from.clone(),
    to: to.clone(),
    distance: from.distanceTo(to),
    basis,
    angle,
  });
  const degrees = (cos: number) => THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.abs(cos))));

  if (first.type === "face" && second.type === "face") {
    const cos = first.normal.dot(second.normal);
    return Math.abs(cos) > PARALLEL_COS
      ? result(first.at, footOnPlane(first.at, second), "Square between parallel faces")
      : result(first.at, second.at, "Between the picked points; the faces are not parallel", degrees(cos));
  }
  if (first.type === "line" && second.type === "line") {
    const cos = lineDirection(first).dot(lineDirection(second));
    if (Math.abs(cos) > PARALLEL_COS) {
      return result(first.at, footOnLine(first.at, second), "Square between parallel edges");
    }
    const [from, to] = closestOnSegments(first.a, first.b, second.a, second.b);
    return result(from, to, "Shortest gap between edges", degrees(cos));
  }
  if (first.type === "line" && second.type === "face") {
    const sin = lineDirection(first).dot(second.normal);
    return Math.abs(sin) < PERPENDICULAR_SIN
      ? result(first.at, footOnPlane(first.at, second), "Edge square to face")
      : result(first.at, second.at, "Between the picked points; the edge meets the face at an angle", 90 - degrees(sin));
  }
  if (first.type === "face" && second.type === "line") {
    const flipped = measureBetween(second, first);
    return { ...flipped, from: flipped.to, to: flipped.from };
  }
  if (second.type === "face") {
    return result(pointOf(first), footOnPlane(pointOf(first), second), `${capitalize(pointName(first))} square to face`);
  }
  if (second.type === "line") {
    return result(pointOf(first), footOnLine(pointOf(first), second), `${capitalize(pointName(first))} square to edge`);
  }
  if (first.type === "face" || first.type === "line") {
    const flipped = measureBetween(second, first);
    return { ...flipped, from: flipped.to, to: flipped.from };
  }
  const names = [pointName(first), pointName(second)];
  return result(
    pointOf(first),
    pointOf(second),
    names[0] === names[1] ? `Between ${names[0]}s` : `${capitalize(names[0])} to ${names[1]}`,
  );
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Measurements use more digits than the parameter labels, which round inches
 * to a coarse fraction. A measured number has to be the real one.
 */
export function formatMeasured(valueMm: number, unit: LengthUnit) {
  const digits = unit === "mm" ? 2 : 3;
  return `${toUnit(valueMm, unit).toFixed(digits)} ${UNIT_OPTIONS[unit].label}`;
}

/** The same length in the other system people here work in. */
export function formatMeasuredAlternate(valueMm: number, unit: LengthUnit) {
  if (unit !== "in") return `${toUnit(valueMm, "in").toFixed(3)} in`;
  const sixtyFourths = Math.round(toUnit(valueMm, "in") * 64);
  const exact = Math.abs(sixtyFourths / 64 - toUnit(valueMm, "in")) < 5e-4;
  const fraction = formatLength((sixtyFourths * 25.4) / 64, "in");
  return `${valueMm.toFixed(2)} mm · ${exact ? "" : "≈ "}${fraction}`;
}

export function describeTarget(target: MeasureTarget, unit: LengthUnit) {
  switch (target.type) {
    case "corner":
      return "Corner";
    case "point":
      return "Point on surface";
    case "line":
      return `Edge · ${formatMeasured(target.a.distanceTo(target.b), unit)} long`;
    case "circle":
      return `Circle · Ø ${formatMeasured(target.radius * 2, unit)}`;
    case "face":
      return "Flat face";
  }
}
