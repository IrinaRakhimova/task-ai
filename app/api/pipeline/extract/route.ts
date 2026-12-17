import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getClient } from "@/lib/llm/client";
import { runExtract } from "@/lib/llm/extract";
import { PipelineError } from "@/lib/llm/structured";
import { PlanRequestSchema } from "@/lib/schemas";

// Vercel Hobby allows up to 300 s per function (fluid compute).
export const maxDuration = 300;

const fail = (status: number, kind: string, message: string) =>
  NextResponse.json({ step: "extract", kind, message }, { status });

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "bad_request", "The request body is not valid JSON.");
  }
  // Never trust the browser: re-parse the input with zod.
  const parsed = PlanRequestSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return fail(400, "bad_request", `Invalid request: ${first.path.join(".")} ${first.message}`.trim());
  }

  try {
    const result = await runExtract(parsed.data, { client: getClient() });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof PipelineError) return fail(502, e.kind, e.message);
    if (e instanceof Anthropic.APIError) {
      console.error(`extract: Anthropic API error ${e.status}`);
      return fail(502, "api", `The AI service returned an error (${e.status ?? "no status"}). Try again.`);
    }
    console.error("extract: unexpected error", e instanceof Error ? e.message : e);
    return fail(500, "internal", "Something went wrong while extracting the brief.");
  }
}
