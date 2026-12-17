// callStructured(): stream -> parse -> zod -> one fix-retry. See PLAN.md "Retries and validation".
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { FALLBACK_BETA, MODELS, STEP_BUDGET_MS, type Step } from "./client";

export type PipelineErrorKind = "refusal" | "max_tokens" | "invalid_output" | "timeout";

export class PipelineError extends Error {
  constructor(
    readonly step: Step,
    readonly kind: PipelineErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "PipelineError";
  }
}

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  calls: number;
};

export type Progress = { phase: "thinking"; attempt: number } | { phase: "writing"; chars: number; attempt: number };

type Options<T> = {
  client: Anthropic;
  step: Step;
  schema: z.ZodType<T>;
  system: string;
  user: string;
  // Extra checks zod can't express (e.g. verbatim quotes). Issues trigger the
  // fix-retry; any left after it are returned as `unresolved`, not thrown.
  check?: (data: T) => string[];
  // Time for the whole call, retries included. Defaults to STEP_BUDGET_MS.
  budgetMs?: number;
  // Live progress from the stream; attempt counts the max_tokens and fix retries.
  onProgress?: (p: Progress) => void;
};

// The few fields of a message we read. Plain and beta messages both fit.
type Block = { type: string; text?: string };
type Message = {
  content: Block[];
  stop_reason: string | null;
  usage: Anthropic.Usage & { iterations?: Anthropic.Usage[] | null };
};
type StreamLike = {
  on(event: "thinking" | "text", fn: (delta: string, snapshot: string) => void): unknown;
  finalMessage(): Promise<Message>;
};

const SIMULATED_KINDS: PipelineErrorKind[] = ["refusal", "max_tokens", "invalid_output", "timeout"];

// For manual testing of error paths: SIMULATE_LLM_FAILURE="plan:timeout" (a comma-separated
// list of step:kind) makes that step fail at once, without calling the API.
function simulatedFailure(step: Step): PipelineError | null {
  for (const entry of (process.env.SIMULATE_LLM_FAILURE ?? "").split(",")) {
    const [s, kind] = entry.trim().split(":");
    if (s === step && SIMULATED_KINDS.includes(kind as PipelineErrorKind)) {
      console.warn(`SIMULATE_LLM_FAILURE: failing ${step} with ${kind}`);
      return new PipelineError(step, kind as PipelineErrorKind, `Simulated ${kind} failure (SIMULATE_LLM_FAILURE is set on the server).`);
    }
  }
  return null;
}

export async function callStructured<T>(opts: Options<T>): Promise<{ data: T; usage: Usage; unresolved: string[] }> {
  const { step } = opts;
  const simulated = simulatedFailure(step);
  if (simulated) throw simulated;
  const cfg = MODELS[step];
  // Use the SDK helper only for the JSON schema; validate ourselves so a failure
  // gives us the raw text for the fix-retry instead of a thrown error.
  const { type, schema } = zodOutputFormat(opts.schema);
  const messages: { role: "user" | "assistant"; content: unknown }[] = [{ role: "user", content: opts.user }];
  const usage: Usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, calls: 0 };
  let maxTokens = cfg.maxTokens;
  let raisedLimit = false;
  let fixAsked = false;
  let attempt = 0;
  const deadline = Date.now() + (opts.budgetMs ?? STEP_BUDGET_MS);
  const timeout = () =>
    new PipelineError(step, "timeout", "The AI service took too long to answer. Try again, or shorten the brief.");

  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw timeout();
    attempt += 1;
    // One signal per call bounds the SDK's own retries too.
    const signal = AbortSignal.timeout(remaining);
    const params = {
      model: cfg.model,
      max_tokens: maxTokens,
      thinking: { type: "adaptive" },
      output_config: { effort: cfg.effort, format: { type, schema } },
      system: opts.system,
      messages: [...messages],
      // Opus steps: on a refusal the API retries on the recommended model, in the same call.
      ...(cfg.fallback ? { fallbacks: "default", betas: [FALLBACK_BETA] } : {}),
    };
    const api = (cfg.fallback ? opts.client.beta.messages : opts.client.messages) as unknown as {
      stream(p: typeof params, o: { signal: AbortSignal; timeout: number }): StreamLike;
    };
    let message: Message;
    try {
      const stream = api.stream(params, { signal, timeout: remaining });
      if (opts.onProgress) {
        const report = opts.onProgress;
        const n = attempt;
        stream.on("thinking", () => report({ phase: "thinking", attempt: n }));
        stream.on("text", (_delta, snapshot) => report({ phase: "writing", chars: snapshot.length, attempt: n }));
      }
      message = await stream.finalMessage();
    } catch (e) {
      if (signal.aborted) throw timeout();
      throw e;
    }
    addUsage(usage, message.usage);

    if (message.stop_reason === "refusal") {
      throw new PipelineError(step, "refusal", "The model declined to process this request.");
    }
    if (message.stop_reason === "max_tokens") {
      if (raisedLimit) throw new PipelineError(step, "max_tokens", `The response was cut off at ${maxTokens} tokens.`);
      raisedLimit = true;
      maxTokens *= 2;
      continue;
    }

    // After a mid-output fallback the text is split across blocks; joined, it is one answer.
    const text = message.content
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("");
    const parsed = parse(text, opts.schema);
    const issues = parsed.ok ? (opts.check?.(parsed.data) ?? []) : parsed.issues;
    if (parsed.ok && issues.length === 0) return { data: parsed.data, usage, unresolved: [] };

    if (fixAsked) {
      if (parsed.ok) return { data: parsed.data, usage, unresolved: issues };
      throw new PipelineError(step, "invalid_output", `The model returned invalid output: ${issues.slice(0, 5).join("; ")}`);
    }
    fixAsked = true;
    messages.push(
      { role: "assistant", content: echo(message.content) },
      {
        role: "user",
        content: `Your JSON has these problems:\n${issues.map((i) => `- ${i}`).join("\n")}\n\nReturn the complete corrected JSON. Keep everything that was already correct.`,
      },
    );
  }
}

function parse<T>(text: string, schema: z.ZodType<T>): { ok: true; data: T } | { ok: false; issues: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { ok: false, issues: [`The response was not valid JSON (${(e as Error).message})`] };
  }
  const result = schema.safeParse(json);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, issues: result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
}

// What to send back as the assistant turn for a fix-retry. After a fallback,
// thinking from before the last fallback block belongs to a model that is no
// longer answering: drop it, and keep the fallback block where it was.
function echo(content: Block[]): Block[] {
  const last = content.map((b) => b.type).lastIndexOf("fallback");
  return content.filter((b, i) => i > last || !(b.type === "thinking" || b.type === "redacted_thinking"));
}

// With a fallback, top-level usage covers only the model that answered;
// usage.iterations lists every attempt, and is what gets billed.
function addUsage(total: Usage, u: Message["usage"]) {
  const parts = u.iterations?.length ? u.iterations : [u];
  for (const p of parts) {
    total.input_tokens += p.input_tokens;
    total.output_tokens += p.output_tokens;
    total.cache_read_input_tokens += p.cache_read_input_tokens ?? 0;
    total.cache_creation_input_tokens += p.cache_creation_input_tokens ?? 0;
  }
  total.calls += 1;
}
