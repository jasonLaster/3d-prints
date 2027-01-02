// Gallery images of the catalog models: Blender renders, Codex photos and card clips.
//   npm run images -- <id...>        make what is missing or out of date
//   npm run images -- --check        list it, and exit with 1 if there is any
//   npm run images -- <id> --only scene --force    make one image again
//   npm run images -- <id> --accept  keep the current images after a change
// See docs/model-images.md.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { renderStudio } from "./images/blender.mjs";
import { exportParts } from "./images/geometry.mjs";
import {
  CLIP, expectedStamps, findStaleImages, getClip, getReferences, getRenders, getVariant, IMAGE_SIZE, imagesDir, publicDir, readJson,
  readListing, readStamps, removeUnlistedImages, root, THUMB_WIDTH, writeStamps,
} from "./images/listing.mjs";
import { checkCodex, makePhoto } from "./images/photos.mjs";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    accept: { type: "boolean" },
    check: { type: "boolean" },
    force: { type: "boolean" },
    jobs: { type: "string", default: "4" },
    only: { type: "string", multiple: true },
    "renders-only": { type: "boolean" },
  },
});

const catalog = readJson(path.join(publicDir, "models/index.json")).models;
for (const id of positionals) {
  if (!catalog.some((entry) => entry.id === id)) {
    throw new Error(`Unknown model "${id}". Run npm run catalog after adding a model.`);
  }
}
const entries = catalog.filter(({ id }) => !positionals.length || positionals.includes(id));
const workDir = path.join(root, "artifacts/images");

if (options.check) {
  let count = 0;
  for (const entry of entries) {
    const stale = findStaleImages(entry);
    count += stale.length;
    if (stale.length) console.log(`${entry.id}: ${stale.join(", ")}`);
  }
  console.log(count ? `${count} images are missing or out of date.` : "All images are up to date.");
  process.exit(count ? 1 : 0);
}

if (options.accept) {
  if (!positionals.length) throw new Error("Name the models whose images you looked at.");
  for (const entry of entries) {
    const stamps = expectedStamps(entry);
    const made = Object.entries(stamps).filter(([key]) =>
      fs.existsSync(path.join(imagesDir(entry.id), `${key}.webp`)));
    writeStamps(entry.id, Object.fromEntries(made));
  }
} else {
  await makeImages();
}
for (const { id } of entries) removeUnlistedImages(id);
execFileSync(process.execPath, [path.join(root, "scripts/catalog.mjs")], { stdio: "inherit" });

