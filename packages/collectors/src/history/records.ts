import { tariffSchema, type Tariff } from "@tariff-beacon/schema";
import { z } from "zod";

export const historyRecordSchema = z.strictObject({
  unlistedOn: z.iso
    .date()
    .nullable()
    .describe(
      "The UK date from which prices with no end date were known to be withdrawn or replaced by a new version. Existing customers may still pay them."
    ),
  tariff: tariffSchema
});
export type HistoryRecord = z.infer<typeof historyRecordSchema>;

/** Everything that has its own series of prices over time. */
export function getSeriesKey(tariff: Tariff): string {
  const { sourceId, fuel, direction, region, paymentMethod, rates } = tariff;
  return [sourceId, fuel, direction, paymentMethod, rates.type, region].join(" ");
}

/** Everything that tells one record from another. */
export function getRecordKey(tariff: Tariff): string {
  return `${getSeriesKey(tariff)} ${tariff.provenance.effective.from}`;
}

/** True for prices that are set each day, such as Agile and Tracker. */
export function followsMarket({ rates }: Tariff): boolean {
  return rates.type === "half-hourly" || rates.type === "daily";
}
