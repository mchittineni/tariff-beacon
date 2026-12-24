import type { Collector } from "./collector.ts";
import { edf } from "./edf.ts";
import { octopus } from "./octopus.ts";

export type { Collector, CollectorResult } from "./collector.ts";

export const collectors: readonly Collector[] = [octopus, edf];
