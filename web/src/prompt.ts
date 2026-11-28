export type Category = "thing" | "person" | "place" | "food" | "action" | "feeling" | "medicine";

/** The measured v1 template (shared/prompt.txt) with optional lines appended. The eval always passes no opts. */
export function fillPrompt(template: string, cue: string, opts: { myWords?: string[]; rejected?: string[] } = {}): string {
  let p = template.replace("{cue}", cue);
  if (opts.myWords?.length) p += `\nWords this person often needs: ${opts.myWords.join(", ")}.`;
  if (opts.rejected?.length) p += `\nThey already rejected: ${opts.rejected.join(", ")}. Do not suggest these again.`;
  return p;
}

export function composeCue(p: { text: string; category?: Category; firstLetter?: string }): string {
  const parts = [p.text.trim()];
  if (p.category) parts.push(`(it's a ${p.category})`);
  if (p.firstLetter) parts.push(`(starts with "${p.firstLetter.toUpperCase()}")`);
  return parts.filter(Boolean).join(" ");
}
