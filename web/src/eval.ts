// Eval for judges: the published 40-cue set on one path, always with the bare v1 template.
import { ask, askCloudWithRetry, guessModel, type Source } from "./ai.ts";
import { fillPrompt } from "./prompt.ts";
import { isHit } from "./parse.ts";

export type Cue = { id: number; cue: string; accept: string[]; tag?: string };
export type EvalRow = { id: number; cands: string[]; hit: boolean; ms: number; source: Source | "error" };

export function summarize(rows: EvalRow[]) {
  const sorted = rows.map((r) => r.ms).sort((a, b) => a - b);
  const sources: Record<string, number> = {};
  for (const r of rows) sources[r.source] = (sources[r.source] ?? 0) + 1;
  const hits = rows.filter((r) => r.hit).length;
  return { hits, n: rows.length, top5: rows.length ? hits / rows.length : 0, medianMs: sorted[Math.floor(sorted.length / 2)] ?? 0, sources };
}

export async function runEval(path: "device" | "cloud", cues: Cue[], template: string, onRow: (r: EvalRow) => void, gapMs = path === "cloud" ? 4500 : 0): Promise<EvalRow[]> {
  const rows: EvalRow[] = [];
  for (const [i, c] of cues.entries()) {
    if (i && gapMs) await new Promise((r) => setTimeout(r, gapMs)); // free tier is ~10–15 requests/min
    const prompt = fillPrompt(template, c.cue);
    let row: EvalRow;
    try {
      const g = path === "device" ? await ask(guessModel("ONLY_ON_DEVICE"), prompt) : await askCloudWithRetry(prompt);
      row = { id: c.id, cands: g.cands, hit: isHit(g.cands, c.accept), ms: g.ms, source: g.source };
    } catch {
      row = { id: c.id, cands: [], hit: false, ms: 0, source: "error" };
    }
    rows.push(row); onRow(row);
  }
  return rows;
}
