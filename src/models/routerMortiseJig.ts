import type { Manifold } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { getHardware } from "../parts/hardware";
import { hardwarePocket, hexagon, circle } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, subtractAll, unionAll, type CsgScope } from "./csg";
import type { ScenePart } from "./definition";
import {
  buildDepthGauge, clampHardware, createJawPrintGeometry, deckCutters, jawCenter, JIG, nutHeight, placedJaws, plan, PLASTIC_ACCENT,
  recessReach, rectangle, roundedRectangle, routerParts, screwGrip, slab, solid, type JawSize, type JawTravel,
} from "./routerJigParts";
import { getParam, getParameter } from "./shared";
import type { AuditCheckDefinition, AuditItem, LengthUnit, ModelDimensions, ModelParams, NumberLimits, RouterMortiseJigModelDefinition as Model } from "./types";

// One flat deck with a template that lifts out, and two jaws that grip the
// stock. A new mortise size needs a new template only. See routerJigParts.ts for
// the deck's slots, the jaws and the coordinates.

const M4_NUT = getHardware(21) as Extract<ReturnType<typeof getHardware>, { acrossFlats: number }>;
const M4_FLAT = getHardware(51);
const GAP = 0.2;

export type RouterMortiseJigSpec = ReturnType<typeof getRouterMortiseJigSpec>;

export function getRouterMortiseJigSpec(params: ModelParams, { geometry: g }: Model) {
  const value = (key: string) => getParam(params, key);
  const [bit, bushing, wiggle] = [value("routerBitDiameter"), value("guideBushingDiameter"), value("templateWiggle")];
  const offset = bushing - bit + wiggle;
  const thickness = value("deckThickness");
  const travel: JawTravel = { stations: [-g.stationX, g.stationX], minStock: g.minimumStock, maxStock: g.maximumStock };
  const jaw: JawSize = {
    x0: -g.deckLength / 2 - JIG.jawReveal, x1: g.deckLength / 2 + JIG.jawReveal,
    depth: value("jawDepth"), stations: travel.stations, deckThickness: thickness,
  };
  const [length, width, depth] = [value("mortiseLength"), value("mortiseWidth"), value("mortiseDepth")];
  const [openingLength, openingWidth] = [length + offset, width + offset];
  return {
    length, width, depth, bit, bushing, wiggle, offset, thickness, travel, jaw,
    openingLength, openingWidth,
    stock: value("workpieceWidth"), stockHeight: value("stockThickness"), base: value("routerBaseDiameter"),
    /** How far the bit sticks out of the router's base at full depth. */
    projection: thickness + depth,
    endWeb: (g.bossLength - openingLength) / 2,
    sideWeb: (g.bossWidth - openingWidth) / 2,
    /** Plastic left beside the mortise in the stock. */
    stockWall: (value("workpieceWidth") - width) / 2,
  };
}

// --------------------------------------------------------------------- Solids

function buildDeck(scope: CsgScope, params: ModelParams, model: Model): Manifold {
  const g = model.geometry;
  const spec = getRouterMortiseJigSpec(params, model);
  const t = spec.thickness;
  const [x, y] = [g.deckLength / 2, g.deckWidth / 2];
  const pocket = (length: number, width: number, gap: number, radius: number) =>
    roundedRectangle(-(length + gap) / 2, -(width + gap) / 2, (length + gap) / 2, (width + gap) / 2, radius);
  const gap = getParam(params, "templateClearance");
  return subtractAll(scope, slab(scope, [-x, -y, x, y], 0, t, JIG.cornerRadius), [
    extrudeInFrame(scope, plan(), pocket(g.flangeLength, g.flangeWidth, gap, g.flangeRadius), t - g.flangeThickness, t + 1),
    extrudeInFrame(scope, plan(), pocket(g.bossLength, g.bossWidth, gap + 0.4, g.bossRadius), -1, t),
    ...deckCutters(scope, spec.travel, t, [{ x, direction: 1 }, { x: -x, direction: -1 }]),
    ...templateScrews(g).flatMap(([sx, sy]) => [
      // A skin one layer thick bridges the nut pocket. The screw breaks through it.
      extrudeInFrame(scope, plan(sx, sy), circle(M4_NUT.shaft), t - g.flangeThickness - g.nutWeb + 0.2, t),
      extrudeInFrame(scope, plan(sx, sy), hexagon(M4_NUT.acrossFlats + GAP), -1, t - g.flangeThickness - g.nutWeb),
    ]),
  ]);
}

const templateScrews = (g: Model["geometry"]): [number, number][] =>
  [1, -1].flatMap((a) => [1, -1].map((b): [number, number] => [a * g.templateScrewX, b * g.templateScrewY]));

