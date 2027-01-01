import * as THREE from "three";
import {
  createAngledDrillGuideGeometry,
  getAngledDrillGuideAuditValue,
  getAngledDrillGuideDimensions,
  getAngledDrillGuideParameterLimits,
  getAngledDrillGuideSpec,
  getAngledDrillGuideStatusItems,
  updateAngledDrillGuideGuide,
  type AngledDrillGuideModelDefinition,
} from "../angledDrillGuide";
import { definePrint, lengths, lengthsWith } from "../definition";
import { getParam } from "../shared";
import { compactNumber } from "./shared";

export const angledDrillGuide = definePrint<AngledDrillGuideModelDefinition>({
  viewer: "angled-drill-guide-v1",
  parameters: {
    ...lengthsWith({ fine: true }, "bitDiameter", "boreClearance"),
    drillAngle: { kind: "angle" },
    ...lengths("entryBand", "guideHeight", "boreWall", "clampLand"),
  },
  limits: getAngledDrillGuideParameterLimits,
  dimensions: getAngledDrillGuideDimensions,
  audit: getAngledDrillGuideAuditValue,
  status: getAngledDrillGuideStatusItems,
  scene: {
    body: { create: createAngledDrillGuideGeometry },
    guide: updateAngledDrillGuideGuide,
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
  },
  handles: [
    {
      parameter: "guideHeight",
      label: "Guide height",
      at: (params, config) => {
        const { width } = getAngledDrillGuideSpec(params, config);
        return [0, -width / 2 + getParam(params, "clampLand") / 2, getParam(params, "guideHeight")];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const mm = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-bit-${mm("bitDiameter")}-clearance-${mm("boreClearance")}-angle-${mm("drillAngle")}-height-${mm("guideHeight")}.stl`;
    },
  },
  inspector: {
    notes: {
      title: "How to use",
      items: [
        "Print seating face down; no supports at 45° or steeper",
        "Line up the marks: the angled end grooves run parallel to the bore and end at the exit point; the face notches give the centerline",
        "The bore entry is a flat spot-face square to the drill, so a stop collar or drill nose seats flush at the drill angle",
        "Clamp both flat lands to the work; the drill comes in from the side without lands",
      ],
      paragraphs: [
        "Test the bore fit on scrap, drill slowly in short passes and clear chips. Printed bores wear.",
      ],
    },
  },
});
