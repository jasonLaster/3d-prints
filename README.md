<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-dark.svg" />
  <img alt="" height="32" src="public/brand/logo.svg" />
</picture>

# 3D Prints

Parametric 3D print workspace with Sculta WebAssembly previews and mesh checks, React controls and interactive Three.js cameras.

## Models

Models are registered in `public/models/index.json`. Each model has its own
folder under `public/models/<model-id>/` with a `model.json` file and one or
more STL files.

Current models:

- `keyhole-leveling-tabs`
  - Eight fixed offsets in exact 1/32-inch increments; PLA Tough or PETG.
  - [Model notes](public/models/keyhole-leveling-tabs/README.md), STL set, 3MF plate and parametric source.
  - Audit: `npm run audit -- keyhole-leveling-tabs`; physical fit and load validation pending.

- `paper-towel-holder`
  - STL: `public/models/paper-towel-holder/paper-towel-holder.stl`
  - Config: `public/models/paper-towel-holder/model.json`
  - Audit script: `models/paper-towel-holder/audit.mjs`
- `japandi-tray`
  - STL: `public/models/japandi-tray/japandi-tray.stl`
  - Config: `public/models/japandi-tray/model.json`
  - Audit script: `models/japandi-tray/audit.mjs`
- `simple-box`
  - STL: `public/models/simple-box/simple-box.stl`
  - Config: `public/models/simple-box/model.json`
  - Audit script: `models/simple-box/audit.mjs`
  - Source generator: `models/simple-box/generate-source.mjs`
- `fluted-cable-box`
  - STLs: `public/models/fluted-cable-box/fluted-cable-box-*.stl`
  - Config: `public/models/fluted-cable-box/model.json`
  - Audit script: `models/fluted-cable-box/audit.mjs`
  - Source generator: `models/fluted-cable-box/generate-source.mjs`
  - Test print: `models/fluted-cable-box/generate-tests.mjs`
- `door-lock-adapter`
  - STL: `public/models/door-lock-adapter/door-lock-adapter.stl`
  - Config: `public/models/door-lock-adapter/model.json`
  - Audit script: `models/door-lock-adapter/audit.mjs`
  - Source generator: `models/door-lock-adapter/generate-source.mjs`
- `compact-wall-bracket`
  - STLs: `public/models/compact-wall-bracket/compact-wall-bracket-*.stl`
  - Config: `public/models/compact-wall-bracket/model.json`
  - Audit script: `models/compact-wall-bracket/audit.mjs`
  - Source generator: `models/compact-wall-bracket/generate-source.mjs`
- `miter-box`
  - STL: `public/models/miter-box/miter-box-box.stl`
  - Config: `public/models/miter-box/model.json`
  - Audit script: `models/miter-box/audit.mjs`
  - Source generator: `models/miter-box/generate-source.mjs`
- `angled-drill-guide`
  - STL: `public/models/angled-drill-guide/angled-drill-guide.stl`
  - Config: `public/models/angled-drill-guide/model.json`
  - Audit script: `models/angled-drill-guide/audit.mjs`
  - Source generator: `models/angled-drill-guide/generate-source.mjs`
- `backgammon-checker`
  - STL: `public/models/backgammon-checker/backgammon-checker.stl`
  - Config: `public/models/backgammon-checker/model.json`
  - Audit script: `models/backgammon-checker/audit.mjs`
  - Source generator: `models/backgammon-checker/generate-source.mjs`
- `hardware-fit-gauge`
  - STL: `public/models/hardware-fit-gauge/hardware-fit-gauge.stl`
  - Config: `public/models/hardware-fit-gauge/model.json`
  - Audit script: `models/hardware-fit-gauge/audit.mjs`
  - Source generator: `models/hardware-fit-gauge/generate-source.mjs`
- `joint-sampler`
  - STL: `public/models/joint-sampler/joint-sampler.stl`
  - Config: `public/models/joint-sampler/model.json`
  - Audit script: `models/joint-sampler/audit.mjs`
  - Source generator: `models/joint-sampler/generate-source.mjs`
