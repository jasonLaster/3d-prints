import fs from "node:fs";
import path from "node:path";
import { defaultParams, loadCatalog, readJson } from "./slice/parts.mjs";
import { sliceInput, sliceModel } from "./slice/slice-model.mjs";
import { studioInstalled } from "./slice/studio.mjs";

const usage = `Usage: npm run slice -- [model-id ...] [--check]
  Slices the named models, or the whole catalog, and writes slice.json and
  <model-id>.3mf next to each model. Nothing is sent to a printer.
  --check  Only report which saved results are out of date (no Bambu Studio needed).`;

const reportPath = entry => path.join(entry.dir, "slice.json");

export const formatTime = seconds => {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

/** Ids whose saved slice no longer matches the model's geometry or print settings. */
export async function staleSlices(entries) {
  const stale = [];
  for (const entry of entries) {
    const file = reportPath(entry);
    const { inputHash } = await sliceInput(entry, defaultParams(entry.model));
    if (!fs.existsSync(file) || readJson(file).inputHash !== inputHash) stale.push(entry.id);
  }
  return stale;
}

function print(report) {
  const { settings, supportCheck } = report;
  const total = report.plates.length
    ? `${formatTime(report.seconds)}, ${report.grams} g, ${report.plates.length} plate(s)`
    : "NOT SLICED";
  console.log(`\n${report.modelId}: ${total}`);
  console.log(`  ${settings.filament}, ${settings.layerHeight} mm, ${settings.walls} walls, ` +
    `${settings.infillPercent}% infill, supports ${settings.supports ? "on" : "off"}`);
  if (supportCheck?.supportSeconds) {
    console.log(`  support check: supports ${settings.supports ? "add" : "would add"} ` +
      `${formatTime(supportCheck.supportSeconds)}, ${supportCheck.supportGrams} g` +
      (supportCheck.floating.length ? ` (${supportCheck.floating.join("; ")})` : ""));
  }
  for (const { level, message } of report.warnings) console.log(`  ${level}: ${message}`);
}

async function main(args) {
  const flags = args.filter(arg => arg.startsWith("-"));
  const ids = args.filter(arg => !arg.startsWith("-"));
  if (flags.some(flag => flag !== "--check")) {
    console.log(usage);
    process.exitCode = flags.includes("--help") ? 0 : 1;
    return;
  }
  const catalog = loadCatalog();
  const unknown = ids.filter(id => !catalog.some(entry => entry.id === id));
  if (unknown.length) throw Error(`Unknown model id: ${unknown.join(", ")}`);
  const entries = ids.length ? catalog.filter(entry => ids.includes(entry.id)) : catalog;

  if (flags.includes("--check")) {
    const stale = await staleSlices(entries);
    console.log(stale.length ? `Out of date: ${stale.join(", ")}` : "All slice results are up to date");
    process.exitCode = stale.length ? 1 : 0;
    return;
  }
  if (!studioInstalled()) {
    throw Error("Bambu Studio is not installed (set BAMBU_STUDIO_APP if it is somewhere else)");
  }

  const reports = new Map();
  const queue = [...entries];
  const worker = async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const project = path.join(entry.dir, `${entry.id}.3mf`);
      try {
        const report = await sliceModel(entry, defaultParams(entry.model), project);
        if (!report.projectFile) fs.rmSync(project, { force: true });
        fs.writeFileSync(reportPath(entry), `${JSON.stringify(report, null, 2)}\n`);
        reports.set(entry.id, report);
      } catch (error) {
        console.error(`${entry.id}: ${error.message}`);
        process.exitCode = 1;
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  for (const { id } of entries) if (reports.has(id)) print(reports.get(id));
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) {
  await main(process.argv.slice(2));
}
