import { describe, expect, it } from "vitest";
import { computeCapacity } from "@/lib/plan/capacity";
import { validateForRequest, validatePlan } from "@/lib/plan/validate";
import { brief, input, plan } from "./fixtures";

describe("validateForRequest", () => {
  it("builds the validate context from the request, the same way everywhere", () => {
    const broken = structuredClone(plan);
    broken.tasks[0].assignee = "Zoe";
    const expected = validatePlan(broken, { brief, team: input.team, startDate: input.startDate, deadline: input.deadline, capacity: computeCapacity(input) });
    expect(validateForRequest(broken, brief, input)).toEqual(expected);
    expect(expected.length).toBeGreaterThan(0);
  });
});
