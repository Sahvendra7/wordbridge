import { defineConfig } from "vite";

// The app reads ../shared/prompt.txt and ../eval/cues-v1.json, so the dev server may serve the repo root.
export default defineConfig({
  server: { fs: { allow: [".."] } },
  build: { target: "esnext" },
});
