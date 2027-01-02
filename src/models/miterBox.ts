import type { Manifold, Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { formatLength } from "../units";
import {
  extrudeInFrame,
  getCsg,
  manifoldToGeometry,
  subtractAll,
  unionAll,
  withCsg,
  type CsgScope,
} from "./csg";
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

export type MiterBoxModelDefinition = ModelConfig & {
  viewer: "miter-box-v1";
  geometry: {
    bedSize: number;
    bedMargin: number;
    gutterWidth: number;
    minimumWeb: number;
    endMargin: number;
    slotLeadIn: number;
    minimumFloorUnderCut: number;
    minimumFloorUnderHead: number;
    headRecess: number;
    screwSlotMargin: number;
    screwEndMargin: number;
    gaugeClearances: number[];
    gaugeStation: number;
    gaugeHeight: number;
    gaugeSlotDepth: number;
  };
};

// A U-shaped channel that holds the work while slots in both walls guide a saw.
//
// Coordinates (mm): X = along the work, Y = across it, Z = up. The underside is
// on Z = 0, which is also the build-plate face. The work lies on a platform
// that stops short of both walls, leaving a gutter on each side for sawdust.
//
// Angles are miter angles: 0° is a square cut, and a slot at angle a follows
// x = center + y · tan(a).

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const EPSILON = 1e-6;

export type MiterBoxSlot = {
  key: string;
  angle: number;
  /** Where the slot crosses the centerline of the box. */
  x: number;
  tangent: number;
  /** Half the slot's width, measured along the wall. */
  halfWidth: number;
};

function placeSlots(params: ModelParams, model: MiterBoxModelDefinition, slotWidth: number, innerWidth: number, outerWidth: number) {
  const web = model.geometry.minimumWeb;
  const slot = (key: string, angle: number): MiterBoxSlot => ({
    key,
    angle,
    x: 0,
    tangent: Math.tan(rad(angle)),
    halfWidth: slotWidth / 2 / Math.cos(rad(angle)),
  });
  const miter = getParam(params, "miterAngle");
  const main = [slot("left", -miter), slot("right", miter)];
  if (getParam(params, "squareCut") >= 0.5) main.splice(1, 0, slot("square", 0));
  const extra = getParam(params, "extraCut") >= 0.5 ? [slot("extra", getParam(params, "extraAngle"))] : [];

  // Crossed slots share one center. The wall left standing between two of them
  // is narrowest at the inner face.
  const crossedWeb = Math.min(
    ...main.slice(1).map((next, i) =>
      ((next.tangent - main[i].tangent) * innerWidth) / 2 - next.halfWidth - main[i].halfWidth),
  );
  const crossedRequested = getParam(params, "slotLayout") >= 0.5;
  const crossed = crossedRequested && crossedWeb >= web - EPSILON;

  const placed: MiterBoxSlot[] = crossed ? [...main] : [];
  const queue = crossed ? extra : [...main, ...extra].sort((a, b) => a.angle - b.angle);
  for (const next of queue) {
    if (placed.length > 0) {
      next.x = Math.max(
        ...placed.map((p) =>
          p.x + (Math.abs(next.tangent - p.tangent) * outerWidth) / 2 + next.halfWidth + p.halfWidth + web),
      );
    }
    placed.push(next);
  }
  const reach = (s: MiterBoxSlot) => (Math.abs(s.tangent) * outerWidth) / 2 + s.halfWidth;
  const low = Math.min(...placed.map((s) => s.x - reach(s)));
  const high = Math.max(...placed.map((s) => s.x + reach(s)));
  for (const s of placed) s.x -= (low + high) / 2;
  return { slots: placed, span: high - low, crossed, crossedRequested, crossedWeb };
}

export function getMiterBoxSpec(params: ModelParams, model: MiterBoxModelDefinition) {
  const g = model.geometry;
  const workWidth = getParam(params, "workWidth");
  const workHeight = getParam(params, "workHeight");
  const wallThickness = getParam(params, "wallThickness");
  const innerWidth = workWidth + getParam(params, "workClearance");
  const outerWidth = innerWidth + wallThickness * 2;
  const platformTop = getParam(params, "floorThickness") + getParam(params, "platformHeight");
  const height = platformTop + workHeight + getParam(params, "guideHeight");
  const cutDepth = getParam(params, "cutDepth");
  const bladeKerf = getParam(params, "bladeKerf");
  const bladeClearance = getParam(params, "bladeClearance");
  const slotWidth = bladeKerf + bladeClearance;
  const layout = placeSlots(params, model, slotWidth, innerWidth, outerWidth);
  const requiredLength = layout.span + g.endMargin * 2;
  // Turning on another slot can need more length than was asked for.
  const length = Math.max(getParam(params, "boxLength"), requiredLength);
  const slotBottom = platformTop - cutDepth;
  const screwDiameter = getParam(params, "screwDiameter");
  const headDiameter = getParam(params, "headDiameter");

  // One screw near each end, moved inward until its head is clear of every slot.
  const wantsScrews = getParam(params, "screwHoles") >= 0.5;
  const isClear = (x: number) => layout.slots.every((s) =>
    Math.abs(x - s.x) * Math.cos(rad(s.angle)) >= slotWidth / 2 + headDiameter / 2 + g.screwSlotMargin);
  const findHole = (side: -1 | 1) => {
    for (let x = length / 2 - headDiameter / 2 - g.screwEndMargin; x >= headDiameter; x -= 0.5) {
      if (isClear(side * x)) return [side * x];
    }
    return [];
  };
  const usable = g.bedSize - g.bedMargin * 2;
  const steepest = Math.min(...layout.slots.map((s) => outerWidth / Math.cos(rad(s.angle))));
  return {
    ...layout,
    workWidth,
    workHeight,
    wallThickness,
    innerWidth,
    outerWidth,
    platformWidth: innerWidth - g.gutterWidth * 2,
    floorThickness: getParam(params, "floorThickness"),
    platformTop,
    height,
    length,
    requiredLength,
    cutDepth,
    bladeKerf,
    bladeClearance,
    slotWidth,
    slotBottom,
    /** Most the saw can turn in its slot, using the shortest guided length. */
    wanderDegrees: (Math.atan(bladeClearance / steepest) * 180) / Math.PI,
    sawDepth: height - slotBottom,
    wantsScrews,
    screwXs: wantsScrews ? [...findHole(-1), ...findHole(1)] : [],
    screwDiameter,
    headDiameter,
    usable,
    fitsBed: length <= usable + EPSILON && outerWidth <= usable + EPSILON,
  };
}

export type MiterBoxSpec = ReturnType<typeof getMiterBoxSpec>;

/** Slot outline across the blade, widened at the top so the saw drops in. */
function slotOutline(width: number, bottom: number, top: number, lead: number): Vec2[] {
  const half = width / 2;
  return [
    [-half, bottom],
    [half, bottom],
    [half, top - lead],
    [half + lead, top],
    [half + lead, top + 1],
    [-half - lead, top + 1],
    [-half - lead, top],
    [-half, top - lead],
  ];
}

function box(scope: CsgScope, [x0, y0, z0]: number[], [x1, y1, z1]: number[]): Manifold {
  const { Manifold } = getCsg();
  const cube = scope.track(Manifold.cube([x1 - x0, y1 - y0, z1 - z0]));
  return scope.track(cube.translate(x0, y0, z0));
}

export function createMiterBoxGeometry(params: ModelParams, model: MiterBoxModelDefinition) {
  const spec = getMiterBoxSpec(params, model);
  const g = model.geometry;
  return withCsg((_, scope) => {
    const { Manifold } = getCsg();
    const x = spec.length / 2;
    const outer = spec.outerWidth / 2;
    const inner = spec.innerWidth / 2;
    const platform = spec.platformWidth / 2;
    // U channel with a raised platform, drawn across the box and run along it.
    const channel = extrudeInFrame(
      scope,
      { origin: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] },
      [
        [-outer, 0],
        [outer, 0],
        [outer, spec.height],
        [inner, spec.height],
        [inner, spec.floorThickness],
        [platform, spec.floorThickness],
        [platform, spec.platformTop],
        [-platform, spec.platformTop],
        [-platform, spec.floorThickness],
        [-inner, spec.floorThickness],
        [-inner, spec.height],
        [-outer, spec.height],
      ],
      -x,
      x,
    );
    const cutters: Manifold[] = spec.slots.map((slot) => {
      const [sin, cos] = [Math.sin(rad(slot.angle)), Math.cos(rad(slot.angle))];
      const reach = outer / cos + 10;
      return extrudeInFrame(
        scope,
        { origin: [slot.x, 0, 0], u: [cos, -sin, 0], v: [0, 0, 1], w: [-sin, -cos, 0] },
        slotOutline(spec.slotWidth, spec.slotBottom, spec.height, g.slotLeadIn),
        -reach,
        reach,
      );
    });
    for (const screwX of spec.screwXs) {
      const shank = spec.screwDiameter / 2;
      const head = spec.headDiameter / 2;
      const seat = spec.platformTop - g.headRecess;
      const parts = [
        scope.track(Manifold.cylinder(spec.platformTop + 2, shank, shank, 48)).translate(screwX, 0, -1),
        scope.track(Manifold.cylinder(head - shank, shank, head, 48)).translate(screwX, 0, seat - (head - shank)),
        scope.track(Manifold.cylinder(g.headRecess + 1, head, head, 48)).translate(screwX, 0, seat),
      ];
      cutters.push(unionAll(scope, parts.map((part) => scope.track(part))));
    }
    return manifoldToGeometry(subtractAll(scope, channel, cutters));
  });
}

