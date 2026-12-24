import type { Tariff } from "@tariff-beacon/schema";
import type { Collector, CollectorResult } from "../collector.ts";
import { reviewTariffs, type ReviewOptions } from "../quality/review.ts";
import { addDays, startOfUkDay, toUkTime } from "../uk-time.ts";
import type { Attention, SourceStatus } from "./status.ts";
import { keepUnchanged } from "./store.ts";

/** Suppliers publish the next day's prices from about this time in the UK. */
const NEXT_DAY_TIME = "16:00";
/** The last hour of the next day can come later, so half a day is enough to call it published. */
const HALF_DAY_MS = 12 * 60 * 60 * 1000;
const MAX_MESSAGES = 3;

export interface SourceState {
  readonly tariffs: readonly Tariff[];
  readonly status: SourceStatus | null;
}

export interface RefreshResult {
  readonly tariffs: readonly Tariff[];
  readonly status: SourceStatus;
  readonly excluded: CollectorResult["excluded"];
}

type Approvals = Pick<ReviewOptions, "approvals">;

function toMessages(messages: readonly string[]): string[] {
  const extra = messages.length - MAX_MESSAGES;
  return extra > 0 ? [...messages.slice(0, MAX_MESSAGES), `and ${extra} more`] : [...messages];
}

function review(
  { id }: Collector,
  result: CollectorResult,
  previous: readonly Tariff[],
  now: Date,
  options: Approvals
) {
  const { tariffs, held } = reviewTariffs({ source: id, result, previous, now, ...options });
  const problems = [
    ...held.map(({ product, problems }) => ({
      product,
      messages: toMessages(problems.map(({ message }) => message))
    })),
    ...result.failures.map(({ code, error }) => ({ product: code, messages: [error.message] }))
  ];
  return { tariffs: keepUnchanged(tariffs, previous), problems };
}

function toAttention(
  problems: readonly { product: string | null; messages: string[] }[],
  before: readonly Attention[],
  now: Date
): Attention[] {
  return problems.map(({ product, messages }) => ({
    product,
    since: before.find((item) => item.product === product)?.since ?? now.toISOString(),
    messages
  }));
}

/** Collects a whole source. If that fails, its last good data stays and is marked as stale. */
export async function refreshAll(
  collector: Collector,
  { tariffs: previous, status }: SourceState,
  now: Date,
  options: Approvals = {}
): Promise<RefreshResult> {
  const before = status?.attention ?? [];
  const create = (tariffs: readonly Tariff[], problems: Parameters<typeof toAttention>[0]) => {
    const isStale = problems.some(({ product }) => product === null);
    return {
      tariffs,
      status: {
        name: collector.name,
        lastAttemptAt: now.toISOString(),
        lastSuccessAt: isStale ? (status?.lastSuccessAt ?? null) : now.toISOString(),
        isStale,
        attention: toAttention(problems, before, now)
      }
    };
  };

  let result: CollectorResult;
  try {
    result = await collector.collect();
  } catch (error) {
    const messages = [error instanceof Error ? error.message : String(error)];
    return { ...create(previous, [{ product: null, messages }]), excluded: [] };
  }
  const { tariffs, problems } = review(collector, result, previous, now, options);
  return { ...create(tariffs, problems), excluded: result.excluded };
}

/** Finds the products whose prices are set each day, and that lack tomorrow's prices. */
export function findWaiting(tariffs: readonly Tariff[], now: Date): Set<string> {
  const { date, time } = toUkTime(now.getTime());
  if (time < NEXT_DAY_TIME) return new Set();
  const enough = startOfUkDay(addDays(date, 1)) + HALF_DAY_MS;

  const followsMarket = tariffs.filter(
    ({ rates }) => rates.type === "half-hourly" || rates.type === "daily"
  );
  const series = Map.groupBy(followsMarket, ({ sourceId, fuel, region }) =>
    [sourceId, fuel, region].join(" ")
  );
  const waiting = [...series.values()].filter((records) =>
    records.every(({ provenance: { effective } }) => Date.parse(effective.to ?? "") < enough)
  );
  return new Set(waiting.flatMap(([first]) => (first ? [first.sourceId] : [])));
}

/**
 * Collects only the products that lack tomorrow's prices, and leaves everything else as it is.
 * Returns null if there is nothing to do. A failed request is an error here, not a stale source,
 * because today's prices are still right and a later run tries again.
 */
export async function refreshNextDay(
  collector: Collector,
  { tariffs: previous, status }: SourceState,
  now: Date,
  options: Approvals = {}
): Promise<RefreshResult | null> {
  const waiting = findWaiting(previous, now);
  if (!status || waiting.size === 0) return null;

  const isWaiting = ({ sourceId }: Tariff) => waiting.has(sourceId);
  const old = previous.filter(isWaiting);
  const result = await collector.collect(waiting);
  const { tariffs, problems } = review(collector, result, old, now, options);
  if (problems.some(({ product }) => product === null)) {
    throw new Error("Some products are no longer listed. The next full refresh will check them.");
  }

  const others = status.attention.filter(({ product }) => !product || !waiting.has(product));
  return {
    tariffs: [...previous.filter((tariff) => !isWaiting(tariff)), ...tariffs],
    status: {
      ...status,
      lastAttemptAt: now.toISOString(),
      attention: [...others, ...toAttention(problems, status.attention, now)]
    },
    excluded: result.excluded
  };
}
