import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ModelConfig } from "../../src/models/definition";
import { openParams } from "../../src/models/parameters";
import {
  findDefinitionByModelId,
  getPrintDefinition,
  listRegisteredModels,
  PRINT_REGISTRY,
} from "../../src/models/registry";
import { getDefaultParams } from "../../src/models/shared";
import { describeListing, findStaleImages } from "../../scripts/images/listing.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const readConfig = (configUrl: string): ModelConfig => readJson(`public${configUrl}`);

const libraryConfigs = () => listRegisteredModels().map(({ configUrl }) => readConfig(configUrl));
const allConfigs = () => [
  ...libraryConfigs(),
  ...PRINT_REGISTRY.flatMap(({ retired = [] }) => retired).map((id) =>
    readConfig(`/models/${id}/model.json`),
  ),
];

test("the catalog matches the registry (run npm run catalog)", () => {
  const expected = listRegisteredModels().map(({ id, configUrl }) => ({
    id,
    name: readConfig(configUrl).name,
    configUrl,
    ...describeListing({ id, name: readConfig(configUrl).name, configUrl }),
  }));
  expect(readJson("public/models/index.json")).toEqual({ version: 1, models: expected });
});

test("every library model has a purpose, a tagline and current images", () => {
  for (const entry of listRegisteredModels()) {
    // `npm run images -- <id>` makes these. Photos need a person to look at them.
    expect(findStaleImages(entry), `${entry.id} images to make again`).toEqual([]);
    const { images, tagline } = describeListing({ ...entry, name: entry.id });
    expect(tagline, entry.id).toMatch(/^.{10,70}\.$/);
    expect(images.filter(({ kind }) => kind === "photo").length, entry.id).toBeGreaterThanOrEqual(2);
    expect(images.filter(({ kind }) => kind === "render").length, entry.id).toBeGreaterThanOrEqual(3);
  }
});

test("every config belongs to its registered definition", () => {
  for (const config of allConfigs()) {
    expect(getPrintDefinition(config), config.id).toBe(findDefinitionByModelId(config.id));
  }
  const viewers = PRINT_REGISTRY.map(({ definition }) => definition.viewer);
  expect(new Set(viewers).size).toBe(viewers.length);
});

test("every config parameter declares its kind, and no declared key is unused", () => {
  const used = new Map<string, Set<string>>();
  for (const config of allConfigs()) {
    const { parameters, viewer } = getPrintDefinition(config);
    const keys = config.parameters.map(({ key }) => key);
    expect(keys.filter((key) => !parameters[key]), `${config.id} keys without a kind`).toEqual([]);
    for (const { key, limits } of config.parameters) {
      const spec = parameters[key];
      if (spec.kind !== "choice") continue;
      for (const { value } of spec.options) {
        expect(value, `${config.id} ${key}`).toBeGreaterThanOrEqual(limits.min);
        expect(value, `${config.id} ${key}`).toBeLessThanOrEqual(limits.max);
      }
    }
    used.set(viewer, new Set([...(used.get(viewer) ?? []), ...keys]));
  }
  for (const { definition } of PRINT_REGISTRY) {
    const unused = Object.keys(definition.parameters).filter(
      (key) => !used.get(definition.viewer)?.has(key),
    );
    expect(unused, `${definition.viewer} keys that no config has`).toEqual([]);
  }
});

test("default settings are already within their dependent limits", () => {
  for (const config of libraryConfigs()) {
    const defaults = getDefaultParams(config);
    expect(openParams(getPrintDefinition(config), config, defaults), config.id).toEqual(defaults);
  }
});

test("a new model needs only its own files and one registry entry", async ({ page }) => {
  // The fixture is added the way a person would add it: one line in registry.ts.
  // Playwright makes that edit on the way to the browser.
  await page.route("**/src/models/registry.ts*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const marker = "export const PRINT_REGISTRY = [";
    expect(source).toContain(marker);
    await route.fulfill({
      response,
      body: `import { spacer } from "/tests/fixtures/spacer/spacer.ts";\n${source.replace(
        marker,
        `${marker}\n  { definition: spacer, models: ["spacer"] },`,
      )}`,
    });
  });
  await page.route("**/models/index.json", (route) =>
    route.fulfill({
      json: {
        version: 1,
        models: [{ id: "spacer", name: "Spacer", configUrl: "/models/spacer/model.json" }],
      },
    }),
  );
  await page.route("**/models/spacer/model.json", (route) =>
    route.fulfill({ json: readJson("tests/fixtures/spacer/model.json") }),
  );

  // The bore must leave a 1.2 mm wall: 20 - 2 x 1.2 = 17.6.
  await page.goto("/?model=spacer&unit=mm&boreDiameter=40&layers=30");
  const inspector = page.getByRole("complementary", { name: "Parameters and audit" });
  await expect(inspector.getByRole("textbox", { name: "Bore diameter in millimeters" })).toHaveValue("17.6");
  await expect(inspector.getByRole("heading", { name: "Size" })).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("Height 6.0 mm");
  await expect(inspector.getByText("Wall thickness")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Spacer" })).toHaveAttribute("aria-current", "page");

  await inspector.getByRole("button", { name: "Hexagon" }).click();
  await inspector.getByRole("textbox", { name: "Bore diameter in millimeters" }).fill("8");
  await inspector.getByRole("textbox", { name: "Bore diameter in millimeters" }).press("Enter");
  await expect
    .poll(() => Object.fromEntries(new URL(page.url()).searchParams))
    .toMatchObject({ shape: "1", boreDiameter: "8", layers: "30", outerDiameter: "20" });

  await page.getByRole("button", { name: "Workspace actions" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("spacer-20x8.stl");
  expect(fs.statSync(await download.path()).size).toBeGreaterThan(1000);
});
