import { Focus, Hand, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import type { ReactNode } from "react";
import type { ViewerInteractionMode } from "../appTypes";

export function ViewerToolRail({
  children,
  interactionMode,
  onCenter,
  onInteractionModeChange,
  onResetParams,
  onZoom,
}: {
  children?: ReactNode;
  interactionMode: ViewerInteractionMode;
  onCenter: () => void;
  onInteractionModeChange: (mode: ViewerInteractionMode) => void;
  onResetParams: () => void;
  onZoom: (scale: number) => void;
}) {
  const panning = interactionMode === "pan";
  return (
    <div className="viewer-nav" aria-label="3D view controls">
      <div className="viewer-tool-rail" role="group" aria-label="View tools">
        <button aria-label="Zoom in" onClick={() => onZoom(0.82)} title="Zoom in" type="button">
          <ZoomIn aria-hidden="true" />
        </button>
        <button aria-label="Zoom out" onClick={() => onZoom(1.22)} title="Zoom out" type="button">
          <ZoomOut aria-hidden="true" />
        </button>
        <button
          aria-label="Pan view"
          aria-pressed={panning}
          className={panning ? "active" : undefined}
          onClick={() => onInteractionModeChange(panning ? "orbit" : "pan")}
          title="Pan view with a mouse or one finger"
          type="button"
        >
          <Hand aria-hidden="true" />
        </button>
        <button aria-label="Center view" onClick={onCenter} title="Center view" type="button">
          <Focus aria-hidden="true" />
        </button>
        <button
          aria-label="Reset parameters"
          onClick={onResetParams}
          title="Reset parameters"
          type="button"
        >
          <RotateCcw aria-hidden="true" />
        </button>
        {children}
      </div>
    </div>
  );
}

const CUBE_FACES = ["Top", "Front", "Right", "Bottom", "Back", "Left"];

export function OrientationCube({ transform }: { transform: string }) {
  return (
    <div
      aria-label="Current camera orientation"
      className="orientation-cube-control"
      role="img"
    >
      <span aria-hidden="true" className="orientation-cube-scene">
        <span className="orientation-cube" style={{ transform }}>
          {CUBE_FACES.map((face) => (
            <span
              className={`orientation-cube-face orientation-cube-face-${face.toLowerCase()}`}
              key={face}
            >
              {face}
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}
