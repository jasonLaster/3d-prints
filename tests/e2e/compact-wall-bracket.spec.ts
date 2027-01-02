import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { countOpenEdges } from "../../src/cleanTriangles.mjs";
import {
  buildAuditItems,
  createCompactWallBracketPartGeometries,
  getCompactWallBracketSpec,
  getDefaultParams,
  getParameterLimits,
  initCsg,
  type CompactWallBracketModelDefinition,
} from "../../src/models";
import { openSavedParams } from "../../src/models/parameters";
import { getPrintDefinition } from "../../src/models/registry";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/compact-wall-bracket/model.json"), "utf8"),
) as CompactWallBracketModelDefinition;

test.beforeAll(async () => {
  await initCsg();
});

test("every size passes its audit and nests as a pair on the bed", () => {
  for (const { label, values } of model.presets) {
    const params = { ...getDefaultParams(model), ...values };
    expect(buildAuditItems(params, "in", model).filter(({ status }) => status !== "pass"), label).toEqual([]);
    expect(getCompactWallBracketSpec(params, model).pairFits, label).toBe(true);
    const [left, right] = createCompactWallBracketPartGeometries(params, model).map(({ geometry }) => geometry.boundingBox!);
    // The boxes overlap because the slopes face each other, but the corners are opposite.
    expect(left.min.z).toBeCloseTo(0, 4);
    expect(left.max.x - left.min.x).toBeCloseTo(values.shelfLeg, 3);
    expect(right.max.x).toBeCloseTo(-left.min.x, 3);
  }
});

test("opens the medium size by default", () => {
  const medium = model.presets.find(({ label }) => label === "Medium")!;
  expect(getDefaultParams(model)).toMatchObject(medium.values);
});

test("couples the limits so a screw head always has a seat beside the truss", () => {
  const params = getDefaultParams(model);
  const { minimumSeatMargin } = model.geometry;
  expect(getParameterLimits(model, params, "trussThickness").max).toBeCloseTo(params.width - params.screwHead - 2 * minimumSeatMargin, 6);
  expect(getParameterLimits(model, params, "width").min).toBeCloseTo(params.trussThickness + params.screwHead + 2 * minimumSeatMargin, 6);
  expect(getParameterLimits(model, params, "screwHead").min).toBeCloseTo(params.screwHole + 3, 6);
});

test("warns about a shelf that is too deep and a wall leg that is too short", () => {
  const params = { ...getDefaultParams(model), shelfDepth: 400, wallLeg: 110 };
  const warnings = buildAuditItems(params, "in", model).filter(({ status }) => status === "warn").map(({ label }) => label);
  expect(warnings).toEqual(["Shelf support", "Wall leg"]);
});

test("never claims a load rating", () => {
  const load = buildAuditItems(getDefaultParams(model), "in", model).find(({ label }) => label === "Load")!;
  expect(load.value).toContain("not load tested");
  expect(model.description).toContain("no load rating");
});

test("opens versions saved with the earlier bracket", () => {
  const saved = { span: 115, rise: 60.2, depth: 25.6, baseThickness: 10, diagonalThickness: 6.4, centerWebThickness: 6.4, edgeChamfer: 1.2, plateSize: 250, plateEdgeMargin: 5, pairGap: 8 };
  expect(openSavedParams(getPrintDefinition(model), model, saved)).toEqual({ ...getDefaultParams(model), edgeChamfer: 1.2, pairGap: 8 });
});

test("renders, changes size and exports both hands", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  // A link from before the redesign.
  await page.goto("/?model=compact-wall-bracket&unit=mm&span=110&rise=60.2&depth=25.6");
  await expect(page.getByRole("heading", { name: "Shelf Bracket" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByLabel("Shelf leg in millimeters")).toHaveValue("177.8");
  await expect(page.getByText("No load rating · not load tested")).toBeVisible();

  await page.getByRole("group", { name: "Bracket sizes" }).getByRole("button", { name: /^Small/ }).click();
  await expect(page).toHaveURL(/shelfLeg=127/);
  expect(new URL(page.url()).searchParams.has("span")).toBe(false);

  const downloads: Array<import("@playwright/test").Download> = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export left & right STLs" }).click();
  await expect.poll(() => downloads.length).toBe(2);
  await page.getByRole("button", { name: "Export pair on one plate STL" }).click();
  await expect.poll(() => downloads.length).toBe(3);
  expect(downloads.map((download) => download.suggestedFilename())).toEqual(
    ["left", "right", "two-up"].map((key) => `compact-wall-bracket-127x127x30-${key}.stl`),
  );
  for (const download of downloads) {
    const bytes = fs.readFileSync(await download.path());
    const geometry = new STLLoader().parse(new Uint8Array(bytes).buffer);
    expect(countOpenEdges(geometry.getAttribute("position").array)).toBe(0);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.min.z).toBeCloseTo(0, 4);
    expect(geometry.boundingBox!.max.z).toBeCloseTo(30, 3);
  }
  expect(errors).toEqual([]);
});

test("stays usable on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?model=compact-wall-bracket&unit=in");
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByLabel("Wall leg in inches")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
