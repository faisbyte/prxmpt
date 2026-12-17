import { plural } from "~/lib/format";

const SHOWN = 5;

/** Models by requests over the year, as a ranked list with thin bars. */
export function ModelList({
  models,
}: {
  models: { name: string; requests: number }[];
}) {
  if (models.length === 0) {
    return <p className="text-ink-2">No model data yet</p>;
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
        <li key={m.name} className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-4">
            <span
              className={
                "other" in m
                  ? "text-ink-2"
                  : "truncate font-mono text-sm font-medium"
              }
            >
              {m.name}
            </span>
            <span className="shrink-0 text-ink-2">
              {plural(m.requests, "request")}
            </span>
          </div>
          <div className="h-1.5">
            <div
              data-testid="bar"
              className="h-1.5 bg-ink"
              style={{ width: `${Math.round((m.requests / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
