// Deterministic scorers for eval runs. No API calls: everything here is unit-tested.
import { MODELS, type Step } from "@/lib/llm/client";
import type { Usage } from "@/lib/llm/structured";
import type { Capacity } from "@/lib/plan/capacity";
import { buildCoverage } from "@/lib/plan/coverage";
import type { Issue } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan, Review } from "@/lib/schemas";

// USD per million tokens, from the model pages on platform.claude.com (checked 2026-12-17).
// Haiku 5.5 costs more above 100k prompt tokens; the input caps keep every call far below that.
// Cache writes are priced at the 5-minute rate.
export const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export function costUsd(model: string, u: Usage): number {
  const p = PRICES[model];
  if (!p) throw new Error(`No price for model ${model}: add it to PRICES in evals/scoring.ts`);
  return (
    (u.input_tokens * p.input +
      u.output_tokens * p.output +
      u.cache_read_input_tokens * p.cacheRead +
      u.cache_creation_input_tokens * p.cacheWrite) /
    1_000_000
  );
}

// Everything one case produced, as the browser would end up with it.
export type CaseRun = {
  name: string;
  brief: ExtractedBrief;
  warnings: string[]; // from extract
  plan: Plan; // final plan, repaired if a repair ran
  issues: Issue[]; // validate on the final plan
  review: Review; // review of the final plan
  capacity: Capacity;
  repaired: boolean;
  calls: { step: Step; usage: Usage; ms: number }[]; // one per pipeline call, in order
  totalMs: number;
};

// What a case must reach to pass. Leave a field out to not check it.
export type Expect = {
  minMandatoryCoveragePct?: number;
  maxErrors?: number;
  maxOverrunPct?: number;
  minQuoteValidityPct?: number;
  emptyChecklist?: boolean;
  riskPattern?: string; // case-insensitive regex; some plan risk or mitigation must match
  // Catches estimates squeezed to fit a deadline: the full racetrack plan has about 1.6 h per item.
  minHoursPerMandatoryItem?: number;
  // Checklist items the plan says won't fit before the deadline.
  minDeferred?: number;
  maxDeferred?: number;
};

export type Score = {
  name: string;
  checklist: number;
  mandatoryCoveragePct: number | null; // by the tasks' covers; null without mandatory items
  reviewCoveredPct: number | null; // mandatory items the review calls "covered"
  quoteValidityPct: number;
  errors: number;
  warnings: number;
  overrunPct: number; // worst person, 0 when everyone fits
  hoursPerMandatoryItem: number | null; // all planned hours / mandatory items covered by tasks
  deferred: number; // checklist items the plan says won't fit
  repaired: boolean;
  maxStepSec: number; // longest single call: compare with the 280 s step budget
  totalSec: number;
  costUsd: number;
  failures: string[];
};

const pct = (part: number, whole: number) => (whole === 0 ? null : (part / whole) * 100);

