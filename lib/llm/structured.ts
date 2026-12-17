// callStructured(): stream -> parse -> zod -> one fix-retry. See PLAN.md "Retries and validation".
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { MODELS, STEP_BUDGET_MS, type Step } from "./client";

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
};

export async function callStructured<T>(opts: Options<T>): Promise<{ data: T; usage: Usage; unresolved: string[] }> {
  const { step } = opts;
  const cfg = MODELS[step];
  // Use the SDK helper only for the JSON schema; validate ourselves so a failure
  // gives us the raw text for the fix-retry instead of a thrown error.
  const { type, schema } = zodOutputFormat(opts.schema);
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: opts.user }];
  const usage: Usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, calls: 0 };
  let maxTokens = cfg.maxTokens;
  let raisedLimit = false;
  let fixAsked = false;
  const deadline = Date.now() + (opts.budgetMs ?? STEP_BUDGET_MS);
  const timeout = () =>
    new PipelineError(step, "timeout", "The AI service took too long to answer. Try again, or shorten the brief.");

  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw timeout();
    // One signal per call bounds the SDK's own retries too.
    const signal = AbortSignal.timeout(remaining);
    let message: Anthropic.Message;
    try {
      message = await opts.client.messages
        .stream(
          {
            model: cfg.model,
            max_tokens: maxTokens,
            thinking: { type: "adaptive" },
            output_config: { effort: cfg.effort, format: { type, schema } },
            system: opts.system,
            messages: [...messages],
          },
          { signal, timeout: remaining },
        )
        .finalMessage();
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

    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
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
      { role: "assistant", content: message.content },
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

function addUsage(total: Usage, u: Anthropic.Usage) {
  total.input_tokens += u.input_tokens;
  total.output_tokens += u.output_tokens;
  total.cache_read_input_tokens += u.cache_read_input_tokens ?? 0;
  total.cache_creation_input_tokens += u.cache_creation_input_tokens ?? 0;
  total.calls += 1;
}
