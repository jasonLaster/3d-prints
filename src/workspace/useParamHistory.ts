import { useEffect, useReducer, useRef } from "react";
import type { ModelParams } from "../models/types";

export type ParamHistory = {
  past: ModelParams[];
  params: ModelParams | null;
  future: ModelParams[];
  /** The last edited control, so that one drag becomes one undo step. */
  lastEdit?: { key: string; time: number; drag?: number };
};

export type ParamHistoryAction =
  | { type: "open"; params: ModelParams | null }
  | {
      type: "edit";
      update: (current: ModelParams) => ModelParams;
      time: number;
      /** Quick edits with the same key share an undo step. */
      key?: string;
      /** So do all edits with the same key in one drag, however slow. */
      drag?: number;
    }
  | { type: "undo" }
  | { type: "redo" };

const MAX_STEPS = 200;
const SAME_EDIT_MS = 500;

const isSame = (a: ModelParams, b: ModelParams) =>
  Object.keys({ ...a, ...b }).every((key) => Object.is(a[key], b[key]));

export function reduceParamHistory(
  state: ParamHistory,
  action: ParamHistoryAction,
): ParamHistory {
  if (action.type === "open") return { past: [], params: action.params, future: [] };
  const { past, params, future, lastEdit } = state;
  if (!params) return state;
  switch (action.type) {
    case "undo":
      return past.length
        ? { past: past.slice(0, -1), params: past[past.length - 1], future: [params, ...future] }
        : state;
    case "redo":
      return future.length
        ? { past: [...past, params], params: future[0], future: future.slice(1) }
        : state;
    case "edit": {
      const { drag, key, time, update } = action;
      const next = update(params);
      const continues =
        key !== undefined &&
        key === lastEdit?.key &&
        (time - lastEdit.time < SAME_EDIT_MS || (drag !== undefined && drag === lastEdit.drag));
      const edit = key === undefined ? undefined : { key, time, drag };
      if (isSame(next, params)) return continues ? { ...state, lastEdit: edit } : state;
      return {
        past: continues ? past : [...past, params].slice(-MAX_STEPS),
        params: next,
        future: [],
        lastEdit: edit,
      };
    }
  }
}

/** Text fields keep the browser's own undo while someone types in them. */
const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches('textarea, input:not([type="range"], [type="checkbox"], [type="radio"])'));

/** The model's settings, with undo and redo by button and keyboard. */
export function useParamHistory() {
  const [{ past, params, future }, dispatch] = useReducer(reduceParamHistory, {
    past: [],
    params: null,
    future: [],
  });

  // Counts presses. Set only while a mouse button or finger is down.
  const drag = useRef<number>();
  useEffect(() => {
    let presses = 0;
    const onDown = () => {
      drag.current = presses += 1;
    };
    // The last edit of a drag can be made by another listener of this event.
    const onUp = () => {
      const ended = drag.current;
      setTimeout(() => {
        if (drag.current === ended) drag.current = undefined;
      });
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || isTextField(event.target)) return;
      const key = event.key.toLowerCase();
      const redo = (key === "z" && event.shiftKey) || (key === "y" && event.ctrlKey);
      if (!redo && key !== "z") return;
      event.preventDefault();
      dispatch({ type: redo ? "redo" : "undo" });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return {
    params,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    /** Show other settings and forget the undo steps. */
    openParams: (next: ModelParams | null) => dispatch({ type: "open", params: next }),
    editParams: (update: (current: ModelParams) => ModelParams, key?: string) =>
      dispatch({ type: "edit", update, key, drag: drag.current, time: Date.now() }),
    undo: () => dispatch({ type: "undo" }),
    redo: () => dispatch({ type: "redo" }),
  };
}
