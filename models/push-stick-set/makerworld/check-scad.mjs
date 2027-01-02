// Renders push-stick-set.scad with the installed OpenSCAD and compares every part
// with the parts the site's own code builds, at the defaults, at each setting's
// limits and for some combinations.
//   node models/push-stick-set/makerworld/check-scad.mjs [--verbose]
// Takes about a minute. The setups are shared out over a few processes.
// A pass here does not prove the file runs in MakerWorld's customizer.
import { execFile, fork } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import Module from "manifold-3d-v4";
import { buildParts, defaultParams, readJson, root } from "../../../scripts/slice/parts.mjs";

const run = promisify(execFile);
const WORKERS = 5;
const shard = process.env.SCAD_SHARD === undefined ? null : Number(process.env.SCAD_SHARD);
const verbose = process.argv.includes("--verbose");
const scad = path.join(import.meta.dirname, "push-stick-set.scad");
const published = path.join(root, "public/models/push-stick-set");
const model = readJson(path.join(published, "model.json"));
const g = model.geometry;
const keys = model.parts.map(({ key }) => key);
const wasm = await Module();
wasm.setup();
const { Manifold, Mesh } = wasm;

// Setting in the .scad file -> parameter in the site's model.
const NAMES = {
  thin_thickness: "thinThickness", medium_thickness: "mediumThickness", thick_thickness: "thickThickness", extra_thickness: "extraThickness",
  stick_length: "stickLength", body_height: "bodyHeight", handle_height: "handleHeight", handle_lean: "handleLean", edge_round: "edgeRound",
  cutout_style: "cutouts", cutout_size: "cutoutSize", foot_fit: "footClearance", foot_height: "footHeight", hook_depth: "hookDepth",
  slot_depth: "caddyDepth", slot_play: "slotClearance",
};
const STYLES = ["solid", "honeycomb", "circles", "windows"];
const source = fs.readFileSync(scad, "utf8");
const ranges = Object.fromEntries([...source.matchAll(/^(\w+) = [\d.]+; \/\/ \[([\d.]+):[\d.]+:([\d.]+)\]/gm)].map(([, name, min, max]) => [name, [Number(min), Number(max)]]));

const cases = [["defaults", {}]];
for (const [name, limits] of Object.entries(ranges)) for (const value of limits) cases.push([`${name}=${value}`, { [name]: value }]);
for (const cutout_style of STYLES) if (cutout_style !== "honeycomb") cases.push([cutout_style, { cutout_style }]);
const low = Object.fromEntries(Object.entries(ranges).map(([name, [min]]) => [name, min]));
const high = Object.fromEntries(Object.entries(ranges).map(([name, [, max]]) => [name, max]));
for (const cutout_style of STYLES) cases.push([`all smallest, ${cutout_style}`, { ...low, cutout_style }], [`all largest, ${cutout_style}`, { ...high, cutout_style }]);
cases.push(
  ["short and steep", { stick_length: 180, handle_lean: 25, handle_height: 160 }],
  ["tall foot, low body", { foot_height: 12, body_height: 24, foot_fit: 0.3 }],
  ["tall body, low handle", { body_height: 50, handle_height: 106 }],
  ["short windows", { stick_length: 180, cutout_style: "windows", body_height: 24 }],
  ["small circles, tall", { cutout_style: "circles", cutout_size: 6, handle_height: 160, body_height: 50 }],
  ["thin everything, big rounding", { edge_round: 6, thin_thickness: 2.4, medium_thickness: 2.4 }],
);

/** The site's parameters for the same settings, after the .scad file's own safe limits. */
function siteParams(settings) {
  const p = defaultParams(model);
  for (const [name, value] of Object.entries(settings)) p[NAMES[name]] = name === "cutout_style" ? STYLES.indexOf(value) : value;
  p.bodyHeight = Math.max(p.bodyHeight, p.footHeight + g.tabDepth + p.footClearance + 9);
  p.handleHeight = Math.min(Math.max(p.handleHeight, p.bodyHeight + g.handleWidth + g.crotchRadius + 30), g.bedSize - 2 * g.bedMargin - p.hookDepth);
  const toe = Math.min(p.bodyHeight, p.footHeight + g.tabDepth + p.footClearance + g.minimumWall);
  const taper = Math.min(g.toeTaper, p.stickLength / 2);
  const clear = toe + (p.bodyHeight - toe) * (1 - (1 - g.frontOverhang / taper) ** 2);
  p.caddyDepth = Math.min(p.caddyDepth, Math.floor(clear - 2));
  return p;
}

