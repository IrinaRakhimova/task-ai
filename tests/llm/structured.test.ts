import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { MODELS } from "@/lib/llm/client";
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
});
