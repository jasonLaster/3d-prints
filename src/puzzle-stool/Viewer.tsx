import { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Minus,
  Plus,
  RotateCcw,
  Scan,
  Box,
  FoldVertical,
  UnfoldVertical,
} from "lucide-react";
import { createScene } from "./scene";
import { type Design, size, validName } from "./product";
import { Proof } from "./Proof";

export default function Viewer({ design, kitView }: { design: Design; kitView: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const [failed, setFailed] = useState(false);
  const [raised, setRaised] = useState<number[]>([]);
  const lift = raised.length > 0;
  const [assembled, setAssembled] = useState(false);
  const apart = kitView && !assembled;
  const start = useRef<{ x: number; y: number } | null>(null);
  const [top, setTop] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    const el = canvas.current;
    const fallback = () => setFailed(true);
    el.addEventListener("webglcontextlost", fallback);
    try {
      scene.current = createScene(el, fallback);
    } catch {
      fallback();
    }
    return () => {
      el.removeEventListener("webglcontextlost", fallback);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [failed]);
  useEffect(() => {
    scene.current?.update(design);
  }, [design]);
  useEffect(() => {
    setRaised([]);
  }, [design.name, kitView]);
  useEffect(() => {
    setAssembled(false);
    if (kitView && top) {
      scene.current?.reset();
      setTop(false);
    }
  }, [kitView]);
  useEffect(() => {
    scene.current?.lift(raised, apart);
  }, [raised, apart, design.name, design.depth, design.length, design.height]);

  const reset = () => {
    scene.current?.reset();
    setTop(false);
    setRaised([]);
  };
  if (failed)
    return (
      <div className="proof-view">
        <Proof design={design} />
        <span>Top view · 3D is unavailable on this device</span>
      </div>
    );
  return (
    <>
      <canvas
        className="canvas"
        ref={canvas}
        tabIndex={0}
        aria-label={
          "3D view of " + design.name + ". Drag or use arrow keys to rotate. Use + and − to zoom."
        }
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
        onPointerUp={(e) => {
          const down = start.current;
          start.current = null;
          if (!down || !e.isPrimary || e.button !== 0) return;
          if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
            setTop(false);
            return;
          }
          if (kitView) return;
          const i = scene.current?.hitLetter(e.clientX, e.clientY) ?? -1;
          if (i >= 0) setRaised((ids) => (ids.includes(i) ? ids.filter((id) => id !== i) : [...ids, i]));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            scene.current?.turn(e.key === "ArrowLeft" ? -0.25 : 0.25);
            e.preventDefault();
          } else if (e.key === "+" || e.key === "=") scene.current?.zoom(0.86);
          else if (e.key === "-") scene.current?.zoom(1.16);
        }}
      />
      <span className="model-size">
        {apart && validName(design.name)
          ? "1 seat · 4 legs · 4 wedges · " +
            design.name.length +
            (design.name.length === 1 ? " letter" : " letters")
          : size(design)}
      </span>
      <div className="view-tools">
        <button
          type="button"
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() => scene.current?.zoom(0.86)}
        >
          <Plus />
        </button>
        <button
          type="button"
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => scene.current?.zoom(1.16)}
        >
          <Minus />
        </button>
        <button
          type="button"
          title={top ? "Perspective view" : "Top view"}
          aria-label={top ? "Perspective view" : "Top view"}
          onClick={() => {
            if (top) scene.current?.reset();
            else scene.current?.overhead();
            setTop(!top);
          }}
        >
          {top ? <Box /> : <Scan />}
        </button>
        <button type="button" title="Reset view" aria-label="Reset view" onClick={reset}>
          <RotateCcw />
        </button>
      </div>
      {kitView ? (
        <button type="button" className="pill lift-button" onClick={() => setAssembled(!assembled)}>
          {apart ? (
            <>
              <FoldVertical /> Assemble
            </>
          ) : (
            <>
              <UnfoldVertical /> Separate parts
            </>
          )}
        </button>
      ) : (
        <button
          type="button"
          className="pill lift-button"
          aria-pressed={lift}
          onClick={() => setRaised(lift ? [] : design.letters.map((_, i) => i))}
          disabled={!validName(design.name)}
        >
          {lift ? <ArrowDownToLine /> : <ArrowUpFromLine />}
          {lift ? "Fit letters" : "Lift letters"}
        </button>
      )}
      <span className="drag-hint">
        Drag to rotate{!kitView && <span> · Tap a letter to lift it</span>}
      </span>
    </>
  );
}
