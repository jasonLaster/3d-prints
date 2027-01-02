# Adjustable Router Sled Leg Audit Specifications

## Purpose

- Two legs hold a pair of SBR20 rails for a router sled that flattens slabs. Stacked spacers set the rails for boards from 1/2 in to 3 in; the router sets the final depth.
- The rail slots and spacing match the printed `slab-jig-leg`, so the same rails and carriage fit.

## How the height works

- With no spacers the rails sit 3/4 in above the bench: a 10 mm shoe plus 9.05 mm of leg.
- Each foot has one 1/4, 1/2, 3/4 and 1 in spacer. Together they reach every 1/4 in step from 0 to 2 1/2 in, so the rails go from 3/4 in to 3 1/4 in.
- The app picks the lowest stack that leaves the chosen gap (1/4 in by default) between board and rails.
- Board thickness never changes a printed part.

## Joint and clamp

- A 12 × 20 × 3 mm key on top of every piece fits a 3.5 mm deep socket in the underside of the piece above, with 0.4 mm play. Flat faces carry the load, never the key.
- Keys point up so that every underside is flat. Any piece can stand on the bench, and nothing sticks out below the sled.
- One fully threaded M8 hex bolt per foot runs up from a pocket in the shoe to a washer and nut on the leg. 60, 80 and 100 mm bolts cover 0–1 in, 1 1/4–1 3/4 in and 2–2 1/2 in of spacers.

## Why spacers and not a screw foot

- Four feet on the same spacers match without measuring. Four screws must be leveled against each other every time.
- A spacer carries the load on a 70 × 50 mm foot. A screw raised 2 1/2 in carries it on one 8 mm rod, which can rock as the sled is pushed.

## Printing

- The leg prints on its side so the rail slots are cut across strong layers. Shoes and spacers print flat side down, keys up. No supports: the roof of the shoe's bolt pocket closes around the hole in two stepped layers.
- A slicer rounds heights to whole layers, so a spacer can be up to 0.1 mm off. All four of a size come out the same, which is what keeps the rails parallel to the bench.

## Plastic and time

Sliced for the full kit with Bambu PLA Tough+ at 0.20 mm:

| Change | Time | Plastic |
| --- | --- | --- |
| First version: 78 × 50 mm block feet, 15% infill | 13.1 h | 618 g |
| Taper the foot toward the bolt and trim its ends | 11.6 h | 530 g |
| Taper and trim, plus openings through the spacers | 12.0 h | 515 g |
| Only 10% infill | 11.7 h | 545 g |
| Only 2 walls | 12.2 h | 559 g |
| Only 0.24 mm layers | 12.3 h | 634 g |
| Only a 12 mm bar between the feet | 13.0 h | 608 g |

The design uses the taper, the slimmer bar and 10% infill. With the keys on top, the full kit takes 10.2 h and 448 g. Openings were left out: their extra
walls take longer to print than the infill they replace. The foot keeps its full width under the
rail, where it resists tipping along the rails.

## Not tested yet

- No part of this design has been printed. Key fit, stiffness at full height and how the shoes slide are unproven.
