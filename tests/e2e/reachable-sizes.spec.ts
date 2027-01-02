import { expect, test } from "@playwright/test";
import { measureStl, runSweep, sweepJobs } from "../../scripts/eval/scorecard.mjs";
import { buildParts, defaultParams, loadCatalog, loadModelCode } from "../../scripts/slice/parts.mjs";

const modelOf = (id: string) => loadCatalog().find((entry: { id: string }) => entry.id === id)!.model;

// Each of these once had holes or inward-facing surfaces at sizes the app allows.
for (const id of ["japandi-tray", "router-mortise-jig", "door-lock-adapter"]) {
  test(`${id} builds closed parts that face outward at every size`, async () => {
    const model = modelOf(id);
    for (const { key, stl } of await buildParts(model, defaultParams(model))) {
      const { openEdges, volume } = measureStl(stl);
      expect(openEdges, key).toBe(0);
      expect(volume, key).toBeGreaterThan(0);
    }
    expect(await runSweep(model, await sweepJobs(model))).toEqual([]);
  });
}

test("a template keeps its walls at the longest mortise it takes", async () => {
  const model = modelOf("router-mortise-jig");
  const { getParameterLimits, getRouterMortiseJigSpec } = await loadModelCode();
  const params = defaultParams(model);
  const longest = { ...params, mortiseLength: getParameterLimits(model, params, "mortiseLength").max };
  expect(getRouterMortiseJigSpec(longest, model).endWeb).toBeGreaterThanOrEqual(model.geometry.minimumWeb - 1e-9);
});
