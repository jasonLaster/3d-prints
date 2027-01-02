import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { circle } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { ScenePart } from "./definition";
import { getParam, getParameter } from "./shared";
import type { AuditCheckDefinition, AuditItem, LengthUnit, ModelConfig, ModelDimensions, ModelParams, NumberLimits } from "./types";

// Two keyhole brackets on one rail, so their spacing is printed in. The rail
// screws up under a wall light's top board. Each bracket drops over a round
// button on the wall. A button turns and slides on its screw before it is
// tightened, and a spacer bar holds both buttons in place meanwhile, so the
// wall screws can miss their marks by a few millimeters.
//
// Installed coordinates (mm): X along the light from its middle, Y from the
// wall into the room, Z = 0 at the underside of the top board.

export type SconceKeyholeRailModelDefinition = ModelConfig & {
  viewer: "sconce-keyhole-rail-v1";
  geometry: {
    flange: number;
    ridge: { start: number; size: number; flat: number; front: number; frontThickness: number };
    railEnd: number;
    tab: { sideWidth: number; thickness: number; rampRise: number; rampTop: number; rampHeight: number; belowCenter: number; gusset: number; gussetWidth: number };
    button: { rim: number; cap: number; wall: number; topGap: number; grip: number; holeRoom: number; headRoom: number; headDegrees: number };
    /** Total side play of the locating bracket, and of the other one. */
    slotPlay: { snug: number; loose: number };
    liftRoom: number;
    spacer: { thickness: number; play: number; edge: number; window: number; markHole: number };
    lightScrew: { hole: number; shaft: number; head: number; headDegrees: number; tabGap: number; count: number };
    woodCover: number;
    bedSize: number;
    bedMargin: number;
  };
};

type Geometry = SconceKeyholeRailModelDefinition["geometry"];

const END: Frame = { origin: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] };
/** Seen from the wall, with w pointing into the room. */
const wallFrame = (x: number, y: number, z: number): Frame => ({ origin: [x, y, z], u: [-1, 0, 0], v: [0, 0, 1], w: [0, 1, 0] });
const S = Math.SQRT1_2;
const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
const rectangle = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function getSconceKeyholeRailSpec(params: ModelParams, model: SconceKeyholeRailModelDefinition) {
  const g = model.geometry;
  const spacing = getParam(params, "spacing");
  const gap = getParam(params, "gapHeight");
  const top = getParam(params, "topThickness");
  const wiggle = getParam(params, "wiggle");
  const headRadius = getParam(params, "wallScrewHead") / 2;
  const shank = getParam(params, "wallScrewShank");
  const hole = shank / 2 + g.button.holeRoom;
  const neck = hole + wiggle + g.button.wall;
  const cap = Math.max(neck + g.button.rim, headRadius + g.button.headRoom + wiggle + g.button.wall);
  const center = -(g.flange + g.button.topGap + cap);
  const tabBottom = center - g.tab.belowCenter;
  const lift = center + neck - tabBottom + 0.3;
  const length = spacing + 2 * g.railEnd;
  const seat: Vec2 = [g.ridge.start + g.ridge.size / 2, -g.flange - g.ridge.size / 2];
  const inPlastic = -seat[1] / S;
  const longestLightScrew = inPlastic + (top - g.woodCover) / S;
  const tabHalf = cap + g.tab.sideWidth;
  const screwSpan = spacing / 2 - tabHalf - g.lightScrew.tabGap;
  return {
    spacing, gap, top, wiggle, headRadius, shank, hole, neck, cap, center, tabBottom, tabHalf, lift, length, seat, inPlastic, longestLightScrew,
    lightScrew: [31.75, 25.4, 19.05, 15.875].find((size) => size <= longestLightScrew + 1e-6),
    lightScrews: Array.from({ length: g.lightScrew.count }, (_, i) => -screwSpan + (2 * screwSpan * i) / (g.lightScrew.count - 1)),
    /** Opening needed to lift the brackets over the buttons. */
    neededGap: -(center - cap) + lift + g.liftRoom,
    /** Length of the button's neck: a little less than the bracket is thick at its seat. */
    neckLength: g.tab.thickness - g.button.grip,
    spacerHeight: -2 * center,
    spacerLength: spacing + 2 * (cap + g.spacer.edge),
  };
}

type Spec = ReturnType<typeof getSconceKeyholeRailSpec>;

