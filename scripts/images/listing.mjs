// A model's listing: models/<id>/listing.json plus the images made from it.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const publicDir = path.join(root, "public");
export const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** Width and height of every published image, and of the small copy for cards. */
export const IMAGE_SIZE = { width: 1280, height: 960 };
export const THUMB_WIDTH = 640;

/** A card's moving picture: one pass of light, in a loop. */
export const CLIP = { width: 960, height: 720, frames: 96, fps: 20 };

/** Sections of the library, in page order. */
export const PURPOSES = readJson(path.join(root, "src/library/purposes.json"));

export const listingFile = (id) => path.join(root, "models", id, "listing.json");
export const imagesDir = (id) => path.join(publicDir, "models", id, "images");
const stampFile = (id) => path.join(imagesDir(id), "stamps.json");

export function readListing(id) {
  if (!fs.existsSync(listingFile(id))) {
    throw new Error(`${id} has no models/${id}/listing.json. See docs/model-images.md.`);
  }
  const listing = readJson(listingFile(id));
  if (!PURPOSES.some(({ key }) => key === listing.purpose)) {
    throw new Error(`models/${id}/listing.json has the unknown purpose "${listing.purpose}"`);
  }
  return listing;
}

const DEFAULT_RENDERS = [
  { key: "studio", caption: "Studio render", azimuth: 35, elevation: 28 },
  { key: "back", caption: "From the back", azimuth: -145, elevation: 24 },
  { key: "above", caption: "From above", azimuth: 20, elevation: 62 },
];

/** Blender shots. `renders` in the listing changes or adds to the defaults by key. */
export function getRenders(listing) {
  const shots = new Map(DEFAULT_RENDERS.map((shot) => [shot.key, shot]));
  for (const shot of listing.renders ?? []) shots.set(shot.key, { ...shots.get(shot.key), ...shot });
  return [...shots.values()].filter((shot) => !shot.skip);
}

/** The clip that the listing asks for, as a shot for Blender. */
export const getClip = ({ clip }) => clip && { key: "clip", azimuth: 30, elevation: 24, ...clip, clip: CLIP };

/** All images in gallery order: the lead photo, the renders, then other photos. */
export function getImages(listing) {
  const [lead, ...photos] = listing.photos.map((photo) => ({ ...photo, kind: "photo" }));
  return [lead, ...photos, ...getRenders(listing).map((shot) => ({ ...shot, kind: "render" }))];
}

/** What the model looks like: its printed files and default sizes. */
function geometryHash(configUrl) {
  const config = readJson(path.join(publicDir, configUrl));
  const hash = createHash("sha256");
  hash.update(JSON.stringify(config.parameters.map(({ key, default: value }) => [key, value])));
  for (const url of [config.stl.url, ...(config.parts ?? []).map((part) => part.url)]) {
    hash.update(fs.readFileSync(path.join(publicDir, url)));
  }
  return hash.digest("hex");
}

/** What a shot shows besides the model's own parts at default sizes. */
export const getVariant = ({ set, params, hide, show }) => ({ set, params, hide, show });

/** A model's sets and the props they use. Other models' sets do not count. */
function setsHash(id) {
  const hash = createHash("sha256");
  const files = new Set([`./${id}`]);
  for (const file of files) {
    const source = fs.readFileSync(fileURLToPath(new URL(`sets/${file}.ts`, import.meta.url)), "utf8");
    hash.update(source);
    for (const [, next] of source.matchAll(/from "(\.\/[^"]+)"/g)) files.add(next);
  }
  return hash.digest("hex");
}

/** The renders a photo copies: those it names in `from`, or the first two. */
export function getReferences(listing, photo) {
  const renders = getRenders(listing);
  if (!photo.from) return renders.slice(0, 2);
  return photo.from.map((key) => {
    const shot = renders.find((candidate) => candidate.key === key);
    if (!shot) throw new Error(`Photo "${photo.key}" copies the unknown render "${key}"`);
    return shot;
  });
}

