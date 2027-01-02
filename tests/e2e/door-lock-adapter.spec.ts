import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanTriangles, countOpenEdges } from "../../src/cleanTriangles.mjs";
import {
  createDoorLockAdapterGeometry,
  getDefaultParams,
  type DoorLockAdapterModelDefinition,
} from "../../src/models";
import { changeParam } from "../../src/models/parameters";
import { getPrintDefinition } from "../../src/models/registry";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/door-lock-adapter/model.json"), "utf8"),
) as DoorLockAdapterModelDefinition;
const definition = getPrintDefinition(model);
const defaults = getDefaultParams(model);

function measure(params: Record<string, number>) {
  const geometry = createDoorLockAdapterGeometry(params, model);
  const p = cleanTriangles(geometry.getAttribute("position").array);
  geometry.dispose();
  let volume = 0;
  for (let i = 0; i < p.length; i += 9) {
    volume += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7])
      - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6])
      + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
  }
  return { openEdges: countOpenEdges(p), volume };
}

/** Tube, collar and ridge added up by hand, less the slot. */
function expectedVolume(p: Record<string, number>) {
  const sides = model.geometry.radialSegments;
  const tube = (sides / 2) * (p.tubeDiameter / 2) ** 2 * Math.sin((2 * Math.PI) / sides);
  return tube * (p.tubeLength - p.boxLength) + p.boxWidth ** 2 * p.boxLength
    + (p.notchWidth * p.notchHeight * p.notchLength) / 2
    - p.cutoutWidth * p.cutoutLength * p.tubeLength;
}

test("the adapter stays closed and keeps its shape where its sections touch", () => {
  for (const change of [
    {},
    { boxLength: 21 }, // collar longer than the ridge
    { notchLength: 1 },
    { boxWidth: 9.3 }, // collar flush with the tube
    { boxWidth: 20, tubeDiameter: 20 },
    { boxLength: 23 }, // collar reaches both ends
    { boxLength: 23, notchLength: 23 },
    { notchWidth: 10.3 }, // ridge as wide as the collar
    { cutoutRotation: 45 },
  ]) {
    const params = { ...defaults, ...change };
    const { openEdges, volume } = measure(params);
    expect(openEdges, JSON.stringify(change)).toBe(0);
    expect(volume / expectedVolume(params), JSON.stringify(change)).toBeCloseTo(1, 4);
  }
});

test("any run of edits in the app leaves a closed adapter", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 100; run += 1) {
    let params = defaults;
    for (let edit = 0; edit < 12; edit += 1) {
      const { key, limits } = model.parameters[Math.floor(random() * model.parameters.length)];
      const at = [0, 1, random()][Math.floor(random() * 3)];
      params = changeParam(definition, model, params, key, limits.min + at * (limits.max - limits.min));
    }
    const { openEdges, volume } = measure(params);
    expect(openEdges, JSON.stringify(params)).toBe(0);
    expect(volume / expectedVolume(params), JSON.stringify(params)).toBeCloseTo(1, 4);
  }
});

test("a slot that breaks out of the tube is still reported as open", () => {
  for (const change of [{ cutoutLength: 9.5 }, { cutoutWidth: 18 }, { tubeDiameter: 5 }]) {
    expect(measure({ ...defaults, ...change }).openEdges, JSON.stringify(change)).toBeGreaterThan(0);
  }
});
