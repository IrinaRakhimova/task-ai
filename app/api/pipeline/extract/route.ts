import { NextResponse } from "next/server";
import { getClient } from "@/lib/llm/client";
import { toStepError } from "@/lib/llm/errors";
import { runExtract } from "@/lib/llm/extract";
import { failStep, readInput } from "@/lib/llm/route-input";
import { PlanRequestSchema } from "@/lib/schemas";

// Vercel Hobby allows up to 300 s per function (fluid compute).
export const maxDuration = 300;

export async function POST(request: Request) {
  const input = await readInput(request, PlanRequestSchema, "extract");
  if (!input.ok) return input.response;
  try {
    return NextResponse.json(await runExtract(input.data, { client: getClient() }));
  } catch (e) {
    const { status, error } = toStepError("extract", e);
    return failStep("extract", status, error.kind, error.message);
  }
}
