// Turns any error from a pipeline step into the { step, kind, message } the UI shows.
// Never passes raw error text to the browser.
import Anthropic from "@anthropic-ai/sdk";
import { PipelineError } from "./structured";

// The pipeline steps as the browser sees them, one route each.
export type RouteStep = "extract" | "plan" | "check" | "repair";
export type StepError = { step: RouteStep; kind: string; message: string };

export function toStepError(step: RouteStep, e: unknown): { status: number; error: StepError } {
  if (e instanceof PipelineError) return { status: 502, error: { step, kind: e.kind, message: e.message } };
  if (e instanceof Anthropic.APIError) {
    console.error(`${step}: Anthropic API error ${e.status}`);
    const status = e.status ?? 0;
    if (status === 429) return { status: 502, error: { step, kind: "rate_limited", message: "The AI service is rate limiting this account (429)." } };
    if (status === 529 || status === 503) return { status: 502, error: { step, kind: "overloaded", message: `The AI service is overloaded (${status}).` } };
    if (status === 401 || status === 403) return { status: 502, error: { step, kind: "auth", message: `The server's API key was rejected (${status}).` } };
    return { status: 502, error: { step, kind: "api", message: `The AI service returned an error (${e.status ?? "no status"}). Try again.` } };
  }
  console.error(`${step}: unexpected error`, e instanceof Error ? e.message : e);
  return { status: 500, error: { step, kind: "internal", message: `Something went wrong in the ${step} step.` } };
}
