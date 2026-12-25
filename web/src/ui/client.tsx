"use client";
import dynamic from "next/dynamic";
import { Logo } from "./logo.tsx";

/** Saved words and settings live in this browser, so the app itself starts there. This is what the page shows until then. */
const Opening = () => (
  <main id="app" className="grid min-h-dvh place-items-center bg-panel text-on-panel">
    <div className="flex flex-col items-center gap-3 text-center"><span className="rounded-3xl bg-surface p-4 [&_svg]:size-12"><Logo /></span><h1>Wordbridge</h1><p className="text-lg">Find the word you mean.</p>
      <noscript>Wordbridge needs JavaScript. <a className="text-inherit" href="/privacy.html">Privacy policy</a></noscript></div>
  </main>
);
export const Client = dynamic(() => import("./app.tsx"), { ssr: false, loading: Opening });
