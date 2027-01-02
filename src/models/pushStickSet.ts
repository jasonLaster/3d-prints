import type { CrossSection, Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { formatLength } from "../units";
import { extrudeInFrame, getCsg, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { MaterialSpec, ScenePart } from "./definition";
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

// Four flat table-saw push sticks (1/8, 1/4, 1/2 and 1 in thick by default), each
// the same thickness all the way up so the whole stick fits between the blade
// and the fence. Each is a long, low body that tapers to a point at the toe,
// with a solid post handle at the heel: it leans a little toward the toe, pinches
// at the waist and flares into a flat-topped pommel that fills the palm. The sole is a separate TPU foot with
// a heel hook; it presses into the stick sideways through puzzle dovetails, so a
// chewed foot is swapped without tools. Honeycomb or round cutouts save plastic,
// and the faces' edges can be rounded over for the hand. A low slotted rack holds
// the sticks standing on their soles, long side horizontal.
//
// Stick coordinates (mm), as printed: X along the stick (toe at 0, heel at L),
// Y up from the sole (the hook reaches below 0), Z through the thickness.
// Rack and preview coordinates: base on Z = 0, slots run along X (open at both
// ends) and are stacked along Y.

export type PushStickSetModelDefinition = ModelConfig & {
  viewer: "push-stick-set-v1";
  geometry: {
    bedSize: number;
    bedMargin: number;
    /** Post width across the waist. */
    handleWidth: number;
    /** How far the pommel reaches past the waist toward the toe. */
    pommelFlare: number;
    /** How far each side of the post curves in at the waist. */
    waistSag: number;
    /** Length of the toe taper, from the point up to the full body height. */
    toeTaper: number;
    /** Fillet where the handle meets the body. */
    crotchRadius: number;
    hangHoleDiameter: number;
    /** A fist needs about this much straight grip. */
    minimumGrip: number;
    cornerRadius: number;
    toeChamfer: number;
    hookLength: number;
    tabNeck: number;
    tabWidth: number;
    tabDepth: number;
    tabInset: number;
    tabSpacing: number;
    minimumWall: number;
    /** Solid border kept around the outline, sockets, label and hang hole. */
    cutoutRim: number;
    /** Narrowest plastic between two cutouts. */
    cutoutWeb: number;
    /** Frame left around large windows, at the rim, sockets, label and hang hole. */
    windowFrame: number;
    windowCorner: number;
    /** How far the toe sticks out past the front of the rack. */
    frontOverhang: number;
    /** Rack end kept clear of the heel hook. */
    rearMargin: number;
    caddyWall: number;
    /** Plastic under the hook, which hangs past the rack's end below the slot floor. */
    caddyFloor: number;
    caddyDivider: number;
    caddyCorner: number;
    slotLeadIn: number;
    baseMargin: number;
    baseThickness: number;
    baseCorner: number;
    mountHoleDiameter: number;
    couponClearances: number[];
    couponPitch: number;
  };
};

const EPSILON = 1e-6;
const INCH = 25.4;
/** Body above the sockets: a 5 mm engraved size with 2 mm above and below. */
const LABEL_ROOM = 9;
const PLAN: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };

export const STICKS = [
  { key: "thin", param: "thinThickness", name: "Thin" },
  { key: "medium", param: "mediumThickness", name: "Medium" },
  { key: "thick", param: "thickThickness", name: "Thick" },
  { key: "extra", param: "extraThickness", name: "Extra thick" },
] as const;

export const CUTOUT = { none: 0, hexagons: 1, circles: 2, windows: 3 } as const;

/** "1/8" or "1" for sizes on a 1/16 in grid, whole millimeters otherwise. Engraved on the stick. */
export function getThicknessLabel(thickness: number) {
  const sixteenths = Math.round((thickness / INCH) * 16);
  if (sixteenths > 0 && sixteenths % 16 === 0 && Math.abs((sixteenths / 16) * INCH - thickness) < 0.05) return String(sixteenths / 16);
  if (sixteenths > 0 && sixteenths < 16 && Math.abs((sixteenths / 16) * INCH - thickness) < 0.05) {
    let [top, bottom] = [sixteenths, 16];
    while (top % 2 === 0) [top, bottom] = [top / 2, bottom / 2];
    return `${top}/${bottom}`;
  }
  return String(Math.round(thickness));
}

export type PushStickSetSpec = ReturnType<typeof getPushStickSetSpec>;

export function getPushStickSetSpec(params: ModelParams, { geometry: g }: PushStickSetModelDefinition) {
  const length = getParam(params, "stickLength");
  const bodyHeight = getParam(params, "bodyHeight");
  const handleHeight = getParam(params, "handleHeight");
  const handleLean = getParam(params, "handleLean");
  const footHeight = getParam(params, "footHeight");
  const hookDepth = getParam(params, "hookDepth");
  const footClearance = getParam(params, "footClearance");
  const caddyDepth = getParam(params, "caddyDepth");
  const slotClearance = getParam(params, "slotClearance");
  const cutouts = Math.round(getParam(params, "cutouts"));
  const cutoutSize = getParam(params, "cutoutSize");
  const edgeRound = getParam(params, "edgeRound");
  const sticks = STICKS.map((stick) => {
    const thickness = getParam(params, stick.param);
    // Leave a flat band through the middle of each edge, at least 0.6 mm.
    const round = Math.max(0, Math.min(edgeRound, thickness / 2 - 0.3));
    return { ...stick, thickness, label: getThicknessLabel(thickness), round };
  });

  // Dovetail tabs along the foot, evenly spaced between the insets.
  const span = length - 2 * g.tabInset;
  const tabCount = Math.max(2, Math.floor(span / g.tabSpacing + EPSILON) + 1);
  const tabStations = Array.from({ length: tabCount }, (_, i) => g.tabInset + (span * i) / (tabCount - 1));
  const socketTop = footHeight + g.tabDepth + footClearance;

  // Handle: a post at the heel. Its back edge rises from the heel and leans
  // toward the toe by the lean angle; the front edge flares into the pommel.
  const lean = (handleLean * Math.PI) / 180;
  const rise = handleHeight - bodyHeight;
  // The pommel flares mostly forward and a little back, like an axe handle's knob.
  const backFlare = g.pommelFlare * 0.4;
  const rearTop: Vec2 = [Math.min(length, length - rise * Math.tan(lean) + backFlare), handleHeight];
  const frontTop: Vec2 = [rearTop[0] - g.handleWidth - g.pommelFlare - backFlare, handleHeight];
  const frontBase: Vec2 = [length - g.handleWidth, bodyHeight];
  const top: Vec2 = [(rearTop[0] + frontTop[0]) / 2, handleHeight];
  // Grip along the back edge, above the crotch fillet.
  const grip = (rise - g.crotchRadius) / Math.cos(lean);
  const hangHole: Vec2 = [top[0], handleHeight - g.hangHoleDiameter / 2 - 8];

  // The toe tapers from just above the first socket up to the full body.
  const toeHeight = Math.min(bodyHeight, socketTop + g.minimumWall);
  const taper = Math.min(g.toeTaper, length / 2);
  const bodyTopAt = (x: number) => {
    if (x >= taper) return bodyHeight;
    const t = 1 - Math.max(0, x) / taper;
    return toeHeight + (bodyHeight - toeHeight) * (1 - t * t);
  };

  // The label sits on the flat body just behind the taper, above the sockets.
  const labelY = (socketTop + bodyHeight) / 2;
  const labelX = taper + 12;

  // Rack: one open-ended slot per stick, standing on its sole. The toe
  // overhangs the front and the hook hangs past the back, below the slot floor.
  const rackLength = length - g.frontOverhang - g.hookLength - g.rearMargin;
  const slotFloor = hookDepth + g.caddyFloor;
  const widths = sticks.map(({ thickness }) => thickness + 2 * slotClearance);
  const caddyWidth = widths.reduce((sum, w) => sum + w, 0) + 2 * g.caddyWall + (widths.length - 1) * g.caddyDivider;
  const caddyHeight = slotFloor + caddyDepth;
  const baseLength = rackLength;
  const baseWidth = caddyWidth + 2 * g.baseMargin;
  // Y of each opening's near side, with the rack centered on the origin.
  const openings: { y: number; width: number }[] = [];
  let y = -caddyWidth / 2 + g.caddyWall;
  for (const width of widths) {
    openings.push({ y, width });
    y += width + g.caddyDivider;
  }
  // Stick X of the rack's front end.
  const stickX0 = -rackLength / 2 - g.frontOverhang;

  const usable = g.bedSize - 2 * g.bedMargin;
  const printedStickHeight = handleHeight + hookDepth;
  return {
    length,
    bodyHeight,
    handleHeight,
    handleLean,
    footHeight,
    hookDepth,
    hookLength: g.hookLength,
    footClearance,
    caddyDepth,
    slotClearance,
    sticks,
    cutouts,
    cutoutSize,
    edgeRound,
    tabStations,
    socketTop,
    handle: { top, rearTop, frontTop, frontBase, grip, hangHole },
    toeHeight,
    taper,
    bodyTopAt,
    /** Lowest body top over the rack, which caps the slot depth. */
    rackClearHeight: bodyTopAt(g.frontOverhang),
    labelX,
    labelY,
    rackLength,
    slotFloor,
    openings,
    stickX0,
    caddyWidth,
    caddyHeight,
    baseLength,
    baseWidth,
    usable,
    printedStickHeight,
    stickFitsBed: length <= usable + EPSILON && printedStickHeight <= usable + EPSILON,
    caddyFitsBed: baseLength <= usable + EPSILON && baseWidth <= usable + EPSILON,
  };
}

// ---------------------------------------------------------------- 2D outlines

const rectangle = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Quadratic Bézier from a to b through control c, without the start point. */
function bezier(a: Vec2, c: Vec2, b: Vec2, segments = 24): Vec2[] {
  return Array.from({ length: segments }, (_, i) => {
    const t = (i + 1) / segments;
    const u = 1 - t;
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
  });
}

/** A tab, or with `grow` its socket. The neck sits on the foot's top edge. */
function tabOutline(spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"], x: number, below: number): Vec2[] {
  const top = spec.footHeight + g.tabDepth;
  const flank = (g.tabWidth - g.tabNeck) / 2 / g.tabDepth;
  const bottom = spec.footHeight - below;
  const half = (yy: number) => g.tabNeck / 2 + (yy - spec.footHeight) * flank;
  return [[x - half(bottom), bottom], [x + half(bottom), bottom], [x + g.tabWidth / 2, top], [x - g.tabWidth / 2, top]];
}

function socketSection(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"], x: number, clearance: number) {
  const { CrossSection } = getCsg();
  // Extend the trapezoid below the foot line so the cut opens cleanly.
  const shape = scope.track(new CrossSection([tabOutline(spec, g, x, 2)]));
  return clearance > EPSILON ? scope.track(shape.offset(clearance, "Miter", 4)) : shape;
}

function circle([cx, cy]: Vec2, radius: number, segments = 48): Vec2[] {
  return Array.from({ length: segments }, (_, i) => {
    const a = (2 * Math.PI * i) / segments;
    return [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius];
  });
}

function stickOutline(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"]) {
  const { CrossSection } = getCsg();
  const { length: L, footHeight: fh, bodyHeight: S, handle, taper } = spec;
  const heelTop: Vec2 = [L, S];
  const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // Both post edges bow inward: the back at the waist, the front so the pommel flares.
  const rearMid = mid(heelTop, handle.rearTop);
  const rearControl: Vec2 = [rearMid[0] - 2 * g.waistSag - g.pommelFlare * 0.4, rearMid[1]];
  const frontMid = mid(handle.frontBase, handle.frontTop);
  const frontControl: Vec2 = [frontMid[0] + 2 * g.waistSag + g.pommelFlare / 2, frontMid[1]];
  const toe = Array.from({ length: 24 }, (_, i): Vec2 => {
    const x = taper * (1 - (i + 1) / 24);
    return [x, spec.bodyTopAt(x)];
  });
  const outline: Vec2[] = [
    [0, fh],
    [L, fh],
    heelTop,
    ...bezier(heelTop, rearControl, handle.rearTop),
    handle.frontTop,
    ...bezier(handle.frontTop, frontControl, handle.frontBase),
    [taper, S],
    ...toe,
  ];
  const raw = scope.track(new CrossSection([outline]));
  // Fillet the crotch, then round the pommel and toe.
  const closed = scope.track(scope.track(raw.offset(g.crotchRadius, "Round", 2, 64)).offset(-g.crotchRadius, "Round", 2, 64));
  const clipped = scope.track(closed.intersect(scope.track(new CrossSection([rectangle(0, fh, L, spec.handleHeight)]))));
  const body = scope.track(scope.track(clipped.offset(-g.cornerRadius, "Round", 2, 48)).offset(g.cornerRadius, "Round", 2, 48));
  // Square the bottom corners again so the foot meets the stick flush.
  const bottom = scope.track(new CrossSection([rectangle(0, fh, L, fh + g.cornerRadius + 0.01)]));
  return scope.track(body.add(bottom));
}

/** Label box, centered on the engraving, for keeping cutouts clear of it. */
function labelBox(spec: PushStickSetSpec, margin: number): Vec2[] {
  const chars = Math.max(...spec.sticks.map(({ label }) => label.length));
  const half = (chars * 2.8 + (chars - 1) * 1.4) / 2 + margin;
  return rectangle(spec.labelX - half, spec.labelY - 2.5 - margin, spec.labelX + half, spec.labelY + 2.5 + margin);
}

/** Pointy-top hexagon: flat sides left and right, so rows of them tile in a honeycomb. */
function hexagon([cx, cy]: Vec2, acrossFlats: number): Vec2[] {
  const r = acrossFlats / Math.sqrt(3);
  return Array.from({ length: 6 }, (_, i) => [cx + r * Math.cos(Math.PI / 6 + (Math.PI / 3) * i), cy + r * Math.sin(Math.PI / 6 + (Math.PI / 3) * i)]);
}

/**
 * Whole cutouts that fit inside the outline, clear of the rim, sockets, label and
 * hang hole. Flat-topped hexagons (or circles) on a honeycomb grid, so every web
 * between neighbors is the same width. One row is centered on the body band.
 */
const cutoutCache = new Map<string, { centers: Vec2[]; shapes: Vec2[][] }>();

export function cutoutCenters(spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"]): { centers: Vec2[]; shapes: Vec2[][] } {
  if (spec.cutouts === CUTOUT.none) return { centers: [], shapes: [] };
  const { sticks: _sticks, bodyTopAt: _bodyTopAt, ...shape } = spec;
  const key = JSON.stringify([shape, g]);
  const cached = cutoutCache.get(key);
  if (cached) return cached;
  const result = withCsg((_csg, scope) => {
    const { CrossSection } = getCsg();
    const rim = g.cutoutRim;
    const keepOut = [
      ...spec.tabStations.map((x) => scope.track(socketSection(scope, spec, g, x, spec.footClearance).offset(rim, "Round", 2, 32))),
      scope.track(new CrossSection([labelBox(spec, rim / 2)])),
      scope.track(new CrossSection([circle(spec.handle.hangHole, g.hangHoleDiameter / 2 + rim)])),
    ];
    const inner = scope.track(stickOutline(scope, spec, g).offset(-rim, "Round", 2, 48));
    const region = scope.track(CrossSection.difference([inner, ...keepOut]));
    if (spec.cutouts === CUTOUT.windows) {
      // A few large openings: the outline and keep-outs grown to the frame width, corners rounded.
      const frame = g.windowFrame;
      const wide = [
        ...spec.tabStations.map((x) => scope.track(socketSection(scope, spec, g, x, spec.footClearance).offset(frame, "Round", 2, 32))),
        scope.track(new CrossSection([labelBox(spec, frame / 2)])),
        scope.track(new CrossSection([circle(spec.handle.hangHole, g.hangHoleDiameter / 2 + frame)])),
      ];
      const open = scope.track(CrossSection.difference([scope.track(stickOutline(scope, spec, g).offset(-frame, "Round", 2, 48)), ...wide]));
      const c = g.windowCorner;
      const rounded = scope.track(scope.track(scope.track(open.offset(-c, "Round", 2, 48)).offset(c, "Round", 2, 48)).simplify(0.01));
      // Drop slivers too small to matter.
      const shapes = rounded.decompose().map((piece) => scope.track(piece)).filter((piece) => piece.area() > 40).flatMap((piece) => piece.toPolygons());
      return { centers: shapes.map((poly) => poly[0]), shapes };
    }
    const size = spec.cutoutSize;
    const pitch = size + g.cutoutWeb;
    // One regular grid over the whole face: rows pitch·√3/2 apart, alternate
    // rows offset half a pitch, so every web is the same width. A row sits on
    // the middle of the body band and a column on the stick's midpoint.
    const rowStep = (pitch * Math.sqrt(3)) / 2;
    const y0 = (spec.footHeight + spec.bodyHeight) / 2;
    const x0 = spec.length / 2;
    const cellArea = spec.cutouts === CUTOUT.circles ? (Math.PI * size * size) / 4 : (Math.sqrt(3) / 2) * size * size;
    const centers: Vec2[] = [];
    const shapes: Vec2[][] = [];
    const rows = Math.ceil(spec.handleHeight / rowStep) + 1;
    const cols = Math.ceil(spec.length / pitch) + 1;
    for (let row = -rows; row <= rows; row += 1) {
      const y = y0 + row * rowStep;
      if (y < spec.footHeight - size || y > spec.handleHeight + size) continue;
      for (let col = -cols; col <= cols; col += 1) {
        const x = x0 + (col + (Math.abs(row) % 2) / 2) * pitch;
        if (x < -size || x > spec.length + size) continue;
        const cell = scope.track(new CrossSection([spec.cutouts === CUTOUT.circles ? circle([x, y], size / 2, 32) : hexagon([x, y], size)]));
        if (spec.cutouts === CUTOUT.circles) {
          // Circles stay whole; a clipped circle reads as a mistake.
          if (scope.track(cell.subtract(region)).area() < 1e-3) {
            centers.push([x, y]);
            shapes.push(...cell.toPolygons());
          }
          continue;
        }
        // Hexagons are clipped to the border like a cut honeycomb. Round the cut
        // corners and drop pieces too small or thin to print cleanly.
        const clipped = scope.track(cell.intersect(region));
        if (clipped.area() < 0.2 * cellArea) continue;
        const c = g.cutoutWeb / 2;
        const clean = scope.track(scope.track(scope.track(clipped.offset(-c, "Round", 2, 24)).offset(c, "Round", 2, 24)).simplify(0.01));
        // Keep each piece only if it is a good share of a cell and at least 3 mm across.
        const pieces = clean
          .decompose()
          .map((piece) => scope.track(piece))
          .filter((piece) => piece.area() >= 0.35 * cellArea && !scope.track(piece.offset(-1.5, "Round", 2, 12)).isEmpty());
        if (pieces.length === 0) continue;
        centers.push([x, y]);
        shapes.push(...pieces.flatMap((piece) => piece.toPolygons()));
      }
    }
    return { centers, shapes };
  });
  if (cutoutCache.size > 32) cutoutCache.clear();
  cutoutCache.set(key, result);
  return result;
}

/** The stick's face: outline less the hang hole, whose edge the roundover softens. */
function stickFace(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"]) {
  const { CrossSection } = getCsg();
  const hang = scope.track(new CrossSection([circle(spec.handle.hangHole, g.hangHoleDiameter / 2)]));
  return scope.track(stickOutline(scope, spec, g).subtract(hang));
}

function footSection(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"]) {
  const { CrossSection } = getCsg();
  const { length: L, footHeight: fh, hookDepth: hd, hookLength: hl } = spec;
  const c = g.toeChamfer;
  const strip: Vec2[] = [[c, 0], [L - hl, 0], [L - hl, -hd], [L, -hd], [L, fh], [0, fh], [0, c]];
  // Tabs overlap the strip a little so the union is one solid.
  const tabs = spec.tabStations.map((x) => tabOutline(spec, g, x, 0.5));
  return scope.track(CrossSection.union([strip, ...tabs]));
}

// -------------------------------------------------------------------- Solids

function extrude(scope: CsgScope, section: CrossSection, thickness: number): Manifold {
  const { Manifold } = getCsg();
  return scope.track(Manifold.extrude(section, thickness));
}

/**
 * Round the face edges over with radius r: stacked slabs, each the face inset by
 * the quarter-circle at its height (about 0.25 mm per slab, near the layer
 * height). The bottom edge stays square so the foot meets it flush, and the
 * sockets are cut afterward at full size.
 */
function roundedFace(scope: CsgScope, spec: PushStickSetSpec, face: CrossSection, thickness: number, r: number): Manifold {
  if (r < 0.05) return extrude(scope, face, thickness);
  const { CrossSection } = getCsg();
  const { length: L, footHeight: fh } = spec;
  // Extend below the sole line before insetting, then trim back, so the bottom edge stays full.
  const extended = scope.track(face.add(scope.track(new CrossSection([rectangle(0, fh - r - 1, L, fh + 0.5)]))));
  const keep = scope.track(new CrossSection([rectangle(-1, fh, L + 1, spec.handleHeight + 1)]));
  const steps = Math.min(10, Math.max(2, Math.ceil(r / 0.25)));
  const slabs: Manifold[] = [];
  for (let i = 0; i < steps; i += 1) {
    const z0 = (r * i) / steps;
    const z1 = (r * (i + 1)) / steps;
    const rise = r - (z0 + z1) / 2;
    const inset = r - Math.sqrt(Math.max(0, r * r - rise * rise));
    // Simplify so near-collinear offset points do not leave sliver triangles.
    const slab = scope.track(scope.track(scope.track(extended.offset(-inset, "Round", 2, 48)).intersect(keep)).simplify(0.005));
    slabs.push(scope.track(extrude(scope, slab, z1 - z0).translate(0, 0, z0)));
    slabs.push(scope.track(extrude(scope, slab, z1 - z0).translate(0, 0, thickness - z1)));
  }
  slabs.push(scope.track(extrude(scope, face, thickness - 2 * r).translate(0, 0, r)));
  return unionAll(scope, slabs);
}

function buildStick(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"], index: number, shapes: Vec2[][]) {
  const { Manifold } = getCsg();
  const { thickness, label, round } = spec.sticks[index];
  const body = roundedFace(scope, spec, stickFace(scope, spec, g), thickness, round);
  // Cutouts and sockets go straight through with square edges, so the webs keep
  // their full width on both faces.
  const through = (section: CrossSection) => scope.track(Manifold.extrude(section, thickness + 2).translate(0, 0, -1));
  const sockets = spec.tabStations.map((x) => through(socketSection(scope, spec, g, x, spec.footClearance)));
  const cutters = shapes.length ? [through(scope.track(new (getCsg().CrossSection)(shapes)))] : [];
  return subtractAll(scope, body, [...sockets, ...cutters, ...engrave(scope, label, spec.labelX, spec.labelY, thickness)]);
}

function buildFoot(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"], index: number) {
  return extrude(scope, footSection(scope, spec, g), spec.sticks[index].thickness);
}

function roundedRectangle(scope: CsgScope, length: number, width: number, radius: number) {
  const { CrossSection } = getCsg();
  const square = scope.track(new CrossSection([rectangle(-length / 2, -width / 2, length / 2, width / 2)]));
  return scope.track(scope.track(square.offset(-radius, "Round", 2, 48)).offset(radius, "Round", 2, 48));
}

function buildCaddy(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"]) {
  const base = extrude(scope, roundedRectangle(scope, spec.baseLength, spec.baseWidth, g.baseCorner), g.baseThickness);
  const block = extrude(scope, roundedRectangle(scope, spec.rackLength, spec.caddyWidth, g.caddyCorner), spec.caddyHeight);
  const top = spec.caddyHeight;
  const x = spec.rackLength / 2 + 1;
  const cutters = spec.openings.flatMap(({ y, width }) => {
    const outline = (grow: number) => rectangle(-x, y - grow, x, y + width + grow);
    return [
      extrudeInFrame(scope, PLAN, outline(0), spec.slotFloor, top + 1),
      // Lead-in chamfer along the mouth.
      hullInFrame(scope, PLAN, [{ outline: outline(0), w: top - g.slotLeadIn }, { outline: outline(g.slotLeadIn), w: top }]),
      extrudeInFrame(scope, PLAN, outline(g.slotLeadIn), top, top + 1),
    ];
  });
  // One screw hole in each side flange, at opposite ends.
  const holeX = spec.rackLength / 2 - g.baseCorner - g.mountHoleDiameter;
  const holeY = (spec.caddyWidth + spec.baseWidth) / 4;
  const holes = [[-holeX, -holeY], [holeX, holeY]].map(([hx, hy]) =>
    scope.track(getCsg().Manifold.cylinder(g.baseThickness + 2, g.mountHoleDiameter / 2, g.mountHoleDiameter / 2, 48).translate(hx, hy, -1)),
  );
  return subtractAll(scope, unionAll(scope, [base, block]), [...cutters, ...holes]);
}

function buildCoupon(scope: CsgScope, spec: PushStickSetSpec, g: PushStickSetModelDefinition["geometry"]) {
  const { CrossSection } = getCsg();
  const { couponClearances: clearances, couponPitch: pitch } = g;
  const length = pitch * clearances.length;
  const markY = spec.socketTop + g.minimumWall + 2.5;
  const height = markY + 2.5 + g.minimumWall;
  const thickness = spec.sticks[0].thickness;
  const bar = scope.track(new CrossSection([rectangle(0, spec.footHeight, length, height)]));
  const stations = clearances.map((_, i) => pitch * (i + 0.5));
  const section = scope.track(CrossSection.difference([bar, ...stations.map((x, i) => socketSection(scope, spec, g, x, clearances[i]))]));
  const marks = stations.flatMap((x, i) => engrave(scope, String(Math.round(clearances[i] * 100)).padStart(2, "0"), x, markY, thickness));
  return subtractAll(scope, extrude(scope, section, thickness), marks);
}

// ---------------------------------------------------------------- Geometries

const geometryOf = (build: (scope: CsgScope) => Manifold) => withCsg((_csg, scope) => manifoldToGeometry(build(scope)));

export function createPushStickGeometry(params: ModelParams, model: PushStickSetModelDefinition, index: number) {
  const spec = getPushStickSetSpec(params, model);
  const { shapes } = cutoutCenters(spec, model.geometry);
  return geometryOf((scope) => buildStick(scope, spec, model.geometry, index, shapes));
}

export function createPushStickFootGeometry(params: ModelParams, model: PushStickSetModelDefinition, index: number) {
  const spec = getPushStickSetSpec(params, model);
  return geometryOf((scope) => buildFoot(scope, spec, model.geometry, index));
}

/** The rack, base on Z = 0 and centered. This is the viewer's main body. */
export function createPushStickCaddyGeometry(params: ModelParams, model: PushStickSetModelDefinition) {
  const spec = getPushStickSetSpec(params, model);
  return geometryOf((scope) => buildCaddy(scope, spec, model.geometry));
}

export function createPushStickCouponGeometry(params: ModelParams, model: PushStickSetModelDefinition) {
  const spec = getPushStickSetSpec(params, model);
  return geometryOf((scope) => buildCoupon(scope, spec, model.geometry));
}

export type PushStickSetPart = { key: string; label: string; quantity: number; geometry: THREE.BufferGeometry };

/** Every printed part, flat on Z = 0 the way it prints. */
export function createPushStickSetPartGeometries(params: ModelParams, model: PushStickSetModelDefinition): PushStickSetPart[] {
  const spec = getPushStickSetSpec(params, model);
  const flat = (geometry: THREE.BufferGeometry) => geometry.translate(0, spec.hookDepth, 0);
  return [
    ...spec.sticks.map(({ key, label }, index) => ({
      key: `stick-${key}`,
      label: `${label} push stick (PLA)`,
      quantity: 1,
      geometry: flat(createPushStickGeometry(params, model, index)),
    })),
    ...spec.sticks.map(({ key, label }, index) => ({
      key: `foot-${key}`,
      label: `${label} replaceable foot (TPU)`,
      quantity: 1,
      geometry: flat(createPushStickFootGeometry(params, model, index)),
    })),
    { key: "caddy", label: "Slotted rack (PLA)", quantity: 1, geometry: createPushStickCaddyGeometry(params, model) },
    {
      key: "fit-coupon",
      label: `Foot fit coupon (${model.geometry.couponClearances.map((c) => c.toFixed(2)).join(" / ")} mm)`,
      quantity: 1,
      geometry: createPushStickCouponGeometry(params, model),
    },
  ];
}

// ------------------------------------------------------------------- Preview

/** Stand a stick (as printed) on its sole in its rack slot, toe toward -X. */
function standInSlot(geometry: THREE.BufferGeometry, spec: PushStickSetSpec, index: number) {
  const { y, width } = spec.openings[index];
  const thickness = spec.sticks[index].thickness;
  // Stick X → along the slot, stick Y → up, stick Z → across it (reversed, so a rotation, not a mirror).
  const matrix = new THREE.Matrix4().set(
    1, 0, 0, spec.stickX0,
    0, 0, -1, y + (width + thickness) / 2,
    0, 1, 0, spec.slotFloor,
    0, 0, 0, 1,
  );
  return geometry.applyMatrix4(matrix);
}

export const TPU_MATERIAL: MaterialSpec = { color: { light: "#2d2f33", dark: "#3a3d42" }, roughness: 0.9, metalness: 0 };

export function createPushStickSetPreviewParts(params: ModelParams, model: PushStickSetModelDefinition): ScenePart[] {
  const spec = getPushStickSetSpec(params, model);
  return spec.sticks.flatMap(({ key }, index) => [
    { key: `stick-${key}`, material: "stick", geometry: standInSlot(createPushStickGeometry(params, model, index), spec, index) },
    { key: `foot-${key}`, material: TPU_MATERIAL, geometry: standInSlot(createPushStickFootGeometry(params, model, index), spec, index) },
  ]);
}

/** Where a point on a stick, given in stick coordinates, is in the preview. */
export function getPushStickPreviewPoint(params: ModelParams, model: PushStickSetModelDefinition, index: number, [x, y, z]: [number, number, number]): [number, number, number] {
  const spec = getPushStickSetSpec(params, model);
  const { y: slotY, width } = spec.openings[index];
  return [spec.stickX0 + x, slotY + (width + spec.sticks[index].thickness) / 2 - z, spec.slotFloor + y];
}

export function getPushStickSetDimensions(params: ModelParams, model: PushStickSetModelDefinition): ModelDimensions {
  const spec = getPushStickSetSpec(params, model);
  return {
    length: spec.length,
    width: spec.baseWidth,
    height: spec.slotFloor + spec.handleHeight,
  };
}

export function updatePushStickSetGuide(mesh: THREE.Mesh, params: ModelParams, model: PushStickSetModelDefinition) {
  const spec = getPushStickSetSpec(params, model);
  const { length, width, height } = getPushStickSetDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(spec.stickX0 + length / 2, 0, height / 2);
}

// -------------------------------------------------------------------- Limits

export function getPushStickSetParameterLimits(model: PushStickSetModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const g = model.geometry;
  const usable = g.bedSize - 2 * g.bedMargin;
  const value = (k: string) => getParam(params, k);
  if (key === "stickLength") {
    limits.max = Math.min(limits.max, usable);
  } else if (key === "handleHeight") {
    limits.min = Math.max(limits.min, value("bodyHeight") + g.handleWidth + g.crotchRadius + 30);
    limits.max = Math.min(limits.max, usable - value("hookDepth"));
  } else if (key === "bodyHeight") {
    limits.min = Math.max(limits.min, value("footHeight") + g.tabDepth + value("footClearance") + LABEL_ROOM);
    limits.max = Math.min(limits.max, value("handleHeight") - g.handleWidth - g.crotchRadius - 30);
  } else if (key === "footHeight") {
    limits.max = Math.min(limits.max, value("bodyHeight") - g.tabDepth - value("footClearance") - LABEL_ROOM);
  } else if (key === "caddyDepth") {
    limits.max = Math.min(limits.max, Math.floor(getPushStickSetSpec(params, model).rackClearHeight - 2));
  }
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

// -------------------------------------------------------------- Status/audit

export function getPushStickSetStatusItems(params: ModelParams, unit: LengthUnit, model: PushStickSetModelDefinition) {
  const spec = getPushStickSetSpec(params, model);
  return [
    `Sticks ${spec.sticks.map(({ thickness }) => formatLength(thickness, unit)).join(" / ")}`,
    `Length ${formatLength(spec.length, unit)}`,
    `Hook ${formatLength(spec.hookDepth, unit)}`,
    `Foot fit ${spec.footClearance.toFixed(2)} mm`,
  ];
}

export function getPushStickSetAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: PushStickSetModelDefinition): AuditItem {
  const spec = getPushStickSetSpec(params, model);
  const g = model.geometry;
  const f = (value: number) => formatLength(value, unit);
  const pass = (value: string): AuditItem => ({ label: check.label, value, status: "pass" });
  const warn = (value: string): AuditItem => ({ label: check.label, value, status: "warn" });
  switch (check.key) {
    case "stickThickness": {
      const order = spec.sticks.every((stick, i) => i === 0 || stick.thickness > spec.sticks[i - 1].thickness);
      const text = spec.sticks.map(({ thickness, label }) => `${label} (${f(thickness)})`).join(" · ");
      return order ? pass(`${text} · stick and foot the same thickness`) : warn(`${text} · sizes are not in order`);
    }
    case "stickProfile":
      return pass(`${f(spec.length)} long · ${f(spec.bodyHeight)} body · ${f(spec.handleHeight)} to the handle top`);
    case "handle":
      return spec.handle.grip >= g.minimumGrip - EPSILON
        ? pass(`${f(spec.handle.grip)} grip · ${f(g.handleWidth)} waist · ${f(g.handleWidth + g.pommelFlare)} pommel · leans ${spec.handleLean.toFixed(0)}° toward the toe`)
        : warn(`${f(spec.handle.grip)} grip · under the ${f(g.minimumGrip)} a fist needs; raise the handle`);
    case "heelHook":
      return pass(`${f(spec.hookDepth)} deep × ${f(g.hookLength)} long · pushes stock at least ${f(spec.hookDepth)} thick`);
    case "footJoint":
      return pass(
        `${spec.tabStations.length} dovetail tabs · ${f(g.tabNeck)} neck → ${f(g.tabWidth)} × ${f(g.tabDepth)} · ${spec.footClearance.toFixed(2)} mm per side`,
      );
    case "socketWall": {
      const wall = spec.bodyHeight - spec.socketTop;
      return wall >= LABEL_ROOM - EPSILON
        ? pass(`${f(wall)} of body above the sockets`)
        : warn(`${f(wall)} above the sockets · raise the body`);
    }
    case "caddySlots":
      return pass(`${spec.openings.length} open-ended slots ${f(spec.caddyDepth)} deep · ${spec.slotClearance.toFixed(2)} mm play per side`);
    case "cutouts": {
      if (spec.cutouts === CUTOUT.none) return pass("Solid sticks");
      const { centers } = cutoutCenters(spec, g);
      if (spec.cutouts === CUTOUT.windows) {
        return centers.length > 0 ? pass(`${centers.length} windows per stick · ${f(g.windowFrame)} frame`) : warn("No windows fit · lengthen the stick or raise the body");
      }
      const kind = spec.cutouts === CUTOUT.circles ? "circles" : "hexagons";
      return centers.length > 0
        ? pass(`${centers.length} ${f(spec.cutoutSize)} ${kind} per stick · ${f(g.cutoutWeb)} webs · ${f(g.cutoutRim)} solid rim`)
        : warn(`No ${f(spec.cutoutSize)} ${kind} fit · make them smaller`);
    }
    case "edgeRound": {
      if (spec.edgeRound < 0.05) return pass("Square edges");
      const clamped = spec.sticks.filter(({ round }) => round < spec.edgeRound - EPSILON);
      const text = `${f(spec.edgeRound)} roundover on both faces`;
      return pass(clamped.length ? `${text} · ${clamped.map(({ label, round }) => `${label} limited to ${f(round)}`).join(", ")}` : text);
    }
    case "caddyEnvelope":
      return pass(`${f(spec.baseLength)} × ${f(spec.baseWidth)} base · ${f(spec.caddyHeight)} tall · sticks overhang ${f(g.frontOverhang)} at the toe`);
    case "bedFit":
      return spec.stickFitsBed && spec.caddyFitsBed
        ? pass(`Every part fits the ${g.bedSize} mm bed`)
        : warn(`Too large for the ${g.bedSize} mm bed`);
    case "fitCoupon":
      return pass(`${g.couponClearances.map((c) => c.toFixed(2)).join(" / ")} mm sockets, marked in hundredths`);
    case "printOrientation":
      return pass("Sticks, feet and coupon flat · rack base down · no supports · feet in TPU");
    default:
      return warn("Unsupported audit check");
  }
}
