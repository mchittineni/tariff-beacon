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
const MAX_MESSAGE_LENGTH = 300;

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
type ReviewSettings = Pick<ReviewOptions, "approvals" | "isComplete">;

const shorten = (text: string) =>
  text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH)}…` : text;

function toMessages(messages: readonly string[]): string[] {
  const extra = messages.length - MAX_MESSAGES;
  const shown = messages.slice(0, MAX_MESSAGES).map(shorten);
  return extra > 0 ? [...shown, `and ${extra} more`] : shown;
}

function review(
  { id }: Collector,
  result: CollectorResult,
  previous: readonly Tariff[],
  now: Date,
  options: ReviewSettings
) {
  const { tariffs, held } = reviewTariffs({ source: id, result, previous, now, ...options });
  const problems = [
    ...held.map(({ product, problems }) => ({
      product,
      messages: toMessages(problems.map(({ message }) => message))
    })),
    ...result.failures.map(({ code, error }) => ({
      product: code,
      messages: toMessages([error.message])
    }))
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

/** The status of a source that could not be refreshed at all. Its published data stays. */
export function createFailedStatus(
  name: string,
  status: SourceStatus | null,
  message: string,
  now: Date
): SourceStatus {
  const problems = [{ product: null, messages: toMessages([message]) }];
  return {
    name,
    lastAttemptAt: now.toISOString(),
    lastSuccessAt: status?.lastSuccessAt ?? null,
    isStale: true,
    attention: toAttention(problems, status?.attention ?? [], now)
  };
}

/** Collects a whole source. If that fails, its last good data stays and is marked as stale. */
export async function refreshAll(
  collector: Collector,
  { tariffs: previous, status }: SourceState,
  now: Date,
  options: Approvals = {}
): Promise<RefreshResult> {
  let result: CollectorResult;
  try {
    result = await collector.collect();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const failed = createFailedStatus(collector.name, status, message, now);
    return { tariffs: previous, status: failed, excluded: [] };
  }
  const { tariffs, problems } = review(collector, result, previous, now, options);
  const isStale = problems.some(({ product }) => product === null);
  return {
    tariffs,
    status: {
      name: collector.name,
      lastAttemptAt: now.toISOString(),
      lastSuccessAt: isStale ? (status?.lastSuccessAt ?? null) : now.toISOString(),
      isStale,
      attention: toAttention(problems, status?.attention ?? [], now)
    },
    excluded: result.excluded
  };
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
 * Returns null if there is nothing to do. If the source cannot be read at all, this is an error and
 * not a stale source, because today's prices are still right and a later run tries again.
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
  const { tariffs, problems } = review(collector, result, old, now, {
    ...options,
    isComplete: false
  });
  // A product can also be missing without a failure. Only a full refresh may remove it.
  const updated = new Set(tariffs.map(({ sourceId }) => sourceId));
  const missing = old.filter(({ sourceId }) => !updated.has(sourceId));

  const others = status.attention.filter(({ product }) => !product || !waiting.has(product));
  return {
    tariffs: [...previous.filter((tariff) => !isWaiting(tariff)), ...missing, ...tariffs],
    status: {
      ...status,
      lastAttemptAt: now.toISOString(),
      attention: [...others, ...toAttention(problems, status.attention, now)]
    },
    excluded: result.excluded
  };
}