function countersink(scope: CsgScope, frame: Frame, hole: number, head: number, degrees: number, through: number, slide = 0) {
  const at = (radius: number, w: number) => [-slide, slide].map((du) => ({ outline: circle(2 * radius).map(([a, b]): Vec2 => [a + du, b]), w }));
  const depth = (head - hole) / tan(degrees / 2);
  return [
    hullInFrame(scope, frame, [...at(hole, -through - 1), ...at(hole, 1)]),
    hullInFrame(scope, frame, [...at(hole, -depth), ...at(head, 0), ...at(head, 6)]),
  ];
}

/** The rail with its two brackets, hung on its buttons. */
export function buildRail(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { flange, ridge, tab } = g;
  const half = spec.length / 2;
  const low = -flange - ridge.size;
  const profile: Vec2[] = [
    [0, 0], [0, -flange], [ridge.start, -flange], [ridge.start + ridge.size, low], [ridge.start + ridge.size + ridge.flat, low],
    [ridge.front, -ridge.frontThickness], [ridge.front, 0],
  ];
  // Thin at the open end and full at the seat, so lowering the light pulls it to the wall.
  const rampTop = spec.center + spec.neck - tab.rampTop;
  const bracket: Vec2[] = [
    [0, -flange + 1], [0, spec.tabBottom], [tab.thickness - tab.rampRise, spec.tabBottom], [tab.thickness - tab.rampRise, rampTop - tab.rampHeight],
    [tab.thickness, rampTop], [tab.thickness, -flange + 1],
  ];
  const gusset: Vec2[] = [[tab.thickness - 0.5, -flange + 1], [tab.thickness - 0.5, -flange - tab.gusset - 0.5], [tab.thickness + tab.gusset, -flange], [tab.thickness + tab.gusset, -flange + 1]];
  const solids = [extrudeInFrame(scope, END, profile, -half, half)];
  const cuts: Manifold[] = spec.lightScrews.flatMap((x) => countersink(
    scope, { origin: [x, spec.seat[0], spec.seat[1]], u: [1, 0, 0], v: [0, S, -S], w: [0, -S, -S] },
    g.lightScrew.hole / 2, g.lightScrew.head / 2, g.lightScrew.headDegrees, spec.inPlastic + 3));
  for (const side of [-1, 1]) {
    const x = (side * spec.spacing) / 2;
    solids.push(extrudeInFrame(scope, END, bracket, x - spec.tabHalf, x + spec.tabHalf));
    for (const end of [-1, 1]) {
      const outer = x + end * spec.tabHalf;
      const inner = outer - end * tab.gussetWidth;
      solids.push(extrudeInFrame(scope, END, gusset, Math.min(inner, outer), Math.max(inner, outer)));
    }
    // One bracket locates the light. The other is looser sideways, and both open wide at the bottom.
    const play = side < 0 ? g.slotPlay.snug : g.slotPlay.loose;
    const r = spec.neck + g.slotPlay.snug / 2;
    const shift = (play - g.slotPlay.snug) / 2;
    const c = spec.neck - r;
    const deep = tab.thickness + 0.01;
    const round = [-shift, shift].map((dx) => circle(2 * r).map(([a, b]): Vec2 => [a + dx, b + c]));
    const width = r + shift;
    const flare = tab.belowCenter + c;
    cuts.push(
      hullInFrame(scope, wallFrame(x, 0, spec.center), round.flatMap((outline) => [{ outline, w: -1 }, { outline, w: deep }])),
      extrudeInFrame(scope, wallFrame(x, 0, spec.center), [[-width, c], [-width - flare - 1, c - flare - 1], [width + flare + 1, c - flare - 1], [width, c]], -1, deep),
    );
  }
  return subtractAll(scope, unionAll(scope, solids), cuts);
}

/** A wall button around its own middle, wall side at Y = 0. Its slot runs along X. */
export function buildButton(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const front = spec.neckLength + g.button.cap;
  const at = wallFrame(0, 0, 0);
  return subtractAll(scope, unionAll(scope, [
    extrudeInFrame(scope, at, circle(2 * spec.neck), 0, front),
    extrudeInFrame(scope, at, circle(2 * spec.cap), spec.neckLength, front),
  ]), countersink(scope, wallFrame(0, front, 0), spec.hole, spec.headRadius + g.button.headRoom, g.button.headDegrees, front, spec.wiggle));
}

