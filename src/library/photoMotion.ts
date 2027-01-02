import type { PhotoMotion } from "./catalog";

const MOVE = "cubic-bezier(0.45, 0.05, 0.25, 1)";
const still = { duration: 700, easing: "cubic-bezier(0.25, 0.6, 0.3, 1)", fill: "forwards" } as const;

/** A camera over the photo: looking at a point, but never past an edge. */
function look(image: HTMLElement, [x, y]: readonly [number, number], zoom: number) {
  const frame = image.parentElement!;
  const offset = (point: number, size: number, visible: number) =>
    Math.min(Math.max((point / 100) * size * zoom - visible / 2, 0), size * zoom - visible);
  const left = offset(x, image.offsetWidth, frame.clientWidth);
  const top = offset(y, image.offsetHeight, frame.clientHeight);
  return `translate(${-left}px, ${-top}px) scale(${zoom})`;
}

/** Moves the photo. Returns a function that brings it back to rest from wherever it is. */
export function movePhoto(image: HTMLElement, motion: PhotoMotion) {
  const from = getComputedStyle(image).transform;
  const run = (keyframes: Keyframe[], duration: number) =>
    image.animate([{ transform: from }, ...keyframes], { duration, fill: "forwards" });
  if (motion.kind === "travel") {
    run([
      { transform: look(image, motion.from, motion.zoom), offset: 0.3, easing: "ease-in-out" },
      { transform: look(image, motion.to, motion.zoom) },
    ], 6500);
  } else if (motion.kind === "push") {
    run([{ transform: look(image, motion.at, motion.zoom) }], 3800).effect?.updateTiming({ easing: MOVE });
  } else if (motion.kind === "focus") {
    run([{ transform: look(image, motion.at, 1.12) }], 2600).effect?.updateTiming({ easing: MOVE });
  }
  return () => {
    const now = getComputedStyle(image).transform;
    for (const animation of image.getAnimations()) animation.cancel();
    image.animate([{ transform: now }, { transform: getComputedStyle(image).transform }], still)
      .finished.then((animation) => animation.cancel(), () => undefined);
  };
}
