import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  createAngledDrillGuideGeometry,
  getAngledDrillGuideSpec,
  getDefaultParams,
  type AngledDrillGuideModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/angled-drill-guide/model.json"), "utf8"),
) as AngledDrillGuideModelDefinition;

function analyze(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const edges = new Map<string, number>();
  const key = (i: number) =>
    [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(4)).join(",");
  let volume = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
    for (const [s, e] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
      const edge = [key(s), key(e)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  geometry.computeBoundingBox();
  return {
    bounds: geometry.boundingBox!,
    volume,
    nonManifoldEdges: [...edges.values()].filter((n) => n !== 2).length,
  };
}

test("builds one closed 45° bore with a square entry face, flat top and clamp lands", () => {
  const params = getDefaultParams(model);
  const spec = getAngledDrillGuideSpec(params, model);
  expect(spec.boreDiameter).toBeCloseTo(9.9, 6);
  expect(spec.entryRadius).toBeCloseTo(4.95 + 12.7, 6);
  expect(spec.axisRun).toBeCloseTo(34, 6);
  expect(spec.guidedLength).toBeCloseTo((34 - 1 - 17.65 * Math.SQRT1_2) * Math.SQRT2, 6);
  expect(spec.width).toBeCloseTo(2 * (17.65 + 6) + 2 * 44.45, 6);
  expect(spec.entryFloor).toBeGreaterThan(model.geometry.minimumWallThickness);

  const geometry = createAngledDrillGuideGeometry(params, model);
  const { bounds, volume, nonManifoldEdges } = analyze(geometry);
  expect(nonManifoldEdges).toBe(0);
  expect(volume).toBeGreaterThan(0);
  expect(bounds.min.z).toBeCloseTo(0, 6);
  expect(bounds.max.z).toBeCloseTo(34, 6);
  expect(bounds.max.x - bounds.min.x).toBeCloseTo(spec.length, 4);
  expect(bounds.max.y - bounds.min.y).toBeCloseTo(spec.width, 4);

  // Upward faces are either the flat top or the spot-face square to the bore.
  const position = geometry.getAttribute("position");
  const axisUp = new THREE.Vector3(-Math.SQRT1_2, 0, Math.SQRT1_2);
  let facetArea = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const area = n.length() / 2;
    n.normalize();
    if (n.dot(axisUp) > 0.9999) facetArea += area;
  }
  const r = spec.boreDiameter / 2;
  expect(facetArea).toBeGreaterThan(Math.PI * (spec.entryRadius ** 2 - r ** 2) * 0.99);
  expect(facetArea).toBeLessThan(Math.PI * (spec.entryRadius ** 2 - r ** 2));
  geometry.dispose();

  const steeper = getAngledDrillGuideSpec({ ...params, drillAngle: 60 }, model);
  expect(steeper.axisRun).toBeCloseTo(34 / Math.tan(Math.PI / 3), 6);
  const shallow = createAngledDrillGuideGeometry({ ...params, drillAngle: 30, guideHeight: 45 }, model);
  expect(analyze(shallow).nonManifoldEdges).toBe(0);
  shallow.dispose();
});

test("renders, audits, edits, and exports the 45° drill guide", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (m) => {
    if (m.type() === "error") pageErrors.push(m.text());
  });
  await page.goto("/?model=angled-drill-guide");
  await expect(page.getByRole("heading", { name: "45° Drill Guide" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("45° bore");
  await expect(page.getByText("9.75 mm bit", { exact: true })).toBeVisible();
  await expect(page.getByText("Clamp lands", { exact: true })).toBeVisible();
  await expect(page.getByText("Entry face", { exact: true })).toBeVisible();

  await page.getByLabel("Drill angle from surface in degrees").fill("60");
  await expect.poll(() => new URL(page.url()).searchParams.get("drillAngle")).toBe("60");
  await expect(page.getByTestId("viewer-status")).toContainText("60° bore");
  await page.getByRole("button", { name: "Reset parameters" }).click();
  await expect(page.getByTestId("viewer-status")).toContainText("45° bore");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Workspace actions" }).click().then(() =>
      page.getByRole("button", { name: "Export", exact: true }).click(),
    ),
  ]);
  const input = fs.readFileSync((await download.path())!);
  const exported = new STLLoader().parse(
    input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength),
  );
  const { bounds, nonManifoldEdges } = analyze(exported);
  expect(nonManifoldEdges).toBe(0);
  expect(bounds.max.z - bounds.min.z).toBeCloseTo(34, 1);
  exported.dispose();
  expect(pageErrors).toEqual([]);
});
