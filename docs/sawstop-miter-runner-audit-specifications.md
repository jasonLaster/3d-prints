# SawStop Miter Slot Runner Audit Specifications

## Purpose

- A printed runner for sleds and jigs on a SawStop Industrial Cabinet Saw (ICS).
- SawStop lists the ICS miter slots as T-shaped: 3/4 in wide at the top, 1 in at the bottom, 3/8 in deep, 11 1/8 in center to center, with the right slot 5 1/2 in from the arbor flange.
- SawStop does not publish the height of the wide part. The 1/8 in default is an assumption: measure the saw, then print the fit coupon.

## Where the idea comes from

- [Miter Slot Rails for RIDGID Table Saw](https://makerworld.com/en/models/1759609) by franklindroosevelt: a T-foot runner that its own screws widen.
- [Universal T-Slot Generator](https://makerworld.com/en/models/2878582) by davide: editable slot sizes and a choice of fasteners.
- Their licenses (Standard Digital File and MakerWorld Exclusive) do not allow remixes or copies here. This is new geometry from the slot's dimensions; no file was downloaded or traced.

## What is different

| | RIDGID rails | This runner |
| --- | --- | --- |
| Screws | The same screw holds the sled and sets the fit | 4 mounting and 3 adjusting screws per runner |
| Guiding edge | Both sides bulge at every screw | One solid, straight edge; springs only on the other |
| Adjustment | The screw head's own 41° cone | A 14° ramp, about 0.09 mm per 1/8 turn |
| Travel limit | None described | The screw seats on solid plastic at 0.65 mm |

## Springs

- Each spring is a 2.4 mm wall, 52 mm long, held at both ends and split from the bar by a 1 mm slit. The T foot stops short of it so it can bend.
- A flat ramp on the spring meets the rim of a #8 flat head. A curved ramp would pinch the head at its edges and push the spring too far.
- Bending strain is estimated as 3 × thickness × travel ÷ arm², for an arm fixed at one end and guided at the other: 0.4% when a spring just fills the slot, 0.9% at the stop. The layers run along the spring, so bending never pulls them apart.

## Clearances

- 0.25 mm total side play before adjusting, 0.5 mm under the bar, 0.4 mm above the T foot, and 1 mm total beside it. The foot only stops lifting; it never guides.
- Mounting screw heads sit 1 mm below the face. Adjusting heads start 1.2 mm below it and only go deeper.

## Test prints

`generate-tests.mjs` writes three Bambu Studio projects. Print them before the runners.

| Project | Holds | What it answers |
| --- | --- | --- |
| `sawstop-miter-runner-fit-coupon.3mf` | One spring at the default sizes | Does the default fit? |
| `sawstop-miter-runner-slot-gauges.3mf` | Bars 18.6 to 19.0 mm wide, and T feet 2.2 to 3.8 mm tall | Slot width at the top, and height of the wide part |
| `sawstop-miter-runner-spring-tests.3mf` | 2.0 and 2.8 mm springs, without a T foot | Which spring stiffness feels best against the default 2.4 mm |

- Width gauges have no T foot and foot gauges have an 18.6 mm bar, so each tries one size only. Foot gauges are marked with a T.
- Set "Play before adjusting" so the bar is as wide as the widest gauge that slides freely. Set "Height of the wide part" to the tallest T that slides in; the model takes its own 0.9 mm of clearance off that.

## Not verified

- Nothing has been printed or tried on a saw. Fit, wear and how long the springs hold their shape are unknown.
