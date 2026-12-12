import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ logs: [] as Array<{ data: Record<string, unknown> }> }));

vi.mock("@/lib/db", () => ({
  prisma: {
    llmSettings: { findUnique: vi.fn(async () => null) },
    credential: { findUnique: vi.fn(async () => ({ secret: "enc", baseUrl: null })) },
    llmCallLog: { create: vi.fn(async (a: { data: Record<string, unknown> }) => { db.logs.push(a); return {}; }) },
  },
}));
vi.mock("@/lib/crypto", () => ({ decryptSecret: () => "k" }));
vi.mock("./resolve", () => ({
  getAdapter: () => ({ complete: async () => ({ text: "{}", parsed: { tone: "t" }, raw: { ok: true } }) }),
  resolveProviderModel: () => ({ provider: "openai_compatible", model: "m" }),
}));

import { runAgent } from "./index";

const SECRET_LINE = "dave.secret@corp.example said: ship it tonight";

beforeEach(() => { db.logs.length = 0; });

describe("runAgent redactRequest", () => {
  it("keeps raw message text out of the call log request", async () => {
    await runAgent({
      userId: "u1",
      projectId: "p1",
      agentRole: "persona_voice_distiller",
      messages: [{ role: "user", content: SECRET_LINE }],
      schema: { name: "persona_voice", schema: { type: "object" } },
      redactRequest: true,
    });
    expect(db.logs).toHaveLength(1);
    const request = JSON.stringify(db.logs[0].data.request);
    expect(request).toBe(JSON.stringify({ messages: "[redacted]", schema: "persona_voice" }));
    expect(request).not.toMatch(/dave|corp\.example|ship it/);
  });

  it("without the flag the request IS logged (so the redaction test above is meaningful)", async () => {
    await runAgent({ userId: "u1", agentRole: "persona_voice_distiller", messages: [{ role: "user", content: SECRET_LINE }] });
    expect(JSON.stringify(db.logs[0].data.request)).toContain("ship it tonight");
  });
});
