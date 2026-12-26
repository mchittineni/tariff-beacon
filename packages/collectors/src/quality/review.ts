import type { Tariff } from "@tariff-beacon/schema";
import type { CollectorResult } from "../collector.ts";
import { toUkTime } from "../uk-time.ts";
import { approvals as savedApprovals, type Approval } from "./approvals.ts";
import {
  checkMoves,
  checkProductCount,
  checkRanges,
  checkRegions,
  type CheckName,
  type Problem
} from "./checks.ts";

export interface HeldProduct {
  /** The product code, or null if the whole source is held. */
  readonly product: string | null;
  readonly problems: readonly Problem[];
}

export interface Review {
  /** Safe to publish. Includes the last published data for anything held or not collected. */
  readonly tariffs: readonly Tariff[];
  readonly held: readonly HeldProduct[];
  /** Products whose last published data is kept, because the new data is held or missing. */
  readonly kept: readonly string[];
}

export interface ReviewOptions {
  readonly source: string;
  readonly result: CollectorResult;
  /** What is published now. Empty on the first run. */
  readonly previous: readonly Tariff[];
  readonly now: Date;
  readonly approvals?: readonly Approval[];
  /** False if only some products were asked for, so that a short list is normal. */
  readonly isComplete?: boolean;
}

const countProducts = (tariffs: readonly Tariff[]) =>
  new Set(tariffs.map(({ sourceId }) => sourceId)).size;

/**
 * Decides what can be published. A product with a problem is held back as a whole, so that its
 * regions and fuels stay consistent. The other products are not affected.
 */
export function reviewTariffs({
  source,
  result,
  previous,
  now,
  approvals = savedApprovals,
  isComplete = true
}: ReviewOptions): Review {
  const today = toUkTime(now.getTime()).date;
  const active = approvals.filter(
    (approval) => approval.source === source && (approval.until === null || approval.until >= today)
  );
  const findApproval = (product: string, check: CheckName) =>
    active.find(
      (approval) =>
        approval.check === check && "product" in approval && approval.product === product
    );

  // An approval can allow a smaller list, but never an empty one: no products at all
  // means the collection failed, and the old prices must not look freshly checked.
  // A partial refresh is separate: an empty result there can be normal.
  const skipCount =
    !isComplete ||
    (result.tariffs.length > 0 && active.some(({ check }) => check === "product-count"));
  const countProblems = skipCount
    ? []
    : checkProductCount(countProducts(previous), countProducts(result.tariffs));
  if (countProblems.length > 0) {
    return {
      tariffs: previous,
      held: [{ product: null, problems: countProblems }],
      kept: [...new Set(previous.map(({ sourceId }) => sourceId))]
    };
  }

  const published = Map.groupBy(previous, ({ sourceId }) => sourceId);
  const accepted: Tariff[] = [];
  const held: HeldProduct[] = [];
  for (const [product, tariffs] of Map.groupBy(result.tariffs, ({ sourceId }) => sourceId)) {
    const old = published.get(product) ?? [];
    const regions = findApproval(product, "missing-regions");
    const expected = regions?.check === "missing-regions" ? regions.regions : undefined;
    const problems = [
      ...(findApproval(product, "price-range") ? [] : checkRanges(tariffs)),
      ...(findApproval(product, "price-move") ? [] : checkMoves(tariffs, old)),
      ...checkRegions(tariffs, old, now, expected)
    ];
    if (problems.length === 0) accepted.push(...tariffs);
    else held.push({ product, problems });
  }

  // Keep the old data, so that the next run still has something to compare with.
  const missing = [
    ...held.map(({ product }) => product ?? ""),
    ...result.failures.map(({ code }) => code)
  ];
  const kept = missing.filter((product) => published.has(product));
  return {
    tariffs: [...accepted, ...kept.flatMap((product) => published.get(product) ?? [])],
    held,
    kept
  };
}
