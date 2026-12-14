type SourceDay = {
  kind: string;
  prompts: number;
  activeMinutes: number;
  toolCalls: number;
};

export type SourceTotal = {
  kind: string;
  /** Days this source sent anything. */
  days: number;
  prompts: number;
  minutes: number;
  toolCalls: number;
};

/** Per-source totals over the given days, most active days first. */
export function sourceTotals<D extends { sources: SourceDay[] }>(
  days: D[],
): SourceTotal[] {
  const totals = new Map<string, SourceTotal>();
  for (const day of days) {
    for (const s of day.sources) {
      if (s.prompts + s.activeMinutes + s.toolCalls === 0) continue;
      const t = totals.get(s.kind) ?? {
        kind: s.kind,
        days: 0,
        prompts: 0,
        minutes: 0,
        toolCalls: 0,
      };
      t.days++;
      t.prompts += s.prompts;
      t.minutes += s.activeMinutes;
      t.toolCalls += s.toolCalls;
      totals.set(s.kind, t);
    }
  }
  return [...totals.values()].sort(
    (a, b) =>
      b.days - a.days ||
      b.prompts + b.minutes - (a.prompts + a.minutes) ||
      a.kind.localeCompare(b.kind),
  );
}
