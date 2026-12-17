import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toStepError } from "@/lib/llm/errors";
import { PipelineError } from "@/lib/llm/structured";

const apiError = (status: number) => Anthropic.APIError.generate(status, { error: { type: "x", message: "secret detail" } }, "secret detail", new Headers());

describe("toStepError", () => {
  afterEach(() => vi.restoreAllMocks());
  const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

  it("keeps a pipeline error's kind and message", () => {
    expect(toStepError("plan", new PipelineError("plan", "timeout", "Too slow."))).toEqual({
      status: 502,
      error: { step: "plan", kind: "timeout", message: "Too slow." },
    });
  });

  it("names rate limits, overload and a bad API key, without passing the raw error on", () => {
    quiet();
    expect(toStepError("plan", apiError(429)).error.kind).toBe("rate_limited");
    expect(toStepError("plan", apiError(529)).error.kind).toBe("overloaded");
    expect(toStepError("plan", apiError(503)).error.kind).toBe("overloaded");
    expect(toStepError("plan", apiError(401)).error.kind).toBe("auth");
    expect(toStepError("plan", apiError(400)).error.kind).toBe("api");
    for (const s of [429, 529, 401, 400]) expect(toStepError("plan", apiError(s)).error.message).not.toContain("secret detail");
  });

  it("treats anything else as internal", () => {
    quiet();
    expect(toStepError("check", new Error("boom"))).toMatchObject({ status: 500, error: { kind: "internal" } });
  });
});
