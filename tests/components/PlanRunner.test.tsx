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

const cleanReview = {
  verdicts: ["C1", "C2", "C3", "C5"].map((checklistId) => ({ checklistId, verdict: "covered", note: "Task covers it" })),
  missingRisks: ["No buffer for the review week"],
};
const checkOk = () => json(200, { issues: [], review: cleanReview, usage: { input_tokens: 1000, output_tokens: 500, calls: 1 } });
const partialReview = {
  ...cleanReview,
  verdicts: cleanReview.verdicts.map((v) => (v.checklistId === "C5" ? { ...v, verdict: "partial", note: "No task sorts by lap time" } : v)),
};
const checkNeedsRepair = () => json(200, { issues: [], review: partialReview, usage: { input_tokens: 1000, output_tokens: 500, calls: 1 } });
const repairedPlan = { ...plan, milestones: plan.milestones.map((m, i) => (i === 0 ? { ...m, title: "Race setup (repaired)" } : m)) };
const repairOk = () => ndjson({ type: "progress", phase: "writing", chars: 10, attempt: 1 }, { type: "result", plan: repairedPlan, issues: [], usage: { input_tokens: 9000, output_tokens: 20000, calls: 1 } });

type Handler = () => Response | Promise<Response>;
type Step = "extract" | "plan" | "check" | "repair";
// Answer by URL; each handler list is used in order.
function routes(handlers: Partial<Record<Step, Handler[]>>) {
  const fetchMock = vi.fn(async (url: string) => {
    const key = url.split("/").pop() as Step;
    const next = handlers[key]?.shift();
    if (!next) throw new Error(`unexpected call to ${url}`);
    return next();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const calls = (fetchMock: ReturnType<typeof routes>, end: string) => fetchMock.mock.calls.filter(([url]) => url.endsWith(end));
const bodyOf = (fetchMock: ReturnType<typeof routes>, end: string, n = 0) =>
  JSON.parse((calls(fetchMock, end)[n] as unknown as [string, RequestInit])[1].body as string);

describe("PlanRunner", () => {
  it("runs extract, then plan with the request and the extracted brief, and shows the plan", async () => {
    const fetchMock = routes({ extract: [extractOk], plan: [planOk], check: [checkOk] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(plan.milestones[0].title);
    const sent = bodyOf(fetchMock, "/plan");
    expect(sent.request.team[0].name).toBe("Ana");
    expect(sent.brief).toEqual(brief);
    expect(screen.getByText("Dropped one item")).toBeTruthy();
    // Usage for the whole run: extract + plan + check.
    expect(screen.getByText(/17000 input/)).toBeTruthy();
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
    await screen.findByText(/ended before the plan step finished/);
  });

  it("retries only the failed plan step, reusing the extracted brief", async () => {
    const fetchMock = routes({
      extract: [extractOk],
      plan: [() => ndjson({ type: "error", step: "plan", kind: "timeout", message: "The AI service took too long." }), planOk],
      check: [checkOk],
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
      check: [checkOk],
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
    const fetchMock = routes({ extract: [() => new Promise<Response>((resolve) => (finish = resolve))], plan: [planOk], check: [checkOk] });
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

  it("checks the plan and skips repair when nothing needs it, showing the verdicts", async () => {
    const fetchMock = routes({ extract: [extractOk], plan: [planOk], check: [checkOk] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(plan.milestones[0].title);
    expect(bodyOf(fetchMock, "/check")).toMatchObject({ plan, brief });
    expect(calls(fetchMock, "/repair")).toHaveLength(0);
    expect(screen.getAllByText(/covered: Task covers it/).length).toBeGreaterThan(0);
    expect(screen.getByText("No buffer for the review week")).toBeTruthy();
  });

  it("repairs once when the review flags a mandatory item, then reviews the repaired plan", async () => {
    const fetchMock = routes({ extract: [extractOk], plan: [planOk], check: [checkNeedsRepair, checkOk], repair: [repairOk] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText("Race setup (repaired)");
    const sent = bodyOf(fetchMock, "/repair");
    expect(sent.plan).toEqual(plan);
    expect(sent.reasons.join(" ")).toContain("No task sorts by lap time");
    expect(bodyOf(fetchMock, "/check", 1).plan).toEqual(repairedPlan);
    expect(screen.getByText(/repaired once/i)).toBeTruthy();
  });

  it("never repairs twice: problems left after the repair stay visible as warnings", async () => {
    const fetchMock = routes({ extract: [extractOk], plan: [planOk], check: [checkNeedsRepair, checkNeedsRepair], repair: [repairOk] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText("Race setup (repaired)");
    expect(calls(fetchMock, "/repair")).toHaveLength(1);
    expect(calls(fetchMock, "/check")).toHaveLength(2);
    expect(screen.getAllByText(/partial: No task sorts by lap time/).length).toBeGreaterThan(0);
  });

  it("retries only a failed repair, then checks the repaired plan", async () => {
    const fetchMock = routes({
      extract: [extractOk],
      plan: [planOk],
      check: [checkNeedsRepair, checkOk],
      repair: [() => ndjson({ type: "error", step: "repair", kind: "api", message: "The AI service returned an error (529)." }), repairOk],
    });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/Step "repair" failed/);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Race setup (repaired)");
    expect(calls(fetchMock, "/plan")).toHaveLength(1);
    expect(calls(fetchMock, "/repair")).toHaveLength(2);
  });

  it("retries only a failed check", async () => {
    const fetchMock = routes({
      extract: [extractOk],
      plan: [planOk],
      check: [() => json(502, { step: "check", kind: "refusal", message: "The model declined." }), checkOk],
    });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/Step "check" failed/);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText(plan.milestones[0].title);
    expect(calls(fetchMock, "/plan")).toHaveLength(1);
    expect(calls(fetchMock, "/check")).toHaveLength(2);
  });

  it("still shows the plan, without verdicts, when the check step fails", async () => {
    routes({ extract: [extractOk], plan: [planOk], check: [() => json(502, { step: "check", kind: "timeout", message: "The AI service took too long to answer." })] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/Step "check" failed/);
    expect(screen.getByText(plan.milestones[0].title)).toBeTruthy();
    expect(screen.getByText(/not reviewed yet/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Export/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("still shows the first plan and its verdicts when the repair step fails", async () => {
    routes({
      extract: [extractOk],
      plan: [planOk],
      check: [checkNeedsRepair],
      repair: [() => ndjson({ type: "error", step: "repair", kind: "refusal", message: "The model declined to process this request." })],
    });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/Step "repair" failed/);
    expect(screen.getByText(plan.milestones[0].title)).toBeTruthy();
    expect(screen.getAllByText(/partial: No task sorts by lap time/).length).toBeGreaterThan(0);
    expect(screen.getByText(/repair did not finish/i)).toBeTruthy();
  });

  it("explains what to do for each kind of failure", async () => {
    routes({ extract: [() => json(502, { step: "extract", kind: "overloaded", message: "The AI service is overloaded (529)." })] });
    render(<PlanRunner />);
    submitValid();
    await screen.findByText(/overloaded/);
    expect(screen.getByText(/wait a minute/i)).toBeTruthy();
  });
});
