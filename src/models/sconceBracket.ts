import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { circle } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, getCsg, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { ScenePart } from "./definition";
import { getParam, getParameter } from "./shared";
import type { AuditCheckDefinition, AuditItem, LengthUnit, ModelConfig, ModelDimensions, ModelParams, NumberLimits } from "./types";

// Hidden L brackets for a wall light with narrow end returns. One leg screws to
// the inside face of the oak return. The other lies along the wall and drops
// over a screw, and a ramp pulls it to the wall on the way down.
//
// Installed coordinates (mm), left end: X from the oak's inside face toward the
// middle of the light, Y from the wall into the room, Z up from the bracket's
// lower end. The right end is the mirror image.

export type SconceBracketModelDefinition = ModelConfig & {
  viewer: "sconce-bracket-v1";
  geometry: {
    oakLegThickness: number;
    gusset: number;
    endChamfer: number;
    oakScrew: { shaft: number; hole: number; head: number; headDegrees: number; wallGap: number; endGap: number; edgeGap: number };
    /** Oak left whole in front of a screw's tip. */
    oakCover: number;
    /** Full size of the light, for the preview and the height check. */
    light: { face: number; depth: number; channel: number };
    keyhole: {
      thickness: number;
      /** How much the plastic rises under the screw head as the light drops. */
      rampRise: number;
      rampStart: number;
      rampEnd: number;
      headRoom: number;
      entryGap: number;
      minimumDrop: number;
      edge: number;
      /** The gauge is this much thinner than the seat, so the last of the drop is snug. */
      grip: number;
      gauge: { width: number; depth: number };
    };
  };
};

type Geometry = SconceBracketModelDefinition["geometry"];

/** Seen from above, extruded up. */
const PLAN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
/** Seen from the end, extruded toward the middle of the light. */
const END: Frame = { origin: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] };
/** Seen from the wall, with w pointing into the room. */
const WALL: Frame = { origin: [0, 0, 0], u: [-1, 0, 0], v: [0, 0, 1], w: [0, 1, 0] };

const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
const rectangle = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function getSconceBracketSpec(params: ModelParams, model: SconceBracketModelDefinition) {
  const g = model.geometry;
  const { keyhole, oakScrew } = g;
  const height = getParam(params, "height");
  const legDepth = getParam(params, "legDepth");
  const oak = getParam(params, "oakThickness");
  const headRadius = getParam(params, "wallScrewHead") / 2;
  const shank = getParam(params, "wallScrewShank");
  const play = getParam(params, "sidePlay");
  const t = g.oakLegThickness;
  const entryRadius = headRadius + keyhole.entryGap;
  const pocketHalf = headRadius + keyhole.headRoom;
  const screwX = t + g.gusset + pocketHalf;
  const wallLeg = keyhole.thickness;
  const firstScrew = wallLeg + oakScrew.wallGap;
  /** From the round opening to the seat, along the slot's center. */
  const drop = Math.max(keyhole.minimumDrop, entryRadius + 4.5);
  return {
    height,
    legDepth,
    headRadius,
    shank,
    play,
    wallLeg,
    /** Center of the wall screw when the light hangs in the middle of its play. */
    screwX,
    length: screwX + pocketHalf + keyhole.edge,
    oakScrews: [
      [firstScrew, oakScrew.edgeGap],
      [firstScrew, height - oakScrew.edgeGap],
      [legDepth - oakScrew.endGap, height / 2],
    ] as Vec2[],
    slotWidth: shank + play,
    entryRadius,
    pocketHalf,
    drop,
    /** How far the light comes down: the screw is thinner than the slot, so it goes a little past. */
    travel: drop + play / 2,
    gauge: keyhole.thickness - keyhole.grip,
    /** Center to center of the two wall screws. */
    spacing: getParam(params, "sconceLength") - 2 * oak - 2 * screwX,
    longestOakScrew: t + oak - g.oakCover,
    oakBite: [25.4, 19.05, 15.875, 12.7, 9.525].find((size) => size <= t + oak - g.oakCover + 1e-6),
  };
}

type Spec = ReturnType<typeof getSconceBracketSpec>;

// ------------------------------------------------------------------- Solids

/** A countersunk hole. The head's rim is level with w = 0 and the screw runs toward -w. */
function countersink(scope: CsgScope, frame: Frame, hole: number, headRadius: number, degrees: number, through: number) {
  const at = (radius: number, w: number) => ({ outline: circle(2 * radius), w });
  const depth = (headRadius - hole / 2) / tan(degrees / 2);
  return [
    hullInFrame(scope, frame, [at(hole / 2, -through - 1), at(hole / 2, 1)]),
    hullInFrame(scope, frame, [at(hole / 2, -depth), at(headRadius, 0), at(headRadius, 1)]),
  ];
}

