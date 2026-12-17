// Layout for the milestone ruler: each milestone gets a column sized by the
// days until the next one starts (the last one: until its own end). Columns
// also have a minimum width, so each one draws its own stretch of the ruler,
// with a tick every week: weekPct is one week as a share of that column.

type Dated = { id: string; start: string; end: string };

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY_MS;

export function timelineLayout<T extends Dated>(input: T[]) {
  const milestones = [...input].sort((a, b) => a.start.localeCompare(b.start));
  const days = milestones.map((m, i) => {
    const next = milestones[i + 1];
    const span = next ? dayNumber(next.start) - dayNumber(m.start) : dayNumber(m.end) - dayNumber(m.start) + 1;
    return Math.max(1, span);
  });
  return { milestones, days, weekPct: days.map((d) => (7 / d) * 100) };
}
