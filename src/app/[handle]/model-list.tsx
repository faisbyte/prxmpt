import { plural } from "~/lib/format";

const SHOWN = 5;

/** Models by requests over the year, as a ranked list with thin bars. */
export function ModelList({
  models,
}: {
  models: { name: string; requests: number }[];
}) {
  if (models.length === 0) {
    return <p className="text-sm text-ink-2">No model data yet</p>;
  }
  const rest = models.slice(SHOWN);
  const rows = [
    ...models.slice(0, SHOWN),
    ...(rest.length > 0
      ? [
          {
            name: `${plural(rest.length, "other model")}`,
            requests: rest.reduce((n, m) => n + m.requests, 0),
            other: true,
          },
        ]
      : []),
  ];
  const max = models[0]!.requests;

  return (
    <ul className="flex flex-col gap-3">
      {rows.map((m) => (
        <li key={m.name} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-4 text-sm">
            <span
              className={
                "other" in m ? "text-ink-2" : "truncate font-mono text-xs"
              }
            >
              {m.name}
            </span>
            <span className="shrink-0 text-ink-2 tabular-nums">
              {plural(m.requests, "request")}
            </span>
          </div>
          <div className="h-1 rounded-full bg-raised">
            <div
              data-testid="bar"
              className="h-1 rounded-full bg-ink-3"
              style={{ width: `${Math.round((m.requests / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
