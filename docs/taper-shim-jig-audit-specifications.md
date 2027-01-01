# Table Saw Taper Shim Jig Audit Specifications

## Purpose

- A printed wedge is glued to rough stock. Its flat fence face rides the table-saw fence; its sloped glue face holds the stock at the target taper, so one straight rip parallel to the fence leaves the stock tapered.
- A foot at the heel (thick end) stops the stock from creeping back during the cut. The foot may be nicked by the blade; it is sacrificial.

## Geometry contract

- The taper angle is the taper depth divided by the taper reference length. The default is 1/8 in over a 12 in reference length, about 0.597°. The angle is never derived from the jig length.
- The glue-face slope equals the taper slope, so over the jig's own glue face it rises only `glueFaceLength × taperDepth / taperReferenceLength`.
- The default jig is 280 mm long and 2.5 in wide, with a 4 mm toe and a heel of about 6.9 mm under the foot.
- The default foot stands 1/2 in above the glue face and is 8 mm thick along the jig length.
- A relief groove (default 1 mm deep, 1.5 × the depth wide) sits in the inside corner between glue face and foot so the stock corner seats tight.
- The stock-length parameter does not change the geometry; it only reports the taper the jig produces across the actual stock.

## Parametric limits

- Jig length and width are capped together so the part fits a 256 mm Bambu Lab P2S bed with a 4 mm margin, either straight or on the 45° diagonal.
- Foot thickness is capped at one third of the jig length.
- Corner relief is capped by the toe thickness minus the 2 mm minimum wall and by half the foot thickness.

## Print orientation

- Print fence face down on the build plate with the foot up; no supports are needed.
- When the jig is too long to lie straight on the P2S bed, the exported STL is pre-rotated 45° onto the diagonal.
- At the shallow default angle each layer step on the glue face is long and thin; this is fine for glue. Fine layers or ironing reduce it.

## Printable STL checks

- `npm run audit -- taper-shim-jig` recomputes the expected slope from the JSON defaults, measures the glue-face slope from the reference STL vertices, checks length, width, toe, foot top, and closed 2-manifold topology, and checks that the P2S print STL fits the bed with its margin.
