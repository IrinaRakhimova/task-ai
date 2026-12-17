import { getClient } from "@/lib/llm/client";
import { streamStep } from "@/lib/llm/ndjson";
import { runPlan } from "@/lib/llm/plan";
import { readInput } from "@/lib/llm/route-input";
import { PlanStepInputSchema } from "@/lib/schemas";

// Vercel Hobby allows up to 300 s per function (fluid compute).
export const maxDuration = 300;

// Streams progress while Opus plans, then { type: "result", plan, usage } (see lib/llm/ndjson.ts).
export async function POST(request: Request) {
  const input = await readInput(request, PlanStepInputSchema, "plan");
  if (!input.ok) return input.response;
  const { request: req, brief } = input.data;
  return streamStep("plan", (onProgress) => runPlan(req, brief, { client: getClient(), onProgress }));
}
