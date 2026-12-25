export const woods = {
  sycamore: {
    label: "Sycamore",
    note: "Warm and speckled, with little ripples that catch the light. The wood we chose for Lee.",
    top: 0,
    legs: 0,
  },
  maple: {
    label: "Maple",
    note: "Pale and creamy with a fine, quiet grain. A soft backdrop for colorful letters.",
    top: 0,
    legs: 0,
  },
  oak: {
    label: "White oak",
    note: "Golden tan with distinct, long grain lines. Lovely with a clear finish.",
    top: 14,
    legs: 6,
  },
  cherry: {
    label: "Cherry",
    note: "A warm reddish brown that deepens over time. Try it on the legs for contrasting dots on top.",
    top: 20,
    legs: 0,
  },
  walnut: {
    label: "Walnut",
    note: "Deep chocolate brown with flowing grain. Try a walnut wedge across a pale maple leg.",
    top: 20,
    legs: 6,
  },
};
export type Wood = keyof typeof woods;
export const woodIds = Object.keys(woods) as Wood[];

export const colors = {
  blue: { label: "Deep blue", hex: "#24466e" },
  sky: { label: "Sky", hex: "#95b9cd" },
  sage: { label: "Sage", hex: "#899c74" },
  yellow: { label: "Marigold", hex: "#e9b14c" },
  clay: { label: "Clay", hex: "#c36644" },
  rose: { label: "Rose", hex: "#d99791" },
  wood: { label: "Natural", hex: "#edd0a3" },
};
export type Color = keyof typeof colors;
export const colorIds = Object.keys(colors) as Color[];
export const finishes = {
  natural: { label: "Natural oil", note: "Matte, with the warmth of the grain." },
  clear: { label: "Clear satin", note: "A pale, softly reflective finish." },
  honey: { label: "Honey stain", note: "A deeper amber tone with a clear topcoat." },
};

export const supplies = {
  mallet: { label: "Wooden mallet", cost: 15 },
  brushes: { label: "Two paintbrushes", cost: 5 },
};
export type Tool = keyof typeof supplies;
export const toolIds = Object.keys(supplies) as Tool[];
export const dims = {
  length: { label: "Width", min: 11, max: 21 },
  depth: { label: "Depth", min: 8.5, max: 12 },
  height: { label: "Height", min: 5.5, max: 9.5 },
};
export type Dimension = keyof typeof dims;
export const dimIds = Object.keys(dims) as Dimension[];

export const formats = { kit: "DIY kit", premade: "Pre-made" };
export interface Design {
  format: keyof typeof formats;
  name: string;
  top: Wood;
  legs: Wood;
  wedge: Wood;
  finish: keyof typeof finishes;
  medium: "stain" | "paint";
  letters: Color[];
  length: number;
  depth: number;
  height: number;
  mallet: boolean;
  brushes: boolean;
}
export const original: Design = {
  format: "kit",
  name: "LEE",
  top: "sycamore",
  legs: "cherry",
  wedge: "maple",
  finish: "natural",
  medium: "stain",
  letters: ["blue", "blue", "blue"],
  length: 13,
  depth: 9,
  height: 7,
  mallet: true,
  brushes: true,
};
export const nora: Design = {
  ...original,
  name: "NORA",
  length: 15,
  top: "maple",
  legs: "maple",
  medium: "paint",
  letters: ["clay", "yellow", "sage", "rose"],
};
export const maxLetters = 9;
export const validName = (name: string) => /^[A-Z]+$/.test(name) && name.length <= maxLetters;
export const inches = (n: number) =>
  Math.floor(n) + (["", "¼", "½", "¾"][Math.round((n % 1) * 4)] ?? "") + "″";
export const size = (d: Design) => dimIds.map((id) => inches(d[id])).join(" × ");
export const money = (n: number) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
export const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

// The fixed rail widths keep every thumb well clear of the four through legs.
// These dimensions, including the radial clearances, come from the jig model.
export const parts = {
  thickness: 1.5,
  corner: 0.5,
  edge: 0.2398,
  legRadius: 0.625,
  inset: 1.3952,
  socketGap: 0.0197,
  pieceDepth: 0.75,
  pieceGap: 0.0379,
  roundover: 0.0625,
  thumb: 0.5,
  // Illustrative tapered joint for the storefront preview.
  wedgeWidth: 0.1875,
  wedgeTip: 0.04,
  wedgeDepth: 1,
};
export const endMargin = parts.inset + parts.legRadius + parts.socketGap + 0.25;
export function minimumWidth(count: number) {
  return Math.max(
    dims.length.min,
    Math.ceil(4 * (2 * endMargin + count * 1.35 + (count - 1) * 0.4)) / 4,
  );
}

export function rename(d: Design, name: string): Design {
  if (!validName(name)) return { ...d, name };
  return {
    ...d,
    name,
    length: Math.max(d.length, minimumWidth(name.length)),
    letters: Array.from({ length: name.length }, (_, i) => d.letters[i] ?? d.letters[0]),
  };
}

function kitLines(d: Design): [string, number][] {
  const costs: [string, number][] = [["Personalized stool kit", 175]];
  const top = woods[d.top],
    legs = woods[d.legs];
  if (top.top) costs.push([top.label + " top", top.top]);
  if (legs.legs) costs.push([legs.label + " legs", legs.legs]);
  const extra = Math.ceil(Math.max(0, d.length * d.depth - 13 * 9) / 18);
  if (extra) costs.push(["Extra hardwood", extra * 5]);
  if (d.finish === "honey") costs.push(["Honey stain", 6]);
  toolIds.forEach((key) => {
    if (d[key]) costs.push([supplies[key].label, supplies[key].cost]);
  });
  return costs;
}

