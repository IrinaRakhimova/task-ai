# TaskPlanner — PLAN

## Context
School briefs come in two parts: a description and a separate testing/audit checklist. Students in teams of 1–4 need one plan that covers both, splits the work across the team and fits the deadline (SPEC.md). The app takes both texts plus team details and runs a 3-step LLM pipeline: **extract → plan → check**. It returns a structured plan with milestones, tasks per person, tech stack, risks and a coverage table, which can be exported as Markdown. It has no accounts and no database. It runs on Vercel Hobby, and a password gate protects the API credits.

Decisions made with the user:
- **Vercel Hobby.** Each pipeline step is its own API route, and the browser calls them in order. No single request does the whole pipeline.
- **Hybrid check.** Code checks the hard rules and an LLM judges whether each task really covers its checklist item. Then there is at most one repair pass.
- **Balanced models.** Haiku 5.5 runs extract and review. Opus 5.5 runs plan and repair.
- **Approved dependencies:** `next`, `react`, `react-dom`, `@anthropic-ai/sdk`, `zod`, `vitest`, `@testing-library/react`, plus the TypeScript/lint tooling `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `eslint`, `eslint-config-next` (approved at M0), `jsdom` and `@testing-library/dom` (approved at M2, dev-only, for the form test), `@upstash/ratelimit` and `@upstash/redis` (approved at M8, for login rate limiting). Anything else gets raised at the milestone that needs it.

What the racetrack example teaches us (`evals/racetrack/`):
- The description is about 18 KB and the checklist about 7.5 KB, roughly 7K tokens together. One call can take the whole brief, so no chunking is needed.
- The checklist mixes real requirements (about 55) with reviewer instructions, such as "Clone the repository…" and "Click accept if you understand". Extract must flag those as not actionable.
- The checklist has sections: Functional (all mandatory), Quality (scored; 2 marked MANDATORY) and bonus items. Coverage must keep mandatory and optional items apart.
- The brief has open design questions ("make a reasonable design decision… document it"). The plan should list them along with the decision it proposes.
- Some requirements are process, not features: an AI log in the same commits as the code, and README sections. These must become tasks too.

## 1. Folder structure

```
app/
  page.tsx                    form → progress → plan view (client)
  login/page.tsx              password prompt
  api/login/route.ts          checks APP_PASSWORD, sets signed cookie
  api/logout/route.ts         clears the cookie
  api/pipeline/extract/route.ts
  api/pipeline/plan/route.ts
  api/pipeline/check/route.ts     deterministic validate + LLM review
  api/pipeline/repair/route.ts    one repair pass (the check step re-validates)
  components/<Name>/          one folder per component: <Name>.tsx + <Name>.module.css
                              (BriefForm, TeamEditor, Field, PlanRunner, PipelineProgress,
                              PlanView, CoverageTable, ExtractedBriefView, ExportButton, ...)
  styles/                     globals.css (tokens, element defaults), ui.module.css (shared classes)
proxy.ts                      gate (Next.js 16 name for middleware): everything but /login, /api/login and /api/logout
lib/
  schemas.ts                  all zod schemas, client-safe (inputs + every step output)
  auth.ts                     HMAC cookie sign/verify (Web Crypto, no deps)
  plan/                       pure, no LLM, safe for client import
    capacity.ts               weeks in window × hours/week → hours budget per person
    validate.ts               deterministic plan checks → Issue[]
    coverage.ts               builds coverage table from tasks[].covers
    markdown.ts               Plan → Markdown string
  llm/                        server only
    client.ts                 Anthropic client + MODELS config (one place to change models)
    structured.ts             callStructured(): stream → parse → zod → fix-retry
    prompts/{extract,plan,review,repair}.ts
    extract.ts plan.ts review.ts repair.ts
evals/
  racetrack/{description.txt,testing.txt,input.json,expected.json}
  <more cases>/
  scoring.ts                  deterministic scorers shared with tests
  evals.test.ts               live run, skipped unless RUN_LIVE_EVALS=1
