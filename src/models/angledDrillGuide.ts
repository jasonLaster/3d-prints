import * as THREE from "three";
import { formatLength } from "../units";
import { getParam, getParameter } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  LengthUnit,
  ModelConfig,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

export type AngledDrillGuideModelDefinition = ModelConfig & {
  viewer: "angled-drill-guide-v1";
  geometry: {
    radialSegments: number;
    minimumWallThickness: number;
    minimumClampLand: number;
  };
};

// A flat slab with one bore tilted from the seating face. The top is parallel
// to the bottom so clamps bear squarely, and clamp lands extend on both sides
// of the bore (along ±Y, out of the drill's approach plane). Where the bit
// enters, a round spot-face is recessed square to the bore axis, so the area
// around the bit sits at the drill angle and a stop collar or drill nose can
// seat flush against it.
//
// Coordinates (mm): X = drilling plane (drill approaches from -X, above),
// Y = across the bore, Z = up. Seating face on Z = 0.

const NOTCH_DEPTH = 1.5;
const NOTCH_HALF_WIDTH = 1.2;
const SIGHT_GROOVE_DEPTH = 2;
const SIGHT_GROOVE_HALF_WIDTH = 1.5;
/** Height of the uphill rim of the spot-face pocket below the flat top. */
export const ENTRY_LIP = 1;

export type AngledDrillGuideSpec = {
  bitDiameter: number;
  boreDiameter: number;
  angleDegrees: number;
  height: number;
  boreWall: number;
  clampLand: number;
  entryBand: number;
  entryRadius: number;
  entryLip: number;
  /** Bore axis point at the center of the spot-face. */
  entryCenterX: number;
  entryCenterZ: number;
  /** Lowest point of the spot-face rim (material left under it). */
  entryFloor: number;
  /** Spot-face drop from its uphill rim to its downhill rim. */
  entryDrop: number;
  guidedLength: number;
  /** X run of the bore axis from Z = 0 to Z = height. */
  axisRun: number;
  ellipseHalfX: number;
  length: number;
  boreBlockWidth: number;
  width: number;
  exitX: number;
  /** Where the bore axis would cross the top plane. */
  entryX: number;
  /** X of the spot-face pocket opening in the top. */
  pocketTopX: number;
  pocketHalfX: number;
  minimumWallX: number;
};

export function getAngledDrillGuideSpec(
  params: ModelParams,
  _model: AngledDrillGuideModelDefinition,
): AngledDrillGuideSpec {
  const bitDiameter = getParam(params, "bitDiameter");
  const boreDiameter = bitDiameter + getParam(params, "boreClearance");
  const angleDegrees = getParam(params, "drillAngle");
  const angle = (angleDegrees * Math.PI) / 180;
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const height = getParam(params, "guideHeight");
  const boreWall = getParam(params, "boreWall");
  const clampLand = getParam(params, "clampLand");
  const entryBand = getParam(params, "entryBand");
  const r = boreDiameter / 2;
  const entryRadius = r + entryBand;
  const axisRun = height * (c / s);
  const ellipseHalfX = r / s;
  // Local frame: bore exit centered at x = 0. The axis rises along (-c, 0, s).
  const entryCenterZ = height - ENTRY_LIP - entryRadius * c;
  const localEntryX = -entryCenterZ * (c / s);
  const localPocketTopX = -axisRun;
  const pocketHalfX = entryRadius / s;
  const xMin = localPocketTopX - pocketHalfX - boreWall;
  const xMax = ellipseHalfX + boreWall;
  const shift = -(xMin + xMax) / 2;
  const boreBlockWidth = 2 * (entryRadius + boreWall);
  return {
    bitDiameter,
    boreDiameter,
    angleDegrees,
    height,
    boreWall,
    clampLand,
    entryBand,
    entryRadius,
    entryLip: ENTRY_LIP,
    entryCenterX: localEntryX + shift,
    entryCenterZ,
    entryFloor: height - ENTRY_LIP - 2 * entryRadius * c,
    entryDrop: 2 * entryRadius * c,
    guidedLength: entryCenterZ / s,
    axisRun,
    ellipseHalfX,
    length: xMax - xMin,
    boreBlockWidth,
    width: boreBlockWidth + 2 * clampLand,
    exitX: shift,
    entryX: localPocketTopX + shift,
    pocketTopX: localPocketTopX + shift,
    pocketHalfX,
    minimumWallX: boreWall,
  };
}

/** Smallest guide height that leaves a minimum floor under the spot-face. */
export function getAngledDrillGuideMinimumHeight(
  params: ModelParams,
  model: AngledDrillGuideModelDefinition,
) {
  const angle = (getParam(params, "drillAngle") * Math.PI) / 180;
  const r = (getParam(params, "bitDiameter") + getParam(params, "boreClearance")) / 2;
  const entryRadius = r + getParam(params, "entryBand");
  return ENTRY_LIP + 2 * entryRadius * Math.cos(angle) + model.geometry.minimumWallThickness;
}

function ellipse(cx: number, halfX: number, halfY: number, segments: number) {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return new THREE.Vector2(cx + Math.cos(a) * halfX, Math.sin(a) * halfY);
  });
}