/** The spacer bar against the wall. Its top edge is where the underside of the top board goes. */
export function buildSpacer(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { thickness, play, window } = g.spacer;
  const at = wallFrame(0, 0, 0);
  const half = spec.spacerLength / 2;
  const inside = spec.spacing / 2 - spec.cap - window;
  const cups = [-1, 1].map((side) => extrudeInFrame(scope, wallFrame((side * spec.spacing) / 2, 0, spec.center), circle(2 * spec.cap + play), -1, thickness + 1));
  return subtractAll(scope, extrudeInFrame(scope, at, rectangle(-half, -spec.spacerHeight, half, 0), 0, thickness), [
    ...cups,
    extrudeInFrame(scope, at, rectangle(-inside, -spec.spacerHeight + window, inside, -window), -1, thickness + 1),
  ]);
}

/** Fits a cup of the spacer, to mark or drill exactly in its middle. */
export function buildMarker(scope: CsgScope, spec: Spec, g: Geometry): Manifold {
  const { thickness, markHole } = g.spacer;
  return subtractAll(scope, extrudeInFrame(scope, wallFrame(0, 0, 0), circle(2 * spec.cap), 0, thickness),
    [extrudeInFrame(scope, wallFrame(0, 0, 0), circle(markHole), -1, thickness + 1)]);
}

// --------------------------------------------------------------- Geometries

export function createSconceKeyholeRailPartGeometries(params: ModelParams, model: SconceKeyholeRailModelDefinition) {
  const spec = getSconceKeyholeRailSpec(params, model);
  const g = model.geometry;
  return withCsg((_csg, scope) => {
    const flat = (solid: Manifold, frontDown = 0) => {
      const turned = scope.track(solid.rotate([frontDown ? -90 : 90, 0, 0]));
      return manifoldToGeometry(scope.track(turned.translate(0, 0, frontDown)));
    };
    return [
      // Wood side down: the brackets stand up with their slots open at the top.
      { key: "rail", geometry: manifoldToGeometry(scope.track(buildRail(scope, spec, g).rotate([180, 0, 0]))) },
      { key: "button", geometry: flat(buildButton(scope, spec, g), spec.neckLength + g.button.cap) },
      { key: "spacer", geometry: flat(buildSpacer(scope, spec, g)) },
      { key: "marker", geometry: flat(buildMarker(scope, spec, g)) },
    ];
  });
}

const isSetting = (params: ModelParams) => getParam(params, "view") >= 0.5;

/** The rail when hung, or the spacer while the buttons are being set. On the viewer's floor. */
export function createSconceKeyholeRailViewGeometry(params: ModelParams, model: SconceKeyholeRailModelDefinition) {
  const spec = getSconceKeyholeRailSpec(params, model);
  return withCsg((_csg, scope) =>
    manifoldToGeometry((isSetting(params) ? buildSpacer : buildRail)(scope, spec, model.geometry))).translate(0, 0, spec.spacerHeight);
}

export function createSconceKeyholeRailPreviewParts(params: ModelParams, model: SconceKeyholeRailModelDefinition): ScenePart[] {
  const spec = getSconceKeyholeRailSpec(params, model);
  const g = model.geometry;
  const rod = (r0: number, r1: number, length: number) => new THREE.CylinderGeometry(r0, r1, length, 40);
  const parts: ScenePart[] = [];
  const front = spec.neckLength + g.button.cap;
  const cone = (spec.headRadius - spec.shank / 2) / tan(g.button.headDegrees / 2);
  const into = 28;
  [-1, 1].forEach((side, i) => {
    const x = (side * spec.spacing) / 2;
    // Shown with each screw off its mark in another direction, and the button turned to suit.
    const angle = i ? 2.5 : 0.6;
    const off: Vec2 = [Math.cos(angle) * spec.wiggle * 0.8, Math.sin(angle) * spec.wiggle * 0.8];
    const screw = (geometry: THREE.BufferGeometry, y: number) => geometry.translate(x + off[0], y, spec.center + off[1]);
    parts.push(
      { key: `button-${i + 1}`, material: "accent", geometry: withCsg((_csg, scope) => manifoldToGeometry(buildButton(scope, spec, g))).rotateY(-angle).translate(x, 0, spec.center) },
      { key: `wall-screw-head-${i + 1}`, material: "metal", geometry: screw(rod(spec.headRadius, spec.shank / 2, cone), front - 0.2 - cone / 2) },
      { key: `wall-screw-${i + 1}`, material: "metal", geometry: screw(rod(spec.shank / 2, spec.shank / 2, front - cone + into), (front - cone - into) / 2) },
    );
  });
  if (!isSetting(params)) {
    const board = spec.length * 0.42;
    parts.push({ key: "oak-top", material: "wood", geometry: new THREE.BoxGeometry(board, 70, spec.top).translate(spec.length / 2 + 8 - board / 2, 35, spec.top / 2) });
    const { shaft, head, headDegrees } = g.lightScrew;
    const rim = head / 2 - 0.15;
    const lightCone = (rim - shaft / 2) / tan(headDegrees / 2);
    const shank = (spec.lightScrew ?? spec.longestLightScrew) - lightCone;
    spec.lightScrews.forEach((x, i) => {
      const place = (geometry: THREE.BufferGeometry, along: number) => geometry.rotateX(Math.PI / 4).translate(x, spec.seat[0] + along * S, spec.seat[1] + along * S);
      parts.push(
        { key: `light-screw-head-${i + 1}`, material: "brass", geometry: place(rod(shaft / 2, rim, lightCone), 0.1 + lightCone / 2) },
        { key: `light-screw-${i + 1}`, material: "brass", geometry: place(rod(shaft / 2, shaft / 2, shank), 0.1 + lightCone + shank / 2) },
      );
    });
  }
  for (const { geometry } of parts) geometry.translate(0, 0, spec.spacerHeight);
  return parts;
}

