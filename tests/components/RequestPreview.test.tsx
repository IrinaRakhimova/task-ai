// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import RequestPreview from "@/app/components/RequestPreview";

afterEach(cleanup);

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("RequestPreview", () => {
  it("shows the validated request after a valid submit", () => {
    render(<RequestPreview />);
    fill("Brief description", "Build a racetrack info system.");
    fill("Start date", "2027-01-11");
    fill("Deadline", "2027-03-01");
    fill("Name", "Ana");
    fill("Hours per week", "10");
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    const pre = document.querySelector("pre");
    expect(pre?.textContent).toContain('"hoursPerWeek": 10');
    expect(pre?.textContent).toContain('"deadline": "2027-03-01"');
  });

  it("shows nothing before a valid submit", () => {
    render(<RequestPreview />);
    expect(document.querySelector("pre")).toBeNull();
  });
});
