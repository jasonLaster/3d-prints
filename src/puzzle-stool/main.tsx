import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Check } from "lucide-react";
import { Header } from "./Identity";
import { Designer, type Tab } from "./Designer";
import { Gallery, type View } from "./Gallery";
import { Bag, Panel, SavedPanel, ShareDesign, WoodGuide } from "./Panels";
import { Story } from "./Story";
import {
  type Design,
  type LineItem,
  designQuery,
  fromQuery,
  nora,
  original,
  readBag,
  readDesign,
  sameDesign,
  validName,
} from "./product";
import "./shop.css";

const pages = {
  bag: "Your bag",
  saved: "Saved designs",
  wood: "Wood guide",
  share: "Share your design",
  review: "Your kit sheet",
};
type Page = keyof typeof pages;

function useLocal<T>(key: string, read: (input: unknown) => T) {
  const [items, setItems] = useState<T>(() => {
    try {
      return read(JSON.parse(localStorage.getItem(key) ?? "null"));
    } catch {
      return read(null);
    }
  });
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(items));
    } catch {
      setTemporary(true);
    }
  }, [items, key]);
  return [items, setItems, temporary] as const;
}

const shared = fromQuery(location.search);
function Shop() {
  const [design, setDesign] = useState<Design>(shared ?? original);
  const [view, setView] = useState<View>(shared ? "model" : 0);
  const [tab, selectTab] = useState<Tab>("Personalize");
  const [panel, setPanel] = useState<Page | null>(null);
  const [saved, setSaved, localSaved] = useLocal<Design[]>("little-joinery:saved", (input) =>
    Array.isArray(input) ? input.map(readDesign).filter((d) => d !== null) : [],
  );
  const [bag, setBag, localBag] = useLocal("little-joinery:bag", readBag);
  const [editing, setEditing] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const timeout = useRef<number>();
  const hasPremade = bag.some(({ design }) => design.format === "premade");
  const selected = saved.some((d) => sameDesign(d, design));
  const count = bag.reduce((sum, l) => sum + l.count, 0);
  const [version, setVersion] = useState(0);
  const announce = (s: string) => {
    clearTimeout(timeout.current);
    setNote(s);
    timeout.current = window.setTimeout(() => setNote(""), 2600);
  };
  useEffect(() => {
    if (!validName(design.name)) return;
    const url = new URL(location.href);
    url.search = sameDesign(design, original) ? "" : designQuery(design);
    try {
      history.replaceState(null, "", url);
    } catch {
      /* A local file can still use the share panel. */
    }
  }, [design]);

  const update = (d: Design, show = true) => {
    setDesign(d);
    if (show) setView("model");
  };
  const setTab = (t: Tab) => {
    selectTab(t);
    if (t !== "Personalize") setView("model");
  };
  const goTop = () => document.getElementById("design")?.scrollIntoView({ block: "start" });
  function load(d: Design, editIndex: number | null = null) {
    setPanel(null);
    setEditing(editIndex);
    setVersion((n) => n + 1);
    update(d);
    selectTab("Personalize");
    goTop();
  }
  const reset = () => {
    setDesign(original);
    selectTab("Personalize");
    setView(0);
  };
  function toggleSave(d: Design) {
    const present = saved.some((item) => sameDesign(item, d));
    setSaved(present ? saved.filter((item) => !sameDesign(item, d)) : [d, ...saved]);
    if (!panel)
      announce(
        present
          ? "Removed from saved designs"
          : localSaved
            ? "Saved for this visit"
            : "Design saved on this device",
      );
  }

  function order() {
    if (!validName(design.name)) return;
    const qty = editing === null ? 1 : bag[editing].count;
    const items: LineItem[] = bag.filter((_, i) => i !== editing);
    const match = items.find((item) => sameDesign(item.design, design));
    if (match) {
      if (match.count + qty > 99) return announce("A bag can hold 99 of each design.");
      setBag(items.map((item) => (item === match ? { ...item, count: item.count + qty } : item)));
    } else {
      items.splice(editing ?? items.length, 0, { design, count: qty });
      setBag(items);
    }
    setEditing(null);
    setPanel("bag");
  }
  function setCount(index: number, qty: number) {
    const items = [...bag];
    if (qty === 0) {
      items.splice(index, 1);
      if (editing === index) setEditing(null);
      else if (editing !== null && index < editing) setEditing(editing - 1);
    } else items[index] = { ...items[index], count: qty };
    setBag(items);
  }
  const close = () => setPanel(null);
  return (
    <>
      <Header
        count={count}
        hasSaved={!!saved.length}
        openSaved={() => setPanel("saved")}
        openBag={() => setPanel("bag")}
      />
      <main>
        <section
          id="design"
          className={"product wrap" + (view === "model" ? " modeling" : "")}
          aria-label="Design your puzzle stool"
        >
          <Gallery
            kitView={tab === "Kit options" && design.format === "kit"}
            view={view}
            setView={setView}
            design={design}
            applyPalette={() => {
              update({
                ...design,
                medium: "paint",
                letters: design.letters.map((_, i) => nora.letters[i % nora.letters.length]),
              });
              selectTab("Personalize");
            }}
          />
          <Designer
            key={version}
            design={design}
            tab={tab}
            setTab={setTab}
            update={update}
            guide={() => setPanel("wood")}
            saved={selected}
            save={() => toggleSave(design)}
            share={() => setPanel("share")}
            reset={reset}
            editing={editing !== null}
            cancelEdit={() => {
              if (editing !== null) load(bag[editing].design);
              setPanel("bag");
            }}
            submit={order}
          />
        </section>
        <Story
          design={design}
          kitOptions={() => {
            goTop();
            setTab("Kit options");
          }}
          restore={() => {
            load(original);
            reset();
          }}
        />
      </main>
      {panel && (
        <Panel
          title={panel === "review" && hasPremade ? "Your design summary" : pages[panel]}
          close={close}
        >
          {((panel === "saved" && localSaved) || (panel === "bag" && localBag)) && (
            <p>Storage is unavailable. Changes last for this visit only.</p>
          )}
          {panel === "wood" && <WoodGuide />}
          {panel === "share" && <ShareDesign design={design} />}
          {panel === "saved" && (
            <SavedPanel
              saved={saved}
              load={load}
              remove={toggleSave}
              close={() => {
                close();
                goTop();
              }}
            />
          )}
          {(panel === "bag" || panel === "review") && (
            <Bag
              bag={bag}
              hasPremade={hasPremade}
              change={setCount}
              edit={(i) => load(bag[i].design, i)}
              review={panel === "review"}
              switchView={() => setPanel(panel === "bag" ? "review" : "bag")}
              close={() => {
                close();
                goTop();
              }}
            />
          )}
        </Panel>
      )}
      <div role="status" className={"toast" + (note ? " visible" : "")}>
        {note && (
          <>
            <Check />
            {note}
          </>
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Shop />);
