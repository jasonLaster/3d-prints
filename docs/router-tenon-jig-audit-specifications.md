# Handheld Router Tenon Jig

The board lies flat under a deck, with its end showing in a window. It replaces a version that
guided a bearing bit around an upright board. That one had nothing to hold or line up the board, and
its bearing ran inside the guide opening, where it could not follow the outside of a tenon.

## Where the sizes come from

- **Shoulder**: the guide bushing runs along the near edge of the window. The bit cuts
  `(bushing − bit) ÷ 2` past that edge: 2 mm for a 12 mm bit in a 16 mm bushing.
- **Length**: a stop sits in the window and the end of the board is pushed up to it. Its length is
  `window − shoulder offset − tenon length`. It lifts out before routing.
- **Thickness**: each face is cut `(stock thickness − tenon − extra) ÷ 2` deep. Both faces are cut
  against the same deck, so the tenon is centered without measuring. An error in the measured
  stock thickness goes straight into the tenon, so measure it.
- **Width**: the same, with the board on edge: `(stock width − tenon width) ÷ 2`.

The depth gauge has a step for each depth, including the deck: T for the faces and W for the edges.
It prints on its side, so that the heights do not round to whole layers.

## How it holds together

- **Deck**: 214 × 168 × 16 mm with a 60 × 112 mm window. The router rests on both sides of the
  window. The 34 mm bridge at the far side keeps it from tipping.
- **Jaws**: the same part twice, on tongues in straight slots, clamped by M5 × 25 mm screws and wide
  washers. They end at the window, before the bit. They take 18 to 92 mm stock.
- **Vise**: closes on the lower part of the jaws. The vise and the bench stay below the bit, which
  runs past both sides of the board. The audit checks that 15 mm of jaw is left for it.

## What the audit measures

`npm run audit -- router-tenon-jig` measures the committed STLs: the window, the tenon that the
length stop gives, and both steps of the depth gauge. It then puts the jig together for both passes
with three sizes of stock, and fails if two parts share any volume, or if the bit can touch a jaw
anywhere along the shoulder. Last, it builds every part at both ends of every setting and checks
that the bit still gets past the board.

The router, bushing, bit, stock and screws are preview-only and are never exported.

## Not tested

Nobody has printed or routed with this jig yet. The stiffness of the deck beyond the board is a
design choice, not a measurement: keep the router's weight over the board. Cut in scrap first, in
light passes, and follow the limits of your router and bit.
