import type { Tariff } from "@tariff-beacon/schema";
import { toUkTime } from "../uk-time.ts";
import { getRecordKey, getSeriesKey, type HistoryRecord } from "./records.ts";

const startOf = ({ provenance }: Tariff) => Date.parse(provenance.effective.from);
const endOf = ({ provenance }: Tariff) => Date.parse(provenance.effective.to ?? "") || Infinity;

/**
 * Adds everything that is published now to the history.
 * - A published record replaces an older copy of itself, for example once it has an end date.
 * - A published price that starts earlier and covers the start of a stored one corrects it.
 * - An announced price that was withdrawn before it started is removed, as nobody ever paid it.
 * - A price with no end that is no longer published is kept, with the date it disappeared.
 */
export function mergePublished(
  history: readonly HistoryRecord[],
  published: readonly Tariff[],
  now: Date
): HistoryRecord[] {
  const current = new Set(published.map(getRecordKey));
  const listed = Map.groupBy(published, getSeriesKey);
  const today = toUkTime(now.getTime()).date;

  const older = history.flatMap((record): HistoryRecord[] => {
    const { tariff, unlistedOn } = record;
    const start = startOf(tariff);
    const series = listed.get(getSeriesKey(tariff));
    if (current.has(getRecordKey(tariff))) return [];
    if (series?.some((other) => startOf(other) < start && endOf(other) > start)) return [];
    if (endOf(tariff) <= now.getTime()) return [record];
    if (start > now.getTime()) return [];
    // A later record of the same series replaces this one, so it does not need a date.
    if (series || unlistedOn) return [record];
    return [{ tariff, unlistedOn: today }];
  });
  return [...older, ...published.map((tariff) => ({ unlistedOn: null, tariff }))];
}

/** Adds past prices without changing anything that was already stored. */
export function mergePast(
  history: readonly HistoryRecord[],
  past: readonly HistoryRecord[]
): HistoryRecord[] {
  const stored = new Set(history.map(({ tariff }) => getRecordKey(tariff)));
  return [...history, ...past.filter(({ tariff }) => !stored.has(getRecordKey(tariff)))];
}

export type PriceQuery = Pick<Tariff, "sourceId" | "fuel" | "region" | "paymentMethod"> & {
  /** One product can have both single and day-night prices, for different meters. */
  readonly rateType: Tariff["rates"]["type"];
};

/** Finds the prices that applied at one instant. If two records cover it, the later one is right. */
export function findRecord(
  records: readonly HistoryRecord[],
  query: PriceQuery,
  at: Date
): HistoryRecord | null {
  const time = at.getTime();
  const matches = records.filter(
    ({ tariff }) =>
      tariff.sourceId === query.sourceId &&
      tariff.fuel === query.fuel &&
      tariff.region === query.region &&
      tariff.paymentMethod === query.paymentMethod &&
      tariff.rates.type === query.rateType &&
      startOf(tariff) <= time &&
      endOf(tariff) > time
  );
  return matches.sort((a, b) => startOf(b.tariff) - startOf(a.tariff))[0] ?? null;
}
