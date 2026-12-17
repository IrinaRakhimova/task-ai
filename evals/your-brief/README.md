# Your brief (4th eval case)

This folder is skipped until it has a `case.json`. To add the case:

1. Put the brief here: `description.txt`, and `testing.txt` if the brief has a testing or audit checklist.
2. Add `case.json`:

```json
{
  "description": "description.txt",
  "testing": "testing.txt",
  "input": {
    "team": [{ "name": "Ana", "skills": ["react"], "hoursPerWeek": 10 }],
    "startDate": "2027-01-11",
    "deadline": "2027-03-01",
    "notes": ""
  },
  "expect": { "minMandatoryCoveragePct": 100, "maxErrors": 0, "maxOverrunPct": 10, "minQuoteValidityPct": 95 }
}
```

Leave `testing` out if there is no checklist. `input` can also be a file name, as in `../racetrack/case.json`.
Every field of `expect` is optional; see `Expect` in `evals/scoring.ts`.

3. Run only this case: `npm run eval -- your-brief`
