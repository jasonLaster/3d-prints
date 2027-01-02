import type { Manifold, Vec3 } from "manifold-3d-v4";
import * as THREE from "three";
import { formatLength } from "../units";
import { getCsg, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope } from "./csg";
import { getParam, getParameter } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  DrillBitHolderModelDefinition,
  LengthUnit,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

const EPSILON = 1e-6;

// The underside is hollow. Solid, the box spent its time on sparse infill and
// the travel between its small islands.
/** Two printed lines. Anything wider adds gap fill and takes longer. */
const CAVITY_WALL = 0.84;
/** Cavity roof below the bevels. */
const CAVITY_ROOF = 1.2;
/** Gaps narrower than this stay solid. */
const MINIMUM_CAVITY_WIDTH = 1;
/** Longest roof bridge from a sleeve to the side. Wide boxes get thicker sides. */
const MAXIMUM_BRIDGE = 10;
export const DRILL_BIT_PARAMETER_KEYS = [
  "bitDiameter1",
  "bitDiameter2",
  "bitDiameter3",
  "bitDiameter4",
  "bitDiameter5",
  "bitDiameter6",
  "bitDiameter7",
] as const;

export function isDrillBitDiameterKey(key: string) {
  return /^bitDiameter[1-9]\d*$/.test(key);
}

export function getDrillBitDiameters(
  params: ModelParams,
  model?: DrillBitHolderModelDefinition,
) {
  const fallback = model?.geometry.defaultBitDiametersMm ?? [];
  const rawCount = params.bitCount;
  const count = Number.isFinite(rawCount)
    ? Math.max(1, Math.round(rawCount))
    : fallback.length;
  return Array.from({ length: count }, (_, index) => {
    const value = params[`bitDiameter${index + 1}`];
    if (Number.isFinite(value)) return value;
    return fallback[index] ?? fallback[fallback.length - 1] ?? 6.35;
  });
}

type Point = THREE.Vector2;

export type DrillBitHolderLayout = {
  bitDiameters: number[];
  holeDiameters: number[];
  holeCenters: number[];
  length: number;
  width: number;
  height: number;
  edgeMargin: number;
  floorThickness: number;
  minimumWeb: number;
};

function roundedRectangleRing(
  length: number,
  width: number,
  radius: number,
  cornerSegments: number,
) {
  const halfLength = length / 2;
  const halfWidth = width / 2;
  const safeRadius = Math.max(
    EPSILON,
    Math.min(radius, halfLength - EPSILON, halfWidth - EPSILON),
  );
  const corners = [
    { x: halfLength - safeRadius, y: -halfWidth + safeRadius, start: -Math.PI / 2 },
    { x: halfLength - safeRadius, y: halfWidth - safeRadius, start: 0 },
    { x: -halfLength + safeRadius, y: halfWidth - safeRadius, start: Math.PI / 2 },
    { x: -halfLength + safeRadius, y: -halfWidth + safeRadius, start: Math.PI },
  ];
  return corners.flatMap((corner) =>
    Array.from({ length: cornerSegments }, (_, index) => {
      const angle = corner.start + (index / (cornerSegments - 1)) * Math.PI / 2;
      return new THREE.Vector2(
        corner.x + Math.cos(angle) * safeRadius,
        corner.y + Math.sin(angle) * safeRadius,
      );
    }),
  );
}

export function getDrillBitHolderLayout(
  params: ModelParams,
  model: DrillBitHolderModelDefinition,
): DrillBitHolderLayout {
  const clearance = getParam(params, "bitClearance");
  const spacing = getParam(params, "bitSpacing");
  const edgeMargin = getParam(params, "edgeMargin");
  const height = getParam(params, "holderHeight");
  const holeDepth = Math.min(getParam(params, "holeDepth"), height);
  const bitDiameters = getDrillBitDiameters(params, model);
  const holeDiameters = bitDiameters.map((diameter) => diameter + clearance);
  const openingSpan =
    holeDiameters.reduce((sum, diameter) => sum + diameter, 0) +
    spacing * (holeDiameters.length - 1);
  const holeCenters: number[] = [];
  let cursor = -openingSpan / 2;
  holeDiameters.forEach((diameter) => {
    cursor += diameter / 2;
    holeCenters.push(cursor);
    cursor += diameter / 2 + spacing;
  });
  return {
    bitDiameters,
    holeDiameters,
    holeCenters,
    length: openingSpan + edgeMargin * 2,
    width: Math.max(...holeDiameters) + edgeMargin * 2,
    height,
    edgeMargin,
    floorThickness: height - holeDepth,
    minimumWeb: spacing,
  };
}

