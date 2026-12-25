import { expect, test, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import { readFile } from "node:fs/promises";
import { Vector3, type BufferGeometry } from "three";
import { legCenters, stoolGeometry } from "../../src/puzzle-stool/geometry";
import { layout } from "../../src/puzzle-stool/letters";
import {
  contents,
  designQuery,
  fromQuery,
  minimumWidth,
  money,
  nora,
  original,
  parts,
  price,
  readBag,
  readDesign,
  rename,
  sameDesign,
  size,
} from "../../src/puzzle-stool/product";

function inspect(geometry: BufferGeometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeBoundingBox();
  const pos = g.getAttribute("position");
  const edges = new Map<string, { count: number; balance: number }>();
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  let degenerate = 0;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const vertices = [a, b, c].map((v) =>
      v
        .toArray()
        .map((n) => n.toFixed(6))
        .join(","),
    );
    if (!(b.sub(a).cross(c.sub(a)).length() > 1e-12)) degenerate++;
    for (let j = 0; j < 3; j++) {
      const start = vertices[j],
        end = vertices[(j + 1) % 3];
      const id = start < end ? start + "|" + end : end + "|" + start;
      const edge = edges.get(id) ?? { count: 0, balance: 0 };
      edge.count++;
      edge.balance += start < end ? 1 : -1;
      edges.set(id, edge);
    }
  }
  expect(degenerate).toBe(0);
  expect([...edges.values()].filter(({ count, balance }) => count !== 2 || balance !== 0)).toHaveLength(
    0,
  );
  return g.boundingBox!;
}

test("new designs start at seven inches with the same seat thickness", () => {
  expect(size(original)).toBe("13″ × 9″ × 7″");
  const model = stoolGeometry(original);
  const seat = inspect(model.top);
  expect(seat.min.z).toBe(5.5);
  expect(seat.max.z).toBe(7);
  expect(inspect(model.leg).getSize(new Vector3()).toArray()).toEqual([1.25, 1.25, 7]);
  expect(inspect(model.wedge).max.z).toBe(7);
});

test("Lee’s dimensions, independent pieces, sockets and half-inch thumb wells match the jig", () => {
  const d = { ...original, height: 7.75 };
  expect(fromQuery(designQuery(d))).toEqual(d);
  expect(size(d)).toBe("13″ × 9″ × 7¾″");
  expect(legCenters(d)).toHaveLength(4);
  const model = stoolGeometry(d);
  const box = inspect(model.top);
  expect(box.getSize(new Vector3()).toArray()).toEqual([13, 9, 1.5]);
  expect(box.min.z).toBe(6.25);
  expect(inspect(model.leg).getSize(new Vector3()).toArray()).toEqual([1.25, 1.25, 7.75]);
  const wedge = inspect(model.wedge);
  expect(wedge.getSize(new Vector3()).toArray()).toEqual([
    parts.wedgeWidth,
    2 * parts.legRadius,
    parts.wedgeDepth,
  ]);
  expect(wedge.max.z).toBe(d.height);
  expect(model.inserts).toHaveLength(3);
  model.inserts.forEach((g, i) => {
    const bb = inspect(g);
    expect(bb.getSize(new Vector3()).toArray()).toEqual([2, 3.25, 0.75]);
    expect(bb.getCenter(new Vector3()).x).toBe(3 * (i - 1));
    expect(bb.max.z).toBe(d.height);
    expect(bb.min.z).toBe(d.height - 0.75);
  });
  for (const l of layout(d)) {
    const low = Math.min(...l.pocket[0].map(([, y]) => y));
    expect(l.thumb[1] - low).toBeCloseTo(0.5, 4);
    expect(-l.height / 2 - l.thumb[1]).toBeCloseTo(0.0379, 4);
  }
});

