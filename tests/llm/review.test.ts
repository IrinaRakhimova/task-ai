import { describe, expect, it, vi } from "vitest";
import { MODELS } from "@/lib/llm/client";
import { buildReviewUser } from "@/lib/llm/prompts/review";
import { runReview } from "@/lib/llm/review";
import { brief, plan } from "../plan/fixtures";

const verdicts = (ids: string[]) => ({
  verdicts: ids.map((checklistId) => ({ checklistId, verdict: "covered", note: "ok" })),
  missingRisks: ["No time set aside for the reviewer's demo"],
});

function fake(...outputs: unknown[]) {
  const stream = vi.fn();
  for (const o of outputs) {
    stream.mockReturnValueOnce({
      on: vi.fn(),
      finalMessage: async () => ({ content: [{ type: "text", text: JSON.stringify(o) }], stop_reason: "end_turn", usage: { input_tokens: 3, output_tokens: 2 } }),
    });
  }
  return { client: { messages: { stream }, beta: { messages: { stream: vi.fn() } } } as never, stream };
}

describe("runReview", () => {
  it("returns one verdict per actionable checklist item, using the review model", async () => {
    const { client, stream } = fake(verdicts(["C1", "C2", "C3", "C5"]));
    const { review, usage } = await runReview(brief, plan, { client });
    expect(review.verdicts.map((v) => v.checklistId)).toEqual(["C1", "C2", "C3", "C5"]);
    expect(review.missingRisks).toHaveLength(1);
    expect(usage.calls).toBe(1);
    expect(stream.mock.calls[0][0].model).toBe(MODELS.review.model);
    expect(stream.mock.calls[0][0].fallbacks).toBeUndefined();
  });

  it("asks for a fix when a verdict is missing or names an unknown or non-actionable item", async () => {
    const { client, stream } = fake(verdicts(["C1", "C2", "C4", "C9"]), verdicts(["C1", "C2", "C3", "C5"]));
    await runReview(brief, plan, { client });
    expect(stream).toHaveBeenCalledTimes(2);
    const fix = JSON.stringify(stream.mock.calls[1][0].messages[2].content);
    for (const id of ["C3", "C5", "C4", "C9"]) expect(fix).toContain(id);
  });

  it("keeps only verdicts for actionable items, and no duplicates, if the fix still has them", async () => {
    const bad = { ...verdicts(["C1", "C2", "C3", "C5", "C4"]), verdicts: [...verdicts(["C1", "C2", "C3", "C5", "C4"]).verdicts, { checklistId: "C1", verdict: "missing", note: "dup" }] };
    const { client } = fake(bad, bad);
    const { review } = await runReview(brief, plan, { client });
    expect(review.verdicts.map((v) => v.checklistId)).toEqual(["C1", "C2", "C3", "C5"]);
  });
});

describe("buildReviewUser", () => {
  it("sends each actionable item with the tasks that claim to cover it, and skips non-actionable ones", () => {
    const user = buildReviewUser(brief, plan);
    const t2 = plan.tasks.find((t) => t.id === "T2")!;
    expect(user).toContain("C1");
    expect(user).toContain(t2.title);
    expect(user).toContain(t2.description);
    expect(user).not.toContain("Reviewer clones the repository");
  });

  it("marks items the plan deferred, with the plan's reason", () => {
    const p = { ...plan, deferred: [{ checklistId: "C5", reason: "No time left for sorting" }] };
    const user = buildReviewUser(brief, p);
    expect(user).toContain("No time left for sorting");
  });
});