/** Convex solid through stacked outlines. */
function hullOfRings(scope: CsgScope, rings: Array<[Point[], number]>): Manifold {
  return scope.track(
    getCsg().Manifold.hull(
      rings.flatMap(([ring, z]) => ring.map(({ x, y }): Vec3 => [x, y, z])),
    ),
  );
}

/** Open-bottomed space between the outer wall and a sleeve around each hole. */
function createCavity(
  scope: CsgScope,
  layout: DrillBitHolderLayout,
  cornerRadius: number,
  bevelHeight: number,
  model: DrillBitHolderModelDefinition,
): Manifold | null {
  const roof = layout.height - bevelHeight - CAVITY_ROOF;
  const smallestSleeve = Math.min(...layout.holeDiameters) / 2 + CAVITY_WALL;
  const wall = Math.max(CAVITY_WALL, layout.width / 2 - smallestSleeve - MAXIMUM_BRIDGE);
  if (roof <= bevelHeight || layout.width <= (wall + bevelHeight) * 2) return null;
  const { Manifold, CrossSection } = getCsg();
  const ring = (inset: number) =>
    roundedRectangleRing(
      layout.length - inset * 2,
      layout.width - inset * 2,
      Math.max(cornerRadius - inset, 0.1),
      model.geometry.cornerSegments,
    );
  const sleeves = layout.holeDiameters.map((diameter, index) =>
    scope.track(
      scope
        .track(CrossSection.circle(diameter / 2 + CAVITY_WALL, model.geometry.radialSegments))
        .translate(layout.holeCenters[index], 0),
    ),
  );
  const inside = scope.track(
    CrossSection.evenOdd([ring(wall).map(({ x, y }): [number, number] => [x, y])]),
  );
  const open = scope.track(inside.subtract(scope.track(CrossSection.union(sleeves))));
  // Shrinking then growing drops the slivers beside the larger holes.
  const shrunk = scope.track(open.offset(-MINIMUM_CAVITY_WIDTH / 2, "Round", 2, 32));
  const section = scope.track(
    scope.track(shrunk.offset(MINIMUM_CAVITY_WIDTH / 2, "Round", 2, 32)).simplify(0.01),
  );
  if (section.isEmpty()) return null;
  const prism = scope.track(
    scope.track(Manifold.extrude(section, roof + 1)).translate(0, 0, -1),
  );
  // Follow the outer bevel, so the wall keeps its full width on the bed.
  const clip = hullOfRings(scope, [
    [ring(wall + bevelHeight), -1],
    [ring(wall + bevelHeight), 0],
    [ring(wall), bevelHeight],
    [ring(wall), roof],
  ]);
  return scope.track(prism.intersect(clip));
}

/** Needs `initCsg()` to have finished. */
export function createDrillBitHolderGeometry(
  params: ModelParams,
  model: DrillBitHolderModelDefinition,
) {
  const layout = getDrillBitHolderLayout(params, model);
  const cornerRadius = getParam(params, "cornerRadius");
  const bevel = getParam(params, "edgeBevel");
  const bevelHeight = Math.min(bevel, layout.height / 2);
  const { cornerSegments, radialSegments } = model.geometry;
  return withCsg(({ Manifold }, scope) => {
    const nominal = roundedRectangleRing(
      layout.length,
      layout.width,
      cornerRadius,
      cornerSegments,
    );
    const beveled = roundedRectangleRing(
      layout.length - bevel * 2,
      layout.width - bevel * 2,
      Math.max(cornerRadius - bevel, EPSILON),
      cornerSegments,
    );
    const box = hullOfRings(scope, [
      [beveled, 0],
      [nominal, bevelHeight],
      [nominal, layout.height - bevelHeight],
      [beveled, layout.height],
    ]);
    const entryZ = layout.height - bevelHeight;
    const holes = layout.holeDiameters.map((diameter, index) => {
      const radius = diameter / 2;
      const cylinder = (height: number, low: number, high: number, z: number) =>
        scope.track(
          scope
            .track(Manifold.cylinder(height, low, high, radialSegments))
            .translate(layout.holeCenters[index], 0, z),
        );
      return unionAll(scope, [
        cylinder(layout.height + 1 - layout.floorThickness, radius, radius, layout.floorThickness),
        // Carry the entry cone past the top face for a clean cut.
        cylinder(bevelHeight * 2, radius, radius + bevel * 2, entryZ),
      ]);
    });
    const cavity = createCavity(scope, layout, cornerRadius, bevelHeight, model);
    return manifoldToGeometry(subtractAll(scope, box, cavity ? [...holes, cavity] : holes));
  });
}

