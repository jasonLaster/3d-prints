// Record what every model does in the running app, or compare two recordings.
//
//   node scripts/model-baseline.mjs capture <base-url> <out-dir> [model-id ...]
//   node scripts/model-baseline.mjs compare <dir-a> <dir-b>
//
// For each model and setting it stores exported STL names and SHA-256 hashes,
// the URL the app writes, the URL after a reload, viewer status, menu text and
// every inspector control. Screenshots cover render, assembly and core modes.
// Retired models are added to the catalog in the test browser only.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGES = Number(process.env.BASELINE_PAGES ?? 8);
const RETIRED = [
  "concentric-tube-jig",
  "dining-table",
  "whisperer",
  "hover-dining-table",
  "wave-dining-table",
];
const EXTRA_SETTINGS = {
  "simple-box": ["gridfinityCompatible=1&dividerCount=4&unit=in"],
  "drill-bit-holder": ["bits=1/4,3/8,1/2&unit=in", "bits=3,4,5,6,7,8,9,10,11,12&unit=mm"],
  "router-mortise-jig": ["assemblyView=1&unit=mm", "assemblyView=0.0394&unit=in"],
  "router-tenon-jig": ["activeGuidePair=1&unit=in", "activeGuidePair=1&unit=mm", "assemblyView=1&unit=mm"],
  "miter-sled-bracket": ["bladeSide=1&unit=in", "bladeSide=1&fitClearance=0.2&unit=mm"],
  "keyhole-leveling-tabs": ["variant=1&previewMode=1&unit=in", "variant=8&previewMode=2&unit=mm"],
  "japandi-tray": ["length=200&unit=in", "rotation=30&length=250&unit=mm"],
  "hover-dining-table": [
    "upperBraceWidth=70&xBraceThickness=40&frameOuterCornerRadius=30&unit=mm",
    "endFrameStyle=1&topSupportStyle=1&bottomSupportStyle=1&unit=mm",
    "syncCrossbarDimensions=1&topSupportWidth=3&unit=in",
  ],
  "dining-table": ["legGrooveEnabled=0&levelingFeetEnabled=0&unit=mm"],
  whisperer: ["levelingFeetEnabled=0&unit=in"],
};

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function settingsFor(id, config) {
  const settings = ["unit=in", "unit=mm"];
  // Three repeatable random settings. Values are plain millimeters.
  for (const seed of [11, 29, 47]) {
    const random = seeded(seed + id.length * 97);
    const values = config.parameters.map(({ key, limits, default: initial }) => {
      if (random() < 0.35) return `${key}=${initial}`;
      const steps = Math.floor((limits.max - limits.min) / limits.step);
      const value = limits.min + Math.round(random() * steps) * limits.step;
      return `${key}=${Number(value.toFixed(5))}`;
    });
    settings.push(`${values.join("&")}&unit=mm`);
  }
  return [...settings, ...(EXTRA_SETTINGS[id] ?? [])];
}

// Runs in the page. Downloads are hashed in place instead of written to disk,
// and the 100 ms gap between files of a set is removed.
function instrument() {
  // The STL check and its worker have their own tests and dominate load time.
  if (!location.search.includes("thumbnail")) {
    window.Worker = class { postMessage() {} terminate() {} };
    window.IntersectionObserver = class { observe() {} disconnect() {} };
  }
  // Skip WebGL drawing except inside frames() below. Otherwise every open page
  // draws continuously and they all wait on the GPU.
  let drawing = false;
  for (const name of ["clear", "drawArrays", "drawElements"]) {
    const draw = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...args) {
      if (drawing) draw.apply(this, args);
    };
  }
  window.__frames = async (count) => {
    drawing = true;
    for (let i = 0; i < count; i += 1) await new Promise((done) => requestAnimationFrame(done));
    drawing = false;
  };
  window.addEventListener("error", ({ message }) => { window.__crash ??= message; });
  const blobs = new Map();
  const createObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    const url = createObjectURL(blob);
    blobs.set(url, blob);
    return url;
  };
  window.__downloads = [];
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download || !blobs.has(this.href)) return click.call(this);
    window.__downloads.push({ name: this.download, blob: blobs.get(this.href) });
  };
  const setTimeout = window.setTimeout.bind(window);
  window.setTimeout = (run, delay, ...rest) => setTimeout(run, delay === 100 ? 0 : delay, ...rest);
  window.__takeDownloads = async () => {
    let seen = -1;
    // A button that downloads nothing is recorded as an empty list.
    const giveUp = performance.now() + 10_000;
    while (seen !== window.__downloads.length || (seen === 0 && performance.now() < giveUp)) {
      seen = window.__downloads.length;
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    return Promise.all(window.__downloads.splice(0).map(async ({ name, blob }) => {
      const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
      const sha256 = [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, "0")).join("");
      return { name, bytes: blob.size, sha256 };
    }));
  };
}

