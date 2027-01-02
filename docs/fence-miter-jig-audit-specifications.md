# Fence-Riding Miter Jig Audit Specifications

## Purpose

- Cuts points sharper than 45° on a table saw that tilts only to 45°. The board stands on end against a tall face, so the blade's tilt is the angle of the point.
- The function follows Porthos the Goat's [Customizable Table Saw Jig](https://makerworld.com/models/3708751). That model is under the MakerWorld Exclusive License, so none of its files were used. The geometry here is new and differs in print orientation, stop, handle and fit gauge.

## Saw

| Fact | Source |
| --- | --- |
| The blade rises at most 3 1/8 in (79.4 mm) and tilts 0–45° | [SawStop ICS manual](https://www.sawstop.com/wp-content/uploads/2021/10/M_ICS_WEB.pdf) |
| For bevel cuts, use the fence only on the right of the blade | [Industrial T-Glide manual](https://www.sawstop.com/wp-content/uploads/2021/10/Manual_Fence_ICS_TGI2.pdf) |
| The fence has a face plate on each side, each adjustable in height | Industrial T-Glide manual |
| Tube 3 in wide, panels 1/2 in thick and 2 1/2 in high | SawStop's product listing |
| Metal touching the blade can set off the brake | SawStop ICS manual |

The default fence, 4 in (101.6 mm) wide and 2 5/8 in (66.7 mm) high, is worked out from those
listings. **It has not been measured on the saw.** The newer T-Glide Advance has a different face
and needs its own numbers.

## Geometry contract

- The jig rides on the table, with 1.5 mm of air above the fence. The channel is the fence width plus the fit, a total of 0.6 mm by default.
- No plastic sits on the blade's side of the face below 85 mm. The blade leans away from the face and reaches 79.4 mm, so it cannot meet plastic at any tilt when the fence is set as described.
- There is no metal in the jig and nothing but the board in the blade's path. Until 2027-01-02 a wood backer was screwed to the stop to prevent splinters. It was a second board to cut and replace, so it was dropped; a scrap strip or tape does the same when it matters.
- At least 70 mm of face stands above the roof for clamps.
- The handle is on the far side of the fence from the blade, at the operator's end.
- The two hands are mirror images.

## Print orientation

- It stands on the operator's end. The channel, face and roof are one outline, so the fence fit comes from XY accuracy and clamping loads run along the layers.
- The stop and handle start on the bed. The only ledges are 0.2 mm layer steps in chamfers and countersinks. No supports.

## Fit gauge

- A flat fork with 1.0, 0.8, 0.6, 0.4 and 0.2 mm steps from mouth to roof, marked in hundredths. Pushed down over the fence, it stops at the first step that is too tight.
- It prints in the same plane as the jig's channel, so it also shows the printer's shrinkage over that width.

## Checks

`npm run audit -- fence-miter-jig` measures the committed STLs, then rebuilds the jig with each parameter at each limit and checks that it stays closed, support-free, on the bed and clear of the blade.

Not yet tested: nothing has been printed, and no cut has been made.
