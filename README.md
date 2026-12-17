# TaskPlanner

Turns a school project brief into a team plan. You paste the project description and, if the brief has one, its testing or audit checklist. You add the team (names, skills, hours per week) and the dates. The app returns milestones, tasks per person, a tech stack with reasons, risks, the decisions the brief leaves open, and a coverage table that maps every checklist item to the tasks that cover it. The plan can be exported as Markdown.

It is a Next.js app (App Router, TypeScript) that calls the Claude API through a 4-step pipeline. There are no accounts and no database, and a shared password keeps strangers from spending the API credits. The home page and its example plan are public; making a plan needs the password.

## How it works

The browser runs the steps in order, one API route each, and keeps each step's output, so a failed step can be retried on its own.

| Step | Route | Model | What it does |
|---|---|---|---|
| 1 Extract | `/api/pipeline/extract` | Claude Haiku 5.5 | Reads the brief into requirements, checklist items and constraints. Every item quotes the brief word for word, and code checks the quotes. |
| 2 Plan | `/api/pipeline/plan` | Claude Opus 5.5 | Plans milestones and tasks within each person's hours (computed by code). Work that can't fit before the deadline is listed as deferred, with a reason, instead of squeezing the estimates. Streams progress. |
| 3 Check | `/api/pipeline/check` | code + Haiku 5.5 | Code checks ids, dates, assignees, capacity and coverage. Haiku judges whether each checklist item's tasks really cover it. |
| 4 Repair | `/api/pipeline/repair` | Opus 5.5 | Runs only if step 3 found errors or a mandatory item that isn't covered. It runs once at most, and then step 3 runs again. |

More detail is in [PLAN.md](PLAN.md), and the original spec is in [SPEC.md](SPEC.md).

A full run usually takes 2–4 minutes and costs about $0.15–0.60, depending on the size of the brief and on whether a repair runs. The footer under each plan shows that run's token usage.

## Setup

You need Node.js 20.12 or newer and an Anthropic API key, which you can create in the [Claude Console](https://platform.claude.com) under API Keys.

```bash
npm install
cp .env.example .env.local   # or create .env.local by hand, see below
npm run dev                  # http://localhost:3000
```

### Environment variables

| Name | Needed | What it is |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | Your Claude API key. It is only used on the server. |
| `APP_PASSWORD` | yes | The password for the login page. |
| `SESSION_SECRET` | yes | At least 32 random characters, used to sign the login cookie. Create one with `openssl rand -base64 48`. Changing it, or changing `APP_PASSWORD`, logs everyone out. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | in production | Upstash Redis, used for login rate limiting (10 attempts per 10 minutes per IP address). `KV_REST_API_URL` and `KV_REST_API_TOKEN`, the names the Vercel Marketplace uses, work too. Without them, logins are not limited: that's fine locally, and the server logs a warning in production. |
| `SIMULATE_LLM_FAILURE` | no, testing only | Makes a step fail without calling the API, so you can test the error messages, e.g. `plan:timeout` or `extract:refusal,repair:invalid_output`. Steps: `extract`, `plan`, `review` (inside check), `repair`. Kinds: `refusal`, `max_tokens`, `invalid_output`, `timeout`. Remove it when you're done. |

A local `.env.local` looks like this. It is git-ignored, so never commit the real values.

```
ANTHROPIC_API_KEY=sk-ant-...
APP_PASSWORD=choose-a-password
SESSION_SECRET=paste-48-random-bytes-here
```

## Commands

```bash
npm run dev     # development server
npm test        # unit and component tests (mocked, no API calls)
npm run lint
npm run build
npm run eval    # eval suite: real API calls, see below
```

## Styling

Plain CSS Modules, no CSS framework.

- `app/styles/globals.css`: design tokens (colours, radii, fonts as CSS variables) and defaults for plain elements. Imported once in `app/layout.tsx`. Change the look here, e.g. `--accent`.
- `app/styles/ui.module.css`: shared classes used by several components (cards, buttons, fields, badges, notices, tables, layout helpers). Import it as `ui`.
- `app/components/<Name>/`: one folder per component, holding `<Name>.tsx` and, if it has its own styles, `<Name>.module.css`. Helpers used only by that component sit in the same folder (e.g. `PlanRunner/step-errors.ts`). Import components by file, e.g. `@/app/components/PlanView/PlanView`; there are no `index.ts` files.
- Pages follow the same rule: `app/page.module.css`, `app/login/page.module.css`.

A class used by one component goes in that component's module; move it to `ui.module.css` once a second component needs it.

## Deploy to Vercel

1. Push the repository to GitHub and import it in Vercel (Add New → Project). The defaults work for Next.js.
2. In Project → Settings → Environment Variables, add `ANTHROPIC_API_KEY`, `APP_PASSWORD` and `SESSION_SECRET`.
3. For login rate limiting, add Upstash Redis from the Vercel Marketplace (Storage → Upstash → Redis, free plan) and connect it to the project, which adds its environment variables for you. You can also create a database at upstash.com and add the two `UPSTASH_REDIS_REST_*` variables yourself.
4. Deploy. Environment variables only reach deployments made after they were added, so redeploy if you add them later.

Each route allows up to 300 seconds, the maximum on the Hobby plan, and each step stops itself at 280 seconds with a clear error.

## Evals

The eval suite runs the whole pipeline on fixed cases and scores the result. Use it when you change a prompt or a model.

```bash
npm run eval                      # all cases, in parallel (about $1–2)
npm run eval -- racetrack solo    # only the named cases
```

It prints a table, also saved in `evals/results/latest.txt` and `latest.json`, with these columns:
- mandatory coverage, and how many items were deferred
- the share of items the review agrees are covered
- quote validity
- validate errors and warnings
- the worst capacity overrun
- planned hours per mandatory item
- whether a repair ran
- the slowest step, the total time and the cost

Each case passes or fails against the expectations in its `case.json`. The baseline is in PLAN.md (M7).

| Case | What it tests |
|---|---|
| `racetrack` | The full racetrack brief and checklist, 2 people, 7 weeks. |
| `racetrack-short` | The same brief with only 2 weeks: the plan should defer work and say so, not squeeze the estimates. |
| `solo` | One developer, a small brief, no checklist. |
| `your-brief` | Add your own: see `evals/your-brief/README.md`. |

The smaller live checks per milestone run with `RUN_LIVE_EVALS=1 npm test -- evals` (see `evals/evals.test.ts`).

## When something fails

Each failed step shows what happened, what to try, and a Retry button that re-runs only that step. If the check or the repair fails, the plan is still shown and can be exported. It is marked as not reviewed, or as not repaired.

| You see | Likely cause |
|---|---|
| "Server is not configured" at login | `APP_PASSWORD` is missing, or `SESSION_SECRET` is missing or shorter than 32 characters. |
| "Too many login attempts" | 10 attempts from your IP address in the last 10 minutes. Wait, then try again. |
| "The server's API key was rejected" | `ANTHROPIC_API_KEY` is missing or wrong in the server's environment. |
| "took too long" | A step ran past 280 seconds. Retry, or shorten the brief. |
| "overloaded" or "rate limiting" | The AI service is busy or limiting the account. Wait a minute. |
