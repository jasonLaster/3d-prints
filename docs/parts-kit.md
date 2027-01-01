# Parts Kit

Shared sizes and cutters for the bought parts that prints are designed around, so a
new model does not have to look up a nut or redraw its pocket.

| File | What it holds |
| --- | --- |
| `src/parts/hardware.ts` | Sizes of magnets, heat-set inserts, nuts, hex bolt heads, screws and bearings. |
| `src/parts/pockets.ts` | `hardwarePocket()` returns the cutters for one item, for `subtractAll` in `src/models/csg.ts`. |
| `hardware-fit-gauge` model | Prints any item's pocket at 3–6 gaps to find the one that fits. |

```ts
const cutters = hardwarePocket(scope, frame, getHardware(22), { through: 20 }); // M5 nut trap
return subtractAll(scope, body, cutters);
```

`frame.w` points out of the surface. For a hole that runs sideways in the print, point
`frame.v` up and pass `teardrop: true` so round parts get a 45° roof.

## Gaps

`gap` is the total added to the diameter, or to the width across flats. Without one,
`STARTING_GAP` is used. Those are **guesses, not measurements**: no kit pocket has been
test printed yet. The fit library (`docs/fit-library.md`) holds real results.

## Where the sizes come from

| Item | Source | Notes |
| --- | --- | --- |
| Metric nuts, hex bolt heads, socket and flat screws | ISO 4032, 4017, 4762 and 10642, as listed by [BOLTS](https://boltsparts.github.io/en/parts/standards/ISO4032.html) | Largest allowed size |
| Inch bolt heads and holes; 1/4-20 and 5/16-18 | ASME tables in [BOSL2](https://github.com/BelfrySCAD/BOSL2/blob/master/screws.scad) | The two sizes common in T-track and jig knobs |
| Clearance holes | ISO 273 medium and ASME B18.2.8 normal, also from BOSL2 | |
| M3, M4, M5 inserts | [NopSCADlib](https://github.com/nophead/NopSCADlib/blob/master/vitamins/inserts.scad) | 4.0, 5.6 and 6.4 mm holes agree with [Accu's chart](https://accu-components.com/us/p/488-threaded-insert-hole-size-charts-for-3d-printing-pla-petg-resin) |
| M6 and 1/4-20 inserts | [Albany County Fasteners](https://www.albanycountyfasteners.com/media/64/3d/5a/1764619189/heat-set-insert-specs.pdf) | Longest listed length. The same chart gives M4 as 5.3 mm, so check your brand |
| 623, 625 and 608 bearings | DIN 625-1, as listed by [BOLTS](https://boltsparts.github.io/en/parts/standards/DIN625_1.html) | |
| 688 bearing | [BOSL2](https://github.com/BelfrySCAD/BOSL2/blob/master/ball_bearings.scad) | |
| Magnets | Nominal sizes | 6 × 2 mm is the Gridfinity magnet. Cheap ones vary, so measure |

## Adding an item

Add a row to `HARDWARE` with a **new id**. Ids are stored in links and saved versions, so
never change or reuse one. `npm run audit -- hardware-fit-gauge` then measures its pocket.

Older models still have their own hand-written pockets. Move one over when it is being
changed anyway, because a different pocket changes its exported STL.
