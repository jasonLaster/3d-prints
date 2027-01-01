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

export type TaperShimJigModelDefinition = ModelConfig & {
  viewer: "taper-shim-jig-v1";
  geometry: {
    bedSize: number;
    bedMargin: number;
    reliefWidthRatio: number;
    minimumWallThickness: number;
  };
};

// A long, thin printed wedge glued to rough stock. Its flat face rides the
// table-saw fence; its sloped face carries the stock at the target taper, and a
// foot at the heel stops the stock from creeping back during the rip.
//
// Coordinates (mm): X = length (toe at -X, foot at +X), Y = width, Z = thickness.
// The fence face sits on Z = 0, which is also the build-plate face.

const EPSILON = 1e-6;

export type TaperShimJigSpec = {
  length: number;
  width: number;
  taperDepth: number;
  taperReferenceLength: number;
  slope: number;
  angleDegrees: number;
  toeThickness: number;
  heelThickness: number;
  glueFaceLength: number;
  glueFaceRise: number;
  footHeight: number;
  footLength: number;
  footTop: number;
  reliefDepth: number;
  reliefWidth: number;
  stockLength: number;
  stockTaper: number;
  bedSize: number;
  bedMargin: number;
  fitsStraight: boolean;
  fitsDiagonal: boolean;
  maximumDiagonalLength: number;
};

export function getTaperShimJigSpec(
  params: ModelParams,
  model: TaperShimJigModelDefinition,
): TaperShimJigSpec {
  const length = getParam(params, "jigLength");
  const width = getParam(params, "jigWidth");
  const taperDepth = getParam(params, "taperDepth");
  const taperReferenceLength = getParam(params, "taperReferenceLength");
  const slope = taperDepth / taperReferenceLength;
  const toeThickness = getParam(params, "toeThickness");
  const footHeight = getParam(params, "footHeight");
  const footLength = getParam(params, "footLength");
  const reliefDepth = getParam(params, "cornerRelief");
  const reliefWidth = reliefDepth * model.geometry.reliefWidthRatio;
  const glueFaceLength = length - footLength;
  const { bedSize, bedMargin } = model.geometry;
  const usable = bedSize - bedMargin * 2;
  const maximumDiagonalLength = usable * Math.SQRT2 - width;
  const stockLength = getParam(params, "stockLength");
  return {
    length,
    width,
    taperDepth,
    taperReferenceLength,
    slope,
    angleDegrees: (Math.atan(slope) * 180) / Math.PI,
    toeThickness,
    heelThickness: toeThickness + glueFaceLength * slope,
    glueFaceLength,
    glueFaceRise: glueFaceLength * slope,
    footHeight,
    footLength,
    footTop: toeThickness + glueFaceLength * slope + footHeight,
    reliefDepth,
    reliefWidth,
    stockLength,
    stockTaper: stockLength * slope,
    bedSize,
    bedMargin,
    fitsStraight: length <= usable + EPSILON && width <= usable + EPSILON,
    fitsDiagonal: length <= maximumDiagonalLength + EPSILON,
    maximumDiagonalLength,
  };
}

export function getTaperShimJigProfile(spec: TaperShimJigSpec) {
  const x0 = -spec.length / 2;
  const glueZ = (x: number) => spec.toeThickness + (x - x0) * spec.slope;
  const xf = x0 + spec.glueFaceLength;
  const points: Array<[number, number]> = [
    [x0, 0],
    [spec.length / 2, 0],
    [spec.length / 2, spec.footTop],
    [xf, spec.footTop],
  ];
  if (spec.reliefDepth > EPSILON) {
    const xr = xf - spec.reliefWidth;
    points.push(
      [xf, glueZ(xf) - spec.reliefDepth],
      [xr, glueZ(xr) - spec.reliefDepth],
      [xr, glueZ(xr)],
    );
  } else {
    points.push([xf, glueZ(xf)]);
  }
  points.push([x0, spec.toeThickness]);
  return points;
}

export function createTaperShimJigGeometry(
  params: ModelParams,
  model: TaperShimJigModelDefinition,
) {
  const spec = getTaperShimJigSpec(params, model);
  const shape = new THREE.Shape(
    getTaperShimJigProfile(spec).map(([x, z]) => new THREE.Vector2(x, z)),
  );
  const geometry = new THREE.ExtrudeGeometry(shape, {
    bevelEnabled: false,
    depth: spec.width,
    steps: 1,
  });
  // Shape is drawn in XY and extruded along +Z; map shape Y to world Z and the
  // extrusion to world Y, centered on the width.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, spec.width / 2, 0);
  geometry.computeVertexNormals();
  return geometry;
}

/** Rotation (about Z) to apply when exporting so the jig fits the bed. */
export function getTaperShimJigPrintRotation(
  params: ModelParams,
  model: TaperShimJigModelDefinition,
) {
  const spec = getTaperShimJigSpec(params, model);
  return spec.fitsStraight ? 0 : Math.PI / 4;
}

/** The jig as it lies on the bed: turned onto the diagonal when it is too long. */
export function createTaperShimJigPrintGeometry(
  params: ModelParams,
  model: TaperShimJigModelDefinition,
) {
  return createTaperShimJigGeometry(params, model).rotateZ(
    getTaperShimJigPrintRotation(params, model),
  );
}

