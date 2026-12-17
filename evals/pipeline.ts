// Runs one eval case through the pipeline as the browser does:
// extract → plan → check → (repair → check), at most one repair. Real API calls.
import { getClient, type Step } from "@/lib/llm/client";
import { runExtract } from "@/lib/llm/extract";
import { runPlan } from "@/lib/llm/plan";
import { runRepair } from "@/lib/llm/repair";
import { runReview } from "@/lib/llm/review";
import type { Usage } from "@/lib/llm/structured";
import { computeCapacity } from "@/lib/plan/capacity";
import { repairReasons } from "@/lib/plan/needs-repair";
import { validatePlan } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan, PlanRequest } from "@/lib/schemas";
import type { CaseRun } from "./scoring";

type Call = CaseRun["calls"][number];

async function timed<T extends { usage: Usage }>(calls: Call[], step: Step, work: () => Promise<T>): Promise<T> {
  const started = Date.now();
  const out = await work();
  calls.push({ step, usage: out.usage, ms: Date.now() - started });
  return out;
}

// Steps 3 and 4: check, repair at most once, then check the repaired plan.
export async function checkAndRepair(req: PlanRequest, brief: ExtractedBrief, plan: Plan, calls: Call[] = []) {
  const client = getClient();
  const ctx = { brief, team: req.team, startDate: req.startDate, deadline: req.deadline, capacity: computeCapacity(req) };
  const first = await timed(calls, "review", () => runReview(brief, plan, { client }));
  const issues = validatePlan(plan, ctx);
  const reasons = repairReasons(issues, first.review, brief, plan);
  if (!reasons.length) return { plan, review: first.review, issues, repaired: false, reasons };
  const repaired = await timed(calls, "repair", () => runRepair(req, brief, plan, reasons, { client }));
  const second = await timed(calls, "review", () => runReview(brief, repaired.plan, { client }));
  return { plan: repaired.plan, review: second.review, issues: validatePlan(repaired.plan, ctx), repaired: true, reasons };
}

export async function runCase(name: string, req: PlanRequest): Promise<CaseRun> {
  const client = getClient();
  const calls: Call[] = [];
  const started = Date.now();
  const extracted = await timed(calls, "extract", () => runExtract(req, { client }));
  const planned = await timed(calls, "plan", () => runPlan(req, extracted.brief, { client }));
  const checked = await checkAndRepair(req, extracted.brief, planned.plan, calls);
  return {
    name,
    brief: extracted.brief,
    warnings: extracted.warnings,
    plan: checked.plan,
    issues: checked.issues,
    review: checked.review,
    capacity: computeCapacity(req),
    repaired: checked.repaired,
    calls,
    totalMs: Date.now() - started,
  };
}
