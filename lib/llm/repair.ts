// Step 4: repair. One Opus call with the plan and its problems; returns a full plan.
// The caller re-checks it and never repairs a second time.
import type Anthropic from "@anthropic-ai/sdk";
import { computeCapacity } from "@/lib/plan/capacity";
import { PlanSchema, type ExtractedBrief, type Plan, type PlanRequest } from "@/lib/schemas";
import { buildRepairUser, REPAIR_SYSTEM } from "./prompts/repair";
import { callStructured, type Progress, type Usage } from "./structured";

export async function runRepair(
  req: PlanRequest,
  brief: ExtractedBrief,
  plan: Plan,
  reasons: string[],
  { client, onProgress }: { client: Anthropic; onProgress?: (p: Progress) => void },
): Promise<{ plan: Plan; usage: Usage }> {
  const { data, usage } = await callStructured({
    client,
    step: "repair",
    schema: PlanSchema,
    system: REPAIR_SYSTEM,
    user: buildRepairUser(req, brief, computeCapacity(req), plan, reasons),
    onProgress,
  });
  return { plan: data, usage };
}
