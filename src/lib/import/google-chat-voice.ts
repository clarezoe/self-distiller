// Pull ONE participant's own lines out of a parsed Google Chat export, for persona voice
// distillation (GitHub #15). PURE: no DB, no IO, nothing is stored. The text only ever lives
// in the request that feeds the existing voice distiller (which redacts it from the call log).

import type { ParsedGoogleChat } from "./google-chat";
import { VOICE_SAMPLES_MAX } from "@/lib/prompts/persona-voice-distiller";

export type ParticipantSamples = {
  /** The participant's messages, one per line, oldest first. */
  samples: string;
  /** Messages included (the newest that fit the size cap). */
  used: number;
  /** All messages that participant wrote in the export. */
  total: number;
  dateRange: { from?: string; to?: string };
};

export function extractParticipantSamples(
  parsed: ParsedGoogleChat,
  participantKey: string,
  maxChars: number = VOICE_SAMPLES_MAX,
): ParticipantSamples | null {
  if (!parsed.participants.some((p) => p.key === participantKey)) return null;

  const mine: Array<{ text: string; ts?: string }> = [];
  for (const conv of parsed.conversations) {
    for (const turn of conv.turns) {
      // Compare the canonical key, never the display name: two people can share a name.
      if (turn.key !== participantKey) continue;
      // One message per line: collapse inner newlines so the line count stays meaningful.
      const text = turn.text.replace(/\s*\n\s*/g, " ").trim();
      if (text) mine.push({ text, ts: turn.ts });
    }
  }
  // Oldest first when timestamps exist; the sort is stable, so untimed messages keep export order.
  mine.sort((a, b) => (a.ts && b.ts ? a.ts.localeCompare(b.ts) : 0));

  // Keep the NEWEST messages that fit: how someone writes now is the useful signal.
  const picked: typeof mine = [];
  let chars = 0;
  for (let i = mine.length - 1; i >= 0; i--) {
    const cost = mine[i].text.length + 1;
    if (chars + cost > maxChars) break;
    picked.unshift(mine[i]);
    chars += cost;
  }
  const stamps = picked.map((m) => m.ts).filter((t): t is string => !!t).sort();
  return {
    samples: picked.map((m) => m.text).join("\n"),
    used: picked.length,
    total: mine.length,
    dateRange: { from: stamps[0]?.slice(0, 10), to: stamps[stamps.length - 1]?.slice(0, 10) },
  };
}

/** One provenance line for the stored profile. No names, no emails, no message text. */
export function chatSourceLine(s: ParticipantSamples): string {
  const range = s.dateRange.from ? ` ${s.dateRange.from}..${s.dateRange.to ?? s.dateRange.from}` : "";
  return `Source: Google Chat export, ${s.used} of ${s.total} messages${range}. Raw text not stored.`;
}
