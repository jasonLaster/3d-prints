import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { goals, gateFailures, judge } from "./eval/judge.mjs";
import { scorecard, sweep } from "./eval/scorecard.mjs";
import { loadCatalog, readJson, root } from "./slice/parts.mjs";
import { studioInstalled } from "./slice/studio.mjs";

const usage = `Usage: npm run eval -- <model-id> [options]
  (no options)       Measure the model as it is now
  --start            Measure it and begin a climb from here (needs a clean git tree)
  --goal <goal>      Compare with the best version so far: ${Object.keys(goals).join(", ")}
  --note <text>      What this attempt changed, kept in the log
  --approve <why>    Count a "review" verdict as accepted. Only after the user agrees
  --catalog          List every model's time, plastic and failing sizes, to pick a target
Exit codes: 0 accepted, 1 not better or rejected, 2 needs review, 3 could not measure.
Climbs are kept in .eval/<model-id>/, which git ignores.`;

const minutes = seconds => `${Math.round(seconds / 60)} min`;

function printCard(card) {
  const { seconds, grams, plates } = card.metrics;
  console.log(`${card.modelId}: ${minutes(seconds)}, ${grams} g, ${plates} plate(s)`);
  console.log(`  audit: ${card.audit.passed} passed, ${card.audit.failed.length} failed`);
  console.log(`  sizes: ${card.sweep.failures.length} failures in ${card.sweep.built} settings tried`);
  for (const failure of card.sweep.failures) console.log(`    ${failure}`);
  for (const problem of [...gateFailures(card), ...card.problems]) console.log(`  PROBLEM ${problem}`);
}

async function catalog() {
  const queue = loadCatalog();
  const rows = [];
  const worker = async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const file = path.join(entry.dir, "slice.json");
      const { seconds = 0, grams = 0 } = fs.existsSync(file) ? readJson(file) : {};
      const { failures } = await sweep(entry.model);
      rows.push({ id: entry.id, time: minutes(seconds), grams, failures: failures.length });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.table(rows.sort((a, b) => b.failures - a.failures));
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      start: { type: "boolean" }, goal: { type: "string" }, note: { type: "string" },
      approve: { type: "string" }, catalog: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (values.catalog) return catalog();
  const [id] = positionals;
  if (values.help || positionals.length !== 1) {
    console.log(usage);
    process.exitCode = values.help ? 0 : 3;
    return;
  }
  if (!studioInstalled()) throw Error("Bambu Studio is not installed (set BAMBU_STUDIO_APP if it is somewhere else)");
  const dir = path.join(root, ".eval", id);
  const file = name => path.join(dir, `${name}.json`);
  const save = (name, card) => fs.writeFileSync(file(name), `${JSON.stringify(card, null, 2)}\n`);
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

  if (values.start) {
    if (git("status", "--porcelain")) throw Error("Commit or stash first, so the starting point can be rebuilt");
    const card = { ...await scorecard(id), commit: git("rev-parse", "HEAD") };
    printCard(card);
    const broken = gateFailures(card);
    if (broken.length) throw Error("Fix these before climbing from here");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    save("start", card);
    save("best", card);
    console.log("  climb started");
    return;
  }
  if (!values.goal) return printCard(await scorecard(id));
  if (!goals[values.goal]) throw Error(`Unknown goal "${values.goal}". Use ${Object.keys(goals).join(", ")}`);
  if (!fs.existsSync(file("best"))) throw Error(`Run npm run eval -- ${id} --start before changing the model`);

  const [start, best] = [readJson(file("start")), readJson(file("best"))];
  const candidate = await scorecard(id);
  printCard(candidate);
  const result = judge({ start, best, candidate, goal: values.goal });
  const approved = result.verdict === "review" && values.approve;
  const verdict = approved ? "accept" : result.verdict;
  const show = value => result.metric === "seconds" ? minutes(value) : value;
  console.log(`\n${verdict.toUpperCase()} ${result.metric}: ${show(result.from)} -> ${show(result.to)} (${(result.gain * 100).toFixed(1)}% better)`);
  for (const reason of result.rejected) console.log(`  rejected: ${reason}`);
  for (const reason of result.review) console.log(`  needs a person: ${reason}`);
  if (verdict === "accept") {
    save("best", candidate);
    // An approved change becomes the new agreement. The limits still count from the start.
    if (approved) save("start", { ...start, contract: candidate.contract, parts: candidate.parts });
    console.log("  Not measured: strength, and how printed parts fit. Commit this step before the next one.");
  }
  fs.appendFileSync(path.join(dir, "log.jsonl"), `${JSON.stringify({
    at: new Date().toISOString(), commit: git("rev-parse", "HEAD"), note: values.note, approve: values.approve,
    ...result, verdict, metrics: candidate.metrics, sweepFailures: candidate.sweep.failures.length, inputHash: candidate.inputHash,
  })}\n`);
  process.exitCode = verdict === "accept" ? 0 : verdict === "review" ? 2 : 1;
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 3;
}
