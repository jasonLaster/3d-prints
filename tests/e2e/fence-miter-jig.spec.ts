import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAuditItems,
  createFenceMiterJigPartGeometries,
  getDefaultParams,
  getFenceMiterJigSpec,
  getParameterLimits,
  initCsg,
  type FenceMiterJigModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/fence-miter-jig/model.json"), "utf8"),
) as FenceMiterJigModelDefinition;

test.beforeAll(async () => {
  await initCsg();
});

test("keeps the stop above the blade", () => {
  const params = getDefaultParams(model);
  const spec = getFenceMiterJigSpec(params, model);
  expect(model.geometry.stopStart).toBeGreaterThan(model.geometry.bladeReach);
  expect(buildAuditItems(params, "in", model).filter(({ status }) => status !== "pass")).toEqual([]);
});

test("warns when the blade cannot get through the board", () => {
  const params = { ...getDefaultParams(model), bladeTilt: 15, stockThickness: 38.1 };
  const warnings = buildAuditItems(params, "in", model).filter(({ status }) => status === "warn").map(({ label }) => label);
  expect(warnings).toEqual(["Blade gets through"]);
});

test("warns when the stop covers less than half of the board", () => {
  const params = { ...getDefaultParams(model), bladeTilt: 45, stockThickness: 38.1, stopProtrusion: 16 };
  const warnings = buildAuditItems(params, "in", model).filter(({ status }) => status === "warn").map(({ label }) => label);
  expect(warnings).toEqual(["Board stop"]);
});

test("couples the limits so the jig stays on the bed with room to clamp", () => {
  const params = getDefaultParams(model);
  const tall = getFenceMiterJigSpec({ ...params, fenceHeight: 100 }, model);
  expect(getParameterLimits(model, { ...params, fenceHeight: 100 }, "faceHeight").min).toBeCloseTo(tall.roofTop + 70, 6);
  const widest = getParameterLimits(model, { ...params, stopProtrusion: 50, faceThickness: 20 }, "fenceWidth").max;
  const spec = getFenceMiterJigSpec({ ...params, stopProtrusion: 50, faceThickness: 20, fenceWidth: widest }, model);
  expect(spec.width).toBeLessThanOrEqual(248 + 1e-6);
});

test("mirrors the jig for a fence left of the blade", () => {
  const params = getDefaultParams(model);
  const [right, left] = [0, 1].map((bladeSide) => {
    const geometry = createFenceMiterJigPartGeometries({ ...params, bladeSide }, model).find(({ key }) => key === "jig")!.geometry;
    // Centroid of the vertices in the bottom layer, where the stop makes the outline lopsided.
    const position = geometry.getAttribute("position");
    const xs = Array.from({ length: position.count }, (_, i) => i).filter((i) => position.getZ(i) > 0.6 && position.getZ(i) < 21).map((i) => position.getX(i));
    geometry.computeBoundingBox();
    return { mean: xs.reduce((sum, x) => sum + x, 0) / xs.length, box: geometry.boundingBox! };
  });
  expect(right.box.max.x - right.box.min.x).toBeCloseTo(left.box.max.x - left.box.min.x, 3);
  expect(Math.abs(right.mean)).toBeGreaterThan(1);
  expect(Math.sign(right.mean)).toBe(-Math.sign(left.mean));
});

test("renders, edits and exports the fence miter jig", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/?model=fence-miter-jig&unit=in");
  await expect(page.getByRole("heading", { name: "Fence-Riding Miter Jig" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("30° tilt = 30° point");
  await expect(page.getByText(/plastic stop starts at/)).toBeVisible();

  await page.getByRole("button", { name: "Left of blade" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("bladeSide")).toBe("1");
  await page.getByRole("button", { name: "Reset parameters" }).click();

  const downloads: Array<import("@playwright/test").Download> = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export jig & fit gauge STLs" }).click();
  await expect.poll(() => downloads.length).toBe(2);
  for (const [index, { key }] of model.parts!.entries()) {
    expect(downloads[index].suggestedFilename()).toBe(`fence-miter-jig-right-fence-101.6x66.67-fit-0.6-L150-H190-${key}.stl`);
  }
  expect(errors).toEqual([]);
});
