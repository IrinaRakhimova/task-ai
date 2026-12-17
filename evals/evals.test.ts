// Live evals: real API calls, real cost. Skipped unless RUN_LIVE_EVALS=1.
//   RUN_LIVE_EVALS=1 npm test -- evals                 (extract + plan, about $0.50)
//   RUN_LIVE_EVALS=1 npm test -- evals -t "plan"       (fresh extract, then plan)
// Credentials: `ant auth login`, or ANTHROPIC_API_KEY in .env.local.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getClient } from "@/lib/llm/client";
import { runExtract } from "@/lib/llm/extract";
import { runPlan } from "@/lib/llm/plan";
import { computeCapacity } from "@/lib/plan/capacity";
import { validatePlan } from "@/lib/plan/validate";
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

// Extracts the brief fresh, then plans from it, as the app does. The small
// extracted.fixture.json is too small to test planning at real scale.
describe.skipIf(!live)("live: racetrack plan", () => {
  it(
    "meets the M5 acceptance checks",
    async () => {
      const req = PlanRequestSchema.parse({
        ...JSON.parse(read("input.json")),
        description: read("description.txt"),
        testing: read("testing.txt"),
      });
      const { brief } = await runExtract(req, { client: getClient() });
      console.log(`extract: ${brief.checklist.length} checklist items, ${brief.requirements.length} requirements, ${brief.constraints.length} constraints`);
      const capacity = computeCapacity(req);
      const started = Date.now();
      const { plan, usage } = await runPlan(req, brief, { client: getClient() });
      const ms = Date.now() - started;
      const issues = validatePlan(plan, { brief, team: req.team, startDate: req.startDate, deadline: req.deadline, capacity });
      const hours = new Map<string, number>();
      for (const t of plan.tasks) hours.set(t.assignee, (hours.get(t.assignee) ?? 0) + t.estimateHours);
      console.log(
        `plan: ${plan.milestones.length} milestones, ${plan.tasks.length} tasks, ` +
          `${issues.filter((i) => i.severity === "error").length} errors, ${issues.filter((i) => i.severity === "warning").length} warnings, ` +
          `${usage.input_tokens} in / ${usage.output_tokens} out tokens, ${usage.calls} calls, ${ms} ms`,
      );
      for (const p of capacity.perPerson) console.log(`load: ${p.name} ${hours.get(p.name) ?? 0} of ${p.totalHours} h`);
      for (const i of issues) console.log(`${i.severity}: ${i.message}`);

      expect(issues.filter((i) => i.severity === "error")).toEqual([]);
      const team = new Set(req.team.map((m) => m.name));
      for (const t of plan.tasks) expect(team.has(t.assignee), t.assignee).toBe(true);
      for (const p of capacity.perPerson) expect(hours.get(p.name) ?? 0, p.name).toBeLessThanOrEqual(p.totalHours * 1.1);
    },
    600_000,
  );
});
