"use client";

import { useRef, useState } from "react";
import { repairReasons } from "@/lib/plan/needs-repair";
import { validateForRequest } from "@/lib/plan/validate";
import ui from "@/app/styles/ui.module.css";
import type { Issue } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan, PlanRequest, Review } from "@/lib/schemas";
import BriefForm from "../BriefForm/BriefForm";
import ExtractedBriefView, { type UsageSummary } from "../ExtractedBriefView/ExtractedBriefView";
import PipelineProgress, { type StepName, type StepProgress } from "../PipelineProgress/PipelineProgress";
import Mark from "../Mark/Mark";
import PlanView from "../PlanView/PlanView";
import { adviceFor } from "./step-errors";

type ExtractResult = { brief: ExtractedBrief; warnings: string[]; usage: UsageSummary };
type CheckResult = { issues: Issue[]; review: Review; usage: UsageSummary };
type StepError = { step: string; kind: string; message: string };
type Status = { state: "idle" } | { state: "running"; step: StepName } | { state: "error"; step: StepName } | { state: "done" };

// Everything the pipeline has produced so far. Each step's output is kept,
// so a failed step can be retried on its own.
type Run = {
  request: PlanRequest;
  extracted?: ExtractResult;
  plan?: Plan; // the current plan: repaired, if a repair ran
  checked?: CheckResult; // the latest check of the current plan
  reasons?: string[]; // what the repair was asked to fix
  repaired: boolean;
  usages: UsageSummary[];
};

const httpError = (step: StepName, status: number): StepError => ({ step, kind: "http", message: `Request failed (${status}).` });
const networkError = (step: StepName): StepError => ({
  step,
  kind: "network",
  message: "Network error. Check your connection and try again.",
});

