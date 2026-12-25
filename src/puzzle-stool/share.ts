import { finishes, formats, isNatural, size, titleCase, woods, type Design } from "./product";

// The same top-down proof appears in the bag, the print sheet and the gift image.
async function embeddedGrain(grain: string) {
  if (grain.startsWith("data:")) return grain;
  const response = await fetch(grain);
  if (!response.ok) throw new Error("Could not load the wood sample");
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function savePicture(design: Design, svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const textures = new Map<string, Promise<string>>();
  await Promise.all(
    Array.from(copy.querySelectorAll("image"), async (el) => {
      const src = el.href.baseVal;
      if (!textures.has(src)) textures.set(src, embeddedGrain(src));
      el.setAttribute("href", await textures.get(src)!);
    }),
  );
  const scale = Math.min(1220 / design.length, 835 / design.depth);
  const w = design.length * scale,
    h = design.depth * scale;
  copy.setAttribute("width", String(w));
  copy.setAttribute("height", String(h));
  const image = new Image();
  image.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(copy));
  await Promise.all([image.decode(), document.fonts.ready]);

  const canvas = document.createElement("canvas");
  canvas.width = 1440;
  canvas.height = Math.round(h) + 555;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.fillStyle = "#172f4b";
  ctx.font = "600 40px Fraunces, Georgia, serif";
  ctx.fillText("Little Joinery", 720, 96);
  ctx.font = "450 78px Fraunces, Georgia, serif";
  ctx.fillText(titleCase(design.name) + "’s Puzzle Stool", 720, 207, 1320);
  ctx.save();
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 21;
  ctx.shadowColor = "rgba(70, 38, 12, .23)";
  ctx.drawImage(image, (1440 - w) / 2, 290, w, h);
  ctx.restore();
  ctx.font = '550 40px "DM Sans", sans-serif';
  ctx.fillText(formats[design.format] + "  ·  " + size(design), 720, h + 400);
  ctx.font = '440 32px "DM Sans", sans-serif';
  const medium = isNatural(design) ? "Natural" : design.medium === "paint" ? "Painted" : "Stained";
  const line = [
    woods[design.top].label + " top",
    woods[design.legs].label + " legs",
    woods[design.wedge].label + " wedges",
    finishes[design.finish].label,
    medium + " letters",
  ];
  ctx.fillText(line.join("  ·  "), 720, h + 466, 1330);
  const anchor = document.createElement("a");
  anchor.href = canvas.toDataURL("image/png");
  anchor.download = design.name.toLowerCase() + "-puzzle-stool.png";
  anchor.click();
}