export function getSconceKeyholeRailDimensions(params: ModelParams, model: SconceKeyholeRailModelDefinition): ModelDimensions {
  const { length, spacerHeight } = getSconceKeyholeRailSpec(params, model);
  return { length, width: model.geometry.ridge.front, height: spacerHeight };
}

export function updateSconceKeyholeRailGuide(mesh: THREE.Mesh, params: ModelParams, model: SconceKeyholeRailModelDefinition) {
  const { length, width, height } = getSconceKeyholeRailDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, width / 2, height / 2);
}

// ------------------------------------------------------------ Limits, audit

export function getSconceKeyholeRailLimits(model: SconceKeyholeRailModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  if (key === "wiggle") {
    // A bigger button needs a taller opening. Find the largest that still lifts on.
    const fits = (wiggle: number) => getSconceKeyholeRailSpec({ ...params, wiggle }, model).neededGap <= getParam(params, "gapHeight") + 1e-9;
    while (limits.max > limits.min && !fits(limits.max)) limits.max = Math.round(10 * limits.max - 1) / 10;
  }
  return limits;
}

export function getSconceKeyholeRailStatus(params: ModelParams, unit: LengthUnit, model: SconceKeyholeRailModelDefinition) {
  const spec = getSconceKeyholeRailSpec(params, model);
  return [
    `Wall screws ${formatLength(spec.spacing, unit)} apart`,
    `Each can miss by ${spec.wiggle.toFixed(1)} mm in any direction`,
    `Lift ${formatLength(spec.lift, unit)} to take it off`,
  ];
}

export function getSconceKeyholeRailAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: SconceKeyholeRailModelDefinition): AuditItem {
  const spec = getSconceKeyholeRailSpec(params, model);
  const g = model.geometry;
  const item = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "openingFit":
      return item(`Needs ${spec.neededGap.toFixed(1)} mm to lift on, in ${spec.gap.toFixed(1)} mm`, spec.neededGap <= spec.gap + 1e-6);
    case "wiggle":
      return item(`±${spec.wiggle.toFixed(1)} mm in any direction at each screw`, spec.wiggle >= 2);
    case "capture":
      return item(`Slots open ${g.tab.belowCenter.toFixed(1)} mm wider on each side at the bottom`);
    case "hold":
      return item(`${(spec.cap - spec.neck).toFixed(1)} mm button rim in front of each bracket · ${g.tab.rampRise.toFixed(1)} mm ramp`, spec.cap - spec.neck >= 2);
    case "lightScrews": {
      const bite = (spec.lightScrew ?? 0) - spec.inPlastic;
      return item(spec.lightScrew ? `${g.lightScrew.count} × ${formatLength(spec.lightScrew, "in")} #6 at 45° · ${bite.toFixed(1)} mm into the wood` : "The top board is too thin", bite >= 9);
    }
    case "bedFit":
      return item(`${spec.length.toFixed(0)} mm long on a ${g.bedSize} mm bed`, spec.length <= g.bedSize - 2 * g.bedMargin);
    case "printOrientation":
      return item("Everything flat side down · no supports");
    default:
      return item("Unsupported audit check", false);
  }
}
