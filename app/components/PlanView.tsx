import { buildCoverage } from "@/lib/plan/coverage";
import { planToMarkdown } from "@/lib/plan/markdown";
import type { Issue } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan, Review } from "@/lib/schemas";
import CoverageTable from "./CoverageTable";
import ExportButton from "./ExportButton";

type Props = { brief: ExtractedBrief; plan: Plan; issues: Issue[]; review?: Review };

export default function PlanView({ brief, plan, issues, review }: Props) {
  const coverage = buildCoverage(brief, plan);
  const markdown = planToMarkdown(brief, plan, issues, review);
  const filename = `${brief.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plan"}.md`;
  const people = [...new Set(plan.tasks.map((t) => t.assignee))];

  return (
    <article>
      <h1>{brief.title}</h1>
      <p>{brief.summary}</p>
      <ExportButton filename={filename} markdown={markdown} />

      <section>
        <h2>Milestones</h2>
        <ul>
          {plan.milestones.map((m) => (
            <li key={m.id}>
              <strong>{m.title}</strong> ({m.start} → {m.end}): {m.goal}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Tasks by person</h2>
        {people.map((person) => (
          <div key={person}>
            <h3>{person}</h3>
            <ul>
              {plan.tasks
                .filter((t) => t.assignee === person)
                .map((t) => (
                  <li key={t.id}>
                    <strong>{t.title}</strong> [{t.milestoneId}, {t.estimateHours} h]: {t.description}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </section>

      <section>
        <h2>Tech stack</h2>
        <ul>
          {plan.techStack.map((s) => (
            <li key={s.name}>
              <strong>{s.name}</strong>: {s.purpose}. {s.reason}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Risks</h2>
        <ul>
          {plan.risks.map((r) => (
            <li key={r.risk}>
              {r.risk} (likelihood {r.likelihood}, impact {r.impact}). Mitigation: {r.mitigation}
            </li>
          ))}
        </ul>
        {review && review.missingRisks.length > 0 && (
          <>
            <h3>Risks the reviewer added</h3>
            <ul>
              {review.missingRisks.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section>
        <h2>Decisions</h2>
        <ul>
          {plan.decisions.map((d) => (
            <li key={d.question}>
              <strong>{d.question}</strong> {d.decision}. {d.reason}
            </li>
          ))}
        </ul>
      </section>

      <CoverageTable
        rows={coverage.rows}
        mandatoryCovered={coverage.mandatoryCovered}
        mandatoryTotal={coverage.mandatoryTotal}
        mandatoryDeferred={coverage.mandatoryDeferred}
        review={review}
      />

      {plan.deferred.length > 0 && (
        <section>
          <h2>Won&apos;t fit before the deadline</h2>
          <ul>
            {plan.deferred.map((d) => (
              <li key={d.checklistId}>
                <strong>{d.checklistId}</strong> {brief.checklist.find((c) => c.id === d.checklistId)?.text}: {d.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Issues</h2>
        {issues.length === 0 ? (
          <p>No issues.</p>
        ) : (
          <ul>
            {issues.map((i, n) => (
              <li key={`${i.code}-${n}`}>
                <strong>{i.severity}</strong> [{i.code}] {i.message}
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
