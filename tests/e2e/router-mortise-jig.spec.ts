import { expect, test, type Download } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAuditItems,
  getDefaultParams,
  getParameterLimits,
  getRouterMortiseJigSpec,
  type ModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/router-mortise-jig/model.json"), "utf8"),
) as Extract<ModelDefinition, { viewer: "router-mortise-jig-v1" }>;
const warnings = (params: ReturnType<typeof getDefaultParams>) =>
  buildAuditItems(params, "mm", model).filter(({ status }) => status === "warn").map(({ label }) => label);

test("sizes the opening for the bushing and the bit", () => {
  const params = getDefaultParams(model);
  const spec = getRouterMortiseJigSpec(params, model);
  expect(spec.openingWidth).toBeCloseTo(18.2, 6);
  expect(spec.openingLength).toBeCloseTo(48.2, 6);
  expect(spec.projection).toBe(39);
  expect(warnings(params)).toEqual([]);
});

test("keeps presets and coupled settings within reach", () => {
  for (const preset of model.presets) {
    const params = { ...getDefaultParams(model), ...preset, label: 0 };
    for (const key of ["mortiseWidth", "mortiseLength", "routerBitDiameter"]) {
      const { min, max } = getParameterLimits(model, params, key);
      expect(params[key as "mortiseWidth"], `${preset.label} ${key}`).toBeGreaterThanOrEqual(min);
      expect(params[key as "mortiseWidth"], `${preset.label} ${key}`).toBeLessThanOrEqual(max);
    }
  }
  const params = getDefaultParams(model);
  // A bit cannot be wider than its mortise, and has to fit in the bushing.
  expect(getParameterLimits(model, { ...params, mortiseWidth: 6 }, "routerBitDiameter").max).toBe(6);
  expect(getParameterLimits(model, { ...params, guideBushingDiameter: 10 }, "routerBitDiameter").max).toBe(7);
  // The opening has to leave a wall in the template.
  expect(getParameterLimits(model, { ...params, guideBushingDiameter: 24, routerBitDiameter: 6 }, "mortiseLength").max).toBeCloseTo(73.8, 6);
  expect(warnings({ ...params, mortiseDepth: 40 })).toEqual(["Bit reach"]);
  expect(warnings({ ...params, workpieceWidth: 20, mortiseWidth: 14 })).toEqual(["Wood beside the mortise"]);
});

test("shows both views, keeps the link and exports the parts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/?model=router-mortise-jig&unit=mm");
  await expect(page.getByRole("heading", { name: "Handheld Router Mortise Jig" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await page.getByRole("button", { name: "Jig only" }).click();
  await page.getByRole("button", { name: /^8 × 30 mm/ }).click();
  await expect(page.getByTestId("viewer-status")).toContainText("Mortise 8.0 mm × 30.0 mm");
  await page.reload();
  await expect(page.getByTestId("viewer-status")).toContainText("Mortise 8.0 mm × 30.0 mm");

  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export deck, template, jaw & gauge STLs" }).click();
  await expect.poll(() => downloads.length).toBe(model.parts.length);
  expect(downloads.map((download) => download.suggestedFilename())).toEqual(
    model.parts.map(({ key }) => `router-mortise-jig-8x30-bit-6-bushing-16-${key}.stl`));
  expect(errors).toEqual([]);
});

test("fits a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/?model=router-mortise-jig&unit=in");
  await expect(page.getByRole("heading", { name: "Handheld Router Mortise Jig" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
