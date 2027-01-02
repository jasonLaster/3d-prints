// Slices one of each part with the installed Bambu Studio, reads the toolpaths
// back, and works out how hard the plastic that is really there has to work.
// It counts printed lines, not the outline of the STL, so thin walls and sparse
// infill are not mistaken for solid material.
//
//   node models/router-sled-riser-leg/strength.mjs [model.json] [print.json]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildParts, defaultParams, loadModelCode, readJson, root } from "../../scripts/slice/parts.mjs";
import { readFrom3mf, runStudio, writePresets } from "../../scripts/slice/studio.mjs";

const dir = path.join(root, "public/models/router-sled-riser-leg");
const model = readJson(path.resolve(process.argv[2] ?? path.join(dir, "model.json")));
const settings = {
  ...readJson(path.join(root, "public/models/print-defaults.json")),
  ...readJson(path.resolve(process.argv[3] ?? path.join(dir, "print.json"))),
};
const params = defaultParams(model);
const g = model.geometry;
const code = await loadModelCode();
const spec = code.getRouterSledRiserLegSpec({ ...params, boardThickness: 76.2 }, model);

// Loads on one foot, chosen on the heavy side (N).
const CLAMP = 1500; // a snug nut, about 2.5 N·m on a short wrench
const DOWN = 400; // someone leaning on one corner of the sled
const SIDE = 100; // more than friction allows: the feet slide on the bench first
// Bambu PLA Tough+ data sheet, tensile (MPa): along the layers, and across them.
// Printed PLA takes more when squeezed, so the clamp is judged by the first.
const ALONG = 34.9;
const ACROSS = 20.9;
const SPARE = 2;

const CELL = 0.2;
const BED = 128;

/** Turns an STL about Z and puts it in the middle of the bed. */
function placeStl(stl, degrees) {
  const out = Buffer.from(stl);
  const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  for (let at = 84; at < out.length; at += 50) {
    for (let corner = 0; corner < 4; corner += 1) {
      const p = at + corner * 12;
      const [x, y] = [out.readFloatLE(p), out.readFloatLE(p + 4)];
      const shift = corner ? BED : 0;
      out.writeFloatLE(x * c - y * s + shift, p);
      out.writeFloatLE(x * s + y * c + shift, p + 4);
    }
  }
  return out;
}

