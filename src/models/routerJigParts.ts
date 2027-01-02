import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { capsule, getNutSlotSize, nutSlot, type HexHardware } from "../parts/features";
import { getHardware } from "../parts/hardware";
import { circle } from "../parts/pockets";
import { extrudeInFrame, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { MaterialSpec, ScenePart } from "./definition";

// What the mortise and tenon jigs share: a flat deck for the router, and two
// jaws under it that grip the stock. Each jaw has tongues that slide in straight
// slots through the deck, so it always stays square to the template.
//
// Coordinates (mm): Z = 0 is the deck's underside, which rests on the stock. X
// runs along the stock and Y across it. Jaws hang below, the router rides on top.

export const JIG = {
  /** M5 x 25 socket-head screw and its wide DIN 9021 washer. */
  screwLength: 25,
  washer: { diameter: 15, thickness: 1.2 },
  /** From the deck's top to the face the washer sits on. */
  recess: 7,
  /** Total side play of a jaw's tongue, and the air above it. */
  slidePlay: 0.3,
  tongue: { width: 9.6, length: 13, airAbove: 0.7 },
  /** The slots go a little past the smallest and widest stock. */
  overtravel: 1,
  nutSetback: 6,
  holeBelowDeck: 20,
  jawThickness: 18,
  /** How far a jaw sticks out past the deck's end, where you read its position. */
  jawReveal: 6,
  tick: { width: 0.6, depth: 0.8, short: 4, long: 7 },
  cornerRadius: 8,
  chamfer: 0.8,
} as const;

const M5_NUT = getHardware(22) as HexHardware;
const SHAFT = M5_NUT.shaft;
const CUT = 1;

export const plan = (x = 0, y = 0, z = 0): Frame => ({ origin: [x, y, z], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] });
export const rectangle = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function roundedRectangle(x0: number, y0: number, x1: number, y1: number, radius: number, segments = 64): Vec2[] {
  const r = Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2);
  const quarter = segments / 4;
  const corners: [number, number, number][] = [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]];
  const points = corners.flatMap(([cx, cy, turn]) => Array.from({ length: quarter + 1 }, (_, i): Vec2 => {
    const angle = ((turn + i / quarter) * Math.PI) / 2;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  }));
  // Full half circles at an end share a point.
  return points.filter(([x, y], i) => {
    const [px, py] = points[(i + points.length - 1) % points.length];
    return Math.hypot(x - px, y - py) > 1e-6;
  });
}

/** A slab with a chamfer around its bottom edge, so a squashed first layer stays clear of the stock. */
export function slab(scope: CsgScope, [x0, y0, x1, y1]: [number, number, number, number], z0: number, z1: number, radius: number): Manifold {
  const c = JIG.chamfer;
  const full = roundedRectangle(x0, y0, x1, y1, radius);
  const inset = roundedRectangle(x0 + c, y0 + c, x1 - c, y1 - c, radius - c);
  return hullInFrame(scope, plan(), [{ outline: inset, w: z0 }, { outline: full, w: z0 + c }, { outline: full, w: z1 }]);
}

export const solid = (build: (scope: CsgScope) => Manifold) => withCsg((_csg, scope) => manifoldToGeometry(build(scope)));

// ---------------------------------------------------------------------- Deck

export type JawTravel = {
  /** Where along X each jaw is screwed to the deck. */
  stations: number[];
  /** Narrowest and widest stock between the jaws. */
  minStock: number;
  maxStock: number;
};

/** Distance of a jaw's screws from the middle of the deck. */
export const jawCenter = (stock: number) => stock / 2 + JIG.jawThickness / 2;

/** Farthest the recess for the washers reaches from the middle. */
export const recessReach = ({ maxStock }: JawTravel) => jawCenter(maxStock) + JIG.overtravel + JIG.washer.diameter / 2 + 0.5;

