// The one icon set all three apps draw (shared/icons.json, built by scripts/icons.mjs from Phosphor).
import drawings from "../../shared/icons.json" with { type: "json" };

export type Icon = keyof typeof drawings;
/** `regular` for buttons and lines of text, `duotone` for large pictures, `fill` for what is chosen or urgent. */
export type IconWeight = "regular" | "duotone" | "fill";

export const isIcon = (name: string): name is Icon => Object.hasOwn(drawings, name);

export const icon = (name: Icon, weight: IconWeight = "regular"): string => {
  const [soft, line, solid] = drawings[name];
  return `<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">${weight === "duotone" ? `<path d="${soft}" opacity="0.2"/>` : ""}<path d="${weight === "fill" ? solid : line}"/></svg>`;
};