/** The leg against the oak, with the inside corner filled and the leg along the wall. */
function legs(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { oakLegThickness: t, gusset, endChamfer: c } = g;
  const { length, legDepth, height } = spec;
  const oakLeg: Vec2[] = [[0, 0], [t, 0], [t, legDepth - c], [t - c, legDepth], [0, legDepth]];
  const back = spec.wallLeg;
  return unionAll(scope, [
    extrudeInFrame(scope, PLAN, oakLeg, 0, height),
    extrudeInFrame(scope, PLAN, [[0, 0], [length, 0], [length, back - c], [length - c, back], [t + gusset, back], [t, back + gusset], [0, back + gusset]], 0, height),
  ]);
}

function oakScrewHoles(scope: CsgScope, spec: Spec, g: Geometry) {
  const { hole, head, headDegrees } = g.oakScrew;
  return spec.oakScrews.flatMap(([y, z]) =>
    countersink(scope, { ...END, origin: [g.oakLegThickness, y, z] }, hole, head / 2, headDegrees, g.oakLegThickness));
}

/** The left bracket, installed. Turned over, it is the right one. */
export function buildSconceBracket(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const k = g.keyhole;
  const middle = spec.height / 2;
  const at: Frame = { ...WALL, origin: [spec.screwX, 0, middle] };
  const deep = k.thickness + 1;
  const r = spec.slotWidth / 2;
  const seats = [-spec.drop, spec.drop].map((z) => ({ outline: circle(2 * r).map(([a, b]): Vec2 => [a, b + z]) }));
  // Low around the opening, rising both ways: the bracket works either way up.
  const low = k.thickness - k.rampRise;
  const ramp: Vec2[] = [[low, -k.rampStart], [k.thickness, -k.rampEnd], [deep, -k.rampEnd], [deep, k.rampEnd], [k.thickness, k.rampEnd], [low, k.rampStart]];
  return subtractAll(scope, legs(scope, spec, g), [
    ...oakScrewHoles(scope, spec, g),
    extrudeInFrame(scope, at, circle(2 * spec.entryRadius), -1, deep),
    hullInFrame(scope, at, seats.flatMap(({ outline }) => [{ outline, w: -1 }, { outline, w: deep }])),
    extrudeInFrame(scope, { ...END, origin: [spec.screwX, 0, middle] }, ramp, -spec.pocketHalf, spec.pocketHalf),
  ]);
}

/** Slips behind the wall screw's head to set how far it stands out. */
export function buildScrewGauge(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { width, depth } = g.keyhole.gauge;
  const c = g.endChamfer * 2;
  const r = spec.shank / 2 + 0.3;
  const [x, y] = [width / 2, depth / 2];
  const plate: Vec2[] = [[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]];
  return subtractAll(scope, extrudeInFrame(scope, PLAN, plate, 0, spec.gauge), [
    extrudeInFrame(scope, PLAN, circle(2 * r), -1, spec.gauge + 1),
    extrudeInFrame(scope, PLAN, rectangle(-r, 0, r, y + 1), -1, spec.gauge + 1),
  ]);
}

// --------------------------------------------------------------- Geometries

export function createSconceBracketGeometry(params: ModelParams, model: SconceBracketModelDefinition) {
  const spec = getSconceBracketSpec(params, model);
  return withCsg((_csg, scope) => manifoldToGeometry(buildSconceBracket(scope, spec, model.geometry)));
}

export function createSconceBracketPartGeometries(params: ModelParams, model: SconceBracketModelDefinition) {
  const spec = getSconceBracketSpec(params, model);
  const g = model.geometry;
  return withCsg((_csg, scope) => {
    const bracket = buildSconceBracket(scope, spec, g);
    return [
      { key: "bracket", geometry: manifoldToGeometry(bracket) },
      { key: "screw-gauge", geometry: manifoldToGeometry(buildScrewGauge(scope, spec, g)) },
    ];
  });
}

