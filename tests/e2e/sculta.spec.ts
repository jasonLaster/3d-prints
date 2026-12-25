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

test("overlapping shells remain flagged in multipart review", async ({ page }) => {
  await page.goto("/?model=bandsaw-sled");
  await page.getByRole("button", { name: /Review STL · 2 flagged/ }).click();
  await expect(page.getByLabel("Print part").locator("option")).toHaveCount(4);
  await expect(page.locator(".print-review [role=alert]")).toContainText("overlap");
});
