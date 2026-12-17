"use client";

import { useState } from "react";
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

  async function runExtract(req: PlanRequest) {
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
    }
  }

  return (
    <>
      <BriefForm onSubmit={runExtract} />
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
