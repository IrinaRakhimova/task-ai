// Live evals: real API calls, real cost. Skipped unless RUN_LIVE_EVALS=1.
//   RUN_LIVE_EVALS=1 npm test -- evals
// Credentials: `ant auth login`, or ANTHROPIC_API_KEY in .env.local.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getClient } from "@/lib/llm/client";
import { runExtract } from "@/lib/llm/extract";
import { PlanRequestSchema } from "@/lib/schemas";

const live = process.env.RUN_LIVE_EVALS === "1";
if (live && existsSync(".env.local")) process.loadEnvFile(".env.local");

const dir = path.join(process.cwd(), "evals/racetrack");
const read = (name: string) => readFileSync(path.join(dir, name), "utf8");
const normalise = (s: string) => s.replace(/\s+/g, " ").trim();

describe.skipIf(!live)("live: racetrack extract", () => {
  it(
    "meets the M4 acceptance checks",
    async () => {
      const expected = JSON.parse(read("expected.json"));
      const req = PlanRequestSchema.parse({
        ...JSON.parse(read("input.json")),
        description: read("description.txt"),
        testing: read("testing.txt"),
      });
      const started = Date.now();
      const { brief, warnings, usage } = await runExtract(req, { client: getClient() });
      console.log(
        `extract: ${brief.checklist.length} checklist items, ${brief.requirements.length} requirements, ` +
          `${brief.constraints.length} constraints, ${warnings.length} warnings, ` +
          `${usage.input_tokens} in / ${usage.output_tokens} out tokens, ${usage.calls} calls, ${Date.now() - started} ms`,
      );
      for (const w of warnings) console.log(`warning: ${w}`);

      // Every checklist quote is verbatim in the testing text (nothing had to be dropped).
      const testing = normalise(req.testing ?? "");
      for (const c of brief.checklist) expect(testing.includes(normalise(c.quote)), c.quote).toBe(true);
      expect(warnings.filter((w) => w.startsWith("Dropped checklist item"))).toEqual([]);

      // Checklist size is in range.
      expect(brief.checklist.length).toBeGreaterThanOrEqual(expected.checklist.min);
      expect(brief.checklist.length).toBeLessThanOrEqual(expected.checklist.max);

      // Reviewer instructions, if extracted at all, are not actionable.
      for (const phrase of expected.reviewerInstructions as string[]) {
        const hits = brief.checklist.filter((c) => c.quote.includes(phrase) || c.text.includes(phrase));
        for (const h of hits) expect(h.actionable, h.quote).toBe(false);
      }

      // Key technical constraints are present.
      const constraintText = brief.constraints.map((k) => `${k.text} ${k.quote}`).join(" ").toLowerCase();
      for (const kw of expected.constraintKeywords as string[]) {
        expect(constraintText, `constraint mentioning "${kw}"`).toContain(kw.toLowerCase());
      }
    },
    300_000,
  );
});