/** Every printed line of a part, in the part's own coordinates, by layer. */
async function toolpaths(key, stl, degrees) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "strength-"));
  try {
    const presets = writePresets({ ...settings, supports: false }, work);
    fs.writeFileSync(path.join(work, "part.stl"), placeStl(stl, degrees));
    const { result } = await runStudio([
      "--curr-bed-type", settings.bed, "--load-settings", presets.settings, "--load-filaments", presets.filament,
      "--arrange", "0", "--slice", "0", "--export-3mf", "out.3mf", path.join(work, "part.stl"),
    ], work);
    if (result.return_code !== 0) throw Error(`${key}: ${result.error_string}`);
    const gcode = await readFrom3mf(path.join(work, "out.3mf"), "Metadata/plate_1.gcode");
    const layers = [];
    let [x, y, z, height, width, kind] = [0, 0, 0, 0.2, 0.42, ""];
    for (const line of gcode.split("\n")) {
      if (line.startsWith("; FEATURE:")) kind = line.slice(11).trim();
      else if (line.startsWith("; LINE_WIDTH:")) width = Number(line.slice(13));
      else if (line.startsWith("; LAYER_HEIGHT:")) height = Number(line.slice(15));
      else if (line.startsWith("; Z_HEIGHT:")) { z = Number(line.slice(11)); layers.push({ z, height, lines: [] }); }
      else if (/^G[123] /.test(line)) {
        const word = (letter) => { const hit = line.match(new RegExp(` ${letter}(-?[\\d.]+)`)); return hit ? Number(hit[1]) : undefined; };
        const [nx, ny, e] = [word("X") ?? x, word("Y") ?? y, word("E") ?? 0];
        const real = layers.length && !/Custom|Skirt|Brim|Prime/.test(kind);
        if (real && e > 0 && (nx !== x || ny !== y)) {
          const { lines } = layers.at(-1);
          if (line.startsWith("G1")) lines.push([x, y, nx, ny, width]);
          else {
            const [cx, cy] = [x + (word("I") ?? 0), y + (word("J") ?? 0)];
            const r = Math.hypot(x - cx, y - cy);
            const from = Math.atan2(y - cy, x - cx);
            let sweep = Math.atan2(ny - cy, nx - cx) - from;
            if (line.startsWith("G3") && sweep <= 0) sweep += 2 * Math.PI;
            if (line.startsWith("G2") && sweep >= 0) sweep -= 2 * Math.PI;
            const n = Math.max(1, Math.ceil(Math.abs(sweep) / 0.15));
            for (let i = 0; i < n; i += 1) {
              const at = (t) => [cx + r * Math.cos(from + sweep * t), cy + r * Math.sin(from + sweep * t)];
              lines.push([...at(i / n), ...at((i + 1) / n), width]);
            }
          }
        }
        [x, y] = [nx, ny];
      }
    }
    const [s, c] = [Math.sin((-degrees * Math.PI) / 180), Math.cos((-degrees * Math.PI) / 180)];
    const back = (px, py) => [(px - BED) * c - (py - BED) * s, (px - BED) * s + (py - BED) * c];
    return layers.filter(({ lines }) => lines.length).map(({ lines, ...layer }) => ({
      ...layer, lines: lines.map(([a, b, d, e, w]) => [...back(a, b), ...back(d, e), w]),
    }));
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** The cells of one layer that hold plastic. */
function grid({ lines }, [x0, y0, x1, y1]) {
  const [nx, ny] = [Math.ceil((x1 - x0) / CELL), Math.ceil((y1 - y0) / CELL)];
  const cells = new Uint8Array(nx * ny);
  for (const [ax, ay, bx, by, w] of lines) {
    const r = w / 2;
    const [dx, dy] = [bx - ax, by - ay];
    const long = dx * dx + dy * dy || 1e-9;
    const clampI = (v, n) => Math.max(0, Math.min(n - 1, v));
    for (let i = clampI(Math.floor((Math.min(ax, bx) - r - x0) / CELL), nx); i <= clampI(Math.ceil((Math.max(ax, bx) + r - x0) / CELL), nx); i += 1) {
      for (let j = clampI(Math.floor((Math.min(ay, by) - r - y0) / CELL), ny); j <= clampI(Math.ceil((Math.max(ay, by) + r - y0) / CELL), ny); j += 1) {
        const [px, py] = [x0 + (i + 0.5) * CELL, y0 + (j + 0.5) * CELL];
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / long));
        if (Math.hypot(px - ax - t * dx, py - ay - t * dy) <= r) cells[i * ny + j] = 1;
      }
    }
  }
  return { cells, nx, ny, x0, y0 };
}

/** Area and bending stiffness of a set of [x, y, area] patches. */
function section(points) {
  let [a, mx, my] = [0, 0, 0];
  for (const [x, y, w] of points) { a += w; mx += x * w; my += y * w; }
  const [cx, cy] = [mx / a, my / a];
  let [ix, iy, ex, ey] = [0, 0, 0, 0];
  for (const [x, y, w] of points) {
    ix += w * (x - cx) ** 2; iy += w * (y - cy) ** 2;
    ex = Math.max(ex, Math.abs(x - cx)); ey = Math.max(ey, Math.abs(y - cy));
  }
  return { area: a, alongX: ix / ex, alongY: iy / ey };
}

const points = (layerGrid, keep = () => true) => {
  const out = [];
  const { cells, nx, ny, x0, y0 } = layerGrid;
  for (let i = 0; i < nx; i += 1) for (let j = 0; j < ny; j += 1) {
    if (!cells[i * ny + j]) continue;
    const [x, y] = [x0 + (i + 0.5) * CELL, y0 + (j + 0.5) * CELL];
    if (keep(x, y)) out.push([x, y, CELL * CELL]);
  }
  return out;
};

const rows = [];
let failed = false;
const row = (part, what, area, stress, strength) => {
  const spare = strength / stress;
  if (spare < SPARE) failed = true;
  rows.push({ part, what, "plastic mm²": Math.round(area), "stress MPa": Number(stress.toFixed(1)), "times spare": Number(spare.toFixed(1)) });
};

