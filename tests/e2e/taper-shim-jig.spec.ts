import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import {
  createTaperShimJigGeometry,
  getDefaultParams,
  getParameterLimits,
  getTaperShimJigSpec,
  type TaperShimJigModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/taper-shim-jig/model.json"), "utf8"),
) as TaperShimJigModelDefinition;

function analyze(geometry: THREE.BufferGeometry) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = source.getAttribute("position");
  const edges = new Map<string, number>();
  const key = (index: number) =>
    [position.getX(index), position.getY(index), position.getZ(index)]
      .map((value) => value.toFixed(4))
      .join(",");
  for (let index = 0; index < position.count; index += 3) {
    for (const [a, b] of [
      [index, index + 1],
      [index + 1, index + 2],
      [index + 2, index],
    ]) {
      const edge = [key(a), key(b)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  return {
    bounds: geometry.boundingBox!,
    nonManifoldEdges: [...edges.values()].filter((count) => count !== 2).length,
    position,
  };
}

test("derives the glue-face slope from taper depth over reference length", () => {
  const params = getDefaultParams(model);
  const spec = getTaperShimJigSpec(params, model);
  expect(spec.slope).toBeCloseTo(0.125 / 12, 9);
  expect(spec.angleDegrees).toBeCloseTo(0.5968, 3);
  expect(spec.heelThickness).toBeCloseTo(4 + 272 * (0.125 / 12), 6);
  expect(spec.footTop).toBeCloseTo(spec.heelThickness + 12.7, 6);
  expect(spec.fitsStraight).toBe(false);
  expect(spec.fitsDiagonal).toBe(true);

  const geometry = createTaperShimJigGeometry(params, model);
  const { bounds, nonManifoldEdges, position } = analyze(geometry);
  expect(nonManifoldEdges).toBe(0);
  expect(bounds.min.z).toBeCloseTo(0, 6);
  expect(bounds.max.x - bounds.min.x).toBeCloseTo(280, 4);
  expect(bounds.max.y - bounds.min.y).toBeCloseTo(63.5, 4);
  expect(bounds.max.z).toBeCloseTo(spec.footTop, 4);
  const toeTop = Array.from({ length: position.count }, (_, i) => i).some(
    (i) =>
      Math.abs(position.getX(i) + 140) < 1e-4 &&
      Math.abs(position.getZ(i) - spec.toeThickness) < 1e-4,
  );
  expect(toeTop).toBe(true);
  geometry.dispose();

  // Doubling the jig length must not change the angle.
  const shorter = getTaperShimJigSpec({ ...params, jigLength: 200 }, model);
  expect(shorter.slope).toBeCloseTo(spec.slope, 12);
  expect(shorter.fitsStraight).toBe(true);

  // Length and width are capped together by the diagonal bed fit.
  const lengthMax = getParameterLimits(model, { ...params, jigWidth: 100 }, "jigLength").max;
  expect(lengthMax).toBeCloseTo(248 * Math.SQRT2 - 100, 6);
});
