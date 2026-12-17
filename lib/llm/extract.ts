// Step 1: extract. Haiku reads the brief; code assigns ids and verifies quotes.
import type Anthropic from "@anthropic-ai/sdk";
import { ExtractedBriefSchema, ExtractOutputSchema, type ExtractedBrief, type ExtractOutput, type PlanRequest } from "@/lib/schemas";
import { buildExtractUser, EXTRACT_SYSTEM, fence } from "./prompts/extract";
import { callStructured, type Usage } from "./structured";

const normalise = (s: string) => s.replace(/\s+/g, " ").trim();

export async function runExtract(
  req: PlanRequest,
  { client }: { client: Anthropic },
): Promise<{ brief: ExtractedBrief; warnings: string[]; usage: Usage }> {
  // Checklist quotes must come from the testing text; other quotes from the
  // description or the testing text. The team's notes are never a source:
  // they are the user's own words, not the brief.
  // Check against the text the model was shown, with section tags removed (see fence).
  const testing = normalise(fence(req.testing ?? ""));
  const briefText = normalise(fence([req.description, req.testing ?? ""].join("\n")));
  const inText = (text: string, quote: string) => normalise(quote).length > 0 && text.includes(normalise(quote));
  const sources = {
    requirements: { text: briefText, name: "the description or testing text" },
    checklist: { text: testing, name: "the testing text" },
    constraints: { text: briefText, name: "the description or testing text" },
  } as const;
  const found = (key: keyof typeof sources, quote: string) => inText(sources[key].text, quote);

  const badQuotes = (out: ExtractOutput) =>
    (Object.keys(sources) as (keyof typeof sources)[]).flatMap((key) =>
      out[key].flatMap((item, i) =>
        found(key, item.quote) ? [] : [`${key}.${i}.quote is not in ${sources[key].name} word for word: "${item.quote}"`],
      ),
    );

  const { data, usage } = await callStructured({
    client,
    step: "extract",
    schema: ExtractOutputSchema,
    system: EXTRACT_SYSTEM,
    user: buildExtractUser(req),
    check: badQuotes,
  });

  // Anything still unverifiable after the fix-retry is dropped, not trusted.
  const warnings: string[] = [];
  const keep = <T extends { text: string; quote: string }>(items: T[], key: keyof typeof sources, label: string) =>
    items.filter((item) => {
      if (found(key, item.quote)) return true;
      warnings.push(`Dropped ${label} "${item.text}": its quote was not found in ${sources[key].name} ("${item.quote}")`);
      return false;
    });

  const brief = ExtractedBriefSchema.parse({
    title: data.title,
    summary: data.summary,
    requirements: keep(data.requirements, "requirements", "requirement").map((r, i) => ({ id: `R${i + 1}`, ...r })),
    checklist: keep(data.checklist, "checklist", "checklist item").map((c, i) => ({ id: `C${i + 1}`, ...c })),
    constraints: keep(data.constraints, "constraints", "constraint").map((k, i) => ({ id: `K${i + 1}`, ...k })),
    openQuestions: data.openQuestions,
  });
  return { brief, warnings, usage };
}