test("every letter forms a closed insert, including counters, at the minimum nine-letter width", () => {
  for (const name of ["ABCDEFGHI", "JKLMNOPQR", "STUVWXYZA"]) {
    const d = rename({ ...original, depth: 8.5, height: 5.5 }, name);
    expect(d.length).toBe(minimumWidth(name.length));
    const geometry = stoolGeometry(d);
    inspect(geometry.top);
    geometry.inserts.forEach(inspect);
    let lastRight = -d.length / 2;
    layout(d).forEach(({ insert, pocket }, i) => {
      const char = name[i];
      const rings = char === "B" ? 3 : "ADOPQR".includes(char) ? 2 : 1;
      expect(insert).toHaveLength(rings);
      expect(pocket).toHaveLength(rings);
      const xs = pocket[0].map(([x]) => x);
      const left = Math.min(...xs),
        right = Math.max(...xs);
      expect(left - lastRight).toBeGreaterThan(0.05);
      expect(
        Math.max(-left, right) + parts.inset + parts.legRadius + parts.socketGap + 0.125,
      ).toBeLessThan(d.length / 2);
      lastRight = right;
    });
  }
});

test("each well is centered under a solid foot at full and reduced sizes", () => {
  for (const char of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    for (const count of [1, 9]) {
      const name = char.repeat(count);
      const { insert, thumb, width, height } = layout({ name, length: minimumWidth(count) })[0];
      // Sample just above the baseline, away from the well calculation's slice.
      // A centered finger has wood to lift on both sides of its centerline.
      const y = -height / 2 + width * 0.025;
      for (const x of [thumb[0] - width * 0.05, thumb[0] + width * 0.05]) {
        let inside = false;
        for (const loop of insert) {
          loop.forEach(([ax, ay], i) => {
            const [bx, by] = loop[(i + 1) % loop.length];
            if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
          });
        }
        expect(inside, char + " at width " + width).toBe(true);
      }
    }
  }
});

test("curved strokes remain closed after rounding at intermediate seat widths", () => {
  // At these sizes overlapping stroke caps used to fold back on themselves.
  const cases: [string, number[]][] = [
    ["DEB", [11.25, 12.25]],
    ["BRADY", [13.75, 16.25]],
    ["DEBBIE", [15.75, 16.5, 17.75]],
    ["BRANDON", [17.5, 20, 20.25]],
  ];
  for (const [name, widths] of cases) {
    for (const length of widths) {
      const d = rename({ ...original, length }, name);
      expect(d.length).toBe(length);
      const { top, inserts } = stoolGeometry(d);
      inspect(top);
      inserts.forEach(inspect);
    }
  }
});

test("bag and URL data preserve choices and never supply their own price", () => {
  const d = { ...nora, mallet: false, brushes: false };
  expect(fromQuery(designQuery(d))).toEqual(d);
  expect(readDesign({ ...d, price: 1 })).toEqual(d);
  const legacy = new URLSearchParams(designQuery(d));
  legacy.delete("wedge");
  expect(fromQuery(legacy.toString())).toEqual(d);
  expect(fromQuery(legacy.toString() + "&wedge=unknown")).toBeNull();
  const { wedge, format, ...oldDesign } = d;
  expect(format).toBe("kit");
  expect(readBag([{ design: oldDesign, count: 1 }])).toEqual([{ design: d, count: 1 }]);
  expect(wedge).toBe("maple");
  expect(price(original)).toBe(195);
  expect(price({ ...original, mallet: false, brushes: false })).toBe(175);
  expect(price(d)).toBe(180);
  expect(contents(d)).toContain("Clay paint");
  expect(contents(d)).not.toContain("Wooden mallet");
  expect(readBag([{ design: d, count: -1 }, null, { design: d, count: 2 }])).toEqual([
    { design: d, count: 2 },
  ]);
  for (const change of [
    { format: "wholesale" },
    { name: "ÉRIC" },
    { name: "" },
    { letters: ["rose"] },
    { top: "constructor" },
    { height: 99 },
    { length: 11 },
    { depth: 9.1 },
    { mallet: 1 },
  ])
    expect(readDesign({ ...d, ...change })).toBeNull();
  expect(fromQuery(designQuery(d).replace("clay", "no-such-color"))).toBeNull();
});

