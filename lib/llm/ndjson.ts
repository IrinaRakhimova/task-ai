// Streams a long step as newline-delimited JSON: { type: "progress", ... }
// lines while the model works, then one { type: "result", ... } or
// { type: "error", step, kind, message }. The HTTP status is 200 once streaming starts.
import { toStepError, type RouteStep } from "./errors";
import type { Progress } from "./structured";

// Writing progress is sent at most this often; phase changes are sent at once.
const PROGRESS_EVERY_MS = 1_000;

export function streamStep(step: RouteStep, run: (onProgress: (p: Progress) => void) => Promise<object>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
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
        send({ type: "result", ...(await run(onProgress)) });
      } catch (e) {
        send({ type: "error", ...toStepError(step, e).error });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
