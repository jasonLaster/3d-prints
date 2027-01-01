import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Manifold } from "manifold-3d-v4";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildCouponPieces, COUPON_DIMENSIONS, createCouponSetGeometry, getStationX } from "../../src/fits/coupons";
import {
  FIT_NAMES,
  getMeasurementProblems,
  JOINTS,
  resolveFits,
  UNKNOWN_SETUP,
  type FitMeasurement,
  type JointType,
} from "../../src/fits/library";
import { COUPON_FAMILIES, COUPON_JOINTS, getCouponMark, getMarkOptions, getSledNotchClearance } from "../../src/fits/marks";
import { getClearanceMapping, getSimpleBoxActualGaps, MODEL_CLEARANCES } from "../../src/fits/modelClearances";
import {
  createMiterSledBracketBracketGeometry,
  createMiterSledBracketRailGeometry,
  getDefaultParams,
  getMiterSledBracketSpec,
  getParameterLimits,
  type ModelDefinition,
} from "../../src/models";
import { getCsg, initCsg, withCsg } from "../../src/models/csg";
import { createDrillBitHolderGeometry } from "../../src/models/drillBitHolder";
import { applyTrayMorph, createSimpleBoxLidGeometries, createTrayStackingLipGeometry } from "../../src/models/japandiTray";
import { createMetricNutKnobGeometry } from "../../src/models/metricNutKnob";
import { createMiterRunnerWedgeGeometry } from "../../src/models/miterRunnerWedge";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const loadModel = <V extends ModelDefinition["viewer"]>(id: string) =>
  readJson(`public/models/${id}/model.json`) as Extract<ModelDefinition, { viewer: V }>;
const log = readJson("src/fits/measurements.json").measurements as FitMeasurement[];
const catalogIds = (readJson("public/models/index.json").models as { id: string }[]).map(({ id }) => id);

test.beforeAll(async () => {
  await initCsg();
});

const print = (change: Partial<FitMeasurement>): FitMeasurement => ({ ...log[0], id: JSON.stringify(change), ...change });

