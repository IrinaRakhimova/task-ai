import type { Capacity } from "@/lib/plan/capacity";
import type { ExtractedBrief, Plan, PlanRequest } from "@/lib/schemas";
import { PLAN_SYSTEM, planInput } from "./plan";

export const REPAIR_SYSTEM = `${PLAN_SYSTEM}

This time you get a plan that has already been made, plus a list of problems found in it by automatic checks and by a reviewer. Return the complete corrected plan. Fix every listed problem, for example by adding or extending tasks, fixing ids, dates or assignees, or moving hours between people. Keep everything that is already correct, including ids where possible, so the plan does not change more than it has to.`;

export function buildRepairUser(
  req: Pick<PlanRequest, "team" | "startDate" | "deadline" | "notes">,
  brief: ExtractedBrief,
  capacity: Capacity,
  plan: Plan,
  reasons: string[],
): string {
  const input = { ...planInput(req, brief, capacity), currentPlan: plan, problems: reasons };
  return `Repair this plan. Input:\n${JSON.stringify(input, null, 1)}`;
}