/** Oak and screws around the left bracket. */
export function createSconceBracketPreviewParts(params: ModelParams, model: SconceBracketModelDefinition): ScenePart[] {
  const spec = getSconceBracketSpec(params, model);
  const g = model.geometry;
  const oak = getParam(params, "oakThickness");
  const { face, depth } = g.light;
  const along = (r0: number, r1: number, length: number) => new THREE.CylinderGeometry(r0, r1, length, 40);
  const coneLength = (head: number, shaft: number, degrees: number) => (head - shaft) / tan(degrees / 2);
  const parts: ScenePart[] = [{
    key: "oak-return",
    material: "wood",
    geometry: new THREE.BoxGeometry(oak, depth, face).translate(-oak / 2, depth / 2, spec.height / 2),
  }];
  const { shaft, head, headDegrees } = g.oakScrew;
  const t = g.oakLegThickness;
  spec.oakScrews.forEach(([y, z], i) => {
    const cone = coneLength(head / 2 - 0.15, shaft / 2, headDegrees);
    const body = (spec.oakBite ?? spec.longestOakScrew) - cone;
    // Cylinders run along Y. A quarter turn about Z points their top at -X.
    parts.push(
      { key: `oak-screw-head-${i + 1}`, material: "brass", geometry: along(shaft / 2, head / 2 - 0.15, cone).rotateZ(Math.PI / 2).translate(t - 0.1 - cone / 2, y, z) },
      { key: `oak-screw-${i + 1}`, material: "brass", geometry: along(shaft / 2, shaft / 2, body).rotateZ(Math.PI / 2).translate(t - 0.1 - cone - body / 2, y, z) },
    );
  });
  const into = 25;
  const z = spec.height / 2 + spec.travel;
  const seat = g.keyhole.thickness;
  parts.push(
    { key: "wall-screw-head", material: "metal", geometry: along(spec.headRadius * 0.72, spec.headRadius, 2.8).translate(spec.screwX, seat + 1.4, z) },
    { key: "wall-screw", material: "metal", geometry: along(spec.shank / 2, spec.shank / 2, seat + into).translate(spec.screwX, (seat - into) / 2, z) },
  );
  return parts;
}

export function getSconceBracketDimensions(params: ModelParams, model: SconceBracketModelDefinition): ModelDimensions {
  const { length, legDepth, height } = getSconceBracketSpec(params, model);
  return { length, width: legDepth, height };
}

export function updateSconceBracketGuide(mesh: THREE.Mesh, params: ModelParams, model: SconceBracketModelDefinition) {
  const { length, width, height } = getSconceBracketDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(length / 2, width / 2, height / 2);
}

// ------------------------------------------------------------ Limits, audit

export function getSconceBracketLimits(model: SconceBracketModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const spec = getSconceBracketSpec(params, model);
  const { oakScrew } = model.geometry;
  // Room for the two rows of oak screws, and for plastic past the screw's seat.
  if (key === "legDepth") limits.min = Math.max(limits.min, Math.ceil(spec.wallLeg + oakScrew.wallGap + 8 + oakScrew.endGap));
  if (key === "height") limits.min = Math.max(limits.min, Math.ceil(2 * (spec.drop + spec.slotWidth / 2 + 4)));
  return limits;
}

export function getSconceBracketStatus(params: ModelParams, unit: LengthUnit, model: SconceBracketModelDefinition) {
  const spec = getSconceBracketSpec(params, model);
  return [
    `Wall screws ${formatLength(spec.spacing, unit)} apart`,
    `#6 oak screws up to ${formatLength(spec.longestOakScrew, unit)} long`,
    `Drops ${formatLength(spec.travel, unit)} to lock`,
  ];
}

export function getSconceBracketAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: SconceBracketModelDefinition): AuditItem {
  const spec = getSconceBracketSpec(params, model);
  const g = model.geometry;
  const item = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "hidden": {
      const room = g.light.face - 2 * g.light.channel;
      return item(`${spec.height.toFixed(1)} mm tall · ${room.toFixed(1)} mm between two ${g.light.channel} mm light channels`, spec.height <= room);
    }
    case "oakScrews": {
      const bite = (spec.oakBite ?? 0) - g.oakLegThickness;
      return item(spec.oakBite ? `${formatLength(spec.oakBite, "in")} screws go ${bite.toFixed(1)} mm into the oak` : "The oak is too thin for a 3/8 in screw", bite >= 6);
    }
    case "wallSeat": {
      const overlap = spec.headRadius - spec.slotWidth / 2;
      return item(`${overlap.toFixed(1)} mm of screw head on each side of the slot`, overlap >= 1);
    }
    case "tightening":
      return item(`${g.keyhole.rampRise.toFixed(1)} mm ramp · set the screw with the ${spec.gauge.toFixed(1)} mm gauge`);
    case "spacing":
      return item(`${formatLength(spec.spacing, unit)} center to center · ±${(spec.play / 2).toFixed(1)} mm`, spec.spacing >= 2 * spec.length);
    case "printOrientation":
      return item("Standing on its end · no supports");
    default:
      return item("Unsupported audit check", false);
  }
}
