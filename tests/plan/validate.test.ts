import { describe, expect, it } from "vitest";
import { computeCapacity } from "@/lib/plan/capacity";
import { validatePlan, type Issue } from "@/lib/plan/validate";
import { brief, clone, input, plan } from "./fixtures";

const ctx = () => ({ brief, team: input.team, startDate: input.startDate, deadline: input.deadline, capacity: computeCapacity(input) });
const run = (p: unknown) => validatePlan(p as typeof plan, ctx());
const codes = (issues: Issue[], severity: Issue["severity"]) => issues.filter((i) => i.severity === severity).map((i) => i.code);

describe("validatePlan", () => {
  it("reports no issues for the racetrack fixture", () => {
    expect(run(plan)).toEqual([]);
  });

  describe("errors", () => {
    it("unknown requirement id", () => {
      const p = clone(plan);
      p.tasks[0].covers.requirementIds = ["R9"];
      expect(codes(run(p), "error")).toContain("unknown-requirement");
    });

    it("unknown checklist id", () => {
      const p = clone(plan);
      p.tasks[0].covers.checklistIds = ["C99"];
      expect(codes(run(p), "error")).toContain("unknown-checklist");
    });

    it("unknown milestone id", () => {
      const p = clone(plan);
      p.tasks[0].milestoneId = "M9";
      expect(codes(run(p), "error")).toContain("unknown-milestone");
    });

    it("unknown dependency id", () => {
      const p = clone(plan);
      p.tasks[1].dependsOn = ["T42"];
      expect(codes(run(p), "error")).toContain("unknown-task");
    });

    it("assignee not in the team", () => {
      const p = clone(plan);
      p.tasks[0].assignee = "Zoe";
      expect(codes(run(p), "error")).toContain("unknown-assignee");
    });

    it("mandatory actionable checklist item with no task", () => {
      const p = clone(plan);
      p.tasks[3].covers.checklistIds = []; // C5 is mandatory and actionable
      expect(codes(run(p), "error")).toContain("uncovered-mandatory");
    });

    it("milestone starts before the project start", () => {
      const p = clone(plan);
      p.milestones[0].start = "2027-01-01";
      expect(codes(run(p), "error")).toContain("milestone-outside-window");
    });

    it("milestone ends after the deadline", () => {
      const p = clone(plan);
      p.milestones[2].end = "2027-03-05";
      expect(codes(run(p), "error")).toContain("milestone-outside-window");
    });

    it("milestone ends before it starts", () => {
      const p = clone(plan);
      p.milestones[0].end = "2027-01-01";
      expect(codes(run(p), "error")).toContain("milestone-ends-before-start");
    });

    it("dependency cycle", () => {
      const p = clone(plan);
      p.tasks[0].dependsOn = ["T3"]; // T3 already depends on T1
      expect(codes(run(p), "error")).toContain("dependency-cycle");
    });

    it("duplicate task ids", () => {
      const p = clone(plan);
      p.tasks[1].id = "T1";
      expect(codes(run(p), "error")).toContain("duplicate-id");
    });

    it("duplicate milestone ids", () => {
      const p = clone(plan);
      p.milestones[1].id = "M1";
      expect(codes(run(p), "error")).toContain("duplicate-id");
    });
  });

  describe("warnings", () => {
    it("person over 110% of capacity", () => {
      const p = clone(plan);
      p.tasks[4].estimateHours = 60; // Ben: 18 + 50 = 68 > 56 x 1.1
      expect(codes(run(p), "warning")).toContain("over-capacity");
    });

    it("person exactly at 110% is not flagged", () => {
      const p = clone(plan);
      p.tasks[4].estimateHours = 61.6 - 10; // Ben: 61.6 of 56 = 110%
      expect(codes(run(p), "warning")).not.toContain("over-capacity");
    });

    it("task depends on a task in a later milestone", () => {
      const p = clone(plan);
      p.tasks[0].dependsOn = ["T3"]; // T1 in M1 depends on T3 in M2
      p.tasks[2].dependsOn = []; // keep the graph acyclic
      expect(codes(run(p), "warning")).toContain("depends-on-later-milestone");
    });

    it("optional actionable item uncovered", () => {
      const p = clone(plan);
      const extra = clone(brief);
      extra.checklist.push({ id: "C6", text: "Nice to have", quote: "Nice to have", section: "Bonus", mandatory: false, actionable: true });
      const issues = validatePlan(p, { ...ctx(), brief: extra });
      expect(codes(issues, "warning")).toContain("uncovered-optional");
    });

    it("optional non-actionable item uncovered is not flagged", () => {
      expect(codes(run(plan), "warning")).not.toContain("uncovered-optional");
    });

    it("empty milestone", () => {
      const p = clone(plan);
      p.milestones.push({ id: "M4", title: "Empty", goal: "g", start: "2027-02-20", end: "2027-02-25", deliverables: [] });
      expect(codes(run(p), "warning")).toContain("empty-milestone");
    });
  });
});