/** The template in place, top face level with the deck. */
function buildTemplate(scope: CsgScope, params: ModelParams, model: Model): Manifold {
  const g = model.geometry;
  const spec = getRouterMortiseJigSpec(params, model);
  const t = spec.thickness;
  const centered = (length: number, width: number, radius: number) => roundedRectangle(-length / 2, -width / 2, length / 2, width / 2, radius);
  const body = unionAll(scope, [
    extrudeInFrame(scope, plan(), centered(g.flangeLength, g.flangeWidth, g.flangeRadius), t - g.flangeThickness, t),
    // Stops just short of the stock, so that the deck alone sits on it.
    extrudeInFrame(scope, plan(), centered(g.bossLength, g.bossWidth, g.bossRadius), 0.2, t - 1),
  ]);
  const [ol, ow] = [spec.openingLength, spec.openingWidth];
  const line = (x0: number, y0: number, x1: number, y1: number, z0: number) => extrudeInFrame(scope, plan(), rectangle(x0, y0, x1, y1), z0, t + 1);
  const number = (value: number) => String(Math.round(value * 10) / 10);
  const half = 0.4;
  return subtractAll(scope, body, [
    extrudeInFrame(scope, plan(), centered(ol, ow, spec.bushing / 2), -1, t + 1),
    ...templateScrews(g).flatMap(([x, y]) => hardwarePocket(scope, plan(x, y, t), M4_FLAT, { through: t + 1 })),
    // Center marks run down the walls, so they can be read against a line on the stock.
    line(-half, -ow / 2 - half, half, ow / 2 + half, -1),
    line(-ol / 2 - half, -half, ol / 2 + half, half, -1),
    ...engrave(scope, number(spec.length), 0, ow / 2 + 5, t),
    ...engrave(scope, number(spec.width), -ol / 2 - 5.5, 0, t),
    ...engrave(scope, `B${number(spec.bushing)}/${number(spec.bit)}`, 0, -ow / 2 - 5, t),
  ]);
}

export const createRouterMortiseJigDeckGeometry = (params: ModelParams, model: Model) => solid((scope) => buildDeck(scope, params, model));

/** Every printed part, flat on Z = 0 the way it prints. */
export function createRouterMortiseJigPartGeometries(params: ModelParams, model: Model) {
  const spec = getRouterMortiseJigSpec(params, model);
  return [
    { key: "deck", label: "Deck", quantity: 1, geometry: createRouterMortiseJigDeckGeometry(params, model) },
    // Top face down: the flange is the widest part, so nothing overhangs.
    { key: "template", label: "Template", quantity: 1, geometry: solid((scope) => buildTemplate(scope, params, model).rotate([180, 0, 0]).translate([0, 0, spec.thickness])) },
    { key: "jaw", label: "Jaw", quantity: 2, geometry: createJawPrintGeometry(spec.jaw) },
    { key: "depth-gauge", label: "Depth gauge", quantity: 1, geometry: solid((scope) => buildDepthGauge(scope, [{ letter: "T", height: spec.projection }])) },
  ];
}

// ------------------------------------------------------------------- Preview

export function createRouterMortiseJigPreviewParts(params: ModelParams, model: Model): ScenePart[] {
  const g = model.geometry;
  const spec = getRouterMortiseJigSpec(params, model);
  const t = spec.thickness;
  const jaws = placedJaws(spec.jaw, spec.stock);
  const stockEnd = g.deckLength / 2 + 45;
  const stock = solid((scope) => subtractAll(scope,
    extrudeInFrame(scope, plan(), rectangle(-stockEnd, -spec.stock / 2, stockEnd, spec.stock / 2), -spec.stockHeight, -0.05),
    [extrudeInFrame(scope, plan(), roundedRectangle(-spec.length / 2, -spec.width / 2, spec.length / 2, spec.width / 2, spec.bit / 2), -spec.depth, 1)]));
  return [
    { key: "template", material: PLASTIC_ACCENT, geometry: solid((scope) => buildTemplate(scope, params, model)) },
    { key: "left-jaw", material: PLASTIC_ACCENT, geometry: jaws.left },
    { key: "right-jaw", material: PLASTIC_ACCENT, geometry: jaws.right },
    { key: "workpiece", material: "workpiece", geometry: stock },
    ...clampHardware(spec.travel.stations, spec.stock, t),
    ...templateScrews(g).map(([x, y], i): ScenePart => ({
      key: `template-screw-${i}`, material: "metal",
      geometry: solid((scope) => unionAll(scope, [
        extrudeInFrame(scope, plan(x, y), circle(7.6), t - 0.8, t - 0.3),
        extrudeInFrame(scope, plan(x, y), circle(4), t - 12, t - 0.5),
      ])),
    })),
    ...(getParam(params, "assemblyView") < 0.5 ? routerParts({
      x: 0, y: 0, deck: t, base: spec.base, bushing: spec.bushing, bit: spec.bit, projection: spec.projection,
    }) : []),
  ];
}

export function getRouterMortiseJigDimensions(params: ModelParams, model: Model): ModelDimensions {
  const spec = getRouterMortiseJigSpec(params, model);
  return { length: spec.jaw.x1 - spec.jaw.x0, width: model.geometry.deckWidth, height: spec.thickness + spec.jaw.depth };
}

