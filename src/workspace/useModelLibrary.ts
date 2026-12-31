import { useEffect, useState } from "react";
import { loadKernels } from "../kernels";
import { clearLinkParams, getRequestedModelId } from "../links";
import { getPrintDefinition } from "../models/registry";
import type { ModelConfig } from "../models/types";

export type CatalogEntry = { id: string; name: string; configUrl: string };
export type ModelCatalog = { version: number; models: CatalogEntry[] };

const CATALOG_URL = "/models/index.json";
const DEFAULT_MODEL_ID = "japandi-tray";

async function fetchJson<T>(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load ${url}`);
  return (await response.json()) as T;
}

const getMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The model named in the link, or the default one. */
function getFirstModel({ models }: ModelCatalog) {
  const requestedId = getRequestedModelId();
  if (requestedId) {
    const requested = models.find(({ id }) => id === requestedId);
    if (!requested) throw new Error(`Unknown model "${requestedId}"`);
    return requested;
  }
  const model = models.find(({ id }) => id === DEFAULT_MODEL_ID) ?? models[0];
  if (!model) throw new Error("No models are available.");
  const url = new URL(window.location.href);
  url.searchParams.set("model", model.id);
  url.searchParams.delete("theme");
  clearLinkParams(url);
  window.history.replaceState(null, "", url);
  return model;
}

/** Loads the catalog, then the config and kernels of the selected model. */
export function useModelLibrary(onLoad: (config: ModelConfig) => void) {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  // An object, so that opening the current model again reloads it.
  const [selected, setSelected] = useState<{ id: string } | null>(null);
  const [model, setModel] = useState<ModelConfig | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchJson<ModelCatalog>(CATALOG_URL)
      .then((nextCatalog) => {
        if (cancelled) return;
        setCatalog(nextCatalog);
        setSelected({ id: getFirstModel(nextCatalog).id });
      })
      .catch((error) => {
        if (!cancelled) setLoadError(getMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!catalog || !selected) return undefined;
    let cancelled = false;
    async function loadModel(models: CatalogEntry[], id: string) {
      try {
        const entry = models.find((candidate) => candidate.id === id);
        if (!entry) throw new Error(`Unknown model "${id}"`);
        setLoadError("");
        const config = await fetchJson<ModelConfig>(entry.configUrl);
        await loadKernels(getPrintDefinition(config));
        if (cancelled) return;
        setModel(config);
        onLoad(config);
      } catch (error) {
        if (!cancelled) setLoadError(getMessage(error));
      }
    }
    void loadModel(catalog.models, selected.id);
    return () => {
      cancelled = true;
    };
  }, [catalog, selected]);

  return {
    catalog,
    loadError,
    model,
    selectedModelId: selected?.id ?? "",
    /** Switch models. The current one stays on screen until the next is ready. */
    selectModel: (id: string) =>
      setSelected((current) => (current?.id === id ? current : { id })),
    /** Load a model from scratch. */
    openModel: (id: string) => {
      setLoadError("");
      setModel(null);
      setSelected({ id });
    },
  };
}
