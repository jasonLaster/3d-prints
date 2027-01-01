import { expect, test, type Page } from "@playwright/test";
import {
  reduceParamHistory,
  type ParamHistory,
} from "../../src/workspace/useParamHistory";

const start = (): ParamHistory => ({ past: [], params: { a: 1, b: 1 }, future: [] });
const edit = (state: ParamHistory, key: string | undefined, value: number, time: number) =>
  reduceParamHistory(state, {
    type: "edit",
    key,
    time,
    update: (current) => ({ ...current, [key ?? "a"]: value }),
  });
const undo = (state: ParamHistory) => reduceParamHistory(state, { type: "undo" });
const redo = (state: ParamHistory) => reduceParamHistory(state, { type: "redo" });

test("a drag is one undo step, and other controls start a new one", () => {
  let state = start();
  for (const [value, time] of [[2, 0], [3, 400], [4, 800]]) state = edit(state, "a", value, time);
  state = edit(state, "b", 5, 900);
  state = edit(state, "b", 6, 2000);
  expect(state.past).toHaveLength(3);
  state = undo(state);
  expect(state.params).toEqual({ a: 4, b: 5 });
  state = undo(undo(state));
  expect(state.params).toEqual({ a: 1, b: 1 });
  expect(undo(state)).toBe(state);
  expect(redo(redo(redo(state))).params).toEqual({ a: 4, b: 6 });
});

test("a slow or paused drag is still one undo step", () => {
  const drag = (state: ParamHistory, value: number, time: number, id?: number) =>
    reduceParamHistory(state, {
      type: "edit", key: "a", time, drag: id, update: (current) => ({ ...current, a: value }),
    });
  const first = drag(drag(start(), 2, 0, 1), 3, 5000, 1);
  expect(first.past).toHaveLength(1);
  // A second drag, or a later edit without one, is a new step.
  expect(drag(first, 4, 9000, 2).past).toHaveLength(2);
  expect(drag(first, 4, 9000).past).toHaveLength(2);
});

test("a new edit clears redo, no-op edits are ignored, and opening a model starts over", () => {
  const edited = edit(start(), "a", 2, 0);
  expect(edit(edited, "b", 1, 9000)).toBe(edited);
  // Straight after an undo, the same control starts a new step.
  const again = edit(undo(edited), "a", 3, 10);
  expect(again).toMatchObject({ past: [{ a: 1 }], params: { a: 3 }, future: [] });
  // Presets and resets have no key and never merge.
  expect(edit(edit(start(), undefined, 2, 0), undefined, 3, 1).past).toHaveLength(2);
  expect(reduceParamHistory(again, { type: "open", params: { c: 1 } })).toEqual({
    past: [],
    params: { c: 1 },
    future: [],
  });
});

const undoButton = (page: Page) => page.getByRole("button", { name: "Undo parameter change" });
const redoButton = (page: Page) => page.getByRole("button", { name: "Redo parameter change" });

test("undo and redo restore a preset, its dependent values and the link", async ({ page }) => {
  await page.goto("/?model=router-mortise-jig&unit=mm");
  const width = page.getByRole("textbox", { name: "Mortise width in millimeters" });
  const original = await width.inputValue();
  const originalUrl = page.url();
  await expect(undoButton(page)).toBeDisabled();

  const presets = page.getByRole("group", { name: "Mortise presets" }).getByRole("button");
  await presets.and(page.locator('[aria-pressed="false"]')).last().click();
  await expect(width).not.toHaveValue(original);
  const presetUrl = page.url();

  await page.keyboard.press("ControlOrMeta+z");
  await expect(width).toHaveValue(original);
  await expect(page).toHaveURL(originalUrl);
  await expect(undoButton(page)).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(page).toHaveURL(presetUrl);
  await expect(redoButton(page)).toBeDisabled();
});

test("typing keeps the browser's undo, and reset can be undone", async ({ page }) => {
  await page.goto("/?model=japandi-tray&unit=mm");
  const height = page.getByRole("textbox", { name: "Wall height in millimeters" });
  await height.fill("30");
  await expect(page).toHaveURL(/height=30&/);
  // With the caret in the field, the app's own undo stays out of the way.
  await page.evaluate(() =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }),
    ),
  );
  await expect(page).toHaveURL(/height=30&/);

  await page.getByRole("button", { name: /reset/i }).first().click();
  await expect(page).not.toHaveURL(/height=30&/);
  await undoButton(page).click();
  await expect(height).toHaveValue("30.0");
  await undoButton(page).click();
  await expect(page).not.toHaveURL(/height=30&/);

  await page.getByRole("button", { name: "Open Simple Box" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Simple Box" })).toBeVisible();
  await expect(undoButton(page)).toBeDisabled();
  await expect(redoButton(page)).toBeDisabled();
});
