import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildParts, readJson, root } from "./parts.mjs";
import { readFrom3mf, runStudio, writePresets } from "./studio.mjs";

/** Shared defaults with the model's own print.json on top. */
export function printSettings(dir) {
  const own = path.join(dir, "print.json");
  return {
    ...readJson(path.join(root, "public/models/print-defaults.json")),
    ...(fs.existsSync(own) ? readJson(own) : {}),
  };
}

/** The STLs that go in the project, plus a fingerprint of everything the report depends on. */
export async function sliceInput({ model, dir, built: own }, params) {
  const settings = printSettings(dir);
  // Test prints bring their own parts.
  const built = own ?? await buildParts(model, params);
  const unknown = (settings.parts ?? []).filter(key => !built.some(part => part.key === key));
  if (unknown.length) throw Error(`print.json names unknown parts: ${unknown.join(", ")}`);
  const parts = built
    .filter(part => !settings.parts || settings.parts.includes(part.key))
    .flatMap(part => {
      const quantity = part.quantity ?? model.parts?.find(({ key }) => key === part.key)?.quantity ?? 1;
      return Array.from({ length: quantity }, (_, i) =>
        ({ ...part, name: `${model.id}-${part.key}${i ? `-${i + 1}` : ""}.stl` }));
    });
  const hash = createHash("sha256").update(JSON.stringify(settings));
  for (const part of parts) hash.update(part.name).update(part.stl);
  return { settings, parts, inputHash: hash.digest("hex") };
}

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const round = (value, digits = 0) => Number(value.toFixed(digits));
const supportSeconds = plates => sum(plates, ({ feature_type_times: times = {} }) =>
  (times.Support ?? 0) + (times["Support interface"] ?? 0) + (times["Support transition"] ?? 0));
const grams = plate => sum(plate.filaments ?? [], filament => filament.total_used_g);

function describeWarning(code, { bed, filament }) {
  if (code !== "bed_temperature_too_high_than_filament") {
    return { level: "problem", code, message: code };
  }
  return {
    level: "notice",
    code,
    message: `The ${bed.temperature} °C bed is at or above the ${filament.softensAt} °C softening point of ` +
      `${filament.name}. This is Bambu's own preset for this plate. Heat can soften filament before ` +
      "it reaches the nozzle and clog it, so consider opening the front door on long prints.",
  };
}

const plateTemperatureKey = {
  "Textured PEI Plate": "textured_plate_temp",
  "Supertack Plate": "supertack_plate_temp",
  "High Temp Plate": "hot_plate_temp",
  "Engineering Plate": "eng_plate_temp",
  "Cool Plate": "cool_plate_temp",
};

/**
 * Arranges and slices one model. Writes the ready-to-open project to
 * `projectFile` (without G-code) and returns the report.
 */
