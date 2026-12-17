// A plan can say some checklist items won't fit before the deadline (M8).
import { describe, expect, it } from "vitest";
import { computeCapacity } from "@/lib/plan/capacity";
import { buildCoverage } from "@/lib/plan/coverage";
import { planToMarkdown } from "@/lib/plan/markdown";
import { repairReasons } from "@/lib/plan/needs-repair";
import { validatePlan } from "@/lib/plan/validate";
import { PlanSchema, type Plan } from "@/lib/schemas";
import { brief, input, plan } from "./fixtures";

// C5 (mandatory) has no task and is deferred with a reason.
function deferC5(): Plan {
  const p = structuredClone(plan);
  for (const t of p.tasks) t.covers.checklistIds = t.covers.checklistIds.filter((id) => id !== "C5");
  p.deferred = [{ checklistId: "C5", reason: "Lap-time sorting does not fit in the hours left" }];
  return p;
}
const ctx = { brief, team: input.team, startDate: input.startDate, deadline: input.deadline, capacity: computeCapacity(input) };
// The fixture plan has 60 h of tasks: 86% of this capacity, so the team is near its limit.
const tightCtx = { ...ctx, capacity: { weeks: 1, perPerson: [{ name: "Ana", totalHours: 35 }, { name: "Ben", totalHours: 35 }] } };
const allCovered = {
  verdicts: ["C1", "C2", "C3", "C5"].map((checklistId) => ({ checklistId, verdict: "covered" as const, note: "" })),
  missingRisks: [],
};

describe("deferred checklist items", () => {
  it("is part of the plan schema, with checklist ids and a reason", () => {
    expect(PlanSchema.safeParse(deferC5()).success).toBe(true);
    expect(PlanSchema.safeParse({ ...plan, deferred: [{ checklistId: "R1", reason: "x" }] }).success).toBe(false);
    expect(PlanSchema.safeParse({ ...plan, deferred: [{ checklistId: "C5", reason: "" }] }).success).toBe(false);
  });

  it("validate: a deferred mandatory item is a warning, not an error, when the team is near capacity", () => {
    const issues = validatePlan(deferC5(), tightCtx);
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(issues).toContainEqual(expect.objectContaining({ severity: "warning", code: "deferred-mandatory" }));
  });

  it("validate: deferring a mandatory item with spare capacity is an error, so repair must plan it", () => {
    // 60 h planned of 126 h (48%): there is time, so the deferral is not justified.
    const p = deferC5();
    const issues = validatePlan(p, ctx);
    expect(issues).toContainEqual(expect.objectContaining({ severity: "error", code: "deferred-with-spare-capacity" }));
    const reasons = repairReasons(issues, allCovered, brief, p);
    expect(reasons.join(" ")).toMatch(/C5/);
  });

  it("validate: the threshold is 80% of the team's total hours", () => {
    const at = (total: number) => ({ ...ctx, capacity: { weeks: 1, perPerson: [{ name: "Ana", totalHours: total / 2 }, { name: "Ben", totalHours: total / 2 }] } });
    const codes = (total: number) => validatePlan(deferC5(), at(total)).map((i) => i.code);
    expect(codes(75)).toContain("deferred-mandatory"); // 60 / 75 = 80%
    expect(codes(76)).toContain("deferred-with-spare-capacity"); // 79%
  });

  it("validate: deferring an unknown item is an error", () => {
    const p = { ...plan, deferred: [{ checklistId: "C99", reason: "x" }] };
    expect(validatePlan(p, ctx)).toContainEqual(expect.objectContaining({ severity: "error", code: "unknown-checklist" }));
  });

  it("coverage: a deferred item is not covered, is not flagged as forgotten, and shows its reason", () => {
    const cov = buildCoverage(brief, deferC5());
    const row = cov.rows.find((r) => r.item.id === "C5")!;
    expect(row.uncovered).toBe(false);
    expect(row.deferred).toBe("Lap-time sorting does not fit in the hours left");
    expect(cov.mandatoryCovered).toBe(3);
    expect(cov.mandatoryDeferred).toBe(1);
  });

  it("repair is not triggered by a deferred item, even when the review calls it missing", () => {
    const review = { ...allCovered, verdicts: allCovered.verdicts.map((v) => (v.checklistId === "C5" ? { ...v, verdict: "missing" as const } : v)) };
    const p = deferC5();
    expect(repairReasons(validatePlan(p, tightCtx), review, brief, p)).toEqual([]);
  });

  it("export lists deferred items with their reasons", () => {
    const md = planToMarkdown(brief, deferC5(), []);
    expect(md).toContain("## Won't fit before the deadline");
    expect(md).toContain("C5");
    expect(md).toContain("Lap-time sorting does not fit in the hours left");
    expect(md).toMatch(/\| C5 .*deferred/);
  });

  it("export has no deferred section when nothing is deferred", () => {
    expect(planToMarkdown(brief, plan, [])).not.toContain("Won't fit");
  });
});

describe("export with the review (M8)", () => {
  it("adds the verdicts to the coverage table and the reviewer's risks", () => {
    const review = {
      verdicts: [{ checklistId: "C1", verdict: "partial" as const, note: "No confirmation step" }],
      missingRisks: ["Nobody owns the demo"],
    };
    const md = planToMarkdown(brief, plan, [], review);
    expect(md).toContain("| Item | Mandatory | Covered by | Review |");
    expect(md).toMatch(/\| C1 .*partial: No confirmation step/);
    expect(md).toContain("Nobody owns the demo");
  });
});
