// Slices variants and shows where the time goes.
// usage: node models/sandpaper-box-mesh/sweep.mjs variants.json
// Each variant: { name, parts, params, geometry, walls, infillPercent, process }
// MODEL=sandpaper-box sweeps the solid box. KEEP=<folder> keeps the sliced files.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultParams, readJson, root } from "../../scripts/slice/parts.mjs";
import { printSettings, sliceInput } from "../../scripts/slice/slice-model.mjs";
import { runStudio, writePresets } from "../../scripts/slice/studio.mjs";

const source = path.join(root, "public/models", process.env.MODEL ?? "sandpaper-box-mesh");
const run = async ({ name, parts, params, geometry, ...settings }) => {
  const model = readJson(path.join(source, "model.json"));
  const { mesh, ...rest } = geometry ?? {};
  Object.assign(model.geometry, rest, mesh && { mesh: { ...model.geometry.mesh, ...mesh } });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-"));
  try {
    fs.writeFileSync(path.join(dir, "print.json"), JSON.stringify({ ...readJson(path.join(source, "print.json")), ...settings, parts }));
    const input = await sliceInput({ model, dir }, { ...defaultParams(model), ...params });
    const presets = writePresets(printSettings(dir), dir);
    for (const part of input.parts) fs.writeFileSync(path.join(dir, part.name), part.stl);
    const { result, warnings } = await runStudio(["--curr-bed-type", "Textured PEI Plate", "--load-settings", presets.settings,
      "--load-filaments", presets.filament, "--arrange", "1", "--slice", "0", "--export-3mf", "o.3mf",
      ...input.parts.map((part) => path.join(dir, part.name))], dir);
    const plates = result.sliced_plates ?? [];
    const times = {};
    for (const plate of plates) for (const [key, value] of Object.entries(plate.feature_type_times ?? {})) times[key] = (times[key] ?? 0) + value / 60;
    const sum = (pick) => plates.reduce((total, plate) => total + pick(plate), 0);
    const grams = sum((plate) => (plate.filaments ?? []).reduce((total, filament) => total + filament.total_used_g, 0));
    console.log(`${name.padEnd(40)} ${grams.toFixed(1)} g  ${Math.round(sum((plate) => plate.total_predication) / 60)} min  ` +
      Object.entries(times).filter(([, t]) => t >= 1).sort((a, b) => b[1] - a[1]).map(([key, t]) => `${key} ${t.toFixed(0)}`).join(", ") +
      (warnings.length ? `  WARN ${warnings.map(({ text }) => text).join("; ")}` : ""));
    if (process.env.KEEP) fs.cpSync(dir, path.join(process.env.KEEP, name.replaceAll(/[ \/]/g, "-")), { recursive: true });
  } catch (error) {
    console.log(`${name}: ${error.message}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const queue = readJson(process.argv[2]);
await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await run(queue.shift()); }));
