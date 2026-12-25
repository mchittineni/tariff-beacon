import type { Tariff } from "@tariff-beacon/schema";
import type { Collector } from "../collector.ts";
import { checkRanges } from "../quality/checks.ts";
import { toUkTime } from "../uk-time.ts";
import type { HistoryRecord } from "./records.ts";
import type { HistoryStore } from "./store.ts";

export interface BackfillOptions {
  readonly collectors: readonly Collector[];
  readonly history: HistoryStore;
  /** The first UK date to ask for. */
  readonly since: string;
  /**
   * Read every version of one tariff, including those no longer sold. This is the source and the
   * family, such as "octopus/octopus-tracker". See `getFamilyId`.
   */
  readonly tariff?: string | undefined;
  readonly now?: Date;
  readonly log?: (line: string) => void;
}

/**
 * Keeps prices that have ended, and open-ended ones of old versions. Current prices come from the
 * daily refresh, which checks them more strictly.
 */
function toPast(tariff: Tariff, now: Date, isReplaced: boolean): HistoryRecord[] {
  const { effective } = tariff.provenance;
  const soldTo = tariff.availability?.to;
  if (effective.to !== null) {
    return Date.parse(effective.to) <= now.getTime() ? [{ unlistedOn: null, tariff }] : [];
  }
  if (Date.parse(effective.from) > now.getTime()) return [];
  if (soldTo && Date.parse(soldTo) <= now.getTime()) {
    return [{ unlistedOn: toUkTime(Date.parse(soldTo)).date, tariff }];
  }
  return isReplaced ? [{ unlistedOn: toUkTime(now.getTime()).date, tariff }] : [];
}

/** Adds past prices from sources that still have them. Current prices and the status stay as is. */
export async function runBackfill({
  collectors: all,
  history,
  since,
  tariff: wanted,
  now = new Date(),
  log = console.log
}: BackfillOptions): Promise<void> {
  const [source, family] = wanted?.split("/") ?? [];
  const collectors = wanted ? all.filter(({ id }) => id === source) : all;
  if (wanted && (collectors.length === 0 || !family)) {
    throw new Error(`"${wanted}" must be a source and a tariff, such as octopus/octopus-tracker`);
  }

  // One source that fails must not stop the others.
  const results = await Promise.allSettled(
    collectors.map(async ({ id, name, collect }) => {
      const { tariffs, failures, replaced } = await collect({ since, family });
      if (family && tariffs.length + failures.length === 0) {
        throw new Error(`No tariff is called "${family}"`);
      }
      const past = tariffs.flatMap((tariff) =>
        toPast(tariff, now, replaced?.has(tariff.sourceId) ?? false)
      );
      const products = Map.groupBy(past, ({ tariff }) => tariff.sourceId);
      const lines = failures.map(({ code, error }) => `  Not added: ${code}: ${error.message}`);
      const accepted: HistoryRecord[] = [];
      for (const [product, records] of products) {
        // Only the range is checked, because the past has real changes that a move check would stop.
        const [problem] = checkRanges(records.map(({ tariff }) => tariff));
        if (problem) lines.push(`  Not added: ${product}: ${problem.message}`);
        else accepted.push(...records);
      }
      await history.backfill(id, accepted);
      return [`${name}: ${accepted.length} records since ${since}`, ...lines];
    })
  );
  for (const [index, result] of results.entries()) {
    if (result.status === "fulfilled") for (const line of result.value) log(line);
    else log(`${collectors[index]?.name}: nothing was added. ${String(result.reason)}`);
  }
  if (results.every(({ status }) => status === "rejected")) throw new Error("Every source failed");
}
