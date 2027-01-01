# 45° Drill Guide Audit Specifications

## Geometry contract

- One bore for a single bit, 9.75 mm by default, finished at the bit diameter plus 0.15 mm total clearance.
- The bore axis is 45° from the flat seating face by default. It enters the top toward -X and exits the seating face toward +X, so the drill approaches from the -X side.
- The bore entry is a round spot-face square to the bore, so it sits at the drill angle (45° by default). It leaves a flat band around the bit, 12.7 mm (1/2 in) by default, so a stop collar or drill nose seats flush. Its uphill rim sits 1 mm below the top.
- Apart from the spot-face, the top is flat and parallel to the seating face so clamps bear squarely.
- Flat clamp lands extend on both sides of the bore along ±Y, perpendicular to the drill's approach plane, so clamps never sit in the drill's path. The default land is 44.45 mm (1 3/4 in) each side.
- The default guide is 34 mm tall, about 29.0 mm of guidance along the bit axis from the spot-face to the exit, in a 78.0 × 136.2 × 34 mm envelope. About 8 mm of material stays under the low side of the spot-face.
- Angled V sight grooves (2 mm deep, 3 mm wide) on both ±Y ends run parallel to the bore axis. Hold the drill parallel to either groove to sight the angle; each groove meets the seating face at the exit point.
- Vertical V notches on both ±X faces mark the bore centerline.

## Parametric limits

- Bit diameter 3–13 mm, clearance 0–0.4 mm, angle 30–75°, entry band 2–20 mm, height up to 50 mm, wall 3–15 mm, clamp land 15–60 mm.
- Guide height has a floor: the 1 mm lip, the spot-face drop and a 3 mm minimum wall under it. Height is raised automatically when angle, bit or band changes need it.
- Guidance under twice the bit diameter, clamp lands under 25 mm, and walls or spot-face floor under 3 mm are flagged.

## Print orientation

- Print seating face down. At 45° or steeper the bore ceiling overhang stays at or under 45°, so no supports are needed; shallower angles are flagged.

## Printable STL checks

- `npm run audit -- angled-drill-guide` checks closed topology, the envelope, that every upward face is either the flat top or the spot-face, that the spot-face is perpendicular to the bore with the configured band, the measured bore angle and diameter, guided length, clamp lands, minimum wall, and the sight grooves.
