import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  createDrillBitHolderGeometry,
  createMiterSledBracketBracketGeometry,
  createRouterMortiseJigPreviewParts,
  getDefaultParams,
  getMiterSledBracketSpec,
  getParameterLimits,
  type ModelConfig,
  type ModelParams,
} from "../../src/models";
import type { DrillBitHolderModelDefinition, MiterSledBracketModelDefinition, RouterMortiseJigModelDefinition } from "../../src/models/types";
import { getEditLimits, openParams } from "../../src/models/parameters";
import { getPrintDefinition, listRegisteredModels } from "../../src/models/registry";
import { ModelObject } from "../../src/viewer/modelObject";
import { initCsg } from "../../src/models/csg";
import { getDrillBitHolderLayout } from "../../src/models/drillBitHolder";
import { getHandles, handleMotion, snapToUnit } from "../../src/workbench/handles";
import { formatMeasured, formatMeasuredAlternate, measureBetween, type MeasureTarget } from "../../src/workbench/measure";
import { MeshFeatures, type SnapEdge } from "../../src/workbench/meshFeatures";
import { buildParts } from "../../src/workbench/parts";
import { insideSlice, sectionPlane, sliceEdges, sliceGeometry } from "../../src/workbench/section";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
function loadModel<Config extends ModelConfig>(id: string, file = "model.json") {
  return JSON.parse(fs.readFileSync(path.join(root, `public/models/${id}/${file}`), "utf8")) as Config;
}
const bracketModel = loadModel<MiterSledBracketModelDefinition>("miter-sled-bracket");
const holderModel = loadModel<DrillBitHolderModelDefinition>("drill-bit-holder");
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

test.beforeAll(async () => {
  await initCsg();
});

function allEdges(features: MeshFeatures) {
  const { segments } = features.edges;
  return Array.from({ length: segments.length / 2 }, (_, index) => features.edges.resolve(index));
}

/** The flat face containing a point, as the measure tool would report it. */
function faceAt(geometry: THREE.BufferGeometry, from: THREE.Vector3, direction: THREE.Vector3): MeasureTarget {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const [hit] = new THREE.Raycaster(from, direction).intersectObject(mesh);
  const face = new MeshFeatures(geometry).face(hit.faceIndex!);
  expect(face.flat).toBe(true);
  return { type: "face", at: hit.point, normal: face.normal, triangles: [] };
}

