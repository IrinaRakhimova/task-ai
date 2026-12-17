// Step 1: extract. Haiku reads the brief; code assigns ids and verifies quotes.
import type Anthropic from "@anthropic-ai/sdk";
import { ExtractedBriefSchema, ExtractOutputSchema, type ExtractedBrief, type ExtractOutput, type PlanRequest } from "@/lib/schemas";
import { buildExtractUser, EXTRACT_SYSTEM } from "./prompts/extract";
import { callStructured, type Usage } from "./structured";

const normalise = (s: string) => s.replace(/\s+/g, " ").trim();

export async function runExtract(
  req: PlanRequest,
  { client }: { client: Anthropic },
): Promise<{ brief: ExtractedBrief; warnings: string[]; usage: Usage }> {
  const source = normalise([req.description, req.testing ?? "", req.notes ?? ""].join("\n"));
  const found = (quote: string) => normalise(quote).length > 0 && source.includes(normalise(quote));

  const badQuotes = (out: ExtractOutput) =>
    (["requirements", "checklist", "constraints"] as const).flatMap((key) =>
      out[key].flatMap((item, i) => (found(item.quote) ? [] : [`${key}.${i}.quote is not in the source word for word: "${item.quote}"`])),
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
  const keep = <T extends { text: string; quote: string }>(items: T[], label: string) =>
    items.filter((item) => {
      if (found(item.quote)) return true;
      warnings.push(`Dropped ${label} "${item.text}": its quote was not found in the brief ("${item.quote}")`);
      return false;
    });

  const brief = ExtractedBriefSchema.parse({
    title: data.title,
    summary: data.summary,
    requirements: keep(data.requirements, "requirement").map((r, i) => ({ id: `R${i + 1}`, ...r })),
    checklist: keep(data.checklist, "checklist item").map((c, i) => ({ id: `C${i + 1}`, ...c })),
    constraints: keep(data.constraints, "constraint").map((k, i) => ({ id: `K${i + 1}`, ...k })),
    openQuestions: data.openQuestions,
  });
  return { brief, warnings, usage };
}
