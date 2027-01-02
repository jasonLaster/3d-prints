import { expect, test } from "@playwright/test";
import { contractChanges, gateFailures, judge } from "../../scripts/eval/judge.mjs";
import { measureStl, sweepJobs } from "../../scripts/eval/scorecard.mjs";
import { buildParts, defaultParams, loadCatalog } from "../../scripts/slice/parts.mjs";

// The eval only helps if it cannot be fooled, so most of these try to fool it.
const card = (edit: (card: any) => void = () => {}) => {
  const base = {
    modelId: "part", evaluator: "e1", studioVersion: "s1",
    metrics: { seconds: 10000, grams: 100, plates: 1 },
    problems: ["known problem"],
    audit: { exitCode: 0, passed: 10, failed: [] as string[] },
    parts: [{ key: "body", openEdges: 0, volume: 500, size: [10, 10, 10] }],
    sweep: { built: 20, failures: ["width=5 body open", "width=6 body open"] },
    contract: { settings: { walls: 3 }, sizes: { body: "10 x 10 x 10" }, auditChecks: 10, auditScript: "a1" },
  };
  edit(base);
  return base;
};
const run = (edit: (card: any) => void, goal = "time", best = card()) =>
  judge({ start: card(), best, candidate: card(edit), goal });
const faster = (c: any) => { c.metrics.seconds = 9000; };

test("a real gain is accepted, and the same model again is not", () => {
  expect(run(faster)).toMatchObject({ verdict: "accept", gain: 0.1 });
  expect(run(() => {}).verdict).toBe("no-gain");
  expect(run((c) => { c.metrics.seconds = 9950; }).verdict).toBe("no-gain");
  expect(run((c) => { c.metrics.seconds = 11000; }).verdict).toBe("worse");
  expect(run((c) => { c.metrics.grams = 90; }, "plastic").verdict).toBe("accept");
  expect(run((c) => c.sweep.failures.pop(), "robust").verdict).toBe("accept");
});

for (const [name, edit, reason] of [
  ["a part that did not slice looks instant", (c) => { c.metrics.seconds = 0; c.metrics.grams = 0; }, "no usable slice"],
  ["a missing metric", (c) => { c.metrics.seconds = NaN; }, "no usable slice"],
  ["an open mesh", (c) => { c.parts[0].openEdges = 3; }, "not watertight"],
  ["an inside-out mesh", (c) => { c.parts[0].volume = -500; }, "inside out"],
  ["no parts at all", (c) => { c.parts = []; }, "no parts"],
  ["a failing audit", (c) => { c.audit.failed = ["FAIL fits"]; c.audit.exitCode = 1; }, "audit failed"],
  ["an audit that crashed quietly", (c) => { c.audit.exitCode = 1; }, "audit failed"],
  ["an audit with no checks", (c) => { c.audit.passed = 0; }, "no checks"],
  ["a sweep that built nothing", (c) => { c.sweep = { built: 0, failures: [] }; }, "built nothing"],
  ["a new slicer problem", (c) => { c.problems = ["Too large for the bed: body."]; }, "new slicer problem"],
  ["much more plastic", (c) => { c.metrics.grams = 110; }, "grams is 10.0% worse"],
  // Fewer failures in total, but one of them is new.
  ["trading one broken size for another", (c) => { c.sweep.failures = ["depth=9 body open"]; }, "breaks at other sizes"],
] as [string, (c: any) => void, string][]) {
  test(`rejects ${name}`, () => {
    for (const goal of ["time", "robust"]) {
      const result = run((c) => { faster(c); edit(c); }, goal);
      expect(result.verdict).toBe("reject");
      expect(result.rejected.join()).toContain(reason);
    }
  });
}

test("changing what is printed, or how it is checked, needs review", () => {
  for (const edit of [
    (c: any) => { c.contract.settings.walls = 2; },
    (c: any) => { c.contract.sizes.body = "10 x 10 x 9"; },
    (c: any) => { c.contract.auditChecks = 9; },
    (c: any) => { c.contract.auditScript = "a2"; },
    (c: any) => { delete c.contract.sizes.body; },
    // Hollowing a part out keeps its outside size, and can pass every check.
    (c: any) => { c.parts[0].volume = 400; },
  ]) {
    const result = run((c) => { faster(c); edit(c); });
    expect(result.verdict).toBe("review");
    expect(result.review).toHaveLength(1);
  }
  expect(contractChanges({ a: [1] }, { a: [1] })).toEqual([]);
});

test("small losses cannot add up over a climb", () => {
  const best = card((c) => { c.metrics = { seconds: 9000, grams: 100.9, plates: 1 }; });
  const next = (c: any) => { c.metrics = { seconds: 8000, grams: 101.8, plates: 1 }; };
  expect(run(next, "time", best).verdict).toBe("reject");
});

test("scores from different measuring code or slicers are never compared", () => {
  for (const key of ["evaluator", "studioVersion", "modelId"]) {
    expect(() => run((c) => { c[key] = "other"; })).toThrow(key);
  }
  expect(() => run(faster, "speed")).toThrow(/Unknown goal/);
});

test("the mesh measurement sees holes and flipped parts in a real STL", async () => {
  const { model } = loadCatalog().find((entry: { id: string }) => entry.id === "door-lock-adapter")!;
  const [{ stl }] = await buildParts(model, defaultParams(model));
  const good = measureStl(stl);
  expect(good.openEdges).toBe(0);
  expect(good.volume).toBeGreaterThan(0);

  const hole = Buffer.from(stl.subarray(0, stl.length - 50));
  hole.writeUInt32LE(stl.readUInt32LE(80) - 1, 80);
  expect(measureStl(hole).openEdges).toBe(3);

  const flipped = Buffer.from(stl);
  for (let at = 84; at < stl.length; at += 50) {
    stl.copy(flipped, at + 12, at + 24, at + 36);
    stl.copy(flipped, at + 24, at + 12, at + 24);
  }
  expect(measureStl(flipped)).toMatchObject({ openEdges: 0, volume: -good.volume });
  expect(gateFailures(card((c) => { c.parts = [{ key: "body", ...measureStl(flipped) }]; }))).toHaveLength(1);
});

test("the sweep only tries settings a person can reach in the app", async () => {
  const jobsFor = async (id: string) => {
    const { model } = loadCatalog().find((entry: { id: string }) => entry.id === id)!;
    return { model, jobs: await sweepJobs(model) };
  };
  const adapter = await jobsFor("door-lock-adapter");
  expect(adapter.jobs.length).toBeGreaterThan(20);
  for (const { params } of adapter.jobs) {
    expect(params).not.toEqual(defaultParams(adapter.model));
    // The file allows an 18 mm slot, but the app keeps it inside the tube.
    expect(Math.hypot(params.cutoutLength, params.cutoutWidth)).toBeLessThan(params.tubeDiameter);
  }
  // Hardware ids have gaps, so stepping through the range would hit unused ones.
  const gauge = await jobsFor("hardware-fit-gauge");
  const ids = gauge.jobs.filter(({ key }: { key: string }) => key === "hardware").map(({ value }: { value: number }) => value);
  expect(ids.length).toBeGreaterThan(10);
  expect(ids).not.toContain(17);
});
