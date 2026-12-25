import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Box, Images, Maximize2, X } from "lucide-react";
import stool from "./images/stool.webp";
import detail from "./images/detail.webp";
import nora from "./images/nora.webp";
import paint from "./images/paint.webp";
import kit from "./images/box.webp";
import { Proof } from "./Proof";
import { original, nora as noraDesign, sameDesign, type Design } from "./product";

const Viewer = lazy(() => import("./Viewer"));
export const photos = [
  {
    src: stool,
    alt: "Lee’s sycamore stool with deep blue puzzle letters and cherry legs in a sunlit room",
    design: original,
  },
  { src: detail, alt: "A hand lifting the rounded wooden E out of its pocket", design: original },
  { src: nora, alt: "Nora’s maple stool with four individually painted letters", design: noraDesign },
  { src: paint, alt: "Staining the letter E deep blue by hand", design: original },
  {
    src: kit,
    alt: "The pre-cut pieces of Lee’s kit laid out with the optional tools",
    design: original,
  },
];

export type View = number | "model";
type Props = {
  view: View;
  kitView: boolean;
  setView: (v: View) => void;
  design: Design;
  applyPalette: () => void;
};

export function Gallery({ kitView, view, setView, design, applyPalette }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  // Move a single live surface between the inline gallery and the modal.
  // Recreating the canvas on expand loses the camera, lifted letters and focus.
  const [stage] = useState(() => document.createElement("div"));
  useLayoutEffect(() => {
    const popup = dialog.current!;
    const returning = stage.parentElement === popup;
    (expanded ? popup : host.current!).appendChild(stage);
    if (expanded) popup.showModal();
    if (returning || expanded) expandButton.current?.focus({ preventScroll: true });
  }, [expanded, stage]);
  const [lastPhoto, setLastPhoto] = useState(0);
  const swipe = useRef<{ x: number; y: number }>();
  const index = view === "model" ? lastPhoto : view;
  const current = photos[index];
  const select = (id: number) => {
    setLastPhoto(id);
    setView(id);
  };
  const move = (step: number) => select((index + step + photos.length) % photos.length);
  const model = view === "model";
  const switchView = () => {
    setView(model ? index : "model");
    if (model && !expanded && window.matchMedia("(max-width: 800px)").matches) {
      requestAnimationFrame(() => host.current?.scrollIntoView({ block: "nearest" }));
    }
  };
  const surface = (
    <div
      className={"surface " + (model ? "studio" : "photograph")}
      onKeyDown={(e) => {
        if (model) return;
        if (e.key === "ArrowRight") move(1);
        if (e.key === "ArrowLeft") move(-1);
      }}
    >
      {model ? (
        <Suspense
          fallback={
            <div className="proof-view">
              <Proof design={design} />
              <span>Opening 3D view…</span>
            </div>
          }
        >
          <Viewer design={design} kitView={kitView} />
        </Suspense>
      ) : (
        <>
          <img
            className="main-photo"
            key={index}
            src={current.src}
            alt={current.alt}
            draggable={false}
            onTouchStart={(e) => {
              swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }}
            onTouchEnd={(e) => {
              if (swipe.current && e.changedTouches.length) {
                const dx = e.changedTouches[0].clientX - swipe.current.x;
                const dy = e.changedTouches[0].clientY - swipe.current.y;
                if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
              }
              swipe.current = undefined;
            }}
          />
          <div className="gallery-arrows">
            <button className="round" aria-label="Previous photo" onClick={() => move(-1)}>
              <ArrowLeft />
            </button>
            <button className="round" aria-label="Next photo" onClick={() => move(1)}>
              <ArrowRight />
            </button>
          </div>
          {!sameDesign(current.design, design) && (
            <div className="example-label">
              {index === 2 ? "Nora’s stool" : "Lee’s stool"}
              {index === 2 && (
                <button className="link" onClick={applyPalette}>
                  Try these colors
                </button>
              )}
            </div>
          )}
        </>
      )}
      <button type="button" className="pill toggle-view" onClick={switchView}>
        {model ? (
          <>
            <Images />
            Photos
          </>
        ) : (
          <>
            <Box />
            View in 3D
          </>
        )}
      </button>
      <button
        ref={expandButton}
        className="round expand"
        aria-label={expanded ? "Close full view" : "Expand view"}
        onClick={() => {
          if (expanded) dialog.current?.close();
          else setExpanded(true);
        }}
      >
        {expanded ? <X /> : <Maximize2 />}
      </button>
    </div>
  );
  return (
    <div className="gallery">
      <div className="main-media" ref={host} />
      {createPortal(surface, stage)}
      <dialog
        className="lightbox"
        ref={dialog}
        aria-label="Expanded product gallery"
        onClose={() => setExpanded(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      />
      <div className="thumbbar">
        {photos.map(({ src, alt }, i) => (
          <button
            key={src}
            className="thumb"
            aria-label={alt}
            aria-pressed={view === i}
            onClick={() => select(i)}
          >
            <img src={src} alt="" />
          </button>
        ))}
      </div>
    </div>
  );
}