export function getTaperShimJigDimensions(
  params: ModelParams,
  model: TaperShimJigModelDefinition,
): ModelDimensions {
  const spec = getTaperShimJigSpec(params, model);
  return { length: spec.length, width: spec.width, height: spec.footTop };
}

export function updateTaperShimJigGuide(
  mesh: THREE.Mesh,
  params: ModelParams,
  model: TaperShimJigModelDefinition,
) {
  const dimensions = getTaperShimJigDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(
    dimensions.length,
    dimensions.width,
    dimensions.height,
  );
  mesh.position.z = dimensions.height / 2;
}

export function getTaperShimJigParameterLimits(
  model: TaperShimJigModelDefinition,
  params: ModelParams,
  key: string,
): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const usable = model.geometry.bedSize - model.geometry.bedMargin * 2;
  if (key === "jigLength") {
    limits.max = Math.min(limits.max, usable * Math.SQRT2 - getParam(params, "jigWidth"));
  } else if (key === "jigWidth") {
    limits.max = Math.min(limits.max, usable * Math.SQRT2 - getParam(params, "jigLength"));
  } else if (key === "footLength") {
    limits.max = Math.min(limits.max, getParam(params, "jigLength") / 3);
  } else if (key === "cornerRelief") {
    limits.max = Math.min(
      limits.max,
      getParam(params, "toeThickness") - model.geometry.minimumWallThickness,
      getParam(params, "footLength") / (2 * model.geometry.reliefWidthRatio),
    );
  } else if (key === "toeThickness") {
    limits.min = Math.max(
      limits.min,
      getParam(params, "cornerRelief") + model.geometry.minimumWallThickness,
    );
  }
  limits.max = Math.max(limits.min, limits.max);
  return limits;
}

export function getTaperShimJigStatusItems(
  params: ModelParams,
  unit: LengthUnit,
  model: TaperShimJigModelDefinition,
) {
  const spec = getTaperShimJigSpec(params, model);
  return [
    `Taper ${spec.angleDegrees.toFixed(3)}°`,
    `${formatLength(spec.taperDepth, unit)} per ${formatLength(spec.taperReferenceLength, unit)}`,
    `Jig ${formatLength(spec.length, unit)} × ${formatLength(spec.width, unit)}`,
    `Foot ${formatLength(spec.footHeight, unit)}`,
  ];
}

export function getTaperShimJigAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: TaperShimJigModelDefinition,
): AuditItem {
  const spec = getTaperShimJigSpec(params, model);
  const pass = (value: string): AuditItem => ({ label: check.label, value, status: "pass" });
  const warn = (value: string): AuditItem => ({ label: check.label, value, status: "warn" });

  switch (check.key) {
    case "taperAngle":
      return pass(
        `${spec.angleDegrees.toFixed(3)}° · ${formatLength(spec.taperDepth, unit)} over ${formatLength(spec.taperReferenceLength, unit)}`,
      );
    case "glueFaceRise":
      return pass(
        `${formatLength(spec.toeThickness, unit)} toe → ${formatLength(spec.heelThickness, unit)} heel · ${formatLength(spec.glueFaceRise, unit)} rise`,
      );
    case "stockTaper":
      return spec.stockLength <= spec.glueFaceLength + EPSILON
        ? pass(`${formatLength(spec.stockTaper, unit)} over ${formatLength(spec.stockLength, unit)} stock`)
        : warn(
            `${formatLength(spec.stockTaper, unit)} over ${formatLength(spec.stockLength, unit)} · stock overhangs the ${formatLength(spec.glueFaceLength, unit)} glue face`,
          );
    case "footStop":
      return pass(
        `${formatLength(spec.footHeight, unit)} tall × ${formatLength(spec.footLength, unit)} thick at the heel`,
      );
    case "cornerRelief":
      return spec.reliefDepth > EPSILON
        ? pass(`${formatLength(spec.reliefDepth, unit)} deep × ${formatLength(spec.reliefWidth, unit)} wide`)
        : warn("None · ease the stock corner so it seats against the foot");
    case "minimumWall":
      return spec.toeThickness - spec.reliefDepth >= model.geometry.minimumWallThickness - EPSILON
        ? pass(`${formatLength(spec.toeThickness, unit)} toe`)
        : warn(`${formatLength(spec.toeThickness - spec.reliefDepth, unit)} under the relief`);
    case "jigEnvelope":
      return pass(
        `${formatLength(spec.length, unit)} × ${formatLength(spec.width, unit)} × ${formatLength(spec.footTop, unit)}`,
      );
    case "printFit":
      if (spec.fitsStraight) {
        return pass(`Fits the ${spec.bedSize} mm bed straight`);
      }
      return spec.fitsDiagonal
        ? pass(
            `Fits the ${spec.bedSize} mm bed on the 45° diagonal (export is pre-rotated) · max ${formatLength(spec.maximumDiagonalLength, unit)}`,
          )
        : warn(`Too long for the ${spec.bedSize} mm bed`);
    case "printOrientation":
      return pass("Fence face down on the plate · foot up · no supports");
    default:
      return warn("Unsupported audit check");
  }
}
