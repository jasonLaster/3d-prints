// Fit library: what a clearance means for each kind of joint, what has actually
// been measured, and how a named fit becomes a number. No React and no storage
// here, so scripts and tests can use it directly.

export const FIT_NAMES = ["snug", "sliding", "loose"] as const;
export type FitName = (typeof FIT_NAMES)[number];

/** Tightest first. "wont-fit" can be recorded but is never offered as a fit. */
export const FIT_RESULTS = ["wont-fit", ...FIT_NAMES] as const;
export type FitResult = (typeof FIT_RESULTS)[number];

export const FIT_LABELS: Record<FitResult, string> = {
  "wont-fit": "Won't fit",
  snug: "Snug",
  sliding: "Sliding",
  loose: "Loose",
};

export const JOINT_TYPES = [
  "sliding-dovetail",
  "round-peg",
  "flat-tongue",
  "shaft-hole",
  "nut-pocket",
  "runner-slot",
] as const;
export type JointType = (typeof JOINT_TYPES)[number];

export type ClearanceMeaning = "per flank" | "per side" | "total" | "diametral";

export type JointDefinition = {
  label: string;
  /** How this joint's clearance is always stored in the library. */
  meaning: ClearanceMeaning;
  meaningDetail: string;
  /** Starting guesses, not measurements. Shown as "Default" wherever used. */
  defaults: Record<FitName, number>;
};

export const JOINTS: Record<JointType, JointDefinition> = {
  "sliding-dovetail": {
    label: "Sliding dovetail",
    meaning: "per flank",
    meaningDetail: "gap on each sloped flank, measured square to the flank",
    defaults: { snug: 0.2, sliding: 0.3, loose: 0.4 },
  },
  "round-peg": {
    label: "Round peg in a printed hole",
    meaning: "diametral",
    meaningDetail: "hole diameter minus peg diameter, both printed",
    defaults: { snug: 0.2, sliding: 0.3, loose: 0.5 },
  },
  "flat-tongue": {
    label: "Flat tongue in a slot",
    meaning: "total",
    meaningDetail: "slot width minus tongue thickness, both printed (both sides added together)",
    defaults: { snug: 0.2, sliding: 0.3, loose: 0.5 },
  },
  "shaft-hole": {
    label: "Bolt or metal shaft in a printed hole",
    meaning: "diametral",
    meaningDetail: "printed hole diameter minus the nominal bolt or shaft diameter",
    defaults: { snug: 0.2, sliding: 0.4, loose: 0.6 },
  },
  "nut-pocket": {
    label: "Nut in a printed pocket",
    meaning: "total",
    meaningDetail: "pocket across flats minus the nominal nut across flats",
    defaults: { snug: 0.1, sliding: 0.2, loose: 0.4 },
  },
  "runner-slot": {
    label: "Runner in a machined slot",
    meaning: "total",
    meaningDetail: "machined slot width minus the finished runner width",
    defaults: { snug: 0.1, sliding: 0.25, loose: 0.4 },
  },
};

/** null always means "not recorded". Never fill these in by guessing. */
export type PrintSetup = {
  printer: string | null;
  nozzleMm: number | null;
  material: string | null;
};

export const UNKNOWN_SETUP: PrintSetup = { printer: null, nozzleMm: null, material: null };

