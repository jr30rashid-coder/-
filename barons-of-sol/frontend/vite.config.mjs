import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [svelte()],
  // Tests mount Svelte components, so they must resolve the browser build.
  resolve: {
    conditions: ["browser"],
  },
  // The app lives in src/game so `dist/index.html` is the entry: a phone
  // opens the site root, not a nested path.
  root: path.resolve(frontendRoot, "src/game"),
  // Keep Vite's cache beside the app's dependencies, not inside src/.
  cacheDir: path.resolve(frontendRoot, "node_modules/.vite"),
  publicDir: path.resolve(frontendRoot, "public"),
  build: {
    outDir: path.resolve(frontendRoot, "dist"),
    emptyOutDir: true,
  },
  server: {
    // Arena previews and phone-on-the-same-wifi testing both need this.
    host: "0.0.0.0",
    allowedHosts: true,
    // board.ts imports backend/data/board.json, one directory above this app.
    fs: {
      allow: [path.resolve(frontendRoot, "..")],
    },
    proxy: {
      // Local dev: `python -m dev.serve` runs the API on 127.0.0.1:8000.
      "/api": "http://127.0.0.1:8000",
    },
  },
  preview: {
    host: "0.0.0.0",
    allowedHosts: true,
  },
  test: {
    // The app root is src/game; the suites stay in frontend/tests.
    root: frontendRoot,
    include: ["tests/**/*.test.ts"],
    environment: "jsdom",
  },
});
