// Builds the MakerWorld upload folder: a Bambu Studio project with every part on
// named plates (PLA parts and TPU feet on separate plates and filaments), the
// STLs, the listing text and the parametric source.
//   node models/push-stick-set/makerworld/build.mjs <new folder>
// Needs Bambu Studio. Nothing is uploaded or sent to a printer.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultParams, buildParts, readJson, root } from "../../../scripts/slice/parts.mjs";
import { flattenPreset, readFrom3mf, runStudio } from "../../../scripts/slice/studio.mjs";

const out = path.resolve(process.argv[2] ?? "");
if (!process.argv[2]) throw Error("Usage: build.mjs <new folder>");
if (fs.existsSync(out)) throw Error(`${out} already exists; choose a new folder`);

const PRINTER = "Bambu Lab P2S 0.4 nozzle";
const PROCESS = "0.20mm Standard @BBL P2S";
const FILAMENTS = ["Bambu PLA Tough+ @BBL P2S", "Bambu TPU 95A HF @BBL P2S"];
const COLORS = ["#F2754E", "#2D2F33"];
const BED = "Textured PEI Plate";
const OVERRIDES = { wall_loops: "3", sparse_infill_density: "20%", top_shell_layers: "5", bottom_shell_layers: "3", enable_support: "0" };
const [PLA, TPU] = [1, 2];

// The fit test comes first, so nobody prints seven hours of sticks to find the feet loose.
const PLATES = [
  { name: "1 Fit coupon - PLA", filament: PLA, parts: { "fit-coupon": "Foot fit coupon" } },
  { name: "2 Foot 1-8 in - TPU", filament: TPU, parts: { "foot-thin": "Foot 1-8 in (TPU)" } },
  { name: "3 Sticks 1-8 and 1-4 in - PLA", filament: PLA, parts: { "stick-thin": "Stick 1-8 in", "stick-medium": "Stick 1-4 in" } },
  { name: "4 Sticks 1-2 and 1 in - PLA", filament: PLA, parts: { "stick-thick": "Stick 1-2 in", "stick-extra": "Stick 1 in" } },
  { name: "5 Rack - PLA", filament: PLA, parts: { caddy: "Rack" } },
  { name: "6 Feet 1-4, 1-2 and 1 in - TPU", filament: TPU, parts: { "foot-medium": "Foot 1-4 in (TPU)", "foot-thick": "Foot 1-2 in (TPU)", "foot-extra": "Foot 1 in (TPU)" } },
];

