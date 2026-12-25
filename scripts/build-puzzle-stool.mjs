// Standalone review copy. Keep the main Vite build code-split for the web.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "vite";
import react from "@vitejs/plugin-react";

const { output } = await build({
  configFile: false,
  plugins: [react()],
  publicDir: false,
  build: {
    write: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: "src/puzzle-stool/main.tsx",
      output: { inlineDynamicImports: true, format: "iife" },
    },
  },
});
const js = output.find((asset) => asset.type === "chunk" && asset.isEntry);
const css = output.find((asset) => asset.fileName.endsWith(".css"));
if (!js || !css || output.length !== 2)
  throw new Error("Expected one script and one stylesheet with embedded assets");
const source = await readFile("puzzle-stool/index.html", "utf8");
const notices = await Promise.all(
  ["dmsans", "fraunces"].map((font) => readFile("src/puzzle-stool/fonts/" + font + "-OFL.txt", "utf8")),
);
const html = source
  .replace("</head>", () => "<style>" + css.source + "</style>\n</head>")
  .replace(
    /<script type="module"[^>]+><\/script>/,
    () =>
      '<script type="text/plain" id="font-licenses">' +
      notices.join("\n") +
      "</script>\n" +
      "<script>" +
      js.code.replaceAll("</script", "<\\/script") +
      "</script>",
  );
await mkdir("dist", { recursive: true });
await writeFile("dist/little-joinery.html", html);
console.log("Offline shop written to dist/little-joinery.html");
