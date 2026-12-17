// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlanView from "@/app/components/PlanView/PlanView";
import { brief, plan } from "../plan/fixtures";
import type { Issue } from "@/lib/plan/validate";

afterEach(cleanup);

describe("PlanView", () => {
  const props = () => ({ brief, plan, issues: [] as Issue[] });

  it("shows milestones, tech stack, risks and decisions", () => {
    render(<PlanView {...props()} />);
    expect(screen.getByText("Race setup")).toBeTruthy();
    expect(screen.getByText("Socket.IO")).toBeTruthy();
    expect(screen.getByText(/Real-time work takes longer than planned/)).toBeTruthy();
    expect(screen.getByText(/Allow it, with a warning on Race Control/)).toBeTruthy();
  });

  it("groups tasks by person", () => {
    render(<PlanView {...props()} />);
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(expect.arrayContaining(["Ana", "Ben"]));
  });

  it("lists mandatory checklist items before optional ones, with uncovered rows highlighted", () => {
    render(<PlanView {...props()} />);
    const rows = screen.getAllByRole("row").slice(1).map((r) => r.textContent ?? "");
    expect(rows[0]).toContain("C1");
    expect(rows[rows.length - 1]).toContain("C4");
  });

  it("shows the issue list, and a clear message when there are none", () => {
    const { rerender } = render(<PlanView {...props()} />);
    expect(screen.getByText("No issues.")).toBeTruthy();
    rerender(<PlanView {...props()} issues={[{ severity: "error", code: "duplicate-id", message: "Duplicate id T1" }]} />);
    expect(screen.getByText(/Duplicate id T1/)).toBeTruthy();
  });

  it("exports Markdown as a downloadable .md file", () => {
    const createObjectURL = vi.fn(() => "blob:test");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<PlanView {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Export Markdown" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it("shows the review verdict next to each coverage row, and the reviewer's extra risks", () => {
    const review = {
      verdicts: [
        { checklistId: "C1", verdict: "covered" as const, note: "T2 deletes races" },
        { checklistId: "C5", verdict: "partial" as const, note: "No sorting task" },
      ],
      missingRisks: ["Nobody owns the demo"],
    };
    render(<PlanView {...props()} review={review} />);
    const rows = screen.getAllByRole("row").map((r) => r.textContent ?? "");
    expect(rows[0]).toContain("Review");
    expect(rows.find((r) => r.includes("C1"))).toContain("covered: T2 deletes races");
    expect(rows.find((r) => r.includes("C5"))).toContain("partial: No sorting task");
    expect(screen.getByText("Nobody owns the demo")).toBeTruthy();
  });

  it("has no review column before the plan is checked", () => {
    render(<PlanView {...props()} />);
    expect(screen.getAllByRole("row")[0].textContent).not.toContain("Review");
  });

  it("shows deferred items in the coverage table and in their own section", () => {
    const p = structuredClone(plan);
    for (const t of p.tasks) t.covers.checklistIds = t.covers.checklistIds.filter((id) => id !== "C5");
    p.deferred = [{ checklistId: "C5", reason: "Sorting won't fit in the hours left" }];
    render(<PlanView brief={brief} plan={p} issues={[]} />);
    const row = screen.getAllByRole("row").find((r) => r.textContent?.includes("C5"))!;
    expect(row.textContent).toContain("deferred");
    expect(screen.getByText(/1 deferred/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Won't fit before the deadline/ })).toBeTruthy();
    expect(screen.getAllByText(/Sorting won't fit in the hours left/).length).toBeGreaterThan(0);
  });
});
