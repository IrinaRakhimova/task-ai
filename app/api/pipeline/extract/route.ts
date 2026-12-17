import { NextResponse } from "next/server";
import { getClient } from "@/lib/llm/client";
import { toStepError } from "@/lib/llm/errors";
import { runExtract } from "@/lib/llm/extract";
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
    const { status, error } = toStepError("extract", e);
    return fail(status, error.kind, error.message);
  }
}