test("pre-made is 25% above the complete design, independent of DIY tool choices", () => {
  const ready = { ...original, format: "premade" as const };
  expect(price(ready)).toBe(243.75);
  expect(money(price(ready) * 2)).toBe("$487.50");
  for (const kit of [
    original,
    nora,
    {
      ...nora,
      length: 21,
      depth: 12,
      top: "walnut" as const,
      legs: "oak" as const,
      finish: "honey" as const,
    },
  ]) {
    const stool = { ...kit, format: "premade" as const };
    expect(price(stool)).toBe(price(kit) * 1.25);
    expect(price({ ...stool, mallet: false, brushes: false })).toBe(price(stool));
    expect(sameDesign(stool, kit)).toBe(false);
    expect(sameDesign(stool, { ...stool, mallet: false })).toBe(true);
    expect(fromQuery(designQuery(stool))).toEqual(stool);
    expect(contents(stool).join(" ")).not.toMatch(/mallet|brush|sandpaper|glue|cloth/i);
  }
  expect(fromQuery(designQuery(ready) + "&tools=mallet")).toBeNull();
  expect(fromQuery(designQuery(original) + "&format=other")).toBeNull();
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("tab", { name });
const nameInput = (page: Page) => page.getByLabel("Name on stool");
async function openShop(page: Page) {
  await page.goto("/puzzle-stool/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Puzzle Stool");
  await page.evaluate(() => document.fonts.ready);
}
async function renderedWood(page: Page) {
  const shot = PNG.sync.read(await page.locator("canvas").screenshot());
  let wood = 0;
  for (let i = 0; i < shot.data.length; i += 4) {
    const [r, g, b] = shot.data.subarray(i, i + 3);
    if (r > 100 && r > g + 13 && g > b + 10) wood++;
  }
  return wood / (shot.width * shot.height);
}

test("the image gallery, example palette, expanded view and 3D controls work", async ({ page }) => {
  test.setTimeout(60000);
  const failures: Error[] = [];
  page.on("pageerror", (e) => failures.push(e));
  await openShop(page);
  await button(page, "Previous photo").click();
  await expect(page.locator(".main-photo")).toHaveAttribute("alt", /pre-cut/);
  await button(page, "Expand view").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await button(page, "Next photo").click();
  await expect(page.locator(".main-photo")).toHaveAttribute("alt", /sycamore/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: /Nora’s maple/ }).click();
  await button(page, "Try these colors").click();
  await expect(nameInput(page)).toHaveValue("LEE");
  await expect(page.getByText("Mixed", { exact: true })).toBeVisible();
  await expect.poll(() => renderedWood(page), { timeout: 15000 }).toBeGreaterThan(0.12);
  const canvas = page.locator("canvas");
  const before = await canvas.screenshot();
  await button(page, "Lift letters").click();
  await expect(button(page, "Fit letters")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => !(await canvas.screenshot()).equals(before)).toBe(true);
  await button(page, "Fit letters").click();
  await button(page, "Top view").click();
  await expect(button(page, "Perspective view")).toBeVisible();
  // The middle arm of the first E is directly under the center of this top view.
  await canvas.click();
  await expect(button(page, "Fit letters")).toBeVisible();
  await button(page, "Expand view").click();
  await expect(page.getByRole("dialog").locator("canvas")).toBeVisible();
  await expect(button(page, "Fit letters")).toBeVisible();
  await expect(button(page, "Perspective view")).toBeVisible();
  await button(page, "Close full view").click();
  await expect(button(page, "Fit letters")).toBeVisible();
  await button(page, "Fit letters").click();
  await button(page, "Zoom in").click();
  await button(page, "Zoom out").click();
  await button(page, "Reset view").click();
  await canvas.press("ArrowRight");
  await button(page, "Photos").click();
  await expect(page.locator(".main-photo")).toHaveAttribute("alt", /Nora/);
  expect(failures).toEqual([]);
});

test("an edited design round trips through saved designs, sharing, kit contents and the bag", async ({
  page,
}) => {
  test.setTimeout(75000);
  await openShop(page);
  await button(page, "Mix colors").click();
  await button(page, "Letter 3, E").click();
  await button(page, "Sage").click();
  await button(page, "Done").click();
  await button(page, "Seat wood").click();
  await button(page, "White oak").click();
  await button(page, "Size").click();
  await button(page, "Increase height").click();
  await page.getByLabel("Depth", { exact: true }).selectOption("10");
  await page.getByLabel("Width", { exact: true }).selectOption("15");
  await button(page, "Legs & wedges").click();
  await button(page, "Maple").click();
  await button(page, "Cherry wedges").click();
  await expect(button(page, "Cherry wedges")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Maple")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Finish").click();
  await page.getByLabel("Wood finish").selectOption("honey");
  await button(page, "Paint").click();
  await tab(page, "Kit options").click();
  await page
    .getByText("Wooden mallet", { exact: false })
    .filter({ has: page.getByRole("checkbox") })
    .click();
  await expect(page.locator("#kit")).toContainText("1 CNC-cut white oak top, 15″ × 10″");
  await expect(page.locator("#kit")).toContainText("4 maple legs, 4 cherry wedges and 4 felt pads");
  await expect(page.locator("#kit")).not.toContainText("Wooden mallet");
  await expect(page.locator(".price")).toHaveText("$210");
  await button(page, "Save design").click();
  await button(page, "Share design").click();
  const link = await page.getByLabel("Design link").inputValue();
  const download = page.waitForEvent("download");
  await button(page, "Download design image").click();
  const png = await download;
  expect(png.suggestedFilename()).toBe("lee-puzzle-stool.png");
  const picture = PNG.sync.read(await readFile(await png.path()));
  expect(picture.width).toBe(1440);
  expect(picture.height).toBeGreaterThan(1300);
  const swatch = (Math.round(picture.height / 2) * picture.width + 300) * 4;
  expect(picture.data[swatch] - picture.data[swatch + 2]).toBeGreaterThan(35);
  expect(fromQuery(new URL(link).search)).toEqual({
    ...original,
    length: 15,
    depth: 10,
    height: 7.25,
    top: "oak",
    legs: "maple",
    wedge: "cherry",
    medium: "paint",
    letters: ["blue", "blue", "sage"],
    finish: "honey",
    mallet: false,
  });
  await page.keyboard.press("Escape");
  await button(page, "Reset design").click();
  await button(page, "Saved designs").click();
  await button(page, "Open design").click();
  await page.getByRole("button", { name: /Add to bag/ }).click();
  await button(page, "Increase quantity").click();
  await expect(page.locator(".panel-total")).toHaveText("Subtotal$420");
  await button(page, "Edit").click();
  await nameInput(page).fill("amy");
  await page.getByRole("button", { name: /Update bag/ }).click();
  await button(page, "Review your kit").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("Amy’s Puzzle Stool");
  await expect(sheet).toContainText("Quantity 2");
  await expect(sheet).toContainText("4 cherry wedges");
  await expect(sheet).toContainText("Sage paint");
  await expect(sheet).toContainText("Y · Sage");
  await expect(sheet).toContainText("Honey stain");
  await expect(sheet).toContainText("Two paintbrushes");
  await expect(sheet).not.toContainText("Wooden mallet");
  await expect(sheet.locator("input")).toHaveCount(0);
  await expect(button(page, "Print or save kit sheet")).toBeVisible();
  await page.goto(link);
  await expect(nameInput(page)).toHaveValue("LEE");
  await expect(page.locator(".model-size")).toContainText("15″ × 10″ × 7¼″");
  await button(page, "Shopping bag, 2 items").click();
  await expect(page.getByRole("dialog")).toContainText("Amy’s Puzzle Stool");
  await button(page, "Remove AMY from bag").click();
  await expect(page.getByRole("dialog")).toContainText("Your bag is empty");
});

test("typing replaces the example and the kit separates into the selected parts", async ({ page }) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openShop(page);
  const field = nameInput(page);
  await field.click();
  await page.keyboard.type("mae");
  await expect(field).toHaveValue("MAE");
  await field.press("ArrowLeft");
  await page.keyboard.type("rg");
  await expect(field).toHaveValue("MARGE");
  await tab(page, "Kit options").click();
  await expect(page.locator(".model-size")).toHaveText("1 seat · 4 legs · 4 wedges · 5 letters");
  await expect(page.locator(".packing").first()).toContainText("M · A · R · G · E");
  await expect.poll(() => renderedWood(page), { timeout: 15000 }).toBeGreaterThan(0.05);
  const canvas = page.locator("canvas");
  const parts = await canvas.screenshot();
  await button(page, "Assemble").click();
  await expect(page.locator(".model-size")).toContainText("13″ × 9″ × 7″");
  await expect.poll(async () => !(await canvas.screenshot()).equals(parts)).toBe(true);
  await button(page, "Separate parts").click();
  await expect(button(page, "Assemble")).toBeVisible();
  await tab(page, "Personalize").click();
  await expect(button(page, "Lift letters")).toBeVisible();
  await expect(page.locator(".model-size")).toContainText("13″");
  await button(page, "Natural").click();
  await button(page, "Finish").click();
  await expect(page.getByText("Natural maple", { exact: true })).toBeVisible();
  await expect(page.locator("#kit")).not.toContainText("Deep blue stain");
});

