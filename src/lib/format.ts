import type { IsoDate } from "./dates";

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// Dates have no time zone, so they are formatted as UTC midnight. The
// formatters are built once: the day table formats up to 365 dates.
const dateFormat = (weekday: boolean) => {
  const f = new Intl.DateTimeFormat("en-GB", {
    ...(weekday && { weekday: "short" as const }),
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return (date: IsoDate) => f.format(new Date(`${date}T00:00:00Z`));
};

/** "Tue, 10 Mar 2026". */
export const longDate = dateFormat(true);

/** The exporter-style id shown for a source, e.g. "claude-code". */
export const sourceTag = (kind: string) => kind.replaceAll("_", "-");

/** "10 Mar 2026", for tables. */
export const shortDate = dateFormat(false);
