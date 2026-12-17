import type { CoverageRow } from "@/lib/plan/coverage";
import type { Review } from "@/lib/schemas";
import Mark from "../Mark/Mark";
import styles from "./CoverageTable.module.css";
import ui from "@/app/styles/ui.module.css";

type Props = { rows: CoverageRow[]; mandatoryCovered: number; mandatoryTotal: number; mandatoryDeferred?: number; review?: Review };

const VERDICT_MARK = { covered: "tick", partial: "partial", missing: "cross" } as const;

// The "Covered by" column comes from the tasks; "Review" is the LLM's judgment of them.
export default function CoverageTable({ rows, mandatoryCovered, mandatoryTotal, mandatoryDeferred = 0, review }: Props) {
  const verdicts = new Map(review?.verdicts.map((v) => [v.checklistId, v]));
  const pct = mandatoryTotal ? (mandatoryCovered / mandatoryTotal) * 100 : 100;
  return (
    <section className={ui.margin}>
      <h2 className={ui.sectionTitle}>Coverage</h2>
      <div className={styles.summary}>
        <span className={styles.pct}>
          <span className={ui.highlightDraw}>{Math.round(pct)}%</span>
        </span>
        <p className={ui.muted}>
          Mandatory items covered: {mandatoryCovered} of {mandatoryTotal}
          {mandatoryDeferred > 0 && ` (${mandatoryDeferred} deferred: they won't fit before the deadline)`}
        </p>
      </div>
      {/* A ruler with a tick every 10%. */}
      <div className={styles.ruler} aria-hidden="true">
        <div className={styles.fill} style={{ width: `${pct}%` }} />
      </div>
      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th>Item</th>
              <th>Mandatory</th>
              <th>Covered by</th>
              {review && <th>Review</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const flagged = r.uncovered || r.deferred !== null;
              const rowClass = flagged ? (r.item.mandatory ? styles.rowMissing : styles.rowOptional) : undefined;
              return (
                <tr key={r.item.id} className={rowClass}>
                  <td className={styles.item}>
                    <span className={ui.id}>{r.item.id}</span> {r.item.text}
                  </td>
                  <td>{r.item.mandatory ? <span className={ui.tagAccent}>yes</span> : <span className={ui.faint}>no</span>}</td>
                  <td>
                    {r.taskIds.length ? (
                      <span className={ui.id}>{r.taskIds.join(", ")}</span>
                    ) : r.deferred !== null ? (
                      `deferred: ${r.deferred}`
                    ) : r.uncovered ? (
                      <span className={styles.notCovered}>not covered</span>
                    ) : (
                      "—"
                    )}
                  </td>
                  {review && <td>{verdictCell(verdicts.get(r.item.id))}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function verdictCell(v: Review["verdicts"][number] | undefined) {
  if (!v) return "—";
  return (
    <span className={styles.verdict}>
      <Mark kind={VERDICT_MARK[v.verdict]} />
      <span>
        {v.verdict}: {v.note}
      </span>
    </span>
  );
}