export type FitMeasurement = PrintSetup & {
  id: string;
  /** Day the result was reported, YYYY-MM-DD. */
  date: string;
  joint: JointType;
  /** Uses the joint's own meaning (see JOINTS). */
  clearanceMm: number;
  engagedLengthMm: number;
  result: FitResult;
  note: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRealDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

const MEASUREMENT_KEYS = [
  "id", "date", "joint", "clearanceMm", "engagedLengthMm", "result", "printer", "nozzleMm", "material", "note",
];

/** Returns every problem with a record, or an empty list when it is valid. */
export function getMeasurementProblems(value: unknown): string[] {
  if (!isRecord(value)) return ["is not an object"];
  const problems: string[] = [];
  const text = (key: string) => typeof value[key] === "string" && (value[key] as string).trim() !== "";
  const positive = (key: string) => typeof value[key] === "number" && Number.isFinite(value[key]) && (value[key] as number) > 0;
  if (!text("id")) problems.push("id is missing");
  if (!isRealDate(value.date)) problems.push("date must be a real YYYY-MM-DD day");
  if (!JOINT_TYPES.includes(value.joint as JointType)) problems.push("joint is not a known joint type");
  if (typeof value.clearanceMm !== "number" || !(value.clearanceMm >= 0 && value.clearanceMm <= 3)) {
    problems.push("clearance must be between 0 and 3 mm");
  }
  if (!positive("engagedLengthMm")) problems.push("engaged length must be more than 0 mm");
  if (!FIT_RESULTS.includes(value.result as FitResult)) problems.push("result is not a known result");
  if (value.printer !== null && !text("printer")) problems.push("printer must be text, or null when unknown");
  if (value.material !== null && !text("material")) problems.push("material must be text, or null when unknown");
  if (value.nozzleMm !== null && !positive("nozzleMm")) problems.push("nozzle must be more than 0 mm, or null when unknown");
  if (typeof value.note !== "string") problems.push("note must be text");
  for (const key of Object.keys(value)) {
    if (!MEASUREMENT_KEYS.includes(key)) problems.push(`"${key}" is not a known field`);
  }
  return problems;
}

export function isMeasurement(value: unknown): value is FitMeasurement {
  return getMeasurementProblems(value).length === 0;
}

const EPSILON = 1e-6;
const STEP = 0.05;
const round = (value: number) => Number(value.toFixed(4));
export const formatClearance = (value: number) => `${Number(value.toFixed(3)).toFixed(Math.abs(value * 100 - Math.round(value * 100)) < 0.01 ? 2 : 3)} mm`;

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

function compareSetup(measured: PrintSetup, current: PrintSetup) {
  let matches = 0;
  let conflicts = 0;
  const compare = <T,>(a: T | null, b: T | null, same: (a: T, b: T) => boolean) => {
    if (a === null || b === null) return;
    if (same(a, b)) matches += 1;
    else conflicts += 1;
  };
  compare(measured.printer, current.printer, (a, b) => normalize(a) === normalize(b));
  compare(measured.material, current.material, (a, b) => normalize(a) === normalize(b));
  compare(measured.nozzleMm, current.nozzleMm, (a, b) => Math.abs(a - b) < EPSILON);
  return { matches, conflicts };
}

export function describeSetup({ printer, nozzleMm, material }: PrintSetup) {
  return [
    printer ?? "printer unknown",
    nozzleMm === null ? "nozzle unknown" : `${nozzleMm} mm nozzle`,
    material ?? "material unknown",
  ].join(" · ");
}

export type ResolvedFit = {
  fit: FitName;
  /** Uses the joint's own meaning. */
  clearanceMm: number;
  source: "measured" | "default";
  /** The one print this number came from, when measured. */
  measurement: FitMeasurement | null;
  /** Plain-language limits on how far to trust the number. */
  caveats: string[];
};

export type FitContext = {
  measurements: readonly FitMeasurement[];
  setup: PrintSetup;
  engagedLengthMm?: number;
};

function measuredCaveats(chosen: FitMeasurement, compatible: FitMeasurement[], { setup, engagedLengthMm }: FitContext) {
  const caveats: string[] = [];
  const sameFit = compatible.filter((entry) => entry.result === chosen.result).length;
  if (sameFit === 1) caveats.push("One print only.");
  if (engagedLengthMm !== undefined && engagedLengthMm > chosen.engagedLengthMm * 1.5) {
    caveats.push(
      `Measured over ${round(chosen.engagedLengthMm)} mm; this joint engages ${Math.round(engagedLengthMm)} mm. A longer joint may need more room.`,
    );
  }
  const missing = [
    chosen.printer === null && "printer",
    chosen.nozzleMm === null && "nozzle",
    chosen.material === null && "material",
  ].filter((entry): entry is string => Boolean(entry));
  if (missing.length > 0) caveats.push(`Not recorded: ${missing.join(", ")}.`);
  const unset = [
    chosen.printer !== null && setup.printer === null && "printer",
    chosen.nozzleMm !== null && setup.nozzleMm === null && "nozzle",
    chosen.material !== null && setup.material === null && "material",
  ].filter((entry): entry is string => Boolean(entry));
  if (unset.length > 0) {
    caveats.push(`Measured with ${describeSetup(chosen)}. Set your ${unset.join(", ")} to check it applies.`);
  }
  if (compatible.some((entry) => Math.abs(entry.clearanceMm - chosen.clearanceMm) < 0.005 && entry.result !== chosen.result)) {
    caveats.push("Another print at this clearance gave a different result.");
  }
  return caveats;
}

/**
 * Turn all three named fits into clearances for one joint.
 *
 * A measured fit is always a clearance that was really printed with that result;
 * nothing is averaged or interpolated. A print made with a printer, nozzle or
 * material that is known to differ from the current setup is not used. The rest
 * are defaults, moved only when a measurement proves the default is out of order.
 */
export function resolveFits(joint: JointType, context: FitContext): Record<FitName, ResolvedFit> {
  const { setup, engagedLengthMm } = context;
  const forJoint = context.measurements.filter((entry) => entry.joint === joint);
  const compatible = forJoint.filter((entry) => compareSetup(entry, setup).conflicts === 0);
  const lengthGap = (entry: FitMeasurement) => Math.abs(entry.engagedLengthMm - (engagedLengthMm ?? entry.engagedLengthMm));
  const ranked = [...compatible].sort(
    (a, b) =>
      compareSetup(b, setup).matches - compareSetup(a, setup).matches ||
      lengthGap(a) - lengthGap(b) ||
      b.date.localeCompare(a.date) ||
      a.id.localeCompare(b.id),
  );

  const resolved = {} as Record<FitName, ResolvedFit>;
  for (const fit of FIT_NAMES) {
    const chosen = ranked.find((entry) => entry.result === fit);
    if (chosen) {
      resolved[fit] = {
        fit,
        clearanceMm: chosen.clearanceMm,
        source: "measured",
        measurement: chosen,
        caveats: measuredCaveats(chosen, compatible, context),
      };
    }
  }
  FIT_NAMES.forEach((fit, index) => {
    if (resolved[fit]) return;
    const rank = FIT_RESULTS.indexOf(fit);
    const tighter = [
      ...compatible.filter((entry) => FIT_RESULTS.indexOf(entry.result) < rank).map((entry) => entry.clearanceMm),
      ...FIT_NAMES.slice(0, index).map((name) => resolved[name].clearanceMm),
    ];
    const looser = compatible.filter((entry) => FIT_RESULTS.indexOf(entry.result) > rank).map((entry) => entry.clearanceMm);
    const low = Math.max(-Infinity, ...tighter);
    const high = Math.min(Infinity, ...looser);
    const base = JOINTS[joint].defaults[fit];
    let value = base;
    if (value <= low + EPSILON) value = low + STEP;
    if (value >= high - EPSILON) value = Math.max(0, high - STEP > low + EPSILON ? high - STEP : (Math.max(low, 0) + high) / 2);
    value = round(value);
    const caveats = ["Starting guess. No matching print has tested it."];
    if (Math.abs(value - base) > EPSILON) {
      caveats.push(`Moved from ${formatClearance(base)} to stay in order with your measurements.`);
    }
    const elsewhere = forJoint.find((entry) => entry.result === fit && !compatible.includes(entry));
    if (elsewhere) {
      caveats.push(`Measured ${formatClearance(elsewhere.clearanceMm)} on a different setup (${describeSetup(elsewhere)}).`);
    }
    resolved[fit] = { fit, clearanceMm: value, source: "default", measurement: null, caveats };
  });
  return resolved;
}
