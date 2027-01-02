import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { circle } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { ScenePart } from "./definition";
import { getParam, getParameter } from "./shared";
import type { AuditCheckDefinition, AuditItem, LengthUnit, ModelConfig, ModelDimensions, ModelParams, NumberLimits } from "./types";

// A two-piece French cleat hidden in the open back of a wood wall light. The
// light's half screws up into the underside of its top board. The wall half has
// a stop at each end, so the light cannot slide sideways.
//
// Installed coordinates (mm): X along the light from its middle, Y from the
// wall into the room, Z = 0 at the underside of the top board.

export type SconceFrenchCleatModelDefinition = ModelConfig & {
  viewer: "sconce-french-cleat-v1";
  geometry: {
    /** Thickness of both halves at the 45° faces. Lifting the light this far frees it. */
    wedge: number;
    /** Height of the light's half in front of the hook, above the wedge. */
    hookRoot: number;
    flange: number;
    /** Blunt edge on both 45° tips. */
    tip: number;
    /** Where the slanted screw seat starts, its size, and the front of the flange. */
    ridge: { start: number; size: number; flat: number; front: number; frontThickness: number };
    liftRoom: number;
    maximumPlateHeight: number;
    stop: { width: number; topGap: number };
    lightScrew: { hole: number; shaft: number; head: number; headDegrees: number; endGap: number; count: number };
    /** Wood left whole above a screw's tip. */
    woodCover: number;
    wallScrew: { headDegrees: number; headRoom: number; holeRoom: number; levelTravel: number; web: number; endGap: number; count: number };
    bedSize: number;
    bedMargin: number;
  };
};

type Geometry = SconceFrenchCleatModelDefinition["geometry"];

/** Seen from the end, extruded along the light. */
const END: Frame = { origin: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] };
const S = Math.SQRT1_2;
const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
const spread = (count: number, half: number) => Array.from({ length: count }, (_, i) => -half + (2 * half * i) / (count - 1));

export function getSconceFrenchCleatSpec(params: ModelParams, model: SconceFrenchCleatModelDefinition) {
  const g = model.geometry;
  const length = getParam(params, "length");
  const gap = getParam(params, "gapHeight");
  const top = getParam(params, "topThickness");
  const play = getParam(params, "sidePlay");
  const headRadius = getParam(params, "wallScrewHead") / 2;
  const shank = getParam(params, "wallScrewShank");
  const hole = shank / 2 + g.wallScrew.holeRoom;
  const hookLength = length - 2 * g.stop.width - play;
  // The low edge of the wall half's 45° face, at the wall.
  const wedgeBack = -g.hookRoot - g.wedge;
  const wallScrewZ = wedgeBack - g.wallScrew.web - g.wallScrew.levelTravel - hole;
  const lowestHead = wallScrewZ - g.wallScrew.levelTravel - headRadius - g.wallScrew.headRoom - 1;
  const bottom = -Math.min(gap - g.wedge - g.liftRoom, g.maximumPlateHeight);
  // The screw's axis leaves the middle of the slanted seat and rises at 45°.
  const seat: Vec2 = [g.ridge.start + g.ridge.size / 2, -g.flange - g.ridge.size / 2];
  const inPlastic = -seat[1] / S;
  const longestLightScrew = inPlastic + (top - g.woodCover) / S;
  return {
    length, gap, top, play, headRadius, shank, hole, hookLength, wedgeBack, wallScrewZ, bottom, seat, inPlastic, longestLightScrew,
    lightScrew: [31.75, 25.4, 19.05, 15.875].find((size) => size <= longestLightScrew + 1e-6),
    lightScrews: spread(g.lightScrew.count, hookLength / 2 - g.lightScrew.endGap),
    wallScrews: spread(g.wallScrew.count, length / 2 - g.stop.width - g.wallScrew.endGap),
    /** Shortest opening that still lets the light lift on. */
    minimumGap: -lowestHead + g.wedge + g.liftRoom,
    /** How far the plate turns about its middle screw. */
    levelDegrees: (Math.atan(g.wallScrew.levelTravel / (length / 2 - g.stop.width - g.wallScrew.endGap)) * 180) / Math.PI,
  };
}

type Spec = ReturnType<typeof getSconceFrenchCleatSpec>;

/** A countersunk hole. The head's rim is level with w = 0 and the screw runs toward -w. */
function countersink(scope: CsgScope, frame: Frame, hole: number, head: number, degrees: number, through: number, slide = 0) {
  const at = (radius: number, w: number) => [-slide, slide].map((dv) => ({ outline: circle(2 * radius).map(([a, b]): Vec2 => [a, b + dv]), w }));
  const depth = (head - hole) / tan(degrees / 2);
  return [
    hullInFrame(scope, frame, [...at(hole, -through - 1), ...at(hole, 1)]),
    hullInFrame(scope, frame, [...at(hole, -depth), ...at(head, 0), ...at(head, 6)]),
  ];
}

