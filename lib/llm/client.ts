// Server only. The one place to change models and per-step settings.
import Anthropic from "@anthropic-ai/sdk";

export type Step = "extract" | "plan" | "review" | "repair";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export const MODELS: Record<Step, { model: string; effort: Effort; maxTokens: number }> = {
  extract: { model: "claude-haiku-5-5", effort: "low", maxTokens: 32_000 },
  plan: { model: "claude-opus-5-5", effort: "high", maxTokens: 32_000 },
  review: { model: "claude-haiku-5-5", effort: "medium", maxTokens: 16_000 },
  repair: { model: "claude-opus-5-5", effort: "high", maxTokens: 32_000 },
};

// Vercel Hobby functions can run for at most 300 s (fluid compute), and each
// route sets maxDuration = 300. Keep one API attempt below that.
export const SDK_TIMEOUT_MS = 280_000;

let client: Anthropic | undefined;

// Credentials come from the environment: ANTHROPIC_API_KEY on Vercel,
// or an `ant auth login` profile / ANTHROPIC_API_KEY locally.
export function getClient(): Anthropic {
  client ??= new Anthropic({ timeout: SDK_TIMEOUT_MS, maxRetries: 2 });
  return client;
}
