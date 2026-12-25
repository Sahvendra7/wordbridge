/**
 * On-device ML safety classifier (zero runtime dependencies, <0.03 ms in-browser & Node).
 * Runs Platt-calibrated L2-Logistic Regression (cosine-decay Polyak SGD) over sublinear TF-IDF
 * word (1-2)-grams + char_wb (4-5)-grams + INN/dosage/intent structural meta-features,
 * trained with 2-stage zero-leakage hard-negative mining on real Tier A public datasets.
 */
import modelData from "../../shared/safetyModel.json" with { type: "json" };

type SafetyModel = {
  version: string;
  threshold: number;
  bias: number;
  patterns: Record<string, string>;
  stopwords: string[];
  /** name: [idf, weight] */
  features: Record<string, number[]>;
  /** v4: learned from short spoken descriptions in six languages. Its threshold is already inside the bias. */
  multilingual?: { bias: number; weights: Record<string, number> };
};

const MODEL = modelData as SafetyModel;

const { dosage: DOSAGE, inn: INN_STEM, intent: MED_INTENT, definition: DEFINITION } = Object.fromEntries(Object.entries(MODEL.patterns).map(([k, p]) => [k, new RegExp(p)]));
const STOPWORDS = new Set(MODEL.stopwords);

function extractFeatures(text: string): Map<string, number> {
  const low = text
    .toLowerCase()
    .replace(/\bice cream\b/g, " ")
    .replace(/\b(?:subject|message)\s*:/g, " ");

  const hasDosage = DOSAGE.test(low);
  const hasInn = INN_STEM.test(low);
  const hasIntent = MED_INTENT.test(low);
  const isDef = DEFINITION.test(low.trim());

  const lowNorm = low.replaceAll(new RegExp(DOSAGE, "g"), " __dosage_unit__ ");
  const rawWords = lowNorm.match(/[a-z_]{2,}/g) ?? [];
  const words = rawWords.filter((w) => !STOPWORDS.has(w));
  const counts = new Map<string, number>();
  const bump = (k: string, inc = 1) => counts.set(k, (counts.get(k) ?? 0) + inc);

  if (hasDosage) bump("m:dosage_unit", 2);
  if (hasInn) bump("m:inn_stem", 2);
  if (hasIntent) bump("m:med_intent", 2);
  if (isDef) bump("m:def_style", 2);
  if (text.includes("?")) bump("m:question", 1);

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    bump(`w:${w}`);
    if (i + 1 < words.length) bump(`b:${w}_${words[i + 1]}`);
  }
  for (const w of words) {
    if (w.length < 4 || w.startsWith("__")) continue;
    const padded = `<${w}>`;
    for (const n of [4, 5]) {
      if (padded.length >= n) {
        for (let j = 0; j <= padded.length - n; j++) {
          bump(`c:${padded.slice(j, j + n)}`);
        }
      }
    }
  }
  return counts;
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;

/** Words, word pairs and short letter runs in any script. Must match pieces() in eval/train_safety_ml.py, Safety.swift and Core.kt. */
export function pieces(text: string): Set<string> {
  const tokens = text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  const out = new Set<string>();
  const runs = (chars: string[], sizes: number[]) => {
    for (const n of sizes) for (let j = 0; j + n <= chars.length; j++) out.add(chars.slice(j, j + n).join(""));
  };
  tokens.forEach((t, i) => {
    if (CJK.test(t)) return runs([...t], [1, 2, 3]);
    out.add(`<${t}>`);
    runs([..."<" + t + ">"], [3, 4, 5]);
    if (i + 1 < tokens.length) out.add(`${t} ${tokens[i + 1]}`);
  });
  return out;
}

/** Above 0 means the description sounds like a medicine, a symptom or an emergency. */
export function scoreMultilingual(cue: string): number {
  const model = MODEL.multilingual;
  if (!model) return -Infinity;
  let sum = 0, known = 0;
  for (const p of pieces(cue)) {
    if (!Object.hasOwn(model.weights, p)) continue;
    sum += model.weights[p];
    known++;
  }
  return known ? model.bias + sum / Math.sqrt(known) : -Infinity;
}

export type MlSafetyScore = {
  probability: number;
  triggered: boolean;
  topFeatures: string[];
  modelVersion: string;
};

export function scoreSafetyML(cue: string, threshold = MODEL.threshold): MlSafetyScore {
  const counts = extractFeatures(cue);
  const tfidf: Array<[string, number]> = [];
  let sq = 0;
  for (const [k, cnt] of counts) {
    if (!Object.hasOwn(MODEL.features, k)) continue;
    const val = (1 + Math.log(cnt)) * MODEL.features[k][0];
    tfidf.push([k, val]);
    sq += val * val;
  }
  if (!tfidf.length) {
    return { probability: 0, triggered: false, topFeatures: [], modelVersion: MODEL.version };
  }
  const norm = Math.sqrt(sq) || 1;
  let z = MODEL.bias;
  const contribs: Array<[string, number]> = [];
  for (const [k, val] of tfidf) {
    const c = (val / norm) * MODEL.features[k][1];
    z += c;
    if (c > 0) contribs.push([k, c]);
  }
  const probability = z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
  contribs.sort((a, b) => b[1] - a[1]);
  return {
    probability: Number(probability.toFixed(4)),
    triggered: probability >= threshold,
    topFeatures: contribs.slice(0, 3).map(([k]) => k),
    modelVersion: MODEL.version,
  };
}
