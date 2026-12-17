// Step 2: plan. Opus turns the extracted brief into milestones and tasks.
// Code computes the capacity; validation (step 3) and repair come later.
import type Anthropic from "@anthropic-ai/sdk";
import { computeCapacity } from "@/lib/plan/capacity";
import { PlanSchema, type ExtractedBrief, type Plan, type PlanRequest } from "@/lib/schemas";
import { buildPlanUser, PLAN_SYSTEM } from "./prompts/plan";
import { callStructured, type Progress, type Usage } from "./structured";

export async function runPlan(
  req: PlanRequest,
  brief: ExtractedBrief,
  { client, onProgress }: { client: Anthropic; onProgress?: (p: Progress) => void },
): Promise<{ plan: Plan; usage: Usage }> {
  const { data, usage } = await callStructured({
    client,
    step: "plan",
    schema: PlanSchema,
    system: PLAN_SYSTEM,
    user: buildPlanUser(req, brief, computeCapacity(req)),
    onProgress,
  });
  return { plan: data, usage };
}
