import * as THREE from "three";
import { formatLength } from "../units";
import { getParam } from "./shared";
import type { AuditCheckDefinition, AuditItem, LengthUnit, ModelParams } from "./types";

const DEG = Math.PI / 180;
const LUG_PITCH = 120;
const LUG_PROJECTION = 1.3;
const SKIRT_WALL = 1.8;
const NECK_WALL = 1.6;
const LUG_TOP_BELOW_RIM = 2;
const LUG_FLAT_HEIGHT = 2.4;
const RIM_GAP = 0.3;
const EDGE_CHAMFER = 0.45;
const LOCKED_ANGLE = 27;

export function getSandpaperCanisterSpec(params: ModelParams) {
  const diameter = getParam(params, "outsideDiameter");
  const stackDepth = getParam(params, "stackDepth");
  const floor = getParam(params, "floorThickness");
  const lidTop = getParam(params, "lidThickness");
  const radialClearance = getParam(params, "radialClearance");
  const axialClearance = getParam(params, "axialClearance");
  const outer = diameter / 2;
  const cavity = outer - SKIRT_WALL;
  const neck = cavity - LUG_PROJECTION - radialClearance;
  const mouth = neck - NECK_WALL;
  const chamber = outer - getParam(params, "bodyWall");
  const rim = floor + stackDepth;
  const lugTop = rim - LUG_TOP_BELOW_RIM;
  const lugFullStart = lugTop - LUG_FLAT_HEIGHT;
  const lugStart = lugFullStart - LUG_PROJECTION;
  const lidZ = rim + RIM_GAP + lidTop;
  const railStart = lidZ - lugFullStart + axialClearance;
  const skirtHeight = railStart + LUG_PROJECTION + 1.4;
  const shoulder = lidZ - skirtHeight - RIM_GAP;

  return {
    diameter, stackDepth, floor, lidTop, radialClearance, axialClearance,
    outer, cavity, neck, mouth, chamber, rim, lugTop, lugFullStart, lugStart,
    lidZ, railStart, skirtHeight, shoulder,
  };
}

type Radius = number | ((degrees: number) => number);
type Ring = { radius: Radius; z: number };

// Each ring follows the cross section from its bed face around the outside and
// back down the inside. The first and last rings are capped with triangle fans.
function solidFromRings(rings: Ring[]) {
  const segments = 360;
  const vertices = rings.map(({ radius, z }) =>
    Array.from({ length: segments }, (_, angle) => {
      const r = typeof radius === "number" ? radius : radius(angle);
      return [r * Math.cos(angle * DEG), r * Math.sin(angle * DEG), z];
    }),
  );
  const positions: number[] = [];
  const first = vertices[0];
  const last = vertices[vertices.length - 1];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    positions.push(0, 0, first[i][2], ...first[j], ...first[i]);
    positions.push(0, 0, last[i][2], ...last[i], ...last[j]);
    for (let k = 0; k < vertices.length - 1; k++) {
      const a = vertices[k][i];
      const b = vertices[k][j];
      const c = vertices[k + 1][j];
      const d = vertices[k + 1][i];
      positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function withinLugPitch(angle: number) {
  return ((angle + LUG_PITCH / 2) % LUG_PITCH + LUG_PITCH) % LUG_PITCH - LUG_PITCH / 2;
}

export function createSandpaperCanisterBody(params: ModelParams) {
  const s = getSandpaperCanisterSpec(params);
  const lug: Radius = (angle) => s.neck + LUG_PROJECTION *
    THREE.MathUtils.clamp(4 - Math.abs(withinLugPitch(angle)), 0, 1);
  return solidFromRings([
    { radius: s.outer - EDGE_CHAMFER, z: 0 },
    { radius: s.outer, z: EDGE_CHAMFER },
    { radius: s.outer, z: s.shoulder },
    { radius: s.neck, z: s.shoulder },
    { radius: s.neck, z: s.lugStart },
    { radius: lug, z: s.lugFullStart },
    { radius: lug, z: s.lugTop },
    { radius: s.neck, z: s.lugTop + EDGE_CHAMFER },
    { radius: s.neck, z: s.rim - EDGE_CHAMFER },
    { radius: s.neck - EDGE_CHAMFER, z: s.rim },
    { radius: s.mouth, z: s.rim },
    { radius: s.mouth, z: s.shoulder },
    { radius: s.chamber, z: s.shoulder - (s.chamber - s.mouth) },
    { radius: s.chamber, z: s.floor },
  ]);
}

export function createSandpaperCanisterLid(
  params: ModelParams,
  takeUp = { radial: 0, axial: 0 },
) {
  const s = getSandpaperCanisterSpec(params);
  // Take up play on the lid side so a replacement can reuse the printed body.
  const cavity = s.cavity - takeUp.radial;
  const railStart = s.railStart - takeUp.axial;
  const grip = (angle: number) => s.outer - 0.225 * (1 - Math.cos(24 * angle * DEG));
  const stop = (angle: number) => {
    const local = withinLugPitch(angle);
    return THREE.MathUtils.clamp(Math.max(-32 - local, local - 6), 0, 1);
  };
  const rail = (angle: number) =>
    THREE.MathUtils.clamp(-withinLugPitch(angle) - 6, 0, 1);
  const earlyTrack = (angle: number) => cavity - LUG_PROJECTION * stop(angle);
  const fullTrack = (angle: number) =>
    cavity - LUG_PROJECTION * Math.max(stop(angle), rail(angle));
  // The lid is drawn face down. Stops grow first, then the retention rail
  // grows below the lugs in the assembled pose. Both grow at 45 degrees.
  const stopStart = s.lidTop;
  return solidFromRings([
    { radius: (angle) => grip(angle) - EDGE_CHAMFER, z: 0 },
    { radius: grip, z: EDGE_CHAMFER },
    { radius: grip, z: s.skirtHeight - EDGE_CHAMFER },
    { radius: (angle) => grip(angle) - EDGE_CHAMFER, z: s.skirtHeight },
    { radius: fullTrack, z: s.skirtHeight },
    { radius: fullTrack, z: railStart + LUG_PROJECTION },
    { radius: earlyTrack, z: railStart },
    { radius: earlyTrack, z: stopStart + LUG_PROJECTION },
    { radius: cavity, z: stopStart },
  ]);
}

export function getSandpaperCanisterLidPose(params: ModelParams, exploded: boolean) {
  const { diameter, lidZ } = getSandpaperCanisterSpec(params);
  return {
    z: lidZ + (exploded ? Math.max(22, diameter * 0.22) : 0),
    flip: exploded ? 0 : Math.PI,
    turn: exploded ? 0 : -LOCKED_ANGLE * DEG,
  };
}

export function getSandpaperCanisterDimensions(params: ModelParams) {
  const { diameter, lidZ } = getSandpaperCanisterSpec(params);
  return { length: diameter, width: diameter, height: lidZ };
}

export function getSandpaperCanisterAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
): AuditItem {
  const s = getSandpaperCanisterSpec(params);
  if (check.key === "discFit") {
    return {
      label: check.label,
      value: `${formatLength(s.mouth * 2, unit)} opening`,
      status: s.mouth * 2 * Math.cos(DEG / 2) >= 152.4 + 1 ? "pass" : "warn",
    };
  }
  if (check.key === "capacity") {
    return { label: check.label, value: formatLength(s.stackDepth, unit), status: "pass" };
  }
  return {
    label: check.label,
    value: "3 lugs · approximately 28° clockwise",
    status: "pass",
  };
}
