import { expect, test } from "@playwright/test";
import { cleanTriangles, countOpenEdges } from "../../src/cleanTriangles.mjs";
import { buildParts, defaultParams, loadCatalog } from "../../scripts/slice/parts.mjs";

const [a, b, c, d] = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]];
const middle = [5, 0, 0];
const flat = (list: number[][]) => list.flat();

// An extra corner on edge a-b is used by only one of the two faces there.
// The flat triangle a-b-middle is all that joins them.
test("a sliver that holds a closed mesh together survives the export", () => {
  const mesh = [
    ...flat([a, c, b]), ...flat([a, middle, d]), ...flat([middle, b, d]),
    ...flat([b, c, d]), ...flat([a, d, c]), ...flat([a, b, middle]),
  ];
  expect(countOpenEdges(mesh)).toBe(0);
  expect(countOpenEdges(mesh.slice(0, -9))).toBe(3);
  expect(cleanTriangles(mesh)).toEqual(mesh);
});

test("collapsed triangles and slivers that hold nothing together are dropped", () => {
  const solid = [...flat([a, c, b]), ...flat([a, b, d]), ...flat([b, c, d]), ...flat([a, d, c])];
  expect(countOpenEdges(solid)).toBe(0);
  expect(cleanTriangles([...solid, ...flat([a, a, b])])).toEqual(solid);
  expect(cleanTriangles([...solid, ...flat([a, middle, b]), ...flat([a, b, middle])])).toEqual(solid);
});

// Both lost a triangle at these sizes, which left a hole in the STL.
for (const [id, changed] of [
  ["sandpaper-box-upright", { length: 120 }],
  ["push-stick-set", { handleHeight: 100 }],
] as const) {
  test(`${id} exports closed parts at ${JSON.stringify(changed)}`, async () => {
    const { model } = loadCatalog().find((entry: { id: string }) => entry.id === id)!;
    for (const { key, stl } of await buildParts(model, { ...defaultParams(model), ...changed })) {
      const corners: number[] = [];
      for (let at = 84; at < stl.length; at += 50) {
        for (let i = 0; i < 9; i += 1) corners.push(stl.readFloatLE(at + 12 + i * 4));
      }
      expect(countOpenEdges(corners), key).toBe(0);
    }
  });
}