const total = (lines: [string, number][]) => lines.reduce((sum, [, cost]) => sum + cost, 0);
export function priceLines(d: Design): [string, number][] {
  if (d.format === "kit") return kitLines(d);
  // DIY tool preferences don't change the price of the same finished stool.
  const complete = total(kitLines({ ...d, mallet: true, brushes: true }));
  return [
    ["Personalized stool", complete],
    ["Assembly & finishing (25%)", complete * 0.25],
  ];
}

export const price = (d: Design) => total(priceLines(d));
export const isNatural = (d: Design) => d.letters.every((c) => c === "wood");
export function contents(d: Design) {
  if (d.format === "premade") {
    const letterCount = d.letters.length;
    return [
      "One assembled stool with a " + woods[d.top].label.toLowerCase() + " top",
      woods[d.legs].label + " legs with " + woods[d.wedge].label.toLowerCase() + " wedges",
      finishes[d.finish].label + (d.finish === "honey" ? " and clear topcoat" : "") + " applied",
      "Felt pads fitted to all four feet",
      letterCount +
        " removable maple " +
        (letterCount === 1 ? "letter" : "letters") +
        " (" +
        d.name.split("").join(" · ") +
        ")",
    ];
  }
  const stains = [...new Set(d.letters)].filter((c) => c !== "wood");
  const list = [
    "1 CNC-cut " +
      woods[d.top].label.toLowerCase() +
      " top, " +
      inches(d.length) +
      " × " +
      inches(d.depth),
    "4 " +
      woods[d.legs].label.toLowerCase() +
      " legs, 4 " +
      woods[d.wedge].label.toLowerCase() +
      " wedges and 4 felt pads",
    d.letters.length +
      " maple puzzle " +
      (d.letters.length === 1 ? "letter" : "letters") +
      " (" +
      d.name.split("").join(" · ") +
      ")",
    finishes[d.finish].label +
      (d.finish === "honey" ? ", clear topcoat" : "") +
      " and a finishing cloth",
    ...stains.map((c) => colors[c].label + " " + d.medium),
    "Sandpaper, wood glue and a step-by-step guide",
  ];
  toolIds.forEach((id) => {
    if (d[id]) list.push(supplies[id].label);
  });
  return list;
}

// Treat links and local storage as user input. Prices always come from this catalog.
export function readDesign(input: unknown): Design | null {
  if (!input || typeof input !== "object") return null;
  // Older designs were DIY kits with maple wedges.
  const d: Partial<Design> = { format: original.format, wedge: original.wedge, ...input };
  if (
    (d.format !== "kit" && d.format !== "premade") ||
    typeof d.name !== "string" ||
    !validName(d.name) ||
    !woodIds.includes(d.top!) ||
    !woodIds.includes(d.legs!) ||
    !woodIds.includes(d.wedge!) ||
    !Object.keys(finishes).includes(d.finish!) ||
    (d.medium !== "paint" && d.medium !== "stain") ||
    !Array.isArray(d.letters) ||
    d.letters.length !== d.name.length ||
    !d.letters.every((c) => colorIds.includes(c)) ||
    !dimIds.every(
      (id) =>
        typeof d[id] === "number" &&
        Number.isInteger(d[id]! * 4) &&
        d[id]! >= dims[id].min &&
        d[id]! <= dims[id].max,
    ) ||
    d.length! < minimumWidth(d.name.length) ||
    !toolIds.every((id) => typeof d[id] === "boolean")
  )
    return null;
  return Object.fromEntries(
    Object.keys(original).map((id) => [id, d[id as keyof Design]]),
  ) as unknown as Design;
}

export function designQuery(d: Design) {
  const p = new URLSearchParams({
    name: d.name,
    top: d.top,
    legs: d.legs,
    wedge: d.wedge,
    finish: d.finish,
    medium: d.medium,
    letters: d.letters.join(","),
    size: dimIds.map((key) => d[key]).join(","),
  });
  if (d.format === "premade") p.set("format", d.format);
  else p.set("tools", toolIds.filter((id) => d[id]).join(","));
  return p.toString();
}

export function fromQuery(query: string) {
  const p = new URLSearchParams(query);
  const dimensions = (p.get("size") ?? "").split(",").map(Number);
  const [length, depth, height] = dimensions;
  const format = p.get("format") ?? "kit";
  // Pre-made links contain no DIY tools. Default to the complete kit if switching back.
  const tools = format === "premade" ? toolIds : p.get("tools")?.split(",");
  if (
    (format === "premade" && p.has("tools")) ||
    dimensions.length !== 3 ||
    !tools ||
    tools.some((id) => id !== "" && !toolIds.includes(id as Tool))
  )
    return null;
  return readDesign({
    format,
    name: p.get("name"),
    top: p.get("top"),
    legs: p.get("legs"),
    wedge: p.get("wedge") ?? original.wedge,
    finish: p.get("finish"),
    medium: p.get("medium"),
    letters: p.get("letters")?.split(","),
    length,
    depth,
    height,
    mallet: tools.includes("mallet"),
    brushes: tools.includes("brushes"),
  });
}
export const sameDesign = (a: Design, b: Design) => designQuery(a) === designQuery(b);
export interface LineItem {
  design: Design;
  count: number;
}
export function readBag(input: unknown): LineItem[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((row) => {
    const design = readDesign(row?.design);
    return design && Number.isSafeInteger(row.count) && row.count > 0 && row.count <= 99
      ? [{ design, count: row.count as number }]
      : [];
  });
}
