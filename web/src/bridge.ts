// The Wordbridge picture: planks laid across a gap. A dashed plank is a word still to find, an amber one is a word that was said,
// and a blue one with a prop under it is a word that needed some help.
export type Plank = "said" | "helped" | "gap";

/** Where the deck meets the two banks, in the 480-wide drawing. */
export const DECK = { left: 60, right: 420, y: 118, thick: 17 };

export type DeckPlank = { outline: string; line: string; x: number; y: number; angle: number; width: number };

const f = (n: number) => n.toFixed(1);

/**
 * Cuts one arch into planks that follow its curve. Fewer planks make a flatter arch, and one plank lies flat, so the deck always
 * meets the banks. The plank at `wide` is longer, to leave room for a word.
 */
export function deck(n: number, wide = -1): { planks: DeckPlank[]; joints: { x: number; y: number }[]; beam: string } {
  const { left, right, y: base, thick } = DECK, span = right - left;
  const height = 14 * Math.min(4, Math.max(0, n - 1));
  const y = (x: number) => { const t = (x - left) / span; return base - 4 * height * t * (1 - t); };
  const slope = (x: number) => (-4 * height * (1 - 2 * ((x - left) / span))) / span;
  /** The exact stretch of the arch between two points, moved down by `by`. */
  const curve = (a: number, b: number, by = 0, move = "M") => {
    const mid = (a + b) / 2;
    return `${move}${f(a)} ${f(y(a) + by)}Q${f(mid)} ${f(y(a) + slope(a) * (mid - a) + by)} ${f(b)} ${f(y(b) + by)}`;
  };
  const weights = Array.from({ length: n }, (_, i) => (i === wide ? 2.2 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  const ends = [left];
  for (const w of weights) ends.push(ends[ends.length - 1] + (span * w) / total);
  const planks = weights.map((_, i) => {
    const a = ends[i] + 2.5, b = ends[i + 1] - 2.5, x = (a + b) / 2;
    return {
      outline: `${curve(a, b, -thick / 2)}${curve(b, a, thick / 2, "L")}Z`,
      line: curve(a, b),
      x, y: y(x), angle: (Math.atan(slope(x)) * 180) / Math.PI, width: b - a,
    };
  });
  return { planks, joints: ends.map((x) => ({ x, y: y(x) })), beam: curve(left - 8, right + 8, thick / 2 + 5) };
}