// Counter-clockwise perimeter at height z. Both ±Y end faces carry an angled
// V sight groove that runs parallel to the bore axis: it meets the seating
// face at the exit X, so the drill can be sighted against it from either
// side. Both ±X faces carry a vertical V notch at Y = 0.
function outline(spec: AngledDrillGuideSpec, z: number) {
  const hx = spec.length / 2;
  const hy = spec.width / 2;
  const w = NOTCH_HALF_WIDTH;
  const d = NOTCH_DEPTH;
  const gw = SIGHT_GROOVE_HALF_WIDTH;
  const gd = SIGHT_GROOVE_DEPTH;
  const gx = spec.exitX - (z / spec.height) * spec.axisRun;
  return [
    [-hx, -hy],
    [gx - gw, -hy], [gx, -hy + gd], [gx + gw, -hy],
    [hx, -hy],
    [hx, -w], [hx - d, 0], [hx, w],
    [hx, hy],
    [gx + gw, hy], [gx, hy - gd], [gx - gw, hy],
    [-hx, hy],
    [-hx, w], [-hx + d, 0], [-hx, -w],
  ].map(([x, y]) => new THREE.Vector2(x, y));
}

export function createAngledDrillGuideGeometry(
  params: ModelParams,
  model: AngledDrillGuideModelDefinition,
) {
  const spec = getAngledDrillGuideSpec(params, model);
  const segments = model.geometry.radialSegments;
  const angle = (spec.angleDegrees * Math.PI) / 180;
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const r = spec.boreDiameter / 2;
  const R = spec.entryRadius;
  const H = spec.height;
  // Axis direction pointing up toward the drill, and the in-plane "uphill"
  // direction of the spot-face (both in XZ).
  const axisUp = new THREE.Vector3(-c, 0, s);
  const uphill = new THREE.Vector3(s, 0, c);
  const across = new THREE.Vector3(0, 1, 0);
  const center = new THREE.Vector3(spec.entryCenterX, 0, spec.entryCenterZ);
  const circle = (radius: number) =>
    Array.from({ length: segments }, (_, i) => {
      const a = (i / segments) * Math.PI * 2;
      return center
        .clone()
        .addScaledVector(uphill, Math.cos(a) * radius)
        .addScaledVector(across, Math.sin(a) * radius);
    });
  // Slide a point along the axis direction until it reaches height z.
  const toZ = (p: THREE.Vector3, z: number) => {
    const q = p.clone().addScaledVector(axisUp, (z - p.z) / s);
    q.z = z;
    return q;
  };

  const facetOuter = circle(R);
  const facetInner = circle(r);
  const pocketTop = facetOuter.map((p) => toZ(p, H));
  const boreBottom = facetInner.map((p) => toZ(p, 0));
  const flat = (p: THREE.Vector3) => new THREE.Vector2(p.x, p.y);
  const ccw = (points: THREE.Vector2[]) =>
    THREE.ShapeUtils.isClockWise(points) ? [...points].reverse() : points;

  const positions: number[] = [];
  const push = (a: THREE.Vector3, b: THREE.Vector3, c3: THREE.Vector3) =>
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c3.x, c3.y, c3.z);
  // Push a triangle wound so its normal points along `out`.
  const pushFacing = (a: THREE.Vector3, b: THREE.Vector3, c3: THREE.Vector3, out: THREE.Vector3) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c3, a));
    if (n.dot(out) >= 0) push(a, b, c3);
    else push(a, c3, b);
  };
  const v = (p: THREE.Vector2, z: number) => new THREE.Vector3(p.x, p.y, z);

  const face = (outer: THREE.Vector2[], hole: THREE.Vector2[], z: number, up: boolean) => {
    const holeCw = [...ccw(hole)].reverse();
    const points = [...outer, ...holeCw];
    const out = new THREE.Vector3(0, 0, up ? 1 : -1);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outer, [holeCw])) {
      pushFacing(v(points[i], z), v(points[j], z), v(points[k], z), out);
    }
  };
  const outerBottom = outline(spec, 0);
  const outerTop = outline(spec, H);
  face(outerTop, pocketTop.map(flat), H, true);
  face(outerBottom, boreBottom.map(flat), 0, false);

  // Side walls join matching outline vertices; the sight-groove faces become
  // planar parallelograms tilted at the drill angle.
  for (let i = 0; i < outerBottom.length; i += 1) {
    const j = (i + 1) % outerBottom.length;
    const a0 = v(outerBottom[i], 0), b0 = v(outerBottom[j], 0);
    const a1 = v(outerTop[i], H), b1 = v(outerTop[j], H);
    push(a0, b0, b1);
    push(a0, b1, a1);
  }

  // Ruled walls between two matching loops, facing the bore axis.
  const towardAxis = (p: THREE.Vector3) => {
    const rel = new THREE.Vector3().subVectors(p, center);
    const along = axisUp.clone().multiplyScalar(rel.dot(axisUp));
    return along.sub(rel);
  };
  const ruled = (lower: THREE.Vector3[], upper: THREE.Vector3[]) => {
    for (let i = 0; i < segments; i += 1) {
      const j = (i + 1) % segments;
      const out = towardAxis(new THREE.Vector3().add(lower[i]).add(upper[j]).multiplyScalar(0.5));
      pushFacing(lower[i], lower[j], upper[j], out);
      pushFacing(lower[i], upper[j], upper[i], out);
    }
  };
  ruled(boreBottom, facetInner);
  ruled(facetOuter, pocketTop);
  // Spot-face: flat annulus square to the bore, facing up toward the drill.
  for (let i = 0; i < segments; i += 1) {
    const j = (i + 1) % segments;
    pushFacing(facetInner[i], facetInner[j], facetOuter[j], axisUp);
    pushFacing(facetInner[i], facetOuter[j], facetOuter[i], axisUp);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function getAngledDrillGuideDimensions(
  params: ModelParams,
  model: AngledDrillGuideModelDefinition,
): ModelDimensions {
  const spec = getAngledDrillGuideSpec(params, model);
  return { length: spec.length, width: spec.width, height: spec.height };
}

export function updateAngledDrillGuideGuide(
  mesh: THREE.Mesh,
  params: ModelParams,
  model: AngledDrillGuideModelDefinition,
) {
  const d = getAngledDrillGuideDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(d.length, d.width, d.height);
  mesh.position.z = d.height / 2;
}

export function getAngledDrillGuideParameterLimits(
  model: AngledDrillGuideModelDefinition,
  params: ModelParams,
  key: string,
): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  if (key === "guideHeight") {
    const minimum = Math.ceil(getAngledDrillGuideMinimumHeight(params, model) / limits.step) * limits.step;
    limits.min = Math.max(limits.min, minimum);
    limits.max = Math.max(limits.min, limits.max);
  }
  return limits;
}

