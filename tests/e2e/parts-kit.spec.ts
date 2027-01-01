import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDefaultParams, getHardware, HARDWARE, initCsg, type HardwareFitGaugeModelDefinition, type ModelConfig } from "../../src/models";
import { subtractAll, withCsg, type Frame } from "../../src/models/csg";
import { createHardwareFitGaugeGeometry, getHardwareFitGaugeSpec } from "../../src/models/hardwareFitGauge";
import { HARDWARE_GROUPS } from "../../src/parts/hardware";
import { hardwarePocket } from "../../src/parts/pockets";
import { resolveFits, UNKNOWN_SETUP } from "../../src/fits/library";
import { dovetailGroove, dovetailTongue, getDovetailSidePlay, type DovetailSize } from "../../src/parts/dovetail";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/hardware-fit-gauge/model.json"), "utf8"),
) as HardwareFitGaugeModelDefinition;

const FRAME: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] };

test.beforeAll(async () => {
  await initCsg();
});

test("hardware ids never change, because links store them", () => {
  const ids = Object.fromEntries(HARDWARE.map(({ id, label }) => [id, label]));
  expect(Object.keys(ids)).toHaveLength(HARDWARE.length);
  expect(ids).toMatchObject({
    2: "6 × 2 mm magnet", 10: "M3 heat-set insert", 22: "M5 hex nut",
    32: "1/4-20 hex bolt head", 42: "M5 socket-head screw", 62: "608 bearing (8 × 22 × 7)",
  });
  const grouped = HARDWARE_GROUPS.flatMap(({ kinds }) => kinds);
  for (const { kind } of HARDWARE) expect(grouped).toContain(kind);
});

test("pockets leave one solid, and the teardrop roof only adds room", () => {
  withCsg(({ Manifold }, scope) => {
    const body = scope.track(scope.track(Manifold.cube([40, 40, 20], true)).translate(0, 0, -10));
    for (const item of HARDWARE) {
      const cut = (teardrop: boolean) =>
        subtractAll(scope, body, hardwarePocket(scope, FRAME, item, { through: 30, teardrop }));
      const [round, drop] = [cut(false), cut(true)];
      expect(round.decompose().map((part) => scope.track(part)), item.label).toHaveLength(1);
      expect(drop.decompose().map((part) => scope.track(part)), item.label).toHaveLength(1);
      expect(round.volume(), item.label).toBeLessThan(body.volume());
      expect(drop.volume(), item.label).toBeLessThan(round.volume());
    }
  });
});

test("the largest gauge keeps its walls and fits the bed", () => {
  for (const { id, label } of HARDWARE) {
    const params = { hardware: id, firstGap: 0.5, gapStep: 0.2, pocketCount: 6 };
    const spec = getHardwareFitGaugeSpec(params, model);
    expect(spec.length, label).toBeLessThan(model.geometry.bedSize - 2 * model.geometry.bedMargin);
    const geometry = createHardwareFitGaugeGeometry(params, model);
    const { min, max } = geometry.boundingBox!;
    expect(max.x - min.x, label).toBeCloseTo(spec.length, 3);
    expect(max.y - min.y, label).toBeCloseTo(spec.width, 3);
    expect(min.z, label).toBeCloseTo(0, 5);
    geometry.dispose();
  }
});

test("picks hardware, keeps it in the link, and exports the gauge", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?model=hardware-fit-gauge&unit=mm");
  const status = page.getByTestId("viewer-status");
  await expect(status).toContainText("6 × 2 mm magnet");
  await page.getByLabel("Hardware", { exact: true }).selectOption({ label: "608 bearing (8 × 22 × 7)" });
  await expect(status).toContainText(getHardware(62).label);
  await expect.poll(() => new URL(page.url()).searchParams.get("hardware")).toBe("62");
  await page.reload();
  await expect(status).toContainText(getHardware(62).label);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("hardware-fit-gauge-608-bearing-from-0-step-0.1-x5.stl");

  // An id that does not exist falls back instead of failing.
  await page.goto("/?model=hardware-fit-gauge&unit=mm&hardware=9");
  await expect(status).toContainText("6 × 2 mm magnet");
  expect(errors).toEqual([]);
});