export async function sliceModel(entry, params, projectFile) {
  const { settings, parts, inputHash } = await sliceInput(entry, params);
  const bedKey = plateTemperatureKey[settings.bed];
  if (!bedKey) throw Error(`Unknown bed "${settings.bed}"`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "slice-"));
  try {
    const presets = writePresets(settings, work);
    for (const part of parts) fs.writeFileSync(path.join(work, part.name), part.stl);

    const arrange = async (names, { settings: process, filament } = presets, project = "project.3mf") => {
      const { result } = await runStudio([
        "--curr-bed-type", settings.bed,
        "--load-settings", process, "--load-filaments", filament,
        "--arrange", "1", "--export-3mf", project,
        ...names.map(name => path.join(work, name)),
      ], work);
      if (result.return_code !== 0) throw Error(`Arranging failed: ${result.error_string}`);
    };
    const slice = async (supports, project = "project.3mf") => {
      const { result, warnings } = await runStudio([
        `--enable-support=${supports ? 1 : 0}`, "--slice", "0", "--export-3mf", "sliced.3mf",
        path.join(work, project),
      ], work);
      return { result, warnings, plates: result.sliced_plates ?? [] };
    };
    const names = parts.map(part => part.name);
    const placedOn = plates => new Set(plates.flatMap(plate => plate.objects.map(object => object.name)));

    await arrange(names);
    let main = await slice(settings.supports);
    // Studio reports success even when it leaves a part off every plate.
    let placed = placedOn(main.plates);
    let unplaced = names.filter(name => !placed.has(name));
    if (unplaced.length) {
      // Studio stops at an empty first plate, so test the parts one by one.
      if (!placed.size) {
        for (const name of names) {
          await arrange([name]);
          if (placedOn((await slice(settings.supports)).plates).has(name)) placed.add(name);
        }
        unplaced = names.filter(name => !placed.has(name));
      }
      if (placed.size) {
        await arrange([...placed]);
        main = await slice(settings.supports);
        const missing = [...placed].filter(name => !placedOn(main.plates).has(name));
        if (missing.length) throw Error(`Studio dropped parts that fit alone: ${missing.join(", ")}`);
      }
    }
    if (placed.size && main.result.return_code !== 0) {
      throw Error(`Slicing failed: ${main.result.error_string}`);
    }

    const label = name => name.slice(entry.id.length + 1, -4);
    const { filament, process: preset } = presets.values;
    const bed = { name: settings.bed, temperature: Number(filament[bedKey][0]) };
    const material = { name: settings.filament, softensAt: Number(filament.temperature_vitrification[0]) };
    const report = {
      modelId: entry.id,
      studioVersion: null,
      inputHash,
      params,
      settings: {
        printer: settings.printer,
        process: settings.process,
        layerHeight: Number(preset.layer_height),
        filament: settings.filament,
        bed,
        walls: settings.walls,
        infillPercent: settings.infillPercent,
        supports: settings.supports,
        notes: settings.notes,
      },
      plates: [],
      seconds: 0,
      grams: 0,
      unplaced: unplaced.map(label),
      supportCheck: null,
      warnings: unplaced.length ? [{
        level: "problem",
        code: "does_not_fit",
        message: `Too large for the bed: ${unplaced.map(label).join(", ")}.`,
      }] : [],
      projectFile: null,
    };
    if (!placed.size) return report;

    const info = await readFrom3mf(path.join(work, "sliced.3mf"), "Metadata/slice_info.config");
    report.studioVersion = info.match(/X-BBL-Client-Version" value="([^"]+)"/)?.[1] ?? null;
    report.plates = main.plates.map(plate => ({
      seconds: round(plate.total_predication),
      grams: round(grams(plate), 2),
      parts: plate.objects.map(object => label(object.name)),
    }));
    report.seconds = sum(report.plates, plate => plate.seconds);
    report.grams = round(sum(report.plates, plate => plate.grams), 2);

    // Slice the other way too: Studio only looks for floating areas with
    // supports off, and only shows where support would go with them on.
    let base = main;
    let other = await slice(!settings.supports);
    if (other.result.return_code !== 0 && !settings.supports) {
      // On a full plate the supports of neighboring parts can collide. Compare
      // on plates arranged with room for them; the project itself stays as it is.
      const roomy = path.join(work, "roomy");
      fs.mkdirSync(roomy);
      await arrange([...placed], writePresets({ ...settings, supports: true }, roomy), "roomy.3mf");
      base = await slice(false, "roomy.3mf");
      if (base.result.return_code !== 0) throw Error(`Support check failed: ${base.result.error_string}`);
      other = await slice(true, "roomy.3mf");
    }
    if (other.result.return_code !== 0) throw Error(`Support check failed: ${other.result.error_string}`);
    const [off, on] = settings.supports ? [other, base] : [base, other];
    const isFloating = ({ text }) => /re-orient the object or enable support/.test(text);
    const seconds = supportSeconds(on.plates);
    report.supportCheck = {
      floating: [...new Set(off.warnings.filter(isFloating).map(({ text }) =>
        text.replace(/^It seems object (.+)\.stl has (.+?)\. Please.*$/,
          (_, name, issue) => `${name.slice(entry.id.length + 1)}: ${issue}`)))],
      supportSeconds: round(seconds),
      supportGrams: seconds ? round(sum(on.plates, grams) - sum(off.plates, grams), 2) : 0,
    };
    if (!settings.supports) {
      for (const issue of report.supportCheck.floating) {
        report.warnings.push({ level: "problem", code: "floating", message: `Needs support: ${issue}.` });
      }
    }
    for (const { text } of main.warnings.filter(warning => !isFloating(warning))) {
      report.warnings.push({ level: "problem", code: "slicer", message: text });
    }
    const codes = new Set([...info.matchAll(/<warning msg="([^"]+)"/g)].map(match => match[1]));
    for (const code of codes) report.warnings.push(describeWarning(code, { bed, filament: material }));

    fs.mkdirSync(path.dirname(projectFile), { recursive: true });
    fs.copyFileSync(path.join(work, "project.3mf"), projectFile);
    report.projectFile = path.basename(projectFile);
    return report;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