```

Enforcing "never import lib/llm from client components": an ESLint `no-restricted-imports` rule bans `@/lib/llm*` everywhere except `app/api/**`, `lib/llm/**` and `evals/**`. This needs no new dependency, and `npm run lint` catches a violation.

State between steps: there is no database, so the browser keeps each step's output and sends it to the next route. Every route **re-parses its input with zod**, so client data is never trusted.

## 2. The LLM pipeline

All four calls go through `callStructured(step, schema, prompt)`. It uses `client.messages.stream()` with `output_config.format: zodOutputFormat(schema)` and `finalMessage()`, sets adaptive thinking and an explicit `effort` per step, and records `usage` in the response so cost is visible.

### Inputs (`PlanRequest`)
```
description: string (1..60k chars)   testing?: string (..30k)
team: [{ name, skills: string[], hoursPerWeek: 1..60 }] (1..4, unique names)
startDate, deadline: ISO date (deadline > startDate)   notes?: string
```
Before any LLM call, code computes `capacity = { weeks, perPerson: [{name, totalHours}] }` and passes it to the plan step. The model is never asked to do the arithmetic.

### Step 1 — Extract (`claude-haiku-5-5`, effort `low`)
Input: description, testing and notes as plain text.
Output `ExtractedBrief`:
```
title, summary
requirements:   [{ text, quote, kind: functional|technical|deliverable|docs|process|bonus, mandatory }]
checklist:      [{ text, quote, section, mandatory, actionable }]
constraints:    [{ text, quote }]        e.g. "must use Socket.IO", "npm run dev → 1-min timer"
openQuestions:  [string]                 design decisions the brief leaves open
```
- **IDs are assigned by code** after parsing (R1…, C1…, K1…), never by the model. That keeps them stable and unique.
- `quote` must be verbatim from the source. Code checks it with a whitespace-normalised substring search and rejects made-up items.
- **Why Haiku:** this is reading and sorting a ~7K-token text, the work a small model is good at, and it costs a fraction of a cent. If the eval shows it misses items, change one line in `MODELS` to Sonnet 5.5.

### Step 2 — Plan (`claude-opus-5-5`, effort `high`, streaming, max_tokens ~32k)
Input: ExtractedBrief (with IDs), team, dates, capacity and notes.
Output `Plan`:
```
techStack:   [{ name, purpose, reason, requiredBy: string[] /*R/K ids*/ }]
milestones:  [{ id, title, goal, start, end, deliverables: string[] }]
tasks:       [{ id, title, description, milestoneId, assignee, estimateHours,
                dependsOn: string[], covers: { requirementIds, checklistIds } }]