export function getDrillBitHolderDimensions(
  params: ModelParams,
  model: DrillBitHolderModelDefinition,
): ModelDimensions {
  const layout = getDrillBitHolderLayout(params, model);
  return { length: layout.length, width: layout.width, height: layout.height };
}

export function updateDrillBitHolderGuide(
  mesh: THREE.Mesh,
  params: ModelParams,
  model: DrillBitHolderModelDefinition,
) {
  const dimensions = getDrillBitHolderDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(
    dimensions.length,
    dimensions.width,
    dimensions.height,
  );
  mesh.position.z = dimensions.height / 2;
}

export function getDrillBitHolderParameterLimits(
  model: DrillBitHolderModelDefinition,
  params: ModelParams,
  key: string,
): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  if (key === "holeDepth") {
    limits.max = Math.min(
      limits.max,
      getParam(params, "holderHeight") - model.geometry.minimumFloorThickness,
    );
  } else if (key === "holderHeight") {
    limits.min = Math.max(
      limits.min,
      getParam(params, "holeDepth") + model.geometry.minimumFloorThickness,
    );
  } else if (key === "cornerRadius") {
    const layout = getDrillBitHolderLayout(params, model);
    limits.max = Math.min(limits.max, layout.width / 2 - EPSILON);
  } else if (key === "edgeBevel") {
    limits.max = Math.max(
      limits.min,
      Math.min(
        limits.max,
        (getParam(params, "bitSpacing") - model.geometry.minimumWallThickness) / 2,
        (getParam(params, "edgeMargin") - model.geometry.minimumWallThickness) / 2,
        getParam(params, "cornerRadius"),
      ),
    );
  }
  return limits;
}

export function getDrillBitHolderAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: DrillBitHolderModelDefinition,
): AuditItem {
  const layout = getDrillBitHolderLayout(params, model);
  const bevel = getParam(params, "edgeBevel");
  const topWeb = layout.minimumWeb - bevel * 2;
  const topSideWall = layout.edgeMargin - bevel * 2;
  const pass = (value: string): AuditItem => ({ label: check.label, value, status: "pass" });
  const warn = (value: string): AuditItem => ({ label: check.label, value, status: "warn" });

  switch (check.key) {
    case "bitSet":
      return pass(
        layout.bitDiameters
          .map((diameter) => formatLength(diameter, unit))
          .join(" · "),
      );
    case "largestBit":
      return pass(formatLength(Math.max(...layout.bitDiameters), unit));
    case "bitClearance":
      return pass(
        `${formatLength(getParam(params, "bitClearance"), unit)} total · ${formatLength(getParam(params, "bitClearance") / 2, unit)} per side`,
      );
    case "holeSpacing":
      return topWeb >= model.geometry.minimumWallThickness
        ? pass(`${formatLength(layout.minimumWeb, unit)} nominal; ${formatLength(topWeb, unit)} at entries`)
        : warn(`${formatLength(topWeb, unit)} at beveled entries`);
    case "edgeMargin":
      return topSideWall >= model.geometry.minimumWallThickness
        ? pass(`${formatLength(layout.edgeMargin, unit)} nominal; ${formatLength(topSideWall, unit)} at entries`)
        : warn(`${formatLength(topSideWall, unit)} at beveled entries`);
    case "holderEnvelope":
      return pass(
        `${formatLength(layout.length, unit)} × ${formatLength(layout.width, unit)} × ${formatLength(layout.height, unit)}`,
      );
    case "printOrientation":
      return pass("Upright · base flat, holes up · continuous walls, no supports");
    case "holeDepth":
      return layout.floorThickness >= model.geometry.minimumFloorThickness
        ? pass(`${formatLength(getParam(params, "holeDepth"), unit)} deep`)
        : warn(`${formatLength(layout.floorThickness, unit)} floor remaining`);
    case "roundedCorners":
      return pass(`${formatLength(getParam(params, "cornerRadius"), unit)} radius`);
    case "bevels":
      return pass(`${formatLength(bevel, unit)} outer edges and hole entries`);
    case "minimumWalls":
      return Math.min(topWeb, topSideWall, layout.floorThickness) >=
        model.geometry.minimumWallThickness
        ? pass(`${formatLength(Math.min(topWeb, topSideWall, layout.floorThickness), unit)} at the top and floors; ${formatLength(CAVITY_WALL, unit)} around the hollow underside`)
        : warn(`${formatLength(Math.min(topWeb, topSideWall, layout.floorThickness), unit)} minimum`);
    default:
      return warn("Unsupported audit check");
  }
}
