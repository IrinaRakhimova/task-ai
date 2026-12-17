import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { MODELS, STEP_BUDGET_MS } from "@/lib/llm/client";
import { callStructured, PipelineError } from "@/lib/llm/structured";

const Schema = z.object({ n: z.number().int().min(1) });

type Fake = { content: unknown[]; stop_reason: string; usage: { input_tokens: number; output_tokens: number } };
const msg = (text: string, stop_reason = "end_turn"): Fake => ({
  content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text }],
  stop_reason,
  usage: { input_tokens: 10, output_tokens: 5 },
});

function fake(...responses: Fake[]) {
  const stream = vi.fn();
  for (const r of responses) stream.mockReturnValueOnce({ finalMessage: async () => r });
  return { client: { messages: { stream } } as never, stream };
}

const base = { step: "extract" as const, schema: Schema, system: "sys", user: "usr" };

describe("callStructured", () => {
  it("returns parsed data, sums usage and sends the step's model settings", async () => {
    const { client, stream } = fake(msg('{"n":3}'));
    const result = await callStructured({ ...base, client });
    expect(result.data).toEqual({ n: 3 });
    expect(result.usage).toMatchObject({ input_tokens: 10, output_tokens: 5, calls: 1 });
    const req = stream.mock.calls[0][0];
    expect(req.model).toBe(MODELS.extract.model);
    expect(req.thinking).toEqual({ type: "adaptive" });
    expect(req.output_config.effort).toBe(MODELS.extract.effort);
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.max_tokens).toBe(MODELS.extract.maxTokens);
  });

  it("sends the zod errors back once and accepts the corrected JSON", async () => {
    const { client, stream } = fake(msg('{"n":0}'), msg('{"n":2}'));
    const result = await callStructured({ ...base, client });
    expect(result.data).toEqual({ n: 2 });
    expect(stream).toHaveBeenCalledTimes(2);
    const second = stream.mock.calls[1][0];
    expect(second.messages).toHaveLength(3);
    expect(second.messages[1].role).toBe("assistant");
    expect(JSON.stringify(second.messages[2].content)).toContain("n");
    expect(result.usage).toMatchObject({ input_tokens: 20, output_tokens: 10, calls: 2 });
  });

  it("treats invalid JSON like a zod failure", async () => {
    const { client } = fake(msg("not json"), msg('{"n":1}'));
    expect((await callStructured({ ...base, client })).data).toEqual({ n: 1 });
  });

  it("throws a typed invalid_output error when the fix-retry also fails", async () => {
    const { client, stream } = fake(msg('{"n":0}'), msg('{"n":-1}'));
    const err = await callStructured({ ...base, client }).catch((e) => e);
    expect(err).toBeInstanceOf(PipelineError);
    expect(err).toMatchObject({ step: "extract", kind: "invalid_output" });
    expect(stream).toHaveBeenCalledTimes(2);
  });

  it("throws a refusal error without retrying", async () => {
    const { client, stream } = fake(msg("", "refusal"));
    const err = await callStructured({ ...base, client }).catch((e) => e);
    expect(err).toMatchObject({ step: "extract", kind: "refusal" });
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it("retries once with double max_tokens after hitting the limit", async () => {
    const { client, stream } = fake(msg('{"n":', "max_tokens"), msg('{"n":4}'));
    const result = await callStructured({ ...base, client });
    expect(result.data).toEqual({ n: 4 });
    expect(stream.mock.calls[1][0].max_tokens).toBe(MODELS.extract.maxTokens * 2);
  });

  it("throws a max_tokens error when the doubled limit is also hit", async () => {
    const { client } = fake(msg("{", "max_tokens"), msg("{", "max_tokens"));
    const err = await callStructured({ ...base, client }).catch((e) => e);
    expect(err).toMatchObject({ step: "extract", kind: "max_tokens" });
  });

  it("uses check() issues for the fix-retry and returns any that remain", async () => {
    const check = vi.fn((d: { n: number }) => (d.n % 2 === 0 ? [] : [`n=${d.n} must be even`]));
    const { client, stream } = fake(msg('{"n":3}'), msg('{"n":5}'));
    const result = await callStructured({ ...base, client, check });
    expect(stream).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(stream.mock.calls[1][0].messages[2].content)).toContain("must be even");
    expect(result.data).toEqual({ n: 5 });
    expect(result.unresolved).toEqual(["n=5 must be even"]);
  });

  describe("time budget (the route's maxDuration is 300 s)", () => {
    afterEach(() => vi.restoreAllMocks());

    it("gives every call an abort signal and a timeout within the step budget", async () => {
      const { client, stream } = fake(msg('{"n":1}'));
      await callStructured({ ...base, client });
      const opts = stream.mock.calls[0][1];
      expect(opts.signal).toBeInstanceOf(AbortSignal);
      expect(opts.timeout).toBeGreaterThan(0);
      expect(opts.timeout).toBeLessThanOrEqual(STEP_BUDGET_MS);
      expect(STEP_BUDGET_MS).toBeLessThan(300_000);
    });

    it("shares one deadline across retries instead of a full timeout per call", async () => {
      let now = 1_000_000;
      vi.spyOn(Date, "now").mockImplementation(() => now);
      const replies = [msg("", "max_tokens"), msg('{"n":1}')];
      const stream = vi.fn((...args: unknown[]) => {
        void args;
        const reply = replies.shift()!;
        return {
          finalMessage: async () => {
            now += 100_000;
            return reply;
          },
        };
      });
      const client = { messages: { stream } } as never;
      await callStructured({ ...base, client });
      expect((stream.mock.calls[1][1] as { timeout: number }).timeout).toBe(STEP_BUDGET_MS - 100_000);
    });

    it("throws a typed timeout error instead of starting a retry after the budget is spent", async () => {
      let now = 1_000_000;
      vi.spyOn(Date, "now").mockImplementation(() => now);
      const stream = vi.fn(() => ({
        finalMessage: async () => {
          now += STEP_BUDGET_MS;
          return msg("", "max_tokens");
        },
      }));
      const err = await callStructured({ ...base, client: { messages: { stream } } as never }).catch((e) => e);
      expect(err).toBeInstanceOf(PipelineError);
      expect(err).toMatchObject({ step: "extract", kind: "timeout" });
      expect(stream).toHaveBeenCalledTimes(1);
    });

    it("turns an aborted call into a typed timeout error", async () => {
      const stream = vi.fn((_params: unknown, opts: { signal: AbortSignal }) => ({
        finalMessage: () =>
          new Promise((_, reject) => {
            opts.signal.addEventListener("abort", () => reject(new Error("Request was aborted.")));
          }),
      }));
      const err = await callStructured({ ...base, client: { messages: { stream } } as never, budgetMs: 20 }).catch((e) => e);
      expect(err).toBeInstanceOf(PipelineError);
      expect(err).toMatchObject({ step: "extract", kind: "timeout" });
    });

    it("passes other API errors through unchanged", async () => {
      const boom = new Error("overloaded");
      const stream = vi.fn(() => ({ finalMessage: async () => Promise.reject(boom) }));
      const err = await callStructured({ ...base, client: { messages: { stream } } as never }).catch((e) => e);
      expect(err).toBe(boom);
    });
  });
});

