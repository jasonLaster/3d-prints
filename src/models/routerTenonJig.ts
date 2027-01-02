import type { Manifold } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { formatLength } from "../units";
import { extrudeInFrame, subtractAll, type CsgScope } from "./csg";
import type { ScenePart } from "./definition";
import {
  buildDepthGauge, clampHardware, createJawPrintGeometry, deckCutters, JIG, nutHeight, placedJaws, plan, PLASTIC_ACCENT,
  recessReach, rectangle, roundedRectangle, routerParts, screwGrip, slab, solid, type JawSize, type JawTravel,
} from "./routerJigParts";
import { getParam, getParameter } from "./shared";
import type { AuditCheckDefinition, AuditItem, LengthUnit, ModelDimensions, ModelParams, NumberLimits, RouterTenonJigModelDefinition as Model } from "./types";

// The stock lies flat under the deck and its end shows in a window. A guide
// bushing against the window's near edge sets the shoulder, and the depth of the
// bit sets the cheek. Turning the stock over centers the tenon by itself.
//
// X = 0 is the window's near edge. The stock comes in from -X. See
// routerJigParts.ts for the deck's slots, the jaws and the other coordinates.

export type RouterTenonJigSpec = ReturnType<typeof getRouterTenonJigSpec>;

export function getRouterTenonJigSpec(params: ModelParams, { geometry: g }: Model) {
  const value = (key: string) => getParam(params, key);
  const [bit, bushing, allowance] = [value("routerCutterDiameter"), value("guideBushingDiameter"), value("tenonAllowance")];
  const [tenonThickness, tenonWidth, tenonLength] = [value("tenonThickness"), value("tenonWidth"), value("tenonLength")];
  const [stockWidth, stockThickness] = [value("workpieceWidth"), value("workpieceThickness")];
  const thickness = value("deckThickness");
  const edgePass = value("activeGuidePair") >= 0.5;
  const travel: JawTravel = { stations: g.stations, minStock: g.minimumStock, maxStock: g.maximumStock };
  const jaw: JawSize = { x0: -g.rearLength - JIG.jawReveal, x1: 0, depth: value("jawDepth"), stations: g.stations, deckThickness: thickness };
  /** From the window's near edge to the shoulder. */
  const shoulder = (bushing - bit) / 2;
  const cheekDepth = (stockThickness - tenonThickness - allowance) / 2;
  const edgeDepth = (stockWidth - tenonWidth) / 2;
  return {
    bit, bushing, allowance, tenonThickness, tenonWidth, tenonLength, stockWidth, stockThickness, thickness, edgePass, travel, jaw, shoulder,
    cheekDepth, edgeDepth,
    /** Stock between the jaws, its height, and the cut, in the pass that is shown. */
    held: edgePass ? stockThickness : stockWidth,
    standing: edgePass ? stockWidth : stockThickness,
    depth: edgePass ? edgeDepth : cheekDepth,
    cheekProjection: thickness + cheekDepth,
    edgeProjection: thickness + edgeDepth,
    /** Length of the block that sets how far the stock sticks into the window. */
    stopLength: g.windowLength - shoulder - tenonLength,
    /** How far the bit gets past the end and the sides of the widest stock. */
    endOverrun: g.windowLength - 2 * shoulder - tenonLength,
    sideOverrun: (g.windowWidth - 2 * shoulder - Math.max(stockWidth, stockThickness)) / 2,
    /** Jaw left for the vise, with the bench and the vise 5 mm below the bit. */
    viseGrip: value("jawDepth") - Math.max(cheekDepth, edgeDepth) - 5,
    x0: -g.rearLength, x1: g.windowLength + g.bridgeLength,
    base: value("routerBaseDiameter"),
  };
}

// --------------------------------------------------------------------- Solids

