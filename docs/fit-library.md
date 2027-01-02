# Fit Library

Records how printed joints really fit, and turns a named fit into a clearance.

## Where measurements live

`src/fits/measurements.json` is the shared record. The app's **Fits & coupons** section
saves a new result in that browser first, where every model can use it at once.
**Send as GitHub issue** or **Copy JSON** gets it into the file, including from a phone.

A repo file was chosen over Convex because the site is public and its Convex
functions have no login: anyone could add a "measurement" that changes a suggested
clearance. A file also gives every entry a review and a history. The cost is one
extra step, and unsent results stay on the device that logged them.

Use `null` for a printer, nozzle or material that was not recorded. Do not guess.
Only add a result that was reported from a real print.

## How a named fit is chosen

1. Only prints of the same joint type count. A print from a known different printer,
   nozzle or material is skipped, and the app says it exists.
2. If a print had that result, its exact clearance is used and shown as **Measured**.
   Ties go to the best setup match, then the closest engaged length, then the newest.
   Nothing is averaged or interpolated.
3. Otherwise a starting guess is shown as **Default**. It moves only if a measurement
   shows it is out of order.

Choosing a fit just writes the raw number. The URL stores that number, never the fit
name, so old links and defaults do not change when measurements are added.

## What the data supports today

One print: a 25 mm dovetail at 0.20 mm per flank was snug in PLA+, on a Bambu Lab P2S
with a 0.4 mm nozzle. It does not establish a clearance for the miter sled's 106 mm
slide, for other materials, or for any other joint. Every other value is a default.

## What each clearance means

| Joint | Stored as |
| --- | --- |
| Sliding dovetail | Per flank, square to the flank |
| Round peg, printed hole | Diametral |
| Flat tongue in a slot | Total, both sides added |
| Bolt or metal shaft in a printed hole | Diametral |
| Nut pocket | Total, across flats |
| Runner in a machined slot | Total |

| Model parameter | Meaning in its geometry | Named fit |
| --- | --- | --- |
| Miter sled `fitClearance` | Per flank | Sliding dovetail |
| Simple Box `lidClearance`, `lipClearance` | Per side | Flat tongue ÷ 2, original box size only |
| Joint sampler `dovetailClearance` | Per flank | Sliding dovetail |
| Joint sampler `hardwareClearance` | Total across flats | None: not test printed |
| Metric knobs `boltClearance` | Diametral | Bolt or shaft |
| Metric knobs `nutClearance` | Total across flats | Nut pocket |
| Drill bit holder `bitClearance` | Diametral | Bolt or shaft |
| Drill guide `boreClearance` | Diametral | Bolt or shaft |
| Miter runner `runningClearance` | Total | Runner in slot |
| Pipe clamp `pipeClearance` | Diametral | None: a snap clip |
| Router mortise `templateWiggle` | Total, also enlarges the mortise | None |
| Router mortise `workpieceWiggle` | Total, set by sliding the jaws | None |
| Router tenon `tenonAllowance` | Total extra wood, so more is tighter | None |
| Sandpaper box `slotClearance` | Total | Flat tongue |
| Upright sandpaper box `slotClearance` | Total, at the tips of the divider's ears | None |
| SawStop runner `runningClearance` | Total, before its springs are adjusted | None: springs take up the play |
| Sconce brackets `sidePlay` | Total, screw in slot | None: the play only makes room for drilling errors |
| Sconce keyhole rail `wiggle` | Each way, wall screw in its button | None: tightening the screw takes it up |
| Sconce French cleat `sidePlay` | Total, light half between the wall half's stops | None |
| Adjustable sled leg `keyClearance` | Total, both directions | Flat tongue |
| Push stick `footClearance`, `slotClearance` | Per side | None |
| Fence miter jig `fenceClearance` | Total | None: use its fit gauge |
| Keyhole tabs `clearance` | Minimum gap for checks and limits | None |

`src/fits/modelClearances.ts` holds this mapping. A test fails if a catalog model adds
a clearance without an entry.

Simple Box walls stretch with the box, but the lid and stacking foot assume the
original 2.6 mm wall. Away from 330.2 × 76.2 mm the real gap differs from the number
shown, and wide boxes overlap. The app reports the real gap there and offers no fit.

For magnets, heat-set inserts, nuts, screws and bearings, print the **Hardware Fit Gauge**
(`docs/parts-kit.md`).

## Coupons

Marks are a letter plus hundredths of a millimeter: `V20` is a dovetail at 0.20 mm per
flank. `V` dovetail, `R` round peg, `T` tongue, `B` bolt, `N` nut. **Never change what
an existing mark means**; add new ones. Older miter sled coupons use notches:
n notches = (n + 1) × 0.05 mm per flank.

The dovetail uses the miter sled's groove section and print orientation. Bolt and nut
coupons need a real M5 bolt and nut.

```bash
node scripts/fit-coupons.mjs          # regenerate the STLs
node scripts/fit-coupons.mjs --check  # audit STLs and measurements (part of npm run audit)
```
