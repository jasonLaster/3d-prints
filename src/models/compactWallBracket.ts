import type { CrossSection, Manifold, Vec2, Vec3 } from "manifold-3d-v4";
import * as THREE from "three";
import { formatLength } from "../units";
import { extrudeInFrame, frameMatrix, getCsg, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { MaterialSpec, ScenePart } from "./definition";
import { getParam, getParameter } from "./shared";
import type { AuditCheckDefinition, AuditItem, CompactWallBracketModelDefinition, LengthUnit, ModelDimensions, ModelParams, NumberLimits } from "./types";

// A shelf bracket: two flanges joined by a triangular truss with a corner
// strut. It prints lying on the truss, so every layer is a whole triangle and
// the load runs along the layers. The truss is flush with the bed side and the
// flanges stand up past it, which leaves an open lane for screws and needs no
// supports. The two hands are mirror images.
//
// Everything is drawn in bracket coordinates:
//   x = out from the wall, along the shelf flange
//   y = down the wall from the shelf's underside
//   z = up from the bed, 0 at the truss side

/** Most a #10 screw may come short of the shelf's top face. */
const SHELF_SKIN = 3;
const EPSILON = 1e-6;

export type CompactWallBracketSpec = ReturnType<typeof getCompactWallBracketSpec>;

export function getCompactWallBracketSpec(params: ModelParams, { geometry: g }: CompactWallBracketModelDefinition) {
  const value = (key: string) => getParam(params, key);
  const [shelfLeg, wallLeg, width] = [value("shelfLeg"), value("wallLeg"), value("width")];
  const [flange, truss, brace, chamfer] = [value("flangeThickness"), value("trussThickness"), value("braceThickness"), value("edgeChamfer")];
  const [hole, head, gap] = [value("screwHole"), value("screwHead"), value("pairGap")];
  const [shelfThickness, shelfDepth] = [value("shelfThickness"), value("shelfDepth")];
  /** Flange thickness where it meets the truss. */
  const root = flange + g.rootFade;

  // Outer face of the brace, between the two toes.
  const start: Vec2 = [shelfLeg - g.toe, flange];
  const [run, rise] = [shelfLeg - g.toe - flange, wallLeg - g.toe - flange];
  const size = Math.hypot(run, rise);
  const normal: Vec2 = [rise / size, run / size];
  const reach = normal[0] * start[0] + normal[1] * start[1];

  // Each bracket's farthest point across the slope, for nesting the mate.
  const tips: Vec2[] = [[shelfLeg, 0], [shelfLeg, flange], [flange, wallLeg], [0, wallLeg], start];
  const nest = (n: Vec2) => {
    const far = (swap: boolean) => Math.max(...tips.map(([x, y]) => (swap ? n[0] * y + n[1] * x : n[0] * x + n[1] * y)));
    return (far(false) + far(true) + gap) / (n[0] + n[1]);
  };
  const mateOffset = Math.min(nest(normal), nest([normal[1], normal[0]]));
  const pairLow: Vec2 = [Math.min(0, mateOffset - wallLeg), Math.min(0, mateOffset - shelfLeg)];
  const pairHigh: Vec2 = [Math.max(shelfLeg, mateOffset), Math.max(wallLeg, mateOffset)];
  const usable = g.bedSize - 2 * g.bedMargin;

  const near = root + head / 2 + g.cornerClearance;
  const lane = width - truss;
  return {
    shelfLeg, wallLeg, width, flange, truss, brace, chamfer, hole, head, gap, shelfThickness, shelfDepth,
    root, normal, reach, usable, lane, mateOffset,
    laneCenter: truss + lane / 2,
    /** Two screws by the shelf carry the pull; one at the toe keeps the leg flat. */
    wallScrews: [near, near + Math.max(head + 6, (wallLeg - g.tipInset - near) * 0.3), wallLeg - g.tipInset],
    shelfScrews: [near, shelfLeg - g.tipInset],
    /** Longest shelf screw that stays inside the board. */
    shelfScrewMax: flange + shelfThickness - SHELF_SKIN,
    pairLow,
    pairWidth: pairHigh[0] - pairLow[0],
    pairDepth: pairHigh[1] - pairLow[1],
    pairFits: Math.max(pairHigh[0] - pairLow[0], pairHigh[1] - pairLow[1]) <= usable + EPSILON,
  };
}

// --------------------------------------------------------------------- Solids

/**
 * Extrudes a section from z = 0 and chamfers both ends. Each ring keeps its
 * vertices while it is inset, so the chamfers are flat faces.
 */
function chamferedPrism(scope: CsgScope, section: CrossSection, height: number, chamfer: number): Manifold {
  const { Manifold, Mesh, triangulate } = getCsg();
  if (chamfer < 0.01) return scope.track(section.extrude(height));
  const rings = section.toPolygons() as Vec2[][];
  const inset = rings.map((ring) => ring.map((p, i): Vec2 => {
    const side = (a: Vec2, b: Vec2): Vec2 => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
    };
    const [n, m] = [side(ring[(i + ring.length - 1) % ring.length], p), side(p, ring[(i + 1) % ring.length])];
    const scale = chamfer / (1 + n[0] * m[0] + n[1] * m[1]);
    return [p[0] + (n[0] + m[0]) * scale, p[1] + (n[1] + m[1]) * scale];
  }));
  const levels: [Vec2[][], number][] = [[inset, 0], [rings, chamfer], [rings, height - chamfer], [inset, height]];
  const count = rings.reduce((sum, ring) => sum + ring.length, 0);
  const vertices = levels.flatMap(([outline, z]) => outline.flatMap((ring) => ring.flatMap(([x, y]) => [x, y, z])));
  const triangles: number[] = [];
  for (const [a, b, c] of triangulate(inset)) triangles.push(c, b, a, a + 3 * count, b + 3 * count, c + 3 * count);
  let first = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      for (let level = 0; level < 3; level += 1) {
        const [a, b] = [first + i, first + ((i + 1) % ring.length)].map((index) => index + level * count);
        triangles.push(a, b, b + count, a, b + count, a + count);
      }
    }
    first += ring.length;
  }
  const mesh = new Mesh({ numProp: 3, vertProperties: new Float32Array(vertices), triVerts: new Uint32Array(triangles) });
  return scope.track(new Manifold(mesh));
}

