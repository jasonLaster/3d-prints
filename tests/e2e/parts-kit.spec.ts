import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getHardware, HARDWARE, initCsg, type HardwareFitGaugeModelDefinition } from "../../src/models";
import { subtractAll, withCsg, type Frame } from "../../src/models/csg";
import { createHardwareFitGaugeGeometry, getHardwareFitGaugeSpec } from "../../src/models/hardwareFitGauge";
import { HARDWARE_GROUPS } from "../../src/parts/hardware";
import { hardwarePocket } from "../../src/parts/pockets";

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
