import { describe, expect, it } from "vitest";
import { computeCapacity } from "@/lib/plan/capacity";
import { input } from "./fixtures";

describe("computeCapacity", () => {
  it("counts whole weeks in the window, rounding a partial week up", () => {
    // 2027-01-11 .. 2027-03-01 is 49 days = exactly 7 weeks
    expect(computeCapacity(input).weeks).toBe(7);
    const partial = { ...input, deadline: "2027-01-19" }; // 8 days
    expect(computeCapacity(partial).weeks).toBe(2);
  });

  it("gives each person weeks x hours per week", () => {
    const cap = computeCapacity(input);
    expect(cap.perPerson).toEqual([
      { name: "Ana", totalHours: 70 },
      { name: "Ben", totalHours: 56 },
    ]);
  });

  it("never returns less than one week", () => {
    expect(computeCapacity({ ...input, deadline: "2027-01-12" }).weeks).toBe(1);
  });
});
