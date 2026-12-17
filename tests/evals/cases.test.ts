import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadCases } from "@/evals/cases";

describe("loadCases", () => {
  it("loads the checked-in cases as valid requests", () => {
    const cases = loadCases();
    const names = cases.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["racetrack", "racetrack-short", "solo"]));
    expect(cases.length).toBeGreaterThanOrEqual(3);
    for (const c of cases) expect(c.request.description.length).toBeGreaterThan(100);
  });

  it("has a solo case with one person and no checklist", () => {
    const solo = loadCases(undefined, ["solo"])[0];
    expect(solo.request.team).toHaveLength(1);
    expect(solo.request.testing ?? "").toBe("");
    expect(solo.expect.emptyChecklist).toBe(true);
  });

  it("has a short-deadline case: the racetrack brief with two weeks, judged on risk instead of over-assignment", () => {
    const [full, short] = loadCases(undefined, ["racetrack", "racetrack-short"]);
    expect(short.request.description).toBe(full.request.description);
    expect(short.request.testing).toBe(full.request.testing);
    const days = (Date.parse(short.request.deadline) - Date.parse(short.request.startDate)) / 86_400_000;
    expect(days).toBe(14);
    expect(short.expect.maxOverrunPct).toBeDefined();
    expect(short.expect.riskPattern).toBeDefined();
  });

  it("runs only the named cases, and names the choices when one is unknown", () => {
    expect(loadCases(undefined, ["solo"]).map((c) => c.name)).toEqual(["solo"]);
    expect(() => loadCases(undefined, ["nope"])).toThrow(/nope.*racetrack/s);
  });

  it("skips folders without case.json, and rejects a case whose input is invalid", () => {
    const root = mkdtempSync(path.join(tmpdir(), "cases-"));
    mkdirSync(path.join(root, "empty"));
    mkdirSync(path.join(root, "ok"));
    writeFileSync(path.join(root, "ok", "brief.txt"), "Build a small app. ".repeat(10));
    const input = { team: [{ name: "Ana", skills: [], hoursPerWeek: 5 }], startDate: "2027-01-11", deadline: "2027-02-01" };
    writeFileSync(path.join(root, "ok", "case.json"), JSON.stringify({ description: "brief.txt", input, expect: {} }));
    expect(loadCases(root).map((c) => c.name)).toEqual(["ok"]);

    mkdirSync(path.join(root, "bad"));
    writeFileSync(path.join(root, "bad", "brief.txt"), "x");
    writeFileSync(path.join(root, "bad", "case.json"), JSON.stringify({ description: "brief.txt", input: { ...input, team: [] }, expect: {} }));
    expect(() => loadCases(root)).toThrow(/bad/);
  });

  it("the short case's risk pattern needs a real capacity risk, not any mention of time", () => {
    const [short] = loadCases(undefined, ["racetrack-short"]);
    const re = new RegExp(short.expect.riskPattern!, "i");
    for (const yes of ["The work won’t fit in two weeks", "Not enough time for all mandatory items", "Planned work is over capacity", "Cut scope to the mandatory checks"])
      expect(re.test(yes), yes).toBe(true);
    for (const no of ["Team may not execute integration tests in time", "The deadline is close to exams", "Scope of the README is unclear"])
      expect(re.test(no), no).toBe(false);
    expect(short.expect.minHoursPerMandatoryItem).toBeGreaterThan(0);
  });

  it("the full racetrack case also guards against a lost checklist", () => {
    const [racetrack] = loadCases(undefined, ["racetrack"]);
    expect(racetrack.expect.minMandatoryCoveragePct).toBe(100);
  });

  it("expects racetrack to fit (nothing deferred) and the short case to defer something", () => {
    const [racetrack, short] = loadCases(undefined, ["racetrack", "racetrack-short"]);
    expect(racetrack.expect.maxDeferred).toBe(0);
    expect(short.expect.minDeferred).toBeGreaterThanOrEqual(1);
  });
});