/**
 * A short bar as thick as the box wall, with one slot for each clearance. The
 * number of notches under a slot tells which one it is.
 */
export function createMiterBoxGaugeGeometry(params: ModelParams, model: MiterBoxModelDefinition) {
  const spec = getMiterBoxSpec(params, model);
  const g = model.geometry;
  const length = g.gaugeClearances.length * g.gaugeStation;
  const half = spec.wallThickness / 2;
  return withCsg((_, scope) => {
    const body = box(scope, [-length / 2, -half, 0], [length / 2, half, g.gaugeHeight]);
    const cutters = g.gaugeClearances.flatMap((clearance, index) => {
      const x = -length / 2 + (index + 0.5) * g.gaugeStation;
      const slot = extrudeInFrame(
        scope,
        { origin: [x, 0, 0], u: [1, 0, 0], v: [0, 0, 1], w: [0, -1, 0] },
        slotOutline(spec.bladeKerf + clearance, g.gaugeHeight - g.gaugeSlotDepth, g.gaugeHeight, g.slotLeadIn),
        -half - 1,
        half + 1,
      );
      const notches = Array.from({ length: index + 1 }, (_unused, n) => {
        const center = x + (n - index / 2) * 2.2;
        return box(scope, [center - 0.6, -half - 1, 1], [center + 0.6, -half + 0.6, 5]);
      });
      return [slot, ...notches];
    });
    return manifoldToGeometry(subtractAll(scope, body, cutters));
  });
}