const model = readJson(path.join(root, "public/models/push-stick-set/model.json"));
const built = new Map((await buildParts(model, defaultParams(model))).map((part) => [part.key, part.stl]));
const work = fs.mkdtempSync(path.join(os.tmpdir(), "push-stick-makerworld-"));
try {
  const save = (name, value) => {
    const file = path.join(work, name);
    fs.writeFileSync(file, Buffer.isBuffer(value) ? value : JSON.stringify(value));
    return file;
  };
  const process3 = flattenPreset("process", PROCESS);
  const changed = Object.entries(OVERRIDES).filter(([key, value]) => String(process3[key]) !== value);
  Object.assign(process3, Object.fromEntries(changed));
  process3.different_settings_to_system = [changed.map(([key]) => key).join(";")];
  const settings = [save("machine.json", flattenPreset("machine", PRINTER)), save("process.json", process3)].join(";");
  const filaments = FILAMENTS.map((name, i) => save(`filament${i + 1}.json`, { ...flattenPreset("filament", name), filament_colour: [COLORS[i]] })).join(";");
  const list = save("plates.json", {
    plates: PLATES.map(({ name, filament, parts }) => ({
      plate_name: name,
      need_arrange: true,
      objects: Object.entries(parts).map(([key, label]) => ({ path: save(`${label}.stl`, built.get(key)), count: 1, filaments: [filament] })),
    })),
  });
  const project = path.join(work, "project.3mf");
  const made = await runStudio(["--curr-bed-type", BED, "--load-settings", settings, "--load-filaments", filaments,
    "--load-assemble-list", list, "--export-3mf", "project.3mf"], work);
  if (made.result?.return_code !== 0) throw Error(`Project failed: ${made.result?.error_string}\n${made.log.slice(-3000)}`);
  // The command line sizes the per-filament lists for one filament, which stops
  // the TPU plates from slicing. Give both filaments an entry, and a color each.
  const config = "Metadata/project_settings.config";
  const values = JSON.parse(await readFrom3mf(project, config));
  Object.assign(values, {
    filament_map: ["1", "1"],
    filament_map_2: ["1", "1"],
    filament_colour: COLORS,
    filament_multi_colour: COLORS,
    filament_colour_type: ["1", "1"],
    flush_volumes_matrix: ["0", "280", "280", "0"],
    flush_volumes_vector: ["140", "140", "140", "140"],
  });
  fs.mkdirSync(path.join(work, "Metadata"), { recursive: true });
  fs.writeFileSync(path.join(work, config), JSON.stringify(values, null, 4));
  // Studio numbers the copies of each object; there is only one of each here.
  const names = "Metadata/model_settings.config";
  const renamed = (await readFrom3mf(project, names)).replace(/(key="name" value="[^"]+?)(?:_1|\.stl)"/g, '$1"');
  fs.writeFileSync(path.join(work, names), renamed);
  execFileSync("zip", ["-q", project, config, names], { cwd: work });
  // Reopen the finished project, the way a downloader would, and slice every plate.
  const sliced = await runStudio(["--slice", "0", "--export-3mf", "sliced.3mf", project], work);
  if (sliced.result?.return_code !== 0) throw Error(`Slicing failed: ${sliced.result?.error_string}\n${sliced.log.slice(-3000)}`);

  const info = await readFrom3mf(path.join(work, "sliced.3mf"), "Metadata/slice_info.config");
  const plates = sliced.result.sliced_plates.map((plate, i) => ({
    name: PLATES[i].name,
    seconds: Math.round(plate.total_predication),
    filaments: plate.filaments.map(({ id, total_used_g }) => ({ filament: FILAMENTS[id - 1] ?? id, grams: Number(total_used_g.toFixed(2)) })),
    parts: plate.objects.map(({ name }) => name),
  }));
  const problems = PLATES.flatMap(({ name, filament, parts }, i) => {
    const plate = plates[i];
    const expected = Object.values(parts).sort().join();
    const actual = (plate?.parts ?? []).toSorted().join();
    const used = plate?.filaments.map((f) => f.filament).join();
    return [
      ...(expected === actual ? [] : [`${name}: parts are ${actual}`]),
      ...(used === FILAMENTS[filament - 1] ? [] : [`${name}: filament is ${used}`]),
    ];
  });
  const report = {
    studioVersion: info.match(/X-BBL-Client-Version" value="([^"]+)"/)?.[1] ?? null,
    printer: PRINTER, process: PROCESS, bed: BED, overrides: Object.fromEntries(changed), plates,
    seconds: plates.reduce((sum, plate) => sum + plate.seconds, 0),
    warnings: [...sliced.warnings.map(({ plate, text }) => `plate ${plate}: ${text}`), ...new Set([...info.matchAll(/<warning msg="([^"]+)"/g)].map((m) => m[1]))],
    problems,
  };
  console.log(JSON.stringify(report, null, 2));
  if (problems.length) throw Error("The project is not what was asked for; nothing was written");

  const here = import.meta.dirname;
  const published = path.join(root, "public/models/push-stick-set");
  const copy = (from, to) => {
    fs.mkdirSync(path.dirname(path.join(out, to)), { recursive: true });
    fs.copyFileSync(from, path.join(out, to));
  };
  copy(project, "push-stick-set-makerworld.3mf");
  fs.writeFileSync(path.join(out, "slice-report.json"), `${JSON.stringify(report, null, 2)}\n`);
  for (const { key, fileName } of model.parts) {
    if (!built.get(key).equals(fs.readFileSync(path.join(published, fileName)))) throw Error(`${fileName} is out of date`);
    copy(path.join(published, fileName), `stl/${fileName}`);
  }
  copy(path.join(here, "README.md"), "README.md");
  copy(path.join(here, "push-stick-set.scad"), "customizer-UNTESTED/push-stick-set.scad");
  const time = (seconds) => `${Math.floor(Math.round(seconds / 60) / 60)} h ${Math.round(seconds / 60) % 60} min`;
  const rows = plates.map((plate) => `| ${plate.name.replace(/ - .*/, "")} | ${plate.filaments[0].filament.replace(/ @.*/, "")} | ${time(plate.seconds)} | ${plate.filaments[0].grams.toFixed(1)} g |`);
  const grams = (name) => plates.flatMap((plate) => plate.filaments).filter((f) => f.filament === name).reduce((sum, f) => sum + f.grams, 0).toFixed(0);
  rows.push(`| Total | ${grams(FILAMENTS[0])} g PLA, ${grams(FILAMENTS[1])} g TPU | ${time(report.seconds)} | ${(Number(grams(FILAMENTS[0])) + Number(grams(FILAMENTS[1])))} g |`);
  fs.writeFileSync(path.join(out, "listing.md"), fs.readFileSync(path.join(here, "listing.md"), "utf8").replace("PLATE_TABLE", rows.join("\n")));
  fs.mkdirSync(path.join(out, "images"));
  execFileSync("sips", ["-s", "format", "png", path.join(published, "images/studio.webp"), "--out", path.join(out, "images/computer-render.png")], { stdio: "ignore" });
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