export function getAngledDrillGuideStatusItems(
  params: ModelParams,
  unit: LengthUnit,
  model: AngledDrillGuideModelDefinition,
) {
  const spec = getAngledDrillGuideSpec(params, model);
  return [
    `${spec.angleDegrees}° bore`,
    `Bit ${spec.bitDiameter.toFixed(2)} mm`,
    `Guide ${formatLength(spec.guidedLength, unit)}`,
    `Entry band ${formatLength(spec.entryBand, unit)}`,
    `Clamp lands ${formatLength(spec.clampLand, unit)} × 2`,
  ];
}

export function getAngledDrillGuideAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: AngledDrillGuideModelDefinition,
): AuditItem {
  const spec = getAngledDrillGuideSpec(params, model);
  const minWall = model.geometry.minimumWallThickness;
  const pass = (value: string): AuditItem => ({ label: check.label, value, status: "pass" });
  const warn = (value: string): AuditItem => ({ label: check.label, value, status: "warn" });
  switch (check.key) {
    case "bitSize":
      return pass(`${spec.bitDiameter.toFixed(2)} mm bit`);
    case "bore":
      return pass(
        `${spec.boreDiameter.toFixed(2)} mm bore (+${(spec.boreDiameter - spec.bitDiameter).toFixed(2)} mm)`,
      );
    case "angle":
      return pass(`${spec.angleDegrees}° from the seating face · enters top at -X, exits bottom at +X`);
    case "guidance":
      return spec.guidedLength >= spec.bitDiameter * 2
        ? pass(`${formatLength(spec.guidedLength, unit)} along the bit axis`)
        : warn(`${formatLength(spec.guidedLength, unit)} · less than 2× bit diameter`);
    case "clampLands":
      return spec.clampLand >= model.geometry.minimumClampLand
        ? pass(`${formatLength(spec.clampLand, unit)} flat land each side · flat top parallel to base`)
        : warn(`${formatLength(spec.clampLand, unit)} each side · tight for a clamp pad`);
    case "alignment":
      return pass(
        `${spec.angleDegrees}° sight grooves on both ends run parallel to the bore and end at the exit point; face notches mark the centerline`,
      );
    case "entryFace":
      return pass(
        `${formatLength(spec.entryRadius * 2, unit)} spot-face square to the bore · ${formatLength(spec.entryBand, unit)} flat band around the bit · top flat elsewhere`,
      );
    case "walls": {
      const wall = Math.min(spec.boreWall, spec.entryFloor);
      const text = `${formatLength(spec.boreWall, unit)} around the bore · ${formatLength(spec.entryFloor, unit)} under the spot-face`;
      return wall >= minWall - 1e-6 ? pass(text) : warn(text);
    }
    case "envelope":
      return pass(
        `${formatLength(spec.length, unit)} × ${formatLength(spec.width, unit)} × ${formatLength(spec.height, unit)}`,
      );
    case "print":
      return spec.angleDegrees >= 45
        ? pass("Seating face on the plate · bore overhang ≤ 45° · no supports")
        : warn(`Seating face on the plate · bore ceiling overhangs ${(90 - spec.angleDegrees).toFixed(0)}° · may sag`);
    default:
      return warn("Unsupported audit check");
  }
}