/** The slots, washer recesses and stock scale to cut from a deck of `thickness`. */
export function deckCutters(scope: CsgScope, travel: JawTravel, thickness: number, ends: { x: number; direction: 1 | -1 }[]): Manifold[] {
  const [near, far] = [jawCenter(travel.minStock), jawCenter(travel.maxStock)];
  const run = far - near + 2 * JIG.overtravel;
  const slots = travel.stations.flatMap((x) => [1, -1].flatMap((side) => {
    const across: Frame = { origin: [x, (side * (near + far)) / 2, 0], u: [0, 1, 0], v: [-1, 0, 0], w: [0, 0, 1] };
    const width = JIG.tongue.width + JIG.slidePlay;
    const recess = JIG.washer.diameter + 1;
    return [
      extrudeInFrame(scope, across, capsule(run + JIG.tongue.length + JIG.slidePlay, width), -CUT, thickness + CUT),
      extrudeInFrame(scope, across, capsule(run + recess, recess), thickness - JIG.recess, thickness + CUT),
    ];
  }));
  return [...slots, ...ends.flatMap((end) => stockScale(scope, travel, thickness, end))];
}

/** Marks for every 5 mm of stock width. The inner face of the jaw lines up with one. */
function stockScale(scope: CsgScope, { minStock, maxStock }: JawTravel, thickness: number, { x, direction }: { x: number; direction: 1 | -1 }): Manifold[] {
  const { width, depth, short, long } = JIG.tick;
  const cutters: Manifold[] = [];
  const bar = (x0: number, x1: number, y: number, z0: number) =>
    extrudeInFrame(scope, plan(), rectangle(Math.min(x0, x1), y - width / 2, Math.max(x0, x1), y + width / 2), z0, thickness + CUT);
  for (let stock = Math.ceil(minStock / 5) * 5; stock <= maxStock; stock += 5) {
    const length = stock % 10 === 0 ? long : short;
    for (const y of [stock / 2, -stock / 2]) {
      cutters.push(
        bar(x + direction * CUT, x - direction * length, y, thickness - 0.6),
        // Down the deck's end too, where it meets the jaw.
        bar(x + direction * CUT, x - direction * depth, y, -CUT),
      );
      if (stock % 20 === 0) cutters.push(...engrave(scope, String(stock), x - direction * (long + 5), y, thickness));
    }
  }
  return cutters;
}

// ---------------------------------------------------------------------- Jaws

export type JawSize = { x0: number; x1: number; depth: number; stations: number[]; deckThickness: number };

/** A jaw as it sits, with the stock on its -Y side at y = 0. It prints the same way up. */
export function buildJaw(scope: CsgScope, { x0, x1, depth, stations, deckThickness }: JawSize): Manifold {
  const middle = JIG.jawThickness / 2;
  const top = deckThickness - JIG.recess - JIG.tongue.airAbove;
  const body = slab(scope, [x0, 0, x1, JIG.jawThickness], -depth, 0, 2);
  const tongues = stations.map((x) => extrudeInFrame(
    scope, { origin: [x, middle, 0], u: [0, 1, 0], v: [-1, 0, 0], w: [0, 0, 1] },
    capsule(JIG.tongue.length, JIG.tongue.width), -0.5, top));
  const size = getNutSlotSize(M5_NUT);
  const cutters = stations.flatMap((x) => [
    extrudeInFrame(scope, plan(x, middle), circle(SHAFT), -JIG.holeBelowDeck, top + CUT),
    // The nut slides in from the side away from the stock.
    nutSlot(scope, plan(x, middle), size, { setback: JIG.nutSetback, opening: middle }),
  ]);
  return subtractAll(scope, unionAll(scope, [body, ...tongues]), cutters);
}

/** How far the clamp screw goes past the near face of the nut. At least the nut's height is a full grip. */
export const screwGrip = (deckThickness: number) =>
  JIG.screwLength - (deckThickness - JIG.recess) - JIG.washer.thickness - JIG.nutSetback;
export const nutHeight = M5_NUT.height;

/** The jaw on the plate, standing as it is used. */
export const createJawPrintGeometry = (size: JawSize) => solid((scope) =>
  buildJaw(scope, size).translate([-(size.x0 + size.x1) / 2, -JIG.jawThickness / 2, size.depth]));

/**
 * Both jaws in place for `stock`. They are the same part turned around, which
 * needs the stations to sit evenly about the middle of the jaw.
 */
export function placedJaws(size: JawSize, stock: number) {
  const jaw = solid((scope) => buildJaw(scope, size));
  const middle = (size.x0 + size.x1) / 2;
  return {
    right: jaw.clone().translate(0, stock / 2, 0),
    left: jaw.translate(-middle, 0, 0).rotateZ(Math.PI).translate(middle, -stock / 2, 0),
  };
}

