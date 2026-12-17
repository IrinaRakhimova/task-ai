import type { ExtractedBrief } from "@/lib/schemas";

export type UsageSummary = { input_tokens: number; output_tokens: number; calls: number };
type Props = { brief: ExtractedBrief; warnings: string[]; usage: UsageSummary };

const yes = (b: boolean) => (b ? "yes" : "no");

export default function ExtractedBriefView({ brief, warnings, usage }: Props) {
  return (
    <article>
      <h2>{brief.title}</h2>
      <p>{brief.summary}</p>

      {warnings.length > 0 && (
        <section>
          <h3>Warnings</h3>
          <ul>
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>Requirements ({brief.requirements.length})</h3>
        <table>
          <thead>
            <tr>
              <th>Id</th>
              <th>Kind</th>
              <th>Mandatory</th>
              <th>Requirement</th>
            </tr>
          </thead>
          <tbody>
            {brief.requirements.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td>
                <td>{r.kind}</td>
                <td>{yes(r.mandatory)}</td>
                <td title={r.quote}>{r.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>Checklist ({brief.checklist.length})</h3>
        <table>
          <thead>
            <tr>
              <th>Id</th>
              <th>Section</th>
              <th>Mandatory</th>
              <th>Actionable</th>
              <th>Item</th>
            </tr>
          </thead>
          <tbody>
            {brief.checklist.map((c) => (
              <tr key={c.id} style={c.actionable ? undefined : { color: "#777" }}>
                <td>{c.id}</td>
                <td>{c.section}</td>
                <td>{yes(c.mandatory)}</td>
                <td>{yes(c.actionable)}</td>
                <td title={c.quote}>{c.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>Constraints</h3>
        <ul>
          {brief.constraints.map((k) => (
            <li key={k.id}>
              {k.id}: {k.text}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Open questions</h3>
        {brief.openQuestions.length === 0 ? (
          <p>None.</p>
        ) : (
          <ul>
            {brief.openQuestions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        )}
      </section>

      <footer style={{ color: "#777", fontSize: 12 }}>
        Usage: {usage.input_tokens} input tokens, {usage.output_tokens} output tokens, {usage.calls} {usage.calls === 1 ? "call" : "calls"}
      </footer>
    </article>
  );
}
