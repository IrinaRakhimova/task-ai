import { describe, expect, it } from "vitest";
import { ExtractedBriefSchema, PlanRequestSchema, PlanSchema, ReviewSchema } from "@/lib/schemas";

const member = (name: string, hoursPerWeek = 10) => ({ name, skills: ["node"], hoursPerWeek });
const valid = () => ({
  description: "Build a racetrack info system.",
  team: [member("Ana"), member("Ben")],
  startDate: "2027-01-11",
  deadline: "2027-03-01",
});
const ok = (x: unknown) => PlanRequestSchema.safeParse(x).success;

describe("PlanRequestSchema", () => {
  it("accepts a valid request", () => {
    expect(ok(valid())).toBe(true);
    expect(ok({ ...valid(), testing: "Click accept", notes: "Only evenings" })).toBe(true);
  });

  it("requires a non-empty description and caps its size", () => {
    expect(ok({ ...valid(), description: "   " })).toBe(false);
    expect(ok({ ...valid(), description: "x".repeat(60_001) })).toBe(false);
    expect(ok({ ...valid(), description: "x".repeat(60_000) })).toBe(true);
  });

  it("caps testing at 30k characters", () => {
    expect(ok({ ...valid(), testing: "x".repeat(30_001) })).toBe(false);
  });

  it("allows 1 to 4 team members", () => {
    expect(ok({ ...valid(), team: [] })).toBe(false);
    expect(ok({ ...valid(), team: [member("A")] })).toBe(true);
    expect(ok({ ...valid(), team: ["A", "B", "C", "D"].map((n) => member(n)) })).toBe(true);
  });

  it("rejects 5 team members", () => {
    expect(ok({ ...valid(), team: ["A", "B", "C", "D", "E"].map((n) => member(n)) })).toBe(false);
  });

  it("rejects duplicate names, ignoring case and surrounding spaces", () => {
    expect(ok({ ...valid(), team: [member("Ana"), member("Ana")] })).toBe(false);
    expect(ok({ ...valid(), team: [member("Ana"), member(" ana ")] })).toBe(false);
  });

  it("rejects an empty member name", () => {
    expect(ok({ ...valid(), team: [member("  ")] })).toBe(false);
  });

  it("does not report blank names as duplicates", () => {
    const result = PlanRequestSchema.safeParse({ ...valid(), team: [member(""), member("")] });
    expect(result.success).toBe(false);
    const messages = result.success ? [] : result.error.issues.map((i) => i.message);
    expect(messages).not.toContain("Team member names must be unique");
    expect(messages).toContain("Name is required");
  });

  it("keeps hoursPerWeek within 1..60 and whole numbers", () => {
    expect(ok({ ...valid(), team: [member("A", 0)] })).toBe(false);
    expect(ok({ ...valid(), team: [member("A", 61)] })).toBe(false);
    expect(ok({ ...valid(), team: [member("A", 1)] })).toBe(true);
    expect(ok({ ...valid(), team: [member("A", 60)] })).toBe(true);
    expect(ok({ ...valid(), team: [member("A", 2.5)] })).toBe(false);
    expect(ok({ ...valid(), team: [member("A", NaN)] })).toBe(false);
  });

  it("rejects a deadline before or equal to the start date", () => {
    expect(ok({ ...valid(), deadline: "2027-01-10" })).toBe(false);
    expect(ok({ ...valid(), deadline: "2027-01-11" })).toBe(false);
  });

  it("rejects impossible dates", () => {
    expect(ok({ ...valid(), startDate: "2027-02-30" })).toBe(false);
    expect(ok({ ...valid(), startDate: "11/01/2027" })).toBe(false);
  });
});

describe("ExtractedBriefSchema", () => {
  it("accepts a brief with prefixed ids and rejects other ids", () => {
    const brief = {
      title: "T",
      summary: "S",
      requirements: [{ id: "R1", text: "t", quote: "q", kind: "functional", mandatory: true }],
      checklist: [{ id: "C1", text: "t", quote: "q", section: "Functional", mandatory: true, actionable: true }],
      constraints: [{ id: "K1", text: "t", quote: "q" }],
      openQuestions: [],
    };
    expect(ExtractedBriefSchema.safeParse(brief).success).toBe(true);
    const bad = { ...brief, requirements: [{ ...brief.requirements[0], id: "X1" }] };
    expect(ExtractedBriefSchema.safeParse(bad).success).toBe(false);
  });
});

describe("PlanSchema", () => {
  it("rejects a milestone that ends before it starts", () => {
    const plan = {
      techStack: [],
      milestones: [{ id: "M1", title: "t", goal: "g", start: "2027-02-01", end: "2027-01-15", deliverables: [] }],
      tasks: [],
      risks: [],
      decisions: [],
    };
    expect(PlanSchema.safeParse(plan).success).toBe(false);
  });

  it("rejects an unknown likelihood value", () => {
    const plan = {
      techStack: [],
      milestones: [],
      tasks: [],
      risks: [{ risk: "r", likelihood: "maybe", impact: "low", mitigation: "m" }],
      decisions: [],
    };
    expect(PlanSchema.safeParse(plan).success).toBe(false);
  });
});

describe("ReviewSchema", () => {
  it("accepts covered, partial and missing verdicts only", () => {
    const review = (verdict: string) => ({
      verdicts: [{ checklistId: "C1", verdict, note: "n" }],
      missingRisks: [],
    });
    expect(ReviewSchema.safeParse(review("covered")).success).toBe(true);
    expect(ReviewSchema.safeParse(review("partial")).success).toBe(true);
    expect(ReviewSchema.safeParse(review("missing")).success).toBe(true);
    expect(ReviewSchema.safeParse(review("done")).success).toBe(false);
  });
});
