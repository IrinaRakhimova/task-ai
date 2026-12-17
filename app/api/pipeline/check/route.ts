import { NextResponse } from "next/server";
import { getClient } from "@/lib/llm/client";
import { toStepError } from "@/lib/llm/errors";
import { runReview } from "@/lib/llm/review";
import { failStep, readInput } from "@/lib/llm/route-input";
import { computeCapacity } from "@/lib/plan/capacity";
import { validatePlan } from "@/lib/plan/validate";
import { CheckStepInputSchema } from "@/lib/schemas";

// Vercel Hobby allows up to 300 s per function (fluid compute).
export const maxDuration = 300;

// Step 3: deterministic checks (3a) plus the Haiku review (3b).
// Returns { issues, review, usage }; whether to repair is decided by the caller.
export async function POST(request: Request) {
  const input = await readInput(request, CheckStepInputSchema, "check");
  if (!input.ok) return input.response;
  const { request: req, brief, plan } = input.data;

  const issues = validatePlan(plan, {
    brief,
    team: req.team,
    startDate: req.startDate,
    deadline: req.deadline,
    capacity: computeCapacity(req),
  });
  try {
    const { review, usage } = await runReview(brief, plan, { client: getClient() });
    return NextResponse.json({ issues, review, usage });
  } catch (e) {
    const { status, error } = toStepError("check", e);
    return failStep("check", status, error.kind, error.message);
  }
}
