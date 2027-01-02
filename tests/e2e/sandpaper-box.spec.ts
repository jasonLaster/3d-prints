import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDefaultParams, type SandpaperBoxModelDefinition } from "../../src/models";
import { changeParam, openParams } from "../../src/models/parameters";
import { getPrintDefinition } from "../../src/models/registry";
import { DIVIDER_SLOT_KEYS, getSandpaperBoxSpec } from "../../src/models/sandpaperBox";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = JSON.parse(
  fs.readFileSync(path.join(root, "public/models/sandpaper-box/model.json"), "utf8"),
) as SandpaperBoxModelDefinition;
const definition = getPrintDefinition(model);

test("dividers never share a slot and push their neighbors", () => {
  const slots = (params: Record<string, number>) => DIVIDER_SLOT_KEYS.slice(0, params.dividerCount).map((key) => params[key]);
  const start = openParams(definition, model, getDefaultParams(model));
  expect(slots(start)).toEqual([4, 9, 13, 18]);
  expect(slots(changeParam(definition, model, start, "dividerSlot1", 15))).toEqual([15, 16, 17, 18]);
  expect(slots(changeParam(definition, model, start, "dividerSlot4", 4))).toEqual([1, 2, 3, 4]);
  // Fewer slots squeeze the dividers together instead of losing one.
  const short = changeParam(definition, model, { ...start, length: 120 }, "slotPitch", 20);
  const spec = getSandpaperBoxSpec(short, model);
  expect(spec.dividerXs).toHaveLength(4);
  expect(new Set(slots(short)).size).toBe(4);
  expect(Math.min(...spec.compartments.map(({ width }) => width))).toBeGreaterThan(0);
});

test("shows the box empty, filled and with its lid, and can leave out the latch", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?model=sandpaper-box&unit=mm&dividerSlot1=6");
  await expect(page.getByRole("heading", { name: "Sandpaper Disc Box" })).toBeVisible();
  const viewer = page.locator("[data-assembly-mode]");
  await expect(viewer).toHaveAttribute("data-assembly-mode", "lid-open");
  const lid = page.getByRole("group", { name: "Box preview" });
  for (const [name, mode] of [["Empty", "box"], ["Filled", "assembled"], ["Lid open", "lid-open"], ["Lid closed", "lid"]]) {
    await lid.getByRole("button", { name }).click();
    await expect(viewer).toHaveAttribute("data-assembly-mode", mode);
  }
  await expect(page).toHaveURL(/dividerSlot1=6/);

  // Turning the latch off hides the magnet sizes.
  const diameter = page.getByRole("slider", { name: "Magnet diameter" });
  await expect(diameter).toBeVisible();
  await page.getByText("Magnet lip to hold the lid shut", { exact: true }).click();
  await expect(diameter).toHaveCount(0);
  await expect(page).toHaveURL(/magnetLatch=0/);
  expect(errors).toEqual([]);
});

test("exports the base and a divider, and the lid with its pin separately", async ({ page }) => {
  await page.goto("/?model=sandpaper-box&unit=mm");
  await expect(page.getByRole("heading", { name: "Sandpaper Disc Box" })).toBeVisible();
  const names: string[] = [];
  page.on("download", (download) => names.push(download.suggestedFilename()));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: /Export base & divider STLs/ }).first().click();
  await expect.poll(() => names.length).toBe(2);
  expect(names.sort()).toEqual([
    "sandpaper-box-disc-152.4-length-240-pitch-10-base.stl",
    "sandpaper-box-disc-152.4-length-240-pitch-10-divider.stl",
  ]);

  // The menu stays open after an export.
  names.length = 0;
  await page.getByRole("button", { name: /Export lid & hinge pin/ }).first().click();
  await expect.poll(() => names.length).toBe(2);
  expect(names.sort()).toEqual([
    "sandpaper-box-disc-152.4-length-240-pitch-10-hinge-pin.stl",
    "sandpaper-box-disc-152.4-length-240-pitch-10-lid.stl",
  ]);
});
