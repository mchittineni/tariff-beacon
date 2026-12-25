import type { Collector } from "../collector.ts";
import {
  createFailedStatus,
  refreshAll,
  refreshNextDay,
  type RefreshResult,
  type SourceState
} from "./refresh.ts";
import type { Status } from "./status.ts";
import type { Store } from "./store.ts";

export interface RunOptions {
  readonly collectors: readonly Collector[];
  /** Null to collect without saving. */
  readonly store: Store | null;
  readonly isNextDay: boolean;
  readonly getNow?: () => Date;
  readonly log?: (line: string) => void;
}

function describe(name: string, { tariffs, status, excluded }: RefreshResult): string[] {
  const products = new Set(tariffs.map(({ sourceId }) => sourceId)).size;
  return [
    `${name}: ${tariffs.length} records from ${products} products`,
    ...excluded.map(({ code, reason }) => `  Left out ${code}: ${reason}`),
    ...status.attention.flatMap(({ product, messages }) => [
      `  Not updated: ${product ?? "everything"}`,
      ...messages.map((message) => `    ${message}`)
    ])
  ];
}

/** Refreshes every source and saves the results. A problem with one does not affect the others. */
export async function runRefresh({
  collectors,
  store,
  isNextDay,
  getNow = () => new Date(),
  log = console.log
}: RunOptions): Promise<Status> {
  const status = (await store?.readStatus()) ?? { sources: {} };

  async function refresh(collector: Collector): Promise<void> {
    const { id, name } = collector;
    const now = getNow();
    const before = status.sources[id] ?? null;

    let state: SourceState;
    try {
      state = { tariffs: (await store?.readTariffs(id)) ?? [], status: before };
    } catch (error) {
      // Collecting without it would skip the quality checks, and would replace the file.
      const message = `The published data could not be read, so it was not replaced. ${String(error)}`;
      status.sources[id] = createFailedStatus(name, before, message, now);
      log(`${name}: ${message}`);
      return;
    }

    let result: RefreshResult | null;
    try {
      result = await (isNextDay ? refreshNextDay : refreshAll)(collector, state, now);
    } catch (error) {
      if (!isNextDay) throw error;
      log(`${name}: tomorrow's prices could not be read. ${String(error)}`);
      return;
    }
    if (!result) {
      log(`${name}: nothing to do`);
      return;
    }
    for (const line of describe(name, result)) log(line);
    status.sources[id] = result.status;
    if (!store || result.tariffs.length === 0) return;
    try {
      // The history comes first. If it fails, the next run still sees these prices as new.
      await store.history.add(id, result.tariffs, now);
    } catch (error) {
      const message = `The history could not be updated, so nothing new was saved. ${String(error)}`;
      status.sources[id] = createFailedStatus(name, before, message, now);
      log(`${name}: ${message}`);
      return;
    }
    await store.writeTariffs(id, result.tariffs);
  }

  // Each source has its own request limit, so they can run at the same time.
  await Promise.all(collectors.map(refresh));
  await store?.writeStatus(status);
  return status;
}
