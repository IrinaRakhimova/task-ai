import { describe, expect, it, vi } from "vitest";
import { MODELS } from "@/lib/llm/client";
import { runRepair } from "@/lib/llm/repair";
import { PlanSchema } from "@/lib/schemas";
import { brief, input, plan } from "../plan/fixtures";

const request = { ...input, description: "Build a racetrack system." };

function fake(...texts: string[]) {
  const stream = vi.fn();
  for (const text of texts) {
    stream.mockReturnValueOnce({
      on: vi.fn(),
      finalMessage: async () => ({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 4, output_tokens: 6 } }),
    });
  }
  return { client: { messages: { stream: vi.fn() }, beta: { messages: { stream } } } as never, stream };
}

describe("runRepair", () => {
  it("sends the current plan and the problems, and returns the full repaired plan", async () => {
    const broken = structuredClone(plan);
    broken.tasks[0].assignee = "Zoe";
    const { client, stream } = fake(JSON.stringify(plan));
    const reasons = ["Task T1 is assigned to Zoe, who is not on the team"];
    const result = await runRepair(request, brief, broken, reasons, { client });
    expect(PlanSchema.safeParse(result.plan).success).toBe(true);
    expect(result.plan).toEqual(plan);
    const req = stream.mock.calls[0][0];
    expect(req.model).toBe(MODELS.repair.model);
    expect(req.fallbacks).toBe("default");
    const user = req.messages[0].content as string;
    expect(user).toContain(reasons[0]);
    expect(user).toContain('"assignee": "Zoe"');
    expect(user).toContain(brief.checklist[0].id);
  });

  it("makes one repair call (the fix-retry only for invalid JSON), never a loop", async () => {
    const { client, stream } = fake("not json", JSON.stringify(plan));
    await runRepair(request, brief, plan, ["x"], { client });
    expect(stream).toHaveBeenCalledTimes(2);
  });
});
