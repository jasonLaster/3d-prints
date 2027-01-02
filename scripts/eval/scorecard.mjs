// Measures one model in the working tree.
import { execFile, fork } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { countOpenEdges } from "../../src/cleanTriangles.mjs";
import { buildParts, defaultParams, loadCatalog, loadModelCode, root } from "../slice/parts.mjs";
import { printSettings, sliceInput, sliceModel } from "../slice/slice-model.mjs";

const SHARDS = 4;
const round = (value, digits) => Number(value.toFixed(digits));
const hash = text => createHash("sha256").update(text).digest("hex").slice(0, 12);

/** Changes when the measuring code does, so old and new scores are never mixed. */
export const evaluatorHash = () => hash([
  "scripts/eval/judge.mjs", "scripts/eval/scorecard.mjs", "scripts/slice/slice-model.mjs",
  "scripts/slice/studio.mjs", "src/cleanTriangles.mjs",
].map(file => fs.readFileSync(path.join(root, file), "utf8")).join("\0"));

export function findEntry(id) {
  const entry = loadCatalog().find(item => item.id === id);
  if (!entry) throw Error(`Unknown model id: ${id}`);
  return entry;
}

export function measureStl(stl) {
  const corners = new Float32Array(stl.readUInt32LE(80) * 9);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let volume = 0;
  for (let t = 0; t < corners.length; t += 9) {
    for (let i = 0; i < 9; i += 1) {
      const at = corners[t + i] = stl.readFloatLE(84 + (t / 9) * 50 + 12 + i * 4);
      min[i % 3] = Math.min(min[i % 3], at);
      max[i % 3] = Math.max(max[i % 3], at);
    }
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = corners.subarray(t, t + 9);
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return { openEdges: countOpenEdges(corners), volume: round(volume, 1), size: max.map((value, i) => round(value - min[i], 2)) };
}

/** The limits the app offers for each setting, which can depend on the others. */
async function editLimits(model) {
  const { getEditLimits, getPrintDefinition } = await loadModelCode();
  const definition = getPrintDefinition(model);
  return Object.fromEntries(model.parameters.map(({ key }) => [key, getEditLimits(definition, model, defaultParams(model), key)]));
}

/** What a person gets by editing one setting: five steps across its range, or every choice. */
export async function sweepJobs(model) {
  const { changeParam, getPrintDefinition } = await loadModelCode();
  const definition = getPrintDefinition(model);
  const defaults = defaultParams(model);
  const seen = new Set([JSON.stringify(defaults)]);
  const jobs = [];
  for (const [key, { min, max }] of Object.entries(await editLimits(model))) {
    const { step } = model.parameters.find(parameter => parameter.key === key).limits;
    const values = definition.parameters[key]?.options?.map(({ value }) => value) ??
      [0, 0.25, 0.5, 0.75, 1].map(f => round(f === 1 ? max : min + Math.round(((max - min) * f) / step) * step, 6));
    for (const value of values) {
      const params = changeParam(definition, model, defaults, key, value);
      if (seen.has(JSON.stringify(params))) continue;
      seen.add(JSON.stringify(params));
      jobs.push({ key, value: params[key], params });
    }
  }
  return jobs;
}

export async function runSweep(model, jobs) {
  const failures = [];
  for (const { key, value, params } of jobs) {
    try {
      for (const part of await buildParts(model, params)) {
        const { openEdges, volume } = measureStl(part.stl);
        if (openEdges) failures.push(`${key}=${value} ${part.key} open`);
        else if (!(volume > 0)) failures.push(`${key}=${value} ${part.key} empty or inside out`);
      }
    } catch (error) {
      failures.push(`${key}=${value} throws ${error.message.split("\n")[0]}`);
    }
  }
  return failures;
}

export async function sweep(model) {
  const jobs = await sweepJobs(model);
  const shards = await Promise.all(Array.from({ length: Math.min(SHARDS, jobs.length) }, (_, i) =>
    new Promise((resolve, reject) => {
      const child = fork(import.meta.filename, [model.id, String(i)]);
      let failures;
      child.on("message", message => { failures = message; });
      child.on("error", reject);
      child.on("exit", code => code || !failures ? reject(Error(`Size sweep stopped early (exit ${code})`)) : resolve(failures));
    })));
  return { built: jobs.length, failures: shards.flat().sort() };
}

const audit = ({ model, configPath }) => new Promise(resolve => {
  const script = model.scripts.find(({ name }) => name === "audit").path;
  execFile(process.execPath, [path.join(root, script), configPath], { cwd: root, maxBuffer: 1e8 }, (error, out) => {
    const lines = out.split("\n");
    resolve({
      exitCode: error ? error.code ?? 1 : 0,
      passed: lines.filter(line => /^PASS\b/.test(line)).length,
      failed: lines.filter(line => /^FAIL\b/.test(line)),
    });
  });
});

export async function scorecard(id) {
  const entry = findEntry(id);
  const { model, dir } = entry;
  const params = defaultParams(model);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "eval-"));
  try {
    const [audited, swept, report, built, input] = await Promise.all([
      audit(entry), sweep(model), sliceModel(entry, params, path.join(work, "project.3mf")),
      buildParts(model, params), sliceInput(entry, params),
    ]);
    const parts = built.map(({ key, stl }) => ({ key, ...measureStl(stl) }));
    const { notes, ...settings } = printSettings(dir);
    const auditScript = model.scripts.find(({ name }) => name === "audit").path;
    return {
      modelId: id,
      evaluator: evaluatorHash(),
      studioVersion: report.studioVersion,
      inputHash: input.inputHash,
      metrics: { seconds: report.seconds, grams: report.grams, plates: report.plates.length },
      problems: report.warnings.filter(({ level }) => level === "problem").map(({ message }) => message),
      audit: audited,
      parts,
      sweep: swept,
      contract: {
        settings,
        printed: input.parts.map(({ name }) => name),
        sizes: Object.fromEntries(parts.map(({ key, size }) => [key, size.join(" x ")])),
        parameters: Object.fromEntries(model.parameters.map(({ key, default: value, limits }) => [key, { default: value, ...limits }])),
        reachable: await editLimits(model),
        auditChecks: audited.passed,
        auditScript: hash(fs.readFileSync(path.join(root, auditScript), "utf8")),
        auditConfig: hash(JSON.stringify(model.audit ?? null)),
      },
    };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

if (process.send && process.argv[1] === import.meta.filename) {
  const { model } = findEntry(process.argv[2]);
  const shard = Number(process.argv[3]);
  process.send(await runSweep(model, (await sweepJobs(model)).filter((_, i) => i % SHARDS === shard)));
  process.disconnect();
}
