import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { buildParts, defaultParams, loadCatalog } from "../../scripts/slice/parts.mjs";
import { createServer, parseRequest } from "../../scripts/slice/server.mjs";
import { flattenPreset } from "../../scripts/slice/studio.mjs";

// None of these need Bambu Studio, so they also run in CI.
const catalog = loadCatalog();
const entryFor = (id: string) => catalog.find((entry: { id: string }) => entry.id === id)!;
const reportFor = (id: string) =>
  JSON.parse(fs.readFileSync(path.join(entryFor(id).dir, "slice.json"), "utf8"));
const estimate = "Print estimate";

test("presets merge parent, then include templates, then their own values", () => {
  const presets = new Map(Object.entries({
    base: { name: "base", speed: "1", gcode: "", keep: "base" },
    start: { name: "start", gcode: "G28", speed: "2" },
    printer: { name: "printer", inherits: "base", include: ["start"], speed: "3" },
  }));
  expect(flattenPreset("machine", "printer", presets)).toEqual({
    name: "printer", speed: "3", gcode: "G28", keep: "base", from: "system",
  });
  presets.delete("start");
  expect(() => flattenPreset("machine", "printer", presets)).toThrow(/missing template/);
});

for (const { id, dir, model } of catalog) {
  test(`${id} has a consistent saved slice and project`, () => {
    const report = reportFor(id);
    expect(report.modelId).toBe(id);
    expect(Object.keys(report.params).sort()).toEqual(Object.keys(defaultParams(model)).sort());
    if (!report.projectFile) {
      expect(report.plates).toEqual([]);
      expect(report.warnings[0].code).toBe("does_not_fit");
      return;
    }
    expect(report.seconds).toBeGreaterThan(0);
    expect(report.grams).toBeGreaterThan(0);
    const config = JSON.parse(execFileSync("unzip", [
      "-p", path.join(dir, report.projectFile), "Metadata/project_settings.config",
    ], { encoding: "utf8", maxBuffer: 1e8 }));
    expect(config.printer_settings_id).toBe("Bambu Lab P2S 0.4 nozzle");
    expect(config.wall_loops).toBe(String(report.settings.walls));
    expect(config.sparse_infill_density).toBe(`${report.settings.infillPercent}%`);
    expect(config.enable_support).toBe(report.settings.supports ? "1" : "0");
    expect(config.curr_bed_type).toBe(report.settings.bed.name);
    // Studio drops project overrides that are not listed here. Its own preset has 2 walls and 15% infill.
    const overrides = (config.different_settings_to_system[0] ?? "").split(";");
    expect(overrides.includes("wall_loops")).toBe(report.settings.walls !== 2);
    expect(overrides.includes("sparse_infill_density")).toBe(report.settings.infillPercent !== 15);
    // Lost when a preset's include templates are skipped.
    expect(config.machine_start_gcode).toContain("P2S start gcode");
  });
}

function measure(bytes: Buffer) {
  const geometry = new STLLoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const p = geometry.getAttribute("position").array;
  let volume = 0;
  for (let i = 0; i < p.length; i += 9) {
    volume += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) -
      p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) +
      p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
  }
  return { triangles: p.length / 9, size: max.clone().sub(min).toArray(), volume };
}

for (const id of [
  "paper-towel-holder", "japandi-tray", "simple-box", "pipe-clamp-bed",
  "keyhole-leveling-tabs", "miter-sled-bracket", "bandsaw-sled",
]) {
  test(`${id} is sliced from the same mesh the app exports`, async ({ page }) => {
    await page.goto(`/?model=${id}`);
    await expect(page.getByRole("button", { name: /^Review STL/ })).toBeVisible();
    await page.getByRole("button", { name: "Workspace actions" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Export/ }).first().click(),
    ]);
    const app = measure(fs.readFileSync(await download.path()));
    const { model } = entryFor(id);
    const [part] = await buildParts(model, defaultParams(model));
    const sliced = measure(part.stl);
    expect(sliced.triangles).toBe(app.triangles);
    expect(sliced.volume / app.volume).toBeCloseTo(1, 3);
    sliced.size.forEach((size, axis) => expect(size).toBeCloseTo(app.size[axis], 2));
  });
}

