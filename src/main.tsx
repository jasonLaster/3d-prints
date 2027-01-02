import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { useCatalog } from "./library/catalog";
import { LibraryPage } from "./library/LibraryPage";
import { ModelPage } from "./library/ModelPage";
import { useRoute } from "./library/route";
import { LoadingShell } from "./workspace/LoadingShell";
import { useTheme } from "./workspace/preferences";
import "@fontsource-variable/inter";
import "./styles.css";

// The editor brings Three.js and every model's code, so browsing waits for none of it.
const App = lazy(() => import("./App"));
const ConnectedApp = lazy(() => import("./ConnectedApp"));

const convexUrl = import.meta.env.VITE_CONVEX_URL;
const convexEnabled =
  Boolean(convexUrl) && import.meta.env.VITE_DISABLE_CONVEX !== "true";

function Root() {
  const { route, visit } = useRoute();
  const { setThemeChoice, theme, themeChoice } = useTheme();
  const { catalog, error } = useCatalog();
  const [query, setQuery] = React.useState("");

  if (route.page === "editor") {
    const Editor = convexEnabled ? ConnectedApp : App;
    return (
      <Suspense fallback={<LoadingShell message="Loading model library" />}>
        <Editor key={visit} onThemeChoice={setThemeChoice} theme={theme} themeChoice={themeChoice} />
      </Suspense>
    );
  }
  if (!catalog) return <LoadingShell message={error || "Loading model library"} />;
  const shared = {
    convexEnabled,
    models: catalog.models,
    onQueryChange: setQuery,
    onThemeChoice: setThemeChoice,
    query,
    themeChoice,
  };
  return route.page === "model" ? (
    <ModelPage {...shared} id={route.id} theme={theme} />
  ) : (
    <LibraryPage {...shared} />
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {convexEnabled && convexUrl ? (
      <ConvexProvider client={new ConvexReactClient(convexUrl)}>
        <Root />
      </ConvexProvider>
    ) : (
      <Root />
    )}
  </React.StrictMode>,
);