test.describe("measuring", () => {
  test("a box measures exactly, whatever is picked", () => {
    const features = new MeshFeatures(new THREE.BoxGeometry(120, 80, 6.35));
    expect(features.edges.corners).toHaveLength(8);
    const lines = allEdges(features);
    expect(lines).toHaveLength(12);
    expect(lines.every((edge) => edge.type === "line")).toBe(true);

    const corner = (x: number, y: number, z: number): MeasureTarget => ({ type: "corner", at: v(x, y, z) });
    const top: MeasureTarget = { type: "face", at: v(10, 10, 3.175), normal: v(0, 0, 1), triangles: [] };
    const bottom: MeasureTarget = { type: "face", at: v(-40, 5, -3.175), normal: v(0, 0, -1), triangles: [] };
    const front: MeasureTarget = { type: "line", at: v(5, -40, 3.175), a: v(-60, -40, 3.175), b: v(60, -40, 3.175) };
    const back: MeasureTarget = { type: "line", at: v(-50, 40, 3.175), a: v(-60, 40, 3.175), b: v(60, 40, 3.175) };
    const side: MeasureTarget = { type: "line", at: v(60, 0, -3.175), a: v(60, -40, -3.175), b: v(60, 40, -3.175) };

    expect(measureBetween(corner(-60, -40, 0), corner(60, 40, 0)).distance).toBeCloseTo(Math.hypot(120, 80), 9);
    // Faces and parallel edges measure squarely, not between the two clicks.
    expect(measureBetween(top, bottom).distance).toBeCloseTo(6.35, 9);
    expect(measureBetween(front, back).distance).toBeCloseTo(80, 9);
    expect(measureBetween(corner(0, 0, 20), top).distance).toBeCloseTo(16.825, 9);
    expect(measureBetween(front, bottom).distance).toBeCloseTo(6.35, 9);
    const skew = measureBetween(front, side);
    expect(skew.distance).toBeCloseTo(6.35, 9);
    expect(skew.angle).toBeCloseTo(90, 6);
  });

  test("hole rims give true diameters and center spacing", () => {
    const params = getDefaultParams(holderModel);
    const layout = getDrillBitHolderLayout(params, holderModel);
    const circles = allEdges(new MeshFeatures(createDrillBitHolderGeometry(params, holderModel)))
      .filter((edge): edge is Extract<SnapEdge, { type: "circle" }> => edge.type === "circle")
      .map((edge) => edge.circle);
    layout.holeDiameters.forEach((diameter, index) => {
      const floor = circles.find(
        ({ center }) =>
          Math.abs(center.x - layout.holeCenters[index]) < 1e-3 && Math.abs(center.z - layout.floorThickness) < 1e-3,
      );
      expect(floor, `hole ${index + 1}`).toBeDefined();
      expect(floor!.radius * 2).toBeCloseTo(diameter, 3);
    });
  });

  test("the bracket's leg, flange, and 45° fence measure to spec", () => {
    const params = { ...getDefaultParams(bracketModel), bladeSide: 1 };
    const spec = getMiterSledBracketSpec(params, bracketModel);
    const geometry = createMiterSledBracketBracketGeometry(params, bracketModel);
    const inward = v(-1, -1, 0).normalize();
    const at = v(spec.leg / 2 + 10, spec.leg / 2 - 10, spec.plateThickness + 30);
    const fence = faceAt(geometry, at.clone().addScaledVector(inward, -20), inward);
    const flangeInside = faceAt(geometry, at.clone().addScaledVector(inward, 20), inward.clone().negate());
    expect(measureBetween(fence, flangeInside).distance).toBeCloseTo(spec.flangeThickness, 3);

    const edge = faceAt(geometry, v(30, -20, 0.95 + spec.reliefStep), v(0, 1, 0));
    expect(measureBetween(fence, edge).angle).toBeCloseTo(45, 3);

    const plate = faceAt(geometry, v(42, 24, 60), v(0, 0, -1));
    const under = faceAt(geometry, v(42, 24, -20), v(0, 0, 1));
    expect(measureBetween(plate, under).distance).toBeCloseTo(spec.plateThickness, 3);
    const flangeTop = faceAt(geometry, v(58, 58, 200), v(0, 0, -1));
    expect(measureBetween(flangeTop, plate).distance).toBeCloseTo(spec.flangeHeight, 3);
  });

  test("a facet of a round wall is not offered as a flat face", () => {
    const cylinder = new MeshFeatures(new THREE.CylinderGeometry(10, 10, 30, 48));
    const flat = Array.from({ length: 48 * 4 }, (_, triangle) => cylinder.face(triangle).flat);
    expect(flat.slice(0, 96).some(Boolean)).toBe(false);
    expect(flat.slice(96).every(Boolean)).toBe(true);
  });

  test("numbers are written precisely in every unit", () => {
    expect(formatMeasured(120, "mm")).toBe("120.00 mm");
    expect(formatMeasured(120, "cm")).toBe("12.000 cm");
    expect(formatMeasured(120, "in")).toBe("4.724 in");
    expect(formatMeasuredAlternate(25.4 * 1.5, "in")).toBe("38.10 mm · 1 1/2 in");
    expect(formatMeasuredAlternate(120, "in")).toContain("≈");
  });
});