const washer = g.washerDiameter / 2;
const arm = spec.legBottom + spec.web + g.rail.shaftCenter; // bench to shaft, full stack
const parts = await buildParts(model, params);
await Promise.all(parts.map(async ({ key, stl }) => {
  const degrees = key === "leg" ? 40 : 0;
  const layers = await toolpaths(key, stl, degrees);
  // The leg lies with its top toward -Y.
  if (key === "leg") for (const { lines } of layers) for (const line of lines) { line[1] *= -1; line[3] *= -1; }
  if (key !== "leg") {
    const height = key === "shoe" ? g.shoeHeight : g.spacers[parts.findIndex((part) => part.key === key) - 2];
    const box = [-30, -45, 62, 45];
    let [clamp, down, bend] = [[Infinity], [Infinity], [Infinity]];
    for (const layer of layers) {
      if (layer.z > height + 0.01) continue;
      const cells = points(grid(layer, box));
      const all = section(cells);
      const nearBolt = cells.filter(([x, y]) => Math.hypot(x - g.boltX, y) <= washer).length * CELL * CELL;
      // Inside the shoe's pocket the bolt head fills the middle; the clamp starts at its roof.
      if ((key !== "shoe" || layer.z > spec.headDepth + 3 * g.layerHeight) && nearBolt < clamp[0]) clamp = [nearBolt];
      if (all.area < down[0]) down = [all.area];
      const worst = Math.min(all.alongX, all.alongY);
      if (worst < bend[0]) bend = [worst, all.area];
    }
    row(key, "bolt clamp", clamp[0], CLAMP / clamp[0], ALONG);
    row(key, "leaning + shove", bend[1], DOWN / down[0] + (SIDE * arm) / bend[0], ACROSS);
    return;
  }
  // The leg prints on its side: a layer is a slice along the rails.
  const half = spec.legLength / 2 + 2;
  const box = [-half, -5, half, spec.legHeight + 5];
  const stack = layers.map((layer) => ({ y: layer.z - layer.height / 2, height: layer.height, ...grid(layer, box) }));
  const cut = (axis, at) => stack.flatMap(({ cells, nx, ny, x0, y0, y, height }) => {
    const out = [];
    if (axis === "x") {
      const i = Math.floor((at - x0) / CELL);
      for (let j = 0; j < ny; j += 1) if (cells[i * ny + j]) out.push([y0 + (j + 0.5) * CELL, y, CELL * height]);
    } else {
      const j = Math.floor((at - y0) / CELL);
      for (let i = 0; i < nx; i += 1) if (cells[i * ny + j]) out.push([x0 + (i + 0.5) * CELL, y, CELL * height]);
    }
    return out;
  });
  const mid = spec.legThickness / 2;
  for (const side of [-1, 1]) {
    const bx = side * spec.boltOffset;
    let clamp = Infinity;
    for (let z = 0.3; z < g.barHeight - 0.2; z += CELL) {
      clamp = Math.min(clamp, cut("z", z).filter(([x, y]) => Math.hypot(x - bx, y - mid) <= washer).reduce((sum, [, , a]) => sum + a, 0));
    }
    row(`leg ${side < 0 ? "left" : "right"}`, "bolt clamp", clamp, CLAMP / clamp, ALONG);
  }
  // A shove bends the leg like a portal frame: nothing halfway between the
  // rails, rising evenly to the full moment under each rail.
  const moment = SIDE * arm;
  let bar = { stress: 0 };
  const edge = spec.railSpacing / 2 - g.rail.baseWidth / 2 - g.endWall - g.fillet;
  for (let x = -edge; x <= edge; x += 1) {
    const here = section(cut("x", x));
    const stress = (moment * Math.abs(x)) / (spec.railSpacing / 2) / here.alongX;
    if (stress > bar.stress) bar = { stress, area: here.area };
  }
  row("leg", "bar between the feet", bar.area, bar.stress, ALONG);
  let post = { area: Infinity };
  for (let z = spec.web + g.rail.baseThickness + 1; z < spec.web + g.rail.shaftCenter; z += 1) {
    const here = section(cut("z", z).filter(([x]) => x < 0));
    if (here.area < post.area) post = here;
  }
  row("leg", "posts beside the rail", post.area, DOWN / post.area + (SIDE * g.rail.shaftCenter) / post.alongX, ALONG);
}));
rows.sort((a, b) => a.part.localeCompare(b.part));
console.table(rows);
console.log(failed ? `FAIL something has less than ${SPARE}× spare` : `PASS everything has at least ${SPARE}× spare`);
if (failed) process.exit(1);
