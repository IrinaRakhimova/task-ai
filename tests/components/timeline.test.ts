import { describe, expect, it } from "vitest";
import { timelineLayout } from "@/app/components/PlanView/timeline";

const m = (id: string, start: string, end: string) => ({ id, start, end });

describe("timelineLayout", () => {
  it("gives each milestone the days until the next one starts (the last one: to its end), and a week as a share of that", () => {
    const out = timelineLayout([m("M1", "2027-01-11", "2027-01-25"), m("M2", "2027-01-26", "2027-02-15"), m("M3", "2027-02-16", "2027-03-01")]);
    expect(out.milestones.map((x) => x.id)).toEqual(["M1", "M2", "M3"]);
    expect(out.days).toEqual([15, 21, 14]);
    expect(out.weekPct[1]).toBeCloseTo((7 / 21) * 100);
  });

  it("orders milestones by start date", () => {
    const out = timelineLayout([m("M2", "2027-02-01", "2027-02-10"), m("M1", "2027-01-01", "2027-01-31")]);
    expect(out.milestones.map((x) => x.id)).toEqual(["M1", "M2"]);
  });

  it("gives overlapping or same-day milestones at least one day", () => {
    const out = timelineLayout([m("M1", "2027-01-01", "2027-01-10"), m("M2", "2027-01-01", "2027-01-05")]);
    expect(out.days.every((d) => d >= 1)).toBe(true);
  });

  it("handles no milestones", () => {
    expect(timelineLayout([])).toEqual({ milestones: [], days: [], weekPct: [] });
  });
});