export function createMiterBoxPartGeometries(params: ModelParams, model: MiterBoxModelDefinition) {
  return [
    { key: "box", geometry: createMiterBoxGeometry(params, model) },
    { key: "blade-gauge", geometry: createMiterBoxGaugeGeometry(params, model) },
  ];
}

/** The work, pushed against the far wall, and a saw blade resting in a slot. */
export function createMiterBoxPreviewParts(params: ModelParams, model: MiterBoxModelDefinition) {
  const spec = getMiterBoxSpec(params, model);
  const work = new THREE.BoxGeometry(spec.length + 50, spec.workWidth, spec.workHeight);
  work.translate(0, (spec.innerWidth - spec.workWidth) / 2, spec.platformTop + spec.workHeight / 2);
  // From the default camera this slot is seen nearly edge-on, so the blade hides little.
  const slot = spec.slots.find(({ key }) => key === "left")!;
  const bladeHeight = spec.sawDepth + 18;
  const blade = new THREE.BoxGeometry(spec.bladeKerf, spec.outerWidth / Math.cos(rad(slot.angle)) + 90, bladeHeight);
  blade.rotateZ(-rad(slot.angle));
  blade.translate(slot.x, 0, spec.slotBottom + bladeHeight / 2);
  return [
    { key: "workpiece", material: "wood" as const, geometry: work as THREE.BufferGeometry },
    { key: "saw-blade", material: "blade" as const, geometry: blade as THREE.BufferGeometry },
  ];
}

export function getMiterBoxDimensions(params: ModelParams, model: MiterBoxModelDefinition): ModelDimensions {
  const spec = getMiterBoxSpec(params, model);
  return { length: spec.length, width: spec.outerWidth, height: spec.height };
}

export function updateMiterBoxGuide(mesh: THREE.Mesh, params: ModelParams, model: MiterBoxModelDefinition) {
  const { length, width, height } = getMiterBoxDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, 0, height / 2);
}

