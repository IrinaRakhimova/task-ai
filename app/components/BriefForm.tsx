"use client";

import { useState, type FormEvent } from "react";
import { PlanRequestSchema, type PlanRequest } from "@/lib/schemas";
import TeamEditor, { type DraftMember } from "./TeamEditor";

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

  const err = (key: string) => (errors[key] ?? []).map((msg) => (
    <span key={msg} role="alert" className="error" style={{ color: "crimson", marginLeft: 8 }}>
      {msg}
    </span>
  ));

  return (
    <form onSubmit={handleSubmit} noValidate>
      <p>
        <label htmlFor="description">Brief description</label>
        <br />
        <textarea id="description" rows={8} value={description} onChange={(e) => edit(setDescription)(e.target.value)} />
        {err("description")}
      </p>

      <p>
        <label htmlFor="testing">Testing checklist (optional)</label>
        <br />
        <textarea id="testing" rows={6} value={testing} onChange={(e) => edit(setTesting)(e.target.value)} />
        {err("testing")}
      </p>

      <p>
        <label htmlFor="startDate">Start date</label>{" "}
        <input id="startDate" type="date" value={startDate} onChange={(e) => edit(setStartDate)(e.target.value)} />
        {err("startDate")}
      </p>

      <p>
        <label htmlFor="deadline">Deadline</label>{" "}
        <input id="deadline" type="date" value={deadline} onChange={(e) => edit(setDeadline)(e.target.value)} />
        {err("deadline")}
      </p>

      <TeamEditor members={team} onChange={(m) => edit(setTeam)(m)} errors={errors} />

      <p>
        <label htmlFor="notes">Notes (optional)</label>
        <br />
        <textarea id="notes" rows={3} value={notes} onChange={(e) => edit(setNotes)(e.target.value)} />
        {err("notes")}
      </p>

      <button type="submit" disabled={busy}>Generate plan</button>
    </form>
  );
}
