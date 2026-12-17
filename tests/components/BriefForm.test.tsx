// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BriefForm from "@/app/components/BriefForm/BriefForm";

afterEach(cleanup);

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillValid() {
  fill("Brief description", "Build a racetrack info system.");
  fill("Start date", "2027-01-11");
  fill("Deadline", "2027-03-01");
  fill("Name", "Ana");
  fill("Hours per week", "10");
}

describe("BriefForm", () => {
  it("shows inline errors and does not submit an empty form", () => {
    const onSubmit = vi.fn();
    render(<BriefForm onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    expect(screen.getByText("Brief description is required")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the deadline error when the deadline is before the start", () => {
    const onSubmit = vi.fn();
    render(<BriefForm onSubmit={onSubmit} />);
    fillValid();
    fill("Deadline", "2027-01-01");
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    expect(screen.getByText("Deadline must be after the start date")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits a valid PlanRequest with skills split into an array", () => {
    const onSubmit = vi.fn();
    render(<BriefForm onSubmit={onSubmit} />);
    fillValid();
    fill("Skills (comma-separated)", "node, react,  ");
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const req = onSubmit.mock.calls[0][0];
    expect(req.description).toBe("Build a racetrack info system.");
    expect(req.team).toEqual([{ name: "Ana", skills: ["node", "react"], hoursPerWeek: 10 }]);
    expect(req.startDate).toBe("2027-01-11");
    expect(req.deadline).toBe("2027-03-01");
    expect(req.testing).toBeUndefined();
  });

  it("clears a shown error once the user edits the form", () => {
    render(<BriefForm onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    expect(screen.getByText("Brief description is required")).toBeTruthy();
    fill("Brief description", "x");
    expect(screen.queryByText("Brief description is required")).toBeNull();
  });

  it("allows at most 4 team members", () => {
    render(<BriefForm onSubmit={vi.fn()} />);
    const add = screen.getByRole("button", { name: "Add person" });
    fireEvent.click(add);
    fireEvent.click(add);
    fireEvent.click(add);
    expect(screen.getAllByLabelText("Name")).toHaveLength(4);
    expect(add).toHaveProperty("disabled", true);
  });

  it("rejects duplicate member names", () => {
    const onSubmit = vi.fn();
    render(<BriefForm onSubmit={onSubmit} />);
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Add person" }));
    const names = screen.getAllByLabelText("Name");
    fireEvent.change(names[1], { target: { value: "ana" } });
    fireEvent.change(screen.getAllByLabelText("Hours per week")[1], { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    expect(screen.getByText("Team member names must be unique")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
