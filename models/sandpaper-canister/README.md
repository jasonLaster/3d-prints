# Sandpaper Canister

The 165.1 mm (6.5 in) outside diameter leaves a 155 mm opening for 152.4 mm (6 in) sanding discs. The chamber below the neck is 160.3 mm across. The default stack depth is 45 mm and the closed canister is 50.3 mm tall. Tip the open canister to slide out a disc or lift the stack.

Open the Sandpaper Canister in the app at `/?model=sandpaper-canister`. Edit the outside diameter, stack depth, body wall, floor, lid top, and the radial and vertical lock clearances. Use **Exploded** to see the body lugs and the matching tracks inside the lid. **Workspace actions** has separate **Export body** and **Export lid** actions. Export both pieces with the same settings.

Print the body upright and the lid with its top face on the bed. The STLs already have those orientations. Print them on separate plates at the default size. The lug undersides and internal rails use 45-degree lead-ins. Start with the modeled 0.35 mm radial clearance per side and 0.35 mm vertical clearance. Physical fit depends on the printer, material, and slicer settings and has not been tested.

To close, lower the lid onto the rim and rotate gently until the three lugs drop through the entry slots. Then turn clockwise about 28° to the stop. Reverse the turn to lift the lid off.

The [body STL](../../public/models/sandpaper-canister/sandpaper-canister-body.stl) and [lid STL](../../public/models/sandpaper-canister/sandpaper-canister-lid.stl) contain the default configuration. The concept uses the supplied screenshots as visual references. The geometry is generated from the parameters in this repository.

Run `npm run audit -- sandpaper-canister` to check the dimensions, meshes, and modeled lock travel. After intentional default geometry changes, regenerate both STLs with `node models/sandpaper-canister/audit.mjs public/models/sandpaper-canister/model.json --write-stls`.

## Lid fit test

The 65 mm fit-test pair uses a 12 mm stack depth and the same lug profile and 0.35 mm radial and vertical clearances as the full-size model. Print the [test body](../../public/models/sandpaper-canister/sandpaper-canister-fit-test-body.stl) upright and the [test lid](../../public/models/sandpaper-canister/sandpaper-canister-fit-test-lid.stl) top face down. Check that the lid drops into the entries, turns clockwise to the stop, resists lifting while locked, and lifts off after turning back. The shorter arc length at this diameter and the smaller print footprint can affect how the lock feels compared with the full-size print.

If the printed lid has play, try the [tighter replacement lid](../../public/models/sandpaper-canister/sandpaper-canister-fit-test-tight-lid.stl) on the same 65 mm test body. It reduces the modeled radial clearance from 0.35 to 0.20 mm per side and the vertical clearance from 0.35 to 0.12 mm. Print it top face down.
