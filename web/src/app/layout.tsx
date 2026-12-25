import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const description = "Describe a word in your own way. On-device AI guesses first, Cloud help only with your yes, and My words never leave your device.";
export const metadata: Metadata = {
  title: "Wordbridge",
  description,
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
  openGraph: { title: "Wordbridge: find the word you mean", description, type: "website" },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F1F3F8" }, { media: "(prefers-color-scheme: dark)", color: "#151821" }],
};

// Sets the saved colours and letters before anything is drawn, so a dark or high-contrast choice never flashes white.
const early = `try{var d=document.documentElement.dataset,g=function(k){return localStorage.getItem("wordbridge."+k)},t=g("theme");if(/^(alabaster|obsidian|sepia|high-contrast)$/.test(t))d.theme=t;d.font=g("font")||"atkinson"}catch(e){}`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: early }} /></head>
      <body><a className="skip" href="#app">Skip to content</a>{children}</body>
    </html>
  );
}
