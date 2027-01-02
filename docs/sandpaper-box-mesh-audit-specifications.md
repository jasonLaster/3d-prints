# Mesh Sandpaper Disc Box Audit Specifications

## Purpose

- An open version of the [Sandpaper Disc Box](sandpaper-box-audit-specifications.md) with hexagon windows. It shares the solid box's geometry code; the `meshCell` and `meshWeb` parameters turn the windows on.
- The goal was at least 30% less filament and at least 30% less print time for the base and lid. An open mesh does not keep dust out.

## Result

Base, lid and two hinge pins, sliced for a Bambu P2S with the same settings (0.20 mm Standard, PLA Tough+). These are slicer estimates; it has not been printed yet.

| | Filament | Time |
|---|---|---|
| Solid box, before it took this shape | 384 g | 552 min |
| Solid box now | 309 g | 381 min |
| Mesh box | 192 g | 382 min |

The mesh met its goal against the earlier solid box. The solid box then took over its flanks, fins and wall, so the windows themselves now save 38% of the filament and no time. Four dividers add 68 g and 116 min to either box.

## Where the time goes

Windows alone save filament, not time: every window adds a stop, a start and two short edges to each layer. These changes saved the time:

- **Steeper flanks.** The slicer slows outer walls that lean 45° from 200 to about 40 mm/s, which cost the solid base and lid about 80 min. The flanks here stand at 64°.
- **Short fins.** A pair at the rim (13 mm) and a pair in the corner of the floor replace 44 full-height fins and the rails.
- **Whole lines.** The 1.3 mm wall is three lines, and the 0.84 mm fins are two. Fins of 1.2 mm took 35 min longer.
- **One row of large windows.** In a comparison, 26 mm windows took 22 min longer than 36 mm ones.

`models/sandpaper-box-mesh/sweep.mjs` slices a list of variants and shows the time by feature.

## Geometry contract

- Discs stand on a solid strip along the middle of the floor. It is 7 mm wide on each side, 2 mm more than a disc can move sideways.
- Dividers stand on that strip. The lower fins flare out by 2 mm at the top, so a divider that comes down slanted still finds its slot.
- Window points have 45° sides and face up, so they need no support. Windows next to the hinges and the magnet lip are lower, which leaves the wall there solid.
- `meshCell` is a target. Windows stretch to fill each wall, in an even number of columns so that a web stands behind the lip.
- `ribDepth` 3.3 and `wallThickness` 1.3 add up to the solid box's 4.6 mm, which keeps the hinge and the magnets in the same place. Dividers, lids and pins swap with the solid box at the default sizes.
- It has no test prints of its own. Use the solid box's fit, pin and magnet tests.

## Checks

`npm run audit -- sandpaper-box-mesh` runs the solid box's checks at fourteen setups, including no holes in the floor strip and solid walls behind the hinges and lip, plus every swap with the solid box.
