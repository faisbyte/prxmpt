import type { IsoDate } from "./dates";

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** "Tue, 10 Mar 2026". Dates have no time zone, so format them as UTC. */
export const longDate = (date: IsoDate) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

/** The exporter-style id shown for a source, e.g. "claude-code". */
export const sourceTag = (kind: string) => kind.replaceAll("_", "-");
