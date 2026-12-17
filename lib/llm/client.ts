// Server only. The one place to change models and per-step settings.
import Anthropic from "@anthropic-ai/sdk";

export type Step = "extract" | "plan" | "review" | "repair";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

// fallback: retry a refused request on Anthropic's recommended model for that
// refusal category (server-side, beta). Haiku 5.5 has no server-side fallback.
export const MODELS: Record<Step, { model: string; effort: Effort; maxTokens: number; fallback: boolean }> = {
  extract: { model: "claude-haiku-5-5", effort: "low", maxTokens: 32_000, fallback: false },
  plan: { model: "claude-opus-5-5", effort: "high", maxTokens: 32_000, fallback: true },
  review: { model: "claude-haiku-5-5", effort: "medium", maxTokens: 16_000, fallback: false },
  repair: { model: "claude-opus-5-5", effort: "high", maxTokens: 32_000, fallback: true },
};

export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

// Vercel Hobby functions can run for at most 300 s (fluid compute), and each
// route sets maxDuration = 300. callStructured gives the whole step (every SDK
// retry, the max_tokens retry and the fix-retry) one deadline this far ahead,
// leaving 20 s to return a typed error before Vercel kills the function.
export const STEP_BUDGET_MS = 280_000;

let client: Anthropic | undefined;

// Credentials come from the environment: ANTHROPIC_API_KEY on Vercel,
// or an `ant auth login` profile / ANTHROPIC_API_KEY locally.
// SDK retries (429, 5xx, dropped connections) stay on: the step deadline's
// abort signal bounds them, so they can't push a request past maxDuration.
export function getClient(): Anthropic {
  client ??= new Anthropic({ timeout: STEP_BUDGET_MS, maxRetries: 2 });
  return client;
}