function buildDeck(scope: CsgScope, params: ModelParams, model: Model): Manifold {
  const g = model.geometry;
  const spec = getRouterTenonJigSpec(params, model);
  const t = spec.thickness;
  const y = g.deckWidth / 2;
  return subtractAll(scope, slab(scope, [spec.x0, -y, spec.x1, y], 0, t, JIG.cornerRadius), [
    extrudeInFrame(scope, plan(), roundedRectangle(0, -g.windowWidth / 2, g.windowLength, g.windowWidth / 2, g.windowRadius), -1, t + 1),
    ...deckCutters(scope, spec.travel, t, [{ x: spec.x0, direction: -1 }]),
    ...engrave(scope, `B${Math.round(spec.bushing * 10) / 10}`, g.windowLength + g.bridgeLength / 2, 0, t),
  ]);
}

/**
 * Sits in the window against the far bridge. Its lower part hangs below the
 * deck, and the stock is pushed up against it. Lift it out before routing.
 */
function buildLengthStop(scope: CsgScope, params: ModelParams, model: Model): Manifold {
  const g = model.geometry;
  const spec = getRouterTenonJigSpec(params, model);
  // Profile in (x, z), with x = 0 at the far edge of the window and the stock at -x.
  const top = spec.thickness + g.stopLip;
  const body = extrudeInFrame(scope, plan(), [
    [-spec.stopLength, -g.stopDrop], [0, -g.stopDrop], [0, spec.thickness], [g.stopReach, spec.thickness], [g.stopReach, top], [-spec.stopLength, top],
  ], 0, g.stopWidth);
  return subtractAll(scope, body, engrave(scope, `L${Math.round(spec.tenonLength * 10) / 10}`, (g.stopReach - spec.stopLength) / 2, top - 4.5, g.stopWidth));
}

export const createRouterTenonJigDeckGeometry = (params: ModelParams, model: Model) => solid((scope) => buildDeck(scope, params, model));

/** Every printed part, flat on Z = 0 the way it prints. */
export function createRouterTenonJigPartGeometries(params: ModelParams, model: Model) {
  const spec = getRouterTenonJigSpec(params, model);
  return [
    { key: "deck", label: "Deck", quantity: 1, geometry: createRouterTenonJigDeckGeometry(params, model).translate(-(spec.x0 + spec.x1) / 2, 0, 0) },
    { key: "jaw", label: "Jaw", quantity: 2, geometry: createJawPrintGeometry(spec.jaw) },
    { key: "length-stop", label: "Length stop", quantity: 1, geometry: solid((scope) => buildLengthStop(scope, params, model)) },
    {
      key: "depth-gauge", label: "Depth gauge", quantity: 1,
      geometry: solid((scope) => buildDepthGauge(scope, [
        { letter: "T", height: spec.cheekProjection }, { letter: "W", height: spec.edgeProjection },
      ])),
    },
  ];
}

// ------------------------------------------------------------------- Preview

export function createRouterTenonJigPreviewParts(params: ModelParams, model: Model): ScenePart[] {
  const g = model.geometry;
  const spec = getRouterTenonJigSpec(params, model);
  const t = spec.thickness;
  const jaws = placedJaws(spec.jaw, spec.held);
  const end = spec.shoulder + spec.tenonLength;
  // The finished tenon, in (y, z) around the middle of the stock.
  const [tenonY, tenonZ] = spec.edgePass
    ? [spec.tenonThickness + spec.allowance, spec.tenonWidth] : [spec.tenonWidth, spec.tenonThickness + spec.allowance];
  const middle = -spec.standing / 2;
  const stock = solid((scope) => {
    const body = extrudeInFrame(scope, plan(), rectangle(spec.x0 - 70, -spec.held / 2, end, spec.held / 2), -spec.standing, -0.05);
    const beside = (side: number) => {
      const ys = [side * tenonY / 2, side * (spec.held / 2 + 1)].sort((a, b) => a - b);
      return extrudeInFrame(scope, plan(), rectangle(spec.shoulder, ys[0], end + 1, ys[1]), -spec.standing - 1, 1);
    };
    const wide = rectangle(spec.shoulder, -spec.held, end + 1, spec.held);
    return subtractAll(scope, body, [
      ...(tenonY < spec.held ? [beside(1), beside(-1)] : []),
      extrudeInFrame(scope, plan(), wide, middle + tenonZ / 2, 1),
      extrudeInFrame(scope, plan(), wide, -spec.standing - 1, middle - tenonZ / 2),
    ]);
  });
  const parts: ScenePart[] = [
    { key: "left-jaw", material: PLASTIC_ACCENT, geometry: jaws.left },
    { key: "right-jaw", material: PLASTIC_ACCENT, geometry: jaws.right },
    { key: "workpiece", material: "workpiece", geometry: stock },
    ...clampHardware(spec.travel.stations, spec.held, t),
  ];
  if (getParam(params, "assemblyView") >= 0.5) {
    const stop = solid((scope) => buildLengthStop(scope, params, model).translate([0, 0, -g.stopWidth / 2]).rotate([90, 0, 0]));
    return [...parts, { key: "length-stop", material: PLASTIC_ACCENT, geometry: stop.translate(g.windowLength, 0, 0) }];
  }
  return [...parts, ...routerParts({
    x: spec.bushing / 2, y: 0, deck: t, base: spec.base, bushing: spec.bushing, bit: spec.bit, projection: t + spec.depth,
  })];
}

