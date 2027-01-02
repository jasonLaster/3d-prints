---
name: print-hill-climb
description: Improve a printable model step by step against a fixed score - faster to print, less plastic, or fewer sizes that break - keeping only measured gains. Use when asked to hill climb, optimize, lighten, speed up or harden a model.
---

# Hill climb a printable model

One change at a time, measured, kept only if the harness accepts it. Read `print-eval` for what the score covers.

## Set up

1. Pick one goal: `time`, `plastic` or `robust` (fewer failing sizes). If the user did not say, infer it and tell them. `npm run eval -- --catalog` helps choose a model.
2. Work on a branch in its own worktree. Commit, then run `npm run eval -- <id> --start`.
3. Decide when to stop: a target, or three attempts in a row without a gain.

## Each step

1. Say what you expect to change and why, in one line. Find the cause before editing:
   - `time`: look at minutes per feature with `models/sandpaper-box-mesh/sweep.mjs` (`MODEL=<id>`). It also slices many variants at once, so use it to narrow ideas down first.
   - `robust`: reproduce one failing size and find which triangles are wrong. Settings that fail together usually share one cause.
2. Make one change in `src/models/`.
3. Regenerate the committed STLs with the model's `generate-source.mjs`; the audit compares them with the code.
4. Run `npm run eval -- <id> --goal <goal> --note "<what changed>"`.
5. If the shape changed, look at it with `blender-check`: a view from below and a section through the change. The score cannot see thin spots, floating pieces or an odd shape. A look takes well under a second, so do it every time. If Blender is not available, say the part was not looked at.
6. Follow the verdict, and what you saw:
   - `ACCEPT`: commit this step.
   - `NO-GAIN`, `WORSE`, `REJECT`: put back only your own edits from this step. Keep the lesson; the log in `.eval/<id>/log.jsonl` has every attempt.
   - `REVIEW`: it is better, but it changes what gets printed or how it is checked, or a part lost over 5% of its solid volume. Stop and show the user the listed changes. Use `--approve "<their reason>"` only after they agree.

## Do not

- Get a better score from print settings, a smaller part, narrower limits, fewer checks or edits to the eval. These change the question, not the answer.
- Clamp or hide a failing size to pass `robust`. Fix the geometry. If a size is truly impossible, ask before narrowing its limits.
- Stack several changes into one measurement. You will not know which one worked.
- Start over with `--start` to get past a rejection.

## What has worked here

- Outer walls steeper than about 62° avoid the slowdown that 45° walls trigger.
- Small cutouts usually add time and plastic, because every hole gets walls. Large openings with thin webs can save plastic.
- Walls sized to whole lines (about 0.84 or 1.3 mm), unbroken loops, and tall thin parts sharing a plate all save time.

## Finish

Run `npm run slice -- <id>`, the model's audit and its test file. Report a table of every attempt (change, time, plastic, failing sizes, verdict) including the ones that failed, then start against finish. Say plainly that strength and fit were not tested, and name the coupon or part to print first.