/** Solid from a binary STL; throws unless every edge is shared by exactly two facets. */
function solid(bytes) {
  const count = bytes.readUInt32LE(80);
  const ids = new Map();
  const points = [];
  const triangles = [];
  for (let i = 0; i < count; i += 1) for (let j = 0; j < 3; j += 1) {
    const at = 84 + i * 50 + 12 + j * 12;
    const xyz = [0, 4, 8].map((o) => bytes.readFloatLE(at + o));
    const key = xyz.join();
    if (!ids.has(key)) { ids.set(key, ids.size); points.push(...xyz); }
    triangles.push(ids.get(key));
    // Rounding to STL precision can flatten a tiny facet to nothing; slicers drop those too.
    if (j === 2 && new Set(triangles.slice(-3)).size < 3) triangles.length -= 3;
  }
  const edges = new Map();
  for (let i = 0; i < triangles.length; i += 3) for (let j = 0; j < 3; j += 1) {
    const key = `${triangles[i + j]}>${triangles[i + (j + 1) % 3]}`;
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  for (const [key, n] of edges) if (n !== 1 || edges.get(key.split(">").reverse().join(">")) !== 1) throw Error("not watertight");
  return new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(points), triVerts: Uint32Array.from(triangles) }));
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "push-stick-scad-"));
const literal = (value) => (typeof value === "string" ? JSON.stringify(value) : String(value));
async function render(name, settings, file = scad) {
  const out = path.join(work, `${name}.stl`.replaceAll(" ", "_"));
  const args = Object.entries(settings).flatMap(([key, value]) => ["-D", `${key}=${literal(value)}`]);
  await run("openscad", ["--backend=manifold", "--hardwarnings", "--export-format", "binstl", ...args, "-o", out, file]);
  return fs.readFileSync(out);
}
/** Plastic in one solid but not the other, both ways, in mm³. */
const difference = (a, b) => a.subtract(b).volume() + b.subtract(a).volume();

let failures = 0;
const report = (ok, text) => { if (!ok) failures += 1; if (!ok || verbose) console.log(`${ok ? "PASS" : "FAIL"} ${text}`); };
const STICKS = ["thin", "medium", "thick", "extra"];

async function checkCase([name, settings], index) {
  const params = siteParams(settings);
  const site = new Map((await buildParts(model, params)).map(({ key, stl }) => [key, stl]));
  const files = await Promise.all(keys.map((part) => render(`${index}-${part}`, { ...settings, part })));
  const mine = {};
  let worst = 0;
  for (const [i, key] of keys.entries()) {
    try {
      const ours = solid(files[i]);
      const theirs = solid(name === "defaults" ? fs.readFileSync(path.join(published, model.parts[i].fileName)) : site.get(key));
      mine[key] = ours;
      const bodies = ours.decompose().length;
      const [a, b] = [ours.boundingBox(), theirs.boundingBox()];
      const bounds = Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k])]));
      const off = difference(ours, theirs);
      const share = off / theirs.volume();
      worst = Math.max(worst, share);
      // The honeycomb keeps border cells by width, the site by area, so a few
      // border openings differ. Everything else should be the same shape.
      const honeycomb = key.startsWith("stick") && STYLES[params.cutouts] === "honeycomb";
      const limit = !key.startsWith("stick") ? 0.0005 : !honeycomb ? 0.005 : name === "defaults" ? 0.02 : 0.1;
      if (name === "defaults" && honeycomb) {
        const openings = [theirs.subtract(ours), ours.subtract(theirs)].map((part) => part.decompose().filter((piece) => piece.volume() > theirs.boundingBox().max[2]).length);
        report(openings[0] === 1 && openings[1] === 0, `${name}: ${key} has ${openings[0]} extra and ${openings[1]} missing border openings over 1 mm²`);
      }
      const ok = bodies === 1 && bounds < 0.01 && share < limit && Math.abs(a.min[2]) < 0.001;
      report(ok, `${name}: ${key} has ${bodies} body, bounds differ ${bounds.toFixed(4)} mm, ${off.toFixed(1)} mm³ differs (${(share * 100).toFixed(3)}%)`);
    } catch (error) {
      report(false, `${name}: ${key} ${error.message}`);
    }
  }
  // The foot sits in its socket without touching, and touches once it has slid past the gap.
  const gap = params.footClearance / Math.cos(Math.atan((g.tabWidth - g.tabNeck) / 2 / g.tabDepth));
  for (const key of STICKS) {
    const [stick, foot] = [mine[`stick-${key}`], mine[`foot-${key}`]];
    if (!stick || !foot) continue;
    const hit = (dx) => stick.intersect(foot.translate([dx, 0, 0])).volume();
    const free = Math.max(hit(0), gap > 0.01 ? Math.max(hit(gap - 0.01), hit(0.01 - gap)) : 0);
    const caught = Math.min(hit(gap + 0.03), hit(-gap - 0.03));
    report(free < 0.05 && caught > 0.1, `${name}: ${key} foot fits with a ${params.footClearance} mm gap (${free.toFixed(3)} mm³ overlap inside it, ${caught.toFixed(2)} past it)`);
  }
  return worst;
}

