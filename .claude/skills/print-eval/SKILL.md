---
name: print-eval
description: Score a printable model in this repo with npm run eval - print time, plastic, audits, watertight parts, and whether it still builds across its size limits. Use when asked how good a model is, whether a geometry change helped or broke something, or which model to improve next.
---

# Score a printable model

```sh
npm run eval -- <model-id>     # about 10-30 s, needs Bambu Studio
npm run eval -- --catalog      # every model, a minute or more; no Studio needed
```

The scorecard measures the working tree, not the saved `slice.json`:

- **Time and plastic** come from a real slice of everything on the plates. Slicing repeats exactly, so any difference is real.
- **Audit** runs the model's own checks.
- **Sizes** edits each setting the way the app does, at five steps across the limits the app offers. A failure is a part that is open, empty or throws. Some models already fail here; that is a known state, not something you broke. Check `origin/main` before blaming a change.
- **PROBLEM** lines mean the numbers cannot be trusted. A part that does not fit the bed slices to 0 min and 0 g.

To say whether a change helped, use `print-hill-climb`, which compares against a saved starting point.

## What it does not measure

Strength, and how printed parts fit. Never claim either from a score. For strength, `models/router-sled-riser-leg/strength.mjs` measures the plastic really printed per section. For fit, print a coupon and check `docs/fit-library.md`. For clearance between parts on screen, use `blender-check`.

For an assembly, have the model's audit fail on parts that share volume: `overlap` in `scripts/audit-solids.mjs`, used at the smallest, default and largest setting. `models/router-tenon-jig/audit.mjs` is the example. Shift one part by 0.4 mm once to see the check fail.

## Changing the eval

The rules are in `scripts/eval/judge.mjs` and the measuring in `scripts/eval/scorecard.mjs`. Add a case to `tests/e2e/eval.spec.ts` that fools the old version first. Never change either during a climb: the harness refuses to compare scores across versions.
