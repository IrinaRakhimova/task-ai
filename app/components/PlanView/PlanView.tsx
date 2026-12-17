import { buildCoverage } from "@/lib/plan/coverage";
import { planToMarkdown } from "@/lib/plan/markdown";
import type { Issue } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan, Review } from "@/lib/schemas";
import type { CSSProperties, ReactNode } from "react";
import CoverageTable from "../CoverageTable/CoverageTable";
import ExportButton from "../ExportButton/ExportButton";
import Mark from "../Mark/Mark";
import styles from "./PlanView.module.css";
import { timelineLayout } from "./timeline";
import ui from "@/app/styles/ui.module.css";

type Props = { brief: ExtractedBrief; plan: Plan; issues: Issue[]; review?: Review };

const LEVEL_TAG = { low: ui.tagLeaf, med: ui.tagAmber, high: ui.tagRed } as const;
const SEVERITY_TAG = { error: ui.tagRed, warning: ui.tagAmber } as const;

export default function PlanView({ brief, plan, issues, review }: Props) {
  const coverage = buildCoverage(brief, plan);
  const markdown = planToMarkdown(brief, plan, issues, review);
  const filename = `${brief.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plan"}.md`;
  const people = [...new Set(plan.tasks.map((t) => t.assignee))];
  const totalHours = plan.tasks.reduce((h, t) => h + t.estimateHours, 0);
  const coveragePct = coverage.mandatoryTotal ? Math.round((coverage.mandatoryCovered / coverage.mandatoryTotal) * 100) : 100;
  const milestoneTitle = new Map(plan.milestones.map((m) => [m.id, m.title]));
  const timeline = timelineLayout(plan.milestones);

  return (
    <article className={ui.stack}>
      <section className={ui.margin}>
        <p className={ui.eyebrow}>Your plan</p>
        <div className={styles.hero}>
          <div className={styles.heroText}>
            <h1>{brief.title}</h1>
            <p className={ui.lead}>{brief.summary}</p>
          </div>
          <ExportButton filename={filename} markdown={markdown} />
        </div>
        <dl className={styles.stats}>
          <Stat value={plan.milestones.length} label="milestones" />
          <Stat value={plan.tasks.length} label="tasks" />
          <Stat value={`${totalHours} h`} label="planned work" />
          <Stat value={<span className={ui.highlightDraw}>{coveragePct}%</span>} label="mandatory items covered" />
        </dl>
      </section>

      <section className={ui.margin}>
        <h2 className={ui.sectionTitle}>Milestones</h2>
        {/* A ruler: one column per milestone, sized by its days; ticks mark weeks. */}
        <ol
          className={styles.timeline}
          style={{ "--cols": timeline.days.map((d) => `minmax(10rem, ${d}fr)`).join(" ") } as CSSProperties}
        >
          {timeline.milestones.map((m, i) => (
            <li key={m.id} className={styles.milestone} style={{ "--week": `${timeline.weekPct[i]}%` } as CSSProperties}>
              <span className={ui.tagMono}>{m.id}</span>
              <strong className={styles.milestoneTitle}>{m.title}</strong>
              <span className={`${ui.id} ${styles.dates}`}>
                <span>{m.start}</span> → <span>{m.end}</span>
              </span>
              <p className={styles.goal}>{m.goal}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={ui.margin}>
        <h2 className={ui.sectionTitle}>Tasks by person</h2>
        <div className={styles.people}>
          {people.map((person) => {
            const tasks = plan.tasks.filter((t) => t.assignee === person);
            return (
              <div key={person} className={styles.person}>
                <div className={styles.personHead}>
                  <span className={styles.avatar} aria-hidden="true">
                    {person.slice(0, 1).toUpperCase()}
                  </span>
                  <h3 className={styles.personName}>{person}</h3>
                  <span className={ui.id}>
                    {tasks.length} {tasks.length === 1 ? "task" : "tasks"} · {tasks.reduce((h, t) => h + t.estimateHours, 0)} h
                  </span>
                </div>
                <ul className={styles.tasks}>
                  {tasks.map((t) => (
                    <li key={t.id} className={styles.task}>
                      <div className={styles.taskHead}>
                        <span className={styles.taskTitle}>{t.title}</span>
                        <span className={styles.taskMeta}>
                          <span className={ui.tagMono} title={milestoneTitle.get(t.milestoneId)}>
                            {t.milestoneId}
                          </span>
                          <span className={ui.tagMono}>{t.estimateHours} h</span>
                        </span>
                      </div>
                      <p className={styles.taskDesc}>{t.description}</p>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section className={`${ui.margin} ${ui.twoCol}`}>
        <div>
          <h2 className={ui.sectionTitle}>Tech stack</h2>
          <dl className={styles.defs}>
            {plan.techStack.map((s) => (
              <div key={s.name} className={styles.def}>
                <dt>{s.name}</dt>
                <dd>
                  {s.purpose}. {s.reason}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2 className={ui.sectionTitle}>Decisions</h2>
          <dl className={styles.defs}>
            {plan.decisions.map((d) => (
              <div key={d.question} className={styles.def}>
                <dt>{d.question}</dt>
                <dd>
                  {d.decision}. {d.reason}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={ui.margin}>
        <h2 className={ui.sectionTitle}>Risks</h2>
        <ul className={styles.list}>
          {plan.risks.map((r) => (
            <li key={r.risk} className={styles.listItem}>
              <div className={styles.listItemHead}>
                <span className={styles.listItemTitle}>{r.risk}</span>
                <span className={LEVEL_TAG[r.likelihood]}>likelihood {r.likelihood}</span>
                <span className={LEVEL_TAG[r.impact]}>impact {r.impact}</span>
              </div>
              <p className={styles.listItemBody}>Mitigation: {r.mitigation}</p>
            </li>
          ))}
        </ul>
        {review && review.missingRisks.length > 0 && (
          <>
            <h3 className={styles.subTitle}>
              <Mark kind="pencil" />
              Risks the reviewer added
            </h3>
            <ul className={styles.list}>
              {review.missingRisks.map((r) => (
                <li key={r} className={styles.listItem}>
                  {r}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <CoverageTable
        rows={coverage.rows}
        mandatoryCovered={coverage.mandatoryCovered}
        mandatoryTotal={coverage.mandatoryTotal}
        mandatoryDeferred={coverage.mandatoryDeferred}
        review={review}
      />

      {plan.deferred.length > 0 && (
        <section className={ui.noticeWarning}>
          <h2 className={styles.noticeHeading}>Won&apos;t fit before the deadline</h2>
          <ul className={styles.list}>
            {plan.deferred.map((d) => (
              <li key={d.checklistId} className={styles.listItem}>
                <div className={styles.listItemHead}>
                  <span className={ui.id}>{d.checklistId}</span>
                  <span className={styles.listItemTitle}>{brief.checklist.find((c) => c.id === d.checklistId)?.text}</span>
                </div>
                <p className={styles.listItemBody}>{d.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={ui.margin}>
        <h2 className={ui.sectionTitle}>Issues</h2>
        {issues.length === 0 ? (
          <div className={styles.noIssues}>
            <Mark kind="tick" />
            <p>No issues.</p>
          </div>
        ) : (
          <ul className={styles.list}>
            {issues.map((i, n) => (
              <li key={`${i.code}-${n}`} className={styles.listItem}>
                <div className={styles.listItemHead}>
                  <span className={SEVERITY_TAG[i.severity]}>{i.severity}</span>
                  <span className={ui.id}>{i.code}</span>
                </div>
                <p className={styles.listItemBody}>{i.message}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className={styles.stat}>
      <dt className={styles.statLabel}>{label}</dt>
      <dd className={styles.statValue}>{value}</dd>
    </div>
  );
}