async function openModel(page, baseUrl, query) {
  await page.goto(`${baseUrl}/?${query}`, { waitUntil: "commit" });
  await page.waitForFunction(() => window.__crash || document.querySelector(".review-trigger") ||
    document.querySelector(".loading-panel")?.textContent.startsWith("Unknown"));
}

// Some settings make a model throw, which unmounts the app.
const crash = (page) => page.evaluate(() => window.__crash);

const frames = (page, count = 2) => page.evaluate((n) => window.__frames(n), count);

const search = (page) => decodeURIComponent(new URL(page.url()).search);

async function openMenu(page) {
  await page.getByRole("button", { name: "Workspace actions" }).click();
  return page.getByRole("dialog", { name: "Workspace actions" });
}

async function exportAll(page) {
  const menu = await openMenu(page);
  const text = await menu.innerText();
  const buttons = menu.locator(".workspace-menu-group").last().getByRole("button");
  const exports = [];
  for (let index = 0; index < (await buttons.count()); index += 1) {
    const button = buttons.nth(index);
    await button.click();
    exports.push({
      label: (await button.innerText()).trim(),
      files: await page.evaluate(() => window.__takeDownloads()),
    });
  }
  await page.keyboard.press("Escape");
  return { menu: text, exports };
}

function readInspector(page) {
  return page.locator("aside.inspector").evaluate((element) => ({
    text: element.innerText,
    controls: [...element.querySelectorAll("input")].map((input) => {
      const label = input.getAttribute("aria-label") ?? input.labels?.[0]?.innerText ?? input.id;
      return [label, input.type, input.value, input.min, input.max, input.step, input.checked].join("|");
    }).sort(),
  }));
}

// Type a new value into each number field in turn, then step it. This covers
// clamping, rounding and dependent limits. Order is by label, so regrouping the
// inspector does not change the recording.
async function recordEdits(page) {
  const trail = [];
  const collapsed = page.locator(".parameter-group-toggle[aria-expanded=false]");
  while (await collapsed.count()) await collapsed.first().click();
  const labels = await page.locator("aside.inspector .number-row input[aria-label]")
    .evaluateAll((inputs) => inputs.map((input) => input.getAttribute("aria-label")).sort());
  for (const label of labels) {
    const field = page.locator(`aside.inspector input[aria-label=${JSON.stringify(label)}]`);
    if ((await field.count()) !== 1) continue;
    const target = await field.evaluate((input) => {
      const { min, max } = input.parentElement.querySelector("input[type=range]");
      return Number(min) + (Number(max) - Number(min)) * 0.37;
    });
    await field.fill(target.toFixed(4));
    if (await crash(page)) return [...trail, [label, await crash(page)]];
    await field.blur();
    const typed = search(page);
    await field.press("ArrowUp");
    if (await crash(page)) return [...trail, [label, typed, await crash(page)]];
    trail.push([label, typed, search(page)]);
  }
  await page.getByRole("button", { name: "Reset parameters" }).click();
  trail.push(["reset", search(page)]);
  return trail;
}