- `push-stick-set`
  - 1/8, 1/4, 1/2 and 1 in push sticks with post handles, windows or honeycomb cutouts, rounded edges, press-in TPU feet, a slotted rack and a foot fit coupon.
  - STLs: `public/models/push-stick-set/push-stick-set-*.stl`
  - Config: `public/models/push-stick-set/model.json`
  - Audit script: `models/push-stick-set/audit.mjs`
  - Source generator: `models/push-stick-set/generate-source.mjs`
- `fence-miter-jig`
  - Rides the rip fence and holds a board on end, so the blade tilt becomes the angle of the point.
  - STLs: `public/models/fence-miter-jig/fence-miter-jig-*.stl`
  - Config: `public/models/fence-miter-jig/model.json`
  - Audit script: `models/fence-miter-jig/audit.mjs`
  - Source generator: `models/fence-miter-jig/generate-source.mjs`
- `drill-bit-holder`
  - STL: `public/models/drill-bit-holder/drill-bit-holder.stl`
  - Config: `public/models/drill-bit-holder/model.json`
  - Audit script: `models/drill-bit-holder/audit.mjs`
  - Source generator: `models/drill-bit-holder/generate-source.mjs`
- `metric-nut-knob`
  - STL: `public/models/metric-nut-knob/metric-nut-knob.stl`
  - Config: `public/models/metric-nut-knob/model.json`
  - Retained source: `models/metric-nut-knob/reference/M8.stl`
  - Audit script: `models/metric-nut-knob/audit.mjs`
  - Source generator: `models/metric-nut-knob/generate-source.mjs`
- `pipe-clamp-bed`
  - STLs: `public/models/pipe-clamp-bed/pipe-clamp-bed*.stl`
  - Config: `public/models/pipe-clamp-bed/model.json`
  - Retained source: `models/pipe-clamp-bed/reference/pipe-supporter.stl`
  - Audit script: `models/pipe-clamp-bed/audit.mjs`
  - Source generator: `models/pipe-clamp-bed/generate-source.mjs`
- `router-mortise-jig`
  - STLs: `public/models/router-mortise-jig/router-mortise-jig-*.stl`
  - Config: `public/models/router-mortise-jig/model.json`
  - Audit script: `models/router-mortise-jig/audit.mjs`
  - Source generator: `models/router-mortise-jig/generate-source.mjs`
- `router-tenon-jig`
  - STLs: `public/models/router-tenon-jig/router-tenon-jig-*.stl`
  - Config: `public/models/router-tenon-jig/model.json`
  - Audit script: `models/router-tenon-jig/audit.mjs`
  - Source generator: `models/router-tenon-jig/generate-source.mjs`
- `miter-sled-bracket`
  - STLs: `public/models/miter-sled-bracket/miter-sled-bracket-*.stl`
  - Config: `public/models/miter-sled-bracket/model.json`
  - Audit script: `models/miter-sled-bracket/audit.mjs`
  - Source generator: `models/miter-sled-bracket/generate-source.mjs`
- `slab-jig-leg`
  - Router sled leg for SBR20 rails, remixed from ndom91's CC BY-SA design. Two per sled.
  - STL: `public/models/slab-jig-leg/slab-jig-leg.stl`, plus rail fit coupons
  - Config: `public/models/slab-jig-leg/model.json`
  - Retained source and license: `models/slab-jig-leg/reference/`
  - Audit script: `models/slab-jig-leg/audit.mjs`
- `router-sled-riser-leg`
  - Router sled leg that changes height with 1/4, 1/2, 3/4 and 1 in spacers, for 1/2 to 3 in boards.
  - STLs: `public/models/router-sled-riser-leg/router-sled-riser-leg-*.stl`
  - Config: `public/models/router-sled-riser-leg/model.json`
  - Audit script: `models/router-sled-riser-leg/audit.mjs`
  - Source generator: `models/router-sled-riser-leg/generate-source.mjs`
- `sawstop-miter-runner`
  - Sled runner for a SawStop Industrial Cabinet Saw's T-shaped miter slots, with screw-set side springs.
  - STLs: `public/models/sawstop-miter-runner/sawstop-miter-runner-*.stl`
  - Config: `public/models/sawstop-miter-runner/model.json`
  - Audit script: `models/sawstop-miter-runner/audit.mjs`
  - Source generator: `models/sawstop-miter-runner/generate-source.mjs`
  - Test prints: `models/sawstop-miter-runner/generate-tests.mjs`
