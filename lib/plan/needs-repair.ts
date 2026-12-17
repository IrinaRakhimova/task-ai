// When to repair (PLAN.md step 4): any validate error, or a mandatory actionable
// checklist item the review marks partial or missing. Pure; safe for the client.
import type { Issue } from "@/lib/plan/validate";
import type { ExtractedBrief, Review } from "@/lib/schemas";

// The problems to send to repair, as plain sentences. Empty means no repair.
export function repairReasons(issues: Issue[], review: Review, brief: ExtractedBrief): string[] {
  const reasons = issues.filter((i) => i.severity === "error").map((i) => i.message);
  const items = new Map(brief.checklist.map((c) => [c.id, c]));
  for (const v of review.verdicts) {
    const item = items.get(v.checklistId);
    if (!item?.mandatory || !item.actionable || v.verdict === "covered") continue;
    reasons.push(`Mandatory checklist item ${item.id} ("${item.text}") is ${v.verdict} according to the review: ${v.note}`);
  }
  return reasons;
}