test.describe("fit rules", () => {
  test("records the first print with its setup", () => {
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      joint: "sliding-dovetail", clearanceMm: 0.2, engagedLengthMm: 25, result: "snug",
      date: "2026-12-31", printer: "Bambu Lab P2S", nozzleMm: 0.4, material: "PLA+",
    });
    expect(getMeasurementProblems(log[0])).toEqual([]);
  });

  test("uses the measurement for snug, labels the rest as defaults, and states its limits", () => {
    const fits = resolveFits("sliding-dovetail", { measurements: log, setup: UNKNOWN_SETUP, engagedLengthMm: 106.2 });
    expect(fits.snug).toMatchObject({ clearanceMm: 0.2, source: "measured" });
    expect(fits.snug.caveats.join(" ")).toContain("One print only.");
    expect(fits.snug.caveats.join(" ")).toContain("Measured over 25 mm; this joint engages 106 mm.");
    expect(fits.snug.caveats.join(" ")).toContain("Measured with Bambu Lab P2S · 0.4 mm nozzle · PLA+. Set your printer, nozzle, material to check it applies.");
    const unrecorded = print({ printer: null, nozzleMm: null, material: null });
    const old = resolveFits("sliding-dovetail", { measurements: [unrecorded], setup: UNKNOWN_SETUP });
    expect(old.snug.caveats.join(" ")).toContain("Not recorded: printer, nozzle, material.");
    expect(fits.sliding).toMatchObject({ clearanceMm: 0.3, source: "default", measurement: null });
    expect(fits.loose).toMatchObject({ clearanceMm: 0.4, source: "default" });
    // Nothing leaks into other joints.
    for (const joint of Object.keys(JOINTS) as JointType[]) {
      if (joint === "sliding-dovetail") continue;
      const other = resolveFits(joint, { measurements: log, setup: UNKNOWN_SETUP });
      expect(FIT_NAMES.map((name) => other[name].source)).toEqual(["default", "default", "default"]);
    }
  });

  test("skips prints from a different setup but says they exist", () => {
    const petg = print({ clearanceMm: 0.25, material: "PETG" });
    const setup = { ...UNKNOWN_SETUP, material: "PLA" };
    const fits = resolveFits("sliding-dovetail", { measurements: [petg], setup });
    expect(fits.snug).toMatchObject({ clearanceMm: 0.2, source: "default" });
    expect(fits.snug.caveats.join(" ")).toContain("Measured 0.25 mm on a different setup");
    // Case and spacing do not make a different material; a known match beats an unknown.
    const matched = resolveFits("sliding-dovetail", { measurements: [log[0], petg], setup: { ...setup, material: " petg " } });
    expect(matched.snug).toMatchObject({ clearanceMm: 0.25, source: "measured" });
  });

  test("prefers the closest engaged length", () => {
    const long = print({ clearanceMm: 0.3, engagedLengthMm: 100 });
    const at = (engagedLengthMm: number) =>
      resolveFits("sliding-dovetail", { measurements: [log[0], long], setup: UNKNOWN_SETUP, engagedLengthMm }).snug.clearanceMm;
    expect(at(106)).toBe(0.3);
    expect(at(20)).toBe(0.2);
  });

  test("keeps defaults in order around measurements and flags contradictions", () => {
    const tight = resolveFits("sliding-dovetail", {
      measurements: [print({ clearanceMm: 0.3, result: "wont-fit" }), print({ clearanceMm: 0.35 })], setup: UNKNOWN_SETUP,
    });
    expect(FIT_NAMES.map((name) => tight[name].clearanceMm)).toEqual([0.35, 0.4, 0.45]);
    expect(tight.sliding.caveats.join(" ")).toContain("Moved from 0.30 mm");
    const easy = resolveFits("sliding-dovetail", { measurements: [print({ clearanceMm: 0.15, result: "sliding" })], setup: UNKNOWN_SETUP });
    expect(easy.snug.clearanceMm).toBeCloseTo(0.1, 6);
    const mixed = resolveFits("sliding-dovetail", { measurements: [log[0], print({ result: "loose" })], setup: UNKNOWN_SETUP });
    expect(mixed.snug.caveats.join(" ")).toContain("gave a different result");
  });

  test("rejects malformed measurements", () => {
    const bad = [
      print({ date: "2026-02-31" }), print({ clearanceMm: Number.NaN }), print({ engagedLengthMm: 0 }),
      print({ printer: "" }), print({ nozzleMm: 0 }), { ...log[0], result: "ok" }, { ...log[0], joint: "glue" },
      { ...log[0], printr: "typo" }, { ...log[0], printer: undefined }, null,
    ];
    for (const entry of bad) expect(getMeasurementProblems(entry), JSON.stringify(entry)).not.toEqual([]);
  });
});

function toSolid(geometry: THREE.BufferGeometry) {
  const bare = new THREE.BufferGeometry();
  bare.setAttribute("position", geometry.getAttribute("position"));
  const merged = mergeVertices(bare, 1e-4);
  const { Manifold: Solid, Mesh } = getCsg();
  return new Solid(new Mesh({
    numProp: 3,
    vertProperties: new Float32Array(merged.getAttribute("position").array),
    triVerts: new Uint32Array(merged.getIndex()!.array),
  }));
}

/** The part moves this far in a direction without touching, and collides just past it. */
function expectPlay(fixed: Manifold, moving: Manifold, direction: [number, number, number], play: number, label = "") {
  const overlap = (distance: number) =>
    fixed.intersect(moving.translate(direction[0] * distance, direction[1] * distance, direction[2] * distance)).volume();
  expect(overlap(play - 0.004), `${label} clears`).toBeLessThan(1e-3);
  expect(overlap(play + 0.004), `${label} then collides`).toBeGreaterThan(1e-3);
}

