import type { ReactNode } from "react";
import ui from "@/app/styles/ui.module.css";

// A labelled form field with its validation messages.
type FieldProps = { id: string; label: string; optional?: boolean; errors?: string[]; children: ReactNode };

export default function Field({ id, label, optional, errors, children }: FieldProps) {
  return (
    <div className={ui.field}>
      <label htmlFor={id} className={ui.label}>
        {label}
        {optional && <span className={ui.hint}> (optional)</span>}
      </label>
      {children}
      {(errors ?? []).map((msg) => (
        <span key={msg} role="alert" className={ui.fieldError}>
          {msg}
        </span>
      ))}
    </div>
  );
}
