---
name: blender-check
description: Check this repo's STLs in Blender through the rust-blender-mcp tools - clearance between assembled parts, collisions, cross-sections and presentation renders. Use for a second opinion on a mesh, to see how parts fit together, or to render a model.
---

# Check parts in Blender

Needs the `blender` MCP server (`rust-blender-mcp doctor` checks it). If its tools are missing, say so; do not report a check you could not run.

1. Launch your own instance: `session` with `action=launch, headless=true, factory_startup=true`. Pass its pid as `instance` on every call. Do not use a Blender window the user has open.
2. Start empty: `file` with `action=new, empty=true`.
3. Work in millimeters. Run `bpy.context.scene.unit_settings.scale_length = 0.001` with `exec`, and import each STL with `options: {"global_scale": 1}`. Replies round to 3 decimals, so in meters a 0.2 mm gap reads as 0.
4. Parts are saved lying as they print. Place them as they assemble, using the numbers from the model's code in `src/models/`, not by eye.
5. Check:
   - `measure action=check profile=print` for holes, flipped faces and inside-out parts.
   - `measure action=overlaps` for collisions. A part fully inside another is not reported.
   - `measure action=distance` for clearance. Compare it with the clearance the model asks for; a wrong number usually means a misplaced part.
6. `look` from a few angles and really look at the picture before trusting the numbers. Use `view=section` for anything hollow: seen straight on, a cavity looks like a solid face.
7. For a render: `stage`, then `render`. Save it outside the repo unless asked.
8. Close the instance with `session action=close`.

This measures the model, not the print. Printed clearances come out tighter; see `docs/fit-library.md`.
