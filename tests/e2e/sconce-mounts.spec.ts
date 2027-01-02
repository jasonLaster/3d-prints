import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getDefaultParams,
  getParameterLimits,
  getSconceBracketSpec,
  getSconceFrenchCleatSpec,
  getSconceKeyholeRailSpec,
  type SconceBracketModelDefinition,
  type SconceFrenchCleatModelDefinition,
  type SconceKeyholeRailModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const load = (id: string) => JSON.parse(fs.readFileSync(path.join(root, `public/models/${id}/model.json`), "utf8"));
const bracket = load("sconce-keyhole-bracket") as SconceBracketModelDefinition;
const cleat = load("sconce-french-cleat") as SconceFrenchCleatModelDefinition;
const rail = load("sconce-keyhole-rail") as SconceKeyholeRailModelDefinition;

test("more room to miss needs a taller opening", () => {
  const defaults = getDefaultParams(rail);
  const spec = getSconceKeyholeRailSpec(defaults, rail);
  // 5 flange + 0.5 gap + 21 button, 10.8 of lift and 0.5 to spare.
  expect(spec.neededGap).toBeCloseTo(37.8, 6);
  // 0.1 mm more each way makes the button 0.2 mm wider and the lift 0.1 mm higher.
  expect(getParameterLimits(rail, defaults, "wiggle").max).toBeCloseTo(3.6, 6);
  expect(getParameterLimits(rail, { ...defaults, gapHeight: 60 }, "wiggle").max).toBe(8);
});

test("keyhole spacing follows the light and the screws stay inside the oak", () => {
  const defaults = getDefaultParams(bracket);
  const spec = getSconceBracketSpec(defaults, bracket);
  expect(spec.spacing).toBeCloseTo(762 - 2 * 12.7 - 2 * 16.1, 6);
  expect(spec.oakBite).toBe(12.7);
  for (const oakThickness of [9.5, 12.7, 19.05, 25.4]) {
    const { oakBite } = getSconceBracketSpec({ ...defaults, oakThickness }, bracket);
    expect(oakBite! - 4.5).toBeLessThanOrEqual(oakThickness - 2.5 + 1e-6);
  }
  // A 6.4 mm slot, 10 mm from the middle, with 4 mm past its end: 34.4 mm, rounded up.
  expect(getParameterLimits(bracket, { ...defaults, wallScrewShank: 5, sidePlay: 1.4 }, "height").min).toBe(35);
});

test("the cleat fits its opening and its stops leave only the play asked for", () => {
  const defaults = getDefaultParams(cleat);
  const spec = getSconceFrenchCleatSpec(defaults, cleat);
  expect(-spec.bottom + 7 + 1.5).toBeCloseTo(38.1, 6);
  expect(spec.hookLength).toBeCloseTo(240 - 16 - 1, 6);
  expect(spec.lightScrew).toBe(25.4);
  // Bigger wall screws need a taller opening.
  const big = { ...defaults, wallScrewHead: 9.5, wallScrewShank: 5 };
  expect(getParameterLimits(cleat, big, "gapHeight").min).toBeGreaterThan(getParameterLimits(cleat, defaults, "gapHeight").min);
});

for (const { model, query, status, button } of [
  { model: bracket, query: "sconceLength=700", status: "Wall screws 642.4 mm apart", button: "Export part STLs" },
  { model: cleat, query: "gapHeight=50", status: "Fits a 50.0 mm opening", button: "Export both cleat STLs" },
  { model: rail, query: "spacing=180", status: "Each can miss by 3.5 mm in any direction", button: "Export all part STLs" },
]) {
  test(`${model.id} opens from a link and exports its parts`, async ({ page }) => {
    await page.goto(`/?model=${model.id}&unit=mm&${query}`);
    await expect(page.getByText(status)).toBeVisible();
    const names: string[] = [];
    page.on("download", (download) => names.push(download.suggestedFilename()));
    await page.getByRole("button", { name: "Workspace actions" }).click();
    await page.getByRole("button", { name: button }).click();
    await expect.poll(() => names.length, { timeout: 20_000 }).toBe(model.parts!.length);
    for (const { key } of model.parts!) expect(names.some((name) => name.endsWith(`-${key}.stl`)), key).toBe(true);
  });
}
