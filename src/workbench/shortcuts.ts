/** Single-key shortcuts, and the list shown to the user. */
import { useLayoutEffect, useRef } from "react";

export type ShortcutAction =
  | "parts" | "measure" | "section" | "explode" | "handles" | "render"
  | "hide" | "isolate" | "showAll"
  | "front" | "right" | "top" | "bottom" | "iso"
  | "escape" | "help";

export const SHORTCUTS: Array<{
  title: string;
  items: Array<{ keys: string; label: string; action: ShortcutAction }>;
}> = [
  {
    title: "Tools",
    items: [
      { keys: "M", label: "Measure", action: "measure" },
      { keys: "X", label: "Cut plane", action: "section" },
      { keys: "P", label: "Parts list", action: "parts" },
      { keys: "E", label: "Explode or assemble", action: "explode" },
      { keys: "D", label: "Drag handles", action: "handles" },
      { keys: "R", label: "Photo render", action: "render" },
      { keys: "Esc", label: "Clear, then close the current tool", action: "escape" },
    ],
  },
  {
    title: "Selected part",
    items: [
      { keys: "H", label: "Hide", action: "hide" },
      { keys: "I", label: "Show only this part", action: "isolate" },
      { keys: "A", label: "Show all parts", action: "showAll" },
    ],
  },
  {
    title: "Views",
    items: [
      { keys: "0", label: "Center, three-quarter view", action: "iso" },
      { keys: "1", label: "Front", action: "front" },
      { keys: "2", label: "Right", action: "right" },
      { keys: "3", label: "Top", action: "top" },
      { keys: "4", label: "Bottom", action: "bottom" },
      { keys: "?", label: "This list", action: "help" },
    ],
  },
];

const ACTIONS = new Map(
  SHORTCUTS.flatMap((group) => group.items).map(({ keys, action }) => [keys === "Esc" ? "escape" : keys.toLowerCase(), action]),
);

/** Fields and menus where a letter means text, not a command. */
const TYPING =
  'input:not([type="range"], [type="checkbox"], [type="radio"], [type="button"]), textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="menu"], [role="dialog"], dialog';
const BLOCKING = 'dialog[open], [role="menu"], [role="listbox"], .print-review, .workspace-library-sidebar.compact-open';

export function useShortcuts(run: (action: ShortcutAction) => void) {
  const latest = useRef(run);
  latest.current = run;
  // Before paint, so a key pressed as soon as the toolbar shows is not lost.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const action = ACTIONS.get(event.key.toLowerCase());
      if (!action) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      if (document.querySelector(BLOCKING)) return;
      event.preventDefault();
      latest.current(action);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
