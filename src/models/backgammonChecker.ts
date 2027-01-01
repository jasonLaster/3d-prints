import * as THREE from "three";
import { formatLength } from "../units";
import { getParam, getParameter, smoothStep } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  LengthUnit,
  ModelConfig,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

// A round checker with a spherical dish in the middle and fine radial flutes
// around it. One watertight polar mesh: rings from the top center, over the
// rounded rim, down the side and in to the bottom center.
//
// Coordinates (mm): Z is the axis, the flat bottom sits on Z = 0.

export type BackgammonCheckerModelDefinition = ModelConfig & {
  viewer: "backgammon-checker-v1";
  geometry: {
    /** Radius of the rounded top edge and size of the bottom chamfer. */
    edgeRound: number;
    /** Mesh steps per flute. */
    stepsPerFlute: number;
    minimumFloorThickness: number;
    /** Narrowest fluted ring between the dish and the rounded edge. */
    minimumRimWidth: number;
  };
};

export function getBackgammonCheckerSpec(
  params: ModelParams,
  { geometry }: BackgammonCheckerModelDefinition,
) {
  const radius = getParam(params, "diameter") / 2;
  const thickness = getParam(params, "thickness");
  const dishRadius = getParam(params, "dishDiameter") / 2;
  const dishDepth = getParam(params, "dishDepth");
  const rimDrop = getParam(params, "rimDrop");
  return {
    radius,
    thickness,
    dishRadius,
    dishDepth,
    rimDrop,
    fluteCount: Math.round(getParam(params, "fluteCount")),
    fluteDepth: getParam(params, "fluteDepth"),
    edgeRound: geometry.edgeRound,
    floor: thickness - rimDrop - dishDepth,
    rimWidth: radius - geometry.edgeRound - dishRadius,
    /** Width of one flute at the outer edge. */
    flutePitch: (2 * Math.PI * radius) / Math.round(getParam(params, "fluteCount")),
  };
}

export function createBackgammonCheckerGeometry(
  params: ModelParams,
  model: BackgammonCheckerModelDefinition,
) {
  const spec = getBackgammonCheckerSpec(params, model);
  const { radius, thickness, dishRadius, dishDepth, rimDrop, edgeRound, fluteCount, fluteDepth } = spec;
  const steps = fluteCount * model.geometry.stepsPerFlute;
  const lip = thickness - rimDrop;
  const flat = radius - edgeRound;
  const sphere = (dishRadius ** 2 + dishDepth ** 2) / (2 * dishDepth);

  const top = (r: number, angle: number) => {
    if (r < dishRadius) return lip - Math.sqrt(sphere ** 2 - r ** 2) + sphere - dishDepth;
    const across = Math.min(1, (r - dishRadius) / (flat - dishRadius));
    const rise = rimDrop * (0.9 * smoothStep(0, 1, across) + 0.1 * across);
    const groove = 0.5 - 0.5 * Math.cos(angle * fluteCount);
    const surface = lip + rise - groove * fluteDepth * smoothStep(dishRadius, dishRadius + 0.4, r);
    if (r <= flat) return surface;
    const round = 1 - Math.sqrt(Math.max(0, 1 - ((r - flat) / edgeRound) ** 2));
    return Math.min(surface, thickness - edgeRound * round);
  };

  const positions = [0, 0, top(0, 0)];
  const ring = (r: number, z: (angle: number) => number) => {
    for (let step = 0; step < steps; step += 1) {
      const angle = (2 * Math.PI * step) / steps;
      positions.push(r * Math.cos(angle), r * Math.sin(angle), z(angle));
    }
  };
  const radii: number[] = [];
  const spread = (from: number, to: number, count: number) => {
    for (let i = 0; i < count; i += 1) radii.push(from + ((to - from) * i) / count);
  };
  spread(dishRadius / 14, dishRadius, 13);
  spread(dishRadius, flat, Math.ceil((flat - dishRadius) / 0.5));
  spread(flat, radius, 6);
  radii.push(radius);
  for (const r of radii) ring(r, (angle) => top(r, angle));
  ring(radius, () => edgeRound);
  ring(flat, () => 0);
  positions.push(0, 0, 0);

  const ringCount = radii.length + 2;
  const vertex = (index: number, step: number) => 1 + index * steps + (step % steps);
  const bottom = 1 + ringCount * steps;
  const index: number[] = [];
  for (let step = 0; step < steps; step += 1) {
    index.push(0, vertex(0, step), vertex(0, step + 1));
    for (let i = 0; i < ringCount - 1; i += 1) {
      const [a, b] = [vertex(i, step), vertex(i, step + 1)];
      const [c, d] = [vertex(i + 1, step), vertex(i + 1, step + 1)];
      index.push(a, c, d, a, d, b);
    }
    index.push(vertex(ringCount - 1, step), bottom, vertex(ringCount - 1, step + 1));
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function getBackgammonCheckerDimensions(params: ModelParams): ModelDimensions {
  const diameter = getParam(params, "diameter");
  return { length: diameter, width: diameter, height: getParam(params, "thickness") };
}

export function updateBackgammonCheckerGuide(mesh: THREE.Mesh, params: ModelParams) {
  const { length, width, height } = getBackgammonCheckerDimensions(params);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.z = height / 2;
}

export function getBackgammonCheckerParameterLimits(
  model: BackgammonCheckerModelDefinition,
  params: ModelParams,
  key: string,
): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const { edgeRound, minimumFloorThickness, minimumRimWidth } = model.geometry;
  if (key === "dishDiameter") {
    const room = getParam(params, "diameter") - 2 * (edgeRound + minimumRimWidth);
    limits.max = Math.min(limits.max, room);
  } else if (key === "dishDepth") {
    limits.max = Math.min(
      limits.max,
      getParam(params, "thickness") - getParam(params, "rimDrop") - minimumFloorThickness,
      getParam(params, "dishDiameter") / 2,
    );
  }
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

export function getBackgammonCheckerStatusItems(params: ModelParams, unit: LengthUnit) {
  const show = (key: string) => formatLength(getParam(params, key), unit);
  return [
    `Checker ${show("diameter")} × ${show("thickness")}`,
    `Dish ${show("dishDiameter")} × ${show("dishDepth")}`,
    `${Math.round(getParam(params, "fluteCount"))} flutes`,
  ];
}

export function getBackgammonCheckerAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: BackgammonCheckerModelDefinition,
): AuditItem {
  const spec = getBackgammonCheckerSpec(params, model);
  const show = (value: number) => formatLength(value, unit);
  const row = (value: string, ok = true): AuditItem => ({
    label: check.label,
    value,
    status: ok ? "pass" : "warn",
  });
  switch (check.key) {
    case "checkerSize":
      return row(`${show(spec.radius * 2)} across × ${show(spec.thickness)} thick`);
    case "checkerDish":
      return row(`${show(spec.dishRadius * 2)} across × ${show(spec.dishDepth)} deep`);
    case "checkerFloor":
      return row(`${show(spec.floor)} under the dish`, spec.floor >= model.geometry.minimumFloorThickness - 1e-6);
    case "checkerFlutes":
      return spec.flutePitch >= 0.8
        ? row(`${spec.fluteCount} flutes, ${spec.flutePitch.toFixed(2)} mm apart at the edge`)
        : row(`${spec.flutePitch.toFixed(2)} mm apart · finer than a 0.4 mm nozzle can show`, false);
    case "printOrientation":
      return row("Flat bottom on the plate, dish up, no supports");
    default:
      return row("Unsupported audit check", false);
  }
}
