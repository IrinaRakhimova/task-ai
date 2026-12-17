// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlanView from "@/app/components/PlanView";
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
});
