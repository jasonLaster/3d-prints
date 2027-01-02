import { extrudeInFrame, subtractAll } from "../../../src/models/csg";
import { circle } from "../../../src/parts/pockets";
import { box, boxGeometry, PLAN, rod, solid, type PropPart } from "./solids";

/**
 * A workbench with its face vise closed on something `held` wide. The bench's
 * top is at z = `top`, its front edge is the vise's fixed jaw, and the vise
 * covers `span` along x.
 */
export function benchVise({ held, top, span: [x0, x1] }: { held: number; top: number; span: [number, number] }): PropPart[] {
  const middle = (x0 + x1) / 2;
  const front = -held / 2;
  const axis = top - 75;
  return [
    { id: "bench", finish: "bench", geometry: boxGeometry([-760, held / 2, top - 70], [760, held / 2 + 620, top], 2) },
    { id: "bench-apron", finish: "bench", geometry: boxGeometry([-700, held / 2 + 25, top - 210], [700, held / 2 + 590, top - 70.5], 1) },
    { id: "vise-pad", finish: "bench", geometry: boxGeometry([x0, held / 2 - 0.2, top - 140], [x1, held / 2 + 24, top - 70.5], 1) },
    { id: "vise-jaw", finish: "wood", geometry: boxGeometry([x0, front - 48, top - 140], [x1, front, top], 4) },
    ...[-70, 70].map((x, i): PropPart => ({ id: `vise-rod-${i}`, finish: "steel", geometry: rod([middle + x, front - 20, axis - 45], [middle + x, held / 2 + 40, axis - 45], 9) })),
    { id: "vise-screw", finish: "steel", geometry: rod([middle, front - 105, axis], [middle, held / 2 + 40, axis], 13) },
    { id: "vise-hub", finish: "black", geometry: rod([middle, front - 112, axis], [middle, front - 48, axis], 22) },
    { id: "vise-handle", finish: "wood", geometry: rod([middle - 105, front - 98, axis - 62], [middle + 105, front - 98, axis + 62], 8) },
  ];
}

/** A compact trim router standing on z = `deck`, with its bit sticking out `projection`. */
export function trimRouter({ x, y, deck, base, bushing, bit, projection }: { x: number; y: number; deck: number; base: number; bushing: number; bit: number; projection: number }): PropPart[] {
  const column = (z0: number, z1: number, r0: number, r1 = r0) => rod([x, y, deck + z0], [x, y, deck + z1], r0, r1);
  return [
    { id: "router-sole", finish: "black", geometry: column(0.1, 7, base / 2) },
    // A cage with openings, so that the bit and the bushing show.
    {
      id: "router-base", finish: "aluminium",
      geometry: solid((scope) => subtractAll(scope, extrudeInFrame(scope, PLAN, circle(86), 7, 72), [
        extrudeInFrame(scope, PLAN, circle(70), 6, 73),
        box(scope, [-60, -24, 14], [60, 24, 46]), box(scope, [-24, -60, 14], [24, 60, 46]),
      ])).translate(x, y, deck),
    },
    { id: "router-motor", finish: "black", geometry: column(40, 128, 34.5) },
    { id: "router-body", finish: "paint", color: "#3d6a5c", geometry: column(128, 176, 36, 34) },
    { id: "router-cap", finish: "black", geometry: column(176, 192, 32, 27) },
    { id: "router-lever", finish: "black", geometry: boxGeometry([x + 41, y - 9, deck + 50], [x + 54, y + 9, deck + 68], 2) },
    { id: "router-collet", finish: "steel", geometry: column(20, 41, 11) },
    { id: "router-bushing", finish: "steel", geometry: column(-6, 7, bushing / 2) },
    { id: "router-bit", finish: "steel", geometry: column(-projection, 21, bit / 2) },
    { id: "router-cord", finish: "black", geometry: rod([x, y + 20, deck + 188], [x, y + 60, deck + 245], 4) },
  ];
}
