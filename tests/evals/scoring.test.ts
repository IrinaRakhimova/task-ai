import { describe, expect, it } from "vitest";
import { computeCapacity } from "@/lib/plan/capacity";
import { costUsd, formatTable, scoreRun, withTimeout, type CaseRun } from "@/evals/scoring";
import type { Usage } from "@/lib/llm/structured";
import { brief, input, plan } from "../plan/fixtures";

const usage = (input_tokens: number, output_tokens: number, extra: Partial<Usage> = {}): Usage => ({
  input_tokens,
  output_tokens,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  calls: 1,
  ...extra,
});

const allCovered = {
  verdicts: ["C1", "C2", "C3", "C5"].map((checklistId) => ({ checklistId, verdict: "covered" as const, note: "" })),
  missingRisks: [],
};

function run(overrides: Partial<CaseRun> = {}): CaseRun {
  return {
    name: "racetrack",
    brief,
    warnings: [],
    plan,
    issues: [],
    review: allCovered,
    capacity: computeCapacity(input),
    repaired: false,
    calls: [
      { step: "extract", usage: usage(10_000, 8_000), ms: 25_000 },
      { step: "plan", usage: usage(10_000, 12_000), ms: 100_000 },
      { step: "review", usage: usage(5_000, 2_000), ms: 15_000 },
    ],
    totalMs: 140_000,
    ...overrides,
  };
}

describe("costUsd", () => {
  it("prices each model per million tokens, including cache reads and writes", () => {
    expect(costUsd("claude-opus-5-5", usage(1_000_000, 1_000_000))).toBeCloseTo(24);
    expect(costUsd("claude-haiku-5-5", usage(1_000_000, 1_000_000))).toBeCloseTo(0.6);
    expect(costUsd("claude-opus-5-5", usage(0, 0, { cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 }))).toBeCloseTo(5.2);
  });

  it("refuses to guess the price of an unknown model", () => {
    expect(() => costUsd("claude-unknown", usage(1, 1))).toThrow(/claude-unknown/);
  });
});

describe("scoreRun", () => {
  it("scores coverage, quotes, errors, overrun, time and cost", () => {
    const s = scoreRun(run(), {});
    expect(s.checklist).toBe(brief.checklist.length);
    expect(s.mandatoryCoveragePct).toBe(100);
    expect(s.reviewCoveredPct).toBe(100);
    expect(s.quoteValidityPct).toBe(100);
    expect(s.errors).toBe(0);
    expect(s.maxStepSec).toBe(100);
    expect(s.totalSec).toBe(140);
    // extract and review on Haiku, plan on Opus
    expect(s.costUsd).toBeCloseTo(0.001 + 0.004 + 0.04 + 0.24 + 0.0005 + 0.001);
    expect(s.failures).toEqual([]);
  });

  it("counts mandatory items left uncovered by the tasks, and review verdicts that are not 'covered'", () => {
    const p = structuredClone(plan);
    for (const t of p.tasks) t.covers.checklistIds = t.covers.checklistIds.filter((id) => id !== "C5");
    const review = { ...allCovered, verdicts: allCovered.verdicts.map((v) => (v.checklistId === "C1" ? { ...v, verdict: "partial" as const } : v)) };
    const s = scoreRun(run({ plan: p, review }), {});
    expect(s.mandatoryCoveragePct).toBe(75);
    expect(s.reviewCoveredPct).toBe(75);
  });

  it("gives no coverage score when there is no checklist", () => {
    const s = scoreRun(run({ brief: { ...brief, checklist: [] }, review: { verdicts: [], missingRisks: [] } }), {});
    expect(s.mandatoryCoveragePct).toBeNull();
    expect(s.reviewCoveredPct).toBeNull();
  });

  it("measures quote validity from the items extract had to drop", () => {
    const kept = brief.requirements.length + brief.checklist.length + brief.constraints.length;
    const s = scoreRun(run({ warnings: ['Dropped checklist item "x": its quote was not found', "Something else"] }), {});
    expect(s.quoteValidityPct).toBeCloseTo((kept / (kept + 1)) * 100);
  });

  it("measures the worst capacity overrun across the team, as a percentage", () => {
    const capacity = { weeks: 1, perPerson: [{ name: "Ana", totalHours: 10 }, { name: "Ben", totalHours: 1000 }] };
    const anaHours = plan.tasks.filter((t) => t.assignee === "Ana").reduce((h, t) => h + t.estimateHours, 0);
    const s = scoreRun(run({ capacity }), {});
    expect(s.overrunPct).toBeCloseTo((anaHours / 10 - 1) * 100);
    expect(scoreRun(run(), {}).overrunPct).toBe(0);
  });

  it("lists every expectation the case misses", () => {
    const issues = [{ severity: "error" as const, code: "unknown-assignee", message: "x" }];
    const capacity = { weeks: 1, perPerson: [{ name: "Ana", totalHours: 1 }, { name: "Ben", totalHours: 1 }] };
    const s = scoreRun(run({ issues, capacity }), {
      maxErrors: 0,
      maxOverrunPct: 10,
      minMandatoryCoveragePct: 100,
      emptyChecklist: true,
      riskPattern: "no such risk words",
    });
    expect(s.failures).toHaveLength(4);
    expect(s.failures.join(" ")).toMatch(/error/);
    expect(s.failures.join(" ")).toMatch(/overrun/);
    expect(s.failures.join(" ")).toMatch(/checklist/);
    expect(s.failures.join(" ")).toMatch(/risk/);
  });

  it("passes the risk check when a plan risk or its mitigation matches", () => {
    const s = scoreRun(run(), { riskPattern: plan.risks[0].mitigation.split(" ").slice(0, 2).join(" ") });
    expect(s.failures).toEqual([]);
  });
});