test.describe("what each model's clearance really does", () => {
  test("every catalog clearance has an explicit meaning", () => {
    for (const id of catalogIds) {
      const model = loadModel(id);
      const keys = model.parameters.map(({ key }) => key).filter((key) => /clearance|wiggle|allowance/i.test(key));
      expect(Object.keys(MODEL_CLEARANCES[id] ?? {}).sort(), id).toEqual(keys.sort());
      for (const key of keys) {
        const { fit } = getClearanceMapping(id, key)!;
        if (!fit) continue;
        expect(fit.engagedLengthMm(getDefaultParams(model), model), `${id}.${key}`).toBeGreaterThan(0);
        // At least one named fit must be usable, or the choice is pointless.
        const limits = getParameterLimits(model, getDefaultParams(model), key);
        const values = FIT_NAMES.map((name) => JOINTS[fit.joint].defaults[name] * fit.factor);
        expect(values.some((value) => value >= limits.min && value <= limits.max), `${id}.${key}`).toBe(true);
      }
    }
  });

  test("miter sled fitClearance is per flank, square to the flank", () => {
    const model = loadModel<"miter-sled-bracket-v1">("miter-sled-bracket");
    for (const fitClearance of [0.2, 0.35]) {
      const params = { ...getDefaultParams(model), bladeSide: 1, fitClearance };
      const bracket = toSolid(createMiterSledBracketBracketGeometry(params, model));
      const rail = toSolid(createMiterSledBracketRailGeometry(params, model));
      // Vertical play against a 45° flank is the square gap × √2.
      expectPlay(bracket, rail, [0, 0, 1], fitClearance * Math.SQRT2);
      const fit = getClearanceMapping(model.id, "fitClearance")!.fit!;
      expect(fit.engagedLengthMm(params, model)).toBeCloseTo(106.2, 1);
    }
    expect(getMiterSledBracketSpec(getDefaultParams(model), model).couponNotches).toEqual([4, 5, 6]);
  });

  test("knob bolt clearance is diametral and nut clearance is across flats", () => {
    const model = loadModel<"metric-nut-knob-v1">("metric-nut-knob");
    const params = { ...getDefaultParams(model), boltClearance: 0.4, nutClearance: 0.3 };
    const position = createMetricNutKnobGeometry(params, model).getAttribute("position");
    let bore = Infinity;
    let pocketCorner = Infinity;
    for (let index = 0; index < position.count; index += 1) {
      const radius = Math.hypot(position.getX(index), position.getY(index));
      if (position.getZ(index) > params.nutPocketDepth + 0.01) bore = Math.min(bore, radius);
      if (position.getZ(index) < 0.001) pocketCorner = Math.min(pocketCorner, radius);
    }
    expect(bore * 2).toBeCloseTo(params.boltDiameter + 0.4, 3);
    expect(pocketCorner * 2 * Math.cos(Math.PI / 6)).toBeCloseTo(params.nutAcrossFlats + 0.3, 3);
  });

  test("drill bit clearance is diametral", () => {
    const model = loadModel<"drill-bit-holder-v1">("drill-bit-holder");
    const width = (bitClearance: number) => {
      const geometry = createDrillBitHolderGeometry({ ...getDefaultParams(model), bitClearance }, model);
      geometry.computeBoundingBox();
      return geometry.boundingBox!.max.y - geometry.boundingBox!.min.y;
    };
    // The holder is the widest hole plus fixed margins.
    expect(width(0.9) - width(0.5)).toBeCloseTo(0.4, 3);
  });

  test("runner clearance is the total gap", () => {
    const model = loadModel<"miter-runner-wedge-v1">("miter-runner-wedge");
    const width = (runningClearance: number) => {
      const geometry = createMiterRunnerWedgeGeometry({ ...getDefaultParams(model), runningClearance }, model);
      geometry.computeBoundingBox();
      const size = geometry.boundingBox!.getSize(new THREE.Vector3());
      return Math.min(size.x, size.y);
    };
    expect(width(0) - width(0.25)).toBeCloseTo(0.25, 3);
  });

  test("simple box clearance is per side, and only true at the original box size", () => {
    const model = loadModel<"simple-box-v1">("simple-box");
    const file = fs.readFileSync(path.join(root, "public", model.stl.url));
    const source = new STLLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    const base = Float32Array.from(source.getAttribute("position").array);
    const defaults = getDefaultParams(model);
    for (const size of [{}, { length: 200, width: 120 }]) {
      const params = { ...defaults, ...size };
      applyTrayMorph(source, base, params, model);
      const position = source.getAttribute("position");
      const cavity = { x: Infinity, y: Infinity };
      for (let index = 0; index < position.count; index += 1) {
        cavity.x = Math.min(cavity.x, Math.abs(position.getX(index)));
        cavity.y = Math.min(cavity.y, Math.abs(position.getY(index)));
      }
      const lid = createSimpleBoxLidGeometries(params, model)[1];
      const foot = createTrayStackingLipGeometry(params, model);
      foot.computeBoundingBox();
      const bottom = foot.boundingBox!.min.z;
      const footPosition = foot.getAttribute("position");
      let footX = 0;
      for (let index = 0; index < footPosition.count; index += 1) {
        if (footPosition.getZ(index) < bottom + 0.01) footX = Math.max(footX, footPosition.getX(index));
      }
      lid.computeBoundingBox();
      const actual = getSimpleBoxActualGaps(params.lidClearance, params, model);
      expect(cavity.x - lid.boundingBox!.max.x).toBeCloseTo(actual.length, 3);
      expect(cavity.y - lid.boundingBox!.max.y).toBeCloseTo(actual.width, 3);
      expect(cavity.x - footX).toBeCloseTo(actual.length, 3);
      const reason = getClearanceMapping(model.id, "lidClearance")!.fit!.unavailable!(params, model);
      if ("length" in size) {
        expect(actual.length).toBeGreaterThan(1);
        expect(actual.width).toBeLessThan(0);
        expect(reason).toContain("overlap");
      } else {
        expect(actual).toEqual({ length: params.lidClearance, width: params.lidClearance });
        expect(reason).toBeNull();
      }
    }
  });
});

