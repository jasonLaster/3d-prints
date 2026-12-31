import { useSyncExternalStore } from "react";
import measurementLog from "./measurements.json" with { type: "json" };
import { isMeasurement, UNKNOWN_SETUP, type FitMeasurement, type PrintSetup } from "./library";

// The shared record is src/fits/measurements.json. Results logged in the app are
// drafts in this browser until they are added to that file.

const STORAGE_KEY = "3d-prints:fit-library";
const SHARED = (measurementLog.measurements as unknown[]).filter(isMeasurement);
const SHARED_IDS = new Set(SHARED.map((entry) => entry.id));

type Stored = { setup: PrintSetup; drafts: FitMeasurement[] };
export type FitLibraryState = Stored & {
  measurements: FitMeasurement[];
  /** False when the browser refused to save, so drafts only last until reload. */
  saved: boolean;
};

function parseSetup(value: unknown): PrintSetup {
  if (typeof value !== "object" || value === null) return UNKNOWN_SETUP;
  const { printer, nozzleMm, material } = value as Record<string, unknown>;
  return {
    printer: typeof printer === "string" && printer.trim() ? printer : null,
    nozzleMm: typeof nozzleMm === "number" && nozzleMm > 0 ? nozzleMm : null,
    material: typeof material === "string" && material.trim() ? material : null,
  };
}

function read(): Stored {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {};
    return {
      setup: parseSetup(parsed.setup),
      drafts: Array.isArray(parsed.drafts) ? parsed.drafts.filter(isMeasurement) : [],
    };
  } catch {
    return { setup: UNKNOWN_SETUP, drafts: [] };
  }
}

function build(stored: Stored, saved: boolean): FitLibraryState {
  // A draft disappears once the same record is in the shared file.
  const drafts = stored.drafts.filter((entry) => !SHARED_IDS.has(entry.id));
  return { setup: stored.setup, drafts, measurements: [...SHARED, ...drafts], saved };
}

let state = build(read(), true);
const listeners = new Set<() => void>();

function publish(next: FitLibraryState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function update(change: (stored: Stored) => Stored) {
  // Start from storage so another tab's drafts are not overwritten. If storage
  // is blocked, memory is the only copy.
  const next = change(state.saved ? read() : state);
  let saved = true;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ setup: next.setup, drafts: next.drafts }));
  } catch {
    saved = false;
  }
  publish(build(next, saved));
}

// The model registry, which reaches this file, also runs in Node.
globalThis.window?.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY || event.key === null) publish(build(read(), true));
});

export const setPrintSetup = (setup: PrintSetup) => update((stored) => ({ ...stored, setup }));
export const addDraft = (entry: FitMeasurement) => update((stored) => ({ ...stored, drafts: [...stored.drafts, entry] }));
export const removeDraft = (id: string) =>
  update((stored) => ({ ...stored, drafts: stored.drafts.filter((entry) => entry.id !== id) }));

export function useFitLibrary() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
