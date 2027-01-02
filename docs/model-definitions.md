# Model Definitions

Each printable model is described in one place. The app looks the description up
in a registry and has no per-model conditions of its own.

## The pieces

| File | What it holds |
| --- | --- |
| `public/models/<id>/model.json` | The **config**: labels, groups, defaults, limits, audit checks and fixed geometry numbers. |
| `src/models/<name>.ts` | Geometry, limits and audit functions. Plain TypeScript that also runs in Node. |
| `src/models/definitions/<name>.ts` | The **definition**: a `PrintDefinition` that connects those functions to the app. |
| `src/models/registry.ts` | One entry per definition, listing the model ids that use it. |

Several configs can share a definition. The three metric nut knobs do.

## Adding a model

1. Add the config, STL files and audit script, as for any existing model.
2. Add the geometry file and the definition file.
3. Add one entry to `PRINT_REGISTRY` in `src/models/registry.ts`.
4. Add `models/<id>/listing.json` with its purpose, tagline and photo briefs. See
   [Model images](model-images.md).
5. Run `npm run catalog` to rewrite `public/models/index.json` from the registry,
   then `npm run images -- <id>` to make its gallery. Look at every photo.

Nothing in `App.tsx`, the viewer, the thumbnails or the link code changes.
TypeScript reports missing pieces, and `tests/e2e/model-registry.spec.ts` checks
that every config parameter has a kind and that the catalog is up to date.
`static-contract.spec.ts` also pins the number of catalog models and the audit
checks of each `viewer`, so add the new model there.

Other places that need an entry for a new model:

- `src/models/index.ts`: export the geometry functions.
- `scripts/slice/parts.mjs`: name the function that builds the printed parts, then
  run `npm run slice -- <id>`.
- `src/workbench/parts.ts`: label the preview parts, if it has any.
- `README.md` and `docs/testing-and-audit-coverage.md`.

In browser tests, a `toggle` is a checkbox behind its label: click the label text.
Run a new spec with a short `--timeout` first, so a wrong selector fails quickly.

`tests/fixtures/spacer/` is a complete small example. The registry spec adds it
to the running app with one registry line and uses its controls, link and export.

Types for the config belong next to the definition, as in the spacer. A model
does not have to add anything to `src/models/types.ts`.

## Parameters

A definition lists each parameter with its `kind`. The kind decides the control,
the units, the rounding and how the value is written to links:

| Kind | Control | In links |
| --- | --- | --- |
| `length` | Slider and unit-aware field | In the chosen unit |
| `angle` | Slider and degrees field | Degrees |
| `count` | Slider and whole-number field | As is |
| `scale` | 1:N slider | As is |
| `curve` | Slider and decimal field | As is, 4 decimals |
| `toggle` | Switch | 0 or 1 |
| `choice` | Buttons | The option's number |

Limits that depend on other values come from `limits`. After each load and edit
the app clamps every value again, twice, so dependent limits settle.

Links are permanent. Do not rename a parameter key without adding the old name
to `link.aliases`.

Write limits in `model.json` as exact numbers: 76.2, not 76.19999. A maximum just under
3 in makes the link value `3` read as an old millimeter link. A parameter named like
`...Clearance` also needs an entry in `src/fits/modelClearances.ts`.

Parameters with a `group` in the config appear under that heading. For controls
the kinds do not cover, set `inspector.Controls` or `inspector.AfterControls`.

### Undo

Report edits with `onChange(key, value)`, or `onUpdate(fn)` when one action
changes several values. Quick edits of the same key become one undo step. Undo
covers parameters only, and starts over when another model or version opens.

## Scene, camera and export

- `scene.body` is the printed solid. `scene.parts` is everything else on screen,
  such as hardware and stand-ins, each with a material name.
- `camera` only needs the differences from the default view.
- `handles` adds drag handles for the workbench. Each names a length parameter
  and a point on the surface it moves. The drag direction and speed follow from
  that point, and `workbench.spec.ts` checks that it lies on the model.
- `export.fileName` names the STL. A model that prints as several files lists
  them in `export.parts`. `export.extras` adds menu entries.

## For code that builds on this

- `getPrintDefinition(config)` returns the definition for a loaded config.
- `ModelViewer` in `src/viewer/ModelViewer.tsx` is the 3D view. Its props are
  `definition`, `config`, `params`, `unit`, `theme`, `renderMode`,
  `coreViewMode`, `assemblyMode`, `showOriginal`, `onResetParams` and
  `onParamChange`. Its ref offers `getPrintFiles()`, `getStlBlob()`,
  `exportStl()`, `exportExtra(index)`, `resetCamera()` and `setView()`.
- `src/models/parameters.ts` has the plain functions behind every change:
  `openParams`, `changeParam`, `applyPreset` and `openSavedParams`.
- `src/models/index.ts` and the registry also run in Node, for tests and
  scripts. Do not import `?url` files or use `import.meta.glob` there.
  The same goes for everything a definition imports, including its controls:
  no stylesheets, no bare `window` when the file loads, and JSON only with
  `with { type: "json" }`. `npm run catalog` and `npx playwright test --list`
  both fail quickly when this is broken.

## Retired models

The Plate Table, Whisperer, X-Hover, The Wave and Concentric Tube Jig left the
catalog on 2026-08-08. Their entries are marked `retired` and their definitions
still work, but the app answers their links with "Unknown model". The Table Saw
Taper Shim Jig and the two sandpaper boxes that print lying down followed on
2027-01-02. `sandpaper-box-upright` still uses `sandpaperBox.ts`.

## Checking a refactor

`scripts/model-baseline.mjs` records exported STL hashes, file names, links,
control values, edits and screenshots for every model from a running copy of the
app, and compares two recordings. Record both on the same machine.

## Where the rest of the app lives

| File | What it holds |
| --- | --- |
| `src/App.tsx` | Page state and layout. |
| `src/links.ts` | Reading and writing links. |
| `src/viewer/` | The 3D view, materials, camera and STL files. |
| `src/inspector/` | Controls, print notes, structure and audit panels. |
| `src/workspace/` | Header, library, model loading, undo history and brochures. |
| `src/kernels.ts` | Loads the WebAssembly solid modelers a definition asks for. |
