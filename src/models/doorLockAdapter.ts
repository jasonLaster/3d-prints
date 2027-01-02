import * as THREE from "three";
import { formatLength } from "../units";
import { getParam, getParameter } from "./shared";
import type {
  AuditCheckDefinition,
  AuditItem,
  DoorLockAdapterModelDefinition,
  LengthUnit,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

const EPSILON = 1e-6;
const ANGLE_TOLERANCE = 1e-5;
const FULL_TURN = Math.PI * 2;

/** Distance from the center axis to an outline, looking along an angle. */
type Outline = (angle: number) => number;
type Ring = { outline: Outline; z: number };

function circleOutline(radius: number, segments: number): Outline {
  const step = FULL_TURN / segments;
  return (angle) => {
    const fromVertex = angle - Math.round(angle / step) * step;
    return Math.abs(fromVertex) < EPSILON
      ? radius
      : (radius * Math.cos(step / 2)) /
          Math.cos(Math.abs(fromVertex) - step / 2);
  };
}

function rectangleOutline(
  sizeX: number,
  sizeY: number,
  rotation = 0,
): Outline {
  return (angle) =>
    1 /
    Math.max(
      Math.abs(Math.cos(angle - rotation)) / (sizeX / 2),
      Math.abs(Math.sin(angle - rotation)) / (sizeY / 2),
    );
}

/** The square collar with the triangular ridge on its -Y face. */
function ridgedOutline(
  square: Outline,
  boxWidth: number,
  notchWidth: number,
  notchHeight: number,
): Outline {
  const half = boxWidth / 2;
  const halfNotch = notchWidth / 2;
  return (angle) => {
    const x = Math.abs(Math.cos(angle));
    const down = -Math.sin(angle);
    return x * half < halfNotch * down - EPSILON
      ? (half + notchHeight) / (down + (notchHeight * x) / halfNotch)
      : square(angle);
  };
}

/** The tube's own facets, plus every corner that is not already on one. */
function sharedAngles(segments: number, corners: number[]) {
  const angles = Array.from(
    { length: segments },
    (_, index) => (index / segments) * FULL_TURN,
  );
  for (const corner of corners) {
    const angle = THREE.MathUtils.euclideanModulo(corner, FULL_TURN);
    const known = angles.some((other) => {
      const apart = Math.abs(other - angle);
      return Math.min(apart, FULL_TURN - apart) < ANGLE_TOLERANCE;
    });
    if (!known) angles.push(angle);
  }
  return angles.sort((a, b) => a - b);
}

/**
 * Every outline goes around the same axis, so all of them are sampled at the
 * same angles and joined ring to ring. Corners then always meet corners, even
 * where two outlines touch, such as a collar as wide as the tube.
 */
export function createDoorLockAdapterGeometry(
  params: ModelParams,
  model: DoorLockAdapterModelDefinition,
) {
  const tubeDiameter = getParam(params, "tubeDiameter");
  const tubeLength = getParam(params, "tubeLength");
  const boxWidth = Math.max(getParam(params, "boxWidth"), tubeDiameter);
  const boxLength = Math.min(getParam(params, "boxLength"), tubeLength);
  const notchHeight = getParam(params, "notchHeight");
  const notchWidth = Math.min(getParam(params, "notchWidth"), boxWidth);
  const notchLength = Math.min(getParam(params, "notchLength"), boxLength);
  const cutoutWidth = getParam(params, "cutoutWidth");
  const cutoutLength = getParam(params, "cutoutLength");
  const rotation = THREE.MathUtils.degToRad(getParam(params, "cutoutRotation"));
  const { radialSegments } = model.geometry;

  const tube = circleOutline(tubeDiameter / 2, radialSegments);
  const collar = rectangleOutline(boxWidth, boxWidth);
  const ridged = ridgedOutline(collar, boxWidth, notchWidth, notchHeight);
  const slot = rectangleOutline(cutoutLength, cutoutWidth, rotation);

  const slotCorner = Math.atan2(cutoutWidth, cutoutLength);
  const notchCorner = Math.atan2(notchWidth, boxWidth);
  const angles = sharedAngles(radialSegments, [
    ...[1, 3, 5, 7].map((eighth) => (eighth * Math.PI) / 4),
    ...[-notchCorner, 0, notchCorner].map((turn) => turn - Math.PI / 2),
    ...[slotCorner, -slotCorner, Math.PI - slotCorner, Math.PI + slotCorner].map(
      (turn) => turn + rotation,
    ),
  ]);

  const boxBottom = (tubeLength - boxLength) / 2;
  const boxTop = boxBottom + boxLength;
  const notchBottom = (tubeLength - notchLength) / 2;
  const notchTop = notchBottom + notchLength;
  const outside: Ring[] = [
    { bottom: 0, top: boxBottom, outline: tube },
    { bottom: boxBottom, top: notchBottom, outline: collar },
    { bottom: notchBottom, top: notchTop, outline: ridged },
    { bottom: notchTop, top: boxTop, outline: collar },
    { bottom: boxTop, top: tubeLength, outline: tube },
  ]
    .filter((section) => section.top - section.bottom > EPSILON)
    .flatMap(({ bottom, top, outline }) => [
      { outline, z: bottom },
      { outline, z: top },
    ]);

  const positions: number[] = [];
  const point = ({ outline, z }: Ring, angle: number) => {
    const radius = outline(angle);
    return new THREE.Vector3(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      z,
    );
  };
  const addTriangle = (...corners: THREE.Vector3[]) => {
    const [a, b, c] = corners;
    // Where two outlines touch there is no face between them.
    if (a.equals(b) || b.equals(c) || c.equals(a)) return;
    for (const { x, y, z } of corners) positions.push(x, y, z);
  };
  const join = (from: Ring, to: Ring, hasFace?: (angle: number) => boolean) => {
    angles.forEach((angle, index) => {
      const next = angles[(index + 1) % angles.length];
      if (hasFace && !(hasFace(angle) && hasFace(next))) return;
      const a = point(from, angle);
      const b = point(from, next);
      const c = point(to, next);
      const d = point(to, angle);
      addTriangle(a, b, c);
      addTriangle(a, c, d);
    });
  };

  const first = outside[0];
  const last = outside[outside.length - 1];
  const slotBottom = { outline: slot, z: 0 };
  const slotTop = { outline: slot, z: tubeLength };
  // A slot that breaks out of the tube leaves no end face there. Such a part
  // cannot exist, so the mesh stays open and the checks report it.
  const slotInside = (angle: number) =>
    slot(angle) < Math.min(first.outline(angle), last.outline(angle));
  join(slotBottom, first, slotInside);
  for (let index = 1; index < outside.length; index += 1) {
    join(outside[index - 1], outside[index]);
  }
  join(last, slotTop, slotInside);
  join(slotTop, slotBottom);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function getDoorLockAdapterDimensions(
  params: ModelParams,
): ModelDimensions {
  const tubeDiameter = getParam(params, "tubeDiameter");
  const boxWidth = Math.max(getParam(params, "boxWidth"), tubeDiameter);
  return {
    length: boxWidth,
    width: Math.max(tubeDiameter, boxWidth + getParam(params, "notchHeight")),
    height: getParam(params, "tubeLength"),
  };
}

export function updateDoorLockAdapterGuide(
  mesh: THREE.Mesh,
  params: ModelParams,
) {
  const dimensions = getDoorLockAdapterDimensions(params);
  const notchHeight = getParam(params, "notchHeight");
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(
    dimensions.length,
    dimensions.width,
    dimensions.height,
  );
  mesh.position.set(0, -notchHeight / 2, dimensions.height / 2);
}

export function getDoorLockAdapterParameterLimits(
  model: DoorLockAdapterModelDefinition,
  params: ModelParams,
  key: string,
): NumberLimits {
  const limits = { ...getParameter(model, key).limits };
  const minimumWall = model.geometry.minimumWallThickness;

  if (key === "tubeDiameter") {
    const requiredDiameter = Math.max(
      limits.min,
      Math.hypot(
        getParam(params, "cutoutWidth"),
        getParam(params, "cutoutLength"),
      ) + minimumWall * 2,
    );
    limits.min = Number(
      (Math.ceil(requiredDiameter / limits.step) * limits.step).toFixed(6),
    );
    limits.max = Math.min(limits.max, getParam(params, "boxWidth"));
  } else if (key === "tubeLength") {
    limits.min = Math.max(limits.min, getParam(params, "boxLength"));
  } else if (key === "boxWidth") {
    limits.min = Math.max(
      limits.min,
      getParam(params, "tubeDiameter"),
      getParam(params, "notchWidth"),
    );
  } else if (key === "boxLength") {
    limits.min = Math.max(limits.min, getParam(params, "notchLength"));
    limits.max = Math.min(limits.max, getParam(params, "tubeLength"));
  } else if (key === "notchLength") {
    limits.max = Math.min(limits.max, getParam(params, "boxLength"));
  } else if (key === "notchWidth") {
    limits.max = Math.min(limits.max, getParam(params, "boxWidth"));
  } else if (key === "cutoutWidth" || key === "cutoutLength") {
    const otherDimension = getParam(
      params,
      key === "cutoutWidth" ? "cutoutLength" : "cutoutWidth",
    );
    const availableRadius =
      getParam(params, "tubeDiameter") / 2 - minimumWall;
    limits.max = Math.min(
      limits.max,
      2 *
        Math.sqrt(
          Math.max(0, availableRadius ** 2 - (otherDimension / 2) ** 2),
        ),
    );
  }

  return limits;
}

export function getDoorLockAdapterAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: DoorLockAdapterModelDefinition,
): AuditItem {
  const tubeDiameter = getParam(params, "tubeDiameter");
  const tubeLength = getParam(params, "tubeLength");
  const boxWidth = getParam(params, "boxWidth");
  const boxLength = getParam(params, "boxLength");
  const notchHeight = getParam(params, "notchHeight");
  const notchWidth = getParam(params, "notchWidth");
  const notchLength = getParam(params, "notchLength");
  const cutoutWidth = getParam(params, "cutoutWidth");
  const cutoutLength = getParam(params, "cutoutLength");
  const cutoutRotation = getParam(params, "cutoutRotation");
  const minimumWall =
    tubeDiameter / 2 - Math.hypot(cutoutWidth / 2, cutoutLength / 2);
  const pass = (value: string): AuditItem => ({
    label: check.label,
    value,
    status: "pass",
  });
  const warn = (value: string): AuditItem => ({
    label: check.label,
    value,
    status: "warn",
  });

  switch (check.key) {
    case "adapterTube":
      return pass(
        `${formatLength(tubeDiameter, unit)} Ø × ${formatLength(tubeLength, unit)}`,
      );
    case "adapterCollar":
      return boxWidth >= tubeDiameter && boxLength <= tubeLength
        ? pass(`${formatLength(boxWidth, unit)} × ${formatLength(boxLength, unit)}`)
        : warn("Collar must wrap the tube");
    case "adapterNotch":
      return notchLength <= boxLength && notchWidth <= boxWidth
        ? pass(
            `${formatLength(notchWidth, unit)} W × ${formatLength(notchHeight, unit)} H × ${formatLength(notchLength, unit)} L`,
          )
        : warn("Notch exceeds collar");
    case "adapterCutout":
      return pass(
        `${formatLength(cutoutWidth, unit)} × ${formatLength(cutoutLength, unit)} @ ${cutoutRotation.toFixed(0)}°`,
      );
    case "adapterWallThickness":
      return minimumWall >= model.geometry.minimumWallThickness
        ? pass(formatLength(minimumWall, unit))
        : warn(`${formatLength(minimumWall, unit)} minimum wall`);
    case "adapterCentering":
      return pass("Collar, notch, and slot centered");
    default:
      return warn("Unsupported audit check");
  }
}