export function scoreRun(run: CaseRun, expect: Expect): Score {
  const { brief, plan, review } = run;
  const coverage = buildCoverage(brief, plan);
  const mandatory = brief.checklist.filter((c) => c.mandatory && c.actionable).map((c) => c.id);
  const reviewCovered = review.verdicts.filter((v) => v.verdict === "covered" && mandatory.includes(v.checklistId)).length;

  // Extract drops an item whose quote is not in the source, and says so in a warning.
  const kept = brief.requirements.length + brief.checklist.length + brief.constraints.length;
  const dropped = run.warnings.filter((w) => w.startsWith("Dropped ")).length;

  const overrunPct = Math.max(
    0,
    ...run.capacity.perPerson.map((p) => {
      const hours = plan.tasks.filter((t) => t.assignee === p.name).reduce((h, t) => h + t.estimateHours, 0);
      return p.totalHours > 0 ? (hours / p.totalHours - 1) * 100 : 0;
    }),
  );

  const score: Score = {
    name: run.name,
    checklist: brief.checklist.length,
    mandatoryCoveragePct: pct(coverage.mandatoryCovered, coverage.mandatoryTotal),
    reviewCoveredPct: pct(reviewCovered, mandatory.length),
    quoteValidityPct: pct(kept, kept + dropped) ?? 100,
    errors: run.issues.filter((i) => i.severity === "error").length,
    warnings: run.issues.filter((i) => i.severity === "warning").length,
    overrunPct,
    // Over the items actually planned, so deferring work doesn't make the estimates look squeezed.
    hoursPerMandatoryItem: coverage.mandatoryCovered ? plan.tasks.reduce((h, t) => h + t.estimateHours, 0) / coverage.mandatoryCovered : null,
    deferred: plan.deferred?.length ?? 0,
    repaired: run.repaired,
    maxStepSec: Math.max(0, ...run.calls.map((c) => c.ms)) / 1000,
    totalSec: run.totalMs / 1000,
    costUsd: run.calls.reduce((sum, c) => sum + costUsd(MODELS[c.step].model, c.usage), 0),
    failures: [],
  };

  const f = score.failures;
  if (expect.minMandatoryCoveragePct !== undefined) {
    // No mandatory items at all means extract lost the checklist: that is a failure, not 100%.
    if (score.mandatoryCoveragePct === null) f.push("no mandatory checklist items were extracted");
    else if (score.mandatoryCoveragePct < expect.minMandatoryCoveragePct)
      f.push(`mandatory coverage ${fmtPct(score.mandatoryCoveragePct)} < ${expect.minMandatoryCoveragePct}%`);
  }
  if (expect.minHoursPerMandatoryItem !== undefined && score.hoursPerMandatoryItem !== null && score.hoursPerMandatoryItem < expect.minHoursPerMandatoryItem)
    f.push(`${score.hoursPerMandatoryItem.toFixed(2)} hours per mandatory item < ${expect.minHoursPerMandatoryItem}: estimates were squeezed to fit`);
  if (expect.maxErrors !== undefined && score.errors > expect.maxErrors) f.push(`${score.errors} validate errors > ${expect.maxErrors}`);
  if (expect.maxOverrunPct !== undefined && score.overrunPct > expect.maxOverrunPct)
    f.push(`capacity overrun ${score.overrunPct.toFixed(0)}% > ${expect.maxOverrunPct}%`);
  if (expect.minQuoteValidityPct !== undefined && score.quoteValidityPct < expect.minQuoteValidityPct)
    f.push(`quote validity ${score.quoteValidityPct.toFixed(0)}% < ${expect.minQuoteValidityPct}%`);
  if (expect.minDeferred !== undefined && score.deferred < expect.minDeferred)
    f.push(`${score.deferred} deferred items < ${expect.minDeferred}: the plan should say what won't fit`);
  if (expect.maxDeferred !== undefined && score.deferred > expect.maxDeferred)
    f.push(`${score.deferred} deferred items > ${expect.maxDeferred}`);
  if (expect.emptyChecklist && score.checklist > 0) f.push(`checklist has ${score.checklist} items, expected none`);
  if (expect.riskPattern) {
    const re = new RegExp(expect.riskPattern, "i");
    if (!plan.risks.some((r) => re.test(r.risk) || re.test(r.mitigation))) f.push(`no risk matches /${expect.riskPattern}/`);
  }
  return score;
}

const fmtPct = (v: number | null) => (v === null ? "n/a" : `${Math.round(v)}%`);

export type Crashed = { name: string; reason: string };

export function formatTable(scores: Score[], crashed: Crashed[] = []): string {
  const header = ["case", "items", "coverage", "deferred", "review ok", "quotes", "errors", "warn", "overrun", "h/item", "repaired", "max step", "time", "cost", "result"];
  const rows = scores.map((s) => [
    s.name,
    String(s.checklist),
    fmtPct(s.mandatoryCoveragePct),
    String(s.deferred),
    fmtPct(s.reviewCoveredPct),
    fmtPct(s.quoteValidityPct),
    String(s.errors),
    String(s.warnings),
    `${Math.round(s.overrunPct)}%`,
    s.hoursPerMandatoryItem === null ? "n/a" : s.hoursPerMandatoryItem.toFixed(1),
    s.repaired ? "yes" : "no",
    `${Math.round(s.maxStepSec)} s`,
    `${Math.round(s.totalSec)} s`,
    `$${s.costUsd.toFixed(2)}`,
    s.failures.length ? "FAIL" : "PASS",
  ]);
  // A case with no score still gets a row, so it can't silently drop out of the table.
  for (const c of crashed) rows.push([c.name, ...header.slice(1, -1).map(() => "—"), "ERROR"]);
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join(" | ");
  const out = [line(header), widths.map((w) => "-".repeat(w)).join("-|-"), ...rows.map(line)];
  for (const s of scores) for (const f of s.failures) out.push(`${s.name}: ${f}`);
  for (const c of crashed) out.push(`${c.name}: ${c.reason}`);
  return out.join("\n");
}

// Rejects with a named error if `work` takes longer than `ms`. Used so a slow case
// is recorded before the test runner's own timeout kills it without a trace.
export function withTimeout<T>(work: Promise<T>, ms: number, name: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${name} timed out after ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
