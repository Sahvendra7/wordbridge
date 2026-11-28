/** Model text → up to 5 clean, unique, lower-case candidates (newline list; same rules as the measured spike). */
export function parseCandidates(text: string): string[] {
  const out = text
    .split("\n")
    .map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").replace(/^["']+|[."']+$/g, "").trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(out)].slice(0, 5);
}

export function isHit(cands: string[], accept: string[]): boolean {
  return cands.some((c) => accept.some((a) => c === a.toLowerCase() || c.split(/[\s,/]+/).includes(a.toLowerCase())));
}
