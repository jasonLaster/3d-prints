import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ThemeChoice } from "../appTypes";
import { type CatalogEntry, formatCount, groupByPurpose, searchModels } from "./catalog";
import { libraryHref, linkTo, modelHref } from "./route";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

/**
 * The contents of the left sidebar on every page: search, all models by
 * purpose, saved versions and the theme. Pages supply the frame around it.
 */
export function ModelIndex({
  activeId,
  intro,
  models,
  onOpenModel,
  onQueryChange,
  onThemeChoice,
  panels,
  query,
  savedVersions,
  shown = true,
  themeChoice,
}: {
  activeId?: string;
  intro?: ReactNode;
  models: CatalogEntry[];
  /** Opens a model in place, in the editor. Elsewhere names link to model pages. */
  onOpenModel?: (id: string) => void;
  onQueryChange: (query: string) => void;
  onThemeChoice: (choice: ThemeChoice) => void;
  /** Tools of the open model, above the index. */
  panels?: ReactNode;
  query: string;
  savedVersions: ReactNode;
  /** False while the frame around the index is closed. */
  shown?: boolean;
  themeChoice: ThemeChoice;
}) {
  const search = useRef<HTMLInputElement | null>(null);
  const nav = useRef<HTMLElement | null>(null);
  const found = useMemo(() => searchModels(models, query), [models, query]);
  const groups = useMemo(() => groupByPurpose(found), [found]);

  // Before the first paint, so that a quick key press is not lost.
  useLayoutEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (target.closest?.("input, textarea, select, [contenteditable]")) return;
      event.preventDefault();
      search.current?.focus();
    };
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  // Bring the open model into view, without moving the page around the sidebar.
  useEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>("[aria-current]");
    const sidebar = nav.current?.closest("aside");
    if (!current || !sidebar) return;
    const item = current.getBoundingClientRect();
    const frame = sidebar.getBoundingClientRect();
    if (item.top < frame.top || item.bottom > Math.min(frame.bottom, window.innerHeight)) {
      sidebar.scrollTop += item.top - frame.top - frame.height / 2;
    }
  }, [activeId, shown]);

  return (
    <>
      <div className="index-search">
        <input
          aria-label="Search models"
          autoComplete="off"
          onChange={(event) => onQueryChange(event.currentTarget.value)}
          placeholder="Search models..."
          ref={search}
          type="search"
          value={query}
        />
        <span aria-hidden="true">{found.length}</span>
      </div>
      {intro}
      {panels}
      <nav aria-label="Models by purpose" className="index-nav" ref={nav}>
        {groups.map((group) => (
          <div key={group.key}>
            <a className="index-group-head" {...linkTo(libraryHref(group.key))}>
              <span>{group.name}</span>
              <span className="index-count">{formatCount(group.models.length)}</span>
            </a>
            <ul className="index-list">
              {group.models.map(({ id, name }) => {
                const current = id === activeId ? ("page" as const) : undefined;
                return (
                  <li key={id}>
                    {onOpenModel ? (
                      <button
                        aria-current={current}
                        aria-label={`Open ${name}`}
                        className="index-link"
                        onClick={() => onOpenModel(id)}
                        type="button"
                      >
                        <span>{name}</span>
                      </button>
                    ) : (
                      <a aria-current={current} className="index-link" {...linkTo(modelHref(id))}>
                        <span>{name}</span>
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {groups.length === 0 ? <p className="index-empty">No models match that search.</p> : null}
      </nav>
      <div className="index-foot">
        <section aria-label="Saved versions">
          <h2 className="index-foot-heading">Saved versions</h2>
          {savedVersions}
        </section>
        <div>
          <h2 className="index-foot-heading" id="index-theme">Theme</h2>
          <div aria-labelledby="index-theme" className="theme-list" role="radiogroup">
            {THEMES.map(({ value, label }) => (
              <label className="theme-row" key={value}>
                <input
                  checked={themeChoice === value}
                  name="theme"
                  onChange={() => onThemeChoice(value)}
                  type="radio"
                />
                <span aria-hidden="true" className="theme-dot" />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
