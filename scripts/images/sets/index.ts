import * as THREE from "three";
import { getFenceMiterJigSpec, type FenceMiterJigModelDefinition } from "../../../src/models/fenceMiterJig";
import { getSawStopMiterRunnerSpec, type SawStopMiterRunnerModelDefinition } from "../../../src/models/sawStopMiterRunner";
import { getParam } from "../../../src/models/shared";
import type { ModelConfig, ModelParams } from "../../../src/models/types";
import { box, boxGeometry, crosscutSled, place, rod, SAW, solid, tableSaw, type PropPart } from "./props";
import { unionAll } from "../../../src/models/csg";

// Where a model is used. A render in models/<id>/listing.json names one of
// these with "set". Every set is in the model's own coordinates.

type SetBuilder = (params: ModelParams, config: ModelConfig) => PropPart[];

/** A runner lies along x, so the saw turns a quarter to put its left slot there. */
function inLeftSlot(parts: PropPart[], tableZ: number, along = 0) {
  return place(parts, new THREE.Matrix4().makeRotationZ(-Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(-SAW.leftSlot, -along, 0)).premultiply(new THREE.Matrix4().makeTranslation(0, 0, tableZ)));
}

function sawStopSlot(params: ModelParams, config: ModelConfig, { height = 0, sled = [] as PropPart[], along = 0 } = {}) {
  const spec = getSawStopMiterRunnerSpec(params, config as SawStopMiterRunnerModelDefinition);
  const slot = {
    width: spec.slotWidth,
    depth: getParam(params, "slotDepth"),
    wide: { width: getParam(params, "tSlotWidth"), height: spec.undercut },
  };
  return inLeftSlot([...tableSaw({ slot, height }), ...sled], spec.height, along);
}

const PLAIN_SLOT = (params: ModelParams) => ({ width: getParam(params, "miterSlotWidth"), depth: 9.7 });

const SETS: Record<string, Record<string, SetBuilder>> = {
  "sawstop-miter-runner": {
    "in-slot": (params, config) => sawStopSlot(params, config, { height: 40 }),
    "sled-above": (params, config) => sawStopSlot(params, config, { height: 40, sled: crosscutSled({ lift: 100 }) }),
    "on-sled": (params, config) => {
      const spec = getSawStopMiterRunnerSpec(params, config as SawStopMiterRunnerModelDefinition);
      return inLeftSlot(crosscutSled({ lift: 0 }), spec.height);
    },
    // At the operator's end of the table, so the runner shows under the sled.
    "sled-on-saw": (params, config) => sawStopSlot(params, config, { height: 55, along: SAW.front + 50, sled: crosscutSled({ lift: 0, y: SAW.front + 150 }) }),
  },
  "miter-runner-wedge": {
    "in-slot": (params) => inLeftSlot(tableSaw({ slot: PLAIN_SLOT(params), height: 40 }), 9.2),
  },
  "fence-miter-jig": {
    "on-fence": (params, config) => {
      const model = config as FenceMiterJigModelDefinition;
      const g = model.geometry;
      const spec = getFenceMiterJigSpec(params, model);
      const x = (a: number) => spec.side * (a - spec.center);
      const y = (c: number) => c - spec.length / 2;
      const blade = x(-spec.face - g.bladeOffset);
      const saw = tableSaw({
        slot: { width: 19.05, depth: 9.5, wide: { width: 25.4, height: 3.2 } },
        tilt: spec.tilt,
        height: 70,
        fence: { x: x(spec.clearance / 2) - blade, width: spec.fenceWidth, height: spec.fenceHeight },
      });
      // The board is about to reach the blade.
      place(saw, new THREE.Matrix4().makeTranslation(blade, spec.length / 2 + 95, 0));
      const [face, front] = [x(0), x(-spec.face - spec.stock)];
      // A clamp around the far edge of the board, above the blade.
      const back = y(spec.length) + 2;
      const [cy, cz, half] = [back - 42, 150, 8];
      const clamp = solid((scope) => unionAll(scope, [
        box(scope, [front - 34, back, cz - half], [face + 16, back + 16, cz + half], 1),
        box(scope, [face, cy - 11, cz - half], [face + 16, back + 1, cz + half], 1),
        box(scope, [front - 34, cy - 11, cz - half], [front - 18, back + 1, cz + half], 1),
      ]));
      return [
        ...saw,
        { id: "board", finish: "wood", geometry: boxGeometry([front, y(g.stopDepth), 0.2], [x(-spec.face), y(spec.length - 15), 265], 0.6) },
        { id: "clamp", finish: "black", geometry: clamp },
        { id: "clamp-screw", finish: "steel", geometry: rod([front - 62, cy, cz], [front - 3, cy, cz], 5) },
        { id: "clamp-pad", finish: "black", geometry: rod([front - 5, cy, cz], [front, cy, cz], 11) },
        { id: "clamp-handle", finish: "black", geometry: rod([front - 100, cy, cz], [front - 50, cy, cz], 11, 13) },
      ];
    },
  },
};

export function buildSet(id: string, name: string, params: ModelParams, config: ModelConfig): PropPart[] {
  const build = SETS[id]?.[name];
  if (!build) throw new Error(`${id} has no set "${name}" in scripts/images/sets/index.ts`);
  return build(params, config);
}
