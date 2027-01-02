# MakerWorld package for the push stick set

`node models/push-stick-set/makerworld/build.mjs <new folder>` builds the upload folder. It needs Bambu Studio, and refuses to touch a folder that exists.

- `listing.md`: text for the upload form, and the photos to take
- `push-stick-set-makerworld.3mf`: Bambu Studio project, six named plates, PLA and TPU kept apart
- `slice-report.json`: time and filament per plate
- `stl/`: the ten parts, the same files as on the site
- `images/`: one computer render, for use only as the listing explains
- `customizer/push-stick-set.scad`: the parametric version, for MakerWorld's customizer

## How far the customizer file is tested

`node models/push-stick-set/makerworld/check-scad.mjs` renders it with desktop OpenSCAD and compares every part with the site's own geometry, at the defaults, at each setting's smallest and largest value, and for a set of combinations. It needs OpenSCAD with the Manifold engine; it last passed on 2026.12.26.

- At the defaults, the feet, rack and coupon match the published STLs. Each stick matches except for one extra honeycomb opening of about 63 mm² near the handle top.
- With other honeycomb settings, border openings differ by up to 7% of a stick's plastic. Solid, windows and circles match.
- All eight plates together render in about a second with Manifold. One stick takes about 50 seconds with OpenSCAD's older CGAL engine, so the file needs Manifold.

**It has not been run in MakerWorld.** Its latest announced customizer, [v1.1.0](https://forum.bambulab.com/t/203564), uses an OpenSCAD build from September 2025, older than the one tested here. Staff said [Manifold was on](https://forum.bambulab.com/t/150680) for an earlier version; we could not confirm it for this one. Preview the file there before publishing: check that all eight plates appear, and try one changed setting. Users report a limit of about 10 seconds and occasional timeouts.

## What the customizer can't do

MakerWorld's Parametric Model Maker supports multiple plates and colors, but we found no filament type setting. People who customize the set must assign TPU to the feet themselves. Files with several plates also can't be downloaded as STL there, so the STLs are included separately.