describe("Opus steps: server-side refusal fallback", () => {
  const planBase = { ...base, step: "plan" as const };
  function betaFake(...responses: unknown[]) {
    const stream = vi.fn();
    for (const r of responses) stream.mockReturnValueOnce({ finalMessage: async () => r, on: vi.fn() });
    const plain = vi.fn();
    return { client: { messages: { stream: plain }, beta: { messages: { stream } } } as never, stream, plain };
  }

  it("asks for the default fallback on the beta endpoint for plan", async () => {
    const { client, stream, plain } = betaFake(msg('{"n":1}'));
    await callStructured({ ...planBase, client });
    expect(plain).not.toHaveBeenCalled();
    const req = stream.mock.calls[0][0];
    expect(req.model).toBe(MODELS.plan.model);
    expect(req.fallbacks).toBe("default");
    expect(req.betas).toEqual(["server-side-fallback-2026-07-01"]);
  });

  it("does not ask for a fallback for Haiku steps (Haiku has none)", async () => {
    const { client, stream } = fake(msg('{"n":1}'));
    await callStructured({ ...base, client });
    expect(stream.mock.calls[0][0].fallbacks).toBeUndefined();
    expect(stream.mock.calls[0][0].betas).toBeUndefined();
  });

  it("still throws a refusal error when the fallback also declines", async () => {
    const { client } = betaFake(msg("", "refusal"));
    expect(await callStructured({ ...planBase, client }).catch((e) => e)).toMatchObject({ step: "plan", kind: "refusal" });
  });

  it("counts the tokens of every attempt, not only the model that answered", async () => {
    const served = {
      ...msg('{"n":1}'),
      usage: {
        input_tokens: 400,
        output_tokens: 200,
        iterations: [
          { type: "message", model: "claude-opus-5-5", input_tokens: 500, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
          { type: "fallback_message", model: "other", input_tokens: 400, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        ],
      },
    };
    const { client } = betaFake(served);
    const { usage } = await callStructured({ ...planBase, client });
    expect(usage).toMatchObject({ input_tokens: 900, output_tokens: 250, calls: 1 });
  });

  it("on a fix-retry, keeps the fallback block and drops thinking from before it", async () => {
    const first = {
      content: [
        { type: "thinking", thinking: "", signature: "a" },
        { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "other" }, trigger: { type: "refusal", category: null } },
        { type: "thinking", thinking: "", signature: "b" },
        { type: "text", text: '{"n":0}' },
      ],
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    };
    const { client, stream } = betaFake(first, msg('{"n":2}'));
    await callStructured({ ...planBase, client });
    const echoed = stream.mock.calls[1][0].messages[1].content.map((b: { type: string; signature?: string }) => b.signature ?? b.type);
    expect(echoed).toEqual(["fallback", "b", "text"]);
  });
});

describe("progress", () => {
  it("reports thinking, then writing with the output size so far", async () => {
    const handlers: Record<string, (delta: string, snapshot: string) => void> = {};
    const stream = vi.fn(() => ({
      on(event: string, fn: (d: string, s: string) => void) {
        handlers[event] = fn;
        return this;
      },
      finalMessage: async () => {
        handlers.thinking?.("hm", "hm");
        handlers.text?.('{"n"', '{"n"');
        handlers.text?.(":1}", '{"n":1}');
        return msg('{"n":1}');
      },
    }));
    const events: unknown[] = [];
    await callStructured({ ...base, client: { messages: { stream } } as never, onProgress: (p) => events.push(p) });
    expect(events).toEqual([
      { phase: "thinking", attempt: 1 },
      { phase: "writing", chars: 4, attempt: 1 },
      { phase: "writing", chars: 7, attempt: 1 },
    ]);
  });
});

describe("SIMULATE_LLM_FAILURE (manual testing of error paths)", () => {
  afterEach(() => {
    delete process.env.SIMULATE_LLM_FAILURE;
  });

  it("fails the named step with the named kind, without calling the API", async () => {
    process.env.SIMULATE_LLM_FAILURE = "extract:timeout";
    const { client, stream } = fake(msg('{"n":1}'));
    const err = await callStructured({ ...base, client }).catch((e) => e);
    expect(err).toBeInstanceOf(PipelineError);
    expect(err).toMatchObject({ step: "extract", kind: "timeout" });
    expect(err.message).toMatch(/simulated/i);
    expect(stream).not.toHaveBeenCalled();
  });

  it("leaves other steps alone, and accepts a list", async () => {
    process.env.SIMULATE_LLM_FAILURE = "plan:refusal,review:invalid_output";
    const { client } = fake(msg('{"n":1}'));
    expect((await callStructured({ ...base, client })).data).toEqual({ n: 1 });
  });
});

