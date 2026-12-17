import { describe, expect, it } from "vitest";
import { repairReasons } from "@/lib/plan/needs-repair";
import type { Issue } from "@/lib/plan/validate";
import { MAX_REPAIR_REASON_CHARS, MAX_REPAIR_REASONS, RepairStepInputSchema, type Review } from "@/lib/schemas";
import { brief, plan } from "./fixtures";

const allCovered: Review = {
  verdicts: ["C1", "C2", "C3", "C5"].map((checklistId) => ({ checklistId, verdict: "covered" as const, note: "" })),
  missingRisks: [],
};
const withVerdict = (id: string, verdict: "partial" | "missing", note: string): Review => ({
  ...allCovered,
  verdicts: allCovered.verdicts.map((v) => (v.checklistId === id ? { checklistId: id, verdict, note } : v)),
});

describe("repairReasons", () => {
  it("is empty when there are no errors and every mandatory item is covered (no repair)", () => {
    const warnings: Issue[] = [{ severity: "warning", code: "over-capacity", message: "Ana is over" }];
    expect(repairReasons(warnings, allCovered, brief, plan)).toEqual([]);
  });

  it("lists every validate error", () => {
    const errors: Issue[] = [
      { severity: "error", code: "unknown-assignee", message: "Task T1 is assigned to Zoe" },
      { severity: "error", code: "uncovered-mandatory", message: "Mandatory checklist item C3 has no task" },
    ];
    expect(repairReasons(errors, allCovered, brief, plan)).toEqual(["Task T1 is assigned to Zoe", "Mandatory checklist item C3 has no task"]);
  });

  it("lists mandatory items the review marks partial or missing, with the item text and the note", () => {
    const reasons = repairReasons([], withVerdict("C5", "partial", "No task sorts by lap time"), brief, plan);
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("C5");
    expect(reasons[0]).toContain("Leaderboard is ordered by fastest lap times");
    expect(reasons[0]).toContain("partial");
    expect(reasons[0]).toContain("No task sorts by lap time");
  });

  it("ignores partial or missing verdicts on optional or non-actionable items", () => {
    const optional = { ...brief, checklist: brief.checklist.map((c) => (c.id === "C5" ? { ...c, mandatory: false } : c)) };
    expect(repairReasons([], withVerdict("C5", "missing", "x"), optional, plan)).toEqual([]);
    expect(repairReasons([], withVerdict("C4", "missing", "x"), brief, plan)).toEqual([]);
  });

  it("does not repeat an item validate already reports as having no task", () => {
    const p = structuredClone(plan);
    for (const t of p.tasks) t.covers.checklistIds = t.covers.checklistIds.filter((id) => id !== "C5");
    const errors: Issue[] = [{ severity: "error", code: "uncovered-mandatory", message: "Mandatory checklist item C5 has no task" }];
    const reasons = repairReasons(errors, withVerdict("C5", "missing", "No task"), brief, p);
    expect(reasons).toEqual(["Mandatory checklist item C5 has no task"]);
  });

  it("returns input the repair route accepts: no duplicates, each reason capped, at most MAX_REPAIR_REASONS", () => {
    const many: Issue[] = Array.from({ length: 500 }, (_, i) => ({ severity: "error" as const, code: "x", message: `Problem ${i % 300}` }));
    many.push({ severity: "error", code: "x", message: "y".repeat(5_000) });
    const reasons = repairReasons(many, allCovered, brief, plan);
    expect(reasons.length).toBeLessThanOrEqual(MAX_REPAIR_REASONS);
    expect(new Set(reasons).size).toBe(reasons.length);
    for (const r of reasons) expect(r.length).toBeLessThanOrEqual(MAX_REPAIR_REASON_CHARS);
    expect(reasons.at(-1)).toMatch(/more problems/);
    expect(RepairStepInputSchema.shape.reasons.safeParse(reasons).success).toBe(true);
  });
});

