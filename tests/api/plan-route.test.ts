import { beforeEach, describe, expect, it, vi } from "vitest";
import { brief, input, plan } from "../plan/fixtures";

const stream = vi.fn();
vi.mock("@/lib/llm/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/llm/client")>()),
  getClient: () => ({ messages: { stream: vi.fn() }, beta: { messages: { stream } } }),
}));

const { POST, maxDuration } = await import("@/app/api/pipeline/plan/route");

const request = { ...input, description: "Build a racetrack system." };
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/pipeline/plan", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

// A fake SDK stream that fires progress handlers before it resolves.
function reply(text: string, stop_reason = "end_turn") {
  stream.mockImplementationOnce(() => {
    const handlers: Record<string, (d: string, s: string) => void> = {};
    return {
      on(event: string, fn: (d: string, s: string) => void) {
        handlers[event] = fn;
        return this;
      },
      finalMessage: async () => {
        handlers.thinking?.("…", "…");
        handlers.text?.(text, text);
        return { content: [{ type: "text", text }], stop_reason, usage: { input_tokens: 5, output_tokens: 7 } };
      },
    };
  });
}

async function events(res: Response) {
  const text = await res.text();
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

describe("POST /api/pipeline/plan", () => {
  beforeEach(() => stream.mockReset());

  it("allows the Vercel Hobby maximum duration", () => {
    expect(maxDuration).toBe(300);
  });

  it("rejects a non-JSON body with 400", async () => {
    expect((await post("nope")).status).toBe(400);
  });

  it("re-validates the request and the brief, with 400 and a typed error", async () => {
    for (const body of [{ request: { ...request, team: [] }, brief }, { request, brief: { ...brief, checklist: [{ id: "X" }] } }, { request }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ step: "plan", kind: "bad_request" });
    }
    expect(stream).not.toHaveBeenCalled();
  });

  it("streams progress events, then the plan and its usage", async () => {
    reply(JSON.stringify(plan));
    const res = await post({ request, brief });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const all = await events(res);
    const last = all.at(-1);
    expect(all.slice(0, -1).every((e) => e.type === "progress")).toBe(true);
    expect(all.some((e) => e.type === "progress" && e.phase === "thinking")).toBe(true);
    expect(last).toMatchObject({ type: "result", plan, usage: { input_tokens: 5, output_tokens: 7, calls: 1 } });
  });

  it("ends the stream with a typed error event when the model refuses", async () => {
    reply("", "refusal");
    const all = await events(await post({ request, brief }));
    expect(all.at(-1)).toMatchObject({ type: "error", step: "plan", kind: "refusal" });
  });

  it("reports an API failure as a typed error event, not a broken stream", async () => {
    stream.mockImplementationOnce(() => ({ on() { return this; }, finalMessage: async () => Promise.reject(new Error("socket hang up")) }));
    const all = await events(await post({ request, brief }));
    expect(all.at(-1)).toMatchObject({ type: "error", step: "plan" });
    expect(JSON.stringify(all)).not.toContain("socket hang up");
  });
});
