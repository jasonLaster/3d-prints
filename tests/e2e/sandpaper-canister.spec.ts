import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { Vector3 } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

test("adjusts the canister and exports both parts flat on the bed", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/?model=sandpaper-canister&unit=mm");
  await expect(page.getByRole("heading", { name: "Sandpaper Canister" })).toBeVisible();
  await expect(page.locator(".scene-panel canvas")).toBeVisible();
  await expect(page.getByTestId("viewer-status")).toContainText("Opening Ø 155.0 mm");
  const diameter = page.getByRole("textbox", { name: "Outside diameter in millimeters" });
  const depth = page.getByRole("textbox", { name: "Stack depth in millimeters" });
  const radial = page.getByRole("textbox", { name: "Lock radial clearance per side in millimeters" });
  await expect(diameter).toHaveValue("165.1");
  await expect(radial).toHaveValue("0.35");

  await diameter.fill("170");
  await depth.fill("65");
  await radial.fill("0.45");
  await expect.poll(() => new URL(page.url()).searchParams.get("radialClearance")).toBe("0.45");
  await page.reload();
  await expect(diameter).toHaveValue("170.0");
  await expect(depth).toHaveValue("65.0");
  await expect(radial).toHaveValue("0.45");
  await expect(page.getByTestId("viewer-status")).toContainText("Opening Ø 159.7 mm");

  await page.getByRole("button", { name: "Exploded", exact: true }).click();
  await expect(page.locator(".scene-panel [data-assembly-mode]")).toHaveAttribute("data-assembly-mode", "exploded");
  for (const [part, height] of [["body", 67.6], ["lid", 10.15]] as const) {
    await page.getByRole("button", { name: "Workspace actions" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: `Export ${part}`, exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`sandpaper-canister-170x65-fit-0.45x0.35-${part}.stl`);
    const bytes = fs.readFileSync((await download.path())!);
    const geometry = new STLLoader().parse(Uint8Array.from(bytes).buffer);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new Vector3());
    expect(geometry.boundingBox!.min.z).toBe(0);
    expect(size.x).toBeCloseTo(170, 3);
    expect(size.y).toBeCloseTo(170, 3);
    expect(size.z).toBeCloseTo(height, 3);
    geometry.dispose();
    await page.keyboard.press("Escape");
  }
  expect(errors).toEqual([]);
});
