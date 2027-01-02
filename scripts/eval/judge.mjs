// Decides whether one scorecard beats another. No files, no Studio, so every rule is testable.

/** What each goal minimizes, and what it may not make worse. */
export const goals = {
  time: { metric: "seconds", guards: ["grams"] },
  plastic: { metric: "grams", guards: ["seconds"] },
  robust: { metric: "sweepFailures", guards: ["seconds", "grams"] },
};

/** Slicing repeats exactly, so this is about what is worth a change, not noise. */
export const MIN_GAIN = 0.01;
export const MAX_GUARD_LOSS = 0.01;
/** Strength is not measured, so a part that loses this much of itself needs a person. */
export const MAX_VOLUME_LOSS = 0.05;

const value = (card, metric) => metric === "sweepFailures" ? card.sweep.failures.length : card.metrics[metric];
const change = (from, to) => from === to ? 0 : (to - from) / from;
const added = (before, after) => after.filter(item => !before.includes(item));

/** Reasons a scorecard cannot count at all, whatever its numbers say. */
export function gateFailures(card) {
  const failures = [];
  if (card.audit.exitCode !== 0 || card.audit.failed.length) failures.push(`audit failed: ${card.audit.failed.join("; ") || `exit ${card.audit.exitCode}`}`);
  if (!card.audit.passed) failures.push("audit ran no checks");
  if (!card.parts.length) failures.push("no parts were built");
  for (const { key, openEdges, volume } of card.parts) {
    if (openEdges !== 0) failures.push(`${key} is not watertight (${openEdges} open edges)`);
    if (!(volume > 0)) failures.push(`${key} has no volume or is inside out`);
  }
  // A part that does not fit slices to 0 seconds and 0 grams, which would otherwise win.
  for (const metric of ["seconds", "grams"]) {
    if (!(card.metrics[metric] > 0) || !Number.isFinite(card.metrics[metric])) failures.push(`no usable slice: ${metric} is ${card.metrics[metric]}`);
  }
  if (!card.sweep.built) failures.push("the size sweep built nothing");
  return failures;
}

/** Everything that changed about what is being printed, as opposed to how well it prints. */
export function contractChanges(before, after) {
  const changes = [];
  const walk = (path, a, b) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) walk(path ? `${path}.${key}` : key, a[key], b[key]);
    } else changes.push(`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  };
  walk("", before, after);
  return changes;
}

export function thinnedParts(before, after) {
  return after.flatMap(({ key, volume }) => {
    const was = before.find(part => part.key === key)?.volume;
    const loss = was ? 1 - volume / was : 0;
    return loss > MAX_VOLUME_LOSS ? [`${key} has ${(loss * 100).toFixed(0)}% less solid volume, so it may be weaker`] : [];
  });
}

/**
 * `start` is where the climb began and `best` is the version to beat.
 * Limits are measured from `start`, so small losses cannot add up step by step.
 */
export function judge({ start, best, candidate, goal }) {
  const rule = goals[goal];
  if (!rule) throw Error(`Unknown goal "${goal}". Use ${Object.keys(goals).join(", ")}`);
  for (const card of [start, best]) {
    for (const key of ["modelId", "evaluator", "studioVersion"]) {
      if (card[key] !== candidate[key]) throw Error(`Cannot compare: ${key} changed from ${card[key]} to ${candidate[key]}. Start the climb again.`);
    }
  }
  const from = value(best, rule.metric);
  const to = value(candidate, rule.metric);
  const gain = -change(from, to);
  const rejected = gateFailures(candidate);
  const newProblems = added(start.problems, candidate.problems);
  if (newProblems.length) rejected.push(`new slicer problem: ${newProblems.join("; ")}`);
  const newFailures = added(start.sweep.failures, candidate.sweep.failures);
  if (newFailures.length) rejected.push(`breaks at other sizes: ${newFailures.join("; ")}`);
  for (const metric of rule.guards) {
    const loss = change(value(start, metric), value(candidate, metric));
    if (loss > MAX_GUARD_LOSS) rejected.push(`${metric} is ${(loss * 100).toFixed(1)}% worse than at the start`);
  }
  const review = [...contractChanges(start.contract, candidate.contract), ...thinnedParts(start.parts, candidate.parts)];
  const better = goal === "robust" ? to < from : gain >= MIN_GAIN;
  const verdict = rejected.length ? "reject" : !better ? (to > from ? "worse" : "no-gain") : review.length ? "review" : "accept";
  return { verdict, goal, metric: rule.metric, from, to, gain, rejected, review };
}
