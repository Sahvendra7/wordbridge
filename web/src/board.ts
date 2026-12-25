// Multi-modal offline Visual Picture & Needs Board (for Global, severe Broca's, and acute post-stroke aphasia).
// 100% offline, zero AI, zero network calls.

import type { Icon } from "./icons.ts";
import packs from "../../shared/board.json" with { type: "json" };
import tools from "../../shared/tools.json" with { type: "json" };

export type BoardPackId = "core" | "hospital" | "pharmacy" | "home" | "out";

export interface BoardTile {
  id: string;
  icon: Icon;
  urgent?: boolean;
  label: string;
  spoken: string;
  cue?: string;
}

export interface BoardPack {
  id: BoardPackId;
  label: string;
  icon: Icon;
  tiles: BoardTile[];
}

/** Shared with the phone apps, like the pain check below. */
export const BOARD_PACKS = packs as BoardPack[];

export type PainLevel = "none" | "mild" | "moderate" | "severe";

export const PAIN_LEVELS = tools.painLevels as { id: PainLevel; icon: Icon; scale: string; label: string; phrase: string }[];

export type BodyAreaId = "head" | "chest" | "stomach" | "back" | "arm" | "leg" | "throat";
/** `at`: where the mark goes on a small figure of a person, 24 wide. */
export const BODY_AREAS = tools.bodyAreas as { id: BodyAreaId; at: [number, number]; label: string; spoken: string }[];

export function getBoardPack(id: string): BoardPack {
  return BOARD_PACKS.find((p) => p.id === id) ?? BOARD_PACKS[0];
}

/** Builds a clear, clinician-ready spoken sentence from visual pain level and optional body area. */
export function formatPainStatement(level: PainLevel, area?: BodyAreaId | ""): string {
  const lv = PAIN_LEVELS.find((p) => p.id === level);
  if (!lv) return "";
  if (level === "none") return "I have no pain right now.";
  const body = BODY_AREAS.find((b) => b.id === area);
  if (!body) return `I have ${lv.phrase} right now.`;
  return `I have ${lv.phrase} in my ${body.spoken}.`;
}
