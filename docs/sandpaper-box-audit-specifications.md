# Sandpaper Disc Box Audit Specifications

## Purpose

- Stores 6 in (152.4 mm) sanding discs on edge, sorted by grit, with dividers that move as stacks grow and shrink.
- Works as an open box. The lid is optional, exports on its own and fits a base printed earlier.

## Geometry contract

- The box is a cylinder on its side, split at mid-height. The base is the lower half. Its sides leave the circle at 64° and run to a flat foot, so it cannot roll and prints without supports. The slicer slows down for walls that lean 45°, which cost the earlier version about 80 minutes. The inside follows the same outline, so the shell is one wall thick everywhere: 1.3 mm by default, which prints as three whole lines.
- The opening between the ribs is the disc diameter plus twice the room around the disc: 162.4 mm by default.
- Slots cover the side walls only. The bottom 70° is smooth because a thin disc standing over a slot would drop into it.
- Each slot runs between two pairs of short 0.84 mm fins on each side: 13 mm at the rim, and a flared pair in the corner of the floor. Caps at the rim keep a divider out of the gaps between slots.
- Dividers drop in from above. They stand on the floor. By default each has two openings inside a 14 mm frame; `dividerOpenings` makes them solid. Openings take four dividers from 140 g and 179 min to 68 g and 116 min.
- Slots sit on an even pitch centered on the box, at least one pitch from each end wall.
- Divider positions are preview settings. They never change an exported file.

## Lid

- The base has two hinges of two knuckles each, with 3.4 mm holes for printed snap pins, 3 mm rods or M3 screws.
- The lid is the same half shell without slots, with a thicker rim along its long edges. Its knuckles fill the gaps between the base's.
- A snap pin has a flat head and two barbed prongs that close to pass the hole. Both pins are the same part; `snapPinDiameter` sets the shank, 3.0 mm by default.
- The app opens with the lid on and open. The main print project includes the lid and two pins; `sandpaper-box-lid.3mf` holds only those. Neither the full lid nor a pin has been printed yet.
- Each half has a small lip in the middle of the front rim with a pocket for one disc magnet, 8 × 3 mm by default. `magnetLatch` removes both lips. The lip stands on a 45° web, so it prints without supports.
- The magnets sit 0.2 mm below the faces, so closed magnets are 0.8 mm apart and never touch. Glue them in with opposite poles facing. A hole behind each pocket lets a stuck magnet be pushed out.
- The lid's lip sticks out 3 mm further than the base's, as a place to lift. The lid also closes on a base printed without a lip, but nothing holds it shut.

## Fit test

`sandpaper-box-fit-test.3mf` holds 42 mm open-ended slices of the base and lid, joined by one real hinge, and one real divider. Its slots have 0.4, 0.6 and 0.8 mm of total clearance, marked with one, two and three notches. The marks keep those values whatever the box is set to. On 2026-12-31 the user picked one notch, so 0.4 mm is the default. `sandpaper-box-quick-test.3mf` is smaller: just the hinge-side rims and a piece of divider. It tries the same slots and hinge but not the disc room, the far rim or the divider's rest. The same one, two and three notches are in the edge of its foot.

`sandpaper-box-pin-test.3mf` holds three printed snap pins for the same hinge: one notch is 2.8 mm, two is 3.0 mm and three is 3.2 mm, for the 3.4 mm hole. They fit the knuckles of the quick test, the fit test and the full box. The pins have not been printed yet.

`sandpaper-box-magnet-test.3mf` holds just the two lips, cut off flat, to try the magnets in. The holding force has not been measured.

`generate-fit-test.mjs` rebuilds all five projects and needs Bambu Studio.

## Checks

`npm run audit -- sandpaper-box` builds eleven setups and tests them as solids: one divider in every slot, a slanted divider, a 1 mm disc along the whole floor, a straight lift out, discs over empty slots, the lid at steps through 180°, both snap pins at every step, the magnet pockets, overhangs, bed fit, and the committed STLs.
