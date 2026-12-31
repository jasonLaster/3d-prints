/**
 * Drag handles that edit real parameters. A definition only says where the
 * handle sits for given parameters. The drag direction and how far a
 * millimeter of drag moves the parameter both follow from that, so a handle
 * cannot drift from the geometry it controls.
 */
import * as THREE from "three";
import { getDrillBitHolderLayout } from "../models/drillBitHolder";
import { getMiterSledBracketSpec } from "../models/miterSledBracket";
import { getParam } from "../models/shared";
import type {
  DrillBitHolderModelDefinition,
  LengthUnit,
  MiterSledBracketModelDefinition,
  ModelConfig,
  ModelParams,
} from "../models/types";

export type HandleDefinition = {
  parameter: string;
  label: string;
  /** Handle anchor in viewer coordinates (mm). */
  position: (params: ModelParams) => THREE.Vector3;
};

export function getHandles(model: ModelConfig): HandleDefinition[] {
  if (model.viewer === "miter-sled-bracket-v1") {
    const bracket = model as MiterSledBracketModelDefinition;
    // Plan coordinates of the bracket, mirrored for the left-of-blade hand and
    // centered the way the preview is.
    const place = (params: ModelParams, plan: (leg: number) => [number, number, number]) => {
      const { bladeSide, leg } = getMiterSledBracketSpec(params, bracket);
      const [x, y, z] = plan(leg);
      return new THREE.Vector3((bladeSide === "left" ? leg - x : x) - leg / 2, y - leg / 2, z);
    };
    return [
      {
        parameter: "legLength",
        label: "Leg length",
        position: (params) => place(params, (leg) => [0, leg, getParam(params, "plateThickness")]),
      },
      {
        parameter: "flangeHeight",
        label: "Flange height",
        position: (params) =>
          place(params, (leg) => [leg / 2, leg / 2, getMiterSledBracketSpec(params, bracket).flangeTop]),
      },
    ];
  }
  if (model.viewer === "drill-bit-holder-v1") {
    const holder = model as DrillBitHolderModelDefinition;
    return [
      {
        parameter: "holderHeight",
        label: "Holder height",
        position: (params) => new THREE.Vector3(0, 0, getParam(params, "holderHeight")),
      },
      {
        parameter: "edgeMargin",
        label: "Edge margin",
        position: (params) => {
          const { width, height } = getDrillBitHolderLayout(params, holder);
          return new THREE.Vector3(0, -width / 2, height / 2);
        },
      },
    ];
  }
  return [];
}

/** Unit drag direction, and how far the handle travels per mm of parameter. */
export function handleMotion(handle: HandleDefinition, params: ModelParams) {
  const step = 0.01;
  const value = getParam(params, handle.parameter);
  const travel = handle
    .position({ ...params, [handle.parameter]: value + step })
    .sub(handle.position({ ...params, [handle.parameter]: value - step }))
    .divideScalar(2 * step);
  const gain = travel.length();
  return { direction: travel.divideScalar(gain || 1), gain };
}

/** Round to a step that reads well in the current unit. */
export function snapToUnit(valueMm: number, unit: LengthUnit, fine = false) {
  const step = unit === "in" ? 25.4 / (fine ? 64 : 16) : fine ? 0.1 : 0.5;
  return Math.round(valueMm / step) * step;
}

/** Parameter along the line `origin + t·direction` closest to a view ray. */
export function closestOnAxis(origin: THREE.Vector3, direction: THREE.Vector3, ray: THREE.Ray) {
  const offset = origin.clone().sub(ray.origin);
  const b = direction.dot(ray.direction);
  const denominator = 1 - b * b;
  // Looking straight down the axis: a drag cannot say how far to go.
  if (denominator < 1e-3) return null;
  return (b * ray.direction.dot(offset) - direction.dot(offset)) / denominator;
}
