import type { Tariff } from "@tariff-beacon/schema";
import type { Collector } from "../collector.ts";
import { checkRanges } from "../quality/checks.ts";
import type { HistoryStore } from "./store.ts";

export interface BackfillOptions {
  readonly collectors: readonly Collector[];
  readonly history: HistoryStore;
  /** The first UK date to ask for. */
  readonly since: string;
  readonly now?: Date;
  readonly log?: (line: string) => void;
}

/**
 * Adds past prices from sources that still have them. Only products that are listed now can be
 * read. The current prices and the status are not changed.
 */
export async function runBackfill({
  collectors,
  history,
  since,
  now = new Date(),
  log = console.log
}: BackfillOptions): Promise<void> {
  // One source that fails must not stop the others.
  const results = await Promise.allSettled(
    collectors.map(async ({ id, name, collect }) => {
      const { tariffs, failures } = await collect({ since });
      // Current prices come from the daily refresh, which checks them more strictly.
      const past = tariffs.filter(
        ({ provenance: { effective } }) =>
          effective.to !== null && Date.parse(effective.to) <= now.getTime()
      );
      const products = Map.groupBy(past, ({ sourceId }) => sourceId);
      const lines = failures.map(({ code, error }) => `  Not added: ${code}: ${error.message}`);
      const accepted: Tariff[] = [];
      for (const [product, records] of products) {
        // Only the range is checked, because the past has real changes that a move check would stop.
        const [problem] = checkRanges(records);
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
