import { readFileSync } from "node:fs";
import { unzipSync } from "three/examples/jsm/libs/fflate.module.js";
import { expect, test } from "@playwright/test";

type Entry = { id: string; name: string; purpose: string; clip?: { url: string }; images: { kind: string; caption: string }[] };
const readJson = (file: string) => JSON.parse(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"));
const models: Entry[] = readJson("public/models/index.json").models;
const purposes: { key: string; name: string }[] = readJson("src/library/purposes.json");

test("the landing page shows every model once, with its picture, under its purpose", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (request) => scripts.push(request.url()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "3D Prints" })).toBeVisible();
  const main = page.getByRole("main");
  for (const { key, name } of purposes) {
    const group = main.getByRole("region", { name });
    const expected = models.filter(({ purpose }) => purpose === key).map((model) => model.name).sort();
    const shown = await group.getByRole("heading", { level: 3 }).allTextContents();
    expect(shown.sort(), name).toEqual(expected);
  }
  for (const image of await main.getByRole("img").all()) {
    // Playwright's own scrolling waits for an element to hold still, and photos drift.
    await image.evaluate((element) => element.scrollIntoView());
    await expect(image).not.toHaveJSProperty("naturalWidth", 0);
  }
  await expect(main.getByRole("img")).toHaveCount(models.length);
  expect(scripts.filter((url) => /\/App\.tsx|three\.module|manifold/.test(url)), "editor code").toEqual([]);
});

test("cards move only on screen, and never for people who ask for less motion", async ({ page }) => {
  const clips: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(".mp4")) clips.push(request.url());
  });
  const card = (name: string) => page.getByRole("main").getByRole("link", { name: new RegExp(`^.*${name}`) });
  const tray = card("Japandi Tray").locator("video");
  const transform = () => card("Simple Box").getByRole("img").evaluate((image) => getComputedStyle(image).transform);
  const paused = () => tray.evaluate((video: HTMLVideoElement) => video.paused);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await tray.scrollIntoViewIfNeeded();
  await card("Simple Box").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect(await paused()).toBe(true);
  expect(await transform()).toBe("none");
  expect(clips).toEqual([]);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(paused).toBe(false);
  const before = await transform();
  await expect.poll(transform).not.toBe(before);
  // Only what is on screen loads and plays.
  expect(new Set(clips).size).toBeLessThan(models.filter(({ clip }) => clip).length);
  await card("Joint Sampler").scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(true);
});

test("search narrows the sidebar and the cards together", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("/");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.keyboard.type("router tenon");
  await expect(page.getByRole("main").getByRole("heading", { level: 3 })).toHaveText(["Handheld Router Tenon Jig"]);
  await expect(page.getByRole("navigation").getByRole("listitem")).toHaveCount(1);
  await page.getByRole("searchbox").fill("zzz");
  await expect(page.getByRole("main").getByText("No models match that search.")).toBeVisible();
});

test("a card leads to the model page, the editor, and back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: /Japandi Tray/ }).click();
  await expect(page).toHaveURL(/\/m\/japandi-tray$/);
  await expect(page.getByRole("heading", { level: 1, name: "Japandi Tray" })).toBeVisible();
  await page.getByRole("link", { name: "Customize dimensions" }).click();
  await expect(page.getByLabel("Tray length in inches")).toBeVisible();
  await expect(page).toHaveURL(/\?model=japandi-tray/);
  await page.goBack();
  await expect(page.getByRole("link", { name: "Customize dimensions" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "3D Prints" })).toBeVisible();
});

test("a model page shows its gallery and an interactive 3D view", async ({ page }) => {
  await page.goto("/m/simple-box");
  const entry = models.find(({ id }) => id === "simple-box")!;
  const views = page.getByRole("group", { name: "Views of Simple Box" });
  for (const { caption, kind } of entry.images) {
    await views.getByRole("button", { name: `Show ${caption}` }).click();
    await expect(page.locator(".gallery-stage img")).not.toHaveJSProperty("naturalWidth", 0);
    await expect(page.locator(".gallery-caption")).toHaveText(
      `${caption} — ${kind === "photo" ? "AI-generated scene" : "Blender render"}`,
    );
  }
  await views.getByRole("button", { name: "3D View" }).click();
  const viewer = page.getByTestId("model-preview-simple-box");
  await expect(viewer).toHaveAttribute("data-load-state", "ready", { timeout: 20_000 });
  const before = await viewer.screenshot();
  await viewer.focus();
  await viewer.press("ArrowRight");
  expect((await viewer.screenshot()).equals(before)).toBe(false);
  // This one does not fit the printer, so there is no project and no estimate.
  await expect(page.getByText("Print time")).toHaveCount(0);
  await page.getByRole("button", { name: "Download", exact: true }).click();
  await expect(page.getByRole("link", { name: /3MF/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /STL file/ })).toBeVisible();
});

test("a model page downloads the project and every part", async ({ page }) => {
  await page.goto("/m/push-stick-set");
  await expect(page.getByText("7 h 51 min")).toBeVisible();
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const [project] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: /Ready-to-slice 3MF/ }).click(),
  ]);
  expect(project.suggestedFilename()).toBe("push-stick-set.3mf");
  const [zip] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /All STL files/ }).click(),
  ]);
  const config = readJson("public/models/push-stick-set/model.json");
  const packed = unzipSync(new Uint8Array(readFileSync(await zip.path())));
  expect(Object.keys(packed).sort()).toEqual(config.parts.map((part: { fileName: string }) => part.fileName).sort());
  for (const { fileName, url } of config.parts) {
    expect(Buffer.from(packed[fileName]).equals(readFileSync(new URL(`../../public${url}`, import.meta.url)))).toBe(true);
  }
});

test("the theme choice lasts, and System follows the device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.getByRole("radio", { name: "System" })).toBeChecked();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("radio", { name: "Light" }).check();
  await page.reload();
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("pages fit a phone, with the index behind a button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/m/push-stick-set"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    expect(await page.locator(".library-page").evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  }
  await expect(page.getByRole("searchbox")).toBeHidden();
  await page.getByRole("button", { name: "Browse" }).click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  await page.getByRole("link", { name: "Joint Sampler" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Joint Sampler" })).toBeInViewport();
  await expect(page.getByRole("searchbox")).toBeHidden();
});

test("an unknown model page says so and leads back", async ({ page }) => {
  await page.goto("/m/missing");
  await expect(page.getByRole("heading", { name: "Model not found" })).toBeVisible();
  await page.getByRole("link", { name: "See all models" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "3D Prints" })).toBeVisible();
});
