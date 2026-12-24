import type { Tariff } from "@tariff-beacon/schema";

export interface CollectorResult {
  readonly tariffs: readonly Tariff[];
  /** Products left out on purpose. */
  readonly excluded: readonly { readonly code: string; readonly reason: string }[];
  /** Products that could not be collected. If there are any, `tariffs` is not complete. */
  readonly failures: readonly { readonly code: string; readonly error: Error }[];
}

/** One data source. Each supplier API gets its own collector. */
export interface Collector {
  readonly id: string;
  readonly name: string;
  /** Collects everything, or only the products with these codes. */
  collect(products?: ReadonlySet<string>): Promise<CollectorResult>;
}
