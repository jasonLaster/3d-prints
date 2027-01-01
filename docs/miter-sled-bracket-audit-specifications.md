# 45° Miter Sled Bracket Audit Specifications

Source: design brief Revision A, December 30, 2026.

## Geometry contract

- The origin is the bracket's right angle on the plywood top. The reference edge runs along X at Y = 0.
- The fence contact face lies on X + Y = leg. Flange thickness only extends inward, so it never changes the 45° fence angle.
- The rail slides into a stopped dovetail groove from the X = 0 end. Its flat face is flush with the bracket face and the plywood edge, and its lip hangs 8 mm below the plate.
- The tongue clears each flank by the fit clearance, measured normal to the flank, and stops 0.3 mm short of the groove root. The assembled rail and bracket must have zero solid interference.
- A 0.6 mm relief runs along the bottom of the reference face and the bottom of the fence face, so a plywood or fence corner cannot hold either contact off.
- Horizontal bracket holes are teardrops. Rail holes are round because the rail prints lying down.

## Blade side

- The parts are handed. The default is a sled that runs left of the blade; the Sled position control mirrors the bracket and rail for the right.
- The coordinates above describe the right-hand part. The left-hand part is its exact mirror image, x → leg - x. Bracket and rail must be the same hand.
- Hand is named from behind the sled with the fence behind the work: the locating edge is the sled's outer edge, away from the blade.

## Departures from the brief

- The base has three round Ø5 mm holes instead of the brief's 12 × 4.5 mm slots. The rail sets position and angle, so the screws only clamp; round holes stop the bracket creeping along the edge and leave about 0.4 mm of play per side for a #8 screw.
- The middle base hole is at (58, 20), not (58, 18), so an 11 mm washer clears the dovetail boss.
- The end gussets are trimmed from 30 mm to clear the groove and a washer. The audit reports the live values.
- The second M3 retaining screw is near X = 96.5, not 105, because the flange covers its nut slot at 105.
- The groove stops near X = 106.5, before the flange corner. The rail and its lip still run the full 120 mm.

## Hardware

- Fence: four #8 × 3/4 in screws. Base: three #8 × 1 in screws with washers. Rail: two M3 × 14 mm screws with nuts.
- Screw covers are computed from nominal sizes. Measure the actual screws and wood.

## Print

- Print the coupons first: one female and three males at 0.25, 0.30, and 0.35 mm, marked with four, five, and six notches.
- The first set (0.10, 0.15, and 0.20 mm; one to three notches) was printed on December 31, 2026. It was PLA+ on a Bambu Lab P2S with a 0.4 mm nozzle. The 0.20 mm coupon only just fit, so the rail default is now 0.30 mm per flank instead of the brief's 0.15 mm. A looser rail was printed and used after that, most likely the 0.30 mm one, going by memory. How it felt is not recorded, so it is not in the fit library.
- Print the bracket base down, and the rail on its outer face with the tongue up. The blind groove roofs are 45° slopes.
- The Bambu project uses PLA Tough+, because PLA+ is what the user prints. The brief's starting profile is PETG, 0.4 mm nozzle, 0.20 mm layers, 5 walls, 5–6 top and bottom layers, 40% infill.

## Not verified here

- Slicer preview, printed fit, strength, and cut accuracy need physical checks.
- The blade path is not modeled. Its audit row always warns until checked at the saw, disconnected, through full travel.
