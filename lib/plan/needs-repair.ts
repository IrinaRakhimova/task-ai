// When to repair (PLAN.md step 4): any validate error, or a mandatory actionable
// checklist item the review marks partial or missing. Pure; safe for the client.
import type { Issue } from "@/lib/plan/validate";
import { MAX_REPAIR_REASON_CHARS, MAX_REPAIR_REASONS, type ExtractedBrief, type Plan, type Review } from "@/lib/schemas";

// The problems to send to repair, as plain sentences. Empty means no repair.
// The result always fits what the repair route accepts: no duplicates, each
// reason at most MAX_REPAIR_REASON_CHARS, at most MAX_REPAIR_REASONS in all.
export function repairReasons(issues: Issue[], review: Review, brief: ExtractedBrief, plan: Pick<Plan, "deferred" | "tasks">): string[] {
  const reasons = issues.filter((i) => i.severity === "error").map((i) => i.message);
  const items = new Map(brief.checklist.map((c) => [c.id, c]));
  // Deferred items are not problems to repair (validate reports an unjustified
  // deferral as its own error). Items with no task at all are already in
  // validate's errors, so the review's "missing" for them would only repeat it.
  const deferred = new Set(plan.deferred.map((d) => d.checklistId));
  const planned = new Set(plan.tasks.flatMap((t) => t.covers.checklistIds));
  for (const v of review.verdicts) {
    const item = items.get(v.checklistId);
    if (!item?.mandatory || !item.actionable || v.verdict === "covered" || deferred.has(item.id) || !planned.has(item.id)) continue;
    reasons.push(`Mandatory checklist item ${item.id} ("${item.text}") is ${v.verdict} according to the review: ${v.note}`);
  }
  return fitForRepair(reasons);
}

function fitForRepair(reasons: string[]): string[] {
  const unique = [...new Set(reasons.map((r) => (r.length > MAX_REPAIR_REASON_CHARS ? `${r.slice(0, MAX_REPAIR_REASON_CHARS - 1)}…` : r)))];
  if (unique.length <= MAX_REPAIR_REASONS) return unique;
  const kept = unique.slice(0, MAX_REPAIR_REASONS - 1);
  return [...kept, `…and ${unique.length - kept.length} more problems of the same kinds.`];
}
