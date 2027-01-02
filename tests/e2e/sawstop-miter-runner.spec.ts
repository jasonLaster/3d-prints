import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getDefaultParams,
  getParameterLimits,
  getSawStopMiterRunnerSpec,
  type SawStopMiterRunnerModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/sawstop-miter-runner/model.json"), "utf8"),
) as SawStopMiterRunnerModelDefinition;
const specFor = (changes: Record<string, number> = {}) =>
  getSawStopMiterRunnerSpec({ ...getDefaultParams(model), ...changes }, model);

test("fits the published slot and keeps mounting and adjusting screws apart", () => {
  const spec = specFor();
  expect(spec.width).toBeCloseTo(18.8, 6);
  expect(spec.height).toBeCloseTo(9.025, 6);
  expect(spec.footWidth).toBeCloseTo(24.4, 6);
  expect(spec.widestSlot).toBeGreaterThan(spec.slotWidth + 0.3);
  for (const length of [100, 180, 240, 320]) {
    const { mounts, adjusters, pitch } = specFor({ length });
    expect(mounts.length).toBe(adjusters.length + 1);
    expect(pitch).toBeGreaterThanOrEqual(model.geometry.minimumPitch);
  }
});

test("keeps the bottom of the T-slot wider than the top", () => {
  const params = { ...getDefaultParams(model), slotWidth: 20 };
  expect(getParameterLimits(model, params, "tSlotWidth").min).toBeCloseTo(23, 6);
});

test("opens a link, hides the T-slot sizes without a foot, and exports both parts", async ({ page }) => {
  await page.goto("/?model=sawstop-miter-runner&unit=mm&slotWidth=19.2");
  await expect(page.getByLabel("Slot width at the top in millimeters")).toHaveValue("19.20");
  await expect(page.getByText("18.95 mm wide · springs reach 19.60 mm")).toBeVisible();
  const undercut = page.getByLabel("Height of the wide part in millimeters");
  await expect(undercut).toBeVisible();
  await page.getByText("Hook under the slot's lips").click();
  await expect(undercut).toBeHidden();
  await page.getByRole("button", { name: "1/4-20 bolts" }).click();
  await expect(page.getByText("4 mounting bolts · 3 adjusters")).toBeVisible();

  const names: string[] = [];
  page.on("download", (download) => names.push(download.suggestedFilename()));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export runner & fit coupon STLs" }).click();
  await expect.poll(() => names.length, { timeout: 20_000 }).toBe(2);
  for (const { key } of model.parts!) expect(names.some((name) => name.endsWith(`-${key}.stl`)), key).toBe(true);
});
