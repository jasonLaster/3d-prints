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

- `motion`: optional. How the lead photo moves on hover. See "Motion on the cards".
- `clip`: optional, such as `{ "azimuth": 31, "elevation": 20, "fill": 0.8 }`. The card
  then shows its first frame instead of the lead photo, and plays it on hover. See "Motion on the cards".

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

Cards stand still. Only the card under the pointer, or with keyboard focus, moves: a page
where every card moves is jarring. Nothing moves on a touch screen or when the device asks
for reduced motion, so the still picture must work by itself. No labels: cards are small.

Choose the movement for what the picture shows. The same effect on every card looks cheap,
so neighbours should differ. Photos take a `motion`, with points in percent of the photo:

| `motion` | What happens | Good for |
| --- | --- | --- |
| `{ "kind": "travel", "from": [38, 75], "to": [72, 20], "zoom": 1.7 }` | Moves in on one end and follows the part to the other | Long parts, or two details |
| `{ "kind": "push", "at": [30, 45], "zoom": 1.6 }` | Moves in on a detail | One small feature |
| `{ "kind": "focus", "at": [47, 48] }` | Everything around the point blurs | Compact, upright parts. It cuts into long ones |
| `{ "kind": "daylight" }` | Sun through a window crosses the room | Things on a wall or a counter |

Without `motion` the card moves in on the middle. Wide cards crop the photo, so use a zoom of
about 1.3 there. The code is in `src/library/photoMotion.ts` and `library.css`.

A `clip` replaces the photo with a loop of the real part in a dark room. It takes a camera
(`azimuth`, `elevation`, `fill`) and one movement:

| Key | What happens | Good for |
| --- | --- | --- |
| none | A strip of light crosses the part | Ribs, grooves, rounded edges |
| `"turn": 60` | Turns by one step of its symmetry, so the loop has no end | Knobs and other round parts |
| `"rise": 72` | The camera rises to that elevation and returns | Holes and engraving on top |
| `"spread": 0.34` | The assembly comes apart and closes again | Parts hidden inside |

The room's main light stands behind the part. If the part blocks it, as an open lid does, the
picture comes out too dark: add `"frontLight": true`.

`npm run images -- <id> --only clip` makes `clip.mp4` (about 5 seconds, 100 to 200 KB) and its
poster, which is also the first frame. It needs `ffmpeg` and 2 to 5 minutes of Blender. A jig
that makes sense only on its machine keeps its photo.

## Checking photos

A render is exact. A photo is not: the generator can change the part. The model page
labels it as an AI-generated scene, and someone must still compare it with the renders
before it ships. Count holes, lobes, screws and slots. Check the proportions, that parts
are attached the same way, and that the scene does not show an unsafe or impossible use.
To fix one, make the brief more specific and run it again with `--only <key> --force`.
