"use client";

import { MAX_TEAM } from "@/lib/schemas";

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
    <fieldset>
      <legend>Team</legend>
      {(errors["team"] ?? []).map((msg) => (
        <p key={msg} role="alert" className="error">
          {msg}
        </p>
      ))}
      {members.map((m, i) => (
        <div key={i} style={{ marginBottom: 12 }}>
          <label htmlFor={`team-${i}-name`}>Name</label>{" "}
          <input id={`team-${i}-name`} value={m.name} onChange={(e) => update(i, { name: e.target.value })} />
          <Field errors={errors[`team.${i}.name`]} />
          <br />
          <label htmlFor={`team-${i}-skills`}>Skills (comma-separated)</label>{" "}
          <input id={`team-${i}-skills`} value={m.skills} onChange={(e) => update(i, { skills: e.target.value })} />
          <Field errors={errors[`team.${i}.skills`]} />
          <br />
          <label htmlFor={`team-${i}-hours`}>Hours per week</label>{" "}
          <input
            id={`team-${i}-hours`}
            type="number"
            min={1}
            max={60}
            value={m.hours}
            onChange={(e) => update(i, { hours: e.target.value })}
          />
          <Field errors={errors[`team.${i}.hoursPerWeek`]} />
          <br />
          <button
            type="button"
            disabled={members.length === 1}
            onClick={() => onChange(members.filter((_, j) => j !== i))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={members.length >= MAX_TEAM}
        onClick={() => onChange([...members, { name: "", skills: "", hours: "" }])}
      >
        Add person
      </button>
    </fieldset>
  );
}

function Field({ errors }: { errors?: string[] }) {
  return (errors ?? []).map((msg) => (
    <span key={msg} role="alert" className="error" style={{ color: "crimson", marginLeft: 8 }}>
      {msg}
    </span>
  ));
}
