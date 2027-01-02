import { useEffect, useState } from "react";
import type { SliceReport } from "../components/SliceEstimate";
import { type CatalogEntry, fetchJson } from "./catalog";

export type ModelFile = { label: string; fileName: string; url: string; quantity: number };

type PageConfig = {
  name: string;
  description: string;
  stl: { fileName: string; url: string };
  parts?: { label: string; quantity: number; fileName: string; url: string }[];
};

export type ModelDetails = {
  description: string;
  files: ModelFile[];
  /** Null when the model has not been sliced, or does not fit the printer. */
  slice: SliceReport | null;
};

/** The published files of a model: what it is, its STLs and its print report. */
export function useModelDetails(entry: CatalogEntry | undefined) {
  const [details, setDetails] = useState<{ id: string; value: ModelDetails } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!entry) return undefined;
    let stale = false;
    setError("");
    const slice = fetchJson<SliceReport>(`/models/${entry.id}/slice.json`).catch(() => null);
    Promise.all([fetchJson<PageConfig>(entry.configUrl), slice])
      .then(([config, report]) => {
        if (stale) return;
        const files = config.parts?.length
          ? config.parts
          : [{ ...config.stl, label: config.name, quantity: 1 }];
        setDetails({
          id: entry.id,
          value: { description: config.description, files, slice: report },
        });
      })
      .catch((reason) => !stale && setError(reason instanceof Error ? reason.message : String(reason)));
    return () => {
      stale = true;
    };
  }, [entry]);
  // Never show one model's files under another model's name.
  return { details: details && details.id === entry?.id ? details.value : null, error };
}

/** Bundle a model's STLs in the browser. */
export async function zipFiles(files: ModelFile[]) {
  const { zipSync } = await import("three/examples/jsm/libs/fflate.module.js");
  const entries = await Promise.all(
    files.map(async ({ fileName, url }) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Unable to load ${fileName}`);
      return [fileName, new Uint8Array(await response.arrayBuffer())] as const;
    }),
  );
  return new Blob([zipSync(Object.fromEntries(entries), { level: 6 }) as Uint8Array<ArrayBuffer>], {
    type: "application/zip",
  });
}