/** The light's half, installed. */
export function buildLightCleat(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { wedge: d, hookRoot, flange, tip, ridge } = g;
  const back = spec.wedgeBack;
  const low = -flange - ridge.size;
  const fall = ridge.start + ridge.size + ridge.flat;
  const profile: Vec2[] = [
    [0, 0], [0, back + tip], [tip, back + tip], [d, -hookRoot], [d, -flange], [ridge.start, -flange],
    [ridge.start + ridge.size, low], [fall, low], [ridge.front, -ridge.frontThickness], [ridge.front, 0],
  ];
  const half = spec.hookLength / 2;
  const cuts = spec.lightScrews.flatMap((x) => countersink(
    scope,
    // w points back and down, out of the slanted seat.
    { origin: [x, spec.seat[0], spec.seat[1]], u: [1, 0, 0], v: [0, S, -S], w: [0, -S, -S] },
    g.lightScrew.hole / 2, g.lightScrew.head / 2, g.lightScrew.headDegrees, spec.inPlastic + 3));
  return subtractAll(scope, extrudeInFrame(scope, END, profile, -half, half), cuts);
}

/** The wall half, installed, with the light resting on it. */
export function buildWallCleat(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { wedge: d, hookRoot, tip, stop, wallScrew } = g;
  const half = spec.length / 2;
  const profile: Vec2[] = [[0, spec.bottom], [d, spec.bottom], [d, -hookRoot - tip], [d - tip, -hookRoot - tip], [0, spec.wedgeBack]];
  const end: Vec2[] = [[0, spec.bottom], [d, spec.bottom], [d, -stop.topGap], [0, -stop.topGap]];
  const middle = (spec.wallScrews.length - 1) / 2;
  return subtractAll(scope, unionAll(scope, [
    extrudeInFrame(scope, END, profile, -half, half),
    extrudeInFrame(scope, END, end, -half, -half + stop.width),
    extrudeInFrame(scope, END, end, half - stop.width, half),
  ]), spec.wallScrews.flatMap((x, i) => countersink(
    scope,
    { origin: [x, d, spec.wallScrewZ], u: [-1, 0, 0], v: [0, 0, 1], w: [0, 1, 0] },
    spec.hole, spec.headRadius + wallScrew.headRoom, wallScrew.headDegrees, d,
    // The plate pivots on the round middle hole to level the light.
    i === middle ? 0 : wallScrew.levelTravel)));
}

// --------------------------------------------------------------- Geometries

/** The wall half, installed: the viewer's main body. */
export function createSconceFrenchCleatGeometry(params: ModelParams, model: SconceFrenchCleatModelDefinition) {
  const spec = getSconceFrenchCleatSpec(params, model);
  return withCsg((_csg, scope) => manifoldToGeometry(buildWallCleat(scope, spec, model.geometry)));
}

export function createSconceFrenchCleatPartGeometries(params: ModelParams, model: SconceFrenchCleatModelDefinition) {
  const spec = getSconceFrenchCleatSpec(params, model);
  const g = model.geometry;
  return withCsg((_csg, scope) => [
    // Front face down, so the 45° face and the screw pockets need no supports.
    { key: "wall-cleat", geometry: manifoldToGeometry(scope.track(scope.track(buildWallCleat(scope, spec, g).rotate([-90, 0, 0])).translate(0, 0, g.wedge))) },
    // The face that meets the wood goes down.
    { key: "light-cleat", geometry: manifoldToGeometry(scope.track(buildLightCleat(scope, spec, g).rotate([180, 0, 0]))) },
  ]);
}

