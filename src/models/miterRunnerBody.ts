import type { Manifold, Vec2 } from "manifold-3d-v4";
import { circle } from "../parts/pockets";
import { extrudeInFrame, hullInFrame, manifoldToGeometry, subtractAll, unionAll, withCsg, type CsgScope, type Frame } from "./csg";
import type { ScenePart } from "./definition";
import { createMiterRunnerWedgeGeometry, getMiterRunnerWedgeSpec } from "./miterRunnerWedge";
import type { MiterRunnerWedgeModelDefinition, ModelParams } from "./types";

// Based on Claymuh's "Adjustable Width Miter Track Runner" (makerworld.com/en/models/1619057).
// The runner that the wedge is glued to, drawn from the faces and edges of
// reference/Main Part.step. Sizes are the source's own, in its frame: x across
// the slot, y along it, z up from the slot floor. On screen X runs along the slot.

const LENGTH = 250;
const WIDTH = 18.8;
const HEIGHT = 9.2;
/** The wedge's seat. Above it, the sloped face replaces the runner's edge. */
const SHELF = 3.7;
const BOTTOM_CHAMFER = 2;
/** The sloped face, at both ends of the runner. */
const SLOPE: [Vec2, Vec2] = [[15.666, 0], [11.303, LENGTH]];
const SCREW = { at: [50, 100, 150, 200], x: WIDTH / 2, hole: 3.75, head: 7.84 };

const SLOT: Frame = { origin: [-LENGTH / 2, WIDTH / 2, 0], u: [0, -1, 0], v: [1, 0, 0], w: [0, 0, 1] };

function outline(inset: number): Vec2[] {
  // Each end is cut back at 40° to the slot's direction, to lead into the slot.
  const [x0, x1, run] = [inset, WIDTH - inset, 5 - inset];
  const nose = run / Math.tan((40 * Math.PI) / 180);
  return [[5, 0], [13.8, 0], [x1, nose], [x1, LENGTH - nose], [13.8, LENGTH], [5, LENGTH], [x0, LENGTH - nose], [x0, nose]];
}

/** Resting on the slot floor, which is also how it prints. */
function buildBody(scope: CsgScope): Manifold {
  const bar = unionAll(scope, [
    hullInFrame(scope, SLOT, [{ outline: outline(BOTTOM_CHAMFER), w: 0 }, { outline: outline(0), w: BOTTOM_CHAMFER }]),
    extrudeInFrame(scope, SLOT, outline(0), BOTTOM_CHAMFER - 0.01, HEIGHT),
  ]);
  const [near, far] = SLOPE;
  const at = (diameter: number, y: number) => circle(diameter).map(([a, b]): Vec2 => [a + SCREW.x, b + y]);
  return subtractAll(scope, bar, [
    extrudeInFrame(scope, SLOT, [[near[0], -1], [WIDTH + 1, -1], [WIDTH + 1, LENGTH + 1], [far[0], LENGTH + 1], far, near], SHELF, HEIGHT + 1),
    ...SCREW.at.flatMap((y) => [
      extrudeInFrame(scope, SLOT, at(SCREW.hole, y), -1, HEIGHT + 1),
      // 45° countersinks: the screws go up into the sled.
      hullInFrame(scope, SLOT, [
        { outline: at(SCREW.head + 1, y), w: -0.5 },
        { outline: at(SCREW.hole, y), w: (SCREW.head - SCREW.hole) / 2 },
      ]),
    ]),
  ]);
}

export function createMiterRunnerBodyGeometry() {
  return withCsg((_csg, scope) => manifoldToGeometry(buildBody(scope)));
}

/** The wedge where it is glued: on the runner's shelf, against its slope. */
export function createPlacedMiterRunnerWedgeGeometry(params: ModelParams, model: MiterRunnerWedgeModelDefinition) {
  const { finishedRunnerWidth, nearOuterY, farOuterY } = getMiterRunnerWedgeSpec(params, model);
  const g = model.geometry;
  const wedge: Vec2[] = [
    [g.interfaceStartX, g.interfaceStartY],
    [finishedRunnerWidth, nearOuterY],
    [finishedRunnerWidth, farOuterY],
    [g.capShoulderX, g.interfaceEndY],
    [g.interfaceEndX, g.interfaceEndY],
  ];
  return withCsg((_csg, scope) => manifoldToGeometry(extrudeInFrame(scope, SLOT, wedge, g.sourceBottomZ, g.sourceTopZ)));
}

export function createMiterRunnerPreviewParts(): ScenePart[] {
  return [{ key: "runner", material: "accent", geometry: createMiterRunnerBodyGeometry() }];
}

export function createMiterRunnerPartGeometries(params: ModelParams, model: MiterRunnerWedgeModelDefinition) {
  return [
    { key: "runner", geometry: createMiterRunnerBodyGeometry() },
    { key: "wedge", geometry: createMiterRunnerWedgeGeometry(params, model) },
  ];
}
