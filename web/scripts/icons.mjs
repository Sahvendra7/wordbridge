// Builds shared/icons.json, the one icon set all three apps draw. Run `npm run icons` after changing shared/icon-names.json.
// Icons: Phosphor (MIT, https://phosphoricons.com). Each entry is [soft layer, line, solid], as paths in a 256 box
// that use only m l h v c q z, so the iPhone app can read them with a few lines of code.
import { readFileSync, writeFileSync } from "node:fs";
import svgpath from "svgpath";

const at = (p) => new URL(p, import.meta.url);
const names = JSON.parse(readFileSync(at("../../shared/icon-names.json"), "utf8"));
const paths = (name, weight) => [...readFileSync(at(`../node_modules/@phosphor-icons/core/assets/${weight}/${name}${weight === "regular" ? "" : `-${weight}`}.svg`), "utf8")
  .matchAll(/<path d="([^"]+)"( opacity="0.2")?/g)].map(([, d, soft]) => ({ soft: Boolean(soft), d: svgpath(d).unshort().unarc().rel().round(1).toString() }));

const out = Object.entries(names).map(([ours, theirs]) => {
  const soft = paths(theirs, "duotone").filter((p) => p.soft), line = paths(theirs, "regular"), solid = paths(theirs, "fill");
  const join = (list) => list.map((p) => p.d).join("");
  const entry = [join(soft), join(line), join(solid)];
  if (!entry[1] || !entry[2]) throw new Error(`No drawing for ${ours} (${theirs})`);
  return `  ${JSON.stringify(ours)}: ${JSON.stringify(entry)}`;
});
writeFileSync(at("../../shared/icons.json"), `{\n${out.join(",\n")}\n}\n`);
console.log(`${out.length} icons`);
