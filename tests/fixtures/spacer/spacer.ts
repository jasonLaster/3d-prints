import * as THREE from "three";
import { definePrint, lengths, type ModelConfig } from "../../../src/models/definition";
import type { ModelParams } from "../../../src/models/types";
import { formatLength } from "../../../src/units";

// A complete model in one file, used by model-registry.spec.ts to show that a
// new model needs only its own files and a registry entry.

type SpacerConfig = ModelConfig & {
  viewer: "spacer-v1";
  geometry: { minimumWall: number };
};

const LAYER_HEIGHT = 0.2;
const getHeight = ({ layers }: ModelParams) => layers * LAYER_HEIGHT;

function createSpacer(params: ModelParams) {
  const { boreDiameter, outerDiameter, shape } = params;
  const outline = new THREE.Shape(
    new THREE.EllipseCurve(0, 0, outerDiameter / 2, outerDiameter / 2)
      .getPoints(shape ? 6 : 64)
      .slice(0, -1),
  );
  outline.holes.push(new THREE.Path().absarc(0, 0, boreDiameter / 2, 0, Math.PI * 2, true));
  return new THREE.ExtrudeGeometry(outline, {
    bevelEnabled: false,
    curveSegments: 48,
    depth: getHeight(params),
  });
}

const getWall = ({ boreDiameter, outerDiameter }: ModelParams) =>
  (outerDiameter - boreDiameter) / 2;

export const spacer = definePrint<SpacerConfig>({
  viewer: "spacer-v1",
  parameters: {
    ...lengths("outerDiameter", "boreDiameter"),
    layers: { kind: "count" },
    shape: {
      kind: "choice",
      name: "Outline",
      options: [
        { value: 0, label: "Round" },
        { value: 1, label: "Hexagon" },
      ],
    },
  },
  limits: (config, params, key) => {
    const { limits } = config.parameters.find((parameter) => parameter.key === key)!;
    if (key !== "boreDiameter") return limits;
    const max = params.outerDiameter - 2 * config.geometry.minimumWall;
    return { ...limits, max: Math.min(limits.max, max) };
  },
  dimensions: (params) => ({
    length: params.outerDiameter,
    width: params.outerDiameter,
    height: getHeight(params),
  }),
  status: (params, unit) => [`Height ${formatLength(getHeight(params), unit)}`],
  audit: ({ label }, params, unit, { geometry }) => ({
    label,
    value: formatLength(getWall(params), unit),
    status: getWall(params) >= geometry.minimumWall ? "pass" : "warn",
  }),
  scene: {
    body: { create: createSpacer },
    guide: (mesh, params) => {
      const { outerDiameter } = params;
      const height = getHeight(params);
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BoxGeometry(outerDiameter, outerDiameter, height);
      mesh.position.set(0, 0, height / 2);
    },
    original: { toggle: false, draw: false },
  },
  export: {
    fileName: ({ outerDiameter, boreDiameter }) =>
      `spacer-${outerDiameter}x${boreDiameter}.stl`,
  },
});