/** Expected stamp of each image. A different stored stamp means it is out of date. */
export function expectedStamps({ id, configUrl }) {
  const listing = readListing(id);
  const geometry = geometryHash(configUrl);
  const clip = getClip(listing);
  return Object.fromEntries(
    [...getImages(listing), ...(clip ? [clip] : [])].map((image) => {
      const { caption: _caption, alt: _alt, ...look } = image;
      const copied = image.from ? getReferences(listing, image) : [];
      const input = JSON.stringify([
        geometry, listing.filament, look,
        ...copied.map(({ caption: _, ...shot }) => shot),
        ...([image, ...copied].some(({ set }) => set) ? [setsHash(id)] : []),
      ]);
      return [image.key, createHash("sha256").update(input).digest("hex").slice(0, 16)];
    }),
  );
}

export const readStamps = (id) => (fs.existsSync(stampFile(id)) ? readJson(stampFile(id)) : {});

export function writeStamps(id, stamps) {
  fs.mkdirSync(imagesDir(id), { recursive: true });
  fs.writeFileSync(stampFile(id), `${JSON.stringify(stamps, null, 2)}\n`);
}

const filesOf = (key) => [`${key}.webp`, `${key}-small.webp`, ...(key === "clip" ? ["clip.mp4"] : [])];

/** Keys of images that are missing or were made from another shape or brief. */
export function findStaleImages(entry) {
  const stored = readStamps(entry.id);
  return Object.entries(expectedStamps(entry))
    .filter(
      ([key, stamp]) =>
        stored[key] !== stamp ||
        filesOf(key).some((file) => !fs.existsSync(path.join(imagesDir(entry.id), file))),
    )
    .map(([key]) => key);
}

/** Delete published images that the listing no longer names. */
export function removeUnlistedImages(id) {
  if (!fs.existsSync(imagesDir(id))) return;
  const listing = readListing(id);
  const keys = new Set(getImages(listing).map(({ key }) => key));
  if (listing.clip) keys.add("clip");
  for (const file of fs.readdirSync(imagesDir(id))) {
    if (/\.(webp|mp4)$/.test(file) && !keys.has(file.replace(/(-small)?\.(webp|mp4)$/, ""))) {
      fs.rmSync(path.join(imagesDir(id), file));
    }
  }
  const kept = Object.entries(readStamps(id)).filter(([key]) => keys.has(key));
  writeStamps(id, Object.fromEntries(kept));
}

/** The catalog's view of a listing. The content hash in the URL gets past browser caches. */
export function describeListing(entry) {
  const listing = readListing(entry.id);
  const urlOf = (file) => {
    const hash = createHash("sha256").update(fs.readFileSync(path.join(imagesDir(entry.id), file)));
    return `/models/${entry.id}/images/${file}?v=${hash.digest("hex").slice(0, 8)}`;
  };
  return {
    purpose: listing.purpose,
    ...(listing.featured && { featured: true }),
    tagline: listing.tagline,
    ...(listing.motion && { motion: listing.motion }),
    ...(listing.clip && fs.existsSync(path.join(imagesDir(entry.id), "clip.mp4")) && {
      clip: {
        url: urlOf("clip.mp4"),
        posterUrl: urlOf("clip.webp"),
        posterThumbUrl: urlOf("clip-small.webp"),
        alt: `${entry.name} under a moving light`,
      },
    }),
    images: getImages(listing)
      .filter(({ key }) => fs.existsSync(path.join(imagesDir(entry.id), `${key}.webp`)))
      .map(({ key, kind, caption, alt }) => ({
        url: urlOf(`${key}.webp`),
        thumbUrl: urlOf(`${key}-small.webp`),
        kind,
        caption,
        alt: alt ?? `${entry.name}, ${caption[0].toLowerCase()}${caption.slice(1)}`,
      })),
  };
}
