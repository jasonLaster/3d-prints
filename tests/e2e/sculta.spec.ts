import fs from "node:fs";
import Module from "manifold-3d";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { BoxGeometry, Group, Mesh } from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { loadSculta } from "sculta-3d";
import { inspectStl } from "../../src/sculta.mjs";
import { expect, test } from "@playwright/test";

test("WASM previews hand off to orbit and print review follows edits", async ({ page }) => {
  await page.goto("/?model=metric-nut-knob-large-grip&unit=mm");
  const preview = page.getByTestId("model-preview-simple-box");
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toHaveAttribute("data-renderer", "sculta");
  await preview.press("ArrowRight");
  await expect(preview).toHaveAttribute("data-renderer", "interactive");
  await page.getByRole("button", { name: "Review STL" }).click();
  const review = page.getByRole("region", { name: "Sculta print review" });
  await expect(review).toContainText("40.00");
  await expect(review).toContainText("Strict mesh check passed");
  const image = review.getByRole("img");
  await expect(image).toHaveJSProperty("naturalWidth", 1024);
  const before = await image.getAttribute("src");
  await review.getByText("Cross-section").click();
  await expect(image).not.toHaveAttribute("src", before!);
  await page.getByLabel("Handle tip diameter in millimeters").fill("45");
  await expect(review).toContainText("45.00");
  await expect(image).toHaveJSProperty("naturalWidth", 1024);
  await review.getByLabel("Close print review").click();
  await expect(review).toBeHidden();
});

test("each fused bracket passes multipart review", async ({ page }) => {
  await page.goto("/?model=bandsaw-sled");
  await page.getByRole("button", { name: "Review STL", exact: true }).click();
  await expect(page.getByLabel("Print part").locator("option")).toHaveCount(4);
  for (const index of [0, 1]) {
    await page.getByLabel("Print part").selectOption({ index });
    await expect(page.locator(".print-review")).toContainText("1 shell");
    await expect(page.locator(".print-review")).toContainText("Strict mesh check passed");
  }
});

for (const id of ["simple-box", "compact-wall-bracket"]) {
  test(`${id} exports one strict solid`, async ({ page }) => {
    await page.goto(`/?model=${id}`);
    await page.getByRole("button", { name: "Review STL", exact: true }).click();
    await expect(page.locator(".print-review")).toContainText("Strict mesh check passed");
    await expect(page.locator(".print-review")).toContainText("1 shell");
  });
}

test("holder floor closes the sand chamber rather than floating in the bore", async ({ page }) => {
  await page.goto("/?model=paper-towel-holder");
  await page.getByRole("button", { name: "Review STL", exact: true }).click();
  await expect(page.locator(".print-review")).toContainText("Strict mesh check passed");
  await expect(page.locator(".print-review")).toContainText("2 shells");
  await page.getByLabel("Close print review").click();
  await page.getByRole("button", { name: "Workspace actions" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export", exact: true }).click(),
  ]);
  const bytes = fs.readFileSync(await download.path());
  const geometry = new STLLoader().parse(new Uint8Array(bytes).buffer);
  const kernel = await Module();
  kernel.setup();
  const positions = geometry.getAttribute("position");
  const mesh = new kernel.Mesh({
    numProp: 3, vertProperties: Float32Array.from(positions.array),
    triVerts: Uint32Array.from({ length: positions.count }, (_, i) => i),
  });
  mesh.merge();
  const solid = new kernel.Manifold(mesh);
  const shells = solid.decompose();
  try {
    // A detached plug has positive volume. A closed cavity faces inward.
    const cavity = shells.find(shell => shell.volume() < 0)!;
    expect(cavity.volume()).toBeLessThan(-60_000);
    expect(cavity.boundingBox().min[2]).toBeCloseTo(8, 4);
    expect(cavity.boundingBox().max[0]).toBeCloseTo(12.5, 3);
  } finally {
    shells.forEach(shell => shell.delete());
    solid.delete();
    geometry.dispose();
  }
});

test("strict review still flags overlapping shells after diagnostic import", async () => {
  const group = new Group();
  const geometry = new BoxGeometry(10, 10, 10);
  group.add(new Mesh(geometry), new Mesh(geometry));
  group.children[1].position.set(2, 3, 4);
  group.updateMatrixWorld(true);
  const data = new STLExporter().parse(group, { binary: true });
  const result = inspectStl(await loadSculta(), new Uint8Array(data.buffer), () => {});
  expect(result.finding).toContain("overlap");
  geometry.dispose();
});

test("a wider holder tube keeps the base free of folded faces", async ({ page }) => {
  await page.goto("/?model=paper-towel-holder&tubeDiameter=72&unit=mm");
  await expect(page.getByLabel("Center tube diameter in millimeters")).toHaveValue("72.0");
  await page.getByRole("button", { name: "Review STL", exact: true }).click();
  await expect(page.locator(".print-review")).toContainText("Strict mesh check passed");
});
