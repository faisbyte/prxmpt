import { shortDate, sourceTag } from "~/lib/format";
import type { Profile } from "~/server/profile";

type Day = Pick<Profile["days"][number], "date" | "level" | "sources">;

/** The whole year as a table: the text equivalent of the chart. */
export function DayTable({ days }: { days: Day[] }) {
  const rows = [...days]
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((d) =>
      d.sources.map((s, i) => ({ ...s, day: d, first: i === 0 })),
    );
  const th = "py-2 pr-4 font-normal whitespace-nowrap";

  return (
    <details className="group">
      <summary className="cursor-pointer text-lg font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        Show as a table
      </summary>
      {rows.length === 0 ? (
        <p className="mt-3 text-ink-2">No activity in the last 365 days.</p>
      ) : (
        <div
          className="mt-4 max-h-[32rem] overflow-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          tabIndex={0}
          role="region"
          aria-label="Activity by day"
        >
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-page text-sm text-ink-2">
              <tr className="border-b border-ink">
                <th className={`${th}`}>Date</th>
                <th className={th}>Active</th>
                <th className={th}>Source</th>
                <th className={`${th} text-right`}>Prompts</th>
                <th className={`${th} text-right`}>Agent minutes</th>
                <th className={`${th} text-right`}>Sessions</th>
                <th className={`${th} text-right`}>Tool calls</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r) => (
                <tr key={`${r.day.date}-${r.kind}`} className="h-9">
                  <td className="pr-4 whitespace-nowrap text-ink-2">
                    {r.first ? shortDate(r.day.date) : ""}
                  </td>
                  <td className="pr-4 text-ink-2">
                    {r.first ? (r.day.level > 0 ? "Yes" : "No") : ""}
                  </td>
                  <td className="pr-4 font-mono text-xs">
                    {sourceTag(r.kind)}
                  </td>
                  <td className="pr-4 text-right">{r.prompts}</td>
                  <td className="pr-4 text-right">{r.activeMinutes}</td>
                  <td className="pr-4 text-right">{r.sessions}</td>
                  <td className="pr-4 text-right">{r.toolCalls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
