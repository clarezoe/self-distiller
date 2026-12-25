import { describe, expect, it } from "vitest";
import {
  isAllowedEmail,
  isSignInAllowed,
  parseAllowlist,
} from "@/lib/allowlist";

describe("parseAllowlist", () => {
  it("is empty when env is undefined or empty", () => {
    expect(parseAllowlist(undefined)).toEqual([]);
    expect(parseAllowlist("")).toEqual([]);
  });

  it("splits, trims, and lowercases", () => {
    expect(parseAllowlist(" A@X.com , B@Y.com ")).toEqual(["a@x.com", "b@y.com"]);
  });

  it("drops empty entries", () => {
    expect(parseAllowlist("a@x.com,,")).toEqual(["a@x.com"]);
  });
});

describe("isAllowedEmail", () => {
  const allow = "alice@example.com, owner@distill.me";

  it("allows a listed email case-insensitively", () => {
    expect(isAllowedEmail("alice@example.com", allow)).toBe(true);
    expect(isAllowedEmail("Alice@Example.com", allow)).toBe(true);
    expect(isAllowedEmail("  owner@distill.me  ", allow)).toBe(true);
  });

  it("rejects an unlisted email", () => {
    expect(isAllowedEmail("intruder@evil.com", allow)).toBe(false);
  });

  it("rejects falsy / empty emails", () => {
    expect(isAllowedEmail(null, allow)).toBe(false);
    expect(isAllowedEmail(undefined, allow)).toBe(false);
    expect(isAllowedEmail("", allow)).toBe(false);
    expect(isAllowedEmail("   ", allow)).toBe(false);
  });

  it("allows nobody when env is unset or empty", () => {
    expect(isAllowedEmail("alice@example.com", "")).toBe(false);
    expect(isAllowedEmail("someone@else.com", undefined)).toBe(false);
  });
});

describe("isSignInAllowed", () => {
  const bootstrapEnv = "owner@distill.me";

  it("allows an existing user (already a member)", () => {
    expect(
      isSignInAllowed("member@x.com", { isUser: true, isInvited: false, bootstrapEnv }),
    ).toBe(true);
  });

  it("allows an open-invited email that is not yet a user", () => {
    expect(
      isSignInAllowed("invited@x.com", { isUser: false, isInvited: true, bootstrapEnv }),
    ).toBe(true);
  });

  it("allows the bootstrap allowlist email (first owner, no invite/user yet)", () => {
    expect(
      isSignInAllowed("owner@distill.me", { isUser: false, isInvited: false, bootstrapEnv }),
    ).toBe(true);
  });

  it("rejects an email that is neither user, invited, nor bootstrap", () => {
    expect(
      isSignInAllowed("intruder@evil.com", { isUser: false, isInvited: false, bootstrapEnv }),
    ).toBe(false);
  });

  it("rejects falsy / empty emails regardless of flags", () => {
    expect(isSignInAllowed(null, { isUser: true, isInvited: true, bootstrapEnv })).toBe(false);
    expect(isSignInAllowed("", { isUser: true, isInvited: true, bootstrapEnv })).toBe(false);
    expect(isSignInAllowed("   ", { isUser: true, isInvited: true, bootstrapEnv })).toBe(false);
  });
});
