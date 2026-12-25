import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Tariff } from "@tariff-beacon/schema";
import { z } from "zod";
import { readJson, writeLines } from "../files.ts";
import { addDays, toUkTime } from "../uk-time.ts";
import { getFamilyId } from "./families.ts";
import { findRecord, mergePast, mergePublished, type PriceQuery } from "./merge.ts";
import { followsMarket, getRecordKey, historyRecordSchema, type HistoryRecord } from "./records.ts";
import { joinVersions, type FamilySeries, type Period, type SeriesQuery } from "./series.ts";

/**
 * The price history of each source, in two kinds of file:
 * - `products/<code>.json` has every price of one product, and changes only when a price does.
 * - `days/<year>/<date>.json` has the market prices of one UK day. An old day never changes, so a
 *   new day does not make Git store the old ones again.
 */
export function createHistoryStore(folder: string) {
  const getProductFolder = (source: string) => join(folder, "history", source, "products");
  const getProductFile = (source: string, product: string) =>
    join(getProductFolder(source), `${encodeURIComponent(product)}.json`);
  const getDayFile = (source: string, date: string) =>
    join(folder, "history", source, "days", date.slice(0, 4), `${date}.json`);
  const getFile = (source: string, tariff: Tariff) =>
    followsMarket(tariff)
      ? getDayFile(source, toUkTime(Date.parse(tariff.provenance.effective.from)).date)
      : getProductFile(source, tariff.sourceId);

  const read = async (file: string): Promise<HistoryRecord[]> =>
    z.array(historyRecordSchema).parse((await readJson(file)) ?? []);
  const write = (file: string, records: readonly HistoryRecord[]) =>
    writeLines(file, records, ({ tariff }) => getRecordKey(tariff));

  async function listProductFiles(source: string): Promise<string[]> {
    const productFolder = getProductFolder(source);
    try {
      const names = await readdir(productFolder);
      return names
        .filter((name) => name.endsWith(".json"))
        .map((name) => join(productFolder, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  async function update(
    files: Iterable<string>,
    merge: (records: readonly HistoryRecord[], file: string) => HistoryRecord[]
  ): Promise<void> {
    // Read everything first, so that a damaged file stops the update before it changes anything.
    const updates: [string, HistoryRecord[]][] = [];
    for (const file of files) updates.push([file, merge(await read(file), file)]);
    for (const [file, records] of updates) await write(file, records);
  }

  return {
    /** Records what is published now. Running it again with the same tariffs changes nothing. */
    async add(source: string, published: readonly Tariff[], now: Date): Promise<void> {
      const byFile = Map.groupBy(published, (tariff) => getFile(source, tariff));
      // Products that are no longer published need a date, so their files are read too.
      const files = new Set([...byFile.keys(), ...(await listProductFiles(source))]);
      await update(files, (records, file) => mergePublished(records, byFile.get(file) ?? [], now));
    },

    /** Adds past prices. Prices that are already stored stay as they are. */
    async backfill(source: string, past: readonly HistoryRecord[]): Promise<void> {
      const byFile = Map.groupBy(past, ({ tariff }) => getFile(source, tariff));
      await update(byFile.keys(), (records, file) => mergePast(records, byFile.get(file) ?? []));
    },

    /** The prices of a tariff at one instant, or null if none are stored. */
    async find(source: string, query: PriceQuery, at: Date): Promise<HistoryRecord | null> {
      const files = [
        getDayFile(source, toUkTime(at.getTime()).date),
        getProductFile(source, query.sourceId)
      ];
      const records = await Promise.all(files.map(read));
      return findRecord(records.flat(), query, at);
    },

    /** One price series for a tariff across all of its versions. See `getFamilyId`. */
    async findSeries(
      source: string,
      family: string,
      query: SeriesQuery,
      period: Period
    ): Promise<FamilySeries> {
      const files: string[] = [];
      if (query.rateType === "half-hourly" || query.rateType === "daily") {
        const last = toUkTime(period.to.getTime() - 1).date;
        for (let date = toUkTime(period.from.getTime()).date; date <= last; date = addDays(date, 1))
          files.push(getDayFile(source, date));
      } else {
        files.push(...(await listProductFiles(source)));
      }
      const records = await Promise.all(files.map(read));
      const members = records.flat().filter(({ tariff }) => getFamilyId(tariff) === family);
      return joinVersions(members, query, period);
    }
  };
}
export type HistoryStore = ReturnType<typeof createHistoryStore>;
