// npm run eval [-- case ...]: runs the eval suite (real API calls) and prints the score table.
// With case names, runs only those cases, e.g. `npm run eval -- racetrack solo`.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const cases = process.argv.slice(2);
const vitest = path.join(process.cwd(), "node_modules", "vitest", "vitest.mjs");
const table = path.join(process.cwd(), "evals", "results", "latest.txt");
rmSync(table, { force: true }); // never print an old table for a new run

const result = spawnSync(process.execPath, [vitest, "run", "evals/suite.test.ts", "--reporter=verbose"], {
  stdio: "inherit",
  env: { ...process.env, RUN_EVAL_SUITE: "1", EVAL_CASES: cases.join(",") },
});
if (existsSync(table)) console.log(`\n${readFileSync(table, "utf8")}\nSaved in evals/results/latest.txt and latest.json`);
else console.log("\nNo results: the suite did not finish (see the errors above).");
process.exit(result.status ?? 1);
