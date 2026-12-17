// Plan -> Markdown for export. Pure, no LLM.
import { buildCoverage } from "@/lib/plan/coverage";
import type { Issue } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan, Review } from "@/lib/schemas";

// Keep one table cell per column: escape pipes and flatten newlines.
const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");

export function planToMarkdown(brief: ExtractedBrief, plan: Plan, issues: Issue[], review?: Review): string {
  const out: string[] = [];
  out.push(`# ${brief.title}`, "", brief.summary, "");

  out.push("## Milestones", "");
  for (const m of plan.milestones) {
    out.push(`- **${m.id} ${m.title}** (${m.start} → ${m.end}): ${m.goal}`);
    for (const d of m.deliverables) out.push(`  - ${d}`);
  }
  out.push("");

  out.push("## Tasks by person", "");
  const people = [...new Set(plan.tasks.map((t) => t.assignee))];
  for (const person of people) {
    out.push(`### ${person}`, "");
    for (const t of plan.tasks.filter((x) => x.assignee === person)) {
      const deps = t.dependsOn.length ? ` (after ${t.dependsOn.join(", ")})` : "";
      out.push(`- **${t.id} ${t.title}** [${t.milestoneId}, ${t.estimateHours} h]${deps}: ${t.description}`);
    }
    out.push("");
  }

  out.push("## Tech stack", "");
  for (const s of plan.techStack) out.push(`- **${s.name}**: ${s.purpose}. ${s.reason}`);
  out.push("");

  out.push("## Risks", "");
  for (const r of plan.risks) {
    out.push(`- ${r.risk} (likelihood ${r.likelihood}, impact ${r.impact}). Mitigation: ${r.mitigation}`);
  }
  out.push("");
  if (review?.missingRisks.length) {
    out.push("Risks the reviewer added:", "");
    for (const r of review.missingRisks) out.push(`- ${r}`);
    out.push("");
  }

  out.push("## Decisions", "");
  for (const d of plan.decisions) out.push(`- **${d.question}** ${d.decision}. ${d.reason}`);
  out.push("");

  const cov = buildCoverage(brief, plan);
  out.push("## Coverage", "");
  const deferredNote = cov.mandatoryDeferred ? ` (${cov.mandatoryDeferred} deferred)` : "";
  out.push(`Mandatory items covered: ${cov.mandatoryCovered} of ${cov.mandatoryTotal}${deferredNote}`, "");
  const verdicts = new Map(review?.verdicts.map((v) => [v.checklistId, v]));
  out.push(review ? "| Item | Mandatory | Covered by | Review |" : "| Item | Mandatory | Covered by |", review ? "| --- | --- | --- | --- |" : "| --- | --- | --- |");
  for (const r of cov.rows) {
    const by = r.taskIds.length ? r.taskIds.join(", ") : r.deferred !== null ? "deferred" : r.uncovered ? "**not covered**" : "—";
    const v = verdicts.get(r.item.id);
    const rev = review ? ` ${cell(v ? `${v.verdict}: ${v.note}` : "—")} |` : "";
    out.push(`| ${cell(`${r.item.id} ${r.item.text}`)} | ${r.item.mandatory ? "yes" : "no"} | ${cell(by)} |${rev}`);
  }
  out.push("");

  if (plan.deferred?.length) {
    out.push("## Won't fit before the deadline", "");
    const items = new Map(brief.checklist.map((c) => [c.id, c]));
    for (const d of plan.deferred) out.push(`- **${d.checklistId}** ${items.get(d.checklistId)?.text ?? ""}: ${d.reason}`);
    out.push("");
  }

  out.push("## Issues", "");
  if (issues.length === 0) out.push("No issues.");
  for (const i of issues) out.push(`- **${i.severity}** [${i.code}] ${i.message}`);
  out.push("");

  return out.join("\n");
}
