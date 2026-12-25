# The Puzzle Stool

Little Joinery is a working name for a hardwood puzzle stool shop offering DIY kits and pre-made stools. The storefront has its own entry at `/puzzle-stool/`. The root URL still opens the 3D Prints workspace. The two applications share the Vite build. The shop does not need a Convex account, Shopify credentials or a server to try the standalone version.

## Try it

```sh
npm ci
npm run dev -- --open /puzzle-stool/
```

1. Choose **DIY kit** or **Pre-made**. Switching keeps the design intact. Open **View in 3D** and tap either E in Lee’s stool. Rotate the model to look into the matching pocket.
2. Under **Personalize**, type a new name and use **Mix colors** to choose each letter independently. Open **Seat wood** to compare hardwoods. The picture switches to a live model when you make a change. The gallery always shows examples.
3. Open **Size** to adjust the width, depth and total height in quarter-inch increments. **Legs & wedges** lets you choose the two woods separately. Try walnut wedges across the ends of maple legs, then switch to **Top view** for a closer look. Open **Finish** to select a wood finish and switch between stained and painted letters. The other rows fold up and show your current choices.
4. For a pre-made stool, **Stool details** explains the workshop finish and shows the assembly charge. For a DIY kit, **Kit options** shows the wooden parts separated. Try **Assemble**, then choose whether to include a mallet and brushes. **What’s included** lists the supplies for this exact design.
5. Use the heart to save a copy or **Share design** for a price-free image. The web version also offers a link. Add the design to the bag. Choose **Review designs** (or **Review your kit** for kits only) to print or save a summary.

To build the regular site and then a single HTML file for offline review, run the following commands in order. A regular Vite build clears the output directory.

```sh
npm run build
node scripts/build-puzzle-stool.mjs
```

Open `dist/little-joinery.html` in a browser. Images, fonts and the modeler are embedded. On the web, the Three.js viewer loads on demand. The top-down drawing stays available when WebGL is unavailable.

## Where the design came from

The starting point is the **Lee Step Stool** in the Jig repository at revision `3447f3f499dd0bb6ac5c8bdfe780143641a5503c`. The design notes in `docs/lee-step-stool-design.md` and the source in `src/models/leeStepStool.ts` specify the selected dimensions, which supersede the illustration. Lee’s stool has a 13 × 9 × 1½ inch sycamore seat, four 1¼ inch diameter cherry legs with 6¼ inches exposed, and a total height of 7¾ inches. The storefront starts new designs at 7 inches overall, with 5½ inches of leg exposed below the same seat. The three 2 × 3¼ × ¾ inch inserts have an inch of space between them, a half-inch finger well at each pocket and a 1/16 inch top roundover.

The [product options](../src/puzzle-stool/product.ts) feed the [letter outlines](../src/puzzle-stool/letters.ts), [3D parts](../src/puzzle-stool/geometry.ts), [top view](../src/puzzle-stool/Proof.tsx), estimates and packing lists. The viewer adapts Lee’s L and E and adds a rounded A–Z alphabet. Repeated letters are separate pieces. The seat has real sockets and pocket floors, including the islands inside letters such as O. Each finger well sits beneath the widest foot near the bottom of its letter. The four through legs have tapered slots and removable wedges that sit flush with the seat. Wedge proportions are illustrative. Older links and saved designs default to maple wedges at the same price. Rotation, lifting, assembly and zoom only change the view.

The design borrows the size and color choices of [JandP Wood Products on Etsy](https://www.etsy.com/listing/96795154/name-puzzle-step-stool-bench-birthday) and [Hollow Woodworks](https://www.puzzlestools.com/product/Classic-Maple-Stools). Here, a long name widens the seat automatically and each occurrence of a letter gets its own color. [Thuma](https://www.thuma.co/products/classic-bed) informed the large material and joinery shots. [Oakywood](https://oakywood.shop/products/wooden-standing-desk) and [Pickawood](https://www.pickawood.com/eu/configurator) informed the way dimensions, finishes and optional extras sit alongside the preview and price.

## Before taking orders

- The working range is one to nine unaccented letters A–Z, width 11–21 inches, depth 8½–12 inches and overall height 5½–9½ inches. The minimum width rises with the letter count. The workshop still needs to approve the range, minimum strokes, tooling, retention, finish allowance, load limits and physical fit. The model is a customer preview. Keep manufacturing files and CAM in Jig.
- The images and [wood samples](../src/puzzle-stool/images) are generated illustrations. The grain, finishes and sample colors are approximate. Substitute approved photography and material swatches before sale. DM Sans and Fraunces are served with their [font licenses](../src/puzzle-stool/fonts).
- Pricing is illustrative in USD. The default kit costs $195, including the $175 base kit, a $15 mallet and two brushes for $5. Both tool options can be removed. Material, size and finish options can change the estimate. The sample walnut premium is $20 for the top and $6 for the legs. All wedge woods are included. A kit includes a prepared seat, four legs, wedges, felt, maple letters, finishing supplies, selected colors, sandpaper, glue and a guide. Only distinct paint or stain colors appear in the packing list.
- Pre-made stools cost 25% more than the complete DIY kit with the same wood, size and finish. The standard pre-made stool costs $243.75. Tool preferences affect DIY pricing only. Pre-made stools arrive assembled and finished with removable letters and no DIY supplies. Older saved designs and links default to DIY.
- The saved list and bag live in this browser. URLs can contain the name and design details. Share a picture to leave the price and link out. A private browser or disabled storage may keep changes for only the current visit.
- The flow ends at the printable summary. A future Shopify integration can take each line’s validated `Design` and quantity, preserve letter order, and map the selections to actual inventory and pricing. Recheck availability, pricing and workshop constraints on the server. No customer, shipping, order or payment data is collected by checkout here.

## Checks

```sh
npm run audit
npx playwright test tests/e2e/puzzle-stool.spec.ts --workers=1
```

The [tests](../tests/e2e/puzzle-stool.spec.ts) cover geometry and letter fit, saved configurations, URL and bag validation, the photo and 3D views, assembly, a keyboard edit, mobile layout, downloads, printed pages and a WebGL fallback. Run `npx playwright test --workers=1` for the full workspace suite.

## Publish the storefront

The dedicated Vercel project `puzzle-stool` serves [stool.jlast.io](https://stool.jlast.io/). Build from the verified commit and upload only the static shop directory. The repository root has a separate Vercel configuration for the 3D Prints workspace and Convex.

```sh
node scripts/build-puzzle-stool-site.mjs
vercel deploy dist/stool --scope jlasters-projects --project puzzle-stool --prod --meta "sourceCommit=$(git rev-parse HEAD)"
```

Verify the public homepage against `dist/stool/index.html`, then check the 3D viewer, shared design links and kit sheet without signing in.
