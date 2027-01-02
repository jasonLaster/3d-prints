import type { Vec2 } from "manifold-3d-v4";
import * as THREE from "three";
import { extrudeInFrame, subtractAll, unionAll, type CsgScope, type Frame } from "../../../src/models/csg";
import { circle } from "../../../src/parts/pockets";
import { box, boxGeometry, PLAN, place, rectangle, rod, solid, type PropPart } from "./solids";

/** Sections across the saw (x, z), extruded along y. */
const ALONG_Y: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], w: [0, 1, 0] };
const INCH = 25.4;
export const SAW = {
  /** Slot centers from the blade: 5 1/2 in to the right one, 11 1/8 in apart. */
  rightSlot: 5.5 * INCH,
  leftSlot: (5.5 - 11.125) * INCH,
  front: -343,
  back: 343,
};

/**
 * A cabinet saw. The table's top is z = 0, the blade comes up at x = 0, y = 0,
 * and the operator stands at -y. `fence` is where the fence's blade side is.
 */
export function tableSaw({ slot, tilt = 0, height = 0, fence }: {
  slot: { width: number; depth: number; wide?: { width: number; height: number } };
  tilt?: number;
  /** How far the blade stands up, along its own tilt. 0 leaves it below the table. */
  height?: number;
  fence?: { x: number; width: number; height: number };
}): PropPart[] {
  const { front, back } = SAW;
  const angle = (tilt * Math.PI) / 180;
  const slots = (scope: CsgScope) => [SAW.leftSlot, SAW.rightSlot].flatMap((x) => {
    const cut = (w: number, z0: number, z1: number) => extrudeInFrame(scope, ALONG_Y, rectangle(x - w / 2, z0, x + w / 2, z1), front - 1, back + 1);
    return [
      cut(slot.width, -slot.depth, 1),
      ...(slot.wide ? [cut(slot.wide.width, -slot.depth, -slot.depth + slot.wide.height)] : []),
    ];
  });
  const insert = (grow: number): Vec2[] => {
    const arc = circle(2 * (46 + grow));
    return [...arc.filter(([, y]) => y >= 0).map(([x, y]): Vec2 => [x - 8, y + 130]), ...arc.filter(([, y]) => y < 0).map(([x, y]): Vec2 => [x - 8, y - 130])];
  };
  const top = (x0: number, x1: number, cutters: (scope: CsgScope) => Manifold[]) => solid((scope) =>
    subtractAll(scope, box(scope, [x0, front, -38], [x1, back, 0], 1), cutters(scope)));
  const parts: PropPart[] = [
    { id: "table", finish: "iron", geometry: top(-254, 254, (scope) => [...slots(scope), extrudeInFrame(scope, PLAN, insert(0), -60, 1)]) },
    { id: "wing-left", finish: "iron", geometry: top(-508.5, -254.5, () => []) },
    { id: "wing-right", finish: "iron", geometry: top(254.5, 508.5, () => []) },
    {
      id: "throat-plate", finish: "aluminium",
      geometry: solid((scope) => subtractAll(scope, extrudeInFrame(scope, PLAN, insert(-0.6), -6, -0.2), [
        // The blade leans left, so its slit is widened that way.
        extrudeInFrame(scope, PLAN, rectangle(-4 - 9 * Math.tan(angle), -125, 4, 125), -10, 1),
      ])),
    },
    { id: "front-rail", finish: "black", geometry: boxGeometry([-508, front - 62, -75], [900, front - 8, -12], 3) },
    { id: "back-rail", finish: "black", geometry: boxGeometry([-508, back + 6, -60], [900, back + 40, -14], 3) },
    { id: "extension", finish: "black", geometry: boxGeometry([509, front, -32], [880, back, -0.5], 1) },
    { id: "extension-legs", finish: "black", geometry: solid((scope) => unionAll(scope, [front + 30, back - 70].map((y) => box(scope, [820, y, -860], [860, y + 40, -30], 1)))) },
    { id: "cabinet", finish: "paint", color: "#4b5157", geometry: boxGeometry([-250, -260, -800], [250, 270, -38], 8) },
    { id: "cabinet-base", finish: "black", geometry: boxGeometry([-262, -272, -860], [262, 282, -800], 4) },
    { id: "handwheel", finish: "aluminium", geometry: rod([0, -300, -330], [0, -285, -330], 78) },
    { id: "handwheel-hub", finish: "black", geometry: rod([0, -325, -330], [0, -260, -330], 20) },
  ];
  if (height > 0) {
    const radius = 127;
    parts.push({
      id: "saw-blade", finish: "steel",
      geometry: solid((scope) => {
        const up: [number, number, number] = [-Math.sin(angle), 0, Math.cos(angle)];
        const depth = radius - height;
        const disc: Frame = { origin: [-up[0] * depth, 0, -up[2] * depth], u: up, v: [0, 1, 0], w: [-Math.cos(angle), 0, -Math.sin(angle)] };
        const teeth = 40;
        const outline = Array.from({ length: teeth * 3 }, (_, i): Vec2 => {
          const t = (i / (teeth * 3)) * 2 * Math.PI;
          const r = i % 3 === 0 ? radius : i % 3 === 1 ? radius - 8 : radius - 5;
          return [Math.cos(t) * r, Math.sin(t) * r];
        });
        return scope.track(extrudeInFrame(scope, disc, outline, 0, 2.6).trimByPlane([0, 0, 1], -5));
      }),
    });
  }
  if (fence) {
    const { x, width, height: tall } = fence;
    const face = 12.7;
    const run = [front - 60, back + 45];
    parts.push(
      { id: "fence-tube", finish: "paint", color: "#2c3035", geometry: boxGeometry([x + face, run[0], 6], [x + width - face, run[1], tall - 4], 3) },
      { id: "fence-faces", finish: "plastic", color: "#e9e7e1", geometry: solid((scope) => unionAll(scope, [x, x + width - face].map((a) => box(scope, [a, run[0] + 15, 1.5], [a + face, run[1], tall], 0.8)))) },
      { id: "fence-head", finish: "paint", color: "#2c3035", geometry: boxGeometry([x - 90, front - 110, -34], [x + width + 90, front - 64, 20], 4) },
      { id: "fence-lever", finish: "black", geometry: rod([x + width / 2, front - 100, 0], [x + width / 2, front - 165, -45], 9, 13) },
    );
  }
  return parts;
}

