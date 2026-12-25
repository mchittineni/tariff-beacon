/**
 * Rates are collected once a day, and scheduled jobs can start late. After this long, at least one
 * refresh was missed.
 */
const STALE_AFTER_HOURS = 36;

export function isStale(checkedAt: string, now: Date): boolean {
  return now.getTime() - Date.parse(checkedAt) > STALE_AFTER_HOURS * 3_600_000;
}
