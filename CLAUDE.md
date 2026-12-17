# TaskPlanner

Next.js (App Router, TypeScript) app that turns school project briefs into team plans
using a 3-step LLM pipeline. Spec: SPEC.md. Roadmap and status: PLAN.md.

## Commands
- npm run dev / npm run build / npm test / npm run lint

## Structure
- app/        — UI and API routes
- lib/llm/    — pipeline steps (extract, plan, check), prompts (zod schemas live in lib/schemas.ts)
- evals/      — sample briefs + expected checks

## Rules
- All LLM output is validated with zod schemas in lib/schemas.ts
- API key only in server code; never import lib/llm from client components
- Write tests before implementation; run tests + lint before saying a task is done
- Small commits, one per finished step
- Don't add dependencies without asking me first
- Next.js 16: use proxy.ts, never middleware.ts
- Only dependencies from PLAN.md's approved list; ask before adding any other
- Keep command output short: report failures, not full logs
- For searches across many files, use the codebase-explorer subagent
