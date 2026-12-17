// Step 3b: review. Haiku judges whether the tasks mapped to each checklist item
// really cover it. The deterministic checks (3a) live in lib/plan/validate.ts.
import type Anthropic from "@anthropic-ai/sdk";
import { ReviewSchema, type ExtractedBrief, type Plan, type Review } from "@/lib/schemas";
import { buildReviewUser, REVIEW_SYSTEM, reviewedItems } from "./prompts/review";
import { callStructured, type Usage } from "./structured";

export async function runReview(
  brief: ExtractedBrief,
  plan: Plan,
  { client }: { client: Anthropic },
): Promise<{ review: Review; usage: Usage }> {
  const wanted = reviewedItems(brief).map((c) => c.id);
  const wantedSet = new Set(wanted);

  // Exactly one verdict per actionable item: anything else triggers the fix-retry.
  const check = (r: Review) => {
    const ids = r.verdicts.map((v) => v.checklistId);
    const issues: string[] = [];
    const missing = wanted.filter((id) => !ids.includes(id));
    if (missing.length) issues.push(`No verdict for: ${missing.join(", ")}`);
    const extra = [...new Set(ids.filter((id) => !wantedSet.has(id)))];
    if (extra.length) issues.push(`Verdicts for ids that are not in the input: ${extra.join(", ")}`);
    const dup = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    if (dup.length) issues.push(`More than one verdict for: ${dup.join(", ")}`);
    return issues;
  };

  const { data, usage } = await callStructured({
    client,
    step: "review",
    schema: ReviewSchema,
    system: REVIEW_SYSTEM,
    user: buildReviewUser(brief, plan),
    check,
  });

  // If the fix-retry still got it wrong: keep the first verdict per wanted id, in checklist order.
  const first = new Map<string, Review["verdicts"][number]>();
  for (const v of data.verdicts) if (wantedSet.has(v.checklistId) && !first.has(v.checklistId)) first.set(v.checklistId, v);
  const verdicts = wanted.flatMap((id) => (first.has(id) ? [first.get(id)!] : []));
  return { review: { verdicts, missingRisks: data.missingRisks }, usage };
}
