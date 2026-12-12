import { describe, expect, it } from "vitest";
import { parseGoogleChat } from "./google-chat";
import { chatSourceLine, extractParticipantSamples } from "./google-chat-voice";

const me = { name: "Me", email: "me@x.com" };
const dave = { name: "Dave", email: "dave@x.com" };
const msg = (creator: typeof me, text: string, day: number) => ({ creator, text, created_date: `2026-01-${String(day).padStart(2, "0")}T10:00:00Z` });

const parsed = parseGoogleChat([
  { content: { messages: [msg(me, "hello there", 1), msg(dave, "yo, what's the plan??", 2), msg(dave, "second\nline", 3)] }, spaceName: "DM_1" },
  { content: { messages: [msg(dave, "ok cool", 4), msg(me, "sure", 5)] }, spaceName: "DM_2" },
]);

describe("extractParticipantSamples", () => {
  it("returns only the chosen participant's lines, oldest first", () => {
    const r = extractParticipantSamples(parsed, "email:dave@x.com")!;
    expect(r.samples).toBe("yo, what's the plan??\nsecond line\nok cool");
    expect(r.samples).not.toContain("hello there");
    expect(r).toMatchObject({ used: 3, total: 3, dateRange: { from: "2026-01-02", to: "2026-01-04" } });
  });

  it("returns null for a participant that is not in the export", () => {
    expect(extractParticipantSamples(parsed, "email:nobody@x.com")).toBeNull();
  });

  it("keeps the newest messages when over the size cap", () => {
    const r = extractParticipantSamples(parsed, "email:dave@x.com", 19)!;
    expect(r.samples).toBe("ok cool");
    expect(r.used).toBe(1);
    expect(r.total).toBe(3);
  });

  it("does not mix up two people who share a display name", () => {
    const twins = parseGoogleChat([
      { content: { messages: [{ creator: { name: "Sam", email: "a@x.com" }, text: "from a" }, { creator: { name: "Sam", email: "b@x.com" }, text: "from b" }] } },
    ]);
    expect(extractParticipantSamples(twins, "email:a@x.com")!.samples).toBe("from a");
  });
});

describe("chatSourceLine", () => {
  it("states counts and dates, never names, emails or text", () => {
    const r = extractParticipantSamples(parsed, "email:dave@x.com")!;
    const line = chatSourceLine(r);
    expect(line).toBe("Source: Google Chat export, 3 of 3 messages 2026-01-02..2026-01-04. Raw text not stored.");
    expect(line).not.toMatch(/dave|plan/i);
  });
});