export function getMiterBoxParameterLimits(model: MiterBoxModelDefinition, params: ModelParams, key: string): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const g = model.geometry;
  const floor = getParam(params, "floorThickness");
  const platform = getParam(params, "platformHeight");
  const cut = getParam(params, "cutDepth");
  const head = getParam(params, "headDiameter");
  const shank = getParam(params, "screwDiameter");
  // Plastic needed under the platform surface by the saw cut and the screw head.
  const base = Math.max(cut + g.minimumFloorUnderCut, (head - shank) / 2 + g.headRecess + g.minimumFloorUnderHead);
  if (key === "boxLength") {
    limits.min = Math.min(limits.max, Math.max(limits.min, getMiterBoxSpec(params, model).requiredLength));
  } else if (key === "floorThickness") {
    limits.min = Math.max(limits.min, base - platform);
  } else if (key === "platformHeight") {
    limits.min = Math.max(limits.min, base - floor);
  } else if (key === "cutDepth") {
    limits.max = Math.min(limits.max, floor + platform - g.minimumFloorUnderCut);
  } else if (key === "headDiameter") {
    limits.min = Math.max(limits.min, shank + 1);
    limits.max = Math.min(
      limits.max,
      shank + 2 * (floor + platform - g.headRecess - g.minimumFloorUnderHead),
      getParam(params, "workWidth") + getParam(params, "workClearance") - g.gutterWidth * 2,
    );
  }
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

const degrees = (angle: number) => `${Number(Math.abs(angle).toFixed(2))}°`;

export function listMiterBoxAngles(spec: MiterBoxSpec) {
  return [...spec.slots]
    .sort((a, b) => a.angle - b.angle)
    .map(({ angle }) => (Math.abs(angle) < EPSILON ? "square" : `${degrees(angle)} ${angle < 0 ? "left" : "right"}`))
    .join(", ");
}

export function getMiterBoxStatusItems(params: ModelParams, unit: LengthUnit, model: MiterBoxModelDefinition) {
  const spec = getMiterBoxSpec(params, model);
  return [
    `Work up to ${formatLength(spec.workWidth, unit)} × ${formatLength(spec.workHeight, unit)}`,
    `Cuts ${listMiterBoxAngles(spec)}`,
    `Slot ${spec.slotWidth.toFixed(2)} mm`,
    `Box ${formatLength(spec.length, unit)} long`,
  ];
}

export function getMiterBoxAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: MiterBoxModelDefinition,
): AuditItem {
  const spec = getMiterBoxSpec(params, model);
  const size = (value: number) => formatLength(value, unit);
  const result = (ok: boolean, value: string): AuditItem => ({
    label: check.label,
    value,
    status: ok ? "pass" : "warn",
  });
  switch (check.key) {
    case "workFit":
      return result(true, `${size(spec.workWidth)} × ${size(spec.workHeight)} work in a ${size(spec.innerWidth)} channel`);
    case "cutAngles":
      return result(true, listMiterBoxAngles(spec));
    case "slotLayout":
      return spec.crossedRequested && !spec.crossed
        ? result(false, `Side by side: crossing would leave only ${size(Math.max(0, spec.crossedWeb))} of wall between slots`)
        : result(true, `${spec.crossed ? "Crossed" : "Side by side"} · at least ${size(model.geometry.minimumWeb)} of wall between slots`);
    case "slotWidth":
      return result(true, `${spec.slotWidth.toFixed(2)} mm for a ${spec.bladeKerf.toFixed(2)} mm kerf · confirm with the gauge`);
    case "bladeWander":
      return result(spec.wanderDegrees <= 0.5, `Up to ±${spec.wanderDegrees.toFixed(2)}° from ${spec.bladeClearance.toFixed(2)} mm of play`);
    case "sawDepth":
      return result(true, `Needs ${size(spec.sawDepth)} of blade below the spine`);
    case "cutThrough":
      return result(true, `${size(spec.cutDepth)} into the platform · ${size(spec.slotBottom)} left below`);
    case "mounting":
      if (!spec.wantsScrews) return result(true, "No screw holes · clamp the box to the bench");
      return result(
        spec.screwXs.length === 2,
        spec.screwXs.length === 2
          ? `2 countersunk ${size(spec.screwDiameter)} holes, clear of every slot`
          : `Room for only ${spec.screwXs.length} of 2 holes · use a longer box`,
      );
    case "boxEnvelope":
      return result(true, `${size(spec.length)} × ${size(spec.outerWidth)} × ${size(spec.height)}`);
    case "printFit":
      return result(
        spec.fitsBed,
        spec.fitsBed
          ? `Fits the ${model.geometry.bedSize} mm bed`
          : `${size(spec.length)} is too long for the ${model.geometry.bedSize} mm bed · cross the slots or use fewer`,
      );
    case "printOrientation":
      return result(true, "Base down, as shown · no supports");
    default:
      return result(false, "Unsupported audit check");
  }
}