/** A crosscut sled on the saw: its underside is `lift` above the table. */
export function crosscutSled({ lift, y = 0 }: { lift: number; y?: number }): PropPart[] {
  const [x0, x1, y0, y1, thick] = [-290, 290, -215, 215, 18];
  const kerf = (scope: CsgScope) => [box(scope, [-1.6, y0 + 40, lift - 1], [1.6, y1 - 60, lift + thick + 60])];
  const shifted = (from: number[], to: number[], cut = false) => solid((scope) => subtractAll(scope, box(scope, from, to, 1), cut ? kerf(scope) : [])).translate(0, y, 0);
  return [
    { id: "sled-base", finish: "ply", geometry: shifted([x0, y0, lift], [x1, y1, lift + thick], true) },
    { id: "sled-fence", finish: "wood", geometry: shifted([x0 + 15, y0 + 20, lift + thick], [x1 - 15, y0 + 58, lift + thick + 75], true) },
    { id: "sled-far-fence", finish: "wood", geometry: shifted([x0 + 60, y1 - 50, lift + thick], [x1 - 60, y1 - 15, lift + thick + 60]) },
  ];
}

/** A runner lies along x, so the saw turns a quarter to put its left slot there. */
export function inLeftSlot(parts: PropPart[], tableZ: number, along = 0) {
  return place(parts, new THREE.Matrix4().makeRotationZ(-Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(-SAW.leftSlot, -along, 0)).premultiply(new THREE.Matrix4().makeTranslation(0, 0, tableZ)));
}
