import type { CrossSection, Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { formatLength } from "../units";
import { extrudeInFrame, getCsg, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { MaterialSpec, ScenePart } from "./definition";
import { getParam, getParameter } from "./shared";
import type { AuditCheckDefinition, AuditItem, LengthUnit, ModelConfig, ModelDimensions, ModelParams, NumberLimits } from "./types";

// A saddle that slides along a table saw's rip fence and holds a board on end
// against a tall face, so the blade's tilt becomes the angle of the point. It
// prints standing on its operator end: the channel, face and handle are all one
// outline, and the stop and handle start on the bed, so nothing overhangs.
//
// Everything is drawn as a cross section looking away from the operator:
//   a = across the saw, 0 at the channel's blade-side wall, blade toward -a
//   b = up from the saw table
//   c = along the fence, 0 at the operator's end, feeding toward +c
// PRINT and USE frames below turn that into the plate and the saw.

export type FenceMiterJigModelDefinition = ModelConfig & {
  viewer: "fence-miter-jig-v1";
  geometry: {
    bedSize: number;
    bedMargin: number;
    /** Most a blade can stand above the table. SawStop ICS manual: 3 1/8 in. */
    bladeReach: number;
    bladeDiameter: number;
    bladeKerf: number;
    /** Flat left at the point, so the blade runs just clear of the face. */
    bladeOffset: number;
    /** Plastic stop starts this far up; only wood hangs below it. */
    stopStart: number;
    stopDepth: number;
    roofThickness: number;
    legThickness: number;
    /** Air above the fence: the jig rides on the table. */
    topGap: number;
    innerFillet: number;
    cornerRadius: number;
    endChamfer: number;
    minimumClampHeight: number;
    handleDepth: number;
    handleWaist: number;
    handleFlare: number;
    handleChamfer: number;
    /** From the handle's center to the saddle's outer side. */
    handleInset: number;
    screwHole: number;
    screwHead: number;
    screwInset: number;
    screwLength: number;
    gaugeClearances: number[];
    gaugeStep: number;
    gaugeThickness: number;
    gaugeRoof: number;
    gaugeLeg: number;
  };
};

const STEP = 0.2;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const rectangle = (a0: number, b0: number, a1: number, b1: number): Vec2[] => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];

export type FenceMiterJigSpec = ReturnType<typeof getFenceMiterJigSpec>;

export function getFenceMiterJigSpec(params: ModelParams, { geometry: g }: FenceMiterJigModelDefinition) {
  const value = (key: string) => getParam(params, key);
  const [fenceWidth, fenceHeight, clearance] = [value("fenceWidth"), value("fenceHeight"), value("fenceClearance")];
  const [length, faceHeight, face] = [value("length"), value("faceHeight"), value("faceThickness")];
  const [stop, handleHeight, board] = [value("stopProtrusion"), value("handleHeight"), value("boardThickness")];
  const [tilt, stock] = [value("bladeTilt"), value("stockThickness")];
  const channelWidth = fenceWidth + clearance;
  const channelHeight = fenceHeight + g.topGap;
  const roofTop = channelHeight + g.roofThickness;
  const outer = channelWidth + g.legThickness;
  const handleTop = roofTop + handleHeight;
  const height = Math.max(faceHeight, handleTop);
  const left = -face - stop;
  const usable = g.bedSize - 2 * g.bedMargin;
  const width = outer - left;
  return {
    fenceWidth, fenceHeight, clearance, length, faceHeight, face, stop, handleHeight, board, tilt, stock,
    channelWidth, channelHeight, roofTop, outer, handleTop, height, left, width, usable,
    /** +1 with the blade on the left of the fence, -1 on the right. */
    side: value("bladeSide") < 0.5 ? 1 : -1,
    center: (outer + left) / 2,
    handleCenter: outer - g.handleInset,
    clampHeight: faceHeight - roofTop,
    /** Two screws, both above anything the blade can reach. */
    screws: [g.stopStart + g.screwInset, faceHeight - g.screwInset],
    screwA: -face - stop / 2,
    /** How far up the board the cut runs, and the thickest board the blade gets through. */
    cutHeight: stock / Math.tan(radians(tilt)),
    maxStock: g.bladeReach * Math.sin(radians(tilt)),
    fitsBed: width <= usable && height <= usable && length <= usable,
  };
}

// -------------------------------------------------------------------- Frames

/** Section (a, b, c) to the plate: c is up, centered on the bed. */
function printFrame(spec: FenceMiterJigSpec): Frame {
  return { origin: [-spec.side * spec.center, spec.height / 2, 0], u: [spec.side, 0, 0], v: [0, -1, 0], w: [0, 0, 1] };
}

/** Section (a, b, c) to the saw: b is up, c is away from the operator. */
function useFrame(spec: FenceMiterJigSpec): Frame {
  return { origin: [-spec.side * spec.center, -spec.length / 2, 0], u: [spec.side, 0, 0], v: [0, 0, 1], w: [0, 1, 0] };
}

export function getFenceMiterJigPoint(params: ModelParams, model: FenceMiterJigModelDefinition, [a, b, c]: [number, number, number]): [number, number, number] {
  const spec = getFenceMiterJigSpec(params, model);
  return [spec.side * (a - spec.center), c - spec.length / 2, b];
}

// --------------------------------------------------------------------- Solids

type Slab = { section: CrossSection; from: number; to: number };

function extrudeSlabs(scope: CsgScope, frame: Frame, slabs: Slab[]): Manifold {
  return unionAll(scope, slabs.flatMap(({ section, from, to }) =>
    section.isEmpty() ? [] : [extrudeInFrame(scope, frame, [], from, to, section.toPolygons())]));
}

/** Insets that step a section in toward an end, one print layer at a time. */
function taper(scope: CsgScope, section: CrossSection, size: number, end: number, direction: 1 | -1): Slab[] {
  const steps = Math.round(size / STEP);
  return Array.from({ length: steps }, (_, i) => {
    const near = end + direction * i * STEP;
    return {
      section: scope.track(section.offset(-(size - i * STEP), "Miter")),
      from: Math.min(near, near + direction * STEP),
      to: Math.max(near, near + direction * STEP),
    };
  });
}

/** Rounds convex corners only. */
function soften(scope: CsgScope, section: CrossSection, radius: number): CrossSection {
  const shrunk = scope.track(section.offset(-radius, "Miter"));
  return scope.track(shrunk.offset(radius, "Round", 2, 48));
}

function filletOutline(a: number, b: number, radius: number): Vec2[] {
  const arc = Array.from({ length: 17 }, (_, i): Vec2 => {
    const t = (i / 16) * (Math.PI / 2);
    return [a + radius - radius * Math.cos(t), b + radius - radius * Math.sin(t)];
  });
  return [[a - 1, b - 1], [a - 1, b + radius], ...arc, [a + radius, b - 1]];
}

/** Half width of the grip at t from the roof (0) to the top (1). */
function gripHalfWidth(t: number, g: FenceMiterJigModelDefinition["geometry"]) {
  return g.handleWaist / 2 + g.handleFlare * Math.cos(Math.PI * t) ** 2;
}

export function buildFenceMiterJig(scope: CsgScope, params: ModelParams, model: FenceMiterJigModelDefinition, orientation: "print" | "use"): Manifold {
  const g = model.geometry;
  const spec = getFenceMiterJigSpec(params, model);
  const frame = orientation === "print" ? printFrame(spec) : useFrame(spec);
  const { CrossSection } = getCsg();
  const section = (outline: Vec2[]) => scope.track(CrossSection.evenOdd([outline]));
  const union = (...sections: CrossSection[]) => scope.track(CrossSection.union(sections));

  // Saddle: the tall face, the roof and the outer leg, with a fillet behind the face.
  const block = soften(scope, union(
    section(rectangle(-spec.face, 0, 0, spec.faceHeight)),
    section(rectangle(-spec.face, 0, spec.outer, spec.roofTop)),
  ), g.cornerRadius);
  // The blade-side foot stays square so the board stands on a crisp corner.
  const solid = union(
    block,
    section(rectangle(-spec.face, 0, 0, g.stopStart / 2)),
    section(filletOutline(0, spec.roofTop, g.innerFillet)),
  );
  const saddle = scope.track(solid.subtract(section(rectangle(0, -1, spec.channelWidth, spec.channelHeight))));
  const withStop = union(saddle, section(rectangle(spec.left, g.stopStart, -spec.face + 1, spec.faceHeight)));

  const chamfer = g.endChamfer;
  const body = extrudeSlabs(scope, frame, [
    ...taper(scope, withStop, chamfer, 0, 1),
    { section: withStop, from: chamfer, to: g.stopDepth },
    { section: saddle, from: g.stopDepth, to: spec.length - chamfer },
    ...taper(scope, saddle, chamfer, spec.length, -1),
  ]);

  // Handle: an upright grip at the operator's end, flared at both ends.
  const rows = Array.from({ length: 33 }, (_, i) => i / 32);
  const at = (side: 1 | -1, t: number): Vec2 => [
    spec.handleCenter + side * gripHalfWidth(t, g), spec.roofTop + t * spec.handleHeight];
  const grip = soften(scope, section([
    [at(-1, 0)[0], spec.roofTop - g.roofThickness + 1],
    [at(1, 0)[0], spec.roofTop - g.roofThickness + 1],
    ...rows.map((t) => at(1, t)),
    ...[...rows].reverse().map((t) => at(-1, t)),
  ]), 4);
  const handle = extrudeSlabs(scope, frame, [
    ...taper(scope, grip, g.handleChamfer, 0, 1),
    { section: grip, from: g.handleChamfer, to: g.handleDepth - g.handleChamfer },
    ...taper(scope, grip, g.handleChamfer, g.handleDepth, -1),
  ]);

  // Countersunk holes for the wood backer, driven from the operator's end.
  const axis = (b: number): Frame => {
    const [u, v, w] = [frame.u, frame.v, frame.w];
    return { ...frame, origin: frame.origin.map((o, i) => o + u[i] * spec.screwA + v[i] * b + w[i] * 0) as Frame["origin"] };
  };
  const round = (diameter: number): Vec2[] => Array.from({ length: 48 }, (_, i) => {
    const angle = (i / 48) * 2 * Math.PI;
    return [(Math.cos(angle) * diameter) / 2, (Math.sin(angle) * diameter) / 2];
  });
  const sink = (g.screwHead - g.screwHole) / 2;
  const steps = Math.ceil(sink / STEP);
  const holes = spec.screws.flatMap((b) => [
    extrudeInFrame(scope, axis(b), round(g.screwHole), -1, g.stopDepth + 1),
    extrudeInFrame(scope, axis(b), round(g.screwHead), -1, 0.4),
    ...Array.from({ length: steps }, (_, i) =>
      extrudeInFrame(scope, axis(b), round(g.screwHead - 2 * i * STEP), 0.4 + i * STEP, 0.4 + (i + 1) * STEP)),
  ]);
  return subtractAll(scope, unionAll(scope, [body, handle]), holes);
}

/**
 * A flat stepped fork. Its mouth is the loosest channel and each step inward is
 * tighter; pushed down over the fence it stops at the first step that is too tight.
 */
function buildGauge(scope: CsgScope, params: ModelParams, { geometry: g }: FenceMiterJigModelDefinition): Manifold {
  const { fenceWidth } = getFenceMiterJigSpec(params, { geometry: g } as FenceMiterJigModelDefinition);
  const plate: Frame = { origin: [-(fenceWidth + 1) / 2, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };
  const depth = g.gaugeClearances.length * g.gaugeStep;
  const right = fenceWidth + Math.max(...g.gaugeClearances) + g.gaugeLeg;
  const body = extrudeInFrame(scope, plate, rectangle(-g.gaugeLeg, 0, right, depth + g.gaugeRoof), 0, g.gaugeThickness);
  // Tightest step next to the roof, loosest at the mouth (b = 0).
  const loosestFirst = [...g.gaugeClearances].sort((x, y) => y - x);
  const cutters = loosestFirst.map((clearance, i) =>
    extrudeInFrame(scope, plate, rectangle(0, i === 0 ? -1 : i * g.gaugeStep - 0.01, fenceWidth + clearance, (i + 1) * g.gaugeStep), -1, g.gaugeThickness + 1));
  const marks = loosestFirst.flatMap((clearance, i) =>
    engrave(scope, String(Math.round(clearance * 100)).padStart(2, "0"), plate.origin[0] + right - g.gaugeLeg / 2, (i + 0.5) * g.gaugeStep, g.gaugeThickness));
  return subtractAll(scope, body, [...cutters, ...marks]);
}

const geometryOf = (build: (scope: CsgScope) => Manifold) => withCsg((_csg, scope) => manifoldToGeometry(build(scope)));

/** The jig as it sits on the saw. This is the viewer's main body. */
export function createFenceMiterJigGeometry(params: ModelParams, model: FenceMiterJigModelDefinition) {
  return geometryOf((scope) => buildFenceMiterJig(scope, params, model, "use"));
}

/** Every printed part, flat on Z = 0 the way it prints. */
export function createFenceMiterJigPartGeometries(params: ModelParams, model: FenceMiterJigModelDefinition) {
  return [
    { key: "fit-gauge", label: "Fence fit gauge", quantity: 1, geometry: geometryOf((scope) => buildGauge(scope, params, model)) },
    { key: "jig", label: "Jig", quantity: 1, geometry: geometryOf((scope) => buildFenceMiterJig(scope, params, model, "print")) },
  ];
}

// ------------------------------------------------------------------- Preview

const TABLE: MaterialSpec = { color: { light: "#b9bec4", dark: "#565c64" }, roughness: 0.6, metalness: 0.3, opacity: 0.35, depthWrite: false };
const BLADE: MaterialSpec = { color: { light: "#9aa1a9", dark: "#a6adb5" }, roughness: 0.5, metalness: 0.2 };
const FENCE: MaterialSpec = { color: { light: "#8d949c", dark: "#7b828a" }, roughness: 0.55, metalness: 0.35, opacity: 0.55 };

export function createFenceMiterJigPreviewParts(params: ModelParams, model: FenceMiterJigModelDefinition): ScenePart[] {
  const g = model.geometry;
  const spec = getFenceMiterJigSpec(params, model);
  const frame = useFrame(spec);
  const angle = radians(spec.tilt);
  const point = -spec.face - g.bladeOffset;
  const prism = (outline: Vec2[], from: number, to: number, scope: CsgScope) => extrudeInFrame(scope, frame, outline, from, to);
  /** Everything on the waste side of the cut. */
  const waste: Vec2[] = [[point, 0], [point - 300 * Math.sin(angle), 300 * Math.cos(angle)], [point - 600, 300 * Math.cos(angle)], [point - 600, -1], [point, -1]];
  const stockTop = spec.faceHeight + 45;
  const boardEnd = g.stopDepth + spec.board;
  const cut = (outline: Vec2[], from: number, to: number) =>
    geometryOf((scope) => subtractAll(scope, prism(outline, from, to, scope), [prism(waste, from - 1, to + 1, scope)]));
  const blade = geometryOf((scope) => {
    const radius = g.bladeDiameter / 2;
    const below = radius - g.bladeReach;
    const up: Vec2 = [-Math.sin(angle), Math.cos(angle)];
    const out: Vec2 = [-Math.cos(angle), -Math.sin(angle)];
    const world = (a: number, b: number): [number, number, number] => [frame.u[0] * a, 0, b];
    const center = [point - up[0] * below, -up[1] * below];
    const disc: Frame = {
      origin: [frame.origin[0] + frame.u[0] * center[0], frame.origin[1] + spec.length * 0.55, center[1]],
      u: world(...up), v: [0, 1, 0], w: world(...out),
    };
    const outline = Array.from({ length: 120 }, (_, i): Vec2 => {
      const t = (i / 120) * 2 * Math.PI;
      const r = i % 3 === 0 ? radius : radius - 4;
      return [Math.cos(t) * r, Math.sin(t) * r];
    });
    return scope.track(extrudeInFrame(scope, disc, outline, 0.05, g.bladeKerf).trimByPlane([0, 0, 1], 0.05));
  });
  const screws = spec.screws.map((b, index) => ({
    key: `backer-screw-${index + 1}`,
    material: "metal",
    geometry: geometryOf((scope) => prism(
      Array.from({ length: 24 }, (_, i): Vec2 => [spec.screwA + 2 * Math.cos((i / 12) * Math.PI), b + 2 * Math.sin((i / 12) * Math.PI)]),
      0.5, Math.min(g.screwLength, boardEnd - 1), scope)),
  }));
  return [
    { key: "saw-table", material: TABLE, geometry: geometryOf((scope) => prism(rectangle(spec.left - 70, -4, spec.outer + 25, -0.1), -40, spec.length + 60, scope)) },
    { key: "rip-fence", material: FENCE, geometry: geometryOf((scope) => prism(rectangle(spec.clearance / 2, 1.5, spec.clearance / 2 + spec.fenceWidth, spec.fenceHeight), -40, spec.length + 60, scope)) },
    { key: "saw-blade", material: BLADE, geometry: blade },
    { key: "wood-backer", material: "wood", geometry: cut(rectangle(spec.left, 0, -spec.face, spec.faceHeight), g.stopDepth, boardEnd) },
    { key: "workpiece", material: "workpiece", geometry: cut(rectangle(-spec.face - spec.stock, 0, -spec.face, stockTop), boardEnd, Math.max(boardEnd + 40, spec.length - 15)) },
    ...screws,
  ];
}

export function getFenceMiterJigDimensions(params: ModelParams, model: FenceMiterJigModelDefinition): ModelDimensions {
  const spec = getFenceMiterJigSpec(params, model);
  return { length: spec.width, width: spec.length, height: spec.height };
}

export function updateFenceMiterJigGuide(mesh: THREE.Mesh, params: ModelParams, model: FenceMiterJigModelDefinition) {
  const { length, width, height } = getFenceMiterJigDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, 0, height / 2);
}

// -------------------------------------------------------------------- Limits

export function getFenceMiterJigParameterLimits(model: FenceMiterJigModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const g = model.geometry;
  const spec = getFenceMiterJigSpec(params, model);
  const spareWidth = spec.usable - spec.width;
  const roof = g.topGap + g.roofThickness;
  const cap = (max: number) => { limits.max = Math.min(limits.max, max); };
  if (key === "fenceWidth") cap(spec.fenceWidth + spareWidth);
  if (key === "stopProtrusion") cap(spec.stop + spareWidth);
  if (key === "faceThickness") cap(spec.face + spareWidth);
  if (key === "fenceHeight") cap(Math.min(spec.faceHeight - g.minimumClampHeight, spec.usable - spec.handleHeight) - roof);
  if (key === "faceHeight") {
    limits.min = Math.max(limits.min, spec.roofTop + g.minimumClampHeight);
    cap(spec.usable);
  }
  if (key === "handleHeight") cap(spec.usable - spec.roofTop);
  if (key === "length") cap(spec.usable);
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

// -------------------------------------------------------------- Status/audit

export function getFenceMiterJigStatusItems(params: ModelParams, unit: LengthUnit, model: FenceMiterJigModelDefinition) {
  const spec = getFenceMiterJigSpec(params, model);
  return [
    `Fence ${formatLength(spec.fenceWidth, unit)} × ${formatLength(spec.fenceHeight, unit)}`,
    `Face ${formatLength(spec.faceHeight, unit)}`,
    `Fit ${spec.clearance.toFixed(2)} mm`,
    `${spec.tilt.toFixed(0)}° tilt = ${spec.tilt.toFixed(0)}° point`,
  ];
}

export function getFenceMiterJigAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: FenceMiterJigModelDefinition): AuditItem {
  const spec = getFenceMiterJigSpec(params, model);
  const g = model.geometry;
  const f = (value: number) => formatLength(value, unit);
  const item = (ok: boolean, value: string): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "fenceFit":
      return item(spec.clearance >= 0.2, `${spec.channelWidth.toFixed(2)} mm channel on a ${spec.fenceWidth.toFixed(2)} mm fence · ${spec.clearance.toFixed(2)} mm total play`);
    case "ridesTable":
      return item(true, `${f(g.topGap)} of air above the fence · the jig slides on the table`);
    case "bladePath": {
      const top = g.bladeReach * Math.cos(radians(spec.tilt));
      return item(g.stopStart > g.bladeReach, `Blade tops out ${f(top)} up at this tilt, ${f(g.bladeReach)} upright · plastic stop starts at ${f(g.stopStart)}`);
    }
    case "screwClearance": {
      const lowest = Math.min(...spec.screws) - g.screwHead / 2;
      return item(lowest > g.bladeReach + 10, `Lowest screw ${f(lowest - g.bladeReach)} above the highest the blade can reach`);
    }
    case "stockReach":
      return item(spec.stock <= spec.maxStock, spec.stock <= spec.maxStock
        ? `${f(spec.stock)} board at ${spec.tilt.toFixed(0)}° · cut is ${f(spec.cutHeight)} tall · up to about ${f(spec.maxStock)} thick`
        : `A 10 in blade gets through about ${f(spec.maxStock)} at ${spec.tilt.toFixed(0)}° · use a thinner board`);
    case "backer":
      return item(spec.stop >= spec.stock, spec.stop >= spec.stock
        ? `${f(spec.board)} wood board, ${f(spec.stop)} wide · backs the whole ${f(spec.stock)} board`
        : `${f(spec.stop)} backer is narrower than the ${f(spec.stock)} board · widen the stop to prevent tear-out`);
    case "clampRoom":
      return item(spec.clampHeight >= g.minimumClampHeight - 1e-6, `${f(spec.clampHeight)} of face above the roof`);
    case "handle":
      return item(spec.handleHeight >= 85, `${f(spec.handleHeight)} tall · center ${f(spec.handleCenter + spec.face)} from the face`);
    case "bedFit":
      return item(spec.fitsBed, `${f(spec.width)} × ${f(spec.height)} on the bed, ${f(spec.length)} tall`);
    case "fitGauge":
      return item(true, `${g.gaugeClearances.map((c) => c.toFixed(1)).join(" / ")} mm steps, marked in hundredths`);
    case "printOrientation":
      return item(true, "Standing on the operator's end · no supports");
    default:
      return item(false, "Unsupported audit check");
  }
}
