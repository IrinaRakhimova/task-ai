# TaskPlanner — spec

## Problem
School project briefs are split into a description and a separate testing/audit
checklist. I want one plan that covers both, split across the team, with a deadline.

## Users
Students in a team of 1–4.

## MVP
- Paste description + (optional) testing checklist as separate fields
- Inputs: team members (name, skills, hours/week), start date, deadline, notes
- Output: structured plan: milestones with dates, tasks per person, tech stack
  with reasons, risks, and a coverage table (checklist item → task)
- Export plan as Markdown

## Not in MVP
Accounts, saving plans to a database, editing plans in the app.

## Constraints
- Stack: React + Next.js (TypeScript) + Anthropic API, deployed on Vercel
- API key server-side only; simple password gate so strangers can't spend my credits