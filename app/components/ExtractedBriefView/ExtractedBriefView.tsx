import type { ExtractedBrief } from "@/lib/schemas";
import ui from "@/app/styles/ui.module.css";
import styles from "./ExtractedBriefView.module.css";

export type UsageSummary = {
  input_tokens: number;
  output_tokens: number;
  calls: number;
};
type Props = { brief: ExtractedBrief; warnings: string[]; usage: UsageSummary };

const yes = (b: boolean) => (b ? "yes" : "no");
const mandatoryTag = (b: boolean) => (b ? <span className={ui.tagAccent}>yes</span> : <span className={ui.faint}>no</span>);

export default function ExtractedBriefView({ brief, warnings, usage }: Props) {
  return (
    <article className={ui.stack}>
      <section className={ui.margin}>
        <p className={ui.eyebrow}>What we read</p>
        <div className={styles.head}>
          <h2>{brief.title}</h2>
          <p className={ui.lead}>{brief.summary}</p>
        </div>
      </section>

      {warnings.length > 0 && (
        <section className={ui.noticeWarning}>
          <h3 className={ui.noticeTitle}>Warnings</h3>
          <ul className={ui.noticeList}>
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      <section className={ui.margin}>
        <h3 className={ui.sectionTitle}>
          Requirements ({brief.requirements.length})
        </h3>
        <div className={ui.tableWrap}>
          <table className={ui.table}>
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
                  <td className={ui.id}>{r.id}</td>
                  <td>{r.kind}</td>
                  <td>{mandatoryTag(r.mandatory)}</td>
                  <td title={r.quote}>{r.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={ui.margin}>
        <h3 className={ui.sectionTitle}>
          Checklist ({brief.checklist.length})
        </h3>
        <div className={ui.tableWrap}>
          <table className={ui.table}>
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
                <tr key={c.id} className={c.actionable ? undefined : styles.inactive}>
                  <td className={ui.id}>{c.id}</td>
                  <td>{c.section}</td>
                  <td>{mandatoryTag(c.mandatory)}</td>
                  <td>{yes(c.actionable)}</td>
                  <td title={c.quote}>{c.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className={ui.twoCol}>
        <section className={ui.margin}>
          <h3 className={ui.sectionTitle}>Constraints</h3>
          <ul className={styles.list}>
            {brief.constraints.map((k) => (
              <li key={k.id}>
                <span className={ui.id}>{k.id}</span> {k.text}
              </li>
            ))}
          </ul>
        </section>

        <section className={ui.margin}>
          <h3 className={ui.sectionTitle}>Open questions</h3>
          {brief.openQuestions.length === 0 ? (
            <p className={ui.muted}>None.</p>
          ) : (
            <ul className={styles.questions}>
              {brief.openQuestions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <footer className={ui.usage}>
        Usage: {usage.input_tokens} input tokens, {usage.output_tokens} output
        tokens, {usage.calls} {usage.calls === 1 ? "call" : "calls"}
      </footer>
    </article>
  );
}
