# Library, model pages and their images

| Page | Address | What it is |
| --- | --- | --- |
| Library | `/` | Every model, grouped by purpose, with its lead photo |
| Model page | `/m/<id>` | Gallery, 3D view, description, print details and downloads |
| Editor | `/?model=<id>` | The workspace. These links are permanent |

All three share the model index in `src/library/ModelIndex.tsx` as their left sidebar.
The library and the model pages load no Three.js or model code until someone opens the
3D view or the editor.

## The listing

`models/<id>/listing.json` holds what the library says about a model:

- `purpose`: a key from `src/library/purposes.json`.
- `featured`: optional. Lists the model first in its group, often on a wide card.
- `tagline`: one sentence, at most 70 characters.
- `filament`: colours by part id, with `"*"` for the rest. Each purpose has its own.
- `photos`: at least two. The first is the lead photo. `scene` is the brief.
- `renders`: optional. Changes a Blender shot by `key` (`azimuth`, `elevation`, `fill`),
  adds one, or drops one with `"skip": true`. `"explode": 0.5` pulls the parts apart.

- `clip`: optional, such as `{ "azimuth": 31, "elevation": 20, "fill": 0.8 }`. The card
  then plays a short loop instead of showing the lead photo. See "Motion on the cards".

### Showing a part where it is used

A render can also name a `"set"`: to-scale surroundings from `scripts/images/sets/`, such
as a table saw with the part in its miter slot. `tableSaw.ts` and `bench.ts` have
the props, and `<id>.ts` places them around a model from its own parameters, so a part that would not
fit shows as a collision. The camera still frames the part. With `"focus": ["table"]` it
frames those objects instead, for a wider view. `hide` and `show` take part ids, and
`params` changes sizes for one shot.

A photo with `"from": ["in-slot", "studio"]` copies those renders. The first sets the
camera angle and the arrangement, and the prompt asks only for real materials and light.

`npm run catalog` merges listings and finished images into `public/models/index.json`.

## Making images

```bash
npm run images -- <id>                        # what is missing or out of date
npm run images -- --check                     # only list it
npm run images -- <id> --renders-only         # skip the photos
npm run images -- <id> --only scene --force   # one image again, after changing its brief
npm run images -- <id> --accept               # keep the images after a change that does not show
```

1. **Geometry.** Node builds the same parts the viewer shows, at default settings.
2. **Renders.** Blender lights those exact triangles. Nothing is modelled by hand.
3. **Photos.** `codex exec` gets two of the renders and the brief, and uses Codex's
   image generation to put the part in a scene.

This runs on your own computer, not in the Vercel build. It needs Blender and `cwebp` on
the PATH, and the Codex CLI signed in. Photos use that account's image allowance: about
40 seconds each, four at a time (`--jobs`). PNGs and logs stay in `artifacts/images/`.

`public/models/<id>/images/stamps.json` records what each image was made from: the STLs,
default sizes, colours and brief. `model-registry.spec.ts` fails when one is out of date,
so a changed shape cannot ship with an old picture.

## Motion on the cards

Cards move only while they are on screen, and not at all when the device asks for reduced
motion. There are two kinds, both without labels, because cards are small:

- **Photos** drift slowly (a pan or a zoom), and a soft light crosses them once when they
  appear and again on hover. This is CSS in `src/library/library.css` and needs no files.
- **Clips** are rendered: the part stands still in a dark room while a strip of light runs
  over it. Add `clip` to the listing and run `npm run images -- <id> --only clip`. It makes
  `clip.mp4` (about 5 seconds, 100 to 200 KB) and its poster, which is also the first frame.
  It needs `ffmpeg` and takes 2 to 3 minutes of Blender.

Use a clip where the light shows something: ribs, grooves, engraving or rounded lobes. Flat
parts only wash out. A jig that makes sense only on its machine keeps its photo. One or two
per group is enough, or the dark cards stop standing out.

## Checking photos

A render is exact. A photo is not: the generator can change the part. The model page
labels it as an AI-generated scene, and someone must still compare it with the renders
before it ships. Count holes, lobes, screws and slots. Check the proportions, that parts
are attached the same way, and that the scene does not show an unsafe or impossible use.
To fix one, make the brief more specific and run it again with `--only <key> --force`.
