# MakerWorld package for the push stick set

`node models/push-stick-set/makerworld/build.mjs <new folder>` builds the upload folder. It needs Bambu Studio, and refuses to touch a folder that exists.

- `listing.md`: text for the upload form, and the photos to take
- `push-stick-set-makerworld.3mf`: Bambu Studio project, six named plates, PLA and TPU kept apart
- `slice-report.json`: time and filament per plate
- `stl/`: the ten parts, the same files as on the site
- `images/`: one computer render, for use only as the listing explains
- `customizer-UNTESTED/push-stick-set.scad`: the parametric version. **It has never been run.** Don't upload it until someone has rendered every plate and compared it with the STLs.

## What the customizer can't do

MakerWorld's Parametric Model Maker supports multiple plates and colors, but we found no filament type setting. People who customize the set must assign TPU to the feet themselves.
