import * as THREE from "three";
import { formatLength } from "../../units";
import { definePrint, lengths } from "../definition";
import { getParam } from "../shared";
import {
  applySlabJigLegMorph,
  getSlabJigLegAuditValue,
  getSlabJigLegDimensions,
  getSlabJigLegLimits,
  updateSlabJigLegGuide,
  type SlabJigLegModelDefinition,
} from "../slabJigLeg";
import { compactNumber } from "./shared";

export const slabJigLeg = definePrint<SlabJigLegModelDefinition>({
  viewer: "slab-jig-leg-v1",
  parameters: lengths("railSpacing", "thickness"),
  limits: getSlabJigLegLimits,
  dimensions: getSlabJigLegDimensions,
  audit: getSlabJigLegAuditValue,
  status: (params, unit, config) => [
    `Rails ${formatLength(getParam(params, "railSpacing"), unit)} apart`,
    `${formatLength(config.geometry.railBaseHeight, unit)} under the rails`,
    `${formatLength(getParam(params, "thickness"), unit)} thick`,
  ],
  scene: {
    body: { morph: applySlabJigLegMorph },
    guide: updateSlabJigLegGuide,
    original: { label: "Printed SBR20 STL" },
  },
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height / 2),
    iso: ({ distance }) => [distance * 0.35, -distance * 0.95, distance * 1.05],
    fitWidth: true,
  },
  handles: [
    {
      parameter: "railSpacing",
      label: "Rail spacing",
      at: (params, config) => {
        const { length, height } = getSlabJigLegDimensions(params, config);
        // The bosses are widest at their centers, 18.2 mm up in the source.
        return [length / 2, 18.2 - config.geometry.mainAxis.y, height / 2];
      },
    },
    {
      parameter: "thickness",
      label: "Thickness",
      at: (params) => [0, -9, getParam(params, "thickness")],
    },
  ],
  export: {
    fileName: (params, config) =>
      `${config.export.filePrefix}-sbr20-${compactNumber(getParam(params, "railSpacing"))}x${compactNumber(getParam(params, "thickness"))}.stl`,
  },
  inspector: {
    notes: {
      title: "Print set & use",
      items: [
        "Print two legs, one for each end of the rails",
        "Print on its side as shown, without supports",
        "260 mm long: turn it about 45° on a 256 mm bed",
        "Print the rail fit coupons first: S, M and L. The leg uses M",
      ],
      paragraphs: [
        "Holds two SBR20 rails 40.4 mm above the bench, so the router carriage clears boards up to about 1 1/2 in.",
        "Remix of ndom91's Slab Flattening Jig - Legs (printables.com/model/1544475), licensed CC BY-SA. Share changes under the same license and keep the credit.",
      ],
      link: ({ fitCouponStl }) => ({ label: "Download rail fit coupons (S, M, L)", ...fitCouponStl }),
    },
  },
});
