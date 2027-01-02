import type { CrossSection, Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { formatLength } from "../units";
import { getCsg, manifoldToGeometry, subtractAll, withCsg, type CsgScope } from "./csg";
import type { ScenePart } from "./definition";
import { getParam, getParameter } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  BaseModelDefinition,
  LengthUnit,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

export type FlutedCableBoxModelDefinition = BaseModelDefinition & {
  viewer: "fluted-cable-box-v1";
  geometry: {
    mainAxis: { x: number; y: number; z?: number };
    floorThickness: number;
    lidTop: number;
    lidOverhang: number;
    lidChamfer: number;
    insertHeight: number;
    insertWall: number;
    /** The widest slot as a share of the box width. Beyond it the end wall is mostly gone. */
    maximumSlotShare: number;
    /** The deepest flute as a share of its spacing. Deeper ones get steep sides. */
    maximumFluteShare: number;
    samplesPerFlute: number;
    capSegments: number;
    bedLimit: number;
    testLength: number;
    testHeight: number;
  };
  parts: { key: "box" | "lid"; label: string; quantity: number; fileName: string; url: string }[];
};
type Config = FlutedCableBoxModelDefinition;
type Slot = { side: 1 | -1; width: number; bottom: number };

/** A whole, even number of flutes, as close to the wanted spacing as that allows. */
export function countFlutes(perimeter: number, spacing: number) {
  return Math.max(2, Math.round(perimeter / spacing / 2) * 2);
}

export function getFlutedCableBoxSpec(params: ModelParams, { geometry: g }: Config) {
  const value = (key: string) => getParam(params, key);
  const length = value("length");
  const width = value("width");
  const height = value("height");
  const wall = value("wallThickness");
  const fluteDepth = value("fluteDepth");
  const lidClearance = value("lidClearance");
  const bodyHeight = height - g.lidTop;
  // The capsule through the bottom of every flute.
  const core = { length: length - (g.lidOverhang + fluteDepth) * 2, width: width - (g.lidOverhang + fluteDepth) * 2 };
  const perimeter = (core.length - core.width) * 2 + Math.PI * core.width;
  const flutes = countFlutes(perimeter, value("fluteSpacing"));
  const inset = (amount: number) => ({ length: core.length - amount * 2, width: core.width - amount * 2 });
  return {
    length, width, height, wall, fluteDepth, lidClearance, bodyHeight, core, perimeter, flutes,
    flutePitch: perimeter / flutes,
    interior: { ...inset(wall), height: bodyHeight - g.floorThickness },
    insert: inset(wall + lidClearance),
    insertInside: inset(wall + lidClearance + g.insertWall),
    insertBottom: bodyHeight - g.insertHeight,
    // The wide slot is on the +X end.
    slots: [
      { side: 1, width: value("wideSlotWidth"), bottom: value("wideSlotBottom") },
      { side: -1, width: value("narrowSlotWidth"), bottom: value("narrowSlotBottom") },
    ] as Slot[],
  };
}
type Spec = ReturnType<typeof getFlutedCableBoxSpec>;

/** A point on a capsule `distance` along it from the middle of the +X end, and the way out. */
function capsulePoint({ length, width }: { length: number; width: number }, distance: number): { point: Vec2; normal: Vec2 } {
  const radius = width / 2;
  const straight = length - width;
  const quarter = (Math.PI / 2) * radius;
  const half = quarter * 2 + straight;
  // The second half is the first one turned by 180°.
  const turned = distance >= half;
  const d = turned ? distance - half : distance;
  let point: Vec2;
  let normal: Vec2;
  if (d < quarter) {
    normal = [Math.cos(d / radius), Math.sin(d / radius)];
    point = [straight / 2 + normal[0] * radius, normal[1] * radius];
  } else if (d <= quarter + straight) {
    normal = [0, 1];
    point = [straight / 2 - (d - quarter), radius];
  } else {
    const angle = (d - straight) / radius;
    normal = [Math.cos(angle), Math.sin(angle)];
    point = [-straight / 2 + normal[0] * radius, normal[1] * radius];
  }
  return turned ? { point: [-point[0], -point[1]], normal: [-normal[0], -normal[1]] } : { point, normal };
}

/** The outside of the box. Each flute spans exactly one share of the perimeter, so the last meets the first. */
function flutedOutline(spec: Spec, { geometry: g }: Config): Vec2[] {
  const samples = spec.flutes * g.samplesPerFlute;
  return Array.from({ length: samples }, (_, i): Vec2 => {
    const { point, normal } = capsulePoint(spec.core, (i / samples) * spec.perimeter);
    const out = (spec.fluteDepth / 2) * (1 - Math.cos((i / g.samplesPerFlute) * Math.PI * 2));
    return [point[0] + normal[0] * out, point[1] + normal[1] * out];
  });
}

function capsuleOutline(size: { length: number; width: number }, { geometry: g }: Config): Vec2[] {
  const radius = size.width / 2;
  const x = (size.length - size.width) / 2;
  return [1, -1].flatMap((side) =>
    Array.from({ length: g.capSegments + 1 }, (_, i): Vec2 => {
      const angle = -Math.PI / 2 + (i / g.capSegments) * Math.PI;
      return [side * (x + Math.cos(angle) * radius), side * Math.sin(angle) * radius];
    }),
  );
}

function prism(scope: CsgScope, section: CrossSection, z0: number, z1: number): Manifold {
  return scope.track(scope.track(getCsg().Manifold.extrude(section, z1 - z0)).translate(0, 0, z0));
}

/** The box without its slots. */
function createShell(scope: CsgScope, spec: Spec, model: Config): Manifold {
  const { CrossSection } = getCsg();
  const outer = scope.track(new CrossSection([flutedOutline(spec, model)]));
  const inner = scope.track(scope.track(outer.offset(-spec.wall, "Round", 2, 64)).simplify(0.005));
  return scope.track(
    prism(scope, outer, 0, spec.bodyHeight).subtract(prism(scope, inner, model.geometry.floorThickness, spec.bodyHeight + 1)),
  );
}

function createSlot(scope: CsgScope, { side, width, bottom }: Slot, spec: Spec): Manifold {
  const { Manifold } = getCsg();
  const radius = spec.core.width / 2 + spec.fluteDepth;
  // The end is round, so the edges of a wide slot sit farther back than its middle.
  const back = radius - Math.sqrt(Math.max(0, radius ** 2 - (width / 2) ** 2));
  const depth = back + spec.wall + spec.fluteDepth * 2 + 1;
  const end = spec.core.length / 2 + spec.fluteDepth;
  const cutter = scope.track(Manifold.cube([depth + 1, width, spec.bodyHeight + 1 - bottom]));
  return scope.track(cutter.translate(side > 0 ? end - depth : -end - 1, -width / 2, bottom));
}

export function createFlutedCableBoxGeometry(params: ModelParams, model: Config) {
  const spec = getFlutedCableBoxSpec(params, model);
  return withCsg((_, scope) =>
    manifoldToGeometry(
      subtractAll(scope, createShell(scope, spec, model), spec.slots.map((slot) => createSlot(scope, slot, spec))),
    ),
  );
}

/** The lid, lying on its top face as it prints. */
export function createFlutedCableBoxLidGeometry(params: ModelParams, model: Config) {
  const spec = getFlutedCableBoxSpec(params, model);
  const { insertHeight, lidChamfer, lidTop } = model.geometry;
  return withCsg(({ CrossSection, Manifold }, scope) => {
    const ring = (inset: number, z: number) =>
      capsuleOutline({ length: spec.length - inset * 2, width: spec.width - inset * 2 }, model)
        .map(([x, y]): [number, number, number] => [x, y, z]);
    const plate = scope.track(Manifold.hull([...ring(lidChamfer, 0), ...ring(0, lidChamfer), ...ring(0, lidTop)]));
    const outside = scope.track(new CrossSection([capsuleOutline(spec.insert, model)]));
    const inside = scope.track(new CrossSection([capsuleOutline(spec.insertInside, model)]));
    const insert = prism(scope, scope.track(outside.subtract(inside)), lidTop - 0.5, lidTop + insertHeight);
    return manifoldToGeometry(scope.track(plate.add(insert)));
  });
}

/** The lid turned over and set on the box. */
export function createPlacedFlutedCableBoxLidGeometry(params: ModelParams, model: Config) {
  return createFlutedCableBoxLidGeometry(params, model).rotateX(Math.PI).translate(0, 0, getParam(params, "height"));
}

export function createFlutedCableBoxPartGeometries(params: ModelParams, model: Config) {
  return [
    { key: "box" as const, geometry: createFlutedCableBoxGeometry(params, model) },
    { key: "lid" as const, geometry: createFlutedCableBoxLidGeometry(params, model) },
  ];
}

export function createFlutedCableBoxPreviewParts(params: ModelParams, model: Config): ScenePart[] {
  return [{ key: "lid", geometry: createPlacedFlutedCableBoxLidGeometry(params, model), material: "body" }];
}

/** The top of a shorter box and a lid to match, to try the fit first. */
export function createFlutedCableBoxFitTest(params: ModelParams, model: Config) {
  const { testHeight, testLength } = model.geometry;
  const length = Math.min(getParam(params, "length"), Math.max(testLength, getParam(params, "width") + 20));
  const short = { ...params, length };
  const spec = getFlutedCableBoxSpec(short, model);
  const cut = spec.bodyHeight - testHeight;
  const rim = withCsg((_, scope) => {
    const top = scope.track(createShell(scope, spec, model).trimByPlane([0, 0, 1], cut));
    return manifoldToGeometry(scope.track(top.translate(0, 0, -cut)));
  });
  return { rim, lid: createFlutedCableBoxLidGeometry(short, model), width: spec.width };
}

export function getFlutedCableBoxDimensions(params: ModelParams): ModelDimensions {
  return { length: getParam(params, "length"), width: getParam(params, "width"), height: getParam(params, "height") };
}

export function updateFlutedCableBoxGuide(mesh: THREE.Mesh, params: ModelParams) {
  const { length, width, height } = getFlutedCableBoxDimensions(params);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.z = height / 2;
}

/** Height needed above a slot's bottom: a square opening, then the lid and its insert. */
const slotRoom = (width: number, { geometry: g }: Config) => width + g.insertHeight + g.lidTop;

export function getFlutedCableBoxParameterLimits(model: Config, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const g = model.geometry;
  const spec = getFlutedCableBoxSpec(params, model);
  const atMost = (max: number) => { limits.max = Math.max(limits.min, Math.min(limits.max, max)); };
  const atLeast = (min: number) => { limits.min = Math.min(limits.max, Math.max(limits.min, min)); };
  switch (key) {
    case "length":
      atLeast(spec.width + 10);
      break;
    case "width":
      atLeast(Math.max(...spec.slots.map((slot) => slot.width)) / g.maximumSlotShare);
      atMost(spec.length - 10);
      break;
    case "height":
      atLeast(Math.max(...spec.slots.map((slot) => slot.bottom + slotRoom(slot.width, model))));
      break;
    case "fluteDepth":
      atMost(getParam(params, "fluteSpacing") * g.maximumFluteShare);
      break;
    case "fluteSpacing":
      atLeast(spec.fluteDepth / g.maximumFluteShare);
      break;
    case "wideSlotWidth":
    case "narrowSlotWidth": {
      const { bottom } = spec.slots[key === "wideSlotWidth" ? 0 : 1];
      atMost(Math.min(spec.width * g.maximumSlotShare, spec.height - bottom - slotRoom(0, model)));
      break;
    }
    case "wideSlotBottom":
    case "narrowSlotBottom": {
      const { width } = spec.slots[key === "wideSlotBottom" ? 0 : 1];
      atMost(spec.height - slotRoom(width, model));
      break;
    }
  }
  return limits;
}

export function getFlutedCableBoxAuditValue(check: AuditCheckDefinition, params: ModelParams, unit: LengthUnit, model: Config): AuditItem {
  const spec = getFlutedCableBoxSpec(params, model);
  const g = model.geometry;
  const f = (value: number) => formatLength(value, unit);
  const result = (ok: boolean, value: string): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "envelope":
      return result(true, `${f(spec.length)} × ${f(spec.width)} × ${f(spec.height)}, lid on`);
    case "interior":
      return result(true, `${f(spec.interior.length)} × ${f(spec.interior.width)} × ${f(spec.interior.height)}, round ends`);
    case "flutes":
      return spec.fluteDepth < 0.01
        ? result(true, "Smooth walls")
        : result(Number.isInteger(spec.flutes / 2), `${spec.flutes} whole flutes, ${f(spec.flutePitch)} apart`);
    case "wall":
      return result(spec.wall >= 1.2, `${f(spec.wall)}, following the flutes`);
    case "cableSlots":
      return result(
        spec.slots.every((slot) => slot.bottom >= g.floorThickness && slot.bottom + slotRoom(slot.width, model) <= spec.height + 0.01),
        spec.slots.map((slot) => `${f(slot.width)} wide from ${f(slot.bottom)} up`).join(" · "),
      );
    case "lidFit":
      return result(spec.lidClearance >= 0.2, `${f(spec.lidClearance)} per side at the flute bottoms · ${f(g.insertHeight)} deep`);
    case "lidOverhang":
      return result(true, `${f(g.lidOverhang)} past the flutes, to lift it by`);
    case "bedFit":
      return result(spec.length <= g.bedLimit, `${f(spec.length)} long, ${f(g.bedLimit)} limit`);
    case "printOrientation":
      return result(true, "Box upright, lid top face down · no supports");
    default:
      return result(false, "Unsupported audit check");
  }
}
