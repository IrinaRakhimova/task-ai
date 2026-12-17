"use client";

import { useState } from "react";
import type { PlanRequest } from "@/lib/schemas";
import BriefForm from "./BriefForm";

// Temporary: shows the validated request until the plan view exists (M3).
export default function RequestPreview() {
  const [request, setRequest] = useState<PlanRequest | null>(null);
  return (
    <>
      <BriefForm onSubmit={setRequest} />
      {request && <pre style={{ background: "#f4f4f4", padding: 12 }}>{JSON.stringify(request, null, 2)}</pre>}
    </>
  );
}
