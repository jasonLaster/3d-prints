import { expect, test, type Download } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAuditItems,
  getDefaultParams,
  getParameterLimits,
  getRouterTenonJigSpec,
  type ModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/router-tenon-jig/model.json"), "utf8"),
) as Extract<ModelDefinition, { viewer: "router-tenon-jig-v1" }>;
const warnings = (params: ReturnType<typeof getDefaultParams>) =>
  buildAuditItems(params, "mm", model).filter(({ status }) => status === "warn").map(({ label }) => label);

test("adds the shoulder, the stop and the depths up to the tenon", () => {
  const params = getDefaultParams(model);
  const spec = getRouterTenonJigSpec(params, model);
  expect(spec.shoulder).toBe(2);
  expect(spec.shoulder + spec.tenonLength + spec.stopLength).toBe(model.geometry.windowLength);
  expect(spec.stockThickness - 2 * spec.cheekDepth).toBeCloseTo(spec.tenonThickness + spec.allowance, 9);
  expect(spec.stockWidth - 2 * spec.edgeDepth).toBeCloseTo(spec.tenonWidth, 9);
  expect(warnings(params)).toEqual([]);
});

test("keeps presets and coupled settings within reach", () => {
  for (const preset of model.presets) {
    const params = { ...getDefaultParams(model), ...preset, label: 0 };
    for (const key of ["tenonThickness", "tenonWidth", "tenonLength"] as const) {
      const { min, max } = getParameterLimits(model, params, key);
      expect(params[key], `${preset.label} ${key}`).toBeGreaterThanOrEqual(min);
      expect(params[key], `${preset.label} ${key}`).toBeLessThanOrEqual(max);
    }
  }
  const params = getDefaultParams(model);
  // A tenon cannot be bigger than its stock.
  expect(getParameterLimits(model, { ...params, workpieceWidth: 50 }, "tenonWidth").max).toBe(50);
  expect(getParameterLimits(model, { ...params, workpieceThickness: 20 }, "tenonThickness").max).toBeCloseTo(17.8, 6);
  // A small bit in a wide bushing stays farther from the window's edges.
  const narrow = { ...params, guideBushingDiameter: 25.4, routerCutterDiameter: 12.7 };
  expect(getParameterLimits(model, narrow, "tenonLength").max).toBeCloseTo(45.65, 6);
  expect(warnings({ ...params, tenonThickness: 6, workpieceThickness: 76 })).toEqual(["Bit reach", "Vise below the bit"]);
});

test("shows both passes, keeps the link and exports the parts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/?model=router-tenon-jig&unit=mm");
  await expect(page.getByRole("heading", { name: "Handheld Router Tenon Jig" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("Bit out 29.9 mm for the faces");
  await page.getByRole("button", { name: /^Edges/ }).click();
  await expect(page.getByTestId("viewer-status")).toContainText("Bit out 28.0 mm for the edges");
  await page.reload();
  await expect(page.getByTestId("viewer-status")).toContainText("for the edges");

  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export deck, jaw, stop & gauge STLs" }).click();
  await expect.poll(() => downloads.length).toBe(model.parts.length);
  expect(downloads.map((download) => download.suggestedFilename())).toEqual(
    model.parts.map(({ key }) => `router-tenon-jig-10x40x30-stock-64x38-bit-12-bushing-16-${key}.stl`));
  expect(errors).toEqual([]);
});

test("fits a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/?model=router-tenon-jig&unit=in");
  await expect(page.getByRole("heading", { name: "Handheld Router Tenon Jig" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
