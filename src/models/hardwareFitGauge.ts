import type { Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { engrave } from "../fits/coupons";
import { getHardware, type Hardware } from "../parts/hardware";
import { getPocketDepth, getPocketWidth, getThroughHole, hardwarePocket } from "../parts/pockets";
import { formatLength } from "../units";
import { extrudeInFrame, manifoldToGeometry, subtractAll, withCsg, type Frame } from "./csg";
import type { ScenePart } from "./definition";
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

// A bar with the same pocket repeated at growing gaps, for finding the gap
// that suits a printer and filament. Each pocket is marked with its gap in
// hundredths of a millimeter. Coordinates (mm): X along the bar, pockets open up.

export type HardwareFitGaugeModelDefinition = ModelConfig & {
  viewer: "hardware-fit-gauge-v1";
  geometry: {
    /** Plastic left under the deepest pocket. */
    floorThickness: number;
    /** Plastic between pockets and at the edges. */
    wallThickness: number;
    minimumPitch: number;
    markRow: number;
    bedSize: number;
    bedMargin: number;
  };
};

export function getHardwareFitGaugeSpec(
  params: ModelParams,
  { geometry }: HardwareFitGaugeModelDefinition,
) {
  const hardware = getHardware(getParam(params, "hardware"));
  const count = Math.round(getParam(params, "pocketCount"));
  const first = getParam(params, "firstGap");
  const step = getParam(params, "gapStep");
  const gaps = Array.from({ length: count }, (_, i) => Number((first + i * step).toFixed(4)));
  const widest = getPocketWidth(hardware, gaps[count - 1]);
  const pitch = Math.max(geometry.minimumPitch, widest + geometry.wallThickness);
  const length = pitch * count + geometry.wallThickness;
  const width = widest + 2 * geometry.wallThickness + geometry.markRow;
  return {
    hardware,
    gaps,
    pitch,
    length,
    width,
    height: getPocketDepth(hardware) + geometry.floorThickness,
    pocketY: width / 2 - geometry.wallThickness - widest / 2,
    markY: -width / 2 + geometry.markRow / 2,
    stationX: (index: number) => (index - (count - 1) / 2) * pitch,
  };
}

export const getGapMark = (gap: number) => String(Math.round(gap * 100)).padStart(2, "0");

export function createHardwareFitGaugeGeometry(
  params: ModelParams,
  model: HardwareFitGaugeModelDefinition,
) {
  const spec = getHardwareFitGaugeSpec(params, model);
  const [x, y] = [spec.length / 2, spec.width / 2];
  const outline: Vec2[] = [[-x, -y], [x, -y], [x, y], [-x, y]];
  const at = (px: number, py: number, pz: number): Frame => ({
    origin: [px, py, pz],
    u: [1, 0, 0],
    v: [0, 1, 0],
    w: [0, 0, 1],
  });
  return withCsg((_csg, scope) =>
    manifoldToGeometry(
      subtractAll(
        scope,
        extrudeInFrame(scope, at(0, 0, 0), outline, 0, spec.height),
        spec.gaps.flatMap((gap, index) => [
          ...hardwarePocket(scope, at(spec.stationX(index), spec.pocketY, spec.height), spec.hardware, {
            gap,
            through: spec.height + 1,
          }),
          ...engrave(scope, getGapMark(gap), spec.stationX(index), spec.markY, spec.height),
        ]),
      ),
    ),
  );
}

/** A plain stand-in for the bought part, hovering over the first pocket. */
export function createHardwareStandIn(item: Hardware): THREE.BufferGeometry {
  const disc = (diameter: number, height: number, bore = 0) => {
    const shape = new THREE.Shape().absarc(0, 0, diameter / 2, 0, Math.PI * 2, false);
    if (bore) shape.holes.push(new THREE.Path().absarc(0, 0, bore / 2, 0, Math.PI * 2, true));
    return new THREE.ExtrudeGeometry(shape, { bevelEnabled: false, curveSegments: 32, depth: height });
  };
  switch (item.kind) {
    case "magnet":
      return disc(item.diameter, item.height);
    case "insert":
      return disc(item.outer, item.length, item.hole * 0.75);
    case "bearing":
      return disc(item.outer, item.width, item.bore);
    case "socket-screw":
      return disc(item.head, item.height, item.head * 0.5);
    case "flat-screw":
      return new THREE.CylinderGeometry(item.head / 2, item.shaft / 2, (item.head - item.shaft) / 2, 48)
        .rotateX(Math.PI / 2)
        .translate(0, 0, (item.head - item.shaft) / 4);
    default: {
      const radius = item.acrossFlats / 2 / Math.cos(Math.PI / 6);
      const shape = new THREE.Shape(
        Array.from({ length: 6 }, (_, i) => {
          const angle = Math.PI / 6 + (i * Math.PI) / 3;
          return new THREE.Vector2(radius * Math.cos(angle), radius * Math.sin(angle));
        }),
      );
      if (item.kind === "nut") {
        shape.holes.push(new THREE.Path().absarc(0, 0, item.shaft * 0.45, 0, Math.PI * 2, true));
      }
      return new THREE.ExtrudeGeometry(shape, { bevelEnabled: false, depth: item.height });
    }
  }
}

export function createHardwareFitGaugePreviewParts(
  params: ModelParams,
  model: HardwareFitGaugeModelDefinition,
): ScenePart[] {
  const spec = getHardwareFitGaugeSpec(params, model);
  return [
    {
      key: "hardware",
      geometry: createHardwareStandIn(spec.hardware),
      material: spec.hardware.kind === "insert" ? "brass" : "metal",
      position: [spec.stationX(0), spec.pocketY, spec.height + 4],
    },
  ];
}

export function getHardwareFitGaugeDimensions(
  params: ModelParams,
  model: HardwareFitGaugeModelDefinition,
): ModelDimensions {
  const { length, width, height } = getHardwareFitGaugeSpec(params, model);
  return { length, width, height };
}

export function updateHardwareFitGaugeGuide(
  mesh: THREE.Mesh,
  params: ModelParams,
  model: HardwareFitGaugeModelDefinition,
) {
  const { length, width, height } = getHardwareFitGaugeDimensions(params, model);
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BoxGeometry(length, width, height);
  mesh.position.z = height / 2;
}

export function getHardwareFitGaugeParameterLimits(
  model: HardwareFitGaugeModelDefinition,
  _params: ModelParams,
  key: string,
): NumberLimits {
  return { ...getParameter(model, key).limits };
}

const mm = (value: number) => `${value.toFixed(2)} mm`;

export function getHardwareFitGaugeStatusItems(
  params: ModelParams,
  unit: LengthUnit,
  model: HardwareFitGaugeModelDefinition,
) {
  const { gaps, hardware, height, length, width } = getHardwareFitGaugeSpec(params, model);
  return [
    hardware.label,
    `Gaps ${gaps.map((gap) => gap.toFixed(2)).join(" · ")} mm`,
    `Bar ${formatLength(length, unit)} × ${formatLength(width, unit)} × ${formatLength(height, unit)}`,
  ];
}

export function getHardwareFitGaugeAuditValue(
  check: AuditCheckDefinition,
  params: ModelParams,
  unit: LengthUnit,
  model: HardwareFitGaugeModelDefinition,
): AuditItem {
  const spec = getHardwareFitGaugeSpec(params, model);
  const { geometry } = model;
  const row = (value: string, ok = true): AuditItem => ({
    label: check.label,
    value,
    status: ok ? "pass" : "warn",
  });
  switch (check.key) {
    case "gaugePocket":
      return row(`${mm(getPocketDepth(spec.hardware))} deep for a ${spec.hardware.label}`);
    case "gaugeGaps":
      return row(`${mm(spec.gaps[0])} to ${mm(spec.gaps[spec.gaps.length - 1])} in ${spec.gaps.length} pockets`);
    case "gaugeThrough": {
      const hole = getThroughHole(spec.hardware, spec.gaps[0]);
      return row(hole > 0 ? `${mm(hole)} hole behind the first pocket` : "Blind pocket; the insert melts in from above");
    }
    case "gaugeWalls": {
      const wall = spec.hardware.kind === "insert" ? spec.hardware.minimumWall : 1.2;
      return row(
        `${mm(geometry.wallThickness)} beside and ${mm(geometry.floorThickness)} under each pocket`,
        geometry.wallThickness >= wall,
      );
    }
    case "gaugeBed": {
      const room = geometry.bedSize - 2 * geometry.bedMargin;
      return row(`${formatLength(spec.length, unit)} long on a ${geometry.bedSize} mm bed`, spec.length <= room);
    }
    case "printOrientation":
      return row("Flat on the plate, pockets up, no supports");
    default:
      return row("Unsupported audit check", false);
  }
}
