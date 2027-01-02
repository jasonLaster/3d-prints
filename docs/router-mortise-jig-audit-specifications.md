# Handheld Router Mortise Jig

One flat deck, a template that lifts out of it, and two jaws that grip the stock. It replaces a
version with two loose rails, whose knobs stood above the surface the router had to slide on.

## The opening

The opening on each axis is `mortise + guide-bushing outside diameter − cutter diameter + play`.
Its corners have the bushing's radius. A 10 × 40 mm mortise with an 8 mm bit, a 16 mm bushing and
0.2 mm play needs 18.2 × 48.2 mm. The play also ends up in the mortise, half on each side.

Each template has its mortise size, bushing and bit engraved, because it is only right for that pair.
Center marks run down the walls of the opening to the stock.

## How it holds together

- **Deck**: 216 × 150 × 14 mm. All screw heads and washers sit 0.8 mm or more below its top.
- **Jaws**: the same part twice. Two tongues on each run in straight slots, so a jaw cannot turn
  away from the template. Each is clamped by two M5 × 25 mm socket-head screws with 15 mm DIN 9021
  washers, into M5 nuts that slide in from the side. They take 20 to 80 mm stock.
- **Scale**: marks for every 5 mm of stock width at both ends of the deck. The inner face of each
  jaw lines up with its mark.
- **Template**: sits on a 6 mm ledge, held by four M4 × 12 mm flat-head screws into nuts pressed in
  from below. It stops 0.2 mm short of the stock, so that only the deck rests on it.
- **Vise**: the vise squeezes the jaws onto the stock. The screws only keep the jaws where they are.

Turning the jig end for end and taking a last pass centers the mortise, even when the jaws are not
set quite the same.

## What the audit measures

`npm run audit -- router-mortise-jig` measures the committed STLs: the opening and the mortise it
makes, the depth of the washer seats, and the depth gauge. It then puts the jig together at 20, 38
and 80 mm stock and with 13 and 18 mm decks, and fails if two parts share any volume or a screw
stands too high. Last, it builds every part at both ends of every setting.

The router, bushing, bit, stock and screws are preview-only and are never exported.

## Not tested

Nobody has printed or routed with this jig yet. The strength of the deck, the grip of the jaws and
the fit of the template are design choices, not measurements. Cut in scrap first, 3 to 5 mm deeper
on each pass, and follow the limits of your router and bit.
