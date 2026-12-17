"use client";

import { MAX_TEAM } from "@/lib/schemas";
import Field from "../Field/Field";
import styles from "./TeamEditor.module.css";
import ui from "@/app/styles/ui.module.css";

export type DraftMember = { name: string; skills: string; hours: string };

type Props = {
  members: DraftMember[];
  onChange: (members: DraftMember[]) => void;
  errors: Record<string, string[]>;
};

export default function TeamEditor({ members, onChange, errors }: Props) {
  const update = (i: number, patch: Partial<DraftMember>) =>
    onChange(members.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  return (
    <fieldset className={styles.team}>
      <legend className={styles.legend}>Team</legend>
      {(errors["team"] ?? []).map((msg) => (
        <p key={msg} role="alert" className={ui.fieldError}>
          {msg}
        </p>
      ))}
      {members.map((m, i) => (
        <div key={i} className={styles.member}>
          <Field id={`team-${i}-name`} label="Name" errors={errors[`team.${i}.name`]}>
            <input id={`team-${i}-name`} value={m.name} onChange={(e) => update(i, { name: e.target.value })} />
          </Field>
          <Field id={`team-${i}-skills`} label="Skills (comma-separated)" errors={errors[`team.${i}.skills`]}>
            <input id={`team-${i}-skills`} value={m.skills} onChange={(e) => update(i, { skills: e.target.value })} />
          </Field>
          <Field id={`team-${i}-hours`} label="Hours per week" errors={errors[`team.${i}.hoursPerWeek`]}>
            <input
              id={`team-${i}-hours`}
              type="number"
              min={1}
              max={60}
              value={m.hours}
              onChange={(e) => update(i, { hours: e.target.value })}
            />
          </Field>
          <button
            type="button"
            aria-label="Remove"
            title="Remove"
            className={`${ui.ghost} ${styles.remove}`}
            disabled={members.length === 1}
            onClick={() => onChange(members.filter((_, j) => j !== i))}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      ))}
      <div className={styles.add}>
        <button
          type="button"
          className={ui.dashed}
          disabled={members.length >= MAX_TEAM}
          onClick={() => onChange([...members, { name: "", skills: "", hours: "" }])}
        >
          Add person
        </button>
      </div>
    </fieldset>
  );
}
