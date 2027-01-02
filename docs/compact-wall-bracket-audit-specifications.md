# Shelf Bracket Audit Specifications

The model id is still `compact-wall-bracket`, so old links and saved versions open. Their sizes do not carry over: the earlier bracket had no wall or shelf flange and no screw holes, so they open at the default size. Only the edge chamfer and the gap between brackets are kept.

## Reference and credit

- The form follows [Heavy Duty Structural Shelf Brackets, set of 3](https://makerworld.com/en/models/2941210-heavy-duty-structural-shelf-brackets-set-of-3) on MakerWorld. Its page could not be read automatically, so its license is unconfirmed and is treated as one that bars remixes.
- The three supplied reference files are not in this repository and none of their mesh was used. The geometry here is drawn from scratch. The files were only measured:

| | Reference | This bracket |
| --- | --- | --- |
| Sizes | 132, 176 and 220 mm legs, one shape scaled by 0.6, 0.8 and 1 | 127, 177.8 and 215.9 mm legs, each with its own thicknesses |
| Flanges | Two equal, 48 mm wide on the large size | 30, 36 and 42 mm wide |
| Truss | Brace and corner strut, centered on the flanges | Brace and corner strut, flush with one side |
| Screws | Three per flange, two of them side by side | Three in the wall, two in the shelf, in one line |
| Print orientation | Standing on a flange | Lying on the truss |

`models/compact-wall-bracket/reference/` still holds the source STL of the earlier bracket. Nothing uses it now.

## Geometry contract

- Two flanges meet at the shelf's back corner. A brace joins their ends, and a strut runs from the corner to the middle of the brace.
- The truss is flush with the bed side and the flanges stand up past it. That leaves an open lane where every screw can be driven straight in.
- All three wall screws of a bracket sit on one vertical line, so they reach the same stud. Two are near the shelf, where the load pulls hardest.
- Flanges are 5 mm thicker where they meet the truss and slope down to their own thickness.
- Screw seats are flat. A countersunk head would wedge the layers apart.
- Left and right are mirror images. Their slopes nest, so a pair of any preset fits one 256 mm bed with 4 mm margins.

## Print orientation

The bracket lies on its truss side. Each layer is a whole triangle, so the brace, strut and flanges carry the shelf's load along the layers. Only the round roofs of the screw holes and seats hang in the air.

The weak direction is across the layers: a wall screw bends its flange away from the truss that way. The thicker root and the two upper screws are there for that.

## Not tested

- **There is no load rating.** Nothing has been printed or load tested, and no strength was calculated.
- PLA creeps under constant load and softens in heat. Load the shelf a little at a time and check it now and then.

## Checks

`npm run audit -- compact-wall-bracket` measures the committed STLs. It checks for closed meshes, overhangs, clear screw holes, flat seats at the full flange thickness, a straight driver path to every screw, brace width, mirror symmetry and the nested pair. Then it rebuilds the bracket for each preset and with each parameter at each limit and repeats the left bracket's checks.

`tests/e2e/compact-wall-bracket.spec.ts` covers the presets, coupled limits, warnings, old links and saved versions, and the exported files.
