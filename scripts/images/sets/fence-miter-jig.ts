import * as THREE from "three";
import { unionAll } from "../../../src/models/csg";
import { getFenceMiterJigSpec, type FenceMiterJigModelDefinition } from "../../../src/models/fenceMiterJig";
import { box, boxGeometry, place, rod, solid } from "./solids";
import { tableSaw } from "./tableSaw";
import type { SetBuilder } from "./solids";

export const sets: Record<string, SetBuilder> = {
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
};
