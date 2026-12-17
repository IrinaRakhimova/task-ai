"use client";

import { useRef, useState } from "react";
import { computeCapacity } from "@/lib/plan/capacity";
import { validatePlan } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan, PlanRequest } from "@/lib/schemas";
import BriefForm from "./BriefForm";
import ExtractedBriefView, { type UsageSummary } from "./ExtractedBriefView";
import PipelineProgress, { type StepName, type StepProgress } from "./PipelineProgress";
import PlanView from "./PlanView";

type ExtractResult = { brief: ExtractedBrief; warnings: string[]; usage: UsageSummary };
type PlanResult = { plan: Plan; usage: UsageSummary };
type StepError = { step: string; kind: string; message: string };
type Status = { state: "idle" } | { state: "running"; step: StepName } | { state: "error" } | { state: "done" };

const httpError = (step: StepName, status: number): StepError => ({ step, kind: "http", message: `Request failed (${status}).` });
const networkError = (step: StepName): StepError => ({
  step,
  kind: "network",
  message: "Network error. Check your connection and try again.",
});

// Runs the pipeline from the browser, one route per step (PLAN.md): extract,
// then plan. Each step's output is kept, so a failed step is retried on its own.
// M6 adds check and repair.
export default function PlanRunner() {
  const [request, setRequest] = useState<PlanRequest | null>(null);
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [progress, setProgress] = useState<StepProgress | null>(null);
  const [extracted, setExtracted] = useState<ExtractResult | null>(null);
  const [planned, setPlanned] = useState<PlanResult | null>(null);
  const [error, setError] = useState<StepError | null>(null);
  // Each step is a paid LLM call: never run two at once. A ref, not state,
  // so a second submit in the same tick is also blocked.
  const running = useRef(false);

  async function guarded(run: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    try {
      await run();
    } finally {
      running.current = false;
    }
  }

  const fail = (e: StepError) => {
    setError(e);
    setStatus({ state: "error" });
  };

  async function extractStep(req: PlanRequest): Promise<ExtractResult | null> {
    setStatus({ state: "running", step: "extract" });
    setProgress(null);
    try {
      const res = await fetch("/api/pipeline/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(req),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        fail(body?.message ? body : httpError("extract", res.status));
        return null;
      }
      setExtracted(body);
      return body;
    } catch {
      fail(networkError("extract"));
      return null;
    }
  }

  async function planStep(req: PlanRequest, ex: ExtractResult) {
    setStatus({ state: "running", step: "plan" });
    setProgress(null);
    try {
      const res = await fetch("/api/pipeline/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ request: req, brief: ex.brief }),
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        return fail(body?.message ? body : httpError("plan", res.status));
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
          if (event.type === "result") {
            setPlanned({ plan: event.plan, usage: event.usage });
            setStatus({ state: "done" });
            return;
          }
        }
        if (done) break;
      }
      fail({ step: "plan", kind: "network", message: "The connection ended before the plan arrived. Try again." });
    } catch {
      fail(networkError("plan"));
    }
  }

  const start = (req: PlanRequest) =>
    guarded(async () => {
      setRequest(req);
      setError(null);
      setExtracted(null);
      setPlanned(null);
      const ex = await extractStep(req);
      if (ex) await planStep(req, ex);
    });

  // Retry only the step that failed, reusing what earlier steps produced.
  const retry = () =>
    guarded(async () => {
      if (!request) return;
      setError(null);
      if (error?.step === "plan" && extracted) return planStep(request, extracted);
      const ex = await extractStep(request);
      if (ex) await planStep(request, ex);
    });

  const totalUsage = (...parts: (UsageSummary | undefined)[]): UsageSummary =>
    parts.reduce<UsageSummary>(
      (sum, u) => ({
        input_tokens: sum.input_tokens + (u?.input_tokens ?? 0),
        output_tokens: sum.output_tokens + (u?.output_tokens ?? 0),
        calls: sum.calls + (u?.calls ?? 0),
      }),
      { input_tokens: 0, output_tokens: 0, calls: 0 },
    );

  return (
    <>
      <BriefForm onSubmit={start} busy={status.state === "running"} />
      {status.state === "running" && <PipelineProgress step={status.step} progress={progress} />}
      {status.state === "error" && error && (
        <div role="alert" style={{ color: "crimson" }}>
          <p>
            Step &quot;{error.step}&quot; failed: {error.message}
          </p>
          <button type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {status.state === "done" && request && extracted && planned ? (
        <>
          {extracted.warnings.length > 0 && (
            <section>
              <h3>Warnings from reading the brief</h3>
              <ul>
                {extracted.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </section>
          )}
          <PlanView
            brief={extracted.brief}
            plan={planned.plan}
            issues={validatePlan(planned.plan, {
              brief: extracted.brief,
              team: request.team,
              startDate: request.startDate,
              deadline: request.deadline,
              capacity: computeCapacity(request),
            })}
          />
          <UsageFooter usage={totalUsage(extracted.usage, planned.usage)} />
        </>
      ) : (
        extracted && <ExtractedBriefView {...extracted} />
      )}
    </>
  );
}

function UsageFooter({ usage }: { usage: UsageSummary }) {
  return (
    <footer>
      <small>
        Usage for this run: {usage.input_tokens} input tokens, {usage.output_tokens} output tokens, {usage.calls}{" "}
        {usage.calls === 1 ? "call" : "calls"}
      </small>
    </footer>
  );
}
