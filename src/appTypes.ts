

export type RenderMode = "solid" | "xray" | "wire";

export type ThemeMode = "light" | "dark";

export type ThemeChoice = ThemeMode | "system";

export type ViewPreset = "iso" | "top" | "bottom" | "xEdge" | "yEdge";

export type ViewerInteractionMode = "orbit" | "pan";

export type MobileInspectorSection = "assembly" | "parameters" | "checks";

export const RENDER_MODE_LABELS: Record<RenderMode, string> = {
  solid: "Solid",
  xray: "X-Ray",
  wire: "Wire",
};

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
