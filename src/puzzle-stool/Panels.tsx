import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Heart,
  Minus,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { WoodSample } from "./Designer";
import { Proof } from "./Proof";
import { Logo } from "./Identity";
import { savePicture } from "./share";
import {
  colors,
  contents,
  designQuery,
  finishes,
  formats,
  isNatural,
  money,
  price,
  priceLines,
  size,
  titleCase,
  woodIds,
  woods,
  type Design,
  type LineItem,
} from "./product";

export function Panel({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Close before React detaches the dialog so the browser restores keyboard focus.
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    ref.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <dialog
      className="panel"
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current && e.clientX < ref.current!.getBoundingClientRect().left) close();
      }}
    >
      <div className="panel-heading">
        <h2 ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <Logo />
        <button className="plain-icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <div className="panel-body">{children}</div>
    </dialog>
  );
}
export function WoodGuide() {
  return (
    <>
      <p>
        Choose the top, legs and wedges independently. Look for the narrow strip of wedge wood across the
        end of each leg.
      </p>
      <div className="samples">
        {woodIds.map((wood) => (
          <div key={wood}>
            <WoodSample wood={wood} />
            <div>
              <strong>{woods[wood].label}</strong>
              <p>{woods[wood].note}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="muted">
        The puzzle letters are cut from maple. A stain lets the grain show through. Paint covers it with
        a solid color.
      </p>
    </>
  );
}

export function ShareDesign({ design }: { design: Design }) {
  const field = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const local = location.protocol === "file:";
  const [picture, setPicture] = useState<"ready" | "saving" | "failed">("ready");
  const [state, setState] = useState<"ready" | "copied" | "select">("ready");
  const url = new URL(location.href);
  url.search = designQuery(design);
  url.hash = "";
  return (
    <div className="share">
      <div className="proof-box" ref={preview}>
        <Proof design={design} />
      </div>
      <p>
        {local
          ? "Save a picture of your design to send to someone. It includes the size, wood, and finish, with the price left off."
          : "This link includes the name and all of your design choices. Anyone with the link and access to this shop can open a copy."}
      </p>
      {!local && (
        <>
          <input
            ref={field}
            type="text"
            aria-label="Design link"
            value={url.href}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url.href);
                setState("copied");
              } catch {
                field.current?.select();
                setState("select");
              }
            }}
          >
            {state === "copied" ? (
              <>
                <Check /> Link copied
              </>
            ) : (
              <>
                <Copy /> Copy design link
              </>
            )}
          </button>
          {state === "select" && (
            <p role="status">The link is selected. Use your device’s Copy command.</p>
          )}
        </>
      )}
      <button
        className={local ? "primary" : "link picture"}
        disabled={picture === "saving"}
        onClick={async () => {
          setPicture("saving");
          try {
            await savePicture(design, preview.current!.querySelector("svg")!);
            setPicture("ready");
          } catch {
            setPicture("failed");
          }
        }}
      >
        <Download />
        {picture === "saving" ? "Preparing image…" : "Download design image"}
      </button>
      {picture === "failed" && (
        <p role="alert">The image couldn’t be saved. You can still print a summary from the bag.</p>
      )}
    </div>
  );
}

function Summary({ d }: { d: Design }) {
  return (
    <>
      <strong>{titleCase(d.name)}’s Puzzle Stool</strong>
      <p>
        {formats[d.format]} · {size(d)}
      </p>
      <p>
        {woods[d.top].label} top · {woods[d.legs].label} legs · {woods[d.wedge].label} wedges
      </p>
      <p>
        {finishes[d.finish].label} ·{" "}
        {isNatural(d) ? "Natural letters" : d.medium === "paint" ? "Painted letters" : "Stained letters"}
      </p>
      <p className="color-summary">
        {d.letters.map((c, i) => (
          <span key={i} title={colors[c].label} style={{ backgroundColor: colors[c].hex }} />
        ))}
        {d.letters.every((c) => c === d.letters[0]) ? colors[d.letters[0]].label : "Mixed colors"}
      </p>
    </>
  );
}

