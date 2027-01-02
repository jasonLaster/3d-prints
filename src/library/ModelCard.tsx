import { type CSSProperties, type FocusEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import type { CatalogEntry, PhotoMotion } from "./catalog";
import { movePhoto } from "./photoMotion";
import { linkTo, modelHref } from "./route";

const DEFAULT_MOTION: PhotoMotion = { kind: "push", at: [50, 50], zoom: 1.2 };
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** Cards stand still until someone points at one, or reaches it with the keyboard. */
function useMotion() {
  const [moving, setMoving] = useState(false);
  const start = () => setMoving(!window.matchMedia(REDUCED_MOTION).matches);
  const stop = () => setMoving(false);
  return {
    moving,
    handlers: {
      onBlur: stop,
      onFocus: (event: FocusEvent) => event.currentTarget.matches(":focus-visible") && start(),
      // A tap also enters the card, on its way to the next page.
      onPointerEnter: (event: PointerEvent) => event.pointerType !== "touch" && start(),
      onPointerLeave: stop,
    },
  };
}

/** Fades in over its poster, which is also its first frame. */
function Clip({ playing, url }: { playing: boolean; url: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!playing) return video.pause();
    video.currentTime = 0;
    video.play().catch(() => undefined);
  }, [playing]);
  return <video aria-hidden="true" loop muted playsInline preload="none" ref={ref} src={url} tabIndex={-1} />;
}

export function ModelCard({ model, wide = false }: { model: CatalogEntry; wide?: boolean }) {
  const { handlers, moving } = useMotion();
  const photo = useRef<HTMLImageElement>(null);
  const { clip, motion = DEFAULT_MOTION } = model;
  const lead = model.images?.[0];
  const image = clip ? { url: clip.posterUrl, thumbUrl: clip.posterThumbUrl, alt: clip.alt } : lead;
  const point = motion.kind === "focus" ? { "--x": `${motion.at[0]}%`, "--y": `${motion.at[1]}%` } : {};
  useEffect(() => {
    if (moving && !clip && photo.current) return movePhoto(photo.current, motion);
  }, [clip, motion, moving]);
  return (
    <a className={`model-card${wide ? " is-wide" : ""}`} {...linkTo(modelHref(model.id))} {...handlers}>
      <div
        className={`render-frame${clip ? "" : ` is-photo has-${motion.kind}`}${moving ? " is-moving" : ""}`}
        style={point as CSSProperties}
      >
        {image ? (
          <img
            alt={image.alt}
            decoding="async"
            loading="lazy"
            ref={photo}
            sizes={wide ? "(max-width: 760px) 100vw, 700px" : "(max-width: 760px) 100vw, 360px"}
            src={image.url}
            srcSet={`${image.thumbUrl} 640w, ${image.url} 1280w`}
          />
        ) : null}
        {clip ? <Clip playing={moving} url={clip.url} /> : null}
        {!clip && motion.kind === "daylight" ? <span className="window-light"><span /></span> : null}
      </div>
      <h3>{model.name}</h3>
      {model.tagline ? <p>{model.tagline}</p> : null}
    </a>
  );
}