test.describe("cut plane", () => {
  test("the outline follows the solid", () => {
    const plane = sectionPlane({ axis: "z", position: 1, flipped: false });
    const segments = sliceGeometry(new THREE.BoxGeometry(30, 20, 10), new THREE.Matrix4(), plane);
    expect(insideSlice(segments, "z", v(14, 9, 1))).toBe(true);
    expect(insideSlice(segments, "z", v(16, 0, 1))).toBe(false);
    expect(sliceEdges(segments).corners).toHaveLength(4);
    const xs = segments.filter((_, index) => index % 3 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(30, 6);
  });

  test("holes are open and measurable in the cut", () => {
    const params = getDefaultParams(holderModel);
    const layout = getDrillBitHolderLayout(params, holderModel);
    const z = layout.height / 2;
    const segments = sliceGeometry(
      createDrillBitHolderGeometry(params, holderModel),
      new THREE.Matrix4(),
      sectionPlane({ axis: "z", position: z, flipped: false }),
    );
    layout.holeCenters.forEach((x) => expect(insideSlice(segments, "z", v(x, 0, z))).toBe(false));
    // The outer wall is two lines thick, with open space behind it.
    expect(insideSlice(segments, "z", v(0, layout.width / 2 - 0.4, z))).toBe(true);
    expect(insideSlice(segments, "z", v(0, layout.width / 2 - 1, z))).toBe(false);
    const graph = sliceEdges(segments);
    const diameters = new Set(
      Array.from({ length: graph.segments.length / 2 }, (_, index) => graph.resolve(index)).flatMap((edge) =>
        edge.type === "circle" ? [(edge.circle.radius * 2).toFixed(4)] : [],
      ),
    );
    // Each hole, and the outside of the 0.84 mm sleeve around it.
    const expected = layout.holeDiameters.flatMap((diameter) => [diameter, diameter + 1.68]).sort((a, b) => a - b);
    expect(diameters.size).toBe(expected.length);
    const measured = [...diameters].map(Number).sort((a, b) => a - b);
    expected.forEach((diameter, index) => expect(measured[index]).toBeCloseTo(diameter, 2));
  });
});

test.describe("drag handles", () => {
  // Settings that change which handles there are or where they sit.
  const SETUPS: Record<string, ModelParams[]> = {
    "miter-sled-bracket": [{ bladeSide: 0 }, { bladeSide: 1 }],
    "router-mortise-jig": [{ assemblyView: 0 }, { assemblyView: 1 }, { assemblyView: 2 }],
    "router-tenon-jig": [{ activeGuidePair: 0 }, { activeGuidePair: 1 }],
    // The side nut slot, 4, has no handle: the nut sets its size.
    "joint-sampler": [{ joint: 1 }, { joint: 1, stopped: 1 }, { joint: 2 }, { joint: 3 }, { joint: 5 }],
    "simple-box": [{ dividerCount: 4 }, { dividerCount: 0, rotation: 1 }],
    "japandi-tray": [{ rotation: 0 }, { rotation: 45 }],
  };
  // Fixed sizes, or sizes set in hundredths of an inch or millimeter.
  const WITHOUT = ["keyhole-leveling-tabs", "miter-runner-wedge", "hardware-fit-gauge"];

  for (const { id, configUrl } of listRegisteredModels()) {
    test(`${id} handles sit on the surface they move`, () => {
      const file = (url: string) => path.join(root, "public", url);
      const model = JSON.parse(fs.readFileSync(file(configUrl), "utf8")) as ModelConfig;
      const definition = getPrintDefinition(model);
      const stl = new Uint8Array(fs.readFileSync(file(model.stl.url)));
      const object = new ModelObject(definition, model, new STLLoader().parse(stl.buffer), () => null);
      /** Distance from a point to the nearest visible surface. The tray's ribs are 0.35 mm deep at its handles. */
      const gap = (point: THREE.Vector3, params: ModelParams) => {
        object.update({ params, assemblyMode: "box", coreViewMode: "surface", renderMode: "solid", showOriginal: false, theme: "light" });
        const triangle = new THREE.Triangle();
        const near = new THREE.Vector3();
        let distance = Infinity;
        object.group.updateMatrixWorld(true);
        object.group.traverseVisible((mesh) => {
          if (!(mesh instanceof THREE.Mesh) || !mesh.name || /original-overlay$/.test(mesh.name)) return;
          const { index, attributes } = mesh.geometry as THREE.BufferGeometry;
          const local = mesh.worldToLocal(point.clone());
          const count = (index ?? attributes.position).count;
          for (let i = 0; i < count; i += 3) {
            const [a, b, c] = [i, i + 1, i + 2].map((corner) => index?.getX(corner) ?? corner);
            triangle.setFromAttributeAndIndices(attributes.position, a, b, c);
            if (triangle.getArea() > 1e-9) distance = Math.min(distance, triangle.closestPointToPoint(local, near).distanceTo(local));
          }
        });
        return distance;
      };

      for (const setup of SETUPS[id] ?? [{}]) {
        const params = openParams(definition, model, { ...getDefaultParams(model), ...setup });
        const handles = getHandles(model, params);
        if (WITHOUT.includes(id)) expect(handles).toHaveLength(0);
        else expect(handles.length).toBeGreaterThan(0);
        for (const handle of handles) {
          const what = `${handle.label} at ${JSON.stringify(setup)}`;
          expect(definition.parameters[handle.parameter].kind, what).toBe("length");
          const { direction, gain } = handleMotion(handle, params);
          expect(gain, what).toBeGreaterThan(0.4);
          expect(gap(handle.position(params), params), what).toBeLessThan(0.5);

          const { min, max } = getEditLimits(definition, model, params, handle.parameter);
          const value = params[handle.parameter];
          expect(max - min, `${what} has room to move`).toBeGreaterThan(1);
          const change = max - value > value - min ? Math.min(5, max - value) : -Math.min(5, value - min);
          const moved = { ...params, [handle.parameter]: value + change };
          // Dragging by the reported motion lands on the new handle position,
          // and the surface is there too.
          const predicted = handle.position(params).addScaledVector(direction, change * gain);
          expect(predicted.distanceTo(handle.position(moved)), what).toBeLessThan(0.2);
          expect(gap(handle.position(moved), moved), `${what}, moved`).toBeLessThan(0.5);
        }
      }
      object.dispose();
    });
  }

  test("dragging rounds to steps that read well", () => {
    expect(snapToUnit(41.3, "mm")).toBeCloseTo(41.5, 9);
    expect(snapToUnit(25.6, "in")).toBeCloseTo(25.4, 9);
  });
});

// ---------------------------------------------------------------------------
// In the browser
// ---------------------------------------------------------------------------

async function open(page: Page, model: string, theme: "light" | "dark" = "light") {
  await page.addInitScript((value) => window.localStorage.setItem("3d-prints:theme", value), theme);
  await page.goto(`/?model=${model}&unit=mm`);
  await expect(page.getByRole("toolbar", { name: "Workbench tools" })).toBeVisible({ timeout: 15_000 });
}

const tool = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Workbench tools" }).getByRole("button", { name, exact: true });

async function canvasBox(page: Page) {
  return (await page.locator(".scene-panel canvas").boundingBox())!;
}

/** Count pixels in the canvas area that differ between two screenshots. */
function difference(before: Buffer, after: Buffer) {
  const [a, b] = [PNG.sync.read(before), PNG.sync.read(after)];
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) changed += 1;
  }
  return changed;
}