const ORIGIN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
const rectangle = (x: number, y: number): Vec2[] => [[0, 0], [x, 0], [x, y], [0, y]];
const circle = (diameter: number): Vec2[] => Array.from({ length: 48 }, (_, i) => {
  const angle = (i / 48) * 2 * Math.PI;
  return [(Math.cos(angle) * diameter) / 2, (Math.sin(angle) * diameter) / 2];
});

/** Frames on the two flanges: w points from the board into the bracket. */
const shelfAxis = (spec: CompactWallBracketSpec, x: number): Frame => ({ origin: [x, 0, spec.laneCenter], u: [0, 0, 1], v: [1, 0, 0], w: [0, 1, 0] });
const wallAxis = (spec: CompactWallBracketSpec, y: number): Frame => ({ origin: [0, y, spec.laneCenter], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] });

/** The truss's windows: the inner triangle, split by the corner strut. */
function windowSection(scope: CsgScope, spec: CompactWallBracketSpec, radius: number): CrossSection {
  const { CrossSection } = getCsg();
  const { root, normal: [nx, ny], brace } = spec;
  const inner = spec.reach - brace;
  const far: Vec2 = [(inner - ny * root) / nx, root];
  const high: Vec2 = [root, (inner - nx * root) / ny];
  if (far[0] <= root || high[1] <= root) return scope.track(new CrossSection([]));
  const triangle = scope.track(new CrossSection([[[root, root], far, high]]));
  // From the corner to the middle of the brace, where it would buckle first.
  const [dx, dy] = [(far[0] + high[0]) / 2 - root, (far[1] + high[1]) / 2 - root];
  const length = Math.hypot(dx, dy);
  const [ux, uy] = [dx / length, dy / length];
  const at = (along: number, side: number): Vec2 => [root + ux * along - uy * side, root + uy * along + ux * side];
  const strut = scope.track(new CrossSection([[
    at(-brace, -brace / 2), at(length + brace, -brace / 2), at(length + brace, brace / 2), at(-brace, brace / 2),
  ]]));
  const open = scope.track(triangle.subtract(strut));
  return scope.track(scope.track(open.offset(-radius, "Miter")).offset(radius, "Round", 2, 48));
}

