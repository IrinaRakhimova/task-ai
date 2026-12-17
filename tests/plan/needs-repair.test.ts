import { describe, expect, it } from "vitest";
import { repairReasons } from "@/lib/plan/needs-repair";
import type { Issue } from "@/lib/plan/validate";
import type { Review } from "@/lib/schemas";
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
});