async function capture(baseUrl, outDir, onlyIds) {
  fs.mkdirSync(path.join(outDir, "shots"), { recursive: true });
  const catalog = JSON.parse(fs.readFileSync(path.join(root, "public/models/index.json"), "utf8"));
  const cataloged = new Set(catalog.models.map(({ id }) => id));
  for (const id of RETIRED) {
    const configUrl = `/models/${id}/model.json`;
    const { name } = JSON.parse(fs.readFileSync(path.join(root, "public", configUrl), "utf8"));
    catalog.models.push({ id, name, configUrl });
  }
  async function withPage(browser, id, record, run) {
    // Only this model is listed, so other thumbnails are not rendered.
    const models = catalog.models.filter((entry) => entry.id === id);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (error) => record.errors.push(error.message.split("\n")[0]));
    page.on("console", (message) => {
      if (message.type() === "error") record.errors.push(message.text().split("\n")[0]);
    });
    await page.addInitScript(instrument);
    await page.route("**/models/index.json", (route) => route.fulfill({ json: { ...catalog, models } }));
    const shoot = async (name) => {
      await frames(page, 3);
      // The STL check finishes at its own pace, so hide its button.
      await page.locator(".scene-panel").screenshot({
        path: path.join(outDir, "shots", `${id}--${name}.png`),
        style: ".review-trigger { visibility: hidden !important; }",
      });
    };
    try {
      await run(page, shoot);
    } finally {
      await context.close();
    }
  }

  const results = {};
  const jobs = [];
  for (const { id, configUrl } of catalog.models) {
    if (onlyIds.length && !onlyIds.includes(id)) continue;
    const config = JSON.parse(fs.readFileSync(path.join(root, "public", configUrl), "utf8"));
    const record = { cataloged: cataloged.has(id), settings: {}, errors: [] };
    results[id] = record;
    const add = (label, run) => jobs.push({ label: `${id} ${label}`, run: (browser) => withPage(browser, id, record, run) });

    for (const [index, setting] of settingsFor(id, config).entries()) {
      record.settings[setting] = null;
      add(`setting ${index}`, async (page, shoot) => {
        await openModel(page, baseUrl, `model=${id}&${setting}`);
        if (await crash(page)) {
          record.settings[setting] = { crash: await crash(page) };
          return;
        }
        const url = search(page);
        const status = await page.getByTestId("viewer-status").innerText();
        const item = { url, status, inspector: await readInspector(page), ...(await exportAll(page)) };
        await shoot(`setting-${index}`);
        await openModel(page, baseUrl, url.slice(1));
        record.settings[setting] = { ...item, reloadedUrl: search(page) };
      });
    }

    for (const unit of ["mm", "in"]) {
      record[`edits-${unit}`] = null;
      add(`edits ${unit}`, async (page) => {
        await openModel(page, baseUrl, `model=${id}&unit=${unit}`);
        record[`edits-${unit}`] = await recordEdits(page);
      });
    }

    Object.assign(record, { savedLink: null, legends: null, modes: null });
    add("link", async (page) => {
      // What a saved link does with the catalog the app really ships.
      await page.unroute("**/models/index.json");
      await openModel(page, baseUrl, `model=${id}`);
      const message = page.locator(".loading-panel");
      record.savedLink = (await message.count()) ? await message.innerText() : "opens";
    });
    add("modes", async (page, shoot) => {
      await openModel(page, baseUrl, `model=${id}&unit=mm`);
      record.legends = await page.locator(".viewer > aside")
        .evaluateAll((items) => items.map((item) => item.innerText));
      const menu = await openMenu(page);
      const overlay = menu.locator(".workspace-rendering-settings .toggle-control");
      const hasOverlay = await overlay.count();
      for (const mode of ["X-Ray", "Wire", "Solid"]) {
        await menu.getByRole("button", { name: mode, exact: true }).click();
        await page.keyboard.press("Escape");
        await shoot(`render-${mode}`);
        await openMenu(page);
      }
      if (hasOverlay) {
        await overlay.click();
        await page.keyboard.press("Escape");
        await shoot("overlay");
        await openMenu(page);
        await overlay.click();
      }
      await page.keyboard.press("Escape");

      // Assembly, setup, preset and core-view buttons.
      const buttons = page.locator(
        "aside.inspector .segmented-control button, aside.inspector .preset-marker-grid button");
      const modes = [];
      for (let index = 0; index < (await buttons.count()); index += 1) {
        await buttons.nth(index).click();
        const name = (await buttons.nth(index).innerText()).replace(/\s+/g, " ");
        modes.push([name, search(page), await page.getByTestId("viewer-status").innerText()]);
        await shoot(`mode-${index}`);
      }
      record.modes = modes;
    });
    add("thumbnail", async (page) => {
      await page.goto(`${baseUrl}/?model=${id}&unit=mm&thumbnail`, { waitUntil: "commit" });
      await page.locator(".workspace-shell").waitFor();
      await page.getByRole("button", { name: "Model Library", exact: true }).click();
      const preview = page.getByTestId(`model-preview-${id}`);
      await preview.scrollIntoViewIfNeeded();
      await page.waitForFunction((key) => ["ready", "error"].includes(document
        .querySelector(`[data-testid="model-preview-${key}"]`)?.dataset.loadState), id);
      await preview.focus();
      await page.evaluate(() => { void window.__frames(30); });
      await page.keyboard.press("+");
      await frames(page, 3);
      await preview.screenshot({ path: path.join(outDir, "shots", `${id}--thumbnail.png`) });
    });
  }

  const failures = [];
  const slow = [];
  await Promise.all(Array.from({ length: Math.min(PAGES, jobs.length) }, async () => {
    // The GPU keeps this off the CPU. Compare recordings made on the same machine.
    const browser = await chromium.launch({
      args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
    });
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const start = Date.now();
      await job.run(browser).catch((error) => failures.push(`${job.label}: ${error.message.split("\n")[0]}`));
      slow.push([Date.now() - start, job.label]);
    }
    await browser.close();
  }));
  // Jobs run in parallel, so keep one sorted copy of each message.
  for (const record of Object.values(results)) record.errors = [...new Set(record.errors)].sort();
  const ordered = Object.fromEntries(Object.entries(results).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(path.join(outDir, "baseline.json"), `${JSON.stringify(ordered, null, 1)}\n`);
  slow.sort(([a], [b]) => b - a);
  console.log(`${slow.length} jobs. Slowest: ${slow.slice(0, 5).map(([ms, label]) => `${label} ${ms} ms`).join(", ")}`);
  if (failures.length) {
    console.error(`${failures.length} failed\n${failures.join("\n")}`);
    process.exitCode = 1;
  }
}

