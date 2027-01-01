# Sandpaper Disc Box Audit Specifications

## Purpose

- Stores 6 in (152.4 mm) sanding discs on edge, sorted by grit, with dividers that move as stacks grow and shrink.
- Version 1 prints the open base and dividers. The lid is previewed, never exported.

## Geometry contract

- The box is a cylinder on its side, split at mid-height. The base is the lower half. Its sides leave the circle at 45° and run to a flat foot, so it cannot roll and prints without supports.
- The opening between the ribs is the disc diameter plus twice the room around the disc: 162.4 mm by default.
- Slots cover the side walls only. The bottom 70° is smooth because a thin disc standing over a slot would drop into it.
- Dividers drop in from above. Their ears rest on the lower ends of the slots, which keeps the round edge from wedging.
- Slots sit on an even pitch centered on the box, at least one pitch from each end wall.
- Divider positions are preview settings. They never change an exported file.

## Lid provision

- The base has two hinges of two knuckles each, with 3.4 mm holes for 3 mm pins or M3 screws.
- The previewed lid is the same half shell without slots. Its knuckles fill the gaps between the base's.
- The lid is real geometry, so its fit and swing are checked, but nothing about it has been printed. It has no latch.

## Fit test

`sandpaper-box-fit-test.3mf` holds 42 mm open-ended slices of the base and lid, joined by one real hinge, and one real divider. Its slots have 0.4, 0.6 and 0.8 mm of total clearance, marked with one, two and three notches. The marks keep those values whatever the box is set to. On 2026-12-31 the user picked one notch, so 0.4 mm is the default. `sandpaper-box-quick-test.3mf` is smaller: just the hinge-side rims and a piece of divider. It tries the same slots and hinge but not the disc room, the far rim or the divider's rest. The same one, two and three notches are in the edge of its foot.

`sandpaper-box-pin-test.3mf` holds three printed snap pins for the same hinge: one notch is 2.8 mm, two is 3.0 mm and three is 3.2 mm, for the 3.4 mm hole. They fit the knuckles of the quick test, the fit test and the full box. The pins have not been printed yet.

`generate-fit-test.mjs` rebuilds all three and needs Bambu Studio.

## Checks

`npm run audit -- sandpaper-box` builds six setups and tests them as solids: one divider in every slot, a straight lift out, discs over empty slots, the lid at steps through 180°, overhangs, bed fit, and the committed STLs.
