import { type ReactNode, useEffect, useState } from "react";
import type { ThemeChoice } from "../appTypes";
import { SavedVersions } from "../workspace/SavedWork";
import type { CatalogEntry } from "./catalog";
import { ModelIndex } from "./ModelIndex";
import { libraryHref, linkTo, navigate } from "./route";
import "./library.css";

export type LibraryShellProps = {
  convexEnabled: boolean;
  models: CatalogEntry[];
  onQueryChange: (query: string) => void;
  onThemeChoice: (choice: ThemeChoice) => void;
  query: string;
  themeChoice: ThemeChoice;
};

/** Header, sidebar and main column of the library and the model pages. */
export function LibraryShell({
  activeId,
  children,
  convexEnabled,
  title,
  ...index
}: LibraryShellProps & { activeId?: string; children: ReactNode; title: string }) {
  const [browsing, setBrowsing] = useState(false);
  useEffect(() => {
    document.title = title;
    setBrowsing(false);
  }, [title]);
  return (
    <div className="library-page">
      <header className="site-header">
        <a {...linkTo(libraryHref())}>3D Prints</a>
        <a {...linkTo(libraryHref("saws"))}>Workshop</a>
        <a {...linkTo(libraryHref("home"))}>Home</a>
        <button
          aria-controls="library-sidebar"
          aria-expanded={browsing}
          className="site-browse"
          onClick={() => setBrowsing((open) => !open)}
          type="button"
        >
          {browsing ? "Close" : "Browse"}
        </button>
      </header>
      <div className="library-shell">
        <aside
          aria-label="Model navigation"
          className={`library-sidebar${browsing ? " is-open" : ""}`}
          id="library-sidebar"
        >
          <ModelIndex
            {...index}
            activeId={activeId}
            intro={
              <p className="index-intro">
                <strong>Parametric 3D-printable models.</strong> Mostly shop jigs for woodworking,
                some household items.
              </p>
            }
            savedVersions={
              <SavedVersions
                activeVersionId={null}
                convexEnabled={convexEnabled}
                limit={5}
                modelId={activeId}
                onOpenVersion={async (version) => {
                  // The link code knows every model, so it is not in this page's bundle.
                  const { writeParamsToUrl } = await import("../links");
                  const url = new URL("/", window.location.origin);
                  url.searchParams.set("model", version.modelKey);
                  url.searchParams.set("unit", version.unit);
                  writeParamsToUrl(url, version.modelKey, version.params, version.unit);
                  navigate(`${url.pathname}${url.search}`, {
                    version: { id: version._id, title: version.title },
                  });
                }}
              />
            }
          />
        </aside>
        <main className="library-main">{children}</main>
      </div>
    </div>
  );
}
