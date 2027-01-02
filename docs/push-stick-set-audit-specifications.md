# Thin-Rip Push Stick Set Audit Specifications

## Purpose

- Four table-saw push sticks for narrow rips: 1/8 in, 1/4 in, 1/2 in and 1 in thick by default. Each stick is its nominal thickness from sole to handle, so the whole stick passes between the blade and the fence when the strip is that narrow. Use the stick no thicker than the gap.
- The sole is a separate TPU foot with a heel hook. The blade is expected to nick it; it presses out and a new one presses in without tools.
- A low slotted rack holds the four sticks standing on their soles, long side horizontal and handle up, one slot each. The handle also has a hole for hanging.

## Geometry contract

- The shape follows a common low-profile pusher: each default stick is 240 mm long with a 30 mm body that rides the stock, tapering over the front 90 mm to a 20 mm toe that still leaves 5 mm of wall above the first socket. A solid post handle rises from the heel and leans 12° toward the toe to a flat top 135 mm above the sole.
- The post is 32 mm across the waist, with both edges curving in, and flares into a 46 mm pommel that fills the palm. A 20 mm fillet joins it to the body, leaving at least 80 mm of grip for a fist. An 8 mm hang hole sits in the pommel.
- The TPU foot is an 8 mm strip the full length of the stick, with a 3 mm toe chamfer and a 6 mm deep, 14 mm long heel hook below the sole at the handle end.
- Cutouts save plastic. The default is a regular honeycomb: 16 mm pointy-top hexagons with 1.7 mm webs (four 0.42 mm lines) on one grid (a row on the body band, a column on the stick's midpoint), clipped to a 3.5 mm rim around the outline, sockets, label and hang hole. Clipped cells have their cut corners rounded, and pieces under 35% of a cell or narrower than 3 mm are dropped. Large windows with a 7 mm frame, or whole circles, are the alternatives. Under FDM every small hole adds its own walls, so cells are large and webs thin: at 3 walls and 20% infill the set slices at 7 h 51 m and 298 g, against 6 h 27 m and 297 g with windows, 6 h 17 m and 314 g solid, and 10 h 47 m and 346 g with 8 mm cells and 2.5 mm webs. Cutouts are cut straight through with square edges so webs keep their width.
- The face edges round over 2 mm by default, on both faces and around the hang hole. Each stick is limited to half its thickness less 0.3 mm, leaving a flat band mid-edge (1.29 mm on the 1/8 in stick). The sole edge stays square so the foot meets it flush. The roundover is built from slabs about 0.25 mm tall, near the layer height.
- The foot joins the stick edge to edge through three puzzle dovetails at 30, 120 and 210 mm: an 8 mm neck widening to 14 mm over 7 mm. The foot presses in sideways, through the thickness, and the flanks hold it against push, lift and drag.
- All clearance is in the PLA socket (0.05 mm per side by default, mitered so the gap is even along the slanted flanks). The TPU tab is the same on every foot.
- The stick's size is engraved 0.6 mm deep on the body near the toe: "1/8", "1/4", "1/2", or whole millimeters for sizes off the 1/16 in grid.
- The rack is 186 mm long (stick length − 30 mm toe overhang − 14 mm hook − 10 mm margin). Its slots are 18 mm deep, 0.75 mm play per side, with a 1.2 mm lead-in, and run out both ends so sawdust falls through. The slot floor sits 3 mm above the hook depth, so the hook hangs past the rack's back end without touching the bench. 15 mm side flanges carry two 4.5 mm screw holes.

## Parametric limits

- Stick length stays within the 248 mm usable P2S bed; the rack follows it.
- The body keeps room for the sockets plus a 9 mm band for the engraved size; the foot height is capped by the same rule.
- The handle top stays at least the handle width, the fillet and 30 mm of grip above the body, and within the bed with the hook.
- The rack's slot depth stays 2 mm below the tapered body where it enters the rack's front end.

## Fit coupon

- One PLA bar, the thin stick's thickness, with sockets at 0.00, 0.05, 0.10 and 0.15 mm per side, marked 00, 05, 10 and 15.
- Print it with the thin TPU foot first. Press one of the foot's tabs into each socket and keep the tightest that goes in by thumb and does not fall out. TPU 95A is compliant, so a snug fit usually lands at 0.00–0.10 mm.

## Print orientation

- Sticks, feet and coupon print flat, so the dovetail flanks are vertical walls and the fit is set by XY accuracy, not layer steps.
- The rack prints base down. Nothing needs supports.
- The sticks, rack and coupon are PLA and are in the Bambu Studio project. The feet are TPU and are left out of it; print them from their own STLs with a TPU profile.

## Printable STL checks

- `npm run audit -- push-stick-set` confirms every committed STL matches the code, is a closed 2-manifold on Z = 0 and fits the bed. It checks each stick and foot share a thickness, that rays cross the cutouts, that each stick is thinner just inside its top edge by the roundover profile and full thickness a radius further in, that cutouts and roundovers save plastic against the solid sticks, the stick length, handle and hook heights, and measures with rays that each socket is exactly `2 × clearance / cos(flank)` wider than its tab, that the rack has one opening per stick, each its thickness plus the play, run out both ends, and leave the hook hanging past the rack.

## MakerWorld package

- `models/push-stick-set/makerworld/` holds the listing text, the OpenSCAD source for MakerWorld's customizer and the script that builds the upload folder. The audit checks that the OpenSCAD defaults and fixed sizes equal the model's; it does not render that file. `check-scad.mjs` there does, and needs OpenSCAD installed.
- The handle and honeycomb look are inspired by naregj91's "Ergonomic Table Saw Pusher" on MakerWorld. Keep that credit in the listing.
