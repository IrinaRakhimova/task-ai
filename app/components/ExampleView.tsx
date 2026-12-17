"use client";

import { useState } from "react";
import example from "@/evals/racetrack/extracted.fixture.json";
import examplePlan from "@/evals/racetrack/plan.fixture.json";
import exampleInput from "@/evals/racetrack/input.json";
import { computeCapacity } from "@/lib/plan/capacity";
import { validatePlan } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan } from "@/lib/schemas";
import PlanView from "./PlanView";

// Temporary entry point for M3: renders the racetrack fixture with live validation.
export default function ExampleView() {
  const [open, setOpen] = useState(false);
  const brief = example as ExtractedBrief;
  const plan = examplePlan as Plan;
  const issues = validatePlan(plan, {
    brief,
    team: exampleInput.team,
    startDate: exampleInput.startDate,
    deadline: exampleInput.deadline,
    capacity: computeCapacity(exampleInput),
  });
  return (
    <section>
      <button type="button" onClick={() => setOpen((o) => !o)}>
        {open ? "Hide example" : "Load example"}
      </button>
      {open && <PlanView brief={brief} plan={plan} issues={issues} />}
    </section>
  );
}
