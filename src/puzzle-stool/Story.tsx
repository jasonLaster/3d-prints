import { useState } from "react";
import { ArrowUpRight, ArrowUp, Check, Plus } from "lucide-react";
import { Logo, Spark } from "./Identity";
import { contents, original, validName, type Design } from "./product";
import detail from "./images/detail.webp";
import kit from "./images/box.webp";
import paint from "./images/paint.webp";
import shop from "./images/woodshop.webp";

const stages = [
  {
    title: "Make it theirs",
    copy: "Spell out a name, mix hardwoods and pick a color for every letter. Turn the stool in 3D to see the details.",
    icon: (
      <>
        <path d="M8 19 45 11l20 10-38 10-19-9zM8 22v7l19 10 38-10v-8M27 31v8M13 32l-1 14 5 2 1-14m13 4v17l5-1V37m21-6 1 15 5-2-1-15" />
        <path className="ink" d="m23 19 6 4 4-1m1-5 6 4 4-1m-7-1 3-1m-6-1 4-1m2-10 1-4m6 6 4-4" />
      </>
    ),
  },
  {
    title: "We do the cutting",
    copy: "We CNC-cut the top and letters, drill the leg holes, fill any small cracks with epoxy and test the fit before packing.",
    icon: (
      <>
        <path d="m8 28 29 8 26-13-27-7zM8 28l3 20 26 9 23-13 3-21M37 36v21M8 28l-5-10 24-11 9 9m27 7 6-10-25-7-8 10M37 36l-7 10L3 38l5-10m29 8 9 8 21-12-4-9M12 26l24-10 23 6" />
        <path className="ink" d="m19 27 9-4 18 4m-16 3 5-2 4 1m-1-20 1-5M17 11l-4-5" />
      </>
    ),
  },
  {
    title: "You finish it",
    copy: "Give the wood a final sand, tap in the legs and wedges, then brush on your colors and finish. Press on the felt feet.",
    icon: (
      <>
        <path d="M16 32c4-7 4-12 4-15 1-6 7-12 11-9l14 9c4 3-1 10-6 11-7 2-10 5-12 11zM19 27l13 8M20 35C10 50 5 53 9 56s8-4 16-18M41 15 49 3c2-3 6-1 5 3l-9 13" />
        <path className="ink" d="M39 49c6-15 13-17 12-7s8-5 12-3-1 10 5 7M25 12l5 4m-7 3 6 4" />
      </>
    ),
  },
];
const questions = [
  [
    "What do I need at home?",
    "Pre-made stools arrive ready to use. For the DIY kit, you’ll need a flat work surface, a cover for your table and a place for the finish to dry. Choose the mallet and brushes in Kit options if you need them. The cutting, drilling and initial sanding are already done.",
  ],
  [
    "Can I mix wood species and colors?",
    "Yes. Under Personalize, open Seat wood or Legs & wedges to choose each hardwood separately. Each circle on the seat shows the end of a leg with a wedge across it. Use Mix colors to give each maple letter a different color or leave some natural.",
  ],
  [
    "How will the letters fit?",
    "Each letter sits in its own matching recess. The little scoop below the letter gives a finger room to lift it out. A repeated letter gets its own piece, just like the two E’s in Lee.",
  ],
  [
    "Will the wood look exactly like the preview?",
    "No two boards have the same grain. The images and 3D model are illustrations of the design. Color and figure vary with the board, the finish and your screen.",
  ],
];
export function Story({
  design,
  kitOptions,
  restore,
}: {
  design: Design;
  kitOptions: () => void;
  restore: () => void;
}) {
  const [open, setOpen] = useState(-1);
  const premade = design.format === "premade";
  const d = validName(design.name) ? design : { ...original, format: design.format };
  const steps = premade
    ? [
        stages[0],
        stages[1],
        {
          ...stages[2],
          title: "We finish it",
          copy: "We assemble the legs and wedges, finish the wood and letters to your design, and fit the felt pads. Just unpack and play.",
        },
      ]
    : stages;
  return (
    <>
      <section className="how" id="how" aria-labelledby="how-title">
        <div className="wrap">
          <div className="eyebrow">
            <Spark />
            How it works
          </div>
          <h2 id="how-title">From our shop to your hands.</h2>
          <div className="steps">
            {steps.map((stage) => (
              <article key={stage.title}>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 72 60"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {stage.icon}
                </svg>
                <h3>{stage.title}</h3>
                <p>{stage.copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section id="kit" className="wrap feature">
        {premade ? (
          <figure className="kit-example">
            <img loading="lazy" src={detail} alt="A blue maple E lifted out of Lee’s finished stool" />
            <figcaption>Lee’s stool with removable maple letters</figcaption>
          </figure>
        ) : (
          <figure className="kit-example">
            <img
              loading="lazy"
              src={kit}
              alt="Lee’s sample kit spread out on a table with both optional tools"
            />
            <figcaption>Lee’s kit with the optional mallet and brushes</figcaption>
          </figure>
        )}
        <div className="feature-copy">
          <div className="eyebrow">
            <Spark />
            What’s included
          </div>
          <h2>{premade ? "Ready to use" : "In your box"}</h2>
          <p>
            {validName(design.name) ? (
              <>Here’s what we’ll pack for {d.name}, based on your design.</>
            ) : (
              "Enter a name above to see what we’ll pack for you."
            )}
          </p>
          <ul className="packing">
            {contents(d).map((text) => (
              <li key={text}>
                <Check />
                {text}
              </li>
            ))}
          </ul>
          <button className="link with-icon" onClick={kitOptions}>
            {premade ? "Review stool details" : "Choose your tools"} <ArrowUpRight />
          </button>
        </div>
      </section>
      <section className="wrap feature reverse" id="story">
        <div className="feature-copy">
          <div className="eyebrow">
            <Spark />
            Our story
          </div>
          <h2>It started with Lee.</h2>
          <p>
            Look closely at the four little circles on Lee’s stool. Those are the ends of the cherry
            legs, set flush with the sycamore top.
          </p>
          <p>
            We made the first stool for Lee.{" "}
            {premade
              ? "We’ll give yours the same attention, from picking out the grain to fitting the last letter into place."
              : "With this kit, you get to watch the grain come alive under your brush and fit the last letter into place, even if your workshop is the kitchen table."}
          </p>
          <button className="link with-icon" onClick={restore}>
            Start with Lee’s design <ArrowUpRight />
          </button>
        </div>
        <figure className="story-images">
          <img
            loading="lazy"
            src={shop}
            alt="A woodworker inspecting the carved sycamore top in the shop"
          />
          <img loading="lazy" src={paint} alt="A brush applying blue stain to a maple letter" />
        </figure>
      </section>
      <section className="wrap questions" id="questions">
        <h2>Good to know</h2>
        <div>
          {questions.map(([q, a], i) => (
            <div key={q}>
              <button
                type="button"
                aria-expanded={open === i}
                aria-controls={"answer-" + i}
                onClick={() => setOpen(open === i ? -1 : i)}
              >
                {q}
                <Plus />
              </button>
              <p id={"answer-" + i} hidden={open !== i}>
                {a}
              </p>
            </div>
          ))}
        </div>
      </section>
      <footer>
        <div className="wrap">
          <Logo />
          <span>Storefront preview · Illustrative pricing and imagery</span>
          <a href="#design">
            Back to design <ArrowUp />
          </a>
        </div>
      </footer>
    </>
  );
}
