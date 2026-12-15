/** Calendar dates are ISO strings (YYYY-MM-DD) with no time zone attached. */
export type IsoDate = string;

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Building a formatter costs ~50x more than using one, and backfill buckets
// every line of a history, so keep one per time zone.
const formatters = new Map<string, Intl.DateTimeFormat>();

/** The calendar date of `instant` in an IANA time zone such as "Europe/Paris". */
export function localDateOf(instant: Date, timeZone: string): IsoDate {
  let format = formatters.get(timeZone);
  if (!format) {
    // en-CA formats dates as YYYY-MM-DD.
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, format);
  }
  return format.format(instant);
}
