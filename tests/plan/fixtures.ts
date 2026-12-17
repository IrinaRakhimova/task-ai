import { readFileSync } from "node:fs";
import path from "node:path";
import type { ExtractedBrief, Plan } from "@/lib/schemas";

const dir = path.join(process.cwd(), "evals/racetrack");
const read = (name: string) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));

export const brief = read("extracted.fixture.json") as ExtractedBrief;
export const input = read("input.json");
export const plan = read("plan.fixture.json") as Plan;

export const clone = <T>(x: T): T => structuredClone(x);
