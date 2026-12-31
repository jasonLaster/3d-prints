import type { PointerEvent as ReactPointerEvent } from "react";
import { clamp } from "../appTypes";

const KEY_STEP = 20;

/** Drag handle between a side panel and the 3D view. Arrow keys work too. */
export function PanelResizer({
  className,
  label,
  max,
  min,
  onChange,
  side,
  width,
}: {
  className: string;
  label: string;
  max: number;
  min: number;
  onChange: (width: number) => void;
  /** Where the panel sits. Moving the handle away from that side widens it. */
  side: "left" | "right";
  width: number;
}) {
  const set = (next: number) => onChange(clamp(next, min, max));
  const outward = side === "left" ? 1 : -1;

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const drag = ({ clientX }: PointerEvent) =>
      set(side === "left" ? clientX : window.innerWidth - clientX);
    const stop = () => {
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", stop);
      document.body.classList.remove("is-resizing-sidebar");
    };
    document.body.classList.add("is-resizing-sidebar");
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", stop, { once: true });
  };

  const keys: Record<string, number> = {
    ArrowLeft: width - KEY_STEP * outward,
    ArrowRight: width + KEY_STEP * outward,
    Home: side === "left" ? min : max,
    End: side === "left" ? max : min,
  };

  return (
    <div
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={width}
      className={`sidebar-resizer ${className}`}
      onKeyDown={(event) => {
        if (!(event.key in keys)) return;
        event.preventDefault();
        set(keys[event.key]);
      }}
      onPointerDown={startDrag}
      role="separator"
      tabIndex={0}
    />
  );
}
