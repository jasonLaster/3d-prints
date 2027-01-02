import { expect, test, type Download } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAuditItems,
  getDefaultParams,
  getParameterLimits,
  getFlutedCableBoxSpec,
  type FlutedCableBoxModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/fluted-cable-box/model.json"), "utf8"),
) as FlutedCableBoxModelDefinition;
const params = getDefaultParams(model);
const limit = (key: string, change = {}) => getParameterLimits(model, { ...params, ...change }, key);

test("keeps the requested size", () => {
  const spec = getFlutedCableBoxSpec(params, model);
  const inches = [spec.length, spec.width, spec.height, ...spec.slots.map(({ width }) => width)].map((value) => value / 25.4);
  [8.25, 2, 3, 0.375, 0.1875].forEach((size, index) => expect(inches[index]).toBeCloseTo(size, 9));
  expect(buildAuditItems(params, "mm", model).filter(({ status }) => status !== "pass")).toEqual([]);
});

test("closes the flutes evenly at any size", () => {
  for (const length of [80, 133.3, 187.7, 209.55, 250]) {
    for (const fluteSpacing of [4, 5.6, 7.3, 14]) {
      const spec = getFlutedCableBoxSpec({ ...params, length, fluteSpacing }, model);
      expect(spec.flutes % 2).toBe(0);
      expect(spec.flutes * spec.flutePitch).toBeCloseTo(spec.perimeter, 9);
      expect(Math.abs(spec.flutes - spec.perimeter / fluteSpacing)).toBeLessThanOrEqual(1);
    }
  }
});

test("couples the slots, flutes and sizes", () => {
  expect(limit("wideSlotWidth").max).toBeCloseTo(25.4, 6);
  expect(limit("wideSlotBottom").max).toBeCloseTo(76.2 - 9.525 - 4.5 - 2.4, 6);
  expect(limit("width", { wideSlotWidth: 40 }).min).toBe(80);
  expect(limit("height").min).toBe(35);
  expect(limit("fluteDepth", { fluteSpacing: 4 }).max).toBeCloseTo(1.2, 6);
  expect(limit("fluteSpacing", { fluteDepth: 2 }).min).toBeCloseTo(6.6667, 3);
  expect(limit("width", { length: 80 }).max).toBe(70);
});

test("credits its inspiration", () => {
  expect(model.description).toContain("inspired by “[riffle cable box]” by [B3D]");
});

test("changes size, keeps the link and exports the parts and the fit test", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/?model=fluted-cable-box&unit=mm&length=180");
  await expect(page.getByRole("heading", { name: "Fluted Cable Box" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("180");
  await expect(page.getByText("This box began as a resize of that design", { exact: false })).toBeAttached();

  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export box & lid STLs" }).click();
  await expect.poll(() => downloads.length).toBe(2);
  await page.getByRole("button", { name: "Export lid fit test" }).click();
  await expect.poll(() => downloads.length).toBe(3);
  expect(downloads.map((download) => download.suggestedFilename())).toEqual(
    ["box", "lid", "lid-fit-test"].map((key) => `fluted-cable-box-180x50.8x76.2-${key}.stl`));
  expect(errors).toEqual([]);
});

test("fits a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/?model=fluted-cable-box&unit=in");
  await expect(page.getByRole("heading", { name: "Fluted Cable Box" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
