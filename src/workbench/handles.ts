/**
 * Drag handles that edit real parameters. A model's definition only says where
 * each handle sits for given parameters. The drag direction and how far a
 * millimeter of drag moves the parameter both follow from that, so a handle
 * cannot drift from the geometry it controls.
 */
import * as THREE from "three";
import type { ModelConfig } from "../models/definition";
import { getPrintDefinition } from "../models/registry";
import { getParam } from "../models/shared";
import type { LengthUnit, ModelParams } from "../models/types";

export type Handle = {
  parameter: string;
  label: string;
  fine: boolean;
  /** Handle anchor in viewer coordinates (mm). */
  position: (params: ModelParams) => THREE.Vector3;
};

/** The handles that apply at these settings. */
export function getHandles(model: ModelConfig, params: ModelParams): Handle[] {
  return (getPrintDefinition(model).handles ?? [])
    .filter(({ when }) => when?.(params) ?? true)
    .map(({ at, fine = false, label, parameter }) => ({
      parameter,
      label,
      fine,
      position: (values) => new THREE.Vector3(...at(values, model)),
    }));
}

/** Smallest change that reads well in the current unit. */
export function dragStep(unit: LengthUnit, fine = false) {
  return unit === "in" ? 25.4 / (fine ? 64 : 16) : fine ? 0.1 : 0.5;
}

/** Unit drag direction, and how far the handle travels per mm of parameter. */
export function handleMotion(handle: Handle, params: ModelParams) {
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
  const step = dragStep(unit, fine);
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
