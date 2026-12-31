import type { OverlayProps } from "../models/definition";
import { getParam } from "../models/shared";
import type { TrayModelDefinition } from "../models/types";

const isEnabled =
  import.meta.env?.VITE_ENABLE_TRAY_ORIENTATION_CONTROLS === "true";

/** Turns the tray to the X axis or its source angle. Off unless enabled at build. */
export function TrayOrientationTools({
  config,
  onChange,
  params,
}: OverlayProps<TrayModelDefinition> & {
  onChange: (key: string, value: number) => void;
}) {
  if (!isEnabled) return null;
  const sourceAngle = config.geometry.footprintRotationDegrees;
  const clamped = Math.min(sourceAngle, Math.max(0, getParam(params, "rotation")));
  const current = Number(clamped.toFixed(1));
  return (
    <div className="tray-orientation-snap-control" aria-label="Tray orientation">
      {[
        { angle: 0, label: "X", name: "Align tray to X axis" },
        {
          angle: sourceAngle,
          label: `${Number(sourceAngle.toFixed(1))}°`,
          name: "Use tray source angle",
        },
      ].map(({ angle, label, name }) => (
        <button
          aria-label={name}
          aria-pressed={current === angle}
          className={current === angle ? "active" : ""}
          key={name}
          onClick={() => onChange("rotation", angle)}
          title={name}
          type="button"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
