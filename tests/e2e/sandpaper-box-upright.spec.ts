import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDefaultParams, type SandpaperBoxUprightModelDefinition } from "../../src/models";
import { changeParam, openParams } from "../../src/models/parameters";
import { getPrintDefinition } from "../../src/models/registry";
import { DIVIDER_SLOT_KEYS } from "../../src/models/sandpaperBox";
import { getSandpaperBoxUprightSpec } from "../../src/models/sandpaperBoxUpright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const model = readJson("public/models/sandpaper-box-upright/model.json") as SandpaperBoxUprightModelDefinition;
const definition = getPrintDefinition(model);

test("the upright box is at least 20% lighter and 25% faster than the lying one, with dividers", () => {
  const [upright, lying] = ["sandpaper-box-upright", "sandpaper-box"].map((id) => readJson(`public/models/${id}/slice.json`));
  expect(upright.plates.flatMap(({ parts }: { parts: string[] }) => parts)).toHaveLength(9);
  expect(upright.plates.some(({ parts }: { parts: string[] }) => parts.includes("base") && parts.includes("lid"))).toBe(true);
  expect(upright.grams / lying.grams).toBeLessThan(0.8);
  expect(upright.seconds / lying.seconds).toBeLessThan(0.75);
});

test("dividers never share a slot, and close slots keep slopes that print", () => {
  const slots = (params: Record<string, number>) => DIVIDER_SLOT_KEYS.slice(0, params.dividerCount).map((key) => params[key]);
  const start = openParams(definition, model, getDefaultParams(model));
  expect(slots(start)).toEqual([3, 7, 11, 15]);
  expect(slots(changeParam(definition, model, start, "dividerSlot1", 14))).toEqual([14, 15, 16, 17]);
  const close = changeParam(definition, model, start, "slotPitch", 1);
  const spec = getSandpaperBoxUprightSpec(close, model);
  expect(close.slotPitch).toBe(8.5);
  for (const { run } of spec.slots) expect(run).toBeGreaterThanOrEqual(spec.depth);
});

test("shows the box in use and on the bed, and exports standing parts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?model=sandpaper-box-upright&unit=mm");
  await expect(page.getByRole("heading", { name: "Sandpaper Disc Box (Prints Upright)" })).toBeVisible();
  const viewer = page.locator("[data-assembly-mode]");
  await expect(viewer).toHaveAttribute("data-assembly-mode", "lid-open");
  const preview = page.getByRole("group", { name: "Box preview" });
  for (const [name, mode] of [["Empty", "box"], ["Lid closed", "lid"], ["On the bed", "print-layout"], ["Lid open", "lid-open"]]) {
    await preview.getByRole("button", { name }).click();
    await expect(viewer).toHaveAttribute("data-assembly-mode", mode);
  }

  await expect(page.getByRole("slider", { name: "Hexagon width" })).toHaveCount(0);
  await page.getByText("Hexagon windows in the floor and lid", { exact: true }).click();
  await expect(page.getByRole("slider", { name: "Hexagon width" })).toBeVisible();
  await expect(page).toHaveURL(/mesh=1/);

  const files = new Map<string, string>();
  page.on("download", async (download) => files.set(download.suggestedFilename(), await download.path()));
  await page.getByRole("button", { name: "Workspace actions" }).click();
  await page.getByRole("button", { name: /Export all part STLs/ }).first().click();
  await expect.poll(() => files.size).toBe(5);
  const prefix = "sandpaper-box-upright-disc-152.4-length-244.2-pitch-12.5-mesh-40";
  expect([...files.keys()].sort()).toEqual(["base", "divider", "end-plate", "hinge-pin", "lid"].map((key) => `${prefix}-${key}.stl`));
  for (const key of ["base", "lid"]) {
    const bytes = fs.readFileSync(files.get(`${prefix}-${key}.stl`)!);
    let [low, high] = [Infinity, -Infinity];
    for (let at = 84; at < bytes.length; at += 50) for (const corner of [20, 32, 44]) {
      low = Math.min(low, bytes.readFloatLE(at + corner));
      high = Math.max(high, bytes.readFloatLE(at + corner));
    }
    expect(low).toBeCloseTo(0, 3);
    expect(high).toBeCloseTo(244.2, 1);
  }
  expect(errors).toEqual([]);
});
