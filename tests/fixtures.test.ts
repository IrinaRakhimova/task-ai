import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ExtractedBriefSchema, PlanRequestSchema, PlanSchema } from "@/lib/schemas";

const dir = path.join(process.cwd(), "evals/racetrack");
const readJson = (name: string) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
const readText = (name: string) => readFileSync(path.join(dir, name), "utf8");

describe("racetrack fixtures", () => {
  it("input.json plus the brief texts make a valid PlanRequest", () => {
    const input = readJson("input.json");
    const req = { ...input, description: readText("description.txt"), testing: readText("testing.txt") };
    const parsed = PlanRequestSchema.safeParse(req);
    expect(parsed.success).toBe(true);
  });

  it("extracted.fixture.json parses as an ExtractedBrief", () => {
    expect(ExtractedBriefSchema.safeParse(readJson("extracted.fixture.json")).success).toBe(true);
  });

  it("plan.fixture.json parses as a Plan", () => {
    expect(PlanSchema.safeParse(readJson("plan.fixture.json")).success).toBe(true);
  });

  it("plan references only ids that exist in the extracted brief", () => {
    const brief = ExtractedBriefSchema.parse(readJson("extracted.fixture.json"));
    const plan = PlanSchema.parse(readJson("plan.fixture.json"));
    const reqIds = new Set(brief.requirements.map((r) => r.id));
    const checkIds = new Set(brief.checklist.map((c) => c.id));
    const msIds = new Set(plan.milestones.map((m) => m.id));
    for (const t of plan.tasks) {
      expect(msIds.has(t.milestoneId)).toBe(true);
      t.covers.requirementIds.forEach((id) => expect(reqIds.has(id)).toBe(true));
      t.covers.checklistIds.forEach((id) => expect(checkIds.has(id)).toBe(true));
    }
  });

  it("plan dependencies point at existing tasks", () => {
    const plan = PlanSchema.parse(readJson("plan.fixture.json"));
    const taskIds = new Set(plan.tasks.map((t) => t.id));
    for (const t of plan.tasks) t.dependsOn.forEach((id) => expect(taskIds.has(id)).toBe(true));
  });

  it("milestones fall inside the start..deadline window from input.json", () => {
    const input = readJson("input.json");
    const plan = PlanSchema.parse(readJson("plan.fixture.json"));
    for (const m of plan.milestones) {
      expect(m.start >= input.startDate).toBe(true);
      expect(m.end <= input.deadline).toBe(true);
    }
  });

  it("plan assignees are team members from input.json", () => {
    const input = readJson("input.json");
    const names = new Set(input.team.map((m: { name: string }) => m.name));
    const plan = PlanSchema.parse(readJson("plan.fixture.json"));
    for (const t of plan.tasks) expect(names.has(t.assignee)).toBe(true);
  });
});
