import type { Collector } from "./collector.ts";
import { octopus } from "./octopus.ts";

export type { Collector, CollectorResult } from "./collector.ts";

export const collectors: readonly Collector[] = [octopus];
