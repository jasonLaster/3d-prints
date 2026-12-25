import grain from "./images/grain.webp";
import walnut from "./images/walnut.webp";
import type { Wood } from "./product";

// Square crops in percent, measured from the top left for the SVG and 3D views.
export const woodTextures: Record<Wood, { src: string; x: number; y: number; size: number }> = {
  sycamore: { src: grain, x: 1, y: 1, size: 48 },
  maple: { src: grain, x: 51, y: 1, size: 48 },
  oak: { src: grain, x: 1, y: 51, size: 48 },
  cherry: { src: grain, x: 51, y: 51, size: 48 },
  walnut: { src: walnut, x: 0, y: 0, size: 100 },
};
