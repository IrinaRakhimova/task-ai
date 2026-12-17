import { describe, expect, it } from "vitest";
import { planToMarkdown } from "@/lib/plan/markdown";
import { brief, plan } from "./fixtures";

describe("planToMarkdown", () => {
  const md = planToMarkdown(brief, plan, []);

  it("has the main sections", () => {
    for (const h of ["# Racetrack info-screens", "## Milestones", "## Tasks by person", "## Tech stack", "## Risks", "## Decisions", "## Coverage", "## Issues"]) {
      expect(md).toContain(h);
    }
  });

  it("groups tasks under each assignee", () => {
    const ana = md.indexOf("### Ana");
    const ben = md.indexOf("### Ben");
    expect(ana).toBeGreaterThan(-1);
    expect(ben).toBeGreaterThan(ana);
    expect(md.slice(ana, ben)).toContain("T1");
  });

  it("says when there are no issues", () => {
    expect(md).toContain("No issues.");
  });

  it("keeps table cells intact when checklist text has a pipe or newline", () => {
    const b = structuredClone(brief);
    b.checklist[0].text = "Frontend | Backend\nsplit";
    const line = planToMarkdown(b, plan, []).split("\n").find((l) => l.startsWith("| C1 "));
    expect(line).toBeDefined();
    expect(line!.split(/(?<!\\)\|/).length).toBe(5); // leading, 3 cells, trailing
  });

  it("matches the snapshot for the racetrack fixture", () => {
    expect(md).toMatchSnapshot();
  });
});
