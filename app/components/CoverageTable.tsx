import type { CoverageRow } from "@/lib/plan/coverage";

export default function CoverageTable({ rows, mandatoryCovered, mandatoryTotal }: { rows: CoverageRow[]; mandatoryCovered: number; mandatoryTotal: number }) {
  return (
    <section>
      <h2>Coverage</h2>
      <p>
        Mandatory items covered: {mandatoryCovered} of {mandatoryTotal}
      </p>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Mandatory</th>
            <th>Covered by</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.item.id} style={r.uncovered ? { background: r.item.mandatory ? "#fde2e2" : "#fff4d6" } : undefined}>
              <td>
                {r.item.id} {r.item.text}
              </td>
              <td>{r.item.mandatory ? "yes" : "no"}</td>
              <td>{r.taskIds.length ? r.taskIds.join(", ") : r.uncovered ? "not covered" : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
