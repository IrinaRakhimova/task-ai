import { getClient } from "@/lib/llm/client";
import { streamStep } from "@/lib/llm/ndjson";
import { runRepair } from "@/lib/llm/repair";
import { readInput } from "@/lib/llm/route-input";
import { computeCapacity } from "@/lib/plan/capacity";
import { validatePlan } from "@/lib/plan/validate";
import { RepairStepInputSchema } from "@/lib/schemas";

// Vercel Hobby allows up to 300 s per function (fluid compute).
export const maxDuration = 300;

// Step 4: one repair pass, then the deterministic checks again (no second repair).
// Streams progress, then { type: "result", plan, issues, usage } (see lib/llm/ndjson.ts).
export async function POST(request: Request) {
  const input = await readInput(request, RepairStepInputSchema, "repair");
  if (!input.ok) return input.response;
  const { request: req, brief, plan, reasons } = input.data;

  return streamStep("repair", async (onProgress) => {
    const repaired = await runRepair(req, brief, plan, reasons, { client: getClient(), onProgress });
    const issues = validatePlan(repaired.plan, {
      brief,
      team: req.team,
      startDate: req.startDate,
      deadline: req.deadline,
      capacity: computeCapacity(req),
    });
    return { plan: repaired.plan, issues, usage: repaired.usage };
  });
}
