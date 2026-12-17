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

type Props = { step: StepName; progress: StepProgress | null };

export default function PipelineProgress({ step, progress }: Props) {
  const { n, label } = STEPS[step];
  let detail = "";
  if (progress?.phase === "thinking") detail = "thinking";
  if (progress?.phase === "writing") detail = `writing the plan (${progress.chars.toLocaleString("en-US")} characters)`;
  if (progress && progress.attempt > 1) detail += `, retry ${progress.attempt - 1}`;

  return (
    <div role="status">
      <p>
        Step {n} of {TOTAL_STEPS}: {label}…
      </p>
      {detail && <p>{detail}</p>}
      {(step === "plan" || step === "repair") && <p>This step usually takes one to three minutes.</p>}
    </div>
  );
}
