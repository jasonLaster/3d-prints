# Brand

The mark is three printed layers. The top one, in orange, is the layer being printed.

## Files

| File | Use |
| --- | --- |
| `public/brand/mark.svg`, `mark-dark.svg` | The mark alone, for light and dark grounds |
| `public/brand/logo.svg`, `logo-dark.svg` | The mark with the name. The letters are outlines, so no font is needed |
| `public/brand/share.png` | 1200 × 630, for links shared in chat and social apps |
| `public/favicon.svg` | Browser tabs. Follows the system's light or dark setting |
| `public/favicon.ico` | Browsers that cannot use the SVG. On a white tile, so it shows on any tab |
| `public/apple-touch-icon.png` | 180 × 180, for phone home screens |
| `src/library/SiteName.tsx` | The mark and name in the site |

`node scripts/brand.mjs` redraws the PNG and ICO files from the SVGs.

## The mark

- It is drawn on a 24-unit square. Bars are 6 high with gaps of 3, and 12, 18 and 24 wide.
- Use it at multiples of 8 px (16, 24, 32). Its bars and gaps are then whole pixels, and stay sharp.
  16 px is the smallest size.
- Only the top layer is orange. The others are the text color of the page.
- In one color, for an embossed print or a stamp, all three layers take that color.
- Leave at least one bar height (a quarter of the mark) clear on every side, except in the favicon.
- Do not tilt, outline, shade or reorder it. It does not move.
- On screens under 360 px wide the site header shows the name without the mark.
- Show it once on a page. Beside the name, the mark is as tall as the name's font size.

## Color

| Color | Value | Use |
| --- | --- | --- |
| Print orange | `#ff6419`, `--brand` | The top layer of the mark, and nothing else in the interface |
| Ink | `#111111`, `--foreground` | Text and the lower layers |
| White | `#ffffff`, `--background` | The page |
| Violet | `#6259eb`, `--accent` | Controls, links in use and selection. Never the mark |

The dark theme keeps the orange and changes the rest. Its values are in `src/styles.css`.
Orange also appears in the photos, as the color of most printed parts.
Orange text on white has too little contrast to read (about 3:1), so it is never used for text.

## Type

Inter, at the weights the site already uses: 600 for the name and headings, 500 for labels and
links, 400 for text. The name is always "3D Prints", with a space and a capital P.
