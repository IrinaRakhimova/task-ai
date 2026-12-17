// Eval cases: every folder in evals/ with a case.json. Paths in case.json are relative to its folder.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { PlanRequestSchema, type PlanRequest } from "@/lib/schemas";
import type { Expect } from "./scoring";

export type EvalCase = { name: string; request: PlanRequest; expect: Expect };

const CaseFileSchema = z.object({
  about: z.string().optional(),
  description: z.string(),
  testing: z.string().optional(),
  input: z.union([z.string(), z.record(z.string(), z.unknown())]),
  expect: z.object({
    minMandatoryCoveragePct: z.number().optional(),
    maxErrors: z.number().optional(),
    maxOverrunPct: z.number().optional(),
    minQuoteValidityPct: z.number().optional(),
    emptyChecklist: z.boolean().optional(),
    riskPattern: z.string().optional(),
    minHoursPerMandatoryItem: z.number().optional(),
    minDeferred: z.number().optional(),
    maxDeferred: z.number().optional(),
  }),
});

const DEFAULT_ROOT = path.join(process.cwd(), "evals");

export function loadCases(root = DEFAULT_ROOT, only?: string[]): EvalCase[] {
  const names = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(root, d.name, "case.json")))
    .map((d) => d.name)
    .sort();
  if (only?.length) {
    const unknown = only.filter((n) => !names.includes(n));
    if (unknown.length) throw new Error(`Unknown eval case: ${unknown.join(", ")}. Cases: ${names.join(", ")}`);
  }
  return names.filter((n) => !only?.length || only.includes(n)).map((name) => loadCase(path.join(root, name), name));
}

function loadCase(dir: string, name: string): EvalCase {
  const read = (file: string) => readFileSync(path.join(dir, file), "utf8");
  try {
    const file = CaseFileSchema.parse(JSON.parse(read("case.json")));
    const input = typeof file.input === "string" ? JSON.parse(read(file.input)) : file.input;
    const request = PlanRequestSchema.parse({
      ...input,
      description: read(file.description),
      testing: file.testing ? read(file.testing) : undefined,
    });
    return { name, request, expect: file.expect };
  } catch (e) {
    throw new Error(`Eval case "${name}" is invalid: ${e instanceof Error ? e.message : e}`);
  }
}
