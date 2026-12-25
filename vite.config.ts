import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";

// Vite's SPA fallback would serve the CAD workspace at the slashless shop URL.
function shopRoute(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((request, _response, next) => {
    request.url = request.url?.replace(/^\/puzzle-stool(?=\?|$)/, "/puzzle-stool/");
    next();
  });
}

export default defineConfig({
  plugins: [
    react(),
    { name: "puzzle-stool", configureServer: shopRoute, configurePreviewServer: shopRoute },
  ],
  build: {
    rollupOptions: {
      input: ["index.html", "puzzle-stool/index.html"],
    },
  },
});