test("measures between two hole rims picked in the view", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, "drill-bit-holder");
  await page.keyboard.press("3");
  await tool(page, "Measure").click();
  await page.getByRole("group", { name: "Snap to" }).getByRole("button", { name: "Edge" }).click();
  const box = await canvasBox(page);
  const hover = page.getByTestId("measure-hover");
  const layout = getDrillBitHolderLayout(getDefaultParams(holderModel), holderModel);
  const bevel = getDefaultParams(holderModel).edgeBevel;
  // Entry rims are the hole plus its bevel on both sides.
  const wanted = [4, 5].map((index) => `Ø ${(layout.holeDiameters[index] + bevel * 2).toFixed(2)} mm`);
  const found = new Set<string>();
  for (let x = 70; x < box.width - 20 && found.size < 2; x += 6) {
    await page.mouse.move(box.x + x, box.y + box.height / 2);
    await page.waitForTimeout(60);
    const text = (await hover.textContent()) ?? "";
    const rim = wanted.find((label) => text.includes(label));
    if (rim && !found.has(rim)) {
      found.add(rim);
      await page.mouse.click(box.x + x, box.y + box.height / 2);
    }
  }
  expect([...found].sort()).toEqual([...wanted].sort());
  const value = page.getByTestId("measure-result").locator("strong");
  await expect(value).toBeVisible();
  const spacing = layout.holeCenters[5] - layout.holeCenters[4];
  expect(Number(await value.getAttribute("data-millimeters"))).toBeCloseTo(spacing, 2);
  await expect(value).toHaveText(`${spacing.toFixed(2)} mm`);
  await expect(page.getByTestId("measure-result")).toContainText("Between hole centers");

  // A changed model invalidates the picked features.
  await page.getByLabel("Horizontal gap between bits in millimeters").press("ArrowUp");
  await expect(value).toHaveCount(0);
});

