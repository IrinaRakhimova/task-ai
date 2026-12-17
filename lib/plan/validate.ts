// Deterministic plan checks. Returns issues; never throws.
import { computeCapacity, type Capacity } from "@/lib/plan/capacity";
import type { ExtractedBrief, Plan, PlanRequest } from "@/lib/schemas";

export type Issue = { severity: "error" | "warning"; code: string; message: string };

export type ValidateContext = {
  brief: ExtractedBrief;
  team: { name: string }[];
  startDate: string;
  deadline: string;
  capacity: Capacity;
};

const OVER_CAPACITY_LIMIT = 1.1;
// A plan may defer a mandatory item only when the team's planned hours are at
// least this share of its total hours. With time left, the item must be planned.
export const DEFER_ALLOWED_FROM = 0.8;
const EPS = 1e-9;

export function validatePlan(plan: Plan, ctx: ValidateContext): Issue[] {
  const issues: Issue[] = [];
  const error = (code: string, message: string) => issues.push({ severity: "error", code, message });
  const warning = (code: string, message: string) => issues.push({ severity: "warning", code, message });

  const reqIds = new Set(ctx.brief.requirements.map((r) => r.id));
  const checkById = new Map(ctx.brief.checklist.map((c) => [c.id, c]));
  const members = new Set(ctx.team.map((m) => m.name));

  // Duplicate ids
  const msById = new Map<string, Plan["milestones"][number]>();
  for (const m of plan.milestones) {
    if (msById.has(m.id)) error("duplicate-id", `Milestone id ${m.id} is used more than once`);
    msById.set(m.id, m);
  }
  const tasksById = new Map<string, Plan["tasks"][number]>();
  for (const t of plan.tasks) {
    if (tasksById.has(t.id)) error("duplicate-id", `Task id ${t.id} is used more than once`);
    tasksById.set(t.id, t);
  }

  // Milestone dates
  for (const m of plan.milestones) {
    if (m.end < m.start) error("milestone-ends-before-start", `${m.id} ends before it starts`);
    if (m.start < ctx.startDate || m.end > ctx.deadline) {
      error("milestone-outside-window", `${m.id} is outside ${ctx.startDate} to ${ctx.deadline}`);
    }
  }

  // References
  for (const t of plan.tasks) {
    if (!msById.has(t.milestoneId)) error("unknown-milestone", `${t.id} refers to unknown milestone ${t.milestoneId}`);
    if (!members.has(t.assignee)) error("unknown-assignee", `${t.id} is assigned to ${t.assignee}, who is not on the team`);
    for (const r of t.covers.requirementIds) {
      if (!reqIds.has(r)) error("unknown-requirement", `${t.id} covers unknown requirement ${r}`);
    }
    for (const c of t.covers.checklistIds) {
      if (!checkById.has(c)) error("unknown-checklist", `${t.id} covers unknown checklist item ${c}`);
    }
    for (const d of t.dependsOn) {
      if (!tasksById.has(d)) error("unknown-task", `${t.id} depends on unknown task ${d}`);
    }
  }

  // Dependency cycles (depth-first search over known tasks)
  const state = new Map<string, "visiting" | "done">();
  let cycleFound = false;
  const visit = (id: string) => {
    state.set(id, "visiting");
    for (const d of tasksById.get(id)?.dependsOn ?? []) {
      if (!tasksById.has(d)) continue;
      if (state.get(d) === "visiting") cycleFound = true;
      else if (!state.has(d)) visit(d);
    }
    state.set(id, "done");
  };
  for (const id of tasksById.keys()) if (!state.has(id)) visit(id);
  if (cycleFound) error("dependency-cycle", "Some tasks depend on each other in a cycle");

  // Checklist coverage
  // An item the plan defers (won't fit before the deadline) is reported, not an
  // error, but only when the team is near capacity: otherwise deferring would be
  // a way to drop graded work, and it stays an error so repair plans it.
  const deferred = new Set((plan.deferred ?? []).map((d) => d.checklistId));
  const plannedHours = plan.tasks.reduce((h, t) => h + t.estimateHours, 0);
  const teamHours = ctx.capacity.perPerson.reduce((h, p) => h + p.totalHours, 0);
  const nearCapacity = teamHours > 0 && plannedHours >= teamHours * DEFER_ALLOWED_FROM - EPS;
  for (const d of plan.deferred ?? []) {
    if (!checkById.has(d.checklistId)) error("unknown-checklist", `Deferred item ${d.checklistId} is not in the checklist`);
  }
  for (const c of ctx.brief.checklist) {
    if (!c.actionable) continue;
    const covered = plan.tasks.some((t) => t.covers.checklistIds.includes(c.id));
    if (covered) continue;
    if (deferred.has(c.id)) {
      if (!c.mandatory) continue;
      if (nearCapacity) warning("deferred-mandatory", `Mandatory checklist item ${c.id} won't fit before the deadline (deferred)`);
      else
        error(
          "deferred-with-spare-capacity",
          `Mandatory checklist item ${c.id} is deferred, but the team has planned only ${plannedHours} of ${teamHours} h: plan a task for it`,
        );
      continue;
    }
    if (c.mandatory) error("uncovered-mandatory", `Mandatory checklist item ${c.id} has no task`);
    else warning("uncovered-optional", `Optional checklist item ${c.id} has no task`);
  }

  // Capacity
  for (const p of ctx.capacity.perPerson) {
    const planned = plan.tasks.filter((t) => t.assignee === p.name).reduce((sum, t) => sum + t.estimateHours, 0);
    if (planned > p.totalHours * OVER_CAPACITY_LIMIT + EPS) {
      warning("over-capacity", `${p.name} is planned for ${planned} h, over 110% of ${p.totalHours} h`);
    }
  }

  // Ordering and empty milestones
  for (const t of plan.tasks) {
    const own = msById.get(t.milestoneId);
    for (const d of t.dependsOn) {
      const depTask = tasksById.get(d);
      const depMs = depTask && msById.get(depTask.milestoneId);
      if (own && depMs && depMs.start > own.start) {
        warning("depends-on-later-milestone", `${t.id} depends on ${d}, which is in a later milestone`);
      }
    }
  }
  for (const m of plan.milestones) {
    if (!plan.tasks.some((t) => t.milestoneId === m.id)) warning("empty-milestone", `${m.id} has no tasks`);
  }

  return issues;
}

// validatePlan with the context built from the user's request, so the routes,
// the browser and the evals all check a plan the same way.
export function validateForRequest(
  plan: Plan,
  brief: ExtractedBrief,
  req: Pick<PlanRequest, "team" | "startDate" | "deadline">,
): Issue[] {
  return validatePlan(plan, { brief, team: req.team, startDate: req.startDate, deadline: req.deadline, capacity: computeCapacity(req) });
}
