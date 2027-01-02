import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  createPushStickSetPartGeometries,
  CUTOUT,
  cutoutCenters,
  getDefaultParams,
  getParameterLimits,
  getPushStickSetSpec,
  getThicknessLabel,
  initCsg,
  type PushStickSetModelDefinition,
} from "../../src/models";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/push-stick-set/model.json"), "utf8"),
) as PushStickSetModelDefinition;

test.beforeAll(async () => {
  await initCsg();
});

function nonManifoldEdges(geometry: THREE.BufferGeometry) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = source.getAttribute("position");
  const edges = new Map<string, number>();
  const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(4)).join(",");
  for (let i = 0; i < position.count; i += 3) {
    for (const [a, b] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
      const edge = [key(a), key(b)].sort().join("|");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  return [...edges.values()].filter((count) => count !== 2).length;
}

test("labels thicknesses as inch fractions or whole millimeters", () => {
  expect(getThicknessLabel(3.175)).toBe("1/8");
  expect(getThicknessLabel(6.35)).toBe("1/4");
  expect(getThicknessLabel(12.7)).toBe("1/2");
  expect(getThicknessLabel(25.4)).toBe("1");
  expect(getThicknessLabel(4.7625)).toBe("3/16");
  expect(getThicknessLabel(5)).toBe("5");
});

test("keeps every stick and foot its nominal thickness, closed and on the bed", () => {
  const params = getDefaultParams(model);
  const spec = getPushStickSetSpec(params, model);
  expect(spec.sticks.map(({ label }) => label)).toEqual(["1/8", "1/4", "1/2", "1"]);
  expect(spec.tabStations).toEqual([30, 120, 210]);
  expect(spec.handle.grip).toBeGreaterThanOrEqual(model.geometry.minimumGrip);
  // The post rises from the heel and leans toward the toe; its pommel overhangs the front.
  expect(spec.handle.rearTop[0]).toBeLessThan(spec.length);
  expect(spec.handle.frontTop[0]).toBeLessThan(spec.handle.frontBase[0]);
  // The toe tapers down but keeps a wall above the first socket.
  expect(spec.toeHeight).toBeCloseTo(spec.socketTop + model.geometry.minimumWall, 6);
  expect(spec.stickFitsBed && spec.caddyFitsBed).toBe(true);

  const parts = createPushStickSetPartGeometries(params, model);
  expect(parts.map(({ key }) => key)).toEqual(model.parts!.map(({ key }) => key));
  for (const { key, geometry } of parts) {
    expect(nonManifoldEdges(geometry), key).toBe(0);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.min.z, key).toBeCloseTo(0, 6);
    const match = /^(stick|foot)-(thin|medium|thick|extra)$/.exec(key);
    if (match) {
      const thickness = spec.sticks.find((stick) => stick.key === match[2])!.thickness;
      expect(geometry.boundingBox!.max.z, key).toBeCloseTo(thickness, 4);
    }
    geometry.dispose();
  }
});

test("couples the body, foot, handle and rack limits", () => {
  const params = getDefaultParams(model);
  const { tabDepth } = model.geometry;
  const { handleWidth, crotchRadius } = model.geometry;
  expect(getParameterLimits(model, params, "bodyHeight").min).toBeCloseTo(8 + tabDepth + 0.05 + 9, 6);
  expect(getParameterLimits(model, { ...params, bodyHeight: 26 }, "footHeight").max).toBeCloseTo(26 - tabDepth - 0.05 - 9, 6);
  expect(getParameterLimits(model, params, "handleHeight").min).toBe(30 + handleWidth + crotchRadius + 30);
  // Slots stay 2 mm under the tapered body where it enters the rack.
  const { rackClearHeight } = getPushStickSetSpec(params, model);
  expect(getParameterLimits(model, params, "caddyDepth").max).toBe(Math.floor(rackClearHeight - 2));
  expect(rackClearHeight).toBeLessThan(30);
});
test("lays out cutouts that stay whole and keep their webs", () => {
  const params = getDefaultParams(model);
  const { cutoutWeb } = model.geometry;
  expect(params.cutouts).toBe(CUTOUT.hexagons);
  expect(cutoutCenters(getPushStickSetSpec({ ...params, cutouts: CUTOUT.none }, model), model.geometry).centers).toHaveLength(0);
  expect(cutoutCenters(getPushStickSetSpec({ ...params, cutouts: CUTOUT.windows }, model), model.geometry).shapes.length).toBeGreaterThanOrEqual(1);
  for (const cutouts of [CUTOUT.hexagons, CUTOUT.circles]) {
    const spec = getPushStickSetSpec({ ...params, cutouts, cutoutSize: 8 }, model);
    const { centers } = cutoutCenters(spec, model.geometry);
    expect(centers.length).toBeGreaterThan(10);
    // Honeycomb spacing: neighbors are one cutout plus one web apart, never closer.
    let nearest = Infinity;
    for (const [i, [ax, ay]] of centers.entries()) {
      for (const [bx, by] of centers.slice(i + 1)) nearest = Math.min(nearest, Math.hypot(ax - bx, ay - by));
    }
    expect(nearest).toBeGreaterThanOrEqual(8 + cutoutWeb - 1e-6);
  }
});

test("rounds edges over within each stick's thickness", () => {
  const params = getDefaultParams(model);
  const spec = getPushStickSetSpec(params, model);
  // The 1/8 in stick keeps a 0.6 mm flat; the rest take the full radius.
  expect(spec.sticks.map(({ round }) => round)).toEqual([3.175 / 2 - 0.3, 2, 2, 2].map((r) => expect.closeTo(r, 6)));
  expect(getPushStickSetSpec({ ...params, edgeRound: 0 }, model).sticks.every(({ round }) => round === 0)).toBe(true);
});

test("renders, audits, edits, and exports the push stick set", async ({ page }) => {
  test.setTimeout(60_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });

  await page.goto("/?model=push-stick-set&unit=in");
  await expect(page.getByRole("heading", { name: "Thin-Rip Push Stick Set" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("Sticks 1/8 in / 1/4 in / 1/2 in / 1 in");
  await expect(page.getByText("Foot dovetails")).toBeVisible();
  await expect(page.getByText("Every part fits the 256 mm bed")).toBeVisible();

  await expect(page.getByText(/hexagons per stick/)).toBeVisible();
  await page.getByRole("button", { name: "Windows" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("cutouts")).toBe("3");
  await expect(page.getByText(/windows per stick/)).toBeVisible();
  await page.getByLabel("Thin stick thickness in inches").fill("3/16");
  await expect.poll(() => new URL(page.url()).searchParams.get("thinThickness")).toBe("0.1875");
  await expect(page.getByTestId("viewer-status")).toContainText("Sticks 3/16 in");
  await page.getByRole("button", { name: "Reset parameters" }).click();
  await expect(page.getByTestId("viewer-status")).toContainText("Sticks 1/8 in");

  const downloads: Array<import("@playwright/test").Download> = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export sticks, feet, rack & coupon STLs" }).click();
  await expect.poll(() => downloads.length).toBe(model.parts!.length);
  for (const [index, { key }] of model.parts!.entries()) {
    expect(downloads[index].suggestedFilename()).toBe(`push-stick-set-3.17-6.35-12.7-25.4-L240-fit-0.05-${key}.stl`);
    const input = fs.readFileSync((await downloads[index].path())!);
    const exported = new STLLoader().parse(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
    expect(nonManifoldEdges(exported), key).toBe(0);
    exported.dispose();
  }
  expect(pageErrors).toEqual([]);
});
