// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlanRunner from "@/app/components/PlanRunner";
import { brief, plan } from "../plan/fixtures";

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
const ndjson = (...events: unknown[]) =>
  new Response(events.map((e) => JSON.stringify(e) + "\n").join(""), { status: 200, headers: { "content-type": "application/x-ndjson" } });

const usage = { input_tokens: 7000, output_tokens: 3000, calls: 1 };
const extractOk = () => json(200, { brief, warnings: ["Dropped one item"], usage });
const planOk = () => ndjson({ type: "progress", phase: "thinking", attempt: 1 }, { type: "result", plan, usage: { input_tokens: 9000, output_tokens: 20000, calls: 1 } });

// Answer by URL; each handler list is used in order.
function routes(handlers: { extract?: (() => Response | Promise<Response>)[]; plan?: (() => Response | Promise<Response>)[] }) {
  const fetchMock = vi.fn(async (url: string) => {
    const key = url.endsWith("/extract") ? "extract" : "plan";
    const next = handlers[key]?.shift();
    if (!next) throw new Error(`unexpected call to ${url}`);
    return next();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const calls = (fetchMock: ReturnType<typeof routes>, end: string) => fetchMock.mock.calls.filter(([url]) => url.endsWith(end));

describe("PlanRunner", () => {
  it("runs extract, then plan with the request and the extracted brief, and shows the plan", async () => {
    const fetchMock = routes({ extract: [extractOk], plan: [planOk] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(plan.milestones[0].title);
    const [[, init]] = calls(fetchMock, "/plan") as unknown as [string, RequestInit][];
    const sent = JSON.parse(init.body as string);
    expect(sent.request.team[0].name).toBe("Ana");
    expect(sent.brief).toEqual(brief);
    expect(screen.getByText("Dropped one item")).toBeTruthy();
    // Usage for the whole run: extract + plan.
    expect(screen.getByText(/16000 input/)).toBeTruthy();
  });

  it("shows the extracted brief and the current step while the plan is being written", async () => {
    let release!: () => void;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(JSON.stringify({ type: "progress", phase: "writing", chars: 12345, attempt: 1 }) + "\n"));
        release = () => controller.close();
      },
    });
    routes({ extract: [extractOk], plan: [() => new Response(body, { status: 200 })] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/Step 2 of 3/);
    await screen.findByText(/writing the plan \(12,345 characters\)/);
    expect(screen.getByText("Dropped one item")).toBeTruthy();
    expect(screen.getByText(brief.title)).toBeTruthy();
    release();
    // The stream ended without a result: that is an error, not a hang.
    await screen.findByText(/ended before the plan arrived/);
  });

  it("retries only the failed plan step, reusing the extracted brief", async () => {
    const fetchMock = routes({
      extract: [extractOk],
      plan: [() => ndjson({ type: "error", step: "plan", kind: "timeout", message: "The AI service took too long." }), planOk],
    });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/Step "plan" failed: The AI service took too long./);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText(plan.milestones[0].title);
    expect(calls(fetchMock, "/extract")).toHaveLength(1);
    expect(calls(fetchMock, "/plan")).toHaveLength(2);
  });

  it("shows a typed extract error and retries from extract", async () => {
    const fetchMock = routes({
      extract: [() => json(502, { step: "extract", kind: "refusal", message: "The model declined this brief." }), extractOk],
      plan: [planOk],
    });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/The model declined this brief./);
    expect(calls(fetchMock, "/plan")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText(plan.milestones[0].title);
    expect(calls(fetchMock, "/extract")).toHaveLength(2);
  });

  it("shows a plain message when a route returns something other than JSON", async () => {
    routes({ extract: [async () => new Response("Gateway Timeout", { status: 504 })] });
    render(<PlanRunner />);
    submitValid();
    await waitFor(() => expect(screen.getByText(/Request failed \(504\)/)).toBeTruthy());
  });

  it("shows a typed plan error sent with a 400 status", async () => {
    routes({ extract: [extractOk], plan: [() => json(400, { step: "plan", kind: "bad_request", message: "Invalid request: brief" })] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/Step "plan" failed: Invalid request: brief/);
  });

  it("does not start a second paid run while one is running", async () => {
    let finish!: (r: Response) => void;
    const fetchMock = routes({ extract: [() => new Promise<Response>((resolve) => (finish = resolve))], plan: [planOk] });
    render(<PlanRunner />);
    submitValid();
    const button = screen.getByRole("button", { name: "Generate plan" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.submit(button.closest("form")!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(extractOk());
    await screen.findByText(plan.milestones[0].title);
    expect(button.disabled).toBe(false);
  });
});
