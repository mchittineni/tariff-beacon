import type { Fuel, Tariff } from "@tariff-beacon/schema";

/** One data source. Each supplier API gets its own collector. */
export interface Collector {
  readonly id: string;
  readonly name: string;
  readonly fuels: readonly Fuel[];
  collect(): Promise<readonly Tariff[]>;
}

export const collectors: readonly Collector[] = [];
