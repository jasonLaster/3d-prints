import * as THREE from "three";
import { formatLength } from "../units";
import { getParam, getParameter } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  LengthUnit,
  ModelConfig,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

// The router sled leg as printed: ndom91's slab flattening jig leg (CC BY-SA),
// remixed for SBR20 rails. The body is the original STL, unchanged at the
// defaults. It lies on its side: X runs from rail to rail, Y is up in use, and
// Z is the thickness along the rails.

export type SlabJigLegModelDefinition = ModelConfig & {
  viewer: "slab-jig-leg-v1";
  fitCouponStl: { url: string; fileName: string };
  geometry: {
    mainAxis: { x: number; y: number; z: number };
    sourceLength: number;
    sourceHeight: number;
    sourceRailSpacing: number;
    sourceThickness: number;
    /** Half of the plain middle of the bridge, the only part that stretches. */
    stretchHalf: number;
    /** From the lowest point of the feet to the underside of the rail base. */
    railBaseHeight: number;
    shaftDiameter: number;
    shaftOpening: number;
    railBaseWidth: number;
    railBaseOpening: [number, number];
    bedSize: number;
    bedMargin: number;
  };
};

export function getSlabJigLegDimensions(params: ModelParams, model: SlabJigLegModelDefinition): ModelDimensions {
  const g = model.geometry;
  return {
    length: g.sourceLength + getParam(params, "railSpacing") - g.sourceRailSpacing,
    width: g.sourceHeight,
    height: getParam(params, "thickness"),
  };
}

/** Smallest square bed the leg fits on, and the turn that gets there. */
export function getSlabJigLegBedFit(params: ModelParams, model: SlabJigLegModelDefinition) {
  const { length, width } = getSlabJigLegDimensions(params, model);
  let best = { size: Infinity, angle: 0 };
  for (let angle = 0; angle <= 45; angle += 1) {
    const [s, c] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)];
    const size = Math.max(length * c + width * s, length * s + width * c);
    if (size < best.size) best = { size, angle };
  }
  const usable = model.geometry.bedSize - 2 * model.geometry.bedMargin;
  return { ...best, fits: best.size <= usable, straight: length <= usable };
}

export function applySlabJigLegMorph(
  geometry: THREE.BufferGeometry,
  basePositions: Float32Array,
  params: ModelParams,
  model: SlabJigLegModelDefinition,
) {
  const g = model.geometry;
  const shift = (getParam(params, "railSpacing") - g.sourceRailSpacing) / 2;
  const thicker = getParam(params, "thickness") - g.sourceThickness;
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    const x = basePositions[i * 3];
    const z = basePositions[i * 3 + 2];
    position.setXYZ(
      i,
      x + shift * THREE.MathUtils.clamp(x / g.stretchHalf, -1, 1),
      basePositions[i * 3 + 1],
      z > g.sourceThickness / 2 ? z + thicker : z,
    );
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export function getSlabJigLegLimits(model: SlabJigLegModelDefinition, _params: ModelParams, key: string): NumberLimits {
  return { ...getParameter(model, key).limits };
}

export function updateSlabJigLegGuide(mesh: THREE.Mesh, params: ModelParams, model: SlabJigLegModelDefinition) {
  const { length, width, height } = getSlabJigLegDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.set(0, 0, height / 2);
}

export function getSlabJigLegAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: SlabJigLegModelDefinition,
): AuditItem {
  const g = model.geometry;
  const f = (value: number) => formatLength(value, unit);
  const item = (value: string, ok = true): AuditItem => ({ label: check.label, value, status: ok ? "pass" : "warn" });
  switch (check.key) {
    case "railSpacing":
      return item(`${f(getParam(params, "railSpacing"))} center to center`);
    case "railClearance":
      return item(`${f(g.railBaseHeight)} under the rails · fixed`);
    case "railFit":
      return item(`${g.shaftOpening} mm shaft · ${g.railBaseOpening.join(" × ")} mm base · medium fit`);
    case "legEnvelope": {
      const { length, width, height } = getSlabJigLegDimensions(params, model);
      return item(`${f(length)} × ${f(width)} × ${f(height)}`);
    }
    case "bedFit": {
      const { angle, fits, straight } = getSlabJigLegBedFit(params, model);
      if (!fits) return item(`Too long for the ${g.bedSize} mm bed`, false);
      return item(straight ? `Fits the ${g.bedSize} mm bed` : `Fits the ${g.bedSize} mm bed turned about ${angle}°`);
    }
    case "printOrientation":
      return item("On its side · no supports");
    default:
      return item("Unsupported audit check", false);
  }
}
