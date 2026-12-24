const DAY_MS = 24 * 60 * 60 * 1000;

const format = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit"
});

/** The UK calendar date (2026-12-24) and time (16:30) at an instant. */
export function toUkTime(instant: number): { date: string; time: string } {
  const parts = new Map(format.formatToParts(instant).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`,
    time: `${parts.get("hour")}:${parts.get("minute")}`
  };
}

/** The instant a UK calendar day starts, which is 23:00 UTC the day before in summer. */
export function startOfUkDay(date: string): number {
  const utc = Date.parse(`${date}T00:00:00Z`);
  return toUkTime(utc).time === "00:00" ? utc : utc - 60 * 60 * 1000;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
