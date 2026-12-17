import { NextResponse } from "next/server";
import { getClient } from "@/lib/llm/client";
import { toStepError } from "@/lib/llm/errors";
import { runPlan } from "@/lib/llm/plan";
import type { Progress } from "@/lib/llm/structured";
import { PlanStepInputSchema } from "@/lib/schemas";

// Vercel Hobby allows up to 300 s per function (fluid compute).
export const maxDuration = 300;

// Writing progress is sent at most this often; phase changes are sent at once.
const PROGRESS_EVERY_MS = 1_000;

const fail = (status: number, kind: string, message: string) =>
  NextResponse.json({ step: "plan", kind, message }, { status });

// Streams newline-delimited JSON: { type: "progress", ... } lines while Opus
// works, then one { type: "result", plan, usage } or { type: "error", step, kind, message }.
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "bad_request", "The request body is not valid JSON.");
  }
  // Never trust the browser: re-parse the request and step 1's output with zod.
  const parsed = PlanStepInputSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return fail(400, "bad_request", `Invalid request: ${first.path.join(".")} ${first.message}`.trim());
  }
  const { request: req, brief } = parsed.data;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      let last: { key: string; at: number } | undefined;
      const onProgress = (p: Progress) => {
        const key = `${p.attempt}:${p.phase}`;
        const now = Date.now();
        if (last && last.key === key && now - last.at < PROGRESS_EVERY_MS) return;
        last = { key, at: now };
        send({ type: "progress", ...p });
      };

      try {
        const { plan, usage } = await runPlan(req, brief, { client: getClient(), onProgress });
        send({ type: "result", plan, usage });
      } catch (e) {
        send({ type: "error", ...toStepError("plan", e).error });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