async function makeImages() {
  fs.mkdirSync(workDir, { recursive: true });
  const failures = [];
  const plans = entries.map((entry) => {
    const listing = readListing(entry.id);
    const wanted = new Set(options.force ? Object.keys(expectedStamps(entry)) : findStaleImages(entry));
    for (const key of wanted) if (options.only && !options.only.includes(key)) wanted.delete(key);
    return {
      entry, listing,
      directory: path.join(workDir, entry.id),
      renders: getRenders(listing).filter(({ key }) => wanted.has(key)),
      clip: wanted.has("clip") ? getClip(listing) : undefined,
      photos: options["renders-only"] ? [] : listing.photos.filter(({ key }) => wanted.has(key)),
    };
  }).filter(({ clip, renders, photos }) => clip || renders.length || photos.length);
  if (!plans.length) return console.log("All images are up to date.");
  if (plans.some(({ photos }) => photos.length)) checkCodex();

  // Photos start as soon as their model's renders exist, a few at a time.
  const queue = [];
  const workers = new Set();
  const limit = Math.max(1, Number(options.jobs) || 1);
  const pump = () => {
    while (workers.size < limit && queue.length) {
      const { plan, photo } = queue.shift();
      const work = takePhoto(plan, photo)
        .catch((error) => {
          failures.push(`${plan.entry.id} ${photo.key}: ${error.message}`);
          console.error(`  photo   ${plan.entry.id} ${photo.key} FAILED: ${error.message}`);
        })
        .finally(() => {
          workers.delete(work);
          pump();
        });
      workers.add(work);
    }
  };
  const references = ({ directory, listing }, photo) =>
    getReferences(listing, photo).map(({ key }) => path.join(directory, `${key}.png`));
  const queuePhotos = (plan) => {
    queue.push(...plan.photos.map((photo) => ({ plan, photo })));
    pump();
  };
  async function takePhoto(plan, photo) {
    const started = Date.now();
    const png = await makePhoto({
      name: plan.entry.name,
      photo,
      references: references(plan, photo),
      directory: path.join(plan.directory, `photo-${photo.key}`),
    });
    publish(plan.entry, photo.key, png);
    console.log(`  photo   ${plan.entry.id} ${photo.key} ${Math.round((Date.now() - started) / 1000)}s`);
  }

  const jobs = [];
  for (const plan of plans) {
    // A photo also needs its references, even when those are already published.
    const needed = plan.photos.flatMap((photo) => references(plan, photo)).filter((file) => !fs.existsSync(file));
    const shots = getRenders(plan.listing).filter(
      ({ key }) => plan.renders.some((shot) => shot.key === key) || needed.some((file) => file.endsWith(`/${key}.png`)),
    );
    if (plan.clip) shots.push(plan.clip);
    if (!shots.length) {
      queuePhotos(plan);
      continue;
    }
    plan.left = shots.length;
    const variants = Map.groupBy(shots, (shot) => JSON.stringify(getVariant(shot)));
    for (const [variant, group] of variants) {
      const id = `${plan.entry.id}/${group[0].key}`;
      const parts = path.join(plan.directory, `parts-${group[0].key}`);
      await exportParts(plan.entry.configUrl, parts, JSON.parse(variant));
      jobs.push({
        plan, id, parts, filament: plan.listing.filament,
        shots: group.map((shot) => ({ ...shot, name: shot.key, output: path.join(plan.directory, shot.clip ? shot.key : `${shot.key}.png`) })),
      });
    }
  }
  if (jobs.length) {
    await renderStudio(jobs.map(({ plan: _plan, ...job }) => job), workDir, (id, key, time) => {
      const { plan } = jobs.find((candidate) => candidate.id === id);
      if (key === "clip") encodeClip(plan);
      publish(plan.entry, key, path.join(plan.directory, `${key}.png`));
      console.log(`  render  ${plan.entry.id} ${key} ${time}`);
      plan.left -= 1;
      if (plan.left === 0) queuePhotos(plan);
    });
  }
  while (workers.size) await Promise.race(workers);
  if (failures.length) {
    console.error(`\n${failures.length} photos failed. Run the command again to retry them.`);
    process.exitCode = 1;
  }
}

/** Blender's frames as a small silent film. */
function encodeClip({ directory, entry }) {
  fs.mkdirSync(imagesDir(entry.id), { recursive: true });
  execFileSync("ffmpeg", [
    "-v", "error", "-y", "-framerate", String(CLIP.fps), "-i", path.join(directory, "clip/%03d.png"),
    "-an", "-c:v", "libx264", "-preset", "veryslow", "-crf", "25", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", path.join(imagesDir(entry.id), "clip.mp4"),
  ]);
}

/** Save the web copies and remember what they were made from. */
function publish(entry, key, png) {
  const directory = imagesDir(entry.id);
  fs.mkdirSync(directory, { recursive: true });
  const { width, height } = IMAGE_SIZE;
  // The size is in the first chunk of every PNG. Crop to the gallery's shape.
  const header = fs.readFileSync(png).subarray(16, 24);
  const [fullWidth, fullHeight] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  const cropWidth = Math.min(fullWidth, Math.round((fullHeight * width) / height));
  const cropHeight = Math.min(fullHeight, Math.round((fullWidth * height) / width));
  const crop = [(fullWidth - cropWidth) >> 1, (fullHeight - cropHeight) >> 1, cropWidth, cropHeight];
  for (const [name, w] of [[key, width], [`${key}-small`, THUMB_WIDTH]]) {
    execFileSync("cwebp", [
      "-quiet", "-q", "80", "-m", "6", "-crop", ...crop.map(String),
      "-resize", String(w), String(Math.round((w * height) / width)),
      png, "-o", path.join(directory, `${name}.webp`),
    ]);
  }
  writeStamps(entry.id, { ...readStamps(entry.id), [key]: expectedStamps(entry)[key] });
}
