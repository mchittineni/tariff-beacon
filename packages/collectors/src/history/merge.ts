import type { Tariff } from "@tariff-beacon/schema";
import { toUkTime } from "../uk-time.ts";
import { getRecordKey, getSeriesKey, type HistoryRecord } from "./records.ts";

const startOf = ({ provenance }: Tariff) => Date.parse(provenance.effective.from);
const endOf = ({ provenance }: Tariff) => Date.parse(provenance.effective.to ?? "") || Infinity;

/**
 * Adds everything that is published now to the history.
 * - A published record replaces an older copy of itself, for example once it has an end date.
 * - An announced price that was withdrawn before it started is removed, as nobody ever paid it.
 * - A price with no end that is no longer published is kept, with the date it disappeared.
 */
export function mergePublished(
  history: readonly HistoryRecord[],
  published: readonly Tariff[],
  now: Date
): HistoryRecord[] {
  const current = new Set(published.map(getRecordKey));
  const listed = new Set(published.map(getSeriesKey));
  const today = toUkTime(now.getTime()).date;

  const older = history.flatMap((record): HistoryRecord[] => {
    const { tariff, unlistedOn } = record;
    if (current.has(getRecordKey(tariff)) || endOf(tariff) <= now.getTime()) {
      return current.has(getRecordKey(tariff)) ? [] : [record];
    }
    if (startOf(tariff) > now.getTime()) return [];
    // A later record of the same series replaces this one, so it does not need a date.
    if (listed.has(getSeriesKey(tariff)) || unlistedOn) return [record];
    return [{ tariff, unlistedOn: today }];
  });
  return [...older, ...published.map((tariff) => ({ unlistedOn: null, tariff }))];
}

/** Adds past prices without changing anything that was already stored. */
export function mergePast(
  history: readonly HistoryRecord[],
  past: readonly Tariff[]
): HistoryRecord[] {
  const stored = new Set(history.map(({ tariff }) => getRecordKey(tariff)));
  const added = past.filter((tariff) => !stored.has(getRecordKey(tariff)));
  return [...history, ...added.map((tariff) => ({ unlistedOn: null, tariff }))];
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