- `sconce-keyhole-bracket`
  - Hidden L bracket that drops a wood wall light onto one screw per end.
  - STLs: `public/models/sconce-keyhole-bracket/sconce-keyhole-bracket-*.stl`
  - Config: `public/models/sconce-keyhole-bracket/model.json`
  - Audit script: `models/sconce-keyhole-bracket/audit.mjs`
  - Source generator: `models/sconce-keyhole-bracket/generate-source.mjs`
- `sconce-keyhole-rail`
  - Two hidden keyhole brackets on one rail, with sliding wall buttons and a spacer to set them.
  - STLs: `public/models/sconce-keyhole-rail/sconce-keyhole-rail-*.stl`
  - Config: `public/models/sconce-keyhole-rail/model.json`
  - Audit script: `models/sconce-keyhole-rail/audit.mjs`
  - Source generator: `models/sconce-keyhole-rail/generate-source.mjs`
- `sconce-french-cleat`
  - One long hidden French cleat for a wood wall light, with end stops.
  - STLs: `public/models/sconce-french-cleat/sconce-french-cleat-*.stl`
  - Config: `public/models/sconce-french-cleat/model.json`
  - Audit script: `models/sconce-french-cleat/audit.mjs`
  - Source generator: `models/sconce-french-cleat/generate-source.mjs`
- `sandpaper-box-upright`
  - STLs: `public/models/sandpaper-box-upright/sandpaper-box-upright-*.stl`
  - Config: `public/models/sandpaper-box-upright/model.json`
  - Audit script: `models/sandpaper-box-upright/audit.mjs`
  - Source generator: `models/sandpaper-box-upright/generate-source.mjs`

The model JSON owns the display name, STL URL, parameter definitions, audit
checks, dimension invariants, and associated scripts for that print.

## Measuring And Improving Models

```bash
npm run eval -- --catalog                   # rank models by sizes that break
npm run eval -- drill-bit-holder            # time, plastic, audit, mesh and sizes
npm run eval -- drill-bit-holder --start    # begin a climb from a clean commit
npm run eval -- drill-bit-holder --goal time --note "steeper walls"
```

Each attempt is accepted, rejected or sent back for review, against fixed rules in
`scripts/eval/judge.mjs`. Strength and printed fit are not measured. The agent skills
in `.claude/skills/` (`print-eval`, `print-hill-climb`, `blender-check`) use it.

## Slicing And Print Projects

Each catalog model has three print files next to its `model.json`:

- `print.json` holds its material, walls, infill, supports and orientation notes.
  Anything it leaves out comes from `public/models/print-defaults.json`
  (Bambu Lab P2S, 0.4 mm nozzle, PLA Tough+, Textured PEI Plate).
- `<model-id>.3mf` is a Bambu Studio project with the parts arranged and the
  settings applied. Open it, check it, slice it and press Print yourself.
- `slice.json` is the saved time, filament and warning report the app shows.

```bash
npm run slice                          # whole catalog, takes a couple of minutes
npm run slice -- miter-sled-bracket    # one model
npm run slice -- --check               # list out-of-date results; no Bambu Studio needed
npm run slice:server                   # let the local app slice its current parameters
```

Slicing needs Bambu Studio in `/Applications` (or set `BAMBU_STUDIO_APP`).
Nothing is ever sent to a printer. Every slice runs with supports off and on:
Studio only reports floating areas when supports are off. Parts too large for
the bed are left out of the project and listed as a problem. Builds, audits and
tests do not need Bambu Studio; `npm run audit` only prints a reminder when
saved results are out of date.

The local helper listens on `127.0.0.1:5199` and accepts only a catalog model id
and in-range parameters, only from the app at port 5173. If Vite uses another
port, set `SLICE_ORIGINS=http://127.0.0.1:<port>`. Its projects go to
`artifacts/slice/`, which is not committed.

## Solid Modeling