export function getRouterTenonJigDimensions(params: ModelParams, model: Model): ModelDimensions {
  const spec = getRouterTenonJigSpec(params, model);
  return { length: spec.x1 - spec.jaw.x0, width: model.geometry.deckWidth, height: spec.thickness + spec.jaw.depth };
}

export function updateRouterTenonJigGuide(mesh: THREE.Mesh, params: ModelParams, model: Model) {
  const spec = getRouterTenonJigSpec(params, model);
  const { length, width, height } = getRouterTenonJigDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set((spec.x1 + spec.jaw.x0) / 2, 0, spec.thickness - height / 2);
}

// -------------------------------------------------------------------- Limits

export function getRouterTenonJigParameterLimits(model: Model, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const g = model.geometry;
  const spec = getRouterTenonJigSpec(params, model);
  const cap = (max: number) => { limits.max = Math.min(limits.max, max); };
  const floor = (min: number) => { limits.min = Math.max(limits.min, min); };
  // The bit has to pass the stock's sides and end, and the length stop needs some body.
  const offset = Math.min(
    (g.windowWidth - Math.max(spec.stockWidth, spec.stockThickness)) / 2 - g.minimumOverrun,
    (g.windowLength - g.minimumOverrun - spec.tenonLength) / 2,
    g.windowLength - g.minimumStop - spec.tenonLength,
  );
  const reach = g.windowWidth - 2 * spec.shoulder - 2 * g.minimumOverrun;
  if (key === "tenonThickness") cap(spec.stockThickness - spec.allowance - 2 * g.minimumCheek);
  if (key === "tenonWidth") cap(spec.stockWidth);
  if (key === "tenonLength") cap(Math.min(g.windowLength - spec.shoulder - g.minimumStop, g.windowLength - 2 * spec.shoulder - g.minimumOverrun));
  if (key === "workpieceThickness") { floor(spec.tenonThickness + spec.allowance + 2 * g.minimumCheek); cap(reach); }
  if (key === "workpieceWidth") { floor(spec.tenonWidth); cap(reach); }
  if (key === "routerCutterDiameter") { cap(spec.bushing - 2 * g.minimumBushingWall); floor(spec.bushing - 2 * offset); }
  if (key === "guideBushingDiameter") { floor(spec.bit + 2 * g.minimumBushingWall); cap(spec.bit + 2 * offset); }
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

// --------------------------------------------------------------------- Audit

export function getRouterTenonJigAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: Model): AuditItem {
  const g = model.geometry;
  const spec = getRouterTenonJigSpec(params, model);
  const f = (value: number) => formatLength(value, unit);
  const item = (ok: boolean, value: string): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  const reach = Math.max(spec.cheekProjection, spec.edgeProjection);
  switch (check.key) {
    case "tenonTarget":
      return item(true, `${f(spec.tenonThickness)} × ${f(spec.tenonWidth)} × ${f(spec.tenonLength)} long · ${f(spec.allowance)} extra thickness to trim`);
    case "shoulder":
      return item(true, `${f(spec.shoulder)} past the window's edge: (bushing − bit) ÷ 2`);
    case "bitDepths":
      return item(true, `${f(spec.cheekDepth)} on each face · ${spec.edgeDepth > 0 ? `${f(spec.edgeDepth)} on each edge` : "no cut on the edges"}`);
    case "bitReach":
      return item(reach <= g.longestBit, reach <= g.longestBit
        ? `Bit sticks out ${f(spec.cheekProjection)} and ${f(spec.edgeProjection)}, ${f(spec.thickness)} of it in the deck`
        : `Bit must stick out ${f(reach)}, more than most trim routers hold safely · use smaller stock or a bigger tenon`);
    case "windowReach":
      return item(Math.min(spec.endOverrun, spec.sideOverrun) >= g.minimumOverrun - 1e-6, `Bit runs ${f(spec.endOverrun)} past the end and ${f(spec.sideOverrun)} past the sides`);
    case "stockGrip":
      return item([spec.stockWidth, spec.stockThickness].every((size) => size >= g.minimumStock && size <= g.maximumStock),
        `Jaws take ${f(g.minimumStock)}–${f(g.maximumStock)} · set to ${f(spec.held)} for this pass`);
    case "jawClear":
      return item(spec.shoulder >= g.minimumBushingWall - 1e-6, `Jaws end ${f(spec.shoulder)} before the bit`);
    case "viseGrip":
      return item(spec.viseGrip >= g.minimumViseGrip, spec.viseGrip >= g.minimumViseGrip
        ? `${f(spec.viseGrip)} of jaw in the vise, with the vise and bench 5 mm below the bit`
        : `Only ${f(Math.max(0, spec.viseGrip))} of jaw is below the bit · use deeper jaws`);
    case "screwGrip":
      return item(screwGrip(spec.thickness) >= nutHeight, `M5 × ${JIG.screwLength} reaches ${f(screwGrip(spec.thickness))} into a ${f(nutHeight)} nut`);
    case "flushTop":
      return item(true, `Screw heads sit ${f(JIG.recess - JIG.washer.thickness - 5)} below the router's base`);
    case "deckWalls":
      return item(true, `${f((g.deckWidth - g.windowWidth) / 2)} beside the window · ${f(g.deckWidth / 2 - recessReach(spec.travel))} beside the slots`);
    case "routerSupport":
      return item(spec.base >= g.windowLength + 20, `${f(spec.base)} base over a ${f(g.windowLength)} window · rests on both sides of it`);
    case "bedFit":
      return item(spec.x1 - spec.x0 <= 248, `Deck ${f(spec.x1 - spec.x0)} × ${f(g.deckWidth)}`);
    case "printOrientation":
      return item(true, "Deck and jaws as used · stop and gauge on their sides · no supports");
    default:
      return item(false, "Unsupported audit check");
  }
}

/** Where the drag handles sit. */
export function getRouterTenonJigHandle(key: string, params: ModelParams, model: Model): [number, number, number] {
  const spec = getRouterTenonJigSpec(params, model);
  const back = spec.x0 - 70;
  const side = -spec.held / 2;
  switch (key) {
    case "tenonLength": return [spec.shoulder + spec.tenonLength, 0, -spec.standing / 2];
    case "workpieceWidth": return spec.edgePass ? [back, 0, -spec.standing] : [back, side, -spec.standing / 2];
    case "workpieceThickness": return spec.edgePass ? [back, side, -spec.standing / 2] : [back, 0, -spec.standing];
    case "jawDepth": return [spec.jaw.x0 + 3, side - JIG.jawThickness / 2, -spec.jaw.depth];
    default: return [spec.x1 - 20, -model.geometry.deckWidth / 2, spec.thickness];
  }
}
