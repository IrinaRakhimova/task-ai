import { describe, expect, it } from "vitest";
import { adviceFor } from "@/app/components/PlanRunner/step-errors";

describe("adviceFor", () => {
  it("has specific advice for every failure kind the routes send", () => {
    const kinds = ["refusal", "max_tokens", "invalid_output", "timeout", "rate_limited", "overloaded", "auth", "api", "bad_request", "too_large", "internal", "network", "http"];
    const seen = new Set<string>();
    for (const kind of kinds) {
      const advice = adviceFor(kind);
      expect(advice.length, kind).toBeGreaterThan(10);
      seen.add(advice);
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  it("points at the brief for a refusal and at the server setup for auth", () => {
    expect(adviceFor("refusal")).toMatch(/brief/i);
    expect(adviceFor("auth")).toMatch(/ANTHROPIC_API_KEY/);
  });

  it("falls back to a general hint for an unknown kind", () => {
    expect(adviceFor("something-new")).toMatch(/retry/i);
  });
});