Pockets for magnets, inserts, nuts, screws and bearings, and printed joints such as
the sliding dovetail, come from the parts kit (`docs/parts-kit.md`).

New printable parts should use the shared CSG kernel in `src/models/csg.ts`,
which wraps [Manifold](https://github.com/elalish/manifold) (npm alias `manifold-3d-v4`).
Build solids and cutters, combine them with real booleans inside `withCsg`, and
convert with `manifoldToGeometry`. The kernel is WASM: the app awaits `initCsg`
when it loads a model that needs it, and Node scripts and tests must await it
too. `miterSledBracket.ts` is the reference example.

## Fit Library

Measured fits live in `src/fits/measurements.json` and every model shares them.
Named fits (snug, sliding, loose) use a measurement when one exists and a labeled
default otherwise. The standard coupon set is `public/fit-coupons/fit-coupon-set.stl`.
See `docs/fit-library.md`.

## Woodworking Models

The Plate Table, Whisperer, X-Hover, The Wave, and Concentric Tube Jig now live
in the focused [Jig](https://jig.jlast.io) project. They are no longer part of
the 3D Prints catalog.

## Workspace And Persistence

The root route is the library: every model with a picture, grouped by purpose. Each
has a page at `/m/<id>` with a gallery, a 3D view, print details and downloads, and
opens in the editor at `/?model=<id>`. Gallery images come from Blender and Codex; see
`docs/model-images.md` and the `publish-model` skill.

A design is kept by its link: the address holds the model, the unit and every parameter.
Convex, through the Vercel Marketplace integration, stores generated brochures. Its
schema in `convex/` also holds versions saved by an earlier release, which the app no
longer shows. See `docs/convex-library.md`.

## Development

```bash
npm install
npm run dev
```

## Validation

```bash
npm run build
npm run audit
npm run audit -- japandi-tray
npm run audit -- simple-box
npm run audit -- door-lock-adapter
npm run audit -- compact-wall-bracket
npm run audit -- drill-bit-holder
npm run audit -- metric-nut-knob
npm run audit -- pipe-clamp-bed
npm run audit -- router-mortise-jig
npm run audit -- router-tenon-jig
npm run test:e2e
npm run verify
npm run build:vercel
```

`docs/brand.md` covers the logo, colors and type.

`docs/model-definitions.md` explains how models are described and how to add one.

`docs/specifications.md` defines the product and engineering contract.
`docs/test-plan.md` defines the release gates. `docs/testing-and-audit-coverage.md`
maps the original product requests to the model audit scripts, app behavior, and
Playwright coverage. The sampled code/docs/tests cross-audit lives in
`docs/line-coverage-audit.md`.

### Sculta print review

The library renders default views with Sculta in a browser worker. Moving the
camera switches that thumbnail to Three.js. The main editor keeps its interactive
camera and materials. After an edit settles, **Review STL** checks the current
primary export locally, including individual parts for the router jigs and
bandsaw sled. Switch between shaded and section views to inspect the mesh.
Alternate downloads such as lids and two-up plates are outside this live check.
Warnings stay visible and downloads preserve the original geometry.

The browser worker and command line share the same mesh import and strict check.
The bundled engine is `sculta-3d` (GPL-3.0-or-later). No remote renderer is needed.

### Headless STL review with Sculta

`npm run audit` runs model-specific checks followed by Sculta on the saved STLs.
Those files can differ from the live export when a model adds generated parts.

Run `npm run audit:sculta` to inspect every STL under the active catalog model directories.
Pass model IDs to narrow the run, e.g. `npm run audit:sculta -- keyhole-leveling-tabs`.
Open `artifacts/sculta/index.html` for four-view shaded and section previews.
Each run replaces the index and `report.json` with the selected files. The JSON records
input SHA-256, mesh metrics, warnings and timings in milliseconds.

Sculta checks the saved meshes in millimeters. The script compares triangle counts and
bounding boxes (0.001 mm tolerance) with Three.js. Strict geometry findings appear
first and trigger a diagnostic render of the original mesh without repairs.
Use `npm run audit:sculta -- --gate` to exit nonzero on those findings too.
Processing errors and parity failures always exit nonzero. The command line checks saved files only.
