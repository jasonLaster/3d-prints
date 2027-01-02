import { expect, test } from "@playwright/test";
import { measureStl, runSweep, sweepJobs } from "../../scripts/eval/scorecard.mjs";
import { buildParts, defaultParams, loadCatalog } from "../../scripts/slice/parts.mjs";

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

test("the mortise jig's slots and bridge keep their webs at the extremes", async () => {
  const model = modelOf("router-mortise-jig");
  const sizeOf = async (params: object, name: string) => {
    const parts = await buildParts(model, { ...defaultParams(model), ...params });
    return measureStl(parts.find(({ key }: { key: string }) => key === name).stl).size;
  };
  expect((await sizeOf({}, "positioning-bridge"))[0]).toBe(70);
  // 80 mm mortise + 16 mm bushing - 6 mm bit + 0.25 mm wiggle, and 5 mm at each end.
  expect((await sizeOf({ mortiseLength: 80 }, "positioning-bridge"))[0]).toBeCloseTo(100.25, 2);
});