const sampler = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/joint-sampler/model.json"), "utf8"),
) as ModelConfig;

test("one frame places both halves of a dovetail, with the clearance square to the flank", () => {
  withCsg(({ Manifold }, scope) => {
    const body = scope.track(scope.track(Manifold.cube([60, 40, 20], true)).translate([30, 0, -10]));
    for (const flankDegrees of [15, 30, 45]) {
      const size: DovetailSize = { mouth: 8, depth: 4, flankDegrees, rootGap: 0.3, leadIn: 0.5 };
      const grooved = subtractAll(scope, body, dovetailGroove(scope, FRAME, size, { length: 40, end: "stopped" }));
      const tongue = dovetailTongue(scope, FRAME, size, { length: 39, clearance: 0.25 });
      const overlap = (x: number, y: number, z: number) =>
        scope.track(grooved.intersect(scope.track(tongue.translate([x, y, z])))).volume();
      const play = getDovetailSidePlay(size, 0.25);
      expect(play).toBeCloseTo(0.25 / Math.cos((flankDegrees * Math.PI) / 180), 9);
      expect(overlap(0, play - 0.01, 0)).toBeLessThan(1e-6);
      expect(overlap(0, play + 0.01, 0)).toBeGreaterThan(0);
      // It cannot lift out, and the closed end stops it.
      expect(overlap(0, 0, 2)).toBeGreaterThan(1);
      expect(overlap(0.9, 0, 0)).toBeLessThan(1e-6);
      expect(overlap(1.1, 0, 0)).toBeGreaterThan(0);
    }
    const narrow: DovetailSize = { mouth: 1.5, depth: 4, flankDegrees: 45, rootGap: 0.3, leadIn: 0.5 };
    expect(() => dovetailGroove(scope, FRAME, narrow, { length: 10, end: "open" })).toThrow("too narrow");
  });
});

test("every id between the sampler's hardware limits is the right kind of part", () => {
  for (const [key, kind] of [["nut", "nut"], ["tSlotBolt", "bolt-head"]]) {
    const { min, max } = sampler.parameters.find((entry) => entry.key === key)!.limits;
    for (let id = min; id <= max; id += 1) expect(getHardware(id).kind, `${key} ${id}`).toBe(kind);
  }
});

test("the sampler starts at the fit library's sliding dovetail", () => {
  const fits = resolveFits("sliding-dovetail", { measurements: [], setup: UNKNOWN_SETUP });
  expect(getDefaultParams(sampler).dovetailClearance).toBe(fits.sliding.clearanceMm);
});

test("shows only the chosen joint's settings, keeps it in the link, and exports it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?model=joint-sampler&unit=mm");
  const status = page.getByTestId("viewer-status");
  const inspector = page.getByRole("complementary", { name: "Parameters and audit" });
  const field = (name: string) => inspector.getByRole("textbox", { name: `${name} in millimeters` });
  await expect(status).toContainText("0.30 mm per flank");
  await expect(field("Groove opening")).toBeVisible();
  await expect(field("Lip thickness")).toHaveCount(0);
  await inspector.getByLabel("Dovetail clearance per flank named fit").selectOption("snug");
  await expect(status).toContainText("0.20 mm per flank");

  await inspector.getByRole("button", { name: "T-slot" }).click();
  await expect(field("Lip thickness")).toBeVisible();
  await expect(field("Groove opening")).toHaveCount(0);
  await inspector.getByLabel("Hardware", { exact: true }).selectOption({ label: "M8 hex bolt head" });
  await expect(status).toContainText("M8 hex bolt head");
  await expect
    .poll(() => Object.fromEntries(new URL(page.url()).searchParams))
    .toMatchObject({ joint: "2", tSlotBolt: "31" });
  await page.reload();
  await expect(status).toContainText("M8 hex bolt head");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("joint-sampler-t-slot-m8-length-50.stl");

  // A bolt head cannot stand in for a nut: the limits stop at the last nut.
  await page.goto("/?model=joint-sampler&unit=mm&joint=4&nut=31");
  await expect(status).toContainText("5/16-18 hex nut");
  expect(errors).toEqual([]);
});