test.describe("coupons", () => {
  test("marks are permanent, unique and never reused", () => {
    // Printed parts carry these. Add to this list; never change an entry.
    expect(COUPON_JOINTS.map((joint) => COUPON_FAMILIES[joint].clearancesMm.map((value) => getCouponMark(joint, value)).join(" "))).toEqual([
      "V20 V25 V30 V35 V40",
      "R10 R20 R30 R40 R50",
      "T10 T20 T30 T40 T50",
      "B10 B20 B30 B40 B50 B60",
      "N10 N20 N30 N40 N50",
    ]);
    const letters = COUPON_JOINTS.map((joint) => COUPON_FAMILIES[joint].letter);
    expect(new Set(letters).size).toBe(letters.length);
    expect(() => getCouponMark("round-peg", 0.125)).toThrow();
    expect(getSledNotchClearance(3)).toBe(0.2);
    for (const notches of [1, 2, 3, 4, 5, 6, 7]) expect(Math.round(getSledNotchClearance(notches) / 0.05) - 1).toBe(notches);
    // Every default can be tested with the set.
    for (const joint of COUPON_JOINTS) {
      const clearances = getMarkOptions(joint).map(({ clearanceMm }) => clearanceMm);
      for (const name of FIT_NAMES) expect(clearances).toContain(JOINTS[joint].defaults[name]);
    }
  });

  test("every coupon has exactly the clearance its mark says", () => {
    withCsg((_, scope) => {
      const D = COUPON_DIMENSIONS;
      const [block, ...keys] = buildCouponPieces(scope, "sliding-dovetail");
      keys.forEach(({ name, solid }, index) => {
        // Stand the key up against the block: tongue (+Z) into the groove (+Y).
        const placed = solid.translate(0, -D.dovetail.bossHeight / 2, -D.dovetail.keyThickness).rotate(-90, 0, 0).translate(0, 0, D.dovetail.bossHeight / 2);
        const clearance = COUPON_FAMILIES["sliding-dovetail"].clearancesMm[index];
        expectPlay(block.solid, placed, [0, 0, 1], clearance * Math.SQRT2, name);
        expectPlay(block.solid, placed, [0, 0, -1], clearance * Math.SQRT2, name);
        expect(block.solid.intersect(placed.translate(0, -1, 0)).volume(), `${name} is captured`).toBeGreaterThan(1);
      });

      const { Manifold: Solid } = getCsg();
      const plugs = {
        "round-peg": Solid.cylinder(30, D.peg.diameter / 2, D.peg.diameter / 2, D.peg.segments, true),
        "flat-tongue": Solid.cube([D.tongue.thickness, D.tongue.width, 30], true),
        "shaft-hole": Solid.cylinder(30, D.bolt.diameter / 2, D.bolt.diameter / 2, D.bolt.segments, true),
        "nut-pocket": Solid.cylinder(4, D.nut.acrossFlats / 2 / Math.cos(Math.PI / 6), undefined, 6).rotate(0, 0, 30).translate(0, 0, 6),
      };
      for (const [joint, plug] of Object.entries(plugs) as [keyof typeof plugs, Manifold][]) {
        const bar = buildCouponPieces(scope, joint)[0].solid;
        const { max } = bar.boundingBox();
        COUPON_FAMILIES[joint].clearancesMm.forEach((clearance, index) => {
          const y = (3 + D.mark.height + 3 + max[1] - 3) / 2;
          const placed = plug.translate(getStationX(index), y, 0);
          expectPlay(bar, placed, [1, 0, 0], clearance / 2, `${joint} ${clearance}`);
          expectPlay(bar, placed, [-1, 0, 0], clearance / 2, `${joint} ${clearance}`);
        });
      }
    });
  });

  test("the full plate is watertight, separate pieces and fits the bed", () => {
    const solid = toSolid(createCouponSetGeometry());
    expect(solid.status()).toBe("NoError");
    expect(solid.decompose()).toHaveLength(12);
    const { min, max } = solid.boundingBox();
    expect(min[2]).toBeCloseTo(0, 5);
    expect(Math.max(max[0] - min[0], max[1] - min[1])).toBeLessThan(248);
  });
});

