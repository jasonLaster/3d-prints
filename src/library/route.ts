import { type MouseEvent, useEffect, useState } from "react";

/**
 * Three pages: the library at `/`, a model's page at `/m/<id>`, and the editor
 * at `/?model=<id>`. Editor links are permanent, so their form never changes.
 */
export type Route =
  | { page: "library" }
  | { page: "model"; id: string }
  | { page: "editor" };

export const libraryHref = (purpose?: string) => (purpose ? `/#${purpose}` : "/");
export const modelHref = (id: string) => `/m/${encodeURIComponent(id)}`;
export const editorHref = (id: string) => `/?model=${encodeURIComponent(id)}`;

function readRoute(): Route {
  const { pathname, search } = window.location;
  const model = pathname.match(/^\/m\/([^/]+)\/?$/);
  if (model) return { page: "model", id: decodeURIComponent(model[1]) };
  const query = new URLSearchParams(search);
  return query.get("model") || query.get("brochure") ? { page: "editor" } : { page: "library" };
}

const NAVIGATE = "3d-prints:navigate";

export function navigate(href: string, state: unknown = null) {
  window.history.pushState(state, "", href);
  window.dispatchEvent(new Event(NAVIGATE));
}

/** The current page. `visit` changes with every move, to remount the editor. */
export function useRoute() {
  const [current, setCurrent] = useState(() => ({ route: readRoute(), visit: 0 }));
  useEffect(() => {
    const update = () => setCurrent(({ visit }) => ({ route: readRoute(), visit: visit + 1 }));
    window.addEventListener("popstate", update);
    window.addEventListener(NAVIGATE, update);
    return () => {
      window.removeEventListener("popstate", update);
      window.removeEventListener(NAVIGATE, update);
    };
  }, []);
  return current;
}

/** Props for a real link that changes page without a reload. */
export function linkTo(href: string) {
  return {
    href,
    onClick: (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(href);
    },
  };
}