test("shows the saved estimate until a parameter changes", async ({ page }) => {
  await page.goto("/?model=metric-nut-knob&unit=mm");
  const panel = page.getByRole("region", { name: estimate });
  const report = reportFor("metric-nut-knob");
  await expect(panel).toContainText(`${Math.round(report.seconds / 60)} min`);
  await expect(panel).toContainText(report.warnings[0].message);
  await expect(panel.getByRole("link")).toHaveAttribute(
    "href", "/models/metric-nut-knob/metric-nut-knob.3mf");
  await expect(panel.getByRole("status")).toHaveCount(0);
  await page.getByLabel("Handle tip diameter in millimeters").fill("30");
  await expect(panel.getByRole("status")).toContainText("default parameters only");
  await expect(panel.getByRole("link")).toContainText("(default parameters)");
});

for (const { id } of catalog) {
  test(`${id} does not open already marked as changed`, async ({ page }) => {
    await page.goto(`/?model=${id}`);
    const panel = page.getByRole("region", { name: estimate });
    await expect(panel.locator(".slice-total")).toBeVisible();
    await expect(panel.getByRole("status")).toHaveCount(0);
  });
}

test("a reloaded link in inches still counts as the default parameters", async ({ page }) => {
  await page.goto("/?model=door-lock-adapter&unit=in");
  const panel = page.getByRole("region", { name: estimate });
  await expect(panel.locator(".slice-total")).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.has("tubeLength")).toBe(true);
  await page.reload();
  await expect(panel.locator(".slice-total")).toBeVisible();
  await expect(panel.getByRole("status")).toHaveCount(0);
});

test("explains a model that is too large for the printer", async ({ page }) => {
  await page.goto("/?model=simple-box");
  const panel = page.getByRole("region", { name: estimate });
  await expect(panel).toContainText("Does not fit the printer");
  await expect(panel.getByRole("link")).toHaveCount(0);
});

test("slices current parameters through the local helper", async ({ page }) => {
  let sent: { modelId: string; params: Record<string, number> } | undefined;
  await page.route("http://127.0.0.1:5199/slice", async route => {
    sent = route.request().postDataJSON();
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { ...reportFor("metric-nut-knob"), params: sent!.params, seconds: 7200, grams: 42,
        projectFile: "artifacts/slice/metric-nut-knob-current.3mf" },
    });
  });
  await page.goto("/?model=metric-nut-knob&unit=mm");
  const panel = page.getByRole("region", { name: estimate });
  await page.getByLabel("Handle tip diameter in millimeters").fill("30");
  await panel.getByRole("button", { name: "Slice current parameters" }).click();
  await expect(panel).toContainText("2 h 0 min");
  await expect(panel).toContainText("42 g");
  await expect(panel.getByRole("status")).toHaveCount(0);
  expect(sent?.modelId).toBe("metric-nut-knob");
  expect(sent?.params.knobDiameter).toBe(30);
  await page.unroute("http://127.0.0.1:5199/slice");
  await page.route("http://127.0.0.1:5199/slice", route => route.abort());
  await panel.getByRole("button", { name: "Slice current parameters" }).click();
  await expect(panel.getByRole("alert")).toContainText("npm run slice:server");
});

test("helper accepts only known models and in-range numbers", async () => {
  const params = defaultParams(entryFor("metric-nut-knob").model);
  const request = (body: unknown) => parseRequest(JSON.stringify(body));
  await expect(request({ modelId: "metric-nut-knob", params })).resolves.toMatchObject({ params });
  await expect(request({ modelId: "../../etc", params })).rejects.toThrow("Unknown model");
  await expect(request({ modelId: "metric-nut-knob" })).rejects.toThrow("Missing parameters");
  await expect(request({ modelId: "metric-nut-knob", params: { ...params, outputdir: 1 } }))
    .rejects.toThrow("Unknown parameter");
  await expect(request({ modelId: "metric-nut-knob", params: { ...params, knobDiameter: "--help" } }))
    .rejects.toThrow("Invalid value");
  await expect(request({ modelId: "metric-nut-knob", params: { ...params, knobDiameter: 1e6 } }))
    .rejects.toThrow("out of range");
});

test("helper refuses other origins", async () => {
  let runs = 0;
  const server = createServer({ origins: ["http://app.test"], slice: async () => ({ runs: ++runs }) });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/slice`;
  const body = JSON.stringify({
    modelId: "metric-nut-knob", params: defaultParams(entryFor("metric-nut-knob").model),
  });
  const post = (headers: Record<string, string>) => fetch(url, { method: "POST", headers, body });
  try {
    expect((await post({})).status).toBe(403);
    expect((await post({ origin: "https://evil.test" })).status).toBe(403);
    expect(runs).toBe(0);
    const allowed = await post({ origin: "http://app.test" });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("http://app.test");
    expect(runs).toBe(1);
  } finally {
    server.close();
  }
});