test("measures by keyboard alone", async ({ page }) => {
  await open(page, "drill-bit-holder");
  await page.keyboard.press("m");
  const crosshair = page.getByRole("button", { name: /Measuring crosshair/ });
  await expect(crosshair).toBeFocused();
  await expect(page.getByTestId("measure-hover")).toHaveText(/\w/);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("measure-result")).toContainText("Pick a second feature");
  for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("measure-result").locator("strong")).toHaveText(/^\d+\.\d\d mm$/);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("measure-result")).toContainText("Pick a corner");
  await page.keyboard.press("Escape");
  await expect(crosshair).toHaveCount(0);
});

test("cuts on each axis with the slider and the handle", async ({ page }) => {
  await open(page, "drill-bit-holder");
  const canvas = page.locator(".scene-panel canvas");
  await page.waitForTimeout(400);
  const whole = await canvas.screenshot();
  await tool(page, "Cut plane").click();
  const slider = page.getByRole("slider", { name: "Position", exact: true });
  await expect(slider).toHaveAttribute("aria-valuetext", "0.00 mm");
  await page.waitForTimeout(300);
  expect(difference(whole, await canvas.screenshot())).toBeGreaterThan(3_000);
  for (const axis of ["X", "Z", "Y"]) {
    await page.getByRole("group", { name: "Cut across" }).getByRole("button", { name: axis }).click();
  }

  const handle = page.getByRole("slider", { name: "Cut plane position" });
  await handle.focus();
  await page.keyboard.press("ArrowUp");
  await expect(slider).toHaveAttribute("aria-valuetext", "1.00 mm");
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 25, grip.y + grip.height / 2 - 25, { steps: 5 });
  await page.mouse.up();
  await expect(slider).not.toHaveAttribute("aria-valuetext", "1.00 mm");
  await tool(page, "Cut plane").click();
  await expect(slider).toHaveCount(0);
});

test("lists, selects, hides, and isolates parts", async ({ page }) => {
  await open(page, "miter-sled-bracket");
  await tool(page, "Parts").click();
  const panel = page.getByRole("region", { name: "Parts" });
  await expect(panel.getByRole("group", { name: "Printed" }).getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByRole("group", { name: "Wood" }).getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByRole("group", { name: "Hardware" })).toContainText("Fence screws ×4");
  await expect(panel.getByRole("group", { name: "Hardware" })).toContainText("M3 nuts ×2");

  await panel.getByRole("button", { name: "Show only Bracket" }).click();
  await expect(panel.getByRole("button", { name: "Show Plywood base" })).toBeVisible();
  // With everything else gone, the only thing left to click is the bracket.
  const bracket = panel.getByRole("button", { name: "Bracket", exact: true });
  await bracket.click();
  await expect(bracket).toHaveAttribute("aria-pressed", "false");
  const box = await canvasBox(page);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.52);
  await expect(bracket).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".wb-part-tag")).toHaveText("Bracket");
  await page.keyboard.press("h");
  await expect(panel.getByRole("button", { name: "Show Bracket" })).toBeVisible();
  await panel.getByRole("button", { name: "Show all parts" }).click();
  await expect(panel.getByRole("button", { name: "Hide Plywood base" })).toBeVisible();
});