export function updateRouterMortiseJigGuide(mesh: THREE.Mesh, params: ModelParams, model: Model) {
  const { length, width, height } = getRouterMortiseJigDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, 0, getParam(params, "deckThickness") - height / 2);
}

// -------------------------------------------------------------------- Limits

export function getRouterMortiseJigParameterLimits(model: Model, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const g = model.geometry;
  const spec = getRouterMortiseJigSpec(params, model);
  const cap = (max: number) => { limits.max = Math.min(limits.max, max); };
  const floor = (min: number) => { limits.min = Math.max(limits.min, min); };
  const spare = Math.min(g.bossWidth - 2 * g.minimumWeb - spec.width, g.bossLength - 2 * g.minimumWeb - spec.length) - spec.wiggle;
  if (key === "mortiseWidth") { floor(spec.bit); cap(g.bossWidth - 2 * g.minimumWeb - spec.offset); }
  if (key === "mortiseLength") { floor(spec.width); cap(g.bossLength - 2 * g.minimumWeb - spec.offset); }
  if (key === "routerBitDiameter") { cap(Math.min(spec.width, spec.bushing - 2 * g.minimumBushingWall)); }
  if (key === "guideBushingDiameter") { floor(spec.bit + 2 * g.minimumBushingWall); cap(spec.bit + spare); }
  if (key === "workpieceWidth") floor(spec.width + 2);
  if (key === "stockThickness") floor(spec.depth);
  if (key === "mortiseDepth") cap(spec.stockHeight);
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

// --------------------------------------------------------------------- Audit

export function getRouterMortiseJigAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: Model): AuditItem {
  const g = model.geometry;
  const spec = getRouterMortiseJigSpec(params, model);
  const f = (value: number) => formatLength(value, unit);
  const item = (ok: boolean, value: string): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  const limit = spec.travel;
  switch (check.key) {
    case "mortiseTarget":
      return item(true, `${f(spec.width)} × ${f(spec.length)}, ${f(spec.depth)} deep`);
    case "templateOpening":
      return item(true, `${f(spec.openingWidth)} × ${f(spec.openingLength)} · mortise + bushing − bit + ${f(spec.wiggle)} play`);
    case "templateWeb":
      return item(Math.min(spec.endWeb, spec.sideWeb) >= g.minimumWeb - 1e-6, `${f(spec.sideWeb)} at the sides · ${f(spec.endWeb)} at the ends`);
    case "bitReach":
      return item(spec.projection <= g.longestBit, spec.projection <= g.longestBit
        ? `Bit sticks out ${f(spec.projection)}: ${f(spec.thickness)} deck + ${f(spec.depth)} mortise`
        : `Bit must stick out ${f(spec.projection)}, more than most trim routers hold safely · use a thinner deck or a shallower mortise`);
    case "stockGrip":
      return item(spec.stock >= limit.minStock && spec.stock <= limit.maxStock, `Jaws take ${f(limit.minStock)}–${f(limit.maxStock)} · set to ${f(spec.stock)}`);
    case "stockWall":
      return item(spec.stockWall >= 5, spec.stockWall >= 5
        ? `${f(spec.stockWall)} of wood on each side`
        : `Only ${f(spec.stockWall)} of wood on each side · use wider stock or a narrower mortise`);
    case "screwGrip":
      return item(screwGrip(spec.thickness) >= nutHeight, `M5 × ${JIG.screwLength} reaches ${f(screwGrip(spec.thickness))} into a ${f(nutHeight)} nut`);
    case "flushTop":
      return item(true, `Screw heads sit ${f(JIG.recess - JIG.washer.thickness - 5)} below the router's base`);
    case "deckWalls":
      return item(true, `${f(g.deckWidth / 2 - recessReach(spec.travel))} beside the slots · ${f(g.stationX - 8 - g.flangeLength / 2)} next to the template`);
    case "routerSupport":
      return item(spec.base >= g.flangeWidth, `${f(spec.base)} base on a ${f(g.deckLength)} × ${f(g.deckWidth)} deck`);
    case "bedFit":
      return item(spec.jaw.x1 - spec.jaw.x0 <= 248, `Longest part is ${f(spec.jaw.x1 - spec.jaw.x0)}`);
    case "printOrientation":
      return item(true, "Deck and jaws as used · template upside down · no supports");
    default:
      return item(false, "Unsupported audit check");
  }
}

/** Where the drag handles sit. */
export function getRouterMortiseJigHandle(key: string, params: ModelParams, model: Model): [number, number, number] {
  const spec = getRouterMortiseJigSpec(params, model);
  if (key === "jawDepth") return [spec.jaw.x1 - 3, -jawCenter(spec.stock), -spec.jaw.depth];
  if (key === "deckThickness") return [0, -model.geometry.deckWidth / 2, spec.thickness];
  return [model.geometry.deckLength / 2 + 45, -spec.stock / 2, -spec.stockHeight / 2];
}
