// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlanRunner from "@/app/components/PlanRunner";
import { brief } from "../plan/fixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function submitValid() {
  fill("Brief description", "Build a racetrack info system.");
  fill("Start date", "2027-01-11");
  fill("Deadline", "2027-03-01");
  fill("Name", "Ana");
  fill("Hours per week", "10");
  fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("PlanRunner", () => {
  it("posts the request to the extract route and shows the extracted brief", async () => {
    const fetchMock = vi.fn(async () => json(200, { brief, warnings: ["Dropped one item"], usage: { input_tokens: 7000, output_tokens: 3000, calls: 1 } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(brief.title);
    expect(fetchMock).toHaveBeenCalledWith("/api/pipeline/extract", expect.objectContaining({ method: "POST" }));
    const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(sent.team[0].name).toBe("Ana");
    expect(screen.getByText(/Leaderboard is ordered by fastest lap times/)).toBeTruthy();
    expect(screen.getByText("Dropped one item")).toBeTruthy();
    expect(screen.getByText(/7000 input/)).toBeTruthy();
  });

  it("shows a typed error and retries the step", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(502, { step: "extract", kind: "refusal", message: "The model declined this brief." }))
      .mockResolvedValueOnce(json(200, { brief, warnings: [], usage: { input_tokens: 1, output_tokens: 1, calls: 1 } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/The model declined this brief./);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText(brief.title);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows a plain message when the server returns something other than JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Gateway Timeout", { status: 504 })));
    render(<PlanRunner />);
    submitValid();
    await waitFor(() => expect(screen.getByText(/Request failed \(504\)/)).toBeTruthy());
  });

  it("does not start a second paid extract while one is running", async () => {
    let finish!: (r: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    render(<PlanRunner />);
    submitValid();
    const button = screen.getByRole("button", { name: "Generate plan" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.submit(button.closest("form")!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(json(200, { brief, warnings: [], usage: { input_tokens: 1, output_tokens: 1, calls: 1 } }));
    await screen.findByText(brief.title);
    expect(button.disabled).toBe(false);
  });
});
