import { formatLength } from "../../units";
import type { ModelConfig } from "../definition";
import { getParam } from "../shared";
import type { LengthUnit, ModelParams } from "../types";

export function getTableStatus(params: ModelParams, unit: LengthUnit) {
  return [
    `Scale 1:${getParam(params, "mockScale").toFixed(0)}`,
    `Length ${formatLength(getParam(params, "tableLength"), unit)}`,
    `Width ${formatLength(getParam(params, "tableWidth"), unit)}`,
    `Height ${formatLength(getParam(params, "overallHeight"), unit)}`,
  ];
}

export function getTableFileName(params: ModelParams, config: ModelConfig) {
  return `${config.export.filePrefix}-scale-1-${getParam(params, "mockScale").toFixed(0)}-length-${getParam(params, "tableLength").toFixed(1)}-width-${getParam(params, "tableWidth").toFixed(1)}.stl`;
}
