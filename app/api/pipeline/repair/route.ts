import { getClient } from "@/lib/llm/client";
import { streamStep } from "@/lib/llm/ndjson";
import { runRepair } from "@/lib/llm/repair";
import { readInput } from "@/lib/llm/route-input";
import { RepairStepInputSchema } from "@/lib/schemas";

// Vercel Hobby allows up to 300 s per function (fluid compute).
export const maxDuration = 300;

// Step 4: one repair pass. Streams progress, then { type: "result", plan, usage }
// (see lib/llm/ndjson.ts). The caller runs the check step on the repaired plan
// next, which re-validates it and reviews it; there is never a second repair.
export async function POST(request: Request) {
  const input = await readInput(request, RepairStepInputSchema, "repair");
  if (!input.ok) return input.response;
  const { request: req, brief, plan, reasons } = input.data;
  return streamStep("repair", (onProgress) => runRepair(req, brief, plan, reasons, { client: getClient(), onProgress }));
}