test("invalid names cannot be ordered, and letters fit a long name automatically", async ({ page }) => {
  await page.goto("/puzzle-stool");
  for (const text of ["", "Éric", "Ella-May", "JASON123", "ABCDEFGHIJ"]) {
    await nameInput(page).fill(text);
    await expect(page.locator(".warning")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add to bag/ })).toBeDisabled();
    await expect(button(page, "Save design")).toBeDisabled();
  }
  await nameInput(page).fill("Charlotte");
  await expect(nameInput(page)).toHaveValue("CHARLOTTE");
  await expect(page.locator(".model-size")).toHaveText("20″ × 9″ × 7″");
  await button(page, "Size").click();
  await expect(button(page, "Decrease width")).toBeDisabled();
  await tab(page, "Personalize").press("ArrowRight");
  await expect(tab(page, "Kit options")).toHaveAttribute("aria-selected", "true");
  await button(page, "Reset design").click();
  await expect(nameInput(page)).toHaveValue("LEE");
  await expect(page.locator(".price")).toHaveText("$195");
});

test("walnut is independent on all three parts and exports with the lighter leg wood", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openShop(page);
  await button(page, "Seat wood").click();
  await button(page, "Walnut").click();
  await button(page, "Legs & wedges").click();
  await button(page, "Walnut").click();
  await button(page, "Walnut wedges").click();
  await expect(page.locator("#kit")).toContainText("4 walnut legs, 4 walnut wedges");
  await expect(page.locator(".price")).toHaveText("$221");
  await button(page, "Maple").click();
  await button(page, "Share design").click();
  const link = await page.getByLabel("Design link").inputValue();
  expect(fromQuery(new URL(link).search)).toEqual({
    ...original,
    top: "walnut",
    legs: "maple",
    wedge: "walnut",
  });
  const download = page.waitForEvent("download");
  await button(page, "Download design image").click();
  const png = PNG.sync.read(await readFile(await (await download).path()));
  // Sample the seat, left side of a leg, and its central wedge on Lee's proof.
  const scale = 835 / original.depth;
  const legX = png.width / 2 - scale * (original.length / 2 - parts.inset);
  const row = Math.round(290 + scale * parts.inset);
  const red = (x: number) => png.data[(row * png.width + Math.round(x)) * 4];
  expect(red(legX - 0.3 * scale)).toBeGreaterThan(190);
  expect(red(legX)).toBeLessThan(155);
  expect(red(png.width / 2)).toBeLessThan(155);
});

