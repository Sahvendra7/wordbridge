import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// A static export: Firebase Hosting serves plain files, and its rewrite sends /judge and the other paths to index.html.
export default function config(phase: string): NextConfig {
  const base: NextConfig = {
    turbopack: { root: new URL("..", import.meta.url).pathname.replaceAll("%20", " ") }, // ../shared and ../eval hold the prompts and test cues
    devIndicators: false,
  };
  return phase === PHASE_DEVELOPMENT_SERVER
    ? { ...base, rewrites: async () => [{ source: "/:screen(judge|demo|card|emergency|partner|board|practice|message)", destination: "/" }] }
    : { ...base, output: "export", distDir: process.env.WB_OUT || ".next" };
}
