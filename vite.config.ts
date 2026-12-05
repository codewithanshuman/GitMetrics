import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import type { ViteDevServer } from "vite";
import wrapCalendar from "./api/wrap-calendar";

function serveWrapCalendar(server: Pick<ViteDevServer, "middlewares">) {
  server.middlewares.use((req, res, next) => {
    if (req.url?.split("?", 1)[0] === "/api/wrap-calendar") void wrapCalendar(req, res).catch(next);
    else next();
  });
}

// relative base, so the build works on GitHub Pages under /GitMetrics/
export default defineConfig({
  base: "./",
  plugins: [react(), {
    name: "wrap-public-calendar",
    configureServer: serveWrapCalendar,
    configurePreviewServer: serveWrapCalendar,
  }],
  worker: { format: "es" },
  server: { port: 4173 },
  preview: { port: 4173 },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 30000 }
});
