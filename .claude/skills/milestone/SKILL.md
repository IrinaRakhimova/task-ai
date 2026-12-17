---
name: milestone
description: Implement one milestone from PLAN.md. Use when the user says "do M3", "next milestone", "implement milestone 4" or runs /milestone with a milestone ID.
---

# Implementing a milestone

1. Read PLAN.md and CLAUDE.md. Implement only the milestone the user named.
2. If anything in it is unclear, seems wrong or needs a new dependency, ask before guessing.
3. Write tests first and confirm they fail. Then implement until they pass.
4. Run `npm test`, `npm run lint` and `npm run build`. Report only failures, not full output.
5. Give a summary of at most 10 lines: files changed, what the user must do by hand (Vercel, env vars), open questions.
6. Do NOT commit yet. Wait for the user to review.