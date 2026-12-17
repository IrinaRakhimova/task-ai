import type { CoverageRow } from "@/lib/plan/coverage";
import type { Review } from "@/lib/schemas";

type Props = { rows: CoverageRow[]; mandatoryCovered: number; mandatoryTotal: number; mandatoryDeferred?: number; review?: Review };

const VERDICT_COLOR = { covered: "inherit", partial: "#9a6700", missing: "crimson" } as const;

// The "Covered by" column comes from the tasks; "Review" is the LLM's judgment of them.
export default function CoverageTable({ rows, mandatoryCovered, mandatoryTotal, mandatoryDeferred = 0, review }: Props) {
  const verdicts = new Map(review?.verdicts.map((v) => [v.checklistId, v]));
  return (
    <section>
      <h2>Coverage</h2>
      <p>
        Mandatory items covered: {mandatoryCovered} of {mandatoryTotal}
        {mandatoryDeferred > 0 && ` (${mandatoryDeferred} deferred: they won't fit before the deadline)`}
      </p>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Mandatory</th>
            <th>Covered by</th>
            {review && <th>Review</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.item.id} style={r.uncovered || r.deferred !== null ? { background: r.item.mandatory ? "#fde2e2" : "#fff4d6" } : undefined}>
              <td>
                {r.item.id} {r.item.text}
              </td>
              <td>{r.item.mandatory ? "yes" : "no"}</td>
              <td>{r.taskIds.length ? r.taskIds.join(", ") : r.deferred !== null ? `deferred: ${r.deferred}` : r.uncovered ? "not covered" : "—"}</td>
              {review && <td>{verdictText(verdicts.get(r.item.id))}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function verdictText(v: Review["verdicts"][number] | undefined) {
  if (!v) return "—";
  return (
    <span style={{ color: VERDICT_COLOR[v.verdict] }}>
      {v.verdict}: {v.note}
    </span>
  );
}