risks:       [{ risk, likelihood: low|med|high, impact: low|med|high, mitigation }]
decisions:   [{ question, decision, reason }]     answers openQuestions
```
- The **coverage table is not generated by the model**. `lib/plan/coverage.ts` builds it from `tasks[].covers`, so the table and the tasks can never disagree.
- **Why Opus 5.5:** this is the step where quality matters. It has to sequence work, balance load across people and skills, and map about 55 checklist items to tasks. It is also the only expensive call, roughly $0.30–0.40 per run on the racetrack brief.

### Step 3 — Check (code + `claude-haiku-5-5`, effort `medium`)
**3a, deterministic (`lib/plan/validate.ts`)**, returns `Issue[]` with severity `error | warning`:
- errors: unknown requirement/checklist/milestone/task ID; assignee not in the team; a mandatory actionable checklist item with no task; a milestone outside [start, deadline] or ending before it starts; a task's dependency cycle; duplicate IDs
- warnings: a person's hours > 110% of capacity; a task depends on a task in a later milestone; an optional item uncovered; an empty milestone

**3b, LLM review:** input is the checklist plus the tasks mapped to each item. Output `Review`:
```
verdicts: [{ checklistId, verdict: covered|partial|missing, note }]
missingRisks: [string]
```
**Why Haiku:** each verdict is a narrow yes/no judgment on short text. If the eval shows weak judgments, switch it to Sonnet 5.5.

### Step 4 — Repair (`claude-opus-5-5`, only if needed)
Repair runs if 3a has errors or 3b marks a mandatory item `missing` or `partial`. It sends one call with the plan plus the issue list and gets back a full `Plan`. Then it re-runs 3a and the 3b review once, so the verdicts shown match the repaired plan (decided with the user at M6; the review costs < $0.01), and it never repairs a second time. Anything still open goes to the UI as visible warnings and never blocks the result.

### Retries and validation (in `structured.ts`)
| Failure | Handling |
|---|---|
| 429 / 5xx / network | SDK built-in `maxRetries: 2`, with no custom loop |
| `stop_reason: "refusal"` | Opus calls send server-side `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`). Haiku has no server-side fallback, so it returns a clear error. |
| `stop_reason: "max_tokens"` | one retry with 2× max_tokens, then an error |
| JSON fails zod (refinements the constrained schema can't express: dates, cross-field rules, quotes) | **one fix-retry**: append the zod error list and ask for corrected JSON, then a typed `PipelineError` |
| semantic problems | steps 3–4 above, one repair pass at most |
| time limit | each route sets `maxDuration = 300` (Vercel Hobby with fluid compute: default and maximum are both 300 s, confirmed in the Vercel docs on 2026-12-17). `callStructured` gives the whole step one 280 s deadline, covering SDK retries, the max_tokens retry and the fix-retry, through an abort signal on each call; when it runs out, the step fails with a typed `timeout` error instead of being killed by Vercel. |

Errors reach the UI as `{ step, kind, message }`, and the user can retry the failed step without redoing the earlier ones.

Rough cost per racetrack run: extract < $0.01, plan ~$0.35, review < $0.01, repair (when it runs) ~$0.40. Total **~$0.35–0.80**. Inputs are capped by size to bound spend.

## 3. Milestones
Every milestone follows the same steps: write tests first, implement, run `npm test && npm run lint && npm run build`, make one commit per finished step, deploy. The app is live from M0.

### [x] M0 — Scaffold and first deploy
- **Goal:** an empty Next.js TS app on Vercel with a test runner and lint.
- **Acceptance:** `npm test` runs a trivial vitest test, `lint` and `build` pass, and the Vercel URL shows a placeholder page. The ESLint import rule for `lib/llm` is in place. The function `maxDuration` on Hobby is confirmed and written in PLAN.md.
- **Test:** run the three commands, then open the Vercel URL.
- **Status:** code done and checked locally. Hobby `maxDuration` confirmed as 300 s (see the retry table). Still to do by hand: check the placeholder page on the Vercel URL.

### [x] M1 — Password gate
- **Goal:** strangers can't reach the page or the API.
- **Acceptance:** without the cookie, `/` redirects to `/login` and `/api/pipeline/*` returns 401. A wrong password shows an error. The right one sets an HttpOnly signed cookie with an expiry. `APP_PASSWORD` and `SESSION_SECRET` live only in Vercel env vars. `SESSION_SECRET` must be at least 32 characters (shorter fails closed). `POST /api/logout` clears the cookie. The signature covers the password, so changing `APP_PASSWORD` logs everyone out. **Known limit:** no rate limiting on `/api/login`, so use a long random `APP_PASSWORD` (20+ characters); real throttling needs shared state (e.g. Vercel KV) and a new dependency, so it is deferred to M8.
- **Changed after M8** (2026-12-18): `/` is public, so anyone can open the example plan (a saved fixture, no API call). It shows the form only with a valid session, and a "Log in" prompt otherwise. Other pages still redirect to `/login`, and `/api/pipeline/*` still returns 401 without the cookie. Logging out returns to `/`.
- **Test:** unit tests for sign/verify (tampered or expired cookie is rejected) and the login route. Then a manual check on the deployed URL in a private window.
- **Status:** code done and checked locally against a running server. Still to do by hand: set `APP_PASSWORD` and `SESSION_SECRET` (32+ chars) in Vercel, then check the deployed URL in a private window.

### [x] M2 — Schemas, input form and racetrack fixture (no LLM)
- **Goal:** every data shape is defined, and the form produces a valid `PlanRequest`.
- **Acceptance:** `schemas.ts` holds PlanRequest, ExtractedBrief, Plan and Review. The form has the two text fields, a 1–4 person team editor, dates and notes, and shows inline zod errors. `evals/racetrack/input.json` (a sample team plus dates) is added, along with hand-written fixture outputs (`extracted.fixture.json`, `plan.fixture.json`) that parse.
- **Test:** schema tests (valid and invalid cases: 5 members, deadline before start, duplicate names) and a component test for the form.
- **Status:** code and tests done locally (schemas in `lib/schemas.ts`, racetrack fixtures in `evals/racetrack/`, form in `app/components/BriefForm.tsx`). Reviewed and committed. `@testing-library/dom` (required peer of `@testing-library/react`) is approved.

### [x] M3 — Deterministic core and plan view (still no LLM)
- **Goal:** the whole output UI works on a fixture, and the app shows something useful once deployed.
- **Acceptance:** `capacity`, `validate`, `coverage` and `markdown` are implemented. PlanView shows milestones, tasks grouped by person, tech stack, risks, decisions, the coverage table (mandatory items first, uncovered items highlighted) and the issue list. A "Load example" button renders the racetrack fixture, and "Export Markdown" downloads a `.md` file.
- **Test:** unit tests with deliberately broken plans, one per validate rule; a Markdown snapshot test; a manual look at the deployed example.

### [x] M4 — LLM client and extract step
- **Goal:** the first real LLM call, done robustly.
- **Acceptance:** `callStructured` and `/api/pipeline/extract` work. IDs are assigned by code and quotes are verified. On racetrack, every checklist item has a quote found verbatim, the reviewer instructions are flagged `actionable: false`, the checklist count lands in the range in `expected.json`, and Socket.IO, Node.js, npm start/dev and env-var keys come out as constraints. The UI shows the extracted brief.
- **Test:** unit tests with a mocked SDK for each row of the retry table (zod-fail then fix, refusal, max_tokens). The live eval runs with `RUN_LIVE_EVALS=1 npm test -- evals`, with your API key in `.env.local`.
- **Status:** code, mocked tests and review fixes done; live eval passed on 2026-12-17 (racetrack: 62 checklist items, 27 requirements, 11 constraints, 0 warnings; 26,643 in / 15,622 out tokens, 2 calls, 49.5 s, about $0.01 on Haiku 5.5); the UI shows the extracted brief (checked by hand). Decisions: a quote that still can't be found after the one fix-retry is dropped and shown as a warning, instead of failing the step; the Opus refusal fallback (`fallbacks: "default"`) is added in M5, the first step that uses Opus. Needs `ANTHROPIC_API_KEY` in Vercel.

### [x] M5 — Plan step
- **Goal:** extract → plan end to end in the deployed app.
- **Acceptance:** `/api/pipeline/plan` streams progress, and the result passes zod. On racetrack, `validate` gives 0 errors, every assignee is a team member, and no one is over capacity by more than 10%. The progress UI shows the current step, and a failed step can be retried on its own.
- **Test:** mocked unit tests for the route; the live racetrack eval; one manual run on the deployed URL, noting time and cost.
- **Status:** code and mocked tests done; live eval passed on 2026-12-17 on a fresh racetrack extract (60 checklist items): 5 milestones, 19 tasks, 0 validate errors, 0 warnings; Ana 59 of 70 h, Ben 47 of 56 h; plan step 9,998 in / 10,834 out tokens, 1 call, 96 s, about $0.26 on Opus 5.5. Opus steps use server-side refusal fallback (`fallbacks: "default"`). `ANTHROPIC_API_KEY` is set in Vercel. Still to do by hand: one run on the deployed URL, noting time and cost.

### [x] M6 — Check and repair
- **Goal:** a trustworthy coverage table.
- **Acceptance:** the check and repair routes work as specified, with repair running only when needed and at most once. On racetrack, the final plan covers **every mandatory actionable checklist item**, and LLM verdicts are shown next to the coverage table. A seeded broken plan (for example, one with uncovered items) gets repaired.
- **Test:** unit tests with mocks (repair triggered or skipped, max one pass); the live eval; a manual check of the coverage table.
- **Status:** code and mocked tests done; live evals passed on 2026-12-17. Racetrack (fresh extract and plan): no repair needed, 64 of 64 mandatory items covered, 0 errors; the review marked 3 optional items missing (C66 state persistence, C67 driver-to-car assignment, C68 bonus features), shown as warnings. Seeded broken plan (unknown assignee, uncovered C5): one repair fixed all 4 problems, 0 errors, all items reviewed covered; repair 5,500 in / 2,865 out tokens, 25 s, about $0.08. Decision: after a repair the review runs once more, so the verdicts match the repaired plan; never a second repair. Still to do by hand: check the coverage table and its review column on the deployed URL. Open: the Markdown export does not include the review verdicts yet (M8).

### [x] M7 — Eval suite
- **Goal:** a way to measure quality when prompts or models change.
- **Acceptance:** `evals/scoring.ts` scores coverage %, quote validity, error count, capacity overrun, run time and cost per case. `npm run eval` prints a table. There are 3 or more cases: racetrack, a solo-developer case with no checklist, a too-short deadline (it should report the risk rather than over-assign), and a brief you supply. Results are written down in PLAN.md as the baseline.
- **Test:** the eval suite itself; its scorers have unit tests.
- **Status:** suite, scorers and 3 cases done (`racetrack`, `racetrack-short` = racetrack with 2 weeks, `solo` = one developer, no checklist). Still to do: your own brief in `evals/your-brief/` (see its README), then add its row to the baseline.
- **Baseline** (`npm run eval`, 2026-12-17; all PASS; about $0.91 in total):

  | case | items | coverage | review ok | quotes | errors | warn | overrun | repaired | max step | time | cost |
  |---|---|---|---|---|---|---|---|---|---|---|---|
  | racetrack | 70 | 100% | 100% | 100% | 0 | 3 | 0% | yes | 111 s | 249 s | $0.56 |
  | racetrack-short | 59 | 100% | 100% | 100% | 0 | 0 | 0% | no | 67 s | 132 s | $0.22 |
  | solo | 0 | n/a | n/a | 100% | 0 | 0 | 0% | no | 47 s | 58 s | $0.13 |

  coverage = mandatory actionable items covered by tasks; review ok = of those, the share the review calls covered; overrun = worst person over their hours. Each step stays well under the 280 s budget.
- **After the M7 code review:** the table also has h/item (planned hours per mandatory item; the full racetrack plan has about 1.6). racetrack-short now also needs at least 1 h per mandatory item and a real capacity risk (narrower pattern). The baseline run above squeezed 59 items into 36 hours, so it **would now FAIL**; that is expected until the M8 change below.

### [x] M8 — Hardening and README
- **Goal:** ready to share.
- **Carried over from M7:** when the work can't fit before the deadline, the plan should say so instead of squeezing estimates. Today validate makes any uncovered mandatory item an error, which triggers a repair that pushes the plan to cover everything. Decide how a plan can mark items "won't fit" (a risk or warning, not an error), then make `racetrack-short` pass.
- **Acceptance:** login rate limiting (per-IP throttle; needs shared storage and a new dependency, so ask first); input size limits; clear error messages for each failure kind; the plan view and export also work for a partial result (step 3 failed); per-run usage shown in a small footer; a README with setup, env vars, deploy steps and how to run evals.
- **Test:** a manual run through each error path (bad password, oversized input, simulated LLM failure via an env flag); the full test suite.
- **Status:** code and tests done locally. Decisions with the user: login rate limiting uses Upstash Redis (10 attempts per 10 minutes per IP, fails open with a logged error if Redis is unreachable or not configured); a plan lists checklist items that won't fit in `deferred` with a reason (a warning, not an error, and never a repair reason) instead of squeezing estimates. Body size limits on every route (413). Error kinds now include `rate_limited`, `overloaded`, `auth` and `too_large`, each with advice in the UI. The plan and its export still show when check or repair fails. The export includes the review verdicts. `SIMULATE_LLM_FAILURE=step:kind` fails a step without an API call. README written. Still to do by hand: add Upstash Redis in Vercel; the manual error-path run on the deployed URL.
- **After the ultrareview** (2026-12-18): a mandatory item may be deferred only when the team's planned hours are at least 80% of its total hours; otherwise it is a `deferred-with-spare-capacity` error, so repair has to plan it. Repair reasons are de-duplicated, trimmed to 2,000 characters and capped at 200. Extract checks quotes against the same tag-stripped text the model saw. Request bodies are read as a stream and cut off at the limit. The rate-limit key prefers `x-real-ip`. One shared `validateForRequest` replaces five hand-built validate contexts.
- **Eval after M8** (`npm run eval -- racetrack racetrack-short`, 2026-12-17, about $0.70): racetrack PASS (60 items, 100% coverage, 0 deferred, 1.8 h/item, no repair, 139 s, $0.28). racetrack-short **FAIL**: it now defers 15 items and names the capacity risk, but still squeezes the rest (75% coverage at 0.7 h/item, review ok 73%, repaired, 199 s, $0.42). **Open:** give the plan step a realistic-hours yardstick (an extra estimate step) or a firmer "estimate as if there were no deadline, then defer" prompt, then rerun racetrack-short.

## Verification (whole app)
1. `npm test && npm run lint && npm run build` are green.
2. `RUN_LIVE_EVALS=1 npm run eval`: racetrack has 100% mandatory coverage and 0 validate errors.
3. On the deployed URL: log in, paste the racetrack brief and checklist, add a 3-person team, generate, check the coverage table, export Markdown.
