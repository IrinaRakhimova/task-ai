// The eval suite: every case through the whole pipeline, scored and printed as a table.
// Real API calls (about $0.30–0.80 per case), so it only runs through `npm run eval`.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadCases } from "./cases";
import { runCase } from "./pipeline";
import { formatTable, scoreRun, type Score } from "./scoring";

const enabled = process.env.RUN_EVAL_SUITE === "1";
if (enabled && !process.env.ANTHROPIC_API_KEY) {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No .env.local: the SDK can still use an `ant auth login` profile.
  }
}
const only = (process.env.EVAL_CASES ?? "").split(",").filter(Boolean);
const cases = enabled ? loadCases(undefined, only) : [];

describe.skipIf(!enabled)("eval suite", () => {
  const scores: Score[] = [];
  const crashed: string[] = [];

  // Written to a file, not only logged: the test reporter can hide console output.
  // evals/run.mjs prints it after the run.
  afterAll(() => {
    scores.sort((a, b) => a.name.localeCompare(b.name));
    const dir = path.join(process.cwd(), "evals", "results");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "latest.txt"), [formatTable(scores), ...crashed].join("\n") + "\n");
    writeFileSync(path.join(dir, "latest.json"), JSON.stringify({ at: new Date().toISOString(), scores, crashed }, null, 2));
  });

  // Cases run in parallel; each one's steps run in order, as in the app.
  it.concurrent.each(cases.map((c) => [c.name, c] as const))(
    "%s",
    async (_name, c) => {
      try {
        const score = scoreRun(await runCase(c.name, c.request), c.expect);
        scores.push(score);
        expect(score.failures).toEqual([]);
      } catch (e) {
        if (!(e instanceof Error && e.name === "AssertionError")) crashed.push(`${c.name}: crashed: ${e instanceof Error ? e.message : e}`);
        throw e;
      }
    },
    900_000,
  );
});
