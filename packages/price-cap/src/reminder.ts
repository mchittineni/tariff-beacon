import { capPeriods } from "./periods.ts";

/** Ofgem usually publishes the next cap about five weeks before it starts. */
const NOTICE_DAYS = 35;

/** Returns the first day of the next cap if it should be out but is not loaded, or null. */
export function findDueCap(today: string, periods = capPeriods): string | null {
  const lastDay = periods.at(-1)?.lastDay;
  if (!lastDay) return today;
  const start = Date.parse(lastDay) + 86_400_000;
  const daysLeft = (start - Date.parse(today)) / 86_400_000;
  return daysLeft <= NOTICE_DAYS ? new Date(start).toISOString().slice(0, 10) : null;
}