for (const [view, name, printed, rest] of [
  [0, "main jig", ["Deck rails ×2", "Adjustable stops ×2", "Left fence", "Right fence"], ["Washers ×8", "M5 screws ×8", "Clamping knobs ×4"]],
  [2, "centering fixture", ["Centering base", "Left centering fence", "Right centering fence"], ["Washers ×4", "M5 screws ×4", "Clamping knobs ×4"]],
] as const) {
  test(`names and counts the parts of the router ${name}`, () => {
    const model = loadModel<RouterMortiseJigModelDefinition>("router-mortise-jig", "photo-model.json");
    const params = { ...getDefaultParams(model), assemblyView: view };
    const found = ["adjustable-body", ...createRouterMortiseJigPreviewParts(params, model).map((part) => part.key)].map(
      (key) => ({ key, mesh: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()) }),
    );
    const parts = buildParts(found, model, params);
    const labels = (kind: string) =>
      parts.filter((part) => part.kind === kind).map((part) => part.label + (part.count > 1 ? ` ×${part.count}` : ""));
    expect(labels("printed").sort()).toEqual([...printed].sort());
    expect(labels("wood")).toEqual(["Workpiece"]);
    expect(labels("hardware")).toEqual(expect.arrayContaining([...rest]));
    // Every mesh is covered by a rule, so no raw mesh name reaches the list.
    expect(parts.map((part) => part.label).filter((label) => /\d{2}/.test(label))).toEqual([]);
  });
}

test("hiding, cutting, and exploding never change the exported STL", async ({ page }) => {
  await open(page, "pipe-clamp-bed");
  const exported = async () => {
    await page.getByRole("button", { name: "Workspace actions" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export", exact: true }).click(),
    ]);
    await page.keyboard.press("Escape");
    return fs.readFileSync(await download.path());
  };
  const before = await exported();
  await page.keyboard.press("p");
  await page.keyboard.press("x");
  await page.keyboard.press("e");
  await expect(page.getByRole("slider", { name: "Explode" })).toHaveValue("1");
  await page.getByRole("region", { name: "Parts" }).getByRole("button", { name: /^Hide / }).first().click();
  expect((await exported()).equals(before)).toBe(true);
});

test("drag handles edit real parameters within their limits", async ({ page }) => {
  await open(page, "miter-sled-bracket");
  await tool(page, "Drag handles").click();
  const flange = page.getByRole("slider", { name: "Flange height", exact: true });
  const input = page.getByLabel("Flange height above plate in millimeters");
  await expect(flange).toHaveAttribute("aria-valuenow", "40");
  await flange.focus();
  await page.keyboard.press("ArrowUp");
  await expect(input).toHaveValue("41.0");
  await expect(page).toHaveURL(/flangeHeight=41/);

  const drag = async (dy: number) => {
    const grip = (await flange.boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + dy, { steps: 6 });
    await page.mouse.up();
  };
  await drag(-20);
  await expect.poll(async () => Number(await input.inputValue())).toBeGreaterThan(43);
  await drag(-400);
  const defaults = getDefaultParams(bracketModel);
  const { min, max } = getParameterLimits(bracketModel, defaults, "flangeHeight");
  await expect(input).toHaveValue(max.toFixed(1));
  await flange.focus();
  await page.keyboard.press("Home");
  await expect(input).toHaveValue(min.toFixed(1));

  const leg = page.getByRole("slider", { name: "Leg length", exact: true });
  await leg.focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByLabel("Triangle leg length in millimeters")).toHaveValue("121.0");
});

