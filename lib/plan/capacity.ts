// Hours each person can give to the project. Code does this arithmetic, never the model.
import type { PlanRequest } from "@/lib/schemas";

export type Capacity = { weeks: number; perPerson: { name: string; totalHours: number }[] };

export function computeCapacity(req: Pick<PlanRequest, "team" | "startDate" | "deadline">): Capacity {
  const days = (Date.parse(req.deadline) - Date.parse(req.startDate)) / 86_400_000;
  const weeks = Math.max(1, Math.ceil(days / 7));
  return {
    weeks,
    perPerson: req.team.map((m) => ({ name: m.name, totalHours: weeks * m.hoursPerWeek })),
  };
}