try {
  if (shard !== null) {
    const worst = [];
    for (const [index, entry] of cases.entries()) if (index % WORKERS === shard) worst.push([await checkCase(entry, index), entry[0]]);
    process.send({ failures, worst });
  } else {
  const { stdout, stderr } = await run("openscad", ["--version"]);
  console.log((stdout + stderr).trim());
  // The comparison has to notice a small change: a 0.05 mm looser fit.
  const key = "stick-thin";
  const truth = solid(fs.readFileSync(path.join(published, model.parts.find((part) => part.key === key).fileName)));
  const [same, changed] = await Promise.all([render("same", { part: key }), render("changed", { part: key, foot_fit: 0.1 })]);
  const [base, moved] = [difference(solid(same), truth), difference(solid(changed), truth)];
  console.log(`Default ${key} differs by ${base.toFixed(2)} mm³; with the foot fit 0.05 mm looser, ${moved.toFixed(2)} mm³`);
  report(moved > base + 1, "the comparison notices a 0.05 mm change");

  // What MakerWorld calls: each plate holds the parts it should.
  const PLATES = [["fit-coupon"], ["foot-thin"], ["stick-thin"], ["stick-medium"], ["stick-thick"], ["stick-extra"], ["caddy"], ["foot-medium", "foot-thick", "foot-extra"]];
  await Promise.all(PLATES.map(async (parts, i) => {
    const wrapper = path.join(work, `plate${i + 1}.scad`);
    fs.writeFileSync(wrapper, `include <${scad}>\nmw_plate_${i + 1}();\n`);
    const plate = solid(await render(`plate${i + 1}`, {}, wrapper));
    const volume = parts.reduce((sum, part) => sum + solid(fs.readFileSync(path.join(published, model.parts.find((p) => p.key === part).fileName))).volume(), 0);
    const { min, max } = plate.boundingBox();
    const bodies = plate.decompose().length;
    report(bodies === parts.length && Math.abs(plate.volume() / volume - 1) < 0.05 && max[0] - min[0] <= 240.01 && max[1] - min[1] <= 235,
      `plate ${i + 1} holds ${parts.join(", ")} (${bodies} bodies, ${(max[0] - min[0]).toFixed(0)} × ${(max[1] - min[1]).toFixed(0)} mm)`);
  }));

  const results = await Promise.all(Array.from({ length: WORKERS }, (_, i) => new Promise((resolve, reject) => {
    const child = fork(import.meta.filename, process.argv.slice(2), { env: { ...process.env, SCAD_SHARD: String(i) } });
    let result;
    child.on("message", (message) => { result = message; });
    child.on("exit", (code) => (code === 0 && result ? resolve(result) : reject(Error(`worker ${i} stopped early`))));
  })));
  failures += results.reduce((sum, result) => sum + result.failures, 0);
  const worst = results.flatMap((result) => result.worst);
  worst.sort((a, b) => b[0] - a[0]);
  console.log(`Largest differences: ${worst.slice(0, 5).map(([share, name]) => `${name} ${(share * 100).toFixed(2)}%`).join("; ")}`);
  console.log(failures ? `${failures} check(s) failed` : `All ${cases.length} setups passed`);
  process.exitCode = failures ? 1 : 0;
  }
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