const fitSelect = (page: Page) => page.getByLabel("Dovetail fit clearance per flank named fit");
const rawInput = (page: Page) => page.getByLabel("Dovetail fit clearance per flank in millimeters");
const openLibrary = (page: Page) => page.getByRole("button", { name: "Fits & coupons" }).click();

test.describe("in the app", () => {
  test("a named fit sets the raw number, which stays editable", async ({ page }) => {
    await page.goto("/?model=miter-sled-bracket&unit=mm");
    await expect(fitSelect(page)).toHaveValue("sliding");
    const control = page.getByTestId("named-fit-fitClearance");
    await expect(control).toContainText("Default");
    await fitSelect(page).selectOption("snug");
    await expect(rawInput(page)).toHaveValue("0.2");
    await expect(control.locator(".fit-source")).toHaveText("Measured");
    await expect(control).toContainText("this joint engages 106 mm");
    await expect(page).toHaveURL(/fitClearance=0\.2(&|$)/);
    await rawInput(page).fill("0.27");
    await expect(fitSelect(page)).toHaveValue("custom");
    await expect(control.locator(".fit-source")).toHaveText("Custom");
  });

  test("existing URLs keep their clearance, including inches", async ({ page }) => {
    await page.goto("/?model=miter-sled-bracket&unit=mm&fitClearance=0.27");
    await expect(rawInput(page)).toHaveValue("0.27");
    await expect(fitSelect(page)).toHaveValue("custom");
    await expect(page).toHaveURL(/fitClearance=0\.27(&|$)/);
    await page.goto("/?model=miter-sled-bracket&unit=in&fitClearance=0.0118");
    await expect(fitSelect(page)).toHaveValue("sliding");
    await expect(page).toHaveURL(/fitClearance=0\.0118(&|$)/);
  });

  test("simple box converts to per side and stops offering fits when the walls stretch", async ({ page }) => {
    await page.goto("/?model=simple-box&unit=mm");
    const select = page.getByLabel("Lid fit clearance named fit");
    await expect(select).toHaveValue("custom");
    await expect(select.locator("option", { hasText: "Snug" })).toBeDisabled();
    await select.selectOption("sliding");
    await expect(page).toHaveURL(/lidClearance=0\.15(&|$)/);
    await expect(select).toHaveValue("sliding");
    await page.goto("/?model=simple-box&unit=mm&length=200");
    await expect(page.getByTestId("named-fit-lidClearance")).toContainText("Box walls stretch");
    await expect(select).toHaveCount(0);
  });

  test("a logged coupon result is used by the model, survives reload and can be shared or deleted", async ({ page }) => {
    await page.goto("/?model=miter-sled-bracket&unit=mm");
    await openLibrary(page);
    const form = page.getByRole("form", { name: "Log a coupon result" });
    await form.getByRole("button", { name: "Save result" }).click();
    await expect(form.getByRole("alert")).toContainText("Choose the mark");
    await page.getByRole("textbox", { name: "Material" }).fill("PETG");
    await form.getByLabel("Mark on the coupon").selectOption("V35");
    await expect(form.getByLabel("Engaged length (mm)")).toHaveValue("25");
    await form.getByLabel("Result").selectOption("sliding");
    await form.getByRole("button", { name: "Save result" }).click();
    await expect(form.getByRole("status")).toContainText("Saved on this device");
    await expect(fitSelect(page).locator("option", { hasText: "Sliding" })).toHaveText("Sliding · 0.35 mm · measured");
    // The model itself does not change until a fit is chosen.
    await expect(rawInput(page)).toHaveValue("0.3");

    await page.reload();
    await openLibrary(page);
    const entry = page.getByRole("list", { name: "Measured fits" }).getByRole("listitem").filter({ hasText: "Only on this device" });
    await expect(entry).toContainText("0.35 mm per flank · Sliding");
    await expect(entry).toContainText("printer unknown · nozzle unknown · PETG");
    const link = new URL((await entry.getByRole("link").getAttribute("href"))!);
    const shared = JSON.parse(link.searchParams.get("body")!.match(/```json\n([\s\S]*?)\n```/)![1]);
    expect(getMeasurementProblems(shared)).toEqual([]);
    expect(shared).toMatchObject({ clearanceMm: 0.35, result: "sliding", printer: null, material: "PETG" });
    await entry.getByRole("button", { name: "Delete" }).click();
    await expect(entry).toHaveCount(0);
    await expect(fitSelect(page).locator("option", { hasText: "Sliding" })).toHaveText("Sliding · 0.30 mm · default");
  });

  test("damaged saved data is ignored, and the coupon set downloads", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("3d-prints:fit-library", '{"setup":5,"drafts":[{"id":"x"}]}'));
    await page.goto("/?model=miter-sled-bracket&unit=mm");
    await openLibrary(page);
    await expect(page.getByRole("heading", { name: "Measured fits (1)" })).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download the full set" }).click();
    expect((await download).suggestedFilename()).toBe("fit-coupon-set.stl");
  });

  test("the library fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?model=miter-sled-bracket&unit=mm");
    await openLibrary(page);
    const button = page.getByRole("button", { name: "Save result" });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    const box = (await page.locator(".fit-library").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });
});
