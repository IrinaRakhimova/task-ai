// The eval suite: every case through the whole pipeline, scored and printed as a table.
// Real API calls (about $0.30–0.80 per case), so it only runs through `npm run eval`.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadCases } from "./cases";
import { runCase } from "./pipeline";
import { STEP_BUDGET_MS } from "@/lib/llm/client";
import { formatTable, scoreRun, withTimeout, type Crashed, type Score } from "./scoring";

// A case is at most 5 steps in a row (extract, plan, review, repair, review),
// each with its own STEP_BUDGET_MS. Give it that plus a margin, and give the
// test runner more still, so our own timeout fires first and is recorded.
const CASE_LIMIT_MS = 5 * STEP_BUDGET_MS + 50_000;
const TEST_TIMEOUT_MS = CASE_LIMIT_MS + 60_000;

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
  const crashed: Crashed[] = [];

  // Written to a file, not only logged: the test reporter can hide console output.
  // evals/run.mjs prints it after the run.
  afterAll(() => {
    scores.sort((a, b) => a.name.localeCompare(b.name));
    const dir = path.join(process.cwd(), "evals", "results");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "latest.txt"), formatTable(scores, crashed) + "\n");
    writeFileSync(path.join(dir, "latest.json"), JSON.stringify({ at: new Date().toISOString(), scores, crashed }, null, 2));
  });

  // Cases run in parallel; each one's steps run in order, as in the app.
  it.concurrent.each(cases.map((c) => [c.name, c] as const))(
    "%s",
    async (_name, c) => {
      let run;
      try {
        // Note: a timed-out case's API calls are not cancelled; they finish in the background.
        run = await withTimeout(runCase(c.name, c.request), CASE_LIMIT_MS, c.name);
      } catch (e) {
        crashed.push({ name: c.name, reason: e instanceof Error ? e.message : String(e) });
        throw e;
      }
      const score = scoreRun(run, c.expect);
      scores.push(score);
      expect(score.failures).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