test("dragging changes the parameter on every kind of model, in one undo step", async ({ page }) => {
  test.setTimeout(60_000);
  for (const [model, label, key] of [
    ["simple-box", "Divider 2", "dividerPosition2"],
    ["bandsaw-sled", "Fence position", "fencePosition"],
    ["door-lock-adapter", "Box width", "boxWidth"],
    ["paper-towel-holder", "Diameter", "diameter"],
  ]) {
    await open(page, model);
    await page.keyboard.press("d");
    const handle = page.locator(".viewer").getByRole("slider", { name: label, exact: true });
    await expect(handle).toBeVisible();
    const value = async () => Number(await handle.getAttribute("aria-valuenow"));
    const before = await value();
    const box = (await handle.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // Along the arrow, which points the way the parameter grows.
    const angle = await handle.evaluate((button) => parseFloat(getComputedStyle(button.parentElement!).getPropertyValue("--angle")));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + Math.cos(angle) * 30, y + Math.sin(angle) * 30, { steps: 5 });
    // The handle follows the pointer.
    await expect.poll(async () => {
      const now = (await handle.boundingBox())!;
      return Math.hypot(now.x + now.width / 2 - x, now.y + now.height / 2 - y);
    }, { message: `${model} handle follows` }).toBeGreaterThan(20);
    await page.mouse.up();
    const after = await value();
    expect(after, model).toBeGreaterThan(before);
    await expect.poll(() => Number(new URL(page.url()).searchParams.get(key)), { message: model }).toBeCloseTo(after, 1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(value, { message: `${model} undo` }).toBeCloseTo(before, 1);
  }
});

test("shortcuts are listed and never fire while typing", async ({ page }) => {
  await open(page, "drill-bit-holder");
  await page.keyboard.press("?");
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help).toContainText("Cut plane");
  await page.keyboard.press("m");
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect(tool(page, "Measure")).toHaveAttribute("aria-pressed", "false");
  await page.getByPlaceholder("Search models...").fill("m");
  await expect(tool(page, "Measure")).toHaveAttribute("aria-pressed", "false");
});

for (const [name, viewport] of [
  ["desktop", { width: 1280, height: 800 }],
  ["phone", { width: 390, height: 844 }],
] as const) {
  test(`nothing covers Review STL or the view controls on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(viewport);
    for (const model of ["miter-sled-bracket", "bandsaw-sled", "router-tenon-jig", "simple-box"]) {
      await open(page, model);
      const clear = async (state: string) => {
        const covered = await page.evaluate(() => {
          window.scrollTo(0, 0);
          return [...document.querySelectorAll(".review-trigger, .viewer-nav button, .wb-toolbar button")].flatMap((button) => {
            const rect = button.getBoundingClientRect();
            const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            return button.contains(top) ? [] : [`${button.textContent || button.getAttribute("aria-label")} under ${top?.className}`];
          });
        });
        expect(covered, `${model} ${state}`).toEqual([]);
      };
      await clear("at rest");
      await page.keyboard.press("d");
      await expect(page.locator(".wb-handle-parameter").first()).toBeVisible();
      await clear("with handles on");
      const overlaps = await page.evaluate(() => {
        const labels = [...document.querySelectorAll('.wb-anchor:not([data-crowded="true"]) .wb-handle-label')].filter((label) => getComputedStyle(label).visibility === "visible");
        const boxes = labels.map((label) => ({ text: label.textContent, box: label.getBoundingClientRect() }));
        return boxes.flatMap((a, i) => boxes.slice(i + 1).flatMap((b) =>
          a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom ? [`${a.text} over ${b.text}`] : []));
      });
      expect(overlaps, `${model} handle labels`).toEqual([]);
      await page.keyboard.press("d");
      await page.keyboard.press("p");
      await page.keyboard.press("x");
      await clear("with parts and cut plane open");
      await page.keyboard.press("m");
      await expect(page.getByRole("region", { name: "Measure" })).toBeVisible();
      await clear("with every panel open");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
}

test("renders a photo of the model on demand and saves a PNG", async ({ page }) => {
  test.setTimeout(150_000);
  // The smallest photo the app makes, since tests draw without a GPU.
  await page.setViewportSize({ width: 390, height: 844 });
  const loaded: string[] = [];
  page.on("request", (request) => {
    if (/pathtracer|photoRender|RenderDialog/.test(request.url())) loaded.push(request.url());
  });
  await open(page, "drill-bit-holder");
  await page.waitForTimeout(500);
  expect(loaded).toEqual([]);
  await tool(page, "Photo render").click();
  const save = page.getByRole("button", { name: "Save PNG" });
  await expect(save).toBeEnabled({ timeout: 120_000 });
  expect(loaded.length).toBeGreaterThan(0);
  const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
  expect(download.suggestedFilename()).toBe("drill-bit-holder-render.png");
  const image = PNG.sync.read(fs.readFileSync(await download.path()));
  expect(Math.max(image.width, image.height)).toBe(1080);
  const shades = new Set<number>();
  for (let i = 0; i < image.data.length; i += 4 * 97) shades.add(image.data[i] >> 3);
  expect(shades.size).toBeGreaterThan(8);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
