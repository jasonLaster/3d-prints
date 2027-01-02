# Sandpaper Disc Box (Prints Upright) Audit Specifications

## Purpose

- The same product as `sandpaper-box`: it lies on its side, holds 6 in discs on edge, and has movable dividers, a hinged lid and a magnet latch. Only the print changes: the base and lid stand on their closed ends.
- Inside length is 236.8 mm, within 1 mm of the 240 mm lying-down box. Hinge pins are the same parts as the lying-down box's. Its dividers do not swap: that box's slots are 0.3 mm deeper.

## Geometry contract

- The base's side walls zigzag in and out. The valleys are the divider slots, so there are no fins and a layer is one unbroken loop. The wall is one thickness everywhere, 1.2 mm by default.
- The slopes stand at 62° with the default 12.5 mm spacing. Closer slots make them shallower, down to 45°, which still prints without supports but slowly.
- The tips of a divider's ears set the clearance, 0.4 mm in total. The valley is wider further in, so the ears need no lead-in.
- The bottom 70° is smooth, as in the lying-down box.
- The -X end prints on the plate, 1 mm thick. The +X end would be a 170 mm ceiling, so it is open and a 1.6 mm plate drops into a slot of its own. The lid has no slot for it: its end steps in to cover the gap, and it keeps the plate from lifting out.
- An outer skin and a cap along the base's rim, and a flange along the lid's, keep the long edges straight.
- Hinge knuckles sit where the lying-down box has them, with undersides that climb at 45°. Both pins go in from the open end, where the faces are flat.
- The magnet lip is a shelf on a 45° underside. Its pocket opens sideways in print and has a 45° peak.
- `mesh` cuts hexagons, stretched to 45° tops, in the floor and lid. The slotted sides, the strip the discs stand on, the ends and the walls around the hinges and lip stay solid.

## What was measured

Bambu Studio estimates for a P2S at 0.2 mm, 3 walls, 15% infill, on 2027-01-01. Nothing has been printed. All rows are complete closed boxes without dividers, with pins and, here, the end plate. Four dividers with openings add 68 g and about 115 min to any of them.

| | Filament | Time |
| --- | --- | --- |
| Lying down, solid | 309 g | 381 min |
| Lying down, mesh | 192 g | 382 min |
| Upright, solid | 266 g | 334 min |
| Upright, mesh, 40 mm cells | 204 g | 355 min |
| Upright, mesh, 24 mm cells | 191 g | 391 min |
| Upright, solid, 0.8 mm walls | 201 g | 295 min |
| Upright, solid, 1.6 mm walls | 337 g | 400 min |
| Upright, solid, 10 mm slot spacing | 274 g | 380 min |

- Slopes at 45° cost about 3 minutes per slot, because the slicer slows down for overhangs. Steeper slopes avoid most of it. This is why the spacing is 12.5 mm and not 10.
- Smooth outer walls with solid teeth inside used 193 g for the base alone, against 126 g for the zigzag.
- Windows still cost time standing up. They break the loops, and travel time doubles.
- Base and lid print together in 286 min, but in 408 min one after the other. Alone, a half waits for its layers to cool.
- A thick band inside the lid's rim cost 27 min for 2 g. A flange one wall thick costs 6.

## Strength

Estimates, not tests.

- Layers run across the box. Carried by its ends with 4.5 kg of discs, the pull between layers is about 0.5 MPa, far below what PLA layers hold. A drop or a hard knock is the real risk: a thin wall splits along a layer more easily than in the lying-down box.
- Lid and hinge loads run along the layers, which is the strong direction for the knuckles and the magnet lip.
- The flat floor bends inside the layers. Lifted full, 1.2 mm flexes up to about 3 mm; 0.8 mm would flex three times as much, so the app warns below 1.2 mm.

## Test prints

- `sandpaper-box-upright-quick-test.3mf`, about 58 min and 15 g: the hinge-side rim of both halves, standing as the real parts do, with pieces of a divider and the end plate and two snap pins. Notches mark slots with 0.4, 0.6 and 0.8 mm of clearance.
- `sandpaper-box-upright-magnet-test.3mf`, about 34 min and 4 g: the two magnet lips.
- `generate-tests.mjs` rebuilds both and needs Bambu Studio.

## Checks

`npm run audit -- sandpaper-box-upright` builds 15 setups and tests them as solids: every part closed and on the plate, nothing below 45° in print, the centre of mass well inside the footprint, a divider in every slot and its play, the end plate, single discs along the floor, the lid at steps through 180°, both snap pins, the magnet pockets, the wall's thickness along the zigzag, parts shared with the lying-down box, both test prints, and the committed STLs.
