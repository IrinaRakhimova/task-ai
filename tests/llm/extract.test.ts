import { describe, expect, it, vi } from "vitest";
import { runExtract } from "@/lib/llm/extract";
import { ExtractedBriefSchema } from "@/lib/schemas";

const request = {
  description: "The server must use Socket.IO.\nDrivers   must have\nunique names.",
  testing: "Functional\nThe receptionist can delete a race.\nClick accept if you understand",
  team: [{ name: "Ana", skills: [], hoursPerWeek: 10 }],
  startDate: "2027-01-11",
  deadline: "2027-03-01",
};

const output = (overrides: Record<string, unknown> = {}) => ({
  title: "Racetrack",
  summary: "A race system.",
  requirements: [
    { text: "Use Socket.IO", quote: "The server must use Socket.IO.", kind: "technical", mandatory: true },
    { text: "Unique driver names", quote: "Drivers must have unique names.", kind: "functional", mandatory: true },
  ],
  checklist: [
    { text: "Delete a race", quote: "The receptionist can delete a race.", section: "Functional", mandatory: true, actionable: true },
    { text: "Accept the terms", quote: "Click accept if you understand", section: "Functional", mandatory: false, actionable: false },
  ],
  constraints: [{ text: "Socket.IO is required", quote: "must use Socket.IO" }],
  openQuestions: [],
  ...overrides,
});

function fake(...outputs: unknown[]) {
  const stream = vi.fn();
  for (const o of outputs) {
    stream.mockReturnValueOnce({
      finalMessage: async () => ({ content: [{ type: "text", text: JSON.stringify(o) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }),
    });
  }
  return { client: { messages: { stream } } as never, stream };
}

describe("runExtract", () => {
  it("assigns ids in code and returns a valid ExtractedBrief", async () => {
    const { client } = fake(output());
    const { brief, warnings } = await runExtract(request, { client });
    expect(ExtractedBriefSchema.safeParse(brief).success).toBe(true);
    expect(brief.requirements.map((r) => r.id)).toEqual(["R1", "R2"]);
    expect(brief.checklist.map((c) => c.id)).toEqual(["C1", "C2"]);
    expect(brief.constraints.map((c) => c.id)).toEqual(["K1"]);
    expect(warnings).toEqual([]);
  });

  it("matches quotes after normalising whitespace", async () => {
    const { client, stream } = fake(output());
    await runExtract(request, { client });
    expect(stream).toHaveBeenCalledTimes(1); // no fix-retry needed
  });

  it("asks once to fix a made-up quote, then drops the item with a warning", async () => {
    const bad = output({
      checklist: [
        { text: "Invented", quote: "The system supports teleportation.", section: "Functional", mandatory: true, actionable: true },
        { text: "Delete a race", quote: "The receptionist can delete a race.", section: "Functional", mandatory: true, actionable: true },
      ],
    });
    const { client, stream } = fake(bad, bad);
    const { brief, warnings } = await runExtract(request, { client });
    expect(stream).toHaveBeenCalledTimes(2);
    expect(brief.checklist.map((c) => c.text)).toEqual(["Delete a race"]);
    expect(brief.checklist.map((c) => c.id)).toEqual(["C1"]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("teleportation");
  });

  it("keeps everything when the fix-retry corrects the quote", async () => {
    const bad = output({ constraints: [{ text: "x", quote: "nowhere in the brief" }] });
    const { client } = fake(bad, output());
    const { brief, warnings } = await runExtract(request, { client });
    expect(brief.constraints).toHaveLength(1);
    expect(warnings).toEqual([]);
  });

  it("puts the brief texts in tagged sections of the user message", async () => {
    const { client, stream } = fake(output());
    await runExtract({ ...request, notes: "We prefer React." }, { client });
    const user = JSON.stringify(stream.mock.calls[0][0].messages[0].content);
    expect(user).toContain("<description>");
    expect(user).toContain("<testing>");
    expect(user).toContain("<notes>");
    expect(user).toContain("We prefer React.");
  });
});
