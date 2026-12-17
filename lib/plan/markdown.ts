// Plan -> Markdown for export. Pure, no LLM.
import { buildCoverage } from "@/lib/plan/coverage";
import type { Issue } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan } from "@/lib/schemas";

// Keep one table cell per column: escape pipes and flatten newlines.
const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");

export function planToMarkdown(brief: ExtractedBrief, plan: Plan, issues: Issue[]): string {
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

  out.push("## Decisions", "");
  for (const d of plan.decisions) out.push(`- **${d.question}** ${d.decision}. ${d.reason}`);
  out.push("");

  const cov = buildCoverage(brief, plan);
  out.push("## Coverage", "");
  out.push(`Mandatory items covered: ${cov.mandatoryCovered} of ${cov.mandatoryTotal}`, "");
  out.push("| Item | Mandatory | Covered by |", "| --- | --- | --- |");
  for (const r of cov.rows) {
    const by = r.taskIds.length ? r.taskIds.join(", ") : r.uncovered ? "**not covered**" : "—";
    out.push(`| ${cell(`${r.item.id} ${r.item.text}`)} | ${r.item.mandatory ? "yes" : "no"} | ${cell(by)} |`);
  }
  out.push("");

  out.push("## Issues", "");
  if (issues.length === 0) out.push("No issues.");
  for (const i of issues) out.push(`- **${i.severity}** [${i.code}] ${i.message}`);
  out.push("");

  return out.join("\n");
}
