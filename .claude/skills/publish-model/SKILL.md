---
name: publish-model
description: Publish or refresh a model in the 3d-prints library. Use after adding a model or changing its geometry, default sizes or colours, and when asked for model photos, renders, gallery images or listing text. Covers the listing, Blender renders, Codex image generation, photo review, slicing and the catalog.
---

# Publish a model

The reference is `docs/model-images.md`. Run everything from the repository root.

1. **Listing.** Create or update `models/<id>/listing.json`. Copy the shape of a model with
   the same purpose, and use that purpose's filament colour. Describe the real part: read
   its `model.json` and look at it before writing a brief.
2. **Catalog.** `npm run catalog`
3. **Renders first.** `npm run images -- <id> --renders-only`, then open
   `public/models/<id>/images/*.webp`. Fix a poor angle with `renders` in the listing. The
   photos copy these, so do not go on with a bad one.
   - Wood, walls and screws in the preview need an entry in `src/workbench/parts.ts`.
     Without one they render, and are listed, as printed plastic.
   - Photos follow the `studio` render most closely. Pick the angle that shows every screw
     and opening, such as from below for a shelf bracket.
4. **Photos.** `npm run images -- <id>`. This runs `codex exec` with image generation on
   the signed-in Codex account, about 40 seconds per photo. Run it in the background for
   more than two models. If you are Codex, run the same command rather than calling
   `image_gen` yourself, so that the stamps are written.
   Photos copy cached renders. After a temporary change to the listing or `model.json`, such
   as a one-off view, run `npm run images -- <id> --force` once it is undone. Do not run
   browser tests at the same time: this command rewrites the catalog they read.
5. **Look at every photo** next to `studio.webp` and `back.webp`:
   - same number and position of holes, lobes, slots, screws and parts
   - same proportions and colours, and no invented mechanism or text
   - the scene is a safe and possible use of the part
   Never publish a photo you have not opened. To redo one, make its `scene` more specific
   and run `npm run images -- <id> --only <key> --force`.
   Then choose how the card moves on hover: `motion` for the photo, or a rendered `clip`.
   See "Motion on the cards" in `docs/model-images.md`. Pick it for what the picture shows,
   make it differ from the cards next to it, and hover it in a browser before shipping.
   Compare a clip's still with the other cards: if the part blocks the light behind it, as an
   open lid does, add `"frontLight": true`.
6. **Slice.** `npm run slice -- <id>` when the geometry or print settings changed.
7. **Check.** `npm run images -- --check`, `npm run build`, and
   `npx playwright test model-registry library`.

Use `--accept` only when a geometry change cannot be seen in the pictures, and after
comparing them with a fresh `--renders-only --force` run.

## Test prints for an unknown size

When the real part, slot or screw has not been measured, give the user gauges before the
full print. `models/sawstop-miter-runner/generate-tests.mjs` is the example.

- Vary one size per gauge and keep every other size loose, so one wrong guess cannot hide
  a good result.
- Engrave the size on each piece with `engrave`, and have the audit check it.
- Slice before handing over. Short gauges with 2 walls and 10% infill cut one plate from
  103 to 46 minutes. Keep the real settings for anything that flexes.

## Scene briefs that work

- One sentence of place, one or two props that show scale or purpose, soft daylight.
- Say what the part rests on. "On a maple workbench" works better than "in a shop".
- For assemblies, write "the assembly as shown". Do not ask for it to be taken apart.
- A jig or a machine part needs at least one photo of it in use. Do not describe that in
  words: the generator changes the shape. Build it as a render first with a `"set"`
  (`scripts/images/sets/`, see `docs/model-images.md`), then point the photo at it with
  `"from"`. The photos of `fence-miter-jig` and `sawstop-miter-runner` are examples.
- Show every part of an assembly together. A photo of one half of a pair is useless.
- Show screws the way they sit in use, never as legs under the part.
- Do not ask for hands or for a running machine.
- State that bought tools are unbranded.
- Leave the machine out if the part does not need it. A bandsaw came back with a drill
  bit for a blade. Write "No machines in the picture."
- Spell out engraved text: "The numbers read 00, 10 and 20, with no decimal points."
- Avoid white or pale grey filament for small parts: they wash out in the renders.

For exploded views, start at `"explode": 0.3` to `0.6`. At 1, most assemblies drift too
far apart to read.
