// Reads and re-validates a pipeline route's JSON body. Never trust the browser.
import { NextResponse } from "next/server";
import type { z } from "zod";
import type { RouteStep } from "./errors";

export const failStep = (step: RouteStep, status: number, kind: string, message: string) =>
  NextResponse.json({ step, kind, message }, { status });

export async function readInput<T>(
  request: Request,
  schema: z.ZodType<T>,
  step: RouteStep,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let body: unknown;
  try {
    body = await request.json();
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