export function SavedPanel({
  saved,
  load,
  remove,
  close,
}: {
  saved: Design[];
  load: (d: Design) => void;
  remove: (d: Design) => void;
  close: () => void;
}) {
  if (!saved.length)
    return (
      <div className="empty">
        <Heart />
        <h3>No saved designs yet</h3>
        <p>Use the heart next to Add to bag to keep a design on this device.</p>
        <button className="primary" onClick={close}>
          Design a stool
        </button>
      </div>
    );
  return (
    <>
      {saved.map((d) => (
        <div className="line" key={designQuery(d)}>
          <button className="proof-box" aria-label={"Open " + d.name} onClick={() => load(d)}>
            <Proof design={d} />
          </button>
          <div>
            <Summary d={d} />
            <div className="line-actions">
              <button className="link" onClick={() => load(d)}>
                Open design
              </button>
              <button className="link" onClick={() => remove(d)}>
                Remove
              </button>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

type BagProps = {
  bag: LineItem[];
  hasPremade: boolean;
  change: (index: number, count: number) => void;
  edit: (i: number) => void;
  review: boolean;
  switchView: () => void;
  close: () => void;
};

export function Bag({ bag, hasPremade, change, edit, review, switchView, close }: BagProps) {
  if (!bag.length)
    return (
      <div className="empty">
        <ShoppingBag />
        <h3>Your bag is empty</h3>
        <p>Start with Lee’s stool and make it your own.</p>
        <button className="primary" onClick={close}>
          Design a stool
        </button>
      </div>
    );
  const total = bag.reduce((sum, item) => sum + item.count * price(item.design), 0);
  return (
    <>
      {review && (
        <div className="preview-note">
          <strong>{hasPremade ? "Design preview" : "Kit preview"}</strong>
          <p>
            Check the spelling and your selections before saving. Prices are estimates. This preview
            doesn’t place an order.
          </p>
        </div>
      )}
      {bag.map(({ design: d, count }, i) => (
        <article className="bag-item" key={designQuery(d)}>
          <div className="line">
            <div className="proof-box">
              <Proof design={d} />
            </div>
            <div>
              <Summary d={d} />
              {review ? (
                <p>Quantity {count}</p>
              ) : (
                <div className="line-actions">
                  <div className="stepper">
                    <button
                      aria-label="Decrease quantity"
                      onClick={() => change(i, count - 1)}
                      disabled={count === 1}
                    >
                      <Minus />
                    </button>
                    <span>{count}</span>
                    <button
                      aria-label="Increase quantity"
                      onClick={() => change(i, count + 1)}
                      disabled={count >= 99}
                    >
                      <Plus />
                    </button>
                  </div>
                  <button className="link" onClick={() => edit(i)}>
                    Edit
                  </button>
                  <button
                    className="plain-icon"
                    aria-label={"Remove " + d.name + " from bag"}
                    onClick={() => change(i, 0)}
                  >
                    <Trash2 />
                  </button>
                </div>
              )}
            </div>
            <strong>{money(price(d) * count)}</strong>
          </div>
          {review && (
            <div className="kit-sheet">
              <div className="kit-contents">
                <strong>{d.format === "premade" ? "Ready to use" : "In each kit"}</strong>
                <ul className="packing">
                  {contents(d).map((item) => (
                    <li key={item}>
                      <Check />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="letter-key">
                <strong>Letter colors</strong>
                <ol>
                  {Array.from(d.name).map((letter, i) => {
                    const { label, hex } = colors[d.letters[i]];
                    return (
                      <li key={i}>
                        <span style={{ backgroundColor: hex }} />
                        {letter} · {label}
                      </li>
                    );
                  })}
                </ol>
              </div>
              <div className="breakdown">
                <strong>{d.format === "premade" ? "Price per stool" : "Price per kit"}</strong>
                {priceLines(d).map(([name, cost]) => (
                  <p key={name}>
                    {name}
                    <span>{money(cost)}</span>
                  </p>
                ))}
              </div>
            </div>
          )}
        </article>
      ))}
      <div className="panel-total">
        <span>Subtotal</span>
        <strong>{money(total)}</strong>
      </div>
      <div className="panel-footer">
        {review ? (
          <>
            <button className="primary" onClick={() => window.print()}>
              <Printer /> {hasPremade ? "Print or save summary" : "Print or save kit sheet"}
            </button>
            <button className="link" onClick={switchView}>
              <ArrowLeft /> Back to bag
            </button>
          </>
        ) : (
          <>
            <button className="primary" onClick={switchView}>
              {hasPremade ? "Review designs" : "Review your kit"} <ArrowRight />
            </button>
            <button className="link" onClick={close}>
              Continue designing
            </button>
          </>
        )}
      </div>
    </>
  );
}
