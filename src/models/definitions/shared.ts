import type { HandleDefinition, ModelConfig } from "../definition";
import { getParam, getParameter } from "../shared";
import type { LengthUnit, ModelParams } from "../types";
import { formatLength } from "../../units";

/** A number for a file name, without trailing zeros. */
export function compactNumber(value: number, decimals = 2) {
  return value.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "");
}

/** "Label 1 1/2 in" for some parameters, or for the first four. */
export function lengthStatus(
  config: ModelConfig,
  params: ModelParams,
  unit: LengthUnit,
  keys = config.parameters.slice(0, 4).map(({ key }) => key),
) {
  return keys.map((key) => {
    const { label, statusLabel } = getParameter(config, key);
    return `${statusLabel ?? label} ${formatLength(getParam(params, key), unit)}`;
  });
}

/** "prefix-key-1.0-other-2.0.stl", listing every parameter. */
export function listAllInFileName(
  config: ModelConfig,
  params: ModelParams,
  format: (value: number) => string,
) {
  const values = config.parameters.map(({ key }) => `${key}-${format(getParam(params, key))}`);
  return `${config.export.filePrefix}-${values.join("-")}.stl`;
}

type Point = [number, number, number];

/** Trays and boxes can be turned on the plate, and their handles turn along. */
export function turnWithTray(params: ModelParams, [x, y, z]: Point): Point {
  const angle = (-getParam(params, "rotation") * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [x * cos - y * sin, x * sin + y * cos, z];
}

/** `rimInset` is how far the top edge sits in from the widest point of the wall. */
export const trayHandles = (rimInset = 0): HandleDefinition<ModelConfig>[] => [
  {
    parameter: "length",
    label: "Length",
    at: (params) =>
      turnWithTray(params, [getParam(params, "length") / 2, 0, getParam(params, "height") / 2]),
  },
  {
    parameter: "width",
    label: "Width",
    at: (params) =>
      turnWithTray(params, [0, -getParam(params, "width") / 2, getParam(params, "height") / 2]),
  },
  {
    parameter: "height",
    label: "Height",
    at: (params) =>
      turnWithTray(params, [
        -getParam(params, "length") / 4,
        rimInset - getParam(params, "width") / 2,
        getParam(params, "height"),
      ]),
  },
];
