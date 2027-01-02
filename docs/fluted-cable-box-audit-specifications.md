# Fluted Cable Box Audit Specifications

## Attribution

- Inspired by "[riffle cable box]" by [B3D], published on MakerWorld under BY-NC-ND. Its page address could not be confirmed, so there is no link here.
- This box began as a resize of that design. Its geometry was then redrawn in code, and none of B3D's files, meshes or pictures are in this repository.
- What differs: the size, softer and shallower flutes, slots that start above the table with two different widths, and the floor, lid, wall and insert sizes.
- B3D was not involved, has not given permission and has not endorsed this box.

## Geometry contract

- The default closed box is 8 1/4 × 2 × 3 in (209.55 × 50.8 × 76.2 mm). Length and width are measured over the lid, which overhangs the flutes by 1.2 mm.
- The body is a capsule in plan. Half-cosine flutes, 1.2 mm deep, go all the way around, and the wall follows them at one thickness.
- **The flutes always close.** The perimeter is divided into a whole, even number of flutes as close to the chosen spacing as possible: 82 at 5.63 mm for a spacing of 5.6 mm. Even, so that both ends start in the bottom of a flute and the box is the same on all four sides.
- The lid is a smooth 2.4 mm plate with a 4.5 mm deep insert. The insert is a plain capsule that clears the deepest part of the flutes, so the lid goes on either way round.
- Each end wall has a slot that is open at the top, so a cable can be laid in with its plug on. Each has its own width and height. The opening below the lid's insert is at least as tall as it is wide.

## Compared with the earlier draft

The user's own draft stepped along the perimeter at a fixed distance, so about 82.7 flutes fitted and the last one was cut short. With the draft's thicknesses:

- The outside sizes match: 209.55 × 50.8 mm for the lid and 48.8 × 73.2 mm for the body's width and height. The body is 0.27 mm shorter, because both ends now fall in the bottom of a flute.
- Volumes agree within 0.3% for the box and 1% for the lid.
- The walls match within 1 to 4% near the first flute, and drift apart around the box as the flutes get out of step.
- The draft's outline differed from its mirror image by 251 mm². This one differs by 0.

The library's defaults use a thinner floor and lid, a 1.6 mm wall and the plain insert.

## Use

- For cables only. Chargers, adapters and power strips give off heat and can overheat in a closed box.
- There is no record of a print of this version. `fluted-cable-box-lid-fit-test.3mf` is a 70 mm long, 12 mm tall piece of the rim with a lid to match, ready to open in Bambu Studio. `generate-tests.mjs` rebuilds it, and the editor's export menu makes one for other sizes. It is too short to show whether the long walls bow.

## Audit

`npm run audit -- fluted-cable-box` measures the committed STLs: closed solids, size, flute count, symmetry, lid clearance, both slots and overhangs. It then builds 31 setups at and between the limits. In each it counts the flutes, compares the outline with its mirror images, and tries the lid both ways round, centered and pushed to the side.
