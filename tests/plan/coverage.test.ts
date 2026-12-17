import { describe, expect, it } from "vitest";
import { buildCoverage } from "@/lib/plan/coverage";
import { brief, clone, plan } from "./fixtures";

describe("buildCoverage", () => {
  it("lists every checklist item, mandatory first", () => {
    const rows = buildCoverage(brief, plan).rows;
    expect(rows.map((r) => r.item.id)).toEqual(["C1", "C2", "C3", "C5", "C4"]);
  });

  it("gives the task ids that cover each item", () => {
    const rows = buildCoverage(brief, plan).rows;
    expect(rows.find((r) => r.item.id === "C2")?.taskIds).toEqual(["T1"]);
    expect(rows.find((r) => r.item.id === "C5")?.taskIds).toEqual(["T4"]);
  });

  it("flags uncovered items and counts mandatory coverage", () => {
    const p = clone(plan);
    p.tasks[3].covers.checklistIds = [];
    const cov = buildCoverage(brief, p);
    expect(cov.rows.find((r) => r.item.id === "C5")?.uncovered).toBe(true);
    expect(cov.mandatoryTotal).toBe(4);
    expect(cov.mandatoryCovered).toBe(3);
  });

  it("treats a non-actionable item as not needing coverage", () => {
    const c4 = buildCoverage(brief, plan).rows.find((r) => r.item.id === "C4");
    expect(c4?.uncovered).toBe(false);
  });
});
