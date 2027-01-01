# Parts Kit

Shared shapes for new models: pockets for bought parts, and joints that are printed.
A model does not have to look up a nut or redraw a dovetail.

| File | What it holds |
| --- | --- |
| `src/parts/hardware.ts` | Sizes of magnets, heat-set inserts, nuts, hex bolt heads, screws and bearings. |
| `src/parts/pockets.ts` | `hardwarePocket()` returns the cutters for one item, for `subtractAll` in `src/models/csg.ts`. |
| `src/parts/dovetail.ts` | A sliding dovetail: `dovetailGroove()` cutters and the matching `dovetailTongue()`. |
| `src/parts/features.ts` | `boltSlot()`, `tSlot()`, `nutSlot()` and `gusset()`. |
| `joint-sampler` model | Prints one of the joints at a time, to try before designing with it. |
| `hardware-fit-gauge` model | Prints any item's pocket at 3–6 gaps to find the one that fits. |

```ts
const cutters = hardwarePocket(scope, frame, getHardware(22), { through: 20 }); // M5 nut trap
return subtractAll(scope, body, cutters);
```

`frame.w` points out of the surface. For a hole that runs sideways in the print, point
`frame.v` up and pass `teardrop: true` so round parts get a 45° roof.

## Printed joints

```ts
const size = { mouth: 5, depth: 3, flankDegrees: 45, rootGap: 0.3, leadIn: 0.5 };
subtractAll(scope, block, dovetailGroove(scope, frame, size, { length: 50, end: "stopped" }));
unionAll(scope, [rail, dovetailTongue(scope, frame, size, { length: 49.7, clearance: 0.3 })]);
```

Both halves take the same frame, which gives the assembled joint: `frame.u` points into
the slide and `frame.w` out of the grooved surface. `clearance` is per flank and has no
default. Take it from the fit library.

| Joint | Why it is here | Used by |
| --- | --- | --- |
| Sliding dovetail | Joins two prints without hardware | Miter sled bracket, fit coupons |
| Bolt slot | Adjustable fences and stops | Bandsaw sled bracket |
| T-slot | Lets a fence or stop slide on a hex bolt | Joint sampler only, for now |
| Side nut slot | Hides a nut inside a wall | Miter sled bracket |
| Gusset | Stiffens an upright such as a fence bracket | Miter sled bracket, bandsaw sled bracket |

Both router jigs also draw their own bolt slots and can switch to the kit when next changed.

Print a T-slot standing on end. Lying down, its lips start in mid-air.

### Left out

| Feature | Reason |
| --- | --- |
| Snap hooks | They need to bend, and [Hubs](https://www.hubs.com/knowledge-base/how-design-snap-fit-joints-3d-printing/) lists PLA as a poor choice for them. The pipe clamp keeps its own. |
| T-track and miter slot profiles | Brands differ. The T-slot is sized from the bolt instead, which is also what [T-track](https://toolstoday.com/woodpeckers-t36-t-track-36-inch.html) is made to accept. |
| Printed threads | Heat-set inserts and nuts are already in the kit. [BOSL2](https://github.com/BelfrySCAD/BOSL2/blob/master/threading.scad) is a good reference if one is needed. |
| Hinges | No model folds. [BOSL2](https://github.com/BelfrySCAD/BOSL2/blob/master/hinges.scad) has print-in-place and living hinges. |
| French cleats | No wall-hung shop model yet, and cleat sizes vary between shops. |
| Gridfinity | The simple box already has its own foot. |
| Tapered dovetail | It would help long slides: [BOSL2](https://github.com/BelfrySCAD/BOSL2/blob/master/joiners.scad) notes that a taper stays loose until it is fully closed. Worth adding if the 106 mm miter sled rail binds. |

## Gaps

`gap` is the total added to the diameter, or to the width across flats. Without one,
`STARTING_GAP` is used. Those are **guesses, not measurements**: no kit pocket has been
test printed yet. The same goes for the T-slot and side nut slot. The fit library
(`docs/fit-library.md`) holds real results, which so far is one dovetail.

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
changed anyway, because a different pocket changes its exported STL. The miter sled
bracket passes its own nut slot size for that reason.
