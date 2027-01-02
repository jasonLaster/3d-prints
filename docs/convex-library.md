# Convex Library Persistence

The `3d-prints` Vercel project is connected to Convex through the Vercel Marketplace resource `convex-cinereous-park`. The integration provisions `CONVEX_DEPLOY_KEY` for Vercel builds and local deployment commands.

## Runtime Model

Convex stores two kinds of library records:

- `models`: source catalog entries.
- `versions`: saved parameter states and forks for source models.

Generated STL snapshots are stored in Convex File Storage. A saved version contains both the parameter snapshot and, when the viewer has finished loading, a generated STL snapshot for download.

## Saved Versions

The app has no Save, Fork or saved-versions list. A design is kept by its link, which holds the
model, the unit and every parameter. Versions and forks from an earlier release stay in the
database untouched, and the functions that list and write them still exist:

- Save: stored the generated STL and a `versions` record with model id, params, unit, theme and file name.
- Fork: stored a new version with `source: "fork"` and a link to its parent.

`openSavedParams` in `src/models/parameters.ts` still turns such a record into current parameters,
in case one has to be recovered.

Arbitrary STL upload is intentionally not supported yet. It would require model metadata capture, viewer routing, parameter schema authoring, audit setup, and safer file validation beyond the current saved-version workflow.

## Local Development

The React app enables Convex only when `VITE_CONVEX_URL` is present and `VITE_DISABLE_CONVEX` is not `true`. Without a connected runtime, or when Convex returns an error, the brochure panel shows an offline note, and the catalog and model viewer stay usable.

For connected local development, run Convex and copy the generated URL into `.env.local`:

```bash
npx convex dev
```

## Vercel Deployment

Vercel uses `vercel.json` to run:

```bash
npm run build:vercel
```

That script runs:

```bash
npx convex deploy --cmd 'npm run build:app' --cmd-url-env-var-name VITE_CONVEX_URL
```

Convex deploys the backend first, then injects the deployment URL into the Vite build as `VITE_CONVEX_URL`. Production uses Convex by default; set `VITE_DISABLE_CONVEX=true` only as a temporary kill switch when the hosted deployment is unavailable.

## Audit Points

- `convex/schema.ts` defines `models` and `versions`.
- `convex/library.ts` owns generated-STL upload URLs, catalog seeding, saved versions, forks, and library listing.
- `src/workspace/WorkspaceLibrarySidebar.tsx` owns the model sidebar.
