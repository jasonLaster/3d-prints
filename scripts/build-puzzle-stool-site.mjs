// Build only the shop for its own hostname. The workspace public directory
// contains the model catalog and must stay out of this deployment.
import { copyFile, rename, rmdir } from "node:fs/promises";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const outDir = "dist/stool";
await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  build: {
    outDir,
    rollupOptions: { input: "puzzle-stool/index.html" },
  },
});
await rename(outDir + "/puzzle-stool/index.html", outDir + "/index.html");
await rmdir(outDir + "/puzzle-stool");
for (const font of ["dmsans", "fraunces"]) {
  const license = font + "-OFL.txt";
  await copyFile("src/puzzle-stool/fonts/" + license, outDir + "/" + license);
}
