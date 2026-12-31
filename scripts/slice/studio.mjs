// Runs the installed Bambu Studio from the command line. Never talks to a printer.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const app = process.env.BAMBU_STUDIO_APP ?? "/Applications/BambuStudio.app";
const binary = path.join(app, "Contents/MacOS/BambuStudio");
const profiles = path.join(app, "Contents/Resources/profiles/BBL");

export const studioInstalled = () => fs.existsSync(binary) && fs.existsSync(profiles);

let presetIndex;
function presets(kind) {
  presetIndex ??= {};
  return presetIndex[kind] ??= new Map(
    fs.readdirSync(path.join(profiles, kind), { recursive: true })
      .filter(file => file.endsWith(".json"))
      .map(file => JSON.parse(fs.readFileSync(path.join(profiles, kind, file), "utf8")))
      .filter(preset => preset.name)
      .map(preset => [preset.name, preset]));
}

/**
 * Resolves a preset the way Studio's PresetBundle does: parent first, then
 * `include` templates (the P2S start/end G-code lives in these), then its own
 * values. The CLI resolves neither key, so skipping one silently loses settings.
 */
export function flattenPreset(kind, name, all = presets(kind)) {
  const preset = all.get(name);
  if (!preset) throw Error(`Bambu Studio has no ${kind} preset named "${name}"`);
  const flat = preset.inherits ? flattenPreset(kind, preset.inherits, all) : {};
  for (const include of [preset.include ?? []].flat()) {
    const template = all.get(include);
    if (!template) throw Error(`Preset "${name}" includes missing template "${include}"`);
    Object.assign(flat, template);
  }
  Object.assign(flat, preset);
  delete flat.inherits;
  delete flat.include;
  return { ...flat, from: "system" };
}

/** "Bambu PLA Basic" -> the variant Studio ships for this printer and nozzle. */
function filamentPreset(filament, printer) {
  const matches = [...presets("filament").values()].filter(preset =>
    preset.name.split(" @")[0] === filament && preset.instantiation === "true" &&
    preset.compatible_printers?.includes(printer));
  if (matches.length !== 1) {
    throw Error(`Expected one "${filament}" preset for ${printer}, found ${matches.length}`);
  }
  return matches[0].name;
}

const processOverrides = settings => ({
  wall_loops: String(settings.walls),
  sparse_infill_density: `${settings.infillPercent}%`,
  // Studio rejects 100% infill with its default grid pattern.
  ...(settings.infillPercent === 100 && { sparse_infill_pattern: "zig-zag" }),
  top_shell_layers: String(settings.topLayers),
  bottom_shell_layers: String(settings.bottomLayers),
  enable_support: settings.supports ? "1" : "0",
});

/** Writes the three standalone preset files the CLI needs. */
export function writePresets(settings, dir) {
  const machine = flattenPreset("machine", settings.printer);
  const process = flattenPreset("process", settings.process);
  const filament = flattenPreset("filament", filamentPreset(settings.filament, settings.printer));
  const changed = Object.entries(processOverrides(settings))
    .filter(([key, value]) => String(process[key]) !== value);
  Object.assign(process, Object.fromEntries(changed));
  // Studio resets any project value that is not listed here to the system preset.
  if (changed.length) process.different_settings_to_system = [changed.map(([key]) => key).join(";")];
  const file = (name, value) => {
    const target = path.join(dir, name);
    fs.writeFileSync(target, JSON.stringify(value));
    return target;
  };
  return {
    settings: `${file("machine.json", machine)};${file("process.json", process)}`,
    filament: file("filament.json", filament),
    values: { machine, process, filament },
  };
}

const run = promisify(execFile);

/** Runs Studio in `dir` and returns its result.json plus slicing warnings from the log. */
export async function runStudio(args, dir) {
  const resultFile = path.join(dir, "result.json");
  fs.rmSync(resultFile, { force: true });
  let output;
  let failed;
  try {
    output = await run(binary, ["--debug", "2", "--outputdir", dir, ...args],
      { cwd: dir, maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60_000 });
  } catch (error) {
    if (error.stdout === undefined) throw error;
    failed = error;
    output = error;
  }
  const log = `${output.stdout}\n${output.stderr}`;
  const result = fs.existsSync(resultFile)
    ? JSON.parse(fs.readFileSync(resultFile, "utf8")) : null;
  if (failed && !result) throw Error(`Bambu Studio failed: ${failed.message}\n${log.slice(-2000)}`);
  // result.json keeps only the last warning per plate; the log has all of them.
  const warnings = [...log.matchAll(/plate (\d+): found (?:NON_CRITICAL )?slicing warnings: (.+)/g)]
    .map(([, plate, text]) => ({ plate: Number(plate), text: text.replace(/, no_check=.*$/, "").trim() }));
  return { result, warnings, log };
}

/** Reads one text file from a 3MF (a zip) with the system unzip. */
export async function readFrom3mf(file, entry) {
  const { stdout } = await run("unzip", ["-p", file, entry], { maxBuffer: 256 * 1024 * 1024 });
  return stdout;
}
