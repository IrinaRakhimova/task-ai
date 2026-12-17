"use client";

import { useState, type FormEvent } from "react";
import { PlanRequestSchema, type PlanRequest } from "@/lib/schemas";
import styles from "./BriefForm.module.css";
import Field from "../Field/Field";
import TeamEditor, { type DraftMember } from "../TeamEditor/TeamEditor";
import ui from "@/app/styles/ui.module.css";

type Props = { onSubmit: (req: PlanRequest) => void; busy?: boolean };
type Errors = Record<string, string[]>;

const emptyMember = (): DraftMember => ({ name: "", skills: "", hours: "" });

export default function BriefForm({ onSubmit, busy = false }: Props) {
  const [description, setDescription] = useState("");
  const [testing, setTesting] = useState("");
  const [startDate, setStartDate] = useState("");
  const [deadline, setDeadline] = useState("");
  const [notes, setNotes] = useState("");
  const [team, setTeam] = useState<DraftMember[]>([emptyMember()]);
  const [errors, setErrors] = useState<Errors>({});

  // Once the user edits anything, the old messages may be stale: clear them.
  const edit = <T,>(setter: (v: T) => void) => (v: T) => {
    setErrors({});
    setter(v);
  };

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const candidate = {
      description,
      testing: testing.trim() ? testing : undefined,
      team: team.map((m) => ({
        name: m.name,
        skills: m.skills.split(",").map((s) => s.trim()).filter(Boolean),
        hoursPerWeek: m.hours.trim() === "" ? NaN : Number(m.hours),
      })),
      startDate,
      deadline,
      notes: notes.trim() ? notes : undefined,
    };
    const result = PlanRequestSchema.safeParse(candidate);
    if (!result.success) {
      const next: Errors = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join(".");
        (next[key] ??= []).push(issue.message);
      }
      setErrors(next);
      return;
    }
    setErrors({});
    onSubmit(result.data);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={`${ui.margin} ${styles.form}`}>
      <p className={ui.eyebrow}>Step 1 · The brief</p>
      <div className={styles.head}>
        <h2>Project brief</h2>
        <p className={`${ui.muted} ${ui.small}`}>Paste the text from your assignment. Every checklist item gets a task, or a reason it can&apos;t fit.</p>
      </div>

      <Field id="description" label="Brief description" errors={errors["description"]}>
        <textarea id="description" rows={8} className={styles.ruled} value={description} onChange={(e) => edit(setDescription)(e.target.value)} />
      </Field>

      <Field id="testing" label="Testing checklist" optional errors={errors["testing"]}>
        <textarea id="testing" rows={6} className={styles.ruled} value={testing} onChange={(e) => edit(setTesting)(e.target.value)} />
      </Field>

      <div className={styles.dates}>
        <Field id="startDate" label="Start date" errors={errors["startDate"]}>
          <input id="startDate" type="date" value={startDate} onChange={(e) => edit(setStartDate)(e.target.value)} />
        </Field>
        <span className={styles.arrow} aria-hidden="true">
          →
        </span>
        <Field id="deadline" label="Deadline" errors={errors["deadline"]}>
          <input id="deadline" type="date" value={deadline} onChange={(e) => edit(setDeadline)(e.target.value)} />
        </Field>
      </div>

      <TeamEditor members={team} onChange={(m) => edit(setTeam)(m)} errors={errors} />

      <Field id="notes" label="Notes" optional errors={errors["notes"]}>
        <textarea id="notes" rows={3} className={styles.ruled} value={notes} onChange={(e) => edit(setNotes)(e.target.value)} />
      </Field>

      <div className={styles.footer}>
        <span className={`${ui.muted} ${ui.small}`}>A plan usually takes two to four minutes.</span>
        <button type="submit" disabled={busy} className={`${ui.primary} ${ui.large}`}>
          Generate plan
        </button>
      </div>
    </form>
  );
}