/** The left bracket, in bracket coordinates. */
export function buildCompactWallBracket(scope: CsgScope, params: ModelParams, model: CompactWallBracketModelDefinition): Manifold {
  const g = model.geometry;
  const spec = getCompactWallBracketSpec(params, model);
  const { CrossSection } = getCsg();
  const { shelfLeg, wallLeg, flange, root, truss, width, chamfer, normal: [nx, ny] } = spec;
  const soften = (section: CrossSection, inside: number) => {
    const outside = Math.min(chamfer + 1, flange / 2 - 0.5);
    const filled = scope.track(scope.track(section.offset(inside, "Miter")).offset(-inside, "Round", 2, 48));
    return scope.track(scope.track(filled.offset(-outside, "Miter")).offset(outside, "Round", 2, 48));
  };
  const outline = (points: Vec2[]) => scope.track(new CrossSection([points]));
  const legs = outline([[0, 0], [shelfLeg, 0], [shelfLeg, flange], [flange, flange], [flange, wallLeg], [0, wallLeg]]);
  const web = outline([[0, 0], [shelfLeg, 0], [shelfLeg, flange], [shelfLeg - g.toe, flange], [flange, wallLeg - g.toe], [flange, wallLeg], [0, wallLeg]]);
  const windows = windowSection(scope, spec, g.windowRadius);
  const trussSection = scope.track(scope.track(soften(web, g.toeRadius).subtract(windows)).simplify(0.005));

  // Flanges thin out as they rise from the truss, where the screws bend them.
  // The slope starts at the top edge of the windows' chamfer and goes on down inside the truss.
  const top = truss + Math.min(2 * g.rootFade, spec.lane * 0.6);
  const foot = flange + (g.rootFade - chamfer) * 0.94;
  const base = truss - chamfer / 2 - 0.3;
  const thick = foot + ((foot - flange) * (truss - base)) / (top - truss);
  // Stop where the brace leaves the thick part of the flange.
  const [shelfEnd, wallEnd] = [(spec.reach - ny * root) / nx - 1, (spec.reach - nx * root) / ny - 1];
  const inside = flange / 2;
  const fades = [
    hullInFrame(scope, ORIGIN, [
      { outline: [[inside, inside], [shelfEnd, inside], [shelfEnd, thick], [inside, thick]], w: base },
      { outline: [[inside, inside], [shelfEnd - 3 * g.rootFade, inside], [shelfEnd - 3 * g.rootFade, flange], [inside, flange]], w: top },
    ]),
    hullInFrame(scope, ORIGIN, [
      { outline: [[inside, inside], [thick, inside], [thick, wallEnd], [inside, wallEnd]], w: base },
      { outline: [[inside, inside], [flange, inside], [flange, wallEnd - 3 * g.rootFade], [inside, wallEnd - 3 * g.rootFade]], w: top },
    ]),
  ];
  const body = unionAll(scope, [
    chamferedPrism(scope, trussSection, truss, chamfer),
    chamferedPrism(scope, scope.track(soften(legs, g.cornerRadius).simplify(0.005)), width, chamfer),
    ...fades,
  ]);

  // Flat seats at the flange's full thickness. A countersink would wedge the layers apart.
  const axes = [...spec.shelfScrews.map((x) => shelfAxis(spec, x)), ...spec.wallScrews.map((y) => wallAxis(spec, y))];
  return subtractAll(scope, body, axes.flatMap((axis) => [
    extrudeInFrame(scope, axis, circle(spec.hole), -1, root + 1),
    extrudeInFrame(scope, axis, circle(spec.head), flange, root + g.cornerRadius + 1),
  ]));
}

// -------------------------------------------------------------------- Layouts

export type BracketHand = "left" | "right";

/** Flat on the bed, nested so that both hands share a plate, centered. */
function printFrame(spec: CompactWallBracketSpec, hand: BracketHand): Frame {
  const [x, y] = [-spec.pairLow[0] - spec.pairWidth / 2, -spec.pairLow[1] - spec.pairDepth / 2];
  return hand === "left"
    ? { origin: [x, y, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] }
    : { origin: [x + spec.mateOffset, y + spec.mateOffset, 0], u: [0, -1, 0], v: [-1, 0, 0], w: [0, 0, 1] };
}

/** On the wall, screws centered on two studs, each truss on the outside. */
function useFrame(spec: CompactWallBracketSpec, { geometry: g }: CompactWallBracketModelDefinition, hand: BracketHand): Frame {
  const side = hand === "left" ? 1 : -1;
  return { origin: [-side * (g.studSpacing / 2 + spec.laneCenter), spec.shelfDepth / 2, spec.wallLeg], u: [0, -1, 0], v: [0, 0, -1], w: [side, 0, 0] };
}

