import type { SceneContext, ScenePart } from "../definition";
import {
  createHoverDiningTableExplodedParts,
  createHoverDiningTableHardwareGeometries,
} from "../hoverDiningTable";
import { createHoverDiningTableTemplateSegments } from "../hoverDiningTableTemplates";
import { getParam } from "../shared";
import type { HoverDiningTableModelDefinition, ModelParams } from "../types";

const TEMPLATE_COLORS = {
  "top-rail": ["#e4a457", "#f1c77e"],
  "bottom-rail": ["#9db27d", "#c5d5a9"],
  "vertical-stile": ["#86a9c4", "#b8cfdf"],
};
const TEMPLATE_ROW_GAP = 8;

export function createHardwareParts(params: ModelParams): ScenePart[] {
  const { channels, feet } = createHoverDiningTableHardwareGeometries(params);
  return Object.entries({ "c-channel": channels, "leveling-foot": feet }).flatMap(
    ([name, geometries]) =>
      geometries.map((geometry, index) => ({
        key: `${name}-${index + 1}`,
        geometry,
        material: "metal",
      })),
  );
}

/** Routing templates, one row per kind, with a small gap at each seam. */
function createTemplateParts(
  params: ModelParams,
  config: HoverDiningTableModelDefinition,
): ScenePart[] {
  const scale = getParam(params, "mockScale");
  const segments = createHoverDiningTableTemplateSegments(params, config, scale);
  const kinds = Object.keys(TEMPLATE_COLORS) as (keyof typeof TEMPLATE_COLORS)[];
  const rows = kinds.flatMap((kind) => {
    const parts = segments.filter(({ template }) => template === kind);
    if (parts.length === 0) return [];
    const boxes = parts.map(({ geometry, assemblyOffset }) => {
      geometry.computeBoundingBox();
      const { max } = geometry.boundingBox!;
      return {
        x: assemblyOffset.x,
        y: assemblyOffset.y,
        right: assemblyOffset.x + max.x,
        top: assemblyOffset.y + max.y,
      };
    });
    const minX = Math.min(...boxes.map(({ x }) => x));
    const minY = Math.min(...boxes.map(({ y }) => y));
    return [
      {
        kind,
        parts,
        minX,
        minY,
        width: Math.max(...boxes.map(({ right }) => right)) - minX,
        height: Math.max(...boxes.map(({ top }) => top)) - minY,
      },
    ];
  });
  const seam = Math.max(0.8, (getParam(params, "templateThickness") / scale) * 2.5);
  let rowTop =
    (rows.reduce((total, { height }) => total + height, 0) +
      TEMPLATE_ROW_GAP * (rows.length - 1)) /
    2;
  return rows.flatMap(({ height, kind, minX, minY, parts, width }, rowIndex) => {
    const rowY = rowTop - height;
    rowTop = rowY - TEMPLATE_ROW_GAP;
    return parts.map((segment): ScenePart => ({
      key: `${kind}-template-${segment.index + 1}`,
      geometry: segment.geometry,
      material: {
        color: TEMPLATE_COLORS[kind][segment.index % 2],
        metalness: 0,
        roughness: 0.7,
      },
      position: [
        segment.assemblyOffset.x -
          (minX + width / 2) +
          (segment.index - (segment.count - 1) / 2) * seam,
        segment.assemblyOffset.y - minY + rowY,
        rowIndex * Math.max(0.3, segment.thickness * 1.5),
      ],
    }));
  });
}

export function createHoverScene({
  assemblyMode,
  config,
  params,
}: SceneContext<HoverDiningTableModelDefinition>): ScenePart[] {
  switch (assemblyMode) {
    case "cut-list":
      return [];
    case "templates":
      return createTemplateParts(params, config);
    case "exploded":
      return createHoverDiningTableExplodedParts(params, config).map((part) => ({
        key: part.name,
        geometry: part.geometry,
        material: part.material === "Steel" ? "metal" : "body",
        position: part.offset,
      }));
    default:
      return createHardwareParts(params);
  }
}
