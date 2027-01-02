import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDefaultParams, type SandpaperBoxModelDefinition } from "../../src/models";
import { changeParam, openParams } from "../../src/models/parameters";
import { getPrintDefinition } from "../../src/models/registry";
import { DIVIDER_SLOT_KEYS, getSandpaperBoxSpec } from "../../src/models/sandpaperBox";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/sandpaper-box/model.json"), "utf8"),
) as SandpaperBoxModelDefinition;
const definition = getPrintDefinition(model);

test("dividers never share a slot and push their neighbors", () => {
  const slots = (params: Record<string, number>) => DIVIDER_SLOT_KEYS.slice(0, params.dividerCount).map((key) => params[key]);
  const start = openParams(definition, model, getDefaultParams(model));
  expect(slots(start)).toEqual([4, 9, 13, 18]);
  expect(slots(changeParam(definition, model, start, "dividerSlot1", 15))).toEqual([15, 16, 17, 18]);
  expect(slots(changeParam(definition, model, start, "dividerSlot4", 4))).toEqual([1, 2, 3, 4]);
  // Fewer slots squeeze the dividers together instead of losing one.
  const short = changeParam(definition, model, { ...start, length: 120 }, "slotPitch", 20);
  const spec = getSandpaperBoxSpec(short, model);
  expect(spec.dividerXs).toHaveLength(4);
  expect(new Set(slots(short)).size).toBe(4);
  expect(Math.min(...spec.compartments.map(({ width }) => width))).toBeGreaterThan(0);
});