const geometryOf = (build: (scope: CsgScope) => Manifold) => withCsg((_csg, scope) => manifoldToGeometry(build(scope)));
const placed = (params: ModelParams, model: CompactWallBracketModelDefinition, frame: Frame) =>
  geometryOf((scope) => scope.track(buildCompactWallBracket(scope, params, model).transform(frameMatrix(frame))));

/** The left bracket on the wall. This is the viewer's main body. */
export function createCompactWallBracketGeometry(params: ModelParams, model: CompactWallBracketModelDefinition) {
  return placed(params, model, useFrame(getCompactWallBracketSpec(params, model), model, "left"));
}

/** Both printed brackets, flat on Z = 0 and nested on one plate. */
export function createCompactWallBracketPartGeometries(params: ModelParams, model: CompactWallBracketModelDefinition) {
  const spec = getCompactWallBracketSpec(params, model);
  return (["left", "right"] as const).map((hand) => ({
    key: hand, label: hand === "left" ? "Left bracket" : "Right bracket", quantity: 1,
    geometry: placed(params, model, printFrame(spec, hand)),
  }));
}

const toWorld = ({ origin, u, v, w }: Frame, [x, y, z]: Vec3): Vec3 =>
  [0, 1, 2].map((i) => origin[i] + u[i] * x + v[i] * y + w[i] * z) as Vec3;

/** A point on the left bracket, in viewer coordinates. */
export function getCompactWallBracketPoint(params: ModelParams, model: CompactWallBracketModelDefinition, point: Vec3): Vec3 {
  return toWorld(useFrame(getCompactWallBracketSpec(params, model), model, "left"), point);
}

/** Not the shared metal, which draws in front and would show the shanks through the wall. */
const STEEL: MaterialSpec = { color: "#8b9198", roughness: 0.45, metalness: 0.7 };
const WALL: MaterialSpec = { color: { light: "#e9e6df", dark: "#4b5058" }, roughness: 0.95, metalness: 0 };

export function createCompactWallBracketPreviewParts(params: ModelParams, model: CompactWallBracketModelDefinition): ScenePart[] {
  const g = model.geometry;
  const spec = getCompactWallBracketSpec(params, model);
  const half = g.studSpacing / 2;
  const back = spec.shelfDepth / 2;
  const box = (x: number, y0: number, y1: number, z0: number, z1: number) =>
    new THREE.BoxGeometry(2 * x, y1 - y0, z1 - z0).translate(0, (y0 + y1) / 2, (z0 + z1) / 2);
  const screw = (frame: Frame, axis: Frame, length: number) => geometryOf((scope) => scope.track(unionAll(scope, [
    extrudeInFrame(scope, axis, circle(spec.hole - 0.6), spec.flange - length, spec.flange + 1),
    hullInFrame(scope, axis, [
      { outline: circle(spec.head - 1), w: spec.flange + 0.05 },
      { outline: circle(spec.head - 1), w: spec.flange + 1.4 },
      { outline: circle(spec.head * 0.55), w: spec.flange + 3.2 },
    ]),
  ]).transform(frameMatrix(frame))));
  const screws = (["left", "right"] as const).flatMap((hand, index) => {
    const frame = useFrame(spec, model, hand);
    return [
      ...spec.wallScrews.map((y, i) => ({ key: `wall-screw-${index * 3 + i + 1}`, material: STEEL, geometry: screw(frame, wallAxis(spec, y), g.wallScrewLength) })),
      ...spec.shelfScrews.map((x, i) => ({ key: `shelf-screw-${index * 2 + i + 1}`, material: STEEL, geometry: screw(frame, shelfAxis(spec, x), spec.shelfScrewMax) })),
    ];
  });
  return [
    { key: "right-bracket", material: "body", geometry: placed(params, model, useFrame(spec, model, "right")) },
    { key: "shelf", material: "wood", geometry: box(half + 95, -back, back - 0.05, spec.wallLeg + 0.05, spec.wallLeg + spec.shelfThickness) },
    { key: "wall", material: WALL, geometry: box(half + 150, back + 0.05, back + 12, -60, spec.wallLeg + spec.shelfThickness + 90) },
    ...screws,
  ];
}

