import { beforeEach, describe, expect, it, vi } from "vitest";
import { brief, input, plan } from "../plan/fixtures";

const stream = vi.fn();
vi.mock("@/lib/llm/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/llm/client")>()),
  getClient: () => ({ messages: { stream }, beta: { messages: { stream: vi.fn() } } }),
}));

const { POST, maxDuration } = await import("@/app/api/pipeline/check/route");

const request = { ...input, description: "Build a racetrack system." };
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/pipeline/check", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const reply = (text: string, stop_reason = "end_turn") =>
  stream.mockReturnValueOnce({
    on: vi.fn(),
    finalMessage: async () => ({ content: [{ type: "text", text }], stop_reason, usage: { input_tokens: 2, output_tokens: 3 } }),
  });
const review = {
  verdicts: ["C1", "C2", "C3", "C5"].map((checklistId) => ({ checklistId, verdict: "covered", note: "" })),
  missingRisks: [],
};

describe("POST /api/pipeline/check", () => {
  beforeEach(() => stream.mockReset());

  it("allows the Vercel Hobby maximum duration", () => {
    expect(maxDuration).toBe(300);
  });

  it("re-validates the request, brief and plan, with 400 and a typed error", async () => {
    for (const body of ["nope", { request, brief }, { request, brief, plan: { ...plan, tasks: [{ id: "X" }] } }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ step: "check", kind: "bad_request" });
    }
    expect(stream).not.toHaveBeenCalled();
  });

  it("returns the deterministic issues, the LLM review and the usage", async () => {
    reply(JSON.stringify(review));
    const broken = structuredClone(plan);
    broken.tasks[0].assignee = "Zoe";
    const res = await post({ request, brief, plan: broken });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.issues).toContainEqual(expect.objectContaining({ severity: "error", code: "unknown-assignee" }));
    expect(body.review).toEqual(review);
    expect(body.usage).toMatchObject({ input_tokens: 2, output_tokens: 3, calls: 1 });
  });

  it("returns 502 with step and kind when the review model refuses", async () => {
    reply("", "refusal");
    const res = await post({ request, brief, plan });
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ step: "check", kind: "refusal" });
  });
});
