import { useEffect, useState } from "react";
import { type ThemeMode, clamp } from "../appTypes";

export const SIDEBAR_WIDTH_KEY = "3d-prints:sidebar-width";

export const SIDEBAR_MIN_WIDTH = 320;

export const SIDEBAR_MAX_WIDTH = 620;

export const SIDEBAR_DEFAULT_WIDTH = 390;

export const INSPECTOR_COLLAPSED_WIDTH = 52;

export const LIBRARY_SIDEBAR_WIDTH_KEY = "3d-prints:library-sidebar-width";

export const THEME_STORAGE_KEY = "3d-prints:theme";

export const LIBRARY_SIDEBAR_MIN_WIDTH = 280;

export const LIBRARY_SIDEBAR_MAX_WIDTH = 460;

export const LIBRARY_SIDEBAR_DEFAULT_WIDTH = 304;

export const LIBRARY_SIDEBAR_COLLAPSED_WIDTH = 52;

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === "light" || value === "dark";
}

export function getInitialTheme(): ThemeMode {
  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (isThemeMode(storedTheme)) {
    return storedTheme;
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(
    () => window.matchMedia?.(query).matches ?? false,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(query);
    const updateMatches = () => setMatches(mediaQuery.matches);
    updateMatches();
    mediaQuery.addEventListener("change", updateMatches);
    return () => mediaQuery.removeEventListener("change", updateMatches);
  }, [query]);

  return matches;
}

export function getStoredSidebarWidth() {
  const storedWidth = Number(window.localStorage.getItem(SIDEBAR_WIDTH_KEY));
  if (!Number.isFinite(storedWidth)) {
    return SIDEBAR_DEFAULT_WIDTH;
  }
  return clamp(storedWidth, SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH);
}

export function getStoredLibrarySidebarWidth() {
  const storedValue = window.localStorage.getItem(LIBRARY_SIDEBAR_WIDTH_KEY);
  if (storedValue === null || storedValue.trim() === "") {
    return LIBRARY_SIDEBAR_DEFAULT_WIDTH;
  }
  const storedWidth = Number(storedValue);
  if (!Number.isFinite(storedWidth)) {
    return LIBRARY_SIDEBAR_DEFAULT_WIDTH;
  }
  return clamp(
    storedWidth,
    LIBRARY_SIDEBAR_MIN_WIDTH,
    LIBRARY_SIDEBAR_MAX_WIDTH,
  );
}
