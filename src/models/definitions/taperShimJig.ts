import * as THREE from "three";
import { definePrint, lengths, lengthsWith } from "../definition";
import { getParam } from "../shared";
import {
  createTaperShimJigGeometry,
  createTaperShimJigPrintGeometry,
  getTaperShimJigAuditValue,
  getTaperShimJigDimensions,
  getTaperShimJigParameterLimits,
  getTaperShimJigSpec,
  getTaperShimJigStatusItems,
  updateTaperShimJigGuide,
  type TaperShimJigModelDefinition,
} from "../taperShimJig";
import { compactNumber } from "./shared";

export const taperShimJig = definePrint<TaperShimJigModelDefinition>({
  viewer: "taper-shim-jig-v1",
  parameters: {
    ...lengths("taperReferenceLength", "stockLength", "jigLength", "jigWidth", "footHeight"),
    ...lengthsWith({ fine: true }, "taperDepth", "toeThickness", "footLength", "cornerRelief"),
  },
  limits: getTaperShimJigParameterLimits,
  dimensions: getTaperShimJigDimensions,
  audit: getTaperShimJigAuditValue,
  status: getTaperShimJigStatusItems,
  scene: {
    body: { create: createTaperShimJigGeometry },
    guide: updateTaperShimJigGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
    fitWidth: true,
  },
  handles: [
    {
      parameter: "jigLength",
      label: "Jig length",
      at: (params, config) => {
        const { footTop, length } = getTaperShimJigSpec(params, config);
        return [length / 2, 0, footTop / 2];
      },
    },
    {
      parameter: "jigWidth",
      label: "Jig width",
      at: (params) => [0, -getParam(params, "jigWidth") / 2, getParam(params, "toeThickness") / 2],
    },
    {
      parameter: "footHeight",
      label: "Foot height",
      at: (params, config) => {
        const { footLength, footTop, length } = getTaperShimJigSpec(params, config);
        return [(length - footLength) / 2, 0, footTop];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key), 3);
      return `${config.export.filePrefix}-${mm("taperDepth")}-per-${mm("taperReferenceLength")}-${mm("jigLength")}x${mm("jigWidth")}.stl`;
    },
    combined: ({ params, config }) => [
      { geometry: createTaperShimJigPrintGeometry(params, config) },
    ],
  },
  inspector: {
    notes: {
      title: "How to use",
      items: [
        "Print fence face down; the export is already turned onto the diagonal when the jig is too long to lie straight",
        "Glue the stock to the sloped face, butted against the foot",
        "Feed the thin toe first so the foot trails and pushes the stock",
        "Set the fence so the cut runs out at the toe end: the jig sets the angle, the fence sets where the taper starts",
      ],
      paragraphs: [
        "The angle comes from taper depth over reference length, not the jig length. The stock length only feeds the taper-over-stock check.",
      ],
    },
  },
});