/** The light's half, a cut-away piece of its top board, and the screws. */
export function createSconceFrenchCleatPreviewParts(params: ModelParams, model: SconceFrenchCleatModelDefinition): ScenePart[] {
  const spec = getSconceFrenchCleatSpec(params, model);
  const g = model.geometry;
  const rod = (r0: number, r1: number, length: number) => new THREE.CylinderGeometry(r0, r1, length, 40);
  const board = spec.length * 0.42;
  const parts: ScenePart[] = [
    { key: "light-cleat", material: "accent", geometry: withCsg((_csg, scope) => manifoldToGeometry(buildLightCleat(scope, spec, g))) },
    { key: "oak-top", material: "wood", geometry: new THREE.BoxGeometry(board, 70, spec.top).translate(spec.length / 2 + 8 - board / 2, 35, spec.top / 2) },
  ];
  const { shaft, head, headDegrees } = g.lightScrew;
  const rim = head / 2 - 0.15;
  const lightCone = (rim - shaft / 2) / tan(headDegrees / 2);
  const shank = (spec.lightScrew ?? spec.longestLightScrew) - lightCone;
  spec.lightScrews.forEach((x, i) => {
    // A cylinder's top points along +Y. Turn it to face up and forward at 45°.
    const place = (geometry: THREE.BufferGeometry, along: number) =>
      geometry.rotateX(Math.PI / 4).translate(x, spec.seat[0] + along * S, spec.seat[1] + along * S);
    parts.push(
      { key: `light-screw-head-${i + 1}`, material: "brass", geometry: place(rod(shaft / 2, rim, lightCone), 0.1 + lightCone / 2) },
      { key: `light-screw-${i + 1}`, material: "brass", geometry: place(rod(shaft / 2, shaft / 2, shank), 0.1 + lightCone + shank / 2) },
    );
  });
  const into = 28;
  const wallCone = (spec.headRadius - spec.shank / 2) / tan(g.wallScrew.headDegrees / 2);
  spec.wallScrews.forEach((x, i) => {
    if (i % 2) return;
    parts.push(
      { key: `wall-screw-head-${i + 1}`, material: "metal", geometry: rod(spec.headRadius, spec.shank / 2, wallCone).translate(x, g.wedge - 0.2 - wallCone / 2, spec.wallScrewZ) },
      { key: `wall-screw-${i + 1}`, material: "metal", geometry: rod(spec.shank / 2, spec.shank / 2, g.wedge + into - wallCone).translate(x, (g.wedge - wallCone - into) / 2, spec.wallScrewZ) },
    );
  });
  // Stand everything on the viewer's floor.
  for (const { geometry } of parts) geometry.translate(0, 0, -spec.bottom);
  return parts;
}

export function createSconceFrenchCleatViewGeometry(params: ModelParams, model: SconceFrenchCleatModelDefinition) {
  return createSconceFrenchCleatGeometry(params, model).translate(0, 0, -getSconceFrenchCleatSpec(params, model).bottom);
}

export function getSconceFrenchCleatDimensions(params: ModelParams, model: SconceFrenchCleatModelDefinition): ModelDimensions {
  const { length, bottom } = getSconceFrenchCleatSpec(params, model);
  return { length, width: model.geometry.ridge.front, height: -bottom };
}

export function updateSconceFrenchCleatGuide(mesh: THREE.Mesh, params: ModelParams, model: SconceFrenchCleatModelDefinition) {
  const { length, width, height } = getSconceFrenchCleatDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, width / 2, height / 2);
}

// ------------------------------------------------------------ Limits, audit

export function getSconceFrenchCleatLimits(model: SconceFrenchCleatModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  if (key === "gapHeight") limits.min = Math.max(limits.min, Math.ceil(10 * getSconceFrenchCleatSpec(params, model).minimumGap) / 10);
  return limits;
}

export function getSconceFrenchCleatStatus(params: ModelParams, unit: LengthUnit, model: SconceFrenchCleatModelDefinition) {
  const spec = getSconceFrenchCleatSpec(params, model);
  return [
    `Fits a ${formatLength(spec.gap, unit)} opening`,
    `#6 screws up to ${formatLength(spec.longestLightScrew, unit)} into the light`,
    `Lift ${formatLength(model.geometry.wedge, unit)} to take it off`,
  ];
}

export function getSconceFrenchCleatAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: SconceFrenchCleatModelDefinition): AuditItem {
  const spec = getSconceFrenchCleatSpec(params, model);
  const g = model.geometry;
  const item = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "openingFit":
      return item(`${(-spec.bottom).toFixed(1)} mm tall + ${g.wedge} mm to lift on, in ${spec.gap.toFixed(1)} mm`, -spec.bottom + g.wedge <= spec.gap);
    case "lightScrews": {
      const bite = (spec.lightScrew ?? 0) - spec.inPlastic;
      return item(spec.lightScrew ? `${g.lightScrew.count} × ${formatLength(spec.lightScrew, "in")} #6 at 45° · ${bite.toFixed(1)} mm into the wood` : "The top board is too thin", bite >= 9);
    }
    case "wallScrews":
      return item(`${g.wallScrew.count} holes · tilts ±${spec.levelDegrees.toFixed(1)}° on the middle screw`);
    case "hook":
      return item(`45° · ${g.wedge - 2 * g.tip} mm deep along ${formatLength(spec.hookLength, unit)}`);
    case "stops":
      return item(`${g.stop.width} mm stop at each end · ${spec.play.toFixed(1)} mm total side play`);
    case "bedFit": {
      const usable = g.bedSize - 2 * g.bedMargin;
      return item(`${spec.length.toFixed(0)} mm long on a ${g.bedSize} mm bed`, spec.length <= usable);
    }
    case "printOrientation":
      return item("Wall half front down, light half wood side down · no supports");
    default:
      return item("Unsupported audit check", false);
  }
}
