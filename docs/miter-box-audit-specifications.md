# Parametric Miter Box Audit Specifications

The idea comes from the [Ultimate Parametric Miter Box Generator](https://makerworld.com/en/models/2779274-ultimate-parametric-miter-box-generator)
by HAURAN on MakerWorld: a box sized to the work and the saw, with a raised platform, custom angles and countersunk
screw holes. The geometry here is original. None of that model's files were used, and only search summaries of its page
were available.

## Geometry contract

- The underside is on Z = 0, which is also the build-plate face. The work runs along X.
- Angles are measured from a square cut. A slot at angle a follows x = center + y · tan(a), through both walls.
- Slot width is the saw's kerf plus the blade clearance. The top 0.8 mm flares so the saw drops in.
- The platform stops 3 mm short of each wall. Sawdust falls into that gutter instead of holding the work off the wall.
- Each slot stops inside the platform, so the floor stays in one piece with at least 3 mm under the cuts.
- At least 12 mm of wall stands between slots, and 15 mm beyond the outer ones. The box grows when they need more length.
- Crossed slots share one center. If that leaves too little wall, the slots go side by side and the audit warns.
- Each screw hole starts near an end and moves inward until its head is clear of every slot.

## Accuracy

- Blade wander is atan(blade clearance ÷ guided length), using the shortest slot. It is a limit, not a prediction.
- The blade gauge has the wall's thickness and five slots, from 0.1 to 0.5 mm of clearance, marked with one to five notches.
  The box guides the saw in two walls, so it feels a little tighter than the gauge.

## Checks

- `npm run audit -- miter-box` measures the committed STLs with rays: slot angles, widths and depths, channel, platform,
  gutter, screw holes, overhangs, closed topology and bed fit.
- `tests/e2e/miter-box.spec.ts` passes a solid blade through every slot in five setups, checks the wall between slots, and
  rebuilds the box at every parameter limit.

## Not verified here

- Nothing has been printed. The 1 mm kerf and 0.3 mm clearance are starting values, so print the gauge first.
- Wall stiffness, wear and cut accuracy need a real saw.
