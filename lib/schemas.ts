// All zod schemas. Pure zod, no SDK, so client components may import this file.
// (lib/llm/ is server-only and imports from here, never the other way round.)
import { z } from "zod";

export const MAX_DESCRIPTION = 60_000;
export const MAX_TESTING = 30_000;
export const MAX_NOTES = 5_000;
export const MAX_TEAM = 4;

const isoDate = z.iso.date({ error: "Enter a valid date" });
const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}\\d+$`), `Expected an id like ${prefix}1`);

// ---- Input ----------------------------------------------------------------

export const TeamMemberSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Name is too long"),
  skills: z.array(z.string().trim().min(1)).max(20),
  hoursPerWeek: z
    .number({ error: "Hours per week is required" })
    .int("Hours must be a whole number")
    .min(1, "At least 1 hour per week")
    .max(60, "At most 60 hours per week"),
});

export const PlanRequestSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, "Brief description is required")
      .max(MAX_DESCRIPTION, `Brief description is over ${MAX_DESCRIPTION} characters`),
    testing: z.string().max(MAX_TESTING, `Testing checklist is over ${MAX_TESTING} characters`).optional(),
    team: z
      .array(TeamMemberSchema)
      .min(1, "Add at least one team member")
      .max(MAX_TEAM, `A team has at most ${MAX_TEAM} members`)
      .refine(
        (members) => {
          const names = members.map((m) => m.name.trim().toLowerCase()).filter(Boolean);
          return new Set(names).size === names.length;
        },
        "Team member names must be unique",
      ),
    startDate: isoDate,
    deadline: isoDate,
    notes: z.string().max(MAX_NOTES, `Notes are over ${MAX_NOTES} characters`).optional(),
  })
  .refine((d) => d.deadline > d.startDate, {
    message: "Deadline must be after the start date",
    path: ["deadline"],
  });

export type TeamMember = z.infer<typeof TeamMemberSchema>;
export type PlanRequest = z.infer<typeof PlanRequestSchema>;

// ---- Extract output (ids assigned by code) --------------------------------

export const RequirementSchema = z.object({
  id: id("R"),
  text: z.string().min(1),
  quote: z.string().min(1),
  kind: z.enum(["functional", "technical", "deliverable", "docs", "process", "bonus"]),
  mandatory: z.boolean(),
});

export const ChecklistItemSchema = z.object({
  id: id("C"),
  text: z.string().min(1),
  quote: z.string().min(1),
  section: z.string().min(1),
  mandatory: z.boolean(),
  actionable: z.boolean(),
});

export const ConstraintSchema = z.object({
  id: id("K"),
  text: z.string().min(1),
  quote: z.string().min(1),
});

export const ExtractedBriefSchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  requirements: z.array(RequirementSchema),
  checklist: z.array(ChecklistItemSchema),
  constraints: z.array(ConstraintSchema),
  openQuestions: z.array(z.string().min(1)),
});

export type ExtractedBrief = z.infer<typeof ExtractedBriefSchema>;

// What the model returns for extract: the same shape without ids (code assigns them).
export const ExtractOutputSchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  requirements: z.array(RequirementSchema.omit({ id: true })),
  checklist: z.array(ChecklistItemSchema.omit({ id: true })),
  constraints: z.array(ConstraintSchema.omit({ id: true })),
  openQuestions: z.array(z.string().min(1)),
});

export type ExtractOutput = z.infer<typeof ExtractOutputSchema>;

// ---- Plan output ----------------------------------------------------------

const level = z.enum(["low", "med", "high"]);

export const TechStackItemSchema = z.object({
  name: z.string().min(1),
  purpose: z.string().min(1),
  reason: z.string().min(1),
  requiredBy: z.array(z.string()),
});

export const MilestoneSchema = z
  .object({
    id: id("M"),
    title: z.string().min(1),
    goal: z.string().min(1),
    start: isoDate,
    end: isoDate,
    deliverables: z.array(z.string().min(1)),
  })
  .refine((m) => m.end >= m.start, { message: "Milestone ends before it starts", path: ["end"] });

export const TaskSchema = z.object({
  id: id("T"),
  title: z.string().min(1),
  description: z.string().min(1),
  milestoneId: id("M"),
  assignee: z.string().min(1),
  estimateHours: z.number().positive().max(500),
  dependsOn: z.array(id("T")),
  covers: z.object({
    requirementIds: z.array(id("R")),
    checklistIds: z.array(id("C")),
  }),
});

export const RiskSchema = z.object({
  risk: z.string().min(1),
  likelihood: level,
  impact: level,
  mitigation: z.string().min(1),
});

export const DecisionSchema = z.object({
  question: z.string().min(1),
  decision: z.string().min(1),
  reason: z.string().min(1),
});

// A checklist item the plan says can't be done before the deadline, and why.
export const DeferredSchema = z.object({
  checklistId: id("C"),
  reason: z.string().min(1),
});

export const PlanSchema = z.object({
  techStack: z.array(TechStackItemSchema),
  milestones: z.array(MilestoneSchema),
  tasks: z.array(TaskSchema),
  risks: z.array(RiskSchema),
  decisions: z.array(DecisionSchema),
  deferred: z.array(DeferredSchema),
});

export type Plan = z.infer<typeof PlanSchema>;

// What the browser sends to the plan route: its own request plus step 1's output.
export const PlanStepInputSchema = z.object({ request: PlanRequestSchema, brief: ExtractedBriefSchema });
export type PlanStepInput = z.infer<typeof PlanStepInputSchema>;

// The check and repair routes also get the plan to check or repair.
export const CheckStepInputSchema = PlanStepInputSchema.extend({ plan: PlanSchema });
export type CheckStepInput = z.infer<typeof CheckStepInputSchema>;

export const MAX_REPAIR_REASONS = 200;
export const MAX_REPAIR_REASON_CHARS = 2_000;
// Repair runs only when needed, so it needs at least one reason.
export const RepairStepInputSchema = CheckStepInputSchema.extend({
  reasons: z
    .array(z.string().min(1).max(MAX_REPAIR_REASON_CHARS))
    .min(1, "Repair needs at least one problem to fix")
    .max(MAX_REPAIR_REASONS),
});
export type RepairStepInput = z.infer<typeof RepairStepInputSchema>;

// ---- Review output --------------------------------------------------------

export const ReviewSchema = z.object({
  verdicts: z.array(
    z.object({
      checklistId: id("C"),
      verdict: z.enum(["covered", "partial", "missing"]),
      note: z.string(),
    }),
  ),
  missingRisks: z.array(z.string()),
});

export type Review = z.infer<typeof ReviewSchema>;