test("a phone keeps the preview visible and the kit sheet usable with reduced motion", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openShop(page);
  await button(page, "Menu").click();
  await expect(page.getByRole("navigation")).toBeVisible();
  await button(page, "Close menu").click();
  await button(page, "Menu").click();
  await page.getByRole("link", { name: "How it works" }).focus();
  await page.keyboard.press("Escape");
  await expect(button(page, "Menu")).toBeFocused();
  await button(page, "Seat wood").click();
  await button(page, "Wood guide").click();
  await expect(page.getByRole("heading", { name: "Wood guide" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button(page, "Wood guide")).toBeFocused();
  await nameInput(page).fill("harper");
  await button(page, "Mix colors").click();
  await button(page, "Letter 2, A").click();
  await button(page, "Marigold").click();
  await expect(page.locator("canvas")).toBeInViewport({ ratio: 0.98 });
  await page.getByRole("button", { name: /Add to bag/ }).click();
  await button(page, "Review your kit").click();
  await expect(page.getByRole("dialog")).toContainText("A · Marigold");
  await expect(page.getByRole("heading", { name: "Your kit sheet" })).toBeFocused();
  for (const width of [390, 320, 768]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.locator(".panel").evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test("Personalize keeps live summaries and just one section open", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openShop(page);
  await expect(page.getByRole("tab")).toHaveCount(2);
  await expect(page.locator(".section-toggle[aria-expanded=true]")).toHaveCount(0);
  await nameInput(page).fill("Charlotte");
  const seat = button(page, "Seat wood"),
    legs = button(page, "Legs & wedges"),
    size = button(page, "Size"),
    finish = button(page, "Finish");
  await expect(size).toContainText("20″");
  await seat.press("Enter");
  await expect(seat).toHaveAttribute("aria-expanded", "true");
  await button(page, "Walnut").click();
  await legs.click();
  await expect(seat).toHaveAttribute("aria-expanded", "false");
  await expect(seat).toContainText("Walnut");
  await button(page, "White oak").click();
  await button(page, "Walnut wedges").click();
  await expect(legs).toContainText("White oak · Walnut");
  await size.click();
  await expect(legs).toHaveAttribute("aria-expanded", "false");
  await button(page, "Increase height").click();
  await expect(size).toContainText("20″ × 9″ × 7¼″");
  await finish.click();
  await page.getByLabel("Wood finish").selectOption("clear");
  await button(page, "Paint").click();
  await finish.press("Space");
  await expect(finish).toHaveAttribute("aria-expanded", "false");
  await expect(finish).toContainText("Clear satin · Paint");
  await expect(page.locator(".section-toggle[aria-expanded=true]")).toHaveCount(0);
  await tab(page, "Personalize").press("End");
  await expect(tab(page, "Kit options")).toBeFocused();
  await tab(page, "Kit options").press("ArrowRight");
  await expect(tab(page, "Personalize")).toBeFocused();
  await expect(legs).toContainText("White oak · Walnut");
  await size.click();
  await button(page, "Reset design").click();
  await expect(size).toHaveAttribute("aria-expanded", "false");
  await expect(size).toContainText("13″ × 9″ × 7″");
});

test("pre-made preserves customization and stays distinct from the kit in a mixed bag", async ({
  page,
}) => {
  test.setTimeout(75000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openShop(page);
  const made = page.getByRole("radio", { name: /Pre-made/ });
  const kit = page.getByRole("radio", { name: /DIY kit/ });
  await expect(kit).toBeChecked();
  await nameInput(page).fill("Mia");
  await tab(page, "Kit options").click();
  const mallet = page.getByRole("checkbox", { name: /Wooden mallet/ });
  await mallet.uncheck({ force: true });
  await expect(page.locator(".price")).toHaveText("$180");
  await made.check();
  await expect(page.locator(".price")).toHaveText("$243.75");
  await expect(tab(page, "Stool details")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".options")).toContainText("Assembly & finishing (25%)");
  await expect(page.locator(".options")).toContainText("$48.75");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(button(page, "Lift letters")).toBeVisible();
  await expect(page.locator("#kit")).toContainText("One assembled stool");
  await expect(page.locator("#kit")).not.toContainText("Sandpaper");
  await kit.check();
  await expect(mallet).not.toBeChecked();
  await mallet.check({ force: true });
  await made.check();
  await tab(page, "Personalize").click();
  await expect(nameInput(page)).toHaveValue("MIA");
  await button(page, "Save design").click();
  await button(page, "Share design").click();
  const url = await page.getByLabel("Design link").inputValue();
  await page.goto(url);
  await expect(made).toBeChecked();
  await expect(button(page, "Remove saved design")).toBeVisible();
  const add = page.getByRole("button", { name: /Add to bag/ });
  await add.click();
  await expect(page.getByRole("dialog")).toContainText("Pre-made");
  await button(page, "Increase quantity").click();
  await expect(page.locator(".panel-total")).toHaveText("Subtotal$487.50");
  await button(page, "Continue designing").click();
  await kit.check();
  await add.click();
  await expect(page.locator(".bag-item")).toHaveCount(2);
  await expect(page.locator(".panel-total")).toHaveText("Subtotal$682.50");
  await button(page, "Review designs").click();
  const first = page.locator(".bag-item").first();
  await expect(first).toContainText("Ready to use");
  await expect(first).not.toContainText("Wooden mallet");
  await expect(page.locator(".bag-item").last()).toContainText("Wooden mallet");
  await expect(button(page, "Print or save summary")).toBeVisible();
  await button(page, "Back to bag").click();
  await first.getByRole("button", { name: "Edit" }).click();
  await expect(made).toBeChecked();
  await button(page, "Seat wood").click();
  await button(page, "White oak").click();
  await expect(page.locator(".price")).toHaveText("$261.25");
  await page.getByRole("button", { name: /Update bag/ }).click();
  await expect(page.locator(".panel-total")).toHaveText("Subtotal$717.50");
});

test("the longest kit with every color fits on one printed page", async ({ page }) => {
  const design = designQuery({
    ...original,
    name: "CHARLOTTE",
    length: 21,
    depth: 12,
    height: 9.5,
    top: "cherry",
    legs: "oak",
    medium: "paint",
    finish: "honey",
    letters: ["wood", "clay", "sky", "blue", "rose", "sage", "yellow", "clay", "sage"],
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/puzzle-stool/?" + design);
  await page.getByRole("button", { name: /Add to bag/ }).click();
  await button(page, "Review your kit").click();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".letter-key li")).toHaveCount(9);
  await expect(page.locator(".panel-total")).toHaveText("Subtotal$267");
  for (const format of ["Letter", "A4"]) {
    const pdf = await page.pdf({ format, printBackground: true });
    const pages = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g);
    expect(pages, format).toHaveLength(1);
  }
});

test("without WebGL the same name and wood still have a top view and working bag", async ({ page }) => {
  await page.addInitScript(() => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof originalGetContext>
    ) {
      if (args[0] === "webgl2") return null;
      return originalGetContext.apply(this, args);
    } as typeof originalGetContext;
  });
  await openShop(page);
  await nameInput(page).fill("Rory");
  await button(page, "Seat wood").click();
  await button(page, "Cherry").click();
  const proof = page.getByRole("img", { name: "RORY stool, top view" });
  await expect(proof).toBeVisible();
  await button(page, "Legs & wedges").click();
  await button(page, "White oak wedges").click();
  await expect(proof.locator('rect[fill$="oak)"]')).toHaveCount(4);
  await expect(proof.locator('circle[fill$="cherry)"]')).toHaveCount(4);
  await page.getByRole("button", { name: /Add to bag/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Cherry top");
  await expect(page.getByRole("dialog")).toContainText("White oak wedges");
});
