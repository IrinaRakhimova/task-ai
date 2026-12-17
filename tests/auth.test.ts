import { describe, expect, it } from "vitest";
import { MIN_SECRET_LENGTH, passwordMatches, signSession, verifySession } from "@/lib/auth";

const SECRET = "test-secret-at-least-32-characters-long";
const PW = "correct horse";
const NOW = 1_700_000_000_000;

describe("session cookie", () => {
  it("accepts a freshly signed token", async () => {
    const token = await signSession(SECRET, PW, NOW + 60_000);
    expect(await verifySession(SECRET, PW, token, NOW)).toBe(true);
  });

  it("rejects an expired token", async () => {
    const token = await signSession(SECRET, PW, NOW - 1);
    expect(await verifySession(SECRET, PW, token, NOW)).toBe(false);
  });

  it("rejects a tampered expiry", async () => {
    const token = await signSession(SECRET, PW, NOW + 60_000);
    const [, sig] = token.split(".");
    const forged = `${NOW + 999_999_999}.${sig}`;
    expect(await verifySession(SECRET, PW, forged, NOW)).toBe(false);
  });

  it("rejects a tampered signature", async () => {
    const token = await signSession(SECRET, PW, NOW + 60_000);
    const bad = token.slice(0, -2) + (token.endsWith("AA") ? "BB" : "AA");
    expect(await verifySession(SECRET, PW, bad, NOW)).toBe(false);
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signSession("another-secret-another-secret-123456", PW, NOW + 60_000);
    expect(await verifySession(SECRET, PW, token, NOW)).toBe(false);
  });

  it("rejects garbage and empty values", async () => {
    for (const t of ["", "abc", "a.b.c", ".", "123.", ".sig", undefined]) {
      expect(await verifySession(SECRET, PW, t, NOW)).toBe(false);
    }
  });
});

describe("password binding", () => {
  it("invalidates sessions when the password changes", async () => {
    const token = await signSession(SECRET, PW, NOW + 60_000);
    expect(await verifySession(SECRET, "new password", token, NOW)).toBe(false);
  });
  it("rejects when no password is configured", async () => {
    const token = await signSession(SECRET, PW, NOW + 60_000);
    expect(await verifySession(SECRET, "", token, NOW)).toBe(false);
    expect(await verifySession(SECRET, undefined, token, NOW)).toBe(false);
  });
  it("does not put the password in the token", async () => {
    const token = await signSession(SECRET, PW, NOW + 60_000);
    expect(token).not.toContain(PW);
  });
});

describe("secret strength", () => {
  const weak = "a".repeat(MIN_SECRET_LENGTH - 1);
  it("requires at least 32 characters", () => {
    expect(MIN_SECRET_LENGTH).toBe(32);
  });
  it("refuses to sign with a weak secret", async () => {
    await expect(signSession(weak, PW, NOW + 60_000)).rejects.toThrow();
  });
  it("never verifies against a weak secret", async () => {
    const token = await signSession(SECRET, PW, NOW + 60_000);
    expect(await verifySession(weak, PW, token, NOW)).toBe(false);
  });
});

describe("passwordMatches", () => {
  it("matches only the exact password", async () => {
    expect(await passwordMatches("hunter2", "hunter2")).toBe(true);
    expect(await passwordMatches("hunter3", "hunter2")).toBe(false);
    expect(await passwordMatches("", "hunter2")).toBe(false);
    expect(await passwordMatches("hunter2 ", "hunter2")).toBe(false);
  });
});
