// Evaluation runner: the published 40-cue set on one path, always with the bare v1 template.
import { ask, askCloudWithRetry, guessModel, type Guess, type Source } from "./ai.ts";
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

export type EvalPath = "device" | "cloud" | "escalate";
export type EvalIO = { device: (p: string) => Promise<Guess>; cloud: (p: string) => Promise<Guess> };
const liveIO: EvalIO = { device: (p) => ask(guessModel("ONLY_ON_DEVICE"), p), cloud: (p) => askCloudWithRetry(p) };

/**
 * "escalate" replays the app's own loop: on-device first; on a miss (or a device error) the person taps "Not it",
 * so the cloud is asked once with the same escalation prompt and rejected-word filter as notIt() in store.ts.
 * Its rows say where the final answer came from: on_device rows were answered privately, in_cloud rows were escalated.
 */
export async function runEval(path: EvalPath, cues: Cue[], template: string, onRow: (r: EvalRow) => void, gapMs = path === "device" ? 0 : 4500, io = liveIO): Promise<EvalRow[]> {
  const rows: EvalRow[] = [];
  let cloudCalls = 0;
  const cloud = async (p: string) => { if (cloudCalls++ && gapMs) await new Promise((r) => setTimeout(r, gapMs)); return io.cloud(p); }; // free tier is ~10–15 requests/min
  for (const c of cues) {
    const prompt = fillPrompt(template, c.cue);
    let row: EvalRow;
    try {
      let g: Guess;
      if (path === "escalate") {
        const d = await io.device(prompt).catch(() => undefined);
        if (d && isHit(d.cands, c.accept)) g = d;
        else {
          const rejected = d?.cands ?? [];
          const e = await cloud(fillPrompt(template, c.cue, { rejected }));
          g = { ...e, cands: e.cands.filter((w) => !rejected.includes(w)), ms: (d?.ms ?? 0) + e.ms };
        }
      } else g = path === "device" ? await io.device(prompt) : await cloud(prompt);
      row = { id: c.id, cands: g.cands, hit: isHit(g.cands, c.accept), ms: g.ms, source: g.source };
    } catch {
      row = { id: c.id, cands: [], hit: false, ms: 0, source: "error" };
    }
    rows.push(row); onRow(row);
  }
  return rows;
}
