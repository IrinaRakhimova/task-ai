// Coverage table built from tasks[].covers, so it can never disagree with the tasks.
import type { ExtractedBrief, Plan } from "@/lib/schemas";

type ChecklistItem = ExtractedBrief["checklist"][number];

// uncovered: actionable, no task, and not deferred, i.e. forgotten.
// deferred: the plan's reason when it says the item won't fit, else null.
export type CoverageRow = { item: ChecklistItem; taskIds: string[]; uncovered: boolean; deferred: string | null };

export function buildCoverage(brief: ExtractedBrief, plan: Plan) {
  const deferredBy = new Map((plan.deferred ?? []).map((d) => [d.checklistId, d.reason]));
  const rows: CoverageRow[] = brief.checklist.map((item) => {
    const taskIds = plan.tasks.filter((t) => t.covers.checklistIds.includes(item.id)).map((t) => t.id);
    const deferred = taskIds.length === 0 ? (deferredBy.get(item.id) ?? null) : null;
    return { item, taskIds, uncovered: item.actionable && taskIds.length === 0 && deferred === null, deferred };
  });
  // Mandatory first; the sort is stable, so the checklist order is kept within each group.
  rows.sort((a, b) => Number(b.item.mandatory) - Number(a.item.mandatory));
  const mandatory = rows.filter((r) => r.item.mandatory && r.item.actionable);
  return {
    rows,
    mandatoryTotal: mandatory.length,
    mandatoryCovered: mandatory.filter((r) => r.taskIds.length > 0).length,
    mandatoryDeferred: mandatory.filter((r) => r.deferred !== null).length,
  };
}
