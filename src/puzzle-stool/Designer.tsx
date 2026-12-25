import { useId, useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { ArrowRight, Check, Heart, Minus, Plus, RotateCcw, Share, ChevronDown } from "lucide-react";
import {
  colors,
  colorIds,
  dimIds,
  dims,
  finishes,
  formats,
  inches,
  isNatural,
  maxLetters,
  minimumWidth,
  money,
  original,
  parts,
  price,
  priceLines,
  rename,
  size,
  supplies,
  toolIds,
  validName,
  woods,
  woodIds,
  type Design,
  type Color,
  type Wood,
} from "./product";
import { Spark } from "./Identity";

export const tabs = ["Personalize", "Kit options"] as const;
export type Tab = (typeof tabs)[number];

export function WoodSample({ wood }: { wood: Wood }) {
  return <span aria-hidden="true" className={"grain " + wood} />;
}

function JointSample({ legs, wedge }: Pick<Design, "legs" | "wedge">) {
  return (
    <span className={"grain joint " + legs} aria-hidden="true">
      <span
        className={"grain " + wedge}
        style={{ width: (100 * parts.wedgeWidth) / (2 * parts.legRadius) + "%" }}
      />
    </span>
  );
}

type SectionName = "Seat wood" | "Legs & wedges" | "Size" | "Finish";

function DesignSection({
  label,
  summary,
  children,
  current,
  toggle,
}: {
  label: SectionName;
  summary: ReactNode;
  children: ReactNode;
  current: SectionName | null;
  toggle: (section: SectionName | null) => void;
}) {
  const id = useId();
  const section = useRef<HTMLDivElement>(null);
  const open = current === label;
  return (
    <div ref={section} className="design-section">
      <button
        type="button"
        className="section-toggle"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        aria-describedby={id + "-selection"}
        onClick={() => {
          toggle(open ? null : label);
          // Keep the new controls in reach when a taller section above closes.
          if (!open) requestAnimationFrame(() => section.current?.scrollIntoView({ block: "nearest" }));
        }}
      >
        {label}
        <span className="selection" id={id + "-selection"}>
          {summary}
        </span>
        {open ? <Minus aria-hidden="true" /> : <Plus aria-hidden="true" />}
      </button>
      <div id={id} className="section-body" hidden={!open}>
        {children}
      </div>
    </div>
  );
}

function WoodChoices({
  value,
  label,
  choose,
  guide,
}: {
  value: Wood;
  label?: string;
  choose: (wood: Wood) => void;
  guide: () => void;
}) {
  return (
    <fieldset className="woods" aria-label={label ? undefined : "Seat wood"}>
      {label && <legend>{label}</legend>}
      {label && (
        <button type="button" className="link aside" onClick={guide}>
          Wood guide
        </button>
      )}
      <div className="wood-grid">
        {woodIds.map((wood) => (
          <button key={wood} aria-pressed={value === wood} type="button" onClick={() => choose(wood)}>
            <WoodSample wood={wood} />
            {woods[wood].label}
          </button>
        ))}
      </div>
      {!label && (
        <button type="button" className="link" onClick={guide}>
          Wood guide
        </button>
      )}
    </fieldset>
  );
}

type Props = {
  design: Design;
  tab: Tab;
  setTab: (tab: Tab) => void;
  update: (d: Design, show?: boolean) => void;
  guide: () => void;
  save: () => void;
  saved: boolean;
  share: () => void;
  reset: () => void;
  editing: boolean;
  cancelEdit: () => void;
  submit: () => void;
};

export function Designer({
  design: d,
  tab,
  setTab,
  update,
  guide,
  saved,
  save,
  share,
  reset,
  editing,
  cancelEdit,
  submit,
}: Props) {
  const [section, setSection] = useState<SectionName | null>(null);
  const sections = { current: section, toggle: setSection };
  const [mix, setMix] = useState(false);
  const [index, setIndex] = useState(0);
  const [widened, setWidened] = useState(false);
  const nameId = useId();
  const premade = d.format === "premade";
  const replaceExample = useRef(!editing && d.name === original.name);
  const hasColorMix = d.letters.some((c) => c !== d.letters[0]);
  const active = Math.min(index, d.letters.length - 1);
  const chosen = mix ? d.letters[active] : d.letters[0];
  const valid = validName(d.name);
  const minimum = minimumWidth(valid ? d.name.length : 0);
  const changeColor = (color: Color) => {
    update({ ...d, letters: d.letters.map((c, i) => (!mix || i === active ? color : c)) });
  };
  const tabKeys = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? tabs.length - 1
          : (tabs.indexOf(tab) + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    setTab(tabs[next]);
    document.getElementById("tab-" + next)?.focus();
  };
  const startOver = () => {
    replaceExample.current = true;
    setMix(false);
    setIndex(0);
    setWidened(false);
    setSection(null);
    reset();
  };
  return (
    <div className="designer">
      <div className="product-heading">
        <div className="eyebrow">
          <Spark /> Personalized hardwood
        </div>
        <h1 className="title-row">The Puzzle Stool</h1>
        <fieldset className="formats" aria-label="How would you like your stool?">
          {(["kit", "premade"] as const).map((format) => {
            const selected = d.format === format;
            const option = { ...d, format };
            return (
              <label key={format}>
                <input
                  type="radio"
                  name="format"
                  checked={selected}
                  value={format}
                  onChange={() => update(option, tab !== "Personalize")}
                />
                <span>{formats[format]}</span>
                <span
                  className={selected ? "price" : undefined}
                  aria-live={selected ? "polite" : undefined}
                >
                  {money(price(option))}
                </span>
                <small>{format === "kit" ? "You finish and assemble" : "Arrives ready to use"}</small>
              </label>
            );
          })}
        </fieldset>
      </div>
      <div className="tabs" role="tablist" aria-label="Customize your stool">
        {tabs.map((name, i) => (
          <button
            role="tab"
            type="button"
            key={name}
            id={"tab-" + i}
            aria-controls="options"
            aria-selected={name === tab}
            onKeyDown={tabKeys}
            tabIndex={name === tab ? 0 : -1}
            onClick={() => setTab(name)}
          >
            {premade && name === "Kit options" ? "Stool details" : name}
          </button>
        ))}
      </div>
      <div className="options" id="options" role="tabpanel" aria-labelledby={"tab-" + tabs.indexOf(tab)}>
        {tab === "Personalize" && (
          <>
            <div className="name-field">
              <label htmlFor={nameId}>Name on stool</label>
              <div className="text-input">
                <input
                  id={nameId}
                  value={d.name}
                  type="text"
                  placeholder="Enter a name"
                  maxLength={30}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="characters"
                  aria-invalid={!valid}
                  aria-describedby={nameId + "-note"}
                  onFocus={(e) => {
                    if (replaceExample.current) e.currentTarget.select();
                    replaceExample.current = false;
                  }}
                  onChange={(e) => {
                    const field = e.currentTarget;
                    const name = field.value.replace(/[a-z]/g, (c) => c.toUpperCase());
                    // Preserve the caret when changing a letter in the middle of a name.
                    if (name !== field.value) {
                      const { selectionStart, selectionEnd } = field;
                      field.value = name;
                      field.setSelectionRange(selectionStart, selectionEnd);
                    }
                    const next = rename(d, name);
                    setWidened(next.length > d.length);
                    setIndex(Math.min(active, next.letters.length - 1));
                    if (name.length < 2 || !validName(name)) setMix(false);
                    update(next);
                  }}
                />
                <span>
                  {d.name.length} / {maxLetters}
                </span>
              </div>
              <div id={nameId + "-note"} aria-live="polite">
                {!valid ? (
                  <small className="warning">Enter 1–9 letters, A–Z only, without spaces.</small>
                ) : (
                  widened &&
                  d.length === minimum && (
                    <small>We widened the top to {inches(d.length)} to fit the name.</small>
                  )
                )}
              </div>
            </div>
            <fieldset className="letters">
              <legend>
                Letter color <span>{!mix && hasColorMix ? "Mixed" : colors[chosen].label}</span>
              </legend>
              {valid && d.name.length > 1 && (
                <button
                  type="button"
                  className="link aside"
                  aria-expanded={mix}
                  onClick={() => {
                    if (!mix) {
                      setIndex(0);
                      setMix(true);
                    } else setMix(false);
                  }}
                >
                  {mix ? "Done" : hasColorMix ? "Edit colors" : "Mix colors"}
                </button>
              )}
              {mix && (
                <div className="letter-list">
                  {Array.from(d.name, (char, i) => (
                    <button
                      type="button"
                      key={i}
                      aria-pressed={active === i}
                      aria-label={"Letter " + (i + 1) + ", " + char}
                      onClick={() => setIndex(i)}
                      style={{ borderBottomColor: colors[d.letters[i]].hex }}
                    >
                      {char}
                    </button>
                  ))}
                </div>
              )}
              <div className="swatches">
                {colorIds.map((id) => (
                  <button
                    type="button"
                    key={id}
                    aria-label={colors[id].label}
                    title={colors[id].label}
                    aria-pressed={chosen === id && (mix || !hasColorMix)}
                    onClick={() => changeColor(id)}
                  >
                    <span
                      className={id === "wood" ? "grain maple" : undefined}
                      style={{ backgroundColor: colors[id].hex }}
                    />
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="design-sections">
              <DesignSection
                {...sections}
                label="Seat wood"
                summary={
                  <>
                    <WoodSample wood={d.top} />
                    {woods[d.top].label}
                  </>
                }
              >
                <WoodChoices value={d.top} choose={(top) => update({ ...d, top })} guide={guide} />
              </DesignSection>
              <DesignSection
                {...sections}
                label="Legs & wedges"
                summary={
                  <>
                    <JointSample legs={d.legs} wedge={d.wedge} />
                    {woods[d.legs].label} · {woods[d.wedge].label}
                  </>
                }
              >
                <WoodChoices
                  label="Leg wood"
                  value={d.legs}
                  choose={(legs) => update({ ...d, legs })}
                  guide={guide}
                />
                <div className="wedges" role="group" aria-label="Wedge wood">
                  <div>
                    Wedge wood<small>{woods[d.wedge].label}</small>
                  </div>
                  <div className="wedge-choices">
                    {woodIds.map((wood) => (
                      <button
                        key={wood}
                        type="button"
                        title={woods[wood].label + " wedges"}
                        aria-label={woods[wood].label + " wedges"}
                        aria-pressed={wood === d.wedge}
                        onClick={() => update({ ...d, wedge: wood })}
                      >
                        <JointSample legs={d.legs} wedge={wood} />
                        {woods[wood].label}
                      </button>
                    ))}
                  </div>
                </div>
              </DesignSection>
              <DesignSection {...sections} label="Size" summary={size(d)}>
                <fieldset className="sizing">
                  <legend>
                    Dimensions <span>inches</span>
                  </legend>
                  <div className="size-grid">
                    {dimIds.map((key) => {
                      const min = key === "length" ? minimum : dims[key].min;
                      const { label, max } = dims[key];
                      return (
                        <div key={key}>
                          <span>{label}</span>
                          <div className="stepper">
                            <button
                              type="button"
                              aria-label={"Decrease " + label.toLowerCase()}
                              disabled={d[key] <= min}
                              onClick={() => update({ ...d, [key]: d[key] - 0.25 })}
                            >
                              <Minus />
                            </button>
                            <label>
                              <span>{inches(d[key])}</span>
                              <select
                                aria-label={label}
                                value={d[key]}
                                onChange={(e) => update({ ...d, [key]: +e.target.value })}
                              >
                                {Array.from({ length: (max - min) * 4 + 1 }, (_, i) => (
                                  <option key={i} value={min + i * 0.25}>
                                    {inches(min + i * 0.25)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button
                              type="button"
                              aria-label={"Increase " + label.toLowerCase()}
                              disabled={d[key] >= max}
                              onClick={() => update({ ...d, [key]: d[key] + 0.25 })}
                            >
                              <Plus />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {minimum > dims.length.min && (
                    <small>
                      {d.name.length} letters need at least {inches(minimum)} of width.
                    </small>
                  )}
                </fieldset>
              </DesignSection>
              <DesignSection
                {...sections}
                label="Finish"
                summary={
                  finishes[d.finish].label +
                  " · " +
                  (isNatural(d) ? "Natural maple" : d.medium === "stain" ? "Stain" : "Paint")
                }
              >
                <div className="finish-row">
                  <label>
                    Wood finish
                    <span className="select-wrap">
                      <select
                        value={d.finish}
                        onChange={(e) => update({ ...d, finish: e.target.value as Design["finish"] })}
                      >
                        {Object.entries(finishes).map(([id, f]) => (
                          <option key={id} value={id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown />
                    </span>
                  </label>
                  <fieldset>
                    <legend>Letters</legend>
                    {isNatural(d) ? (
                      <span className="natural">Natural maple</span>
                    ) : (
                      <div className="segmented">
                        {(["stain", "paint"] as const).map((medium) => (
                          <button
                            type="button"
                            key={medium}
                            aria-pressed={d.medium === medium}
                            onClick={() => update({ ...d, medium })}
                          >
                            {medium === "stain" ? "Stain" : "Paint"}
                          </button>
                        ))}
                      </div>
                    )}
                  </fieldset>
                </div>
                <small className="finish-note">
                  {finishes[d.finish].note}{" "}
                  {!isNatural(d) &&
                    (d.medium === "stain"
                      ? "Stain lets the letter grain show."
                      : "Paint gives the letters solid color.")}
                </small>
              </DesignSection>
            </div>
          </>
        )}
        {tab === "Kit options" && (
          <>
            {premade ? (
              <div className="tools">
                <strong>Finished in our workshop</strong>
                <p>
                  We sand and assemble the stool, apply your finish and fit the felt pads. The puzzle
                  letters lift out individually.
                </p>
                <p>Pre-made costs 25% more than the complete DIY kit in the same design.</p>
              </div>
            ) : (
              <div className="tools">
                <strong>Tools for your workbench</strong>
                <p>Already have these? Leave them out of your kit.</p>
                {toolIds.map((id) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      checked={d[id]}
                      onChange={() => update({ ...d, [id]: !d[id] }, false)}
                    />
                    <span className="checkbox">{d[id] && <Check />}</span>
                    {supplies[id].label}
                    <span>{money(supplies[id].cost)}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="breakdown">
              {priceLines(d).map(([line, cost]) => (
                <p key={line}>
                  {line}
                  <span>{money(cost)}</span>
                </p>
              ))}
              <a className="link" href="#kit">
                See everything included <ArrowRight />
              </a>
            </div>
          </>
        )}
      </div>
      {!valid && tab !== "Personalize" && (
        <button className="link invalid-name" onClick={() => setTab("Personalize")}>
          Enter a name to finish your design
        </button>
      )}
      <div className="order-actions">
        <button className="primary" type="button" disabled={!valid} onClick={submit}>
          {editing ? "Update bag" : "Add to bag"}
          <span className="price-dash">—</span>
          {money(price(d))}
        </button>
        <button
          type="button"
          className="save"
          aria-label={saved ? "Remove saved design" : "Save design"}
          title={saved ? "Remove saved design" : "Save design"}
          aria-pressed={saved}
          disabled={!valid}
          onClick={save}
        >
          <Heart fill={saved ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="secondary-actions">
        <button type="button" onClick={editing ? cancelEdit : startOver}>
          <RotateCcw />
          {editing ? "Cancel edit" : "Reset design"}
        </button>
        <button type="button" disabled={!valid} onClick={share}>
          <Share />
          Share design
        </button>
      </div>
    </div>
  );
}
