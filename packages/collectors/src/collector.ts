import type { Tariff } from "@tariff-beacon/schema";

export interface CollectorResult {
  readonly tariffs: readonly Tariff[];
  /** Products left out on purpose. */
  readonly excluded: readonly { readonly code: string; readonly reason: string }[];
  /** Products that could not be collected. If there are any, `tariffs` is not complete. */
  readonly failures: readonly { readonly code: string; readonly error: Error }[];
  /** Codes of old versions in `tariffs` that the source still lists. Only for a `family`. */
  readonly replaced?: ReadonlySet<string>;
}

export interface CollectRequest {
  /** Collect only the products with these codes. */
  readonly products?: ReadonlySet<string> | undefined;
  /** A UK date in the past. Also returns the prices since then, where the source has them. */
  readonly since?: string | undefined;
  /** With `since`: collect every version of one tariff, including those no longer sold. */
  readonly family?: string | undefined;
}

/** One data source. Each supplier API gets its own collector. */
export interface Collector {
  readonly id: string;
  readonly name: string;
  readonly collect: (request?: CollectRequest) => Promise<CollectorResult>;
}
