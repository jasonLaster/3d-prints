import { useEffect, useState } from "react";
import type { ModelParams } from "../models/types";
import "./sliceEstimate.css";

export type SliceReport = {
  modelId: string;
  params: ModelParams;
  settings: {
    printer: string;
    layerHeight: number;
    filament: string;
    bed: { name: string; temperature: number };
    walls: number;
    infillPercent: number;
    supports: boolean;
    notes: string[];
  };
  plates: { seconds: number; grams: number; parts: string[] }[];
  seconds: number;
  grams: number;
  supportCheck: { supportSeconds: number; supportGrams: number } | null;
  warnings: { level: "problem" | "notice"; code: string; message: string }[];
  projectFile: string | null;
};

const HELPER_URL = "http://127.0.0.1:5199/slice";

export function formatTime(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// These only change what the viewer shows, not the printed parts.
const VIEW_ONLY_KEYS = new Set(["previewMode", "assemblyView", "activeGuidePair"]);

// Links keep four decimals of an inch, so a reloaded value can be 0.0013 mm off.
const LINK_ROUNDING_MM = 0.002;

const sameParams = (a: ModelParams, b: ModelParams) =>
  Object.keys({ ...a, ...b }).every(key =>
    VIEW_ONLY_KEYS.has(key) || Math.abs(a[key] - b[key]) < LINK_ROUNDING_MM);

export function SliceEstimate({ modelId, params }: { modelId: string; params: ModelParams }) {
  const [saved, setSaved] = useState<SliceReport | null>(null);
  const [current, setCurrent] = useState<SliceReport | null>(null);
  const [status, setStatus] = useState<"idle" | "slicing">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    setSaved(null);
    setCurrent(null);
    setError("");
    fetch(`/models/${modelId}/slice.json`)
      .then(response => response.json())
      .then((report: SliceReport) => { if (!stale) setSaved(report); })
      // No saved result: the dev server answers with the app page instead.
      .catch(() => undefined);
    return () => { stale = true; };
  }, [modelId]);

  const sliceCurrent = async () => {
    setStatus("slicing");
    setError("");
    try {
      const response = await fetch(HELPER_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ modelId, params }),
      });
      const body = await response.json();
      if (response.ok) setCurrent(body);
      else setError(body.error);
    } catch {
      setError("The slice helper is not running. Start it with: npm run slice:server");
    } finally {
      setStatus("idle");
    }
  };

  const live = current?.modelId === modelId && sameParams(current.params, params) ? current : null;
  const report = live ?? saved;
  if (!report && !import.meta.env.DEV) return null;
  const changed = !!report && !sameParams(report.params, params);

  return (
    <section className="panel-section slice-estimate" aria-label="Print estimate">
      <h2>Print estimate</h2>
      {changed && (
        <p className="slice-changed" role="status">
          You changed the parameters. This estimate and project file are for the default parameters only.
        </p>
      )}
      {report && (
        <div className="slice-report" data-changed={changed}>
          <p className="slice-total">
            {report.plates.length ? (
              <>
                <strong>{formatTime(report.seconds)}</strong>
                <strong>{report.grams.toFixed(report.grams < 10 ? 1 : 0)} g</strong>
                <span>{report.plates.length} {report.plates.length === 1 ? "plate" : "plates"}</span>
              </>
            ) : <strong>Does not fit the printer</strong>}
          </p>
          <p>
            P2S, 0.4 mm nozzle. {report.settings.filament}, {report.settings.layerHeight} mm layers,{" "}
            {report.settings.walls} walls, {report.settings.infillPercent}% infill, supports{" "}
            {report.settings.supports ? "on" : "off"}. {report.settings.bed.name}.
          </p>
          <ul>
            {report.warnings.map(({ level, code, message }) => (
              <li key={message} data-level={level} data-code={code}>{message}</li>
            ))}
            {!report.settings.supports && !!report.supportCheck?.supportSeconds && (
              <li>
                Bambu Studio would add {report.supportCheck.supportGrams} g of support if it were on.
              </li>
            )}
            {report.settings.notes.map(note => <li key={note}>{note}</li>)}
          </ul>
          {report.projectFile && (live
            ? <p>Project saved to <code>{report.projectFile}</code></p>
            : <a href={`/models/${modelId}/${report.projectFile}`} download>
                Download Bambu Studio project{changed ? " (default parameters)" : ""}
              </a>)}
        </div>
      )}
      {import.meta.env.DEV && (
        <button type="button" disabled={status === "slicing"} onClick={sliceCurrent}>
          {status === "slicing" ? "Slicing…" : "Slice current parameters"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
