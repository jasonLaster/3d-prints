import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Loaded on demand. Without this, the dev server reloads the page the first
  // time someone opens the photo renderer.
  // Audits write HTML reports here. Without this, each one reloads every open page.
  server: { watch: { ignored: ["**/artifacts/**"] } },
  optimizeDeps: { include: ["three-gpu-pathtracer"] },
});
