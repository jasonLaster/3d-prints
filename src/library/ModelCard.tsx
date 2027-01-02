import { useEffect, useRef, useState } from "react";
import type { CatalogEntry } from "./catalog";
import { linkTo, modelHref } from "./route";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** Whether to move: only on screen, and only for people who did not ask for less motion. */
function useMotion() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED_MOTION).matches);
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION);
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.25 });
    if (ref.current) observer.observe(ref.current);
    return () => {
      query.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);
  return { ref, moving: visible && !reduced };
}

/** The poster stays behind it, for browsers that refuse to play. */
function Clip({ playing, url }: { playing: boolean; url: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    // React does not write the attribute that lets phones play it in place.
    video.muted = true;
    if (playing) video.play().catch(() => undefined);
    else video.pause();
  }, [playing]);
  return <video aria-hidden="true" loop muted playsInline preload="none" ref={ref} src={url} tabIndex={-1} />;
}

export function ModelCard({ model, wide = false }: { model: CatalogEntry; wide?: boolean }) {
  const { ref, moving } = useMotion();
  const { clip } = model;
  const photo = model.images?.[0];
  const image = clip ? { url: clip.posterUrl, thumbUrl: clip.posterThumbUrl, alt: clip.alt } : photo;
  return (
    <a className={`model-card${wide ? " is-wide" : ""}`} {...linkTo(modelHref(model.id))}>
      <div className={`render-frame${clip ? "" : " is-drifting"}${moving ? " is-moving" : ""}`} ref={ref}>
        {image ? (
          <img
            alt={image.alt}
            decoding="async"
            loading="lazy"
            sizes={wide ? "(max-width: 760px) 100vw, 700px" : "(max-width: 760px) 100vw, 360px"}
            src={image.url}
            srcSet={`${image.thumbUrl} 640w, ${image.url} 1280w`}
          />
        ) : null}
        {clip ? <Clip playing={moving} url={clip.url} /> : null}
      </div>
      <h3>{model.name}</h3>
      {model.tagline ? <p>{model.tagline}</p> : null}
    </a>
  );
}
