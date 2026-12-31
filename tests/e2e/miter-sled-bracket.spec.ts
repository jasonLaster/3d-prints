import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  buildAuditItems,
  createMiterSledBracketBracketGeometry,
  createMiterSledBracketPartGeometries,
  createMiterSledBracketRailGeometry,
  getDefaultParams,
  getMiterSledBracketSpec,
  getParameterLimits,
  type ModelDefinition,
} from "../../src/models";
import { getCsg, initCsg } from "../../src/models/csg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/miter-sled-bracket/model.json"), "utf8"),
) as Extract<ModelDefinition, { viewer: "miter-sled-bracket-v1" }>;

test.beforeAll(async () => {
  await initCsg();
});

/** Rebuild a solid from triangles. Throws if the mesh is not manifold. */
function toSolid(geometry: THREE.BufferGeometry) {
  const positions = new THREE.BufferGeometry();
  positions.setAttribute("position", geometry.getAttribute("position"));
  const merged = mergeVertices(positions, 1e-4);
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

test("holds the fence at 45° and seats the rail without interference", () => {
  const params = { ...getDefaultParams(model), bladeSide: 1 };
  const spec = getMiterSledBracketSpec(params, model);
  const bracket = createMiterSledBracketBracketGeometry(params, model);
  const position = bracket.getAttribute("position");
  let fenceVertices = 0;
  for (let i = 0; i < position.count; i += 1) {
    const sum = position.getX(i) + position.getY(i);
    expect(sum).toBeLessThanOrEqual(120.001);
    expect(position.getY(i)).toBeGreaterThanOrEqual(-0.001);
    if (Math.abs(sum - 120) < 0.001) fenceVertices += 1;
  }
  expect(fenceVertices).toBeGreaterThan(100);
  expect(spec.hypotenuse).toBeCloseTo(169.706, 2);
  expect(spec.grooveRoot).toBeCloseTo(11, 6);

  const solid = toSolid(bracket);
  const rail = toSolid(createMiterSledBracketRailGeometry(params, model));
  expect(solid.decompose()).toHaveLength(1);
  expect(rail.decompose()).toHaveLength(1);
  // 4 fence holes + 3 base holes + a blind screw hole through each nut slot.
  expect(solid.genus()).toBe(9);
  expect(rail.genus()).toBe(2);
  expect(solid.intersect(rail).volume()).toBeLessThan(0.01);
  // The dovetail really captures the rail: pulling it straight out collides.
  expect(solid.intersect(rail.translate(0, -1, 0)).volume()).toBeGreaterThan(50);
  // It slides out of the open end without collision.
  for (const x of [-10, -50, -100]) {
    expect(solid.intersect(rail.translate(x, 0, 0)).volume()).toBeLessThan(0.01);
  }
});

test("defaults to a mirrored left-of-blade bracket and rail that fit together", () => {
  const left = getDefaultParams(model);
  const right = { ...left, bladeSide: 1 };
  expect(left.bladeSide).toBe(0);
  const mirror = (geometry: THREE.BufferGeometry) => toSolid(geometry).mirror([1, 0, 0]).translate(120, 0, 0);
  for (const create of [createMiterSledBracketBracketGeometry, createMiterSledBracketRailGeometry]) {
    const actual = toSolid(create(left, model));
    const expected = mirror(create(right, model));
    expect(actual.volume()).toBeGreaterThan(0);
    expect(actual.subtract(expected).volume()).toBeLessThan(0.05);
    expect(expected.subtract(actual).volume()).toBeLessThan(0.05);
  }
  const bracket = toSolid(createMiterSledBracketBracketGeometry(left, model));
  const rail = toSolid(createMiterSledBracketRailGeometry(left, model));
  expect(bracket.intersect(rail).volume()).toBeLessThan(0.01);
  expect(bracket.intersect(rail.translate(0, -1, 0)).volume()).toBeGreaterThan(50);
  expect(bracket.intersect(rail.translate(50, 0, 0)).volume()).toBeLessThan(0.01);
  // The hands are not interchangeable.
  expect(bracket.intersect(toSolid(createMiterSledBracketRailGeometry(right, model))).volume()).toBeGreaterThan(1);
});

test("stays manifold and interference-free at parameter extremes", () => {
  const defaults = getDefaultParams(model);
  for (const parameter of model.parameters) {
    for (const end of ["min", "max"] as const) {
      const params = { ...defaults };
      params[parameter.key] = getParameterLimits(model, params, parameter.key)[end];
      const label = `${parameter.key} ${end}`;
      const spec = getMiterSledBracketSpec(params, model);
      const parts = createMiterSledBracketPartGeometries(params, model);
      for (const part of parts) {
        const solid = toSolid(part.geometry);
        expect(solid.decompose().length, `${label} ${part.key}`).toBe(part.key === "fit-coupons" ? 4 : 1);
        expect(part.geometry.boundingBox!.min.z, `${label} ${part.key}`).toBeCloseTo(0, 3);
      }
      const bracket = toSolid(createMiterSledBracketBracketGeometry(params, model));
      const rail = toSolid(createMiterSledBracketRailGeometry(params, model));
      expect(bracket.intersect(rail).volume(), label).toBeLessThan(0.01);
      expect(spec.retainerFlangeClearance, label).toBeGreaterThan(0);
    }
  }
});

test("only the unmodeled blade path warns at the defaults", () => {
  const warnings = buildAuditItems(getDefaultParams(model), "mm", model).filter((item) => item.status === "warn");
  expect(warnings.map((item) => item.label)).toEqual(["Blade path"]);
});

test("renders, keeps URL state, and exports three STLs", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/?model=miter-sled-bracket&unit=mm");
  await expect(page.getByRole("heading", { name: "45° Miter Sled Bracket" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByLabel("Miter sled bracket material legend")).toContainText("Printed locating rail");
  await expect(page.locator(".audit-row").filter({ hasText: "Fence angle" })).toContainText("45.000°");

  const fit = page.getByLabel("Dovetail fit clearance per flank in millimeters");
  await expect(fit).toHaveValue("0.3");
  await fit.press("ArrowUp");
  await expect(fit).toHaveValue("0.35");
  await fit.press("ArrowDown");
  await expect(fit).toHaveValue("0.3");

  await page.getByRole("button", { name: "Review STL", exact: true }).click();
  await expect(page.locator(".print-review")).toContainText("Strict mesh check passed");
  await expect(page.getByLabel("Print part").locator("option")).toHaveCount(3);
  await page.getByRole("button", { name: "Close print review" }).click();

  const side = page.getByRole("group", { name: "Sled side of the blade" });
  await expect(side.getByRole("button", { name: /Left of blade/ })).toHaveAttribute("aria-pressed", "true");
  await side.getByRole("button", { name: /Right of blade/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("bladeSide")).toBe("1");
  await expect(page.getByTestId("viewer-status")).toContainText("right of blade");
  await side.getByRole("button", { name: /Left of blade/ }).click();
  await expect(page.getByTestId("viewer-status")).toContainText("left of blade");

  const leg = page.getByLabel("Triangle leg length in millimeters");
  await leg.fill("130");
  await expect.poll(() => new URL(page.url()).searchParams.get("legLength")).toBe("130");
  await page.reload();
  await expect(leg).toHaveValue("130.0");

  const downloads: Array<import("@playwright/test").Download> = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export bracket, rail & coupon STLs" }).click();
  await expect.poll(() => downloads.length).toBe(3);
  for (const [index, suffix] of ["bracket", "locating-rail", "fit-coupons"].entries()) {
    expect(downloads[index].suggestedFilename()).toContain(`-${suffix}.stl`);
    expect(downloads[index].suggestedFilename()).toContain("-left-");
    const input = fs.readFileSync((await downloads[index].path())!);
    const geometry = new STLLoader().parse(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
    toSolid(geometry);
  }
  expect(errors).toEqual([]);
});
