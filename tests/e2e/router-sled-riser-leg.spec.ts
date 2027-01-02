import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getDefaultParams,
  getParameterLimits,
  getRouterSledRiserLegSpec,
  getSpacerStack,
  type RouterSledRiserLegModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/router-sled-riser-leg/model.json"), "utf8"),
) as RouterSledRiserLegModelDefinition;
const IN = 25.4;
const specFor = (changes: Record<string, number>) =>
  getRouterSledRiserLegSpec({ ...getDefaultParams(model), ...changes }, model);

test("picks the lowest stack that clears the board", () => {
  const stacks = ([
    [0.5, []],
    [0.75, [0.25]],
    [1.5, [1]],
    [2, [1, 0.5]],
    [2.5, [1, 0.75, 0.25]],
    [3, [1, 0.75, 0.5, 0.25]],
  ] as const).map(([board, stack]) => [board, specFor({ boardThickness: board * IN }).stack.map((h) => h / IN), stack] as const);
  for (const [board, actual, expected] of stacks) {
    expect(actual.length, `${board} in`).toBe(expected.length);
    expected.forEach((height, i) => expect(actual[i], `${board} in`).toBeCloseTo(height, 6));
  }
  for (let step = 0; step <= 10; step += 1) {
    expect(getSpacerStack(step * 0.25 * IN, model.geometry.spacers).missing).toBeCloseTo(0, 6);
  }
});

test("chooses a bolt for the stack and says when the stack runs out", () => {
  expect([0.5, 1.5, 2.25, 3].map((board) => specFor({ boardThickness: board * IN }).boltLength)).toEqual([60, 60, 80, 100]);
  const tooTall = specFor({ boardThickness: 3 * IN, boardGap: IN });
  expect(tooTall.rise).toBeCloseTo(2.5 * IN, 6);
  expect(tooTall.actualGap).toBeLessThan(tooTall.boardGap);
});

test("keeps the key socket inside the foot", () => {
  const params = getDefaultParams(model);
  expect(getParameterLimits(model, { ...params, footWidth: 45 }, "legThickness").max).toBeCloseTo(36.6, 6);
  expect(getParameterLimits(model, { ...params, legThickness: 40 }, "footWidth").min).toBeCloseTo(48.4, 6);
});

test("opens a 3 in link, updates the stack, and exports every part", async ({ page }) => {
  await page.goto("/?model=router-sled-riser-leg&unit=in&boardThickness=3");
  const board = page.getByLabel("Board thickness in inches");
  await expect(board).toHaveValue("3");
  await expect(page.getByText("Stack per foot: 1 in + 3/4 in + 1/2 in + 1/4 in")).toBeVisible();
  await board.fill("1/2");
  await board.press("Enter");
  await expect(page.getByText("Stack per foot: no spacers")).toBeVisible();
  await expect(page).toHaveURL(/boardThickness=0\.5/);

  const names: string[] = [];
  page.on("download", (download) => names.push(download.suggestedFilename()));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export leg, shoe & spacer STLs" }).click();
  await expect.poll(() => names.length, { timeout: 20_000 }).toBe(model.parts!.length);
  for (const { key } of model.parts!) expect(names.some((name) => name.endsWith(`-${key}.stl`)), key).toBe(true);
});
