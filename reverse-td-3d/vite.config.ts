import { defineConfig } from "vite";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "*"
};

export default defineConfig({
  base: "./",
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    cors: {
      origin: "*"
    },
    headers: corsHeaders
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    strictPort: true,
    allowedHosts: true,
    cors: {
      origin: "*"
    },
    headers: corsHeaders
  },
  build: {
    target: "es2022",
    sourcemap: true,
    chunkSizeWarningLimit: 900
  }
});
