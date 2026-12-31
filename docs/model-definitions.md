# Model Definitions

Each printable model is described in one place. The app looks the description up
in a registry and has no per-model conditions of its own.

> Status: this is the target of the `feat/model-registry` branch. The types in
> `src/models/definition.ts` are meant to stay stable. Models move over a few at
> a time, so until that finishes some still run through the old code in `App.tsx`.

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
4. Run `npm run catalog` to rewrite `public/models/index.json` from the registry.

Nothing in `App.tsx`, the viewer, the thumbnails or the link code changes.
TypeScript reports missing pieces, and `tests/e2e/model-registry.spec.ts` checks
that every config parameter has a kind and that the catalog is up to date.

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

## Scene, camera and export

- `scene.body` is the printed solid. `scene.parts` is everything else on screen,
  such as hardware and stand-ins, each with a material name.
- `camera` only needs the differences from the default view.
- `export.fileName` names the STL. A model that prints as several files lists
  them in `export.parts`. `export.extras` adds menu entries.

## For code that builds on this

- `getPrintDefinition(config)` returns the definition for a loaded config.
- `ModelViewer` in `src/viewer/ModelViewer.tsx` is the 3D view. Its props are
  `definition`, `config`, `params`, `unit`, `theme`, `renderMode`,
  `coreViewMode`, `assemblyMode`, `showOriginal` and `onResetParams`. Its ref
  offers `getPrintFiles()`, `getStlBlob()`, `exportStl()`, `resetCamera()` and
  `setView()`.

## Retired models

The Plate Table, Whisperer, X-Hover, The Wave and Concentric Tube Jig left the
catalog on 2026-08-08. Their entries are marked `retired` and their definitions
still work, but the app answers their links with "Unknown model".

## Checking a refactor

`scripts/model-baseline.mjs` records exported STL hashes, file names, links,
control values, edits and screenshots for every model from a running copy of the
app, and compares two recordings. Record both on the same machine.
