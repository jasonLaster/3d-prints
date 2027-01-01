import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  createTaperShimJigGeometry,
  getDefaultParams,
  getParameterLimits,
  getTaperShimJigSpec,
  type TaperShimJigModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/taper-shim-jig/model.json"), "utf8"),
) as TaperShimJigModelDefinition;

function analyze(geometry: THREE.BufferGeometry) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = source.getAttribute("position");
  const edges = new Map<string, number>();
  const key = (index: number) =>
    [position.getX(index), position.getY(index), position.getZ(index)]
      .map((value) => value.toFixed(4))
      .join(",");
  for (let index = 0; index < position.count; index += 3) {
    for (const [a, b] of [
      [index, index + 1],
      [index + 1, index + 2],
      [index + 2, index],
    ]) {
      const edge = [key(a), key(b)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  return {
    bounds: geometry.boundingBox!,
    nonManifoldEdges: [...edges.values()].filter((count) => count !== 2).length,
    position,
  };
}

test("derives the glue-face slope from taper depth over reference length", () => {
  const params = getDefaultParams(model);
  const spec = getTaperShimJigSpec(params, model);
  expect(spec.slope).toBeCloseTo(0.125 / 12, 9);
  expect(spec.angleDegrees).toBeCloseTo(0.5968, 3);
  expect(spec.heelThickness).toBeCloseTo(4 + 272 * (0.125 / 12), 6);
  expect(spec.footTop).toBeCloseTo(spec.heelThickness + 12.7, 6);
  expect(spec.fitsStraight).toBe(false);
  expect(spec.fitsDiagonal).toBe(true);

  const geometry = createTaperShimJigGeometry(params, model);
  const { bounds, nonManifoldEdges, position } = analyze(geometry);
  expect(nonManifoldEdges).toBe(0);
  expect(bounds.min.z).toBeCloseTo(0, 6);
  expect(bounds.max.x - bounds.min.x).toBeCloseTo(280, 4);
  expect(bounds.max.y - bounds.min.y).toBeCloseTo(63.5, 4);
  expect(bounds.max.z).toBeCloseTo(spec.footTop, 4);
  const toeTop = Array.from({ length: position.count }, (_, i) => i).some(
    (i) =>
      Math.abs(position.getX(i) + 140) < 1e-4 &&
      Math.abs(position.getZ(i) - spec.toeThickness) < 1e-4,
  );
  expect(toeTop).toBe(true);
  geometry.dispose();

  // Doubling the jig length must not change the angle.
  const shorter = getTaperShimJigSpec({ ...params, jigLength: 200 }, model);
  expect(shorter.slope).toBeCloseTo(spec.slope, 12);
  expect(shorter.fitsStraight).toBe(true);

  // Length and width are capped together by the diagonal bed fit.
  const lengthMax = getParameterLimits(model, { ...params, jigWidth: 100 }, "jigLength").max;
  expect(lengthMax).toBeCloseTo(248 * Math.SQRT2 - 100, 6);
});

test("renders, audits, edits, and exports the taper shim jig", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });

  await page.goto("/?model=taper-shim-jig&unit=in");
  await expect(page.getByRole("heading", { name: "Table Saw Taper Shim Jig" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("Taper 0.597°");
  await expect(page.getByText("0.597° · 1/8 in over 12 in")).toBeVisible();
  await expect(page.getByText("P2S bed fit")).toBeVisible();
  await expect(page.getByText(/45° diagonal/)).toBeVisible();

  await page.getByLabel("Taper depth (over reference length) in inches").fill("0.25");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("taperDepth"))
    .toBe("0.25");
  await expect(page.getByTestId("viewer-status")).toContainText("Taper 1.193°");
  await page.getByRole("button", { name: "Reset parameters" }).click();
  await expect(page.getByTestId("viewer-status")).toContainText("Taper 0.597°");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Workspace actions" }).click().then(() =>
      page.getByRole("button", { name: "Export", exact: true }).click(),
    ),
  ]);
  expect(download.suggestedFilename()).toBe("taper-shim-jig-3.175-per-304.8-280x63.5.stl");
  const input = fs.readFileSync((await download.path())!);
  const exported = new STLLoader().parse(
    input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength),
  );
  const { bounds, nonManifoldEdges } = analyze(exported);
  expect(nonManifoldEdges).toBe(0);
  // Pre-rotated onto the diagonal: the footprint is a square-ish (L+W)/√2 box.
  expect(bounds.max.x - bounds.min.x).toBeCloseTo((280 + 63.5) / Math.SQRT2, 0);
  expect(bounds.max.x - bounds.min.x).toBeLessThan(248);
  expect(bounds.max.y - bounds.min.y).toBeLessThan(248);
  exported.dispose();
  expect(pageErrors).toEqual([]);
});
