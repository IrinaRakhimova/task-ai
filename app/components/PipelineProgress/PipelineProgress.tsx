import { Fragment } from "react";
import Mark from "../Mark/Mark";
import styles from "./PipelineProgress.module.css";
import ui from "@/app/styles/ui.module.css";

// Which pipeline step is running, and what the model is doing in it.
export type StepName = "extract" | "plan" | "check" | "repair";
export type StepProgress = { phase: "thinking"; attempt: number } | { phase: "writing"; chars: number; attempt: number };

const STEPS: Record<StepName, { n: number; label: string }> = {
  extract: { n: 1, label: "reading the brief" },
  plan: { n: 2, label: "planning the work" },
  check: { n: 3, label: "checking coverage" },
  repair: { n: 3, label: "repairing the plan" },
};
const TOTAL_STEPS = 3;
const SHORT_LABELS = ["Read brief", "Plan", "Check"];

type Props = { step: StepName; progress: StepProgress | null };

export default function PipelineProgress({ step, progress }: Props) {
  const { n, label } = STEPS[step];
  let detail = "";
  if (progress?.phase === "thinking") detail = "thinking";
  if (progress?.phase === "writing") detail = `writing the plan (${progress.chars.toLocaleString("en-US")} characters)`;
  if (progress && progress.attempt > 1) detail += `, retry ${progress.attempt - 1}`;

  return (
    <div role="status" className={`${ui.margin} ${styles.progress}`}>
      <p className={ui.eyebrow}>Working on it</p>
      {/* Decorative: the sentence below says the same. */}
      <div className={styles.steps} aria-hidden="true">
        {SHORT_LABELS.map((short, i) => {
          const state = i < n - 1 ? "done" : i === n - 1 ? "current" : "todo";
          return (
            <Fragment key={short}>
              {i > 0 && <span className={`${styles.line} ${state !== "todo" ? styles.lineDone : ""}`} />}
              <span className={`${styles.step} ${state === "todo" ? "" : styles[state]}`}>
                {state === "done" ? <Mark kind="tick" className={styles.tick} /> : <span className={styles.box}>{state === "current" && <span className={styles.dot} />}</span>}
                {short}
              </span>
            </Fragment>
          );
        })}
      </div>
      <div className={styles.text}>
        <p>
          <strong>
            Step {n} of {TOTAL_STEPS}: {label}…
          </strong>
        </p>
        {detail && <p className={ui.muted}>{detail}</p>}
        {(step === "plan" || step === "repair") && <p className={`${ui.faint} ${ui.small}`}>This step usually takes one to three minutes.</p>}
      </div>
    </div>
  );
}
