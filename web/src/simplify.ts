// Deterministic offline "Partner Says → Simple Visual Summary" for Wernicke's / receptive aphasia.
// Breaks dense spoken or written instructions into short single-idea bullets with highlighted key facts.
// 100% local, zero network calls, zero AI latency.

import tools from "../../shared/tools.json" with { type: "json" };

export type BulletIcon = "pill" | "clock" | "calendar" | "mapPin" | "alert" | "check";

export interface SimpleBullet {
  icon: BulletIcon;
  text: string;
  highlights: string[];
}

export interface SimplifiedSummary {
  bullets: SimpleBullet[];
  keyFacts: { icon: BulletIcon; label: string }[];
  truncated: boolean;
}

const RULES = tools.simplify;
const FACTS = RULES.facts.map(([icon, find]) => [icon as BulletIcon, new RegExp(find, "i")] as const);
const SENTENCES = new RegExp(RULES.sentences), CLAUSES = new RegExp(RULES.clauses, "i"), FILLERS = new RegExp(RULES.fillers, "i");

function uniqueMatches(text: string, pat: RegExp): string[] {
  const re = new RegExp(pat.source, "gi");
  const out: string[] = [];
  const seen = new Set<string>();
  const matches = text.match(re) ?? [];
  for (const m of matches) {
    const clean = m.trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

const pickIcon = (clause: string): BulletIcon => FACTS.find(([, find]) => find.test(clause))?.[0] ?? "check";

function cleanClause(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();
  // Strip leading filler conjunctions left over after splitting
  s = s.replace(FILLERS, "").trim();
  s = s.replace(/^[,;:\-–—]+\s*/, "").replace(/[,;:\-–—]+$/, "").trim();
  if (!s) return "";
  return s[0].toUpperCase() + s.slice(1);
}

/** Splits dense instructions into short, aphasia-friendly single-idea bullets with key-fact highlights. */
export function simplifyForPartner(input: string): SimplifiedSummary {
  const normalized = input.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return { bullets: [], keyFacts: [], truncated: false };

  // Split on newlines, sentence endings, semicolons, and major clause connectors.
  const primaryParts = normalized
    .split(SENTENCES)
    .map((p) => p.trim())
    .filter(Boolean);

  const clauses: string[] = [];
  const seenClauses = new Set<string>();
  const pushClause = (raw: string) => {
    const c = cleanClause(raw);
    const key = c.toLowerCase();
    if (c && !seenClauses.has(key)) {
      seenClauses.add(key);
      clauses.push(c);
    }
  };

  for (const part of primaryParts) {
    // Only split long sentences (> 11 words) on coordinating/conditional connectors
    const wordCount = part.split(/\s+/).length;
    if (wordCount > 11) {
      const sub = part.split(CLAUSES);
      for (const s of sub) pushClause(s);
    } else {
      pushClause(part);
    }
  }

  const truncated = clauses.length > 8;
  const bullets: SimpleBullet[] = clauses.slice(0, 8).map((text) => {
    const highlights = FACTS.flatMap(([, find]) => uniqueMatches(text, find));
    return {
      icon: pickIcon(text),
      text,
      highlights,
    };
  });

  // Aggregate unique top-level key facts for quick visual scanning
  const keyFacts: { icon: BulletIcon; label: string }[] = [];
  const seenFacts = new Set<string>();
  for (const [icon, pat] of FACTS) {
    for (const m of uniqueMatches(normalized, pat)) {
      const k = m.toLowerCase();
      if (!seenFacts.has(k)) {
        seenFacts.add(k);
        keyFacts.push({ icon, label: m });
      }
    }
  }

  return { bullets, keyFacts: keyFacts.slice(0, 8), truncated };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** XSS-safe HTML formatter that escapes `text` and wraps matched key-fact terms in `<mark class="simplify-hl">`. */
export function highlightSimplifyText(text: string, highlights: readonly string[]): string {
  const terms = [...new Set(highlights.map((h) => h.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (!terms.length) return escapeHtml(text);

  const re = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
  let out = "";
  let last = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out += escapeHtml(text.slice(last, idx));
    out += `<mark class="simplify-hl">${escapeHtml(m[0])}</mark>`;
    last = idx + m[0].length;
  }
  if (last < text.length) out += escapeHtml(text.slice(last));
  return out;
}
