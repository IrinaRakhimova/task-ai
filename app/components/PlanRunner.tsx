"use client";

import { useRef, useState } from "react";
import type { ExtractedBrief, PlanRequest } from "@/lib/schemas";
import BriefForm from "./BriefForm";
import ExtractedBriefView, { type UsageSummary } from "./ExtractedBriefView";

type ExtractResult = { brief: ExtractedBrief; warnings: string[]; usage: UsageSummary };
type StepError = { step: string; kind: string; message: string };
type Status = "idle" | "running" | "done" | "error";

// Runs the pipeline steps from the browser, one route per step (PLAN.md).
// M4: extract only; later milestones add plan and check.
export default function PlanRunner() {
  const [request, setRequest] = useState<PlanRequest | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [error, setError] = useState<StepError | null>(null);
  // Each extract is a paid LLM call: never run two at once. A ref, not state,
  // so a second submit in the same tick is also blocked.
  const running = useRef(false);

  async function runExtract(req: PlanRequest) {
    if (running.current) return;
    running.current = true;
    setRequest(req);
    setStatus("running");
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/pipeline/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(req),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        setError(body?.message ? body : { step: "extract", kind: "http", message: `Request failed (${res.status}).` });
        setStatus("error");
        return;
      }
      setResult(body);
      setStatus("done");
    } catch {
      setError({ step: "extract", kind: "network", message: "Network error. Check your connection and try again." });
      setStatus("error");
    } finally {
      running.current = false;
    }
  }

  return (
    <>
      <BriefForm onSubmit={runExtract} busy={status === "running"} />
      {status === "running" && <p role="status">Step 1 of 3: reading the brief…</p>}
      {status === "error" && error && (
        <div role="alert" style={{ color: "crimson" }}>
          <p>
            Step &quot;{error.step}&quot; failed: {error.message}
          </p>
          <button type="button" onClick={() => request && runExtract(request)}>
            Retry
          </button>
        </div>
      )}
      {status === "done" && result && <ExtractedBriefView {...result} />}
    </>
  );
}
