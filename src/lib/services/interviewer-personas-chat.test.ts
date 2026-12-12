import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  persona: null as null | Record<string, unknown>,
  updates: [] as Array<Record<string, unknown>>,
  runs: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    interviewerPersona: {
      findFirst: vi.fn(async () => db.persona),
      updateMany: vi.fn(async (a: { data: Record<string, unknown> }) => {
        db.updates.push(a.data);
        return { count: 1 };
      }),
      findFirstOrThrow: vi.fn(async () => ({ ...db.persona, ...db.updates.at(-1) })),
    },
  },
}));
vi.mock("@/lib/llm", () => ({
  runAgent: vi.fn(async (args: Record<string, unknown>) => {
    db.runs.push(args);
    return { parsed: { tone: "blunt", sentence_style: "short", vocabulary_and_phrases: ["yo"], emoji_and_formatting: "none", how_they_ask_and_push: "direct", language_mix: "en", example_lines: ["yo"] } };
  }),
}));

import { distillPersonaVoiceFromChat, sourceLines } from "./interviewer-personas";

const long = (who: string) => Array.from({ length: 12 }, (_, i) => ({ creator: { name: who, email: `${who}@x.com` }, text: `message number ${i} from ${who} with some words in it written by ${who}`, created_date: `2026-02-${String(i + 1).padStart(2, "0")}T09:00:00Z` }));
const files = [{ content: { messages: [...long("dave"), ...long("me")] }, spaceName: "DM_1" }];

beforeEach(() => {
  db.updates.length = 0;
  db.runs.length = 0;
  db.persona = { id: "p1", projectId: "pr1", name: "Dave", relationship: "cofounder", description: "direct", voiceProfile: null, voiceSampleChars: 0 };
});

describe("distillPersonaVoiceFromChat", () => {
  it("sends only the chosen participant's lines to the LLM, redacted from the call log", async () => {
    await distillPersonaVoiceFromChat("pr1", "p1", files, "email:dave@x.com", "u1");
    expect(db.runs).toHaveLength(1);
    expect(db.runs[0].redactRequest).toBe(true);
    const sent = JSON.stringify(db.runs[0].messages);
    expect(sent).toContain("written by dave");
    expect(sent).not.toContain("written by me");
  });

  it("stores the profile with a provenance line and never the raw text", async () => {
    await distillPersonaVoiceFromChat("pr1", "p1", files, "email:dave@x.com", "u1");
    const saved = db.updates[0];
    expect(String(saved.voiceProfile)).toMatch(/^Tone: blunt/m);
    expect(String(saved.voiceProfile)).toMatch(/Source: Google Chat export, 12 of 12 messages 2026-02-01\.\.2026-02-12\. Raw text not stored\./);
    expect(JSON.stringify(saved)).not.toContain("message number");
    expect(Object.keys(saved).sort()).toEqual(["voiceDistilledAt", "voiceProfile", "voiceSampleChars"]);
  });

  it("keeps the participant's name and email out of the stored profile and the prompt", async () => {
    const named = [{ content: { messages: long("dave").map((m) => ({ ...m, creator: { name: "Dave Daveson", email: "dave.secret@corp.example" } })) } }];
    await distillPersonaVoiceFromChat("pr1", "p1", named, "email:dave.secret@corp.example", "u1");
    expect(JSON.stringify(db.updates[0])).not.toMatch(/Daveson|dave\.secret|corp\.example/);
    expect(JSON.stringify(db.runs[0].messages)).not.toMatch(/Daveson|dave\.secret|corp\.example/);
  });

  it("rejects a participant that is not in the export, without calling the LLM", async () => {
    await expect(distillPersonaVoiceFromChat("pr1", "p1", files, "email:ghost@x.com", "u1")).rejects.toThrow("Participant not found in the export.");
    expect(db.runs).toHaveLength(0);
    expect(db.updates).toHaveLength(0);
  });

  it("rejects a participant with too little text, without calling the LLM", async () => {
    const tiny = [{ content: { messages: [{ creator: { name: "dave", email: "dave@x.com" }, text: "hi" }] } }];
    await expect(distillPersonaVoiceFromChat("pr1", "p1", tiny, "email:dave@x.com", "u1")).rejects.toThrow(/too short/);
    expect(db.runs).toHaveLength(0);
  });

  it("add mode keeps the provenance lines of the existing profile and adds the new one", async () => {
    db.persona = { ...db.persona, voiceProfile: "Tone: old\nSource: pasted by hand earlier", voiceSampleChars: 900 };
    await distillPersonaVoiceFromChat("pr1", "p1", files, "email:dave@x.com", "u1", "add");
    const lines = sourceLines(String(db.updates[0].voiceProfile));
    expect(lines).toEqual(["Source: pasted by hand earlier", expect.stringMatching(/^Source: Google Chat export, 12 of 12/)]);
  });

  it("replace mode drops old provenance and rejects an unknown persona", async () => {
    db.persona = { ...db.persona, voiceProfile: "Tone: old\nSource: old", voiceSampleChars: 900 };
    await distillPersonaVoiceFromChat("pr1", "p1", files, "email:dave@x.com", "u1", "replace");
    expect(sourceLines(String(db.updates[0].voiceProfile))).toHaveLength(1);
    db.persona = null;
    await expect(distillPersonaVoiceFromChat("pr1", "gone", files, "email:dave@x.com", "u1")).rejects.toThrow("Persona not found");
  });
});