describe("formatTable", () => {
  it("prints a header and one aligned row per case, with PASS or FAIL", () => {
    const ok = scoreRun(run(), {});
    const bad = scoreRun(run({ name: "solo", brief: { ...brief, checklist: [] }, review: { verdicts: [], missingRisks: [] } }), { maxErrors: -1 });
    const lines = formatTable([ok, bad]).split("\n");
    expect(lines[0]).toMatch(/case.*coverage.*quotes.*errors.*overrun.*time.*cost.*result/i);
    const row = lines.find((l) => l.startsWith("racetrack"))!;
    expect(row).toMatch(/100%/);
    expect(row).toMatch(/\$0\.29/);
    expect(row).toMatch(/PASS/);
    const solo = lines.find((l) => l.startsWith("solo"))!;
    expect(solo).toMatch(/n\/a/);
    expect(solo).toMatch(/FAIL/);
    const widths = new Set(lines.filter((l) => /PASS|FAIL|result/.test(l)).map((l) => l.indexOf("|")));
    expect(widths.size).toBe(1);
  });
});

describe("review fixes", () => {
  it("scores planned hours per mandatory item, and fails a case whose estimates collapse", () => {
    const total = plan.tasks.reduce((h, t) => h + t.estimateHours, 0);
    const s = scoreRun(run(), { minHoursPerMandatoryItem: 1000 });
    expect(s.hoursPerMandatoryItem).toBeCloseTo(total / 4);
    expect(s.failures.join(" ")).toMatch(/hours per mandatory item/);
    expect(scoreRun(run(), { minHoursPerMandatoryItem: 0.5 }).failures).toEqual([]);
    expect(scoreRun(run({ brief: { ...brief, checklist: [] }, review: { verdicts: [], missingRisks: [] } }), {}).hoursPerMandatoryItem).toBeNull();
  });

  it("fails a case that expects coverage when extract found no mandatory items", () => {
    const optionalOnly = { ...brief, checklist: brief.checklist.map((c) => ({ ...c, mandatory: false })) };
    const s = scoreRun(run({ brief: optionalOnly }), { minMandatoryCoveragePct: 100 });
    expect(s.mandatoryCoveragePct).toBeNull();
    expect(s.failures.join(" ")).toMatch(/no mandatory/i);
  });

  it("shows hours per item, and a case that crashed or timed out as an ERROR row", () => {
    const table = formatTable([scoreRun(run(), {})], [{ name: "racetrack-short", reason: "timed out after 1450 s" }]);
    const lines = table.split("\n");
    expect(lines[0]).toMatch(/h\/item/);
    const row = lines.find((l) => l.startsWith("racetrack-short"))!;
    expect(row).toMatch(/ERROR/);
    expect(table).toMatch(/racetrack-short: timed out after 1450 s/);
    const widths = new Set(lines.filter((l) => /PASS|FAIL|ERROR|result/.test(l)).map((l) => l.indexOf("|")));
    expect(widths.size).toBe(1);
  });
});

describe("withTimeout", () => {
  it("resolves with the work's result when it finishes in time", async () => {
    await expect(withTimeout(Promise.resolve(7), 1_000, "x")).resolves.toBe(7);
  });

  it("rejects with a named timeout error when the work takes too long", async () => {
    const slow = new Promise((r) => setTimeout(r, 1_000));
    await expect(withTimeout(slow, 10, "racetrack")).rejects.toThrow(/racetrack.*timed out/);
  });
});

describe("deferred items (M8)", () => {
  const deferC5 = () => {
    const p = structuredClone(plan);
    for (const t of p.tasks) t.covers.checklistIds = t.covers.checklistIds.filter((id) => id !== "C5");
    p.deferred = [{ checklistId: "C5", reason: "won't fit" }];
    return p;
  };

  it("counts deferred items, and spreads hours over the mandatory items actually planned", () => {
    const p = deferC5();
    const total = p.tasks.reduce((h, t) => h + t.estimateHours, 0);
    const s = scoreRun(run({ plan: p }), {});
    expect(s.deferred).toBe(1);
    expect(s.hoursPerMandatoryItem).toBeCloseTo(total / 3);
  });

  it("checks the expected number of deferred items", () => {
    const p = deferC5();
    expect(scoreRun(run({ plan: p }), { maxDeferred: 0 }).failures.join(" ")).toMatch(/deferred/);
    expect(scoreRun(run(), { minDeferred: 1 }).failures.join(" ")).toMatch(/deferred/);
    expect(scoreRun(run({ plan: p }), { minDeferred: 1, maxDeferred: 5 }).failures).toEqual([]);
  });

  it("shows the deferred count in the table", () => {
    expect(formatTable([scoreRun(run({ plan: deferC5() }), {})]).split("\n")[0]).toMatch(/deferred/);
  });
});

