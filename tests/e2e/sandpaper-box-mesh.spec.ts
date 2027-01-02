import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Grams and seconds of the plates without dividers: the base, and the lid with its pins. */
function boxAndLid(id: string) {
  const { plates } = JSON.parse(fs.readFileSync(path.join(root, `public/models/${id}/slice.json`), "utf8")) as {
    plates: { seconds: number; grams: number; parts: string[] }[];
  };
  const used = plates.filter(({ parts }) => !parts.some((part) => part.startsWith("divider")));
  expect(used.flatMap(({ parts }) => parts).sort()).toEqual(["base", "hinge-pin", "hinge-pin-2", "lid"]);
  return used.reduce((sum, { grams, seconds }) => ({ grams: sum.grams + grams, seconds: sum.seconds + seconds }), { grams: 0, seconds: 0 });
}

test("the mesh box saves at least 30% of the solid box's filament in about the same time", () => {
  const [mesh, solid] = [boxAndLid("sandpaper-box-mesh"), boxAndLid("sandpaper-box")];
  expect(mesh.grams / solid.grams).toBeLessThan(0.7);
  // Both boxes share the shape that prints quickly, so the windows only save filament.
  expect(mesh.seconds / solid.seconds).toBeLessThan(1.05);
});

test("the mesh box has window controls, a dust note and its own exports", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?model=sandpaper-box-mesh&unit=mm&meshCell=30");
  await expect(page.getByRole("heading", { name: "Mesh Sandpaper Disc Box" })).toBeVisible();
  await expect(page.locator("[data-assembly-mode]")).toHaveAttribute("data-assembly-mode", "lid-open");
  await expect(page.getByRole("slider", { name: "Window size" })).toHaveValue("30");
  await expect(page.getByRole("slider", { name: "Web between windows" })).toBeVisible();
  await expect(page.getByText(/does not keep dust out/).first()).toBeAttached();

  const names: string[] = [];
  page.on("download", (download) => names.push(download.suggestedFilename()));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await expect(page.getByRole("button", { name: /magnet lip test/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Export base & divider STLs/ }).first().click();
  await expect.poll(() => names.length).toBe(2);
  await page.getByRole("button", { name: /Export lid & hinge pin/ }).first().click();
  await expect.poll(() => names.length).toBe(4);
  expect(names.sort()).toEqual(["base", "divider", "hinge-pin", "lid"].map((part) => `sandpaper-box-mesh-disc-152.4-length-240-pitch-10-${part}.stl`));
  expect(errors).toEqual([]);
});
