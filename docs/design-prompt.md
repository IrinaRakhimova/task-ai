# Design prompt: "Planner paper" redesign

Paste this into Claude Code (or say: "Follow docs/design-prompt.md").

---

Redesign the look of TaskPlanner. Keep it simple and calm, with one distinctive idea
carried through every page: **the app feels like a well-kept paper planner**:
paper, ink, a highlighter and a red pencil. It should not look like a default
SaaS dashboard (no gradients, no glassmorphism, no big rounded pastel cards, no
purple-blue hero). Restraint first: the "unusual" part comes from a few
consistent details, not from decoration everywhere.

## 1. What must not change

- **Styling stack:** CSS Modules only, no CSS framework, no new npm packages.
  `next/font/google` is allowed (it ships with Next.js); load at most two
  font families.
- **File structure** (see README "Styling"):
  - `app/styles/globals.css`: design tokens (CSS variables) and plain element defaults.
  - `app/styles/ui.module.css`: classes shared by several components.
  - `app/components/<Name>/<Name>.module.css`: styles used by one component only.
  - No inline `style={{}}` except dynamic values (e.g. a bar's width).
- **Behaviour and markup that tests rely on.** Change classes and wrappers freely,
  but keep these exactly:
  - button names: "Generate plan", "Add person", "Remove", "Export Markdown", "Retry",
    "Load example" / "Hide example", "Log out", "Enter"
  - field labels and their `htmlFor`/`id` pairs (Brief description, Testing checklist,
    Start date, Deadline, Name, Skills (comma-separated), Hours per week, Notes, Password)
  - "Step N of 3: …" in one element; `role="status"` on progress, `role="alert"` on errors
  - each person's `<h3>` contains only the name (put avatars outside it)
  - a review verdict renders as one text run `"<verdict>: <note>"` in one element
  - "Mandatory items covered: X of Y" plus "(N deferred: …)" in one element
  - "No issues." as its own element; the heading "Won't fit before the deadline"
  - the coverage table stays a real `<table>` with a header row
- Accessibility: WCAG AA contrast for text, visible keyboard focus, respect
  `prefers-reduced-motion`, nothing conveyed by colour alone.

## 2. Design tokens (globals.css)

Replace the current tokens with these (adjust slightly if contrast needs it):

| Token | Value | Use |
|---|---|---|
| `--paper` | `#FBF8F1` | page background (warm off-white) |
| `--sheet` | `#FFFEFB` | cards ("sheets of paper") |
| `--rule` | `#E7E1D3` | hairlines, borders, table rules |
| `--dot` | `#DDD5C3` | background dot grid |
| `--ink` | `#1F2433` | main text |
| `--ink-soft` | `#5C6170` | secondary text |
| `--ink-faint` | `#8F92A0` | hints, metadata |
| `--accent` | `#2F4AA8` | fountain-pen blue: primary buttons, links, focus |
| `--highlight` | `#FFE580` | highlighter yellow, used sparingly |
| `--pencil-red` | `#C2412D` | errors, missing items (like a teacher's red pencil) |
| `--leaf` | `#2F7D4F` | covered / success |
| `--amber` | `#A86410` | partial / warnings |
| `--radius` | `4px` | small radii everywhere; this is paper, not bubbles |
| `--shadow-sheet` | `2px 2px 0 var(--rule)` | flat offset shadow, like a sheet lying on a stack |

Background: `--paper` with a faint dot grid
(`radial-gradient(var(--dot) 1px, transparent 1px)` at `22px 22px`), like a
bullet-journal page. Cards sit on it as plain sheets.

## 3. Typography

- **Headings:** a characterful serif, e.g. "Fraunces" (or "Instrument Serif"),
  weight 500–600, slight negative letter-spacing. Page title about 2.2rem.
- **Body and UI:** a clean sans, e.g. "Inter" (or the system UI stack), 15px, line-height 1.55.
- **Ids and numbers** (R1, C5, T12, hours, dates): the system monospace stack,
  0.8rem, `--ink-soft`. Use tabular numbers for hours and counts.
- Small section labels above headings ("STEP 2 · PLAN") in small caps or
  uppercase, 0.72rem, letter-spacing 0.08em, `--ink-faint`.

## 4. The signature details (use all four, nothing more)

1. **Highlighter swipe.** Behind exactly one thing per section (the page title's
   key word, each card's main number, the coverage percentage), a yellow band
   covering the lower ~45% of the text:
   `background: linear-gradient(transparent 55%, var(--highlight) 55%)` with a
   tiny skew or uneven padding so it looks hand-drawn. Never on body text.
2. **Margin line.** Main cards have a thin red-pencil vertical rule 2.25rem from
   the left edge (like a notebook margin). Section labels and ids sit in that
   margin. Drop it on screens under 720px.
3. **Hand-drawn marks.** Coverage verdicts use small inline SVG marks instead
   of coloured dots: a ticked box (covered, `--leaf`), a half-filled box (partial,
   `--amber`), a circled cross (missing, `--pencil-red`), stroke 1.75, slightly
   imperfect paths. Keep the verdict text next to them.
4. **Flat offset shadows.** Sheets and primary buttons use the hard
   `--shadow-sheet` offset; on hover a button shifts 1px down and right and its
   shadow shrinks, like pressing a stamp. No blurred shadows anywhere.

## 5. Page by page

### Login (`app/login`)
- Centred sheet, max 380px wide, on the dot-grid paper.
- Logo, then "TaskPlanner" in the serif with "Planner" highlighted.
- One line under it in `--ink-soft`: "Enter the team password to continue."
- Password field, full-width primary button "Enter". Error under the button in
  red pencil with a small circled-cross mark.

### Home: header
- Thin header on `--paper` (not white) with a hairline bottom rule: logo plus
  "TaskPlanner" (serif) on the left, "Log out" as a quiet text button on the right.

### Home: intro
- Small label "SCHOOL PROJECT PLANNER", then the title "Plan your school project"
  in the serif, with "school project" highlighted, then the lead sentence (max 60ch).
- "Load example" as a secondary button on the right, styled like a paper tab.

### Home: brief form (one sheet)
- Section label "STEP 1 · THE BRIEF" in the margin.
- Brief description and testing checklist as tall textareas with faint ruled
  lines (repeating-linear-gradient of `--rule` every 1.55em, aligned with the text).
- Start date and deadline side by side, with a small "→" between them on wide screens.
- Team: each person is a row like a line in a register: name | skills | hours |
  remove (×, text button). "Add person" is a dashed-outline button under the rows.
- Footer row: muted note "A plan usually takes two to four minutes." on the left,
  primary "Generate plan" on the right.
- Field errors: red pencil text under the field, field border turns `--pencil-red`.

### Running (progress)
- A sheet with the label "WORKING ON IT".
- Three steps (Read brief · Plan · Check) as a horizontal row of checkboxes
  joined by a pencil line; done steps get a hand-drawn tick, the current one a
  gently pulsing ink dot.
- Under it: "Step N of 3: …" and the detail line (thinking / writing N characters).

### Errors and notices
- Error: sheet with a red-pencil left border (3px) and a circled-cross mark,
  title in `--ink`, advice in `--ink-soft`, "Retry" as primary button.
- Warnings ("not reviewed yet", "repair did not finish", extract warnings):
  same shape with an `--amber` border.
- "This plan was repaired once": `--accent` border, list of reasons in small text.

### Plan view
- **Title sheet:** label "YOUR PLAN", the brief title in the serif (2.2rem),
  the summary in `--ink-soft`, "Export Markdown" as a secondary button top-right.
  Below, four stat tiles separated by vertical hairlines, not boxed: milestones,
  tasks, planned hours, mandatory coverage %. Big serif numbers; the coverage %
  gets the highlighter.
- **Milestones:** a horizontal timeline like a ruler: a hairline with small
  ticks for each week and a labelled marker per milestone (title, dates in mono,
  goal below). It wraps to a vertical list under 720px.
- **Tasks by person:** one column per person, like index cards: header with an
  initial in a circle (ink outline, not filled), the name as `<h3>`, and
  "N tasks · H h" in mono. Tasks are rows separated by hairlines: title, then
  milestone id and hours as small mono tags on the right, description in `--ink-soft`.
- **Tech stack and Decisions:** two columns, laid out as definition lists (term
  in semibold, explanation below), no boxes.
- **Risks:** rows with the risk text and two small tags ("likelihood high",
  "impact med") with an outline tag whose border colour follows the level;
  mitigation below in `--ink-soft`. "Risks the reviewer added" as a sub-list
  with a small pencil icon.
- **Coverage:** "Mandatory items covered: X of Y" with the percentage
  highlighted, a thin progress bar drawn like a ruler (ticks every 10%), then
  the table: mono id, item text, a mandatory tag, "Covered by" task ids in mono,
  and the Review column with the hand-drawn marks. Uncovered mandatory rows get
  a faint red wash and the red margin line; optional ones a faint amber wash.
- **Won't fit before the deadline:** an amber-bordered sheet, items as a list
  with mono ids and the reason in `--ink-soft`.
- **Issues:** rows with a severity tag (error = red pencil, warning = amber) and
  the code in mono; "No issues." with a green tick mark.
- **Usage footer:** centred small mono text in `--ink-faint`, like a page footer.

### Extracted brief view (shown before the plan is ready)
- Same sheet style. Requirements and checklist as tables, matching the coverage
  table. Non-actionable checklist rows in `--ink-faint`. Constraints and open
  questions in two columns.

## 6. Motion

- Only small, purposeful motion: button press (1px shift, 80ms), the
  highlighter swipes drawing in left-to-right once when a plan appears
  (background-size 0 → 100%, 500ms), the progress dot pulse.
- Everything off under `prefers-reduced-motion: reduce`.

## 7. Responsive

- Max content width 1040px, 24px side padding.
- Under 720px: one column everywhere, margin line removed, timeline vertical,
  people stacked, tables scroll horizontally inside their sheet.

## 8. How to work

1. Read README "Styling", `app/styles/*` and every `app/components/*/*.tsx` first.
2. Before writing code, reply with a plan of at most 10 lines (which files change,
   which fonts, anything in this brief you'd adjust and why) and wait for my OK.
3. Do it in this order, checking after each: tokens and fonts → shared classes in
   `ui.module.css` → login → form → progress and notices → plan view → extracted view.
4. Put shared pieces (sheet, highlight, tags, marks, buttons) in `ui.module.css`;
   put the SVG marks in one small component (e.g. `app/components/Mark/Mark.tsx`).
5. Run `npm test`, `npm run lint` and `npm run build`; report only failures.
   Fix markup, not tests, if a test breaks because visible text changed.
6. Finish with a summary of at most 10 lines and tell me what to look at in
   `npm run dev` ("Load example" shows the full plan view without API calls).
   Do not commit until I've reviewed it.