// The order of keys in a link has no meaning.
const sortLink = (value) =>
  typeof value === "string" && value.startsWith("?")
    ? `?${value.slice(1).split("&").sort().join("&")}`
    : value;

function* differences(left, right, trail = "") {
  const [a, b] = [sortLink(left), sortLink(right)];
  if (a === b) return;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      yield* differences(a[key], b[key], `${trail} > ${key}`);
    }
    return;
  }
  yield [trail.slice(3), a, b];
}

function changedPixels(fileA, fileB) {
  const [a, b] = [fs.readFileSync(fileA), fs.readFileSync(fileB)];
  if (a.equals(b)) return 0;
  const [x, y] = [PNG.sync.read(a), PNG.sync.read(b)];
  if (x.width !== y.width || x.height !== y.height) return Infinity;
  let changed = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    if ([0, 1, 2].some((c) => Math.abs(x.data[i + c] - y.data[i + c]) > 24)) changed += 1;
  }
  return changed;
}

function compare(dirA, dirB) {
  const read = (dir) => JSON.parse(fs.readFileSync(path.join(dir, "baseline.json"), "utf8"));
  const [a, b] = [read(dirA), read(dirB)];
  let total = 0;
  for (const id of Object.keys(b)) {
    const files = Object.values(b[id].settings)
      .flatMap((item) => item?.exports ?? []).reduce((sum, item) => sum + item.files.length, 0);
    const found = [...differences(a[id], b[id], ` > ${id}`)];
    total += found.length;
    console.log(`${id}: ${found.length} differences (${files} exported files checked)`);
    for (const [where, before, after] of found.slice(0, 8)) {
      console.log(`  ${where}\n    - ${JSON.stringify(before)}\n    + ${JSON.stringify(after)}`);
    }
  }
  const shots = fs.readdirSync(path.join(dirB, "shots")).sort();
  for (const name of shots) {
    const before = path.join(dirA, "shots", name);
    const changed = fs.existsSync(before) ? changedPixels(before, path.join(dirB, "shots", name)) : Infinity;
    if (changed > 20) {
      total += 1;
      console.log(`shot ${name}: ${changed} pixels differ`);
    }
  }
  console.log(`${shots.length} screenshots. ${total || "No"} differences`);
  process.exitCode = total ? 1 : 0;
}

const [command, ...args] = process.argv.slice(2);
if (command === "capture") await capture(args[0].replace(/\/$/, ""), args[1], args.slice(2));
else if (command === "compare") compare(args[0], args[1]);
else throw Error("Use: capture <base-url> <out-dir> [model-id ...] | compare <dir-a> <dir-b>");