/** The pair with its shelf, which is what the camera has to fit. */
export function getCompactWallBracketDimensions(params: ModelParams, { geometry: g }: CompactWallBracketModelDefinition): ModelDimensions {
  return {
    length: g.studSpacing + 190,
    width: getParam(params, "shelfDepth"),
    height: getParam(params, "wallLeg") + getParam(params, "shelfThickness"),
  };
}

export function updateCompactWallBracketGuide(mesh: THREE.Mesh, params: ModelParams, model: CompactWallBracketModelDefinition) {
  const spec = getCompactWallBracketSpec(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(spec.width, spec.shelfLeg, spec.wallLeg);
  mesh.position.set(...toWorld(useFrame(spec, model, "left"), [spec.shelfLeg / 2, spec.wallLeg / 2, spec.width / 2]));
}

// -------------------------------------------------------------------- Limits

export function getCompactWallBracketParameterLimits(model: CompactWallBracketModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const { minimumSeatMargin: margin } = model.geometry;
  const spec = getCompactWallBracketSpec(params, model);
  const cap = (max: number) => { limits.max = Math.min(limits.max, max); };
  const floor = (min: number) => { limits.min = Math.max(limits.min, min); };
  const seat = spec.head + 2 * margin;
  if (key === "width") floor(spec.truss + seat);
  if (key === "trussThickness") cap(spec.width - seat);
  if (key === "screwHead") {
    floor(spec.hole + 3);
    cap(spec.lane - 2 * margin);
  }
  if (key === "screwHole") cap(spec.head - 3);
  if (key === "edgeChamfer") cap(spec.flange / 4);
  if (key === "flangeThickness") floor(spec.chamfer * 4);
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

// -------------------------------------------------------------- Status/audit

export function getCompactWallBracketStatusItems(params: ModelParams, unit: LengthUnit, model: CompactWallBracketModelDefinition) {
  const spec = getCompactWallBracketSpec(params, model);
  const f = (value: number) => formatLength(value, unit);
  return [
    `Legs ${f(spec.shelfLeg)} × ${f(spec.wallLeg)}`,
    `${f(spec.width)} wide`,
    `Flanges ${f(spec.flange)}`,
    spec.pairFits ? "Pair fits one plate" : "Print one at a time",
  ];
}

export function getCompactWallBracketAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: CompactWallBracketModelDefinition): AuditItem {
  const spec = getCompactWallBracketSpec(params, model);
  const f = (value: number) => formatLength(value, unit);
  const item = (ok: boolean, value: string): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "shelfSupport": {
      const share = spec.shelfLeg / spec.shelfDepth;
      return item(share >= 2 / 3 && share <= 1, `${f(spec.shelfLeg)} leg under a ${f(spec.shelfDepth)} shelf · ${Math.round(share * 100)}%${
        share > 1 ? " · the bracket sticks out past the shelf" : share < 2 / 3 ? " · use a longer leg, at least two thirds" : ""}`);
    }
    case "wallLever":
      return item(spec.wallLeg >= spec.shelfLeg * 0.75, `${f(spec.wallLeg)} down the wall for ${f(spec.shelfLeg)} out${
        spec.wallLeg >= spec.shelfLeg * 0.75 ? "" : " · a short wall leg pulls harder on the top screws"}`);
    case "trussSections":
      return item(spec.brace >= 8, `Brace and strut ${f(spec.brace)} × ${f(spec.truss)} · flanges ${f(spec.flange)}, ${f(spec.root)} at the truss`);
    case "screwSeats":
      return item((spec.lane - spec.head) / 2 >= 2, `3 wall and 2 shelf screws per bracket · ${f(spec.hole)} holes · ${f(spec.head)} flat seats`);
    case "shelfScrews":
      return item(spec.shelfScrewMax - spec.flange >= 9, `Up to ${f(spec.shelfScrewMax)} long for a ${f(spec.shelfThickness)} shelf · ${f(spec.shelfScrewMax - spec.flange)} of thread in the wood`);
    case "pairFit":
      return item(spec.pairFits, spec.pairFits
        ? `Left and right nest in ${f(spec.pairWidth)} × ${f(spec.pairDepth)}`
        : `The pair needs ${f(spec.pairWidth)} × ${f(spec.pairDepth)} · print them one at a time`);
    case "printOrientation":
      return item(true, "Lying on the truss side · layers follow the load · no supports");
    case "loadTest":
      return item(true, "No load rating · not load tested");
    default:
      return item(false, "Unsupported audit check");
  }
}
