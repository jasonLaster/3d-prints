import { useEffect, useRef, useState } from "react";
import { Heart, Menu, ShoppingBag, X } from "lucide-react";

export function Spark() {
  return (
    <svg
      className="spark"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3.4 3.4m7.2 7.2L19 19M5 19l3.4-3.4m7.2-7.2L19 5" />
    </svg>
  );
}

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <a className="logo" href="#design" onClick={onClick} aria-label="Little Joinery home">
      <svg
        aria-hidden="true"
        viewBox="0 0 52 50"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          d="M5 19.4 33.5 15q1.5-.2 2.8.3l10.3 4.4q1.3.55.45 1.1l-29.8 5.4q-.9.2-2.1-.3L4.6 20.7q-1.2-.8.4-1.3Z"
          fill="var(--paper)"
        />
        <path d="m4 20.1.4 6.2L15 31.5q1 .6 2.5.3l29.3-5.4.7-6M16 26l.45 5.7M7.8 28l-.6 10.8q.9 2 4.3 1.1l.7-9.7M20 32l.4 11.8q1.9 1.9 4.7-.2l-.5-13M39.5 28l.9 11q2.9 1.2 4.4-.7l-1-11.3" />
        <path d="m20.3 10.6-2.9-4.2m9 3.2.1-6.4m6.5 6L36 5" stroke="var(--accent)" strokeWidth="2.8" />
      </svg>
      Little Joinery
    </a>
  );
}

const links = [
  ["design", "Puzzle stool"],
  ["how", "How it works"],
  ["kit", "What’s included"],
  ["story", "Our story"],
];

export function Header({
  count,
  hasSaved,
  openSaved,
  openBag,
}: {
  count: number;
  hasSaved: boolean;
  openSaved: () => void;
  openBag: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    const closeOutside = (e: Event) => {
      if (!header.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [menu]);
  const [current, setCurrent] = useState("design");
  useEffect(() => {
    const observe = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setCurrent(entry.target.id);
      },
      { rootMargin: "0px 0px -50% 0px" },
    );
    links.forEach(([id]) => {
      const section = document.getElementById(id);
      if (section) observe.observe(section);
    });
    return () => observe.disconnect();
  }, []);
  return (
    <header
      ref={header}
      className="site-header"
      onKeyDown={(e) => {
        if (menu && e.key === "Escape") {
          setMenu(false);
          menuButton.current?.focus();
        }
      }}
    >
      <div className="wrap header-inner">
        <button
          ref={menuButton}
          className="menu-trigger plain-icon"
          aria-controls="main-menu"
          aria-expanded={menu}
          aria-label={menu ? "Close menu" : "Menu"}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
        <Logo onClick={() => setMenu(false)} />
        <nav id="main-menu" aria-label="Main" className={menu ? "open" : undefined}>
          {links.map(([id, text]) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={current === id ? "location" : undefined}
              onClick={() => setMenu(false)}
            >
              {text}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <button
            className={"plain-icon saved-trigger" + (hasSaved ? " dotted" : "")}
            aria-label="Saved designs"
            onClick={() => {
              setMenu(false);
              openSaved();
            }}
          >
            <Heart />
          </button>
          <button
            className="plain-icon bag-trigger"
            aria-label={"Shopping bag, " + count + " items"}
            onClick={() => {
              setMenu(false);
              openBag();
            }}
          >
            <ShoppingBag />
            <span>Bag ({count})</span>
            {count > 0 && <b>{count}</b>}
          </button>
        </div>
      </div>
    </header>
  );
}
