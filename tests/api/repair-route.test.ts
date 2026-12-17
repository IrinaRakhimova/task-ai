import { beforeEach, describe, expect, it, vi } from "vitest";
import { brief, input, plan } from "../plan/fixtures";

const stream = vi.fn();
vi.mock("@/lib/llm/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/llm/client")>()),
  getClient: () => ({ messages: { stream: vi.fn() }, beta: { messages: { stream } } }),
}));

const { POST, maxDuration } = await import("@/app/api/pipeline/repair/route");

const request = { ...input, description: "Build a racetrack system." };
const reasons = ["Task T1 is assigned to Zoe"];
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/pipeline/repair", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

function reply(text: string, stop_reason = "end_turn") {
  stream.mockImplementationOnce(() => {
    const handlers: Record<string, (d: string, s: string) => void> = {};
    return {
      on(event: string, fn: (d: string, s: string) => void) {
        handlers[event] = fn;
        return this;
      },
      finalMessage: async () => {
        handlers.text?.(text, text);
        return { content: [{ type: "text", text }], stop_reason, usage: { input_tokens: 5, output_tokens: 7 } };
      },
    };
  });
}
const events = async (res: Response) =>
  (await res.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));

describe("POST /api/pipeline/repair", () => {
  beforeEach(() => stream.mockReset());

  it("allows the Vercel Hobby maximum duration", () => {
    expect(maxDuration).toBe(300);
  });

  it("rejects bad input with 400, including a repair with no reasons (it runs only when needed)", async () => {
    for (const body of ["nope", { request, brief, reasons }, { request, brief, plan, reasons: [] }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ step: "repair", kind: "bad_request" });
    }
    expect(stream).not.toHaveBeenCalled();
  });

  it("streams progress, then the repaired plan with its re-validated issues", async () => {
    const repaired = structuredClone(plan);
    reply(JSON.stringify(repaired));
    const broken = structuredClone(plan);
    broken.tasks[0].assignee = "Zoe";
    const res = await post({ request, brief, plan: broken, reasons });
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const all = await events(res);
    expect(all.some((e) => e.type === "progress")).toBe(true);
    const last = all.at(-1);
    expect(last).toMatchObject({ type: "result", plan: repaired, usage: { calls: 1 } });
    expect(last.issues.filter((i: { severity: string }) => i.severity === "error")).toEqual([]);
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it("ends with a typed error event when the model refuses", async () => {
    reply("", "refusal");
    const all = await events(await post({ request, brief, plan, reasons }));
    expect(all.at(-1)).toMatchObject({ type: "error", step: "repair", kind: "refusal" });
  });
});
