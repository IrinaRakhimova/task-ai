import { beforeEach, describe, expect, it, vi } from "vitest";

const stream = vi.fn();
vi.mock("@/lib/llm/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/llm/client")>()),
  getClient: () => ({ messages: { stream } }),
}));

const { POST, maxDuration } = await import("@/app/api/pipeline/extract/route");

const valid = {
  description: "The server must use Socket.IO.",
  team: [{ name: "Ana", skills: [], hoursPerWeek: 10 }],
  startDate: "2027-01-11",
  deadline: "2027-03-01",
};
const output = {
  title: "T",
  summary: "S",
  requirements: [{ text: "Socket.IO", quote: "must use Socket.IO", kind: "technical", mandatory: true }],
  checklist: [],
  constraints: [],
  openQuestions: [],
};
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/pipeline/extract", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const reply = (text: string, stop_reason = "end_turn") =>
  stream.mockReturnValueOnce({ finalMessage: async () => ({ content: [{ type: "text", text }], stop_reason, usage: { input_tokens: 1, output_tokens: 1 } }) });

describe("POST /api/pipeline/extract", () => {
  beforeEach(() => stream.mockReset());

  it("allows the Vercel Hobby maximum duration", () => {
    expect(maxDuration).toBe(300);
  });

  it("rejects an invalid request with 400 and a typed error", async () => {
    const res = await post({ ...valid, team: [] });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ step: "extract", kind: "bad_request" });
    expect(stream).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON body with 400", async () => {
    expect((await post("nope")).status).toBe(400);
  });

  it("returns the extracted brief with ids, warnings and usage", async () => {
    reply(JSON.stringify(output));
    const res = await post(valid);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.brief.requirements[0].id).toBe("R1");
    expect(body.warnings).toEqual([]);
    expect(body.usage.calls).toBe(1);
  });

  it("returns 502 with step and kind when the model refuses", async () => {
    reply("", "refusal");
    const res = await post(valid);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ step: "extract", kind: "refusal" });
  });

  it("rejects a body over the size limit with 413 and a typed error, before parsing", async () => {
    const res = await post({ ...valid, description: "x".repeat(300_000) });
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ step: "extract", kind: "too_large" });
    expect(stream).not.toHaveBeenCalled();
  });
});
