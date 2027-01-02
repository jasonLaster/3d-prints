import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  buildAuditItems,
  createMiterBoxGaugeGeometry,
  createMiterBoxGeometry,
  getDefaultParams,
  getMiterBoxSpec,
  getParameterLimits,
  type MiterBoxModelDefinition,
} from "../../src/models";
import { getCsg, initCsg } from "../../src/models/csg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/miter-box/model.json"), "utf8"),
) as MiterBoxModelDefinition;
const defaults = getDefaultParams(model);

test.beforeAll(async () => {
  await initCsg();
});

function toSolid(geometry: THREE.BufferGeometry) {
  const bare = new THREE.BufferGeometry();
  bare.setAttribute("position", geometry.getAttribute("position"));
  const merged = mergeVertices(bare, 1e-4);
  const { Manifold, Mesh } = getCsg();
  const solid = new Manifold(
    new Mesh({
      numProp: 3,
      vertProperties: new Float32Array(merged.getAttribute("position").array),
      triVerts: new Uint32Array(merged.getIndex()!.array),
    }),
  );
  expect(solid.status()).toBe("NoError");
  return solid;
}

/** A blade that fills a slot must pass through the box without touching it. */
function bladeOverlap(params: typeof defaults) {
  const spec = getMiterBoxSpec(params, model);
  const solid = toSolid(createMiterBoxGeometry(params, model));
  const { Manifold } = getCsg();
  return spec.slots.map(({ angle, x }) =>
    Manifold.cube([spec.slotWidth - 0.02, 600, 200], true)
      .rotate(0, 0, -angle)
      .translate(x, 0, spec.slotBottom + 100.01)
      .intersect(solid)
      .volume());
}

test("guides a saw at every angle in both layouts", () => {
  for (const params of [
    defaults,
    { ...defaults, slotLayout: 1 },
    { ...defaults, slotLayout: 1, extraCut: 1, extraAngle: -22.5 },
    { ...defaults, workWidth: 20, extraCut: 1, extraAngle: 42.58 },
    { ...defaults, squareCut: 0 },
  ]) {
    for (const overlap of bladeOverlap(params)) expect(overlap).toBeLessThan(0.01);
    const spec = getMiterBoxSpec(params, model);
    expect(spec.slots).toHaveLength(2 + params.squareCut + params.extraCut);
    expect(spec.slots.find(({ key }) => key === "left")!.angle).toBe(-45);
    // Wall left standing between neighboring slots, at both faces of both walls.
    for (const face of [spec.innerWidth / 2, spec.outerWidth / 2]) {
      for (const y of [-face, face]) {
        const edges = spec.slots
          .map((slot) => ({ x: slot.x + slot.tangent * y, half: slot.halfWidth }))
          .sort((a, b) => a.x - b.x);
        edges.slice(1).forEach((next, i) =>
          expect(next.x - next.half - edges[i].x - edges[i].half).toBeGreaterThan(model.geometry.minimumWeb - 1e-6));
        expect(spec.length / 2 - Math.abs(edges[0].x) - edges[0].half).toBeGreaterThan(model.geometry.endMargin - 1e-6);
      }
    }
  }
  const crossed = getMiterBoxSpec({ ...defaults, slotLayout: 1, boxLength: 80 }, model);
  expect(crossed.crossed).toBe(true);
  expect(crossed.length).toBeLessThan(getMiterBoxSpec({ ...defaults, boxLength: 80 }, model).length);
});

test("falls back to side-by-side slots when crossing leaves too little wall", () => {
  const params = { ...defaults, slotLayout: 1, workWidth: 20 };
  expect(getMiterBoxSpec(params, model).crossed).toBe(false);
  const layout = buildAuditItems(params, "mm", model).find(({ label }) => label === "Slot layout")!;
  expect(layout.status).toBe("warn");
  expect(buildAuditItems(defaults, "mm", model).filter(({ status }) => status === "warn")).toEqual([]);
});

test("stays one closed solid on the plate at every parameter limit", () => {
  for (const { key } of model.parameters) {
    for (const end of ["min", "max"] as const) {
      const params = { ...defaults, ...(key === "extraAngle" ? { extraCut: 1 } : {}) };
      params[key] = getParameterLimits(model, params, key)[end];
      const label = `${key} ${end}`;
      const spec = getMiterBoxSpec(params, model);
      const solid = toSolid(createMiterBoxGeometry(params, model));
      expect(solid.decompose(), label).toHaveLength(1);
      expect(solid.genus(), label).toBe(spec.screwXs.length);
      expect(solid.boundingBox().min[2], label).toBeCloseTo(0, 4);
      expect(toSolid(createMiterBoxGaugeGeometry(params, model)).decompose(), label).toHaveLength(1);
    }
  }
});

test("renders, grows for an extra slot, keeps its link, and exports two STLs", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/?model=miter-box&unit=mm");
  await expect(page.getByRole("heading", { name: "Parametric Miter Box" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  const status = page.getByTestId("viewer-status");
  await expect(status).toContainText("45° left, square, 45° right");

  await expect(page.getByLabel("Extra angle in degrees")).toHaveCount(0);
  await page.getByText("Extra angle slot", { exact: true }).click();
  await expect(status).toContainText("45° left, square, 22.5° right, 45° right");
  await page.getByLabel("Extra angle in degrees").fill("30");
  await expect.poll(() => new URL(page.url()).searchParams.get("extraAngle")).toBe("30");
  await page.reload();
  await expect(status).toContainText("45° left, square, 30° right, 45° right");

  await page.getByRole("group", { name: "Slot layout" }).getByRole("button", { name: /Crossed/ }).click();
  await expect(page.locator(".audit-row").filter({ hasText: "Slot layout" })).toContainText("Crossed");

  const downloads: Array<import("@playwright/test").Download> = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export box & blade gauge STLs" }).click();
  await expect.poll(() => downloads.length).toBe(2);
  for (const [index, key] of ["box", "blade-gauge"].entries()) {
    expect(downloads[index].suggestedFilename()).toBe(`miter-box-50.8x38.1-miter-45-slot-1.3-${key}.stl`);
    const bytes = fs.readFileSync((await downloads[index].path())!);
    toSolid(new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  }
  expect(errors).toEqual([]);
});
