"use client";

import { useState } from "react";
import example from "@/evals/racetrack/extracted.fixture.json";
import examplePlan from "@/evals/racetrack/plan.fixture.json";
import exampleInput from "@/evals/racetrack/input.json";
import { validateForRequest } from "@/lib/plan/validate";
import type { ExtractedBrief, Plan } from "@/lib/schemas";
import PlanView from "../PlanView/PlanView";
import ui from "@/app/styles/ui.module.css";
import styles from "./ExampleView.module.css";

// A finished example plan (the racetrack fixture), so visitors see the result before running one.
export default function ExampleView() {
  const [open, setOpen] = useState(false);
  const brief = example as ExtractedBrief;
  const plan = examplePlan as Plan;
  const issues = validateForRequest(plan, brief, exampleInput);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} className={`${ui.secondary} ${styles.tab}`}>
        {open ? "Hide example" : "Load example"}
      </button>
      {open && (
        <div className={ui.fullWidth}>
          <PlanView brief={brief} plan={plan} issues={issues} />
        </div>
      )}
    </>
  );
}
