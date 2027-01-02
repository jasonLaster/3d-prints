import { useEffect, useState } from "react";
import purposes from "./purposes.json";

export type CatalogImage = {
  url: string;
  thumbUrl: string;
  /** A photo is generated around the real shape; a render is that shape in Blender. */
  kind: "photo" | "render";
  caption: string;
  alt: string;
};

type Point = [x: number, y: number];
/** How a card's photo moves under the pointer. Points are in percent of the photo. */
export type PhotoMotion =
  /** Moves in on a detail. */
  | { kind: "push"; at: Point; zoom: number }
  /** Moves in on one end of a long part and follows it to the other. */
  | { kind: "travel"; from: Point; to: Point; zoom: number }
  /** Everything but the part goes out of focus. */
  | { kind: "focus"; at: Point }
  /** The room dims and sun through a window crosses it. */
  | { kind: "daylight" };

/** A short silent loop that a card plays instead of its photo. */
export type CatalogClip = { url: string; posterUrl: string; posterThumbUrl: string; alt: string };

/** One entry of public/models/index.json, which scripts/catalog.mjs writes. */
export type CatalogEntry = {
  id: string;
  name: string;
  configUrl: string;
  purpose?: string;
  /** Listed first in its group, often on a wide card. */
  featured?: boolean;
  tagline?: string;
  clip?: CatalogClip;
  motion?: PhotoMotion;
  images?: CatalogImage[];
};
export type ModelCatalog = { version: number; models: CatalogEntry[] };
export type PurposeGroup = { key: string; name: string; models: CatalogEntry[] };

export const CATALOG_URL = "/models/index.json";
const OTHER = { key: "other", name: "Other" };

export async function fetchJson<T>(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load ${url}`);
  return (await response.json()) as T;
}

export function useCatalog() {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stale = false;
    fetchJson<ModelCatalog>(CATALOG_URL)
      .then((next) => !stale && setCatalog(next))
      .catch((reason) => !stale && setError(reason instanceof Error ? reason.message : String(reason)));
    return () => {
      stale = true;
    };
  }, []);
  return { catalog, error };
}

/** Models by purpose, in page order, without empty groups. */
export function groupByPurpose(models: CatalogEntry[]): PurposeGroup[] {
  const known = new Set(purposes.map(({ key }) => key));
  return [...purposes, OTHER]
    .map((purpose) => ({
      ...purpose,
      models: models
        .filter(({ purpose: key }) =>
          purpose === OTHER ? !key || !known.has(key) : key === purpose.key)
        .sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false)),
    }))
    .filter((group) => group.models.length > 0);
}

/** Every word must appear in the name, the tagline or the purpose. */
export function searchModels(models: CatalogEntry[], query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return models;
  return models.filter((model) => {
    const purpose = purposes.find(({ key }) => key === model.purpose)?.name ?? "";
    const text = `${model.name} ${model.tagline ?? ""} ${purpose}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export const formatCount = (count: number) => String(count).padStart(2, "0");
