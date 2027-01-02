import { type ReactNode, useEffect, useState } from "react";
import type { ThemeChoice } from "../appTypes";
import { ThemeControl } from "../workspace/ThemeControl";
import type { CatalogEntry } from "./catalog";
import { ModelIndex } from "./ModelIndex";
import { libraryHref, linkTo } from "./route";
import "./library.css";

const REPOSITORY = "https://github.com/jasonLaster/3d-prints";

export type LibraryShellProps = {
  models: CatalogEntry[];
  onQueryChange: (query: string) => void;
  onThemeChoice: (choice: ThemeChoice) => void;
  query: string;
  themeChoice: ThemeChoice;
};

/** What this site is. In the header, or on a phone, where that is too narrow, on the library page. */
export function SiteAbout() {
  return (
    <p className="site-about">
      <span>
        Parametric 3D-printable models.
        <span className="site-about-more"> Mostly shop jigs for woodworking, some household items.</span>
      </span>{" "}
      <a href={`${REPOSITORY}#readme`}>README</a>
    </p>
  );
}

/** Header, sidebar and main column of the library and the model pages. */
export function LibraryShell({
  activeId,
  children,
  models,
  onQueryChange,
  onThemeChoice,
  query,
  themeChoice,
  title,
}: LibraryShellProps & { activeId?: string; children: ReactNode; title: string }) {
  const [browsing, setBrowsing] = useState(false);
  useEffect(() => {
    document.title = title;
  }, [title]);
  // On a phone the index covers the page, so following any of its links closes it.
  useEffect(() => {
    const close = () => setBrowsing(false);
    window.addEventListener("3d-prints:navigate", close);
    window.addEventListener("popstate", close);
    return () => {
      window.removeEventListener("3d-prints:navigate", close);
      window.removeEventListener("popstate", close);
    };
  }, []);
  return (
    <div className="library-page">
      <header className="site-header">
        <a className="site-name" {...linkTo(libraryHref())}>3D Prints</a>
        <SiteAbout />
        <nav aria-label="Sections" className="site-nav">
          <a {...linkTo(libraryHref("saws"))}>Workshop</a>
          <a {...linkTo(libraryHref("home"))}>Home</a>
        </nav>
        <div className="site-tools">
          <a className="site-github" href={REPOSITORY}>GitHub</a>
          <ThemeControl choice={themeChoice} onChange={onThemeChoice} />
          <button
            aria-controls="library-sidebar"
            aria-expanded={browsing}
            className="site-browse"
            onClick={() => setBrowsing((open) => !open)}
            type="button"
          >
            {browsing ? "Close" : "Browse"}
          </button>
        </div>
      </header>
      <div className="library-shell">
        <aside
          aria-label="Model navigation"
          className={`library-sidebar${browsing ? " is-open" : ""}`}
          id="library-sidebar"
        >
          <ModelIndex
            activeId={activeId}
            models={models}
            onQueryChange={onQueryChange}
            query={query}
            shown={browsing}
          />
        </aside>
        <main className="library-main">{children}</main>
      </div>
    </div>
  );
}