// -------------------------------------------------------------- Depth gauge

/**
 * A stepped block for setting the bit: stand it on the router's base and raise
 * the bit to the top of a step. It prints on its side, so that the heights come
 * from the printer's XY accuracy and not from whole layers.
 */
export function buildDepthGauge(scope: CsgScope, steps: { letter: string; height: number }[]): Manifold {
  const [width, thickness] = [24, 14];
  const sorted = [...steps].sort((a, b) => b.height - a.height);
  const body = unionAll(scope, sorted.map(({ height }, i) =>
    extrudeInFrame(scope, plan(), rectangle(i === 0 ? 0 : i * width - 0.01, 0, (i + 1) * width, height), 0, thickness)));
  return subtractAll(scope, body, sorted.flatMap(({ letter, height }, i) => [
    ...engrave(scope, height.toFixed(1), (i + 0.5) * width, height - 7, thickness),
    ...engrave(scope, letter, (i + 0.5) * width, height - 14.5, thickness),
  ]));
}

// ------------------------------------------------------------------- Preview

const SEE_THROUGH = { opacity: 0.28, depthWrite: false } as const;
const HOUSING: MaterialSpec = { color: { light: "#7d858e", dark: "#8d959e" }, roughness: 0.5, metalness: 0.3, ...SEE_THROUGH };
const BASE: MaterialSpec = { color: { light: "#3a3f45", dark: "#596068" }, roughness: 0.5, metalness: 0.1, ...SEE_THROUGH };

export const PLASTIC_ACCENT: MaterialSpec = { color: { light: "#3f464e", dark: "#6b737c" }, roughness: 0.6, metalness: 0 };

function bar(diameter: number, x: number, y: number, z0: number, z1: number, segments = 48) {
  const geometry = new THREE.CylinderGeometry(diameter / 2, diameter / 2, z1 - z0, segments);
  return geometry.rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2);
}

/** A compact trim router, drawn plainly. Its base rests on the deck. */
export function routerParts({ x, y, deck, base, bushing, bit, projection }: {
  x: number; y: number; deck: number; base: number; bushing: number; bit: number;
  /** How far the bit sticks out of the router's base. */
  projection: number;
}): ScenePart[] {
  return [
    { key: "router-base", material: BASE, geometry: bar(base, x, y, deck + 0.05, deck + 8, 72) },
    { key: "router-collar", material: BASE, geometry: bar(Math.min(base - 8, 82), x, y, deck + 8, deck + 60, 72) },
    { key: "router-motor", material: HOUSING, geometry: bar(66, x, y, deck + 60, deck + 165, 72) },
    { key: "router-cap", material: BASE, geometry: bar(58, x, y, deck + 165, deck + 178, 72) },
    { key: "guide-bushing", material: "metal", geometry: bar(bushing, x, y, deck - 6, deck) },
    { key: "router-bit", material: "bit", geometry: bar(bit, x, y, deck - projection, deck - 6.05) },
  ];
}

/** The clamp screws and washers, for jaws set to `stock`. */
export function clampHardware(stations: number[], stock: number, deckThickness: number): ScenePart[] {
  const seat = deckThickness - JIG.recess;
  return stations.flatMap((x, i) => [1, -1].flatMap((side) => {
    const y = side * jawCenter(stock);
    const under = seat + JIG.washer.thickness;
    const name = `${side > 0 ? "right" : "left"}-${side > 0 ? i : i + stations.length}`;
    const screw = solid((scope) => subtractAll(scope, unionAll(scope, [
      extrudeInFrame(scope, plan(x, y), circle(8.5), under, under + 5),
      extrudeInFrame(scope, plan(x, y), circle(5), under - JIG.screwLength, under + 0.1),
    ]), [extrudeInFrame(scope, plan(x, y), circle(4.6).filter((_, k) => k % 10 === 0).slice(0, 6), under + 2.5, under + 6)]));
    const washer = solid((scope) => extrudeInFrame(scope, plan(x, y), circle(JIG.washer.diameter), seat, under, [circle(5.3)]));
    return [
      { key: `clamp-screw-${name}`, material: "metal", geometry: screw },
      { key: `clamp-washer-${name}`, material: "metal", geometry: washer },
    ];
  }));
}
