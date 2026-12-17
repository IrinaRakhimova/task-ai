// Reads and re-validates a pipeline route's JSON body. Never trust the browser.
import { NextResponse } from "next/server";
import type { z } from "zod";
import { BODY_LIMITS, readLimitedText } from "@/lib/http";
import type { RouteStep } from "./errors";

export const failStep = (step: RouteStep, status: number, kind: string, message: string) =>
  NextResponse.json({ step, kind, message }, { status });

export async function readInput<T>(
  request: Request,
  schema: z.ZodType<T>,
  step: RouteStep,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const text = await readLimitedText(request, step === "extract" ? BODY_LIMITS.extract : BODY_LIMITS.pipeline);
  if (!text.ok) {
    return { ok: false, response: failStep(step, 413, "too_large", "The request is too large. Shorten the brief, the checklist or the notes.") };
  }
  let body: unknown;
  try {
    body = JSON.parse(text.text);
  } catch {
    return { ok: false, response: failStep(step, 400, "bad_request", "The request body is not valid JSON.") };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const message = `Invalid request: ${first.path.join(".")} ${first.message}`.trim();
    return { ok: false, response: failStep(step, 400, "bad_request", message) };
  }
  return { ok: true, data: parsed.data };
}
