// Coverage table built from tasks[].covers, so it can never disagree with the tasks.
import type { ExtractedBrief, Plan } from "@/lib/schemas";

type ChecklistItem = ExtractedBrief["checklist"][number];

export type CoverageRow = { item: ChecklistItem; taskIds: string[]; uncovered: boolean };

export function buildCoverage(brief: ExtractedBrief, plan: Plan) {
  const rows: CoverageRow[] = brief.checklist.map((item) => {
    const taskIds = plan.tasks.filter((t) => t.covers.checklistIds.includes(item.id)).map((t) => t.id);
    return { item, taskIds, uncovered: item.actionable && taskIds.length === 0 };
  });
  // Mandatory first; the sort is stable, so the checklist order is kept within each group.
  rows.sort((a, b) => Number(b.item.mandatory) - Number(a.item.mandatory));
  const mandatory = rows.filter((r) => r.item.mandatory && r.item.actionable);
  return {
    rows,
    mandatoryTotal: mandatory.length,
    mandatoryCovered: mandatory.filter((r) => !r.uncovered).length,
  };
}