// Runs the pipeline from the browser, one route per step (PLAN.md):
// extract → plan → check → (repair → check), with at most one repair.
export default function PlanRunner() {
  const [run, setRun] = useState<Run | null>(null);
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [progress, setProgress] = useState<StepProgress | null>(null);
  const [error, setError] = useState<StepError | null>(null);
  // Each step is a paid LLM call: never run two at once. A ref, not state,
  // so a second submit in the same tick is also blocked.
  const running = useRef(false);

  // Sends one step's request. Returns its result, or null after showing the error.
  async function call<T>(step: StepName, body: unknown, streamed: boolean): Promise<T | null> {
    const fail = (e: StepError) => {
      setError(e);
      setStatus({ state: "error", step });
      return null;
    };
    setStatus({ state: "running", step });
    setProgress(null);
    try {
      const res = await fetch(`/api/pipeline/${step}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok || !streamed || !res.body) {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) return fail(data?.message ? data : httpError(step, res.status));
        return data as T;
      }
      // Newline-delimited JSON: progress events, then one result or error.
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (value) buffer += value;
        const lines = buffer.split("\n");
        buffer = done ? "" : lines.pop()!;
        for (const line of lines.filter((l) => l.trim())) {
          const event = JSON.parse(line);
          if (event.type === "progress") setProgress(event);
          if (event.type === "error") return fail(event);
          if (event.type === "result") return event as T;
        }
        if (done) break;
      }
      return fail({ step, kind: "network", message: `The connection ended before the ${step} step finished. Try again.` });
    } catch {
      return fail(networkError(step));
    }
  }

  // Runs the pipeline from `from` to the end. Stops at the first failed step.
  async function pipeline(r: Run, from: StepName) {
    let step: StepName | null = from;
    while (step) {
      const brief: ExtractedBrief | undefined = r.extracted?.brief;
      switch (step) {
        case "extract": {
          const ex = await call<ExtractResult>("extract", r.request, false);
          if (!ex) return;
          r = { ...r, extracted: ex, plan: undefined, checked: undefined, reasons: undefined, repaired: false, usages: [...r.usages, ex.usage] };
          step = "plan";
          break;
        }
        case "plan": {
          const out = await call<{ plan: Plan; usage: UsageSummary }>("plan", { request: r.request, brief }, true);
          if (!out) return;
          r = { ...r, plan: out.plan, checked: undefined, reasons: undefined, repaired: false, usages: [...r.usages, out.usage] };
          step = "check";
          break;
        }
        case "check": {
          const out = await call<CheckResult>("check", { request: r.request, brief, plan: r.plan }, false);
          if (!out) return;
          r = { ...r, checked: out, usages: [...r.usages, out.usage] };
          // Repair at most once: after a repair, what is left stays visible as issues.
          const reasons = r.repaired ? [] : repairReasons(out.issues, out.review, brief!, r.plan!);
          if (reasons.length) r = { ...r, reasons };
          step = reasons.length ? "repair" : null;
          break;
        }
        case "repair": {
          const out = await call<{ plan: Plan; usage: UsageSummary }>("repair", { request: r.request, brief, plan: r.plan, reasons: r.reasons }, true);
          if (!out) return;
          r = { ...r, plan: out.plan, checked: undefined, repaired: true, usages: [...r.usages, out.usage] };
          step = "check"; // re-review the repaired plan, so the verdicts match it
          break;
        }
      }
      setRun(r);
    }
    setStatus({ state: "done" });
  }

  async function guarded(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    try {
      await work();
    } finally {
      running.current = false;
    }
  }

  const start = (request: PlanRequest) =>
    guarded(async () => {
      const fresh: Run = { request, repaired: false, usages: [] };
      setRun(fresh);
      setError(null);
      await pipeline(fresh, "extract");
    });

  // Retry only the step that failed, reusing what earlier steps produced.
  const retry = () =>
    guarded(async () => {
      if (!run || status.state !== "error") return;
      setError(null);
      await pipeline(run, status.step);
    });

  const usage = (run?.usages ?? []).reduce<UsageSummary>(
    (sum, u) => ({
      input_tokens: sum.input_tokens + u.input_tokens,
      output_tokens: sum.output_tokens + u.output_tokens,
      calls: sum.calls + u.calls,
    }),
    { input_tokens: 0, output_tokens: 0, calls: 0 },
  );
  // A plan is shown when the run is done, and also when a later step (check or
  // repair) failed: the plan and its export still work, without what is missing.
  const failedStep = status.state === "error" ? status.step : null;
  const showPlan = run?.extracted && run.plan && (status.state === "done" || failedStep === "check" || failedStep === "repair");

  return (
    <>
      <BriefForm onSubmit={start} busy={status.state === "running"} />
      {status.state === "running" && <PipelineProgress step={status.step} progress={progress} />}
      {status.state === "error" && error && (
        <div role="alert" className={ui.noticeDanger}>
          <p className={ui.noticeTitle}>
            <Mark kind="cross" />
            <span>
              Step &quot;{error.step}&quot; failed: {error.message}
            </span>
          </p>
          <p className={ui.noticeBody}>{adviceFor(error.kind)}</p>
          <div>
            <button type="button" onClick={retry} className={ui.primary}>
              Retry
            </button>
          </div>
        </div>
      )}
      {showPlan ? (
        <>
          {run.extracted!.warnings.length > 0 && (
            <section className={ui.noticeWarning}>
              <h3 className={ui.noticeTitle}>Warnings from reading the brief</h3>
              <ul className={ui.noticeList}>
                {run.extracted!.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </section>
          )}
          {failedStep === "check" && (
            <p className={`${ui.noticeWarning} ${ui.noticeBody}`}>
              <strong>This plan&apos;s coverage is not reviewed yet</strong>: the check step failed. The coverage table below comes from the tasks
              only. Retry to add the review.
            </p>
          )}
          {failedStep === "repair" && (
            <p className={`${ui.noticeWarning} ${ui.noticeBody}`}>
              <strong>The repair did not finish.</strong> This is the first plan, with the problems the review found. Retry to repair it.
            </p>
          )}
          {run.repaired && run.reasons && (
            <section className={ui.noticeInfo}>
              <h3 className={ui.noticeTitle}>This plan was repaired once</h3>
              <p className={ui.noticeBody}>The first plan had these problems, which the repair was asked to fix:</p>
              <ul className={ui.noticeList}>
                {run.reasons.map((reason, i) => (
                  <li key={i}>{reason}</li>
                ))}
              </ul>
            </section>
          )}
          <PlanView
            brief={run.extracted!.brief}
            plan={run.plan!}
            issues={run.checked?.issues ?? validateForRequest(run.plan!, run.extracted!.brief, run.request)}
            review={run.checked?.review}
          />
          <UsageFooter usage={usage} />
        </>
      ) : (
        run?.extracted && <ExtractedBriefView {...run.extracted} />
      )}
    </>
  );
}

function UsageFooter({ usage }: { usage: UsageSummary }) {
  return (
    <footer className={ui.usage}>
      Usage for this run: {usage.input_tokens} input tokens, {usage.output_tokens} output tokens, {usage.calls}{" "}
      {usage.calls === 1 ? "call" : "calls"}
    </footer>
  );
}
