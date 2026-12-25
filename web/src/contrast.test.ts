import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("every text colour in the High contrast theme reaches WCAG AAA (7:1) on what it sits on", () => {
  const css = readFileSync(new URL("./app/tokens.css", import.meta.url), "utf8");
  const block = css.slice(css.indexOf('html[data-theme="high-contrast"] {')).split("}")[0];
  const color = (name: string) => { const m = block.match(new RegExp(`--${name}: #([0-9A-F]{6});`, "i")); assert.ok(m, name); return m[1]; };
  const light = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const pairs: [string, string[]][] = [
    ["fg", ["bg", "surface", "surface-2", "accent-soft"]], ["muted", ["bg", "surface", "surface-2"]], ["accent", ["bg", "surface", "accent-soft"]], ["accent-fg", ["accent", "accent-hover"]],
    ["panel-fg", ["panel"]], ["hybrid-fg", ["hybrid-bg"]], ["chosen-fg", ["chosen-bg", "surface"]], ["ok-fg", ["ok-bg"]], ["warn-fg", ["warn-bg", "surface"]], ["fg", ["chosen-bg"]], ["danger-fg", ["danger-bg", "bg", "surface"]],
  ];
  for (const [text, grounds] of pairs) for (const ground of grounds) {
    const [a, b] = [light(color(text)), light(color(ground))].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    assert.ok(ratio >= 7, `${text} on ${ground}: ${ratio.toFixed(2)}`);
  }
});
